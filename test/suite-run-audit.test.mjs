// test/suite-run-audit.test.mjs -- suite-run audit fixes SR-B1 (burst sr-150-fix, helper H-A): rows A1-A8 + A8b; SR-B2 (helper) appends rows A9-A17.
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
import { mkdirSync, writeFileSync, existsSync, readdirSync, symlinkSync, rmSync, mkdtempSync, realpathSync, statSync,
    chmodSync, readFileSync, openSync, closeSync } from 'node:fs';
import { spawn as spawnAsync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { capSync, armCap, noTimeout } from './spawn-cap.mjs';
import { rec, alive, allGone } from './pid-identity.mjs';
import { PKG, ROOT as LIVE, cleanEnv, mkEnv, readLedger, readPids, setTool } from './suite-run-g1-rows.mjs';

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

// SR-B3a: env = overrides applied AFTER the strip of BASHOPTS / BASH_ENV / SHELLOPTS; node = the --node value; cwd = the run's cwd
const runEnv = (e, over = {}) => cleanEnv({ TMPDIR: e.rtmp, SRG1_LEDGER: e.ledger, SRG1_CTL: e.ctl, ME: 'm9',
    BASHOPTS: undefined, BASH_ENV: undefined, SHELLOPTS: undefined, ...over });
function runRoot(root, e, { tools = e.tools, pkg = e.pkg, extra = [], base = e.base, env: over = {}, node = '/bin/sh', cwd = e.d } = {}, what) {
    const env = runEnv(e, over);
    const r = capSync('bash', [root, '--tools', tools, '--node', node, '--baseline', base, ...extra, pkg],
        { encoding: 'utf8', env, cwd, maxBuffer: 1 << 24, input: 'caller stdin line\n' }, CAP, what);
    r.outLines = r.stdout.split('\n');
    if (r.outLines[r.outLines.length - 1] === '') r.outLines.pop();
    r.errLines = r.stderr.split('\n');
    if (r.errLines[r.errLines.length - 1] === '') r.errLines.pop();
    const led = readLedger(e);
    r.spawns = led === null ? 0 : led.length;
    return r;
}

// REF(m): the refusal shape of PLAN-A's legend
function assertRef(r, e, m, baseMade = false) {
    assert.equal(r.status, 2, `exit status; stderr: ${r.stderr}`);
    assert.deepEqual(r.errLines, [`suite-run: ${m}`, 'VERDICT NO-VERDICT'], 'stderr, exactly two lines');
    assert.equal(r.stdout, '', 'stdout is empty');
    assert.equal(r.spawns, 0, 'no tool spawned');
    if (!baseMade) assert.equal(existsSync(e.base), false, 'no baseline directory was made');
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

// ======================================================================================================================
// SR-B2 rows A9-A17 (burst sr-150-fix, unit SR-B2). Oracle = PLAN ASSERTIONS A9-A17 + ruling Q-SR150-B2-A17VI (a).
// Every row runs on NEW and OLD (925c893). Each teeth row asserts the exact REF on NEW and the measured OLD outcome.
// REF = exit 2, stderr exactly two lines, stdout empty, 0 spawns, the run's TMPDIR empty (assertRef).
// Host guard G: P/bench/LITE is a directory (a case-folding file system), read after the fixture is built.
const XL = (n, p) => `${n}: ${p} is a symlink (refused: the writes would follow it)`;
const X3 = (n, b) => `${n}: its baseline directory ${b}/${n} is PKG_DIR/bench/lite or inside it (give another --baseline)`;
const XF = (n, p) => `${n}: ${p} exists and is not a regular file`;
const XB = (b) => `--baseline must not be PKG_DIR/bench/lite or inside it: ${b}`;
const XD = (n, p) => `${n}: ${p} exists and is not a directory`;
const XR = (p) => `--baseline: cannot resolve ${p}`;
const GHOST = (() => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'srg-')));
    try { mkdirSync(join(d, 'lite')); return statSync(join(d, 'LITE')).isDirectory(); } catch { return false; } finally { rmSync(d, { recursive: true, force: true }); } })();
const hostFolds = (e) => { try { return statSync(join(e.pkg, 'bench', 'LITE')).isDirectory(); } catch { return false; } };
const tree = (d) => readdirSync(d, { recursive: true }).sort();
const readTxt = (p) => readFileSync(p, 'utf8');
const hasTxt = (r, s) => `${r.stdout}\n${r.stderr}`.includes(s);

// row(id, what, setup(e) -> ctx {opts}, onNew(r, e, ctx), onOld(r, e, ctx)): one NEW test and one OLD test
function row(id, what, setup, onNew, onOld) {
    test(`${id} NEW build: ${what}`, () => withEnv(mkEnv, (e) => {
        const c = setup(e);
        onNew(runRoot(LIVE, e, c.opts, `${id} new`), e, c);
    }));
    test(`${id} OLD build ${OLD_COMMIT}/${OLD_SHA_PREFIX}: ${what} (the must-fail control)`,
        { skip: histSkip(haveOld) }, () => withEnv(mkEnv, (e) => {
            const c = setup(e);
            onOld(runRoot(getOld(), e, c.opts, `${id} old`), e, c);
        }));
}

// A9: baseline P/bench + pair `lite` -> the pair's baseline dir is bench/lite itself. Kills: no containment check.
row('A9', '--baseline P/bench with a pair named lite is refused', (e) => {
    pairAt(e.pkg, 'lite');
    return { opts: { base: join(e.pkg, 'bench') } };
}, (r, e) => {
    assertRef(r, e, X3('lite', join(e.pkg, 'bench')));
    assert.deepEqual(readdirSync(lite(e)), ['lite'], 'bench/lite untouched');
}, (r, e) => {
    assertRan(r, 1);
    assert.ok(existsSync(join(lite(e), 'deopt-diff.txt')), 'OLD wrote baseline files into bench/lite');
});

// A10: baseline P/BENCH. G true: same refusal (kills a case-sensitive containment check); G false: plain run, no teeth.
row('A10', '--baseline P/BENCH with a pair named lite (host guard G picks the want)', (e) => {
    pairAt(e.pkg, 'lite');
    return { opts: { base: join(e.pkg, 'BENCH') }, g: hostFolds(e) };
}, (r, e, c) => {
    if (c.g) {
        assertRef(r, e, X3('lite', join(e.pkg, 'BENCH')));
        assert.deepEqual(readdirSync(lite(e)), ['lite']);
    } else {
        assertRan(r, 1);
        assert.ok(existsSync(join(e.pkg, 'BENCH', 'lite', 'deopt-diff.txt')));
        assert.deepEqual(readdirSync(lite(e)), ['lite']);
    }
}, (r, e, c) => {
    assertRan(r, 1);
    if (c.g) assert.ok(existsSync(join(lite(e), 'deopt-diff.txt')), 'OLD wrote into bench/lite');
    else { assert.ok(existsSync(join(e.pkg, 'BENCH', 'lite', 'deopt-diff.txt'))); assert.deepEqual(readdirSync(lite(e)), ['lite']); }
});

// A11: baseline P/bench/LITE/x. G true: refused by XB (kills a case-sensitive prefix test); G false: plain run.
row('A11', '--baseline P/bench/LITE/x with a pair a (host guard G picks the want)', (e) => {
    pairAt(e.pkg, 'a');
    return { opts: { base: join(e.pkg, 'bench', 'LITE', 'x') }, g: hostFolds(e) };
}, (r, e, c) => {
    if (c.g) assertRef(r, e, XB(join(e.pkg, 'bench', 'LITE', 'x')));
    else { assertRan(r, 1); assert.ok(existsSync(join(e.pkg, 'bench', 'LITE', 'x', 'a', 'deopt-diff.txt'))); }
    assert.deepEqual(readdirSync(lite(e)), ['a'], 'bench/lite holds only the pair');
}, (r, e, c) => {
    assertRan(r, 1);
    if (c.g) assert.ok(existsSync(join(e.pkg, 'bench', 'lite', 'x', 'a', 'deopt-diff.txt')), 'OLD wrote into bench/lite/x/a');
    else assert.ok(existsSync(join(e.pkg, 'bench', 'LITE', 'x', 'a', 'deopt-diff.txt')));
});

