// test/ia-mutants-runner.test.mjs -- the 23 runner mutants of import-audit (ia-140 G4 B3 R3 T6b; SPEC C-RUNMUT,
// C-G4PLAN A11 / A13, C-REFUSELEG, C-PPID1SCOPE, C-ROWIDS, C-S5; DELTA-B3 sections 1, 3, 4). Each row of
// test/fixtures/ia-mutants/runner.tsv is edited into a private copy of its G3 module (M.runRunnerMutant) and must read
// KILLED by its killing row with its token in the reading. Each of the 20 distinct killers passes on an UNmutated
// layout (killModule); 2 must-fail controls never read KILLED. Every run row skips on a refusal leg with the cli
// MUTSKIP reason (majorGate). The table pins (103 = 80 + 23, parity, anchors) are test/ia-mutants-meta.test.mjs.
// Titles do not start with `[`: no id here is a ROW_FILE id (C8 / C-ROWIDS bind those).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as H from './import-audit-rows.mjs';
import * as M from './ia-mutants-lib.mjs';

// a private TMPDIR: under npm test the files run concurrently in the shared TMPDIR (ia-mut- / ia-row- dir counts,
// ppid1Hang scoped to this dir)
const TMP_SAVED = process.env.TMPDIR;
const RUN_TMP = mkdtempSync(join(tmpdir(), 'ia-mutrun-top-'));
process.env.TMPDIR = RUN_TMP;
after(() => {
    if (TMP_SAVED === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = TMP_SAVED;
    rmSync(RUN_TMP, { recursive: true, force: true });
});

const MUTSKIP = M.majorGate();
const RUNNER_TABLE = join(M.PKG, 'test', 'fixtures', 'ia-mutants', 'runner.tsv');
const N_RUNNER = 23;
const N_KILLERS = 20;
// the table is read once; a parse error is re-thrown by the pin row below (red by name, not a load crash)
function loadTable() {
    try { return { t: M.readTable(RUNNER_TABLE), err: null }; } catch (e) { return { t: null, err: e }; }
}
const LOADED = loadTable();
const ROWS = LOADED.t === null ? [] : LOADED.t.rows;
const leftovers = () => readdirSync(RUN_TMP).filter((n) => n.startsWith('ia-mut-') || n.startsWith('ia-row-'));
const hangs = () => H.ppid1Hang([...new Set([RUN_TMP, realpathSync(RUN_TMP)])]);
const rowOf = (id) => {
    const r = ROWS.find((x) => x.id === id);
    assert.ok(r !== undefined, `runner.tsv has no row ${id}`);
    return r;
};
const show = (v) => JSON.stringify(v).slice(0, 900);

test('runner.tsv parses: 23 rows, 20 distinct killing rows (the run rows below are built from it)', () => {
    if (LOADED.err !== null) throw LOADED.err;
    assert.equal(ROWS.length, N_RUNNER);
    assert.equal(new Set(ROWS.map((r) => r.row)).size, N_KILLERS);
});

// ---- A2': the 23 mutants, each KILLED with its token ----------------------------------------------------------------
for (const r of ROWS) {
    test(`${r.id}: a private ${r.target} copy reads KILLED by ${r.row}, the token in the reading`, { skip: MUTSKIP },
        async () => {
            const v = await M.runRunnerMutant(r);
            assert.deepEqual([v.stage, v.verdict, v.outcome.res], ['kill', 'KILLED', 'fail'], show(v));
            assert.ok(String(v.outcome.reading).includes(r.token), `token [${r.token}] not in: ${show(v)}`);
            assert.deepEqual(leftovers(), [], `after ${r.id}`);
        });
}

// ---- the 20 killers on an UNmutated layout: each passes, and its detail carries none of its mutants' tokens --------
const KILLERS = [...new Set(ROWS.map((r) => r.row))];
for (const k of KILLERS) {
    const first = ROWS.find((r) => r.row === k);
    const tokens = ROWS.filter((r) => r.row === k).map((r) => r.token);
    test(`control ${k}: passes on an unmutated ${first.target} layout, no mutant token in its detail`,
        { skip: MUTSKIP }, async () => {
            const m = M.mutateModule({ ...first, neu: first.old });
            try {
                assert.equal(m.rc, 0, m.why);
                const o = await M.killModule(m.url, k);
                assert.deepEqual([o.timedOut, o.error, o.res], [false, '', 'pass'], show(o));
                for (const t of tokens) {
                    assert.ok(!String(o.reading).includes(t), `pass detail holds [${t}]: ${show(o)}`);
                }
            } finally {
                m.done();
            }
            assert.deepEqual(leftovers(), [], `after control ${k}`);
        });
}

// ---- teeth: the 2 must-fail controls never read KILLED -------------------------------------------------------------
test('must-fail control: M_atk_xpass read with the `-> TODO` token reads WRONG-REASON, never KILLED',
    { skip: MUTSKIP }, async () => {
        const r = rowOf('M_atk_xpass');
        const v = await M.runRunnerMutant({ ...r, token: 'want_exit=0|1|2 tag=todo:IA -> TODO' });
        assert.deepEqual([v.stage, v.verdict, v.outcome.res], ['kill', 'WRONG-REASON', 'fail'], show(v));
        assert.notEqual(v.verdict, 'KILLED');
        assert.deepEqual(leftovers(), []);
    });
test('must-fail control: M_mm_clean killed by merged-line-exact-reject reads SURVIVED, never KILLED',
    { skip: MUTSKIP }, async () => {
        const r = rowOf('M_mm_clean');
        const v = await M.runRunnerMutant({ ...r, row: 'merged-line-exact-reject' });
        assert.deepEqual([v.stage, v.verdict, v.outcome.res], ['kill', 'SURVIVED', 'pass'], show(v));
        assert.notEqual(v.verdict, 'KILLED');
        assert.deepEqual(leftovers(), []);
    });

// ---- A5': last ------------------------------------------------------------------------------------------------------
test('A5 this file leaves no ia-mut- / ia-row- dir and no PPID-1 __hang_ / pc-hang.mjs process naming its TMPDIR',
    () => {
        assert.deepEqual(leftovers(), []);
        assert.equal(hangs(), 0, 'PPID-1 hang processes name this file\'s private TMPDIR');
    });
