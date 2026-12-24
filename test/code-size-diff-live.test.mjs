// test/code-size-diff-live.test.mjs -- ../code-size-diff.sh on REAL node spawns (csd-130h G4-B3; PLAN G4 TASK 4, A1, A2, A4, A5).
// Lanes (PLAN A6 / A10 final; TF-NEVER and G4 A3 are dropped, no such lane): TF (default tiers, natFn, marker *), MG
// (--tiers maglev, natFn, marker +), SP (--tiers sparkplug, medFn, marker ^). Each lane runs an A/A pair (ctrl vs ctrl,
// must-SAME, exit 0) and a ctrl-vs-diff pair (must-DIFF, exit 1). The drivers are test/fixtures/code-size-diff/live/*.mjs
// (G4-B1's), staged as a/drv.mjs and b/drv.mjs in a private `csdl-` dir; every run is `--runs 3 --out O` through the BUILT
// root with `--node <abs node>`.
// NODES (PLAN A9): v22.23.5 and v24.22.3 from <repo>/.handoff/nodes (override the dir with CSDL_NODES_DIR: a private
// test copy has no .handoff/), the first existing of <ver>/x/node-<ver>-<platform>-<arch>/bin/node and then
// <ver>/bin/node (the Linux VM layout); the PATH node = the node running the file (labelled by its probed major, e.g.
// `v26 PATH`; CI: the leg's node). A missing binary skips that lane x node with the reason. Each node's version is
// probed with its own --version.
// Tier rule: repro.txt was measured on darwin-arm64, so a dir node on another platform-arch is codes only; the PATH
// node keeps its repro row on every host.
// TIER (Q-CSD130-LIVETIER (a), A11 (1)): the only data is test/fixtures/code-size-diff/live/repro.txt. A lane x version
// is EXACT iff its repro row (the lane row for the A/A pair, the lane-DIFF row for the DIFF pair) has same=20 AND
// marker=20 (computed here; there is no class column, same=20 alone is NOT exact). EXACT rows assert the exit code,
// exactly one `VERDICT <x>` line, the lane marker for the target in all 6 raw logs (parsed in JS, the ' stripped first),
// and 0 PREMISE lines in the 6 raw run.<k>.out. A row with marker=0 (MG on v22: Maglev is not enabled) asserts the
// expected-NO-VERDICT form: exit 2, a NO-VERDICT reason naming maglev, 0 `driver exited` reasons. A version with no
// repro row, or a row that is not exact: codes only -- SAME {0}, DIFF {1}, or {2} only when every per-target reason is on
// the allowlist (the judge_pair not-reached / warm-up texts); never a die, usage, `driver exited` or null-control reason.
// C1 (spawn-free, A5): every checker the lane rows use is fed synthetic results; each fail-open form throws by a NAMED
// check and its good form passes. Spawns: capSync only, TOOL_CAP 300000 per root run, NODE_CAP 60000 per --version probe.
// cwd and TMPDIR are private csdl- dirs, removed in `finally`; the last row asserts 0 `csdl-*` dirs are left.
// The quiet lock is never read here (the runner holds it: `quiet-lock.mjs run ...`).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, readFileSync, readdirSync, mkdirSync, copyFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', 'code-size-diff.sh');
const LIVE = join(HERE, 'fixtures', 'code-size-diff', 'live');
const TOOL_CAP = 300000;
const NODE_CAP = 60000;
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;

const ENV = { ...process.env };
for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'GIT_EDITOR', 'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;   // not a delete: node's child_process re-inserts a missing NODE_V8_COVERAGE key

const MADE = new Set();
function priv(tag) { const d = mkdtempSync(join(tmpdir(), `csdl-${tag}-`)); MADE.add(d); return d; }
function rm(d) { rmSync(d, { recursive: true, force: true }); }

// ---- repro.txt (the only tier data) -------------------------------------------------------------------------------
// `lane=TF node=v26.8.2 runs=20 same=20 marker=20 void=0` -> { 'TF|v26.8.2': { runs, same, marker } }
function parseRepro(text) {
    const rows = {};
    for (const line of text.split('\n')) {
        if (line === '' || line.startsWith('#')) continue;
        const kv = {};
        for (const w of line.split(' ')) { const i = w.indexOf('='); if (i > 0) kv[w.slice(0, i)] = w.slice(i + 1); }
        if (kv.lane === undefined || kv.node === undefined) continue;
        rows[`${kv.lane}|${kv.node}`] = { runs: Number(kv.runs), same: Number(kv.same), marker: Number(kv.marker) };
    }
    return rows;
}
// EXACT iff same=20 AND marker=20 (a row that is missing, or has same=20 alone, is not exact)
function isExact(row) { return !!row && row.runs === 20 && row.same === 20 && row.marker === 20; }
const REPRO = parseRepro(readFileSync(join(LIVE, 'repro.txt'), 'utf8'));
function reproRow(lane, diff, version) { return REPRO[`${lane}${diff ? '-DIFF' : ''}|${version}`]; }

