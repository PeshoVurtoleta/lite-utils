// test/suite-run-selftest.test.mjs -- lanes r4 lane S, B2: the node:test gate of `suite-run.sh --self-test`
// (the runner's own canned checks over fake tools).
// Contract (PLAN-G1 B2): lines `ok <ID> ...` / `FAIL <ID> ...: <got>` + `  want: <want>`; last line
// `self-test: <N> check(s) ok` (exit 0) or `self-test: <F> check(s) FAILED (<N> ok)` (exit 1); one private
// sr-st.* dir under TMPDIR, removed at exit; the self-test never starts node.
// The row count is NOT pinned (G2 adds rows): the summary N must equal the number of `ok ` lines.
//   ST1  two runs in ONE private TMPDIR pass (exit 0, every line `ok `, summary N = ok-line count), leave 0 entries;
//        PATH starts with a fake `node` (ledger + exit 97) and NODE names it: the ledger must not exist afterwards.
//   ST2  teeth: a root copy with ONE exact-once edit of the verdict map
//          from  SAME) x=0 ;; DIFF) x=1 ;; NO-VERDICT) x=2 ;;
//          to    ZERO) x=0 ;; SAME) x=0 ;; DIFF) x=1 ;; NO-VERDICT) x=2 ;;
//        (the runner then accepts VERDICT ZERO): exit 1, a `FAIL C15` line (the ZERO conformance row), 0 entries left.
//   ST3  `--self-test` takes no other argument: four argument shapes each rc 2, stdout empty, stderr exactly
//        2 lines (`suite-run: ...`, `VERDICT NO-VERDICT`), and no self-test dir made.
// The 14 B2 mutants of PLAN-G1 TASK 8 live in the lane evidence (not in npm test).
// Spawns only via capSync (spawn-cap.mjs; S5 census).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, chmodSync, realpathSync, readdirSync }
    from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = dirname(dirname(fileURLToPath(import.meta.url)));
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const BASH = '/bin/bash';
const ROOT = process.env.SUITE_RUN_ROOT || join(PKG, 'suite-run.sh');
const ST_CAP = 300000;
const ARG_CAP = 30000;
// the ZERO conformance row ("X5 (D-5) VERDICT ZERO -> nonconforming"), read from a live mutant run
const ZERO_ID = 'C15';

function cleanEnv(extra = {}) {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_')) delete e[k];
    for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS',
        'NODE_TEST_CONTEXT', 'EDITOR',
        'VISUAL', 'TMPDIR', 'OUTDIR', 'ME', 'OUT_NAMES', 'POSIXLY_CORRECT', 'SHELLOPTS', 'BASH_ENV', 'ENV', 'CDPATH',
        'SUITE_RUN_ROOT']) delete e[k];
    e.NODE_V8_COVERAGE = undefined;   // node re-adds a deleted NODE_V8_COVERAGE (memory b43): set it undefined
    return { ...e, ...extra };
}
const msg = (r) => `rc=${r.status}\n--- stdout\n${String(r.stdout).slice(-4000)}`
    + `\n--- stderr\n${String(r.stderr).slice(-4000)}`;

let TOP = null, seq = 0;
function mk(name) {
    if (TOP === null) TOP = realpathSync(mkdtempSync(join(tmpdir(), 'srst-')));
    const d = join(TOP, `${name}-${++seq}`); mkdirSync(d, { recursive: true }); return d;
}
after(() => { if (TOP !== null) rmSync(TOP, { recursive: true, force: true }); });

function editOnce(text, from, to, what) {
    const n = text.split(from).length - 1;
    assert.equal(n, 1, `${what}: the anchor ${JSON.stringify(from)} matched ${n} times (want 1)`);
    const out = text.replace(from, () => to);
    assert.notEqual(out, text, `${what}: the edit changed nothing`);
    return out;
}

// a fake node first on PATH and in NODE: records any start in a ledger, exits 97
function fakeNode() {
    const d = mk('fakenode');
    const ledger = join(d, 'ledger.txt');
    const bin = join(d, 'node');
    writeFileSync(bin, `#!/bin/sh\necho "started $*" >> '${ledger}'\nexit 97\n`);
    chmodSync(bin, 0o755);
    return { d, bin, ledger };
}
function runRoot(root, args, tmp, fake, cap, what) {
    const cwd = mk('cwd');
    const env = cleanEnv({ PWD: cwd, TMPDIR: tmp });
    if (fake) { env.PATH = fake.d + delimiter + (process.env.PATH || ''); env.NODE = fake.bin; }
    return capSync(BASH, [root, ...args], { cwd, env, encoding: 'utf8', maxBuffer: 1 << 26 }, cap, what);
}
const lines = (s) => String(s).split('\n').filter((l, i, a) => !(i === a.length - 1 && l === ''));
const entries = (tmp) => readdirSync(tmp).sort();

