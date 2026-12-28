#!/bin/bash
# cap.sh <name> <cmd> [args...] -- L3 U3 step wrapper (the research/l8-capture/cap.sh pattern).
# -> $OUT/<name>.log (provenance + output), $OUT/<name>.rc, $OUT/<name>.tmpleft (entries left in the step's private TMPDIR and cwd).
# The .rc file says "started" until the command exits, so a step killed by its timeout reads as unfinished: the workflow step
# `exec`s this script, so the runner's signal reaches the shell that writes the .rc file.
set -u
export LC_ALL=C
: "${OUT:?OUT unset}"
name="$1"; shift
log="$OUT/$name.log"; rcf="$OUT/$name.rc"
echo "started" > "$rcf"
here="$(cd "$(dirname "$0")" && pwd -P)"
work="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/l3u3-$name.XXXXXX")" || exit 2
mkdir "$work/tmp" "$work/cwd" || exit 2
unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS CDPATH AWK NODE
TMPDIR="$work/tmp"; export TMPDIR
{ bash "$here/prov.sh"; echo "== command: $*"; echo "== begin output"; } > "$log" 2>&1
rc=0
( cd "$work/cwd" && "$@" ) >> "$log" 2>&1 </dev/null || rc=$?
find "$work/tmp" "$work/cwd" -mindepth 1 -maxdepth 1 | awk 'END { print NR }' > "$OUT/$name.tmpleft"
echo "$rc" > "$rcf"
rm -rf "${work:?}"
tail -n 15 "$log"
echo "exit code: $rc"
exit "$rc"