// ---- checkers (pure: they take a result { status, out, logs, outs }) ---------------------------------------------------
// logs / outs: the 6 raw files O/raw/{before,after}/run.<k>.{log,out}, k = 1..3 (null when --out did not write one)
const WARM_LISTED = /^  \S+: NO-VERDICT -- (turbo|maglev|sparkplug|ignition) \(listed in --tiers\) not reached on either side in run 1 \(warm up more, or drop it from --tiers\)$/;   // src/code-size-diff.sh:502
const WARM_NOCOMP = /^  \S+: NO-VERDICT -- no compile of '[^']+' in selected tiers \([a-z,]+\) on either side in run 1 \(saw ignition bytecode x[0-9]+ before, x[0-9]+ after: warm up more, or include --tiers ignition\)$/;   // src/code-size-diff.sh:508
const ALLOW = [WARM_LISTED, WARM_NOCOMP];
function nvLines(out) { return out.split('\n').filter((l) => l.includes(': NO-VERDICT -- ')); }

function chkVerdict(r, want) {
    const v = r.out.split('\n').filter((l) => l.startsWith('VERDICT '));
    assert.deepEqual(v, [`VERDICT ${want}`], `expected exactly one VERDICT ${want} line\n${r.out}`);
}
function chkRefusal(r) {   // lib/common.sh die(): `code-size-diff: <text>`; usage(): the header line `code-size-diff.sh -- ...`
    assert.ok(!r.out.includes('code-size-diff: '), `a code-size-diff: die is not a verdict\n${r.out}`);
    assert.ok(!r.out.includes('code-size-diff.sh -- '), `usage text is not a verdict\n${r.out}`);
}
function chkReasons(r) {   // src/code-size-diff.sh:429 (driver exited), :475 (null control)
    assert.ok(!r.out.includes('driver exited'), `a driver exited reason is not a verdict\n${r.out}`);
    assert.ok(!r.out.includes('null control'), `a null-control reason is not a verdict\n${r.out}`);
}
function chkMarker(r, fn, marker) {
    assert.equal(r.logs.length, 6, `6 raw logs expected (got ${r.logs.length})`);
    r.logs.forEach((log, i) => {
        assert.ok(log !== null, `raw log ${i + 1} of 6 was not written`);
        let n = 0;
        for (const line of log.split('\n')) {
            if (!line.startsWith('code-creation,JS,')) continue;
            const f = line.split(',');
            if (f.length < 9 || f[6].split(' ')[0] !== fn) continue;
            if (f[f.length - 1].split('\'').join('') === marker) n++;
        }
        assert.ok(n >= 1, `lane marker ${marker} for ${fn} missing in raw log ${i + 1} of 6`);
    });
}
function chkPremise(r) {
    assert.equal(r.outs.length, 6, `6 raw run outputs expected (got ${r.outs.length})`);
    r.outs.forEach((o, i) => {
        assert.ok(o !== null, `raw run output ${i + 1} of 6 was not written`);
        assert.ok(!o.split('\n').some((l) => l.startsWith('PREMISE:')), `PREMISE line in raw run output ${i + 1} of 6 (a case bug, never a verdict)\n${o}`);
    });
}
function chkExact(r, status, verdict, fn, marker, label) {
    assert.equal(r.status, status, `${label}: exit (exact tier) ${r.status}, want ${status}\n${r.out}`);
    chkVerdict(r, verdict);
    chkRefusal(r);
    chkReasons(r);
    chkMarker(r, fn, marker);
    chkPremise(r);
}
function exactSame(r, fn, marker, label) {
    chkExact(r, 0, 'SAME', fn, marker, label);
    assert.ok(r.out.split('\n').some((l) => l.startsWith(`  ${fn}: SAME -- identical code-size multiset in [`)), `${label}: no ${fn} SAME line\n${r.out}`);   // src:512
}
function exactDiff(r, fn, marker, label) {
    chkExact(r, 1, 'DIFF', fn, marker, label);
    assert.ok(r.out.split('\n').some((l) => l.startsWith(`  ${fn}: DIFF -- code-size multiset differs in [`)), `${label}: no ${fn} DIFF line\n${r.out}`);   // src:513
}
// expected NO-VERDICT form (repro marker=0: MG on v22, Maglev off): exit 2, reason naming maglev, 0 `driver exited`
function exactNoMaglev(r, fn, label) {
    assert.equal(r.status, 2, `${label}: expected-NO-VERDICT form exits 2, got ${r.status}\n${r.out}`);
    chkVerdict(r, 'NO-VERDICT');
    chkRefusal(r);
    assert.ok(!r.out.includes('driver exited'), `${label}: 0 driver exited reasons expected\n${r.out}`);
    const nv = nvLines(r.out);
    assert.ok(nv.length >= 1 && nv.every((l) => l.includes('maglev')), `${label}: every NO-VERDICT reason must name maglev\n${r.out}`);
    assert.ok(nv.every((l) => WARM_LISTED.test(l)), `${label}: reason is the maglev (listed in --tiers) not-reached text\n${r.out}`);
}
function codesAllow(r, label) {
    chkRefusal(r);
    chkReasons(r);
    const nv = nvLines(r.out);
    assert.ok(nv.length >= 1, `${label}: exit 2 needs >= 1 <fn>: NO-VERDICT line\n${r.out}`);
    const bad = nv.filter((l) => !ALLOW.some((re) => re.test(l)));
    assert.deepEqual(bad, [], `${label}: exit 2 allows only the not-reached / warm-up reasons\n${r.out}`);
    chkVerdict(r, 'NO-VERDICT');
}
function codesSame(r, label) {
    if (r.status === 0) { chkVerdict(r, 'SAME'); chkRefusal(r); chkReasons(r); return; }
    assert.equal(r.status, 2, `${label}: codes-only SAME row accepts {0} or {2 allowlisted} on this node, got ${r.status}\n${r.out}`);
    codesAllow(r, label);
}
function codesDiff(r, label) {
    if (r.status === 1) { chkVerdict(r, 'DIFF'); chkRefusal(r); chkReasons(r); return; }
    assert.equal(r.status, 2, `${label}: codes-only DIFF row accepts {1} or {2 allowlisted} on this node, got ${r.status}\n${r.out}`);
    codesAllow(r, label);
}

