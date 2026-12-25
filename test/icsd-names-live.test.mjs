// test/icsd-names-live.test.mjs -- ../ic-diff.sh and ../code-size-diff.sh on REAL node spawns over function names that
// hold a space, a path or V8's own log rows (icsd-names, DESIGN C1 to C10). Every exit code is the one the brief table
// fixes (task0 + names-rest logs), never one read from the build under test. Drivers are generated at run time into a
// private folder, because a forged name holds the driver's own path.
// A row = (case, node column): `--node <abs>`, exit code and, on exit 0 / 1 / 2, the `  <fn>: ` verdict line.
// The `v1.6.0` column runs the v1.6.0 roots (`git show`) on the PATH node: the must-fail proof is by exit code.
// ICSDN_IC_ROOT / ICSDN_CS_ROOT override the roots under test (revert check).
// NODES: v22.23.5, v24.22.3, v26.13.1, v27.0.0-alpha.0.1.0 under CSDL_NODES_DIR (default <repo>/.handoff/nodes),
// v26.8.2 at /opt/homebrew/bin/node (override ICSDN_NODE_2682) and the PATH node. A node that is not there is a NAMED skip.
// ic-diff reads v26 / v27; on v22 / v24 only ic8 runs (NO-VERDICT: code kind outside the allowlist).
// Spawns: capSync and armGroup only (test/spawn-cap.mjs). Rows of one column run side by side, at most 5.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { capSync, armGroup, noTimeout } from './spawn-cap.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');
const ROOTS = {
    ic: process.env.ICSDN_IC_ROOT || join(REPO, 'ic-diff.sh'),
    cs: process.env.ICSDN_CS_ROOT || join(REPO, 'code-size-diff.sh'),
};
const TOOL_CAP = 600000;   // one tool run: up to 55 s on an M4 Pro, over 150 s on GitHub's macOS (CI run 51629599988)
const PROBE_CAP = 60000;
const SIDE_BY_SIDE = 5;
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const CI_STRICT = process.env.CI === 'true';

const ENV = { ...process.env };
for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'GIT_EDITOR', 'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;   // not a delete: node's child_process re-inserts a missing NODE_V8_COVERAGE key

// ---- drivers -----------------------------------------------------------------------------------------------------------
const q = JSON.stringify;
const pair = (ext, make) => ({ [`before.${ext}`]: make('before'), [`after.${ext}`]: make('after') });
const G = 'const store = { get(p) { return p.a; } };\n';
const LOOP = (n) => `const s = { a: 1, b: 2 };\nfor (let i = 0; i < 200; i++) { store.get(s); routes[${q(n)}](s); }\n`;
const ab = (side) => (side === 'before' ? 'a' : 'b');
const LONG = 'let q = p; q = q * 3 + 7; q = q ^ 5; return q - p;';
const route = () => pair('mjs', (s) => `${G}const routes = { "get /users": (p) => p.${ab(s)} };\n${LOOP('get /users')}`);
const evalSrc = (s, tail = '') => q(`({ "get /users": (p) => p.${ab(s)} })${tail}`);
const viaNewFunction = () => pair('mjs', (s) => `${G}const routes = new Function(${q(`return { "get /users": (p) => p.${ab(s)} };`)})();\n${LOOP('get /users')}`);
const viaEval = (tail) => () => pair('mjs', (s) => `${G}const routes = (0, eval)(${evalSrc(s, tail)});\n${LOOP('get /users')}`);

const swap = () => pair('mjs', (s) => {
    const [x, y] = s === 'before' ? ['a', 'b'] : ['b', 'a'];
    return `const o = {\n  "get"(p) { return p[0].${x}; },\n  "get /x"(p) { return p[0].${y}; },\n};\nconst s = [{ a: 1, b: 2 }];\n`
        + 'for (let i = 0; i < 200; i++) {\n  o["get"](s);\n  o["get /x"](s);\n}\n';
});
const onlySlash = () => pair('mjs', () => 'const o = {\n  "get /x"(p) { return p[0].a; },\n};\nconst s = [{ a: 1, b: 2 }];\nfor (let i = 0; i < 200; i++) {\n  o["get /x"](s);\n}\n');

