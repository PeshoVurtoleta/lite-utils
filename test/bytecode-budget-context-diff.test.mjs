// test/bytecode-budget-context-diff.test.mjs -- L12 G2b B2: fake-node e2e rows of `--diff --context [--slots]`.
// Oracle: .handoff/l12-g2b/plans/PLAN-G2b-v4.md (ASSERTIONS A1-A6, Controls, Guards, PRINT ORDER) + the hand-counted
// fixture bodies and EXPECT-diff.tsv in test/fixtures/bytecode-budget-context/ (README.md there). Never a copy of an
// implementation run. The rows module runs each config ONCE per script path (cached); every control mutates the root
// by a one-match split / join anchor (count asserted), re-runs the row and asserts the row's OWN problem text
// (`[run/label]`); a control that has a green leg also asserts it still passes, so a red for the wrong reason
// fails (the M7 and M9 controls have none).
// Green on the candidate root, red on the frozen root 29f67127 (BB_CTX_SCRIPT=<root>): that root is a "before"
// for the rows only; no control uses it.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { capSync } from './spawn-cap.mjs';
import { MUTANT_M7 } from './bytecode-budget-parity-m7.mjs';
import { runCtxRow, checkLabel, expectOf, labelsOf, DIFF_IDS, ROW_IDS, FIX } from './bytecode-budget-context-rows.mjs';

beforeEach(() => new Promise((r) => setImmediate(r)));   // as test/bytecode-budget.test.mjs:17

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = process.env.BB_CTX_SCRIPT || join(HERE, '..', 'bytecode-budget.sh');
if (process.env.BB_CTX_SCRIPT) console.log(`# BB_CTX_SCRIPT=${process.env.BB_CTX_SCRIPT}`);
const haveGit = capSync('git', ['--version'], { encoding: 'utf8' }, 20000, 'git --version').status === 0;
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : (haveGit ? false :
    'git not available (the ref-mode rows need a fixture repo)');
const OPTS_SKIP = { skip };
const FAILS = (id) => `[${id}/`;

// ---- the 12 runs: one test per run, every label of it (a failure names [run/label]) ----
const TITLE = {
    'd1-146': 'A1 --slots: len / ctx / nocell / reg / two each move one column, the rows and their tie order',
    'd2-same': 'A2 --slots: distinct / frame / star16 / slots / match order are never compared: SAME, 0 rows',
    'd3-multi': 'A3 multiset: cnt / gone / dup / one / pair (a match more, less, twice; one column; only the pairing)',
    'd3-124': 'A3 V8 12.4 (nocell not read): SAME text, ctx column, count without a nocell column',
    'd3-v99': 'A3 V8 99.1 (census not captured): SAME text and the census NOTE once',
    'd4-side': "A4' a bad side: NO-VERDICT per side, the good side keeps its context line, no SAME / DIFF",
    'd4-plain': "A4' pair f,g: 12 records off / 13 on (-p after the 2nd --v8-options), sides b a b a, exit 1 both",
    'd4-file': "A4' file mode: DIFF ctx(3->4), report.txt == stdout, staged cwds out/stage/before / after",
    'd4-ref': "A4' ref mode: DIFF ctx(3->4), report.txt == stdout, staged cwds out/stage/before / after",
    'd4-refsame': "A4' ref mode r1 vs r1: SAME and the byte-identical NOTE, exit 0",
    'd7-stop': "A4' file mode, -p exits 3: NO-VERDICT for every fn, 0 probes, 0 baselines, raw/ has only the 2 dirs",
    'd7-base': "A4' pair, the baseline exits 3: stdout and exit equal to mode off (exit 2), probes still run",
};
for (const id of DIFF_IDS) {
    test(`${id}: ${TITLE[id]}`, OPTS_SKIP, () => {
        for (const label of ['run', ...labelsOf(id)]) checkLabel(runCtxRow(SCRIPT, id), id, label);
    });
}

