#!/bin/bash
# replay-node.sh -- a canned stand-in for `node` that REPLAYS the v26.8.2 real --log-ic traces of
# test/fixtures/ic-diff/node-26.8.2/ through the BUILT root ../../../ic-diff.sh (--node <this file>): ZERO real node
# spawns. Modeled on test/fixtures/code-size-diff/replay-node.sh; it serves ONLY the built root's spawns
# (src/ic-diff.sh header "Spawns": one --version, two --v8-options, then 2 x runs trace runs).
#
# What it answers:
#   --version    -> the `node=` line of node-26.8.2/PROVENANCE.txt (only a bare --version).
#   --v8-options -> test/fixtures/v8flags/v8-options.v26.8.2.txt verbatim (only a bare --v8-options).
#   a trace run, the root's run_side argv exactly: `--log-ic --log-source-code --no-concurrent-recompilation
#       --no-node-snapshot --logfile=<abs>/run.log ./<drv>` (the 4 flags = the PROVENANCE `flags=` value; NO extra V8 flags: the fixtures
#       were captured without --v8-flags). cwd = the side dir the root cd's into. A per-dir counter ./.n gives
#       n = 1, 2, 3 ...; the staged ./run.<n>.log is copied VERBATIM to
#       <dir of --logfile>/isolate-0x7508000000-<pid>-<basename of --logfile> (%% -> %, %p -> pid as V8 expands it).
#       The tool's verdict key holds no path (fn, kind, key, state; src/ic-diff.sh header "Else the run-1 multisets"),
#       so the capture dir inside the log is never rewritten. A staged ./run.<n>.out (the driver's captured stdout +
#       stderr) is printed to stdout; a staged ./run.<n>.rc is the exit code (default 0).
# Env leak (exit 7, prints "env leaked"): NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE or
#   NODE_REDIRECT_WARNINGS reached this call (the root unsets all four before any spawn).
# ICDF_CALLS=<file>: append one line per call ("$*") before anything else: spawn count = its line count.
# Fail closed, exit 9 with a named stderr line: no arguments; --version / --v8-options with another argument; any
#   -p / -e / --eval / --print form; any argv that is not the exact trace argv above; a missing staged log.
#   Exit 8: a missing PROVENANCE / v8-options file, an unwritable counter or a failed copy.
[ -z "${ICDF_CALLS:-}" ] || printf '%s\n' "$*" >>"$ICDF_CALLS"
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
[ "$#" -ge 1 ] || { echo "replay-node: no arguments (not --version, --v8-options or a trace run)" >&2; exit 9; }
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
    -e|-p|--eval|--print|--eval=*|--print=*|-pe|-ep) echo "replay-node: eval / print is not a trace run: $*" >&2; exit 9 ;;
  esac
done
want=$(prov_get flags) || exit 8
lf="${5#--logfile=}"; drv="${6:-}"
if [ "$#" -ne 6 ] || [ "$1 $2 $3 $4" != "$want" ] || [ "$lf" = "${5:-}" ]; then
  echo "replay-node: not the root's trace argv ($want --logfile=<abs> ./<drv>): $*" >&2; exit 9
fi
case "$lf" in /*) ;; *) echo "replay-node: trace run needs an absolute --logfile: $*" >&2; exit 9 ;; esac
case "$drv" in ./?*) ;; *) echo "replay-node: the driver is not ./<file>: $drv" >&2; exit 9 ;; esac
lf="${lf//%%/@P@}"; lf="${lf//%p/$$}"; lf="${lf//@P@/%}"
n=0; [ ! -f ./.n ] || n=$(cat ./.n)
n=$((n + 1)); printf '%s\n' "$n" >./.n || exit 8
[ -f "./run.$n.log" ] || { echo "replay-node: no staged log ./run.$n.log in $PWD" >&2; exit 9; }
cp "./run.$n.log" "$(dirname "$lf")/isolate-0x7508000000-$$-$(basename "$lf")" || exit 8
[ ! -f "./run.$n.out" ] || cat "./run.$n.out"
rc=0; [ ! -f "./run.$n.rc" ] || rc=$(cat "./run.$n.rc")
exit "$rc"
