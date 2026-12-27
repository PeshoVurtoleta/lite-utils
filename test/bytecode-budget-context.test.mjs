// test/bytecode-budget-context.test.mjs -- L12 G2a B2: fake-node e2e rows of report-mode --context / --slots.
// Oracle: .handoff/l12-g2a/plans/PLAN-G2a-v4.md s2 (exact strings) and s5 (A1-A8, A5', A6) + the hand-counted fixture
// bodies and EXPECT.tsv in test/fixtures/bytecode-budget-context/ (README.md there). Never a copy of an implementation
// run. The rows module runs each config ONCE per script path (cached); every control mutates the root by a one-match
// split / join anchor (count asserted), re-runs the row and asserts the row's OWN problem text (`[run/label]`),
// and that
// the control legs (green) still pass, so a kill for the wrong reason fails.
// Green on the candidate root, red on the frozen root 290f4e80 (BB_CTX_SCRIPT=<frozen root>).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCtxRow, checkLabel, expectOf, labelsOf, ROW_IDS, RF_IDS, FIX } from './bytecode-budget-context-rows.mjs';
import { rec, fileBy, alive, gone } from './pid-identity.mjs';

beforeEach(() => new Promise((r) => setImmediate(r)));   // as test/bytecode-budget.test.mjs:17

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = process.env.BB_CTX_SCRIPT || join(HERE, '..',
    'bytecode-budget.sh');   // env: run against a frozen / candidate root
if (process.env.BB_CTX_SCRIPT) console.log(`# BB_CTX_SCRIPT=${process.env.BB_CTX_SCRIPT}`);
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const OPTS_SKIP = { skip };   // skip = a Windows host only (bash script)
const RUN_IDS = ROW_IDS.filter((id) => !RF_IDS.includes(id));

// ---- A1 refusals (8; G2b: --context --diff is accepted, see bytecode-budget-context-diff.test.mjs) ----
for (const id of RF_IDS) {
    test(`A1 ${id}: refused with the exact stderr, exit 2, 0 spawns, 0 stdout VERDICT`, OPTS_SKIP, () => {
        checkLabel(runCtxRow(SCRIPT, id), id, 'run');
    });
}

// ---- A2 / A2' / A3 / A3b / A4 / A7 / A7b / A8: one test per label (fn) of each run ----
for (const id of RUN_IDS) {
    for (const label of ['run', ...labelsOf(id)].filter((l, i,
        a) => a.indexOf(l) === i && (l !== 'run' || expectOf(id).run))) {
        test(`${id} / ${label}`, OPTS_SKIP, () => { checkLabel(runCtxRow(SCRIPT, id), id, label); });
    }
}

test('EXPECT.tsv census: every run has a `run` row, no row names an unknown run, the fn label count is 85', { skip },
    () => {
    assert.deepEqual(RUN_IDS.filter((id) => !expectOf(id).run), []);
    const ids = readFileSync(join(FIX, 'EXPECT.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'))
        .map((l) => l.split('\t')[0]);
    assert.deepEqual([...new Set(ids)].filter((id) => !ROW_IDS.includes(id)), []);
    assert.equal(RUN_IDS.reduce((n, id) => n + labelsOf(id).length, 0), 85);
});

