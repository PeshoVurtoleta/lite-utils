// test/suite-run-audit.test.mjs -- suite-run audit fixes SR-B1 (burst sr-150-fix, helper H-A): rows A1-A8 + A8b.
// Oracle = PLAN-A ASSERTIONS A1-A8 and the ruling Q-SR150-HIDDEN-ONLY (a), written from the spec texts X7 / X2 / X1,
// never from the runner's code. Tier: DETERMINISTIC (fake tools in a private mkdtemp dir, `--node /bin/sh`, no node
// started by the runner). Every spawn goes through capSync (a timeout is a named failure first).
// Legend (PLAN-A): D = private dir, T = D/tools (fake tools, one ledger line per start), P = D/pkg, pair x =
// P/bench/lite/x/{before.mjs, after.mjs, lite.conf}. REF(m) = exit 2, stderr exactly `suite-run: m` then
// `VERDICT NO-VERDICT`, stdout empty, 0 spawns, no baseline directory, the run's TMPDIR empty.
// Two builds: NEW = LIVE root (env SUITE_RUN_ROOT, else PKG/suite-run.sh); OLD = the root of commit 925c893 read from
// git history, accepted only at sha256 prefix 5589a996. Teeth rows (A1 A2 A4 A5 A5b A5c A4n A5n) run on NEW (the REF) and on OLD (the
// old behaviour: exit 0, VERDICT SAME, the spawn count). Controls (A3 A6 A7 A8 A8b) run on both and pass on both.
// A missing history: CI=true FAILS the OLD rows, locally they skip with the reason (the suite-run.test.mjs idiom).
// The rows strip BASHOPTS / BASH_ENV / SHELLOPTS from the child env and claim no host-independence.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, existsSync, readdirSync, symlinkSync, rmSync, mkdtempSync, realpathSync }
    from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { capSync } from './spawn-cap.mjs';
import { PKG, ROOT as LIVE, cleanEnv, mkEnv, readLedger } from './suite-run-g1-rows.mjs';

const OLD_COMMIT = '925c893';
const OLD_SHA_PREFIX = '5589a996';
const CAP = 60000;
const CI_STRICT = process.env.CI === 'true';

// ---- the OLD root from history ----------------------------------------------------------------------------------
const oldShow = capSync('git', ['-C', PKG, 'show', `${OLD_COMMIT}:suite-run.sh`], { env: cleanEnv(), maxBuffer: 1 << 26 },
    30000, `git show ${OLD_COMMIT}:suite-run.sh`);
const haveOld = oldShow.status === 0 ? true : `no git history with ${OLD_COMMIT}:suite-run.sh: not checked, never passed`;
const histSkip = (have) => (have === true || CI_STRICT ? false : have);
let oldDir = null;
let oldRoot = null;
function getOld() {
    if (haveOld !== true) assert.fail(`${haveOld} (CI=true: a history row fails, never skips)`);
    const sha = createHash('sha256').update(oldShow.stdout).digest('hex');
    assert.ok(sha.startsWith(OLD_SHA_PREFIX), `${OLD_COMMIT}:suite-run.sh is sha256 ${sha}, want a prefix of ${OLD_SHA_PREFIX}`);
    if (oldRoot === null) {
        oldDir = realpathSync(mkdtempSync(join(tmpdir(), 'sra-old-')));
        oldRoot = join(oldDir, 'suite-run.sh');
        writeFileSync(oldRoot, oldShow.stdout);
    }
    return oldRoot;
}
after(() => { if (oldDir !== null) rmSync(oldDir, { recursive: true, force: true }); });

// ---- fixtures + runner ------------------------------------------------------------------------------------------
const CONF = 'tools=deopt-diff\nfn=add\n';
function pairAt(pkg, name) {
    const p = join(pkg, 'bench', 'lite', name);
    mkdirSync(p, { recursive: true });
    writeFileSync(join(p, 'before.mjs'), 'export default 1;\n');
    writeFileSync(join(p, 'after.mjs'), 'export default 2;\n');
    writeFileSync(join(p, 'lite.conf'), CONF);
    return p;
}
const lite = (e) => join(e.pkg, 'bench', 'lite');

function runRoot(root, e, { tools = e.tools, pkg = e.pkg, extra = [] } = {}, what) {
    const env = cleanEnv({ TMPDIR: e.rtmp, SRG1_LEDGER: e.ledger, SRG1_CTL: e.ctl, ME: 'm9',
        BASHOPTS: undefined, BASH_ENV: undefined, SHELLOPTS: undefined });
    const r = capSync('bash', [root, '--tools', tools, '--node', '/bin/sh', '--baseline', e.base, ...extra, pkg],
        { encoding: 'utf8', env, cwd: e.d, maxBuffer: 1 << 24, input: 'caller stdin line\n' }, CAP, what);
    r.outLines = r.stdout.split('\n');
    if (r.outLines[r.outLines.length - 1] === '') r.outLines.pop();
    r.errLines = r.stderr.split('\n');
    if (r.errLines[r.errLines.length - 1] === '') r.errLines.pop();
    const led = readLedger(e);
    r.spawns = led === null ? 0 : led.length;
    return r;
}