// ---- A5 superset: on d4-plain, mode-on stdout minus the context lines, the SAME / DIFF lines and the
// `    before=` rows == mode-off stdout minus its own SAME / DIFF lines and rows ----
const CTX_LINE = /^  \S+\[[0-9]+\/[0-9]+\] /, VERD_LINE = /^  \S+: (SAME|DIFF) /, ROW_LINE = /^ {4}before=/;
const strip = (s) => s.split('\n').filter((l) => !CTX_LINE.test(l) && !VERD_LINE.test(l) && !ROW_LINE.test(l));
test('A5 superset d4-plain: mode-on stdout minus context / SAME / DIFF lines and rows == mode-off minus the same',
    OPTS_SKIP, () => {
        const rr = runCtxRow(SCRIPT, 'd4-plain');
        const dropped = rr.res.stdout.split('\n').filter((l) => CTX_LINE.test(l)).length;
        assert.ok(dropped >= 1, `[d4-plain/superset] no context line was dropped from the mode-on stdout (vacuous)\n` +
            rr.res.stdout);
        assert.equal(rr.off.res.stdout.split('\n').filter((l) => CTX_LINE.test(l)).length, 0,
            '[d4-plain/superset] mode off prints a context line');
        assert.equal(rr.res.stdout.split('\n').filter((l) => VERD_LINE.test(l)).length, 2,
            '[d4-plain/superset] one SAME / DIFF line per fn (f, g)\n' + rr.res.stdout);
        assert.deepEqual(strip(rr.res.stdout), strip(rr.off.res.stdout),
            `[d4-plain/superset] stdout minus context / verdict / rows lines\n${rr.res.stdout}\n--- off\n` +
            rr.off.res.stdout);
    });

// ---- A5b' retention: after each of the 12 mode-on runs and the off halves the private TMPDIR holds 0 entries ----
function retention(script, ids) {
    for (const id of ids) {
        const rr = runCtxRow(script, id);
        // not vacuous: a build that refuses --context spawns nothing and trivially leaves an empty TMPDIR
        assert.ok(rr.reading.spawns.length > 0, `[${id}/tmpLeft] the mode-on run spawned nothing`);
        assert.deepEqual(rr.reading.tmpLeft, [], `[${id}/tmpLeft] on: the private TMPDIR is not empty`);
        if (rr.off) {
            assert.ok(rr.off.reading.spawns.length > 0, `[${id}/tmpLeft] the mode-off run spawned nothing`);
            assert.deepEqual(rr.off.reading.tmpLeft, [], `[${id}/tmpLeft] off: the private TMPDIR is not empty`);
        }
    }
}
test("A5b' retention: all 12 mode-on runs and the mode-off halves leave an empty private TMPDIR", OPTS_SKIP, () => {
    retention(SCRIPT, DIFF_IDS);
});

// ---- A6 conformance (diff map): one stdout VERDICT line, last, after a blank line; SAME 0 / DIFF 1 / NO-VERDICT 2
// ----
test('A6 conformance (diff): every run ends with one VERDICT line after a blank line (SAME 0, DIFF 1, NO-VERDICT 2)',
    OPTS_SKIP, () => {
        for (const id of DIFF_IDS) {
            const rr = runCtxRow(SCRIPT, id);
            for (const x of [rr, rr.off].filter(Boolean)) assert.ok(x.reading.conform.ok,
                `[${id}/conform ${x.reading.mode}] ${x.reading.conform.why}\n${x.res.stdout}`);
        }
    });

