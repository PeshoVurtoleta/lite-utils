// test/ic-diff-fixtures.test.mjs -- the S-9 real-trace fixtures of ic-diff (neon-1209 U3a; ROADMAP S-9).
// The 6 logs of test/fixtures/ic-diff/node-26.8.2/ are REAL node v26.8.2 --log-ic --log-source-code logs (excerpts:
// every line kept, the source text and the positions emptied; see its README.md).
// Here they are replayed through the BUILT root ../ic-diff.sh with `--node test/fixtures/ic-diff/replay-node.sh`: no
// real node spawn. The replay node answers exactly the root's spawns (one --version, two --v8-options, the trace runs)
// and fails closed on any other argv. A staged side dir holds driver.js and run.<k>.log (the log of the k-th trace run
// of that side).
// ORACLE: a JS parse of the fixture logs (independent of the tool's awk): each IC line joined newest-first to the
// code-creation entry whose [start, start+size) holds its pc gives the IC sites of `get` and their final state. The
// texts the rows match are copied from src/ic-diff.sh, each with its src line, never from output.
// TEETH: every verdict row has a twin -- an edited log (one IC state changed) flips the verdict; the replay node's
// fail-closed arms are rows of their own, and one reaches the root (a missing staged log reads NO-VERDICT). Two twins
// take source-info rows away from the real logs: the root then reads NO-VERDICT, never SAME or DIFF.
// ICDF_ROOT=<path> points the rows at another root (revert checks).
// fixtures/ic-diff/node-26.8.2-move/ is a cut of ONE real log whose code V8 moved (w1227 icd-move; its PROVENANCE.txt); its
// row also runs the root before the fix, `git show d29aa93:ic-diff.sh` (skip when unreachable, FAIL when CI=true).
// Spawns: capSync only, TOOL_CAP per root run. cwd and TMPDIR are private `icdf-` dirs, removed in `finally`.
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
const ROOT = process.env.ICDF_ROOT || join(HERE, '..', 'ic-diff.sh');
const FX = join(HERE, 'fixtures', 'ic-diff');
const LOGDIR = join(FX, 'node-26.8.2');
const MOVEDIR = join(FX, 'node-26.8.2-move');
const REPLAY = join(FX, 'replay-node.sh');
const TOOL_CAP = 300000;
const PREFIX = 'icdf-';
const TB = '\t';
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

