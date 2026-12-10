// test/cw-fuzz.test.mjs -- L13 rung 1: the class-window identity classifier against a seeded grammar fuzz, on REAL node.
// Port: test/cw-fuzz-lib.mjs (gen / judgeLog / classify / coverage / parityOf; B1, reviewed at sha256-8 d8e247b4).
// Prototype: research/class-window/class-window.prototype.sh (pinned in full, row P0); shipped root: ../shape-diff.sh.
// TIER: DETERMINISTIC (node-free rows: every host) + live rows per V8 tier (12.4 / 13.6 / 14.6 / 15.6; any other V8
// SKIPs every live and parity row with `V8 <k> is not an audited tier (...)`, in CI too). Windows skips the bash rows.
// ORACLE: the research runs of .handoff/research/post-1.0/l13/r1 (gen.mjs 87488ede, judge.mjs a6f60a0d, run-r1.sh and
// parity.sh outputs) on V8 12.4 / 13.6 / 14.6 / 15.6, cut into PIN / PARITY / GEN_DIGEST below as literals (l13-tests
// G1-B1 PINS, 2026-12-10); never output read back from this file's runs, never a file under .handoff/ read at test time.
// The A3 judge fixtures are hand-derived from the judge v2 rule (csi end exclusive: e > ce + 1 is outside; 400-line
// csi window; one lib.mjs script-source; >= 2 locations).
// Rows:
//   node-free: P0 prototype sha256; A1 gen digest + table sizes; SEEDS / PIN shape; A2 coverage + its control;
//              A3 judge table (one row per fixture); A5 parityOf controls; A6 tierOf;
//              A6 retention: no cwf-* dir left in os.tmpdir() (last row, no tier skip).
//   live:      A4 one row per seed (node capture -> prototype -> judgeLog; class == pin, its stand-in control WRONG),
//              the A4 aggregate (exactly 48 results, 0 WRONG / VOID / ERR, OK_ONE >= 10, 48 / 48 controls WRONG);
//              A5 parity: 8 seeds through the shipped root, pin-keyed (each runs alone under --test-name-pattern).
// VOID / ERR on an audited tier is a FAIL naming the reason (the premise broke), never a SKIP.
// FUSE: after the first capSync throw (a cap or a spawn error) every later live row fails at once naming it, so the
// worst case is about one cap, not 56 of them.
// Spawns: capSync only (node capture 120000 ms, prototype 120000 ms, shipped root 300000 ms; nominal). cwd and TMPDIR
// are private mkdtemp dirs per run, removed after; TMPDIR must hold 0 entries at the end of every run. Child env drops
// NODE, NODE_OPTIONS, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS, the editor variables, BASH_ENV / CDPATH / BASHOPTS /
// SHELLOPTS / POSIXLY_CORRECT / ENV and AWK (it would steer the prototype's awk); NODE_V8_COVERAGE = undefined.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gen, judgeLog, coverage, parityOf, FRAG_TOP, FRAG_FIELD, FRAG_HEADER, FRAG_DECOY, FRAG_IDS } from './cw-fuzz-lib.mjs';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = join(HERE, '..');
const ROOT = join(PKG, 'shape-diff.sh');
const PROTO = join(PKG, 'research', 'class-window', 'class-window.prototype.sh');
const NODE = process.execPath;
const BASH = 'bash';
const NODE_CAP = 120000;
const PROTO_CAP = 120000;
const ROOT_CAP = 300000;
const MAXBUF = 64 * 1024 * 1024;
const winSkip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;

const ENV = { ...process.env };
for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'GIT_EDITOR',
    'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL', 'BASH_ENV', 'CDPATH', 'BASHOPTS', 'SHELLOPTS', 'POSIXLY_CORRECT', 'ENV',
    'AWK']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;   // not a delete: node's child_process re-inserts a missing NODE_V8_COVERAGE key

const TIERS = ['12.4', '13.6', '14.6', '15.6'];
const tierOf = (k) => (TIERS.includes(k) ? false : `V8 ${k} is not an audited tier (${TIERS.join(' / ')})`);
const V8K = process.versions.v8.split('.').slice(0, 2).join('.');
const tierSkip = winSkip || tierOf(V8K);

