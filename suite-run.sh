#!/usr/bin/env bash
# suite-run.sh -- run the driver-pair tools over every pair a package declares, keep each tool's report body as that
# package's baseline, print what moved, and exit with the worst per-run verdict. A runner, not a tool: it decides
# nothing itself and never judges a baseline move.
#
#   suite-run.sh [--tools DIR] [--baseline DIR] [--timeout SEC] [--node BIN] [--only NAME[,NAME]] PKG_DIR
#   suite-run.sh --self-test         canned checks on fake tools (exit 0 / 1); takes no other argument
#   suite-run.sh -h | --help         this text
#
# Options
#   --tools DIR      the directory of the seven tool scripts (default: the directory of this script). Each tool runs
#                    as "$BASH" DIR/<tool>.sh, never through PATH.
#   --baseline DIR   the baseline root (default: PKG_DIR/bench/lite-baseline); refused when it is, or is inside,
#                    PKG_DIR/bench/lite.
#   --timeout SEC    per-run cap, 1..99999 (default 600): on expiry the tool's whole process group gets TERM, then
#                    KILL 3 s later, and that run is NO-VERDICT "timed out after SEC s (tool process group killed)".
#   --node BIN       node binary (default: $NODE, else node), resolved ONCE to an absolute executable file and passed
#                    to every tool as --node ABS. The runner itself never starts node. There is no --node-version
#                    (bytecode-budget's gate mode is not offered): a baseline is keyed on nothing.
#   --only LIST      run only the named pairs (comma separated). Applied first: only the selected pairs are validated
#                    and run; an unknown, duplicate or empty name is refused.
#   --opt=value works for every valued option; a value (and an option name) takes no newline or CR.
#
# Pairs: PKG_DIR/bench/lite/<name>/, in LC_ALL=C glob order, each with before.mjs, after.mjs and lite.conf (the
# two-driver form; a driver.mjs or a module= key is the staged form: refused, not built yet). lite.conf holds one
# key=value per line; a `#` at column 0 starts a comment, blank lines are skipped; a CR, a NUL, a 0x1f byte, a
# duplicate key, an empty value or an unknown key is refused.
#   tools=LIST        required: a comma list of allocation-diff, bytecode-budget, code-size-diff, deopt-diff, ic-diff,
#                     inlining-budget-diff, shape-diff; run in that order; no duplicate, no empty element
#   fn=LIST           --fn for each of the six tools that take it (all but allocation-diff), which need it (or a
#                     <tool>.fn=); no empty element; no space for inlining-budget-diff; '@' only for code-size-diff
#   <tool>.fn=LIST    a per-tool override of fn= (same refusals)
#   v8-flags=STR      --v8-flags for every tool, as one argument. Each tool's own allowlist checks it, so a bad flag
#                     is the ONE refusal that comes after a spawn (that tool exits 2: its run is NO-VERDICT).
#   runs=N            --runs for every tool, 2..20 (2..50 when tools= is inlining-budget-diff alone)
#   <tool>.<opt>[=V]  extras, passed in line order to a tool named in tools=: inlining-budget-diff.tiers=V,
#                     .only-fn, .concurrent, .no-bytecode; code-size-diff.tiers=V; shape-diff.include-transitions
# The runner owns --node, --out, the two positionals and bytecode-budget's --diff. Every selected pair is validated
# before the first spawn: a refusal exits 2 with nothing spawned, made or written.
#
# Per run: "$BASH" TOOLS/<tool>.sh --node ABS [--diff] [--fn F] [--v8-flags V] [--runs N] [extras] --out
#   BASE/<name>/<tool>.out PAIR/before.mjs PAIR/after.mjs, with ME unset, TMPDIR set to a private directory (removed
#   after the run), stdin /dev/null (no tool ever reads the caller's stdin) and every other variable inherited
#   (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS and CDPATH are unset first). The
#   --out directory is stable: emptied before each run and kept after it as the raw evidence.
# A run conforms when it exits 0 / 1 / 2 with exactly one stdout VERDICT SAME / DIFF / NO-VERDICT line that matches
#   the exit, is the last stdout line, ends in a newline and follows a blank line, and no stderr VERDICT line; or
#   when it exits 2 with no stdout VERDICT and exactly one stderr `VERDICT NO-VERDICT` (a refusal). Exit 2 with that
#   full stdout shape (VERDICT NO-VERDICT last, a blank line before it) plus exactly one stderr `VERDICT NO-VERDICT`
#   is NO-VERDICT "interrupted after the verdict line"; anything else is that run's NO-VERDICT "nonconforming: <why>".
# One stdout line per run: `<name> <tool>: VERDICT <word> (exit <rc>)[, <note>][, <baseline note>]` (rc = the tool's
#   raw exit status).
# Baseline: BASE/<name>/<tool>.txt = the tool's stdout after its first blank line (the head before it goes to
#   <tool>.head.txt and is never compared); <tool>.log / <tool>.err = the raw stdout / stderr of every run. Notes:
#   "new baseline"; "baseline moved" after the diff (indented 4 spaces), the old body kept as <tool>.prev.txt;
#   "baseline kept (no verdict)" for a NO-VERDICT run, which never replaces the .txt. A move never changes the exit.
# Last two stdout lines: a summary, then `VERDICT SAME|DIFF|NO-VERDICT`. Exit: the highest per-run status, 2 > 1 > 0.
# A refusal or an interrupt: `suite-run: <why>` + `VERDICT NO-VERDICT` on stderr, exit 2.
# Not run here: import-audit and alloc-per-op (one module / bench modules with no VERDICT line): run them directly.
# Locking is the caller's: hold ONE lock around the whole run (all pairs, all tools).
# Tier: the runner's logic is DETERMINISTIC; a verdict on a real pair is STATISTICAL (REPORTED only). bash >= 3.2.

unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS   # Q-ENV: no tool run sees one
unset CDPATH ME   # before the prologue (SELF, every cd); ME: inlining-budget-diff would default --fn to $ME
set -euo pipefail
shopt -u nocasematch   # an inherited BASHOPTS=nocasematch (bash >= 4.1) makes every [[ == ]] / case compare ignore letter case: ic-diff read a key that differs only in case as SAME (ic-fable-1); before any [[ == ]] or case
[[ ! -o posix ]] || set +o posix   # inherited posix mode (POSIXLY_CORRECT, SHELLOPTS=posix, sh): no <( ) on bash 3.2, other -e rules; drops the var for children; only when set: an unconditional call turns bash 3.2's expand_aliases off
# Fail closed: an exit without FINAL=1 (a planned verdict) becomes 2 NO-VERDICT, rc 0 included (a bash 3.2
# set -u abort exits 0); only an exit with DIED set (die, the -h exit) stays silent, any other prints its rc; set +e
# keeps 2 with stderr closed. Subshells do not inherit this trap (a die in $( ) sets DIED only there: the one such
# site, refuse_live in lib/common.sh, sets DIED in the main shell when its $( ) fails; no driver run is in a $( )).
# The INT / TERM / HUP trap is armed before REPORT, SELF and LC_ALL are set.
FINAL=""
DIED=""; SIG_PID=""
trap 'rc=$?; if [[ -z $FINAL ]]; then set +e; [[ -n $DIED ]] || printf "suite-run: unexpected error (exit %s)\nVERDICT NO-VERDICT\n" "$rc" >&2; exit 2; fi' EXIT
# _sig NAME: a trapped SIGINT / SIGTERM / SIGHUP. After FINAL=1 it does nothing (the planned exit stands). Else it
# ignores further signals and lists the recorded driver and every running job of this shell ($SIG_PID $(jobs -pr): a
# signal between the `&` and drv_wait's assignment leaves SIG_PID empty, jobs -pr still lists that run). It SIGKILLs
# each listed pid ONCE (a bounded exit; an interrupted run's output is never read; during drv_wait both name the same
# pid, and bash's SIGCHLD handler reaps a killed job at once, so a second kill would hit a freed pid) before it reaps
# any, then waits for each by pid. Residual: that handler may also reap a listed job between the listing and its kill.
# No operand-less wait: on bash >= 5 it also waits for a live `< <( )` writer, which is not a job (never killed) and
# which nobody drains inside the trap: a hang (lib-opus-c-1). Then it dies "interrupted (SIG<NAME>)" (stderr, and the
# report once it has its head). Before lib/common.sh is loaded there is no die: the same two lines go to stderr. bash
# runs the trap only between commands: a foreground command or a $( ) that is running when the signal lands (the
# --version / -p / --v8-options probes and other short steps; every driver run is a drv_wait job, never a $( )) ends
# first
_sig() {
  [[ -z $FINAL ]] || return 0
  trap '' INT TERM HUP
  local p k=" " l="$SIG_PID $(jobs -pr)"
  for p in $l; do [[ $k == *" $p "* ]] || { k="$k$p "; kill -KILL "$p" 2>/dev/null || true; }; done
  for p in $k; do wait "$p" 2>/dev/null || true; done
  if declare -F die >/dev/null; then die "interrupted (SIG$1)"; fi
  DIED=1; printf 'suite-run: interrupted (SIG%s)\nVERDICT NO-VERDICT\n' "$1" >&2; exit 2
}
sig_arm() { trap '_sig INT' INT; trap '_sig TERM' TERM; trap '_sig HUP' HUP; }
drv_wait() { SIG_PID=$!; DRV_RC=0; wait "$SIG_PID" || DRV_RC=$?; SIG_PID=""; }   # the job just started with &
DRV_RC=0
sig_arm
REPORT=""   # die reads it: an inherited $REPORT is never a report file
SELF="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
export LC_ALL=C   # byte-wise sort / awk: stable multisets, emoji stripped as bytes
# ---------------------------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------------------------
die() { # the report gets the line only from the main shell and only once it has its head (a 0-byte report stays 0 bytes);
  # DIED first: the EXIT trap stays silent (lib/prologue.sh)
  DIED=1
  printf 'suite-run: %s\nVERDICT NO-VERDICT\n' "$*" >&2
  if [[ $BASH_SUBSHELL -eq 0 && -s "${REPORT:-/dev/null}" ]]; then { printf 'suite-run: %s\nVERDICT NO-VERDICT\n' "$*" >>"$REPORT"; } 2>/dev/null || true; fi
  exit 2
}
say() { printf '%s\n' "$*" | tee -a "$REPORT"; }
sha8() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | tr -d '\\' | cut -c1-8; }
usage() { sed -n '2,/^$/{s/^# \{0,1\}//;p;}' "$0"; }
multiset() { sort | uniq -c; }   # the ONE multiset: judge() and --self-test both use it (never sort -u)
devino() { # device:inode, following symlinks (GNU stat, else BSD / macOS stat)
  if stat -L -c '%d:%i' -- "$1" >/dev/null 2>&1; then stat -L -c '%d:%i' -- "$1"; else stat -L -f '%d:%i' -- "$1"; fi
}
top_of() { # dir file: 0 and TOP_OF = the toplevel of the work tree around dir; 1 outside a work tree (or no git); dies
  # on any other git answer, naming file. The classifier is is_tracked's (lib/tracked.sh), copied word for word.
  local d="$1" out rc=0 l
  TOP_OF=""
  command -v git >/dev/null 2>&1 || return 1
  out=$(LC_ALL=C git -C "$d" rev-parse --is-inside-work-tree 2>&1) || rc=$?
  l=${out%%$'\n'*}
  if [[ $rc -ne 0 ]]; then
    case "$l" in "fatal: not a git repository (or any "*) return 1 ;; esac
  elif [[ "$out" == false ]]; then
    return 1
  elif [[ "$out" == true ]]; then
    rc=0
    out=$(LC_ALL=C git -C "$d" rev-parse --show-toplevel 2>&1) || rc=$?
    l=${out%%$'\n'*}
    [[ $rc -ne 0 ]] || { TOP_OF="$out"; return 0; }
  fi
  die "${what:-top_of}: git failed while checking whether $2 is tracked (${l:-no output, exit $rc}): fix it (e.g. git config --global --add safe.directory DIR) or use --before-ref"
}
live_tops() { # file dirs...: LIVE_TOPS = the repo toplevels around cwd, --after, --repo and each given dir (sort -u, one
  # per line); a git error dies naming file (top_of). CURRENT shell only: never in $( ), <( ) or a pipe
  local f="$1" x r t="" TOP_OF=""
  shift
  LIVE_TOPS=""
  if top_of . "$f"; then t="$t$TOP_OF"$'\n'; fi
  if [[ -n "$AFTER_FILE" ]] && top_of "$(dirname -- "$AFTER_FILE")" "$f"; then t="$t$TOP_OF"$'\n'; fi
  if [[ -L "$AFTER_FILE" && -e "$AFTER_FILE" ]]; then
    r=$(resolve_links "$AFTER_FILE" 2>/dev/null) || die "--after: cannot resolve its symlink chain: $AFTER_FILE"
    if top_of "$(dirname -- "$r")" "$f"; then t="$t$TOP_OF"$'\n'; fi
  fi
  if [[ -n "$REPO" ]] && top_of "$REPO" "$f"; then t="$t$TOP_OF"$'\n'; fi
  for x in "$@"; do if top_of "$x" "$f"; then t="$t$TOP_OF"$'\n'; fi; done
  [[ -z "$t" ]] || LIVE_TOPS=$(printf '%s' "$t" | sort -u)
}
resolve_links() { # path: follow a symlink chain (at most 40 hops) and print its end. A relative link joins onto the
  # PHYSICAL directory of the link (a logical join collapses a symlinked dir's '..' onto the wrong parent); dies if
  # that directory cannot be entered
  local p="$1" l n=0 d
  while [[ -L "$p" ]]; do
    n=$((n + 1)); [[ $n -le 40 ]] || die "symlink chain too long (or a loop) at $1"
    l=$(readlink -- "$p") || die "cannot read the symlink $p (in the chain of $1)"
    case "$l" in /*) p="$l" ;; *) d=$(dirname -- "$p"); [[ $d != -* ]] || d="./$d"
      d=$(CDPATH= cd -P -- "$d" 2>/dev/null && pwd -P) || die "cannot resolve the directory of $p (a link in the symlink chain of $1)"; p="$d/$l" ;; esac
  done
  printf '%s\n' "$p"
}
is_tracked() { # path: 0 iff git tracks it in the work tree around it
  local d b
  d=$(dirname -- "$1"); [[ $d != -* ]] || d="./$d"
  d=$(CDPATH= cd -P -- "$d" 2>/dev/null && pwd -P) || return 1
  b=$(basename -- "$1")
  git -C "$d" rev-parse --is-inside-work-tree >/dev/null 2>&1 && git -C "$d" ls-files --error-unmatch -- "$b" >/dev/null 2>&1
}
refuse_live() { # file label: die unless file is a FROZEN copy (not tracked, not an alias of a tracked file)
  local f="$1" what="$2" p me top t LIVE_TOPS=""
  p=$(resolve_links "$f") || { DIED=1; exit 2; }   # its die ran in the $( ) (DIED unset here)
  for t in "$f" "$p"; do
    if is_tracked "$t"; then die "$what is a git-tracked working-tree file ($t): use a FROZEN copy (untracked) or --before-ref"; fi
  done
  me=$(devino "$f")
  live_tops "$f" "$(dirname -- "$f")" "$(dirname -- "$p")"
  while IFS= read -r top; do
    [[ -n "$top" ]] || continue
    for t in "$top/Signal.js" "$top/$(basename -- "$f")" "$top/$(basename -- "$p")" \
      ${AFTER_FILE:+"$top/$(basename -- "$AFTER_FILE")"}; do
      if [[ -e "$t" ]] && [[ "$(devino "$t")" == "$me" ]] && is_tracked "$t"; then
        die "$what is the same file as the live $t (hard link / symlink): use a FROZEN copy or --before-ref"
      fi
    done
  done < <(printf '%s\n' "$LIVE_TOPS")
}
rep_refuse() { # file...: die if a file this run writes in place in OUT (report.txt, and each name in OUT_NAMES) is one of
  # this run's own input files (-ef: the same file under any name; an empty operand never matches). Cold path, before any spawn or write
  local x n
  for n in report.txt ${OUT_NAMES-}; do
    for x in "$@"; do
      [[ -z "$x" || ! "$OUT/$n" -ef "$x" ]] || die "--out: $OUT/$n is an input file of this run ($x): the run would overwrite it"
    done
  done
}
worst() { # NO-VERDICT > DIFF > SAME
  if [[ $1 == NO-VERDICT || $2 == NO-VERDICT ]]; then echo NO-VERDICT
  elif [[ $1 == DIFF || $2 == DIFF ]]; then echo DIFF
  else echo SAME; fi
}
nl_refuse() { # label str...: die if any str holds a newline or a CR (a path the report prints would forge report lines);
  # the value is never printed
  local l="$1" s
  shift
  for s in "$@"; do
    case "$s" in *$'\n'*|*$'\r'*) die "$l: a newline or a CR is not allowed (it would forge report lines)" ;; esac
  done
}
nl_dir() { # label dir: nl_refuse dir and the name the head prints for dir once `mkdir -p` made it (read-only, no write).
  # P = mkdir -p's physical walk, replayed: the deepest existing ancestor (the OUT_UP walk, its `!= .` guard kept) by
  # cd -P, then the rest one name at a time (an existing name -> cd -P, a new name is a new real dir, `..` pops a new
  # name, else goes to the physical parent). The head prints the logical name (PWD joined, `.` / `..` folded) when it is
  # -ef P (the same walk over it ends at P), else P (pwd -P). An unreplayable walk (a file or a dangling link in the way)
  # checks nothing more: the root's own check or mkdir dies, and its post-resolve backstop stays
  local x e t c cur new p="" lg=""
  nl_refuse "$1" "$2"
  t="$2"; [[ $t == /* ]] || t="$PWD/$t"
  while [[ -n $t ]]; do
    c=${t%%/*}; if [[ $t == */* ]]; then t=${t#*/}; else t=""; fi
    case "$c" in ""|.) ;; ..) lg=${lg%/*} ;; *) lg="$lg/$c" ;; esac
  done
  for x in "$2" "${lg:-/}"; do
    [[ $x != -* ]] || x="./$x"
    e=$x; while [[ ! -e "$e" && ! -L "$e" && "$e" != . ]]; do e=$(dirname -- "$e"); done
    if [[ $e == . ]]; then t=$x; else t=${x#"$e"}; fi
    cur=$(CDPATH= cd -P -- "$e" 2>/dev/null && pwd -P) || break
    new=""
    while [[ -n $t ]]; do
      c=${t%%/*}; if [[ $t == */* ]]; then t=${t#*/}; else t=""; fi
      case "$c" in
        ""|.) ;;
        ..) if [[ -n $new ]]; then new=${new%/*}; else cur=${cur%/*}; fi ;;
        *) if [[ -z $new && ( -e "$cur/$c" || -L "$cur/$c" ) ]]; then cur=$(CDPATH= cd -P -- "$cur/$c" 2>/dev/null && pwd -P) || break 2
           else new="$new/$c"; fi ;;
      esac
    done
    cur="${cur%/}$new"; [[ -n $cur ]] || cur=/
    if [[ -z $p ]]; then p=$cur; elif [[ $cur == "$p" ]]; then p=${lg:-/}; fi
  done
  [[ -z $p ]] || nl_refuse "$1" "$p"
}

# ---------------------------------------------------------------------------------------------
# state, _sig, the EXIT chain (cold)
# ---------------------------------------------------------------------------------------------
REPORT=/dev/null   # say / die: the runner has no report file
WORK=""; SIG_PGID=""; SIG_WPID=""; ST_D=""
TOOL_NAMES="allocation-diff bytecode-budget code-size-diff deopt-diff ic-diff inlining-budget-diff shape-diff"
US=$'\037'
# sr_cleanup: the cleanup-trap hook (EXIT and _sig); G2 adds the stage removal here. ST_D = the --self-test directory
sr_cleanup() {
  [[ -z "$WORK" || ! -d "$WORK" ]] || rm -rf -- "$WORK"
  [[ -z "$ST_D" || ! -d "$ST_D" ]] || { st_reap; rm -rf -- "$ST_D"; }
}
# _sig: lib/prologue.sh's, plus the SIGKILL of the watchdog / tool process groups and the WORK removal
_sig() {
  [[ -z "$FINAL" ]] || return 0
  trap '' INT TERM HUP
  if [[ -n "$SIG_WPID" ]]; then
    kill -KILL -- -"$SIG_WPID" 2>/dev/null || true
    kill -KILL "$SIG_WPID" 2>/dev/null || true
  fi
  if [[ -n "$SIG_PGID" ]]; then
    kill -KILL -- -"$SIG_PGID" 2>/dev/null || true
  fi
  local p k=" " l="$SIG_PID $SIG_WPID $(jobs -pr)"
  for p in $l; do
    [[ $k == *" $p "* ]] || { k="$k$p "; kill -KILL "$p" 2>/dev/null || true; }
  done
  for p in $k; do wait "$p" 2>/dev/null || true; done
  sr_cleanup
  die "interrupted (SIG$1)"
}
# sr_exit_chain: one EXIT trap that runs sr_cleanup, then the shared one (lib/prologue.sh) with $? restored
sr_exit_chain() {
  local old
  eval "set -- $(trap -p EXIT)"; old=${3:-}
  # shellcheck disable=SC2064
  trap "sr_rc=\$?; set +e; sr_cleanup; (exit \$sr_rc); $old" EXIT
}
sr_exit_chain

# ---------------------------------------------------------------------------------------------
# options (every check below runs before any spawn, mkdir or write)
# ---------------------------------------------------------------------------------------------
TOOLS=""; BASE=""; TMO=600; NODE_ARG="${NODE:-node}"; ONLY=""; SELFTEST=0; POS=(); GOTOPT=" "
OPTS="--tools --baseline --timeout --node --only --self-test --help"
hint() {
  local o
  for o in $OPTS; do
    if [[ "$o" == "$1"* || "$1" == "$o"* ]]; then printf ' (did you mean %s?)' "$o"; return 0; fi
  done
}
need() { # value from --opt=value (returns 0) or from the next argument (returns 1: caller shifts)
  if [[ -n "$v" ]]; then return 0; fi
  [[ $# -ge 2 ]] || die "$a needs a value"
  v="$2"; return 1
}
while [[ $# -gt 0 ]]; do
  a="$1"; v=""; EQ=0
  case "$a" in --*=*) v="${a#*=}"; a="${a%%=*}"; EQ=1 ;; esac
  case "$a" in
    -h|--help) [[ $EQ -eq 0 ]] || die "$a takes no value"; usage; DIED=1; exit 2 ;;
    --self-test) [[ $EQ -eq 0 ]] || die "$a takes no value"; SELFTEST=1 ;;
    --tools|--baseline|--timeout|--node|--only)
      [[ "$GOTOPT" != *" $a "* ]] || die "$a given twice"
      GOTOPT="$GOTOPT $a "
      if [[ $EQ -eq 0 ]] && ! need "$@"; then shift; fi
      nl_refuse "$a" "$v"
      [[ -n "$v" ]] || die "$a needs a non-empty value"
      case "$a" in
        --tools) TOOLS="$v" ;; --baseline) BASE="$v" ;; --timeout) TMO="$v" ;; --node) NODE_ARG="$v" ;;
        --only) ONLY="$v" ;;
      esac ;;
    -*$'\n'*|-*$'\r'*) nl_refuse "unknown option" "$a" ;;   # G-X6: never echo the option name
    -*) die "unknown option $a$(hint "$a") (see --help)" ;;
    *) POS+=("$a") ;;
  esac
  shift
done

# ---------------------------------------------------------------------------------------------
# --self-test (cold): the runner itself ("$BASH" "$SELF") over fake tools; everything lives in ONE private dir, ST_D
# ---------------------------------------------------------------------------------------------
ST_OK=0; ST_BAD=0; ST_ALIVE=0; ST_PATH=$PATH; ST_G=$'tools=deopt-diff\nfn=add\n'; R_RC=0; OKT=""
ST_KEPT=", baseline kept (no verdict)"
# st_fake: the text of every fake <tool>.sh. It appends one block per spawn to ../led (argv one per line, ME, TMPDIR,
# stdin, the --out directory as found, its pid), makes its --out directory as a tool does, then replays
# ../ctl/<tool>.{out,err,rc}. ../ctl/<tool>.mode: grand = a grandchild `sleep 300`, then wait; grandterm = the same
# with TERM ignored; termsame = on TERM print the canned stdout and exit 0. Those three log "<pid> <pgid>" for
# themselves and for the grandchild in ../pids
st_fake() {
  cat <<'ST_FAKE'
#!/bin/bash
t=${0##*/}; t=${t%.sh}; D=${0%/*}/..; c=$D/ctl/$t; o=""; p=""; m=plain
if IFS= read -r -t 2 s || [ -n "$s" ]; then s=data; else s=eof; fi
{
  printf '== %s\n' "$t"
  for x in "$@"; do
    printf 'arg %s\n' "$x"
    [ "$p" != --out ] || o=$x
    p=$x
  done
  if [ "${ME+x}" = x ]; then echo "me set"; else echo "me unset"; fi
  echo "tmpdir ${TMPDIR-}"
  if [ -d "${TMPDIR-}" ] && [ -z "$(ls -A "$TMPDIR")" ]; then echo "tmpok y"; else echo "tmpok n"; fi
  echo "stdin $s"
  echo "outarg $o"
  if [ ! -e "$o" ] && [ ! -L "$o" ]; then echo "outstate absent"
  elif [ -d "$o" ] && [ -z "$(ls -A "$o")" ]; then echo "outstate empty"
  else echo "outstate stale"; fi
  echo "pid $$"
} >>"$D/led"
[ -z "$o" ] || { mkdir -p "$o" && : >"$o/ev"; }
[ ! -f "$c.mode" ] || m=$(cat "$c.mode")
case $m in
  grand|grandterm|termsame)
    g=$(ps -o pgid= -p $$ | tr -d ' ')
    [ "$m" != grandterm ] || trap '' TERM
    [ "$m" != termsame ] || trap 'cat "$c.out"; exit 0' TERM
    sleep 300 &
    printf '%s %s\n%s %s\n' "$$" "$g" "$!" "$g" >>"$D/pids"
    if [ "$m" = grandterm ]; then k=0; while [ "$k" -lt 15 ]; do sleep 1; k=$((k + 1)); done; exit 0; fi
    wait
    exit 0 ;;
esac
[ ! -f "$c.out" ] || cat "$c.out"
[ ! -f "$c.err" ] || cat "$c.err" >&2
r=0; [ ! -f "$c.rc" ] || r=$(cat "$c.rc")
exit "$r"
ST_FAKE
}
st_check() { # label got want: "ok <label>", or "FAIL <label>: <got>" + "  want: <want>"
  if [[ "$2" == "$3" ]]; then ST_OK=$((ST_OK + 1)); echo "ok $1"
  else ST_BAD=$((ST_BAD + 1)); echo "FAIL $1: $2"; echo "  want: $3"; fi
}
st_flat() { [[ ! -f "$1" ]] || tr '\n' '|' <"$1"; }   # file: its lines joined by | (a check value is one line)
st_count() { local n=0; [[ ! -f "$2" ]] || n=$(grep -c -E -- "$1" "$2" || true); printf '%s' "$n"; }   # ERE file
st_led() { [[ ! -f "$ST_D/led" ]] || { grep -E -- "$1" "$ST_D/led" || true; } | tr '\n' '|'; }   # ERE: ledger lines
st_eq() { if cmp -s -- "$1" "$2" 2>/dev/null; then printf equal; else printf differs; fi; }
st_has() { if [[ -e "$1" || -L "$1" ]]; then printf yes; else printf no; fi; }
st_tmpn() { printf '%s' "$(($(ls -A "$ST_D/rtmp" 2>/dev/null | wc -l)))"; }   # entries left in the runner's TMPDIR
st_line() { grep '^a deopt-diff: ' "$ST_D/r.out" || true; }   # the run line of pair a
st_pkg() { # a fresh package, baseline root, control dir, runner TMPDIR and ledgers
  rm -rf -- "$ST_D/pkg" "$ST_D/base" "$ST_D/ctl" "$ST_D/rtmp" "$ST_D/led" "$ST_D/pids"
  mkdir -p -- "$ST_D/pkg/bench/lite" "$ST_D/ctl" "$ST_D/rtmp"
}
st_pair() { # name conf: one two-driver pair
  local p="$ST_D/pkg/bench/lite/$1"
  mkdir -p -- "$p"
  printf 'export default 1;\n' >"$p/before.mjs"; printf 'export default 2;\n' >"$p/after.mjs"
  printf '%s' "$2" >"$p/lite.conf"
}
st_tool() { # tool rc stdout [stderr] [mode]: what the fake <tool>.sh replays (a 0x01 byte in stdout stands for NUL)
  local c="$ST_D/ctl/$1"
  rm -f -- "$c.err" "$c.mode"
  printf '%s\n' "$2" >"$c.rc"; printf '%s' "$3" | tr '\001' '\000' >"$c.out"
  [[ -z "${4:-}" ]] || printf '%s' "$4" >"$c.err"
  [[ -z "${5:-}" ]] || printf '%s\n' "$5" >"$c.mode"
}
st_ok() { OKT="head line"$'\n\n'"${2:-body line}"$'\n\n'"VERDICT $1"$'\n'; }   # word [body]: OKT = a conforming report
# st_run0 args...: one runner invocation; R_RC, $ST_D/r.out, $ST_D/r.err. The runner gets a private TMPDIR, an exported
# ME and a stdin that carries data (it must keep both from every tool). st_run: the same over the fixture of st_pkg
st_run0() {
  R_RC=0
  env TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_PATH" "$BASH" "$SELF" "$@" >"$ST_D/r.out" 2>"$ST_D/r.err" \
    <"$ST_D/stdin.txt" || R_RC=$?
}
st_run() { st_run0 --tools "$ST_D/tools" --node "$ST_D/node" --baseline "$ST_D/base" ${1+"$@"} "$ST_D/pkg"; }
# st_reap: SIGKILL by pid what the fakes of a timeout row left ($ST_D/pids), a pid only while it is still in the
# process group it logged (a recycled pid is never touched). ST_ALIVE = how many were still there. st_dead: the same
# after waiting up to ~3 s for those pids to leave the process table (a killed orphan is reaped a moment later)
st_reap() {
  local p g
  ST_ALIVE=0
  [[ -f "$ST_D/pids" ]] || return 0
  while read -r p g; do
    case "$p$g" in ''|*[!0-9]*) continue ;; esac
    kill -0 "$p" 2>/dev/null || continue
    ST_ALIVE=$((ST_ALIVE + 1))
    [[ "$(ps -o pgid= -p "$p" 2>/dev/null | tr -d ' ')" != "$g" ]] || kill -KILL "$p" 2>/dev/null || true
  done <"$ST_D/pids"
  rm -f -- "$ST_D/pids"
}
st_dead() {
  local p g k=0 any=1
  while [[ $any -eq 1 && $k -lt 30 && -f "$ST_D/pids" ]]; do
    any=0
    while read -r p g; do
      case "$p" in ''|*[!0-9]*) continue ;; esac
      ! kill -0 "$p" 2>/dev/null || any=1
    done <"$ST_D/pids"
    [[ $any -eq 0 ]] || { sleep 0.1; k=$((k + 1)); }
  done
  st_reap
}
# st_ref id label msg: the last runner invocation was a refusal that touched nothing (ASSERTION 1)
st_ref() {
  local g="exit $R_RC|$(st_flat "$ST_D/r.err")spawns $(st_count '^== ' "$ST_D/led")"
  g="$g, baseline dir $(st_has "$ST_D/base"), stdout lines $(st_count '' "$ST_D/r.out"), tmp $(st_tmpn)"
  st_check "$1 $2 -> refused, nothing spawned or made" "$g" \
    "exit 2|suite-run: $3|VERDICT NO-VERDICT|spawns 0, baseline dir no, stdout lines 0, tmp 0"
}
st_r() { st_pkg; st_pair a "$3"; st_run; st_ref "$1" "$2" "$4"; }   # id label conf msg: a one-pair refusal
# st_c id label rc stdout stderr status word note: one deopt-diff run of pair a against the A5 classifier (ASSERTION 2)
st_c() {
  local g bn=$ST_KEPT wt=no
  [[ $6 -eq 2 ]] || { bn=", new baseline"; wt=yes; }
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff "$3" "$4" "$5"; st_run
  g="exit $R_RC|$(st_line)|last line $(tail -n 1 "$ST_D/r.out")|VERDICT lines $(st_count '^VERDICT ' "$ST_D/r.out")"
  g="$g, .txt $(st_has "$ST_D/base/a/deopt-diff.txt")"
  st_check "$1 $2" "$g" \
    "exit $6|a deopt-diff: VERDICT $7 (exit $3)$8$bn|last line VERDICT $7|VERDICT lines 1, .txt $wt"
}
# st_to id label mode exit bound: `--timeout 1` against a fake that outlives it (ASSERTION 4); wall by $SECONDS
st_to() {
  local g t0 b="over $5 s" np w="timed out after 1 s (tool process group killed)"
  st_pkg; st_pair a "$ST_G"; st_ok SAME; st_tool deopt-diff 0 "$OKT" "" "$3"
  t0=$SECONDS; st_run --timeout 1
  [[ $((SECONDS - t0)) -gt $5 ]] || b="within $5 s"
  np=$(st_count '' "$ST_D/pids"); st_dead
  g="exit $R_RC|$(st_line)|$b|ledger pids $np, alive $ST_ALIVE"
  g="$g|job notices on stderr $(st_count 'Terminated|Killed|^\[[0-9]+\]' "$ST_D/r.err")|tmp $(st_tmpn)"
  w="exit 2|a deopt-diff: VERDICT NO-VERDICT (exit $4), $w$ST_KEPT|within $5 s"
  st_check "$1 $2" "$g" "$w|ledger pids 2, alive 0|job notices on stderr 0|tmp 0"
}
self_test() {
  local x t l w g a b seq bad wk nw same moved rmb mvb B RL S D N NV VN NC RN CM L
  x=$(mktemp -d "${TMPDIR:-/tmp}/sr-st.XXXXXX" 2>/dev/null) || x=""
  if [[ -n $x ]]; then
    [[ $x == /* ]] || x="$PWD/$x"
    ST_D=$x; x=$(cd -- "$x" 2>/dev/null && pwd) || x=""
  fi
  case "$x" in
    ""|*$'\n'*|*$'\r'*)
      echo "FAIL S00 setup: mktemp -d (TMPDIR) gave no usable private directory"
      echo "self-test: 1 check(s) FAILED (0 ok)"; FINAL=1; exit 1 ;;
  esac
  ST_D=$x
  mkdir -p -- "$ST_D/tools" "$ST_D/shim"
  st_fake >"$ST_D/tools/deopt-diff.sh"
  for t in $TOOL_NAMES; do [[ $t == deopt-diff ]] || cp -- "$ST_D/tools/deopt-diff.sh" "$ST_D/tools/$t.sh"; done
  printf '%s\n' '#!/bin/sh' 'echo "$$ $*" >>"${0%/*}/node.led"' 'exit 97' >"$ST_D/node"; chmod +x "$ST_D/node"
  printf 'caller stdin line %s\n' 1 2 3 4 5 6 7 8 >"$ST_D/stdin.txt"
  st_ok SAME; S=$OKT; st_ok DIFF; D=$OKT; st_ok NO-VERDICT; N=$OKT

  # ASSERTION 1: 16 refusals -> exit 2, two stderr lines, nothing spawned, made or left
  RN="runs= must be an integer in [2, 20] (50: tools=inlining-budget-diff alone), got"
  CM="an empty element (a leading, trailing or doubled comma) in"
  st_r R01 "V1 a fn tool with no fn=" $'tools=deopt-diff\n' "a: deopt-diff needs fn= (or deopt-diff.fn=)"
  st_r R02 "V2 an unknown key" "${ST_G}bogus=1"$'\n' "a: lite.conf line 3: unknown key 'bogus'"
  st_r R03 "V3 a runner-owned option as an extra" "${ST_G}deopt-diff.out=x"$'\n' \
    "a: lite.conf line 3: deopt-diff.out is not an allowed extra (allowed: fn)"
  st_r R04 "V4 a tool that is not a driver-pair tool" $'tools=import-audit\nfn=add\n' \
    "a: tools=: 'import-audit' is not a driver-pair tool (one of: $TOOL_NAMES)"
  st_pkg; st_pair a "$ST_G"; st_run0 --node "$ST_D/node" --baseline "$ST_D/base" "$ST_D/pkg" --tools
  st_ref R05 "V6 --tools as the last argument" "--tools needs a value"
  st_r R06 "A2 a space in the fn inlining-budget-diff gets" $'tools=inlining-budget-diff\nfn=a b\n' \
    "a: inlining-budget-diff fn: a space is not allowed (it splits --fn on comma and space)"
  st_r R07 "A2 an @ in a deopt-diff fn" $'tools=deopt-diff\nfn=add@1\n' \
    "a: deopt-diff fn: '@' is not allowed (name@path targets are code-size-diff only)"
  st_r R08 "A2 an empty fn=" $'tools=deopt-diff\nfn=\n' "a: lite.conf line 2: fn needs a non-empty value (fn=...)"
  st_r R09 "A2 a trailing comma in fn=" $'tools=deopt-diff\nfn=add,\n' "a: fn=: $CM 'add,'"
  st_r R10 "A2 a doubled comma in fn=" $'tools=deopt-diff\nfn=add,,sub\n' "a: fn=: $CM 'add,,sub'"
  st_r R11 "A4 runs=1" "${ST_G}runs=1"$'\n' "a: $RN '1'"
  st_r R12 "A4 runs=30 with deopt-diff" "${ST_G}runs=30"$'\n' "a: $RN '30'"
  st_r R13 "a duplicate key" "${ST_G}fn=sub"$'\n' "a: lite.conf line 3: key 'fn' given twice"
  st_r R14 "an extra for a tool that tools= does not name" "${ST_G}shape-diff.include-transitions"$'\n' \
    "a: lite.conf: shape-diff.include-transitions names a tool that is not in tools="
  st_pkg; st_pair a "$ST_G"; st_run --only nosuch
  st_ref R15 "--only names no pair" "--only: no pair named 'nosuch' under PKG_DIR/bench/lite/"
  st_pkg; st_pair a "$ST_G"; st_pair b "${ST_G}bogus=1"$'\n'; st_run
  st_ref R16 "V5 pair a valid, pair b not (nothing of pair a ran)" "b: lite.conf line 3: unknown key 'bogus'"

  # ASSERTION 2: the 17 conformance cases, then C18 / C19 (D-6 non-blank, NUL) and C20 (two stderr VERDICT lines)
  NV=$'head line\n\nbody line\n'; VN=$'VERDICT NO-VERDICT\n'; NC=", nonconforming:"
  st_c C01 "exit 0 + VERDICT SAME -> SAME" 0 "$S" "" 0 SAME ""
  st_c C02 "exit 1 + VERDICT DIFF -> DIFF" 1 "$D" "" 1 DIFF ""
  st_c C03 "exit 2 + stdout VERDICT NO-VERDICT -> NO-VERDICT, no note" 2 "$N" "" 2 NO-VERDICT ""
  st_c C04 "the refusal shape -> NO-VERDICT, no note" 2 "" "tool: bad option"$'\n'"$VN" 2 NO-VERDICT ""
  st_c C05 "D-11 the stdout verdict shape + one stderr VERDICT NO-VERDICT -> its note" 2 "$N" "$VN" 2 NO-VERDICT \
    ", interrupted after the verdict line"
  st_c C06 "exit 0 and no VERDICT line -> nonconforming" 0 "$NV" "" 2 NO-VERDICT \
    "$NC exit 0 with no stdout VERDICT line"
  st_c C07 "VERDICT DIFF with exit 0 -> nonconforming" 0 "$D" "" 2 NO-VERDICT "$NC VERDICT DIFF with exit 0"
  st_c C08 "a VERDICT line on stderr only -> nonconforming" 0 "$NV" $'VERDICT SAME\n' 2 NO-VERDICT \
    "$NC exit 0 with no stdout VERDICT line"
  st_c C09 "two stdout VERDICT lines -> nonconforming" 0 "$S"$'\nVERDICT SAME\n' "" 2 NO-VERDICT \
    "$NC 2 stdout VERDICT lines"
  st_c C10 "exit 3 -> nonconforming" 3 "$S" "" 2 NO-VERDICT "$NC exit 3 (a tool exits 0, 1 or 2)"
  st_c C11 "exit 137 -> nonconforming" 137 "$S" "" 2 NO-VERDICT "$NC exit 137 (a tool exits 0, 1 or 2)"
  st_c C12 "exit 2 and no output -> nonconforming" 2 "" "" 2 NO-VERDICT \
    "$NC exit 2 with no stdout VERDICT and 0 stderr VERDICT line(s) (a refusal has 1)"
  st_c C13 "X1 (D-5) exit 0 + VERDICT SAME + a stderr VERDICT line -> nonconforming" 0 "$S" "$VN" 2 NO-VERDICT \
    "$NC 1 stderr VERDICT line(s) beside the stdout verdict"
  st_c C14 "X2 (D-6) a VERDICT line alone, no blank line before it -> nonconforming" 0 $'VERDICT SAME\n' "" 2 \
    NO-VERDICT "$NC no blank line before the VERDICT line"
  st_ok ZERO
  st_c C15 "X5 (D-5) VERDICT ZERO -> nonconforming" 0 "$OKT" "" 2 NO-VERDICT \
    "$NC a VERDICT word other than SAME, DIFF or NO-VERDICT"
  st_c C16 "a line after the VERDICT line -> nonconforming" 0 "${S}trailing line"$'\n' "" 2 NO-VERDICT \
    "$NC the VERDICT line is not the last stdout line"
  x=${S%$'\n'}
  st_c C17 "no trailing newline -> nonconforming" 0 "$x" "" 2 NO-VERDICT \
    "$NC stdout does not end in a newline"
  st_c C18 "(D-6) a non-blank line before the VERDICT line -> nonconforming" 0 "${NV}VERDICT SAME"$'\n' "" 2 \
    NO-VERDICT "$NC no blank line before the VERDICT line"
  st_c C19 "a NUL byte in stdout -> nonconforming" 0 $'head line\n\nbody\001line\n\nVERDICT SAME\n' "" 2 NO-VERDICT \
    "$NC a NUL byte in stdout"
  st_c C20 "exit 2, no stdout VERDICT, TWO stderr VERDICT NO-VERDICT lines -> nonconforming" 2 "" "$VN$VN" 2 \
    NO-VERDICT "$NC exit 2 with no stdout VERDICT and 2 stderr VERDICT line(s) (a refusal has 1)"

  # ASSERTION 3: the exit is the worst run; the baseline (one fixture, five invocations, E03 - E09)
  st_pkg; st_pair a $'tools=deopt-diff,ic-diff\nfn=add\n'; st_tool deopt-diff 0 "$S"; st_tool ic-diff 1 "$D"; st_run
  st_check "E01 SAME + DIFF -> exit 1, last line VERDICT DIFF" "exit $R_RC|$(tail -n 2 "$ST_D/r.out" | tr '\n' '|')" \
    "exit 1|suite-run: 2 run(s) over 1 pair(s): 1 SAME, 1 DIFF, 0 NO-VERDICT|VERDICT DIFF|"
  st_pkg; st_pair a $'tools=deopt-diff,shape-diff,ic-diff\nfn=add\n'
  st_tool deopt-diff 0 "$S"; st_tool ic-diff 1 "$D"; st_tool shape-diff 2 "$N"; st_run
  st_check "E02 SAME + NO-VERDICT + DIFF (the worst run in the middle) -> exit 2, last line VERDICT NO-VERDICT" \
    "exit $R_RC|$(tail -n 2 "$ST_D/r.out" | tr '\n' '|')" \
    "exit 2|suite-run: 3 run(s) over 1 pair(s): 1 SAME, 1 DIFF, 1 NO-VERDICT|VERDICT NO-VERDICT|"
  B="$ST_D/base/a/deopt-diff"; RL="a deopt-diff: VERDICT"
  st_pkg; st_pair a "$ST_G"; st_ok SAME "body one"; st_tool deopt-diff 0 "$OKT"; st_run
  st_check "E03 a first run -> new baseline: .txt = stdout after its first blank line, .head.txt = the head" \
    "exit $R_RC|$(st_line)|$(st_flat "$B.txt")$(st_flat "$B.head.txt")" \
    "exit 0|$RL SAME (exit 0), new baseline|body one||VERDICT SAME|head line|"
  cp -- "$B.txt" "$ST_D/b1" 2>/dev/null || true
  mkdir -p -- "$B.out"; : >"$B.out/stale"
  st_run
  st_check "E04 A/A, the same bytes again -> no note, .txt cmp-equal, no .prev.txt" \
    "exit $R_RC|$(st_line)|.txt $(st_eq "$B.txt" "$ST_D/b1")|.prev.txt $(st_has "$B.prev.txt")" \
    "exit 0|$RL SAME (exit 0)|.txt equal|.prev.txt no"
  st_check "E05 (A1) --out is exactly BASE/<name>/<tool>.out on both invocations" "$(st_led '^outarg ')" \
    "outarg $B.out|outarg $B.out|"
  st_check "E06 (A1) a stale entry planted in the --out directory is gone when the tool starts" \
    "$(st_led '^outstate ')planted entry $(st_has "$B.out/stale"), the tool's own $(st_has "$B.out/ev")" \
    "outstate absent|outstate absent|planted entry no, the tool's own yes"
  st_tool deopt-diff 0 $'other head\n\nbody one\n\nVERDICT SAME\n'; st_run
  g="exit $R_RC|$(st_line)|.txt $(st_eq "$B.txt" "$ST_D/b1")|.prev.txt $(st_has "$B.prev.txt")"
  st_check "E07 a head-only change moves nothing" "$g|$(st_flat "$B.head.txt")" \
    "exit 0|$RL SAME (exit 0)|.txt equal|.prev.txt no|other head|"
  st_ok SAME "body two"; st_tool deopt-diff 0 "$OKT"; st_run
  g="exit $R_RC|$(grep '^    [<>] ' "$ST_D/r.out" | tr '\n' '|')$(st_line)"
  st_check "E08 a body move keeps the exit: the indented diff, the note, .prev.txt cmp-equal the old body" \
    "$g|.prev.txt $(st_eq "$B.prev.txt" "$ST_D/b1")|$(st_flat "$B.txt")" \
    "exit 0|    < body one|    > body two|$RL SAME (exit 0), baseline moved|.prev.txt equal|body two||VERDICT SAME|"
  cp -- "$B.txt" "$ST_D/b2" 2>/dev/null || true
  st_ok NO-VERDICT "body three"; st_tool deopt-diff 2 "$OKT"; st_run
  g="exit $R_RC|$(st_line)|.txt $(st_eq "$B.txt" "$ST_D/b2")|.prev.txt $(st_eq "$B.prev.txt" "$ST_D/b1")"
  st_check "E09 a status-2 run leaves .txt cmp-equal (baseline kept); .log is its raw stdout" \
    "$g|.log $(st_eq "$B.log" "$ST_D/ctl/deopt-diff.out")" \
    "exit 2|$RL NO-VERDICT (exit 2)$ST_KEPT|.txt equal|.prev.txt equal|.log equal"

  # ASSERTION 4: process / disk census, by ledger pid only
  st_to P01 "--timeout 1 vs a fake waiting on a grandchild sleep 300 -> timed out, both pids dead" grand 143 6
  st_to P02 "--timeout 1 vs a TERM-ignoring fake -> timed out, both pids dead after the KILL" grandterm 137 10
  st_to P03 "--timeout 1 vs a fake that prints VERDICT SAME on TERM and exits 0 -> still timed out" termsame 0 6
  st_pkg; st_pair a $'tools=bytecode-budget,code-size-diff,deopt-diff,ic-diff,shape-diff\nfn=add\n'
  for t in bytecode-budget code-size-diff deopt-diff ic-diff shape-diff; do st_tool "$t" 0 "$S"; done
  st_run
  seq=""; bad=0; wk=" "; nw=0
  grep '^tmpdir ' "$ST_D/led" >"$ST_D/x" 2>/dev/null || true
  while IFS= read -r l; do
    w=${l#"tmpdir $ST_D/rtmp/suite-run."}; x=${w%%/*}
    if [[ "$w" == "$l" || "$w" != */tmp.* || -z $x || $x == *[!A-Za-z0-9]* ]]; then bad=$((bad + 1)); continue; fi
    [[ "$wk" == *" $x "* ]] || { wk="$wk$x "; nw=$((nw + 1)); }
    seq="$seq ${w#*/tmp.}"
  done <"$ST_D/x"
  g="exit $R_RC|runs $(st_count '^== ' "$ST_D/led")|tmp.<i>$seq|work dirs $nw|other $bad"
  st_check "P04 five runs: each tool's TMPDIR is <runner TMPDIR>/suite-run.XXXXXX/tmp.<i>, existing and empty" \
    "$g|existing and empty $(st_count '^tmpok y$' "$ST_D/led")" \
    "exit 0|runs 5|tmp.<i> 0 1 2 3 4|work dirs 1|other 0|existing and empty 5"
  st_check "P05 five runs: ME is unset in every tool (the runner's environment exports it)" \
    "unset $(st_count '^me unset$' "$ST_D/led"), set $(st_count '^me set$' "$ST_D/led")" "unset 5, set 0"
  st_check "P06 five runs: every tool reads EOF on stdin (the runner's stdin carries data)" \
    "eof $(st_count '^stdin eof$' "$ST_D/led"), data $(st_count '^stdin data$' "$ST_D/led")" "eof 5, data 0"
  st_check "P07 five runs: afterwards 0 entries in the runner's TMPDIR" "tmp $(st_tmpn)" "tmp 0"

  # A4: runs= up to 50 only when tools= is inlining-budget-diff alone
  st_pkg; st_pair a $'tools=inlining-budget-diff\nfn=add\nruns=50\n'; st_tool inlining-budget-diff 0 "$S"; st_run
  L="$ST_D/pkg/bench/lite/a"
  g="arg --node|arg $ST_D/node|arg --fn|arg add|arg --runs|arg 50|arg --out|arg $ST_D/base/a/inlining-budget-diff.out"
  st_check "N01 runs=50 with tools=inlining-budget-diff alone -> accepted, the tool gets --runs 50" \
    "exit $R_RC|$(st_led '^arg ')" "exit 0|$g|arg $L/before.mjs|arg $L/after.mjs|"
  st_r N02 "runs=50 with two tools" $'tools=inlining-budget-diff,deopt-diff\nfn=add\nruns=50\n' "a: $RN '50'"
  st_r N03 "runs=21 with deopt-diff" "${ST_G}runs=21"$'\n' "a: $RN '21'"

  # J01 (F-S2): `set +m` is back after the spawn. PATH shims for rm and mv log "<own pgid> <parent pgid>" and exec the
  # real binary (resolved first): a top-level rm / mv of the runner must stay in the runner's process group (with job
  # control left on, each would lead a group of its own)
  rmb=$(command -v rm 2>/dev/null) || rmb=""; mvb=$(command -v mv 2>/dev/null) || mvb=""
  same=0; moved=0; g="no absolute rm and mv on PATH"
  if [[ "$rmb" == /* && "$mvb" == /* ]]; then
    for x in "$rmb" "$mvb"; do
      {
        echo '#!/bin/sh'
        echo 'a=$(ps -o pgid= -p $$ | tr -d " "); b=$(ps -o pgid= -p $PPID | tr -d " ")'
        echo 'echo "$a $b" >>"${0%/*}/../setm.led"'
        printf 'exec %q "$@"\n' "$x"
      } >"$ST_D/shim/${x##*/}"
      chmod +x "$ST_D/shim/${x##*/}"
    done
    st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
    ST_PATH="$ST_D/shim:$PATH"; st_run; ST_PATH=$PATH
    if [[ -f "$ST_D/setm.led" ]]; then
      while read -r a b; do
        if [[ -n $a && "$a" == "$b" ]]; then same=$((same + 1)); else moved=$((moved + 1)); fi
      done <"$ST_D/setm.led"
    fi
    [[ $same -eq 0 ]] || same=some
    g="exit $R_RC|rm / mv in the runner's process group: $same|in a group of their own: $moved"
  fi
  st_check "J01 set +m is restored after the spawn: the runner's own rm / mv stay in its process group" "$g" \
    "exit 0|rm / mv in the runner's process group: some|in a group of their own: 0"

  x="never started"; [[ ! -e "$ST_D/node.led" ]] || x="started $(st_count '' "$ST_D/node.led") time(s)"
  st_check "P08 the --node binary is never started (by the runner or by this self-test)" "$x" "never started"

  if [[ $ST_BAD -eq 0 ]]; then echo "self-test: $ST_OK check(s) ok"; FINAL=1; exit 0; fi
  echo "self-test: $ST_BAD check(s) FAILED ($ST_OK ok)"; FINAL=1; exit 1
}