const icForged = (prop) => `z /z.cjs:1:1,0x1,~\ncode-creation,JS,10,1,0x1000,64,get /q.cjs:1:1,0x1,~\nLoadIC,0x1001,1,1,1,0,1,0x1,${prop},,\ncode-creation,JS,10,1,0x10,9,z`;
const icForgeFile = (real, name, forged) => `const o = {\n  "get"(p) { return p[0].${real}; },\n${forged ? `  ${q(name)}(p) { return p[0].${forged}; },\n` : ''}};\n`
    + `const s = [{ a: 1, b: 2 }];\nfor (let i = 0; i < 200; i++) {\n  o["get"](s);\n${forged ? `  o[${q(name)}](s);\n` : ''}}\n`;
// fr1i: the forged rows add a record on the after side only; fr2i: each side's forged row carries the other side's key
const fr1i = () => ({ 'before.mjs': icForgeFile('a', '', ''), 'after.mjs': icForgeFile('a', icForged('zz'), 'b') });
const fr2i = () => ({ 'before.mjs': icForgeFile('a', icForged('b'), 'q'), 'after.mjs': icForgeFile('b', icForged('a'), 'q') });

const ss4ic = (d) => pair('mjs', (s) => {
    const n = `get file://${d}/${s}.mjs:9:1,0x1,~\nscript-source,999999,z`;
    return `${G}const routes = { ${q(n)}: (p) => p.${ab(s)} };\n${LOOP(n)}`;
});
const rgb = (ext) => () => pair(ext, () => 'const o = { get(p) { return p.a; }, hot(p) { return p + 1; }, "rgb(1, 2, 3)": (p) => p.a };\n'
    + 'const s = { a: 1, b: 2 };\nfor (let i = 0; i < 200; i++) { o.get(s); o.hot(i); o["rgb(1, 2, 3)"](s); }\n');

// ordinary program: classes, private and static members, generators, eval, vm, streams
const BODY = `import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import crypto from 'node:crypto'; import { EventEmitter } from 'node:events'; import { Readable, Transform } from 'node:stream'; import { pipeline } from 'node:stream/promises'; import http from 'node:http'; import assert from 'node:assert'; import util from 'node:util'; import url from 'node:url'; import vm from 'node:vm'; import timers from 'node:timers/promises';
class Base { #p = 1; static s = 2; get value() { return this.#p; } set value(v) { this.#p = v; } static { Base.t = 3; } get(o) { return o.@K@; } }
class Kid extends Base { constructor() { super(); this.k = 1; } *gen() { yield 1; yield* [2, 3]; } async am() { await null; return 1; } async *ag() { yield 1; } [Symbol.iterator]() { return this.gen(); } ['com' + 'puted']() { return 2; } }
const mk = (n) => (x) => x + n; const hot = function (p) { @H@ }; const anon = [() => 1, function () { return 2; }];
const routes = { 'get /users': (p) => p.a, 'post /users/:id': (p) => p.b, 'GET /': () => 1, '': () => 1, ' ': () => 2 };
const kid = new Kid(), s = { a: 1, b: 2 }; let n = 0;
for (let i = 0; i < 400; i++) { n += kid.get(s) + hot(i) + mk(1)(i) + kid.value + routes['get /users'](s) + routes['post /users/:id'](s) + routes['GET /']() + anon[i % 2](); for (const v of kid) n += v; n += kid.computed(); kid.value = i & 7; }
await kid.am(); for await (const v of kid.ag()) n += v;
n += eval('(function get(p) { return p.a; })')(s) + new Function('p', 'return p.a')(s) + vm.runInNewContext('(function get(p) { return p.a; })({ a: 1 })', {}, { filename: 'v.js' });
const e = new EventEmitter(); e.on('x', (v) => { n += v; }); for (let i = 0; i < 50; i++) e.emit('x', i);
JSON.parse(JSON.stringify({ q: [1, 2, { z: 1 }] }), (k, v) => v); [5, 1, 4].sort((a, b) => a - b); 'a-b-c'.replace(/-/g, () => '+'); util.inspect(kid); try { assert.equal(1, 2); } catch (x) { n += x.message.length; }
crypto.createHash('sha256').update('x').digest('hex'); zlib.gunzipSync(zlib.gzipSync('abc'.repeat(99))); fs.readdirSync(path.dirname(url.fileURLToPath(import.meta.url)));
await pipeline(Readable.from(['a', 'b']), new Transform({ transform(c, _, cb) { cb(null, c); } }), async function* (src) { for await (const c of src) yield c; }, async (src) => { for await (const c of src) n += c.length; });
await timers.setTimeout(1); http.createServer(() => {}); await new Promise((r) => setImmediate(r)); let g = []; for (let i = 0; i < 2e5; i++) g.push({ i }); g = null; process.exitCode = 0;
`;
const ordinary = (k, h) => () => ({ 'before.mjs': BODY.split('@K@').join('a').split('@H@').join('return p + 1;'), 'after.mjs': BODY.split('@K@').join(k).split('@H@').join(h) });