// ---- pins (l13-tests G1-B1 PINS, 2026-12-10) ----
const PROTO_SHA = '354021761e2612abe379a870c4ecabcc6f56995403f6b7d1962025c0370bb99b';
// sha256 over, per seed in ascending order, lib.mjs + drv.mjs + truth.json bytes (UTF-8, no separator), from research gen.mjs
const GEN_DIGEST = '853449a72df345c364b7a02a2ca891689a8e19f14f9c31d325d9600d36d4fe90';
// node capture flags: the FL list of .handoff/research/post-1.0/l13/r1/run-r1.sh (sha256-8 a8dcd3b2), copied as a literal
const FL = ['--log-maps', '--trace-elements-transitions', '--trace-generalization', '--no-sparkplug',
    '--no-concurrent-recompilation', '--no-concurrent-sparkplug', '--no-node-snapshot'];
// the class of every seed (identical on V8 12.4 / 13.6 / 14.6 / 15.6): OK_ONE 10, REFUSED 8, REFUSED-OK 30
const PIN = new Map([
    [1001, 'REFUSED-OK'], [1002, 'REFUSED-OK'], [1003, 'REFUSED'], [1004, 'REFUSED'], [1008, 'REFUSED'], [1016, 'REFUSED-OK'],
    [1021, 'OK_ONE'], [1025, 'REFUSED'], [1035, 'REFUSED'], [1038, 'OK_ONE'], [1044, 'OK_ONE'], [1046, 'OK_ONE'],
    [1059, 'OK_ONE'], [1060, 'REFUSED'], [1084, 'REFUSED-OK'], [1107, 'REFUSED-OK'], [1117, 'REFUSED-OK'], [1120, 'REFUSED-OK'],
    [1132, 'REFUSED-OK'], [1155, 'REFUSED'], [1158, 'REFUSED-OK'], [1159, 'REFUSED-OK'], [1161, 'OK_ONE'], [1164, 'REFUSED-OK'],
    [1185, 'OK_ONE'], [1194, 'REFUSED-OK'], [1199, 'REFUSED-OK'], [1202, 'REFUSED-OK'], [1203, 'REFUSED-OK'], [1219, 'REFUSED-OK'],
    [1223, 'REFUSED-OK'], [1245, 'REFUSED-OK'], [1247, 'REFUSED-OK'], [1262, 'REFUSED-OK'], [1270, 'REFUSED-OK'], [1289, 'REFUSED-OK'],
    [1304, 'REFUSED-OK'], [1329, 'REFUSED-OK'], [1331, 'REFUSED-OK'], [1333, 'REFUSED-OK'], [1342, 'REFUSED-OK'], [1346, 'OK_ONE'],
    [1355, 'REFUSED-OK'], [1358, 'REFUSED-OK'], [1359, 'REFUSED'], [1361, 'REFUSED-OK'], [1381, 'OK_ONE'], [1397, 'OK_ONE'],
]);
const SEEDS = [...PIN.keys()];
// per-tier override map ({ '<maj.min>': { <seed>: <class> } }); empty: every tier agrees on every seed
const OVERRIDE = {};
const pinOf = (seed) => (OVERRIDE[V8K] && OVERRIDE[V8K][seed]) || PIN.get(seed);
// the shipped-root parity sample: seed, prototype pin, the `(class-window: <token>:` refusal token (null = pin ONE)
const PARITY = [
    [1021, 'OK_ONE', null], [1038, 'OK_ONE', null], [1044, 'OK_ONE', null], [1046, 'OK_ONE', null],
    [1003, 'REFUSED', 'tokenizer'], [1004, 'REFUSED', 'slash'], [1001, 'REFUSED-OK', 'allowlist'], [1002, 'REFUSED-OK', 'slash'],
];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const cwfCount = () => readdirSync(tmpdir()).filter((n) => n.startsWith('cwf-')).length;
const CWF_BEFORE = cwfCount();
const MADE = [];
function mkT(prefix) { const t = mkdtempSync(join(tmpdir(), prefix)); MADE.push(t); return t; }
const firstLine = (s) => String(s ?? '').split('\n')[0];
const tail = (s) => String(s ?? '').split('\n').filter((l) => l !== '').slice(-3).join(' / ');

