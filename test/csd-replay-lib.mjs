// test/csd-replay-lib.mjs -- pure-JS helpers of test/code-size-diff-replay.test.mjs (l13-tests G2, PLAN-G2 TASK 1,
// ruling Q-L13-R23GATE (a)). Holds no tests and spawns nothing: the PRNG, the corruption operators, the row classes,
// the fixed 62-cell schedule, the BENIGN allowlist, the VERDICT matcher and the cell classifier.
// Ported BY HAND from the research harness .handoff/research/post-1.0/l13/r23/r23.mjs (lines 17 and 44-64); nothing is
// imported from .handoff/. Every operator works on latin1 text (one JS char = one byte) and returns
//   { text, touches: [{ run, line, cls, oldRow, newRow, prev }] }   or null (N/A: the op cannot apply)
// where a touch is one changed row: oldRow null = an inserted row (prev = the row just before it), newRow null = a
// deleted row. Fields are awk 1-based ($1 = the event name). No operator ever writes a NUL byte (see the test header).
import { createHash } from 'node:crypto';

export const SEED = 23;

// mulberry32, copied by hand from r23.mjs:17 (there one global stream; here one stream per cell)
export function mulberry32(seed) {
  let st = seed >>> 0;
  return function rnd() {
    st = (st + 0x6D2B79F5) >>> 0;
    let t = st;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// the seed of cell k: the first output of a stream keyed by SEED and k (editing one cell moves only that cell)
export function cellSeed(k) {
  const r = mulberry32((SEED ^ Math.imul(k + 1, 0x9E3779B9)) >>> 0);
  return Math.floor(r() * 4294967296) >>> 0;
}
const pick = (rnd, a) => a[Math.floor(rnd() * a.length)];

// ---- row classes: the sets of src/code-size-diff.sh CODESIZE_AWK BEGIN (src :119-140) -----------------------------
export const OK_EV = new Set(['v8-version', 'v8-platform', 'new', 'delete', 'heap-available', 'heap-capacity',
  'script-source', 'code-source-info', 'code-move', 'sfi-move', 'code-deopt']);                    // src :119-129
export const NONJS = new Set(['Builtin', 'BytecodeHandler', 'RegExp', 'Stub', 'Handler', 'Wasm']); // src :131-136
export const JS_TY = new Set(['JS', 'Eval', 'Script']);                                           // src :138-140
// R1 = the target JS row of the lane function fn (`<fn> ` + `/drv.mjs:`); R2 = any other JS / Eval / Script row;
// R3 = a non-JS code-creation row; V8V = v8-version; EV = another ok_ev event; OTHER = anything else
export function rowClass(row, fn) {
  if (row === null || row === undefined) return 'OTHER';
  const f = row.split(',');
  if (f[0] === 'code-creation') {
    if (NONJS.has(f[1])) return 'R3';
    if (JS_TY.has(f[1])) {
      if (f[1] === 'JS' && f.length === 9 && f[6].startsWith(fn + ' ') && f[6].includes('/drv.mjs:')) return 'R1';
      return 'R2';
    }
    return 'OTHER';
  }
  if (f[0] === 'v8-version') return 'V8V';
  if (OK_EV.has(f[0])) return 'EV';
  return 'OTHER';
}
function rowsOf(L, cls, fn) {
  const out = [];
  for (let i = 0; i < L.length; i++) if (L[i] !== '' && rowClass(L[i], fn) === cls) out.push(i);
  return out;
}

// ---- pairs (TF / SP lanes of test/code-size-diff-fixtures.test.mjs; MG is never replayed: PLAN-G2 SPEC) ------------
export const LANES = {
  TF: { fn: 'natFn', c: 'tf-ctrl', d: 'tf-diff', args: ['--fn', 'natFn', '--v8-flags', '--allow-natives-syntax'] },
  SP: { fn: 'medFn', c: 'sp-ctrl', d: 'sp-diff',
    args: ['--fn', 'medFn', '--tiers', 'sparkplug', '--v8-flags', '--allow-natives-syntax --no-baseline-batch-compilation'] },
};
export const PAIRS = {};
for (const [ln, L] of Object.entries(LANES)) {
  PAIRS[ln + '-AB'] = { lane: ln, b: L.c, a: L.d };
  PAIRS[ln + '-BA'] = { lane: ln, b: L.d, a: L.c };
  PAIRS[ln + '-AA'] = { lane: ln, b: L.c, a: L.c };
  PAIRS[ln + '-BB'] = { lane: ln, b: L.d, a: L.d };
}
export const PAIR_NAMES = Object.keys(PAIRS);
export const SAME_PAIRS = ['TF-AA', 'TF-BB', 'SP-AA', 'SP-BB'];
export const DIFF_PAIRS = ['TF-AB', 'TF-BA', 'SP-AB', 'SP-BA'];
export const logName = (drv, k) => `${drv}.run${k}.log`;
export const LOG_NAMES = ['tf-ctrl', 'tf-diff', 'sp-ctrl', 'sp-diff'].flatMap((d) => [1, 2, 3].map((k) => logName(d, k)));

// ---- operators (ported from r23.mjs:44-64) -----------------------------------------------------------------------
const LSB = '\xe2\x80\xa8';   // U+2028 as its raw UTF-8 bytes in a latin1 string
const NUMRE = /^-?(0x[0-9a-fA-F]+|[0-9]+)$/;
const lines = (t) => t.split('\n');
const ins = (line, cls, newRow, prev) => ({ line, cls, oldRow: null, newRow, prev });
const rep = (line, cls, oldRow, newRow) => ({ line, cls, oldRow, newRow, prev: null });

// rung 3: one-row fuzz of a row of class c.cls. Each takes (L, i, rnd) and returns the touch, or null (N/A).
export const ROW = {
  fmut: (L, i, rnd, cls) => {
    const old = L[i]; const p = old.split(','); const k = 1 + Math.floor(rnd() * (p.length - 1));
    p[k] = pick(rnd, ['', 'x', '-1', '99999999999', '0x0', 'NaN', ' ', p[k] + p[k]]);
    const nw = p.join(','); if (nw === old) return null;
    L[i] = nw; return [rep(i + 1, cls, old, nw)];
  },
  dup: (L, i, rnd, cls) => { const old = L[i]; L.splice(i + 1, 0, old); return [ins(i + 2, cls, old, old)]; },
  dupx: (L, i, rnd, cls) => {
    const old = L[i]; const p = old.split(','); const k = 1 + Math.floor(rnd() * (p.length - 1));
    p[k] = NUMRE.test(p[k]) ? (p[k].startsWith('0x') ? '0x' + (parseInt(p[k], 16) + 16).toString(16) : String(+p[k] + 1)) : p[k] + 'x';
    const nw = p.join(','); L.splice(i + 1, 0, nw); return [ins(i + 2, cls, nw, old)];
  },
  u2028: (L, i, rnd, cls) => {
    const old = L[i]; const p = old.split(','); const k = 1 + Math.floor(rnd() * (p.length - 1));
    const s = p[k]; const j = Math.floor(rnd() * (s.length + 1)); p[k] = s.slice(0, j) + LSB + s.slice(j);
    const nw = p.join(','); L[i] = nw; return [rep(i + 1, cls, old, nw)];
  },
  nump: (L, i, rnd, cls) => {
    const old = L[i]; const p = old.split(',');
    const ks = p.map((x, k) => (k > 0 && NUMRE.test(x) ? k : -1)).filter((k) => k > 0);
    if (!ks.length) return null;
    const k = pick(rnd, ks); const x = p[k]; const hex = x.startsWith('0x'); const v = hex ? parseInt(x, 16) : +x;
    const nv = pick(rnd, [v + 1, v - 1, v * 10, -v, 0]);
    p[k] = hex ? '0x' + Math.abs(nv).toString(16) : String(nv);
    const nw = p.join(','); if (nw === old) return null;
    L[i] = nw; return [rep(i + 1, cls, old, nw)];
  },
  nfadd: (L, i, rnd, cls) => { const old = L[i]; L[i] = old + ',x'; return [rep(i + 1, cls, old, L[i])]; },
  nfdel: (L, i, rnd, cls) => {
    const old = L[i]; const p = old.split(','); if (p.length < 3) return null;
    p.pop(); L[i] = p.join(','); return [rep(i + 1, cls, old, L[i])];
  },
};
export const ROW_OPS = Object.keys(ROW);
function rowFuzz(text, op, c) {
  const L = lines(text); const idx = rowsOf(L, c.cls, c.fn); if (!idx.length) return null;
  const t = ROW[op](L, pick(c.rnd, idx), c.rnd, c.cls); if (t === null) return null;
  return { text: L.join('\n'), touches: t };
}
const insAt = (L, pos, row, fn) => { const prev = L[pos - 1]; L.splice(pos, 0, row); return [ins(pos + 1, rowClass(row, fn), row, prev)]; };
// rung 2: whole-log corruptions. c = { rnd, cls (crlf-one / trunc-row only), fn }
export const CORR = {
  'crlf-all': (t, c) => {
    const L = lines(t); const touches = [];
    for (let i = 0; i < L.length - 1; i++) touches.push(rep(i + 1, rowClass(L[i], c.fn), L[i], L[i] + '\r'));
    return { text: L.join('\r\n'), touches };
  },
  'crlf-one': (t, c) => {
    const L = lines(t); const idx = rowsOf(L, c.cls, c.fn); if (!idx.length) return null;
    const i = pick(c.rnd, idx); const old = L[i]; L[i] = old + '\r';
    return { text: L.join('\n'), touches: [rep(i + 1, c.cls, old, L[i])] };
  },
  'v8v-dup': (t, c) => {
    const L = lines(t); const i = L.findIndex((l) => l.startsWith('v8-version,')); if (i < 0) return null;
    return { touches: insAt(L, i + 1, L[i], c.fn), text: L.join('\n') };
  },
  'v8v-stray': (t, c) => {
    const L = lines(t); const i = L.findIndex((l) => l.startsWith('v8-version,')); if (i < 0) return null;
    const p = L[i].split(','); p[1] = String(+p[1] - 1);
    const pos = 1 + Math.floor(c.rnd() * (L.length - 2));
    return { touches: insAt(L, pos, p.join(','), c.fn), text: L.join('\n') };
  },
  'trunc-row': (t, c) => {
    const L = lines(t); const idx = rowsOf(L, c.cls, c.fn); if (!idx.length) return null;
    const i = pick(c.rnd, idx); const old = L[i]; L[i] = old.slice(0, 1 + Math.floor(c.rnd() * (old.length - 1)));
    return { text: L.join('\n'), touches: [rep(i + 1, c.cls, old, L[i])] };
  },
  'trunc-tail': (t, c) => {
    const L = lines(t); const cut = Math.floor(L.length * (0.5 + 0.4 * c.rnd())); const touches = [];
    for (let i = cut; i < L.length; i++) if (L[i] !== '') touches.push({ line: i + 1, cls: rowClass(L[i], c.fn), oldRow: L[i], newRow: null, prev: null });
    if (!touches.length) return null;
    return { text: L.slice(0, cut).join('\n') + '\n', touches };
  },
  'trunc-nonl': (t, c) => {
    const L = lines(t); while (L.length && L[L.length - 1] === '') L.pop(); if (!L.length) return null;
    const k = L.length - 1; const old = L[k]; L[k] = old.slice(0, Math.max(1, Math.floor(old.length / 2)));
    return { text: L.join('\n'), touches: [rep(k + 1, rowClass(old, c.fn), old, L[k])] };
  },
  'inject-foreign': (t, c) => { const L = lines(t); const pos = 1 + Math.floor(c.rnd() * (L.length - 2)); return { touches: insAt(L, pos, 'weird-event,1,2,3', c.fn), text: L.join('\n') }; },
  'inject-blank': (t, c) => { const L = lines(t); const pos = 1 + Math.floor(c.rnd() * (L.length - 2)); return { touches: insAt(L, pos, '', c.fn), text: L.join('\n') }; },
  'inject-garbage': (t, c) => { const L = lines(t); const pos = 1 + Math.floor(c.rnd() * (L.length - 2)); return { touches: insAt(L, pos, '\x01\x02junk,\xff', c.fn), text: L.join('\n') }; },
};
export const CORR_OPS = Object.keys(CORR);
const CLASSED_CORR = new Set(['crlf-one', 'trunc-row']);

// ---- the fixed, stratified schedule -------------------------------------------------------------------------------
// cells 0..41: rung 3, ROW_OPS x [R1, R2, R3] x [SAME, DIFF]; cells 42..61: rung 2, CORR_OPS x [SAME, DIFF]
export const MAX_REDRAWS = 16;
export function cellSpecs() {
  const s = [];
  for (const op of ROW_OPS) for (const cls of ['R1', 'R2', 'R3']) for (const kind of ['SAME', 'DIFF']) s.push({ rung: 3, op, cls, kind });
  for (const op of CORR_OPS) for (const kind of ['SAME', 'DIFF']) s.push({ rung: 2, op, cls: CLASSED_CORR.has(op) ? '' : '-', kind });
  return s.map((x, k) => ({ k, ...x }));
}
// logs: { <log name>: latin1 text }. One draw = pair, side, scope, the run of scope one, the class of a classed
// CORR op, then the op on each affected run. Any run N/A -> the whole draw is N/A and the cell redraws.
function drawCell(spec, rnd, logs) {
  const pairName = pick(rnd, spec.kind === 'SAME' ? SAME_PAIRS : DIFF_PAIRS);
  const P = PAIRS[pairName]; const fn = LANES[P.lane].fn;
  const side = rnd() < 0.5 ? 'before' : 'after';
  const scope = rnd() < 0.6 ? 'all' : 'one';
  const one = Math.floor(rnd() * 3);
  const cls = spec.cls === '' ? pick(rnd, ['R1', 'R2', 'R3']) : spec.cls;
  const drv = side === 'before' ? P.b : P.a;
  const texts = [1, 2, 3].map((k) => logs[logName(drv, k)]);
  const touches = [];
  for (let i = 0; i < 3; i++) {
    if (scope === 'one' && i !== one) continue;
    const c = { rnd, cls, fn };
    const r = spec.rung === 3 ? rowFuzz(texts[i], spec.op, c) : CORR[spec.op](texts[i], c);
    if (r === null) return null;
    if (r.text.includes('\x00')) throw new Error(`cell ${spec.k}: a NUL byte in a mutated log (no op may inject NUL)`);
    texts[i] = r.text;
    for (const t of r.touches) touches.push({ run: i + 1, ...t });
  }
  return { ...spec, cls, pair: pairName, lane: P.lane, side, scope, one: scope === 'one' ? one + 1 : 0, texts, touches };
}
export function genCell(spec, logs) {
  const rnd = mulberry32(cellSeed(spec.k));
  for (let d = 0; d <= MAX_REDRAWS; d++) {
    const c = drawCell(spec, rnd, logs);
    if (c !== null) { c.redraws = d; return c; }
  }
  throw new Error(`cell ${spec.k} (${spec.op} ${spec.cls} ${spec.kind}): N/A on ${MAX_REDRAWS + 1} draws`);
}
export function buildSchedule(logs) { return cellSpecs().map((s) => genCell(s, logs)); }
// the descriptor of a cell (no log text): the digest of all 62 pins the generator apart from the root
export function descriptor(c) {
  return { k: c.k, rung: c.rung, op: c.op, cls: c.cls, kind: c.kind, pair: c.pair, side: c.side, scope: c.scope, one: c.one,
    redraws: c.redraws, touches: c.touches.map((t) => [t.run, t.line, t.cls, t.oldRow, t.newRow, t.prev]) };
}
export function scheduleDigest(cells) {
  return createHash('sha256').update(JSON.stringify(cells.map(descriptor)), 'latin1').digest('hex');
}

// ---- BENIGN allowlist (PLAN-G2 SPEC; fields awk 1-based) ------------------------------------------------------------
//   A1 an exact duplicate of an R2 / R3 row (Q-L13-DUPROW (a); LEDGER F). Never a v8-version or other event row. Not an R1
//      row (icsd-names C5): the first of the two rows is a target with no code-source-info row of its own -> X.
//   A2 an R3 (non-JS) code-creation row, replaced OR inserted, that passes the format checks of src :275-280 (NF 7,
//      $3 / $6 ^[0-9]+$, $5 ^0x[0-9a-fA-F]+$, no TAB: src :267-268; the awk reads nothing else of a non-JS row). Widened to inserts by
//      ADDENDA A4 (Q-L13T-G2-DUPX (a)). An exact duplicate stays A1 (one entry per touch); an inserted R2 (JS) row is
//      never allowlisted.
//   A3 an R1 / R2 row, NF stays 9; the one changed field is $8 and is still hex (src :287). Not $5 (icsd-names
//      C3): the code-source-info row below names the old address -> X (src :257).
//   A4 an R1 / R2 row, only $4 changed (CODESIZE_AWK reads no $4: 0 references, TASK 0; census cell 24)
// Dropped by ADDENDA A5 (Q-L13T-G2-HIT (a): an entry stays only if the census or the C2 research rows hit it):
//   A5 (an R2 row, only $7 changed to no target `<fn> ` prefix, src :315-326) -- hit by neither;
//   A6 (an ok_ev row other than v8-version, $1 unchanged, src :270-272) -- unreachable here: no operator picks such a
//      row (rowsOf: R1 / R2 / R3 only); crlf-all, trunc-tail and trunc-nonl touch them, and each of those must read 1 or 2.
export const ALLOW_FINAL = ['A1', 'A2', 'A3', 'A4'];
const DIG = /^[0-9]+$/;
const HEX = /^0x[0-9a-fA-F]+$/;
// the src :275-280 checks of a non-JS code-creation row (a row they refuse is an X, never SAME)
function r3FormatOk(row) {
  const f = row.split(',');
  return f[0] === 'code-creation' && NONJS.has(f[1]) && f.length === 7 && DIG.test(f[2]) && HEX.test(f[4]) && DIG.test(f[5]);
}
export function benignMatches(t) {
  const m = [];
  if (t.newRow === null) return m;
  if (t.newRow.includes('\t')) return m;   // src :267-268: a code-creation row with a TAB is refused (X)
  if (t.oldRow === null) {
    if ((t.cls === 'R2' || t.cls === 'R3') && t.newRow === t.prev) m.push('A1');
    else if (t.cls === 'R3' && r3FormatOk(t.newRow)) m.push('A2');
    return m;
  }
  if (t.newRow === t.oldRow) return m;
  if (t.cls === 'R3' && r3FormatOk(t.newRow)) m.push('A2');
  const a = t.oldRow.split(','); const b = t.newRow.split(',');
  if ((t.cls === 'R1' || t.cls === 'R2') && a.length === 9 && b.length === 9) {
    const ch = [];
    for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) ch.push(k + 1);
    if (ch.length === 1 && ch[0] === 8 && HEX.test(b[7])) m.push('A3');
    if (ch.length === 1 && ch[0] === 4) m.push('A4');
  }
  return m;
}
export function isBenign(t, allow = ALLOW_FINAL) { return benignMatches(t).some((id) => allow.includes(id)); }

// ---- VERDICT matcher (law 2) --------------------------------------------------------------------------------------
// exactly one `VERDICT <word>` line across stdout + stderr (die() prints NO-VERDICT to stderr), word in SAME / DIFF /
// NO-VERDICT and agreeing with the exit 0 / 1 / 2. Anything else is { ok: false, why }.
const WORD_OF = { 0: 'SAME', 1: 'DIFF', 2: 'NO-VERDICT' };
export function parseVerdict(status, stdout, stderr) {
  const v = (String(stdout || '') + '\n' + String(stderr || '')).split('\n').filter((l) => /^VERDICT\b/.test(l));
  if (typeof status !== 'number') return { ok: false, why: `no exit status (${status})` };
  if (v.length !== 1) return { ok: false, why: `${v.length} VERDICT lines (exit ${status})` };
  const m = /^VERDICT (SAME|DIFF|NO-VERDICT)$/.exec(v[0]);
  if (!m) return { ok: false, why: `not a VERDICT SAME / DIFF / NO-VERDICT line: ${JSON.stringify(v[0])}` };
  if (!(status in WORD_OF)) return { ok: false, why: `exit ${status} is not 0 / 1 / 2 (VERDICT ${m[1]})` };
  if (WORD_OF[status] !== m[1]) return { ok: false, why: `exit ${status} disagrees with VERDICT ${m[1]}` };
  return { ok: true, exit: status, word: m[1] };
}

// ---- classifier ---------------------------------------------------------------------------------------------------
// baseExit = the exit of the cell's unmodified pair; res = parseVerdict(...).
//   MATCHER-FAIL  the matcher refused the run (always red)
//   VIOLATION     a DIFF / NO-VERDICT base turned SAME (always red)
//   BENIGN        a SAME base stayed SAME and every touch matches exactly one entry of `allow` (ids: the entries)
//   SAME-ON-CORRUPT  a SAME base stayed SAME outside the allowlist (red, names the touch)
//   CORR-OK       any other run: the corruption was seen (DIFF or NO-VERDICT)
export function classify(cell, res, baseExit, allow = ALLOW_FINAL) {
  if (!res.ok) return { cls: 'MATCHER-FAIL', why: res.why };
  if (baseExit !== 0 && baseExit !== 1 && baseExit !== 2) return { cls: 'MATCHER-FAIL', why: `base exit ${baseExit} is not 0 / 1 / 2` };
  if ((baseExit === 1 || baseExit === 2) && res.exit === 0) return { cls: 'VIOLATION', why: `base exit ${baseExit} turned SAME` };
  if (baseExit === 0 && res.exit === 0) {
    const ids = [];
    for (const t of cell.touches) {
      const hit = benignMatches(t).filter((id) => allow.includes(id));
      if (hit.length !== 1) return { cls: 'SAME-ON-CORRUPT', why: `touch run${t.run} line${t.line} ${t.cls} ${fieldDiff(t)} matches ${hit.length} allow entries` };
      ids.push(hit[0]);
    }
    return { cls: 'BENIGN', ids: [...new Set(ids)] };
  }
  return { cls: 'CORR-OK' };
}

// ---- census text helpers (ASCII out) ------------------------------------------------------------------------------
export const esc = (s) => (s === null ? '<none>' : s.replace(/[^\x20-\x7e]/g, (ch) => '\\x' + ch.charCodeAt(0).toString(16).padStart(2, '0')));
export function fieldDiff(t) {
  if (t.oldRow === null) return t.newRow === t.prev ? 'insert(exact dup)' : 'insert';
  if (t.newRow === null) return 'delete';
  const a = t.oldRow.split(','); const b = t.newRow.split(',');
  if (a.length !== b.length) return `NF ${a.length}->${b.length}`;
  const out = [];
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) out.push(`$${k + 1} ${esc(a[k])} -> ${esc(b[k])}`);
  return out.join('; ') || 'unchanged';
}