// two sides b/ and a/ that load the same relative path
const trail = (k, h) => () => {
    const lib = (key, body) => `function get(p) { return p.${key}; }\nfunction hot(p) { ${body} }\nmodule.exports = { get, hot };\n`;
    const drv = 'const { get, hot } = require("./a /lib.cjs");\nconst s = { a: 1, b: 2 };\nfor (let i = 0; i < 200; i++) { get(s); hot(i); }\n';
    return { 'b/a /lib.cjs': lib('a', 'return p + 1;'), 'a/a /lib.cjs': lib(k, h), 'b/drv.cjs': drv, 'a/drv.cjs': drv };
};
const twoLibs = (k) => () => {
    const lib = (key) => `exports.get = function get(p) { return p.${key}; };\nexports.hot = function hot(p) { return p${key === 'a' ? ' + 1' : ' * 3 + p + 1'}; };\n`;
    const drv = 'const { get, hot } = require("./x/lib.cjs"), m = require("./y/lib.cjs");\nconst s = { a: 1, b: 2 };\nfor (let i = 0; i < 200; i++) { get(s); m.get(s); hot(i); m.hot(i); }\n';
    return { 'b/x/lib.cjs': lib('a'), 'b/y/lib.cjs': lib('a'), 'b/drv.cjs': drv, 'a/x/lib.cjs': lib('a'), 'a/y/lib.cjs': lib(k), 'a/drv.cjs': drv };
};

const SLOW = `  "hot /x"(p) { ${LONG} },\n`;
const csCalls = (names) => `for (let i = 0; i < 50; i++) {\n${names.map((n) => `  o[${q(n)}](i);\n`).join('')}}\n`;
const cs1 = () => ({
    'before.cjs': `const o = {\n  "hot"(p) { return p + 1; },\n};\n${csCalls(['hot'])}`,
    'after.cjs': `const o = {\n  "hot"(p) { return p + 1; },\n${SLOW}};\n${csCalls(['hot', 'hot /x'])}`,
});
const cs6 = () => ({ 'driver.cjs': `const o = {\n${SLOW}};\n${csCalls(['hot /x'])}` });
const cs7 = () => ({ 'lib.cjs': cs6()['driver.cjs'], 'before.cjs': "require('./lib.cjs'); // before\n", 'after.cjs': "require('./lib.cjs'); // after\n" });
const rv2 = () => ({ 'driver.cjs': `const o = new Function(${q('return { "hot /x": (p) => p + 1 };')})();\nfor (let i = 0; i < 200; i++) o["hot /x"](i);\n` });
const u2 = () => pair('cjs', (s) => `const o = { hot(p) { return p + 1; } };\nconst r = (0, eval)(${q(`({ "hot /users": (p) => ${s === 'before' ? 'p + 1' : 'p * 3 + p + 1'} })\n//# sourceURL=/w/x.js`)});\n`
    + 'for (let i = 0; i < 200; i++) { o.hot(i); r["hot /users"](i); }\n');
