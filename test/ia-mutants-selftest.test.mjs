// test/ia-mutants-selftest.test.mjs -- the 21 self-test-killed root mutants of import-audit.sh (ia-140 G4 B2a, PLAN-G4
// T4 as amended by g4/b0/DELTA-B0.md D-3, D-5, D-9, D-12, D-15; SPEC C-G4PLAN, C-RUNMUT, C-REFUSELEG, C-S5, C-HELPERS).
// Rows: the test/fixtures/ia-mutants/root.tsv rows whose killing row is `selftest:<label>` (21 mutants, 20 distinct
// labels: M_drift_awk and M_xrule share one). Each mutant row runs M.runMutant (mutate, driverCheck, one --self-test
// of the mutated copy) and must read KILLED; a WRONG-REASON is a finding, never a re-token (D-15). Controls: ONE
// --self-test of an unmutated private copy (the M.killSelftest spawn shape), then one row per distinct label reading
// `ok <label>`; the last count row pins 20 executed controls (D-9). Every mutant / control row skips on a refusal leg
// with the cli MUTSKIP reason (M.majorGate, D-3). Control titles do not start with `[` (no id here is a ROW_FILE id).
// A5 / D-12: the private TMPDIR holds the same ia-mut- / ia-row- entries before the first row and after the last.
// Every spawn goes through capSync (C-S5).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, readdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { capSync } from './spawn-cap.mjs';
import * as H from './import-audit-rows.mjs';
import * as M from './ia-mutants-lib.mjs';

// a private TMPDIR: under npm test the files run concurrently in the shared TMPDIR (ia-mut- / ia-row- dir sets)
const TMP_SAVED = process.env.TMPDIR;
const ST_TMP = mkdtempSync(join(tmpdir(), 'ia-mutst-top-'));
process.env.TMPDIR = ST_TMP;
after(() => {
    if (TMP_SAVED === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = TMP_SAVED;
    rmSync(ST_TMP, { recursive: true, force: true });
});
const leftovers = () => readdirSync(ST_TMP).filter((n) => n.startsWith('ia-mut-') || n.startsWith('ia-row-')).sort();

const MUTSKIP = M.majorGate();
const N_MUT = 21;
const N_LABELS = 20;
// the table is read once; a parse error is re-thrown by the partition row (red by name, not a load crash)
function loadTable() {
    try { return { t: M.readTable(), err: null }; } catch (e) { return { t: null, err: e }; }
}
const LOADED = loadTable();
const ROWS = LOADED.t === null ? [] : LOADED.t.rows.filter((r) => r.row.startsWith(M.SELFTEST));
const LABELS = [...new Set(ROWS.map((r) => r.row.slice(M.SELFTEST.length)))];

let BEFORE = null;
test('A5 before: snapshot of the ia-mut- / ia-row- entries of this file\'s private TMPDIR', () => {
    BEFORE = leftovers();
    assert.deepEqual(BEFORE, [], `a fresh private TMPDIR ${ST_TMP} holds entries`);
});
test(`partition: ${N_MUT} root.tsv rows are killed by a self-test label, ${N_LABELS} distinct labels`, () => {
    if (LOADED.err !== null) throw LOADED.err;
    assert.equal(ROWS.length, N_MUT, `selftest-killed rows: ${ROWS.map((r) => r.id).join(' ')}`);
    assert.equal(LABELS.length, N_LABELS, `distinct labels:\n${LABELS.join('\n')}`);
});

// ---- controls: ONE --self-test of the unmutated private copy (spawn shape of M.killSelftest) ----------------------
let CTL = null;
function controlRun() {
    if (CTL !== null) return CTL;
    const dir = mkdtempSync(join(tmpdir(), 'ia-mut-'));
    try {
        mkdirSync(join(dir, 'tmp'));
        const copy = join(dir, 'import-audit.sh');
        copyFileSync(M.ROOT, copy);
        const r = capSync('/bin/bash', [copy, '--self-test'], { cwd: dir, env: H.rowEnv(join(dir, 'tmp')),
            encoding: 'latin1', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }, M.SELFTEST_CAP,
        `--self-test of the unmutated copy ${copy}`);
        CTL = { status: r.status, stdout: String(r.stdout), err: null };
    } catch (e) {
        CTL = { status: null, stdout: '', err: e };
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
    return CTL;
}
let CONTROLS = 0;
for (const label of LABELS) {
    test(`control: the unmutated copy's --self-test reads ok for label ${label}`, { skip: MUTSKIP }, () => {
        CONTROLS++;
        const c = controlRun();
        if (c.err !== null) throw c.err;
        const s = M.selftestReading(c.stdout, label);
        assert.equal(s.res, 'pass', `label [${label}]: res ${s.res} (${s.why || s.reading}); self-test rc ${c.status}`);
    });
}

// ---- the 21 mutants -----------------------------------------------------------------------------------------------
for (const row of ROWS) {
    test(`[${row.id}] killed by self-test label ${row.row.slice(M.SELFTEST.length)}`, { skip: MUTSKIP }, () => {
        const r = M.runMutant(row);
        assert.equal(r.verdict, 'KILLED', `${row.id}: verdict ${r.verdict} at stage ${r.stage}; token `
            + `[${row.token}]; error [${r.outcome.error || ''}]; reading [${r.outcome.reading || ''}]`);
    });
}

test(`D-9 count: this file executed ${N_LABELS} controls`, { skip: MUTSKIP }, () => {
    assert.equal(CONTROLS, N_LABELS);
});
test('A5 after: the private TMPDIR holds the same ia-mut- / ia-row- entries as before the first row', () => {
    assert.notEqual(BEFORE, null, 'the before snapshot row did not run');
    assert.deepEqual(leftovers(), BEFORE);
});
