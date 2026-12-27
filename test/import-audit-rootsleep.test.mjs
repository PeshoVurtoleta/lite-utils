// test/import-audit-rootsleep.test.mjs -- C-ROOTSLEEP (ia-140 bursts s11 + s12, rootsleep/DELTA-ROOTSLEEP.md RS-5 +
// DELTA-ROOTSLEEP-A1.md RS-15, ASSERTIONS A1' / A2' / A4' / A5'; SPEC C-ROOTSLEEP, C-HELP, C-S5). The root fail-open:
// a watchdog `sleep` that fails (exit 1, exit 127 = ENOENT, SIGTERM = 143) exited the watchdog under errexit, the fd
// 1/3 drain lost its bound, and a detached descendant holding fd 1/3 read VERDICT CLEAN rc 0. The fix records the
// sleep rc, still fires the bound (the tflag write is `|| true` too) and names `watchdog failed (sleep exit <rc>)`
// first in the canary and run reason chains.
// Rows: ONE --self-test of a private copy of the live root; each of the 6 C-ROOTSLEEP labels reads ok (3 loop checks,
// the run chain, the canary chain with the canary node alive, the TMP plant). ONE --self-test of the twin = a copy of
// the live root with only RS-2's line put back to the bare `    sleep "$TIMEOUT"` (exact-once, count-checked, split /
// join); exactly the 6 labels read FAIL with the A2' readings, nothing else turns red.
// A5': the stub appends each detached descendant PID to IA_STUB_DETACH_LEDGER (a file beside, not inside, the run's
// TMPDIR, which the root's EXIT trap empties). After each run the ledger holds exactly 4 PIDs (3 loop checks + the
// plant) and every one is gone: its number is free, or its owner was born after the ledger's last line
// (test/pid-identity.mjs); the private TMPDIR holds no entry. No host-wide process scan: after() SIGKILLs only a
// ledger PID still ours by that rule that ps still shows as a `/bin/sleep 5` process group leader.
// No real node spawn (C-HELP: --self-test dispatches before the node read): no refusal-leg skip. Every spawn goes
// through capSync (C-S5), each capped at M.SELFTEST_CAP; the twin holds each descendant 5 s: about 30 s per twin run.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync, chmodSync, existsSync }
    from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { capSync } from './spawn-cap.mjs';
import { rec, fileBy, alive } from './pid-identity.mjs';
import * as M from './ia-mutants-lib.mjs';
import * as H from './import-audit-rows.mjs';

const TOP = mkdtempSync(join(tmpdir(), 'ia-rootsleep-'));
const LOOP = [1, 127, 143].map((rc) =>
    `RS-selftest-wdog-${rc}: watchdog sleep fails with rc ${rc} -> canary NO-VERDICT names it, 0 module runs`);
const L_RUN = 'RS-selftest-wdog-run: run 1 watchdog sleep fails while node runs -> run chain names it before timed out';
const L_CANARY = 'RS-selftest-wdog-canary: canary node alive, '
    + 'sleep exits 127 -> canary chain names it before timed out';
const L_PLANT = 'RS-selftest-wdog-plant: wdog + timeout files unwritable -> '
    + 'kills still fire, reason reads sleep exit ?';
const LABELS = [...LOOP, L_RUN, L_CANARY, L_PLANT];
// A2' twin readings, in self-test order
const TWIN_FAILS = [
    ...LOOP.map((l) => `FAIL ${l}: got [0:0:2:0] want [2:1:0:1]`),
    `FAIL ${L_RUN}: got [2:0] want [2:1]`,
    `FAIL ${L_CANARY}: got [0:0:2] want [2:1:0]`,
    `FAIL ${L_PLANT}: got [2:1:0:0] want [2:1:0:1]`,
];
const FIXED = '    sleep "$TIMEOUT" || printf \'%s\\n\' "$?" > "$wfail" || true\n';
const OLD = '    sleep "$TIMEOUT"\n';
const TFLAG = '    printf \'1\\n\' > "$tflag" || true\n';
const TFLAG_OLD = '    printf \'1\\n\' > "$tflag"\n';
const HOLD = '/bin/sleep 5';
const LEDGER_N = 4;
// every ledger PID of this file's runs -> its { pid, by } record: after() kills only those still HOLD group leaders
const PIDS = new Map();

after(() => {
    const left = [...PIDS.values()].filter((r) => alive(r)).map((r) => r.pid);
    if (left.length > 0) {
        const r = capSync('ps', ['-o', 'pid=,pgid=,args=', '-p', left.join(',')], { encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'] }, 30000, 'ps of this file\'s ledger PIDs');
        for (const l of String(r.stdout).split('\n')) {
            const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l);
            if (m !== null && m[1] === m[2] && m[3].trim() === HOLD && PIDS.has(Number(m[1]))) {
                try { process.kill(Number(m[1]), 'SIGKILL'); } catch { /* already gone */ }
            }
        }
    }
    rmSync(TOP, { recursive: true, force: true });
});

