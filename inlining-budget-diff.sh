#!/usr/bin/env bash
# inlining-budget-diff.sh -- TurboFan + Maglev inlining-DECISION diff plus a BUDGET report,
# BEFORE vs AFTER, for one or more NAMED functions, on one node binary.
#
#   ME=m0 inlining-budget-diff.sh [opts] DRIVER_BEFORE DRIVER_AFTER      # driver mode (any project)
#   inlining-budget-diff.sh [opts] --before-ref REF --after-ref REF       # lite-signal: builds from git refs
#   inlining-budget-diff.sh [opts] --before FILE --after FILE             # lite-signal: two Signal.js files
#
#   e.g. bench/inlining-budget-diff.sh --fn read.set,sharedSignalPeek --before-ref main --after-ref origin/1.6.0-dev
#
# Options
#   --fn LIST        named functions, comma/space separated (default: $ME, else m0)
#   --runs N         runs per side per tier, 2..50 (default 3). Run 1 vs runs 2..N is the null control.
#   --tiers LIST     turbo,maglev (default both)
#   --only-fn        narrow the verdict to lines that name <fn> or were made while compiling <fn> itself
#                    (blind to <fn>'s callees once <fn> is inlined into a caller; the default is not)
#   --concurrent     keep V8's concurrent recompilation (default: off, so compiles are synchronous)
#   --driver FILE    ref/file modes: driver importing './Signal.js' (default: the inline-diff driver). The import check
#                    strips // and /* */ comments and needs import, from or require before the quoted './Signal.js' on
#                    one line: a plain string holding that text passes it (Known limit); a mention in a comment is refused.
#   --repo DIR       ref mode: the git repo (default: the repo around the current directory)
#   --node BIN       node binary (default: $NODE, else node)
#   --v8-flags STR   extra V8 flags for BOTH sides, e.g. "--max-maglev-inlined-bytecode-size=120"
#                    Accepted: V8 flags this node lists in --v8-options -- bool as --flag or --no-flag (never
#                    --noflag), numeric as --flag=N -- except log / trace / print / prof / perf / dump / snapshot
#                    / file flags. Refused, exit 2 at the latest after one --v8-options read and before any
#                    measured run: every node option (--run, --test, --watch, --check, --inspect, --cpu-prof,
#                    --snapshot-blob, ...), every string-valued V8 flag, the tool's own flags above, and any
#                    *stress-concurrent-inlining* flag, every spelling (it implies --concurrent-recompilation in V8,
#                    which overrides the script's --no-concurrent-recompilation), before any spawn. Also refused,
#                    exit 2 after that read and before the --out dir is created: --turbolev and --turbolev-future,
#                    every spelling ("--turbolev changes which tier --trace-maglev-inlining describes; unsupported");
#                    --no-turbolev, --no-turbolev-future and the other turbolev tuning flags (--max-turbolev-inline-depth=N) pass.
#   --out DIR        artifact dir (default: $OUTDIR, else $TMPDIR/inl-diff-<timestamp>); always kept
#                    Must be new or empty: a symlinked, non-writable or non-empty raw/ dec/ bud/ ms/ stage/ is refused, exit 2.
#                    A refusal in ref / file mode can leave staged files in stage/, and a rerun needs a fresh --out.
#   --no-bytecode    skip the --print-bytecode length probe for each <fn>
#   --self-test      check the normalizer / multiset / guard on canned trace text, then exit
#
# Verdict (per tier; GATED):  exit 0 SAME, 1 DIFF, 2 NO-VERDICT (NO-VERDICT > DIFF > SAME).
#   * Decision lines are normalized (addresses, node ids, frequencies, scores, callee sizes; limits
#     are kept) and tagged with the compile unit they were made in ([step@TF], [read@ML#2]; taken
#     from --trace-opt, so a decision that moves to another caller is a DIFF). TurboFan keeps
#     Inlining / Cannot consider / Not inlining / Not considering, Maglev keeps == Inlining /
#     greedy inlining / cannot inline, and on newer V8 SKIP / INLINE / budget exhausted. Same line
#     set as lite-signal 1.6.0-dev bench/inline-diff.mjs, plus the unit tag and the newer format.
#   * Compared as a MULTISET (sort | uniq -c, never sort -u): inlined at 2 sites -> 1 site is a DIFF.
#   * Guard: a run with no decision line naming <fn> and no completed compile of <fn> by that tier (a unit that
#     reached `[completed compiling`; an aborted compile is no evidence) is NO-VERDICT, never "identical".
#     --concurrent attributes no compile, so there only a decision line counts.
#     The default scope is every decision line of the compile units that involve a named <fn> (a unit that compiles
#     <fn>, or has a decision line naming it), so the diff is printed once per tier for all <fn>; --only-fn gives one
#     diff per <fn>. A unit that involves no named <fn> is never part of the verdict: node compiles its own functions
#     (normalizeString, node:path) or not with the length of the driver's path, which differs between the two sides.
#     --concurrent has one unit "*" (no attribution), so there a DIFF in which no differing line names a <fn> is NO-VERDICT.
#   * Null control: all before runs must match each other, and all after runs, else NO-VERDICT.
#   * A driver that exits non-zero, or a tier that prints no trace at all, is NO-VERDICT.
#   * Driver output glued to a V8 compile line (no newline before it) is NO-VERDICT, exit 2; not checked under --concurrent.
#   * Without --concurrent, a run whose trace has a line starting `[compiling method ` with ConcurrencyMode::kConcurrent
#     is NO-VERDICT, exit 2 ("background compile (--no-concurrent-recompilation overridden by a V8 flag implication)": a
#     compile off the main thread makes the trace a race). Only compile lines count: `[marking ...` says kConcurrent on every run.
#   * Function names: V8 prints a name raw, line breaks included, so a name can hold text that reads as V8's own
#     lines. Without --concurrent a run is NO-VERDICT, exit 2 ("a function name can stand in for V8's own lines"),
#     when a line starts as a V8 line that holds a name but does not end as V8 ends it, ends as one but does not
#     start as one, holds one name too many, or is an inlining decision outside every compile record. Any line
#     break in a printed name ends here, harmless or not; `ul > li` or `a {b}` does not. Two threads that print at
#     once can end here too.
#     Not excluded: a name whose first line ends as V8 ends every line it prints that name in (its last line can then
#     be made to pass too). That needs a function V8 prints in few forms of line: marked and never compiled, only
#     rejected (either tier), only inlined (Maglev), or a Wasm function.
#     --concurrent is not checked (V8's threads cut lines there): a line break in a name can add or hide a decision.
#     --fn matches the whole printed name: `a>b`, `a b`, ` a`, `a@b` or `a (sfi` is never `a`. Not told apart:
#     functions of one name; names that differ only by a colour code or by a TAB for a blank; and a name that holds
#     `<SharedFunctionInfo b` in a `Not inlining` line (under --concurrent in any line).
#     V8 15.6 pads the name in an INLINE / SKIP line with blanks up to 30 bytes, so `a ` (blanks at the end) prints
#     there as `a`. A run (also under --concurrent) is NO-VERDICT, exit 2 ("a function name that ends in blanks
#     reads as a --fn name"), when such a line prints a --fn name and a `<JSFunction NAME (sfi = 0x` or
#     `<SharedFunctionInfo NAME>, reason: ` text of that run holds it with blanks at its end. Not told apart there:
#     `a ` when the run has no such text; `b` and `b ` when --fn names neither; a callee named with 1 to 30 blanks
#     and an anonymous one. A longer name is read whole, up to V8's colour code behind it.
#     In a Maglev trace a line that starts `INLINE ` or `SKIP ` (anything but A-Z, a-z, `=` in front is ignored) and
#     is not exactly V8's own line, colour codes included, is NO-VERDICT, exit 2 ("cannot normalize"), also under
#     --concurrent: driver output that starts so, a driver that sets --no-log-colour, an ESC byte in a function name,
#     a line break in one that cuts the line, or two threads that print into one line. Not detected: text with no line
#     break that another thread writes into the name or the reason.
#
# Budget report (REPORTED from run 1, NEVER part of the verdict):
#   * bytecode length of each <fn> (from --print-bytecode; a torn stream prints ?) and every limit it crosses;
#     node's stdout and stderr go to one temp file per side, ${TMPDIR:-/tmp}/inlining-budget-diff.XXXXXX, never to a pipe
#     (V8's writes to a full pipe are dropped while the run ends cleanly). The file is read after node ends, then 64 KiB
#     of spaces are appended to it and it is removed. A failed mktemp or append prints "(<step> exited N)" for that side
#     (not measured; the verdict is unmoved); a failed node, tr or awk is a named die, exit 2 NO-VERDICT
#     ("bytecode probe of <fn>: <step> exited <rc>").
#     A name with a line break inside the listing can add a length that does not exist (the function's own length
#     stays in the list), or make the side print ?.
#   * per compile unit that involves <fn>: inlines, bytes charged and the cumulative budget.
#     TurboFan charges only non-small inlines and skips a candidate SILENTLY when
#     used + int(1.2 * (size + existing inlined size)) > 920 (V8 truncates the reserve; probed on
#     node v26.8.2); those are listed as "dropped".
#     Maglev budget counters ("generated N nodes. small_budget / regular_budget += B ~~> T") are reported when
#     present; V8 14.6 (node 26) prints them only for non-eager inlining.
#   * "small" CROSSES lines: TurboFan is small at <= max-inlined-bytecode-size-small (30), or <= the heapnum
#     limit (75) where a HeapNumber may cross the call; both are reported. Maglev's "greedy inlining ... small
#     function" follows max-maglev-eager-inlined-bytecode-size (< 30): measured on node v26.8.2, the cutoff was 29,
#     24 and 35 with that flag at 30, 25 and 36, and did not move with ...-size-small. The single-inline lines
#     (<= 460, < 100) match V8's own messages.
#   * Dropped candidates count call sites by node id ("- candidate: JSCall node #N"): inlining one callee can
#     expose new sites of another, so a site seen only in a later round still counts.
#   * --concurrent merges all compiles into one unit "*" (and interleaves lines): its used / dropped / model are "-".
#   * Limits this binary does not report fall back to node 26 defaults, and a NOTE lists them.
# Maglev probe (maglev in --tiers): after every refusal and before the first driver run, one fixed probe script (a host
# that calls an 84-byte callee at 2 sites; stage/probe/ibd-probe.mjs under the out dir) runs once on this node, with
# the --v8-flags, --trace-maglev-inlining and --no-concurrent-recompilation (also under --concurrent). The maglev tier
# gives a verdict only when this V8's Maglev trace names that callee exactly twice in the host's completed Maglev unit
# (not its OSR or a later unit); else the maglev tier is NO-VERDICT and its driver runs are skipped: "the Maglev probe
# did not tier up" (no Maglev unit: node 22, where Maglev does not run by default) or "this V8's Maglev trace does not
# print non-small eager inlines" (measured on node 24 / V8 13.6 and node 27.0.0-alpha / V8 15.6 with default flags;
# node 26 / V8 14.6 passes). Use --tiers turbo there. A failed probe run (node exits non-zero, glue, a background
# compile) is NO-VERDICT, exit 2.
# Artifacts: raw/ dec/ bud/ ms/ under the out dir, plus all.<tier>.diff.txt (<fn>.<tier>.diff.txt with
# --only-fn), budget.<tier>.tsv (every unit, both sides) and report.txt (this output). stage/*.names has one line per
# line of the dec/ file: the callee name of a V8 15.6 INLINE / SKIP line, else empty.
#   The last budget.<tier>.tsv column is the TurboFan budget-model check ("-" under --concurrent): ok = the summed charged
#   inline sizes equal V8's last printed "Budget used"; ok(+N after last print) = inlines happened
#   after the last print; MISMATCH = V8 printed MORE than the model charged (the model is wrong for
#   this V8). REPORTED: a MISMATCH is printed as a NOTE and never changes the verdict.
#
# Tier: the verdict is STATISTICAL and the budget report is REPORTED. Inlining follows tier-up
# timing, so a real comparison is NEVER part of `npm test` / `npm run verify`; only --self-test is
# (canned trace text, deterministic). Run comparisons under the host quiet lock, e.g.
#   node ~/.claude/hooks/quiet-lock.mjs run "<pkg> inline-budget" -- inlining-budget-diff.sh ...
# Frozen "before" (file mode): --before, and the Watch.js beside it, must be FROZEN copies. It is
# refused with NO-VERDICT when it, or the end of its symlink chain, is git-tracked, or when it is the
# same file (device:inode) as a tracked <top>/Signal.js or <top>/<same name>, <top> = the repo around
# the current directory, around --after, around --before and its link target, and --repo. A hard
# link made from outside all of those repos is NOT detected. File mode needs git for this check. Ref and file modes refuse a
# set GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, GIT_OBJECT_DIRECTORY, GIT_COMMON_DIR or GIT_CEILING_DIRECTORIES (each can make
# a tracked --before read as untracked): each repo is found from its path. Driver mode does not read them.
# Ref mode (--before-ref) is frozen by construction.
# Newer V8 (> 14.6): the SKIP / INLINE / colour / emoji formats and the capital-G "Generated N nodes." budget counter are
# checked in --self-test on real node 27.0.0-alpha.0 (V8 15.6) bytes; a released node 27 is unverified. The lowercase
# "generated N nodes. regular_budget += B ~~> T" line is V8 14.6's own (node v26.8.2, non-eager inlining).
# Any unexpected failure (a command that fails outside the checks above) exits 2 NO-VERDICT, never 1.
# Known limits: a refusal after the --out dir is created (a wrong mode combination or driver count, a DRIVER_BEFORE /
# DRIVER_AFTER path or --before / --after not found, an unknown --before-ref) leaves empty raw/ dec/ bud/ ms/ stage/ and
# a 0-byte report.txt there, and a rerun on that OUT is accepted; a refusal after files were staged (ref / file mode: an
# unknown --after-ref, a bad --driver) and a run that fails later (raw/ and report.txt partly written) leave a non-empty
# subdir, so a rerun on that OUT is refused. A refusal before the first write (an unknown option, a bad --runs or --fn,
# --v8-flags, the --out checks) leaves OUT as it was. Turbolev: when this node's --v8-options shows --turbolev or
# --turbolev-future on by default, or a listed default reads as neither on nor off, every tier is NO-VERDICT, exit 2
# ("Turbolev is on by default in this V8" / "cannot read the --turbolev default"), a refusal after the --out dir is
# created and before any driver spawn (driver mode leaves the empty subdirs above; ref / file mode also its staged files).
# A V8 that lists neither flag reads as off (ruling Q-B62-TL); if such a V8 runs Turbolev anyway, the maglev tier is
# NO-VERDICT only through its check for decision lines in TurboFan-tier (@TF) units, which --concurrent (units carry no
# tag) turns off. Driver output glued to a V8 compile line is a real case: it was
# observed on node v26.8.2 in front of a Maglev OSR compile; a glued TurboFan header is UNVERIFIED (never observed on a
# real node). Also refused, exit 2: --turbolev or --turbolev-future in --v8-flags; a report.txt under --out that is a
# symlink, not a regular writable file or hard-linked
# elsewhere; an input file of this run (a DRIVER, --driver, --before or --after) that is OUT/report.txt or
# OUT/budget.<tier>.tsv / OUT/<key>.<tier>.diff.txt ("is an input file of this run"), or a symlink / hard link there (key:
# all and each --fn name, every listed tier; "is a symlink" / "has another hard link"), or anything there that is not a
# regular writable file ("cannot write"); an fn or tier given twice;
# a newline or a CR in --fn, --runs, --tiers, --v8-flags, --node or an option name;
# a value option given twice; --self-test with any other argument; a --v8-flags of
# only blanks; --before and --after the same file; an empty value on a value option; --runs of
# more than 2 digits (even 003); a failed <node> -p probe; a value on -h, --help, --self-test, --only-fn, --concurrent or
# --no-bytecode ("<flag> takes no value"); an empty --tiers; a backslash in --out, or in the current directory for a relative
# --out; an = in the resolved node path; a DRIVER_BEFORE / DRIVER_AFTER whose directory does not resolve to the file named (a
# symlink before '..'). Signals: SIGINT / SIGTERM / SIGHUP during a trace run or a bytecode probe run SIGKILLs that run
# at once (its output is never read), then "inlining-budget-diff: interrupted (SIG<NAME>)" + VERDICT NO-VERDICT on stderr
# and as the last two lines of OUT/report.txt (OUT, the default inl-diff-<timestamp> included, is kept, as after any
# refusal), exit 2; one during the -p / --v8-options probes takes effect when that step ends; a signal after FINAL is set
# (the step right after the verdict line) changes nothing; one that lands while the verdict line is still being written
# ends exit 2 with a second VERDICT NO-VERDICT line.
# Bytecode probe temp file: one inlining-budget-diff.XXXXXX in TMPDIR per probe, removed right after (also by the EXIT
# trap on any other exit, a signal included); a signal inside the mktemp that makes it, or a SIGKILL of the tool, can
# leave one behind. A TMPDIR that was full during the probe and freed before the 64 KiB append still passes that check, so a cut
# stream can read as a shorter length. Bytecode probe tear: driver output (a Worker's writes, say) interleaved with the
# --print-bytecode text prints ? for that side on a glued or broken header, a length line that is not exactly
# "Bytecode length: <digits>", a header with no length before the next header or EOF, or an orphan length; a driver
# write that starts with a newline, or with digits then a newline, inside or right after a length's digits is not
# detected: the length reads short or as other digits.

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
trap 'rc=$?; if [[ -z $FINAL ]]; then set +e; [[ -n $DIED ]] || printf "inlining-budget-diff: unexpected error (exit %s)\nVERDICT NO-VERDICT\n" "$rc" >&2; exit 2; fi' EXIT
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
  DIED=1; printf 'inlining-budget-diff: interrupted (SIG%s)\nVERDICT NO-VERDICT\n' "$1" >&2; exit 2
}
sig_arm() { trap '_sig INT' INT; trap '_sig TERM' TERM; trap '_sig HUP' HUP; }
drv_wait() { SIG_PID=$!; DRV_RC=0; wait "$SIG_PID" || DRV_RC=$?; SIG_PID=""; }   # the job just started with &
DRV_RC=0
sig_arm
REPORT=""   # die reads it: an inherited $REPORT is never a report file
SELF="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
export LC_ALL=C   # byte-wise sort / awk: stable multisets, emoji stripped as bytes

# ---------------------------------------------------------------------------------------------
# awk programs (POSIX awk: mawk, gawk, BSD awk)
# ---------------------------------------------------------------------------------------------

