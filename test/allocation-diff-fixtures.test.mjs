// test/allocation-diff-fixtures.test.mjs -- the S-9 real-run fixtures of allocation-diff (neon-1209 U3a; ROADMAP S-9).
// The files of test/fixtures/allocation-diff/node-26.8.2/ are the REAL stdout, guard fd-3 count and exit code of node
// v26.8.2 --trace-gc driver runs (see its README.md). Here they are replayed through the BUILT root
// ../allocation-diff.sh with `--node test/fixtures/allocation-diff/replay-node.sh`: no real node spawn. The replay
// node answers exactly the root's spawns (one --version, one --v8-options, the driver runs) and fails closed on any
// other argv. A staged side dir holds driver.js and run.<k>.{out,fd3,rc} (the k-th driver run of that side).
// ORACLE: a JS parse of the fixture stdout (independent of the tool's awk): the GC lines (`[<pid>:0x<addr>] ... ms:
// <kind> <number>...`) between the markers give the window's young kinds, g (GC lines before `@@LITE-MARK gcn`) and p
// (those between end and gcn); the fd-3 file gives the guard count. The texts the rows match are copied from
// src/allocation-diff.sh, each with its src line, never from output.
// S1-DELTA (1.5.2, PLAN-s1-delta D1): the staged .fd3 files are the 81cc8f6 preload's one-field `<count>\n` and stay
// byte-identical (PROVENANCE sha256 pins; the oracle row asserts `== g\n`). The 1.5.2 root reads only `<count> <delta>\n`,
// so replay-node.sh converts a whole-file canonical `N\n` to `N 0\n` on fd 3 (delta 0 = no window match) and passes any
// other body through byte for byte (the root refuses it); rows "replay node S1-DELTA" pin both directions.
// TEETH: every verdict row has a twin -- an edited run (a marker moved by one line, or one GC line dropped) flips the
// verdict; the replay node's fail-closed arms are rows of their own, and one reaches the root.
// ADF_ROOT=<path> points the rows at another root (revert checks).
// Spawns: capSync only, TOOL_CAP per root run. cwd and TMPDIR are private `adfx-` dirs, removed in `finally`.
// Env: NODE, NODE_OPTIONS, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS and the editor variables are dropped;
// NODE_V8_COVERAGE = undefined (node re-adds a deleted key).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { existsSync, mkdtempSync, readFileSync, readdirSync, mkdirSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.ADF_ROOT || join(HERE, '..', 'allocation-diff.sh');
const FX = join(HERE, 'fixtures', 'allocation-diff');
const RUNDIR = join(FX, 'node-26.8.2');
const REPLAY = join(FX, 'replay-node.sh');
const TOOL_CAP = 300000;
const PREFIX = 'adfx-';
const MADE = []; // every dir withTmp made; the retention row checks only these

function withTmp(fn) {
  const d = mkdtempSync(join(tmpdir(), PREFIX)); MADE.push(d);
  try { return fn(d); } finally { rmSync(d, { recursive: true, force: true }); }
}
function cleanEnv(extra) {
  const e = { ...process.env };
  for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'GIT_EDITOR', 'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL']) delete e[k];
  e.NODE_V8_COVERAGE = undefined;
  return { ...e, ...(extra || {}) };
}

test('ENV override of this file (diagnostic only): ADF_ROOT when set', (t) => {
  if (process.env.ADF_ROOT !== undefined) t.diagnostic(`ADF_ROOT=${process.env.ADF_ROOT}`);
});

// ---- PROVENANCE + oracle ------------------------------------------------------------------------------------------
function parseProv(text) {
  const p = { files: new Map() };
  for (const l of text.split('\n')) {
    let m;
    if ((m = /^file=(\S+) lines=(\d+) sha256=([0-9a-f]{64})$/.exec(l))) p.files.set(m[1], { lines: +m[2], sha: m[3] });
    else if ((m = /^(node|v8|platform-arch|flags)=(.+)$/.exec(l)) && !(m[1] in p)) p[m[1]] = m[2];
  }
  return p;
}
const PROV = parseProv(readFileSync(join(RUNDIR, 'PROVENANCE.txt'), 'utf8'));
const buf = (name) => readFileSync(join(RUNDIR, name));