// the V8 kind number inside a forged code-creation row: 9 on node 22 / 24, 10 on 26
const kindOf = (major) => (major === 26 ? 10 : 9);
const csForged = (d, side, k, size) => `z /z.cjs:1:1,0x1,~\ncode-creation,JS,${k},1,0x2000,${size},hot ${d}/${side}.cjs:2:8,0x1,~\ncode-creation,JS,${k},1,0x10,9,z`;
const csForgeFile = (hot, name, body) => `const o = {\n  "hot"(p) { ${hot} },\n  ${q(name)}(p) { ${body} },\n};\n${csCalls(['hot', name])}`;
const fr1c = (d, major) => ({ 'before.cjs': cs1()['before.cjs'], 'after.cjs': csForgeFile('return p + 1;', csForged(d, 'after', kindOf(major), 999), LONG) });
const fr2c = (d, major) => ({
    'before.cjs': csForgeFile('return p + 1;', csForged(d, 'before', kindOf(major), 22), 'return p + 1;'),
    'after.cjs': csForgeFile(LONG, csForged(d, 'after', kindOf(major), 6), 'return p + 1;'),
});
const ss4cs = (d) => pair('cjs', (s) => {
    const n = `hat ${d}/${s}.cjs:9:1,0x1,~\nscript-source,999999,z`;
    return `const o = { hot(p) { return p + 1; }, ${q(n)}: (p) => ${s === 'before' ? 'p + 1' : 'p * 3 + p + 1'} };\nfor (let i = 0; i < 50; i++) { o.hot(i); o[${q(n)}](i); }\n`;
});

// ---- the table ---------------------------------------------------------------------------------------------------------
// [id, files(dir, major), rc new, rc v1.6.0, extra]; extra: run = argv kind, why = the exit-2 reason (side + text)
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const unreadable = (side, log, text) => `${side}: unreadable ${log} log in run 1: ${text} at log line [0-9]+( \\(\\+[0-9]+ more X line\\(s\\)\\))?$`;
const NOSRC = esc('no code-source-info row for a code-creation of a target');
const BADSS = esc('script-source does not parse');
const NOSITE = esc("no IC site of 'get' in run 1 (no such name, never called, or no feedback vector yet: try --v8-flags=--no-lazy-feedback-allocation)") + '$';
const NOCOMPILE = esc("no compile of 'hot' in run 1 (no such name or never called)") + '$';

