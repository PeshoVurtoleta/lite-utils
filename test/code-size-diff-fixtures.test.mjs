// test/code-size-diff-fixtures.test.mjs -- the S-9 real-trace fixtures (csd-130h G4-B2; PLAN G4 TASK 5, ASSERTIONS 6-8).
// The 18 run logs of test/fixtures/code-size-diff/node-26.8.2/ are excerpts of REAL node v26.8.2 --log-code traces (the
// excerpt rule: README.md there; the script source text and the position fields are emptied). Here they are replayed through
// the BUILT root ../code-size-diff.sh with `--node test/fixtures/code-size-diff/replay-node.sh`: no real node
// spawn. The replay node answers exactly the root's spawns (the 3-field -p probe, --v8-options, the trace runs).
// A staged side dir holds drv.mjs, run.<k>.log (the log of the k-th trace run) and run.<k>.src (the fixture name the log
// came from: the replay node reads that fixture's own capdir from PROVENANCE.txt and rewrites it to `pwd -P`).
// ORACLE: a JS parse of the fixture logs (independent of the tool's awk) -- the natFn / medFn code-creation records with
// the `'` stripped from the tier marker -- gives every size asserted here (S_c, S_d, the ignition sizes). The reason /
// line TEXTS are copied from src/code-size-diff.sh (the frozen G2-B2 texts), each with its src line, never from output.
// Rows: A6 identity (+ one-byte twin), oracle, A7 (a)..(h) (+ extras c2, e2), A8 (spawn count, env leak, fail-closed
// replay node, replay --version / exit-8 arms / --v8-options + NODE_V8_COVERAGE / empty-capdir awk refusal (FILLER
// 194 + 208), PROBE_ENV mutant, retention), M3 oracle (the captured location-less records) and M3 (NO-VERDICT on
// them). Every must-fail row has a twin: an edited log, or a mutated copy of the root (or of the replay node:
// CSDF_REPLAY). CSDF_ROOT=<path> points the rows at another root: the revert checks of the report run the file
// that way.
// Spawns: capSync only, TOOL_CAP 300000 ms per root run. cwd and TMPDIR are private `csdf-` dirs, removed in `finally`.
// Env: NODE, NODE_OPTIONS, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS and the editor variables are dropped;
// NODE_V8_COVERAGE = undefined (node re-adds a deleted key).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, readFileSync, readdirSync, mkdirSync, writeFileSync, copyFileSync, rmSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.CSDF_ROOT || join(HERE, '..', 'code-size-diff.sh');
const FX = join(HERE, 'fixtures', 'code-size-diff');
const LOGDIR = join(FX, 'node-26.8.2');
const LIVE = join(FX, 'live');
const REPLAY = process.env.CSDF_REPLAY || join(FX, 'replay-node.sh'); // CSDF_REPLAY: a mutated replay copy (revert checks)
const TOOL_CAP = 300000;
const PREFIX = 'csdf-';
const DIRS_AT_START = new Set(readdirSync(tmpdir()).filter((n) => n.startsWith(PREFIX)));

function mkTmp() { return mkdtempSync(join(tmpdir(), PREFIX)); }
function withTmp(fn) {
  const d = mkTmp();
  try { return fn(d); } finally { rmSync(d, { recursive: true, force: true }); }
}
function cleanEnv(extra) {
  const e = { ...process.env };
  for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'GIT_EDITOR', 'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL']) delete e[k];
  e.NODE_V8_COVERAGE = undefined;
  return { ...e, ...(extra || {}) };
}

// FILLER 196: a stray override is visible in the spec output (one diagnostic line per set variable)
test('ENV overrides of this file (diagnostic only): CSDF_ROOT / CSDF_REPLAY when set', (t) => {
  for (const k of ['CSDF_ROOT', 'CSDF_REPLAY']) {
    if (process.env[k] !== undefined) t.diagnostic(`${k}=${process.env[k]}`);
  }
});

// ---- PROVENANCE + oracle ------------------------------------------------------------------------------------------
function parseProv(text) {
  const p = { files: new Map() };
  for (const l of text.split('\n')) {
    let m;
    if ((m = /^file=(\S+) lines=(\d+) sha256=([0-9a-f]{64}) capdir=(\S+)$/.exec(l))) p.files.set(m[1], { lines: +m[2], sha: m[3], capdir: m[4] });
    else if ((m = /^(node|v8|platform-arch)=(.+)$/.exec(l)) && !(m[1] in p)) p[m[1]] = m[2];
  }
  return p;
}
const PROV = parseProv(readFileSync(join(LOGDIR, 'PROVENANCE.txt'), 'utf8'));
const logBuf = (name) => readFileSync(join(LOGDIR, name));

// problems of a dir of logs against a PROVENANCE: [] = identical (both directions: file= line -> file, *.log -> file= line)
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
  for (const n of readdirSync(dir)) if (n.endsWith('.log') && !prov.files.has(n)) bad.push(`${n}: no file= line`);
  return bad;
}

// records of function `fn` of the driver script: [{ line (1-based), kind, size, tier, marker, loc }] in log order.
// code-creation,JS,<kind>,<ts>,<addr>,<size>,<name script:l:c>,<sfi>,<marker>; tier from the marker with ' stripped.
const TIER = { '~': 'ignition', '^': 'sparkplug', '+': 'maglev', '*': 'turbo', 'o+': 'maglev-osr', 'o*': 'turbo-osr' };
function recordsOf(text, fn) {
  const out = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('code-creation,JS,')) continue;
    const f = lines[i].split(',');
    if (f.length !== 9 || !f[6].startsWith(fn + ' ') || !f[6].includes('/drv.mjs:')) continue;
    out.push({ line: i + 1, kind: f[2], size: +f[5], marker: f[8], tier: TIER[f[8].replace(/'/g, '')], loc: f[6].slice(f[6].lastIndexOf('/drv.mjs:') + 9) });
  }
  return out;
}
const sizesOf = (name, fn, tier) => recordsOf(logBuf(name).toString('latin1'), fn).filter((r) => r.tier === tier).map((r) => r.size);

// the $3 kind of the first JS code-creation record whose marker is in `markers` (any function)
function firstKind(buf, markers) {
  for (const l of buf.toString('latin1').split('\n')) {
    if (!l.startsWith('code-creation,JS,')) continue;
    const f = l.split(',');
    if (f.length === 9 && markers.includes(f[8])) return f[2];
  }
  return null;
}

// edit exactly one record of the log text: the (fn, marker) record -> newMarker and/or size + dSize; returns { text, edits, rec }
function editLog(buf, fn, marker, { newMarker, dSize } = {}) {
  const lines = buf.toString('latin1').split('\n');
  let edits = 0, rec = null;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('code-creation,JS,')) continue;
    const f = lines[i].split(',');
    if (f.length !== 9 || !f[6].startsWith(fn + ' ') || !f[6].includes('/drv.mjs:') || f[8] !== marker) continue;
    rec = { line: i + 1, kind: f[2] };
    if (newMarker !== undefined) f[8] = newMarker;
    if (dSize !== undefined) f[5] = String(+f[5] + dSize);
    lines[i] = f.join(',');
    edits++;
  }
  return { text: Buffer.from(lines.join('\n'), 'latin1'), edits, rec };
}

