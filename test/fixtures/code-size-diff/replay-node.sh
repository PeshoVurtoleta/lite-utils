#!/bin/bash
# replay-node.sh -- a canned stand-in for `node` that REPLAYS the v26.8.2 real traces of
# test/fixtures/code-size-diff/node-26.8.2/ through the BUILT root ../../../code-size-diff.sh (--node <this file>):
# ZERO real node spawns. Modeled on test/fixtures/shape-diff/canned/fake-node.sh. It serves ONLY the built root's
# spawns (the frozen prototype sends a 2-field -p and is answered with exit 9 here).
#
# What it answers (PLAN G4 TASK 3; spawns of the built root, SCOUT-g4b2-spawns.md):
#   -p 'process.version + " " + process.versions.v8 + " " + process.platform + "-" + process.arch'   (that exact
#       string, byte-for-byte, as the only argument after -p)  -> ONE line `<node> <v8> <platform-arch>` read from
#       the `node=` / `v8=` / `platform-arch=` lines of node-26.8.2/PROVENANCE.txt (never hard-coded here).
#   --v8-options -> test/fixtures/v8flags/v8-options.v26.8.2.txt verbatim (path relative to THIS script's dir).
#   --version    -> PROVENANCE node= (harmless; the built root never sends it). Only a bare --version: any other
#       argument after it is exit 9 (FILLER 194).
#   a trace run (the root's run_side argv: lane flags, TRACE_FLAGS, --logfile=<abs>/run.log, ./<drv>; cwd = the side
#       dir the root cd's into): a per-dir counter ./.n gives n = 1, 2, 3 ...; the staged ./run.<n>.log (else
#       ./run.log) is copied to <dir of --logfile>/isolate-0x7508000000-<pid>-<basename of --logfile> (%% -> %,
#       %p -> pid as V8 expands it), and the log's OWN capdir (the `capdir=` of its `file=` PROVENANCE line; the
#       fixture name is the one line of the sidecar ./run.<n>.src, else ./run.src) with its trailing / stripped is
#       replaced by `pwd -P` of the cwd: a literal fixed-string replace (awk index/substr, values via ENVIRON).
# Env leak (exit 7, prints "env leaked"): a var the caller must strip reached this call --
#   --v8-options: NODE_OPTIONS or NODE_COMPILE_CACHE (the two lib/v8flags.sh v8fl_read strips; the root's own
#   --v8-options call strips all four, so a leak of the other two shows only on its other calls);
#   every other call: NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE or NODE_REDIRECT_WARNINGS (PROBE_ENV).
# CSDF_CALLS=<file>: append one line per call ("$*") before anything else: spawn count = its line count.
# Fail closed, exit 9 with a named stderr line: no arguments; any -p / -e / --eval / --print form other than the
#   one exact -p string; the last argument empty or starting with - (node's "bad option"); no ABSOLUTE --logfile;
#   a missing staged log, sidecar or PROVENANCE capdir; --version with another argument; an empty capdir reaching
#   the rewrite awk (its own refusal). Exit 8: a missing PROVENANCE / v8-options file or a failed copy.
[ -z "${CSDF_CALLS:-}" ] || printf '%s\n' "$*" >>"$CSDF_CALLS"
case "${1:-}" in
  --v8-options)
    if [ -n "${NODE_OPTIONS+x}${NODE_COMPILE_CACHE+x}" ]; then echo "env leaked"; exit 7; fi ;;
  *)
    if [ -n "${NODE_OPTIONS+x}${NODE_V8_COVERAGE+x}${NODE_COMPILE_CACHE+x}${NODE_REDIRECT_WARNINGS+x}" ]; then
      echo "env leaked"; exit 7
    fi ;;
esac
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P) || exit 8
PROV=$here/node-26.8.2/PROVENANCE.txt
V8OPT=$here/../v8flags/v8-options.v26.8.2.txt
[ -f "$PROV" ] || { echo "replay-node: no $PROV" >&2; exit 8; }
# prov_get KEY -> the value of the first `KEY=` line of PROVENANCE.txt
prov_get() {
  local l
  while IFS= read -r l; do
    case "$l" in "$1="*) printf '%s\n' "${l#"$1="}"; return 0 ;; esac
  done <"$PROV"
  return 1
}
[ "$#" -ge 1 ] || { echo "replay-node: no arguments (not -p, --v8-options, --version or a trace run)" >&2; exit 9; }
case "$1" in
  --version)
    [ "$#" -eq 1 ] || { echo "replay-node: --version takes no other argument: $*" >&2; exit 9; }
    prov_get node || exit 8
    exit 0 ;;
  --v8-options)
    [ "$#" -eq 1 ] || { echo "replay-node: --v8-options takes no other argument: $*" >&2; exit 9; }
    [ -f "$V8OPT" ] || { echo "replay-node: no $V8OPT" >&2; exit 8; }
    cat "$V8OPT"; exit 0 ;;
  -p)
    # the built root's exact 3-field provenance expression (code-size-diff.sh, the one -p probe)
    want='process.version + " " + process.versions.v8 + " " + process.platform + "-" + process.arch'
    if [ "$#" -ne 2 ] || [ "$2" != "$want" ]; then echo "replay-node: -p is answered only for the exact provenance expression: $*" >&2; exit 9; fi
    v1=$(prov_get node) && v2=$(prov_get v8) && v3=$(prov_get platform-arch) || exit 8
    printf '%s %s %s\n' "$v1" "$v2" "$v3"; exit 0 ;;
