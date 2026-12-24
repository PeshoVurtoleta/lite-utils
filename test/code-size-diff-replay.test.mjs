// test/code-size-diff-replay.test.mjs -- the code-size-diff replay gate (l13-tests G2, PLAN-G2; ruling Q-L13-R23GATE (a)).
// TIER: DETERMINISTIC (a fixed seed, fixed logs, pinned exits; no timing). Test-only: no root, src or fixture changes.
// What: the 12 TF / SP v26.8.2 fixture logs of test/fixtures/code-size-diff/node-26.8.2/ (MG is never replayed: the
// research never used it) are replayed through the BUILT root ../code-size-diff.sh with `--node
// test/fixtures/code-size-diff/replay-node.sh` (ZERO real node spawns): 8 base pairs (TF / SP x AB / BA / AA / BB: the
// laws L-ID and L-SWAP) and 62 seeded corruption cells (test/csd-replay-lib.mjs: 42 rung-3 one-row cells = 7 ops x 3
// row classes x SAME / DIFF base, 20 rung-2 whole-log cells = 10 ops x SAME / DIFF base; one mulberry32 stream per
// cell from SEED 23, an N/A draw redraws at most 16 times).
// ORACLE (independent of the root's output text): (1) the matcher -- exactly one `VERDICT SAME|DIFF|NO-VERDICT` line
// across stdout + stderr, its word agreeing with the exit 0 / 1 / 2 (any other form, exit 7 / 8 / 9 of the replay node
// included, is a matcher failure naming the cell); (2) the classes -- a DIFF base turned SAME is a VIOLATION (red); a
// SAME base that stays SAME must match the BENIGN allowlist per touched row (a JS field-by-field diff of old and new
// row, never the root's reason text). REGRESSION PINS, not an oracle: (3) the 62-digit exit pin (derived before the
// run from the 8539ac0f pin and the script-url rule of root cee446a5: icsd-names PLAN-cs REPLAY; only its SAME-base exit-0
// cells are cross-checked, by the allowlist) + the sha256 of the 62 cell descriptors (generator drift
// is told apart from root drift). Pins move only through a reviewed recut naming the root commit.
// Portability: logs are read and written as latin1. No operator injects NUL (a guard asserts it): the rewrite awk of
// replay-node.sh sits between the staged log and the root and BWK awk and the NUL-clean Linux awk disagree on NUL, so
// there is no one oracle (the root's own NUL refusal is pinned by its self-test). The u2028, \xff and CR bytes pass
// both awks under LC_ALL=C. trunc-nonl through the replay node means "half a last line": the replay awk's `print` puts
// the final newline back.
// Overrides: CSDR_ROOT=<path> (another root), CSDR_REPLAY=<path> (another replay node), CSDR_CENSUS=<file> (write the
// census TSV), CSDR_CELL=<k> (SHOW one cell). Each set one is a diagnostic line; under CI=true any CSDR_* is a FAIL.
// Spawns: capSync only, TOOL_CAP 300000 ms per root run; cwd and TMPDIR are a fresh `csdr-` dir per run, removed in
// `finally`. Env: NODE, NODE_OPTIONS, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS and the editor variables are
// dropped; NODE_V8_COVERAGE = undefined (node re-adds a deleted key).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, readFileSync, readdirSync, mkdirSync, writeFileSync, copyFileSync, rmSync, statSync, existsSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SEED, mulberry32, cellSpecs, buildSchedule, genCell, scheduleDigest, rowClass, LANES, PAIRS, PAIR_NAMES, DIFF_PAIRS,
  SAME_PAIRS, LOG_NAMES, logName, ROW_OPS, CORR_OPS, benignMatches, isBenign, parseVerdict, classify, fieldDiff, esc,
  ALLOW_FINAL,
} from './csd-replay-lib.mjs';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.CSDR_ROOT || join(HERE, '..', 'code-size-diff.sh');
const FX = join(HERE, 'fixtures', 'code-size-diff');
const LOGDIR = join(FX, 'node-26.8.2');
const LIVE = join(FX, 'live');
const REPLAY = process.env.CSDR_REPLAY || join(FX, 'replay-node.sh');
const TOOL_CAP = 300000;
const A8_CALLS = 9;   // test/code-size-diff-fixtures.test.mjs A8: a --runs 3 diff = 9 replay calls (1 -p + 2 --v8-options + 6 trace)
const PREFIX = 'csdr-';
const CI_STRICT = process.env.CI === 'true';
const winSkip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const DIRS_AT_START = new Set(readdirSync(tmpdir()).filter((n) => n.startsWith(PREFIX)));

