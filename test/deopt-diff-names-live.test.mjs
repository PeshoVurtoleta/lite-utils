// test/deopt-diff-names-live.test.mjs -- ../deopt-diff.sh on REAL node spawns over crafted function names and
// same-name / two-event invalidations (l9-u1 T6; PLAN A2 "New" column, PLAN-ADDENDUM A-1 / A-4).
// Every expected exit code and verdict line below is derived from PLAN.md A2 and "X texts" (and from the case's own
// design, noted per row), never from a run of the build under test. The drivers are test/fixtures/deopt-diff/names/*.mjs.
// A row = (case, node): the case's two drivers are staged as b/d.mjs (before) and a/d.mjs (after) in a private `ddn-`
// dir and run `--runs 2 --fn FN --v8-flags --allow-natives-syntax b/d.mjs a/d.mjs` through the BUILT root with
// `--node <abs node>`. Asserted: the exit code and the whole `  FN: ...` verdict line(s), exactly.
// NODES: v22.23.5, v24.22.3, v26.13.1, v27.0.0-alpha.0.1.0 under CSDL_NODES_DIR (default <repo>/.handoff/nodes) and
// v26.8.2 at /opt/homebrew/bin/node (override DDN_NODE_2682). A node that is not there is a NAMED skip.
// V22 column (PLAN A2): v22 has no Maglev, so the Maglev-dependent rows read SAME there; the rows that only depend on
// the text of a name read the same on all five nodes.
// Retention (A6): after every run the private cwd holds nothing but a/, b/, tmp/ (and the flaky driver's own cnt.txt),
// and its TMPDIR holds 0 entries; the last row asserts that none of the dirs this process made is left.
// Spawns: capSync only (test/spawn-cap.mjs). The quiet lock is never read here (the runner holds it).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, readFileSync, readdirSync, mkdirSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', 'deopt-diff.sh');
const FX = join(HERE, 'fixtures', 'deopt-diff', 'names');
const TOOL_CAP = 240000;
const NODE_CAP = 60000;
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;

const ENV = { ...process.env };
for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'GIT_EDITOR', 'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;   // not a delete: node's child_process re-inserts a missing NODE_V8_COVERAGE key

const MADE = new Set();   // the dirs THIS process made (a second copy of the file may run at the same time)
function priv() { const d = mkdtempSync(join(tmpdir(), 'ddn-')); MADE.add(d); return d; }
function rm(d) { rmSync(d, { recursive: true, force: true }); }
function countFiles(d) {            // every entry (file or dir) below d, recursively
    let n = 0;
    for (const e of readdirSync(d, { withFileTypes: true })) { n++; if (e.isDirectory()) n += countFiles(join(d, e.name)); }
    return n;
}

// ---- expected readings (from PLAN A2 + X texts) ---------------------------------------------------------------------
const X1 = 'compile: torn trace line';
const X2 = 'compile: a second (sfi = in the line';
const X4 = 'bailout: trace line inside a bailout record';
const X5 = 'bailout: end line without a begin line';
const XSTR = 'bailout: torn trace line';        // PLAN A2: "strval keeps ..."
const same = (fn, b, a) => ({ rc: 0, lines: [`  ${fn}: SAME -- identical deopt multiset (before ${b} | after ${a})`] });
const diff = (fn, b, a) => ({ rc: 1, lines: [`  ${fn}: DIFF -- deopt multiset differs (before ${b} | after ${a})`] });
const nv = (fn, x) => ({ rc: 2, lines: [`  ${fn}: NO-VERDICT -- after: unparseable trace line naming '${fn}' in run 1: ${x}`] });
const inv = (n) => `0 deopt(s), ${n} invalidation(s)`;
// the null control of a flaky driver: run 2 differs from run 1 on one side, the record is the MAGLEV invalidation of `read`
const NULLCTL = /^ {2}read: NO-VERDICT -- (before|after): null control: run 2 differs from run 1 \(\d+ record\(s\) differ, first: run 1 x\d+ \| run 2 x\d+ {2}\[read@MAGLEV\] .+\)$/;

