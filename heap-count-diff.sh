#!/usr/bin/env bash
# heap-count-diff.sh -- live OBJECT COUNTS per constructor name at driver exit, DRIVER_BEFORE vs DRIVER_AFTER, on one
# node binary: what each driver still holds when it ends. Counts, never bytes.
#
#   heap-count-diff.sh [opts] --ctor LIST DRIVER_BEFORE DRIVER_AFTER     SAME / DIFF
#   heap-count-diff.sh --self-test                                       the tool's own checks
#   heap-count-diff.sh -h | --help                                       this text
#
# Options
#   --ctor LIST        required: constructor names, comma separated (Foo or Foo,Bar). Each name is an ASCII identifier
#                      ([A-Za-z_$][A-Za-z0-9_$]*); an empty name (a leading, trailing or double comma) and a name given
#                      twice are refused.
#   --runs N           node runs per side, 2..20 (default 2). Run 1 vs runs 2..N is the null control.
#   --node BIN         node binary (default: $NODE, else node). Resolved ONCE, from the caller's directory, to an
#                      absolute path: a bare name through PATH (`command -v`; a function, alias or builtin is refused);
#                      a name with a slash is a path, never looked up on PATH. It must be an executable file whose
#                      resolved path holds no newline, CR or = (env would read it as a NAME=value operand), else exit 2
#                      before any spawn. The --version probe and every run use that one file, and the head names it.
#   --v8-flags STR     extra V8 flags for every run, split on blanks (flags only, each `--` and a letter). Refused before
#                      any spawn, with `_` read as `-`: any *concurrent-recompilation* flag (the script sets
#                      --no-concurrent-recompilation itself), any *stress-concurrent-inlining* flag (it implies
#                      --concurrent-recompilation in V8), every --require* / --import* / --loader* /
#                      --experimental-loader* flag (a module of yours would be part of the measured process), every
#                      --env-file* / --experimental-config-file* / --experimental-default-config-file* flag (it loads
#                      environment variables or node options from a file) and every --eval* / --print* flag (node would
#                      run that code instead of the driver). Accepted: V8 flags this node lists in --v8-options -- bool
#                      as --flag or --no-flag (never --noflag), numeric as --flag=N -- except log / trace / print / prof
#                      / perf / dump / snapshot / file flags. Refused, exit 2 at the latest after one --v8-options read
#                      and before any measured run: every node option (--run, --test, --watch, --check, --inspect,
#                      --cpu-prof, --snapshot-blob, ...), every string-valued V8 flag, and the tool's own flags above.
#   --out DIR          keep DIR/report.txt and, per side and run, DIR/raw/<side>/run.<k>.out (stdout), run.<k>.err
#                      (stderr), run.<k>.fd3 (the counts) and run.<k>.heapsnapshot; <side> = before / after. DIR/raw must
#                      be absent, or an empty, readable (and searchable) directory that is not a symlink;
#                      DIR/report.txt must not be a DRIVER, a symlink or a file with another hard link, and must be
#                      writable. Without --out every one of these files lives in a private temp dir under $TMPDIR (else
#                      /tmp), never in the driver's directory, and each snapshot is deleted as soon as it is counted.
#                      The EXIT trap removes the temp dir on every exit (also on a refusal, an error, SIGINT, SIGTERM or
#                      SIGHUP); SIGKILL, or a signal inside $(mktemp -d) before the script has the dir's name, can leave
#                      one heap-count-diff.XXXXXX behind. SIGINT / SIGTERM / SIGHUP during a driver run SIGKILLs that
#                      run at once, then "heap-count-diff: interrupted (SIG<NAME>)" + VERDICT NO-VERDICT, exit 2 (with --out
#                      that run's partial snapshot can stay as DIR/raw/<side>/snap.heapsnapshot).
#   --self-test        the tool's own checks; takes no other argument. Exit 0 when every check is ok, else 1
#   -h, --help         this text (exit 2)
#   Each value option is given at most once and never empty; no value and no option name takes a newline or a CR.
#   --self-test / --help take no =value. An unknown option exits 2 with a did-you-mean hint.
#
# DRIVER: two existing readable files, each run as
#   `node [v8 flags] --no-concurrent-recompilation --require <tmp>/heapcount.cjs ./<driver file name> 3><run.<k>.fd3>`
#   with cwd = its directory (`./` keeps a file name starting with `-` a path) and NODE_OPTIONS, NODE_V8_COVERAGE,
#   NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped (unset at start, for every spawn). The preload takes its input
#   from HC_CTORS, HC_DIR and HC_KEEP in the run's environment and deletes the three before the driver loads: neither
#   the driver nor a process it starts sees them. Runs alternate before / after, k = 1..N. A run reads the caller's
#   stdin.
# Count: heapcount.cjs (the tool's own preload) registers its 'exit' listener before any driver listener. At exit it
#   writes one heap snapshot with v8.writeHeapSnapshot (which collects garbage first), reads it back in 1 MiB chunks,
#   never whole, and counts every node of type `object` under its name: the constructor name V8 recorded. It then
#   writes to fd 3 one line `N <ctor> <count>` per --ctor name in order (0 when absent), `B <snapshot bytes>` and
#   `R ok`. On any error it writes nothing there, and the reason goes to the run's stderr. It does nothing in a Worker
#   and nothing in a child process that inherits it (child_process.fork, or a spawn that passes process.execArgv on):
#   the input is no longer in the environment there.
# Driver contract: keep what you want counted reachable until the process ends (e.g. `globalThis.keep = list`): objects
#   are counted at exit, not when they are made. End with exit code 0. fd 3 is the tool's: a driver that writes to it or
#   closes it reads NO-VERDICT. Drivers are trusted code: one that patches fs can still forge the count.
#   So can one that removes the preload's 'exit' listener and writes a complete report to fd 3 itself.
# Counts go by NAME: two classes with one name are one count; a plain object is `Object`; an instance of a subclass
#   counts under the subclass's name only. Prototype objects are counted too: V8 records the prototype object of a
#   class that extends Foo as a Foo (+1 per live direct subclass, also with util.inherits). Node's own objects are
#   counted too: an empty driver already holds Map, EventEmitter and other objects, so a class of yours with such a name
#   is counted with them. So <ctor> can read 1 or more with no instance of yours alive: the "0 and 0" reason below does
#   not catch that, and one more subclass reads DIFF. Only nodes V8 types `object` count: functions and regular
#   expressions are other node types, so --ctor Function or RegExp never counts them.
# NO-VERDICT reasons (per constructor and side; runs k = 1..N in order, in each run the first that applies):
#   driver exited <rc> in run <k>
#   no 'R ok' on fd 3 in run <k> (the snapshot failed: see run.<k>.err)
#   fd 3 is not the preload's output in run <k>              (anything but exactly the lines above, in that order)
#   null control: run <k> counts <n>, run 1 <m>
#   and, per constructor: no object of <ctor> on either side: no such constructor, or none alive at exit   (0 and 0)
# Report: a head (node, drivers with sha256/8, mode, flags), one line per side "  snapshot bytes (REPORTED, not judged)
#   <side> <b1>,<b2>,.." (`-` for a run with no readable fd 3), per constructor "  <ctor>: before <n> | after <m> live
#   object(s) at exit (every run equal to run 1)", then "  <ctor>: SAME", or "  <ctor>: DIFF" and "    before=<n>
#   after=<m>  <ctor>", or "  <ctor>: NO-VERDICT -- <reason>"; a blank line and "VERDICT <v>" (any NO-VERDICT, else any
#   DIFF, else SAME). Exit 0 SAME, 1 DIFF, 2 NO-VERDICT. Every refused argument exits 2 before any node is spawned and
#   before anything is written, except a --v8-flags flag outside the allowlist (after the --version and --v8-options
#   spawns, still before anything is written).
# Cost, nominal (r-hcd, node 26.8.2):
#   ~70 ms fixed per run; ~1.1 us (write) + ~0.35 us (count) and ~1.4 KiB peak RSS per live heap node;
#   2 x RUNS driver runs (4 by default) plus one --version and one --v8-options read; no memory guard;
#   with --out every run's snapshot is kept
#
# Not detected (known limits):
#   objects freed before exit (this is what is held at exit, not what was allocated: allocation-diff's job); two
#   constructors with one name (they are counted together); objects held only by a Worker or by a child process (only
#   the main thread of the driver process is counted); growth over iterations (one point at exit, not a slope);
#   --trace-gc-object-stats is not used: its output names no constructor and it needs --expose-gc; v8.queryObjects is
#   not used: it needs the class object, which a name on the command line does not give, and it counts instances of
#   subclasses too
#
# Tier: the script logic is DETERMINISTIC; a verdict on a user driver is STATISTICAL (what is alive at exit can follow
#   timers, I/O and GC timing), and REPORTED only (this repo has no statistical host). Equal counts are not equal heaps.
# Any unexpected failure (a command that fails outside the checks above) exits 2 NO-VERDICT, never 1.

unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS   # Q-ENV: no node spawn sees one
unset CDPATH   # before the prologue: SELF, every cd and every "cd X && pwd" join resolve X itself, never a CDPATH entry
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
trap 'rc=$?; if [[ -z $FINAL ]]; then set +e; [[ -n $DIED ]] || printf "heap-count-diff: unexpected error (exit %s)\nVERDICT NO-VERDICT\n" "$rc" >&2; exit 2; fi' EXIT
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
  DIED=1; printf 'heap-count-diff: interrupted (SIG%s)\nVERDICT NO-VERDICT\n' "$1" >&2; exit 2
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
  printf 'heap-count-diff: %s\nVERDICT NO-VERDICT\n' "$*" >&2
  if [[ $BASH_SUBSHELL -eq 0 && -s "${REPORT:-/dev/null}" ]]; then { printf 'heap-count-diff: %s\nVERDICT NO-VERDICT\n' "$*" >>"$REPORT"; } 2>/dev/null || true; fi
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

N_RE='^(0|[1-9][0-9]{0,9})$'        # an fd-3 `N` count: a canonical decimal (no sign, no leading zero)
B_RE='^B ([1-9][0-9]{0,15})$'       # the fd-3 `B` line: the snapshot size, never 0

# heapcount.cjs, the preload: written once per invocation into the private temp dir. A heredoc, never $( ): no
# trailing-newline loss. The text between the two @@hc-count markers is one self-contained function declaration (the
# test seam: cut out, it runs under `node -e` on a saved snapshot, at any chunk size).
hc_cjs() {
cat <<'HC_CJS'
'use strict';
// heap-count-diff.sh preload: at the driver's exit, one heap snapshot -> live object counts per constructor name.
// Main thread only (a Worker inherits --require, and its 'exit' would write a second snapshot and a second report);
// the driver's own process only: the input is read here, at load, and taken out of the environment before the driver
// loads, so a child that inherits --require (child_process.fork, or a spawn that passes process.execArgv on) finds no
// HC_DIR and does nothing. Else it would write its snapshot to this run's path, and its report to a fork's channel (fd 3).
if (!require("worker_threads").isMainThread) return;
const dir = process.env.HC_DIR, want = (process.env.HC_CTORS || "").split(","), keep = process.env.HC_KEEP === "1";
if (dir === undefined) return;
delete process.env.HC_DIR; delete process.env.HC_CTORS; delete process.env.HC_KEEP;
const fs = require("fs");
const writeHeapSnapshot = require("v8").writeHeapSnapshot;   // captured at load: a driver that reassigns it feeds nothing
/* @@hc-count-begin */
function streamCount(fs, file, chunk) {
  /* count heap-snapshot nodes of type "object" per name without ever holding the file as one string.
     One forward pass: header (meta) -> "nodes":[ ints ] -> skip other top-level values -> "strings":[ tokens ].
     Memory: a Map of name INDEX -> count, then name -> count. A truncated file, a node count different from the
     header, an unresolved name index, or a letter or sign in nodes throws (the caller prints no R ok: fail closed).
     Not a JSON validator: separators and leading zeros in nodes, the values it skips (edges and so on), escapes in
     names it does not count, and bytes after the closing } are not checked. */
  const fd = fs.openSync(file, "r");
  const buf = Buffer.allocUnsafe(chunk);
  let len = 0, pos = 0, eof = false;
  function fill() { if (eof) return false; len = fs.readSync(fd, buf, 0, chunk, null); pos = 0; if (len === 0) { eof = true; return false; } return true; }
  function next() { if (pos >= len && !fill()) throw new Error("truncated snapshot"); return buf[pos++]; }
  function peekWs() { for (;;) { if (pos >= len && !fill()) throw new Error("truncated snapshot"); const c = buf[pos]; if (c === 32 || c === 10 || c === 13 || c === 9) { pos++; continue; } return c; } }
  try {
    /* header: bytes up to the first "nodes":[ (capped at 4 MiB) */
    const KEY = Buffer.from("\"nodes\":[", "latin1"); const hb = []; let hlen = 0, m = 0;
    for (;;) {
      const c = next(); hb.push(c); hlen++; if (hlen > 4194304) throw new Error("header over 4 MiB");
      if (c === KEY[m]) { m++; if (m === KEY.length) break; } else { m = (c === KEY[0]) ? 1 : 0; }
    }
    let htxt = Buffer.from(hb.slice(0, hb.length - KEY.length)).toString("utf8").replace(/,\s*$/, "") + "}";
    const head = JSON.parse(htxt);
    const hk = Object.keys(head); if (hk.length !== 1 || hk[0] !== "snapshot") throw new Error("header keys " + hk.join(","));
    const meta = head.snapshot.meta, nf = meta.node_fields, nl = nf.length, ti = nf.indexOf("type"), ni = nf.indexOf("name");
    if (ti < 0 || ni < 0 || !(nl > 1)) throw new Error("node_fields lack type / name");
    const objT = meta.node_types[0].indexOf("object"); if (objT < 0) throw new Error("no object node type");
    const wantNodes = head.snapshot.node_count;
    /* nodes: non-negative integers */
    const byIdx = new Map(); let f = 0, v = 0, inNum = false, tval = -1, nval = -1, tuples = 0;
    for (;;) {
      const c = next();
      if (c >= 48 && c <= 57) { v = v * 10 + (c - 48); inNum = true; continue; }
      if (inNum) {
        if (f === ti) tval = v; else if (f === ni) nval = v;
        f++; if (f === nl) { f = 0; tuples++; if (tval === objT) byIdx.set(nval, (byIdx.get(nval) || 0) + 1); }
        v = 0; inNum = false;
      }
      if (c === 44 || c === 32 || c === 10 || c === 13 || c === 9) continue;
      if (c === 93) break;
      throw new Error("unexpected byte " + c + " in nodes");
    }
    if (f !== 0) throw new Error("nodes array ends mid-tuple");
    if (tuples !== wantNodes) throw new Error("node count " + tuples + " != header " + wantNodes);
    /* top-level keys after nodes; skip every value but strings (numbers / arrays only, no quote inside) */
    const order = ["nodes"];
    for (;;) {
      let c = peekWs(); if (c !== 44) throw new Error("expected , after a top-level value, got " + c); pos++;
      c = peekWs(); if (c !== 34) throw new Error("expected a key"); pos++;
      const kb = []; for (;;) { const d = next(); if (d === 34) break; if (d === 92) throw new Error("escape in a key"); kb.push(d); }
      const key = Buffer.from(kb).toString("latin1"); order.push(key);
      c = peekWs(); if (c !== 58) throw new Error("expected :"); pos++;
      c = peekWs();
      if (key === "strings") { if (c !== 91) throw new Error("strings is not an array"); pos++; break; }
      let depth = 0;
      for (;;) {
        const d = next();
        if (d === 91 || d === 123) depth++;
        else if (d === 93 || d === 125) { depth--; if (depth === 0) break; if (depth < 0) throw new Error("unbalanced"); }
        else if (d === 34) throw new Error("a quote inside skipped value " + key);
        if (depth === 0 && (d === 44)) throw new Error("scalar top-level value " + key);
      }
    }
    /* strings: JSON string tokens; keep only indices seen in byIdx */
    const byName = new Map(); let si = 0, resolved = 0;
    for (;;) {
      let c = peekWs();
      if (c === 93) { pos++; break; }
      if (si > 0) { if (c !== 44) throw new Error("expected , in strings"); pos++; c = peekWs(); }
      if (c !== 34) throw new Error("expected a string token"); pos++;
      const keep = byIdx.has(si); const parts = []; let start = pos, esc = false, hasEsc = false;
      for (;;) {
        if (pos >= len) { if (keep && pos > start) parts.push(Buffer.from(buf.subarray(start, pos))); if (!fill()) throw new Error("truncated snapshot"); start = 0; }
        const d = buf[pos++];
        if (esc) { esc = false; continue; }
        if (d === 92) { esc = true; hasEsc = true; continue; }
        if (d === 34) { if (keep && pos - 1 > start) parts.push(Buffer.from(buf.subarray(start, pos - 1))); break; }
      }
      if (keep) {
        let s = Buffer.concat(parts).toString("utf8"); if (hasEsc) s = JSON.parse("\"" + s + "\"");
        byName.set(s, (byName.get(s) || 0) + byIdx.get(si)); resolved++;
      }
      si++;
    }
    if (resolved !== byIdx.size) throw new Error("unresolved name index (" + resolved + " of " + byIdx.size + ")");
    if (peekWs() !== 125) throw new Error("expected } after strings");
    return { byName: byName, order: order, nodes: tuples, strings: si };
  } finally { fs.closeSync(fd); }
}
/* @@hc-count-end */
process.on("exit", () => {
  try {
    const file = writeHeapSnapshot(dir + "/snap.heapsnapshot");
    const fd = fs.openSync(file, "r");
    const bytes = fs.fstatSync(fd).size;
    fs.closeSync(fd);
    const r = streamCount(fs, file, 1048576);
    if (!keep) fs.unlinkSync(file);
    let s = "";
    for (const w of want) s += "N " + w + " " + (r.byName.get(w) || 0) + "\n";
    fs.writeSync(3, s + "B " + bytes + "\nR ok\n");
  } catch (e) { fs.writeSync(2, "heapcount: " + (e && e.stack || e) + "\n"); }
});
HC_CJS
}

