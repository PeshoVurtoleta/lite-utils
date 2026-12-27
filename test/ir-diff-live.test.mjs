// test/ir-diff-live.test.mjs -- ../ir-diff.sh on REAL node spawns (PLAN-l8-g2a TASK 4, ASSERTIONS 4 and 5, live half,
// G2a-A1, A2, D3, D4). Real node = process.execPath (the leg's node) behind fixtures/ir-diff/live/node-wrap.sh, passed
// as --node; the wrap writes one ledger line per node start, so spawns are counted. Drivers are the committed assembled
// files of fixtures/ir-diff/drivers/ (closing form T); nothing is assembled at test time.
// ALLOW is typed here (never read from the root): majors 24, 26, 27 on any arch, 22 on arm64 and x64. On any other node
// every row expects the exact exit-2 refusal naming the major, after 1 spawn. Never a skip for that.
// A verdict = the exit code AND exactly one stdout line `VERDICT <x>`. Spawn budget: 3 before the first driver run
// (-p, --v8-options twice), then 3 runs per side: 9 in diff mode, 6 with --report.
// NORM fixture = ea-esc-prop (p0; p1 is the _perturb side). No NORM fixture has a JSCall unit on v24+, so by G2a-A1 the
// v24+ legs carry NO live K2-raw twin: they rely on the offline N1 / N2 twins of ir-diff-key.test.mjs plus the no-root
// control. v22 legs carry the K5-raw twin.
// Twins are one edit on a private copy of the root, the anchor exactly once in the tool part (self_test() left out).
// Caps: TOOL_CAP per tool call. No timing assertion. The private dirs are irdl-*.
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, readdirSync, rmSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', 'ir-diff.sh');
const DRIVERS = join(HERE, 'fixtures', 'ir-diff', 'drivers');
const WRAP = join(HERE, 'fixtures', 'ir-diff', 'live', 'node-wrap.sh');
const TOOL_CAP = 600000;   // one tool call: about 2 s on an M4 Pro; GitHub macOS runs such rows 12 to 13 times slower (CI run 51629599988)
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;

const ALLOW_ANY_ARCH = [24, 26, 27];
const ALLOW_22_ARCH = ['arm64', 'x64'];
const MAJOR = Number(process.versions.node.split('.')[0]);
const ARCH = process.arch;
const ALLOWED = ALLOW_ANY_ARCH.includes(MAJOR) || (MAJOR === 22 && ALLOW_22_ARCH.includes(ARCH));
const V22 = MAJOR === 22;

const TOP = mkdtempSync(join(tmpdir(), 'irdl-'));
const MADE = new Set();
after(() => rmSync(TOP, { recursive: true, force: true }));
function priv(tag) { const d = mkdtempSync(join(TOP, `${tag}-`)); MADE.add(d); return d; }
function rm(d) { rmSync(d, { recursive: true, force: true }); if (!existsSync(d)) MADE.delete(d); }

function cleanEnv(set) {
    const env = { ...process.env };
    const names = ['NODE', 'NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'NODE_TEST_CONTEXT',
        'EDITOR', 'VISUAL', 'TMPDIR', 'POSIXLY_CORRECT', 'SHELLOPTS', 'BASHOPTS', 'BASH_ENV', 'ENV', 'CDPATH', 'OUT_NAMES',
        ...Object.keys(env).filter((k) => k.startsWith('GIT_'))];
    for (const k of names) env[k] = undefined;   // not a delete: node re-inserts some missing keys
    return { ...env, ...set };
}

