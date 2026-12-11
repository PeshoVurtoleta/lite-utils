// test/allocation-diff-s1.test.mjs -- S1-DELTA (1.5.2) oracle for the guard preload gcn.cjs of ../allocation-diff.sh:
// the exit-time window match "<count> <delta>\n" on fd 3. Runs the SHIPPED bytes (the GCN_CJS heredoc of the root,
// extracted verbatim) in a node:vm harness with a stubbed require / process / fs.
// ORACLE: PLAN-s1-delta-v1 (ASSERTIONS A4, A6, A7; D1, D2; Q-FH2B-TIE (a) DISTINCT; Q-S1-PEXIT (a); Q-S1-CTLHOME (a)),
// never the output of the code. The DISTINCT reference below is this file's own implementation of the ruled text, with
// string keys (the shipped code compares fields in place). S-a..S-f and their expected tokens
// 'NV NV NV NV OK NV' (delta 1 on S-e) are PROPOSAL-fh2-sandwich 10.1 / probes/coarse.py 155-162.
// Ruled text (Q-FH2B-TIE (a)): "C empty -> delta 0; C = {k} and no key of Q[-k:] occurs in Q[:-k] or R[k:] -> delta = k
// (traced records only count); otherwise NO-VERDICT". C = the overlap lengths k (1 <= k <= min(|Q|,|R|)) with
// Q[-k:] == R[:k] on the 5-field key [gcType, used before, used after, total before, total after]. The count printed
// before the delta = traced records of P + traced records of Q (the unchanged count arithmetic).
// Rows: A4-order, A4-S (S-a..S-f), A4-LONGEST (mutant twin), A4-brute (44,044 pairs x 2 alphabets), A4-nobeforeGC,
// A4-usedHeapSize, A4-qnull, A4-ipc, A6 (GC budget in a child), A7-retention, A7-dirs (diff run + --self-test).
// TIER: DETERMINISTIC (a stack-guard GC can land anywhere in A6: it counts young GCs after gc(), a flake there is this
// test's bug).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Script } from 'node:vm';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, chmodSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { capSync } from './spawn-cap.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'allocation-diff.sh');
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const ENV = { ...process.env };
for (const k of ['NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'NODE', 'GIT_EDITOR',
    'EDITOR', 'VISUAL', 'BASH_ENV', 'ENV', 'TMPDIR', 'CDPATH', 'SHELLOPTS', 'BASHOPTS', 'POSIXLY_CORRECT']) delete ENV[k];
for (const k of Object.keys(ENV)) if (k.startsWith('BASH_FUNC_')) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;   // node re-adds a deleted NODE_V8_COVERAGE; an own undefined key is never passed on

const TRACED = ['Scavenge', 'MinorMarkSweep', 'MarkSweepCompact'];

// ---- the shipped bytes: the heredoc body exactly as gcn_cjs() writes it (must be found exactly once) ----
const ROOT_TXT = readFileSync(ROOT, 'utf8');
const HEAD_MARK = "cat <<'GCN_CJS'\n";
const TAIL_MARK = '\nGCN_CJS\n';
function countOf(s, x) { return s.split(x).length - 1; }
function extractGcn(txt) {
    assert.equal(countOf(txt, HEAD_MARK), 1, 'heredoc opener found exactly once');
    assert.equal(countOf(txt, TAIL_MARK), 1, 'heredoc terminator found exactly once');
    const a = txt.indexOf(HEAD_MARK) + HEAD_MARK.length;
    const b = txt.indexOf(TAIL_MARK);
    assert.ok(b > a, 'terminator after opener');
    return txt.slice(a, b + 1);   // the last body line keeps its newline, as a heredoc does
}
const GCN = extractGcn(ROOT_TXT);
function once(src, from, to) {   // exact single-match replacement; 0 or > 1 matches fails
    assert.equal(countOf(src, from), 1, 'mutant anchor must match exactly once: ' + from);
    return src.split(from).join(to);
}

