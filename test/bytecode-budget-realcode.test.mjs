// test/bytecode-budget-realcode.test.mjs -- L12 G5 B1: `--context` on recorded real-code traces, offline.
// Input: test/fixtures/bytecode-budget/r5-node-26.8.2/ (README.md there): 41 verbatim `--print-bytecode` captures of
// LiteSignal, LiteLogLogN and LiteArena functions, and EXPECT.tsv, frozen before the first --context run on them.
// Oracle: every expected line is BUILT here from EXPECT.tsv at run time, never copied from a tool run.
// The `changed:` lists stand here a second time as literals (CHANGED), so a wrong EXPECT edit and a wrong builder
// cannot cancel out. A fake node (sh builtins + `exec cat`) serves the traces: no real node is started by the tool.
// 8 tool runs, 96 probes: P1-P5, one report run, P2 mode-off, one SAME control; + 8 probes per awk twin that runs.
// A comparator returns problem texts "[<run>/<key>] want .. got ..": each control names the exact keys that go red.
// BB_R5_SCRIPT=<root> runs the rows on another root (the recorded lane: pre-context root, M-REG, M-STAR).
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { accessSync, chmodSync, constants, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
    realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { capSync } from './spawn-cap.mjs';

beforeEach(() => new Promise((r) => setImmediate(r)));   // as test/bytecode-budget.test.mjs:17

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = process.env.BB_R5_SCRIPT || join(HERE, '..', 'bytecode-budget.sh');
if (process.env.BB_R5_SCRIPT) console.log(`# BB_R5_SCRIPT=${process.env.BB_R5_SCRIPT}`);
const FIX = join(HERE, 'fixtures', 'bytecode-budget', 'r5-node-26.8.2');
const CI_STRICT = process.env.CI === 'true';
const OPTS = { skip: process.platform === 'win32' ? 'bash script: POSIX hosts only' : false };
const CAP = 120000;
// EXPECT_SHA: frozen 2026-12-13, before any --context run on a trace (.handoff/l12-g5g6/G5-FREEZE.txt)
const EXPECT_SHA = '2205fa722058af76207127681dff2ef8e076cdd1cd969375d1df7b41fef7dd21';
// SUMS_SHA: pinned again after that freeze, for a wording fix in README.md; every other line is the frozen one
const SUMS_SHA = 'd69de145b2bf6d8be95bb10ca7878b5d1815bbdb8fbe099c31f2cf383b3eb56f';
// the exact `changed:` lists, per run and fn: every fn not named here reads SAME
const CHANGED = {
    P1: { createRegistry: 'len(2181->2211),ctx(118->123),nocell(174->182)',
        flushEffects: 'len(442->456),nocell(9->10)', effectTail: 'len(25->46)' },
    P2: { flushEffects: 'len(442->470),reg(18->19)' },
    P3: { _bmpNextGEQ: 'len(411->363)', _bmpPrevLEQ: 'len(373->332)' },
    P4: {},
    P5: { joinN: 'len(420->435)' },
};
const RUNS = Object.keys(CHANGED);
const SPAWNS = { P1: 29, P2: 9, P3: 33, P4: 29, P5: 9, report: 9, 'P2-off': 8 };
const REPORT = { side: 'sig-after', fns: ['createRegistry', 'flushEffects'] };

// ---- the private root R: every file this test makes; a failed comparison keeps its R/fail-* dir ----
const R = realpathSync(mkdtempSync(join(tmpdir(), 'bb-r5-')));
const failsOf = (root) => readdirSync(root).filter((n) => n.startsWith('fail-'));
function cleanup(root) {
    for (const n of readdirSync(root)) if (!n.startsWith('fail-')) rmSync(join(root, n), { recursive: true });
    if (failsOf(root).length === 0) rmSync(root, { recursive: true });
}
after(() => {
    cleanup(R);
    if (existsSync(R)) console.log(`# kept: ${failsOf(R).map((n) => join(R, n)).join(' ')}`);
});

// ---- fixtures: the pins, EXPECT.tsv ----
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
function treeOf(dir, rel = '') {   // rel path -> bytes, of every file below dir
    const out = new Map();
    for (const n of readdirSync(join(dir, rel)).sort()) {
        const r = rel ? `${rel}/${n}` : n;
        if (statSync(join(dir, r)).isDirectory()) for (const [k, v] of treeOf(dir, r)) out.set(k, v);
        else out.set(r, readFileSync(join(dir, r)));
    }
    return out;
}
function pinProblems(tree) {
    const out = [], want = new Map();
    const pin = (f, s) => { if (sha(tree.get(f) ?? '') !== s) out.push(`[pin/${f}] sha256 is not the pinned ${s}`); };
    pin('EXPECT.tsv', EXPECT_SHA);
    pin('SHA256SUMS', SUMS_SHA);
    for (const l of String(tree.get('SHA256SUMS')).split('\n').filter(Boolean)) want.set(l.slice(66), l.slice(0, 64));
    for (const [f, s] of want) if (!tree.has(f)) out.push(`[sums/${f}] missing`);
        else if (sha(tree.get(f)) !== s) out.push(`[sums/${f}] sha256 is not the one in SHA256SUMS`);
    for (const f of tree.keys()) if (f !== 'SHA256SUMS' && !want.has(f)) out.push(`[sums/${f}] not in SHA256SUMS`);
    return out;
}
// E.side / E.case / E.run: the rows as { column: text }, the column names from the `#side` / `#case` / `#run` heads
function parseExpect(text) {
    const E = { side: [], case: [], run: [] }, heads = {};
    for (const l of text.split('\n').filter(Boolean)) {
        const [kind, ...f] = l.split('\t');
        if (kind.startsWith('#')) { heads[kind.slice(1)] = f; continue; }
        assert.ok(E[kind] && f.length === heads[kind].length, `EXPECT.tsv: a bad row: ${l}`);
        E[kind].push(Object.fromEntries(heads[kind].map((h, i) => [h, f[i]])));
    }
    return E;
}
let expectCache = null;
function frozen() {   // EXPECT.tsv, only ever with the frozen sha256
    if (!expectCache) {
        const b = readFileSync(join(FIX, 'EXPECT.tsv'));
        assert.equal(sha(b), EXPECT_SHA, '[pin/EXPECT.tsv] not the frozen file');
        expectCache = parseExpect(String(b));
    }
    return expectCache;
}

// ---- the expected lines, built from EXPECT.tsv ----
const sideOf = (E, side, fn) => E.side.find((s) => s.side === side && s.fn === fn);
const runRow = (E, id) => E.run.find((r) => r.run === id);
const changedOf = (b, a) => ['len', 'ctx', 'nocell', 'reg'].filter((k) => b[k] !== a[k])
    .map((k) => `${k}(${b[k]}->${a[k]})`).join(',');
const ctxLine = (s, label) => `  ${s.fn}[${s.hdr}] ${label}len=${s.len} ctx=${s.ctx} nocell=${s.nocell}` +
    `(distinct=${s.distinct}) reg=${s.reg} frame=${s.frame} star16=${s.star16}`;
const rowLine = (s, b, a) => `    before=${b} after=${a}  ${s.len} ctx=${s.ctx} nocell=${s.nocell} reg=${s.reg}`;
function wantLines(E, id) {   // [key, line] in print order
    if (id === 'report') return REPORT.fns.map((fn) => [fn, ctxLine(sideOf(E, REPORT.side, fn), '')]);
    const r = runRow(E, id), out = [];
    for (const fn of r.fns.split(',')) {
        const b = sideOf(E, r.before, fn), a = sideOf(E, r.after, fn), ch = changedOf(b, a);
        out.push([`${fn}/before`, ctxLine(b, 'before ')], [`${fn}/after`, ctxLine(a, 'after  ')]);
        if (ch === '') {
            out.push([`${fn}/verdict`, `  ${fn}: SAME -- identical (len, ctx, nocell, reg) multiset`]);
            continue;
        }
        out.push([`${fn}/verdict`, `  ${fn}: DIFF -- changed: ${ch}`]);
        const rows = [[Number(b.len), rowLine(b, 1, 0)], [Number(a.len), rowLine(a, 0, 1)]].sort((x, y) => x[0] - y[0]);
        rows.forEach(([, l], i) => out.push([`${fn}/row${i + 1}`, l]));
    }
    return out;
}
function wantSpawns(id, mode, before, after2, fns) {   // "<cwd>|<argc>|<argv>", every fake spawn in order
    const w = join(R, `run-${id}`, 'w'), pb = '--no-flush-bytecode --print-bytecode --print-bytecode-filter=';
    const out = [`${w}|1|--version`, `${w}|1|--v8-options`, `${w}|1|--v8-options`];
    if (mode === 'on') out.push(`${w}|2|-p process.versions.v8`);
    out.push(`${w}|5|${pb}* -e console.log('')`);
    for (const fn of fns) for (let k = 0; k < 2; k++) for (const s of [before, after2].filter(Boolean)) {
        out.push(`${join(R, 'drv', s)}|4|${pb}${fn} ./driver.mjs`);
    }
    return out;
}

// ---- comparators: a list of "[<run>/<key>] want .. got .." texts, empty = equal ----
const CTX_LINE = /^  \S+\[\d+\/\d+\] /, VERD_LINE = /^  \S+: (SAME|DIFF) /, ROW_LINE = /^ {4}before=/;
const kept = (l) => CTX_LINE.test(l) || VERD_LINE.test(l) || ROW_LINE.test(l);
// A found line's own key: its fn and kind. A rows line belongs to the fn of the last context or verdict line above it
// and takes the key of that fn's wanted row with the same `before=B after=A` (the [n/m] header is not in a key)
const ROW_HEAD = /^ {4}before=\d+ after=\d+ /;
function keyed(want, have) {
    const headOf = (l) => (ROW_HEAD.exec(l) || [l])[0].trim();
    const rows = new Map(want.filter(([, l]) => ROW_LINE.test(l))
        .map(([k, l]) => [`${k.split('/')[0]}|${headOf(l)}`, k]));
    let fn = '?';
    return have.map((l) => {
        if (ROW_LINE.test(l)) return [rows.get(`${fn}|${headOf(l)}`) ?? `${fn}/${headOf(l)}`, l];
        const c = /^  (\S+)\[\d+\/\d+\] (before |after  )?/.exec(l);
        if (c) { fn = c[1]; return [c[2] ? `${fn}/${c[2].trim()}` : fn, l]; }
        fn = /^  (\S+): /.exec(l)[1];
        return [`${fn}/verdict`, l];
    });
}
function compare(E, id, got) {
    const out = [], lines = got.stdout.split('\n'), report = id === 'report';
    const eq = (key, want, g) => {
        if (want !== g) out.push(`[${id}/${key}] want ${JSON.stringify(want)} got ${JSON.stringify(g)}`);
    };
    const r = report ? { exit: '0', verdict: 'REPORTED', probes: '4' } : runRow(E, id);
    const fns = report ? REPORT.fns : r.fns.split(',');
    const sides = report ? [REPORT.side] : [r.before, r.after];
    const want = wantLines(E, id), have = lines.filter(kept);
    const wanted = new Set(want.map(([k]) => k)), found = new Map(), extra = [];
    for (const [k, l] of keyed(want, have)) {
        if (wanted.has(k) && !found.has(k)) found.set(k, l); else extra.push([k, l]);
    }
    for (const [key, line] of want) eq(key, line, found.get(key));
    for (const [key, line] of extra) eq(`extra ${key}`, undefined, line);
    eq('order', want.map(([k]) => k).filter((k) => found.has(k)).join(' '), [...found.keys()].join(' '));
    if (!report) {
        const diffs = lines.map((l) => /^  (\S+): DIFF -- changed: (.*)$/.exec(l)).filter(Boolean);
        eq('literal', JSON.stringify(CHANGED[id]), JSON.stringify(Object.fromEntries(diffs.map((m) => [m[1], m[2]]))));
    }
    for (const fn of fns) for (const s of sides) eq(`${fn}/base`, '0', sideOf(E, s, fn).base);
    eq('exit', Number(r.exit), got.status);
    eq('VERDICT', `VERDICT ${r.verdict}`, lines.filter((l) => l.startsWith('VERDICT')).join(' + '));
    eq('stderr', '', got.stderr);
    eq('tmp', '', tmpOf(got).join(' '));
    eq('probes', Number(r.probes), got.spawns.filter((l) => l.endsWith(' ./driver.mjs')).length);
    eq('spawns', wantSpawns(id, 'on', sides[0], sides[1], fns).join('\n'), got.spawns.join('\n'));
    eq('spawn count', SPAWNS[id], got.spawns.length);
    return out;
}
const idsOf = (problems) => problems.map((p) => /^\[[^/]+\/([^\]]+)\]/.exec(p)[1]);
function check(E, id, got, failRoot = R) {
    const bad = compare(E, id, got);
    if (bad.length === 0) return;
    const dir = mkdtempSync(join(failRoot, 'fail-'));
    const files = { stdout: got.stdout, stderr: got.stderr, spawns: got.spawns.join('\n'), problems: bad.join('\n'),
        expect: wantLines(E, id).map(([k, l]) => `${k}\t${l}`).join('\n') };
    for (const [n, text] of Object.entries(files)) writeFileSync(join(dir, n), `${text}\n`);
    assert.fail(`${bad.length} problem(s), log kept in ${dir}\n${bad.join('\n')}\nstderr: ${got.stderr}`);
}
// the head's node path and driver paths are this host's: cut to <NODE> and the side name, each exactly once
function norm(text) {
    let out = text;
    for (const [re, to] of [[/^(bytecode-budget  node v\S+  ).*(  \(NODE_OPTIONS, .*)$/gm, '$1<NODE>$2'],
        [/^(before  ).*\/([^/]+\/driver\.mjs  sha256\/8 [0-9a-f]{8})$/gm, '$1$2'],
        [/^(after   ).*\/([^/]+\/driver\.mjs  sha256\/8 [0-9a-f]{8})$/gm, '$1$2']]) {
        assert.equal((out.match(re) || []).length, 1, `[norm] ${re} must match one line of\n${text}`);
        out = out.replace(re, to);
    }
    return out;
}
const strip = (text) => text.split('\n').filter((l) => !kept(l)).join('\n');
const liveOf = (id) => norm(readFileSync(join(FIX, 'live-prel12', `${id}.txt`), 'utf8'));
const asLive = (got) => norm(`${got.stdout}rc=${got.status}\n`);
function textProblems(id, want, got) {
    const w = want.split('\n'), g = got.split('\n'), out = [];
    for (let i = 0; i < Math.max(w.length, g.length); i++) if (w[i] !== g[i]) {
        out.push(`[${id}/line ${i + 1}] want ${JSON.stringify(w[i])} got ${JSON.stringify(g[i])}`);
    }
    return out;
}

// ---- the fake node and the runner ----
const STRIP_ENV = ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'BASH_ENV', 'ENV', 'GIT_EDITOR', 'EDITOR', 'VISUAL',
    'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE'];