# The one name rule, put in FRONT of NORMALIZE / GUARD / SCOPE / BUDGET. V8 prints a function name raw, so a name ends
# at the LAST ending V8 prints for it in that line, never at the first byte that looks like one: `a>b`, `a>}b`, `a b`,
# `a@b` and `a (sfi` are not `a`. The endings: `>}` in a decision line, `>` in `== Inlining` (the line ends there),
# ` (sfi = 0x` in a compile line. A unit key is NAME@TIER[-OSR][#N], written by NORMALIZE_AWK: its tag is cut from the
# END.
# shellcheck disable=SC2016
NAME_AWK='
function lastpos(s, e,   n, m, t, i) {           # position of the last e in s, 0 = none
  if (index(s, e) == 0) return 0
  n = 0                                          # characters cut in front; halving s keeps a long line linear
  while ((m = int(length(s) / 2)) >= length(e)) {
    t = substr(s, m + 1)
    if (index(t, e) > 0) { n += m; s = t } else s = substr(s, 1, m + length(e) - 1)
  }
  while ((i = index(s, e)) > 0) { n += i; s = substr(s, i + 1) }
  return n
}
# the name in the k-th <SharedFunctionInfo NAME> of a decision line (1 = the callee, 2 = the caller of "into"); no
# name = "(anon)", no such text = "?"
function sfi(s, k,   i, n, eq, cc) {
  eq = (s ~ /^== Inlining /); cc = (s ~ /^Cannot consider /)
  while (k-- > 0) { i = index(s, "<SharedFunctionInfo"); if (i == 0) return "?"; s = substr(s, i + 19) }
  i = index(s, "<SharedFunctionInfo"); if (i > 0) s = substr(s, 1, i - 1)
  # "Cannot consider NAME>} for inlining with <FeedbackVector[N]>} (reason: R)": its own second ending goes first
  if (cc) sub(/ for inlining with 0x[0-9a-f]* [{]0x[0-9a-f]* <FeedbackVector\[[0-9]+\]>[}] \([^<>]*\)$/, "", s)
  if (eq) n = lastpos(s, ">")
  else n = lastpos(s, ">}")
  return (n == 0) ? "?" : (n == 1) ? "(anon)" : substr(s, 2, n - 2)
}
function base(u) { sub(/@(TF|ML|[?])(-OSR)?(#[0-9]+)?$/, "", u); return u }
# does decision line l name g? c = its line of the names file: the callee of a V8 15.6 INLINE / SKIP line, else empty
function names(l, c, g) { if (c != "") return c == g; return sfi(l, 1) == g || sfi(l, 2) == g }
'

# raw trace -> dec (unit TAB normalized decision line) + bud (budget events, raw numbers) + nam (one line per dec
# line: the name in the name column of a V8 15.6 INLINE / SKIP line, else empty; in dec only a space ends that name);
# exit 3 when a Maglev line that starts INLINE / SKIP is not V8's own line, byte for byte (framed()). A TAB in a name
# is written as a space: a TAB ends a field; every other byte of a name is kept, blanks and CRs too, but a name column
# of 30 bytes loses the blanks at its end (V8 pads it with them). So exit 4 when such a column reads as a --fn name
# (-v fns, space separated) that another line of the trace holds whole with blanks at its end. A name over 30 bytes is
# read whole: V8 pads none of it
# shellcheck disable=SC2016
NORMALIZE_AWK=$NAME_AWK'
function trim(s) { sub(/^[ \t\r]+/, "", s); sub(/[ \t\r]+$/, "", s); return s }
# a Maglev line with every run of blanks folded to one, but the bytes of the name in it kept (a TAB as a space). A
# line with no name, or cut before the ending of its name, is folded whole
function fold(s,   i, n, b, c) {
  b = ""; i = index(s, "<SharedFunctionInfo")
  if (i > 0) {
    b = substr(s, 1, i + 18); c = substr(s, i + 19); gsub(/[ \t]+/, " ", b)
    n = lastpos(c, (b ~ /^== Inlining /) ? ">" : ">}")
    if (n > 0) { s = substr(c, n); c = substr(c, 1, n - 1); gsub(/\t/, " ", c); b = b c }
    else b = ""
  }
  gsub(/[ \t]+/, " ", s); sub(/[ \r]+$/, "", s)
  return b s
}
# blk[NAME] = 1 when line s holds, between the first b and the last e, NAME and then only blanks. A --fn name
# holds no blank, so the first blank ends it. The second return and p > 1 only save work: no --fn name is empty
function tailed(s, b, e,   p) {
  if ((p = index(s, b)) == 0) return
  s = substr(s, p + length(b)); if ((p = lastpos(s, e)) == 0) return
  s = substr(s, 1, p - 1); p = index(s, " ")
  if (p > 1 && substr(s, p) !~ /[^ ]/) blk[substr(s, 1, p - 1)] = 1
}
# r = the raw line, l = the same line without its colours and [ML:n], k = its kind (7 bytes). V8 15.6 prints k ESC[0m
# ESC[96m FIELD ESC[0m blank REASON ESC[0m; FIELD = the name, padded with blanks up to 30 bytes. Returns FIELD when
# the line is exactly that, with no other code behind FIELD; else "". V8 prints no FIELD under 30 bytes
function framed(r, l, k,   z, i, c) {
  z = "\033[0m"; if ((i = index(r, k z "\033[96m")) == 0) return ""
  r = substr(r, i + 16); i = index(r, "\033")
  if (i < 31) return ""
  c = substr(r, 1, i - 1)
  return (substr(l, 8, i) == c " " && r == c z substr(l, i + 7) z) ? c : ""
}
function num_after(s, re, skip) { return match(s, re) ? substr(s, RSTART + skip, RLENGTH - skip) : "" }
function addr(l,   o, c) {                       # collapse V8 addresses only: a 0x at line start or after a space, { or (
  # (the only address contexts in real traces; Q-B62-ADDR); after any other byte, ASCII or not, it is part of a name (h0x1)
  o = ""
  while (match(l, /0x[0-9a-fA-F]+/)) {
    c = (RSTART > 1) ? substr(l, RSTART - 1, 1) : ""
    o = o substr(l, 1, RSTART - 1) ((c == "" || c == " " || c == "{" || c == "(") ? "0x" : substr(l, RSTART, RLENGTH))
    l = substr(l, RSTART + RLENGTH)
  }
  return o l
}
# unit key of a compile line, its completion and its abort: <JSFunction NAME (sfi = A)> (target X), plus " OSR" when it
# follows (an OSR and a non-OSR unit of one function never share a key); "" when the line has no such text
function ukey(s,   i, j) {
  i = index(s, "<JSFunction "); if (i == 0) return ""
  s = substr(s, i); j = index(s, "> (target "); if (j == 0) return ""
  i = index(substr(s, j + 10), ")"); if (i == 0) return ""
  j = j + 9 + i
  return substr(s, 1, j) ((substr(s, j + 1, 4) == " OSR") ? " OSR" : "")
}
function norm_turbo(l) {
  l = addr(l); gsub(/#[0-9]+/, "#N", l)
  gsub(/frequency [0-9.eE+-]+/, "frequency F", l); gsub(/took [0-9.]+ ?ms/, "took T ms", l)
  return l
}
function norm_maglev(l) {
  l = addr(l); gsub(/frequency \([0-9.eE+-]+\)/, "frequency (F)", l)
  gsub(/max-size \(/, "@MAXSIZE@", l); gsub(/size \([0-9]+\)/, "size (S)", l); gsub(/@MAXSIZE@/, "max-size (", l)
  gsub(/Score: ?[0-9.]+/, "Score: F", l); gsub(/Node: n[0-9]+/, "Node: nN", l)
  gsub(/\([0-9]+ \+ [0-9]+ >/, "(U + S >", l); gsub(/exhausted \([0-9]+ >/, "exhausted (U >", l)
  gsub(/took [0-9.]+ ?ms/, "took T ms", l)
  return l
}
function reason_of(l,   p) {
  if ((p = index(l, "(reason: ")) > 0) { l = substr(l, p + 9); sub(/\)$/, "", l); return l }
  if ((p = index(l, " because ")) > 0) return substr(l, p + 9)
  if ((p = index(l, "for inlining (")) > 0) { l = substr(l, p + 14); sub(/\)$/, "", l); return l }
  if ((p = index(l, "}: ")) > 0) return substr(l, p + 3)
  return ""
}
function emit(l) { print unit "\t" l > dec; if (nam != "") print cal > nam }
function ev(s) { print s > bud }
BEGIN {
  unit = (tag == 1) ? "?" : "*"; greedy = 0
  n = split(fns, f, " "); for (i = 1; i <= n; i++) ask[f[i]] = 1
}
{
  l = $0
  gsub(/\033\[[0-9;]*[mK]/, "", l)               # ANSI colours (newer Maglev tracer)
  sub(/^\[(ML|TLV):[0-9]+\] */, "", l)            # --trace-with-compilation-id prefix
  tailed(l, "<JSFunction ", " (sfi = 0x"); tailed(l, "<SharedFunctionInfo ", ">, reason: ")
}
l ~ /^\[compiling method / {
  greedy = 0; cn = ""
  if (tag != 1) next
  nm = ""; i = index(l, "<JSFunction ")
  if (i > 0) { r = substr(l, i + 12); j = lastpos(r, " (sfi = 0x"); if (j > 1) nm = substr(r, 1, j - 1) }
  gsub(/\t/, " ", nm)
  if (nm == "") nm = "(anon)"
  t = (l ~ /target MAGLEV/) ? "ML" : (l ~ /target TURBOFAN/) ? "TF" : "?"
  if (l ~ /\) OSR/) t = t "-OSR"
  u = nm "@" t; occ[u]++; unit = (occ[u] > 1) ? u "#" occ[u] : u
  ev("K\t" unit "\t" nm); key = ukey(l)
  next
}
# D = the open unit reached `[completed compiling` (its own key, never an abort or the completion of another unit; Q-B57-COMPILE)
l ~ /^\[(completed compiling|aborted|bailout)/ {
  greedy = 0
  if (tag != 1) next
  if (substr(l, 1, 21) == "[completed compiling " && key != "" && ukey(l) == key) ev("D\t" unit "\t" nm)
  unit = "?"; key = ""
  next
}
l ~ /^\[/ { next }
tier == "turbo" {
  l = trim(l); gsub(/\t/, " ", l)
  # One "Inlining small function(s)" marker covers EVERY Inlining line of that call site (a polymorphic small site
  # prints two), so greedy stays set until the next Considering / Budget used / compile boundary. Every regular
  # inline follows a "Budget used:" line, so it is never counted as small.
  if (l ~ /^(Budget used:|Considering )/ || l ~ /candidate\(s\) for inlining:/) greedy = 0
  if (l ~ /^Budget used: [0-9]+\/[0-9]+/) { cn = ""; split(substr(l, 14), a, /[\/ ]/); ev("U\t" unit "\t" a[1] "\t" a[2]); next }
  if (l ~ /^- candidate: /) { cn = num_after(l, "node #[0-9]+", 6); next }   # the call site the next targets belong to
  if (l ~ /^- target: /) {
    sz = num_after(l, "bytecode size: [0-9]+", 15); if (sz == "") sz = "?"
    ex = num_after(l, "inlined bytecode size: [0-9]+", 23); if (ex == "") ex = 0
    ev("C\t" unit "\t" sfi(l, 1) "\t" sz "\t" ex "\t" cn); next
  }
  if (l ~ /^Inlining small function/) { greedy = 1; next }
  if (l ~ /^Inlining 0x/) ev("I\t" unit "\t" sfi(l, 1) "\t" greedy)
  else if (l ~ /^(Cannot consider|Not inlining|Not considering) /) ev("X\t" unit "\t" sfi(l, 1) "\t" reason_of(l))
  n = norm_turbo(l)
  if (n ~ /^(Inlining 0x|Cannot consider |Not inlining |Not considering )/) emit(n)
  next
}
tier == "maglev" {
  cal = ""
  eager = (index(l, "\342\232\241") > 0)          # U+26A1: eager INLINE on newer V8
  sub(/^[^A-Za-z=]+/, "", l)
  # newer V8 INLINE / SKIP (Q-FV1-ANON, Q-FV1-LONGNAME): cols 1-7 the kind, then the callee name left-aligned in a
  # field of 30 bytes (all blank = an anonymous callee, as sfi() reads it), a longer name whole. framed() reads the
  # field BEFORE the space collapse and ends it at the colour code behind it. Any other line that starts so (driver
  # text, no colour codes, a cut line) sets bad; END exits 3 (no early exit: see GLUE_AWK). Only the blanks at the end
  # of a field of 30 bytes are padding: the rest is the name
  if (l ~ /^(INLINE|SKIP)[ \t]/) {
    k = substr(l, 1, 7)
    if ((k != "INLINE " && k != "SKIP   ") || (cal = framed($0, l, k)) == "") { bad = 1; next }
    l = substr(l, length(cal) + 9); gsub(/[ \t]+/, " ", l); l = trim(l)
    if (length(cal) == 30) { sub(/ +$/, "", cal); if (cal == "") cal = "(anon)" }
    gsub(/\t/, " ", cal); col[cal] = 1
    l = ((k == "INLINE ") ? k : "SKIP ") cal ((l == "") ? "" : " " l)
  } else l = fold(l)
  split(l, f, " ")
  if (l ~ /^greedy inlining /) greedy = 1
  else if (l ~ /^== Inlining /) { ev("I\t" unit "\t" sfi(l, 1) "\t" greedy); greedy = 0 }
  else if (l ~ /^cannot inline /) { greedy = 0; ev("X\t" unit "\t" sfi(l, 1) "\t" reason_of(l)) }
  else if (l ~ /^INLINE /) { ev("I\t" unit "\t" cal "\t" eager); if (eager) l = "INLINE(eager)" substr(l, 7) }
  else if (l ~ /^SKIP /) ev("X\t" unit "\t" cal "\t" substr(l, length(cal) + 7))
  else if (l ~ /^[Gg]enerated [0-9]+ nodes\. (small|regular)_budget \+= [0-9]+ ~~> [0-9]+/)
    ev("B\t" unit "\t" (l ~ /small_budget/ ? "small" : "regular") "\t" f[6] "\t" f[8])
  else if (l ~ /^(Small|Main) budget exhausted/) ev("E\t" unit "\t" f[1])
  n = norm_maglev(l)
  if (n ~ /^(== Inlining|greedy inlining|cannot inline|SKIP |INLINE|Small budget exhausted|Main budget exhausted)/) emit(n)
  next
}
END { if (bad) exit 3; for (g in blk) if ((g in col) && (g in ask)) exit 4 }
'

# names file + dec file (`pass=col NAMES pass=1 DEC`) -> 0 if the run carries evidence about fn (the whole name: read
# never matches read.set, a never matches a>b)
# shellcheck disable=SC2016
GUARD_AWK=$NAME_AWK'
pass == "col" { C[FNR] = $0 ""; next }
{ u = $0; sub(/\t.*/, "", u); l = $0; sub(/^[^\t]*\t/, "", l) }
base(u) == fn || names(l, C[FNR], fn) { found = 1; exit }
END { exit !found }
'

# bud file -> 0 if a unit of fn compiled by THIS tier (t = @TF or @ML, OSR and #N units included) reached
# `[completed compiling` (a D row; an aborted compile writes none). --concurrent writes no K / D rows.
# shellcheck disable=SC2016
DONE_AWK='
$1 == "D" && $3 == fn && index($2, fn t) == 1 { f = 1; exit }
END { exit !f }
'

# bytecode probe exits (node tr awk append) -> BC_RC: the first failed step of awk > tr > append, else node's exit. An
# append failure outranks node's: a TMPDIR that is full can be why node failed (Q-B60-TMPFULL)
bc_rc() { if [[ $3 != 0 ]]; then BC_RC="awk:$3"; elif [[ $2 != 0 ]]; then BC_RC="tr:$2"; elif [[ $4 != 0 ]]; then BC_RC="append:$4"; else BC_RC=$1; fi; }

# names file (`pass=col NAMES`, first) + dec file -> lines in scope. only=1 (`pass=1 DEC`): the lines naming fn / made
# while compiling fn. only=0 (the default scope; the dec file is given twice, `pass=1 DEC pass=2 DEC`): every line of
# each compile unit that involves a named fn (-v fns, space separated): pass 1 marks the units with a line naming a
# fn, or compiling one; pass 2 prints their lines. A unit that involves no named fn is never part of the verdict: node
# compiles its own functions (normalizeString, node:path) or not with the LENGTH of the driver's path, which differs
# between the two sides. only=2 (--concurrent, one unit "*"; `pass=2 DEC`): the lines that name a fn (-v fns)
# shellcheck disable=SC2016
SCOPE_AWK=$NAME_AWK'
function hit(g) { return u == g || names(l, C[FNR], g) }
BEGIN { nt = split(fns, T, " ") }
pass == "col" { C[FNR] = $0 ""; next }
{ U = $0; sub(/\t.*/, "", U); u = base(U); l = $0; sub(/^[^\t]*\t/, "", l) }
only == 1 { if (hit(fn)) print; next }
pass == 1 { for (i = 1; i <= nt; i++) if (hit(T[i])) inv[U] = 1; next }
only == 2 {
  for (i = 1; i <= nt; i++) if (hit(T[i])) { print; next }
  next
}
U in inv { print }
'

# raw trace (NUL read as ?) -> prints "concurrent" if a line starts `[compiling method ` and says ConcurrencyMode::kConcurrent (a
# background compile: a V8 flag implication overrode --no-concurrent-recompilation; `[marking ...` says kConcurrent on every run and is
# not read), else "glued" if driver text is glued in front of a V8 compile line, else "clean", after the same ANSI +
# compilation-id strip NORMALIZE_AWK does. No early exit: awk leaving first under pipefail is a SIGPIPE, a fail-open.
# shellcheck disable=SC2016
GLUE_AWK='
{
  l = $0
  gsub(/\033\[[0-9;]*[mK]/, "", l)
  sub(/^\[(ML|TLV):[0-9]+\] */, "", l)
  if (index(substr(l, 2), "[compiling method ") || index(substr(l, 2), "[completed compiling ")) f = 1
  if (substr(l, 1, 18) == "[compiling method " && index(l, "ConcurrencyMode::kConcurrent")) c = 1
}
END { print (c ? "concurrent" : (f ? "glued" : "clean")) }
'

# raw trace (NUL read as ?) -> "clean", or "line N <cause>" for the first line in which a function name can stand in for
# V8 text (V8 prints names raw). u = NORMALIZE_AWK has an open unit; pf = V8 15.6: that unit printed a `[ML:n] ` line, so
# each later line of it has one, but the dashes and Begin / Finished. A new V8 ending = one line in whole(); a new V8 line
# that holds ">}" or ends in ">" inside a unit = one line in orphan(). No early exit: see GLUE_AWK
# shellcheck disable=SC2016
WHOLE_AWK='
function kind(s) {
  if (s ~ /^\[marking 0x[0-9a-f]+ <JSFunction/) return "mark"
  if (s ~ /^\[compiling method 0x[0-9a-f]+ <JSFunction/) return "begin"
  if (s ~ /^\[completed compiling 0x[0-9a-f]+ <JSFunction/) return "end"
  if (s ~ /^\[disabled optimization for 0x[0-9a-f]+ <SharedFunctionInfo/) return "off"
  if (s ~ /^\[[^<]*0x[0-9a-f]+ <JSFunction/) return "fn"
  if (s ~ /^== Inlining 0x[0-9a-f]+ <SharedFunctionInfo/) return "inl"
  if (s ~ /^Considering [Ww]asm function \[/) return "wasm"
  if (!match(s, /^[A-Za-z0-9 :.-]+ 0x[0-9a-f]+ [{]0x[0-9a-f]+ <SharedFunctionInfo/)) return ""
  s = substr(s, 1, RLENGTH); sub(/ 0x[0-9a-f]+ [{]0x[0-9a-f]+ <SharedFunctionInfo$/, "", s)
  return s
}
function whole(k, s) {
  if (k == "mark") return s ~ /\(sfi = 0x[0-9a-f]+\)> for (optimization to [A-Z_]+, ConcurrencyMode::k[A-Za-z]+(, reason: [^<>]*)?|optimized recompilation because [^<>]*)\]$/
  if (k == "begin") return s ~ /\(sfi = 0x[0-9a-f]+\)> \(target [A-Z_]+\)( OSR)?, mode: ConcurrencyMode::k[A-Za-z]+\]$/
  if (k == "end") return s ~ /\(sfi = 0x[0-9a-f]+\)> \(target [A-Z_]+\)( OSR)? - took [-+0-9.e, ]+ms\]$/
  if (k == "off") return s ~ />, reason: [^<>]*\]$/
  if (k == "fn") return s ~ /\(sfi = 0x[0-9a-f]+\)>/
  if (k == "inl") return s ~ />$/
  if (k == "wasm") return s ~ / of module 0x[0-9a-f]+ for inlining$/
  if (k == "Considering") return s ~ />[}] for inlining with 0x[0-9a-f]+ [{]0x[0-9a-f]+ <FeedbackVector\[[0-9]+\]>[}]$/
  if (k == "Cannot consider" || k == "Not considering") return s ~ />[}] for inlining( with [^()]*)? \([^<>]*\)$/
  if (k == "- target:") return s ~ />[}], (no bytecode|bytecode size: [0-9]+(, existing opt code.s inlined bytecode size: [0-9]+)?)$/
  if (k == "Inlining") return s ~ />[}] into 0x[0-9a-f]+ [{]0x[0-9a-f]+ <SharedFunctionInfo/ && s ~ />[}]( \(inside try-block\))?$/
  if (k == "Not inlining") return s ~ />[}] because [^<>]*$/
  if (k == "greedy inlining") return s ~ />[}]: small function[^<>]*$/
  if (k == "cannot inline") return s ~ />[}]: / && s ~ /[^>}]$/
  if (k == "considering") return s ~ />[}] for inlining$/
  if (k == "non-eager inlining") return s ~ />[}]$/
  if (k ~ /^Considering for inlining [0-9]+ :$/) return s ~ />[}] score:[^<>]*$/
  return s ~ />[}]/
}
function count(s, t,   c, i) {
  c = 0; while ((i = index(s, t)) > 0) { c++; s = substr(s, i + length(t)) }
  return c
}
function orphan(s) {
  if (s ~ /\(sfi = 0x[0-9a-f]+\)> (for optimi|\(target )/) return 1
  if (s ~ />, reason: [^<>]*\]$/ && !index(s, "<SharedFunctionInfo")) return 1
  if (s ~ / of module 0x[0-9a-f]+ for inlining$/) return 1
  if (!u || (tier == "maglev" && s ~ /^[^A-Za-z=]*(INLINE|SKIP|TRY|PUSH)[ \t]/)) return 0
  if (s ~ /^Cannot consider 0x[0-9a-f]+ [{]0x[0-9a-f]+ <FeedbackCell\[[a-z ]+\]>[}] for inlining \([^<>]*\)$/) return 0
  if (s ~ /^(Begin|Finished) compiling method .* using Maglev$/) return 0
  return s ~ />[}]/ || s ~ />$/
}
function no(t) { if (bad == "") bad = "line " NR " " t }
function cut() { no("starts as a V8 line that holds a function name, but does not end as V8 ends it") }
function tail() { no("ends as a V8 line that holds a function name, but does not start as one") }
{
  n = $0                                          # n = the line NORMALIZE_AWK reads: u, d and col come from it
  gsub(/\033\[[0-9;]*[mK]/, "", n)
  p = sub(/^\[(ML|TLV):[0-9]+\] */, "", n)
  l = n; sub(/\r$/, "", l); sub(/^[ \t\r]+/, "", l); s = l
  k = kind(s)
  # driver text in front of a V8 line ("text[marking ..") is legal: V8 starts at the [
  if (k == "" && match(s, /\[[a-z][a-z ]* 0x[0-9a-f]+ <(JSFunction|SharedFunctionInfo)/)) { s = substr(s, RSTART); k = kind(s) }
  if (k == "") { if (orphan(s)) tail() }
  else if (!whole(k, s)) cut()
  else if (count(s, "(sfi = 0x") > (s ~ /^\[/) || count(s, "<SharedFunctionInfo") > ((k == "Inlining" || k == "Not inlining") ? 2 : 1))
    no("holds more function names than V8 prints there")
  # col = an INLINE / SKIP line with a name column of 30 bytes or more; at length 37 it broke right after the 30th
  d = n; sub(/^[^A-Za-z=]+/, "", d)
  col = (tier == "maglev" && d ~ /^(INLINE |SKIP   )/ && length(d) > 36)
  if (col && length(d) == 37) cut()
  if (n ~ /^\[compiling method /) { u = 1; pf = 0 }
  else if (n ~ /^\[(completed compiling|aborted|bailout)/) u = 0
  else if (n ~ /^\[/) next
  else if (!u) {
    gsub(/[ \t]+/, " ", d)
    if (col || (index(d, "SharedFunctionInfo") \
      && d ~ /^(Inlining 0x|Cannot consider |Not inlining |Not considering |== Inlining|greedy inlining |cannot inline )/))
      no("is an inlining decision outside every compile record")
  }
  else if (p) pf = 1
  else if (pf && tier == "maglev" && l !~ /^(-+|(Begin|Finished) compiling method .* using Maglev)$/) tail()
}
END { print (bad == "" ? "clean" : bad) }
'

# the Maglev probe (Q-FV1-HOW (a)): a host that calls a non-small callee (84 bytecode bytes, measured on V8 12.4 -
# 15.6) at 2 sites, staged byte for byte (printf '%s\n') as $OUT/stage/probe/ibd-probe.mjs
PROBE_JS='function ibdProbeCallee(a, b) {
  let s = (a * 3 + b) | 0;
  s = (s ^ (s >>> 3)) | 0;
  s = (s + a * 7 - b * 5) | 0;
  s = (s ^ (s << 2)) | 0;
  s = (s + (a & 15) * (b | 1)) | 0;
  return (s + 11) | 0;
}
function ibdProbeHost(x) {
  const y = (x ^ 5) | 0;
  const z = (y * 3 + x) | 0;
  return (ibdProbeCallee(x, 1) + ibdProbeCallee(z, 2)) | 0;
}
let acc = 0;
for (let i = 0; i < 150000; i++) acc = (acc + ibdProbeHost(i)) | 0;
console.log(acc);'

# probe bud + dec (given as `pass=1 BUD pass=2 DEC`, -F '\t') -> ok | notier | blind:N. ok = a D row of the unit
# ibdProbeHost@ML exactly (the host's Maglev compile completed) AND exactly 2 lines of that unit (never its OSR or #N
# units) that inline ibdProbeCallee (`== Inlining` naming it, or INLINE* with it in the name column); notier = no such D
# row; blind:N = the D row and N such lines, N != 2
# shellcheck disable=SC2016
PROBE_AWK='
pass == 1 { if ($1 == "D" && $2 == "ibdProbeHost@ML") d = 1; next }
$1 == "ibdProbeHost@ML" {
  l = $0; sub(/^[^\t]*\t/, "", l); split(l, f, " ")
  if (substr(l, 1, 12) == "== Inlining " && index(l, "<SharedFunctionInfo ibdProbeCallee>") > 0) n++
  else if (f[1] ~ /^INLINE/ && f[2] == "ibdProbeCallee") n++
}
END { print (!d ? "notier" : (n == 2 ? "ok" : "blind:" (n + 0))) }
'

# two `uniq -c` files -> lines whose counts differ: "before=N after=M  [unit] line"
# shellcheck disable=SC2016
MSDIFF_AWK='
function key(s) { sub(/^ *[0-9]+ /, "", s); return s }
function show(k,   u, l) { u = k; sub(/\t.*/, "", u); l = k; sub(/^[^\t]*\t/, "", l); return (u == "*") ? l : "[" u "] " l }
FILENAME == ARGV[1] { k = key($0); b[k] = $1 + 0; all[k] = 1; next }   # not FNR == NR: an empty first file breaks it
{ k = key($0); a[k] = $1 + 0; all[k] = 1 }
END { for (k in all) if (b[k] + 0 != a[k] + 0) printf "  before=%d after=%d  %s\n", b[k], a[k], show(k) }
'

# `node --v8-options` -> name=value for the inlining limits; then --v8-flags overrides.
# Two formats: "default: --flag=value" (node 26) and an older "default: value" under a "  --flag (...)" header.
# shellcheck disable=SC2016
LIMITS_AWK='
/^  --(max-(maglev-)?(eager-)?inlined-bytecode-size[a-z-]*|reserve-inline-budget-scale-factor) / { k = $1; sub(/^--/, "", k); next }
/^  --/ { k = "" }
/default: --(max-(maglev-)?(eager-)?inlined-bytecode-size|reserve-inline-budget-scale-factor)/ {
  s = $0; sub(/.*default: --/, "", s); print s; k = ""; next
}
k != "" && /default:/ { s = $0; sub(/.*default: */, "", s); sub(/ .*/, "", s); print k "=" s; k = "" }
'

# --print-bytecode output -> distinct "Bytecode length" values of functions named exactly fn; `?` when the stream is torn:
# a header glued after other text on its line; a header line that is not whole, `[generated bytecode for function: <name>
# (0x<hex> <SharedFunctionInfo[ <name>]>)]` (an anonymous function's <name> is empty; a newline inside it breaks it); a
# length line that is not exactly `Bytecode length: <digits>` (an optional trailing CR passes, as before); a header with no
# length line before the next header or EOF; or an orphan length (no header since the previous length line).
# shellcheck disable=SC2016
BYTECODE_AWK='
index(substr($0, 2), "[generated bytecode for function: ") { torn = 1; next }
/^\[generated bytecode for function: / {
  if (pend || !/^\[generated bytecode for function: .* \(0x[0-9a-f]+ <SharedFunctionInfo( .*)?>\)\]\r?$/) torn = 1
  s = $0; sub(/^\[generated bytecode for function: /, "", s); sub(/ \(0x.*$/, "", s); want = (s == fn); pend = 1; next
}
want && /^Bytecode length: [0-9]+/ { v = $3 + 0; if (!(v in seen)) { seen[v] = 1; ord[++nv] = v }; want = 0 }
/^Bytecode length:/ && !/^Bytecode length: [0-9]+\r?$/ { torn = 1 }
/^Bytecode length:/ { if (!pend) torn = 1; pend = 0 }
END { if (pend) torn = 1; out = ""; for (i = 1; i <= nv; i++) out = out (out == "" ? "" : ",") ord[i]; print (torn ? "?" : out) }   # first-seen order
'

# Turbolev default (Q-RL-TURBO 2), read from the same --v8-options capture (0 extra spawns): one row turbolev=on|off|?,
# none when neither `  --turbolev (` nor `  --turbolev-future (` is listed (absent = off, ruling Q-B62-TL). Per header, its
# first default: line before the next `  --` header, trailing spaces / CR trimmed: the flag's own --name or true = on,
# --no-name or false = off, any other text or no default line = ?. Any on -> on, else any ? -> ?, else off. Put in FRONT
# of the limit rules (they `next` past their own headers, which must still close a Turbolev section); tl_* names only.
# shellcheck disable=SC2016
LIMITS_AWK='
/^  --/ { tl_k = "" }
/^  --turbolev(-future)? \(/ { tl_k = $1; tl_v[tl_k] = "?"; tl_n++ }
tl_k != "" && !/^  --/ && index($0, "default:") {
  tl_s = substr($0, index($0, "default:") + 8); sub(/^ +/, "", tl_s); sub(/[ \r]+$/, "", tl_s)
  tl_v[tl_k] = (tl_s == tl_k || tl_s == "true") ? "on" : (tl_s == "--no-" substr(tl_k, 3) || tl_s == "false") ? "off" : "?"
  tl_k = ""
}
END {
  if (tl_n) {
    tl_o = "off"
    for (tl_k in tl_v) { if (tl_v[tl_k] == "on") tl_o = "on"; else if (tl_v[tl_k] == "?" && tl_o != "on") tl_o = "?" }
    print "turbolev=" tl_o
  }
}
'"$LIMITS_AWK"

# bud(before run 1) + bud(after run 1) -> per-unit budget rows (TSV) for every unit
# shellcheck disable=SC2016
BUDGET_AWK=$NAME_AWK'
{ k = $1; u = $2 }
k == "K" { units[side, u] = 1; ord[side, ++nu[side]] = u; next }
k != "K" && !((side, u) in units) { units[side, u] = 1; ord[side, ++nu[side]] = u }
# Call sites per callee = distinct call-site node ids ($6, from "- candidate: JSCall node #N"). Each "Budget used"
# round reprints the REMAINING candidates, and inlining one callee can expose NEW sites of another, so neither the
# total over rounds nor the first round is the site count. Without node ids, fall back to the largest per-round count.
k == "C" { csz[side, u, $3] = $4; cex[side, u, $3] = $5; if (!((side, u, $3) in cand)) { cand[side, u, $3] = 1; clist[side, u] = clist[side, u] SUBSEP $3 }
           if ($6 != "") { if (!((side, u, $3, $6) in site)) { site[side, u, $3, $6] = 1; ns[side, u, $3]++ } }
           r = rnd[side, u] + 0; if (++rc[side, u, r, $3] > cmax[side, u, $3] + 0) cmax[side, u, $3] = rc[side, u, r, $3]
           if ($3 == fn) inv[side, u] = 1 }
k == "U" { rnd[side, u]++; if (!((side, u) in peak) || $3 + 0 > peak[side, u] + 0) peak[side, u] = $3; lim[side, u] = $4 }
k == "I" { inl[side, u]++; if ($4 == 1) small[side, u]++; else { nsmall[side, u, ++ni[side, u]] = $3; gn[side, u, $3]++ } ; if ($3 == fn) inv[side, u] = 1 }
k == "X" { rej[side, u]++; if ($3 == fn) inv[side, u] = 1 }
k == "B" { bt[side, u, $3] = $5 }
k == "E" { exh[side, u] = exh[side, u] + 1 }
END {
  for (s = 1; s <= 2; s++) {
    sd = (s == 1) ? "before" : "after"
    for (i = 1; i <= nu[sd]; i++) {
      u = ord[sd, i]; if (seen[sd, u]++) continue
      if (u !~ ("@" want "(-OSR)?(#[0-9]+)?$") && u != "?" && u != "*") continue
      charged = 0; unk = 0
      for (j = 1; j <= ni[sd, u]; j++) { nm = nsmall[sd, u, j]; z = csz[sd, u, nm]; if (z ~ /^[0-9]+$/) charged += z; else unk = 1 }
      # want (not the unit name) decides the tier: under --concurrent every unit is "*", which names no tier.
      # "*" merges every compile (and concurrent lines can be cut mid-line), so its used / dropped / model are "-".
      used = (want == "TF") ? ((u == "*") ? "-" : (unk ? "?" : charged)) : ((sd, u, "regular") in bt ? bt[sd, u, "regular"] : "-")
      sm = (want == "TF") ? "-" : ((sd, u, "small") in bt ? bt[sd, u, "small"] : "-")
      L = (want == "TF") ? (lim[sd, u] != "" ? lim[sd, u] : tfcum) : mgcum
      drop = ""
      if (want == "TF" && u != "*") {
        n = split(clist[sd, u], cl, SUBSEP)
        for (c = 2; c <= n; c++) {
          nm = cl[c]; sites = (ns[sd, u, nm] > 0) ? ns[sd, u, nm] : cmax[sd, u, nm]
          miss = sites - gn[sd, u, nm]; if (miss <= 0) continue   # some call site of nm was not inlined
          z = csz[sd, u, nm]; e = cex[sd, u, nm]
          why = (z ~ /^[0-9]+$/ && used ~ /^[0-9]+$/ && used + int((z + e) * scale) > L) ? "budget?" : "other"
          drop = drop (drop == "" ? "" : " ") nm "(" z (e > 0 ? "+" e : "") "," why ")" (miss > 1 ? "x" miss : "")
        }
      }
      chk = "-"
      if (want == "TF" && u != "*" && used ~ /^[0-9]+$/ && ((sd, u) in peak)) {
        if (used + 0 == peak[sd, u] + 0) chk = "ok"
        else if (used + 0 > peak[sd, u] + 0) chk = "ok(+" (used - peak[sd, u]) " after last print)"
        else chk = "MISMATCH(model " used " < printed " peak[sd, u] ")"
      }
      printf "%s\t%s\t%d\t%d\t%d\t%s\t%s\t%s\t%s\t%d\t%d\t%s\t%s\n", sd, u, (base(u) == fn || inv[sd, u]) ? 1 : 0,
        inl[sd, u], small[sd, u], used, (((sd, u) in peak) ? peak[sd, u] : "-"), sm, L, rej[sd, u], exh[sd, u], (drop == "" ? "-" : drop), chk
    }
  }
}
'

# ---------------------------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------------------------
die() { # the report gets the line only from the main shell and only once it has its head (a 0-byte report stays 0 bytes);
  # DIED first: the EXIT trap stays silent (lib/prologue.sh)
  DIED=1
  printf 'inlining-budget-diff: %s\nVERDICT NO-VERDICT\n' "$*" >&2
  if [[ $BASH_SUBSHELL -eq 0 && -s "${REPORT:-/dev/null}" ]]; then { printf 'inlining-budget-diff: %s\nVERDICT NO-VERDICT\n' "$*" >>"$REPORT"; } 2>/dev/null || true; fi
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

# ---------------------------------------------------------------------------------------------
# --self-test: canned node 26 / newer-V8 text through the same awk programs
# ---------------------------------------------------------------------------------------------
self_test() {
  local d P0="$PATH"; d=$(mktemp -d)
  local fails=0 oks=0
  check() { if [[ "$2" == "$3" ]]; then oks=$((oks + 1)); echo "ok   $1"; else echo "FAIL $1"; echo "     want: $3"; echo "     got:  $2"; fails=$((fails + 1)); fi; }
  local ESC=$'\033' XM=$'\xe2\x9d\x8c' CK=$'\xe2\x9c\x85' MG=$'\xf0\x9f\x94\x8d'   # U+274C U+2705 U+1F50D
  cat >"$d/t1" <<'EOF'
[compiling method 0x1d8653c8 <JSFunction read.set (sfi = 0x11ec74af73f1)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Considering 0x1d866858 {0x11ec74af3511 <SharedFunctionInfo markDownstream>} for inlining with 0x1d8870a0 {0x11ec74af8929 <FeedbackVector[33]>}
Budget used: 0/920 -- 2 candidate(s) for inlining:
- candidate: JSCall node #268 with frequency 0.624484, has_heapnum_param:0, 1 target(s):
  - target: 0x1d866858 {0x11ec74af3511 <SharedFunctionInfo markDownstream>}, bytecode size: 194
- candidate: JSCall node #280 with frequency 0.125172, has_heapnum_param:0, 1 target(s):
  - target: 0x1d866930 {0x11ec74af3559 <SharedFunctionInfo flushEffects>}, bytecode size: 440, existing opt code's inlined bytecode size: 128
Inlining 0x1d866858 {0x11ec74af3511 <SharedFunctionInfo markDownstream>} into 0x1d8653c8 {0x11ec74af73f1 <SharedFunctionInfo read.set>}
Inlining small function(s) at call site #314:JSCall
Inlining 0x1d866580 {0x11ec74af3361 <SharedFunctionInfo runCleanup>} into 0x1d8653c8 {0x11ec74af73f1 <SharedFunctionInfo read.set>}
Inlinee contains 2 calls without local exception handler; linking to surrounding exception handler.
Cannot consider 0x9 {0x8 <SharedFunctionInfo refreshComputed>} for inlining (reason: exceeds bytecode limit)
[completed compiling 0x1d8653c8 <JSFunction read.set (sfi = 0x11ec74af73f1)> (target TURBOFAN_JS) - took 0.1, 2.0, 0.1 ms]
EOF
  sed -e 's/0x1d8/0x9a9/g; s/#268/#999/; s/0\.624484/0.5/; s/bytecode size: 194/bytecode size: 190/' "$d/t1" >"$d/t2"
  awk -v tier=turbo -v tag=1 -v dec="$d/t1.dec" -v bud="$d/t1.bud" "$NORMALIZE_AWK" "$d/t1"
  awk -v tier=turbo -v tag=1 -v dec="$d/t2.dec" -v bud="$d/t2.bud" "$NORMALIZE_AWK" "$d/t2"
  check "turbo: addresses / ids / frequencies / callee sizes do not reach the verdict" "$(cmp -s "$d/t1.dec" "$d/t2.dec" && echo same)" same
  check "turbo: kept lines + unit tag" "$(cut -f1 "$d/t1.dec" | sort -u)|$(wc -l <"$d/t1.dec" | tr -d ' ')" "read.set@TF|3"
  check "turbo: Considering / Budget used / small-call-site / Inlinee lines dropped" \
    "$(grep -cE 'Considering|Budget used|call site|Inlinee' "$d/t1.dec" || true)" 0
  check "turbo: Cannot consider normalized" "$(grep 'Cannot' "$d/t1.dec" | cut -f2)" \
    "Cannot consider 0x {0x <SharedFunctionInfo refreshComputed>} for inlining (reason: exceeds bytecode limit)"
  awk -v fn=read.set -v want=TF -v tfcum=920 -v mgcum=920 -v scale=1.2 -F '\t' "$BUDGET_AWK" side=before "$d/t1.bud" side=after "$d/t2.bud" >"$d/b.tsv"
  check "turbo budget: charged = non-small inlines only (194), small inline counted apart" \
    "$(awk -F '\t' '$1=="before"{print $4"/"$5"/"$6"/"$12}' "$d/b.tsv")" "2/1/194/flushEffects(440+128,other)"

  printf '%s\n' \
    '[compiling method 0x45 <JSFunction step (sfi = 0x3f)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]' \
    '  cannot inline 0x45b10e78 {0x3f3c6b9b73f1 <SharedFunctionInfo read.set>}: big function, size (285) >= max-size (100)' \
    '  cannot inline 0x45b10e79 {0x3f3c6b9b73f2 <SharedFunctionInfo read.set>}: big function, size (285) >= max-size (100)' \
    '  cannot inline 0x45 {0x3f <SharedFunctionInfo markDownstream>}: call frequency (0.624484) < minimum threshold (0.95)' \
    '  greedy inlining 0x45 {0x3f <SharedFunctionInfo batch>}: small function, skipping max-depth' \
    '== Inlining 0x3f3c6b9ae4b1 <SharedFunctionInfo batch>' \
    >"$d/m1"
  awk -v tier=maglev -v tag=1 -v dec="$d/m1.dec" -v bud="$d/m1.bud" "$NORMALIZE_AWK" "$d/m1"
  check "maglev: size collapsed, max-size kept" "$(sed -n 1p "$d/m1.dec" | cut -f2)" \
    "cannot inline 0x {0x <SharedFunctionInfo read.set>}: big function, size (S) >= max-size (100)"
  multiset <"$d/m1.dec" >"$d/m1.ms"
  check "multiset keeps call-site multiplicity (sort -u would merge the two read.set lines)" \
    "$(grep -c 'read.set' "$d/m1.ms")|$(grep 'read.set' "$d/m1.ms" | awk '{print $1}')" "1|2"
  head -2 "$d/m1.dec" | multiset >"$d/one.ms"; grep -v 'read.set' "$d/m1.dec" | multiset >>"$d/one.ms"
  head -1 "$d/m1.dec" | multiset >"$d/two.ms"; grep -v 'read.set' "$d/m1.dec" | multiset >>"$d/two.ms"
  check "multiset diff reports 2 -> 1" "$(awk "$MSDIFF_AWK" "$d/one.ms" "$d/two.ms" | cut -c1-21)" "  before=2 after=1  ["
  check "guard: read does not match read.set" "$(awk -v fn=read "$GUARD_AWK" "$d/m1.dec" && echo hit || echo miss)" miss
  check "guard: read.set matches" "$(awk -v fn=read.set "$GUARD_AWK" "$d/m1.dec" && echo hit || echo miss)" hit
  # newer V8: real node 27.0.0-alpha.0 (V8 15.6.75.50) lines, byte for byte, from the fixtures in
  # test/fixtures/inlining-budget-diff/fv1/: probe_anon.v27a.ne.txt :20 :23 :24 :27 :41 :44 :52, probe-v2.v27a.ne.txt
  # :25 :28 :30-32 :38, longname.v27a.ne.txt :31. Eager (U+26A1) / non-eager (U+2705) INLINE, SKIP, PUSH (U+2795), TRY,
  # the blank name field of an anonymous callee (Q-FV1-ANON), a 40-char name overrunning the 30-col field
  # (Q-FV1-LONGNAME)
  local ZP=$'\xe2\x9a\xa1' PL=$'\xe2\x9e\x95' SY=', mode: ConcurrencyMode::kSynchronous]' TT='[completed compiling 0x'
  local TOP='<JSFunction top (sfi = 0x284268890109)>' OSR='<JSFunction (sfi = 0x28426888ff89)>'
  local PH='<JSFunction ibdProbeHost (sfi = 0x36f4a69cffe1)>' NB="                              ${ESC}[0m"
  local A5="${ESC}[90m[ML:55973] ${ESC}[0m" A6="${ESC}[90m[ML:26536] ${ESC}[0m" A4="${ESC}[90m[ML:40370] ${ESC}[0m"
  local IE="${ESC}[92m${ZP} INLINE ${ESC}[0m${ESC}[96m" IN="${ESC}[92m${CK} INLINE ${ESC}[0m${ESC}[96m"
  local SMF=" Small function, skipping max-depth${ESC}[0m" PC="ibdProbeCallee                ${ESC}[0m"
  printf '%s\n' "[compiling method 0x3972fda31831 $TOP (target MAGLEV)$SY" "$A5$IE$NB$SMF" \
    "$A5${ESC}[91m${XM} SKIP   ${ESC}[0m${ESC}[96m$NB big function, size (331) >= max-size (100)${ESC}[0m" \
    "${TT}3972fda31831 $TOP (target MAGLEV) - took 0.000, 0.136, 0.010 ms]" \
    "[compiling method 0x284268890af9 $OSR (target MAGLEV) OSR$SY" \
    "$A6${IE}top                           ${ESC}[0m$SMF" \
    "${TT}284268890af9 $OSR (target MAGLEV) OSR - took 0.000, 0.292, 0.007 ms]" \
    "[compiling method 0x11a6f4b716c1 $PH (target MAGLEV)$SY" \
    "$A4${ESC}[93m${PL} PUSH   ${ESC}[0m${ESC}[96m$PC Score:   0.01, Node: n18${ESC}[0m" \
    "$A4${ESC}[93m${MG} TRY    ${ESC}[0m${ESC}[96m$PC Score:   0.01, Node: n18${ESC}[0m" "$A4$IN$PC ${ESC}[0m" \
    "$A4          Generated 16 nodes. regular_budget += 84 ~~> 84${ESC}[0m" \
    "${TT}11a6f4b716c1 $PH (target MAGLEV) - took 0.000, 0.917, 0.016 ms]" >"$d/v27"
  awk -v tier=maglev -v tag=1 -v dec="$d/v27.dec" -v bud="$d/v27.bud" -v nam="$d/v27.nam" "$NORMALIZE_AWK" "$d/v27" \
    && rc2=0 || rc2=$?
  check "maglev V8 15.6 (real bytes): colour / [ML:n] / emoji stripped, PUSH and TRY dropped: 4 dec lines, rc 0" \
    "$rc2|$(wc -l <"$d/v27.dec" | tr -d ' ')|$(grep -cE 'PUSH|TRY' "$d/v27.dec" || true)" "0|4|0"
  check "maglev V8 15.6: an eager INLINE (U+26A1) reads INLINE(eager) + the callee from the name column" \
    "$(sed -n 3p "$d/v27.dec")" "$(printf '(anon)@ML-OSR\tINLINE(eager) top Small function, skipping max-depth')"
  check "maglev V8 15.6: an anonymous callee (blank name column) is (anon), not the reason's 1st word (Q-FV1-ANON)" \
    "$(sed -n 1p "$d/v27.dec")" "$(printf 'top@ML\tINLINE(eager) (anon) Small function, skipping max-depth')"
  check "maglev V8 15.6: SKIP of an anonymous callee is (anon) + the reason, size collapsed" \
    "$(sed -n 2p "$d/v27.dec")" "$(printf 'top@ML\tSKIP (anon) big function, size (S) >= max-size (100)')"
  check "maglev V8 15.6: a non-eager INLINE (U+2705, --maglev-non-eager-inlining) with an empty reason" \
    "$(sed -n 4p "$d/v27.dec")" "$(printf 'ibdProbeHost@ML\tINLINE ibdProbeCallee')"
  check "maglev V8 15.6: I / X events name the callee from the column (anon -> (anon)), eager flag kept" \
    "$(grep -E '^[IX]' "$d/v27.bud" | tr '\t\n' '>|')" "I>top@ML>(anon)>1|X>top@ML>(anon)>big function, size (331) \
>= max-size (100)|I>(anon)@ML-OSR>top>1|I>ibdProbeHost@ML>ibdProbeCallee>0|"
  check "maglev V8 15.6: regular_budget event of its unit" "$(grep '^B' "$d/v27.bud" | cut -f2-)" \
    "$(printf 'ibdProbeHost@ML\tregular\t84\t84')"
  local g v27g="" v27s=""
  for g in ibdProbeCallee top Small; do
    awk -v fn="$g" "$GUARD_AWK" pass=col "$d/v27.nam" pass=1 "$d/v27.dec" && v27g="${v27g}hit|" || v27g="${v27g}miss|"
  done
  for g in Small top; do
    v27s="$v27s$(awk -v fns="$g" -v only=0 "$SCOPE_AWK" pass=col "$d/v27.nam" pass=1 "$d/v27.dec" \
      pass=2 "$d/v27.dec" | wc -l | tr -d ' ')|"
  done
  check "guard V8 15.6: a named callee is evidence; Small (the 1st word of an anon line's reason) is not" "$v27g" \
    "hit|hit|miss|"
  check "scope V8 15.6: fns=Small (default scope) selects 0 lines, fns=top its 2 units (3 lines)" "$v27s" "0|3|"
  printf '%s\n' "$(sed -n 8p "$d/v27")" \
    "${A4/40370/23730}${IN}ibdLongCalleeNameFortyCharsColumnCheck01${ESC}[0m ${ESC}[0m" \
    "$(sed -n 13p "$d/v27")" >"$d/v27l"
  printf '%s\n' "$(sed -n 8p "$d/v27")" 'INLINE ok' "$(sed -n 13p "$d/v27")" >"$d/v27u"
  awk -v tier=maglev -v tag=1 -v dec="$d/v27l.dec" -v bud="$d/v27l.bud" "$NORMALIZE_AWK" "$d/v27l" && rc2=0 || rc2=$?
  check "maglev V8 15.6: a 40-char callee overruns the 30-col field and is read whole (Q-FV1-LONGNAME)" \
    "$rc2|$(cut -f2 "$d/v27l.dec")" "0|INLINE ibdLongCalleeNameFortyCharsColumnCheck01"
  awk -v tier=maglev -v tag=1 -v dec="$d/v27u.dec" -v bud="$d/v27u.bud" "$NORMALIZE_AWK" "$d/v27u" && rc2=0 || rc2=$?
  printf '%s\n' "$(sed -n 8p "$d/v27")" \
    "$A4${ESC}[91m${XM} SKIP  ${ESC}[0m${ESC}[96m$(printf '%-31s' m0)${ESC}[0m big function${ESC}[0m" \
    "$(sed -n 13p "$d/v27")" >"$d/v27k"
  awk -v tier=maglev -v tag=1 -v dec="$d/v27k.dec" -v bud="$d/v27k.bud" "$NORMALIZE_AWK" "$d/v27k" && rc3=0 || rc3=$?
  check "maglev: unframed INLINE (driver text) or a 6-col kind field (SKIP + 2 spaces) -> exit 3, never a decision" \
    "$rc2|$rc3" "3|3"
  check "guard: compile unit of fn counts as evidence" "$(awk -v fn=step "$GUARD_AWK" "$d/m1.dec" && echo hit || echo miss)" hit
  check "--only-fn scope: lines naming fn or compiled in fn" \
    "$(awk -v fn=batch -v only=1 "$SCOPE_AWK" "$d/m1.dec" | wc -l | tr -d ' ')" 2
  printf '%s\n' '[generated bytecode for function: read (0x1 <SharedFunctionInfo read>)]' 'Bytecode length: 106' \
    '[generated bytecode for function: read.set (0x2 <SharedFunctionInfo read.set>)]' 'Bytecode length: 285' >"$d/bc"
  check "bytecode probe: exact name" "$(awk -v fn=read "$BYTECODE_AWK" "$d/bc")" 106
  printf 'K\tf@TF\tf\nU\tf@TF\t0\t920\nC\tf@TF\tg\t767\t0\nC\tf@TF\th\t768\t0\n' >"$d/t3.bud"
  awk -v fn=f -v want=TF -v tfcum=920 -v mgcum=920 -v scale=1.2 -F '\t' "$BUDGET_AWK" side=before "$d/t3.bud" side=after "$d/t3.bud" >"$d/b3.tsv"
  check "turbo budget: reserve compare truncates like V8: int(1.2*767)=920 is not > 920, int(1.2*768)=921 is" \
    "$(awk -F '\t' '$1=="before"{print $12}' "$d/b3.tsv")" "g(767,other) h(768,budget?)"
  check "turbo budget model: equal -> ok" "$(awk -F '\t' '$1=="before"{print $13}' "$d/b3.tsv")" "ok"
  check "turbo budget model: inlines after the last print" "$(awk -F '\t' '$1=="before"{print $13}' "$d/b.tsv")" "ok(+194 after last print)"
  printf 'K\tf@TF\tf\nU\tf@TF\t500\t920\nC\tf@TF\tg\t100\t0\nI\tf@TF\tg\t0\n' >"$d/t4.bud"
  awk -v fn=f -v want=TF -v tfcum=920 -v mgcum=920 -v scale=1.2 -F '\t' "$BUDGET_AWK" side=before "$d/t4.bud" side=after "$d/t4.bud" >"$d/b4.tsv"
  check "turbo budget model: V8 printed more than the model charged -> MISMATCH" \
    "$(awk -F '\t' '$1=="before"{print $13}' "$d/b4.tsv")" "MISMATCH(model 100 < printed 500)"
  # fv1-132 B2 (Q-FV1-HOW (a)): the Maglev probe class. Real trace lines, byte for byte, from the fixtures in
  # test/fixtures/inlining-budget-diff/fv1/: probe-v2.v26.8.2.txt :15-18 :21 :22 :25 (V8 14.6), probe-v2.v24.22.3.txt
  # :13 :14 (V8 13.6), probe-v2.v27a.txt :25-30 (V8 15.6), probe-v2.v27a.ne.txt :25-38 (V8 15.6 +
  # --maglev-non-eager-inlining), probe-v2.v22.23.5.txt :5 :6 (V8 12.4: TurboFan only); then 3 synthetic variants
  local PHJ='<JSFunction ibdProbeHost (sfi = 0x1d7da211c4f9)>'
  local PIL='== Inlining 0x1d7da211c4b1 <SharedFunctionInfo ibdProbeCallee>'
  local P24='<JSFunction ibdProbeHost (sfi = 0x2d983fa36011)>' P27='<JSFunction ibdProbeHost (sfi = 0x3cb35e54ffe1)>'
  local P22='<JSFunction ibdProbeHost (sfi = 0x105ca3daac11)>' DSH='---------------------------------------------------'
  local PSH="$A4${ESC}[93m${PL} PUSH   ${ESC}[0m${ESC}[96m$PC Score:   0.01, Node: n"
  local PTR="$A4${ESC}[93m${MG} TRY    ${ESC}[0m${ESC}[96m$PC Score:   0.01, Node: n"
  printf '%s\n' "[compiling method 0x13bf119b52d9 $PHJ (target MAGLEV)$SY" "$PIL" "$PIL" \
    "${TT}13bf119b52d9 $PHJ (target MAGLEV) - took 0.000, 0.369, 0.000 ms]" \
    "[compiling method 0x13bf119b52d9 $PHJ (target TURBOFAN_JS)$SY" \
    "${TT}13bf119b52d9 $PHJ (target TURBOFAN_JS) - took 0.191, 4.069, 0.003 ms]" -644581444 >"$d/p26"
  printf '%s\n' "[compiling method 0x0515beff3701 $P24 (target MAGLEV)$SY" \
    "${TT}0515beff3701 $P24 (target MAGLEV) - took 0.000, 0.250, 0.000 ms]" >"$d/p24"
  printf '%s\n' "[compiling method 0x069cd31b1689 $P27 (target MAGLEV)$SY" "$DSH" \
    'Begin compiling method ibdProbeHost using Maglev' "$DSH" 'Finished compiling method ibdProbeHost using Maglev' \
    "${TT}069cd31b1689 $P27 (target MAGLEV) - took 0.000, 0.224, 0.011 ms]" >"$d/p27"
  printf '%s\n' "$(sed -n 8p "$d/v27")" "$DSH" 'Begin compiling method ibdProbeHost using Maglev' "${PSH}18${ESC}[0m" \
    "${PSH}21${ESC}[0m" "${PTR}18${ESC}[0m" "$A4$IN$PC ${ESC}[0m" "$(sed -n 12p "$d/v27")" "${PTR}21${ESC}[0m" \
    "$A4$IN$PC ${ESC}[0m" "$A4          Generated 18 nodes. regular_budget += 84 ~~> 168${ESC}[0m" "$DSH" \
    'Finished compiling method ibdProbeHost using Maglev' "$(sed -n 13p "$d/v27")" >"$d/p27n"
  printf '%s\n' "[compiling method 0x24f6ef3f5d59 $P22 (target TURBOFAN)$SY" \
    "${TT}24f6ef3f5d59 $P22 (target TURBOFAN) - took 0.000, 0.333, 0.000 ms]" >"$d/p22"
  sed 3d "$d/p26" >"$d/p1"; sed 3p "$d/p26" >"$d/p3"   # 1 / 3 == Inlining lines in the host's Maglev unit
  { sed -n '1p;4p' "$d/p26"; sed -n '1,4p' "$d/p26" | sed 's/(target MAGLEV)/(target MAGLEV) OSR/'; } >"$d/po"
  pcls() { # canned probe trace -> its PROBE_AWK class (NORMALIZE_AWK, maglev, tag 1)
    awk -v tier=maglev -v tag=1 -v dec="$d/$1.dec" -v bud="$d/$1.bud" "$NORMALIZE_AWK" "$d/$1"
    touch "$d/$1.dec" "$d/$1.bud"; awk -F '\t' "$PROBE_AWK" pass=1 "$d/$1.bud" pass=2 "$d/$1.dec"
  }
  check "probe: the embedded script (PROBE_JS) is probe v2 byte for byte (cksum, 446 bytes)" \
    "$(printf '%s\n' "$PROBE_JS" | cksum | awk '{ print $1 "/" $2 }')" "233058349/446"
  check "probe: real V8 14.6 bytes (node v26.8.2): the host's Maglev unit names the callee twice -> ok" "$(pcls p26)" ok
  check "probe: real V8 13.6 (node v24) and V8 15.6 default-flag (node 27-alpha) bytes: 0 lines -> blind:0" \
    "$(pcls p24)|$(pcls p27)" "blind:0|blind:0"
  check "probe: real V8 15.6 bytes with --maglev-non-eager-inlining: 2 INLINE lines (U+2705) -> ok" "$(pcls p27n)" ok
  check "probe: real V8 12.4 bytes (node v22): no Maglev unit of the host -> notier" "$(pcls p22)" notier
  check "probe: 1 or 3 == Inlining lines in the host's unit -> blind:1 / blind:3 (exactly 2, never >= 1)" \
    "$(pcls p1)|$(pcls p3)" "blind:1|blind:3"
  check "probe: the 2 lines only in the host's OSR unit -> blind:0 (the unit is ibdProbeHost@ML exactly)" \
    "$(pcls po)" blind:0
  local fk="$d/fake" rc2
  mkdir -p "$fk"
  # each fake node answers the probe (argv ending in ibd-probe.mjs) with <its dir>/probe.txt; absent = a failed run
  printf '%s\n' '#!/bin/sh' 'case "$1" in --v8-options) echo "  --turbofan (enable TurboFan)"; echo "        type: bool  default: --turbofan"; echo "  --stack-size (stack size)"; echo "        type: int  default: --stack-size=984"; echo "  --max-inlined-bytecode-size (maximum size of bytecode for a single inlining)"; echo "        type: int  default: --max-inlined-bytecode-size=460"; echo "  --turbolev (enable Turbolev)"; echo "        type: bool  default: --no-turbolev"; echo "  --turbolev-future (enable future Turbolev features)"; echo "        type: bool  default: --no-turbolev-future"; exit 0 ;; -p) echo "v0 (V8 0)"; exit 0 ;; esac' \
    'for a; do last="$a"; done' 'case "$last" in *ibd-probe.mjs) cat "$(dirname "$0")/probe.txt"; exit ;; esac' \
    'cat "$last"' >"$fk/node"
  chmod +x "$fk/node"; cp "$d/p26" "$fk/probe.txt"
  if command -v git >/dev/null 2>&1; then
    local rc out x
    # the six GIT_* vars ref / file mode refuses: unset for the repo set-up and every spawn below, so the rows also run from a git hook
    nogit() { (unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_COMMON_DIR GIT_CEILING_DIRECTORIES; "$@"); }
    mkdir -p "$d/repo/sub" "$d/alias" "$d/alias2" "$d/sym" "$d/frozen" "$d/frozen3" "$d/frozen4" "$d/after"
    printf 'export const x = 1;\n' >"$d/repo/Signal.js"; printf 'export const w = 1;\n' >"$d/repo/Watch.js"
    cp "$d/repo/Signal.js" "$d/after/Signal.js"
    for x in frozen frozen3 frozen4; do cp "$d/repo/Signal.js" "$d/$x/Signal.js"; done
    nogit git -C "$d/repo" init -q && nogit git -C "$d/repo" add Signal.js Watch.js
    ln "$d/repo/Signal.js" "$d/alias/Signal.js"; ln "$d/repo/Signal.js" "$d/alias2/Signal.js"
    ln "$d/repo/Signal.js" "$d/repo/sub/Signal.js"; ln -s ../repo/Signal.js "$d/sym/Signal.js"
    ln -s "$d/repo/Watch.js" "$d/frozen3/Watch.js"; ln "$d/repo/Watch.js" "$d/frozen4/Watch.js"
    # failnode (the frozen row only): -p and the first --v8-options (v8fl_check) succeed, the second (the lib/v8limits.sh read) exits 1
    printf '%s\n' '#!/bin/sh' 'case "$1" in -p) echo "v0 (V8 0)" ;; --v8-options) [ ! -e "$0.read" ] || exit 1; : >"$0.read"; echo "  --turbofan (enable TurboFan)"; echo "        type: bool  default: --turbofan" ;; esac' >"$d/failnode"; chmod +x "$d/failnode"
    refusal() { # cwd pattern args... -> "rc|lines matching pattern" (the fake node answers -p and --v8-options; the driver is never spawned)
      local cwd="$1" pat="$2" x nd; shift 2
      nd=(--node "$fk/node"); for x in "$@"; do [[ "$x" != --node ]] || nd=(); done   # a row's own --node replaces the fake one (given once)
      out=$(cd "$cwd" && nogit "$BASH" "$SELF" ${nd[@]+"${nd[@]}"} "$@" 2>&1) && rc=0 || rc=$?
      printf '%s|%s' "$rc" "$(printf '%s\n' "$out" | grep -c -- "$pat" || true)"
    }
    check "file mode: a git-tracked --before is refused (exit 2)" \
      "$(refusal "$d" 'git-tracked' --before "$d/repo/Signal.js" --after "$d/after/Signal.js" --out "$d/o1")" "2|1"
    check "file mode: a hard link to the live tracked file is refused (cwd in the repo)" \
      "$(refusal "$d/repo" 'same file as the live' --before "$d/alias/Signal.js" --after "$d/after/Signal.js" --out "$d/o2")" "2|1"
    check "file mode: a hard link found through the --after repo is refused (cwd outside)" \
      "$(refusal "$d" 'same file as the live' --before "$d/alias2/Signal.js" --after "$d/repo/Signal.js" --out "$d/o4")" "2|1"
    check "file mode: a hard link inside the repo around --before is refused (cwd outside)" \
      "$(refusal "$d" 'same file as the live' --before "$d/repo/sub/Signal.js" --after "$d/after/Signal.js" --out "$d/o5")" "2|1"
    check "file mode: a symlink to the live tracked file is refused (cwd outside)" \
      "$(refusal "$d" 'git-tracked' --before "$d/sym/Signal.js" --after "$d/after/Signal.js" --out "$d/o6")" "2|1"
    check "file mode: a symlinked Watch.js beside --before is refused (cwd outside)" \
      "$(refusal "$d" 'Watch.js beside --before is a git-tracked' --before "$d/frozen3/Signal.js" --after "$d/after/Signal.js" --out "$d/o7")" "2|1"
    check "file mode: a hard-linked Watch.js beside --before is refused (cwd in the repo)" \
      "$(refusal "$d/repo" 'Watch.js beside --before is the same file' --before "$d/frozen4/Signal.js" --after "$d/after/Signal.js" --out "$d/o8")" "2|1"
    out=$(cd "$d/repo" && nogit "$BASH" "$SELF" --node "$d/failnode" --before "$d/frozen/Signal.js" --after "$d/after/Signal.js" --out "$d/o3" 2>&1) && rc=0 || rc=$?
    check "file mode: a frozen copy passes the check; an unexpected failure exits 2, never 1" \
      "$rc|$(printf '%s\n' "$out" | grep -ci 'frozen' || true)|$(printf '%s\n' "$out" | grep -c 'cannot run' || true)" "2|0|1"
    check "options: --node resolving to a builtin (false) is refused (exit 2, named die)" \
      "$(refusal "$d" 'is not a file on PATH' --node false --before "$d/frozen/Signal.js" --after "$d/after/Signal.js" --out "$d/o-f11")" "2|1"
    check "options: a newline in an input (--fn) is refused (exit 2, named die)" \
      "$(refusal "$d" 'a newline is not allowed' --fn $'read.set\nx' --before "$d/frozen/Signal.js" --after "$d/after/Signal.js" --out "$d/o-f3")" "2|1"
    check "options: a --v8-flags shape token and a non-numeric limit value are refused (exit 2, named dies)" \
      "$(refusal "$d" 'takes flags only' --v8-flags x.js --before "$d/frozen/Signal.js" --after "$d/after/Signal.js" --out "$d/o-f12a")/$(refusal "$d" 'needs =N' --v8-flags=--max-inlined-bytecode-size=abc --before "$d/frozen/Signal.js" --after "$d/after/Signal.js" --out "$d/o-f12b")" "2|1/2|1"
    check "--v8-flags: a refused node option (--snapshot-blob) exits 2 with a named die and OUT not created" \
      "$(refusal "$d" 'must not set --snapshot-blob' --v8-flags=--snapshot-blob=./s --before "$d/frozen/Signal.js" --after "$d/after/Signal.js" --out "$d/o-f2")|$([[ -e "$d/o-f2" ]] && echo present || echo absent)" "2|1|absent"
    mkdir -p "$d/fw"; printf "export * from './Watch.js';\n" >"$d/fw/Signal.js"
    check "file mode: a single-quoted ./Watch.js re-export with no Watch.js beside --before is refused (exit 2)" \
      "$(refusal "$d" 'no Watch.js beside' --before "$d/fw/Signal.js" --after "$d/after/Signal.js" --out "$d/o-f4b")" "2|1"
    # b62 G5a: one of the six GIT_* vars set (the rest unset) -> refused by name in ref / file mode only
    genv() { # NAME=VALUE cwd pattern args... -> "rc|lines matching pattern"
      local kv="$1" cwd="$2" pat="$3"; shift 3
      out=$(cd "$cwd" && unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_COMMON_DIR GIT_CEILING_DIRECTORIES && export "$kv" && "$BASH" "$SELF" --node "$fk/node" "$@" 2>&1) && rc=0 || rc=$?
      printf '%s|%s' "$rc" "$(printf '%s\n' "$out" | grep -c -- "$pat" || true)"
    }
    x='GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, GIT_OBJECT_DIRECTORY, GIT_COMMON_DIR or GIT_CEILING_DIRECTORIES is set'
    check "file mode: a set GIT_DIR / GIT_CEILING_DIRECTORIES is refused by name (exit 2), not read as untracked" \
      "$(genv "GIT_DIR=$d/nogit" "$d" "$x" --before "$d/repo/Signal.js" --after "$d/after/Signal.js" --out "$d/o-g1")/$(genv "GIT_CEILING_DIRECTORIES=$d/repo" "$d" "$x" --before "$d/repo/Signal.js" --after "$d/after/Signal.js" --out "$d/o-g2")" "2|1/2|1"
    printf '%s\n' '// import { x } from "./Signal.js";' "import { x } from '$d/frozen/Signal.js';" \
      '/* import { x } from "./Signal.js"; */' '/**' ' * example:' " * import { x } from './Signal.js';" ' */' "const s = './Signal.js';" >"$d/cdrv.mjs"
    printf '%s\n' '/* c */ import { x } from "./Signal.js"; // ok' >"$d/idrv.mjs"
    check "file mode: a --driver that names ./Signal.js only in a comment is refused; a real import passes the check" \
      "$(refusal "$d" "must import './Signal.js'" --driver "$d/cdrv.mjs" --before "$d/frozen/Signal.js" --after "$d/after/Signal.js" --out "$d/o-cd")/$(refusal "$d" "must import './Signal.js'" --driver "$d/idrv.mjs" --before "$d/frozen/Signal.js" --after "$d/after/Signal.js" --out "$d/o-id")" "2|1/2|0"
  else
    check "git available (the file-mode frozen-copy checks need it)" "missing" "present"
  fi
  cp "$d/t1" "$fk/before.trace"; cp "$d/t2" "$fk/same.trace"
  grep -v '^Inlining 0x1d866858' "$d/t1" >"$fk/drop.trace"      # markDownstream no longer inlined into read.set
  printf '%s\n' '[compiling method 0x1 <JSFunction read.set (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]' \
    'Budget used: 500/920 -- 1 candidate(s) for inlining:' \
    '  - target: 0x3 {0x4 <SharedFunctionInfo helper>}, bytecode size: 100' \
    'Inlining 0x3 {0x4 <SharedFunctionInfo helper>} into 0x1 {0x2 <SharedFunctionInfo read.set>}' \
    '[completed compiling 0x1 <JSFunction read.set (sfi = 0x2)> (target TURBOFAN_JS) - took 0.1, 0.1, 0.1 ms]' >"$fk/mm.trace"
  fake() { # before after -> "rc|verdict line"
    "$BASH" "$SELF" --node "$fk/node" --tiers turbo --no-bytecode --fn read.set --out "$d/o-$2" "$fk/$1" "$fk/$2" \
      >"$d/fake-$2.out" 2>&1 && rc2=0 || rc2=$?
    printf '%s|%s' "$rc2" "$(grep '^VERDICT ' "$d/fake-$2.out" || true)"
  }
  check "driver mode (fake node): a real DIFF exits 1 (the EXIT trap keeps a planned exit)" "$(fake before.trace drop.trace)" "1|VERDICT DIFF"
  check "driver mode (fake node): addresses / frequencies only -> SAME, exit 0" "$(fake before.trace same.trace)" "0|VERDICT SAME"
  check "driver mode (fake node): a budget-model MISMATCH prints a NOTE and leaves the verdict SAME" \
    "$(fake mm.trace mm.trace)|$(grep -c 'NOTE budget model MISMATCH' "$d/fake-mm.trace.out" || true)" "0|VERDICT SAME|1"
  check "driver mode (fake node): limits the binary does not report are ASSUMED, with a NOTE" \
    "$(grep -c 'NOTE    limits not reported by this node binary, ASSUMED' "$d/fake-same.trace.out" || true)" 1
  check "ASSUMED fallbacks are the node 26 defaults (TurboFan small 30, Maglev eager 30)" \
    "$(grep 'ASSUMED' "$d/fake-same.trace.out" | grep -o -e ' max-inlined-bytecode-size-small=[0-9]*' -e ' max-maglev-eager-inlined-bytecode-size=[0-9]*' | tr -d '\n')" \
    " max-inlined-bytecode-size-small=30 max-maglev-eager-inlined-bytecode-size=30"
  check "driver mode (fake node): a SAME run leaves all.turbo.diff.txt at 0 bytes" \
    "$([[ -f "$d/o-same.trace/all.turbo.diff.txt" ]] && wc -c <"$d/o-same.trace/all.turbo.diff.txt" | tr -d ' ')" 0
  check "--out: a reused non-empty subdir is refused (exit 2, named die)" \
    "$(refusal "$d" 'is not empty' --tiers turbo --no-bytecode --fn read.set --out "$d/o-same.trace" "$fk/before.trace" "$fk/same.trace")" "2|1"
  sed '1s/^/driver text/' "$d/t1" >"$fk/glued.trace"; sed '1s/^/driver text/' "$d/t2" >"$fk/glued2.trace"
  sed '1s/^/[ML:7] /' "$d/t2" >"$fk/idprefix.trace"
  check "driver mode (fake node): driver output glued to a compile line is refused (exit 2, named die, not DIFF)" \
    "$(refusal "$d" 'driver output glued to a V8 compile line' --tiers turbo --no-bytecode --fn read.set --out "$d/o-n2" "$fk/before.trace" "$fk/glued.trace")" "2|1"
  check "driver mode (fake node): a legal [ML:7] compilation-id prefix is not read as glue" "$(fake before.trace idprefix.trace)" "0|VERDICT SAME"
  # b62 G5a rows: refusals before any spawn, the -ef driver join, the GIT_* driver control, the kConcurrent evidence check
  local A=(--tiers turbo --no-bytecode --fn read.set)
  check "options: a value on a boolean flag is refused (--only-fn=0 / --concurrent=no / --no-bytecode=x / --help=x: exit 2, named die)" \
    "$(refusal "$d" '^inlining-budget-diff: --only-fn takes no value$' "${A[@]}" --only-fn=0 --out "$d/o-b1" "$fk/before.trace" "$fk/drop.trace")/$(refusal "$d" '^inlining-budget-diff: --concurrent takes no value$' "${A[@]}" --concurrent=no --out "$d/o-b2" "$fk/before.trace" "$fk/drop.trace")/$(refusal "$d" '^inlining-budget-diff: --no-bytecode takes no value$' "${A[@]}" --no-bytecode=x --out "$d/o-b3" "$fk/before.trace" "$fk/drop.trace")/$(refusal "$d" '^inlining-budget-diff: --help takes no value$' --help=x)" "2|1/2|1/2|1/2|1"
  check "driver mode: GIT_DIR set does not refuse (the GIT_* refusal is ref / file mode only)" \
    "$(genv "GIT_DIR=$d/nogit" "$d" '^VERDICT SAME$' "${A[@]}" --out "$d/o-gd" "$fk/before.trace" "$fk/same.trace")" "0|1"
  mkdir -p "$d/x" "$d/real/a/b"; ln -s "$d/real/a/b" "$d/x/lnk"; cp "$fk/before.trace" "$d/real/a/drv.trace"; cp "$fk/drop.trace" "$d/x/drv.trace"
  check "driver mode: a symlink before '..' in a driver path is refused (DRIVER_AFTER / DRIVER_BEFORE, exit 2), never measured as another file" \
    "$(refusal "$d/x" 'DRIVER_AFTER: cannot resolve the directory of' "${A[@]}" --out "$d/o-e1" "$d/real/a/drv.trace" lnk/../drv.trace)/$(refusal "$d/x" 'DRIVER_BEFORE: cannot resolve the directory of' "${A[@]}" --out "$d/o-e2" lnk/../drv.trace "$d/real/a/drv.trace")" "2|1/2|1"
  mkdir -p "$d/bs\\q"
  check "--out: a backslash in DIR, or in the cwd of a relative DIR, is refused (exit 2); an absolute DIR under that cwd runs" \
    "$(refusal "$d/bs\\q" 'a backslash is not allowed' "${A[@]}" --out rel "$fk/before.trace" "$fk/same.trace")/$(refusal "$d" 'a backslash is not allowed' "${A[@]}" --out "o/x\\ty" "$fk/before.trace" "$fk/same.trace")/$(refusal "$d/bs\\q" '^VERDICT SAME$' "${A[@]}" --out "$d/o-bsabs" "$fk/before.trace" "$fk/same.trace")" "2|1/2|1/0|1"
  mkdir -p "$d/a=b"; cp "$fk/node" "$d/a=b/node"
  check "options: an empty --tiers and an = in the resolved node path are refused (exit 2, named dies)" \
    "$(refusal "$d" 'tiers is empty' --tiers " " --no-bytecode --fn read.set --out "$d/o-t1" "$fk/before.trace" "$fk/same.trace")/$(refusal "$d" 'an = is not allowed in the resolved path' "${A[@]}" --node "$d/a=b/node" --out "$d/o-t2" "$fk/before.trace" "$fk/same.trace")" "2|1/2|1"
  check "--v8-flags: any *stress-concurrent-inlining* spelling is refused by name (exit 2)" \
    "$(refusal "$d" 'must not set --stress-concurrent-inlining: --stress-concurrent-inlining implies' "${A[@]}" --v8-flags=--stress-concurrent-inlining --out "$d/o-s1" "$fk/before.trace" "$fk/same.trace")/$(refusal "$d" 'must not set --no-stress-concurrent-inlining: --stress-concurrent-inlining implies' "${A[@]}" --v8-flags=--no-stress-concurrent-inlining --out "$d/o-s2" "$fk/before.trace" "$fk/same.trace")" "2|1/2|1"
  sed '1s/kSynchronous]$/kConcurrent]/' "$d/t2" >"$fk/kc.trace"
  { printf '%s\n' '[marking 0x1 <JSFunction read.set (sfi = 0x2)> for optimization to TURBOFAN_JS, ConcurrencyMode::kConcurrent, reason: hot and stable]'; cat "$d/t2"; } >"$fk/km.trace"
  check "driver mode: a kConcurrent compile line without --concurrent is NO-VERDICT (exit 2, named)" \
    "$(refusal "$d" 'background compile (--no-concurrent-recompilation overridden' "${A[@]}" --out "$d/o-k1" "$fk/before.trace" "$fk/kc.trace")" "2|1"
  check "driver mode: a kConcurrent compile line under --concurrent, and a kConcurrent [marking line, still give a verdict" \
    "$(refusal "$d" '^VERDICT SAME$' "${A[@]}" --concurrent --out "$d/o-k2" "$fk/before.trace" "$fk/kc.trace")/$(fake before.trace km.trace)" "0|1/0|VERDICT SAME"
  # awk PATH shim: exits 2 on the GLUE program only (keyed on code the live and parked forms share, not on the word "glued")
  mkdir -p "$d/shim"
  printf '%s\n' '#!/bin/sh' 'case "$*" in *"index(substr(l, 2)"*) exit 2 ;; esac' "exec \"$(command -v awk)\" \"\$@\"" >"$d/shim/awk"; chmod +x "$d/shim/awk"
  check "driver mode (fake node): a failing glue scan is refused (exit 2, named die), never read as no glue" \
    "$(PATH="$d/shim:$PATH"; refusal "$d" 'cannot scan' --tiers turbo --no-bytecode --fn read.set --out "$d/o-scan" "$fk/glued.trace" "$fk/glued2.trace")" "2|1"
  cat "$d/t1" "$d/bc" >"$fk/bcb.trace"; cat "$d/t2" "$d/bc" >"$fk/bca.trace"
  "$BASH" "$SELF" --node "$fk/node" --tiers turbo --fn read.set --v8-flags=--max-inlined-bytecode-size=09 --out "$d/o-09" "$fk/bcb.trace" "$fk/bca.trace" \
    >"$d/o-09.out" 2>&1 && rc2=0 || rc2=$?
  check "--v8-flags: a leading-zero limit (=09) reads as base 10 in the bytecode report (SAME, no unexpected error)" \
    "$rc2|$(grep '^VERDICT ' "$d/o-09.out" || true)|$(grep -c 'unexpected' "$d/o-09.out" || true)" "0|VERDICT SAME|0"

  # b62 G5b rows (audit 2026-11-09 IBD-opus-1 = R9, IBD-fable-1 = IBD-opus-6 = R15; Q-B57-COMPILE): a 0x inside a name is
  # kept, an address collapses; a compile of fn by THIS tier that reached `[completed compiling` is evidence
  printf '%s\n' 'Inlining 0x3 {0x4 <SharedFunctionInfo a_0x1$0x2.0x3h0x4k90x5>} into 0x1 {0x2 <SharedFunctionInfo M0xa>}' >"$d/an"
  printf '%s\n' '== Inlining 0x3 <SharedFunctionInfo a_0x1$0x2.0x3h0x4k90x5>' >"$d/am"
  awk -v tier=turbo -v tag=0 -v dec="$d/an.dec" -v bud="$d/an.bud" "$NORMALIZE_AWK" "$d/an"
  awk -v tier=maglev -v tag=0 -v dec="$d/am.dec" -v bud="$d/am.bud" "$NORMALIZE_AWK" "$d/am"
  check "normalize: a 0x after a byte other than line start, space, { or ( stays in the name, an address collapses (turbo + maglev, exact lines)" \
    "$(cut -f2 "$d/an.dec")|$(cut -f2 "$d/am.dec")" \
    'Inlining 0x {0x <SharedFunctionInfo a_0x1$0x2.0x3h0x4k90x5>} into 0x {0x <SharedFunctionInfo M0xa>}|== Inlining 0x <SharedFunctionInfo a_0x1$0x2.0x3h0x4k90x5>'
  fkr() { # out tiers fn before after -> "rc|VERDICT line|guard ok / NO-VERDICT line of fn"
    "$BASH" "$SELF" --node "$fk/node" --tiers "$2" --no-bytecode --runs 2 --fn "$3" --out "$d/o-$1" ${6:+"$6"} "$fk/$4" "$fk/$5" >"$d/fkr-$1.out" 2>&1 && rc2=0 || rc2=$?
    printf '%s|%s|%s' "$rc2" "$(grep '^VERDICT ' "$d/fkr-$1.out" || true)" "$(grep -e '^  guard ok:' -e "^  $3: NO-VERDICT" "$d/fkr-$1.out" || true)"
  }
  local TC='[compiling method 0x1 <JSFunction m0 (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]'
  local TE='[completed compiling 0x1 <JSFunction m0 (sfi = 0x2)> (target TURBOFAN_JS) - took 0.1, 0.1, 0.1 ms]'
  local OC='[compiling method 0x5 <JSFunction oth (sfi = 0x6)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]'
  local OI='Inlining 0x7 {0x8 <SharedFunctionInfo leaf>} into 0x5 {0x6 <SharedFunctionInfo oth>}'
  local OE='[completed compiling 0x5 <JSFunction oth (sfi = 0x6)> (target TURBOFAN_JS) - took 0.1, 0.1, 0.1 ms]'
  printf '%s\n' "$TC" 'Inlining 0x3 {0x4 <SharedFunctionInfo h0x1>} into 0x1 {0x2 <SharedFunctionInfo m0>}' "$TE" >"$fk/h1.trace"
  sed 's/h0x1/h0x2/' "$fk/h1.trace" >"$fk/h2.trace"
  printf '%s\n' "${TC/TURBOFAN_JS/MAGLEV}" '== Inlining 0x3 <SharedFunctionInfo h0x1>' "${TE/TURBOFAN_JS/MAGLEV}" >"$fk/g1.trace"
  sed 's/h0x1/h0x2/' "$fk/g1.trace" >"$fk/g2.trace"
  check "driver mode (fake node): m0 inlining h0x1 vs h0x2 is a DIFF (turbo), not an erased name" "$(fkr r9t turbo m0 h1.trace h2.trace)" "1|VERDICT DIFF|  guard ok: m0"
  check "driver mode (fake node): --fn h0x1 finds its own decision line (no h0x1 compile): SAME" "$(fkr r9s turbo h0x1 h1.trace h1.trace)" "0|VERDICT SAME|  guard ok: h0x1"
  check "driver mode (fake node): Maglev == Inlining h0x1 vs h0x2 is a DIFF" "$(fkr r9m maglev m0 g1.trace g2.trace)" "1|VERDICT DIFF|  guard ok: m0"
  # null control (b70 NULLCTL): ncnode = the fake node + a per-driver spawn counter; spawn n of driver X cats X.k<n> when it exists
  sed '$d' "$fk/node" >"$fk/ncnode"
  printf '%s\n' 'n=$(cat "$last.n" 2>/dev/null || echo 0); n=$((n + 1)); echo "$n" >"$last.n"' \
    'if [ -e "$last.k$n" ]; then cat "$last.k$n"; else cat "$last"; fi' >>"$fk/ncnode"
  chmod +x "$fk/ncnode"
  ncr() { # tag runs tier before after [flag] -> "rc|VERDICT line|the judge line"
    "$BASH" "$SELF" --node "$fk/ncnode" --tiers "$3" --no-bytecode --runs "$2" --fn m0 ${6:+"$6"} --out "$d/o-$1" "$fk/$4" "$fk/$5" >"$d/ncr-$1.out" 2>&1 && rc2=0 || rc2=$?
    printf '%s|%s|%s' "$rc2" "$(grep '^VERDICT ' "$d/ncr-$1.out" || true)" "$(grep -e '^  all decision lines: ' -e '^  m0 (--only-fn): ' "$d/ncr-$1.out" || true)"
  }
  local NCT='differ (tier-up noise on this host)  (lines before/after run 1: 1/1)'
  for x in nh na n3; do cp "$fk/h1.trace" "$fk/$x.trace"; done
  cp "$fk/g1.trace" "$fk/ng.trace"; cp "$fk/g1.trace" "$fk/nb.trace"; cp "$fk/g2.trace" "$fk/nb.trace.k2"
  cp "$fk/h2.trace" "$fk/na.trace.k2"; cp "$fk/h2.trace" "$fk/n3.trace.k3"
  check "null control (fake node): maglev, before run 2 inlines h0x2, run 1 h0x1 -> NO-VERDICT naming before (exit 2)" "$(ncr ncb 2 maglev nb.trace ng.trace)" \
    "2|VERDICT NO-VERDICT|  all decision lines: NO-VERDICT -- null control: before run 1 vs before run 2 $NCT"
  check "null control (fake node): --only-fn, after run 2 inlines h0x2, run 1 h0x1 -> NO-VERDICT naming after (exit 2)" "$(ncr nca 2 turbo nh.trace na.trace --only-fn)" \
    "2|VERDICT NO-VERDICT|  m0 (--only-fn): NO-VERDICT -- null control: after run 1 vs after run 2 $NCT"
  check "null control (fake node): --runs 4, after run 3 differs, runs 1 2 4 equal -> NO-VERDICT naming run 3 (exit 2)" "$(ncr nc3 4 turbo nh.trace n3.trace)" \
    "2|VERDICT NO-VERDICT|  all decision lines: NO-VERDICT -- null control: after run 1 vs after run 3 $NCT"
  # Q-B62-ADDR: a 0x after a non-ASCII byte (U+00E9 as UTF-8 \303\251) is part of the name, never an address
  printf '%s\n%b\n%s\n' "$TC" 'Inlining 0x3 {0x4 <SharedFunctionInfo \0303\02510x1>} into 0x1 {0x2 <SharedFunctionInfo m0>}' "$TE" >"$fk/n1.trace"
  printf '%s\n%b\n%s\n' "$TC" 'Inlining 0x3 {0x4 <SharedFunctionInfo \0303\02510x2>} into 0x1 {0x2 <SharedFunctionInfo m0>}' "$TE" >"$fk/n2.trace"
  check "driver mode (fake node): m0 inlining <e-acute>0x1 vs <e-acute>0x2 is a DIFF (a 0x after a non-ASCII byte is kept)" "$(fkr rna turbo m0 n1.trace n2.trace)" "1|VERDICT DIFF|  guard ok: m0"
  local NV="2|VERDICT NO-VERDICT|  m0: NO-VERDICT -- no trace of m0 in before run 1 (no decision line names it, no completed turbo compile of it: no evidence)"
  printf '%s\n' "$TC" "$TE" "$OC" "$OI" "$OE" >"$fk/ca.trace"
  printf '%s\n' "${TC/TURBOFAN_JS/MAGLEV}" "${TE/TURBOFAN_JS/MAGLEV}" "$OC" "$OI" "$OE" >"$fk/cb.trace"
  printf '%s\n' "$TC" '[aborted optimizing 0x1 <JSFunction m0 (sfi = 0x2)> (target TURBOFAN_JS) because: Function is too big to be optimized - took 0.1, 0.0, 0.0 ms]' \
    "$OC" "$OI" "$OE" >"$fk/cc.trace"
  printf '%s\n' "$TC" "$OE" "$OC" "$OI" "$OE" >"$fk/cd.trace"
  printf '%s\n' "${TC/), mode:/) OSR, mode:}" "$TE" "$OC" "$OI" "$OE" >"$fk/ce.trace"
  check "guard (fake node): a completed TurboFan compile of m0 with no decision line naming it is evidence: SAME" "$(fkr r15a turbo m0 ca.trace ca.trace)" "0|VERDICT SAME|  guard ok: m0"
  check "guard (fake node): only a Maglev compile of m0 is no turbo evidence: NO-VERDICT" "$(fkr r15b turbo m0 cb.trace cb.trace)" "$NV"
  check "guard (fake node): an aborted TurboFan compile of m0 is no evidence: NO-VERDICT" "$(fkr r15c turbo m0 cc.trace cc.trace)" "$NV"
  check "guard (fake node): another unit's completion (or a non-OSR completion of an OSR unit) does not complete m0: NO-VERDICT" \
    "$(fkr r15d turbo m0 cd.trace cd.trace)/$(fkr r15e turbo m0 ce.trace ce.trace)" "$NV/$NV"

  # b65 G5c rows (Q-RL-TURBO, Q-B62-TL): --turbolev on the command line is refused by name; a --v8-options default of
  # --turbolev refuses every tier before any driver spawn; a maglev decision line in a TurboFan-tier unit is NO-VERDICT;
  # V8 14.6's lowercase `generated N nodes.` line is a budget event (the fake node lists both Turbolev flags, default off)
  check "--v8-flags: --turbolev and --turbolev_future are refused by name (exit 2, OUT not created); --no-turbolev passes (SAME)" \
    "$(refusal "$d" 'must not set --turbolev: --turbolev changes which tier --trace-maglev-inlining describes; unsupported' "${A[@]}" --v8-flags=--turbolev --out "$d/o-tl1" "$fk/before.trace" "$fk/same.trace")|$([[ -e "$d/o-tl1" ]] && echo present || echo absent)/$(refusal "$d" 'must not set --turbolev_future: --turbolev changes' "${A[@]}" --v8-flags=--turbolev_future --out "$d/o-tl2" "$fk/before.trace" "$fk/same.trace")/$(refusal "$d" '^VERDICT SAME$' "${A[@]}" --v8-flags=--no-turbolev --out "$d/o-tl3" "$fk/before.trace" "$fk/same.trace")" "2|1|absent/2|1/0|1"
  mkdir -p "$d/tl"; sed 's/default: --no-turbolev"/default: --turbolev"/' "$fk/node" >"$d/tl/node"; chmod +x "$d/tl/node"
  check "Turbolev: a --v8-options default of --turbolev is NO-VERDICT for every tier before any driver spawn (exit 2, raw/ dec/ empty)" \
    "$(refusal "$d" 'Turbolev is on by default in this V8 (--v8-options)' "${A[@]}" --node "$d/tl/node" --out "$d/o-tlon" "$fk/before.trace" "$fk/same.trace")|$(find "$d/o-tlon/raw" "$d/o-tlon/dec" -type f | wc -l | tr -d ' ')" "2|1|0"
  local MLC="${TC/TURBOFAN_JS/MAGLEV}" MLE="${TE/TURBOFAN_JS/MAGLEV}" MLI='== Inlining 0x3 <SharedFunctionInfo l1>' HQI='== Inlining 0x7 <SharedFunctionInfo q>'
  local HTC='[compiling method 0x5 <JSFunction hot (sfi = 0x6)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]'
  local HTE='[completed compiling 0x5 <JSFunction hot (sfi = 0x6)> (target TURBOFAN_JS) - took 0.1, 0.1, 0.1 ms]'
  printf '%s\n' "$MLC" "$MLI" "$MLI" "$MLE" "$HTC" "$HQI" "$HQI" "$HTE" >"$fk/tf1.trace"
  printf '%s\n' "$MLC" "$MLI" "$MLI" "$MLE" "${HTC/), mode:/) OSR, mode:}" "$HQI" "${HTE/) - took/) OSR - took}" >"$fk/tf2.trace"
  check "Turbolev (fake node): maglev decision lines in TurboFan-tier units (@TF before, @TF-OSR after) are NO-VERDICT and counted, never a DIFF" \
    "$(fkr tfa maglev m0 tf1.trace tf2.trace)|$(grep -cxF '=== maglev: NO-VERDICT -- 6 decision line(s) in TurboFan-tier (@TF) units (Turbolev?)' "$d/fkr-tfa.out" || true)" "2|VERDICT NO-VERDICT||1"
  cp "$d/v27u" "$fk/ln.trace"
  check "maglev (fake node): a line that starts INLINE / SKIP and is not V8's own is a named die, exit 2" \
    "$(fkr ln maglev ibdProbeHost ln.trace ln.trace)|$(fkr lnc maglev ibdProbeHost ln.trace ln.trace --concurrent)|$(
      cat "$d/fkr-ln.out" "$d/fkr-lnc.out" | grep -c '^inlining-budget-diff: cannot normalize ')" \
    "2|VERDICT NO-VERDICT||2|VERDICT NO-VERDICT||2"
  printf '%s\n' "$MLC" '> generated 13 nodes. regular_budget += 54 ~~> 54' "$MLE" >"$d/lg"
  awk -v tier=maglev -v tag=1 -v dec="$d/lg.dec" -v bud="$d/lg.bud" "$NORMALIZE_AWK" "$d/lg"
  check "maglev: V8 14.6's lowercase '> generated N nodes. regular_budget' line is a budget event of its unit" "$(grep '^B' "$d/lg.bud" | cut -f2-)" "$(printf 'm0@ML\tregular\t54\t54')"

  # fv1-132 B2 (Q-FV1-HOW (a), Q-FV1-PROBECONC (a)): the probe on a fake node (probe.txt beside it: V8 13.6 bytes =
  # blind, empty = notier, absent = a failed run; pc logs every argv). Its class prints inside the tier loop: on the
  # default tiers turbo keeps its own verdict and maglev skips its driver runs (raw/ holds the probe + turbo runs only)
  mkdir -p "$d/pb" "$d/pn" "$d/pf" "$d/pc"; cp "$d/p24" "$d/pb/probe.txt"; : >"$d/pn/probe.txt"
  cp "$d/p26" "$d/pc/probe.txt"; for x in pb pn pf; do cp "$fk/node" "$d/$x/node"; done
  { sed -n 1p "$fk/node"; printf '%s\n' 'echo "$*" >>"$(dirname "$0")/argv"'; sed 1d "$fk/node"; } >"$d/pc/node"
  chmod +x "$d/pb/node" "$d/pn/node" "$d/pf/node" "$d/pc/node"
  pbr() { # tag before after args... -> rc2; the output in $d/pbr-<tag>.out, the node in $d/<tag>/
    local o="$1" b="$2" a="$3"; shift 3
    "$BASH" "$SELF" --node "$d/$o/node" --no-bytecode --runs 2 "$@" --out "$d/o-$o" "$fk/$b" "$fk/$a" \
      >"$d/pbr-$o.out" 2>&1 && rc2=0 || rc2=$?
  }
  pbr pb h1.trace h1.trace --fn m0
  x="=== maglev: NO-VERDICT -- this V8's Maglev trace does not print non-small eager inlines (probe: 0 of 2 lines); use"
  check "maglev probe (fake node, V8 13.6 bytes, default tiers): blind -> NO-VERDICT after turbo's SAME, no runs" \
    "$rc2|$(awk '/^=== /{ printf "%s;", $2 }' "$d/pbr-pb.out")|$(grep -cxF "$x --tiers turbo" "$d/pbr-pb.out")|$(
    grep -c '^  all decision lines: SAME' "$d/pbr-pb.out")|$(grep -c '^VERDICT ' "$d/pbr-pb.out")|$(
    ls "$d/o-pb/raw" | tr '\n' ' ')" \
    "2|turbo;maglev:;|1|1|1|maglev.probe.1.txt turbo.after.1.txt turbo.after.2.txt $(echo turbo.before.{1,2}.txt) "
  pbr pn g1.trace g1.trace --tiers maglev --fn m0
  x="=== maglev: NO-VERDICT -- the Maglev probe did not tier up, so the trace has no inlining decisions at all (node <="
  check "maglev probe (fake node, no Maglev unit in the probe trace): notier -> NO-VERDICT, 'did not tier up', 0 runs" \
    "$rc2|$(grep -cxF "$x 22 does not run Maglev by default: use --tiers turbo)" "$d/pbr-pn.out")|$(
    ls "$d/o-pn/raw" | tr '\n' ' ')" "2|1|maglev.probe.1.txt "
  pbr pf g1.trace g1.trace --tiers maglev --fn m0
  check "maglev probe (fake node): a probe run that exits non-zero is a named die (exit 2), never a verdict" \
    "$rc2|$(grep -c '^inlining-budget-diff: driver exited non-zero: .* ibd-probe\.mjs (in ' "$d/pbr-pf.out")|$(grep -c \
    '^VERDICT ' "$d/pbr-pf.out")|$(grep -c '^VERDICT NO-VERDICT$' "$d/pbr-pf.out")" "2|1|1|1"
  check "maglev probe ok (fake node, V8 14.6 bytes): the 1st line under === maglev; a turbo-only run spawns no probe" \
    "$(awk '/^=== maglev$/ { getline; print; exit }' "$d/fkr-r9m.out")|$(ls "$d/o-r9t/raw" | grep -c probe || true)" \
    "  maglev probe ok: this V8's Maglev trace printed 2 of 2 inlines of the probe's non-small callee|0"
  pbr pc g1.trace g1.trace --tiers maglev --fn h0x1 --concurrent
  check "maglev probe under --concurrent (Q-FV1-PROBECONC (a)): only the probe: --no-concurrent-recompilation, tags" \
    "$rc2|$(grep -c 'ibd-probe\.mjs$' "$d/pc/argv")|$(grep -c ' --no-concurrent-recompilation ibd-probe\.mjs$' \
    "$d/pc/argv")|$(grep -c 'g1\.trace$' "$d/pc/argv")|$(grep -c 'no-concurrent' "$d/pc/argv")|$(cut -f1 \
    "$d/o-pc/dec/maglev.probe.1.tsv" | sort -u | tr '\n' ' ')" "0|1|1|4|1|ibdProbeHost@ML "

  # b62 G5b rows (audit R2, Q-B57-PIPE, Q-B60-TMPFULL): the bytecode probe reads a regular temp file, appends 64 KiB, removes it
  local bq bs=""
  for bq in "3 5 7 1" "3 5 0 1" "3 0 0 1" "3 0 0 0" "0 0 0 0"; do bc_rc $bq; bs="$bs/$BC_RC"; done
  check "bytecode probe: step precedence awk > tr > append > node" "$bs" "/awk:7/tr:5/append:1/3/0"
  bcr() { # out -> "rc|count of lines matching $2|VERDICT line"; the rest of the argv picks node / env (fake node, both .bc traces)
    local o="$1" pat="$2"; shift 2
    "$@" --tiers turbo --fn read.set --out "$d/o-$o" "$fk/bcb.trace" "$fk/bca.trace" >"$d/bcr-$o.out" 2>&1 && rc2=0 || rc2=$?
    printf '%s|%s|%s' "$rc2" "$(grep -cE -- "$pat" "$d/bcr-$o.out" || true)" "$(grep '^VERDICT ' "$d/bcr-$o.out" || true)"
  }
  mkdir -p "$d/rt/rel"
  check "bytecode probe: a relative TMPDIR names the caller-cwd temp file, read then removed (285 -> 285, 0 left)" \
    "$(cd "$d/rt" && TMPDIR=rel bcr rt '^  read\.set: 285 -> 285 bytes \(\+0\)$' "$BASH" "$SELF" --node "$fk/node")|$(ls "$d/rt/rel" | wc -l | tr -d ' ')" \
    "0|1|VERDICT SAME|0"
  : >"$d/notadir"
  check "bytecode probe: a failed mktemp prints (mktemp exited N) for each side; the verdict is unmoved (SAME)" \
    "$(TMPDIR="$d/notadir" bcr mt '^  read\.set: \(mktemp exited [1-9][0-9]*\) -> \(mktemp exited [1-9][0-9]*\)$' "$BASH" "$SELF" --node "$fk/node")" "0|1|VERDICT SAME"
  check "bytecode probe: ulimit -f 32 (XFSZ ignored) fails the 64 KiB append: (append exited N) for each side, SAME" \
    "$(trap '' XFSZ; ulimit -f 32; bcr ul '^  read\.set: \(append exited [1-9][0-9]*\) -> \(append exited [1-9][0-9]*\)$' "$BASH" "$SELF" --node "$fk/node")" "0|1|VERDICT SAME"
  { printf '%s\n' '#!/bin/sh' 'case " $* " in *" --print-bytecode "*) exit 3 ;; esac'; tail -n +2 "$fk/node"; } >"$fk/node3"; chmod +x "$fk/node3"
  check "bytecode probe: node failing --print-bytecode is a named die (exit 2, one VERDICT NO-VERDICT line)" \
    "$(bcr n3 '^inlining-budget-diff: bytecode probe of read\.set: node exited 3$' "$BASH" "$SELF" --node "$fk/node3")" "2|1|VERDICT NO-VERDICT"

  # --- 2026-10-30 fixes, each from a real node v26.8.2 trace shape -------------------------------------------
  bud() { # canned-trace tag want fn [tier] -> BUDGET_AWK rows for side=before
    awk -v tier="${5:-turbo}" -v tag="$2" -v dec="$d/x.dec" -v bud="$d/x.bud" "$NORMALIZE_AWK" "$d/$1"
    awk -v fn="$4" -v want="$3" -v tfcum=920 -v mgcum=920 -v scale=1.2 -F '\t' "$BUDGET_AWK" side=before "$d/x.bud" side=after "$d/x.bud" \
      | awk -F '\t' '$1 == "before"'
  }
  printf '%s\n' '[compiling method 0x1 <JSFunction hot (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]' \
    'Considering 0x3 {0x4 <SharedFunctionInfo t1>} for inlining with 0x5 {0x6 <FeedbackVector[1]>}' \
    'Considering 0x7 {0x8 <SharedFunctionInfo t2>} for inlining with 0x9 {0xa <FeedbackVector[1]>}' \
    'Inlining small function(s) at call site #49:JSCall' \
    'Inlining 0x3 {0x4 <SharedFunctionInfo t1>} into 0x1 {0x2 <SharedFunctionInfo hot>}' \
    'Inlining 0x7 {0x8 <SharedFunctionInfo t2>} into 0x1 {0x2 <SharedFunctionInfo hot>}' \
    'Considering 0xb {0xc <SharedFunctionInfo big>} for inlining with 0xd {0xe <FeedbackVector[9]>}' \
    'Budget used: 0/920 -- 1 candidate(s) for inlining:' \
    '- candidate: JSCall node #60 with frequency 1, has_heapnum_param:0, 1 target(s):' \
    '  - target: 0xb {0xc <SharedFunctionInfo big>}, bytecode size: 120' \
    'Inlining 0xb {0xc <SharedFunctionInfo big>} into 0x1 {0x2 <SharedFunctionInfo hot>}' \
    '[completed compiling 0x1 <JSFunction hot (sfi = 0x2)> (target TURBOFAN_JS) - took 0.1, 0.1, 0.1 ms]' >"$d/poly"
  check "turbo budget: a polymorphic small site (1 marker, 2 Inlining lines) counts BOTH as small" \
    "$(bud poly 1 TF hot | awk -F '\t' '{print $4"/"$5"/"$6"/"$13}')" "3/2/120/ok(+120 after last print)"
  printf '%s\n' '[compiling method 0x1 <JSFunction hot (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]' \
    'Considering 0x3 {0x4 <SharedFunctionInfo s>} for inlining with 0x5 {0x6 <FeedbackVector[1]>}' \
    'Inlining small function(s) at call site #12:JSCall' \
    'Not inlining 0x3 {0x4 <SharedFunctionInfo s>} into 0x1 {0x2 <SharedFunctionInfo hot>} because of a test bailout' \
    'Budget used: 0/920 -- 1 candidate(s) for inlining:' \
    '  - target: 0xb {0xc <SharedFunctionInfo x>}, bytecode size: 100' \
    'Inlining 0xb {0xc <SharedFunctionInfo x>} into 0x1 {0x2 <SharedFunctionInfo hot>}' \
    '[completed compiling 0x1 <JSFunction hot (sfi = 0x2)> (target TURBOFAN_JS) - took 0.1, 0.1, 0.1 ms]' >"$d/leak"
  check "turbo budget: a small marker with no Inlining does not leak into the next regular inline" \
    "$(bud leak 1 TF hot | awk -F '\t' '{print $4"/"$5"/"$6}')" "1/0/100"
  printf '%s\n' '[compiling method 0x1 <JSFunction hot (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]' \
    'Budget used: 0/920 -- 3 candidate(s) for inlining:' \
    '  - target: 0x5 {0x6 <SharedFunctionInfo h>}, bytecode size: 454' \
    '  - target: 0x5 {0x6 <SharedFunctionInfo h>}, bytecode size: 454' \
    '  - target: 0x5 {0x6 <SharedFunctionInfo h>}, bytecode size: 454' \
    'Inlining 0x5 {0x6 <SharedFunctionInfo h>} into 0x1 {0x2 <SharedFunctionInfo hot>}' \
    'Budget used: 454/920 -- 2 candidate(s) for inlining:' \
    '  - target: 0x5 {0x6 <SharedFunctionInfo h>}, bytecode size: 454' \
    '  - target: 0x5 {0x6 <SharedFunctionInfo h>}, bytecode size: 454' \
    '[completed compiling 0x1 <JSFunction hot (sfi = 0x2)> (target TURBOFAN_JS) - took 0.1, 0.1, 0.1 ms]' >"$d/sites"
  check "turbo budget: no node ids -> sites = largest count in one round (3 sites, 1 inlined -> dropped x2)" \
    "$(bud sites 1 TF h | awk -F '\t' '$2 == "hot@TF" {print $4"/"$6"/"$12"/"$13}')" "1/454/h(454,budget?)x2/ok"
  # real node v26.8.2 shape (--max-inlined-bytecode-size-cumulative=300): med inlined at #18; inlining wrap then
  # EXPOSES two new med sites (#178, #169) that are both dropped. Largest-per-round would say 2 sites -> x1.
  printf '%s\n' '[compiling method 0x1 <JSFunction hot (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]' \
    'Budget used: 0/300 -- 2 candidate(s) for inlining:' \
    '- candidate: JSCall node #18 with frequency 0.947368, has_heapnum_param:0, 1 target(s):' \
    '  - target: 0x3 {0x4 <SharedFunctionInfo med>}, bytecode size: 131' \
    '- candidate: JSCall node #64 with frequency 0.263158, has_heapnum_param:1, 1 target(s):' \
    '  - target: 0x5 {0x6 <SharedFunctionInfo wrap>}, bytecode size: 80' \
    'Inlining 0x3 {0x4 <SharedFunctionInfo med>} into 0x1 {0x2 <SharedFunctionInfo hot>}' \
    'Budget used: 131/300 -- 1 candidate(s) for inlining:' \
    '- candidate: JSCall node #64 with frequency 0.263158, has_heapnum_param:1, 1 target(s):' \
    '  - target: 0x5 {0x6 <SharedFunctionInfo wrap>}, bytecode size: 80' \
    'Inlining 0x5 {0x6 <SharedFunctionInfo wrap>} into 0x1 {0x2 <SharedFunctionInfo hot>}' \
    'Budget used: 211/300 -- 2 candidate(s) for inlining:' \
    '- candidate: JSCall node #178 with frequency 0.262118, has_heapnum_param:1, 1 target(s):' \
    '  - target: 0x3 {0x4 <SharedFunctionInfo med>}, bytecode size: 131' \
    '- candidate: JSCall node #169 with frequency 0.262118, has_heapnum_param:0, 1 target(s):' \
    '  - target: 0x3 {0x4 <SharedFunctionInfo med>}, bytecode size: 131' \
    '[completed compiling 0x1 <JSFunction hot (sfi = 0x2)> (target TURBOFAN_JS) - took 0.1, 0.1, 0.1 ms]' >"$d/exposed"
  check "turbo budget: sites counted by node id; sites exposed in a later round count (med: 3 sites, 1 inlined -> x2)" \
    "$(bud exposed 1 TF med | awk -F '\t' '$2 == "hot@TF" {print $4"/"$6"/"$12"/"$13}')" "2/211/med(131,budget?)x2/ok"
  check "turbo budget under --concurrent (unit *): used / model '-' (all compiles merged)" \
    "$(bud t1 0 TF read.set | awk -F '\t' '{print $2"/"$6"/"$12"/"$13}')" "*/-/-/-"
  printf '%s\n' '[compiling method 0x1 <JSFunction hot (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]' \
    '  greedy inlining 0x3 {0x4 <SharedFunctionInfo s>}: small function, skipping max-depth' \
    '  cannot inline 0x3 {0x4 <SharedFunctionInfo s>}: test rejection' \
    '== Inlining 0x5 <SharedFunctionInfo y>' >"$d/mgleak"
  check "maglev budget: a greedy line rejected by 'cannot inline' does not mark the next inline as small" \
    "$(bud mgleak 1 ML y maglev | awk -F '\t' '$2 == "hot@ML" {print $4"/"$5}')" "1/0"
  printf '%s\n' '  --max-inlined-bytecode-size (maximum size of bytecode for a single inlining)' '        type: int  default: --max-inlined-bytecode-size=460' \
    '  --max-inlined-bytecode-size-small (maximum size of bytecode considered for small function inlining)' '        type: int  default: --max-inlined-bytecode-size-small=30' \
    '  --reserve-inline-budget-scale-factor (scale factor)' '        type: float  default: --reserve-inline-budget-scale-factor=1.2' \
    '  --max-maglev-eager-inlined-bytecode-size (maximum size of bytecode considered for eager inlining)' \
    '        type: int  default: --max-maglev-eager-inlined-bytecode-size=30' >"$d/opts-new"
  sed -E 's/default: --[a-z0-9-]+=/default: /' "$d/opts-new" >"$d/opts-old"
  check "limits: node 26 'default: --flag=value' format (incl. the Maglev eager limit)" "$(awk "$LIMITS_AWK" "$d/opts-new" | tr '\n' ' ')" \
    "max-inlined-bytecode-size=460 max-inlined-bytecode-size-small=30 reserve-inline-budget-scale-factor=1.2 max-maglev-eager-inlined-bytecode-size=30 "
  check "limits: older 'default: value' format gives the same values" "$(awk "$LIMITS_AWK" "$d/opts-old" | tr '\n' ' ')" \
    "max-inlined-bytecode-size=460 max-inlined-bytecode-size-small=30 reserve-inline-budget-scale-factor=1.2 max-maglev-eager-inlined-bytecode-size=30 "
  : >"$d/empty.ms"; printf '      1 *\tInlining 0x {0x <SharedFunctionInfo f>} into 0x {0x <SharedFunctionInfo g>}\n' >"$d/one-line.ms"
  check "multiset diff: an EMPTY first file still reads as before=0 (FILENAME, not FNR == NR)" \
    "$(awk "$MSDIFF_AWK" "$d/empty.ms" "$d/one-line.ms" | cut -c1-21)" "  before=0 after=1  I"
  printf '%s\n' '[generated bytecode for function: f (0x1 <SharedFunctionInfo f>)]' 'Bytecode length: 106' \
    '[generated bytecode for function: f (0x2 <SharedFunctionInfo f>)]' 'Bytecode length: 35' \
    '[generated bytecode for function: f (0x3 <SharedFunctionInfo f>)]' 'Bytecode length: 210' \
    '[generated bytecode for function: f (0x4 <SharedFunctionInfo f>)]' 'Bytecode length: 106' >"$d/bc2"
  # (for-in order printed 210,106,35 here on BSD awk: the order of the SET, not of the input)
  check "bytecode probe: same-name functions -> first-seen order, no duplicates" "$(awk -v fn=f "$BYTECODE_AWK" "$d/bc2")" "106,35,210"
  # Q-B62-TEAR / -TEAR2: the two tear shapes measured on node v26.8.2 (a driver Worker's newlines inside the probe text) + digits then junk
  printf '%s\n' '[generated bytecode for function: f (0x1 <SharedFunctionInfo f>)]' 'Bytecode length: 3' \
    '[generated bytecode for function: ' 'f (' '0x2 <SharedFunctionInfo f>)]' 'Bytecode length: 50' >"$d/bc-hdr"
  check "bytecode probe: a header split by a newline (not whole) -> ?" "$(awk -v fn=f "$BYTECODE_AWK" "$d/bc-hdr")" "?"
  printf '%s\n' '[generated bytecode for function: f (0x1 <SharedFunctionInfo f>)]' 'Bytecode length: 3' \
    '[generated bytecode for function: f (0x2 <SharedFunctionInfo f>)]' 'Bytecode length: ' '50' >"$d/bc-len"
  check "bytecode probe: a length line split before its digits -> ?" "$(awk -v fn=f "$BYTECODE_AWK" "$d/bc-len")" "?"
  printf '%s\n' '[generated bytecode for function: f (0x1 <SharedFunctionInfo f>)]' 'Bytecode length: 5w' >"$d/bc-junk"
  check "bytecode probe: digits then junk on a length line -> ?" "$(awk -v fn=f "$BYTECODE_AWK" "$d/bc-junk")" "?"
  printf '%s\n' '[generated bytecode for function: f (0x1 <SharedFunctionInfo f>)]' \
    '[generated bytecode for function: f (0x2 <SharedFunctionInfo f>)]' 'Bytecode length: 5' >"$d/bc-pend"
  check "bytecode probe: a header with no length before the next header -> ?" "$(awk -v fn=f "$BYTECODE_AWK" "$d/bc-pend")" "?"
  printf '%s\n' '[generated bytecode for function: f (0x1 <SharedFunctionInfo f>)]' 'Bytecode length: 3' \
    '[generated bytecode for function: f (0x2 <SharedFunctionInfo f>)]' >"$d/bc-eof"
  check "bytecode probe: a header with no length before EOF -> ?" "$(awk -v fn=f "$BYTECODE_AWK" "$d/bc-eof")" "?"
  printf '%s\n' '[generated bytecode for function:  (0x1 <SharedFunctionInfo>)]' 'Bytecode length: 7' \
    '[generated bytecode for function: f (0x2 <SharedFunctionInfo f>)]' 'Bytecode length: 106' >"$d/bc-anon"
  check "bytecode probe: an anonymous function's header (empty name) is whole, not torn" "$(awk -v fn=f "$BYTECODE_AWK" "$d/bc-anon")" "106"
  printf '%s\r\n' '[generated bytecode for function: f (0x1 <SharedFunctionInfo f>)]' 'Bytecode length: 5' >"$d/bc-cr"
  check "bytecode probe: a CR-terminated length line still reads (as before the tear rules)" "$(awk -v fn=f "$BYTECODE_AWK" "$d/bc-cr")" "5"

  # ibd-names: a function name (V8 prints it raw) can stand in for V8 text: WHOLE_AWK on canned lines, then through the tool
  wh() { local t="$1"; shift; printf '%s\n' "$@" | awk -v tier="$t" "$WHOLE_AWK"; }   # tier line... -> clean | line N <cause>
  local WC='starts as a V8 line that holds a function name, but does not end as V8 ends it' WI=''
  local WT='ends as a V8 line that holds a function name, but does not start as one' WN='holds more function names than V8 prints there'
  local WO='is an inlining decision outside every compile record' NS='0x3 {0x4 <SharedFunctionInfo nm>}' HS='0x1 {0x2 <SharedFunctionInfo m0>}'
  local KH=' for optimization to MAGLEV, ConcurrencyMode::kConcurrent' RH=', reason: hot and stable]' QN=qqqqqqqqqqqqqqqqqqqqqqqqqqqqqq   # 30 bytes
  local CC="Cannot consider $HS for inlining (no feedback vector)" CM="  cannot inline $HS: maximum inlining ids"
  # one line per kind() (the last three are Maglev's); the name is nm
  local -a WL=("[marking 0x1 <JSFunction nm (sfi = 0x2)>$KH$RH" "${TC/m0/nm}" "Considering $NS for inlining with 0x5 {0x6 <FeedbackVector[12]>}"
    "Cannot consider $NS for inlining (reason: exceeds bytecode limit)" "Not considering $NS for inlining (feedback vector changed)"
    "  - target: $NS, bytecode size: 440, existing opt code's inlined bytecode size: 128" "Inlining $NS into $HS"
    "Not inlining $NS into $HS because source positions are missing." 'Considering wasm function [1] nm of module 0x5 for inlining'
    '== Inlining 0x4 <SharedFunctionInfo nm>' "  greedy inlining $NS: small function, skipping max-depth" "  cannot inline $NS: 24"
    "  considering $NS for inlining" "  non-eager inlining $NS" "Considering for inlining 3 : $NS score:0.5" "${TE/m0/nm}"
    '[disabled optimization for 0x4 <SharedFunctionInfo nm>, reason: Optimization is always disabled]'
    '[completed optimizing 0x1 <JSFunction nm (sfi = 0x2)> (target TURBOFAN_JS)]')
  check "names: every V8 line that holds a name, whole, is clean (each kind, anonymous, OSR, FeedbackCell, wasm, CR, [ML:7])" \
    "$(wh turbo "${WL[@]}" "[marking 0x1 <JSFunction (sfi = 0x2)>$KH]" '[marking 0x1 <JSFunction nm (sfi = 0x2)> for optimized recompilation because --always-turbofan]' \
      "${TC/), mode:/) OSR, mode:}" 'Inlining 0x3 {0x4 <SharedFunctionInfo>} into 0x1 {0x2 <SharedFunctionInfo>} (inside try-block)' "  - target: $NS, no bytecode" \
      'Cannot consider 0x3 {0x4 <FeedbackCell[one closure]>} for inlining (no feedback vector)' "$CC"$'\r' '[ML:7] == Inlining 0x4 <SharedFunctionInfo nm>' \
      'Cannot consider 0x3 {0x4 <FeedbackCell[many closures]>} for inlining (no feedback vector)' 'Inlining small function(s) at call site #3:JSCall' \
      'Budget used: 0/920 -- 1 candidate(s) for inlining:' 'Considering Wasm function [2] nm of module 0x5 for inlining' "${TE/) - took/) OSR - took}")" clean
  for x in "${WL[@]}"; do g=$(wh turbo "${x%%nm*}n"); [[ "$g" == "line 1 $WC" ]] || WI="$WI/$x: $g"; done
  check "names: each of those ${#WL[@]} lines cut inside its name is refused" "${#WL[@]}$WI" 18
  check "names: the tail of a cut line is refused, the first bad line is the one named; text[marking .. and 'b (sfi' are clean" \
    "$(wh turbo "${WL[0]}" "b (sfi = 0x3)>$KH$RH" 'c (sfi = 0x3)> (target TURBOFAN_JS)]')|$(wh turbo 'x>, reason: y]')|$(wh turbo "text${WL[0]}" 'b (sfi' 'x, reason: y]')" \
    "line 2 $WT|line 1 $WT|clean"
  check "names: inside a compile unit a line that ends in > or holds >} is refused; outside one it is driver text" \
    "$(wh turbo "$TC" 'b>')|$(wh turbo "$TC" 'b>}: x')|$(wh turbo 'b>' 'b>}: x' "$TC" "$TE")" "line 2 $WT|line 2 $WT|clean"
  check "names: a 2nd function name in a V8 line is refused (JSFunction / SharedFunctionInfo form); a (b), a {b}, x => y are clean" \
    "$(wh turbo "[marking 0x1 <JSFunction a (sfi = 0x2)> b (sfi = 0x2)>$KH$RH")|$(wh maglev "$TC" "  cannot inline $NS: x $HS: y")|$(
      wh turbo "${WL[0]/nm/a (b)}" "$TC" "Inlining ${NS/nm/a {b\}} into ${HS/m0/x => y}" "Cannot consider ${NS/nm/ul > li} for inlining (no bytecode)" "$TE")" \
    "line 1 $WN|line 2 $WN|clean"
  check "names: a decision about a function outside every compile record is refused; inside one, or as driver text, it is not" \
    "$(wh turbo "[marking 0x1 <JSFunction a (sfi = 0x2)>$KH$RH" "$CC" "[marking 0x1 <JSFunction b (sfi = 0x2)>$KH$RH")|$(
      wh maglev '==  Inlining 0x4 <SharedFunctionInfo m0>')|$(wh turbo 'Cannot consider that' 'Inlining 0x3' "$TC" "$CC" "$TE")" \
    "line 2 $WO|line 1 $WO|clean"
  check "names: an [aborted line and a completion close the record, the next compile line opens one; a <b> after it is driver text" \
    "$(wh turbo "$TC" '[aborted optimizing 0x1 <JSFunction m0 (sfi = 0x2)> (target TURBOFAN_JS) because: x]' "$CC")|$(wh turbo "$TC" "$TE" "$CC")|$(
      wh turbo "$TC" "$TE" '<b>' "$TC" "$CC" "$TE" '<b>')" "line 3 $WO|line 3 $WO|clean"
  # V8 15.6 column lines: kind, the name padded to 30 columns, a space, the reason
  local CL="${ESC}[90m[ML:7] ${ESC}[0m${ESC}[91m${XM} SKIP   ${ESC}[0m${ESC}[96m" SK; SK=$(printf 'SKIP   %-30s x' m0)
  check "names: V8 15.6 column lines: a name x>} is clean; an INLINE / SKIP that fits the column outside a record is refused" \
    "$(wh maglev "$MLC" "$CL$(printf '%-30s' 'x>}')${ESC}[0m big function${ESC}[0m" "$MLE")|$(wh maglev "${SK/SKIP  /INLINE}")|$(
      wh maglev "$SK${WL[0]}")|$(wh turbo "$SK")|$(wh maglev 'INLINE ok')" "clean|line 1 $WO|line 1 $WO|clean|clean"
  check "names: V8 15.6: a line that stops right after a 30-byte name, or a later line without its [ML:n], is refused; whole is clean" \
    "$(wh maglev "$MLC" "$CL$QN" "$MLE")|$(wh maglev "$MLC" "$CL$QN y" "$CM" "$MLE")|$(wh maglev "$MLC" "$DSH" 'Begin compiling method m0 using Maglev' \
      "$CL$QN${ESC}[0m y" "$DSH" 'Finished compiling method m0 using Maglev' "$MLE" "$MLC" "$CM" "$MLE")" "line 2 $WC|line 3 $WT|clean"
  # through the tool: gh = a hot function whose name holds a whole compile record of ghost (nothing else names ghost)
  local MA="${WL[0]/nm/a}" MB="${WL[0]/nm/b}"; local -a M0=("$TC" "Inlining $NS into $HS" "$TE")
  printf '%s\n' "${M0[@]}" '[marking 0x1 <JSFunction a' "${TC/m0/ghost}" "${TE/m0/ghost}" "b (sfi = 0x2)>$KH$RH" >"$fk/gh.trace"
  printf '%s\n' "${M0[@]}" "${WL[0]/nm/ul > li}" >"$fk/gu.trace"
  printf '%s\n' "${M0[@]}" "$MA" "$MB" >"$fk/gc.trace"; printf '%s\n' "${M0[@]}" "$MA" "$CC" "$MB" >"$fk/gd.trace"
  x="^inlining-budget-diff: a function name can stand in for V8's own lines: line"
  check "names (fake node): a ghost compile record inside a name is NO-VERDICT for --fn ghost (exit 2, named); a name ul > li is SAME" \
    "$(refusal "$d" "$x 4 starts as" --tiers turbo --no-bytecode --fn ghost --out "$d/o-nm1" "$fk/gh.trace" "$fk/gh.trace")/$(fkr nmu turbo m0 gu.trace gu.trace)" \
    "2|1/0|VERDICT SAME|  guard ok: m0"
  check "names (fake node): a decision forged between two whole lines is NO-VERDICT (exit 2, named); --concurrent does not check it: DIFF" \
    "$(refusal "$d" "$x 5 is an inlining decision outside" --tiers turbo --no-bytecode --fn m0 --out "$d/o-nm2" "$fk/gc.trace" "$fk/gd.trace")/$(
      refusal "$d" '^VERDICT DIFF$' --tiers turbo --no-bytecode --fn m0 --concurrent --out "$d/o-nm3" "$fk/gc.trace" "$fk/gd.trace")" "2|1/1|1"
  mkdir -p "$d/shim2"   # an awk that exits 2 on WHOLE_AWK only
  printf '%s\n' '#!/bin/sh' 'case "$*" in *"function whole("*) exit 2 ;; esac' "exec \"$(command -v awk)\" \"\$@\"" >"$d/shim2/awk"; chmod +x "$d/shim2/awk"
  check "names (fake node): a failing name scan is refused (exit 2, named die), never read as clean" \
    "$(PATH="$d/shim2:$PATH"; refusal "$d" 'cannot scan .* for function names that hold V8 text' "${A[@]}" --out "$d/o-nm4" "$fk/before.trace" "$fk/same.trace")" "2|1"

  # ibd-token (Q-IBDN-TOKEN (a)): --fn matches a whole name, which ends at V8's own LAST ending. One row per ending
  local nr=0 AS=""   # nz: awk's exit code; the --fn names it is given
  nz() { # tag tier line... -> $d/nz.dec, .bud, .nam, nr
    local g="$1" t="$2"; shift 2; rm -f "$d/nz.dec" "$d/nz.bud" "$d/nz.nam"; printf '%s\n' "$@" >"$d/nz"; nr=0
    awk -v tier="$t" -v tag="$g" -v fns="$AS" -v dec="$d/nz.dec" -v bud="$d/nz.bud" -v nam="$d/nz.nam" \
      "$NORMALIZE_AWK" "$d/nz" || nr=$?
    touch "$d/nz.dec" "$d/nz.bud" "$d/nz.nam"
  }
  # a V8 15.6 column line in V8's own bytes: cf head name reason; the heads: HE eager INLINE, HN INLINE, CL SKIP
  local HE="$A5$IE" HN="$A5$IN" CZ="${ESC}[0m" BF=' big function'
  cf() { printf '%s%-30s%s%s%s' "$1" "$2" "$CZ" "$3" "$CZ"; }
  gd() { awk -v fn="$1" "$GUARD_AWK" pass=col "$d/nz.nam" pass=1 "$d/nz.dec" && echo hit || echo miss; }
  dn() { awk -F '\t' -v fn="$1" -v t="@$2" "$DONE_AWK" "$d/nz.bud" && echo hit || echo miss; }
  sc() { # fn -> the number of lines in the default scope
    awk -v fns="$1" -v only=0 "$SCOPE_AWK" pass=col "$d/nz.nam" pass=1 "$d/nz.dec" pass=2 "$d/nz.dec" \
      | wc -l | tr -d ' '
  }
  bg() { # fn k -> the units of the TurboFan budget rows: k=1 those that involve fn, k=0 all
    awk -v fn="$1" -v want=TF -v tfcum=920 -v mgcum=920 -v scale=1.2 -F '\t' "$BUDGET_AWK" \
      side=before "$d/nz.bud" side=after "$d/nz.bud" \
      | awk -F '\t' -v k="$2" '$1 == "before" && (k == 0 || $3 == 1) { printf "%s;", $2 }'
  }
  nf() { awk -F '\t' '{ printf "%s;", NF }' "$d/nz.dec"; }
  local t NB='a>}b' NX='a>} for inlining x' NT=$'a\tb' AF=' for inlining' TO="${TC/), mode:/) OSR, mode:}"
  local LF='Inlining 0x7 {0x8 <SharedFunctionInfo leaf>} into 0x5 {0x6 <SharedFunctionInfo oth>}'
  local NV='a>} for inlining with 0x1 {0x2 <FeedbackVector[3]'
  nz 1 turbo "$TC" "  - target: ${NS/nm/a>b}, bytecode size: 9" "Inlining ${NS/nm/a>b} into ${HS/m0/a>b}" \
    "Inlining ${NS/nm/$NB} into $HS" "Cannot consider ${NS/nm/$NX}$AF (no bytecode)" \
    "Inlining $HS into ${NS/nm/$NV} (inside try-block)" "$TE"
  check "token: a name ends at the last >} of its line: a>b, a>}b and 'a>} for inlining x' are not a, in any place" \
    "$(gd a)|$(gd 'a>b')|$(gd "$NB")|$(gd "$NX")|$(cut -f1,3 "$d/nz.bud" | grep '^[CIX]' | tr '\t\n' ':;')|$(
      bg a 1)|$(bg 'a>b' 1)" "miss|hit|hit|hit|C:a>b;I:a>b;I:a>}b;X:a>} for inlining x;I:m0;||m0@TF;"
  nz 1 maglev "$MLC" '== Inlining 0x3 <SharedFunctionInfo a>b>' "== Inlining 0x3 <SharedFunctionInfo $NB>" "$MLE"
  check "token: a name in == Inlining ends at the last > of the line: a>b and a>}b are not a" \
    "$(gd a)|$(gd 'a>b')|$(gd "$NB")|$(cut -f3 "$d/nz.bud" | tr '\n' ';')" "miss|hit|hit|m0;a>b;a>}b;m0;"
  nz 1 turbo "${TC/m0/a (sfi}" "$LF" "${TE/m0/a (sfi}"
  check "token: a unit name ends at the last ' (sfi = 0x': unit 'a (sfi' is no decision and no whole compile of a" \
    "$(gd a)|$(dn a TF)|$(gd 'a (sfi')|$(dn 'a (sfi' TF)" "miss|miss|hit|hit"
  nz 1 turbo "${TC/m0/a@b}" "$LF" "${TE/m0/a@b}" "${MLC/m0/a@TF}" "$LF" "${MLE/m0/a@TF}" \
    "${TC/m0/a@ML#2}" "$LF" "${TE/m0/a@ML#2}"
  check "token: a unit tag is cut from the end: a@b@TF, a@TF@ML, a@ML#2@TF are not a; a@TF@ML is no TurboFan unit" \
    "$(gd a)|$(sc a)|$(gd 'a@b')|$(sc 'a@TF')|$(cut -f1 "$d/nz.dec" | tr '\n' ';')|$(bg a 0)|$(bg a 1)" \
    "miss|0|hit|1|a@b@TF;a@TF@ML;a@ML#2@TF;|a@b@TF;a@ML#2@TF;|"
  nz 1 turbo "${TC/m0/$NT}" "$LF" "${TE/m0/$NT}"; x="$(gd a)|$(nf)|$(cut -f1 "$d/nz.dec")"
  nz 1 turbo "$TC" "Inlining ${NS/nm/$NT} into $HS" "$TE"
  check "token: a TAB in a name (unit, TurboFan callee) is written as a space, so it ends no field: not a" \
    "$x|$(gd a)|$(nf)|$(grep '^I' "$d/nz.bud" | tr '\t' ';')" "miss|2;|a b@TF|miss|2;|I;m0@TF;a b;0"
  nz 1 maglev "$MLC" "$(cf "$CL" 'a b' "$BF")" "$MLE" \
    "${MLC/m0/m1}" "$(cf "$CL" a "$BF")" "${MLE/m0/m1}"
  check "token: V8 15.6 name column: 'a b' is not a; its decision line keeps its bytes" \
    "$(sc a)|$(sc 'a b')|$(tr '\n' ';' <"$d/nz.nam")|$(head -1 "$d/nz.dec" | tr '\t' ';')" \
    "1|1|a b;a;|m0@ML;SKIP a b big function"
  g=0   # controls: the name nm is found in every form V8 prints it in; tag 0 = no unit, so only the line can name it
  for t in "Inlining $NS into $HS" "Inlining $HS into $NS" "Inlining $NS into $HS (inside try-block)" \
    "Cannot consider $NS$AF (no bytecode)" "Cannot consider $NS$AF with 0x5 {0x6 <FeedbackVector[12]>} (reason: x)" \
    "Not considering $NS$AF (feedback vector changed)" \
    "Not inlining $NS into $HS because source positions are missing." \
    "Not inlining $NS because constructor is not constructable."; do
    nz 0 turbo "$t"; [[ $(gd nm) != hit ]] || g=$((g + 1))
  done
  x="$g"; g=0
  for t in '== Inlining 0x4 <SharedFunctionInfo nm>' "  greedy inlining $NS: small function, skipping max-depth" \
    "  cannot inline $NS: big function, size (331) >= max-size (100)" "$(cf "$HN" nm ' ')" \
    "$(cf "$CL" nm ' big function, size (331) >= max-size (100)')"; do
    nz 0 maglev "$t"; [[ $(gd nm) != hit ]] || g=$((g + 1))
  done
  x="$x|$g"; g=0
  ky() { [[ "$(gd nm) $(cut -f1 "$d/nz.dec")" != "hit $1" ]] || g=$((g + 1)); }   # nm is found, in the unit key $1
  nz 1 turbo "${TC/m0/nm}" "$LF"; ky nm@TF
  nz 1 turbo "${TC/m0/nm}" "${TC/m0/nm}" "$LF"; ky 'nm@TF#2'
  nz 1 turbo "${TO/m0/nm}" "$LF"; ky nm@TF-OSR
  check "token: a plain name is found in 8 TurboFan lines, 5 Maglev lines and 3 unit keys" "$x|$g" "8|5|3"
  mkdir -p "$d/shim3"   # an awk that breaks the names file: dir = cannot be opened, gone, cut = one line short
  # shellcheck disable=SC2016
  printf '%s\n' '#!/bin/sh' "w='$(command -v awk)'" \
    'case "$*" in *"function norm_turbo("*) ;; *) exec "$w" "$@" ;; esac' \
    'for a; do case "$a" in nam=*) f=${a#nam=} ;; esac; done' '[ "$NAMF" != dir ] || mkdir "$f"; "$w" "$@" || exit' \
    'case $NAMF in gone) rm "$f" ;; cut) sed "\$d" "$f" >"$f.t" && mv "$f.t" "$f" ;; esac' >"$d/shim3/awk"
  chmod +x "$d/shim3/awk"; x=""
  for g in dir gone cut whole; do
    x="$x/$(NAMF="$g" PATH="$d/shim3:$P0" refusal "$d" '^inlining-budget-diff: cannot normalize ' "${A[@]}" \
      --out "$d/o-nf-$g" "$fk/before.trace" "$fk/same.trace")"
  done
  check "token (fake node): a names file that cannot be opened, is gone or a line short: exit 2; a whole one passes" \
    "$x" "/2|1/2|1/2|1/0|0"

  # ibd-blank: blanks and CRs at an end of a name, and a run of blanks inside it, belong to the name
  dc() { cut -f2 "$d/nz.dec" | tr '\r\n' '!;'; }   # the decision lines, a CR as !
  ix() { grep '^[IX]' "$d/nz.bud" | tr '\t\r\n' ',!;'; }
  na() { tr '\r\n' '!;' <"$d/nz.nam"; }
  local GS='greedy inlining 0x {0x <SharedFunctionInfo' SF=': small function, skipping max-depth' TA=$'\ta'
  local BR='big function, size (331) >= max-size (100)' BN='big function, size (S) >= max-size (100)'
  nz 1 maglev "$MLC" '==  Inlining 0x3 <SharedFunctionInfo  a>' "$MLE"
  check "blank: a blank in front of a name in == Inlining is kept: ' a' is not a; the text before it is folded" \
    "$(gd a)|$(gd ' a')|$(dc)|$(ix)" "miss|hit|== Inlining 0x <SharedFunctionInfo  a>;|I,m0@ML, a,0;"
  nz 1 maglev "$MLC" "  cannot  inline ${NS/nm/ a}: big  ${BR#big }" \
    $'  cannot inline 0x3 {0x4 <SharedFunctionInfo  a\r' "$MLE"
  x='cannot inline 0x {0x <SharedFunctionInfo'   # the 2nd line is cut before its name ends: folded whole, once
  check "blank: a blank in front of a name in cannot inline is kept: ' a' is not a; the reason is folded" \
    "$(gd a)|$(gd ' a')|$(dc)|$(ix)" "miss|hit|$x  a>}: $BN;$x a;|X,m0@ML, a,$BR;X,m0@ML,?,;"
  nz 1 maglev "$MLC" "  greedy  inlining ${NS/nm/ a}: small  function, skipping max-depth" "$MLE"
  check "blank: a blank in front of a name in greedy inlining is kept: ' a' is not a" \
    "$(gd a)|$(gd ' a')|$(dc)" "miss|hit|$GS  a>}$SF;"
  nz 1 maglev "$MLC" "  greedy inlining ${NS/nm/$TA}$SF" "$MLE"
  check "blank: a TAB in front of a name in a Maglev line is written as a space and ends no field" \
    "$(gd a)|$(gd ' a')|$(nf)|$(dc)" "miss|hit|2;|$GS  a>}$SF;"
  nz 1 maglev "$MLC" "$(cf "$CL" ' a' ' big  function')" "$MLE"
  check "blank: V8 15.6 name column: a blank in front is kept: ' a' is not a; the reason is folded" \
    "$(sc a)|$(gd ' a')|$(na)|$(dc)|$(ix)" "0|hit| a;|SKIP  a big function;|X,m0@ML, a,big function;"
  nz 1 maglev "$MLC" "$(cf "$HN" $'a\r' ' ')" "$(cf "$CL" b "$BF")" "$MLE"
  check "blank: V8 15.6 name column: a CR at the end of a name is kept" \
    "$(gd a)|$(gd $'a\r')|$(dc)|$(ix)" \
    "miss|hit|INLINE a!;SKIP b big function;|I,m0@ML,a!,0;X,m0@ML,b,big function;"
  nz 1 maglev "$MLC" "$(cf "$HN" "$TA" ' x')" "$(cf "$HN" $'a\t' ' x')" "$MLE"
  check "blank: V8 15.6 name column: a TAB at an end of a name is kept as a space: neither name is a" \
    "$(sc a)|$(na)|$(nf)|$(dc)" "0| a;a ;|2;2;|INLINE  a x;INLINE a  x;"
  nz 1 maglev "$MLC" "  greedy inlining ${NS/nm/a  b}$SF" "$MLE"; x="$(gd 'a  b')|$(gd 'a b')"
  nz 1 maglev "$MLC" "$(cf "$HN" 'a  b' ' x')" "$MLE"
  check "blank: 'a  b' (two blanks) is not 'a b', in a line and in the name column" \
    "$x|$(gd 'a  b')|$(gd 'a b')" "hit|miss|hit|miss"
  nz 1 maglev "$MLC" "$(cf "$CL" b "$BF")" 'Main budget exhausted (940 > 920)' "$MLE"
  x=$(awk -v fn=b -v only=1 "$SCOPE_AWK" pass=col "$d/nz.nam" pass=1 "$d/nz.dec" | wc -l | tr -d ' ')
  check "blank: the name of a column line does not carry over to the next line" "$(na)|$x" "b;;|1"
  local CA CB; local -a WB=("${WL[0]/nm/a }" "${MLC/m0/a  }" "${MLE/m0/a }" "${WL[16]/nm/a }")
  CA=$(cf "$CL" a "$BF"); CB=$(cf "$CL" b "$BF"); AS=a; g=0
  for x in "${WB[@]}"; do
    for t in 0 1; do
      nz "$t" maglev "$x" "$MLC" "$CA" "$MLE"; [[ $nr != 4 ]] || g=$((g + 1))
      nz "$t" maglev "$MLC" "$CA" "$MLE" "$x"; [[ $nr != 4 ]] || g=$((g + 1))
    done
  done
  check "blank: 'a ' whole (marking, compiling, completed, disabled) and a in the name column: exit 4" "$g" 16
  x=""   # controls: one condition of that rule is not met in each (the 5th line has no <JSFunction text)
  for t in a $'a \t' 'a b' ' a '; do nz 1 maglev "${WL[0]/nm/$t}" "$MLC" "$CA" "$MLE"; x="$x$nr"; done
  nz 1 maglev '12345678901a  (sfi = 0x2)' "$MLC" "$CA" "$MLE"; x="$x$nr"
  nz 1 maglev "${WB[0]}" "$MLC" "$CB" "$MLE"; x="$x$nr"
  AS=m0; nz 1 maglev "${WB[0]}" "$MLC" "$CA" "$MLE"; x="$x$nr"; AS=""
  check "blank: no exit 4 for a whole a, a + blank + TAB, 'a b', ' a ', driver text, a column without a, or --fn m0" \
    "$x" 0000000
  printf '%s\n' "$MLC" "$CA" "$MLE" >"$fk/ta.trace"; printf '%s\n' "$MLC" "$CA" "$MLE" "${WB[0]}" >"$fk/tb.trace"
  bl() { # out fn args.. -> refusal() of the pair ta / tb
    local o="$1" f="$2"; shift 2
    refusal "$d" '^inlining-budget-diff: a function name that ends in blanks reads as a --fn name' \
      --tiers maglev --no-bytecode --fn "$f" --out "$d/o-$o" "$@" "$fk/ta.trace" "$fk/tb.trace"
  }
  check "blank (fake node): 'a ' that prints as a: exit 2 for --fn m0,a and a --concurrent; --fn m0 is SAME" \
    "$(bl bl1 m0,a)/$(bl bl2 a --concurrent)/$(fkr bl3 maglev m0 ta.trace tb.trace)" \
    "2|1/2|1/0|VERDICT SAME|  guard ok: m0"

  # ibd-30go, ibd-longname: V8 pads a name only up to 30 bytes, so every byte of a longer one is its own: it is read
  # whole, up to the colour code behind it. A line that is not V8's own, codes included, is exit 3
  local SR=' Small function, skipping max-depth' TB=$'\t' X29="${QN#q}" L31="${QN}r" EA=$'\xc3\xa9' KS E30 PA S29 Y
  local -a NM=() LN=()
  printf -v S29 '%29s' ''; PA="a$S29"; Y="$PA "   # PA = a padded to 30 bytes, Y = the 31-byte name a + 30 blanks
  KS="${ESC}[90m[ML:7] $CZ${ESC}[91m$XM "; printf -v E30 '%15s' ''; E30=${E30// /$EA}   # E30 = 15 x U+00E9: 30 bytes
  for g in a "$X29" "$QN"; do
    printf -v t '%-30s' "$g"; NM+=("$t " "$t  x" "$t${S29}x" "$t ${X29//q/x}")
  done
  : >"$d/cw.nam"; : >"$d/cw.dec"
  for x in "${NM[@]}" "$Y"$'\tx' "$Y"$'\rx'; do
    LN+=("$(cf "$HE" "$x" "$SR")" "$(cf "$HN" "$x" ' ')" "$(cf "$CL" "$x" "$BF")"); x=${x//$TB/ }
    printf '%s\n' "$x" "$x" "$x" >>"$d/cw.nam"
    printf 'm0@ML\t%s\n' "INLINE(eager) $x$SR" "INLINE $x" "SKIP $x$BF" >>"$d/cw.dec"
  done
  nz 1 maglev "$MLC" "${LN[@]}" "$MLE"
  check "colour: 14 look-alikes (31, 32, 33 and 60 bytes) of names of 1, 29 and 30 bytes read whole, never as those" \
    "$nr|$(diff "$d/cw.nam" "$d/nz.nam" | sed -n 1,4p)|$(diff "$d/cw.dec" "$d/nz.dec" | sed -n 1,4p)|$(gd a)|$(
      gd "$X29")|$(gd "$QN")" "0|||miss|miss|miss"
  nz 0 maglev "$MLC" "${LN[@]}" "$MLE"; sed 's/^m0@ML/*/' "$d/cw.dec" >"$d/cw0.dec"
  check "colour: the same 14 with the unit * (--concurrent) read whole" \
    "$nr|$(diff "$d/cw.nam" "$d/nz.nam" | sed -n 1,4p)|$(diff "$d/cw0.dec" "$d/nz.dec" | sed -n 1,4p)" "0||"
  nz 1 maglev "$MLC" "$(cf "$HE" a "$SR")" "$(cf "$HN" "$X29" ' ')" "$(cf "$CL" "$QN" "$BF")" \
    "$(cf "$HE" "$S29 " "$SR")" "$MLE"
  check "colour: a name column of 30 bytes still loses the padding: 1, 29 and 30 bytes; 30 blanks are (anon)" \
    "$nr|$(na)|$(dc)" \
    "0|a;$X29;$QN;(anon);|INLINE(eager) a$SR;INLINE $X29;SKIP $QN$BF;INLINE(eager) (anon)$SR;"
  x=""; g=0
  for t in "$Y$CZ x" "$Y${CZ}x" "$Y${ESC}[96mx" "$Y${ESC}x" "$PA$CZ x" "$PA$CZ$SR"; do
    nz 1 maglev "$MLC" "$(cf "$CL" "$t" "$BF")" "$MLE"; g=$((g + 1)); [[ $nr == 3 ]] || x="$x / name $g: $nr"
  done
  check "colour: an ESC byte in a name: 6 names, each alone in its trace, are exit 3" "$g$x" 6
  LN=("no code at all|SKIP   ${Y}x$BF" "no code in front|[ML:77] INLINE ${Y}x$CZ$SR$CZ"
    "ESC[1m behind the kind|$(cf "${KS}SKIP   ${ESC}[1m${ESC}[96m" "${Y}x" "$BF")"
    "ESC[95m in front of the name|$(cf "${KS}SKIP   $CZ${ESC}[95m" "${Y}x" "$BF")"
    "ESC[1m behind the name|$CL${Y}x${ESC}[1m$BF$CZ" "no blank behind the name|$(cf "$CL" "${Y}x" "${BF# }")"
    "no last code|$CL${Y}x$CZ$BF" "a CR at the end|$(cf "$CL" "${Y}x" "$BF")"$'\r'
    "a line break in the name|$HE$Y"$'\n'"x$CZ$SR$CZ" "a stop after 30 bytes|$CL$QN"
    "a field of 29 bytes|$CL$X29$CZ$BF$CZ" "INLINE and a TAB|$(cf "${HN/INLINE /INLINE$TB}" a ' ')"
    "a kind of 6 columns|$(cf "${KS}SKIP  a$CZ${ESC}[96m" b "$BF")")
  x=""; for g in 1 0; do for t in "${LN[@]}"; do
    nz "$g" maglev "$MLC" "${t#*|}" "$(cf "$CL" b "$BF")" "$MLE"; [[ $nr == 3 ]] || x="$x / ${t%%|*}: $nr"
  done; done
  nz 1 maglev "$MLC" "$(cf "$CL" "${Y}x" "$BF")" "$MLE"
  check "colour: a line that is not V8's frame: 13 lines, each the only bad one in its trace: exit 3; the frame: read" \
    "${#LN[@]}$x|$nr" "13|0"
  x=""; for t in "$TB" $'\r' x; do nz 1 maglev "$MLC" "$(cf "$CL" "$PA$t" "$BF")" "$MLE"; x="$x$nr$(na)"; done
  check "colour: a TAB, a CR or an x as byte 31 of a name is read, the TAB as a space" "$x" "0$PA ;0$PA!;0${PA}x;"
  nz 1 maglev "$MLC" "$(cf "$CL" "$E30" "$BF")" "$(cf "$CL" "${E30}a" "$BF")" "$MLE"
  check "colour: the field is counted in bytes: 15 x U+00E9 (30 bytes) and the same + a are read whole" \
    "$nr|$(na)" "0|$E30;${E30}a;"
  nz 1 maglev "$MLC" "$(cf "$HE" "$L31" "$SR")" "$(cf "$CL" "$L31" "$BF")" "$MLE"; x="$nr|$(ix)"
  for g in "$L31" "$QN"; do
    x="$x|$(awk -v fn="$g" -v want=ML -v tfcum=920 -v mgcum=920 -v scale=1.2 -F '\t' "$BUDGET_AWK" side=before \
      "$d/nz.bud" side=after "$d/nz.bud" | sed -n 1p | cut -f1-5,10 | tr '\t' ,)"
  done
  check "colour: a 31-byte name is whole in the budget events; its unit involves that name, not its first 30 bytes" \
    "$x" "0|I,m0@ML,$L31,1;X,m0@ML,$L31,big function;|before,m0@ML,1,1,1,1|before,m0@ML,0,1,1,1"
  printf '%s\n' "$MLC" "$(cf "$HE" "$L31" "$SR")" "$MLE" >"$fk/lga.trace"
  printf '%s\n' "$MLC" "$(cf "$CL" "$L31" "$BF")" "$MLE" >"$fk/lgb.trace"
  printf '%s\n' "$MLC" "$(cf "$HE" "${QN}s" "$SR")" "$MLE" >"$fk/lgc.trace"
  t="  $L31: NO-VERDICT -- no trace of $L31 in before run 1 (no decision line names it, no completed maglev compile"
  check "colour (fake node): --fn of 31 bytes: SAME; its line changes: DIFF; only its first 30 bytes match: exit 2" \
    "$(fkr lg1 maglev "$L31" lga.trace lga.trace)/$(fkr lg2 maglev "$L31" lga.trace lgb.trace)/$(
      fkr lg3 maglev "$L31" lgc.trace lgc.trace)" \
    "0|VERDICT SAME|  guard ok: $L31/1|VERDICT DIFF|  guard ok: $L31/2|VERDICT NO-VERDICT|$t of it: no evidence)"
  check "names: V8 15.6: a 31-byte name in a line outside a record is refused; in one, or SKIP + 2 spaces: clean" \
    "$(wh maglev "$(cf "$CL" "$L31" "$BF")")|$(wh maglev "$MLC" "$(cf "$CL" "$L31" "$BF")" "$MLE")|$(
      wh maglev "$(cf "${KS}SKIP  a$CZ${ESC}[96m" b "$BF")")" "line 1 $WO|clean|clean"
  # ca = only the look-alike; cb / cc differ in the look-alike's own unit m1, cb / cd in the unit m0 that has a
  local M1C="${MLC/m0/m1}" M1E="${MLE/m0/m1}" LA LB; LA=$(cf "$CL" a "$BF"); LB=$(cf "$CL" "${Y}x" "$BF")
  printf '%s\n' "$MLC" "$LB" "$MLE" >"$fk/ca.trace"
  printf '%s\n' "$MLC" "$LA" "$MLE" "$M1C" "$LB" "$M1E" >"$fk/cb.trace"
  printf '%s\n' "$MLC" "$LA" "$MLE" "$M1C" "$(cf "$HE" "${Y}x" "$SR")" "$M1E" >"$fk/cc.trace"
  printf '%s\n' "$MLC" "$(cf "$HE" a "$SR")" "$MLE" "$M1C" "$LB" "$M1E" >"$fk/cd.trace"
  x="$(fkr cw1 maglev a ca.trace ca.trace)/$(fkr cw2 maglev a cb.trace cc.trace)"
  t='  a: NO-VERDICT -- no trace of a in before run 1 (no decision line names it, no completed maglev compile of it:'
  check "colour (fake node): only a look-alike of a: exit 2; only that changes: SAME; a's unit changes: DIFF" \
    "$x/$(fkr cw3 maglev a cb.trace cd.trace)" \
    "2|VERDICT NO-VERDICT|$t no evidence)/0|VERDICT SAME|  guard ok: a/1|VERDICT DIFF|  guard ok: a"
  AS="$QN"; nz 1 maglev "${WL[0]/nm/$QN }" "$MLC" "$(cf "$CL" "$QN " "$BF")" "$MLE"; x="$nr|$(gd "$QN")"
  nz 1 maglev "${WL[0]/nm/$QN }" "$MLC" "$(cf "$CL" "$QN " "$BF")" "$(cf "$CL" "$QN" "$BF")" "$MLE"; x="$x|$nr"; AS=""
  check "colour: a 30-byte name + a blank, whole in both places, is not that name; exit 4 when both names are there" \
    "$x" "0|miss|4"
  rm -rf "$d"; echo
  if [[ $fails -eq 0 && $oks -gt 0 ]]; then echo "self-test: $oks check(s) ok"; return 0; fi
  echo "self-test: $((fails > 0 ? fails : 1)) check(s) FAILED"; return 1
}

# ---------------------------------------------------------------------------------------------
# options
# ---------------------------------------------------------------------------------------------
FNS="${ME:-m0}"; RUNS=3; TIERS="turbo,maglev"; ONLY=0; CONCURRENT=0; DRIVER=""; REPO=""
NODE_BIN="${NODE:-node}"; V8FLAGS=""; OUT="${OUTDIR:-}"; BYTECODE=1
BEFORE_REF=""; AFTER_REF=""; BEFORE_FILE=""; AFTER_FILE=""; POS=(); GOTOPT=" "; SELFTEST=0
OPTS="--fn --runs --tiers --node --v8-flags --out --self-test --help --only-fn --concurrent --no-bytecode --before-ref --after-ref --before --after --driver --repo"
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
    --only-fn) [[ $EQ -eq 0 ]] || die "$a takes no value"; ONLY=1 ;;
    --concurrent) [[ $EQ -eq 0 ]] || die "$a takes no value"; CONCURRENT=1 ;;
    --no-bytecode) [[ $EQ -eq 0 ]] || die "$a takes no value"; BYTECODE=0 ;;
    --fn|--runs|--tiers|--driver|--repo|--node|--v8-flags|--out|--before-ref|--after-ref|--before|--after)
      [[ "$GOTOPT" != *" $a "* ]] || die "$a given twice (give one comma list)"
      GOTOPT="$GOTOPT $a "
      if [[ $EQ -eq 0 ]] && ! need "$@"; then shift; fi
      [[ -n "$v" ]] || die "$a needs a non-empty value"
      case "$a" in
        --fn) FNS="$v" ;; --runs) RUNS="$v" ;; --tiers) TIERS="$v" ;; --driver) DRIVER="$v" ;;
        --repo) REPO="$v" ;; --node) NODE_BIN="$v" ;; --v8-flags) V8FLAGS="$v" ;; --out) OUT="$v" ;;
        --before-ref) BEFORE_REF="$v" ;; --after-ref) AFTER_REF="$v" ;;
        --before) BEFORE_FILE="$v" ;; --after) AFTER_FILE="$v" ;;
      esac ;;
    --*$'\n'*|--*$'\r'*) nl_refuse "unknown option" "$a" ;;   # G-X6 (ruling Q-B75-NONPATH): never echo the option name
    --*) die "unknown option $a$(hint "$a") (see --help)" ;;
    *) POS+=("$a") ;;
  esac
  shift
