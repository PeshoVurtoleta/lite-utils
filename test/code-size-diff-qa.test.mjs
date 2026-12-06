// test/code-size-diff-qa.test.mjs -- csd-130j qa unit U3 (code-size-diff 1.3.0): the gap rows the assertion map found
// (.handoff/csd-130/evidence/qa-u3/MAP.md) plus the C-34 / FILLER 189 prototype twin that adds teeth. Binding spec:
// .handoff/csd-130/PLAN.md CURRENT C-1..C-46. Every row names the mutant it kills; REVERT.md records each revert check.
//   H1  G2 A17 hot body: the built root and src each hold the 21675f0 prototype's per-line CODESIZE_AWK rule (its lines
//       278-325, 48 lines) exactly once, byte for byte. History pin: skips without 21675f0, FAILS under CI=true (law 9).
//   R1  G2 A18 retention: three `--self-test` runs in a private TMPDIR, each `self-test: N check(s) ok`, leave 0 entries
//       (no csd-st.* / code-size-diff.* dir). Must-fail twin: the self-test trap's rm of $ST_D dropped leaves one.
//   M1  G3 A8 mocks: `node mocks/run.mjs --list --tool code-size-diff` is a known tool (exit 2 "no cases selected" while
//       mocks/code-size-diff/ is absent, exit 0 once cases land), never `unknown value`. Twin: the WANT_TOOLS entry dropped.
//   L1  G4 A1 live TF A/A on v22 / v24 / v26 (C-17 node paths, CSDL_NODES_DIR override): natFn judged [turbo]; the
//       `    maglev not reached on either side` sub-line exactly once iff the spec pins Maglev on for that node's major
//       (FILLER 203: v22 off, v24 on, v26 on; not read from the binary's own --v8-options, which the root also reads;
//       an EXACT-row major with no pin FAILS by name (an off-table version skips first, C-4); the --v8-options default
//       is kept only as a cross-check that must agree), absent with the mode line `tiers turbo` when it is off.
//       EXACT nodes only
//       (repro.txt TF same=20 marker=20, C-19); a node off the table or not on disk SKIPS with the reason (C-4 codes-only
//       rows are code-size-diff-live.test.mjs's).
//   O8  C-34 (PLAN A18-3): the out-input-refuse ROW 8 OLD twin -- the 21675f0 prototype reads an inherited OUT_NAMES and
//       refuses a DRIVER D/drv.js inside --out D (rc 2, 0 spawns, the named refusal) where the live root spawns.
//   P1  csd-131a Unit A (mawk create-before-RHS trap in reported_summary): extracts reported_summary from the root and from
//       the live prototype (one bash spawn each) and compares the exact REPORTED text for the canned record set. Passes on
//       old AND new code under BSD / GNU awk: a regression pin, NOT the law-6 gate (W1 is the gate; the M-mawk twin is the
//       mawk emulation: the fixed statement edited to the unguarded append, which prints the leading comma mawk printed).
//   W1  csd-131a law-6 static gate (no spawn): no shipped script (root *.sh, src/, lib/) nor research/code-size-diff/**/*.sh
//       nor (cw-131) research/class-window/**/*.sh has a per-line awk statement that assigns `a[..] = ... (k in a) ...` /
//       `length(a)` (mawk creates the left-hand side first). Twins: the f4bb16b files give exactly the 3 old sites; the
//       cw-131 planted rows append one finding in memory to a class-window file per depth. KNOWN BLIND SPOT: a statement
//       continued over several lines (the scan is per line).
// Spawns only via capSync (spawn-cap.mjs; S5 census). /bin/bash, never PATH bash. Private dirs under one mkdtemp top
// `csdq-`, removed in after(). Overrides for revert checks: CSDQ_ROOT (the root under test), CSDQ_MOCKS
// (a mocks/run.mjs copy), CSDQ_OLD (a file used as the O8 old twin instead of the git pin).
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, chmodSync, realpathSync, readdirSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = join(HERE, '..');
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const BASH = '/bin/bash';
const ROOT = process.env.CSDQ_ROOT || join(PKG, 'code-size-diff.sh');
const SRC = join(PKG, 'src', 'code-size-diff.sh');
const MOCKS = process.env.CSDQ_MOCKS || join(PKG, 'mocks', 'run.mjs');
const LIVE = join(HERE, 'fixtures', 'code-size-diff', 'live');
const OPTS_FIX = join(HERE, 'fixtures', 'v8flags', 'v8-options.v26.8.2.txt');
const TOOL_CAP = 300000;
const CI_STRICT = process.env.CI === 'true';
const histSkip = (have) => (have === true || CI_STRICT ? false : have);
const histGate = (have) => { if (have !== true) assert.fail(`${have} (CI=true: a history row fails, never skips)`); };