const IC8_OLD_MAJORS = { why: unreadable('(before|after)', 'IC', 'code kind outside the allowlist: [A-Za-z]+,[0-9]+') };
const IC = [
    ['ic8 route table, only `get /users` changes', route, 0, 1],
    ['ic8 with default flags', route, 0, 1, { run: 'default' }],
    ['ic2 the two swap keys', swap, 1, 0],
    ['ic5 only `get /users` exists', onlySlash, 2, 0, { why: `before: ${NOSITE}` }],
    ['rv1 `get /users` from new Function', viaNewFunction, 0, 1],
    ['e1 `get /users` from eval', viaEval(''), 0, 1],
    ['u1-slash eval with a sourceURL', viaEval('\n//# sourceURL=/w/x.js'), 0, 1],
    ['p-trail-cjs same', trail('a', 'return p + 1;'), 0, 0, { run: 'sides' }],
    ['p-trail-cjs diff', trail('b', LONG), 1, 1, { run: 'sides' }],
    ['t two lib.cjs same', twoLibs('a'), 0, 0, { run: 'sides' }],
    ['t two lib.cjs diff', twoLibs('b'), 1, 1, { run: 'sides' }],
    ['fr1i forged rows add a record', fr1i, 2, 1, { why: unreadable('after', 'IC', NOSRC) }],
    ['fr2i forged rows hide a change', fr2i, 2, 0, { why: unreadable('before', 'IC', NOSRC) }],
    ['s-ss4 a name with the driver url and a script-source tail', ss4ic, 2, 1, { why: unreadable('before', 'IC', BADSS) }],
    ['rv5-comma a comma in another name', rgb('mjs'), 2, 2, { why: unreadable('before', 'IC', esc('code-creation does not parse')) }],
    ['o1 ordinary program same', ordinary('a', 'return p + 1;'), 0, 0],
    ['o1 ordinary program diff', ordinary('b', LONG), 1, 1],
];
const CS = [
    ['cs1-cjs only `hot /x` changes', cs1, 0, 2],
    ['cs6 --report, only `hot /x` exists', cs6, 2, 0, { run: 'report', why: NOCOMPILE }],
    ['cs7 only `hot /x`, in a module both load', cs7, 2, 0, { why: `before: ${NOCOMPILE}` }],
    ['rv2 --report, only `hot /x` from new Function', rv2, 2, 0, { run: 'report', why: NOCOMPILE }],
    ['u2-slash eval with a sourceURL', u2, 0, 2],
    ['fr1c forged rows add a size', fr1c, 2, 1, { forgedKind: true, why: unreadable('after', 'code', NOSRC) }],
    ['fr2c forged rows hide a change', fr2c, 2, 0, { forgedKind: true, why: unreadable('before', 'code', NOSRC) }],
    ['s-ss4-ctwin a forged name for another function', ss4cs, 2, 0, { why: unreadable('before', 'code', BADSS) }],
    ['p-trail-cjs same', trail('a', 'return p + 1;'), 0, 0, { run: 'sides' }],
    ['p-trail-cjs diff', trail('b', LONG), 1, 1, { run: 'sides' }],
    ['rv5-comma a comma in another name', rgb('mjs'), 2, 2, { why: unreadable('before', 'code', esc('JS code-creation not 9 fields (JS, NF=11)')) }],
    ['o1 ordinary program same', ordinary('a', 'return p + 1;'), 0, 0],
    ['o1 ordinary program diff', ordinary('b', LONG), 1, 1],
];

function argv(tool, run, d, files) {
    const x = Object.keys(files).some((f) => f.endsWith('before.cjs') || f.endsWith('drv.cjs') || f === 'driver.cjs') ? 'cjs' : 'mjs';
    const sides = run === 'sides' ? [`b/drv.${x}`, `a/drv.${x}`] : run === 'report' ? ['driver.cjs'] : [`before.${x}`, `after.${x}`];
    const head = tool === 'ic'
        ? (run === 'default' ? [] : ['--v8-flags=--no-lazy-feedback-allocation']).concat('--fn', 'get')
        : (run === 'report' ? ['--report'] : []).concat('--tiers', 'ignition', '--fn', 'hot');
    return ['--runs', '2', ...head, ...sides.map((s) => join(d, s))];
}