// per case: before-driver, after-driver, fn, and the expectation on a Maglev node and on v22
// samename: before = Maglev Box.read + TurboFan Cell.read invalidated by two events (2 records), after = Cell.read only
//   (1 record); no `[` line between the two events, so they are ONE group: the other sfi keeps the MAGLEV record: DIFF 2 | 1.
// events-two: Maglev code then TurboFan code of ONE function in two events (2 records) vs one event (1): DIFF 2 | 1.
// closures: two closures of one source function (Maglev + TurboFan), ONE event: the MAGLEV record is dropped inside the
//   event (same sfi, same reason, higher opt id on the TurboFan one) -> 1 record, as the TurboFan-only after side: SAME.
// Forged / torn names: the first X record of the after side, as PLAN "X texts" gives it (see each driver's own comment).
const CASES = [
    { id: 'samename', fn: 'read', b: 'samename-both', a: 'samename-cell',
      main: diff('read', inv(2), inv(1)), v22: same('read', inv(1), inv(1)) },
    { id: 'events-two', fn: 'target', b: 'events-two', a: 'events-one',
      main: diff('target', inv(2), inv(1)), v22: same('target', inv(1), inv(1)) },
    { id: 'flaky', fn: 'read', b: 'flaky', a: 'flaky',
      main: { rc: 2, lineRe: NULLCTL, n: 2 }, v22: same('read', inv(1), inv(1)) },
    { id: 'dd3', fn: 'target', b: 'base', a: 'dd3', main: nv('target', X2) },
    { id: 'dd4m', fn: 'target', b: 'base', a: 'dd4m', main: nv('target', X1) },
    { id: 'main-forge-d', fn: 'target', b: 'base', a: 'main-forge-d', main: nv('target', X1) },
    { id: 'forge-regval', fn: 'target', b: 'base', a: 'forge-regval', main: nv('target', X4) },
    { id: 'endforge', fn: 'target', b: 'base', a: 'endforge', main: nv('target', X5) },
    { id: 'glueforge', fn: 'target', b: 'glue-base', a: 'glue-forge', main: nv('target', X4) },
    { id: 'gluebase', fn: 'target', b: 'glue-base', a: 'glue-base', main: same('target', inv(0), inv(0)) },
    // A-9 false-refusal control: a deopt amid 400 lines of driver output (and text glued before the head) is no X
    { id: 'many-lines', fn: 'target', b: 'base', a: 'many-lines', main: same('target', inv(0), inv(0)) },
    // (a Worker that deopts beside the main thread depends on timing: no row here)
    { id: 'tailforge', fn: 'target', b: 'base', a: 'tailforge', main: nv('target', X1) },
    { id: 'forge-d-ctl', fn: 'target', b: 'base', a: 'forge-d-ctl', main: nv('target', X2) },
    { id: 'forge-d-after', fn: 'target', b: 'base', a: 'forge-d-after', main: nv('target', X2) },
    { id: 'strval', fn: 'target', b: 'base', a: 'strval', main: nv('target', XSTR) },
    { id: 'twonames', fn: 'target', b: 'base', a: 'twonames', main: nv('target', X1) },
    { id: 'closures', fn: 'target', b: 'closures-two', a: 'closures-tfonly',
      main: same('target', inv(1), inv(1)), v22: same('target', inv(1), inv(1)) },
    { id: 'disabled-name', fn: 'target', b: 'base', a: 'disabled-name', main: nv('target', X1) },
];

// ---- checker (pure: takes a result { status, lines } and an expectation) -------------------------------------------------
function check(label, r, exp) {
    assert.equal(r.status, exp.rc, `${label}: exit code\n${r.out}`);
    if (exp.lineRe) {
        assert.equal(r.lines.length, exp.n, `${label}: number of verdict lines\n${r.out}`);
        for (const l of r.lines) assert.match(l, exp.lineRe, `${label}: verdict line\n${r.out}`);
    } else {
        assert.deepEqual(r.lines, exp.lines, `${label}: verdict line(s)\n${r.out}`);
    }
}
test('C1 (spawn-free): the checker is red on a wrong exit code, a wrong verdict, a wrong X text and a missing line', () => {
    const good = { status: 2, out: '', lines: nv('target', X1).lines };
    check('good', good, nv('target', X1));
    assert.throws(() => check('rc', { ...good, status: 1 }, nv('target', X1)), /exit code/);
    assert.throws(() => check('x', { ...good, lines: nv('target', X2).lines }, nv('target', X1)), /verdict line/);
    assert.throws(() => check('none', { ...good, lines: [] }, nv('target', X1)), /verdict line/);
    assert.throws(() => check('same', { status: 0, out: '', lines: same('target', inv(1), inv(1)).lines }, diff('target', inv(2), inv(1))), /exit code/);
    assert.throws(() => check('re', { status: 2, out: '', lines: ['  read: NO-VERDICT -- after: nope'] }, { rc: 2, lineRe: NULLCTL, n: 1 }), /: verdict line/);
    assert.throws(() => check('n', { status: 2, out: '', lines: [] }, { rc: 2, lineRe: NULLCTL, n: 2 }), /number of verdict lines/);
});

