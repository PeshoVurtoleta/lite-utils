// test/heap-count-diff-counter.test.mjs -- hcd G2a B2 (PLAN-G2a T3-T5, ASSERTIONS 4-7, A-B15, A-A14, r5): the heap-count-diff
// root on the REAL node (--node process.execPath): the e2e verdicts, the A14 / Worker / fork() seam rows, the parity of the
// counter cut out of the root between its two marker lines against a JSON.parse histogram, the 5 fail-closed throws of that
// counter, and the retention of the temp dir. Every expected value is typed by hand from the plan / the T0 facts (a count
// follows from the driver that was written; a throw text is T0's), never read from a run of the code under test.
//   E1 DIFF   Foo 1000 vs 1200 -> rc 1, `before=1000 after=1200  Foo`, VERDICT DIFF.      E2 A/A -> SAME rc 0.
//   E3 `--ctor Foo,Nope` -> rc 2 with the 0-and-0 line (Nope reads 0 | 0).  E4 drop-before-exit: 1000 dropped, 1 kept ->
//      before 1 | after 1 SAME.  E5 drift through a counter file (a private dir) -> null-control NO-VERDICT naming run 2, both
//      counts.  E6 the REPORTED size line, once per side (format only, never a number).  E7 --self-test -> rc 0, last line
//      `self-test: 18 check(s) ok`.  Mutants (a private copy of the root, ONE exact-once edit): M-ZERO the 0|0 guard dropped,
//      M-NULL the null-control compare dropped; each row asserts the unmutated root passes the same oracle.
//   A14 a driver that reassigns v8.writeHeapSnapshot (its replacement allocates 7 more Foo) leaves `N Foo` unchanged; twin = the
//      exit-time lookup (`const file = require("v8").writeHeapSnapshot(`): it counts 1000 + 7.
//   W / F the main count is unchanged and fd 3 holds one N line per name, one B, one R ok, with a Worker / a fork() child that
//      inherits the preload (the fork child gets the tool's fd 3 as its own fd 3 and the ipc channel at fd 4, so a second report
//      would land in the run's fd 3). Controls (r5): W = isMainThread line AND env-take removed; F = env-take removed.
//   P parity: the counter cut out between `@@hc-count-begin` / `@@hc-count-end` runs in a child (`node harness.cjs`) at chunks
//      64 / 4096 / 1048576 over the 8 kept snapshots (2 driver pairs x 2 runs x 2 sides) and equals the JSON.parse histogram of
//      the type == object nodes (>= 20 names per snapshot asserted); the tool's own N lines equal it for every identifier name
//      given as --ctor (the names come from the first snapshot's histogram, capped, plus the names the mixed driver makes).
//      Mutants of the extracted text: stride (an unequal tuple width) and no-type (every node type counted).
//   T5 fail-closed: crafted bytes (a real kept snapshot with the last 1 B / 10 % / 50 % cut off, `x` right after `"nodes":[`, node_count + 1,
//      the last nodes integer dropped, one Foo node's name index past the end of strings) go to the extracted counter: it
//      throws T0's text exactly and returns no count; the identity control (the unmutated bytes) counts Foo 1000 and does not
//      throw. One mutant per row: that throw neutralised in the extracted text. Every planted edit asserts it changed the bytes.
//      The three truncation rows share one mutant that changes the text of all 3 throw sites (a throw replaced by a return in a
//      skip loop never ends); it proves the exact-text assertion, and each row asserts that mutant's own text came out.
//   R retention (ASSERTION 7): 20 refusals and the real runs without --out leave TMPDIR empty and no *.heapsnapshot under the
//      driver dirs. Controls: the mutant WITHOUT the trap rm leaves the temp dir but no snapshot (it proves the TMPDIR check);
//      the mutant without the trap rm AND without the counter's unlink leaves a snapshot in it (it proves the snapshot check).
// Old code: HEAD has no root heap-count-diff.sh, bash exits 127: every row is red (none skips). No pending markers, no timing assertion.
// Spawns only through capSync (C-S5). Await-free. One mkdtemp top (removed in after()); a private dir and TMPDIR per case.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import {
    mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, realpathSync, readdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = fileURLToPath(import.meta.url);
const PKG = join(dirname(HERE), '..');
const ROOT = join(PKG, 'heap-count-diff.sh');
const NODE = process.execPath;
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const BS = String.fromCharCode(92);

function cleanEnv(extra = {}) {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_')) e[k] = undefined;
    for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_V8_COVERAGE', 'EDITOR', 'VISUAL', 'GIT_EDITOR',
        'GIT_SEQUENCE_EDITOR', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'NODE_TEST_CONTEXT', 'TMPDIR', 'OUTDIR',
        'HC_DIR', 'HC_CTORS', 'HC_KEEP', 'ME', 'OUT_NAMES', 'REPORT', 'POSIXLY_CORRECT', 'SHELLOPTS', 'BASHOPTS',
        'BASH_ENV', 'ENV', 'CDPATH']) {
        e[k] = undefined;   // never a bare delete: npm test exports NODE
    }
    e.GIT_CONFIG_GLOBAL = '/dev/null';
    e.GIT_CONFIG_NOSYSTEM = '1';
    return { ...e, ...extra };
}
const spawn = (cmd, args, opts, what, cap) =>
    capSync(cmd, args, { encoding: 'utf8', env: cleanEnv(), maxBuffer: 1 << 28, ...opts }, cap, what);