// ---- records and lists ----
// a record by the 5-field key tuple (gcType, used before, used after, total before, total after)
function rec(t, ub, ua, tb, ta) {
    return { gcType: t, beforeGC: { heapStatistics: { usedHeapSize: ub, totalHeapSize: tb } }, afterGC: { heapStatistics: { usedHeapSize: ua, totalHeapSize: ta } } };
}
const S = (n) => rec('Scavenge', n, n + 1, n + 2, n + 3);
const a_ = S(10); const b_ = S(20); const c_ = S(30); const y_ = S(40); const z_ = S(50);
const X = rec('Scavenge', 8327968, 7353144, 10534912, 10534912);          // fh2 r3-led-2682 run 1 fence key
const M = rec('MarkSweepCompact', 9000000, 7000000, 10534912, 10534912);   // an H2-inj-like key
const head = [a_, b_, c_];
const isTraced = (x) => TRACED.includes(x.gcType);
const tr = (xs) => xs.filter(isTraced).length;
// S-a..S-f: [id, expected k when the window is read exactly, Q, R] (coarse.py 155-162); DISTINCT -> NV NV NV NV 1 NV
const CASES = [['S-a', 0, [...head, X, X], [X, X, y_]], ['S-b', 1, [...head, X, X], [X, X]],
    ['S-c', 2, [...head, z_, X, X], [X, X, y_]], ['S-d', 0, [...head, X, X], [X, y_]],
    ['S-e', 1, [...head, X, X, M], [M, y_]], ['S-f', 1, [...head, X, X, X], [X, y_]]];
const WANT_TOK = ['NV', 'NV', 'NV', 'NV', '1', 'NV'];
const P_LIST = [S(1), rec('IncrementalMarking', 5, 6, 7, 8), S(2)];   // tr(P) = 2: a non-traced record is not counted

// ---- the independent references (string keys; the ruled text, not the shipped code) ----
const keyOf = (x) => [x.gcType, x.beforeGC.heapStatistics.usedHeapSize, x.afterGC.heapStatistics.usedHeapSize,
    x.beforeGC.heapStatistics.totalHeapSize, x.afterGC.heapStatistics.totalHeapSize].join('|');
function overlaps(q, r) {   // C: every k with Q[-k:] == R[:k]
    const kq = q.map(keyOf); const kr = r.map(keyOf); const out = [];
    for (let k = 1; k <= Math.min(kq.length, kr.length); k++) {
        let ok = true;
        for (let j = 0; j < k; j++) if (kq[kq.length - k + j] !== kr[j]) { ok = false; break; }
        if (ok) out.push(k);
    }
    return out;
}
function refDistinct(q, r) {   // -> a number or 'NV'
    const C = overlaps(q, r);
    if (C.length === 0) return 0;
    if (C.length >= 2) return 'NV';
    const k = C[0];
    const blk = new Set(q.slice(q.length - k).map(keyOf));
    for (const x of q.slice(0, q.length - k)) if (blk.has(keyOf(x))) return 'NV';
    for (const x of r.slice(k)) if (blk.has(keyOf(x))) return 'NV';
    return tr(q.slice(q.length - k));
}
function refLongest(q, r) {
    const C = overlaps(q, r);
    return C.length === 0 ? 0 : tr(q.slice(q.length - Math.max(...C)));
}

