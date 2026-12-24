// test/deopt-diff-l9-fixtures.test.mjs -- invalidation records of ../deopt-diff.sh on real v26.8.2 traces: the l9-*.txt
// captures of test/fixtures/deopt-diff/node-26.8.2, served by a fake node (deopt-diff-l9-harness.mjs), so every row gives the
// same answer on every node. ORACLE: the reason, tier and count each driver was written for, and the grep census in that
// directory's README.md; never a run of the script. TIER: DETERMINISTIC.
// Rows: FX-N1 / FX-N2 (a mutation against none, and against itself), C-R1 / C-K / C-N (two sides that differ in the reason
// only, the tier only, the count only), gc0|gc1 and g03h (when a MAGLEV record is dropped and when it counts).
// Mutants: M-R / M-K / M-N blind the script to the reason / tier / count, and each turns exactly its own C row to SAME;
// Mo drops nothing, Mr drops every MAGLEV record. A run that broke is never a kill: the last rows plant two broken copies.
// A script without invalidation records reads SAME on FX-N1, C-R1, C-K, C-N and g03h, so those five are red on it. FX-N2 and
// gc0|gc1 read SAME there too and prove nothing about it: the proof of gc0|gc1 is Mo.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { SCRIPT, broken, fixture, lastLine, run, side, skip, variant } from './deopt-diff-l9-harness.mjs';

beforeEach(() => new Promise((r) => setImmediate(r)));

const PROTO = 'dependent prototype chain changed';
const CONST = 'dependent field type constness changed';
const TF = 'target@TURBOFAN_JS';
const ML = 'target@MAGLEV';
const counts = (n) => `0 deopt(s), ${n} invalidation(s)`;
const same = (b, a) => `  target: SAME -- identical deopt multiset (before ${counts(b)} | after ${counts(a)})`;
const differs = (b, a) => `  target: DIFF -- deopt multiset differs (before ${counts(b)} | after ${counts(a)})`;
const delta = (b, a, unit, why) => `    before=${b} after=${a}  [${unit}] dep-invalidate (${why})`;
const hot = `2 optimized compile(s) [${ML} x1, ${TF} x1]`;

// a pair is run on two new dirs; want: { status, verdict, deltas, compiles? }, every line exact
function pair(script, before, after) { return run(script, 'target', side(fixture(before)), side(fixture(after))); }
function check(r, want, what) {
    const msg = `${what}\n${r.out}${r.err}`;
    assert.equal(broken(r), null, msg);
    const lines = r.out.split('\n');
    assert.ok(lines.includes(want.verdict), `missing: ${want.verdict}\n${msg}`);
    assert.deepEqual(lines.filter((l) => /^ {4}before=\d/.test(l)).sort(), [...want.deltas].sort(), msg);
    for (const l of want.compiles || []) assert.ok(lines.includes(l), `missing: ${l}\n${msg}`);
    assert.equal(lastLine(r.out), want.status === 0 ? 'VERDICT SAME' : 'VERDICT DIFF', msg);
    assert.equal(r.status, want.status, msg);
    assert.equal(r.spawns.length, 8, `fake-node starts: ${r.spawns.join(' ; ')}`);
}
const SAME = (b, a, compiles) => ({ status: 0, verdict: same(b, a), deltas: [], compiles });
const DIFF = (b, a, deltas, compiles) => ({ status: 1, verdict: differs(b, a), deltas, compiles });

// ---- the natives pair ---------------------------------------------------------------------------------------------------
test('FX-N1 a prototype mutation against none -> exit 1, one TURBOFAN_JS invalidation before, none after', { skip }, () => {
    check(pair(SCRIPT, 'l9-p5-proto.txt', 'l9-p5-nomut.txt'), DIFF(1, 0, [delta(1, 0, TF, PROTO)], [
        `  target: before 1 optimized compile(s) [${TF} x1], ${counts(1)}`,
        `  target: after  1 optimized compile(s) [${TF} x1], ${counts(0)}`,
    ]), 'FX-N1');
});
test('FX-N2 the same trace on both sides -> exit 0, one invalidation on each', { skip }, () => {
    check(pair(SCRIPT, 'l9-p5-proto.txt', 'l9-p5-proto.txt'), SAME(1, 1), 'FX-N2');
});