// ---- EXPECT-diff census + the fixture bodies chain (instruction offsets add up to `Bytecode length`) ----
const CHAIN = /@ *([0-9]+) : ((?:[0-9a-f]{2} )*[0-9a-f]{2}) /;
function chainOf(name) {
    const out = [];
    let len = -1, next = -1, nb = 0;
    const fin = () => {
        if (nb && next !== len) out.push(`${name}: body ${nb} ends at ${next}, Bytecode length ${len}`);
    };
    for (const l of readFileSync(join(FIX, name), 'utf8').split('\n')) {
        if (l.startsWith('[generated bytecode')) { fin(); nb++; next = -1; continue; }
        const m = /^Bytecode length: ([0-9]+)$/.exec(l);
        if (m) { len = Number(m[1]); continue; }
        const c = CHAIN.exec(l);
        if (!c) continue;
        if (next >= 0 && Number(c[1]) !== next) out.push(`${name}: body ${nb} offset ${c[1]}, expected ${next}`);
        next = Number(c[1]) + c[2].split(' ').length;
    }
    fin();
    return out;
}
test('EXPECT-diff census: 12 runs each with a `run` row, 31 fn labels, no unknown run id; every body chains',
    OPTS_SKIP, () => {
        assert.equal(DIFF_IDS.length, 12);
        assert.deepEqual(DIFF_IDS.filter((id) => !expectOf(id).run), []);
        const ids = readFileSync(join(FIX, 'EXPECT-diff.tsv'), 'utf8').split('\n').filter((l) => l &&
            !l.startsWith('#')).map((l) => l.split('\t')[0]);
        assert.equal(ids.length, 155, 'EXPECT-diff.tsv rows');
        assert.deepEqual([...new Set(ids)].filter((id) => !DIFF_IDS.includes(id)), []);
        assert.deepEqual(DIFF_IDS.filter((id) => ROW_IDS.includes(id)), [], 'a diff run id is also a report row id');
        assert.equal(DIFF_IDS.reduce((n, id) => n + labelsOf(id).length, 0), 31);
        const bad = readdirSync(FIX).filter((n) => /^[a-z0-9_]+\.txt$/.test(n) && !n.startsWith('argv-'))
            .flatMap(chainOf);
        assert.deepEqual(bad, []);
        const NEW = /^(f1_(len|lenctx|nc3|reg|ctx)|c12_ctx)\.txt$/;
        assert.equal(readdirSync(FIX).filter((n) => NEW.test(n)).length, 6, 'the six G2b bodies');
    });