// ---- lanes and nodes ---------------------------------------------------------------------------------------------------
const LANES = [
    { id: 'TF', fn: 'natFn', marker: '*', ctrl: 'tf-ctrl', diff: 'tf-diff', argv: ['--fn', 'natFn', '--v8-flags', '--allow-natives-syntax'] },
    { id: 'MG', fn: 'natFn', marker: '+', ctrl: 'mg-ctrl', diff: 'mg-diff', argv: ['--fn', 'natFn', '--tiers', 'maglev', '--v8-flags', '--allow-natives-syntax'] },
    { id: 'SP', fn: 'medFn', marker: '^', ctrl: 'sp-ctrl', diff: 'sp-diff', argv: ['--fn', 'medFn', '--tiers', 'sparkplug', '--v8-flags', '--allow-natives-syntax --no-baseline-batch-compilation'] },
];
// the two driver files of a pair: A/A is ctrl + ctrl, the DIFF pair ctrl + diff
function pairFiles(lane, diff) { return [lane.ctrl, diff ? lane.diff : lane.ctrl]; }

const NODES_DIR = process.env.CSDL_NODES_DIR || join(HERE, '..', '.handoff', 'nodes');
// FILLER 196: a stray override is visible in the spec output
test('ENV overrides of this file (diagnostic only): CSDL_NODES_DIR when set', (t) => {
    if (process.env.CSDL_NODES_DIR !== undefined) t.diagnostic(`CSDL_NODES_DIR=${process.env.CSDL_NODES_DIR}`);
});
// the two layouts of a dir node, in the order they are tried
function nodePaths(dir, ver, platform, arch) {
    return [join(dir, ver, 'x', `node-${ver}-${platform}-${arch}`, 'bin', 'node'), join(dir, ver, 'bin', 'node')];
}
function pickNode(dir, ver, platform, arch) {
    const c = nodePaths(dir, ver, platform, arch);
    const bin = c.find((p) => existsSync(p));
    return bin ? { bin } : { why: `node binary not found: ${c[0]} nor ${c[1]}` };
}
const HOST = `${process.platform}-${process.arch}`;
// repro.txt was measured on darwin-arm64: a dir node elsewhere gets no row (codes only); the PATH node keeps its row
function tierRow(node, lane, diff, host) {
    if (!node.version || (node.dirNode && host !== 'darwin-arm64')) return undefined;
    return reproRow(lane, diff, node.version);
}
const dirNode = (label, ver) => ({ label, dirNode: true, ...pickNode(NODES_DIR, ver, process.platform, process.arch) });
function probeVersion(bin) {
    if (!existsSync(bin)) return { why: `node binary not found: ${bin}` };
    const r = capSync(bin, ['--version'], { encoding: 'utf8', env: { ...ENV } }, NODE_CAP, `${bin} --version (live)`);
    const v = String(r.stdout).trim();
    return r.status === 0 && /^v[0-9]+\.[0-9]+\.[0-9]+/.test(v) ? { version: v } : { why: `--version gave status ${r.status} [${v}]` };
}
const NODES = [
    dirNode('v22 dir', 'v22.23.5'),
    dirNode('v24 dir', 'v24.22.3'),
    { label: 'PATH', bin: process.execPath },   // labelled by its probed major below (CI: 22 / 24 / 26)
].map((n) => ({ ...n, ...(skip ? { why: skip } : n.why ? {} : probeVersion(n.bin)) }))
    .map((n) => (n.label === 'PATH' && n.version ? { ...n, label: `${n.version.split('.')[0]} PATH` } : n));