// ---- staging + root runs ------------------------------------------------------------------------------------------
// entries: [{ name (the fixture the log came from), buf? (an edited copy; default: the fixture itself) }] -> run.1.log ...
function stage(dir, side, driver, entries) {
  const d = join(dir, side);
  mkdirSync(d);
  copyFileSync(join(LIVE, driver + '.mjs'), join(d, 'drv.mjs'));
  entries.forEach((e, i) => {
    writeFileSync(join(d, `run.${i + 1}.log`), e.buf || logBuf(e.name));
    writeFileSync(join(d, `run.${i + 1}.src`), e.name + '\n');
  });
  return join(d, 'drv.mjs');
}
const runs = (drv, ks) => ks.map((k) => ({ name: `${drv}.run${k}.log` }));
function runRoot(dir, args, what, extraEnv, root) {
  const env = cleanEnv({ TMPDIR: dir, ...(extraEnv || {}) });
  const r = capSync('/bin/bash', [root || ROOT, '--node', REPLAY, '--runs', '3', '--out', join(dir, 'O'), ...args], { cwd: dir, env, encoding: 'utf8' }, TOOL_CAP, what);
  return { status: r.status, out: r.stdout, err: r.stderr };
}
const TF = ['--fn', 'natFn', '--v8-flags', '--allow-natives-syntax'];
const SP = ['--fn', 'medFn', '--tiers', 'sparkplug', '--v8-flags', '--allow-natives-syntax --no-baseline-batch-compilation'];
const verdicts = (out) => out.split('\n').filter((l) => /^VERDICT /.test(l));
const lineOf = (out, re) => out.split('\n').filter((l) => re.test(l));

// ---- oracle values (asserted first) ---------------------------------------------------------------------------
const CTRL_TURBO = [1, 2, 3].map((k) => sizesOf(`tf-ctrl.run${k}.log`, 'natFn', 'turbo'));
const DIFF_TURBO = [1, 2, 3].map((k) => sizesOf(`tf-diff.run${k}.log`, 'natFn', 'turbo'));
const S_c = CTRL_TURBO[0][0];
const S_d = DIFF_TURBO[0][0];
const IGN_c = sizesOf('tf-ctrl.run1.log', 'natFn', 'ignition')[0];
const IGN_d = sizesOf('tf-diff.run1.log', 'natFn', 'ignition')[0];
const LOC = recordsOf(logBuf('tf-ctrl.run1.log').toString('latin1'), 'natFn').find((r) => r.tier === 'turbo').loc;

test('A6 identity: each fixture log equals its PROVENANCE sha256 + line count, both directions; a one-byte-edited copy is red', () => {
  assert.equal(PROV.files.size, 18, 'PROVENANCE names 18 logs');
  assert.deepEqual(identityProblems(LOGDIR, PROV), []);
  withTmp((d) => {
    for (const n of readdirSync(LOGDIR)) if (n.endsWith('.log')) copyFileSync(join(LOGDIR, n), join(d, n));
    assert.deepEqual(identityProblems(d, PROV), [], 'the plain copy is green');
    const b = readFileSync(join(d, 'tf-ctrl.run1.log'));
    b[b.length - 2] = b[b.length - 2] === 0x41 ? 0x42 : 0x41; // one byte, the line count is unchanged
    writeFileSync(join(d, 'tf-ctrl.run1.log'), b);
    const bad = identityProblems(d, PROV);
    assert.equal(bad.length, 1, 'exactly the edited file is red: ' + bad.join('; '));
    assert.match(bad[0], /^tf-ctrl\.run1\.log: sha256 /);
    writeFileSync(join(d, 'extra.log'), 'x\n');
    assert.ok(identityProblems(d, PROV).some((p) => p === 'extra.log: no file= line'), 'a log with no file= line is red');
    rmSync(join(d, 'mg-diff.run3.log'));
    assert.ok(identityProblems(d, PROV).some((p) => p === 'mg-diff.run3.log: missing'), 'a file= line with no file is red');
  });
});

test('oracle (JS, independent of the tool awk): natFn turbo size S_c != S_d, the same in all 3 runs of each driver', () => {
  for (const k of [0, 1, 2]) {
    assert.equal(CTRL_TURBO[k].length, 1, `tf-ctrl run ${k + 1}: exactly one natFn turbo record`);
    assert.equal(DIFF_TURBO[k].length, 1, `tf-diff run ${k + 1}: exactly one natFn turbo record`);
  }
  assert.ok(Number.isInteger(S_c) && S_c > 0 && Number.isInteger(S_d) && S_d > 0);
  assert.notEqual(S_c, S_d);
  assert.deepEqual(CTRL_TURBO, [[S_c], [S_c], [S_c]], 'S_c is the same in 3 runs');
  assert.deepEqual(DIFF_TURBO, [[S_d], [S_d], [S_d]], 'S_d is the same in 3 runs');
  // the marker on v26 reads *' (A11 (3)); stripped it is the turbo tier
  assert.equal(recordsOf(logBuf('tf-ctrl.run1.log').toString('latin1'), 'natFn').find((r) => r.tier === 'turbo').marker, "*'");
});