function cleanEnv(extra = {}) {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_')) delete e[k];
    for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'NODE_TEST_CONTEXT', 'EDITOR', 'VISUAL',
        'TMPDIR', 'OUTDIR', 'ME', 'OUT_NAMES', 'POSIXLY_CORRECT', 'SHELLOPTS', 'BASH_ENV', 'ENV', 'CDPATH',
        'CSDQ_ROOT', 'CSDQ_MOCKS', 'CSDQ_OLD']) delete e[k];
    e.GIT_CONFIG_GLOBAL = '/dev/null';
    e.GIT_CONFIG_NOSYSTEM = '1';
    e.NODE_V8_COVERAGE = undefined;   // node re-adds a deleted NODE_V8_COVERAGE (memory b43): set it undefined
    return { ...e, ...extra };
}
const run = (cmd, args, opts, what, cap = TOOL_CAP) =>
    capSync(cmd, args, { encoding: 'utf8', env: cleanEnv(), maxBuffer: 1 << 26, ...opts }, cap, what);
const msg = (r) => `rc=${r.status}\n--- stdout\n${String(r.stdout).slice(-4000)}\n--- stderr\n${String(r.stderr).slice(-4000)}`;

let TOP = null, seq = 0;
function mk(name) {
    if (TOP === null) TOP = realpathSync(mkdtempSync(join(tmpdir(), 'csdq-')));
    const d = join(TOP, `${name}-${++seq}`); mkdirSync(d, { recursive: true }); return d;
}
after(() => { if (TOP !== null) rmSync(TOP, { recursive: true, force: true }); });

// an exact-once, count-checked edit of a text (every mutant / twin of this file)
function editOnce(text, from, to, what) {
    const n = text.split(from).length - 1;
    assert.equal(n, 1, `${what}: the anchor ${JSON.stringify(from)} matched ${n} times (want 1)`);
    const out = text.replace(from, () => to);
    assert.notEqual(out, text, `${what}: the edit changed nothing`);
    return out;
}

// FILLER 196: a stray override is visible in the spec output (one diagnostic line per set variable)
test('ENV overrides of this file (diagnostic only): CSDL_NODES_DIR / CSDQ_ROOT / CSDQ_MOCKS / CSDQ_OLD when set',
    (t) => {
    for (const k of ['CSDL_NODES_DIR', 'CSDQ_ROOT', 'CSDQ_MOCKS', 'CSDQ_OLD']) {
        if (process.env[k] !== undefined) t.diagnostic(`${k}=${process.env[k]}`);
    }
});

// ---- the 21675f0 prototype (C-33's A0 pin; = .handoff/csd-c6/frozen/8f6d0b4-45375555/) --------------------------------
const PROTO = { pin: '21675f0', path: 'research/code-size-diff/code-size-diff.prototype.sh', sha8: '45375555' };
const hasProto = skip ? 'POSIX hosts only'
    : run('git', ['-C', PKG, 'cat-file', '-e', `${PROTO.pin}^{commit}`], {}, 'csdq git cat-file', 30000).status === 0
        ? true : `no git history with ${PROTO.pin}: not checked, never passed`;
let PROTO_TEXT = null;
function protoText() {
    if (PROTO_TEXT !== null) return PROTO_TEXT;
    const g = run('git', ['-C', PKG, 'show', `${PROTO.pin}:${PROTO.path}`], { encoding: 'buffer' }, 'csdq git show prototype', 60000);
    assert.equal(g.status, 0, `git show ${PROTO.pin}:${PROTO.path} failed: ${g.stderr}`);
    assert.equal(createHash('sha256').update(g.stdout).digest('hex').slice(0, 8), PROTO.sha8, `the prototype is not ${PROTO.sha8}`);
    return (PROTO_TEXT = g.stdout.toString('latin1'));
}

// ---- H1: the hot per-line rule (G2 A17) ----------------------------------------------------------------------------------
// the prototype's lines 278-325: the main per-line rule of CODESIZE_AWK from its `{` up to `  if (ty != "JS") next` (runs on
// every log line; G2 SPEC: BYTE-IDENTICAL; 326-350, the target-match loop, became emit_rec by G2 task 1 and is not pinned)
function hotRule(proto) {
    const L = proto.split('\n');
    const block = L.slice(277, 325);
    assert.equal(block.length, 48, 'the prototype rule is 48 lines');
    assert.equal(block[0], '{', 'prototype line 278 opens the per-line rule');
    assert.equal(block[47], '  if (ty != "JS") next', 'prototype line 325 is the last line before the target-match loop (326-350, G2 task 1 rewrote it)');
    assert.ok(block.some((l) => l.includes('failx("code-creation contains TAB")')), 'the rule holds the TAB guard');
    return '\n' + block.join('\n') + '\n';
}
// [] = the text holds the rule exactly once; else the problems
function hotProblems(text, rule, label) {
    const n = text.split(rule).length - 1;
    return n === 1 ? [] : [`${label}: the 48-line hot rule occurs ${n} times (want exactly 1, byte-identical)`];
}