// ---- the vm harness ----
const WRAP_HEAD = '(function (require, process, Buffer, setImmediate) {';
function compile(src, tail) {
    return new Script(WRAP_HEAD + src + '\n' + (tail || '') + '\n})', { filename: 'gcn.cjs' }).runInThisContext();
}
const GCN_MARK = '@@LITE-MARK gcn\n';
// lists: the stop() results in stop-call order (P, Q, R; or P, R when beforeExit never fires). A list that is an
// Error is thrown by that stop(); any other value is served as { statistics: <list> }.
function drive(src, lists, o = {}) {
    const fire = o.beforeExit === undefined ? 1 : o.beforeExit;
    const names = fire > 0 ? ['P', 'Q', 'R'] : ['P', 'R'];   // by start-call order
    const ev = []; const L = {}; const st = { started: 0, stopped: 0, fd3: [], fd1: [] };
    let sN = 0; let pN = 0;
    class FakeProf {
        constructor() { this.name = null; }
        start() { this.name = names[sN++]; st.started++; ev.push(this.name + '.start'); }
        stop() {
            assert.notEqual(this.name, null, 'stop() of a profiler that was never started');
            st.stopped++; ev.push(this.name + '.stop');
            const l = lists[pN++];
            if (l instanceof Error) throw l;
            return { statistics: l };
        }
    }
    const fs = {
        writeSync(fd, data, off, len) {
            const text = typeof data === 'string' ? data : Buffer.from(data).toString('latin1', off, off + len);
            if (fd === 1) { st.fd1.push(text); ev.push(text === GCN_MARK ? 'write(1,gcn)' : 'write(1,' + JSON.stringify(text) + ')'); }
            else if (fd === 3) { st.fd3.push(text); ev.push('write(3)'); }
            else ev.push('write(' + fd + ')');
        },
    };
    const req = (m) => {
        if (m === 'worker_threads') return { isMainThread: true };
        if (m === 'v8') return { GCProfiler: FakeProf };
        if (m === 'fs') return fs;
        throw new Error('unexpected require ' + m);
    };
    const proc = { on(e, f) { (L[e] || (L[e] = [])).push(f); } };
    if (o.channel !== undefined) proc.channel = o.channel;   // absent (undefined) unless a row sets it
    const imm = [];
    const exposed = compile(src, o.expose ? 'return { gcnMatch: gcnMatch };' : '')(req, proc, Buffer, (f) => { imm.push(f); });
    for (let i = 0; i < fire; i++) for (const f of (L.beforeExit || [])) f();
    for (const f of (L.exit || [])) f();
    st.ev = ev; st.exposed = exposed; st.listeners = L; st.imm = imm.length;
    return st;
}
const tokenOf = (st) => { assert.equal(st.fd3.length, 1, 'exactly one fd-3 write'); return st.fd3[0]; };
function run3(src, P, Q, R, o) { return drive(src, [P, Q, R], o); }
const GCN_SHAPE = (n, tok) => n + ' ' + tok + '\n';

test('A4-load the extracted gcn bytes: heredoc found once, ASCII only, one beforeExit and one exit listener', { skip }, () => {
    assert.ok(GCN.length > 1000 && GCN.startsWith("'use strict';\n") && GCN.endsWith('});\n'), 'shape of the extract');
    assert.ok(/^[\x0a\x20-\x7e]*$/.test(GCN), 'ASCII only');
    const st = run3(GCN, P_LIST, [], []);
    assert.equal(st.listeners.beforeExit.length, 1);
    assert.equal(st.listeners.exit.length, 1);
});

test('A4-order: events are exactly P.start, Q.start, P.stop, R.start, write(1,gcn), Q.stop, R.stop, write(3)', { skip }, () => {
    const want = ['P.start', 'Q.start', 'P.stop', 'R.start', 'write(1,gcn)', 'Q.stop', 'R.stop', 'write(3)'];
    const st = run3(GCN, P_LIST, [...head, X, X, M], [M, y_]);
    assert.deepEqual(st.ev, want);
    assert.equal(st.started, 3); assert.equal(st.stopped, 3);
    // a 2nd beforeExit (the loop turn the preload asks for) adds no profiler and no event
    const st2 = run3(GCN, P_LIST, [...head, X, X, M], [M, y_], { beforeExit: 2 });
    assert.deepEqual(st2.ev, want);
    assert.equal(tokenOf(st2), tokenOf(st));
});

