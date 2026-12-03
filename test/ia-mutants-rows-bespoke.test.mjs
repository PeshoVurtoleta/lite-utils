// test/ia-mutants-rows-bespoke.test.mjs -- the 11 root mutants killed by a bespoke row (ia-140 G4 B2b-r2; SPEC
// C-G4BESPOKE, C-G4PLAN (A10 + A12), C-PPID1SCOPE, C-REFUSELEG, C-S5, C-TIMEOUT; PLAN-G4 as amended by
// g4/b0/DELTA-B0.md D-6, D-9, D-13, D-14, D-15 and g4/s6/DELTA-B2b.md, which replaces D-12 and D-14's B2b line).
// The lib's kill() routes a bespoke id to H.runRow, which throws (D-6), so each mutant row composes M.mutate ->
// M.driverCheck -> H.bespokeRow(copy, id) -> M.classify itself and must read KILLED. A WRONG-REASON is a finding
// (D-15): its reading is reported verbatim, the token is never changed here.
// File order is run order (node:test runs top-level tests in sequence):
//   A5 before   the ia-mut- / ia-row- entries of this file's private TMPDIR (the after side is the last row);
//   pins        the 11 bespoke-killed mutants and the 7 (mutant, inject row) pairs, read from root.tsv; the two
//               planted mutants are not root.tsv rows;
//   D-12 ctl    D-12-own: one planted PPID-1 process naming the private TMPDIR is listed (1 row); D-12-foreign: one
//               naming a sibling mkdtemp outside it is not (0 rows); each pid is recorded at spawn, SIGKILLed by PID;
//   controls    H.bespokeRow(unmutated copy, id) reads pass for each of the 8 BESPOKE_IDS (C1 before M_drain, D-12);
//   D-13        each inject anchor occurs exactly once in its mutated copy; a planted mutant that edits the
//               C6-walk-no-getter anchor reads ERROR (bespokeRow's inject throws), never KILLED;
//   C1 planted  control C1-orphan-planted: a root copy leaving `sleep 12 | cat` past the pause reads KILLED by
//               `ppid1_before=0 after=[1-9]` (the teeth of MG: bespokeRow C1 `after <= before` -> `true`); the
//               planted subshell appends the cat's pid ($!) to <BESP_TMP>/planted-c1.pids, and once runBespoke
//               returns none of those pids may be a live PPID-1 `cat` (the teeth of bespokeRow C1's killMine);
//   mutants     `[<mutant id>]` rows, root.tsv order; M_drain asserts the C1 control already ran (D-12 order);
//   final       executed controls == the 8 BESPOKE_IDS (D-9; the D-12 and planted controls are not counted; both
//               planted controls must have run); settle 10 s, then 0 PPID-1 processes whose args name the private
//               TMPDIR or its realpath, any binary (D-12); A5 after.
// The pins, the D-12 controls and A5 run on every leg; every other row skips on a refusal leg with the cli MUTSKIP
// reason (M.majorGate, D-3). Spawns only through capSync (C-S5): the D-12 plants here, everything else in the helpers.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, rmSync, readdirSync, copyFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as H from './import-audit-rows.mjs';
import * as M from './ia-mutants-lib.mjs';
import { capSync } from './spawn-cap.mjs';