let TOP = null, seq = 0;
function mkTop() { if (TOP === null) TOP = realpathSync(mkdtempSync(join(tmpdir(), 'hcd-cnt-'))); return TOP; }
function mk(name) { const d = join(mkTop(), `${name}-${++seq}`); mkdirSync(d, { recursive: true }); return d; }
before(() => { mkTop(); });
after(() => {
    const top = TOP;
    if (top !== null) rmSync(top, { recursive: true, force: true });
    TOP = null;
    assert.ok(top === null || !existsSync(top), `A5: the mkdtemp top ${top} was not removed`);
});

const memo = new Map();
const once = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
const walk = (d) => readdirSync(d, { recursive: true }).map(String);
const snaps = (d) => walk(d).filter((p) => p.endsWith('.heapsnapshot'));
const ROOT_TEXT = existsSync(ROOT) ? readFileSync(ROOT, 'utf8') : '';   // no root (old code): every row fails by name

// ---- one case: dir/{tmp, d (drivers), o (--out target, never pre-created)} ----
function mkCase(label) {
    const dir = mk(label);
    const c = { dir, tmp: join(dir, 'tmp'), d: join(dir, 'd'), o: join(dir, 'o') };
    mkdirSync(c.tmp); mkdirSync(c.d);
    return c;
}
function drv(c, name, src) { const p = join(c.d, name); writeFileSync(p, src); return p; }
const BASE = ['--node', NODE, '--runs', '2'];
// one tool run under a private TMPDIR; the TMPDIR must be empty afterwards (the temp dir goes on every exit path)
function go(c, args, o = {}) {
    const r = spawn('bash', [o.root ?? ROOT, ...args], { cwd: c.dir, env: cleanEnv({ TMPDIR: c.tmp }) },
        o.what ?? 'heap-count-diff', o.cap ?? 300000);
    if (!o.keepTmp) assert.deepEqual(readdirSync(c.tmp), [], `the TMPDIR kept entries after the run\n${msg(r)}`);
    return r;
}
const msg = (r) => `rc=${r.status}\n--- stdout\n${String(r.stdout).slice(0, 3000)}\n--- stderr\n${String(r.stderr).slice(0, 3000)}`;

// ---- mutants: ONE exact-once split / join edit of a copy of the root (or of the extracted counter) ----
function edit(text, label, from, to, times = 1) {
    const parts = text.split(from);
    assert.equal(parts.length - 1, times, `mutant ${label}: the anchor must match exactly ${times}x, matched ${parts.length - 1}x: ${from}`);
    return parts.join(to);
}
function mutRoot(label, edits) {
    assert.ok(ROOT_TEXT !== '', `no root ${ROOT}`);
    const c = mk(`root-${label}`);
    const p = join(c, 'heap-count-diff.sh');
    let t = ROOT_TEXT;
    for (const [l, from, to] of edits) t = edit(t, l, from, to);
    writeFileSync(p, t);
    return p;
}
const TRAP_RM = 'rm -rf ' + BS + '"' + BS + '$T' + BS + '"';
const ENVTAKE = ['envtake', 'delete process.env.HC_DIR; delete process.env.HC_CTORS; delete process.env.HC_KEEP;', ''];
const UNLINK = 'if (!keep) fs.unlinkSync(file);';
const M_ZERO = ['zero-guard', 'if [[ "${C1[0]}" == 0 && "${C1[1]}" == 0 ]]; then', 'if false; then'];
const M_NULL = ['nullctl', 'elif [[ "$n" != "${C1[$i]}" ]]; then why=', 'elif false; then why='];

// ---- drivers (CommonJS: run as ./name.cjs from their own dir) ----
const mkFoo = (n) => `class Foo {}\nglobalThis.keep = [];\nfor (let i = 0; i < ${n}; i++) globalThis.keep.push(new Foo());\n`;
const DROP = 'class Foo {}\nlet a = [];\nfor (let i = 0; i < 1000; i++) a.push(new Foo());\nglobalThis.one = new Foo();\na = null;\n';
const mkDrift = (file) => 'const fs = require("fs");\nlet n = 0;\n'
    + `try { n = Number(fs.readFileSync(${JSON.stringify(file)}, "utf8")); } catch (e) { n = 0; }\n`
    + `fs.writeFileSync(${JSON.stringify(file)}, String(n + 1));\n`
    + 'class Foo {}\nglobalThis.keep = [];\nfor (let i = 0; i < 1000 + n; i++) globalThis.keep.push(new Foo());\n';
// A14: the replacement allocates 7 more Foo, then calls the original
const A14 = mkFoo(1000) + 'const v8 = require("v8");\nconst orig = v8.writeHeapSnapshot;\n'
    + 'v8.writeHeapSnapshot = function (...a) { for (let i = 0; i < 7; i++) globalThis.keep.push(new Foo()); return orig.apply(this, a); };\n';
const GUARD = 'setTimeout(() => process.exit(9), 240000).unref();\n';
const WORKER = mkFoo(1000) + 'const { Worker } = require("worker_threads");\n'
    + 'const w = new Worker("class Foo {}; globalThis.k = []; for (let i = 0; i < 5; i++) k.push(new Foo());", { eval: true });\n'
    + 'w.on("error", () => {});\n' + GUARD;
const FORK = mkFoo(1000) + 'const c = require("child_process").fork(require("path").join(__dirname, "child.cjs"), [], { stdio: [0, 1, 2, 3, "ipc"] });\n'
    + 'c.on("error", () => {});\nc.on("exit", () => {});\n' + GUARD;