function identityProblems(dir, prov) {
  const bad = [];
  for (const [name, f] of prov.files) {
    let b;
    try { b = readFileSync(join(dir, name)); } catch { bad.push(`${name}: missing`); continue; }
    const sha = createHash('sha256').update(b).digest('hex');
    let nl = 0;
    for (let i = 0; i < b.length; i++) if (b[i] === 10) nl++;
    if (sha !== f.sha) bad.push(`${name}: sha256 ${sha.slice(0, 8)} != ${f.sha.slice(0, 8)}`);
    if (nl !== f.lines) bad.push(`${name}: ${nl} lines != ${f.lines}`);
  }
  for (const n of readdirSync(dir)) if (/\.(out|fd3|rc|err)$/.test(n) && !prov.files.has(n)) bad.push(`${n}: no file= line`);
  return bad;
}

// one run's stdout -> { window: [kinds], g, p, idx: { start, end, gcn } } (GC line = `[<digits>:0x<hex>] ... ms: <kind> <num>`)
const GC_RE = /^\[\d+:0x[0-9a-f]+\]\s+[0-9.]+ ms: (.+?) [0-9]/;
function parseRun(text) {
  const lines = text.split('\n');
  const idx = { start: lines.indexOf('@@LITE-MARK start'), end: lines.indexOf('@@LITE-MARK end'), gcn: lines.indexOf('@@LITE-MARK gcn') };
  const window = [];
  let g = 0, p = 0;
  for (let i = 0; i < idx.gcn; i++) {
    const m = GC_RE.exec(lines[i]);
    if (!m) continue;
    g++;
    if (i > idx.start && i < idx.end) window.push(m[1]);
    if (i > idx.end) p++;
  }
  return { window, g, p, idx, lines };
}
const RUN = (drv, k) => parseRun(buf(`${drv}.run${k}.out`).toString('latin1'));
const COUNT = (drv, k) => buf(`${drv}.run${k}.fd3`).toString('latin1');   // the CAPTURED one-field body; fd 3 gets `N 0\n` (replay-node.sh)
const YOUNG = new Set(['Scavenge', 'Minor Mark-Sweep']);

// edits of one run's stdout (line moves / drops only; no line text is changed)
function moveLine(text, marker, to) { // move the marker line to sit just before line index `to` of the ORIGINAL text
  const lines = text.split('\n');
  const i = lines.indexOf(marker);
  const out = lines.slice();
  out.splice(i, 1);
  out.splice(to > i ? to - 1 : to, 0, marker);
  return Buffer.from(out.join('\n'), 'latin1');
}
function dropLine(text, i) {
  const lines = text.split('\n');
  lines.splice(i, 1);
  return Buffer.from(lines.join('\n'), 'latin1');
}

// ---- staging + root runs ------------------------------------------------------------------------------------------
// entries: [{ drv, k, out? (an edited stdout) } | { drv, k, skip: true }] -> run.1.{out,fd3,rc} ...
function stage(dir, side, driver, entries) {
  const d = join(dir, side);
  mkdirSync(d);
  copyFileSync(join(RUNDIR, driver + '.driver.js'), join(d, 'driver.js'));
  entries.forEach((e, i) => {
    writeFileSync(join(d, `run.${i + 1}.out`), e.out || buf(`${e.drv}.run${e.k}.out`));
    writeFileSync(join(d, `run.${i + 1}.fd3`), buf(`${e.drv}.run${e.k}.fd3`));
    writeFileSync(join(d, `run.${i + 1}.rc`), buf(`${e.drv}.run${e.k}.rc`));
  });
  return join(d, 'driver.js');
}
const runs = (drv, ks) => ks.map((k) => ({ drv, k }));
function runRoot(dir, args, what, extraEnv) {
  const env = cleanEnv({ TMPDIR: dir, ...(extraEnv || {}) });
  const r = capSync('/bin/bash', [ROOT, '--node', REPLAY, '--runs', '3', ...args], { cwd: dir, env, encoding: 'utf8' }, TOOL_CAP, what);
  return { status: r.status, out: r.stdout, err: r.stderr };
}
const verdicts = (out) => out.split('\n').filter((l) => /^VERDICT /.test(l));
const has = (out, line) => out.split('\n').includes(line);