test('A4-S S-a..S-f: fd 3 reads "<tr(P)+tr(Q)> <tok>" with tok = NV NV NV NV 1 NV', { skip }, () => {
    const got = [];
    for (let i = 0; i < CASES.length; i++) {
        const [id, , Q, R] = CASES[i];
        assert.equal(refDistinct(Q, R), WANT_TOK[i] === 'NV' ? 'NV' : Number(WANT_TOK[i]), 'reference on ' + id);
        const st = run3(GCN, P_LIST, Q, R);
        assert.equal(tokenOf(st), GCN_SHAPE(tr(P_LIST) + tr(Q), WANT_TOK[i]), id);
        got.push(WANT_TOK[i]);
    }
    assert.equal(got.join(' '), 'NV NV NV NV 1 NV');
});

test('A4-LONGEST a LONGEST-rule twin of gcnMatch gives 2, 2, 1 on S-a, S-b, S-d (this file would be red on it)', { skip }, () => {
    const twin = [
        'function gcnMatch(q, r) {',
        '  const nq = q.length;',
        '  const nr = r.length;',
        '  let k = 0;',
        '  for (let c = 1; c <= nq && c <= nr; c++) {',
        '    let j = 0;',
        '    while (j < c && gcnSame(q[nq - c + j], r[j])) j++;',
        '    if (j === c) k = c;',
        '  }',
        '  let n = 0;',
        '  for (let i = nq - k; i < nq; i++) {',
        "    const t = q[i].gcType;",
        "    if (t === 'Scavenge' || t === 'MinorMarkSweep' || t === 'MarkSweepCompact') n++;",
        '  }',
        '  return n;',
        '}',
        'function gcnMatchDistinct(q, r) {',
    ].join('\n');
    const mut = once(GCN, 'function gcnMatch(q, r) {', twin);
    const want = { 'S-a': 2, 'S-b': 2, 'S-d': 1 };
    for (const [id, , Q, R] of CASES) {
        if (!(id in want)) continue;
        assert.equal(refLongest(Q, R), want[id], 'reference LONGEST on ' + id);
        const st = run3(mut, P_LIST, Q, R);
        assert.equal(tokenOf(st), GCN_SHAPE(tr(P_LIST) + tr(Q), String(want[id])), 'LONGEST twin on ' + id);
        // the shipped bytes refuse (NV) on the same lists: the twin differs
        assert.equal(tokenOf(run3(GCN, P_LIST, Q, R)), GCN_SHAPE(tr(P_LIST) + tr(Q), 'NV'), 'shipped on ' + id);
    }
});

test('A4-brute 364 x 121 = 44,044 (Q, R) pairs per alphabet: gcnMatch == the independent DISTINCT reference', { skip }, () => {
    const { gcnMatch } = drive(GCN, [P_LIST, [], []], { expose: true }).exposed;
    assert.equal(typeof gcnMatch, 'function');
    const alphabets = [
        [rec('Scavenge', 100, 90, 200, 200), rec('MinorMarkSweep', 100, 90, 200, 200), rec('MarkSweepCompact', 100, 90, 200, 200)],
        [rec('Scavenge', 100, 90, 200, 200), rec('IncrementalMarking', 100, 90, 200, 200), rec('MarkSweepCompact', 300, 250, 400, 400)],
    ];
    const lists = (A, maxLen) => {
        let out = [[]]; let layer = [[]];
        for (let n = 1; n <= maxLen; n++) { const nx = []; for (const l of layer) for (const k of A) nx.push([...l, k]); out = out.concat(nx); layer = nx; }
        return out;
    };
    for (const A of alphabets) {
        const QS = lists(A, 5); const RS = lists(A, 4);
        assert.equal(QS.length, 364); assert.equal(RS.length, 121);
        let pairs = 0; let nv = 0; let zero = 0; let pos = 0; let sampled = 0;
        for (const Q of QS) for (const R of RS) {
            const want = refDistinct(Q, R);
            const got = gcnMatch(Q, R);
            assert.equal(got === -1 ? 'NV' : got, want, 'Q=' + Q.map(keyOf).join(',') + ' R=' + R.map(keyOf).join(','));
            pairs++;
            if (want === 'NV') nv++; else if (want === 0) zero++; else pos++;
            if (pairs % 97 === 0) {   // the glue (fd-3 digit writer, NV spelling) on a stride sample of the pairs
                const st = drive(GCN, [[], Q, R]);
                assert.equal(tokenOf(st), GCN_SHAPE(tr(Q), String(want)));
                sampled++;
            }
        }
        assert.equal(pairs, 44044);
        assert.ok(nv >= 1000 && zero >= 1000 && pos >= 1000, 'coverage floor: NV ' + nv + ' zero ' + zero + ' positive ' + pos);
        assert.ok(sampled >= 400, 'sampled ' + sampled);
    }
});