// A12: D/base/a -> D/victim: a symlinked per-pair baseline dir. Kills: writes follow the link (and delete deopt-diff.out/*).
row('A12', 'D/base/a is a symlink to a victim dir: refused, the victim untouched', (e) => {
    pairAt(e.pkg, 'a');
    const v = join(e.d, 'victim');
    mkdirSync(join(v, 'deopt-diff.out'), { recursive: true });
    writeFileSync(join(v, 'keep'), 'keep\n');
    writeFileSync(join(v, 'deopt-diff.out', 'keep'), 'keep\n');
    mkdirSync(e.base);
    symlinkSync(v, join(e.base, 'a'));
    return { opts: {}, v, before: tree(v) };
}, (r, e, c) => {
    assertRef(r, e, XL('a', join(e.base, 'a')), true);
    assert.equal(c.before.length, 3, 'fixture: 3 entries');
    assert.deepEqual(tree(c.v), c.before, 'victim unchanged');
    assert.equal(readTxt(join(c.v, 'keep')), 'keep\n');
}, (r, e, c) => {
    assertRan(r, 1);
    assert.ok(existsSync(join(c.v, 'deopt-diff.txt')), 'OLD wrote into the victim');
    assert.equal(existsSync(join(c.v, 'deopt-diff.out', 'keep')), false, 'OLD deleted deopt-diff.out/keep');
});

// A13: pairs a b, D/base/b dangling: refuse BEFORE pair a runs. Kills: per-pair check done lazily inside the loop.
row('A13', 'D/base/b is a dangling link: refused before pair a runs', (e) => {
    pairAt(e.pkg, 'a'); pairAt(e.pkg, 'b');
    mkdirSync(e.base);
    symlinkSync('nowhere', join(e.base, 'b'));
    return { opts: {} };
}, (r, e) => {
    assertRef(r, e, XL('b', join(e.base, 'b')), true);
    assert.equal(existsSync(join(e.base, 'a')), false, 'pair a made no baseline dir');
}, (r, e) => {
    assert.ok(r.spawns >= 1, `OLD ran pair a first (spawns ${r.spawns})`);
    assert.ok(hasTxt(r, 'unexpected error (exit 1)'), `OLD: unexpected error (exit 1) in:\n${r.stderr}`);
    assert.equal(hasTxt(r, XL('b', join(e.base, 'b'))), false, 'OLD has no refusal text');
});

// A14: control, both builds: D/bl -> D/rb/ (a real dir) is a legal baseline.
for (const [bn, getRoot, isOld] of BUILDS) {
    test(`A14 control: --baseline D/bl, a symlink to a real directory, works [${bn}]`,
        { skip: isOld ? histSkip(haveOld) : false }, () => withEnv(mkEnv, (e) => {
            pairAt(e.pkg, 'a');
            mkdirSync(join(e.d, 'rb'));
            symlinkSync(`${join(e.d, 'rb')}/`, join(e.d, 'bl'));
            assertRan(runRoot(getRoot(), e, { base: join(e.d, 'bl') }, `A14 ${bn}`), 1);
            assert.ok(existsSync(join(e.d, 'rb', 'a', 'deopt-diff.txt')), 'written through the link');
        }));
}

// A15: a DIRECTORY at D/base/a/deopt-diff.NAME. Kills: a check for only some of the six written names.
const NAMES = ['txt', 'txt.new', 'head.txt', 'prev.txt', 'log', 'err'];
for (const nm of NAMES) {
    row(`A15 ${nm}`, `a directory at base/a/deopt-diff.${nm} is refused`, (e) => {
        pairAt(e.pkg, 'a');
        mkdirSync(join(e.base, 'a', `deopt-diff.${nm}`), { recursive: true });
        return { opts: {}, at: join(e.base, 'a', `deopt-diff.${nm}`) };
    }, (r, e, c) => assertRef(r, e, XF('a', c.at), true), (r, e, c) => {
        assert.ok(r.spawns >= 1, `not the refusal: >= 1 spawn (${r.spawns})`);
        assert.equal(hasTxt(r, XF('a', c.at)), false, 'OLD has no refusal text');
        if (nm === 'txt') { assert.equal(r.status, 0); assert.ok(hasTxt(r, 'new baseline'), 'OLD: new baseline each run'); }
    });
}

// A16: a symlink at D/base/a/deopt-diff.NAME -> D/v.txt. Kills: a symlink check for only some of the six names.
for (const nm of NAMES) {
    row(`A16 ${nm}`, `a symlink at base/a/deopt-diff.${nm} is refused, v.txt kept`, (e) => {
        pairAt(e.pkg, 'a');
        const v = join(e.d, 'v.txt');
        writeFileSync(v, 'keep');
        mkdirSync(join(e.base, 'a'), { recursive: true });
        symlinkSync(v, join(e.base, 'a', `deopt-diff.${nm}`));
        return { opts: {}, v, at: join(e.base, 'a', `deopt-diff.${nm}`) };
    }, (r, e, c) => {
        assertRef(r, e, XL('a', c.at), true);
        assert.equal(readTxt(c.v), 'keep', 'v.txt untouched');
    }, (r, e, c) => {
        assert.ok(r.spawns >= 1, `not the refusal: >= 1 spawn (${r.spawns})`);
        assert.equal(hasTxt(r, XL('a', c.at)), false, 'OLD has no refusal text');
        if (nm === 'head.txt' || nm === 'txt.new') assert.notEqual(readTxt(c.v), 'keep', 'OLD overwrote v.txt');
    });
}

