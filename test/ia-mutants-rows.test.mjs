// test/ia-mutants-rows.test.mjs -- the 48 data-row-killed root mutants of import-audit.sh (ia-140 G4 B2a, PLAN-G4 T5
// as amended by g4/b0/DELTA-B0.md D-3, D-5, D-6, D-9, D-10, D-12, D-15; SPEC C-G4PLAN, C-RUNMUT, C-REFUSELEG, C-S5,
// C-HELPERS). Rows: the test/fixtures/ia-mutants/root.tsv rows whose killing row is neither `selftest:<label>` nor an
// H.BESPOKE_IDS id (the 11 bespoke-killed mutants are test/ia-mutants-rows-bespoke.test.mjs). The partition 21 + 48
// + 11 = 80 is asserted from the table. Each mutant row runs M.runMutant (mutate, driverCheck, H.runRow of its killing
// id on the mutated copy) and must read KILLED; a WRONG-REASON is a finding, never a re-token (D-15). Controls: one
// row per distinct killing id (43), H.runRow on an unmutated private copy -> pass; the last count row pins 43 executed
// controls (D-9). Every mutant / control row skips on a refusal leg with the cli MUTSKIP reason (M.majorGate, D-3).
// Control titles do not start with `[` (a `[<id>]` title reads as a ROW_FILE id). A5 / D-12: the private TMPDIR holds
// the same ia-mut- / ia-row- entries before the first row and after the last. Every spawn goes through capSync (C-S5).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, readdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as H from './import-audit-rows.mjs';
import * as M from './ia-mutants-lib.mjs';

// a private TMPDIR: under npm test the files run concurrently in the shared TMPDIR (ia-mut- / ia-row- dir sets)
const TMP_SAVED = process.env.TMPDIR;
const RW_TMP = mkdtempSync(join(tmpdir(), 'ia-mutrows-top-'));
process.env.TMPDIR = RW_TMP;
after(() => {
    if (TMP_SAVED === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = TMP_SAVED;
    rmSync(RW_TMP, { recursive: true, force: true });
});
const leftovers = () => readdirSync(RW_TMP).filter((n) => n.startsWith('ia-mut-') || n.startsWith('ia-row-')).sort();

const MUTSKIP = M.majorGate();
const N_ROOT = 80;
const SPLIT = { selftest: 21, data: 48, bespoke: 11 };
const N_DATA_IDS = 43;
// the table is read once; a parse error is re-thrown by the partition row (red by name, not a load crash)
function loadTable() {
    try { return { t: M.readTable(), err: null }; } catch (e) { return { t: null, err: e }; }
}
const LOADED = loadTable();
const ALL = LOADED.t === null ? [] : LOADED.t.rows;
const kindOfRow = (r) => (r.row.startsWith(M.SELFTEST) ? 'selftest'
    : (H.BESPOKE_IDS.includes(r.row) ? 'bespoke' : 'data'));
const ROWS = ALL.filter((r) => kindOfRow(r) === 'data');
const IDS = [...new Set(ROWS.map((r) => r.row))];

let BEFORE = null;
test('A5 before: snapshot of the ia-mut- / ia-row- entries of this file\'s private TMPDIR', () => {
    BEFORE = leftovers();
    assert.deepEqual(BEFORE, [], `a fresh private TMPDIR ${RW_TMP} holds entries`);
});
test(`partition: root.tsv ${N_ROOT} rows = ${SPLIT.selftest} selftest + ${SPLIT.data} data + ${SPLIT.bespoke} `
    + `bespoke; ${N_DATA_IDS} distinct data killing ids`, () => {
    if (LOADED.err !== null) throw LOADED.err;
    const split = { selftest: 0, data: 0, bespoke: 0 };
    for (const r of ALL) split[kindOfRow(r)]++;
    assert.equal(ALL.length, N_ROOT);
    assert.deepEqual(split, SPLIT);
    assert.equal(IDS.length, N_DATA_IDS, `distinct data killing ids: ${IDS.join(' ')}`);
});

// ---- controls: H.runRow of each distinct killing id on ONE unmutated private copy --------------------------------
let CTL = null;
function controlCopy() {
    if (CTL !== null) return CTL;
    const dir = mkdtempSync(join(tmpdir(), 'ia-mut-'));
    mkdirSync(join(dir, 'tmp'));
    const copy = join(dir, 'import-audit.sh');
    copyFileSync(M.ROOT, copy);
    CTL = { dir, copy };
    return CTL;
}
let CONTROLS = 0;
for (const id of IDS) {
    test(`control: row ${id} passes on the unmutated copy`, { skip: MUTSKIP }, () => {
        CONTROLS++;
        const r = H.runRow(controlCopy().copy, id);
        assert.equal(r.res, 'pass', `control ${id}: res ${r.res}; reading [${r.reading}]`);
    });
}
test('control copy removed after the controls', { skip: MUTSKIP }, () => {
    assert.notEqual(CTL, null, 'no control ran');
    rmSync(CTL.dir, { recursive: true, force: true });
});

// ---- the 48 mutants -----------------------------------------------------------------------------------------------
for (const row of ROWS) {
    test(`[${row.id}] killed by row ${row.row}`, { skip: MUTSKIP }, () => {
        const r = M.runMutant(row);
        assert.equal(r.verdict, 'KILLED', `${row.id}: verdict ${r.verdict} at stage ${r.stage}; token `
            + `[${row.token}]; error [${r.outcome.error || ''}]; reading [${r.outcome.reading || ''}]`);
    });
}

test(`D-9 count: this file executed ${N_DATA_IDS} controls`, { skip: MUTSKIP }, () => {
    assert.equal(CONTROLS, N_DATA_IDS);
});
test('A5 after: the private TMPDIR holds the same ia-mut- / ia-row- entries as before the first row', () => {
    assert.notEqual(BEFORE, null, 'the before snapshot row did not run');
    assert.deepEqual(leftovers(), BEFORE);
});