// ---- one tool call ----------------------------------------------------------------------------------------------------
// -> { status, stdout, stderr, ledger: [{ pwd, last, link, argv }], left: entries of the call's TMPDIR }
let ROOT_CALLS = 0;
function call(args, { root = ROOT, tmp } = {}) {
    const d = priv('call');
    const t = tmp || join(d, 'tmp');
    if (!tmp) mkdirSync(t);
    const ledger = join(d, 'ledger');
    writeFileSync(ledger, '');
    const r = capSync('bash', [root, '--node', WRAP, ...args],
        { encoding: 'utf8', cwd: d, env: cleanEnv({ TMPDIR: t, IRDL_NODE: process.execPath, IRDL_LEDGER: ledger }) },
        TOOL_CAP, `ir-diff ${args.join(' ')}`);
    ROOT_CALLS++;
    const lines = readFileSync(ledger, 'utf8').split('\n').filter((l) => l !== '')
        .map((l) => { const [pwd, last, link, argv] = l.split('\t'); return { pwd, last, link, argv }; });
    const out = { status: r.status, stdout: r.stdout, stderr: r.stderr, ledger: lines, left: readdirSync(t) };
    rm(d);
    return out;
}
const MEMO = new Map();
function memo(key, make) { if (!MEMO.has(key)) MEMO.set(key, make()); return MEMO.get(key); }

const drv = (name) => join(DRIVERS, name);
const P0 = (name) => drv(`${name}.T.p0.mjs`);
const diffArgs = (a, b, ...more) => [...more, '--fn', 'target', a, b];
const repArgs = (a) => ['--report', '--fn', 'target', a];
const diffCall = (a, b, ...more) => memo(`diff ${a} ${b} ${more.join(' ')}`, () => call(diffArgs(a, b, ...more)));
const repCall = (a) => memo(`report ${a}`, () => call(repArgs(a)));

// ---- checkers (pure) --------------------------------------------------------------------------------------------------
const shown = (r) => `status ${r.status}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`;
function verdictLine(r, word) {
    assert.deepEqual(r.stdout.split('\n').filter((l) => l.startsWith('VERDICT ')), [`VERDICT ${word}`], shown(r));
}
// the driver runs of a ledger: the starts whose last argument is ./<name>
const runsOf = (r) => r.ledger.filter((e) => e.last.startsWith('./'));
function verdict(r, status, word, spawns) {
    assert.equal(r.status, status, shown(r));
    verdictLine(r, word);
    assert.equal(r.stderr, '', shown(r));
    assert.equal(r.ledger.length, spawns, `node starts\n${r.ledger.map((e) => e.argv).join('\n')}\n${shown(r)}`);
    assert.equal(runsOf(r).length, spawns - 3, 'driver runs');
    assert.deepEqual(r.left, [], 'TMPDIR of the call');
}
function refusal(r) {
    const why = MAJOR === 22 ? `node 22 on architecture ${ARCH} is not known (arm64 and x64 are)`
        : `node major ${MAJOR} is not known (22, 24, 26 and 27 are)`;
    assert.equal(r.status, 2, shown(r));
    assert.equal(r.stdout, '', shown(r));
    assert.equal(r.stderr, `ir-diff: ${why}: ${WRAP} is ${process.version} ${process.platform}-${ARCH}\nVERDICT NO-VERDICT\n`);
    assert.equal(r.ledger.length, 1, shown(r));
    assert.deepEqual(r.left, []);
}
// a row: on a node outside ALLOW the call must be the refusal, else `ok` judges it
function row(r, ok) { if (ALLOWED) ok(r); else refusal(r); }

function keyLines(r) {
    const lines = r.stdout.split('\n');
    const at = lines.findIndex((l) => l.startsWith('  target: OK -- '));
    assert.ok(at >= 0, shown(r));
    const n = /^  target: OK -- (\d+) counted operations$/.exec(lines[at]);
    assert.ok(n, shown(r));
    const keys = lines.slice(at + 1, lines.indexOf('', at + 1));
    let sum = 0;
    for (const k of keys) {
        const m = /^  count=([1-9]\d*)  (\S.*)$/.exec(k);
        assert.ok(m, `not a key line: ${k}`);
        sum += Number(m[1]);
    }
    assert.ok(keys.length >= 1, shown(r));
    assert.equal(sum, Number(n[1]), 'the counts add up to the head line');
    return keys.sort();
}

// ---- rows -------------------------------------------------------------------------------------------------------------
test('node-wrap.sh is committed executable', { skip }, () => {
    assert.ok(existsSync(ROOT), 'the root exists');
    assert.equal(statSync(WRAP).mode & 0o111, 0o111);
});

