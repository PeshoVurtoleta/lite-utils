#!/bin/bash
# r-fh2c step wrapper (the research-capture.yml cap.sh pattern). Usage: cap.sh <name> <cmd> [args...]
# -> $OUT/<name>.log (provenance + output) and $OUT/<name>.rc. The .rc file says "started" until the command exits, so
# a step killed by its timeout reads as unfinished (the workflow step `exec`s this script, so the runner's signal
# reaches the shell that writes the .rc file). Env strip as research-capture.yml; TMPDIR + cwd private per step.
set -u
: "${OUT:?OUT unset}"
name="$1"; shift
log="$OUT/$name.log"; rcf="$OUT/$name.rc"
echo "started (no exit recorded: the step was killed or timed out)" > "$rcf"
work="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/fh2c-$name.XXXXXX")"
mkdir "$work/tmp"
unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS CDPATH AWK NODE
TMPDIR="$work/tmp"; export TMPDIR
{ bash "$(dirname "$0")/prov.sh"; echo "== command: $*"; echo "== cwd: $work"; echo "== begin output"; } > "$log" 2>&1
rc=0
( cd "$work" && "$@" ) >> "$log" 2>&1 </dev/null || rc=$?
echo "$rc" > "$rcf"
tail -n 40 "$log"
echo "exit code: $rc"
exit "$rc"