// ---- oracle values (asserted first) -------------------------------------------------------------------------------
const Z = [1, 2, 3].map((k) => RUN('zero', k));
const A = [1, 2, 3].map((k) => RUN('alloc', k));
const YA = A[0].window.length;

test('identity: each fixture file equals its PROVENANCE sha256 + line count, both directions; a one-byte-edited copy is red', () => {
  assert.equal(PROV.files.size, 18, 'PROVENANCE names 18 files');
  assert.deepEqual(identityProblems(RUNDIR, PROV), []);
  withTmp((d) => {
    for (const n of readdirSync(RUNDIR)) if (/\.(out|fd3|rc)$/.test(n)) copyFileSync(join(RUNDIR, n), join(d, n));
    assert.deepEqual(identityProblems(d, PROV), [], 'the plain copy is green');
    const b = readFileSync(join(d, 'alloc.run2.out'));
    b[b.length - 3] = b[b.length - 3] === 0x41 ? 0x42 : 0x41;
    writeFileSync(join(d, 'alloc.run2.out'), b);
    const bad = identityProblems(d, PROV);
    assert.equal(bad.length, 1, bad.join('; '));
    assert.match(bad[0], /^alloc\.run2\.out: sha256 /);
    writeFileSync(join(d, 'extra.out'), 'x\n');
    assert.ok(identityProblems(d, PROV).includes('extra.out: no file= line'));
    rmSync(join(d, 'zero.run3.fd3'));
    assert.ok(identityProblems(d, PROV).includes('zero.run3.fd3: missing'));
  });
});

test('oracle (JS, independent of the tool awk): zero has 0 window GCs, alloc only young ones, the same in 3 runs; each guard count = g; every exit 0', () => {
  for (const k of [1, 2, 3]) {
    for (const [drv, r] of [['zero', Z[k - 1]], ['alloc', A[k - 1]]]) {
      assert.ok(r.idx.start >= 0 && r.idx.start < r.idx.end && r.idx.end < r.idx.gcn, `${drv} run ${k}: markers in order`);
      assert.equal(COUNT(drv, k), `${r.g}\n`, `${drv} run ${k}: the fd-3 count is g`);
      assert.equal(buf(`${drv}.run${k}.rc`).toString('latin1'), '0\n', `${drv} run ${k}: exit 0`);
      assert.ok(r.p >= 1, `${drv} run ${k}: a GC after end (the exit fence)`);
    }
    assert.deepEqual(Z[k - 1].window, [], `zero run ${k}: no GC in the window`);
    assert.ok(A[k - 1].window.length >= 1 && A[k - 1].window.every((x) => YOUNG.has(x)), `alloc run ${k}: young only`);
    assert.deepEqual(A[k - 1].window, A[0].window, `alloc run ${k} = run 1`);
  }
  assert.equal(PROV.flags, '--trace-gc --min-semi-space-size=1 --max-semi-space-size=1 --no-concurrent-recompilation --no-allocation-site-pretenuring');
  // the twins below move a marker past its neighbour GC line: that line must be a young GC (else they read old-gen)
  for (const r of [...Z, ...A]) assert.ok(YOUNG.has(GC_RE.exec(r.lines[r.idx.end + 1])?.[1]), 'the line after end is a young GC line');
});

// src/allocation-diff.sh:1061 / :1064 / :1082 / :1084; header :155-156 (counts line), :160 (`    before=<n> after=<m>  <kind>`)
const kindsOf = (w) => { const m = new Map(); for (const x of w) m.set(x, (m.get(x) || 0) + 1); return [...m].map(([x, n]) => `${x} x${n}`).join(', '); };
const countsLine = (side, rs) => `  ${side}: run 1 young ${rs[0].window.length}${rs[0].window.length ? ` [${kindsOf(rs[0].window)}]` : ''}, old 0 in the window; ` +
  `${rs[0].g} GC line(s) before the fence, ${rs[0].p} after end; young per run ${rs.map((r) => r.window.length).join(',')}`;