for (const [a, b] of [['fold-1', 'fold-arr'], ['ea-esc-prop', 'ea-noesc-prop'], ['wb-smi', 'wb-obj'], ['guard-a', 'guard-b']]) {
    test(`diff ${a} / ${b}: DIFF, exit 1, 9 node starts`, { skip }, () => {
        row(diffCall(P0(a), P0(b)), (r) => {
            verdict(r, 1, 'DIFF', 9);
            assert.ok(r.stdout.split('\n').some((l) => l.startsWith('  target: DIFF -- the key multiset differs ')), shown(r));
        });
    });
}

const sameOracle = (r) => {
    verdict(r, 0, 'SAME', 9);
    assert.ok(r.stdout.split('\n').some((l) => l.startsWith('  target: SAME -- identical key multiset, ')), shown(r));
};
test('A/A fold-1: SAME', { skip }, () => { row(diffCall(P0('fold-1'), P0('fold-1')), sameOracle); });
const normPlain = P0('ea-esc-prop');
const normPerturb = drv('ea-esc-prop.T.p1.mjs');
test('A/A NORM plain vs _perturb (ea-esc-prop p0 / p1): SAME', { skip }, () => {
    assert.notEqual(readFileSync(normPlain, 'utf8'), readFileSync(normPerturb, 'utf8'), 'the two sides differ as files');
    row(diffCall(normPlain, normPerturb), sameOracle);
});

test('--report fold-1: OK, well-formed key lines, an AllocCall, 6 node starts', { skip }, () => {
    row(repCall(P0('fold-1')), (r) => {
        verdict(r, 0, 'OK', 6);
        assert.ok(keyLines(r).some((l) => /^  count=\d+  AllocCall /.test(l)), shown(r));
    });
});

// G2a-D3: two --report calls on the same driver bytes, the driver dir 84 chars longer in the second (85 - 1)
let PATHS = null;
function pathPair(root = ROOT) {
    const top = priv('path');
    const one = (name) => {
        const dir = join(top, name, 'drv');
        const tmp = join(top, name, 'tmp');
        mkdirSync(dir, { recursive: true });
        mkdirSync(tmp);
        copyFileSync(normPlain, join(dir, 'ea-esc-prop.T.p0.mjs'));
        return call(repArgs(join(dir, 'ea-esc-prop.T.p0.mjs')), { root, tmp });
    };
    const pair = { s: one('s'), l: one('L'.repeat(85)) };
    rm(top);
    return pair;
}
const driverPaths = (r) => runsOf(r).map((e) => e.link || join(e.pwd, e.last));
function longerBy84(s, l) {
    const a = driverPaths(s);
    const b = driverPaths(l);
    assert.equal(a.length, 3);
    assert.equal(b.length, 3);
    b.forEach((p, i) => assert.equal(p.length - a[i].length, 84, `run ${i + 1}: ${a[i]} / ${p}`));
}
const sameKeys = (s, l) => assert.deepEqual(keyLines(l), keyLines(s));

test('NORM A/A at two path lengths 84 chars apart: the same key lines', { skip }, () => {
    PATHS = pathPair();
    const { s, l } = PATHS;
    row(s, (r) => verdict(r, 0, 'OK', 6));
    row(l, (r) => verdict(r, 0, 'OK', 6));
    if (!ALLOWED) return;
    longerBy84(s, l);
    sameKeys(s, l);
    // controls, in memory: the same call against itself is 0 apart; one edited key line is not equal
    assert.throws(() => longerBy84(s, s), /0 !== 84/);
    const edited = { ...l, stdout: l.stdout.replace(/^(  count=\d+  AllocCall .*)$/m, '$1x') };
    assert.notEqual(edited.stdout, l.stdout, 'the edit applied');
    assert.throws(() => sameKeys(s, edited), { name: 'AssertionError' });
});

const OSR_WHY = V22 ? 'OSR compile of target, in run 1'
    : "0 units in run 1: TurboFan never compiled 'target' (no such name, or not warm: let a helper that has already called 5 other functions call it 300000 times from inside a function, with 'target' read from a table: via(table[i & 7], i))";