// One root run: private cwd + TMPDIR, drivers staged as a/drv.mjs and b/drv.mjs, `--runs 3 --out O`.
function laneRun(lane, diff, node) {
    const d = priv('lane');
    try {
        const [fa, fb] = pairFiles(lane, diff);
        mkdirSync(join(d, 'a')); mkdirSync(join(d, 'b')); mkdirSync(join(d, 'tmp'));
        copyFileSync(join(LIVE, `${fa}.mjs`), join(d, 'a', 'drv.mjs'));
        copyFileSync(join(LIVE, `${fb}.mjs`), join(d, 'b', 'drv.mjs'));
        const O = join(d, 'O');
        const r = capSync('/bin/bash',
            [ROOT, '--node', node.bin, '--runs', '3', '--out', O, ...lane.argv, 'a/drv.mjs', 'b/drv.mjs'],
            { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: join(d, 'tmp') }, maxBuffer: 64 * 1024 * 1024 }, TOOL_CAP, `code-size-diff.sh ${lane.id} ${diff ? 'DIFF' : 'A/A'} (live)`);
        const rd = (side, k, ext) => { try { return readFileSync(join(O, 'raw', side, `run.${k}.${ext}`), 'latin1'); } catch { return null; } };
        const logs = []; const outs = [];
        for (const side of ['before', 'after']) for (const k of [1, 2, 3]) { logs.push(rd(side, k, 'log')); outs.push(rd(side, k, 'out')); }
        return { status: r.status, out: r.stdout + r.stderr, logs, outs };
    } finally { rm(d); }
}

for (const lane of LANES) {
    for (const node of NODES) {
        for (const diff of [false, true]) {
            const pair = diff ? 'ctrl vs diff (must-DIFF)' : 'A/A ctrl vs ctrl (must-SAME)';
            const row = tierRow(node, lane.id, diff, HOST);
            const noMaglev = !!row && row.marker === 0;
            const tier = !node.version ? 'n/a' : noMaglev ? `expected NO-VERDICT on ${node.version}` : isExact(row) ? `exact on ${node.version}` : `codes only on ${node.version}`;
            test(`${lane.id} ${pair} on ${node.label} ${node.version || '-'} (${tier})`, { skip }, (t) => {
                if (!node.version) { t.skip(node.why); return; }
                const r = laneRun(lane, diff, node);
                const label = `${lane.id} ${pair} on ${node.version}`;
                if (noMaglev) exactNoMaglev(r, lane.fn, label);
                else if (isExact(row)) (diff ? exactDiff : exactSame)(r, lane.fn, lane.marker, label);
                else {
                    t.diagnostic(`codes-only (off the EXACT table): exit ${r.status}`);   // FILLER 196
                    (diff ? codesDiff : codesSame)(r, label);
                }
            });
        }
    }
}

// ---- M3 (Q-CSD130P-WASM (a), document-only): a Wasm driver and a .ts driver on REAL node spawns read NO-VERDICT -----------
// A process that RUNS WebAssembly writes location-less JS records (`wasm-function[N]`, empty or `*` marker) from its
// Wasm code generally, not only Liftoff code (--no-liftoff runs still write the kind-5 `*` records); a .ts driver
// does too (type stripping runs amaro, which is Wasm). The tool keeps its fail-closed read (no skip; the -h Limits
// bullet documents it): the targets here read NO-VERDICT `unreadable code log ... unknown code tier marker`. Per node
// present (v22 / v24 dirs, the PATH node): W (Wasm loop, --report --tiers ignition --fn hot) -> exit 2, one NO-VERDICT
// line; TS-AA (t-ctrl.ts vs itself, --tiers ignition --fn hot) -> exit 2, a before: then an after: NO-VERDICT line,
// same tail. --tiers ignition: a build that skips the records reads exit 0 deterministically (the bytecode size of
// `hot`), so these rows are reliably red there. The marker text is unpinned (the v22 / v24 record shapes were never
// captured). Drivers: the .handoff/csd-130p/evidence/task0/drivers/ sources, as strings. The src line refs of the
// checkers above (:67-68 / :80 / :115 / :119) are those of src 417003b5 (root fc749431).
const M3_W = [
    '// W: a hand-assembled Wasm module (export add: i32 x i32 -> i32) called in a loop from hot',
    'const bytes = new Uint8Array([',
    '  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,',
    '  0x01, 0x07, 0x01, 0x60, 0x02, 0x7f, 0x7f, 0x01, 0x7f,',
    '  0x03, 0x02, 0x01, 0x00,',
    '  0x07, 0x07, 0x01, 0x03, 0x61, 0x64, 0x64, 0x00, 0x00,',
    '  0x0a, 0x09, 0x01, 0x07, 0x00, 0x20, 0x00, 0x20, 0x01, 0x6a, 0x0b,',
    ']);',
    'const inst = new WebAssembly.Instance(new WebAssembly.Module(bytes), {});',
    'const add = inst.exports.add;',
    'function hot(a, b) { return add(a, b) | 0; }',
    'let acc = 0;',
    'for (let i = 0; i < 200000; i++) acc = hot(acc, i & 7);',
    'if (acc === 0.5) console.log(acc);',
    '',
].join('\n');
const M3_TS = (body) => [
    '// TS: a minimal TypeScript driver (annotations make type stripping run)',
    'interface Pt { x: number; y: number }',
    `function hot(p: Pt, k: number): number { return ${body}; }`,
    'let acc: number = 0;',
    'const pt: Pt = { x: 3, y: 4 };',
    'for (let i: number = 0; i < 200000; i++) acc = (acc + hot(pt, i & 15)) | 0;',
    'if (acc === 0.5) console.log(acc);',
    '',
].join('\n');
const M3_TS_CTRL = M3_TS('(p.x * k + p.y) | 0');