const MIXED = (nFoo, nBar) => 'class Foo {}\nclass Bar {}\nclass $Dollar {}\nclass _Under {}\nfunction Baz() {}\nconst k = globalThis.keep = [];\n'
    + `for (let i = 0; i < ${nFoo}; i++) k.push(new Foo());\nfor (let i = 0; i < ${nBar}; i++) k.push(new Bar());\n`
    + 'for (let i = 0; i < 50; i++) k.push(new Baz());\nfor (let i = 0; i < 30; i++) k.push(new $Dollar());\n'
    + 'for (let i = 0; i < 20; i++) k.push(new _Under());\nfor (let i = 0; i < 40; i++) k.push(new Map());\n'
    + 'for (let i = 0; i < 40; i++) k.push(new Set());\nfor (let i = 0; i < 10; i++) k.push(new Error("e" + i));\n'
    + 'for (let i = 0; i < 60; i++) k.push([i, i + 1]);\nk.push(new WeakMap(), new Date(0), /re/g, new Uint8Array(8), Promise.resolve(1), new ArrayBuffer(16));\n';

// ---- expected report text (by hand from the plan / T0) ----
const CNT = (t, b, a) => `  ${t}: before ${b} | after ${a} live object(s) at exit (every run equal to run 1)`;
const NOOBJ = (t) => `  ${t}: NO-VERDICT -- no object of ${t} on either side: no such constructor, or none alive at exit`;
const bad = (pairs) => pairs.filter(([ok]) => !ok).map(([, why]) => why);
const has = (r, line) => r.stdout.split('\n').includes(line);
const lastLine = (r) => r.stdout.split('\n').filter((l) => l !== '').pop();

// ---- memoised e2e runs ----
const two = (c, n) => [drv(c, `foo${n}a.cjs`, mkFoo(n)), drv(c, `foo${n}b.cjs`, mkFoo(n))];
const D = () => once('D', () => {   // DIFF with --out: also the first 4 kept snapshots of the parity rows
    const c = mkCase('D'), a = drv(c, 'foo1000.cjs', mkFoo(1000)), b = drv(c, 'foo1200.cjs', mkFoo(1200));
    return { c, r: go(c, [...BASE, '--ctor', 'Foo', '--out', c.o, a, b]) };
});
const AA = () => once('AA', () => { const c = mkCase('AA'); return { c, r: go(c, [...BASE, '--ctor', 'Foo', ...two(c, 1000)]) }; });
const NOPE = (root) => once('NOPE' + (root ?? ''), () => {
    const c = mkCase('NOPE'); return { c, r: go(c, [...BASE, '--ctor', 'Foo,Nope', ...two(c, 1000)], { root }) };
});
const DRIFT = (root) => once('DRIFT' + (root ?? ''), () => {
    const c = mkCase('DRIFT'), a = drv(c, 'drift.cjs', mkDrift(join(c.dir, 'counter.txt'))), b = drv(c, 'foo1000.cjs', mkFoo(1000));
    return { c, r: go(c, [...BASE, '--ctor', 'Foo', a, b], { root }) };
});
const DROPRUN = () => once('DROP', () => {
    const c = mkCase('DROP'), a = drv(c, 'drop.cjs', DROP), b = drv(c, 'one.cjs', mkFoo(1));
    return { c, r: go(c, [...BASE, '--ctor', 'Foo', a, b]) };
});
const A14RUN = (root) => once('A14' + (root ?? ''), () => {
    const c = mkCase('A14'), a = drv(c, 'a14a.cjs', A14), b = drv(c, 'a14b.cjs', A14);
    return { c, r: go(c, [...BASE, '--ctor', 'Foo', a, b], { root }) };
});
const SEAM = (kind, root) => once(kind + (root ?? ''), () => {
    const c = mkCase(kind);
    const src = kind === 'W' ? WORKER : FORK;
    const a = drv(c, 'main-a.cjs', src), b = drv(c, 'main-b.cjs', src);
    if (kind === 'F') drv(c, 'child.cjs', 'process.exit(0);\n');
    return { c, r: go(c, [...BASE, '--ctor', 'Foo', '--out', c.o, a, b], { root }) };
});
// the seam oracle: [] = the main count is unchanged and fd 3 is exactly one report per run
function seamBad({ c, r }) {
    const b = bad([[r.status === 0, `rc ${r.status}`], [has(r, CNT('Foo', 1000, 1000)), 'no 1000 | 1000 line'],
        [has(r, '  Foo: SAME'), 'no SAME line']]);
    for (const side of ['before', 'after']) {
        for (const k of [1, 2]) {
            const f = join(c.o, 'raw', side, `run.${k}.fd3`);
            const t = existsSync(f) ? readFileSync(f, 'utf8') : null;
            if (t === null || !/^N Foo 1000\nB [0-9]+\nR ok\n$/.test(t)) b.push(`${side} run ${k} fd3: ${JSON.stringify(t)}`);
        }
    }
    return b;
}
// the seam mutants' defect: [] = every run's fd 3 holds a second report (childFoo) ahead of the main thread's
function seamSecond({ c }, childFoo) {
    const re = new RegExp(`^N Foo ${childFoo}\\nB [0-9]+\\nR ok\\nN Foo 1000\\nB [0-9]+\\nR ok\\n$`), b = [];
    for (const side of ['before', 'after']) for (const k of [1, 2]) {
        const t = readFileSync(join(c.o, 'raw', side, `run.${k}.fd3`), 'utf8');
        if (!re.test(t)) b.push(`${side} run ${k} fd3: ${JSON.stringify(t)}`);
    }
    return b;
}