test('ZERO: --zero zero -> exit 0, the ZERO line and the oracle counts line; twin: end moved one line down in all 3 runs -> exit 1 NONZERO', () => withTmp((d) => {
  const r = runRoot(d, ['--zero', stage(d, 'a', 'zero', runs('zero', [1, 2, 3]))], 'adfx-zero');
  assert.equal(r.status, 0, r.out + r.err);
  assert.ok(has(r.out, '  ZERO -- no young GC in the window (every run equal to run 1)'), r.out);
  assert.ok(has(r.out, countsLine('driver', Z)), r.out + '\nwant ' + countsLine('driver', Z));
  assert.deepEqual(verdicts(r.out), ['VERDICT ZERO']);
  const tw = [1, 2, 3].map((k) => ({ drv: 'zero', k, out: moveLine(buf(`zero.run${k}.out`).toString('latin1'), '@@LITE-MARK end', Z[k - 1].idx.end + 2) }));
  const t = runRoot(d, ['--zero', stage(d, 'b', 'zero', tw)], 'adfx-zero-twin');
  assert.equal(t.status, 1, t.out + t.err);
  assert.ok(has(t.out, '  NONZERO -- 1 young GC(s) in the window (every run equal to run 1)'), t.out);
  assert.deepEqual(verdicts(t.out), ['VERDICT NONZERO']);
}));

test('NONZERO: --zero alloc -> exit 1, the NONZERO line with the oracle count; twin: start moved to just before end in all 3 runs -> exit 0 ZERO', () => withTmp((d) => {
  const r = runRoot(d, ['--zero', stage(d, 'a', 'alloc', runs('alloc', [1, 2, 3]))], 'adfx-nonzero');
  assert.equal(r.status, 1, r.out + r.err);
  assert.ok(has(r.out, `  NONZERO -- ${YA} young GC(s) in the window (every run equal to run 1)`), r.out);
  assert.ok(has(r.out, countsLine('driver', A)), r.out + '\nwant ' + countsLine('driver', A));
  assert.deepEqual(verdicts(r.out), ['VERDICT NONZERO']);
  const tw = [1, 2, 3].map((k) => ({ drv: 'alloc', k, out: moveLine(buf(`alloc.run${k}.out`).toString('latin1'), '@@LITE-MARK start', A[k - 1].idx.end) }));
  const t = runRoot(d, ['--zero', stage(d, 'b', 'alloc', tw)], 'adfx-nonzero-twin');
  assert.equal(t.status, 0, t.out + t.err);
  assert.deepEqual(verdicts(t.out), ['VERDICT ZERO']);
}));

test('SAME: zero A/A and alloc A/A (AFTER rotated) -> exit 0, the SAME lines; twin: alloc AFTER with end moved one line down in all 3 runs -> exit 1 DIFF by one young GC', () => withTmp((d) => {
  const z = runRoot(d, [stage(d, 'za', 'zero', runs('zero', [1, 2, 3])), stage(d, 'zb', 'zero', runs('zero', [2, 3, 1]))], 'adfx-same-z');
  assert.equal(z.status, 0, z.out + z.err);
  assert.ok(has(z.out, '  SAME -- identical young-GC multiset in the window (before 0 | after 0)'), z.out);
  assert.deepEqual(verdicts(z.out), ['VERDICT SAME']);
  const a = runRoot(d, [stage(d, 'aa', 'alloc', runs('alloc', [1, 2, 3])), stage(d, 'ab', 'alloc', runs('alloc', [3, 1, 2]))], 'adfx-same-a');
  assert.equal(a.status, 0, a.out + a.err);
  assert.ok(has(a.out, `  SAME -- identical young-GC multiset in the window (before ${YA} | after ${YA})`), a.out);
  assert.deepEqual(verdicts(a.out), ['VERDICT SAME']);
  const tw = [1, 2, 3].map((k) => ({ drv: 'alloc', k, out: moveLine(buf(`alloc.run${k}.out`).toString('latin1'), '@@LITE-MARK end', A[k - 1].idx.end + 2) }));
  const nk = GC_RE.exec(A[0].lines[A[0].idx.end + 1])[1];
  const t = runRoot(d, [stage(d, 'ta', 'alloc', runs('alloc', [1, 2, 3])), stage(d, 'tb', 'alloc', tw)], 'adfx-same-twin');
  assert.equal(t.status, 1, t.out + t.err);
  assert.ok(has(t.out, `  DIFF -- young-GC multiset in the window differs (before ${YA} | after ${YA + 1})`), t.out);
  if (A[0].window.every((x) => x === nk)) assert.ok(has(t.out, `    before=${YA} after=${YA + 1}  ${nk}`), t.out);
  assert.deepEqual(verdicts(t.out), ['VERDICT DIFF']);
}));

