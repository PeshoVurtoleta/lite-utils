#!/usr/bin/env bash
# ic-diff.sh -- the INLINE-CACHE states of NAMED functions, DRIVER_BEFORE vs DRIVER_AFTER, on one node binary:
# per fn, the multiset of its IC sites (kind, key, final state) compared across the two drivers.
# With --report: ONE driver, and one line per IC site with its place and state (Report mode, below).
#
#   ic-diff.sh [opts] --fn LIST DRIVER_BEFORE DRIVER_AFTER     driver mode: two drivers, one verdict
#   ic-diff.sh [opts] --report --fn LIST DRIVER                 report mode: one driver, the state of every logged IC site
#   ic-diff.sh --self-test                                       canned checks, a fake node (no real node)
#   ic-diff.sh -h | --help                                       this text
#
#   e.g. ic-diff.sh --fn get,get\ value --v8-flags --no-lazy-feedback-allocation before/driver.js after/driver.js
#
# Options
#   --fn LIST          function names, comma separated (required)
#   --runs N           node runs per side, 2..20 (default 3). Run 1 vs runs 2..N is the null control.
#                      With --report: N runs of the one driver, the null control is the same.
#   --report           list the IC sites of ONE driver; see Report mode below. Given at most once, takes no =value, and is
#                      refused beside --self-test like every other option
#   --node BIN         node binary (default: $NODE, else node). Resolved ONCE, from the caller's directory, to an
#                      absolute path: a bare name through PATH (`command -v`; a function, alias or builtin is
#                      refused); a name with a slash is a path, never looked up on PATH. It must be an executable
#                      file, else exit 2 before any spawn ("node binary not found", "node binary is not a file on
#                      PATH (...)", "node binary is not an executable file", "node binary: cannot resolve the
#                      directory of ...", "node binary: a newline is not allowed in the resolved path",
#                      "node binary: an = is not allowed in the resolved path (env would read it as a NAME=value
#                      operand, not as the program): PATH"). The probes
#                      and every trace run (each in its driver's directory) run that one file, and the header names it.
#   --v8-flags STR     extra V8 flags for every trace run, split on spaces (flags only, each `--` and a letter).
#                      Refused, with `_` read as `-`: any *log*, *prof*, *concurrent-recompilation*,
#                      *interpreted-frames-native-stack* or *snapshot* flag, every --require* / --import* / --loader* /
#                      --experimental-loader* flag, a prefix match (a module of yours, preload or loader, is part of
#                      the measured process), every --env-file* / --experimental-config-file* /
#                      --experimental-default-config-file* flag, a prefix match (it loads environment variables or
#                      node options from a file into the measured process), and every --eval* / --print* flag, a
#                      prefix match (--eval / --print: node runs that code in the measured process instead of the
#                      driver, which becomes argv; V8's --print-* flags, e.g. --print-bytecode, print V8 internals
#                      into the measured run). -r / -e / -p are refused as non-flags.
#                      Refused too: any *stress-concurrent-inlining* flag (every spelling: --stress-concurrent-inlining
#                      implies --concurrent-recompilation in V8, which overrides the script's
#                      --no-concurrent-recompilation; a background compile makes the IC log a race).
#                      Accepted: V8 flags this node lists in --v8-options -- bool as --flag or --no-flag (never
#                      --noflag), numeric as --flag=N -- except log / trace / print / prof / perf / dump / snapshot /
#                      file flags. Refused, exit 2 at the latest after one --v8-options read and before any measured
#                      run: every node option (--run, --test, --watch, --check, --inspect, --cpu-prof, --snapshot-blob,
#                      ...), every string-valued V8 flag, and the tool's own flags above.
#   --out DIR          keep DIR/report.txt and DIR/raw/<side>/run.<k>.log (the IC log of run k) and
#                      DIR/raw/<side>/run.<k>.out (the driver's stdout + stderr). DIR/raw must be absent, or an
#                      empty, readable and writable directory that is not a symlink; DIR/report.txt must not be a
#                      symlink or a file with another hard link, or a DRIVER of this run (exit 2 before any spawn or
#                      write, "is an input file of this run"). DIR/raw/before and DIR/raw/after must be creatable:
#                      the first existing path above them must be a writable, searchable directory, else exit 2 before
#                      any spawn "--out: cannot create DIR/raw/before and DIR/raw/after (<first existing ancestor> is
#                      not a writable directory)". Without --out the logs go to one private temp dir, removed on
#                      every exit.
#                      With --report DIR/raw holds one folder, DIR/raw/one, never before / after; it must be
#                      creatable in the same way ("--out: cannot create DIR/raw/one (...)")
#   --self-test        canned checks (--log-ic text through the record awk, judge, diff_fn and report_fn, then this script end
#                      to end on a fake node that counts spawns and mktemp calls): one "ok <label>" or
#                      "FAIL <label>: <got>" line per check, then "self-test: <C> check(s) ok" (exit 0) or
#                      "self-test: <n> check(s) FAILED" (exit 1)
#   -h, --help         this text (exit 2)
#   Each value option is given at most once and never empty; --fn / --runs / --v8-flags / --node and an option name
#   take no newline or CR, --out no newline or CR, and --fn no empty entry (stray comma). --self-test takes no other
#   argument. --self-test /
#   --help take no =value. An
#   unknown option exits 2 with a did-you-mean hint. Every refusal exits 2 before any spawn or disk write, but the
#   --v8-flags allowlist: it exits 2 after the --version and the first --v8-options spawn, still before any disk write.
#
# DRIVER: exactly two existing readable files (no newline or CR in the path). Each trace run is
#   `env -u NODE_OPTIONS -u NODE_COMPILE_CACHE <node> [v8 flags] --log-ic --log-source-code --no-concurrent-recompilation
#   --no-node-snapshot --logfile=<abs run dir>/run.log ./<driver file name>` with cwd = the driver's directory (`./`
#   keeps a file name starting with `-` a path), stdout + stderr to DIR/raw/<side>/run.<k>.out with --out, else
#   /dev/null. Runs alternate before / after for k = 1..N. Only a run's records are held in memory, never its log.
#   Each % in <abs run dir> is passed doubled (%%), which V8's --logfile expands back to one %.
#   With --report: exactly ONE such file, else "report mode requires exactly 1 driver, got <n>"; every run is a run of it,
#   and <side> is `one` everywhere in this text. Without --report, one file is refused with the hint "(one driver:
#   --report)".
# Spawns, every one under `env -u NODE_OPTIONS -u NODE_COMPILE_CACHE`: one --version, two --v8-options (the
#   --v8-flags allowlist read, then the hashed probe), then 2 x runs trace runs (runs 3: 9 spawns); a failing probe
#   exits 2 before anything is written. Probe die lines: `ic-diff: cannot run <node> --version`, `ic-diff: cannot run
#   <node> --v8-options`, `ic-diff: <node> --v8-options printed nothing`, `ic-diff: <node> --v8-options lists no V8
#   flag`, `ic-diff: cannot hash the <node> --v8-options output`.
#   With --report: runs trace runs, not 2 x runs (runs 3: 6 spawns in all).
#   Before the first spawn the script unsets NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE and
#   NODE_REDIRECT_WARNINGS, so no spawn inherits a preload, a coverage dir, a compile cache or a warning file.
# Log files: V8 writes isolate-0x<addr>-<pid>-run.log in the run dir (DIR/raw/<side>, else <private dir>/<side>);
#   exactly one such file per run is renamed run.<k>.log. Without --out: ONE
#   `mktemp -d "${TMPDIR:-/tmp}/ic-diff.XXXXXX"` after the three probes, removed on every exit.
# Signals: SIGINT / SIGTERM / SIGHUP during a trace run SIGKILLs that run at once (its output is never read), then
#   "ic-diff: interrupted (SIG<NAME>)" + VERDICT NO-VERDICT on stderr (and as the last two lines of DIR/report.txt
#   once it has its head), exit 2; one that lands while mktemp runs is held until the dir is named, then removes it;
#   one during the three probes takes effect when that probe ends; a signal after FINAL is set (the step right after
#   the verdict line) changes nothing; one that lands while the verdict line is still being written ends exit 2 with a
#   second VERDICT NO-VERDICT line.
#   A trace run reads the caller's stdin.
#   With --out: no mktemp; DIR holds report.txt and raw/<side>/run.<k>.{log,out} (4 x runs + 1 files; 13 for runs 3).
#   With --out and --report: 2 x runs + 1 files (7 for runs 3).
#   Known gap: when a run leaves != 1 isolate file, those files stay in its run dir and later runs of that side count
#   them too (still NO-VERDICT; the first such run is named).
# fn: a short V8 name, ^[A-Za-z_$][A-Za-z0-9_$]*( [A-Za-z_$][A-Za-z0-9_$]*)?$ (e.g. get, get value). Never qualified
#   (Store.get); a repeat is refused. fn owns a code entry when the whole name V8 logged for it is
#   `<fn> <url>:<line>:<col>`, where <url> is the url of the script the code comes from and starts with `/` or
#   `file:///`. The url is never guessed from the name: the log states it (code-source-info gives the script id of the
#   code, script-source the url of that script). So get never matches getX, ge, `get value ...`, a method named
#   `get /users`, or node's own `get node:...`. fn is only compared with ==, never used as a regex.
# Function names that end in NO-VERDICT: V8 writes function names into the log as they are, with no escape.
#   A comma or a line break in the name of ANY function of the program, not only fn, makes the tool refuse every --fn.
#   The reason is `code-creation does not parse` for a comma, `code kind outside the allowlist: JS,10` for a line break.
#   A name cannot pass as a row of the log without one of the two, so such a name is refused too.
#   Rename that function (or leave it out of the driver) to get a verdict.
# Records (IC_AWK, one pass over each run's whole log), one per IC site of fn (fn, kind, script, line:col, key), from
#   the LAST IC line at that site:
#   S fn<TAB>kind<TAB>base:line:col<TAB>key<TAB>final<TAB>mod<TAB>slow
#   base = the script's file name (the site key itself uses the full path: two same-named scripts never merge); key
#   `[]` at the keyed kinds (Keyed*, StoreInArrayLiteralIC), so a per-run Symbol hash never reaches the null control.
#   An IC pc is joined NEWEST-FIRST to the live code-creation entry whose [start, start+size) holds it; code-move
#   moves an entry; sfi-move is ignored. A code-move from a start the log has not named (V8 was still creating that
#   code when the GC ran) makes its new address unknown code: up to the next start a LATER row gives, else to the end
#   of the newest new,MemoryChunk row that holds it, else to the end of the address space (an unreadable such row
#   or one of size 0 drops every chunk known so far). A code-creation at that start names it; an IC pc in it before is X.
#   Such a code-move is X itself when its old address lies inside code the log has named.
# X (global: an X line makes every fn of that run NO-VERDICT; the first is named, then `(+<m> more X line(s))`), each
#   followed by ` at log line <n>`. A hex field (IC pc, code-creation start, code-move from / to) is wider than
#   `0x` + 13 digits when it has more than 15 bytes (awk sums it in a double, exact to 2^53):
#   unresolved pc (no code-creation holds it: compile cache or user snapshot code?)
#   IC pc in optimized code (Maglev / Turbofan, kind <12|13>)
#   IC pc in moved code the log had not announced (code-move from an unknown start)
#   code-move from an unknown start inside code the log has named  (that code is gone: whose IC lines were read there?)
#   code-move does not parse                      (NF not 3, or from / to not 0x-hex or too wide)
#   IC line not 11 fields                         (a torn or glued line)
#   IC line does not parse                        (pc not 0x-hex or too wide, line / col not decimal, or a TAB)
#   IC state outside X01P^HNDG
#   code-creation does not parse                  (NF not 7 / 9, start not 0x-hex or too wide, size not decimal)
#   script-source does not parse                  (NF not 4, or the script id not decimal)
#   two script-source rows for one script id
#   code-source-info does not parse               (NF under 5, or the script id not decimal)
#   code-source-info does not follow its code-creation             (the row above is not the code-creation of the same
#                                                  start address; script-source, new and delete rows may stand between)
#   no script-source row for the script of a code-source-info row
#   no code-source-info row for a code-creation of a target        (the name starts with `<fn> /` or `<fn> file:///`,
#                                                  but the log does not say which script the code comes from)
#   the script text of a code-creation is not its script's url     (a name of that kind that does not end in
#                                                  ` <url>:<line>:<col>`)
#   no code-source-info row in the log
#   code kind outside the allowlist: <type,kind>  (NF 7: Builtin,3 BytecodeHandler,0 RegExp,4;
#                                                  NF 9: Eval,10 JS,10 JS,11 JS,12 JS,13 Script,10)
#   unknown IC kind <$1>                          (known: KeyedLoadIC KeyedStoreIC LoadGlobalIC LoadIC StoreIC
#                                                  StoreInArrayLiteralIC StoreGlobalIC)
#   unknown event <$1>                            (known: code-creation code-source-info delete heap-available
#                                                  heap-capacity new script-source v8-platform v8-version code-move
#                                                  sfi-move; code-delete is unknown)
# NO-VERDICT, per side, the first that applies (the first seven checked run by run, k = 1..N):
#   driver exited <rc> in run <k>
#   no IC log (no isolate-0x*-*-run.log written) in run <k>
#   another isolate or process logged (<n> isolate-0x*-*-run.log files) in run <k>   (a Worker, a forked child)
#   the log holds <n> v8-version line(s), want 1 in run <k>
#   a NUL byte in the log in run <k>                (BSD awk would cut the line at the NUL)
#   the log has no final newline in run <k>
#   cannot read the log (awk exited <rc>) in run <k>
#   unreadable IC log in run <k>: <X why>
#   null control: run <k> differs from run 1 (<n> record(s) differ, first: run 1 x<a> | run <k> x<b>  <record>)
#   no IC site of '<fn>' in run 1 (no such name, never called, or no feedback vector yet: try
#     --v8-flags=--no-lazy-feedback-allocation)
#   every IC site of '<fn>' is X (no feedback) in run 1: try --v8-flags=--no-lazy-feedback-allocation
#   Else the run-1 multisets V = `fn<TAB>kind<TAB>key<TAB>final[ mod]` of the two sides are compared (line:col is a
#   label, never compared): SAME, or DIFF with one `  before=<a> after=<b>  <V>` line per differing V.
# Report: `ic-diff  node <ver>  <abs node>  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE,
#   NODE_REDIRECT_WARNINGS stripped)`; `v8-opts sha256/8 <x>` =
#   the sha256/8 of the --v8-options byte stream (env -u NODE_OPTIONS <node> --v8-options | shasum -a 256), REPORTED,
#   never part of the verdict; `before  <abs driver>  sha256/8 <x>`; `after   ...`; `mode    diff  runs <N>  v8 flags
#   ...`; `out     <DIR>` (--out); then per fn `  <fn>: SAME -- identical IC multiset (before <n> | after <m>
#   site(s))`, `  <fn>: DIFF -- IC multiset differs (...)` + its before= / after= lines, or `  <fn>: NO-VERDICT --
#   <before|after>: <reason>`; then `VERDICT <SAME|DIFF|NO-VERDICT>`. Refusals and die lines go to stderr as
#   `ic-diff: <why>` + `VERDICT NO-VERDICT` and, once report.txt has its head, to report.txt.
# Report mode (--report): the runs, records and NO-VERDICT checks above for ONE driver. Nothing is compared but run 1 with
#   runs 2..N. The head holds `driver  <abs driver>  sha256/8 <x>` in place of the before / after lines, and `mode    report
#   runs <N>  ...`. Then per fn `  <fn>: OK -- <n> site(s)` + one line per site, or `  <fn>: NO-VERDICT -- <reason>` (no
#   before: / after: in front of the reason); then `VERDICT <OK|NO-VERDICT>`.
#   Site line: `    <file>:<line>:<col>  <IC kind>  <key>  <V8 letter> <word>[ <mod>]`, sorted by file, line, column, kind
#   and key. <file> is the base name (two files of one base name look alike; a blank in an .mjs name is %20); <key> is as
#   V8 escapes it (a comma is \x2C), `[]` at the keyed kinds; <mod> is V8's modifier field, if any. Words: X no-feedback,
#   0 uninitialized, 1 monomorphic, ^ recompute-handler, P polymorphic, N megamorphic, H homomorphic, D megadom, G generic.
#   The state is the LAST one V8 logged for that site. A site without a log line is not listed and not counted: code that
#   never ran; a load that ran only before V8 gave the function its feedback (a store or a global name logs X there); a read
#   that shares its V8 slot with another read of the same name on the same variable (only the read that missed logs, so the
#   state on a line can be older than the slot's). `OK -- 5 site(s)` means 5 logged sites, not that the function has only 5.
#   --fn takes a name, not one function: all functions of that name, in one file or in several, are listed together and share
#   one count. If one is warm and another was never called, the fn is OK and nothing says that the second one is missing:
#   only line:col shows which one was measured.
#   OK: every fn has at least one site with a state other than X, and all runs agree. An X site beside such a site is listed
#   and counted, and does not change the verdict. A megamorphic site is a result, not a failure.
#   NO-VERDICT: one fn or more has no result. If the reason is its own (no site, only X sites, runs that differ), the other
#   fns still list their sites; if it is the run (driver exit, no log, an unreadable log), every fn gets it and no site is
#   listed. "no IC site" is also the reason for a hot function that reads or writes no property and no global name.
#   A site that runs inside an optimized caller logs nothing for fn: its line shows the last state that fn's own unoptimized
#   code logged. One IC line that does come from optimized code makes every fn of that run NO-VERDICT.
# Verdict, over every fn (NO-VERDICT > DIFF > SAME): exit 0 SAME, 1 DIFF, 2 NO-VERDICT.
#   With --report: 0 OK, 2 NO-VERDICT, never 1.
# Note: a LoadIC site in a fn with no feedback vector (< ~8-10 calls) logs NO line (absent, not X); StoreIC and
#   LoadGlobalIC sites there log X->X (node 26.8.2). --v8-flags=--no-lazy-feedback-allocation gives every fn one.
# Not detected: two sites of fn that swap states (the verdict key has no line:col); fn inlined into optimized code
#   (its sites run in the caller's code, never attributed to fn; an IC line from Maglev / Turbofan code is X); eval /
#   vm / data: scripts (their url starts with neither `/` nor `file:///`); computed method names (named after the
#   enclosing literal); a detached child that outlives the driver. A Worker or a forked child that logs is caught
#   by the isolate-file count (NO-VERDICT).
# Known limit: on node 22 and 24 this tool ends NO-VERDICT (the code-kind numbering table is V8 14.x only), by design until a node 22 / 24 numbering is adopted; a NO-VERDICT, never a wrong verdict.
# V8 15.6 (node 27 alpha) uses the same V8 14.x numbering (CODE_KIND_LIST identical at 14.6.202.34 and 15.6.75.25, read from source), so the tool gives verdicts there.
# IC state H = HOMOMORPHIC, V8 15.x (node 27 alpha; src/ic/ic.cc TransitionMarkFromState and src/common/globals.h
#   InlineCacheState at 15.6.75.50): > 4 maps sharing one Smi field handler, LoadIC only, --homomorphic-ic (default
#   on). Compared verbatim like every state, never folded into N: a same-handler site that logs P -> N on node <= 26
#   logs P -> H there. V8 12.4 / 13.6 / 14.6 print the other eight states only.
# Tier: on a user driver the verdict is STATISTICAL (IC states follow warm-up, GC and tier-up timing; run it under the
#   host quiet lock); --self-test is DETERMINISTIC (canned log text and a fake node).
# Any unexpected failure (a command that fails outside the checks above) exits 2 NO-VERDICT, never 1.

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
trap 'rc=$?; if [[ -z $FINAL ]]; then set +e; [[ -n $DIED ]] || printf "ic-diff: unexpected error (exit %s)\nVERDICT NO-VERDICT\n" "$rc" >&2; exit 2; fi' EXIT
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
  DIED=1; printf 'ic-diff: interrupted (SIG%s)\nVERDICT NO-VERDICT\n' "$1" >&2; exit 2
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

