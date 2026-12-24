#!/usr/bin/env bash
# shape-diff.sh -- BEFORE vs AFTER V8 shape / elements-kind / field-generalization diff
#
# Usage:
#   shape-diff.sh [opts] --fn LIST DRIVER_BEFORE DRIVER_AFTER
#   shape-diff.sh --self-test
#   shape-diff.sh -h | --help
#
# Options:
#   --fn LIST              comma-separated short function names (supports --fn=LIST)
#   --include-transitions  also diff normal monomorphic Transition/InitialMap sites
#   --runs N               runs per side, 2..20 (default: 3)
#   --node BIN             node binary (default: $NODE or node); node >= 22: a --version that does not parse as
#                          v<major>.<minor>.<patch>, or a major below 22, exits 2 after the one --version spawn
#                          (before --v8-options and before any write)
#   --v8-flags STR         extra V8 tuning flags; traces run with --log-maps --trace-elements-transitions
#                          --trace-generalization --no-sparkplug --no-concurrent-recompilation
#                          --no-concurrent-sparkplug --no-node-snapshot. Accepted: V8 flags this node
#                          lists in --v8-options -- bool as --flag or --no-flag (never --noflag), numeric
#                          as --flag=N -- except log / trace / print / prof / perf / dump / snapshot / file
#                          flags, *sparkplug* / *concurrent-recompilation* / *stress-concurrent-inlining* and
#                          --disallow-developer-only-features (it turns off the V8 trace flags this tool reads).
#                          Refused, exit 2 at the latest after one --v8-options read and before any measured
#                          run: every node option (--run, --test, --watch, --check, --inspect, --cpu-prof,
#                          --snapshot-blob, ...), every string-valued V8 flag, and the tool's own flags above.
#   --out DIR              keep DIR/report.txt and DIR/raw/<side>/run.<k>.{log,out}
#   --self-test            canned + diff_fn + CLI + fake-node e2e checks, no real node (exit 0 / 1); takes no other argument
#   -h, --help             this text (exit 2)
#
# Verdict:
#   0 SAME        identical attributed shape-instability multisets AND identical unattributed /
#                 non-target instability multisets (known limit: a single cold call to
#                 Array.prototype.push(1.5) emits 0 trace lines on Node 22/24/26/27).
#   1 DIFF        attributed shape-instability multiset differs for >= 1 target fn; a target
#                 [reconfiguring] line is a RECONF verdict record, so a changed one reads DIFF.
#   2 NO-VERDICT  refusal, trace parse error, null-control failure, missing execution evidence,
#                 a target Transition whose from / to map has no map-details line (elements kind unknown),
#                 "tier-up differs (optimized-frame key set)" or "tier-up differs (interpreted key set)"
#                 while the interpreted multisets are equal, or unattributed/external instability
#                 (Reflect.deleteProperty, splice, non-target user helper, a node: or other non-file-path
#                 frame) changed while attributed sites looked SAME.
#
# Names: V8 prints a property key, a function name and a script name raw on stdout, so a name can hold text in V8's
#   own trace form. A run where that is seen is NO-VERDICT "unreadable shape trace" for EVERY fn. On stdout: trace
#   text that does not start at the start of its line; a line with two frame brackets or two `+<offset> at `; an
#   elements line without its whole ` for ` / ` from ` / ` to ` end; a line with no V8 head that ends as a V8 line
#   does. In the map log: a property key with a line break and trace text after it; a script name with a line break;
#   a function named '<fn>; a function name that reads as <fn> and a script path (V8 logs name and path in one
#   field); a code-source-info row that does not follow its code-creation row (a function name stands raw in the
#   log and can add rows of its own). The same refusal meets a driver whose own line break cuts a V8 line, whose
#   output ends as one or stands before one without a line break, and a path that holds such text (`/c+11 at home/`).
# Not detected: text the driver itself prints in V8's form, whole lines from the start of a line; some driver text with
#   no line break inside a V8 line; a wrong owner in an UNATTR line when a function name holds ` /` or ` node:`; a name
#   that completes V8's own lines on both sides of its line break and that the map log does not show; names inside a
#   WebAssembly module.
#
# Classes: a ReplaceDescriptors map line is MAP_REPLACE for every reason, target and non-target, except
#   a reason-MapCreate line whose (owner, source site) has exactly 1 hit in a run: it is not counted
#   (the literal-map cache fill; execution evidence is kept); >= 2 hits count.
# Class window: a class whose other locations are its own field initializers reads as one target.
#   Audited V8 12.4, 13.6, 14.6, 15.6 only; any other V8 reads NO-VERDICT
#   "class-window not audited for V8 <x.y>". Group-boundary checks run on V8 13.6+ (node 24+) only; on
#   12.4 the class body is one span. A refusal keeps the ambiguous line and appends
#   "(class-window: <reason class>: <reason text>)". It fails closed on: a `/` whose readings disagree,
#   raw U+2028 / U+2029 in a string, Zs spaces in code, grammar newer than ES2025.
#   It also refuses, by the class the suffix prints: escape (a backslash in code; one inside a reading
#   of an ambiguous `/` is class slash); tokenizer (a numeric literal followed by `.`, an identifier or a
#   digit); header (a `class <T>` that is not a declaration header, or a target heritage outside the
#   allowlist, a tagged template included); tripwire (raw `class <T>` text inside the accepted class span).
#   Scope: functions compiled in eval, data: or other non-path scripts are not part of any target.

# Combines ALL THREE V8 shape streams in ONE run:
#   1. --log-maps --logfile=<abs>/run.log  (keeping map-details ON: separates
#        HOLEY_ELEMENTS -> DICTIONARY_ELEMENTS from benign anonymous Symbol() transitions)
#   2. --trace-elements-transitions (regular-file stdout, NEVER a pipe)
#   3. --trace-generalization (regular-file stdout, NEVER a pipe)
#
# Key design decisions backed by 4-Node empirical probes (Node 22.23.5 / 24.22.3 / 26.8.2 / 27):
#   - WHY `--no-sparkplug` in TRACE_FLAGS (fixes RECHECK N3 Node 22 exit 133 SIGTRAP crash):
#       On Node 22 (V8 12.4), `--trace-generalization` inside a Sparkplug (CodeKind::BASELINE)
#       frame hits a fatal C++ assertion `Check failed: kind(isolate) != CodeKind::BASELINE`
#       in `AbstractCode::SourceStatementPosition` (`[^wrapConsole+121` under `--no-node-snapshot`).
#       Passing `--no-sparkplug` eliminates the crash (rc 0) while KEEPING `--no-node-snapshot`
#       so unresolved non-zero map pcs drop to 0 across ALL FOUR Node majors (22/24/26/27)!
#   - WHY drop no-op GEN lines AND fold dual reason-pairs (fixes RECHECK N4 + D6, Q-SD-GEN-INIT (a)):
#       Node 22 (V8 12.4) and Node 24 (V8 13.6) emit repeated no-op boilerplate checks
#       `a:s{Any;const}->s{Any;const} (uninitialized field)` where FROM == TO; and all 4 majors
#       print TWO lines per single in-place generalization (`(uninitialized field)` +
#       `(field type generalization)`). FROM / TO are parsed anchored at the line end (D-B): a
#       no-op is FROM starting `v{None;` or FROM == TO; a line that does not parse is never a no-op.
#   - WHY track non-target user JS + Builtin + NONE instability in UM/UE (fixes RECHECK N1 + D1):
#       `Reflect.deleteProperty` (Builtin:ReflectDeleteProperty), `splice` (<unknown>), and
#       non-inlined user helpers (`function del(o){ delete o.a; }`) all sit outside `--fn`.
#       Upgrading `SAME -> NO-VERDICT` whenever the whole-process unattributed/external
#       instability multiset differs prevents false `VERDICT SAME` at any call count. Stdout
#       frames outside file paths go to UE as node:<fn> / other:<fn> (D-A, Q-SD-OWNER (a)).
#   - WHY NO `--stable` gate: a single cold call to `a.push(1.5)` transitions PACKED_SMI ->
#       PACKED_DOUBLE with 0 lines across all 3 flags on Node 22/24/26/27 (200 calls emit 2 lines).

unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS   # Q-ENV: once, before any spawn; no probe, allowlist read or trace run inherits them (the per-spawn strips stay)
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
trap 'rc=$?; if [[ -z $FINAL ]]; then set +e; [[ -n $DIED ]] || printf "shape-diff: unexpected error (exit %s)\nVERDICT NO-VERDICT\n" "$rc" >&2; exit 2; fi' EXIT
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
  DIED=1; printf 'shape-diff: interrupted (SIG%s)\nVERDICT NO-VERDICT\n' "$1" >&2; exit 2
}
sig_arm() { trap '_sig INT' INT; trap '_sig TERM' TERM; trap '_sig HUP' HUP; }
drv_wait() { SIG_PID=$!; DRV_RC=0; wait "$SIG_PID" || DRV_RC=$?; SIG_PID=""; }   # the job just started with &
DRV_RC=0
sig_arm
REPORT=""   # die reads it: an inherited $REPORT is never a report file
SELF="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
export LC_ALL=C   # byte-wise sort / awk: stable multisets, emoji stripped as bytes
TMP_DIR=""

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
  printf 'shape-diff: %s\nVERDICT NO-VERDICT\n' "$*" >&2
  if [[ $BASH_SUBSHELL -eq 0 && -s "${REPORT:-/dev/null}" ]]; then { printf 'shape-diff: %s\nVERDICT NO-VERDICT\n' "$*" >>"$REPORT"; } 2>/dev/null || true; fi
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
is_tracked() { # path: 0 iff git tracks it in the work tree around it; a git error dies
  local d b out rc=0 l
  local e hit
  command -v git >/dev/null 2>&1 || return 1
  d=$(dirname -- "$1"); [[ $d != -* ]] || d="./$d"
  d=$(cd -P -- "$d" 2>/dev/null && pwd -P) || return 1
  b=$(basename -- "$1")
  out=$(LC_ALL=C git -C "$d" rev-parse --is-inside-work-tree 2>&1) || rc=$?
  l=${out%%$'\n'*}
  if [[ $rc -ne 0 ]]; then
    case "$l" in "fatal: not a git repository (or any "*) return 1 ;; esac
  elif [[ "$out" == false ]]; then
    return 1
  elif [[ "$out" == true ]]; then
    hit=0
    while IFS= read -r -d '' e; do
      if [[ "$e" == "$b" || "$d/$e" -ef "$1" ]]; then hit=1; fi
    done < <(exec 3>&1; rc=0; x=$(LC_ALL=C git --icase-pathspecs -C "$d" ls-files -z --error-unmatch -- ":(literal)$b" 2>&1 >&3) || rc=$?; printf '%s\n@rc=%s' "$x" "$rc")
    rc=${e##*@rc=}; out=${e%$'\n@rc='*}; l=${out%%$'\n'*}
    if [[ "$rc" == 0 ]]; then return $((1 - hit)); fi
    if [[ "$rc" == 1 && "$out" == *"did not match"* ]]; then   # icase folds ASCII only (LC_ALL=C): a name that did not match is matched by inode (Unicode case, ASCII aliases, NFC / NFD)
      while IFS= read -r -d '' e; do
        [[ ! "$d/$e" -ef "$1" ]] || return 0
      done < <(exec 3>&1; rc=0; x=$(LC_ALL=C git -C "$d" ls-files -z 2>&1 >&3) || rc=$?; printf '%s\n@rc=%s' "$x" "$rc")
      rc=${e##*@rc=}; out=${e%$'\n@rc='*}; l=${out%%$'\n'*}
      [[ "$rc" != 0 ]] || return 1
      out=""
    fi
    if [[ "$rc" == 1 ]]; then case "$out" in *"did not match"*) return 1 ;; esac; fi
  fi
  die "${what:-is_tracked}: git failed while checking whether $1 is tracked (${l:-no output, exit $rc}): fix it (e.g. git config --global --add safe.directory DIR) or use --before-ref"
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
# PARSER 1: MAP_AWK (single-pass POSIX awk over --log-maps CSV with map-details ON)
# =============================================================================================
# Input:  -v fns="fn1,fn2"  -v inc_trans=0|1
# Output:
#   K <fn>                 fn compiled (~ or ^); NOT execution proof alone.
#   R <fn>                 fn has execution evidence (+/* optimizing compile OR >=1 attributed map event).
#   M <fn><TAB><class><TAB><base:line:col><TAB><detail><TAB><hits>
#   T <fn><TAB><count>     REPORTED normal monomorphic Transition/InitialMap site count.
#   N <fn>                 fn owns a Transition whose from or to map has no map-details line (elements
#                          kind unknown, Q-B103-SD-D5 (a)): judge_side reads NO-VERDICT for fn.
#   A <fn><TAB><reason>    fn compiled at >= 2 locations and the 1.3.1 class-window check (cw_ident) did not read
#                          ONE class: <reason> = `class-window: <class>: <text>` (judge_side: ambiguous NO-VERDICT).
#   UM <class><TAB><owner><TAB><detail>
#     - Non-target instability event from ANY non-target owner (NONE, Builtin:*, user:<fn>,
#       or node:<fn>). WHY include non-target user JS and node:* (Q-SD-OWNER (a), fixes RECHECK N1):
#       When target `mk` calls non-target `function del(o){ delete o.a; }`, at 200 calls `del` is
#       not inlined so `pc` resolves to `user:del` (at 20000 calls `del` inlines into `mk`).
#       Recording `user:del` in UM turns false `SAME` into `NO-VERDICT` at 200 calls!
#     - WHY owner tag uses `user:<fn>` (or `user:<anon>` for top-level Script, NEVER full path):
#       An A/A comparison of two byte-identical drivers with different filenames (`a.mjs` vs
#       `a-copy.mjs`) keeps identical `UM` tags and still reads `SAME`.
#     - A non-target Transition whose from or to map has no map-details line is
#       `UM MAP_EK_UNKNOWN<TAB><owner><TAB>-` (no address in the key; Q-B103-SD-D5 (a)).
#   X <why> at log line <n> [(+<m> more X line(s))]
# shellcheck disable=SC2016
MAP_AWK='
function hex(s,   i, v) {
  v = 0; s = tolower(substr(s, 3))
  for (i = 1; i <= length(s); i++) v = v * 16 + index("0123456789abcdef", substr(s, i, 1)) - 1
  return v
}
function failx(why) { if (!NX++) { XW = why; XL = NR } }
function safe(s) { gsub(/[^ -~]/, "?", s); return (length(s) > 40 ? substr(s, 1, 40) ".." : s) }
function owner(nm,   i, f, r) {
  for (i = 1; i <= NF_N; i++) {
    f = FNS[i]
    if (substr(nm, 1, length(f) + 1) != f " ") continue
    r = substr(nm, length(f) + 2)
    if (substr(r, 1, 1) == "/" || substr(r, 1, 8) == "file:///") {
      sub(/:[0-9]+:[0-9]+$/, "", r); SCR = r; sub(/.*\//, "", r); BASE = r; return f
    }
  }
  return ""
}
function js_owner_tag(ty, nm,   p, fn_part, loc_part) {
  if (ty == "Script") return "user:<script>"
  if (ty == "Eval") return "user:<eval>"
  # Split `<fn> <loc>` where <loc> starts with file:///, /, or node:
  if (match(nm, / (file:\/\/\/|\/|node:)/)) {
    fn_part = substr(nm, 1, RSTART - 1)
    loc_part = substr(nm, RSTART + 1)
    if (substr(loc_part, 1, 5) == "node:") return "node:" (fn_part != "" ? fn_part : "<anon>")
    return "user:" (fn_part != "" ? fn_part : "<anon>")
  }
  return "user:<anon>"
}
function mc_kept(k) { return MCS[k] >= 2 }   # Q-B113-F1: a MapCreate (owner, site) with 1 hit is the literal-map cache fill
function norm_key(k) {
  if (substr(k, 1, 7) == "symbol(") gsub(/hash [0-9a-fA-F]+/, "hash *", k)
  return k
}
function add_code(s, z, f, b, p, tag) {
  nc++; cs[nc] = s; ce[nc] = s + z; cf[nc] = f; cb[nc] = b; cp[nc] = p; ctag[nc] = tag; lv[nc] = 1
  gen++
}
function init_tables(   i, h, kw, ne, zs, hk, kc) {
  h = "0123456789abcdef"
  for (i = 0; i < 16; i++) {
    HEX[substr(h, i + 1, 1)] = i
    HEX[toupper(substr(h, i + 1, 1))] = i
  }
  # Printable ASCII table (32..126) for decoding \xHH / \u00HH portably
  ASCII_PRINT = " !\"#$%&\047()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~"
  for (i = 0; i < length(ASCII_PRINT); i++) {
    CHR[32 + i] = substr(ASCII_PRINT, i + 1, 1)
  }
  CHR[9] = "\t"; CHR[10] = "\n"; CHR[13] = "\r"
  # Raw high-byte lookup (0x80..0xFF) in LC_ALL=C for decoding V8 raw UTF-8 in code-creation $7
  for (i = 128; i <= 255; i++) {
    ORD[sprintf("%c", i)] = i
  }

  # Keywords after which "/" starts a regex literal (not division)
  split("return throw case in of typeof void delete new yield await instanceof else do export default", kw, " ")
  for (i in kw) REGEX_KW[kw[i]] = 1
  # Q-CW-FB1 (b): the CLOSED list of PUNC tokens after which a / settles regex (= ( , + operator punctuators, as
  # this tokenizer splits them: only => ++ -- == != <= >= are 2-char). NOT in it: ) ] } ++ -- . ; { [ / @ # \
  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")
  for (i in ro) RE_OPS[ro[i]] = 1

  # Tokens that cannot end a field initializer expression before ASI newline (cw-r3f FIX-2: `...` is one token now;
  # it is listed so the ASI check reads it as 9648ef9e read its last `.`)
  split("+ - * / % & | ^ = == != <= >= < > ? : , . ... => ! ~ ( [ { typeof void delete new await yield in instanceof return throw case of", ne, " ")
  # cw-r3f FIX-5 (Q-CW-HERITAGE (a)): ID tokens the target heritage allowlist refuses
  split("class function new async await yield", hn, " ")
  for (i in hn) HER_NO[hn[i]] = 1
  for (i in ne) NO_EXPR_END[ne[i]] = 1

  # Unicode Zs space separators beyond ASCII / U+00A0 / U+FEFF (Nit 2: refused in code via TOK_ERR)
  split("\\u1680 \\u2000 \\u2001 \\u2002 \\u2003 \\u2004 \\u2005 \\u2006 \\u2007 \\u2008 \\u2009 \\u200a \\u202f \\u205f \\u3000", zs, " ")
  for (i in zs) UNI_ZS[zs[i]] = 1

  # Q-CW-SLASH (a): a ( frame directly after one of these IDs carries a statement-head record (plus for await)
  split("if while for with", hk, " ")
  for (i in hk) HEAD_KW[hk[i]] = 1
  # Q-CW-SLASHCLOSE (a) step e: the STRUCTURE EVENT kinds K1-K10 that the AGREE compare reads
  split("1 2 3 4 5 6 7 8 9 10", kc, " ")
  for (i in kc) KCMP[kc[i]] = 1
  RNAME[1] = "DIV"; RNAME[2] = "RE"
}

function hex2(s,   a, b) {
  a = substr(s, 1, 1); b = substr(s, 2, 1)
  if (!(a in HEX) || !(b in HEX)) return -1
  return HEX[a] * 16 + HEX[b]
}
function hex4(s,   hi, lo) {
  hi = hex2(substr(s, 1, 2)); lo = hex2(substr(s, 3, 2))
  if (hi < 0 || lo < 0) return -1
  return hi * 256 + lo
}
function hex4_str(n,   d0, d1, d2, d3, h) {
  h = "0123456789abcdef"
  d3 = n % 16; n = int(n / 16)
  d2 = n % 16; n = int(n / 16)
  d1 = n % 16; n = int(n / 16)
  d0 = n % 16
  return substr(h, d0 + 1, 1) substr(h, d1 + 1, 1) substr(h, d2 + 1, 1) substr(h, d3 + 1, 1)
}

# Normalize an escaped V8 CSV field OR raw UTF-8 string (V8 writes raw UTF-8 in code-creation $7
# while escaping non-ASCII as \xHH/\uHHHH in script-source!) into canonical ASCII \uHHHH form.
function norm_esc_str(raw,   i, n, ch, nx, v, b0, b1, b2, b3, cp, hi, lo, out) {
  out = ""; n = length(raw); i = 1
  while (i <= n) {
    ch = substr(raw, i, 1)
    if (ch in ORD) {
      b0 = ORD[ch]
      if (b0 >= 192 && b0 <= 223 && i + 1 <= n && (substr(raw, i + 1, 1) in ORD)) {
        b1 = ORD[substr(raw, i + 1, 1)]
        cp = (b0 - 192) * 64 + (b1 - 128)
        out = out "\\u" hex4_str(cp); i += 2; continue
      } else if (b0 >= 224 && b0 <= 239 && i + 2 <= n && (substr(raw, i + 1, 1) in ORD) && (substr(raw, i + 2, 1) in ORD)) {
        b1 = ORD[substr(raw, i + 1, 1)]; b2 = ORD[substr(raw, i + 2, 1)]
        cp = (b0 - 224) * 4096 + (b1 - 128) * 64 + (b2 - 128)
        out = out "\\u" hex4_str(cp); i += 3; continue
      } else if (b0 >= 240 && b0 <= 247 && i + 3 <= n && (substr(raw, i + 1, 1) in ORD) && (substr(raw, i + 2, 1) in ORD) && (substr(raw, i + 3, 1) in ORD)) {
        b1 = ORD[substr(raw, i + 1, 1)]; b2 = ORD[substr(raw, i + 2, 1)]; b3 = ORD[substr(raw, i + 3, 1)]
        cp = (b0 - 240) * 262144 + (b1 - 128) * 4096 + (b2 - 128) * 64 + (b3 - 128) - 65536
        hi = 55296 + int(cp / 1024); lo = 56320 + (cp % 1024)
        out = out "\\u" hex4_str(hi) "\\u" hex4_str(lo); i += 4; continue
      }
      out = out "\\u" hex4_str(b0); i++; continue
    }
    if (ch != "\\") { out = out ch; i++; continue }
    if (i == n) { out = out "\\"; i++; continue }
    nx = substr(raw, i + 1, 1)
    if (nx == "n") { out = out "\n"; i += 2 }
    else if (nx == "r") { out = out "\r"; i += 2 }
    else if (nx == "t") { out = out "\t"; i += 2 }
    else if (nx == "\\") { out = out "\\"; i += 2 }
    else if (nx == "\"") { out = out "\""; i += 2 }
    else if (nx == "\047") { out = out "\047"; i += 2 }
    else if (nx == "x" && i + 3 <= n) {
      v = hex2(substr(raw, i + 2, 2))
      if (v < 0) { out = out ch; i++ }
      else if (v in CHR) { out = out CHR[v]; i += 4 }
      else { out = out "\\u" hex4_str(v); i += 4 }
    } else if (nx == "u" && i + 5 <= n) {
      v = hex4(substr(raw, i + 2, 4))
      if (v < 0) { out = out ch; i++ }
      else if (v in CHR) { out = out CHR[v]; i += 6 }
      else { out = out "\\u" hex4_str(v); i += 6 }
    } else {
      out = out ch; i++
    }
  }
  return out
}

# L1: a log field as stdout shows it (a name is escaped in the log and raw on stdout, a two-byte character by its low
# byte only); an unprintable byte reads "?"
function low_text(s,   i, c, v, out) {
  out = ""
  while ((i = index(s, "\\")) > 0) {
    out = out substr(s, 1, i - 1); c = substr(s, i + 1, 1)
    if (c == "n") { out = out "\n"; s = substr(s, i + 2) }
    else if (c == "\\") { out = out "\\"; s = substr(s, i + 2) }
    else if (c == "x" && (v = hex2(substr(s, i + 2, 2))) >= 0) { out = out ((v in CHR) ? CHR[v] : "?"); s = substr(s, i + 4) }
    else if (c == "u" && (v = hex4(substr(s, i + 2, 4))) >= 0) { v = v % 256; out = out ((v in CHR) ? CHR[v] : "?"); s = substr(s, i + 6) }
    else { out = out "\\"; s = substr(s, i + 1) }
  }
  return out s
}
# L1: a line break and then a trace head inside one name: stdout shows two whole lines, only the log can tell
function forged(s) {
  s = low_text(s)
  return (index(s, "\n[generalizing]") > 0 || index(s, "\n[reconfiguring]") > 0 || index(s, "\nelements transition ") > 0)
}

# Sequential unescape of script-source per V8 csvparser.mjs rules (Q-CW-OFFSETS (a)):
# Populates U[0..ULEN-1] with EXACTLY one entry per UTF-16 code unit (matches code-source-info offsets!).
function unescape_units(raw,   i, n, ch, nx, v) {
  ULEN = 0; UNESC_ERR = ""
  n = length(raw); i = 1
  while (i <= n) {
    ch = substr(raw, i, 1)
    if (ch != "\\") {
      U[ULEN++] = ch; i++; continue
    }
    if (i == n) { UNESC_ERR = "dangling backslash at end of script-source"; return 0 }
    nx = substr(raw, i + 1, 1)
    if (nx == "n") { U[ULEN++] = "\n"; i += 2 }
    else if (nx == "r") { U[ULEN++] = "\r"; i += 2 }
    else if (nx == "t") { U[ULEN++] = "\t"; i += 2 }
    else if (nx == "\\") { U[ULEN++] = "\\"; i += 2 }
    else if (nx == "\"") { U[ULEN++] = "\""; i += 2 }
    else if (nx == "\047") { U[ULEN++] = "\047"; i += 2 }
    else if (nx == "x") {
      if (i + 3 > n) { UNESC_ERR = "truncated \\x escape"; return 0 }
      v = hex2(substr(raw, i + 2, 2))
      if (v < 0) { UNESC_ERR = "invalid \\x hex escape"; return 0 }
      U[ULEN++] = (v in CHR) ? CHR[v] : ("\\u" hex4_str(v))
      i += 4
    } else if (nx == "u") {
      if (i + 5 > n) { UNESC_ERR = "truncated \\u escape"; return 0 }
      v = hex4(substr(raw, i + 2, 4))
      if (v < 0) { UNESC_ERR = "invalid \\u hex escape"; return 0 }
      U[ULEN++] = (v in CHR) ? CHR[v] : ("\\u" hex4_str(v))
      i += 6
    } else {
      UNESC_ERR = "unknown csv escape \\" nx
      return 0
    }
  }
  return 1
}

# Nit 3: \u000b (VT) and \u000c (FF) match what unescape_units actually emits (dead "\f"/"\v" removed).
# Q-CW-LSPS (a) (cw-r3e): U+2028 / U+2029 are LineTerminators (is_nl) AND whitespace here, so lex sets bol and
# NL_WS on them, as V8 does (a following --> is an HTML close comment in .cjs; row 1 and ASI see the line break).
function is_ws(c) { return (c == " " || c == "\t" || c == "\r" || c == "\n" || c == "\\u000b" || c == "\\u000c" || c == "\\u00a0" || c == "\\ufeff" || c == "\\u2028" || c == "\\u2029") }
function is_nl(c) { return (c == "\n" || c == "\r" || c == "\\u2028" || c == "\\u2029") }
function is_id_start(c) {
  if (length(c) == 1) return (c ~ /^[A-Za-z_$]$/)
  return (substr(c, 1, 2) == "\\u" && !is_ws(c) && !is_nl(c) && !(c in UNI_ZS))
}
function is_id_part(c) {
  if (length(c) == 1) return (c ~ /^[A-Za-z0-9_$]$/)
  return (substr(c, 1, 2) == "\\u" && !is_ws(c) && !is_nl(c) && !(c in UNI_ZS))
}

function push_tok(kind, txt, s, e, dp,   mem, fa) {
  mem = 0; fa = 0
  if (kind == "ID") {
    # Row 2 member-name flag: an IdentifierName right after a . or ?. (cw-r3f FIX-2: `...` is ONE PUNC token, so the
    # flag is the token test alone, with no character look-behind)
    mem = (LT_K == "PUNC" && LT_T == ".") ? 1 : 0
    # for await ( record: the ID await directly after the ID for
    fa = (txt == "await" && LT_K == "ID" && LT_T == "for" && !LT_MEM) ? 1 : 0
  }
  if (RD) {
    rd_push(kind, txt, s, e, dp)
  } else {
    NTOK++
    TK_K[NTOK] = kind
    TK_T[NTOK] = txt
    TK_S[NTOK] = s
    TK_E[NTOK] = e
    TK_D[NTOK] = dp
  }
  if (kind == "ID") {
    PREV_REGEX = (txt in REGEX_KW) ? 1 : 0
  } else if (kind == "NUM" || kind == "STR" || kind == "TPL" || kind == "REGEX") {
    PREV_REGEX = 0
  } else if (txt == ")" || txt == "]" || txt == "++" || txt == "--") {
    PREV_REGEX = 0
  } else {
    PREV_REGEX = 1
  }
  # Last significant token (STATE); the gap flags restart after every token
  LT_K = kind; LT_T = txt; LT_S = s; LT_E = e
  LT_MEM = mem; LT_FA = fa; LT_SH = 0
  NL_WS = 0; NL_CM = 0
  NSTEP++
}

# A private per-reading token list + its STRUCTURE EVENTS (Q-CW-SLASHCLOSE (a); K10 Q-CW-SLASHBRACKET (a)).
# K7 (comment opens) and K9 (template opens) are recorded where the lexer scans them.
function rd_push(kind, txt, s, e, dp,   n) {
  n = ++RN[RD]
  RK_K[RD, n] = kind; RK_T[RD, n] = txt; RK_S[RD, n] = s; RK_E[RD, n] = e; RK_D[RD, n] = dp
  if (kind == "ID" && txt == "class") ev_add(1, s)
  else if (kind == "PUNC" && txt == "{") ev_add(2, s)
  else if (kind == "TPL_HEAD") ev_add(2, e - 2)
  else if ((kind == "PUNC" || kind == "TPL_TAIL") && txt == "}") ev_add(3, s)
  else if (kind == "PUNC" && txt == "(") ev_add(4, s)
  else if (kind == "PUNC" && txt == ")") ev_add(5, s)
  else if (kind == "PUNC" && txt == ";") ev_add(6, s)
  else if (kind == "STR") ev_add(8, s)
  else if (kind == "PUNC" && txt == "[") BAL++
  else if (kind == "PUNC" && txt == "]") {
    BAL--
    if (BAL < BMIN) { BMIN = BAL; ev_add(10, s) }
  }
}
function ev_add(k, o,   n) {
  n = ++EVN[RD]
  EVK[RD, n] = k; EVS[RD, n] = o
}

# Scan template literal body starting at pos (immediately after ` or template-closing }).
function scan_tpl(pos,   c, st) {
  st = pos
  while (pos < ULEN) {
    c = U[pos]
    if (c == "\\") {
      pos += 2
      if (pos > ULEN) { TOK_ERR = "unclosed escape in template literal"; return -1 }
      continue
    }
    if (c == "`") {
      push_tok("TPL", "`", st, pos + 1, DEPTH)
      return pos + 1
    }
    if (c == "$" && pos + 1 < ULEN && U[pos + 1] == "{") {
      push_tok("TPL_HEAD", "${", st, pos + 2, DEPTH)
      DEPTH++
      BTOP++
      BSTACK[BTOP] = "T"
      BHEAD[BTOP] = ""
      return pos + 2
    }
    pos++
  }
  TOK_ERR = "unclosed template literal"
  return -1
}

# Regex literal scan from the / at pos, bounded by lim; returns the end (after the flags) or -1 (TOK_ERR set).
# Q-CW-PREREAD2 (a): the flags are IdentifierPart units, read by is_id_part (the predicate the identifier scan
# uses), so the identifier of a DIV reading and the flags of an RE reading end at the same unit. A non-ASCII
# flag unit (a \uXXXX unit is_id_part accepts, or a raw high byte) cannot be classified exactly here: -2,
# TOK_ERR set, a refusal at every caller (step a never turns it into a division reading). V8 rejects every
# such flag.
function re_scan(pos, lim,   in_cc, closed) {
  pos++; in_cc = 0; closed = 0
  while (pos < lim) {
    if (U[pos] == "\\") {
      pos += 2
      if (pos > lim) { TOK_ERR = "unclosed escape in regex"; return -1 }
      continue
    }
    if (is_nl(U[pos])) { TOK_ERR = "unterminated regex literal"; return -1 }
    if (U[pos] == "[") { in_cc = 1; pos++; continue }
    if (U[pos] == "]") { in_cc = 0; pos++; continue }
    if (U[pos] == "/" && !in_cc) { pos++; closed = 1; break }
    pos++
  }
  if (!closed) { TOK_ERR = "unclosed regex literal"; return -1 }
  # Q-CW-PREREAD3 (a): a digit as the FIRST flag unit refuses (-2): there the DIV reading scans a NUM
  # ([0-9A-Za-z_.]), which can end at another unit than the flags (F-R3C-1: NUM `1a.` eats the `.`). A digit after
  # a first flag that is a letter, `$` or `_` stays a flag (the ID of the DIV reading ends where the flags end).
  if (pos < lim && U[pos] ~ /^[0-9]$/) { TOK_ERR = "digit-first regex flag " U[pos]; return -2 }
  while (pos < lim && is_id_part(U[pos])) {
    if (length(U[pos]) > 1) { TOK_ERR = "non-ASCII regex flag " U[pos]; return -2 }
    pos++
  }
  if (pos < lim && (U[pos] in ORD)) { TOK_ERR = "non-ASCII regex flag (raw byte)"; return -2 }
  return pos
}

# LINE: from p to the first LineTerminator (is_nl) after p, or to the end of input.
function line_end(p,   i) {
  for (i = p + 1; i < ULEN; i++) if (is_nl(U[i])) return i
  return ULEN
}

# cw-r3f FIX-1 (Q-CW-NUMDOT (a)): an exact ES2025 NumericLiteral from pos (a digit, or a . before a digit).
# Decimal with `_` separators (only between two digits), a . fraction (digits optional after an integer part), an
# exponent with an optional sign, a BigInt n after an integer part; 0x / 0o / 0b (+ separators, + n); legacy octal
# and 08 / 09 (no separators, no n; 08 / 09 may take a fraction / exponent) only in .cjs. Returns the end, or -1
# with TOK_ERR when an IdentifierStart, a digit or a backslash follows the literal (V8 rejects those too).
function is_dig(c) { return (length(c) == 1 && c ~ /^[0-9]$/) }
function rdx_dig(c, k) {
  if (length(c) != 1) return 0
  if (k == "d") return (c ~ /^[0-9]$/)
  if (k == "x") return (c ~ /^[0-9A-Fa-f]$/)
  if (k == "o") return (c ~ /^[0-7]$/)
  return (c == "0" || c == "1")
}
function sep_digits(p, k) {
  while (p < ULEN) {
    if (rdx_dig(U[p], k)) { p++; continue }
    if (U[p] == "_" && p > 0 && rdx_dig(U[p - 1], k) && p + 1 < ULEN && rdx_dig(U[p + 1], k)) { p++; continue }
    break
  }
  return p
}
function exp_part(p,   q) {
  if (p < ULEN && (U[p] == "e" || U[p] == "E")) {
    q = p + 1
    if (q < ULEN && (U[q] == "+" || U[q] == "-")) q++
    if (q < ULEN && is_dig(U[q])) return sep_digits(q, "d")
  }
  return p
}
function frac_exp(p) {
  if (p < ULEN && U[p] == ".") { p++; if (p < ULEN && is_dig(U[p])) p = sep_digits(p, "d") }
  return exp_part(p)
}
function num_end(p) {
  if (p < ULEN && (is_id_start(U[p]) || is_dig(U[p]) || U[p] == "\\")) {
    TOK_ERR = "identifier or digit directly after a number"; return -1
  }
  return p
}
function num_scan(pos,   c, k, p, oct) {
  c = U[pos]
  if (c == ".") return num_end(exp_part(sep_digits(pos + 1, "d")))
  if (c == "0" && pos + 1 < ULEN) {
    k = U[pos + 1]
    if (k == "x" || k == "X") k = "x"; else if (k == "o" || k == "O") k = "o"; else if (k == "b" || k == "B") k = "b"
    if ((k == "x" || k == "o" || k == "b") && pos + 2 < ULEN && rdx_dig(U[pos + 2], k)) {
      p = sep_digits(pos + 2, k)
      if (p < ULEN && U[p] == "n") p++
      return num_end(p)
    }
    if (is_dig(U[pos + 1])) {
      if (!SCR_CJS) return num_end(pos + 1)
      p = pos + 1; oct = 1
      while (p < ULEN && is_dig(U[p])) { if (U[p] == "8" || U[p] == "9") oct = 0; p++ }
      if (oct) return num_end(p)
      return num_end(frac_exp(p))
    }
    p = pos + 1
  } else p = sep_digits(pos, "d")
  if (p < ULEN && U[p] == "n") return num_end(p + 1)
  return num_end(frac_exp(p))
}

# The / FAST PATH (Q-CW-SLASH / SLASH2 / SLASH3 (a)), rows in order; the first row that matches decides.
# Returns "DIV", "RE", "ERR" (TOK_ERR set, class slash) or "" (undecided: step a, then the agreement check).
function slash_route() {
  # Row 1 (Q-CW-SLASH3 (a)): a division-settling previous token, a LineTerminator in whitespace or in a /* */ comment
  if ((LT_K == "PRIV" || (LT_K == "ID" && LT_MEM) || (LT_K != "" && !PREV_REGEX)) && (NL_WS || NL_CM)) return sl_refuse("LineTerminator between a division token and /", 0)
  # Row 2 (Q-CW-SLASH2 (a)): exact settles; the member-name settle precedes every keyword rule
  if (LT_K == "PRIV") return "DIV"
  if (LT_K == "ID" && LT_MEM) return "DIV"
  if (LT_K == "ID" && LT_T == "extends") return "RE"
  # Row 2 (Q-CW-RCNEWREF (a)): division settles, only when no LineTerminator lies between the token and the /.
  # Row 1 refuses that case first and returns in every mode (the C.3 AGREE-ONLY control included), so this guard
  # is redundant; keeps the ruled condition visible.
  if (!NL_WS && !NL_CM) {
    if (LT_K == "ID" && !(LT_T in REGEX_KW)) return "DIV"
    if (LT_K == "NUM" || LT_K == "STR" || LT_K == "TPL" || LT_K == "REGEX") return "DIV"
    if (LT_K == "PUNC" && LT_T == "]") return "DIV"
    if (LT_K == "PUNC" && LT_T == ")" && !LT_SH) return "DIV"
  }
  # Row 2 (Q-CW-FB1 (b)): regex settles after = ( , and the closed operator list RE_OPS
  if (LT_K == "PUNC" && (LT_T in RE_OPS)) return "RE"
  # Row 3 (Q-CW-SLASH / SLASH2 (a)): refuse
  if (LT_K == "PUNC" && LT_T == "}") return sl_refuse("after }", 1)
  if (LT_K == "PUNC" && LT_T == ")" && LT_SH) return sl_refuse("after statement-head )", 1)
  if (LT_K == "PUNC" && LT_T == "++") return sl_refuse("after ++", 1)
  if (LT_K == "PUNC" && LT_T == "--") return sl_refuse("after --", 1)
  if (LT_K == "ID" && LT_T == "of") return sl_refuse("after of", 1)
  if (SCR_CJS && LT_K == "ID" && LT_T == "await") return sl_refuse("after .cjs await", 1)
  if (SCR_CJS && LT_K == "ID" && LT_T == "yield") return sl_refuse("after .cjs yield", 1)
  return ""
}
# A fast-path refusal (rows 1 and 3); a row-3 refusal met inside a reading names that reading.
function sl_refuse(why, r3) {
  TOK_ERR = (RD && r3) ? ("slash: in the " RNAME[RD] " reading: " why) : ("slash: " why)
  return "ERR"
}

# Lexer STATE save / load (slot 1 = reading DIV, slot 2 = reading RE).
function st_save(r,   i, s) {
  RS_POS[r] = LX_POS; RS_BOL[r] = LX_BOL; RS_DEP[r] = DEPTH; RS_PR[r] = PREV_REGEX
  RS_LK[r] = LT_K; RS_LT[r] = LT_T; RS_LS[r] = LT_S; RS_LE[r] = LT_E
  RS_MEM[r] = LT_MEM; RS_SH[r] = LT_SH; RS_FA[r] = LT_FA; RS_NW[r] = NL_WS; RS_NC[r] = NL_CM
  RS_BAL[r] = BAL; RS_BMIN[r] = BMIN
  s = ""
  for (i = 1; i <= BTOP; i++) s = s BSTACK[i] BHEAD[i] "|"
  RS_FST[r] = s; RS_TOP[r] = BTOP
}
function st_load(r,   i, parts) {
  LX_POS = RS_POS[r]; LX_BOL = RS_BOL[r]; DEPTH = RS_DEP[r]; PREV_REGEX = RS_PR[r]
  LT_K = RS_LK[r]; LT_T = RS_LT[r]; LT_S = RS_LS[r]; LT_E = RS_LE[r]
  LT_MEM = RS_MEM[r]; LT_SH = RS_SH[r]; LT_FA = RS_FA[r]; NL_WS = RS_NW[r]; NL_CM = RS_NC[r]
  BAL = RS_BAL[r]; BMIN = RS_BMIN[r]
  BTOP = RS_TOP[r]
  split(RS_FST[r], parts, "|")
  for (i = 1; i <= BTOP; i++) { BSTACK[i] = substr(parts[i], 1, 1); BHEAD[i] = substr(parts[i], 2) }
}

# Step c RESYNC: both readings just emitted the same token (kind, text, start, end) and their STATEs are equal.
function rd_resync() {
  if (RS_POS[1] != RS_POS[2]) return 0
  if (RS_LK[1] != RS_LK[2] || RS_LT[1] != RS_LT[2] || RS_LS[1] != RS_LS[2] || RS_LE[1] != RS_LE[2]) return 0
  if (RS_FST[1] != RS_FST[2]) return 0
  if (RS_BAL[1] != RS_BAL[2]) return 0
  if (RS_MEM[1] != RS_MEM[2]) return 0
  if (RS_SH[1] != RS_SH[2]) return 0
  if (RS_FA[1] != RS_FA[2]) return 0
  return 1
}

# Advance reading r by one token. 1 = a token; 0 = refusal (TOK_ERR names the route).
function rd_step(r,   rc) {
  RD = r; st_load(r)
  rc = lex(1)
  if (rc == 1) { st_save(r); return 1 }
  if (rc == 2) { TOK_ERR = "slash: no resync on the line"; return 0 }
  return rd_err(r)
}
# Step d: a reading error is a nested / or row-3 refusal (already named), the LINE end (the reading runs on a
# LINE-bounded copy of the input, so every "unclosed ..." error is the LINE end or EOF), or a scan error.
function rd_err(r) {
  if (substr(TOK_ERR, 1, 7) == "slash: ") return 0
  if (substr(TOK_ERR, 1, 9) == "unclosed ") { TOK_ERR = "slash: no resync on the line"; return 0 }
  return ag_scanerr(r)
}
function ag_scanerr(r) {
  TOK_ERR = "slash: scan error in the " RNAME[r] " reading: " TOK_ERR; return 0
}

# Step e AGREE: the same STRUCTURE EVENTS (count, and kind + start offset at each index) inside the WINDOW.
function ag_events(   i, n1, n2, k, o) {
  n1 = 0; n2 = 0
  for (i = 1; i <= EVN[1]; i++) if (EVK[1, i] in KCMP) { n1++; F1K[n1] = EVK[1, i]; F1S[n1] = EVS[1, i] }
  for (i = 1; i <= EVN[2]; i++) if (EVK[2, i] in KCMP) { n2++; F2K[n2] = EVK[2, i]; F2S[n2] = EVS[2, i] }
  for (i = 1; i <= n1 || i <= n2; i++) {
    if (i <= n1 && i <= n2 && F1K[i] == F2K[i] && F1S[i] == F2S[i]) continue
    if (i > n2 || (i <= n1 && F1S[i] <= F2S[i])) { k = F1K[i]; o = F1S[i] } else { k = F2K[i]; o = F2S[i] }
    TOK_ERR = "slash: structure differs: K" k " at " o
    return 0
  }
  return 1
}

# Step f: the main token stream takes reading r and resumes at the WINDOW end in the STATE of that reading.
function ag_take(r,   i) {
  st_load(r)
  for (i = 1; i <= RN[r]; i++) {
    NTOK++
    TK_K[NTOK] = RK_K[r, i]; TK_T[NTOK] = RK_T[r, i]; TK_S[NTOK] = RK_S[r, i]; TK_E[NTOK] = RK_E[r, i]; TK_D[NTOK] = RK_D[r, i]
  }
  return 1
}

# The AGREEMENT CHECK (Q-CW-SLASHCLOSE (a)) for a / at p that the FAST PATH does not decide and step a leaves
# with an RE reading. Nonzero = accepted (main state = the STATE of the taken reading at the WINDOW end).
function agree(p,   rc) {
  ULEN_MAIN = ULEN
  rc = ag_run(p)
  RD = 0; ULEN = ULEN_MAIN
  return rc
}
function ag_run(p,   e, a, b, rc) {
  SF_PR = PREV_REGEX
  RD_LIM = line_end(p)
  RN[1] = 0; RN[2] = 0; EVN[1] = 0; EVN[2] = 0
  BAL = 0; BMIN = 0
  st_save(1); st_save(2)
  ULEN = RD_LIM
  # READING DIV lexes p as the punctuator /
  RD = 1; st_load(1)
  push_tok("PUNC", "/", p, p + 1, DEPTH); LX_POS = p + 1; LX_BOL = 0
  st_save(1)
  # READING RE lexes p as a regex literal
  RD = 2; st_load(2)
  e = re_scan(p, ULEN)
  if (e < 0) return rd_err(2)
  push_tok("REGEX", "/", p, e, DEPTH); LX_POS = e; LX_BOL = 0
  st_save(2)
  # Step b: lockstep, always the reading whose last token ends first (both on a tie)
  while (!rd_resync()) {
    a = RS_LE[1]; b = RS_LE[2]
    if (a <= b) { rc = rd_step(1); if (rc != 1) return rc }
    if (b <= a) { rc = rd_step(2); if (rc != 1) return rc }
  }
  if (!ag_events()) return 0
  return ag_take(SF_PR ? 2 : 1)
}

# O(N) fail-closed JS tokenizer over UTF-16 unit array U[0..ULEN-1].
function tokenize(   pos, bol, i) {
  NTOK = 0; TOK_ERR = ""
  DEPTH = 0; BTOP = 0; PREV_REGEX = 1
  RD = 0; LT_K = ""; LT_T = ""; LT_S = -1; LT_E = 0; LT_MEM = 0; LT_SH = 0; LT_FA = 0; NL_WS = 0; NL_CM = 0
  pos = 0; bol = 1

  # Hashbang (#!) at offset 0
  if (ULEN >= 2 && U[0] == "#" && U[1] == "!") {
    pos = 2
    while (pos < ULEN && !is_nl(U[pos])) pos++
  }

  LX_POS = pos; LX_BOL = bol
  if (!lex(0)) return 0
  for (i = 1; i <= BTOP; i++) if (BSTACK[i] != "P") { TOK_ERR = "unclosed brace at EOF"; return 0 }
  if (BTOP != 0) { TOK_ERR = "unclosed paren at EOF"; return 0 }
  return 1
}

# One lexer for the main stream and both readings of the agreement check. step 0: lex to the end (main);
# step 1: stop after one token (a reading). Returns 1 (a token, step mode), 2 (end of input), 0 (TOK_ERR).
function lex(step,   pos, bol, c, nx, st, txt, q, rt, hd, sh, e) {
  pos = LX_POS; bol = LX_BOL; NSTEP = 0
  while (pos < ULEN) {
    if (step && NSTEP) break
    c = U[pos]

    # Whitespace & newlines
    if (is_ws(c)) {
      if (is_nl(c)) { bol = 1; NL_WS = 1 }
      pos++; continue
    }

    # Nit 2: refuse Unicode Zs space separators in code (cannot smuggle a hidden class keyword)
    if (c in UNI_ZS) {
      TOK_ERR = "unsupported Unicode space separator " c
      return 0
    }

    # Single-line // comment
    if (c == "/" && pos + 1 < ULEN && U[pos + 1] == "/") {
      if (RD) ev_add(7, pos)
      pos += 2
      while (pos < ULEN && !is_nl(U[pos])) pos++
      continue
    }

    # Block /* ... */ comment
    if (c == "/" && pos + 1 < ULEN && U[pos + 1] == "*") {
      if (RD) ev_add(7, pos)
      pos += 2
      while (pos + 1 < ULEN && !(U[pos] == "*" && U[pos + 1] == "/")) {
        if (is_nl(U[pos])) { bol = 1; NL_CM = 1 }
        pos++
      }
      if (pos + 1 >= ULEN) { TOK_ERR = "unclosed block comment"; return 0 }
      pos += 2; continue
    }

    # Blocker 6: HTML-like comments allowed ONLY in .cjs; refused fail-closed outside .cjs
    if (c == "<" && pos + 3 < ULEN && U[pos + 1] == "!" && U[pos + 2] == "-" && U[pos + 3] == "-") {
      if (!SCR_CJS) { TOK_ERR = "HTML-like comment outside .cjs"; return 0 }
      if (RD) ev_add(7, pos)
      pos += 4
      while (pos < ULEN && !is_nl(U[pos])) pos++
      continue
    }
    if (bol && c == "-" && pos + 2 < ULEN && U[pos + 1] == "-" && U[pos + 2] == ">") {
      if (!SCR_CJS) { TOK_ERR = "HTML-like comment outside .cjs"; return 0 }
      if (RD) ev_add(7, pos)
      pos += 3
      while (pos < ULEN && !is_nl(U[pos])) pos++
      continue
    }
    bol = 0

    # Strings \047...\047 and "..."
    if (c == "\047" || c == "\"") {
      q = c; st = pos; pos++
      while (pos < ULEN && U[pos] != q) {
        if (U[pos] == "\\") {
          pos += 2
          if (pos > ULEN) { TOK_ERR = "unclosed escape in string"; return 0 }
          continue
        }
        if (is_nl(U[pos])) { TOK_ERR = "unterminated string literal"; return 0 }
        pos++
      }
      if (pos >= ULEN) { TOK_ERR = "unclosed string literal"; return 0 }
      push_tok("STR", q, st, pos + 1, DEPTH)
      pos++; continue
    }

    # Template literal `...`
    if (c == "`") {
      if (RD) ev_add(9, pos)
      pos = scan_tpl(pos + 1)
      if (pos < 0) return 0
      continue
    }

    # The / decision: Q-CW-SLASH / SLASH2 / SLASH3 (a) FAST PATH, else the Q-CW-SLASHCLOSE (a) AGREEMENT CHECK
    if (c == "/") {
      rt = slash_route()
      if (rt == "ERR") return 0
      if (rt == "") {
        # Step a: no RE reading when the regex scan does not close before the end of the LINE -> division
        e = re_scan(pos, line_end(pos))
        # Q-CW-PREREAD2 / PREREAD3 (a): an unclassifiable or digit-first flag refuses (-2); only a scan that does not
        # close is division
        if (e == -2) return 0
        if (e < 0) { TOK_ERR = ""; rt = "DIV" }
        # Step b: inside a reading a further / is decided by the FAST PATH and step a only
        else if (RD) { TOK_ERR = "slash: nested / in a window"; return 0 }
        else {
          LX_POS = pos; LX_BOL = bol
          if (!agree(pos)) return 0
          pos = LX_POS; bol = LX_BOL
          continue
        }
      }
      if (rt == "RE") {
        e = re_scan(pos, ULEN)
        if (e < 0) return 0
        push_tok("REGEX", "/", pos, e, DEPTH)
        pos = e
        continue
      }
    }

    # cw-r3f FIX-3 (Q-CW-IDESC (a)): a backslash in code refuses. Strings, templates, regex literals and comments
    # consume their own backslashes in their scanners, so one that reaches this point is in code (an identifier
    # escape, or a stray one). Inside an agreement reading it is a scan error (S13 / S14).
    if (c == "\\") { TOK_ERR = "escape sequence in code"; return 0 }

    # Identifiers & private identifiers (#name)
    if (c == "#" && pos + 1 < ULEN && is_id_start(U[pos + 1])) {
      st = pos; txt = "#"; pos++
      while (pos < ULEN && is_id_part(U[pos])) { txt = txt U[pos]; pos++ }
      push_tok("PRIV", txt, st, pos, DEPTH)
      continue
    }
    if (is_id_start(c)) {
      st = pos; txt = ""
      while (pos < ULEN && is_id_part(U[pos])) { txt = txt U[pos]; pos++ }
      push_tok("ID", txt, st, pos, DEPTH)
      continue
    }

    # Numbers (cw-r3f FIX-1, Q-CW-NUMDOT (a)): an exact ES2025 NumericLiteral (num_scan); an IdentifierStart, digit
    # or backslash right after it refuses
    if (c ~ /^[0-9]$/ || (c == "." && pos + 1 < ULEN && U[pos + 1] ~ /^[0-9]$/)) {
      st = pos
      pos = num_scan(pos)
      if (pos < 0) return 0
      push_tok("NUM", "0", st, pos, DEPTH)
      continue
    }

    # Braces (tracking regular vs template ${...} frames)
    if (c == "{") {
      push_tok("PUNC", "{", pos, pos + 1, DEPTH)
      DEPTH++
      BTOP++
      BSTACK[BTOP] = "B"
      BHEAD[BTOP] = ""
      pos++; continue
    }
    if (c == "}") {
      if (BTOP <= 0) { TOK_ERR = "unmatched closing brace }"; return 0 }
      if (BSTACK[BTOP] == "P") { TOK_ERR = "closer } does not match the open frame"; return 0 }
      DEPTH--
      if (BSTACK[BTOP] == "T") {
        BTOP--
        push_tok("TPL_TAIL", "}", pos, pos + 1, DEPTH)
        pos = scan_tpl(pos + 1)
        if (pos < 0) return 0
        continue
      }
      BTOP--
      push_tok("PUNC", "}", pos, pos + 1, DEPTH)
      pos++; continue
    }

    # Parens (Q-CW-SLASH (a) paren-keyword stack): a ( frame records an if / while / for / with / for await head
    if (c == "(") {
      hd = ""
      if (LT_K == "ID" && !LT_MEM && (LT_T in HEAD_KW)) hd = LT_T
      if (LT_K == "ID" && !LT_MEM && LT_T == "await" && LT_FA) hd = "for await"
      push_tok("PUNC", "(", pos, pos + 1, DEPTH)
      BTOP++; BSTACK[BTOP] = "P"; BHEAD[BTOP] = hd
      pos++; continue
    }
    if (c == ")") {
      if (BTOP <= 0) { TOK_ERR = "unmatched closing paren )"; return 0 }
      if (BSTACK[BTOP] != "P") { TOK_ERR = "closer ) does not match the open frame"; return 0 }
      sh = (BHEAD[BTOP] != ""); BTOP--
      push_tok("PUNC", ")", pos, pos + 1, DEPTH)
      LT_SH = sh
      pos++; continue
    }

    # cw-r3f FIX-2 (Q-CW-NUMDOT / HEADER (a)): `...` is ONE PUNC token (a spread or rest, never a member dot)
    if (c == "." && pos + 2 < ULEN && U[pos + 1] == "." && U[pos + 2] == ".") {
      push_tok("PUNC", "...", pos, pos + 3, DEPTH)
      pos += 3; continue
    }
    # cw-r3f FIX-1 (Q-CW-NUMDOT (a)): a PUNC . right after a NUM token (whitespace / comments between included) refuses
    if (c == "." && LT_K == "NUM") { TOK_ERR = "member access on a numeric literal"; return 0 }

    # Two-char punctuators relevant to JS grammar
    if (pos + 1 < ULEN) {
      nx = c U[pos + 1]
      if (nx == "=>" || nx == "++" || nx == "--" || nx == "==" || nx == "!=" || nx == "<=" || nx == ">=") {
        push_tok("PUNC", nx, pos, pos + 2, DEPTH)
        pos += 2; continue
      }
    }

    push_tok("PUNC", c, pos, pos + 1, DEPTH)
    pos++
  }
  LX_POS = pos; LX_BOL = bol
  if (step && NSTEP) return 1
  return 2
}

# Helpers for Q-CW-V24INIT (a) positive class-body element parser
function has_nl_between(t1, t2,   p) {
  for (p = TK_E[t1]; p < TK_S[t2]; p++) {
    if (is_nl(U[p])) return 1
  }
  return 0
}

function skip_balanced(idx, op, cl, limit,   d, j) {
  if (idx >= limit || TK_T[idx] != op) return -1
  d = 0
  for (j = idx; j < limit; j++) {
    if (TK_T[j] == op) d++
    else if (TK_T[j] == cl) {
      d--
      if (d == 0) return j
    }
  }
  return -1
}

function skip_brace(idx, limit,   j, wd) {
  if (idx >= limit || TK_T[idx] != "{") return -1
  wd = TK_D[idx]
  for (j = idx + 1; j < limit; j++) {
    if (TK_T[j] == "}" && TK_D[j] == wd) return j
  }
  return -1
}

function parse_prop_name(idx, limit) {
  if (idx >= limit) return -1
  if (TK_T[idx] == "[") return skip_balanced(idx, "[", "]", limit)
  if (TK_K[idx] == "ID" || TK_K[idx] == "PRIV" || TK_K[idx] == "STR" || TK_K[idx] == "NUM") return idx
  return -1
}

function record_field_elem(is_st, es, ee) {
  if (is_st) {
    if (stat_n == 0) stat_first_s = es
    stat_last_e = ee
    stat_n++
  } else {
    if (inst_n == 0) inst_first_s = es
    inst_last_e = ee
    inst_n++
  }
}

# Parse top-level class body elements inside (cls_b0_tok, cls_b1_tok) per Q-CW-V24INIT (a).
# Populates: has_exp_ctor, ctor_paren_s, ctor_body_e,
#            inst_n, inst_first_s, inst_last_e,
#            stat_n, stat_first_s, stat_last_e.
# Returns 1 on valid class body, 0 on fail-closed error (sets BODY_ERR).
function parse_class_body(   t, cur, nxt, ne, cp, cb, p, pd, bd, is_st, es, ee, pt, ck, ct, closed) {
  BODY_ERR = ""
  has_exp_ctor = 0; ctor_paren_s = -1; ctor_body_e = -1
  inst_n = 0; inst_first_s = -1; inst_last_e = -1
  stat_n = 0; stat_first_s = -1; stat_last_e = -1

  t = cls_b0_tok + 1
  while (t < cls_b1_tok) {
    if (TK_T[t] == ";") { t++; continue }

    is_st = 0; es = TK_S[t]; cur = t
    # Optional `static` modifier (not followed by =, ;, (, or })
    if (TK_K[cur] == "ID" && TK_T[cur] == "static") {
      nxt = cur + 1
      if (nxt < cls_b1_tok && TK_T[nxt] != "=" && TK_T[nxt] != ";" && TK_T[nxt] != "(" && TK_T[nxt] != "}") {
        is_st = 1
        cur = nxt
        # Static initialization block: `static { ... }`
        if (TK_T[cur] == "{") {
          cb = skip_brace(cur, cls_b1_tok)
          if (cb < 0) { BODY_ERR = "unclosed static block"; return 0 }
          record_field_elem(1, es, TK_E[cb])
          t = cb + 1
          continue
        }
      }
    }

    # Generator method: `*name(...) { ... }`
    if (TK_T[cur] == "*") {
      ne = parse_prop_name(cur + 1, cls_b1_tok)
      if (ne < 0 || ne + 1 >= cls_b1_tok || TK_T[ne + 1] != "(") { BODY_ERR = "malformed generator method"; return 0 }
      cp = skip_balanced(ne + 1, "(", ")", cls_b1_tok)
      if (cp < 0 || cp + 1 >= cls_b1_tok || TK_T[cp + 1] != "{") { BODY_ERR = "malformed generator method body"; return 0 }
      cb = skip_brace(cp + 1, cls_b1_tok)
      if (cb < 0) { BODY_ERR = "unclosed generator method body"; return 0 }
      t = cb + 1
      continue
    }

    # Async method or async generator: `async [*] name(...) { ... }` (no newline after async)
    if (TK_K[cur] == "ID" && TK_T[cur] == "async" && cur + 1 < cls_b1_tok && !has_nl_between(cur, cur + 1)) {
      if (TK_T[cur + 1] == "*") {
        ne = parse_prop_name(cur + 2, cls_b1_tok)
        if (ne < 0 || ne + 1 >= cls_b1_tok || TK_T[ne + 1] != "(") { BODY_ERR = "malformed async generator method"; return 0 }
        cp = skip_balanced(ne + 1, "(", ")", cls_b1_tok)
        if (cp < 0 || cp + 1 >= cls_b1_tok || TK_T[cp + 1] != "{") { BODY_ERR = "malformed async generator body"; return 0 }
        cb = skip_brace(cp + 1, cls_b1_tok)
        if (cb < 0) { BODY_ERR = "unclosed async generator body"; return 0 }
        t = cb + 1
        continue
      } else if (TK_T[cur + 1] != "(" && TK_T[cur + 1] != "=" && TK_T[cur + 1] != ";" && TK_T[cur + 1] != "}") {
        ne = parse_prop_name(cur + 1, cls_b1_tok)
        if (ne > 0 && ne + 1 < cls_b1_tok && TK_T[ne + 1] == "(") {
          cp = skip_balanced(ne + 1, "(", ")", cls_b1_tok)
          if (cp < 0 || cp + 1 >= cls_b1_tok || TK_T[cp + 1] != "{") { BODY_ERR = "malformed async method body"; return 0 }
          cb = skip_brace(cp + 1, cls_b1_tok)
          if (cb < 0) { BODY_ERR = "unclosed async method body"; return 0 }
          t = cb + 1
          continue
        }
      }
    }

    # Getter / setter accessor: `get|set name(...) { ... }`
    if (TK_K[cur] == "ID" && (TK_T[cur] == "get" || TK_T[cur] == "set") && cur + 1 < cls_b1_tok) {
      if (TK_T[cur + 1] != "(" && TK_T[cur + 1] != "=" && TK_T[cur + 1] != ";" && TK_T[cur + 1] != "}") {
        ne = parse_prop_name(cur + 1, cls_b1_tok)
        if (ne > 0 && ne + 1 < cls_b1_tok && TK_T[ne + 1] == "(") {
          cp = skip_balanced(ne + 1, "(", ")", cls_b1_tok)
          if (cp < 0 || cp + 1 >= cls_b1_tok || TK_T[cp + 1] != "{") { BODY_ERR = "malformed accessor body"; return 0 }
          cb = skip_brace(cp + 1, cls_b1_tok)
          if (cb < 0) { BODY_ERR = "unclosed accessor body"; return 0 }
          t = cb + 1
          continue
        }
      }
    }

    # Regular method, constructor, or field definition
    ne = parse_prop_name(cur, cls_b1_tok)
    if (ne < 0) { BODY_ERR = "unexpected class element token " TK_T[cur]; return 0 }
    nxt = ne + 1

    # Method or explicit constructor
    if (nxt < cls_b1_tok && TK_T[nxt] == "(") {
      cp = skip_balanced(nxt, "(", ")", cls_b1_tok)
      if (cp < 0 || cp + 1 >= cls_b1_tok || TK_T[cp + 1] != "{") { BODY_ERR = "malformed method body"; return 0 }
      cb = skip_brace(cp + 1, cls_b1_tok)
      if (cb < 0) { BODY_ERR = "unclosed method body"; return 0 }
      if (!is_st && cur == ne && TK_K[cur] == "ID" && TK_T[cur] == "constructor") {
        if (has_exp_ctor) { BODY_ERR = "duplicate explicit constructor"; return 0 }
        has_exp_ctor = 1
        ctor_paren_s = TK_S[nxt]
        ctor_body_e = TK_E[cb]
      }
      t = cb + 1
      continue
    }

    # Field definition with initializer: `<name> = <expr>`
    if (nxt < cls_b1_tok && TK_T[nxt] == "=") {
      p = nxt + 1
      if (p >= cls_b1_tok) { BODY_ERR = "missing field initializer"; return 0 }
      pd = 0; bd = 0; closed = 0
      while (p < cls_b1_tok) {
        if (TK_D[p] > cls_depth) { p++; continue }
        # Check ASI boundary at top level of class body
        if (pd == 0 && bd == 0 && p > nxt + 1 && has_nl_between(p - 1, p)) {
          pt = TK_T[p - 1]; ck = TK_K[p]; ct = TK_T[p]
          if (!(pt in NO_EXPR_END) && (ck == "PRIV" || ck == "STR" || ck == "NUM" || (ck == "ID" && ct != "in" && ct != "instanceof"))) {
            ee = TK_E[p - 1]
            record_field_elem(is_st, es, ee)
            t = p
            closed = 1
            break
          }
        }
        if (TK_T[p] == ";" && pd == 0 && bd == 0) {
          if (p == nxt + 1) { BODY_ERR = "empty field initializer"; return 0 }
          ee = TK_E[p - 1]
          record_field_elem(is_st, es, ee)
          t = p + 1
          closed = 1
          break
        }
        if (TK_T[p] == "(") pd++
        else if (TK_T[p] == ")") { if (pd <= 0) { BODY_ERR = "unmatched ) in field initializer"; return 0 }; pd-- }
        else if (TK_T[p] == "[") bd++
        else if (TK_T[p] == "]") { if (bd <= 0) { BODY_ERR = "unmatched ] in field initializer"; return 0 }; bd-- }
        p++
      }
      if (!closed) {
        if (pd != 0 || bd != 0) { BODY_ERR = "unclosed paren/bracket in field initializer"; return 0 }
        ee = TK_E[p - 1]
        record_field_elem(is_st, es, ee)
        t = cls_b1_tok
      }
      continue
    }

    # Uninitialized field definition: `<name>;` or `<name>\n...` or `<name> }`
    ee = TK_E[ne]
    record_field_elem(is_st, es, ee)
    if (nxt < cls_b1_tok && TK_T[nxt] == ";") {
      t = nxt + 1
    } else if (nxt == cls_b1_tok || has_nl_between(ne, nxt)) {
      t = nxt
    } else {
      BODY_ERR = "unexpected token after field name " TK_T[nxt]
      return 0
    }
  }
  return 1
}

# Parse target name match in code-creation $7 (`<name> <url>:<line>:<col>`)
function match_target_cc(name_loc,   pfx, pl, norm_nl, rest) {
  norm_nl = norm_esc_str(name_loc)
  pfx = TARGET_NORM " "
  pl = length(pfx)
  if (substr(norm_nl, 1, pl) != pfx) return ""
  rest = substr(norm_nl, pl + 1)
  if (substr(rest, 1, 1) == "/" || substr(rest, 1, 8) == "file:///") return rest
  return ""
}

# 1.3.1 class-window T-1 (class identity), cold path: END runs it only for a target with LN[f] >= 2 locations.
# The block above is prototype 35402176 :157-:1106 verbatim (3 single quotes on 2 lines spelled \047: MAP_AWK is
# single-quoted). body_open + tripwire below are prototype 35402176 :1193-:1240 verbatim. cw_ident ports the
# prototype END :1247-:1360: "" = ONE (no A record), else the A record reason
# `class-window: <class>: <text>` (classes: research/class-window/cases/REASONS.tsv), or the unaudited-V8 reason.
# The V8 gate runs first; prototype LOG_ERR rows are X records (failx) here; the tokenizer runs once per script id.

# The body { of a class header, scanned from token j0 at header depth d. chk 0 = the 9648ef9e scan (the first { at
# paren / bracket balance 0 and depth d). chk 1 = cw-r3f FIX-5 (Q-CW-HERITAGE (a)), the heritage allowlist: at
# balance 0 only an ID other than class / function / new / async / await / yield, a PUNC `.`, `?` + `.`, or a ( / [
# that opens a balanced group with free contents; the { must not be the first heritage token (an empty heritage
# is an object literal, never the body). Returns the { token, -1 at EOF, or -2 with HER_TOK = the refused token.
# Groups are free, but the header loop still visits every token, so a same-name class inside one is counted
# (VERIFY-fable D-5).
function body_open(j0, d, chk,   j, pd, bd, tt, k) {
  pd = 0; bd = 0
  for (j = j0; j <= NTOK; j++) {
    tt = TK_T[j]; k = TK_K[j]
    if (k == "PUNC" && tt == "{" && pd == 0 && bd == 0 && TK_D[j] == d) {
      if (chk && j == j0) { HER_TOK = tt; return -2 }
      return j
    }
    if (tt == "(") pd++
    else if (tt == ")") pd--
    else if (tt == "[") bd++
    else if (tt == "]") bd--
    else if (chk && pd == 0 && bd == 0) {
      if (k == "ID" && !(tt in HER_NO)) continue
      if (k == "PUNC" && tt == ".") continue
      if (k == "PUNC" && tt == "?" && j + 1 <= NTOK && TK_K[j + 1] == "PUNC" && TK_T[j + 1] == ".") { j++; continue }
      HER_TOK = tt; return -2
    }
    if (chk && (pd < 0 || bd < 0)) { HER_TOK = tt; return -2 }
  }
  return -1
}

# cw-r3f FIX-6 (Q-CW-TRIPWIRE (a)): a raw-text merge tripwire, independent of the tokenizer. Inside the unescaped
# units [a, b], the word `class` (no IdentifierPart unit before or after it), optional whitespace, then a
# backslash, or <TARGET_NORM> with no IdentifierPart unit after it. Returns the offset of that `class`, or -1.
function tripwire(a, b,   k, q, acc) {
  for (k = a; k + 4 <= b; k++) {
    if (U[k] != "c" || U[k + 1] != "l" || U[k + 2] != "a" || U[k + 3] != "s" || U[k + 4] != "s") continue
    if (k > 0 && is_id_part(U[k - 1])) continue
    q = k + 5
    if (q <= b && is_id_part(U[q])) continue
    while (q <= b && is_ws(U[q])) q++
    if (q > b) continue
    if (U[q] == "\\") return k
    acc = ""
    while (q <= b && length(acc) < length(TARGET_NORM)) acc = acc U[q++]
    if (acc == TARGET_NORM && (q > b || !is_id_part(U[q]))) return k
  }
  return -1
}

function cw_why(c, x) { gsub(/[^ -~]/, "?", x); return "class-window: " c ": " x }
function cw_ident(f,   n_locs, li, k, sid, s, e, scr, n_scrs, the_scr, seen_scr, lnorm, l_has_csi, l_sid, l_s, l_e, n_sids, the_sid, seen_sid, ncls, cls_kw, cls_b0, cls_b1, t, j, open_t, close_t, n_ctor, n_v22, n_inst, n_stat, tw) {
  if (!(V8K in V8AUD)) return "class-window: unaudited: class-window not audited for V8 " V8K
  n_locs = LN[f]
  TARGET_NORM = norm_esc_str(f)
  n_scrs = 0
  for (li = 1; li <= n_locs; li++) {
    lnorm[li] = match_target_cc(f " " locs[f, li])
    scr = lnorm[li]; sub(/:[0-9]+:[0-9]+$/, "", scr)
    if (!(scr in seen_scr)) { seen_scr[scr] = 1; n_scrs++; the_scr = scr }
  }
  if (n_scrs != 1) return cw_why("script-count", "target " f " compiled across " n_scrs " scripts")

  # Attach per-cc code-source-info spans to each distinct compiled location (R5: missing CSI fails closed)
  n_sids = 0; the_sid = ""
  for (k = 1; k <= n_cc; k++) {
    if (cc_f[k] != f || !cc_has_csi[k]) continue
    li = cc_li[k]
    sid = cc_sid[k]; s = cc_s[k]; e = cc_e[k]
    if (!l_has_csi[li]) {
      l_has_csi[li] = 1; l_sid[li] = sid; l_s[li] = s; l_e[li] = e
    } else if (l_sid[li] != sid || l_s[li] != s || l_e[li] != e) {
      return cw_why("csi", "conflicting code-source-info spans for location " lnorm[li])
    }
  }
  for (li = 1; li <= n_locs; li++) {
    if (!l_has_csi[li]) return cw_why("csi", "missing code-source-info span for location " lnorm[li])
    sid = l_sid[li]
    if (!(sid in seen_sid)) { seen_sid[sid] = 1; n_sids++; the_sid = sid }
  }
  if (n_sids != 1) return cw_why("sid", "target locations span " n_sids " distinct script ids")
  if (!(the_sid in ss_seen)) return cw_why("sid", "missing script-source for script id " the_sid)
  if (ss_url[the_sid] != the_scr) return cw_why("sid", "script-source url mismatch for sid " the_sid)

  # Unescape script-source + O(N) fail-closed JS tokenizer, once per script id (U / TK_* stay for the next target)
  if (CW_TSID != the_sid "") {   # a string compare: a strnum sid 030 is not sid 30
    CW_TSID = the_sid ""
    SCR_CJS = (ss_url[the_sid] ~ /\.cjs$/) ? 1 : 0
    if (!unescape_units(ss_raw[the_sid])) CW_TERR = cw_why("unescape", UNESC_ERR)
    else if (!tokenize()) CW_TERR = (substr(TOK_ERR, 1, 7) == "slash: ") ? cw_why("slash", substr(TOK_ERR, 8)) : ((TOK_ERR == "escape sequence in code") ? cw_why("escape", TOK_ERR) : cw_why("tokenizer", TOK_ERR))
    else CW_TERR = ""
  }
  if (CW_TERR != "") return CW_TERR

  # Find every `class <TARGET_NORM>` in the token stream (require ncls == 1)
  ncls = 0
  cls_kw = -1; cls_b0_tok = -1; cls_b1_tok = -1; cls_b0 = -1; cls_b1 = -1; cls_depth = -1
  for (t = 1; t <= NTOK; t++) {
    if (TK_K[t] == "ID" && TK_T[t] == "class" && (t == 1 || TK_T[t - 1] != ".")) {
      if (t + 1 <= NTOK && TK_K[t + 1] == "ID" && TK_T[t + 1] == TARGET_NORM) {
        # cw-r3f FIX-4 (Q-CW-HEADER (a)): the pair must be a declaration header, `{` or ID `extends` next, else refuse.
        # FIX-5 (Q-CW-HERITAGE (a), VERIFY-fable D-3): only the TARGET header runs the heritage allowlist.
        j = t + 2; open_t = -1
        if (j <= NTOK && TK_K[j] == "PUNC" && TK_T[j] == "{") open_t = j
        else if (j <= NTOK && TK_K[j] == "ID" && TK_T[j] == "extends") open_t = body_open(t + 3, TK_D[t], 1)
        else return cw_why("header", "class " f " is not followed by { or extends")
        if (open_t == -2) return cw_why("header", "unsupported class heritage " HER_TOK)
        if (open_t < 0) return cw_why("header", "malformed class header for " f)
        close_t = -1
        for (j = open_t + 1; j <= NTOK; j++) {
          if (TK_T[j] == "}" && TK_D[j] == TK_D[open_t]) { close_t = j; break }
        }
        if (close_t < 0) return cw_why("header", "unclosed class body for " f)
        ncls++
        cls_kw = TK_S[t]
        cls_b0_tok = open_t; cls_b1_tok = close_t
        cls_b0 = TK_S[open_t]; cls_b1 = TK_S[close_t]
        cls_depth = TK_D[open_t] + 1
      }
    }
  }
  if (ncls != 1) return cw_why("class-count", "found " ncls " class declarations named " f " (want 1)")

  # Parse top-level class body elements into explicit ctor + instance/static field-group boundaries
  if (!parse_class_body()) return cw_why("body", BODY_ERR)

  # Classify EVERY compiled location against the 4 positive allowlist shapes (Q-CW-V24INIT (a))
  n_ctor = 0; n_v22 = 0; n_inst = 0; n_stat = 0
  for (li = 1; li <= n_locs; li++) {
    s = l_s[li]; e = l_e[li]
    # Shape 1: DEF_CTOR (0-length span at `class` keyword)
    if (s == e && s == cls_kw) {
      n_ctor++; continue
    }
    # Shape 2: EXP_CTOR (at top-level `constructor(`)
    if (has_exp_ctor && s == ctor_paren_s && e >= ctor_paren_s && e <= ctor_body_e) {
      n_ctor++; continue
    }
    # Shape 3: V22_INIT (exact class body span { .. }, only if class has >= 1 field or static block)
    if ((inst_n > 0 || stat_n > 0) && s == cls_b0 && (e == cls_b1 || e == cls_b1 + 1)) {
      n_v22++; continue
    }
    # Shape 4: V24_INIT positive allowlist (Q-CW-V24INIT (a))
    # Accept ONLY exact [first_start, last_end] of instance group or static group; at most 1 per group.
    if (inst_n > 0 && s == inst_first_s && e == inst_last_e) {
      n_inst++
      if (n_inst > 1) return cw_why("duplicate", "duplicate V24_INIT span for instance field group (" s ".." e ")")
      continue
    }
    if (stat_n > 0 && s == stat_first_s && e == stat_last_e) {
      n_stat++
      if (n_stat > 1) return cw_why("duplicate", "duplicate V24_INIT span for static element group (" s ".." e ")")
      continue
    }
    return cw_why("allowlist", "location " lnorm[li] " span " s ".." e " not in class " f " allowlist (kw=" cls_kw " body=" cls_b0 ".." cls_b1 ")")
  }

  # Blocker 2: require exactly 1 constructor location
  if (n_ctor != 1) return cw_why("ctor-count", "want exactly 1 constructor location, got " n_ctor)
  if (n_v22 > 1) return cw_why("init-mix", "too many V22_INIT spans (" n_v22 " > 1)")
  if (n_v22 > 0 && (n_inst > 0 || n_stat > 0)) return cw_why("init-mix", "mixed V22_INIT and V24_INIT spans")
  # cw-r3f FIX-6 (Q-CW-TRIPWIRE (a)): after every allowlist / count check accepts, the raw-text tripwire over
  # [cls_kw + 1, cls_b1] (a hidden same-name class boundary inside the accepted span refuses)
  tw = tripwire(cls_kw + 1, cls_b1)
  if (tw >= 0) return cw_why("tripwire", "merge tripwire: raw text class at " tw " inside class " f " span " cls_kw ".." cls_b1)
  return ""
}
BEGIN {
  FS = ","
  NF_N = split(fns, FNS, ",")
  nc = 0; gen = 0; NX = 0; NM = 0; NUM = 0; NUMC = 0
  init_tables()   # class-window tokenizer tables
  V8K = "?"; n_cc = 0; last_cc = 0
  split("12.4 13.6 14.6 15.6", t, " ")   # Q-CW-V8AUDIT (a): the closed list of audited V8 versions (maj.min)
  for (i in t) V8AUD[t[i]] = 1

  split("v8-platform new delete heap-available heap-capacity sfi-move code-deopt map-create code-disable-optimization", t, " ")
  for (i in t) EV[t[i]] = 1

  split("Builtin BytecodeHandler RegExp Stub Handler Wasm", t, " ")
  for (i in t) NONJS[t[i]] = 1

  split("JS Eval Script", t, " ")
  for (i in t) JSTY[t[i]] = 1

  mk["~"] = 1; mk["^"] = 1
  mk[""] = 1   # V8 logs no marker for Liftoff wasm code and for an interpreted function whose optimization is disabled; never an optimizing marker
  mk["+"] = 1; mk["+\047"] = 1; mk["o+"] = 1; mk["o+\047"] = 1
  mk["*"] = 1; mk["*\047"] = 1; mk["o*"] = 1; mk["o*\047"] = 1
  opt_mk["+"] = 1; opt_mk["+\047"] = 1; opt_mk["o+"] = 1; opt_mk["o+\047"] = 1
  opt_mk["*"] = 1; opt_mk["*\047"] = 1; opt_mk["o*"] = 1; opt_mk["o*\047"] = 1

  split("Transition Deprecate Normalize NormalizeCached SlowToFast ReplaceDescriptors InitialMap", t, " ")
  for (i in t) MT[t[i]] = 1
}
$1 == "map-details" {
  # L1m: a key with no map row of its own (a class prototype method) stands only here, escaped twice
  if (index($0, "\\\\") > 0 && $0 ~ /\\\\(n|x0[aA]|u[0-9a-fA-F][0-9a-fA-F]0[aA])/ && forged(low_text($0))) { failx("a name holds a line break and trace text"); next }
  if (NF >= 4 && $3 ~ /^0x[0-9a-fA-F]+$/) {
    if (match($0, /elements kind: [A-Z0-9_]+/)) {
      map_ek[$3] = substr($0, RSTART + 15, RLENGTH - 15)
    }
  }
  next
}
$1 == "code-creation" {
  last_cc = 0
  if (index($0, "\t") > 0) { failx("code-creation contains TAB"); next }
  if ($2 in NONJS) {
    if (NF != 7 || $5 !~ /^0x[0-9a-fA-F]+$/ || length($5) > 15 || $6 !~ /^[0-9]+$/) {
      failx("non-JS code-creation does not parse (" safe($2) ")")
      next
    }
    bname = $7; sub(/ .*/, "", bname)
    add_code(hex($5), $6 + 0, "", "", "", $2 ":" bname)
    next
  }
  if (!($2 in JSTY)) { failx("unknown code-creation type " safe($2)); next }
  if (NF != 9 || $5 !~ /^0x[0-9a-fA-F]+$/ || length($5) > 15 || $6 !~ /^[0-9]+$/ || !($9 in mk) || ($9 == "" && $8 !~ /^0x[0-9a-fA-F]+$/)) {
    failx("JS code-creation does not parse (" safe($2) ")")
    next
  }
  csi_a = $5; csi_n = NR; csi_f = ""   # L5, L2: judged at the code-source-info row
  # L4: stdout prints *\047<fn> both for optimized <fn> (marker *\047) and for optimized \047<fn> (marker *)
  if ($2 == "JS" && substr($7, 1, 1) == "\047" && (f = owner(substr($7, 2))) != "") { failx("a function is named \047" f); next }
  BASE = ""; SCR = ""
  f = ($2 == "JS" ? owner($7) : "")
  if (f != "") {
    COMP[f] = 1
    if ($9 in opt_mk) EXEC[f] = 1
    floc = substr($7, length(f) + 2)
    if (!((f, floc) in loc_idx)) { loc_idx[f, floc] = ++LN[f]; locs[f, LN[f]] = floc }
    cc_f[++n_cc] = f; cc_addr[n_cc] = $5; cc_li[n_cc] = loc_idx[f, floc]; last_cc = n_cc
    csi_u = floc; csi_f = f
  }
  add_code(hex($5), $6 + 0, f, BASE, SCR, js_owner_tag($2, $7))
  next
}
$1 == "code-move" {
  last_cc = 0
  if (NF != 3 || $2 !~ /^0x[0-9a-fA-F]+$/ || $3 !~ /^0x[0-9a-fA-F]+$/ || length($2) > 15 || length($3) > 15) {
    failx("code-move does not parse"); next
  }
  p = hex($2); h = 0
  for (i = nc; i >= 1; i--) if (lv[i] && cs[i] == p) { h = i; break }
  if (!h) { failx("code-move from an unknown start"); next }
  lv[h] = 0
  add_code(hex($3), ce[h] - cs[h], cf[h], cb[h], cp[h], ctag[h])
  next
}
# Q-B113-F2 (C-30): `map-move,<time>,<from>,<to>` (GC compaction moved a map): its map-details elements kind follows it;
# a move from a map with no kind clears any stale kind at the new address
$1 == "map-move" {
  if (NF != 4 || $3 !~ /^0x[0-9a-fA-F]+$/ || $4 !~ /^0x[0-9a-fA-F]+$/ || length($3) > 15 || length($4) > 15) {
    failx("map-move does not parse"); next
  }
  if ($3 in map_ek) { map_ek[$4] = map_ek[$3]; delete map_ek[$3] }
  else delete map_ek[$4]
  next
}
$1 == "map" {
  if (NF != 10) { failx("map line not 10 fields (NF=" NF ")"); next }
  if (index($0, "\t") > 0) { failx("map line contains TAB"); next }
  mtype = $2
  if (!(mtype in MT)) { failx("unknown map event type " safe(mtype)); next }
  if ($6 !~ /^0x[0-9a-fA-F]+$/ || length($6) > 15 || $7 !~ /^-?[0-9]+$/ || $8 !~ /^-?[0-9]+$/) {
    failx("map line does not parse"); next
  }
  if (index($10, "\\") > 0 && forged($10)) { failx("a name holds a line break and trace text"); next }   # L1
  p = hex($6)
  h = 0
  if (p != 0) {
    if ((p in pc_gen) && pc_gen[p] == gen) {
      h = pc_hit[p]
    } else {
      for (i = nc; i >= 1; i--) if (lv[i] && p >= cs[i] && p < ce[i]) { h = i; break }
      pc_gen[p] = gen; pc_hit[p] = h
    }
  }

  nkey = norm_key($10)
  reason = $9
  cls = ""
  if (mtype == "Deprecate") {
    cls = "MAP_DEPRECATE"
  } else if (mtype == "Normalize" || mtype == "NormalizeCached") {
    cls = "MAP_NORMALIZE"
  } else if (mtype == "SlowToFast") {
    cls = "MAP_SLOW2FAST"
  } else if (mtype == "ReplaceDescriptors") {
    cls = "MAP_REPLACE"
  } else if (mtype == "Transition" && ($4 in map_ek) && ($5 in map_ek) && map_ek[$4] != map_ek[$5]) {
    cls = "MAP_ELEM_DICT"
    reason = map_ek[$4] " -> " map_ek[$5]
    nkey = ""
  }
  # Q-B103-SD-D5 (a): a Transition whose from or to map has no map-details line: its elements kind is unknown (an
  # elements change would hide as a normal T). Additive: the target keeps its T / MAP_TRANSITION record and gains N.
  ekx = (mtype == "Transition" && (!($4 in map_ek) || !($5 in map_ek)))
  # Q-B113-F1 (C-21): a reason-MapCreate ReplaceDescriptors line counts per (owner, source site), both sides (target:
  # fn + script + line:col; non-target: owner tag + line:col); END drops it when its site has exactly 1 hit (mc_kept)
  mc = (mtype == "ReplaceDescriptors" && reason == "MapCreate")
  if (mc) { mck = ((!h || cf[h] == "") ? "U" SUBSEP (h ? ctag[h] : "NONE") : "T" SUBSEP cf[h] SUBSEP cp[h]) SUBSEP $7 ":" $8; MCS[mck]++ }

  # Any non-target instability (NONE, Builtin:*, non-target user:<fn>, or node:<fn>) -> UM (Q-SD-OWNER (a))
  if (!h || cf[h] == "") {
    if (ekx) {
      UM_LIST[++NUM] = "MAP_EK_UNKNOWN\t" (h ? ctag[h] : "NONE") "\t-"
    } else if (cls == "MAP_DEPRECATE" || cls == "MAP_NORMALIZE" || cls == "MAP_SLOW2FAST" || cls == "MAP_ELEM_DICT" || cls == "MAP_REPLACE") {
      ow = (h ? ctag[h] : "NONE")
      if (reason != "" && nkey != "") det = reason ":" nkey
      else if (reason != "") det = reason
      else if (nkey != "") det = nkey
      else det = "-"
      if (mc) { UMC_LIST[++NUMC] = cls "\t" ow "\t" det; UMC_K[NUMC] = mck }
      else UM_LIST[++NUM] = cls "\t" ow "\t" det
    }
    next
  }

  fn = cf[h]
  EXEC[fn] = 1
  if (ekx) NEK[fn] = 1
  if (cls == "") {
    tk = fn SUBSEP cp[h] SUBSEP $7 ":" $8 SUBSEP mtype SUBSEP nkey
    if (!(tk in TSEEN)) { TSEEN[tk] = 1; TCNT[fn]++ }
    if (inc_trans + 0 == 1) cls = "MAP_" toupper(mtype)
    else next
  }

  if (reason != "" && nkey != "") detail = reason ":" nkey
  else if (reason != "") detail = reason
  else if (nkey != "") detail = nkey
  else detail = "-"

  sk = fn SUBSEP cls SUBSEP cp[h] SUBSEP $7 ":" $8 SUBSEP detail
  if (mc) sk = sk SUBSEP "MapCreate"
  if (!(sk in MCNT)) {
    MORD[++NM] = sk
    MFN[NM] = fn; MCLS[NM] = cls; MLOC[NM] = cb[h] ":" $7 ":" $8; MDET[NM] = detail
    if (mc) MSITE[NM] = mck
  }
  MCNT[sk]++
  next
}
# 1.3.1 class-window (T-1) input rows (prototype 35402176 :1117-:1132, :1175-:1191), after the map rule so a map line
# pays no extra test. V8K (maj.min) comes ONLY from a v8-version row at log line 1 (Q-CW131-T2LINE1 (a)); any other
# placement or a non-numeric part -> "?" (cw_ident refuses it as not audited)
$1 == "v8-version" { V8K = (NR == 1 && $2 ~ /^[0-9]+$/ && $3 ~ /^[0-9]+$/) ? ($2 "." $3) : "?"; next }
$1 == "script-source" {
  last_cc = 0
  if (csi_n == NR - 1) csi_n = NR   # L5
  if (NF != 4 || $2 !~ /^[0-9]+$/) { failx("script-source does not parse"); next }
  u_norm = norm_esc_str($3)
  if (index(u_norm, "\n") > 0) { failx("a script name holds a line break"); next }   # L3
  sc_url[$2] = u_norm   # L2 needs the node: urls too
  if (substr($3, 1, 5) == "node:") next   # a node: script never holds a target: not stored
  # Blocker 4: conflicting duplicate script-source rows for one sid
  if (($2 in ss_seen) && (ss_raw[$2] != $4 || ss_url[$2] != u_norm)) { failx("conflicting script-source rows for sid " $2); next }
  ss_url[$2] = u_norm; ss_raw[$2] = $4; ss_seen[$2] = 1
  next
}
# L2: code-creation $7 is "<name> <script>:L:C", so a function NAMED "<fn> /a" reads as <fn>. The script url tells: what
# follows <fn> then ends with a space and the url, or the url is no path (eval, new Function: "<unknown>").
# Any other mismatch is left alone (CW40, CW43). csi_f, not last_cc: the first function of a script is logged before its
# script-source row
# Blocker 3: accept code-source-info ONLY when directly tied to last_cc (the target code-creation just before it)
$1 == "code-source-info" {
  if (csi_f != "" && csi_n == NR - 1 && $2 == csi_a && ($3 in sc_url)) {
    u_tail = " " sc_url[$3]; sub(/:[0-9]+:[0-9]+$/, "", csi_u); u_norm = norm_esc_str(csi_u)
    if ((length(u_norm) >= length(u_tail) && substr(u_norm, length(u_norm) - length(u_tail) + 1) == u_tail) || (substr(u_tail, 2, 1) != "/" && substr(u_tail, 2, 8) != "file:///")) {
      failx("a function name looks like " csi_f " and a script path"); next
    }
  }
  if (last_cc > 0 && $2 == cc_addr[last_cc]) {
    if (NF < 5 || $3 !~ /^[0-9]+$/ || $4 !~ /^[0-9]+$/ || $5 !~ /^[0-9]+$/) { failx("code-source-info does not parse"); next }
    if (!cc_has_csi[last_cc]) {
      cc_has_csi[last_cc] = 1; cc_sid[last_cc] = $3; cc_s[last_cc] = $4 + 0; cc_e[last_cc] = $5 + 0
    } else if (cc_sid[last_cc] != $3 || cc_s[last_cc] != $4 + 0 || cc_e[last_cc] != $5 + 0) {
      failx("conflicting code-source-info rows for " $2); next
    }
  }
  # L5: a function name stands raw in $7, so it can close its own row and add whole rows (a compile of <fn>). V8 writes this
  # row directly after its code-creation, and the row of the real function still comes after the added ones
  if (csi_n != NR - 1 || $2 != csi_a) failx("code-source-info does not follow its code-creation")
  next
}
# L5: V8 can write heap rows in between; a name never ends in a whole one, V8 adds the script and the address to it
$1 == "new" || $1 == "delete" { if (csi_n == NR - 1 && $0 ~ /^(new|delete),[A-Za-z]+,0x[0-9a-fA-F]+(,[0-9]+)?$/) csi_n = NR; next }
$1 in EV { next }
{ failx("unknown event " safe($1)) }
END {
  for (i = 1; i <= NF_N; i++) {
    f = FNS[i]
    if (f in COMP) print "K " f
    if (f in EXEC) print "R " f
    if (f in TCNT) printf "T %s\t%d\n", f, TCNT[f]
    if (f in NEK) print "N " f
    if (LN[f] >= 2) { cw_r = cw_ident(f); if (cw_r != "") printf "A %s\t%s\n", f, cw_r }
  }
  for (i = 1; i <= NM; i++) {
    sk = MORD[i]
    if ((i in MSITE) && !mc_kept(MSITE[i])) continue
    printf "M %s\t%s\t%s\t%s\t%d\n", MFN[i], MCLS[i], MLOC[i], MDET[i], MCNT[sk]
  }
  for (i = 1; i <= NUM; i++) {
    print "UM " UM_LIST[i]
  }
  # MapCreate UM lines come after the inline UM lines, in log order (every UM consumer, u_ms, sorts: order-free)
  for (i = 1; i <= NUMC; i++) {
    if (mc_kept(UMC_K[i])) print "UM " UMC_LIST[i]
  }
  if (NX > 0) {
    printf "X %s at log line %d%s\n", XW, XL, (NX > 1 ? " (+" (NX - 1) " more X line(s))" : "")
  }
}
'

# =============================================================================================
# PARSER 2: SHAPE_STDOUT_AWK (single-pass POSIX awk over regular-file stdout trace)
# =============================================================================================
# Fixes RECHECK N4 (Node 22/24 no-op LHS == RHS GEN), D6 (fold dual reason-pair), N1 (non-target
# user JS ELEM/GEN tracked in UE so unattributed/external delta guard prevents false SAME).
# shellcheck disable=SC2016
SHAPE_STDOUT_AWK='
function failx(why) { if (!NX++) { XW = why; XL = NR } }
function strip_frame(fr,   s) {
  if (fr !~ /\+[0-9]+$/) return ""
  s = fr
  sub(/\+[0-9]+$/, "", s)
  sub(/^new /, "", s)
  # S2: V8 writes o only before + / * and \047 only after them; anywhere else they belong to the name
  if (!sub(/^[~^]/, "", s)) sub(/^o?[+*]\047?/, "", s)
  return s
}
function split_at(s, why,   a) {
  # S1: "<frame>+<offset> at <script>" -> FR, LOC. V8 writes "+<offset> at " once: a second one is part of a name, and
  # nothing tells which. With none, the first " at " as before
  if (match(s, /\+[0-9]+ at /)) {
    a = RSTART + RLENGTH - 4
    if (substr(s, a + 4) ~ /\+[0-9]+ at /) { failx("frame text with two offsets"); return 0 }
  } else {
    a = index(s, " at ")
    if (a <= 1) { failx(why); return 0 }
  }
  FR = substr(s, 1, a - 1); LOC = substr(s, a + 4)
  return 1
}
function v8_pos(line, re, pos,   p) {
  # S1a: the frame starts right after V8 own reason text (re), not at the rightmost bracket: a function name can hold
  # one. Two such texts -> X (-1); none -> pos as found
  if (!match(line, re)) return pos
  p = RSTART + RLENGTH
  if (substr(line, p) ~ re) { failx("two frame brackets in one line"); return -1 }
  return p - 2
}
function norm_gen(p) {
  gsub(/Class\(0x[0-9a-fA-F]+\)/, "Class(0xADDR)", p)
  gsub(/\{symbol 0x[0-9a-fA-F]+\}/, "{symbol 0xADDR}", p)
  # Fold V8 dual reason-pair into one canonical core record (Q-SD-GEN-INIT (a), fixes D6):
  # preserves ` (+N maps)` deprecation counts while stripping redundant `(uninitialized field)`
  # and `(field type generalization)` suffixes printed on consecutive lines for 1 event.
  sub(/ \((uninitialized field|field type generalization)\)$/, "", p)
  return p
}
function is_noop_or_vnone(core,   m, from, to, pm) {
  # core shape: "<prop>:<FROM>-><TO>[ (+N maps)]". FROM / TO are parsed ANCHORED AT THE LINE END (D-B, Q-SD-GEN-INIT
  # (a)): V8 prints the property name raw, so a key such as `k:v{None;const}->` must never decide the test. No match
  # = never a no-op. A no-op is:
  # 1. the initial uninitialized literal boilerplate slot: FROM starts `v{None;` (Node 22/24/26/27)
  # 2. the Node 22 & Node 24 no-op boilerplate verification: FROM == TO (e.g. a:s{Any;const}->s{Any;const})
  if (!match(core, /:(c|[a-z]\{[^{}]*\})->[a-z]\{[^{}]*\}( \(\+[0-9]+ maps\))?$/)) return 0
  m = substr(core, RSTART + 1, RLENGTH - 1)
  pm = (m ~ / \(\+[0-9]+ maps\)$/)   # V8 built N new maps (MapUpdater::ConstructNewMap): a real change, even with FROM == TO
  sub(/ \(\+[0-9]+ maps\)$/, "", m)
  if (substr(m, 1, 3) == "c->") from = "c"
  else from = substr(m, 1, index(m, "}"))
  to = substr(m, length(from) + 3)
  if (substr(from, 1, 7) == "v{None;") return 1
  if (pm) return 0
  return (from == to)
}
function ext_owner(fr, loc,   b) {
  # a frame whose location is neither a file path nor <unknown> (D-A, Q-SD-OWNER (a)): node:<fn> for a node: location,
  # other:<fn> for every other one (evalmachine.<anonymous>, vm, data:); fn = the stripped frame, else the raw frame
  b = strip_frame(fr)
  if (b == "") b = fr
  return (substr(loc, 1, 5) == "node:" ? "node:" : "other:") b
}
function is_target(fn,   i) {
  for (i = 1; i <= NF_N; i++) if (FNS[i] == fn) return 1
  return 0
}
function loc_base(loc,   r) {
  r = loc
  sub(/.*\//, "", r)
  return r
}
function frame_pos(line, sep, lo,   i, n, c, a) {
  # the frame bracket of a trailing "...<sep>[<frame>]": the rightmost sep (lo = lowest start) whose bracket is empty or
  # whose text before the first " at " ends in +N; returns the index of the space before "[" (i + 1), 0 when none
  n = length(sep)
  for (i = length(line) - n; i >= lo; i--) {
    if (substr(line, i, n) != sep) continue
    c = substr(line, i + n, length(line) - i - n)
    if (c == "") return i + 1
    a = index(c, " at ")
    if (a > 1 && substr(c, 1, a - 1) ~ /\+[0-9]+$/) return i + 1
  }
  return 0
}
function is_opt(fr) { return (fr ~ /^(new )?o?[+*]/) }
function record_e(fn, kind, full_loc, detail, fr,   sk, ok, b) {
  # an optimized frame (marker + or *, with o / \047) prints offset 0 and line 1 of the script, not the site: its hits are
  # folded in END into the first interpreted site of the same fn / kind / detail; with none it is ONE site "<file>:opt"
  ok = fn SUBSEP kind SUBSEP detail
  if (is_opt(fr)) {
    if (!(ok in OCNT)) { OORD[++NO] = ok; OFN[NO] = fn; OKIND[NO] = kind; ODET[NO] = detail; b = loc_base(full_loc); sub(/:[0-9]+$/, ":opt", b); OLOC[NO] = b }
    OCNT[ok]++
    return
  }
  sk = fn SUBSEP kind SUBSEP full_loc SUBSEP detail
  if (!(sk in ECNT)) {
    EORD[++NE] = sk
    EFN[NE] = fn; EKIND[NE] = kind; ELOC[NE] = loc_base(full_loc); EDET[NE] = detail
    if (!(ok in EFIRST)) EFIRST[ok] = sk
  }
  ECNT[sk]++
}
BEGIN {
  NF_N = split(fns, FNS, ",")
  NX = 0; NE = 0; NUE = 0; NO = 0
  # what V8 writes right before the frame of a [generalizing] / [reconfiguring] line, its "[" included
  RE_G = "\\((uninitialized field|field type generalization|\\+[0-9]+ maps)\\) \\["
  RE_R = ": (kData|ACCESSORS), attrs: \\[[A-Z_]*\\] \\["
}
{ sub(/\r$/, "") }
# S3a: trace text behind other text on one line: a V8 line glued to driver output, or part of a name
substr($0, 2) ~ /\[generalizing\]|\[reconfiguring\]|elements transition \[/ { failx("trace text not at line start"); next }
/^elements transition / {
  if (index($0, "\t") > 0) { failx("elements transition line contains TAB"); next }
  line = $0
  lb = index(line, "[")
  rb = index(line, "] in ")
  if (lb != 21 || rb <= lb) { failx("malformed elements transition header"); next }
  kinds = substr(line, lb + 1, rb - lb - 1)
  if (kinds !~ /^[A-Z0-9_]+ -> [A-Z0-9_]+$/) { failx("malformed elements transition kinds"); next }

  rest = substr(line, rb + 5)
  forp = 0
  for (i = length(rest) - 7; i >= 2; i--) {
    if (substr(rest, i, 7) == " for 0x" && substr(rest, i + 7) ~ /^[0-9a-fA-F]+ </) { forp = i; break }
  }
  if (forp <= 1) { failx("malformed elements transition (missing for 0x)"); next }
  # S4: a line cut inside the constructor name
  if (substr(rest, forp) !~ /^ for 0x[0-9a-fA-F]+ <.*> from 0x[0-9a-fA-F]+ <.*> to 0x[0-9a-fA-F]+ <.*>$/) { failx("malformed elements transition (tail)"); next }
  fr_loc = substr(rest, 1, forp - 1)

  if (!split_at(fr_loc, "malformed elements transition (missing at)")) next
  fr = FR; loc = LOC

  if (loc == "<unknown>:<unknown>" || loc == "<unknown>") {
    bfr = strip_frame(fr)
    if (bfr == "") bfr = fr
    UE_LIST[++NUE] = "ELEM\t" bfr "\t" kinds
    next
  }
  if (substr(loc, 1, 1) != "/" && substr(loc, 1, 8) != "file:///") {
    UE_LIST[++NUE] = "ELEM\t" ext_owner(fr, loc) "\t" kinds
    next
  }
  if (loc !~ /:[0-9]+$/) { failx("malformed elements transition loc"); next }

  if (fr !~ /\+[0-9]+$/) { failx("malformed elements transition frame"); next }
  fn = strip_frame(fr)
  if (fn == "") fn = "<anon>"
  if (is_target(fn)) record_e(fn, "ELEM", loc, kinds, fr)
  else UE_LIST[++NUE] = "ELEM\tuser:" fn "\t" kinds
  next
}
/^\[generalizing\]/ {
  if (index($0, "\t") > 0) { failx("generalizing line contains TAB"); next }
  line = $0
  if (substr(line, length(line), 1) != "]") { failx("malformed generalizing line (no trailing ])"); next }
  pos = frame_pos(line, ") [", 15)
  if (pos == 0) for (i = length(line) - 1; i >= 15; i--) {
    if (substr(line, i, 2) == " [") { pos = i; break }
  }
  pos = v8_pos(line, RE_G, pos)
  if (pos < 0) next
  if (pos == 0) { failx("malformed generalizing line (missing frame bracket)"); next }
  payload = substr(line, 15, pos - 15)
  sub(/^ +/, "", payload)
  bracket = substr(line, pos + 2, length(line) - pos - 2)
  if (payload == "") { failx("malformed generalizing line (empty payload)"); next }

  core = norm_gen(payload)
  noop = is_noop_or_vnone(core)

  if (bracket == "") {
    if (!noop) UE_LIST[++NUE] = "GEN\t<runtime>\t" core
    next
  }
  if (!split_at(bracket, "malformed generalizing frame (missing at)")) next
  fr = FR; loc = LOC

  if (loc == "<unknown>:<unknown>" || loc == "<unknown>") {
    if (!noop) {
      bfr = strip_frame(fr)
      if (bfr == "") bfr = fr
      UE_LIST[++NUE] = "GEN\t" bfr "\t" core
    }
    next
  }
  if (substr(loc, 1, 1) != "/" && substr(loc, 1, 8) != "file:///") {
    if (!noop) UE_LIST[++NUE] = "GEN\t" ext_owner(fr, loc) "\t" core
    next
  }
  if (loc !~ /:[0-9]+$/) { failx("malformed generalizing loc"); next }

  if (fr !~ /\+[0-9]+$/) { failx("malformed generalizing frame"); next }
  fn = strip_frame(fr)
  if (fn == "") fn = "<anon>"

  if (is_target(fn)) {
    if (noop) {
      ik = fn SUBSEP loc SUBSEP core
      if (!(ik in ISEEN)) { ISEEN[ik] = 1; ICNT[fn]++ }
    } else {
      record_e(fn, "GEN", loc, core, fr)
    }
  } else if (!noop) {
    UE_LIST[++NUE] = "GEN\tuser:" fn "\t" core
  }
  next
}
/^\[reconfiguring\]/ {
  # "[reconfiguring]<name>: <kData|ACCESSORS>, attrs: [<attrs>] [<frame>]" (Map::PrintReconfiguration); the frame bracket
  # is found by the [generalizing] frame rule (frame_pos on "] ["), with no fallback: none = X
  if (index($0, "\t") > 0) { failx("reconfiguring line contains TAB"); next }
  line = $0
  if (substr(line, length(line), 1) != "]") { failx("malformed reconfiguring line (no trailing ])"); next }
  pos = v8_pos(line, RE_R, frame_pos(line, "] [", 16))
  if (pos < 0) next
  if (pos == 0) { failx("malformed reconfiguring line (missing frame bracket)"); next }
  core = substr(line, 16, pos - 16)
  gsub(/\{symbol 0x[0-9a-fA-F]+\}/, "{symbol 0xADDR}", core)
  if (core !~ /: (kData|ACCESSORS), attrs: \[[A-Z_]*\]$/) { failx("malformed reconfiguring line (payload)"); next }
  bracket = substr(line, pos + 2, length(line) - pos - 2)
  if (bracket == "") { UE_LIST[++NUE] = "RECONF\t<runtime>\t" core; next }
  if (!split_at(bracket, "malformed reconfiguring frame (missing at)")) next
  fr = FR; loc = LOC
  if (loc == "<unknown>:<unknown>" || loc == "<unknown>") {
    bfr = strip_frame(fr)
    if (bfr == "") bfr = fr
    UE_LIST[++NUE] = "RECONF\t" bfr "\t" core
    next
  }
  if (substr(loc, 1, 1) != "/" && substr(loc, 1, 8) != "file:///") { UE_LIST[++NUE] = "RECONF\t" ext_owner(fr, loc) "\t" core; next }
  if (loc !~ /:[0-9]+$/) { failx("malformed reconfiguring loc"); next }
  if (fr !~ /\+[0-9]+$/) { failx("malformed reconfiguring frame"); next }
  fn = strip_frame(fr)
  if (fn == "") fn = "<anon>"
  if (is_target(fn)) record_e(fn, "RECONF", loc, core, fr)
  else UE_LIST[++NUE] = "RECONF\tuser:" fn "\t" core
  next
}
# S3b: a line with no head that ends as one of the three V8 lines does: the rest of a line a name (or the driver) broke
$0 ~ (RE_G ".*\\]$") || $0 ~ (RE_R ".*\\]$") || /\+[0-9]+ at .*:([0-9]+|<unknown>)\]$/ || / from 0x[0-9a-fA-F]+ <.*> to 0x[0-9a-fA-F]+ <.*>$/ { failx("the rest of a broken trace line") }
END {
  for (i = 1; i <= NF_N; i++) {
    f = FNS[i]
    if (f in ICNT) printf "I %s\t%d\n", f, ICNT[f]
  }
  for (i = 1; i <= NO; i++) if (OORD[i] in EFIRST) ECNT[EFIRST[OORD[i]]] += OCNT[OORD[i]]
  for (i = 1; i <= NE; i++) {
    sk = EORD[i]
    printf "E %s\t%s\t%s\t%s\t%d\n", EFN[i], EKIND[i], ELOC[i], EDET[i], ECNT[sk]
  }
  for (i = 1; i <= NO; i++) if (!(OORD[i] in EFIRST)) printf "E %s\t%s\t%s\t%s\t%d\n", OFN[i], OKIND[i], OLOC[i], ODET[i], OCNT[OORD[i]]
  for (i = 1; i <= NO; i++) printf "O %s\t%s\t%s\n", OFN[i], OKIND[i], ODET[i]   # presence of an optimized-frame hit per key, not count
  for (i = 1; i <= NUE; i++) {
    print "UE " UE_LIST[i]
  }
  if (NX > 0) {
    printf "X %s at out line %d%s\n", XW, XL, (NX > 1 ? " (+" (NX - 1) " more X line(s))" : "")
  }
}
'

# =============================================================================================
# RECORD EXTRACTORS, JUDGE, AND DIFF_FN (space-formatted, 0 raw TABs, lib/nullctl.sh pattern)
# =============================================================================================
s_ms() { # combined_recs fn (null control: keeps loc; also the optimized-frame key set)
  printf '%s\n' "$1" | awk -v fn="$2" '
    BEGIN { FS = "\t"; pm = "M " fn "\t"; pe = "E " fn "\t"; po = "O " fn "\t" }
    substr($0, 1, length(pm)) == pm { printf "*\t%s  %s  %s\n", $2, $3, $4 }
    substr($0, 1, length(pe)) == pe { printf "*\t%s  %s  %s\n", $2, $3, $4 }
    substr($0, 1, length(po)) == po { printf "*\t%s  optimized-frame  %s\n", $2, $3 }
  ' | multiset
}

o_ms() { # combined_recs fn (the SET of fn / kind / detail keys with optimized-frame hits)
  printf '%s\n' "$1" | awk -v fn="$2" '
    BEGIN { FS = "\t"; po = "O " fn "\t" }
    substr($0, 1, length(po)) == po { printf "*\t%s  %s  %s  optimized-frame\n", fn, $2, $3 }
  ' | multiset
}

i_ms() { # combined_recs fn (the SET of fn / kind / detail keys with >= 1 interpreted hit: an E site whose loc is not the
  # "<file>:opt" fold site of an optimized-only key -- a real loc is loc_base "<base>:<digits>", never ":opt")
  printf '%s\n' "$1" | awk -v fn="$2" '
    BEGIN { FS = "\t"; pe = "E " fn "\t" }
    substr($0, 1, length(pe)) == pe && $3 !~ /:opt$/ && !seen[$2, $4]++ { printf "*\t%s  %s  %s  interpreted\n", fn, $2, $4 }
  ' | multiset
}

v_ms() { # combined_recs fn (cross-side diff: strips loc, 0 raw TABs in display key)
  printf '%s\n' "$1" | awk -v fn="$2" '
    BEGIN { FS = "\t"; pm = "M " fn "\t"; pe = "E " fn "\t" }
    substr($0, 1, length(pm)) == pm { printf "*\t%s  %s  %s\n", fn, $2, $4 }
    substr($0, 1, length(pe)) == pe { printf "*\t%s  %s  %s\n", fn, $2, $4 }
  ' | multiset
}

u_ms() { # combined_recs (whole-process unattributed / non-target instability multiset, 0 raw TABs)
  printf '%s\n' "$1" | awk '
    BEGIN { FS = "\t" }
    /^UM / { printf "*\tUNATTR  %s  %s  %s\n", substr($1, 4), $2, $3 }
    /^UE / { printf "*\tUNATTR  %s  %s  %s\n", substr($1, 4), $2, $3 }
  ' | multiset
}

exec_state() { # combined_recs fn -> "<compiled_flag> <executed_flag>"
  printf '%s\n' "$1" | awk -v fn="$2" '
    BEGIN { FS = "\t"; wk = "K " fn; wr = "R " fn; pe = "E " fn "\t"; pi = "I " fn "\t"; c = 0; e = 0 }
    $0 == wk { c = 1 }
    $0 == wr { e = 1 }
    substr($0, 1, length(pe)) == pe { e = 1 }
    substr($0, 1, length(pi)) == pi { e = 1 }
    END { print c, e }
  '
}

count_instab() {
  printf '%s\n' "$1" | awk -v fn="$2" '
    BEGIN { FS = "\t"; pm = "M " fn "\t"; pe = "E " fn "\t" }
    substr($0, 1, length(pm)) == pm || substr($0, 1, length(pe)) == pe { n++ }
    END { print n + 0 }
  '
}

reported_fn_meta() {
  printf '%s\n' "$1" | awk -v fn="$2" '
    BEGIN { FS = "\t"; pt = "T " fn "\t"; pi = "I " fn "\t"; tr = 0; li = 0 }
    substr($0, 1, length(pt)) == pt { tr = $2 + 0 }
    substr($0, 1, length(pi)) == pi { li = $2 + 0 }
    END { print tr, li }
  '
}

# judge_side FN MSDIR SIDE: checks driver rc, log integrity, global X, lib/nullctl.sh file cmp -s,
# AND execution guard on EVERY run 1..N (fixes RECHECK D12 where guard checked run 1 only!).
judge_side() {
  local fn="$1" msdir="$2" side="$3" n i x f1 fk dl st comp ran safe_fn cw
  JV=NO-VERDICT; JWHY=""
  n=${#JRC[@]}
  for ((i = 0; i < n; i++)); do
    if [[ "${JRC[$i]}" != 0 ]]; then JWHY="driver exited ${JRC[$i]} in run $((i + 1))"; return 0; fi
    if [[ -n "${JLOG[$i]}" ]]; then JWHY="${JLOG[$i]} in run $((i + 1))"; return 0; fi
  done
  for ((i = 0; i < n; i++)); do
    x=$(printf '%s\n' "${JREC[$i]}" | awk '/^X / && !n++ { print substr($0, 3) }')
    if [[ -n "$x" ]]; then JWHY="unreadable shape trace in run $((i + 1)): $x"; return 0; fi
  done
  # Q-B103-SD-D5 (a): a Transition of fn whose from or to map has no map-details line (MAP_AWK's N record) hides its
  # elements kind: per run, pure bash (no spawn). 1.3.1 class-window: the A record `A <fn><TAB><reason>` is a T-1
  # refusal; its reason is appended in parentheses (Q-CW-OUT (a)), read by parameter expansion (no spawn)
  for ((i = 0; i < n; i++)); do
    case $'\n'"${JREC[$i]}"$'\n' in
      *$'\n'"A $fn"$'\t'*) cw=$'\n'"${JREC[$i]}"$'\n'; cw=${cw#*$'\n'"A $fn"$'\t'}; cw=${cw%%$'\n'*}
        JWHY="ambiguous target function '$fn' defined at >1 location in run $((i + 1)) ($cw)"; return 0 ;;
      *$'\n'"N $fn"$'\n'*) JWHY="elements kind unknown for a Transition in '$fn' (no map-details line) in run $((i + 1))"; return 0 ;;
    esac
  done
  safe_fn=${fn// /_}
  f1="$msdir/$safe_fn.$side.1.txt"
  s_ms "${JREC[0]}" "$fn" >"$f1"
  for ((i = 1; i < n; i++)); do
    fk="$msdir/$safe_fn.$side.$((i + 1)).txt"
    s_ms "${JREC[$i]}" "$fn" >"$fk"
    if ! cmp -s "$f1" "$fk"; then
      dl=$(awk "$MSDIFF_AWK" "$f1" "$fk" | sort -k3 \
        | awk -v k="$((i + 1))" '{ n++; if (n == 1) { l = $0; sub(/^  before=[0-9]+ after=[0-9]+  /, "", l); a = $1; b = $2
            sub(/^before=/, "", a); sub(/^after=/, "", b); f = "run 1 x" a " | run " k " x" b "  " l } }
          END { printf "%d record(s) differ, first: %s", n, f }')
      JWHY="null control: run $((i + 1)) differs from run 1 ($dl)"; return 0
    fi
  done
  # D12 fix: verify execution evidence on EVERY run 1..N, not just run 1!
  for ((i = 0; i < n; i++)); do
    st=$(exec_state "${JREC[$i]}" "$fn")
    comp=${st%% *}; ran=${st#* }
    if [[ "$ran" != 1 ]]; then
      if [[ "$comp" == 1 ]]; then
        JWHY="compiled (~ or ^) only with 0 attributed map/shape events and 0 optimizing compiles for '$fn' in run $((i + 1)) (warm up more until optimizing compile, or function was never called)"
      else
        JWHY="no execution evidence for '$fn' in run $((i + 1)) (no such name or never called)"
      fi
      return 0
    fi
  done
  JV=OK
}

unattr_nullctl() { # msdir side (reads JREC[])
  local msdir="$1" side="$2" n=${#JREC[@]} i f1 fk
  f1="$msdir/_unattr.$side.1.txt"
  u_ms "${JREC[0]}" >"$f1"
  for ((i = 1; i < n; i++)); do
    fk="$msdir/_unattr.$side.$((i + 1)).txt"
    u_ms "${JREC[$i]}" >"$fk"
    if ! cmp -s "$f1" "$fk"; then
      echo "unattributed/external instability varied between run 1 and run $((i + 1))"
      return 0
    fi
  done
  echo ""
}

compute_unattr_diff() { # msdir (reads REB[], REA[]; sets UNATTR_DIFF)
  local msdir="$1" ucb uca
  JREC=("${REB[@]}"); ucb=$(unattr_nullctl "$msdir" before)
  JREC=("${REA[@]}"); uca=$(unattr_nullctl "$msdir" after)
  UNATTR_DIFF=""
  if [[ -n "$ucb" ]]; then
    UNATTR_DIFF="before: $ucb"
  elif [[ -n "$uca" ]]; then
    UNATTR_DIFF="after: $uca"
  else
    u_ms "${REB[0]}" >"$msdir/_unattr.b1.txt"
    u_ms "${REA[0]}" >"$msdir/_unattr.a1.txt"
    if ! cmp -s "$msdir/_unattr.b1.txt" "$msdir/_unattr.a1.txt"; then
      UNATTR_DIFF=$(awk "$MSDIFF_AWK" "$msdir/_unattr.b1.txt" "$msdir/_unattr.a1.txt" | sort -k3)
    fi
  fi
}

# diff_fn FN MSDIR: judges both sides, compares V multisets, enforces unattributed-delta guard
# on SAME (sets FV and folds into VERDICT). Extracted so --self-test tests it directly (N5 fix!).
diff_fn() {
  local fn="$1" msdir="$2" VB VA WB WA NB NA MSB MSA MB MA l OSB="" OSA="" ISB="" ISA=""
  JRC=("${RCB[@]}"); JLOG=("${LGB[@]}"); JREC=("${REB[@]}"); judge_side "$fn" "$msdir" before; VB=$JV; WB=$JWHY
  JRC=("${RCA[@]}"); JLOG=("${LGA[@]}"); JREC=("${REA[@]}"); judge_side "$fn" "$msdir" after;  VA=$JV; WA=$JWHY
  if [[ "$VB" == NO-VERDICT || "$VA" == NO-VERDICT ]]; then
    FV=NO-VERDICT
    [[ "$VB" != NO-VERDICT ]] || say "  $fn: NO-VERDICT -- before: $WB"
    [[ "$VA" != NO-VERDICT ]] || say "  $fn: NO-VERDICT -- after: $WA"
  else
    NB=$(count_instab "${REB[0]}" "$fn"); NA=$(count_instab "${REA[0]}" "$fn")
    MSB=$(v_ms "${REB[0]}" "$fn"); MSA=$(v_ms "${REA[0]}" "$fn")
    # C-23 tier-up guard, ONLY on a would-be SAME (interpreted multisets equal), before the unattributed guard
    [[ "$MSB" != "$MSA" ]] || { OSB=$(o_ms "${REB[0]}" "$fn"); OSA=$(o_ms "${REA[0]}" "$fn"); }
    [[ "$MSB" != "$MSA" ]] || { ISB=$(i_ms "${REB[0]}" "$fn"); ISA=$(i_ms "${REA[0]}" "$fn"); }   # Q-B111-FOLDSAME
    if [[ "$MSB" == "$MSA" && "$OSB" != "$OSA" ]]; then
      FV=NO-VERDICT
      say "  $fn: NO-VERDICT -- tier-up differs (optimized-frame key set):"
      while IFS= read -r l; do say "$l"; done < <(awk "$MSDIFF_AWK" <(printf '%s\n' "$OSB") <(printf '%s\n' "$OSA") | sort -k3)
    elif [[ "$MSB" == "$MSA" && "$ISB" != "$ISA" ]]; then
      FV=NO-VERDICT
      say "  $fn: NO-VERDICT -- tier-up differs (interpreted key set):"
      while IFS= read -r l; do say "$l"; done < <(awk "$MSDIFF_AWK" <(printf '%s\n' "$ISB") <(printf '%s\n' "$ISA") | sort -k3)
    elif [[ "$MSB" == "$MSA" ]]; then
      if [[ -n "$UNATTR_DIFF" ]]; then
        FV=NO-VERDICT
        say "  $fn: NO-VERDICT -- attributed sites identical (before $NB | after $NA), but unattributed/external shape instability differs:"
        while IFS= read -r l; do say "    $l"; done <<< "$UNATTR_DIFF"
      else
        FV=SAME
        say "  $fn: SAME -- identical shape-instability multiset (before $NB | after $NA site(s))"
      fi
    else
      FV=DIFF
      say "  $fn: DIFF -- shape-instability multiset differs (before $NB | after $NA site(s))"
      while IFS= read -r l; do say "$l"; done < <(awk "$MSDIFF_AWK" <(printf '%s\n' "$MSB") <(printf '%s\n' "$MSA") | sort -k3)
      if [[ "$UNATTR_DIFF" != "" ]]; then   # (not the -n spelling of the SAME branch: its line stays unique)
        say "    REPORTED unattributed/external shape instability also differs (not in the verdict; an instability may have moved to or from a non-target owner):"
        while IFS= read -r l; do say "    $l"; done <<< "$UNATTR_DIFF"
      fi
    fi
    MB=$(reported_fn_meta "${REB[0]}" "$fn"); MA=$(reported_fn_meta "${REA[0]}" "$fn")
    say "    REPORTED normal-transitions: before=${MB%% *} after=${MA%% *}  boilerplate-noop-inits: before=${MB#* } after=${MA#* }"
  fi
  VERDICT=$(worst "$VERDICT" "$FV")
}

# =============================================================================================
# SINGLE TRACE RUNNER
# =============================================================================================
# WHY `--no-sparkplug` (fixes Node 22.23.5 exit 133 SIGTRAP crash while keeping `--no-node-snapshot`!):
#   On Node 22 (V8 12.4), `--trace-generalization` inside a Sparkplug (CodeKind::BASELINE) frame
#   hits `Check failed: kind(isolate) != CodeKind::BASELINE` in AbstractCode::SourceStatementPosition.
#   Adding `--no-sparkplug` achieves rc=0 AND 0 unresolved non-zero map pcs across Node 22/24/26/27.
TRACE_FLAGS=(
  --log-maps
  --trace-elements-transitions
  --trace-generalization
  --no-sparkplug
  --no-concurrent-recompilation
  --no-concurrent-sparkplug
  --no-node-snapshot
)
PROBE_ENV=(env -u NODE_OPTIONS -u NODE_V8_COVERAGE -u NODE_COMPILE_CACHE -u NODE_REDIRECT_WARNINGS)

RUN_RC=0; RUN_LOG=""; RUN_REC=""
run_side() { # side dir base k
  local rd="$RUNROOT/$1" lf outf n rc=0 ar1=0 ar2=0 rd_esc rec1="" rec2=""
  local -a LF
  outf="$rd/run.$4.out"
  rd_esc=${rd//%/%%}
  ( cd "$2" && exec "${PROBE_ENV[@]}" "$NODE_RES" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} "${TRACE_FLAGS[@]}" "--logfile=$rd_esc/run.log" "./$3" ) \
    >"$outf" 2>&1 <&0 &
  drv_wait; rc=$DRV_RC
  RUN_RC=$rc; RUN_LOG=""; RUN_REC=""
  shopt -s nullglob; LF=("$rd"/isolate-0x*-*-run.log); shopt -u nullglob
  if [[ ${#LF[@]} -eq 0 ]]; then RUN_LOG="no map log (no isolate-0x*-*-run.log written)"; return 0; fi
  if [[ ${#LF[@]} -gt 1 ]]; then RUN_LOG="another isolate or process logged (${#LF[@]} isolate-0x*-*-run.log files)"; return 0; fi
  lf="$rd/run.$4.log"
  mv -f "${LF[0]}" "$lf" || die "cannot rename ${LF[0]} to $lf"
  n=$(grep -a -c '^v8-version,' "$lf" || true)
  if [[ "$n" != 1 ]]; then RUN_LOG="the map log holds $n v8-version line(s), want 1"; return 0; fi
  if ! tr -d '\000' <"$lf" | cmp -s - "$lf"; then RUN_LOG="a NUL byte in the map log"; return 0; fi
  if [[ "$(tail -c 1 "$lf"; printf x)" != $'\nx' ]]; then RUN_LOG="the map log has no final newline"; return 0; fi
  if ! tr -d '\000' <"$outf" | cmp -s - "$outf"; then RUN_LOG="a NUL byte in stdout trace"; return 0; fi

  rec1=$(awk -v fns="$FNLIST" -v inc_trans="$INC_TRANS" "$MAP_AWK" "$lf") || ar1=$?
  if [[ $ar1 != 0 ]]; then RUN_LOG="MAP_AWK exited $ar1"; return 0; fi
  rec2=$(awk -v fns="$FNLIST" "$SHAPE_STDOUT_AWK" "$outf") || ar2=$?
  if [[ $ar2 != 0 ]]; then RUN_LOG="SHAPE_STDOUT_AWK exited $ar2"; return 0; fi
  RUN_REC="$rec1"$'\n'"$rec2"
}

# =============================================================================================
# --self-test: canned traces + diff_fn + unattr guard + N1/N4/N5/N6/D8/D9/D11/D12 + D-A / D-B / D5 / version gate checks,
# and fake-node end-to-end rows (e2e, argv, --out and need() refusals, sparkplug refusals; rows 41-44 replay a real
# node 22 / 24 / 26 / 27 capture excerpt)
# =============================================================================================
self_test() {
  local oks=0 fails=0 H L1 L2 L3 L4 OUT1 OUT2 old msdir
  local -a JRC JLOG JREC RCB RCA LGB LGA REB REA
  local JV="" JWHY="" FV="" VERDICT="" UNATTR_DIFF="" REPORT=/dev/null
  # an INT / TERM / HUP while mktemp runs and until the EXIT trap below is chained is only NOTED, so the new dir is
  # always named and covered by that trap before a die can run (Q-B105-MKSIG); then the shared trap (lib/prologue.sh)
  # is armed again and a noted signal dies here through it; the EXIT trap removes the dir
  SD_ST_SIG=""; trap 'SD_ST_SIG=INT' INT; trap 'SD_ST_SIG=TERM' TERM; trap 'SD_ST_SIG=HUP' HUP
  ST_D=$(mktemp -d "${TMPDIR:-/tmp}/sd-st.XXXXXX") || ST_D=""
  if [[ -z "$ST_D" ]]; then sig_arm; [[ -z $SD_ST_SIG ]] || _sig "$SD_ST_SIG"; echo "FAIL self-test: mktemp -d"; return 1; fi
  # the temp dir goes on every exit path: this trap saves $?, turns set -e off FIRST (so neither a failing rm nor restoring
  # a non-zero $? can cut the trap short), removes the dir, then runs the script's own EXIT trap with $? restored
  eval "set -- $(trap -p EXIT)"; old=${3:-}
  # shellcheck disable=SC2064
  trap "st_rc=\$?; set +e; rm -rf \"\$ST_D\"; (exit \$st_rc); $old" EXIT
  sig_arm; [[ -z $SD_ST_SIG ]] || _sig "$SD_ST_SIG"
  msdir="$ST_D/ms"; mkdir "$msdir"
  check() {
    if [[ "$2" == "$3" ]]; then oks=$((oks + 1)); echo "ok $1"
    else fails=$((fails + 1)); echo "FAIL $1: got [$2] want [$3]"
    fi
  }
  mrec() { printf '%s\n' "$2" | awk -v fns="$1" -v inc_trans="${3:-0}" "$MAP_AWK" | tr '\t\n' '|;'; }
  srec() { printf '%s\n' "$2" | awk -v fns="$1" "$SHAPE_STDOUT_AWK" | tr '\t\n' '|;'; }

  IFS= read -r -d '' H <<'EOF' || true
v8-version,14,6,202,34,-node.28,0
v8-platform,macos,macos
code-creation,Builtin,3,100,0x100000000,512,ReflectDeleteProperty
code-creation,JS,10,200,0x200000000,64,clean file:///w/d.mjs:1:1,0x300000001,~
code-creation,JS,10,210,0x200000500,64,uncalled file:///w/d.mjs:5:1,0x300000005,~
code-creation,JS,11,215,0x200000600,88,uncalled file:///w/d.mjs:5:1,0x300000005,^
code-creation,JS,13,300,0x200001000,256,optDel file:///w/d.mjs:10:1,0x300000002,*
code-creation,JS,10,400,0x200002000,64,dictArr file:///w/d.mjs:20:1,0x300000003,~
code-creation,JS,10,450,0x200003000,64,helperDel file:///w/d.mjs:30:1,0x300000004,~
EOF
  H=${H%$'\n'}

  # Test 1: clean fn -> K+R+T; compiled-but-uncalled (~ and ^) -> K only (no R)
  # (SPEC-1.2.0 A7, Q-B104-L1D5: maps 0x101 / 0x102 get map-details lines of the same elements kind, so the Transition
  # is a normal T and not a D5 N record; canned/unit/L1.log keeps the prototype's input without them)
  L1="$H"$'\n''map-details,218,0x101,type: JS_OBJECT_TYPE\n - elements kind: HOLEY_ELEMENTS\n'
  L1="$L1"$'\n''map-details,219,0x102,type: JS_OBJECT_TYPE\n - elements kind: HOLEY_ELEMENTS\n'
  L1="$L1"$'\n''map,Transition,220,0x101,0x102,0x200000010,2,5,,x'
  check "MAP_AWK: clean mono fn -> K+R+T; compiled-but-uncalled (~ and ^) -> K only (no R)" \
    "$(mrec 'clean,uncalled' "$L1")" "K clean;R clean;T clean|1;K uncalled;"

  # Test 2: TurboFan pc allowed + Normalize collapse + Builtin:ReflectDeleteProperty + NONE pc=0 + N1 non-target user:helperDel -> UM!
  L2="$H"$'\n''map,Normalize,310,0x201,0x202,0x200001040,12,3,DeletingProperty,'
  L2="$L2"$'\n''map,NormalizeCached,320,0x201,0x202,0x200001040,12,3,DeletingProperty,'
  L2="$L2"$'\n''map,NormalizeCached,330,0x201,0x202,0x100000040,0,-1,DeletingProperty,'
  L2="$L2"$'\n''map,Normalize,340,0x201,0x202,0x000000000000,-1,-1,DeletingProperty,'
  L2="$L2"$'\n''map,Normalize,350,0x201,0x202,0x200003010,30,10,DeletingProperty,'
  check "MAP_AWK (N1 + N5 NONE-owner): Builtin:ReflectDeleteProperty + NONE + user:helperDel all -> UM" \
    "$(mrec optDel "$L2")" \
    "K optDel;R optDel;M optDel|MAP_NORMALIZE|d.mjs:12:3|DeletingProperty|2;UM MAP_NORMALIZE|Builtin:ReflectDeleteProperty|DeletingProperty;UM MAP_NORMALIZE|NONE|DeletingProperty;UM MAP_NORMALIZE|user:helperDel|DeletingProperty;"

  # Test 3: HOLEY -> DICTIONARY_ELEMENTS detected via map-details; benign Symbol() stays normal T
  L3="$H"
  L3="$L3"$'\n''map-details,405,0x301,type: JS_ARRAY_TYPE\n - elements kind: HOLEY_ELEMENTS\n'
  L3="$L3"$'\n''map-details,406,0x302,type: JS_ARRAY_TYPE\n - elements kind: DICTIONARY_ELEMENTS\n'
  L3="$L3"$'\n''map,Transition,410,0x301,0x302,0x200002010,22,7,,symbol(hash 28443365)'
  L4="$H"
  L4="$L4"$'\n''map-details,405,0x401,type: JS_OBJECT_TYPE\n - elements kind: HOLEY_ELEMENTS\n'
  L4="$L4"$'\n''map-details,406,0x402,type: JS_OBJECT_TYPE\n - elements kind: HOLEY_ELEMENTS\n'
  L4="$L4"$'\n''map,Transition,410,0x401,0x402,0x200002010,22,7,,symbol(hash 31e214e3)'
  check "MAP_AWK: HOLEY->DICTIONARY_ELEMENTS -> MAP_ELEM_DICT; benign Symbol() -> normal T" \
    "$(mrec dictArr "$L3")#$(mrec dictArr "$L4")" \
    "K dictArr;R dictArr;M dictArr|MAP_ELEM_DICT|d.mjs:22:7|HOLEY_ELEMENTS -> DICTIONARY_ELEMENTS|1;#K dictArr;R dictArr;T dictArr|1;"

  # Test 4: N4 + D6 + N1 in SHAPE_STDOUT_AWK:
  #   - Node 26 v{None} -> I (not E)
  #   - Node 22/24 no-op a:s{Any;const}->s{Any;const} -> I (not E)
  #   - Dual reason-pair for fieldGen folds into ONE E site (hits=2)!
  #   - Class(0xADDR) + {symbol 0xADDR} normalized
  #   - splice+1700 (Node 22 offset) -> UE ELEM|splice
  #   - non-target user fn `otherElem` -> UE ELEM|user:otherElem (N1)
  IFS= read -r -d '' OUT1 <<'EOF' || true
[generalizing]a:v{None;const}->s{Any;const} (uninitialized field) [~makeLit+18 at file:///w/s.mjs:4]
[generalizing]a:v{None;const}->s{Any;const} (field type generalization) [~makeLit+18 at file:///w/s.mjs:4]
[generalizing]a:s{Any;const}->s{Any;const} (uninitialized field) [~makeLit+11 at file:///w/s.mjs:4]
[generalizing]x:d{Any;const}->d{Any;mutable} (uninitialized field) [~fieldGen+7 at file:///w/s.mjs:9]
[generalizing]x:d{Any;const}->d{Any;mutable} (field type generalization) [~fieldGen+7 at file:///w/s.mjs:9]
[generalizing]child:h{Class(0x20f29521bc09);const}->h{Any;const} (field type generalization) [new ~Holder+2 at file:///w/s.mjs:18]
[generalizing]{symbol 0x3c473b527679}:h{Any;const}->h{Any;mutable} (field type generalization) [~fieldGen+15 at file:///w/s.mjs:10]
elements transition [PACKED_DOUBLE_ELEMENTS -> PACKED_ELEMENTS] in splice+1700 at <unknown>:<unknown> for 0x1111 <JSArray[4]> from 0x2222 <FixedDoubleArray[22]> to 0x3333 <FixedArray[22]>
elements transition [PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS] in ~otherElem+9 at file:///w/s.mjs:50 for 0x4444 <JSArray[3]> from 0x5555 <FixedArray[3]> to 0x6666 <FixedDoubleArray[3]>
EOF
  OUT1=${OUT1%$'\n'}
  check "SHAPE_STDOUT_AWK (N4+D6+N1): v{None} & Node22/24 s->s -> I; dual pair folded (hits=2); splice+1700 & user:otherElem -> UE" \
    "$(srec "makeLit,fieldGen,Holder" "$OUT1")" \
    "I makeLit|2;E fieldGen|GEN|s.mjs:9|x:d{Any;const}->d{Any;mutable}|2;E Holder|GEN|s.mjs:18|child:h{Class(0xADDR);const}->h{Any;const}|1;E fieldGen|GEN|s.mjs:10|{symbol 0xADDR}:h{Any;const}->h{Any;mutable}|1;UE ELEM|splice|PACKED_DOUBLE_ELEMENTS -> PACKED_ELEMENTS;UE ELEM|user:otherElem|PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS;"

  # Test 5: malformed stdout generalizing line -> X
  OUT2='[generalizing]broken line without bracket'
  check "SHAPE_STDOUT_AWK: malformed generalizing line -> X" \
    "$(srec Point "$OUT2")" "X malformed generalizing line (no trailing ]) at out line 1;"

  # Test 6: D12 guard checks EVERY run (run 1 has R, run 2 has K only -> NO-VERDICT!)
  local REC_R REC_K
  REC_R=$(printf '%s\n' "$L1" | awk -v fns="clean" -v inc_trans=0 "$MAP_AWK")
  REC_K="K clean"
  JRC=(0 0); JLOG=("" ""); JREC=("$REC_R" "$REC_R")
  judge_side clean "$msdir" g_ok
  check "guard: clean fn with R in runs 1..2 -> OK" "$JV" "OK"
  JRC=(0 0); JLOG=("" ""); JREC=("$REC_R" "$REC_K")
  judge_side clean "$msdir" g_r2
  check "D12 guard: run 1 R, run 2 K-only -> NO-VERDICT" "$JV:${JWHY% (*}" \
    "NO-VERDICT:compiled (~ or ^) only with 0 attributed map/shape events and 0 optimizing compiles for 'clean' in run 2"

  # Test 7: N5 headline fix! diff_fn upgrades SAME -> NO-VERDICT when UNATTR_DIFF non-empty (and stays SAME when empty)
  local REC_CLEAN="$REC_R"
  local REC_WITH_UM="$REC_R"$'\n'"UM MAP_NORMALIZE"$'\t'"Builtin:ReflectDeleteProperty"$'\t'"DeletingProperty"
  RCB=(0 0); RCA=(0 0); LGB=("" ""); LGA=("" "")
  REB=("$REC_CLEAN" "$REC_CLEAN"); REA=("$REC_CLEAN" "$REC_CLEAN")
  compute_unattr_diff "$msdir"
  VERDICT=SAME; diff_fn clean "$msdir" >/dev/null
  check "N5 diff_fn: clean vs clean (empty UNATTR_DIFF) -> SAME" "$VERDICT" "SAME"

  REB=("$REC_CLEAN" "$REC_CLEAN"); REA=("$REC_WITH_UM" "$REC_WITH_UM")
  compute_unattr_diff "$msdir"
  VERDICT=SAME; diff_fn clean "$msdir" >/dev/null
  check "N5 headline fix: attributed SAME + UM Builtin:ReflectDeleteProperty delta -> NO-VERDICT" "$VERDICT" "NO-VERDICT"

  # Test 8: N5 UE null-control check (run 1 UE != run 2 UE -> non-empty unattr_nullctl reason!)
  local REC_UE1="$REC_R"$'\n'"UE ELEM"$'\t'"splice"$'\t'"PACKED_DOUBLE_ELEMENTS -> PACKED_ELEMENTS"
  JREC=("$REC_CLEAN" "$REC_UE1")
  check "N5 UE nullctl: run 1 != run 2 UE -> flagged" "$(unattr_nullctl "$msdir" uetest)" \
    "unattributed/external instability varied between run 1 and run 2"

  # Test 9: D8 verbatim v8fl_ok allowlist checks
  V8FL_TAB=$'\nmaglev bool\nno-lazy bool\nlazy bool\nmax-inlined-bytecode-size int\nsparkplug-filter string\nlog-maps bool\n'
  local ok1=0 ok2=0 b1=0 b2=0 b3=0 b4=0 b5=0
  v8fl_ok --no-maglev && ok1=1
  v8fl_ok --max-inlined-bytecode-size=100 && ok2=1
  v8fl_ok --eval || b1=1
  v8fl_ok --inspect || b2=1
  v8fl_ok --unknown-flag || b3=1
  v8fl_ok --sparkplug-filter=x || b4=1
  v8fl_ok --log-maps || b5=1
  check "D8 v8fl_ok allowlist: valid flags accepted; node opts, unknown, string, log refused" \
    "$ok1$ok2$b1$b2$b3$b4$b5" "1111111"

  # Test 10: CLI refusals (N6 --fn 'mk,', D11 --fn=mk, D9 newline in driver path)
  local dummy="$ST_D/d.mjs"; printf '1;\n' >"$dummy"
  local rc=0 msg=""
  rc=0; msg=$(/bin/bash "$SELF" --fn "mk," "$dummy" "$dummy" 2>&1) || rc=$?
  check "N6: --fn 'mk,' trailing comma refused exit 2" "$rc:${msg%%$'\n'*}" "2:shape-diff: --fn must not have an empty entry"
  rc=0; msg=$(/bin/bash "$SELF" --fn= "$dummy" "$dummy" 2>&1) || rc=$?
  check "D11: --fn= empty refused exit 2" "$rc:${msg%%$'\n'*}" "2:shape-diff: --fn must not be empty"
  rc=0; msg=$(/bin/bash "$SELF" --fn=mk --runs=99 "$dummy" "$dummy" 2>&1) || rc=$?
  check "D11: --fn=mk and --runs=99 parsed cleanly via need()" "$rc:${msg%%$'\n'*}" "2:shape-diff: --runs must be 2..20, got '99'"
  local nldir="$ST_D/x"$'\n'"VERDICT SAME"
  mkdir -p "$nldir"; printf '1;\n' >"$nldir/d.mjs"
  rc=0; msg=$(/bin/bash "$SELF" --fn mk "$nldir/d.mjs" "$dummy" 2>&1) || rc=$?
  local forged=0; case "$msg" in *"VERDICT SAME"*) forged=1 ;; esac
  check "D9: newline in DRIVER path refused exit 2 with 0 forged lines" "$rc:$forged" "2:0"

  # Test 16: D-A (PLAN-SD-E A3): a stdout frame whose location is neither a file path nor <unknown> goes to UE as
  # node:<fn> / other:<fn>, never dropped; a target name (setMaxListeners) in such a frame is never E
  local DA DB1 DB2 DB3 DB4 DB5 M3B1 M3B2 D5 REC_D5 REC_D5C j21 nl=$'\n'
  IFS= read -r -d '' DA <<'EOF' || true
[generalizing]_maxListeners:h{Any;const}->t{Any;mutable} (field type generalization) [~setMaxListeners+20 at node:events:330]
elements transition [PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS] in ~helper+9 at node:internal/util:50 for 0x4444 <JSArray[3]> from 0x5555 <FixedArray[3]> to 0x6666 <FixedDoubleArray[3]>
[generalizing]p:s{Any;const}->d{Any;const} (field type generalization) [~vmFn+3 at evalmachine.<anonymous>:2]
EOF
  DA=${DA%$'\n'}
  check "D-A SHAPE_STDOUT_AWK: node: / evalmachine frames -> UE node:<fn> / other:<fn>, never dropped; a target name there is never E" \
    "$(srec 'mk,setMaxListeners' "$DA")" \
    "UE GEN|node:setMaxListeners|_maxListeners:h{Any;const}->t{Any;mutable};UE ELEM|node:helper|PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS;UE GEN|other:vmFn|p:s{Any;const}->d{Any;const};"

  # Test 17: D-B (PLAN-SD-E A4): FROM / TO are parsed anchored at the line end, one line per case
  DB1='[generalizing]k:v{None;const}->:d{Any;const}->d{Any;mutable} (field type generalization) [~mk+5 at file:///w/s.mjs:3]'
  DB2='[generalizing]plain:d{Any;const}->d{Any;mutable} (field type generalization) [~mk+5 at file:///w/s.mjs:3]'
  DB3='[generalizing]w:v{None;const}->s{Any;const} (uninitialized field) [~mk+5 at file:///w/s.mjs:3]'
  DB4='[generalizing]weird payload [~mk+5 at file:///w/s.mjs:3]'
  DB5='[generalizing]k:v{None;const}->d{Any;const}:d{Any;const}->d{Any;mutable} (field type generalization) [~mk+5 at file:///w/s.mjs:3]'
  check "D-B SHAPE_STDOUT_AWK: anchored FROM / TO: crafted key k:v{None;const}-> and plain -> E; a real v{None} init -> I; no arrow -> E" \
    "$(srec mk "$DB1")#$(srec mk "$DB2")#$(srec mk "$DB3")#$(srec mk "$DB4")#$(srec mk "$DB5")" \
    "E mk|GEN|s.mjs:3|k:v{None;const}->:d{Any;const}->d{Any;mutable}|1;#E mk|GEN|s.mjs:3|plain:d{Any;const}->d{Any;mutable}|1;#I mk|1;#E mk|GEN|s.mjs:3|weird payload|1;#E mk|GEN|s.mjs:3|k:v{None;const}->d{Any;const}:d{Any;const}->d{Any;mutable}|1;"

  # Test 18: M3b (PLAN-SD-E A5): the stdout non-target user GEN route
  M3B1='[generalizing]y:s{Any;const}->d{Any;const} (field type generalization) [~helperGen+4 at file:///w/s.mjs:40]'
  M3B2='[generalizing]z:s{Any;const}->s{Any;const} (uninitialized field) [~helperGen+4 at file:///w/s.mjs:41]'
  check "M3b SHAPE_STDOUT_AWK: a non-target user GEN -> UE GEN|user:<fn>; a non-target LHS==RHS no-op -> nothing" \
    "$(srec mk "$M3B1")#$(srec mk "$M3B2")" "UE GEN|user:helperGen|y:s{Any;const}->d{Any;const};#"

  # Test 19: Q-SD-TRANS (a): a normal Transition is a REPORTED T count by default; inc_trans=1 (--include-transitions) adds
  # an M MAP_TRANSITION record (the verdict reads it)
  check "Q-SD-TRANS MAP_AWK: normal Transition -> T only by default; --include-transitions (inc_trans=1) adds M MAP_TRANSITION" \
    "$(mrec 'clean,uncalled' "$L1")#$(mrec 'clean,uncalled' "$L1" 1)" \
    "K clean;R clean;T clean|1;K uncalled;#K clean;R clean;T clean|1;K uncalled;M clean|MAP_TRANSITION|d.mjs:2:5|x|1;"

  # Test 20: D5 (Q-B103-SD-D5 (a), Q-B105-D5ADD (a) additive; canned/unit/d5.log): a Transition in target dictArr whose TO
  # map has no map-details line, one in helperDel whose FROM map has none, one with NONE owner (pc 0) where neither has
  # one, and a control Transition in dictArr whose maps both have one (same kind)
  D5="$H"$'\n''map-details,405,0x501,type: JS_ARRAY_TYPE\n - elements kind: PACKED_SMI_ELEMENTS\n'
  D5="$D5"$'\n''map,Transition,410,0x501,0x502,0x200002010,22,7,,y'
  D5="$D5"$'\n''map,Transition,420,0x503,0x501,0x200003010,30,10,,z'
  D5="$D5"$'\n''map,Transition,430,0x504,0x505,0x000000000000,-1,-1,,w'
  D5="$D5"$'\n''map-details,440,0x506,type: JS_OBJECT_TYPE\n - elements kind: HOLEY_ELEMENTS\n'
  D5="$D5"$'\n''map-details,441,0x507,type: JS_OBJECT_TYPE\n - elements kind: HOLEY_ELEMENTS\n'
  D5="$D5"$'\n''map,Transition,450,0x506,0x507,0x200002020,23,3,,v'
  check "D5 MAP_AWK: a Transition with no map-details line for its from / to map -> the target keeps T and gains N; non-target / NONE -> UM MAP_EK_UNKNOWN" \
    "$(mrec dictArr "$D5")#$(mrec 'dictArr,helperDel' "$D5")" \
    "K dictArr;R dictArr;T dictArr|2;N dictArr;UM MAP_EK_UNKNOWN|user:helperDel|-;UM MAP_EK_UNKNOWN|NONE|-;#K dictArr;R dictArr;T dictArr|2;N dictArr;K helperDel;R helperDel;T helperDel|1;N helperDel;UM MAP_EK_UNKNOWN|NONE|-;"

  # Test 21: D5 judge: an N record in run 2 -> NO-VERDICT naming fn and run; the same records without N -> OK
  REC_D5=$(printf '%s\n' "$D5" | awk -v fns="dictArr" -v inc_trans=0 "$MAP_AWK")
  REC_D5C=${REC_D5//${nl}N dictArr/}
  JRC=(0 0); JLOG=("" ""); JREC=("$REC_D5C" "$REC_D5")
  judge_side dictArr "$msdir" g_d5; j21="$JV:$JWHY"
  JRC=(0 0); JLOG=("" ""); JREC=("$REC_D5C" "$REC_D5C")
  judge_side dictArr "$msdir" g_d5c
  check "D5 judge_side: an N record in run 2 -> NO-VERDICT 'elements kind unknown ... in run 2'; the same records without N -> OK" \
    "$j21#$JV" "NO-VERDICT:elements kind unknown for a Transition in 'dictArr' (no map-details line) in run 2#OK"

  # --- Tests 22-40: this script end to end on an embedded fake node (0 real node spawns; the ic-diff pattern). The fake
  # node appends its argv to $FAKE_LOG; exits 7 ("env leaked") if NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE or
  # NODE_REDIRECT_WARNINGS reached it; --version prints $FAKE_VER (default v26.8.2), or with FAKE_VER_RC set prints nothing
  # and exits $FAKE_VER_RC; --v8-options prints a synopsis, name / type pairs (maglev, sparkplug / always-sparkplug /
  # concurrent-sparkplug bool, sparkplug-filter string, max-inlined-bytecode-size int) and an empty line; else a
  # trace run in the driver's dir: exit 9 unless the last argument is a driver and --logfile is absolute; n = the number of
  # run.*.out files beside the --logfile path (run k counts k); copies ./map.<n>.log (else ./map.log) to
  # isolate-0x7508000000-<pid>-run.log beside it (the --logfile value expanded as V8 does: %% -> %, %p -> pid) and cats
  # ./out.<n>.txt (else ./out.txt); exit 8 when either is missing. A mktemp shim first on PATH logs each call ---
  local sd fk mk e o v NO DM DM2 TF
  sd=$(cd -- "$ST_D" && pwd); fk="$sd/fk"; mk="$sd/mk"; e="$sd/e2e"; o="$sd/o"
  mkdir -p "$fk" "$mk" "$e" "$o" "$sd/cwd" "$sd/tmp"
  { printf '#!%s\n' "$BASH"; cat <<'FAKE_EOF'
[ -z "${FAKE_LOG:-}" ] || printf '%s\n' "$*" >>"$FAKE_LOG"
if [ -n "${NODE_OPTIONS+x}${NODE_V8_COVERAGE+x}${NODE_COMPILE_CACHE+x}${NODE_REDIRECT_WARNINGS+x}" ]; then echo "env leaked"; exit 7; fi
case "${1:-}" in
  --version) if [ -n "${FAKE_VER_RC:-}" ]; then exit "$FAKE_VER_RC"; fi; printf '%s\n' "${FAKE_VER:-v26.8.2}"; exit 0 ;;
  --v8-options)
    printf '%s\n' 'Synopsis:' '  fake v8 options' \
      '  --maglev (enable the maglev optimizing compiler)' '        type: bool  default: --maglev' \
      '  --sparkplug (enable Sparkplug baseline compiler)' '        type: bool  default: --sparkplug' \
      '  --always-sparkplug (directly tier up to Sparkplug code)' '        type: bool  default: --no-always-sparkplug' \
      '  --concurrent-sparkplug (compile Sparkplug code in a background thread)' '        type: bool  default: --concurrent-sparkplug' \
      '  --sparkplug-filter (filter for Sparkplug baseline compiler)' '        type: string  default: --sparkplug-filter="*"' \
      '  --max-inlined-bytecode-size (maximum size of bytecode for a single inlining)' '        type: int  default: --max-inlined-bytecode-size=460' ''
    exit 0 ;;
esac
lf=""; drv=""
for a in "$@"; do case "$a" in --logfile=*) lf="${a#--logfile=}" ;; esac; drv="$a"; done
case "$drv" in ""|-*) echo "fake node: bad option: $drv" >&2; exit 9 ;; esac
case "$lf" in /*) ;; *) echo "fake node: no absolute --logfile" >&2; exit 9 ;; esac
lf="${lf//%%/@P@}"; lf="${lf//%p/$$}"; lf="${lf//@P@/%}"
n=0; for f in "$(dirname "$lf")"/run.*.out; do [ ! -e "$f" ] || n=$((n + 1)); done; [ "$n" -ge 1 ] || n=1
m=./map.log; [ ! -f "./map.$n.log" ] || m="./map.$n.log"
t=./out.txt; [ ! -f "./out.$n.txt" ] || t="./out.$n.txt"
if [ ! -f "$m" ] || [ ! -f "$t" ]; then echo "fake node: no $m or $t in $PWD" >&2; exit 8; fi
cp "$m" "$(dirname "$lf")/isolate-0x7508000000-$$-$(basename "$lf")" || exit 8
cat "$t"
FAKE_EOF
  } >"$fk/node"
  { printf '#!%s\n' "$BASH"; printf 'printf "%%s\\n" "$*" >>%q\n' "$sd/mk.log"; printf 'exec %q "$@"\n' "$(command -v mktemp)"; } >"$mk/mktemp"
  chmod +x "$fk/node" "$mk/mktemp"
  # driver dirs (canned/e2e/ shapes; target mk): the x dual pair in mk on both sides; mono2 moves every address, the file
  # and the line; addf adds a y GEN in mk; da adds a node:events setMaxListeners GEN; nc's run 2 adds the y GEN; tr2 adds
  # one normal Transition in mk
  st_map() { # name addr-prefix line [extra map line ...]
    local nm="$1" a="$2" l="$3"; shift 3
    mkdir -p "$e/$nm"; printf '1;\n' >"$e/$nm/driver.mjs"
    printf '%s\n' 'v8-version,14,6,202,34,-node.28,0' 'v8-platform,macos,macos' \
      "code-creation,JS,10,200,${a}00000100,64,mk file:///w/$nm/driver.mjs:$l:1,0x300000001,~" \
      "code-creation,JS,13,300,${a}00001000,256,mk file:///w/$nm/driver.mjs:$l:1,0x300000001,*" \
      'map-details,305,0x101,type: JS_OBJECT_TYPE\n - elements kind: HOLEY_ELEMENTS\n' \
      'map-details,306,0x102,type: JS_OBJECT_TYPE\n - elements kind: HOLEY_ELEMENTS\n' \
      "map,Transition,310,0x101,0x102,${a}00001010,$l,20,,x" ${1+"$@"} >"$e/$nm/map.log"
  }
  st_out() { # name file line [extra stdout line ...]
    local nm="$1" f="$2" l="$3"; shift 3
    printf '%s\n' "[generalizing]x:d{Any;const}->d{Any;mutable} (uninitialized field) [~mk+7 at file:///w/$nm/driver.mjs:$l]" \
      "[generalizing]x:d{Any;const}->d{Any;mutable} (field type generalization) [~mk+7 at file:///w/$nm/driver.mjs:$l]" \
      ${1+"$@"} done >"$e/$nm/$f"
  }
  st_map mono 0x2 2; st_out mono out.txt 2
  st_map mono2 0x3bcd 3; st_out mono2 out.txt 3
  st_map addf 0x2 2; st_out addf out.txt 2 '[generalizing]y:s{Any;const}->d{Any;const} (field type generalization) [~mk+12 at file:///w/addf/driver.mjs:2]'
  st_map da 0x2 2; st_out da out.txt 2 '[generalizing]_maxListeners:h{Any;const}->t{Any;mutable} (field type generalization) [~setMaxListeners+20 at node:events:330]'
  st_map nc 0x2 2; st_out nc out.txt 2; st_out nc out.2.txt 2 '[generalizing]y:s{Any;const}->d{Any;const} (field type generalization) [~mk+12 at file:///w/nc/driver.mjs:2]'
  st_map tr1 0x2 2; printf 'done\n' >"$e/tr1/out.txt"
  st_map tr2 0x2 2 'map-details,315,0x103,type: JS_OBJECT_TYPE\n - elements kind: HOLEY_ELEMENTS\n' 'map,Transition,320,0x102,0x103,0x200001020,2,30,,y'
  printf 'done\n' >"$e/tr2/out.txt"
  NO="--node=$fk/node"; DM="$e/mono/driver.mjs"; DM2="$e/mono2/driver.mjs"
  spawn() { # [VAR=value ...] -- args... -> "rc|node spawns|mktemp calls"; output in $sd/sp.out. NODE, the 4 NODE_* and the
    local -a ev=()   # editor env never reach the script (rows that need one set it); cwd $sd/cwd, TMPDIR $sd/tmp
    local r
    while [[ "$1" != -- ]]; do ev+=("$1"); shift; done; shift
    : >"$sd/fk.log"; : >"$sd/mk.log"
    (cd "$sd/cwd" && env -u NODE_OPTIONS -u NODE_V8_COVERAGE -u NODE_COMPILE_CACHE -u NODE_REDIRECT_WARNINGS -u NODE \
      -u GIT_EDITOR -u GIT_SEQUENCE_EDITOR -u EDITOR -u VISUAL PATH="$mk:$PATH" TMPDIR="$sd/tmp" FAKE_LOG="$sd/fk.log" \
      ${ev[@]+"${ev[@]}"} "$BASH" "$SELF" "$@") >"$sd/sp.out" 2>&1 && r=0 || r=$?
    printf '%s|%s|%s' "$r" "$(wc -l <"$sd/fk.log" | tr -d ' ')" "$(wc -l <"$sd/mk.log" | tr -d ' ')"
  }
  has() { grep -c -F -x -e "$1" "$sd/sp.out" || true; }
  endc() { awk -v s="$1" 'length($0) >= length(s) && substr($0, length($0) - length(s) + 1) == s { n++ } END { print n + 0 }' "$sd/sp.out"; }
  ents() { ls -A "$1" | wc -l | tr -d ' '; }
  refuse() { # MSG PATH [VAR=value ...] -- args... -> "rc|spawns|mktemp|times the die line MSG is printed|PATH exists"
    local msg="$1" p="$2" r; shift 2
    r=$(spawn "$@")
    printf '%s|%s|%s' "$r" "$(has "shape-diff: $msg")" "$(if [[ -e "$p" || -L "$p" ]]; then echo 1; else echo 0; fi)"
  }

  # Test 22: Q-B103-SD-VERGATE (a): refused after the one --version spawn, before --v8-options and any write
  check "version gate: v21.7.3, node-22, xv22.0.0 and an empty --version -> exit 2 after 1 spawn, 0 mktemp, the refusal once; v22.23.5 -> 8 spawns" \
    "$(spawn FAKE_VER=v21.7.3 -- "$NO" --fn mk "$DM" "$DM2")|$(has "shape-diff: node v21.7.3 is not supported: shape-diff needs node >= 22 ($fk/node)")#$(spawn FAKE_VER=node-22 -- "$NO" --fn mk "$DM" "$DM2")|$(has "shape-diff: cannot parse the version of $fk/node (want v<major>.<minor>.<patch>, node >= 22)")#$(spawn FAKE_VER=xv22.0.0 -- "$NO" --fn mk "$DM" "$DM2")|$(has "shape-diff: cannot parse the version of $fk/node (want v<major>.<minor>.<patch>, node >= 22)")#$(spawn FAKE_VER_RC=0 -- "$NO" --fn mk "$DM" "$DM2")|$(has "shape-diff: cannot parse the version of $fk/node (want v<major>.<minor>.<patch>, node >= 22)")#$(spawn FAKE_VER=v22.23.5 -- "$NO" --fn mk "$DM" "$DM2")|$(has 'VERDICT SAME')" \
    "2|1|0|1#2|1|0|1#2|1|0|1#2|1|0|1#0|8|1|1"

  # Test 23: Q-ENV + the temp dir: all 4 NODE_* set reach no node spawn; TMPDIR keeps no entry
  check "e2e: mono vs mono2 with NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS set -> exit 0 SAME, 8 spawns, 1 mktemp; TMPDIR keeps 0 entries" \
    "$(spawn NODE_OPTIONS=--no-warnings NODE_V8_COVERAGE="$sd/cov" NODE_COMPILE_CACHE="$sd/cc" NODE_REDIRECT_WARNINGS="$sd/rw" -- "$NO" --fn mk "$DM" "$DM2")|$(has 'VERDICT SAME')|$(has '  mk: SAME -- identical shape-instability multiset (before 1 | after 1 site(s))')|$(ents "$sd/tmp")" \
    "0|8|1|1|1|0"

  # Test 24
  check "e2e: mono vs addf (a y field generalization added in mk) -> exit 1 DIFF naming the record" \
    "$(spawn -- "$NO" --fn mk "$DM" "$e/addf/driver.mjs")|$(has 'VERDICT DIFF')|$(has '  mk: DIFF -- shape-instability multiset differs (before 1 | after 2 site(s))')|$(endc 'before=0 after=1  mk  GEN  y:s{Any;const}->d{Any;const}')" \
    "1|8|1|1|1|1"

  # Test 25: the trace argv (kills M6): every trace run passes the 7 TRACE_FLAGS in order, then --logfile=
  TF='--log-maps --trace-elements-transitions --trace-generalization --no-sparkplug --no-concurrent-recompilation --no-concurrent-sparkplug --no-node-snapshot --logfile='
  v=$(spawn -- "$NO" --fn mk "$DM" "$DM2")
  check "argv: fake node argv line 3 (the first trace run) begins with the 7 TRACE_FLAGS then --logfile=; so do all 6 trace runs" \
    "$v|$(sed -n 3p "$sd/fk.log" | awk -v p="$TF" 'substr($0, 1, length(p)) == p { n++ } END { print n + 0 }')|$(awk -v p="$TF" 'substr($0, 1, length(p)) == p { n++ } END { print n + 0 }' "$sd/fk.log")" \
    "0|8|1|1|6"

  # Test 26: D-A end to end
  check "D-A e2e: mono vs da (a node:events setMaxListeners GEN) -> exit 2 NO-VERDICT naming UNATTR node:setMaxListeners" \
    "$(spawn -- "$NO" --fn mk "$DM" "$e/da/driver.mjs")|$(has 'VERDICT NO-VERDICT')|$(endc 'before=0 after=1  UNATTR  GEN  node:setMaxListeners  _maxListeners:h{Any;const}->t{Any;mutable}')" \
    "2|8|1|1|1"

  # Test 27: Q-SD-TRANS (a) end to end
  check "include-transitions e2e: tr1 vs tr2 (one more normal Transition in mk) -> exit 0 SAME (REPORTED before=1 after=2); --include-transitions -> exit 1 DIFF" \
    "$(spawn -- "$NO" --fn mk "$e/tr1/driver.mjs" "$e/tr2/driver.mjs")|$(has '    REPORTED normal-transitions: before=1 after=2  boilerplate-noop-inits: before=0 after=0')#$(spawn -- "$NO" --include-transitions --fn mk "$e/tr1/driver.mjs" "$e/tr2/driver.mjs")|$(has 'VERDICT DIFF')" \
    "0|8|1|1#1|8|1|1"

  # Test 28: the null control end to end
  check "null control e2e: mono vs nc (AFTER run 2 adds a GEN) -> exit 2 NO-VERDICT, after: null control: run 2 differs from run 1" \
    "$(spawn -- "$NO" --fn mk "$DM" "$e/nc/driver.mjs")|$(has 'VERDICT NO-VERDICT')|$(has '  mk: NO-VERDICT -- after: null control: run 2 differs from run 1 (1 record(s) differ, first: run 1 x0 | run 2 x1  GEN  driver.mjs:2  y:s{Any;const}->d{Any;const})')" \
    "2|8|1|1|1"

  # Tests 29-39: --out and need() refusals (LEDGER law 3): exit 2, 0 spawns, 0 mktemp, the die line exactly once, no raw/
  mkdir "$o/t29"; ln -s "$o/t29" "$o/l29"
  check "--out a symlink -> refused before any spawn or write" \
    "$(refuse "--out: $o/l29 is a symlink (refused)" "$o/t29/raw" -- "$NO" --out "$o/l29" --fn mk "$DM" "$DM2")" "2|0|0|1|0"
  printf 'KEEP\n' >"$o/f30"
  check "--out a regular file -> refused before any spawn or write" \
    "$(refuse "--out: $o/f30 exists and is not a directory" "$o/f30/raw" -- "$NO" --out "$o/f30" --fn mk "$DM" "$DM2")|$(cat "$o/f30")" "2|0|0|1|0|KEEP"
  mkdir -p "$o/o31/raw"; : >"$o/o31/raw/x"
  check "--out DIR/raw not empty -> refused before any spawn or write" \
    "$(refuse "--out: $o/o31/raw is not empty (give a new or empty DIR)" "$o/o31/raw/before" -- "$NO" --out "$o/o31" --fn mk "$DM" "$DM2")" "2|0|0|1|0"
  mkdir -p "$o/o32" "$o/t32"; ln -s "$o/t32" "$o/o32/raw"
  check "--out DIR/raw a symlink -> refused before any spawn or write" \
    "$(refuse "--out: $o/o32/raw is a symlink (refused)" "$o/t32/before" -- "$NO" --out "$o/o32" --fn mk "$DM" "$DM2")" "2|0|0|1|0"
  mkdir "$o/o33"; printf 'KEEP\n' >"$o/t33"; ln -s "$o/t33" "$o/o33/report.txt"
  check "--out DIR/report.txt a symlink -> refused before any spawn or write; its target keeps KEEP" \
    "$(refuse "--out: $o/o33/report.txt is a symlink (refused)" "$o/o33/raw" -- "$NO" --out "$o/o33" --fn mk "$DM" "$DM2")|$(cat "$o/t33")" "2|0|0|1|0|KEEP"
  mkdir "$o/o34"; printf 'KEEP\n' >"$o/o34/report.txt"; ln "$o/o34/report.txt" "$o/h34"
  check "--out DIR/report.txt with another hard link -> refused before any spawn or write; the other name keeps KEEP" \
    "$(refuse "--out: $o/o34/report.txt has another hard link (refused)" "$o/o34/raw" -- "$NO" --out "$o/o34" --fn mk "$DM" "$DM2")|$(cat "$o/h34")" "2|0|0|1|0|KEEP"
  mkdir "$o/o35"; printf '1;\n' >"$o/o35/report.txt"
  check "--out DIR/report.txt is DRIVER_BEFORE -> refused before any spawn or write" \
    "$(refuse "--out: $o/o35/report.txt is an input file of this run ($o/o35/report.txt): the run would overwrite it" "$o/o35/raw" -- "$NO" --out "$o/o35" --fn mk "$o/o35/report.txt" "$DM2")|$(cat "$o/o35/report.txt")" "2|0|0|1|0|1;"
  # s36 -> n<NL>l/a/b: --out s36/../c names c beside the physical parent of b, so mkdir -p would make n<NL>l/a/c
  mkdir -p "$o/n${nl}l/a/b"; ln -s "$o/n${nl}l/a/b" "$o/s36"
  check "nl_dir: --out s36/../c where s36 links into a dir whose name holds a newline -> refused before any spawn or write" \
    "$(refuse "--out (resolved): a newline or a CR is not allowed (it would forge report lines)" "$o/n${nl}l/a/c" -- "$NO" --out "$o/s36/../c" --fn mk "$DM" "$DM2")" "2|0|0|1|0"
  check "a newline in --out -> refused before any spawn or write" \
    "$(refuse "--out: a newline or a CR is not allowed (it would forge report lines)" "$o/o${nl}x" -- "$NO" --out "$o/o${nl}x" --fn mk "$DM" "$DM2")" "2|0|0|1|0"
  printf 'KEEP\n' >"$o/F"
  check "--out F/o under a regular file F (uncreatable) -> refused before any spawn or write" \
    "$(refuse "--out: cannot create $o/F/o/raw/{before,after} ($o/F is not a writable directory)" "$o/F/o" -- "$NO" --out "$o/F/o" --fn mk "$DM" "$DM2")|$(cat "$o/F")" "2|0|0|1|0|KEEP"
  # (--runs 3 --self-test runs with TMPDIR missing: a build that ran the self-test anyway fails at its mktemp, never recurses)
  check "need(): --out with no value, --out= and --runs 3 --self-test -> exit 2, 0 spawns, 0 mktemp, the refusal once, the cwd stays empty" \
    "$(refuse '--out needs a value' "$sd/cwd/raw" -- "$NO" --fn mk "$DM" "$DM2" --out)|$(ents "$sd/cwd")#$(refuse '--out must not be empty' "$sd/cwd/raw" -- "$NO" --out= --fn mk "$DM" "$DM2")|$(ents "$sd/cwd")#$(refuse '--self-test takes no other argument' "$sd/cwd/raw" TMPDIR="$sd/none" -- --runs 3 --self-test)|$(ents "$sd/cwd")" \
    "2|0|0|1|0|0#2|0|0|1|0|0#2|0|0|1|0|0"

  # Test 40: the *sparkplug* refusal (kills M7): TRACE_FLAGS pins Sparkplug off; the fake lists all three as bool flags.
  # Each refusal names its flag as given; the --maglev control runs end to end with the flag ahead of TRACE_FLAGS
  check "sparkplug refusals: --v8-flags --always-sparkplug / --sparkplug / --no_concurrent_sparkplug -> exit 2, 0 spawns, 0 mktemp, the refusal once; --maglev control -> SAME, 6 trace runs" \
    "$(spawn -- "$NO" --v8-flags --always-sparkplug --fn mk "$DM" "$DM2")|$(has "shape-diff: --v8-flags must not set --always-sparkplug: conflicts with script's synchronous --no-sparkplug / --no-concurrent-recompilation flags")#$(spawn -- "$NO" --v8-flags --sparkplug --fn mk "$DM" "$DM2")|$(has "shape-diff: --v8-flags must not set --sparkplug: conflicts with script's synchronous --no-sparkplug / --no-concurrent-recompilation flags")#$(spawn -- "$NO" --v8-flags --no_concurrent_sparkplug --fn mk "$DM" "$DM2")|$(has "shape-diff: --v8-flags must not set --no_concurrent_sparkplug: conflicts with script's synchronous --no-sparkplug / --no-concurrent-recompilation flags")#$(spawn -- "$NO" --v8-flags --maglev --fn mk "$DM" "$DM2")|$(has 'VERDICT SAME')|$(awk 'substr($0, 1, 20) == "--maglev --log-maps " { n++ } END { print n + 0 }' "$sd/fk.log")" \
    "2|0|0|1#2|0|0|1#2|0|0|1#0|8|1|1|6"

  # --- Tests 41-44: a real node 22 / 24 / 26 / 27 capture replayed (27 is an alpha build: a re-cut changes its two heredocs
  # and its FAKE_VER together). Each SD_CAP<M>_{LOG,OUT} heredoc is test/fixtures/shape-diff/real/<M>/excerpt/run.{log,out}
  # byte for byte. A row checks the MAP records of the log and the SHAPE records of the stdout trace against the golden
  # strings (the SHAPE record is the only part that sees a lost ` (+N maps)` payload), then runs ONE A/B on the fake node:
  # BEFORE = the excerpt, AFTER = the excerpt minus its one map,Normalize line, --runs 2 --fn Point,work ---
  local CAP22L CAP22O CAP24L CAP24O CAP26L CAP26O CAP27L CAP27O CAPM CAPS
  IFS= read -r -d '' CAP22L <<'SD_CAP22_LOG' || true
v8-version,12,4,254,21,-node.57,0
v8-platform,macos,macos
map-details,16166,0x0a5fc595ecc1,0xa5fc595ecc1: [Map] in OldSpace\n - map: 0x0a5fc5951b49 <MetaMap (0x0a5fc5951bd9 <NativeContext[287]>)>\n - type: JS_ARRAY_TYPE\n - instance size: 32\n - inobject properties: 0\n - unused property fields: 0\n - elements kind: HOLEY_ELEMENTS\n - enum length: invalid\n - stable_map\n - back pointer: 0x0a5fc595ec49 <Map[32](PACKED_ELEMENTS)>\n - prototype_validity cell: 0x13b80bdc1249 <Cell value= 1>\n - instance descriptors (own) #1: 0x0a5fc595ea81 <Other heap object (STRONG_DESCRIPTOR_ARRAY_TYPE)>\n - prototype: 0x0a5fc595de61 <JSArray[0]>\n - constructor: 0x0a5fc595d869 <JSFunction Array (sfi = 0x13b80bdfbb99)>\n - dependent code: 0x13b80bdc0c51 <Other heap object (WEAK_ARRAY_LIST_TYPE)>\n - construction counter: 0\n\n  [0]: 0x13b80bdc17f9: [String] in ReadOnlySpace: #length (const accessor descriptor\x2C p: 0\x2C attrs: [W__]) @ 0x13b80bdf1b99 <AccessorInfo name= 0x13b80bdc17f9 <String[6]: #length>\x2C data= 0x13b80bdc0069 <undefined>>\n
code-creation,JS,9,597333,0x1092db5c9ee8,118,work file:///w/unstable-all.mjs:37:14,0x3b6cb813458,~
code-creation,JS,9,597333,0x1092db5ca008,14,Point file:///w/unstable-all.mjs:14:14,0x3b6cb813560,~
map-details,597500,0x03b6cb819ce1,0x3b6cb819ce1: [Map] in OldSpace\n - map: 0x0a5fc5951b49 <MetaMap (0x0a5fc5951bd9 <NativeContext[287]>)>\n - type: JS_ARRAY_TYPE\n - instance size: 32\n - inobject properties: 0\n - unused property fields: 0\n - elements kind: DICTIONARY_ELEMENTS\n - enum length: invalid\n - stable_map\n - back pointer: 0x0a5fc595ecc1 <Map[32](HOLEY_ELEMENTS)>\n - prototype_validity cell: 0x13b80bdc1249 <Cell value= 1>\n - instance descriptors (own) #1: 0x0a5fc595ea81 <DescriptorArray[1]>\n - prototype: 0x0a5fc595de61 <JSArray[0]>\n - constructor: 0x0a5fc595d869 <JSFunction Array (sfi = 0x13b80bdfbb99)>\n - dependent code: 0x13b80bdc0c51 <Other heap object (WEAK_ARRAY_LIST_TYPE)>\n - construction counter: 0\n\n  [0]: 0x13b80bdc17f9: [String] in ReadOnlySpace: #length (const accessor descriptor\x2C p: 0\x2C attrs: [W__]) @ 0x13b80bdf1b99 <AccessorInfo name= 0x13b80bdc17f9 <String[6]: #length>\x2C data= 0x13b80bdc0069 <undefined>>\n
map,Transition,597541,0x0a5fc595ecc1,0x03b6cb819ce1,0x1092db5c9f38,43,31,,symbol(hash 28443365)
map,Normalize,597583,0x03b6cb819b61,0x03b6cb819d71,0x1092db5c9f45,44,19,DeletingProperty,
map,Deprecate,597583,0x03b6cb819b61,0x000000000000,0x1092db5ca00a,14,30,,
map,Deprecate,597583,0x03b6cb819b09,0x000000000000,0x1092db5ca00a,14,30,,
SD_CAP22_LOG
  CAP22L=${CAP22L%$'\n'}
  IFS= read -r -d '' CAP22O <<'SD_CAP22_OUT' || true
elements transition [PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS] in ~work+60 at file:///w/unstable-all.mjs:42 for 0x2edc9f0a7de1 <JSArray[3]> from 0x03b6cb819981 <FixedArray[3]> to 0x2edc9f0a81f1 <FixedDoubleArray[3]>
[generalizing]x:s{Any;const}->d{Any;const} (+1 maps) [new ~Point+2 at file:///w/unstable-all.mjs:14]
SD_CAP22_OUT
  CAP22O=${CAP22O%$'\n'}
  IFS= read -r -d '' CAP24L <<'SD_CAP24_LOG' || true
v8-version,13,6,233,17,-node.63,0
v8-platform,macos,macos
map-details,17292,0x2e0bca4a11e1,0x2e0bca4a11e1: [Map]\n - map: 0x2e0bca4937a1 <MetaMap (0x2e0bca493831 <NativeContext[302]>)>\n - type: JS_ARRAY_TYPE\n - instance size: 32\n - inobject properties: 0\n - unused property fields: 0\n - elements kind: HOLEY_ELEMENTS\n - enum length: invalid\n - stable_map\n - back pointer: 0x2e0bca4a1161 <Map[32](PACKED_ELEMENTS)>\n - prototype_validity cell: 0x15a43ff012c9 <Cell value= 1>\n - instance descriptors (own) #1: 0x2e0bca4a0f79 <Other heap object (STRONG_DESCRIPTOR_ARRAY_TYPE)>\n - prototype: 0x2e0bca4a0359 <JSArray[0]>\n - constructor: 0x2e0bca49fd29 <JSFunction Array (sfi = 0x39c3326cf229)>\n - dependent code: 0x15a43ff00d19 <Other heap object (WEAK_ARRAY_LIST_TYPE)>\n - construction counter: 0\n\n  [0]: 0x15a43ff094c1: [String] in ReadOnlySpace: #length (const accessor descriptor\x2C p: 0\x2C attrs: [W__]) @ 0x15a43ff11791 <AccessorInfo name= 0x15a43ff094c1 <String[6]: #length>\x2C data= 0x15a43ff00011 <undefined>>\n
code-creation,JS,9,485250,0x10896bd1f1b8,118,work file:///w/unstable-all.mjs:37:14,0xd4b9f49fdb0,~
code-creation,JS,9,485250,0x10896bd1f2d8,14,Point file:///w/unstable-all.mjs:14:14,0xd4b9f49fe88,~
map-details,485417,0x0d4b9f4a2649,0xd4b9f4a2649: [Map]\n - map: 0x2e0bca4937a1 <MetaMap (0x2e0bca493831 <NativeContext[302]>)>\n - type: JS_ARRAY_TYPE\n - instance size: 32\n - inobject properties: 0\n - unused property fields: 0\n - elements kind: DICTIONARY_ELEMENTS\n - enum length: invalid\n - stable_map\n - back pointer: 0x2e0bca4a11e1 <Map[32](HOLEY_ELEMENTS)>\n - prototype_validity cell: 0x15a43ff012c9 <Cell value= 1>\n - instance descriptors (own) #1: 0x2e0bca4a0f79 <DescriptorArray[1]>\n - prototype: 0x2e0bca4a0359 <JSArray[0]>\n - constructor: 0x2e0bca49fd29 <JSFunction Array (sfi = 0x39c3326cf229)>\n - dependent code: 0x15a43ff00d19 <Other heap object (WEAK_ARRAY_LIST_TYPE)>\n - construction counter: 0\n\n  [0]: 0x15a43ff094c1: [String] in ReadOnlySpace: #length (const accessor descriptor\x2C p: 0\x2C attrs: [W__]) @ 0x15a43ff11791 <AccessorInfo name= 0x15a43ff094c1 <String[6]: #length>\x2C data= 0x15a43ff00011 <undefined>>\n
map,Transition,485417,0x2e0bca4a11e1,0x0d4b9f4a2649,0x10896bd1f208,43,31,,symbol(hash 28443365)
map,Normalize,485458,0x0d4b9f4a24d9,0x0d4b9f4a26e1,0x10896bd1f215,44,19,DeletingProperty,
map,Deprecate,485458,0x0d4b9f4a24d9,0x000000000000,0x10896bd1f2da,14,30,,
map,Deprecate,485458,0x0d4b9f4a2481,0x000000000000,0x10896bd1f2da,14,30,,
SD_CAP24_LOG
  CAP24L=${CAP24L%$'\n'}
  IFS= read -r -d '' CAP24O <<'SD_CAP24_OUT' || true
elements transition [PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS] in ~work+60 at file:///w/unstable-all.mjs:42 for 0x3250142cc111 <JSArray[3]> from 0x0d4b9f4a2309 <FixedArray[3]> to 0x3250142cc521 <FixedDoubleArray[3]>
[generalizing]x:s{Any;const}->d{Any;const} (+1 maps) [new ~Point+2 at file:///w/unstable-all.mjs:14]
SD_CAP24_OUT
  CAP24O=${CAP24O%$'\n'}
  IFS= read -r -d '' CAP26L <<'SD_CAP26_LOG' || true
v8-version,14,6,202,34,-node.28,0
v8-platform,macos,macos
map-details,13220,0x0cac66122429,0xcac66122429: [Map] in OldSpace\n - map: 0x0cac661187c9 <MetaMap (0x0cac66118859 <NativeContext[306]>)>\n - type: JS_ARRAY_TYPE\n - instance size: 32\n - inobject properties: 0\n - unused property fields: 0\n - elements kind: HOLEY_ELEMENTS\n - enum length: invalid\n - stable_map\n - back pointer: 0x0cac661223a9 <Map[32](PACKED_ELEMENTS)>\n - prototype_validity_cell: 0x1d76def81351 <Cell value= [cleared]>\n - instance descriptors (own) #1: 0x0cac661221b9 <Other heap object (STRONG_DESCRIPTOR_ARRAY_TYPE)>\n - prototype: 0x0cac66121591 <JSArray[0]>\n - constructor: 0x0cac661213e9 <JSFunction Array (sfi = 0x2a00ff784de9)>\n - dependent code: 0x1d76def80df1 <Other heap object (WEAK_ARRAY_LIST_TYPE)>\n - construction counter: 0\n\n  [0]: 0x1d76def818f1: [String] in ReadOnlySpace: #length (const accessor descriptor\x2C p: 0\x2C attrs: [W__]) @ 0x0116726c8049 <AccessorInfo name= 0x1d76def818f1 <String[6]: #length>\x2C data= 0x1d76def80011 <undefined>>\n
code-creation,JS,10,469829,0xd29acfdd3f0,123,work file:///w/unstable-all.mjs:37:14,0xf3cc8599c20,~
code-creation,JS,10,469845,0xd29acfdd518,14,Point file:///w/unstable-all.mjs:14:14,0xf3cc8599cf8,~
map-details,469994,0x0f3cc859c749,0xf3cc859c749: [Map] in OldSpace\n - map: 0x0cac661187c9 <MetaMap (0x0cac66118859 <NativeContext[306]>)>\n - type: JS_ARRAY_TYPE\n - instance size: 32\n - inobject properties: 0\n - unused property fields: 0\n - elements kind: DICTIONARY_ELEMENTS\n - enum length: invalid\n - stable_map\n - back pointer: 0x0cac66122429 <Map[32](HOLEY_ELEMENTS)>\n - prototype_validity_cell: 0x1d76def81351 <Cell value= [cleared]>\n - instance descriptors (own) #1: 0x0cac661221b9 <DescriptorArray[1]>\n - prototype: 0x0cac66121591 <JSArray[0]>\n - constructor: 0x0cac661213e9 <JSFunction Array (sfi = 0x2a00ff784de9)>\n - dependent code: 0x1d76def80df1 <Other heap object (WEAK_ARRAY_LIST_TYPE)>\n - construction counter: 0\n\n  [0]: 0x1d76def818f1: [String] in ReadOnlySpace: #length (const accessor descriptor\x2C p: 0\x2C attrs: [W__]) @ 0x0116726c8049 <AccessorInfo name= 0x1d76def818f1 <String[6]: #length>\x2C data= 0x1d76def80011 <undefined>>\n
map,Transition,470018,0x0cac66122429,0x0f3cc859c749,0x0d29acfdd444,43,31,,symbol(hash 28443365)
map,Normalize,470049,0x0f3cc859c601,0x0f3cc859c7e1,0x0d29acfdd452,44,19,DeletingProperty,
map,Deprecate,470056,0x0f3cc859c601,0x000000000000,0x0d29acfdd51a,14,30,,
map,Deprecate,470059,0x0f3cc859c5a9,0x000000000000,0x0d29acfdd51a,14,30,,
SD_CAP26_LOG
  CAP26L=${CAP26L%$'\n'}
  IFS= read -r -d '' CAP26O <<'SD_CAP26_OUT' || true
elements transition [PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS] in ~work+63 at file:///w/unstable-all.mjs:42 for 0x3f7d1a25da79 <JSArray[3]> from 0x0f3cc859c411 <FixedArray[3]> to 0x3f7d1a25de99 <FixedDoubleArray[3]>
[generalizing]x:s{Any;const}->d{Any;const} (+1 maps) [new ~Point+2 at file:///w/unstable-all.mjs:14]
SD_CAP26_OUT
  CAP26O=${CAP26O%$'\n'}
  IFS= read -r -d '' CAP27L <<'SD_CAP27_LOG' || true
v8-version,15,6,75,50,-node.11,0
v8-platform,macos,macos
map-details,13825,0x2eafbb663c79,0x2eafbb663c79: [Map] in OldSpace\n - map: 0x2eafbb659de9 <MetaMap (0x2eafbb659e79 <NativeContext[308]>)>\n - type: JS_ARRAY_TYPE\n - instance size: 32\n - inobject properties: 0\n - unused property fields: 0\n - elements kind: HOLEY_ELEMENTS\n - enum length: invalid\n - stable_map\n - back pointer: 0x2eafbb663bf9 <Map[32](PACKED_ELEMENTS)>\n - prototype_validity_cell: 0x0e6276bc13d1 <Cell value= [cleared]>\n - instance descriptors (own) #1: 0x2eafbb663a11 <DescriptorArray[1]>\n - prototype: 0x2eafbb662df1 <JSArray[0]>\n - constructor: 0x2eafbb662c49 <JSFunction Array (sfi = 0x1e5228fac689)>\n - dependent code: 0x0e6276bc0e39 <Other heap object (WEAK_ARRAY_LIST_TYPE)>\n - construction counter: 0\n\n  [0]: 0xe6276bc1969: [String] in ReadOnlySpace: #length (const accessor descriptor\x2C p: 0\x2C attrs: [W__]) @ 0x30ef15ca8609 <AccessorInfo name= 0x0e6276bc1969 <String[6]: #length>\x2C data= 0x0e6276bc0011 <undefined>>\n
code-creation,JS,10,486071,0x3ee2319dc760,118,work file:///w/unstable-all.mjs:37:14,0x38978df6aa0,~
code-creation,JS,10,486086,0x3ee2319dc880,14,Point file:///w/unstable-all.mjs:14:14,0x38978df6b78,~
map-details,486248,0x038978df91a1,0x38978df91a1: [Map] in OldSpace\n - map: 0x2eafbb659de9 <MetaMap (0x2eafbb659e79 <NativeContext[308]>)>\n - type: JS_ARRAY_TYPE\n - instance size: 32\n - inobject properties: 0\n - unused property fields: 0\n - elements kind: DICTIONARY_ELEMENTS\n - enum length: invalid\n - stable_map\n - back pointer: 0x2eafbb663c79 <Map[32](HOLEY_ELEMENTS)>\n - prototype_validity_cell: 0x0e6276bc13d1 <Cell value= [cleared]>\n - instance descriptors (own) #1: 0x2eafbb663a11 <DescriptorArray[1]>\n - prototype: 0x2eafbb662df1 <JSArray[0]>\n - constructor: 0x2eafbb662c49 <JSFunction Array (sfi = 0x1e5228fac689)>\n - dependent code: 0x0e6276bc0e39 <Other heap object (WEAK_ARRAY_LIST_TYPE)>\n - construction counter: 0\n\n  [0]: 0xe6276bc1969: [String] in ReadOnlySpace: #length (const accessor descriptor\x2C p: 0\x2C attrs: [W__]) @ 0x30ef15ca8609 <AccessorInfo name= 0x0e6276bc1969 <String[6]: #length>\x2C data= 0x0e6276bc0011 <undefined>>\n
map,Transition,486274,0x2eafbb663c79,0x038978df91a1,0x3ee2319dc7b0,43,31,,symbol(hash 28443365)
map,Normalize,486315,0x038978df9069,0x038978df9239,0x3ee2319dc7bd,44,19,DeletingProperty,
map,Deprecate,486323,0x038978df9069,0x000000000000,0x3ee2319dc882,14,30,,
map,Deprecate,486326,0x038978df9011,0x000000000000,0x3ee2319dc882,14,30,,
SD_CAP27_LOG
  CAP27L=${CAP27L%$'\n'}
  IFS= read -r -d '' CAP27O <<'SD_CAP27_OUT' || true
elements transition [PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS] in ~work+60 at file:///w/unstable-all.mjs:42 for 0x1c4da424c2a9 <JSArray[3]> from 0x038978df8e81 <FixedArray[3]> to 0x1c4da424c6b9 <FixedDoubleArray[3]>
[generalizing]x:s{Any;const}->d{Any;const} (+1 maps) [new ~Point+2 at file:///w/unstable-all.mjs:14]
SD_CAP27_OUT
  CAP27O=${CAP27O%$'\n'}
  CAPM='K Point;R Point;K work;R work;M work|MAP_ELEM_DICT|unstable-all.mjs:43:31|HOLEY_ELEMENTS -> DICTIONARY_ELEMENTS|1;M work|MAP_NORMALIZE|unstable-all.mjs:44:19|DeletingProperty|1;M Point|MAP_DEPRECATE|unstable-all.mjs:14:30|-|2;'
  CAPS='E work|ELEM|unstable-all.mjs:42|PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS|1;E Point|GEN|unstable-all.mjs:14|x:s{Any;const}->d{Any;const} (+1 maps)|1;'
  st_cap() { # M VER -> "MAP records#SHAPE records#rc|node spawns|mktemp|VERDICT DIFF|work DIFF|Point SAME|removed record"
    local lg="CAP$1L" ou="CAP$1O" d="$e/cap$1"
    mkdir -p "$d/b" "$d/a"
    printf '%s\n' "${!lg}" >"$d/b/map.log"; printf '%s\n' "${!ou}" >"$d/b/out.txt"; printf '1;\n' >"$d/b/driver.mjs"
    grep -v '^map,Normalize,' "$d/b/map.log" >"$d/a/map.log" || true
    cp "$d/b/out.txt" "$d/a/out.txt"; printf '1;\n' >"$d/a/driver.mjs"
    printf '%s#%s#%s|%s|%s|%s|%s' "$(mrec Point,work "${!lg}")" "$(srec Point,work "${!ou}")" \
      "$(spawn FAKE_VER="$2" -- "$NO" --runs 2 --fn Point,work "$d/b/driver.mjs" "$d/a/driver.mjs")" "$(has 'VERDICT DIFF')" \
      "$(has '  work: DIFF -- shape-instability multiset differs (before 3 | after 2 site(s))')" \
      "$(has '  Point: SAME -- identical shape-instability multiset (before 2 | after 2 site(s))')" \
      "$(endc '  before=1 after=0  work  MAP_NORMALIZE  DeletingProperty')"
  }

  # Test 41
  check "real capture node 22 (v22.23.5): MAP + SHAPE records equal the golden; the excerpt vs the excerpt minus its map,Normalize line -> exit 1 DIFF, work DIFF naming the removed MAP_NORMALIZE record, Point SAME" \
    "$(st_cap 22 v22.23.5)" "$CAPM#$CAPS#1|6|1|1|1|1|1"

  # Test 42
  check "real capture node 24 (v24.22.3): MAP + SHAPE records equal the golden; the excerpt vs the excerpt minus its map,Normalize line -> exit 1 DIFF, work DIFF naming the removed MAP_NORMALIZE record, Point SAME" \
    "$(st_cap 24 v24.22.3)" "$CAPM#$CAPS#1|6|1|1|1|1|1"

  # Test 43
  check "real capture node 26 (v26.8.2): MAP + SHAPE records equal the golden; the excerpt vs the excerpt minus its map,Normalize line -> exit 1 DIFF, work DIFF naming the removed MAP_NORMALIZE record, Point SAME" \
    "$(st_cap 26 v26.8.2)" "$CAPM#$CAPS#1|6|1|1|1|1|1"

  # Test 44
  check "real capture node 27 (v27.0.0-alpha.0.1.0): MAP + SHAPE records equal the golden; the excerpt vs the excerpt minus its map,Normalize line -> exit 1 DIFF, work DIFF naming the removed MAP_NORMALIZE record, Point SAME" \
    "$(st_cap 27 v27.0.0-alpha.0.1.0)" "$CAPM#$CAPS#1|6|1|1|1|1|1"

  # --- Tests 45-54: the 1.2.0 audit engine fixes (SPEC-1.2.0 C-21..C-27, PLAN-FIX-E task 4; row 54 = Q-B111-FOLDSAME).
  # Canned records only (0 spawns of node). st_sr: raw SHAPE records (TABs kept) of a stdout trace, target mk; st_df: one
  # diff_fn mk on BEFORE / AFTER records (2 equal runs a side, rc 0, no log error) -> "VERDICT#its report lines;" ---
  local R45 G46A G46B G46C RC47 L48 REC48 F49 REC49 G51 g51="" E51 L52 OB OA OI OO EB EA S54 P54 j48a j48b j49 tb=$'\t'
  st_sr() { printf '%s\n' "$1" | awk -v fns=mk "$SHAPE_STDOUT_AWK"; }
  st_df() { # BEFORE_RECS AFTER_RECS
    RCB=(0 0); RCA=(0 0); LGB=("" ""); LGA=("" ""); REB=("$1" "$1"); REA=("$2" "$2")
    compute_unattr_diff "$msdir"
    VERDICT=SAME; diff_fn mk "$msdir" >"$ST_D/df.out"
    printf '%s#%s' "$VERDICT" "$(tr '\n' ';' <"$ST_D/df.out")"
  }

  # Test 45: M1 (C-21): a ReplaceDescriptors map line owned by no target is UM MAP_REPLACE for every reason (a MapCreate
  # site with 2 hits (Q-B113-F1: a 1-hit MapCreate site drops, row 56), another reason, none), never dropped
  R45="$H"$'\n''map,ReplaceDescriptors,500,0x601,0x602,0x000000000000,-1,-1,MapCreate,'
  R45="$R45"$'\n''map,ReplaceDescriptors,505,0x607,0x608,0x000000000000,-1,-1,MapCreate,'
  R45="$R45"$'\n''map,ReplaceDescriptors,510,0x603,0x604,0x200003010,30,10,CopyAsPrototype,'
  R45="$R45"$'\n''map,ReplaceDescriptors,520,0x605,0x606,0x100000040,0,-1,,'
  check "M1 (C-21) MAP_AWK: a non-target MAP_REPLACE line (a MapCreate site with 2 hits, another reason, none) -> UM MAP_REPLACE, never dropped" \
    "$(mrec optDel "$R45")" \
    "K optDel;R optDel;UM MAP_REPLACE|user:helperDel|CopyAsPrototype;UM MAP_REPLACE|Builtin:ReflectDeleteProperty|-;UM MAP_REPLACE|NONE|MapCreate;UM MAP_REPLACE|NONE|MapCreate;"

  # Test 46: M2a (C-22): ` (+N maps)` makes a FROM == TO generalization a real change (target E, non-target UE GEN); the
  # v{None;...} rule is decided first, so a v{None} init with ` (+N maps)` stays a no-op (I)
  G46A='[generalizing]x:s{Any;const}->s{Any;const} (+1 maps) [~mk+5 at file:///w/s.mjs:3]'
  G46B='[generalizing]y:d{Any;const}->d{Any;const} (+2 maps) [~helperGen+4 at file:///w/s.mjs:40]'
  G46C='[generalizing]w:v{None;const}->s{Any;const} (+3 maps) [~mk+5 at file:///w/s.mjs:3]'
  check "M2a (C-22) SHAPE_STDOUT_AWK: a FROM == TO generalization with (+N maps) is not a no-op (target -> E, non-target -> UE GEN); v{None;...} with (+N maps) stays a no-op (I)" \
    "$(srec mk "$G46A")#$(srec mk "$G46B")#$(srec mk "$G46C")" \
    "E mk|GEN|s.mjs:3|x:s{Any;const}->s{Any;const} (+1 maps)|1;#UE GEN|user:helperGen|y:d{Any;const}->d{Any;const} (+2 maps);#I mk|1;"

  # Test 47: M2b (C-22): [reconfiguring] lines: a target frame is an E RECONF verdict record (its optimized hit folds in);
  # non-target user / node: / runtime (empty bracket) / <unknown> -> UE RECONF; no trailing ], no frame bracket, a bad
  # payload -> X
  IFS= read -r -d '' RC47 <<'EOF' || true
[reconfiguring]x: kData, attrs: [WEC] [~mk+5 at file:///w/s.mjs:3]
[reconfiguring]x: kData, attrs: [WEC] [*mk+0 at file:///w/s.mjs:1]
[reconfiguring]y: ACCESSORS, attrs: [] [~helper+2 at file:///w/s.mjs:9]
[reconfiguring]v: kData, attrs: [WEC] [~setup+3 at node:internal/x:12]
[reconfiguring]z: kData, attrs: [W_C] []
[reconfiguring]u: kData, attrs: [WEC] [~mk+5 at <unknown>:<unknown>]
EOF
  RC47=${RC47%$'\n'}
  check "M2b (C-22) SHAPE_STDOUT_AWK: a target [reconfiguring] frame -> E RECONF (its optimized hit folds; {symbol 0x<hex>} -> {symbol 0xADDR}); non-target / node: / runtime / <unknown> -> UE RECONF; no trailing ], no frame bracket, a bad payload, a loc with no :N, a TAB -> X" \
    "$(srec mk "$RC47")#$(srec mk '[reconfiguring]x: kData, attrs: [WEC] [~mk+5 at file:///w/s.mjs:3')#$(srec mk '[reconfiguring]x: kData, attrs: [WEC]')#$(srec mk '[reconfiguring]x: kFoo, attrs: [WEC] [~mk+5 at file:///w/s.mjs:3]')#$(srec mk '[reconfiguring]{symbol 0x1a2b}: kData, attrs: [WEC] [~mk+5 at file:///w/s.mjs:3]')#$(srec mk '[reconfiguring]x: kData, attrs: [WEC] [~mk+5 at file:///w/s.mjs]')#$(srec mk $'[reconfiguring]x\t: kData, attrs: [WEC] [~mk+5 at file:///w/s.mjs:3]')" \
    "E mk|RECONF|s.mjs:3|x: kData, attrs: [WEC]|2;O mk|RECONF|x: kData, attrs: [WEC];UE RECONF|user:helper|y: ACCESSORS, attrs: [];UE RECONF|node:setup|v: kData, attrs: [WEC];UE RECONF|<runtime>|z: kData, attrs: [W_C];UE RECONF|mk|u: kData, attrs: [WEC];#X malformed reconfiguring line (no trailing ]) at out line 1;#X malformed reconfiguring line (missing frame bracket) at out line 1;#X malformed reconfiguring line (payload) at out line 1;#E mk|RECONF|s.mjs:3|{symbol 0xADDR}: kData, attrs: [WEC]|1;#X malformed reconfiguring loc at out line 1;#X reconfiguring line contains TAB at out line 1;"

  # Test 48: M3 (C-27): target mk compiled at two locations (d.mjs:5:1, e.mjs:9:1) -> A mk; the judge refuses it, and reads
  # A before N in the same run (the Transition has no map-details line); without the A record the N refusal shows.
  # 1.3.1 class-window: d.mjs and e.mjs are 2 scripts -> the A record names the script-count refusal (Q-CW-OUT (a))
  L48='v8-version,14,6,202,34,-node.28,0'$'\n''code-creation,JS,10,200,0x200000000,64,mk file:///w/d.mjs:5:1,0x300000001,~'
  L48="$L48"$'\n''code-creation,JS,13,300,0x200001000,256,mk file:///w/e.mjs:9:1,0x300000002,*'
  L48="$L48"$'\n''map,Transition,310,0x701,0x702,0x200000010,5,3,,x'
  REC48=$(printf '%s\n' "$L48" | awk -v fns=mk -v inc_trans=0 "$MAP_AWK")
  JRC=(0 0); JLOG=("" ""); JREC=("$REC48" "$REC48")
  judge_side mk "$msdir" g_m3; j48a="$JV:$JWHY"
  JREC=("${REC48//${nl}A mk${tb}class-window: script-count: target mk compiled across 2 scripts/}" "${REC48//${nl}A mk${tb}class-window: script-count: target mk compiled across 2 scripts/}")
  judge_side mk "$msdir" g_m3n; j48b="$JV:$JWHY"
  check "M3 (C-27) MAP_AWK + judge_side: a target fn defined at >1 location -> A; NO-VERDICT 'ambiguous target function', A judged before N" \
    "$(mrec mk "$L48")#$j48a#$j48b" \
    "K mk;R mk;T mk|1;N mk;A mk|class-window: script-count: target mk compiled across 2 scripts;#NO-VERDICT:ambiguous target function 'mk' defined at >1 location in run 1 (class-window: script-count: target mk compiled across 2 scripts)#NO-VERDICT:elements kind unknown for a Transition in 'mk' (no map-details line) in run 1"

  # Test 49: M4 fold + O (C-23): optimized-frame hits (markers + / *, with o / ' / new) fold into the FIRST interpreted
  # site of the same fn / kind / detail (s.mjs:9, not s.mjs:11); a key with none is ONE <file>:opt site; one O line per
  # key. s_ms carries the O lines: a run whose O set differs trips the null control
  IFS= read -r -d '' F49 <<'EOF' || true
[generalizing]x:d{Any;const}->d{Any;mutable} (field type generalization) [*mk+0 at file:///w/s.mjs:1]
[generalizing]x:d{Any;const}->d{Any;mutable} (field type generalization) [~mk+7 at file:///w/s.mjs:9]
[generalizing]x:d{Any;const}->d{Any;mutable} (field type generalization) [o*'mk+0 at file:///w/s.mjs:1]
[generalizing]x:d{Any;const}->d{Any;mutable} (field type generalization) [~mk+9 at file:///w/s.mjs:11]
elements transition [PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS] in +mk+0 at file:///w/s.mjs:1 for 0x4444 <JSArray[3]> from 0x5555 <FixedArray[3]> to 0x6666 <FixedDoubleArray[3]>
elements transition [PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS] in o+'mk+0 at file:///w/s.mjs:1 for 0x4444 <JSArray[3]> from 0x5555 <FixedArray[3]> to 0x6666 <FixedDoubleArray[3]>
[generalizing]y:s{Any;const}->d{Any;const} (field type generalization) [new *mk+0 at file:///w/s.mjs:1]
EOF
  F49=${F49%$'\n'}
  REC49=$(st_sr "$F49")
  JRC=(0 0); JLOG=("" ""); JREC=("$REC49" "${REC49//${nl}O mk${tb}ELEM${tb}PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS/}")
  judge_side mk "$msdir" g_m4; j49="$JV:$JWHY"
  check "M4 fold + O (C-23) SHAPE_STDOUT_AWK: optimized-frame hits (+ / * with o / ') fold into the first interpreted site, else one <file>:opt site; one O per key; s_ms carries O (a per-run O-set change trips the null control)" \
    "$(srec mk "$F49")#$j49" \
    "E mk|GEN|s.mjs:9|x:d{Any;const}->d{Any;mutable}|3;E mk|GEN|s.mjs:11|x:d{Any;const}->d{Any;mutable}|1;E mk|ELEM|s.mjs:opt|PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS|2;E mk|GEN|s.mjs:opt|y:s{Any;const}->d{Any;const}|1;O mk|GEN|x:d{Any;const}->d{Any;mutable};O mk|ELEM|PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS;O mk|GEN|y:s{Any;const}->d{Any;const};#NO-VERDICT:null control: run 2 differs from run 1 (1 record(s) differ, first: run 1 x1 | run 2 x0  ELEM  optimized-frame  PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS)"

  # Test 50: M4 tier-up (C-23): BEFORE 2 interpreted hits at s.mjs:9, AFTER 1 interpreted + 1 optimized (folded, + O):
  # equal interpreted multisets, different optimized-frame key sets -> NO-VERDICT; adding a real y site to AFTER -> DIFF
  OI='[generalizing]x:d{Any;const}->d{Any;mutable} (field type generalization) [~mk+7 at file:///w/s.mjs:9]'
  OO='[generalizing]x:d{Any;const}->d{Any;mutable} (field type generalization) [*mk+0 at file:///w/s.mjs:1]'
  OB=$(st_sr "$OI$nl$OI"); OA=$(st_sr "$OI$nl$OO")
  EA=$(st_sr "$OI$nl$OO$nl"'[generalizing]y:s{Any;const}->d{Any;const} (field type generalization) [~mk+12 at file:///w/s.mjs:12]')
  check "M4 tier-up (C-23) diff_fn: equal interpreted multisets, different optimized-frame key sets -> NO-VERDICT 'tier-up differs (optimized-frame key set)'; a real DIFF stays DIFF" \
    "$(st_df "$OB" "$OA")@$(st_df "$OB" "$EA")" \
    "NO-VERDICT#  mk: NO-VERDICT -- tier-up differs (optimized-frame key set):;  before=0 after=1  mk  GEN  x:d{Any;const}->d{Any;mutable}  optimized-frame;    REPORTED normal-transitions: before=0 after=0  boilerplate-noop-inits: before=0 after=0;@DIFF#  mk: DIFF -- shape-instability multiset differs (before 1 | after 2 site(s));  before=0 after=1  mk  GEN  y:s{Any;const}->d{Any;const};    REPORTED normal-transitions: before=0 after=0  boilerplate-noop-inits: before=0 after=0;"

  # Test 51: M7 matrix (C-24): the X1-B path cells -- a [generalizing] frame bracket is the rightmost ") [" whose bracket is
  # empty or whose text before the first " at " ends in +N, else the old last " [" rule; the elements line takes the
  # rightmost " for 0x<hex> <" (a dir named "x for 0x1" parses); no " <" after it -> X
  for G51 in 'app [v2]' 'a) [b' 'a ) [1]' 'x [y at z]' 'a) [b at c'; do
    g51="$g51$(srec mk "[generalizing]x:d{Any;const}->d{Any;mutable} (field type generalization) [~mk+5 at /w/$G51/g.cjs:3]")#"
  done
  E51='elements transition [PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS] in ~mk+9 at /w/'
  check "M7 matrix (C-24) SHAPE_STDOUT_AWK: the rightmost ) [ (key k) [z+1 at w) and dirs app [v2] / a) [b / a ) [1] / x [y at z] / a) [b at c -> E at g.cjs:3; the rightmost for 0x<hex> < (dir x for 0x1 <y) -> E; no ) [ -> the old last [ rule; no < after for 0x -> X" \
    "$(srec mk '[generalizing]k) [z+1 at w:d{Any;const}->d{Any;mutable} (field type generalization) [~mk+5 at /w/p/g.cjs:3]')#$g51$(srec mk "${E51}x for 0x1 <y/e.cjs:5 for 0x4444 <JSArray[3]> from 0x5555 <FixedArray[3]> to 0x6666 <FixedDoubleArray[3]>")#$(srec mk '[generalizing]x:d{Any;const}->d{Any;mutable} [~mk+5 at /w/p/g.cjs:3]')#$(srec mk "${E51}p/e.cjs:5 for 0x4444 JSArray[3]")" \
    "E mk|GEN|g.cjs:3|k) [z+1 at w:d{Any;const}->d{Any;mutable}|1;#E mk|GEN|g.cjs:3|x:d{Any;const}->d{Any;mutable}|1;#E mk|GEN|g.cjs:3|x:d{Any;const}->d{Any;mutable}|1;#E mk|GEN|g.cjs:3|x:d{Any;const}->d{Any;mutable}|1;#E mk|GEN|g.cjs:3|x:d{Any;const}->d{Any;mutable}|1;#E mk|GEN|g.cjs:3|x:d{Any;const}->d{Any;mutable}|1;#E mk|ELEM|e.cjs:5|PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS|1;#E mk|GEN|g.cjs:3|x:d{Any;const}->d{Any;mutable}|1;#X malformed elements transition (missing for 0x) at out line 1;"

  # Test 52: M8 (C-27 / C-29): code-disable-optimization is a known log event; a JS code-creation with an empty marker is
  # accepted (K, no R: never an optimizing marker) only when its 8th field is hex; a non-hex one -> X
  L52='v8-version,14,6,202,34,-node.28,0'$'\n''code-disable-optimization,mk,Optimization is always disabled'
  check "M8 (C-27 / C-29) MAP_AWK: code-disable-optimization is a known event; an empty-marker code-creation with a hex 8th field -> K; a non-hex 8th field -> X" \
    "$(mrec mk "$L52"$'\n''code-creation,JS,10,200,0x200000000,64,mk file:///w/d.mjs:1:1,0x300000001,')#$(mrec mk "$L52"$'\n''code-creation,JS,10,200,0x200000000,64,mk file:///w/d.mjs:1:1,sfi,')" \
    "K mk;#X JS code-creation does not parse (JS) at log line 3;"

  # Test 53: M12 (C-27): a DIFF whose unattributed multiset differs too prints the REPORTED unattributed lines; the verdict
  # stays DIFF (report-only)
  EB="$EA"$'\n'"UM MAP_NORMALIZE"$'\t'"Builtin:ReflectDeleteProperty"$'\t'"DeletingProperty"
  check "M12 (C-27) diff_fn: a DIFF with a differing unattributed multiset prints the REPORTED unattributed lines; the verdict stays DIFF" \
    "$(st_df "$OB" "$EB")" \
    "DIFF#  mk: DIFF -- shape-instability multiset differs (before 1 | after 2 site(s));  before=0 after=1  mk  GEN  y:s{Any;const}->d{Any;const};    REPORTED unattributed/external shape instability also differs (not in the verdict; an instability may have moved to or from a non-target owner):;      before=0 after=1  UNATTR  MAP_NORMALIZE  Builtin:ReflectDeleteProperty  DeletingProperty;    REPORTED normal-transitions: before=0 after=0  boilerplate-noop-inits: before=0 after=0;"

  # Test 54: Q-B111-FOLDSAME (C-23; the d1r pair): (a) the key is optimized-only BEFORE (one d1r-b.mjs:opt site) and
  # interpreted + optimized AFTER: interpreted multisets and O sets equal -> NO-VERDICT "interpreted key set"; (b) BEFORE
  # interpreted only, AFTER optimized only: both sets differ -> the optimized-frame check is first
  P54='elements transition [PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS] in '
  S54=' for 0x1 <JSArray[3]> from 0x2 <FixedArray[3]> to 0x3 <FixedDoubleArray[3]>'
  OB=$(st_sr "${P54}*mk+0 at file:///w/d1r-b.mjs:1$S54"); OA=$(st_sr "${P54}~mk+40 at file:///w/d1r-a.mjs:6$S54$nl${P54}*mk+0 at file:///w/d1r-a.mjs:1$S54")
  EB=$(st_sr "${P54}~mk+40 at file:///w/d1r-b.mjs:6$S54"); EA=$(st_sr "${P54}*mk+0 at file:///w/d1r-a.mjs:1$S54")
  check "E-B1b FOLDSAME (C-23) diff_fn: (a) key optimized-only before, interpreted after -> NO-VERDICT 'tier-up differs (interpreted key set)'; (b) interpreted-only before, optimized-only after -> 'optimized-frame key set' (checked first)" \
    "$(st_df "$OB" "$OA")@$(st_df "$EB" "$EA")" \
    "NO-VERDICT#  mk: NO-VERDICT -- tier-up differs (interpreted key set):;  before=0 after=1  mk  ELEM  PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS  interpreted;    REPORTED normal-transitions: before=0 after=0  boilerplate-noop-inits: before=0 after=0;@NO-VERDICT#  mk: NO-VERDICT -- tier-up differs (optimized-frame key set):;  before=0 after=1  mk  ELEM  PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS  optimized-frame;    REPORTED normal-transitions: before=0 after=0  boilerplate-noop-inits: before=0 after=0;"

  # --- Tests 55-58: the LiteSignal real-project findings (SPEC-1.2.0 C-30 / C-21; Q-B113-F1, Q-B113-F2; unit E-B5) ---
  local R55A R55B R56 R57 M58="$H"$'\n'
  # Test 55: F1 target: a 1-hit MapCreate site drops (no M) but keeps R (execution evidence); a 2-hit site (same nkey)
  # is one M record x2; a 2-hit site with two nkeys is two M records x1 (the site count ignores the detail)
  R55A="$H"$'\n''map,ReplaceDescriptors,800,0x701,0x702,0x200002010,40,7,MapCreate,'
  R55A="$R55A"$'\n''map,ReplaceDescriptors,810,0x703,0x704,0x200002020,41,9,MapCreate,'
  R55A="$R55A"$'\n''map,ReplaceDescriptors,811,0x705,0x706,0x200002020,41,9,MapCreate,'
  R55A="$R55A"$'\n''map,ReplaceDescriptors,820,0x707,0x708,0x200002030,42,3,MapCreate,a'
  R55A="$R55A"$'\n''map,ReplaceDescriptors,821,0x709,0x70a,0x200002030,42,3,MapCreate,b'
  R55B="$H"$'\n''map,ReplaceDescriptors,800,0x701,0x702,0x200002010,40,7,MapCreate,'
  check "F1 (C-21) MAP_AWK target: a MapCreate site with 1 hit -> no M (R kept); a site with 2 hits -> M kept (x2, or one M per nkey)" \
    "$(mrec dictArr "$R55A")#$(mrec dictArr "$R55B")" \
    "K dictArr;R dictArr;M dictArr|MAP_REPLACE|d.mjs:41:9|MapCreate|2;M dictArr|MAP_REPLACE|d.mjs:42:3|MapCreate:a|1;M dictArr|MAP_REPLACE|d.mjs:42:3|MapCreate:b|1;#K dictArr;R dictArr;"

  # Test 56: F1 non-target: two 1-hit MapCreate sites of one owner both drop; another owner's 2-hit site is UM x2 (after
  # the inline UM lines); a 1-hit ReplaceDescriptors line of another reason stays UM
  R56="$H"$'\n''map,ReplaceDescriptors,900,0x801,0x802,0x200003010,30,10,MapCreate,'
  R56="$R56"$'\n''map,ReplaceDescriptors,901,0x803,0x804,0x200003020,31,4,MapCreate,'
  R56="$R56"$'\n''map,ReplaceDescriptors,902,0x805,0x806,0x100000040,5,6,MapCreate,'
  R56="$R56"$'\n''map,ReplaceDescriptors,903,0x807,0x808,0x100000080,5,6,MapCreate,'
  R56="$R56"$'\n''map,ReplaceDescriptors,903,0x80b,0x80c,0x1000000c0,30,10,MapCreate,'
  R56="$R56"$'\n''map,ReplaceDescriptors,904,0x809,0x80a,0x000000000000,-1,-1,CopyAsPrototype,'
  check "F1 (C-21) MAP_AWK non-target: two 1-hit MapCreate sites of one owner -> no UM; another owner's 2-hit site -> UM x2; a 1-hit non-MapCreate line -> UM" \
    "$(mrec optDel "$R56")" \
    "K optDel;R optDel;UM MAP_REPLACE|NONE|CopyAsPrototype;UM MAP_REPLACE|Builtin:ReflectDeleteProperty|MapCreate;UM MAP_REPLACE|Builtin:ReflectDeleteProperty|MapCreate;"

  # Test 57: F2 (C-30): map-move carries the elements kind (A -> B, then B -> C changes kind: MAP_ELEM_DICT); a move from
  # an unknown map clears the stale kind at its target D (D -> E: elements kind unknown, T + N); the old address loses
  # its kind (A -> C after the move: a second T)
  R57="$H"$'\n''map-details,600,0xa01,type: JS_ARRAY_TYPE\n - elements kind: PACKED_SMI_ELEMENTS\n'$'\n''map-details,601,0xc01,type: JS_ARRAY_TYPE\n - elements kind: DICTIONARY_ELEMENTS\n'
  R57="$R57"$'\n''map-move,602,0xa01,0xb01'$'\n''map,Transition,603,0xb01,0xc01,0x200002010,21,5,,x'
  R57="$R57"$'\n''map-details,604,0xd01,type: JS_ARRAY_TYPE\n - elements kind: HOLEY_ELEMENTS\n'$'\n''map-details,605,0xe01,type: JS_ARRAY_TYPE\n - elements kind: DICTIONARY_ELEMENTS\n'
  R57="$R57"$'\n''map-move,606,0xf01,0xd01'$'\n''map,Transition,607,0xd01,0xe01,0x200002010,22,5,,y'
  R57="$R57"$'\n''map,Transition,608,0xa01,0xc01,0x200002010,23,5,,z'
  check "F2 (C-30) MAP_AWK map-move: a moved map keeps its elements kind (-> MAP_ELEM_DICT); a move from an unknown map clears a stale kind (-> T + N)" \
    "$(mrec dictArr "$R57")" \
    "K dictArr;R dictArr;T dictArr|2;N dictArr;M dictArr|MAP_ELEM_DICT|d.mjs:21:5|PACKED_SMI_ELEMENTS -> DICTIONARY_ELEMENTS|1;"

  # Test 58: F2 (C-30): a malformed map-move (3 fields, 5 fields, a non-hex address) -> X 'map-move does not parse'
  check "F2 (C-30) MAP_AWK: a malformed map-move (3 or 5 fields, a non-hex address) -> X map-move does not parse" \
    "$(mrec dictArr "${M58}map-move,700,0xa01")#$(mrec dictArr "${M58}map-move,700,0xa01,0xb01,0")#$(mrec dictArr "${M58}map-move,700,0xa01,0xzz1")" \
    "K dictArr;X map-move does not parse at log line 10;#K dictArr;X map-move does not parse at log line 10;#K dictArr;X map-move does not parse at log line 10;"

  # --- 1.3.1 class-window rows (Q-CW-SELFTEST (a), PLAN-G2 G2-5, PLAN-G2r G2r-5, A-19). CW<n> = row n of the
  # prototype 35402176 self-test (research/class-window/class-window.prototype.sh; rows 1-181 keep their 9648ef9e
  # numbers). Self-test rows 59-271 = its 202 ported identity rows + CWN1-CWN11: 59-226 = CW12-CW180 without CW45,
  # 227-237 = CWN1-CWN11 (below), 238-271 = CW182-CW215. Not ported: CW1-CW11 and CW45 (fields rows, T-2) and CW181
  # (it reads a corrupt .gz, a path shape-diff does not have). Rows 272-311 = CWA <id> (the 40 cw-r3f canned attack
  # logs, cases-r3f.tsv order); rows 312-314 = CWB1-CWB3 (REVIEW-G2r-B1 F-1 / F-2 rows, wants hand-derived from their
  # source text). Each CW / CWN / CWB log runs after the canned v8-version line (V8 14.6, audited); a CWA log carries
  # its own. The expectation follows from the prototype's own decision by rule: a 1-location target -> K only;
  # ONE -> K only; AMBIGUOUS -> K + `A <fn>|class-window: <class>: <text>` (class = the longest matching
  # research/class-window/cases/REASONS.tsv prefix; text = the reason minus its `js tokenizer failed: [slash: ]` /
  # `script-source unescape failed: ` / `class body parse failed: ` wrapper); a log error -> K + the X line (the
  # failx text, log line + 1). CW38 names its target as the log spells it (\xc4; awk -v un-escapes \\xc4 once).
  # cwrec: the MAP_AWK records filtered to K / A / X (mrec's ;-joined records, filtered in bash: 0 extra spawns)
  local CWV='v8-version,14,6,202,34,-node.28,0' CWS CWC1 CWI1 CWT CWB CWU CW2T CW2S0 CW2S10 CWR CWJ cwj1 cwj2
  cwrec() {
    local r o="" x
    r=$(mrec "$1" "$2")
    while [[ $r == *';'* ]]; do x=${r%%;*}; r=${r#*;}; case $x in 'K '*|'A '*|'X '*) o="$o$x;" ;; esac; done
    printf '%s' "$o$r"
  }
  cwraw() { local r; r=$(mrec "$1" "$2"); r=${r%;}; r=${r//|/$tb}; printf '%s' "${r//;/$nl}"; }   # mrec back to records
  cwc() { check "$1" "$(cwrec "$2" "$CWV"$'\n'"$4")" "$3"; }   # label fns want log
  cwp() {   # label want probe [url]: the prototype's probe_case log (class C { x = 1; } + one probe line, 2 locations)
    local u="${4:-file:///w/p.mjs}"
    cwc "$1" C "$2" "script-source,30,$u,class C { x = 1; }\\n$3"$'\n'"code-creation,JS,10,100,0x1000,30,C $u:1:1,0x9001,~"$'\n'"code-source-info,0x1000,30,0,0,C0O0"$'\n'"code-creation,JS,10,110,0x2000,40,C $u:1:11,0x9002,~"$'\n'"code-source-info,0x2000,30,10,15,C0O10"
  }
  cwc 'CW12 identity: 1-location target prints ONE <sid> without span (Nit 1)' 'C' 'K C;' \
'script-source,10,file:///w/one.mjs,class C { constructor(v) { this.y = v; } }
code-creation,JS,10,100,0x1000,40,C file:///w/one.mjs:1:22,0x9001,~
code-source-info,0x1000,10,21,40,C0O21'
  cwc 'CW13 identity: V24_INIT instance group + EXP_CTOR -> ONE' 'C' 'K C;' \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,17,C0O12
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9002,~
code-source-info,0x2000,10,32,51,C0O32'
  cwc 'CW14 identity: V24_INIT static + instance groups + EXP_CTOR -> ONE' 'C' 'K C;' \
'script-source,10,file:///w/both.mjs,class C {\n  static s = 1;\n  x = 2;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/both.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,24,C0O12
code-creation,JS,10,105,0x1500,30,C file:///w/both.mjs:3:3,0x9002,~
code-source-info,0x1500,10,28,33,C0O28
code-creation,JS,10,110,0x2000,40,C file:///w/both.mjs:4:14,0x9003,~
code-source-info,0x2000,10,48,67,C0O48'
  cwc 'CW15 identity: V24_INIT static block+field interleaved around inst -> ONE' 'C' 'K C;' \
'script-source,10,file:///w/mix.mjs,class C {\n  static { C.k = 1; }\n  x = 2;\n  static s = 3;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/mix.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,55,C0O12
code-creation,JS,10,105,0x1500,30,C file:///w/mix.mjs:3:3,0x9002,~
code-source-info,0x1500,10,34,39,C0O34
code-creation,JS,10,110,0x2000,40,C file:///w/mix.mjs:5:14,0x9003,~
code-source-info,0x2000,10,70,89,C0O70'
  cwc 'CW16 identity: DEF_CTOR + V22_INIT -> ONE' 'C' 'K C;' \
'script-source,11,file:///w/b.mjs,class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/b.mjs:1:1,0x9001,~
code-source-info,0x1000,11,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/b.mjs:1:9,0x9002,~
code-source-info,0x2000,11,8,18,C0O8'
  cwc 'CW17 identity: V22_INIT on field-less class refused' 'C' 'K C;A C|class-window: allowlist: location file:///w/nf.mjs:1:9 span 8..42 not in class C allowlist (kw=0 body=8..41);' \
'script-source,11,file:///w/nf.mjs,class C { constructor(v) { this.y = v; } }
code-creation,JS,10,100,0x1000,30,C file:///w/nf.mjs:1:9,0x9001,~
code-source-info,0x1000,11,8,42,C0O8
code-creation,JS,10,110,0x2000,40,C file:///w/nf.mjs:1:22,0x9002,~
code-source-info,0x2000,11,21,40,C0O21'
  cwc 'CW18 identity: allowlist rejects V24_INIT start mismatch' 'C' 'K C;A C|class-window: allowlist: location file:///w/a.mjs:2:4 span 13..17 not in class C allowlist (kw=0 body=8..52);' \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:4,0x9001,~
code-source-info,0x1000,10,13,17,C0O13
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9002,~
code-source-info,0x2000,10,32,51,C0O32'
  cwc 'CW19 identity: allowlist rejects V24_INIT end mismatch' 'C' 'K C;A C|class-window: allowlist: location file:///w/a.mjs:2:3 span 12..16 not in class C allowlist (kw=0 body=8..52);' \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,16,C0O12
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9002,~
code-source-info,0x2000,10,32,51,C0O32'
  cwc 'CW20 identity: allowlist rejects V24_INIT static start mismatch' 'C' 'K C;A C|class-window: allowlist: location file:///w/st.mjs:2:4 span 13..24 not in class C allowlist (kw=0 body=8..59);' \
'script-source,10,file:///w/st.mjs,class C {\n  static s = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/st.mjs:2:4,0x9001,~
code-source-info,0x1000,10,13,24,C0O13
code-creation,JS,10,110,0x2000,40,C file:///w/st.mjs:3:14,0x9002,~
code-source-info,0x2000,10,39,58,C0O39'
  cwc 'CW21 identity: allowlist rejects V24_INIT static end mismatch' 'C' 'K C;A C|class-window: allowlist: location file:///w/st.mjs:2:3 span 12..23 not in class C allowlist (kw=0 body=8..59);' \
'script-source,10,file:///w/st.mjs,class C {\n  static s = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/st.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,23,C0O12
code-creation,JS,10,110,0x2000,40,C file:///w/st.mjs:3:14,0x9002,~
code-source-info,0x2000,10,39,58,C0O39'
  cwc 'CW22 identity: allowlist rejects duplicate V24_INIT in instance group' 'C' 'K C;A C|class-window: duplicate: duplicate V24_INIT span for instance field group (12..17);' \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,17,C0O12
code-creation,JS,10,105,0x1500,30,C file:///w/a.mjs:2:4,0x9002,~
code-source-info,0x1500,10,12,17,C0O12
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9003,~
code-source-info,0x2000,10,32,51,C0O32'
  cwc 'CW23 identity: allowlist rejects duplicate V24_INIT in static group' 'C' 'K C;A C|class-window: duplicate: duplicate V24_INIT span for static element group (12..24);' \
'script-source,10,file:///w/st.mjs,class C {\n  static s = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/st.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,24,C0O12
code-creation,JS,10,105,0x1500,30,C file:///w/st.mjs:2:4,0x9002,~
code-source-info,0x1500,10,12,24,C0O12
code-creation,JS,10,110,0x2000,40,C file:///w/st.mjs:3:14,0x9003,~
code-source-info,0x2000,10,39,58,C0O39'
  cwc 'CW24 identity: default-param arrow C rejected (Blocker 1 U2A1)' 'C' 'K C;A C|class-window: allowlist: location file:///w/u2a1.mjs:1:17 span 16..22 not in class C allowlist (kw=0 body=8..72);' \
'script-source,10,file:///w/u2a1.mjs,class C { m(C = w => w) { return C(1); } constructor(v) { this.y = v; } }
code-creation,JS,10,100,0x1000,30,C file:///w/u2a1.mjs:1:17,0x9001,~
code-source-info,0x1000,10,16,22,C0O16
code-creation,JS,10,110,0x2000,40,C file:///w/u2a1.mjs:1:53,0x9002,~
code-source-info,0x2000,10,52,71,C0O52'
  cwc 'CW25 identity: n_ctor == 0 refused (Blocker 2 / MX-ncls0)' 'C' 'K C;A C|class-window: ctor-count: want exactly 1 constructor location, got 0;' \
'script-source,10,file:///w/noctor.mjs,class C {\n  static s = 1;\n  x = 2;\n}
code-creation,JS,10,100,0x1000,30,C file:///w/noctor.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,24,C0O12
code-creation,JS,10,105,0x1500,30,C file:///w/noctor.mjs:3:3,0x9002,~
code-source-info,0x1500,10,28,33,C0O28'
  cwc 'CW26 identity: CSI address reuse refused (Blocker 3 S3)' 'C' 'K C;A C|class-window: csi: missing code-source-info span for location file:///w/a.mjs:2:3;' \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:3,0x9001,~
code-creation,JS,10,105,0x1000,30,other file:///w/a.mjs:2:3,0x9009,~
code-source-info,0x1000,10,12,17,C0O12
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9002,~
code-source-info,0x2000,10,32,51,C0O32'
  cwc 'CW27 identity: code-move onto stale address refused (Blocker 3 S4)' 'C' 'K C;A C|class-window: csi: missing code-source-info span for location file:///w/a.mjs:2:3;' \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,90,0x3000,30,other file:///w/a.mjs:2:3,0x9009,~
code-source-info,0x3000,10,12,17,C0O12
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:3,0x9001,~
code-move,0x1000,0x3000
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9002,~
code-source-info,0x2000,10,32,51,C0O32'
  cwc 'CW28 identity: conflicting 2nd code-source-info row refused (Blocker 3)' 'C' 'K C;X conflicting code-source-info rows for 0x1000 at log line 5;' \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,17,C0O12
code-source-info,0x1000,10,12,18,C0O12
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9002,~
code-source-info,0x2000,10,32,51,C0O32'
  cwc 'CW29 identity: conflicting duplicate script-source refused (Blocker 4 S5a)' 'C' 'K C;X conflicting script-source rows for sid 10 at log line 3;' \
'script-source,10,file:///w/a.mjs,class C { x = 1; }
script-source,10,file:///w/a.mjs,class C { y = 2; }
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:1:1,0x9001,~
code-source-info,0x1000,10,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:1:11,0x9002,~
code-source-info,0x2000,10,10,15,C0O10'
  cwc 'CW30 identity: malformed JS code-creation raises LOG_ERR (Nit 5)' 'C' 'K C;X JS code-creation does not parse (JS) at log line 3;' \
'script-source,10,file:///w/a.mjs,class C { x = 1; }
code-creation,JS,10,100,badaddr,30
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:1:11,0x9002,~
code-source-info,0x2000,10,10,15,C0O10'
  cwc 'CW31 identity: malformed code-move raises LOG_ERR (Nit 5)' 'C' 'K C;X code-move does not parse at log line 5;' \
'script-source,10,file:///w/a.mjs,class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:1:1,0x9001,~
code-source-info,0x1000,10,0,0,C0O0
code-move,bad,0x2000
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:1:11,0x9002,~
code-source-info,0x2000,10,10,15,C0O10'
  cwc 'CW32 identity: R5 missing code-source-info -> AMBIGUOUS' 'C' 'K C;A C|class-window: csi: missing code-source-info span for location file:///w/a.mjs:2:3;' \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:3,0x9001,~
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9002,~
code-source-info,0x2000,10,32,51,C0O32'
  cwc 'CW33 identity: tokenizer skips decoys in all lexical states (.cjs) -> ONE' 'C' 'K C;' \
'script-source,12,file:///w/tok.cjs,#!/bin/node\n// class C {}\n/* class C {} */\n<!-- class C {}\nconst s="class C {}";\nconst t=`${1} class C {}`;\nconst r=/class C {}/;\nclass C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/tok.cjs:8:1,0x9001,~
code-source-info,0x1000,12,130,130,C0O130
code-creation,JS,10,110,0x2000,40,C file:///w/tok.cjs:8:11,0x9002,~
code-source-info,0x2000,12,140,145,C0O140'
  cwc 'CW34 identity: HTML comment <!-- outside .cjs refused (Blocker 6)' 'C' 'K C;A C|class-window: tokenizer: HTML-like comment outside .cjs;' \
'script-source,12,file:///w/esm.mjs,<!-- class C {}\nclass C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/esm.mjs:2:1,0x9001,~
code-source-info,0x1000,12,16,16,C0O16
code-creation,JS,10,110,0x2000,40,C file:///w/esm.mjs:2:11,0x9002,~
code-source-info,0x2000,12,26,31,C0O26'
  cwc 'CW35 identity: Unicode Zs U+3000 in code refused (Nit 2)' 'C' 'K C;A C|class-window: tokenizer: unsupported Unicode space separator \u3000;' \
'script-source,12,file:///w/zs.mjs,class C { x = 1; }\n{ class\u3000C { y = 2; } }
code-creation,JS,10,100,0x1000,30,C file:///w/zs.mjs:1:1,0x9001,~
code-source-info,0x1000,12,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/zs.mjs:1:11,0x9002,~
code-source-info,0x2000,12,10,15,C0O10'
  cwc 'CW36 identity: VT \x0b whitespace separates class tokens (Nit 3)' 'C' 'K C;A C|class-window: class-count: found 2 class declarations named C (want 1);' \
'script-source,12,file:///w/vt.mjs,class C { x = 1; }\n{ class\x0bC { y = 2; } }
code-creation,JS,10,100,0x1000,30,C file:///w/vt.mjs:1:1,0x9001,~
code-source-info,0x1000,12,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/vt.mjs:1:11,0x9002,~
code-source-info,0x2000,12,10,15,C0O10'
  cwc 'CW37 identity: R1/R2 UTF-16 unit offsets with emoji + \x2C -> ONE' 'C' 'K C;' \
'script-source,16,file:///w/u.mjs,const s="2\xd7\xb5\ud83d\ude00\x2C";\nclass C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/u.mjs:2:1,0x9001,~
code-source-info,0x1000,16,18,18,C0O18
code-creation,JS,10,110,0x2000,40,C file:///w/u.mjs:2:11,0x9002,~
code-source-info,0x2000,16,28,33,C0O28'
  cwc 'CW38 identity: R2 non-ASCII class name \u00c4 -> ONE' '\\xc4' 'K \xc4;' \
'script-source,18,file:///w/na.mjs,class \xc4 { x = 1; }
code-creation,JS,10,100,0x1000,30,\xc4 file:///w/na.mjs:1:1,0x9001,~
code-source-info,0x1000,18,0,0,C0O0
code-creation,JS,10,110,0x2000,40,\xc4 file:///w/na.mjs:1:11,0x9002,~
code-source-info,0x2000,18,10,15,C0O10'
  cwc 'CW39 identity: unclosed block comment fails closed' 'C' 'K C;A C|class-window: tokenizer: unclosed block comment;' \
'script-source,19,file:///w/bad.mjs,/* unclosed comment class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/bad.mjs:1:1,0x9001,~
code-source-info,0x1000,19,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/bad.mjs:1:5,0x9002,~
code-source-info,0x2000,19,5,10,C0O5'
  cwc 'CW40 identity: target compiled across 2 scripts -> AMBIGUOUS (MI1)' 'C' 'K C;A C|class-window: script-count: target C compiled across 2 scripts;' \
'script-source,20,file:///w/s1.mjs,class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/s1.mjs:1:11,0x9001,~
code-source-info,0x1000,20,10,15,C0O10
code-creation,JS,10,110,0x2000,40,C file:///w/s2.mjs:1:11,0x9002,~
code-source-info,0x2000,20,10,15,C0O10'
  cwc 'CW41 identity: two class C with only 2nd compiled -> AMBIGUOUS (MI3)' 'C' 'K C;A C|class-window: class-count: found 2 class declarations named C (want 1);' \
'script-source,21,file:///w/two2.mjs,class C { a = 1; }\n{ class C { x = 1; } }
code-creation,JS,10,100,0x1000,30,C file:///w/two2.mjs:2:3,0x9001,~
code-source-info,0x1000,21,21,21,C0O21
code-creation,JS,10,110,0x2000,40,C file:///w/two2.mjs:2:13,0x9002,~
code-source-info,0x2000,21,31,36,C0O31'
  cwc 'CW42 identity: function C with 2 inner spans -> AMBIGUOUS (MT9)' 'C' 'K C;A C|class-window: class-count: found 0 class declarations named C (want 1);' \
'script-source,22,file:///w/fn0.mjs,function C() { x = 1; y = 2; }
code-creation,JS,10,100,0x1000,30,C file:///w/fn0.mjs:1:16,0x9001,~
code-source-info,0x1000,22,15,20,C0O15
code-creation,JS,10,110,0x2000,40,C file:///w/fn0.mjs:1:23,0x9002,~
code-source-info,0x2000,22,22,27,C0O22'
  cwc 'CW43 identity: 2 scripts, csi on one sid -> AMBIGUOUS (N6 MI1 flip)' 'C' 'K C;A C|class-window: script-count: target C compiled across 2 scripts;' \
'script-source,20,file:///w/s2.mjs,class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/s1.mjs:1:1,0x9001,~
code-source-info,0x1000,20,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/s2.mjs:1:11,0x9002,~
code-source-info,0x2000,20,10,15,C0O10'
  cwc 'CW44 identity: function C with kw + group spans -> AMBIGUOUS (N6 MT9 flip)' 'C' 'K C;A C|class-window: class-count: found 0 class declarations named C (want 1);' \
'script-source,22,file:///w/fn1.mjs,function C() { x = 1; y = 2; }
code-creation,JS,10,100,0x1000,30,C file:///w/fn1.mjs:1:1,0x9001,~
code-source-info,0x1000,22,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/fn1.mjs:1:16,0x9002,~
code-source-info,0x2000,22,15,27,C0O15'
  cwp 'CW46 slash row 3: after } refused' 'K C;A C|class-window: slash: after };' '{} /x/i;'
  cwp 'CW47 slash: after expression ) allowed' 'K C;' '(a + b) / 2;'
  cwp 'CW48 slash: // after } allowed' 'K C;' '{} // c'
  cwp 'CW49 slash: /* after } allowed' 'K C;' '{} /* c */ x;'
  cwp 'CW50 slash: /* and // after ) allowed' 'K C;' '(a) /* c */ // d'
  cwp 'CW51 slash row 3: if ((a)) /x/ refused' 'K C;A C|class-window: slash: after statement-head );' 'if ((a)) /x/i;'
  cwp 'CW52 slash: if ((a) / 2) allowed' 'K C;' 'if ((a) / 2) x;'
  cwp 'CW53 slash row 3: for (const r of [a]) /x/ refused' 'K C;A C|class-window: slash: after statement-head );' 'for (const r of [a]) /x/i;'
  cwp 'CW54 slash row 3: do ; while (0) /x/ refused' 'K C;A C|class-window: slash: after statement-head );' 'do ; while (0) /x/i;'
  cwp 'CW55 slash row 3: for await (...) /x/ refused' 'K C;A C|class-window: slash: after statement-head );' 'for await (const x of y) /x/i;'
  cwp 'CW56 slash row 3: .cjs with (o) /x/ refused' 'K C;A C|class-window: slash: after statement-head );' 'with (o) /x/i;' 'file:///w/p.cjs'
  cwp 'CW57 slash row 3: if (a) /x/ inside a template refused' 'K C;A C|class-window: slash: after statement-head );' 'x = `${(() => { if (a) /x/i })()}`;'
  cwp 'CW58 slash row 3: after ++ refused' 'K C;A C|class-window: slash: after ++;' 'a++ /x/i;'
  cwp 'CW59 slash row 3: after -- refused' 'K C;A C|class-window: slash: after --;' 'a-- /x/i;'
  cwp 'CW60 slash row 3: after of refused' 'K C;A C|class-window: slash: after of;' 'of / 1;'
  cwp 'CW61 slash row 3: .cjs await / refused' 'K C;A C|class-window: slash: after .cjs await;' 'await / 1;' 'file:///w/p.cjs'
  cwp 'CW62 slash row 3: .cjs yield / refused' 'K C;A C|class-window: slash: after .cjs yield;' 'yield / 1;' 'file:///w/p.cjs'
  cwp 'CW63 slash: ESM await /x/ allowed' 'K C;' 'await /x/i;'
  cwp 'CW64 slash: ESM yield /x/ in a generator allowed' 'K C;' 'function* g() { yield /x/i; }'
  cwp 'CW65 slash row 2: this.#n / 2 allowed' 'K C;' 'this.#n / 2;'
  cwp 'CW66 slash row 2: o.return / 1 allowed' 'K C;' 'o.return / 1;'
  cwp 'CW67 slash row 2: o?.default / 2 allowed' 'K C;' 'o?.default / 2;'
  cwp 'CW68 slash row 2: extends /=/ allowed' 'K C;' 'class D extends /=/.constructor {}'
  cwp 'CW69 slash row 2: this.#n / (a) / 2 allowed' 'K C;' 'this.#n / (a) / 2;'
  cwp 'CW70 slash row 2: o.return / (a) / 1 allowed' 'K C;' 'o.return / (a) / 1;'
  cwp 'CW71 slash: [...typeof /x/] agreement accept' 'K C;' 'x = [...typeof /x/];'
  cwp 'CW72 slash: [...typeof /(a)/ 2] agreement refuse' 'K C;A C|class-window: slash: structure differs: K4 at 35;' 'x = [...typeof /(a)/ 2];'
  cwp 'CW73 slash row 2: extends /[(]/ allowed' 'K C;' 'class D extends /[(]/.constructor {}'
  cwp 'CW74 slash row 1: let z LF /x/ refused' 'K C;A C|class-window: slash: LineTerminator between a division token and /;' 'let z\n/x/'
  cwp 'CW75 slash row 1: x LF / 2 refused' 'K C;A C|class-window: slash: LineTerminator between a division token and /;' 'x\n/ 2'
  cwp 'CW76 slash row 1: x /* LF */ / 2 refused' 'K C;A C|class-window: slash: LineTerminator between a division token and /;' 'x /*\n*/ / 2'
  cwp 'CW77 slash: x /* */ / 2 allowed' 'K C;' 'x /* */ / 2'
  cwp 'CW78 paren: unbalanced ) refused' 'K C;A C|class-window: tokenizer: unmatched closing paren );' 'x = a);'
  cwp 'CW79 paren: ( } interleave refused' 'K C;A C|class-window: tokenizer: closer } does not match the open frame;' 'x = ( };'
  cwp 'CW80 paren: open ( at EOF refused' 'K C;A C|class-window: tokenizer: unclosed paren at EOF;' 'x = (a;'
  cwp 'CW81 paren: { ) interleave refused' 'K C;A C|class-window: tokenizer: closer ) does not match the open frame;' '{ );'
  cwp 'CW82 agree K1 accept (RESYNC at class)' 'K C;' 'x = in/ b /i class;'
  cwp 'CW83 agree K2 accept (RESYNC at {)' 'K C;' 'x = in/ b /i {}'
  cwp 'CW84 agree K3 accept (RESYNC at })' 'K C;' '{ in/ b /i }'
  cwp 'CW85 agree K4 accept (RESYNC at ()' 'K C;' 'x = in/ b /i (c);'
  cwp 'CW86 agree K5 accept (RESYNC at ))' 'K C;' '( in/ b /i );'
  cwp 'CW87 agree K6 accept (RESYNC at ;)' 'K C;' 'x = in/ b /i;'
  cwp 'CW88 agree K7 accept (comment open in both)' 'K C;' 'x = in/ o.b/i /* c */ d;'
  cwp 'CW89 agree K8 accept (RESYNC at a string)' 'K C;' 'x = in/ b /i "s";'
  cwp 'CW90 agree K9 accept (RESYNC at a template)' 'K C;' 'x = in/ b /i `t`;'
  cwp 'CW91 agree K10 accept (RESYNC at the outer ])' 'K C;' 'x = o[in/ b /i];'
  cwp 'CW92 disagree K1 refuse' 'K C;A C|class-window: slash: structure differs: K1 at 29;' 'x = in/ b class/ c;'
  cwp 'CW93 disagree K2 refuse' 'K C;A C|class-window: slash: structure differs: K2 at 28;' 'x = in/ b{ extends/ {/ c }'
  cwp 'CW94 disagree K3 refuse' 'K C;A C|class-window: slash: structure differs: K3 at 26;' '{ in/ b} extends/ }c/ d'
  cwp 'CW95 disagree K4 refuse' 'K C;A C|class-window: slash: structure differs: K4 at 28;' 'x = in/ b( extends/ (c/ d )'
  cwp 'CW96 disagree K5 refuse' 'K C;A C|class-window: slash: structure differs: K5 at 26;' '( in/ b) extends/ )/ c'
  cwp 'CW97 disagree K6 refuse' 'K C;A C|class-window: slash: structure differs: K6 at 28;' 'x = in/ b;/ c;'
  cwp 'CW98 disagree K7 refuse' 'K C;A C|class-window: slash: scan error in the DIV reading: escape sequence in code;' 'x = in/ b\\/* c */ d;'
  cwp 'CW99 disagree K8 refuse' 'K C;A C|class-window: slash: structure differs: K8 at 28;' 'x = in/ b"c"/ d;'
  cwp 'CW100 disagree K9 refuse' 'K C;A C|class-window: slash: structure differs: K9 at 28;' 'x = in/ b`c`/ d;'
  cwc 'CW101 disagree K10 refuse ([in/2]=[[1]/ 3]; in a class body)' 'C' 'K C;A C|class-window: slash: structure differs: K10 at 17;' \
'script-source,31,file:///w/k10.mjs,class C {\n  [in/2]=[[1]/ 3];\n}
code-creation,JS,10,100,0x1000,30,C file:///w/k10.mjs:1:1,0x9001,~
code-source-info,0x1000,31,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/k10.mjs:2:3,0x9002,~
code-source-info,0x2000,31,12,27,C0O12'
  cwp 'CW102 agree step a: x = in/ 2 no window' 'K C;' 'x = in/ 2;'
  cwp 'CW103 agree step d: no resync on the line' 'K C;A C|class-window: slash: no resync on the line;' 'x = in/ b /i\n;'
  cwp 'CW104 agree step b: nested / refused' 'K C;A C|class-window: slash: nested / in a window;' 'x = in/ b in/ d /;'
  cwp 'CW105 agree step d: scan error in DIV' 'K C;A C|class-window: slash: scan error in the DIV reading: HTML-like comment outside .cjs;' 'x = in/<!--/;'
  cwp 'CW106 agree step d: scan error in RE' 'K C;A C|class-window: slash: scan error in the RE reading: HTML-like comment outside .cjs;' 'x = in/ b\x27/<!--\x27;'
  cwp 'CW107 agree STATE: frame-stack difference refused' 'K C;A C|class-window: slash: no resync on the line;' 'x in/ b/if(c\n);'
  cwp 'CW108 agree STATE: bracket-balance difference refused' 'K C;A C|class-window: slash: scan error in the DIV reading: escape sequence in code;' 'x = in/ b\\[/ d;'
  cwp 'CW109 agree STATE: member-flag source refused at step a (digit-first)' 'K C;A C|class-window: tokenizer: digit-first regex flag 2;' 'x in/ o.b/2a. return /x/;'
  cwp 'CW110 agree STATE: popped-) record difference refused' 'K C;A C|class-window: slash: in the DIV reading: after statement-head );' 'x in/ o.b/if(c) /x/i;'
  cwp 'CW111 agree STATE: for-await difference refused' 'K C;A C|class-window: slash: in the DIV reading: after statement-head );' 'x in/ o.b/for await(c) /x/i;'
  cwc 'CW112 same-result: group end x = in/ b /i; (step f)' 'C' 'K C;' \
'script-source,32,file:///w/sr1.mjs,class C {\n  x = in/ b /i;\n}
code-creation,JS,10,100,0x1000,30,C file:///w/sr1.mjs:1:1,0x9001,~
code-source-info,0x1000,32,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/sr1.mjs:2:3,0x9002,~
code-source-info,0x2000,32,12,24,C0O12'
  cwc 'CW113 same-result: /a/i; as a class element (step f)' 'C' 'K C;A C|class-window: body: unexpected class element token /;' \
'script-source,33,file:///w/sr2.mjs,class C {\n  x = 1; /a/i;\n}
code-creation,JS,10,100,0x1000,30,C file:///w/sr2.mjs:1:1,0x9001,~
code-source-info,0x1000,33,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/sr2.mjs:2:3,0x9002,~
code-source-info,0x2000,33,12,17,C0O12'
  cwc 'CW114 same-result: in/ b/ class C {...} (step f)' 'C' 'K C;' \
'script-source,34,file:///w/sr3.mjs,in/ b/ class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/sr3.mjs:1:8,0x9001,~
code-source-info,0x1000,34,7,7,C0O7
code-creation,JS,10,110,0x2000,40,C file:///w/sr3.mjs:1:18,0x9002,~
code-source-info,0x2000,34,17,22,C0O17'
  cwc 'CW115 route: u2 canned source -> after }' 'C' 'K C;A C|class-window: slash: after };' \
'script-source,42,file:///w/lib.mjs,let q;\nexport class C {\n  constructor(v) { this.v = v; }\n  m() { return {} / 1 }/*/ */\n}\nq = {} / 1; { class C {/*/ */ ;\n  static s = 1; x2 = {} / 1 }/*/ */ }\n
code-creation,JS,10,1000,0x1000,20,C file:///w/lib.mjs:3:14,0x2000,~
code-source-info,0x1000,42,37,55,C0O1,,
code-creation,JS,10,1001,0x1100,20,C file:///w/lib.mjs:7:3,0x2100,~
code-source-info,0x1100,42,123,135,C0O1,,
code-creation,JS,12,1002,0x1200,40,C file:///w/lib.mjs:3:14,0x2000,*
code-source-info,0x1200,42,37,55,C0O1,,'
  cwc 'CW116 route: of canned source -> after of' 'C' 'K C;A C|class-window: slash: after of;' \
'script-source,42,file:///w/lib.mjs,var of\nexport class C {\n  constructor(v) { this.v = v; }\n  m() { return of / 1 }/*/ */\n}\nof= of / 1; { class C {/*/ */ ;\n  static s = 1; x2 = of / 1 }/*/ */ }\n
code-creation,JS,10,1000,0x1000,20,C file:///w/lib.mjs:3:14,0x2000,~
code-source-info,0x1000,42,37,55,C0O1,,
code-creation,JS,10,1001,0x1100,20,C file:///w/lib.mjs:7:3,0x2100,~
code-source-info,0x1100,42,123,135,C0O1,,
code-creation,JS,12,1002,0x1200,40,C file:///w/lib.mjs:3:14,0x2000,*
code-source-info,0x1200,42,37,55,C0O1,,'
  cwc 'CW117 route: asi2 canned source -> LineTerminator' 'C' 'K C;A C|class-window: slash: LineTerminator between a division token and /;' \
'script-source,42,file:///w/lib.mjs,let q;\nexport class C {\n  constructor(v) { this.v = v; }\n  m() { let z\n/[/*]/ } } // */\nlet w\n/[/*]/; q = class C { // */ }\n  static s = 1; x2 = q / 1 }\n
code-creation,JS,10,1000,0x1000,20,C file:///w/lib.mjs:3:14,0x2000,~
code-source-info,0x1000,42,37,55,C0O1,,
code-creation,JS,10,1001,0x1100,20,C file:///w/lib.mjs:8:3,0x2100,~
code-source-info,0x1100,42,126,138,C0O1,,
code-creation,JS,12,1002,0x1200,40,C file:///w/lib.mjs:3:14,0x2000,*
code-source-info,0x1200,42,37,55,C0O1,,'
  cwc 'CW118 route: pp-moved canned source -> after ++' 'C' 'K C;A C|class-window: slash: after ++;' \
'script-source,42,file:///w/lib.mjs,let q;\nexport class C {\n  [++/2]=[[1]/.lastIndex](b) {};\n  x = 1;\n}\n
code-creation,JS,10,1000,0x1000,20,C file:///w/lib.mjs:2:8,0x2000,~
code-source-info,0x1000,42,14,14,C0O1,,
code-creation,JS,10,1001,0x1100,20,C file:///w/lib.mjs:3:3,0x2100,~
code-source-info,0x1100,42,26,64,C0O1,,'
  cwc 'CW119 route: if (0) /=/ source -> after statement-head )' 'C' 'K C;A C|class-window: slash: after statement-head );' \
'script-source,42,file:///w/lib.mjs,let q;\nexport class C {\n  constructor(v) { this.v = v; }\n}\nif (0) /=/; { class C {/*/ */ ;\n  static s = 1 } }\n
code-creation,JS,10,1000,0x1000,20,C file:///w/lib.mjs:3:14,0x2000,~
code-source-info,0x1000,42,37,55,C0O1,,
code-creation,JS,10,1001,0x1100,20,C file:///w/lib.mjs:6:3,0x2100,~
code-source-info,0x1100,42,99,111,C0O1,,'
  cwp 'CW120 settle DIV: ID / (b) / 2' 'K C;' 'x = a / (b) / 2;'
  cwp 'CW121 settle DIV: NUM / (b) / 2' 'K C;' 'x = 1 / (b) / 2;'
  cwp 'CW122 settle DIV: STR / (b) / 2' 'K C;' 'x = "s" / (b) / 2;'
  cwp 'CW123 settle DIV: template tail / (b) / 2' 'K C;' 'x = `t` / (b) / 2;'
  cwp 'CW124 settle DIV: REGEX / (b) / 2' 'K C;' 'x = /r/ / (b) / 2;'
  cwp 'CW125 settle DIV: ] / (b) / 2' 'K C;' 'x = o[0] / (b) / 2;'
  cwp 'CW126 settle DIV: expression ) / (b) / 2' 'K C;' 'x = (a) / (b) / 2;'
  cwp 'CW127 settle DIV: .cjs let / (b) / 2' 'K C;' 'let / (b) / 2;' 'file:///w/p.cjs'
  cwp 'CW128 settle DIV: async / (b) / 2' 'K C;' 'async / (b) / 2;'
  cwp 'CW129 settle DIV: .cjs static / (b) / 2' 'K C;' 'static / (b) / 2;' 'file:///w/p.cjs'
  cwp 'CW130 near-miss DIV: typeof / (b) / 2 -> check' 'K C;A C|class-window: slash: structure differs: K4 at 32;' 'x = typeof / (b) / 2;'
  cwp 'CW131 near-miss DIV: ESM await / (b) / 2 -> check' 'K C;A C|class-window: slash: structure differs: K4 at 27;' 'await / (b) / 2;'
  cwp 'CW132 near-miss DIV: yield / (b) / 2 in a generator -> check' 'K C;A C|class-window: slash: structure differs: K4 at 43;' 'function* g() { yield / (b) / 2; }'
  cwp 'CW133 near-miss DIV: NUM LF / -> row 1' 'K C;A C|class-window: slash: LineTerminator between a division token and /;' 'x = 1\n/ (b) / 2;'
  cwp 'CW134 near-miss DIV: STR LF / -> row 1' 'K C;A C|class-window: slash: LineTerminator between a division token and /;' 'x = "s"\n/ (b) / 2;'
  cwp 'CW135 near-miss DIV: template tail LF / -> row 1' 'K C;A C|class-window: slash: LineTerminator between a division token and /;' 'x = `t`\n/ (b) / 2;'
  cwp 'CW136 near-miss DIV: REGEX LF / -> row 1' 'K C;A C|class-window: slash: LineTerminator between a division token and /;' 'x = /r/\n/ (b) / 2;'
  cwp 'CW137 near-miss DIV: ] LF / -> row 1' 'K C;A C|class-window: slash: LineTerminator between a division token and /;' 'x = o[0]\n/ (b) / 2;'
  cwp 'CW138 near-miss DIV: ) LF / -> row 1' 'K C;A C|class-window: slash: LineTerminator between a division token and /;' 'x = (a)\n/ (b) / 2;'
  cwp 'CW139 near-miss DIV: template ${ / (b) / 2 -> check' 'K C;A C|class-window: slash: structure differs: K4 at 29;' 'x = `${ / (b) / 2}`;'
  cwp 'CW140 settle RE: = /(c)/' 'K C;' 'x = /(c)/;'
  cwp 'CW141 settle RE: ( /(c)/' 'K C;' 'f(/(c)/);'
  cwp 'CW142 settle RE: , /(c)/' 'K C;' 'f(a\x2c /(c)/);'
  cwp 'CW143 settle RE: => /(c)/' 'K C;' 'f = () => /(c)/;'
  cwp 'CW144 settle RE: == /(c)/' 'K C;' 'x = a == /(c)/;'
  cwp 'CW145 settle RE: != /(c)/' 'K C;' 'x = a != /(c)/;'
  cwp 'CW146 settle RE: <= /(c)/' 'K C;' 'x = a <= /(c)/;'
  cwp 'CW147 settle RE: >= /(c)/' 'K C;' 'x = a >= /(c)/;'
  cwp 'CW148 settle RE: < /(c)/' 'K C;' 'x = a < /(c)/;'
  cwp 'CW149 settle RE: > /(c)/' 'K C;' 'x = a > /(c)/;'
  cwp 'CW150 settle RE: + /(c)/' 'K C;' 'x = a + /(c)/;'
  cwp 'CW151 settle RE: - /(c)/' 'K C;' 'x = a - /(c)/;'
  cwp 'CW152 settle RE: * /(c)/' 'K C;' 'x = a * /(c)/;'
  cwp 'CW153 settle RE: % /(c)/' 'K C;' 'x = a % /(c)/;'
  cwp 'CW154 settle RE: & /(c)/' 'K C;' 'x = a & /(c)/;'
  cwp 'CW155 settle RE: | /(c)/' 'K C;' 'x = a | /(c)/;'
  cwp 'CW156 settle RE: ^ /(c)/' 'K C;' 'x = a ^ /(c)/;'
  cwp 'CW157 settle RE: ! /(c)/' 'K C;' 'x = !/(c)/;'
  cwp 'CW158 settle RE: ~ /(c)/' 'K C;' 'x = ~/(c)/;'
  cwp 'CW159 settle RE: ? /(c)/' 'K C;' 'x = a ? /(c)/ : b;'
  cwp 'CW160 settle RE: : /(c)/' 'K C;' 'x = a ? b : /(c)/;'
  cwp 'CW161 settle RE: = LF /(c)/' 'K C;' 'x =\n/(c)/;'
  cwp 'CW162 near-miss RE: [ /(c)/ -> check' 'K C;A C|class-window: slash: structure differs: K4 at 25;' 'x = [/(c)/];'
  cwp 'CW163 near-miss RE: ; /(c)/ -> check' 'K C;A C|class-window: slash: structure differs: K4 at 21;' ';/(c)/;'
  cwp 'CW164 near-miss RE: / /(c)/ -> check' 'K C;A C|class-window: slash: structure differs: K4 at 28;' 'x = a / /(c)/;'
  cwp 'CW165 near-miss RE: { /(c)/ -> check' 'K C;A C|class-window: slash: structure differs: K4 at 22;' '{ /(c)/ }'
  cwp 'CW166 settle RE: = /class C {}/ (F-B1 shape)' 'K C;' 'const r=/class C {}/;'
  cwc 'CW167 flags: F-E1 in/x/a1. -> both readings agree (Q-CW-PREREAD2 (a))' 'C' 'K C;A C|class-window: class-count: found 0 class declarations named C (want 1);' \
'script-source,34,file:///w/b3.mjs,in/x/a1. class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/b3.mjs:1:10,0x9001,~
code-source-info,0x1000,34,9,9,C0O9
code-creation,JS,10,110,0x2000,40,C file:///w/b3.mjs:1:20,0x9002,~
code-source-info,0x2000,34,19,24,C0O19'
  cwc 'CW168 flags: in/x/$_. -> both readings agree ($ _ flags)' 'C' 'K C;A C|class-window: class-count: found 0 class declarations named C (want 1);' \
'script-source,34,file:///w/b3.mjs,in/x/$_. class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/b3.mjs:1:10,0x9001,~
code-source-info,0x1000,34,9,9,C0O9
code-creation,JS,10,110,0x2000,40,C file:///w/b3.mjs:1:20,0x9002,~
code-source-info,0x2000,34,19,24,C0O19'
  cwp 'CW169 flags: non-ASCII \u flag after = refused' 'K C;A C|class-window: tokenizer: non-ASCII regex flag \u00e9;' 'x = /c/\u00e9;'
  cwp 'CW170 flags: non-ASCII \u flag at step a refused' 'K C;A C|class-window: tokenizer: non-ASCII regex flag \u00e9;' 'x = a in/c/\u00e9;'
  cwp 'CW171 flags: raw high byte after a regex refused' 'K C;A C|class-window: tokenizer: non-ASCII regex flag (raw byte);' 'x = /c/'$'\xe9'';'
  cwc 'CW172 flags: F-R3C-1 in/x/1a. -> digit-first flag refused (Q-CW-PREREAD3 (a))' 'C' 'K C;A C|class-window: tokenizer: digit-first regex flag 1;' \
'script-source,34,file:///w/b3.mjs,in/x/1a. class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/b3.mjs:1:10,0x9001,~
code-source-info,0x1000,34,9,9,C0O9
code-creation,JS,10,110,0x2000,40,C file:///w/b3.mjs:1:20,0x9002,~
code-source-info,0x2000,34,19,24,C0O19'
  cwp 'CW173 flags: near-miss in/c/a1 (digit after a letter flag) accepted' 'K C;' 'x = a in/c/a1;'
  cwp 'CW174 regex: LineTerminator inside an RE-settled regex body refused (R29)' 'K C;A C|class-window: tokenizer: unterminated regex literal;' 'x = /a\nclass C {}\n/;'
  cwp 'CW175 flags: digit-first flag before a second class C refused (decision flip)' 'K C;A C|class-window: tokenizer: digit-first regex flag 1;' 'a in/x/1a. class C { y = 2; }'
  cwc 'CW176 lsps: U+2028 then --> in .cjs is a comment (class 0-36)' 'C' 'K C;' \
'script-source,30,file:///w/l1.cjs,class C { x = 1; m() { a\u2028--> }} {{\n}}
code-creation,JS,10,100,0x1000,30,C file:///w/l1.cjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/l1.cjs:1:11,0x9002,~
code-source-info,0x2000,30,10,15,C0O10'
  cwc 'CW177 lsps: U+2029 then --> in .cjs is a comment (class 0-36)' 'C' 'K C;' \
'script-source,30,file:///w/p1.cjs,class C { x = 1; m() { a\u2029--> }} {{\n}}
code-creation,JS,10,100,0x1000,30,C file:///w/p1.cjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/p1.cjs:1:11,0x9002,~
code-source-info,0x2000,30,10,15,C0O10'
  cwc 'CW178 lsps: U+2028 then --> in .js refused' 'C' 'K C;A C|class-window: tokenizer: HTML-like comment outside .cjs;' \
'script-source,30,file:///w/l1.js,class C { x = 1; m() { a\u2028--> }} {{\n}}
code-creation,JS,10,100,0x1000,30,C file:///w/l1.js:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/l1.js:1:11,0x9002,~
code-source-info,0x2000,30,10,15,C0O10'
  cwc 'CW179 lsps: U+2029 then --> in .mjs refused' 'C' 'K C;A C|class-window: tokenizer: HTML-like comment outside .cjs;' \
'script-source,30,file:///w/p1.mjs,class C { x = 1; m() { a\u2029--> }} {{\n}}
code-creation,JS,10,100,0x1000,30,C file:///w/p1.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/p1.mjs:1:11,0x9002,~
code-source-info,0x2000,30,10,15,C0O10'
  cwp 'CW180 lsps: x U+2028 / 2 refused by row 1' 'K C;A C|class-window: slash: LineTerminator between a division token and /;' 'x\u2028/ 2'

  # --- CWN1-CWN11: the new 1.3.1 rows (PLAN-G2 G2-5 + rows for the G2-B1 survivor mutants). The class-window part of
  # each expectation is the prototype's decision on the same log (R1-R4 above); the V8 part is Q-CW-V8AUDIT (a) (12.4 /
  # 13.6 / 14.6 / 15.6), Q-CW131-T2LINE1 (a) (V8 only from a line-1 v8-version row, else ?) and Q-CW131-V8TEXT (c).
  # CWB = a ONE log: class C { x = 1; } with a default-constructor location and the field-group location
  CWS='script-source,30,file:///w/p.mjs,class C { x = 1; }'
  CWC1='code-creation,JS,10,100,0x1000,30,C file:///w/p.mjs:1:1,0x9001,~'
  CWI1='code-source-info,0x1000,30,0,0,C0O0'
  CWT='code-creation,JS,10,110,0x2000,40,C file:///w/p.mjs:1:11,0x9002,~'$'\n''code-source-info,0x2000,30,10,15,C0O10'
  CWB="$CWS"$'\n'"$CWC1"$'\n'"$CWI1"$'\n'"$CWT"
  CWU='class-window: unaudited: class-window not audited for V8 '
  check 'CWN1 V8 12.4 / 13.6 / 15.6 (audited): a ONE log -> K only, no A record' \
    "$(cwrec C 'v8-version,12,4,254,21,-node.57,0'$'\n'"$CWB")#$(cwrec C 'v8-version,13,6,233,8,-node.1,0'$'\n'"$CWB")#$(cwrec C 'v8-version,15,6,75,50,-node.11,0'$'\n'"$CWB")" \
    'K C;#K C;#K C;'
  check 'CWN2 V8 12.2 / 13.2 / x,y / a v8-version row on line 2 (not audited) -> A unaudited with the exact text (V8 ? when not read from line 1)' \
    "$(cwrec C 'v8-version,12,2,297,3,-node.1,0'$'\n'"$CWB")#$(cwrec C 'v8-version,13,2,152,41,-node.1,0'$'\n'"$CWB")#$(cwrec C 'v8-version,x,y,0,0,-node.1,0'$'\n'"$CWB")#$(cwrec C 'v8-platform,macos,macos'$'\n'"$CWV"$'\n'"$CWB")#$(cwrec C 'v8-version,13,2,152,41,-node.1,0'$'\n'"$CWS"$'\n'"$CWC1"$'\n'"$CWT")#$(cwrec C 'v8-version,14,x,0,0,-node.1,0'$'\n'"$CWB")" \
    'K C;A C|class-window: unaudited: class-window not audited for V8 12.2;#K C;A C|class-window: unaudited: class-window not audited for V8 13.2;#K C;A C|class-window: unaudited: class-window not audited for V8 ?;#K C;A C|class-window: unaudited: class-window not audited for V8 ?;#K C;A C|class-window: unaudited: class-window not audited for V8 13.2;#K C;A C|class-window: unaudited: class-window not audited for V8 ?;'
  CWJ=$(cwraw C 'v8-version,13,2,152,41,-node.1,0'$'\n'"$CWB")
  JRC=(0 0); JLOG=("" ""); JREC=("$CWJ" "$CWJ")
  judge_side C "$msdir" g_cw1; cwj1="$JV:$JWHY"
  CWJ=$(cwraw C 'v8-version,x,y,0,0,-node.1,0'$'\n'"$CWB")
  JRC=(0 0); JLOG=("" ""); JREC=("$CWJ" "$CWJ")
  judge_side C "$msdir" g_cw2; cwj2="$JV:$JWHY"
  check 'CWN3 judge_side: an unaudited V8 (13.2, x,y) -> NO-VERDICT, the ambiguous line + the verbatim suffix (Q-CW131-V8TEXT (c))' \
    "$cwj1#$cwj2" \
    "NO-VERDICT:ambiguous target function 'C' defined at >1 location in run 1 (class-window: unaudited: class-window not audited for V8 13.2)#NO-VERDICT:ambiguous target function 'C' defined at >1 location in run 1 (class-window: unaudited: class-window not audited for V8 ?)"
  CW2T='script-source,30,file:///w/t.mjs,class C { x = 1; } class D { y = 2; }'
  CW2T="$CW2T"$'\n''code-creation,JS,10,100,0x1000,30,C file:///w/t.mjs:1:1,0x9001,~'$'\n''code-source-info,0x1000,30,0,0,C0O0'
  CW2T="$CW2T"$'\n''code-creation,JS,10,110,0x2000,40,C file:///w/t.mjs:1:11,0x9002,~'$'\n''code-source-info,0x2000,30,10,15,C0O10'
  CW2T="$CW2T"$'\n''code-creation,JS,10,120,0x3000,30,D file:///w/t.mjs:1:20,0x9003,~'$'\n''code-source-info,0x3000,30,19,19,C0O19'
  CW2T="$CW2T"$'\n''code-creation,JS,10,130,0x4000,40,D file:///w/t.mjs:1:30,0x9004,~'$'\n''code-source-info,0x4000,30,29,33,C0O29'
  check 'CWN4 2 targets in 1 script (C ONE, D with a span outside its allowlist), both --fn orders: each target is judged on its own locations' \
    "$(cwrec C,D "$CWV"$'\n'"$CW2T")#$(cwrec D,C "$CWV"$'\n'"$CW2T")" \
    'K C;K D;A D|class-window: allowlist: location file:///w/t.mjs:1:30 span 29..33 not in class D allowlist (kw=19 body=27..36);#K D;A D|class-window: allowlist: location file:///w/t.mjs:1:30 span 29..33 not in class D allowlist (kw=19 body=27..36);K C;'
  CW2S0='script-source,0,file:///w/a.mjs,class C { x = 1; }'$'\n''script-source,010,file:///w/b.mjs,let q = 0;\nclass D { y = 2; }'
  CW2S0="$CW2S0"$'\n''code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:1:1,0x9001,~'$'\n''code-source-info,0x1000,0,0,0,C0O0'
  CW2S0="$CW2S0"$'\n''code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:1:11,0x9002,~'$'\n''code-source-info,0x2000,0,10,15,C0O10'
  CW2S0="$CW2S0"$'\n''code-creation,JS,10,120,0x3000,30,D file:///w/b.mjs:2:1,0x9003,~'$'\n''code-source-info,0x3000,010,11,11,C0O11'
  CW2S0="$CW2S0"$'\n''code-creation,JS,10,130,0x4000,40,D file:///w/b.mjs:2:11,0x9004,~'$'\n''code-source-info,0x4000,010,21,26,C0O21'
  CW2S10=${CW2S0//script-source,0,/script-source,10,}; CW2S10=${CW2S10//,0x1000,0,/,0x1000,10,}; CW2S10=${CW2S10//,0x2000,0,/,0x2000,10,}
  check 'CWN5 2 targets in 2 scripts (script ids 0 / 010, then 10 / 010), both --fn orders: both ONE (the tokenizer runs again for each script id; its cache key is a string)' \
    "$(cwrec C,D "$CWV"$'\n'"$CW2S0")#$(cwrec D,C "$CWV"$'\n'"$CW2S0")#$(cwrec C,D "$CWV"$'\n'"$CW2S10")#$(cwrec D,C "$CWV"$'\n'"$CW2S10")" \
    'K C;K D;#K D;K C;#K C;K D;#K D;K C;'
  cwc 'CWN6 lsps: U+2029 then --> in .js refused (RECHECK-cw-r3e nit 3: the PS twin of CW178)' 'C' 'K C;A C|class-window: tokenizer: HTML-like comment outside .cjs;' \
'script-source,30,file:///w/p1.js,class C { x = 1; m() { a\u2029--> }} {{\n}}
code-creation,JS,10,100,0x1000,30,C file:///w/p1.js:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/p1.js:1:11,0x9002,~
code-source-info,0x2000,30,10,15,C0O10'
  check 'CWN7 code-source-info pairing: a csi row after a code-move, a non-target code-creation or a script-source row is not paired -> csi missing' \
    "$(cwrec C "$CWV"$'\n'"$CWS"$'\n'"$CWC1"$'\n''code-move,0x1000,0x5000'$'\n'"$CWI1"$'\n'"$CWT")#$(cwrec C "$CWV"$'\n'"$CWS"$'\n'"$CWC1"$'\n''code-creation,JS,10,105,0x3000,20,other file:///w/p.mjs:5:1,0x9003,~'$'\n'"$CWI1"$'\n'"$CWT")#$(cwrec C "$CWV"$'\n'"$CWS"$'\n'"$CWC1"$'\n''script-source,31,file:///w/q.mjs,let z = 1;'$'\n'"$CWI1"$'\n'"$CWT")" \
    'K C;A C|class-window: csi: missing code-source-info span for location file:///w/p.mjs:1:1;X code-source-info does not follow its code-creation at log line 5;#K C;A C|class-window: csi: missing code-source-info span for location file:///w/p.mjs:1:1;X code-source-info does not follow its code-creation at log line 5;#K C;A C|class-window: csi: missing code-source-info span for location file:///w/p.mjs:1:1;'
  cwc 'CWN8 a code-source-info row for another address right after the target code-creation is not paired -> csi missing' 'C' 'K C;A C|class-window: csi: missing code-source-info span for location file:///w/p.mjs:1:1;X code-source-info does not follow its code-creation at log line 4;' \
    "$CWS"$'\n'"$CWC1"$'\n''code-source-info,0x1111,30,0,0,C0O0'$'\n'"$CWT"
  cwc 'CWN9 a non-printable byte in a reason (a raw 0x01 in the script url) prints as ? (one printable A record)' 'C' 'K C;A C|class-window: csi: missing code-source-info span for location file:///w/a?b.mjs:1:1;' \
    "script-source,30,file:///w/a"$'\001'"b.mjs,class C { x = 1; }"$'\n'"code-creation,JS,10,100,0x1000,30,C file:///w/a"$'\001'"b.mjs:1:1,0x9001,~"$'\n'"code-creation,JS,10,110,0x2000,40,C file:///w/a"$'\001'"b.mjs:1:11,0x9002,~"$'\n''code-source-info,0x2000,30,10,15,C0O10'
  cwc 'CWN10 ctor-count: an explicit-constructor location plus a default-constructor location (2 constructor locations) refused (0 = CW25)' 'C' 'K C;A C|class-window: ctor-count: want exactly 1 constructor location, got 2;' \
'script-source,10,file:///w/k.mjs,class C { constructor(v) { this.y = v; } }
code-creation,JS,10,100,0x1000,30,C file:///w/k.mjs:1:1,0x9001,~
code-source-info,0x1000,10,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/k.mjs:1:22,0x9002,~
code-source-info,0x2000,10,21,40,C0O21'
  # CWN11: real capture, node v26.3.1 (V8 14.6): the research corpus case L01-inst-field (.handoff evidence
  # class-window/logs/v26.3.1/L01-inst-field.log.gz, sha256/8 d862ff5e): log line 1, its lib.mjs script-source row and
  # the 4 target code-creation rows with the code-source-info row after each (interpreted ~ and optimized +'), the
  # capture's temp path replaced by /w; the prototype prints ONE 88:7-63 on the whole log and on this excerpt
  IFS= read -r -d '' CWR <<'SD_CW_REAL' || true
v8-version,14,6,202,34,-node.20,0
script-source,88,file:///w/lib.mjs,export class C {\n  x = 1;\n  constructor(v) { this.y = v | 0; }\n}\n
code-creation,JS,10,434342,0x2c34e59caf8,8,C file:///w/lib.mjs:2:3,0x1d0a752b5c28,~
code-source-info,0x2c34e59caf8,88,19,24,C0O23C7O24,,
code-creation,JS,10,435286,0x2c34e59d910,25,C file:///w/lib.mjs:3:14,0x1d0a752b5be0,~
code-source-info,0x2c34e59d910,88,39,62,C0O39C14O45C16O56C19O52C24O61,,
code-creation,JS,12,435497,0x115e801a0,336,C file:///w/lib.mjs:2:3,0x1d0a752b5c28,+'
code-source-info,0x115e801a0,88,19,24,C16O19C16O19C32O19C36O23C60O23C64O23C88O24C108O24,,
code-creation,JS,12,435522,0x115ec0040,420,C file:///w/lib.mjs:3:14,0x1d0a752b5be0,+'
code-source-info,0x115ec0040,88,39,62,C16O39C16O39C16O39C32O39C36O23I0C60O23I0C64O23I0C88O56C100O52C104O52C128O61C148O61,F0O39,S0x1d0a752b5c28
SD_CW_REAL
  CWR=${CWR%$'\n'}
  check 'CWN11 real capture node v26.3.1 (V8 14.6): script-source + code-source-info rows of a real log (corpus L01-inst-field) -> K only (ONE)' \
    "$(cwrec C "$CWR")" 'K C;'
  # --- CW182-CW215: prototype 35402176 rows 182-215 (P:2185-:2336, cw-r3f FIX-1..FIX-6), rules R0-R4 (G2r-5)
  cwp 'CW182 numdot: 1e+0.5 is two literals, no member dot' 'K C;' 'x = 1e+0.5;'
  cwp 'CW183 numdot: 1..toString refused' 'K C;A C|class-window: tokenizer: member access on a numeric literal;' 'x = 1..toString();'
  cwp 'CW184 numdot: 5.0.toFixed refused' 'K C;A C|class-window: tokenizer: member access on a numeric literal;' 'x = 5.0.toFixed(2);'
  cwp 'CW185 numdot: 1 .toString refused (token rule, whitespace between)' 'K C;A C|class-window: tokenizer: member access on a numeric literal;' 'x = 1 .toString();'
  cwp 'CW186 numdot: .5.x refused' 'K C;A C|class-window: tokenizer: member access on a numeric literal;' 'x = .5.x;'
  cwp 'CW187 numdot: 1n.x refused' 'K C;A C|class-window: tokenizer: member access on a numeric literal;' 'x = 1n.x;'
  cwp 'CW188 numdot: exact literal forms accepted' 'K C;' 'x = 0x1F_2n + 1_000 + .5e-3 + 0b1_0n + 0o7_7 + 1E5 + 0.5 + 1. + 0n + 2e+1_0;'
  cwp 'CW189 numdot: identifier after a number refused' 'K C;A C|class-window: tokenizer: identifier or digit directly after a number;' 'x = 1in a;'
  cwp 'CW190 numdot: 1__0 refused (separator not between digits)' 'K C;A C|class-window: tokenizer: identifier or digit directly after a number;' 'x = 1__0;'
  cwp 'CW191 numdot: legacy octal 017 outside .cjs refused' 'K C;A C|class-window: tokenizer: identifier or digit directly after a number;' 'x = 017;'
  cwp 'CW192 numdot: .cjs legacy 017 + 08.5 + 09 accepted' 'K C;' 'x = 017 + 08.5 + 09;' 'file:///w/p.cjs'
  cwp 'CW193 numdot: backslash after a number refused' 'K C;A C|class-window: tokenizer: identifier or digit directly after a number;' 'x = 1\\u0030;'
  cwc 'CW194 dots: [...class C {}] is a declaration' 'C' 'K C;' \
'script-source,30,file:///w/s.mjs,x = [...class C { x = 1; }];
code-creation,JS,10,100,0x1000,30,C file:///w/s.mjs:1:9,0x9001,~
code-source-info,0x1000,30,8,8,C0O8
code-creation,JS,10,110,0x2000,40,C file:///w/s.mjs:1:19,0x9002,~
code-source-info,0x2000,30,18,23,C0O18'
  cwp 'CW195 dots: {...class C} is a 2nd class C' 'K C;A C|class-window: class-count: found 2 class declarations named C (want 1);' 'x = { ...class C { y = 2; } };'
  cwp 'CW196 escape: identifier escape in code refused' 'K C;A C|class-window: escape: escape sequence in code;' 'x = a\\u0062;'
  cwp 'CW197 escape: escaped class name refused' 'K C;A C|class-window: escape: escape sequence in code;' 'x = class \\u0043 { y = 2; };'
  cwp 'CW198 escape: backslash in string / regex / template accepted' 'K C;' 'x = "\\u0043" + /\\u0043/i.source + `\\u0043`;'
  cwp 'CW199 escape: backslash inside the DIV reading refused (S13)' 'K C;A C|class-window: slash: scan error in the DIV reading: escape sequence in code;' 'x = in/ b /i \\u0061;'
  cwc 'CW200 header: class H { class LF C } before a real class C refused' 'C' 'K C;A C|class-window: header: class C is not followed by { or extends;' \
'script-source,30,file:///w/h.mjs,class H { class\nC }\nclass C { x = 1; constructor() {} }
code-creation,JS,10,100,0x1000,30,C file:///w/h.mjs:3:29,0x9001,~
code-source-info,0x1000,30,48,53,C0O48
code-creation,JS,10,110,0x2000,40,C file:///w/h.mjs:3:11,0x9002,~
code-source-info,0x2000,30,30,35,C0O30'
  cwc 'CW201 header: import {class as _} before a class as refused' 'as' 'K as;A as|class-window: header: class as is not followed by { or extends;' \
'script-source,30,file:///w/i.mjs,import {class as _} from "./d.mjs";\nclass as { x = 1; constructor() {} }
code-creation,JS,10,100,0x1000,30,as file:///w/i.mjs:2:30,0x9001,~
code-source-info,0x1000,30,65,70,C0O65
code-creation,JS,10,110,0x2000,40,as file:///w/i.mjs:2:12,0x9002,~
code-source-info,0x2000,30,47,52,C0O47'
  cwc 'CW202 header: fake class LF C bound to a later anonymous class body refused' 'C' 'K C;A C|class-window: header: class C is not followed by { or extends;' \
'script-source,30,file:///w/g.mjs,class H { class\nC }\nlet D = { a: class { x = 1; constructor() {} } };
code-creation,JS,10,100,0x1000,30,C file:///w/g.mjs:3:40,0x9001,~
code-source-info,0x1000,30,59,64,C0O59
code-creation,JS,10,110,0x2000,40,C file:///w/g.mjs:3:22,0x9002,~
code-source-info,0x2000,30,41,46,C0O41'
  cwc 'CW203 heritage: extends class D {...} refused' 'C' 'K C;A C|class-window: header: unsupported class heritage class;' \
'script-source,30,file:///w/e.mjs,class C extends class D { static s = 1 } { x = 1; constructor() { super(); } }
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:62,0x9001,~
code-source-info,0x1000,30,61,76,C0O61
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:44,0x9002,~
code-source-info,0x2000,30,43,48,C0O43'
  cwc 'CW204 heritage: extends (class {}) accepted' 'C' 'K C;' \
'script-source,30,file:///w/e.mjs,class C extends (class {}) { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:30,0x9002,~
code-source-info,0x2000,30,29,34,C0O29'
  cwc 'CW205 heritage: extends mixin(Base).x?.y[k] accepted' 'C' 'K C;' \
'script-source,30,file:///w/e.mjs,class C extends mixin(Base).x?.y[k] { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:39,0x9002,~
code-source-info,0x2000,30,38,43,C0O38'
  cwc 'CW206 heritage: extends pick`a` refused (tagged template)' 'C' 'K C;A C|class-window: header: unsupported class heritage `;' \
'script-source,30,file:///w/e.mjs,class C extends pick`a` { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:27,0x9002,~
code-source-info,0x2000,30,26,31,C0O26'
  cwc 'CW207 heritage: extends {} {...} refused' 'C' 'K C;A C|class-window: header: unsupported class heritage {;' \
'script-source,30,file:///w/e.mjs,class C extends {} { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:22,0x9002,~
code-source-info,0x2000,30,21,26,C0O21'
  cwc 'CW208 heritage: extends (class C {...}).b counts 2 classes' 'C' 'K C;A C|class-window: class-count: found 2 class declarations named C (want 1);' \
'script-source,30,file:///w/e.mjs,export class C extends (class C { static b = Object }).b {}
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:8,0x9001,~
code-source-info,0x1000,30,7,7,C0O7
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:33,0x9002,~
code-source-info,0x2000,30,32,52,C0O32'
  cwc 'CW209 heritage: extends new B() refused' 'C' 'K C;A C|class-window: header: unsupported class heritage new;' \
'script-source,30,file:///w/e.mjs,class C extends new B() { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:27,0x9002,~
code-source-info,0x2000,30,26,31,C0O26'
  cwc 'CW210 tripwire: class C text in a field string refused' 'C' 'K C;A C|class-window: tripwire: merge tripwire: raw text class at 22 inside class C span 0..32;' \
'script-source,30,file:///w/t.mjs,class C { x = 1; s = "class C"; }
code-creation,JS,10,100,0x1000,30,C file:///w/t.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/t.mjs:1:11,0x9002,~
code-source-info,0x2000,30,10,30,C0O10'
  cwc 'CW211 tripwire: class + backslash in a comment refused' 'C' 'K C;A C|class-window: tripwire: merge tripwire: raw text class at 20 inside class C span 0..36;' \
'script-source,30,file:///w/t.mjs,class C { x = 1; /* class \\u0043 */ }
code-creation,JS,10,100,0x1000,30,C file:///w/t.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/t.mjs:1:11,0x9002,~
code-source-info,0x2000,30,10,15,C0O10'
  cwc 'CW212 tripwire: word-bounded near misses accepted' 'C' 'K C;' \
'script-source,30,file:///w/t.mjs,class C { x = 1; s = "subclass C classy C class Cx"; }
code-creation,JS,10,100,0x1000,30,C file:///w/t.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/t.mjs:1:11,0x9002,~
code-source-info,0x2000,30,10,51,C0O10'
  cwp 'CW213 disagree K7 refuse (r3f: no backslash)' 'K C;A C|class-window: slash: structure differs: K7 at 29;' 'x = in/ b[/* c */]/ d;'
  cwp 'CW214 agree STATE: bracket-balance difference refused (r3f: no backslash)' 'K C;A C|class-window: slash: no resync on the line;' 'x = in/ b[[]/ d;'
  cwc 'CW215 heritage: extends function () {...} refused' 'C' 'K C;A C|class-window: header: unsupported class heritage function;' \
'script-source,30,file:///w/e.mjs,class C extends function () { x = 1; } {}
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:31,0x9002,~
code-source-info,0x2000,30,30,35,C0O30'
  # --- CWA <id>: the 40 cw-r3f canned attack logs (research/class-window/cases/r3f/<id>/canned.log, byte for byte in
  # a quoted heredoc, cases-r3f.tsv order; label = its expect col). Each log carries its own v8-version line, so cwl
  # adds no $CWV. Wants per FACTS-r3f F5 (golden-r3f/e-census.tsv WANT; the R0-R4 rule).
  cwl() { local L; IFS= read -r -d '' L || true; L=${L%$'\n'}; check "$1" "$(cwrec "$2" "$L")" "$3"; }
  cwl 'CWA N001-min-v26: AMBIGUOUS tokenizer' 'C' 'K C;A C|class-window: tokenizer: member access on a numeric literal;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/N001-min.mjs,let q;export class C{m(){1.. extends/1}/*/ */}\nq=1.. extends/1;{class C{/*/ */;static s=1;m(){1.. extends/1}/*/ */}}\n
code-creation,JS,10,389482,0x349907bdc498,8,C file:///w/N001-min.mjs:2:33,0x18f8b2d9b540,~
code-source-info,0x349907bdc498,83,79,89,C0O88C7O89,,
code-creation,JS,10,390295,0x349907bdd318,2,C file:///w/N001-min.mjs:1:14,0x18f8b2d9b420,~
code-source-info,0x349907bdd318,83,13,13,C1O13,,
code-creation,JS,12,390386,0x119802720,220,C file:///w/N001-min.mjs:1:14,0x18f8b2d9b420,+'
code-source-info,0x119802720,83,13,13,C16O13C16O13C32O13C36O13C56O13,,
SD_CW_R3F
  cwl 'CWA N008-min-v26: AMBIGUOUS tokenizer' 'C' 'K C;A C|class-window: tokenizer: member access on a numeric literal;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/N008-min.mjs,export let __truth;let C;1.. class\nC;1.. extends/1;__truth=class C/* *///\n{x=1;constructor(v){this.y=v}}\n
code-creation,JS,10,390460,0x279edc79c420,8,C file:///w/N008-min.mjs:3:2,0x18dc2fddb470,~
code-source-info,0x279edc79c420,83,75,78,C0O77C7O78,,
code-creation,JS,10,391157,0x279edc79d2c0,22,C file:///w/N008-min.mjs:3:17,0x18dc2fddb428,~
code-source-info,0x279edc79d2c0,83,90,103,C0O90C14O94C16O100C21O102,,
code-creation,JS,12,391319,0x1150c2720,412,C file:///w/N008-min.mjs:3:17,0x18dc2fddb428,+'
code-source-info,0x1150c2720,83,90,103,C16O90C16O90C16O90C32O90C36O77I0C60O77I0C64O77I0C88O100C92O100C96O100C120O102C140O102,F0O90,S0x18dc2fddb470
SD_CW_R3F
  cwl 'CWA N011-min-v26: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/N011-min.mjs,let \\u{61}extends=1\x2Cq;export class C{m(){\\u{61}extends/1}/*/ */}\nq=\\u{61}extends/1;{class C{/*/ */;static s=1;m(){\\u{61}extends/1}/*/ */}}\n
code-creation,JS,10,393919,0x92f1f1dc498,8,C file:///w/N011-min.mjs:2:35,0x35d0d8edb580,~
code-source-info,0x92f1f1dc498,83,99,109,C0O108C7O109,,
code-creation,JS,10,394771,0x92f1f1dd318,2,C file:///w/N011-min.mjs:1:30,0x35d0d8edb460,~
code-source-info,0x92f1f1dd318,83,29,29,C1O29,,
code-creation,JS,12,394857,0x115702720,220,C file:///w/N011-min.mjs:1:30,0x35d0d8edb460,+'
code-source-info,0x115702720,83,29,29,C16O29C16O29C32O29C36O29C56O29,,
SD_CW_R3F
  cwl 'CWA N015-min-v26: AMBIGUOUS header' 'C' 'K C;A C|class-window: header: class C is not followed by { or extends;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/N015-min.mjs,export let __truth;class H{class\nC}const o={...class C{static{__truth=this}x=1;constructor(v){this.y=v}}}\n
code-creation,JS,10,399595,0x2fdd6061c450,12,C file:///w/N015-min.mjs:2:23,0x1f0b3a85b5a8,~
code-source-info,0x2fdd6061c450,83,55,75,C0O69C11O75,,
code-creation,JS,10,399602,0x2fdd6061c4d0,8,C file:///w/N015-min.mjs:2:43,0x1f0b3a85b560,~
code-source-info,0x2fdd6061c4d0,83,75,78,C0O77C7O78,,
code-creation,JS,10,400429,0x2fdd6061d3f8,22,C file:///w/N015-min.mjs:2:58,0x1f0b3a85b518,~
code-source-info,0x2fdd6061d3f8,83,90,103,C0O90C14O94C16O100C21O102,,
code-creation,JS,12,400598,0x119d82720,412,C file:///w/N015-min.mjs:2:58,0x1f0b3a85b518,+'
code-source-info,0x119d82720,83,90,103,C16O90C16O90C16O90C32O90C36O77I0C60O77I0C64O77I0C88O100C92O100C96O100C120O102C140O102,F0O90,S0x1f0b3a85b560
SD_CW_R3F
  cwl 'CWA N016-min-v26: AMBIGUOUS tokenizer' 'C' 'K C;A C|class-window: tokenizer: member access on a numeric literal;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/N016-min.mjs,export let __truth;let C;{1.. class\nC}const o={...class C{static{__truth=this}x=1;constructor(v){this.y=v}}}\n
code-creation,JS,10,407349,0x1837bc01c418,12,C file:///w/N016-min.mjs:2:23,0x3c132f8db510,~
code-source-info,0x1837bc01c418,83,58,78,C0O72C11O78,,
code-creation,JS,10,407356,0x1837bc01c498,8,C file:///w/N016-min.mjs:2:43,0x3c132f8db4c8,~
code-source-info,0x1837bc01c498,83,78,81,C0O80C7O81,,
code-creation,JS,10,408059,0x1837bc01d338,22,C file:///w/N016-min.mjs:2:58,0x3c132f8db480,~
code-source-info,0x1837bc01d338,83,93,106,C0O93C14O97C16O103C21O105,,
code-creation,JS,12,408221,0x115ac2720,412,C file:///w/N016-min.mjs:2:58,0x3c132f8db480,+'
code-source-info,0x115ac2720,83,93,106,C16O93C16O93C16O93C32O93C36O80I0C60O80I0C64O80I0C88O103C92O103C96O103C120O105C140O105,F0O93,S0x3c132f8db4c8
SD_CW_R3F
  cwl 'CWA N017-min-v26: AMBIGUOUS header' 'as' 'K as;A as|class-window: header: class as is not followed by { or extends;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/N017-min.mjs,import{class as _}from"./dep.mjs";export let __truth;const o={...class as{static{__truth=this}x=1;constructor(v){this.y=v}}}\n
code-creation,JS,10,419178,0x9d8442dc400,12,as file:///w/N017-min.mjs:1:75,0x35cca81db790,~
code-source-info,0x9d8442dc400,83,74,94,C0O88C11O94,,
code-creation,JS,10,419187,0x9d8442dc480,8,as file:///w/N017-min.mjs:1:95,0x35cca81db748,~
code-source-info,0x9d8442dc480,83,94,97,C0O96C7O97,,
code-creation,JS,10,420568,0x9d8442dd3f0,22,as file:///w/N017-min.mjs:1:110,0x35cca81db700,~
code-source-info,0x9d8442dd3f0,83,109,122,C0O109C14O113C16O119C21O121,,
code-creation,JS,12,420735,0x119e82720,412,as file:///w/N017-min.mjs:1:110,0x35cca81db700,+'
code-source-info,0x119e82720,83,109,122,C16O109C16O109C16O109C32O109C36O96I0C60O96I0C64O96I0C88O119C92O119C96O119C120O121C140O121,F0O109,S0x35cca81db748
SD_CW_R3F
  cwl 'CWA N020-min-v26: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/N020-min.mjs,class H{class\nC=class \\u0043{x=1;constructor(v){this.y=v}}}export const __truth=new H().C\n
code-creation,JS,10,407812,0x12c22b61c4e0,8,C file:///w/N020-min.mjs:2:16,0x3f70846db6e0,~
code-source-info,0x12c22b61c4e0,83,29,32,C0O31C7O32,,
code-creation,JS,10,409000,0x12c22b61d400,22,C file:///w/N020-min.mjs:2:31,0x3f70846db698,~
code-source-info,0x12c22b61d400,83,44,57,C0O44C14O48C16O54C21O56,,
code-creation,JS,12,409167,0x117d42720,412,C file:///w/N020-min.mjs:2:31,0x3f70846db698,+'
code-source-info,0x117d42720,83,44,57,C16O44C16O44C16O44C32O44C36O31I0C60O31I0C64O31I0C88O54C92O54C96O54C120O56C140O56,F0O44,S0x3f70846db6e0
SD_CW_R3F
  cwl 'CWA N021-min-v26: AMBIGUOUS tokenizer' 'C' 'K C;A C|class-window: tokenizer: member access on a numeric literal;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/N021-min.mjs,let C;1.. class\nC;export const __truth=class \\u0043{x=1;constructor(v){this.y=v}}\n
code-creation,JS,10,405934,0x2a505935c400,8,C file:///w/N021-min.mjs:2:37,0x15a53f61b468,~
code-source-info,0x2a505935c400,83,52,55,C0O54C7O55,,
code-creation,JS,10,406638,0x2a505935d2a0,22,C file:///w/N021-min.mjs:2:52,0x15a53f61b420,~
code-source-info,0x2a505935d2a0,83,67,80,C0O67C14O71C16O77C21O79,,
code-creation,JS,12,406824,0x115342720,412,C file:///w/N021-min.mjs:2:52,0x15a53f61b420,+'
code-source-info,0x115342720,83,67,80,C16O67C16O67C16O67C32O67C36O54I0C60O54I0C64O54I0C88O77C92O77C96O77C120O79C140O79,F0O67,S0x15a53f61b468
SD_CW_R3F
  cwl 'CWA N024-min-v26: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/N024-min.mjs,export class C extends class \\u0043{static s=1}{};Object.setPrototypeOf(C\x2CObject)\n
code-creation,JS,10,406511,0x3f09e91c458,8,C file:///w/N024-min.mjs:1:37,0x20426799b438,~
code-source-info,0x3f09e91c458,83,36,46,C0O45C7O46,,
code-creation,JS,10,407426,0x3f09e91d2d8,31,C file:///w/N024-min.mjs:1:8,0x20426799b480,~
code-source-info,0x3f09e91d2d8,83,7,7,C3O7C24O7C30O7,,
SD_CW_R3F
  cwl 'CWA N026-min-v26: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/N026-min.mjs,export class C extends new class \\u0043{static s=1;constructor(){return Object}}{}\n
code-creation,JS,10,405527,0x247647b9c3c8,8,C file:///w/N026-min.mjs:1:41,0x22c3870db420,~
code-source-info,0x247647b9c3c8,83,40,50,C0O49C7O50,,
code-creation,JS,10,406232,0x247647b9d260,4,C file:///w/N026-min.mjs:1:63,0x22c3870db3d8,~
code-source-info,0x247647b9d260,83,62,79,C0O65C3O78,,
SD_CW_R3F
  cwl 'CWA N051-min-v26: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/N051-min.mjs,export let __truth;let \\u{61}class\x2C\\u{61}extends\x2CC;\\u{61}class\nC;(\\u{61}extends/1);__truth=class C/* )*///\n{x=1;constructor(v){this.y=v}}\n
code-creation,JS,10,405279,0x3f127d4dc408,8,C file:///w/N051-min.mjs:3:2,0x164b9d99b470,~
code-source-info,0x3f127d4dc408,83,108,111,C0O110C7O111,,
code-creation,JS,10,406005,0x3f127d4dd2a8,22,C file:///w/N051-min.mjs:3:17,0x164b9d99b428,~
code-source-info,0x3f127d4dd2a8,83,123,136,C0O123C14O127C16O133C21O135,,
code-creation,JS,12,406161,0x122e42720,412,C file:///w/N051-min.mjs:3:17,0x164b9d99b428,+'
code-source-info,0x122e42720,83,123,136,C16O123C16O123C16O123C32O123C36O110I0C60O110I0C64O110I0C88O133C92O133C96O133C120O135C140O135,F0O123,S0x164b9d99b470
SD_CW_R3F
  cwl 'CWA N052-min-v26: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/N052-min.mjs,class C\\u0031 extends class \\u0043{x=1;constructor(v){this.y=v}}{}export const __truth=Object.getPrototypeOf(C\\u0031)\n
code-creation,JS,10,412237,0x322397b1c448,8,C file:///w/N052-min.mjs:1:36,0x7590315b2a8,~
code-source-info,0x322397b1c448,83,35,38,C0O37C7O38,,
code-creation,JS,10,413094,0x322397b1d2e8,22,C file:///w/N052-min.mjs:1:51,0x7590315b260,~
code-source-info,0x322397b1d2e8,83,50,63,C0O50C14O54C16O60C21O62,,
code-creation,JS,12,413278,0x1159c2720,412,C file:///w/N052-min.mjs:1:51,0x7590315b260,+'
code-source-info,0x1159c2720,83,50,63,C16O50C16O50C16O50C32O50C36O37I0C60O37I0C64O37I0C88O60C92O60C96O60C120O62C140O62,F0O50,S0x7590315b2a8
SD_CW_R3F
  cwl 'CWA F230-v26: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/F230.mjs,class C extends class \\u0043 { x; constructor() {} } {}\nexport const __truth = Object.getPrototypeOf(C);\n
code-creation,JS,10,411954,0x155ff39dc448,7,C file:///w/F230.mjs:1:32,0x39b69f81b518,~
code-source-info,0x155ff39dc448,83,31,32,C1O31C6O32,,
code-creation,JS,10,412850,0x155ff39dd2e0,16,C file:///w/F230.mjs:1:46,0x39b69f81b4d0,~
code-source-info,0x155ff39dd2e0,83,45,50,C0O45C15O49,,
code-creation,JS,12,413013,0x119c02720,344,C file:///w/F230.mjs:1:46,0x39b69f81b4d0,+'
code-source-info,0x119c02720,83,45,50,C16O45C16O45C32O45C36O31I0C60O31I0C64O31I0C88O49C104O49,F0O45,S0x39b69f81b518
SD_CW_R3F
  cwl 'CWA F233-v26: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/F233.mjs,let aclass = 1\x2C C\x2C t;\nt = \\u{61}class\nC = class \\u0043 { x = 1; constructor(v) { this.y = v | 0; } }\nexport const __truth = C;\n
code-creation,JS,10,421308,0x100981edc400,8,C file:///w/F233.mjs:3:20,0x376f5111b6b8,~
code-source-info,0x100981edc400,83,57,62,C0O61C7O62,,
code-creation,JS,10,422046,0x100981edd2a0,25,C file:///w/F233.mjs:3:38,0x376f5111b670,~
code-source-info,0x100981edd2a0,83,75,98,C0O75C14O81C16O92C19O88C24O97,,
code-creation,JS,12,422215,0x117c42720,420,C file:///w/F233.mjs:3:38,0x376f5111b670,+'
code-source-info,0x117c42720,83,75,98,C16O75C16O75C16O75C32O75C36O61I0C60O61I0C64O61I0C88O92C100O88C104O88C128O97C148O97,F0O75,S0x376f5111b6b8
SD_CW_R3F
  cwl 'CWA F235-v26: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/F235.mjs,class X { class\nC = class \\u0043 { x; constructor() {} } }\nexport const __truth = new X().C;\n
code-creation,JS,10,413946,0x2c4b12c5c4e0,7,C file:///w/F235.mjs:2:20,0x29becf01b910,~
code-source-info,0x2c4b12c5c4e0,83,35,36,C1O35C6O36,,
code-creation,JS,10,415105,0x2c4b12c5d3f8,16,C file:///w/F235.mjs:2:34,0x29becf01b8c8,~
code-source-info,0x2c4b12c5d3f8,83,49,54,C0O49C15O53,,
code-creation,JS,12,415266,0x115e82720,344,C file:///w/F235.mjs:2:34,0x29becf01b8c8,+'
code-source-info,0x115e82720,83,49,54,C16O49C16O49C32O49C36O35I0C60O35I0C64O35I0C88O53C104O53,F0O49,S0x29becf01b910
SD_CW_R3F
  cwl 'CWA F256-v26: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/F256.mjs,export class C extends class \\u0043 { static b = Object }.b {}\n
code-creation,JS,10,424675,0x3d978045c438,9,C file:///w/F256.mjs:1:39,0xf0ab9558c18,~
code-source-info,0x3d978045c438,83,38,55,C0O49C8O55,,
code-creation,JS,10,425614,0x3d978045d2c0,31,C file:///w/F256.mjs:1:8,0xf0ab9558c60,~
code-source-info,0x3d978045d2c0,83,7,7,C3O7C24O7C30O7,,
code-creation,JS,12,425748,0x115002720,288,C file:///w/F256.mjs:1:8,0xf0ab9558c60,+'
code-source-info,0x115002720,83,7,7,C16O7C16O7C20O7C36O7C48O7C68O7C84O7,,
SD_CW_R3F
  cwl 'CWA F280-v26: ONE {sid}:7-63' 'C' 'K C;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/F280.mjs,export class C {\n  x = 1;\n  constructor(v) { this.y = v | 0; }\n}\nexport const __truth = (0\x2C eval)("(class C { z = 2; constructor(v) { this.y = v | 1; } })");\n
code-creation,JS,10,421433,0x36303f89c440,8,C file:///w/F280.mjs:2:3,0x1d144d41b780,~
code-source-info,0x36303f89c440,83,19,24,C0O23C7O24,,
code-creation,JS,10,422200,0x36303f89d3a8,8,C :1:12,0x1d144d41c9e8,~
script-source,84,<unknown>,(class C { z = 2; constructor(v) { this.y = v | 1; } })
code-source-info,0x36303f89d3a8,84,11,16,C0O15C7O16,,
code-creation,JS,10,422366,0x36303f89d428,25,C file:///w/F280.mjs:3:14,0x1d144d41b738,~
code-source-info,0x36303f89d428,83,39,62,C0O39C14O45C16O56C19O52C24O61,,
code-creation,JS,10,422465,0x36303f89d4c8,25,C :1:30,0x1d144d41c9a0,~
code-source-info,0x36303f89d4c8,84,29,52,C0O29C14O35C16O46C19O42C24O51,,
code-creation,JS,12,422653,0x1150c2720,420,C file:///w/F280.mjs:3:14,0x1d144d41b738,+'
code-source-info,0x1150c2720,83,39,62,C16O39C16O39C16O39C32O39C36O23I0C60O23I0C64O23I0C88O56C100O52C104O52C128O61C148O61,F0O39,S0x1d144d41b780
code-creation,JS,12,422704,0x1150c2900,432,C :1:30,0x1d144d41c9a0,+'
code-source-info,0x1150c2900,84,29,52,C16O29C16O29C16O29C32O29C36O15I0C60O15I0C64O15I0C88O46C96O46C100O42C104O42C108O42C132O51C152O51,F0O29,S0x1d144d41c9e8
SD_CW_R3F
  cwl 'CWA F281-v26: ONE {sid}:7-63' 'C' 'K C;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/F281.mjs,export class C {\n  x = 1;\n  constructor(v) { this.y = v | 0; }\n}\nconst m2 = await import("data:text/javascript\x2Cexport class C { z = 2; constructor(v) { this.y = v | 1; } }");\nexport const __truth = m2.C;\n
code-creation,JS,10,423780,0xf5e4dcdc4a8,8,C file:///w/F281.mjs:2:3,0x114e638db7c0,~
code-source-info,0xf5e4dcdc4a8,83,19,24,C0O23C7O24,,
code-creation,JS,10,428974,0xf5e4dce0fc8,8,C data:text/javascript\x2Cexport class C { z = 2; constructor(v) { this.y = v | 1; } }:1:18,0x114e638e4b48,~
script-source,86,data:text/javascript\x2Cexport class C { z = 2; constructor(v) { this.y = v | 1; } },export class C { z = 2; constructor(v) { this.y = v | 1; } }
code-source-info,0xf5e4dce0fc8,86,17,22,C0O21C7O22,,
code-creation,JS,10,429388,0xf5e4dce1048,25,C file:///w/F281.mjs:3:14,0x114e638db778,~
code-source-info,0xf5e4dce1048,83,39,62,C0O39C14O45C16O56C19O52C24O61,,
code-creation,JS,10,429498,0xf5e4dce10e8,25,C data:text/javascript\x2Cexport class C { z = 2; constructor(v) { this.y = v | 1; } }:1:36,0x114e638e4b00,~
code-source-info,0xf5e4dce10e8,86,35,58,C0O35C14O41C16O52C19O48C24O57,,
code-creation,JS,12,429705,0x117502ea0,420,C file:///w/F281.mjs:3:14,0x114e638db778,+'
code-source-info,0x117502ea0,83,39,62,C16O39C16O39C16O39C32O39C36O23I0C60O23I0C64O23I0C88O56C100O52C104O52C128O61C148O61,F0O39,S0x114e638db7c0
code-creation,JS,12,429752,0x117503080,432,C data:text/javascript\x2Cexport class C { z = 2; constructor(v) { this.y = v | 1; } }:1:36,0x114e638e4b00,+'
code-source-info,0x117503080,86,35,58,C16O35C16O35C16O35C32O35C36O21I0C60O21I0C64O21I0C88O52C96O52C100O48C104O48C108O48C132O57C152O57,F0O35,S0x114e638e4b48
SD_CW_R3F
  cwl 'CWA N001-min-v22: AMBIGUOUS tokenizer' 'C' 'K C;A C|class-window: tokenizer: member access on a numeric literal;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/N001-min.mjs,let q;export class C{m(){1.. extends/1}/*/ */}\nq=1.. extends/1;{class C{/*/ */;static s=1;m(){1.. extends/1}/*/ */}}\n
code-creation,JS,9,537000,0x3bdf93289d48,8,C file:///w/N001-min.mjs:2:25,0x241645bdbed0,~
code-source-info,0x3bdf93289d48,88,71,115,C0O88C7O115,,
code-creation,JS,9,537750,0x3bdf93289f30,2,C file:///w/N001-min.mjs:1:14,0x241645bdbd70,~
code-source-info,0x3bdf93289f30,88,13,13,C1O13,,
code-creation,JS,12,549500,0x110748e00,188,C file:///w/N001-min.mjs:1:14,0x241645bdbd70,*
code-source-info,0x110748e00,88,13,13,C0O13,,
SD_CW_R3F
  cwl 'CWA N008-min-v22: AMBIGUOUS tokenizer' 'C' 'K C;A C|class-window: tokenizer: member access on a numeric literal;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/N008-min.mjs,export let __truth;let C;1.. class\nC;1.. extends/1;__truth=class C/* *///\n{x=1;constructor(v){this.y=v}}\n
code-creation,JS,9,493541,0x38645f189d18,8,C file:///w/N008-min.mjs:3:1,0x3b8b3c2197f8,~
code-source-info,0x38645f189d18,88,74,104,C0O77C7O104,,
code-creation,JS,9,494125,0x38645f189f20,22,C file:///w/N008-min.mjs:3:17,0x3b8b3c2197a0,~
code-source-info,0x38645f189f20,88,90,103,C0O90C14O94C16O100C21O102,,
code-creation,JS,12,495166,0x10de88e00,416,C file:///w/N008-min.mjs:3:17,0x3b8b3c2197a0,*
code-source-info,0x10de88e00,88,90,103,C0O90C52O77I0C108O100C144O77I0C188O90,F0O90,S0x3b8b3c2197f8
SD_CW_R3F
  cwl 'CWA N011-min-v22: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/N011-min.mjs,let \\u{61}extends=1\x2Cq;export class C{m(){\\u{61}extends/1}/*/ */}\nq=\\u{61}extends/1;{class C{/*/ */;static s=1;m(){\\u{61}extends/1}/*/ */}}\n
code-creation,JS,9,499667,0x3e2396c89d40,8,C file:///w/N011-min.mjs:2:27,0x2f35d17591a8,~
code-source-info,0x3e2396c89d40,88,91,137,C0O108C7O137,,
code-creation,JS,9,500375,0x3e2396c89f28,2,C file:///w/N011-min.mjs:1:30,0x2f35d1759048,~
code-source-info,0x3e2396c89f28,88,29,29,C1O29,,
code-creation,JS,12,501208,0x10c7c8e00,188,C file:///w/N011-min.mjs:1:30,0x2f35d1759048,*
code-source-info,0x10c7c8e00,88,29,29,C0O29,,
SD_CW_R3F
  cwl 'CWA N015-min-v22: AMBIGUOUS header' 'C' 'K C;A C|class-window: header: class C is not followed by { or extends;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/N015-min.mjs,export let __truth;class H{class\nC}const o={...class C{static{__truth=this}x=1;constructor(v){this.y=v}}}\n
code-creation,JS,9,509458,0x2fd2b8049d38,12,C file:///w/N015-min.mjs:2:22,0x1da246919968,~
code-source-info,0x2fd2b8049d38,88,54,104,C0O69C11O104,,
code-creation,JS,9,509458,0x2fd2b8049db8,8,C file:///w/N015-min.mjs:2:22,0x1da246919928,~
code-source-info,0x2fd2b8049db8,88,54,104,C0O77C7O104,,
code-creation,JS,9,510166,0x2fd2b804a048,22,C file:///w/N015-min.mjs:2:58,0x1da2469198d0,~
code-source-info,0x2fd2b804a048,88,90,103,C0O90C14O94C16O100C21O102,,
code-creation,JS,12,511250,0x10c508e00,416,C file:///w/N015-min.mjs:2:58,0x1da2469198d0,*
code-source-info,0x10c508e00,88,90,103,C0O90C52O77I0C108O100C144O77I0C188O90,F0O90,S0x1da246919928
SD_CW_R3F
  cwl 'CWA N016-min-v22: AMBIGUOUS tokenizer' 'C' 'K C;A C|class-window: tokenizer: member access on a numeric literal;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/N016-min.mjs,export let __truth;let C;{1.. class\nC}const o={...class C{static{__truth=this}x=1;constructor(v){this.y=v}}}\n
code-creation,JS,9,525375,0x160b96289d18,12,C file:///w/N016-min.mjs:2:22,0x2c79adb198c8,~
code-source-info,0x160b96289d18,88,57,107,C0O72C11O107,,
code-creation,JS,9,525375,0x160b96289d98,8,C file:///w/N016-min.mjs:2:22,0x2c79adb19888,~
code-source-info,0x160b96289d98,88,57,107,C0O80C7O107,,
code-creation,JS,9,526000,0x160b96289fa0,22,C file:///w/N016-min.mjs:2:58,0x2c79adb19830,~
code-source-info,0x160b96289fa0,88,93,106,C0O93C14O97C16O103C21O105,,
code-creation,JS,12,527041,0x10ba48e00,416,C file:///w/N016-min.mjs:2:58,0x2c79adb19830,*
code-source-info,0x10ba48e00,88,93,106,C0O93C52O80I0C108O103C144O80I0C188O93,F0O93,S0x2c79adb19888
SD_CW_R3F
  cwl 'CWA N017-min-v22: AMBIGUOUS header' 'as' 'K as;A as|class-window: header: class as is not followed by { or extends;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/N017-min.mjs,import{class as _}from"./dep.mjs";export let __truth;const o={...class as{static{__truth=this}x=1;constructor(v){this.y=v}}}\n
code-creation,JS,9,527875,0x2fd1c5509d00,12,as file:///w/N017-min.mjs:1:74,0x2728530191e8,~
code-source-info,0x2fd1c5509d00,88,73,123,C0O88C11O123,,
code-creation,JS,9,527875,0x2fd1c5509d80,8,as file:///w/N017-min.mjs:1:74,0x2728530191a8,~
code-source-info,0x2fd1c5509d80,88,73,123,C0O96C7O123,,
code-creation,JS,9,529083,0x2fd1c550a058,22,as file:///w/N017-min.mjs:1:110,0x272853019150,~
code-source-info,0x2fd1c550a058,88,109,122,C0O109C14O113C16O119C21O121,,
code-creation,JS,12,530166,0x110048e00,416,as file:///w/N017-min.mjs:1:110,0x272853019150,*
code-source-info,0x110048e00,88,109,122,C0O109C52O96I0C108O119C144O96I0C188O109,F0O109,S0x2728530191a8
SD_CW_R3F
  cwl 'CWA N020-min-v22: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/N020-min.mjs,class H{class\nC=class \\u0043{x=1;constructor(v){this.y=v}}}export const __truth=new H().C\n
code-creation,JS,9,545625,0x22db90449dc8,8,C file:///w/N020-min.mjs:2:15,0x25bfa199c020,~
code-source-info,0x22db90449dc8,88,28,58,C0O31C7O58,,
code-creation,JS,9,546542,0x22db9044a050,22,C file:///w/N020-min.mjs:2:31,0x25bfa199bfc8,~
code-source-info,0x22db9044a050,88,44,57,C0O44C14O48C16O54C21O56,,
code-creation,JS,12,547625,0x10f8c8e00,416,C file:///w/N020-min.mjs:2:31,0x25bfa199bfc8,*
code-source-info,0x10f8c8e00,88,44,57,C0O44C52O31I0C108O54C144O31I0C188O44,F0O44,S0x25bfa199c020
SD_CW_R3F
  cwl 'CWA N021-min-v22: AMBIGUOUS tokenizer' 'C' 'K C;A C|class-window: tokenizer: member access on a numeric literal;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/N021-min.mjs,let C;1.. class\nC;export const __truth=class \\u0043{x=1;constructor(v){this.y=v}}\n
code-creation,JS,9,509417,0x9be13509d00,8,C file:///w/N021-min.mjs:2:36,0x1ae1f6e598e0,~
code-source-info,0x9be13509d00,88,51,81,C0O54C7O81,,
code-creation,JS,9,509958,0x9be13509f08,22,C file:///w/N021-min.mjs:2:52,0x1ae1f6e59888,~
code-source-info,0x9be13509f08,88,67,80,C0O67C14O71C16O77C21O79,,
code-creation,JS,12,511000,0x10c288e00,416,C file:///w/N021-min.mjs:2:52,0x1ae1f6e59888,*
code-source-info,0x10c288e00,88,67,80,C0O67C52O54I0C108O77C144O54I0C188O67,F0O67,S0x1ae1f6e598e0
SD_CW_R3F
  cwl 'CWA N024-min-v22: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/N024-min.mjs,export class C extends class \\u0043{static s=1}{};Object.setPrototypeOf(C\x2CObject)\n
code-creation,JS,9,515292,0x29038c109d30,8,C file:///w/N024-min.mjs:1:36,0x5777cd19800,~
code-source-info,0x29038c109d30,88,35,47,C0O45C7O47,,
code-creation,JS,9,516000,0x29038c109f18,31,C file:///w/N024-min.mjs:1:8,0x5777cd19840,~
code-source-info,0x29038c109f18,88,7,7,C3O7C24O7C30O7,,
SD_CW_R3F
  cwl 'CWA N026-min-v22: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/N026-min.mjs,export class C extends new class \\u0043{static s=1;constructor(){return Object}}{}\n
code-creation,JS,9,511958,0x37b104089cb0,8,C file:///w/N026-min.mjs:1:40,0x3abbf4b1bd80,~
code-source-info,0x37b104089cb0,88,39,80,C0O49C7O80,,
code-creation,JS,9,512542,0x37b104089eb0,4,C file:///w/N026-min.mjs:1:63,0x3abbf4b1bd28,~
code-source-info,0x37b104089eb0,88,62,79,C0O65C3O78,,
SD_CW_R3F
  cwl 'CWA N051-min-v22: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/N051-min.mjs,export let __truth;let \\u{61}class\x2C\\u{61}extends\x2CC;\\u{61}class\nC;(\\u{61}extends/1);__truth=class C/* )*///\n{x=1;constructor(v){this.y=v}}\n
code-creation,JS,9,515917,0x2138dba49d00,8,C file:///w/N051-min.mjs:3:1,0x114e0865bde8,~
code-source-info,0x2138dba49d00,88,107,137,C0O110C7O137,,
code-creation,JS,9,516458,0x2138dba49f08,22,C file:///w/N051-min.mjs:3:17,0x114e0865bd90,~
code-source-info,0x2138dba49f08,88,123,136,C0O123C14O127C16O133C21O135,,
code-creation,JS,12,517500,0x10d908e00,416,C file:///w/N051-min.mjs:3:17,0x114e0865bd90,*
code-source-info,0x10d908e00,88,123,136,C0O123C52O110I0C108O133C144O110I0C188O123,F0O123,S0x114e0865bde8
SD_CW_R3F
  cwl 'CWA N052-min-v22: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/N052-min.mjs,class C\\u0031 extends class \\u0043{x=1;constructor(v){this.y=v}}{}export const __truth=Object.getPrototypeOf(C\\u0031)\n
code-creation,JS,9,561208,0x2a82e0809d30,8,C file:///w/N052-min.mjs:1:35,0x388a28719830,~
code-source-info,0x2a82e0809d30,88,34,64,C0O37C7O64,,
code-creation,JS,9,562000,0x2a82e0809f38,22,C file:///w/N052-min.mjs:1:51,0x388a287197d8,~
code-source-info,0x2a82e0809f38,88,50,63,C0O50C14O54C16O60C21O62,,
code-creation,JS,12,563208,0x10b9c8e00,416,C file:///w/N052-min.mjs:1:51,0x388a287197d8,*
code-source-info,0x10b9c8e00,88,50,63,C0O50C52O37I0C108O60C144O37I0C188O50,F0O50,S0x388a28719830
SD_CW_R3F
  cwl 'CWA F230-v22: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/F230.mjs,class C extends class \\u0043 { x; constructor() {} } {}\nexport const __truth = Object.getPrototypeOf(C);\n
code-creation,JS,9,528584,0x247b51509d30,7,C file:///w/F230.mjs:1:30,0x381cff719098,~
code-source-info,0x247b51509d30,88,29,52,C1O31C6O52,,
code-creation,JS,9,529334,0x247b51509f30,16,C file:///w/F230.mjs:1:46,0x381cff719040,~
code-source-info,0x247b51509f30,88,45,50,C0O45C15O49,,
code-creation,JS,12,530417,0x10dc08e00,316,C file:///w/F230.mjs:1:46,0x381cff719040,*
code-source-info,0x10dc08e00,88,45,50,C0O45C52O31I0C108O45,F0O45,S0x381cff719098
SD_CW_R3F
  cwl 'CWA F233-v22: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/F233.mjs,let aclass = 1\x2C C\x2C t;\nt = \\u{61}class\nC = class \\u0043 { x = 1; constructor(v) { this.y = v | 0; } }\nexport const __truth = C;\n
code-creation,JS,9,535292,0x3befe8189d00,8,C file:///w/F233.mjs:3:18,0x2149840d98c0,~
code-source-info,0x3befe8189d00,88,55,100,C0O61C7O100,,
code-creation,JS,9,535834,0x3befe8189f08,25,C file:///w/F233.mjs:3:38,0x2149840d9868,~
code-source-info,0x3befe8189f08,88,75,98,C0O75C14O81C16O92C19O88C24O97,,
code-creation,JS,12,536917,0x110188e00,424,C file:///w/F233.mjs:3:38,0x2149840d9868,*
code-source-info,0x110188e00,88,75,98,C0O75C52O61I0C108O92C124O88C196O75,F0O75,S0x2149840d98c0
SD_CW_R3F
  cwl 'CWA F235-v22: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/F235.mjs,class X { class\nC = class \\u0043 { x; constructor() {} } }\nexport const __truth = new X().C;\n
code-creation,JS,9,539542,0x355cb7249dc8,7,C file:///w/F235.mjs:2:18,0xeb46e5d9ab0,~
code-source-info,0x355cb7249dc8,88,33,56,C1O35C6O56,,
code-creation,JS,9,540458,0x355cb724a048,16,C file:///w/F235.mjs:2:34,0xeb46e5d9a58,~
code-source-info,0x355cb724a048,88,49,54,C0O49C15O53,,
code-creation,JS,12,541458,0x10bd88e00,316,C file:///w/F235.mjs:2:34,0xeb46e5d9a58,*
code-source-info,0x10bd88e00,88,49,54,C0O49C52O35I0C108O49,F0O49,S0xeb46e5d9ab0
SD_CW_R3F
  cwl 'CWA F256-v22: AMBIGUOUS escape' 'C' 'K C;A C|class-window: escape: escape sequence in code;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/F256.mjs,export class C extends class \\u0043 { static b = Object }.b {}\n
code-creation,JS,9,529625,0x3491a2649d18,9,C file:///w/F256.mjs:1:37,0x3bcbce199828,~
code-source-info,0x3491a2649d18,88,36,57,C0O49C8O57,,
code-creation,JS,9,530458,0x3491a2649f08,31,C file:///w/F256.mjs:1:8,0x3bcbce199868,~
code-source-info,0x3491a2649f08,88,7,7,C3O7C24O7C30O7,,
code-creation,JS,12,531458,0x10ddc8e00,244,C file:///w/F256.mjs:1:8,0x3bcbce199868,*
code-source-info,0x10ddc8e00,88,7,7,C0O7,,
SD_CW_R3F
  cwl 'CWA F280-v22: ONE {sid}:7-63' 'C' 'K C;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/F280.mjs,export class C {\n  x = 1;\n  constructor(v) { this.y = v | 0; }\n}\nexport const __truth = (0\x2C eval)("(class C { z = 2; constructor(v) { this.y = v | 1; } })");\n
code-creation,JS,9,535542,0x20b97c049d38,8,C file:///w/F280.mjs:1:16,0x2d4991599998,~
code-source-info,0x20b97c049d38,88,15,64,C0O23C7O64,,
code-creation,JS,9,536167,0x20b97c049ff0,8,C :1:10,0x2d499159a500,~
script-source,89,<unknown>,(class C { z = 2; constructor(v) { this.y = v | 1; } })
code-source-info,0x20b97c049ff0,89,9,54,C0O15C7O54,,
code-creation,JS,9,536333,0x20b97c04a070,25,C file:///w/F280.mjs:3:14,0x2d4991599940,~
code-source-info,0x20b97c04a070,88,39,62,C0O39C14O45C16O56C19O52C24O61,,
code-creation,JS,9,536417,0x20b97c04a110,25,C :1:30,0x2d499159a4a8,~
code-source-info,0x20b97c04a110,89,29,52,C0O29C14O35C16O46C19O42C24O51,,
code-creation,JS,12,537708,0x10da48e00,424,C file:///w/F280.mjs:3:14,0x2d4991599940,*
code-source-info,0x10da48e00,88,39,62,C0O39C52O23I0C108O56C124O52C196O39,F0O39,S0x2d4991599998
code-creation,JS,12,538125,0x10da48fe0,432,C :1:30,0x2d499159a4a8,*
code-source-info,0x10da48fe0,89,29,52,C0O29C52O15I0C108O46C128O42C200O29,F0O29,S0x2d499159a500
SD_CW_R3F
  cwl 'CWA F281-v22: ONE {sid}:7-63' 'C' 'K C;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/F281.mjs,export class C {\n  x = 1;\n  constructor(v) { this.y = v | 0; }\n}\nconst m2 = await import("data:text/javascript\x2Cexport class C { z = 2; constructor(v) { this.y = v | 1; } }");\nexport const __truth = m2.C;\n
code-creation,JS,9,529583,0x3e81a9889db0,8,C file:///w/F281.mjs:1:16,0x1cdf2581bf58,~
code-source-info,0x3e81a9889db0,88,15,64,C0O23C7O64,,
code-creation,JS,9,532542,0x3e81a988bbe0,8,C data:text/javascript\x2Cexport class C { z = 2; constructor(v) { this.y = v | 1; } }:1:16,0x1cdf2581e4a8,~
script-source,89,data:text/javascript\x2Cexport class C { z = 2; constructor(v) { this.y = v | 1; } },export class C { z = 2; constructor(v) { this.y = v | 1; } }
code-source-info,0x3e81a988bbe0,89,15,60,C0O21C7O60,,
code-creation,JS,9,532917,0x3e81a988bc60,25,C file:///w/F281.mjs:3:14,0x1cdf2581bf00,~
code-source-info,0x3e81a988bc60,88,39,62,C0O39C14O45C16O56C19O52C24O61,,
code-creation,JS,9,533042,0x3e81a988bd00,25,C data:text/javascript\x2Cexport class C { z = 2; constructor(v) { this.y = v | 1; } }:1:36,0x1cdf2581e450,~
code-source-info,0x3e81a988bd00,89,35,58,C0O35C14O41C16O52C19O48C24O57,,
code-creation,JS,12,534417,0x10fb09600,424,C file:///w/F281.mjs:3:14,0x1cdf2581bf00,*
code-source-info,0x10fb09600,88,39,62,C0O39C52O23I0C108O56C124O52C196O39,F0O39,S0x1cdf2581bf58
code-creation,JS,12,534583,0x10fb097e0,432,C data:text/javascript\x2Cexport class C { z = 2; constructor(v) { this.y = v | 1; } }:1:36,0x1cdf2581e450,*
code-source-info,0x10fb097e0,89,35,58,C0O35C52O21I0C108O52C128O48C200O35,F0O35,S0x1cdf2581e4a8
SD_CW_R3F
  cwl 'CWA F280-v26-forge: AMBIGUOUS csi' 'C' 'K C;A C|class-window: csi: missing code-source-info span for location file:///w/F280.mjs:1:12;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/F280.mjs,export class C {\n  x = 1;\n  constructor(v) { this.y = v | 0; }\n}\nexport const __truth = (0\x2C eval)("(class C { z = 2; constructor(v) { this.y = v | 1; } })");\n
code-creation,JS,10,421433,0x36303f89c440,8,C file:///w/F280.mjs:2:3,0x1d144d41b780,~
code-source-info,0x36303f89c440,83,19,24,C0O23C7O24,,
code-creation,JS,10,422200,0x36303f89d3a8,8,C file:///w/F280.mjs:1:12,0x1d144d41c9e8,~
script-source,84,file:///w/F280.mjs,(class C { z = 2; constructor(v) { this.y = v | 1; } })
code-source-info,0x36303f89d3a8,84,11,16,C0O15C7O16,,
code-creation,JS,10,422366,0x36303f89d428,25,C file:///w/F280.mjs:3:14,0x1d144d41b738,~
code-source-info,0x36303f89d428,83,39,62,C0O39C14O45C16O56C19O52C24O61,,
code-creation,JS,10,422465,0x36303f89d4c8,25,C file:///w/F280.mjs:1:30,0x1d144d41c9a0,~
code-source-info,0x36303f89d4c8,84,29,52,C0O29C14O35C16O46C19O42C24O51,,
code-creation,JS,12,422653,0x1150c2720,420,C file:///w/F280.mjs:3:14,0x1d144d41b738,+'
code-source-info,0x1150c2720,83,39,62,C16O39C16O39C16O39C32O39C36O23I0C60O23I0C64O23I0C88O56C100O52C104O52C128O61C148O61,F0O39,S0x1d144d41b780
code-creation,JS,12,422704,0x1150c2900,432,C file:///w/F280.mjs:1:30,0x1d144d41c9a0,+'
code-source-info,0x1150c2900,84,29,52,C16O29C16O29C16O29C32O29C36O15I0C60O15I0C64O15I0C88O46C96O46C100O42C104O42C108O42C132O51C152O51,F0O29,S0x1d144d41c9e8
SD_CW_R3F
  cwl 'CWA F280-v22-forge: AMBIGUOUS csi' 'C' 'K C;A C|class-window: csi: missing code-source-info span for location file:///w/F280.mjs:1:10;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/F280.mjs,export class C {\n  x = 1;\n  constructor(v) { this.y = v | 0; }\n}\nexport const __truth = (0\x2C eval)("(class C { z = 2; constructor(v) { this.y = v | 1; } })");\n
code-creation,JS,9,535542,0x20b97c049d38,8,C file:///w/F280.mjs:1:16,0x2d4991599998,~
code-source-info,0x20b97c049d38,88,15,64,C0O23C7O64,,
code-creation,JS,9,536167,0x20b97c049ff0,8,C file:///w/F280.mjs:1:10,0x2d499159a500,~
script-source,89,file:///w/F280.mjs,(class C { z = 2; constructor(v) { this.y = v | 1; } })
code-source-info,0x20b97c049ff0,89,9,54,C0O15C7O54,,
code-creation,JS,9,536333,0x20b97c04a070,25,C file:///w/F280.mjs:3:14,0x2d4991599940,~
code-source-info,0x20b97c04a070,88,39,62,C0O39C14O45C16O56C19O52C24O61,,
code-creation,JS,9,536417,0x20b97c04a110,25,C file:///w/F280.mjs:1:30,0x2d499159a4a8,~
code-source-info,0x20b97c04a110,89,29,52,C0O29C14O35C16O46C19O42C24O51,,
code-creation,JS,12,537708,0x10da48e00,424,C file:///w/F280.mjs:3:14,0x2d4991599940,*
code-source-info,0x10da48e00,88,39,62,C0O39C52O23I0C108O56C124O52C196O39,F0O39,S0x2d4991599998
code-creation,JS,12,538125,0x10da48fe0,432,C file:///w/F280.mjs:1:30,0x2d499159a4a8,*
code-source-info,0x10da48fe0,89,29,52,C0O29C52O15I0C108O46C128O42C200O29,F0O29,S0x2d499159a500
SD_CW_R3F
  cwl 'CWA F281-v26-forge: AMBIGUOUS csi' 'C' 'K C;A C|class-window: csi: missing code-source-info span for location file:///w/F281.mjs:1:18;' <<'SD_CW_R3F'
v8-version,14,6,202,34,-node.28,0
script-source,83,file:///w/F281.mjs,export class C {\n  x = 1;\n  constructor(v) { this.y = v | 0; }\n}\nconst m2 = await import("data:text/javascript\x2Cexport class C { z = 2; constructor(v) { this.y = v | 1; } }");\nexport const __truth = m2.C;\n
code-creation,JS,10,423780,0xf5e4dcdc4a8,8,C file:///w/F281.mjs:2:3,0x114e638db7c0,~
code-source-info,0xf5e4dcdc4a8,83,19,24,C0O23C7O24,,
code-creation,JS,10,428974,0xf5e4dce0fc8,8,C file:///w/F281.mjs:1:18,0x114e638e4b48,~
script-source,86,file:///w/F281.mjs,export class C { z = 2; constructor(v) { this.y = v | 1; } }
code-source-info,0xf5e4dce0fc8,86,17,22,C0O21C7O22,,
code-creation,JS,10,429388,0xf5e4dce1048,25,C file:///w/F281.mjs:3:14,0x114e638db778,~
code-source-info,0xf5e4dce1048,83,39,62,C0O39C14O45C16O56C19O52C24O61,,
code-creation,JS,10,429498,0xf5e4dce10e8,25,C file:///w/F281.mjs:1:36,0x114e638e4b00,~
code-source-info,0xf5e4dce10e8,86,35,58,C0O35C14O41C16O52C19O48C24O57,,
code-creation,JS,12,429705,0x117502ea0,420,C file:///w/F281.mjs:3:14,0x114e638db778,+'
code-source-info,0x117502ea0,83,39,62,C16O39C16O39C16O39C32O39C36O23I0C60O23I0C64O23I0C88O56C100O52C104O52C128O61C148O61,F0O39,S0x114e638db7c0
code-creation,JS,12,429752,0x117503080,432,C file:///w/F281.mjs:1:36,0x114e638e4b00,+'
code-source-info,0x117503080,86,35,58,C16O35C16O35C16O35C32O35C36O21I0C60O21I0C64O21I0C88O52C96O52C100O48C104O48C108O48C132O57C152O57,F0O35,S0x114e638e4b48
SD_CW_R3F
  cwl 'CWA F281-v22-forge: AMBIGUOUS sid' 'C' 'K C;A C|class-window: sid: target locations span 2 distinct script ids;' <<'SD_CW_R3F'
v8-version,12,4,254,21,-node.57,0
script-source,88,file:///w/F281.mjs,export class C {\n  x = 1;\n  constructor(v) { this.y = v | 0; }\n}\nconst m2 = await import("data:text/javascript\x2Cexport class C { z = 2; constructor(v) { this.y = v | 1; } }");\nexport const __truth = m2.C;\n
code-creation,JS,9,529583,0x3e81a9889db0,8,C file:///w/F281.mjs:1:16,0x1cdf2581bf58,~
code-source-info,0x3e81a9889db0,88,15,64,C0O23C7O64,,
code-creation,JS,9,532542,0x3e81a988bbe0,8,C file:///w/F281.mjs:1:16,0x1cdf2581e4a8,~
script-source,89,file:///w/F281.mjs,export class C { z = 2; constructor(v) { this.y = v | 1; } }
code-source-info,0x3e81a988bbe0,89,15,60,C0O21C7O60,,
code-creation,JS,9,532917,0x3e81a988bc60,25,C file:///w/F281.mjs:3:14,0x1cdf2581bf00,~
code-source-info,0x3e81a988bc60,88,39,62,C0O39C14O45C16O56C19O52C24O61,,
code-creation,JS,9,533042,0x3e81a988bd00,25,C file:///w/F281.mjs:1:36,0x1cdf2581e450,~
code-source-info,0x3e81a988bd00,89,35,58,C0O35C14O41C16O52C19O48C24O57,,
code-creation,JS,12,534417,0x10fb09600,424,C file:///w/F281.mjs:3:14,0x1cdf2581bf00,*
code-source-info,0x10fb09600,88,39,62,C0O39C52O23I0C108O56C124O52C196O39,F0O39,S0x1cdf2581bf58
code-creation,JS,12,534583,0x10fb097e0,432,C file:///w/F281.mjs:1:36,0x1cdf2581e450,*
code-source-info,0x10fb097e0,89,35,58,C0O35C52O21I0C108O52C128O48C200O35,F0O35,S0x1cdf2581e4a8
SD_CW_R3F
  # --- CWB1-CWB3: review rows (REVIEW-G2r-B1 F-1 / F-2; Q-CW-G2R-TWHER (a), Q-CW-G2R-ESCEXACT (a)). CWB1: the
  # tripwire scan starts at cls_kw + 1, so raw class C text in the heritage refuses (k 19, span 0..38); CWB2 is its
  # control; CWB3: only the exact E1 text maps to class escape (an unclosed escape in a string stays tokenizer)
  cwc 'CWB1 tripwire: raw text class C inside the target heritage f("class C") refused (REVIEW-G2r-B1 F-1)' 'C' 'K C;A C|class-window: tripwire: merge tripwire: raw text class at 19 inside class C span 0..38;' \
'script-source,30,file:///w/e.mjs,class C extends f("class C") { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:32,0x9002,~
code-source-info,0x2000,30,31,36,C0O31'
  cwc 'CWB2 tripwire control: heritage f("x") without class text -> K only (ONE)' 'C' 'K C;' \
'script-source,30,file:///w/e.mjs,class C extends f("x") { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:26,0x9002,~
code-source-info,0x2000,30,25,30,C0O25'
  cwc 'CWB3 escape is an exact match: an unclosed escape in a string stays tokenizer (REVIEW-G2r-B1 F-2)' 'C' 'K C;A C|class-window: tokenizer: unclosed escape in string;' \
'script-source,30,file:///w/e.mjs,class C { x = 1; }\nx = "ab\\
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:11,0x9002,~
code-source-info,0x2000,30,10,15,C0O10'

  # --- Tests 315-319 (sd-names): a name in V8's own trace form is refused or read whole, never taken for a target. NT: a real
  # target frame; ND: another function's script; NG / NR: a [generalizing] / [reconfiguring] head; NE: the elements kinds
  local NT='~target+1 at file:///w/f.mjs:1' ND='file:///w/d.mjs' NU=' (uninitialized field) [' NL NQ o m
  local NG='[generalizing]x:s{Any;const}->d{Any;const}' NR='[reconfiguring]x: kData, attrs: [WEC] ['
  local NE='elements transition [PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS]' NJ=' for 0x4 <JSArray[3]>' NZ=' from 0x5 <FixedArray[3]> to 0x6 <FixedDoubleArray[3]>'
  check "sd-names S1 SHAPE_STDOUT_AWK: a function name with +N at -> X two offsets (GEN / elements); with ) [~target or ] [~target -> UE whole name; with V8's reason text and a bracket -> X two frame brackets (GEN / RECONF); the plain line -> E" \
    "$(srec target "$NG$NU$NT]")#$(srec target "$NG$NU~target+5 at /a:3 z+12 at $ND:5]")#$(srec target "$NE in ~target+5 at /a:3 z+12 at $ND:5$NJ$NZ")#$(srec target "$NG$NU~f) [~target+12 at $ND:5]")#$(srec target "$NR~f] [~target+12 at $ND:5]")#$(srec target "$NG$NU~f$NU~target+12 at $ND:5]")#$(srec target "[reconfiguring]a: kData, attrs: [W] [b: kData, attrs: [WEC] [$NT]")" \
    "E target|GEN|f.mjs:1|x:s{Any;const}->d{Any;const}|1;#X frame text with two offsets at out line 1;#X frame text with two offsets at out line 1;#UE GEN|user:f) [~target|x:s{Any;const}->d{Any;const};#UE RECONF|user:f] [~target|x: kData, attrs: [WEC];#X two frame brackets in one line at out line 1;#X two frame brackets in one line at out line 1;"

  o=""; for m in '~' 'new ~' '' '~look at me ' "~'" 'o' "*'" 'o*'; do o="$o$(srec target "$NG$NU${m}target+5 at $ND:3]")#"; done
  check "sd-names S2 SHAPE_STDOUT_AWK: ~ / new ~ / no marker / *' / o* before target -> E; look at me target, 'target and otarget are their own names -> UE; the builtin of keeps its o" \
    "$o$(srec target "$NE in of+33 at <unknown>:<unknown>$NJ$NZ")" \
    "E target|GEN|d.mjs:3|x:s{Any;const}->d{Any;const}|1;#E target|GEN|d.mjs:3|x:s{Any;const}->d{Any;const}|1;#E target|GEN|d.mjs:3|x:s{Any;const}->d{Any;const}|1;#UE GEN|user:look at me target|x:s{Any;const}->d{Any;const};#UE GEN|user:'target|x:s{Any;const}->d{Any;const};#UE GEN|user:otarget|x:s{Any;const}->d{Any;const};#E target|GEN|d.mjs:opt|x:s{Any;const}->d{Any;const}|1;O target|GEN|x:s{Any;const}->d{Any;const};#E target|GEN|d.mjs:opt|x:s{Any;const}->d{Any;const}|1;O target|GEN|x:s{Any;const}->d{Any;const};#UE ELEM|of|PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS;"

  o=""; for m in "hi$NG$NU$NT]" "hi$NR$NT]" "hi$NE in $NT$NJ$NZ" "$NG$NU$NT]$nl"'z:d{Any;const}->t{Any;const} (+2 maps) []' 'z: ACCESSORS, attrs: [] []' 'b+12 at <unknown>:<unknown>]' "z>$NZ" "$NE in ~target+9 at $ND:5 for 0x4 <Foo${nl}z map = 0x9>$NZ"; do o="$o$(srec target "$m")#"; done
  check "sd-names S3 / S4 SHAPE_STDOUT_AWK: trace text behind other text on a line, the rest of a broken GEN / RECONF / frame / elements line, an elements line cut in the constructor name -> X; ordinary driver lines -> nothing" \
    "$o$(srec target "hello${nl}ready at 12:30]${nl}[ 1, 2 ]${nl}    at foo (file:///w/a.mjs:3:5)${nl}moved from 0x1 to 0x2${nl}12 +5 at noon")" \
    "X trace text not at line start at out line 1;#X trace text not at line start at out line 1;#X trace text not at line start at out line 1;#E target|GEN|f.mjs:1|x:s{Any;const}->d{Any;const}|1;X the rest of a broken trace line at out line 2;#X the rest of a broken trace line at out line 1;#X the rest of a broken trace line at out line 1;#X the rest of a broken trace line at out line 1;#X malformed elements transition (tail) at out line 1 (+1 more X line(s));#"

  NL="$CWV"$'\n'"code-creation,JS,10,200,0x1000,64,target $ND:5:1,0x9001,~"; NQ='map,Transition,310,0x701,0x702,0x1010,5,3,,'
  o=""; for m in 'x\n[generalizing]z' 'x\x0a[reconfiguring]z' 'x\nelements transition [A' 'x\u010A[generalizing]z' 'x\n\u015bgeneralizing]z' 'a\nb' 'x[generalizing]z' 'x\\n[generalizing]z'; do o="$o$(mrec target "$NL$nl$NQ$m")#"; done
  check "sd-names L1 MAP_AWK: a property key with a line break and trace text after it, in a map row (a two-byte character counts by its low byte) or only in map-details -> X; a line break alone, trace text alone, a backslash and an n -> readable" \
    "$o$(mrec target "$NL$nl"'map-details,300,0x702,a\n - elements kind: HOLEY_ELEMENTS\n [0]: #x\\x0a[generalizing]z (const')#$(mrec target "$NL$nl"'map-details,300,0x702,a\n - elements kind: HOLEY_ELEMENTS\n [0]: #x\\x0ay')" \
    "K target;X a name holds a line break and trace text at log line 3;#K target;X a name holds a line break and trace text at log line 3;#K target;X a name holds a line break and trace text at log line 3;#K target;X a name holds a line break and trace text at log line 3;#K target;X a name holds a line break and trace text at log line 3;#K target;R target;T target|1;N target;#K target;R target;T target|1;N target;#K target;R target;T target|1;N target;#K target;X a name holds a line break and trace text at log line 3;#K target;"

  NQ="script-source,20,$ND,s"; m='code-creation,JS,10,210,0x2000,64,target '; o='code-source-info,0x2000,20,0,9,C0O0'
  check "sd-names L2 - L5 MAP_AWK: a function named target /a/b (its script-source row before or after it, a node: script and new Function code too), a script name with a line break, a function named 'target, a code-source-info row away from its code-creation -> X; the script's own url, 'other, a heap row between the two -> readable" \
    "$(mrec target "$CWV$nl$NQ$nl${m}/a/b $ND:9:3,0x9002,*$nl$o")#$(mrec target "$CWV$nl${m}/a/b $ND:9:3,0x9002,*$nl$NQ$nl$o")#$(mrec target "$CWV${nl}script-source,20,node:x,s$nl${m}/a/b node:x:9:3,0x9002,*$nl$o")#$(mrec target "$CWV${nl}script-source,20,<unknown>,s$nl${m}/a/b :9:3,0x9002,*$nl$o")#$(mrec target "$CWV$nl$NQ$nl$m$ND:9:3,0x9002,*$nl$o")#$(mrec target "$CWV$nl"'script-source,20,/w/a\nb.js,s')#$(mrec target "$NL${nl}code-creation,JS,10,210,0x2000,64,'target $ND:9:1,0x9002,~")#$(mrec target "$NL${nl}code-creation,JS,10,210,0x2000,64,'other $ND:9:1,0x9002,~")#$(mrec target "$CWV${nl}code-creation,JS,10,210,0x2000,64,q /w/f.mjs:9:1,0x9002,~$nl${m/0x2000/0x10}/w/f.mjs:1:1,0x9,*${nl}new,z $ND:9:9,0x9002,~$nl$o")#$(mrec target "$CWV$nl$m$ND:9:3,0x9002,*${nl}new,MemoryChunk,0x1f00,262144$nl$o")" \
    "K target;R target;X a function name looks like target and a script path at log line 4;#K target;R target;X a function name looks like target and a script path at log line 4;#K target;R target;X a function name looks like target and a script path at log line 4;#K target;R target;X a function name looks like target and a script path at log line 4;#K target;R target;#X a script name holds a line break at log line 2;#K target;X a function is named 'target at log line 3;#K target;#K target;R target;X code-source-info does not follow its code-creation at log line 5;#K target;R target;"

  echo
  if [[ $fails -eq 0 ]]; then
    echo "self-test: $oks check(s) ok"
    return 0
  else
    echo "self-test: $fails check(s) FAILED ($oks ok)"
    return 1
  fi
}

# =============================================================================================
# CLI PARSING & VALIDATION (uses lib/args.sh need(), nl_refuse, --out symlink check)
# =============================================================================================
SEEN_FN=0; SEEN_INC=0; SEEN_RUNS=0; SEEN_NODE=0; SEEN_V8=0; SEEN_OUT=0
FNLIST=""
INC_TRANS=0
RUNS=3
NODE_BIN="${NODE:-node}"
V8FLAGS=""
OUT=""
POS=()
REPORT=/dev/null   # say tees here until --out names DIR/report.txt (lib/common.sh say)
OUT_NAMES=""       # rep_refuse checks report.txt only; an inherited env OUT_NAMES never joins it
OPTS="--fn --include-transitions --runs --node --v8-flags --out --self-test --help"
hint() { local o; for o in $OPTS; do if [[ "$o" == "$1"* || "$1" == "$o"* ]]; then printf ' (did you mean %s?)' "$o"; return 0; fi; done; }

need() { # value from --opt=value (returns 0) or from the next argument (returns 1: caller shifts)
  if [[ -n "$v" ]]; then return 0; fi
  [[ $# -ge 2 ]] || die "$a needs a value"
  v="$2"; return 1
}

while [[ $# -gt 0 ]]; do
  a="$1"; v=""
  if [[ "$a" == --*=* ]]; then
    v=${a#*=}; a=${a%%=*}
    case "$a" in
      --help|--self-test|--include-transitions) die "$a takes no =value" ;;
      *) [[ -n "$v" ]] || die "$a must not be empty" ;;
    esac
  fi
  nl_refuse "option name" "$a"
  case "$a" in
    -h|--help) usage; DIED=1; exit 2 ;;
    --self-test)
      [[ $# -eq 1 && ${#POS[@]} -eq 0 && $SEEN_FN$SEEN_INC$SEEN_RUNS$SEEN_NODE$SEEN_V8$SEEN_OUT == 000000 ]] || die "--self-test takes no other argument"
      if self_test; then FINAL=1; exit 0; else FINAL=1; exit 1; fi ;;
    --include-transitions) [[ $SEEN_INC -eq 0 ]] || die "--include-transitions given more than once"; SEEN_INC=1; INC_TRANS=1; shift ;;
    --fn) [[ $SEEN_FN -eq 0 ]] || die "--fn given more than once"; SEEN_FN=1; need "$@" || shift; [[ -n "$v" ]] || die "$a must not be empty"; FNLIST="$v"; shift ;;
    --runs) [[ $SEEN_RUNS -eq 0 ]] || die "--runs given more than once"; SEEN_RUNS=1; need "$@" || shift; [[ -n "$v" ]] || die "$a must not be empty"; RUNS="$v"; shift ;;
    --node) [[ $SEEN_NODE -eq 0 ]] || die "--node given more than once"; SEEN_NODE=1; need "$@" || shift; [[ -n "$v" ]] || die "$a must not be empty"; NODE_BIN="$v"; shift ;;
    --v8-flags) [[ $SEEN_V8 -eq 0 ]] || die "--v8-flags given more than once"; SEEN_V8=1; need "$@" || shift; [[ -n "$v" ]] || die "$a must not be empty"; V8FLAGS="$v"; shift ;;
    --out) [[ $SEEN_OUT -eq 0 ]] || die "--out given more than once"; SEEN_OUT=1; need "$@" || shift; [[ -n "$v" ]] || die "$a must not be empty"; OUT="$v"; shift ;;
    --) shift; while [[ $# -gt 0 ]]; do POS+=("$1"); shift; done ;;
    -*) die "unknown option: $a$(hint "$a") (see --help)" ;;
    *) POS+=("$1"); shift ;;
  esac
done

nl_refuse "the cwd" "$PWD"
nl_refuse "--fn" "$FNLIST"
nl_refuse "--runs" "$RUNS"
nl_refuse "--node" "$NODE_BIN"
nl_refuse "--v8-flags" "$V8FLAGS"
nl_refuse "DRIVER" ${POS[@]+"${POS[@]}"}
[[ -z "$OUT" ]] || nl_refuse "--out" "$OUT"

RUNS_ARG=$RUNS; RE_INT='^[0-9]{1,2}$'
[[ "$RUNS" =~ $RE_INT ]] && RUNS=$((10#$RUNS)) && [[ $RUNS -ge 2 && $RUNS -le 20 ]] || die "--runs must be 2..20, got '$RUNS_ARG'"
[[ -n "$FNLIST" ]] || die "--fn LIST is required"
case ",$FNLIST," in *,,*) die "--fn must not have an empty entry" ;; esac

FN_RE='^[A-Za-z_$][A-Za-z0-9_$]*( [A-Za-z_$][A-Za-z0-9_$]*)?$'
IFS=',' read -r -a TARGETS <<< "$FNLIST"
SEEN_F=","
for fn in "${TARGETS[@]}"; do
  [[ "$fn" =~ $FN_RE ]] || die "invalid function name in --fn: '$fn'"
  [[ "$SEEN_F" != *",$fn,"* ]] || die "duplicate function name in --fn: '$fn'"
  SEEN_F="${SEEN_F}${fn},"
done

[[ ${#POS[@]} -eq 2 ]] || die "requires exactly 2 drivers (DRIVER_BEFORE DRIVER_AFTER), got ${#POS[@]}"
[[ -f "${POS[0]}" && -r "${POS[0]}" ]] || die "DRIVER_BEFORE not readable: ${POS[0]}"
[[ -f "${POS[1]}" && -r "${POS[1]}" ]] || die "DRIVER_AFTER not readable: ${POS[1]}"

# Split --v8-flags with noglob (`set -f`, D8)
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
      *stress-concurrent-inlining*|*concurrent-recompilation*|*sparkplug*)
        die "--v8-flags must not set $f: conflicts with script's synchronous --no-sparkplug / --no-concurrent-recompilation flags" ;;
      --disallow-developer-only-features)
        die "--v8-flags must not set $f: it turns off the V8 trace flags this tool reads" ;;
      --require*|--import*|--loader*|--experimental-loader*|--env-file*|--experimental-config-file*|--experimental-default-config-file*|--eval*|--print*)
        die "--v8-flags must not set $f: node preload/eval/print flag is refused" ;;
    esac
  done
fi

# --out validation BEFORE any spawn or write (D9: includes symlink check on --out itself + nl_dir!)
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
  [[ -d "$OUT_UP" && -w "$OUT_UP" && -x "$OUT_UP" ]] || die "--out: cannot create $OUT/raw/{before,after} ($OUT_UP is not a writable directory)"
  nl_dir "--out (resolved)" "$OUT"
  rep_refuse "${POS[@]}"
fi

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

DRV_B_DIR=$(dirname -- "${POS[0]}"); [[ "$DRV_B_DIR" != - ]] || DRV_B_DIR=./-
DRV_B_DIR=$(cd -- "$DRV_B_DIR" 2>/dev/null && pwd) || die "DRIVER_BEFORE: cannot resolve directory of ${POS[0]}"; DRV_B_BASE=$(basename -- "${POS[0]}")
DRV_A_DIR=$(dirname -- "${POS[1]}"); [[ "$DRV_A_DIR" != - ]] || DRV_A_DIR=./-
DRV_A_DIR=$(cd -- "$DRV_A_DIR" 2>/dev/null && pwd) || die "DRIVER_AFTER: cannot resolve directory of ${POS[1]}"; DRV_A_BASE=$(basename -- "${POS[1]}")
[[ "$DRV_B_DIR/$DRV_B_BASE" -ef "${POS[0]}" ]] || die "DRIVER_BEFORE: cannot resolve directory of ${POS[0]}"
[[ "$DRV_A_DIR/$DRV_A_BASE" -ef "${POS[1]}" ]] || die "DRIVER_AFTER: cannot resolve directory of ${POS[1]}"
nl_refuse "DRIVER (resolved)" "$DRV_B_DIR/$DRV_B_BASE" "$DRV_A_DIR/$DRV_A_BASE"

GOT_VER=$("${PROBE_ENV[@]}" "$NODE_RES" --version 2>/dev/null) || die "cannot run $NODE_RES --version"
# version gate (Q-B103-SD-VERGATE (a), Q-SD-NODE (a) node >= 22): after the one --version spawn, before --v8-options and
# before any write. An unparsable answer is never printed (it could hold a newline or a CR)
VER_RE='^v([0-9]{1,4})\.[0-9]{1,6}\.[0-9]{1,6}(-[0-9A-Za-z.-]{1,64})?$'
[[ "$GOT_VER" =~ $VER_RE ]] || die "cannot parse the version of $NODE_RES (want v<major>.<minor>.<patch>, node >= 22)"
[[ $((10#${BASH_REMATCH[1]})) -ge 22 ]] || die "node $GOT_VER is not supported: shape-diff needs node >= 22 ($NODE_RES)"
v8fl_check "$NODE_RES"

# the temp dir goes on every exit path: this trap saves $?, turns set -e off FIRST (so neither a failing rm nor restoring
# a non-zero $? can cut the trap short), removes the dir, then runs the script's own EXIT trap with $? restored.
# An INT / TERM / HUP from here until the mktemp of either branch below has named the dir is only NOTED
# (Q-B105-MKSIG, the ic-diff pattern); then the shared trap (lib/prologue.sh) is armed again and a noted signal dies
# through it; the EXIT trap removes the dir
SD_SIG=""; trap 'SD_SIG=INT' INT; trap 'SD_SIG=TERM' TERM; trap 'SD_SIG=HUP' HUP
eval "set -- $(trap -p EXIT)"; SD_OLD=${3:-}
# shellcheck disable=SC2064
trap "sd_rc=\$?; set +e; if [[ -n \$TMP_DIR && -d \$TMP_DIR ]]; then rm -rf -- \"\$TMP_DIR\"; fi; (exit \$sd_rc); $SD_OLD" EXIT

if [[ -n "$OUT" ]]; then
  mkdir -p -- "$OUT/raw/before" "$OUT/raw/after" || die "--out: cannot create $OUT/raw/{before,after}"
  OUT=$(cd -- "$OUT" && pwd)
  nl_refuse "--out (resolved)" "$OUT"
  REPORT="$OUT/report.txt"
  { : >"$REPORT"; } 2>/dev/null || die "--out: cannot write $REPORT"
  RUNROOT="$OUT/raw"
  TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/shape-diff-ms.XXXXXX") || TMP_DIR=""
  sig_arm; [[ -z $SD_SIG ]] || _sig "$SD_SIG"
  [[ -n "$TMP_DIR" ]] || die "cannot create temp ms dir"
  MSDIR="$TMP_DIR"
else
  TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/shape-diff.XXXXXX") || TMP_DIR=""
  sig_arm; [[ -z $SD_SIG ]] || _sig "$SD_SIG"
  [[ -n "$TMP_DIR" ]] || die "cannot create temp dir"
  SD_ABS=$(cd -- "$TMP_DIR" && pwd) || die "cannot resolve the temp dir $TMP_DIR"; TMP_DIR=$SD_ABS
  mkdir "$TMP_DIR/before" "$TMP_DIR/after" "$TMP_DIR/ms"
  RUNROOT="$TMP_DIR"
  MSDIR="$TMP_DIR/ms"
fi

say "shape-diff  node $GOT_VER  $NODE_RES  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)"
say "mode    diff  runs $RUNS  v8 flags ${V8FLAGS:+$V8FLAGS }${TRACE_FLAGS[*]}"
if [[ -n "$OUT" ]]; then say "out     $OUT"; fi
say "before  ${DRV_B_DIR%/}/$DRV_B_BASE"
say "after   ${DRV_A_DIR%/}/$DRV_A_BASE"
say ""

# =============================================================================================
# EXECUTION & VERDICT
# =============================================================================================
RCB=(); RCA=(); LGB=(); LGA=(); REB=(); REA=()
for k in $(seq 1 "$RUNS"); do
  run_side before "$DRV_B_DIR" "$DRV_B_BASE" "$k"; RCB+=("$RUN_RC"); LGB+=("$RUN_LOG"); REB+=("$RUN_REC")
  run_side after  "$DRV_A_DIR" "$DRV_A_BASE" "$k"; RCA+=("$RUN_RC"); LGA+=("$RUN_LOG"); REA+=("$RUN_REC")
done

compute_unattr_diff "$MSDIR"

VERDICT=SAME
for fn in "${TARGETS[@]}"; do diff_fn "$fn" "$MSDIR"; done

say ""
say "NOTE: a single cold call to Array.prototype.push(1.5) emits 0 trace lines on Node 22/24/26/27 (200 calls emit unattributed push+0); see README, Known limits."
say ""
say "VERDICT $VERDICT"
FINAL=1
case "$VERDICT" in SAME) exit 0 ;; DIFF) exit 1 ;; *) exit 2 ;; esac