// A17 (i): the 2nd tool of a pair is checked too. Kills: "first tool only".
row('A17i', 'a directory at base/a/ic-diff.txt (2nd tool) is refused', (e) => {
    const p = pairAt(e.pkg, 'a');
    writeFileSync(join(p, 'lite.conf'), 'tools=deopt-diff,ic-diff\nfn=add\n');
    mkdirSync(join(e.base, 'a', 'ic-diff.txt'), { recursive: true });
    return { opts: {}, at: join(e.base, 'a', 'ic-diff.txt') };
}, (r, e, c) => assertRef(r, e, XF('a', c.at), true), (r, e, c) => {
    assert.ok(r.spawns >= 1, `not the refusal (${r.spawns})`);
    assert.equal(hasTxt(r, XF('a', c.at)), false);
});
// A17 (ii): the 2nd pair is checked too. Kills: "first pair only".
row('A17ii', 'a directory at base/b/deopt-diff.txt (2nd pair) is refused', (e) => {
    pairAt(e.pkg, 'a'); pairAt(e.pkg, 'b');
    mkdirSync(join(e.base, 'b', 'deopt-diff.txt'), { recursive: true });
    return { opts: {}, at: join(e.base, 'b', 'deopt-diff.txt') };
}, (r, e, c) => assertRef(r, e, XF('b', c.at), true), (r, e, c) => {
    assert.ok(r.spawns >= 1, `not the refusal (${r.spawns})`);
    assert.equal(hasTxt(r, XF('b', c.at)), false);
});
// A17 (iii): a DANGLING link at a written name is a symlink refusal. Kills: -L replaced by -e.
row('A17iii', 'a dangling link at base/a/deopt-diff.log is refused', (e) => {
    pairAt(e.pkg, 'a');
    mkdirSync(join(e.base, 'a'), { recursive: true });
    symlinkSync('nowhere', join(e.base, 'a', 'deopt-diff.log'));
    return { opts: {}, at: join(e.base, 'a', 'deopt-diff.log') };
}, (r, e, c) => assertRef(r, e, XL('a', c.at), true), (r, e, c) => {
    assert.ok(r.spawns >= 1, `not the refusal (${r.spawns})`);
    assert.equal(hasTxt(r, XL('a', c.at)), false);
});
for (const [bn, getRoot, isOld] of BUILDS) {
    const t = (name, fn) => test(`${name} [${bn}]`, { skip: isOld ? histSkip(haveOld) : false }, () => withEnv(mkEnv, (e) => fn(getRoot(), e)));
    // A17 (iv): parity: a LINK at D/base/a to a regular file keeps the old text XD on both builds (XD is tested before XL).
    t('A17iv parity: D/base/a is a link to a regular file -> XD, not XL', (root, e) => {
        pairAt(e.pkg, 'a');
        mkdirSync(e.base);
        writeFileSync(join(e.d, 'f.txt'), 'x\n');
        symlinkSync(join(e.d, 'f.txt'), join(e.base, 'a'));
        assertRef(runRoot(root, e, {}, `A17iv ${bn}`), e, XD('a', join(e.base, 'a')), true);
        assert.equal(readTxt(join(e.d, 'f.txt')), 'x\n', 'the file behind the link is untouched');
    });
    // A17 (v): parity: --baseline P/bench/LITE is refused by XB on a case-folding host; elsewhere only a passing run.
    t(`A17v parity: --baseline P/bench/LITE (G=${GHOST}; G true: refused; G false: only a passing run is asserted)`, (root, e) => {
        pairAt(e.pkg, 'a');
        const b = join(e.pkg, 'bench', 'LITE');
        const g = hostFolds(e);
        const r = runRoot(root, e, { base: b }, `A17v ${bn}`);
        if (g) assertRef(r, e, XB(b));
        else assertRan(r, 1);
    });
}
// A17 (vii): order pin: a link to an existing DIRECTORY is answered XL, not XF. Kills: non-regular test before the link test.
row('A17vii', 'a link at base/a/deopt-diff.txt to an existing directory is refused as a symlink (XL, not XF)', (e) => {
    pairAt(e.pkg, 'a');
    const sd = join(e.d, 'somedir');
    mkdirSync(sd);
    mkdirSync(join(e.base, 'a'), { recursive: true });
    symlinkSync(sd, join(e.base, 'a', 'deopt-diff.txt'));
    return { opts: {}, sd, at: join(e.base, 'a', 'deopt-diff.txt') };
}, (r, e, c) => {
    assertRef(r, e, XL('a', c.at), true);
    assert.deepEqual(readdirSync(c.sd), [], 'somedir still empty');
}, (r, e, c) => {
    assert.ok(r.spawns >= 1, `not the refusal: >= 1 spawn (${r.spawns})`);
    assert.equal(hasTxt(r, XL('a', c.at)), false, 'OLD has no XL text');
});
// A17 (viii): a FIFO at a written name is a non-regular file too. Kills: the non-regular test narrowed to directories.
// The cell is .log: the OLD build renames over it and ends; at .head.txt or .txt.new it would block on the open.
row('A17viii', 'a FIFO at base/a/deopt-diff.log is refused as not a regular file', (e) => {
    pairAt(e.pkg, 'a');
    mkdirSync(join(e.base, 'a'), { recursive: true });
    const at = join(e.base, 'a', 'deopt-diff.log');
    const m = capSync('mkfifo', [at], { encoding: 'utf8', env: cleanEnv() }, CAP, 'A17viii mkfifo');
    assert.equal(m.status, 0, `fixture: mkfifo: ${m.stderr}`);
    return { opts: {}, at };
}, (r, e, c) => {
    assertRef(r, e, XF('a', c.at), true);
    assert.equal(statSync(c.at).isFIFO(), true, 'the FIFO is still there');
}, (r, e, c) => {
    assert.ok(r.spawns >= 1, `not the refusal: >= 1 spawn (${r.spawns})`);
    assert.equal(hasTxt(r, XF('a', c.at)), false, 'OLD has no refusal text');
});
// A17 (vi): RULED (Q-SR150-B2-A17VI (a)): an unreadable D/base/a -> `--baseline: cannot resolve`. Kills: a silent pass.
// The OLD control asserts only what was measured (ruling A8), two legs: macOS rm -rf in a mode-000 dir exits 0, the tool spawns
// (<= 1) and the run dies on a write; a GNU / uutils rm errors on EACCES before the spawn (0). The 2nd leg plants a GNU-like rm.
const root0 = typeof process.getuid === 'function' && process.getuid() === 0;
const A17_TAIL = ['suite-run: unexpected error (exit 1)', 'VERDICT NO-VERDICT'];
function a17Old(r, a, spawnsOk, what) {
    assert.equal(hasTxt(r, XR(a)), false, `${what}: OLD has no refusal text; stderr: ${r.stderr}`);
    assert.equal(r.status, 2, `${what}: status; stderr: ${r.stderr}`);
    assert.deepEqual(r.errLines.slice(-2), A17_TAIL, `${what}: stderr ends; stderr: ${r.stderr}`);
    assert.ok(spawnsOk(r.spawns), `${what}: spawns ${r.spawns}; stderr: ${r.stderr}`);
}
for (const [bn, getRoot, isOld] of BUILDS) {
    const skip = root0 ? 'uid 0: mode 000 stays searchable, the row cannot bite' : (isOld ? histSkip(haveOld) : false);
    test(`A17vi D/base/a with mode 000 is ${isOld ? 'not refused (must-fail control)' : 'refused as cannot resolve'} [${bn}]`, { skip }, () => withEnv(mkEnv, (e) => {
        pairAt(e.pkg, 'a');
        const a = join(e.base, 'a');
        mkdirSync(a, { recursive: true });
        chmodSync(a, 0o000);
        try {
            const r = runRoot(getRoot(), e, {}, `A17vi ${bn}`);
            if (!isOld) assertRef(r, e, XR(a), true);
            else a17Old(r, a, (n) => n <= 1, 'OLD host rm');
        } finally { chmodSync(a, 0o755); }
        if (!isOld) return;
        // 2nd leg: a GNU-like rm first on PATH (its wording is ours): EACCES under -f is an error before the spawn
        const sh = realpathSync(mkdtempSync(join(tmpdir(), 'sra-rm-')));
        const realRm = existsSync('/bin/rm') ? '/bin/rm' : '/usr/bin/rm';
        const dn = existsSync('/usr/bin/dirname') ? '/usr/bin/dirname' : '/bin/dirname';
        writeFileSync(join(sh, 'rm'), `#!/bin/bash\nfor a in "$@"; do case $a in -*) continue ;; esac; d=$(${dn} -- "$a")\n` +
            `  if [ -d "$d" ] && [ ! -x "$d" ]; then echo "rm: cannot remove '$a': Permission denied" >&2; exit 1; fi; done\nexec ${realRm} "$@"\n`, { mode: 0o755 });
        try {
            withEnv(mkEnv, (e2) => {
                pairAt(e2.pkg, 'a');
                const a2 = join(e2.base, 'a');
                mkdirSync(a2, { recursive: true });
                chmodSync(a2, 0o000);
                try {
                    const r2 = runRoot(getRoot(), e2, { env: { PATH: `${sh}:${process.env.PATH}` } }, `A17vi ${bn} gnu-rm`);
                    a17Old(r2, a2, (n) => n === 0, 'OLD GNU-like rm');
                    assert.equal(r2.errLines[0], `rm: cannot remove '${join(a2, 'deopt-diff.out')}': Permission denied`, `shim line first; stderr: ${r2.stderr}`);
                } finally { chmodSync(a2, 0o755); }
            });
        } finally { rmSync(sh, { recursive: true, force: true }); }
    }));
}

// ======================================================================================================================
// SR-B3a rows (burst sr-150-fix-3, helper). Oracle = PLAN-B ASSERTIONS B-1..B-11 + B-14 and PLAN-B3a-DELTA B-16 / B-17
// (A18a-k) + ruling "Leave it ignored" (A18u); never the runner's code. Teeth rows: NEW = the spec, OLD (925c893) = the old
// behaviour; controls pass on both. Modes are planted inside the try and restored (chmod 755) before the cleanup.
const XU = (x) => `${x}: a hidden directory that cannot be searched is never run (fix its mode, or move it out of bench/lite)`;
const MODE_SKIP = 'uid 0: mode 000 stays readable, the row cannot bite';

// xrow(id, what, setup(e) -> c { opts, modes: [[path, mode]...] }, onNew(res, e, c), onOld(res, e, c), o { r0, exec, oldWhat })
// exec(root, e, c, tag) defaults to one runRoot(c.opts). r0 (default true): the root0 named skip.
const goOf = (id, setup, exec) => (isOld, on) => () => withEnv(mkEnv, (e) => {
    const c = setup(e);
    const modes = c.modes || [];
    try {
        for (let i = modes.length - 1; i >= 0; i--) chmodSync(modes[i][0], modes[i][1]);
        on(exec(isOld ? getOld() : LIVE, e, c, `${id} ${isOld ? 'old' : 'new'}`), e, c);
    } finally { for (const m of modes) { try { chmodSync(m[0], 0o755); } catch { /* path gone */ } } }
});
const exec1 = (root, e, c, tag) => runRoot(root, e, c.opts || {}, tag);
function xrow(id, what, setup, onNew, onOld, o = {}) {
    const go = goOf(id, setup, o.exec || exec1);
    const skipOf = (isOld) => (o.r0 !== false && root0 ? MODE_SKIP : (isOld ? histSkip(haveOld) : false));
    test(`${id} NEW build: ${what}`, { skip: skipOf(false) }, go(false, onNew));
    test(`${id} OLD build ${OLD_COMMIT}/${OLD_SHA_PREFIX}: ${o.oldWhat || what} (the must-fail control)`, { skip: skipOf(true) }, go(true, onOld));
}
function crow(id, what, setup, on, o = {}) {   // a control: the same assertions on both builds
    const go = goOf(id, setup, o.exec || exec1);
    for (const [bn, , isOld] of BUILDS) {
        const skip = o.r0 === true && root0 ? MODE_SKIP : (isOld ? histSkip(haveOld) : false);
        test(`${id} control: ${what} [${bn}]`, { skip }, go(isOld, on));
    }
}
const conf = (e, name, text) => writeFileSync(join(lite(e), name, 'lite.conf'), text);