// ---- FUSE: the first capSync throw is kept; every later live spawn fails at once naming it ----
let FUSE = null;
function cap(cmd, args, opts, ms, what) {
    if (FUSE !== null) assert.fail(`FUSE: an earlier live spawn failed (${FUSE}); ${what} not run`);
    try {
        return capSync(cmd, args, opts, ms, what);
    } catch (e) {
        FUSE = firstLine(e && e.message ? e.message : e);
        throw e;
    }
}

// ---- one live seed: node capture (run-r1.sh FL) -> prototype identity -> judgeLog ----
function liveSeed(seed) {
    const t = mkT('cwf-l-');
    try {
        const c = join(t, 'c'); const tmp = join(t, 'tmp');
        mkdirSync(c); mkdirSync(tmp);
        const g = gen(seed);
        writeFileSync(join(c, 'lib.mjs'), g.lib);
        writeFileSync(join(c, 'drv.mjs'), g.drv);
        const log = join(c, 'run.log');
        const env = { ...ENV, TMPDIR: tmp };
        const n = cap(NODE, [...FL, `--logfile=${log}`, '--no-logfile-per-isolate', './drv.mjs'],
            { cwd: c, encoding: 'utf8', env, maxBuffer: MAXBUF }, NODE_CAP, `node capture seed ${seed}`);
        const logTxt = existsSync(log) ? readFileSync(log, 'latin1') : null;
        const p = cap(BASH, [PROTO, log, 'C', 'identity'],
            { cwd: c, encoding: 'utf8', env, maxBuffer: MAXBUF, group: true }, PROTO_CAP, `prototype seed ${seed}`);
        const j = judgeLog(g.truth, logTxt, n.status, p.status, p.stdout);
        return { ...j, nodeRc: n.status, nodeErr: tail(n.stderr), protoRc: p.status, protoLine: firstLine(p.stdout),
            protoErr: tail(p.stderr), left: readdirSync(tmp).length };
    } finally { rmSync(t, { recursive: true, force: true }); }
}

// ---- one parity seed: the shipped root, A/A on the generated case, --runs 2 --fn C (as parity.sh) ----
function paritySeed(seed) {
    const t = mkT('cwf-p-');
    try {
        const c = join(t, 'c'); const tmp = join(t, 'tmp');
        mkdirSync(c); mkdirSync(tmp);
        const g = gen(seed);
        for (const s of ['B', 'A']) {
            mkdirSync(join(c, s));
            writeFileSync(join(c, s, 'lib.mjs'), g.lib);
            writeFileSync(join(c, s, 'drv.mjs'), g.drv);
        }
        const r = cap(BASH, [ROOT, '--node', NODE, '--runs', '2', '--fn', 'C', join(c, 'B', 'drv.mjs'), join(c, 'A', 'drv.mjs')],
            { cwd: c, encoding: 'utf8', env: { ...ENV, TMPDIR: tmp }, maxBuffer: MAXBUF, group: true }, ROOT_CAP,
            `shape-diff.sh parity seed ${seed}`);
        return { status: r.status, signal: r.signal, stdout: r.stdout, stderr: r.stderr, left: readdirSync(tmp).length };
    } finally { rmSync(t, { recursive: true, force: true }); }
}

// ======================= node-free rows =======================

test('P0 prototype sha256 pin (research/class-window/class-window.prototype.sh)', { skip: winSkip }, () => {
    assert.equal(sha256(readFileSync(PROTO)), PROTO_SHA, 'pin drift: the prototype is not 35402176 (a prototype edit re-pins this file and test/cw-portpin.test.mjs)');
});

