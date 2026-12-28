#!/bin/bash
# read-u3.sh <leg dir> <leg label> -- L3 U3 reader: tags every stored file, names every missing one, checks the MANIFEST and hands the stream to read-u3.awk.
# The workflow's read step and the offline read run this same file. The rows come from this repository's rows.tsv, never from the leg.
# rc 0 = READABLE (KEEP or REOPEN: a finding never fails a leg), 1 = NOT READABLE, other = the reader itself failed.
set -u
export LC_ALL=C
P="$(cd "$(dirname "$0")" && pwd -P)"; R="$(cd "$P/../.." && pwd -P)"; L="${1:?leg dir}"; label="${2:?leg label}"
[ -d "$L" ] || { echo "refused: no leg dir $L" >&2; exit 2; }
if command -v sha256sum >/dev/null 2>&1; then sum="sha256sum"; else sum="shasum -a 256"; fi
put() { # <tag> <file>
  if [ -s "$2" ]; then awk -v t="$1" '{ print t "\t" $0 }' "$2"; else printf 'MISSING\t%s\n' "${2##*/}"; fi
}
files() { ( cd "$L" 2>/dev/null && find raw held runs.tsv mutants.tsv -type f 2>/dev/null | sort ); }
{ awk '/^#sha256\t/ { print "SHA\t" $2 "\t" $3; next } !/^#/ { print "ROWS\t" $0 }' "$R/test/fixtures/ablate/rows.tsv"
  put NODE "$L/node.tsv"; put RUN "$L/runs.tsv"; put MUT "$L/mutants.tsv"; put HELD "$L/held/held.tsv"; put END "$L/capture.end"
  put RC "$L/capture.rc"; put TMP "$L/capture.tmpleft"
  if [ -s "$L/MANIFEST" ]; then
    same=differ; [ "$(files)" != "$(awk '{ print $2 }' "$L/MANIFEST")" ] || same=same
    ( cd "$L" && $sum -c MANIFEST 2>&1 ) | awk -v same="$same" '/: OK$/ { ok++; next } { bad++ } END { print "MAN\t" ok + 0 "\t" bad + 0 "\t" same }'
  else printf 'MISSING\tMANIFEST\n'; fi
  files | awk '{ print "FILE\t" $0 }'
  ( cd "$L" && texts() { find raw held -type f 2>/dev/null | grep -E '^(raw/[A-Za-z0-9.-]+/(out|err|starts|left)|held/(plain|flags)\.txt)$' | sort; }
    texts | xargs awk '{ print "T\t" FILENAME "\t" $0 }' /dev/null )
  for s in capture.rc capture.log runs.tsv raw held capture.end; do if [ -e "$L/$s" ]; then echo STARTED; break; fi; done
  echo EOF_OK; } | awk -v label="$label" -f "$P/read-u3.awk"