// ---- A2 superset: mode-on stdout minus the context lines and the NoCell NOTE == mode-off stdout ----
const CTX_LINE = /^  [^[]*\[[0-9]+\/[0-9]+\] /;
const strip = (s) => s.split('\n').filter((l) => !CTX_LINE.test(l) && !l.startsWith('NOTE    NoCell ')).join('\n');
function supersetCheck(script, id) {
    const rr = runCtxRow(script, id);
    const on = rr.res, off = rr.off.res;
    assert.equal(off.status, 0, `[${id}/superset] mode-off exit 0\n${off.stdout}${off.stderr}`);
    assert.equal(on.status, 0, `[${id}/superset] mode-on exit 0\n${on.stdout}${on.stderr}`);
    assert.equal(strip(on.stdout), off.stdout,
        `[${id}/superset] mode-on stdout minus context lines and NoCell NOTE == mode-off`);
    if (rr.reading.out) {
        const a = rr.reading.out, b = rr.off.reading.out;
        assert.deepEqual(Object.keys(a).filter((k) => k !== 'report.txt'),
            Object.keys(b).filter((k) => k !== 'report.txt'),
            `[${id}/superset] the raw/ names are equal`);
        for (const k of Object.keys(a)) if (k !== 'report.txt') assert.equal(a[k], b[k],
            `[${id}/superset] raw bytes of ${k}`);
        assert.equal(a['report.txt'], on.stdout, `[${id}/superset] mode-on report.txt == stdout`);
        assert.equal(b['report.txt'], off.stdout, `[${id}/superset] mode-off report.txt == stdout`);
    }
}
for (const id of ['a2-146', 'a2-124', 'a2-out']) {
    test(`A2 superset ${id}: mode-on stdout minus context lines / NoCell NOTE == mode-off, exit 0 both`, OPTS_SKIP,
        () => supersetCheck(SCRIPT, id));
}
test('A2 superset: the mode-on rows carry at least one context line (the strip is not vacuous)', OPTS_SKIP, () => {
    for (const id of ['a2-146', 'a2-124', 'a2-out']) {
        const on = runCtxRow(SCRIPT, id).res.stdout.split('\n');
        assert.ok(on.some((l) => CTX_LINE.test(l)), `[${id}] no context line in mode-on stdout`);
    }
});

// ---- A5' retention: after each of 10 mode-on cycles (5 REPORTED, 5 NO-VERDICT) the private TMPDIR holds 0
// entries ----
const A5 = ['a3-146', 'a3-slots', 'a3-124', 'a4-noslots', 'a3b-noflag', 'a4-slots', 'a4-r3', 'a7-ver-rc3',
    'a7-scan-awk', 'a8-tab'];
function a5Check(script, id) {
    const rd = runCtxRow(script, id).reading;
    assert.deepEqual(rd.tmpLeft, [],
        `[${id}/tmpLeft] the private TMPDIR holds ${rd.tmpLeft.length} entries after the run`);
}
test('A5-prime retention: 10 mode-on cycles (5 REPORTED, 5 NO-VERDICT) leave 0 entries in the private TMPDIR',
    OPTS_SKIP,
    () => {
    for (const id of A5) a5Check(SCRIPT, id);
    for (const id of A5.slice(0, 5)) assert.equal(runCtxRow(SCRIPT, id).res.status, 0, id + ' is a REPORTED cycle');
    for (const id of A5.slice(5)) assert.equal(runCtxRow(SCRIPT, id).res.status, 2, id + ' is a NO-VERDICT cycle');
});
test('A5-prime retention: every run and the mode-off halves of the pairs leave an empty TMPDIR', OPTS_SKIP, () => {
    for (const id of RUN_IDS) {
        const rr = runCtxRow(SCRIPT, id);
        // not vacuous: a build that refuses --context spawns nothing and trivially leaves an empty TMPDIR
        assert.ok(rr.reading.spawns.length > 0, `[${id}/tmpLeft] the mode-on run spawned nothing`);
        assert.deepEqual(rr.reading.tmpLeft, [], `[${id}/tmpLeft] on`);
        if (rr.off) assert.deepEqual(rr.off.reading.tmpLeft, [], `[${id}/tmpLeft] off`);
    }
});

// ---- A6 conformance: every spawning row: one stdout VERDICT line, last, after a blank line; 0 / 2; none on
// stderr ----
function conformCheck(script, id) {
    const rr = runCtxRow(script, id);
    for (const x of [rr, rr.off].filter(Boolean)) assert.ok(x.reading.conform.ok,
        `[${id}/conform ${x.reading.mode}] ${x.reading.conform.why}\n${x.res.stdout}`);
}
test('A6 conformance: every spawning row ends with one VERDICT line after a blank line (REPORTED 0, NO-VERDICT 2)',
    OPTS_SKIP, () => {
    for (const id of RUN_IDS) conformCheck(SCRIPT, id);
});

// ---- controls: one-match anchors on the root; the row's own text must go red, the control legs stay green ----
const J = {
    J1: '! [[ "$st" =~ $CTX_ST_RE ]]', J2: '[[ $ca != 0 ]]', J3: '[[ $ct != 0 ]]', J4: '[[ "$c" != "$c1" ]]',
    J5: '[[ "$r" == "B "* ]]', J6: '[[ $m != "$n" ]]', J7: '! [[ "$r" =~ $CTX_REC_RE ]]', J8: '[[ "$ls" != "$lens" ]]',
    J9: '[[ $CTX_SHOW == 1 && "$nc" == - || $CTX_SHOW != 1 && "$nc" != - ]]',
};
const M9_OLD = 'ar=$?\n  rm -f -- "$BB_TMP" || true; BB_TMP=""';
const THREE = 'if [[ $CONTEXT == 1 ]]; then ctx_v8ver; fi\nbase_list\nif [[ $CONTEXT == 1 ]]; then ctx_ready; fi';
const L = (run, label) => (s) => checkLabel(runCtxRow(s, run), run, label);
const redNotCap = (e) => e instanceof assert.AssertionError &&
    !/ timed out after \d+ ms \(| spawn error /.test(e.message);
function control(name, from, to, red, green = []) {
    // red: [{ fn: (script) => void, needle: string }]; green: [(script) => void]
    test(`control ${name}`, OPTS_SKIP, () => {
        const src = readFileSync(SCRIPT, 'utf8');
        const n = src.split(from).length - 1;
        assert.equal(n, 1, `control ${name}: anchor must match exactly once, matched ${n}`);
        const dir = mkdtempSync(join(tmpdir(), 'bb-ctxc-'));
        try {
            const p = join(dir, 'mut.sh');
            writeFileSync(p, src.split(from).join(to));
            for (const { fn, needle } of red) {
                assert.throws(() => fn(p), (e) => redNotCap(e) && e.message.includes(needle),
                    `control ${name}: expected red with "${needle}"`);
            }
            for (const g of green) g(p);
        } finally { rmSync(dir, { recursive: true, force: true }); }
    });
}
const sup = (id) => ({ fn: (s) => supersetCheck(s, id), needle: `[${id}/superset]` });
const red = (run, label, needle) => ({ fn: L(run, label), needle: needle || `[${run}/${label}]` });

control('A2 `[[ $CONTEXT == 1 ]] || say ""` -> `say ""` (a context run prints an extra blank line)',
    '[[ $CONTEXT == 1 ]] || say ""', 'say ""',
    [sup('a2-146')]);
control("A2' -p moved after base_list", THREE,
    'base_list\nif [[ $CONTEXT == 1 ]]; then ctx_v8ver; fi\nif [[ $CONTEXT == 1 ]]; then ctx_ready; fi',
    [red('a2-146', 'run', 'argv records (mode on)')]);
control("A2' a context token leaked into a probe", '"./$4" ) >"$BB_TMP"', '"./$4" ${CONTEXT#0} ) >"$BB_TMP"',
    [red('a2-146', 'run', 'argv records (mode on)')]);
control("A2' probe order swapped (fn 2 before fn 1)", 'for fn in "${TARGETS[@]}"; do\n  max=""',
    'for fn in "${TARGETS[1]}" "${TARGETS[0]}"; do\n  max=""',
    [red('a2-146', 'run', 'argv records (mode off)')]);
control('A3 ctx_probe passes cap=1 show=1 fixed (F124 reads nocell as a number)',
    '-v cap="$CTX_CAP" -v show="$CTX_SHOW"', '-v cap=1 -v show=1',
    [red('a3-124', 'c')], [L('a3-146', 'f')]);
control('A3b capability from the baseline scan only (flag row ignored): NOSEEN red, NOFLAG green',
    '"$seen" == 1 || "$tab" == *$\'\\n\'"function-context-cells "*', '"$seen" == 1', [red('a3b-noseen', 'f')],
        [L('a3b-noflag', 'f')]);
control('A3b capability from the flag row only (scan ignored): NOFLAG red, NOSEEN green',
    '"$seen" == 1 || "$tab" == *$\'\\n\'"function-context-cells "*', '"$tab" == *$\'\\n\'"function-context-cells "*',
    [red('a3b-noflag', 'f')], [L('a3b-noseen', 'f')]);
control('A4 J4 off: every moved column reads REPORTED-like (no null-control line)', J.J4, 'false',
    [red('a4-slots', 'n_dist'), red('a4-slots', 'n_frame'), red('a4-slots', 'n_s16'), red('a4-slots', 'n_slot'),
        red('a4-r3', 'n_r3')], [L('a3-146', 'f')]);
control('A4 J4 loop cut to run 2: the --runs 3 row (only run 3 moves) goes red', J.J4,
    '[[ $k -le 2 && "$c" != "$c1" ]]',
    [red('a4-r3', 'n_r3')], [L('a4-slots', 'n_dist')]);
control('A7b a failed baseline ends in ctx_stop (the v3 behaviour): mode-on != mode-off',
    'ctx_resolve "" "$V8FL_TAB" "$CTX_V8"',
    'ctx_stop "baseline failed"', [red('a7b', 'run', 'probe records')]);
test('control A5-prime M9_OLD with the rm dropped leaves >= 1 entry in the private TMPDIR', OPTS_SKIP, () => {
    const src = readFileSync(SCRIPT, 'utf8');
    assert.equal(src.split(M9_OLD).length - 1, 1, 'M9_OLD must match exactly once (D-G2a-18)');
    const dir = mkdtempSync(join(tmpdir(), 'bb-ctxc-'));
    try {
        const p = join(dir, 'mut.sh');
        writeFileSync(p, src.split(M9_OLD).join('ar=$?\n  BB_TMP=""'));
        for (const id of ['a3-146', 'a4-slots']) {
            const left = runCtxRow(p, id).reading.tmpLeft.length;
            assert.ok(left >= 1, `[${id}/tmpLeft] the rm-less mutant must leave >= 1 entries, left ${left}`);
        }
        assert.throws(() => a5Check(p, 'a3-146'), (e) => redNotCap(e) && e.message.includes('[a3-146/tmpLeft]'));
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
control('A6 a context line printed after the verdict line',
    'FINAL=1\ncase "$VERDICT" in WITHIN|REPORTED) exit 0 ;; OVER) exit 1 ;; *) exit 2 ;; esac',
    'say "  f[1/1] late"\nFINAL=1\ncase "$VERDICT" in WITHIN|REPORTED) exit 0 ;; OVER) exit 1 ;; *) exit 2 ;; esac',
    [{ fn: (s) => conformCheck(s, 'a3-146'), needle: '[a3-146/conform on]' }],
    [() => conformCheck(SCRIPT, 'a3-146')]);   // the unmutated root conforms (red on a root without --context)
// A8: each J condition off -> its rows go red (own text), a neighbour row of the same run stays green
const OFF = (name, key, reds, greens) => control(`A8 ${name} off`, J[key], 'false', reds, greens);
// J1 off also loses BASH_REMATCH for J2 / J3, so every row of the run is red: no green leg
OFF('J1', 'J1', [red('a8-146', 'j1_r1'), red('a8-146', 'j1_r2')], []);
control('A8 J1 pattern loosened (no ^)', "CTX_ST_RE='^@ ", "CTX_ST_RE='@ ", [red('a8-146', 'j1_r1'),
    red('a8-146', 'j1_r2')], [L('a8-146', 'j2_r1')]);
OFF('J2', 'J2', [red('a8-146', 'j2_r1'), red('a8-146', 'j2_r2')], [L('a8-146', 'j1_r1')]);
OFF('J3', 'J3', [red('a8-tr1', 'j3_r1'), red('a8-tr2', 'j3_r2')], [L('a8-146', 'j1_r1')]);
OFF('J5', 'J5', [red('a8-146', 'j5_twoctx'), red('a8-146', 'j5_fancy'), red('a8-124', 'j5_nc'), red('a8-nocap',
    'j5_nocap'), red('a8-tab', 't15')],
    [L('a8-146', 'j1_r1')]);
OFF('J6', 'J6', [red('a8-146', 'j6')], [L('a8-146', 'j1_r1')]);
OFF('J7', 'J7', [red('a8-146', 'j7')], [L('a8-146', 'j1_r1')]);
OFF('J8', 'J8', [red('a8-146', 'j8')], [L('a8-146', 'j1_r1')]);
OFF('J9', 'J9', [red('a8-146', 'j9'), red('a8-124', 'j9_z')], [L('a8-146', 'j1_r1')]);
// loops cut: J1-J3 to run 1 (the run-2-only rows go red), J5 / J7 / J9 to record 1 (the n = 2 rows go red)
// (the loop variables k = run and i = record are the plan's spelling in the "run <k>" / "match <i>" texts)
control('A8 J1 loop cut to run 1', J.J1, '[[ $k -eq 1 ]] && ' + J.J1, [red('a8-146', 'j1_r2')], [L('a8-146', 'j1_r1')]);
control('A8 J2 loop cut to run 1', J.J2, '[[ $k -eq 1 ]] && ' + J.J2, [red('a8-146', 'j2_r2')], [L('a8-146', 'j2_r1')]);
control('A8 J3 loop cut to run 1', J.J3, '[[ $k -eq 1 ]] && ' + J.J3, [red('a8-tr2', 'j3_r2')], [L('a8-tr1', 'j3_r1')]);
control('A8 J5 loop cut to record 1', J.J5, '[[ $m -eq 1 ]] && ' + J.J5, [red('a8-146', 'j5_n2')], [L('a8-146',
    'j5_twoctx')]);
const BRK_J7 = 'ls="$ls${ls:+,}$len"\n  done';
control('A8 J7 loop cut to record 1 (break before done)', BRK_J7, 'ls="$ls${ls:+,}$len"; break\n  done',
    [red('a8-146', 'j7_n2')], [L('a8-146', 'j7')]);
const BRK_J9 = 'return 0\n    fi\n  done <<<"$c1"\n';
control('A8 J9 loop cut to record 1 (break before done)', BRK_J9,
    'return 0\n    fi\n    break\n  done <<<"$c1"\n',
    [red('a8-146', 'j9_n2')], [L('a8-146', 'j9')]);
// A7: each of the 7 version checks and the 3 scan checks removed -> its own row goes red (its own reason text)
const RE4 = "re='^[0-9]{1,4}\\.[0-9]{1,4}\\.' long=";
const VER = [
    ['rc != 0', 'if [[ $rc != 0 ]]; then why="node exited $rc"\n  elif [[ -z "$CTX_V8" ]]; then',
        'if [[ -z "$CTX_V8" ]]; then', 'a7-ver-rc3'],
    ['empty', 'elif [[ -z "$CTX_V8" ]]; then why="it printed nothing"', 'elif false; then why="x"', 'a7-ver-empty'],
    ['newline', 'elif [[ "$CTX_V8" == *$\'\\n\'* ]]; then why="it printed more than one line"',
        'elif false; then why="x"', 'a7-ver-2lines'],
    ['non-printable',
        'elif [[ "$CTX_V8" == *[![:print:]]* ]]; then why="it printed a byte that is not printable ASCII"',
        'elif false; then why="x"', 'a7-ver-ctrl'],
    ['5-digit major', RE4, "re='^[0-9]{1,5}\\.[0-9]{1,4}\\.' long=", 'a7-ver-5maj'],
    ['5-digit minor', RE4, "re='^[0-9]{1,4}\\.[0-9]{1,5}\\.' long=", 'a7-ver-5min'],
    ['got (not <major>.<minor>.)', 'else why="got \'$CTX_V8\'"; fi', 'else return 0; fi', 'a7-ver-v14'],
];
for (const [name, from, to, row] of VER) {
    control(`A7 version check removed: ${name}`, from, to, [red(row, 'f'), red(row, 'g')],
        [L(row === 'a7-ver-empty' ? 'a7-ver-rc3' : 'a7-ver-empty', 'f')]);
}
control('A7 scan check removed: awk exited',
    'if [[ ${BASH_REMATCH[2]} != 0 ]]; then CTX_SCAN_BAD="scan: awk exited ${BASH_REMATCH[2]}"; return 0; fi',
    '', [red('a7-scan-awk', 'f')], [L('a7-scan-tr', 'f')]);
control('A7 scan check removed: tr exited',
    'if [[ ${BASH_REMATCH[1]} != 0 ]]; then CTX_SCAN_BAD="scan: tr exited ${BASH_REMATCH[1]}"; return 0; fi',
    '', [red('a7-scan-tr', 'f')], [L('a7-scan-awk', 'f')]);
control('A7 scan check removed: bad output', '*) CTX_SCAN_BAD="scan: got \'${o//$\'\\n\'/, }\'" ;;', '*) CTX_SEEN=0 ;;',
    [red('a7-scan-bad', 'f')], [L('a7-scan-awk', 'f')]);

// ---- here-string guards (bash 3.2 reads nothing when it cannot create the temporary file): a loop that reads
// nothing must never end in REPORTED. Every anchor is count-checked; the red leg also drops the guard (J9) or its
// `$n != 0` term (ctx_lines).
function mutRun(name, edits, run, pick = (rr) => rr.res) {
    const src = readFileSync(SCRIPT, 'utf8');
    let out = src;
    for (const [from, to] of edits) {
        const n = out.split(from).length - 1;
        assert.equal(n, 1, `${name}: anchor must match exactly once, matched ${n}`);
        out = out.split(from).join(to);
    }
    const dir = mkdtempSync(join(tmpdir(), 'bb-ctxg-'));
    try {
        const p = join(dir, 'mut.sh');
        writeFileSync(p, out);
        return pick(runCtxRow(p, run));
    } finally { rmSync(dir, { recursive: true, force: true }); }
}
const J9_DONE = 'done <<<"$c1"\n  if [[ $m == "$n" ]]; then CTX_WHY=""; fi';
const J9_GUARD = 'if [[ $m == "$n" ]]; then CTX_WHY=""; fi';
test('guard: a J9 loop that reads nothing is NO-VERDICT "context records not judged" (red leg: no guard)',
    OPTS_SKIP, () => {
        const g = mutRun('J9 guard', [[J9_DONE, 'done </dev/null\n  ' + J9_GUARD]], 'a3b-noflag');
        assert.equal(g.status, 2, g.stdout + g.stderr);
        assert.ok(g.stdout.split('\n').includes('  f: NO-VERDICT -- context: context records not judged'), g.stdout);
        assert.ok(!/^VERDICT REPORTED$/m.test(g.stdout), g.stdout);
        const r = mutRun('J9 guard removed', [[J9_DONE, 'done </dev/null\n  CTX_WHY=""']], 'a3b-noflag');
        assert.equal(r.status, 0, 'red leg: without the guard the empty loop reads REPORTED\n' + r.stdout + r.stderr);
        assert.match(r.stdout, /^VERDICT REPORTED$/m);
    });
const LN_DONE = 'done <<<"$c"\n  [[ $n != 0 && $i == "$n" ]] || exit 1';
// the counting loop reads nothing too
const LN_COUNT = ['n=$((n + 1)); done <<<"$c"', 'n=$((n + 1)); done </dev/null'];
test('guard: ctx_lines with both loops reading nothing exits 2, no REPORTED line (red leg: no `$n != 0`, REPORTED)',
    OPTS_SKIP, () => {
        const g = mutRun('ctx_lines guard', [LN_COUNT,
            [LN_DONE, 'done </dev/null\n  [[ $n != 0 && $i == "$n" ]] || exit 1']], 'a3b-noflag');
        assert.equal(g.status, 2, g.stdout + g.stderr);
        assert.ok(!/REPORTED/.test(g.stdout), g.stdout);
        assert.match(g.stderr, /^VERDICT NO-VERDICT$/m);
        const r = mutRun('ctx_lines guard without $n != 0', [LN_COUNT,
            [LN_DONE, 'done </dev/null\n  [[ $i == "$n" ]] || exit 1']], 'a3b-noflag');
        assert.equal(r.status, 0,
            'red leg: without `$n != 0` the two empty loops (i = n = 0) read REPORTED\n' + r.stdout + r.stderr);
        assert.match(r.stdout, /^VERDICT REPORTED$/m);
    });

// ---- the three X_IDS runs: a pair with --out, and the two capability refusals in diff mode
// every judged line of stdout (two spaces, the fn, then `:` or `[`) is also a line of --out's report.txt
const judgedOf = (res) => res.stdout.split('\n').filter((l) => /^ {2}c_same[:[]/.test(l));
function reportCheck(rr) {
    checkLabel(rr, 'x1-out', 'run');
    checkLabel(rr, 'x1-out', 'c_same');
    const judged = judgedOf(rr.res), report = ((rr.reading.out || {})['report.txt'] || '').split('\n');
    assert.ok(judged.length >= 1, '[x1-out/report] no judged line\n' + rr.res.stdout);
    for (const l of judged) assert.ok(report.includes(l), `[x1-out/report] report.txt lacks ${JSON.stringify(l)}`);
}
test('x1-out: a pair run with --out exits 0 SAME and report.txt holds every judged line (red leg: SAME line echoed)',
    OPTS_SKIP, () => {
        const green = runCtxRow(SCRIPT, 'x1-out');
        reportCheck(green);
        const SAY = 'else say "  $fn: SAME -- identical (len, ctx, reg)';
        const mu = mutRun('x1-out echo', [[SAY, SAY.replace('say', 'echo')]], 'x1-out', (rr) => rr);
        // stdout is the same but for the temp dir names: only report.txt lost the line
        const flat = (s) => s.replace(/bb-ctx-[A-Za-z0-9]{6}/g, 'bb-ctx-P');
        assert.equal(flat(mu.res.stdout), flat(green.res.stdout));
        assert.throws(() => reportCheck(mu), (e) => e.message.includes(
            '[x1-out/report] report.txt lacks "  c_same: SAME -- identical (len, ctx, reg) multiset'));
    });
const xCheck = (script, id) => { for (const l of ['run', 'f', 'g']) checkLabel(runCtxRow(script, id), id, l); };
// red legs: a DIFF-MODE-ONLY defect, so the report row of the same text stays green
control('x2-scan: a failed NoCell scan refuses a diff run too (ctx_ready skips CTX_SCAN_BAD in diff mode only)',
    '[[ -z "$CTX_SCAN_BAD" ]] ||', '[[ $DIFFMODE == 1 || -z "$CTX_SCAN_BAD" ]] ||', [red('x2-scan', 'f')],
    [() => xCheck(SCRIPT, 'x2-scan'), L('a7-scan-awk', 'f')]);
control('x3-v136: the capability on V8 13.6 refuses a diff run too (ctx_ready skips CTX_BAD in diff mode only)',
    '[[ -z "$CTX_BAD" ]] ||', '[[ $DIFFMODE == 1 || -z "$CTX_BAD" ]] ||', [red('x3-v136', 'f')],
    [() => xCheck(SCRIPT, 'x3-v136'), L('a7-v136', 'f')]);

// ---- the row cap ends the whole process group (B8113)
test('row cap: a run the cap ends leaves no process of its group (the sleep the root started is gone)', OPTS_SKIP,
    async () => {
        const dir = mkdtempSync(join(tmpdir(), 'bb-ctxg-'));
        let pid = 0, own = null;   // own = the sleep as { pid, by }: a later owner of its number is not it
        try {
            const p = join(dir, 'root.sh');
            writeFileSync(p, '#!/bin/bash\nsleep 20 &\necho $! >"$0.pid"\nwait\n');
            let err;
            try { runCtxRow(p, 'rf1', 5000); } catch (e) { err = e; }
            if (existsSync(p + '.pid')) pid = Number(readFileSync(p + '.pid', 'utf8'));
            if (pid > 1) own = rec(pid, fileBy(p + '.pid'));
            assert.match(String(err && err.message), /timed out after 5000 ms/);
            assert.ok(pid > 1, 'the planted root wrote no pid');
            assert.ok(await gone(own, 3000), `the sleep (pid ${pid}) is still alive 3 s after the cap ended its root`);
        } finally {
            if (own !== null && alive(own)) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } }
            rmSync(dir, { recursive: true, force: true });
        }
    });