// ---- nodes ------------------------------------------------------------------------------------------------------------
const NODES_DIR = process.env.CSDL_NODES_DIR || join(HERE, '..', '.handoff', 'nodes');
const nodeAt = (ver) => join(NODES_DIR, ver, 'x', `node-${ver}-darwin-arm64`, 'bin', 'node');
function probeVersion(bin) {
    if (!existsSync(bin)) return { why: `node binary not found: ${bin}` };
    const r = capSync(bin, ['--version'], { encoding: 'utf8', env: { ...ENV } }, NODE_CAP, `${bin} --version (ddn live)`);
    const v = String(r.stdout).trim();
    return r.status === 0 && /^v[0-9]+\.[0-9]+\.[0-9]+/.test(v) ? { version: v } : { why: `--version gave status ${r.status} [${v}]` };
}
// the listed nodes must be EXACTLY the version named (v26.8.2 is the homebrew node of the dev host; a wrong version is a named skip);
// the others are matched by major as before. A PATH row is added for hosts that have none of them (CI): its expectation follows
// its probed major (v22 has no Maglev; v24+ is the Maglev column), and it is skipped when that version is already a listed node.
const LISTED = [
    { label: 'v22.23.5', bin: nodeAt('v22.23.5') },
    { label: 'v24.22.3', bin: nodeAt('v24.22.3') },
    { label: 'v26.8.2', bin: process.env.DDN_NODE_2682 || '/opt/homebrew/bin/node', exact: 'v26.8.2' },
    { label: 'v26.13.1', bin: nodeAt('v26.13.1') },
    { label: 'v27.0.0-alpha.0.1.0', bin: nodeAt('v27.0.0-alpha.0.1.0') },
].map((n) => ({ ...n, ...(skip ? { why: skip } : probeVersion(n.bin)) }))
    .map((n) => ({ ...n, v22: !!n.version && n.version.startsWith('v22.') }))   // the column follows the probed version
    .map((n) => {
        if (!n.version) return n;
        if (n.exact && n.version !== n.exact) return { ...n, why: `${n.bin} is ${n.version}, the row needs exactly ${n.exact}` };
        if (n.version.split('.')[0] !== n.label.split('.')[0]) return { ...n, why: `${n.bin} is ${n.version}, the row expects major ${n.label.split('.')[0]}` };
        return n;
    });
const PATHN = { label: 'PATH', bin: process.execPath, ...(skip ? { why: skip } : probeVersion(process.execPath)) };
if (PATHN.version) {
    const major = Number(PATHN.version.slice(1).split('.')[0]);
    PATHN.label = `${PATHN.version} PATH`;
    PATHN.v22 = major === 22;
    if (major < 22) PATHN.why = `PATH node ${PATHN.version} is older than the v22 column`;
    else if (LISTED.some((n) => n.version === PATHN.version && !n.why)) PATHN.why = `PATH node ${PATHN.version} is already a listed row`;
}
const NODES = [...LISTED, PATHN];

test('N at least one node column runs (a host where every live row skips is red)', { skip }, () => {
    assert.ok(NODES.some((n) => !n.why), NODES.map((n) => `${n.label}: ${n.why}`).join('\n'));
});

function runRow(c, node) {
    const d = priv();
    try {
        mkdirSync(join(d, 'a')); mkdirSync(join(d, 'b')); mkdirSync(join(d, 'tmp'));
        copyFileSync(join(FX, `${c.b}.mjs`), join(d, 'b', 'd.mjs'));
        copyFileSync(join(FX, `${c.a}.mjs`), join(d, 'a', 'd.mjs'));
        const r = capSync('/bin/bash',
            [ROOT, '--node', node.bin, '--runs', '2', '--fn', c.fn, '--v8-flags', '--allow-natives-syntax', 'b/d.mjs', 'a/d.mjs'],
            { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: join(d, 'tmp') }, maxBuffer: 64 * 1024 * 1024 },
            TOOL_CAP, `deopt-diff.sh ${c.id} (ddn live ${node.label})`);
        const out = String(r.stdout) + String(r.stderr);
        const vre = new RegExp(`^  ${c.fn}: (SAME|DIFF|NO-VERDICT) -- `);
        const lines = out.split('\n').filter((l) => vre.test(l));   // the verdict lines only, not the `  FN: before ..` counts lines
        const left = readdirSync(d).filter((e) => !['a', 'b', 'tmp', 'cnt.txt'].includes(e));
        const tmpLeft = countFiles(join(d, 'tmp'));
        return { status: r.status, out, lines, left, tmpLeft };
    } finally { rm(d); }
}

for (const c of CASES) {
    for (const node of NODES) {
        const exp = (node.v22 && c.v22) ? c.v22 : c.main;
        const name = `L ${c.id} on ${node.label}: exit ${exp.rc}, ${exp.lines ? exp.lines[0].trim().slice(0, 90) : 'null control line'}`;
        test(name, { skip: skip || (node.why ? `named skip: ${node.label}: ${node.why}` : false) }, () => {
            const r = runRow(c, node);
            check(`${c.id} on ${node.label}`, r, exp);
            assert.deepEqual(r.left, [], `${c.id} on ${node.label}: cwd holds stray entries after the run`);
            assert.equal(r.tmpLeft, 0, `${c.id} on ${node.label}: TMPDIR holds ${r.tmpLeft} entries after the run`);
        });
    }
}

test('R the retention row: none of the ddn-* dirs this process made is left under os.tmpdir()', () => {
    assert.deepEqual([...MADE].filter((d) => existsSync(d)), []);
});
