// test/bytecode-budget-ctxmut-offline-b.test.mjs -- L12 G3: offline mutants of bytecode-budget --context, file b of
// a / b / c. Each mutant is one edit of the root, run once with --self-test and judged by its designed FAIL rows
// (test/bytecode-budget-ctxmut-lib.mjs). Only KILLED is green: SURVIVED, WRONG-REASON, TIMEOUT and ERROR are red.
const FILE = 'b', PLANNED = 12;
const IDS = [
    'R2-SUM-OVER',
    'R4-EVAL', 'R4-WITH', 'R4-NEWFN', 'R4-TWOCTX', 'R4-NOCELL-OPERAND',
    'R7-REG-MISSING', 'R7-REG-DUP', 'R7-REG-BAD', 'R7-FRAME-MISSING',
    'ABSENT-OFF', 'OPSET-UNLISTED-OFF',
];
// ---- from here on the a / b / c files hold the same text (checked by the meta file) ----
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { TITLES, SELFTEST_CAP, rowsOf, roots, privateTmp, cleanEnv, makeVariant, runSelfTest, parseSelfTest, isTitle,
    classifyOffline } from './bytecode-budget-ctxmut-lib.mjs';

// yield once before each test, so a file death still shows the reports of the tests that ended before it
beforeEach(() => new Promise((r) => setImmediate(r)));

const OPTS = { skip: process.platform === 'win32' ? 'bash script: POSIX hosts only' : false };
const FLOOR = 119;   // a floor, not a pin: a new self-test row may join
const rt = roots(), tmp = privateTmp(), env = cleanEnv({ TMPDIR: tmp.dir });
after(() => tmp.drop());
const ran = [];

// the one control run: the same root text the variants are cut from, in a private directory of its own
let ctl = null;
function control() {
    if (ctl !== null) return ctl;
    const dir = mkdtempSync(join(tmp.dir, 'control-'));
    try {
        const path = join(dir, 'bytecode-budget.sh');
        writeFileSync(path, rt.root);
        ctl = runSelfTest(path, env, SELFTEST_CAP);
    } finally { rmSync(dir, { recursive: true, force: true }); }
    return ctl;
}

test(`ctxmut offline ${FILE}: the unmutated root is green and holds every designed title`, OPTS, (t) => {
    t.diagnostic(`src ${rt.shaSrc} root ${rt.shaRoot}${rt.override ? ` OVERRIDE ${rt.override}` : ''}`);
    const t0 = Date.now(), { r, err } = control();
    assert.equal(err, undefined, `the control run: ${err && err.message}`);
    const c = parseSelfTest(r.stdout);
    t.diagnostic(`control: exit ${r.status}, ${c.ok.length} ok, ${c.fail.length} FAIL, ${Date.now() - t0} ms`);
    assert.equal(r.status, 0, `the control run: exit ${r.status}\n${r.stdout}\n${r.stderr}`);
    assert.deepEqual(c.fail, []);
    assert.equal(c.last, `self-test: ${c.ok.length} check(s) ok`);
    assert.ok(c.ok.length >= FLOOR, `${c.ok.length} ok lines, want >= ${FLOOR}`);
    for (const n of Object.keys(TITLES)) {
        assert.equal(c.ok.filter((x) => isTitle(x, n)).length, 1, `ok titles that start "ctx: ${TITLES[n]}"`);
    }
});

for (const id of IDS) {
    test(`ctxmut offline ${FILE}: ${id} is KILLED by its designed rows`, OPTS, (t) => {
        const row = rowsOf('offline').find((m) => m.id === id);
        assert.ok(row, `${id}: not an offline row of the table`);
        const { kill, got } = row.offline, c = control(), t0 = Date.now();
        const v = makeVariant(row, 'offline', rt, tmp.dir);
        let s = {};
        if (!v.applyErr) {
            try { s = runSelfTest(v.path, env, SELFTEST_CAP); ran.push(id); } finally { v.drop(); }
        }
        const o = classifyOffline({ ...s, applyErr: v.applyErr, kill, got, control: c.r, shaV: v.shaV, shaC: v.shaC });
        t.diagnostic(`${id}: ${o.kind} variant ${o.shaV} control ${o.shaC} ${Date.now() - t0} ms -- ${o.why}`);
        assert.ok(o.kind === 'KILLED', `${id}: ${o.kind}: ${o.why}`);
    });
}

test(`ctxmut offline ${FILE}: all ${PLANNED} planned mutants ran`, OPTS, () => {
    assert.equal(IDS.length, PLANNED);
    assert.deepEqual(ran, IDS, `${ran.length} of ${PLANNED} planned mutants ran`);
});

test(`ctxmut offline ${FILE}: 0 entries left in the private TMPDIR`, OPTS, () => {
    assert.deepEqual(tmp.left(), []);
});