# read_fd3 FILE SLOT: one run's fd-3 file -> F3WHY ("" = exactly the preload's output: one `N <ctor> <n>` per TARGETS name
# in order, `B <bytes>`, `R ok`, a final newline, nothing else; nook = no `R ok` line; bad = anything else), BYTES[SLOT]
# (- unless "") and CNT[SLOT * NC + c]. Pure bash on the names (`$` is legal in one, so no name ever enters a regex). The
# size is capped before the read, and the read text is as long as the file (bash drops a NUL byte from $( )).
read_fd3() {
  local sz c rest l n=0
  F3WHY=nook; BYTES[$2]=-
  grep -q -x 'R ok' "$1" 2>/dev/null || return 0
  F3WHY=bad
  sz=$(wc -c <"$1" | tr -d ' ')
  [[ "$sz" =~ $N_RE && $sz -le $((${#CTORS} + NC * 16 + 64)) ]] || return 0
  { c=$(cat -- "$1"; printf x); } 2>/dev/null; c=${c%x}
  [[ ${#c} -eq $sz ]] || return 0
  rest=$c
  for ((n = 0; n < NC; n++)); do
    [[ "$rest" == *$'\n'* ]] || return 0
    l=${rest%%$'\n'*}; rest=${rest#*$'\n'}
    [[ "$l" == "N ${TARGETS[$n]} "* ]] || return 0
    l=${l#"N ${TARGETS[$n]} "}
    [[ "$l" =~ $N_RE ]] || return 0
    CNT[$(($2 * NC + n))]=$l
  done
  [[ "$rest" == *$'\n'* ]] || return 0
  l=${rest%%$'\n'*}; rest=${rest#*$'\n'}
  [[ "$l" =~ $B_RE && "$rest" == $'R ok\n' ]] || return 0
  BYTES[$2]=${BASH_REMATCH[1]}; F3WHY=""
}

# --- --self-test only: the st_* helpers below are called by self_test() alone and use its locals (d, fk, mk, dr, rc, o) ---
st_check() { if [[ "$2" == "$3" ]]; then oks=$((oks + 1)); echo "ok $1"; else fails=$((fails + 1)); echo "FAIL $1: $2"; echo "  want: $3"; fi; }
st_run() { # [VAR=value ...] -- args...: one run of this script from $d/cwd -> rc, $d/o (stdout), $d/e (stderr), the shims' logs.
  # The mktemp shim is first on PATH (as ../mk: a : in TMPDIR cannot split it; no BASH_ENV, it could put another dir first; ST4 counts
  # one call of it); the fake node runs only when a row names it (--node or NODE=). The caller's fd 3 and stdin,
  # $NODE and TMPDIR never reach it. HCD_ST_CHILD stops a --self-test inside a row (see self_test)
  local -a e=()
  while [[ "$1" != -- ]]; do e+=("$1"); shift; done; shift
  rm -f "$fk"/n.*; : >"$fk/log"; : >"$fk/env"; : >"$d/mk.log"
  (cd "$d/cwd" && exec env -u NODE -u BASH_ENV HCD_ST_CHILD=1 PATH="../mk:$PATH" TMPDIR="$d/tmp" ${e[@]+"${e[@]}"} "$BASH" "$SELF" "$@") \
    >"$d/o" 2>"$d/e" 3>&- </dev/null && rc=0 || rc=$?
}
st_body() { # [all]: "rc|<stdout after the head's blank line, joined with #>", the two REPORTED size lines only with `all`;
  # a run that printed no VERDICT on stdout adds its stderr
  printf '%s|' "$rc"
  awk -v all="${1:-}" 'p && (all != "" || $0 !~ /^  snapshot bytes [(]REPORTED, not judged[)]  /) { printf "%s%s", (n++ ? "#" : ""), $0 }
    $0 == "" { p = 1 }' "$d/o"
  grep -q '^VERDICT ' "$d/o" || printf 'stderr: %s' "$(tr '\n' '#' <"$d/e")"
}
st_lines() { wc -l <"$1" | tr -d ' '; }
st_drv() { # NAME FMT...: a fake-node driver dir; FMT k = what its run k writes to fd 3 (printf %b escapes); the last one repeats
  local n=$1 k=0 f
  shift; mkdir -p "$dr/$n"; echo "// $n" >"$dr/$n/driver.js"
  for f in "$@"; do k=$((k + 1)); printf '%b' "$f" >"$dr/$n/fd3.$k"; printf '%b' "$f" >"$dr/$n/fd3"; done
}
st_tree() { (cd "$d" && find rf cwd tmp -exec ls -ldn {} + && find rf cwd tmp -type f -exec cksum {} +) 2>&1; }
st_ref() { # NAME REASON args...: one refusal before any spawn: exit 2, stderr = exactly "heap-count-diff: REASON.." and the
  # VERDICT line, nothing on stdout, 0 node spawns, 0 mktemp, no file made or changed. o keeps the first case that is not
  local name=$1 why=$2 e1 e2
  shift 2; cases=$((cases + 1)); st_run NODE="$fk/node" -- "$@"
  e1=$(sed -n 1p "$d/e"); e2=$(sed -n 2p "$d/e")
  if [[ $rc -ne 2 || "$(st_lines "$d/e")" != 2 || "$e1" != "heap-count-diff: $why"* || "$e2" != "VERDICT NO-VERDICT" || -s "$d/o" \
    || -s "$fk/log" || -s "$d/mk.log" || "$(st_tree)" != "$tree0" ]]; then
    [[ -n "$o" ]] || o="case '$name': rc $rc, node spawns $(st_lines "$fk/log"), mktemp $(st_lines "$d/mk.log"), files $([[ "$(st_tree)" == "$tree0" ]] && echo unchanged || echo CHANGED), stdout lines $(st_lines "$d/o"), stderr lines $(st_lines "$d/e"): $(tr '\n' '#' <"$d/e")"
  fi
}

self_test() {
  local d old o x f fk mk dr rc=0 fails=0 oks=0 cases=0 tree0 TB0 NB P3 NL=$'\n' REPORT=/dev/null
  # a row below runs `--self-test` with a second argument: if that refusal is ever lost, the child stops here, not in a loop
  if [[ -n "${HCD_ST_CHILD:-}" ]]; then echo "FAIL self-test: started inside a self-test (HCD_ST_CHILD is set)"; echo; echo "self-test: 1 check(s) FAILED"; return 1; fi
  TB0=${TMPDIR:-/tmp}; [[ "$TB0" == /* ]] || TB0="$PWD/$TB0"
  d=$(mktemp -d "$TB0/heap-count-diff-st.XXXXXX") && d=$(cd "$d" && pwd) || { echo "FAIL self-test: mktemp -d"; echo; echo "self-test: 1 check(s) FAILED"; return 1; }
  # the temp dir goes on every exit path (also SIGINT / SIGTERM / SIGHUP): this trap saves $?, turns set -e off FIRST, removes
  # the dir, then runs the script's own EXIT trap with $? restored
  ST_D=$d
  eval "set -- $(trap -p EXIT)"; old=${3:-}
  # shellcheck disable=SC2064
  trap "st_rc=\$?; set +e; rm -rf \"\$ST_D\"; (exit \$st_rc); $old" EXIT
  trap 'FINAL=1; exit 1' PIPE   # a reader that closes stdout early (| head): bash 5 runs no EXIT trap on an untrapped SIGPIPE
  # the node of the real-node rows: what the tool itself would take ($NODE, else node on PATH); no node -> those rows FAIL
  NB=$NODE_BIN; case "$NB" in /*) ;; */*) NB="$PWD/$NB" ;; esac
  fk="$d/fk"; mk="$d/mk"; dr="$d/dr"; mkdir -p "$fk" "$mk" "$dr" "$d/cwd" "$d/tmp" "$d/rf"

  # fake node: logs its argv (log) and what it sees of the environment (env); answers --version and --v8-options; a run
  # writes the driver dir's fd3.<k> (else fd3) to fd 3, a one-line "snapshot" to HC_DIR (kept only under HC_KEEP=1) and
  # exits with rc.<k> (else rc, else 0). k = its run number on that side
  { printf '#!%s\nfk=%q\n' "$BASH" "$fk"; cat <<'FAKE_NODE'
printf '%s\n' "$*" >>"$fk/log"
l="${NODE_OPTIONS+ NODE_OPTIONS}${NODE_V8_COVERAGE+ NODE_V8_COVERAGE}${NODE_COMPILE_CACHE+ NODE_COMPILE_CACHE}${NODE_REDIRECT_WARNINGS+ NODE_REDIRECT_WARNINGS}"
case "$1" in
  --version) echo "version:$l" >>"$fk/env"; echo v26.8.2; exit 0 ;;
  --v8-options) echo "v8-options:$l" >>"$fk/env"
    printf '%s\n' '  --expose-gc (expose gc extension)' '        type: bool  default: --no-expose-gc' \
      '  --lazy-feedback-allocation (Allocate feedback vectors lazily)' '        type: bool  default: --lazy-feedback-allocation' \
      '  --max-inlined-bytecode-size (maximum size of bytecode for a single inlining)' '        type: int  default: --max-inlined-bytecode-size=460' \
      '  --log-all (Log all events to the log file.)' '        type: bool  default: --no-log-all' \
      '  --opt (alias for --turbofan)' '        type: bool  default: --opt' \
      '  --turbo-filter (optimization filter for TurboFan compiler)' '        type: string  default: --turbo-filter="*"' \
      '  --trace-osr (trace on-stack replacement)' '        type: bool  default: --no-trace-osr'
    exit 0 ;;
esac
echo "run:$l HC_CTORS=${HC_CTORS-unset} HC_DIR=${HC_DIR-unset} HC_KEEP=${HC_KEEP-unset}" >>"$fk/env"
c="$fk/n.${HC_DIR##*/}"; k=$(( $(cat "$c" 2>/dev/null || echo 0) + 1 )); echo "$k" >"$c"
echo "snapshot of ${PWD##*/} run $k" >"$HC_DIR/snap.heapsnapshot"
[ "$HC_KEEP" = 1 ] || rm -f "$HC_DIR/snap.heapsnapshot"
if [ -f "./fd3.$k" ]; then cat "./fd3.$k" >&3; elif [ -f ./fd3 ]; then cat ./fd3 >&3; fi
if [ -f "./rc.$k" ]; then exit "$(cat "./rc.$k")"; fi
if [ -f ./rc ]; then exit "$(cat ./rc)"; fi
exit 0
FAKE_NODE
  } >"$fk/node"
  { printf '#!%s\nMKB=%q\nLOG=%q\n' "$BASH" "$(command -v mktemp)" "$d/mk.log"; cat <<'FAKE_MKTEMP'
printf '%s\n' "$*" >>"$LOG"
exec "$MKB" "$@"
FAKE_MKTEMP
  } >"$mk/mktemp"
  chmod +x "$fk/node" "$mk/mktemp"
  local -a FN RAWF; FN=(--node "$fk/node")
  local L="live object(s) at exit (every run equal to run 1)"
  P3='N Foo 3\nB 100\nR ok\n'
  st_drv b3 "$P3"; st_drv a3 "$P3"; st_drv a5 'N Foo 5\nB 100\nR ok\n'

  # --- offline: the preload's text, -h, refusals ---
  hc_cjs >"$d/hc.cjs"
  st_check "ST1 the preload is the reviewed text (sha256, bytes)" \
    "$(if command -v sha256sum >/dev/null 2>&1; then sha256sum <"$d/hc.cjs"; else shasum -a 256 <"$d/hc.cjs"; fi | cut -c1-64) $(wc -c <"$d/hc.cjs" | tr -d ' ')" \
    "3590a8d3b12dde47f2f2dfe17f7522ec222bbfb190fe0af60c0701f0d0805216 7297"

  st_run NODE="$fk/node" -- -h; x=""
  for f in '~70 ms' '--trace-gc-object-stats' 'v8.queryObjects'; do grep -q -F -e "$f" "$d/o" || x="$x, no '$f'"; done
  [[ "$(sed -n 1p "$d/o")" == "heap-count-diff.sh -- "* ]] || x="$x, line 1: $(sed -n 1p "$d/o")"
  st_check "ST2 -h: exit 2, 0 node spawns, line 1 names the tool, the cost and the two mechanisms not used are in it" \
    "$rc, spawns $(st_lines "$fk/log")$x" "2, spawns 0"

  echo '// b' >"$d/rf/b.js"; echo '// a' >"$d/rf/a.js"; printf '%b' "$P3" >"$d/rf/fd3"; echo x >"$d/rf/x"
  mkdir -p "$d/rf/o1/raw" "$d/rf/o2" "$d/rf/o3" "$d/rf/o4" "$d/rf/o5"
  echo x >"$d/rf/o1/raw/x"; ln -s "$d/rf/o4" "$d/rf/o2/raw"; printf '%b' "$P3" >"$d/rf/o3/fd3"; echo '// r' >"$d/rf/o3/report.txt"
  ln -s "$d/rf/x" "$d/rf/o4/report.txt"; echo y >"$d/rf/o5/report.txt"; ln "$d/rf/o5/report.txt" "$d/rf/o5/twin"
  local -a D2; D2=("$d/rf/b.js" "$d/rf/a.js")
  o=""; tree0=$(st_tree)
  st_ref "no --ctor" "need --ctor LIST" "${FN[@]}" "${D2[@]}"
  st_ref "--ctor Foo," "--ctor: an empty name" "${FN[@]}" --ctor Foo, "${D2[@]}"
  st_ref "--ctor Foo,,Bar" "--ctor: an empty name" "${FN[@]}" --ctor Foo,,Bar "${D2[@]}"
  st_ref "--ctor Foo,Foo" "--ctor: Foo given twice" "${FN[@]}" --ctor Foo,Foo "${D2[@]}"
  st_ref "--ctor 1Foo" "--ctor: each name must be an identifier, got '1Foo'" "${FN[@]}" --ctor 1Foo "${D2[@]}"
  for x in 1 21; do st_ref "--runs $x" "--runs must be an integer in [2, 20]" "${FN[@]}" --ctor Foo --runs "$x" "${D2[@]}"; done
  st_ref "--v8-flags blanks" "--v8-flags needs at least one flag" "${FN[@]}" --ctor Foo --v8-flags '  ' "${D2[@]}"
  for f in --concurrent-recompilation --stress_concurrent_inlining --require=x --import=x --loader=x --experimental-loader=x \
    --env-file=x --experimental-config-file=x --eval=1 --print; do
    st_ref "--v8-flags $f" "--v8-flags must not set $f: " "${FN[@]}" --ctor Foo --v8-flags "$f" "${D2[@]}"
  done
  st_ref "one DRIVER" "need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got 1" "${FN[@]}" --ctor Foo "$d/rf/b.js"
  st_ref "three DRIVERs" "need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got 3" "${FN[@]}" --ctor Foo "${D2[@]}" "$d/rf/x"
  st_ref "a missing DRIVER" "DRIVER (after) not found" "${FN[@]}" --ctor Foo "$d/rf/b.js" "$d/rf/none.js"
  st_ref "a newline in --runs" "--runs: a newline or a CR is not allowed" "${FN[@]}" --ctor Foo --runs "2$NL" "${D2[@]}"
  st_ref "a newline in --ctor" "--ctor: a newline or a CR is not allowed" "${FN[@]}" --ctor "Foo$NL" "${D2[@]}"
  st_ref "--out: raw not empty" "--out: $d/rf/o1/raw is not empty" "${FN[@]}" --ctor Foo --out "$d/rf/o1" "${D2[@]}"
  st_ref "--out: raw a symlink" "--out: $d/rf/o2/raw is a symlink" "${FN[@]}" --ctor Foo --out "$d/rf/o2" "${D2[@]}"
  st_ref "--out: report.txt a DRIVER" "--out: $d/rf/o3/report.txt is the DRIVER (after)" "${FN[@]}" --ctor Foo --out "$d/rf/o3" "$d/rf/b.js" "$d/rf/o3/report.txt"
  st_ref "--out: report.txt a symlink" "--out: $d/rf/o4/report.txt is a symlink" "${FN[@]}" --ctor Foo --out "$d/rf/o4" "${D2[@]}"
  st_ref "--out: report.txt a hard link" "--out: $d/rf/o5/report.txt has another hard link" "${FN[@]}" --ctor Foo --out "$d/rf/o5" "${D2[@]}"
  st_ref "--self-test --ctor Foo" "--self-test takes no other argument" --self-test --ctor Foo
  st_ref "--self-test DRIVER" "--self-test takes no other argument" --self-test "$d/rf/b.js"
  st_check "ST3 each refusal before any spawn: exit 2, two stderr lines, 0 node spawns, 0 mktemp, nothing written" "${o:-$cases cases refused}" "30 cases refused"

  # --- offline: the fake node ---
  x=""
  for f in --log-all --trace-osr; do
    st_run -- "${FN[@]}" --ctor Foo --v8-flags "$f" "$dr/b3/driver.js" "$dr/a3/driver.js"
    x="$x$f: $rc, spawns $(tr '\n' ' ' <"$fk/log"), mktemp $(st_lines "$d/mk.log"), $(sed -n 1p "$d/e" | cut -c1-77); "
  done
  st_run -- "${FN[@]}" --ctor Foo --v8-flags --max-inlined-bytecode-size=100 "$dr/b3/driver.js" "$dr/a3/driver.js"
  x="$x$(st_body), $(sed -E 's,--require .*/tmp/heap-count-diff[.][A-Za-z0-9]{6}/,--require <T>/,' "$fk/log" | sort | uniq -c | awk '{ $1 = $1 "x"; printf "%s;", $0 }') mktemp $(st_lines "$d/mk.log")"
  st_check "ST4 --v8-flags allowlist: --log-all and --trace-osr refused after --version and --v8-options only; a tuning flag reaches each run" "$x" \
    "--log-all: 2, spawns --version --v8-options , mktemp 0, heap-count-diff: --v8-flags must not set --log-all: only V8 tuning flags of t; --trace-osr: 2, spawns --version --v8-options , mktemp 0, heap-count-diff: --v8-flags must not set --trace-osr: only V8 tuning flags of; 0|  Foo: before 3 | after 3 $L#  Foo: SAME##VERDICT SAME, 4x --max-inlined-bytecode-size=100 --no-concurrent-recompilation --require <T>/heapcount.cjs ./driver.js;1x --v8-options;1x --version; mktemp 1"

  st_run NODE_OPTIONS=--st-poison NODE_V8_COVERAGE="$d/cov" NODE_COMPILE_CACHE="$d/cc" NODE_REDIRECT_WARNINGS="$d/warn" \
    HC_DIR="$d/cwd" HC_CTORS=Poison HC_KEEP=poison -- "${FN[@]}" --ctor Foo "$dr/b3/driver.js" "$dr/a3/driver.js"
  st_check "ST5 the caller's NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS reach no node spawn; a run gets the tool's own HC_CTORS, HC_DIR, HC_KEEP" \
    "$rc#$(grep -v -x -e 'version:' -e 'v8-options:' "$fk/env" | sed -E 's,=/.*/tmp/heap-count-diff[.][A-Za-z0-9]{6}/,=<T>/,' | sort | uniq -c | awk '{ $1 = $1 "x"; printf "%s;", $0 }')" \
    "0#2x run: HC_CTORS=Foo HC_DIR=<T>/after HC_KEEP=0;2x run: HC_CTORS=Foo HC_DIR=<T>/before HC_KEEP=0;"

  st_run -- "${FN[@]}" --ctor Foo "$dr/b3/driver.js" "$dr/a3/driver.js"; x=$(st_body)
  st_run -- "${FN[@]}" --ctor Foo "$dr/b3/driver.js" "$dr/a5/driver.js"; x="$x & $(st_body)"
  st_run -- "${FN[@]}" --ctor Foo "$dr/a5/driver.js" "$dr/b3/driver.js"
  st_check "ST6 3 vs 3 -> SAME, exit 0; 3 vs 5 and 5 vs 3 -> DIFF, exit 1; the report lines" "$x & $(st_body)" \
    "0|  Foo: before 3 | after 3 $L#  Foo: SAME##VERDICT SAME & 1|  Foo: before 3 | after 5 $L#  Foo: DIFF#    before=3 after=5  Foo##VERDICT DIFF & 1|  Foo: before 5 | after 3 $L#  Foo: DIFF#    before=5 after=3  Foo##VERDICT DIFF"

  st_drv b0 'N Foo 0\nB 100\nR ok\n'; st_drv a0 'N Foo 0\nB 100\nR ok\n'
  st_run -- "${FN[@]}" --ctor Foo "$dr/b0/driver.js" "$dr/a0/driver.js"; x=$(st_body)
  st_run -- "${FN[@]}" --ctor Foo "$dr/b0/driver.js" "$dr/a3/driver.js"
  st_check "ST7 0 vs 0 -> NO-VERDICT, exit 2, never SAME; 0 on one side only is a count (DIFF)" "$x & $(st_body)" \
    "2|  Foo: before 0 | after 0 $L#  Foo: NO-VERDICT -- no object of Foo on either side: no such constructor, or none alive at exit##VERDICT NO-VERDICT & 1|  Foo: before 0 | after 3 $L#  Foo: DIFF#    before=0 after=3  Foo##VERDICT DIFF"

  st_drv bn "$P3" 'N Foo 4\nB 100\nR ok\n' "$P3"; st_drv an 'N Foo 5\nB 100\nR ok\n' 'N Foo 5\nB 100\nR ok\n' 'N Foo 7\nB 100\nR ok\n'
  st_run -- "${FN[@]}" --runs 3 --ctor Foo "$dr/bn/driver.js" "$dr/a5/driver.js"; x=$(st_body)
  st_run -- "${FN[@]}" --runs 3 --ctor Foo "$dr/b3/driver.js" "$dr/an/driver.js"
  st_check "ST8 null control: run 2 of before / run 3 of after differs from its run 1 -> NO-VERDICT, exit 2, naming side, run and both counts" "$x & $(st_body)" \
    "2|  Foo: NO-VERDICT -- before: null control: run 2 counts 4, run 1 3##VERDICT NO-VERDICT & 2|  Foo: NO-VERDICT -- after: null control: run 3 counts 7, run 1 5##VERDICT NO-VERDICT"

  st_drv be "$P3"; echo 3 >"$dr/be/rc.2"; st_drv ae; echo 7 >"$dr/ae/rc"
  st_run -- "${FN[@]}" --ctor Foo "$dr/be/driver.js" "$dr/a3/driver.js"; x=$(st_body)
  st_run -- "${FN[@]}" --ctor Foo "$dr/b3/driver.js" "$dr/ae/driver.js"
  st_check "ST9 a driver that exits non-zero (before, run 2, counts complete; after, run 1, no counts) -> NO-VERDICT, exit 2, naming side, code and run" "$x & $(st_body)" \
    "2|  Foo: NO-VERDICT -- before: driver exited 3 in run 2##VERDICT NO-VERDICT & 2|  Foo: NO-VERDICT -- after: driver exited 7 in run 1##VERDICT NO-VERDICT"

  st_drv br '' "$P3"; st_drv ar "$P3" 'N Foo 3\nB 100\n'
  st_run -- "${FN[@]}" --ctor Foo "$dr/br/driver.js" "$dr/a3/driver.js"; x=$(st_body all)
  st_run -- "${FN[@]}" --ctor Foo "$dr/b3/driver.js" "$dr/ar/driver.js"
  st_check "ST10 no 'R ok' on fd 3 (before, run 1, nothing written; after, run 2, cut short) -> NO-VERDICT, exit 2, naming side and run" "$x & $(st_body all)" \
    "2|  snapshot bytes (REPORTED, not judged)  before -,100#  snapshot bytes (REPORTED, not judged)  after 100,100#  Foo: NO-VERDICT -- before: no 'R ok' on fd 3 in run 1 (the snapshot failed: see run.1.err)##VERDICT NO-VERDICT & 2|  snapshot bytes (REPORTED, not judged)  before 100,100#  snapshot bytes (REPORTED, not judged)  after 100,-#  Foo: NO-VERDICT -- after: no 'R ok' on fd 3 in run 2 (the snapshot failed: see run.2.err)##VERDICT NO-VERDICT"

  o=""; cases=0
  for f in 'a line before:x\nN Foo 3\nB 100\nR ok\n' 'a line after:N Foo 3\nB 100\nR ok\nx\n' 'N twice:N Foo 3\nN Foo 3\nB 100\nR ok\n' \
    'N missing:B 100\nR ok\n' 'another name:N Bar 3\nB 100\nR ok\n' 'count 01:N Foo 01\nB 100\nR ok\n' 'count -1:N Foo -1\nB 100\nR ok\n' \
    'CRLF on N:N Foo 3\r\nB 100\nR ok\n' 'CRLF on B:N Foo 3\nB 100\r\nR ok\n' 'a NUL byte:N Foo 3\000\nB 100\nR ok\n' \
    'no final newline:N Foo 3\nB 100\nR ok' 'B 0:N Foo 3\nB 0\nR ok\n' 'B missing:N Foo 3\nR ok\n'; do
    cases=$((cases + 1)); st_drv "f$cases" "${f#*:}"
    st_run -- "${FN[@]}" --ctor Foo "$dr/b3/driver.js" "$dr/f$cases/driver.js"; x=$(st_body)
    [[ -n "$o" || "$x" == "2|  Foo: NO-VERDICT -- after: fd 3 is not the preload's output in run 1##VERDICT NO-VERDICT" ]] || o="${f%%:*}: $x"
  done
  st_check "ST11 fd 3 must be exactly the preload's lines: each other text -> NO-VERDICT 'fd 3 is not the preload's output in run 1'" "${o:-$cases cases}" "13 cases"

  st_drv b2 'N Foo 11\nN Bar 17\nB 100\nR ok\n'; st_drv a2 'N Foo 13\nN Bar 19\nB 100\nR ok\n'; st_drv a2s 'N Foo 13\nN Bar 17\nB 100\nR ok\n'
  st_drv bz 'N Foo 0\nN Bar 17\nB 100\nR ok\n'; st_drv az 'N Foo 0\nN Bar 19\nB 100\nR ok\n'
  st_run -- "${FN[@]}" --ctor Foo,Bar "$dr/b2/driver.js" "$dr/a2/driver.js"; x=$(st_body)
  st_run -- "${FN[@]}" --ctor Foo,Bar "$dr/b2/driver.js" "$dr/a2s/driver.js"; x="$x & $(st_body)"
  st_run -- "${FN[@]}" --ctor Foo,Bar "$dr/bz/driver.js" "$dr/az/driver.js"
  st_check "ST12 two constructors: four different counts each in its place; Foo DIFF + Bar SAME -> DIFF, exit 1; Foo NO-VERDICT + Bar DIFF -> NO-VERDICT, exit 2" "$x & $(st_body)" \
    "1|  Foo: before 11 | after 13 $L#  Foo: DIFF#    before=11 after=13  Foo#  Bar: before 17 | after 19 $L#  Bar: DIFF#    before=17 after=19  Bar##VERDICT DIFF & 1|  Foo: before 11 | after 13 $L#  Foo: DIFF#    before=11 after=13  Foo#  Bar: before 17 | after 17 $L#  Bar: SAME##VERDICT DIFF & 2|  Foo: before 0 | after 0 $L#  Foo: NO-VERDICT -- no object of Foo on either side: no such constructor, or none alive at exit#  Bar: before 17 | after 19 $L#  Bar: DIFF#    before=17 after=19  Bar##VERDICT NO-VERDICT"

  st_drv bb "$P3" 'N Foo 3\nB 101\nR ok\n'; st_drv ab 'N Foo 3\nB 2000\nR ok\n' 'N Foo 3\nB 2001\nR ok\n'
  st_run -- "${FN[@]}" --ctor Foo "$dr/bb/driver.js" "$dr/ab/driver.js"
  st_check "ST13 snapshot sizes are printed, never judged: equal counts, four different sizes -> SAME" "$(st_body all)" \
    "0|  snapshot bytes (REPORTED, not judged)  before 100,101#  snapshot bytes (REPORTED, not judged)  after 2000,2001#  Foo: before 3 | after 3 $L#  Foo: SAME##VERDICT SAME"

  st_run -- "${FN[@]}" --ctor Foo --out "../o 14" "$dr/b3/driver.js" "$dr/a5/driver.js"
  x="$(st_body), report.txt $(cmp "$d/o" "$d/o 14/report.txt" >/dev/null 2>&1 && echo same || echo DIFFERENT)"
  for f in before after; do
    RAWF=("$d/o 14/raw/$f"/*); x="$x, $f: ${RAWF[*]##*/} $(cat "$d/o 14/raw/$f/run.1.heapsnapshot" "$d/o 14/raw/$f/run.2.heapsnapshot" 2>/dev/null | tr '\n' ';')"
  done
  st_check "ST14 --out: report.txt = stdout; raw/<side> keeps run.<k>.out / .err / .fd3 and each run's own .heapsnapshot; no temp dir left" "$x, left: $(ls -A "$d/tmp")" \
    "1|  Foo: before 3 | after 5 $L#  Foo: DIFF#    before=3 after=5  Foo##VERDICT DIFF, report.txt same, before: run.1.err run.1.fd3 run.1.heapsnapshot run.1.out run.2.err run.2.fd3 run.2.heapsnapshot run.2.out snapshot of b3 run 1;snapshot of b3 run 2;, after: run.1.err run.1.fd3 run.1.heapsnapshot run.1.out run.2.err run.2.fd3 run.2.heapsnapshot run.2.out snapshot of a5 run 1;snapshot of a5 run 2;, left: "

  # --- real node ---
  mkdir -p "$dr/r"
  for f in 1000 1200; do
    printf 'class Foo { constructor(i) { this.i = i; } }\nclass Bar {}\nconst keep = []; for (let i = 0; i < %s; i++) keep.push(new Foo(i));\nkeep.push(new Bar());\nglobalThis.keep = keep;\n' "$f" >"$dr/r/d$f.mjs"
  done
  st_run -- --node "$NB" --runs 2 --ctor Foo,Bar,Nope "$dr/r/d1000.mjs" "$dr/r/d1200.mjs"
  st_check "ST15 real node: Foo 1000 vs 1200 DIFF, Bar 1 vs 1 SAME, Nope 0 vs 0 NO-VERDICT -> exit 2" "$(st_body)" \
    "2|  Foo: before 1000 | after 1200 $L#  Foo: DIFF#    before=1000 after=1200  Foo#  Bar: before 1 | after 1 $L#  Bar: SAME#  Nope: before 0 | after 0 $L#  Nope: NO-VERDICT -- no object of Nope on either side: no such constructor, or none alive at exit##VERDICT NO-VERDICT"
  st_run -- --node "$NB" --runs 2 --ctor Foo "$dr/r/d1000.mjs" "$dr/r/d1200.mjs"
  st_check "ST16 real node: Foo 1000 vs 1200 alone -> DIFF, exit 1" "$(st_body)" \
    "1|  Foo: before 1000 | after 1200 $L#  Foo: DIFF#    before=1000 after=1200  Foo##VERDICT DIFF"
  st_run -- --node "$NB" --runs 2 --ctor Foo "$dr/r/d1000.mjs" "$dr/r/d1000.mjs"
  st_check "ST17 real node: the same driver twice -> SAME, exit 0" "$(st_body)" "0|  Foo: before 1000 | after 1000 $L#  Foo: SAME##VERDICT SAME"

  # ST18: each driver holds 2 Foo in its main thread; a Worker / a forked child holds 3 more until it ends. A driver checks
  # that its Worker / child ran and ended well (else exit 8) and ends by itself within 60 s (exit 8 or 9)
  cat >"$dr/r/base.cjs" <<'ST_JS'
class Foo { constructor(i) { this.i = i; } }
globalThis.keep = [new Foo(1), new Foo(2)];
ST_JS
  cat >"$dr/r/worker.cjs" <<'ST_JS'
class Foo { constructor(i) { this.i = i; } }
globalThis.keep = [new Foo(1), new Foo(2)];
setTimeout(() => process.exit(9), 60000).unref();
const { Worker } = require('worker_threads');
const w = new Worker(`class Foo { constructor(i) { this.i = i; } }
globalThis.keep = [new Foo(1), new Foo(2), new Foo(3)];
const { parentPort } = require('worker_threads');
parentPort.once('message', () => {}); parentPort.postMessage('up');`, { eval: true });
let up = 0, code = -1;
w.on('message', () => { up++; w.postMessage('end'); });
w.on('exit', (c) => { code = c; });
process.on('exit', () => { if (up !== 1 || code !== 0) process.exitCode = 8; });
ST_JS
  cat >"$dr/r/child.cjs" <<'ST_JS'
class Foo { constructor(i) { this.i = i; } }
globalThis.keep = [new Foo(1), new Foo(2), new Foo(3)];
setTimeout(() => process.exit(9), 60000).unref();
process.once('message', (m) => { process.send('pong ' + m, () => process.exit(0)); });
ST_JS
  cat >"$dr/r/fork.cjs" <<'ST_JS'
class Foo { constructor(i) { this.i = i; } }
globalThis.keep = [new Foo(1), new Foo(2)];
setTimeout(() => process.exit(9), 60000).unref();
const c = require('child_process').fork(__dirname + '/child.cjs');
let got = '', code = -1;
c.on('message', (m) => { got += m; });
c.on('exit', (x) => { code = x; });
process.on('exit', () => { if (got !== 'pong ping' || code !== 0) process.exitCode = 8; });
c.send('ping');
ST_JS
  st_run -- --node "$NB" --ctor Foo "$dr/r/base.cjs" "$dr/r/worker.cjs"; x="Worker $(st_body)"
  st_run -- --node "$NB" --ctor Foo "$dr/r/base.cjs" "$dr/r/fork.cjs"
  st_check "ST18 real node: 3 Foo in a Worker / in a forked child leave the main thread's count alone (2 vs 2 SAME); fork's IPC works" "$x & fork $(st_body)" \
    "Worker 0|  Foo: before 2 | after 2 $L#  Foo: SAME##VERDICT SAME & fork 0|  Foo: before 2 | after 2 $L#  Foo: SAME##VERDICT SAME"

  echo
  if [[ $fails -eq 0 ]]; then echo "self-test: $oks check(s) ok"; return 0; fi
  echo "self-test: $fails check(s) FAILED"
  return 1
}

# ---------------------------------------------------------------------------------------------
# options (every check below runs before any node is spawned and before any disk write, except a --v8-flags flag
# outside the allowlist: v8fl_check refuses it after the --version and --v8-options spawns, before any disk write)
# ---------------------------------------------------------------------------------------------
CTORS=""; RUNS=2; NODE_BIN="${NODE:-node}"; V8FLAGS=""; OUT=""; SELFTEST=0; POS=(); GOTOPT=" "; REPORT=/dev/null; T=""
SIDES=(before after)
OPTS="--ctor --runs --node --v8-flags --out --self-test --help"
hint() { local o; for o in $OPTS; do if [[ "$o" == "$1"* || "$1" == "$o"* ]]; then printf ' (did you mean %s?)' "$o"; return 0; fi; done; }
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
    --ctor|--runs|--node|--v8-flags|--out)
      [[ "$GOTOPT" != *" $a "* ]] || die "$a given twice"
      GOTOPT="$GOTOPT $a "
      if [[ $EQ -eq 0 ]] && ! need "$@"; then shift; fi
      [[ -n "$v" ]] || die "$a needs a non-empty value"
      case "$a" in
        --ctor) CTORS="$v" ;; --runs) RUNS="$v" ;; --node) NODE_BIN="$v" ;; --v8-flags) V8FLAGS="$v" ;; --out) OUT="$v" ;;
      esac ;;
    -*$'\n'*|-*$'\r'*) nl_refuse "unknown option" "$a" ;;   # never echo the option name
    -*) die "unknown option $a$(hint "$a") (see --help)" ;;
    *) POS+=("$a") ;;
  esac
  shift
done

if [[ $SELFTEST == 1 ]]; then
  [[ -z "${GOTOPT// /}" && ${#POS[@]} -eq 0 ]] || die "--self-test takes no other argument"
  if self_test; then FINAL=1; exit 0; else FINAL=1; exit 1; fi
fi
# the raw non-path values, before any refusal prints them
nl_refuse "--runs" "$RUNS"
nl_refuse "--v8-flags" "$V8FLAGS"
nl_refuse "--node" "$NODE_BIN"
nl_refuse "--ctor" "$CTORS"
[[ -n "$CTORS" ]] || die "need --ctor LIST (constructor names, comma separated; see --help)"
[[ ",$CTORS," != *,,* ]] || die "--ctor: an empty name (a leading, trailing or double comma) in '$CTORS'"
TARGETS=(); seen=","; r="$CTORS,"   # split by expansion, not a here-string (bash 3.2 writes one to a temp file)
while [[ -n "$r" ]]; do
  t=${r%%,*}; r=${r#*,}
  [[ "$t" =~ ^[A-Za-z_$][A-Za-z0-9_$]*$ ]] || die "--ctor: each name must be an identifier, got '$t'"
  [[ "$seen" != *",$t,"* ]] || die "--ctor: $t given twice"
  seen="$seen$t,"; TARGETS+=("$t")
done
NC=${#TARGETS[@]}
[[ "$RUNS" =~ ^[0-9]{1,2}$ ]] && RUNS=$((10#$RUNS)) && [[ $RUNS -ge 2 && $RUNS -le 20 ]] \
  || die "--runs must be an integer in [2, 20] (null control), got '$RUNS'"
read -r -a V8_EXTRA <<<"$V8FLAGS" || true
[[ -z "$V8FLAGS" || ${#V8_EXTRA[@]} -gt 0 ]] || die "--v8-flags needs at least one flag, got only blanks"
for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
  [[ "$f" == --[A-Za-z]* ]] || die "--v8-flags takes flags only (each starts with -- and a letter), got '$f'"
  g="${f//_/-}"
  case "$g" in
    *concurrent-recompilation*)
      die "--v8-flags must not set $f: the script sets --no-concurrent-recompilation itself" ;;
    *stress-concurrent-inlining*)
      die "--v8-flags must not set $f: --stress-concurrent-inlining implies --concurrent-recompilation in V8, which overrides the script's --no-concurrent-recompilation (every spelling of the flag is refused)" ;;
    --require*|--import*|--loader*|--experimental-loader*)
      die "--v8-flags must not set $f: it loads a module of yours into the measured process (a preload or a module loader; a --require one runs ahead of the script's own --require <tmp>/heapcount.cjs)" ;;
    --env-file*|--experimental-config-file*|--experimental-default-config-file*)
      die "--v8-flags must not set $f: it loads environment variables or node options from a file (e.g. a NODE_OPTIONS preload) into the measured process" ;;
    --eval*|--print*)
      die "--v8-flags must not set $f: it runs code of yours in the measured process instead of the driver (node evaluates it; the driver becomes argv and never runs)" ;;
  esac
done
[[ ${#POS[@]} -eq 2 ]] || die "need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got ${#POS[@]} (see --help)"
nl_refuse "DRIVER" "${POS[@]}"   # the raw DRIVER values, before any refusal prints them
for i in 0 1; do
  [[ -f "${POS[$i]}" && -r "${POS[$i]}" ]] || die "DRIVER (${SIDES[$i]}) not found (or not a readable file): ${POS[$i]}"
done
[[ "$OUT" != -* ]] || OUT="./$OUT"
if [[ -n "$OUT" ]]; then
  nl_refuse "--out" "$OUT"   # the raw --out value, before any refusal prints it
  [[ ! -e "$OUT" || -d "$OUT" ]] || die "--out: $OUT exists and is not a directory"
  [[ ! -e "$OUT/raw" || -d "$OUT/raw" ]] || die "--out: $OUT/raw exists and is not a directory"
  [[ ! -e "$OUT/raw" || ( -r "$OUT/raw" && -x "$OUT/raw" ) ]] || die "--out: $OUT/raw is not readable"
  [[ ! -L "$OUT/raw" ]] || die "--out: $OUT/raw is a symlink (refused: the writes would follow it)"
  [[ -z "$(ls -A "$OUT/raw" 2>/dev/null)" ]] || die "--out: $OUT/raw is not empty (give a new or empty DIR)"
  for i in 0 1; do   # -ef follows symlinks and sees hard links: refused before any truncation
    [[ ! "$OUT/report.txt" -ef "${POS[$i]}" ]] || die "--out: $OUT/report.txt is the DRIVER (${SIDES[$i]}) ${POS[$i]}"
  done
  [[ ! -L "$OUT/report.txt" ]] || die "--out: $OUT/report.txt is a symlink (refused: the write would follow it)"
  [[ ( -f "$OUT/report.txt" && -w "$OUT/report.txt" ) || ( ! -e "$OUT/report.txt" && ( ! -e "$OUT" || -w "$OUT" ) ) ]] || die "--out: cannot write $OUT/report.txt"
  [[ ! -e "$OUT/report.txt" ]] || { RL=$(find "$OUT/report.txt" -links +1 2>/dev/null) && [[ -z "$RL" ]]; } || die "--out: $OUT/report.txt has another hard link (refused: the write would change that file too)"
  OUT_UP="$OUT/raw/before"; while [[ ! -e "$OUT_UP" && ! -L "$OUT_UP" && "$OUT_UP" != . ]]; do OUT_UP=$(dirname -- "$OUT_UP"); done
  [[ -d "$OUT_UP" && -w "$OUT_UP" && -x "$OUT_UP" ]] || die "--out: cannot create $OUT/raw/before and $OUT/raw/after ($OUT_UP is not a writable directory)"
fi
NODE_RES=$NODE_BIN
if [[ "$NODE_BIN" != */* ]]; then NODE_RES=$(command -v -- "$NODE_BIN" 2>/dev/null) || die "node binary not found: $NODE_BIN"; fi
[[ "$NODE_RES" == */* ]] || die "node binary is not a file on PATH (a function, alias or builtin?): $NODE_BIN -> $NODE_RES"
[[ -f "$NODE_RES" && -x "$NODE_RES" ]] || die "node binary is not an executable file: $NODE_RES"
NODE_DIR=$(dirname -- "$NODE_RES"); [[ "$NODE_DIR" != - ]] || NODE_DIR=./-
NODE_DIR=$(cd -- "$NODE_DIR" 2>/dev/null && pwd) || die "node binary: cannot resolve the directory of $NODE_RES"
NODE_BIN="${NODE_DIR%/}/$(basename -- "$NODE_RES")"
[[ "$NODE_BIN" -ef "$NODE_RES" ]] || die "node binary is not an executable file: $NODE_RES"
[[ "$NODE_BIN" != *=* ]] || { nl_refuse "--node (resolved)" "$NODE_BIN"; die "node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): $NODE_BIN"; }
DRV_DIR=(); DRV_BASE=(); DESC=()
for i in 0 1; do
  DRV_DIR[$i]=$(cd -- "$(dirname -- "${POS[$i]}")" && pwd); DRV_BASE[$i]=$(basename -- "${POS[$i]}")
  [[ "${DRV_DIR[$i]}/${DRV_BASE[$i]}" -ef "${POS[$i]}" ]] || die "DRIVER (${SIDES[$i]}): cannot resolve the directory of ${POS[$i]} (a symlink before '..'?)"
  DESC[$i]="${DRV_DIR[$i]%/}/${DRV_BASE[$i]}  sha256/8 $(sha8 "${DRV_DIR[$i]}/${DRV_BASE[$i]}")"
done
# every path the report prints, refused before the first spawn or write if it holds a newline or a CR (it would forge
# report lines): the cwd, --node, the drivers and the name --out resolves to
nl_refuse "the cwd" "$PWD"
nl_refuse "--node (resolved)" "$NODE_BIN"
nl_refuse "DRIVER (resolved)" "${DESC[@]}"
[[ -z "$OUT" ]] || nl_dir "--out (resolved)" "$OUT"

# --- every refusal that spawns nothing is above this line; spawns start here: --version, the --v8-options read
# (v8fl_check refuses here, before any disk write or run), then disk writes, then the runs ---
GOT_VER=$("$NODE_BIN" --version 2>/dev/null) || die "cannot run $NODE_BIN --version"
v8fl_check "$NODE_BIN"
# the temp dir goes on every exit path: this trap saves $?, turns set -e off FIRST (so neither a failing rm nor restoring
# a non-zero $? can cut the trap short), removes the dir, then runs the prologue's EXIT trap with $? restored. It is set
# before mktemp, and T is absolute from the start (a relative TMPDIR is taken from the caller's cwd).
eval "set -- $(trap -p EXIT)"; OLD_TRAP=${3:-}
# shellcheck disable=SC2064
trap "t_rc=\$?; set +e; if [[ -n \"\$T\" ]]; then rm -rf \"\$T\"; fi; (exit \$t_rc); $OLD_TRAP" EXIT
TB=${TMPDIR:-/tmp}; [[ "$TB" == /* ]] || TB="$PWD/$TB"
T=$(mktemp -d "$TB/heap-count-diff.XXXXXX") || die "cannot create a temp dir in $TB"
hc_cjs >"$T/heapcount.cjs" || die "cannot write $T/heapcount.cjs"
KEEP=0; RAW="$T"
if [[ -n "$OUT" ]]; then
  for s in "${SIDES[@]}"; do mkdir -p -- "$OUT/raw/$s" 2>/dev/null || die "--out: cannot create $OUT/raw/$s"; done
  OUT_L=$(cd -- "$OUT" && pwd); [[ "$OUT_L" -ef "$OUT" ]] || OUT_L=$(cd -P -- "$OUT" && pwd -P); OUT=$OUT_L
  nl_refuse "--out (resolved)" "$OUT"   # backstop: a name the pre-spawn replay could not foresee
  REPORT="$OUT/report.txt"; { : >"$REPORT"; } 2>/dev/null || die "--out: cannot write $REPORT"   # backstop: a write that races the check
  KEEP=1; RAW="$OUT/raw"
else
  mkdir "$T/before" "$T/after" || die "cannot write $T"
fi
say "heap-count-diff  node $GOT_VER  $NODE_BIN  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)"
say "before  ${DESC[0]}"
say "after   ${DESC[1]}"
say "mode    diff  runs $RUNS  ctors ${TARGETS[*]}  v8 flags ${V8FLAGS:+$V8FLAGS }--no-concurrent-recompilation --require <tmp>/heapcount.cjs  (one heap snapshot per run at exit; counts, never bytes)"
if [[ -n "$OUT" ]]; then say "out     $OUT"; fi
say ""

# ---------------------------------------------------------------------------------------------
# runs: k = 1..N, before then after. The slot of run k of side i is (k - 1) * 2 + i: RWHY[slot] = why that run cannot be
# read ("" = it can), BYTES[slot] = its snapshot size or -, CNT[slot * NC + c] = its count of TARGETS[c]
# ---------------------------------------------------------------------------------------------
RWHY=(); BYTES=(); CNT=()
for ((k = 1; k <= RUNS; k++)); do
  for i in 0 1; do
    rd="$RAW/${SIDES[$i]}"; slot=$(((k - 1) * 2 + i))
    # a background job the main shell waits for (drv_wait, lib/prologue.sh): a SIGINT / SIGTERM / SIGHUP kills it at
    # once (exec: $! is node itself); `<&0` keeps the caller's stdin (a job without job control would get /dev/null)
    ( cd -- "${DRV_DIR[$i]}" && exec env HC_CTORS="$CTORS" HC_DIR="$rd" HC_KEEP="$KEEP" "$NODE_BIN" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} \
      --no-concurrent-recompilation --require "$T/heapcount.cjs" "./${DRV_BASE[$i]}" ) >"$rd/run.$k.out" 2>"$rd/run.$k.err" 3>"$rd/run.$k.fd3" <&0 &
    drv_wait
    if [[ $KEEP == 1 && -f "$rd/snap.heapsnapshot" ]]; then mv -f -- "$rd/snap.heapsnapshot" "$rd/run.$k.heapsnapshot" || die "--out: cannot write $rd/run.$k.heapsnapshot"; fi
    read_fd3 "$rd/run.$k.fd3" "$slot"
    if [[ $DRV_RC -ne 0 ]]; then RWHY[$slot]="driver exited $DRV_RC in run $k"
    elif [[ $F3WHY == nook ]]; then RWHY[$slot]="no 'R ok' on fd 3 in run $k (the snapshot failed: see run.$k.err)"
    elif [[ -n $F3WHY ]]; then RWHY[$slot]="fd 3 is not the preload's output in run $k"
    else RWHY[$slot]=""; fi
  done
done

for i in 0 1; do
  l=""; for ((k = 0; k < RUNS; k++)); do l="$l${l:+,}${BYTES[$((k * 2 + i))]}"; done
  say "  snapshot bytes (REPORTED, not judged)  ${SIDES[$i]} $l"
done
VERDICT=SAME
for ((c = 0; c < NC; c++)); do
  t=${TARGETS[$c]}; FV=SAME; C1=()   # C1[i] = run 1's count of side i
  for i in 0 1; do
    why=""
    for ((k = 1; k <= RUNS; k++)); do
      slot=$(((k - 1) * 2 + i))
      why=${RWHY[$slot]}; [[ -z "$why" ]] || break
      n=${CNT[$((slot * NC + c))]}
      if [[ $k -eq 1 ]]; then C1[$i]=$n
      elif [[ "$n" != "${C1[$i]}" ]]; then why="null control: run $k counts $n, run 1 ${C1[$i]}"; break; fi
    done
    if [[ -n "$why" ]]; then say "  $t: NO-VERDICT -- ${SIDES[$i]}: $why"; FV=NO-VERDICT; fi
  done
  if [[ $FV != NO-VERDICT ]]; then
    say "  $t: before ${C1[0]} | after ${C1[1]} live object(s) at exit (every run equal to run 1)"
    if [[ "${C1[0]}" == 0 && "${C1[1]}" == 0 ]]; then
      FV=NO-VERDICT; say "  $t: NO-VERDICT -- no object of $t on either side: no such constructor, or none alive at exit"
    elif [[ "${C1[0]}" == "${C1[1]}" ]]; then say "  $t: SAME"
    else FV=DIFF; say "  $t: DIFF"; say "    before=${C1[0]} after=${C1[1]}  $t"; fi
  fi
  if [[ $FV == NO-VERDICT || $VERDICT == NO-VERDICT ]]; then VERDICT=NO-VERDICT; elif [[ $FV == DIFF ]]; then VERDICT=DIFF; fi
done
say ""
say "VERDICT $VERDICT"
FINAL=1; case "$VERDICT" in SAME) exit 0 ;; DIFF) exit 1 ;; *) exit 2 ;; esac
