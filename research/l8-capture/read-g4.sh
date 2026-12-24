#!/bin/bash
# read-g4.sh <leg dir> [leg label] -- L8 G4 reader: tags every input file, names every missing one, and hands the stream to read-g4.awk.
# The workflow's read step and the offline read run this same file. The plan and the arm64 corpus keys come from the probe dir, never from
# the leg. rc 0 = READABLE (KEEP or REOPEN: a finding never fails a leg), 1 = NO-VERDICT, other = the reader itself failed.
set -u
export LC_ALL=C
P="$(cd "$(dirname "$0")" && pwd -P)"; L="${1:?leg dir}"; label="${2:-}"
[ -d "$L" ] || { echo "refused: no leg dir $L" >&2; exit 2; }
put() { # <tag> <file>
  if [ -s "$2" ]; then awk -v t="$1" '{ print t "\t" $0 }' "$2"; else printf 'MISSING\t%s\n' "${2##*/}"; fi
}
{ put PLAN "$P/plan.tsv"; put CORPUS "$P/corpus-keys.tsv"
  put NODE "$L/node.tsv"; put RUN "$L/runs.tsv"; put END "$L/capture.end"
  for s in capture lane-gawk lane-mawk; do put "RC_$s" "$L/$s.rc"; put "TMP_$s" "$L/$s.tmpleft"; done
  put IDG "$L/lane-gawk.id"; put IDM "$L/lane-mawk.id"; put LG "$L/lane-gawk.tsv"; put LM "$L/lane-mawk.tsv"
  for s in capture.rc capture.log runs.tsv pids.txt raw capture.end lane-gawk.tsv lane-mawk.tsv; do if [ -e "$L/$s" ]; then echo STARTED; break; fi; done
  echo EOF_OK; } | awk -v label="$label" -f "$P/read-g4.awk"