// files: [[name, text], ...] staged in a private dir; args: root args after --node/--runs 3
function m3Run(node, files, args) {
    const d = priv('m3');
    try {
        mkdirSync(join(d, 'tmp'));
        for (const [n, t] of files) writeFileSync(join(d, n), t);
        const r = capSync('/bin/bash', [ROOT, '--node', node.bin, '--runs', '3', ...args],
            { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: join(d, 'tmp') }, maxBuffer: 64 * 1024 * 1024 }, TOOL_CAP, `code-size-diff.sh M3 ${args[args.length - 1]} (live)`);
        return { status: r.status, out: r.stdout + r.stderr };
    } finally { rm(d); }
}
const M3_W_ARGS = ['--report', '--tiers', 'ignition', '--fn', 'hot', 'w.mjs'];
const M3_TS_ARGS = ['--tiers', 'ignition', '--fn', 'hot'];
// sides: [''] (report) or ['before: ', 'after: '] (diff): the NO-VERDICT lines, exactly these, in this order
function m3Check(r, sides, label) {
    assert.equal(r.status, 2, `${label}: exit ${r.status}, want 2\n${r.out}`);
    chkVerdict(r, 'NO-VERDICT');
    chkRefusal(r);
    chkReasons(r);
    const nv = nvLines(r.out);
    assert.equal(nv.length, sides.length, `${label}: ${nv.length} NO-VERDICT lines, want ${sides.length}\n${r.out}`);
    sides.forEach((side, i) => assert.match(nv[i], new RegExp(`^  hot: NO-VERDICT -- ${side}unreadable code log in run 1: unknown code tier marker .* at log line [0-9]+`), `${label}: NO-VERDICT line ${i + 1}\n${r.out}`));
}
for (const node of NODES) {
    const tag = `on ${node.label} ${node.version || '-'}`;
    test(`M3 W: a Wasm-loop .mjs, --report --tiers ignition --fn hot -> exit 2, NO-VERDICT unreadable code log ${tag}`, { skip }, (t) => {
        if (!node.version) { t.skip(node.why); return; }
        const r = m3Run(node, [['w.mjs', M3_W]], M3_W_ARGS);
        m3Check(r, [''], `M3 W ${tag}`);
    });
    test(`M3 TS-AA: t-ctrl.ts vs itself, --tiers ignition --fn hot -> exit 2, NO-VERDICT unreadable code log before and after ${tag}`, { skip }, (t) => {
        if (!node.version) { t.skip(node.why); return; }
        const r = m3Run(node, [['t-ctrl.ts', M3_TS_CTRL]], [...M3_TS_ARGS, 't-ctrl.ts', 't-ctrl.ts']);
        m3Check(r, ['before: ', 'after: '], `M3 TS-AA ${tag}`);
    });
}

// ---- dir-node paths (spawn-free) ------------------------------------------------------------------------------
test('node paths: the platform layout first, then <ver>/bin/node; a dir node is exact only on darwin-arm64', () => {
    const [a, b] = ['v22.23.5', 'v24.22.3'];
    assert.equal(nodePaths('/n', a, 'darwin', 'arm64')[0], '/n/v22.23.5/x/node-v22.23.5-darwin-arm64/bin/node');
    assert.equal(nodePaths('/n', b, 'darwin', 'arm64')[0], '/n/v24.22.3/x/node-v24.22.3-darwin-arm64/bin/node');
    assert.deepEqual(nodePaths('/n', a, 'linux', 'x64'),
        ['/n/v22.23.5/x/node-v22.23.5-linux-x64/bin/node', '/n/v22.23.5/bin/node']);
    const d = priv('paths');
    try {
        const first = join(d, a, 'x', `node-${a}-linux-x64`, 'bin', 'node');
        const second = join(d, a, 'bin', 'node');
        const touch = (p) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, ''); };
        const none = pickNode(d, a, 'linux', 'x64');
        assert.equal(none.bin, undefined);
        assert.ok(none.why.includes(first) && none.why.includes(second), `the reason names both paths: ${none.why}`);
        touch(second);
        assert.deepEqual(pickNode(d, a, 'linux', 'x64'), { bin: second }, 'only the second layout');
        touch(first);
        assert.deepEqual(pickNode(d, a, 'linux', 'x64'), { bin: first }, 'both layouts: the first wins');
    } finally { rm(d); }
    const dir = { version: a, dirNode: true };
    assert.equal(tierRow(dir, 'TF', false, 'linux-x64'), undefined, 'a dir node off darwin-arm64 has no row');
    assert.equal(isExact(tierRow(dir, 'TF', false, 'darwin-arm64')), true, 'a dir node on darwin-arm64 keeps its row');
    const path = { version: 'v26.8.2' };
    assert.equal(isExact(tierRow(path, 'TF', false, 'linux-x64')), true, 'the PATH node keeps its row');
});