function noVerdict(r, why) {
    verdict(r, 2, 'NO-VERDICT', 6);
    assert.ok(r.stdout.split('\n').includes(`  target: NO-VERDICT -- ${why}`), `want: ${why}\n${shown(r)}`);
}
test('--report osr.self: NO-VERDICT (v22 the OSR compile, v24+ 0 units)', { skip }, () => {
    row(repCall(drv('osr.self.p0.mjs')), (r) => noVerdict(r, OSR_WHY));
});

// forge-only.self calls target once (never compiled by TurboFan) and prints one whole unit by hand. v24+: the unit reads,
// the code log has no record for it. v22: the printed banner is not this node's graph banner.
const WANT22 = ARCH === 'x64' ? 'before instruction selection' : 'V8.TFTurboshaftRecreateSchedule';
const FORGE_WHY = V22
    ? `unknown banner on the last Turboshaft section: ----- V8.TFTurboshaftSpecialRPOScheduling ----- (want ----- ${WANT22} -----), in run 1`
    : "the log of run 1 holds 0 TurboFan code record(s) of 'target', the trace 1 unit(s)";
test('--report forge-only.self: a unit printed by the driver is NO-VERDICT', { skip }, () => {
    row(repCall(drv('forge-only.self.p0.mjs')), (r) => noVerdict(r, FORGE_WHY));
});

const NATIVES = ['--v8-flags', '--allow-natives-syntax'];
test('diff callee-a / callee-b with --allow-natives-syntax: DIFF, JSCall target=ha / hb', { skip }, () => {
    row(diffCall(P0('callee-a'), P0('callee-b'), ...NATIVES), (r) => {
        verdict(r, 1, 'DIFF', 9);
        const lines = r.stdout.split('\n');
        assert.ok(lines.some((l) => /^  before=1 after=0  JSCall .* target=ha$/.test(l)), shown(r));
        assert.ok(lines.some((l) => /^  before=0 after=1  JSCall .* target=hb$/.test(l)), shown(r));
    });
});
test('diff callee-a / callee-b without the flag: the driver fails, NO-VERDICT', { skip }, () => {
    row(diffCall(P0('callee-a'), P0('callee-b')), (r) => {
        verdict(r, 2, 'NO-VERDICT', 9);
        const lines = r.stdout.split('\n');
        assert.ok(lines.includes('  target: NO-VERDICT -- before: driver exited 1 in run 1'), shown(r));
        assert.ok(lines.includes('  target: NO-VERDICT -- after: driver exited 1 in run 1'), shown(r));
    });
});

// ---- twins ------------------------------------------------------------------------------------------------------------
// a private copy of the root with one edit; self_test() (which quotes the tool part) is neither searched nor edited
function twin(name, from, to, body) {
    const lines = readFileSync(ROOT, 'utf8').split('\n');
    const start = lines.indexOf('self_test() {');
    const cli = lines.findIndex((l) => l.startsWith('# CLI PARSING & VALIDATION'));
    const end = lines.lastIndexOf('}', cli);
    assert.ok(start > 0 && end > start && cli > end, `${name}: self_test() cut points`);
    const head = `${lines.slice(0, start).join('\n')}\n`;
    const self = `${lines.slice(start, end + 1).join('\n')}\n`;
    const tail = lines.slice(end + 1).join('\n');
    const inHead = head.split(from).length - 1;
    const inTail = tail.split(from).length - 1;
    assert.equal(inHead + inTail, 1, `${name}: the anchor matches ${inHead + inTail} times in the tool part, want 1: ${from}`);
    const d = priv('twin');
    const good = join(d, 'good.sh');
    const bad = join(d, 'bad.sh');
    writeFileSync(good, head + self + tail);
    writeFileSync(bad, head.replace(from, () => to) + self + tail.replace(from, () => to));
    try { body(good, bad); } finally { rm(d); }
}