# two `uniq -c` files -> lines whose counts differ: "before=N after=M  [unit] line"
# shellcheck disable=SC2016
MSDIFF_AWK='
function key(s) { sub(/^ *[0-9]+ /, "", s); return s }
function show(k,   u, l) { u = k; sub(/\t.*/, "", u); l = k; sub(/^[^\t]*\t/, "", l); return (u == "*") ? l : "[" u "] " l }
FILENAME == ARGV[1] { k = key($0); b[k] = $1 + 0; all[k] = 1; next }   # not FNR == NR: an empty first file breaks it
{ k = key($0); a[k] = $1 + 0; all[k] = 1 }
END { for (k in all) if (b[k] + 0 != a[k] + 0) printf "  before=%d after=%d  %s\n", b[k], a[k], show(k) }
'

# one whole --log-ic log -> S records of the functions in -v fns (comma list), then at most one global X line.
# Every code-creation entry is kept; an IC line's pc is joined NEWEST-FIRST to the live entry whose
# [start, start+size) holds it (addresses only ever compared as numbers, never printed); code-move re-adds the newest
# live entry starting at `from` at `to`; sfi-move is ignored.
# No live entry starts at `from`, or only an unknown one: `to` starts an entry of kind "?" (unknown code; an IC pc in it
# is X). It ends at room(to): the end of the newest new,MemoryChunk row that holds `to` (start ks, end ke, nk rows; an
# unreadable such row forgets them all), else 2^53. UN = the unknown entries, nu of them (0 = add() does no extra
# work). cut(s) runs for every later entry with a size: one that starts exactly at an unknown start names
# it, one that starts inside its range ends the range there. A KNOWN older entry never shortens the range, and an entry
# that covers the unknown start from below does not name it: both would only guess, so both stay unknown.
# When `from` lies inside a live KNOWN entry, that entry is dead (V8 logs nothing when code dies; two objects never share an
# address), and an IC line read there before the move may have been the moved code's: X.
# Which entry belongs to fn is decided at its code-source-info row, never from the name alone (V8 writes function names
# raw, so a name can hold any text). owner() is only the "maybe" test: the name starts with fn + " /" or fn + " file:///".
# bind() decides: the name must be exactly fn + " " + the url of the script (URL, by script id) + ":<line>:<col>".
#   PN = the row of the last 9-field code-creation, or of the last whole script-source / new / delete row that carried
#   it; PA = its start address; PI = its entry; PT = its name; PF = the fn it may belong to ("" = none is waiting).
#   PN and PA are set before the parse and kind checks, so a refused code-creation counts one X, not two.
#   gap(): a maybe entry got no code-source-info row directly after it. NCSI: the accepted code-source-info rows.
# The start address is what a forged row cannot know: a script id is easy to guess.
# One S record per site (fn, kind, base:line:col, key; key `[]` at keyed kinds), from the LAST IC line at that site:
#   S fn<TAB>kind<TAB>base:line:col<TAB>key<TAB>final<TAB>mod<TAB>slow
# X <why> at log line <n>[ (+<m> more X line(s))]: the first line that cannot be read; X is global (every fn).
# fn is only ever compared with ==, never used as a regex. An address field (IC pc, code-creation start, code-move
# from / to) longer than 15 bytes (`0x` + 13 hex digits, < 2^52) does not parse: hex() sums in a double, exact to 2^53.
# shellcheck disable=SC2016
IC_AWK='
function hex(s,   i, v) {
  v = 0; s = tolower(substr(s, 3))
  for (i = 1; i <= length(s); i++) v = v * 16 + index("0123456789abcdef", substr(s, i, 1)) - 1
  return v
}
function x(why) { if (!NX++) { XW = why; XL = NR } }
function safe(s) { gsub(/[^ -~]/, "?", s); return (length(s) > 40 ? substr(s, 1, 40) ".." : s) }
function owner(nm,   i, f, r) {                     # the fn that a code entry named nm may belong to, or ""
  for (i = 1; i <= NF_N; i++) {
    f = FNS[i]
    if (substr(nm, 1, length(f) + 1) != f " ") continue
    r = substr(nm, length(f) + 2)
    if (substr(r, 1, 1) == "/" || substr(r, 1, 8) == "file:///") {
      return f
    }
  }
  return ""
}
function gap() { x("no code-source-info row for a code-creation of a target"); PF = "" }
function bind(u,   p, r) {                          # the waiting entry PI is code of the script with url u
  p = PF " " u ":"
  if (substr(PT, 1, length(p)) == p && substr(PT, length(p) + 1) ~ /^[0-9]+:[0-9]+$/) {
    cf[PI] = PF; cp[PI] = u; sub(/.*\//, "", u); cb[PI] = u; return
  }
  if (u == "<unknown>") u = ""
  r = PT
  if (!sub(/:[0-9]+:[0-9]+$/, "", r) || substr(r, length(r) - length(u)) != " " u) x("the script text of a code-creation is not its script\047s url")
}
function room(p,   j) { for (j = nk; j >= 1; j--) if (p >= ks[j] && p < ke[j]) return ke[j]; return 9007199254740992 }
function cut(s,   j, m, u) {                        # a new entry starts at s: what it says about the unknown entries
  for (j = 1; j <= nu; j++) {
    u = UN[j]
    if (!lv[u]) continue
    if (cs[u] == s) { lv[u] = 0; continue }
    if (cs[u] < s && s < ce[u]) ce[u] = s
    UN[++m] = u
  }
  nu = m + 0
}
function add(s, z, k, f, b, p) { if (nu && z > 0) cut(s); n++; cs[n] = s; ce[n] = s + z; ck[n] = k; cf[n] = f; cb[n] = b; cp[n] = p; lv[n] = 1 }
BEGIN {
  FS = ","; NF_N = split(fns, FNS, ","); PN = -1   # no row yet: 0 would be the row above line 1
  split("code-creation code-source-info delete heap-available heap-capacity new script-source v8-platform v8-version code-move sfi-move", t, " ")
  for (i in t) EV[t[i]] = 1
  split("KeyedLoadIC KeyedStoreIC LoadGlobalIC LoadIC StoreIC StoreInArrayLiteralIC StoreGlobalIC", t, " ")
  for (i in t) IC[t[i]] = 1
  split("X 0 1 P ^ H N D G", t, " ")
  for (i in t) ST[t[i]] = 1
  split("Builtin,3 BytecodeHandler,0 RegExp,4", t, " ")
  for (i in t) C7[t[i]] = 1
  split("Eval,10 JS,10 JS,11 JS,12 JS,13 Script,10", t, " ")
  for (i in t) C9[t[i]] = 1
}
$1 in IC {
  if (PF != "") gap()
  if (NF != 11) { x("IC line not 11 fields"); next }
  if ($2 !~ /^0x[0-9a-fA-F]+$/ || length($2) > 15 || $4 !~ /^[0-9]+$/ || $5 !~ /^[0-9]+$/ || index($0, "\t") > 0) { x("IC line does not parse"); next }
  if (!($6 in ST) || !($7 in ST)) { x("IC state outside X01P^HNDG"); next }
  p = hex($2); h = 0
  for (i = n; i >= 1; i--) if (lv[i] && p >= cs[i] && p < ce[i]) { h = i; break }
  if (!h) { x("unresolved pc (no code-creation holds it: compile cache or user snapshot code?)"); next }
  if (ck[h] == "?") { x("IC pc in moved code the log had not announced (code-move from an unknown start)"); next }
  if (ck[h] == "12" || ck[h] == "13") { x("IC pc in optimized code (Maglev / Turbofan, kind " ck[h] ")"); next }
  if (cf[h] == "") next
  key = (substr($1, 1, 5) == "Keyed" || $1 == "StoreInArrayLiteralIC") ? "[]" : $9
  k = cf[h] SUBSEP $1 SUBSEP cp[h] SUBSEP $4 ":" $5 SUBSEP key
  if (!(k in FIN)) { ORD[++NS] = k; SF[NS] = cf[h]; SK[NS] = $1; SS[NS] = cb[h] ":" $4 ":" $5; SY[NS] = key }
  FIN[k] = $7; MOD[k] = $10; SLW[k] = $11; next
}
$1 == "script-source" {
  if (NF != 4 || $2 !~ /^[0-9]+$/) { x("script-source does not parse"); next }
  if ($2 in URL) { x("two script-source rows for one script id"); next }
  URL[$2] = $3; if (PN == NR - 1) PN = NR
  next
}
$1 == "new" && $2 == "MemoryChunk" {
  if (NF == 4 && $3 ~ /^0x[0-9a-fA-F]+$/ && length($3) <= 15 && $4 ~ /^[0-9]+$/ && length($4) <= 15 && $4 > 0) { ks[++nk] = hex($3); ke[nk] = ks[nk] + $4 }
  else nk = 0
}
($1 == "new" || $1 == "delete") && /^(new|delete),[A-Za-z]+,0x[0-9a-fA-F]+(,[0-9]+)?$/ { if (PN == NR - 1) PN = NR; next }
$1 == "code-source-info" {
  if (NF < 5 || $3 !~ /^[0-9]+$/) { x("code-source-info does not parse"); next }
  if (PN != NR - 1 || ($2 "") != PA) { x("code-source-info does not follow its code-creation"); next }
  if (!($3 in URL)) { x("no script-source row for the script of a code-source-info row"); PF = ""; next }
  NCSI++; if (PF != "") bind(URL[$3])
  PF = ""; next
}
PF != "" { gap() }
$1 == "code-creation" {
  if (NF == 9) { PN = NR; PA = $5 }
  if ((NF != 7 && NF != 9) || $5 !~ /^0x[0-9a-fA-F]+$/ || length($5) > 15 || $6 !~ /^[0-9]+$/) { x("code-creation does not parse"); next }
  ty = $2 "," $3; ok = 0
  if (NF == 7) { if (ty in C7) ok = 1 } else if (ty in C9) ok = 1
  if (!ok) { x("code kind outside the allowlist: " safe(ty)); next }
  add(hex($5), $6 + 0, $3, "", "", "")
  if (NF == 9) { PI = n; PT = $7; PF = owner($7) }
  next
}
$1 == "code-move" {
  if (NF != 3 || $2 !~ /^0x[0-9a-fA-F]+$/ || $3 !~ /^0x[0-9a-fA-F]+$/ || length($2) > 15 || length($3) > 15) { x("code-move does not parse"); next }
  p = hex($2); h = 0
  for (i = n; i >= 1; i--) if (lv[i] && cs[i] == p && ce[i] > p) { h = i; break }
  if (!h || ck[h] == "?") {
    for (i = n; i >= 1; i--) if (lv[i] && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x("code-move from an unknown start inside code the log has named"); next }
    if (h) lv[h] = 0
    p = hex($3); add(p, room(p) - p, "?", "", "", ""); UN[++nu] = n; next
  }
  lv[h] = 0; add(hex($3), ce[h] - cs[h], ck[h], cf[h], cb[h], cp[h]); next
}
$1 in EV { next }
{ if ($1 ~ /IC$/) x("unknown IC kind " safe($1)); else x("unknown event " safe($1)) }
END {
  if (PF != "") gap()
  if (!NCSI) x("no code-source-info row in the log")
  for (i = 1; i <= NS; i++) { k = ORD[i]; print "S " SF[i] "\t" SK[i] "\t" SS[i] "\t" SY[i] "\t" FIN[k] "\t" MOD[k] "\t" SLW[k] }
  if (NX) print "X " XW " at log line " XL (NX > 1 ? " (+" (NX - 1) " more X line(s))" : "")
}
'

# ---------------------------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------------------------
die() { # the report gets the line only from the main shell and only once it has its head (a 0-byte report stays 0 bytes);
  # DIED first: the EXIT trap stays silent (lib/prologue.sh)
  DIED=1
  printf 'ic-diff: %s\nVERDICT NO-VERDICT\n' "$*" >&2
  if [[ $BASH_SUBSHELL -eq 0 && -s "${REPORT:-/dev/null}" ]]; then { printf 'ic-diff: %s\nVERDICT NO-VERDICT\n' "$*" >>"$REPORT"; } 2>/dev/null || true; fi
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

FN_RE='^[A-Za-z_$][A-Za-z0-9_$]*( [A-Za-z_$][A-Za-z0-9_$]*)?$'
TRACE_FLAGS=(--log-ic --log-source-code --no-concurrent-recompilation --no-node-snapshot)
PROBE_ENV=(env -u NODE_OPTIONS -u NODE_COMPILE_CACHE)

# records -> fn's S records as a multiset ("*<TAB>" + the record minus "S fn<TAB>"): the null-control input
s_ms() { printf '%s\n' "$1" | awk -v fn="$2" 'BEGIN { p = "S " fn "\t" } substr($0, 1, length(p)) == p { print "*\t" substr($0, length(p) + 1) }' | multiset; }
# records -> fn's V multiset: "*<TAB>fn<TAB>kind<TAB>key<TAB>final[ mod]", MSDIFF_AWK input
v_ms() {
  printf '%s\n' "$1" | awk -v fn="$2" 'BEGIN { FS = "\t"; p = "S " fn "\t" }
    substr($0, 1, length(p)) == p { print "*\t" fn "\t" $2 "\t" $4 "\t" $5 ($6 != "" ? " " $6 : "") }' | multiset
}
# records -> "<sites> <non-X sites>" of fn
sites() { printf '%s\n' "$1" | awk -v fn="$2" 'BEGIN { FS = "\t"; p = "S " fn "\t" } substr($0, 1, length(p)) == p { n++; if ($5 != "X") m++ } END { print n + 0, m + 0 }'; }

# judge FN: one side. JRC[k-1] = the driver exit of run k, JLOG[k-1] = run k's log reason ("" = readable), JREC[k-1]
# = run k's IC_AWK records. Sets JV (OK NO-VERDICT) and JWHY. Order: driver exit / log run by run, X record, null
# control (S records), guard (0 sites, or every site X).
judge() {
  local fn="$1" n i x first nk dl c
  JV=NO-VERDICT; JWHY=""
  n=${#JRC[@]}
  for ((i = 0; i < n; i++)); do
    if [[ "${JRC[$i]}" != 0 ]]; then JWHY="driver exited ${JRC[$i]} in run $((i + 1))"; return 0; fi
    if [[ -n "${JLOG[$i]}" ]]; then JWHY="${JLOG[$i]} in run $((i + 1))"; return 0; fi
  done
  for ((i = 0; i < n; i++)); do
    x=$(printf '%s\n' "${JREC[$i]}" | awk '/^X / && !n++ { print substr($0, 3) }')
    if [[ -n "$x" ]]; then JWHY="unreadable IC log in run $((i + 1)): $x"; return 0; fi
  done
  first=$(s_ms "${JREC[0]}" "$fn")
  for ((i = 1; i < n; i++)); do
    nk=$(s_ms "${JREC[$i]}" "$fn")
    if [[ "$nk" != "$first" ]]; then
      dl=$(awk "$MSDIFF_AWK" <(printf '%s\n' "$first") <(printf '%s\n' "$nk") | sort -k3 \
        | awk -v k="$((i + 1))" '{ n++; if (n == 1) { l = $0; sub(/^  before=[0-9]+ after=[0-9]+  /, "", l); a = $1; b = $2
            sub(/^before=/, "", a); sub(/^after=/, "", b); f = "run 1 x" a " | run " k " x" b "  " l } }
          END { printf "%d record(s) differ, first: %s", n, f }')
      JWHY="null control: run $((i + 1)) differs from run 1 ($dl)"; return 0
    fi
  done
  c=$(sites "${JREC[0]}" "$fn")
  if [[ "${c% *}" == 0 ]]; then
    JWHY="no IC site of '$fn' in run 1 (no such name, never called, or no feedback vector yet: try --v8-flags=--no-lazy-feedback-allocation)"; return 0
  fi
  if [[ "${c#* }" == 0 ]]; then
    JWHY="every IC site of '$fn' is X (no feedback) in run 1: try --v8-flags=--no-lazy-feedback-allocation"; return 0
  fi
  JV=OK
}

# diff_fn FN: judge() each side from RCB/RCA, LGB/LGA, REB/REA, then compare the run-1 V multisets. Prints the fn's
# lines, sets FV and folds it into VERDICT.
diff_fn() {
  local fn="$1" VB VA WB WA MSB MSA NB NA l
  JRC=("${RCB[@]}"); JLOG=("${LGB[@]}"); JREC=("${REB[@]}"); judge "$fn"; VB=$JV; WB=$JWHY
  JRC=("${RCA[@]}"); JLOG=("${LGA[@]}"); JREC=("${REA[@]}"); judge "$fn"; VA=$JV; WA=$JWHY
  if [[ $VB == NO-VERDICT || $VA == NO-VERDICT ]]; then
    FV=NO-VERDICT
    if [[ $VB == NO-VERDICT ]]; then say "  $fn: NO-VERDICT -- before: $WB"; fi
    if [[ $VA == NO-VERDICT ]]; then say "  $fn: NO-VERDICT -- after: $WA"; fi
  else
    NB=$(sites "${REB[0]}" "$fn"); NA=$(sites "${REA[0]}" "$fn")
    MSB=$(v_ms "${REB[0]}" "$fn"); MSA=$(v_ms "${REA[0]}" "$fn")
    if [[ "$MSB" == "$MSA" ]]; then
      FV=SAME; say "  $fn: SAME -- identical IC multiset (before ${NB% *} | after ${NA% *} site(s))"
    else
      FV=DIFF; say "  $fn: DIFF -- IC multiset differs (before ${NB% *} | after ${NA% *} site(s))"
      while IFS= read -r l; do say "$l"; done < <(awk "$MSDIFF_AWK" <(printf '%s\n' "$MSB") <(printf '%s\n' "$MSA") | sort -k3)
    fi
  fi
  VERDICT=$(worst "$VERDICT" "$FV")
}

# site_lines RECORDS FN: one report line per S record of FN, "    base:line:col  kind  key  <letter> <word>[ <mod>]", by
# file, line and column (as numbers), kind, key; equal lines all stay (never sort -u). line and col are cut from the END of
# base:line:col (a file name may hold a colon). A letter without a word, or a place that does not split: exit 1
# shellcheck disable=SC2016
site_lines() {
  printf '%s\n' "$1" | awk -v fn="$2" 'BEGIN { FS = "\t"; p = "S " fn "\t"
      n = split("X no-feedback 0 uninitialized 1 monomorphic ^ recompute-handler P polymorphic N megamorphic H homomorphic D megadom G generic", w, " ")
      for (i = 1; i < n; i += 2) W[w[i]] = w[i + 1] }
    substr($0, 1, length(p)) == p {
      if (!match($3, /:[0-9]+:[0-9]+$/) || !($5 in W)) { bad = 1; next }
      split(substr($3, RSTART + 1), q, ":")
      printf "%s\t%s\t%s\t%s\t%s\t    %s  %s  %s  %s %s%s\n", substr($3, 1, RSTART - 1), q[1], q[2], $2, $4, $3, $2, $4, $5, W[$5], ($6 != "" ? " " $6 : "")
    }
    END { exit bad + 0 }' | sort -t $'\t' -k1,1 -k2,2n -k3,3n -k4,4 -k5,5 | cut -f6-
}

# report_fn FN (--report): judge() the one driver from RCB / LGB / REB, then list the run-1 sites. Prints the fn's lines; a
# NO-VERDICT sets VERDICT (worst() has no OK). The list is made before the OK line is said, by a plain assignment: a failing
# awk or sort ends in the EXIT trap (exit 2), never in a short list
report_fn() {
  local fn="$1" n rows
  JRC=("${RCB[@]}")
  JLOG=("${LGB[@]}")
  JREC=("${REB[@]}")
  judge "$fn"
  if [[ $JV != OK ]]; then say "  $fn: NO-VERDICT -- $JWHY"; VERDICT="NO-VERDICT"; return 0; fi
  n=$(sites "${REB[0]}" "$fn")
  rows=$(site_lines "${REB[0]}" "$fn")
  say "  $fn: OK -- ${n% *} site(s)"
  say "$rows"
}

# ---------------------------------------------------------------------------------------------
# --self-test: canned --log-ic text through IC_AWK, judge, diff_fn and report_fn, then this script end to end on a fake node
# ---------------------------------------------------------------------------------------------
self_test() {
  local d old got rc fails=0 oks=0 REPORT=/dev/null VERDICT=SAME FV="" JV="" JWHY="" x
  local H T L01 L1P LPP LPN LNN LM1 KTOP MONO POLY MEGA MAPS INL2 REW GTR XU R_M R_P R_X R_C R_A R_S1 R_S2 C2 NO
  local -a RCB RCA LGB LGA REB REA JRC JLOG JREC
  local TB=$'\t'
  d=$(mktemp -d) || { echo "FAIL self-test: mktemp -d"; echo; echo "self-test: 1 check(s) FAILED"; return 1; }
  # the temp dir goes on every exit path: this trap saves $?, turns set -e off FIRST (so neither a failing rm nor restoring
  # a non-zero $? can cut the trap short), removes the dir, then runs the script's own EXIT trap with $? restored
  ST_D=$d
  eval "set -- $(trap -p EXIT)"; old=${3:-}
  # shellcheck disable=SC2064
  trap "st_rc=\$?; set +e; rm -rf \"\$ST_D\"; (exit \$st_rc); $old" EXIT
  check() { if [[ "$2" == "$3" ]]; then oks=$((oks + 1)); echo "ok $1"; else fails=$((fails + 1)); echo "FAIL $1: $2"; echo "  want: $3"; fi; }
  # canned text -> the same text with the two rows V8 writes after each JS / Eval / Script code-creation: script-source at
  # the first sight of the url (ids 101, 102, ..; the url is what follows the last space of the name) and code-source-info
  # shellcheck disable=SC2016
  src() { awk 'BEGIN { FS = "," } { print } $1 == "code-creation" && NF == 9 && $2 ~ /^(JS|Eval|Script)$/ {
      u = $7; sub(/:[0-9]+:[0-9]+$/, "", u); sub(/.* /, "", u)
      if (!(u in I)) { I[u] = 100 + (++n); print "script-source," I[u] "," u ",x" }
      print "code-source-info," $5 "," I[u] ",0,9,C0O0,," }'; }
  # FNS TEXT -> IC_AWK records (";" per line, "|" = TAB); a failing IC_AWK adds "!awk exited <rc>" (no row expects it).
  # rec adds the source rows (src); raw feeds the text as it is
  rec() { printf '%s\n' "$2" | src | { awk -v fns="$1" "$IC_AWK" || echo "!awk exited $?"; } | tr '\t\n' '|;'; }
  raw() { printf '%s\n' "$2" | { awk -v fns="$1" "$IC_AWK" || echo "!awk exited $?"; } | tr '\t\n' '|;'; }
  recs() { printf '%s\n' "$2" | src | awk -v fns="$1" "$IC_AWK"; }   # FNS TEXT -> the raw records

  # --- canned node v26.8.2 --log-ic text (p5-probe recheck2 drv-mono.js capture; the path is shortened to
  # file:///w/, two code-creation lines (caller, node's own `get`) and the IC lines after `get` are added) ---
  IFS= read -r -d '' H <<'EOF' || true
v8-version,14,6,202,34,-node.28,0
v8-platform,macos,macos
new,CodeRange,0x117bac000,0
code-creation,Builtin,3,3621,0x1065d4000,796,DeoptimizationEntry_Eager
code-creation,BytecodeHandler,0,9102,0x106762680,28,Wide
code-creation,JS,10,98126,0x3bcd762b52f8,52,ModuleJobBase node:internal/modules/esm/module_job:245:14,0x2603c8871ff0,~
StoreIC,0x3bcd762b5308,98137,247,17,X,X,0x000000000000,loader,,
code-creation,Script,10,98050,0x3bcd762b4fc8,103, file:///w/drv-mono.js:1:1,0x29a78805a8a0,~
script-source,82,file:///w/drv-mono.js,// mono: one receiver shape at the load site in get()\nfunction get(o) {\n  return o.x;\n}\n
code-creation,JS,10,98500,0x3bcd762b6900,40,caller file:///w/drv-mono.js:6:16,0x29a78805a950,~
code-creation,JS,10,98536,0x3bcd762b6930,5,get file:///w/drv-mono.js:2:13,0x29a78805a970,~
EOF
  IFS= read -r -d '' T <<'EOF' || true
code-creation,JS,12,98601,0x117c09fa0,272,get file:///w/drv-mono.js:2:13,0x29a78805a970,+'
LoadGlobalIC,0x3bcd762b501b,98728,8,1,0,1,0x28e309f99201,console,,
LoadIC,0x3bcd762b501f,98733,8,9,0,1,0x2e39d7717021,log,,
code-creation,JS,10,98779,0x3bcd762b6da0,16,get node:internal/console/constructor:218:14,0x2603c885fe28,~
LoadIC,0x3bcd762b6da8,98790,219,24,0,1,0x2e39d7717021,kColorInspectOptions,,
EOF
  H=${H%$'\n'}; T=${T%$'\n'}
  L01='LoadIC,0x3bcd762b6930,98551,3,12,0,1,0x29a78805c239,x,,'
  L1P='LoadIC,0x3bcd762b6932,98560,3,12,1,P,0x29a78805c261,x,,'
  LPP='LoadIC,0x3bcd762b6932,98570,3,12,P,P,0x29a78805c289,x,,'
  LPN='LoadIC,0x3bcd762b6932,98580,3,12,P,N,0x000000000000,x,,'
  LNN='LoadIC,0x3bcd762b6932,98590,3,12,N,N,0x000000000000,x,,'
  LM1='LoadIC,0x3bcd762b6932,98565,3,12,^,1,0x29a78805c2b1,x,,'
  KTOP='KeyedLoadIC,0x3bcd762b5021,98700,7,46,0,1,0x0bc2f8040249,0,,'
  XU='LoadIC,0x3bcd762b9000,98551,3,12,0,1,0x29a78805c239,x,,'
  MONO="$H"$'\n'"$L01"$'\n'"$T"
  POLY="$H"$'\n'"$L01"$'\n'"$L1P"$'\n'"$LPP"$'\n'"$T"
  MEGA="$H"$'\n'"$L01"$'\n'"$L1P"$'\n'"$LPP"$'\n'"$LPN"$'\n'"$LNN"$'\n'"$T"
  MAPS="$H"$'\n'"$L01"$'\n'"$LM1"$'\n'"$L1P"$'\n'"$T"
  INL2="$H"$'\n'"$L01"$'\n'"$KTOP"$'\n'"$L1P"$'\n'"$LPP"$'\n'"$LPN"$'\n'"$LNN"$'\n'"$T"

  # --- IC_AWK: records (PLAN A1, A2 D-b / D-d, A6 S6) ---
  check "A1 records: mono fn=get -> exactly one LoadIC record; node's own 'get node:...' and the top-level sites give none" \
    "$(rec get "$MONO")" "S get|LoadIC|drv-mono.js:3:12|x|1||;"
  check "A1 records: the LAST IC line per site -> poly P, mega N, maps (^->1 then 1->P) P, inline2 (a top-level keyed line between) N" \
    "$(rec get "$POLY")#$(rec get "$MEGA")#$(rec get "$MAPS")#$(rec get "$INL2")" \
    "S get|LoadIC|drv-mono.js:3:12|x|P||;#S get|LoadIC|drv-mono.js:3:12|x|N||;#S get|LoadIC|drv-mono.js:3:12|x|P||;#S get|LoadIC|drv-mono.js:3:12|x|N||;"
  check "A1 records: exact names -- fn=ge, fn=getX and fn=caller (no IC line in its range) on mono -> 0 records each" \
    "$(rec ge "$MONO")#$(rec getX "$MONO")#$(rec caller "$MONO")" "##"
  REW=$(printf '%s\n' "$POLY" | sed -e 's/0x3bcd762b/0x2d0e1f44/g' -e 's/0x29a78805c/0x11aa2233c/g' -e 's/,98\([0-9][0-9][0-9]\),/,77\1,/g' \
    -e 's|file:///w/|file:///elsewhere/x/|g')
  check "A1 records: every pc, time, map and the script path rewritten consistently -> byte-identical records" \
    "$(printf '%s\n' "$REW" | grep -c -e '0x2d0e1f44.*,77[0-9][0-9][0-9],' -e ',77[0-9][0-9][0-9],0x2d0e1f44' || true)|$(rec get "$REW")" \
    "12|$(rec get "$POLY")"
  check "A1 join NEWEST-FIRST: a newer non-fn code-creation covering get's range -> 0 get records" \
    "$(rec get "$H"$'\n''code-creation,JS,10,98540,0x3bcd762b6920,64,other file:///w/drv-mono.js:9:1,0x29a78805a990,~'$'\n'"$L01")" ""
  check "A1 code-move: get moved, an IC line at the new start -> its record; at the old start -> X 'unresolved pc'" \
    "$(rec get "$H"$'\n''code-move,0x3bcd762b6930,0x3bcd762b7930'$'\n''LoadIC,0x3bcd762b7931,98551,3,12,0,1,0x29a78805c239,x,,')#$(rec get "$H"$'\n''code-move,0x3bcd762b6930,0x3bcd762b7930'$'\n'"$L01")" \
    "S get|LoadIC|drv-mono.js:3:12|x|1||;#X unresolved pc (no code-creation holds it: compile cache or user snapshot code?) at log line 19;"
  check "A1 / D-b keyed site: KeyedLoadIC key 0 then key 35 at one get site -> ONE record, key []" \
    "$(rec get "$H"$'\n''KeyedLoadIC,0x3bcd762b6933,98600,3,14,0,1,0x0bc2f8040249,0,,'$'\n''KeyedLoadIC,0x3bcd762b6933,98610,3,14,1,1,0x0bc2f8040249,35,,')" \
    "S get|KeyedLoadIC|drv-mono.js:3:14|[]|1||;"
  GTR="$H"$'\n''code-creation,JS,10,98700,0x3bcd762b7a00,20,get value file:///w/drv-getter.js:4:8,0x29a78805a9b0,~'$'\n''LoadIC,0x3bcd762b7a02,98710,4,29,0,1,0x29a78805c2d9,_v,,'
  check "A2 D-d getter: fn='get value' -> its LoadIC record; fn=get and fn=value on the same log -> 0 records" \
    "$(rec 'get value' "$GTR")#$(rec get "$GTR")#$(rec value "$GTR")" "S get value|LoadIC|drv-getter.js:4:29|_v|1||;##"
  check "S6 one-digit line / col: '1,1,0,1' -> final 1 at :1:1; '1,1,1,P' at key y -> final P (the state is field 7)" \
    "$(rec get "$H"$'\n''LoadIC,0x3bcd762b6930,98551,1,1,0,1,0x29a78805c239,x,,'$'\n''LoadIC,0x3bcd762b6931,98552,1,1,1,P,0x29a78805c239,y,,')" \
    "S get|LoadIC|drv-mono.js:1:1|x|1||;S get|LoadIC|drv-mono.js:1:1|y|P||;"
  check "S6 a key equal to fn ('get') at a site of ANOTHER fn (ModuleJobBase) -> 0 records for --fn get" \
    "$(rec get "$H"$'\n''LoadIC,0x3bcd762b5310,98800,247,30,0,1,0x28e309fb2961,get,,')" ""
  check "S6 'X,X' at a StoreIC site of get -> kept, final X" \
    "$(rec get "$H"$'\n''StoreIC,0x3bcd762b6934,98575,3,5,X,X,0x000000000000,y,,')" "S get|StoreIC|drv-mono.js:3:5|y|X||;"
  check "S6 / A2 an IC line no code-creation holds -> X 'unresolved pc', never a guessed fn" \
    "$(rec get "$H"$'\n'"$XU")" "X unresolved pc (no code-creation holds it: compile cache or user snapshot code?) at log line 18;"
  check "A2 an IC pc in Maglev (kind 12) or Turbofan (kind 13) code of get -> X 'IC pc in optimized code'" \
    "$(rec get "$MONO"$'\n''LoadIC,0x117c09fb0,98610,3,12,1,1,0x29a78805c239,x,,')#$(rec get "$H"$'\n''code-creation,JS,13,98620,0x117c0a400,64,get file:///w/drv-mono.js:2:13,0x29a78805a970,*'$'\n''LoadIC,0x117c0a410,98630,3,12,1,1,0x29a78805c239,x,,')" \
    "S get|LoadIC|drv-mono.js:3:12|x|1||;X IC pc in optimized code (Maglev / Turbofan, kind 12) at log line 27;#X IC pc in optimized code (Maglev / Turbofan, kind 13) at log line 20;"
  check "A2 a code-move from an unknown start, then an IC line in the moved code -> X; one with 4 fields -> X 'code-move does not parse'" \
    "$(rec get "$H"$'\n''code-move,0x3bcd762b6990,0x3bcd762b7930'$'\n''LoadIC,0x3bcd762b7931,98551,3,12,0,1,0x29a78805c239,x,,')#$(rec get "$H"$'\n''code-move,0x3bcd762b6930,0x3bcd762b7930,1')" \
    "X IC pc in moved code the log had not announced (code-move from an unknown start) at log line 19;#X code-move does not parse at log line 18;"
  check "A2 a 10-field IC line, and two IC lines glued into one (18 fields) -> X 'IC line not 11 fields'" \
    "$(rec get "$H"$'\n''LoadIC,0x3bcd762b6930,98551,3,12,0,1,0x29a78805c239,x,')#$(rec get "$H"$'\n''LoadIC,0x3bcd762b6930,98551,3,12,0,1,0x29a78805c239,xLoadIC,0x3bcd762b6930,98552,3,12,1,P,0x29a78805c239,x,,')" \
    "X IC line not 11 fields at log line 18;#X IC line not 11 fields at log line 18;"
  check "A2 an IC line with pc 0xZZ, with line 'a', or with a TAB -> X 'IC line does not parse'; state Q -> X 'IC state outside X01P^HNDG'" \
    "$(rec get "$H"$'\n''LoadIC,0xZZ,98551,3,12,0,1,0x29a78805c239,x,,')#$(rec get "$H"$'\n''LoadIC,0x3bcd762b6930,98551,a,12,0,1,0x29a78805c239,x,,')#$(rec get "$H"$'\n''LoadIC,0x3bcd762b6930,98551,3,12,0,1,0x29a78805c239,x'$'\t''y,,')#$(rec get "$H"$'\n''LoadIC,0x3bcd762b6930,98551,3,12,0,Q,0x29a78805c239,x,,')" \
    "X IC line does not parse at log line 18;#X IC line does not parse at log line 18;#X IC line does not parse at log line 18;#X IC state outside X01P^HNDG at log line 18;"
  check "A2 M15 a torn fragment whose \$1 does not end in IC ('x3bcd762b6930,...') -> X 'unknown event'; 'oadIC,...' -> X 'unknown IC kind'" \
    "$(rec get "$H"$'\n''x3bcd762b6930,98551,3,12,0,1,0x29a78805c239,x,,')#$(rec get "$H"$'\n''oadIC,0x3bcd762b6930,98551,3,12,0,1,0x29a78805c239,x,,')" \
    "X unknown event x3bcd762b6930 at log line 18;#X unknown IC kind oadIC at log line 18;"
  check "A2 KeyedHasIC -> X 'unknown IC kind'; code-delete -> X 'unknown event'; an X names the first line and counts the rest" \
    "$(rec get "$H"$'\n''KeyedHasIC,0x3bcd762b6930,98551,3,12,0,1,0x29a78805c239,x,,')#$(rec get "$H"$'\n''code-delete,0x3bcd762b6930'$'\n''code-delete,0x3bcd762b6900'$'\n'"$L01")" \
    "X unknown IC kind KeyedHasIC at log line 18;#S get|LoadIC|drv-mono.js:3:12|x|1||;X unknown event code-delete at log line 18 (+1 more X line(s));"
  check "A2 code-creation JS,14 -> X 'code kind outside the allowlist'; 8 fields, or size 'z' -> X 'code-creation does not parse'" \
    "$(rec get "$H"$'\n''code-creation,JS,14,98540,0x3bcd762b7000,5,get file:///w/drv-mono.js:2:13,0x29a78805a970,~')#$(rec get "$H"$'\n''code-creation,JS,10,98540,0x3bcd762b7000,5,get file:///w/drv-mono.js:2:13,~')#$(rec get "$H"$'\n''code-creation,JS,10,98540,0x3bcd762b7000,z,get file:///w/drv-mono.js:2:13,0x29a78805a970,~')" \
    "X code kind outside the allowlist: JS,14 at log line 18;#X code-creation does not parse at log line 18;#X code-creation does not parse at log line 18;"
  check "A9 hex width: an IC pc or a code-creation start of 0x + 14 digits (zero-padded, same value) -> X 'does not parse'; 0x + 13 digits -> a record" \
    "$(rec get "$H"$'\n''LoadIC,0x003bcd762b6930,98551,3,12,0,1,0x29a78805c239,x,,')#$(rec get "$H"$'\n''code-creation,JS,10,98540,0x003bcd762b8000,5,get file:///w/drv-mono.js:2:13,0x29a78805a970,~'$'\n''LoadIC,0x3bcd762b8000,98551,3,12,0,1,0x29a78805c239,x,,')#$(rec get 'code-creation,JS,10,98540,0x1fffffffffff0,16,get file:///w/drv-mono.js:2:13,0x29a78805a970,~'$'\n''LoadIC,0x1fffffffffff8,98551,3,12,0,1,0x29a78805c239,x,,')" \
    "X IC line does not parse at log line 18;#X code-creation does not parse at log line 18 (+1 more X line(s));#S get|LoadIC|drv-mono.js:3:12|x|1||;"
  check "A9 hex width: a code-move from, or to, of 0x + 14 digits (zero-padded, same value) -> X 'code-move does not parse'" \
    "$(rec get "$H"$'\n''code-move,0x003bcd762b6930,0x3bcd762b8800'$'\n''LoadIC,0x3bcd762b8800,98551,3,12,0,1,0x29a78805c239,x,,')#$(rec get "$H"$'\n''code-move,0x3bcd762b6930,0x003bcd762b8800'$'\n''LoadIC,0x3bcd762b8800,98551,3,12,0,1,0x29a78805c239,x,,')" \
    "X code-move does not parse at log line 18 (+1 more X line(s));#X code-move does not parse at log line 18 (+1 more X line(s));"

  # --- judge: one side, from JRC (driver exits), JLOG (log reasons) and JREC (records per run) ---
  R_M=$(recs get "$MONO"); R_P=$(recs get "$POLY"); R_X=$(recs get "$H"$'\n'"$XU"); R_C=$(recs caller "$MONO")
  JRC=(0 0 0); JLOG=("" "" ""); JREC=("$R_M" "$R_M" "$R_M"); judge get
  check "judge: 3 identical runs -> OK" "$JV|$JWHY" "OK|"
  JRC=(0 3 0); judge get
  check "judge A2: driver exit 3 in run 2 -> 'driver exited 3 in run 2'" "$JV|$JWHY" "NO-VERDICT|driver exited 3 in run 2"
  JRC=(0 0 5); JLOG=("" "a NUL byte in the log" ""); judge get
  check "judge: a log reason in run 2 is named before run 3's driver exit (run by run)" "$JV|$JWHY" "NO-VERDICT|a NUL byte in the log in run 2"
  JRC=(0 0 0); JLOG=("" "" ""); JREC=("$R_M" "$R_M" "$R_X"); judge get
  check "judge A2: an X line in run 3 -> 'unreadable IC log in run 3: <why>'" "$JV|$JWHY" \
    "NO-VERDICT|unreadable IC log in run 3: unresolved pc (no code-creation holds it: compile cache or user snapshot code?) at log line 18"
  JRC=(0 0); JLOG=("" ""); JREC=("$R_M" "$R_P"); judge get
  check "judge A2: run 2 != run 1 -> null control naming run 2 and the first differing record" "$JV|$JWHY" \
    "NO-VERDICT|null control: run 2 differs from run 1 (2 record(s) differ, first: run 1 x1 | run 2 x0  LoadIC${TB}drv-mono.js:3:12${TB}x${TB}1${TB}${TB})"
  JREC=("$R_C" "$R_C"); judge caller
  check "judge A2: no IC site of fn (fn=caller) -> the empty guard" "$JV|$JWHY" \
    "NO-VERDICT|no IC site of 'caller' in run 1 (no such name, never called, or no feedback vector yet: try --v8-flags=--no-lazy-feedback-allocation)"
  R_A=$(recs get "$H"$'\n''StoreIC,0x3bcd762b6934,98575,3,5,X,X,0x000000000000,y,,'); JREC=("$R_A" "$R_A"); judge get
  check "judge A2: every site of fn X -> 'every IC site of 'get' is X'" "$JV|$JWHY" \
    "NO-VERDICT|every IC site of 'get' is X (no feedback) in run 1: try --v8-flags=--no-lazy-feedback-allocation"
  x='KeyedLoadIC,0x3bcd762b6933,98600,3,14,0,1,0x0bc2f8040249,symbol("k" hash 3ec16600),,'
  R_S1=$(recs get "$H"$'\n'"$x"); R_S2=$(recs get "$H"$'\n'"${x/3ec16600/24cef8b8}")
  JREC=("$R_S1" "$R_S2"); judge get; got="$JV|$(v_ms "$R_S1" get | sed 's/^ *//' | tr '\t' '|')"
  x=${x#Keyed}; JREC=("$(recs get "$H"$'\n'"$x")" "$(recs get "$H"$'\n'"${x/3ec16600/24cef8b8}")"); judge get
  check "D-b a Symbol key with a per-run hash at a KEYED site -> null control passes, V 'get KeyedLoadIC [] 1'; at a named LoadIC -> null control" \
    "$got#$JV" "OK|1 *|get|KeyedLoadIC|[]|1#NO-VERDICT"

  # --- diff_fn: both sides, from RCB / RCA, LGB / LGA, REB / REA ---
  RCB=(0 0); RCA=(0 0); LGB=("" ""); LGA=("" "")
  C2=$(recs get "$MONO"$'\n''LoadIC,0x3bcd762b6934,98552,3,20,0,1,0x29a78805c239,x,,')
  REB=("$C2" "$C2"); REA=("$R_M" "$R_M"); VERDICT=SAME; diff_fn get >"$d/df.out"
  check "A3 diff_fn: {1,1} vs {1} (two get sites of one V vs one) -> DIFF 'before=2 after=1' (a multiset, never sort -u)" \
    "$FV|$VERDICT|$(tr '\t\n' '|;' <"$d/df.out")" \
    "DIFF|DIFF|  get: DIFF -- IC multiset differs (before 2 | after 1 site(s));  before=2 after=1  get|LoadIC|x|1;"
  C2='code-creation,JS,10,1,0x3bcd762b7000,16,get file:///a/x.js:2:13,0x1,~'$'\n''code-creation,JS,10,2,0x3bcd762b7100,16,get file:///b/x.js:2:13,0x2,~'
  C2="$C2"$'\n''LoadIC,0x3bcd762b7104,3,3,12,0,1,0x5,x,,'$'\n''LoadIC,0x3bcd762b7104,4,3,12,1,P,0x6,x,,'$'\n''LoadIC,0x3bcd762b7004,5,3,12,0,1,0x5,x,,'
  R_A=$(recs get "$C2"); R_C=$(recs get "$C2"$'\n''LoadIC,0x3bcd762b7004,6,3,12,1,P,0x6,x,,')
  REB=("$R_A" "$R_A"); REA=("$R_C" "$R_C"); VERDICT=SAME; diff_fn get >"$d/df.out"
  check "A9 basename collision: get in /a/x.js and /b/x.js, same line:col, before {1,P} vs after {P,P} -> DIFF (the site key is the full path)" \
    "$FV|$(tr '\t\n' '|;' <"$d/df.out")" \
    "DIFF|  get: DIFF -- IC multiset differs (before 2 | after 2 site(s));  before=1 after=0  get|LoadIC|x|1;  before=1 after=2  get|LoadIC|x|P;"

  # --- this script end to end on a fake node (bash): it appends its argv to <its dir>/log, exits 7 if NODE_OPTIONS,
  # NODE_V8_COVERAGE, NODE_COMPILE_CACHE or NODE_REDIRECT_WARNINGS reached it; --version prints v26.8.2 (FAKE_VER_RC:
  # that exit); --v8-options cats ./v8opts.txt
  # (FAKE_OPTS_RC: that exit; FAKE_OPTS_EMPTY: prints nothing; both only on the FAKE_OPTS_AT-th --v8-options call, default
  # 1, counted in <its dir>/opts.n); else a trace run: exit 9 on a driver argument starting
  # with - (as node: "bad option"), copy ./ic.<n>.log or ./ic.log (n = its run count in that dir) to
  # isolate-0x7508000000-<pid>-<basename of --logfile> beside the --logfile path, expanded as V8 does (%% -> %, %p -> its
  # pid) (./iso2: a second isolate file too),
  # ./term: SIGTERM to its parent (this script), exit with ./rc or 0. A mktemp shim (first on PATH) logs each call
  # and, with ST_MKTERM set, sends SIGTERM to its parent after the dir is made ---
  local fk="$d/fk" mk="$d/mk" dr="$d/dr" b0 b1
  mkdir -p "$fk" "$mk" "$dr" "$d/cwd" "$d/tmp" "$d/cc"
  printf '%s\n' "#!$BASH" 'd=$(dirname "$0")' 'printf "%s\n" "$*" >>"$d/log"' \
    'if [ -n "${NODE_OPTIONS+x}" ] || [ -n "${NODE_COMPILE_CACHE+x}" ]; then echo "env leaked"; exit 7; fi' \
    'if [ -n "${NODE_OPTIONS+x}${NODE_V8_COVERAGE+x}${NODE_COMPILE_CACHE+x}${NODE_REDIRECT_WARNINGS+x}" ]; then echo "env leaked"; exit 7; fi' \
    'case "$1" in' \
    '  --version) if [ -n "${FAKE_VER_RC:-}" ]; then exit "$FAKE_VER_RC"; fi; echo v26.8.2; exit 0 ;;' \
    '  --v8-options) k=$(( $(cat "$d/opts.n" 2>/dev/null || echo 0) + 1 )); echo "$k" >"$d/opts.n"' \
    '    if [ "$k" = "${FAKE_OPTS_AT:-1}" ]; then if [ -n "${FAKE_OPTS_RC:-}" ]; then exit "$FAKE_OPTS_RC"; fi; if [ -n "${FAKE_OPTS_EMPTY:-}" ]; then exit 0; fi; fi' \
    '    cat ./v8opts.txt; exit 0 ;;' \
    'esac' \
    'lf=""; drv=""; for a; do case "$a" in --logfile=*) lf="${a#--logfile=}" ;; esac; drv="$a"; done' \
    'lf="${lf//%%/@P@}"; lf="${lf//%p/$$}"; lf="${lf//@P@/%}"' \
    'case "$drv" in -*) echo "bad option: $drv" >&2; exit 9 ;; esac' \
    'c="$d/$(basename "$PWD").n"; n=$(( $(cat "$c" 2>/dev/null || echo 0) + 1 )); echo "$n" >"$c"' \
    'src=./ic.log; if [ -f "./ic.$n.log" ]; then src="./ic.$n.log"; fi' \
    'if [ -n "$lf" ] && [ -f "$src" ]; then cp "$src" "$(dirname "$lf")/isolate-0x7508000000-$$-$(basename "$lf")"' \
    '  if [ -f ./iso2 ]; then cp "$src" "$(dirname "$lf")/isolate-0x7508800000-$$-$(basename "$lf")"; fi; fi' \
    'if [ -f ./term ]; then kill -TERM "$PPID"; fi' \
    'echo "driver ran"' 'if [ -f ./rc ]; then exit "$(cat ./rc)"; fi' 'exit 0' >"$fk/node"
  chmod +x "$fk/node"
  printf '%s\n' "#!$BASH" "printf '%s\\n' \"\$*\" >>$(printf '%q' "$d/mk.log")" \
    "r=\$($(printf '%q' "$(command -v mktemp)") \"\$@\") || exit 1" 'printf "%s\n" "$r"' \
    'if [ -n "${ST_MKTERM:-}" ]; then kill -TERM "$PPID"; fi' 'exit 0' >"$mk/mktemp"
  chmod +x "$mk/mktemp"
  # ./v8opts.txt: a synopsis, then name / type lines byte-exact from test/fixtures/v8flags/v8-options.v26.8.2.txt
  # (:409-410, 527-528, 595-596, 641-642), then an empty line (the stream ends in two newlines: K4 / M26)
  local VO='  --lazy-feedback-allocation (Allocate feedback vectors lazily)
        type: bool  default: --lazy-feedback-allocation
  --turbo-filter (optimization filter for TurboFan compiler)
        type: string  default: --turbo-filter="*"
  --max-inlined-bytecode-size (maximum size of bytecode for a single inlining)
        type: int  default: --max-inlined-bytecode-size=460
  --trace-osr (trace on-stack replacement)
        type: bool  default: --no-trace-osr
'
  printf 'Synopsis:\n  fake v8 options\n%s\n' "$VO" >"$d/cwd/v8opts.txt"
  mkd() { mkdir -p "$dr/$1"; : >"$dr/$1/driver.js"; printf '%s\n' "$2" | src >"$dr/$1/ic.log"; }
  mkd mono "$MONO"; mkd mono2 "$(printf '%s\n' "$MONO" | sed -e 's/0x3bcd762b/0x2d0e1f44/g' -e 's|file:///w/|file:///elsewhere/x/|g')"
  mkd poly "$POLY"; mkd nc "$MONO"; printf '%s\n' "$POLY" | src >"$dr/nc/ic.2.log"
  mkd rc3 "$MONO"; echo 3 >"$dr/rc3/rc"; mkdir -p "$dr/nolog"; : >"$dr/nolog/driver.js"
  mkd v2 "$MONO"$'\n''v8-version,14,6,202,34,-node.28,0'; mkd xu "$MONO"$'\n'"$XU"
  mkd nul ""   # a valid IC line, then a NUL right before its \n (byte 001 through src: awk cuts a line at a NUL)
  printf '%s\n%s\001\n%s\n' "$H" "$L01" "$T" | src | tr '\001' '\000' >"$dr/nul/ic.log"
  mkd nonl ""; printf '%s' "$(printf '%s\n' "$MONO" | src)" >"$dr/nonl/ic.log"
  mkd iso2 "$MONO"; : >"$dr/iso2/iso2"; mkd term "$MONO"; : >"$dr/term/term"
  mkdir -p "$dr/dash"; : >"$dr/dash/-x.js"; printf '%s\n' "$MONO" | src >"$dr/dash/ic.log"
  NO="--node=$fk/node"
  spawn() { # [VAR=value ...] -- args... -> "rc|VERDICT line(s)|node spawns|mktemp calls"; output in $d/sp.out. Host
    local -a e=()   # NODE_OPTIONS / NODE_COMPILE_CACHE / NODE / editor env never reach the script (rows that need one set it)
    local r
    while [[ "$1" != -- ]]; do e+=("$1"); shift; done; shift
    rm -f "$fk"/*.n; : >"$fk/log"; : >"$d/mk.log"
    (cd "$d/cwd" && env -u NODE_OPTIONS -u NODE_COMPILE_CACHE -u NODE -u GIT_EDITOR -u EDITOR -u VISUAL PATH="$mk:$PATH" \
      TMPDIR="$d/tmp" ${e[@]+"${e[@]}"} "$BASH" "$SELF" "$@") >"$d/sp.out" 2>&1 && r=0 || r=$?
    printf '%s|%s|%s|%s' "$r" "$(awk '/^VERDICT /{ printf "%s%s", (n++ ? "," : ""), $0 }' "$d/sp.out")" \
      "$(wc -l <"$fk/log" | tr -d ' ')" "$(wc -l <"$d/mk.log" | tr -d ' ')"
  }
  has() { grep -c -F -x -e "$1" "$d/sp.out" || true; }
  ents() { find "$d/tmp" "$d/cwd" "$dr/mono" "$dr/poly" "$dr/rc3" "$dr/term" -mindepth 1 | wc -l | tr -d ' '; }
  check "A3 / A7 R-a e2e: mono vs poly (R=3) -> exit 1 DIFF, 9 spawns (log lines 1-3 --version, --v8-options, --v8-options, then 6 trace runs), 1 mktemp, the before=0 after=1 line" \
    "$(spawn -- "$NO" --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")|$(has "  before=0 after=1  get${TB}LoadIC${TB}x${TB}P")|$(sed -n 1p "$fk/log")+$(sed -n 2p "$fk/log")+$(sed -n 3p "$fk/log")|$(has "ic-diff  node v26.8.2  $fk/node  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)")" \
    "1|VERDICT DIFF|9|1|1|--version+--v8-options+--v8-options|1"
  check "A3 e2e: mono vs mono2 (every address and the script path changed) -> exit 0 SAME; TMPDIR and cwd keep no new entry" \
    "$(spawn -- "$NO" --fn get "$dr/mono/driver.js" "$dr/mono2/driver.js")|$(has '  get: SAME -- identical IC multiset (before 1 | after 1 site(s))')|$(find "$d/tmp" "$d/cwd" -mindepth 1 | wc -l | tr -d ' ')" \
    "0|VERDICT SAME|9|1|1|1"
  check "A7 R-b: --runs 2 -> 7 spawns, --runs 5 -> 13 spawns" \
    "$(spawn -- "$NO" --runs 2 --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")#$(spawn -- "$NO" --runs 5 --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")" \
    "1|VERDICT DIFF|7|1#1|VERDICT DIFF|13|1"
  got=$(spawn -- "$NO" --v8-flags=--no-lazy-feedback-allocation --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")
  check "A7 R-c / K2: --v8-flags=--no-lazy-feedback-allocation -> probe argvs exactly --version / --v8-options / --v8-options; trace argvs 4-9 hold --no-node-snapshot and the flag once each" \
    "$got|$(sed -n 1p "$fk/log")+$(sed -n 2p "$fk/log")+$(sed -n 3p "$fk/log")|$(awk 'NR >= 4 { a = 0; b = 0; for (i = 1; i <= NF; i++) { if ($i == "--no-node-snapshot") a++; if ($i == "--no-lazy-feedback-allocation") b++ } printf "%d%d,", a, b }' "$fk/log")" \
    "1|VERDICT DIFF|9|1|--version+--v8-options+--v8-options|11,11,11,11,11,11,"
  check "A7 R-d / K2: NODE_OPTIONS and NODE_COMPILE_CACHE set in the environment never reach any spawn (mono vs mono -> SAME, 9 spawns)" \
    "$(spawn NODE_OPTIONS=--st-probe NODE_COMPILE_CACHE="$d/cc" -- "$NO" --fn get "$dr/mono/driver.js" "$dr/mono2/driver.js")" "0|VERDICT SAME|9|1"
  check "A7 R-e / K3: --v8-options exit 1 (with --out) -> exit 2, 2 spawns, 0 mktemp, the die line once, no OUT dir; empty output -> exit 2, 2 spawns, die once" \
    "$(spawn FAKE_OPTS_RC=1 -- "$NO" --out "$d/oe" --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")|$(has "ic-diff: cannot run $fk/node --v8-options")|$([[ -e "$d/oe" ]] && echo exists || echo absent)#$(spawn FAKE_OPTS_EMPTY=1 -- "$NO" --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")|$(has "ic-diff: $fk/node --v8-options printed nothing")" \
    "2|VERDICT NO-VERDICT|2|0|1|absent#2|VERDICT NO-VERDICT|2|0|1"
  check "A7 K1: --version exit 1 (with --out) -> exit 2 after 1 spawn, 0 mktemp, the die line once, no OUT dir" \
    "$(spawn FAKE_VER_RC=1 -- "$NO" --out "$d/ov" --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")|$(has "ic-diff: cannot run $fk/node --version")|$([[ -e "$d/ov" ]] && echo exists || echo absent)" \
    "2|VERDICT NO-VERDICT|1|0|1|absent"
  got=$(spawn -- "$NO" --fn get "$dr/mono/driver.js" "$dr/mono2/driver.js"); cp "$d/sp.out" "$d/g1.out"
  check "A7 R-f / K4: v8opts.txt ending in two newlines -> exactly one 'v8-opts sha256/8 ea67e28d' (the hash of the byte stream)" \
    "$got|$(has 'v8-opts sha256/8 ea67e28d')|$(grep -c -e '^v8-opts ' "$d/sp.out" || true)" "0|VERDICT SAME|9|1|1|1"
  printf 'Synopsis:\n  fake v8 options, second build\n%s\n' "$VO" >"$d/cwd/v8opts.txt"
  got="$got#$(spawn -- "$NO" --fn get "$dr/mono/driver.js" "$dr/mono2/driver.js")"
  printf 'Synopsis:\n  fake v8 options\n%s\n' "$VO" >"$d/cwd/v8opts.txt"
  check "A7 R-g control: a second v8opts.txt -> the same rc, VERDICT, spawns and every non-v8-opts line; its v8-opts line 5ed538ce" \
    "$got|$([[ "$(grep -v -e '^v8-opts ' "$d/g1.out")" == "$(grep -v -e '^v8-opts ' "$d/sp.out")" ]] && echo same || echo differs)|$(has 'v8-opts sha256/8 5ed538ce')" \
    "0|VERDICT SAME|9|1#0|VERDICT SAME|9|1|same|1"
  check "A4 --out: exit 1 DIFF, 0 mktemp, exactly 13 files (report.txt + 3 x 2 x {log,out}), no isolate file left; report.txt holds the verdict" \
    "$(spawn -- "$NO" --out "$d/o" --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")|$(find "$d/o" -type f | wc -l | tr -d ' ')|$(find "$d/o" -name 'isolate-*' | wc -l | tr -d ' ')|$(grep -c '^VERDICT DIFF$' "$d/o/report.txt" 2>/dev/null || true)|$(grep -c -F -x -e "$LPP" "$d/o/raw/after/run.2.log" 2>/dev/null || true)" \
    "1|VERDICT DIFF|9|0|13|0|1|1"
  check "A2 e2e: no isolate log written (after) -> 'no IC log (no isolate-0x*-*-run.log written) in run 1'" \
    "$(spawn -- "$NO" --fn get "$dr/mono/driver.js" "$dr/nolog/driver.js")|$(has '  get: NO-VERDICT -- after: no IC log (no isolate-0x*-*-run.log written) in run 1')" \
    "2|VERDICT NO-VERDICT|9|1|1"
  check "A2 / M16 e2e: two isolate files in one run (after) -> 'another isolate or process logged (2 isolate-0x*-*-run.log files) in run 1'" \
    "$(spawn -- "$NO" --fn get "$dr/mono/driver.js" "$dr/iso2/driver.js")|$(has '  get: NO-VERDICT -- after: another isolate or process logged (2 isolate-0x*-*-run.log files) in run 1')" \
    "2|VERDICT NO-VERDICT|9|1|1"
  check "A2 e2e: 2 v8-version lines (after) -> 'the log holds 2 v8-version line(s), want 1 in run 1'" \
    "$(spawn -- "$NO" --fn get "$dr/mono/driver.js" "$dr/v2/driver.js")|$(has '  get: NO-VERDICT -- after: the log holds 2 v8-version line(s), want 1 in run 1')" \
    "2|VERDICT NO-VERDICT|9|1|1"
  check "A9 e2e: a NUL as the last byte before the \\n of a valid IC line (after) -> 'a NUL byte in the log in run 1', never SAME" \
    "$(spawn -- "$NO" --fn get "$dr/mono/driver.js" "$dr/nul/driver.js")|$(has '  get: NO-VERDICT -- after: a NUL byte in the log in run 1')" \
    "2|VERDICT NO-VERDICT|9|1|1"
  check "A2 e2e: no final newline (after) -> 'the log has no final newline in run 1'" \
    "$(spawn -- "$NO" --fn get "$dr/mono/driver.js" "$dr/nonl/driver.js")|$(has '  get: NO-VERDICT -- after: the log has no final newline in run 1')" \
    "2|VERDICT NO-VERDICT|9|1|1"
  check "A2 e2e: driver exit 3 (before) -> 'before: driver exited 3 in run 1'" \
    "$(spawn -- "$NO" --fn get "$dr/rc3/driver.js" "$dr/mono/driver.js")|$(has '  get: NO-VERDICT -- before: driver exited 3 in run 1')" \
    "2|VERDICT NO-VERDICT|9|1|1"
  check "A2 e2e: an unresolved pc (after) -> 'unreadable IC log in run 1: unresolved pc ...'" \
    "$(spawn -- "$NO" --fn get "$dr/mono/driver.js" "$dr/xu/driver.js")|$(grep -c -e '^  get: NO-VERDICT -- after: unreadable IC log in run 1: unresolved pc (' "$d/sp.out" || true)" \
    "2|VERDICT NO-VERDICT|9|1|1"
  check "A2 e2e: run 2 of after differs (mono, then poly) -> 'after: null control: run 2 differs from run 1', before passes" \
    "$(spawn -- "$NO" --fn get "$dr/mono/driver.js" "$dr/nc/driver.js")|$(grep -c -e '^  get: NO-VERDICT -- after: null control: run 2 differs from run 1 (' "$d/sp.out" || true)|$(grep -c -e ' -- before: ' "$d/sp.out" || true)" \
    "2|VERDICT NO-VERDICT|9|1|1|0"
  check "A2 e2e: --fn nosuch -> each side 'no IC site of 'nosuch' in run 1 (...'" \
    "$(spawn -- "$NO" --fn nosuch "$dr/mono/driver.js" "$dr/poly/driver.js")|$(grep -c -E -e "^  nosuch: NO-VERDICT -- (before|after): no IC site of 'nosuch' in run 1 \\(" "$d/sp.out" || true)" \
    "2|VERDICT NO-VERDICT|9|1|2"
  check "bug class: a driver named '-x.js' runs as ./-x.js (never read as a node option): 6 trace argvs end in ' ./-x.js', exit 0 SAME" \
    "$(spawn -- "$NO" --fn get "$dr/dash/-x.js" "$dr/dash/-x.js")|$(grep -c -e ' \./-x\.js$' "$fk/log" || true)" "0|VERDICT SAME|9|1|6"
  # relative PATH: node = $d/cwd/nm/node (this cwd) and a rogue nm/node in each driver dir; all 3 + 2R spawns must hit ONE
  mkdir -p "$d/cwd/nm" "$dr/rpb/nm" "$dr/rpa/nm"
  for x in "$d/cwd/nm" "$dr/rpb/nm" "$dr/rpa/nm"; do cp "$fk/node" "$x/node"; done
  mkd rpb "$MONO"; mkd rpa "$POLY"
  got=$(spawn PATH="nm:$mk:$PATH" -- --fn get "$dr/rpb/driver.js" "$dr/rpa/driver.js")
  check "A9 relative PATH (PATH=nm:...): all 3 + 2R spawns run the ONE binary resolved from the caller's cwd, named absolute in the header" \
    "${got%|*|*|*}|$(wc -l <"$d/cwd/nm/log" | tr -d ' ')|$(cat "$dr/rpb/nm/log" "$dr/rpa/nm/log" 2>/dev/null | wc -l | tr -d ' ')|$(has "ic-diff  node v26.8.2  $d/cwd/nm/node  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)")" \
    "1|9|0|1"
  rm -rf "$d/cwd/nm"
  # A4 retention: 3 cycles of SAME / DIFF / NO-VERDICT and 1 SIGTERM mid-run leave TMPDIR, cwd and the driver dirs as they were
  b0=$(ents); got=""
  for x in 1 2 3; do
    got="$got#$(spawn -- "$NO" --fn get "$dr/mono/driver.js" "$dr/mono/driver.js")/$(spawn -- "$NO" --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")/$(spawn -- "$NO" --fn get "$dr/rc3/driver.js" "$dr/mono/driver.js")"
  done
  got="$got#$(spawn -- "$NO" --fn get "$dr/term/driver.js" "$dr/mono/driver.js")|$(has 'ic-diff: interrupted (SIGTERM)')"
  b1=$(ents)
  check "A4 retention: 3 x (SAME / DIFF / NO-VERDICT) + 1 SIGTERM mid-run (before run 1) -> 1 mktemp each, 0 new entries in TMPDIR, cwd and the driver dirs" \
    "$got|$b0->$b1" \
    "$(printf '#0|VERDICT SAME|9|1/1|VERDICT DIFF|9|1/2|VERDICT NO-VERDICT|9|1%.0s' 1 2 3)#2|VERDICT NO-VERDICT|4|1|1|$b0->$b0"
  check "A9 signal window: a SIGTERM that lands while mktemp -d runs -> exit 2 'interrupted (SIGTERM)', 3 spawns, the new dir removed (0 entries in TMPDIR)" \
    "$(spawn ST_MKTERM=1 -- "$NO" --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")|$(has 'ic-diff: interrupted (SIGTERM)')|$(find "$d/tmp" -mindepth 1 | wc -l | tr -d ' ')" \
    "2|VERDICT NO-VERDICT|3|1|1|0"
  rf() { # LABEL FRAGMENT args...: refused with exit 2, 0 spawns, 0 mktemp, a die line holding FRAGMENT
    local l="$1" f="$2"; shift 2
    check "refused before any spawn: $l -> exit 2, 0 spawns, 0 mktemp, '$f'" \
      "$(spawn -- "$@")|$(grep -F -e "$f" "$d/sp.out" | grep -c '^ic-diff: ' || true)" "2|VERDICT NO-VERDICT|0|0|1"
  }
  rf "repeated fn" "fn 'get' is given twice" "$NO" --fn get,get "$dr/mono/driver.js" "$dr/poly/driver.js"
  rf "qualified name" "fn must be a short V8 function name (e.g. get, get value; never Store.get), got 'Store.get'" "$NO" --fn Store.get "$dr/mono/driver.js" "$dr/poly/driver.js"
  rf "--runs 1" "--runs must be an integer in [2, 20] (null control), got '1'" "$NO" --runs 1 --fn get "$dr/mono/driver.js" "$dr/poly/driver.js"
  rf "--runs 21" "--runs must be an integer in [2, 20] (null control), got '21'" "$NO" --runs 21 --fn get "$dr/mono/driver.js" "$dr/poly/driver.js"
  rf "one DRIVER" "need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got 1" "$NO" --fn get "$dr/mono/driver.js"
  rf "a log flag in --v8-flags" "--v8-flags must not set --log_ic: the script sets" "$NO" --fn get --v8-flags=--log_ic "$dr/mono/driver.js" "$dr/poly/driver.js"
  rf "a snapshot flag in --v8-flags" "--v8-flags must not set --node-snapshot: the script sets" "$NO" --fn get --v8-flags=--node-snapshot "$dr/mono/driver.js" "$dr/poly/driver.js"
  rf "a non-flag in --v8-flags" "--v8-flags takes flags only (each starts with -- and a letter), got 'x.js'" "$NO" --fn get --v8-flags=x.js "$dr/mono/driver.js" "$dr/poly/driver.js"
  rf "unknown option" "unknown option --nod (did you mean --node?)" "$NO" --fn get --nod x "$dr/mono/driver.js" "$dr/poly/driver.js"
  rf "a node binary that does not exist" "node binary is not an executable file: ./nonode" --fn get --node ./nonode "$dr/mono/driver.js" "$dr/poly/driver.js"
  rf "a bare node name not on PATH" "node binary not found: nonode" --fn get --node nonode "$dr/mono/driver.js" "$dr/poly/driver.js"

  # --- ext-audit B-four ic: the --out walk (C-11), MD-36 / MD-37 / MD-38 and the MD-40 / MD-42 / MD-44 --v8-flags arms;
  # every input is refused before any spawn: exit 2, 0 spawns, 0 mktemp, the die line once (no input needs file modes) ---
  rq() { # FRAGMENT -> the count of ic-diff: lines in $d/sp.out holding FRAGMENT
    grep -F -e "$1" "$d/sp.out" | grep -c '^ic-diff: ' || true
  }
  local o="" nl="$d/p/a"$'\n'"b"
  ln -s "$d/nowhere" "$d/o66"; printf 'x\n' >"$d/fx"; chmod 0755 "$d/fx"
  o="$(spawn -- "$NO" --fn get --out "$d/o66" "$dr/mono/driver.js" "$dr/poly/driver.js")|$(rq "--out: cannot create $d/o66/raw/before and $d/o66/raw/after ($d/o66 is not a writable directory)")"
  o="$o#$(spawn -- "$NO" --fn get --out "$d/fx/o" "$dr/mono/driver.js" "$dr/poly/driver.js")|$(rq "--out: cannot create $d/fx/o/raw/before and $d/fx/o/raw/after ($d/fx is not a writable directory)")"
  check "refused before any spawn: walk --out DIR a dangling symlink / --out F/o under a regular 0755 file F -> exit 2, 0 spawns, 0 mktemp, 'cannot create DIR/raw/before and DIR/raw/after (<first existing ancestor> is not a writable directory)'" \
    "$o" "2|VERDICT NO-VERDICT|0|0|1#2|VERDICT NO-VERDICT|0|0|1"
  mkdir -p "$d/o67a" "$d/e67" "$d/o67b"; ln -s "$d/e67" "$d/o67a/raw"; ln -s "$d/nowhere" "$d/o67b/raw"
  o="$(spawn -- "$NO" --fn get --out "$d/o67a" "$dr/mono/driver.js" "$dr/poly/driver.js")|$(rq "--out: $d/o67a/raw is a symlink (refused: the writes would follow it)")"
  o="$o#$(spawn -- "$NO" --fn get --out "$d/o67b" "$dr/mono/driver.js" "$dr/poly/driver.js")|$(rq "--out: $d/o67b/raw is a symlink (refused: the writes would follow it)")"
  check "refused before any spawn: MD-36 --out DIR whose raw/ is a symlink to an empty dir / a dangling symlink -> exit 2, 0 spawns, 0 mktemp, 'is a symlink (refused: the writes would follow it)'" \
    "$o" "2|VERDICT NO-VERDICT|0|0|1#2|VERDICT NO-VERDICT|0|0|1"
  mkdir -p "$d/o68"; printf 'KEEP\n' >"$d/o68/report.txt"; ln "$d/o68/report.txt" "$d/h"
  check "refused before any spawn: MD-37 --out DIR whose report.txt has a second hard link -> exit 2, 0 spawns, 0 mktemp, 'has another hard link (refused: the write would change that file too)', the other name still holds KEEP" \
    "$(spawn -- "$NO" --fn get --out "$d/o68" "$dr/mono/driver.js" "$dr/poly/driver.js")|$(rq "--out: $d/o68/report.txt has another hard link (refused: the write would change that file too)")|$(cat "$d/h")" \
    "2|VERDICT NO-VERDICT|0|0|1|KEEP"
  mkdir -p "$nl"; cp "$fk/node" "$nl/node"
  check "refused before any spawn: MD-38 a PATH entry with a newline mid-name (a fake node copy in it) -> exit 2, 0 spawns, 0 mktemp, 'node binary: a newline is not allowed in the resolved path', 0 lines in the copy's log" \
    "$(spawn PATH="$nl:$mk:$PATH" -- --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")|$(rq "node binary: a newline is not allowed in the resolved path")|$(cat "$nl/log" 2>/dev/null | wc -l | tr -d ' ')" \
    "2|VERDICT NO-VERDICT|0|0|1|0"
  o=""
  for x in --env-file=F --env_file=F --env-file-if-exists=F --experimental-config-file=F --experimental-default-config-file=F; do
    o="$o#$(spawn -- "$NO" --fn get "--v8-flags=--no-lazy-feedback-allocation $x" "$dr/mono/driver.js" "$dr/poly/driver.js")|$(rq "--v8-flags must not set $x: it loads environment variables or node options from a file")"
  done
  check "refused before any spawn: MD-40 --v8-flags --env-file=F / --env_file=F / --env-file-if-exists=F / --experimental-config-file=F / --experimental-default-config-file=F (environment or node options loaded from a file) -> exit 2, 0 spawns, 0 mktemp" \
    "$o" "$(printf '#2|VERDICT NO-VERDICT|0|0|1%.0s' 1 2 3 4 5)"
  o=""
  for x in --loader=F --loader --experimental-loader=F --experimental_loader=F --require-module --import=F --require=F; do
    o="$o#$(spawn -- "$NO" --fn get "--v8-flags=--no-lazy-feedback-allocation $x" "$dr/mono/driver.js" "$dr/poly/driver.js")|$(rq "--v8-flags must not set $x: it loads a module of yours into the measured process")"
  done
  check "refused before any spawn: MD-42 --v8-flags --loader=F / --loader / --experimental-loader=F / --experimental_loader=F / --require-module / --import=F / --require=F (a module of yours; a prefix match) -> exit 2, 0 spawns, 0 mktemp" \
    "$o" "$(printf '#2|VERDICT NO-VERDICT|0|0|1%.0s' 1 2 3 4 5 6 7)"
  o=""
  for x in --eval=F --eval --print=F --print --print-bytecode; do
    o="$o#$(spawn -- "$NO" --fn get "--v8-flags=--no-lazy-feedback-allocation $x" "$dr/mono/driver.js" "$dr/poly/driver.js")|$(rq "--v8-flags must not set $x: it runs code of yours in the measured process")"
  done
  check "refused before any spawn: MD-44 --v8-flags --eval=F / --eval / --print=F / --print / --print-bytecode (code run instead of the driver, or V8 internals printed into the run; a prefix match) -> exit 2, 0 spawns, 0 mktemp" \
    "$o" "$(printf '#2|VERDICT NO-VERDICT|0|0|1%.0s' 1 2 3 4 5)"

  # --- MD-46 / MD-56: the --v8-flags allowlist (v8fl_check right after --version: one --v8-options read, also with no
  # --v8-flags), then the hashed --v8-options probe (K3 on the second call) ---
  o=""
  for x in --openssl-config=F --trace-osr --turbo-filter=x --max-inlined-bytecode-size; do
    o="$o#$(spawn -- "$NO" --fn get --out "$d/o73" "--v8-flags=--no-lazy-feedback-allocation $x" "$dr/mono/driver.js" "$dr/poly/driver.js")|$(rq "--v8-flags must not set $x: only V8 tuning flags of this node binary are accepted")|$([[ -e "$d/o73" ]] && echo exists || echo absent)"
  done
  check "MD-46 allowlist (with --out): --v8-flags --openssl-config=F (a node option) / --trace-osr (MD-53 family) / --turbo-filter=x (string-typed) / bare --max-inlined-bytecode-size (int, no =N) -> exit 2 after --version + one --v8-options (2 spawns), 0 mktemp, the die line once, no OUT dir" \
    "$o" "$(printf '#2|VERDICT NO-VERDICT|2|0|1|absent%.0s' 1 2 3 4)"
  printf 'Synopsis:\n  fake v8 options\n\n' >"$d/cwd/v8opts.txt"
  got="$(spawn -- "$NO" --out "$d/o74" --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")|$(has "ic-diff: $fk/node --v8-options lists no V8 flag")|$([[ -e "$d/o74" ]] && echo exists || echo absent)"
  printf 'Synopsis:\n  fake v8 options\n%s\n' "$VO" >"$d/cwd/v8opts.txt"
  check "MD-56: a --v8-options list with no V8 flag line (the old synopsis-only v8opts.txt), no --v8-flags, with --out -> exit 2, 2 spawns, 0 mktemp, 'lists no V8 flag' once, no OUT dir" \
    "$got" "2|VERDICT NO-VERDICT|2|0|1|absent"
  check "K3 second call: the hashed --v8-options probe exits 1 (FAKE_OPTS_AT=2, with --out) -> exit 2, 3 spawns, 0 mktemp, the die line once, no OUT dir; prints nothing -> exit 2, 3 spawns, die once" \
    "$(spawn FAKE_OPTS_AT=2 FAKE_OPTS_RC=1 -- "$NO" --out "$d/o75" --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")|$(has "ic-diff: cannot run $fk/node --v8-options")|$([[ -e "$d/o75" ]] && echo exists || echo absent)#$(spawn FAKE_OPTS_AT=2 FAKE_OPTS_EMPTY=1 -- "$NO" --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")|$(has "ic-diff: $fk/node --v8-options printed nothing")" \
    "2|VERDICT NO-VERDICT|3|0|1|absent#2|VERDICT NO-VERDICT|3|0|1"
  check "Q-ENV: NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE and NODE_REDIRECT_WARNINGS set in the environment never reach any spawn (unset at the top; mono vs mono2 -> SAME, 9 spawns, 1 mktemp), the head line names all four" \
    "$(spawn NODE_OPTIONS=--st-probe NODE_V8_COVERAGE="$d/cov" NODE_COMPILE_CACHE="$d/cc" NODE_REDIRECT_WARNINGS="$d/warn.txt" -- "$NO" --fn get "$dr/mono/driver.js" "$dr/mono2/driver.js")|$(has "ic-diff  node v26.8.2  $fk/node  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)")" \
    "0|VERDICT SAME|9|1|1"

  # --- G4 (b64): R13 a % in the run dir (V8 expands %p / %% in --logfile: each trace argv doubles every %), R14 a
  # relative TMPDIR (the private dir is made absolute), R26 an = in the resolved node path, R6 *stress-concurrent-inlining* ---
  check "R13a --out DIR holding a % (o%pz%%q), mono vs mono2 -> rc 0 SAME, 9 spawns, 0 mktemp, raw/before/run.1.log kept, 6 trace argvs hold --logfile=DIR with the % doubled" \
    "$(spawn -- "$NO" --out "$d/o%pz%%q" --fn get "$dr/mono/driver.js" "$dr/mono2/driver.js")|$([[ -f "$d/o%pz%%q/raw/before/run.1.log" ]] && echo 1 || echo 0)|$(grep -c -F -e "--logfile=${d//%/%%}/o%%pz%%%%q/raw/" "$fk/log" || true)" \
    "0|VERDICT SAME|9|0|1|6"
  mkdir -p "$d/t%p"
  check "R13b TMPDIR holding a % (t%p), mono vs mono2 -> rc 0 SAME, 9 spawns, 1 mktemp, 0 entries left in TMPDIR" \
    "$(spawn TMPDIR="$d/t%p" -- "$NO" --fn get "$dr/mono/driver.js" "$dr/mono2/driver.js")|$(find "$d/t%p" -mindepth 1 | wc -l | tr -d ' ')" \
    "0|VERDICT SAME|9|1|0"
  check "R14 a relative TMPDIR (../tmp from the cwd), mono vs mono2 -> rc 0 SAME, 9 spawns, 1 mktemp, 6 trace argvs hold an absolute --logfile=/..., 0 entries left in TMPDIR" \
    "$(spawn TMPDIR=../tmp -- "$NO" --fn get "$dr/mono/driver.js" "$dr/mono2/driver.js")|$(grep -c -e ' --logfile=/' "$fk/log" || true)|$(find "$d/tmp" -mindepth 1 | wc -l | tr -d ' ')" \
    "0|VERDICT SAME|9|1|6|0"
  mkdir -p "$d/a=b"; cp "$fk/node" "$d/a=b/node"
  o="$(spawn -- --node "$d/a=b/node" --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")|$(rq "node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): $d/a=b/node")|$(cat "$d/a=b/log" 2>/dev/null | wc -l | tr -d ' ')"
  o="$o#$(spawn PATH="$d/a=b:$mk:$PATH" -- --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")|$(rq "node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): $d/a=b/node")|$(cat "$d/a=b/log" 2>/dev/null | wc -l | tr -d ' ')"
  check "R26 an = in the resolved node path (--node DIR/a=b/node; a bare node found via PATH=DIR/a=b:...) -> exit 2, 0 spawns, 0 mktemp, 'node binary: an = is not allowed in the resolved path' once, 0 lines in the copy's log" \
    "$o" "2|VERDICT NO-VERDICT|0|0|1|0#2|VERDICT NO-VERDICT|0|0|1|0"
  o=""
  for x in --stress-concurrent-inlining --stress_concurrent_inlining_attach_code --no-stress-concurrent-inlining; do
    o="$o#$(spawn -- "$NO" --fn get "--v8-flags=$x" "$dr/mono/driver.js" "$dr/poly/driver.js")|$(rq "--v8-flags must not set $x: --stress-concurrent-inlining implies --concurrent-recompilation in V8, which overrides the script's --no-concurrent-recompilation (a background compile makes the IC log a race; every spelling of the flag is refused)")"
  done
  check "R6 --v8-flags --stress-concurrent-inlining / --stress_concurrent_inlining_attach_code / --no-stress-concurrent-inlining (every spelling) -> exit 2, 0 spawns, 0 mktemp, the die line once" \
    "$o" "$(printf '#2|VERDICT NO-VERDICT|0|0|1%.0s' 1 2 3)"
  JRC=(0 0 0); JLOG=("" "" ""); JREC=("$R_M" "$R_M" "$R_P"); judge get
  check "NC3 judge: run 3 != run 1, runs 1 2 equal -> null control naming run 3" "$JV|$JWHY" \
    "NO-VERDICT|null control: run 3 differs from run 1 (2 record(s) differ, first: run 1 x1 | run 3 x0  LoadIC${TB}drv-mono.js:3:12${TB}x${TB}1${TB}${TB})"
  check "NC4 e2e: run 2 of before differs (mono, then poly) -> 'before: null control: run 2 differs from run 1', after passes" \
    "$(spawn -- "$NO" --fn get "$dr/nc/driver.js" "$dr/mono/driver.js")|$(grep -c -e '^  get: NO-VERDICT -- before: null control: run 2 differs from run 1 (' "$d/sp.out" || true)|$(grep -c -e ' -- after: ' "$d/sp.out" || true)" \
    "2|VERDICT NO-VERDICT|9|1|1|0"
  # Q-B123-H (a): IC state H (HOMOMORPHIC, V8 15.6.75.50) is a state of its own, compared verbatim, never folded into N
  LPH='LoadIC,0x3bcd762b6932,98580,3,12,P,H,0x000000000000,x,,'
  LHN='LoadIC,0x3bcd762b6932,98590,3,12,H,N,0x000000000000,x,,'
  check "HM1 Q-B123-H: 0->1 1->P P->P P->H at get's site (V8 15.6 same-handler shape) -> final H; 0->1 then 1,H at key y -> final H" \
    "$(rec get "$H"$'\n'"$L01"$'\n'"$L1P"$'\n'"$LPP"$'\n'"$LPH")#$(rec get "$H"$'\n''LoadIC,0x3bcd762b6931,98552,1,1,1,H,0x29a78805c239,y,,')" \
    "S get|LoadIC|drv-mono.js:3:12|x|H||;#S get|LoadIC|drv-mono.js:1:1|y|H||;"
  check "HM2 Q-B123-H: old state H, new N at get's site (P->H then H->N) -> final N, not H" \
    "$(rec get "$H"$'\n'"$L01"$'\n'"$L1P"$'\n'"$LPH"$'\n'"$LHN")" "S get|LoadIC|drv-mono.js:3:12|x|N||;"

  # --- SN: which script a code entry belongs to (script-source + code-source-info rows). Raw rows, no src. P0 = lines 1-4
  local U=file:///w/drv.js A=0x3bcd762b6930 B=0x3bcd762b7000 P0 G I L Y REC GAP TXT FOL SSP CSP
  cc() { printf 'code-creation,JS,10,1,%s,8,%s,0x1,~' "$1" "$2"; }      # START NAME
  si() { printf 'code-source-info,%s,%s,0,9,C0O0,,' "$1" "$2"; }        # START SCRIPT-ID
  rw() { raw get "$(printf '%s\n' "$@")"; }                             # ROW... -> records of fn get
  P0="v8-version,14,6,202,34,-node.28,0"$'\n'"$(cc 0x3bcd762b5000 "main $U:1:1")"$'\n'"script-source,7,$U,x"$'\n'"$(si 0x3bcd762b5000 7)"
  G=$(cc $A "get $U:2:13"); I=$(si $A 7); L="LoadIC,$A,1,3,12,0,1,0x5,x,,"; Y="LoadIC,$B,1,3,12,0,1,0x5,y,,"
  REC='S get|LoadIC|drv.js:3:12|x|1||;'
  GAP='X no code-source-info row for a code-creation of a target at log line'
  TXT="X the script text of a code-creation is not its script's url at log line"
  FOL='X code-source-info does not follow its code-creation at log line'
  SSP='X script-source does not parse at log line'
  CSP='X code-source-info does not parse at log line'
  check "SN1 a method named 'get /users', or 'get <own url>:1:2', in the same script -> not fn get: only get's own record" \
    "$(rw "$P0" "$G" "$I" "$(cc $B "get /users $U:4:3")" "$(si $B 7)" "$Y" "$L")#$(rw "$P0" "$G" "$I" "$(cc $B "get $U:1:2 $U:4:3")" "$(si $B 7)" "$Y" "$L")" "$REC#$REC"
  check "SN2 a method named 'get /users' in eval code (url <unknown>) -> not fn get, no X" \
    "$(rw "$P0" "$G" "$I" "code-creation,Eval,10,1,$B,8,get /users :1:12,0x1,~" 'script-source,8,<unknown>,x' "$(si $B 8)" "$Y" "$L")" "$REC"
  check "SN3 a folder name that ends in a space (/w/a /lib.cjs) -> get's record, base lib.cjs" \
    "$(rw "${P0%%$'\n'*}" "$(cc $A 'get /w/a /lib.cjs:2:13')" 'script-source,7,/w/a /lib.cjs,x' "$I" "$L")" "S get|LoadIC|lib.cjs:3:12|x|1||;"
  check "SN4 get with no code-source-info row (an IC line next, the end of the log, another code-creation) -> X; a name whose script text is not the script's url, or that has no line:col -> X" \
    "$(rw "$P0" "$G" "$L" "$L")#$(rw "$P0" "$G")#$(rw "$P0" "$G" "$(cc $B "other $U:9:1")" "$(si $B 7)")#$(rw "$P0" "$(cc $A 'get /users file:///w/other.js:4:3')" "$I")#$(rw "$P0" "$(cc $A "get $U")" "$I")" \
    "$GAP 6;#$GAP 5;#$GAP 6;#$TXT 6;#$TXT 6;"
  check "SN5 a log with no code-source-info row at all, or with one that no code-creation stands above (script-source on line 1) -> X, never 'no IC site'" \
    "$(rw "${P0%%$'\n'*}" 'code-creation,Builtin,3,1,0x1000,8,Foo')#$(rw "script-source,1,$U,x" 'code-source-info,,1,0,9,,')" \
    "X no code-source-info row in the log at log line 2;#$FOL 2 (+1 more X line(s));"
  check "SN6 a second script-source row for one id -> X; one with 3 fields, or with id z -> X 'does not parse'" \
    "$(rw "$P0" "script-source,7,$U,x")#$(rw "$P0" 'script-source,8,file:///w/b.js')#$(rw "$P0" 'script-source,z,file:///w/b.js,x')" \
    "X two script-source rows for one script id at log line 5;#$SSP 5;#$SSP 5;"
  check "SN7 whole new / delete rows between get and its code-source-info row -> get's record; a v8-platform row, or a new row with more text -> X" \
    "$(rw "$P0" "$G" 'new,MemoryChunk,0x1f00,262144' 'delete,MemoryChunk,0x1f00' "$I" "$L")#$(rw "$P0" "$G" 'v8-platform,z' "$I" "$L")#$(rw "$P0" "$G" "new,MemoryChunk,0x1f00,262144 $U:9:1,0x1,~" "$I" "$L")" \
    "$REC#$GAP 6 (+1 more X line(s));#$GAP 6 (+1 more X line(s));"
  check "SN8 a code-source-info row with another start address, with no code-creation above it, with 4 fields, with an unknown script id, or after another row and then a whole new / script-source row -> X" \
    "$(rw "$P0" "$G" "$(si 0x3bcd762b6931 7)" "$L")#$(rw "$P0" "$(si 0x3bcd762b5000 7)")#$(rw "$P0" "$G" "code-source-info,$A,7,0" "$L")#$(rw "$P0" "$G" "$(si $A 9)" "$L")#$(rw "$P0" "$(cc $B "q $U:9:1")" 'v8-platform,z' 'new,MemoryChunk,0x1f00,262144' "$(si $B 7)")#$(rw "$P0" "$(cc $B 'q /w/z.js:9:1')" 'v8-platform,z' 'script-source,8,/w/z.js,x' "$(si $B 8)")" \
    "$FOL 6 (+1 more X line(s));#$FOL 5;#$CSP 6 (+1 more X line(s));#X no script-source row for the script of a code-source-info row at log line 6;#$FOL 8;#$FOL 8;"
  check "SN9 function names that hold whole log rows (a second code-creation before the real code-source-info row; one with another address; a script-source row with V8's own tail, after a comma or after the script id) -> X" \
    "$(rw "$P0" "$(cc $B "q $U:9:1")" "$(cc $A "get $U:9:1")" "$(si $B 7)" "$L")#$(rw "$P0" "$(cc $B "q $U:9:1")" "$G" "$I" "$L" "$(cc 0x10 "z $U:9:1")" "$(si $B 7)")#$(rw "$P0" "$(cc $A "get $U:9:1")" "script-source,999999,z $U:9:1,0x1,~" "$I" "$L")#$(rw "$P0" "$(cc $A "get $U:9:1")" "script-source,7 $U:9:1,0x1,~" "$I" "$L")" \
    "$FOL 7 (+1 more X line(s));#$REC$FOL 10;#$SSP 6 (+2 more X line(s));#$SSP 6 (+2 more X line(s));"
  o="$(spawn -- "$NO" --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")|$(grep -c -e '^--log-ic --log-source-code --no-concurrent-recompilation --no-node-snapshot --logfile=' "$fk/log" || true)|$(has 'mode    diff  runs 3  v8 flags --log-ic --log-source-code --no-concurrent-recompilation --no-node-snapshot --logfile=<run dir>/run.log')"
  for x in --no-log-source-code --log_source_code; do
    o="$o#$(spawn -- "$NO" --fn get "--v8-flags=$x" "$dr/mono/driver.js" "$dr/poly/driver.js")|$(rq "--v8-flags must not set $x: the script sets --log-ic --log-source-code ")"
  done
  check "SN10 all 6 trace argvs and the mode line hold --log-ic --log-source-code; --v8-flags --no-log-source-code / --log_source_code -> exit 2, 0 spawns, 0 mktemp" \
    "$o" "1|VERDICT DIFF|9|1|6|1#2|VERDICT NO-VERDICT|0|0|1#2|VERDICT NO-VERDICT|0|0|1"

  # --- MV: a code-move from a start the log has not named (V8 logs such code only after the GC). Raw rows; mw = lines
  # 1-6 (P0, get at A, its code-source-info row), then the row's own. U0 = the unknown `to`, below get's OLDER entry at A;
  # BIG holds U0 and A, SMALL (it ends at ..6400) holds U0 only
  local U0=0x3bcd762b6000 U4=0x3bcd762b6400 MVX OVX BIG SMALL
  mw() { rw "$P0" "$G" "$I" "$@"; }                                     # ROW... -> records of fn get
  um() { printf 'code-move,0x3bcd762b9990,%s' "$1"; }                   # TO: the start 0x3bcd762b9990 is never named
  pc() { printf 'LoadIC,%s,1,3,12,0,1,0x5,x,,' "$1"; }                  # PC: an IC line there
  oc() { cc "$1" "other $U:9:1"; }                                      # START: code of another function
  BIG='new,MemoryChunk,0x3bcd76280000,262144'; SMALL='new,MemoryChunk,0x3bcd762b0000,25600'
  MVX='X IC pc in moved code the log had not announced (code-move from an unknown start) at log line'
  check "MV1 the unknown code ends with its memory chunk: an IC line of get above the chunk -> get's record, no X; the same with a newer chunk row and a later start above get" \
    "$(mw 'new,MemoryChunk,0x3bcd76200000,262144' "$(um 0x3bcd76201000)" "$L")#$(mw 'new,MemoryChunk,0x3bcd76200000,262144' 'new,MemoryChunk,0x3bcd90000000,8192' "$(um 0x3bcd76201000)" "$(oc $B)" "$(si $B 7)" "$L")" "$REC#$REC"
  check "MV2 an IC line in the unknown code -> X: at get's OLDER entry (it does not end the range), at the first and at the last byte; one byte past the chunk -> X 'unresolved pc'" \
    "$(mw "$BIG" "$(um $U0)" "$L")#$(mw "$BIG" "$(um $U0)" "$(pc $U0)")#$(mw "$BIG" "$(um $U0)" "$(pc 0x3bcd762bffff)")#$(mw "$BIG" "$(um $U0)" "$(pc 0x3bcd762c0000)")" \
    "$MVX 9;#$MVX 9;#$MVX 9;#X unresolved pc (no code-creation holds it: compile cache or user snapshot code?) at log line 9;"
  check "MV3 no chunk row, only a new,CodeRange row, or a new,MemoryChunk row after a readable one with a wide address, a size that is no number or size 0 -> the unknown code has no end: X" \
    "$(mw "$(um $U0)" "$L")#$(mw 'new,CodeRange,0x3bcd762b0000,25600' "$(um $U0)" "$L")#$(mw "$SMALL" 'new,MemoryChunk,0x003bcd76280000,262144' "$(um $U0)" "$L")#$(mw "$SMALL" 'new,MemoryChunk,0x3bcd76280000,x' "$(um $U0)" "$L")#$(mw "$SMALL" 'new,MemoryChunk,0x3bcd76280000,0' "$(um $U0)" "$L")" \
    "$MVX 8;#$MVX 9;#$MVX 10;#$MVX 10;#$MVX 10;"
  check "MV4 the NEWEST chunk row that holds the new address counts: small then big -> X; big then small -> get's record; big then one that ends exactly at the address -> X" \
    "$(mw "$SMALL" "$BIG" "$(um $U0)" "$L")#$(mw "$BIG" "$SMALL" "$(um $U0)" "$L")#$(mw "$BIG" 'new,MemoryChunk,0x3bcd762b0000,24576' "$(um $U0)" "$L")" \
    "$MVX 10;#$REC#$MVX 10;"
  check "MV5 a later code-creation at the new address names it: other code, or get itself -> get's record; one of size 0, or an IC line BEFORE the code-creation -> X" \
    "$(mw "$BIG" "$(um $U0)" "$(oc $U0)" "$(si $U0 7)" "$L")#$(mw "$BIG" "$(um $U0)" "$(cc $U0 "get $U:2:13")" "$(si $U0 7)" "$(pc $U0)")#$(mw "$BIG" "$(um $U0)" "code-creation,JS,10,1,$U0,0,other $U:9:1,0x1,~" "$(si $U0 7)" "$L")#$(mw "$BIG" "$(um $U0)" "$L" "$(oc $U0)" "$(si $U0 7)")" \
    "$REC#$REC#$MVX 11;#$MVX 9;"
  check "MV6 the next start a LATER row gives ends the unknown code: a code-creation above it -> get's record, one byte below that start -> X; known code moved above it -> get's record" \
    "$(mw "$BIG" "$(um $U0)" "$(oc $U4)" "$(si $U4 7)" "$L")#$(mw "$BIG" "$(um $U0)" "$(oc $U4)" "$(si $U4 7)" "$(pc 0x3bcd762b63ff)")#$(mw "$(oc $B)" "$(si $B 7)" "$BIG" "$(um $U0)" "code-move,$B,0x3bcd762b6800" "$L")" \
    "$REC#$MVX 11;#$REC"
  check "MV7 two unknown codes: naming the lower one keeps the higher one (either order) -> X, naming both -> get's record; code that covers an unknown start from below does not name it: an IC line in that code -> no X, above it -> X" \
    "$(mw "$BIG" "$(um $U0)" "$(um $U4)" "$(oc $U0)" "$(si $U0 7)" "$L")#$(mw "$BIG" "$(um $U4)" "$(um $U0)" "$(oc $U0)" "$(si $U0 7)" "$L")#$(mw "$BIG" "$(um $U0)" "$(um $U4)" "$(oc $U0)" "$(si $U0 7)" "$(oc $U4)" "$(si $U4 7)" "$L")#$(mw "$BIG" "$(um $U0)" "code-creation,JS,10,1,0x3bcd762b5ff0,32,other $U:9:1,0x1,~" "$(si 0x3bcd762b5ff0 7)" "$(pc 0x3bcd762b6004)")#$(mw "$BIG" "$(um $U0)" "code-creation,JS,10,1,0x3bcd762b5ff0,32,other $U:9:1,0x1,~" "$(si 0x3bcd762b5ff0 7)" "$(pc 0x3bcd762b6040)")" \
    "$MVX 12;#$MVX 12;#$REC##$MVX 11;"
  o='new,MemoryChunk,0x3bcd90000000,8192'; x="code-move,$U0,0x3bcd90001000"
  check "MV8 unknown code moved again: its old range is free -> get's record; an IC line at its new address -> X; its new range ends with the new chunk -> get's record above that; moved again after a code-creation of size 0 at its start: still unknown -> X" \
    "$(mw "$BIG" "$o" "$(um $U0)" "$x" "$L")#$(mw "$BIG" "$o" "$(um $U0)" "$x" "$(pc 0x3bcd90001004)")#$(rw "$P0" "$(cc 0x3bcd90003000 "get $U:2:13")" "$(si 0x3bcd90003000 7)" "$BIG" "$o" "$(um $U0)" "$x" "$(pc 0x3bcd90003000)")#$(mw "$SMALL" "$(um $U0)" "code-creation,JS,10,1,$U0,0,other $U:9:1,0x1,~" "$(si $U0 7)" "code-move,$U0,0x3bcd762b6800" "$L")" \
    "$REC#$MVX 11;#$REC#$MVX 12;"
  OVX='X code-move from an unknown start inside code the log has named at log line'   # get's entry: 0x3bcd762b6930, 8 bytes
  check "MV9 a code-move from an unknown start inside code the log has named -> X: past get's start, at get's last byte; unknown code moved again, its start inside a LATER entry, or at get's own start (an OLDER entry); inside the log's first entry; inside an entry of another kind" \
    "$(mw "$SMALL" "$L" "code-move,0x3bcd762b6934,$U0")#$(mw "$SMALL" "$L" "code-move,0x3bcd762b6937,$U0")#$(mw "$SMALL" "$(um $U0)" "$(oc 0x3bcd762b5ffc)" "$(si 0x3bcd762b5ffc 7)" "code-move,$U0,0x3bcd90001000" "$L")#$(mw "$SMALL" "$L" "$(um $A)" "code-move,$A,$U0")#$(mw "$SMALL" "$L" "code-move,0x3bcd762b5004,$U0")#$(mw "$SMALL" "$L" 'code-creation,Builtin,3,1,0x3bcd762b5800,8,Foo' "code-move,0x3bcd762b5804,$U0")" \
    "$REC$OVX 9;#$REC$OVX 9;#$REC$OVX 11;#$REC$OVX 10;#$REC$OVX 9;#$REC$OVX 10;"
  check "MV10 no X for a code-move from an unknown start one byte past get's entry, inside unknown code only, or inside the place get has moved away from -> get's record" \
    "$(mw "$SMALL" "$L" "code-move,0x3bcd762b6938,$U0")#$(mw "$SMALL" "$(um $U0)" 'code-move,0x3bcd762b6010,0x3bcd90001000' "$L")#$(mw "$SMALL" "$L" "code-move,$A,$B" "code-move,0x3bcd762b6934,$U0")" \
    "$REC#$REC#$REC"

  # --- RP: --report. Raw rows, no src: lg = lines 1-6 (P0, get at A, its code-source-info row), then the row's own. rpt runs in
  # THIS shell, never in a $( ): report_fn sets VERDICT; the row reads RP afterwards
  local RP RPW RPN RPU='unresolved pc (no code-creation holds it: compile cache or user snapshot code?)' RPH='  LoadIC  x  1 monomorphic' j
  lg() { printf '%s\n' "$P0" "$G" "$I" "$@"; }                          # ROW... -> a log
  il() { printf '%s,%s,1,%s,%s,0,%s,0x5,%s,%s,' "$1" "$2" "$3" "$4" "$5" "$6" "${7:-}"; }   # KIND PC LINE COL STATE KEY [MOD] -> an IC line
  rpt() { # FNS TEXT...: one run per TEXT through IC_AWK, then report_fn per fn -> RP = "VERDICT|" + the lines, ";" after each
    local fns="$1" t
    local -a FA
    shift; RCB=(); LGB=(); REB=(); VERDICT=OK; : >"$d/rp.out"
    for t; do RCB+=(0); LGB+=(""); REB+=("$(printf '%s\n' "$t" | awk -v fns="$fns" "$IC_AWK")"); done
    IFS=, read -r -a FA <<<"$fns"
    for t in "${FA[@]}"; do report_fn "$t" >>"$d/rp.out"; done
    RP="$VERDICT|$(tr '\n' ';' <"$d/rp.out")"
  }
  o=""; RPW=""; j=0
  for x in 'X no-feedback' '0 uninitialized' '1 monomorphic' '^ recompute-handler' 'P polymorphic' 'N megamorphic' 'H homomorphic' 'D megadom' 'G generic'; do
    j=$((j + 1)); o="$o$(il LoadIC $A $j 1 "${x%% *}" x)"$'\n'; RPW="$RPW    drv.js:$j:1  LoadIC  x  $x;"
  done
  o=$(lg "${o%$'\n'}"); rpt get "$o" "$o"
  check "RP1 --report: one site per state letter (X 0 1 ^ P N H D G), 2 equal runs -> OK, 9 site(s), 9 lines, each letter with its word" \
    "$RP" "OK|  get: OK -- 9 site(s);$RPW"
  rpt get "$(lg "$(il KeyedStoreIC $A 4 5 1 0 .GROW)" "$(il LoadIC $A 3 12 1 x)" "$(il LoadIC $A 3 12 P x)")"
  check "RP2 --report: a keyed store site with modifier .GROW -> key [], the modifier last; a site logged 1, then P -> one line, P" \
    "$RP" "OK|  get: OK -- 2 site(s);    drv.js:3:12  LoadIC  x  P polymorphic;    drv.js:4:5  KeyedStoreIC  []  1 monomorphic .GROW;"
  rpt get "$(lg "$(il LoadIC $A 10 2 1 x)" "$(il LoadIC $A 9 10 1 x)" "$(il StoreIC $A 9 9 1 a)" "$(il LoadIC $A 9 9 1 b)" "$(il LoadIC $A 9 9 1 a)" \
    "$(cc $B 'get file:///w/a.js:2:13')" 'script-source,8,file:///w/a.js,x' "$(si $B 8)" "$(il LoadIC $B 20 1 1 x)" \
    "$(cc 0x3bcd762b8000 'get /w/x y:3:4.js:2:13')" 'script-source,9,/w/x y:3:4.js,x' "$(si 0x3bcd762b8000 9)" "$(il LoadIC 0x3bcd762b8000 20 1 1 x)" "$(il LoadIC 0x3bcd762b8000 9 1 1 x)")"
  check "RP3 --report: 8 sites in three files (one is named 'x y:3:4.js'), logged out of order -> by file, line and column as numbers (9 before 10), kind, key" \
    "$RP" "OK|  get: OK -- 8 site(s);    a.js:20:1$RPH;    drv.js:9:9  LoadIC  a  1 monomorphic;    drv.js:9:9  LoadIC  b  1 monomorphic;    drv.js:9:9  StoreIC  a  1 monomorphic;    drv.js:9:10$RPH;    drv.js:10:2$RPH;    x y:3:4.js:9:1$RPH;    x y:3:4.js:20:1$RPH;"
  rpt get "$(lg "$(cc $B "get $U:8:13")" "$(si $B 7)" "$L")"; o=$RP; x=0x3bcd762b8000
  rpt 'get,get value' "$(lg "$(cc $B "get value $U:8:13")" "$(si $B 7)" "$L" "$Y")"; o="$o#$RP"
  rpt get "$(lg "$(cc $B 'get file:///a/x.js:2:13')" 'script-source,8,file:///a/x.js,x' "$(si $B 8)" "$(cc $x 'get file:///b/x.js:2:13')" 'script-source,9,file:///b/x.js,x' "$(si $x 9)" \
    "$(il LoadIC $B 3 12 1 x)" "$(il LoadIC $x 3 12 1 x)")"
  check "RP4 --report: two functions named get in one file, one without an IC line -> OK, 1 site(s); --fn get,get value -> each fn lists its own site only; get in /a/x.js and in /b/x.js, same place, key and state -> 2 site(s), two equal lines (never sort -u)" \
    "$o#$RP" "OK|  get: OK -- 1 site(s);    drv.js:3:12$RPH;#OK|  get: OK -- 1 site(s);    drv.js:3:12$RPH;  get value: OK -- 1 site(s);    drv.js:3:12  LoadIC  y  1 monomorphic;#OK|  get: OK -- 2 site(s);    x.js:3:12$RPH;    x.js:3:12$RPH;"
  rpt get,other "$(lg "$L")" "$(lg "$L" "$(il LoadIC 0x3bcd762b9000 3 12 1 x)")"
  check "RP5 --report: an unreadable line in run 2 -> both fns NO-VERDICT with that reason, no before: / after: in front, no site line" \
    "$RP" "NO-VERDICT|  get: NO-VERDICT -- unreadable IC log in run 2: $RPU at log line 8;  other: NO-VERDICT -- unreadable IC log in run 2: $RPU at log line 8;"
  RPN="  cold: NO-VERDICT -- no IC site of 'cold' in run 1 (no such name, never called, or no feedback vector yet: try --v8-flags=--no-lazy-feedback-allocation);"
  RPW="  get: OK -- 1 site(s);    drv.js:3:12$RPH;"
  x=$(lg "$(cc $B "cold $U:8:13")" "$(si $B 7)" "$L")
  rpt cold,get "$x"; o=$RP; rpt get,cold "$x"
  check "RP6 --report: a fn without an IC site beside a warm one, both orders -> NO-VERDICT, the cold fn names its reason, the warm fn still lists its site" \
    "$o#$RP" "NO-VERDICT|$RPN$RPW#NO-VERDICT|$RPW$RPN"
  rpt get "$(lg "$(il StoreIC $A 3 5 X y)")"
  check "RP7 --report: every site of the fn is X -> NO-VERDICT with that reason, no site line; e2e: a run without an IC log -> rc 2, the fn names it" \
    "$RP#$(spawn -- "$NO" --report --fn get "$dr/nolog/driver.js")|$(has '  get: NO-VERDICT -- no IC log (no isolate-0x*-*-run.log written) in run 1')" \
    "NO-VERDICT|  get: NO-VERDICT -- every IC site of 'get' is X (no feedback) in run 1: try --v8-flags=--no-lazy-feedback-allocation;#2|VERDICT NO-VERDICT|6|1|1"
  x=$(lg "$(il LoadIC $A 4 12 1 x)"); RPW="${TB}drv.js:3:12${TB}x${TB}1${TB}${TB});"
  rpt get "$(lg "$L")" "$x"; o=$RP; rpt get "$(lg "$L")" "$(lg "$L")" "$x"
  check "RP8 --report null control: the site at another line in run 2, same state -> NO-VERDICT naming run 2; in run 3 of 3 only -> naming run 3; no site line" \
    "$o#$RP" "NO-VERDICT|  get: NO-VERDICT -- null control: run 2 differs from run 1 (2 record(s) differ, first: run 1 x1 | run 2 x0  LoadIC$RPW#NO-VERDICT|  get: NO-VERDICT -- null control: run 3 differs from run 1 (2 record(s) differ, first: run 1 x1 | run 3 x0  LoadIC$RPW"
  o="$(spawn -- "$NO" --report --fn get "$dr/mono/driver.js")|$(has "    drv-mono.js:3:12$RPH")|$(has "driver  $dr/mono/driver.js  sha256/8 e3b0c442")|$(has 'mode    report  runs 3  v8 flags --log-ic --log-source-code --no-concurrent-recompilation --no-node-snapshot --logfile=<run dir>/run.log')|$(grep -c -E -e '^(before|after)  ' "$d/sp.out" || true)"
  check "RP9 --report e2e: mono -> rc 0, VERDICT OK, 6 spawns, 1 mktemp, the site / driver / mode lines once each, no before / after line; --runs 2 -> 5 spawns" \
    "$o#$(spawn -- "$NO" --report --runs 2 --fn get "$dr/mono/driver.js")" "0|VERDICT OK|6|1|1|1|1|0#0|VERDICT OK|5|1"
  o="$(spawn -- "$NO" --report --fn get,caller "$dr/rc3/driver.js")|$(has '  get: NO-VERDICT -- driver exited 3 in run 1')|$(has '  caller: NO-VERDICT -- driver exited 3 in run 1')|$(grep -c -e '^    ' "$d/sp.out" || true)"
  o="$o#$(spawn -- "$NO" --report --fn get "$dr/nc/driver.js")|$(grep -c -e '^  get: NO-VERDICT -- null control: run 2 differs from run 1 (' "$d/sp.out" || true)|$(grep -c -e '^    ' "$d/sp.out" || true)"
  check "RP10 --report e2e: driver exit 3 with --fn get,caller -> rc 2, 6 spawns, both fns name it; run 2 differs (mono, then poly) -> rc 2, the null control names run 2; no site line in either" \
    "$o" "2|VERDICT NO-VERDICT|6|1|1|1|0#2|VERDICT NO-VERDICT|6|1|1|0"
  o="$(spawn -- "$NO" --report --out "$d/orp" --fn get "$dr/poly/driver.js")|$(cd "$d/orp" && find . -mindepth 1 | sort | tr '\n' ' ')|$(cmp -s "$d/orp/report.txt" "$d/sp.out" && echo same || echo differs)"
  check "RP11 --report e2e --out: poly -> rc 0, VERDICT OK, 6 spawns, 0 mktemp; DIR holds report.txt and raw/one/run.<k>.{log,out} only; report.txt = stdout" \
    "$o" "0|VERDICT OK|6|0|./raw ./raw/one $(printf './raw/one/run.%s.log ./raw/one/run.%s.out ' 1 1 2 2 3 3)./report.txt |same"
  o="$(spawn -- "$NO" --report --fn get)|$(rq 'report mode requires exactly 1 driver, got 0')"
  o="$o#$(spawn -- "$NO" --report --fn get "$dr/mono/driver.js" "$dr/poly/driver.js")|$(rq 'report mode requires exactly 1 driver, got 2')"
  o="$o#$(spawn -- "$NO" --report --fn get "$dr/mono/driver.js" "$dr/poly/driver.js" "$dr/mono2/driver.js")|$(rq 'report mode requires exactly 1 driver, got 3')"
  check "RP12 --report with 0 / 2 / 3 drivers -> rc 2, 0 spawns, 0 mktemp, the count named once" "$o" \
    "2|VERDICT NO-VERDICT|0|0|1#2|VERDICT NO-VERDICT|0|0|1#2|VERDICT NO-VERDICT|0|0|1"
  o="$(spawn -- "$NO" --report --report --fn get "$dr/mono/driver.js")|$(rq '--report given more than once')"
  o="$o#$(spawn -- "$NO" --report=x --fn get "$dr/mono/driver.js")|$(rq '--report takes no value')"
  o="$o#$(spawn -- "$NO" --report= --fn get "$dr/mono/driver.js")|$(rq '--report takes no value')"
  o="$o#$(spawn -- "$NO" --report "$dr/mono/driver.js")|$(rq 'need --fn LIST (see --help)')"
  o="$o#$(spawn -- "$NO" --report --stage HEAD --fn get "$dr/mono/driver.js")|$(rq 'unknown option --stage (see --help)')"
  check "RP13 --report twice / --report=x / --report= / --report without --fn / --report --stage HEAD -> rc 2, 0 spawns, 0 mktemp, the die line once each" \
    "#$o" "$(printf '#2|VERDICT NO-VERDICT|0|0|1%.0s' 1 2 3 4 5)"
  mkdir -p "$d/orq"; : >"$d/orq/report.txt"
  o="$(spawn -- "$NO" --report --fn get "$dr/none.js")|$(rq "DRIVER not found (or not a readable file): $dr/none.js")"
  o="$o#$(spawn -- "$NO" --report --fn get --out "$d/fx/r" "$dr/mono/driver.js")|$(rq "--out: cannot create $d/fx/r/raw/one ($d/fx is not a writable directory)")"
  o="$o#$(spawn -- "$NO" --report --fn get --out "$d/orq" "$d/orq/report.txt")|$(rq "--out: $d/orq/report.txt is an input file of this run")"
  mkdir -p "$d/rl/sub"; : >"$d/rl/driver.js"; ln -s "$d/rl/sub" "$d/rl2"
  o="$o#$(spawn -- "$NO" --report --fn get "$d/rl2/../driver.js")|$(rq "ic-diff: DRIVER: cannot resolve the directory of $d/rl2/../driver.js (a symlink before '..'?)")"
  o="$o#$(spawn -- "$NO" --fn get "$dr/mono/driver.js")|$(has 'ic-diff: need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got 1 (one driver: --report) (see --help)')"
  o="$o#$(spawn -- "$NO" --fn get)|$(has 'ic-diff: need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got 0 (see --help)')"
  o="$o#$(spawn -- "$NO" --fn get "$dr/mono/driver.js" "$dr/poly/driver.js" "$dr/mono2/driver.js")|$(has 'ic-diff: need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got 3 (see --help)')"
  check "RP14 --report: driver missing / --out below a regular file / the driver is DIR/report.txt / a symlink before '..' in the driver path; no --report: 1 driver (the one line with the hint) / 0 / 3 drivers -> rc 2, 0 spawns, 0 mktemp, the die line once each" \
    "#$o" "$(printf '#2|VERDICT NO-VERDICT|0|0|1%.0s' 1 2 3 4 5 6 7)"
  b0=$(ents); got=""
  for x in 1 2 3; do
    got="$got#$(spawn -- "$NO" --report --fn get "$dr/mono/driver.js")/$(spawn -- "$NO" --report --fn get "$dr/rc3/driver.js")"
  done
  got="$got#$(spawn -- "$NO" --report --fn get "$dr/term/driver.js")|$(has 'ic-diff: interrupted (SIGTERM)')"
  b1=$(ents)
  check "RP15 --report retention: 3 x (OK / NO-VERDICT) + 1 SIGTERM in run 1 -> 1 mktemp each, 0 new entries in TMPDIR, cwd and the driver dirs" \
    "$got|$b0->$b1" "$(printf '#0|VERDICT OK|6|1/2|VERDICT NO-VERDICT|6|1%.0s' 1 2 3)#2|VERDICT NO-VERDICT|4|1|1|$b0->$b0"

  if [[ $fails -eq 0 && $oks -gt 0 ]]; then echo "self-test: $oks check(s) ok"; return 0; fi
  echo "self-test: $((fails > 0 ? fails : 1)) check(s) FAILED"; return 1
}

# ---------------------------------------------------------------------------------------------
# options (every check below runs before any node is spawned and before any disk write; the --v8-flags allowlist,
# lib/v8flags.sh, and the hashed --v8-options probe run after the --version spawn, at the marker line below)
# ---------------------------------------------------------------------------------------------
FNLIST=""; RUNS=3; NODE_BIN="${NODE:-node}"; V8FLAGS=""; OUT=""; SELFTEST=0; POS=(); GOTOPT=" "; REPORT=/dev/null; OUT_NAMES=""
IC_TMP=""
IC_MODE="diff"   # --report sets report
OPTS="--fn --runs --node --v8-flags --out --self-test --help"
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
    --report) [[ $EQ -eq 0 ]] || die "$a takes no value"; [[ $IC_MODE == diff ]] || die "$a given more than once"; IC_MODE=report ;;
    --fn|--runs|--node|--v8-flags|--out)
      [[ "$GOTOPT" != *" $a "* ]] || die "$a given twice (give one comma list)"
      GOTOPT="$GOTOPT $a "
      if [[ $EQ -eq 0 ]] && ! need "$@"; then shift; fi
      [[ -n "$v" ]] || die "$a needs a non-empty value"
      case "$a" in
        --fn) FNLIST="$v" ;; --runs) RUNS="$v" ;; --node) NODE_BIN="$v" ;; --v8-flags) V8FLAGS="$v" ;; --out) OUT="$v" ;;
      esac ;;
    -*$'\n'*|-*$'\r'*) nl_refuse "unknown option" "$a" ;;   # G-X6 (ruling Q-B75-NONPATH): never echo the option name
    -*) die "unknown option $a$(hint "$a") (see --help)" ;;
    *) POS+=("$a") ;;
  esac
  shift
done

if [[ $SELFTEST == 1 ]]; then
  [[ -z "${GOTOPT// /}" && ${#POS[@]} -eq 0 && $IC_MODE == diff ]] || die "--self-test takes no other argument"
  if self_test; then FINAL=1; exit 0; else FINAL=1; exit 1; fi
fi
[[ "$FNLIST$V8FLAGS$OUT$NODE_BIN" != *$'\n'* ]] || die "--fn / --v8-flags / --out / --node: a newline is not allowed"
# G-X6 (ruling Q-B75-NONPATH): the raw non-path values, before any refusal prints them (a CR in each; a newline in --runs)
nl_refuse "--fn" "$FNLIST"
nl_refuse "--runs" "$RUNS"
nl_refuse "--v8-flags" "$V8FLAGS"
nl_refuse "--node" "$NODE_BIN"
[[ -n "$FNLIST" ]] || die "need --fn LIST (see --help)"
[[ "$FNLIST" != ,* && "$FNLIST" != *, && "$FNLIST" != *,,* ]] || die "--fn: empty entry (stray comma)"
IFS=, read -r -a TARGETS <<<"$FNLIST"
SEEN="|"
for t in "${TARGETS[@]}"; do
  [[ "$t" =~ $FN_RE ]] || die "fn must be a short V8 function name (e.g. get, get value; never Store.get), got '$t'"
  [[ "$SEEN" != *"|$t|"* ]] || die "fn '$t' is given twice"
  SEEN="$SEEN$t|"
done
[[ "$RUNS" =~ ^[0-9]{1,2}$ ]] && RUNS=$((10#$RUNS)) && [[ $RUNS -ge 2 && $RUNS -le 20 ]] \
  || die "--runs must be an integer in [2, 20] (null control), got '$RUNS'"
read -r -a V8_EXTRA <<<"$V8FLAGS" || true
[[ -z "$V8FLAGS" || ${#V8_EXTRA[@]} -gt 0 ]] || die "--v8-flags needs at least one flag, got only blanks"
for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
  [[ "$f" == --[A-Za-z]* ]] || die "--v8-flags takes flags only (each starts with -- and a letter), got '$f'"
  g="${f//_/-}"
  case "$g" in
    *stress-concurrent-inlining*)
      die "--v8-flags must not set $f: --stress-concurrent-inlining implies --concurrent-recompilation in V8, which overrides the script's --no-concurrent-recompilation (a background compile makes the IC log a race; every spelling of the flag is refused)" ;;
    *log*|*prof*|*concurrent-recompilation*|*interpreted-frames-native-stack*|*snapshot*)
      die "--v8-flags must not set $f: the script sets ${TRACE_FLAGS[*]} --logfile itself (no *log*, *prof*, *concurrent-recompilation*, *interpreted-frames-native-stack* or *snapshot* flag)" ;;
    --require*|--import*|--loader*|--experimental-loader*)
      die "--v8-flags must not set $f: it loads a module of yours into the measured process (a preload or a module loader)" ;;
    --env-file*|--experimental-config-file*|--experimental-default-config-file*)
      die "--v8-flags must not set $f: it loads environment variables or node options from a file (e.g. a NODE_OPTIONS preload) into the measured process" ;;
    --eval*|--print*)
      die "--v8-flags must not set $f: it runs code of yours in the measured process instead of the driver (--eval / --print: node evaluates it and the driver becomes argv), or prints V8 internals into the measured run (V8's --print-* flags)" ;;
  esac
done
if [[ $IC_MODE == report ]]; then
  [[ ${#POS[@]} -eq 1 ]] || die "report mode requires exactly 1 driver, got ${#POS[@]}"
else
  IC_HINT=""; if [[ ${#POS[@]} -eq 1 ]]; then IC_HINT=" (one driver: --report)"; fi
  [[ ${#POS[@]} -eq 2 ]] || die "need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got ${#POS[@]}$IC_HINT (see --help)"
fi
nl_refuse "DRIVER" ${POS[@]+"${POS[@]}"}   # the raw DRIVER values, before any refusal prints them (G-X6, ruling Q-B75-FFSCOPE)
# report mode has ONE side: its driver, directory and records are held where diff mode holds the before side
if [[ $IC_MODE == report ]]; then
  [[ -f "${POS[0]}" && -r "${POS[0]}" ]] || die "DRIVER not found (or not a readable file): ${POS[0]}"
else
  [[ -f "${POS[0]}" && -r "${POS[0]}" ]] || die "DRIVER (before) not found (or not a readable file): ${POS[0]}"
  [[ -f "${POS[1]}" && -r "${POS[1]}" ]] || die "DRIVER (after) not found (or not a readable file): ${POS[1]}"
fi
[[ "$OUT" != -* ]] || OUT="./$OUT"
[[ -z "$OUT" ]] || nl_refuse "--out" "$OUT"   # the raw --out value, before any refusal prints it (G-X6, ruling Q-B75-FFSCOPE)
if [[ -n "$OUT" ]]; then
  [[ ! -e "$OUT" || -d "$OUT" ]] || die "--out: $OUT exists and is not a directory"
  [[ ! -e "$OUT/raw" || -d "$OUT/raw" ]] || die "--out: $OUT/raw exists and is not a directory"
  [[ ! -e "$OUT/raw" || ( -r "$OUT/raw" && -x "$OUT/raw" ) ]] || die "--out: $OUT/raw is not readable"
  [[ ! -L "$OUT/raw" ]] || die "--out: $OUT/raw is a symlink (refused: the writes would follow it)"
  [[ -z "$(ls -A "$OUT/raw" 2>/dev/null)" ]] || die "--out: $OUT/raw is not empty (give a new or empty DIR)"
  [[ ! -L "$OUT/report.txt" ]] || die "--out: $OUT/report.txt is a symlink (refused: the write would follow it)"
  [[ ( -f "$OUT/report.txt" && -w "$OUT/report.txt" ) || ( ! -e "$OUT/report.txt" && ( ! -e "$OUT" || -w "$OUT" ) ) ]] || die "--out: cannot write $OUT/report.txt"
  [[ ! -e "$OUT/report.txt" ]] || { RL=$(find "$OUT/report.txt" -links +1 2>/dev/null) && [[ -z "$RL" ]]; } || die "--out: $OUT/report.txt has another hard link (refused: the write would change that file too)"
  # the mkdir -p below must succeed: walk up from raw/before to the first path that exists (or is a symlink, or `.`: an unsearchable cwd fails -e) and need a writable, searchable dir there
  OUT_UP="$OUT/raw/before"; while [[ ! -e "$OUT_UP" && ! -L "$OUT_UP" && "$OUT_UP" != . ]]; do OUT_UP=$(dirname -- "$OUT_UP"); done
  IC_MKDIRS="$OUT/raw/before and $OUT/raw/after"; if [[ $IC_MODE == report ]]; then IC_MKDIRS="$OUT/raw/one"; fi   # the names both mkdir refusals print
  [[ -d "$OUT_UP" && -w "$OUT_UP" && -x "$OUT_UP" ]] || die "--out: cannot create $IC_MKDIRS ($OUT_UP is not a writable directory)"
fi
# resolve the binary ONCE, from the caller's cwd: every spawn (probes and trace runs, each trace run in its driver dir)
# runs this absolute path, so a relative PATH entry can never pick a different node per cwd. A name with a slash is a path
# (never looked up on PATH): it goes straight to the -f / -x check, so a directory is named as such
NODE_RES=$NODE_BIN
if [[ "$NODE_BIN" != */* ]]; then NODE_RES=$(command -v -- "$NODE_BIN" 2>/dev/null) || die "node binary not found: $NODE_BIN"; fi
[[ "$NODE_RES" == */* ]] || die "node binary is not a file on PATH (a function, alias or builtin?): $NODE_BIN -> $NODE_RES"
[[ -f "$NODE_RES" && -x "$NODE_RES" ]] || die "node binary is not an executable file: $NODE_RES"
NODE_DIR=$(dirname -- "$NODE_RES"); [[ "$NODE_DIR" != - ]] || NODE_DIR=./-
NODE_DIR=$(cd -- "$NODE_DIR" 2>/dev/null && pwd) || die "node binary: cannot resolve the directory of $NODE_RES"
NODE_C="${NODE_DIR%/}/$(basename -- "$NODE_RES")"   # NODE_BIN keeps the user's name: every spawn runs NODE_RES
[[ "$NODE_C" -ef "$NODE_RES" ]] || die "node binary is not an executable file: $NODE_RES"
NODE_RES=$NODE_C
[[ "$NODE_RES" != *$'\n'* ]] || die "node binary: a newline is not allowed in the resolved path"
[[ "$NODE_RES" != *=* ]] || die "node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): $NODE_RES"
DRV_B_DIR=$(cd -- "$(dirname -- "${POS[0]}")" && pwd); DRV_B_BASE=$(basename -- "${POS[0]}")
IC_BNAME=DRIVER; DESC_A=""
if [[ $IC_MODE == diff ]]; then
  IC_BNAME="DRIVER (before)"
  DRV_A_DIR=$(cd -- "$(dirname -- "${POS[1]}")" && pwd); DRV_A_BASE=$(basename -- "${POS[1]}")
fi
[[ "$DRV_B_DIR/$DRV_B_BASE" -ef "${POS[0]}" ]] || die "$IC_BNAME: cannot resolve the directory of ${POS[0]} (a symlink before '..'?)"
[[ $IC_MODE == report || "$DRV_A_DIR/$DRV_A_BASE" -ef "${POS[1]}" ]] || die "DRIVER (after): cannot resolve the directory of ${POS[1]} (a symlink before '..'?)"
DESC_B="${DRV_B_DIR%/}/$DRV_B_BASE  sha256/8 $(sha8 "$DRV_B_DIR/$DRV_B_BASE")"
if [[ $IC_MODE == diff ]]; then DESC_A="${DRV_A_DIR%/}/$DRV_A_BASE  sha256/8 $(sha8 "$DRV_A_DIR/$DRV_A_BASE")"; fi
# G-X6 (ruling Q-B66-X6): every path the report prints, refused before the first spawn or write if it holds a newline or a
# CR (it would forge report lines): the cwd, --node, the drivers and the name --out resolves to (nl_refuse, nl_dir)
nl_refuse "the cwd" "$PWD"
nl_refuse "--node (resolved)" "$NODE_RES"
nl_refuse "DRIVER (resolved)" "$DESC_B" "$DESC_A"
[[ -z "$OUT" ]] || nl_dir "--out (resolved)" "$OUT"
# rep_refuse prints the input value: it runs after the G-X6 newline / CR refusals above, before the first spawn or write (finding fd-rev-1, ruling Q-B74-FCSEAM)
[[ -z "$OUT" ]] || rep_refuse "${POS[@]}"

# --- every refusal but the --v8-flags allowlist is above this line; spawns start here: --version, the allowlist read
# (v8fl_check: one --v8-options, MD-56: also with no --v8-flags), the hashed --v8-options probe, then mktemp / OUT
# mkdir, the runs ---
GOT_VER=$("${PROBE_ENV[@]}" "$NODE_RES" --version 2>/dev/null) || die "cannot run $NODE_RES --version"
v8fl_check "$NODE_RES"
# the --v8-options BYTE STREAM is hashed through a pipe (never a $(...) value: that strips trailing newlines); tee
# copies the same bytes to fd 3 = the wc pipe. fd 4 = the capture. Lines: the 8-hex hash, "rc <node exit>" (node's
# exit from PIPESTATUS), "bytes <n>" (no process substitution: its output could land in the hashed pipe)
V8O=$(exec 4>&1; { "${PROBE_ENV[@]}" "$NODE_RES" --v8-options 2>/dev/null | tee /dev/fd/3 | sha8 - >&4
  printf 'rc %s\n' "${PIPESTATUS[0]}" >&4; } 3>&1 | wc -c | sed 's/^ */bytes /') || true
V8O_RC=$(printf '%s\n' "$V8O" | sed -n 's/^rc //p'); V8O_N=$(printf '%s\n' "$V8O" | sed -n 's/^bytes //p')
V8O_SHA=$(printf '%s\n' "$V8O" | grep -E '^[0-9a-f]{8}$' || true)
[[ "$V8O_RC" == 0 ]] || die "cannot run $NODE_RES --v8-options"
[[ "$V8O_N" =~ ^[0-9]+$ && "$V8O_N" != 0 ]] || die "$NODE_RES --v8-options printed nothing"
[[ "$V8O_SHA" =~ ^[0-9a-f]{8}$ ]] || die "cannot hash the $NODE_RES --v8-options output"

if [[ -n "$OUT" ]]; then
  if [[ $IC_MODE == report ]]; then mkdir -p -- "$OUT/raw/one"; else mkdir -p -- "$OUT/raw/before" "$OUT/raw/after"; fi 2>/dev/null || die "--out: cannot create $IC_MKDIRS"
  # keep the logical OUT name when it is the same directory as the given OUT, else print the physical one
  OUT_L=$(cd -- "$OUT" && pwd); [[ "$OUT_L" -ef "$OUT" ]] || OUT_L=$(cd -P -- "$OUT" && pwd -P); OUT=$OUT_L
  nl_refuse "--out (resolved)" "$OUT"   # backstop (G-X6): a name the pre-spawn replay could not foresee
  REPORT="$OUT/report.txt"; { : >"$REPORT"; } 2>/dev/null || die "--out: cannot write $REPORT"   # backstop: a write that races the check
  RUNROOT="$OUT/raw"
else
  # the private log dir goes on every exit path: this trap saves $?, turns set -e off FIRST (so neither a failing rm nor
  # restoring a non-zero $? can cut the trap short), removes the dir, then runs the script's own EXIT trap with $? restored
  eval "set -- $(trap -p EXIT)"; IC_OLD=${3:-}
  # shellcheck disable=SC2064
  trap "ic_rc=\$?; set +e; if [[ -n \$IC_TMP ]]; then rm -rf \"\$IC_TMP\"; fi; (exit \$ic_rc); $IC_OLD" EXIT
  # an INT / TERM / HUP while mktemp runs is only NOTED, so the new dir is always named before a die can run (bash 3.2
  # runs a pending trap after the assignment anyway; a shell that ran it before would leak the dir); then the shared
  # trap (lib/prologue.sh) is armed again and a noted signal dies here through it; the EXIT trap removes the dir
  IC_SIG=""; trap 'IC_SIG=INT' INT; trap 'IC_SIG=TERM' TERM; trap 'IC_SIG=HUP' HUP
  IC_TMP=$(mktemp -d "${TMPDIR:-/tmp}/ic-diff.XXXXXX") || IC_TMP=""
  sig_arm; [[ -z $IC_SIG ]] || _sig "$IC_SIG"
  [[ -n "$IC_TMP" && -d "$IC_TMP" ]] || die "cannot create a private log dir (mktemp -d)"
  IC_ABS=$(cd -- "$IC_TMP" && pwd) || die "cannot resolve the private log dir $IC_TMP"; IC_TMP=$IC_ABS
  if [[ $IC_MODE == report ]]; then mkdir "$IC_TMP/one"; else mkdir "$IC_TMP/before" "$IC_TMP/after"; fi || die "cannot create the private log dirs in $IC_TMP"
  RUNROOT="$IC_TMP"
fi
say "ic-diff  node $GOT_VER  $NODE_RES  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)"
say "v8-opts sha256/8 $V8O_SHA"
if [[ $IC_MODE == report ]]; then
  say "driver  $DESC_B"
else
  say "before  $DESC_B"
  say "after   $DESC_A"
fi
say "mode    $IC_MODE  runs $RUNS  v8 flags ${V8FLAGS:+$V8FLAGS }${TRACE_FLAGS[*]} --logfile=<run dir>/run.log"
if [[ -n "$OUT" ]]; then say "out     $OUT"; fi
say ""

# ---------------------------------------------------------------------------------------------
# runs: k = 1..R, before then after (report mode: the one driver only, side `one`); each keeps its driver exit, its log reason and its IC_AWK records (never the log)
# ---------------------------------------------------------------------------------------------
RUN_RC=0; RUN_LOG=""; RUN_REC=""
run_side() { # side dir base k: one node run; sets RUN_RC (driver exit) RUN_LOG ("" or why) RUN_REC (records)
  local rd="$RUNROOT/$1" out=/dev/null lf n rc=0 ar=0
  local -a LF
  if [[ -n "$OUT" ]]; then out="$rd/run.$4.out"; fi
  # a background job the main shell waits for (drv_wait, lib/prologue.sh): a SIGINT / SIGTERM / SIGHUP kills it at once
  # (exec: $! is node itself); `<&0` keeps the caller's stdin (a job without job control would get /dev/null)
  ( cd "$2" && rd=${rd//%/%%} && exec "${PROBE_ENV[@]}" "$NODE_RES" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} "${TRACE_FLAGS[@]}" "--logfile=$rd/run.log" "./$3" ) \
    >"$out" 2>&1 <&0 &
  drv_wait; rc=$DRV_RC
  RUN_RC=$rc; RUN_LOG=""; RUN_REC=""
  shopt -s nullglob; LF=("$rd"/isolate-0x*-*-run.log); shopt -u nullglob
  if [[ ${#LF[@]} -eq 0 ]]; then RUN_LOG="no IC log (no isolate-0x*-*-run.log written)"; return 0; fi
  if [[ ${#LF[@]} -gt 1 ]]; then RUN_LOG="another isolate or process logged (${#LF[@]} isolate-0x*-*-run.log files)"; return 0; fi
  lf="$rd/run.$4.log"
  mv -f "${LF[0]}" "$lf" || die "cannot rename ${LF[0]} to $lf"
  n=$(grep -a -c '^v8-version,' "$lf" || true)
  if [[ "$n" != 1 ]]; then RUN_LOG="the log holds $n v8-version line(s), want 1"; return 0; fi
  if ! tr -d '\000' <"$lf" | cmp -s - "$lf"; then RUN_LOG="a NUL byte in the log"; return 0; fi
  if [[ "$(tail -c 1 "$lf"; printf x)" != $'\nx' ]]; then RUN_LOG="the log has no final newline"; return 0; fi
  RUN_REC=$(awk -v fns="$FNLIST" "$IC_AWK" "$lf") || ar=$?
  if [[ $ar != 0 ]]; then RUN_LOG="cannot read the log (awk exited $ar)"; RUN_REC=""; fi
}
RCB=(); RCA=(); LGB=(); LGA=(); REB=(); REA=()
for k in $(seq 1 "$RUNS"); do
  if [[ $IC_MODE == report ]]; then run_side one "$DRV_B_DIR" "$DRV_B_BASE" "$k"; RCB+=("$RUN_RC"); LGB+=("$RUN_LOG"); REB+=("$RUN_REC"); continue; fi
  run_side before "$DRV_B_DIR" "$DRV_B_BASE" "$k"; RCB+=("$RUN_RC"); LGB+=("$RUN_LOG"); REB+=("$RUN_REC")
  run_side after "$DRV_A_DIR" "$DRV_A_BASE" "$k"; RCA+=("$RUN_RC"); LGA+=("$RUN_LOG"); REA+=("$RUN_REC")
done

VERDICT=SAME
if [[ $IC_MODE == report ]]; then
  VERDICT=OK
  for fn in "${TARGETS[@]}"; do report_fn "$fn"; done
else
  for fn in "${TARGETS[@]}"; do diff_fn "$fn"; done
fi
say ""
say "VERDICT $VERDICT"
FINAL=1; case "$VERDICT" in SAME|OK) exit 0 ;; DIFF) exit 1 ;; *) exit 2 ;; esac
