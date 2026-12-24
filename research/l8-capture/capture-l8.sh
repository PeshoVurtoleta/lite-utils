#!/bin/bash
# capture-l8.sh -- L8 G4: the 101 node runs of plan.tsv, line L of INTAKE-g0.md section 2, one private cwd per path length.
# Env: OUT (output dir), CAP_NODE (absolute node path). Only runs and stores: raw/<id>.stdout.gz, raw/<id>.log.gz, raw/<id>.stderr
# and one row per run in runs.tsv: id, rc, natives flag, stdout bytes, log bytes (-1 = no log), other files left, path length, log kept (full, target-lines or none).
# A full v8.log is ~2 MB, nearly all of it builtins, so only 8 runs keep it whole (run 1 of the A1, FC and OSR cells); the others keep every
# line that holds `target`, a superset of what forge-count.awk can match.
# Nothing is read here: a run's rc is stored, never judged. rc 0 = every planned run was started and stored, 3 = refused.
# Each node start is bounded at 120 s by perl's alarm (a hit reads rc 142); its pid goes to pids.txt. The env strip of line L is
# an unset, not env(1): the bounded pid must be node itself, whatever env does (exec or spawn).
set -u
export LC_ALL=C
: "${OUT:?OUT unset}" "${CAP_NODE:?CAP_NODE unset}"
P="$(cd "$(dirname "$0")" && pwd -P)"
[ -x "$CAP_NODE" ] || { echo "refused: no node at $CAP_NODE"; exit 3; }
[ -e "$OUT/raw" ] && { echo "refused: $OUT/raw exists"; exit 3; }
mkdir -p "$OUT/raw" "${TMPDIR:?}" || exit 3
: > "$OUT/runs.tsv"; : > "$OUT/pids.txt"
base="$(mktemp -d /tmp/l8.XXXXXX)" && base="$(cd "$base" && pwd -P)" || exit 3
pad() { # <total length of the driver's absolute path> -> run dir
  local n=$(( $1 - ${#base} - 7 )) s=""
  [ "$n" -ge 1 ] || return 1
  while [ "${#s}" -lt "$n" ]; do s="${s}p"; done
  mkdir "$base/$s" && printf '%s\n' "$base/$s"
}
R36="$(pad 36)" && R120="$(pad 120)" || { echo "refused: cannot build the 36 / 120 character run dirs under $base"; rm -rf "$base"; exit 3; }
bound() { perl -e 'open(F, ">>", shift) or exit 126; print F "$$\n"; close F; alarm 120; exec @ARGV or exit 127' "$OUT/pids.txt" "$@"; }
n=0
while IFS="$(printf '\t')" read -r id group cell drv len <&3; do
  rd="$R36"; [ "$len" = 120 ] && rd="$R120"
  p="$rd/d.mjs"; [ "${#p}" = "$len" ] || { echo "refused: $id path length ${#p}, plan $len"; rm -rf "$base"; exit 3; }
  cp "$P/drv/$drv" "$rd/d.mjs" || { echo "refused: no driver $drv"; rm -rf "$base"; exit 3; }
  nat=""; grep -q '%[A-Z]' "$rd/d.mjs" && nat=--allow-natives-syntax
  rc=0
  ( unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS
    cd "$rd" && bound "$CAP_NODE" $nat \
      --trace-turbo-graph --trace-turbo-filter=target --no-concurrent-recompilation --no-node-snapshot --log-code \
      --logfile="$rd/v8.log" --no-logfile-per-isolate ./d.mjs > stdout.txt 2> stderr.txt < /dev/null ) || rc=$?
  lb=-1; kept=none
  gzip -nc "$rd/stdout.txt" > "$OUT/raw/$id.stdout.gz"
  if [ -f "$rd/v8.log" ]; then
    lb=$(($(wc -c < "$rd/v8.log"))); kept=target-lines
    grep -a target "$rd/v8.log" > "$rd/cut.log" || kept=none   # node's own sources hold `target`: no such line, or a failed grep = no log, never a 0
    case "$kept:$id" in target-lines:A1.*.1|target-lines:FC.*.1|target-lines:OSR.*.1) kept=full; cp "$rd/v8.log" "$rd/cut.log" || kept=none ;; esac
    [ "$kept" = none ] || gzip -nc "$rd/cut.log" > "$OUT/raw/$id.log.gz"
  fi
  [ -s "$rd/stderr.txt" ] && head -c 4000 "$rd/stderr.txt" > "$OUT/raw/$id.stderr"
  sb=$(($(wc -c < "$rd/stdout.txt")))
  rm -f "$rd/d.mjs" "$rd/stdout.txt" "$rd/stderr.txt" "$rd/v8.log" "$rd/cut.log"
  other="$(find "$rd" -mindepth 1 | awk 'END { print NR }')"
  find "$rd" -mindepth 1 -delete
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$id" "$rc" "${nat:--}" "$sb" "$lb" "$other" "${#p}" "$kept" >> "$OUT/runs.tsv"
  n=$((n + 1))
done 3< "$P/plan.tsv"
alive=0
while read -r pid; do kill -0 "$pid" 2>/dev/null && alive=$((alive + 1)); done < "$OUT/pids.txt"
rm -rf "$base"
printf 'alive\t%s\n' "$alive" > "$OUT/capture.end"
echo "l8-capture ($("$CAP_NODE" --version)): $n run(s) done"
