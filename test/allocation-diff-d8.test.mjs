// test/allocation-diff-d8.test.mjs -- the mutants of the --d8 rows (113-146) of `allocation-diff.sh --self-test`, in a file and
// a pool of their own: node 22 applies --test-timeout to a whole file, and all the mutants in one need too long for it. Row
// labels, row count, runner and judge are the ones of allocation-diff.test.mjs and allocation-diff-t2.test.mjs (all three take
// them from allocation-diff-kill.mjs).
// Each mutant is ONE set of exact-once edits on a temp copy of the built root; its self-test must exit 1 with exactly the
// designed rows red, the named row for the declared reason; its revert row reruns the kill assertion on the unmutated copy.
// The other --d8 rows (the self-test count, "without --d8 = 1.8.0", "the first 112 / 121 ok lines") are in allocation-diff.test.mjs,
// and two mutants of code that both modes share are in allocation-diff-mutants.mjs: G3 (C < W accepted: rows 137, 140) and R8 (the temp dir stays: 142).
// TIER: DETERMINISTIC (no V8 spawn: the self-test runs its own fake node and fake d8).
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { C, D8_FROM, skip, SRC, ROW, count, okLines, selfTestsAtOnce, launch, lazy, assertGreen, assertClean, reasonsOf, judgeKill,
    judgeRevert } from './allocation-diff-kill.mjs';

// self-tests in flight at once: one per core of the smallest CI runner (macOS, 3 cores). allocation-diff.test.mjs and
// allocation-diff-t2.test.mjs (6 at once each) may run beside this file, so 15 are in flight at most. CI runs the test files in
// two halves, every second file of the sorted list in one, so a new file can change which of the three share a half.
const PAR = 3;
selfTestsAtOnce(PAR);
const base = lazy(() => launch('baseline', [['#!/usr/bin/env bash\n', '#!/usr/bin/env bash\n']]));

