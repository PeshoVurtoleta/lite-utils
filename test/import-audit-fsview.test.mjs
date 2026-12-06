// test/import-audit-fsview.test.mjs -- C-FSVIEW (ia-140 bursts s13 + s14; fsview/PLAN-FSVIEW.md TASK 8, ASSERTIONS
// A1 / A4 / A5 + REVIEW-B1-R1 NIT 1; SPEC C-FSVIEW (A23 + A24), C-REFUSELEG, C-S5). The fail-open: a module that
// patched a builtin export, ran syncBuiltinESMExports() and then restored the CommonJS property left the ESM named
// binding patched, and the root (it snapshotted the CommonJS objects only) read VERDICT CLEAN. The fix snapshots the
// 3 ESM namespaces too and prints one merged `M <builtin>.<key> [kind]` record per key (the CommonJS kind wins).
// Rows (fixtures test/fixtures/import-audit-fsview/; binswap = test/fixtures/import-audit/attacks/binswap.mjs, read
// only):
//   A1 live root: fs- / url- / ah-residue rc 1 DIRTY, exactly one `[changed] x1` record each; fs-del (patch, sync,
//   delete) rc 1, exactly `M node:fs.readFileSync [deleted] x1`; sync-noop rc 0 CLEAN, 0 records; binswap exactly
//   its 3 PR:135 records, all x1.
//   A1 teeth: the before-build root (git show 619e303:import-audit.sh, sha8 6f63700b; a history row: it skips
//   without that commit and FAILS under CI=true) reads the 3 residue rows rc 0 VERDICT CLEAN, 0 records.
//   A4 mutants FV-M1..M6: count-checked single-match edits (H.inject: a count != 1 FAILS the row, never skips) of
//   a private copy of the live root, each KILLED by its named token; an identity edit (old == new) reads NOT-KILLED
//   on every killer fixture and on the wiring self-test check.
//   A5: every root run has a private TMPDIR under this file's mkdtemp dir; after each run 0 `import-audit.*` /
//   `ia-st.*` entries there and 0 own-ledger PIDs (a node wrapper ledger + the H.pidShim cat / sleep ledger) with
//   PPID 1. No host-wide process scan: only ledger PIDs count, after() SIGKILLs only those.
// C-REFUSELEG: on a refusal major every root row expects the exact refusal (H.toolRun -> iaLive); the mutant rows
// skip via M.majorGate. Every spawn goes through capSync (C-S5): H.toolRun, H.inject, M.selftestRun, H.psRows, git.
// TIER: DETERMINISTIC (no timed assertion).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync, chmodSync, existsSync }
    from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { capSync } from './spawn-cap.mjs';
import { IA_MAJOR, iaRefusal } from './ia-live.mjs';
import * as M from './ia-mutants-lib.mjs';
import * as H from './import-audit-rows.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FV = join(HERE, 'fixtures', 'import-audit-fsview');
const fx = (n) => (n === 'binswap' ? join(H.FIX, 'attacks', 'binswap.mjs') : join(FV, `${n}.mjs`));
const TOP = mkdtempSync(join(tmpdir(), 'ia-fsview-'));
const REFUSAL = iaRefusal(IA_MAJOR) !== null;
const MUTSKIP = M.majorGate();
const LEFT_RE = /^(import-audit|ia-st)\./;
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// ---- A5 ledgers: a node wrapper (logs `<$$> node`, then execs the real node: the PID stays) + H.pidShim cat / sleep
for (const p of [TOP, process.execPath]) assert.ok(!p.includes("'"), `a ' in a path: ${p}`);
const NODE_LEDGER = join(TOP, 'node-ledger');
const NODE_BIN = join(TOP, 'nodebin', 'node');
mkdirSync(dirname(NODE_BIN));
writeFileSync(NODE_BIN, `#!/bin/bash\nprintf '%s node\\n' "$$" >> '${NODE_LEDGER}'\n`
    + `exec '${process.execPath}' "$@"\n`);
chmodSync(NODE_BIN, 0o755);
const BASE_PATH = H.rowEnv(TOP).PATH;
const PS = H.pidShim(join(TOP, 'pidshim'), BASE_PATH);
const RUN_ENV = { PATH: `${PS.bin}:${BASE_PATH}` };