done
[[ $SELFTEST == 0 ]] || { [[ -z "${GOTOPT// /}" && ${#POS[@]} -eq 0 && $ONLY$CONCURRENT$BYTECODE == 001 ]] || die "--self-test takes no other argument"; if self_test; then FINAL=1; exit 0; else FINAL=1; exit 1; fi; }

# a value that starts with - must never reach a tool as an option; the ./ form names the same file (--out and the path options, then POS)
for x in BEFORE_FILE AFTER_FILE DRIVER REPO OUT; do [[ ${!x} != -* ]] || printf -v "$x" './%s' "${!x}"; done
for ((i = 0; i < ${#POS[@]}; i++)); do [[ ${POS[$i]} != -* ]] || POS[$i]="./${POS[$i]}"; done

[[ "$FNS$TIERS$V8FLAGS$OUT$NODE_BIN$DRIVER$BEFORE_FILE$AFTER_FILE$REPO${POS[*]-}" != *$'\n'* ]] \
  || die "--fn / --tiers / --v8-flags / --out / --node / --driver / --before / --after / --repo / driver paths: a newline is not allowed"
# G-X6 (ruling Q-B75-NONPATH): the raw non-path values, before any refusal prints them (a CR in each; a newline in --runs)
nl_refuse "--fn" "$FNS"
nl_refuse "--runs" "$RUNS"
nl_refuse "--tiers" "$TIERS"
nl_refuse "--v8-flags" "$V8FLAGS"
nl_refuse "--node" "$NODE_BIN"
IFS=', ' read -r -a TARGETS <<<"$FNS"
[[ ${#TARGETS[@]} -gt 0 ]] || die "--fn is empty"
SEEN="|"
for t in "${TARGETS[@]}"; do
  [[ "$t" =~ ^[A-Za-z_\$][A-Za-z0-9_\$.]*$ ]] || die "--fn must name NAMED functions (e.g. m0, read.set), got '$t'"
  [[ "$SEEN" != *"|$t|"* ]] || die "fn '$t' is given twice"
  SEEN="$SEEN$t|"
done
[[ "$RUNS" =~ ^[0-9]{1,2}$ ]] && RUNS=$((10#$RUNS)) && [[ $RUNS -ge 2 && $RUNS -le 50 ]] \
  || die "--runs must be an integer in [2, 50] (null control), got '$RUNS'"
IFS=', ' read -r -a TIER_LIST <<<"$TIERS"
[[ ${#TIER_LIST[@]} -gt 0 ]] || die "--tiers is empty"
SEEN="|"
for t in "${TIER_LIST[@]}"; do
  [[ $t == turbo || $t == maglev ]] || die "unknown tier '$t' (turbo, maglev)"
  [[ "$SEEN" != *"|$t|"* ]] || die "tier '$t' is given twice"
  SEEN="$SEEN$t|"
done
read -r -a V8_EXTRA <<<"$V8FLAGS" || true
[[ -z "$V8FLAGS" || ${#V8_EXTRA[@]} -gt 0 ]] || die "--v8-flags needs at least one flag, got only blanks"
for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
  [[ "$f" == --[A-Za-z]* ]] || die "--v8-flags takes flags only (each starts with -- and a letter), got '$f'"
  g="${f//_/-}"; g="${g#--}"; g="${g%%=*}"; g="${g#no}"; g="${g#-}"
  case "$g" in
    *stress-concurrent-inlining*)
      die "--v8-flags must not set $f: --stress-concurrent-inlining implies --concurrent-recompilation in V8, which overrides the script's --no-concurrent-recompilation (a background compile makes the inlining trace a race; every spelling of the flag is refused)" ;;
    max*inlined*bytecode*)
      [[ "$f" =~ ^--[^=]+=[0-9]{1,9}$ && "${f:2:2}" != no ]] || die "--v8-flags: $f needs =N (an integer of 1..9 digits)" ;;
    reserve*inline*budget*)
      [[ "$f" =~ ^--[^=]+=[0-9]{1,9}(\.[0-9]{1,9})?$ && "${f:2:2}" != no ]] || die "--v8-flags: $f needs =X (a decimal number, e.g. 1.2)" ;;
  esac
done
NODE_RES=$NODE_BIN
if [[ "$NODE_BIN" != */* ]]; then NODE_RES=$(command -v -- "$NODE_BIN" 2>/dev/null) || die "node binary not found: $NODE_BIN"; fi
[[ "$NODE_RES" == */* ]] || die "node binary is not a file on PATH (a function, alias or builtin?): $NODE_BIN -> $NODE_RES"
[[ -f "$NODE_RES" && -x "$NODE_RES" ]] || die "node binary is not an executable file: $NODE_RES"
NODE_DIR=$(dirname -- "$NODE_RES"); [[ "$NODE_DIR" != - ]] || NODE_DIR=./-
NODE_DIR=$(cd -- "$NODE_DIR" 2>/dev/null && pwd) || die "node binary: cannot resolve the directory of $NODE_RES"
NODE_BIN="${NODE_DIR%/}/$(basename -- "$NODE_RES")"
[[ "$NODE_BIN" -ef "$NODE_RES" ]] || die "node binary is not an executable file: $NODE_RES"
[[ "$NODE_BIN" != *$'\n'* ]] || die "node binary: a newline is not allowed in the resolved path"
[[ "$NODE_BIN" != *=* ]] || die "node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): $NODE_BIN"

# ---------------------------------------------------------------------------------------------
# stage BEFORE / AFTER
# ---------------------------------------------------------------------------------------------
OUT="${OUT:-${TMPDIR:-/tmp}/inl-diff-$(date +%Y%m%d-%H%M%S)-$$}"
[[ -z "$OUT" ]] || nl_refuse "--out" "$OUT"   # the raw --out value, before any refusal prints it (G-X6, ruling Q-B75-FFSCOPE)
[[ "$OUT" != *\\* && ( "$OUT" == /* || "$PWD" != *\\* ) ]] || die "--out: a backslash is not allowed in DIR or, for a relative DIR, in the current directory (awk -v would rewrite the path): $OUT"
for sub in raw dec bud ms stage; do
  [[ ! -L "$OUT/$sub" ]] || die "--out: $OUT/$sub is a symlink (refused: the writes would follow it)"
  if [[ -e "$OUT/$sub" ]]; then
    [[ -d "$OUT/$sub" && -r "$OUT/$sub" && -w "$OUT/$sub" && -x "$OUT/$sub" ]] || die "--out: $OUT/$sub is not a readable, writable directory"
    n=$(ls -A -- "$OUT/$sub") || die "--out: cannot list $OUT/$sub"
    [[ -z "$n" ]] || die "--out: $OUT/$sub is not empty (give a new or empty DIR)"
  fi
done
OUT_UP="$OUT"; while [[ ! -e "$OUT_UP" && ! -L "$OUT_UP" && "$OUT_UP" != . ]]; do OUT_UP=$(dirname -- "$OUT_UP"); done
[[ -d "$OUT_UP" && -w "$OUT_UP" && -x "$OUT_UP" ]] || die "--out: cannot create $OUT ($OUT_UP is not a writable directory)"
OUT_NAMES=""   # the other files written in place in OUT: budget.<tier>.tsv and <all | fn>.<tier>.diff.txt
for x in "${TIER_LIST[@]}"; do OUT_NAMES+=" budget.$x.tsv all.$x.diff.txt"; for t in "${TARGETS[@]}"; do OUT_NAMES+=" $t.$x.diff.txt"; done; done
for x in $OUT_NAMES; do
  [[ ! -L "$OUT/$x" ]] || die "--out: $OUT/$x is a symlink (refused: the write would follow it)"
  [[ ! -e "$OUT/$x" || ( -f "$OUT/$x" && -w "$OUT/$x" ) ]] || die "--out: cannot write $OUT/$x"
  [[ ! -f "$OUT/$x" ]] || { RL=$(find "$OUT/$x" -links +1 2>/dev/null) && [[ -z "$RL" ]]; } || die "--out: $OUT/$x has another hard link (refused: the write would change that file too)"
done
nl_refuse "--before-ref / --after-ref / --driver / --repo" "$BEFORE_REF" "$AFTER_REF" "$DRIVER" "$REPO"   # ref mode prints the refs in the head; the refusals of lib/modes.sh print --driver and --repo (Q-XF-CR)
[[ ! -L "$OUT/report.txt" ]] || die "--out: $OUT/report.txt is a symlink (refused: the write would follow it)"
[[ ! -e "$OUT/report.txt" || ( -f "$OUT/report.txt" && -w "$OUT/report.txt" ) ]] || die "--out: cannot write $OUT/report.txt"
[[ ! -f "$OUT/report.txt" ]] || { RL=$(find "$OUT/report.txt" -links +1 2>/dev/null) && [[ -z "$RL" ]]; } || die "--out: $OUT/report.txt has another hard link (refused: the write would change that file too)"
# G-X6 (ruling Q-B66-X6): every path the report prints, refused before the first spawn or write if it holds a newline or a
# CR (it would forge report lines): the cwd, --node, the drivers and the name --out resolves to (nl_refuse, nl_dir)
nl_refuse "the cwd" "$PWD"
nl_refuse "--node (resolved)" "$NODE_BIN"
nl_refuse "DRIVER (resolved)" ${POS[@]+"${POS[@]}"}
for f in ${POS[@]+"${POS[@]}"}; do nl_dir "DRIVER (resolved)" "$(dirname -- "$f")"; done
nl_dir "--out (resolved)" "$OUT"
[[ -z "$BEFORE_FILE$AFTER_FILE" ]] || nl_refuse "--before / --after / --driver (resolved)" "$BEFORE_FILE" "$AFTER_FILE"   # file mode prints them (Q-B68-IBDCR)
# rep_refuse prints the input value: it runs after the G-X6 newline / CR refusals above, before the first spawn or write (finding fd-rev-1, ruling Q-B74-FCSEAM)
rep_refuse ${POS[@]+"${POS[@]}"} "$DRIVER" "$BEFORE_FILE" "$AFTER_FILE"
# node version + the --v8-flags allowlist: after the read-only preflight, before the first write. The preflight refuses a
# bad --out with 0 spawns; a path only mkdir can see through (ENAMETOOLONG) still takes these 2 spawns (LEDGER #76)
NODE_V=$(env -u NODE_OPTIONS "$NODE_BIN" -p 'process.version + " (V8 " + process.versions.v8 + ")"') || die "cannot run $NODE_BIN -p"
v8fl_check "$NODE_BIN"
# Turbolev on the command line (Q-RL-TURBO 1): exact names only, every =value form too; --no-turbolev* and the other
# *turbolev-* tuning flags (--max-turbolev-inline-depth=N, ...) pass. After v8fl_check, before the first write.
for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
  g="${f//_/-}"
  case "$g" in
    --turbolev|--turbolev=*|--turbolev-future|--turbolev-future=*)
      die "--v8-flags must not set $f: --turbolev changes which tier --trace-maglev-inlining describes; unsupported" ;;
  esac
done
mkdir -p "$OUT"/raw "$OUT"/dec "$OUT"/bud "$OUT"/ms "$OUT"/stage 2>/dev/null || die "--out: cannot create $OUT/raw .. $OUT/stage"
OUT=$(cd "$OUT" && pwd) || die "--out: cannot resolve $OUT"
nl_refuse "--out (resolved)" "$OUT"   # backstop (G-X6): a name the pre-spawn replay could not foresee
REPORT="$OUT/report.txt"; { : >"$REPORT"; } 2>/dev/null || die "--out: cannot write $REPORT"

DEFAULT_DRIVER="// inline-diff default driver: signal read / set / peek, computed, effect, batch hot paths.
import { signal, computed, effect, batch } from './Signal.js';
const a = signal(0), b = signal(1);
const c = computed(() => a() + b());
const d = computed(() => c() * 2);
const sink = new Int32Array(1);
effect(() => { sink[0] = (sink[0] + d()) | 0; });
function step(i) {
    a.set(i);
    b.set(i ^ 1);
    batch(() => { a.set(i + 1); b.set(i); });
    return (a.peek() + c.peek() + d()) | 0;
}
let acc = 0;
for (let i = 0; i < 300000; i++) acc = (acc + step(i)) | 0;
if (acc === 7 && sink[0] === 7) console.log('');
"

write_driver() { # dir
  if [[ -n "$DRIVER" ]]; then
    [[ -f "$DRIVER" ]] || die "--driver not found: $DRIVER"
    # a comment or a plain mention of the name must not pass: comments are stripped, then import / from / require must lead the
    # quoted name on its line (lib/stage.sh's check, STAGE_IMP=./Signal.js)
    STAGE_IMP=./Signal.js awk '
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
      END { exit !found }' <"$DRIVER" || die "--driver must import './Signal.js'"
    cp "$DRIVER" "$1/driver.mjs"
  else
    printf '%s' "$DEFAULT_DRIVER" >"$1/driver.mjs"
  fi
}

DESC_B=""; DESC_A=""; STAGED=1
if [[ -n "$BEFORE_REF$AFTER_REF$BEFORE_FILE$AFTER_FILE" ]]; then
  [[ -z "${GIT_DIR+x}${GIT_WORK_TREE+x}${GIT_INDEX_FILE+x}${GIT_OBJECT_DIRECTORY+x}${GIT_COMMON_DIR+x}${GIT_CEILING_DIRECTORIES+x}" ]] || die "GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, GIT_OBJECT_DIRECTORY, GIT_COMMON_DIR or GIT_CEILING_DIRECTORIES is set: unset it (ref / file mode finds each repo from its path)"
fi
if [[ -n "$BEFORE_REF$AFTER_REF" ]]; then
  [[ -n "$BEFORE_REF" && -n "$AFTER_REF" ]] || die "--before-ref and --after-ref go together"
  [[ ${#POS[@]} -eq 0 && -z "$BEFORE_FILE$AFTER_FILE" ]] || die "ref mode takes no driver paths / --before / --after"
  REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || true)}"
  [[ -n "$REPO" ]] || die "ref mode: not inside a git repo (use --repo)"
  for side in before after; do
    if [[ $side == before ]]; then ref="$BEFORE_REF"; else ref="$AFTER_REF"; fi
    sha=$(git -C "$REPO" rev-parse --verify --quiet "$ref^{commit}") || die "unknown git ref '$ref' in $REPO (git fetch origin $ref?)"   # the FULL sha: a tag / branch named like an abbreviation wins over it in git show (IBD-opus-b-1)
    dir="$OUT/stage/$side"; mkdir -p "$dir"
    git -C "$REPO" show "$sha:Signal.js" >"$dir/Signal.js" 2>/dev/null || die "$ref has no Signal.js"
    if git -C "$REPO" cat-file -e "$sha:Watch.js" 2>/dev/null; then git -C "$REPO" show "$sha:Watch.js" >"$dir/Watch.js"; fi
    write_driver "$dir"
    d="$ref @ ${sha:0:12}  Signal.js sha256/8 $(sha8 "$dir/Signal.js")"
    if [[ $side == before ]]; then DESC_B="$d"; else DESC_A="$d"; fi
  done
  DRV_B="$OUT/stage/before/driver.mjs"; DRV_A="$OUT/stage/after/driver.mjs"
elif [[ -n "$BEFORE_FILE$AFTER_FILE" ]]; then
  [[ -n "$BEFORE_FILE" && -n "$AFTER_FILE" ]] || die "--before and --after go together"
  [[ ${#POS[@]} -eq 0 ]] || die "file mode takes no driver paths"
  command -v git >/dev/null 2>&1 || die "file mode needs git to check that --before is a frozen copy (or use --before-ref)"
  [[ -f "$BEFORE_FILE" ]] || die "--before not found: $BEFORE_FILE"
  [[ -f "$AFTER_FILE" ]] || die "--after not found: $AFTER_FILE"
  refuse_live "$BEFORE_FILE" "--before"
  if [[ -f "$(dirname "$BEFORE_FILE")/Watch.js" ]]; then refuse_live "$(dirname "$BEFORE_FILE")/Watch.js" "the Watch.js beside --before"; fi
  [[ ! "$BEFORE_FILE" -ef "$AFTER_FILE" ]] || die "--before and --after are the same file (hard link / symlink): --before must be a FROZEN copy"
  for side in before after; do
    if [[ $side == before ]]; then f="$BEFORE_FILE"; else f="$AFTER_FILE"; fi
    [[ -f "$f" ]] || die "--$side not found: $f"
    dir="$OUT/stage/$side"; mkdir -p "$dir"
    cp -- "$f" "$dir/Signal.js"     # the copy IS the freeze: edits to $f during the run cannot leak in
    w="$(dirname -- "$f")/Watch.js"
    if [[ -f "$w" ]]; then cp -- "$w" "$dir/Watch.js"
    elif grep -qE "['\"]\./Watch\.js['\"]" "$dir/Signal.js"; then die "no Watch.js beside $f (Signal.js re-exports it)"; fi
    write_driver "$dir"
    d="$f  sha256/8 $(sha8 "$dir/Signal.js")"
    if [[ $side == before ]]; then DESC_B="$d"; else DESC_A="$d"; fi
  done
  DRV_B="$OUT/stage/before/driver.mjs"; DRV_A="$OUT/stage/after/driver.mjs"
else
  STAGED=0
  [[ ${#POS[@]} -eq 2 ]] || { usage >&2; die "need DRIVER_BEFORE DRIVER_AFTER, --before-ref/--after-ref, or --before/--after"; }
  for f in "${POS[@]}"; do [[ -f "$f" ]] || die "driver not found: $f"; done
  DRV_B=$(cd "$(dirname "${POS[0]}")" && pwd)/$(basename "${POS[0]}")
  DRV_A=$(cd "$(dirname "${POS[1]}")" && pwd)/$(basename "${POS[1]}")
  [[ "$DRV_B" -ef "${POS[0]}" ]] || die "DRIVER_BEFORE: cannot resolve the directory of ${POS[0]} (a symlink before '..'?)"
  [[ "$DRV_A" -ef "${POS[1]}" ]] || die "DRIVER_AFTER: cannot resolve the directory of ${POS[1]} (a symlink before '..'?)"
  DESC_B="$DRV_B  sha256/8 $(sha8 "$DRV_B")"; DESC_A="$DRV_A  sha256/8 $(sha8 "$DRV_A")"
fi
nl_refuse "DRIVER (resolved)" "$DRV_B" "$DRV_A"   # backstop (G-X6)

# ---------------------------------------------------------------------------------------------
# limits (from this node binary, then --v8-flags overrides)
# ---------------------------------------------------------------------------------------------
LIMITS=$(env -u NODE_OPTIONS -u NODE_COMPILE_CACHE "$NODE_BIN" --v8-options 2>/dev/null | awk "$LIMITS_AWK") || die "cannot run $NODE_BIN --v8-options"
for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
  case "$f" in --max*inlined*bytecode*=*|--reserve*inline*budget*=*)
    f="${f#--}"; f="${f//_/-}"; LIMITS=$(printf '%s\n%s\n' "$LIMITS" "$f") ;;
  esac
done
# lim VAR KEY DEFAULT: VAR = this binary's value (or the last --v8-flags override). A limit the binary does not
# report falls back to the node 26 default and is listed in ASSUMED, which the report prints as a NOTE.
ASSUMED=""
lim() {
  local v
  v=$(printf '%s\n' "$LIMITS" | awk -F= -v k="$2" '$1 == k { v = $2 } END { print v }')
  if [[ -z "$v" ]]; then v="$3"; ASSUMED="$ASSUMED $2=$3"; fi
  printf -v "$1" '%s' "$v"   # bash >= 3.1, so macOS /bin/bash 3.2 too
}
lim TF_SMALL max-inlined-bytecode-size-small 30; lim TF_SMALL_HN max-inlined-bytecode-size-small-with-heapnum-in-out 75
lim TF_ONE max-inlined-bytecode-size 460; lim TF_CUM max-inlined-bytecode-size-cumulative 920
lim SCALE reserve-inline-budget-scale-factor 1.2
lim MG_SMALL max-maglev-inlined-bytecode-size-small 27; lim MG_ONE max-maglev-inlined-bytecode-size 100
lim MG_EAGER max-maglev-eager-inlined-bytecode-size 30
lim MG_CUM max-maglev-inlined-bytecode-size-cumulative 920
# Turbolev on by default (Q-RL-TURBO 2): every tier NO-VERDICT before any driver spawn; a row other than on / off fails closed
if [[ $'\n'"$LIMITS"$'\n' == *$'\n'turbolev=* ]]; then
  [[ $'\n'"$LIMITS"$'\n' != *$'\n'turbolev=on$'\n'* ]] || die "Turbolev is on by default in this V8 (--v8-options): --trace-maglev-inlining may describe TurboFan-tier units; every tier is NO-VERDICT"
  [[ $'\n'"$LIMITS"$'\n' == *$'\n'turbolev=off$'\n'* ]] || die "cannot read the --turbolev default in --v8-options: every tier is NO-VERDICT"
fi

# ---------------------------------------------------------------------------------------------
# run
# ---------------------------------------------------------------------------------------------
TAG=1; [[ $CONCURRENT == 1 ]] && TAG=0   # concurrent compiles interleave: unit attribution is off
run_trace() { # tier side k driver
  local flag glue whole b nd nn rc=0 raw="$OUT/raw/$1.$2.$3.txt"
  local dec="$OUT/dec/$1.$2.$3.tsv" nam="$OUT/stage/$1.$2.$3.names"
  if [[ $1 == turbo ]]; then flag=--trace-turbo-inlining; else flag=--trace-maglev-inlining; fi
  local -a cmd=("$NODE_BIN" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} --trace-opt "$flag")
  [[ $CONCURRENT == 1 ]] || cmd+=(--no-concurrent-recompilation)
  b=$(basename "$4"); [[ $b != -* ]] || b="./$b"
  cmd+=("$b")
  # a background job the main shell waits for (drv_wait, lib/prologue.sh): a SIGINT / SIGTERM / SIGHUP kills it at once
  # (exec: $! is node itself); `<&0` keeps the caller's stdin (a job without job control would get /dev/null)
  (cd "$(dirname "$4")" && exec env -u NODE_OPTIONS "${cmd[@]}") >"$raw" 2>&1 <&0 &
  drv_wait
  if [[ $DRV_RC != 0 ]]; then
    tail -n 20 "$raw" >&2
    die "driver exited non-zero: ${cmd[*]} (in $(dirname "$4"); trace in $raw)"
  fi
  if [[ $TAG == 1 ]]; then
    glue=$(tr '\000' '?' <"$raw" | awk "$GLUE_AWK") || die "cannot scan $raw for driver output glued to a V8 compile line"
    [[ "$glue" != concurrent ]] || die "background compile (--no-concurrent-recompilation overridden by a V8 flag implication): a [compiling method .. ConcurrencyMode::kConcurrent] line in $raw (a compile off the main thread makes the inlining trace a race)"
    [[ "$glue" == clean ]] || die "driver output glued to a V8 compile line ($raw): end driver writes with a newline"
    whole=$(tr '\000' '?' <"$raw" | awk -v tier="$1" "$WHOLE_AWK") || die "cannot scan $raw for function names that hold V8 text"
    [[ "$whole" == clean ]] || die "a function name can stand in for V8's own lines: $whole ($raw): a line break or V8's own" \
      "text in a name, or two threads that print at once; rename that function"
  fi
  tr '\000' '?' <"$raw" |
    awk -v tier="$1" -v tag="$TAG" -v fns="${TARGETS[*]}" -v dec="$dec" -v bud="$OUT/bud/$1.$2.$3.tsv" -v nam="$nam" \
      "$NORMALIZE_AWK" || rc=$?
  [[ $rc != 4 ]] || die "a function name that ends in blanks reads as a --fn name ($raw): V8 pads its name column" \
    "with blanks; rename that function"
  [[ $rc == 0 ]] ||
    die "cannot normalize $raw: a Maglev line that starts INLINE / SKIP is not V8's own line (driver output that" \
      "starts so, a driver that sets --no-log-colour, an ESC byte or a line break in a function name, two threads" \
      "that print at once), or a failed read"
  touch "$dec" "$OUT/bud/$1.$2.$3.tsv" "$nam"
  # the guard and the scope read a V8 15.6 callee by LINE NUMBER from the names file: one line per dec line, or die
  if ! nd=$(wc -l <"$dec") || ! nn=$(wc -l <"$nam") || [[ $nd -ne $nn ]]; then
    die "cannot normalize $raw: $nam does not hold one line per line of $dec (a failed write)"
  fi
}

# judge TIER KEY FN: multiset per run (FN empty = all lines), null control, then before vs after
judge() {
  local tier=$1 key=$2 fn=$3 v="" why="" shown="" side k nb na n label dec nam
  for k in $(seq 1 "$RUNS"); do
    for side in before after; do
      dec="$OUT/dec/$tier.$side.$k.tsv" nam="$OUT/stage/$tier.$side.$k.names"
      if [[ -n $fn ]]; then awk -v fn="$fn" -v only=1 "$SCOPE_AWK" pass=col "$nam" pass=1 "$dec"
      else awk -v fns="${TARGETS[*]}" -v only=0 "$SCOPE_AWK" pass=col "$nam" pass=1 "$dec" pass=2 "$dec"
      fi | multiset >"$OUT/ms/$key.$tier.$side.$k.txt"
    done
  done
  nb=$(awk '{s += $1} END {print s + 0}' "$OUT/ms/$key.$tier.before.1.txt")
  na=$(awk '{s += $1} END {print s + 0}' "$OUT/ms/$key.$tier.after.1.txt")
  for side in before after; do
    for k in $(seq 2 "$RUNS"); do
      if [[ -z "$v" ]] && ! cmp -s "$OUT/ms/$key.$tier.$side.1.txt" "$OUT/ms/$key.$tier.$side.$k.txt"; then
        v=NO-VERDICT; why="null control: $side run 1 vs $side run $k differ (tier-up noise on this host)"
        shown=$(awk "$MSDIFF_AWK" "$OUT/ms/$key.$tier.$side.1.txt" "$OUT/ms/$key.$tier.$side.$k.txt" | sort -k3)
      fi
    done
  done
  if [[ -z "$v" ]]; then
    shown=$(awk "$MSDIFF_AWK" "$OUT/ms/$key.$tier.before.1.txt" "$OUT/ms/$key.$tier.after.1.txt" | sort -k3)
    if [[ -z "$shown" ]]; then v=SAME; why="identical multiset"
    else v=DIFF; why="$(printf '%s\n' "$shown" | wc -l | tr -d ' ') line(s) differ"; fi
    # --concurrent merges every compile into one unit "*", so the default scope cannot leave node's own units out: a DIFF
    # with no differing line that names a fn is NO-VERDICT (this check can only turn DIFF into NO-VERDICT)
    if [[ $v == DIFF && -z $fn && $CONCURRENT == 1 ]] \
      && cmp -s <(awk -v fns="${TARGETS[*]}" -v only=2 "$SCOPE_AWK" pass=col "$OUT/stage/$tier.before.1.names" \
        pass=2 "$OUT/dec/$tier.before.1.tsv" | multiset) \
        <(awk -v fns="${TARGETS[*]}" -v only=2 "$SCOPE_AWK" pass=col "$OUT/stage/$tier.after.1.names" \
          pass=2 "$OUT/dec/$tier.after.1.tsv" | multiset); then
      v=NO-VERDICT; why="--concurrent attributes no compile, and no line that differs names a fn (node's own functions compile or not with the driver's path length)"
    fi
  fi
  if [[ -n $fn ]]; then label="$fn (--only-fn)"; else label="all decision lines"; fi
  say "  $label: $v -- $why  (lines before/after run 1: $nb/$na)"
  : >"$OUT/$key.$tier.diff.txt"
  if [[ -n "$shown" ]]; then
    printf '%s\n' "$shown" >"$OUT/$key.$tier.diff.txt"
    printf '%s\n' "$shown" | awk 'NR <= 60' | tee -a "$REPORT"
    n=$(printf '%s\n' "$shown" | wc -l | tr -d ' ')
    if [[ $n -gt 60 ]]; then say "  ... $((n - 60)) more in $OUT/$key.$tier.diff.txt"; fi
  fi
  VERDICT=$(worst "$VERDICT" "$v")
}

say "inlining-budget-diff  node $NODE_V  $NODE_BIN  (same binary both sides, NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)"
say "before  $DESC_B"
say "after   $DESC_A"
if [[ $STAGED == 1 ]] && cmp -s "$DRV_B" "$DRV_A" && cmp -s "$(dirname "$DRV_B")/Signal.js" "$(dirname "$DRV_A")/Signal.js"; then
  say "NOTE    before and after are byte-identical: this run is a null control (expect SAME)"
fi
say "fn ${TARGETS[*]}  runs $RUNS  tiers ${TIER_LIST[*]}  scope $([[ $ONLY == 1 ]] && echo "--only-fn (lines naming fn / compiled in fn)" || echo "all decision lines of the compile units that involve fn (guarded on fn)")"
say "v8 flags ${V8FLAGS:+$V8FLAGS }--trace-opt <trace flag>$([[ $CONCURRENT == 1 ]] || echo ' --no-concurrent-recompilation')"
say "limits  TurboFan small<=$TF_SMALL (<=$TF_SMALL_HN if a HeapNumber may cross) single<=$TF_ONE cumulative $TF_CUM (reserve x$SCALE) | Maglev eager (greedy small)<$MG_EAGER small<=$MG_SMALL single<$MG_ONE cumulative $MG_CUM"
if [[ -n "$ASSUMED" ]]; then
  say "NOTE    limits not reported by this node binary, ASSUMED (node 26 defaults; REPORTED lines may be wrong):$ASSUMED"
fi
say "out     $OUT"
say ""

# Maglev probe (Q-FV1-HOW (a)): maglev tiers only, once, after every refusal and before the first driver run. It always
# runs unit-tagged and never concurrent (Q-FV1-PROBECONC (a): a cold local override, run_trace keeps its bytes); a probe
# run that fails dies in run_trace. The class (ok / notier / blind:N) is printed inside the tier loop, at maglev
probe_run() { local TAG=1 CONCURRENT=0; run_trace maglev probe 1 "$OUT/stage/probe/ibd-probe.mjs"; }
PROBE_CLASS=""
if [[ " ${TIER_LIST[*]} " == *" maglev "* ]]; then
  { mkdir -p "$OUT/stage/probe" && printf '%s\n' "$PROBE_JS" >"$OUT/stage/probe/ibd-probe.mjs"; } 2>/dev/null \
    || die "cannot stage the Maglev probe in $OUT/stage/probe"
  probe_run
  PROBE_CLASS=$(awk -F '\t' "$PROBE_AWK" pass=1 "$OUT/bud/maglev.probe.1.tsv" pass=2 "$OUT/dec/maglev.probe.1.tsv") \
    || die "cannot classify the Maglev probe trace $OUT/raw/maglev.probe.1.txt"
  [[ $PROBE_CLASS == ok || $PROBE_CLASS == notier || $PROBE_CLASS =~ ^blind:[0-9]+$ ]] \
    || die "cannot classify the Maglev probe trace $OUT/raw/maglev.probe.1.txt (got '$PROBE_CLASS')"
fi

VERDICT=SAME
for tier in "${TIER_LIST[@]}"; do
  # a maglev tier whose probe is not ok runs no driver (the probe text prints here, so a tier that dies first leaves one
  # VERDICT line)
  if [[ $tier == maglev && $PROBE_CLASS != ok ]]; then
    if [[ $PROBE_CLASS == notier ]]; then
      x="the Maglev probe did not tier up, so the trace has no inlining decisions at all"
      say "=== maglev: NO-VERDICT -- $x (node <= 22 does not run Maglev by default: use --tiers turbo)"
    else
      x="this V8's Maglev trace does not print non-small eager inlines (probe: ${PROBE_CLASS#blind:} of 2 lines)"
      say "=== maglev: NO-VERDICT -- $x; use --tiers turbo"
    fi
    VERDICT=NO-VERDICT; say ""; continue
  fi
  for k in $(seq 1 "$RUNS"); do   # interleaved, so slow drift on the host hits both sides alike
    run_trace "$tier" before "$k" "$DRV_B"
    run_trace "$tier" after "$k" "$DRV_A"
  done

  if [[ ! -s "$OUT/dec/$tier.before.1.tsv" && ! -s "$OUT/dec/$tier.after.1.tsv" ]]; then
    hint=""; [[ $tier == maglev ]] && hint=" (node <= 22 does not run Maglev by default: use --tiers turbo)"
    say "=== $tier: NO-VERDICT -- the trace has no inlining decisions at all$hint"
    VERDICT=NO-VERDICT; say ""; continue
  fi
  # Turbolev (Q-RL-TURBO 3): a TurboFan-tier unit in a maglev trace means --trace-maglev-inlining described a TF compile
  if [[ $tier == maglev && $TAG == 1 ]]; then
    ntf=$(awk -F '\t' '$1 ~ /@TF(-OSR)?(#[0-9]+)?$/ { n++ } END { print n + 0 }' "$OUT"/dec/maglev.*.tsv) \
      || die "cannot scan $OUT/dec for TurboFan-tier units in the maglev trace"
    if [[ $ntf != 0 ]]; then
      say "=== maglev: NO-VERDICT -- $ntf decision line(s) in TurboFan-tier (@TF) units (Turbolev?)"
      VERDICT=NO-VERDICT; say ""; continue
    fi
  fi

  say "=== $tier"
  if [[ $tier == maglev ]]; then
    say "  maglev probe ok: this V8's Maglev trace printed 2 of 2 inlines of the probe's non-small callee"
  fi
  # guard: every run must carry evidence about each fn
  guarded=""
  for fn in "${TARGETS[@]}"; do
    g=ok
    for k in $(seq 1 "$RUNS"); do
      for side in before after; do
        if [[ $g == ok ]] \
          && ! awk -v fn="$fn" "$GUARD_AWK" pass=col "$OUT/stage/$tier.$side.$k.names" \
            pass=1 "$OUT/dec/$tier.$side.$k.tsv" \
          && ! awk -F '\t' -v fn="$fn" -v t="@$([[ $tier == turbo ]] && echo TF || echo ML)" "$DONE_AWK" "$OUT/bud/$tier.$side.$k.tsv"; then
          g="$side run $k"
        fi
      done
    done
    if [[ $g == ok ]]; then guarded="$guarded $fn"
    else say "  $fn: NO-VERDICT -- no trace of $fn in $g (no decision line names it, no completed $tier compile of it: no evidence)"; VERDICT=NO-VERDICT; fi
  done
  if [[ $ONLY == 1 ]]; then
    for fn in $guarded; do judge "$tier" "$fn" "$fn"; done
  elif [[ -n "$guarded" ]]; then
    say "  guard ok:${guarded}"
    judge "$tier" all ""
  fi

  # ---- budget report (REPORTED, run 1) ----------------------------------------------------
  say "  --- budget, run 1 (REPORTED, not gated)"
  : >"$OUT/budget.$tier.tsv"
  for fn in "${TARGETS[@]}"; do
    awk -F '\t' -v fn="$fn" -v want="$([[ $tier == turbo ]] && echo TF || echo ML)" -v tfcum="$TF_CUM" -v mgcum="$MG_CUM" \
      -v scale="$SCALE" "$BUDGET_AWK" side=before "$OUT/bud/$tier.before.1.tsv" side=after "$OUT/bud/$tier.after.1.tsv" \
      | awk -v fn="$fn" '{ print fn "\t" $0 }' >>"$OUT/budget.$tier.tsv"
  done
  for fn in "${TARGETS[@]}"; do
    rows=$(awk -F '\t' -v fn="$fn" '$1 == fn && $4 == 1' "$OUT/budget.$tier.tsv")
    if [[ -z "$rows" ]]; then say "  $fn: no compile unit involves $fn"; continue; fi
    say "  $fn: units that compile $fn or decide about it   (inl N [small], used = bytes charged, rej = rejected)"
    printf '%s\n' "$rows" | awk -F '\t' -v tier="$tier" '
      { u = $3; if (!(u in seen)) { seen[u] = 1; ord[++n] = u }
        if (tier == "turbo") s = sprintf("inl %d [%d]  used %s/%s (last printed %s)  rej %d  model %s", $5, $6, $7, $10, $8, $11, $14)
        else s = sprintf("inl %d [%d]  regular %s/%s  small %s  rej %d  exhausted %d", $5, $6, $7, $10, $9, $11, $12)
        txt[$2, u] = s; dr[$2, u] = $13 }
      END { for (i = 1; i <= n; i++) { u = ord[i]
              b = ((("before", u) in txt) ? txt["before", u] : "(not compiled as a unit)")
              a = ((("after", u) in txt) ? txt["after", u] : "(not compiled as a unit)")
              printf "    %-24s before: %s\n    %-24s after:  %s\n", u, b, "", a
              if (!(("before", u) in dr)) dr["before", u] = "-"
              if (!(("after", u) in dr)) dr["after", u] = "-"
              if (tier == "turbo" && (dr["before", u] != "-" || dr["after", u] != "-"))
                printf "    %-24s dropped (size[+existing],why): before %s | after %s\n", "", dr["before", u], dr["after", u] } }' \
      | tee -a "$REPORT"
  done
  if grep -q 'MISMATCH' "$OUT/budget.$tier.tsv"; then
    say "  NOTE budget model MISMATCH (see budget.$tier.tsv): V8 printed more than the summed inline sizes (REPORTED; verdict unaffected)"
  fi
  if [[ $tier == maglev ]] && ! grep -q '^B' "$OUT/bud/maglev.before.1.tsv" "$OUT/bud/maglev.after.1.tsv" 2>/dev/null; then
    say "  (no Maglev budget counter in run 1 (V8 14.6 prints them only for non-eager inlining): regular/small show '-'; sizes and limits below still apply)"
  fi
  say ""
done

# ---------------------------------------------------------------------------------------------
# bytecode lengths of each fn vs the limits (REPORTED)
# ---------------------------------------------------------------------------------------------
# each bytecode probe's temp file (IBD_TMP) goes on every exit path (die, set -e, a signal): this trap saves $?, turns set -e
# off FIRST (so neither a failing rm nor restoring a non-zero $? can cut the trap short), removes the file, then runs the
# script's own EXIT trap (lib/prologue.sh) with $? restored
IBD_TMP=""; PROBE_OUT=""
eval "set -- $(trap -p EXIT)"; old=${3:-}
# shellcheck disable=SC2064
trap "ibd_rc=\$?; set +e; [[ -z \$IBD_TMP ]] || rm -f -- \"\$IBD_TMP\"; (exit \$ibd_rc); $old" EXIT
if [[ $BYTECODE == 1 ]]; then
  say "=== bytecode length (REPORTED: --print-bytecode, exact name; several values = several functions with that name)"
  probe() { # driver fn -> PROBE_OUT "<status> <lengths>"; status = node's exit, or <step>:<rc> (bc_rc; mktemp:<rc> when no file was made)
    local b; b=$(basename "$1"); [[ $b != -* ]] || b="./$b"
    local line st nrc=0 ar=0 re='^@ ([0-9]+) ([0-9]+) ([0-9]+)$'
    # stdout is a regular file, never a pipe (Q-B57-PIPE): once JS touches process.stdout, libuv makes a pipe non-blocking and
    # V8's C++ writes to a full pipe are dropped (EAGAIN), so a length vanishes while the run still ends cleanly. probe runs
    # in the main shell under set -e (a die here exits the tool): every step that may fail carries its own guard. The driver
    # is a background job the main shell waits for (drv_wait, lib/prologue.sh): a SIGINT / SIGTERM / SIGHUP kills it at
    # once (exec: $! is node itself) and the EXIT trap removes IBD_TMP; `<&0` keeps the caller's stdin. The redirect sits
    # on the OUTER subshell, ahead of the cd, so a relative TMPDIR still names the same file
    IBD_TMP=$(mktemp "${TMPDIR:-/tmp}/inlining-budget-diff.XXXXXX") || { PROBE_OUT="mktemp:$? "; IBD_TMP=""; return 0; }
    (cd "$(dirname "$1")" && exec env -u NODE_OPTIONS "$NODE_BIN" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} --print-bytecode \
      --print-bytecode-filter="$2" "$b") >"$IBD_TMP" 2>&1 <&0 &
    drv_wait; nrc=$DRV_RC
    # the parse runs no driver; || true: set -e never cuts it short (its exits ride on the "@" line)
    line=$(tr '\000' '?' <"$IBD_TMP" | awk -v fn="$2" "$BYTECODE_AWK"; printf '@ %s %s\n' "$nrc" "${PIPESTATUS[*]}") || true
    # the file has been read: 64 KiB more fails if TMPDIR is still full now (Q-B60-TMPFULL). The brace silences a
    # redirect-open failure too; an inline 2>/dev/null comes after the >> and would not
    { printf '%65536s' '' >>"$IBD_TMP"; } 2>/dev/null || ar=$?
    rm -f -- "$IBD_TMP" || true; IBD_TMP=""
    # the exits ride on a last "@ node tr awk" line, so a tr / awk failure is never reported as node's
    st=${line##*$'\n'}
    if [[ "$line" == *$'\n'* ]]; then line=${line%$'\n'*}; else line=""; fi
    [[ "$st" =~ $re ]] || die "bytecode probe of $2: cannot read the exit status of the run of $1 (got '$st')"
    bc_rc "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}" "$ar"
    # the value the old $(probe ..) gave: "<status> <lengths>" minus trailing newlines (a "mktemp:N " keeps its space)
    PROBE_OUT="$BC_RC $line"
    while [[ "$PROBE_OUT" == *$'\n' ]]; do PROBE_OUT=${PROBE_OUT%$'\n'}; done
    return 0
  }
  cross() { # name op limit before after
    local b=$4 a=$5 ib ia
    if [[ $2 == "<=" ]]; then ib=$((b <= 10#$3)); ia=$((a <= 10#$3)); else ib=$((b < 10#$3)); ia=$((a < 10#$3)); fi
    if [[ $ib != "$ia" ]]; then printf '      CROSSES %s (%s%s): %s -> %s\n' "$1" "$2" "$3" \
      "$([[ $ib == 1 ]] && echo inside || echo outside)" "$([[ $ia == 1 ]] && echo inside || echo outside)"; fi
  }
  bc_side() { # fn "<status> <lengths>" -> BC_SIDE: the lengths, or "(<step> exited N)" for a failed mktemp / append (that
    # side is not measured; REPORTED, the verdict is unmoved). A node / tr / awk failure is a named die, here in the main shell
    local s=${2%% *}
    BC_SIDE=${2#* }
    case $s in
      0) ;;
      mktemp:*|append:*) BC_SIDE="(${s%%:*} exited ${s#*:})" ;;
      *:*) die "bytecode probe of $1: ${s%%:*} exited ${s#*:}" ;;
      *) die "bytecode probe of $1: node exited $s" ;;
    esac
  }
  for fn in "${TARGETS[@]}"; do
    probe "$DRV_B" "$fn"; bc_side "$fn" "$PROBE_OUT"; b=$BC_SIDE
    probe "$DRV_A" "$fn"; bc_side "$fn" "$PROBE_OUT"; a=$BC_SIDE
    if [[ "$b" =~ ^[0-9]+$ && "$a" =~ ^[0-9]+$ ]]; then
      say "  $fn: $b -> $a bytes ($( [[ $a -ge $b ]] && echo + )$((a - b)))"
      {
        cross "TurboFan small" "<=" "$TF_SMALL" "$b" "$a"
        cross "TurboFan small where a HeapNumber may cross the call" "<=" "$TF_SMALL_HN" "$b" "$a"
        cross "TurboFan single-inline limit" "<=" "$TF_ONE" "$b" "$a"
        # Maglev's "greedy inlining ... small function" follows the EAGER limit (<30), not ...-size-small (27)
        cross "Maglev eager (greedy small) limit" "<" "$MG_EAGER" "$b" "$a"
        cross "Maglev single-inline limit" "<" "$MG_ONE" "$b" "$a"
      } | tee -a "$REPORT"
    else
      say "  $fn: ${b:-not compiled} -> ${a:-not compiled}"
    fi
  done
  say ""
fi

say "VERDICT $VERDICT"
FINAL=1
case "$VERDICT" in SAME) exit 0 ;; DIFF) exit 1 ;; *) exit 2 ;; esac
