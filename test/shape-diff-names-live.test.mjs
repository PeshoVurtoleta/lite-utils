// test/shape-diff-names-live.test.mjs -- ../shape-diff.sh on REAL node spawns over crafted names (sd-names B2; PLAN.md
// sections 1 SPEC and 4). Every expectation is derived from PLAN.md and from the driver's own design (noted per row),
// never from a run of the build under test. Drivers: test/fixtures/shape-diff/names/*.mjs.
// A row = (case, node): the two drivers are staged as b/d.mjs and a/d.mjs in a private `sdn-` dir and run
// `--runs 2 --node <abs> --fn target b/d.mjs a/d.mjs` through the BUILT root. Asserted: exit code and every
// `  target: ` verdict line. A line number in an X text is matched by regex. Where PLAN does not fix which sides
// refuse, every verdict line must be the same refusal and one must be the after side.
// `old` = the exit code of the 9d411a3 root (sha256/8 7d8db05d) on the same pair, the same on all five nodes (measured
// 2026-12-23 and 24, darwin-arm64). A case with `forged: true` read SAME or DIFF there: the must-fail proof is by verdict. fforge
// has none: the old root refused it too (the name breaks its own log row).
// NODES: v22.23.5, v24.22.3, v26.13.1, v27.0.0-alpha.0.1.0 under CSDL_NODES_DIR (default <repo>/.handoff/nodes) and
// v26.8.2 at /opt/homebrew/bin/node (override SDN_NODE_2682). A node that is not there is a NAMED skip.
// Spawns: capSync only (test/spawn-cap.mjs). The quiet lock is never read here (the runner holds it).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, mkdirSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', 'shape-diff.sh');
const FX = join(HERE, 'fixtures', 'shape-diff', 'names');
const TOOL_CAP = 240000;
const NODE_CAP = 60000;
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;

const ENV = { ...process.env };
for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'GIT_EDITOR', 'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;   // not a delete: node's child_process re-inserts a missing NODE_V8_COVERAGE key

// ---- expected readings ---------------------------------------------------------------------------------------------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// a refusal: exit 2; every verdict line is this X (before or after side), at least the after side
const refuse = (why, stream) => ({
    rc: 2, need: /^ {2}target: NO-VERDICT -- after: /,
    every: new RegExp(`^ {2}target: NO-VERDICT -- (before|after): unreadable shape trace in run [12]: ${esc(why)} at ${stream} line [0-9]+( \\(\\+[0-9]+ more X line\\(s\\)\\))?$`),
});
const REST = 'the rest of a broken trace line';
const BRK = 'a name holds a line break and trace text';
const TWO_OFF = 'frame text with two offsets';
const QUOTE = "a function is named 'target";
const PATHX = 'a function name looks like target and a script path';
const ORDER = 'code-source-info does not follow its code-creation';