test(`H1 hot body (G2 A17): the built root and src each hold the ${PROTO.pin} prototype's lines 278-325 (the per-line CODESIZE_AWK rule) exactly once, byte-identical -- kills any edit of the hot rule (skips without ${PROTO.pin} history, FAILS under CI=true)`, { skip: skip || histSkip(hasProto) }, () => {
    histGate(hasProto);
    const rule = hotRule(protoText());
    assert.deepEqual([...hotProblems(readFileSync(ROOT, 'latin1'), rule, 'root'), ...hotProblems(readFileSync(SRC, 'latin1'), rule, 'src')], []);
});

test(`H1 must-fail controls: a one-byte edit inside the hot rule, one rule line dropped, and the rule doubled each fail the check`, { skip: skip || histSkip(hasProto) }, () => {
    histGate(hasProto);
    const rule = hotRule(protoText());
    const live = readFileSync(SRC, 'latin1');
    const oneByte = editOnce(live, 'failx("code-creation contains TAB")', 'failx("code-creation contains TAb")', 'H1 one-byte');
    const dropped = editOnce(live, '\n  if (ty != "JS") next\n', '\n', 'H1 line dropped');
    const doubled = live + rule;
    for (const [name, t] of [['one-byte', oneByte], ['line dropped', dropped], ['doubled', doubled]]) {
        assert.equal(hotProblems(t, rule, name).length, 1, `${name}: the check did not flag the mutant`);
    }
});

// ---- R1: --self-test retention (G2 A18) ----------------------------------------------------------------------------------
const ST_OK = /^self-test: [0-9]+ check\(s\) ok$/m;
function selfTest(root, tmp, what) {
    const cwd = mk('stcwd');
    return run(BASH, [root, '--self-test'], { cwd, env: cleanEnv({ PWD: cwd, TMPDIR: tmp }) }, what, 600000);
}
const leftovers = (tmp) => readdirSync(tmp).sort();

test('R1 retention (G2 A18): three --self-test runs in a private TMPDIR each pass and leave 0 entries (no csd-st.* / code-size-diff.* dir) -- kills the self-test trap rm of $ST_D dropped', { skip }, () => {
    const tmp = mk('sttmp');
    for (let k = 1; k <= 3; k++) {
        const r = selfTest(ROOT, tmp, `code-size-diff --self-test run ${k}`);
        assert.equal(r.status, 0, `self-test run ${k}\n${msg(r)}`);
        assert.ok(ST_OK.test(r.stdout), `self-test run ${k}: no "self-test: N check(s) ok" line\n${msg(r)}`);
        assert.ok(!/^FAIL /m.test(r.stdout), `self-test run ${k}: a FAIL line\n${msg(r)}`);
        assert.deepEqual(leftovers(tmp), [], `after self-test run ${k}: entries left in the private TMPDIR`);
    }
});

test('R1 must-fail twin: a root copy whose self-test EXIT trap drops `rm -rf "$ST_D"` (exact-once, count-checked) leaves exactly one csd-st.* dir after one run', { skip }, () => {
    const p = join(mk('r1mut'), 'code-size-diff.sh');
    writeFileSync(p, editOnce(readFileSync(ROOT, 'latin1'), 'set +e; rm -rf \\"\\$ST_D\\"; (exit', 'set +e; (exit', 'R1 mutant'), 'latin1');
    chmodSync(p, 0o755);
    const tmp = mk('r1muttmp');
    selfTest(p, tmp, 'code-size-diff --self-test (R1 mutant)');
    const left = leftovers(tmp);
    assert.equal(left.length, 1, `the mutant left ${JSON.stringify(left)}`);
    assert.match(left[0], /^csd-st\./, 'the left entry is the self-test dir');
});

// ---- M1: the mocks runner knows the tool (G3 A8) -------------------------------------------------------------------------
function mocksList(runMjs, what) {
    const cwd = mk('mcwd');
    return run(process.execPath, [runMjs, '--list', '--tool', 'code-size-diff'], { cwd, env: cleanEnv({ TMPDIR: mk('mtmp') }) }, what, 120000);
}
// [] = the runner accepts code-size-diff as a tool; else the problems
function mocksProblems(r) {
    const bad = [];
    if (/unknown value "code-size-diff"/.test(r.stderr)) bad.push('code-size-diff is an unknown --tool value');
    if (r.status === 2 && !/no cases selected/.test(r.stderr)) bad.push(`exit 2 without "no cases selected"`);
    if (r.status !== 0 && r.status !== 2) bad.push(`exit ${r.status}, want 0 (cases) or 2 (no cases selected)`);
    return bad;
}