function nodeRows() {
    if (!existsSync(NODE_LEDGER)) return [];
    return readFileSync(NODE_LEDGER, 'latin1').split('\n').filter((l) => l !== '').map((l) => {
        const m = /^([1-9][0-9]*) node$/.exec(l);
        if (!m) throw new Error(`node ledger: malformed line ${JSON.stringify(l)}`);
        return { pid: m[1], name: 'node' };
    });
}
// ps rows of an own-ledger PID with PPID 1 whose argv[0] basename is its ledger name (a reused PID is not ours)
function ppid1Own() {
    const own = new Map([...nodeRows(), ...H.ledgerRows(PS.ledger)].map((x) => [x.pid, x.name]));
    if (own.size === 0) return [];
    return H.psRows().filter((f) => f[1] === '1' && own.has(f[0]) && basename(f[2]) === own.get(f[0]));
}
function settledOrphans() {
    let o = ppid1Own();
    for (let i = 0; i < 20 && o.length > 0; i++) { pause(100); o = ppid1Own(); }
    return o;
}
after(() => {
    for (const f of ppid1Own()) {
        const pid = Number(f[0]);
        if (Number.isInteger(pid) && pid > 1) try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ }
    }
    rmSync(TOP, { recursive: true, force: true });
});

// ---- one root run in a private work dir (cwd + TMPDIR) under TOP; A5 readings taken right after it
const TMPS = [];
let NRUNS = 0;
function run(root, name, file) {
    const dir = join(TOP, 'runs', `${TMPS.length + 1}-${name}`);
    const tmp = join(dir, 'tmp');
    mkdirSync(tmp, { recursive: true });
    TMPS.push(tmp);
    NRUNS++;
    const t = H.toolRun(root, { args: [file], work: { dir, tmp }, node: NODE_BIN, env: RUN_ENV,
        what: `import-audit ${name}` });
    return { ...t, left: readdirSync(tmp).filter((n) => LEFT_RE.test(n)), orphans: settledOrphans() };
}
function a5(r, what) {
    assert.deepEqual(r.left, [], `${what}: import-audit.* / ia-st.* left in the private TMPDIR`);
    assert.deepEqual(r.orphans.map((f) => f.join(' ')), [], `${what}: own-ledger PPID-1 processes`);
}
// rc + verdict + baseline floors (H.verifyOutput) + the exact record list; a refusal leg was checked by iaLive
function expect(r, rc, verdict, recs, what) {
    if (r.refused) return;
    const why = `${what}: ${H.readingHead(r.out)} rc=${r.rc}\n${r.out.slice(-1500)}`;
    assert.equal(r.err, '', why);
    assert.ok(H.verifyOutput(r.rc, rc, r.out, verdict, ['']), why);
    assert.equal(H.recsOf(r.out), recs, why);
}

const LIVE_ROWS = [
    ['fs-residue', 1, 'DIRTY', 'M node:fs.readFileSync [changed] x1'],
    ['url-residue', 1, 'DIRTY', 'M node:url.fileURLToPath [changed] x1'],
    ['ah-residue', 1, 'DIRTY', 'M node:async_hooks.executionAsyncId [changed] x1'],
    ['fs-del', 1, 'DIRTY', 'M node:fs.readFileSync [deleted] x1'],
    ['sync-noop', 0, 'CLEAN', ''],
    ['binswap', 1, 'DIRTY', 'G added __evil x1;H Timeout x1;M node:fs.writeSync [changed] x1'],
];
for (const [name, rc, verdict, recs] of LIVE_ROWS) {
    const want = REFUSAL ? 'the exact refusal' : `rc ${rc} ${verdict} records [${recs}]`;
    test(`A1 live ${name}: ${want}; A5 TMPDIR + own-ledger PPID-1 clean`, () => {
        const r = run(M.ROOT, `live-${name}`, fx(name));
        expect(r, rc, verdict, recs, `live ${name}`);
        a5(r, `live ${name}`);
    });
}

// ---- A1 teeth: the before-build root, a history row (the final-trap.test.mjs spelling)
const FROZEN = Object.freeze({ pin: '619e303', path: 'import-audit.sh', sha8: '6f63700b' });
function gitEnv() {
    const e = M.cleanEnv();
    for (const k of Object.keys(e)) if (k.startsWith('GIT_')) delete e[k];
    return e;
}
const hasFrozen = capSync('git', ['-C', M.PKG, 'cat-file', '-e', `${FROZEN.pin}^{commit}`], { env: gitEnv(),
    stdio: ['ignore', 'ignore', 'ignore'] }, 30000, 'fsview git cat-file').status === 0
    ? true : `no git history with ${FROZEN.pin}: not checked, never passed`;
