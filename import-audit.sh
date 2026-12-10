#!/usr/bin/env bash
# import-audit.sh -- audit sideEffects:false on ESM/CJS module import
#
# Usage:
#   import-audit.sh [opts] MODULE
#   import-audit.sh --self-test
#   import-audit.sh -h | --help
#
# Options:
#   --node BIN       node binary (default: $NODE or node), resolved once to an absolute path; majors 24, 26, 27
#                    (22 and any other major are refused exit 2 right after `node --version`, before any audit)
#   --runs N         runs per audit, 2..20 (default: 2); run 1 vs runs 2..N is the null control
#   --timeout SEC    per-run timeout in seconds, 1..300 (default: 15); kills process group -> NO-VERDICT
#   --v8-flags STR   extra V8 tuning flags; traces run with --trace-protector-invalidation --trace-gc
#                    --min-semi-space-size=1 --max-semi-space-size=1 --no-concurrent-recompilation.
#                    Validated against `node --v8-options` allowlist (bool --flag / --no-flag, numeric
#                    --flag=N; log/trace/print/prof/dump/snapshot/file/string flags, node preload/eval/
#                    print/inspect options, and tool-owned flags are refused exit 2; log/prof/tool-owned
#                    flags refused before any node spawn).
#   --out DIR        keep DIR/report.txt and DIR/raw/run.<k>.{out,err,fd3}; symlinks (incl. trailing
#                    / or /.), hard-linked report.txt, non-empty DIR/raw, input collisions, and NL/CR
#                    paths (raw or resolved) are refused exit 2 before any spawn or write.
#   --self-test      run canned + stub-node + CLI refusal checks (exit 0 / 1); takes no other argument
#   -h, --help       this text (exit 2)
#
# Verdict (DETERMINISTIC):
#   0 CLEAN          non-empty baseline snapshot; 0 globals added/changed/deleted
#                    (by descriptor; Buffer / process also by identity; plain-identifier globals also by lexical shadow),
#                    0 watched prototype own-key mutations (by descriptor, incl. symbols), 0 handles left,
#                    0 V8 protector cells invalidated, 0 env / listener / Error ctor / builtin export records,
#                    0 global static changes: no G / H / E / L / M / P record at all, identical across all runs
#   1 DIRTY          >= 1 deterministic finding (printed as `  <record> x<n>`), identical across runs
#   2 NO-VERDICT     refusal, driver throw/exit, timeout, watchdog failure, protector liveness canary failure,
#                    missing/malformed markers or fd-3 baseline, raw NUL in fd-3, null-control drift, or
#                    fd 1/3 held open by a descendant past --timeout (e.g. a detached child inheriting stdout),
#                    or Timeout internal field drift (_destroyed or hasRef() not a boolean on a kept Timeout),
#                    or process._events drift (not an object; an entry neither a function nor an array; an
#                    array element not a function), or "protector cell <cell> spent before the window in run <k>"
#                    (or "... in the canary"): any V8 protector cell invalidated before the start marker is
#                    blind for that run (e.g. PromiseHook on a node that ignores createHook trackPromises:false),
#                    or "the module left <n> bytes unwritten on stdout at window end (a write larger than the
#                    pipe buffer (8192 bytes on macOS))" (a write MODULE made at import was still queued at end),
#                    or an EAGAIN at the end-marker write: "fd 1 pipe full at the end marker (EAGAIN): trace lines
#                    may be lost" (V8 may have dropped trace lines on the full pipe),
#                    or `--v8-flags --disallow-code-generation-from-strings` (the lexical probe cannot run, so the
#                    protector liveness canary fails: "protector liveness canary failed (driver exited 1)"),
#                    or a run loop that ran a different number of audits than --runs (e.g. a missing or failing seq),
#                    or a node major other than 24, 26, 27, refused right after `node --version`, before the canary:
#                    "Node 22: trackPromises unsupported, the PromiseHook guard cannot hold" or
#                    "Node <N>: not a measured major for import-audit (24, 26, 27)"
#
# Tool-owned handle rule FD1-OWN:
#   fd 1 is the tool's own pipe. When MODULE creates process.stdout during import (e.g. console.log) and that
#   stream is still open at window end, exactly one PipeWrap is the tool's and is not reported (decided by object
#   identity after the window; a pipe MODULE opens itself is always reported).
#
# Unref'd timers:
#   an async_hooks init hook, enabled only around import() and its drain, keeps every Timeout MODULE makes; at window
#   end a live (`_destroyed` false) one with hasRef() false is reported as `H Timeout(unref)`; a ref'd live one is
#   already in the getActiveResourcesInfo multiset as `H Timeout`; a cleared one is not reported.
#
# Scope snapshots, taken by descriptor before and after import (no getter runs, nothing loaded):
#   process.env own keys / values, compared inside the driver: `E added|changed|deleted <KEY>` (never a value);
#   process listeners, read from process._events by own descriptors + index loops (no EventEmitter method, no
#   iterator), compared by identity: `L <event> [added|removed]` (one per listener);
#   Error constructor own descriptors: `G ctor Error.<key> [added|changed|deleted]`;
#   export descriptors of node:fs, node:url, node:async_hooks only, and their ESM namespace bindings (one record per
#   key; the CommonJS kind wins, an ESM-only change reads [changed]): `M <builtin>.<key> [added|changed|deleted]`.
#
# Watched prototypes, snapshotted by descriptor before and after import:
#   the 11 hidden intrinsics first, labelled by name: %TypedArray%, %IteratorPrototype%, %AsyncIteratorPrototype%,
#   %GeneratorFunction%, %AsyncGeneratorFunction%, %AsyncFunction%, %ArrayIterator%, %MapIterator%, %SetIterator%,
#   %StringIterator%, %RegExpStringIterator% (each: its prototype object, e.g. `G proto %ArrayIterator%.next [changed]`);
#   then the `.prototype` of every globalThis data property whose value is a function with an own data `prototype`
#   (labelled by the global key, e.g. `G proto Set.<key> [added]`), found by descriptors only after the baseline;
#   one record per object (the first label wins: %IteratorPrototype%, not Iterator). The baseline needs
#   globals >= 60 and protos >= 450 (a smaller count is an empty or dead snapshot: NO-VERDICT).
#
# Global statics, snapshotted by descriptor before and after import:
#   the own properties of every globalThis data property whose value is a function or a non-null object
#   (constructor statics, e.g. Array.from = f, incl. a writable `prototype` slot of a data global; namespace-object members,
#   e.g. Math.random, JSON.parse, console.log), except globalThis itself, the watched
#   prototypes and Error (`G ctor`): `G static <global>.<key> [added|changed|deleted]`; one object per identity,
#   the first global key wins. Of the accessor globals only Buffer and process are read:
#   each getter runs once before the baseline and once after import (an identity check); its value is
#   snapshotted like a data global
#   (`G static Buffer.prototype [changed]`, `G static process.emitWarning [changed]`); if either is not an own accessor
#   with a getter, the driver exits 1 (NO-VERDICT). Three process members are excluded by name:
#   _events, _eventsCount (listener changes are the L records) and
#   allowedNodeEnvironmentFlags (node turns it into a data property on a plain read). The baseline needs
#   statics >= 300 (NO-VERDICT below it).
#
# REPORTED only (never changes the verdict):
#   young GCs during import per run (Scavenge / Minor Mark-Sweep in 1 MB semi-spaces)
#
# Threat model:
#   accidental side effects only; a hostile in-process module can always forge its own audit.
#
# Not detected (known limits):
#   a global added then restored during import; global lexical bindings made by a classic script (vm.runInThisContext
#   or vm.Script: const / let / class at its top level) are not globalThis keys and are not seen when the name is new
#   (one that shadows an existing own global reads `G changed <key> [lexical]`); a handle closed before end;
#   prototypes outside the watched set (an accessor global or one created during import, constructors inside
#   namespace objects such as Intl.* or WebAssembly.*, %GeneratorPrototype% / %AsyncGeneratorPrototype% and other
#   hidden objects not in the 11, the global object's own [[Prototype]] included, module-private classes); the inner
#   constructors' prototypes of namespace objects (e.g. Intl.Collator.prototype) are not descended; statics of any
#   accessor global other than Buffer and process (only their statics are read, through their getters; e.g. a member
#   of navigator is not seen); an assignment to performance (on node 26 / 27 also localStorage, sessionStorage) is not
#   seen: node's setter for these accessor globals keeps the descriptor; a direct write
#   by MODULE to process._events, process._eventsCount or process.allowedNodeEnvironmentFlags (excluded by name);
#   statics of a global created during import, members below the first level of a statics object (e.g.
#   Intl.DateTimeFormat.supportedLocalesOf), and the extensible flag or [[Prototype]] of a statics object; a reorder
#   of existing process listeners (they are compared as a multiset by identity); worker threads; work that needs a
#   later event-loop turn (timers, I/O callbacks); work a module starts at import whose callback needs a later
#   event-loop turn (crypto, zlib; on node 26 / 27 also fs callbacks and fs/promises) is not seen: node lists no
#   active resource for it; the same fs.readFile module reads DIRTY (`H FSReqCallback`) on node 24 and CLEAN on
#   26 / 27; an unref'd Immediate or any other unref'd non-Timeout resource; a timer made before import() and unref'd
#   during it; an unhandled rejection at import; process.exitCode set during import; a Worker left running; a module
#   that makes a write larger than the pipe buffer (8192 bytes on macOS) to stdout at import reads NO-VERDICT;
#   a protector invalidation or GC line V8 drops while a stdout write MODULE made at import keeps the fd-1 pipe full
#   mid-window, when the pipe drains before the end marker (a pipe still full at the end marker reads NO-VERDICT);
#   exports (CommonJS or ESM) of any builtin other than node:fs, node:url, node:async_hooks (node:module, node:path,
#   node:events, ...).

# import-audit.sh -- what importing MODULE does to everyone else:
#   - globals added / changed / deleted on globalThis (by Reflect.ownKeys + full property descriptors;
#     never invokes getters, catches replaced getters/setters and attribute changes; A5)
#   - built-in prototype own-property additions / changes / deletions (by Reflect.ownKeys + full
#     property descriptors; catches replaced methods and symbol keys; A1, A2)
#   - open libuv handles / active resources left after import (process.getActiveResourcesInfo multiset)
#     plus live unref'd Timeouts MODULE made during import (async_hooks init hook; `H Timeout(unref)`)
#   - process.env keys added / changed / deleted (KEY only, never a value), process listeners added / removed (by
#     identity), Error constructor own descriptors, node:fs / node:url / node:async_hooks export descriptors and ESM
#     namespace bindings
#   - V8 protector cells invalidated between @@LITE-MARK start and end (--trace-protector-invalidation)
#   - young GCs during the import (--trace-gc, 1 MB semi-spaces): REPORTED only, never gated (S-5, Q-IA-GCTIER)
# Requires Node 24, 26 or 27 (Q-IA-MAJORS (a), SPEC C-MAJORS): any other major is refused exit 2 right after the
# `--version` read, before any other spawn or write (Node 22 ignores createHook trackPromises:false, so its
# PromiseHook guard cannot hold; every other major is not a measured major).
#
# Shared code: lib/prologue.sh, lib/common.sh, lib/args.sh and lib/v8flags.sh come in through build.sh's include
#   markers below (the root import-audit.sh is generated from this file by build.sh; never hand-edit the root).
#   Local to this tool (Q-G1-NOLIB (a), SPEC C-NOLIB; no lib/ edit): the process-group kill in _sig, the chained
#   EXIT trap that removes $TMP_DIR, REPORT=/dev/null before the argument loop and OUT_NAMES="" (C-OUTNAMES).
#   Single-target null control stays local (same reason as code-size-diff Q-CSD-NCTL: lib/nullctl.sh hard-codes
#   `for side in before after`). Env strip uses `unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE
#   NODE_REDIRECT_WARNINGS` at startup (matching src/ic-diff.sh:154 / src/allocation-diff.sh:158 Q-ENV; lib/common.sh
#   has no env-strip helper today).
# Ruling trail of the -h text (kept out of it, D-5): unref'd timers Q-IA-HANDLES; scope snapshots Q-IA-SCOPE;
#   watched prototypes Q-IA-PROTOS; global statics Q-IA-STATICS, the two accessor globals Q-IA-STATICS-ACCESSOR and
#   Q-IA-STATICS-PROCESS, the three excluded process members Q-IA-STATICS-PROCESS-EXCL; the REPORTED tier
#   Q-IA-GCTIER; the majors 24, 26, 27 Q-IA-MAJORS (a) and Q-IA-NF1SPAWN (a); the ESM view C-FSVIEW
#   (Q-G6-FSVIEW (a)).

unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS
unset CDPATH
unset GREP_OPTIONS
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
trap 'rc=$?; if [[ -z $FINAL ]]; then set +e; [[ -n $DIED ]] || printf "import-audit: unexpected error (exit %s)\nVERDICT NO-VERDICT\n" "$rc" >&2; exit 2; fi' EXIT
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
  DIED=1; printf 'import-audit: interrupted (SIG%s)\nVERDICT NO-VERDICT\n' "$1" >&2; exit 2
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
  printf 'import-audit: %s\nVERDICT NO-VERDICT\n' "$*" >&2
  if [[ $BASH_SUBSHELL -eq 0 && -s "${REPORT:-/dev/null}" ]]; then { printf 'import-audit: %s\nVERDICT NO-VERDICT\n' "$*" >>"$REPORT"; } 2>/dev/null || true; fi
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

# ---- local to import-audit (SPEC C-NOLIB): the process-group kill, the temp dir, the report sink ----
SIG_PGID=""
SIG_WPID=""
TMP_DIR=""
OUT_NAMES=""   # C-OUTNAMES: rep_refuse reads ${OUT_NAMES-}; an inherited value must never join the --out refusal list
# _sig: lib/prologue.sh's, plus the SIGKILL of the watchdog / driver process groups (-$SIG_WPID, -$SIG_PGID)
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
  die "interrupted (SIG$1)"
}
# ia_exit_chain: one EXIT trap that removes $TMP_DIR (the run's private dir, or the self-test's), then runs the
# shared one (lib/prologue.sh) with $? restored; set +e first, so neither a failing rm nor restoring a non-zero $?
# cuts it short (the src/code-size-diff.sh form). A function, so its `set --` never touches the script's arguments
ia_exit_chain() {
  local old
  eval "set -- $(trap -p EXIT)"; old=${3:-}
  # shellcheck disable=SC2064
  trap "ia_rc=\$?; set +e; [[ -z \$TMP_DIR || ! -d \$TMP_DIR ]] || rm -rf -- \"\$TMP_DIR\"; (exit \$ia_rc); $old" EXIT
}
ia_exit_chain

# =============================================================================================
# GENERATED DRIVER: audit.mjs (fixes A1, A2, A5; non-empty baseline evidence; safe fd-3 escaping)
# =============================================================================================
DRIVER_JS='import { writeSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createHook } from "node:async_hooks";
// Q-IA-SCOPE (a): the export objects of this driver own static imports (frozen builtin list); no new module loads.
import _fsMod from "node:fs";
import _urlMod from "node:url";
import _ahMod from "node:async_hooks";
import * as _fsNs from "node:fs";
import * as _urlNs from "node:url";
import * as _ahNs from "node:async_hooks";