function cleanEnv(extra) {
    const e = { ...process.env };
    for (const k of STRIP_ENV) delete e[k];
    e.NODE_V8_COVERAGE = undefined;   // node re-adds a deleted one
    return { ...e, ...extra };
}
// The whole argv of every spawn is pinned; anything else exits 9 with the reason. The side = the cwd's basename.
function writeFake(dir, traces) {
    const q = (s) => `'${s.replaceAll("'", "'\\''")}'`, sides = [...new Set(frozen().side.map((s) => s.side))];
    const fake = join(dir, 'node');
    writeFileSync(fake, `#!/bin/sh
FIX=${q(FIX)}; TR=${q(traces)}
no() { printf 'fake node: %s\\n' "$1" >&2; exit 9; }
printf '%s|%s|%s\\n' "$(pwd -P)" "$#" "$*" >>${q(join(dir, 'spawns.log'))} || no 'cannot log'
[ -z "\${NODE_OPTIONS+x}" ] || no 'NODE_OPTIONS is set'
case "$#:$1" in
  1:--version) read -r v <"$FIX/versions.txt"; printf '%s\\n' "$v"; exit 0 ;;
  1:--v8-options) exec cat "$FIX/v8-options-excerpt.txt" ;;
  2:-p) [ "$2" = process.versions.v8 ] || no "argv $*"
    { read -r v; read -r v; } <"$FIX/versions.txt"; printf '%s\\n' "$v"; exit 0 ;;
  5:--no-flush-bytecode)
    [ "$2 $3 $4 $5" = "--print-bytecode --print-bytecode-filter=* -e console.log('')" ] || no "argv $*"
    exec cat "$FIX/base-star.txt" ;;
  4:--no-flush-bytecode)
    [ "$2 $4" = '--print-bytecode ./driver.mjs' ] || no "argv $*"
    case "$3" in --print-bytecode-filter=?*) fn=\${3#*=} ;; *) no "argv $*" ;; esac
    side=$(pwd -P); side=\${side##*/}
    case ' ${sides.join(' ')} ' in *" $side "*) ;; *) no "unknown side $side" ;; esac
    [ -f "$TR/$side/$fn.txt" ] || no "unknown fn $fn"
    exec cat "$TR/$side/$fn.txt" ;;
esac
no "argv $*"
`);
    chmodSync(fake, 0o755);
    return fake;
}
function driver(side) {   // R/drv/<side>/driver.mjs, the captured driver (never run: the fake only reads its cwd)
    const d = join(R, 'drv', side);
    mkdirSync(d, { recursive: true });
    cpSync(join(FIX, side, 'driver.mjs'), join(d, 'driver.mjs'));
    return join(d, 'driver.mjs');
}
const tmpOf = (got) => readdirSync(join(got.dir, 'tmp'));
const cache = new Map();
function tool(id, { before, after: aft, fns, context = true, traces = FIX, path = process.env.PATH }) {
    if (cache.has(id)) return cache.get(id);
    const dir = join(R, `run-${id}`);
    for (const d of ['tmp', 'w']) mkdirSync(join(dir, d), { recursive: true });
    const args = [SCRIPT, ...(aft ? ['--diff'] : []), ...(context ? ['--context'] : []), '--node',
        writeFake(dir, traces), '--fn', fns.join(','), ...[before, aft].filter(Boolean).map(driver)];
    const res = capSync('bash', args, { encoding: 'utf8', cwd: join(dir, 'w'), stdio: ['ignore', 'pipe', 'pipe'],
        env: cleanEnv({ TMPDIR: join(dir, 'tmp'), PATH: path }) }, CAP, `bytecode-budget.sh real-code run ${id}`);
    const log = join(dir, 'spawns.log');
    const spawns = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : [];
    const got = { dir, status: res.status, stdout: res.stdout, stderr: res.stderr, spawns };
    cache.set(id, got);
    return got;
}
function runOf(id) {
    if (id === 'report') return tool(id, { before: REPORT.side, fns: REPORT.fns });
    const [row, off] = id.split('-'), r = runRow(frozen(), row);
    return tool(id, { before: r.before, after: r.after, fns: r.fns.split(','), context: !off });
}