// d8-g1 G1a (PLAN-l11-g1a-v2 T7), MD8-*: >= 1 per row 113-121 plus one per guard that only one case of a row sees. The rows from
// 122 on that some of them redden too are G1b's: a bad binary or listing accepted, or stderr printed, shows in RE1-RE14 as well.
// Rows and reasons were declared before the first run (.handoff/w1227/d8-g1/evidence/g1a-b1/mutants.py; MD8-OUT,
// MD8-SPAWN, MD8-ERR1 and MD8-ERR2 here). All demand exact rows; 5th field = [row, regex] or a list of them, the text that row FAILs
// with. A row FAILs with `[<args>: <exit>|<VERDICT>|<spawns>|<d8 spawns>|<mktemp>|<left in TMPDIR>|<--out tree> <output>]`
// per missed case. D8_RUN = a case that must be refused and went through: the identity run, --help and 5 runs of the fake d8 on
// the driver with 3 young GCs.
const D8_RUN = '1\\|VERDICT NONZERO\\|7\\|7\\|1\\|0\\| allocation-diff  d8 ';
const d8Thru = (args) => new RegExp(args + ': ' + D8_RUN);
const D8_EQ = '[[ "$D8_BIN" != *=* ]] || die "d8 binary: an = is not allowed';
const D8_ONE = '[[ $n -eq 1 ]] || die "d8 binary: $D8_CFG';
const D8_IDL = String.raw`2>/dev/null | tr '\000' '?' && printf x) || die "cannot run the d8 identity`;
const D8_IDE = String.raw`0 0 CTL 0 1\n$'`;
// the counter condition and the second-window rule of GC_AWK
const D8_CR = 'st == 3 && index($0, "c:V8.GCScavenger.ScavengeMain") > 0';
const D8_WIN2 = 'd8 && st == 3 && (index($0, "@@LITE-MARK start") > 0 || index($0, "@@LITE-MARK end") > 0) { x("a @@LITE-MARK start or end line after @@LITE-MARK gcn") }\n';
const D8M = [
    ['MD8-X', [113], '--node with --d8 accepted',
        [['  [[ "$GOTOPT" != *" --node "* ]] || die "--node and --d8 are exclusive (--d8 runs no node)"\n', '']],
        [113, d8Thru(String.raw`\[-- --node=\S+ --d8=\S+ --zero \S+`)]],
    ['MD8-X2', [113], '--ablate with --d8 accepted',
        [['  [[ "$GOTOPT" != *" --ablate "* ]] || die "--ablate and --d8 are exclusive (--ablate is node-only)"\n', '']],
        [113, /\[-- --ablate --no-opt --d8=\S+ \S+: 0\|VERDICT SAME\|12\|12\|1\|0\| allocation-diff  d8 /]],
    ['MD8-OPT', [114], '--d8 missing from OPTS (no hint)',
        [['--help --ablate --d8"\n', '--help --ablate"\n']],
        [114, /unknown option --d \(see --help\)/]],
    ['MD8-RES', [115], 'the = check of the d8 path dropped',
        [[D8_EQ, D8_EQ.replace('[[ "$D8_BIN" != *=* ]]', ':')]],
        [115, /a=b\/d8 --zero \S+: 2\|VERDICT NO-VERDICT\|0\|0\|0\|0\| allocation-diff: cannot run the d8 identity check: D\/d8\/a=b\/d8/]],
    ['MD8-SLASH', [115], 'the "is not a file on PATH" check of d8 dropped',
        [['[[ "$D8_RES" == */* ]] || die', ': || die']],
        [115, /--d8 cd --zero \S+: \S+ NO-VERDICT\|0\|0\|0\|0\| allocation-diff: d8 binary is not an executable file: cd/]],
    ['MD8-FX', [115], 'the -f -x check of the d8 path dropped',
        [['[[ -f "$D8_RES" && -x "$D8_RES" ]] || die', ': || die']],
        [115, /\/noexec\/d8 --zero \S+: \S+ NO-VERDICT\|0\|0\|0\|0\| allocation-diff: cannot run the d8 identity/]],
    ['MD8-DASH', [115], 'a d8 directory named - not made ./-',
        [['; [[ "$D8_DIR" != - ]] || D8_DIR=./-\n', '\n']],
        [115, /--d8=-\/d8 --zero \S+: 2\|VERDICT NO-VERDICT\|0\|0\|0\|0\| allocation-diff: d8 binary/]],
    ['MD8-EF', [115], 'the -ef re-check of the resolved d8 path dropped',
        [['[[ "$D8_BIN" -ef "$D8_RES" ]] || die', ': || die']],
        [115, /\/sl\/\.\.\/d8 --zero \S+: \S+ NO-VERDICT\|0\|0\|0\|0\| allocation-diff: d8 binary: no readable/]],
    ['MD8-LF', [115], 'the newline check of the resolved d8 path dropped',
        [[String.raw`[[ "$D8_BIN" != *$'\n'* ]] || die`, ': || die']],
        [115, /NO-VERDICT\|0\|0\|0\|0\| allocation-diff: --d8 \(resolved\): a newline/]],
    ['MD8-CR', [115], 'the CR check of the resolved d8 path dropped (the config refusal echoes it)',
        [['nl_refuse "--d8 (resolved)" "$D8_BIN"', ':']],
        [115, /no readable v8_build_config\.json [^\]]*\/c\r\//]],
    ['MD8-RAW', [115], 'the raw --d8 value not checked for a newline / CR',
        [['nl_refuse "--d8" "$D8_BIN"\n', '']],
        [115, /d8 binary is not an executable file: D\/d8\/ok\/d8\nVERDICT SAME/]],
    ['MD8-CFG', [116], 'two config tokens accepted',
        [[D8_ONE, D8_ONE.replace('-eq', '-ge')]],
        [116, d8Thru(String.raw`/two/d8 --zero \S+`)]],
    ['MD8-CFG0', [116, 142], 'a config with no token accepted',
        [[D8_ONE, D8_ONE.replace('-eq', '-le')]],
        [116, d8Thru(String.raw`/false/d8 --zero \S+`)]],
    ['MD8-NUL', [116], 'the NUL size check of the config dropped',
        [['[[ "${#c}" == "$sz" ]] || die "d8 binary', '[[ -n "$sz" ]] || die "d8 binary']],
        [116, d8Thru(String.raw`/nul/d8 --zero \S+`)]],
    ['MD8-LNK', [116], 'a symlinked config accepted',
        [[' && ! -L "$D8_CFG"', '']],
        [116, d8Thru(String.raw`/lnk/d8 --zero \S+`)]],
    ['MD8-ID', [117, 142], 'any Smi vector accepted',
        [[String.raw`([0-9.]+) 1 0 1 0 0 CTL 0 1\n$`, String.raw`([0-9.]+) [01] [01] [01] [01] [01] CTL 0 1\n$`]],
        [117, d8Thru(String.raw`FAKE_ID=32 -- --d8=\S+ --zero \S+`)]],
    ['MD8-CTL', [117], 'the control bits of the identity line not judged',
        [[D8_IDE, D8_IDE.replace('0 1', '[01] [01]')]],
        [117, d8Thru(String.raw`FAKE_ID=ctl -- \S+ --zero \S+`)]],
    ['MD8-VER', [117], 'any version text accepted in the identity line',
        [["ID_RE=$'^PCID ([0-9.]+) ", "ID_RE=$'^PCID ([^ ]+) "]],
        [117, d8Thru(String.raw`FAKE_ID=ver -- \S+ --zero \S+`)]],
    ['MD8-TAIL', [117], 'trailing newlines of the identity output not judged',
        [[D8_IDL, D8_IDL.replace('printf x', 'printf ""')], [String.raw`CTL 0 1\n$`, 'CTL 0 1$']],
        [117, d8Thru(String.raw`FAKE_ID=empty2 -- \S+ --zero \S+`)]],
    ['MD8-IDNUL', [117], 'a NUL byte in the identity output dropped',
        [[D8_IDL, D8_IDL.replace(String.raw`tr '\000' '?'`, String.raw`tr -d '\000'`)]],
        [117, d8Thru(String.raw`FAKE_ID=nul -- \S+ --zero \S+`)]],
    ['MD8-IDRC', [117], 'the exit of the identity run ignored',
        [[D8_IDL, D8_IDL.replace('&& printf x) ||', '; printf x) ||')]],
        [117, d8Thru(String.raw`FAKE_ID=rc -- \S+ --zero \S+`)]],
    ['MD8-OUT', [117, 143], '--out DIR made before the identity run is judged',
        [['  # the identity run stands in for --version.', '  [[ -z "$OUT" ]] || mkdir -p "$OUT"\n  # the identity run stands in for --version.']],
        [117, /FAKE_ID=32 -- \S+ --out \S+ --zero \S+: 2\|VERDICT NO-VERDICT\|1\|1\|0\|0\|tree /]],
    ['MD8-HELP', [118], 'two Options: lines accepted',
        [['[[ "$n" == 1 ]] || die "$1 --help prints', '[[ "$n" -ge 1 ]] || die "$1 --help prints']],
        [118, d8Thru(String.raw`FAKE_HELP=two -- \S+ --zero \S+`)]],
    ['MD8-HRC', [118, 142], 'the exit of d8 --help ignored',
        [['[[ $rc -eq 0 ]] || die "cannot run $1 --help"', ':']],
        [118, d8Thru(String.raw`FAKE_HELP=rc -- \S+ --zero \S+`)]],
    ['MD8-H0', [118], 'an empty d8 flag listing accepted',
        [['[[ -n "$rows" ]] || die "$1 --help lists', ': || die "$1 --help lists']],
        [118, d8Thru(String.raw`FAKE_HELP=empty -- \S+ --zero \S+`)]],
    ['MD8-ISO', [118], "d8's own options above Options: read as V8 flags",
        [["awk 'f { print } $0 == \"Options:\"", "awk '{ print } $0 == \"Options:\""]],
        [118, d8Thru(String.raw`--v8-flags=--expose-gc --isolate --zero \S+`)]],
    ['MD8-V1', [118], 'only the first --v8-flags token judged on the d8 listing',
        [['    v8fl_ok "$f" || die "--v8-flags must not set $f: only V8 tuning flags of this d8', '    v8fl_ok "${V8_EXTRA[0]}" || die "--v8-flags must not set $f: only V8 tuning flags of this d8']],
        [118, d8Thru(String.raw`--v8-flags=--expose-gc --trace-osr --zero \S+`)]],
    ['MD8-ARM', [119], '--minor-ms with --d8 accepted',
        [['      *minor-ms*) die', '      *no-such-arm*) die']],
        [119, d8Thru(String.raw`--v8-flags=--expose-gc --minor-ms --zero \S+`)]],
    ['MD8-DUMP', [119], 'the *dump-counters* refusal dropped (the d8 listing refuses it, 2 spawns late)',
        [['      *dump-counters*) die', '      *no-such-arm*) die']],
        [119, /--v8-flags=--dump-counters --zero \S+: 2\|VERDICT NO-VERDICT\|2\|2\|0\|0\| allocation-diff: --v8-flags must not set --dump-counters: only/]],
    ['MD8-US', [119], '_ not read as - in the two d8 arms',
        [['case "${f//_/-}" in\n      *minor-ms*)', 'case "$f" in\n      *minor-ms*)']],
        [119, d8Thru(String.raw`--v8-flags=--expose-gc --minor_ms --zero \S+`)]],
    ['MD8-NODE', [120], 'env NODE judged in d8 mode',
        [['  NODE_BIN=""   # no node is', '  :   # no node is']],
        [120, /#2\|VERDICT NO-VERDICT\|0\|\|/]],
    ['MD8-SPAWN', [120], 'the node of env NODE run once in d8 mode, its output unused',
        [['  NODE_BIN=""   # no node is', '  [[ ! -x "${NODE:-}" ]] || "$NODE" --version >/dev/null; NODE_BIN=""   # no node is']],
        [120, /#0\|VERDICT SAME\|7\|--version\/d8 --allow-natives-syntax -e SRC\/d8 --help\/d8 --expose-gc /]],
    ['MD8-MK', [117, 118, 119, 120, 142, 143], 'the identity source written to a temp file that stays',
        [['-e "$(pcid_js)" 2>/dev/null', '-e "$(m=$(mktemp "$TMPDIR/allocation-diff.XXXXXX"); pcid_js >"$m"; cat "$m")" 2>/dev/null']],
        [117, /FAKE_ID=32 -- \S+ --zero \S+: 2\|VERDICT NO-VERDICT\|1\|1\|1\|1\|/]],
    ['MD8-ERR1', [117, 118, 120, 133, 134, 135, 136, 137, 138, 139, 140, 141, 143, 144, 145, 146], 'the stderr of the identity run printed',
        [['-e "$(pcid_js)" 2>/dev/null |', '-e "$(pcid_js)" |']],
        [117, /FAKE_ID=32 -- \S+ --zero \S+: 2\|VERDICT SAME,VERDICT NO-VERDICT\|1\|1\|0\|0\| VERDICT SAME\n/]],
    ['MD8-ERR2', [118, 120, 133, 134, 135, 136, 137, 138, 139, 140, 141, 143, 144, 145, 146], 'the stderr of d8 --help printed',
        [['raw=$(env -u NODE_OPTIONS "$1" --help 2>/dev/null) || rc=$?', 'raw=$(env -u NODE_OPTIONS "$1" --help) || rc=$?']],
        [118, /FAKE_HELP=rc -- \S+ --zero \S+: 2\|VERDICT SAME,VERDICT NO-VERDICT\|2\|2\|0\|0\| VERDICT SAME\n/]],
    ['MD8-PCID', [121], 'one digit of pcid_js changed',
        [['b(%IsSmi(1073741823))', 'b(%IsSmi(1073741822))']],
        [121, /D8-PCID .*: (?!dd25dbe4)[0-9a-f]{64}\|576/]],
    // d8-g1 G1b: the rows 122-146, the smallest pool that names a reason for each of them, plus those its reviews asked for (M-NODEW,
    // M-WIN2D8, R-W0, R-MM, R-SHORT). Edits, rows and reasons were declared before the runs of B1b (.handoff/w1230/d8-g1b/evidence/b1b/b1b.list.py,
    // its ids; M-NODEW: reviews/REVIEW-B2.md N4; M-FD3: d8-fd3); row 146 was added to four lists in B2 before its run. Records in a reason: C = d8's own counter, W = the young lines of
    // the run, G = GC lines before the fence, after `end`, after the fence.
    ['M-F14', [122], 'one digit of fence_js changed',
        [['for (var i = 0; i < 131072;', 'for (var i = 0; i < 131073;']],
        [122, /F14 .*: (?!c6ac7aff)[0-9a-f]{64}\|382/]],
    ['M-WGCN', [123, 125, 126, 127, 128, 129, 130, 131, 132, 133, 134, 135, 137, 138, 140, 141, 142, 144, 146], 'W stops at the fence (= the young part of g)',
        [['  w += yg; if (st == 3) next', '  if (st == 3) next; w += yg']],
        [123, /: (Y Scavenge;){3}C 8;W 6;G 6 1 2;/]],
    ['M-NODEC', [124], 'the counter rule without the d8 gate',
        [[`d8 && ${D8_CR}`, D8_CR]],
        [124, /: (Y Scavenge;){3}X c:V8\.GCScavenger\.ScavengeMain given twice after @@LITE-MARK gcn;G 6 1 3;/]],
    ['M-NODEW', [1, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 86, 87, 88, 89, 90, 91, 92, 124, 130], 'W printed without the d8 gate',
        [['  if (d8) print "W "', '  print "W "']],
        [124, /: (Y Scavenge;){3}W 6;G 6 1 3;/]],
    ['M-YOUNG', [125, 141, 142], 'W counts every GC kind',
        [['  w += yg; if (st == 3) next', '  w++; if (st == 3) next']],
        [[125, /: C 3;W 4;G 2 1 2;/], [141, /1 GC line in run 1 the guard did not count \(guard count 3, trace 4\)/]]],
    ['M-ONECNT', [126, 139, 142], 'C taken from the first counter line, a second one not seen',
        [[`d8 && ${D8_CR}`, `d8 && !cn && ${D8_CR}`]],
        [[126, /: (Y Scavenge;){3}C 8;W 8;G 6 1 2;#(Y Scavenge;){3}C 6;/], [139, /0\|VERDICT ZERO\|4\|  ZERO -- /]]],
    ['M-CANON', [127], 'any counter value accepted',
        [[String.raw` if ($0 ~ /^c:V8\.GCScavenger\.ScavengeMain +(0|[1-9][0-9]*)$/ && length($2) <= 9) cv = $2`, ' cv = $2']],
        [127, /: #(Y Scavenge;){3}C 016;W 8;G 6 1 2;/]],
    ['M-WNOC', [128, 129, 131, 136], 'W printed only when a counter line was seen',
        [['  if (d8) print "W "', '  if (d8 && cn) print "W "']],
        [128, /: (Y Scavenge;){3}G 6 1 2;#/]],
    ['M-STATE', [129], 'a counter line read in every state',
        [[`d8 && ${D8_CR}`, `d8 && ${D8_CR.replace('st == 3 && ', '')}`]],
        [129, /: (Y Scavenge;){3}X c:V8\.GCScavenger\.ScavengeMain given twice/]],
    ['M-WIN2', [130, 132], 'a second window after the fence not seen',
        [[D8_WIN2, '']],
        [130, /: (Y Scavenge;){3}C 9;W 9;G 6 1 3;#(Y Scavenge;){3}G 6 1 3;$/]],
    ['M-WIN2D8', [11, 92, 130], 'the second-window rule without its d8 gate',
        [[D8_WIN2, D8_WIN2.replace('d8 && ', '')]],
        [130, /#(Y Scavenge;){3}(X a @@LITE-MARK start or end line after @@LITE-MARK gcn;){2}G 6 1 3;$/]],
    ['R-W0', [131], 'W printed without + 0 (empty when no young line)',
        [['print "W " (w + 0)', 'print "W " w']],
        [131, /: W ;G 0 0 0;#W 1;G 0 0 1;/]],
    ['R-MM', [131], 'W without Minor Mark-Sweep',
        [['  w += yg; if', '  w += (k == "Scavenge"); if']],
        [131, /: W 0;G 0 0 0;#W 0;G 0 0 1;/]],
    ['X-EXACT', [132], 'the second-window rule sees whole-line markers only',
        [['(index($0, "@@LITE-MARK start") > 0 || index($0, "@@LITE-MARK end") > 0) { x("a @@', '($0 == "@@LITE-MARK start" || $0 == "@@LITE-MARK end") { x("a @@']],
        [132, /: (Y Scavenge;){3}C 8;W 8;G 6 1 2;$/]],
    ['M-NODUMP', [120, 133], '--dump-counters not passed',
        [['"${TRACE_FLAGS[@]}" --dump-counters \\\n', '"${TRACE_FLAGS[@]}" \\\n']],
        [[120, /pretenuring \.\/driver\.js <T>\/fence\.js\//], [133, /pretenuring \.\/driver\.js <T>\/fence\.js\//]]],
    ['M-SFXV', [134, 135, 141], 'the ZERO and SAME lines without the V8 version',
        [['D8_ON=" on a pointer-compressed V8 $D8_VER"', 'D8_ON=" on a pointer-compressed V8"']],
        [[134, /on a pointer-compressed V8\/\/VERDICT ZERO/], [135, /on a pointer-compressed V8\/\/VERDICT SAME/]]],
    ['M-NOCNT', [136, 142], 'no counter line read as the count 3',
        [['RUN_CNT=${BASH_REMATCH[1]}; RUN_DLT=0; fi', 'RUN_CNT=${BASH_REMATCH[1]}; RUN_DLT=0; else RUN_CNT=3; RUN_DLT=0; fi']],
        [[136, /0\|VERDICT ZERO\|4\|  ZERO -- /], [142, /: {2}0 0 1 0 2 /]]],
    ['M-REFG', [133, 134, 135, 137, 138, 140, 141, 142, 144, 145, 146], 'C judged against the G record (the W line of judge dropped)',
        [['    if [[ $D8 == 1 ]]; then if [[ $\'\\n\'"${JREC[$i]}" =~ $W_RE ]]; then jg[i]=${BASH_REMATCH[1]}; else JWHY="unparseable --trace-gc output in run $((i + 1)): no W record"; return 0; fi; fi\n', '']],
        [[137, /0\|VERDICT ZERO\|4\|  ZERO -- /], [140, /0\|VERDICT ZERO\|4\|  ZERO -- /]]],
    ['M-D8DLT', [138, 146], 'RUN_DLT = 9 in d8 mode (a window match)',
        [['RUN_CNT=${BASH_REMATCH[1]}; RUN_DLT=0; fi', 'RUN_CNT=${BASH_REMATCH[1]}; RUN_DLT=9; fi']],
        [138, /0\|VERDICT ZERO\|4\|  ZERO -- /]],
    ['R-SHORT', [120, 133, 134, 135, 137, 138, 140, 141, 142, 144, 145, 146], 'the counter looked up by a cut name (the table has ScavengeRoots too)',
        [[D8_CR, D8_CR.replace('ScavengeMain', 'Scaveng')]],
        [120, /#2\|VERDICT NO-VERDICT\|6\|.*\|ok no x4\|/]],
    ['M-OUTEARLY', [143], '--out DIR made right after the d8 --v8-flags loop, before the last refusal',
        [['dump or take a file or path, are refused)"\n  done\nelse\n', 'dump or take a file or path, are refused)"\n  done\n  if [[ -n "$OUT" ]]; then mkdir -p -- "$OUT"; fi\nelse\n']],
        [143, /: 2\|VERDICT NO-VERDICT\|2\|1\|made$/]],
    ['R-ERR', [144], "d8's stderr sent into the trace",
        [['"$T/fence.js" 2>"$4" 3>&- )', '"$T/fence.js" 2>&1 3>&- )']],
        [144, /: 0\|VERDICT ZERO\|4\|run\.1\.txt run\.2\.txt \|\|1\|$/]],
    ['M-FD3', [120, 133], 'fd 3 open in a d8 run',
        [['"$T/fence.js" 2>"$4" 3>&- )', '"$T/fence.js" 2>"$4" 3>/dev/null )']],
        [[120, /#0\|VERDICT SAME\|6\|.*\|ok yes x4\|1\|0\|1\|same/], [133, /\|ok yes x6\|1#1\|VERDICT NONZERO\|4\|.*\|ok yes x2\|1$/]]],
    ['M-WLAX', [145], 'any digits (and a tail) accepted as W',
        [["W_RE=$'\\nW (0|[1-9][0-9]{0,8})\\nG '", "W_RE=$'\\nW ([0-9]+)'"]],
        [145, /no W record#0\|VERDICT ZERO\|4\|  ZERO -- [^#]*#0\|VERDICT ZERO\|4\|/]],
    ['V-IDX', [146], 'W of run 1 read for every run',
        [['"${JREC[$i]}" =~ $W_RE', '"${JREC[0]}" =~ $W_RE']],
        [146, /0\|VERDICT ZERO\|4\|/]],
];

// Row I starts its own mutant and the next PAR - 1 (and the baseline), so the pool stays full, a --test-name-pattern run of a
// few mutants starts few, and one that selects no kill row starts none.
const KILLS = [];
function kill(i) {
    base();
    for (let k = i; k < Math.min(i + PAR, D8M.length); k++) {
        if (KILLS[k]) continue;
        KILLS[k] = launch(D8M[k][0], D8M[k][3]);
        KILLS[k].catch(() => {});
    }
    return KILLS[i];
}

test(`allocation-diff --d8 mutant table: 61 mutants, ids unique, exact rows and a reason each, every edit matches exactly once in allocation-diff.sh, every self-test row ${D8_FROM}-${C} is red for a named reason in >= 1 mutant`, () => {
    assert.equal(D8M.length, 61);
    assert.equal(new Set(D8M.map((m) => m[0])).size, D8M.length, 'mutant ids are unique');
    const named = new Set();   // the rows with a reason
    for (const [name, rows, , edits, why] of D8M) {
        assert.ok(rows.some((n) => n >= D8_FROM) && new Set(rows).size === rows.length, `${name}: rows ${rows.join(',')}`);
        for (const n of rows) assert.ok(Number.isInteger(n) && n >= 1 && n <= C, `${name}: row ${n}`);
        assert.ok(reasonsOf(why).length > 0, `${name}: no reason`);
        for (const [n, re] of reasonsOf(why)) { assert.ok(rows.includes(n) && re instanceof RegExp && !re.test(''), `${name}: the reason of row ${n}`); named.add(n); }
        assert.ok(edits.length > 0, `${name}: no edit`);
        for (const [from, to] of edits) {
            assert.notEqual(from, to, `${name}: a no-op edit`);
            const n = count(SRC, from);
            assert.equal(n, 1, `${name}: anchor matched ${n} times: ${JSON.stringify(from).slice(0, 120)}`);
        }
    }
    for (let n = D8_FROM; n <= C; n++) assert.ok(named.has(n), `row ${n} "${ROW[n]}" has no mutant with a reason for it`);
});

// the judge itself, on canned self-test outputs: what each check of judgeKill and judgeRevert refuses. No self-test is started.
test('allocation-diff-kill.mjs judgeKill / judgeRevert on canned outputs: a kill is accepted, everything that is no kill is refused, each by its own check', () => {
    const fail = (n, got) => `FAIL ${ROW[n]} x: ${got}\n  want: 0|VERDICT ZERO`;
    const out = (reds, sum = `self-test: ${reds.length} check(s) FAILED`) => ['ok ' + ROW[1], ...reds, sum, ''].join('\n');
    const run = (stdout, status = 1, left = []) => ({ status, stdout, stderr: '', left });
    const red = run(out([fail(137, '1|bad'), fail(140, '2|worse\n  second line')]));
    const green = run(`ok ${ROW[1]}\nself-test: 1 check(s) ok\n`, 0);
    const why = [[137, /1\|bad$/], [140, /worse\n {2}second line$/]];
    judgeKill('J', red, [137, 140], true, why);
    judgeKill('J', red, [137, 140], true, why[0]);
    judgeKill('J', red, [137], false);   // not exact: another red row and no reason are fine
    judgeRevert('J', green, [137, 140]);
    const refused = (label, text, f) => assert.throws(f, (e) => e instanceof assert.AssertionError && e.message.includes(text), label);
    refused('a green run', 'mutant J survived', () => judgeKill('J', green, [137, 140], true, why));
    refused('exit 2', 'mutant J survived', () => judgeKill('J', run(red.stdout, 2), [137, 140], true, why));
    refused('no summary line (the self-test broke off)', 'check\\(s\\) FAILED', () => judgeKill('J', run(out([fail(137, '1|bad'), fail(140, 'worse')], '')), [137, 140], true));
    refused('a designed row is green', 'expected row 138', () => judgeKill('J', red, [137, 138], true));
    refused('a red row that is not designed', 'red on rows other than 137', () => judgeKill('J', red, [137], true));
    refused('a temp dir left', 'left in TMPDIR: allocation-diff.x', () => judgeKill('J', run(red.stdout, 1, ['allocation-diff.x']), [137, 140], true));
    refused('another reason', 'row 137 is red for another reason', () => judgeKill('J', red, [137, 140], true, [137, /2\|bad/]));
    refused('the second reason of a list', 'row 140 is red for another reason', () => judgeKill('J', red, [137, 140], true, [why[0], [140, /bad/]]));
    refused('a reason that only the want line has', 'row 137 is red for another reason', () => judgeKill('J', red, [137, 140], true, [137, /VERDICT ZERO/]));
    refused('a revert baseline that is a kill itself', 'the kill assertion passes with no mutation', () => judgeRevert('J', red, [137, 140]));
});

D8M.forEach(([name, rows, desc, , why], i) => {
    test(`allocation-diff --self-test MUST FAIL on mutant ${name} (${desc}) at row(s) ${rows.join(',')}`, { skip }, async () => {
        judgeKill(name, await kill(i), rows, true, why);
    });
    test(`allocation-diff mutant ${name}: revert check (the unmutated copy fails the same kill assertion)`, { skip }, async () => {
        judgeRevert(name, await base(), rows);
    });
});

test(`allocation-diff --d8 mutants: the unmutated copy, the baseline of the revert checks, passes all ${C} checks and leaves TMPDIR empty`, { skip }, async () => {
    const r = await base();
    assertGreen(r);
    assertClean(r);
    for (let n = D8_FROM; n <= C; n++) assert.ok(okLines(r.stdout)[n - 1].startsWith('ok ' + ROW[n]), `row ${n}`);
});