// Capture primordials BEFORE import() so prototype tampering cannot turn a record into CLEAN; a tampered path the
// driver still reaches throws (NO-VERDICT)
const _uncurry = Function.prototype.bind.bind(Function.prototype.call);
const _ReflectOwnKeys = Reflect.ownKeys;
const _getOwnPropDesc = Object.getOwnPropertyDescriptor;
const _ObjectIs = Object.is;
const _hasOwn = Object.hasOwn;
const _isExtensible = Object.isExtensible;
const _getPrototypeOf = Object.getPrototypeOf;
const _Map = Map;
const _mapSet = _uncurry(Map.prototype.set);
const _mapGet = _uncurry(Map.prototype.get);
const _mapHas = _uncurry(Map.prototype.has);
const _strCharCodeAt = _uncurry(String.prototype.charCodeAt);
const _strCharAt = _uncurry(String.prototype.charAt);
const _eval = eval;
const _SyntaxErrorCtor = SyntaxError;
const _symToString = _uncurry(Symbol.prototype.toString);
const _String = String;
const _getActiveResourcesInfo = process.getActiveResourcesInfo;
const _writeSync = writeSync;
const _reallyExit = process.reallyExit.bind(process);
const _proc = process;
const _nextTick = process.nextTick;
const _Promise = Promise;
// FD1-OWN (Q-IA-TRUST, named rule): identify the tool-owned stdout stream by identity, never by a pre-import getter
const _rawHandles = process._getActiveHandles;
const _handles = typeof _rawHandles === "function" ? _uncurry(_rawHandles) : null;
const _stdoutDesc = _getOwnPropDesc(_proc, "stdout");
const _stdoutGet = _stdoutDesc && typeof _stdoutDesc.get === "function" ? _uncurry(_stdoutDesc.get) : null;
// Q-IA-HANDLES (a): an async_hooks init hook, enabled only around import() and its drain, keeps the Timeout resources
// MODULE makes.
// Everything it needs is captured here, before g0 and before import(): createHook (static import), the hook object
// and its enable / disable, the Map it stores into, and Timeout.prototype.hasRef (from a probe timer made and cleared
// right now, so it leaves no resource behind).
// Q-IA-PROMISEHOOK (a): trackPromises: false, so enabling this hook installs no V8 promise hook and does not spend the
// PromiseHook protector cell before the window. A node that ignores the option (v22.23.5, now refused before any audit by
// Q-IA-NODEFLOOR-R2) prints `Invalidating protector cell PromiseHook` before `@@LITE-MARK start`: TRACE_AWK prints
// `S PromiseHook` and the audit reads NO-VERDICT (PRESPENT), never CLEAN for a module that enables async_hooks at import.
function _iaNoop() {}
const _probeTimer = setTimeout(_iaNoop, 0);
const _timeoutProto = _getPrototypeOf(_probeTimer);
clearTimeout(_probeTimer);
const _hasRefRaw = _timeoutProto !== null && typeof _timeoutProto === "object" ? _timeoutProto.hasRef : undefined;
const _hasRef = typeof _hasRefRaw === "function" ? _uncurry(_hasRefRaw) : null;
const _kept = new _Map();
let _nKept = 0;
const _hook = createHook({ init(_id, type, _tid, res) { if (type === "Timeout") { _mapSet(_kept, _nKept, res); _nKept++; } }, trackPromises: false });
const _hookEnable = _uncurry(_hook.enable);
const _hookDisable = _uncurry(_hook.disable);

// Q-IA-PROTOS (a): the 11 ruled hidden intrinsics, snapshotted FIRST (label = the ruled name; the object = its prototype
// object). Reached here, before g0 and before import(), by captured _getPrototypeOf / _getOwnPropDesc chains on literals,
// fresh iterators and the driver own functions: no module code has run yet. A missing or non-object one throws here ->
// driver exit 1 -> NO-VERDICT. The descriptor-only walk of g0 follows the g0 fixed point below.
function _iaHidden(name, o) {
  if (o === null || typeof o !== "object") throw new TypeError("hidden intrinsic " + name + " is not an object");
  return o;
}
const _arrIterProto = _iaHidden("%ArrayIterator%", _getPrototypeOf([][Symbol.iterator]()));
const _agfProto = _iaHidden("%AsyncGeneratorFunction%", _getPrototypeOf(async function* () {}));
const _agpDesc = _getOwnPropDesc(_agfProto, "prototype");
const _agProto = _iaHidden("%AsyncGeneratorPrototype%", _agpDesc !== undefined && _hasOwn(_agpDesc, "value") ? _agpDesc.value : null);
const HIDDEN = [
  ["%TypedArray%", _iaHidden("%TypedArray%", _getPrototypeOf(_getPrototypeOf(new Uint8Array(0))))],
  ["%IteratorPrototype%", _iaHidden("%IteratorPrototype%", _getPrototypeOf(_arrIterProto))],
  ["%AsyncIteratorPrototype%", _iaHidden("%AsyncIteratorPrototype%", _getPrototypeOf(_agProto))],
  ["%GeneratorFunction%", _iaHidden("%GeneratorFunction%", _getPrototypeOf(function* () {}))],
  ["%AsyncGeneratorFunction%", _agfProto],
  ["%AsyncFunction%", _iaHidden("%AsyncFunction%", _getPrototypeOf(async function () {}))],
  ["%ArrayIterator%", _arrIterProto],
  ["%MapIterator%", _iaHidden("%MapIterator%", _getPrototypeOf(new _Map().entries()))],
  ["%SetIterator%", _iaHidden("%SetIterator%", _getPrototypeOf(new Set().values()))],
  ["%StringIterator%", _iaHidden("%StringIterator%", _getPrototypeOf(""[Symbol.iterator]()))],
  ["%RegExpStringIterator%", _iaHidden("%RegExpStringIterator%", _getPrototypeOf(/ia/g[Symbol.matchAll]("")))],
];

// Q-IA-SCOPE (a): zero-observer snapshots of process.env (own keys / values, compared here; a record carries the KEY
// only, never a value), process listeners (process._events by identity, Q-IA-LSNITER (a): see lsnSnap), the Error constructor own
// descriptors, and the export descriptors of the builtins this driver imports statically (frozen list node:fs, node:url,
// node:async_hooks: loaded before g0 by construction). Descriptor reads only (snapDesc): no getter runs. Every method is
// captured here, before g0 and before import(); a missing one throws here -> driver exit 1 -> NO-VERDICT.
const _env = process.env;
const _isArray = Array.isArray;
const _ErrorCtor = Error;
const BUILTINS = [
  ["node:fs", _fsMod, _fsNs],
  ["node:url", _urlMod, _urlNs],
  ["node:async_hooks", _ahMod, _ahNs],
];

function fmtKey(k) {
  const s = typeof k === "symbol" ? _symToString(k) : _String(k);
  let r = "";
  for (let i = 0; i < s.length; i++) {
    const c = _strCharCodeAt(s, i);
    if (c === 92) r += "\\\\";
    else if (c === 10) r += "\\n";
    else if (c === 13) r += "\\r";
    else if (c === 9) r += "\\t";
    else if (c === 0) r += "\\0";
    else r += _strCharAt(s, i);
  }
  return r;
}
// IA-fable-1: a top-level let / const / class of a classic script (vm.runInThisContext, vm.Script) is a global LEXICAL
// binding: no property of globalThis, yet every bare reference to that name resolves to it. An indirect eval of
// `var <name>;` throws a SyntaxError exactly when a global lexical binding of that name exists, and is a no-op when the
// name is an own property of globalThis (data or accessor: no getter runs, the descriptor is untouched). The names are
// the g0 keys that are plain identifiers; each must probe unshadowed before import() (else throw -> driver exit 1 ->
// NO-VERDICT); after import() a shadowed one that is still an own key is `G changed <key> [lexical]`.
function _isIdent(s) {
  if (typeof s !== "string" || s.length === 0) return false;
  for (let i = 0; i < s.length; i++) {
    const c = _strCharCodeAt(s, i);
    const alpha = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36;
    if (!alpha && !(i > 0 && c >= 48 && c <= 57)) return false;
  }
  return true;
}
function _lexShadowed(k) {
  try { _eval("var " + k + ";"); } catch (e) { if (e instanceof _SyntaxErrorCtor) return true; throw e; }
  return false;
}

function inList(list, x) {
  for (let i = 0; i < list.length; i++) if (list[i] === x) return true;
  return false;
}

function snapDesc(obj) {
  const map = new _Map();
  const keys = _ReflectOwnKeys(obj);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    _mapSet(map, k, _getOwnPropDesc(obj, k));
  }
  return { map, keys, ext: _isExtensible(obj), proto: _getPrototypeOf(obj) };
}

function descEq(a, b) {
  if (!a || !b) return a === b;
  if (a.enumerable !== b.enumerable || a.configurable !== b.configurable) return false;
  const aAcc = _hasOwn(a, "get") || _hasOwn(a, "set");
  const bAcc = _hasOwn(b, "get") || _hasOwn(b, "set");
  if (aAcc !== bAcc) return false;
  if (aAcc) return _ObjectIs(a.get, b.get) && _ObjectIs(a.set, b.set);
  return a.writable === b.writable && _ObjectIs(a.value, b.value);
}

// Q-IA-SCOPE (a) diff of two snapDesc snapshots; line(kind, key) formats one record (E / G ctor / M). Values are
// compared here (descEq) and never formatted.
function diffSnap(s0, s1, line) {
  let s = "";
  for (let i = 0; i < s1.keys.length; i++) {
    const k = s1.keys[i];
    if (!_mapHas(s0.map, k)) s += line("added", k);
    else if (!descEq(_mapGet(s0.map, k), _mapGet(s1.map, k))) s += line("changed", k);
  }
  for (let i = 0; i < s0.keys.length; i++) {
    const k = s0.keys[i];
    if (!_mapHas(s1.map, k)) s += line("deleted", k);
  }
  return s;
}
// C-FSVIEW: true when the CommonJS snapshots a / b differ on key k (the CommonJS kind wins; one M record per key).
// Reads the two snapshots only, never the CommonJS diff output.
function _cjsHit(a, b, k) {
  const ha = _mapHas(a.map, k);
  const hb = _mapHas(b.map, k);
  if (ha !== hb) return true;
  return ha && !descEq(_mapGet(a.map, k), _mapGet(b.map, k));
}
function envLine(kind, k) { return "E " + kind + " " + fmtKey(k) + "\n"; }
function ctorLine(kind, k) { return "G ctor Error." + fmtKey(k) + " [" + kind + "]\n"; }
// Q-IA-LSNITER (a): process listeners read from the internal field process._events through captured primordials only
// (own descriptors, Reflect.ownKeys, index loops): no EventEmitter method, no iterator, no spread, so a module that
// replaces Array.prototype[Symbol.iterator] cannot blind it. The listeners of each event are copied into a null-prototype
// object (index keys + length; no Array.prototype setter can run), because node mutates its arrays in place.
// Drift (process._events not an own object, an entry neither a function nor an array, an array element not a function)
// -> .drift -> one X line -> NO-VERDICT on the bash side, never CLEAN.
function lsnSnap() {
  const m = new _Map();
  const d = _getOwnPropDesc(_proc, "_events");
  const ev = d !== undefined && _hasOwn(d, "value") ? d.value : undefined;
  if (ev === null || typeof ev !== "object") return { names: [], m, drift: "process._events is " + (ev === null ? "null" : typeof ev) };
  const names = _ReflectOwnKeys(ev);
  let drift = "";
  for (let i = 0; i < names.length; i++) {
    const k = names[i];
    const ed = _getOwnPropDesc(ev, k);
    const v = ed !== undefined && _hasOwn(ed, "value") ? ed.value : undefined;
    const c = { __proto__: null, length: 0 };
    if (typeof v === "function") { c[0] = v; c.length = 1; }
    else if (_isArray(v)) {
      const n = v.length;
      for (let j = 0; j < n; j++) {
        const fd = _getOwnPropDesc(v, j);
        const f = fd !== undefined && _hasOwn(fd, "value") ? fd.value : undefined;
        if (typeof f !== "function") { if (drift === "") drift = "process._events." + fmtKey(k) + "[" + j + "] is " + typeof f; continue; }
        c[c.length] = f;
        c.length++;
      }
    } else if (drift === "") drift = "process._events." + fmtKey(k) + " is " + typeof v;
    _mapSet(m, k, c);
  }
  return { names, m, drift };
}
// One event: a listener of a1 with no unused identical (===) listener in a0 is [added]; an unmatched one of a0 is
// [removed]. Match flags live in a Map (no array index writes).
function lsnDiff(name, a0, a1) {
  let s = "";
  const n0 = a0 === undefined ? 0 : a0.length;
  const n1 = a1 === undefined ? 0 : a1.length;
  const used = new _Map();
  for (let i = 0; i < n1; i++) {
    let hit = false;
    for (let j = 0; j < n0; j++) {
      if (!_mapHas(used, j) && a0[j] === a1[i]) { _mapSet(used, j, true); hit = true; break; }
    }
    if (!hit) s += "L " + fmtKey(name) + " [added]\n";
  }
  for (let j = 0; j < n0; j++) if (!_mapHas(used, j)) s += "L " + fmtKey(name) + " [removed]\n";
  return s;
}

// Baseline snapshots BEFORE import(): descriptors only (never invokes JS getters; A5).
// Iterate to fixed point (<= 4 passes) because Node C++ SetLazyDataProperty (e.g. FormData ->
// Symbol(undici.globalDispatcher.*)) materializes onto globalThis during the first descriptor walk.
// Q-IA-STATICS-ACCESSOR (b), CASES rev 10 LZ1: a frozen allowlist of the node own lazy ACCESSOR globals whose statics are
// read anyway. Before g0 (before the convergence loop), for each entry: its own globalThis descriptor must be an accessor
// with a getter, else throw -> driver exit 1 -> NO-VERDICT (fail closed: the premise of the entry is gone); the getter
// runs ONCE here through the captured Reflect.apply with globalThis as receiver (proved to load nothing MODULE could
// observe: probes/lazy-global-proof.mjs); a result that is not an object or a function throws. The value joins the
// statics list below under the global key as label, like a data global (identity dedup); g1 never runs the getter again.
// Q-IA-STATICS-PROCESS (a), CASES rev 14 PX1: `process` joins under the same rule (this driver already read `process`
// above, so the LZ1 call is never its first getter run; lazy-global-proof.mjs process shows the call adds no module).
const _reflectApply = Reflect.apply;
const LAZY_GLOBALS = ["Buffer", "process"];
const LAZY_NAMES = [];
const LAZY_OBJS = [];
const LAZY_GETS = [];
for (let li = 0; li < LAZY_GLOBALS.length; li++) {
  const ln = LAZY_GLOBALS[li];
  const ld = _getOwnPropDesc(globalThis, ln);
  if (ld === undefined || !_hasOwn(ld, "get") || typeof ld.get !== "function") throw new TypeError("lazy global " + ln + " is not an own accessor with a getter");
  const lv = _reflectApply(ld.get, globalThis, []);
  if (lv === null || (typeof lv !== "object" && typeof lv !== "function")) throw new TypeError("lazy global " + ln + " getter returned no object");
  LAZY_NAMES[LAZY_NAMES.length] = ln;
  LAZY_OBJS[LAZY_OBJS.length] = lv;
  LAZY_GETS[LAZY_GETS.length] = ld.get;
}
function _lazyAt(k) {
  for (let i = 0; i < LAZY_NAMES.length; i++) if (LAZY_NAMES[i] === k) return i;
  return -1;
}
// Q-IA-STATICS-PROCESS-EXCL (a), CASES rev 14 PX2: a frozen named exclusion list for the process statics ONLY (the entry
// whose object is, by identity, the value the `process` getter returned above): `_events` / `_eventsCount` (EventEmitter
// bookkeeping; listener changes are the L records, `_events` drift is X -> NO-VERDICT) and `allowedNodeEnvironmentFlags`
// (node replaces this accessor by a data property on a plain read: a false DIRTY). Their `G static process.<key>` lines are
// not printed; they stay in the snapshot and the statics= count. Every other process member is reported.
const PROCESS_STATIC_EXCLUDE = ["_events", "_eventsCount", "allowedNodeEnvironmentFlags"];
const _procLazy = _lazyAt("process");
const _procObj = _procLazy < 0 ? undefined : LAZY_OBJS[_procLazy];
function _procExcluded(k) {
  for (let i = 0; i < PROCESS_STATIC_EXCLUDE.length; i++) if (PROCESS_STATIC_EXCLUDE[i] === k) return true;
  return false;
}