// ---- B-1: QUIT / USR1 / USR2 / ALRM -> interrupted; B-14: retention -----------------------------------------------
const awithEnv = async (make, fn) => { const e = make(); try { return await fn(e); } finally { e.cleanup(); } };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const readF = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '');
// async run of the runner (fake tool mode `grand`: logs its pid, starts `sleep 300 &`, logs that pid, waits; --timeout 60);
// when both pids are logged, `sig` goes to the RUNNER pid only. waitGone: poll up to 5 s for both pids to vanish. A pid
// is checked and killed as a record { pid, by } (./pid-identity.mjs): by = when this file saw it alive.
// N1: processes whose command line holds this row's private fixture path (the old runner's watchdog fork, the fake tool) and
// the `sleep` children of those; found by ps through capSync, killed BY PID only.
// over = env overrides of this run; arm = a file made just before the signal is sent (row B1n's rm shim reads it).
function procsOf(e) {
    const ps = capSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8', env: cleanEnv(), maxBuffer: 1 << 24 }, 30000, 'ps census');
    const rows = ps.stdout.split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter((m) => m !== null)
        .map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), cmd: m[3] }));
    const mine = rows.filter((x) => x.pid !== process.pid && x.cmd.includes(e.d));
    const ids = new Set(mine.map((x) => x.pid));
    const sl = rows.filter((x) => !ids.has(x.pid) && ids.has(x.ppid) && /^sleep\s/.test(x.cmd));
    return [...mine, ...sl].map((x) => x.pid);
}
const recsOf = (e) => { const l = procsOf(e); const seen = Date.now(); return l.map((p) => rec(p, seen)); };   // seen = right after that ps
async function noProcsOf(e, ms) {
    const t0 = Date.now();
    for (;;) {
        const l = procsOf(e);
        if (l.length === 0 || Date.now() - t0 > ms) return l;
        await pause(100);
    }
}
async function sigRun(root, e, sig, what, waitGone, settle = 0, over = {}, arm = null) {
    setTool(e, 'deopt-diff', { out: 'head line\n\nbody line\n\nVERDICT SAME\n', mode: 'grand' });
    const so = openSync(join(e.d, 'so.txt'), 'w');
    const se = openSync(join(e.d, 'se.txt'), 'w');
    let child;
    try {
        child = spawnAsync('bash', [root, '--tools', e.tools, '--node', '/bin/sh', '--baseline', e.base, '--timeout', '60', e.pkg],
            { cwd: e.d, env: runEnv(e, over), stdio: ['ignore', so, se] });
    } finally { closeSync(so); closeSync(se); }
    const h = armCap(child, 60000, 'SIGKILL');
    let ex = null;
    const exited = new Promise((res) => {
        child.once('exit', (status, signal) => { ex = { status, signal }; res(ex); });
        child.once('error', (error) => { ex = { status: null, signal: null, error }; res(ex); });
    });
    let pids = [];
    let recs = [];   // their records: both processes are alive when both lines are read (the fake waits, its sleep runs 300 s)
    try {
        const t0 = Date.now();
        while (ex === null && pids.length < 2 && Date.now() - t0 < 30000) {
            try {
                const led = readLedger(e);
                const ps = readPids(e);
                if (led !== null && led.length > 0 && ps.length > 0) {
                    const both = [led[0].pid, ps[0]]; const seen = Date.now();
                    recs = both.map((p) => rec(p, seen));
                    pids = both;
                }
            } catch { /* a line still being written */ }
            if (pids.length < 2) await pause(20);
        }
        assert.equal(pids.length, 2, `${what}: both pids were never logged (runner ended first or 30 s passed)`);
        if (arm !== null) writeFileSync(arm, '');
        if (ex === null) process.kill(child.pid, `SIG${sig}`);
        let stillAlive = false;
        if (settle > 0) {
            const w = await Promise.race([exited, pause(settle).then(() => null)]);
            if (w === null) { stillAlive = true; child.kill('SIGKILL'); }
        }
        await exited;
        h.clear();
        const r = { status: ex.status, signal: ex.signal, stdout: readF(join(e.d, 'so.txt')), stderr: readF(join(e.d, 'se.txt')),
            timedOut: h.timedOut, cap: h.cap, error: ex.error };
        noTimeout(r, what);
        r.errLines = r.stderr.split('\n').filter((l, i, a) => !(i === a.length - 1 && l === ''));
        r.spawns = readLedger(e).length;
        r.pids = pids;
        r.aliveAtExit = recs.map((x) => alive(x));
        r.stillAlive = stillAlive;
        r.gone = waitGone ? await allGone(recs, 5000) : null;
        r.left = waitGone ? await noProcsOf(e, 5000) : procsOf(e);
        return r;
    } finally {
        if (child.exitCode === null && child.signalCode === null) { try { child.kill('SIGKILL'); } catch { /* gone */ } }
        for (const x of [...recs, ...recsOf(e)]) { if (alive(x)) { try { process.kill(x.pid, 'SIGKILL'); } catch { /* gone */ } } }   // logged pids + this fixture's own processes
        await allGone(recsOf(e), 3000);
    }
}
// probe (once): does the bash the rows start ignore an untrapped SIGQUIT (bash >= 5) or die by it (bash 3.2)?
const QUIT_IGNORED = capSync('bash', ['-c', 'kill -QUIT $$; sleep 0.3; echo marker'], { encoding: 'utf8', env: cleanEnv() }, 30000, 'B1 QUIT probe').stdout.includes('marker');
for (const sig of ['QUIT', 'USR1', 'USR2', 'ALRM']) {
    test(`B1 ${sig} NEW build: SIG${sig} to the runner -> exit 2, interrupted (SIG${sig}), nothing left behind`, () => awithEnv(mkEnv, async (e) => {
        pairAt(e.pkg, 'a');
        const r = await sigRun(LIVE, e, sig, `B1 ${sig} new`, true);
        assert.equal(r.status, 2, `exit status; signal ${r.signal}; stderr: ${r.stderr}`);
        assert.equal(r.signal, null, 'not killed by a signal');
        assert.deepEqual(r.errLines, [`suite-run: interrupted (SIG${sig})`, 'VERDICT NO-VERDICT'], 'stderr, exactly two lines');
        assert.equal(r.spawns, 1, 'one spawn');
        assert.equal(r.gone, true, `both logged pids ${r.pids.join(',')} gone within 5 s`);
        assert.deepEqual(readdirSync(e.rtmp), [], "the run's TMPDIR is empty");
        assert.deepEqual(r.left, [], 'no process with this fixture path in its command line is left (the watchdog is down too)');
    }));
    const ign = sig === 'QUIT' && QUIT_IGNORED;
    test(`B1 ${sig} OLD build ${OLD_COMMIT}/${OLD_SHA_PREFIX}: ${ign ? 'this bash ignores an untrapped SIGQUIT: runner alive 3 s later' : `the runner dies BY SIG${sig}`}, no interrupted line (the must-fail control)`,
        { skip: histSkip(haveOld) }, (t) => awithEnv(mkEnv, async (e) => {
            pairAt(e.pkg, 'a');
            const r = await sigRun(getOld(), e, sig, `B1 ${sig} old`, false, 3000);
            t.diagnostic(`OLD SIG${sig}: status ${r.status} signal ${r.signal} stillAlive3s ${r.stillAlive}; logged pids ${r.pids.join(',')} alive at exit: ${r.aliveAtExit.join(',')}`);
            if (ign) assert.equal(r.stillAlive, true, 'probe: this bash ignores SIGQUIT, so the old runner must still be alive 3 s after it');
            else {
                assert.equal(r.stillAlive, false, 'the old runner must be dead within 3 s');
                assert.equal(r.signal, `SIG${sig}`, `the old runner must die BY SIG${sig} (status ${r.status}); a failure here = the signal was not deliverable in the child`);
            }
            assert.equal(r.stderr.includes('interrupted'), false, 'OLD has no interrupted line');
        }));
}
test('B14 NEW build: 5 cycles per signal (20 runs): TMPDIR has 0 entries and 0 logged pids are alive after each', async () => {
    for (const sig of ['QUIT', 'USR1', 'USR2', 'ALRM']) {
        for (let k = 1; k <= 5; k++) {
            const e = mkEnv();
            try {
                pairAt(e.pkg, 'a');
                const r = await sigRun(LIVE, e, sig, `B14 ${sig} #${k}`, true);
                assert.deepEqual(readdirSync(e.rtmp), [], `${sig} cycle ${k}: TMPDIR entries`);
                // r.gone is measured BEFORE sigRun's own cleanup kills the logged pids (a check after it can never fail)
                assert.equal(r.gone, true, `${sig} cycle ${k}: logged pids ${r.pids.join(',')} still alive 5 s after the signal`);
            } finally { e.cleanup(); }
        }
    }
});