// ---- C1 controls (spawn-free): the checkers the lane rows use, on synthetic results -----------------------------------
function mkLog(fn, marker, n = 6) {
    return Array.from({ length: n }, () => `v8-version,14,6,202,34,-node.28,0\ncode-creation,JS,10,98100,0x3bcd762b5000,12,${fn} file:///w/a/drv.mjs:3:1,0x29a78805a8b0,~\ncode-creation,JS,13,98110,0x114c09000,220,${fn} file:///w/a/drv.mjs:3:1,0x29a78805a8b0,${marker}\n`);
}
function mkOuts(n = 6) { return Array.from({ length: n }, () => 'done\n'); }
function R(status, out, fn = 'natFn', marker = '*\'', extra = {}) { return { status, out, logs: mkLog(fn, marker), outs: mkOuts(), ...extra }; }
const SAME_OUT = '  natFn: SAME -- identical code-size multiset in [turbo]\n\nVERDICT SAME\n';
const DIFF_OUT = '  natFn: DIFF -- code-size multiset differs in [turbo]\n    before=1 after=0  natFn  turbo  220B\n\nVERDICT DIFF\n';
const DIE = 'code-size-diff: --tiers must not be empty\nVERDICT NO-VERDICT\n';
const USAGE = 'code-size-diff.sh -- the compiled native CODE SIZE of NAMED functions per V8 tier, from V8 --log-code records,\n\nVERDICT NO-VERDICT\n';
const DREXIT = '  natFn: NO-VERDICT -- before: driver exited 1 in run 1\n\nVERDICT NO-VERDICT\n';
const NULLC = '  natFn: NO-VERDICT -- after: null control: run 2 differs from run 1 (turbo: run 1 220B | run 2 228B)\n\nVERDICT NO-VERDICT\n';
const NOTREACH = '  natFn: NO-VERDICT -- maglev (listed in --tiers) not reached on either side in run 1 (warm up more, or drop it from --tiers)\n\nVERDICT NO-VERDICT\n';
const NOCOMP = "  natFn: NO-VERDICT -- no compile of 'natFn' in selected tiers (turbo,maglev) on either side in run 1 (saw ignition bytecode x1 before, x1 after: warm up more, or include --tiers ignition)\n\nVERDICT NO-VERDICT\n";
const eSame = (r) => exactSame(r, 'natFn', '*', 'C1 exact SAME');
const eDiff = (r) => exactDiff(r, 'natFn', '*', 'C1 exact DIFF');
const cSame = (r) => codesSame(r, 'C1 codes SAME');
const cDiff = (r) => codesDiff(r, 'C1 codes DIFF');

test('C1a good forms pass: exact SAME / DIFF, expected-NO-VERDICT, codes-only SAME / DIFF (spawn-free)', () => {
    eSame(R(0, SAME_OUT));
    eDiff(R(1, DIFF_OUT));
    exactNoMaglev(R(2, NOTREACH), 'natFn', 'C1 no-maglev');
    cSame(R(0, SAME_OUT));
    cSame(R(2, NOTREACH));
    cSame(R(2, NOCOMP));
    cDiff(R(1, DIFF_OUT));
    cDiff(R(2, NOTREACH));
    chkMarker(R(0, SAME_OUT, 'medFn', '^'), 'medFn', '^');
    chkMarker(R(0, SAME_OUT, 'natFn', '+\''), 'natFn', '+');   // the ' is stripped before the compare
});

