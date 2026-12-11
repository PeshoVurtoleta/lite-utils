#!/bin/bash
# replay-node.sh -- a canned stand-in for `node` that REPLAYS the v26.8.2 real --trace-gc runs of
# test/fixtures/allocation-diff/node-26.8.2/ through the BUILT root ../../../allocation-diff.sh (--node <this file>):
# ZERO real node spawns. Modeled on test/fixtures/code-size-diff/replay-node.sh; it serves ONLY the built root's
# spawns (src/allocation-diff.sh header "Spawns": one --version, one --v8-options, then the driver runs).
#
# What it answers:
#   --version    -> the `node=` line of node-26.8.2/PROVENANCE.txt (only a bare --version).
#   --v8-options -> test/fixtures/v8flags/v8-options.v26.8.2.txt verbatim (only a bare --v8-options).
#   a driver run, the root's run_side argv exactly: `--trace-gc --min-semi-space-size=1 --max-semi-space-size=1
#       --no-concurrent-recompilation --no-allocation-site-pretenuring --require <abs>/gcn.cjs ./<drv>` (the 5 flags =
#       the PROVENANCE `flags=` value; NO extra V8 flags: the fixtures were captured without --v8-flags), with fd 3
#       open (the guard count file) and <abs>/gcn.cjs an existing file (the root's own preload; never run here).
#       cwd = the side dir the root cd's into. A per-dir counter ./.n gives n = 1, 2, 3 ...; the staged run is
#       played back as captured: ./run.<n>.out -> stdout, ./run.<n>.err -> stderr, ./run.<n>.fd3 -> fd 3 (the
#       guard's count, as the real guard wrote it; see S1-DELTA below), exit ./run.<n>.rc. Nothing else is computed: a
#       replay never makes up a trace line or a count.
# S1-DELTA (1.5.2, PLAN-s1-delta D1): the fixtures were captured by the 81cc8f6 preload, which wrote ONE field
#   `<count>\n` to fd 3; the root now reads only `<count> <delta>\n`. The staged .fd3 files stay byte-identical (their
#   PROVENANCE sha256 pins hold), so this replay converts on the way out: a body that is exactly one canonical count line
#   (`^(0|[1-9][0-9]{0,8})\n$`, the whole file: its byte size equals the bytes read) reaches fd 3 as `<count> 0\n` --
#   delta 0 = "no window match", what the S1 guard writes when no GC lands in its exit window; the judge reads delta
#   only when the count exceeds g. Any other body (empty, two fields, a NUL, CR, a 2nd line ...) is passed through
#   byte for byte by cat, so the root refuses it as before (fail closed: the replay never repairs a malformed count).
# Env leak (exit 7, prints "env leaked"): NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE or
#   NODE_REDIRECT_WARNINGS reached this call (the root unsets all four before any spawn).
# ADF_CALLS=<file>: append one line per call ("$*") before anything else: spawn count = its line count.
# Fail closed, exit 9 with a named stderr line: no arguments; --version / --v8-options with another argument; any
#   -p / -e / --eval / --print form; any argv that is not the exact driver-run argv above; fd 3 closed; a missing
#   staged .out / .fd3 / .rc file. Exit 8: a missing PROVENANCE / v8-options file or an unwritable counter.
[ -z "${ADF_CALLS:-}" ] || printf '%s\n' "$*" >>"$ADF_CALLS"
if [ -n "${NODE_OPTIONS+x}${NODE_V8_COVERAGE+x}${NODE_COMPILE_CACHE+x}${NODE_REDIRECT_WARNINGS+x}" ]; then
  echo "env leaked"; exit 7
fi
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P) || exit 8
PROV=$here/node-26.8.2/PROVENANCE.txt
V8OPT=$here/../v8flags/v8-options.v26.8.2.txt
[ -f "$PROV" ] || { echo "replay-node: no $PROV" >&2; exit 8; }
prov_get() { # KEY -> the value of the first `KEY=` line of PROVENANCE.txt
  local l
  while IFS= read -r l; do
    case "$l" in "$1="*) printf '%s\n' "${l#"$1="}"; return 0 ;; esac
  done <"$PROV"
  return 1
}
[ "$#" -ge 1 ] || { echo "replay-node: no arguments (not --version, --v8-options or a driver run)" >&2; exit 9; }
case "$1" in
  --version)
    [ "$#" -eq 1 ] || { echo "replay-node: --version takes no other argument: $*" >&2; exit 9; }
    prov_get node || exit 8
    exit 0 ;;
  --v8-options)
    [ "$#" -eq 1 ] || { echo "replay-node: --v8-options takes no other argument: $*" >&2; exit 9; }
    [ -f "$V8OPT" ] || { echo "replay-node: no $V8OPT" >&2; exit 8; }
    cat "$V8OPT"; exit 0 ;;
esac
for a in "$@"; do
  case "$a" in
    -e|-p|--eval|--print|--eval=*|--print=*|-pe|-ep) echo "replay-node: eval / print is not a driver run: $*" >&2; exit 9 ;;
  esac
done
want=$(prov_get flags) || exit 8
if [ "$#" -ne 8 ] || [ "$1 $2 $3 $4 $5" != "$want" ] || [ "$6" != --require ]; then
  echo "replay-node: not the root's driver-run argv ($want --require <abs>/gcn.cjs ./<drv>): $*" >&2; exit 9
fi
case "$7" in /*/gcn.cjs) ;; *) echo "replay-node: --require is not an absolute <dir>/gcn.cjs: $7" >&2; exit 9 ;; esac
[ -f "$7" ] || { echo "replay-node: no guard preload $7" >&2; exit 9; }
case "$8" in ./?*) ;; *) echo "replay-node: the driver is not ./<file>: $8" >&2; exit 9 ;; esac
{ true >&3; } 2>/dev/null || { echo "replay-node: fd 3 (the guard count) is not open" >&2; exit 9; }
n=0; [ ! -f ./.n ] || n=$(cat ./.n)
n=$((n + 1)); printf '%s\n' "$n" >./.n || exit 8
for x in out fd3 rc; do
  [ -f "./run.$n.$x" ] || { echo "replay-node: no staged ./run.$n.$x in $PWD" >&2; exit 9; }
done
cat "./run.$n.out"
[ ! -f "./run.$n.err" ] || cat "./run.$n.err" >&2
fb=; IFS= read -r -d '' fb <"./run.$n.fd3"; fz=$(wc -c <"./run.$n.fd3") || exit 8; fz=${fz//[!0-9]/}
fre=$'^(0|[1-9][0-9]{0,8})\n$'
if [[ $fb =~ $fre ]] && [ "$fz" = "${#fb}" ]; then printf '%s 0\n' "${BASH_REMATCH[1]}" >&3; else cat "./run.$n.fd3" >&3; fi
exit "$(cat "./run.$n.rc")"