if [[ $SELFTEST == 1 ]]; then
  [[ -z "${GOTOPT// /}" && ${#POS[@]} -eq 0 ]] || die "--self-test takes no other argument"
  self_test
fi
[[ ${#POS[@]} -gt 0 ]] || die "PKG_DIR is required (see --help)"
[[ ${#POS[@]} -eq 1 ]] || die "exactly one PKG_DIR, got ${#POS[@]} positional arguments"
nl_refuse "PKG_DIR" "${POS[0]}"
nl_refuse "--node" "$NODE_ARG"
nl_refuse "the cwd" "$PWD"
[[ "$TMO" =~ ^[1-9][0-9]{0,4}$ ]] || die "--timeout must be an integer in [1, 99999] seconds, got '$TMO'"

# abs_dir label path: ABS = path as an absolute logical directory name, no trailing slash ("" = /); dies unless a dir
abs_dir() {
  local p="$2"
  [[ $p != -* ]] || p="./$p"
  [[ -d "$p" ]] || die "$1: not a directory: $2"
  ABS=$(cd -- "$p" 2>/dev/null && pwd) || die "$1: cannot enter the directory: $2"
  ABS=${ABS%/}
  nl_refuse "$1" "$ABS"
}
abs_dir "PKG_DIR" "${POS[0]}"; PKG=$ABS
if [[ -n "$TOOLS" ]]; then abs_dir "--tools" "$TOOLS"; TOOLS=$ABS; else TOOLS=${SELF%/*}; fi

# node: resolved once, never started here
if [[ "$NODE_ARG" == */* ]]; then NODE_BIN=$NODE_ARG
else NODE_BIN=$(command -v -- "$NODE_ARG" 2>/dev/null) || die "--node: '$NODE_ARG' not found on PATH"; fi
[[ "$NODE_BIN" == /* ]] || { [[ "$NODE_ARG" == */* ]] || die "--node: '$NODE_ARG' is not an executable file on PATH"
  NODE_BIN="$PWD/$NODE_BIN"; }
nl_refuse "--node" "$NODE_BIN"
[[ -f "$NODE_BIN" && -x "$NODE_BIN" ]] || die "--node is not an executable file: $NODE_BIN"

# baseline: absolute; never PKG_DIR/bench/lite or inside it (checked on the physical path; nothing is made here)
LITE="$PKG/bench/lite"
[[ -d "$LITE" ]] || die "no pair: $LITE is not a directory (want PKG_DIR/bench/lite/<name>/)"
[[ -n "$BASE" ]] || BASE="$PKG/bench/lite-baseline"
[[ "$BASE" == /* ]] || { [[ "$BASE" != -* ]] || BASE="./$BASE"; BASE="$PWD/$BASE"; }
nl_refuse "--baseline" "$BASE"
base_phys() { # path: BASE_P = its physical name (the deepest existing ancestor by cd -P, then the new names)
  local e="$1" rest c cur
  while [[ ! -e "$e" && ! -L "$e" ]]; do e=$(dirname -- "$e"); done
  [[ -d "$e" ]] || die "--baseline: $e is not a directory"
  cur=$(cd -P -- "$e" 2>/dev/null && pwd -P) || die "--baseline: cannot resolve $e"
  rest=${1#"$e"}
  while [[ -n $rest ]]; do
    c=${rest%%/*}; if [[ $rest == */* ]]; then rest=${rest#*/}; else rest=""; fi
    case "$c" in
      ""|.) ;;
      ..) die "--baseline: a '..' after the existing part of the path is not supported: $1" ;;
      *) cur="${cur%/}/$c" ;;
    esac
  done
  BASE_P=$cur
}
base_phys "$BASE"
LITE_P=$(cd -P -- "$LITE" 2>/dev/null && pwd -P) || die "cannot resolve $LITE"
if [[ "$BASE" -ef "$LITE" || "$BASE_P" == "$LITE_P" || "$BASE_P" == "$LITE_P"/* ]]; then
  die "--baseline must not be PKG_DIR/bench/lite or inside it: $BASE"
fi
BASE=${BASE%/}

# ---------------------------------------------------------------------------------------------
# pass 1: select (--only), then validate every selected pair; builds the per-run arrays. No spawn, mkdir or write.
# ---------------------------------------------------------------------------------------------
in_list() { [[ -n $1 && $1 != *[' '$'\t']* && " $2 " == *" $1 "* ]]; }   # 0 iff word $1 is in the list $2
# split_csv label value: CSV = the comma-separated elements (empty ones die: leading / trailing / doubled comma)
split_csv() {
  local s="$2," e
  CSV=()
  while [[ -n $s ]]; do
    e=${s%%,*}; s=${s#*,}
    [[ -n $e ]] || die "$1: an empty element (a leading, trailing or doubled comma) in '$2'"
    CSV+=("$e")
  done
}
extras_of() { # tool: the allowed <tool>.<opt> names (fn included: <tool>.fn= overrides fn=)
  case "$1" in
    inlining-budget-diff) echo "fn tiers only-fn concurrent no-bytecode" ;;
    code-size-diff) echo "fn tiers" ;;
    shape-diff) echo "fn include-transitions" ;;
    bytecode-budget|deopt-diff|ic-diff) echo "fn" ;;
    *) echo "" ;;
  esac
}
flag_only() { case "$1" in only-fn|concurrent|no-bytecode|include-transitions) return 0 ;; *) return 1 ;; esac; }
conf_hint() { # key: a did-you-mean over the shared keys and every allowed extra
  local o t x
  for o in tools fn v8-flags runs; do
    if [[ "$o" == "$1"* || "$1" == "$o"* ]]; then printf ' (did you mean %s?)' "$o"; return 0; fi
  done
  for t in $TOOL_NAMES; do
    for x in $(extras_of "$t"); do
      o="$t.$x"
      if [[ "$o" == "$1"* || "$1" == "$o"* ]]; then printf ' (did you mean %s?)' "$o"; return 0; fi
    done
  done
}
# pair_form name dir module: the pair's form. G1: the two-driver form only (G2 replaces this hook with the staged
# form). Sets PF_B / PF_A (the two driver paths every tool of the pair gets) and PF_SAME (1 = byte-identical stage)
pair_form() {
  if [[ -e "$2/driver.mjs" || -L "$2/driver.mjs" || -n "$3" ]]; then
    die "$1: a driver.mjs or a module= key is the staged form, not built yet (two-driver form only)"
  fi
  [[ -f "$2/before.mjs" ]] || die "$1: before.mjs is missing or not a regular file"
  [[ -f "$2/after.mjs" ]] || die "$1: after.mjs is missing or not a regular file"
  PF_B="$2/before.mjs"; PF_A="$2/after.mjs"; PF_SAME=0
}

ALL=()   # every pair name, glob order
for d in "$LITE"/*/; do
  [[ -d "$d" ]] || continue
  d=${d%/}; ALL+=("${d##*/}")
done
[[ ${#ALL[@]} -gt 0 ]] || die "no pair under PKG_DIR/bench/lite/<name>/ (before.mjs, after.mjs, lite.conf)"
SEL=()
if [[ -n "$ONLY" ]]; then
  split_csv "--only" "$ONLY"
  seen=$US
  for n in "${CSV[@]}"; do
    [[ "$seen" != *"$US$n$US"* ]] || die "--only: '$n' given twice"
    seen="$seen$n$US"
    ok=0
    for x in "${ALL[@]}"; do [[ "$x" != "$n" ]] || ok=1; done
    [[ $ok -eq 1 ]] || die "--only: no pair named '$n' under PKG_DIR/bench/lite/"
  done
  for x in "${ALL[@]}"; do [[ "$seen" != *"$US$x$US"* ]] || SEL+=("$x"); done
else
  SEL=("${ALL[@]}")
fi

NP=0; NPAIRS=0; PN=(); PT=(); PA=(); PD_B=(); PD_A=(); PSAME=()   # per-run parallel arrays (PA: argv, 0x1f-joined)
for name in "${SEL[@]}"; do
  nl_refuse "pair name" "$name"
  pd="$LITE/$name"; conf="$pd/lite.conf"
  [[ -f "$conf" ]] || die "$name: lite.conf is missing or not a regular file"
  tr -d '\000' <"$conf" | cmp -s - "$conf" || die "$name: lite.conf contains a NUL byte"
  [[ ! -e "$BASE/$name" || -d "$BASE/$name" ]] || die "$name: $BASE/$name exists and is not a directory"
  tools=""; fn=""; v8=""; runs=""; module=""; keys=" "; EXT=(); EXO=(); EXV=(); EXH=(); ln=0
  while IFS= read -r line || [[ -n $line ]]; do
    ln=$((ln + 1))
    case "$line" in *$'\r'*) die "$name: lite.conf line $ln: a CR is not allowed" ;; esac
    case "$line" in *"$US"*) die "$name: lite.conf line $ln: a 0x1f byte is not allowed" ;; esac
    [[ -n $line && $line != \#* ]] || continue
    k=${line%%=*}; hv=0; v=""
    if [[ $line == *=* ]]; then v=${line#*=}; hv=1; fi
    ! in_list "$k" "$keys" || die "$name: lite.conf line $ln: key '$k' given twice"
    case "$k" in
      tools|fn|v8-flags|runs|module)
        [[ $hv -eq 1 && -n $v ]] || die "$name: lite.conf line $ln: $k needs a non-empty value ($k=...)"
        case "$k" in tools) tools=$v ;; fn) fn=$v ;; v8-flags) v8=$v ;; runs) runs=$v ;; module) module=$v ;; esac ;;
      *.*)
        et=${k%%.*}; eo=${k#*.}
        in_list "$et" "$TOOL_NAMES" || die "$name: lite.conf line $ln: unknown key '$k'$(conf_hint "$k")"
        ea=$(extras_of "$et")
        in_list "$eo" "$ea" || die "$name: lite.conf line $ln: $et.$eo is not an allowed extra (allowed: ${ea:-none})"
        if flag_only "$eo"; then [[ $hv -eq 0 ]] || die "$name: lite.conf line $ln: $k takes no value"
        else [[ $hv -eq 1 && -n $v ]] || die "$name: lite.conf line $ln: $k needs a non-empty value ($k=...)"; fi
        EXT+=("$et"); EXO+=("$eo"); EXV+=("$v"); EXH+=("$hv") ;;
      *) die "$name: lite.conf line $ln: unknown key '$k'$(conf_hint "$k")" ;;
    esac
    keys="$keys$k "
  done <"$conf"
  pair_form "$name" "$pd" "$module"
  [[ -n $tools ]] || die "$name: lite.conf has no tools= line"
  split_csv "$name: tools=" "$tools"; TL=("${CSV[@]}")
  seen=" "
  for t in "${TL[@]}"; do
    in_list "$t" "$TOOL_NAMES" || die "$name: tools=: '$t' is not a driver-pair tool (one of: $TOOL_NAMES)"
    ! in_list "$t" "$seen" || die "$name: tools=: '$t' given twice"
    seen="$seen$t "
    [[ -f "$TOOLS/$t.sh" ]] || die "$name: no $t.sh (a regular file) under $TOOLS"
  done
  j=0
  while [[ $j -lt ${#EXT[@]} ]]; do
    in_list "${EXT[$j]}" "$seen" || die "$name: lite.conf: ${EXT[$j]}.${EXO[$j]} names a tool that is not in tools="
    j=$((j + 1))
  done
  [[ -z $fn ]] || split_csv "$name: fn=" "$fn"
  if [[ -n $runs ]]; then
    rmax=20; [[ ${#TL[@]} -ne 1 || ${TL[0]} != inlining-budget-diff ]] || rmax=50
    [[ $runs =~ ^[1-9][0-9]?$ && $runs -ge 2 && $runs -le $rmax ]] \
      || die "$name: runs= must be an integer in [2, $rmax] (50: tools=inlining-budget-diff alone), got '$runs'"
  fi
  for t in "${TL[@]}"; do
    L=()
    [[ $t != bytecode-budget ]] || L+=(--diff)
    if [[ $t != allocation-diff ]]; then
      eff=$fn; j=0
      while [[ $j -lt ${#EXT[@]} ]]; do
        [[ ${EXT[$j]} != "$t" || ${EXO[$j]} != fn ]] || eff=${EXV[$j]}
        j=$((j + 1))
      done
      [[ -n $eff ]] || die "$name: $t needs fn= (or $t.fn=)"
      split_csv "$name: $t fn" "$eff"
      case "$eff" in *[' '$'\t']*) [[ $t != inlining-budget-diff ]] \
        || die "$name: inlining-budget-diff fn: a space is not allowed (it splits --fn on comma and space)" ;; esac
      case "$eff" in *@*) [[ $t == code-size-diff ]] \
        || die "$name: $t fn: '@' is not allowed (name@path targets are code-size-diff only)" ;; esac
      L+=(--fn "$eff")
    fi
    [[ -z $v8 ]] || L+=(--v8-flags "$v8")
    [[ -z $runs ]] || L+=(--runs "$runs")
    j=0
    while [[ $j -lt ${#EXT[@]} ]]; do
      if [[ ${EXT[$j]} == "$t" && ${EXO[$j]} != fn ]]; then
        L+=("--${EXO[$j]}"); [[ ${EXH[$j]} -eq 0 ]] || L+=("${EXV[$j]}")
      fi
      j=$((j + 1))
    done
    if [[ ${#L[@]} -gt 0 ]]; then a=$(IFS=$US; printf '%s' "${L[*]}"); else a=""; fi
    PN+=("$name"); PT+=("$t"); PA+=("$a"); PD_B+=("$PF_B"); PD_A+=("$PF_A"); PSAME+=("$PF_SAME")
    NP=$((NP + 1))
  done
  NPAIRS=$((NPAIRS + 1))
done
[[ $NP -gt 0 ]] || die "no run: no selected pair names a tool"

# ---------------------------------------------------------------------------------------------
# pass 2 helpers: argv builder, classifier, demotion hook, run-line printer
# ---------------------------------------------------------------------------------------------
build_argv() { # i drv_before drv_after: ARGV = the tool argv of run i (--node first, the two drivers last)
  local X=()
  [[ -z "${PA[$1]}" ]] || IFS=$US read -r -a X <<<"${PA[$1]}"
  ARGV=(--node "$NODE_BIN" ${X[@]+"${X[@]}"} --out "$BASE/${PN[$1]}/${PT[$1]}.out" "$2" "$3")
}
# classify rc out err: ST (0 | 1 | 2), WORD, NOTE (", <why>" or ""). A5: conforming verdict or refusal shape, D-11,
# else NO-VERDICT "nonconforming: <why>". Never prints tool text.
classify() {
  local rc=$1 o=$2 e=$3 so se sn nl last prev="" w x
  ST=2; WORD=NO-VERDICT; NOTE=""
  case "$rc" in 0|1|2) ;; *) NOTE=", nonconforming: exit $rc (a tool exits 0, 1 or 2)"; return 0 ;; esac
  tr -d '\000' <"$o" | cmp -s - "$o" || { NOTE=", nonconforming: a NUL byte in stdout"; return 0; }
  so=$(grep -c '^VERDICT ' "$o" || true); se=$(grep -c '^VERDICT ' "$e" || true)
  sn=$(grep -c '^VERDICT NO-VERDICT$' "$e" || true)
  if [[ $so -eq 0 ]]; then
    if [[ $rc -eq 2 && $se -eq 1 && $sn -eq 1 ]]; then return 0; fi
    if [[ $rc -ne 2 ]]; then NOTE=", nonconforming: exit $rc with no stdout VERDICT line"
    else NOTE=", nonconforming: exit 2 with no stdout VERDICT and $se stderr VERDICT line(s) (a refusal has 1)"; fi
    return 0
  fi
  [[ $so -eq 1 ]] || { NOTE=", nonconforming: $so stdout VERDICT lines"; return 0; }
  x=$(tail -c 1 "$o"; printf x)
  [[ "$x" == $'\nx' ]] || { NOTE=", nonconforming: stdout does not end in a newline"; return 0; }
  last=$(tail -n 1 "$o")
  [[ "$last" == "VERDICT "* ]] || { NOTE=", nonconforming: the VERDICT line is not the last stdout line"; return 0; }
  nl=$(grep -c '' "$o" || true)
  [[ $nl -lt 2 ]] || prev=$(tail -n 2 "$o" | head -n 1)
  [[ $nl -ge 2 && -z "$prev" ]] || { NOTE=", nonconforming: no blank line before the VERDICT line"; return 0; }
  w=${last#VERDICT }
  case "$w" in
    SAME) x=0 ;; DIFF) x=1 ;; NO-VERDICT) x=2 ;;
    *) NOTE=", nonconforming: a VERDICT word other than SAME, DIFF or NO-VERDICT"; return 0 ;;
  esac
  [[ $x -eq $rc ]] || { NOTE=", nonconforming: VERDICT $w with exit $rc"; return 0; }
  if [[ $se -ne 0 ]]; then
    if [[ $rc -eq 2 && $se -eq 1 && $sn -eq 1 ]]; then NOTE=", interrupted after the verdict line"; return 0; fi
    NOTE=", nonconforming: $se stderr VERDICT line(s) beside the stdout verdict"; return 0
  fi
  ST=$rc; WORD=$w
}
demote_same() { :; }   # i: the A3 hook (G2: a DIFF of a byte-identical staged pair -> NO-VERDICT); no-op in G1
run_line() { # name tool word rc note bnote
  printf '%s %s: VERDICT %s (exit %s)%s%s\n' "$1" "$2" "$3" "$4" "$5" "$6"
}

# ---------------------------------------------------------------------------------------------
# pass 2: one WORK dir, then each run (hot body: spawn, watchdog, classify, store, print)
# ---------------------------------------------------------------------------------------------
tdir=${TMPDIR:-/tmp}; [[ ${#tdir} -le 1 ]] || tdir=${tdir%/}
nl_refuse "TMPDIR" "$tdir"
WORK=$(mktemp -d "$tdir/suite-run.XXXXXX" 2>/dev/null) || die "cannot make a work directory under $tdir (TMPDIR)"
[[ "$WORK" == /* ]] || WORK="$PWD/$WORK"
mkdir -p -- "$BASE"
worst=0; nS=0; nD=0; nN=0; i=0
while [[ $i -lt $NP ]]; do
  name=${PN[$i]}; t=${PT[$i]}; d="$BASE/$name"
  o="$WORK/run.$i.out"; e="$WORK/run.$i.err"; tf="$WORK/to.$i"; wf="$WORK/wf.$i"; tmpi="$WORK/tmp.$i"
  mkdir -p -- "$d"; rm -rf -- "$d/$t.out"; mkdir -- "$tmpi"
  build_argv "$i" "${PD_B[$i]}" "${PD_A[$i]}"
  set -m
  env -u ME TMPDIR="$tmpi" "$BASH" "$TOOLS/$t.sh" "${ARGV[@]}" >"$o" 2>"$e" </dev/null &
  SIG_PID=$!; SIG_PGID=$SIG_PID
  (
    sleep "$TMO" || printf '%s\n' "$?" >"$wf" || true
    printf '1\n' >"$tf" || true
    kill -TERM -- -"$SIG_PGID" 2>/dev/null || true
    sleep 3 || true
    kill -KILL -- -"$SIG_PGID" 2>/dev/null || true
  ) >/dev/null 2>&1 </dev/null &
  SIG_WPID=$!
  set +m
  rc=0; wait "$SIG_PID" 2>/dev/null || rc=$?
  kill -KILL -- -"$SIG_PGID" 2>/dev/null || true   # whatever the tool left in its group
  kill -KILL -- -"$SIG_WPID" 2>/dev/null || true
  kill -KILL "$SIG_WPID" 2>/dev/null || true
  wait "$SIG_WPID" 2>/dev/null || true
  SIG_PID=""; SIG_PGID=""; SIG_WPID=""
  rm -rf -- "$tmpi"
  if [[ -e "$tf" ]]; then
    ST=2; WORD=NO-VERDICT
    if [[ -e "$wf" ]]; then
      wrc=""; IFS= read -r wrc <"$wf" 2>/dev/null || true
      case "$wrc" in ''|*[!0-9]*) wrc='?' ;; esac
      NOTE=", watchdog failed (sleep exit $wrc): tool process group killed"
    else
      NOTE=", timed out after $TMO s (tool process group killed)"
    fi
  else
    classify "$rc" "$o" "$e"
  fi
  demote_same "$i"
  bnote=""
  if [[ $ST -le 1 ]]; then
    n=$(grep -n -m1 '^$' "$o" || true); n=${n%%:*}
    if [[ $n -le 1 ]]; then : >"$d/$t.head.txt"; else head -n "$((n - 1))" "$o" >"$d/$t.head.txt"; fi
    tail -n "+$((n + 1))" "$o" >"$d/$t.txt.new"
    if [[ ! -f "$d/$t.txt" ]]; then bnote=", new baseline"
    elif ! cmp -s "$d/$t.txt" "$d/$t.txt.new"; then
      mv -f -- "$d/$t.txt" "$d/$t.prev.txt"
      diff "$d/$t.prev.txt" "$d/$t.txt.new" | sed 's/^/    /' || true
      bnote=", baseline moved"
    fi
    mv -f -- "$d/$t.txt.new" "$d/$t.txt"
  else
    bnote=", baseline kept (no verdict)"
  fi
  mv -f -- "$o" "$d/$t.log"; mv -f -- "$e" "$d/$t.err"
  run_line "$name" "$t" "$WORD" "$rc" "$NOTE" "$bnote"
  case $ST in 0) nS=$((nS + 1)) ;; 1) nD=$((nD + 1)) ;; *) nN=$((nN + 1)) ;; esac
  [[ $ST -le $worst ]] || worst=$ST
  i=$((i + 1))
done
case $worst in 0) W=SAME ;; 1) W=DIFF ;; *) W=NO-VERDICT ;; esac
printf 'suite-run: %s run(s) over %s pair(s): %s SAME, %s DIFF, %s NO-VERDICT\n' "$NP" "$NPAIRS" "$nS" "$nD" "$nN"
printf 'VERDICT %s\n' "$W"
FINAL=1
sr_cleanup
exit "$worst"