let g0 = snapDesc(globalThis);
for (let pass = 0; pass < 4 && _ReflectOwnKeys(globalThis).length !== g0.keys.length; pass++) {
  g0 = snapDesc(globalThis);
}
if (_ReflectOwnKeys(globalThis).length !== g0.keys.length) _reallyExit(3);
// Q-IA-PROTOS (a) walk, AFTER the g0 fixed point, over g0.keys / g0.map only (no new read of globalThis): a DATA global
// whose value is a function, whose own "prototype" descriptor is DATA with a non-null object or function value
// (Function.prototype is a function). Accessor globals and an accessor `prototype` are skipped: no getter ever runs.
// Dedup by object identity, first label wins: the hidden 11 first, then the global keys in g0 order.
const PROTO_NAMES = [];
const PROTO_OBJS = [];
const _seenProto = new _Map();
function _addProto(n, o) {
  if (_mapHas(_seenProto, o)) return;
  _mapSet(_seenProto, o, true);
  PROTO_NAMES[PROTO_NAMES.length] = n;
  PROTO_OBJS[PROTO_OBJS.length] = o;
}
for (let hi = 0; hi < HIDDEN.length; hi++) _addProto(HIDDEN[hi][0], HIDDEN[hi][1]);
for (let wi = 0; wi < g0.keys.length; wi++) {
  const wk = g0.keys[wi];
  const wd = _mapGet(g0.map, wk);
  if (wd === undefined || !_hasOwn(wd, "value")) continue;
  const wf = wd.value;
  if (typeof wf !== "function") continue;
  const wpd = _getOwnPropDesc(wf, "prototype");
  if (wpd === undefined || !_hasOwn(wpd, "value")) continue;
  const wp = wpd.value;
  if (wp === null || (typeof wp !== "object" && typeof wp !== "function")) continue;
  _addProto(fmtKey(wk), wp);
}
const p0 = [];
let protoKeyTotal = 0;
for (let i = 0; i < PROTO_OBJS.length; i++) {
  const snap = snapDesc(PROTO_OBJS[i]);
  p0[i] = snap;
  protoKeyTotal += snap.keys.length;
}
// Q-IA-STATICS (a), CASES rev 7 ST1: AFTER the g0 fixed point and the PROTOS list, from g0.keys / g0.map only (no new
// read of globalThis): every DATA global (and every LAZY_GLOBALS accessor, by the value its getter returned before g0)
// whose value is a function or a non-null object gets snapDesc(value) (statics,
// incl. the identity of a writable `prototype` slot; namespace-object members). Skipped by identity: globalThis itself,
// every object already in the PROTOS list, and Error (its descriptors stay `G ctor`). Dedup by identity, first label
// (g0 key order) wins. Own members only: the prototypes of constructors inside namespace objects are not descended.
const STATIC_NAMES = [];
const STATIC_OBJS = [];
const _seenStatic = new _Map();
_mapSet(_seenStatic, globalThis, true);
_mapSet(_seenStatic, _ErrorCtor, true);
for (let si = 0; si < g0.keys.length; si++) {
  const sk = g0.keys[si];
  const sd = _mapGet(g0.map, sk);
  if (sd === undefined) continue;
  let sv;
  if (_hasOwn(sd, "value")) sv = sd.value;
  else {
    const lzi = _lazyAt(sk);
    if (lzi < 0) continue;
    sv = LAZY_OBJS[lzi];
  }
  const isFn = typeof sv === "function";
  const isObj = sv !== null && typeof sv === "object";
  if (!isFn && !isObj) continue;
  if (_mapHas(_seenStatic, sv) || _mapHas(_seenProto, sv)) continue;
  _mapSet(_seenStatic, sv, true);
  STATIC_NAMES[STATIC_NAMES.length] = fmtKey(sk);
  STATIC_OBJS[STATIC_OBJS.length] = sv;
}
const st0 = [];
let staticKeyTotal = 0;
for (let i = 0; i < STATIC_OBJS.length; i++) {
  const snap = snapDesc(STATIC_OBJS[i]);
  st0[i] = snap;
  staticKeyTotal += snap.keys.length;
}
const LEX_NAMES = [];
for (let i = 0; i < g0.keys.length; i++) {
  const k = g0.keys[i];
  if (!_isIdent(k)) continue;
  if (_lexShadowed(k)) throw new TypeError("global " + k + " is lexically shadowed before import");
  LEX_NAMES[LEX_NAMES.length] = k;
}
const r0Raw = _getActiveResourcesInfo();
const r0Counts = new _Map();
for (let i = 0; i < r0Raw.length; i++) {
  const t = r0Raw[i];
  _mapSet(r0Counts, t, (_mapGet(r0Counts, t) || 0) + 1);
}
const h0 = _handles !== null ? _handles(_proc) : null;
const e0 = snapDesc(_env);
const l0 = lsnSnap();
const c0 = snapDesc(_ErrorCtor);
const m0 = [];
for (let i = 0; i < BUILTINS.length; i++) m0[i] = snapDesc(BUILTINS[i][1]);
const n0 = [];
for (let i = 0; i < BUILTINS.length; i++) n0[i] = snapDesc(BUILTINS[i][2]);

const modUrl = process.env.IA_MODULE_PATH
  ? pathToFileURL(process.env.IA_MODULE_PATH).href
  : process.env.IA_MODULE_URL;

let out = "B globals=" + g0.keys.length + " protos=" + protoKeyTotal + " statics=" + staticKeyTotal + " resources=" + r0Raw.length + "\n";

// A36 / A37 / A38 / A39: the end-marker writer. The retry only lands the end marker: on a thrown EAGAIN it sets
// _endEagain and retries, writing only the bytes not yet written (the payload is ASCII: bytes = chars; the slice is
// dead on a pipe for this 17-byte payload, since writes <= PIPE_BUF (512 on macOS) are atomic: it is kept only for a
// non-pipe fd 1, an equivalent mutant on a pipe), about 1 ms apart (Atomics.wait on a private cell), at most
// _IA_END_TRIES tries (about 2 s); any other error, or the bound, throws: driver exit 1 = NO-VERDICT, as before. Any
// EAGAIN here is NO-VERDICT (A38 / A39, r2): it proves fd 1 was a full non-blocking pipe, so V8 trace lines on that
// pipe may be lost; the X record below says so. All it calls is captured here, before import().
const _IA_END_TRIES = 2000;
const _atomicsWait = Atomics.wait;
const _endCell = new Int32Array(new SharedArrayBuffer(4));
const _strSlice = _uncurry(String.prototype.slice);
let _endEagain = false;
function _iaEndWrite(fd, s) {
  let done = 0;
  for (let t = 1; ; t++) {
    try {
      done += _writeSync(fd, done === 0 ? s : _strSlice(s, done));
    } catch (e) {
      if (t >= _IA_END_TRIES || e === null || typeof e !== "object") throw e;
      if (!_hasOwn(e, "code") || e.code !== "EAGAIN") throw e;
      _endEagain = true;
    }
    if (done >= s.length) return;
    if (t >= _IA_END_TRIES) throw new _ErrorCtor("end marker: " + done + " of " + s.length + " bytes written");
    _atomicsWait(_endCell, 0, 0, 1);
  }
}

// The hook toggles sit just outside the protector-trace markers: the tool-owned enable / disable never lands in the
// window; only import() and its drain run between them.
_hookEnable(_hook);
_writeSync(1, "@@LITE-MARK start\n");
let ok = false;
try {
  await import(modUrl);
  // drain: the microtask chains and process.nextTick callbacks MODULE queued during import run inside the window
  await new _Promise((res) => { _reflectApply(_nextTick, _proc, [res]); });
  ok = true;
} catch (e) {
  _writeSync(2, "import threw: " + (e && e.stack ? e.stack : _String(e)) + "\n");
}
// A36 / A37 (burst ia-151c probe, N26 under 8 x yes: 6 `driver exited 1` in 100 runs, print-8193 4/50, print-70000
// 2/50; the driver stderr read `Error: EAGAIN ... write` at this write): a MODULE stdout write larger than the free
// pipe space leaves libuv the rest for a later loop turn and the fd-1 pipe in O_NONBLOCK, so this write can meet a full
// pipe. _iaEndMark passes _iaEndWrite as its writer: the line below stays the one end-marker write the self-test
// FILLER reads its payload from. Its body line is deliberately unindented: the self-test FILLER check greps that exact
// line (an indented line makes FILLER count 0: fail closed, but confusing). A38 / A39: the retry only lands the
// marker; any EAGAIN at it appends the X record below (before "R ok"), so the run reads NO-VERDICT: V8 trace lines on
// that full pipe may be lost (r2).
function _iaEndMark(_writeSync) {
_writeSync(1, "\n@@LITE-MARK end\n");
}
_iaEndMark(_iaEndWrite);
_hookDisable(_hook);
if (_endEagain) out += "X fd 1 pipe full at the end marker (EAGAIN): trace lines may be lost\n";

if (ok) {
  // Diff globalThis by Reflect.ownKeys + full property descriptors (A5)
  const g1 = snapDesc(globalThis);
  for (let i = 0; i < g1.keys.length; i++) {
    const k = g1.keys[i];
    const d1 = _mapGet(g1.map, k);
    if (!_mapHas(g0.map, k)) {
      out += "G added " + fmtKey(k) + "\n";
    } else if (!descEq(_mapGet(g0.map, k), d1)) {
      out += "G changed " + fmtKey(k) + "\n";
    }
  }
  for (let i = 0; i < g0.keys.length; i++) {
    const k = g0.keys[i];
    if (!_mapHas(g1.map, k)) out += "G deleted " + fmtKey(k) + "\n";
  }
  for (let li = 0; li < LAZY_NAMES.length; li++) {
    const ln = LAZY_NAMES[li];
    if (!_mapHas(g1.map, ln) || !descEq(_mapGet(g0.map, ln), _mapGet(g1.map, ln))) continue;
    if (!_ObjectIs(_reflectApply(LAZY_GETS[li], globalThis, []), LAZY_OBJS[li])) out += "G changed " + ln + "\n";
  }
  for (let i = 0; i < LEX_NAMES.length; i++) {
    const k = LEX_NAMES[i];
    if (_mapHas(g1.map, k) && _lexShadowed(k)) out += "G changed " + fmtKey(k) + " [lexical]\n";
  }
  if (g1.ext !== g0.ext) out += "G extensible\n";
  if (!_ObjectIs(g1.proto, g0.proto)) out += "G prototype\n";

  // Diff watched prototypes by Reflect.ownKeys + full property descriptors + object state (A1 + A2 + PROTSTATE);
  // Q-IA-PROTOS (a): the list and its identities were captured at g0 (hidden 11 + walk), never re-walked here
  for (let pi = 0; pi < PROTO_OBJS.length; pi++) {
    const n = PROTO_NAMES[pi];
    const s0 = p0[pi];
    const s1 = snapDesc(PROTO_OBJS[pi]);
    for (let i = 0; i < s1.keys.length; i++) {
      const k = s1.keys[i];
      const d1 = _mapGet(s1.map, k);
      if (!_mapHas(s0.map, k)) {
        out += "G proto " + n + "." + fmtKey(k) + " [added]\n";
      } else if (!descEq(_mapGet(s0.map, k), d1)) {
        out += "G proto " + n + "." + fmtKey(k) + " [changed]\n";
      }
    }
    for (let i = 0; i < s0.keys.length; i++) {
      const k = s0.keys[i];
      if (!_mapHas(s1.map, k)) out += "G proto " + n + "." + fmtKey(k) + " [deleted]\n";
    }
    if (s1.ext !== s0.ext) out += "G proto " + n + " [extensible]\n";
    if (!_ObjectIs(s1.proto, s0.proto)) out += "G proto " + n + " [prototype]\n";
  }

  // Q-IA-STATICS (a): the statics list and its identities were captured at g0, never re-walked here
  for (let si = 0; si < STATIC_OBJS.length; si++) {
    const sn = STATIC_NAMES[si];
    const sx = _procObj !== undefined && STATIC_OBJS[si] === _procObj;
    out += diffSnap(st0[si], snapDesc(STATIC_OBJS[si]), (kind, k) => (sx && _procExcluded(k)) ? "" : "G static " + sn + "." + fmtKey(k) + " [" + kind + "]\n");
  }

  // Q-IA-SCOPE (a): env (KEY only), process listeners by identity, Error ctor, frozen builtin export list
  out += diffSnap(e0, snapDesc(_env), envLine);
  const l1 = lsnSnap();
  if (l0.drift !== "" || l1.drift !== "") out += "X " + (l0.drift !== "" ? l0.drift : l1.drift) + "\n";
  for (let i = 0; i < l1.names.length; i++) {
    const n = l1.names[i];
    out += lsnDiff(n, _mapGet(l0.m, n), _mapGet(l1.m, n));
  }
  for (let i = 0; i < l0.names.length; i++) {
    const n = l0.names[i];
    if (!_mapHas(l1.m, n)) out += lsnDiff(n, _mapGet(l0.m, n), undefined);
  }
  out += diffSnap(c0, snapDesc(_ErrorCtor), ctorLine);
  for (let bi = 0; bi < BUILTINS.length; bi++) {
    const bn = BUILTINS[bi][0];
    const s1 = snapDesc(BUILTINS[bi][1]);
    out += diffSnap(m0[bi], s1, (kind, k) => "M " + bn + "." + fmtKey(k) + " [" + kind + "]\n");
    const n1 = snapDesc(BUILTINS[bi][2]);
    out += diffSnap(n0[bi], n1, (kind, k) => _cjsHit(m0[bi], s1, k) ? ""
      : "M " + bn + "." + fmtKey(k) + " [" + kind + "]\n");
  }

  // Diff active handles / resources as a multiset
  const r1Raw = _getActiveResourcesInfo();
  const h1 = _handles !== null ? _handles(_proc) : null;
  // FD1-OWN: process.stdout is the tool-owned fd 1 pipe; if MODULE created it during the window and it is live at window
  // end (in h1, not in h0), exactly one PipeWrap is tool-owned. The getter runs only now, after every snapshot.
  let fd1Own = 0;
  if (h0 !== null && h1 !== null && _stdoutGet !== null) {
    let so;
    try { so = _stdoutGet(_proc); } catch { so = undefined; }
    if (so !== undefined && so !== null && inList(h1, so) && !inList(h0, so)) fd1Own = 1;
    // IA-opus-3 (Q-IA144-STDOUT (a)): bytes MODULE left queued on the fd-1 trace pipe at window end -> `W <n>` ->
    // NO-VERDICT on the bash side (a write larger than the pipe buffer); a non-number or a negative / NaN count -> X.
    if (so !== undefined && so !== null) {
      const wl = so.writableLength;
      if (typeof wl === "number" && wl > 0) out += "W " + wl + "\n";
      else if (wl !== 0 && wl !== undefined) out += "X process.stdout.writableLength is " + typeof wl + "\n";
    }
  }
  for (let i = 0; i < r1Raw.length; i++) {
    const t = r1Raw[i];
    const c = _mapGet(r0Counts, t) || 0;
    if (c > 0) _mapSet(r0Counts, t, c - 1);
    else if (t === "PipeWrap" && fd1Own === 1) fd1Own = 0;
    else out += "H " + fmtKey(t) + "\n";
  }
  // Q-IA-HANDLES (a): each kept Timeout is checked here, synchronously at window end. A live ref-ed one is already in
  // the getActiveResourcesInfo() multiset above (not counted twice); a live unref-ed one is not, so it is reported as
  // `H Timeout(unref)`. _destroyed is an internal field: a value other than true / false, or a hasRef() result other
  // than true / false, is field drift -> one X line -> NO-VERDICT on the bash side, never CLEAN.
  let drift = "";
  for (let i = 0; i < _nKept; i++) {
    const res = _mapGet(_kept, i);
    const dz = res._destroyed;
    if (dz !== true && dz !== false) { if (drift === "") drift = "Timeout._destroyed is " + typeof dz; continue; }
    if (dz === true) continue;
    const hr = _hasRef !== null ? _hasRef(res) : undefined;
    if (hr === false) out += "H Timeout(unref)\n";
    else if (hr !== true && drift === "") drift = "Timeout.hasRef() is " + typeof hr;
  }
  if (drift !== "") out += "X " + drift + "\n";
  out += "R ok\n";
}
try { _writeSync(3, out); } catch {}
_reallyExit(0);
'