test('A7 (a): tf-ctrl A/A, AFTER staged in rotated order run2, run3, run1 -> exit 0, exactly one VERDICT SAME', () => withTmp((d) => {
  const a = stage(d, 'a', 'tf-ctrl', runs('tf-ctrl', [1, 2, 3]));
  const b = stage(d, 'b', 'tf-ctrl', runs('tf-ctrl', [2, 3, 1]));
  const r = runRoot(d, [...TF, a, b], 'A7a');
  assert.equal(r.status, 0, r.out + r.err);
  assert.deepEqual(verdicts(r.out), ['VERDICT SAME']);
  // src judge_pair: `  $ent: SAME -- identical code-size multiset in [$jt]` and `    $b not reached on either side`
  assert.deepEqual(lineOf(r.out, /natFn: SAME/), ['  natFn: SAME -- identical code-size multiset in [turbo]']);
  assert.deepEqual(lineOf(r.out, /not reached/), ['    maglev not reached on either side']);
}));

test('A7 (b): tf-ctrl vs tf-diff -> exit 1, VERDICT DIFF, the diff lines name natFn turbo S_c and S_d', () => withTmp((d) => {
  const a = stage(d, 'a', 'tf-ctrl', runs('tf-ctrl', [1, 2, 3]));
  const b = stage(d, 'b', 'tf-diff', runs('tf-diff', [1, 2, 3]));
  const r = runRoot(d, [...TF, a, b], 'A7b');
  assert.equal(r.status, 1, r.out + r.err);
  assert.deepEqual(verdicts(r.out), ['VERDICT DIFF']);
  assert.deepEqual(lineOf(r.out, /natFn: DIFF/), ['  natFn: DIFF -- code-size multiset differs in [turbo]']); // src judge_pair
  // MSDIFF lines (src A10 form `  before=1 after=0  despawn  turbo  2044B`), sorted by tier then size
  assert.deepEqual(lineOf(r.out, /^ {2}before=/), [`  before=1 after=0  natFn  turbo  ${S_c}B`, `  before=0 after=1  natFn  turbo  ${S_d}B`]);
  // the not-selected ignition multiset differs too (oracle: IGN_c != IGN_d): the note line, verdict unchanged
  assert.notEqual(IGN_c, IGN_d);
  assert.deepEqual(lineOf(r.out, /note:/), ['    note: ignition differs (not selected; verdict unchanged)']);
}));

test('A7 (c): BEFORE runs [ctrl1, diff1, ctrl1] -> exit 2, the null-control reason names natFn, turbo, S_c, S_d', () => withTmp((d) => {
  const a = stage(d, 'a', 'tf-ctrl', [{ name: 'tf-ctrl.run1.log' }, { name: 'tf-diff.run1.log' }, { name: 'tf-ctrl.run1.log' }]);
  const b = stage(d, 'b', 'tf-ctrl', runs('tf-ctrl', [1, 2, 3]));
  const r = runRoot(d, [...TF, a, b], 'A7c');
  assert.equal(r.status, 2, r.out + r.err);
  assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT']);
  // src side_check: `null control: run $k differs from run 1 ($b: run 1 $sz1 | run $k $szk; $n record(s) differ, first: ...)$tail`;
  // none of natFn's selected tiers (turbo,maglev) repeats here (maglev is not reached): the tail is `; no selected tier repeated`
  // (src line 530); the `first:` record is the lowest sort -k3 line: run 1 x1 | run 2 x0  turbo  <S_c>B  <npath>:<l:c>
  assert.deepEqual(lineOf(r.out, /NO-VERDICT --/), [
    `  natFn: NO-VERDICT -- before: null control: run 2 differs from run 1 (turbo: run 1 ${S_c}B | run 2 ${S_d}B; 2 record(s) differ, first: run 1 x1 | run 2 x0  turbo  ${S_c}B  <driver>:${LOC}); no selected tier repeated`,
  ]);
}));

test('A7 (c2): one turbo size drifts, sparkplug and maglev repeat -> the reason carries the `tiers that repeated: ... (try --tiers ...)` hint', () => withTmp((d) => {
  // sp-ctrl medFn: oracle sizes (JS) -- sparkplug S_sp, maglev S_mg repeat in all runs; turbo is +1 in the 2nd BEFORE log only
  const S_t = sizesOf('sp-ctrl.run1.log', 'medFn', 'turbo');
  assert.equal(S_t.length, 1);
  const e = editLog(logBuf('sp-ctrl.run2.log'), 'medFn', "*'", { dSize: 1 });
  assert.equal(e.edits, 1, 'exactly one record edited');
  const a = stage(d, 'a', 'sp-ctrl', [{ name: 'sp-ctrl.run1.log' }, { name: 'sp-ctrl.run2.log', buf: e.text }, { name: 'sp-ctrl.run3.log' }]);
  const b = stage(d, 'b', 'sp-ctrl', runs('sp-ctrl', [1, 2, 3]));
  const r = runRoot(d, ['--fn', 'medFn', '--tiers', 'turbo,maglev,sparkplug', '--v8-flags', '--allow-natives-syntax --no-baseline-batch-compilation', a, b], 'A7c2');
  assert.equal(r.status, 2, r.out + r.err);
  const sp = recordsOf(logBuf('sp-ctrl.run1.log').toString('latin1'), 'medFn');
  const loc = sp.find((x) => x.tier === 'turbo').loc;
  // src line 530: `tiers that repeated: $rep (try --tiers $rep)`, $rep in --tiers order (turbo drifts, so maglev,sparkplug)
  assert.deepEqual(lineOf(r.out, /NO-VERDICT --/), [
    `  medFn: NO-VERDICT -- before: null control: run 2 differs from run 1 (turbo: run 1 ${S_t[0]}B | run 2 ${S_t[0] + 1}B; 2 record(s) differ, first: run 1 x1 | run 2 x0  turbo  ${S_t[0]}B  <driver>:${loc}); tiers that repeated: maglev,sparkplug (try --tiers maglev,sparkplug)`,
  ]);
}));

