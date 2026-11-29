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
//       `    maglev not reached on either side` sub-line exactly once iff that node's `--v8-options` --maglev default is
//       on (JS oracle, independent of MAGLEV_AWK), absent with the mode line `tiers turbo` when it is off. EXACT nodes only
//       (repro.txt TF same=20 marker=20, C-19); a node off the table or not on disk SKIPS with the reason (C-4 codes-only
//       rows are code-size-diff-live.test.mjs's).
//   O8  C-34 (PLAN A18-3): the out-input-refuse ROW 8 OLD twin -- the 21675f0 prototype reads an inherited OUT_NAMES and
//       refuses a DRIVER D/drv.js inside --out D (rc 2, 0 spawns, the named refusal) where the live root spawns.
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
// JS oracle: the `  --maglev (` stanza's default in this node's --v8-options ('on' / 'off' / null = unreadable)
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
    if (!exactTF(v)) return { label, why: `${v} is not an EXACT TF row of repro.txt (C-4: codes only, the live file's rows)` };
    return { label, bin, version: v };
}
const L1_NODES = [
    nodeInfo('v22 dir', nodeAt('v22.23.5')),
    nodeInfo('v24 dir', nodeAt('v24.22.3')),
    nodeInfo('v26 PATH', process.execPath),
];
for (const n of L1_NODES) {
    test(`L1 live TF A/A (G4 A1) on ${n.label} ${n.version || '-'}: natFn SAME in [turbo]; "    maglev not reached on either side" exactly once iff the node's --maglev default is on, else absent with "tiers turbo" -- kills the not-reached sub-line dropped (v24 / v26) and a default resolution that keeps maglev (v22)`, { skip }, (t) => {
        if (!n.version) { t.skip(n.why); return; }
        const mg = maglevDefault(n.bin);
        assert.ok(mg === 'on' || mg === 'off', `${n.version}: the --maglev default of --v8-options is unreadable`);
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