test('A1 gen digest over the 48 seeds + fragment table sizes 44 / 11 / 6 / 5 (65 ids)', () => {
    assert.deepEqual([FRAG_TOP.length, FRAG_FIELD.length, FRAG_HEADER.length, FRAG_DECOY.length], [44, 11, 6, 5], 'fragment table sizes');
    assert.equal(FRAG_IDS.length, 65, 'distinct fragment ids');
    assert.equal(new Set(FRAG_IDS).size, 65, 'FRAG_IDS holds a duplicate');
    const h = createHash('sha256');
    for (const s of [...SEEDS].sort((a, b) => a - b)) {
        const g = gen(s);
        h.update(Buffer.from(g.lib, 'utf8')); h.update(Buffer.from(g.drv, 'utf8')); h.update(Buffer.from(g.truthJson, 'utf8'));
    }
    assert.equal(h.digest('hex'), GEN_DIGEST, 'the port gen() no longer reproduces research gen.mjs 87488ede on the 48 seeds');
});

test('SEEDS: 48 entries, unique, ascending; PIN 10 OK_ONE / 8 REFUSED / 30 REFUSED-OK; PARITY a pinned subset', () => {
    assert.equal(SEEDS.length, 48, 'SEEDS count');
    assert.equal(new Set(SEEDS).size, 48, 'SEEDS holds a duplicate');
    for (let i = 1; i < SEEDS.length; i++) assert.ok(SEEDS[i - 1] < SEEDS[i], `SEEDS not ascending at ${SEEDS[i - 1]} / ${SEEDS[i]}`);
    const n = { OK_ONE: 0, REFUSED: 0, 'REFUSED-OK': 0 };
    for (const c of PIN.values()) { assert.ok(c in n, `unknown pin class ${c}`); n[c]++; }
    assert.deepEqual(n, { OK_ONE: 10, REFUSED: 8, 'REFUSED-OK': 30 }, 'pin table class counts');
    assert.deepEqual(OVERRIDE, {}, 'the per-tier override map is empty (every tier agrees)');
    assert.equal(PARITY.length, 8, 'PARITY count');
    for (const [s, p, tok] of PARITY) {
        assert.equal(PIN.get(s), p, `PARITY seed ${s} pin differs from the pin table`);
        assert.equal(tok === null, p === 'OK_ONE', `PARITY seed ${s}: a refusal token exactly on the non-ONE pins`);
    }
});

// A2: every id held by >= 3 seeds, f-priv at most once per seed
const floorFails = (cov) => FRAG_IDS.filter((id) => !(cov.seeds[id] >= 3));
test('A2 coverage: all 65 fragment ids held by >= 3 seeds, no seed uses f-priv twice', () => {
    const cov = coverage(SEEDS);
    assert.equal(Object.keys(cov.seeds).length, 65, 'coverage reports 65 ids');
    assert.deepEqual(floorFails(cov), [], 'ids held by fewer than 3 seeds');
    assert.deepEqual(cov.privTwice, [], 'seeds that use f-priv twice (VOID risk)');
    assert.equal(cov.min, 3, 'the rarest id count');
    assert.equal(cov.minId, 'div3', 'the rarest id (first in table order)');
});
test('A2 control: SEEDS minus the seeds holding the rarest id reports that id below 3', () => {
    const rare = coverage(SEEDS).minId;
    const cut = SEEDS.filter((s) => !gen(s).truth.frags.includes(rare));
    assert.ok(cut.length < SEEDS.length, 'the rarest id is held by no seed');
    const cov = coverage(cut);
    assert.equal(cov.seeds[rare], 0, `${rare} still counted after its seeds were removed`);
    assert.ok(floorFails(cov).includes(rare), `the floor check misses ${rare}`);
});