// B1n: a SECOND, different signal that lands INSIDE the handler changes nothing: the first signal's line stands, nothing is left.
// How it lands there for certain: the handler's own cleanup starts `rm` (the removal of its work directory). A PATH shim of rm, armed
// by the row just before it sends SIGUSR1, sends SIGUSR2 to its parent (the runner, still inside the handler), waits 0.3 s, then runs
// the real rm. Kills: the handler's inner `trap ''` list cut back to INT TERM HUP, on a bash that runs a pending trap inside a running
// handler (measured: 5.3.20 does, the line becomes `interrupted (SIGUSR2)`; 3.2.57 does not: there the row passes on both builds).
const RM_SHIM = ['#!/bin/sh',
    'if [ -e "$SRG1_ARM" ] && [ ! -e "$SRG1_ARM.done" ]; then : > "$SRG1_ARM.done"; kill -USR2 "$PPID"; sleep 0.3; fi',
    'PATH=$SRG1_PATH0; export PATH', 'exec rm "$@"', ''].join('\n');
test('B1n NEW build: SIGUSR2 sent from inside the SIGUSR1 handler (a PATH shim of its rm) changes nothing: interrupted (SIGUSR1), nothing left behind', () => awithEnv(mkEnv, async (e) => {
    pairAt(e.pkg, 'a');
    mkdirSync(join(e.d, 'shim'));
    writeFileSync(join(e.d, 'shim', 'rm'), RM_SHIM);
    chmodSync(join(e.d, 'shim', 'rm'), 0o755);
    const arm = join(e.d, 'arm');
    const r = await sigRun(LIVE, e, 'USR1', 'B1n new', true, 0,
        { PATH: `${join(e.d, 'shim')}:${process.env.PATH}`, SRG1_PATH0: process.env.PATH, SRG1_ARM: arm }, arm);
    assert.equal(existsSync(`${arm}.done`), true, 'fixture: the shim ran inside the handler and sent SIGUSR2');
    assert.equal(r.status, 2, `exit status; signal ${r.signal}; stderr: ${r.stderr}`);
    assert.deepEqual(r.errLines, ['suite-run: interrupted (SIGUSR1)', 'VERDICT NO-VERDICT'], 'stderr, exactly two lines, naming the FIRST signal');
    assert.equal(r.gone, true, `both logged pids ${r.pids.join(',')} gone within 5 s`);
    assert.deepEqual(readdirSync(e.rtmp), [], "the run's TMPDIR is empty");
    assert.deepEqual(r.left, [], 'no process with this fixture path in its command line is left');
}));

// ---- B-2: GREP_OPTIONS=-o (BSD grep honours it; the OLD leg bites only there, probed with a fixture) ------------------
const GREP_HONOURS = capSync('sh', ['-c', "printf 'abc\\n' | GREP_OPTIONS=-o grep b"], { encoding: 'utf8', env: cleanEnv() }, 30000, 'B2 grep probe').stdout.trim() === 'b';
const SAMELINE = 'a deopt-diff: VERDICT SAME (exit 0)';
xrow('B2', 'GREP_OPTIONS=-o: run 2 with another head is SAME, no baseline-moved note, .head.txt = the new head',
    (e) => { pairAt(e.pkg, 'a'); return { opts: { env: { GREP_OPTIONS: '-o' } } }; },
    ({ r1, r2, t1 }, e) => {
        assert.equal(r1.status, 0, `run 1: ${r1.stderr}`);
        assert.equal(r2.status, 0, `run 2: ${r2.stderr}`);
        assert.ok(hasTxt(r2, SAMELINE), `${SAMELINE} in:\n${r2.stdout}\n${r2.stderr}`);
        assert.equal(hasTxt(r2, 'baseline moved'), false, 'no baseline-moved note');
        assert.equal(readTxt(join(e.base, 'a', 'deopt-diff.txt')), t1, '.txt unchanged');
        assert.equal(existsSync(join(e.base, 'a', 'deopt-diff.prev.txt')), false, 'no .prev.txt');
        assert.ok(readTxt(join(e.base, 'a', 'deopt-diff.head.txt')).includes('head two'), '.head.txt holds the new head');
    },
    ({ r1, r2 }, e) => {
        assert.equal(r1.status, 0, `run 1: ${r1.stderr}`);
        if (GREP_HONOURS) {
            assert.ok(hasTxt(r2, 'baseline moved'), `OLD (grep honours GREP_OPTIONS): baseline moved in:\n${r2.stdout}\n${r2.stderr}`);
            assert.equal(readTxt(join(e.base, 'a', 'deopt-diff.head.txt')), '', 'OLD: .head.txt is empty');
        } else {
            assert.equal(r2.status, 0, `run 2: ${r2.stderr}`);
            assert.equal(hasTxt(r2, 'baseline moved'), false);
        }
    }, { r0: false, oldWhat: GREP_HONOURS ? 'GREP_OPTIONS=-o breaks the head compare' : 'GREP_OPTIONS=-o (no teeth on this grep: it does not honour GREP_OPTIONS)',
        exec: (root, e, c, tag) => {
            const two = (h) => setTool(e, 'deopt-diff', { out: `${h}\n\nbody line\n\nVERDICT SAME\n` });
            two('head one');
            const r1 = runRoot(root, e, c.opts, `${tag} r1`);
            const t1 = existsSync(join(e.base, 'a', 'deopt-diff.txt')) ? readTxt(join(e.base, 'a', 'deopt-diff.txt')) : null;
            two('head two');
            return { r1, r2: runRoot(root, e, c.opts, `${tag} r2`), t1 };
        } });

// ---- B-3 SHELLOPTS=noclobber, B-4 SHELLOPTS=noglob, B-5 BASH_ENV dotglob ---------------------------------------------
// B3 / B4 use their OWN fake tool (Q-B3A-ERREXIT-LEAK): an exported SHELLOPTS carries the runner's own errexit / nounset / pipefail to
// every tool (old behaviour, same on 925c893), so the shared fake (a `read` that returns 1 at eof) would die there. This fake has no
// command that returns non-zero, reads no unset variable and has no pipeline. The ledger is pre-made as an empty file.
const FAKE_SAFE = ['#!/bin/bash',
    'printf "deopt-diff\\t\\tME=%s\\tTMPDIR=%s\\tSTDIN=eof\\tDIR=y\\tPID=%s\\n" "${ME-}" "${TMPDIR-}" "$$" >> "$SRG1_LEDGER"',
    'printf "head line\\n\\nbody line\\n\\nVERDICT SAME\\n"', 'exit 0', ''].join('\n');
const safeTool = (e) => {
    writeFileSync(join(e.tools, 'deopt-diff.sh'), FAKE_SAFE);
    chmodSync(join(e.tools, 'deopt-diff.sh'), 0o755);
    writeFileSync(e.ledger, '');
};
xrow('B3', 'SHELLOPTS=noclobber: run 2 (identical) is SAME, no cannot overwrite',
    // safeTool pre-makes the ledger. (Not because of noclobber: `>>` on a new file works under it, measured on bash 3.2.57 and 5.3.20.)
    (e) => { pairAt(e.pkg, 'a'); safeTool(e); return { opts: { env: { SHELLOPTS: 'noclobber' } } }; },
    ({ r1, r2 }) => {
        assert.equal(r1.status, 0, `run 1: ${r1.stderr}`);
        assertRan(r2, 2);
        assert.ok(hasTxt(r2, SAMELINE), `${SAMELINE} in:\n${r2.stdout}\n${r2.stderr}`);
        assert.equal(r2.stderr.includes('cannot overwrite'), false, 'no cannot overwrite');
    },
    ({ r1, r2 }) => {
        // ruled (Q-B3A-OLDLEGS): the exported SHELLOPTS reaches the fake tool, so run 1 may fail already; only "exit 2 in run 1 or run 2"
        assert.ok(r1.status === 2 || r2.status === 2, `OLD: exit 2 in run 1 (${r1.status}) or run 2 (${r2.status})`);
    }, { r0: false, exec: (root, e, c, tag) => ({ r1: runRoot(root, e, c.opts, `${tag} r1`), r2: runRoot(root, e, c.opts, `${tag} r2`) }) });