test('M1 mocks (G3 A8): node mocks/run.mjs --list --tool code-size-diff -> a known tool (exit 2 "no cases selected" with no case dir, exit 0 with cases), never "unknown value" -- kills the WANT_TOOLS code-size-diff entry dropped', { skip }, () => {
    const r = mocksList(MOCKS, 'mocks --list --tool code-size-diff');
    assert.deepEqual(mocksProblems(r), [], msg(r));
});

test('M1 must-fail twin: a mocks/run.mjs copy without its WANT_TOOLS code-size-diff entry (exact-once) reads code-size-diff as an unknown --tool value; the unmutated copy in the same layout does not', { skip }, () => {
    const line = "  ['code-size-diff.sh', { dir: 'code-size-diff', modes: ['diff', 'report'], isMjs: false }],\n";
    const src = readFileSync(join(PKG, 'mocks', 'run.mjs'), 'utf8');
    const mut = editOnce(src, line, '', 'M1 mutant');
    for (const [name, text, red] of [['copy', src, false], ['mutant', mut, true]]) {
        const d = join(mk(`m1${name}`), 'mocks'); mkdirSync(d);
        writeFileSync(join(d, 'run.mjs'), text);
        const r = mocksList(join(d, 'run.mjs'), `mocks --list (${name})`);
        if (red) {
            assert.ok(mocksProblems(r).includes('code-size-diff is an unknown --tool value'), `the mutant was not flagged\n${msg(r)}`);
        } else {
            assert.deepEqual(mocksProblems(r), [], `the unmutated copy\n${msg(r)}`);
        }
    }
});

// ---- L1: live TF A/A, default tiers per node (G4 A1) --------------------------------------------------------------------
const NODES_DIR = process.env.CSDL_NODES_DIR || join(PKG, '.handoff', 'nodes');
const nodeAt = (ver) => join(NODES_DIR, ver, 'x', `node-${ver}-darwin-arm64`, 'bin', 'node');
const REPRO = readFileSync(join(LIVE, 'repro.txt'), 'utf8');
const exactTF = (ver) => REPRO.split('\n').includes(`lane=TF node=${ver} runs=20 same=20 marker=20 void=0`);
// FILLER 203 oracle: the spec's Maglev default per major, never read from the binary under test (the root reads that
// binary's --v8-options too: an oracle on the same input agrees with its bug). A major with no pin throws by name.
const MAGLEV_PIN = { v22: 'off', v24: 'on', v26: 'on' };
function maglevPin(version) {
    const major = String(version).split('.')[0];
    if (!Object.hasOwn(MAGLEV_PIN, major)) {
        throw new Error(`no Maglev on/off pin for major ${major} (${version}): add it from the spec`);
    }
    return MAGLEV_PIN[major];
}
// cross-check only: the `  --maglev (` stanza's default in this node's --v8-options ('on' / 'off' / null = unreadable)
function maglevDefault(bin) {
    const r = run(bin, ['--v8-options'], {}, `${bin} --v8-options (csdq)`, 60000);
    if (r.status !== 0) return null;
    const L = r.stdout.split('\n');
    const i = L.findIndex((l) => l.startsWith('  --maglev ('));
    if (i < 0) return 'off';
    for (let j = i + 1; j < L.length && !L[j].startsWith('  --'); j++) {
        const m = /default: (--maglev|--no-maglev)\b/.exec(L[j]);
        if (m) return m[1] === '--maglev' ? 'on' : 'off';
    }
    return null;
}
function nodeInfo(label, bin) {
    if (skip) return { label, why: skip };
    if (!existsSync(bin)) return { label, why: `node binary not found: ${bin} (C-17: set CSDL_NODES_DIR)` };
    const r = run(bin, ['--version'], {}, `${bin} --version (csdq)`, 60000);
    const v = String(r.stdout).trim();
    if (r.status !== 0 || !/^v[0-9]+\.[0-9]+\.[0-9]+$/.test(v)) return { label, why: `--version gave status ${r.status} [${v}]` };
    const lab = label === 'PATH' ? `${v.split('.')[0]} PATH` : label;   // the PATH node: labelled by its probed major
    if (!exactTF(v)) {
        return { label: lab, why: `${v} is not an EXACT TF row of repro.txt (C-4: codes only, the live file's rows)` };
    }
    return { label: lab, bin, version: v };
}
const L1_NODES = [
    nodeInfo('v22 dir', nodeAt('v22.23.5')),
    nodeInfo('v24 dir', nodeAt('v24.22.3')),
    nodeInfo('PATH', process.execPath),
];
test('L1 pin (FILLER 203, spawn-free): Maglev v22 off, v24 on, v26 on; a major with no pin (v20, v28, garbage) ' +
    'throws by name', () => {
    assert.deepEqual(['v22.23.5', 'v24.22.3', 'v26.8.2'].map(maglevPin), ['off', 'on', 'on']);
    for (const v of ['v20.19.0', 'v28.0.0', 'x']) {
        const want = `no Maglev on/off pin for major ${v.split('.')[0]} (`;
        assert.throws(() => maglevPin(v), (e) => e instanceof Error && e.message.startsWith(want));
    }
});
for (const n of L1_NODES) {
    test(`L1 live TF A/A (G4 A1) on ${n.label} ${n.version || '-'}: natFn SAME in [turbo]; ` +
        `"    maglev not reached on either side" exactly once iff the spec pins Maglev on for its major ` +
        `(v22 off, v24 on, v26 on), else absent with "tiers turbo" -- kills the not-reached sub-line dropped ` +
        `(v24 / v26) ` +
        `and a default resolution that keeps maglev (v22)`, { skip }, (t) => {
        if (!n.version) { t.skip(n.why); return; }
        const mg = maglevPin(n.version);   // throws by name for a major with no pin (fail closed)
        const seen = maglevDefault(n.bin);   // cross-check only: the binary must agree with the spec pin
        assert.equal(seen, mg, `${n.version}: the --v8-options --maglev default (${seen}) disagrees with the spec pin`);
        const d = mk('l1');
        for (const s of ['a', 'b']) { mkdirSync(join(d, s)); copyFileSync(join(LIVE, 'tf-ctrl.mjs'), join(d, s, 'drv.mjs')); }
        mkdirSync(join(d, 'tmp'));
        const r = run(BASH, [ROOT, '--node', n.bin, '--runs', '3', '--fn', 'natFn', '--v8-flags', '--allow-natives-syntax', 'a/drv.mjs', 'b/drv.mjs'],
            { cwd: d, env: cleanEnv({ PWD: d, TMPDIR: join(d, 'tmp') }) }, `code-size-diff TF A/A (csdq, ${n.version})`);
        const L = r.stdout.split('\n');
        assert.equal(r.status, 0, msg(r));
        assert.deepEqual(L.filter((l) => l.startsWith('VERDICT ')), ['VERDICT SAME'], msg(r));
        assert.deepEqual(L.filter((l) => l.startsWith('  natFn: ')), ['  natFn: SAME -- identical code-size multiset in [turbo]'], msg(r));
        const mode = L.find((l) => l.startsWith('mode ')) || '';
        assert.ok(mode.includes(mg === 'on' ? '  tiers turbo,maglev  ' : '  tiers turbo  '), `${n.version} (--maglev default ${mg}): mode line [${mode}]`);
        const nr = L.filter((l) => l.includes('not reached'));
        assert.deepEqual(nr, mg === 'on' ? ['    maglev not reached on either side'] : [], `${n.version} (--maglev default ${mg})\n${msg(r)}`);
    });
}