test('C1b must-fail controls: each fail-open form throws by a NAMED check (spawn-free)', () => {
    assert.throws(() => eDiff(R(0, DIFF_OUT)), /exit \(exact tier\) 0, want 1/, 'exit 0 on a must-DIFF row');
    assert.throws(() => eDiff(R(0, SAME_OUT)), /exit \(exact tier\) 0, want 1/, 'exit 0 + VERDICT SAME on a must-DIFF row');
    assert.throws(() => eSame(R(1, SAME_OUT)), /exit \(exact tier\) 1, want 0/, 'exit 1 on a must-SAME row');
    assert.throws(() => eSame(R(2, DREXIT)), /exit \(exact tier\) 2, want 0/, 'exit 2 driver exited on a must-SAME row (exit)');
    assert.throws(() => chkReasons(R(2, DREXIT)), /a driver exited reason is not a verdict/, 'driver exited reason');
    assert.throws(() => chkReasons(R(2, NULLC)), /a null-control reason is not a verdict/, 'null-control reason');
    assert.throws(() => chkRefusal(R(2, DIE)), /a code-size-diff: die is not a verdict/, 'die text');
    assert.throws(() => chkRefusal(R(2, USAGE)), /usage text is not a verdict/, 'usage text');
    assert.throws(() => eSame(R(0, SAME_OUT + DREXIT.split('\nVERDICT NO-VERDICT\n').join(''))), /a driver exited reason is not a verdict/, 'driver exited line beside a good exit 0');
    assert.throws(() => eSame(R(0, SAME_OUT + NULLC.split('\nVERDICT NO-VERDICT\n').join(''))), /a null-control reason is not a verdict/, 'null-control line beside a good exit 0');
    assert.throws(() => eSame(R(0, SAME_OUT + DIE.split('VERDICT NO-VERDICT\n').join(''))), /a code-size-diff: die is not a verdict/, 'die beside a good exit 0');
    assert.throws(() => eSame(R(0, SAME_OUT + USAGE.split('\nVERDICT NO-VERDICT\n').join(''))), /usage text is not a verdict/, 'usage beside a good exit 0');
    assert.throws(() => cSame(R(2, DREXIT)), /a driver exited reason is not a verdict/, 'codes tier: driver exited');
    assert.throws(() => cSame(R(2, NULLC)), /a null-control reason is not a verdict/, 'codes tier: null control');
    assert.throws(() => cSame(R(2, DIE)), /a code-size-diff: die is not a verdict/, 'codes tier: die');
    assert.throws(() => cSame(R(2, USAGE)), /usage text is not a verdict/, 'codes tier: usage');
    assert.throws(() => cDiff(R(2, DREXIT)), /a driver exited reason is not a verdict/, 'codes tier DIFF: driver exited');
    // a run log missing the marker (one of 6, then every one of 6)
    const noMark = R(0, SAME_OUT); noMark.logs[3] = mkLog('natFn', '~', 1)[0];
    assert.throws(() => eSame(noMark), /lane marker \* for natFn missing in raw log 4 of 6/, 'a run log missing the marker');
    assert.throws(() => eSame(R(0, SAME_OUT, 'otherFn', '*\'')), /lane marker \* for natFn missing in raw log 1 of 6/, 'markers of another function do not count');
    assert.throws(() => eSame(R(0, SAME_OUT, 'natFn', '+\'')), /lane marker \* for natFn missing/, 'the wrong lane marker');
    assert.throws(() => eSame(R(0, SAME_OUT, 'natFn', '*\'', { logs: mkLog('natFn', '*\'', 5) })), /6 raw logs expected \(got 5\)/, '5 of 6 raw logs');
    const nullLog = R(0, SAME_OUT); nullLog.logs[0] = null;
    assert.throws(() => eSame(nullLog), /raw log 1 of 6 was not written/, 'an unwritten raw log');
    // a PREMISE line
    const prem = R(0, SAME_OUT); prem.outs[2] = 'PREMISE: natFn is not at TurboFan after %OptimizeFunctionOnNextCall\ndone\n';
    assert.throws(() => eSame(prem), /PREMISE line in raw run output 3 of 6/, 'a PREMISE line');
    assert.throws(() => eSame(R(0, SAME_OUT, 'natFn', '*\'', { outs: mkOuts(4) })), /6 raw run outputs expected \(got 4\)/, '4 of 6 raw run outputs');
    // two VERDICT lines / none / the wrong word
    assert.throws(() => eSame(R(0, SAME_OUT + 'VERDICT SAME\n')), /expected exactly one VERDICT SAME line/, 'two VERDICT lines');
    assert.throws(() => eSame(R(0, '  natFn: SAME -- identical code-size multiset in [turbo]\n')), /expected exactly one VERDICT SAME line/, 'no VERDICT line');
    assert.throws(() => eDiff(R(1, DIFF_OUT.split('VERDICT DIFF').join('VERDICT SAME'))), /expected exactly one VERDICT DIFF line/, 'wrong VERDICT word on exit 1');
    // an off-table {2} whose reason is off the allowlist
    const OFF = '  natFn: NO-VERDICT -- moved: before lib/a.mjs, after lib/b.mjs\n\nVERDICT NO-VERDICT\n';
    assert.throws(() => cSame(R(2, OFF)), /exit 2 allows only the not-reached \/ warm-up reasons/, 'off-table {2} with an off-list reason (SAME row)');
    assert.throws(() => cDiff(R(2, OFF)), /exit 2 allows only the not-reached \/ warm-up reasons/, 'off-table {2} with an off-list reason (DIFF row)');
    assert.throws(() => cSame(R(2, NOTREACH + OFF.split('\nVERDICT NO-VERDICT\n').join(''))), /exit 2 allows only the not-reached \/ warm-up reasons/, 'an off-list reason beside an allowlisted one');
    assert.throws(() => cSame(R(2, '\nVERDICT NO-VERDICT\n')), /exit 2 needs >= 1 <fn>: NO-VERDICT line/, 'exit 2 with no per-target line');
    assert.throws(() => cSame(R(1, DIFF_OUT)), /codes-only SAME row accepts \{0\} or \{2 allowlisted\}/, 'codes tier: exit 1 on a must-SAME row');
    assert.throws(() => cDiff(R(0, SAME_OUT)), /codes-only DIFF row accepts \{1\} or \{2 allowlisted\}/, 'codes tier: exit 0 on a must-DIFF row');
    assert.throws(() => cDiff(R(null, '')), /codes-only DIFF row accepts/, 'codes tier: a null exit');
    // the expected-NO-VERDICT form (MG on v22)
    assert.throws(() => exactNoMaglev(R(0, SAME_OUT), 'natFn', 'C1 no-maglev'), /expected-NO-VERDICT form exits 2/, 'no-maglev form: exit 0');
    assert.throws(() => exactNoMaglev(R(2, DREXIT), 'natFn', 'C1 no-maglev'), /0 driver exited reasons expected/, 'no-maglev form: driver exited');
    assert.throws(() => exactNoMaglev(R(2, NOCOMP), 'natFn', 'C1 no-maglev'), /reason is the maglev \(listed in --tiers\) not-reached text/, 'no-maglev form: a reason that is not the maglev listed text');
    assert.throws(() => exactNoMaglev(R(2, NOTREACH.split('maglev').join('turbo')), 'natFn', 'C1 no-maglev'), /every NO-VERDICT reason must name maglev/, 'no-maglev form: a reason not naming maglev');
    assert.throws(() => exactNoMaglev(R(2, DIE), 'natFn', 'C1 no-maglev'), /a code-size-diff: die is not a verdict/, 'no-maglev form: a die');
    assert.throws(() => exactNoMaglev(R(2, '\nVERDICT NO-VERDICT\n'), 'natFn', 'C1 no-maglev'), /every NO-VERDICT reason must name maglev/, 'no-maglev form: no reason line');
});