const NOPAIR = 'no pair under PKG_DIR/bench/lite/<name>/ (before.mjs, after.mjs, lite.conf)';
xrow('B4', 'SHELLOPTS=noglob: the pair is found, 1 spawn',
    (e) => { pairAt(e.pkg, 'a'); safeTool(e); return { opts: { env: { SHELLOPTS: 'noglob' } } }; },
    (r) => assertRan(r, 1),
    (r, e) => assertRef(r, e, NOPAIR), { r0: false });
xrow('B5', 'BASH_ENV with shopt -s dotglob + an empty directory .c: 1 spawn',
    (e) => {
        pairAt(e.pkg, 'a');
        mkdirSync(join(lite(e), '.c'));
        writeFileSync(join(e.d, 'be.sh'), 'shopt -s dotglob\n');
        return { opts: { env: { BASH_ENV: join(e.d, 'be.sh') } } };
    },
    (r) => assertRan(r, 1),
    (r, e) => assertRef(r, e, '.c: lite.conf is missing or not a regular file'), { r0: false });

// B3t (ruled Q-B3A-SHELLOPTS-TOOLS): the tool sees noclobber / noglob OFF under the NEW runner; OLD (noclobber alone) sees noclobber ON.
// The fake reads its state with [[ -o ]] FIRST, then `set +C +f`, then writes its ledger line and state with >>.
const FAKE_STATE = ['#!/bin/bash', 'nc=off; [[ -o noclobber ]] && nc=on', 'ng=off; [[ -o noglob ]] && ng=on', 'set +C +f',
    'printf "deopt-diff\\t\\tME=%s\\tTMPDIR=%s\\tSTDIN=eof\\tDIR=y\\tPID=%s\\n" "${ME-}" "${TMPDIR-}" "$$" >> "$SRG1_LEDGER"',
    'printf "noclobber=%s\\nnoglob=%s\\n" "$nc" "$ng" >> "$SRG1_STATE"',
    'printf "head line\\n\\nbody line\\n\\nVERDICT SAME\\n"', 'exit 0', ''].join('\n');
xrow('B3t', 'a tool started under SHELLOPTS=noglob:noclobber sees both OFF',
    (e) => {
        pairAt(e.pkg, 'a');
        writeFileSync(join(e.tools, 'deopt-diff.sh'), FAKE_STATE);
        chmodSync(join(e.tools, 'deopt-diff.sh'), 0o755);
        return {};
    },
    (r, e) => { assertRan(r, 1); assert.equal(readTxt(join(e.d, 'state.txt')), 'noclobber=off\nnoglob=off\n'); },
    (r, e) => { assert.ok(readTxt(join(e.d, 'state.txt')).includes('noclobber=on'), 'OLD: the tool saw noclobber ON'); },
    { r0: false, oldWhat: 'SHELLOPTS=noclobber alone: the tool sees noclobber ON',
        exec: (root, e, c, tag) => runRoot(root, e, { env: { SHELLOPTS: root === LIVE ? 'noglob:noclobber' : 'noclobber', SRG1_STATE: join(e.d, 'state.txt') } }, tag) });
// B5f / B5g: BASH_ENV with shopt -s failglob (ruled NEW-only teeth; 925c893 passes B5f too, so it is a plain control)
const failglobEnv = (e) => { writeFileSync(join(e.d, 'be.sh'), 'shopt -s failglob\n'); return { env: { BASH_ENV: join(e.d, 'be.sh') } }; };
crow('B5f', 'BASH_ENV failglob + one pair: the run goes through',
    (e) => { pairAt(e.pkg, 'a'); return { opts: failglobEnv(e) }; },
    (r) => assertRan(r, 1));
xrow('B5g', 'BASH_ENV failglob + an empty bench/lite: the no-pair refusal',
    (e) => ({ opts: failglobEnv(e) }),
    (r, e) => assertRef(r, e, NOPAIR),
    (r) => { assert.equal(r.status, 2); assert.equal(r.spawns, 0); assert.equal(hasTxt(r, `suite-run: ${NOPAIR}`), false, 'OLD: not the NEW refusal text'); },
    { r0: false });

// ---- B-6: --only a,b with a pair named a<US>b -------------------------------------------------------------------------
xrow('B6', 'pairs a, b and a<0x1f>b with --only a,b: 2 runs over 2 pairs',
    (e) => { pairAt(e.pkg, 'a'); pairAt(e.pkg, 'b'); pairAt(e.pkg, 'a\x1fb'); return { opts: { extra: ['--only', 'a,b'] } }; },
    (r) => {
        assertRan(r, 2, 2);
        assert.ok(hasTxt(r, 'suite-run: 2 run(s) over 2 pair(s): 2 SAME, 0 DIFF, 0 NO-VERDICT'), `summary in:\n${r.stdout}\n${r.stderr}`);
    },
    (r) => {
        assert.equal(r.spawns, 3, 'OLD: a third run starts');
        assert.equal(hasTxt(r, 'suite-run: 2 run(s) over 2 pair(s)'), false, 'OLD has no 2-of-2 summary');
    }, { r0: false });

// B6b-e: both --only loops compare WHOLE names, and SEL keeps the bench/lite order. Kills: a substring or prefix compare in the
// given-twice loop (B6b, B6c) or in the SEL loop (B6d), SEL built in --only order (B6b), and the old 0x1f-joined compare kept in the
// given-twice loop alone (B6e). B6b-d are controls: 925c893 already answers them this way.
const runsOf = (r) => r.outLines.filter((l) => l.includes(' deopt-diff: VERDICT ')).map((l) => l.slice(0, l.indexOf(' deopt-diff: ')));
const pairsAAb = (e) => { pairAt(e.pkg, 'a'); pairAt(e.pkg, 'ab'); };
crow('B6b', '--only ab,a beside pairs a and ab: no given-twice, 2 runs in bench/lite order (a, then ab)',
    (e) => { pairsAAb(e); return { opts: { extra: ['--only', 'ab,a'] } }; },
    (r) => { assertRan(r, 2, 2); assert.deepEqual(runsOf(r), ['a', 'ab'], 'the runs, in order'); });
crow('B6c', '--only a,ab beside pairs a and ab: no given-twice, 2 runs',
    (e) => { pairsAAb(e); return { opts: { extra: ['--only', 'a,ab'] } }; },
    (r) => { assertRan(r, 2, 2); assert.deepEqual(runsOf(r), ['a', 'ab'], 'the runs, in order'); });
crow('B6d', '--only ab beside pairs a and ab: pair a (a part of the given name) is not selected',
    (e) => { pairsAAb(e); return { opts: { extra: ['--only', 'ab'] } }; },
    (r) => { assertRan(r, 1, 1); assert.deepEqual(runsOf(r), ['ab'], 'the one run'); });
xrow('B6e', 'pairs a, b and a<0x1f>b with --only a<0x1f>b,a: no given-twice, 2 runs over 2 pairs, b not run',
    (e) => { pairAt(e.pkg, 'a'); pairAt(e.pkg, 'b'); pairAt(e.pkg, 'a\x1fb'); return { opts: { extra: ['--only', 'a\x1fb,a'] } }; },
    (r) => { assertRan(r, 2, 2); assert.deepEqual(runsOf(r).sort(), ['a', 'a\x1fb'], 'the two runs'); },
    (r, e) => assertRef(r, e, "--only: 'a' given twice"), { r0: false });
// B6f (review b3b-r1 NIT 1): a name given twice is refused on the NEW build too (B6e's OLD leg pinned it on 925c893 only).
crow('B6f', '--only a,a: refused, given twice',
    (e) => { pairAt(e.pkg, 'a'); return { opts: { extra: ['--only', 'a,a'] } }; },
    (r, e) => assertRef(r, e, "--only: 'a' given twice"));

// ---- B-7 / B-8 / B-9: unreadable files; ORDER cells against the -f tests --------------------------------------------------
const NOTREAD_CONF = 'a: lite.conf is not readable';
const NOTREAD_DRV = 'a: before.mjs or after.mjs is not readable';
xrow('B7', 'lite.conf with mode 000 is refused as not readable',
    (e) => { pairAt(e.pkg, 'a'); return { modes: [[join(lite(e), 'a', 'lite.conf'), 0o000]] }; },
    (r, e) => assertRef(r, e, NOTREAD_CONF),
    (r, e) => {
        assert.ok(hasTxt(r, 'a: lite.conf contains a NUL byte'), `OLD: NUL text in:\n${r.stderr}`);
        assert.equal(hasTxt(r, 'is not readable'), false);
        assert.equal(r.spawns, 0);
    });