// ---- O8: C-34, the out-input-refuse ROW 8 OLD twin on the 21675f0 prototype ----------------------------------------------
function fakeNode(dir) {
    const p = join(dir, 'node');
    writeFileSync(p, ['#!/bin/bash', `D=${JSON.stringify(dir)}`, 'printf "SPAWN\\n" >> "$D/spawn.log"', 'case "$1" in',
        '  --version) echo v26.8.2; exit 0 ;;', `  --v8-options) cat ${JSON.stringify(OPTS_FIX)}; exit 0 ;;`,
        '  -p) case "$2" in *process.platform*) echo "v26.8.2 14.6.202.34-node.28 darwin-arm64" ;; *) echo "v26.8.2 (V8 0)" ;; esac; exit 0 ;;',
        'esac', 'exit 0', ''].join('\n'));
    chmodSync(p, 0o755);
    return p;
}
const DRV = 'function add(a, b) { return a + b; }\nlet s = 0;\nfor (let i = 0; i < 2000; i++) s += add(i, 1);\n';
function row8(root, val, what) {
    const dir = mk('o8');
    const c = { o: join(dir, 'o'), x: join(dir, 'x'), tmp: join(dir, 'tmp') };
    for (const p of [c.o, c.x, c.tmp]) mkdirSync(p);
    const node = fakeNode(dir);
    const v = join(c.o, 'drv.js'); writeFileSync(v, DRV); writeFileSync(join(c.x, 'after.js'), DRV);
    const r = run(BASH, [root, '--node', node, '--out', c.o, '--fn', 'add', v, join(c.x, 'after.js')],
        { cwd: c.o, env: cleanEnv({ PWD: c.o, TMPDIR: c.tmp, OUT_NAMES: val }) }, what, 90000);
    const sp = existsSync(join(dir, 'spawn.log')) ? readFileSync(join(dir, 'spawn.log'), 'utf8').split('\n').filter((l) => l !== '').length : 0;
    return { r, v, spawns: sp };
}
let OLD_ROOT = null;
function oldRoot() {
    if (OLD_ROOT) return OLD_ROOT;
    const p = join(mk('old'), 'code-size-diff.sh');
    if (process.env.CSDQ_OLD) copyFileSync(process.env.CSDQ_OLD, p);
    else writeFileSync(p, protoText(), 'latin1');
    chmodSync(p, 0o755);
    return (OLD_ROOT = p);
}
for (const val of ['*', 'drv.js']) {
    test(`O8 OLD twin (C-34) code-size-diff ${PROTO.pin} (${PROTO.sha8}): env OUT_NAMES=${JSON.stringify(val)}, a DRIVER D/drv.js inside --out D -> the prototype refuses it (rc 2, 0 spawns, the named refusal) while the live root spawns -- ROW 8 is red on the real old code (skips without ${PROTO.pin} history, FAILS under CI=true)`, { skip: skip || histSkip(process.env.CSDQ_OLD ? true : hasProto) }, () => {
        if (!process.env.CSDQ_OLD) histGate(hasProto);
        const live = row8(ROOT, val, `code-size-diff OUT_NAMES ${val} (live)`);
        assert.ok(!/is an input file of this run/.test(live.r.stderr), `live: refused\n${msg(live.r)}`);
        assert.ok(live.spawns >= 1, `live: 0 spawns\n${msg(live.r)}`);
        const old = row8(oldRoot(), val, `code-size-diff OUT_NAMES ${val} (old)`);
        assert.equal(old.r.status, 2, `old: ${msg(old.r)}`);
        assert.equal(old.spawns, 0, `old: the refusal must precede every spawn\n${msg(old.r)}`);
        assert.ok(old.r.stderr.split('\n').includes(`code-size-diff: --out: ${old.v} is an input file of this run (${old.v}): the run would overwrite it`),
            `old: the named refusal is missing\n${msg(old.r)}`);
    });
}

