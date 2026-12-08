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
    chmodSync, readFileSync } from 'node:fs';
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

function runRoot(root, e, { tools = e.tools, pkg = e.pkg, extra = [], base = e.base } = {}, what) {
    const env = cleanEnv({ TMPDIR: e.rtmp, SRG1_LEDGER: e.ledger, SRG1_CTL: e.ctl, ME: 'm9',
        BASHOPTS: undefined, BASH_ENV: undefined, SHELLOPTS: undefined });
    const r = capSync('bash', [root, '--tools', tools, '--node', '/bin/sh', '--baseline', base, ...extra, pkg],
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
const root0 = typeof process.getuid === 'function' && process.getuid() === 0;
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
            else {
                assert.equal(hasTxt(r, XR(a)), false, 'OLD has no refusal text');
                assert.ok(r.spawns >= 1 || r.status !== 2, `OLD: not the NEW refusal (status ${r.status}, spawns ${r.spawns})`);
            }
        } finally { chmodSync(a, 0o755); }
    }));
}