// one --self-test of `text` as a private root copy (the M.selftestRun spawn shape + IA_STUB_DETACH_LEDGER) + A5'
function selftest(name, text) {
    const dir = join(TOP, name);
    mkdirSync(join(dir, 'tmp'), { recursive: true });
    const copy = join(dir, 'import-audit.sh');
    const ledger = join(dir, 'ledger');
    writeFileSync(copy, text, 'latin1');
    chmodSync(copy, 0o755);
    let r, pids = [];
    try {
        r = capSync('/bin/bash', [copy, '--self-test'], { cwd: dir,
            env: H.rowEnv(join(dir, 'tmp'), { IA_STUB_DETACH_LEDGER: ledger }), encoding: 'latin1',
            stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }, M.SELFTEST_CAP, `--self-test of ${copy}`);
    } finally {   // FILLER 373: a capSync throw (its cap) still hands the ledger's pids to after(); the throw stands
        pids = existsSync(ledger)
            ? readFileSync(ledger, 'latin1').split('\n').filter((l) => l !== '').map(Number) : [];
        for (const p of pids) if (Number.isInteger(p) && p > 1) PIDS.set(p, rec(p, fileBy(ledger)));
    }
    const left = pids.filter((p) => !PIDS.has(p) || alive(PIDS.get(p)));   // no PID at all: red as before
    return { status: r.status, stdout: String(r.stdout), pids, left, tmp: readdirSync(join(dir, 'tmp')) };
}

const LIVE = readFileSync(M.ROOT, 'latin1');
let LIVE_RUN = null;
let TWIN_RUN = null;
const liveRun = () => (LIVE_RUN === null ? (LIVE_RUN = selftest('live', LIVE)) : LIVE_RUN);
const count = (t, s) => t.split(s).length - 1;

test('anchor: the live root holds the RS-2 and RS-9 lines once each, the bare watchdog / tflag lines 0 times', () => {
    assert.equal(count(LIVE, FIXED), 1, 'RS-2 line count');
    assert.equal(count(LIVE, OLD), 0, 'bare watchdog sleep line count');
    assert.equal(count(LIVE, TFLAG), 1, 'RS-9 tflag line count');
    assert.equal(count(LIVE, TFLAG_OLD), 0, 'bare tflag line count');
});

for (const label of LABELS) {
    test(`A1' live: label ${label} reads ok`, () => {
        const c = liveRun();
        const s = M.selftestReading(c.stdout, label);
        assert.equal(s.res, 'pass', `res ${s.res} (${s.why || s.reading}); self-test rc ${c.status}`);
    });
}
test('A4\' live: --self-test rc 0, 0 FAIL lines, last line "self-test: 81 check(s) ok" (N0 74 + 6 + 1)', () => {
    const c = liveRun();
    const ls = c.stdout.replace(/\n$/, '').split('\n');
    assert.equal(c.status, 0, c.stdout.slice(-2000));
    assert.equal(ls.filter((l) => l.startsWith('FAIL ')).length, 0);
    assert.equal(ls[ls.length - 1], 'self-test: 81 check(s) ok');
});
test('A5\' live: the ledger holds exactly 4 descendant PIDs, none alive; the private TMPDIR empty', () => {
    const c = liveRun();
    assert.equal(c.pids.length, LEDGER_N, `ledger PIDs [${c.pids.join(' ')}]`);
    assert.deepEqual(c.left, [], `ledger PIDs alive after the live self-test: ${c.left.join(' ')}`);
    assert.deepEqual(c.tmp, []);
});

test('A2\' twin: RS-2 put back -> exactly the 6 labels FAIL with the A2\' readings, every other check ok', () => {
    assert.equal(count(LIVE, FIXED), 1, 'twin anchor count');
    TWIN_RUN = selftest('twin', LIVE.split(FIXED).join(OLD));
    const c = TWIN_RUN;
    const fails = c.stdout.split('\n').filter((l) => l.startsWith('FAIL '));
    assert.equal(c.status, 1, `twin self-test rc ${c.status}`);
    assert.deepEqual(fails, TWIN_FAILS);
    for (const label of LABELS) {
        const s = M.selftestReading(c.stdout, label);
        assert.equal(s.res, 'fail', `label [${label}]: res ${s.res} (${s.why})`);
        assert.ok(s.reading.startsWith(`FAIL ${label}: got [`) && s.reading.includes('|  msg ['),
            `label [${label}]: ${s.reading}`);
    }
    assert.ok(M.selftestReading(c.stdout, L_RUN).reading.includes('fd-3 check failed in run 1'),
        'L-run twin msg names the fd-3 check');
    assert.ok(M.selftestReading(c.stdout, L_CANARY).reading.includes('VERDICT CLEAN'),
        'L-canary twin msg reads VERDICT CLEAN (the fail-open)');
});
test('A5\' twin: the ledger holds exactly 4 descendant PIDs, none alive; the private TMPDIR empty', () => {
    assert.notEqual(TWIN_RUN, null, 'the twin row did not run');
    assert.equal(TWIN_RUN.pids.length, LEDGER_N, `ledger PIDs [${TWIN_RUN.pids.join(' ')}]`);
    assert.deepEqual(TWIN_RUN.left, [], `ledger PIDs alive after the twin self-test: ${TWIN_RUN.left.join(' ')}`);
    assert.deepEqual(TWIN_RUN.tmp, []);
});
