// test/allocation-diff-d8.test.mjs -- the mutants of the --d8 rows (113-121) of `allocation-diff.sh --self-test`, in a file and
// a pool of their own: with them test/allocation-diff.test.mjs was projected to need about as long as the per-file limit
// (--test-timeout, which node 22 applies to a whole file). Row labels, row count, runner and judge are the ones of that
// file (both take them from allocation-diff-kill.mjs).
// Each mutant is ONE set of exact-once edits on a temp copy of the built root; its self-test must exit 1 with exactly the
// designed rows red, the named row for the declared reason; its revert row reruns the kill assertion on the unmutated copy.
// The other --d8 rows (the self-test count, "without --d8 = 1.8.0", "the first 112 ok lines") are in allocation-diff.test.mjs.
// TIER: DETERMINISTIC (no V8 spawn: the self-test runs its own fake node and fake d8).
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { C, D8_FROM, skip, SRC, ROW, count, okLines, selfTestsAtOnce, launch, lazy, assertGreen, assertClean, judgeKill,
    judgeRevert } from './allocation-diff-kill.mjs';

// self-tests in flight at once: one per core of the smallest CI runner (macOS, 3 cores). CI runs the test files
// in two halves, and allocation-diff.test.mjs (6 at once) is in the other one now. In a run of the whole suite, or if a new file
// moves both into one half, 9 are in flight at most.
const PAR = 3;
selfTestsAtOnce(PAR);
const base = lazy(() => launch('baseline', [['#!/usr/bin/env bash\n', '#!/usr/bin/env bash\n']]));