// ---- P1 / M-mawk: reported_summary, the mawk create-before-RHS trap (csd-131a Unit A) ------------------------------------
// Expected values come from the Unit A plan ASSERTIONS 1 and 2 (record set R = TASK 0), not from running the code.
const R_RECS = ['C natFn\tturbo\tturbo\t240\tdrv.js\t3:10\t0', 'C natFn\tignition\tignition\t39\tdrv.js\t3:10\t0',
    'C natFn\tmaglev\tmaglev\t688\tdrv.js\t3:10\t0', 'C natFn\tturbo\tturbo\t256\tdrv.js\t3:10\t1',
    'C natFn\tmaglev\tmaglev\t700\tdrv.js\t3:10\t0', 'C natFn\tturbo\tturbo\t999\tother.js\t3:10\t0',
    'C natFnX\tturbo\tturbo\t111\tdrv.js\t3:10\t0'];
const ROOT_CALLS = ['natFn drv.js', 'natFn drv.js ctx', 'nope drv.js'];   // root: records fn npath [ctx]
const PROTO_CALLS = ['natFn'];                                           // prototype: records fn
const P1_ROOT = ['ignition=39B  maglev=688,700B  turbo=240,256B', 'ignition=39B  maglev=688B,700B  turbo=240B,256B(ctx)', '(none)'];
const P1_PROTO = ['ignition=39B  maglev=688,700B  turbo=240,256,999B'];
const MAWK_NOCTX = 'ignition=,39B  maglev=,688,700B  turbo=,240,256B';   // ASSERTION 2 (CI run 46351241745 form)
const MAWK_CTX = 'ignition=,39B  maglev=,688B,700B  turbo=,240B,256B(ctx)';   // FILLER 247: the ctx (diff-mode) form
const FIXED_STMT = 'if (t in list) list[t] = list[t] "," sz; else list[t] = sz';
const MAWK_STMT = 'list[t] = list[t] "," sz';
const EXTRACT_SH = ['f=$1; shift',
    'n=$(grep -c \'^reported_summary() {\' "$f"); [ "$n" = 1 ] || { echo "BLOCKS=$n"; exit 90; }',
    'sed -n \'/^reported_summary() {/,/^}/p\' "$f" > "$f.blk"; [ "$(tail -n 1 "$f.blk")" = "}" ] || { echo "NOEND"; exit 91; }',
    '. "$f.blk"; R=$(cat "$f.recs")',
    'for c in "$@"; do reported_summary "$R" $c; done', ''].join('\n');
let P1_SPAWNS = 0;
// one bash spawn: cut reported_summary out of `text`, call it with R for each call shape; returns the output lines
function summaryLines(text, calls, what) {
    const d = mk('p1');
    writeFileSync(join(d, 'f.sh'), text, 'latin1');
    writeFileSync(join(d, 'f.sh.recs'), R_RECS.join('\n'), 'latin1');
    P1_SPAWNS++;
    const r = run(BASH, ['-c', EXTRACT_SH, 'x', join(d, 'f.sh'), ...calls], { cwd: d, env: cleanEnv({ PWD: d, TMPDIR: d }) }, what, 60000);
    assert.equal(r.status, 0, `${what}: extraction/call failed\n${msg(r)}`);
    return r.stdout.split('\n').slice(0, -1);
}
// [] = the REPORTED text equals the ASSERTION 1 strings; else the problems
const p1Problems = (got, want, label) => (JSON.stringify(got) === JSON.stringify(want) ? [] : [`${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`]);