test('E1 DIFF: Foo 1000 vs 1200 -> rc 1, `before=1000 after=1200  Foo`', { skip }, () => {
    const { r } = D();
    assert.deepEqual(bad([[r.status === 1, `rc ${r.status}`], [has(r, CNT('Foo', 1000, 1200)), 'no 1000 | 1200 line'],
        [has(r, '  Foo: DIFF'), 'no DIFF line'], [has(r, '    before=1000 after=1200  Foo'), 'no before= after= line'],
        [r.stdout.endsWith('VERDICT DIFF\n'), 'not VERDICT DIFF']]), [], msg(r));
});
test('E2 A/A: the same 1000 on both sides -> SAME, rc 0', { skip }, () => {
    const { r } = AA();
    assert.deepEqual(bad([[r.status === 0, `rc ${r.status}`], [has(r, CNT('Foo', 1000, 1000)), 'no 1000 | 1000 line'],
        [has(r, '  Foo: SAME'), 'no SAME line'], [r.stdout.endsWith('VERDICT SAME\n'), 'not VERDICT SAME']]), [], msg(r));
});
const nopeBad = ({ r }) => bad([[r.status === 2, `rc ${r.status}`], [has(r, CNT('Foo', 1000, 1000)), 'no Foo 1000 | 1000'],
    [has(r, '  Foo: SAME'), 'no Foo SAME'], [has(r, CNT('Nope', 0, 0)), 'no 0-and-0 line'], [has(r, NOOBJ('Nope')), 'no Nope NO-VERDICT line'],
    [r.stdout.endsWith('VERDICT NO-VERDICT\n'), 'not VERDICT NO-VERDICT']]);
test('E3 --ctor Foo,Nope: the 0-and-0 line, NO-VERDICT, rc 2', { skip }, () => {
    const x = NOPE();
    assert.deepEqual(nopeBad(x), [], msg(x.r));
});
test('E4 drop-before-exit: 1000 dropped, 1 kept -> before 1 | after 1, SAME', { skip }, () => {
    const { r } = DROPRUN();
    assert.deepEqual(bad([[r.status === 0, `rc ${r.status}`], [has(r, CNT('Foo', 1, 1)), 'no 1 | 1 line'],
        [has(r, '  Foo: SAME'), 'no SAME line']]), [], msg(r));
});
const driftBad = ({ r }) => bad([[r.status === 2, `rc ${r.status}`],
    [has(r, '  Foo: NO-VERDICT -- before: null control: run 2 counts 1001, run 1 1000'), 'no null-control line naming run 2, 1001, 1000'],
    [r.stdout.endsWith('VERDICT NO-VERDICT\n'), 'not VERDICT NO-VERDICT']]);
test('E5 drift through a counter file -> null-control NO-VERDICT naming run 2 and both counts', { skip }, () => {
    const x = DRIFT();
    assert.deepEqual(driftBad(x), [], msg(x.r));
});
test('E6 the snapshot size line is present once per side (format only, never a number)', { skip }, () => {
    const { r } = D();
    for (const side of ['before', 'after']) {
        const n = r.stdout.split('\n').filter((l) => new RegExp(`^  snapshot bytes [(]REPORTED, not judged[)]  ${side} [0-9]+,[0-9]+$`).test(l)).length;
        assert.equal(n, 1, `${side}: ${n} size lines\n${msg(r)}`);
    }
});
test('E7 --self-test: rc 0, last line `self-test: 18 check(s) ok`', { skip }, () => {
    const c = mkCase('ST');
    const r = spawn('bash', [ROOT, '--self-test'], {
        cwd: c.dir, env: cleanEnv({ TMPDIR: c.tmp, PATH: `${dirname(NODE)}:${process.env.PATH}` }),
    }, 'heap-count-diff --self-test', 600000);
    assert.equal(r.status, 0, msg(r));
    assert.equal(lastLine(r), 'self-test: 18 check(s) ok', msg(r));
    assert.deepEqual(readdirSync(c.tmp), [], 'the TMPDIR kept entries after --self-test');
});

test('M-ZERO the 0|0 guard dropped: Nope reads SAME, rc 0 (the unmutated root passes the oracle)', { skip }, () => {
    const live = NOPE(), mut = NOPE(mutRoot('zero', [M_ZERO]));
    assert.deepEqual(nopeBad(live), [], msg(live.r));
    assert.equal(mut.r.status, 0, msg(mut.r));
    assert.ok(has(mut.r, '  Nope: SAME'), `the mutant did not read Nope SAME\n${msg(mut.r)}`);
    assert.ok(nopeBad(mut).length > 0, 'the mutant passes the oracle');
});
test('M-NULL the null-control compare dropped: the drift reads SAME, rc 0 (the unmutated root passes the oracle)', { skip }, () => {
    const live = DRIFT(), mut = DRIFT(mutRoot('null', [M_NULL]));
    assert.deepEqual(driftBad(live), [], msg(live.r));
    assert.equal(mut.r.status, 0, msg(mut.r));
    assert.ok(has(mut.r, CNT('Foo', 1000, 1000)) && has(mut.r, '  Foo: SAME'), `the mutant did not read 1000 | 1000 SAME\n${msg(mut.r)}`);
    assert.ok(driftBad(mut).length > 0, 'the mutant passes the oracle');
});