test('ST1 --self-test passes twice in one private TMPDIR: all lines ok, summary = ok count, 0 left, no node',
    { skip }, () => {
    const tmp = mk('tmp');
    const fake = fakeNode();
    for (let k = 1; k <= 2; k++) {
        const r = runRoot(ROOT, ['--self-test'], tmp, fake, ST_CAP, `suite-run --self-test run ${k}`);
        assert.equal(r.status, 0, `run ${k}\n${msg(r)}`);
        const L = lines(r.stdout);
        assert.ok(L.length >= 2, `run ${k}: too few lines\n${msg(r)}`);
        const m = /^self-test: ([0-9]+) check\(s\) ok$/.exec(L[L.length - 1]);
        assert.ok(m, `run ${k}: last line is not the ok summary\n${msg(r)}`);
        const body = L.slice(0, -1);
        assert.ok(body.every((l) => l.startsWith('ok ')), `run ${k}: a non-ok line\n${msg(r)}`);
        assert.ok(!/^FAIL /m.test(r.stdout), `run ${k}: a FAIL line\n${msg(r)}`);
        assert.equal(Number(m[1]), body.length, `run ${k}: summary count != number of ok lines`);
        assert.deepEqual(entries(tmp), [], `after run ${k}: entries left in the private TMPDIR`);
        assert.equal(existsSync(fake.ledger), false, `run ${k}: the self-test started node: ${
            existsSync(fake.ledger) ? readFileSync(fake.ledger, 'utf8') : ''}`);
    }
});

test('ST2 teeth: a root copy that accepts VERDICT ZERO fails the ZERO conformance row (C15), exit 1, 0 entries left',
    { skip }, () => {
    const p = join(mk('mut'), 'suite-run.sh');
    writeFileSync(p, editOnce(readFileSync(ROOT, 'latin1'), 'SAME) x=0 ;; DIFF) x=1 ;; NO-VERDICT) x=2 ;;',
        'ZERO) x=0 ;; SAME) x=0 ;; DIFF) x=1 ;; NO-VERDICT) x=2 ;;', 'ST2 mutant'), 'latin1');
    chmodSync(p, 0o755);
    const tmp = mk('muttmp');
    const r = runRoot(p, ['--self-test'], tmp, null, ST_CAP, 'suite-run --self-test (ST2 mutant)');
    assert.equal(r.status, 1, msg(r));
    const L = lines(r.stdout);
    assert.match(L[L.length - 1], /^self-test: [0-9]+ check\(s\) FAILED \([0-9]+ ok\)$/, msg(r));
    const fails = L.filter((l) => l.startsWith('FAIL '));
    assert.ok(fails.length >= 1, `no FAIL line\n${msg(r)}`);
    assert.ok(fails.some((l) => l.startsWith(`FAIL ${ZERO_ID} `)), `no FAIL ${ZERO_ID} line\n${msg(r)}`);
    assert.deepEqual(entries(tmp), [], 'entries left in the private TMPDIR');
});

test('ST3 --self-test takes no other argument: four shapes each rc 2, empty stdout, 2 stderr lines, no self-test dir',
    { skip }, () => {
    const shapes = [['--self-test', 'x'], ['x', '--self-test'], ['--self-test', '--timeout=3'], ['--self-test=1']];
    for (const args of shapes) {
        const tmp = mk('tmp');
        const r = runRoot(ROOT, args, tmp, null, ARG_CAP, `suite-run ${args.join(' ')}`);
        const what = `${JSON.stringify(args)}\n${msg(r)}`;
        assert.equal(r.status, 2, what);
        assert.equal(r.stdout, '', what);
        const E = lines(r.stderr);
        assert.equal(E.length, 2, what);
        assert.match(E[0], /^suite-run: /, what);
        assert.equal(E[1], 'VERDICT NO-VERDICT', what);
        assert.deepEqual(entries(tmp), [], `${JSON.stringify(args)}: entries left in the private TMPDIR`);
    }
});