test('A4-nobeforeGC a record without beforeGC (in Q, or in R) reads "<c> NV"', { skip }, () => {
    const bad = { gcType: 'Scavenge', afterGC: { heapStatistics: { usedHeapSize: 1, totalHeapSize: 2 } } };
    const Q1 = [...head, bad, X];
    assert.equal(tokenOf(run3(GCN, P_LIST, Q1, [X, y_])), GCN_SHAPE(tr(P_LIST) + tr(Q1), 'NV'));
    const R1 = [X, bad];
    assert.equal(tokenOf(run3(GCN, P_LIST, [...head, X], R1)), GCN_SHAPE(tr(P_LIST) + tr([...head, X]), 'NV'));
    // a record whose gcType is not a string, and a non-array statistics list: fail closed too
    const nt = rec(7, 1, 2, 3, 4);
    assert.equal(tokenOf(run3(GCN, P_LIST, [...head, nt], [nt])), GCN_SHAPE(tr(P_LIST) + 3, 'NV'));
    assert.equal(tokenOf(run3(GCN, P_LIST, [...head, X], null)), GCN_SHAPE(tr(P_LIST) + 4, 'NV'));
    // the R.stop() throw is inside the try: "<c> NV", and fd 3 is still written
    assert.equal(tokenOf(run3(GCN, P_LIST, [...head, X], new Error('boom'))), GCN_SHAPE(tr(P_LIST) + 4, 'NV'));
});

test('A4-usedHeapSize Q[-1] and R[0] both lack usedHeapSize (same gcType, other fields equal) reads "<c> NV", not "<c> 1"', { skip }, () => {
    const noUsed = (t, ua, tb, ta) => ({ gcType: t, beforeGC: { heapStatistics: { totalHeapSize: tb } }, afterGC: { heapStatistics: { usedHeapSize: ua, totalHeapSize: ta } } });
    const q = [...head, noUsed('Scavenge', 77, 88, 88)];
    const r = [noUsed('Scavenge', 77, 88, 88), y_];
    assert.equal(tokenOf(run3(GCN, P_LIST, q, r)), GCN_SHAPE(tr(P_LIST) + tr(q), 'NV'));
    // the same shape on afterGC.totalHeapSize
    const noTa = (t) => ({ gcType: t, beforeGC: { heapStatistics: { usedHeapSize: 1, totalHeapSize: 2 } }, afterGC: { heapStatistics: { usedHeapSize: 3 } } });
    assert.equal(tokenOf(run3(GCN, P_LIST, [...head, noTa('Scavenge')], [noTa('Scavenge')])), GCN_SHAPE(tr(P_LIST) + 4, 'NV'));
    // control: with the field present the same pair reads delta 1
    const okQ = [...head, rec('Scavenge', 5, 77, 88, 88)];
    assert.equal(tokenOf(run3(GCN, P_LIST, okQ, [rec('Scavenge', 5, 77, 88, 88), y_])), GCN_SHAPE(tr(P_LIST) + 4, '1'));
});

