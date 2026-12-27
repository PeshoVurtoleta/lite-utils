#!/usr/bin/env bash
# ir-diff.sh -- the TurboFan IR of ONE named function on one node binary: the multiset of the operations that cost
# (allocations, calls, deopt checks, write barriers) in the last Turboshaft graph before instruction selection
#   - diff mode (default): BEFORE vs AFTER, two drivers that each make V8 optimize NAME
#   - report mode (--report): the key multiset of one DRIVER (exit 0 OK, 2 NO-VERDICT)
#
#   ir-diff.sh [opts] --fn NAME BEFORE AFTER      # diff (default)
#   ir-diff.sh [opts] --report --fn NAME DRIVER   # report
#   ir-diff.sh --self-test
#   ir-diff.sh -h | --help
#
# Options
#   --fn NAME                the target: one identifier (letters, digits, _ and $; no digit first)
#   --report                 exactly one DRIVER: print its key multiset, exit 0 OK / 2 NO-VERDICT
#   --runs N                 runs per side, 2..20 (default: 3); run 1 vs runs 2..N is the null control
#   --node BIN               node binary (default: $NODE, else node), resolved once to an absolute path. Known majors:
#                            22 (arm64 and x64), 24, 26, 27; any other exits 2 right after the version read, before any
#                            driver run
#   --v8-flags STR           extra V8 tuning flags for every trace run.
#                            Accepted: V8 flags this node lists in --v8-options -- bool as --flag or --no-flag (never
#                            --noflag), numeric as --flag=N -- except log / trace / print / prof / perf / dump /
#                            snapshot / file flags. Refused, exit 2 at the latest after one --v8-options read and
#                            before any measured run: every node option (--run, --test, --watch, --check, --inspect,
#                            --cpu-prof, --snapshot-blob, ...), every string-valued V8 flag, and the tool's own flags
#                            below. Refused exit 2 before any node spawn (`_` read as `-`): --turbolev,
#                            --turbolev-future and --interpreted-frames-native-stack (each also with a =value),
#                            --disallow-developer-only-features (it silences --trace-turbo-graph on node 27, and node
#                            22 / 24 / 26 reject it), and every *concurrent-recompilation*, *concurrent-sparkplug* or
#                            *stress-concurrent-inlining* flag. A driver with %-natives needs --allow-natives-syntax here
#   --out DIR                keep DIR/report.txt and DIR/raw/<side>/run.<k>.{out,err,log}, <side> = before, after or
#                            one: stdout with the trace, stderr, the code log. stderr has its own file because, merged, it
#                            could tear a trace line. Refusals exit 2 before any spawn or write
#   --self-test              canned + stub-node + CLI refusal checks (exit 0 / 1); takes no other argument
#   -h, --help               this text, on stdout (exit 2)
#
# Each run is this command, in the driver's own directory (NODE_OPTIONS and the other NODE_* hooks removed):
#   NODE [--v8-flags STR] --trace-turbo-graph --trace-turbo-filter=NAME --no-concurrent-recompilation
#        --no-node-snapshot --log-code --logfile=<dir>/v8.log --no-logfile-per-isolate ./<basename>
# <dir> is a private temp dir, or DIR/raw/<side> with --out (the log is then renamed run.<k>.log)
# The tool forces nothing else: the driver must make TurboFan compile NAME exactly once. Warm it up from inside a
# helper function; a loop at the top level of the driver may never get NAME compiled under these flags. The runs of
# the two sides alternate (before, after, before, ...)
#
# Verdict
#   0 SAME / OK              identical key multiset on both sides (diff), or one readable unit per run (report). A unit
#                            with 0 counted operations is a result like any other: 0 against 0 is SAME
#   1 DIFF                   the key multiset differs (diff)
#   2 NO-VERDICT             a refusal, a failed run, 0 units (NAME was never compiled by TurboFan) or more than 1, a
#                            trace or log that is not whole, a number of TurboFan code records for NAME in the log
#                            other than the number of units, an unknown section banner, an OSR compile, a call whose
#                            target has no readable name (no builtin, or a JS constant that is no function), a
#                            non-ASCII byte in a key, null-control drift, or default-on Turbolev
#
# Keys (one per counted operation; 0x<hex> reads 0xADDR, #<n> reads #ID, a run of blanks reads one blank)
#   AllocCall B size=N       a call of the allocation builtin B: folded allocation groups and their bytes, never
#                            objects (one group can hold several); size=dyn when the size is not a constant, B=dyn when
#                            the builtin is not a constant
#   JSCall [..] target=F     a call of a JS function; F = its name with every byte outside [A-Za-z0-9_$.] as ?, or dyn
#                            (not a constant, or a function with no name)
#   Call [..] stub=B         any other call; B = the builtin it calls
#   StoreWB R, K             a store with a write barrier: R the representation, K the barrier kind
#   DeoptimizeIf [..]        a deopt check with its reason; on node 22 only [negated] or [plain]: deopt reasons not
#                            printed by V8 12.4
#   Allocate* / Deoptimize / FastApiCall / TailCall [..]   as printed
#
# Limits
#   - a DIFF means the optimized graph changed, not that the function's source did (inlined callees and type feedback
#     are part of the graph)
#   - an equal multiset is not an equal graph: arithmetic, loads, plain stores, branches and order are not counted
#   - a call of a C function that V8 does not name (performance.now() is one), in NAME or inlined into it, reads
#     NO-VERDICT: move the call out of NAME
#   - a function name with a line break (trace or log) or a comma (log) in it reads NO-VERDICT, because V8 prints it
#     raw there; in the log this holds for every function the process compiles, not only NAME
# Platforms: arm64; x64: REPORTED (linux-x64 hosted-CI capture of the L8 probe set, not a run of this tool:
#   research-capture-l8 run 51520960316 @ d4901e70, 2026-12-24: node 22.23.5 22.24.0 24.22.3 24.24.0 26.3.1 26.8.2
#   26.13.1 26.15.0); other x64 nodes UNVERIFIED; not gated
# Tier: DETERMINISTIC (keys are compared for equality, nothing is timed); any run-to-run change is NO-VERDICT
# Not detected (known limits):
#   two functions named NAME, of which TurboFan compiles only one (which one is not checked);
#   what an OSR compile of NAME holds (it reads NO-VERDICT);
#   a trace and a log that agree but are not V8's: a driver that writes into the log path, or a function name made up
#   so that it completes V8's own record format in both the trace and the log;
#   what Turbolev would emit (it is refused);
#   two callees whose names differ only in bytes outside [A-Za-z0-9_$.] (target= prints ? for each)

unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS
unset CDPATH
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
trap 'rc=$?; if [[ -z $FINAL ]]; then set +e; [[ -n $DIED ]] || printf "ir-diff: unexpected error (exit %s)\nVERDICT NO-VERDICT\n" "$rc" >&2; exit 2; fi' EXIT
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
  DIED=1; printf 'ir-diff: interrupted (SIG%s)\nVERDICT NO-VERDICT\n' "$1" >&2; exit 2
}
sig_arm() { trap '_sig INT' INT; trap '_sig TERM' TERM; trap '_sig HUP' HUP; }
drv_wait() { SIG_PID=$!; DRV_RC=0; wait "$SIG_PID" || DRV_RC=$?; SIG_PID=""; }   # the job just started with &
DRV_RC=0
sig_arm
REPORT=""   # die reads it: an inherited $REPORT is never a report file
SELF="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
export LC_ALL=C   # byte-wise sort / awk: stable multisets, emoji stripped as bytes
# two `uniq -c` files -> lines whose counts differ: "before=N after=M  [unit] line"
# shellcheck disable=SC2016
MSDIFF_AWK='
function key(s) { sub(/^ *[0-9]+ /, "", s); return s }
function show(k,   u, l) { u = k; sub(/\t.*/, "", u); l = k; sub(/^[^\t]*\t/, "", l); return (u == "*") ? l : "[" u "] " l }
FILENAME == ARGV[1] { k = key($0); b[k] = $1 + 0; all[k] = 1; next }   # not FNR == NR: an empty first file breaks it
{ k = key($0); a[k] = $1 + 0; all[k] = 1 }
END { for (k in all) if (b[k] + 0 != a[k] + 0) printf "  before=%d after=%d  %s\n", b[k], a[k], show(k) }
'
# ---------------------------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------------------------
die() { # the report gets the line only from the main shell and only once it has its head (a 0-byte report stays 0 bytes);
  # DIED first: the EXIT trap stays silent (lib/prologue.sh)
  DIED=1
  printf 'ir-diff: %s\nVERDICT NO-VERDICT\n' "$*" >&2
  if [[ $BASH_SUBSHELL -eq 0 && -s "${REPORT:-/dev/null}" ]]; then { printf 'ir-diff: %s\nVERDICT NO-VERDICT\n' "$*" >>"$REPORT"; } 2>/dev/null || true; fi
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
need() { # value from --opt=value (returns 0) or from the next argument (returns 1: caller shifts)
  if [[ -n "$v" ]]; then return 0; fi
  [[ $# -ge 2 ]] || die "$a needs a value"
  v="$2"; return 1
}
# `node --v8-options` -> "name type" per flag. A name line is exactly `  --<name> (` (one space before the paren: the
# synopsis lines and uppercase names drop out); the NEXT line must be its `type:` line, else the name is dropped.
# shellcheck disable=SC2016
V8FL_AWK='
p != "" { if (match($0, /^ +type: [a-z0-9_]+/)) { t = substr($0, RSTART, RLENGTH); sub(/^ +type: /, "", t); print p " " t }; p = "" }
/^  --[a-z0-9_-]+ \(/ { p = $1; sub(/^--/, "", p); gsub(/_/, "-", p) }
'
# MD-53 deny families, matched against "-<name>-" (= `(^|-)X(-|$)` on the bare name)
V8FL_RE='-(log|logfile|prof|profile|profiling|profiler|trace|print|perf|redirect|dump|stats|verbose|snapshot|gdbjit|counters|help|abort|fuzzing|file|logger)-'
V8FL_TAB=""
v8fl_read() { # NODE: V8FL_TAB from ONE `NODE --v8-options` capture; fails closed (die) on a spawn error, rc, 0 rows
  local raw rows rc=0
  raw=$(env -u NODE_OPTIONS -u NODE_COMPILE_CACHE "$1" --v8-options 2>/dev/null) || rc=$?
  [[ $rc -eq 0 ]] || die "cannot run $1 --v8-options"
  [[ -n "$raw" ]] || die "$1 --v8-options printed nothing"
  rows=$(printf '%s\n' "$raw" | LC_ALL=C awk "$V8FL_AWK") || rows=""
  [[ -n "$rows" ]] || die "$1 --v8-options lists no V8 flag"
  V8FL_TAB=$'\n'"$rows"$'\n'
}
v8fl_ok() { # TOKEN: 0 iff TOKEN is a V8 tuning flag in V8FL_TAB, in its value form (pure bash, 0 spawns)
  local nl=$'\n' g b t re v=0 neg=0
  g=${1//_/-}
  [[ "$g" == --* ]] || return 1
  b=${g#--}
  if [[ "$b" == *=* ]]; then v=1; [[ -n "${b#*=}" ]] || return 1; b=${b%%=*}; fi
  if [[ "$b" == no-* && "$V8FL_TAB" != *"$nl$b "* ]]; then b=${b#no-}; neg=1; fi
  case "$b" in ''|*[!abcdefghijklmnopqrstuvwxyz0123456789-]*) return 1 ;; esac
  re="$nl$b ([a-z0-9_]+)$nl"
  [[ "$V8FL_TAB" =~ $re ]] || return 1                  # not a V8 flag of this node (every node option)
  t=${BASH_REMATCH[1]}
  [[ "$t" != string ]] || return 1                      # string-typed: a file name, path or filter
  if [[ "-$b-" =~ $V8FL_RE ]]; then return 1; fi        # MD-53 family
  if [[ $neg -eq 1 && "$t" != bool && "$t" != maybe_bool ]]; then return 1; fi   # --no- on a non-bool
  case "$t" in bool|maybe_bool) [[ $v -eq 0 ]] ;; *) [[ $v -eq 1 ]] ;; esac     # value form (MD-58)
}
v8fl_check() { # NODE: one read (MD-56: also with no --v8-flags), then die on the first refused V8_EXTRA token
  local f
  v8fl_read "$1"
  for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
    v8fl_ok "$f" || die "--v8-flags must not set $f: only V8 tuning flags of this node binary are accepted (node's own options, and V8 flags that log, trace, print, profile, dump or take a file or path, are refused)"
  done
}

# =============================================================================================
# CORE PARSER: IR_AWK (POSIX awk over the stdout of one trace run)
# =============================================================================================
# Input:  -v fn=NAME, -v want=<the banner name of the last Turboshaft section on this node>, -v nwant=<how many times
#         that banner is printed per unit> (both from graph_banner, below). LC_ALL=C.
# Output: KEY<TAB><key>    one per counted op of the kept section, in print order (none when there is an X)
#         X<TAB><reason>   why this run has no verdict; any X makes the run NO-VERDICT
#         UNITS<TAB><n>    the number of Begin lines; always the last line
# A unit is `Begin compiling method ..` to `Finished compiling method ..`; the kept section is the last one with
# Turboshaft block headers before the first `Instruction sequence` banner.
# WHY the shape checks: V8 prints function names RAW in the trace, line breaks included, so a name can hold a fake
#   Begin, Finished, banner or op line. A trace is read only when it is whole: one Begin, one Finished, no graph after
#   codegen, the known banner the known number of times, only whole op lines, ids that are unique and in order.
# The hot region runs once per stdout line: counters and one append into the current of two buffers. A closed
# Turboshaft section is kept by swapping the buffer index, never by a copy. All judging is in END.
# @@ir-awk-begin
# shellcheck disable=SC2016
IR_AWK='
BEGIN { g = 1; wantln = "----- " want " -----" }
# @@ir-hot-begin
function close_sec() {
  if (ts) { kept = g; kept_n = n; kept_b = ban; g = 3 - g; cut = 1; if (ban == wantln) nwts++ }
  insec = 0; ts = 0; n = 0
}
/^Begin compiling method / { nb++; if (nb == 1) { inu = 1; begin = $0 }; next }
/^Finished compiling method / { nf++; if (inu) { close_sec(); inu = 0; fin = $0 }; next }
!inu { next }
/^----- / || /^--- / {
  close_sec()
  if (cut) { aft = $0; cut = 0 }
  if ($0 ~ /^----- Instruction sequence /) { cg = 1; next }
  if (cg) { nlate++; late = $0; next }
  if ($0 == wantln) nw++
  ban = $0; insec = 1; next
}
insec { if (!ts && $0 ~ /^ *(MERGE|BLOCK|LOOP) B[0-9]/) ts = 1; L[g, ++n] = $0 }
# @@ir-hot-end
function x(why) { nx++; print "X\t" why }
function clean(s) { gsub(/[^ -~]/, "?", s); return substr(s, 1, 80) }
# N1-N3: addresses, ids and blanks; nothing else is rewritten
function norm(s) {
  gsub(/0x[0-9a-fA-F]+/, "0xADDR", s); gsub(/#[0-9]+/, "#ID", s); gsub(/[ \t]+/, " ", s)
  sub(/^ /, "", s); sub(/ $/, "", s)
  return s
}
# the text of the first (...) of an op: its inputs. whole_op() has checked that only ids, numbers, + - * are in it
function inputs(r,   p) { p = index(r, "("); return substr(r, p + 1, index(r, ")") - p - 1) }
function whole_op(r) {
  return r ~ /^[A-Za-z_][A-Za-z0-9_]*\((#[0-9]+(, #[0-9]+)*)?\)(\[.*\])?$/ ||
    r ~ /^Load \*\(#[0-9]+( [-+] #?[0-9]+(\*[0-9]+)?)*\) \[.*\]$/ ||
    r ~ /^Store \*\(#[0-9]+( [-+] #?[0-9]+(\*[0-9]+)?)*\) = #[0-9]+ \[.*\]$/
}
# operand k (1-based) of op text r: its Constant payload with the closing ], or "" when it is not a constant
function operand(r, k,   m, a, id) {
  m = split(inputs(r), a, /, /)
  if (k > m) return ""
  id = substr(a[k], 2) + 0
  return (id in cval) ? cval[id] : ""
}
# the payload is read from its start, so text inside a string constant is never a builtin name
function builtin(c) {
  if (c !~ /^heap object: 0x[0-9a-fA-F]+ <Code BUILTIN [A-Za-z0-9_]+>\]$/) return ""
  sub(/^.*<Code BUILTIN /, "", c); sub(/>\]$/, "", c)
  return c
}
# the JS callee: dyn when it is no constant (or has no name). A constant that is not one function print with exactly
# one ` (sfi = ` has no readable name (a name can hold that text too): x(), never a guess
function callee(c,   t) {
  if (c == "") return "dyn"
  t = c
  if (gsub(/ \(sfi = /, "&", t) != 1 || c !~ /^heap object: 0x[0-9a-fA-F]+ <JSFunction (.* )?\(sfi = 0x[0-9a-fA-F]+\)>\]$/) {
    x("a JS call whose callee constant has no readable name: " clean(c)); return ""
  }
  sub(/^heap object: 0x[0-9a-fA-F]+ <JSFunction/, "", c); sub(/ \(sfi = .*$/, "", c); sub(/^ /, "", c)
  gsub(/[^A-Za-z0-9_$.]/, "?", c)
  return (c == "") ? "dyn" : c
}
# the key of one op text, "" when the op is not counted (or after an x())
function key(r,   op, raw, meta, p, c, s, m, a, i, o) {
  op = r; sub(/[^A-Za-z0-9_].*$/, "", op)
  if (op !~ /^Allocate/ && op !~ /^(DeoptimizeIf|Deoptimize|Call|FastApiCall|TailCall|Store)$/) return ""
  p = index(r, "["); raw = p ? substr(r, p) : ""
  if (op == "Store" && (raw !~ /WriteBarrier/ || raw ~ /NoWriteBarrier/)) return ""
  meta = norm(raw)
  if (op == "Store") {
    sub(/^\[/, "", meta); sub(/\]$/, "", meta)
    m = split(meta, a, /, /); o = ""
    for (i = 1; i <= m; i++) {
      if (a[i] == "raw" || a[i] == "tagged base" || a[i] ~ /^offset: -?[0-9]+$/) continue
      o = (o == "") ? a[i] : o ", " a[i]
    }
    return "StoreWB " o
  }
  # node 22 prints the negated bit as a leading 1 / 0 and no reason
  if (op == "DeoptimizeIf" && raw ~ /^\[1[],]/) return "DeoptimizeIf [negated]"
  if (op == "DeoptimizeIf" && raw ~ /^\[0[],]/) return "DeoptimizeIf [plain]"
  if (op != "Call") return op " " meta
  c = operand(r, 1)
  if (raw ~ /^\[Code:Allocate/) {
    s = operand(r, 2)
    if (s ~ /^word(32|64): [0-9]+\]$/) { sub(/^word(32|64): /, "", s); sub(/\]$/, "", s) } else s = "dyn"
    c = builtin(c)
    return "AllocCall " (c == "" ? "dyn" : c) " size=" s
  }
  if (raw ~ /^\[JS:/) { c = callee(c); return (c == "") ? "" : "JSCall " meta " target=" c }
  c = builtin(c)
  if (c == "") { x("stub Call with no builtin name: " clean(r)); return "" }
  return "Call " meta " stub=" c
}
function judge(   i, r, id, prev, osr, bad, m, a, k, s) {
  if (fn == "" || want == "" || nwant + 0 < 1) { x("no fn, want or nwant given"); return }
  if (nb == 0) x("0 units")
  if (nb + nf == 0) return
  if (nb != 1 || nf != 1) { x("the trace holds " (nb + 0) " Begin and " (nf + 0) " Finished line(s), want 1 and 1"); return }
  if (begin != "Begin compiling method " fn " using TurboFan") { x("the unit is not " fn ": " clean(begin)); return }
  if (fin != "Finished compiling method " fn " using TurboFan") { x("the unit does not end as " fn ": " clean(fin)); return }
  if (!kept) { x("no Turboshaft section"); return }
  if (!cg) { x("no Instruction sequence section (codegen)"); return }
  if (nlate) { x("a graph section after the Instruction sequence: " clean(late)); return }
  if (kept_b != wantln) { x("unknown banner on the last Turboshaft section: " clean(kept_b) " (want " wantln ")"); return }
  if (nw != nwant + 0) { x("the banner " wantln " is printed " (nw + 0) " time(s), want " nwant); return }
  if (nwts != 1) { x("the banner " wantln " opens " (nwts + 0) " Turboshaft sections, want 1"); return }
  if (nwant + 0 == 1 ? aft !~ /^----- Instruction sequence / : aft != wantln) { x("a banner cuts the last Turboshaft section: " clean(aft)); return }
  prev = -1
  for (i = 1; i <= kept_n; i++) {
    r = L[kept, i]; R[i] = ""
    if (r == "") continue
    if (r ~ /^(MERGE|BLOCK|LOOP) B[0-9]+( <- B[0-9]+(, B[0-9]+)*)?$/) { prev = -1; continue }
    id = r; sub(/^ */, "", id); sub(/:.*$/, "", id)
    if (r !~ /^ *[0-9]+: / ) { if (bad == "") bad = "line " i " of the graph is not a whole op line: " clean(r); continue }
    sub(/^ *[0-9]+: /, "", r)
    if (r ~ /^OsrValue\(/) osr = 1
    if (!whole_op(r)) { if (bad == "") bad = "line " i " of the graph is not a whole op line: " clean(L[kept, i]); continue }
    id += 0
    if (id in seen) { if (bad == "") bad = "op id " id " is printed twice in the graph" }
    else if (id <= prev) { if (bad == "") bad = "op id " id " goes down inside a block" }
    seen[id] = 1; prev = id; R[i] = r
    if (r ~ /^Constant\(\)\[/) cval[id] = substr(r, 12)
  }
  if (osr) { x("OSR compile of " fn); return }
  if (bad != "") { x(bad); return }
  for (i = 1; i <= kept_n; i++) {
    if (R[i] == "") continue
    m = split(substr(R[i], 1, index(R[i] "[", "[") - 1), a, /[^#0-9]+/)   # the inputs, and the = #N of a Store
    for (k = 1; k <= m; k++) {
      if (a[k] !~ /^#/) continue
      id = substr(a[k], 2) + 0
      if (!(id in seen)) { x("an op reads #" id ", which the graph never defines"); return }
    }
  }
  for (i = 1; i <= kept_n; i++) {
    if (R[i] == "") continue
    s = key(R[i])
    if (s ~ /[^ -~]/) x("a non-ASCII byte in a key: " clean(s))
    else if (s != "") K[++nk] = s
  }
}
END {
  judge()
  if (!nx) for (i = 1; i <= nk; i++) print "KEY\t" K[i]
  print "UNITS\t" (nb + 0)
}
'
# @@ir-awk-end

# =============================================================================================
# FORGE_AWK: the TurboFan code records of NAME in one V8 --log-code log (must equal the units of the trace)
# =============================================================================================
# Input:  -v fn=NAME; LC_ALL=C. Output: one line, the count, or X<TAB><reason>.
# A record is code-creation,JS,<kind>,<us>,<addr>,<size>,<name> <script>:<line>:<col>,<sfi>,<marker>; TurboFan is the
# marker * (node 22) or *\047 (node 24+), an OSR compile is not counted. The name is compared as a string, never as a
# regex ($ is legal in a name).
# WHY the whole-record check: V8 writes the name raw here too, so a line break in a name cuts the record (it ends
#   before its marker) and leaves the rest of the name as a line of its own. A log with a cut record is not counted.
# The empty marker is V8's own (a record of a function whose optimization is disabled).
# @@forge-awk-begin
# shellcheck disable=SC2016
FORGE_AWK='
BEGIN {
  FS = ","
  mk[""] = 1; mk["~"] = 1; mk["^"] = 1; mk["+"] = 1; mk["+\047"] = 1; mk["o+"] = 1; mk["o+\047"] = 1
  mk["*"] = 1; mk["*\047"] = 1; mk["o*"] = 1; mk["o*\047"] = 1
}
$1 == "code-creation" && $2 == "JS" {
  if (NF != 9 || !($9 in mk) || $3 !~ /^[0-9]+$/ || $5 !~ /^0x[0-9a-fA-F]+$/ || $6 !~ /^[0-9]+$/ || $8 !~ /^0x[0-9a-fA-F]+$/) {
    if (!bad) bad = NR
    next
  }
  if (($9 == "*" || $9 == "*\047") && index($7, fn " ") == 1) c++
}
END {
  if (fn == "") print "X\tno fn given"
  else if (bad) print "X\ta code record in the log is not whole (line " bad ")"
  else print c + 0
}
'
# @@forge-awk-end

# =============================================================================================
# WHICH GRAPH IS READ: the banner of the last Turboshaft section before instruction selection
# =============================================================================================
# graph_banner MAJOR ARCH: sets WANT (the banner) and NWANT (how many times V8 prints it per compile). The one place
# that knows a node major or an architecture; 1 = this node is not known, WANT names what is not known. Node 22 on arm64
# prints the banner twice: the graph, then a schedule dump.
WANT=""; NWANT=0
graph_banner() {
  case "$1-$2" in
    22-arm64) WANT=V8.TFTurboshaftRecreateSchedule; NWANT=2 ;;
    22-x64) WANT="before instruction selection"; NWANT=1 ;;
    22-*) WANT="node 22 on architecture $2 is not known (arm64 and x64 are)"; return 1 ;;
    24-*|26-*|27-*) WANT=V8.TFTurboshaftSpecialRPOScheduling; NWANT=1 ;;
    *) WANT="node major $1 is not known (22, 24, 26 and 27 are)"; return 1 ;;
  esac
}

# =============================================================================================
# LOCAL TURBOLEV DEFAULT-ON CHECK (the same awk as code-size-diff: prints "<turbolev> <turbolev-future>", each on, off,
# absent or ?)
# =============================================================================================
# shellcheck disable=SC2016
TURBOLEV_AWK='
{ sub(/\r$/, "") }
/^  --turbolev \(/        { cur = "tl"; tl = "?"; next }
/^  --turbolev-future \(/ { cur = "tlf"; tlf = "?"; next }
/^  --/                   { cur = ""; next }
cur != "" && /default:/ {
  s = $0
  sub(/.*default:[ \t]*/, "", s)
  if (cur == "tl") {
    if (s == "--turbolev" || s == "true") tl = "on"
    else if (s == "--no-turbolev" || s == "false") tl = "off"
    else tl = "?"
  } else if (cur == "tlf") {
    if (s == "--turbolev-future" || s == "true") tlf = "on"
    else if (s == "--no-turbolev-future" || s == "false") tlf = "off"
    else tlf = "?"
  }
  cur = ""
}
END {
  if (tl == "") tl = "absent"
  if (tlf == "") tlf = "absent"
  print tl " " tlf
}
'

# =============================================================================================
# ONE TRACE RUN, ONE SIDE
# =============================================================================================
PROBE_ENV=(env -u NODE_OPTIONS -u NODE_V8_COVERAGE -u NODE_COMPILE_CACHE -u NODE_REDIRECT_WARNINGS)
TRACE_FLAGS=()   # set once NAME is checked
UNITS_RE=$'^UNITS\t([0-9]+)$'; COUNT_RE='^[0-9]+$'

# run_side SIDE DIR BASE K: run K of one side. RUN_WHY = "" and $MSDIR/SIDE.K.ms = the run's key multiset (`uniq -c`
# lines, unit *), or RUN_WHY = why the run has no verdict (the first reason in the order below).
# stdout and stderr go to two files: merged, a stderr write could tear a trace line.
RUN_WHY=""
run_side() {
  local rd="$RUNROOT/$1" k="$4" o l ir rd_esc n x f units ar=0
  RUN_WHY=""
  rd_esc=${rd//%/%%}
  o="$rd/run.$k.out"; l="$rd/run.$k.log"; ir="$MSDIR/$1.$k.ir"
  ( cd -- "$2" && exec "${PROBE_ENV[@]}" "$NODE_RES" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} "${TRACE_FLAGS[@]}" "--logfile=$rd_esc/v8.log" --no-logfile-per-isolate "./$3" ) \
    >"$o" 2>"$rd/run.$k.err" <&0 &
  drv_wait
  if [[ -f "$rd/v8.log" ]]; then mv -f -- "$rd/v8.log" "$l" || die "cannot rename $rd/v8.log to $l"; fi
  if [[ $DRV_RC -ne 0 ]]; then RUN_WHY="driver exited $DRV_RC in run $k"; return 0; fi
  if [[ ! -f "$l" ]]; then RUN_WHY="no code log in run $k (no v8.log written)"; return 0; fi
  n=$(grep -a -c '^v8-version,' "$l" || true)
  if [[ "$n" != 1 ]]; then RUN_WHY="the log of run $k holds $n v8-version line(s), want 1"; return 0; fi
  if ! tr -d '\000' <"$l" | cmp -s - "$l"; then RUN_WHY="a NUL byte in the log of run $k"; return 0; fi
  if [[ "$(tail -c 1 "$l"; printf x)" != $'\nx' ]]; then RUN_WHY="the log of run $k has no final newline"; return 0; fi
  # awk versions disagree about a NUL (one ends the line there, another drops it)
  if ! tr -d '\000' <"$o" | cmp -s - "$o"; then RUN_WHY="a NUL byte in the stdout of run $k"; return 0; fi
  awk -v fn="$FN" -v want="$WANT" -v nwant="$NWANT" "$IR_AWK" <"$o" >"$ir" || ar=$?
  units=$(tail -n 1 "$ir")
  if [[ $ar -ne 0 || ! "$units" =~ $UNITS_RE ]]; then RUN_WHY="cannot read the trace of run $k (awk exited $ar)"; return 0; fi
  units=${BASH_REMATCH[1]}
  x=$(awk '/^X\t/ { print substr($0, 3); exit }' "$ir")
  if [[ "$x" == "0 units" || ( -z "$x" && "$units" == 0 ) ]]; then
    RUN_WHY="0 units in run $k: TurboFan never compiled '$FN' (no such name, or not warm: let a helper that has already called 5 other functions call it 300000 times from inside a function, with '$FN' read from a table: via(table[i & 7], i))"
    return 0
  fi
  if [[ -n "$x" ]]; then
    RUN_WHY="$x, in run $k"
    case "$x" in "stub Call with no builtin name: "*"[Addr:"*)
      RUN_WHY="$RUN_WHY"$'\n'"    hint: '$FN' calls a C function that V8 does not name (performance.now() is one): move the call out of '$FN'" ;;
    esac
    return 0
  fi
  if [[ "$units" != 1 ]]; then RUN_WHY="$units units of '$FN' in run $k, want 1"; return 0; fi
  f=$(awk -v fn="$FN" "$FORGE_AWK" <"$l") || ar=$?
  if [[ $ar -ne 0 ]]; then RUN_WHY="cannot read the log of run $k (awk exited $ar)"; return 0; fi
  if [[ "$f" == X$'\t'* ]]; then RUN_WHY="${f#X$'\t'}, in run $k"; return 0; fi
  [[ "$f" =~ $COUNT_RE ]] || { RUN_WHY="cannot read the log of run $k (no record count)"; return 0; }
  if [[ "$f" != "$units" ]]; then RUN_WHY="the log of run $k holds $f TurboFan code record(s) of '$FN', the trace $units unit(s)"; return 0; fi
  awk '/^KEY\t/ { print "*\t" substr($0, 5) }' "$ir" | multiset >"$MSDIR/$1.$k.ms"
}

# side_check SIDE REASON...: JWHY = the first reason of the side's runs, else the null control (the key multiset of
# run 1 against runs 2..N; up to 3 differing keys are named), else ""
JWHY=""
side_check() {
  local side="$1" w k d
  shift
  JWHY=""
  for w in "$@"; do if [[ -n "$w" ]]; then JWHY="$w"; return 0; fi; done
  for ((k = 2; k <= RUNS; k++)); do
    if cmp -s "$MSDIR/$side.1.ms" "$MSDIR/$side.$k.ms"; then continue; fi
    d=$(awk "$MSDIFF_AWK" "$MSDIR/$side.1.ms" "$MSDIR/$side.$k.ms" | sort -k3 \
      | awk -v k="$k" '{ n++; if (n > 3) next; l = $0; sub(/^  before=[0-9]+ after=[0-9]+  /, "", l); a = $1; b = $2
          sub(/^before=/, "", a); sub(/^after=/, "", b); f = f (n > 1 ? "; " : "") "run 1 x" a " | run " k " x" b "  " l }
        END { printf "%d key(s) differ, first: %s", n, f }')
    JWHY="null control: run $k differs from run 1 ($d)"; return 0
  done
}
ops_of() { awk '{ s += $1 } END { print (s + 0) " counted operations" }' "$1"; }   # MSFILE

# =============================================================================================
# --self-test: canned units and logs, a stub node, the CLI refusals (no real node starts)
# =============================================================================================
# The canned units C24, CAL (node 26.8.2) and C22 (node 22.23.5) are trimmed from stored V8 traces: each counted op with
# its own id and text, the constants it reads, every other input as a Parameter. A row changes ONE thing in one of them
# and compares the whole text. The number of rows is pinned at the end, so a row that is skipped is a failure too.
# L24 is cut from the log of CAL's run (paths shortened, the sfi of its last record changed so that an edit can name it).
# The op lines that the key rows add (ids 201 and up) are hand-made: the corpus holds no such call.
ST_D=""
self_test() {
  local REPORT=/dev/null old oks=0 fails=0 calls=0 GOT="" U="" CW d x q p2 k22 ds al rs=0 a b la lb nl=$'\n' wt note=""
  local C24 C22 CAL CC L24 END A24 A22 K24 ST GAP P76 OK5 REAL_AWK REAL_MK
  local -a EV; EV=()
  d=$(mktemp -d "${TMPDIR:-/tmp}/ir-diff-st.XXXXXX") || { echo "FAIL self-test: mktemp -d"; FINAL=1; exit 1; }
  # the temp dir goes on every exit path: the chained EXIT trap below, as for the private dir of a run
  ST_D=$d
  eval "set -- $(trap -p EXIT)"; old=${3:-}
  # shellcheck disable=SC2064
  trap "st_rc=\$?; set +e; chmod 0700 \"\$ST_D/o/ru/raw\" 2>/dev/null; rm -rf \"\$ST_D\"; (exit \$st_rc); $old" EXIT
  x=$(cd -- "$d" && pwd); ST_D=$x
  case "$ST_D" in *[:=]*) echo "FAIL self-test: a : or = in the temp dir $ST_D (the stub node could not be named)"; FINAL=1; exit 1 ;; esac
  mkdir "$ST_D/fx" "$ST_D/bin" "$ST_D/shim" "$ST_D/tmp" "$ST_D/b" "$ST_D/c d" "$ST_D/o"
  CW=$ST_D
  check() { # NAME GOT WANT
    if [[ "$2" == "$3" ]]; then oks=$((oks + 1)); echo "ok $1"
    else fails=$((fails + 1)); echo "FAIL $1: got [$2] want [$3]"
    fi
  }
  # TEXT OLD NEW: U = TEXT with its one OLD replaced; no OLD, or more than one, and U says so (the row goes red)
  edit() {
    local a="${1%%"$2"*}" b="${1#*"$2"}"
    if [[ "$a" == "$1" || "$b" == *"$2"* ]]; then U="edit: [$2] is not in the text exactly once"; else U="$a$3$b"; fi
  }
  # TEXT [BANNER TIMES [NAME]]: GOT = all that IR_AWK prints, a tab as ~ and a line end as |
  ir() {
    GOT=$(printf '%s\n' "$1" | awk -v fn="${4-target}" -v want="${2-V8.TFTurboshaftSpecialRPOScheduling}" -v nwant="${3-1}" "$IR_AWK" | tr '\t\n' '~|') || GOT="awk failed ($GOT)"
  }
  ir22() { ir "$1" V8.TFTurboshaftRecreateSchedule 2; }
  # NAME OPS KEYS: C24 with the lines OPS at the end of its kept section gives its own keys, then KEYS
  k() { edit "$C24" "$END" "$2"$'\n'"$END"; ir "$U"; check "$1" "$GOT" "$K24$3UNITS~1|"; }
  # NAME OLD NEW WANT: C24 / CAL with one edit
  g() { edit "$C24" "$2" "$3"; ir "$U"; check "$1" "$GOT" "$4"; }
  j() { edit "$CAL" "$2" "$3"; ir "$U"; check "$1" "$GOT" "$4"; }
  # NAME OLD NEW WANT [FN]: L24 with one edit, read by FORGE_AWK
  f() {
    edit "$L24" "$2" "$3"
    GOT=$(printf '%s\n' "$U" | awk -v fn="${5-target}" "$FORGE_AWK" | tr '\t\n' '~|') || GOT="awk failed ($GOT)"
    check "$1" "$GOT" "$4"
  }

  cat >"$ST_D/c24" <<'EOF'
Begin compiling method target using TurboFan
----- V8.TFTurboshaftSpecialRPOScheduling -----

MERGE B0
    7: Parameter()[0]
    9: Constant()[heap object: 0x043172618859 <NativeContext[306]>]
BLOCK B1 <- B0
   17: Parameter()[0]
   18: Constant()[external: 0x106f501f4 <StackGuardWithGap.entry>]
   19: Constant()[word32: 1]
   20: Constant()[heap object: 0x34101459e399 <Code BUILTIN CEntry_Return1_ArgvOnStack_NoBuiltinExit>]
   21: Call(#20, #7, #17, #18, #19, #9)[Code:StackGuardWithGap:r1s1i5f1]
MERGE B3 <- B1, B2
   28: Constant()[word64: 32]
   34: Constant()[heap object: 0x34101458ba89 <Code BUILTIN AllocateInYoungGeneration>]
BLOCK B5 <- B4
   43: Call(#34, #28)[Code:Allocate Descriptor:r1s0i2f0]
MERGE B7 <- B5, B6
   58: Parameter()[0]
   72: Constant()[word64: 23]
   76: Parameter()[0]
   80: Parameter()[0]
   81: DeoptimizeIf(#80, #76)[negated, NotASmi, FeedbackSource(INVALID)]
   92: Parameter()[0]
   93: Store *(#92 + #72) = #58 [raw, TaggedPointer, PointerWriteBarrier]
   95: Parameter()[0]
   99: Parameter()[0]
  100: DeoptimizeIf(#99, #95)[negated, NotASmi, FeedbackSource(INVALID)]
----- Instruction sequence after instruction selection -----
Finished compiling method target using TurboFan
EOF
  cat >"$ST_D/cal" <<'EOF'
Begin compiling method target using TurboFan
----- V8.TFTurboshaftSpecialRPOScheduling -----

MERGE B0
    0: Parameter()[0]
    5: Parameter()[0]
    7: Constant()[heap object: 0x1bf4ab118859 <NativeContext[306]>]
BLOCK B1 <- B0
   15: Parameter()[0]
   16: Constant()[external: 0x1089481f4 <StackGuardWithGap.entry>]
   17: Constant()[word32: 1]
   18: Constant()[heap object: 0x23629145e399 <Code BUILTIN CEntry_Return1_ArgvOnStack_NoBuiltinExit>]
   19: Call(#18, #5, #15, #16, #17, #7)[Code:StackGuardWithGap:r1s1i5f1]
MERGE B3 <- B1, B2
   26: Constant()[heap object: 0x3a4e96b53cb9 <ModuleContext[7]>]
   30: Parameter()[0]
   33: Constant()[heap object: 0x2d6df24dd359 <JSFunction ha (sfi = 0x3a4e96b50c29)>]
   34: Parameter()[0]
   35: DeoptimizeIf(#34, #30)[negated, WrongCallTarget, FeedbackSource(INVALID)]
   36: Parameter()[0]
   38: Constant()[word32: 2]
   39: Constant()[heap object: 0x0c0cb2840011 <undefined>]
   40: Call(#33, #36, #39, #0, #39, #38, #26)[JS:js-call:r1s2i6f1]
   46: Parameter()[0]
   51: Parameter()[0]
   52: DeoptimizeIf(#51, #46)[negated, NotASmi, FeedbackSource(INVALID)]
----- Instruction sequence after instruction selection -----
Finished compiling method target using TurboFan
EOF
  cat >"$ST_D/c22" <<'EOF'
Begin compiling method target using TurboFan
----- V8.TFTurboshaftRecreateSchedule -----

MERGE B0
    3: Parameter()[0]
    4: Parameter()[0]
BLOCK B1 <- B0
   12: Parameter()[0]
   14: Constant()[heap object: 0x27387be91bd9 <NativeContext[287]>]
   15: Constant()[word32: 1]
   16: Constant()[external: 0x101363cec<StackGuardWithGap.entry>]
   17: Parameter()[0]
   18: Constant()[heap object: 0x29e3dc1e5969 <Code BUILTIN CEntry_Return1_ArgvOnStack_NoBuiltinExit>]
   19: Call(#18, #12, #17, #16, #15, #14)[Code:StackGuardWithGap:r1s1i5f1]
MERGE B3 <- B1, B2
   26: Parameter()[0]
   31: Parameter()[0]
   32: DeoptimizeIf(#31, #26)[0, 0x78971b57f8]
   36: Parameter()[0]
   37: DeoptimizeIf(#36, #26)[1, 0x78971b7298]
   39: Parameter()[0]
   40: DeoptimizeIf(#39, #26)[0, 0x78971b5950]
   44: Parameter()[0]
   45: DeoptimizeIf(#44, #26)[1, 0x78971b78e0]
   46: Store *(#3 + 24) = #4 [tagged base, TaggedPointer, PointerWriteBarrier, offset: 24]
----- V8.TFTurboshaftRecreateSchedule -----
--- BLOCK B0 ---
----- Instruction sequence after instruction selection -----
Finished compiling method target using TurboFan
EOF
  cat >"$ST_D/l24" <<'EOF'
v8-version,14,6,202,34,-node.28,0
code-creation,JS,10,73952,0xdcc5df5f938,14,target file:///w/d.mjs:13:16,0x3a4e96b50cb8,~
code-creation,JS,10,73961,0xdcc5df5f9a8,12,ha file:///w/d.mjs:10:12,0x3a4e96b50c28,
code-creation,JS,12,74032,0x119609680,452,target file:///w/d.mjs:13:16,0x3a4e96b50cb8,+'
code-creation,JS,11,74334,0x119647f20,136,target file:///w/d.mjs:13:16,0x3a4e96b50cb8,^
code-creation,JS,13,104352,0x119609d60,296,target file:///w/d.mjs:13:16,0x3a4e96b50cb9,*'
EOF
  C24=$(cat "$ST_D/c24"); CAL=$(cat "$ST_D/cal"); C22=$(cat "$ST_D/c22"); L24=$(cat "$ST_D/l24")
  A24="----- V8.TFTurboshaftSpecialRPOScheduling -----"; A22="----- V8.TFTurboshaftRecreateSchedule -----"
  END="----- Instruction sequence after instruction selection -----"
  GAP='KEY~Call [Code:StackGuardWithGap:r1s1i5f1] stub=CEntry_Return1_ArgvOnStack_NoBuiltinExit|'
  al='KEY~AllocCall AllocateInYoungGeneration size=32|'; ds='KEY~DeoptimizeIf [negated, NotASmi, FeedbackSource(INVALID)]|'
  ST='KEY~StoreWB TaggedPointer, PointerWriteBarrier|'
  K24="$GAP$al$ds$ST$ds"

  # ---- the usage text
  rs=0; "$BASH" "$SELF" -h >"$ST_D/h" 2>"$ST_D/e" </dev/null || rs=$?
  x=$(awk 'NR == 1 { a = $0 } /^Platforms: / { p = 1 } /^Tier: / { p = 0 } p { sub(/^ +/, ""); s = s (s == "" ? "" : " ") $0 } END { print a "|" s }' "$ST_D/h")
  q=$(cat "$ST_D/e")
  check "-h shape: exit 2, its first line, the whole Platforms sentence" "$rs:$x:$q" \
    "2:ir-diff.sh -- the TurboFan IR of ONE named function on one node binary: the multiset of the operations that cost|Platforms: arm64; x64: REPORTED (linux-x64 hosted-CI capture of the L8 probe set, not a run of this tool: research-capture-l8 run 51520960316 @ d4901e70, 2026-12-24: node 22.23.5 22.24.0 24.22.3 24.24.0 26.3.1 26.8.2 26.13.1 26.15.0); other x64 nodes UNVERIFIED; not gated:"

  # ---- the canned units, and which section is read
  ir "$C24"; check "C24 (node 26.8.2): its 5 keys in print order" "$GOT" "${K24}UNITS~1|"
  k22='KEY~DeoptimizeIf [plain]|KEY~DeoptimizeIf [negated]|'
  ir22 "$C22"; check "K5: C22 (node 22.23.5): [negated] / [plain], no reason; StoreWB without tagged base / offset" "$GOT" "$GAP$k22$k22${ST}UNITS~1|"
  ir "$CAL"; check "K2: CAL (node 26.8.2): a JS call reads its callee's name" "$GOT" \
    "${GAP}KEY~DeoptimizeIf [negated, WrongCallTarget, FeedbackSource(INVALID)]|KEY~JSCall [JS:js-call:r1s2i6f1] target=ha|${ds}UNITS~1|"
  x=$'----- V8.TFTurboshaftOne -----\n\nMERGE B0\n    1: Deoptimize()[One]\n----- V8.TFTurboshaftTwo -----\n\nMERGE B0\n    1: Deoptimize()[Two]\n----- V8.TFSchedule -----\n--- BLOCK B0 ---\n'
  g "3 Turboshaft sections with different ops: the last one is read" "$A24" "$x$A24" "${K24}UNITS~1|"

  # ---- keys
  k "K1: an allocation of no constant size reads size=dyn" '  201: Call(#34, #7)[Code:Allocate Descriptor:r1s0i2f0]' 'KEY~AllocCall AllocateInYoungGeneration size=dyn|'
  k "K1: an allocation by no constant builtin reads dyn" '  201: Call(#7, #28)[Code:Allocate Descriptor:r1s0i2f0]' 'KEY~AllocCall dyn size=32|'
  k "K1: another allocation builtin, a word32 size" $'  201: Constant()[heap object: 0x34101458baa1 <Code BUILTIN AllocateInOldGeneration>]\n  202: Constant()[word32: 16]\n  203: Call(#201, #202)[Code:Allocate Descriptor:r1s0i2f0]' \
    'KEY~AllocCall AllocateInOldGeneration size=16|'
  x="${GAP}KEY~DeoptimizeIf [negated, WrongCallTarget, FeedbackSource(INVALID)]|"; q='Constant()[heap object: 0x2d6df24dd359 <JSFunction ha (sfi = 0x3a4e96b50c29)>]'
  j "K2: a callee that is no constant reads target=dyn" "$q" 'Parameter()[0]' "${x}KEY~JSCall [JS:js-call:r1s2i6f1] target=dyn|${ds}UNITS~1|"
  j "K2: a function with no name reads target=dyn" '<JSFunction ha (' '<JSFunction (' "${x}KEY~JSCall [JS:js-call:r1s2i6f1] target=dyn|${ds}UNITS~1|"
  d=$(printf '<JSFunction h-a $b.c_1\303\251 (')
  j "K2: every byte outside [A-Za-z0-9_\$.] of a name reads ?" '<JSFunction ha (' "$d" "${x}KEY~JSCall [JS:js-call:r1s2i6f1] target=h?a?\$b.c_1??|${ds}UNITS~1|"
  x=$'  201: Constant()[heap object: 0x34101458c001 <Code BUILTIN SameValue>]\n  202: Constant()[heap object: 0x34101458c041 <Code BUILTIN StrictEqual>]'
  k "K3: two stubs behind one descriptor are two keys (SameValue, StrictEqual)" "$x"$'\n  203: Call(#201, #7, #7, #9)[Code:Compare Descriptor:r1s0i3f0]\n  204: Call(#202, #7, #7, #9)[Code:Compare Descriptor:r1s0i3f0]' \
    'KEY~Call [Code:Compare Descriptor:r1s0i3f0] stub=SameValue|KEY~Call [Code:Compare Descriptor:r1s0i3f0] stub=StrictEqual|'
  k "K3: CallTrampoline" $'  201: Constant()[heap object: 0x34101458c081 <Code BUILTIN CallTrampoline>]\n  202: Call(#201, #7, #19, #9)[Code:CallTrampoline Descriptor:r1s1i4f1]' \
    'KEY~Call [Code:CallTrampoline Descriptor:r1s1i4f1] stub=CallTrampoline|'
  k "K4: raw / tagged base / offset are dropped, initializing is kept" $'  201: Store *(#7 + 24) = #9 [tagged base, AnyTagged, FullWriteBarrier, offset: 24, initializing]\n  202: Store *(#7 - 1) = #9 [raw, AnyTagged, FullWriteBarrier, offset: -1]' \
    'KEY~StoreWB AnyTagged, FullWriteBarrier, initializing|KEY~StoreWB AnyTagged, FullWriteBarrier|'
  k "not counted: NoWriteBarrier stores and loads, in every address form" $'  201: Load *(#7) [raw, Uint64, Word64]\n  202: Load *(#7 + #28) [raw, Uint64, Word64]\n  203: Load *(#7 + #28*8 + 16) [tagged base, AnyTagged, Tagged, offset: 16]\n  204: Store *(#7) = #9 [raw, Uint64, NoWriteBarrier]\n  205: Store *(#7 + #28*8 - 1) = #9 [raw, AnyTagged, NoWriteBarrier, initializing]' ''
  k "K5: on node 24+ the reason and FeedbackSource stay as printed" '  201: DeoptimizeIf(#80, #76)[Smi, FeedbackSource(INVALID)]' 'KEY~DeoptimizeIf [Smi, FeedbackSource(INVALID)]|'
  k "Allocate*, Deoptimize, FastApiCall, TailCall read as printed" $'  201: Allocate(#28)[Young]\n  202: AllocateArray(#28)[Old, 8]\n  203: FastApiCall(#7, #9)[c-call:2]\n  204: TailCall(#20, #7)[Code:Tail:r1]\n  205: Deoptimize(#76)[InsufficientTypeFeedback, FeedbackSource(INVALID)]' \
    'KEY~Allocate [Young]|KEY~AllocateArray [Old, 8]|KEY~FastApiCall [c-call:2]|KEY~TailCall [Code:Tail:r1]|KEY~Deoptimize [InsufficientTypeFeedback, FeedbackSource(INVALID)]|'
  k "N1: an address reads 0xADDR" '  201: Deoptimize(#76)[WrongMap, 0x0e4f1C2d3e51]' 'KEY~Deoptimize [WrongMap, 0xADDR]|'
  k "N2: an id reads #ID" '  201: Deoptimize(#76)[WrongMap, #12]' 'KEY~Deoptimize [WrongMap, #ID]|'
  k "N3: a run of blanks and tabs reads one blank" $'  201: Deoptimize(#76)[WrongMap, \t  x]' 'KEY~Deoptimize [WrongMap, x]|'
  d=$(printf '  201: DidntThrow(#43)[\360\237\201\253 \360\237\201\244 i a, 0]')
  k "a LOOP header is a block header; ids start again in a block" $'LOOP B8 <- B7, B9\n    3: Parameter()[0]' ''
  k "a DidntThrow line with non-ASCII bytes is a whole op line" "$d" ''

  # ---- every reason of IR_AWK, one change each. The name forms are those that V8 prints raw (a line break in a name)
  P76='   76: Parameter()[0]'; q='   76: FrameState(#7)[inlined, UNOPTIMIZED_FRAME, 2, Ignore, 0x28de9d310e61 <SharedFunctionInfo ha'; p2='>, state values: #7(kRepTagged|kTypeAny)]'
  GOT=""; x=""
  ir "$C24" "" 1; x="$x$GOT"; ir "$C24" "V8.TFTurboshaftSpecialRPOScheduling" 0; x="$x$GOT"; ir "$C24" "V8.TFTurboshaftSpecialRPOScheduling" 1 ""; x="$x$GOT"
  d='X~no fn, want or nwant given|UNITS~1|'; check "reason: no fn, want or nwant given (each of the three)" "$x" "$d$d$d"
  ir "done"; check "reason: 0 units" "$GOT" "X~0 units|UNITS~0|"
  g "GA: a name with a Begin line in it" "$P76" "$q"$'\nBegin compiling method target using TurboFan\n'"$p2" "X~the trace holds 2 Begin and 1 Finished line(s), want 1 and 1|UNITS~2|"
  g "GA: a name with a Finished line in it" "$P76" "$q"$'\nFinished compiling method target using TurboFan\n'"$p2" "X~the trace holds 1 Begin and 2 Finished line(s), want 1 and 1|UNITS~1|"
  g "GA: the Begin line names another function" "Begin compiling method target " "Begin compiling method targetx " "X~the unit is not target: Begin compiling method targetx using TurboFan|UNITS~1|"
  g "GA: the Finished line names another function" "Finished compiling method target " "Finished compiling method other " "X~the unit does not end as target: Finished compiling method other using TurboFan|UNITS~1|"
  x=$(printf '%s\n' "$C24" | sed -E '/^(MERGE|BLOCK|LOOP) B/d'); ir "$x"; check "reason: no Turboshaft section" "$GOT" "X~no Turboshaft section|UNITS~1|"
  g "reason: no codegen section" "$END"$'\n' "" "X~no Instruction sequence section (codegen)|UNITS~1|"
  g "GB: a graph section after codegen" "$END" "$END"$'\n'"$A24" "X~a graph section after the Instruction sequence: $A24|UNITS~1|"
  g "reason: unknown banner on the last section" "$A24" "----- V8.TFTurboshaftNew -----" "X~unknown banner on the last Turboshaft section: ----- V8.TFTurboshaftNew ----- (want $A24)|UNITS~1|"
  g "GC: the banner once more than this node prints it" "$A24" "$A24"$'\n'"$A24" "X~the banner $A24 is printed 2 time(s), want 1|UNITS~1|"
  edit "$C22" "--- BLOCK B0 ---" $'MERGE B0\n    1: Parameter()[0]'; ir22 "$U"
  check "GC: node 22, the second banner opens a graph too" "$GOT" "X~the banner $A22 opens 2 Turboshaft sections, want 1|UNITS~1|"
  g "GC: another banner cuts the last block" "  100: Deopt" $'----- x -----\n  100: Deopt' "X~a banner cuts the last Turboshaft section: ----- x -----|UNITS~1|"
  edit "$C22" "   46: Store" $'----- x -----\n   46: Store'; ir22 "$U"
  check "GC: node 22, another banner cuts the last block" "$GOT" "X~a banner cuts the last Turboshaft section: ----- x -----|UNITS~1|"
  g "GD: a name with a line break cuts an op line" "$P76" "$q"$'\n'"$p2" "X~line 19 of the graph is not a whole op line:    76: FrameState(#7)[inlined, UNOPTIMIZED_FRAME, 2, Ignore, 0x28de9d310e61 <Sha|UNITS~1|"
  g "GD: a line with no op id" "$P76" "$P76"$'\n'"$p2" "X~line 20 of the graph is not a whole op line: $p2|UNITS~1|"
  g "GE: a name with a whole op line in it: an id twice" "$P76" "$q (sfi = 0x1)>]"$'\n   58: Call(#7, #9)[Code:Forged:r1]\n   58: Constant()[heap object: 0x2 <JSFunction ha'"$p2" "X~op id 58 is printed twice in the graph|UNITS~1|"
  g "GE: an id goes down inside a block" "$P76" "$P76"$'\n   59: Parameter()[0]' "X~op id 59 goes down inside a block|UNITS~1|"
  g "GE: an input that no op defines" $'   99: Parameter()[0]\n' "" "X~an op reads #99, which the graph never defines|UNITS~1|"
  g "GE: a stored value that no op defines" "= #58 " "= #59 " "X~an op reads #59, which the graph never defines|UNITS~1|"
  g "reason: an OSR compile" "    7: Parameter()[0]" $'    6: OsrValue(#7)[0]\n    7: Parameter()[0]' "X~OSR compile of target|UNITS~1|"
  j "GF: a callee name that holds V8's own (sfi = " '<JSFunction ha (' '<JSFunction ha (sfi = 0x1 (' "X~a JS call whose callee constant has no readable name: heap object: 0x2d6df24dd359 <JSFunction ha (sfi = 0x1 (sfi = 0x3a4e96b50c29)>]|UNITS~1|"
  j "GF: a callee constant that is no function" '<JSFunction ha (sfi = 0x3a4e96b50c29)>' '<undefined>' "X~a JS call whose callee constant has no readable name: heap object: 0x2d6df24dd359 <undefined>]|UNITS~1|"
  j "GF: a callee constant that is a string with one (sfi = in it" '<JSFunction ha (sfi = 0x3a4e96b50c29)>' '<String[14]: "ha (sfi = 0x1)">' "X~a JS call whose callee constant has no readable name: heap object: 0x2d6df24dd359 <String[14]: \"ha (sfi = 0x1)\">]|UNITS~1|"
  g "reason: a stub call whose callee is a string that quotes a builtin" '<Code BUILTIN CEntry_Return1_ArgvOnStack_NoBuiltinExit>' '<String[24]: "<Code BUILTIN SameValue>">' \
    "X~stub Call with no builtin name: Call(#20, #7, #17, #18, #19, #9)[Code:StackGuardWithGap:r1s1i5f1]|UNITS~1|"
  x=$'  130: StackSlot()[8, 8, 1]\n  142: Call(#129, #7, #130)[Addr:c-call:r1s0i2f1]'
  edit "$C24" "$END" $'  129: Constant()[external: 0x1086ad630]\n'"$x"$'\n'"$END"; CC=$U; ir "$CC"
  check "reason: a C call V8 does not name (performance.now)" "$GOT" "X~stub Call with no builtin name: Call(#129, #7, #130)[Addr:c-call:r1s0i2f1]|UNITS~1|"
  k "control: the same call of a named builtin is a key" $'  129: Constant()[heap object: 0x34101458c001 <Code BUILTIN SameValue>]\n'"$x" 'KEY~Call [Addr:c-call:r1s0i2f1] stub=SameValue|'
  d=$(printf 'Deoptimize(#76)[\303\251]'); g "reason: a non-ASCII byte in a key" "$END" "  201: $d"$'\n'"$END" "X~a non-ASCII byte in a key: Deoptimize [??]|UNITS~1|"

  # ---- FORGE_AWK: the TurboFan records of NAME in the log
  f "log: one TurboFan record (*') beside ~ + ^ and an empty marker" "v8-version" "v8-version" "1|"
  f "log: the marker * of node 22" "b50cb9,*'" "b50cb9,*" "1|"
  f "log: the markers + o+ o+' o*, and a record that is not JS" "b50c28," $'b50c28,+\ncode-creation,JS,12,1,0x1,1,ha f:1:1,0x1,o+\ncode-creation,JS,12,1,0x1,1,ha f:1:1,0x1,o+\'\ncode-creation,JS,13,1,0x1,1,ha f:1:1,0x1,o*\ncode-creation,Builtin,2,1,0x1,1,Abort' "1|"
  f "log: no record" "b50cb9,*'" "b50cb9,+'" "0|"
  f "log: an OSR record is not counted" "b50cb9,*'" "b50cb9,o*'" "0|"
  f "log: a function xtarget is not target" ",296,target " ",296,xtarget " "0|"
  f "log: a record of target.x is not target" ",296,target " ",296,target.x " "0|"
  f "log: the name is compared as a string" ",296,target " ",296,\$t " "1|" "\$t"
  f "reason: no fn given" "v8-version" "v8-version" "X~no fn given|" ""
  d="X~a code record in the log is not whole (line 6)|"
  f "GG: a record with a bad kind" "JS,13," "JS,x," "$d"
  f "GG: a record with a bad address" "0x119609d60" "119609d60" "$d"
  f "GG: a record with a bad size" ",296," ",2x," "$d"
  f "GG: a record with a bad sfi" "0x3a4e96b50cb9" "zz" "$d"
  f "GG: a record with an unknown marker" "b50cb9,*'" "b50cb9,zz" "$d"
  f "GG: a record with a field too many" "b50cb9,*'" "b50cb9,*',0" "$d"
  f "GG: a name with a line break cuts a record" ",12,ha " $',12,h\na ' "X~a code record in the log is not whole (line 3)|"
  f "GG: a name with a comma in it" ",12,ha " ",12,h,a " "X~a code record in the log is not whole (line 3)|"

  # ---- graph_banner
  x=""; for d in 22-arm64 22-x64 24-arm64 26-x64 27-arm64 22-ppc64 20-arm64 23-arm64 25-arm64 28-arm64; do
    rs=0; graph_banner "${d%-*}" "${d#*-}" || rs=$?; x="$x$rs:$NWANT:$WANT;"
  done
  d='0:1:V8.TFTurboshaftSpecialRPOScheduling;'; q=' is not known (22, 24, 26 and 27 are);'
  check "graph_banner: 5 known pairs, an unknown architecture, 4 unknown majors" "$x" \
    "0:2:V8.TFTurboshaftRecreateSchedule;0:1:before instruction selection;$d$d${d}1:1:node 22 on architecture ppc64 is not known (arm64 and x64 are);1:1:node major 20${q}1:1:node major 23${q}1:1:node major 25${q}1:1:node major 28$q"

  # ---- the whole tool on a stub node: a driver is a bash text that calls `go OUT LOG` (files in fx; - = no log); K = run
  fx() { printf '%s\n' "$2" >"$ST_D/fx/$1"; }
  drv() { printf '%s\n' "$2" >"$ST_D/$1.mjs"; }
  cat >"$ST_D/bin/node" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >>"$IRD_ST/spawns"
case "${1:-}" in
  -p) printf '%s\n' "${IRD_P:-v26.8.2 14.6.202.34-node.28 darwin-arm64}"; exit "${IRD_PRC:-0}" ;;
  --v8-options) cat "$IRD_ST/fx/${IRD_OPTS:-opts}"; exit "${IRD_ORC:-0}" ;;
esac
LX=""
for a in "$@"; do case "$a" in --logfile=*) LX=${a#--logfile=} ;; esac; done
q=${LX//%%/}; case "$q" in *%*) echo "stub node: a lone % in --logfile (V8 expands it)" >&2; exit 9 ;; esac
LF=${LX//%%/%}
p=$(pwd -P)
printf '%s\t%s\tNODE_=%s\n' "$p" "$*" "${NODE_OPTIONS-}${NODE_V8_COVERAGE-}${NODE_COMPILE_CACHE-}${NODE_REDIRECT_WARNINGS-}" >>"$IRD_ST/runs"
K=$(grep -cF -- "--logfile=$LX " "$IRD_ST/runs")
go() { cat "$IRD_ST/fx/$1"; [ "$2" = - ] || cat "$IRD_ST/fx/$2" >"$LF"; echo noise >&2; }
. "$a"
EOF
  cat >"$ST_D/bin/mktemp" <<'EOF'
#!/usr/bin/env bash
echo mktemp >>"$IRD_ST/mk"
exec "$IRD_REAL_MK" "$@"
EOF
  # a broken awk: IRD_AWK names what breaks (ir / irq: IR_AWK exits 3 / prints no UNITS; fg / fgq: the same for FORGE_AWK)
  cat >"$ST_D/shim/awk" <<'EOF'
#!/usr/bin/env bash
case "$IRD_AWK:$*" in
  ir:*nwant=*) exit 3 ;;
  irq:*nwant=*) exit 0 ;;
  un2:*nwant=*) printf 'UNITS\t2\n'; exit 0 ;;
  fg:*nwant=*|fgq:*nwant=*) ;;
  fg:"-v fn="*) exit 3 ;;
  fgq:"-v fn="*) exit 0 ;;
esac
exec "$IRD_REAL_AWK" "$@"
EOF
  chmod +x "$ST_D/bin/node" "$ST_D/bin/mktemp" "$ST_D/shim/awk"
  REAL_AWK=$(command -v awk); REAL_MK=$(command -v mktemp)
  # ARGS..: GOT = <exit>:<node starts>:<mktemp calls>:<stdout below the head><stderr>, a line end as ;. CW = the cwd,
  # EV = more environment (for this one call)
  e2e() {
    local rc=0 s m o e
    calls=$((calls + 1)); : >"$ST_D/spawns"; : >"$ST_D/runs"; : >"$ST_D/mk"
    ( cd -- "$CW" && exec env -u NODE -u IRD_P -u IRD_PRC -u IRD_OPTS -u IRD_ORC "PATH=$ST_D/bin:$PATH" "TMPDIR=$ST_D/tmp" "IRD_ST=$ST_D" \
      "IRD_REAL_AWK=$REAL_AWK" "IRD_REAL_MK=$REAL_MK" ${EV[@]+"${EV[@]}"} "$BASH" "$SELF" "$@" ) </dev/null >"$ST_D/out" 2>"$ST_D/err" || rc=$?
    EV=(); CW=$ST_D
    s=$(awk 'END { print NR }' "$ST_D/spawns"); m=$(awk 'END { print NR }' "$ST_D/mk")
    o=$(awk 'f { printf "%s;", $0 } $0 == "" { f = 1 } END { if (NR && !f) printf "a head with no body;" }' "$ST_D/out")
    e=$(awk '{ printf "%s;", $0 }' "$ST_D/err")
    GOT="$rc:$s:$m:$o$e"
  }
  fx c24 "$C24"; fx c22 "$C22"; fx cc "$CC"; fx l24 "$L24"; fx c24c24 "$C24$nl$C24"; fx unit0 "done"
  edit "$C24" "word64: 32]" "word64: 64]"; fx arr "$U"
  edit "$C24" "CEntry_Return1_ArgvOnStack_NoBuiltinExit" "SameValue"; fx stub "$U"
  edit "$C22" "$nl$A22$nl--- BLOCK B0 ---" ""; edit "$U" "$A22" "----- before instruction selection -----"; fx x64 "$U"
  fx ops0 "Begin compiling method target using TurboFan$nl$A24$nl${nl}MERGE B0$nl    0: Parameter()[0]$nl    1: Return(#0)$nl$END${nl}Finished compiling method target using TurboFan"
  edit "$L24" "b50cb9,*'" "b50cb9,+'"; fx forge0 "$U"
  x=${L24##*"$nl"}; fx forge2 "$L24$nl$x"; fx ver2 "$L24${nl}v8-version,14,6,202,34,-node.28,0"
  edit "$L24" "v8-version,14,6,202,34,-node.28,0$nl" ""; fx ver0 "$U"
  edit "$L24" ",12,ha " ",12,h${nl}a "; fx cut "$U"
  printf '%s' "$L24" >"$ST_D/fx/nonl"; printf '%s\nnew,\000\n' "$L24" >"$ST_D/fx/nullog"; printf '%s\na\000b\n' "$C24" >"$ST_D/fx/nulout"
  for d in allow-natives-syntax:bool:--no-allow-natives-syntax disallow-developer-only-features:bool:--no-disallow log-code:bool:--no-log-code logfile:string:v8.log \
    logfile-per-isolate:bool:--logfile-per-isolate trace-turbo-graph:bool:--no-trace-turbo-graph trace-turbo-filter:string:'*' maglev:bool:--maglev \
    max-inlined-bytecode-size:int:460 turbolev:bool:@TL@ turbolev-future:bool:@TF@; do
    a=${d#*:}; printf '  --%s (text)\n        type: %s  default: %s\n' "${d%%:*}" "${a%%:*}" "${a#*:}"
  done >"$ST_D/fx/t"
  tl() { sed -e "s/@TL@/$2/" -e "s/@TF@/$3/" "$ST_D/fx/t" >"$ST_D/fx/$1"; }
  tl opts --no-turbolev --no-turbolev-future; tl tl_on --turbolev --no-turbolev-future; tl tl_fut --no-turbolev --turbolev-future; tl tl_q maybe --no-turbolev-future
  fx opts_none "no flag here"; : >"$ST_D/fx/opts_empty"
  drv b/a 'go c24 l24'; drv "c d/b" 'go c24 l24'; drv arr 'go arr l24'; drv ops0 'go ops0 l24'
  a="$ST_D/b/a.mjs"; b="$ST_D/c d/b.mjs"

  # ---- SAME / DIFF / OK
  EV=(NODE_OPTIONS=--x NODE_V8_COVERAGE=/x NODE_COMPILE_CACHE=/x NODE_REDIRECT_WARNINGS=/x)
  e2e --runs 2 --v8-flags "--maglev --allow-natives-syntax" --fn target "$a" "$b"
  check "diff, equal traces: SAME, exit 0 (--allow-natives-syntax is accepted)" "$GOT" "0:7:1:  target: SAME -- identical key multiset, 5 counted operations;;VERDICT SAME;"
  x=$(sed 's|/ir-diff\.[A-Za-z0-9]*/|/<tmp>/|' "$ST_D/runs")
  q=$(cd -- "$ST_D/b" && pwd -P); p2=$(cd -- "$ST_D/c d" && pwd -P)
  d="--maglev --allow-natives-syntax --trace-turbo-graph --trace-turbo-filter=target --no-concurrent-recompilation --no-node-snapshot --log-code --logfile=${ST_D//%/%%}/tmp/<tmp>"
  la="$q"$'\t'"$d/before/v8.log --no-logfile-per-isolate ./a.mjs"$'\t'"NODE_="; lb="$p2"$'\t'"$d/after/v8.log --no-logfile-per-isolate ./b.mjs"$'\t'"NODE_="
  check "argv = the command line of -h, the cwd = each driver's own dir (one with a space), before / after alternate, NODE_* stripped" "$x" "$la$nl$lb$nl$la$nl$lb"
  x=$(awk '$0 == "" { exit } { print }' "$ST_D/out")
  check "the report head" "$x" "ir-diff  node v26.8.2  v8 14.6.202.34-node.28  platform darwin-arm64  $ST_D/bin/node  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)${nl}mode    diff  runs 2  fn target  graph 'V8.TFTurboshaftSpecialRPOScheduling'  v8 flags --maglev --allow-natives-syntax --trace-turbo-graph --trace-turbo-filter=target --no-concurrent-recompilation --no-node-snapshot --log-code${nl}before  $a${nl}after   $b"
  al="AllocCall AllocateInYoungGeneration size"; q="Call [Code:StackGuardWithGap:r1s1i5f1] stub"
  e2e --runs 2 --fn target "$a" "$ST_D/arr.mjs"
  check "diff, an allocation of 32 against 64 bytes: DIFF, exit 1" "$GOT" "1:7:1:  target: DIFF -- the key multiset differs (before: 5 counted operations, after: 5 counted operations);  before=1 after=0  $al=32;  before=0 after=1  $al=64;;VERDICT DIFF;"
  drv stub 'go stub l24'; e2e --runs 2 --fn target "$a" "$ST_D/stub.mjs"
  check "diff, two stubs behind one descriptor: DIFF" "$GOT" "1:7:1:  target: DIFF -- the key multiset differs (before: 5 counted operations, after: 5 counted operations);  before=1 after=0  $q=CEntry_Return1_ArgvOnStack_NoBuiltinExit;  before=0 after=1  $q=SameValue;;VERDICT DIFF;"
  OK5="  target: OK -- 5 counted operations;  count=1  $al=32;  count=1  $q=CEntry_Return1_ArgvOnStack_NoBuiltinExit;  count=2  DeoptimizeIf [negated, NotASmi, FeedbackSource(INVALID)];  count=1  StoreWB TaggedPointer, PointerWriteBarrier;;VERDICT OK;"
  e2e --report --fn target "$a"; check "--report: OK, exit 0, the keys; 3 runs by default" "$GOT" "0:6:1:$OK5"
  e2e --report --runs 2 --v8-flags --no-disallow-developer-only-features --fn target "$a"; check "--no-disallow-developer-only-features is accepted" "$GOT" "0:5:1:$OK5"
  e2e --report --runs 2 --fn target "$ST_D/ops0.mjs"; check "0 counted operations, --report: OK" "$GOT" "0:5:1:  target: OK -- 0 counted operations;;VERDICT OK;"
  e2e --runs 2 --fn target "$ST_D/ops0.mjs" "$ST_D/ops0.mjs"; check "0 against 0 counted operations: SAME" "$GOT" "0:7:1:  target: SAME -- identical key multiset, 0 counted operations;;VERDICT SAME;"

  # ---- the graph each node major and architecture is read from
  for d in "v24.22.3 13.6.233.17-node.43 linux-x64" "v27.0.0-alpha.1 14.9.1.2-node.3 darwin-arm64"; do
    EV=("IRD_P=$d"); e2e --report --runs 2 --fn target "$a"; check "node ${d%% *}: the graph of node 24+" "$GOT" "0:5:1:$OK5"
  done
  d="v22.23.5 12.4.254.21-node.33"; drv c22 'go c22 l24'; drv x64 'go x64 l24'
  wt="  target: OK -- 6 counted operations;  count=1  $q=CEntry_Return1_ArgvOnStack_NoBuiltinExit;  count=2  DeoptimizeIf [negated];  count=2  DeoptimizeIf [plain];  count=1  StoreWB TaggedPointer, PointerWriteBarrier;;VERDICT OK;"
  EV=("IRD_P=$d darwin-arm64"); e2e --report --runs 2 --fn target "$ST_D/c22.mjs"; check "node 22 arm64: its graph" "$GOT" "0:5:1:$wt"
  EV=("IRD_P=$d linux-x64"); e2e --report --runs 2 --fn target "$ST_D/x64.mjs"; check "node 22 x64: its graph" "$GOT" "0:5:1:$wt"
  nv() { # NAME BODY REASON: a --report with a driver BODY is NO-VERDICT, exit 2, 2 runs
    drv nv "$2"; e2e --report --runs 2 --fn target "$ST_D/nv.mjs"; check "NO-VERDICT: $1" "$GOT" "2:5:1:  target: NO-VERDICT -- $3;;VERDICT NO-VERDICT;"
  }
  EV=("IRD_P=$d darwin-arm64"); nv "the node 22 x64 graph on arm64" 'go x64 l24' "unknown banner on the last Turboshaft section: ----- before instruction selection ----- (want $A22), in run 1"
  EV=("IRD_P=v24.22.3 13.6.233.17-node.43 darwin-arm64"); nv "a node 22 graph on node 24" 'go c22 l24' "unknown banner on the last Turboshaft section: $A22 (want $A24), in run 1"

  # ---- every reason that a run can end with
  nv "the driver exits 1 in run 2" 'if [ "$K" = 2 ]; then exit 1; fi; go c24 l24' "driver exited 1 in run 2"
  nv "no code log" 'go c24 -' "no code log in run 1 (no v8.log written)"
  nv "run 2 writes no log after run 1 did" 'if [ "$K" = 2 ]; then go c24 -; else go c24 l24; fi' "no code log in run 2 (no v8.log written)"
  nv "a log with no v8-version line" 'go c24 ver0' "the log of run 1 holds 0 v8-version line(s), want 1"
  nv "a log with two v8-version lines" 'go c24 ver2' "the log of run 1 holds 2 v8-version line(s), want 1"
  nv "a NUL byte in the log" 'go c24 nullog' "a NUL byte in the log of run 1"
  nv "a log with no final newline" 'go c24 nonl' "the log of run 1 has no final newline"
  nv "a NUL byte in stdout" 'go nulout l24' "a NUL byte in the stdout of run 1"
  d="PATH=$ST_D/shim:$ST_D/bin:$PATH"
  EV=("$d" IRD_AWK=ir); nv "the trace awk exits 3" 'go c24 l24' "cannot read the trace of run 1 (awk exited 3)"
  EV=("$d" IRD_AWK=irq); nv "the trace awk prints nothing" 'go c24 l24' "cannot read the trace of run 1 (awk exited 0)"
  EV=("$d" IRD_AWK=un2); nv "2 units and no reason (a broken awk)" 'go c24 l24' "2 units of 'target' in run 1, want 1"
  EV=("$d" IRD_AWK=fg); nv "the log awk exits 3" 'go c24 l24' "cannot read the log of run 1 (awk exited 3)"
  EV=("$d" IRD_AWK=fgq); nv "the log awk prints nothing" 'go c24 l24' "cannot read the log of run 1 (no record count)"
  nv "0 units, with the hint" 'go unit0 forge0' "0 units in run 1: TurboFan never compiled 'target' (no such name, or not warm: let a helper that has already called 5 other functions call it 300000 times from inside a function, with 'target' read from a table: via(table[i & 7], i))"
  nv "2 units" 'go c24c24 forge2' "the trace holds 2 Begin and 2 Finished line(s), want 1 and 1, in run 1"
  nv "a C call, with the hint" 'go cc l24' "stub Call with no builtin name: Call(#129, #7, #130)[Addr:c-call:r1s0i2f1], in run 1;    hint: 'target' calls a C function that V8 does not name (performance.now() is one): move the call out of 'target'"
  nv "a cut log record" 'go c24 cut' "a code record in the log is not whole (line 3), in run 1"
  nv "1 unit, 0 code records" 'go c24 forge0' "the log of run 1 holds 0 TurboFan code record(s) of 'target', the trace 1 unit(s)"
  nv "1 unit, 2 code records" 'go c24 forge2' "the log of run 1 holds 2 TurboFan code record(s) of 'target', the trace 1 unit(s)"

  # ---- null control and the two sides
  drift() { wt="null control: run $1 differs from run 1 (2 key(s) differ, first: run 1 x1 | run $1 x0  $al=32; run 1 x0 | run $1 x1  $al=64)"; }
  drv d2 'if [ "$K" = 2 ]; then go arr l24; else go c24 l24; fi'; drv d3 'if [ "$K" = 3 ]; then go arr l24; else go c24 l24; fi'
  drift 2; e2e --report --fn target "$ST_D/d2.mjs"; check "null control: run 2 of 3 drifts" "$GOT" "2:6:1:  target: NO-VERDICT -- $wt;;VERDICT NO-VERDICT;"
  drift 3; e2e --fn target "$a" "$ST_D/d3.mjs"; check "null control: only the after side drifts, in run 3" "$GOT" "2:9:1:  target: NO-VERDICT -- after: $wt;;VERDICT NO-VERDICT;"
  e2e --fn target "$ST_D/d3.mjs" "$ST_D/arr.mjs"; check "null control: only the before side drifts; it beats a DIFF" "$GOT" "2:9:1:  target: NO-VERDICT -- before: $wt;;VERDICT NO-VERDICT;"
  drv rc7 'exit 7'; drv nolog 'go c24 -'; e2e --runs 2 --fn target "$ST_D/rc7.mjs" "$ST_D/nolog.mjs"
  check "NO-VERDICT on both sides names both" "$GOT" "2:7:1:  target: NO-VERDICT -- before: driver exited 7 in run 1;  target: NO-VERDICT -- after: no code log in run 1 (no v8.log written);;VERDICT NO-VERDICT;"
  mkdir "$ST_D/t%d%% 'q"; EV=("TMPDIR=$ST_D/t%d%% 'q"); e2e --report --runs 2 --fn target "$a"; check "a TMPDIR with % in its name: each % is doubled in --logfile" "$GOT" "0:5:1:$OK5"

  # ---- --out
  e2e --runs 2 --out "$ST_D/o/keep/./" --fn target "$a" "$ST_D/arr.mjs"; x=${GOT%%:*}
  (cd -- "$ST_D/o/keep" && find . -type f) >"$ST_D/t"; q=$(sort "$ST_D/t" | tr '\n' ' ')
  for d in "out report.txt" "fx/arr raw/after/run.2.out" "fx/l24 raw/before/run.1.log"; do if cmp -s "$ST_D/${d% *}" "$ST_D/o/keep/${d#* }"; then x="$x same"; else x="$x differs"; fi; done
  d=$(cat "$ST_D/o/keep/raw/before/run.1.err")
  check "--out: report.txt = stdout, raw/<side>/run.<k>.{out,err,log} hold the run's own bytes, nothing else is written" "$x|$d|$q" \
    "1 same same same|noise|./raw/after/run.1.err ./raw/after/run.1.log ./raw/after/run.1.out ./raw/after/run.2.err ./raw/after/run.2.log ./raw/after/run.2.out ./raw/before/run.1.err ./raw/before/run.1.log ./raw/before/run.1.out ./raw/before/run.2.err ./raw/before/run.2.log ./raw/before/run.2.out ./report.txt "
  mkdir "$ST_D/o/env"; drv o/env/x 'go c24 l24'; EV=(OUT_NAMES=x.mjs); e2e --report --runs 2 --out "$ST_D/o/env" --fn target "$ST_D/o/env/x.mjs"
  check "an inherited OUT_NAMES does not join the --out input check" "$GOT" "0:5:1:$OK5"

  # ---- refusals: exit 2, the whole text on stderr, nothing on stdout, <n> node starts, no temp dir
  refn() { # n TEXT ARGS.. (note = what is special about the stub node of this row)
    local n="$1" t="$2" nm e o
    shift 2; nm="$*${note:+  [$note]}"; note=""
    for e in "$ST_D/|" "$nl|<LF>" $'\r|<CR>'; do
      o=${e%|*}; while [[ "$nm" == *"$o"* ]]; do nm="${nm%%"$o"*}${e##*|}${nm#*"$o"}"; done
    done
    e2e "$@"; check "refused after $n node start(s): $nm" "$GOT" "2:$n:0:ir-diff: $t;VERDICT NO-VERDICT;"
  }
  ref() { refn 0 "$@"; }
  x="a newline or a CR is not allowed (it would forge report lines)"
  ref "--report given more than once" --report --report
  for d in --fn --runs --node --v8-flags --out; do
    ref "$d given more than once" "$d" 3 "$d" 3
    ref "$d must not be empty" "$d" ""
    ref "$d must not be empty" "$d="
    ref "$d needs a value" "$d"
  done
  ref "--fn: $x" "--fn=a${nl}b" "$a"
  ref "--runs: $x" --fn target --runs "3$nl" "$a"
  ref "--node: $x" --fn target "--node=n"$'\r' "$a"
  ref "--v8-flags: $x" --fn target --v8-flags "--maglev$nl" "$a"
  ref "--out: $x" --fn target --out "o${nl}VERDICT SAME" "$a"
  ref "option name: $x" "--x${nl}y"
  ref "option name: $x" "$a$nl"
  ref "DRIVER: $x" -- "$a$nl"
  mkdir "$ST_D/n${nl}l" "$ST_D/n${nl}l/in"; CW="$ST_D/n${nl}l"; ref "the cwd: $x" --report --fn target "$a"
  for d in --help --self-test --report --; do ref "$d takes no =value" "$d=1"; done
  ref "unknown option: --fnn (did you mean --fn?) (see --help)" --fnn x
  ref "unknown option: --tiers (see --help)" --tiers turbo
  ref "unknown option: -x (see --help)" -x
  ref "--self-test takes no other argument" --self-test x
  ref "--self-test takes no other argument" --runs 3 --self-test
  ref "--fn NAME is required" "$a" "$b"
  for d in a,b "get x" 1a 'a*' a-b; do ref "--fn takes one identifier (letters, digits, _ and \$; no digit first), got '$d'" --fn "$d" "$a" "$b"; done
  for d in 1 21 003 -3 2.5; do ref "--runs must be 2..20, got '$d'" --fn target "--runs=$d" "$a" "$b"; done
  ref "diff mode requires exactly 2 drivers (DRIVER_BEFORE DRIVER_AFTER), got 1" --fn target "$a"
  ref "diff mode requires exactly 2 drivers (DRIVER_BEFORE DRIVER_AFTER), got 3" --fn target "$a" "$b" "$a"
  ref "report mode requires exactly 1 driver, got 0" --report --fn target
  ref "report mode requires exactly 1 driver, got 2" --report --fn target "$a" "$b"
  ref "DRIVER_BEFORE not readable: no.mjs" --fn target no.mjs "$a"
  ref "DRIVER_AFTER not readable: no.mjs" --fn target "$a" no.mjs
  ref "DRIVER not readable: $ST_D/b" --report --fn target "$ST_D/b"
  # --v8-flags, before any node start
  vf() { ref "$1" --report --fn target --v8-flags "$2" "$a"; }
  vf "--v8-flags needs at least one flag, got only blanks" "  "
  vf "--v8-flags takes flags only (each starts with -- and a letter), got '*'" "--maglev *"
  vf "--v8-flags takes flags only (each starts with -- and a letter), got '-m'" -m
  for d in --no-concurrent-recompilation --concurrent_recompilation_delay=1 --concurrent-sparkplug --stress-concurrent-inlining; do
    vf "--v8-flags must not set $d: conflicts with synchronous compilation (a concurrent compile could tear the trace)" "$d"
  done
  for d in --disallow-developer-only-features --disallow_developer_only_features; do
    vf "--v8-flags must not set $d: it turns off the V8 trace flags this tool reads (node 27 then prints 0 units)" "$d"
  done
  for d in --require=x --import=x --loader=x --experimental-loader=x --env-file=x --experimental-config-file=x --experimental-default-config-file --eval=1 --print; do
    vf "--v8-flags must not set $d: node preload/eval/print flag is refused" "$d"
  done
  for d in --turbolev --turbolev=1 --turbolev_future --turbolev-future=0; do
    vf "--v8-flags must not set $d: Turbolev replaces the TurboFan front end, so the trace would not be TurboFan's" "$d"
  done
  for d in --interpreted-frames-native-stack --interpreted_frames_native_stack=1; do
    vf "--v8-flags must not set $d: it logs code of mixed kinds under one tier marker, so the code records could not be counted" "$d"
  done
  # --out
  ro() { ref "--out: $1" --report --fn target --out "$2" "$a"; }
  q="$ST_D/o"; mkdir "$q/rf" "$q/rs" "$q/re" "$q/re/raw" "$q/ys" "$q/yd" "$q/yd/report.txt" "$q/hl" "$q/in"
  : >"$q/file"; : >"$q/rf/raw"; : >"$q/re/raw/x"; : >"$q/hl/report.txt"; ln "$q/hl/report.txt" "$q/hl/other"
  ln -s in "$q/link"; ln -s ../in "$q/rs/raw"; ln -s /dev/null "$q/ys/report.txt"; ln -s "$ST_D/n${nl}l/in" "$q/nl"
  ro "$q/link is a symlink (refused)" "$q/link"
  ro "$q/link is a symlink (refused)" "$q/link/./"
  ro "$q/file exists and is not a directory" "$q/file"
  ro "$q/rf/raw exists and is not a directory" "$q/rf"
  ro "$q/rs/raw is a symlink (refused)" "$q/rs"
  ro "$q/re/raw is not empty (give a new or empty DIR)" "$q/re"
  mkdir "$q/ru" "$q/ru/raw"; : >"$q/ru/raw/x"; chmod 0300 "$q/ru/raw"
  d="is not readable"; [[ $EUID -ne 0 ]] || d="is not empty (give a new or empty DIR)"   # euid 0 reads a 0300 dir
  ro "$q/ru/raw $d" "$q/ru"; chmod 0700 "$q/ru/raw"
  ro "$q/ys/report.txt is a symlink (refused)" "$q/ys"
  ro "cannot write $q/yd/report.txt" "$q/yd"
  ro "$q/hl/report.txt has another hard link (refused)" "$q/hl"
  ro "cannot create $q/file/x/raw ($q/file is not a writable directory)" "$q/file/x"
  ref "--out (resolved): $x" --report --fn target --out "$q/nl/../x" "$a"
  printf 'go c24 l24\n' >"$q/in/report.txt"; p2="--out: $q/in/report.txt is an input file of this run ($q/in/report.txt): the run would overwrite it"
  ref "$p2" --report --fn target --out "$q/in" "$q/in/report.txt"
  ref "$p2" --fn target --out "$q/in" "$a" "$q/in/report.txt"
  # --node, and a DRIVER whose logical path names another file: <symlink>/../d.mjs
  mkdir "$ST_D/e=q" "$ST_D/real" "$ST_D/real/in"; ln -s real/in "$ST_D/ln"; : >"$ST_D/plain"
  cp "$ST_D/bin/node" "$ST_D/e=q/node"; cp "$ST_D/bin/node" "$ST_D/real/node"; drv real/d 'go c24 l24'; drv d 'go arr l24'
  nd() { ref "node binary $1" --report --fn target --node "$2" "$a"; }
  nd "not found: no-such-node" no-such-node
  nd "is not a file on PATH: cd -> cd" cd
  nd "is not executable: $ST_D/plain" "$ST_D/plain"
  ref "node binary: an = is not allowed in the resolved path: $ST_D/e=q/node" --report --fn target --node "$ST_D/e=q/node" "$a"
  cp "$ST_D/bin/node" "$ST_D/n${nl}l/nlnode"; EV=("PATH=$ST_D/n${nl}l:$PATH"); note="found on PATH in a dir with a newline"
  ref "--node (resolved): $x" --report --fn target --node nlnode "$a"
  nd "is not an executable file: $ST_D/ln/../node" "$ST_D/ln/../node"
  d="cannot resolve directory of $ST_D/ln/../d.mjs"
  ref "DRIVER: $d" --report --fn target "$ST_D/ln/../d.mjs"
  ref "DRIVER_BEFORE: $d" --fn target "$ST_D/ln/../d.mjs" "$a"
  ref "DRIVER_AFTER: $d" --fn target "$a" "$ST_D/ln/../d.mjs"
  # bash's cd takes the physical `..` when the logical dir does not exist, so a clean DRIVER can resolve into a dir with a newline
  mkdir "$ST_D/n${nl}l/sub"; cp "$ST_D/d.mjs" "$ST_D/n${nl}l/sub/d.mjs"; d="$q/nl/../sub/d.mjs"
  ref "DRIVER (resolved): $x" --report --fn target "$d"
  ref "DRIVER (resolved): $x" --fn target "$d" "$a"
  ref "DRIVER (resolved): $x" --fn target "$a" "$d"
  # after the version read: an unknown major or architecture ends there
  rp() { note=$2; refn "$1" "$3" --report --fn target --out "$q/new" "$a"; }
  EV=("IRD_P=v23.1.0 12.9.1.2-node.3 darwin-arm64"); rp 1 "node 23" "node major 23 is not known (22, 24, 26 and 27 are): $ST_D/bin/node is v23.1.0 darwin-arm64"
  EV=("IRD_P=v28.0.0-pre 15.1.1.2-node.3 darwin-arm64"); rp 1 "node 28" "node major 28 is not known (22, 24, 26 and 27 are): $ST_D/bin/node is v28.0.0-pre darwin-arm64"
  EV=("IRD_P=v22.23.5 12.4.254.21-node.33 linux-ppc64"); rp 1 "node 22 ppc64" "node 22 on architecture ppc64 is not known (arm64 and x64 are): $ST_D/bin/node is v22.23.5 linux-ppc64"
  EV=("IRD_P=v26.8.2 junk darwin-arm64"); rp 1 "-p prints junk" "cannot read node version / V8 version / platform-arch from $ST_D/bin/node"
  EV=(IRD_PRC=3); rp 1 "-p exits 3" "cannot probe $ST_D/bin/node"
  # after the --v8-options read: the allowlist, with this tool's own log and trace flags
  for d in --log-code --no-log-code --logfile=x --no-logfile-per-isolate --trace-turbo-graph --no-trace-turbo-graph --trace-turbo-filter=x --trace_turbo_filter=x \
    --disallow-developer-only-features=1 --inspect --nomaglev --max-inlined-bytecode-size; do
    refn 2 "--v8-flags must not set $d: only V8 tuning flags of this node binary are accepted (node's own options, and V8 flags that log, trace, print, profile, dump or take a file or path, are refused)" \
      --report --fn target --v8-flags "--maglev $d" "$a"
  done
  EV=(IRD_OPTS=opts_empty); rp 2 "--v8-options prints nothing" "$ST_D/bin/node --v8-options printed nothing"
  EV=(IRD_OPTS=opts_none); rp 2 "--v8-options with no flag" "$ST_D/bin/node --v8-options lists no V8 flag"
  EV=(IRD_ORC=4); rp 2 "--v8-options exits 4" "cannot run $ST_D/bin/node --v8-options"
  EV=(IRD_OPTS=tl_on); rp 3 "Turbolev default on" "Turbolev is on by default in this V8 (on off): the trace would not be TurboFan's"
  EV=(IRD_OPTS=tl_fut); rp 3 "Turbolev-future default on" "Turbolev is on by default in this V8 (off on): the trace would not be TurboFan's"
  EV=(IRD_OPTS=tl_q); rp 3 "Turbolev default unreadable" "cannot read the --turbolev default from $ST_D/bin/node --v8-options"
  if [[ -e "$q/new" ]]; then x=made; else x=absent; fi; check "no refusal after a node start made its --out dir" "$x" "absent"

  # ---- retention: every call above had its TMPDIR here
  (cd -- "$ST_D" && find tmp t%* -mindepth 1) >"$ST_D/t"; x=$(tr '\n' ' ' <"$ST_D/t")
  check "retention: the calls of this tool leave nothing in their TMPDIR" "$calls calls, left: $x" "169 calls, left: "

  check "the number of rows above (a skipped row is a failure)" "$((oks + fails))" "241"
  echo
  if [[ $fails -eq 0 ]]; then
    echo "self-test: $oks check(s) ok"
    FINAL=1; exit 0
  else
    echo "self-test: $fails check(s) FAILED ($oks ok)"
    FINAL=1; exit 1
  fi
}

# =============================================================================================
# CLI PARSING & VALIDATION (lib/args.sh need(); refuses duplicates, conflicts, empty values, NL / CR)
# =============================================================================================
OPTS="--fn --report --runs --node --v8-flags --out --self-test --help"
hint() { local o; for o in $OPTS; do if [[ "$o" == "$1"* || "$1" == "$o"* ]]; then printf ' (did you mean %s?)' "$o"; return 0; fi; done; }

REPORT=/dev/null
IRD_TMP=""
MODE="diff"
SEEN_REPORT=0; SEEN_FN=0
SEEN_RUNS=0; SEEN_NODE=0; SEEN_V8=0; SEEN_OUT=0
FN=""
RUNS=3
NODE_BIN="${NODE:-node}"
V8FLAGS=""
OUT=""
OUT_NAMES=""  # rep_refuse checks report.txt only; an inherited env OUT_NAMES never joins it
POS=()

while [[ $# -gt 0 ]]; do
  a="$1"; v=""
  if [[ "$a" == --*=* ]]; then
    v=${a#*=}; a=${a%%=*}
    case "$a" in
      --help|--self-test|--report|--) die "$a takes no =value" ;;
      --fn|--runs|--node|--v8-flags|--out) [[ -n "$v" ]] || die "$a must not be empty" ;;
    esac
  fi
  nl_refuse "option name" "$a"
  case "$a" in
    -h|--help) usage; DIED=1; exit 2 ;;
    --self-test) [[ $# -eq 1 && ${#POS[@]} -eq 0 && $SEEN_REPORT$SEEN_FN$SEEN_RUNS$SEEN_NODE$SEEN_V8$SEEN_OUT == 000000 ]] || die "--self-test takes no other argument"; self_test ;;
    --report) [[ $SEEN_REPORT -eq 0 ]] || die "--report given more than once"; SEEN_REPORT=1; shift ;;
    --fn) [[ $SEEN_FN -eq 0 ]] || die "--fn given more than once"; SEEN_FN=1; need "$@" || shift; [[ -n "$v" ]] || die "$a must not be empty"; FN="$v"; shift ;;
    --runs) [[ $SEEN_RUNS -eq 0 ]] || die "--runs given more than once"; SEEN_RUNS=1; need "$@" || shift; [[ -n "$v" ]] || die "$a must not be empty"; RUNS="$v"; shift ;;
    --node) [[ $SEEN_NODE -eq 0 ]] || die "--node given more than once"; SEEN_NODE=1; need "$@" || shift; [[ -n "$v" ]] || die "$a must not be empty"; NODE_BIN="$v"; shift ;;
    --v8-flags) [[ $SEEN_V8 -eq 0 ]] || die "--v8-flags given more than once"; SEEN_V8=1; need "$@" || shift; [[ -n "$v" ]] || die "$a must not be empty"; V8FLAGS="$v"; shift ;;
    --out) [[ $SEEN_OUT -eq 0 ]] || die "--out given more than once"; SEEN_OUT=1; need "$@" || shift; [[ -n "$v" ]] || die "$a must not be empty"; OUT="$v"; shift ;;
    --) shift; while [[ $# -gt 0 ]]; do POS+=("$1"); shift; done ;;
    -*) die "unknown option: $a$(hint "$a") (see --help)" ;;
    *) POS+=("$1"); shift ;;
  esac
done

if [[ $SEEN_REPORT -eq 1 ]]; then MODE="report"; fi

# newline / CR refusals on every option value and PWD BEFORE any spawn or write
nl_refuse "the cwd" "$PWD"
nl_refuse "--fn" "$FN"
nl_refuse "--runs" "$RUNS"
nl_refuse "--node" "$NODE_BIN"
nl_refuse "--v8-flags" "$V8FLAGS"
nl_refuse "DRIVER" ${POS[@]+"${POS[@]}"}
[[ -z "$OUT" ]] || nl_refuse "--out" "$OUT"

RUNS_ARG=$RUNS; RE_INT='^[0-9]{1,2}$'
[[ "$RUNS" =~ $RE_INT ]] && RUNS=$((10#$RUNS)) && [[ $RUNS -ge 2 && $RUNS -le 20 ]] || die "--runs must be 2..20, got '$RUNS_ARG'"

FN_RE='^[A-Za-z_$][A-Za-z0-9_$]*$'
[[ -n "$FN" ]] || die "--fn NAME is required"
[[ "$FN" =~ $FN_RE ]] || die "--fn takes one identifier (letters, digits, _ and \$; no digit first), got '$FN'"
TRACE_FLAGS=(--trace-turbo-graph "--trace-turbo-filter=$FN" --no-concurrent-recompilation --no-node-snapshot --log-code)

if [[ "$MODE" == "diff" ]]; then
  [[ ${#POS[@]} -eq 2 ]] || die "diff mode requires exactly 2 drivers (DRIVER_BEFORE DRIVER_AFTER), got ${#POS[@]}"
  [[ -f "${POS[0]}" && -r "${POS[0]}" ]] || die "DRIVER_BEFORE not readable: ${POS[0]}"
  [[ -f "${POS[1]}" && -r "${POS[1]}" ]] || die "DRIVER_AFTER not readable: ${POS[1]}"
else
  [[ ${#POS[@]} -eq 1 ]] || die "$MODE mode requires exactly 1 driver, got ${#POS[@]}"
  [[ -f "${POS[0]}" && -r "${POS[0]}" ]] || die "DRIVER not readable: ${POS[0]}"
fi

# Split --v8-flags with noglob (`set -f`) so wildcards never expand against cwd
V8_EXTRA=()
if [[ $SEEN_V8 -eq 1 ]]; then
  [[ -n "$V8FLAGS" ]] || die "--v8-flags must not be empty"
  set -f
  # shellcheck disable=SC2206
  V8_EXTRA=($V8FLAGS)
  set +f
  [[ ${#V8_EXTRA[@]} -gt 0 ]] || die "--v8-flags needs at least one flag, got only blanks"
  for f in "${V8_EXTRA[@]}"; do
    [[ "$f" == --[A-Za-z]* ]] || die "--v8-flags takes flags only (each starts with -- and a letter), got '$f'"
    g=${f//_/-}
    case "$g" in
      *stress-concurrent-inlining*|*concurrent-recompilation*|*concurrent-sparkplug*)
        die "--v8-flags must not set $f: conflicts with synchronous compilation (a concurrent compile could tear the trace)" ;;
      --disallow-developer-only-features)
        die "--v8-flags must not set $f: it turns off the V8 trace flags this tool reads (node 27 then prints 0 units)" ;;
      --require*|--import*|--loader*|--experimental-loader*|--env-file*|--experimental-config-file*|--experimental-default-config-file*|--eval*|--print*)
        die "--v8-flags must not set $f: node preload/eval/print flag is refused" ;;
      --turbolev|--turbolev=*|--turbolev-future|--turbolev-future=*)
        die "--v8-flags must not set $f: Turbolev replaces the TurboFan front end, so the trace would not be TurboFan's" ;;
      --interpreted-frames-native-stack|--interpreted-frames-native-stack=*)
        die "--v8-flags must not set $f: it logs code of mixed kinds under one tier marker, so the code records could not be counted" ;;
    esac
  done
fi

# --out validation BEFORE any spawn or write (trailing / and /. stripped first)
if [[ -n "$OUT" ]]; then
  while :; do case "$OUT" in ?*/) OUT=${OUT%/} ;; ?*/.) OUT=${OUT%/.} ;; *) break ;; esac; done
  [[ "$OUT" != -* ]] || OUT="./$OUT"
  [[ ! -L "$OUT" ]] || die "--out: $OUT is a symlink (refused)"
  [[ ! -e "$OUT" || -d "$OUT" ]] || die "--out: $OUT exists and is not a directory"
  [[ ! -e "$OUT/raw" || -d "$OUT/raw" ]] || die "--out: $OUT/raw exists and is not a directory"
  [[ ! -e "$OUT/raw" || ( -r "$OUT/raw" && -x "$OUT/raw" ) ]] || die "--out: $OUT/raw is not readable"
  [[ ! -L "$OUT/raw" ]] || die "--out: $OUT/raw is a symlink (refused)"
  [[ -z "$(ls -A "$OUT/raw" 2>/dev/null)" ]] || die "--out: $OUT/raw is not empty (give a new or empty DIR)"
  [[ ! -L "$OUT/report.txt" ]] || die "--out: $OUT/report.txt is a symlink (refused)"
  [[ ( -f "$OUT/report.txt" && -w "$OUT/report.txt" ) || ( ! -e "$OUT/report.txt" && ( ! -e "$OUT" || -w "$OUT" ) ) ]] || die "--out: cannot write $OUT/report.txt"
  if [[ -e "$OUT/report.txt" ]]; then
    RL=$(find "$OUT/report.txt" -links +1 2>/dev/null || true)
    [[ -z "$RL" ]] || die "--out: $OUT/report.txt has another hard link (refused)"
  fi
  OUT_UP="$OUT/raw/before"
  while [[ ! -e "$OUT_UP" && ! -L "$OUT_UP" && "$OUT_UP" != . ]]; do OUT_UP=$(dirname -- "$OUT_UP"); done
  [[ -d "$OUT_UP" && -w "$OUT_UP" && -x "$OUT_UP" ]] || die "--out: cannot create $OUT/raw ($OUT_UP is not a writable directory)"
  nl_dir "--out (resolved)" "$OUT"
  rep_refuse "${POS[@]}"
fi

# Resolve node binary ONCE to an absolute path
NODE_RES=$NODE_BIN
if [[ "$NODE_RES" != */* ]]; then
  NODE_RES=$(command -v -- "$NODE_RES" 2>/dev/null) || die "node binary not found: $NODE_BIN"
fi
[[ "$NODE_RES" == */* ]] || die "node binary is not a file on PATH: $NODE_BIN -> $NODE_RES"
[[ -f "$NODE_RES" && -x "$NODE_RES" ]] || die "node binary is not executable: $NODE_RES"
NODE_DIR=$(dirname -- "$NODE_RES"); [[ "$NODE_DIR" != - ]] || NODE_DIR=./-
NODE_DIR=$(cd -- "$NODE_DIR" 2>/dev/null && pwd) || die "node binary: cannot resolve directory of $NODE_RES"
NODE_C="${NODE_DIR%/}/$(basename -- "$NODE_RES")"
[[ "$NODE_C" -ef "$NODE_RES" ]] || die "node binary is not an executable file: $NODE_RES"
NODE_RES=$NODE_C
nl_refuse "--node (resolved)" "$NODE_RES"
[[ "$NODE_RES" != *=* ]] || die "node binary: an = is not allowed in the resolved path: $NODE_RES"

# Resolve each driver to its dir (logical, as given) and name, before the first spawn. The -ef check: a `..` behind a
# symlinked dir may name another file
if [[ "$MODE" == "diff" ]]; then
  DRV_B_DIR=$(dirname -- "${POS[0]}"); [[ "$DRV_B_DIR" != - ]] || DRV_B_DIR=./-
  DRV_B_DIR=$(cd -- "$DRV_B_DIR" 2>/dev/null && pwd) || die "DRIVER_BEFORE: cannot resolve directory of ${POS[0]}"; DRV_B_BASE=$(basename -- "${POS[0]}")
  DRV_A_DIR=$(dirname -- "${POS[1]}"); [[ "$DRV_A_DIR" != - ]] || DRV_A_DIR=./-
  DRV_A_DIR=$(cd -- "$DRV_A_DIR" 2>/dev/null && pwd) || die "DRIVER_AFTER: cannot resolve directory of ${POS[1]}"; DRV_A_BASE=$(basename -- "${POS[1]}")
  [[ "$DRV_B_DIR/$DRV_B_BASE" -ef "${POS[0]}" ]] || die "DRIVER_BEFORE: cannot resolve directory of ${POS[0]}"
  [[ "$DRV_A_DIR/$DRV_A_BASE" -ef "${POS[1]}" ]] || die "DRIVER_AFTER: cannot resolve directory of ${POS[1]}"
  nl_refuse "DRIVER (resolved)" "$DRV_B_DIR/$DRV_B_BASE" "$DRV_A_DIR/$DRV_A_BASE"
else
  DRV_DIR=$(dirname -- "${POS[0]}"); [[ "$DRV_DIR" != - ]] || DRV_DIR=./-
  DRV_DIR=$(cd -- "$DRV_DIR" 2>/dev/null && pwd) || die "DRIVER: cannot resolve directory of ${POS[0]}"; DRV_BASE=$(basename -- "${POS[0]}")
  [[ "$DRV_DIR/$DRV_BASE" -ef "${POS[0]}" ]] || die "DRIVER: cannot resolve directory of ${POS[0]}"
  nl_refuse "DRIVER (resolved)" "$DRV_DIR/$DRV_BASE"
fi

# --- Spawns start here ---
INFO=$("${PROBE_ENV[@]}" "$NODE_RES" -p 'process.version + " " + process.versions.v8 + " " + process.platform + "-" + process.arch' 2>/dev/null) || die "cannot probe $NODE_RES"
# provenance: node version, V8 version, platform-arch from the ONE -p probe; a miss dies without echoing the value
PROV_RE='^(v[0-9]+\.[0-9]+\.[0-9]+[-+.A-Za-z0-9]*) ([0-9]+\.[0-9]+\.[0-9]+\.[0-9]+[-+.A-Za-z0-9]*) ([a-z0-9]+-[a-z0-9_]+)$'
[[ "$INFO" =~ $PROV_RE ]] || die "cannot read node version / V8 version / platform-arch from $NODE_RES"
GOT_VER=${BASH_REMATCH[1]}; GOT_V8=${BASH_REMATCH[2]}; GOT_PA=${BASH_REMATCH[3]}

# This node's graph banner, before any other spawn: an unknown major or architecture ends here, with 0 driver runs
NODE_MAJOR=${GOT_VER#v}; NODE_MAJOR=${NODE_MAJOR%%.*}
graph_banner "$NODE_MAJOR" "${GOT_PA##*-}" || die "$WANT: $NODE_RES is $GOT_VER $GOT_PA"

# The shared runtime allowlist of --v8-flags (lib/v8flags.sh)
v8fl_check "$NODE_RES"

# Turbolev on by default (the exact names were refused above, before any spawn)
TL_RAW=$("${PROBE_ENV[@]}" "$NODE_RES" --v8-options 2>/dev/null) || die "cannot run $NODE_RES --v8-options"
TL_STATE=$(printf '%s\n' "$TL_RAW" | awk "$TURBOLEV_AWK")
case "$TL_STATE" in
  on\ *|*\ on) die "Turbolev is on by default in this V8 ($TL_STATE): the trace would not be TurboFan's" ;;
  \?*|*\ \?)   die "cannot read the --turbolev default from $NODE_RES --v8-options" ;;
esac

# Create --out dirs AND the private temp dir (the key multisets; without --out also the run files).
# The private dir goes on every exit path: this trap saves $?, turns set -e off FIRST (so neither a failing rm nor
# restoring a non-zero $? can cut the trap short), removes the dir, then runs the script's own EXIT trap with $? restored
eval "set -- $(trap -p EXIT)"; IRD_OLD=${3:-}
# shellcheck disable=SC2064
trap "ird_rc=\$?; set +e; if [[ -n \$IRD_TMP ]]; then rm -rf \"\$IRD_TMP\"; fi; (exit \$ird_rc); $IRD_OLD" EXIT
# an INT / TERM / HUP while mktemp runs is only NOTED, so the new dir is always named before a die can run; then the
# shared trap (lib/prologue.sh) is armed again and a noted signal dies here through it; the EXIT trap removes the dir
IRD_SIG=""; trap 'IRD_SIG=INT' INT; trap 'IRD_SIG=TERM' TERM; trap 'IRD_SIG=HUP' HUP
IRD_TMP=$(mktemp -d "${TMPDIR:-/tmp}/ir-diff.XXXXXX") || IRD_TMP=""
sig_arm; [[ -z $IRD_SIG ]] || _sig "$IRD_SIG"
[[ -n "$IRD_TMP" && -d "$IRD_TMP" ]] || die "cannot create a private temp dir (mktemp -d)"
IRD_ABS=$(cd -- "$IRD_TMP" && pwd) || die "cannot resolve the private temp dir $IRD_TMP"; IRD_TMP=$IRD_ABS
MSDIR="$IRD_TMP/ms"
mkdir "$MSDIR" || die "cannot create the private dirs in $IRD_TMP"
if [[ -n "$OUT" ]]; then
  if [[ "$MODE" == "diff" ]]; then
    mkdir -p -- "$OUT/raw/before" "$OUT/raw/after" || die "--out: cannot create $OUT/raw/{before,after}"
  else
    mkdir -p -- "$OUT/raw/one" || die "--out: cannot create $OUT/raw/one"
  fi
  OUT=$(cd -- "$OUT" && pwd)
  nl_refuse "--out (resolved)" "$OUT"
  REPORT="$OUT/report.txt"
  { : >"$REPORT"; } 2>/dev/null || die "--out: cannot write $REPORT"
  RUNROOT="$OUT/raw"
else
  if [[ "$MODE" == "diff" ]]; then mkdir "$IRD_TMP/before" "$IRD_TMP/after" || die "cannot create the private dirs in $IRD_TMP"
  else mkdir "$IRD_TMP/one" || die "cannot create the private dirs in $IRD_TMP"
  fi
  RUNROOT="$IRD_TMP"
fi

say "ir-diff  node $GOT_VER  v8 $GOT_V8  platform $GOT_PA  $NODE_RES  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)"
say "mode    $MODE  runs $RUNS  fn $FN  graph '$WANT'  v8 flags ${V8FLAGS:+$V8FLAGS }${TRACE_FLAGS[*]}"
if [[ -n "$OUT" ]]; then say "out     $OUT"; fi

# =============================================================================================
# EXECUTION & VERDICT
# =============================================================================================
if [[ "$MODE" == "diff" ]]; then
  say "before  ${DRV_B_DIR%/}/$DRV_B_BASE"
  say "after   ${DRV_A_DIR%/}/$DRV_A_BASE"
  say ""

  WHB=(); WHA=()
  for ((k = 1; k <= RUNS; k++)); do
    run_side before "$DRV_B_DIR" "$DRV_B_BASE" "$k"; WHB+=("$RUN_WHY")
    run_side after  "$DRV_A_DIR" "$DRV_A_BASE" "$k"; WHA+=("$RUN_WHY")
  done

  side_check before "${WHB[@]}"; WB=$JWHY
  side_check after  "${WHA[@]}"; WA=$JWHY
  if [[ -n "$WB" || -n "$WA" ]]; then
    VERDICT=NO-VERDICT
    [[ -z "$WB" ]] || say "  $FN: NO-VERDICT -- before: $WB"
    [[ -z "$WA" ]] || say "  $FN: NO-VERDICT -- after: $WA"
  elif cmp -s "$MSDIR/before.1.ms" "$MSDIR/after.1.ms"; then
    VERDICT=SAME
    NB=$(ops_of "$MSDIR/before.1.ms")
    say "  $FN: SAME -- identical key multiset, $NB"
  else
    PL=$(awk "$MSDIFF_AWK" "$MSDIR/before.1.ms" "$MSDIR/after.1.ms" | sort -k3)
    [[ -n "$PL" ]] || die "cannot read the difference of the two key multisets"
    VERDICT=DIFF
    NB=$(ops_of "$MSDIR/before.1.ms"); NA=$(ops_of "$MSDIR/after.1.ms")
    say "  $FN: DIFF -- the key multiset differs (before: $NB, after: $NA)"
    say "$PL"
  fi
  say ""
  say "VERDICT $VERDICT"
  FINAL=1
  case "$VERDICT" in SAME) exit 0 ;; DIFF) exit 1 ;; *) exit 2 ;; esac
else
  say "driver  ${DRV_DIR%/}/$DRV_BASE"
  say ""

  WHO=()
  for ((k = 1; k <= RUNS; k++)); do run_side one "$DRV_DIR" "$DRV_BASE" "$k"; WHO+=("$RUN_WHY"); done

  side_check one "${WHO[@]}"
  if [[ -n "$JWHY" ]]; then
    VERDICT=NO-VERDICT
    say "  $FN: NO-VERDICT -- $JWHY"
  else
    VERDICT=OK
    PL=$(sort -k3 "$MSDIR/one.1.ms" | awk '{ n = $1; sub(/^ *[0-9]+ \*\t/, ""); printf "  count=%d  %s\n", n, $0 }')
    NB=$(ops_of "$MSDIR/one.1.ms")
    say "  $FN: OK -- $NB"
    [[ -z "$PL" ]] || say "$PL"
  fi
  say ""
  say "VERDICT $VERDICT"
  FINAL=1
  case "$VERDICT" in OK) exit 0 ;; *) exit 2 ;; esac
fi