test('A14 a driver that reassigns v8.writeHeapSnapshot leaves N Foo unchanged; the exit-time lookup twin counts 1007', { skip }, () => {
    const live = A14RUN();
    assert.equal(live.r.status, 0, msg(live.r));
    assert.ok(has(live.r, CNT('Foo', 1000, 1000)), `the live count moved\n${msg(live.r)}`);
    const twin = A14RUN(mutRoot('a14-twin', [['capture-call', 'const file = writeHeapSnapshot(', 'const file = require("v8").writeHeapSnapshot(']]));
    // 1000 + the 7 Foo the replacement allocates: the twin calls it, the shipped root never does
    assert.ok(has(twin.r, CNT('Foo', 1007, 1007)), `the twin did not count 1007\n${msg(twin.r)}`);
    assert.ok(!has(twin.r, CNT('Foo', 1000, 1000)), 'the twin equals the live count');
});
test('W a Worker that inherits the preload adds no report: one N line per name (control: isMainThread + env-take removed)', { skip }, () => {
    const live = SEAM('W');
    assert.deepEqual(seamBad(live), [], msg(live.r));
    const mut = SEAM('W', mutRoot('worker', [['mainthread', 'if (!require("worker_threads").isMainThread) return;', ''], ENVTAKE]));
    assert.deepEqual(seamSecond(mut, 5), [], `the Worker mutant: not the Worker's own report (5 Foo) before the main one\n${msg(mut.r)}`);
});
test('F a fork() child that inherits the preload adds no report: one N line per name (control: env-take removed)', { skip }, () => {
    const live = SEAM('F');
    assert.deepEqual(seamBad(live), [], msg(live.r));
    const mut = SEAM('F', mutRoot('fork', [ENVTAKE]));
    assert.deepEqual(seamSecond(mut, 0), [], `the fork mutant: not the child's own report (0 Foo) before the main one\n${msg(mut.r)}`);
});

// ---- parity (T4): the counter between G1's markers, run in a child ----
const MB = '/* @@hc-count-begin */', ME = '/* @@hc-count-end */';
let COUNTER_TEXT = null;
function counter() {   // the root's counter, cut out between G1's markers (each exactly once)
    if (COUNTER_TEXT === null) {
        assert.ok(ROOT_TEXT !== '', `no root ${ROOT}`);
        assert.equal(ROOT_TEXT.split(MB).length - 1, 1, 'the begin marker must occur exactly once');
        assert.equal(ROOT_TEXT.split(ME).length - 1, 1, 'the end marker must occur exactly once');
        COUNTER_TEXT = ROOT_TEXT.slice(ROOT_TEXT.indexOf(MB) + MB.length, ROOT_TEXT.indexOf(ME));
        assert.ok(COUNTER_TEXT.includes('function streamCount(fs, file, chunk)'), 'the cut-out text lacks streamCount');
    }
    return COUNTER_TEXT;
}
const HARNESS = (counter) => `'use strict';\nconst fs = require('fs');\n${counter}\n`
    + 'const jobs = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));\nconst out = [];\n'
    + 'for (const [file, chunk] of jobs) {\n  try { const r = streamCount(fs, file, chunk); out.push({ ok: true, names: [...r.byName.entries()] }); }\n'
    + '  catch (e) { out.push({ ok: false, msg: String(e && e.message) }); }\n}\nprocess.stdout.write(JSON.stringify(out));\n';