# =============================================================================================
# STDOUT TRACE PARSER: TRACE_AWK (protector cells + young GC count inside @@LITE-MARK window)
# =============================================================================================
# shellcheck disable=SC2016
TRACE_AWK='
BEGIN { st = 0; m = ""; y = 0 }
{ sub(/\r$/, "") }
st == 0 && /Invalidating protector cell / {
  c = $0
  sub(/.*Invalidating protector cell /, "", c)
  sub(/ .*/, "", c)
  if (c == "") c = "?"
  print "S " c
  next
}
$0 == "@@LITE-MARK start" {
  if (st != 0) { if (m == "") m = "start twice" }
  else st = 1
  next
}
$0 == "@@LITE-MARK end" {
  if (st != 1) { if (m == "") m = "end before start" }
  else st = 2
  next
}
st == 1 && /Invalidating protector cell / {
  c = $0
  sub(/.*Invalidating protector cell /, "", c)
  sub(/ .*/, "", c)
  print "P " c
  next
}
st == 1 && /^\[[0-9]+:0x[0-9a-fA-F]+\] +[0-9]+(\.[0-9]+)? ms: (Scavenge|Minor Mark-Sweep)/ {
  y++
  next
}
END {
  if (st != 2 && m == "") m = (st == 0 ? "no @@LITE-MARK start" : "no @@LITE-MARK end")
  if (m != "") print "M " m
  print "Y " y + 0
}
'

# Parse & validate fd-3 output: requires `R ok` AND non-empty baseline `B globals>=60 protos>=450` (Q-IA-PROTOS (a)
# floors, CASES rev 6 FLOOR RULE: G / P = multiples of 10 / 50 <= half the 5-node empty A/A minimum; P above the
# hidden-11-only count, so a dead walk is NO-VERDICT; numbers from r2/U2-C6-b1-5node.log) AND `statics>=300`
# (Q-IA-STATICS (a), CASES rev 7 ST2: the largest multiple of 50 <= half the 5-node empty A/A minimum; minimum 658 on
# v22.23.5, the driver run directly; v24.22.3 687, v26.3.1 707, v26.8.2 700, v27.0.0-alpha.0.1.0 713; r2fix/FX-P-T4-batch.log)
# shellcheck disable=SC2016
FD3_CHECK_AWK='
BEGIN { ok = 0; b_ok = 0; g = 0; p = 0; s = 0; r = 0; bad = 0; after_ok = 0; x = 0; xm = "" }
{ sub(/\r$/, "") }
$0 == "R ok" { ok++; next }
ok > 0 { after_ok++; next }
/^X / { x++; if (xm == "") xm = substr($0, 3); next }
/^B globals=[0-9]+ protos=[0-9]+ statics=[0-9]+ resources=[0-9]+$/ {
  b_ok++
  split($0, a, " ")
  sub(/^globals=/, "", a[2]); g = a[2] + 0
  sub(/^protos=/, "", a[3]); p = a[3] + 0
  sub(/^statics=/, "", a[4]); s = a[4] + 0
  sub(/^resources=/, "", a[5]); r = a[5] + 0
  next
}
/^G (added|changed|deleted|proto|static) / { next }
/^G (extensible|prototype)$/ { next }
/^(E (added|changed|deleted) |L |M |G ctor )/ { next }
/^H / { next }
/^$/ { next }
/^W [1-9][0-9]*$/ { w++; if (wn == "") wn = substr($0, 3); next }
{ bad++ }
END {
  if (ok != 1) { print "ERR missing or duplicate R ok (" ok ")"; exit 0 }
  if (after_ok > 0) { print "ERR trailing line after R ok (" after_ok " line(s))"; exit 0 }
  if (x > 0) { print "ERR internal field drift: " xm; exit 0 }
  if (w > 0) { print "ERR the module left " wn " bytes unwritten on stdout at window end (a write larger than the pipe buffer (8192 bytes on macOS))"; exit 0 }
  if (b_ok != 1 || g < 60 || p < 450 || s < 300) { print "ERR empty or malformed baseline snapshot (b=" b_ok " g=" g " p=" p " s=" s ")"; exit 0 }
  if (bad > 0) { print "ERR unexpected fd-3 record (" bad " line(s))"; exit 0 }
  print "OK globals=" g " protos=" p " statics=" s " resources=" r
}
'

# =============================================================================================
# SINGLE RUN EXECUTION WITH PROCESS-GROUP TIMEOUT (A6, LEDGER law 1, law 10)
# =============================================================================================
# Q-IA-PRESPENT (a), CASES rev 7 PS1 (generalises Q-IA-PROMISEHOOK (a)): TRACE_AWK prints `S <cell>` for every protector
# cell invalidated before `@@LITE-MARK start`; that cell is blind for the run, so the canary and every run read
# NO-VERDICT naming the FIRST S cell: `protector cell <cell> spent before the window in run <k>` / `... in the canary`.
TRACE_FLAGS=(--trace-protector-invalidation --trace-gc --min-semi-space-size=1 --max-semi-space-size=1 --no-concurrent-recompilation)
PROBE_ENV=(env -u NODE_OPTIONS -u NODE_V8_COVERAGE -u NODE_COMPILE_CACHE -u NODE_REDIRECT_WARNINGS -u NODE)

RUN_RC=0
RUN_TIMED_OUT=0
RUN_WDOG=""
run_one_audit() { # k raw_dir driver_js_path mod_abs
  local k="$1" raw="$2" drv="$3" mabs="$4"
  local tflag="$TMP_DIR/timeout.$k" rcwd="$TMP_DIR/cwd.$k" wpid=""
  local p1="$TMP_DIR/p1.$k" p3="$TMP_DIR/p3.$k" c1pid="" c3pid=""
  local wfail="$TMP_DIR/wdog.$k"
  rm -f "$tflag" "$p1" "$p3" "$wfail"
  mkdir -p "$rcwd"
  mkfifo "$p1" "$p3"
  RUN_RC=0; RUN_TIMED_OUT=0; RUN_DRAIN=""; RUN_WDOG=""

  # Drain fd 1 and fd 3 through OS pipes (Q-IA-TRUST: prevents in-place ftruncate/overwrite)
  cat < "$p1" > "$raw/run.$k.out" &
  c1pid=$!
  cat < "$p3" > "$raw/run.$k.fd3" &
  c3pid=$!

  # Start node in its own process group (`set -m`) inside private cwd so timeout kills the entire
  # process group (never pkill!) and nothing node/V8 writes can land beside MODULE;
  # stdin is always /dev/null (B2: caller stdin never alters the verdict).
  set -m
  (
    cd -- "$rcwd" && exec "${PROBE_ENV[@]}" IA_MODULE_PATH="$mabs" "$NODE_RES" \
      ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} "${TRACE_FLAGS[@]}" "$drv"
  ) >"$p1" 2>"$raw/run.$k.err" 3>"$p3" </dev/null &
  SIG_PID=$!
  SIG_PGID=$SIG_PID

  # Watchdog in its own process group so killing -$SIG_WPID terminates sleep cleanly (0 orphans).
  # It also bounds the fd 1/3 drain (Q-IA-DRAIN): on expiry it kills the two drain cats this run started, by PID.
  # C-ROOTSLEEP: a failing sleep (exit 1, 127, a signal) records its rc in $wfail and still fires the bound; under
  # errexit a bare failing sleep left the drain unbounded and a held fd 1/3 read CLEAN.
  (
    sleep "$TIMEOUT" || printf '%s\n' "$?" > "$wfail" || true
    printf '1\n' > "$tflag" || true
    kill -KILL -- -"$SIG_PGID" 2>/dev/null || true
    kill -KILL "$c1pid" "$c3pid" 2>/dev/null || true
  ) >/dev/null 2>&1 &
  wpid=$!
  SIG_WPID=$wpid
  set +m

  wait "$SIG_PID" 2>/dev/null || RUN_RC=$?
  [[ ! -f "$tflag" ]] || RUN_TIMED_OUT=1
  kill -KILL -- -"$SIG_PGID" 2>/dev/null || true
  # Bounded drain: a descendant outside node's process group (detached) may hold fd 1 or fd 3 open; the still-armed
  # watchdog kills the cats at TIMEOUT s after spawn, so this wait never outlives --timeout.
  local c1rc=0 c3rc=0
  wait "$c1pid" 2>/dev/null || c1rc=$?
  wait "$c3pid" 2>/dev/null || c3rc=$?
  # C-ROOTSLEEP: $wfail exists (even empty / partial) = the watchdog sleep failed; the rc is read with no spawn
  if [[ -e "$wfail" ]]; then
    local wrc=""
    IFS= read -r wrc 2>/dev/null < "$wfail" || true
    case "$wrc" in ''|*[!0-9]*) wrc='?' ;; esac
    RUN_WDOG="watchdog failed (sleep exit $wrc)"
  fi
  kill -KILL -- -"$wpid" 2>/dev/null || true
  kill -KILL "$wpid" 2>/dev/null || true
  wait "$wpid" 2>/dev/null || true
  rm -f "$p1" "$p3"
  SIG_PID=""; SIG_PGID=""; SIG_WPID=""
  # C-NAMEKILL (LEDGER #184, Q-LRB-FIX (a)): tflag is re-read AFTER the drain waits (the read above runs when node's
  # wait returns, before a stalled cat dies), so the reason names who killed a cat: the watchdog at the bound
  # (tflag + a 137), or a signal (rc > 128) with no watchdog. Builtins only. Residual: a tflag the watchdog could not
  # write (TMP_DIR gone) makes a watchdog kill read "killed outside the watchdog"; the run is NO-VERDICT either way.
  if [[ "$c1rc:$c3rc" != "0:0" ]]; then
    RUN_DRAIN="drain cat exit $c1rc/$c3rc"
    if [[ -e "$tflag" ]] && [[ "$c1rc" == 137 || "$c3rc" == 137 ]]; then
      RUN_DRAIN="$RUN_DRAIN, killed at the ${TIMEOUT}s bound"
    elif (( c1rc > 128 || c3rc > 128 )); then
      RUN_DRAIN="$RUN_DRAIN, killed outside the watchdog"
    fi
  fi
}