// a private TMPDIR: under npm test the files run concurrently in the shared TMPDIR (ia-mut- / ia-row- dir sets)
const TMP_SAVED = process.env.TMPDIR;
const TMP_ROOT = tmpdir();
const BESP_TMP = mkdtempSync(join(TMP_ROOT, 'ia-mutbesp-top-'));
const BESP_REAL = realpathSync(BESP_TMP);
process.env.TMPDIR = BESP_TMP;
after(() => {
    if (TMP_SAVED === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = TMP_SAVED;
    rmSync(BESP_TMP, { recursive: true, force: true });
});

const MUTSKIP = M.majorGate();
const N_CONTROLS = 8;
const SETTLE_MS = 10000;
// the 11 mutants whose killing row is a bespoke row, in root.tsv order (C-G4BESPOKE)
const MUTANTS = Object.freeze(['M_canary', 'M_g0', 'M_drain', 'M_env_drop', 'M_env_leak', 'M_grep_scope',
    'M_walk_gget', 'M_walk_pget', 'M_walk_floor', 'M_st_floor', 'M_lz_failclosed']);
// D-13: the 7 mutants killed by an inject row (an ANCHORS id)
const PAIRS = Object.freeze([['M_canary', 'C2-trace-awk-dead'], ['M_g0', 'NB-g0-nonconverge'],
    ['M_walk_gget', 'C6-walk-no-getter'], ['M_walk_pget', 'C6-walk-no-getter'], ['M_walk_floor', 'C6-dead-walk'],
    ['M_st_floor', 'ST-dead-statics'], ['M_lz_failclosed', 'LZ-entry-gone']]);
// D-13 must-fail control: not a root.tsv row; it rewrites the C6-walk-no-getter anchor (same meaning, other bytes)
const PLANTED = Object.freeze({ id: 'M_planted_g0', target: 'import-audit.sh', old: 'let g0 = snapDesc(globalThis);',
    neu: 'let g0 = (snapDesc(globalThis));', row: 'C6-walk-no-getter', token: 'VERDICT CLEAN', line: 0 });
// MG teeth (Q-S6-MGTEETH (a)): not a root.tsv row; run_one_audit leaves `sleep 12 | cat` behind (the cat through the
// row's PATH shim), so bespokeRow C1 counts it past the 7 s pause and must read fail with `ppid1_before=0 after=`.
// A14 (Q-S7-KILLMINE (a)): the planted subshell also appends the cat's pid ($! of the background pipeline) to
// PLANTED_PIDS, so the row can check that bespokeRow C1's killMine left none of them a live PPID-1 `cat`. The path is
// pasted inside '...' (the D-13 pin asserts BESP_TMP holds no ' and no backslash: fail closed)
const PLANTED_PIDS = join(BESP_TMP, 'planted-c1.pids');
const PLANTED_C1 = Object.freeze({ id: 'M_planted_c1', target: 'import-audit.sh', old: '  rm -f "$p1" "$p3"\n',
    neu: '  rm -f "$p1" "$p3"\n  ( exec </dev/null >/dev/null 2>&1; sleep 12 | cat & echo $! >> \'' + PLANTED_PIDS
        + '\' )\n',
    row: 'C1-detached-inherit', token: 'ppid1_before=0 after=', line: 0 });

// the table is read once; a parse error is re-thrown by every row that needs it (red by name, not a load crash)
function loadTable() {
    try { return { t: M.readTable(), err: null }; } catch (e) { return { t: null, err: e }; }
}
const LOADED = loadTable();
function tbl() {
    if (LOADED.err !== null) throw LOADED.err;
    return LOADED.t;
}
function rowOf(id) {
    const r = tbl().rows.filter((x) => x.id === id);
    assert.equal(r.length, 1, `root.tsv holds ${r.length} rows with id ${id}, want 1`);
    return r[0];
}
const ours = () => readdirSync(tmpdir()).filter((n) => n.startsWith('ia-mut-') || n.startsWith('ia-row-')).sort();
const anchorCount = (copy, id) => readFileSync(copy, 'latin1').split(H.ANCHORS[id][0]).length - 1;
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// D-12 (C-PPID1SCOPE): PPID-1 rows whose joined args name this file's private TMPDIR or its realpath, any binary
const named = (f) => f.slice(2).join(' ').includes(BESP_TMP) || f.slice(2).join(' ').includes(BESP_REAL);
const orphans = () => H.psRows().filter((f) => f[1] === '1' && f.length > 2 && named(f));
// D-12 controls: plant ONE PPID-1 process. The background subshell drops its fds, then execs /bin/sleep 30 under
// argv[0] `<dir>/sleep` (before the exec its args hold `<dir>/sleep` as $1), so either way its args name <dir>. The pid
// is the subshell's $!, recorded at spawn; unplant SIGKILLs it by PID (ESRCH ignored).
const PLANT_SH = '( exec </dev/null >/dev/null 2>&1; exec -a "$1" /bin/sleep 30 ) & echo $!';
function plant(dir) {
    const r = capSync('/bin/bash', ['-c', PLANT_SH, 'd12-plant', join(dir, 'sleep')], { encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'] }, 30000, 'D-12 plant');
    assert.equal(r.status, 0, `D-12 plant rc ${r.status}: ${r.stderr}`);
    const pid = Number(String(r.stdout).trim());
    assert.ok(Number.isInteger(pid) && pid > 1, `D-12 plant: no pid in [${r.stdout}]`);
    return pid;
}
function unplant(pid) {
    try { process.kill(pid, 'SIGKILL'); } catch (e) { if (e.code !== 'ESRCH') throw e; }
}
const live1 = (pid) => H.psRows().some((f) => f[0] === String(pid) && f[1] === '1');

// an unmutated private copy of the built root (prefix ia-mut-, tmp/ inside); done() removes it
function cleanCopy() {
    const dir = mkdtempSync(join(tmpdir(), 'ia-mut-'));
    const done = () => rmSync(dir, { recursive: true, force: true });
    try {
        mkdirSync(join(dir, 'tmp'));
        copyFileSync(M.ROOT, join(dir, 'import-audit.sh'));
    } catch (e) {
        done();
        throw e;
    }
    return { copy: join(dir, 'import-audit.sh'), done };
}
const errOut = (error) => ({ timedOut: false, error, res: null, reading: '' });
// mutate -> driverCheck -> bespokeRow -> classify (D-6); the private dir is removed after
function runBespoke(row) {
    const mm = M.attempt(() => ({ ...errOut(''), m: M.mutate(row) }));
    if (mm.error) return { verdict: M.classify(mm, row.token), stage: 'mutate', outcome: mm };
    const m = mm.m;
    try {
        if (m.rc !== 0) {
            const o = errOut(`mutate rc ${m.rc}: ${m.why}`);
            return { verdict: M.classify(o, row.token), stage: 'mutate', outcome: o };
        }
        const d = M.driverCheck(m.copy);
        if (!d.ok) {
            const o = errOut(d.why);
            return { verdict: M.classify(o, row.token), stage: 'driverCheck', outcome: o };
        }
        const o = M.attempt(() => {
            const r = H.bespokeRow(m.copy, row.row);
            return { timedOut: false, error: '', res: r.res, reading: r.reading };
        });
        return { verdict: M.classify(o, row.token), stage: 'kill', outcome: o };
    } finally {
        m.done();
    }
}
const why = (id, r) => `${id}: verdict ${r.verdict} at stage ${r.stage}; error [${r.outcome.error}]; `
    + `res ${r.outcome.res}; reading [${r.outcome.reading}]`;

// ---- A5 before ------------------------------------------------------------------------------------------------------
let BEFORE = null;
test('A5 before: the ia-mut- / ia-row- entries of the private TMPDIR are recorded', () => {
    BEFORE = ours();
    assert.deepEqual(BEFORE, []);
});

// ---- pins (pure) ---------------------------------------------------------------------------------------------------
test('bespoke pin: root.tsv holds exactly the 11 bespoke-killed mutants, their killers == the 8 BESPOKE_IDS', () => {
    const got = tbl().rows.filter((r) => H.BESPOKE_IDS.includes(r.row));
    assert.deepEqual(got.map((r) => r.id), [...MUTANTS]);
    assert.equal(H.BESPOKE_IDS.length, N_CONTROLS);
    assert.deepEqual([...new Set(got.map((r) => r.row))].sort(), [...H.BESPOKE_IDS].sort());
});
test('D-13 pin: the 7 (mutant, inject row) pairs, derived from root.tsv and H.ANCHORS', () => {
    const got = tbl().rows.filter((r) => Object.hasOwn(H.ANCHORS, r.row)).map((r) => [r.id, r.row]);
    assert.equal(got.length, 7);
    assert.deepEqual(got, PAIRS.map((p) => [...p]));
    assert.ok(!tbl().rows.some((r) => r.id === PLANTED.id), `${PLANTED.id} must not be a root.tsv row`);
    assert.ok(!tbl().rows.some((r) => r.id === PLANTED_C1.id), `${PLANTED_C1.id} must not be a root.tsv row`);
    assert.ok(!BESP_TMP.includes("'") && !BESP_TMP.includes('\\'),
        `A14: BESP_TMP holds a ' or a backslash, so ${PLANTED_C1.id}'s pid file path breaks: ${BESP_TMP}`);
});

// ---- D-12 controls (every leg): own orphan listed, foreign orphan not -----------------------------------------------
test('D-12-own: one planted PPID-1 process naming the private TMPDIR is listed (exactly 1 row, its pid)', () => {
    let pid = 0;
    try {
        pid = plant(join(BESP_TMP, 'd12-own'));
        const o = orphans();
        assert.deepEqual(o.map((f) => f[0]), [String(pid)], `D-12-own: rows [${o.map((f) => f.join(' ')).join('; ')}]`);
    } finally {
        if (pid > 1) unplant(pid);
    }
});
test('D-12-foreign: one planted PPID-1 process naming a sibling mkdtemp outside the private TMPDIR is not listed',
    () => {
        const dir = mkdtempSync(join(TMP_ROOT, 'ia-mutbesp-foreign-'));
        let pid = 0;
        try {
            pid = plant(dir);
            const o = orphans();
            assert.ok(live1(pid), `D-12-foreign: planted pid ${pid} is not a live PPID-1 row (the control is vacuous)`);
            assert.deepEqual(o.map((f) => f.join(' ')), [], 'D-12-foreign: a process outside the TMPDIR listed');
        } finally {
            if (pid > 1) unplant(pid);
            rmSync(dir, { recursive: true, force: true });
        }
    });

// ---- controls: the 8 bespoke rows on an unmutated copy (C1 runs here, before M_drain, D-12) -----------------------
const controlsRan = [];
const plantedRan = [];
for (const id of H.BESPOKE_IDS) {
    test(`control ${id}: bespokeRow on an unmutated private root copy reads pass`, { skip: MUTSKIP }, () => {
        controlsRan.push(id);
        const c = cleanCopy();
        try {
            const r = H.bespokeRow(c.copy, id);
            assert.equal(r.res, 'pass', `control ${id}: res ${r.res}; reading [${r.reading}]`);
        } finally {
            c.done();
        }
    });
}

// ---- D-13: each inject anchor once in the MUTATED copy; planted must-fail control -----------------------------------
test('D-13 census: each of the 7 inject anchors occurs exactly once in its mutated copy', { skip: MUTSKIP }, () => {
    const bad = [];
    for (const [mid, rid] of PAIRS) {
        const m = M.mutate(rowOf(mid));
        try {
            if (m.rc !== 0) bad.push(`${mid}: mutate rc ${m.rc}: ${m.why}`);
            else {
                const n = anchorCount(m.copy, rid);
                if (n !== 1) bad.push(`${mid}: ${rid} anchor occurs ${n} times in the mutated copy, want 1`);
            }
        } finally {
            m.done();
        }
    }
    assert.deepEqual(bad, []);
});
test('D-13 control: a planted mutant editing the C6-walk-no-getter anchor reads ERROR, never KILLED',
    { skip: MUTSKIP }, () => {
        plantedRan.push(PLANTED.id);
        const m = M.mutate(PLANTED);
        try {
            assert.equal(m.rc, 0, m.why);
            assert.equal(anchorCount(m.copy, PLANTED.row), 0, 'the planted copy still holds the anchor');
        } finally {
            m.done();
        }
        const r = runBespoke(PLANTED);
        assert.equal(r.verdict, 'ERROR', why(PLANTED.id, r));
        assert.equal(r.stage, 'kill', why(PLANTED.id, r));
        assert.ok(r.outcome.error.includes(`[${PLANTED.row}] inject rc 3`), why(PLANTED.id, r));
    });

// ---- MG teeth: a planted PPID-1 cat must turn bespokeRow C1 red (Q-S6-MGTEETH (a)) ----------------------------------
test('control C1-orphan-planted: a root copy leaving a PPID-1 `sleep 12 | cat` reads KILLED (ppid1_before=0 after=)',
    { skip: MUTSKIP }, () => {
        plantedRan.push(PLANTED_C1.id);
        try {
            const r = runBespoke(PLANTED_C1);
            assert.equal(r.verdict, 'KILLED', `${why(PLANTED_C1.id, r)}; token [${PLANTED_C1.token}]`);
            assert.equal(r.stage, 'kill', why(PLANTED_C1.id, r));
            assert.match(r.outcome.reading, /ppid1_before=0 after=[1-9]/);
            // A14: the planted cats' pids, written by the planted subshell; none may outlive bespokeRow C1's killMine
            let t = '';
            try { t = readFileSync(PLANTED_PIDS, 'latin1'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
            const pids = t.split('\n').filter((l) => l !== '');
            assert.ok(pids.length >= 1 && pids.every((p) => /^[1-9][0-9]*$/.test(p)),
                `A14: ${PLANTED_PIDS} holds no pid list (fail closed): [${t}]`);
            const live = H.psRows().filter((f) => pids.includes(f[0]) && f[1] === '1' && f[2] === 'cat');
            assert.deepEqual(live.map((f) => f[0]), [],
                `A14: planted pids [${pids.join(' ')}]: live PPID-1 cat rows after runBespoke (killMine missed them)`);
        } finally {
            rmSync(PLANTED_PIDS, { force: true });
        }
    });

// ---- the 11 mutants -------------------------------------------------------------------------------------------------
const mutantsRan = [];
for (const mid of MUTANTS) {
    test(`[${mid}] killed by its bespoke row (mutate, driverCheck, bespokeRow, classify)`, { skip: MUTSKIP }, () => {
        mutantsRan.push(mid);
        if (mid === 'M_drain') assert.ok(controlsRan.includes('C1-detached-inherit'),
            'D-12: the C1 control must run before M_drain');
        const row = rowOf(mid);
        const r = runBespoke(row);
        assert.equal(r.verdict, 'KILLED', `${why(mid, r)}; killer ${row.row}; token [${row.token}]`);
    });
}

// ---- final rows ----------------------------------------------------------------------------------------------------
test('final D-9: executed controls == 8, mutants == 11', { skip: MUTSKIP }, () => {
    assert.equal(controlsRan.length, N_CONTROLS, `controls ran [${controlsRan.join(' ')}]`);
    assert.equal(mutantsRan.length, MUTANTS.length, `mutants ran [${mutantsRan.join(' ')}]`);
    assert.deepEqual(plantedRan, [PLANTED.id, PLANTED_C1.id],
        'D-9: both planted must-fail controls must run');
});
test('final D-12: after a 10 s settle, 0 PPID-1 processes naming the private TMPDIR', { skip: MUTSKIP }, () => {
    pause(SETTLE_MS);
    assert.ok(H.psRows().some((f) => f[0] === String(process.pid)),
        'ps listed no row for this process: the PPID-1 check would be vacuous');
    const o = orphans();
    assert.deepEqual(o.map((f) => f.join(' ')), [], 'PPID-1 processes naming the private TMPDIR left');
});
test('A5 after: the ia-mut- / ia-row- entries equal the first row\'s (none left by this file)', () => {
    assert.notEqual(BEFORE, null, 'the A5 before row did not run');
    assert.deepEqual(ours(), BEFORE);
});
