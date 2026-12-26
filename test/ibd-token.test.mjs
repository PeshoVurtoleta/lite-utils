// test/ibd-token.test.mjs -- inlining-budget-diff: --fn matches the whole printed name (ibd-token PLAN, ASSERTIONS 2;
// Q-IBDN-TOKEN (a)). Verdict rows through the tool, judged by the exit code and the VERDICT line.
// Each driver defines `a`, calls it 3 times (never compiled) and makes hot only a function with a look-alike name.
// So `--fn a` has no evidence: exit 2, NO-VERDICT. --fn takes only [A-Za-z0-9_$.] names, so no row can ask for `a>b`
// itself; the `--fn host` rows are the controls that the same trace can give SAME.
// Each live row first proves that the look-alike name stands in a V8 name place of the trace.
// Must-fail: every `--fn a` row. Exit 0 on the frozen fdf4b40c root, exit 2 here (B2-run2 logs under
// .handoff/w1225/fixes-1224/ibd-token/evidence/logs/; the default-tier cells also in evidence/live/old-fdf4b40c.txt).
// The `--fn host` rows are regression pins (exit 0 on both builds).
// IBD_ROOT=<path> runs every row against another build. NODES under CSDL_NODES_DIR (default <repo>/.handoff/nodes),
// v26.8.2 at /opt/homebrew/bin/node (IBD_NODE_2682). A node that is not there is a NAMED skip; with none of them the
// PATH node is the one column. The fake-node rows need no node binary. Spawns: capSync only (test/spawn-cap.mjs).
// IBD_ROWS=1 prints one `row <cell> --fn <name> rc=<exit>` line per tool run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync, chmodSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.IBD_ROOT || join(HERE, '..', 'inlining-budget-diff.sh');
const NODE_CAP = 60000;
const TOOL_CAP = 200000;
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;

const ENV = { ...process.env };
for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'ME', 'BASH_ENV']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;   // not a delete: node's child_process re-inserts a missing NODE_V8_COVERAGE key

function priv() { return mkdtempSync(join(tmpdir(), 'ibdt-')); }
function rm(d) { rmSync(d, { recursive: true, force: true }); }

// ---- drivers ------------------------------------------------------------------------------------------------------
const NAMES = { gt: 'a>b', brace: 'a>}b', sfi: 'a (sfi', at: 'a@b', tab: 'a\tb', sp: 'a b' };
const COLD = 'function a(x) { return x - 1; }\na(1); a(2); a(3);\n';
function driver(cell) {
    const [kind, where] = cell.split('-');
    const q = JSON.stringify(NAMES[kind]);
    if (where === 'callee') {
        return `${COLD}const o = { ${q}(x) { return x + 1; } };\n` +
            `function host(m) { let s = 0; for (let i = 0; i < m; i++) s = (s + o[${q}](i)) | 0; return s; }\n` +
            'for (let j = 0; j < 400; j++) host(2000);\n';
    }
    return `${COLD}function inc(x) { return x + 1; }\n` +
        `const o = { ${q}(m) { let s = 0; for (let i = 0; i < m; i++) s = (s + inc(i)) | 0; return s; } };\n` +
        `for (let j = 0; j < 400; j++) o[${q}](2000);\n`;
}

// ---- nodes --------------------------------------------------------------------------------------------------------
const NODES_DIR = process.env.CSDL_NODES_DIR || join(HERE, '..', '.handoff', 'nodes');
const pinned = (v) => join(NODES_DIR, v, 'x', `node-${v}-darwin-arm64`, 'bin', 'node');
const HB = process.env.IBD_NODE_2682 || '/opt/homebrew/bin/node';
function column(label, bin, probe) {
    if (skip) return { label, why: skip };
    if (!existsSync(bin)) return { label, why: `node binary not found: ${bin}` };
    if (!probe) return { label, bin, major: Number(label.slice(1).split('.')[0]) };
    const r = capSync(bin, ['--version'], { encoding: 'utf8', env: { ...ENV } }, NODE_CAP, `${bin} --version`);
    const v = String(r.stdout).trim();
    if (label !== 'PATH' && v !== label) return { label, why: `${bin} is ${v}, the row needs exactly ${label}` };
    return { label: label === 'PATH' ? `${v} PATH` : label, bin, major: Number(v.slice(1).split('.')[0]) };
}
const N = {
    v22: column('v22.23.5', pinned('v22.23.5')),
    v24: column('v24.22.3', pinned('v24.22.3')),
    v268: column('v26.8.2', HB, true),
    v2613: column('v26.13.1', pinned('v26.13.1')),
    v27: column('v27.0.0-alpha.0.1.0', pinned('v27.0.0-alpha.0.1.0')),
};
if (Object.values(N).every((n) => n.why) && !skip) N.path = column('PATH', process.execPath, true);
const gate = (node) => (node.why ? `named skip: ${node.label}: ${node.why}` : false);
const nodes = Object.values(N);
const pick = (...keys) => (N.path ? [N.path] : keys.map((k) => N[k]));