# =============================================================================================
# --self-test: canned traces + fd-3 checks + stub-node CLI / timeout / env / nullctl checks
#              (0 real Node spawns; runs cleanly without quiet-lock)
# =============================================================================================
self_test() {
  local oks=0 fails=0 ST_D rc msg
  ST_D=$(mktemp -d "${TMPDIR:-/tmp}/ia-st.XXXXXX") || { echo "FAIL self-test: mktemp -d"; FINAL=1; exit 1; }
  TMP_DIR="$ST_D"
  check() {
    if [[ "$2" == "$3" ]]; then oks=$((oks + 1)); echo "ok $1"
    else fails=$((fails + 1)); echo "FAIL $1: got [$2] want [$3]"
      # F-M1 (CASES rev 12): a stub-run check's tool message follows as ONE indented continuation line (newlines as |)
      if [[ -n "${msg:-}" ]]; then printf '  msg [%s]\n' "$(printf '%s' "$msg" | tr '\n' '|')"; fi
    fi
    msg=""
  }

  local GC='[1:0x1]      10 ms: Scavenge 4.0 (5.0) -> 3.0 (5.0) MB, pooled: 0 MB, 0.5 / 0.0 ms  (average mu = 1.000, current mu = 1.000) allocation failure; '
  check "trace: protector and young GC inside window only" \
    "$(printf '%s\n' 'Invalidating protector cell Before' "$GC" '@@LITE-MARK start' 'Invalidating protector cell ArrayIteratorLookupChain' "$GC" "$GC" '@@LITE-MARK end' "$GC" | awk "$TRACE_AWK" | tr '\n' ';')" \
    "S Before;P ArrayIteratorLookupChain;Y 2;"
  check "trace: missing end marker -> M" \
    "$(printf '%s\n' '@@LITE-MARK start' "$GC" | awk "$TRACE_AWK" | tr '\n' ';')" \
    "M no @@LITE-MARK end;Y 1;"
  check "trace: end before start -> M" \
    "$(printf '%s\n' '@@LITE-MARK end' '@@LITE-MARK start' '@@LITE-MARK end' | awk "$TRACE_AWK" | tr '\n' ';')" \
    "M end before start;Y 0;"
  check "trace: start twice -> M" \
    "$(printf '%s\n' '@@LITE-MARK start' '@@LITE-MARK start' '@@LITE-MARK end' | awk "$TRACE_AWK" | tr '\n' ';')" \
    "M start twice;Y 0;"
  check "trace: PromiseHook spent before start -> S, in window -> P (C4/PROMISEHOOK)" \
    "$(printf '%s\n' 'Invalidating protector cell PromiseHook' '@@LITE-MARK start' 'Invalidating protector cell PromiseHook' '@@LITE-MARK end' | awk "$TRACE_AWK" | tr '\n' ';')" \
    "S PromiseHook;P PromiseHook;Y 0;"
  check "PS-selftest-glued-before: protector line glued behind a partial line before start -> S (PRESPENT)" \
    "$(printf '%s\n' 'x Invalidating protector cell ArrayBufferDetaching' '@@LITE-MARK start' '@@LITE-MARK end' | awk "$TRACE_AWK" | tr '\n' ';')" \
    "S ArrayBufferDetaching;Y 0;"
  check "trace: protector line glued behind a partial stdout line -> still P" \
    "$(printf '%s\n' '@@LITE-MARK start' '.Invalidating protector cell ArraySpeciesLookupChain' '@@LITE-MARK end' | awk "$TRACE_AWK" | tr '\n' ';')" \
    "P ArraySpeciesLookupChain;Y 0;"
  # D-8 NIT 3 (SPEC C-D8): an empty cell name before the window prints `S ?`, never an empty `S ` the bash side skips
  check "NIT3-selftest-awk: an empty cell name spent before start -> S ? (never an empty S cell)" \
    "$(printf '%s\n' 'Invalidating protector cell  ' '@@LITE-MARK start' '@@LITE-MARK end' \
      | awk "$TRACE_AWK" | tr '\n' ';')" \
    "S ?;Y 0;"
  # D-8 FILLER (SPEC C-D8): the end-marker payload is read from $DRIVER_JS (exactly one write, else FAIL); after a
  # partial stdout line `x` (MODULE wrote no newline) it still closes the window: no M line
  local fil_n fil_l fil_p
  fil_n=$(printf '%s\n' "$DRIVER_JS" | grep -c '^_writeSync(1, ".*@@LITE-MARK end.*");$' || true)
  fil_l=$(printf '%s\n' "$DRIVER_JS" | grep '^_writeSync(1, ".*@@LITE-MARK end.*");$' | head -n 1 || true)
  fil_p=${fil_l#'_writeSync(1, "'}; fil_p=${fil_p%'");'}
  check "FILLER-selftest: the DRIVER_JS end marker after a partial line x closes the window (1 write, no M line)" \
    "$fil_n:$( { printf '@@LITE-MARK start\nx'; printf '%b' "$fil_p"; } | awk "$TRACE_AWK" | tr '\n' ';')" \
    "1:Y 0;"

  check "fd3: valid baseline + findings + R ok -> OK" \
    "$(printf '%s\n' 'B globals=143 protos=1034 statics=2000 resources=2' 'G proto Array.map [changed]' 'G proto Array.Symbol(lite) [added]' 'G proto Object [extensible]' 'G proto Array [prototype]' 'G extensible' 'G prototype' 'G changed crypto' 'H Timeout' 'R ok' | awk "$FD3_CHECK_AWK")" \
    "OK globals=143 protos=1034 statics=2000 resources=2"
  check "fd3: empty baseline snapshot (globals=0) refused" \
    "$(printf '%s\n' 'B globals=0 protos=0 statics=0 resources=0' 'R ok' | awk "$FD3_CHECK_AWK")" \
    "ERR empty or malformed baseline snapshot (b=1 g=0 p=0 s=0)"
  check "fd3: missing R ok refused" \
    "$(printf '%s\n' 'B globals=143 protos=1034 statics=2000 resources=2' | awk "$FD3_CHECK_AWK")" \
    "ERR missing or duplicate R ok (0)"
  check "fd3: duplicate R ok refused (B3/MB3)" \
    "$(printf '%s\n' 'B globals=143 protos=1034 statics=2000 resources=2' 'R ok' 'R ok' | awk "$FD3_CHECK_AWK")" \
    "ERR missing or duplicate R ok (2)"
  check "fd3: trailing line after R ok refused (B1/TRUST)" \
    "$(printf '%s\n' 'B globals=143 protos=1034 statics=2000 resources=2' 'R ok' 'G added trailing' | awk "$FD3_CHECK_AWK")" \
    "ERR trailing line after R ok (1 line(s))"
  check "fd3: forged / unknown fd-3 record refused" \
    "$(printf '%s\n' 'B globals=143 protos=1034 statics=2000 resources=2' 'WEIRD forged' 'R ok' | awk "$FD3_CHECK_AWK")" \
    "ERR unexpected fd-3 record (1 line(s))"
  check "fd3: H Timeout(unref) record accepted (C4/HANDLES)" \
    "$(printf '%s\n' 'B globals=143 protos=1034 statics=2000 resources=2' 'H Timeout' 'H Timeout(unref)' 'R ok' | awk "$FD3_CHECK_AWK")" \
    "OK globals=143 protos=1034 statics=2000 resources=2"
  check "fd3: Timeout internal field drift refused (C4/HANDLES)" \
    "$(printf '%s\n' 'B globals=143 protos=1034 statics=2000 resources=2' 'H Timeout(unref)' 'X Timeout._destroyed is undefined' 'R ok' | awk "$FD3_CHECK_AWK")" \
    "ERR internal field drift: Timeout._destroyed is undefined"
  check "fd3: C5 SCOPE records E / L / M / G ctor accepted (C5/SCOPE)" \
    "$(printf '%s\n' 'B globals=143 protos=1034 statics=2000 resources=2' 'E added __IA_K' 'L exit [added]' 'M node:fs.readFileSync [changed]' 'G ctor Error.stackTraceLimit [changed]' 'R ok' | awk "$FD3_CHECK_AWK")" \
    "OK globals=143 protos=1034 statics=2000 resources=2"
  check "fd3: dead walk (hidden 11 only) baseline refused (C6/PROTOS)" \
    "$(printf '%s\n' 'B globals=143 protos=73 statics=2000 resources=0' 'R ok' | awk "$FD3_CHECK_AWK")" \
    "ERR empty or malformed baseline snapshot (b=1 g=143 p=73 s=2000)"
  check "ST-selftest-floor: statics=0 baseline (globals / protos above floor) refused" \
    "$(printf '%s\n' 'B globals=143 protos=1034 statics=0 resources=2' 'R ok' | awk "$FD3_CHECK_AWK")" \
    "ERR empty or malformed baseline snapshot (b=1 g=143 p=1034 s=0)"
  check "ST-selftest-floor-edge: statics=299 refused, statics=300 accepted (floor S = 300)" \
    "$(printf '%s\n' 'B globals=143 protos=1034 statics=299 resources=2' 'R ok' | awk "$FD3_CHECK_AWK");$(printf '%s\n' 'B globals=143 protos=1034 statics=300 resources=2' 'R ok' | awk "$FD3_CHECK_AWK")" \
    "ERR empty or malformed baseline snapshot (b=1 g=143 p=1034 s=299);OK globals=143 protos=1034 statics=300 resources=2"
  check "ST-selftest-oldB: a B line without statics= is malformed (refused)" \
    "$(printf '%s\n' 'B globals=143 protos=1034 resources=2' 'R ok' | awk "$FD3_CHECK_AWK")" \
    "ERR empty or malformed baseline snapshot (b=0 g=0 p=0 s=0)"
  # C-FSVIEW: the ESM namespace view, counted in $DRIVER_JS (3 imports, 3 paired BUILTINS rows, 1 n0 loop, 1 diff)
  local fv_i fv_r fv_0 fv_d
  local fv_ie='^import \* as _(fs|url|ah)Ns from "node:(fs|url|async_hooks)";$'
  local fv_re='^  \[("node:fs", _fsMod, _fsNs|"node:url", _urlMod, _urlNs|"node:async_hooks", _ahMod, _ahNs)\],$'
  local fv_0e='^for \(let i = 0; i < BUILTINS\.length; i\+\+\) n0\[i\] = snapDesc\(BUILTINS\[i\]\[2\]\);$'
  fv_i=$(printf '%s\n' "$DRIVER_JS" | grep -c -E "$fv_ie" || true)
  fv_r=$(printf '%s\n' "$DRIVER_JS" | grep -c -E "$fv_re" || true)
  fv_0=$(printf '%s\n' "$DRIVER_JS" | grep -c -E "$fv_0e" || true)
  fv_d=$(printf '%s\n' "$DRIVER_JS" | grep -c -E '^    out \+= diffSnap\(n0\[bi\], n1, ' || true)
  local fv_n="FSVIEW-selftest-wiring: DRIVER_JS imports 3 ESM namespaces, pairs each in BUILTINS,"
  check "$fv_n snapshots n0 and diffs once" \
    "$fv_i:$fv_r:$fv_0:$fv_d" "3:3:1:1"

  # Verbatim lib/v8flags.sh v8fl_ok unit check (A3)
  V8FL_TAB=$'\nallow-natives-syntax bool\nmax-inlined-bytecode-size int\nlog-all bool\nprof bool\nsparkplug-filter string\n'
  local v1=0 v2=0 v3=0 v4=0 v5=0 v6=0
  v8fl_ok --allow-natives-syntax && v1=1
  v8fl_ok --max-inlined-bytecode-size=100 && v2=1
  v8fl_ok --log-all || v3=1
  v8fl_ok --prof || v4=1
  v8fl_ok --inspect || v5=1
  v8fl_ok --sparkplug-filter=hot || v6=1
  check "A3 v8fl_ok: accepts tuning bool/int; refuses --log-all, --prof, --inspect, string flags" "$v1$v2$v3$v4$v5$v6" "111111"

  # Build stub node (logs spawns, verifies env strip, supports canned fd3/stdout/sleep/drift)
  local stub="$ST_D/stub/node" scnt="$ST_D/stub/spawns.log" srun="$ST_D/stub/run.idx" dummy="$ST_D/mod.mjs"
  mkdir -p "$ST_D/stub"
  printf 'export const n = 1;\n' > "$dummy"
  cat > "$stub" <<'STUBEOF'
#!/usr/bin/env bash
printf 'spawn %s\n' "$*" >> "${IA_STUB_LOG:?}"
if [[ -n "${NODE_OPTIONS+x}${NODE_V8_COVERAGE+x}${NODE_COMPILE_CACHE+x}${NODE_REDIRECT_WARNINGS+x}" ]]; then
  printf 'ENV_LEAKED\n' >&2
  exit 7
fi
if [[ "${1:-}" == "--version" ]]; then printf '%s\n' "${IA_STUB_VER:-v26.8.2}"; exit 0; fi
if [[ "${1:-}" == "--v8-options" ]]; then
  printf '  --allow-natives-syntax (allow natives)\n        type: bool  default: --no-allow-natives-syntax\n'
  printf '  --log-all (log all)\n        type: bool  default: --no-log-all\n'
  printf '  --prof (prof)\n        type: bool  default: --no-prof\n'
  exit 0
fi
if [[ -n "${NODE+x}" ]]; then
  printf 'ENV_LEAKED_NODE\n' >&2
  exit 7
fi
if [[ "${IA_STUB_CHECK_PIPES:-0}" == "1" ]]; then
  if [[ ! -p /dev/fd/1 || ! -p /dev/fd/3 ]]; then
    printf 'NOT_PIPES\n' >&2
    exit 9
  fi
fi
if [[ "${IA_MODULE_PATH:-}" == */canary.mjs ]]; then
  if [[ "${IA_STUB_CANARY_SLEEP:-0}" != "0" ]]; then sleep "$IA_STUB_CANARY_SLEEP"; fi
  if [[ -n "${IA_STUB_CANARY_DETACH:-}" ]]; then
    set -m
    ( exec /bin/sleep "$IA_STUB_CANARY_DETACH" ) &
    printf '%s\n' "$!" > "${IA_STUB_DETACH_PID:?}"
    if [[ -n "${IA_STUB_DETACH_LEDGER:-}" ]]; then printf '%s\n' "$!" >> "$IA_STUB_DETACH_LEDGER"; fi
    set +m
  fi
  if [[ "${IA_STUB_PH:-}" == "canary" ]]; then printf 'Invalidating protector cell PromiseHook\n'; fi
  if [[ -n "${IA_STUB_CANARY_PRECELL:-}" ]]; then printf 'Invalidating protector cell %s\n' "$IA_STUB_CANARY_PRECELL"; fi
  printf '@@LITE-MARK start\n'
  if [[ "${IA_STUB_KILL_CANARY:-0}" != "1" ]]; then
    printf 'Invalidating protector cell ArraySpeciesLookupChain\n'
  fi
  if [[ "${IA_STUB_CANARY_NOEND:-0}" != "1" ]]; then printf '@@LITE-MARK end\n'; fi
  {
    printf 'B globals=144 protos=1046 statics=2000 resources=0\n'
    if [[ "${IA_STUB_CANARY_NUL:-0}" == "1" ]]; then printf 'G added ia\000nul\n'; fi
    if [[ "${IA_STUB_CANARY_NOROK:-0}" != "1" ]]; then printf 'R ok\n'; fi
  } >&3
  exit 0
fi
if [[ "${IA_STUB_SLEEP:-0}" != "0" ]]; then
  sleep "${IA_STUB_SLEEP}"
  exit 0
fi
idx=0
if [[ -f "${IA_STUB_RUN:-}" ]]; then idx=$(cat "$IA_STUB_RUN"); fi
idx=$((idx + 1))
if [[ -n "${IA_STUB_RUN:-}" ]]; then printf '%s\n' "$idx" > "$IA_STUB_RUN"; fi
if [[ "${IA_STUB_PH:-}" == "run" ]]; then printf 'Invalidating protector cell PromiseHook\n'; fi
if [[ -n "${IA_STUB_PRECELL:-}" ]]; then printf 'Invalidating protector cell %s\n' "$IA_STUB_PRECELL"; fi
printf '@@LITE-MARK start\n'
if [[ "${IA_STUB_NOEND:-0}" != "1" ]]; then printf '@@LITE-MARK end\n'; fi
{
  if [[ "${IA_STUB_BAD_BASE:-0}" == "1" ]]; then
    printf 'B globals=0 protos=0 statics=0 resources=0\n'
  else
    printf 'B globals=144 protos=1046 statics=2000 resources=2\n'
  fi
  if [[ -n "${IA_STUB_RECORD:-}" ]]; then printf '%s\n' "$IA_STUB_RECORD"; fi
  if [[ "${IA_STUB_RAW_NUL:-0}" == "1" ]]; then printf 'G added ia\000nul\n'; fi
  if [[ "${IA_STUB_DRIFT_RUN:-0}" == "$idx" ]]; then printf 'G added __drift\n'; fi
  printf 'R ok\n'
} >&3
exit 0
STUBEOF
  chmod +x "$stub"
  spawns() { wc -l < "$scnt" | tr -d ' '; }
  # Q-LR3C-F1 (a) (maintainer 2026-12-06; LEDGER #183 / #184 / #214): a host stall can hold one drain cat
  # of a stub run past its 60 s bound, and the tool then reads NO-VERDICT naming the kill. In the self-test only, a
  # stub-run check whose message holds a drain cat killed at the 60s bound is run ONCE more, from the state its first
  # attempt started from (spawn log empty, no run index, st_rm removed); a second hit is the check's reading. One
  # note goes to stderr, stdout is unchanged. A real audit never re-runs: it keeps NO-VERDICT. One-shot options,
  # cleared by st_run: st_cd = run the command in this dir; st_q=1 = msg is stdout only; st_rm = a dir the check writes.
  local st_cd="" st_q=0 st_rm=""
  st_run() { # st_run <command...>: sets msg / rc
    local a
    for a in 1 2; do
      rc=0
      if [[ $st_q == 1 ]]; then
        msg=$(if [[ -n $st_cd ]]; then cd "$st_cd" || exit; fi; "$@" 2>/dev/null) || rc=$?
      else
        msg=$(if [[ -n $st_cd ]]; then cd "$st_cd" || exit; fi; "$@" 2>&1) || rc=$?
      fi
      case "$msg" in *"drain cat exit "*", killed at the 60s bound)"*) ;; *) break ;; esac
      [[ $a == 1 ]] || break
      printf '%s\n' "self-test: drain cat killed at the 60s bound; re-running the check once" >&2
      : >"$scnt"; rm -f "$srun"
      [[ -z $st_rm ]] || rm -rf -- "$st_rm"
    done
    st_cd=""; st_q=0; st_rm=""
  }

  # A1/A2/A5 canned fd3 through full tool -> DIRTY rc 1
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_RECORD="G proto Array.map [changed]" /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  local h=0; case "$msg" in *"G proto Array.map [changed] x1"*"VERDICT DIRTY"*) h=1 ;; esac
  check "A1: replaced prototype method record -> DIRTY (rc 1)" "$rc:$h" "1:1"

  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_RECORD="G proto Array.Symbol(lite) [added]" /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"G proto Array.Symbol(lite) [added] x1"*"VERDICT DIRTY"*) h=1 ;; esac
  check "A2: symbol-keyed prototype record -> DIRTY (rc 1)" "$rc:$h" "1:1"

  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_RECORD="G changed crypto" /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"G changed crypto x1"*"VERDICT DIRTY"*) h=1 ;; esac
  check "A5: replaced global accessor descriptor -> DIRTY (rc 1)" "$rc:$h" "1:1"

  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_RECORD="G static Math.random [changed]" /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"G static Math.random [changed] x1"*"VERDICT DIRTY"*) h=1 ;; esac
  check "ST-selftest-record: G static record accepted by the fd-3 check -> DIRTY (rc 1)" "$rc:$h" "1:1"

  # A3: --log-all and --prof refused BEFORE ANY SPAWN (0 spawns, law 3!)
  : >"$scnt"; rc=0; msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "$stub" --v8-flags "--log-all" "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"--v8-flags must not set --log-all"*) h=1 ;; esac
  check "A3: --v8-flags --log-all refused exit 2 with 0 spawns" "$rc:$(spawns):$h" "2:0:1"
  : >"$scnt"; rc=0; msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "$stub" --v8-flags "--prof" "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"--v8-flags must not set --prof"*) h=1 ;; esac
  check "A3: --v8-flags --prof refused exit 2 with 0 spawns" "$rc:$(spawns):$h" "2:0:1"
  : >"$scnt"; rc=0; msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "$stub" --v8-flags "--trace-protector-invalidation" "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"conflicts with tool-owned trace flags"*) h=1 ;; esac
  check "A3: tool-owned --trace-protector-invalidation refused with 0 spawns" "$rc:$(spawns):$h" "2:0:1"
  : >"$scnt"; rc=0; msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "$stub" --v8-flags "--min-semi-space-size=4" "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"conflicts with tool-owned trace flags"*) h=1 ;; esac
  check "A3: tool-owned --min-semi-space-size=4 refused with 0 spawns" "$rc:$(spawns):$h" "2:0:1"
  : >"$scnt"; rc=0; msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "$stub" --v8-flags "--inspect" "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"--v8-flags must not set --inspect"*) h=1 ;; esac
  check "A3: --v8-flags --inspect refused exit 2" "$rc:$h" "2:1"
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" /bin/bash "$SELF" --node "$stub" --timeout 60 --v8-flags "--allow-natives-syntax" --runs 2 "$dummy"
  h=0; case "$msg" in *"VERDICT CLEAN"*) h=1 ;; esac
  check "A3: --v8-flags --allow-natives-syntax accepted by allowlist (rc 0 CLEAN)" "$rc:$h" "0:1"

  # Zero-evidence baseline refusal end-to-end
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_BAD_BASE=1 /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"empty or malformed baseline snapshot"*"VERDICT NO-VERDICT"*) h=1 ;; esac
  check "zero-evidence: empty baseline snapshot refused end-to-end (rc 2)" "$rc:$h" "2:1"

  # A4: NODE_REDIRECT_WARNINGS (and all 5 NODE* vars) stripped from every spawn (incl. --v8-options)!
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env NODE="$stub" NODE_OPTIONS=--x NODE_V8_COVERAGE="$ST_D/c" NODE_COMPILE_CACHE="$ST_D/cc" NODE_REDIRECT_WARNINGS="$ST_D/w.txt" IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" /bin/bash "$SELF" --timeout 60 --v8-flags "--allow-natives-syntax" --runs 2 "$dummy"
  h=0; case "$msg" in *"NODE_REDIRECT_WARNINGS stripped"*"VERDICT CLEAN"*) h=1 ;; esac
  check "A4: all 5 NODE* vars (incl. NODE_REDIRECT_WARNINGS + NODE) stripped from spawns" "$rc:$h" "0:1"

  # A6: per-run timeout kills process group -> NO-VERDICT 'timed out after 1s' (rc 2)
  : >"$scnt"; rc=0
  msg=$(IA_STUB_LOG="$scnt" IA_STUB_SLEEP=10 /bin/bash "$SELF" --node "$stub" --timeout 1 --runs 2 "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"timed out after 1s"*"VERDICT NO-VERDICT"*) h=1 ;; esac
  check "A6: hanging run killed by process-group timeout -> NO-VERDICT (rc 2)" "$rc:$h" "2:1"

  # C-ROOTSLEEP (ia-140 A18): a watchdog sleep that fails (exit 1, exit 127 = ENOENT, SIGTERM = 143) still bounds the
  # drain. The canary stub leaves a detached /bin/sleep 5 holding fd 1/3 (IA_STUB_CANARY_DETACH); a PATH shim stands
  # for sleep and fails once that descendant exists. Want: rc 2, exactly one named canary line, last line VERDICT
  # NO-VERDICT, 0 module runs, the descendant still alive at return (then killed here by its recorded PID).
  local wdrc wdd wdp wdpid alive wl wline mruns
  for wdrc in 1 127 143; do
    wdd="$ST_D/wd$wdrc"; wdp="$wdd/pid"
    mkdir -p "$wdd"
    {
      printf '%s\n' '#!/bin/sh' 'i=1'
      printf '%s\n' 'while [ ! -s "${IA_STUB_DETACH_PID:-}" ] && [ "$i" -lt 200 ]; do' \
        '  /bin/sleep 0.05; i=$((i + 1))' 'done'
      case "$wdrc" in 143) printf '%s\n' 'kill -TERM $$' ;; *) printf 'exit %s\n' "$wdrc" ;; esac
    } > "$wdd/sleep"
    chmod +x "$wdd/sleep"
    : >"$scnt"; rm -f "$srun"; rc=0
    msg=$(PATH="$wdd:$PATH" IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_CANARY_DETACH=5 IA_STUB_DETACH_PID="$wdp" \
      /bin/bash "$SELF" --node "$stub" --runs 2 "$dummy" 2>&1) || rc=$?
    wl=0
    while IFS= read -r wline; do
      [[ "$wline" != "  NO-VERDICT -- protector liveness canary failed (watchdog failed (sleep exit $wdrc))" ]] \
        || wl=$((wl + 1))
    done <<< "$msg"
    h=0; [[ $wl -ne 1 || "${msg##*$'\n'}" != "VERDICT NO-VERDICT" ]] || h=1
    mruns=0; [[ ! -f "$srun" ]] || mruns=$(cat "$srun")
    wdpid=""; [[ ! -f "$wdp" ]] || IFS= read -r wdpid < "$wdp" || true
    alive=0
    case "$wdpid" in
      ''|*[!0-9]*) ;;
      *) if kill -0 "$wdpid" 2>/dev/null; then alive=1; kill -KILL "$wdpid" 2>/dev/null || true; fi ;;
    esac
    check "RS-selftest-wdog-$wdrc: watchdog sleep fails with rc $wdrc -> canary NO-VERDICT names it, 0 module runs" \
      "$rc:$h:$mruns:$alive" "2:1:0:1"
  done

  # C-ROOTSLEEP (ia-140 A20): the named reason comes before `timed out` while node still runs (run chain: run 1 holds
  # IA_STUB_SLEEP; canary chain: the canary holds IA_STUB_CANARY_SLEEP; the PATH shim fails once the hold has begun),
  # and the bound still fires when wdog.canary / timeout.canary cannot be written (planted as directories).
  wdd="$ST_D/wdrun"
  mkdir -p "$wdd"
  printf '%s\n' '#!/bin/sh' 'if [ "$1" = "9" ]; then' \
    '  i=0; while [ ! -f "$IA_ST_WDRUN/inrun" ] && [ "$i" -lt 200 ]; do /bin/sleep 0.05; i=$((i + 1)); done' \
    '  if [ -f "$IA_ST_WDRUN/inrun" ]; then exit 1; fi' '  exec /bin/sleep 9' 'fi' \
    ': > "$IA_ST_WDRUN/inrun"' 'exec /bin/sleep "$@"' > "$wdd/sleep"
  chmod +x "$wdd/sleep"
  : >"$scnt"; rm -f "$srun"; rc=0
  msg=$(PATH="$wdd:$PATH" IA_ST_WDRUN="$wdd" IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_SLEEP=5 \
    /bin/bash "$SELF" --node "$stub" --timeout 9 --runs 2 "$dummy" 2>&1) || rc=$?
  wl=0
  while IFS= read -r wline; do
    [[ "$wline" != "  NO-VERDICT -- watchdog failed (sleep exit 1) in run 1" ]] || wl=$((wl + 1))
  done <<< "$msg"
  h=0; [[ $wl -ne 1 || "${msg##*$'\n'}" != "VERDICT NO-VERDICT" ]] || h=1
  check "RS-selftest-wdog-run: run 1 watchdog sleep fails while node runs -> run chain names it before timed out" \
    "$rc:$h" "2:1"

  wdd="$ST_D/wdcan"
  mkdir -p "$wdd"
  printf '%s\n' '#!/bin/sh' 'if [ "$1" = "9" ]; then' \
    '  i=0; while [ ! -f "$IA_ST_WDRUN/inrun" ] && [ "$i" -lt 200 ]; do /bin/sleep 0.05; i=$((i + 1)); done' \
    '  if [ -f "$IA_ST_WDRUN/inrun" ]; then exit 127; fi' '  exec /bin/sleep 9' 'fi' \
    ': > "$IA_ST_WDRUN/inrun"' 'exec /bin/sleep "$@"' > "$wdd/sleep"
  chmod +x "$wdd/sleep"
  : >"$scnt"; rm -f "$srun"; rc=0
  msg=$(PATH="$wdd:$PATH" IA_ST_WDRUN="$wdd" IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_CANARY_SLEEP=5 \
    /bin/bash "$SELF" --node "$stub" --timeout 9 --runs 2 "$dummy" 2>&1) || rc=$?
  wl=0
  while IFS= read -r wline; do
    [[ "$wline" != "  NO-VERDICT -- protector liveness canary failed (watchdog failed (sleep exit 127))" ]] \
      || wl=$((wl + 1))
  done <<< "$msg"
  h=0; [[ $wl -ne 1 || "${msg##*$'\n'}" != "VERDICT NO-VERDICT" ]] || h=1
  mruns=0; [[ ! -f "$srun" ]] || mruns=$(cat "$srun")
  check "RS-selftest-wdog-canary: canary node alive, sleep exits 127 -> canary chain names it before timed out" \
    "$rc:$h:$mruns" "2:1:0"

  wdd="$ST_D/wdplant"; wdp="$wdd/pid"
  mkdir -p "$wdd/t"
  {
    printf '%s\n' '#!/bin/sh' 'i=1'
    printf '%s\n' 'while [ ! -s "${IA_STUB_DETACH_PID:-}" ] && [ "$i" -lt 200 ]; do' \
      '  /bin/sleep 0.05; i=$((i + 1))' 'done'
    printf '%s\n' 'for d in "$IA_ST_T"/import-audit.*; do /bin/mkdir "$d/wdog.canary" "$d/timeout.canary"; done' \
      'exit 1'
  } > "$wdd/sleep"
  chmod +x "$wdd/sleep"
  : >"$scnt"; rm -f "$srun"; rc=0
  msg=$(PATH="$wdd:$PATH" TMPDIR="$wdd/t" IA_ST_T="$wdd/t" IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" \
    IA_STUB_CANARY_DETACH=5 IA_STUB_DETACH_PID="$wdp" /bin/bash "$SELF" --node "$stub" --runs 2 "$dummy" 2>&1) || rc=$?
  wl=0
  while IFS= read -r wline; do
    [[ "$wline" != "  NO-VERDICT -- protector liveness canary failed (watchdog failed (sleep exit ?))" ]] \
      || wl=$((wl + 1))
  done <<< "$msg"
  h=0; [[ $wl -ne 1 || "${msg##*$'\n'}" != "VERDICT NO-VERDICT" ]] || h=1
  mruns=0; [[ ! -f "$srun" ]] || mruns=$(cat "$srun")
  wdpid=""; [[ ! -f "$wdp" ]] || IFS= read -r wdpid < "$wdp" || true
  alive=0
  case "$wdpid" in
    ''|*[!0-9]*) ;;
    *) if kill -0 "$wdpid" 2>/dev/null; then alive=1; kill -KILL "$wdpid" 2>/dev/null || true; fi ;;
  esac
  check "RS-selftest-wdog-plant: wdog + timeout files unwritable -> kills still fire, reason reads sleep exit ?" \
    "$rc:$h:$mruns:$alive" "2:1:0:1"

  # Null control: 3-run drift on run 3 caught -> NO-VERDICT
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_DRIFT_RUN=3 /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 3 "$dummy"
  h=0; case "$msg" in *"null control: run 3 differs from run 1"*"VERDICT NO-VERDICT"*) h=1 ;; esac
  check "nullctl: run 3 drift caught -> NO-VERDICT (rc 2)" "$rc:$h" "2:1"

  # B3/MB2: --runs 1 and --runs 21 refused (rc 2, 0 spawns, "--runs must be 2..20")
  : >"$scnt"; rc=0; msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "$stub" --runs 1 "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"--runs must be 2..20"*) h=1 ;; esac
  check "B3/MB2: --runs 1 refused (rc 2, 0 spawns)" "$rc:$(spawns):$h" "2:0:1"
  : >"$scnt"; rc=0; msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "$stub" --runs 21 "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"--runs must be 2..20"*) h=1 ;; esac
  check "B3/MB2: --runs 21 refused (rc 2, 0 spawns)" "$rc:$(spawns):$h" "2:0:1"

  # B4: canned raw NUL byte in fd-3 refused BEFORE awk/grep -> NO-VERDICT (never CLEAN)
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_RAW_NUL=1 /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"raw NUL byte in fd-3"*"VERDICT NO-VERDICT"*) h=1 ;; esac
  check "B4: canned raw NUL byte in fd-3 refused -> NO-VERDICT (rc 2)" "$rc:$h" "2:1"

  # C1/TRUST: fd 1 and fd 3 are OS pipes (not truncatable files)
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_CHECK_PIPES=1 /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"VERDICT CLEAN"*) h=1 ;; esac
  check "C1/TRUST: fd 1 and fd 3 are pipes (not regular files)" "$rc:$h" "0:1"

  # C2/PLIVE: canary failure -> NO-VERDICT; canary protector never leaks into MODULE CLEAN verdict
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_KILL_CANARY=1 /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"protector liveness canary failed"*"VERDICT NO-VERDICT"*) h=1 ;; esac
  check "C2/PLIVE: dead protector channel caught by canary -> NO-VERDICT (rc 2)" "$rc:$h" "2:1"
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" \
    /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"VERDICT CLEAN"*) h=1 ;; esac
  local leaked=0; case "$msg" in *"ArraySpeciesLookupChain"*) leaked=1 ;; esac
  check "C2/PLIVE: canary P ArraySpeciesLookupChain never enters MODULE verdict" "$rc:$h:$leaked" "0:1:0"

  # Q-IA-PROMISEHOOK (a): PromiseHook spent before the start marker (a node ignoring trackPromises:false) -> NO-VERDICT
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_PH=canary /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"  NO-VERDICT -- protector cell PromiseHook spent before the window in the canary"$'\n'*"VERDICT NO-VERDICT"*) h=1 ;; esac
  local mruns=0; [[ ! -f "$srun" ]] || mruns=$(cat "$srun")
  check "C4/PROMISEHOOK: PromiseHook spent before start in the canary -> NO-VERDICT (rc 2)" "$rc:$h:$mruns" "2:1:0"
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_PH=run /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"  NO-VERDICT -- protector cell PromiseHook spent before the window in run 1"$'\n'*"VERDICT NO-VERDICT"*) h=1 ;; esac
  check "C4/PROMISEHOOK: PromiseHook spent before start in run 1 -> NO-VERDICT (rc 2)" "$rc:$h" "2:1"

  # Q-IA-PRESPENT (a) (CASES rev 7 PS1): any protector cell spent before the window -> NO-VERDICT naming the cell
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_PRECELL=IsConcatSpreadableLookupChain /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"  NO-VERDICT -- protector cell IsConcatSpreadableLookupChain spent before the window in run 1"$'\n'*"VERDICT NO-VERDICT"*) h=1 ;; esac
  check "PS-selftest-run: a cell spent before start in run 1 -> NO-VERDICT naming it (rc 2)" "$rc:$h" "2:1"
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_PRECELL=" " \
    /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in
    *"  NO-VERDICT -- protector cell ? spent before the window in run 1"$'\n'*"VERDICT NO-VERDICT"*) h=1 ;; esac
  check "NIT3-selftest-run: an empty cell name spent before start in run 1 -> NO-VERDICT naming cell ? (rc 2)" \
    "$rc:$h" "2:1"
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_CANARY_PRECELL=ArrayBufferDetaching /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"  NO-VERDICT -- protector cell ArrayBufferDetaching spent before the window in the canary"$'\n'*"VERDICT NO-VERDICT"*) h=1 ;; esac
  mruns=0; [[ ! -f "$srun" ]] || mruns=$(cat "$srun")
  check "PS-selftest-canary: a cell spent before start in the canary -> NO-VERDICT naming it (rc 2, 0 module runs)" "$rc:$h:$mruns" "2:1:0"

  # Blocker 7 (CASES rev 7 B7-*): every why / cwhy reason below is pinned by its exact OUT text, so emptying the
  # assignment reads CLEAN and fails here
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_NOEND=1 /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"  NO-VERDICT -- markers: no @@LITE-MARK end in run 1"$'\n'*"VERDICT NO-VERDICT"*) h=1 ;; esac
  check "B7-run-markers: module run without the end marker -> NO-VERDICT naming it (rc 2)" "$rc:$h" "2:1"
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_CANARY_NUL=1 /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"  NO-VERDICT -- protector liveness canary failed (raw NUL byte in canary fd-3)"$'\n'*"VERDICT NO-VERDICT"*) h=1 ;; esac
  mruns=0; [[ ! -f "$srun" ]] || mruns=$(cat "$srun")
  check "B7-canary-nul: raw NUL in canary fd-3 -> NO-VERDICT naming it (rc 2, 0 module runs)" "$rc:$h:$mruns" "2:1:0"
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_CANARY_NOROK=1 /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"  NO-VERDICT -- protector liveness canary failed (fd-3 check failed: missing or duplicate R ok (0))"$'\n'*"VERDICT NO-VERDICT"*) h=1 ;; esac
  mruns=0; [[ ! -f "$srun" ]] || mruns=$(cat "$srun")
  check "B7-canary-fd3: canary fd-3 without R ok -> NO-VERDICT naming it (rc 2, 0 module runs)" "$rc:$h:$mruns" "2:1:0"
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_CANARY_NOEND=1 /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"  NO-VERDICT -- protector liveness canary failed (markers: no @@LITE-MARK end)"$'\n'*"VERDICT NO-VERDICT"*) h=1 ;; esac
  mruns=0; [[ ! -f "$srun" ]] || mruns=$(cat "$srun")
  check "B7-canary-markers: canary without the end marker -> NO-VERDICT naming it (rc 2, 0 module runs)" "$rc:$h:$mruns" "2:1:0"

  # Q-IA-MAJORS (a) (SPEC C-MAJORS): any major but 24, 26, 27 is refused right after the --version read (1 spawn)
  : >"$scnt"; rm -f "$srun"; rc=0
  msg=$(IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_VER=v22.23.5 /bin/bash "$SELF" --node "$stub" --runs 2 "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"Node 22: trackPromises unsupported, the PromiseHook guard cannot hold"$'\n'"VERDICT NO-VERDICT"*) h=1 ;; esac
  check "NF-selftest-v22: Node 22 refused after --version -> NO-VERDICT (rc 2, 1 spawn)" "$rc:$(spawns):$h" "2:1:1"
  : >"$scnt"; rm -f "$srun"; rc=0
  msg=$(IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_VER=v23.11.0 /bin/bash "$SELF" --node "$stub" --runs 2 "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"Node 23: not a measured major for import-audit (24, 26, 27)"$'\n'"VERDICT NO-VERDICT"*) h=1 ;; esac
  check "NF-selftest-v23: Node 23 refused after --version -> NO-VERDICT (rc 2, 1 spawn)" "$rc:$(spawns):$h" "2:1:1"
  : >"$scnt"; rm -f "$srun"; rc=0
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_VER=v24.0.0 /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  h=0; case "$msg" in *"VERDICT CLEAN"*) h=1 ;; esac
  check "NF-selftest-v24: Node 24.0.0 not refused (control) -> CLEAN (rc 0, 4 spawns)" "$rc:$(spawns):$h" "0:4:1"
  local maj want
  for maj in 25 28; do
    : >"$scnt"; rm -f "$srun"; rc=0
    msg=$(IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_VER="v$maj.0.0" \
      /bin/bash "$SELF" --node "$stub" --runs 2 "$dummy" 2>&1) || rc=$?
    h=0; want="import-audit: Node $maj: not a measured major for import-audit (24, 26, 27)"
    [[ "$msg" != "$want"$'\n'"VERDICT NO-VERDICT" ]] || h=1
    check "NF-selftest-v$maj: Node $maj refused after --version, exact 2-line stderr -> NO-VERDICT (rc 2, 1 spawn)" \
      "$rc:$(spawns):$h" "2:1:1"
  done
  for maj in v26.0.0 v27.0.0-alpha.0.1.0; do
    : >"$scnt"; rm -f "$srun"; rc=0
    st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_VER="$maj" \
      /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
    h=0; case "$msg" in *"VERDICT CLEAN"*) h=1 ;; esac
    check "NF-selftest-${maj%%.*}: Node $maj accepted -> CLEAN (rc 0, 4 spawns)" "$rc:$(spawns):$h" "0:4:1"
  done
  # D-3 banner + D-4 CLEAN wording, stdout only
  : >"$scnt"; rm -f "$srun"; rc=0; st_q=1
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_VER=v24.0.0 \
    /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 "$dummy"
  local cl1=0 cln=0
  case "${msg%%$'\n'*}" in "import-audit  node v24.0.0  "*) cl1=1 ;; esac
  case "$msg" in *$'\n'"  CLEAN -- no G / H / E / L / M / P record (every run equal to run 1)"$'\n'*) cln=1 ;; esac
  check "D4-selftest-clean: stdout line 1 is the import-audit banner; the exact CLEAN line (rc 0)" \
    "$rc:$cl1:$cln" "0:1:1"
  : >"$scnt"; rm -f "$srun"; rc=0
  msg=$(IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_VER=vX /bin/bash "$SELF" --node "$stub" --runs 2 "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"cannot parse node version: vX"$'\n'"VERDICT NO-VERDICT"*) h=1 ;; esac
  check "NF-selftest-garbage: unparsable --version refused -> NO-VERDICT (rc 2, 1 spawn)" "$rc:$(spawns):$h" "2:1:1"
  : >"$scnt"; rm -f "$srun"; rc=0
  msg=$(IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_VER=v22.23.5 /bin/bash "$SELF" --node "$stub" --v8-flags "--allow-natives-syntax" --runs 2 "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"Node 22: trackPromises unsupported, the PromiseHook guard cannot hold"$'\n'"VERDICT NO-VERDICT"*) h=1 ;; esac
  check "NF-selftest-v22-v8flags: Node 22 refused before the --v8-options read (rc 2, 1 spawn)" "$rc:$(spawns):$h" "2:1:1"

  # C1 (SD-neon-4): empty value refused (0 spawns) for EVERY value option (both '' and =)
  local opt a2_bad=0 eq_bad=0
  for opt in --node --runs --timeout --v8-flags --out; do
    : >"$scnt"; rc=0
    if [[ "$opt" == "--node" ]]; then msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "" "$dummy" 2>&1) || rc=$?
    else msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "$stub" "$opt" "" "$dummy" 2>&1) || rc=$?
    fi
    [[ "$rc:$(spawns):${msg%%$'\n'*}" == "2:0:import-audit: $opt must not be empty" ]] || a2_bad=$((a2_bad + 1))
    : >"$scnt"; rc=0
    if [[ "$opt" == "--node" ]]; then msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node= "$dummy" 2>&1) || rc=$?
    else msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "$stub" "${opt}=" "$dummy" 2>&1) || rc=$?
    fi
    [[ "$rc:$(spawns):${msg%%$'\n'*}" == "2:0:import-audit: $opt must not be empty" ]] || eq_bad=$((eq_bad + 1))
  done
  check "C1/SD-neon-4: empty separate '' refused (0 spawns) for all 5 value options" "$a2_bad" "0"
  check "C1/SD-neon-4: empty --opt= refused (0 spawns) for all 5 value options" "$eq_bad" "0"

  # C1: duplicate option refused with 0 spawns
  : >"$scnt"; rc=0; msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "$stub" --runs 2 --runs 3 "$dummy" 2>&1) || rc=$?
  check "C1: duplicate --runs refused (0 spawns)" "$rc:$(spawns):${msg%%$'\n'*}" "2:0:import-audit: --runs given more than once"

  # C1/SD-neon-5: --out SYMLINK/ and SYMLINK/. refused with 0 spawns
  local real_out="$ST_D/real_out" sym_out="$ST_D/sym_out"
  mkdir -p "$real_out"; ln -s "$real_out" "$sym_out"
  : >"$scnt"; rc=0; msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "$stub" --out "$sym_out/" "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"is a symlink (refused)"*) h=1 ;; esac
  check "C1/SD-neon-5: --out SYMLINK/ refused (0 spawns)" "$rc:$(spawns):$h" "2:0:1"
  : >"$scnt"; rc=0; msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "$stub" --out "$sym_out/." "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"is a symlink (refused)"*) h=1 ;; esac
  check "C1/SD-neon-5: --out SYMLINK/. refused (0 spawns)" "$rc:$(spawns):$h" "2:0:1"

  # C1: nl_dir resolved --out newline via symlink/.. refused BEFORE spawn and mkdir
  local nl_tgt="$ST_D/nl"$'\n'"out/a/b" nl_lnk="$ST_D/s36"
  mkdir -p "$nl_tgt"; ln -s "$nl_tgt" "$nl_lnk"
  : >"$scnt"; rc=0; msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "$stub" --out "$nl_lnk/../c" "$dummy" 2>&1) || rc=$?
  local made=0; [[ -e "$ST_D/nl"$'\n'"out/a/c" || -e "$ST_D/c" ]] && made=1
  check "C1/nl_dir: resolved --out newline refused before spawn/mkdir" "$rc:$(spawns):$made:${msg%%$'\n'*}" \
    "2:0:0:import-audit: --out (resolved): a newline or a CR is not allowed (it would forge report lines)"

  # C1: report.txt hard-link refused with 0 spawns + rep_refuse collision + happy --out write
  local hl_dir="$ST_D/hl_out"; mkdir -p "$hl_dir"
  printf 'x\n' > "$hl_dir/report.txt"; ln "$hl_dir/report.txt" "$ST_D/other_link"
  : >"$scnt"; rc=0; msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "$stub" --out "$hl_dir" "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"has another hard link (refused)"*) h=1 ;; esac
  check "C1: --out/report.txt hard link refused (0 spawns)" "$rc:$(spawns):$h" "2:0:1"

  local col_dir="$ST_D/col_out"; mkdir -p "$col_dir"; printf 'export const c = 1;\n' > "$col_dir/report.txt"
  : >"$scnt"; rc=0; msg=$(IA_STUB_LOG="$scnt" /bin/bash "$SELF" --node "$stub" --out "$col_dir" "$col_dir/report.txt" 2>&1) || rc=$?
  h=0; case "$msg" in *"is an input file of this run"*) h=1 ;; esac
  check "C1/rep_refuse: --out/report.txt colliding with MODULE refused (0 spawns)" "$rc:$(spawns):$h" "2:0:1"

  local ok_out="$ST_D/good_out"
  : >"$scnt"; rm -f "$srun"; rc=0; st_rm="$ok_out"
  st_run env IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_RECORD="G added foo" /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 --out "$ok_out" "$dummy"
  local okf=0; [[ -s "$ok_out/report.txt" && -s "$ok_out/raw/run.1.fd3" && -s "$ok_out/raw/run.2.fd3" ]] && okf=1
  check "C1: --out fresh dir writes report.txt + raw/run.{1,2}.fd3 on DIRTY" "$rc:$okf" "1:1"

  # C1/SD-neon-6: module in directory named '-' runs cleanly (no cd - OLDPWD trap)
  local dw="$ST_D/dash_work"; mkdir -p "$dw/-"; printf 'export const x = 1;\n' > "$dw/-/m.mjs"
  : >"$scnt"; rm -f "$srun"; rc=0; st_cd="$dw"
  st_run env OLDPWD=/nonexistent_ia_oldpwd IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2 -- -/m.mjs
  h=0; case "$msg" in *"VERDICT CLEAN"*) h=1 ;; esac
  check "C1/SD-neon-6: module in '-' dir runs cleanly (rc 0 CLEAN)" "$rc:$h" "0:1"

  # C1/SD-neon-8: did-you-mean hint + -h lists refusals & trace flags & never cites RESEARCH.md
  rc=0; msg=$(/bin/bash "$SELF" --outt /tmp/x "$dummy" 2>&1) || rc=$?
  h=0; case "$msg" in *"(did you mean --out?)"*) h=1 ;; esac
  check "C1/SD-neon-8: unknown --outt prints did-you-mean --out" "$rc:$h" "2:1"
  rc=0; msg=$(/bin/bash "$SELF" -h 2>"$ST_D/h.err") || rc=$?
  h=0; case "$msg" in *"--timeout"*"--v8-flags"*"--trace-protector-invalidation"*) h=1 ;; esac
  local has_res=0; case "$msg" in *"RESEARCH.md"*) has_res=1 ;; esac
  local h_err=0 h_l1=0 h_q=0; [[ ! -s "$ST_D/h.err" ]] || h_err=1
  case "$msg" in "import-audit.sh -- "*) h_l1=1 ;; esac
  case "$msg" in *Q-[A-Z]*) h_q=1 ;; esac
  check "C1/SD-neon-8: -h documents flags/refusals on stdout only (stderr empty, 0 Q-ids), never cites RESEARCH.md" \
    "$rc:$h:$has_res:$h_err:$h_l1:$h_q" "2:1:0:0:1:0"

  echo ""
  if [[ $fails -eq 0 ]]; then
    echo "self-test: $oks check(s) ok"
    FINAL=1; exit 0
  else
    echo "self-test: $fails check(s) FAILED ($oks ok)"
    FINAL=1; exit 1
  fi
}