// A3: judge table, hand-derived. truth cs 10 / ce 50; the lib.mjs sid is 7; want = `ONE 7:10-50`.
const LIB = 'file:///t/c/lib.mjs';
const TRUTH = { seed: 0, cs: 10, ce: 50 };
const WANT = 'ONE 7:10-50';
// fx({ src, locs }): src = [[sid, url]] script-source rows; locs = [{ addr, name, at, sid, s, e, gap }]: a code-creation
// row for `<name> <url>:<at>`, `gap` filler rows, then its code-source-info row (sid, start, end)
function fx(src, locs) {
    const L = ['v8-version,12,4,254,21,-node.57,0'];
    for (const [sid, url] of src) L.push(`script-source,${sid},${url},export class C {}`);
    for (const o of locs) {
        L.push(`code-creation,JS,9,1000,${o.addr},26,${o.name || 'C'} ${o.url || LIB}:${o.at},0x99,~`);
        for (let i = 0; i < (o.gap || 0); i++) L.push(`tick,0x1,${i},0,0x0,0,0`);
        L.push(`code-source-info,${o.addr},${o.sid ?? 7},${o.s},${o.e},C0O0,,`);
    }
    return L.join('\n') + '\n';
}
const SRC1 = [[3, 'node:internal/x'], [6, 'file:///t/c/drv.mjs'], [7, LIB]];
const IN2 = [{ addr: '0xa1', at: '3:8', s: 10, e: 51 }, { addr: '0xa2', at: '3:20', s: 20, e: 30 }];
const J = [
    // id, log, nodeRc, protoRc, protoLine, want { cls, kind, nloc, ctlS, ctlA }
    ['J01 end = ce + 1 is inside -> ONE, exact line OK_ONE (the v1 off-by-one row)', fx(SRC1, IN2), 0, 0, WANT,
        { cls: 'OK_ONE', kind: 'ONE', nloc: 2, ctlS: 'WRONG', ctlA: '-' }],
    ['J02 end = ce + 2 is outside -> MUST-REFUSE, AMBIGUOUS REFUSED-OK',
        fx(SRC1, [{ addr: '0xa1', at: '3:8', s: 10, e: 52 }, IN2[1]]), 0, 1, 'AMBIGUOUS csi span',
        { cls: 'REFUSED-OK', kind: 'MUST-REFUSE', nloc: 2, ctlS: '-', ctlA: 'WRONG' }],
    ['J03 start = cs - 1 is outside -> MUST-REFUSE, a ONE line is WRONG',
        fx(SRC1, [{ addr: '0xa1', at: '3:8', s: 9, e: 51 }, IN2[1]]), 0, 0, WANT,
        { cls: 'WRONG', kind: 'MUST-REFUSE', nloc: 2, ctlS: '-', ctlA: 'WRONG' }],
    ['J04 two lib.mjs script-source rows -> VOID-SID', fx([...SRC1, [8, 'file:///u/lib.mjs']], IN2), 0, 0, WANT,
        { cls: 'VOID-SID', kind: '-', nloc: 0, ctlS: '-', ctlA: '-' }],
    ['J05 no lib.mjs script-source row -> VOID-SID', fx([[6, 'file:///t/c/drv.mjs']], IN2), 0, 0, WANT,
        { cls: 'VOID-SID', kind: '-', nloc: 0, ctlS: '-', ctlA: '-' }],
    ['J06 one location (compiled twice) -> VOID-NLOC',
        fx(SRC1, [IN2[0], { addr: '0xa3', at: '3:8', s: 10, e: 51 }]), 0, 0, WANT,
        { cls: 'VOID-NLOC', kind: '-', nloc: 1, ctlS: '-', ctlA: '-' }],
    ['J07 a csi row with a foreign sid is ignored -> ONE',
        fx(SRC1, [...IN2, { addr: '0xa4', at: '3:40', sid: 99, s: 0, e: 200 }]), 0, 0, WANT,
        { cls: 'OK_ONE', kind: 'ONE', nloc: 2, ctlS: 'WRONG', ctlA: '-' }],
    ['J08 `ONE sid:cs-(ce+1)` on a ONE cell -> WRONG', fx(SRC1, IN2), 0, 0, 'ONE 7:10-51',
        { cls: 'WRONG', kind: 'ONE', nloc: 2, ctlS: 'WRONG', ctlA: '-' }],
    ['J09 AMBIGUOUS on a ONE cell -> REFUSED', fx(SRC1, IN2), 0, 1, 'AMBIGUOUS no compiled location for target C',
        { cls: 'REFUSED', kind: 'ONE', nloc: 2, ctlS: 'WRONG', ctlA: '-' }],
    ['J10 prototype rc 2 -> ERR', fx(SRC1, IN2), 0, 2, WANT,
        { cls: 'ERR', kind: 'ONE', nloc: 2, ctlS: 'WRONG', ctlA: '-' }],
    ['J11 node rc 1 -> VOID-NODE', fx(SRC1, IN2), 1, 0, WANT,
        { cls: 'VOID-NODE', kind: '-', nloc: 0, ctlS: '-', ctlA: '-' }],
    ['J12 no log -> VOID-NODE', null, 0, 0, WANT,
        { cls: 'VOID-NODE', kind: '-', nloc: 0, ctlS: '-', ctlA: '-' }],
    ['J13 an outside csi row 399 lines after its code-creation row counts -> MUST-REFUSE (400-line window)',
        fx(SRC1, [...IN2, { addr: '0xa5', at: '3:40', s: 10, e: 60, gap: 398 }]), 0, 1, 'AMBIGUOUS csi span',
        { cls: 'REFUSED-OK', kind: 'MUST-REFUSE', nloc: 3, ctlS: '-', ctlA: 'WRONG' }],
    ['J14 a csi row 400 lines after its code-creation row is past the window -> ONE',
        fx(SRC1, [...IN2, { addr: '0xa5', at: '3:40', s: 10, e: 60, gap: 399 }]), 0, 0, WANT,
        { cls: 'OK_ONE', kind: 'ONE', nloc: 2, ctlS: 'WRONG', ctlA: '-' }],
    ['J15 a non-C name and a non-lib.mjs URL are ignored -> ONE',
        fx(SRC1, [...IN2, { addr: '0xa6', name: 'g', at: '9:18', s: 0, e: 300 },
            { addr: '0xa7', url: 'file:///t/c/drv.mjs', at: '1:1', s: 0, e: 300 }]), 0, 0, WANT,
        { cls: 'OK_ONE', kind: 'ONE', nloc: 2, ctlS: 'WRONG', ctlA: '-' }],
];
for (const [id, log, nrc, prc, line, want] of J) {
    test(`A3 judge ${id}`, () => {
        const r = judgeLog(TRUTH, log, nrc, prc, line + '\n');
        assert.deepEqual({ cls: r.cls, kind: r.kind, nloc: r.nloc, ctlS: r.ctlS, ctlA: r.ctlA }, want);
        if (want.kind !== '-') assert.equal(r.sid, '7', 'the lib.mjs sid');
    });
}