test('P1 reported_summary (csd-131a): the root and the prototype print the exact REPORTED lists (no leading comma) -- passes on old AND new under BSD / GNU awk; a regression pin, not the law-6 gate (W1 is the gate; M-mawk is the mawk emulation)', { skip }, () => {
    const root = summaryLines(readFileSync(ROOT, 'latin1'), ROOT_CALLS, 'P1 root reported_summary');
    const proto = summaryLines(readFileSync(join(PKG, 'research', 'code-size-diff', 'code-size-diff.prototype.sh'), 'latin1'), PROTO_CALLS, 'P1 prototype reported_summary');
    assert.deepEqual([...p1Problems(root, P1_ROOT, 'root'), ...p1Problems(proto, P1_PROTO, 'prototype')], []);
});

test('P1 M-mawk twin (csd-131a): the fixed root statement edited to the unguarded `list[t] = list[t] "," sz` ' +
    '(what mawk does with the old line) prints exactly the CI 46351241745 form and (FILLER 247) its ctx form, ' +
    'and the P1 comparison is red on it (one bash spawn for both call shapes)', { skip }, () => {
    const mut = editOnce(readFileSync(ROOT, 'latin1'), FIXED_STMT, MAWK_STMT, 'M-mawk');
    const got = summaryLines(mut, ROOT_CALLS.slice(0, 2), 'M-mawk reported_summary');
    assert.deepEqual(got, [MAWK_NOCTX, MAWK_CTX]);
    assert.equal(p1Problems(got, P1_ROOT.slice(0, 2), 'mutant').length, 1, 'the P1 comparison did not flag the mutant');
});

test('P1 budget (csd-131a A5): P1 + M-mawk used exactly 3 bash spawns', { skip }, (t) => {
    if (P1_SPAWNS === 0) { t.skip('P1 rows not run in this selection'); return; }
    assert.equal(P1_SPAWNS, 3);
});

// ---- W1: the law-6 static scan (csd-131a Unit A) ------------------------------------------------------------------------
// a statement `a[..] op= ... (k in a) ...` or `... length(a)` on one line: mawk creates a[..] before it reads the RHS.
// FILLER 247 (csd-131a Unit A r1 reviewer): any of `(`, whitespace (a tab too) or `)` before `in` (`((i,j)in a)`), and
// one level of `[...]` nested in the left index (`a[b[k]] = (b[k] in a)`).
const W1_RE = new RegExp(String.raw`\b([A-Za-z_]\w*)\[(?:[^\][\n]|\[[^\]\n]*\])*\]\s*[-+*\/%^]?=(?!=)` +
    String.raw`[^;{}\n]*(?:[(\s)]in\s+\1\b|\blength\(\s*\1\s*\))`);