# =============================================================================================
# CLI PARSING & VALIDATION (refuses before first spawn or write; LEDGER law 3)
# =============================================================================================
REPORT=/dev/null   # say tees into it until --out names the report (code-size-diff.sh form)

OPTS="--node --runs --timeout --v8-flags --out --self-test --help"
hint() { local o; for o in $OPTS; do if [[ "$o" == "$1"* || "$1" == "$o"* ]]; then printf ' (did you mean %s?)' "$o"; return 0; fi; done; }

SEEN_NODE=0; SEEN_RUNS=0; SEEN_TO=0; SEEN_V8=0; SEEN_OUT=0
NODE_BIN="${NODE:-node}"
RUNS=2
TIMEOUT=15
V8FLAGS=""
OUT=""
POS=()

while [[ $# -gt 0 ]]; do
  a="$1"; v=""
  if [[ "$a" == --*=* ]]; then
    v=${a#*=}; a=${a%%=*}
    case "$a" in
      --help|--self-test) die "$a takes no =value" ;;
      *) [[ -n "$v" ]] || die "$a must not be empty" ;;
    esac
  fi
  nl_refuse "option name" "$a"
  case "$a" in
    -h|--help) usage; DIED=1; exit 2 ;;
    --self-test) [[ $# -eq 1 && ${#POS[@]} -eq 0 && $SEEN_NODE$SEEN_RUNS$SEEN_TO$SEEN_V8$SEEN_OUT == 00000 ]] || die "--self-test takes no other argument"; self_test ;;
    --node) [[ $SEEN_NODE -eq 0 ]] || die "--node given more than once"; SEEN_NODE=1; need "$@" || shift; [[ -n "$v" ]] || die "$a must not be empty"; NODE_BIN="$v"; shift ;;
    --runs) [[ $SEEN_RUNS -eq 0 ]] || die "--runs given more than once"; SEEN_RUNS=1; need "$@" || shift; [[ -n "$v" ]] || die "$a must not be empty"; RUNS="$v"; shift ;;
    --timeout) [[ $SEEN_TO -eq 0 ]] || die "--timeout given more than once"; SEEN_TO=1; need "$@" || shift; [[ -n "$v" ]] || die "$a must not be empty"; TIMEOUT="$v"; shift ;;
    --v8-flags) [[ $SEEN_V8 -eq 0 ]] || die "--v8-flags given more than once"; SEEN_V8=1; need "$@" || shift; [[ -n "$v" ]] || die "$a must not be empty"; V8FLAGS="$v"; shift ;;
    --out) [[ $SEEN_OUT -eq 0 ]] || die "--out given more than once"; SEEN_OUT=1; need "$@" || shift; [[ -n "$v" ]] || die "$a must not be empty"; OUT="$v"; shift ;;
    --) shift; while [[ $# -gt 0 ]]; do POS+=("$1"); shift; done ;;
    -*) die "unknown option: $a$(hint "$a") (see --help)" ;;
    *) POS+=("$1"); shift ;;
  esac