// jobs = [[file, chunk], ...] -> results aligned with jobs; memoised by key
function harness(key, counter, jobs) {
    return once('H' + key, () => {
        const c = mkCase('h-' + key);
        const h = join(c.dir, 'harness.cjs'), j = join(c.dir, 'jobs.json');
        writeFileSync(h, HARNESS(counter)); writeFileSync(j, JSON.stringify(jobs));
        const r = spawn(NODE, [h, j], { cwd: c.dir, env: cleanEnv({ TMPDIR: c.tmp }) }, `counter harness ${key}`, 170000);
        assert.equal(r.status, 0, msg(r));
        const out = JSON.parse(r.stdout);
        assert.equal(out.length, jobs.length);
        return out;
    });
}
// the independent reference: JSON.parse, type == object, name = strings[name index]
function refOf(buf) {
    const j = JSON.parse(buf.toString('utf8'));
    const m = j.snapshot.meta, nf = m.node_fields, nl = nf.length, ti = nf.indexOf('type'), ni = nf.indexOf('name');
    const objT = m.node_types[0].indexOf('object');
    assert.ok(ti >= 0 && ni >= 0 && objT >= 0, 'the reference cannot find type / name / object');
    assert.equal(j.nodes.length, j.snapshot.node_count * nl, 'the reference: nodes length != node_count * node_fields');
    const h = new Map();
    for (let i = 0; i < j.nodes.length; i += nl) {
        if (j.nodes[i + ti] === objT) { const s = j.strings[j.nodes[i + ni]]; h.set(s, (h.get(s) || 0) + 1); }
    }
    return { j, h, nl, ti, ni, objT };
}
function mapDiff(a, b) {
    const d = [];
    for (const k of new Set([...a.keys(), ...b.keys()])) {
        if ((a.get(k) || 0) !== (b.get(k) || 0)) { d.push(`${JSON.stringify(k)}: ${a.get(k) || 0} vs ${b.get(k) || 0}`); if (d.length >= 5) break; }
    }
    return d.join('; ');
}
const isIdent = (s) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(s);
const FORCED = ['Foo', 'Bar', 'Baz', '$Dollar', '_Under', 'Map', 'Set', 'Error', 'Array', 'Object'];
const snapPath = (c, side, k) => join(c.o, 'raw', side, `run.${k}.heapsnapshot`);
const sideRuns = (c) => ['before', 'after'].flatMap((s) => [1, 2].map((k) => ({ side: s, k, file: snapPath(c, s, k) })));
const MIX = () => once('MIX', () => {   // the second driver pair; --ctor = identifier names from the first snapshot's histogram
    const d = D();
    const base = refOf(readFileSync(snapPath(d.c, 'before', 1))).h;
    const names = [...new Set([...FORCED, ...[...base.keys()].filter(isIdent).sort()])].slice(0, 300);
    assert.ok(names.length >= 20, `only ${names.length} identifier names`);
    const c = mkCase('MIX'), a = drv(c, 'mix-a.cjs', MIXED(300, 200)), b = drv(c, 'mix-b.cjs', MIXED(310, 190));
    const r = go(c, [...BASE, '--ctor', names.join(','), '--out', c.o, a, b], { cap: 600000 });
    return { c, r, names };
});
const SNAPS = () => once('SNAPS', () => {   // the 8 kept snapshots with their references
    const d = D(), m = MIX();
    return [...sideRuns(d.c).map((s) => ({ ...s, drv: 'foo', c: d.c })), ...sideRuns(m.c).map((s) => ({ ...s, drv: 'mix', c: m.c }))]
        .map((s) => { assert.ok(existsSync(s.file), `no kept snapshot ${s.file}`); return { ...s, ref: refOf(readFileSync(s.file)) }; });
});
const CHUNKS = [64, 4096, 1048576];
const JOBS8 = () => SNAPS().flatMap((s) => CHUNKS.map((ch) => [s.file, ch]));
const PARITY_KEY = 'parity';
// [] = every job ok and equal to its reference
function parityBad(results) {
    const b = [];
    SNAPS().forEach((s, i) => CHUNKS.forEach((ch, j) => {
        const r = results[i * CHUNKS.length + j];
        if (!r.ok) b.push(`${s.drv} ${s.side} run ${s.k} chunk ${ch}: threw ${r.msg}`);
        else { const d = mapDiff(new Map(r.names), s.ref.h); if (d !== '') b.push(`${s.drv} ${s.side} run ${s.k} chunk ${ch}: ${d}`); }
    }));
    return b;
}
test('P1 the reference: >= 20 object names per snapshot, and the counts the drivers make (Foo 1000 / 1200, Foo 300 / 310)', { skip }, () => {
    const ss = SNAPS();
    assert.equal(ss.length, 8);
    for (const s of ss) {
        assert.ok(s.ref.h.size >= 20, `${s.drv} ${s.side} run ${s.k}: only ${s.ref.h.size} names`);
        const want = s.drv === 'foo' ? (s.side === 'before' ? 1000 : 1200) : (s.side === 'before' ? 300 : 310);
        assert.equal(s.ref.h.get('Foo'), want, `${s.drv} ${s.side} run ${s.k}: Foo`);
    }
});
test('P2 the extracted counter at chunks 64 / 4096 / 1048576 equals the JSON.parse histogram on all 8 snapshots', { skip }, () => {
    const res = harness(PARITY_KEY, counter(), JOBS8());
    assert.deepEqual(parityBad(res), []);
});
test('P3 the tool N lines equal the JSON.parse histogram for every identifier name given as --ctor', { skip }, () => {
    const m = MIX(), d = D();
    assert.ok(existsSync(join(m.c.o, 'raw', 'before', 'run.1.fd3')), `the mixed run kept no fd3\n${msg(m.r)}`);
    const runs = [...SNAPS()];
    let compared = 0;
    for (const s of runs) {
        const names = s.drv === 'foo' ? ['Foo'] : m.names;
        const t = readFileSync(s.file.replace(/[.]heapsnapshot$/, '.fd3'), 'utf8').split('\n').filter((l) => l.startsWith('N '));
        assert.equal(t.length, names.length, `${s.drv} ${s.side} run ${s.k}: ${t.length} N lines for ${names.length} names`);
        names.forEach((nm, i) => {
            assert.equal(t[i], `N ${nm} ${s.ref.h.get(nm) || 0}`, `${s.drv} ${s.side} run ${s.k}`);
            compared++;
        });
    }
    assert.ok(compared >= 4 + 4 * 20, `only ${compared} names compared`);
    assert.ok(d.r.status === 1, 'the DIFF run moved');
});
test('P4 stride mutant (a tuple one field short): the counter throws or differs from the reference', { skip }, () => {
    const mut = edit(counter(), 'stride', 'if (f === nl) { f = 0; tuples++;', 'if (f === nl - 1) { f = 0; tuples++;');
    const res = harness('stride', mut, SNAPS().map((s) => [s.file, 1048576]));
    const mism = res.filter((r, i) => !r.ok || mapDiff(new Map(r.names), SNAPS()[i].ref.h) !== '').length;
    assert.ok(mism >= 1, 'the stride mutant matched the reference everywhere');
    assert.deepEqual(parityBad(harness(PARITY_KEY, counter(), JOBS8())), [], 'the unmutated counter must pass the same oracle');
});
test('P5 no-type mutant (every node type counted): Foo != 1000 on a Foo-1000 snapshot', { skip }, (t) => {
    const mut = edit(counter(), 'type-filter', 'if (tval === objT) byIdx.set(', 'if (tval >= 0) byIdx.set(');
    const s = SNAPS()[0];
    assert.equal(s.ref.h.get('Foo'), 1000, 'the reference Foo');
    const res = harness('notype', mut, [[s.file, 1048576]])[0];
    assert.ok(res.ok, `the no-type mutant threw ${res.msg}`);
    const foo = new Map(res.names).get('Foo');
    if (typeof t.diagnostic === 'function') t.diagnostic(`no-type mutant Foo = ${foo} (REPORTED; 1004 on the R1 nodes)`);
    assert.ok(foo > 1000, 'the no-type mutant still counts Foo 1000');
    assert.match(mapDiff(new Map(res.names), s.ref.h), /^".*": [0-9]+ vs [0-9]+/, 'the parity comparer misses the no-type mutant');
});