esac
lf=""; drv=""
for a in "$@"; do
  case "$a" in
    -e|-p|--eval|--print|--eval=*|--print=*|-pe|-ep) echo "replay-node: eval / print is not a trace run: $*" >&2; exit 9 ;;
    --logfile=*) lf="${a#--logfile=}" ;;
  esac
  drv="$a"
done
case "$drv" in ""|-*) echo "replay-node: bad option (the last argument is not a driver path): $drv" >&2; exit 9 ;; esac
case "$lf" in /*) ;; *) echo "replay-node: trace run needs an absolute --logfile: $*" >&2; exit 9 ;; esac
# the root's exact trace argv: <lane flags> <the 4 PROVENANCE flags=> --logfile=<abs> ./<drv>
want=$(prov_get flags) || exit 8
[ "$#" -ge 6 ] && [ "$(printf '%s ' "${@:$#-5:4}")" = "$want " ] && case "${@:$#-1:1}" in --logfile=/*) true ;; *) false ;; esac && case "$drv" in ./?*) true ;; *) false ;; esac || { echo "replay-node: not the root's trace argv (<lane flags> $want --logfile=<abs> ./<drv>): $*" >&2; exit 9; }
case "$(printf '%s ' "${@:1:$#-6}")" in "$(prov_get lane-flags.tf || echo @) "|"$(prov_get lane-flags.sp || echo @) ") ;; *) echo "replay-node: the lane flags are not a PROVENANCE lane-flags= value: $*" >&2; exit 9 ;; esac
lf="${lf//%%/@P@}"; lf="${lf//%p/$$}"; lf="${lf//@P@/%}"
# the per-dir counter: n = 1, 2, 3 ... (cwd = the side dir)
n=0; [ ! -f ./.n ] || n=$(cat ./.n)
n=$((n + 1)); printf '%s\n' "$n" >./.n || exit 8
log=./run.log; [ ! -f "./run.$n.log" ] || log="./run.$n.log"
[ -f "$log" ] || { echo "replay-node: no staged log ./run.$n.log or ./run.log in $PWD" >&2; exit 9; }
srcf=./run.src; [ ! -f "./run.$n.src" ] || srcf="./run.$n.src"
[ -f "$srcf" ] || { echo "replay-node: no sidecar ./run.$n.src or ./run.src in $PWD" >&2; exit 9; }
IFS= read -r fx <"$srcf" || true
[ -n "$fx" ] || { echo "replay-node: the sidecar $srcf is empty" >&2; exit 9; }
old=""
while IFS= read -r l; do
  case "$l" in "file=$fx "*) old="${l##* capdir=}"; break ;; esac
done <"$PROV"
old="${old%/}"
[ -n "$old" ] || { echo "replay-node: no file=$fx line with a capdir in PROVENANCE.txt" >&2; exit 9; }
new=$(pwd -P) || exit 8
dest="$(dirname "$lf")/isolate-0x7508000000-$$-$(basename "$lf")"
# literal replace of every occurrence of the capdir with the physical cwd. The awk refuses an empty capdir ITSELF
# (exit 9): index(s, "") is 1 in BSD awk, so an empty RN_OLD would loop forever if the [ -n "$old" ] guard above
# were ever lost (FILLER 208: an orphan awk outlived its test cap). rc 9 -> exit 9; any other failure -> exit 8.
RN_OLD="$old" RN_NEW="$new" LC_ALL=C awk '
  BEGIN {
    o = ENVIRON["RN_OLD"]; w = ENVIRON["RN_NEW"]; lo = length(o)
    if (lo == 0) { print "replay-node: empty capdir for the rewrite (refused, never looped)" > "/dev/stderr"; exit 9 }
  }
  { s = $0; r = ""; while ((i = index(s, o)) > 0) { r = r substr(s, 1, i - 1) w; s = substr(s, i + lo) } print r s }
' "$log" >"$dest"
rc=$?
[ "$rc" -eq 0 ] || { [ "$rc" -eq 9 ] && exit 9; exit 8; }
exit 0