test('ENV override of this file (diagnostic only): ICDF_ROOT when set', (t) => {
  if (process.env.ICDF_ROOT !== undefined) t.diagnostic(`ICDF_ROOT=${process.env.ICDF_ROOT}`);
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
const PROV = parseProv(readFileSync(join(LOGDIR, 'PROVENANCE.txt'), 'utf8'));
const logBuf = (name) => readFileSync(join(LOGDIR, name));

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

// IC sites of function `fn` of driver.js: Map(site key -> { kind, key, final, line (0-based index of its LAST IC line) }).
// code-creation,<type>,<kind>,<ts>,<start>,<size>,<name>[,<sfi>,<marker>]; <IC kind>,<pc>,<ts>,<line>,<col>,<old>,<new>,
// <map>,<key>,<modifier>,<slow>. A pc joins the NEWEST code-creation entry holding it (src/ic-diff.sh header, Records).
const IC_KINDS = new Set(['KeyedLoadIC', 'KeyedStoreIC', 'LoadGlobalIC', 'LoadIC', 'StoreIC', 'StoreInArrayLiteralIC', 'StoreGlobalIC']);
const KEYED = new Set(['KeyedLoadIC', 'KeyedStoreIC', 'StoreInArrayLiteralIC']);
function sitesOf(text, fn) {
  const code = []; // [start, end, name]
  const sites = new Map();
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const f = lines[i].split(',');
    if (f[0] === 'code-creation') { const s = parseInt(f[4], 16); code.push([s, s + +f[5], f[6]]); continue; }
    if (!IC_KINDS.has(f[0])) continue;
    const pc = parseInt(f[1], 16);
    let owner = null;
    for (let j = code.length - 1; j >= 0; j--) if (code[j][0] <= pc && pc < code[j][1]) { owner = code[j][2]; break; }
    if (owner === null || !owner.startsWith(fn + ' ') || !owner.includes('/driver.js:')) continue;
    const key = KEYED.has(f[0]) ? '[]' : f[8];
    sites.set(`${f[0]}|${f[3]}:${f[4]}|${key}`, { kind: f[0], key, final: f[6], line: i });
  }
  return sites;
}
const finals = (name) => [...sitesOf(logBuf(name).toString('latin1'), 'get').values()].map((s) => `${s.kind}|${s.key}|${s.final}`);

// one log with the final state of every `get` IC site set to `state` (the site's LAST IC line, its <new> field)
function editFinal(name, state) {
  const text = logBuf(name).toString('latin1');
  const lines = text.split('\n');
  let edits = 0;
  for (const s of sitesOf(text, 'get').values()) {
    const f = lines[s.line].split(',');
    f[6] = state; lines[s.line] = f.join(','); edits++;
  }
  return { buf: Buffer.from(lines.join('\n'), 'latin1'), edits };
}

// ---- staging + root runs ------------------------------------------------------------------------------------------
// entries: [name | Buffer] -> run.1.log, run.2.log ... (the k-th trace run of the side replays run.<k>.log)
function stage(dir, side, driver, entries) {
  const d = join(dir, side);
  mkdirSync(d);
  copyFileSync(join(LOGDIR, driver + '.driver.js'), join(d, 'driver.js'));
  entries.forEach((e, i) => writeFileSync(join(d, `run.${i + 1}.log`), Buffer.isBuffer(e) ? e : logBuf(e)));
  return join(d, 'driver.js');
}
const runs = (drv, ks) => ks.map((k) => `${drv}.run${k}.log`);
function runRoot(dir, args, what, extraEnv, root = ROOT) {
  const env = cleanEnv({ TMPDIR: dir, ...(extraEnv || {}) });
  const r = capSync('/bin/bash', [root, '--node', REPLAY, '--runs', '3', ...args], { cwd: dir, env, encoding: 'utf8' }, TOOL_CAP, what);
  return { status: r.status, out: r.stdout, err: r.stderr };
}
const verdicts = (out) => out.split('\n').filter((l) => /^VERDICT /.test(l));
const has = (out, line) => out.split('\n').includes(line);
// src/ic-diff.sh:440 / :442 (the SAME / DIFF lines), header :166 (`  before=<a> after=<b>  <V>`), :172-173 (NO-VERDICT form)
const SAME_LINE = '  get: SAME -- identical IC multiset (before 1 | after 1 site(s))';
const DIFF_LINE = '  get: DIFF -- IC multiset differs (before 1 | after 1 site(s))';
const V_MONO = `get${TB}LoadIC${TB}x${TB}1`;
const V_POLY = `get${TB}LoadIC${TB}x${TB}P`;

// ---- rows ---------------------------------------------------------------------------------------------------------
test('identity: each fixture log equals its PROVENANCE sha256 + line count, both directions; a one-byte-edited copy is red', () => {
  assert.equal(PROV.files.size, 6, 'PROVENANCE names 6 logs');
  assert.deepEqual(identityProblems(LOGDIR, PROV), []);
  withTmp((d) => {
    for (const n of readdirSync(LOGDIR)) if (n.endsWith('.log')) copyFileSync(join(LOGDIR, n), join(d, n));
    assert.deepEqual(identityProblems(d, PROV), [], 'the plain copy is green');
    const b = readFileSync(join(d, 'mono.run1.log'));
    b[b.length - 2] = b[b.length - 2] === 0x41 ? 0x42 : 0x41;
    writeFileSync(join(d, 'mono.run1.log'), b);
    const bad = identityProblems(d, PROV);
    assert.equal(bad.length, 1, bad.join('; '));
    assert.match(bad[0], /^mono\.run1\.log: sha256 /);
    writeFileSync(join(d, 'extra.log'), 'x\n');
    assert.ok(identityProblems(d, PROV).includes('extra.log: no file= line'));
    rmSync(join(d, 'poly.run3.log'));
    assert.ok(identityProblems(d, PROV).includes('poly.run3.log: missing'));
  });
});

// Source rows (src/ic-diff.sh rules C1 to C3): each 9-field JS / Eval / Script code-creation row is followed by its
// code-source-info row (same start address), with only script-source or heap (new / delete) rows between, and the
// script-source url of that script id ends the code-creation name before its :line:col.
const CARRIES = /^(script-source,|(new|delete),[A-Za-z]+,0x[0-9a-fA-F]+(,[0-9]+)?$)/;
function sourceRows(text) {
  const lines = text.split('\n');
  const url = new Map(); // script id -> url
  const out = { pairs: [], scripts: 0, infos: 0, problems: [] };
  for (let i = 0; i < lines.length; i++) {
    const f = lines[i].split(',');
    if (f[0] === 'script-source') {
      out.scripts++;
      if (f.length !== 4 || f[3] !== '') out.problems.push(`line ${i + 1}: script-source field 4 not empty`);
      url.set(f[1], f[2]);
    } else if (f[0] === 'code-source-info') {
      out.infos++;
      if (f.length !== 8 || f[5] !== '' || f[6] !== '' || f[7] !== '') out.problems.push(`line ${i + 1}: code-source-info fields 6 to 8 not empty`);
    }
  }
  for (let i = 0; i < lines.length; i++) {
    const f = lines[i].split(',');
    if (f[0] !== 'code-creation' || f.length !== 9 || !['JS', 'Eval', 'Script'].includes(f[1])) continue;
    let j = i + 1;
    while (j < lines.length && CARRIES.test(lines[j])) j++;
    const g = (lines[j] || '').split(',');
    if (g[0] !== 'code-source-info' || g[1] !== f[4]) { out.problems.push(`line ${i + 1}: no code-source-info row`); continue; }
    const m = /^(.*):\d+:\d+$/.exec(f[6]);
    const u = url.get(g[2]);
    if (u === undefined || m === null || !m[1].endsWith(' ' + (u === '<unknown>' ? '' : u))) { out.problems.push(`line ${i + 1}: script url`); continue; }
    out.pairs.push({ create: i, info: j, name: f[6] });
  }
  return out;
}
const isGet = (p) => p.name.startsWith('get /') && p.name.includes('/driver.js:');

test('oracle (JS, independent of the tool awk): get has ONE LoadIC site, key x, final 1 (mono) / P (poly) in all 3 runs; each JS / Eval / Script row has its source-info row, source text and positions empty, no code-move line', () => {
  for (const k of [1, 2, 3]) {
    assert.deepEqual(finals(`mono.run${k}.log`), ['LoadIC|x|1'], `mono run ${k}`);
    assert.deepEqual(finals(`poly.run${k}.log`), ['LoadIC|x|P'], `poly run ${k}`);
    for (const n of [`mono.run${k}.log`, `poly.run${k}.log`]) {
      const t = logBuf(n).toString('latin1');
      const s = sourceRows(t);
      assert.deepEqual(s.problems, [], n);
      assert.ok(s.scripts > 0 && s.infos > 0 && s.pairs.length > 0, n + ': source rows present');
      assert.ok(s.pairs.some(isGet), n + ': get has its source-info row');
      assert.equal(/^code-move,/m.test(t), false, n);
      assert.equal(t.split('\n').filter((l) => l.startsWith('v8-version,')).length, 1, n + ': one v8-version line');
      assert.ok(t.endsWith('\n'), n + ': final newline');
    }
  }
  assert.equal(PROV.flags, '--log-ic --log-source-code --no-concurrent-recompilation --no-node-snapshot', 'the trace flags the replay node checks');
});

test('SAME: mono A/A, AFTER staged in rotated order run2, run3, run1 -> exit 0, the SAME line, one VERDICT SAME', () => withTmp((d) => {
  const r = runRoot(d, ['--fn', 'get', stage(d, 'a', 'mono', runs('mono', [1, 2, 3])), stage(d, 'b', 'mono', runs('mono', [2, 3, 1]))], 'icdf-same');
  assert.equal(r.status, 0, r.out + r.err);
  assert.ok(has(r.out, SAME_LINE), r.out);
  assert.deepEqual(verdicts(r.out), ['VERDICT SAME']);
}));

test('SAME (poly A/A) -> exit 0; its twin: the 3 AFTER logs with the get site final state P -> 1 -> exit 1 DIFF', () => withTmp((d) => {
  const r = runRoot(d, ['--fn', 'get', stage(d, 'a', 'poly', runs('poly', [1, 2, 3])), stage(d, 'b', 'poly', runs('poly', [3, 1, 2]))], 'icdf-same-poly');
  assert.equal(r.status, 0, r.out + r.err);
  assert.deepEqual(verdicts(r.out), ['VERDICT SAME']);
  const ed = [1, 2, 3].map((k) => editFinal(`poly.run${k}.log`, '1'));
  assert.deepEqual(ed.map((e) => e.edits), [1, 1, 1], 'one IC line edited per log');
  const t = runRoot(d, ['--fn', 'get', stage(d, 'c', 'poly', runs('poly', [1, 2, 3])), stage(d, 'e', 'poly', ed.map((e) => e.buf))], 'icdf-same-twin');
  assert.equal(t.status, 1, t.out + t.err);
  assert.ok(has(t.out, `  before=1 after=0  ${V_POLY}`), t.out);
  assert.ok(has(t.out, `  before=0 after=1  ${V_MONO}`), t.out);
  assert.deepEqual(verdicts(t.out), ['VERDICT DIFF']);
}));

test('DIFF: mono vs poly -> exit 1, the DIFF line and the two before= / after= lines of the oracle V; header names v26.8.2 from PROVENANCE', () => withTmp((d) => {
  const r = runRoot(d, ['--fn', 'get', stage(d, 'a', 'mono', runs('mono', [1, 2, 3])), stage(d, 'b', 'poly', runs('poly', [1, 2, 3]))], 'icdf-diff');
  assert.equal(r.status, 1, r.out + r.err);
  assert.ok(has(r.out, DIFF_LINE), r.out);
  assert.ok(has(r.out, `  before=1 after=0  ${V_MONO}`), r.out);
  assert.ok(has(r.out, `  before=0 after=1  ${V_POLY}`), r.out);
  assert.deepEqual(verdicts(r.out), ['VERDICT DIFF']);
  // header :167 `ic-diff  node <ver>  <abs node>  (...)`
  assert.ok(r.out.split('\n')[0].startsWith(`ic-diff  node ${PROV.node}  ${REPLAY}  (`), r.out.split('\n')[0]);
}));

test('DIFF twin: the 3 poly logs with the get site final state P -> 1 -> mono vs edited poly reads exit 0 SAME', () => withTmp((d) => {
  const ed = [1, 2, 3].map((k) => editFinal(`poly.run${k}.log`, '1'));
  const r = runRoot(d, ['--fn', 'get', stage(d, 'a', 'mono', runs('mono', [1, 2, 3])), stage(d, 'b', 'poly', ed.map((e) => e.buf))], 'icdf-diff-twin');
  assert.equal(r.status, 0, r.out + r.err);
  assert.ok(has(r.out, SAME_LINE), r.out);
  assert.deepEqual(verdicts(r.out), ['VERDICT SAME']);
}));

test('NO-VERDICT: --fn nosuch on the real logs -> exit 2, each side names no IC site of nosuch (src/ic-diff.sh:418)', () => withTmp((d) => {
  const r = runRoot(d, ['--fn', 'nosuch', stage(d, 'a', 'mono', runs('mono', [1, 2, 3])), stage(d, 'b', 'poly', runs('poly', [1, 2, 3]))], 'icdf-nosuch');
  assert.equal(r.status, 2, r.out + r.err);
  const why = "no IC site of 'nosuch' in run 1 (no such name, never called, or no feedback vector yet: try --v8-flags=--no-lazy-feedback-allocation)";
  // header :152 "per side, the first that applies": both sides name it
  assert.ok(has(r.out, `  nosuch: NO-VERDICT -- before: ${why}`), r.out);
  assert.ok(has(r.out, `  nosuch: NO-VERDICT -- after: ${why}`), r.out);
  assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT']);
}));

test('NO-VERDICT: AFTER staged [mono1, poly1, mono2] -> exit 2, after: null control: run 2 differs from run 1 (src/ic-diff.sh:413); before passes', () => withTmp((d) => {
  const r = runRoot(d, ['--fn', 'get', stage(d, 'a', 'mono', runs('mono', [1, 2, 3])), stage(d, 'b', 'mono', ['mono.run1.log', 'poly.run1.log', 'mono.run2.log'])], 'icdf-nc');
  assert.equal(r.status, 2, r.out + r.err);
  assert.ok(r.out.split('\n').some((l) => l.startsWith('  get: NO-VERDICT -- after: null control: run 2 differs from run 1 (')), r.out);
  assert.equal(r.out.includes(' -- before: '), false, r.out);
  assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT']);
}));

test('spawn count: a --runs 3 diff = 9 replay calls -- --version, --v8-options, --v8-options, then 6 trace argvs (PROVENANCE flags=, --logfile=<abs>, ./driver.js)', () => withTmp((d) => {
  const calls = join(d, 'calls');
  const r = runRoot(d, ['--fn', 'get', stage(d, 'a', 'mono', runs('mono', [1, 2, 3])), stage(d, 'b', 'poly', runs('poly', [1, 2, 3]))], 'icdf-calls', { ICDF_CALLS: calls });
  assert.equal(r.status, 1, r.out + r.err);
  const c = readFileSync(calls, 'utf8').split('\n').filter(Boolean);
  assert.equal(c.length, 9, c.join('\n'));
  assert.deepEqual(c.slice(0, 3), ['--version', '--v8-options', '--v8-options']);
  for (const l of c.slice(3)) assert.match(l, new RegExp(`^${PROV.flags} --logfile=/\\S+/run\\.log \\./driver\\.js$`), l);
}));

// ---- source rows taken away ---------------------------------------------------------------------------------------
// The texts: src/ic-diff.sh header, the X lines 'no code-source-info row for a code-creation of a target' (C5) and
// 'no code-source-info row in the log' (C6). A log with neither row kind has both faults for `get`: the gap comes first
// (it is met at the row after the code-creation), C6 is counted behind it. With --fn nosuch no row is a maybe target,
// so C6 stands alone. The old root (v1.6.0) reads exit 1 DIFF and 'no IC site of' on these same stripped logs.
const stripped = (name) => Buffer.from(logBuf(name).toString('latin1').split('\n')
  .filter((l) => !/^(script-source|code-source-info),/.test(l)).join('\n'), 'latin1');

test('NO-VERDICT: script-source and code-source-info rows stripped from all 6 logs -> exit 2, never a verdict; --fn get reads the gap text first, --fn nosuch the no-row-in-the-log text', () => withTmp((d) => {
  const a = stage(d, 'a', 'mono', runs('mono', [1, 2, 3]).map(stripped));
  const b = stage(d, 'b', 'poly', runs('poly', [1, 2, 3]).map(stripped));
  const r = runRoot(d, ['--fn', 'get', a, b], 'icdf-strip');
  assert.equal(r.status, 2, r.out + r.err);
  for (const side of ['before', 'after']) {
    const head = `  get: NO-VERDICT -- ${side}: unreadable IC log in run 1: no code-source-info row for a code-creation of a target at log line `;
    assert.ok(r.out.split('\n').some((l) => l.startsWith(head) && /^\d+ \(\+\d+ more X line\(s\)\)$/.test(l.slice(head.length))), side + '\n' + r.out);
  }
  assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT']);
  rmSync(join(d, 'a', '.n')); rmSync(join(d, 'b', '.n'));
  const t = runRoot(d, ['--fn', 'nosuch', a, b], 'icdf-strip-c6');
  assert.equal(t.status, 2, t.out + t.err);
  for (const [side, name] of [['before', 'mono.run1.log'], ['after', 'poly.run1.log']]) {
    const last = stripped(name).toString('latin1').split('\n').length - 1; // C6 names the last log line
    assert.ok(has(t.out, `  nosuch: NO-VERDICT -- ${side}: unreadable IC log in run 1: no code-source-info row in the log at log line ${last}`), t.out);
  }
  assert.deepEqual(verdicts(t.out), ['VERDICT NO-VERDICT']);
}));

test('NO-VERDICT twin: ONE code-source-info row of get removed from one AFTER log, every other row kept -> exit 2, the gap text at the row found there', () => withTmp((d) => {
  const text = logBuf('mono.run1.log').toString('latin1');
  const gets = sourceRows(text).pairs.filter(isGet);
  assert.ok(gets.length > 0, 'get has a source-info row');
  const lines = text.split('\n');
  lines.splice(gets[0].info, 1);
  // the gap is named at the first row after the code-creation that does not carry it (src/ic-diff.sh, gap())
  let j = gets[0].create + 1;
  while (CARRIES.test(lines[j])) j++;
  const a = stage(d, 'a', 'mono', runs('mono', [1, 2, 3]));
  const b = stage(d, 'b', 'mono', [Buffer.from(lines.join('\n'), 'latin1'), 'mono.run2.log', 'mono.run3.log']);
  const r = runRoot(d, ['--fn', 'get', a, b], 'icdf-onerow');
  assert.equal(r.status, 2, r.out + r.err);
  assert.ok(has(r.out, `  get: NO-VERDICT -- after: unreadable IC log in run 1: no code-source-info row for a code-creation of a target at log line ${j + 1}`), `line ${j + 1}\n${r.out}`);
  assert.equal(r.out.includes(' -- before: '), false, r.out);
  assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT']);
}));

// ---- code that V8 moved (w1227 icd-move) ------------------------------------------------------------------------------
// Derived by hand from the 38 lines of node-26.8.2-move/veb.run.log (line numbers are the fixture's own):
//   delete: line 17 creates it at 0x79280af89b8, size 1285 -> [..89b8, ..8ebd) holds the pcs of lines 27-30
//     (..8a29 KeyedLoadIC, ..8a93 KeyedStoreIC, ..8cef LoadIC, ..8cf5 StoreIC) = 4 sites, each final 1.
//   drvDel: line 15 creates it at 0x79280af8870, size 73 -> [..8870, ..88b9) holds the pcs of lines 31, 32, 37, 38
//     (..887e, ..888a, ..88aa, ..88b3) = 4 sites, each final 1.
//   line 24: code-move from 0x115f0eb80, a start no earlier row gave (the other 3 moves have one) -> the root before the
//     fix reads X 'code-move from an unknown start at log line 24'. Line 33 names the new start 0x115f8eb80 (drvMax,
//     size 616), so 0x115f8eb84 is unnamed moved code before line 33 and drvMax code after line 34.
const MOVE_OLD = 'd29aa93';
const MOVE_OLD8 = '2c1bea27';
const MOVE_LOG = readFileSync(join(MOVEDIR, 'veb.run.log'), 'latin1');
// one edited copy of the log: fn gets the lines array; the edit must change something
function moveEdit(fn) {
  const lines = MOVE_LOG.split('\n');
  fn(lines);
  const text = lines.join('\n');
  assert.notEqual(text, MOVE_LOG, 'the edit changed nothing');
  return Buffer.from(text, 'latin1');
}
// swap `from` for `to` in the fixture line `no` (1-based), which must start with `head`
function swapIn(lines, no, head, from, to) {
  assert.ok(lines[no - 1].startsWith(head), `line ${no}: ${lines[no - 1]}`);
  lines[no - 1] = lines[no - 1].replace(from, to);
}

test('moved code (real log): a code-move from an unknown start no longer voids the run -- A/A SAME with 4 sites per fn; an edited state -> DIFF; an IC in the moved code before its naming -> X, after it -> judged; the old root reads exit 2 on all four', (t) => withTmp((d) => {
  const prov = parseProv(readFileSync(join(MOVEDIR, 'PROVENANCE.txt'), 'utf8'));
  assert.equal(prov.files.size, 1);
  assert.deepEqual(identityProblems(MOVEDIR, prov), []);
  const src = sourceRows(MOVE_LOG);
  assert.deepEqual(src.problems, []);
  assert.equal(src.pairs.length, 8, '6 creations before the moves, 2 after');

  const base = Buffer.from(MOVE_LOG, 'latin1');
  const toP = moveEdit((l) => swapIn(l, 27, 'KeyedLoadIC,0x79280af8a29,', ',0,1,', ',0,P,'));
  const early = moveEdit((l) => swapIn(l, 29, 'LoadIC,0x79280af8cef,', '0x79280af8cef', '0x115f8eb84'));
  const late = moveEdit((l) => {
    assert.ok(l[33].startsWith('code-source-info,0x115f8eb80,'), l[33]);
    assert.ok(l[28].startsWith('LoadIC,0x79280af8cef,'), l[28]);
    l.splice(34, 0, l[28].replace('0x79280af8cef', '0x115f8eb84'));
  });
  let cell = 0;
  // BEFORE is always 3 copies of the fixture; AFTER 3 copies of `after`. The driver.js is a stand-in (the replay ignores it)
  const run = (after, root) => {
    const c = join(d, `c${++cell}`);
    mkdirSync(c);
    const a = stage(c, 'a', 'mono', [base, base, base]);
    const b = stage(c, 'b', 'mono', [after, after, after]);
    return runRoot(c, ['--fn', 'delete,drvDel', a, b], `icdf-move-${cell}`, undefined, root);
  };
  const same = (fn) => `  ${fn}: SAME -- identical IC multiset (before 4 | after 4 site(s))`;

  const aa = run(base);
  assert.equal(aa.status, 0, aa.out + aa.err);
  assert.ok(has(aa.out, same('delete')) && has(aa.out, same('drvDel')), aa.out);
  assert.deepEqual(verdicts(aa.out), ['VERDICT SAME']);

  const p = run(toP);
  assert.equal(p.status, 1, p.out + p.err);
  assert.ok(has(p.out, `  before=1 after=0  delete${TB}KeyedLoadIC${TB}[]${TB}1`), p.out);
  assert.ok(has(p.out, `  before=0 after=1  delete${TB}KeyedLoadIC${TB}[]${TB}P`), p.out);
  assert.ok(has(p.out, same('drvDel')), p.out);
  assert.deepEqual(verdicts(p.out), ['VERDICT DIFF']);

  const x = run(early);
  assert.equal(x.status, 2, x.out + x.err);
  const why = 'IC pc in moved code the log had not announced (code-move from an unknown start) at log line 29';
  for (const fn of ['delete', 'drvDel']) assert.ok(has(x.out, `  ${fn}: NO-VERDICT -- after: unreadable IC log in run 1: ${why}`), x.out);
  assert.equal(x.out.includes(' -- before: '), false, x.out);
  assert.deepEqual(verdicts(x.out), ['VERDICT NO-VERDICT']);

  const k = run(late);
  assert.equal(k.status, 0, k.out + k.err);
  assert.ok(has(k.out, same('delete')) && has(k.out, same('drvDel')), k.out);
  assert.deepEqual(verdicts(k.out), ['VERDICT SAME']);

  // the old column: the same four stagings, the root before the fix
  const have = capSync('git', ['cat-file', '-e', `${MOVE_OLD}^{commit}`], { cwd: join(HERE, '..'), env: cleanEnv(), encoding: 'utf8' }, 60000, 'icdf-move-cat-file').status === 0;
  if (!have) {
    assert.notEqual(process.env.CI, 'true', `commit ${MOVE_OLD} not available (CI=true: a history row fails, never skips)`);
    t.skip(`old column not run: commit ${MOVE_OLD} not available (shallow clone?)`);
    return;
  }
  const g = capSync('git', ['show', `${MOVE_OLD}:ic-diff.sh`], { cwd: join(HERE, '..'), env: cleanEnv(), maxBuffer: 1 << 26 }, 60000, 'icdf-move-show');
  assert.equal(g.status, 0, String(g.stderr));
  assert.equal(createHash('sha256').update(g.stdout).digest('hex').slice(0, 8), MOVE_OLD8);
  const old = join(d, 'ic-diff.old.sh');
  writeFileSync(old, g.stdout);
  const unknown = 'unreadable IC log in run 1: code-move from an unknown start at log line 24';
  for (const [name, after] of [['A/A', base], ['1 -> P', toP], ['early', early], ['late', late]]) {
    const r = run(after, old);
    assert.equal(r.status, 2, `${name}\n${r.out}${r.err}`);
    for (const side of ['before', 'after']) {
      assert.ok(r.out.split('\n').some((l) => l.startsWith(`  delete: NO-VERDICT -- ${side}: ${unknown}`)), `${name} ${side}\n${r.out}`);
    }
    assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT'], name);
  }
}));

// ---- the replay node fails closed -----------------------------------------------------------------------------------
function replay(cwd, args, env) {
  const r = capSync('/bin/bash', [REPLAY, ...args], { cwd, env: cleanEnv(env), encoding: 'utf8' }, 60000, 'icdf-replay');
  return { status: r.status, out: r.stdout, err: r.stderr };
}
test('replay node: exit 9 with a named stderr line on every argv it must not answer; exit 7 on a leaked env var', () => withTmp((d) => {
  const side = join(d, 's');
  mkdirSync(side);
  writeFileSync(join(side, 'run.1.log'), logBuf('mono.run1.log'));
  const lf = `--logfile=${d}/run.log`;
  const fl = PROV.flags.split(' ');
  const rows = [
    [[], /^replay-node: no arguments/],
    [['--version', 'x'], /^replay-node: --version takes no other argument/],
    [['--v8-options', 'x'], /^replay-node: --v8-options takes no other argument/],
    [['-p', 'process.version'], /^replay-node: eval \/ print is not a trace run/],
    [['-e', '1'], /^replay-node: eval \/ print is not a trace run/],
    [['--allow-natives-syntax', ...fl, lf, './driver.js'], /^replay-node: not the root's trace argv/],
    [[...fl.slice(0, 2), lf, './driver.js'], /^replay-node: not the root's trace argv/],
    [[...fl, '--logfile=rel/run.log', './driver.js'], /^replay-node: trace run needs an absolute --logfile/],
    [[...fl, lf, 'driver.js'], /^replay-node: the driver is not \.\/<file>/],
    [['--run', 'x'], /^replay-node: not the root's trace argv/],
    [['--log-ic', '--no-concurrent-recompilation', '--no-node-snapshot', lf, './driver.js'], /^replay-node: not the root's trace argv/], // the v1.6.0 argv
  ];
  for (const [args, re] of rows) {
    const r = replay(side, args);
    assert.equal(r.status, 9, `${args.join(' ')}: ${r.status} ${r.err}`);
    assert.match(r.err, re, args.join(' '));
  }
  // the first good trace run is answered (exit 0, one isolate file); the second has no staged log -> exit 9
  assert.equal(replay(side, [...fl, lf, './driver.js']).status, 0);
  assert.equal(readdirSync(d).filter((n) => /^isolate-0x7508000000-\d+-run\.log$/.test(n)).length, 1);
  const r2 = replay(side, [...fl, lf, './driver.js']);
  assert.equal(r2.status, 9);
  assert.match(r2.err, /^replay-node: no staged log \.\/run\.2\.log/);
  for (const k of ['NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS']) {
    const r = replay(side, ['--version'], { [k]: '' });
    assert.equal(r.status, 7, k);
    assert.equal(r.out, 'env leaked\n', k);
  }
  assert.deepEqual([replay(side, ['--version']).status, replay(side, ['--version']).out], [0, `${PROV.node}\n`]);
}));

test('replay fail-closed through the root: AFTER staged with only run.1.log -> the replay exits 9 on run 2, the root reads NO-VERDICT (driver exited 9 in run 2), never a verdict', () => withTmp((d) => {
  const r = runRoot(d, ['--fn', 'get', stage(d, 'a', 'mono', runs('mono', [1, 2, 3])), stage(d, 'b', 'mono', runs('mono', [1]))], 'icdf-missing');
  assert.equal(r.status, 2, r.out + r.err);
  assert.ok(has(r.out, '  get: NO-VERDICT -- after: driver exited 9 in run 2'), r.out); // src/ic-diff.sh:398
  assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT']);
}));

test('retention: no icdf- dir is left in os.tmpdir() by this file', () => {
  assert.ok(MADE.length > 0, 'withTmp ran'); assert.deepEqual(MADE.filter((p) => existsSync(p)), []);
});