const CASES = [
    // honest controls
    { id: 'honest', b: 'tdiff-mono', a: 'tdiff',
      exp: { rc: 1, every: /^ {2}target: DIFF -- shape-instability multiset differs \(before [0-9]+ \| after [0-9]+ site\(s\)\)$/ }, old: 1 },
    { id: 'honest-same', b: 'plain', a: 'plain',
      exp: { rc: 0, every: /^ {2}target: SAME -- identical shape-instability multiset \(before [0-9]+ \| after [0-9]+ site\(s\)\)$/ }, old: 0 },
    // H1: the tail of the broken line has no head (S3b); no trace head after the break, so the log rule is silent
    { id: 'kforge', forged: true, b: 'plain', a: 'kforge', exp: refuse(REST, 'out'), old: 1 },
    // H2
    { id: 'khide', forged: true, b: 'khide-clsmono', a: 'khide-cls', exp: refuse(REST, 'out'), old: 0 },
    // H8: only the log sees it (L1)
    { id: 'kbal', forged: true, b: 'kbal-mono', a: 'kbal', exp: refuse(BRK, 'log'), old: 1 },
    // H3, H4: S1
    { id: 'fat', forged: true, b: 'fplain', a: 'fat', exp: refuse(TWO_OFF, 'out'), old: 1 },
    { id: 'fbr', forged: true, b: 'fplain', a: 'fbr', exp: refuse(TWO_OFF, 'out'), old: 1 },
    // S1a: h's frame is read as `f) [~target`, a user function, never as target. target's own sites are the same on both
    // sides, the unattributed label differs from fplain's `h`
    { id: 'fbr2', forged: true, b: 'fplain', a: 'fbr2',
      exp: { rc: 2, every: /^ {2}target: NO-VERDICT -- attributed sites identical \(before [0-9]+ \| after [0-9]+\), but unattributed\/external shape instability differs:$/ }, old: 1 },
    // H5: the log decides (L4), and the log X is read before the stdout records
    { id: 'fquote', forged: true, b: 'fplain', a: 'fquote', exp: refuse(QUOTE, 'log'), old: 1 },
    { id: 'fforge', b: 'fplain', a: 'fforge', exp: refuse(BRK, 'log'), old: 2 },
    // H6: L2. oplain never calls target, so its own side has no evidence; opath alone must refuse
    { id: 'opath-both', forged: true, b: 'opath', a: 'opath', exp: refuse(PATHX, 'log'), old: 0 },
    { id: 'opath-after', b: 'oplain', a: 'opath',
      exp: { rc: 2, need: refuse(PATHX, 'log').every, every: /^ {2}target: NO-VERDICT -- (before: (no execution evidence|compiled) .*|after: unreadable shape trace .*)$/ }, old: 2 },
    { id: 'oplain', b: 'oplain', a: 'oplain',
      exp: { rc: 2, every: /^ {2}target: NO-VERDICT -- (before|after): (no execution evidence|compiled) .*$/ }, old: 2 },
    { id: 'rforge', forged: true, b: 'rplain', a: 'rforge', exp: refuse(REST, 'out'), old: 1 },
    // L1m, L1 low byte, L2 non-path url, L5 (DELTA-1): the last two forge the evidence that target ran
    { id: 'kpmeth', forged: true, b: 'kpmeth', a: 'kpmeth', exp: refuse(BRK, 'log'), old: 0 },
    { id: 'kb2', forged: true, b: 'plain-mono', a: 'kb2', exp: refuse(BRK, 'log'), old: 1 },
    { id: 'onewf', forged: true, b: 'onewf', a: 'onewf', exp: refuse(PATHX, 'log'), old: 0 },
    { id: 'lforge', forged: true, b: 'lforge', a: 'lforge', exp: refuse(ORDER, 'log'), old: 0 },
    { id: 'lforge2', forged: true, b: 'lforge2', a: 'lforge2', exp: refuse(ORDER, 'log'), old: 0 },
    { id: 'lplain', b: 'lplain', a: 'lplain',
      exp: { rc: 2, every: /^ {2}target: NO-VERDICT -- (before|after): no execution evidence for 'target' .*$/ }, old: 2 },
];
test('C0 (spawn-free): every forged case read SAME or DIFF on the old root and must be refused now', () => {
    const f = CASES.filter((c) => c.forged);
    assert.equal(f.length, 14);
    for (const c of f) { assert.ok(c.old === 0 || c.old === 1, c.id); assert.equal(c.exp.rc, 2, c.id); }
    for (const c of CASES.filter((x) => !x.forged)) assert.equal(c.exp.rc, c.old, `${c.id}: an honest pair keeps its verdict`);
});

// ---- checker (pure) ----------------------------------------------------------------------------------------------------
function check(label, r, exp) {
    assert.equal(r.status, exp.rc, `${label}: exit code\n${r.out}`);
    assert.ok(r.lines.length >= 1, `${label}: no verdict line\n${r.out}`);
    for (const l of r.lines) assert.match(l, exp.every, `${label}: verdict line\n${r.out}`);
    if (exp.need) assert.ok(r.lines.some((l) => exp.need.test(l)), `${label}: the needed verdict line is missing\n${r.out}`);
}
test('C1 (spawn-free): the checker is red on a wrong exit code, verdict, X text, stream, side and a missing line', () => {
    const exp = refuse(REST, 'out');
    const line = `  target: NO-VERDICT -- after: unreadable shape trace in run 1: ${REST} at out line 3`;
    const good = { status: 2, out: '', lines: [line] };
    check('good', good, exp);
    assert.throws(() => check('rc', { ...good, status: 1 }, exp), /exit code/);
    assert.throws(() => check('x', { ...good, lines: [line.replace(REST, TWO_OFF)] }, exp), /verdict line/);
    assert.throws(() => check('stream', { ...good, lines: [line.replace('at out', 'at log')] }, exp), /verdict line/);
    assert.throws(() => check('side', { ...good, lines: [line.replace('after:', 'before:')] }, exp), /needed verdict line/);
    assert.throws(() => check('none', { ...good, lines: [] }, exp), /no verdict line/);
});