done

# Newline/CR refusal BEFORE any spawn or write (LEDGER law 3)
nl_refuse "the cwd" "$PWD"
nl_refuse "--node" "$NODE_BIN"
nl_refuse "--runs" "$RUNS"
nl_refuse "--timeout" "$TIMEOUT"
nl_refuse "--v8-flags" "$V8FLAGS"
nl_refuse "MODULE" ${POS[@]+"${POS[@]}"}
[[ -z "$OUT" ]] || nl_refuse "--out" "$OUT"

[[ ${#POS[@]} -eq 1 ]] || die "expected exactly 1 MODULE file, got ${#POS[@]} (see --help)"
MOD="${POS[0]}"
[[ -f "$MOD" && -r "$MOD" ]] || die "MODULE not found (or not a readable file): $MOD"

# IA-fable-5 / IA-neon-3: decimal only, bounded digits (the code-size-diff / shape-diff form). `[[ 024 -le 20 ]]` read a
# leading-zero value as octal while seq and sleep read it as decimal, and a 20-digit value wrapped in 64 bits.
RE_RUNS='^[0-9]{1,2}$'; RE_TO='^[0-9]{1,3}$'
[[ "$RUNS" =~ $RE_RUNS ]] && RUNS=$((10#$RUNS)) && [[ "$RUNS" -ge 2 && "$RUNS" -le 20 ]] || die "--runs must be 2..20, got '$RUNS'"
[[ "$TIMEOUT" =~ $RE_TO ]] && TIMEOUT=$((10#$TIMEOUT)) && [[ "$TIMEOUT" -ge 1 && "$TIMEOUT" -le 300 ]] || die "--timeout must be 1..300, got '$TIMEOUT'"

# Pre-spawn --v8-flags syntax, tool-owned, preload, AND MD-53 log/prof family checks (0 spawns!)
V8_EXTRA=()
if [[ $SEEN_V8 -eq 1 ]]; then
  set -f
  # shellcheck disable=SC2206
  V8_EXTRA=($V8FLAGS)
  set +f
  [[ ${#V8_EXTRA[@]} -gt 0 ]] || die "--v8-flags needs at least one flag, got only blanks"
  for f in "${V8_EXTRA[@]}"; do
    [[ "$f" == --[A-Za-z]* ]] || die "--v8-flags takes flags only (each starts with -- and a letter), got '$f'"
    g=${f//_/-}
    case "$g" in
      *trace-gc*|*semi-space*|*protector*|*concurrent-recompilation*|*stress-concurrent-inlining*|*predictable-gc-schedule*|*log-function-events*)
        die "--v8-flags must not set $f: conflicts with tool-owned trace flags" ;;
      --require*|--import*|--loader*|--experimental-loader*|--env-file*|--experimental-config-file*|--experimental-default-config-file*|--eval*|--print*)
        die "--v8-flags must not set $f: node preload/eval/print flag is refused" ;;
    esac
    b=${g#--}; b=${b%%=*}
    if [[ "-$b-" =~ $V8FL_RE ]]; then
      die "--v8-flags must not set $f: log/trace/print/prof/dump/snapshot/file flags are refused before spawn"
    fi
  done
fi

# --out validation BEFORE any spawn or write (C1 SD-neon-5 trailing / and /., hard link, nl_dir, rep_refuse)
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
  OUT_UP="$OUT/raw"
  while [[ ! -e "$OUT_UP" && ! -L "$OUT_UP" && "$OUT_UP" != . ]]; do OUT_UP=$(dirname -- "$OUT_UP"); done
  [[ -d "$OUT_UP" && -w "$OUT_UP" && -x "$OUT_UP" ]] || die "--out: cannot create $OUT/raw ($OUT_UP is not a writable directory)"
  nl_dir "--out (resolved)" "$OUT"
  rep_refuse "$MOD"
fi

# Resolve node binary ONCE (LEDGER law 5) and MODULE path (C1 SD-neon-6 '-' dir guard)
NODE_RES=$NODE_BIN
if [[ "$NODE_RES" != */* ]]; then
  NODE_RES=$(command -v -- "$NODE_RES" 2>/dev/null) || die "node binary not found: $NODE_BIN"
fi
[[ "$NODE_RES" == */* && -f "$NODE_RES" && -x "$NODE_RES" ]] || die "node binary is not executable: $NODE_RES"
NODE_DIR=$(dirname -- "$NODE_RES"); [[ "$NODE_DIR" != - ]] || NODE_DIR=./-
NODE_DIR=$(cd -- "$NODE_DIR" 2>/dev/null && pwd) || die "node binary: cannot resolve directory of $NODE_RES"
NODE_C="${NODE_DIR%/}/$(basename -- "$NODE_RES")"
[[ "$NODE_C" -ef "$NODE_RES" ]] || die "node binary is not an executable file: $NODE_RES"
NODE_RES=$NODE_C
nl_refuse "--node (resolved)" "$NODE_RES"
[[ "$NODE_RES" != *=* ]] || die "node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): $NODE_RES"

MOD_DIR=$(dirname -- "$MOD"); [[ "$MOD_DIR" != - ]] || MOD_DIR=./-
MOD_DIR=$(cd -- "$MOD_DIR" 2>/dev/null && pwd) || die "MODULE: cannot resolve directory of $MOD"
MOD_BASE=$(basename -- "$MOD")
MOD_ABS="${MOD_DIR%/}/$MOD_BASE"
[[ "$MOD_ABS" -ef "$MOD" ]] || die "MODULE: cannot resolve directory of $MOD"
nl_refuse "MODULE (resolved)" "$MOD_ABS"

# --- Spawns start here ---
GOT_VER=$("${PROBE_ENV[@]}" "$NODE_RES" --version 2>/dev/null) || die "cannot probe $NODE_RES --version"
[[ -n "$GOT_VER" ]] || die "cannot read version from $NODE_RES"
# Q-IA-MAJORS (a) + Q-IA-NF1SPAWN (a), SPEC C-MAJORS: the major is known only from this first spawn; any major but 24,
# 26, 27 is refused here, before the --v8-options read, the canary and every audit (spawn count 1, no write).
# Node 22 ignores createHook trackPromises:false.
RE_VER='^v([0-9]{1,4})\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$'
[[ "$GOT_VER" =~ $RE_VER ]] || die "cannot parse node version: ${GOT_VER//[^ -~]/?}"
NODE_MAJOR=$((10#${BASH_REMATCH[1]}))
case $NODE_MAJOR in
  22) die "Node 22: trackPromises unsupported, the PromiseHook guard cannot hold" ;;
  24|26|27) ;;
  *) die "Node $NODE_MAJOR: not a measured major for import-audit (24, 26, 27)" ;;
esac

# Verbatim lib/v8flags.sh runtime allowlist (LEDGER law 4, A3)
if [[ ${#V8_EXTRA[@]} -gt 0 ]]; then
  v8fl_check "$NODE_RES"
fi

TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/import-audit.XXXXXX") || die "cannot create temp dir"
TMP_DIR=$(cd -- "$TMP_DIR" && pwd)
if [[ -n "$OUT" ]]; then
  mkdir -p -- "$OUT/raw" || die "--out: cannot create $OUT/raw"
  OUT=$(cd -- "$OUT" && pwd)
  nl_refuse "--out (resolved)" "$OUT"
  REPORT="$OUT/report.txt"
  { : >"$REPORT"; } 2>/dev/null || die "--out: cannot write $REPORT"
  RAW="$OUT/raw"
else
  RAW="$TMP_DIR/raw"; mkdir "$RAW"
fi

printf '%s' "$DRIVER_JS" > "$TMP_DIR/audit.mjs"
printf 'Object.defineProperty(Array, Symbol.species, { configurable: true, get() { return Array; } });\n' > "$TMP_DIR/canary.mjs"
SHA=$(sha8 "$MOD_ABS")

say "import-audit  node $GOT_VER  $NODE_RES  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)"
say "module  $MOD_ABS  sha256/8 $SHA"
say "mode    runs $RUNS  timeout ${TIMEOUT}s  v8 flags ${V8FLAGS:+$V8FLAGS }${TRACE_FLAGS[*]}"
if [[ -n "$OUT" ]]; then say "out     $OUT"; fi
say ""

VERDICT=CLEAN
FIRST=""
YL=""
BASE_INFO=""

# Q-IA-PLIVE (a): one canary spawn per audit (same node and flags) requiring P ArraySpeciesLookupChain
CANARY_RAW="$TMP_DIR/canary_raw"
mkdir -p "$CANARY_RAW"
run_one_audit "canary" "$CANARY_RAW" "$TMP_DIR/audit.mjs" "$TMP_DIR/canary.mjs"
cwhy=""
if [[ -n "$RUN_WDOG" ]]; then
  cwhy="$RUN_WDOG"
elif [[ $RUN_TIMED_OUT -eq 1 ]]; then
  cwhy="timed out after ${TIMEOUT}s"
elif [[ -n "$RUN_DRAIN" ]]; then
  cwhy="fd 1/3 held open by a descendant ($RUN_DRAIN)"
elif [[ $RUN_RC -ne 0 ]]; then
  cwhy="driver exited $RUN_RC"
fi
if [[ -z "$cwhy" ]]; then
  cn_raw=$(wc -c < "$CANARY_RAW/run.canary.fd3" | tr -d ' ')
  cn_clean=$(tr -d '\000' < "$CANARY_RAW/run.canary.fd3" | wc -c | tr -d ' ')
  [[ "$cn_raw" == "$cn_clean" ]] || cwhy="raw NUL byte in canary fd-3"
fi
if [[ -z "$cwhy" ]]; then
  cfd3=$(awk "$FD3_CHECK_AWK" "$CANARY_RAW/run.canary.fd3" 2>/dev/null || echo "ERR unreadable fd-3")
  case "$cfd3" in
    OK\ *) ;;
    *) cwhy="fd-3 check failed: ${cfd3#ERR }" ;;
  esac
fi
tr '\000' '?' < "$CANARY_RAW/run.canary.out" | awk "$TRACE_AWK" > "$TMP_DIR/t.canary"
cm=$(sed -n 's/^M //p' "$TMP_DIR/t.canary" | head -n 1)
if [[ -z "$cwhy" && -n "$cm" ]]; then
  cwhy="markers: $cm"
fi
cs=$(sed -n 's/^S //p' "$TMP_DIR/t.canary" | head -n 1)
if [[ -z "$cwhy" && -n "$cs" ]]; then
  say "  NO-VERDICT -- protector cell $cs spent before the window in the canary"
  VERDICT=NO-VERDICT
fi
if [[ -z "$cwhy" && "$VERDICT" != "NO-VERDICT" ]] && ! grep -Fx 'P ArraySpeciesLookupChain' "$TMP_DIR/t.canary" >/dev/null 2>&1; then
  cwhy="missing P ArraySpeciesLookupChain"
fi
if [[ -n "$cwhy" ]]; then
  say "  NO-VERDICT -- protector liveness canary failed ($cwhy)"
  VERDICT=NO-VERDICT
fi

RUNS_DONE=0
if [[ "$VERDICT" != "NO-VERDICT" ]]; then
for k in $(seq 1 "$RUNS"); do
  RUNS_DONE=$((RUNS_DONE + 1))
  run_one_audit "$k" "$RAW" "$TMP_DIR/audit.mjs" "$MOD_ABS"
  why=""
  if [[ -n "$RUN_WDOG" ]]; then
    why="$RUN_WDOG in run $k"
  elif [[ $RUN_TIMED_OUT -eq 1 ]]; then
    why="timed out after ${TIMEOUT}s in run $k"
  elif [[ -n "$RUN_DRAIN" ]]; then
    why="fd 1/3 held open by a descendant ($RUN_DRAIN) in run $k"
  elif [[ $RUN_RC -ne 0 ]]; then
    why="driver exited $RUN_RC in run $k"
  fi
  if [[ -z "$why" ]]; then
    n_raw=$(wc -c < "$RAW/run.$k.fd3" | tr -d ' ')
    n_clean=$(tr -d '\000' < "$RAW/run.$k.fd3" | wc -c | tr -d ' ')
    if [[ "$n_raw" != "$n_clean" ]]; then
      why="raw NUL byte in fd-3 in run $k"
    fi
  fi
  if [[ -z "$why" ]]; then
    fd3_st=$(awk "$FD3_CHECK_AWK" "$RAW/run.$k.fd3" 2>/dev/null || echo "ERR unreadable fd-3")
    case "$fd3_st" in
      OK\ *) [[ -n "$BASE_INFO" ]] || BASE_INFO=${fd3_st#OK } ;;
      ERR\ the\ module\ left\ *) why="${fd3_st#ERR }" ;;
      *) why="fd-3 check failed in run $k: ${fd3_st#ERR }" ;;
    esac
  fi
  tr '\000' '?' < "$RAW/run.$k.out" | awk "$TRACE_AWK" > "$TMP_DIR/t.$k"
  m=$(sed -n 's/^M //p' "$TMP_DIR/t.$k" | head -n 1)
  y=$(sed -n 's/^Y //p' "$TMP_DIR/t.$k" | head -n 1)
  YL="${YL:+$YL,}${y:-?}"
  if [[ -z "$why" && -n "$m" ]]; then
    why="markers: $m in run $k"
  fi
  sc=$(sed -n 's/^S //p' "$TMP_DIR/t.$k" | head -n 1)
  if [[ -z "$why" && -n "$sc" ]]; then
    why="protector cell $sc spent before the window in run $k"
  fi
  if [[ -n "$why" ]]; then
    say "  NO-VERDICT -- $why"
    VERDICT=NO-VERDICT
    break
  fi
  { grep -a -E '^(G |H |E |L |M )' "$RAW/run.$k.fd3" || [[ $? -eq 1 ]]; grep '^P ' "$TMP_DIR/t.$k" || [[ $? -eq 1 ]]; } | multiset > "$TMP_DIR/ms.$k"
  if [[ $k -eq 1 ]]; then
    FIRST="$TMP_DIR/ms.1"
  elif ! cmp -s "$FIRST" "$TMP_DIR/ms.$k"; then
    say "  NO-VERDICT -- null control: run $k differs from run 1"
    VERDICT=NO-VERDICT
    break
  fi
done
fi
# IA-fable-4: bash ignores the status of $(seq ..) in a for list: a failing or missing seq ran 0 audits and printed CLEAN
[[ "$VERDICT" == NO-VERDICT || $RUNS_DONE -eq $RUNS ]] || die "the run loop ran $RUNS_DONE of $RUNS audits (is seq missing or failing?)"
if [[ "$VERDICT" != "NO-VERDICT" && "${k:-0}" != "$RUNS" ]]; then
  say "  NO-VERDICT -- the run loop ended at run ${k:-0} of $RUNS"
  VERDICT=NO-VERDICT
fi

if [[ "$VERDICT" != "NO-VERDICT" ]]; then
  say "  baseline snapshot: $BASE_INFO (REPORTED)"
  say "  young GCs during import per run: $YL (REPORTED only, not gated)"
  if [[ -s "$FIRST" ]]; then
    VERDICT=DIRTY
    say "  DIRTY -- the import leaves behind (every run equal to run 1):"
    awk '{ n = $1; sub(/^ *[0-9]+ /, ""); printf "  %s x%d\n", $0, n }' "$FIRST" | tee -a "$REPORT"
  else
    say "  CLEAN -- no G / H / E / L / M / P record (every run equal to run 1)"
  fi
fi
say ""
say "VERDICT $VERDICT"
FINAL=1
case "$VERDICT" in CLEAN) exit 0 ;; DIRTY) exit 1 ;; *) exit 2 ;; esac