test('A4-qnull process.exit() before beforeExit (Q never started): "<tr(P)> 0", order without Q (Q-S1-PEXIT (a))', { skip }, () => {
    const st = drive(GCN, [P_LIST, [X, X, y_]], { beforeExit: 0 });
    assert.equal(tokenOf(st), GCN_SHAPE(tr(P_LIST), '0'));
    assert.deepEqual(st.ev, ['P.start', 'R.start', 'write(1,gcn)', 'P.stop', 'R.stop', 'write(3)']);
    assert.equal(st.started, 2); assert.equal(st.stopped, 2);
});

test('A4-ipc process.channel set (a fork()ed IPC child, fd 3 is its channel): no write(3), write(1,gcn) and profilers stay (Q-S1-FORK (a))', { skip }, () => {
    const Q = [...head, X, X, M]; const R = [M, y_];
    const st = run3(GCN, P_LIST, Q, R, { channel: {} });
    assert.deepEqual(st.ev, ['P.start', 'Q.start', 'P.stop', 'R.start', 'write(1,gcn)', 'Q.stop', 'R.stop']);
    assert.equal(st.fd3.length, 0);
    assert.equal(st.started, 3); assert.equal(st.stopped, 3);
    // control: no channel -> exactly one write(3)
    const c = run3(GCN, P_LIST, Q, R, {});
    assert.equal(c.ev.filter((e) => e === 'write(3)').length, 1);
    assert.equal(c.fd3.length, 1);
});

test('A7-retention 50 harness cycles: profilers started minus stopped == 0 (3 on the Q path, 2 on the P path)', { skip }, () => {
    for (let i = 0; i < 50; i++) {
        const Q = [...head, X, i % 2 ? X : M]; const R = [Q[Q.length - 1], y_];
        const q = run3(GCN, P_LIST, Q, R);
        assert.equal(q.started, 3, 'Q path started, cycle ' + i);
        assert.equal(q.started - q.stopped, 0, 'Q path retained, cycle ' + i);
        const p = drive(GCN, [P_LIST, R], { beforeExit: 0 });
        assert.equal(p.started, 2, 'P path started, cycle ' + i);
        assert.equal(p.started - p.stopped, 0, 'P path retained, cycle ' + i);
    }
});