// ---- fail-closed (T5): crafted bytes to the extracted counter ----
const CRAFT = () => once('CRAFT', () => {
    const c = mkCase('craft');
    const S = readFileSync(snapPath(D().c, 'before', 1));
    const { j, nl, ti, ni, objT } = refOf(S);
    const N = j.snapshot.node_count, KEY = '"nodes":[';
    const at = S.indexOf(KEY);
    assert.ok(at > 0, 'no nodes key');
    const start = at + KEY.length, close = S.indexOf(0x5d, start);
    const f = {};
    f.identity = Buffer.from(S);
    f.t1 = S.subarray(0, S.length - 1);
    f.t10 = S.subarray(0, S.length - Math.floor(S.length * 0.1));
    f.t50 = S.subarray(0, S.length - Math.floor(S.length * 0.5));
    f.x = Buffer.concat([S.subarray(0, start), Buffer.from('x', 'latin1'), S.subarray(start)]);
    const head = S.subarray(0, at).toString('latin1');
    const m = /"node_count":([0-9]+)/.exec(head);
    assert.ok(m !== null && Number(m[1]) === N, 'the header node_count');
    f.nc = Buffer.concat([Buffer.from(head.replace(m[0], `"node_count":${N + 1}`), 'latin1'), S.subarray(at)]);
    const lastComma = S.lastIndexOf(0x2c, close);
    assert.ok(lastComma > start && lastComma < close, 'no last comma in nodes');
    f.mid = Buffer.concat([S.subarray(0, lastComma), S.subarray(close)]);
    const nodes = j.nodes.slice();
    let target = -1;
    for (let i = 0; i < nodes.length; i += nl) if (nodes[i + ti] === objT && j.strings[nodes[i + ni]] === 'Foo') { target = i; break; }
    assert.ok(target >= 0, 'no Foo object node to plant');
    nodes[target + ni] = j.strings.length + 3;
    f.idx = Buffer.concat([S.subarray(0, start), Buffer.from(nodes.join(','), 'latin1'), S.subarray(close)]);
    const idxSet = new Set();
    for (let i = 0; i < nodes.length; i += nl) if (nodes[i + ti] === objT) idxSet.add(nodes[i + ni]);
    const resolved = [...idxSet].filter((x) => x < j.strings.length).length;
    for (const k of Object.keys(f)) if (k !== 'identity') assert.ok(!f[k].equals(S), `the planted edit ${k} did not change the bytes`);
    assert.ok(f.identity.equals(S));
    const order = ['identity', 't1', 't10', 't50', 'x', 'nc', 'mid', 'idx'];
    const files = {};
    for (const k of order) { files[k] = join(c.dir, `${k}.heapsnapshot`); writeFileSync(files[k], f[k]); }
    // T0's throw texts; the counts come from the independent parse (N tuples; resolved of idxSet.size)
    const want = {
        t1: 'truncated snapshot', t10: 'truncated snapshot', t50: 'truncated snapshot', x: 'unexpected byte 120 in nodes',
        nc: `node count ${N} != header ${N + 1}`, mid: 'nodes array ends mid-tuple',
        idx: `unresolved name index (${resolved} of ${idxSet.size})`,
    };
    return { order, files, want, N, jobs: order.map((k) => [files[k], 1048576]) };
});
const T5CLEAN = () => harness('t5-clean', counter(), CRAFT().jobs);
const at5 = (k) => CRAFT().order.indexOf(k);
// the row: the unmutated counter throws T0's text and returns no count; the mutant (one throw neutralised) does not
function t5row(kind, mutKey, mutText, mutOk) {
    const cr = CRAFT(), clean = T5CLEAN()[at5(kind)];
    assert.equal(clean.ok, false, `${kind}: the counter returned a count: ${JSON.stringify(clean.names && clean.names.slice(0, 3))}`);
    assert.equal(clean.msg, cr.want[kind], `${kind}: the throw text`);
    assert.equal(clean.names, undefined, `${kind}: a count came with the throw`);
    const mut = harness(mutKey, mutText, [cr.jobs[at5(kind)]])[0];
    mutOk(mut, cr);
    assert.ok(!(mut.ok === false && mut.msg === cr.want[kind]), `${kind}: the mutant still throws the same text`);
}
test('T5-0 identity control: the unmutated bytes count Foo 1000 and do not throw', { skip }, () => {
    const r = T5CLEAN()[at5('identity')];
    assert.equal(r.ok, true, `the identity bytes threw ${r.msg}`);
    assert.equal(new Map(r.names).get('Foo'), 1000);
});
const TRUNC_MUT = () => edit(counter(), 'truncated-all-sites', '"truncated snapshot"', '"snapshot ended"', 3);
const truncOk = (mut) => assert.deepEqual([mut.ok, mut.msg], [false, 'snapshot ended'], 'the mutant did not take the truncation path');
for (const [id, kind, label] of [['T5-1', 't1', 'the last 1 B cut off'], ['T5-2', 't10', 'the last 10 % cut off'], ['T5-3', 't50', 'the last 50 % cut off']]) {
    test(`${id} ${label}: throws "truncated snapshot", no count (mutant: the text of the throw sites changed)`, { skip }, () => {
        t5row(kind, 't5-trunc-' + kind, TRUNC_MUT(), truncOk);
    });
}
test('T5-4 byte x right after "nodes":[ : throws "unexpected byte 120 in nodes" (mutant: the throw skips the byte)', { skip }, () => {
    t5row('x', 't5-x', edit(counter(), 'throw-byte', 'throw new Error("unexpected byte " + c + " in nodes");', 'continue;'),
        (mut) => assert.equal(mut.ok, true, `the mutant threw ${mut.msg}`));
});
test('T5-5 node_count + 1: throws "node count N != header N+1" (mutant: the check dropped)', { skip }, () => {
    t5row('nc', 't5-nc', edit(counter(), 'throw-nodecount',
        'if (tuples !== wantNodes) throw new Error("node count " + tuples + " != header " + wantNodes);', ''),
    (mut) => assert.equal(mut.ok, true, `the mutant threw ${mut.msg}`));
});
test('T5-6 last nodes integer dropped: throws "nodes array ends mid-tuple" (mutant: the check dropped)', { skip }, () => {
    t5row('mid', 't5-mid', edit(counter(), 'throw-midtuple', 'if (f !== 0) throw new Error("nodes array ends mid-tuple");', ''),
        (mut, cr) => assert.equal(mut.msg, `node count ${cr.N - 1} != header ${cr.N}`, 'the mutant did not fall to the next check'));
});
test('T5-7 a name index past the end of strings: throws "unresolved name index (X of Y)" (mutant: the check dropped)', { skip }, () => {
    t5row('idx', 't5-idx', edit(counter(), 'throw-nameidx',
        'if (resolved !== byIdx.size) throw new Error("unresolved name index (" + resolved + " of " + byIdx.size + ")");', ''),
    (mut) => assert.equal(mut.ok, true, `the mutant threw ${mut.msg}`));
});

