// test/code-size-diff-wasm.test.mjs -- the documented Wasm limit of ../code-size-diff.sh (F236): -h, Limits, "a driver
// that runs WebAssembly can read NO-VERDICT (a .ts driver, or one that calls fetch(), runs Wasm too)".
// These rows pin what the tool does TODAY; they are no promise that it stays so.
// Where each expectation comes from:
//   replay: src/code-size-diff.sh marker map mk[] and the tier / kind tripwire (one kind per tier and one tier per
//     kind within a log). The captured location-less `*` line (wasm-locless/W-v26.log, kind 5) is no target record
//     (no script location), so with no other turbo record there is no conflict: OK, measured in [ignition]
//     (judge_one's text). With the v26 fixture's own turbo records (another kind) it conflicts; W-v26's other line
//     (empty marker) is not in mk[].
//   live: the outcomes measured on node v22.23.5, v24.22.3 and v26.8.2 (other majors skip): a module only compiled
//     writes no Wasm code record (OK); Turbofan-only Wasm code (--no-liftoff) writes `*` records, no empty-marker
//     one (OK while no JS turbo record exists, hence 20 calls); fetch() runs Wasm that logs empty markers
//     (NO-VERDICT).
// Spawns: capSync only. cwd and TMPDIR are private csdw- dirs, removed in `finally`. CSDW_ROOT=<path> points the rows
// at another root (revert checks).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, readFileSync, mkdirSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.CSDW_ROOT || join(HERE, '..', 'code-size-diff.sh');
if (process.env.CSDW_ROOT) console.log(`# CSDW_ROOT=${process.env.CSDW_ROOT}`);
const FX = join(HERE, 'fixtures', 'code-size-diff');
const REPLAY = join(FX, 'replay-node.sh');
const TOOL_CAP = 300000;
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const major = process.versions.node.split('.')[0];
const liveSkip = skip || (['22', '24', '26'].includes(major) ? false
    : `node ${process.version}: the Wasm outcomes were measured on majors 22 / 24 / 26 only`);

const ENV = { ...process.env };
for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'GIT_EDITOR',
    'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;   // not a delete: node's child_process re-inserts a missing NODE_V8_COVERAGE key

function withTmp(fn) {
    const d = mkdtempSync(join(tmpdir(), 'csdw-'));
    try { mkdirSync(join(d, 'tmp')); return fn(d); } finally { rmSync(d, { recursive: true, force: true }); }
}
function runRoot(d, node, args, what) {
    const r = capSync('/bin/bash', [ROOT, '--node', node, '--report', '--runs', '3', '--tiers', 'ignition', ...args],
        { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: join(d, 'tmp') }, maxBuffer: 64 * 1024 * 1024 },
        TOOL_CAP, what);
    return { status: r.status, out: r.stdout + r.stderr };
}
function expectOk(r, fn) {
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(r.out.split('\n').filter((l) => l.startsWith('VERDICT ')), ['VERDICT OK'], r.out);
    assert.ok(r.out.split('\n').includes(`  ${fn}: OK -- measured in [ignition]`), r.out);
}
// exit 2 with exactly one NO-VERDICT reason, starting with `reason`
function expectNoVerdict(r, fn, reason) {
    assert.equal(r.status, 2, r.out);
    assert.deepEqual(r.out.split('\n').filter((l) => l.startsWith('VERDICT ')), ['VERDICT NO-VERDICT'], r.out);
    const nv = r.out.split('\n').filter((l) => l.includes(': NO-VERDICT -- '));
    assert.equal(nv.length, 1, r.out);
    assert.ok(nv[0].startsWith(`  ${fn}: NO-VERDICT -- unreadable code log in run 1: ${reason}`), r.out);
}

// ---- replay (no real node) ------------------------------------------------------------------------------------
test('F236 (1) replay: an ignition-only log + a location-less Wasm `*` record -> OK; two twins read NO-VERDICT',
    { skip }, () => {
        const wasm = readFileSync(join(FX, 'wasm-locless', 'W-v26.log'), 'latin1').split('\n').filter(Boolean);
        const last = (l) => l.slice(l.lastIndexOf(',') + 1);
        const star = wasm.filter((l) => last(l) === '*');
        const empty = wasm.filter((l) => last(l) === '');
        assert.equal(star.length, 1, 'one `*` record in W-v26.log');
        assert.equal(empty.length, 1, 'one empty-marker record in W-v26.log');
        const full = (k) => readFileSync(join(FX, 'node-26.8.2', `tf-ctrl.run${k}.log`), 'latin1');
        const isOptimized = (l) => l.startsWith('code-creation,JS,') && last(l) !== '~';
        // an optimized record goes together with its code-source-info row, the row right after it
        const ignitionOnly = (k) => full(k).split('\n').filter((l, i, a) => !isOptimized(l)
            && !(l.startsWith('code-source-info,') && i > 0 && isOptimized(a[i - 1]))).join('\n');
        assert.ok(full(1).split('\n').some(isOptimized), 'the fixture log holds optimized records to drop');
        assert.ok(!ignitionOnly(1).split('\n').some(isOptimized), 'none is left');
        const replay = (base, line) => withTmp((d) => {
            const a = join(d, 'a');
            mkdirSync(a);
            copyFileSync(join(FX, 'live', 'tf-ctrl.mjs'), join(a, 'drv.mjs'));
            for (const k of [1, 2, 3]) {
                const t = base(k);
                writeFileSync(join(a, `run.${k}.log`), t + (t.endsWith('\n') ? '' : '\n') + line + '\n', 'latin1');
                writeFileSync(join(a, `run.${k}.src`), `tf-ctrl.run${k}.log\n`);
            }
            return runRoot(d, REPLAY, ['--fn', 'natFn', '--v8-flags', '--allow-natives-syntax', join(a, 'drv.mjs')],
                'code-size-diff.sh F236 (1) replay');
        });
        expectOk(replay(ignitionOnly, star[0]), 'natFn');
        expectNoVerdict(replay(full, star[0]), 'natFn', 'tier-marker/CodeKind conflict');
        expectNoVerdict(replay(ignitionOnly, empty[0]), 'natFn', 'unknown code tier marker');
    });