test('DIFF: zero vs alloc -> exit 1, the DIFF line and one before= / after= line per oracle kind; twin: AFTER start moved to just before end -> exit 0 SAME', () => withTmp((d) => {
  const r = runRoot(d, [stage(d, 'a', 'zero', runs('zero', [1, 2, 3])), stage(d, 'b', 'alloc', runs('alloc', [1, 2, 3]))], 'adfx-diff');
  assert.equal(r.status, 1, r.out + r.err);
  assert.ok(has(r.out, `  DIFF -- young-GC multiset in the window differs (before 0 | after ${YA})`), r.out);
  const m = new Map(); for (const x of A[0].window) m.set(x, (m.get(x) || 0) + 1);
  for (const [x, n] of m) assert.ok(has(r.out, `    before=0 after=${n}  ${x}`), r.out);
  assert.ok(has(r.out, countsLine('before', Z)) && has(r.out, countsLine('after', A)), r.out);
  assert.deepEqual(verdicts(r.out), ['VERDICT DIFF']);
  // header :155 names the node: `allocation-diff  node <ver>  <abs node>  (...)`
  assert.ok(r.out.split('\n')[0].startsWith(`allocation-diff  node ${PROV.node}  ${REPLAY}  (`), r.out.split('\n')[0]);
  const tw = [1, 2, 3].map((k) => ({ drv: 'alloc', k, out: moveLine(buf(`alloc.run${k}.out`).toString('latin1'), '@@LITE-MARK start', A[k - 1].idx.end) }));
  const t = runRoot(d, [stage(d, 'c', 'zero', runs('zero', [1, 2, 3])), stage(d, 'e', 'alloc', tw)], 'adfx-diff-twin');
  assert.equal(t.status, 0, t.out + t.err);
  assert.ok(has(t.out, '  SAME -- identical young-GC multiset in the window (before 0 | after 0)'), t.out);
}));

test('NO-VERDICT: one in-window GC line dropped from AFTER run 1 -> exit 2, trace lost 1 GC line (guard count g, trace g-1) (src/allocation-diff.sh:325)', () => withTmp((d) => {
  const e = [{ drv: 'alloc', k: 1, out: dropLine(buf('alloc.run1.out').toString('latin1'), A[0].idx.start + 1) }, ...runs('alloc', [2, 3])];
  const r = runRoot(d, [stage(d, 'a', 'zero', runs('zero', [1, 2, 3])), stage(d, 'b', 'alloc', e)], 'adfx-lost');
  assert.equal(r.status, 2, r.out + r.err);
  assert.ok(has(r.out, `  NO-VERDICT -- after: trace lost 1 GC line in run 1 (guard count ${A[0].g}, trace ${A[0].g - 1})`), r.out);
  assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT']);
}));