// ---- one tool run -------------------------------------------------------------------------------------------------
// -> { rc, out, verdicts, trace: first before-side raw trace of `proofTier`, ANSI stripped }
function run(bin, what, { text, tiers, fn, v8, proofTier = 'turbo' }) {
    const d = priv();
    try {
        for (const s of ['a', 'b', 'tmp']) mkdirSync(join(d, s));
        writeFileSync(join(d, 'b', 'd.js'), text);
        writeFileSync(join(d, 'a', 'd.js'), text);
        const args = [ROOT, '--node', bin, ...(tiers ? ['--tiers', tiers] : []), '--no-bytecode', '--runs', '2',
            '--fn', fn, ...(v8 ? [`--v8-flags=${v8}`] : []), '--out', join(d, 'o'), 'b/d.js', 'a/d.js'];
        const r = capSync('/bin/bash', args,
            { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: join(d, 'tmp') }, maxBuffer: 64 * 1024 * 1024 },
            TOOL_CAP, what);
        if (process.env.IBD_ROWS) console.log(`row ${what} --fn ${JSON.stringify(fn)} rc=${r.status}`);
        const out = String(r.stdout) + String(r.stderr);
        const raw = join(d, 'o', 'raw', `${proofTier}.before.1.txt`);
        assert.ok(existsSync(raw), `${what}: no trace ${proofTier}.before.1.txt\n${out}`);
        // eslint-disable-next-line no-control-regex
        const trace = readFileSync(raw, 'utf8').replace(/\x1b\[[0-9;]*[mK]/g, '').split('\n');
        assert.deepEqual(readdirSync(d).sort(), ['a', 'b', 'o', 'tmp'], `${what}: stray entries in the cwd`);
        assert.deepEqual(readdirSync(join(d, 'tmp')), [], `${what}: TMPDIR not empty`);
        return { rc: r.status, out, verdicts: r.stdout.split('\n').filter((l) => /^VERDICT /.test(l)), trace };
    } finally { rm(d); }
}

// the look-alike name stands where V8 prints a name; a unit cell also needs a completed compile under that name
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function proof(o, cell) {
    const [kind, where] = cell.split('-');
    const n = esc(NAMES[kind]);
    const re = where === 'callee' ? new RegExp(`<SharedFunctionInfo ${n}>`)
        : new RegExp(`^\\[completed compiling 0x[0-9a-f]+ <JSFunction ${n} \\(sfi = 0x`);
    assert.ok(o.trace.some((l) => re.test(l)), `no trace line matches ${re}: the row would prove nothing\n${o.out}`);
}
function refused(o) {
    assert.equal(o.rc, 2, `exit code\n${o.out}`);
    assert.deepEqual(o.verdicts, ['VERDICT NO-VERDICT'], o.out);
    // the guard's refusal, not a crash (which also ends NO-VERDICT)
    assert.ok(o.out.includes('a: NO-VERDICT -- no trace of a in before run 1'), o.out);
}
function same(o) {
    assert.equal(o.rc, 0, `exit code\n${o.out}`);
    assert.deepEqual(o.verdicts, ['VERDICT SAME'], o.out);
}

// ---- TurboFan alone, every node -----------------------------------------------------------------------------------
const TURBO = ['gt-callee', 'gt-unit', 'brace-callee', 'brace-unit', 'sfi-callee', 'sfi-unit', 'at-unit', 'tab-unit'];
for (const node of nodes) {
    for (const cell of TURBO) {
        test(`live turbo ${cell} --fn a on ${node.label}: exit 2`, { skip: gate(node) }, () => {
            const o = run(node.bin, `${cell} ${node.label}`, { text: driver(cell), tiers: 'turbo', fn: 'a' });
            proof(o, cell);
            refused(o);
        });
    }
    test(`live control: turbo gt-callee --fn host on ${node.label}: exit 0 (regression pin)`, { skip: gate(node) }, () => {
        const o = run(node.bin, `control ${node.label}`, { text: driver('gt-callee'), tiers: 'turbo', fn: 'host' });
        proof(o, 'gt-callee');
        same(o);
    });
}