// ---- pins (a recut names the root: code-size-diff.sh cee446a5, icsd-names, on d4901e7) ---------------------------------
const PRNG_PIN = [0.09272266505286098, 0.06831189128570259, 0.6321120406500995];   // mulberry32(SEED 23), first 3
const BASE_PIN = { 'TF-AB': 1, 'TF-BA': 1, 'TF-AA': 0, 'TF-BB': 0, 'SP-AB': 1, 'SP-BA': 1, 'SP-AA': 0, 'SP-BB': 0 };
const EXIT_PIN = '22222122010122220122222201212122222222222222222222222222222222';  // the exits of cells 0..61, one digit each
const DIGEST_PIN = '069d2da5d4ee31977ce8b1e1c15a96ea721447ba199e5ad6760bc67861472335';  // scheduleDigest() of the 62 cells
// the allowlist is ALLOW_FINAL of csd-replay-lib.mjs (A1-A4; ADDENDA A4 + A5): an entry stays when the census or the
// C2 research rows hit it (the CELLS row checks both)

function cleanEnv(extra) {
  const e = { ...process.env };
  for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'GIT_EDITOR', 'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL']) delete e[k];
  for (const k of Object.keys(e)) if (k.startsWith('CSDR_')) delete e[k];
  e.NODE_V8_COVERAGE = undefined;
  return { ...e, ...(extra || {}) };
}

// FILLER 196 precedent: a stray override is visible in the spec output; under CI=true it is a FAIL
test('ENV overrides of this file: CSDR_* set -> one diagnostic line each; CI=true -> FAIL', (t) => {
  const set = Object.keys(process.env).filter((k) => k.startsWith('CSDR_')).sort();
  for (const k of set) t.diagnostic(`${k}=${process.env[k]}`);
  if (CI_STRICT) assert.deepEqual(set, [], 'CI=true: no CSDR_* override may be set');
});

// ---- logs (latin1) ------------------------------------------------------------------------------------------------
const LOGBUF = Object.fromEntries(LOG_NAMES.map((n) => [n, readFileSync(join(LOGDIR, n))]));
const LOGS = Object.fromEntries(LOG_NAMES.map((n) => [n, LOGBUF[n].toString('latin1')]));