// REF(m): the refusal shape of PLAN-A's legend
function assertRef(r, e, m) {
    assert.equal(r.status, 2, `exit status; stderr: ${r.stderr}`);
    assert.deepEqual(r.errLines, [`suite-run: ${m}`, 'VERDICT NO-VERDICT'], 'stderr, exactly two lines');
    assert.equal(r.stdout, '', 'stdout is empty');
    assert.equal(r.spawns, 0, 'no tool spawned');
    assert.equal(existsSync(e.base), false, 'no baseline directory was made');
    assert.deepEqual(readdirSync(e.rtmp), [], "the run's TMPDIR is empty");
}
// a run that went through: exit 0, last stdout line VERDICT SAME, n spawns, `over n pair(s)` in the summary when given
function assertRan(r, n, pairs) {
    assert.equal(r.status, 0, `exit status; stderr: ${r.stderr}`);
    assert.equal(r.outLines[r.outLines.length - 1], 'VERDICT SAME', 'last stdout line');
    assert.equal(r.spawns, n, 'spawn count');
    if (pairs !== undefined) assert.ok(`${r.stdout}\n${r.stderr}`.includes(`over ${pairs} pair(s)`), `"over ${pairs} pair(s)" in:\n${r.stdout}\n${r.stderr}`);
}

// ---- fixture builders (each returns { e, args }, e.cleanup() is the caller's) ------------------------------------
function fxA1() {   // D/l -> real/sub; D/real/pkg and D/pkg both hold pair a
    const e = mkEnv();
    pairAt(e.pkg, 'a');
    mkdirSync(join(e.d, 'real', 'sub'), { recursive: true });
    pairAt(join(e.d, 'real', 'pkg'), 'a');
    symlinkSync('real/sub', join(e.d, 'l'));
    return e;
}
function fxA2() {   // D/l -> real/sub; D/real/tools is empty
    const e = mkEnv();
    pairAt(e.pkg, 'a');
    mkdirSync(join(e.d, 'real', 'sub'), { recursive: true });
    mkdirSync(join(e.d, 'real', 'tools'), { recursive: true });
    symlinkSync('real/sub', join(e.d, 'l'));
    return e;
}
function fxPlain() { const e = mkEnv(); pairAt(e.pkg, 'a'); return e; }
function fxA4() { const e = fxPlain(); symlinkSync('nowhere', join(lite(e), 'b')); return e; }
function fxA5() { const e = fxPlain(); pairAt(e.pkg, '.c'); return e; }
function fxA5c() { const e = fxPlain(); pairAt(e.pkg, '..c'); return e; }   // the third scan pattern, ..?*
function fxA4n() { const e = fxPlain(); symlinkSync('nowhere', join(lite(e), 'b\nVERDICT SAME\n')); return e; }
function fxA5n() { const e = fxPlain(); pairAt(e.pkg, '.c\nVERDICT SAME\n'); return e; }
function fxA5b() {
    const e = fxPlain();
    mkdirSync(join(lite(e), '.c'), { recursive: true });
    symlinkSync('nowhere', join(lite(e), '.c', 'lite.conf'));
    return e;
}

const X1 = (x) => `${x}: a hidden directory with a lite.conf is never run (rename it, or move it out of bench/lite)`;
const X2 = (x) => `${x}: a dangling symlink under PKG_DIR/bench/lite is not a pair (remove it or repair it)`;
const X7 = (label, p) => `${label}: cannot resolve the directory (a symlink before '..'?): ${p}`;
const XNL = 'pair name: a newline or a CR is not allowed (it would forge report lines)';

function withEnv(make, fn) {
    const e = make();
    try { return fn(e); } finally { e.cleanup(); }
}