// ---- A6: GC budget of gcnMatch, in a child with --expose-gc ----
const CHILD = [
    "import { readFileSync } from 'node:fs';",
    "import { Script } from 'node:vm';",
    "import { GCProfiler } from 'node:v8';",
    "const src = readFileSync(process.argv[2], 'utf8');",
    "const Fake = class { start() {} stop() { return { statistics: [] }; } };",
    "const req = (m) => (m === 'worker_threads' ? { isMainThread: true } : m === 'v8' ? { GCProfiler: Fake } : {});",
    "const gcnMatch = new Script('(function (require, process, Buffer, setImmediate) {' + src + '\\n;return gcnMatch;\\n})').runInThisContext()(req, { on() {} }, Buffer, () => {});",
    'const rec = (t, ub, ua, tb, ta) => ({ gcType: t, beforeGC: { heapStatistics: { usedHeapSize: ub, totalHeapSize: tb } }, afterGC: { heapStatistics: { usedHeapSize: ua, totalHeapSize: ta } } });',
    "const X = rec('Scavenge', 8327968, 7353144, 10534912, 10534912);",
    "const M = rec('MarkSweepCompact', 9000000, 7000000, 10534912, 10534912);",
    "const S = (n) => rec('Scavenge', n, n + 1, n + 2, n + 3);",
    'const SEq = [S(10), S(20), S(30), X, X, M];',
    'const SEr = [M, S(40)];',
    'const FQ = []; for (let i = 0; i < 24; i++) FQ.push(S(1000 + 10 * i));',
    'const FR = [FQ[21], FQ[22], FQ[23], S(5001), S(5011), S(5021), S(5031), S(5041)];',
    'const FN = []; for (let i = 0; i < 24; i++) FN.push(S(9000 + 10 * i));',
    'const key = (x) => x.gcType + "," + x.beforeGC.heapStatistics.usedHeapSize + "," + x.beforeGC.heapStatistics.totalHeapSize + "," + x.afterGC.heapStatistics.usedHeapSize + "," + x.afterGC.heapStatistics.totalHeapSize;',
    'function twin(q, r) { let k = 0; for (let c = 1; c <= q.length && c <= r.length; c++) { let j = 0; while (j < c && key(q[q.length - c + j]) === key(r[j])) j++; if (j === c) k = c; } return k; }',
    'const N = Number(process.argv[3]); const NC = Number(process.argv[4]);',
    'function young(f) {',
    '  globalThis.gc();',
    '  const p = new GCProfiler(); p.start();',
    '  const s = f();',
    '  const st = p.stop().statistics;',
    '  let n = 0; for (let i = 0; i < st.length; i++) { const t = st[i].gcType; if (t === "Scavenge" || t === "MinorMarkSweep") n++; }',
    '  return { n, s, all: st.length };',
    '}',
    'let sink = 0;',
    'for (let i = 0; i < 30000; i++) { sink += gcnMatch(SEq, SEr) + gcnMatch(FQ, FR) + gcnMatch(FN, FR) + twin(FQ, FR); }',
    'const main = young(() => { let a = 0, b = 0, c = 0; for (let i = 0; i < N; i++) { a += gcnMatch(SEq, SEr); b += gcnMatch(FQ, FR); c += gcnMatch(FN, FR); } return [a, b, c]; });',
    'const ctl = young(() => { let t = 0; for (let i = 0; i < NC; i++) t += twin(FQ, FR) + twin(SEq, SEr); return t; });',
    'console.log(JSON.stringify({ main, ctl, sink: sink > 0, N, NC }));',
].join('\n');

test('A6 GC budget: 0 young GCs over 2,000,000 gcnMatch calls per list shape after warm-up + gc(); a string-key twin gives >= 1', { skip }, () => {
    const d = mkdtempSync(join(tmpdir(), 'ad-s1-a6-'));
    try {
        writeFileSync(join(d, 'gcn-body.cjs'), GCN);
        writeFileSync(join(d, 'child.mjs'), CHILD);
        const r = capSync(process.execPath, ['--expose-gc', join(d, 'child.mjs'), join(d, 'gcn-body.cjs'), '2000000', '200000'],
            { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: d } }, 240000, 'allocation-diff-s1 A6 child');
        assert.equal(r.status, 0, 'child failed: ' + r.stderr);
        const o = JSON.parse(r.stdout.trim().split('\n').pop());
        // S-e lists -> delta 1; the 24-record fence-like Q with a 3-record overlap -> 3; 24 vs 8 without overlap -> 0
        assert.deepEqual(o.main.s, [o.N * 1, o.N * 3, 0]);
        assert.equal(o.main.n, 0, 'young GCs during the match calls: ' + o.main.n + ' (of ' + o.main.all + ' records)');
        assert.ok(o.ctl.n >= 1, 'must-fail control (string key per compare) saw ' + o.ctl.n + ' young GCs');
    } finally { rmSync(d, { recursive: true, force: true }); }
});