// ---- one root run: a fresh csdr- dir, BEFORE / AFTER staged as run.<k>.log + run.<k>.src (the fixture name) -------
// (staging ported from test/code-size-diff-fixtures.test.mjs:133-147)
function stage(dir, side, drv, texts) {
  const d = join(dir, side);
  mkdirSync(d);
  copyFileSync(join(LIVE, drv + '.mjs'), join(d, 'drv.mjs'));
  texts.forEach((tx, i) => {
    writeFileSync(join(d, `run.${i + 1}.log`), Buffer.from(tx, 'latin1'));
    writeFileSync(join(d, `run.${i + 1}.src`), logName(drv, i + 1) + '\n');
  });
  return join(d, 'drv.mjs');
}
const pristine = (drv) => [1, 2, 3].map((k) => LOGS[logName(drv, k)]);
// pairName + optional mutated texts of one side -> { status, out, err, calls, res }
function replay(pairName, mut, what, root) {
  const P = PAIRS[pairName];
  const d = mkdtempSync(join(tmpdir(), PREFIX));
  try {
    const bt = mut && mut.side === 'before' ? mut.texts : pristine(P.b);
    const at = mut && mut.side === 'after' ? mut.texts : pristine(P.a);
    const b = stage(d, 'BEFORE', P.b, bt);
    const a = stage(d, 'AFTER', P.a, at);
    const calls = join(d, 'calls.txt');
    const r = capSync('/bin/bash', [root || ROOT, '--node', REPLAY, '--runs', '3', '--out', join(d, 'O'), ...LANES[P.lane].args, b, a],
      { cwd: d, env: cleanEnv({ TMPDIR: d, CSDF_CALLS: calls }), encoding: 'latin1' }, TOOL_CAP, what);
    const n = existsSync(calls) ? readFileSync(calls, 'latin1').split('\n').filter((l) => l !== '').length : 0;
    return { status: r.status, out: r.stdout, err: r.stderr, calls: n, res: parseVerdict(r.status, r.stdout, r.stderr) };
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
}
let BASES = null;   // the 8 base runs, run once (LAWS row; the CELLS row reuses them)
function bases() {
  if (BASES) return BASES;
  BASES = {};
  for (const p of PAIR_NAMES) BASES[p] = replay(p, null, 'base ' + p);
  return BASES;
}
let SCHED = null;
const schedule = () => (SCHED || (SCHED = buildSchedule(LOGS)));

// ---- P0 premises --------------------------------------------------------------------------------------------------
test('P0 premises: PRNG pin, latin1 round trip of the 12 logs, R1 / R2 / R3 in every log, no NUL in any mutated log', { skip: winSkip }, () => {
  const r = mulberry32(SEED); const got = [r(), r(), r()];
  assert.deepEqual(got, PRNG_PIN, `mulberry32(${SEED}) first 3 outputs: ${JSON.stringify(got)}`);
  assert.equal(LOG_NAMES.length, 12);
  for (const n of LOG_NAMES) {
    assert.ok(Buffer.from(LOGS[n], 'latin1').equals(LOGBUF[n]), `${n}: latin1 round trip is byte-equal`);
    const fn = n.startsWith('tf-') ? LANES.TF.fn : LANES.SP.fn;
    const cnt = { R1: 0, R2: 0, R3: 0 };
    for (const l of LOGS[n].split('\n')) { const c = rowClass(l, fn); if (c in cnt) cnt[c]++; }
    assert.ok(cnt.R1 > 0 && cnt.R2 > 0 && cnt.R3 > 0, `${n}: R1 / R2 / R3 rows present ${JSON.stringify(cnt)}`);
  }
  for (const c of schedule()) for (const tx of c.texts) assert.ok(!tx.includes('\x00'), `cell ${c.k}: no NUL byte in a mutated log`);
});

// ---- LAWS (rung 2 on the unmodified pairs) ------------------------------------------------------------------------
test('LAWS: the 8 base pairs match BASE_PIN; L-ID: AA / BB exit 0 with one VERDICT SAME; L-SWAP: AB exit = BA exit', { skip: winSkip }, () => {
  const B = bases();
  const got = {};
  for (const p of PAIR_NAMES) {
    assert.ok(B[p].res.ok, `base ${p}: matcher: ${B[p].res.why}\n${B[p].out}${B[p].err}`);
    assert.ok(B[p].calls >= 1 && B[p].calls <= A8_CALLS, `base ${p}: ${B[p].calls} replay calls (1..${A8_CALLS})`);
    got[p] = B[p].status;
  }
  assert.deepEqual(got, BASE_PIN);
  for (const p of SAME_PAIRS) {
    assert.equal(B[p].status, 0, `L-ID ${p}`);
    assert.deepEqual(B[p].out.split('\n').filter((l) => /^VERDICT/.test(l)), ['VERDICT SAME'], `L-ID ${p}: one VERDICT SAME on stdout`);
  }
  for (const ln of ['TF', 'SP']) assert.equal(B[ln + '-AB'].status, B[ln + '-BA'].status, `L-SWAP ${ln}`);
});

// ---- the C2 research rows ------------------------------------------------------------------------------------------
// The 9 research rows (2 of them non-benign since icsd-names C5: R29, R53), literally from .handoff/research/post-1.0/l13/r23/evidence/triage-show.txt (lines 4-5, 29, 53,
// 57, 84-85, 109, 140-141, 164-165, 189); line 165 carries the CR of its crlf-one cell. The C2 row asserts them; the
// CELLS row counts their entries as hits (ADDENDA A5: an entry stays if the census OR these rows hit it).
const TF_P = 'file:///private/tmp/csd-fx-node-26.8.2.cPDpk2AQ/drv.mjs';
const SP_P = 'file:///private/tmp/csd-fx-node-26.8.2.rtlu0roK/drv.mjs';
const R4 = `code-creation,JS,10,67063,0x348d0ec9ed70,12,natFn ${TF_P}:3:15,0x30e7aba10af8,~`;
const R5 = `code-creation,JS,10,67063,0x348d0ec9ed70,12,natFn ${TF_P}:3:15,0x1e90cb44a6db0,~`;
const R29 = `code-creation,JS,10,66139,0x1879ee6df380,69,medFn ${SP_P}:4:15,0xe9b4d0cf2c0,~`;
const R52 = `code-creation,JS,13,67851,0x11700d320,220,natFn ${TF_P}:3:15,0x30e7aba10af8,*'`;
const R53 = `code-creation,JS,10,67063,0x348d0ec9ed70,12,natFn ${TF_P}:3:15,0x30e7aba10af8,~`;
const R56 = 'code-creation,JS,10,67152,0x10026acdd578,234,ModuleJob node:internal/modules/esm/module_job:354:14,0x37090eae9a70,~';
const R57 = `code-creation,Script,10,67089,0x10026acdd3e8,141, ${TF_P}:1:1,0x35c26abd0a28,~`;
const R84 = 'code-creation,Builtin,3,3821,0x107e89d60,196,NumberPrototypeValueOf';
const R85 = 'code-creation,Builtin,33,3821,0x107e89d60,196,NumberPrototypeValueOf';
const R109 = `code-creation,Script,10,65477,0x200d9addd980,152, ${SP_P}:1:1,0x2396f7790a10,~`;
const R140 = 'code-creation,Builtin,3,2845,0x107e00980,456,InstanceOf';
const R141 = 'code-creation,Builtin,3,2845,0x107e00981,456,InstanceOf';
const R164 = 'code-creation,Builtin,3,4422,0x105b9f7e0,136,ArrayBufferIsView';
const R165 = R164 + '\r';
const R189 = `code-creation,JS,10,65879,0x200d9addf500,33,noLoop ${SP_P}:11:16,0x2396f7790b70,~`;
const V8V = 'v8-version,14,6,202,34,-node.28,0';
const touchRep = (fn, oldRow, newRow) => ({ run: 1, line: 1, cls: rowClass(oldRow, fn), oldRow, newRow, prev: null });
const touchIns = (fn, newRow, prev) => ({ run: 1, line: 2, cls: rowClass(newRow, fn), oldRow: null, newRow, prev });
const setF = (row, k, v) => { const p = row.split(','); p[k - 1] = v; return p.join(','); };
const getF = (row, k) => row.split(',')[k - 1];
const RESEARCH = [
  ['4-5 nump R1 $8', touchRep('natFn', R4, R5), 'A3'],
  ['57 dup R2', touchIns('natFn', R57, R57), 'A1'],
  ['84-85 fmut R3 $3', touchRep('natFn', R84, R85), 'A2'],
  ['109 dup R2', touchIns('medFn', R109, R109), 'A1'],
  ['140-141 nump R3 $5', touchRep('natFn', R140, R141), 'A2'],
  ['164-165 crlf-one R3', touchRep('medFn', R164, R165), 'A2'],
  ['189 dup R2', touchIns('medFn', R189, R189), 'A1'],
];

// ---- CELLS --------------------------------------------------------------------------------------------------------
function censusLine(c, r, cl) {
  const t0 = c.touches[0];
  const fd = t0 ? fieldDiff(t0) : '-';
  const more = c.touches.length > 1 ? ` (+${c.touches.length - 1} more)` : '';
  return [c.k, c.kind, c.pair, c.op, c.cls, c.side, c.scope + (c.one ? c.one : ''), c.redraws,
    t0 ? `run${t0.run} line${t0.line} ${t0.cls}` : '-', fd + more, r.status, cl.cls + (cl.ids ? ':' + cl.ids.join('+') : ''),
    (cl.why || '').replace(/\t/g, ' ')].join('\t');
}
let RESULTS = null;   // [{ c, r, cl }] of the CELLS row (C1 reuses the cells, never the results)
test('CELLS: 62 cells, the coverage census, 0 VIOLATION, 0 matcher failure, the allowlist, the exit pin and the descriptor digest', { skip: winSkip }, (t) => {
  const cells = schedule();
  // coverage: 62 cells, every op >= 2, every rung-3 (op x class x kind) exactly once
  assert.equal(cells.length, 62);
  const perOp = {};
  for (const c of cells) perOp[c.op] = (perOp[c.op] || 0) + 1;
  for (const op of [...ROW_OPS, ...CORR_OPS]) assert.ok(perOp[op] >= 2, `op ${op}: ${perOp[op]} cells`);
  const r3 = new Set(cells.filter((c) => c.rung === 3).map((c) => `${c.op}/${c.cls}/${c.kind}`));
  assert.equal(r3.size, 42);
  assert.equal(cells.filter((c) => c.kind === 'SAME').length, 31);
  for (const c of cells) assert.ok((c.kind === 'SAME' ? SAME_PAIRS : DIFF_PAIRS).includes(c.pair), `cell ${c.k}: pair ${c.pair} is a ${c.kind} base`);
  assert.equal(new Set(cells.map((c) => c.pair)).size, 8);
  assert.equal(new Set(cells.map((c) => c.side)).size, 2);
  assert.equal(new Set(cells.map((c) => c.scope)).size, 2);
  const B = bases();
  RESULTS = [];
  const bad = [];
  const hits = {};
  for (const c of cells) {
    const r = replay(c.pair, { side: c.side, texts: c.texts }, `cell ${c.k} ${c.pair} ${c.op}`);
    const cl = classify(c, r.res, B[c.pair].status, ALLOW_FINAL);
    RESULTS.push({ c, r, cl });
    if (r.calls > A8_CALLS) bad.push(`cell ${c.k}: ${r.calls} replay calls > ${A8_CALLS}`);
    if (cl.cls === 'MATCHER-FAIL' || cl.cls === 'VIOLATION' || cl.cls === 'SAME-ON-CORRUPT') {
      const t0 = c.touches[0];
      bad.push(`cell ${c.k} ${c.pair} ${c.op} ${c.cls} ${cl.cls}: ${cl.why}; first touch ${t0 ? `run${t0.run} line${t0.line} ${fieldDiff(t0)}` : '-'}`);
    }
    if (cl.ids) for (const id of cl.ids) hits[id] = (hits[id] || 0) + 1;
  }
  if (process.env.CSDR_CENSUS) {
    const head = ['k', 'kind', 'pair', 'op', 'class', 'side', 'scope', 'redraws', 'touch', 'field old -> new', 'exit', 'verdict-class', 'why'].join('\t');
    writeFileSync(process.env.CSDR_CENSUS, [head, ...RESULTS.map(({ c, r, cl }) => censusLine(c, r, cl))].join('\n') + '\n');
  }
  const exits = RESULTS.map(({ r }) => (typeof r.status === 'number' && r.status >= 0 && r.status <= 9 ? String(r.status) : 'X')).join('');
  const digest = scheduleDigest(cells);
  assert.deepEqual(bad, [], 'no VIOLATION, matcher failure, SAME-on-corrupt or spawn-budget breach');
  assert.equal(exits, EXIT_PIN, 'exit pin of cells 0..61');
  assert.equal(digest, DIGEST_PIN, 'descriptor digest of the 62 cells (generator drift)');
  // ADDENDA A5: every final entry is hit by the census or by a C2 research row; every census hit is a final entry
  const rhits = {};
  for (const [, x] of RESEARCH) for (const id of benignMatches(x)) rhits[id] = (rhits[id] || 0) + 1;
  t.diagnostic(`allowlist hits: census ${JSON.stringify(hits)} research ${JSON.stringify(rhits)}`);
  assert.deepEqual([...new Set([...Object.keys(hits), ...Object.keys(rhits)])].sort(), [...ALLOW_FINAL].sort(),
    `every final allowlist entry is hit (census + C2): census ${JSON.stringify(hits)} research ${JSON.stringify(rhits)}`);
});

// ---- C1: the always-SAME stand-in root (must-fail control) ---------------------------------------------------------
test('C1 control: an always-SAME stand-in root reddens the 4 AB / BA base pins, is judged VIOLATION on its base and DIFF-cell runs, and classify() reads all 31 DIFF-base cells as VIOLATION', { skip: winSkip }, () => {
  const d = mkdtempSync(join(tmpdir(), PREFIX));
  try {
    const fake = join(d, 'always-same.sh');
    writeFileSync(fake, '#!/bin/bash\necho "VERDICT SAME"\nexit 0\n');
    chmodSync(fake, 0o755);
    const red = [];
    for (const p of DIFF_PAIRS) {
      const r = replay(p, null, 'C1 stand-in ' + p, fake);
      assert.ok(r.res.ok, `C1 ${p}: the stand-in output passes the matcher`);
      if (r.status !== BASE_PIN[p]) red.push(p);
      assert.equal(classify({ touches: [] }, r.res, BASE_PIN[p]).cls, 'VIOLATION', `C1 ${p}: stand-in base run judged VIOLATION`);
    }
    assert.deepEqual(red, DIFF_PAIRS, 'the stand-in reddens 4 of 4 AB / BA base pins');
    const diffCells = schedule().filter((c) => c.kind === 'DIFF');
    assert.equal(diffCells.length, 31);
    for (const c of diffCells.slice(0, 2)) {
      const r = replay(c.pair, { side: c.side, texts: c.texts }, `C1 stand-in cell ${c.k}`, fake);
      assert.equal(classify(c, r.res, BASE_PIN[c.pair]).cls, 'VIOLATION', `C1 cell ${c.k}: stand-in run judged VIOLATION`);
    }
    const standIn = parseVerdict(0, 'VERDICT SAME\n', '');
    assert.equal(classify({ touches: [] }, standIn, 2).cls, 'VIOLATION', 'C1: a NO-VERDICT base turned SAME is VIOLATION');
    assert.equal(classify({ touches: [] }, standIn, 7).cls, 'MATCHER-FAIL', 'C1: an unmeasured base exit is refused');
    const v = diffCells.filter((c) => classify(c, standIn, BASE_PIN[c.pair], ALLOW_FINAL).cls === 'VIOLATION').length;
    assert.equal(v, 31, 'classify() of the 31 DIFF-base cells with a stand-in result = VIOLATION 31 of 31');
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

// ---- C2: allowlist teeth (the research rows RESEARCH are defined above the CELLS row) -------------------------------
test('C2 allowlist teeth: 7 of the 9 research SAME-on-corrupt rows are benign (A1 x3, A2 x3, A3 x1); 19 non-benign touches are not; an inserted format-valid R3 row is A2 (ADDENDA A4)', () => {
  const got = RESEARCH.map(([n, t]) => [n, isBenign(t, ALLOW_FINAL), benignMatches(t).join('+')]);
  assert.deepEqual(got, RESEARCH.map(([n, , id]) => [n, true, id]), 'isBenign 7 of 7, each by its one entry');
  // ADDENDA A4: an inserted (dupx-style, not exact) R3 row that passes src :275-280 is A2; its NF 8 twin is not benign
  const r3ins = touchIns('natFn', setF(R84, 3, '4'), R84);
  assert.equal(r3ins.cls, 'R3');
  assert.deepEqual([isBenign(r3ins, ALLOW_FINAL), benignMatches(r3ins).join('+')], [true, 'A2'], 'inserted format-valid R3 row -> A2');
  assert.equal(isBenign(touchIns('natFn', setF(R84, 3, '4') + ',x', R84), ALLOW_FINAL), false, 'inserted NF 8 R3 row is not benign');
  const notBenign = [
    ['R1 $6 size +1', touchRep('natFn', R4, setF(R4, 6, String(+getF(R4, 6) + 1)))],
    ['R1 $7 col +1', touchRep('natFn', R4, setF(R4, 7, `natFn ${TF_P}:3:16`))],
    ["R1 $9 *' -> *", touchRep('natFn', R52, setF(R52, 9, '*'))],
    ['R2 $3 kind +1', touchRep('natFn', R56, setF(R56, 3, '11'))],
    ['R3 nfadd (NF 8)', touchRep('natFn', R84, R84 + ',x')],
    ['crlf-one on R1', touchRep('natFn', R4, R4 + '\r')],
    ['dupx of R1', touchIns('natFn', setF(R4, 3, '11'), R4)],
    ['v8-version exact dup', touchIns('natFn', V8V, V8V)],
    ['dupx of R2 (inserted, $4 +1; ADDENDA A5)', touchIns('natFn', setF(R56, 4, '67153'), R56)],
    ['R1 $8 -> -1 (A3 needs hex, src :287)', touchRep('natFn', R4, setF(R4, 8, '-1'))],
    ['R3 $3 -> x (A2, src :277)', touchRep('natFn', R84, setF(R84, 3, 'x'))],
    ['R3 $5 -> NaN (A2, src :277)', touchRep('natFn', R84, setF(R84, 5, 'NaN'))],
    ['R3 $6 -> -1 (A2, src :277)', touchRep('natFn', R84, setF(R84, 6, '-1'))],
    ['R1 $4 and $6 changed (A4 is $4 only)', touchRep('natFn', R4, setF(setF(R4, 4, '67064'), 6, '13'))],
    ['R3 $7 holds a TAB (src :267-268)', touchRep('natFn', R84, setF(R84, 7, 'Number\tPrototypeValueOf'))],
    ['29 dup R1 (icsd-names C5: the first of the two has no code-source-info row)', touchIns('medFn', R29, R29)],
    ['53 dup R1 (icsd-names C5)', touchIns('natFn', R53, R53)],
    ['R1 $5 +1 (icsd-names C3: the code-source-info row names the old address)', touchRep('natFn', R4, setF(R4, 5, '0x348d0ec9ed71'))],
    ['R2 $5 +1 (icsd-names C3)', touchRep('natFn', R56, setF(R56, 5, '0x10026acdd579'))],
  ];
  assert.equal(touchRep('natFn', R4, R5).cls, 'R1');
  assert.equal(touchRep('natFn', R56, R56).cls, 'R2');
  assert.equal(touchIns('natFn', V8V, V8V).cls, 'V8V');
  assert.equal(touchIns('natFn', setF(R56, 4, '67153'), R56).cls, 'R2');
  const nb = notBenign.map(([n, t]) => [n, isBenign(t, ALLOW_FINAL)]);
  assert.deepEqual(nb, notBenign.map(([n]) => [n, false]), 'isBenign false 19 of 19');
});

// ---- C3: matcher teeth ---------------------------------------------------------------------------------------------
test('C3 matcher teeth: parseVerdict rejects 6 of 6 bad forms and accepts exit 2 + VERDICT NO-VERDICT on stderr', () => {
  const bad = [
    ['no VERDICT line', parseVerdict(0, 'code-size-diff: done\n', '')],
    ['2 VERDICT lines', parseVerdict(1, 'VERDICT DIFF\nVERDICT DIFF\n', '')],
    ['exit 1 + VERDICT SAME', parseVerdict(1, 'VERDICT SAME\n', '')],
    ['exit 9 + replay-node stderr', parseVerdict(9, '', 'replay-node: bad option (the last argument is not a driver path): -x\n')],
    ['exit 7 env leaked', parseVerdict(7, 'env leaked\n', '')],
    ['exit 0 + VERDICT NO-VERDICT', parseVerdict(0, '', 'code-size-diff: x\nVERDICT NO-VERDICT\n')],
  ];
  assert.deepEqual(bad.map(([n, r]) => [n, r.ok]), bad.map(([n]) => [n, false]), 'rejects 6 of 6');
  const good = parseVerdict(2, '', 'code-size-diff: cannot read\nVERDICT NO-VERDICT\n');
  assert.deepEqual(good, { ok: true, exit: 2, word: 'NO-VERDICT' });
  assert.deepEqual(parseVerdict(0, 'VERDICT SAME\n', ''), { ok: true, exit: 0, word: 'SAME' });
  assert.deepEqual(parseVerdict(1, 'x\n\nVERDICT DIFF\n', ''), { ok: true, exit: 1, word: 'DIFF' });
});

// ---- CSDR_CELL=<k>: SHOW one cell (port of r23:170) ----------------------------------------------------------------
const SHOW = process.env.CSDR_CELL;
test('SHOW one cell (CSDR_CELL=<k>): its touched rows, exit and VERDICT lines as diagnostics', { skip: SHOW === undefined ? 'CSDR_CELL not set' : winSkip }, (t) => {
  const k = Number(SHOW);
  assert.ok(Number.isInteger(k) && k >= 0 && k < 62, `CSDR_CELL=${SHOW} is a cell 0..61`);
  const c = genCell(cellSpecs()[k], LOGS);
  t.diagnostic(`SHOW cell ${k}: ${c.kind} ${c.pair} ${c.op} ${c.cls} ${c.side} ${c.scope}${c.one || ''} redraws=${c.redraws} touches=${c.touches.length}`);
  for (const x of c.touches.slice(0, 6)) {
    t.diagnostic(`  run${x.run} line${x.line} ${x.cls} ${fieldDiff(x)} [${benignMatches(x).join('+')}]`);
    t.diagnostic(`    OLD ${esc(x.oldRow).slice(0, 300)}`);
    t.diagnostic(`    NEW ${esc(x.newRow).slice(0, 300)}`);
  }
  const r = replay(c.pair, { side: c.side, texts: c.texts }, `SHOW cell ${k}`);
  t.diagnostic(`  exit ${r.status} calls ${r.calls} matcher ${r.res.ok ? r.res.word : 'FAIL ' + r.res.why}`);
  for (const l of (r.out + '\n' + r.err).split('\n').filter((l) => /^VERDICT|NO-VERDICT --|^code-size-diff:/.test(l)).slice(0, 12)) t.diagnostic('  ' + esc(l));
});

// ---- retention ----------------------------------------------------------------------------------------------------
test('retention: no csdr- dir is left in os.tmpdir() by this file', () => {
  const left = readdirSync(tmpdir()).filter((n) => n.startsWith(PREFIX) && !DIRS_AT_START.has(n) && statSync(join(tmpdir(), n)).isDirectory());
  assert.deepEqual(left, []);
});