// ---- teeth rows: NEW = REF, OLD = the old behaviour -------------------------------------------------------------
const TEETH = [
    ['A1', 'PKG_DIR l/../pkg after a symlink', fxA1,
        (e) => ({ pkg: `${e.d}/l/../pkg` }), (e) => X7('PKG_DIR', `${e.d}/l/../pkg`), 1],
    ['A2', '--tools l/../tools after a symlink', fxA2,
        (e) => ({ tools: `${e.d}/l/../tools` }), (e) => X7('--tools', `${e.d}/l/../tools`), 1],
    ['A4', 'a dangling link b under bench/lite', fxA4, () => ({}), () => X2('b'), 1],
    ['A5', 'a hidden complete pair .c under bench/lite', fxA5, () => ({}), () => X1('.c'), 1],
    ['A5b', 'a hidden .c holding only a dangling lite.conf', fxA5b, () => ({}), () => X1('.c'), 1],
    ['A5c', 'a hidden complete pair ..c under bench/lite (the scan pattern ..?*)', fxA5c, () => ({}), () => X1('..c'), 1],
    ['A4n', 'a dangling link whose name holds a newline', fxA4n, () => ({}), () => XNL, 1],
    ['A5n', 'a hidden complete pair whose name holds a newline', fxA5n, () => ({}), () => XNL, 1],
];
for (const [id, what, make, opts, ref, oldSpawns] of TEETH) {
    test(`${id} NEW build: ${what} is refused`, () => withEnv(make, (e) => {
        const r = runRoot(LIVE, e, opts(e), `${id} new`);
        assertRef(r, e, ref(e));
    }));
    test(`${id} OLD build ${OLD_COMMIT}/${OLD_SHA_PREFIX}: ${what} is not refused (the must-fail control)`,
        { skip: histSkip(haveOld) }, () => withEnv(make, (e) => {
            const r = runRoot(getOld(), e, opts(e), `${id} old`);
            assertRan(r, oldSpawns, id === 'A4' ? 1 : undefined);
        }));
}

// ---- controls: both builds must pass ----------------------------------------------------------------------------
const BUILDS = [['NEW', () => LIVE, false], ['OLD', getOld, true]];
for (const [bn, getRoot, isOld] of BUILDS) {
    const t = (name, fn) => test(`${name} [${bn}]`, { skip: isOld ? histSkip(haveOld) : false }, () => fn(getRoot(), bn));

    t('A3 control: l/../pkg with no decoy D/pkg resolves physically', (root, b) => {
        const e = fxA1();
        try {
            rmSync(e.pkg, { recursive: true, force: true });
            assertRan(runRoot(root, e, { pkg: `${e.d}/l/../pkg` }, `A3 ${b}`), 1);
        } finally { e.cleanup(); }
    });
    t('A3 control: PKG_DIR as a plain symlink to P', (root, b) => {
        const e = fxPlain();
        try {
            symlinkSync(e.pkg, join(e.d, 'plink'));
            assertRan(runRoot(root, e, { pkg: join(e.d, 'plink') }, `A3p ${b}`), 1);
        } finally { e.cleanup(); }
    });
    t('A6 control: a visible-less .cache dir, a dangling .#x and a plain file are ignored', (root, b) => {
        const e = fxPlain();
        try {
            mkdirSync(join(lite(e), '.cache'), { recursive: true });
            writeFileSync(join(lite(e), '.cache', 'note.txt'), 'x\n');
            symlinkSync('nowhere', join(lite(e), '.#x'));
            writeFileSync(join(lite(e), 'README'), 'plain file\n');
            assertRan(runRoot(root, e, {}, `A6 ${b}`), 1, 1);
        } finally { e.cleanup(); }
    });
    t('A7 control: b -> D/else/b (a complete pair) is a second pair', (root, b) => {
        const e = fxPlain();
        try {
            const els = join(e.d, 'else');
            mkdirSync(els, { recursive: true });
            pairAt(els, 'b');   // D/else/bench/lite/b
            symlinkSync(join(els, 'bench', 'lite', 'b'), join(lite(e), 'b'));
            assertRan(runRoot(root, e, {}, `A7 ${b}`), 2, 2);
        } finally { e.cleanup(); }
    });
    t('A8 parity: --only .c names no pair', (root, b) => {
        const e = fxA5();
        try {
            const r = runRoot(root, e, { extra: ['--only', '.c'] }, `A8 ${b}`);
            assertRef(r, e, "--only: no pair named '.c' under PKG_DIR/bench/lite/");
        } finally { e.cleanup(); }
    });
    t('A8 parity: bench/lite holding only .c/ has no pair', (root, b) => {
        const e = mkEnv();
        try {
            pairAt(e.pkg, '.c');
            const r = runRoot(root, e, {}, `A8o ${b}`);
            assertRef(r, e, 'no pair under PKG_DIR/bench/lite/<name>/ (before.mjs, after.mjs, lite.conf)');
        } finally { e.cleanup(); }
    });
    t('A8b control: a hidden complete .c is not validated under --only a', (root, b) => {
        const e = fxA5();
        try { assertRan(runRoot(root, e, { extra: ['--only', 'a'] }, `A8b-hidden ${b}`), 1); } finally { e.cleanup(); }
    });
    t('A8b control: a dangling b is not validated under --only a', (root, b) => {
        const e = fxA4();
        try { assertRan(runRoot(root, e, { extra: ['--only', 'a'] }, `A8b-dangling ${b}`), 1); } finally { e.cleanup(); }
    });
}