test('A7 (d): natFn *\' record edited to +\' (marker only, $3 kept) once in one AFTER log -> exit 2, the X reason (kind conflict)', () => withTmp((d) => {
  const e = editLog(logBuf('tf-ctrl.run2.log'), 'natFn', "*'", { newMarker: "+'" });
  assert.equal(e.edits, 1, 'exactly one record edited');
  const a = stage(d, 'a', 'tf-ctrl', runs('tf-ctrl', [1, 2, 3]));
  const b = stage(d, 'b', 'tf-ctrl', [{ name: 'tf-ctrl.run1.log' }, { name: 'tf-ctrl.run2.log', buf: e.text }, { name: 'tf-ctrl.run3.log' }]);
  const r = runRoot(d, [...TF, a, b], 'A7d');
  assert.equal(r.status, 2, r.out + r.err);
  assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT']);
  // src side_check: `unreadable code log in run $k: $x`; the awk failx text (src line 303) `tier-marker/CodeKind conflict: $bt seen
  // with kinds $old and $knum` at the edited record's log line (XL = NR): the log already holds real maglev records (kind
  // K_mg, oracle: the first +/+' record of the log), the edited record keeps its turbo kind in $3
  const kmg = firstKind(logBuf('tf-ctrl.run2.log'), ['+', "+'"]);
  assert.notEqual(kmg, e.rec.kind, 'the premise: maglev and turbo have different kinds in the log');
  assert.deepEqual(lineOf(r.out, /NO-VERDICT --/), [
    `  natFn: NO-VERDICT -- after: unreadable code log in run 2: tier-marker/CodeKind conflict: maglev seen with kinds ${kmg} and ${e.rec.kind} at log line ${e.rec.line}`,
  ]);
}));

test('A7 (e): natFn size +1 exactly once in each of the 3 AFTER logs of the A/A pair -> exit 1 ((a)\'s must-fail control)', () => withTmp((d) => {
  const es = [1, 2, 3].map((k) => editLog(logBuf(`tf-ctrl.run${k}.log`), 'natFn', "*'", { dSize: 1 }));
  for (const e of es) assert.equal(e.edits, 1, 'exactly one record edited per log');
  const a = stage(d, 'a', 'tf-ctrl', runs('tf-ctrl', [1, 2, 3]));
  const b = stage(d, 'b', 'tf-ctrl', es.map((e, i) => ({ name: `tf-ctrl.run${i + 1}.log`, buf: e.text })));
  const r = runRoot(d, [...TF, a, b], 'A7e');
  assert.equal(r.status, 1, r.out + r.err);
  assert.deepEqual(verdicts(r.out), ['VERDICT DIFF']);
  assert.deepEqual(lineOf(r.out, /^ {2}before=/), [`  before=1 after=0  natFn  turbo  ${S_c}B`, `  before=0 after=1  natFn  turbo  ${S_c + 1}B`]);
}));

test('A7 (e2): natFn size +1 once in ONE AFTER log only -> the side null control fires, exit 2 (never a quiet SAME or DIFF)', () => withTmp((d) => {
  const e = editLog(logBuf('tf-ctrl.run1.log'), 'natFn', "*'", { dSize: 1 });
  assert.equal(e.edits, 1);
  const a = stage(d, 'a', 'tf-ctrl', runs('tf-ctrl', [1, 2, 3]));
  const b = stage(d, 'b', 'tf-ctrl', [{ name: 'tf-ctrl.run1.log', buf: e.text }, { name: 'tf-ctrl.run2.log' }, { name: 'tf-ctrl.run3.log' }]);
  const r = runRoot(d, [...TF, a, b], 'A7e2');
  assert.equal(r.status, 2, r.out + r.err);
  assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT']);
  assert.deepEqual(lineOf(r.out, /NO-VERDICT --/), [
    `  natFn: NO-VERDICT -- after: null control: run 2 differs from run 1 (turbo: run 1 ${S_c + 1}B | run 2 ${S_c}B; 2 record(s) differ, first: run 1 x0 | run 2 x1  turbo  ${S_c}B  <driver>:${LOC}); no selected tier repeated`, // sort -k3: the smaller size first
  ]);
}));

test('A7 (f): --report on tf-ctrl -> exit 0 VERDICT OK, header names node / v8 / platform-arch from PROVENANCE, REPORTED turbo = S_c', () => withTmp((d) => {
  const a = stage(d, 'a', 'tf-ctrl', runs('tf-ctrl', [1, 2, 3]));
  const r = runRoot(d, ['--report', ...TF, a], 'A7f');
  assert.equal(r.status, 0, r.out + r.err);
  assert.deepEqual(verdicts(r.out), ['VERDICT OK']);
  // src header: `code-size-diff  node $GOT_VER  v8 $GOT_V8  platform $GOT_PA  $NODE_RES  (NODE_OPTIONS, ... stripped)`
  const head = r.out.split('\n')[0];
  assert.ok(head.startsWith(`code-size-diff  node ${PROV.node}  v8 ${PROV.v8}  platform ${PROV['platform-arch']}  `), head);
  assert.ok(head.endsWith('(NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)'), head);
  assert.deepEqual(lineOf(r.out, /natFn: OK/), ['  natFn: OK -- measured in [turbo]']); // src judge_one
  assert.deepEqual(lineOf(r.out, /REPORTED all tiers/), [`    REPORTED all tiers: ignition=${IGN_c}B  turbo=${S_c}B`]);
}));

test('A7 (g): sp pair, --tiers sparkplug -> ctrl vs diff exit 1, A/A (rotated) exit 0', () => withTmp((d) => {
  const sc = sizesOf('sp-ctrl.run1.log', 'medFn', 'sparkplug');
  const sd = sizesOf('sp-diff.run1.log', 'medFn', 'sparkplug');
  assert.equal(sc.length, 1); assert.equal(sd.length, 1); assert.notEqual(sc[0], sd[0]);
  const a = stage(d, 'a', 'sp-ctrl', runs('sp-ctrl', [1, 2, 3]));
  const b = stage(d, 'b', 'sp-diff', runs('sp-diff', [1, 2, 3]));
  const r = runRoot(d, [...SP, a, b], 'A7g diff');
  assert.equal(r.status, 1, r.out + r.err);
  assert.deepEqual(verdicts(r.out), ['VERDICT DIFF']);
  assert.deepEqual(lineOf(r.out, /^ {2}before=/), [`  before=1 after=0  medFn  sparkplug  ${sc[0]}B`, `  before=0 after=1  medFn  sparkplug  ${sd[0]}B`]);
  rmSync(join(d, 'O'), { recursive: true, force: true });
  // fresh side dirs: the replay node's per-dir counter ./.n continues in a used dir
  const a2 = stage(d, 'a2', 'sp-ctrl', runs('sp-ctrl', [1, 2, 3]));
  const c = stage(d, 'c', 'sp-ctrl', runs('sp-ctrl', [2, 3, 1]));
  const r2 = runRoot(d, [...SP, a2, c], 'A7g same');
  assert.equal(r2.status, 0, r2.out + r2.err);
  assert.deepEqual(verdicts(r2.out), ['VERDICT SAME']);
}));