test('control: a root that does not parse fails the A/A oracle before any node start', { skip }, () => {
    twin('broken', '# --- Spawns start here ---', 'if then\n# --- Spawns start here ---', (good, bad) => {
        row(call(diffArgs(P0('fold-1'), P0('fold-1')), { root: good }), sameOracle);
        const r = call(diffArgs(P0('fold-1'), P0('fold-1')), { root: bad });
        assert.throws(() => row(r, sameOracle), { name: 'AssertionError' });
        assert.equal(r.ledger.length, 0, shown(r));
        assert.match(r.stderr, /syntax error/);
    });
});

if (ALLOWED) {
    test('twin K1-resolution (AllocCall size not read): fold-1 / fold-arr reads SAME', { skip }, () => {
        twin('K1', '    s = operand(r, 2)\n', '    s = ""\n', (good, bad) => {
            const a = diffArgs(P0('fold-1'), P0('fold-arr'));
            verdict(call(a, { root: good }), 1, 'DIFF', 9);
            const r = call(a, { root: bad });
            assert.throws(() => verdict(r, 1, 'DIFF', 9), { name: 'AssertionError' });
            sameOracle(r);
        });
    });

    // the leg's major out of graph_banner: the live rows see the refusal
    const BANNER = V22 ? [`    22-${ARCH}) `, `    22x-${ARCH}) `] : [`${MAJOR}-*`, `${MAJOR}x-*`];
    test(`twin ALLOW-removed (node ${MAJOR}): the pair and the report are refused after 1 spawn`, { skip }, () => {
        twin('ALLOW', BANNER[0], BANNER[1], (good, bad) => {
            const a = diffArgs(P0('fold-1'), P0('fold-arr'));
            verdict(call(a, { root: good }), 1, 'DIFF', 9);
            for (const [args, ok] of [[a, (r) => verdict(r, 1, 'DIFF', 9)], [repArgs(P0('fold-1')), (r) => verdict(r, 0, 'OK', 6)]]) {
                const r = call(args, { root: bad });
                assert.throws(() => ok(r), { name: 'AssertionError' });
                assert.equal(r.status, 2, shown(r));
                assert.equal(r.ledger.length, 1, shown(r));
            }
        });
    });
}

if (ALLOWED && V22) {
    const K5 = '  if (op == "DeoptimizeIf" && raw ~ /^\\[1[],]/) return "DeoptimizeIf [negated]"\n'
        + '  if (op == "DeoptimizeIf" && raw ~ /^\\[0[],]/) return "DeoptimizeIf [plain]"\n';
    const RAW = '  if (op == "DeoptimizeIf" && raw ~ /^\\[[01][],]/) return op " " raw\n';
    test('twin K5-raw (node 22, the DeoptimizeIf meta with its pointer is the key): the NORM rows fail', { skip }, () => {
        twin('K5', K5, RAW, (good, bad) => {
            for (const args of [diffArgs(normPlain, normPlain), diffArgs(normPlain, normPerturb)]) {
                sameOracle(call(args, { root: good }));
                const r = call(args, { root: bad });
                assert.throws(() => sameOracle(r), { name: 'AssertionError' });
                assert.ok(r.status === 2 || r.status === 1, shown(r));
                verdictLine(r, r.status === 2 ? 'NO-VERDICT' : 'DIFF');
                if (r.status === 2) assert.match(r.stdout, /null control: run \d differs from run 1/);
            }
            const { s, l } = pathPair(bad);
            for (const r of [s, l]) noVerdictByNull(r);
        });
    });
}
function noVerdictByNull(r) {
    assert.equal(r.status, 2, shown(r));
    verdictLine(r, 'NO-VERDICT');
    assert.match(r.stdout, /null control: run \d differs from run 1/);
}

test('retention: every call left its TMPDIR empty and no private dir of this file is left', { skip }, () => {
    assert.ok(existsSync(ROOT), 'the root exists');
    assert.ok(ROOT_CALLS >= 1, 'calls were made');
    for (const r of MEMO.values()) assert.deepEqual(r.left, []);
    assert.deepEqual([...MADE], []);
    assert.deepEqual(readdirSync(TOP), []);
});