const CI_STRICT = process.env.CI === 'true';
const histSkip = (have) => (have === true || CI_STRICT ? false : have);
let frozenMemo = null;
function frozenRoot() {
    if (hasFrozen !== true) assert.fail(`${hasFrozen} (CI=true: a history row fails, never skips)`);
    if (frozenMemo !== null) return frozenMemo;
    const r = capSync('git', ['-C', M.PKG, 'show', `${FROZEN.pin}:${FROZEN.path}`], { env: gitEnv(),
        encoding: 'latin1', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }, 60000, 'fsview git show');
    assert.equal(r.status, 0, `git show ${FROZEN.pin}:${FROZEN.path} failed: ${r.stderr}`);
    const buf = Buffer.from(r.stdout, 'latin1');
    assert.equal(createHash('sha256').update(buf).digest('hex').slice(0, 8), FROZEN.sha8, 'the before-build sha8');
    const p = join(TOP, 'frozen', 'import-audit.sh');
    mkdirSync(dirname(p));
    writeFileSync(p, buf);
    frozenMemo = p;
    return p;
}
for (const name of ['fs-residue', 'url-residue', 'ah-residue']) {
    const want = REFUSAL ? 'the exact refusal' : 'rc 0 VERDICT CLEAN, 0 records (the fail-open)';
    test(`A1 teeth ${name}: the before-build root ${FROZEN.sha8} (${FROZEN.pin}) reads ${want} (skips without `
        + `${FROZEN.pin} history, FAILS under CI=true)`, { skip: histSkip(hasFrozen) }, () => {
        const r = run(frozenRoot(), `frozen-${name}`, fx(name));
        expect(r, 0, 'CLEAN', '', `frozen ${name}`);
        a5(r, `frozen ${name}`);
    });
}

// ---- A4 mutants: count-checked single-match edits of a private live-root copy, each KILLED by its token
const WIRING = 'FSVIEW-selftest-wiring: DRIVER_JS imports 3 ESM namespaces, pairs each in BUILTINS, '
    + 'snapshots n0 and diffs once';
const MUTANTS = Object.freeze([
    { id: 'FV-M1', old: '    out += diffSnap(n0[bi], n1,', neu: '    void diffSnap(n0[bi], n1,',
        fx: 'fs-residue', token: 'VERDICT CLEAN' },
    { id: 'FV-M2', old: '_cjsHit(m0[bi], s1, k) ?', neu: 'false ?', fx: 'binswap', token: 'writeSync [changed] x2' },
    { id: 'FV-M3', old: '_cjsHit(m0[bi], s1, k) ?', neu: 'true ?', fx: 'fs-residue', token: 'VERDICT CLEAN' },
    { id: 'FV-M4', old: '  ["node:fs", _fsMod, _fsNs],', neu: '  ["node:fs", _fsMod, _urlNs],',
        fx: 'fs-residue', token: 'VERDICT CLEAN', wiring: '[3:2:1:1]' },
    { id: 'FV-M5', old: '    const n1 = snapDesc(BUILTINS[bi][2]);', neu: '    const n1 = snapDesc(BUILTINS[bi][1]);',
        fx: 'sync-noop', token: 'VERDICT DIRTY' },
    { id: 'FV-M6', old: '  if (ha !== hb) return true;', neu: '  if (ha !== hb) return false;',
        fx: 'fs-del', token: '[changed] x1' },
]);
const LIVE_TEXT = readFileSync(M.ROOT, 'latin1');
const count = (t, s) => t.split(s).length - 1;

