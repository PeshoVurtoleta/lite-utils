#!/usr/bin/env bash
# suite-run.sh -- run the driver-pair tools over every pair a package declares, keep each tool's report body as that
# package's baseline, print what moved, and exit with the worst per-run verdict. A runner, not a tool: it decides
# nothing itself and never judges a baseline move.
#
#   suite-run.sh [--tools DIR] [--baseline DIR] [--timeout SEC] [--node BIN] [--only NAME[,NAME]]
#                [--before-ref REF --after-ref REF | --before FILE --after FILE] PKG_DIR
#   suite-run.sh --self-test         canned checks on fake tools (exit 0 / 1); takes no other argument
#   suite-run.sh -h | --help         this text
#
# Options
#   --tools DIR      the directory of the seven tool scripts (default: the directory of this script, its own symlinks
#                    followed). Each tool runs as "$BASH" DIR/<tool>.sh, never through PATH.
#   --baseline DIR   the baseline root (default: PKG_DIR/bench/lite-baseline); refused when it is, or is inside,
#                    PKG_DIR/bench/lite.
#   --timeout SEC    per-run cap, 1..99999 (default 600): on expiry the tool's whole process group gets TERM, then
#                    KILL 3 s later, and that run is NO-VERDICT "timed out after SEC s (tool process group killed)".
#   --node BIN       node binary (default: $NODE, else node), resolved ONCE to an absolute executable file and passed
#                    to every tool as --node ABS. The runner itself never starts node. There is no --node-version
#                    (bytecode-budget's gate mode is not offered): a baseline is keyed on nothing.
#   --only LIST      run only the named pairs (comma separated). Applied first: only the selected pairs are validated
#                    and run; an unknown, duplicate or empty name is refused.
#   --before-ref REF, --after-ref REF   the staged pairs' ref mode: each side's module is read from that commit of
#                    the git repository around PKG_DIR (git cat-file: the work tree is never read).
#   --before FILE, --after FILE         the staged pairs' file mode: the two module files. --before must be a FROZEN
#                    copy (not git-tracked, not a link to a tracked file). A relative FILE is resolved against the
#                    cwd, once; a FILE that starts with '-' is a name, never an option.
#   --opt=value works for every valued option; a value (and an option name) takes no newline or CR.
#
# Pairs: PKG_DIR/bench/lite/<name>/, in LC_ALL=C glob order, each with lite.conf and ONE of two forms:
#   two-driver   before.mjs + after.mjs, no module= key: every tool gets those two files.
#   staged       driver.mjs + module=<REL>: ONE driver that imports the module as './<its file name>', run against
#                two versions of that module. REL is the module's path from the top of the git repository around
#                PKG_DIR. The versions come from the command line, the same for every selected staged pair:
#                --before-ref / --after-ref (two commits) or --before / --after (two files). Needs git on PATH
#                and PKG_DIR inside a git work tree, in file mode too.
# A name that starts with '.' is never a pair. On a run without --only, a hidden directory (or a hidden link to one)
# that holds a lite.conf, or that cannot be searched, is refused; a hidden directory without a lite.conf and a hidden
# dangling link are ignored.
# Refused before the first spawn: driver.mjs together with before.mjs / after.mjs, driver.mjs without module=,
# module= in a two-driver pair, a staged pair selected with no staging option, a staging option with no staged pair
# selected, file mode when the file name of module= is not that of --after, and (in both modes) a module= that is
# not relative or that has an empty, '.' or '..' segment. (Ref and file options mixed, half an option pair, a bad
# ref, a git-tracked --before and the other staging refusals come from the shared staging code, in its own words:
# there --driver is the pair's driver.mjs, --module is module=, --repo is PKG_DIR and --out is BASE/<name>.)
# lite.conf holds one key=value per line; a `#` at column 0 starts a comment, blank lines are skipped; a CR, a NUL,
# a 0x1f byte, a duplicate key, an empty value or an unknown key is refused.
#   tools=LIST        required: a comma list of allocation-diff, bytecode-budget, code-size-diff, deopt-diff, ic-diff,
#                     inlining-budget-diff, shape-diff; run in that order; no duplicate, no empty element
#   fn=LIST           --fn for each of the six tools that take it (all but allocation-diff), which need it (or a
#                     <tool>.fn=); no empty element; no space for inlining-budget-diff; '@' only for code-size-diff
#   <tool>.fn=LIST    a per-tool override of fn= (same refusals)
#   v8-flags=STR      --v8-flags for every tool, as one argument. Each tool's own allowlist checks it: a bad flag is
#                     a value only a tool can judge (as a bad tiers= or an fn the tool does not take), so that tool
#                     refuses it after its spawn (it exits 2: its run is NO-VERDICT).
#   runs=N            --runs for every tool, 2..20 (2..50 when tools= is inlining-budget-diff alone)
#   module=REL        the staged form's key (see Pairs): a relative path with no empty, '.' or '..' segment, in ref
#                     mode and in file mode; refused in a two-driver pair
#   <tool>.<opt>[=V]  extras, passed in line order to a tool named in tools=: inlining-budget-diff.tiers=V,
#                     .only-fn, .concurrent, .no-bytecode; code-size-diff.tiers=V; shape-diff.include-transitions
# The runner owns --node, --out, the two positionals and bytecode-budget's --diff. Every selected pair is validated
# before the first spawn: a refusal by one of those checks exits 2 with nothing spawned, made or written. One kind
# of refusal comes later: a stage that cannot be made or written when its pair's turn comes (it appeared after the
# checks, or a staged file went away) exits 2 after the earlier pairs ran and stored their baselines.
#
# Per run: "$BASH" TOOLS/<tool>.sh --node ABS [--diff] [--fn F] [--v8-flags V] [--runs N] [extras] --out
#   BASE/<name>/<tool>.out PAIR/before.mjs PAIR/after.mjs (a staged pair: its two staged drivers,
#   BASE/<name>/stage/before/driver.mjs BASE/<name>/stage/after/driver.mjs), with ME unset, TMPDIR set to a private
#   directory (removed after the run), stdin /dev/null (no tool ever reads the caller's stdin) and every other
#   variable inherited (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS, CDPATH and
#   GREP_OPTIONS are unset first). The --out directory is stable: emptied before each run and kept after it as
#   the raw evidence.
#   The runner uses fd 9 around each spawn (its own stderr waits there while the two forks are made): an fd 9 the
#   caller passed in is not handed to any tool, and is closed in the runner from the first spawn on.
# A staged pair: before its first tool the runner writes BASE/<name>/stage/before and BASE/<name>/stage/after (each
#   that side's module under the file name of module=, beside a copy of driver.mjs) and prints three stdout lines,
#     <name> stage: before <ref @ commit  module, or file>  sha256/8 <8 hex>
#     <name> stage: after <the same for the after side>
#     <name> stage: driver <path>  sha256/8 <8 hex>
#   and, when the two staged modules are byte-identical, a fourth:
#     <name> stage: NOTE before and after modules are byte-identical: this run is a null control (expect SAME)
#   For such a pair a conforming DIFF run is demoted to `VERDICT NO-VERDICT (exit 1), before and after modules are
#   byte-identical: the DIFF is run-to-run noise` (status 2, baseline kept); its SAME runs stand. A two-driver pair
#   is never demoted. In ref mode the two commits are resolved once, before the first spawn. The stage path is the
#   same on every run: it is removed after the pair's last tool and on any refusal, exit or signal after it was
#   made. A BASE/<name>/stage that exists at the start (left by an interrupted run) is refused: remove it first.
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
# What the caller's shell hands down must not change this runner's greps, redirects or globs. GREP_OPTIONS: BSD grep
# still reads it (an inherited -o emptied the head split and moved every baseline). SHELLOPTS, or a BASH_ENV file,
# can start this shell with noglob / noclobber / dotglob / nullglob / failglob on: the pair glob then finds nothing
# or too much, `>file` refuses a baseline file that exists, and the hidden scan needs an unmatched pattern to stay
# as its own text. All off before the prologue, so before the first glob and the first redirect.
# Q-B3A-SHELLOPTS-TOOLS (accepted): bash rewrites an exported SHELLOPTS / BASHOPTS on these two lines, so a tool
# started below does not inherit those five options either
unset GREP_OPTIONS
set +f +C
shopt -u dotglob nullglob failglob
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
# ref / file staging: a frozen copy of one module per side, beside a copy of the driver
# ---------------------------------------------------------------------------------------------
STAGE_MODE=""; STAGE_NAME=""; STAGE_DRIVER=""; STAGE_ABS_B=""; STAGE_ABS_A=""; STAGE_SHA_B=""; STAGE_SHA_A=""
stage_check() { # refuse a bad ref / file staging (no disk write); set the STAGE_* inputs of stage_write
  local side ref sha x t="" b m
  [[ -z "$BEFORE_REF$AFTER_REF" || -z "$BEFORE_FILE$AFTER_FILE" ]] \
    || die "--before-ref/--after-ref (ref mode) and --before/--after (file mode) are exclusive: give one pair"
  if [[ -n "$BEFORE_REF$AFTER_REF" ]]; then
    STAGE_MODE=ref
    [[ -n "$BEFORE_REF" && -n "$AFTER_REF" ]] || die "--before-ref and --after-ref go together"
  else
    STAGE_MODE=file
    [[ -n "$BEFORE_FILE" && -n "$AFTER_FILE" ]] || die "--before and --after go together"
  fi
  [[ ${#POS[@]} -eq 0 ]] || die "$STAGE_MODE mode takes no DRIVER paths (give --driver FILE), got ${#POS[@]}"
  # the head prints the refs and --module, and the refusals below print every one of the seven: a newline or a CR would forge lines (G-X6)
  nl_refuse "--before-ref / --after-ref / --before / --after / --module / --driver / --repo" "$BEFORE_REF" "$AFTER_REF" "$BEFORE_FILE" "$AFTER_FILE" "$MODULE" "$DRIVER" "$REPO"
  # a path value that starts with '-' is a name, never an option: refuse_live, dirname, basename and cp read ./-NAME
  [[ "$BEFORE_FILE" != -* ]] || BEFORE_FILE="./$BEFORE_FILE"; [[ "$AFTER_FILE" != -* ]] || AFTER_FILE="./$AFTER_FILE"; [[ "$DRIVER" != -* ]] || DRIVER="./$DRIVER"
  [[ -n "$OUT" ]] || die "$STAGE_MODE mode needs --out DIR (the staged copies are written to DIR/stage)"
  [[ -n "$DRIVER" ]] || die "$STAGE_MODE mode needs --driver FILE (a driver that imports the module as './<name>')"
  [[ -f "$DRIVER" && -r "$DRIVER" ]] || die "--driver not found (or not a readable file): $DRIVER"
  [[ -z "${GIT_DIR+x}${GIT_WORK_TREE+x}${GIT_INDEX_FILE+x}${GIT_OBJECT_DIRECTORY+x}${GIT_COMMON_DIR+x}${GIT_CEILING_DIRECTORIES+x}" ]] || die "GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, GIT_OBJECT_DIRECTORY, GIT_COMMON_DIR or GIT_CEILING_DIRECTORIES is set: unset it ($STAGE_MODE mode finds each repo from its path)"
  command -v git >/dev/null 2>&1 || die "$STAGE_MODE mode needs git (ref mode reads the refs; file mode checks that --before is a frozen copy)"
  if [[ -n "$REPO" ]]; then
    t=$(git -C "$REPO" rev-parse --show-toplevel 2>/dev/null) || die "--repo is not a git work tree: $REPO"
  elif [[ $STAGE_MODE == ref ]]; then
    t=$(git rev-parse --show-toplevel 2>/dev/null) || die "ref mode: the cwd is not inside a git work tree (give --repo DIR)"
  fi
  if [[ $STAGE_MODE == ref ]]; then
    [[ -n "$MODULE" ]] || die "ref mode needs --module REL (the module's path from the repo root, e.g. src/Thing.js)"
    [[ "$MODULE" != /* ]] || die "--module must be relative to the repo root, got '$MODULE'"
    case "/$MODULE/" in */./*|*/../*|*//*) die "--module must not have an empty, '.' or '..' segment, got '$MODULE'" ;; esac
    REPO="$t"
    for side in before after; do
      if [[ $side == before ]]; then ref="$BEFORE_REF"; else ref="$AFTER_REF"; fi
      [[ "$ref" != -* ]] || die "--$side-ref must not start with '-', got '$ref'"
      sha=$(git -C "$REPO" rev-parse --verify --quiet "$ref^{commit}") || die "--$side-ref: '$ref' is not a commit in $REPO (git fetch?)"
      [[ "$(git -C "$REPO" cat-file -t "$sha:$MODULE" 2>/dev/null)" == blob ]] || die "--$side-ref: $ref ($sha) has no file $MODULE"
      # the tree mode, not only the type: a tracked symlink (120000) is a blob too, and its staged text is the link target's path
      m=$(git --literal-pathspecs -C "$REPO" ls-tree "$sha" -- "$MODULE" 2>/dev/null) || m=""
      case "$m" in *$'\n'*) ;; "100644 blob "*|"100755 blob "*) m=ok ;; esac
      [[ "$m" == ok ]] || { m=${m%%[[:space:]]*}; die "--$side-ref: $MODULE at $ref is not a regular file in git (mode ${m:-none}): its staged text would not be the module"; }
      if [[ $side == before ]]; then STAGE_SHA_B="$sha"; else STAGE_SHA_A="$sha"; fi
    done
    STAGE_NAME=$(basename -- "$MODULE")
  else
    [[ -z "$MODULE" ]] || die "file mode takes no --module (the module name is --after's file name)"
    for side in before after; do
      if [[ $side == before ]]; then x="$BEFORE_FILE"; else x="$AFTER_FILE"; fi
      [[ -f "$x" && -r "$x" ]] || die "--$side not found (or not a readable file): $x"
    done
    refuse_live "$BEFORE_FILE" --before
    [[ ! "$BEFORE_FILE" -ef "$AFTER_FILE" ]] || die "--before and --after are the same file (hard link / symlink): --before must be a FROZEN copy"
    STAGE_NAME=$(basename -- "$AFTER_FILE")
    STAGE_ABS_B=$(cd -- "$(dirname -- "$BEFORE_FILE")" && pwd)/$(basename -- "$BEFORE_FILE")
    STAGE_ABS_A=$(cd -- "$(dirname -- "$AFTER_FILE")" && pwd)/$(basename -- "$AFTER_FILE")
    [[ "$STAGE_ABS_B" -ef "$BEFORE_FILE" ]] || die "--before: cannot resolve the directory of $BEFORE_FILE (a symlink before '..'?)"
    [[ "$STAGE_ABS_A" -ef "$AFTER_FILE" ]] || die "--after: cannot resolve the directory of $AFTER_FILE (a symlink before '..'?)"
  fi
  b=$(basename -- "$DRIVER")
  [[ "$STAGE_NAME" != "$b" ]] || die "the module and --driver have the same file name ($STAGE_NAME): rename the driver"
  # a case-insensitive file system (macOS, Windows) stages both under one name: refuse a pair equal up to ASCII case, on every host
  [[ "$(printf '%s' "$STAGE_NAME" | LC_ALL=C tr 'A-Z' 'a-z')" != "$(printf '%s' "$b" | LC_ALL=C tr 'A-Z' 'a-z')" ]] || die "the module and --driver have the same file name up to case ($STAGE_NAME / $b): rename the driver"
  # a non-ASCII or control byte (LC_ALL=C: [:print:] is 0x20-0x7E) can fold too (APFS: Unicode case, NFC / NFD): refuse it
  [[ "$STAGE_NAME$b" != *[![:print:]]* ]] || die "the module or --driver file name has a non-ASCII byte ($STAGE_NAME / $b): rename it"
  # a comment or a plain mention of the name must not pass: comments are stripped, then import / from / require must lead the quoted name on its line
  STAGE_IMP="./$STAGE_NAME" awk '
    BEGIN { q[1] = "\047" ENVIRON["STAGE_IMP"] "\047"; q[2] = "\"" ENVIRON["STAGE_IMP"] "\"" }
    { s = $0; o = ""
      while (s != "") {
        if (inb) { i = index(s, "*/"); if (!i) { s = ""; break }; s = substr(s, i + 2); inb = 0; continue }
        i = index(s, "/*"); j = index(s, "//")
        if (j && (!i || j < i)) { o = o substr(s, 1, j - 1); s = ""; break }
        if (!i) { o = o s; s = ""; break }
        o = o substr(s, 1, i - 1); s = substr(s, i + 2); inb = 1
      }
      for (k = 1; k <= 2; k++) { i = index(o, q[k]); if (i && substr(o, 1, i - 1) ~ /(^|[^A-Za-z0-9_$.])(import|from|require)[ \t]*\(?[ \t]*$/) found = 1 }
    }
    END { exit !found }' <"$DRIVER" || die "--driver must import './$STAGE_NAME' (the staged module beside it): $DRIVER"
  STAGE_DRIVER=$(cd -- "$(dirname -- "$DRIVER")" && pwd)/$(basename -- "$DRIVER")
  # the import check above read $DRIVER through the kernel (physical path); the copy below reads STAGE_DRIVER (bash's
  # logical join). A symlink before '..' makes them two files (a decoy driver would be staged): refuse unless they are one
  [[ "$STAGE_DRIVER" -ef "$DRIVER" ]] || die "--driver: cannot resolve the directory of $DRIVER (a symlink before '..'?)"
  # the resolved names the head prints (before / after / driver lines): a newline or a CR would forge report lines (G-X6)
  nl_refuse "--before / --after / --driver (resolved)" "$STAGE_ABS_B" "$STAGE_ABS_A" "$STAGE_DRIVER"
  [[ ! -L "$OUT/stage" ]] || die "--out: $OUT/stage is a symlink (refused: the writes would follow it)"
  # an unreadable or unsearchable DIR/stage reads as empty to ls -A (its error is hidden), and an unwritable one fails only
  # in stage_write, after the first spawns and DIR/raw writes: refuse both here, before any spawn or write
  # (the same for an existing DIR that is not writable or not searchable: its new DIR/stage fails in stage_write)
  { [[ ! -e "$OUT/stage" ]] || { [[ -r "$OUT/stage" && -w "$OUT/stage" && -x "$OUT/stage" ]] && [[ -z "$(ls -A "$OUT/stage" 2>/dev/null)" ]]; }; } || die "--out: $OUT/stage is not empty (give a new or empty DIR)"
  [[ -e "$OUT/stage" || ! -e "$OUT" || ( -w "$OUT" && -x "$OUT" ) ]] \
    || die "--out: cannot create $OUT/stage ($OUT is not writable)"
}
stage_write() { # OUT/stage/<side>: that side's module as STAGE_NAME plus the driver; set DRV_B DRV_A STAGE_SAME DESC_*
  local side dir b x
  b=$(basename -- "$STAGE_DRIVER")
  mkdir -p -- "$OUT/stage" 2>/dev/null && mkdir -- "$OUT/stage/before" "$OUT/stage/after" 2>/dev/null \
    || die "--out: cannot create $OUT/stage/before and $OUT/stage/after"
  for side in before after; do
    dir="$OUT/stage/$side"
    if [[ $STAGE_MODE == ref ]]; then
      if [[ $side == before ]]; then x="$STAGE_SHA_B"; else x="$STAGE_SHA_A"; fi
      git -C "$REPO" cat-file blob "$x:$MODULE" >"$dir/$STAGE_NAME" || die "cannot read $MODULE at $x"   # plumbing: no textconv
    else
      if [[ $side == before ]]; then x="$BEFORE_FILE"; else x="$AFTER_FILE"; fi
      cp -- "$x" "$dir/$STAGE_NAME" || die "cannot copy $x"   # the copy IS the freeze: later edits to $x cannot leak in
    fi
    cp -- "$STAGE_DRIVER" "$dir/$b" || die "cannot copy $STAGE_DRIVER"
    # the belt (stage_check refuses every fold it knows): a file system that still maps the two names to one file
    [[ ! "$dir/$STAGE_NAME" -ef "$dir/$b" ]] || die "the staged module and driver are the same file on this file system (case / Unicode fold: $STAGE_NAME / $b): rename the driver"
  done
  DRV_B="$OUT/stage/before/$b"; DRV_A="$OUT/stage/after/$b"
  if cmp -s "$OUT/stage/before/$STAGE_NAME" "$OUT/stage/after/$STAGE_NAME"; then STAGE_SAME=1; else STAGE_SAME=0; fi
  if [[ $STAGE_MODE == ref ]]; then
    DESC_B="$BEFORE_REF @ ${STAGE_SHA_B:0:12}  $MODULE  sha256/8 $(sha8 "$OUT/stage/before/$STAGE_NAME")"
    DESC_A="$AFTER_REF @ ${STAGE_SHA_A:0:12}  $MODULE  sha256/8 $(sha8 "$OUT/stage/after/$STAGE_NAME")"
  else
    DESC_B="$STAGE_ABS_B  sha256/8 $(sha8 "$OUT/stage/before/$STAGE_NAME")"
    DESC_A="$STAGE_ABS_A  sha256/8 $(sha8 "$OUT/stage/after/$STAGE_NAME")"
  fi
  DESC_D="$STAGE_DRIVER  sha256/8 $(sha8 "$DRV_B")"
}

# ---------------------------------------------------------------------------------------------
# state, _sig, the EXIT chain (cold)
# ---------------------------------------------------------------------------------------------
REPORT=/dev/null   # say / die: the runner has no report file
WORK=""; SIG_PGID=""; SIG_WPID=""; SIG_HOLD=""; SIG_PEND=""; ST_D=""; STAGE_DIR=""
TOOL_NAMES="allocation-diff bytecode-budget code-size-diff deopt-diff ic-diff inlining-budget-diff shape-diff"
US=$'\037'
# sr_cleanup: the cleanup-trap hook (EXIT and _sig). STAGE_DIR = the BASE/<name>/stage this invocation made and has
# not removed yet (never a stage it found: that one is refused in pass 1). ST_D = the --self-test directory
sr_cleanup() {
  [[ -z "$STAGE_DIR" || ! -d "$STAGE_DIR" ]] || rm -rf -- "$STAGE_DIR"
  [[ -z "$WORK" || ! -d "$WORK" ]] || rm -rf -- "$WORK"
  [[ -z "$ST_D" || ! -d "$ST_D" ]] || { st_reap; rm -rf -- "$ST_D"; }
}
# _sig: lib/prologue.sh's, plus the SIGKILL of the watchdog / tool process groups and the WORK removal. F-CI-S13:
# from its first kill to its last wait the real stderr waits on fd 9 (as around a spawn; a runner with fd 2 closed
# takes the two `||` arms). bash >= 5 writes the notice of a job this handler killed ("line N: PID Killed ...") to
# fd 2 when it forks a later $( ), and that line is not the runner's: every $( ) in between runs on /dev/null. The
# first exec stays BELOW the SIG_HOLD guard: above it, a held signal would overwrite the fd 9 of the spawn window
# QUIT, USR1, USR2 and ALRM come here too: lib's sig_arm keeps INT / TERM / HUP, the other four are armed on the
# line after the sr_exit_chain call, the first point where this _sig and the EXIT chain both exist. Untrapped, one
# of them ended the runner at once (bash >= 5 just ignores QUIT) and left the tool's group and the watchdog running
_sig() {
  [[ -z "$FINAL" ]] || return 0
  [[ -z "$SIG_HOLD" ]] || { [[ -n "$SIG_PEND" ]] || SIG_PEND=$1; return 0; }
  trap '' INT TERM HUP QUIT USR1 USR2 ALRM
  exec 9>&2 2>/dev/null || exec 9>&- 2>/dev/null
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
  exec 2>&9 9>&- || exec 2>&-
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
trap '_sig QUIT' QUIT; trap '_sig USR1' USR1; trap '_sig USR2' USR2; trap '_sig ALRM' ALRM

# ---------------------------------------------------------------------------------------------
# options (every check below runs before any spawn, mkdir or write)
# ---------------------------------------------------------------------------------------------
TOOLS=""; BASE=""; TMO=600; NODE_ARG="${NODE:-node}"; ONLY=""; SELFTEST=0; POS=(); GOTOPT=" "
# the staged form (lib/stage.sh reads these eight and POS): the four options, then what pass 1 sets per staged pair
BEFORE_REF=""; AFTER_REF=""; BEFORE_FILE=""; AFTER_FILE=""; MODULE=""; DRIVER=""; REPO=""; OUT=""
OPTS="--tools --baseline --timeout --node --only --self-test --help --before-ref --after-ref --before --after"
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
    --self-test)
      [[ $EQ -eq 0 ]] || die "$a takes no value"
      [[ $SELFTEST -eq 0 ]] || die "$a given twice"
      SELFTEST=1 ;;
    --tools|--baseline|--timeout|--node|--only|--before-ref|--after-ref|--before|--after)
      [[ "$GOTOPT" != *" $a "* ]] || die "$a given twice"
      GOTOPT="$GOTOPT $a "
      if [[ $EQ -eq 0 ]] && ! need "$@"; then shift; fi
      nl_refuse "$a" "$v"
      [[ -n "$v" ]] || die "$a needs a non-empty value"
      case "$a" in
        --tools) TOOLS="$v" ;; --baseline) BASE="$v" ;; --timeout) TMO="$v" ;; --node) NODE_ARG="$v" ;;
        --only) ONLY="$v" ;; --before-ref) BEFORE_REF="$v" ;; --after-ref) AFTER_REF="$v" ;;
        --before) BEFORE_FILE="$v" ;; --after) AFTER_FILE="$v" ;;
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
ST_ENV=(); ST_CWD=""; ST_LK=""   # the two hooks of st_run0; the entry a mode row has locked (st_lock)
# st_fake: the text of every fake <tool>.sh. It appends one block per spawn to ../led (argv one per line, ME, TMPDIR,
# stdin, the --out directory as found, its pid), makes its --out directory as a tool does, then replays
# ../ctl/<tool>.{out,err,rc}. ../ctl/<tool>.mode: grand = a grandchild `sleep 300`, then wait; grandterm = the same
# with TERM ignored; termsame = on TERM print the canned stdout and exit 0. Those three FIRST (before the stdin read
# and the ledger block) set their TERM trap, start the grandchild and log "<pid> <pgid>" for themselves and for the
# grandchild in ../pids; then the ledger block, --out and the hook run as for every fake, then they wait.
# ../ctl/<tool>.hook, when there, is sourced after the ledger block with $q / $p = the last two arguments (the two
# drivers): a staged row copies the stage aside there, while it exists
st_fake() {
  cat <<'ST_FAKE'
#!/bin/bash
t=${0##*/}; t=${t%.sh}; D=${0%/*}/..; c=$D/ctl/$t; o=""; p=""; q=""; m=plain
[ ! -f "$c.mode" ] || IFS= read -r m <"$c.mode"
case $m in
  grand|grandterm|termsame)
    g=$(ps -o pgid= -p $$ | tr -d ' ')
    [ "$m" != grandterm ] || trap '' TERM
    [ "$m" != termsame ] || trap 'cat "$c.out"; exit 0' TERM
    sleep 300 &
    printf '%s %s\n%s %s\n' "$$" "$g" "$!" "$g" >>"$D/pids" ;;
esac
if IFS= read -r -t 2 s || [ -n "$s" ]; then s=data; else s=eof; fi
{
  printf '== %s\n' "$t"
  for x in "$@"; do
    printf 'arg %s\n' "$x"
    [ "$p" != --out ] || o=$x
    q=$p; p=$x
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
[ ! -f "$c.hook" ] || . "$c.hook"
case $m in
  grand|grandterm|termsame)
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
st_spair() { # name conf [module file name]: one staged pair -- driver.mjs importing './M.js' (or that name) + lite.conf
  local p="$ST_D/pkg/bench/lite/$1"
  mkdir -p -- "$p"
  printf "import { v } from './%s';\n" "${3:-M.js}" >"$p/driver.mjs"
  printf '%s' "$2" >"$p/lite.conf"
}
st_sp() { st_pkg; rm -rf -- "$ST_D/aside"; }   # st_pkg, and no stage copy of an earlier row
st_hook() { printf '%s\n' "$2" >"$ST_D/ctl/$1.hook"; }   # tool text: what that fake sources (see st_fake)
st_ntxt() { printf '%s' "$(($(ls "$ST_D/base/$1"/*.txt 2>/dev/null | wc -l)))"; }   # name: its baseline *.txt files
# tg: every git call of this self-test (the private repository of the staged rows): no editor, no global / system
# config, no hooks, no signing, the six GIT_* variables stage_check refuses unset
tg() {
  env -u GIT_EDITOR -u EDITOR -u VISUAL -u GIT_DIR -u GIT_WORK_TREE -u GIT_INDEX_FILE -u GIT_OBJECT_DIRECTORY \
    -u GIT_COMMON_DIR -u GIT_CEILING_DIRECTORIES GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 \
    git -c core.hooksPath=/dev/null -c core.editor=false -c commit.gpgSign=false -c tag.gpgSign=false \
    -c user.name=self-test -c user.email=self-test@example.invalid "$@"
}
st_ok() { OKT="head line"$'\n\n'"${2:-body line}"$'\n\n'"VERDICT $1"$'\n'; }   # word [body]: OKT = a conforming report
# st_run0 args...: one runner invocation; R_RC, $ST_D/r.out, $ST_D/r.err. The runner gets a private TMPDIR, an exported
# ME and a stdin that carries data (it must keep both from every tool). st_run: the same over the fixture of st_pkg
# Two hooks, each for the NEXT invocation only (both are emptied on the way out, so no later row gets one it did not
# ask for). ST_ENV: more words for the `env` line, after PATH= (a row can so replace PATH itself). ST_CWD: the
# directory the runner starts in, entered in a subshell (this shell never leaves its cwd); a cd that fails leaves
# its message in r.err and a non-zero R_RC, so the row reads as a FAIL
st_run0() {
  R_RC=0
  if [[ -z "$ST_CWD" ]]; then
    env TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_PATH" ${ST_ENV[@]+"${ST_ENV[@]}"} "$BASH" "$SELF" "$@" \
      >"$ST_D/r.out" 2>"$ST_D/r.err" <"$ST_D/stdin.txt" || R_RC=$?
  else
    ( cd -- "$ST_CWD" && exec env TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_PATH" ${ST_ENV[@]+"${ST_ENV[@]}"} \
        "$BASH" "$SELF" "$@" ) >"$ST_D/r.out" 2>"$ST_D/r.err" <"$ST_D/stdin.txt" || R_RC=$?
  fi
  ST_ENV=(); ST_CWD=""
}
st_run() { st_run0 --tools "$ST_D/tools" --node "$ST_D/node" --baseline "$ST_D/base" ${1+"$@"} "$ST_D/pkg"; }
# st_live pid: 0 iff the pid answers kill -0 AND ps shows it in a state other than Z. kill -0 answers for a zombie
# too, and a killed orphan stays one until its new parent reaps it (later still on a loaded host); an empty ps answer
# is unmeasured: live while the pid still answers kill -0
st_live() {
  local s
  kill -0 "$1" 2>/dev/null || return 1
  s=$(ps -o stat= -p "$1" 2>/dev/null) || s=""
  s=${s// /}
  [[ -n $s ]] || { kill -0 "$1" 2>/dev/null; return; }
  [[ $s != Z* ]]
}
# st_reap: SIGKILL by pid what the fakes of a timeout row left ($ST_D/pids), a pid only while it is still in the
# process group it logged (a recycled pid is never touched). ST_ALIVE = how many were still there (st_live), ST_LEFT
# their command names. Pass 1 STOPs every verified pid, pass 2 KILLs them: a ledger process must not act on a
# sibling's death (killed one by one, the watchdog subshell whose sleep died first ran on, into a `sleep 3` of its own
# that no ledger line named). st_dead: the same after waiting up to ~3 s for those pids to leave the process table
# (a killed orphan is reaped a moment later)
# st_reap first gives back the mode a row still holds (st_unlock): sr_cleanup calls it just before its rm -rf of
# ST_D, and rm cannot empty a directory this uid may not read -- a self-test that ends between a row's st_lock and
# its st_unlock would leave that directory behind
st_reap() {
  local p g c ks=()
  st_unlock
  ST_ALIVE=0; ST_LEFT=""
  [[ -f "$ST_D/pids" ]] || return 0
  while read -r p g; do
    case "$p$g" in ''|*[!0-9]*) continue ;; esac
    st_live "$p" || continue
    ST_ALIVE=$((ST_ALIVE + 1))
    c=$(ps -o comm= -p "$p" 2>/dev/null) || c=""
    c=${c##*/}; ST_LEFT="${ST_LEFT:+$ST_LEFT }${c:-?}"
    [[ "$(ps -o pgid= -p "$p" 2>/dev/null | tr -d ' ')" != "$g" ]] || { kill -STOP "$p" 2>/dev/null || true; ks+=("$p"); }
  done <"$ST_D/pids"
  for p in ${ks[@]+"${ks[@]}"}; do kill -KILL "$p" 2>/dev/null || true; done
  rm -f -- "$ST_D/pids"
}
st_dead() {
  local p g k=0 any=1
  while [[ $any -eq 1 && $k -lt 30 && -f "$ST_D/pids" ]]; do
    any=0
    while read -r p g; do
      case "$p" in ''|*[!0-9]*) continue ;; esac
      ! st_live "$p" || any=1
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
# The mode rows: a fixture entry (a directory or a file) gets a mode that keeps this uid out of it.
# st_lock mode path / st_unlock: ST_LK names the entry from before the chmod until the owner's bits are back. A row
# calls st_unlock straight after its run, before its check and before the next st_pkg (which must empty the fixture).
# Whether the mode BINDS is read by the row while it is planted (y / n): uid 0 passes every mode, so there the engine
# takes another path and the row cannot be judged. st_nb label: the row of a mode that did not bind -- uid 0: its
# `ok`, marked as not run (every uid prints the same number of checks); any other uid: a FAIL, the fixture is not
# what the row says. st_mref / st_mchk bound ...: st_ref / st_check when it bound, else st_nb under the same label
st_lock() { ST_LK=$2; chmod "$1" "$2" 2>/dev/null || true; }
st_unlock() { [[ -z "$ST_LK" ]] || chmod u+rwx "$ST_LK" 2>/dev/null || true; ST_LK=""; }
st_nb() {
  if [[ $EUID -eq 0 ]]; then st_check "$1 (not run: uid 0)" "" ""
  else st_check "$1" "fixture: the mode did not bind" "a mode that keeps uid $EUID out"; fi
}
st_mref() { if [[ $1 == y ]]; then st_ref "$2" "$3" "$4"; else st_nb "$2 $3 -> refused, nothing spawned or made"; fi; }
st_mchk() { if [[ $1 == y ]]; then st_check "$2" "$3" "$4"; else st_nb "$2"; fi; }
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
# st_to id label mode exit bound: `--timeout 3` against a fake that outlives it (ASSERTION 4); wall by $SECONDS
st_to() {
  local g t0 b="over $5 s" np w="timed out after 3 s (tool process group killed)"
  st_pkg; st_pair a "$ST_G"; st_ok SAME; st_tool deopt-diff 0 "$OKT" "" "$3"
  t0=$SECONDS; st_run --timeout 3
  [[ $((SECONDS - t0)) -gt $5 ]] || b="within $5 s"
  np=$(st_count '' "$ST_D/pids"); st_dead
  g="exit $R_RC|$(st_line)|$b|ledger pids $np, alive $ST_ALIVE"
  g="$g|job notices on stderr $(st_count 'Terminated|Killed|^\[[0-9]+\]' "$ST_D/r.err")|tmp $(st_tmpn)"
  w="exit 2|a deopt-diff: VERDICT NO-VERDICT (exit $4), $w$ST_KEPT|within $5 s"
  st_check "$1 $2" "$g" "$w|ledger pids 2, alive 0|job notices on stderr 0|tmp 0"
}
# st_dd stdout: the fixture of the rows U01 - U03 (a symlink before '..'): st_pkg with pair a and a deopt-diff fake
# that replays stdout, a copy of that package as real/pkg, an EMPTY real/tools, and the link l -> real/sub
st_dd() {
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$1"
  rm -rf -- "$ST_D/real" "$ST_D/l"; mkdir -p -- "$ST_D/real/sub" "$ST_D/real/tools"
  cp -R -- "$ST_D/pkg" "$ST_D/real/pkg" 2>/dev/null || true
  ln -s real/sub "$ST_D/l" 2>/dev/null || true
}
# st_bw: the check value of the rows W01 - W08: exit code, stderr, the run and summary lines of stdout, the counts
st_bw() {
  printf 'exit %s|%s%sspawns %s, stdout lines %s, tmp %s' "$R_RC" "$(st_flat "$ST_D/r.err")" \
    "$({ grep -E ' deopt-diff: |^suite-run: ' "$ST_D/r.out" || true; } | tr '\n' '|')" \
    "$(st_count '^== ' "$ST_D/led")" "$(st_count '' "$ST_D/r.out")" "$(st_tmpn)"
}
self_test() {
  local x t l w g a b seq bad wk nw same moved rmb mvb B RL S D N NV VN NC RN CM L
  local k np sr=0 H1="" H2="" X1 X2 XD TOP="" T7 BA LL SM DM NT AS SB SA SA1 SDV RF VP slb rd MR MS
  # no GIT_* repository variable in this shell or below it (stage_check refuses the six, and the runner invocations
  # of the staged rows inherit this shell's environment), and no global / system git config
  unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_COMMON_DIR GIT_CEILING_DIRECTORIES
  export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
  # ST_D is assigned by the mktemp command itself: a trap runs between commands, so no signal can find the directory
  # made and ST_D still empty (sr_cleanup removes a relative ST_D too: this shell never leaves its cwd)
  ST_D=$(mktemp -d "${TMPDIR:-/tmp}/sr-st.XXXXXX" 2>/dev/null) || ST_D=""
  x=$ST_D
  if [[ -n $x ]]; then
    [[ $x == /* ]] || x="$PWD/$x"
    x=$(cd -- "$x" 2>/dev/null && pwd) || x=""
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
  # R17 (F-S6): the inner TMPDIR does not exist, so a runner that accepted the pair would stop at its own S00
  st_pkg; R_RC=0
  env TMPDIR="$ST_D/no-such-dir" "$BASH" "$SELF" --self-test --self-test >"$ST_D/r.out" 2>"$ST_D/r.err" </dev/null \
    || R_RC=$?
  st_ref R17 "--self-test twice" "--self-test given twice"
  st_r R18 "an unknown key that module starts with: the hint names module" "${ST_G}modul=src/M.js"$'\n' \
    "a: lite.conf line 3: unknown key 'modul' (did you mean module?)"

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
  st_to P01 "--timeout 3 vs a fake waiting on a grandchild sleep 300 -> timed out, both pids dead" grand 143 8
  st_to P02 "--timeout 3 vs a TERM-ignoring fake -> timed out, both pids dead after the KILL" grandterm 137 12
  st_to P03 "--timeout 3 vs a fake that prints VERDICT SAME on TERM and exits 0 -> still timed out" termsame 0 8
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
  st_check "J02 five runs: the runner's own stderr is empty (no line of a set -m fork reaches it)" \
    "exit $R_RC|stderr bytes $(($(wc -c <"$ST_D/r.err")))" "exit 0|stderr bytes 0"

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

  # J03 - J05 (Q-LR5S-WDFD): the runner keeps its stderr on fd 9 around each spawn, and both forks close it. A PATH
  # shim for sleep logs "<pid> <pgid>" for itself and for its parent in the pid ledger, then "sleep <arg>: fd 9 open"
  # or "... closed" in fd9.led, and execs the real sleep: the watchdog's `sleep <--timeout>` shows what the watchdog
  # subshell held, and the ledger is how J04 finds, and ends by pid, what a SIGKILLed runner left. The runners of
  # J03 / J04 start with fd 9 closed: an fd 9 in a tool or in the watchdog can then only be the runner's own
  slb=$(command -v sleep 2>/dev/null) || slb=""
  a="no absolute sleep on PATH"; b=$a
  if [[ "$slb" == /* ]]; then
    mkdir -p -- "$ST_D/shim9"
    {
      echo '#!/bin/sh'
      echo 'if ( : >&9 ) 2>/dev/null; then f=open; else f=closed; fi'
      echo 'a=$(ps -o pgid= -p $$ | tr -d " "); b=$(ps -o pgid= -p $PPID | tr -d " ")'
      echo 'echo "$$ $a" >>"${0%/*}/../pids"; echo "$PPID $b" >>"${0%/*}/../pids"'
      echo 'echo "sleep $1: fd 9 $f" >>"${0%/*}/../fd9.led"'
      printf 'exec %q "$@"\n' "$slb"
    } >"$ST_D/shim9/sleep"
    chmod +x "$ST_D/shim9/sleep"
    # J03: the fake logs its own fd 9, then waits (bounded) until the watchdog's sleep 77 has logged
    st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"; rm -f -- "$ST_D/fd9.led"
    w='if ( : >&9 ) 2>/dev/null; then echo "fd9 open"; else echo "fd9 closed"; fi >>"$D/led"; k=0'
    x='while ! grep -q "^sleep 77: " "$D/fd9.led" 2>/dev/null && [ "$k" -lt 50 ]; do sleep 0.1; k=$((k + 1)); done'
    st_hook deopt-diff "$w"$'\n'"$x"
    ST_PATH="$ST_D/shim9:$PATH"; st_run --timeout 77 9>&-; ST_PATH=$PATH
    st_dead
    a="exit $R_RC|the tool: $(st_led '^fd9 ')the watchdog's sleep: "
    a="$a$(grep '^sleep 77: ' "$ST_D/fd9.led" 2>/dev/null | tr '\n' '|' || true)"
    a="${a}open in any sleep $(st_count ' fd 9 open$' "$ST_D/fd9.led")|alive $ST_ALIVE"
    # J04: the runner's stderr is a FIFO with a reader; SIGKILL to the runner pid while a tool runs. Nobody is left to
    # run the kill lines, so the tool group and the watchdog live on: the reader must get EOF all the same (2 s, a
    # bounded poll). The self-test shell never opens the FIFO itself; both openers are background jobs it ends by pid
    st_pkg; st_pair a "$ST_G"; st_ok SAME; st_tool deopt-diff 0 "$OKT" "" grand
    rm -f -- "$ST_D/fd9.led" "$ST_D/efifo"; b="no mkfifo"
    if mkfifo "$ST_D/efifo" 2>/dev/null; then
      cat "$ST_D/efifo" >"$ST_D/r.err" 2>/dev/null </dev/null &
      rd=$!
      TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_D/shim9:$PATH" "$BASH" "$SELF" --tools "$ST_D/tools" --node "$ST_D/node" \
        --baseline "$ST_D/base" --timeout 8 "$ST_D/pkg" >"$ST_D/r.out" 2>"$ST_D/efifo" <"$ST_D/stdin.txt" 9>&- &
      x=$!; k=0
      while [[ $k -lt 100 && $(st_count '^sleep (8|300): ' "$ST_D/fd9.led") -lt 2 ]]; do sleep 0.1; k=$((k + 1)); done
      b="the tool and the watchdog run"
      [[ $(st_count '^sleep (8|300): ' "$ST_D/fd9.led") -eq 2 ]] || b="the tool or the watchdog never started"
      kill -KILL "$x" 2>/dev/null || true
      R_RC=0; wait "$x" 2>/dev/null || R_RC=$?
      k=0
      while kill -0 "$rd" 2>/dev/null && [[ $k -lt 20 ]]; do sleep 0.1; k=$((k + 1)); done
      if kill -0 "$rd" 2>/dev/null; then b="$b|exit $R_RC|no EOF on the runner's stderr within 2 s"
      else b="$b|exit $R_RC|EOF on the runner's stderr within 2 s"; fi
      # what the killed runner left (the tool, its sleep 300, the watchdog subshell, its sleep 8): ended by ledger pid
      cp -- "$ST_D/pids" "$ST_D/pids.k" 2>/dev/null || true
      st_reap; np=none; [[ $ST_ALIVE -eq 0 ]] || np=some
      [[ ! -f "$ST_D/pids.k" ]] || mv -f -- "$ST_D/pids.k" "$ST_D/pids"
      st_dead
      kill -KILL "$rd" 2>/dev/null || true
      wait "$rd" 2>/dev/null || true
      b="$b|stderr bytes $(($(wc -c <"$ST_D/r.err")))|orphans ended by ledger pid: $np, left $ST_ALIVE"
      [[ $ST_ALIVE -eq 0 ]] || b="$b ($ST_LEFT)"
      rm -f -- "$ST_D/efifo"
    fi
  fi
  st_check "J03 fd 9 (the runner's stderr around a spawn) is closed in the tool and in the watchdog subshell" "$a" \
    "exit 0|the tool: fd9 closed|the watchdog's sleep: sleep 77: fd 9 closed|open in any sleep 0|alive 0"
  w="the tool and the watchdog run|exit 137|EOF on the runner's stderr within 2 s|stderr bytes 0"
  st_check "J04 SIGKILL to the runner while a tool runs: a reader of the runner's stderr gets EOF within 2 s" "$b" \
    "$w|orphans ended by ledger pid: some, left 0"
  # J05: a runner started with fd 2 CLOSED has no stderr to keep on fd 9: it must run as it does with one
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"; R_RC=0
  TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_PATH" "$BASH" "$SELF" --tools "$ST_D/tools" --node "$ST_D/node" \
    --baseline "$ST_D/base" "$ST_D/pkg" >"$ST_D/r.out" 2>&- <"$ST_D/stdin.txt" || R_RC=$?
  w="a deopt-diff: VERDICT SAME (exit 0), new baseline|suite-run: 1 run(s) over 1 pair(s): 1 SAME, 0 DIFF, 0 NO-VERDICT"
  st_check "J05 a runner started with fd 2 closed (2>&-) runs as it does with a stderr: exit 0, VERDICT SAME" \
    "exit $R_RC|$(st_flat "$ST_D/r.out")tmp $(st_tmpn)" "exit 0|$w|VERDICT SAME|tmp 0"
  # J06 (F-CI-S13): SIGTERM while a tool runs, with the runner's `kill` slowed from OUTSIDE: an exported function
  # that runs the builtin, logs the call and then pauses 0.2 s in a command substitution. The pause lets bash reap
  # the job it just killed, so the handler's next substitution is where bash >= 5 writes that job's notice
  # ("line N: PID Killed ..."). The whole stderr of the RUNNER is pinned: its own two lines and nothing else. bash
  # 3.2 writes no notice there (the row is a control on it); "the slowed kill ran" shows the instrument was in place
  st_pkg; st_pair a "$ST_G"; st_ok SAME; st_tool deopt-diff 0 "$OKT" "" grand; rm -f -- "$ST_D/kill.led"
  (
    kill() { local r=0; builtin kill "$@" || r=$?; printf 'k\n' >>"$SR_KLED"; : "$(sleep 0.2)"; return "$r"; }
    export -f kill
    export SR_KLED="$ST_D/kill.led" TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_PATH"
    exec "$BASH" "$SELF" --tools "$ST_D/tools" --node "$ST_D/node" --baseline "$ST_D/base" "$ST_D/pkg"
  ) >"$ST_D/r.out" 2>"$ST_D/r.err" <"$ST_D/stdin.txt" &
  x=$!; k=0
  while [[ ! -s "$ST_D/pids" && $k -lt 100 ]]; do sleep 0.1; k=$((k + 1)); done
  g="the fake never started"; [[ ! -s "$ST_D/pids" ]] || g="the tool runs"
  kill -TERM "$x" 2>/dev/null || true
  R_RC=0; wait "$x" 2>/dev/null || R_RC=$?
  st_dead
  b=no; [[ ! -s "$ST_D/kill.led" ]] || b=yes
  g="$g|the slowed kill ran: $b|exit $R_RC|$(st_flat "$ST_D/r.err")alive $ST_ALIVE|tmp $(st_tmpn)"
  rm -f -- "$ST_D/kill.led"
  w="the tool runs|the slowed kill ran: yes|exit 2|suite-run: interrupted (SIGTERM)|VERDICT NO-VERDICT"
  st_check "J06 SIGTERM to a runner whose kill is slowed from outside: its stderr is its two lines, no job notice" \
    "$g" "$w|alive 0|tmp 0"
  # J07 (Q-LR6P-BINTOOLS (a)): with no --tools the tools directory is the PHYSICAL directory of this script, its own
  # symlink chain followed. The runner starts as lb/suite-run -> d/suite-run.sh with d -> ../rt (an npm .bin link
  # behind a symlinked directory); rt/ holds a COPY of this script beside one fake (a chain that ended at $SELF would
  # reach the real tools) and is a direct child of the private directory, where the fake looks for its ledger. The
  # fake logs the $0 it ran as. ln / cp / cd failures leave the row to FAIL: they never end the self-test
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  rm -rf -- "$ST_D/rt" "$ST_D/lb"; mkdir -p -- "$ST_D/rt" "$ST_D/lb"
  cp -- "$SELF" "$ST_D/rt/suite-run.sh" 2>/dev/null || true
  cp -- "$ST_D/tools/deopt-diff.sh" "$ST_D/rt/deopt-diff.sh" 2>/dev/null || true
  ln -s ../rt "$ST_D/lb/d" 2>/dev/null || true
  ln -s d/suite-run.sh "$ST_D/lb/suite-run" 2>/dev/null || true
  st_hook deopt-diff 'echo "ran as $0" >>"$D/led"'
  a=$(cd -P -- "$ST_D/rt" 2>/dev/null && pwd -P) || a="no rt"
  R_RC=0
  env TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_PATH" "$BASH" "$ST_D/lb/suite-run" --node "$ST_D/node" \
    --baseline "$ST_D/base" "$ST_D/pkg" >"$ST_D/r.out" 2>"$ST_D/r.err" <"$ST_D/stdin.txt" || R_RC=$?
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.err" || true)|$(st_led '^ran as ')"
  g="${g}spawns $(st_count '^== ' "$ST_D/led")|tmp $(st_tmpn)"
  rm -rf -- "$ST_D/rt" "$ST_D/lb"
  st_check "J07 no --tools, the runner started through a symlink chain: the tools come from its physical directory" \
    "$g" "exit 0|a deopt-diff: VERDICT SAME (exit 0), new baseline||ran as $a/deopt-diff.sh|spawns 1|tmp 0"
  # J08 (Q-LR7E-NLROWS (a), the reviewer's a10): with no --tools, a newline INSIDE the name of this script's directory
  # is refused before anything runs, as in every other name the runner prints (G-X6). J07's form: a copy of this
  # script beside one fake, in "nl<NL>x". The old engine took that directory and ran its fake (exit 0, VERDICT SAME)
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  a="$ST_D/nl"$'\n'"x"; rm -rf -- "$a"; mkdir -p -- "$a" 2>/dev/null || true
  cp -- "$SELF" "$a/suite-run.sh" 2>/dev/null || true
  cp -- "$ST_D/tools/deopt-diff.sh" "$a/deopt-diff.sh" 2>/dev/null || true
  st_hook deopt-diff 'echo "ran as $0" >>"$D/led"'
  R_RC=0
  env TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_PATH" "$BASH" "$a/suite-run.sh" --node "$ST_D/node" \
    --baseline "$ST_D/base" "$ST_D/pkg" >"$ST_D/r.out" 2>"$ST_D/r.err" <"$ST_D/stdin.txt" || R_RC=$?
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.err" || true)|$(st_led '^ran as ')"
  g="${g}spawns $(st_count '^== ' "$ST_D/led")|tmp $(st_tmpn)"
  rm -rf -- "$a"
  w="suite-run: the default --tools (the directory of this script)"
  st_check "J08 no --tools, the script in a directory with a newline in its name: refused, nothing spawned" \
    "$g" "exit 2||$w: a newline or a CR is not allowed (it would forge report lines)|spawns 0|tmp 0"
  # J09 (Q-LR7E-NLROWS (a), the reviewer's a11): the runner starts as dl/suite-run.sh with dl -> "X<NL>", a directory
  # whose PHYSICAL name ENDS in a newline. `pwd -P` in a $( ) drops that newline and names the sibling X, which holds
  # only a decoy fake. The old engine kept the logical name and ran the fake through the link (exit 0); an engine
  # with `pwd -P` and no `ABS -ef TOOLS` test runs the decoy: a name that cannot be kept is refused, never replaced
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  a="$ST_D/X"$'\n'; rm -rf -- "$ST_D/dl" "$a" "$ST_D/X"; mkdir -p -- "$a" "$ST_D/X" 2>/dev/null || true
  cp -- "$SELF" "$a/suite-run.sh" 2>/dev/null || true
  cp -- "$ST_D/tools/deopt-diff.sh" "$a/deopt-diff.sh" 2>/dev/null || true
  cp -- "$ST_D/tools/deopt-diff.sh" "$ST_D/X/deopt-diff.sh" 2>/dev/null || true
  ln -s "X"$'\n' "$ST_D/dl" 2>/dev/null || true
  st_hook deopt-diff 'echo "ran as $0" >>"$D/led"'
  R_RC=0
  env TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_PATH" "$BASH" "$ST_D/dl/suite-run.sh" --node "$ST_D/node" \
    --baseline "$ST_D/base" "$ST_D/pkg" >"$ST_D/r.out" 2>"$ST_D/r.err" <"$ST_D/stdin.txt" || R_RC=$?
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.err" || true)|$(st_led '^ran as ')"
  g="${g}spawns $(st_count '^== ' "$ST_D/led")|tmp $(st_tmpn)"
  rm -rf -- "$ST_D/dl" "$a" "$ST_D/X"
  st_check "J09 no --tools, a symlinked directory whose physical name ends in a newline: refused, the decoy not run" \
    "$g" "exit 2||$w: cannot name it (give --tools DIR)|spawns 0|tmp 0"
  # J10 (Q-LR7E-SELFNL (a), the reviewer's d1): the runner starts DIRECTLY as "X<NL>"/suite-run.sh. SELF was built in
  # a $( ), which dropped the newline: it names X/suite-run.sh (another copy) beside the decoy fake of the sibling X.
  # The old engine took SELF's directory and ran the decoy (exit 0, "ran as .../X/deopt-diff.sh"); `SELF -ef $0` refuses
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  a="$ST_D/X"$'\n'; rm -rf -- "$a" "$ST_D/X"; mkdir -p -- "$a" "$ST_D/X" 2>/dev/null || true
  cp -- "$SELF" "$a/suite-run.sh" 2>/dev/null || true
  cp -- "$ST_D/tools/deopt-diff.sh" "$a/deopt-diff.sh" 2>/dev/null || true
  cp -- "$ST_D/tools/deopt-diff.sh" "$ST_D/X/deopt-diff.sh" 2>/dev/null || true
  cp -- "$SELF" "$ST_D/X/suite-run.sh" 2>/dev/null || true
  st_hook deopt-diff 'echo "ran as $0" >>"$D/led"'
  R_RC=0
  env TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_PATH" "$BASH" "$a/suite-run.sh" --node "$ST_D/node" \
    --baseline "$ST_D/base" "$ST_D/pkg" >"$ST_D/r.out" 2>"$ST_D/r.err" <"$ST_D/stdin.txt" || R_RC=$?
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.err" || true)|$(st_led '^ran as ')"
  g="${g}spawns $(st_count '^== ' "$ST_D/led")|tmp $(st_tmpn)"
  rm -rf -- "$a" "$ST_D/X"
  st_check "J10 no --tools, the runner started directly from a directory whose name ends in a newline: refused" \
    "$g" "exit 2||$w: cannot name it (give --tools DIR)|spawns 0|tmp 0"
  # J11 (Q-LR7E-LINKNL (a), the reviewer's d3): the runner starts as yl/lnk with yl -> "ya<NL>" and "ya<NL>"/lnk ->
  # suite-run.sh. resolve_links joins that link onto a `pwd -P` built in a $( ), which drops the newline: the chain
  # ends at ya/suite-run.sh (another copy) beside the decoy fake of the sibling ya. `TOOLS -ef SELF` refuses. The old
  # engine took the directory of $0 and ran the right fake through yl (exit 0, "ran as .../yl/deopt-diff.sh")
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  a="$ST_D/ya"$'\n'; rm -rf -- "$ST_D/yl" "$a" "$ST_D/ya"; mkdir -p -- "$a" "$ST_D/ya" 2>/dev/null || true
  cp -- "$SELF" "$a/suite-run.sh" 2>/dev/null || true
  cp -- "$ST_D/tools/deopt-diff.sh" "$a/deopt-diff.sh" 2>/dev/null || true
  ln -s suite-run.sh "$a/lnk" 2>/dev/null || true
  cp -- "$ST_D/tools/deopt-diff.sh" "$ST_D/ya/deopt-diff.sh" 2>/dev/null || true
  cp -- "$SELF" "$ST_D/ya/suite-run.sh" 2>/dev/null || true
  ln -s "ya"$'\n' "$ST_D/yl" 2>/dev/null || true
  st_hook deopt-diff 'echo "ran as $0" >>"$D/led"'
  R_RC=0
  env TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_PATH" "$BASH" "$ST_D/yl/lnk" --node "$ST_D/node" \
    --baseline "$ST_D/base" "$ST_D/pkg" >"$ST_D/r.out" 2>"$ST_D/r.err" <"$ST_D/stdin.txt" || R_RC=$?
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.err" || true)|$(st_led '^ran as ')"
  g="${g}spawns $(st_count '^== ' "$ST_D/led")|tmp $(st_tmpn)"
  rm -rf -- "$ST_D/yl" "$a" "$ST_D/ya"
  st_check "J11 no --tools, a link of the chain in a directory whose name ends in a newline: refused, no decoy run" \
    "$g" "exit 2||$w: cannot name it (give --tools DIR)|spawns 0|tmp 0"
  # J12 (Q-LR7E-A12ROW (a), the reviewer's a12): the runner starts as ml/suite-run.sh with ml -> "mb<NL>k". Just the
  # PHYSICAL name of the directory holds the newline (the path of $0 and the chain are clean): only the last
  # nl_refuse, on the `pwd -P` name, sees it. The old engine kept the name through ml and ran that fake (exit 0)
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  a="$ST_D/mb"$'\n'"k"; rm -rf -- "$ST_D/ml" "$a"; mkdir -p -- "$a" 2>/dev/null || true
  cp -- "$SELF" "$a/suite-run.sh" 2>/dev/null || true
  cp -- "$ST_D/tools/deopt-diff.sh" "$a/deopt-diff.sh" 2>/dev/null || true
  ln -s "mb"$'\n'"k" "$ST_D/ml" 2>/dev/null || true
  st_hook deopt-diff 'echo "ran as $0" >>"$D/led"'
  R_RC=0
  env TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_PATH" "$BASH" "$ST_D/ml/suite-run.sh" --node "$ST_D/node" \
    --baseline "$ST_D/base" "$ST_D/pkg" >"$ST_D/r.out" 2>"$ST_D/r.err" <"$ST_D/stdin.txt" || R_RC=$?
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.err" || true)|$(st_led '^ran as ')"
  g="${g}spawns $(st_count '^== ' "$ST_D/led")|tmp $(st_tmpn)"
  rm -rf -- "$ST_D/ml" "$a"
  st_check "J12 no --tools, a symlinked directory with a newline inside its physical name: refused, nothing spawned" \
    "$g" "exit 2||$w: a newline or a CR is not allowed (it would forge report lines)|spawns 0|tmp 0"
  # J13 (Q-LR7E-D6TEXT (a), the reviewer's d6): the runner starts as gl/a6 with a6 -> "g<NL>", "g<NL>" ->
  # ../gr/suite-run.sh and g -> nowhere/zz. resolve_links reads a6's text in a $( ), which drops the newline, and
  # follows g to no file: `TOOLS -ef SELF` refuses. The old engine refuses here too, with another text (its default,
  # the directory of $0, holds no tool): this row's own teeth are the mutant without that test (`cannot enter it`)
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  rm -rf -- "$ST_D/gr" "$ST_D/gl"; mkdir -p -- "$ST_D/gr" "$ST_D/gl" 2>/dev/null || true
  cp -- "$SELF" "$ST_D/gr/suite-run.sh" 2>/dev/null || true
  cp -- "$ST_D/tools/deopt-diff.sh" "$ST_D/gr/deopt-diff.sh" 2>/dev/null || true
  ln -s ../gr/suite-run.sh "$ST_D/gl/g"$'\n' 2>/dev/null || true
  ln -s nowhere/zz "$ST_D/gl/g" 2>/dev/null || true
  ln -s "g"$'\n' "$ST_D/gl/a6" 2>/dev/null || true
  st_hook deopt-diff 'echo "ran as $0" >>"$D/led"'
  R_RC=0
  env TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_PATH" "$BASH" "$ST_D/gl/a6" --node "$ST_D/node" \
    --baseline "$ST_D/base" "$ST_D/pkg" >"$ST_D/r.out" 2>"$ST_D/r.err" <"$ST_D/stdin.txt" || R_RC=$?
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.err" || true)|$(st_led '^ran as ')"
  g="${g}spawns $(st_count '^== ' "$ST_D/led")|tmp $(st_tmpn)"
  rm -rf -- "$ST_D/gr" "$ST_D/gl"
  st_check "J13 no --tools, a link of the chain whose text ends in a newline: refused, nothing spawned" \
    "$g" "exit 2||$w: cannot name it (give --tools DIR)|spawns 0|tmp 0"
  # J14 (Q-LR7E-N1N2ROWS (a), the planner's n1): the runner starts as "pa<NL>p"/go with "pa<NL>p" -> pr and pr/go ->
  # suite-run.sh. Just the path of $0 holds the newline (pr, where the chain ends, is clean): only the first
  # nl_refuse, on SELF, sees it. The old engine ran pr's fake through that alias (exit 0, a ledger line cut at the
  # newline)
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  a="$ST_D/pa"$'\n'"p"; rm -rf -- "$a" "$ST_D/pr"; mkdir -p -- "$ST_D/pr" 2>/dev/null || true
  cp -- "$SELF" "$ST_D/pr/suite-run.sh" 2>/dev/null || true
  cp -- "$ST_D/tools/deopt-diff.sh" "$ST_D/pr/deopt-diff.sh" 2>/dev/null || true
  ln -s suite-run.sh "$ST_D/pr/go" 2>/dev/null || true
  ln -s pr "$a" 2>/dev/null || true
  st_hook deopt-diff 'echo "ran as $0" >>"$D/led"'
  R_RC=0
  env TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_PATH" "$BASH" "$a/go" --node "$ST_D/node" \
    --baseline "$ST_D/base" "$ST_D/pkg" >"$ST_D/r.out" 2>"$ST_D/r.err" <"$ST_D/stdin.txt" || R_RC=$?
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.err" || true)|$(st_led '^ran as ')"
  g="${g}spawns $(st_count '^== ' "$ST_D/led")|tmp $(st_tmpn)"
  rm -rf -- "$a" "$ST_D/pr"
  st_check "J14 no --tools, the runner started through an alias with a newline in its name: refused, nothing spawned" \
    "$g" "exit 2||$w: a newline or a CR is not allowed (it would forge report lines)|spawns 0|tmp 0"
  # J15 (Q-LR7E-N1N2ROWS (a), the planner's n2): the runner starts as ql/s with s -> "../qa<NL>q/suite-run.sh" and
  # "qa<NL>q" -> qr. Just the text of that link holds the newline: only the second nl_refuse, on the end of the
  # chain, sees it. The old engine refuses here too, with another text (its default, the directory of $0, holds no
  # tool): this row's own teeth are the mutant without that nl_refuse, which runs qr's fake
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  a="$ST_D/qa"$'\n'"q"; rm -rf -- "$a" "$ST_D/qr" "$ST_D/ql"; mkdir -p -- "$ST_D/qr" "$ST_D/ql" 2>/dev/null || true
  cp -- "$SELF" "$ST_D/qr/suite-run.sh" 2>/dev/null || true
  cp -- "$ST_D/tools/deopt-diff.sh" "$ST_D/qr/deopt-diff.sh" 2>/dev/null || true
  ln -s qr "$a" 2>/dev/null || true
  ln -s "../qa"$'\n'"q/suite-run.sh" "$ST_D/ql/s" 2>/dev/null || true
  st_hook deopt-diff 'echo "ran as $0" >>"$D/led"'
  R_RC=0
  env TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_PATH" "$BASH" "$ST_D/ql/s" --node "$ST_D/node" \
    --baseline "$ST_D/base" "$ST_D/pkg" >"$ST_D/r.out" 2>"$ST_D/r.err" <"$ST_D/stdin.txt" || R_RC=$?
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.err" || true)|$(st_led '^ran as ')"
  g="${g}spawns $(st_count '^== ' "$ST_D/led")|tmp $(st_tmpn)"
  rm -rf -- "$a" "$ST_D/qr" "$ST_D/ql"
  st_check "J15 no --tools, a link of the chain whose text holds a newline inside: refused, nothing spawned" \
    "$g" "exit 2||$w: a newline or a CR is not allowed (it would forge report lines)|spawns 0|tmp 0"

  # ---- the staged form (PLAN-G2 ASSERTIONS 1 - 3, 5). ONE private git repository, $ST_D itself: $ST_D/pkg (the
  # PKG_DIR of every row) lies BELOW its toplevel, so module=src/M.js is a path from the toplevel, not from PKG_DIR.
  # r1 / r2 = two commits that change src/M.js and src/K.js (the second module: S11's pair b); frz/ = untracked
  # copies for file mode (-b1.js and a1/M.js hold the r1 text of M.js, a2/M.js the r2 text). With no git on PATH, or
  # a failed set-up, the 32 rows S01 - S32 are ONE FAIL line
  if command -v git >/dev/null 2>&1; then
    mkdir -p -- "$ST_D/src" "$ST_D/frz/a1" "$ST_D/frz/a2" "$ST_D/frz/n"
    printf 'export const v = 1;\n' >"$ST_D/src/M.js"; printf 'export const k = 1;\n' >"$ST_D/src/K.js"
    {
      tg init -q "$ST_D" && tg -C "$ST_D" add src/M.js src/K.js && tg -C "$ST_D" commit -q -m r1 \
        && tg -C "$ST_D" tag r1 && printf 'export const v = 2;\n' >"$ST_D/src/M.js" \
        && printf 'export const k = 2;\n' >"$ST_D/src/K.js" && tg -C "$ST_D" commit -q -a -m r2 \
        && tg -C "$ST_D" tag r2 && tg -C "$ST_D" tag mv r2 \
        && tg -C "$ST_D" cat-file blob r1:src/M.js >"$ST_D/blob.r1" \
        && tg -C "$ST_D" cat-file blob r2:src/M.js >"$ST_D/blob.r2" \
        && tg -C "$ST_D" cat-file blob r1:src/K.js >"$ST_D/blob.k1" \
        && tg -C "$ST_D" cat-file blob r2:src/K.js >"$ST_D/blob.k2" \
        && H1=$(tg -C "$ST_D" rev-parse --verify 'r1^{commit}') \
        && H2=$(tg -C "$ST_D" rev-parse --verify 'r2^{commit}') \
        && TOP=$(tg -C "$ST_D" rev-parse --show-toplevel) \
        && cp -- "$ST_D/blob.r1" "$ST_D/frz/-b1.js" && cp -- "$ST_D/blob.r1" "$ST_D/frz/a1/M.js" \
        && cp -- "$ST_D/blob.r2" "$ST_D/frz/a2/M.js" && cp -- "$ST_D/blob.r2" "$ST_D/frz/n/N.js"
    } >"$ST_D/git.log" 2>&1 || sr=$?
  fi
  if ! command -v git >/dev/null 2>&1; then
    st_check "S01 - S32 the staged rows need git on PATH (no git fails closed)" "git not found on PATH" "git found"
  elif [[ $sr -ne 0 ]]; then
    st_check "S01 - S32 the staged rows: the private git repository (init, commits r1 r2, tags)" \
      "git exited $sr: $(tail -n 1 "$ST_D/git.log")" "ok"
  else
    T7=${TOOL_NAMES// /,}; BA="$ST_D/base/a"; LL="$ST_D/pkg/bench/lite"; SM=$'fn=add\nmodule=src/M.js\n'
    DM="VERDICT NO-VERDICT (exit 1), before and after modules are byte-identical: the DIFF is run-to-run noise$ST_KEPT"
    NT="a stage: NOTE before and after modules are byte-identical: this run is a null control (expect SAME)"
    AS='mkdir -p "$D/aside/$t" && cp -R "${q%/*}" "${p%/*}" "$D/aside/$t/"'   # the hook: the stage, copied aside
    RF="--before-ref r1 --after-ref"; VP="VERDICT NO-VERDICT|"
    st_sp; st_spair a "tools=$T7"$'\n'"$SM"
    X1=$(sha8 "$ST_D/blob.r1"); X2=$(sha8 "$ST_D/blob.r2"); XD=$(sha8 "$LL/a/driver.mjs")
    SB="a stage: before r1 @ ${H1:0:12}  src/M.js  sha256/8 $X1"
    SA="a stage: after r2 @ ${H2:0:12}  src/M.js  sha256/8 $X2"
    SA1="a stage: after r1 @ ${H1:0:12}  src/M.js  sha256/8 $X1"; SDV="a stage: driver $LL/a/driver.mjs  sha256/8 $XD"

    # ASSERTION 3: the same ref twice, all seven tools, every fake a conforming DIFF -> seven demoted lines
    for t in $TOOL_NAMES; do st_tool "$t" 1 "$D"; done
    st_run $RF r1
    w="$SB|$SA1|$SDV|$NT|"; for t in $TOOL_NAMES; do w="${w}a $t: $DM|"; done
    st_check "S01 (A3) same ref twice, 7 DIFF fakes -> the NOTE, 7 demoted lines, exit 2, no baseline .txt, no stage" \
      "exit $R_RC|$(st_flat "$ST_D/r.out").txt files $(st_ntxt a), stage $(st_has "$BA/stage")" \
      "exit 2|${w}suite-run: 7 run(s) over 1 pair(s): 0 SAME, 0 DIFF, 7 NO-VERDICT|$VP.txt files 0, stage no"
    for t in $TOOL_NAMES; do st_tool "$t" 0 "$S"; done
    rm -rf -- "$ST_D/base"; st_run $RF r1
    w="$SB|$SA1|$SDV|$NT|"; for t in $TOOL_NAMES; do w="${w}a $t: VERDICT SAME (exit 0), new baseline|"; done
    st_check "S02 same ref twice, 7 SAME fakes -> the NOTE, no demotion (SAME stands), exit 0, baselines written" \
      "exit $R_RC|$(st_flat "$ST_D/r.out").txt files $(st_ntxt a)" \
      "exit 0|${w}suite-run: 7 run(s) over 1 pair(s): 7 SAME, 0 DIFF, 0 NO-VERDICT|VERDICT SAME|.txt files 14"
    for t in $TOOL_NAMES; do st_tool "$t" 1 "$D"; done
    rm -rf -- "$ST_D/base"; st_run $RF r2
    w="$SB|$SA|$SDV|"; for t in $TOOL_NAMES; do w="${w}a $t: VERDICT DIFF (exit 1), new baseline|"; done
    st_check "S03 two different refs, 7 DIFF fakes -> no NOTE, 7 DIFF lines (not demoted), exit 1, baselines written" \
      "exit $R_RC|$(st_flat "$ST_D/r.out").txt files $(st_ntxt a)" \
      "exit 1|${w}suite-run: 7 run(s) over 1 pair(s): 0 SAME, 7 DIFF, 0 NO-VERDICT|VERDICT DIFF|.txt files 14"

    # ASSERTION 1: ref mode, two tools, two invocations of ONE fixture (S04 - S07)
    st_sp; st_spair a "tools=deopt-diff,bytecode-budget"$'\n'"$SM"
    for t in deopt-diff bytecode-budget; do st_tool "$t" 1 "$D"; st_hook "$t" "$AS"; done
    st_run $RF r2
    w="a deopt-diff: VERDICT DIFF (exit 1), new baseline|a bytecode-budget: VERDICT DIFF (exit 1), new baseline"
    st_check "S04 ref mode r1 -> r2: three stage lines (ref @ commit, module, sha256/8), two DIFF lines, exit 1" \
      "exit $R_RC|$(st_flat "$ST_D/r.out")" \
      "exit 1|$SB|$SA|$SDV|$w|suite-run: 2 run(s) over 1 pair(s): 0 SAME, 2 DIFF, 0 NO-VERDICT|VERDICT DIFF|"
    a=$(st_has "$BA/stage"); b=$(grep '^a stage: ' "$ST_D/r.out" | tr '\n' '|' || true)
    st_run $RF r2
    w="arg $BA/stage/before/driver.mjs|arg $BA/stage/after/driver.mjs|"
    st_check "S05 each fake's two drivers are BASE/a/stage/before/driver.mjs and .../after/driver.mjs, both times" \
      "spawns $(st_count '^== ' "$ST_D/led")|$(st_led '^arg .*[.]mjs$')" "spawns 4|$w$w$w$w"
    g=""
    for t in deopt-diff bytecode-budget; do
      x="$ST_D/aside/$t"
      g="$g$t: before $(st_eq "$x/before/M.js" "$ST_D/blob.r1"), after $(st_eq "$x/after/M.js" "$ST_D/blob.r2")"
      g="$g, drivers $(st_eq "$x/before/driver.mjs" "$LL/a/driver.mjs")"
      g="$g $(st_eq "$x/after/driver.mjs" "$LL/a/driver.mjs")|"
    done
    w="before equal, after equal, drivers equal equal|"
    st_check "S06 the staged M.js is cmp-equal git cat-file blob <ref>:src/M.js per side; the driver is copied" \
      "$g" "deopt-diff: ${w}bytecode-budget: $w"
    g="stage after run 1 $a, after run 2 $(st_has "$BA/stage")|run 2 exit $R_RC, its stage lines"
    x=$(grep '^a stage: ' "$ST_D/r.out" | tr '\n' '|' || true)
    if [[ -n "$b" && "$b" == "$x" ]]; then g="$g the same"; else g="$g differ"; fi
    st_check "S07 BASE/a/stage is absent after each run; the second invocation stages into the same path" "$g" \
      "stage after run 1 no, after run 2 no|run 2 exit 1, its stage lines the same"

    # file mode: frozen copies (S08 the same content -> demoted; S09 different, relative and '-'-led names)
    st_sp; st_spair a "tools=deopt-diff,ic-diff"$'\n'"$SM"
    for t in deopt-diff ic-diff; do st_tool "$t" 1 "$D"; st_hook "$t" "$AS"; done
    st_run --before "$ST_D/frz/-b1.js" --after "$ST_D/frz/a1/M.js"
    w="a stage: before $ST_D/frz/-b1.js  sha256/8 $X1|a stage: after $ST_D/frz/a1/M.js  sha256/8 $X1|$SDV|$NT"
    w="$w|a deopt-diff: $DM|a ic-diff: $DM|suite-run: 2 run(s) over 1 pair(s): 0 SAME, 0 DIFF, 2 NO-VERDICT|$VP"
    st_check "S08 file mode, two frozen copies with the same content -> the NOTE, both DIFF runs demoted, exit 2" \
      "exit $R_RC|$(st_flat "$ST_D/r.out").txt files $(st_ntxt a)" "exit 2|$w.txt files 0"
    rm -rf -- "$ST_D/base" "$ST_D/aside"
    R_RC=0; ( cd -- "$ST_D/frz" && st_run --before -b1.js --after a2/M.js; exit "$R_RC" ) || R_RC=$?
    x="$ST_D/aside/ic-diff"
    g="exit $R_RC|$(grep '^a stage: [ab]' "$ST_D/r.out" | tr '\n' '|' || true)"
    g="${g}NOTE lines $(st_count '^a stage: NOTE ' "$ST_D/r.out")|staged before"
    g="$g $(st_eq "$x/before/M.js" "$ST_D/frz/-b1.js"), after $(st_eq "$x/after/M.js" "$ST_D/frz/a2/M.js")"
    w="a stage: before $ST_D/frz/-b1.js  sha256/8 $X1|a stage: after $ST_D/frz/a2/M.js  sha256/8 $X2"
    st_check "S09 file mode, relative names from another cwd, --before -b1.js ('-'-led: a name) -> staged as M.js" \
      "$g" "exit 1|$w|NOTE lines 0|staged before equal, after equal"

    # mixed form: pair a staged (the same ref twice), pair b two-driver; the worst run (a) is not the last one
    st_sp; st_spair a "tools=deopt-diff"$'\n'"$SM"; st_pair b "$ST_G"; st_tool deopt-diff 1 "$D"
    st_run $RF r1
    w="$SB|$SA1|$SDV|$NT|a deopt-diff: $DM|b deopt-diff: VERDICT DIFF (exit 1), new baseline"
    w="$w|suite-run: 2 run(s) over 2 pair(s): 0 SAME, 1 DIFF, 1 NO-VERDICT|VERDICT NO-VERDICT|"
    g="exit $R_RC|$(st_flat "$ST_D/r.out")$(st_led '^arg .*[.]mjs$').txt files a $(st_ntxt a), b $(st_ntxt b)"
    w="${w}arg $BA/stage/before/driver.mjs|arg $BA/stage/after/driver.mjs|arg $LL/b/before.mjs|arg $LL/b/after.mjs|"
    st_check "S10 mixed form: only the staged pair gets stage lines and the demotion; the other keeps its DIFF" \
      "$g" "exit 2|$w.txt files a 0, b 2"

    # two staged pairs, each with its OWN module and driver text (a: src/M.js, b: src/K.js and a driver that imports
    # './K.js'): a pair staged from pair a's snapshot shows in its `b stage:` lines. Pair a's tool moves the tag `mv`
    # from r2 to r1 while it runs (after pass 1 pinned the shas); the row checks that the tag DID move
    st_sp; st_spair a "tools=deopt-diff"$'\n'"$SM"; st_spair b $'tools=ic-diff\nfn=add\nmodule=src/K.js\n' K.js
    st_tool deopt-diff 1 "$D"; st_tool ic-diff 1 "$D"
    st_hook deopt-diff 'git -C "$D" tag -f mv r1 >/dev/null 2>&1'
    w='if [ -e "$D/base/a/stage" ]; then echo "astage yes"; else echo "astage no"; fi >>"$D/led"'
    st_hook ic-diff "$AS"$'\n'"$w"
    st_run $RF mv
    x="$ST_D/aside/ic-diff"
    g="exit $R_RC|$(grep '^[ab] stage: ' "$ST_D/r.out" | tr '\n' '|' || true)"
    g="${g}NOTE lines $(st_count ' stage: NOTE ' "$ST_D/r.out")|b staged before"
    g="$g $(st_eq "$x/before/K.js" "$ST_D/blob.k1"), after $(st_eq "$x/after/K.js" "$ST_D/blob.k2"), driver"
    g="$g $(st_eq "$x/after/driver.mjs" "$LL/b/driver.mjs")|$(st_led '^astage ')"
    g="${g}a $(st_has "$BA/stage"), b $(st_has "$ST_D/base/b/stage")"
    a=$(tg -C "$ST_D" rev-parse --verify --quiet 'mv^{commit}' 2>/dev/null) || a=""
    if [[ -n "$H1" && "$a" == "$H1" ]]; then g="$g|mv moved to r1"; else g="$g|mv NOT moved"; fi
    tg -C "$ST_D" tag -f mv r2 >>"$ST_D/git.log" 2>&1 || true
    w="$SB|a stage: after mv @ ${H2:0:12}  src/M.js  sha256/8 $X2|$SDV"
    w="$w|b stage: before r1 @ ${H1:0:12}  src/K.js  sha256/8 $(sha8 "$ST_D/blob.k1")"
    w="$w|b stage: after mv @ ${H2:0:12}  src/K.js  sha256/8 $(sha8 "$ST_D/blob.k2")"
    w="$w|b stage: driver $LL/b/driver.mjs  sha256/8 $(sha8 "$LL/b/driver.mjs")"
    st_check "S11 two staged pairs, each its own module and driver; the after ref moved while a ran: b keeps pass 1's" \
      "$g" "exit 1|$w|NOTE lines 0|b staged before equal, after equal, driver equal|astage no|a no, b no|mv moved to r1"

    # the stage after a timed-out run, an interrupted run and a die inside stage_write
    st_sp; st_spair a "tools=deopt-diff"$'\n'"$SM"; st_tool deopt-diff 0 "$S" "" grand
    st_run --timeout 3 $RF r2
    np=$(st_count '' "$ST_D/pids"); st_dead
    w="a deopt-diff: VERDICT NO-VERDICT (exit 143), timed out after 3 s (tool process group killed)$ST_KEPT"
    st_check "S12 --timeout 3 on a staged pair -> timed out, BASE/a/stage absent afterwards" \
      "exit $R_RC|$(st_line)|stage $(st_has "$BA/stage")|ledger pids $np, alive $ST_ALIVE|tmp $(st_tmpn)" \
      "exit 2|$w|stage no|ledger pids 2, alive 0|tmp 0"
    st_sp; st_spair a "tools=deopt-diff"$'\n'"$SM"; st_tool deopt-diff 0 "$S" "" grand
    TMPDIR="$ST_D/rtmp" ME=m9 PATH="$ST_PATH" "$BASH" "$SELF" --tools "$ST_D/tools" --node "$ST_D/node" \
      --baseline "$ST_D/base" $RF r2 "$ST_D/pkg" >"$ST_D/r.out" 2>"$ST_D/r.err" <"$ST_D/stdin.txt" &
    x=$!; k=0
    while [[ ! -s "$ST_D/pids" && $k -lt 100 ]]; do sleep 0.1; k=$((k + 1)); done
    g="the fake never started"; [[ ! -s "$ST_D/pids" ]] || g="stage $(st_has "$BA/stage") while the tool runs"
    kill -TERM "$x" 2>/dev/null || true
    R_RC=0; wait "$x" 2>/dev/null || R_RC=$?
    st_dead
    g="$g|exit $R_RC|$(st_flat "$ST_D/r.err")stage $(st_has "$BA/stage") afterwards|alive $ST_ALIVE|tmp $(st_tmpn)"
    st_check "S13 SIGTERM to the runner while a staged pair's tool runs -> interrupted, BASE/a/stage removed" "$g" \
      "stage yes while the tool runs|exit 2|suite-run: interrupted (SIGTERM)|${VP}stage no afterwards|alive 0|tmp 0"
    st_sp; st_pair a "$ST_G"; st_spair b "tools=ic-diff"$'\n'"$SM"; st_tool deopt-diff 0 "$S"; st_tool ic-diff 0 "$S"
    mkdir -p -- "$ST_D/frz/gone"; cp -- "$ST_D/blob.r2" "$ST_D/frz/gone/M.js"
    st_hook deopt-diff 'rm -f "$D/frz/gone/M.js"'
    st_run --before "$ST_D/frz/-b1.js" --after "$ST_D/frz/gone/M.js"
    g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.err" || true)|spawns $(st_count '^== ' "$ST_D/led")"
    w="a deopt-diff: VERDICT SAME (exit 0), new baseline|suite-run: cannot copy $ST_D/frz/gone/M.js"
    st_check "S14 a die inside stage_write (pair a's tool removed --after) -> exit 2, the half-made BASE/b/stage gone" \
      "$g|b stage $(st_has "$ST_D/base/b/stage")|tmp $(st_tmpn)" "exit 2|$w|spawns 1|b stage no|tmp 0"

    # ASSERTION 2: the six runner refusals, then lib/stage.sh's own through the runner -> nothing spawned or made
    st_sp; st_spair a "tools=deopt-diff"$'\n'"$SM"; printf 'export default 1;\n' >"$LL/a/before.mjs"; st_run $RF r2
    st_ref S15 "driver.mjs together with before.mjs" \
      "a: driver.mjs (the staged form) together with before.mjs (the two-driver form): keep one form"
    st_sp; st_spair a "$ST_G"; st_run $RF r2
    st_ref S16 "driver.mjs without module=" "a: driver.mjs (the staged form) needs a module=<REL> line in lite.conf"
    st_r S17 "module= in a two-driver pair" "${ST_G}module=src/M.js"$'\n' \
      "a: module= is the staged form's key (driver.mjs + module=<REL>): this pair has no driver.mjs"
    st_sp; st_spair a "tools=deopt-diff"$'\n'"$SM"; st_run
    st_ref S18 "a staged pair selected, no staging option" \
      "a: a staged pair (driver.mjs + module=) needs --before-ref REF --after-ref REF or --before FILE --after FILE"
    st_sp; st_spair a "tools=deopt-diff"$'\n'"$SM"; st_pair b "$ST_G"; st_run --only b $RF r2
    st_ref S19 "a staging option, no staged pair selected (--only is applied first)" \
      "--before-ref / --after-ref given, but no selected pair is a staged pair (driver.mjs + module=): nothing to stage"
    st_sp; st_spair a "tools=deopt-diff"$'\n'"$SM"; st_run --before "$ST_D/frz/-b1.js" --after "$ST_D/frz/n/N.js"
    w="a: file mode: module=src/M.js names the file 'M.js', --after is 'N.js'"
    st_ref S20 "file mode, module= and --after differ in file name" \
      "$w (the driver imports the module by that name: the two must be equal)"
    st_sp; st_spair a "tools=deopt-diff"$'\n'"$SM"; mkdir -p -- "$BA/stage/before"; : >"$BA/stage/before/M.js"
    a=$(cd -- "$ST_D/base" 2>/dev/null && find . | sort | tr '\n' '|') || a="no BASE"; st_run $RF r2
    g="exit $R_RC|$(st_flat "$ST_D/r.err")spawns $(st_count '^== ' "$ST_D/led")"
    g="$g, stdout lines $(st_count '' "$ST_D/r.out"), BASE"
    b=$(cd -- "$ST_D/base" 2>/dev/null && find . | sort | tr '\n' '|') || b="no BASE now"
    if [[ "$a" == "$b" ]]; then g="$g unchanged"; else g="$g changed"; fi
    w="${VP}spawns 0, stdout lines 0, BASE unchanged, the leftover file yes, tmp 0"
    st_check "S21 a leftover BASE/a/stage -> refused, nothing spawned, the leftover still there" \
      "$g, the leftover file $(st_has "$BA/stage/before/M.js"), tmp $(st_tmpn)" \
      "exit 2|suite-run: a: $BA/stage exists, left by an interrupted run: remove it, then run again|$w"
    st_sp; st_spair a "tools=deopt-diff"$'\n'"$SM"; st_spair b "tools=deopt-diff"$'\n'"$SM" Other.js; st_run $RF r2
    st_ref S22 "staged pair a valid, staged pair b not (nothing of pair a ran or was staged)" \
      "--driver must import './M.js' (the staged module beside it): $LL/b/driver.mjs"
    st_sp; st_spair a "tools=deopt-diff"$'\n'"$SM"
    st_run $RF r2 --before "$ST_D/frz/-b1.js" --after "$ST_D/frz/a2/M.js"
    st_ref S23 "ref and file options mixed (lib/stage.sh)" \
      "--before-ref/--after-ref (ref mode) and --before/--after (file mode) are exclusive: give one pair"
    st_run --before-ref r1
    st_ref S24 "half a ref pair (lib/stage.sh)" "--before-ref and --after-ref go together"
    st_run $RF nosuch
    st_ref S25 "a ref that is no commit (lib/stage.sh)" "--after-ref: 'nosuch' is not a commit in $TOP (git fetch?)"
    st_run --before "$ST_D/src/M.js" --after "$ST_D/frz/a2/M.js"
    st_ref S26 "a git-tracked --before (lib/stage.sh)" \
      "--before is a git-tracked working-tree file ($ST_D/src/M.js): use a FROZEN copy (untracked) or --before-ref"
    st_run0 --before-refs r1 "$ST_D/pkg"
    st_ref S27 "an unknown option that --before-ref starts: the hint names --before-ref, not --before" \
      "unknown option --before-refs (did you mean --before-ref?) (see --help)"

    # the seventh runner refusal (Q-LR5S-MODSHAPE): the shape of module=, one rule for both modes, in the runner's
    # words. The file-mode rows name a module= whose FILE NAME is --after's (M.js): refusal 6 cannot be what fires
    MR="a: module= must be relative to the top of the git repository, got"
    MS="a: module= must not have an empty, '.' or '..' segment, got"
    st_sp; st_spair a $'tools=deopt-diff\nfn=add\nmodule=/no/such/dir/M.js\n'
    st_run --before "$ST_D/frz/-b1.js" --after "$ST_D/frz/a2/M.js"
    st_ref S28 "file mode, an absolute module=" "$MR '/no/such/dir/M.js'"
    st_sp; st_spair a $'tools=deopt-diff\nfn=add\nmodule=../x/M.js\n'
    st_run --before "$ST_D/frz/-b1.js" --after "$ST_D/frz/a2/M.js"
    st_ref S29 "file mode, a '..' segment in module=" "$MS '../x/M.js'"
    st_sp; st_spair a $'tools=deopt-diff\nfn=add\nmodule=src/../src/M.js\n'; st_run $RF r2
    st_ref S30 "ref mode, a '..' segment in module= (the runner's words, not the shared staging code's)" \
      "$MS 'src/../src/M.js'"
    st_sp; st_spair a $'tools=deopt-diff\nfn=add\nmodule=src//M.js\n'
    st_run --before "$ST_D/frz/-b1.js" --after "$ST_D/frz/a2/M.js"
    st_ref S31 "file mode, an empty segment in module=" "$MS 'src//M.js'"

    # a stage that APPEARS between the passes: pair a's tool makes BASE/b/stage/foreign while it runs. Pair b is then
    # refused in pass 2 -- after a spawn and a baseline write -- and the stage this invocation did not make is left
    # alone (sr_cleanup knows only a stage made here); the row removes it itself
    st_sp; st_pair a "$ST_G"; st_spair b "tools=ic-diff"$'\n'"$SM"; st_tool deopt-diff 0 "$S"; st_tool ic-diff 0 "$S"
    st_hook deopt-diff 'mkdir -p "$D/base/b/stage" && : >"$D/base/b/stage/foreign"'
    st_run $RF r2
    g="exit $R_RC|$(st_line)|$(st_flat "$ST_D/r.err")spawns $(st_count '^== ' "$ST_D/led")"
    g="$g|the foreign file $(st_has "$ST_D/base/b/stage/foreign")|tmp $(st_tmpn)"
    rm -rf -- "$ST_D/base/b/stage"
    w="suite-run: b: cannot make $ST_D/base/b/stage (it appeared after the checks, or $ST_D/base/b is not writable)"
    st_check "S32 a stage that appears after the checks -> pair b refused after a ran, the foreign stage left alone" \
      "$g" "exit 2|a deopt-diff: VERDICT SAME (exit 0), new baseline|$w|${VP}spawns 1|the foreign file yes|tmp 0"
  fi

  x="never started"; [[ ! -e "$ST_D/node.led" ]] || x="started $(st_count '' "$ST_D/node.led") time(s)"
  st_check "P08 the --node binary is never started (by the runner or by this self-test)" "$x" "never started"

  # U01 - U03: a directory option whose path has a symlink before '..' (abs_dir). l -> real/sub, so the kernel reads
  # l/../pkg as real/pkg while bash's cd reads it as pkg. U01 has both packages and U02 both tools directories (the
  # one behind the link is empty): the old engine checked the first and ran the second. In U03 only real/pkg is
  # there, the two readings are one directory, and that package runs (the fake logs the driver it was given)
  # Each row builds its own fixture (st_dd): a row that fails leaves a baseline and a ledger the next must not see
  w="cannot resolve the directory (a symlink before '..'?):"
  st_dd "$S"
  st_run0 --tools "$ST_D/tools" --node "$ST_D/node" --baseline "$ST_D/base" "$ST_D/l/../pkg"
  st_ref U01 "PKG_DIR with a symlink before '..', a second package where bash's cd lands" \
    "PKG_DIR: $w $ST_D/l/../pkg"
  st_dd "$S"
  st_run0 --tools "$ST_D/l/../tools" --node "$ST_D/node" --baseline "$ST_D/base" "$ST_D/pkg"
  st_ref U02 "--tools with a symlink before '..', the fakes where bash's cd lands" "--tools: $w $ST_D/l/../tools"
  st_dd "$S"; rm -rf -- "$ST_D/pkg"
  a=$(cd -P -- "$ST_D/real/pkg" 2>/dev/null && pwd -P) || a="no real/pkg"
  st_run0 --tools "$ST_D/tools" --node "$ST_D/node" --baseline "$ST_D/base" "$ST_D/l/../pkg"
  g="exit $R_RC|$(st_line)|last line $(tail -n 1 "$ST_D/r.out")|$(st_led '^arg .*/before\.mjs$')"
  g="${g}spawns $(st_count '^== ' "$ST_D/led")|tmp $(st_tmpn)"
  rm -rf -- "$ST_D/real" "$ST_D/l"
  w="exit 0|a deopt-diff: VERDICT SAME (exit 0), new baseline|last line VERDICT SAME"
  st_check "U03 PKG_DIR with a symlink before '..' and one package only (control): the package the kernel names runs" \
    "$g" "$w|arg $a/bench/lite/a/before.mjs|spawns 1|tmp 0"

  # U04 - U09: what a run without --only does with the entries under bench/lite that the pair glob passes over
  # (Q-SR150-HIDDEN, Q-SR150-HIDDEN-ONLY). Refused: a dangling link under a plain name (U04), a dot-named directory
  # that is a complete pair (U05). Controls: dot-named entries that are no pair and a plain file (U06), a link to a
  # complete pair elsewhere (U07), and the fixtures of U05 and U04 with --only a (U08, U09: an entry --only does not
  # select is not looked at). U10 - U14 below: the dot-named directory that cannot be searched. The runner turns
  # noglob, dotglob, nullglob and failglob off for itself (the top of this file), so these rows read the same
  # whatever options the shell that started this self-test had; Y03 and Y04 start a runner with two of them on
  b="$ST_D/pkg/bench/lite"; x="suite-run: 1 run(s) over 1 pair(s): 1 SAME, 0 DIFF, 0 NO-VERDICT"
  w="exit 0|a deopt-diff: VERDICT SAME (exit 0), new baseline|$x|spawns 1|tmp 0"
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  ln -s nowhere "$b/b" 2>/dev/null || true
  st_run
  st_ref U04 "no --only, a dangling link under a plain name beside pair a" \
    "b: a dangling symlink under PKG_DIR/bench/lite is not a pair (remove it or repair it)"
  st_pkg; st_pair a "$ST_G"; st_pair .c "$ST_G"; st_tool deopt-diff 0 "$S"
  st_run
  st_ref U05 "no --only, a dot-named directory that is a complete pair beside pair a" \
    ".c: a hidden directory with a lite.conf is never run (rename it, or move it out of bench/lite)"
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  mkdir -p -- "$b/.cache"; : >"$b/.cache/f"; : >"$b/.keep"; : >"$b/notes.txt"
  ln -s nowhere "$b/.#x" 2>/dev/null || true
  st_run
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.out" || true)|spawns $(st_count '^== ' "$ST_D/led")"
  st_check "U06 no --only, a dot-named directory with no lite.conf, a dot-named dangling link, two files (control)" \
    "$g|tmp $(st_tmpn)" "$w"
  st_pkg; st_pair a "$ST_G"; st_pair b "$ST_G"; st_tool deopt-diff 0 "$S"
  rm -rf -- "$ST_D/else"; mkdir -p -- "$ST_D/else"
  cp -R -- "$b/b" "$ST_D/else/b" 2>/dev/null || true
  rm -rf -- "$b/b"; ln -s "$ST_D/else/b" "$b/b" 2>/dev/null || true
  st_run
  g="exit $R_RC|$({ grep ' deopt-diff: ' "$ST_D/r.out" || true; } | tr '\n' '|')"
  g="$g$(grep '^suite-run: ' "$ST_D/r.out" || true)"
  g="$g|spawns $(st_count '^== ' "$ST_D/led")|tmp $(st_tmpn)"
  rm -rf -- "$ST_D/else"
  x="exit 0|a deopt-diff: VERDICT SAME (exit 0), new baseline|b deopt-diff: VERDICT SAME (exit 0), new baseline"
  st_check "U07 no --only, a link to a complete pair elsewhere beside pair a (control): both run" \
    "$g" "$x|suite-run: 2 run(s) over 2 pair(s): 2 SAME, 0 DIFF, 0 NO-VERDICT|spawns 2|tmp 0"
  st_pkg; st_pair a "$ST_G"; st_pair .c "$ST_G"; st_tool deopt-diff 0 "$S"
  st_run --only a
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.out" || true)|spawns $(st_count '^== ' "$ST_D/led")"
  st_check "U08 --only a beside the dot-named pair of U05 (control): not selected, not looked at" \
    "$g|tmp $(st_tmpn)" "$w"
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  ln -s nowhere "$b/b" 2>/dev/null || true
  st_run --only a
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.out" || true)|spawns $(st_count '^== ' "$ST_D/led")"
  st_check "U09 --only a beside the dangling link of U04 (control): not selected, not looked at" \
    "$g|tmp $(st_tmpn)" "$w"
  # U10 - U14 (Q-B1-HIDDEN000): a dot-named directory WITHOUT the search bit. Whether it holds a lite.conf cannot be
  # seen, so a run without --only refuses it: a complete pair of mode 000 (U10) and an empty directory of mode 400
  # (U11: readable, not searchable -- a test on the read bit would let it through). Controls: mode 100 (U12:
  # searchable, not readable: the lookup works and finds no lite.conf, so the entry is left alone as in U06), the
  # fixture of U10 with --only a (U13: not looked at), and a PLAIN name of mode 000 (U14: the pair glob takes it, so
  # it is a pair whose lite.conf cannot be seen, refused in the words that were there before).
  # Each mode goes on with st_lock and comes off straight after the run. k = it binds, read while it is planted:
  # 000 / 400 by `-e DIR/.` (false when DIR cannot be searched); that test is true at mode 100, where binding means
  # searchable AND unreadable. A mode that does not bind (uid 0): st_nb
  l=".z: a hidden directory that cannot be searched is never run (fix its mode, or move it out of bench/lite)"
  st_pkg; st_pair a "$ST_G"; st_pair .z "$ST_G"; st_tool deopt-diff 0 "$S"
  st_lock 000 "$b/.z"; k=y; [[ ! -e "$b/.z/." ]] || k=n
  st_run; st_unlock
  st_mref "$k" U10 "no --only, a dot-named complete pair of mode 000 beside pair a" "$l"
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"; mkdir -p -- "$b/.z"
  st_lock 400 "$b/.z"; k=y; [[ ! -e "$b/.z/." ]] || k=n
  st_run; st_unlock
  st_mref "$k" U11 "no --only, an empty dot-named directory of mode 400 (readable, not searchable) beside pair a" "$l"
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"; mkdir -p -- "$b/.z"
  st_lock 100 "$b/.z"; k=n; [[ ! -x "$b/.z" || -r "$b/.z" ]] || k=y
  st_run; st_unlock
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.out" || true)|spawns $(st_count '^== ' "$ST_D/led")"
  st_mchk "$k" "U12 no --only, an empty dot-named directory of mode 100 (control): searchable, left alone" \
    "$g|tmp $(st_tmpn)" "$w"
  st_pkg; st_pair a "$ST_G"; st_pair .z "$ST_G"; st_tool deopt-diff 0 "$S"
  st_lock 000 "$b/.z"; k=y; [[ ! -e "$b/.z/." ]] || k=n
  st_run --only a; st_unlock
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.out" || true)|spawns $(st_count '^== ' "$ST_D/led")"
  st_mchk "$k" "U13 --only a beside the mode-000 dot-named pair of U10 (control): not selected, not looked at" \
    "$g|tmp $(st_tmpn)" "$w"
  st_pkg; st_pair a "$ST_G"; st_pair b "$ST_G"; st_tool deopt-diff 0 "$S"
  st_lock 000 "$b/b"; k=y; [[ ! -e "$b/b/." ]] || k=n
  st_run; st_unlock
  st_mref "$k" U14 "no --only, a PLAIN-named complete pair of mode 000 (control): a pair, its lite.conf not seen" \
    "b: lite.conf is missing or not a regular file"

  # W01 - W08: where a run would write. A pair's baseline directory BASE/<name> is refused when it is PKG_DIR/bench/lite
  # or inside it (W01 - W03) or a link (W04, W05; BASE itself may be one: W06), and so is each of the six files of a
  # tool under it that is a link or no regular file (W07, W08: one cell per file name). W02 and W03 spell a directory
  # in another case: on a file system that folds case that IS bench/lite (refused), elsewhere it is a new directory
  # (the pair runs). The row reads which one this host has, after the fixture and before the run; it is never skipped
  b="$ST_D/pkg/bench/lite"; l="VERDICT NO-VERDICT|spawns 0, stdout lines 0, tmp 0"
  w="is PKG_DIR/bench/lite or inside it (give another --baseline)"
  x="suite-run: 1 run(s) over 1 pair(s): 1 SAME, 0 DIFF, 0 NO-VERDICT|spawns 1, stdout lines 3, tmp 0"
  st_pkg; st_pair lite "$ST_G"; st_tool deopt-diff 0 "$S"
  st_run0 --tools "$ST_D/tools" --node "$ST_D/node" --baseline "$ST_D/pkg/bench" "$ST_D/pkg"
  st_check "W01 --baseline PKG_DIR/bench and a pair named lite: its baseline directory is PKG_DIR/bench/lite" \
    "$(st_bw)|bench/lite holds $(ls -A "$b" 2>/dev/null | tr '\n' ' ')" \
    "exit 2|suite-run: lite: its baseline directory $ST_D/pkg/bench/lite $w|$l|bench/lite holds lite "
  st_pkg; st_pair lite "$ST_G"; st_tool deopt-diff 0 "$S"
  a="exit 0|lite deopt-diff: VERDICT SAME (exit 0), new baseline|$x|bench/lite holds lite |.txt yes"
  [[ ! -d "$ST_D/pkg/bench/LITE" ]] \
    || a="exit 2|suite-run: lite: its baseline directory $ST_D/pkg/BENCH/lite $w|$l|bench/lite holds lite |.txt no"
  st_run0 --tools "$ST_D/tools" --node "$ST_D/node" --baseline "$ST_D/pkg/BENCH" "$ST_D/pkg"
  g="$(st_bw)|bench/lite holds $(ls -A "$b" 2>/dev/null | tr '\n' ' ')"
  st_check "W02 --baseline PKG_DIR/BENCH and a pair named lite: refused where BENCH is bench, a run elsewhere" \
    "$g|.txt $(st_has "$ST_D/pkg/BENCH/lite/deopt-diff.txt")" "$a"
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  a="exit 0|a deopt-diff: VERDICT SAME (exit 0), new baseline|$x|bench/lite holds a |.txt yes"
  if [[ -d "$ST_D/pkg/bench/LITE" ]]; then
    a="exit 2|suite-run: --baseline must not be PKG_DIR/bench/lite or inside it: $ST_D/pkg/bench/LITE/x"
    a="$a|$l|bench/lite holds a |.txt no"
  fi
  st_run0 --tools "$ST_D/tools" --node "$ST_D/node" --baseline "$ST_D/pkg/bench/LITE/x" "$ST_D/pkg"
  g="$(st_bw)|bench/lite holds $(ls -A "$b" 2>/dev/null | tr '\n' ' ')"
  st_check "W03 --baseline PKG_DIR/bench/LITE/x: refused where LITE is lite, a run elsewhere" \
    "$g|.txt $(st_has "$ST_D/pkg/bench/LITE/x/a/deopt-diff.txt")" "$a"
  w="is a symlink (refused: the writes would follow it)"
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  rm -rf -- "$ST_D/victim"; mkdir -p -- "$ST_D/victim/deopt-diff.out" "$ST_D/base"
  : >"$ST_D/victim/keep"; : >"$ST_D/victim/deopt-diff.out/keep"
  ln -s "$ST_D/victim" "$ST_D/base/a" 2>/dev/null || true
  st_run
  g="$(st_bw)|the directory behind it holds $(ls -A "$ST_D/victim" 2>/dev/null | tr '\n' ' ')"
  g="$g/ $(ls -A "$ST_D/victim/deopt-diff.out" 2>/dev/null | tr '\n' ' ')"
  rm -rf -- "$ST_D/victim"
  st_check "W04 the baseline directory of pair a is a link to a directory -> refused, nothing written behind it" \
    "$g" "exit 2|suite-run: a: $ST_D/base/a $w|$l|the directory behind it holds deopt-diff.out keep / keep "
  st_pkg; st_pair a "$ST_G"; st_pair b "$ST_G"; st_tool deopt-diff 0 "$S"
  mkdir -p -- "$ST_D/base"; ln -s nowhere "$ST_D/base/b" 2>/dev/null || true
  st_run
  st_check "W05 the baseline directory of pair b is a dangling link -> refused, nothing of pair a ran or was made" \
    "$(st_bw)|base/a $(st_has "$ST_D/base/a")" "exit 2|suite-run: b: $ST_D/base/b $w|$l|base/a no"
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  rm -rf -- "$ST_D/bl" "$ST_D/rb"; mkdir -p -- "$ST_D/rb"; ln -s "$ST_D/rb" "$ST_D/bl" 2>/dev/null || true
  st_run0 --tools "$ST_D/tools" --node "$ST_D/node" --baseline "$ST_D/bl" "$ST_D/pkg"
  g="$(st_bw)|.txt behind the link $(st_has "$ST_D/rb/a/deopt-diff.txt")"
  rm -rf -- "$ST_D/bl" "$ST_D/rb"
  st_check "W06 --baseline itself is a link to a directory (control): the pair runs, its baseline behind the link" \
    "$g" "exit 0|a deopt-diff: VERDICT SAME (exit 0), new baseline|$x|.txt behind the link yes"
  bad=""
  for t in txt txt.new head.txt prev.txt log err; do
    st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
    mkdir -p -- "$ST_D/base/a/deopt-diff.$t"
    st_run
    g=$(st_bw)
    [[ "$g" == "exit 2|suite-run: a: $ST_D/base/a/deopt-diff.$t exists and is not a regular file|$l" ]] \
      || bad="$bad[.$t: $g] "
  done
  st_check "W07 a directory where a baseline file of the tool goes (.txt .txt.new .head.txt .prev.txt .log .err)" \
    "${bad:-six of six refused, nothing spawned or made}" "six of six refused, nothing spawned or made"
  bad=""
  for t in txt txt.new head.txt prev.txt log err; do
    st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
    mkdir -p -- "$ST_D/base/a"; printf 'keep\n' >"$ST_D/v.txt"
    ln -s "$ST_D/v.txt" "$ST_D/base/a/deopt-diff.$t" 2>/dev/null || true
    st_run
    g="$(st_bw)|the file behind it: $(st_flat "$ST_D/v.txt")"
    [[ "$g" == "exit 2|suite-run: a: $ST_D/base/a/deopt-diff.$t $w|$l|the file behind it: keep|" ]] \
      || bad="$bad[.$t: $g] "
  done
  rm -f -- "$ST_D/v.txt"
  st_check "W08 a link where a baseline file of the tool goes (the same six names) -> refused, its target untouched" \
    "${bad:-six of six refused, nothing spawned or made}" "six of six refused, nothing spawned or made"

  # Y01 - Y11: what the caller's environment, a pair name and the file modes of a package must not change.
  # Y01 - Y04 start the runner with a variable set (ST_ENV) that used to change one of its own greps, redirects or
  # globs. In Y02 / Y03 SHELLOPTS is EXPORTED, so the runner's own errexit, nounset, pipefail and monitor ride on it
  # into the fake tool as well: st_fake keeps every test it makes inside an `if` or a `||` list and reads no unset
  # variable, and it runs to its end there (measured on bash 3.2 and 5.3) -- these rows need no other fake.
  # Y01: GREP_OPTIONS=-o. BSD grep reads it: the head split came out empty and the unchanged body counted as moved.
  # GNU grep >= 3.6 ignores the variable, so there this row holds with or without the unset (no teeth, not skipped)
  b="$ST_D/pkg/bench/lite"; B="$ST_D/base/a/deopt-diff"; RL="a deopt-diff: VERDICT"
  x="suite-run: 1 run(s) over 1 pair(s): 1 SAME, 0 DIFF, 0 NO-VERDICT"
  w="exit 0|a deopt-diff: VERDICT SAME (exit 0), new baseline|$x|spawns 1|tmp 0"
  st_pkg; st_pair a "$ST_G"; st_ok SAME "body one"; st_tool deopt-diff 0 "$OKT"; rm -f -- "$ST_D/b1"
  ST_ENV=(GREP_OPTIONS=-o); st_run; a=$R_RC
  cp -- "$B.txt" "$ST_D/b1" 2>/dev/null || true
  st_tool deopt-diff 0 $'other head\n\nbody one\n\nVERDICT SAME\n'
  ST_ENV=(GREP_OPTIONS=-o); st_run
  g="exits $a $R_RC|$(st_line)|.txt $(st_eq "$B.txt" "$ST_D/b1")|.prev.txt $(st_has "$B.prev.txt")"
  g="$g|$(st_flat "$B.head.txt")"
  # a third run under GREP_OPTIONS=-v: an unset that came after the first grep of a run (the VERDICT counts of the
  # classifier, which -o does not change) would count the other lines there and end as NO-VERDICT
  ST_ENV=(GREP_OPTIONS=-v); st_run
  x="exits 0 0|$RL SAME (exit 0)|.txt equal|.prev.txt no|other head||-v: exit 0|$RL SAME (exit 0)"
  st_check "Y01 GREP_OPTIONS=-o in the caller's environment, a second run with another head: no move, the head kept" \
    "$g|-v: exit $R_RC|$(st_line)" "$x"
  # Y02: noclobber. The second run writes over the baseline files of the first: a `>file` that refuses an existing
  # file ended it with bash's own "cannot overwrite" line. Y03: noglob. The pair glob stayed its own text: no pair
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  ST_ENV=(SHELLOPTS=noclobber); st_run; a=$R_RC
  ST_ENV=(SHELLOPTS=noclobber); st_run
  g="exits $a $R_RC|$(st_line)|spawns $(st_count '^== ' "$ST_D/led")"
  st_check "Y02 SHELLOPTS=noclobber in the caller's environment, two identical runs: the second writes over the first" \
    "$g|stderr lines with 'cannot overwrite' $(st_count 'cannot overwrite' "$ST_D/r.err")|tmp $(st_tmpn)" \
    "exits 0 0|$RL SAME (exit 0)|spawns 2|stderr lines with 'cannot overwrite' 0|tmp 0"
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  ST_ENV=(SHELLOPTS=noglob); st_run
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.out" || true)|spawns $(st_count '^== ' "$ST_D/led")"
  st_check "Y03 SHELLOPTS=noglob in the caller's environment: the pair glob still finds pair a" "$g|tmp $(st_tmpn)" "$w"
  # Y04: a BASH_ENV file is read by every bash that runs a script, this runner too. With dotglob on, the pair glob
  # took the empty directory .c for a pair (and refused it: no lite.conf)
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"; mkdir -p -- "$b/.c"
  printf 'shopt -s dotglob\n' >"$ST_D/benv"
  ST_ENV=(BASH_ENV="$ST_D/benv"); st_run
  rm -f -- "$ST_D/benv"
  g="exit $R_RC|$(st_line)|$(grep '^suite-run: ' "$ST_D/r.out" || true)|spawns $(st_count '^== ' "$ST_D/led")"
  st_check "Y04 a BASH_ENV file that sets dotglob, an empty dot-named directory beside pair a: it is no pair" \
    "$g|tmp $(st_tmpn)" "$w"
  # Y05: --node as a bare name that PATH answers through a RELATIVE entry. The runner starts in the private
  # directory (ST_CWD) with relbin first on PATH: bash names the file relbin/fakenode, a path with a slash, and the
  # runner makes it absolute. (The old test looked at the name as GIVEN, which has no slash, and refused.) Only the
  # shape is pinned -- the tool's --node starts with / and is that file -- not bash's spelling of it.
  # Y06 (control): a name bash answers with no path at all, here a builtin, is still refused, in the same words
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  rm -rf -- "$ST_D/relbin"; mkdir -p -- "$ST_D/relbin"
  cp -- "$ST_D/node" "$ST_D/relbin/fakenode"; chmod +x "$ST_D/relbin/fakenode"
  ST_CWD=$ST_D; ST_ENV=(PATH="relbin:$ST_PATH")
  st_run0 --tools "$ST_D/tools" --node fakenode --baseline "$ST_D/base" "$ST_D/pkg"
  x=$(st_led '^arg '); x=${x#"arg --node|arg "}; x=${x%%"|"*}
  a="not absolute, or not that file: $x"
  [[ "$x" != /* || ! "$x" -ef "$ST_D/relbin/fakenode" ]] || a="absolute, that file"
  g="exit $R_RC|$(st_line)|spawns $(st_count '^== ' "$ST_D/led")|the tool's --node: $a"
  g="$g|that node started: $(st_has "$ST_D/relbin/node.led")|tmp $(st_tmpn)"
  rm -rf -- "$ST_D/relbin"
  x="exit 0|a deopt-diff: VERDICT SAME (exit 0), new baseline|spawns 1|the tool's --node: absolute, that file"
  st_check "Y05 --node fakenode, found through a relative PATH entry (relbin, from the cwd): absolute, the pair runs" \
    "$g" "$x|that node started: no|tmp 0"
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  st_run0 --tools "$ST_D/tools" --node true --baseline "$ST_D/base" "$ST_D/pkg"
  st_ref Y06 "--node true, a name bash answers with no path (control)" \
    "--node: 'true' is not an executable file on PATH"
  # Y07: --only a,b beside a third pair whose own name is a, a 0x1f byte, b. The old duplicate check kept the given
  # names in one 0x1f-joined string, which "held" that name too: a third run started. This row comes straight after
  # the two that set ST_ENV / ST_CWD last, and it also reads what its two tools were handed (a hook in the fake logs
  # their cwd and PATH): both must be this self-test's own, so a hook that st_run0 did not empty shows here
  st_pkg; st_pair a "$ST_G"; st_pair b "$ST_G"; st_pair "a${US}b" "$ST_G"; st_tool deopt-diff 0 "$S"
  st_hook deopt-diff 'echo "cwd $(pwd -P)" >>"$D/led"; echo "path $PATH" >>"$D/led"'
  st_run --only a,b
  x="cwd $(pwd -P)|path $ST_PATH|"; l=$(st_led '^(cwd|path) ')
  a="this self-test's own"; [[ "$l" == "$x$x" ]] || a="NOT this self-test's own: $l"
  g="exit $R_RC|$({ grep ' deopt-diff: ' "$ST_D/r.out" || true; } | tr '\n' '|')"
  g="$g$(grep '^suite-run: ' "$ST_D/r.out" || true)|spawns $(st_count '^== ' "$ST_D/led")"
  g="$g|the third pair is there: $(st_has "$b/a${US}b/lite.conf")|cwd and PATH of the two tools: $a|tmp $(st_tmpn)"
  x="exit 0|a deopt-diff: VERDICT SAME (exit 0), new baseline|b deopt-diff: VERDICT SAME (exit 0), new baseline"
  x="$x|suite-run: 2 run(s) over 2 pair(s): 2 SAME, 0 DIFF, 0 NO-VERDICT|spawns 2|the third pair is there: yes"
  st_check "Y07 --only a,b beside a pair named a<0x1f>b: two runs, not three (and no hook of an earlier row)" \
    "$g" "$x|cwd and PATH of the two tools: this self-test's own|tmp 0"
  # Y08 - Y11: a file this uid cannot read, mode 000 (st_lock; k = `-r` is false while it is planted). Each is
  # refused before the first spawn, by name: the lite.conf (it used to reach the NUL check, behind bash's own
  # "Permission denied"), either driver (a tool was started on a file it could not read), and the script of a tool a
  # LATER pair names (pair a ran first, then that tool's run ended as a late exit 126)
  st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
  st_lock 000 "$b/a/lite.conf"; k=y; [[ ! -r "$b/a/lite.conf" ]] || k=n
  st_run; st_unlock
  st_mref "$k" Y08 "the lite.conf of pair a is mode 000" "a: lite.conf is not readable"
  for t in before after; do
    st_pkg; st_pair a "$ST_G"; st_tool deopt-diff 0 "$S"
    st_lock 000 "$b/a/$t.mjs"; k=y; [[ ! -r "$b/a/$t.mjs" ]] || k=n
    st_run; st_unlock
    x=Y09; [[ $t == before ]] || x=Y10
    st_mref "$k" "$x" "the $t.mjs of pair a is mode 000" "a: before.mjs or after.mjs is not readable"
  done
  st_pkg; st_pair a "$ST_G"; st_pair b $'tools=ic-diff\nfn=add\n'; st_tool deopt-diff 0 "$S"; st_tool ic-diff 0 "$S"
  st_lock 000 "$ST_D/tools/ic-diff.sh"; k=y; [[ ! -r "$ST_D/tools/ic-diff.sh" ]] || k=n
  st_run; st_unlock
  st_mref "$k" Y11 "the ic-diff.sh that pair b names is mode 000 (pair a is valid: nothing of it ran)" \
    "b: ic-diff.sh under $ST_D/tools is not readable"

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
# the staged options. File-mode values become absolute here, once: a relative name is joined onto the cwd, so a
# value that starts with '-' is a name from here on, never an option. Refs are left to stage_check (lib/stage.sh)
STG_OPT=0; [[ -z "$BEFORE_REF$AFTER_REF$BEFORE_FILE$AFTER_FILE" ]] || STG_OPT=1
[[ -z "$BEFORE_FILE" || "$BEFORE_FILE" == /* ]] || BEFORE_FILE="${PWD%/}/$BEFORE_FILE"
[[ -z "$AFTER_FILE" || "$AFTER_FILE" == /* ]] || AFTER_FILE="${PWD%/}/$AFTER_FILE"

# abs_dir label path: ABS = path as an absolute logical directory name, no trailing slash ("" = /); dies unless a dir
abs_dir() {
  local p="$2"
  [[ $p != -* ]] || p="./$p"
  [[ -d "$p" ]] || die "$1: not a directory: $2"
  ABS=$(cd -- "$p" 2>/dev/null && pwd) || die "$1: cannot enter the directory: $2"
  # two readings of $p: [[ -d ]] asked the kernel, which follows a link and THEN takes '..'; bash's cd cancels
  # '<link>/..' as text. Where the two name different directories, the one checked is not the one ABS names (its
  # same-named neighbour would be run): refused unless ABS is the directory as given (lib/stage.sh does the same)
  [[ "$ABS" -ef "$p" ]] || die "$1: cannot resolve the directory (a symlink before '..'?): $2"
  ABS=${ABS%/}
  nl_refuse "$1" "$ABS"
}
abs_dir "PKG_DIR" "${POS[0]}"; PKG=$ABS
if [[ -n "$TOOLS" ]]; then abs_dir "--tools" "$TOOLS"; TOOLS=$ABS
else
  # Q-LR6P-BINTOOLS (a): the default is the PHYSICAL directory of this script, the symlink chain of $0 followed (a
  # package manager's bin link lives in another directory than the tools). A $( ) drops the newlines a name ENDS
  # in, and the name left over is another file or directory, or none. Each $( ) on the way from $0 to TOOLS is
  # therefore followed by a test that what came out is still the file or directory that went in:
  #   SELF -ef $0     (the prologue's $( )): the script was started directly from such a directory (J10);
  #   TOOLS -ef SELF  (the $( ) in and around resolve_links): a link of the chain lies in such a directory (J11),
  #                   or its text ends in a newline (J13);
  #   ABS -ef TOOLS   (the $( ) below): the script is a plain file behind a symlinked directory whose PHYSICAL
  #                   name is such a name (J09). `ABS == /*` cannot be false once that $( ) worked: no row.
  # NOT caught (later unit): the name left over is a HARD LINK of this script -- that directory's tools run.
  # A newline INSIDE one of the three names kept on the way is refused by nl_refuse, as in every name the runner
  # prints (G-X6): SELF, the end of the chain, the physical name. In the directory of a directly started script
  # all three see it (J08). Each is also the only one somewhere: the first in J14 (just the path of $0 holds
  # it), the second in J15 (just a link's text), the third in J12 (just the physical name). In J14 and J15 the
  # directory itself is clean: the refusal is for the path to it. A newline in none of the three (a `..` in $0
  # steps over it, or a middle link is followed on to a clean name) is not refused: the right tools run.
  # No row reaches `cannot enter it`: once `TOOLS -ef SELF` holds, the directory of TOOLS was just searched, so
  # only a directory that changes in between, or a `pwd -P` that fails, gets there (J13 did, before that test).
  # No row for the exit after a resolve_links die (Q-LR7E-NOROW (a)): its text prints the path, newline and
  # all (lib unit), and a row from the reviewer's d5 would pin a forged line. A loop behind a dropped newline
  # gets to that exit with a clean text (`symlink chain too long`): no row either, until the lib unit.
  DT="the default --tools (the directory of this script)"
  nl_refuse "$DT" "$SELF"
  [[ "$SELF" -ef "$0" ]] || die "$DT: cannot name it (give --tools DIR)"
  TOOLS=$(resolve_links "$SELF") || { DIED=1; exit 2; }   # its die ran in the $( ): the refuse_live idiom
  [[ "$TOOLS" -ef "$SELF" ]] || die "$DT: cannot name it (give --tools DIR)"
  nl_refuse "$DT" "$TOOLS"; TOOLS=${TOOLS%/*}/
  ABS=$(cd -P -- "$TOOLS" 2>/dev/null && pwd -P) || die "$DT: cannot enter it (give --tools DIR)"
  [[ "$ABS" == /* && "$ABS" -ef "$TOOLS" ]] || die "$DT: cannot name it (give --tools DIR)"
  TOOLS=${ABS%/}; nl_refuse "$DT" "$TOOLS"
fi

# node: resolved once, never started here
if [[ "$NODE_ARG" == */* ]]; then NODE_BIN=$NODE_ARG
else NODE_BIN=$(command -v -- "$NODE_ARG" 2>/dev/null) || die "--node: '$NODE_ARG' not found on PATH"; fi
[[ "$NODE_BIN" == /* ]] || { [[ "$NODE_BIN" == */* ]] || die "--node: '$NODE_ARG' is not an executable file on PATH"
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
# lite_in phys: 0 iff the physical path is PKG_DIR/bench/lite or below it. The text compare, then every physical
# ancestor by -ef (device + inode): a case-folding or normalizing file system gives one directory many spellings
lite_in() {
  local x="$1"
  [[ "$x" != "$LITE_P" && "$x" != "$LITE_P"/* ]] || return 0
  while [[ -n $x ]]; do
    [[ ! "$x" -ef "$LITE" ]] || return 0
    x=${x%/*}
  done
  return 1
}
if [[ "$BASE" -ef "$LITE" ]] || lite_in "$BASE_P"; then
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
  for o in tools fn v8-flags runs module; do
    if [[ "$o" == "$1"* || "$1" == "$o"* ]]; then printf ' (did you mean %s?)' "$o"; return 0; fi
  done
  for t in $TOOL_NAMES; do
    for x in $(extras_of "$t"); do
      o="$t.$x"
      if [[ "$o" == "$1"* || "$1" == "$o"* ]]; then printf ' (did you mean %s?)' "$o"; return 0; fi
    done
  done
}
# pair_form name dir module: the pair's form, by what the pair holds. Staged = driver.mjs + module=<REL>; two-driver
# = before.mjs + after.mjs and no module=. Sets PF_B / PF_A (the two driver paths every tool of a two-driver pair
# gets; a staged pair gets its own in pass 2, from stage_write), PF_SAME (0 here; pass 2 sets 1 for a byte-identical
# stage) and PF_SG (a staged pair: its index in the SG_* arrays; else empty).
# The shape of module= is the runner's own refusal (Q-LR5S-MODSHAPE: one rule for both modes, lib/stage.sh's ref-mode
# rule): relative, no empty, '.' or '..' segment. It comes before the staging-option checks and before stage_check.
# A staged pair goes through stage_check (lib/stage.sh) HERE, in pass 1, with POS=(), DRIVER = its driver.mjs, REPO =
# PKG_DIR, OUT = BASE/<name> and MODULE = module= (ref mode) or "" (file mode: the module name is --after's file
# name): every refusal comes before the first spawn, and the snapshot pins the two ref shas, so a ref that moves
# after pass 1 cannot change what pass 2 stages. BEFORE_FILE / AFTER_FILE are absolute already (stage_check leaves
# them as they are) and are the same for every pair: they need no snapshot.
SG_MODE=(); SG_NAME=(); SG_DRV=(); SG_AB=(); SG_AA=(); SG_SB=(); SG_SA=(); SG_REPO=(); SG_MOD=()
pair_form() {
  local s="$BASE/$1/stage" x
  PF_B=""; PF_A=""; PF_SAME=0; PF_SG=""
  if [[ ! -e "$2/driver.mjs" && ! -L "$2/driver.mjs" ]]; then
    [[ -z "$3" ]] || die "$1: module= is the staged form's key (driver.mjs + module=<REL>): this pair has no driver.mjs"
    [[ -f "$2/before.mjs" ]] || die "$1: before.mjs is missing or not a regular file"
    [[ -f "$2/after.mjs" ]] || die "$1: after.mjs is missing or not a regular file"
    [[ -r "$2/before.mjs" && -r "$2/after.mjs" ]] || die "$1: before.mjs or after.mjs is not readable"
    PF_B="$2/before.mjs"; PF_A="$2/after.mjs"
    return 0
  fi
  for x in before.mjs after.mjs; do
    [[ ! -e "$2/$x" && ! -L "$2/$x" ]] \
      || die "$1: driver.mjs (the staged form) together with $x (the two-driver form): keep one form"
  done
  [[ -n "$3" ]] || die "$1: driver.mjs (the staged form) needs a module=<REL> line in lite.conf"
  [[ "$3" != /* ]] || die "$1: module= must be relative to the top of the git repository, got '$3'"
  case "/$3/" in
    */./*|*/../*|*//*) die "$1: module= must not have an empty, '.' or '..' segment, got '$3'" ;;
  esac
  [[ $STG_OPT -eq 1 ]] || die "$1: a staged pair (driver.mjs + module=) needs --before-ref REF --after-ref REF" \
    "or --before FILE --after FILE"
  POS=(); DRIVER="$2/driver.mjs"; REPO=$PKG; OUT="$BASE/$1"; MODULE=$3
  if [[ -z "$BEFORE_REF$AFTER_REF" ]]; then   # file mode (half an option pair is stage_check's refusal)
    MODULE=""
    [[ -z "$BEFORE_FILE" || -z "$AFTER_FILE" || "$(basename -- "$3")" == "$(basename -- "$AFTER_FILE")" ]] \
      || die "$1: file mode: module=$3 names the file '$(basename -- "$3")', --after is" \
        "'$(basename -- "$AFTER_FILE")' (the driver imports the module by that name: the two must be equal)"
  fi
  # the runner's own leftover check, before stage_check: any BASE/<name>/stage here was made by another invocation
  # (a symlink is left to stage_check). It is refused and never removed: sr_cleanup knows only a stage made below
  [[ ! -e "$s" || -L "$s" ]] || die "$1: $s exists, left by an interrupted run: remove it, then run again"
  STAGE_ABS_B=""; STAGE_ABS_A=""; STAGE_SHA_B=""; STAGE_SHA_A=""
  stage_check
  PF_SG=${#SG_NAME[@]}
  SG_MODE+=("$STAGE_MODE"); SG_NAME+=("$STAGE_NAME"); SG_DRV+=("$STAGE_DRIVER"); SG_AB+=("$STAGE_ABS_B")
  SG_AA+=("$STAGE_ABS_A"); SG_SB+=("$STAGE_SHA_B"); SG_SA+=("$STAGE_SHA_A"); SG_REPO+=("$REPO"); SG_MOD+=("$MODULE")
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
  # SEEN_ONLY: the names given so far, each compared whole. (One 0x1f-joined string also "held" a pair whose own
  # name has a 0x1f byte between two given names.) The ${A[@]+...} form: bash 3.2 + set -u on an empty array
  SEEN_ONLY=()
  for n in "${CSV[@]}"; do
    for x in ${SEEN_ONLY[@]+"${SEEN_ONLY[@]}"}; do
      [[ "$x" != "$n" ]] || die "--only: '$n' given twice"
    done
    SEEN_ONLY+=("$n")
    ok=0
    for x in "${ALL[@]}"; do [[ "$x" != "$n" ]] || ok=1; done
    [[ $ok -eq 1 ]] || die "--only: no pair named '$n' under PKG_DIR/bench/lite/"
  done
  for x in "${ALL[@]}"; do   # SEL keeps ALL's order
    for n in ${SEEN_ONLY[@]+"${SEEN_ONLY[@]}"}; do [[ "$x" != "$n" ]] || { SEL+=("$x"); break; }; done
  done
else
  # a run without --only (Q-SR150-HIDDEN, Q-SR150-HIDDEN-ONLY, Q-B1-HIDDEN000): three kinds of entry the `*/` glob
  # above passes over in silence are refused here, before any spawn. A link under a plain name that leads nowhere:
  # a pair somebody meant to have. A dot-named directory that carries a lite.conf: a pair that would never be run.
  # A dot-named directory (or a dot-named link to one) without the search bit: whether it carries a lite.conf
  # cannot be seen, so it is refused, never guessed (uid 0 searches any directory: there the lite.conf test decides).
  # What is left alone, as no pair: a searchable dot-named directory with no lite.conf (a cache), an editor's
  # `.#name` lock link, a plain file, and a dot-named link whose target cannot be stat-ed, which reads as a dangling
  # link (Q-B3A-HIDDENLINK-UNSTAT).
  # A pattern that matched nothing arrives as its own text, which names no entry: no test holds for it
  for d in "$LITE"/* "$LITE"/.[!.]* "$LITE"/..?*; do
    x=${d##*/}
    if [[ $x == .* ]]; then
      if [[ -d "$d" && ! -x "$d" ]]; then
        nl_refuse "pair name" "$x"
        die "$x: a hidden directory that cannot be searched is never run (fix its mode, or move it out of bench/lite)"
      fi
      if [[ -d "$d" ]] && [[ -e "$d/lite.conf" || -L "$d/lite.conf" ]]; then
        nl_refuse "pair name" "$x"
        die "$x: a hidden directory with a lite.conf is never run (rename it, or move it out of bench/lite)"
      fi
    elif [[ -L "$d" && ! -e "$d" ]]; then
      nl_refuse "pair name" "$x"
      die "$x: a dangling symlink under PKG_DIR/bench/lite is not a pair (remove it or repair it)"
    fi
  done
  SEL=("${ALL[@]}")
fi

NP=0; NPAIRS=0; PN=(); PT=(); PA=(); PD_B=(); PD_A=(); PSAME=()   # per-run parallel arrays (PA: argv, 0x1f-joined)
PG=()   # per run: its staged pair's index in the SG_* arrays, or empty (a two-driver pair)
for name in "${SEL[@]}"; do
  nl_refuse "pair name" "$name"
  pd="$LITE/$name"; conf="$pd/lite.conf"
  [[ -f "$conf" ]] || die "$name: lite.conf is missing or not a regular file"
  [[ -r "$conf" ]] || die "$name: lite.conf is not readable"   # else the NUL check below reports it
  tr -d '\000' <"$conf" | cmp -s - "$conf" || die "$name: lite.conf contains a NUL byte"
  [[ ! -e "$BASE/$name" || -d "$BASE/$name" ]] || die "$name: $BASE/$name exists and is not a directory"
  # the pair's baseline directory: never a link (BASE itself may be one), never PKG_DIR/bench/lite or inside it
  [[ ! -L "$BASE/$name" ]] || die "$name: $BASE/$name is a symlink (refused: the writes would follow it)"
  base_phys "$BASE/$name"
  [[ ! "$BASE/$name" -ef "$LITE" ]] && ! lite_in "$BASE_P" \
    || die "$name: its baseline directory $BASE/$name is PKG_DIR/bench/lite or inside it (give another --baseline)"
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
    [[ -r "$TOOLS/$t.sh" ]] || die "$name: $t.sh under $TOOLS is not readable"   # else its run is a late exit 126
    # the six files a run of this tool writes or renames under the pair's baseline directory: no link, no non-file
    for bf in txt txt.new head.txt prev.txt log err; do
      bf="$BASE/$name/$t.$bf"
      [[ ! -L "$bf" ]] || die "$name: $bf is a symlink (refused: the writes would follow it)"
      [[ ! -e "$bf" || -f "$bf" ]] || die "$name: $bf exists and is not a regular file"
    done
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
    PN+=("$name"); PT+=("$t"); PA+=("$a"); PD_B+=("$PF_B"); PD_A+=("$PF_A"); PSAME+=("$PF_SAME"); PG+=("$PF_SG")
    NP=$((NP + 1))
  done
  NPAIRS=$((NPAIRS + 1))
done
[[ $NP -gt 0 ]] || die "no run: no selected pair names a tool"
if [[ $STG_OPT -eq 1 && ${#SG_NAME[@]} -eq 0 ]]; then
  x=""
  for a in --before-ref --after-ref --before --after; do [[ "$GOTOPT" != *" $a "* ]] || x="$x${x:+ / }$a"; done
  die "$x given, but no selected pair is a staged pair (driver.mjs + module=): nothing to stage"
fi

# ---------------------------------------------------------------------------------------------
# pass 2 helpers: argv builder, classifier, demotion (A3), the stage of a staged pair, run-line printer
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
# demote_same i: A3 -- a conforming DIFF (ST 1) of a byte-identical staged pair is run-to-run noise: NO-VERDICT.
# SAME, NO-VERDICT, nonconforming and timed-out runs are left as they are; PSAME is 0 for every two-driver pair
demote_same() {
  [[ ${PSAME[$1]} -eq 1 && $ST -eq 1 ]] || return 0
  ST=2; WORD=NO-VERDICT; NOTE=", before and after modules are byte-identical: the DIFF is run-to-run noise"
}
# stage_pair i: before the first run of a staged pair -- restore the pair's pass-1 snapshot, write BASE/<name>/stage
# (stage_write, lib/stage.sh), print the `<name> stage:` lines, give every run of the pair its two staged drivers.
# The stage directory is made HERE (a plain mkdir: it fails on a stage that appeared after pass 1) and STAGE_DIR is
# set before stage_write, so sr_cleanup removes exactly a stage this invocation made
stage_pair() {
  local g=${PG[$1]} n=${PN[$1]} j=$1
  POS=(); OUT="$BASE/$n"; REPO=${SG_REPO[$g]}; MODULE=${SG_MOD[$g]}
  STAGE_MODE=${SG_MODE[$g]}; STAGE_NAME=${SG_NAME[$g]}; STAGE_DRIVER=${SG_DRV[$g]}
  STAGE_ABS_B=${SG_AB[$g]}; STAGE_ABS_A=${SG_AA[$g]}; STAGE_SHA_B=${SG_SB[$g]}; STAGE_SHA_A=${SG_SA[$g]}
  mkdir -p -- "$OUT"
  mkdir -- "$OUT/stage" 2>/dev/null || die "$n: cannot make $OUT/stage (it appeared after the checks, or" \
    "$OUT is not writable)"
  STAGE_DIR="$OUT/stage"
  stage_write
  printf '%s stage: before %s\n%s stage: after %s\n%s stage: driver %s\n' "$n" "$DESC_B" "$n" "$DESC_A" "$n" "$DESC_D"
  [[ $STAGE_SAME -ne 1 ]] || printf '%s stage: NOTE %s\n' "$n" \
    "before and after modules are byte-identical: this run is a null control (expect SAME)"
  while [[ $j -lt $NP && "${PG[$j]}" == "$g" ]]; do
    PD_B[$j]=$DRV_B; PD_A[$j]=$DRV_A; PSAME[$j]=$STAGE_SAME
    j=$((j + 1))
  done
}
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
  [[ -z "${PG[$i]}" || ( $i -gt 0 && "${PG[$((i - 1))]}" == "${PG[$i]}" ) ]] || stage_pair "$i"
  mkdir -p -- "$d"; rm -rf -- "$d/$t.out"; mkdir -- "$tmpi"
  build_argv "$i" "${PD_B[$i]}" "${PD_A[$i]}"
  # both forks are made with fd 2 on /dev/null (Q-LR4S-SETPGID): a `set -m` child of bash 3.2 can write "child
  # setpgid (P to P): Operation not permitted" to the fd 2 it had AT FORK, before its own redirections. The real
  # stderr waits on fd 9 (Q-LR5S-WDFD) and BOTH forks close it: fd 9 survives an exec, so the tool would hand it to
  # everything it starts, and the watchdog subshell never execs, so it would hold it for --timeout + 3 s (a reader
  # of the runner's stderr gets no EOF from a runner that died meanwhile). A runner started with fd 2 closed has no
  # stderr to keep: the two `||` arms give the forks /dev/null all the same and close fd 2 again afterwards.
  # Q-LR5S-SIGWRAP: a signal that lands in this window is held (_sig would print to /dev/null) and runs after it
  SIG_HOLD=1
  set -m
  exec 9>&2 2>/dev/null || exec 9>&- 2>/dev/null
  env -u ME TMPDIR="$tmpi" "$BASH" "$TOOLS/$t.sh" "${ARGV[@]}" >"$o" 2>"$e" </dev/null 9>&- &
  SIG_PID=$!; SIG_PGID=$SIG_PID
  (
    sleep "$TMO" || printf '%s\n' "$?" >"$wf" || true
    printf '1\n' >"$tf" || true
    kill -TERM -- -"$SIG_PGID" 2>/dev/null || true
    sleep 3 || true
    kill -KILL -- -"$SIG_PGID" 2>/dev/null || true
  ) >/dev/null 2>&1 </dev/null 9>&- &
  SIG_WPID=$!
  exec 2>&9 9>&- || exec 2>&-
  set +m
  SIG_HOLD=""; [[ -z "$SIG_PEND" ]] || _sig "$SIG_PEND"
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
  # a staged pair's stage goes after its LAST run (the next invocation stages into the same, absent, path)
  if [[ -n "$STAGE_DIR" && ( $i -eq $NP || "${PG[$i]}" != "${PG[$((i - 1))]}" ) ]]; then
    rm -rf -- "$STAGE_DIR"; STAGE_DIR=""
  fi
done
case $worst in 0) W=SAME ;; 1) W=DIFF ;; *) W=NO-VERDICT ;; esac
printf 'suite-run: %s run(s) over %s pair(s): %s SAME, %s DIFF, %s NO-VERDICT\n' "$NP" "$NPAIRS" "$nS" "$nD" "$nN"
printf 'VERDICT %s\n' "$W"
FINAL=1
sr_cleanup
exit "$worst"