// ---- nodes ---------------------------------------------------------------------------------------------------------
const NODES_DIR = process.env.CSDL_NODES_DIR || join(HERE, '..', '.handoff', 'nodes');
const nodeAt = (ver) => join(NODES_DIR, ver, 'x', `node-${ver}-darwin-arm64`, 'bin', 'node');
function probeVersion(bin) {
    if (!existsSync(bin)) return { why: `node binary not found: ${bin}` };
    const r = capSync(bin, ['--version'], { encoding: 'utf8', env: { ...ENV } }, NODE_CAP, `${bin} --version (sdn live)`);
    const v = String(r.stdout).trim();
    return r.status === 0 && /^v[0-9]+\.[0-9]+\.[0-9]+/.test(v) ? { version: v } : { why: `--version gave status ${r.status} [${v}]` };
}
const LISTED = [
    { label: 'v22.23.5', bin: nodeAt('v22.23.5') },
    { label: 'v24.22.3', bin: nodeAt('v24.22.3') },
    { label: 'v26.8.2', bin: process.env.SDN_NODE_2682 || '/opt/homebrew/bin/node', exact: 'v26.8.2' },
    { label: 'v26.13.1', bin: nodeAt('v26.13.1') },
    { label: 'v27.0.0-alpha.0.1.0', bin: nodeAt('v27.0.0-alpha.0.1.0') },
].map((n) => ({ ...n, ...(skip ? { why: skip } : probeVersion(n.bin)) }))
    .map((n) => {
        if (!n.version) return n;
        if (n.exact && n.version !== n.exact) return { ...n, why: `${n.bin} is ${n.version}, the row needs exactly ${n.exact}` };
        if (n.version.split('.')[0] !== n.label.split('.')[0]) return { ...n, why: `${n.bin} is ${n.version}, the row expects major ${n.label.split('.')[0]}` };
        return n;
    });
const PATHN = { label: 'PATH', bin: process.execPath, ...(skip ? { why: skip } : probeVersion(process.execPath)) };
if (PATHN.version) {
    PATHN.label = `${PATHN.version} PATH`;
    if (Number(PATHN.version.slice(1).split('.')[0]) < 22) PATHN.why = `PATH node ${PATHN.version} is older than v22`;
    else if (LISTED.some((n) => n.version === PATHN.version && !n.why)) PATHN.why = `PATH node ${PATHN.version} is already a listed row`;
}
const NODES = [...LISTED, PATHN];

test('N at least one node column runs (a host where every live row skips is red)', { skip }, () => {
    assert.ok(NODES.some((n) => !n.why), NODES.map((n) => `${n.label}: ${n.why}`).join('\n'));
});

const MADE = new Set();
function runRow(c, node) {
    const d = mkdtempSync(join(tmpdir(), 'sdn-'));
    MADE.add(d);
    try {
        mkdirSync(join(d, 'a')); mkdirSync(join(d, 'b')); mkdirSync(join(d, 'tmp'));
        copyFileSync(join(FX, `${c.b}.mjs`), join(d, 'b', 'd.mjs'));
        copyFileSync(join(FX, `${c.a}.mjs`), join(d, 'a', 'd.mjs'));
        const r = capSync('/bin/bash', [ROOT, '--runs', '2', '--node', node.bin, '--fn', 'target', 'b/d.mjs', 'a/d.mjs'],
            { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: join(d, 'tmp') }, maxBuffer: 64 * 1024 * 1024 },
            TOOL_CAP, `shape-diff.sh ${c.id} (sdn live ${node.label})`);
        const out = String(r.stdout) + String(r.stderr);
        const lines = out.split('\n').filter((l) => /^ {2}target: (SAME|DIFF|NO-VERDICT) -- /.test(l));
        return { status: r.status, out, lines };
    } finally { rmSync(d, { recursive: true, force: true }); }
}

for (const c of CASES) {
    for (const node of NODES) {
        test(`L ${c.id} on ${node.label}: exit ${c.exp.rc}`, { skip: skip || (node.why ? `named skip: ${node.label}: ${node.why}` : false) }, () => {
            check(`${c.id} on ${node.label}`, runRow(c, node), c.exp);
        });
    }
}

test('R the retention row: none of the sdn-* dirs this process made is left under os.tmpdir()', () => {
    assert.deepEqual([...MADE].filter((d) => existsSync(d)), []);
});