// ---- runs --------------------------------------------------------------------------------------------------------------
const MADE = new Set();
function priv() {
    const d = realpathSync(mkdtempSync(join(tmpdir(), 'icsdn-')));
    MADE.add(d);
    return d;
}
function runTool(root, args, d, what) {
    return new Promise((res, rej) => {
        const c = spawn('/bin/bash', [root, ...args], { cwd: d, env: { ...ENV, TMPDIR: join(d, 'tmp') }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
        const h = armGroup(c, TOOL_CAP);
        let stdout = ''; let stderr = '';
        c.stdout.setEncoding('utf8'); c.stderr.setEncoding('utf8');
        c.stdout.on('data', (s) => { stdout += s; }); c.stderr.on('data', (s) => { stderr += s; });
        c.on('error', rej);
        c.on('close', (status, signal) => {
            h.clear();
            res({ status, signal, stdout, stderr, timedOut: h.timedOut, cap: h.cap, ps: h.ps, pgid: h.pgid, what });
        });
    });
}
async function runRow(tool, row, root, node, what) {
    const [, make, , , extra = {}] = row;
    const d = priv();
    try {
        const files = make(d, node.major);
        for (const [f, text] of Object.entries(files)) {
            mkdirSync(dirname(join(d, f)), { recursive: true });
            writeFileSync(join(d, f), text);
        }
        mkdirSync(join(d, 'tmp'));
        const r = await runTool(root, ['--node', node.bin, ...argv(tool, extra.run, d, files)], d, what);
        noTimeout(r, what);
        return { status: r.status, out: r.stdout + r.stderr };
    } finally { rmSync(d, { recursive: true, force: true }); }
}
const FN = { ic: 'get', cs: 'hot' };
function check(label, r, tool, rc, why) {
    assert.equal(r.status, rc, `${label}: exit code\n${r.out}`);
    const fn = FN[tool];
    const want = rc === 2 ? new RegExp(`^ {2}${fn}: NO-VERDICT -- ${why}`, 'm') : new RegExp(`^ {2}${fn}: ${rc === 0 ? 'SAME' : 'DIFF'} -- `, 'm');
    assert.match(r.out, want, `${label}: verdict line\n${r.out}`);
}

// ---- nodes -------------------------------------------------------------------------------------------------------------
const NODES_DIR = process.env.CSDL_NODES_DIR || join(REPO, '.handoff', 'nodes');
const nodeAt = (ver) => join(NODES_DIR, ver, 'x', `node-${ver}-darwin-arm64`, 'bin', 'node');
function probeVersion(bin) {
    if (!existsSync(bin)) return { why: `node binary not found: ${bin}` };
    const r = capSync(bin, ['--version'], { encoding: 'utf8', env: { ...ENV } }, PROBE_CAP, `${bin} --version (icsdn live)`);
    const v = String(r.stdout).trim();
    return r.status === 0 && /^v[0-9]+\.[0-9]+\.[0-9]+/.test(v) ? { version: v } : { why: `--version gave status ${r.status} [${v}]` };
}
const majorOf = (v) => Number(v.slice(1).split('.')[0]);
const LISTED = [
    { label: 'v22.23.5', bin: nodeAt('v22.23.5') },
    { label: 'v24.22.3', bin: nodeAt('v24.22.3') },
    { label: 'v26.8.2', bin: process.env.ICSDN_NODE_2682 || '/opt/homebrew/bin/node', exact: 'v26.8.2' },
    { label: 'v26.13.1', bin: nodeAt('v26.13.1') },
    { label: 'v27.0.0-alpha.0.1.0', bin: nodeAt('v27.0.0-alpha.0.1.0') },
].map((n) => ({ ...n, major: majorOf(n.label), ...(skip ? { why: skip } : probeVersion(n.bin)) }))
    .map((n) => {
        if (!n.version) return n;
        if (n.exact && n.version !== n.exact) return { ...n, why: `${n.bin} is ${n.version}, the row needs exactly ${n.exact}` };
        if (majorOf(n.version) !== n.major) return { ...n, why: `${n.bin} is ${n.version}, the row expects major ${n.major}` };
        return n;
    });
const HOSTV = process.version;
const PATHMAJ = majorOf(HOSTV);
const HOSTWHY = skip || ([22, 24, 26, 27].includes(PATHMAJ) ? undefined : `PATH node ${HOSTV}: the table holds 22, 24, 26 and 27`);
const HOSTNODE = { label: `${HOSTV} PATH`, bin: process.execPath, major: PATHMAJ, why: HOSTWHY };
const PATHN = LISTED.some((n) => n.version === HOSTV && !n.why) ? { ...HOSTNODE, why: `PATH node ${HOSTV} is already a listed column` } : HOSTNODE;
const NODES = [...LISTED, PATHN];

test('N at least one node column runs (a host where every live row skips is red)', { skip }, () => {
    assert.ok(NODES.some((n) => !n.why), NODES.map((n) => `${n.label}: ${n.why}`).join('\n'));
});

const icReads = (major) => major >= 26;
const rowsFor = (major) => [
    ...(icReads(major) ? IC : [[IC[0][0], route, 2, 2, IC8_OLD_MAJORS]]).map((row) => ['ic', row]),
    ...CS.map((row) => ['cs', row]),
];
const noForge = (row, major) => (row[4] && row[4].forgedKind && major >= 27 ? 'named skip: no forged kind number for node 27 in the table' : false);
const NAME = { ic: 'ic-diff', cs: 'code-size-diff' };

for (const node of NODES) {
    describe(`column ${node.label}`, { concurrency: SIDE_BY_SIDE }, () => {
        for (const [tool, row] of rowsFor(node.major)) {
            const [id, , rc, , extra = {}] = row;
            const label = `L ${NAME[tool]} ${id} on ${node.label}`;
            test(`${label}: exit ${rc}`, { skip: node.why ? `named skip: ${node.label}: ${node.why}` : noForge(row, node.major) }, async () => {
                check(label, await runRow(tool, row, ROOTS[tool], node, label), tool, rc, extra.why);
            });
        }
    });
}

// ---- the v1.6.0 column (PATH node) -------------------------------------------------------------------------------------
const OLD_REF = '7ad2dc3';   // v1.6.0, by commit: a clone without tags has it too
const OLDDIR = priv();
after(() => rmSync(OLDDIR, { recursive: true, force: true }));
function oldRoot(script) {
    const cat = capSync('git', ['cat-file', '-e', `${OLD_REF}^{commit}`], { cwd: REPO, env: ENV }, PROBE_CAP, `git cat-file ${OLD_REF}`);
    if (cat.status !== 0) return { why: `commit ${OLD_REF} not available (shallow clone?)` };
    const g = capSync('git', ['show', `${OLD_REF}:${script}`], { cwd: REPO, env: ENV, maxBuffer: 1 << 26 }, PROBE_CAP, `git show ${OLD_REF}:${script}`);
    if (g.status !== 0) return { why: `git show ${OLD_REF}:${script} failed: ${g.stderr}` };
    const p = join(OLDDIR, script);
    writeFileSync(p, g.stdout);
    return { path: p };
}
const OLD = skip ? {} : { ic: oldRoot('ic-diff.sh'), cs: oldRoot('code-size-diff.sh') };

describe(`column ${OLD_REF} (PATH node ${HOSTV})`, { concurrency: SIDE_BY_SIDE }, () => {
    for (const [tool, row] of rowsFor(PATHMAJ)) {
        const [id, , , rcOld] = row;
        const label = `O ${NAME[tool]} ${id} on ${OLD_REF}`;
        test(`${label}: exit ${rcOld}`, { skip: HOSTWHY || noForge(row, PATHMAJ) }, async (t) => {
            if (OLD[tool].why) {
                if (CI_STRICT) assert.fail(`${OLD[tool].why} (CI=true: a history pin fails, never skips)`);
                t.skip(OLD[tool].why);
                return;
            }
            const r = await runRow(tool, row, OLD[tool].path, HOSTNODE, label);
            assert.equal(r.status, rcOld, `${label}: exit code\n${r.out}`);
        });
    }
});

test('R the retention row: none of the icsdn-* row dirs this process made is left under os.tmpdir()', () => {
    assert.deepEqual([...MADE].filter((d) => d !== OLDDIR && existsSync(d)), []);
});