// ---- A7-dirs: a 10-run diff and a --self-test leave no temp dir in their TMPDIR ----
const FAKE_NODE = [
    '#!/usr/bin/env bash',
    'd=$(dirname "$0")',
    'printf \'%s\\n\' "$*" >>"$d/log"',
    'case "$1" in --version) echo v26.8.2; exit 0 ;; esac',
    'case "$1" in --v8-options)',
    "  printf '%s\\n' '  --expose-gc (expose gc extension)' '        type: bool  default: --no-expose-gc' \\",
    "    '  --lazy-feedback-allocation (Allocate feedback vectors lazily)' '        type: bool  default: --lazy-feedback-allocation' \\",
    "    '  --max-inlined-bytecode-size (maximum size of bytecode for a single inlining)' '        type: int  default: --max-inlined-bytecode-size=460' \\",
    "    '  --allow-natives-syntax (allow natives syntax)' '        type: bool  default: --no-allow-natives-syntax' \\",
    "    '  --opt (alias for --turbofan)' '        type: bool  default: --opt' \\",
    "    '  --turbo-filter (optimization filter for TurboFan compiler)' '        type: string  default: --turbo-filter=\"*\"' \\",
    "    '  --trace-osr (trace on-stack replacement)' '        type: bool  default: --no-trace-osr'",
    '  exit 0 ;; esac',
    'cat ./trace.txt',
    'cat ./count >&3',
    'exit 0',
].join('\n') + '\n';
const LS = '[30520:0x7966000000]       39 ms: Scavenge 5.0 (6.1) -> 4.3 (6.6) MB, pooled: 0.0 MB, 0.48 / 0.00 ms (average mu = 1.000, current mu = 1.000) allocation failure; ';
const TRACE = ['@@LITE-MARK start', LS, LS, LS, '@@LITE-MARK end', LS, '@@LITE-MARK gcn'].join('\n') + '\n';   // g 4, p 1

function leftovers(dir) { return readdirSync(dir).filter((n) => /^allocation-diff(-st)?\./.test(n)); }

test('A7-dirs a 10-run diff on a fake node leaves 0 allocation-diff.* entries in its TMPDIR', { skip }, () => {
    const d = mkdtempSync(join(tmpdir(), 'ad-s1-a7d-'));
    try {
        const tmp = join(d, 'tmp'); mkdirSync(tmp);
        const fk = join(d, 'fk'); mkdirSync(fk);
        writeFileSync(join(fk, 'node'), FAKE_NODE); chmodSync(join(fk, 'node'), 0o755);
        writeFileSync(join(fk, 'log'), '');
        const drv = [];
        for (const n of ['before', 'after']) {
            const dd = join(d, n); mkdirSync(dd);
            writeFileSync(join(dd, 'driver.js'), ''); writeFileSync(join(dd, 'trace.txt'), TRACE); writeFileSync(join(dd, 'count'), '4 0\n');
            drv.push(join(dd, 'driver.js'));
        }
        const r = capSync('bash', [ROOT, '--node=' + join(fk, 'node'), '--runs', '10', ...drv],
            { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: tmp } }, 240000, 'allocation-diff-s1 A7 diff');
        assert.ok(r.status === 0 || r.status === 1, 'the diff ran to a verdict, rc ' + r.status + ' ' + r.stdout + r.stderr);
        const spawns = readFileSync(join(fk, 'log'), 'utf8').split('\n').filter((l) => l.includes('--require')).length;
        assert.ok(spawns >= 20, 'driver runs seen by the fake node: ' + spawns);
        assert.deepEqual(leftovers(tmp), []);
    } finally { rmSync(d, { recursive: true, force: true }); }
});

test('A7-dirs --self-test leaves 0 allocation-diff.* / allocation-diff-st.* entries in its TMPDIR', { skip }, () => {
    const d = mkdtempSync(join(tmpdir(), 'ad-s1-a7s-'));
    try {
        const tmp = join(d, 'tmp'); mkdirSync(tmp);
        const r = capSync('bash', [ROOT, '--self-test'], { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: tmp } }, 600000, 'allocation-diff-s1 A7 self-test');
        assert.equal(r.status, 0, 'self-test rc ' + r.status + '\n' + r.stdout.slice(-2000) + r.stderr.slice(-500));
        assert.match(r.stdout, /self-test: \d+ check\(s\) ok/);
        assert.deepEqual(leftovers(tmp), []);
    } finally { rmSync(d, { recursive: true, force: true }); }
});