// ---- pins and the frozen table ----
test('pins: EXPECT.tsv and SHA256SUMS have the pinned sha256, every fixture file is the one in SHA256SUMS', () => {
    assert.deepEqual(pinProblems(treeOf(FIX)), []);
    const t = treeOf(FIX), flip = (f) => { const b = Buffer.from(t.get(f)); b[b.length >> 1] ^= 1; t.set(f, b); };
    flip('EXPECT.tsv'); flip('sig-r0a/flushEffects.txt'); t.delete('arena-after/joinN.txt'); t.set('stray', '');
    assert.deepEqual(pinProblems(t).map((p) => p.split('] ')[0].slice(1)), ['pin/EXPECT.tsv', 'sums/EXPECT.tsv',
        'sums/arena-after/joinN.txt', 'sums/sig-r0a/flushEffects.txt', 'sums/stray'], 'control: each change by name');
});

function tableProblems(E) {   // base against base-star.txt, the case and run rows against the side rows
    const out = [], eq = (key, want, g) => { if (want !== g) out.push(`[${key}] want ${want} got ${g}`); };
    const names = [...readFileSync(join(FIX, 'base-star.txt'), 'utf8')
        .matchAll(/^\[generated bytecode for function: (\S+) \(0x/gm)].map((m) => m[1]);
    eq('base-star/WritableState', true, names.includes('WritableState'));
    for (const s of E.side) eq(`${s.side}/${s.fn}/base`, names.includes(s.fn) ? '1' : '0', s.base);
    for (const c of E.case) {
        const per = c.fns.split(',').map((fn) => [fn, changedOf(sideOf(E, c.before, fn), sideOf(E, c.after, fn))]);
        eq(`${c.case}/changed`, per.map(([fn, ch]) => `${fn}=${ch || 'SAME'}`).join(';'), c['changed-per-fn']);
        eq(`${c.case}/verdict`, per.some(([, ch]) => ch) ? 'DIFF 1' : 'SAME 0', `${c.verdict} ${c.exit}`);
    }
    for (const r of E.run) {
        const cs = r.cases.split(',').map((n) => E.case.find((c) => c.case === n));
        eq(`${r.run}/fns`, cs.map((c) => c.fns).join(','), r.fns);
        eq(`${r.run}/probes`, String(4 * r.fns.split(',').length), r.probes);
    }
    return out;
}
test('EXPECT.tsv: 41 sides, 8 cases, 5 runs agree with each other; the 5 runs print every side (42 lines)', () => {
    const E = frozen();
    assert.deepEqual([E.side.length, E.case.length, E.run.length], [41, 8, 5]);
    assert.deepEqual(E.run.map((r) => r.run), RUNS);
    assert.deepEqual(E.run.flatMap((r) => r.cases.split(',')), E.case.map((c) => c.case), 'each case rides one run');
    assert.deepEqual(tableProblems(E), []);
    const used = E.run.flatMap((r) => r.fns.split(',').flatMap((fn) => [`${r.before}/${fn}`, `${r.after}/${fn}`]));
    assert.equal(used.length, 42);
    assert.deepEqual([...new Set(used)].sort(), E.side.map((s) => `${s.side}/${s.fn}`).sort());
    const X = structuredClone(E);
    X.case[3]['changed-per-fn'] = 'flushEffects=len(442->470)';
    X.run[1].probes = '5';
    assert.deepEqual(tableProblems(X).map((p) => p.split('] ')[0]), ['[R5.2/changed', '[P2/probes'], 'control');
});

// ---- the rows: values, verdicts, exits, spawns, retention ----
for (const id of [...RUNS, 'report']) {
    test(`${id}: context lines, verdicts, rows, exit, spawns and an empty TMPDIR, as EXPECT.tsv says`, OPTS, () => {
        check(frozen(), id, runOf(id));
    });
}

// ---- fidelity: the recorded live run of the tool before --context (live-prel12/) ----
for (const id of RUNS) {
    test(`${id} fidelity: minus context / verdict / rows lines the output is the live pre-context run's`, OPTS, () => {
        const got = runOf(id), live = liveOf(id), fns = runRow(frozen(), id).fns.split(',');
        const count = (text, re) => text.split('\n').filter((l) => re.test(l)).length;
        assert.deepEqual([count(got.stdout, CTX_LINE), count(got.stdout, VERD_LINE), count(live, CTX_LINE),
            count(live, VERD_LINE)], [2 * fns.length, fns.length, 0, fns.length], `[${id}/stripped]\n${got.stdout}`);
        assert.deepEqual(textProblems(id, strip(live), strip(asLive(got))), []);
        assert.ok(strip(live).split('\n').length > 3 * fns.length, 'not vacuous');
    });
}
test('P2 mode off: the whole output and the exit are the live run\'s, 8 spawns (no -p), an empty TMPDIR', OPTS, () => {
    const got = runOf('P2-off');
    assert.deepEqual(textProblems('P2-off', liveOf('P2'), asLive(got)), []);
    assert.equal(got.stderr, '');
    assert.deepEqual(tmpOf(got), []);
    assert.deepEqual(got.spawns, wantSpawns('P2-off', 'off', 'sig-before', 'sig-r0a', ['flushEffects']));
    assert.equal(got.spawns.length, SPAWNS['P2-off']);
    const odd = textProblems('P2-off', liveOf('P2'), asLive(got).replace('470 bytes: over', '470 bytes: under'));
    assert.deepEqual(odd.map((p) => p.split('] ')[0]), ['[P2-off/line 10'], 'control: one changed word is one line');
});

// ---- controls ----
test('control: sig-r0a served with sig-before\'s traces -> the tool says SAME, exit 0, and P2 is red', OPTS, () => {
    const tr = join(R, 'traces-same');
    for (const s of ['sig-before', 'sig-r0a']) {
        mkdirSync(join(tr, s), { recursive: true });
        cpSync(join(FIX, 'sig-before', 'flushEffects.txt'), join(tr, s, 'flushEffects.txt'));
    }
    const got = tool('same', { before: 'sig-before', after: 'sig-r0a', fns: ['flushEffects'], traces: tr });
    assert.equal(got.status, 0, got.stdout + got.stderr);
    assert.ok(got.stdout.endsWith('\n\nVERDICT SAME\n'), got.stdout);
    assert.deepEqual(tmpOf(got), []);
    const spawns = got.spawns.map((l) => l.replace(join(R, 'run-same'), join(R, 'run-P2')));
    assert.deepEqual(idsOf(compare(frozen(), 'P2', { ...got, spawns })), ['flushEffects/after', 'flushEffects/verdict',
        'flushEffects/row1', 'flushEffects/row2', 'literal', 'exit', 'VERDICT']);
});
test('control: each EXPECT column + 1 is red by name; the red run keeps exactly one fail-* log', OPTS, () => {
    const got = runOf('P2'), fn = 'flushEffects', moved = [`${fn}/after`, `${fn}/verdict`, `${fn}/row2`];
    const plus = (kind, col, to) => {
        const X = structuredClone(frozen());
        const row = kind === 'side' ? sideOf(X, 'sig-r0a', fn) : runRow(X, 'P2');
        row[col] = to ?? String(Number(row[col]) + 1);
        return X;
    };
    for (const [kind, col, ids, to] of [['side', 'len', moved], ['side', 'ctx', moved], ['side', 'nocell', moved],
        ['side', 'reg', moved], ['side', 'star16', [`${fn}/after`]], ['side', 'distinct', [`${fn}/after`]],
        ['side', 'frame', [`${fn}/after`]], ['side', 'hdr', [`${fn}/after`], '1/2'], ['side', 'base', [`${fn}/base`]],
        ['run', 'exit', ['exit']], ['run', 'probes', ['probes']], ['run', 'verdict', ['VERDICT'], 'SAME']]) {
        assert.deepEqual(idsOf(compare(plus(kind, col, to), 'P2', got)), ids, `${kind} ${col}`);
    }
    const ctl = join(R, 'ctl');
    mkdirSync(ctl);
    assert.throws(() => check(plus('side', 'star16'), 'P2', got, ctl), (e) => e instanceof assert.AssertionError &&
        e.message.includes('star16=12" got ') && e.message.includes(join(ctl, failsOf(ctl)[0])));
    assert.equal(failsOf(ctl).length, 1);
    assert.match(readFileSync(join(ctl, failsOf(ctl)[0], 'problems'), 'utf8'), /^\[P2\/flushEffects\/after\] want /);
});
test('control: an edited verdict line, a wrong exit and a file left in TMPDIR are each red by name', OPTS, () => {
    const got = runOf('P2'), E = frozen();
    const edit = (from, to) => {
        assert.equal(got.stdout.split(from).length, 2, `one match of ${from}`);
        return { ...got, stdout: got.stdout.replace(from, to) };
    };
    const verd = ['flushEffects/verdict', 'literal'];
    assert.deepEqual(idsOf(compare(E, 'P2', edit(',reg(18->19)', ''))), verd);
    assert.deepEqual(idsOf(compare(E, 'P2', edit(',reg(18->19)', ',reg(18->19),star16(5->11)'))), verd);
    assert.deepEqual(idsOf(compare(E, 'P2', { ...got, status: 0 })), ['exit']);
    const left = join(got.dir, 'tmp', 'bytecode-budget.planted');
    writeFileSync(left, '');
    const bad = compare(E, 'P2', got);
    rmSync(left);
    assert.deepEqual(bad, ['[P2/tmp] want "" got "bytecode-budget.planted"']);
});
test('control: lines are paired by their own key: a lost, a stray, two swapped and a lost verdict line', OPTS, () => {
    const got = runOf('P1'), E = frozen(), lines = got.stdout.split('\n');
    const at = (re) => lines.findIndex((l) => re.test(l));
    const b = at(/^  createRegistry\[\S+\] before /), a = at(/^  createRegistry\[\S+\] after /);
    const v = at(/^  createRegistry: DIFF /);
    assert.ok(b >= 0 && a >= 0 && v >= 0 && ROW_LINE.test(lines[v + 1]), got.stdout);
    const keys = (edit) => {
        const x = lines.slice();
        edit(x);
        return idsOf(compare(E, 'P1', { ...got, stdout: x.join('\n') }));
    };
    assert.deepEqual(keys(() => {}), []);
    assert.deepEqual(keys((x) => x.splice(a, 1)), ['createRegistry/after']);
    assert.deepEqual(keys((x) => x.splice(b, 0, '  stray[1/1] before len=1 ctx=0')), ['extra stray/before']);
    assert.deepEqual(keys((x) => x.splice(a, 0, x[a])), ['extra createRegistry/after']);
    assert.deepEqual(keys((x) => { [x[b], x[a]] = [x[a], x[b]]; }), ['order']);
    assert.deepEqual(keys((x) => x.splice(v, 1)), ['createRegistry/verdict', 'literal']);
});
test('control: the fake node serves the pinned argv only, every looser one exits 9 with its reason', OPTS, () => {
    const dir = join(R, 'fake');
    mkdirSync(dir);
    const fake = writeFake(dir, FIX), stray = join(dir, 'sig-none');
    mkdirSync(stray);
    driver('sig-before');
    const [A, B, D] = ['--no-flush-bytecode', '--print-bytecode', './driver.mjs'];
    const F = (fn) => `--print-bytecode-filter=${fn}`, ok = [A, B, F('createRegistry'), D];
    const call = (args, env = {}, cwd = join(R, 'drv', 'sig-before')) => capSync(fake, args,
        { encoding: 'utf8', cwd, env: cleanEnv(env) }, CAP, 'fake node');
    const good = call(ok);
    assert.equal(good.status, 0, good.stderr);
    assert.equal(good.stdout, readFileSync(join(FIX, 'sig-before', 'createRegistry.txt'), 'utf8'));
    const argv = (a) => [a, `argv ${a.join(' ')}`];
    for (const [args, why, env, cwd] of [argv([...ok, '--x']), argv([B, A, F('createRegistry'), D]),
        argv([A, '--x', F('createRegistry'), D]), argv([A, B, F('createRegistry'), 'driver.mjs']),
        argv([A, B, '--x=createRegistry', D]), argv(['-p', 'process.version']),
        argv([B, F('createRegistry'), D]), [[A, B, F('create'), D], 'unknown fn create'],
        [ok, 'NODE_OPTIONS is set', { NODE_OPTIONS: '' }], [[A, B, F('nope'), D], 'unknown fn nope'],
        [ok, 'unknown side sig-none', {}, stray]]) {
        const r = call(args, env, cwd);
        assert.deepEqual([r.status, r.stdout, r.stderr], [9, '', `fake node: ${why}\n`]);
    }
});
test('control: the cleanup removes a clean root and keeps only the fail-* logs of a red one', () => {
    for (const [name, sub, want] of [['clean', ['run-a'], null], ['red', ['run-a', 'fail-x'], ['fail-x']]]) {
        const root = join(R, `cleanup-${name}`);
        for (const s of sub) mkdirSync(join(root, s), { recursive: true });
        cleanup(root);
        assert.deepEqual(existsSync(root) ? readdirSync(root) : null, want, name);
    }
});

// ---- awk twins: the same fn blocks under gawk and mawk ----
function findOn(name, path) {
    for (const d of path.split(':').filter(Boolean)) {
        try { accessSync(join(d, name), constants.X_OK); return join(d, name); } catch { /* the next dir */ }
    }
    return null;
}
// C-AWKSKIP: an absent awk is a failure on a Linux CI leg, a SKIP with the reason anywhere else
function awkGate(name, platform, strict, path) {
    const bin = findOn(name, path);
    if (bin) return { bin };
    const why = `${name} is not on PATH`;
    if (platform !== 'linux' || !strict) return { skip: why };
    return { fail: `${why} (Linux, CI=true: a twin row fails, never skips)` };
}
function blockOf(stdout, fn) {   // the lines of one fn: its own and the indented ones below them
    let on = false;
    return stdout.split('\n').filter((l) => {
        if (!l.startsWith('    ')) on = l.startsWith(`  ${fn}: `) || l.startsWith(`  ${fn}[`);
        return on;
    });
}
for (const [name, args, banner] of [['gawk', ['--version'], /^GNU Awk /], ['mawk', ['-W', 'version'], /^mawk /]]) {
    test(`${name} twin: createRegistry and flushEffects of P1 print the same bytes`, OPTS, (t) => {
        const g = awkGate(name, process.platform, CI_STRICT, process.env.PATH);
        if (g.skip) { t.skip(g.skip); return; }
        assert.ok(g.bin, g.fail);
        const v = capSync(g.bin, args, { encoding: 'utf8', input: '' }, CAP, `${name} version`);
        assert.match(v.stdout, banner, `${g.bin} is not ${name}`);
        if (realpathSync(findOn('awk', process.env.PATH)) === realpathSync(g.bin)) {
            t.diagnostic(`the awk on PATH is ${name} itself (${realpathSync(g.bin)}): P1 is this twin`);
            return;
        }
        const shim = join(R, `awk-${name}`);
        mkdirSync(shim);
        symlinkSync(g.bin, join(shim, 'awk'));
        const got = tool(name, { ...runRow(frozen(), 'P1'), fns: REPORT.fns, path: `${shim}:${process.env.PATH}` });
        assert.deepEqual([got.status, got.stderr, tmpOf(got), got.spawns.length], [1, '', [], 13], got.stdout);
        for (const fn of REPORT.fns) {
            const p1 = blockOf(runOf('P1').stdout, fn);
            assert.equal(p1.length, 9, `P1's ${fn} block: 2 counts, 2 limits, 2 context lines, DIFF, 2 rows`);
            assert.deepEqual(blockOf(got.stdout, fn), p1);
        }
    });
}
test('control: an absent awk fails on Linux under CI=true and skips with the reason elsewhere', () => {
    const empty = join(R, 'empty'), full = join(R, 'full');
    mkdirSync(empty);
    mkdirSync(full);
    writeFileSync(join(full, 'mawk'), '', { mode: 0o755 });
    const fail = { fail: 'mawk is not on PATH (Linux, CI=true: a twin row fails, never skips)' };
    assert.deepEqual(awkGate('mawk', 'linux', true, empty), fail);
    assert.deepEqual(awkGate('mawk', 'linux', false, empty), { skip: 'mawk is not on PATH' });
    assert.deepEqual(awkGate('mawk', 'darwin', true, empty), { skip: 'mawk is not on PATH' });
    assert.deepEqual(awkGate('mawk', 'linux', true, `${empty}:${full}`), { bin: join(full, 'mawk') });
});