// ---- live (the running node only) -----------------------------------------------------------------------------
// the hand-assembled module of code-size-diff-live.test.mjs M3_W: export add: i32 x i32 -> i32
const MODULE = [
    'const bytes = new Uint8Array([',
    '  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,',
    '  0x01, 0x07, 0x01, 0x60, 0x02, 0x7f, 0x7f, 0x01, 0x7f,',
    '  0x03, 0x02, 0x01, 0x00,',
    '  0x07, 0x07, 0x01, 0x03, 0x61, 0x64, 0x64, 0x00, 0x00,',
    '  0x0a, 0x09, 0x01, 0x07, 0x00, 0x20, 0x00, 0x20, 0x01, 0x6a, 0x0b,',
    ']);',
    'const mod = new WebAssembly.Module(bytes);',
];
const HOT_JS = [
    'function hot(a, b) { return (a + b) | 0; }',
    'let acc = 0;',
    'for (let i = 0; i < 200000; i++) acc = hot(acc, i & 7);',
    'if (acc === 0.5) console.log(acc);',
];
const callWasm = (n) => [
    'const add = new WebAssembly.Instance(mod, {}).exports.add;',
    'function hot(a, b) { return add(a, b) | 0; }',
    'let acc = 0;',
    `for (let i = 0; i < ${n}; i++) acc = hot(acc, i & 7);`,
    'if (acc === 0.5) console.log(acc);',
];
const FETCH = [
    'import { createServer } from \'node:http\';',
    'const srv = createServer((req, res) => res.end(\'ok\'));',
    'await new Promise((done) => srv.listen(0, \'127.0.0.1\', done));',
    'const res = await fetch(`http://127.0.0.1:${srv.address().port}/`);',
    'const text = await res.text();',
    'srv.close();',
    'if (text !== \'ok\') process.exitCode = 1;',
];
const drv = (...parts) => parts.flat().join('\n') + '\n';

// one report run of a driver on this node; logs = the raw run logs when withLogs (report mode: <out>/raw/one/)
function live(text, what, extra = [], withLogs = false) {
    return withTmp((d) => {
        writeFileSync(join(d, 'drv.mjs'), text);
        const out = withLogs ? ['--out', join(d, 'O')] : [];
        const r = runRoot(d, process.execPath, [...extra, ...out, '--fn', 'hot', 'drv.mjs'], what);
        const raw = (k) => readFileSync(join(d, 'O', 'raw', 'one', `run.${k}.log`), 'latin1');
        if (withLogs && r.status === 0) r.logs = [1, 2, 3].map(raw);
        return r;
    });
}

test('F236 (2) live: a module only compiled -> OK; the calling twin reads NO-VERDICT', { skip: liveSkip }, () => {
    expectOk(live(drv(MODULE, HOT_JS, 'if (!mod) console.log(mod);'), 'code-size-diff.sh F236 (2)'), 'hot');
    expectNoVerdict(live(drv(MODULE, callWasm(200000)), 'code-size-diff.sh F236 (2) calling twin'), 'hot',
        'unknown code tier marker');
});

test('F236 (3) live: Wasm called 20 times, --no-liftoff -> OK with `*` records logged', { skip: liveSkip }, () => {
    const r = live(drv(MODULE, callWasm(20)), 'code-size-diff.sh F236 (3)', ['--v8-flags', '--no-liftoff'], true);
    expectOk(r, 'hot');
    r.logs.forEach((log, i) => {
        const marks = log.split('\n').map((l) => l.split(','))
            .filter((f) => f.length === 9 && f[0] === 'code-creation' && f[1] === 'JS' && !f[6].includes(' '))
            .map((f) => f[8]);
        assert.ok(marks.includes('*'), `run ${i + 1}: no location-less * record, the row would be vacuous`);
        assert.ok(!marks.includes(''), `run ${i + 1}: an empty-marker location-less record`);
    });
});

test('F236 (4) live: fetch() before the hot loop -> NO-VERDICT; without it -> OK', { skip: liveSkip }, () => {
    expectNoVerdict(live(drv(FETCH, HOT_JS), 'code-size-diff.sh F236 (4)'), 'hot', 'unknown code tier marker');
    expectOk(live(drv(HOT_JS), 'code-size-diff.sh F236 (4) no-fetch twin'), 'hot');
});