// A7 (h) (icsd-names C5): V8 writes a code-source-info row right after every JS code-creation row. Without those rows no target
// record can be tied to its script. Oracle: the first natFn row of the edited run 1 log (JS); src failx MISS names the row after it.
test('A7 (h): every code-source-info row dropped from the 3 AFTER logs of the A/A pair -> exit 2, the reason names the row after the first natFn record', () => withTmp((d) => {
  const es = [1, 2, 3].map((k) => {
    const all = logBuf(`tf-ctrl.run${k}.log`).toString('latin1').split('\n');
    const kept = all.filter((l) => !l.startsWith('code-source-info,'));
    assert.ok(all.length - kept.length > 0, `run ${k}: code-source-info rows dropped`);
    return kept;
  });
  const L = recordsOf(es[0].join('\n'), 'natFn')[0].line;
  assert.match(es[0][L], /^code-creation,/, 'the premise: the row after the first natFn record is a code-creation row');
  const a = stage(d, 'a', 'tf-ctrl', runs('tf-ctrl', [1, 2, 3]));
  const b = stage(d, 'b', 'tf-ctrl', es.map((ls, i) => ({ name: `tf-ctrl.run${i + 1}.log`, buf: Buffer.from(ls.join('\n'), 'latin1') })));
  const r = runRoot(d, [...TF, a, b], 'A7h');
  assert.equal(r.status, 2, r.out + r.err);
  assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT']);
  const nat = lineOf(r.out, /NO-VERDICT --/);
  assert.equal(nat.length, 1, r.out);
  assert.match(nat[0], new RegExp(`^  natFn: NO-VERDICT -- after: unreadable code log in run 1: no code-source-info row for a code-creation of a target at log line ${L + 1}( \\(\\+[0-9]+ more X line\\(s\\)\\))?$`));
}));

// ---- A8 -------------------------------------------------------------------------------------------------------------
const callKinds = (txt) => {
  const ls = txt.split('\n').filter(Boolean);
  return { total: ls.length, p: ls.filter((l) => l.startsWith('-p ')).length, v8: ls.filter((l) => l === '--v8-options').length, trace: ls.filter((l) => l.includes('--logfile=')).length };
};

test('A8 spawn count: a --runs 3 diff = 9 replay calls (1 -p + 2 --v8-options + 6 trace); a report = 6 (1 + 2 + 3)', () => withTmp((d) => {
  const a = stage(d, 'a', 'tf-ctrl', runs('tf-ctrl', [1, 2, 3]));
  const b = stage(d, 'b', 'tf-ctrl', runs('tf-ctrl', [1, 2, 3]));
  const calls = join(d, 'calls.txt');
  const r = runRoot(d, [...TF, a, b], 'A8 diff', { CSDF_CALLS: calls });
  assert.equal(r.status, 0, r.out + r.err);
  assert.deepEqual(callKinds(readFileSync(calls, 'utf8')), { total: 9, p: 1, v8: 2, trace: 6 });
  rmSync(join(d, 'O'), { recursive: true, force: true });
  const a2 = stage(d, 'a2', 'tf-ctrl', runs('tf-ctrl', [1, 2, 3]));
  const calls2 = join(d, 'calls2.txt');
  const r2 = runRoot(d, ['--report', ...TF, a2], 'A8 report', { CSDF_CALLS: calls2 });
  assert.equal(r2.status, 0, r2.out + r2.err);
  assert.deepEqual(callKinds(readFileSync(calls2, 'utf8')), { total: 6, p: 1, v8: 2, trace: 3 });
}));

test('A8 env leak: the replay node exits 7 on a leaked NODE_OPTIONS / NODE_COMPILE_CACHE / NODE_V8_COVERAGE / NODE_REDIRECT_WARNINGS', () => withTmp((d) => {
  const call = (args, extra) => {
    const r = capSync(REPLAY, args, { cwd: d, env: cleanEnv({ TMPDIR: d, ...extra }), encoding: 'utf8' }, 60000, 'A8 replay ' + args.join(' '));
    return { status: r.status, out: r.stdout };
  };
  const P = 'process.version + " " + process.versions.v8 + " " + process.platform + "-" + process.arch';
  assert.equal(call(['--version'], {}).status, 0, 'no leak: --version answers');
  assert.equal(call(['--version'], { NODE_OPTIONS: '--no-warnings' }).status, 7, '--version + NODE_OPTIONS');
  assert.equal(call(['-p', P], { NODE_OPTIONS: '--no-warnings' }).status, 7, '-p + NODE_OPTIONS');
  assert.equal(call(['-p', P], { NODE_REDIRECT_WARNINGS: 'x' }).status, 7, '-p + NODE_REDIRECT_WARNINGS');
  assert.equal(call(['-p', P], { NODE_V8_COVERAGE: d }).status, 7, '-p + NODE_V8_COVERAGE');
  assert.equal(call(['--v8-options'], { NODE_COMPILE_CACHE: d }).status, 7, '--v8-options + NODE_COMPILE_CACHE');
  assert.equal(call(['--v8-options'], { NODE_OPTIONS: '--no-warnings' }).status, 7, '--v8-options + NODE_OPTIONS');
  assert.equal(call(['--v8-options'], {}).status, 0, '--v8-options with a clean env answers');
  assert.equal(call(['--version'], { NODE_OPTIONS: '--no-warnings' }).out.trim(), 'env leaked');
}));