// d8-g1 G1a (PLAN-l11-g1a-v2 T7): the --d8 mutants, >= 1 per row 113-121 plus one per guard that only one case of a row sees.
// Rows and reasons were declared before the first run (.handoff/w1227/d8-g1/evidence/g1a-b1/mutants.py; MD8-OUT,
// MD8-SPAWN, MD8-ERR1 and MD8-ERR2 here). All demand exact rows; 5th field = [row, regex], the text that row FAILs
// with. A row FAILs with `[<args>: <exit>|<VERDICT>|<spawns>|<d8 spawns>|<mktemp>|<left in TMPDIR>|<--out tree> <output>]`
// per missed case. D8_STUB = a case that must be refused and went through: identity run, --help, then the last line of d8 mode.
const D8_STUB = '2\\|VERDICT NO-VERDICT\\|2\\|2\\|0\\|0\\| allocation-diff: --d8: no measured run';
const d8Thru = (args) => new RegExp(args + ': ' + D8_STUB);
const D8_EQ = '[[ "$D8_BIN" != *=* ]] || die "d8 binary: an = is not allowed';
const D8_ONE = '[[ $n -eq 1 ]] || die "d8 binary: $D8_CFG';
const D8_IDL = String.raw`2>/dev/null | tr '\000' '?' && printf x) || die "cannot run the d8 identity`;
const D8_IDE = String.raw`0 0 CTL 0 1\n$'`;
const D8M = [
    ['MD8-X', [113], '--node with --d8 accepted',
        [['  [[ "$GOTOPT" != *" --node "* ]] || die "--node and --d8 are exclusive (--d8 runs no node)"\n', '']],
        [113, d8Thru(String.raw`\[-- --node=\S+ --d8=\S+ --zero \S+`)]],
    ['MD8-X2', [113], '--ablate with --d8 accepted',
        [['  [[ "$GOTOPT" != *" --ablate "* ]] || die "--ablate and --d8 are exclusive (--ablate is node-only)"\n', '']],
        [113, d8Thru(String.raw`\[-- --ablate --no-opt --d8=\S+ \S+`)]],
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
    ['MD8-CFG0', [116], 'a config with no token accepted',
        [[D8_ONE, D8_ONE.replace('-eq', '-le')]],
        [116, d8Thru(String.raw`/false/d8 --zero \S+`)]],
    ['MD8-NUL', [116], 'the NUL size check of the config dropped',
        [['[[ "${#c}" == "$sz" ]] || die "d8 binary', '[[ -n "$sz" ]] || die "d8 binary']],
        [116, d8Thru(String.raw`/nul/d8 --zero \S+`)]],
    ['MD8-LNK', [116], 'a symlinked config accepted',
        [[' && ! -L "$D8_CFG"', '']],
        [116, d8Thru(String.raw`/lnk/d8 --zero \S+`)]],
    ['MD8-ID', [117], 'any Smi vector accepted',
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
    ['MD8-OUT', [117], '--out DIR made before the identity run is judged',
        [['  # the identity run stands in for --version.', '  [[ -z "$OUT" ]] || mkdir -p "$OUT"\n  # the identity run stands in for --version.']],
        [117, /FAKE_ID=32 -- \S+ --out \S+ --zero \S+: 2\|VERDICT NO-VERDICT\|1\|1\|0\|0\|tree /]],
    ['MD8-HELP', [118], 'two Options: lines accepted',
        [['[[ "$n" == 1 ]] || die "$1 --help prints', '[[ "$n" -ge 1 ]] || die "$1 --help prints']],
        [118, d8Thru(String.raw`FAKE_HELP=two -- \S+ --zero \S+`)]],
    ['MD8-HRC', [118], 'the exit of d8 --help ignored',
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
        [120, /--v8-flags \/ --out \/ --node: a newline is not allowed/]],
    ['MD8-SPAWN', [120], 'the node of env NODE run once in d8 mode, its output unused',
        [['  NODE_BIN=""   # no node is', '  [[ ! -x "${NODE:-}" ]] || "$NODE" --version >/dev/null; NODE_BIN=""   # no node is']],
        [120, /#2\|VERDICT NO-VERDICT\|3\|--version\/d8 --allow-natives-syntax -e SRC\/d8 --help\/\|0\|0\|/]],
    ['MD8-MK', [117, 118, 119, 120], 'the identity source written to a temp file that stays',
        [['-e "$(pcid_js)" 2>/dev/null', '-e "$(m=$(mktemp "$TMPDIR/allocation-diff.XXXXXX"); pcid_js >"$m"; cat "$m")" 2>/dev/null']],
        [117, /FAKE_ID=32 -- \S+ --zero \S+: 2\|VERDICT NO-VERDICT\|1\|1\|1\|1\|/]],
    ['MD8-ERR1', [117, 118, 120], 'the stderr of the identity run printed',
        [['-e "$(pcid_js)" 2>/dev/null |', '-e "$(pcid_js)" |']],
        [117, /FAKE_ID=32 -- \S+ --zero \S+: 2\|VERDICT SAME,VERDICT NO-VERDICT\|1\|1\|0\|0\| VERDICT SAME\n/]],
    ['MD8-ERR2', [118, 120], 'the stderr of d8 --help printed',
        [['raw=$(env -u NODE_OPTIONS "$1" --help 2>/dev/null) || rc=$?', 'raw=$(env -u NODE_OPTIONS "$1" --help) || rc=$?']],
        [118, /FAKE_HELP=rc -- \S+ --zero \S+: 2\|VERDICT SAME,VERDICT NO-VERDICT\|2\|2\|0\|0\| VERDICT SAME\n/]],
    ['MD8-PCID', [121], 'one digit of pcid_js changed',
        [['b(%IsSmi(1073741823))', 'b(%IsSmi(1073741822))']],
        [121, /D8-PCID .*: (?!dd25dbe4)[0-9a-f]{64}\|576/]],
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

test(`allocation-diff --d8 mutant table: 36 mutants, ids MD8-* and unique, exact rows and a reason each, every edit matches exactly once in allocation-diff.sh, every self-test row ${D8_FROM}-${C} designed by >= 1 mutant`, () => {
    assert.equal(D8M.length, 36);
    assert.equal(new Set(D8M.map((m) => m[0])).size, D8M.length, 'mutant ids are unique');
    const designed = new Set();
    for (const [name, rows, , edits, why] of D8M) {
        assert.match(name, /^MD8-/);
        assert.ok(rows.length > 0 && new Set(rows).size === rows.length, `${name}: rows ${rows.join(',')}`);
        for (const n of rows) { assert.ok(Number.isInteger(n) && n >= D8_FROM && n <= C, `${name}: row ${n}`); designed.add(n); }
        assert.ok(rows.includes(why[0]) && why[1] instanceof RegExp && !why[1].test(''), `${name}: a reason`);
        assert.ok(edits.length > 0, `${name}: no edit`);
        for (const [from, to] of edits) {
            assert.notEqual(from, to, `${name}: a no-op edit`);
            const n = count(SRC, from);
            assert.equal(n, 1, `${name}: anchor matched ${n} times: ${JSON.stringify(from).slice(0, 120)}`);
        }
    }
    for (let n = D8_FROM; n <= C; n++) assert.ok(designed.has(n), `row ${n} "${ROW[n]}" is no mutant's designed row`);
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