test('NO-VERDICT: --zero staged [zero1, alloc1, zero2] -> exit 2, null control: run 2 differs from run 1 (--zero: ...) (src/allocation-diff.sh:341)', () => withTmp((d) => {
  const r = runRoot(d, ['--zero', stage(d, 'a', 'zero', [{ drv: 'zero', k: 1 }, { drv: 'alloc', k: 1 }, { drv: 'zero', k: 2 }])], 'adfx-nc');
  assert.equal(r.status, 2, r.out + r.err);
  assert.ok(has(r.out, `  NO-VERDICT -- driver: null control: run 2 differs from run 1 (--zero: run 1 young 0 | run 2 young ${YA})`), r.out);
  assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT']);
}));

test('spawn count: a --runs 3 diff = 8 replay calls -- --version, --v8-options, then 6 driver argvs (PROVENANCE flags=, --require <abs>/gcn.cjs, ./driver.js)', () => withTmp((d) => {
  const calls = join(d, 'calls');
  const r = runRoot(d, [stage(d, 'a', 'zero', runs('zero', [1, 2, 3])), stage(d, 'b', 'alloc', runs('alloc', [1, 2, 3]))], 'adfx-calls', { ADF_CALLS: calls });
  assert.equal(r.status, 1, r.out + r.err);
  const c = readFileSync(calls, 'utf8').split('\n').filter(Boolean);
  assert.equal(c.length, 8, c.join('\n'));
  assert.deepEqual(c.slice(0, 2), ['--version', '--v8-options']);
  for (const l of c.slice(2)) assert.match(l, new RegExp(`^${PROV.flags} --require /\\S+/gcn\\.cjs \\./driver\\.js$`), l);
}));