test('A8 replay node fails closed (exit 9) on every form it must not answer, each by its own named stderr line', () => {
  const P = 'process.version + " " + process.versions.v8 + " " + process.platform + "-" + process.arch';
  const TRACE = ['--log-code', '--log-source-code', '--no-concurrent-recompilation', '--no-concurrent-sparkplug', '--no-node-snapshot']; // PROVENANCE flags=
  // a trace argv the root sends: <lane flags> TRACE --logfile=<abs> ./drv.mjs
  const trace = (d) => ['--allow-natives-syntax', ...TRACE, `--logfile=${d}/run.log`, './drv.mjs'];
  const call = (d, args) => capSync(REPLAY, args, { cwd: d, env: cleanEnv({ TMPDIR: d }), encoding: 'utf8' }, 60000, 'A8 closed ' + args.join(' '));
  withTmp((d) => {
    const cases = [
      ['no arguments', [], /no arguments/],
      ['-p, another expression', ['-p', 'process.version'], /-p is answered only/],
      ['-p, the old 2-field expression', ['-p', 'process.version + " " + process.versions.v8'], /-p is answered only/],
      ['-p, a trailing argument', ['-p', P, 'x'], /-p is answered only/],
      ['-e', ['-e', '1'], /eval \/ print/],
      ['--eval', ['--eval', '1'], /eval \/ print/],
      ['--print', ['--print', '1'], /eval \/ print/],
      ['--v8-options with a second argument', ['--v8-options', 'x'], /--v8-options takes no other/],
      ['trace run with a relative --logfile', ['--logfile=run.log', './drv.mjs'], /absolute --logfile/],
      ['trace run whose last argument is an option', [`--logfile=${d}/run.log`, '--log-code'], /bad option/],
      ['trace run without the 5 trace flags', [`--logfile=${d}/run.log`, './drv.mjs'], /not the root's trace argv/],
      ['trace run with only 4 of the 5 trace flags', [...TRACE.slice(1), `--logfile=${d}/run.log`, './drv.mjs'], /not the root's trace argv/],
      ['trace run with a driver argument without ./', [...TRACE, `--logfile=${d}/run.log`, 'drv.mjs'], /not the root's trace argv/],
      ['trace run with no lane flags', trace(d).slice(1), /not a PROVENANCE lane-flags= value/],
      ['trace run with no staged log', trace(d), /no staged log/],
    ];
    for (const [what, args, re] of cases) {
      const r = call(d, args);
      assert.equal(r.status, 9, `${what}: exit ${r.status} stderr=${r.stderr}`);
      assert.match(r.stderr, re, `${what}: its own stderr line`);
    }
  });
  // staged cases, each in a fresh dir (the per-dir counter): the sidecar arms and the capdir arm
  const staged = [
    ['staged log, no sidecar', null, /no sidecar/],
    ['staged log, empty sidecar', '', /is empty/],
    ['staged log, sidecar names a fixture with no file= line', 'nosuch.log\n', /no file=nosuch\.log line/],
  ];
  for (const [what, src, re] of staged) {
    withTmp((d) => {
      writeFileSync(join(d, 'run.1.log'), logBuf('tf-ctrl.run1.log'));
      if (src !== null) writeFileSync(join(d, 'run.1.src'), src);
      const r = call(d, trace(d));
      assert.equal(r.status, 9, `${what}: exit ${r.status} stderr=${r.stderr}`);
      assert.match(r.stderr, re, `${what}: its own stderr line`);
    });
  }
});

// ---- A8 replay arms (FILLER 194 + 208 (a)): every spawn is /bin/bash <replay>, capped at RCAP ms as its own process
// group (SIGKILL to the group on the cap), so a spinning awk cannot outlive the row or hang the file.
const RCAP = 20000;
const V8OPT_FX = join(HERE, 'fixtures', 'v8flags', 'v8-options.v26.8.2.txt');
const R_TRACE = (logfile) => ['--allow-natives-syntax', '--log-code', '--log-source-code', '--no-concurrent-recompilation',
  '--no-concurrent-sparkplug', '--no-node-snapshot', `--logfile=${logfile}`, './drv.mjs'];
// R_TRACE = <lane flags> <the PROVENANCE flags= value> --logfile=<abs> ./drv.mjs (the root's trace argv)
function rcall(script, cwd, args, what, extraEnv) {
  const env = cleanEnv({ TMPDIR: cwd, ...(extraEnv || {}) });
  const o = { cwd, env, encoding: 'utf8', group: true, killSignal: 'SIGKILL', detached: true };
  const r = capSync('/bin/bash', [script, ...args], o, RCAP, what);
  return { status: r.status, out: r.stdout, err: r.stderr };
}
// a private replay layout under d: d/fx/replay-node.sh (REPLAY's text, or `text`), d/fx/node-26.8.2/PROVENANCE.txt and
// d/v8flags/v8-options.v26.8.2.txt (each dropped on request) -> the script path
function replayLayout(d, { text, prov = true, v8opt = true, provText } = {}) {
  const fx = join(d, 'fx');
  mkdirSync(join(fx, 'node-26.8.2'), { recursive: true });
  writeFileSync(join(fx, 'replay-node.sh'), text === undefined ? readFileSync(REPLAY, 'latin1') : text, 'latin1');
  const pt = provText === undefined ? readFileSync(join(LOGDIR, 'PROVENANCE.txt')) : provText;
  if (prov) writeFileSync(join(fx, 'node-26.8.2', 'PROVENANCE.txt'), pt);
  if (v8opt) { mkdirSync(join(d, 'v8flags')); copyFileSync(V8OPT_FX, join(d, 'v8flags', 'v8-options.v26.8.2.txt')); }
  return join(fx, 'replay-node.sh');
}
// a side dir d/<name> staged for ONE trace run of tf-ctrl.run1.log (the per-dir counter starts fresh)
function sideDir(d, name) {
  const s = join(d, name);
  mkdirSync(s);
  writeFileSync(join(s, 'run.1.log'), logBuf('tf-ctrl.run1.log'));
  writeFileSync(join(s, 'run.1.src'), 'tf-ctrl.run1.log\n');
  return s;
}

test('A8 replay --version (FILLER 194): a bare --version answers PROVENANCE node= (exit 0); --version with any ' +
  'other argument is exit 9 by its own stderr line, nothing on stdout', () => withTmp((d) => {
  const ok = rcall(REPLAY, d, ['--version'], 'A8 replay --version');
  assert.equal(ok.status, 0, ok.err);
  assert.equal(ok.out, PROV.node + '\n');
  for (const extra of [['x'], ['--version'], ['-p', 'process.version'], ['']]) {
    const r = rcall(REPLAY, d, ['--version', ...extra], 'A8 replay --version ' + extra.join(' '));
    assert.equal(r.status, 9, `--version ${JSON.stringify(extra)}: exit ${r.status} stdout=${r.out} stderr=${r.err}`);
    assert.match(r.err, /^replay-node: --version takes no other argument: --version/m);
    assert.equal(r.out, '');
  }
}));

test('A8 replay exit 8 arms: no PROVENANCE.txt, no v8-options file, a failed capdir copy (--logfile in a missing ' +
  'dir) -> exit 8, each with its stderr text; each control (the file present / a writable dir) answers 0', () => {
  withTmp((d) => {
    const p = replayLayout(d, { prov: false });
    const r = rcall(p, d, ['--version'], 'A8 replay no PROVENANCE');
    assert.equal(r.status, 8, r.err);
    assert.match(r.err, /^replay-node: no \/\S*\/fx\/node-26\.8\.2\/PROVENANCE\.txt$/m);
  });
  withTmp((d) => {
    const p = replayLayout(d, { v8opt: false });
    const r = rcall(p, d, ['--v8-options'], 'A8 replay no v8-options');
    assert.equal(r.status, 8, r.err);
    assert.match(r.err, /^replay-node: no \/\S*\/fx\/\.\.\/v8flags\/v8-options\.v26\.8\.2\.txt$/m);
    const c = rcall(p, d, ['--version'], 'A8 replay no v8-options, --version control');
    assert.equal(c.status, 0, `the same layout answers --version (PROVENANCE present): ${c.err}`);
  });
  withTmp((d) => {
    const p = replayLayout(d);
    const c = rcall(p, d, ['--v8-options'], 'A8 replay full layout control');
    assert.equal(c.status, 0, c.err);
    assert.equal(c.out, readFileSync(V8OPT_FX, 'utf8'));
  });
  withTmp((d) => {
    const s = sideDir(d, 's');
    const r = rcall(REPLAY, s, R_TRACE(join(d, 'nodir', 'run.log')), 'A8 replay failed copy');
    assert.equal(r.status, 8, r.err);
    assert.match(r.err, /nodir\/isolate-0x7508000000-[0-9]+-run\.log: No such file or directory/);
    const s2 = sideDir(d, 's2');
    const c = rcall(REPLAY, s2, R_TRACE(join(d, 'run.log')), 'A8 replay copy control');
    assert.equal(c.status, 0, c.err);
    const out = readdirSync(d).filter((n) => /^isolate-0x7508000000-[0-9]+-run\.log$/.test(n));
    assert.equal(out.length, 1, `one rewritten log in ${d}: ${out}`);
    const txt = readFileSync(join(d, out[0]), 'latin1');
    const cap = PROV.files.get('tf-ctrl.run1.log').capdir.replace(/\/$/, '');
    assert.ok(cap.length > 1 && !txt.includes(cap), 'the fixture capdir is rewritten');
  });
});

test('A8 replay --v8-options with NODE_V8_COVERAGE set -> exit 0, the v8-options fixture verbatim (that arm ' +
  'checks only NODE_OPTIONS / NODE_COMPILE_CACHE, as lib/v8flags.sh v8fl_read strips)', () => withTmp((d) => {
  const r = rcall(REPLAY, d, ['--v8-options'], 'A8 replay --v8-options + NODE_V8_COVERAGE', { NODE_V8_COVERAGE: d });
  assert.equal(r.status, 0, `exit ${r.status} stdout=${r.out.slice(0, 200)} stderr=${r.err}`);
  assert.equal(r.out, readFileSync(V8OPT_FX, 'utf8'));
  assert.equal(r.err, '');
}));

test('A8 replay empty capdir (FILLER 208 (a)): a replay copy with its [ -n "$old" ] guard removed still exits 9 ' +
  '-- the rewrite awk refuses the empty from itself (never spins); the unmutated copy exits 9 by the shell ' +
  'guard', () => withTmp((d) => {
  const GUARD = '[ -n "$old" ] || { echo "replay-node: no file=$fx line with a capdir in PROVENANCE.txt" >&2; ' +
    'exit 9; }\n';
  const src = readFileSync(REPLAY, 'latin1');
  assert.equal(src.split(GUARD).length, 2, 'the capdir guard line matches exactly once');
  const prov = readFileSync(join(LOGDIR, 'PROVENANCE.txt'), 'latin1');
  const LINE = /^(file=tf-ctrl\.run1\.log .* capdir=)\S+$/m;
  assert.equal(prov.split('\n').filter((l) => LINE.test(l)).length, 1, 'one tf-ctrl.run1.log file= line');
  const provText = prov.replace(LINE, (_, head) => head + '/');   // capdir=/ -> "" once its trailing / is stripped
  const mut = replayLayout(join(d, 'm'), { text: src.split(GUARD).join(''), provText });
  const r = rcall(mut, sideDir(d, 's'), R_TRACE(join(d, 's', 'run.log')), 'A8 replay empty capdir, guard removed');
  assert.equal(r.status, 9, `exit ${r.status} stderr=${r.err}`);
  assert.match(r.err, /^replay-node: empty capdir for the rewrite/m);
  const ctl = replayLayout(join(d, 'c'), { provText });
  const c = rcall(ctl, sideDir(d, 's2'), R_TRACE(join(d, 's2', 'run.log')), 'A8 replay empty capdir, guard kept');
  assert.equal(c.status, 9, `exit ${c.status} stderr=${c.err}`);
  assert.match(c.err, /^replay-node: no file=tf-ctrl\.run1\.log line with a capdir in PROVENANCE\.txt$/m);
}));

// the built root's PROBE_ENV (root line 880) strips NODE_OPTIONS from every probe / trace spawn
function leakOutcome(d, root) {
  const a = stage(d, 'a', 'tf-ctrl', runs('tf-ctrl', [1, 2, 3]));
  const r = runRoot(d, ['--report', ...TF, a], 'A8 PROBE_ENV leak', { NODE_OPTIONS: '--no-warnings' }, root);
  return { status: r.status, verdicts: verdicts(r.out), err: r.err };
}
const leakGreen = (o) => o.status === 0 && o.verdicts.length === 1 && o.verdicts[0] === 'VERDICT OK';

test('A8 env leak through the root: the root strips NODE_OPTIONS twice (startup unset, line 66, and PROBE_ENV, line 880); a copy that strips neither is read red', () => withTmp((d) => {
  const real = leakOutcome(d, ROOT);
  assert.ok(leakGreen(real), `the root with NODE_OPTIONS in the env: ${JSON.stringify(real)}`);
  const src = readFileSync(ROOT, 'utf8');
  const A = 'PROBE_ENV=(env -u NODE_OPTIONS ';
  const B = 'unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS\n';
  assert.equal(src.split(A).length, 2, 'the PROBE_ENV text matches exactly once');
  assert.equal(src.split(B).length, 2, 'the startup unset text matches exactly once');
  const mk = (name, text) => {
    const p = join(d, name);
    writeFileSync(p, text);
    rmSync(join(d, 'O'), { recursive: true, force: true });
    rmSync(join(d, 'a'), { recursive: true, force: true });
    return leakOutcome(d, p);
  };
  // one layer left: still green (the two strips are layered defense)
  assert.ok(leakGreen(mk('m-probe-only.sh', src.split(A).join('PROBE_ENV=(env '))), 'startup unset alone keeps the root green');
  assert.ok(leakGreen(mk('m-unset-only.sh', src.split(B).join('unset NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS\n'))), 'PROBE_ENV alone keeps the root green');
  // both layers gone: the replay node answers exit 7 to the leaked probe, the root dies
  const bad = mk('m-both.sh', src.split(A).join('PROBE_ENV=(env ').split(B).join('unset NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS\n'));
  assert.ok(!leakGreen(bad), `the double mutant must read red: ${JSON.stringify(bad)}`);
  assert.notEqual(bad.status, 0);
}));

// ---- M3 (Q-CSD130P-WASM (a), document-only): location-less JS records (WebAssembly code, a .ts driver's amaro) read NO-VERDICT
// The tool keeps its fail-closed read (no skip; the -h Limits bullet documents it). Captured REAL node v26.8.2 lines
// (test/fixtures/code-size-diff/wasm-locless/, PROVENANCE.txt there): W-v26.log 2 records (Liftoff empty marker + a kind-5 `*`
// record), TS-v26.log 466 records (empty marker). Oracle: a JS parse (NF 9, $7 has no space = no script location), independent
// of the tool awk; the expected log line = the fixture's line count + the 1-based position of the first appended empty-marker record.
const WASM_DIR = join(FX, 'wasm-locless');
const wasmLines = (name) => readFileSync(join(WASM_DIR, name), 'latin1').split('\n').filter(Boolean);
const isLocless = (l) => { const f = l.split(','); return f.length === 9 && f[0] === 'code-creation' && f[1] === 'JS' && !f[6].includes(' '); };
const withLocless = (name) => {   // the fixture log + the captured location-less lines (W then TS), a new buffer
  const extra = [...wasmLines('W-v26.log'), ...wasmLines('TS-v26.log')].join('\n') + '\n';
  const t = logBuf(name).toString('latin1');
  return Buffer.from(t + (t.endsWith('\n') ? '' : '\n') + extra, 'latin1');
};
const stageLocless = (d) => {
  const a = stage(d, 'a', 'tf-ctrl', runs('tf-ctrl', [1, 2, 3]));
  const b = stage(d, 'b', 'tf-ctrl', [1, 2, 3].map((k) => ({ name: `tf-ctrl.run${k}.log`, buf: withLocless(`tf-ctrl.run${k}.log`) })));
  return [a, b];
};

test('M3 oracle: the captured lines are real location-less JS records (2 Wasm-loop + 466 .ts, one kind-5 `*`)', () => {
  assert.deepEqual([wasmLines('W-v26.log').length, wasmLines('TS-v26.log').length], [2, 466]);
  for (const n of ['W-v26.log', 'TS-v26.log']) for (const l of wasmLines(n)) assert.ok(isLocless(l), `${n}: not a location-less JS record: ${l}`);
  assert.equal(wasmLines('W-v26.log').filter((l) => l.split(',')[8] === '*').length, 1, 'one `*` marker record');
  assert.ok(wasmLines('W-v26.log').every((l) => l.split(',')[2] === '5'), 'kind 5 (v26)');
  // the real fixture logs hold none of them (so the row below adds exactly these)
  for (const k of [1, 2, 3]) assert.equal(logBuf(`tf-ctrl.run${k}.log`).toString('latin1').split('\n').filter(isLocless).length, 0);
  assert.equal(PROV.node, 'v26.8.2');
});

test('M3: tf-ctrl A/A with the captured location-less JS lines appended to the 3 AFTER logs -> exit 2, one VERDICT NO-VERDICT, after: unknown code tier marker at the first empty-marker line', () => withTmp((d) => {
  const base = logBuf('tf-ctrl.run1.log').toString('latin1');
  const extra = [...wasmLines('W-v26.log'), ...wasmLines('TS-v26.log')];
  const k = extra.findIndex((l) => l.split(',')[8] === '');
  assert.ok(k >= 0, 'an empty-marker record is appended');
  const L = base.split('\n').length - (base.endsWith('\n') ? 1 : 0) + k + 1;
  const [a, b] = stageLocless(d);
  const r = runRoot(d, [...TF, a, b], 'M3');
  assert.equal(r.status, 2, r.out + r.err);
  assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT']);
  const nat = lineOf(r.out, /^  natFn: /);
  assert.equal(nat.length, 1, r.out);
  assert.match(nat[0], new RegExp(`^  natFn: NO-VERDICT -- after: unreadable code log in run 1: unknown code tier marker  at log line ${L}( \\(\\+[0-9]+ more X line\\(s\\)\\))?$`));
}));

test('A8 retention: no csdf- dir is left in os.tmpdir() by this file', () => {
  const left = readdirSync(tmpdir()).filter((n) => n.startsWith(PREFIX) && !DIRS_AT_START.has(n) && statSync(join(tmpdir(), n)).isDirectory());
  assert.deepEqual(left, []);
});