function w1Scan(text) {   // -> the 1-based line numbers with a finding (whole-line # comments dropped)
    const out = [];
    text.split('\n').forEach((l, i) => { if (!/^\s*#/.test(l) && W1_RE.test(l)) out.push(i + 1); });
    return out;
}
function shFiles(rel) {   // *.sh under rel (non-recursive unless deep)
    const abs = join(PKG, rel);
    return readdirSync(abs, { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith('.sh')).map((e) => (rel ? rel + '/' : '') + e.name);
}
function shDeep(rel) {
    const out = [];
    for (const e of readdirSync(join(PKG, rel), { withFileTypes: true })) {
        if (e.isDirectory()) out.push(...shDeep(rel + '/' + e.name));
        else if (e.name.endsWith('.sh')) out.push(rel + '/' + e.name);
    }
    return out;
}
const W1_OLD_PIN = 'f4bb16b';
const W1_OLD_FILES = ['src/code-size-diff.sh', 'code-size-diff.sh', 'research/code-size-diff/code-size-diff.prototype.sh'];
const hasW1Pin = skip ? 'POSIX hosts only'
    : run('git', ['-C', PKG, 'cat-file', '-e', `${W1_OLD_PIN}^{commit}`], {}, 'csdq git cat-file f4bb16b', 30000).status === 0
        ? true : `no git history with ${W1_OLD_PIN}: not checked, never passed`;

function w1Set() {   // the W1 scan set: root, src, lib (non-recursive), research/code-size-diff/** and research/class-window/** (cw-131)
    const root = shFiles(''), src = shFiles('src'), lib = shFiles('lib'), res = shDeep('research/code-size-diff');
    const cw = shDeep('research/class-window');
    return { root, src, lib, res, cw, all: [...root, ...src, ...lib, ...res, ...cw] };
}
function w1Findings(all, target, text) {   // the W1 scan over `all`: `file:line` per finding; `target` reads `text` instead of disk
    const found = [];
    for (const f of all) for (const n of w1Scan(f === target ? text : readFileSync(join(PKG, f), 'latin1'))) found.push(`${f}:${n}`);
    return found;
}
// one class-window file per depth (top, probes/, cases/<case>/): the W1 planted rows plant into each
const W1_CW_DEPTH = ['research/class-window/class-window.prototype.sh', 'research/class-window/probes/run-probes.sh',
    'research/class-window/cases/nonascii/decode.sh'];

test('W1 live (csd-131a law 6; cw-131): 0 findings over every shipped script (root, src, lib), research/code-size-diff/**/*.sh and research/class-window/**/*.sh; the scan set is non-empty (>= 7 root, >= 7 src, lib non-empty, >= 6 class-window, the 3 fixed files + research/code-size-diff/probes/run-probes.sh + the 3 class-window depth files in it; every class-window depth has a planted row)', () => {
    const { root, src, lib, cw, all } = w1Set();
    assert.ok(root.length >= 7, `root *.sh: ${root.length}`);
    assert.ok(src.length >= 7, `src/*.sh: ${src.length}`);
    assert.ok(lib.length >= 1, 'lib/*.sh is empty');
    assert.ok(cw.length >= 6, `research/class-window/**/*.sh: ${cw.length}`);
    assert.deepEqual(new Set(cw.map((f) => f.split('/').length)), new Set(W1_CW_DEPTH.map((f) => f.split('/').length)), 'a class-window depth has no planted row');
    for (const f of [...W1_OLD_FILES, 'research/code-size-diff/probes/run-probes.sh', ...W1_CW_DEPTH]) assert.ok(all.includes(f), `${f} is not in the scan set`);
    assert.deepEqual(w1Findings(all), []);
});

for (const target of W1_CW_DEPTH) {
    test(`W1 planted (cw-131 law 6): \`a[n] = length(a)\` appended in memory to ${target} gives exactly [${target}:<planted line>] over the whole W1 scan set (0 spawns, 0 temp files)`, () => {
        const disk = readFileSync(join(PKG, target), 'latin1');   // the expected line comes from disk, the finding only from the scan set
        const base = disk.endsWith('\n') ? disk : disk + '\n';
        const line = base.split('\n').length;
        const planted = base + 'a[n] = length(a)\n';
        assert.deepEqual(w1Findings(w1Set().all, target, planted), [`${target}:${line}`]);
    });
}

test(`W1 history twin (csd-131a): the ${W1_OLD_PIN} copies of the 3 fixed files give exactly the 3 old sites -- the gate is red on the old code (skips without ${W1_OLD_PIN} history, FAILS under CI=true)`, { skip: skip || histSkip(hasW1Pin) }, () => {
    histGate(hasW1Pin);
    const found = [];
    for (const f of W1_OLD_FILES) {
        const g = run('git', ['-C', PKG, 'show', `${W1_OLD_PIN}:${f}`], { encoding: 'buffer' }, `csdq git show ${W1_OLD_PIN}:${f}`, 60000);
        assert.equal(g.status, 0, `git show ${W1_OLD_PIN}:${f} failed: ${g.stderr}`);
        for (const n of w1Scan(g.stdout.toString('latin1'))) found.push(`${f}:${n}`);
    }
    assert.deepEqual(found, ['src/code-size-diff.sh:368', 'code-size-diff.sh:632', 'research/code-size-diff/code-size-diff.prototype.sh:435']);
});

test('W1 inline twins (csd-131a): each must-fail line is flagged exactly once, each must-pass line is not', () => {
    const bad = ['      list[t] = (t in list) ? (list[t] "," sz) : sz', 'a[k, j] = ((k, j) in a) ? 1 : 0',
        'n[x] += (x in n)', 'a[n] = length(a)',
        'a[k] = (k\tin a)', 'a[i,j]=((i,j)in a)', 'a[b[k]] = (b[k] in a)',    // FILLER 247: tab, `)in`, nested `]`
        'a[k]\t=\t(k\tin\ta)'];   // E2: the csd-131a spelling, a tab in every gap
    const good = ['      ' + FIXED_STMT, '{ seen[$1] = 1 } END { for (k in seen) print k }', 'x = (a[k] == (k in a))',
        '# list[t] = (t in list) ? 1 : 0', 'b[t] = (t in list) ? 1 : 0'];
    for (const l of bad) assert.deepEqual(w1Scan(l), [1], `must-fail not flagged: ${l}`);
    for (const l of good) assert.deepEqual(w1Scan(l), [], `must-pass flagged: ${l}`);
});