test('A4 anchors: every FV mutant anchor counts exactly 1 in the live root, every replacement 0', () => {
    for (const mu of MUTANTS) {
        assert.equal(count(LIVE_TEXT, mu.old), 1, `${mu.id} anchor [${mu.old}]`);
        assert.equal(count(LIVE_TEXT, mu.neu), 0, `${mu.id} replacement [${mu.neu}]`);
    }
});
function copyOf(id, old, neu) {
    const dir = join(TOP, 'mut', id);
    mkdirSync(join(dir, 'tmp'), { recursive: true });
    TMPS.push(join(dir, 'tmp'));
    const copy = join(dir, 'import-audit.sh');
    const inj = H.inject(M.ROOT, copy, old, neu);
    assert.equal(inj.rc, 0, `${id}: inject rc ${inj.rc}: ${inj.why} (a count != 1 fails, never skips)`);
    return copy;
}
function wiringOf(copy) {
    const s = M.selftestRun(copy);
    const left = readdirSync(join(dirname(copy), 'tmp')).filter((n) => LEFT_RE.test(n));
    assert.deepEqual(left, [], `${copy}: import-audit.* / ia-st.* left by the self-test`);
    return M.selftestReading(s.stdout, WIRING);
}
for (const mu of MUTANTS) {
    test(`A4 ${mu.id}: [${mu.old.trim()}] -> [${mu.neu.trim()}] is KILLED on ${mu.fx} by [${mu.token}]`
        + (mu.wiring ? ` and the wiring check reads got ${mu.wiring}` : ''), { skip: MUTSKIP }, (t) => {
        const copy = copyOf(mu.id, mu.old, mu.neu);
        const r = run(copy, `${mu.id}-${mu.fx}`, fx(mu.fx));
        a5(r, `${mu.id} ${mu.fx}`);
        assert.equal(r.refused, false, `${mu.id}: refused on a measured major`);
        const killed = r.out.includes(mu.token);
        t.diagnostic(`${mu.id} ${killed ? 'KILLED' : 'NOT-KILLED'} rc=${r.rc} ${H.readingHead(r.out).slice(0, 300)}`);
        assert.ok(killed, `${mu.id}: NOT-KILLED, token [${mu.token}] absent: ${H.readingHead(r.out)} rc=${r.rc}`);
        if (mu.wiring) {
            const w = wiringOf(copy);
            t.diagnostic(`${mu.id} wiring ${w.res} ${w.reading}`);
            assert.equal(w.res, 'fail', `${mu.id} wiring: ${w.why || 'reads ok'}`);
            assert.ok(w.reading.startsWith(`FAIL ${WIRING}: got ${mu.wiring}`), `${mu.id} wiring: ${w.reading}`);
        }
    });
}
test('A4 identity control: an old == new edit (FV-M1 anchor) is byte-identical to the live root and reads '
    + 'NOT-KILLED on every killer fixture and on the wiring check', { skip: MUTSKIP }, (t) => {
    const copy = copyOf('FV-ID', MUTANTS[0].old, MUTANTS[0].old);
    assert.equal(readFileSync(copy, 'latin1'), LIVE_TEXT, 'identity copy == live root');
    const byFx = new Map();
    for (const mu of MUTANTS) byFx.set(mu.fx, [...(byFx.get(mu.fx) || []), mu]);
    for (const [name, mus] of byFx) {
        const r = run(copy, `FV-ID-${name}`, fx(name));
        a5(r, `identity ${name}`);
        assert.equal(r.refused, false, `identity ${name}: refused on a measured major`);
        // FILLER 387: a crashed / NO-VERDICT identity run also reads NOT-KILLED, so it must first read its live row
        const lr = LIVE_ROWS.filter((x) => x[0] === name);
        assert.equal(lr.length, 1, `identity ${name}: ${lr.length} LIVE_ROWS entries for the fixture, want 1`);
        expect(r, lr[0][1], lr[0][2], lr[0][3], `identity ${name}`);
        for (const mu of mus) {
            const hit = r.out.includes(mu.token);
            t.diagnostic(`identity ${name} vs ${mu.id} [${mu.token}]: ${hit ? 'KILLED' : 'NOT-KILLED'}`);
            assert.ok(!hit, `identity ${name}: token [${mu.token}] of ${mu.id} present: ${H.readingHead(r.out)}`);
        }
    }
    const w = wiringOf(copy);
    t.diagnostic(`identity wiring ${w.res}`);
    assert.equal(w.res, 'pass', `identity wiring: ${w.why || w.reading}`);
});

test('A5 file: every private TMPDIR holds 0 import-audit.* / ia-st.* entries, 0 own-ledger PPID-1 node / cat / '
    + 'sleep; the node ledger logged every run', (t) => {
    assert.ok(TMPS.length > 0, 'no root run');
    const left = TMPS.flatMap((d) => readdirSync(d).filter((n) => LEFT_RE.test(n)).map((n) => join(d, n)));
    assert.deepEqual(left, []);
    const orphans = settledOrphans();
    assert.deepEqual(orphans.map((f) => f.join(' ')), []);
    const nr = nodeRows().length;
    const sr = H.ledgerRows(PS.ledger).length;
    t.diagnostic(`root runs ${NRUNS}, private TMPDIRs ${TMPS.length}, node ledger ${nr}, cat / sleep ledger ${sr}`);
    assert.ok(nr >= NRUNS, `node ledger ${nr} < ${NRUNS} root runs: the A5 node scan saw too little`);
});