xrow('B7o', 'ORDER: a DIRECTORY lite.conf with mode 000 keeps the -f text (missing or not a regular file)',
    (e) => {
        pairAt(e.pkg, 'a');
        rmSync(join(lite(e), 'a', 'lite.conf'));
        mkdirSync(join(lite(e), 'a', 'lite.conf'));
        return { modes: [[join(lite(e), 'a', 'lite.conf'), 0o000]] };
    },
    (r, e) => assertRef(r, e, 'a: lite.conf is missing or not a regular file'),
    (r, e) => assertRef(r, e, 'a: lite.conf is missing or not a regular file'), { oldWhat: 'ORDER cell, same text on the old build' });
for (const f of ['before.mjs', 'after.mjs']) {
    xrow(`B8 ${f}`, `${f} with mode 000 is refused as not readable`,
        (e) => { pairAt(e.pkg, 'a'); return { modes: [[join(lite(e), 'a', f), 0o000]] }; },
        (r, e) => assertRef(r, e, NOTREAD_DRV),
        (r) => assertRan(r, 1));
    xrow(`B8o ${f}`, `ORDER: a DIRECTORY ${f} with mode 000 keeps the -f text`,
        (e) => {
            pairAt(e.pkg, 'a');
            rmSync(join(lite(e), 'a', f));
            mkdirSync(join(lite(e), 'a', f));
            return { modes: [[join(lite(e), 'a', f), 0o000]] };
        },
        (r, e) => assertRef(r, e, `a: ${f} is missing or not a regular file`),
        (r, e) => assertRef(r, e, `a: ${f} is missing or not a regular file`), { oldWhat: 'ORDER cell, same text on the old build' });
}
xrow('B8 both', 'before.mjs AND after.mjs with mode 000 are refused as not readable',
    (e) => { pairAt(e.pkg, 'a'); return { modes: [[join(lite(e), 'a', 'before.mjs'), 0o000], [join(lite(e), 'a', 'after.mjs'), 0o000]] }; },
    (r, e) => assertRef(r, e, NOTREAD_DRV),
    (r) => assertRan(r, 1));
const pairB = (e) => { pairAt(e.pkg, 'a'); pairAt(e.pkg, 'b'); conf(e, 'b', 'tools=ic-diff\nfn=add\n'); };
xrow('B9', 'tools/ic-diff.sh with mode 000 (pair b) is refused as not readable',
    (e) => { pairB(e); return { modes: [[join(e.tools, 'ic-diff.sh'), 0o000]] }; },
    (r, e) => assertRef(r, e, `b: ic-diff.sh under ${e.tools} is not readable`),
    (r) => {
        assert.equal(r.status, 2);
        assert.equal(r.spawns, 1, 'OLD: pair a runs first');
        assert.ok(hasTxt(r, 'b ic-diff: VERDICT NO-VERDICT (exit 126)'), `OLD: exit 126 in:\n${r.stdout}\n${r.stderr}`);
    });
xrow('B9o', 'ORDER: a DIRECTORY ic-diff.sh with mode 000 keeps the -f text',
    (e) => {
        pairB(e);
        rmSync(join(e.tools, 'ic-diff.sh'));
        mkdirSync(join(e.tools, 'ic-diff.sh'));
        return { modes: [[join(e.tools, 'ic-diff.sh'), 0o000]] };
    },
    (r, e) => assertRef(r, e, `b: no ic-diff.sh (a regular file) under ${e.tools}`),
    (r, e) => assertRef(r, e, `b: no ic-diff.sh (a regular file) under ${e.tools}`), { oldWhat: 'ORDER cell, same text on the old build' });
xrow('B9b', 'ORDER: ic-diff.sh 000 AND a link at base/b/ic-diff.txt: the tool text wins (tool script, then baseline files)',
    (e) => {
        pairB(e);
        mkdirSync(join(e.base, 'b'), { recursive: true });
        symlinkSync('nowhere', join(e.base, 'b', 'ic-diff.txt'));
        return { modes: [[join(e.tools, 'ic-diff.sh'), 0o000]] };
    },
    (r, e) => assertRef(r, e, `b: ic-diff.sh under ${e.tools} is not readable`, true),
    (r, e) => {
        assert.ok(r.spawns >= 1, `not the refusal: >= 1 spawn (${r.spawns})`);
        assert.equal(hasTxt(r, `b: ic-diff.sh under ${e.tools} is not readable`), false, 'OLD has no refusal text');
    });

// ---- B-10 / B-11: a bare --node name found through a relative PATH entry --------------------------------------------------
const FAKENODE = '#!/bin/sh\nexit 0\n';
const NODE_BARE = "--node: 'fakenode' is not an executable file on PATH";
const nodeSetup = (e) => {
    mkdirSync(join(e.d, 'relbin'));
    writeFileSync(join(e.d, 'relbin', 'fakenode'), FAKENODE);
    chmodSync(join(e.d, 'relbin', 'fakenode'), 0o755);
    return {};
};
const NODE_FORMS = [
    ['i', 'cwd FX, PATH=relbin:$PATH', (e) => ({ cwd: e.d, env: { PATH: `relbin:${process.env.PATH}` } })],
    ['ii', 'cwd FX/relbin, PATH=:$PATH', (e) => ({ cwd: join(e.d, 'relbin'), env: { PATH: `:${process.env.PATH}` } })],
    ['iii', 'cwd FX/relbin, PATH=.:$PATH', (e) => ({ cwd: join(e.d, 'relbin'), env: { PATH: `.:${process.env.PATH}` } })],
];
for (const [form, what, mk] of NODE_FORMS) {
    xrow(`B10${form}`, `--node fakenode (${what}) is accepted; the tool gets an absolute path to the same file`,
        (e) => { pairAt(e.pkg, 'a'); nodeSetup(e); return { opts: { node: 'fakenode', ...mk(e) } }; },
        (r, e) => {
            assertRan(r, 1);
            const argv = readLedger(e)[0].argv;
            const i = argv.indexOf('--node');
            assert.ok(i >= 0 && i + 1 < argv.length, `--node in the tool argv: ${JSON.stringify(argv)}`);
            assert.ok(argv[i + 1].startsWith('/'), `the tool's --node value starts with /: ${argv[i + 1]}`);
            assert.equal(realpathSync(argv[i + 1]), realpathSync(join(e.d, 'relbin', 'fakenode')), 'same file as the fake');
        },
        (r, e) => assertRef(r, e, NODE_BARE), { r0: false });
}
crow('B11', '--node true is refused (a builtin name is no file on PATH)',
    (e) => { pairAt(e.pkg, 'a'); return { opts: { node: 'true' } }; },
    (r, e) => assertRef(r, e, "--node: 'true' is not an executable file on PATH"));
crow('B10s', '--node sub/fakenode (a slash, cwd FX) keeps today behaviour: the run goes through',
    (e) => {
        pairAt(e.pkg, 'a');
        mkdirSync(join(e.d, 'sub'));
        writeFileSync(join(e.d, 'sub', 'fakenode'), FAKENODE);
        chmodSync(join(e.d, 'sub', 'fakenode'), 0o755);
        return { opts: { node: 'sub/fakenode' } };
    },
    (r) => assertRan(r, 1));

// ---- A18a-k (B-16 / B-17) + A18u: an unsearchable hidden directory under bench/lite -----------------------------------------
xrow('A18a', 'a hidden complete pair .z with mode 000 is refused (XU)',
    (e) => { pairAt(e.pkg, 'a'); pairAt(e.pkg, '.z'); return { modes: [[join(lite(e), '.z'), 0o000]] }; },
    (r, e) => assertRef(r, e, XU('.z')), (r) => assertRan(r, 1));
xrow('A18b', 'a hidden EMPTY .z with mode 400 is refused (XU)',
    (e) => { pairAt(e.pkg, 'a'); mkdirSync(join(lite(e), '.z')); return { modes: [[join(lite(e), '.z'), 0o400]] }; },
    (r, e) => assertRef(r, e, XU('.z')), (r) => assertRan(r, 1));
xrow('A18c', 'a hidden EMPTY .z with mode 600 is refused (XU)',
    (e) => { pairAt(e.pkg, 'a'); mkdirSync(join(lite(e), '.z')); return { modes: [[join(lite(e), '.z'), 0o600]] }; },
    (r, e) => assertRef(r, e, XU('.z')), (r) => assertRan(r, 1));