// ---- reason, tier, count, and the mutant that is blind to each --------------------------------------------------------------
const TEETH = {
    'C-R1': { what: 'another reason', sides: ['l9-p5-proto.txt', 'l9-r1-holderconst.txt'],
        want: DIFF(1, 1, [delta(1, 0, TF, PROTO), delta(0, 1, TF, CONST)]) },
    'C-K': { what: 'another tier', sides: ['l9-k-maglev.txt', 'l9-p5-proto.txt'],
        want: DIFF(1, 1, [delta(1, 0, ML, PROTO), delta(0, 1, TF, PROTO)]) },
    'C-N': { what: 'another count', sides: ['l9-p5-proto.txt', 'l9-dm2.txt'],
        want: DIFF(1, 2, [delta(1, 2, TF, PROTO)]) },
};
for (const [id, c] of Object.entries(TEETH)) {
    test(`${id} ${c.what} -> exit 1, exact lines`, { skip }, () => { check(pair(SCRIPT, ...c.sides), c.want, id); });
}
// the print of one invalidation record, and the multiset the verdict compares
const PRINT = '"I " fn "@" t "\\t" r; HM[NH]';
const MSET = 'd_ms() { printf \'%s\\n\' "$1" | awk "$I_AWK"\' /^D /{ print substr($0, 3) }\' | multiset; }';
const ANY = 'target@*';
const MATRIX = {
    'M-R': { edit: [PRINT, '"I " fn "@" t "\\t" "R"; HM[NH]'], cells: {
        'C-R1': SAME(1, 1),
        'C-K': DIFF(1, 1, [delta(1, 0, ML, 'R'), delta(0, 1, TF, 'R')]),
        'C-N': DIFF(1, 2, [delta(1, 2, TF, 'R')]) } },
    'M-K': { edit: [PRINT, '"I " fn "@" "*" "\\t" r; HM[NH]'], cells: {
        'C-R1': DIFF(1, 1, [delta(1, 0, ANY, PROTO), delta(0, 1, ANY, CONST)]),
        'C-K': SAME(1, 1),
        'C-N': DIFF(1, 2, [delta(1, 2, ANY, PROTO)]) } },
    'M-N': { edit: [MSET, MSET.split('| multiset; }').join('| sort -u | multiset; }')], cells: {
        'C-R1': TEETH['C-R1'].want,
        'C-K': TEETH['C-K'].want,
        'C-N': SAME(1, 2) } },
};
for (const [m, { edit, cells }] of Object.entries(MATRIX)) {
    const own = Object.keys(cells).find((c) => cells[c].status === 0);
    test(`${m} mutant: exactly ${own} turns SAME, the other two stay DIFF`, { skip }, () => {
        const script = variant(m, [edit]);
        for (const [c, want] of Object.entries(cells)) check(pair(script, ...TEETH[c].sides), want, `${m} x ${c}`);
    });
}

// ---- MAGLEV records: dropped when newer code replaced them in the same event, counted when alone -----------------------------
// gc0 and gc1 hold what their names say on v26.8.2, the node of the captures; another node can trace them differently
// (on v24.22.3 the full collections leave gc1 with no invalidation of target at all).
const DROP = 'if (HM[i] && (HK[i] in TOP) && TOP[HK[i]] > HO[i]) continue';
const GC = ['l9-gc0.txt', 'l9-gc1.txt'];
const G03H = ['l9-g03h-before.txt', 'l9-g03h-after.txt'];
const LONE = delta(1, 0, ML, PROTO);
const mr = () => variant('Mr', [[DROP, 'if (HM[i]) continue']]);
test('gc0|gc1 old MAGLEV code still there or collected -> exit 0, one invalidation on each side', { skip }, () => {
    check(pair(SCRIPT, ...GC), SAME(1, 1, [`  target: before ${hot}, ${counts(1)}`, `  target: after  ${hot}, ${counts(1)}`]), 'gc0|gc1');
});
test('gc0|gc1, Mo mutant (nothing is dropped): exit 1 on the MAGLEV record', { skip }, () => {
    check(pair(variant('Mo', [[DROP, 'if (0) continue']]), ...GC), DIFF(2, 1, [LONE]), 'Mo x gc0|gc1');
});
test('gc0|gc1, Mr mutant (every MAGLEV record is dropped): still exit 0', { skip }, () => {
    check(pair(mr(), ...GC), SAME(1, 1), 'Mr x gc0|gc1');
});
test('g03h only the MAGLEV code depended on the change -> exit 1 on the MAGLEV record', { skip }, () => {
    check(pair(SCRIPT, ...G03H), DIFF(1, 0, [LONE], [`  target: before ${hot}, ${counts(1)}`, `  target: after  ${hot}, ${counts(0)}`]), 'g03h');
});
test('g03h, Mr mutant: the only invalidation is lost, exit 0', { skip }, () => {
    check(pair(mr(), ...G03H), SAME(0, 0), 'Mr x g03h');
});

// ---- planted controls: a copy that does not parse is a broken build, never a kill --------------------------------------------
for (const [id, edit] of [
    ['`if then` in the shell code', [MSET, `if then\n${MSET}`]],
    ['`syntax error here;` in the shell code', [MSET, `syntax error here;\n${MSET}`]],
    // not `syntax error here;`: awk reads that as three empty variables, a valid statement
    ['`if then` in the awk program', [DROP, `if then\n    ${DROP}`]],
]) {
    test(`control: ${id} is reported as a broken build`, { skip }, () => {
        const r = pair(variant('planted', [edit]), ...TEETH['C-R1'].sides);
        assert.match(String(broken(r)), /^broken build: .*(syntax error|syntax: command not found)/i, `exit ${r.status}\n${r.out}${r.err}`);
        assert.throws(() => check(r, TEETH['C-R1'].want, id), /broken build/);
    });
}