test('C1c EXACT is computed from repro rows: same=20 alone is not exact; a missing row is not exact (spawn-free)', () => {
    const rows = parseRepro([
        '# comment', '',
        'lane=TF node=v1.0.0 runs=20 same=20 marker=20 void=0',
        'lane=TF node=v2.0.0 runs=20 same=20 marker=19 void=0',
        'lane=TF node=v3.0.0 runs=20 same=19 marker=20 void=0',
        'lane=MG node=v4.0.0 runs=20 same=20 marker=0 void=0',
        'lane=SP node=v5.0.0 runs=10 same=10 marker=10 void=0',
    ].join('\n'));
    assert.equal(isExact(rows['TF|v1.0.0']), true, 'same=20 marker=20 is exact');
    assert.equal(isExact(rows['TF|v2.0.0']), false, 'same=20 marker=19 is NOT exact');
    assert.equal(isExact(rows['TF|v3.0.0']), false, 'same=19 marker=20 is NOT exact');
    assert.equal(isExact(rows['MG|v4.0.0']), false, 'same=20 marker=0 is NOT exact');
    assert.equal(isExact(rows['SP|v5.0.0']), false, 'runs=10 is NOT exact');
    assert.equal(isExact(rows['TF|v9.9.9']), false, 'a version with no row is NOT exact');
    // the real table: 6 lane x 3 version cells + the 6 DIFF cells, each parsed
    assert.equal(Object.keys(REPRO).length, 18, 'repro.txt holds 18 cells (TF, TF-DIFF, MG, MG-DIFF, SP, SP-DIFF x 3 nodes)');
    assert.equal(isExact(REPRO['MG|v22.23.5']), false, 'MG on v22.23.5 (marker=0) is not exact');
    assert.equal(REPRO['MG|v22.23.5'].marker, 0, 'MG on v22.23.5 has marker=0 (the expected-NO-VERDICT form)');
});

// ---- retention (keep last: the file's tests run in order) ---------------------------------------------------------------
test('R0 retention: 0 csdl-* dirs are left in os.tmpdir() by this file', () => {
    for (const d of MADE) assert.equal(existsSync(d), false, `${d} was left behind`);
    assert.deepEqual(readdirSync(tmpdir()).filter((x) => x.startsWith('csdl-')), [], '0 csdl-* dirs in os.tmpdir()');
});