xrow('A18d', 'a hidden link .l to a complete pair in D/locked (mode 000, outside bench/lite) is refused (XU)',
    (e) => {
        pairAt(e.pkg, 'a');
        const l = join(e.d, 'locked');
        mkdirSync(l);
        for (const f of ['before.mjs', 'after.mjs', 'lite.conf']) writeFileSync(join(l, f), f === 'lite.conf' ? CONF : 'export default 1;\n');
        symlinkSync(l, join(lite(e), '.l'));
        return { modes: [[l, 0o000]] };
    }, (r, e) => assertRef(r, e, XU('.l')), (r) => assertRan(r, 1));
xrow('A18e', 'a hidden complete pair ..z with mode 000 is refused (XU, the ..?* shape)',
    (e) => { pairAt(e.pkg, 'a'); pairAt(e.pkg, '..z'); return { modes: [[join(lite(e), '..z'), 0o000]] }; },
    (r, e) => assertRef(r, e, XU('..z')), (r) => assertRan(r, 1));
xrow('A18f', 'a hidden complete pair whose name holds a newline, mode 000: the newline refusal comes first',
    (e) => { pairAt(e.pkg, 'a'); pairAt(e.pkg, '.z\nVERDICT SAME\n'); return { modes: [[join(lite(e), '.z\nVERDICT SAME\n'), 0o000]] }; },
    (r, e) => assertRef(r, e, XNL), (r) => assertRan(r, 1));
xrow('A18g', 'ORDER: .b complete pair + .z mode 000: the earlier entry .b answers (X1)',
    (e) => { pairAt(e.pkg, 'a'); pairAt(e.pkg, '.b'); pairAt(e.pkg, '.z'); return { modes: [[join(lite(e), '.z'), 0o000]] }; },
    (r, e) => assertRef(r, e, X1('.b')), (r) => assertRan(r, 1));
xrow('A18h', 'ORDER: .a mode 000 + .c complete pair: the earlier entry .a answers (XU)',
    (e) => { pairAt(e.pkg, 'a'); mkdirSync(join(lite(e), '.a')); pairAt(e.pkg, '.c'); return { modes: [[join(lite(e), '.a'), 0o000]] }; },
    (r, e) => assertRef(r, e, XU('.a')), (r) => assertRan(r, 1));
crow('A18i', 'a hidden EMPTY .z with mode 100 (searchable) is ignored',
    (e) => { pairAt(e.pkg, 'a'); mkdirSync(join(lite(e), '.z')); return { modes: [[join(lite(e), '.z'), 0o100]] }; },
    (r) => assertRan(r, 1, 1));
crow('A18j', 'a plain b (complete pair) with mode 000 keeps its old refusal',
    (e) => { pairAt(e.pkg, 'a'); pairAt(e.pkg, 'b'); return { modes: [[join(lite(e), 'b'), 0o000]] }; },
    (r, e) => assertRef(r, e, 'b: lite.conf is missing or not a regular file'), { r0: true });
crow('A18k', 'the A18a fixture under --only a is not validated',
    (e) => { pairAt(e.pkg, 'a'); pairAt(e.pkg, '.z'); return { opts: { extra: ['--only', 'a'] }, modes: [[join(lite(e), '.z'), 0o000]] }; },
    (r) => assertRan(r, 1));
crow('A18u', 'a hidden link .l to D/locked/inner (D/locked mode 000, outside bench/lite) stays ignored (ruling: leave it ignored)',
    (e) => {
        pairAt(e.pkg, 'a');
        const l = join(e.d, 'locked');
        mkdirSync(join(l, 'inner'), { recursive: true });
        symlinkSync(join(l, 'inner'), join(lite(e), '.l'));
        return { modes: [[l, 0o000]] };
    }, (r) => assertRan(r, 1, 1), { r0: true });

// ======================================================================================================================
// SR-B3b rows (burst sr-150-fix-4, helper). Oracle = PLAN-B assertion B-12 and ruling Q-SR150-HTEXT (A5: the three -h sentences
// H1 H2 H3, verbatim) + review nit 2 of SR-B3a; never the runner's code. -h is measured on the pre-B3b root first: it prints the
// help on STDOUT, exit 2, stderr empty, plain text (no comment prefix); the line wraps are re-flowed, so the text is collapsed.
const helpOf = (root, what) => {
    const r = capSync('bash', [root, '-h'], { encoding: 'utf8', env: cleanEnv({ BASHOPTS: undefined, BASH_ENV: undefined, SHELLOPTS: undefined }),
        cwd: tmpdir(), maxBuffer: 1 << 24 }, CAP, what);
    r.text = `${r.stdout}\n${r.stderr}`.replace(/\s+/g, ' ');
    return r;
};
const H1 = "--v8-flags for every tool, as one argument. Each tool's own allowlist checks it: a bad flag is a value only a tool can judge (as a bad tiers= or an fn the tool does not take), so that tool refuses it after its spawn (it exits 2: its run is NO-VERDICT).";
const H2 = 'NODE_REDIRECT_WARNINGS, CDPATH and GREP_OPTIONS are unset first)';
const H2FULL = 'NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS, CDPATH and GREP_OPTIONS are unset first)';
const H3 = "A name that starts with '.' is never a pair. On a run without --only, a hidden directory (or a hidden link to one) that holds a lite.conf, or that cannot be searched, is refused; a hidden directory without a lite.conf and a hidden dangling link are ignored.";
const times = (s, sub) => s.split(sub).length - 1;
let helpNew = null;
const hNew = () => (helpNew === null ? (helpNew = helpOf(LIVE, 'B12 new -h')) : helpNew);
test('B12a NEW build: -h exits 2 with the help on stdout and nothing on stderr (as the pre-B3b root does)', () => {
    const r = hNew();
    assert.equal(r.status, 2, `exit status; stderr: ${r.stderr}`);
    assert.equal(r.stderr, '', 'stderr is empty');
    assert.ok(r.stdout.startsWith('suite-run.sh -- '), 'stdout starts with the help title');
});
test('B12b NEW build: -h no longer says "the ONE refusal"', () => {
    assert.equal(hNew().text.includes('the ONE refusal'), false);
});
test('B12c NEW build: -h has the ruled v8-flags sentence H1 exactly once', () => {
    assert.equal(times(hNew().text, H1), 1, `H1 count in:\n${hNew().text}`);
});
test('B12d NEW build: -h has the ruled env sentence H2 (ends with GREP_OPTIONS) exactly once', () => {
    assert.equal(times(hNew().text, H2), 1, `H2 count in:\n${hNew().text}`);
});
test('B12e NEW build: -h has the ruled hidden-name sentence H3 exactly once', () => {
    assert.equal(times(hNew().text, H3), 1, `H3 count in:\n${hNew().text}`);
});
test('B12f NEW build: the H2 sentence keeps every other name (doc drift cell)', () => {
    assert.equal(times(hNew().text, H2FULL), 1, `full env list in:\n${hNew().text}`);
});
test(`B12 OLD build ${OLD_COMMIT}/${OLD_SHA_PREFIX}: -h says "the ONE refusal" and has no GREP_OPTIONS and no "is never a pair" (the must-fail control)`,
    { skip: histSkip(haveOld) }, () => {
        const r = helpOf(getOld(), 'B12 old -h');
        assert.equal(r.text.includes('the ONE refusal'), true, 'OLD has "the ONE refusal"');
        assert.equal(r.text.includes('GREP_OPTIONS'), false, 'OLD lacks GREP_OPTIONS');
        assert.equal(r.text.includes('is never a pair'), false, 'OLD lacks "is never a pair"');
    });

// A6b (SR-B3a review nit 2): dot-named PLAIN FILES beside pair a are ignored; the run is normal (exit 0, 1 spawn, over 1 pair(s)).
// Kills (engine mutant): the hidden scan's `[[ -d "$d" && ! -x "$d" ]]` weakened to `-e` -- a plain file .keep (no x bit) would then
// be refused as a hidden directory that cannot be searched. The `-d` of the NEXT line (the lite.conf test) weakened to `-e` is
// equivalent and survives: nothing has a lite.conf under a non-directory. ..keep is the ..?* pattern.
crow('A6b', 'dot-named plain files .keep and ..keep beside pair a are ignored (not hidden directories)',
    (e) => {
        pairAt(e.pkg, 'a');
        writeFileSync(join(lite(e), '.keep'), 'plain file\n');
        writeFileSync(join(lite(e), '..keep'), 'plain file\n');
        return {};
    },
    (r) => assertRan(r, 1, 1));