// ---- the replay node fails closed -----------------------------------------------------------------------------------
function replay(cwd, args, env, fd3) {
  const r = capSync('/bin/bash', [REPLAY, ...args], { cwd, env: cleanEnv(env), encoding: 'utf8', stdio: fd3 ? ['ignore', 'pipe', 'pipe', 'pipe'] : ['ignore', 'pipe', 'pipe'] }, 60000, 'adfx-replay');
  return { status: r.status, out: r.stdout, err: r.stderr, fd3: r.output && r.output[3] };
}
test('replay node: exit 9 with a named stderr line on every argv it must not answer (fd 3 closed included); exit 7 on a leaked env var', () => withTmp((d) => {
  const side = join(d, 's');
  stage(d, 's', 'zero', runs('zero', [1]));
  const gcn = join(d, 'gcn.cjs');
  writeFileSync(gcn, '\n');
  const fl = PROV.flags.split(' ');
  const rows = [
    [[], /^replay-node: no arguments/],
    [['--version', 'x'], /^replay-node: --version takes no other argument/],
    [['--v8-options', 'x'], /^replay-node: --v8-options takes no other argument/],
    [['-p', 'process.version'], /^replay-node: eval \/ print is not a driver run/],
    [['--expose-gc', ...fl, '--require', gcn, './driver.js'], /^replay-node: not the root's driver-run argv/],
    [[...fl, './driver.js'], /^replay-node: not the root's driver-run argv/],
    [[...fl, '--require', 'gcn.cjs', './driver.js'], /^replay-node: --require is not an absolute <dir>\/gcn\.cjs/],
    [[...fl, '--require', join(d, 'no', 'gcn.cjs'), './driver.js'], /^replay-node: no guard preload /],
    [[...fl, '--require', gcn, 'driver.js'], /^replay-node: the driver is not \.\/<file>/],
  ];
  for (const [args, re] of rows) {
    const r = replay(side, args, undefined, true);
    assert.equal(r.status, 9, `${args.join(' ')}: ${r.status} ${r.err}`);
    assert.match(r.err, re, args.join(' '));
  }
  const good = [...fl, '--require', gcn, './driver.js'];
  const c = replay(side, good);
  assert.equal(c.status, 9, 'fd 3 closed');
  assert.match(c.err, /^replay-node: fd 3 \(the guard count\) is not open/);
  const ok = replay(side, good, undefined, true); // counter -> 1: the staged run 1 played back
  assert.equal(ok.status, 0, ok.err);
  assert.equal(ok.out, buf('zero.run1.out').toString('utf8'));
  assert.equal(COUNT('zero', 1), `${Z[0].g}\n`, 'the staged fixture is the one-field form');
  assert.equal(String(ok.fd3), `${Z[0].g} 0\n`, 'S1-DELTA: the replay hands it to the root as `N 0\\n`');
  const r2 = replay(side, good, undefined, true);
  assert.equal(r2.status, 9);
  assert.match(r2.err, /^replay-node: no staged \.\/run\.2\.out/);
  for (const k of ['NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS']) {
    const r = replay(side, ['--version'], { [k]: '' });
    assert.equal(r.status, 7, k);
    assert.equal(r.out, 'env leaked\n', k);
  }
  const v = replay(side, ['--version']);
  assert.deepEqual([v.status, v.out], [0, `${PROV.node}\n`]);
}));

// S1-DELTA (replay-node.sh header): only a whole-file canonical one-field count is converted; every other body is passed
// through unchanged, so the replay never repairs a malformed count
const S1_REPLAY = [['0\n', '0 0\n'], ['7\n', '7 0\n'], ['123456789\n', '123456789 0\n'],
  ['', ''], ['7', '7'], ['7 0\n', '7 0\n'], ['7 NV\n', '7 NV\n'], ['07\n', '07\n'], ['-7\n', '-7\n'], [' 7\n', ' 7\n'],
  ['1234567890\n', '1234567890\n'], ['7\n\n', '7\n\n'], ['7\r\n', '7\r\n'], ['7\n\0', '7\n\0'], ['\x007\n', '\x007\n'], ['7\x00\n', '7\x00\n']];
test(`replay node S1-DELTA: a staged one-field N\\n reaches fd 3 as N 0\\n (3 bodies); ${S1_REPLAY.length - 3} other bodies pass through byte for byte`, () => withTmp((d) => {
  const gcn = join(d, 'gcn.cjs');
  writeFileSync(gcn, '\n');
  const good = [...PROV.flags.split(' '), '--require', gcn, './driver.js'];
  S1_REPLAY.forEach(([body, want], i) => {
    const side = join(d, `s${i}`);
    stage(d, `s${i}`, 'zero', runs('zero', [1]));
    writeFileSync(join(side, 'run.1.fd3'), Buffer.from(body, 'latin1'));
    const r = replay(side, good, undefined, true);
    assert.equal(r.status, 0, `${JSON.stringify(body)}: ${r.status} ${r.err}`);
    assert.equal(r.err, '', JSON.stringify(body));
    assert.equal(String(r.fd3), want, JSON.stringify(body));
  });
}));

test('replay node S1-DELTA through the root: --zero zero with run 2 staged as `g\\r\\n` (passed through) -> exit 2, NO-VERDICT no guard count in run 2 (src/allocation-diff.sh header "no guard count")', () => withTmp((d) => {
  const drv = stage(d, 'a', 'zero', runs('zero', [1, 2, 3]));
  writeFileSync(join(d, 'a', 'run.2.fd3'), `${Z[1].g}\r\n`);
  const r = runRoot(d, ['--zero', drv], 'adfx-s1-cr');
  assert.equal(r.status, 2, r.out + r.err);
  assert.ok(has(r.out, '  NO-VERDICT -- driver: no guard count in run 2'), r.out);
  assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT']);
}));

test('replay fail-closed through the root: AFTER staged with run 1 only -> the replay exits 9 on run 2, the root reads NO-VERDICT (driver exited 9 in run 2), never a verdict', () => withTmp((d) => {
  const r = runRoot(d, [stage(d, 'a', 'zero', runs('zero', [1, 2, 3])), stage(d, 'b', 'alloc', runs('alloc', [1]))], 'adfx-missing');
  assert.equal(r.status, 2, r.out + r.err);
  assert.ok(has(r.out, '  NO-VERDICT -- after: driver exited 9 in run 2'), r.out); // src/allocation-diff.sh:306
  assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT']);
}));

test('retention: no adfx- dir is left in os.tmpdir() by this file', () => {
  assert.ok(MADE.length > 0, 'withTmp ran'); assert.deepEqual(MADE.filter((p) => existsSync(p)), []);
});