// ---- retention (ASSERTION 7) ----
test('R1 20 refusals leave the TMPDIR empty and write nothing under the case dir', { skip }, () => {
    for (let i = 0; i < 20; i++) {
        const c = mkCase('R1'), a = drv(c, 'a.cjs', mkFoo(1)), b = drv(c, 'b.cjs', mkFoo(1));
        const variants = [['--ctor', 'Foo', '--runs', '1', a, b], ['--ctor', 'Foo', '--runs', '21', a, b], ['--ctor', 'a-b', a, b],
            ['--ctor', 'Foo', '--bogus', a, b], [a, b]];
        const r = go(c, ['--node', NODE, ...variants[i % 5]]);
        assert.deepEqual(bad([[r.status === 2, `rc ${r.status}`], [r.stdout === '', 'stdout not empty'],
            [r.stderr.startsWith('heap-count-diff: '), 'stderr head'], [r.stderr.endsWith('\nVERDICT NO-VERDICT\n'), 'stderr tail']]), [],
        `cycle ${i}\n${msg(r)}`);
        assert.deepEqual(walk(c.dir).sort(), ['d', 'd/a.cjs', 'd/b.cjs', 'tmp'], `cycle ${i}: the case dir changed`);
    }
});
test('R2 the real runs without --out leave no snapshot under the driver dirs and the TMPDIR empty', { skip }, () => {
    const runs = [[AA(), 'SAME'], [NOPE(), 'NO-VERDICT'], [DRIFT(), 'NO-VERDICT'], [DROPRUN(), 'SAME'], [A14RUN(), 'SAME']];
    for (const [x, v] of runs) {
        // a refusal has an empty stdout: this line proves the run measured, so the empty dirs below mean a cleanup
        assert.ok(x.r.stdout.endsWith(`\nVERDICT ${v}\n`), msg(x.r));
        assert.deepEqual(readdirSync(x.c.tmp), [], 'the TMPDIR kept entries');
        assert.deepEqual(snaps(x.c.dir), [], 'a snapshot was left under the case dir');
    }
});
function retained(root) {
    const c = mkCase('R3'), a = drv(c, 'a.cjs', mkFoo(50)), b = drv(c, 'b.cjs', mkFoo(50));
    const r = go(c, [...BASE, '--ctor', 'Foo', a, b], { root, keepTmp: true });
    assert.equal(r.status, 0, msg(r));
    return { entries: readdirSync(c.tmp), snaps: snaps(c.tmp).length + snaps(c.d).length };
}
test('R3 controls: no trap rm leaves the temp dir (no snapshot); no trap rm and no unlink leaves a snapshot', { skip }, () => {
    const live = retained(ROOT);
    assert.deepEqual([live.entries, live.snaps], [[], 0], 'the unmutated root retained something');
    // the trap rm dropped: the temp dir stays (this proves the TMPDIR check), the counter's unlink still removed the snapshots
    const u = retained(mutRoot('no-trap-rm', [['trap-rm', TRAP_RM, 'true']]));
    assert.equal(u.entries.length, 1, `no-trap-rm: ${u.entries}`);
    assert.ok(/^heap-count-diff[.]/.test(u.entries[0]), `no-trap-rm: ${u.entries[0]}`);
    assert.equal(u.snaps, 0, 'no-trap-rm: a snapshot was left although the unlink still runs');
    // both dropped: the snapshot stays in the kept temp dir (this proves the unlink and the snapshot check)
    const p = mutRoot('no-trap-no-unlink', [['trap-rm', TRAP_RM, 'true'], ['unlink', UNLINK, '']]);
    const v = retained(p);
    assert.ok(v.snaps >= 1, 'no-trap-rm + no-unlink: no snapshot left');
});