test('A5 parityOf controls: MISMATCH on a text-free AMBIGUOUS, a ONE with the text, a ONE at rc 2; MATCH on the good tuples', () => {
    const P = (pin, status, stdout) => parityOf(pin, { status, stdout }).verdict;
    assert.equal(P('REFUSED', 2, 'VERDICT NO-VERDICT\n'), 'MISMATCH', 'AMBIGUOUS pin, output without the class-window text');
    assert.equal(P('OK_ONE', 0, 'x (class-window: slash: y)\nVERDICT SAME\n'), 'MISMATCH', 'ONE pin, output with the text');
    assert.equal(P('OK_ONE', 2, ''), 'MISMATCH', 'ONE pin, rc 2 and no VERDICT line');
    assert.equal(P('OK_ONE', null, 'VERDICT SAME\n'), 'MISMATCH', 'ONE pin, a signal death (status null)');
    assert.equal(P('REFUSED-OK', 2, 'x (class-window: slash: y)\nVERDICT SAME\n'), 'MISMATCH', 'AMBIGUOUS pin, VERDICT SAME');
    assert.equal(P('VOID-SID', 0, 'VERDICT SAME\n'), 'MISMATCH', 'an unknown pin');
    assert.equal(P('OK_ONE', 0, 'C: SAME\nVERDICT SAME\n'), 'MATCH', 'the ONE tuple');
    assert.equal(P('REFUSED', 2, '  C: NO-VERDICT (class-window: tokenizer: z)\nVERDICT NO-VERDICT\n'), 'MATCH', 'the AMBIGUOUS tuple');
});