// ---- default tiers, Node 26 -----------------------------------------------------------------------------------------
const DEFAULT = ['gt-callee', 'sfi-callee', 'sfi-unit', 'at-unit', 'tab-unit', 'brace-callee'];
for (const node of pick('v268', 'v2613')) {
    const why = gate(node) || (node.major !== 26 ? `named skip: measured on 26.x, ${node.label}` : false);
    for (const cell of DEFAULT) {
        test(`live default tiers ${cell} --fn a on ${node.label}: exit 2`, { skip: why }, () => {
            const o = run(node.bin, `default ${cell} ${node.label}`, { text: driver(cell), fn: 'a' });
            proof(o, cell);
            refused(o);
        });
    }
}

// ---- V8 15.6: the INLINE / SKIP name column holds `a b` -----------------------------------------------------------
const col = pick('v27')[0];
const colWhy = gate(col) || (col.major < 27 ? `named skip: the 15.x column tracer is needed, ${col.label}` : false);
for (const [fn, exp] of [['a', 2], ['host', 0]]) {
    const tail = exp === 0 ? ' (regression pin)' : '';
    test(`live column name 'a b', maglev, --fn ${fn} on ${col.label}: exit ${exp}${tail}`, { skip: colWhy }, () => {
        const o = run(col.bin, `column ${fn} ${col.label}`, {
            text: driver('sp-callee'), tiers: 'maglev', fn, v8: '--maglev-non-eager-inlining', proofTier: 'maglev',
        });
        assert.ok(o.trace.some((l) => /(INLINE|SKIP) +a b /.test(l)), `no name column holds 'a b'\n${o.out}`);
        if (exp === 0) same(o);
        else refused(o);
    });
}

// ---- fake node: a verdict row where the named nodes are absent ----------------------------------------------------
// The trace is hand-written in V8's line forms: host is compiled and inlines `a>b`; no line is about a function `a`.
const FAKE = `#!/bin/sh
case "$1" in
  --version) echo v26.0.0; exit 0 ;;
  --v8-options) echo '  --turbofan (enable TurboFan)'; echo '        type: bool  default: --turbofan'
    echo '  --max-inlined-bytecode-size (maximum size of bytecode for a single inlining)'
    echo '        type: int  default: --max-inlined-bytecode-size=460'; exit 0 ;;
  -p) echo "v26.0.0 (V8 14.0)"; exit 0 ;;
esac
for a; do last=$a; done
cat "$last"
`;
const HOSTFN = '0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS)';
const TRACE = [
    `[compiling method ${HOSTFN}, mode: ConcurrencyMode::kSynchronous]`,
    'Inlining 0x3 {0x4 <SharedFunctionInfo a>b>} into 0x5 {0x6 <SharedFunctionInfo host>}',
    `[completed compiling ${HOSTFN} - took 0.1, 0.1, 0.1 ms]`,
].join('\n') + '\n';
function fake(fn) {
    const d = priv();
    try {
        mkdirSync(join(d, 'tmp'));
        writeFileSync(join(d, 'node'), FAKE);
        chmodSync(join(d, 'node'), 0o755);
        writeFileSync(join(d, 'b.trace'), TRACE);
        writeFileSync(join(d, 'a.trace'), TRACE);
        const args = [ROOT, '--node', join(d, 'node'), '--tiers', 'turbo', '--no-bytecode', '--runs', '2', '--fn', fn,
            '--out', join(d, 'o'), 'b.trace', 'a.trace'];
        const r = capSync('/bin/bash', args,
            { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: join(d, 'tmp') } }, TOOL_CAP, `fake --fn ${fn}`);
        if (process.env.IBD_ROWS) console.log(`row fake --fn ${JSON.stringify(fn)} rc=${r.status}`);
        const out = String(r.stdout) + String(r.stderr);
        return { rc: r.status, out, verdicts: r.stdout.split('\n').filter((l) => /^VERDICT /.test(l)) };
    } finally { rm(d); }
}
test("fake node: host inlines a>b, --fn a: exit 2", { skip }, () => { refused(fake('a')); });
test('fake node: host inlines a>b, --fn host: exit 0 (regression pin)', { skip }, () => { same(fake('host')); });