// ---- controls: one-match anchors on the root; the row's own text must go red, the control legs stay green ----
const L = (run, label) => (s) => checkLabel(runCtxRow(s, run), run, label);
const redNotCap = (e) => e instanceof assert.AssertionError &&
    !/ timed out after \d+ ms \(| spawn error /.test(e.message);
function mutate(src, edits, name) {
    let out = src;
    for (const [from, to] of edits) {
        const n = out.split(from).length - 1;
        assert.equal(n, 1, `${name}: anchor must match exactly once, matched ${n}: ${from}`);
        out = out.split(from).join(to);
    }
    return out;
}
function control(name, from, to, red, green = []) {
    // red: [{ fn: (script) => void, needle }]; green: [(script) => void]
    test(`control ${name}`, OPTS_SKIP, () => {
        const src = mutate(readFileSync(SCRIPT, 'utf8'), [[from, to]], `control ${name}`);
        const dir = mkdtempSync(join(tmpdir(), 'bb-ctxd-'));
        try {
            const p = join(dir, 'mut.sh');
            writeFileSync(p, src);
            for (const { fn, needle } of red) {
                assert.throws(() => fn(p), (e) => redNotCap(e) && e.message.includes(needle),
                    `control ${name}: expected red with "${needle}"`);
            }
            for (const g of green) g(p);
        } finally { rmSync(dir, { recursive: true, force: true }); }
    });
}
const red = (run, label, needle) => ({ fn: L(run, label), needle: needle || `[${run}/${label}]` });

control('ctx_sides call off (`:`): a bad context side is no longer NO-VERDICT',
    'if [[ $CONTEXT == 1 ]]; then ctx_sides "$fn"; fi', ':', [red('d4-side', 'a_null')], [L('d7-base', 'run')]);
control('ctx_cmp arm off (`elif false`): the old length-only compare answers', 'elif [[ $CONTEXT == 1 ]]; then\n' +
    '    ctx_cmp "$fn"', 'elif false; then\n    ctx_cmp "$fn"', [red('d1-146', 'ctx')], [L('d7-base', 'run')]);
control('ctx_keys len column constant', '"*\\t" $2', '"*\\t40"', [red('d1-146', 'len')], [L('d1-146', 'ctx')]);
control('ctx_keys ctx column constant', '" ctx=" $3', '" ctx=3"', [red('d1-146', 'ctx')], [L('d1-146', 'len')]);
control('ctx_keys nocell column constant', '" nocell=" $4', '" nocell=2"', [red('d1-146', 'nc')],
    [L('d1-146', 'len')]);
control('ctx_keys reg column constant', '" reg=" $6', '" reg=5"', [red('d1-146', 'reg')], [L('d1-146', 'len')]);
control('before context line tagged after', '"$1" "before " "${CB[0]}"', '"$1" "after  " "${CB[0]}"',
    [red('d1-146', 'len')], [L('d7-base', 'run')]);
control('after side judged with the before records (RA / CA -> RB / CB)', 'ctx_judge "${RA[0]}" "${CA[@]}"',
    'ctx_judge "${RB[0]}" "${CB[@]}"', [red('d4-side', 'a_null')], [L('d4-side', 'good')]);
control('after side judged although judge() refused it (VA test always true)',
    'if [[ $VA != NO-VERDICT ]]; then', 'if true; then', [red('d4-side', 'jfirst')], [L('d4-side', 'good')]);
control('multiset collapses duplicates (sort -u)', "$6 }' | multiset; }",
    "$6 }' | sort -u | sed 's/^/1 /'; }", [red('d3-multi', 'dup')], [L('d3-multi', 'one')]);
control('ctx_col sorts as text, not numerically', "{ print $k }' | sort -n", "{ print $k }' | sort",
    [red('d3-multi', 'cnt')], [L('d3-multi', 'dup')]);
control('rows sorted as text (sort -k 3,3)', 'sort -k 3,3n', 'sort -k 3,3', [red('d1-146', 'len')],
    [L('d1-146', 'ctx')]);
control('the pairing line removed', 'if [[ -z "$ch" ]]; then ch="pairing (every column\'s multiset is equal; ' +
    'the tuples differ)"; fi', ':', [red('d3-multi', 'pair')], [L('d3-multi', 'one')]);
control('the nocell skip removed: a count change on an absent node reads as a moved nocell column',
    'if [[ $c == nocell:4 && $CTX_SHOW != 1 ]]; then continue; fi', ':', [red('d3-124', 'c_cnt')],
    [L('d3-124', 'c_ctx')]);
control('the SAME text always the nocell form', 'if [[ $CTX_SHOW == 1 ]]; then say "  $fn: SAME',
    'if true; then say "  $fn: SAME', [red('d3-v99', 'c_same')], [L('d2-same', 'ord')]);

const M9_OLD = 'ar=$?\n  rm -f -- "$BB_TMP" || true; BB_TMP=""';
test('control M9_OLD with the rm dropped leaves >= 1 entry in the private TMPDIR (d3-v99)', OPTS_SKIP, () => {
    const dir = mkdtempSync(join(tmpdir(), 'bb-ctxd-'));
    try {
        const p = join(dir, 'mut.sh');
        writeFileSync(p, mutate(readFileSync(SCRIPT, 'utf8'), [[M9_OLD, 'ar=$?\n  BB_TMP=""']], 'M9_OLD'));
        const left = runCtxRow(p, 'd3-v99').reading.tmpLeft.length;
        assert.ok(left >= 1, `[d3-v99/tmpLeft] the rm-less mutant must leave >= 1 entries, left ${left}`);
        assert.throws(() => retention(p, ['d3-v99']), (e) => redNotCap(e) && e.message.includes('[d3-v99/tmpLeft]'));
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

control('MUTANT_M7: --context on by default reddens the mode-off record list of d4-plain',
    MUTANT_M7.old, MUTANT_M7.new, [red('d4-plain', 'run', 'argv records (mode off)')]);

test('control the -p exit check and the baseline -> ctx_resolve branch (d7-stop / d7-base)', OPTS_SKIP, () => {
    const src = readFileSync(SCRIPT, 'utf8');
    const dir = mkdtempSync(join(tmpdir(), 'bb-ctxd-'));
    try {
        const legs = [
            [[['if [[ $rc != 0 ]]; then why="node exited $rc"', 'if false; then why="node exited $rc"']],
                'd7-stop', L('d7-base', 'run')],
            [[['ctx_resolve "" "$V8FL_TAB" "$CTX_V8"', 'ctx_stop "baseline failed"']], 'd7-base',
                L('d7-stop', 'f')],
        ];
        for (const [edits, row, green] of legs) {
            const p = join(dir, row + '.sh');
            writeFileSync(p, mutate(src, edits, 'p/baseline ' + row));
            assert.throws(() => L(row, 'run')(p), (e) => redNotCap(e) && e.message.includes(FAILS(row)),
                `expected red with ${FAILS(row)}run]`);
            green(p);
        }
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- guards: a failed step ends the tool (exit 2, stderr VERDICT NO-VERDICT), never a SAME or a bare DIFF ----
const KG = '[[ -n "$kb" && -n "$ka" ]] || exit 1', AG = '[[ -n "$b" && -n "$a" ]] || exit 1';
const RG = '[[ -n "$rows" ]] || exit 1';
function legRun(edits, run, name) {
    const dir = mkdtempSync(join(tmpdir(), 'bb-ctxd-'));
    try {
        const p = join(dir, 'mut.sh');
        writeFileSync(p, mutate(readFileSync(SCRIPT, 'utf8'), edits, name));
        const res = runCtxRow(p, run).res;
        return { res, lines: res.stdout.split('\n') };
    } finally { rmSync(dir, { recursive: true, force: true }); }
}
function stopped(g, name, noPfx) {
    const why = `${name}\nstdout:\n${g.res.stdout}\nstderr:\n${g.res.stderr}`;
    assert.equal(g.res.status, 2, 'exit 2: ' + why);
    assert.match(g.res.stderr, /^VERDICT NO-VERDICT$/m, why);
    for (const pfx of noPfx) assert.ok(!g.lines.some((l) => l.startsWith(pfx)), `no line starting ${pfx}: ` + why);
}
test('guards: a failing ctx_keys / ctx_col / rows step ends the tool (exit 2); each [[ -n ]] guard has a red leg',
    OPTS_SKIP, () => {
        const KEYS = ["$6 }' | multiset; }"];
        const C_CTX = ['  c_ctx: SAME', '  c_ctx: DIFF', '  c_cnt:', '    before='];
        const SAME124 = '  c_same: SAME -- identical (len, ctx, reg) multiset (nocell -: not read)';
        // (a) ctx_keys prints nothing: the kb / ka guard stops; without it empty == empty reads SAME, exit 0
        const a = legRun([[KEYS[0], "$6 }' | multiset >/dev/null; }"]], 'd3-v99', 'guard a');
        stopped(a, 'guard a', ['  c_same: SAME', '  c_same: DIFF']);
        const ar = legRun([[KEYS[0], "$6 }' | multiset >/dev/null; }"], [KG, ':']], 'd3-v99', 'guard a red');
        assert.equal(ar.res.status, 0, 'red leg a: SAME, exit 0\n' + ar.res.stdout);
        assert.ok(ar.lines.some((l) => l.startsWith('  c_same: SAME')), 'red leg a prints SAME\n' + ar.res.stdout);
        // (b) ctx_keys fails after printing: the assignment fails under set -e (no red leg)
        const b = legRun([[KEYS[0], "$6 }' | multiset; false; }"]], 'd3-v99', 'guard b');
        stopped(b, 'guard b', ['  c_same: SAME', '  c_same: DIFF']);
        // (c) ctx_col prints nothing: the b / a guard stops at c_ctx (c_same before it still prints SAME);
        // without it every column reads equal and a false pairing line prints
        const cEdit = ['| sort -n |\n', '| sort -n >/dev/null |\n'];
        const c = legRun([cEdit], 'd3-124', 'guard c');
        stopped(c, 'guard c', C_CTX);
        assert.ok(c.lines.includes(SAME124), 'c_same still prints SAME\n' + c.res.stdout);
        const cr = legRun([cEdit, [AG, ':']], 'd3-124', 'guard c red');
        assert.ok(cr.lines.some((l) => l.startsWith('  c_ctx: DIFF -- changed: pairing (')),
            'red leg c: a false pairing line\n' + cr.res.stdout);
        // (d) the rows pipeline prints nothing: the rows guard stops at c_ctx; without it a DIFF with no rows
        const dEdit = ["sed 's/^/  /')", "sed -n 's/^/  /')"];
        const d = legRun([dEdit], 'd3-124', 'guard d');
        stopped(d, 'guard d', C_CTX);
        assert.ok(d.lines.includes(SAME124), 'c_same still prints SAME\n' + d.res.stdout);
        const dr = legRun([dEdit, [RG, ':']], 'd3-124', 'guard d red');
        assert.ok(dr.lines.includes('  c_ctx: DIFF -- changed: ctx(3->4)'), 'red leg d: the DIFF line\n' +
            dr.res.stdout);
        assert.ok(!dr.lines.some((l) => ROW_LINE.test(l)), 'red leg d: a DIFF with no rows\n' + dr.res.stdout);
    });