test('A6 tierOf: 11.3 is not an audited tier, the four tiers are', () => {
    assert.equal(tierOf('11.3'), 'V8 11.3 is not an audited tier (12.4 / 13.6 / 14.6 / 15.6)');
    for (const k of TIERS) assert.equal(tierOf(k), false, `tier ${k}`);
});

// ======================= live rows (audited V8 tiers) =======================

const RES = new Map();
for (const seed of SEEDS) {
    const pin = pinOf(seed);
    test(`A4 live seed ${seed} pin ${pin}`, { skip: tierSkip }, () => {
        const r = liveSeed(seed);
        RES.set(seed, r);
        const why = `seed ${seed} (V8 ${V8K}): ${r.cls} kind ${r.kind} nloc ${r.nloc}; node rc ${r.nodeRc} [${r.nodeErr}]; ` +
            `prototype rc ${r.protoRc} '${r.protoLine}' [${r.protoErr}]`;
        if (r.cls.startsWith('VOID') || r.cls === 'ERR') assert.fail(`premise broke, ${why}`);
        assert.equal(r.cls, pin, `class != pin, ${why}`);
        const ctl = r.kind === 'ONE' ? r.ctlS : r.ctlA;
        assert.equal(ctl, 'WRONG', `the stand-in control (${r.kind === 'ONE' ? 'shift' : 'always-ONE'}) is not WRONG, ${why}`);
        assert.equal(r.left, 0, `TMPDIR holds ${r.left} entries, ${why}`);
    });
}
test('A4 aggregate: exactly 48 results, 0 WRONG / VOID / ERR, OK_ONE >= 10, 48 / 48 controls WRONG', { skip: tierSkip }, () => {
    assert.equal(RES.size, SEEDS.length, `${RES.size} live results, want ${SEEDS.length} (a missing row fails)`);
    const n = {};
    let ctl = 0;
    for (const r of RES.values()) {
        n[r.cls] = (n[r.cls] || 0) + 1;
        if ((r.kind === 'ONE' ? r.ctlS : r.ctlA) === 'WRONG') ctl++;
    }
    const bad = Object.keys(n).filter((c) => c === 'WRONG' || c === 'ERR' || c.startsWith('VOID'));
    assert.deepEqual(bad, [], `classes ${JSON.stringify(n)}`);
    assert.ok(n.OK_ONE >= 10, `OK_ONE ${n.OK_ONE || 0} < 10: a refuse-everything prototype is never WRONG (${JSON.stringify(n)})`);
    assert.equal(ctl, SEEDS.length, `stand-in controls WRONG ${ctl} / ${SEEDS.length}`);
});

for (const [seed, pin, tok] of PARITY) {
    test(`A5 parity seed ${seed} pin ${pin}`, { skip: tierSkip }, () => {
        const r = paritySeed(seed);
        const v = /^VERDICT.*$/m.exec(r.stdout);
        const why = `seed ${seed} (V8 ${V8K}): rc ${r.status} signal ${r.signal}, ${v ? v[0] : 'no VERDICT'}; stderr [${tail(r.stderr)}]`;
        const p = parityOf(pin, r);
        assert.equal(p.verdict, 'MATCH', `${p.why}; ${why}`);
        if (tok !== null) assert.ok(r.stdout.includes(`(class-window: ${tok}:`), `no '(class-window: ${tok}:' on stdout; ${why}`);
        assert.equal(r.left, 0, `TMPDIR holds ${r.left} entries; ${why}`);
    });
}

test('A6 retention: no cwf-* dir left in os.tmpdir()', () => {
    for (const t of MADE) assert.equal(existsSync(t), false, `left behind: ${t}`);
    assert.equal(cwfCount(), CWF_BEFORE, 'cwf-* entries in os.tmpdir() before / after');
});
