// test/env-strip.test.mjs (STAGED, b43 G-ENV-ORACLE G1; spec .handoff/PLAN-b42-genv-oracle.md, rows E1-E7; + row N1, b108: the cap of each tool run)
// The Q-ENV oracle: each of the 5 bash tools (bytecode-budget, deopt-diff, allocation-diff, ic-diff, shape-diff) unsets NODE_OPTIONS,
// NODE_V8_COVERAGE, NODE_COMPILE_CACHE and NODE_REDIRECT_WARNINGS at its top, so NO node spawn sees one.
//   fake node  -> logs `$1` + ` +NAME` per name that is SET, one line per spawn (a leak never aborts the run)
//   real node  -> a logging wrapper that execs the real node; the 4 vars point into a private dir: no coverage entry,
//                 no compile-cache dir, no redirected-warnings file may appear
// Expected values are the spec's (rc / VERDICT / spawn counts bb 6 (5 on the pre-G1 control root) / dd 8 / alloc 8 / ic 9 / sd 8, no ' +NODE_' in any line). The control rows
// (E4 fake, E5 real) run the SAME probes against the roots of the pre-G-ENV commit 0560272 and must show the leak.
// 1.2.0 (PLAN-SD-X2 tasks 3-4, b107): shape-diff (sd) has no 0560272 root, so E4 / E5 / E6 iterate PIN4; its fake-node
// control is E4sd = the prototype eb7c1b65 (Q-B103-SDTWIN (a)), whose --v8-options probe strips only 2 of the 4 names
// (proto:168; proto:768 strips all 4 on --version and every driver run) and which has no Q-ENV unset line: exactly 1 leak line.
// sd spawns 8 = 1 --version + 1 --v8-options + 2 drivers x 3 runs (default --runs 3, shape-diff.sh:1476).
// Every row works in its own mkdtemp dir, removed in finally; E7 checks the dirs are gone. Every spawn is capSync.
// b118 (Q-B117-NL (a)): E5sd asserts the compile-cache dir only when a same-run probe (ccHonored) shows this node creates NODE_COMPILE_CACHE; else the positive check is off and the dir must be absent.
// heap-count-diff minor (G2b): rows E3hcd (live root, real node behind the wrapper, Foo counted once per side, 6 spawns)
// and E5hcd (control: the Q-ENV unset line -> `:`), placed after E5ia; the root has no PROBE_ENV, only the unset line.
// ia-140 G3 B3 (PLAN-G3-rows, the env-strip join G2 left NOT JOINED): import-audit rows E3ia (live root, real node
// behind the wrapper; built on iaLive: a refusal leg expects the exact refusal) and E5ia (control: a 2-edit mutant).
// ir-diff (G2b B5, G2b-D1): rows E3ir (live root, real node behind the wrapper, the committed fold-1 driver twice: 9
// spawns) and E5ir (control: the Q-ENV unset line -> `:`), placed after E5hcd. On a node the tool has no graph banner
// for, E3ir expects the exact exit-2 refusal after 1 spawn, E5ir exit 2 with the 4 names on that spawn.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, chmodSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { capSync } from './spawn-cap.mjs';
import { iaLive } from './ia-live.mjs';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const skip = process.platform === 'win32' ? 'bash scripts: POSIX hosts only' : false;
const BASH = process.env.BASH && process.env.BASH.startsWith('/') ? process.env.BASH : '/bin/bash';
const V8OPT = join(ROOT, 'test', 'fixtures', 'v8flags', 'v8-options.v26.8.2.txt');
const NAMES = ['NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS'];
const PIN = '0560272';   // the last commit before G-ENV; its 4 roots are the must-fail control
const MADE = [];         // every es- dir this file created (E7 checks they are gone)

// ---- the history row spelling of test/spawn-cap.test.mjs (S5 teeth), PIN instead of S5_PIN ----
const S5_ENV = { ...process.env };
for (const k of ['NODE_OPTIONS', 'GIT_EDITOR', 'EDITOR', 'VISUAL']) delete S5_ENV[k];
const hasPin = capSync('git', ['-C', ROOT, 'cat-file', '-e', `${PIN}^{commit}`], { env: S5_ENV }, 30000, 'git cat-file').status === 0
    ? true : `no git history with ${PIN}: not checked, never passed`;
const CI_STRICT = process.env.CI === 'true';
const histSkip = (have) => (have === true || CI_STRICT ? false : have);
const histGate = (have) => { if (have !== true) assert.fail(`${have} (CI=true: a history row fails, never skips)`); };

// ---- tools: root file, sha256/8 of `git show 0560272:<root>` (G0), expected rc / VERDICT word / node spawns ----
const TOOLS = {
    bb: { root: 'bytecode-budget.sh', sha8: 'f48d745e', rc: 0, verdict: 'WITHIN', spawns: 6, spawnsOld: 5 },   // G1: the live root adds the baseline spawn; the 0560272 root never sends it
    dd: { root: 'deopt-diff.sh', sha8: 'f3f2ab7e', rc: 0, verdict: 'SAME', spawns: 8 },
    alloc: { root: 'allocation-diff.sh', sha8: 'd9523fa9', rc: 0, verdict: 'SAME', spawns: 8 },
    ic: { root: 'ic-diff.sh', sha8: 'ea7975cc', rc: 0, verdict: 'SAME', spawns: 9 },
    sd: { root: 'shape-diff.sh', rc: 0, verdict: 'SAME', spawns: 8 },   // no 0560272 root: E4sd runs the prototype instead
};
const PIN4 = ['bb', 'dd', 'alloc', 'ic'];   // the 4 keys with a 0560272 root (E4 / E5 / E6)
// the E5sd mutant (Q-B107-E5SD (a)): 2 exact-once edits of a private copy of the live sd root -- the Q-ENV unset line
// (shape-diff.sh:59) deleted and the per-spawn PROBE_ENV (:931) emptied, so --version and every driver run see all 4 names
const SD_MUT = [
    ['unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS   # Q-ENV', ':   # Q-ENV'],
    ['PROBE_ENV=(env -u NODE_OPTIONS -u NODE_V8_COVERAGE -u NODE_COMPILE_CACHE -u NODE_REDIRECT_WARNINGS)', 'PROBE_ENV=(env)'],
];
// the sd old twin (Q-B103-SDTWIN (a)): `git show 4dc6a53:research/shape-diff/shape-diff.prototype.sh`, sha256/8 eb7c1b65
const PROTO = { pin: '4dc6a53', path: 'research/shape-diff/shape-diff.prototype.sh', sha8: 'eb7c1b65' };
const hasProto = capSync('git', ['-C', ROOT, 'cat-file', '-e', `${PROTO.pin}^{commit}`], { env: S5_ENV }, 30000, 'git cat-file proto').status === 0
    ? true : `no git history with ${PROTO.pin}: not checked, never passed`;

// ---- canned inputs (verbatim from the cited tests / evidence) ----
// bb: repro-head.mjs:8
const MID = '[generated bytecode for function: mid (0x1 <SharedFunctionInfo mid>)]\nBytecode length: 211\n';
// dd: test/deopt-diff-boundary.test.mjs:28 (E9)
const E9 = '[completed compiling 0x060e65bf5b89 <JSFunction add (sfi = 0xf7e008dc999)> (target TURBOFAN_JS) - took 0.009, 0.245, 0.003 ms]';
// alloc: src/allocation-diff.sh self-test LS / win / rep (HEAD:src/allocation-diff.sh :328, :342-343)
const LS = '[30520:0x7966000000]       39 ms: Scavenge 5.0 (6.1) -> 4.3 (6.6) MB, pooled: 0.0 MB, 0.48 / 0.00 ms (average mu = 1.000, current mu = 1.000) allocation failure; ';
const S = '@@LITE-MARK';
const rep = (l, n) => Array.from({ length: n }, () => l).join('\n');
const win = (lines) => `${S} start\n${lines}\n${S} end\n${LS}\n${S} gcn`;   // start, LINES, end, fence, gcn
// ic: test/ic-diff.test.mjs:604-611 (MONO)
const V8V = 'v8-version,14,6,202,34,-node.28,0';
const CC_GET = 'code-creation,JS,10,98536,0x3bcd762b6930,5,get file:///w/drv.js:2:13,0x29a78805a970,~';
const L01 = 'LoadIC,0x3bcd762b6930,98551,3,12,0,1,0x29a78805c239,x,,';
// icsd-names (C3 / C6): with the script-source and code-source-info rows V8 writes after the code-creation row
const MONO = [V8V, CC_GET, 'script-source,101,file:///w/drv.js,x', 'code-source-info,0x3bcd762b6930,101,0,9,C0O0,,', L01, ''].join('\n');
// sd: G-E's canned SAME pair, verbatim: test/fixtures/shape-diff/canned/e2e/mono/map.log:1-7 (the isolate map log) and
// .../e2e/mono/out.txt:1-3 (the trace stdout); target fn mk. The same driver dir on both sides -> SAME (1 site each)
const SD_MAP = ['v8-version,14,6,202,34,-node.28,0', 'v8-platform,macos,macos',
    'code-creation,JS,10,200,0x200000100,64,mk file:///w/mono/driver.mjs:2:1,0x300000001,~',
    'code-creation,JS,13,300,0x200001000,256,mk file:///w/mono/driver.mjs:2:1,0x300000001,*',
    'map-details,305,0x101,type: JS_OBJECT_TYPE\\n - elements kind: HOLEY_ELEMENTS\\n',
    'map-details,306,0x102,type: JS_OBJECT_TYPE\\n - elements kind: HOLEY_ELEMENTS\\n',
    'map,Transition,310,0x101,0x102,0x200001010,2,20,,x', ''].join('\n');
const SD_OUT = ['[generalizing]x:d{Any;const}->d{Any;mutable} (uninitialized field) [~mk+7 at file:///w/mono/driver.mjs:2]',
    '[generalizing]x:d{Any;const}->d{Any;mutable} (field type generalization) [~mk+7 at file:///w/mono/driver.mjs:2]', 'done', ''].join('\n');

// ---- env: the host env minus the 4 names and everything that steers bash / git editors, then the probe values ----
const DROP = [...NAMES, 'NODE', 'NODE_DISABLE_COMPILE_CACHE', 'GIT_EDITOR', 'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL', 'BASH_ENV', 'ENV', 'CDPATH',
    'SHELLOPTS', 'BASHOPTS', 'POSIXLY_CORRECT'];
function cleanEnv() {
    const e = { ...process.env };
    for (const k of DROP) delete e[k];
    for (const k of Object.keys(e)) if (k.startsWith('BASH_FUNC_')) delete e[k];
    e.NODE_V8_COVERAGE = undefined;   // node re-adds a deleted NODE_V8_COVERAGE to the child; an own undefined key is a strip
    return e;
}
function probeEnv(d, nodeOptions) {
    return { ...cleanEnv(), TMPDIR: join(d, 'tmp'), NODE_V8_COVERAGE: join(d, 'cov'), NODE_COMPILE_CACHE: join(d, 'cc'),
        NODE_REDIRECT_WARNINGS: join(d, 'warn.txt'), NODE_OPTIONS: nodeOptions };
}

// ---- the logger: `$1`, then ` +NAME` for each name that is SET (empty counts), appended to <d>/fk/env.log first ----
const LOGGER = (log) => [
    'l="${1:-}"',
    `for v in ${NAMES.join(' ')}; do eval "s=\\\${$v+x}"; if [ -n "$s" ]; then l="$l +$v"; fi; done`,
    `printf '%s\\n' "$l" >>'${log}'`,
];
function fakeNode(d) {
    const log = join(d, 'fk', 'env.log');
    const p = join(d, 'fk', 'node');
    writeFileSync(p, [`#!${BASH}`, ...LOGGER(log),
        'case "${1:-}" in --version) echo v26.8.2; exit 0 ;; esac',
        `case "\${1:-}" in --v8-options) cat '${V8OPT}'; exit 0 ;; esac`,
        // G1: bb's baseline spawn (filter '*'): one name, before the per-tool files; the logger above still sees its env
        'case "$*" in *"--print-bytecode-filter=*"*) printf \'[generated bytecode for function: __base (0x1 <SharedFunctionInfo __base>)]\\nBytecode length: 1\\n\'; exit 0 ;; esac',
        'if [ -f ./mid.txt ]; then cat ./mid.txt; fi',
        'if [ -f ./trace.txt ]; then cat ./trace.txt; fi',
        'pv=""; req=""; lf=""',
        'for a in "$@"; do',
        '  if [ "$pv" = --require ]; then req=$a; fi',
        '  case "$a" in --logfile=*) lf=${a#--logfile=} ;; esac',
        '  pv=$a',
        'done',
        'if [ -n "$lf" ] && [ -f ./ic.log ]; then cp ./ic.log "$(dirname "$lf")/isolate-0x1000-$$-$(basename "$lf")"; fi',
        // the alloc FAKE_NODE count (HEAD:src/allocation-diff.sh :425-428) without its REF cmp: GC lines before gcn -> fd 3
        'if [ -n "$req" ] && [ -e /dev/fd/3 ] && [ -f ./trace.txt ]; then',
        // S1-DELTA: an S1 preload (gcnMatch) is read as `<count> <delta>`, so the fake writes `<count> 0`; the 0560272 control preload gets `<count>`
        '  awk -v f="$(grep -c \'gcnMatch(\' "$req")" \'$0 == "@@LITE-MARK " "gcn" { exit } /\\[[0-9]+:0x/ { c++ } END { if (f + 0 > 0) printf "%d 0\\n", c; else printf "%d\\n", c }\' ./trace.txt >&3',
        'fi 2>/dev/null',
        'exit 0', ''].join('\n'));
    chmodSync(p, 0o755);
    return p;
}
function wrapper(d) {   // test/deopt-diff-live.test.mjs:49: log, then exec the real node
    const log = join(d, 'fk', 'env.log');
    const p = join(d, 'fk', 'wrap');
    writeFileSync(p, ['#!/bin/sh', ...LOGGER(log), `exec '${process.execPath}' "$@"`, ''].join('\n'));
    chmodSync(p, 0o755);
    return p;
}

// ---- drivers ----
function put(dir, files) {
    mkdirSync(dir, { recursive: true });
    for (const [n, t] of Object.entries(files)) writeFileSync(join(dir, n), t);
    return dir;
}
const WARN = "process.emitWarning('env-strip');\n";   // first line of every real driver
// setup(tool, mode, d, node) -> { args, cwd }
function setup(tool, mode, d, node) {
    const cwd = join(d, 'cwd'); mkdirSync(cwd);
    const x = (n) => join(d, 'drv', n);
    if (tool === 'bb') {
        const dir = put(x('b'), mode === 'fake' ? { 'driver.mjs': '', 'mid.txt': MID }
            : { 'driver.mjs': `${WARN}function mid(x) { return (x * 2) | 0; }\nlet a = 0; for (let i = 0; i < 1000; i++) a = (a + mid(i)) | 0;\nif (a === 7) console.log("");\n` });
        return mode === 'fake'
            ? { cwd: dir, args: ['--node', node, '--max', 'mid=211', '--node-version', 'v26.8.2', 'driver.mjs'] }
            : { cwd: dir, args: ['--node', node, '--fn', 'mid', 'driver.mjs'] };
    }
    if (tool === 'dd') {
        if (mode === 'fake') {
            put(x('A'), { 'driver.js': '', 'trace.txt': E9 + '\n' }); put(x('B'), { 'driver.js': '', 'trace.txt': E9 + '\n' });
            return { cwd, args: ['--fn', 'add', '--node', node, x('A/driver.js'), x('B/driver.js')] };
        }
        const mono = readFileSync(join(ROOT, 'test', 'fixtures', 'deopt-diff', 'node-26.8.2', 'mono.mjs'), 'utf8');
        put(x('M'), { 'mono.mjs': WARN + mono });
        return { cwd, args: ['--fn', 'add', '--node', node, '--v8-flags', '--allow-natives-syntax', x('M/mono.mjs'), x('M/mono.mjs')] };
    }
    if (tool === 'alloc') {
        if (mode === 'fake') {
            const t = win(rep(LS, 3)) + '\n';
            put(x('y3'), { 'driver.js': '', 'trace.txt': t }); put(x('y3b'), { 'driver.js': '', 'trace.txt': t });
            return { cwd, args: [`--node=${node}`, '--runs', '3', x('y3/driver.js'), x('y3b/driver.js')] };
        }
        put(x('D'), { 'driver.js': `${WARN}const fs = require('node:fs');\nconst keep = [];\nfs.writeSync(1, '${S} start\\n');\nfor (let i = 0; i < 50000; i++) keep.push({ i });\nfs.writeSync(1, '${S} end\\n');\n` });
        return { cwd, args: [`--node=${node}`, '--runs', '2', x('D/driver.js'), x('D/driver.js')] };
    }
    if (tool === 'sd') {
        if (mode === 'fake') {   // fakeNode cats ./trace.txt and copies ./ic.log to isolate-0x1000-$$-run.log (shape-diff.sh:943 glob)
            put(x('mono'), { 'driver.mjs': '', 'ic.log': SD_MAP, 'trace.txt': SD_OUT });
            return { cwd, args: ['--node', node, '--fn', 'mk', x('mono/driver.mjs'), x('mono/driver.mjs')] };
        }
        put(x('D'), { 'driver.mjs': `${WARN}function f(i) { const o = { x: i | 0 }; o.x = i + 0.5; return o; }\nlet s = 0; for (let i = 0; i < 5000; i++) s += f(i).x;\nif (s === 7) console.log("");\n` });
        return { cwd, args: ['--node', node, '--fn', 'f', x('D/driver.mjs'), x('D/driver.mjs')] };
    }
    if (mode === 'fake') {   // ic
        put(x('mono'), { 'driver.js': '', 'ic.log': MONO });
        return { cwd, args: ['--node', node, '--fn', 'get', x('mono/driver.js'), x('mono/driver.js')] };
    }
    put(x('D'), { 'driver.js': `${WARN}function get(o) { return o.x; }\nconst o = { x: 1 };\nlet s = 0; for (let i = 0; i < 5000; i++) s += get(o);\nif (s === 7) console.log("");\n` });
    return { cwd, args: ['--node', node, '--runs', '2', '--fn', 'get', x('D/driver.js'), x('D/driver.js')] };
}

// the root of a tool: the live root ('new'), `git show 0560272:<root>` ('old', sha8 checked against the G0 constant) or,
// for sd, `git show 4dc6a53:<prototype>` ('proto', sha8 eb7c1b65)
function rootOf(tool, which, d) {
    const T = TOOLS[tool];
    if (which === 'new') return join(ROOT, T.root);
    if (which === 'proto') {
        assert.equal(tool, 'sd', 'only shape-diff has a prototype twin');
        const r = capSync('git', ['-C', ROOT, 'show', `${PROTO.pin}:${PROTO.path}`], { env: S5_ENV, maxBuffer: 1 << 26 }, 60000, 'env-strip git show proto');
        assert.equal(r.status, 0, `git show ${PROTO.pin}:${PROTO.path} failed`);
        assert.equal(createHash('sha256').update(r.stdout).digest('hex').slice(0, 8), PROTO.sha8, 'the prototype does not match its sha8');
        mkdirSync(join(d, 'old'));
        const p = join(d, 'old', 'shape-diff.prototype.sh');
        writeFileSync(p, r.stdout);
        return p;
    }
    if (which === 'mut') {   // E5sd (Q-B107-E5SD (a)): the live sd root with the Q-ENV unset line deleted and PROBE_ENV emptied
        assert.equal(tool, 'sd', 'only shape-diff has the E5sd mutant');
        let s = readFileSync(join(ROOT, T.root), 'utf8');
        for (const [from, to] of SD_MUT) {
            assert.equal(s.split(from).length - 1, 1, `E5sd mutant anchor must match exactly once: ${from.slice(0, 60)}`);
            s = s.split(from).join(to);
        }
        mkdirSync(join(d, 'old'));
        const p = join(d, 'old', 'shape-diff.e5sd.sh');
        writeFileSync(p, s);
        return p;
    }
    assert.ok(T.sha8, `${tool}: no ${PIN} root`);
    const r = capSync('git', ['-C', ROOT, 'show', `${PIN}:${T.root}`], { env: S5_ENV, maxBuffer: 1 << 26 }, 60000, `env-strip git show ${tool}`);
    assert.equal(r.status, 0, `git show ${PIN}:${T.root} failed`);
    assert.equal(createHash('sha256').update(r.stdout).digest('hex').slice(0, 8), T.sha8, `${tool}: the ${PIN} root does not match the G0 sha8`);
    mkdirSync(join(d, 'old'));
    const p = join(d, 'old', T.root);
    writeFileSync(p, r.stdout);
    return p;
}

// the caps of one tool run (ledger law 8: size to the slowest CI leg). ic real took 27-93 s on hosted macOS node 22 / 24 and
// past 120 s twice (run 42458559718), against 2-26 s elsewhere. sd real (E3 sd, E5sd: 8 spawns, 6 of them --log-maps trace
// runs that each write a 12-16 MB map log, which the root NUL-checks (tr | cmp) and parses (MAP_AWK) per run) took
// 15.6 / 14.2 s (ubuntu node 22), 5.8 / 3.8 s (ubuntu node 27a), 71.6 / 83.8 s (macOS node 22) and past 120 s / 120.1 s
// (macOS node 27a; E3 sd killed) in nightly 45633599155 (b107, 853c134); locally 7.4-9.8 s on darwin node 22-27 (b108 N1,
// PRELIMINARY host, single runs, .handoff/evidence/b108/n1/run1-4.log), 1.5x a shape-diff-live row (--runs 3 vs 2), the
// wrapper adding no measurable time (one pair of runs: 7673 ms wrapped vs 7389 ms direct): hosted-macOS slowness, not a
// hang. SD_REAL_CAP = 600 s = about 5x the slowest sd real observation (120.1 s), the IC_REAL_CAP factor (about 5x)
// (hosted macOS spread across legs of one run: 72 s vs > 120 s for sd, 19 s vs 58 s for E3 ic). SD_REAL_FLOOR = 2 x 120 s
// (the slowest observation, 120.1 s, rounded down): the N1 row fails a cap that leaves less than one doubling of headroom. Every other tool row stays
// under 8 s. All-hang bound of the 20 tool runs: 4 x 600 s (E3 ic, E5 ic, E3 sd, E5sd) + 16 x 120 s = 72 min; with the
// non-tool caps (2 git cat-file x 30 s, 14 E1 spawns x 60 s, 13 git show x 60 s = 28 min) 100 min. The ia and heap-count-diff
// rows add 4 x 600 s (E3 / E5 each) and the ir-diff rows 2 x 600 s (E3ir, E5ir), so the all-hang bound of the file is
// about 160 min: over the 7200 s
// per-file limit (package.json --test-timeout=7200000), so a hang there ends red by the file limit; inside the job cap (ci.yml / nightly.yml timeout-minutes: 180 min
// ubuntu, 240 min macOS; Q-S20-CITIME / SPEC A31)
// (Q-B73-CITIME; was 120). SIGKILL because
// SIGTERM cannot bound a hung foreground step: ic-diff traps TERM and bash runs the trap only after that step ends (with the
// pipes spawnSync has closed by then, which is why run 42458559718 read "killed by SIGPIPE"). LEDGER #73.
const TOOL_CAP = 120000;
const IC_REAL_CAP = 600000;
const SD_REAL_CAP = 600000;
const SD_REAL_FLOOR = 240000;   // 2 x 120 s (the slowest sd real CI observation, 120.1 s, rounded down: E5sd, macOS node 27a, run 45633599155); SD_REAL_CAP is about 5x it
// the cap of one tool run (b108 N1): pure, spawns nothing; runTool uses it, the N1 row asserts on it
function capOf(tool, mode) {
    if (mode === 'real' && tool === 'ic') return IC_REAL_CAP;
    if (mode === 'real' && tool === 'sd') return SD_REAL_CAP;
    return TOOL_CAP;
}

// one run of a tool; returns what the rows assert on, removes its dir in finally. mode fake | real, which new | old.
function runTool(tool, mode, which) {
    const T = TOOLS[tool];
    const d = mkdtempSync(join(tmpdir(), 'es-'));
    MADE.push(d);
    try {
        for (const n of ['fk', 'tmp', 'drv']) mkdirSync(join(d, n));
        const root = rootOf(tool, which, d);
        const node = mode === 'fake' ? fakeNode(d) : wrapper(d);
        const { args, cwd } = setup(tool, mode, d, node);
        const r = capSync('bash', [root, ...args], { encoding: 'utf8', cwd, killSignal: 'SIGKILL', env: probeEnv(d, mode === 'fake' ? '--st-probe' : '--trace-warnings') },
            capOf(tool, mode), `env-strip ${tool} ${mode} ${which}`);
        const out = (r.stdout || '') + (r.stderr || '');
        const logf = join(d, 'fk', 'env.log');
        const log = existsSync(logf) ? readFileSync(logf, 'utf8').split('\n').filter(Boolean) : [];
        const tmpLeft = readdirSync(join(d, 'tmp'));
        const v = /^VERDICT (\S+)/m.exec(out);
        // E7 (retention), checked on every one of the 20 tool runs
        assert.deepEqual(tmpLeft, [], `${tool} ${mode} ${which}: TMPDIR holds entries after the run`);
        return {
            T, status: r.status, out, verdict: v ? v[1] : '', log,
            covN: existsSync(join(d, 'cov')) ? readdirSync(join(d, 'cov')).length : -1,
            ccMade: existsSync(join(d, 'cc')),
            warn: existsSync(join(d, 'warn.txt')) ? readFileSync(join(d, 'warn.txt'), 'utf8') : null,
        };
    } finally { rmSync(d, { recursive: true, force: true }); }
}
const tail = (r) => `\n--- log:\n${r.log.join('\n')}\n--- out tail:\n${r.out.split('\n').slice(-12).join('\n')}`;
const leaks = (r) => r.log.filter((l) => l.includes(' +NODE_'));
function fakeShape(r, tool, spawns = TOOLS[tool].spawns) {   // the E2 / E4 shared part: rc / VERDICT / line count
    const T = TOOLS[tool];
    assert.equal(r.status, T.rc, `${tool} rc${tail(r)}`);
    assert.equal(r.verdict, T.verdict, `${tool} VERDICT${tail(r)}`);
    assert.equal(r.log.length, spawns, `${tool} node spawns${tail(r)}`);
}

// ---- N1: the cap each tool run gets (b108; spawns nothing) ----
test('N1 cap: sd real runs (E3 sd, E5sd) get SD_REAL_CAP >= SD_REAL_FLOOR; ic real keeps IC_REAL_CAP; every fake run and the other real runs keep TOOL_CAP', () => {
    assert.ok(capOf('sd', 'real') >= SD_REAL_FLOOR, `N1 cap: sd real gets ${capOf('sd', 'real')} ms, want >= SD_REAL_FLOOR ${SD_REAL_FLOOR} ms (2 x the slowest CI sd real run)`);
    assert.equal(capOf('sd', 'real'), SD_REAL_CAP, 'N1 cap: sd real gets SD_REAL_CAP');
    assert.equal(capOf('ic', 'real'), IC_REAL_CAP, 'N1 cap: ic real gets IC_REAL_CAP');
    for (const tool of Object.keys(TOOLS)) {
        assert.equal(capOf(tool, 'fake'), TOOL_CAP, `N1 cap: ${tool} fake gets TOOL_CAP`);
        if (tool !== 'ic' && tool !== 'sd') assert.equal(capOf(tool, 'real'), TOOL_CAP, `N1 cap: ${tool} real gets TOOL_CAP`);
    }
    // the cap runTool hands capSync is capOf's: a call site that names a cap constant bypasses the checks above
    const rt = runTool.toString();
    assert.equal(rt.split('capOf(tool, mode)').length - 1, 1, 'N1 cap: runTool passes capOf(tool, mode) to its capSync');
    assert.ok(!/\b(?:TOOL_CAP|IC_REAL_CAP|SD_REAL_CAP)\b/.test(rt), 'N1 cap: runTool names no cap constant (capOf is its one cap door)');
});

// ---- E1: logger teeth ----
test('E1 logger teeth: the fake and the wrapper log exactly the names that are set (empty counts)', { skip }, () => {
    const d = mkdtempSync(join(tmpdir(), 'es-'));
    MADE.push(d);
    try {
        mkdirSync(join(d, 'fk')); mkdirSync(join(d, 'cwd'));
        const FK = fakeNode(d);
        const WR = wrapper(d);
        const logf = join(d, 'fk', 'env.log');
        const val = (n) => (n === 'NODE_OPTIONS' ? '--no-warnings' : n === 'NODE_REDIRECT_WARNINGS' ? join(d, 'w.txt') : join(d, n.toLowerCase()));
        const one = (bin, set) => {   // -> { line, out }
            writeFileSync(logf, '');
            const env = cleanEnv();
            for (const [k, v] of Object.entries(set)) env[k] = v;
            const r = capSync(bin, ['--version'], { encoding: 'utf8', cwd: join(d, 'cwd'), env }, 60000, 'env-strip E1');
            assert.equal(r.status, 0);
            const lines = readFileSync(logf, 'utf8').split('\n').filter(Boolean);
            assert.equal(lines.length, 1, 'one spawn, one line');
            return { line: lines[0], out: r.stdout.trim() };
        };
        for (const [label, bin] of [['fake', FK], ['wrapper', WR]]) {
            const want = bin === FK ? 'v26.8.2' : process.version;
            const all = Object.fromEntries(NAMES.map((n) => [n, val(n)]));
            let r = one(bin, all);
            assert.equal(r.line, '--version +NODE_OPTIONS +NODE_V8_COVERAGE +NODE_COMPILE_CACHE +NODE_REDIRECT_WARNINGS', `${label}: all 4 set`);
            assert.equal(r.out, want, `${label}: stdout`);
            for (const n of NAMES) {
                r = one(bin, { [n]: val(n) });
                assert.equal(r.line, `--version +${n}`, `${label}: ${n} alone`);
            }
            r = one(bin, { NODE_OPTIONS: '' });
            assert.equal(r.line, '--version +NODE_OPTIONS', `${label}: NODE_OPTIONS empty still counts`);
            r = one(bin, {});
            assert.equal(r.line, '--version', `${label}: none set`);
            assert.equal(r.out, want, `${label}: stdout, none set`);
        }
        // control (teeth): a logger that logs nothing must fail the E2 count
        for (const k of Object.keys(TOOLS)) assert.throws(() => fakeShape({ status: TOOLS[k].rc, verdict: TOOLS[k].verdict, log: [], out: '' }, k), /node spawns/, `${k}: a logger that logs nothing must fail the E2 count`);
    } finally { rmSync(d, { recursive: true, force: true }); }
});

// ---- E2: fake node, the live roots ----
for (const tool of Object.keys(TOOLS)) {
    test(`E2 ${tool} fake node (live root): rc / VERDICT / spawn count, 0 spawn lines hold a NODE_* name`, { skip }, () => {
        const r = runTool(tool, 'fake', 'new');
        fakeShape(r, tool);
        assert.deepEqual(leaks(r), [], `${tool}: a node spawn saw one of the 4 names${tail(r)}`);
    });
}

// ---- E3: real node behind the wrapper, the live roots ----
function checkE3(tool, r) {   // E3's checks (E5sd asserts they throw on its mutant)
    assert.equal(typeof r.status, 'number', `${tool}: the run ended by a signal or never ran${tail(r)}`);
    const runs = r.log.filter((l) => { const a = l.split(' ')[0]; return a !== '--version' && a !== '--v8-options'; });
    assert.ok(runs.length >= 1, `${tool}: no spawn past --version / --v8-options (the probe never ran)${tail(r)}`);
    assert.deepEqual(leaks(r), [], `${tool}: a node spawn saw one of the 4 names${tail(r)}`);
    assert.equal(r.covN, -1, `${tool}: NODE_V8_COVERAGE dir was created (${r.covN} entries)`);
    assert.equal(r.ccMade, false, `${tool}: NODE_COMPILE_CACHE dir was created`);
    assert.equal(r.warn, null, `${tool}: NODE_REDIRECT_WARNINGS file was written`);
}
for (const tool of Object.keys(TOOLS)) {
    test(`E3 ${tool} real node (live root): the 4 names reach no spawn; no coverage entry, no compile cache, no warn file`, { skip }, () => {
        checkE3(tool, runTool(tool, 'real', 'new'));
    });
}

// ---- E4: control, fake node, the roots of 0560272: the same probes MUST show the leak ----
for (const tool of PIN4) {
    test(`E4 ${tool} fake node (control, ${PIN} root): same shape as E2, every spawn line holds the coverage and warnings names`, { skip: skip || histSkip(hasPin) }, () => {
        histGate(hasPin);
        const r = runTool(tool, 'fake', 'old');
        fakeShape(r, tool, TOOLS[tool].spawnsOld ?? TOOLS[tool].spawns);
        for (const l of r.log) {
            assert.ok(l.includes(' +NODE_V8_COVERAGE') && l.includes(' +NODE_REDIRECT_WARNINGS'), `${tool}: control line lacks a leak: ${l}${tail(r)}`);
        }
        if (tool === 'bb') {   // .handoff/evidence/b42-bb-triage/repro-head-v2.log:30 (NODE_OPTIONS only on the 3rd line)
            assert.deepEqual(r.log, [
                '--version +NODE_V8_COVERAGE +NODE_COMPILE_CACHE +NODE_REDIRECT_WARNINGS',
                '--v8-options +NODE_V8_COVERAGE +NODE_REDIRECT_WARNINGS',
                '--v8-options +NODE_OPTIONS +NODE_V8_COVERAGE +NODE_COMPILE_CACHE +NODE_REDIRECT_WARNINGS',
                '--print-bytecode +NODE_V8_COVERAGE +NODE_COMPILE_CACHE +NODE_REDIRECT_WARNINGS',
                '--print-bytecode +NODE_V8_COVERAGE +NODE_COMPILE_CACHE +NODE_REDIRECT_WARNINGS',
            ]);
        }
    });
}

// ---- E4sd: control, fake node, the shape-diff prototype: E2's shape, exactly the 1 leak line, E2's leak check red ----
test(`E4sd fake node (control, prototype ${PROTO.sha8}): rc 0 / SAME / 8 spawns, leaks = exactly the --v8-options line, and E2's leak check is red (skips without ${PROTO.pin} history, FAILS under CI=true)`, { skip: skip || histSkip(hasProto) }, () => {
    histGate(hasProto);
    const r = runTool('sd', 'fake', 'proto');
    fakeShape(r, 'sd');
    assert.deepEqual(leaks(r), ['--v8-options +NODE_V8_COVERAGE +NODE_REDIRECT_WARNINGS'], `sd prototype: the leak set${tail(r)}`);
    assert.throws(() => assert.deepEqual(leaks(r), [], 'E2 leak check'), (e) => e instanceof assert.AssertionError && /E2 leak check/.test(e.message));
});

// ---- E5: control, real node, the roots of 0560272 ----
for (const tool of PIN4) {
    test(`E5 ${tool} real node (control, ${PIN} root): coverage dir has an entry and the warn file holds the warning`, { skip: skip || histSkip(hasPin) }, (t) => {
        histGate(hasPin);
        const r = runTool(tool, 'real', 'old');
        assert.ok(r.covN >= 1, `${tool}: control saw no coverage entry (${r.covN})${tail(r)}`);
        assert.ok(r.warn !== null && r.warn.includes('env-strip'), `${tool}: control warn file lacks the warning (${JSON.stringify(r.warn)})${tail(r)}`);
        // expected on HEAD: cc created by bb / dd / alloc, absent for ic (its PROBE_ENV strips it); diagnostic only
        t.diagnostic(`E5 ${tool}: compile cache ${r.ccMade ? 'CREATED' : 'absent'}`);
    });
}

// ---- the compile-cache probe (Q-B117-NL (a), b118): does THIS node create NODE_COMPILE_CACHE at all? (node v27.0.0-alpha.0.2.0 does not) ----
let CC_HONORED;
function ccHonored() {
    if (CC_HONORED !== undefined) return CC_HONORED;
    const d = mkdtempSync(join(tmpdir(), 'es-'));
    MADE.push(d);
    try {
        mkdirSync(join(d, 'tmp'));
        writeFileSync(join(d, 'p.mjs'), 'export default 1;\n');
        // probe control: the same run with NODE_COMPILE_CACHE an own undefined key (a strip) must create no cc dir
        const ctl = { ...probeEnv(d, '--trace-warnings'), NODE_COMPILE_CACHE: undefined };
        const rc = capSync(process.execPath, [join(d, 'p.mjs')], { encoding: 'utf8', cwd: d, killSignal: 'SIGKILL', env: ctl }, 60000, 'env-strip cc probe control');
        assert.equal(rc.status, 0, `ccHonored: the probe control run exited ${rc.status} (${rc.signal}): ${rc.stderr}`);
        if (existsSync(join(d, 'cc'))) throw new Error('ccHonored: the stripped control run created the cache dir; the probe cannot tell the two apart');
        const rp = capSync(process.execPath, [join(d, 'p.mjs')], { encoding: 'utf8', cwd: d, killSignal: 'SIGKILL', env: probeEnv(d, '--trace-warnings') }, 60000, 'env-strip cc probe');
        assert.equal(rp.status, 0, `ccHonored: the probe run exited ${rp.status} (${rp.signal}): ${rp.stderr}`);
        CC_HONORED = existsSync(join(d, 'cc'));
    }
    finally { rmSync(d, { recursive: true, force: true }); }
    return CC_HONORED;
}
// honored -> the tool run must have made the dir; not honored -> it must NOT have (else the probe is broken)
function ccCheck(honored, ccMade, sfx = '') {
    if (honored) assert.equal(ccMade, true, `sd mutant: no compile cache dir${sfx}`);
    else assert.equal(ccMade, false, `sd mutant: the run made the compile cache while the probe said this node does not honor NODE_COMPILE_CACHE (probe broken)${sfx}`);
}

test('E5cc canned (no spawn): ccCheck over the 4 cells; the old unconditional rule fails the (not honored, absent) nightly cell', () => {
    ccCheck(true, true);
    ccCheck(false, false);
    assert.throws(() => ccCheck(true, false), assert.AssertionError);
    assert.throws(() => ccCheck(false, true), (e) => e instanceof assert.AssertionError && /probe broken/.test(e.message));
    const oldRule = (h, m) => assert.equal(m, true);   // the pre-b118 rule: ignores the probe
    oldRule(true, true);
    assert.throws(() => oldRule(false, false), assert.AssertionError);   // nightly 45833685584 cell
});

// ---- E5sd: control, real node, the E5sd mutant of the live sd root (no history needed) ----
test('E5sd real node (control, mutant: Q-ENV unset line deleted + PROBE_ENV emptied): coverage entry, compile cache (when this node honors it; else the dir must be absent), the warn file holds the warning, and E3\'s checks throw', { skip }, (t) => {
    const honored = ccHonored();
    const r = runTool('sd', 'real', 'mut');
    assert.ok(r.covN >= 1, `sd mutant: no coverage entry (${r.covN})${tail(r)}`);
    t.diagnostic(`E5sd: compile-cache probe honored=${honored} on ${process.version}`);
    ccCheck(honored, r.ccMade, tail(r));
    if (!honored) t.diagnostic('E5sd: this node does not create NODE_COMPILE_CACHE (probe); positive check off; the dir must be absent');
    assert.ok(r.warn !== null && r.warn.includes('env-strip'), `sd mutant: warn file lacks the warning (${JSON.stringify(r.warn)})${tail(r)}`);
    assert.throws(() => checkE3('sd', r), (e) => e instanceof assert.AssertionError && /sd: a node spawn saw one of the 4 names/.test(e.message));
});

// ---- E3ia / E5ia (ia-140 G3 B3): import-audit, built on iaLive ----
// The root on THIS node through the logging wrapper, the 4 names set (probeEnv), MODULE `export {};`, `--v8-flags
// --allow-natives-syntax` so the root's own --v8-options read (import-audit.sh v8fl_read, which strips only 2 of the 4
// names itself) runs too. A measured major (24 / 26 / 27): rc 0, VERDICT CLEAN, spawn 1 is a bare --version, one
// --v8-options spawn, >= 1 audit spawn, no spawn line holds a name, no coverage entry, no compile cache, no warn file.
// A refusal leg (any other major): iaLive's exact refusal, the one --version read logged with no name (shim = the
// wrapper log). E5ia (control): the live root with the Q-ENV unset line deleted and PROBE_ENV emptied (2 exact-once
// edits of a private copy): spawn lines carry the names and checkIa throws, on either leg.
const IA_MUT = [
    ['\nunset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS\n', '\n:\n'],
    ['PROBE_ENV=(env -u NODE_OPTIONS -u NODE_V8_COVERAGE -u NODE_COMPILE_CACHE -u NODE_REDIRECT_WARNINGS -u NODE)',
        'PROBE_ENV=(env)'],
];
// one import-audit run: 1 --version + 1 --v8-options + 2 audit runs (default --runs 2); the cap is IC_REAL_CAP's (about
// 5x a slow hosted-macOS real run), no import-audit CI observation exists yet
const IA_REAL_CAP = 600000;
function runIa(which) {
    const d = mkdtempSync(join(tmpdir(), 'es-'));
    MADE.push(d);
    try {
        for (const n of ['fk', 'tmp', 'drv', 'cwd']) mkdirSync(join(d, n));
        let root = join(ROOT, 'import-audit.sh');
        if (which === 'mut') {
            let s = readFileSync(root, 'utf8');
            for (const [from, to] of IA_MUT) {
                assert.equal(s.split(from).length - 1, 1,
                    `E5ia mutant anchor must match exactly once: ${from.slice(0, 60)}`);
                s = s.split(from).join(to);
            }
            root = join(d, 'drv', 'import-audit.e5ia.sh');
            writeFileSync(root, s);
        }
        const mod = join(d, 'drv', 'm.mjs');
        writeFileSync(mod, 'export {};\n');
        const r = capSync('bash', [root, '--node', wrapper(d), '--v8-flags', '--allow-natives-syntax', mod],
            { encoding: 'utf8', cwd: join(d, 'cwd'), killSignal: 'SIGKILL', env: probeEnv(d, '--trace-warnings') },
            IA_REAL_CAP,
            `env-strip import-audit real ${which}`);
        const out = (r.stdout || '') + (r.stderr || '');
        const logf = join(d, 'fk', 'env.log');
        const log = existsSync(logf) ? readFileSync(logf, 'utf8').split('\n').filter(Boolean) : [];
        if (which === 'new') {
            assert.deepEqual(readdirSync(join(d, 'tmp')), [], 'import-audit: TMPDIR holds entries after the run');
        }
        const v = /^VERDICT (\S+)/m.exec(out);
        return {
            r, out, log, verdict: v ? v[1] : '',
            covN: existsSync(join(d, 'cov')) ? readdirSync(join(d, 'cov')).length : -1,
            ccMade: existsSync(join(d, 'cc')),
            warn: existsSync(join(d, 'warn.txt')) ? readFileSync(join(d, 'warn.txt'), 'utf8') : null,
        };
    } finally { rmSync(d, { recursive: true, force: true }); }
}
function checkIa(x) {   // E3ia's checks (E5ia asserts they throw on its mutant)
    return iaLive(x.r, { spawns: () => x.log }, (r) => {
        assert.equal(r.status, 0, `ia rc${tail(x)}`);
        assert.equal(x.verdict, 'CLEAN', `ia VERDICT${tail(x)}`);
        assert.deepEqual(leaks(x), [], `ia: a node spawn saw one of the 4 names${tail(x)}`);
        assert.equal(x.log[0], '--version', `ia: spawn 1 is not the --version read${tail(x)}`);
        assert.equal(x.log.filter((l) => l === '--v8-options').length, 1,
            `ia: not exactly one --v8-options read${tail(x)}`);
        assert.ok(x.log.length >= 3, `ia: no audit spawn past --version / --v8-options${tail(x)}`);
        assert.equal(x.covN, -1, `ia: NODE_V8_COVERAGE dir was created (${x.covN} entries)`);
        assert.equal(x.ccMade, false, 'ia: NODE_COMPILE_CACHE dir was created');
        assert.equal(x.warn, null, 'ia: NODE_REDIRECT_WARNINGS file was written');
    });
}
test('E3ia import-audit real node (live root, iaLive): measured major CLEAN, the 4 names in no spawn, no cov / cc / '
    + 'warn file; a refusal leg is the exact refusal after one clean --version', { skip }, () => {
    checkIa(runIa('new'));
});
test('E5ia import-audit real node (control, mutant: Q-ENV unset line deleted + PROBE_ENV emptied): spawn lines '
    + 'carry the names and E3ia\'s checks throw', { skip }, () => {
    const x = runIa('mut');
    assert.ok(leaks(x).length >= 1, `ia mutant: no spawn line holds a name${tail(x)}`);
    assert.throws(() => checkIa(x), assert.AssertionError);
});

// ---- E3hcd / E5hcd (the heap-count-diff minor): the live root on THIS node through the logging wrapper ----
// Two identical driver files in two dirs, each ending with one live `class Foo {}` instance (a constructor with no
// object on either side is NO-VERDICT, not SAME). Driver line 1 is WARN, so a leaked NODE_REDIRECT_WARNINGS really
// writes the warn file. The logger writes `$1` + the set names: a driver run logs as `--no-concurrent-recompilation`
// (the first arg of the root's driver command; --require comes later and is not logged). At the default --runs 2 the
// root spawns 6 nodes in this order: --version, --v8-options (its v8fl_read strips NODE_OPTIONS and NODE_COMPILE_CACHE
// itself), 4 driver runs.
// E3hcd: rc 0, VERDICT SAME, Foo counted once on each side, exactly those 6 spawns, the 4 names in none, no cov / cc /
// warn file. E5hcd (control): a private copy of the live root with the Q-ENV unset line replaced by `:` (exact-once):
// the names reach --version and every driver run, --v8-options keeps the two names v8fl_read leaves, a coverage entry
// and the warn file appear, the compile cache appears when this node creates one (ccHonored / ccCheck, as E5sd), and
// E3hcd's checks throw on the leak message first.
const HCD_MUT = [['\nunset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS   # Q-ENV: no node spawn sees one\n', '\n:\n']];
const HCD_DRV = '--no-concurrent-recompilation';   // $1 of every driver run (the root's v8 flags are empty here)
const HCD_ALL = NAMES.map((n) => ' +' + n).join('');
// one run is 6 real node starts (a heap snapshot per driver run); the cap is IA_REAL_CAP's (about 5x a slow
// hosted-macOS real run): no heap-count-diff CI observation exists yet
const HCD_REAL_CAP = 600000;
function runHcd(which) {
    const d = mkdtempSync(join(tmpdir(), 'es-'));
    MADE.push(d);
    try {
        for (const n of ['fk', 'tmp', 'drv', 'cwd']) mkdirSync(join(d, n));
        let root = join(ROOT, 'heap-count-diff.sh');
        if (which === 'mut') {
            let s = readFileSync(root, 'utf8');
            for (const [from, to] of HCD_MUT) {
                assert.equal(s.split(from).length - 1, 1, `E5hcd mutant anchor must match exactly once: ${from.slice(0, 60)}`);
                s = s.split(from).join(to);
            }
            root = join(d, 'drv', 'heap-count-diff.e5hcd.sh');
            writeFileSync(root, s);
        }
        const drv = (n) => put(join(d, 'drv', n), { 'driver.mjs': `${WARN}globalThis.keep = new (class Foo {})();\n` });
        const a = join(drv('a'), 'driver.mjs');
        const b = join(drv('b'), 'driver.mjs');
        const r = capSync('bash', [root, '--node', wrapper(d), '--ctor', 'Foo', a, b],
            { encoding: 'utf8', cwd: join(d, 'cwd'), killSignal: 'SIGKILL', env: probeEnv(d, '--trace-warnings') },
            HCD_REAL_CAP, `env-strip heap-count-diff real ${which}`);
        const out = (r.stdout || '') + (r.stderr || '');
        const logf = join(d, 'fk', 'env.log');
        const log = existsSync(logf) ? readFileSync(logf, 'utf8').split('\n').filter(Boolean) : [];
        if (which === 'new') assert.deepEqual(readdirSync(join(d, 'tmp')), [], 'heap-count-diff: TMPDIR holds entries after the run');
        const v = /^VERDICT (\S+)/m.exec(out);
        return {
            status: r.status, out, log, verdict: v ? v[1] : '',
            covN: existsSync(join(d, 'cov')) ? readdirSync(join(d, 'cov')).length : -1,
            ccMade: existsSync(join(d, 'cc')),
            warn: existsSync(join(d, 'warn.txt')) ? readFileSync(join(d, 'warn.txt'), 'utf8') : null,
        };
    } finally { rmSync(d, { recursive: true, force: true }); }
}
function checkHcd(x) {   // E3hcd's checks (E5hcd asserts they throw on its mutant); the leak first: nothing else may mask it
    assert.deepEqual(leaks(x), [], `hcd: a node spawn saw one of the 4 names${tail(x)}`);
    assert.equal(x.status, 0, `hcd rc${tail(x)}`);
    assert.equal(x.verdict, 'SAME', `hcd VERDICT${tail(x)}`);
    assert.match(x.out, /^ {2}Foo: before 1 \| after 1 live object\(s\) at exit/m, `hcd: Foo is not counted once on each side${tail(x)}`);
    assert.equal(x.log.length, 6, `hcd: node spawns${tail(x)}`);
    assert.equal(x.log[0], '--version', `hcd: spawn 1 is not the --version read${tail(x)}`);
    assert.equal(x.log[1], '--v8-options', `hcd: spawn 2 is not the --v8-options read${tail(x)}`);
    for (const l of x.log.slice(2)) assert.equal(l, HCD_DRV, `hcd: spawns 3-6 are not driver runs${tail(x)}`);
    assert.equal(x.covN, -1, `hcd: NODE_V8_COVERAGE dir was created (${x.covN} entries)`);
    assert.equal(x.ccMade, false, 'hcd: NODE_COMPILE_CACHE dir was created');
    assert.equal(x.warn, null, 'hcd: NODE_REDIRECT_WARNINGS file was written');
}
test('E3hcd heap-count-diff real node (live root): rc 0 / SAME / Foo 1 vs 1 / exactly 6 spawns, the 4 names in none, no cov / cc / '
    + 'warn file', { skip }, () => {
    checkHcd(runHcd('new'));
});
test('E5hcd heap-count-diff real node (control, mutant: Q-ENV unset line -> `:`): the names reach --version and every driver run, '
    + '--v8-options keeps 2, coverage entry, warn file, and E3hcd\'s checks throw', { skip }, (t) => {
    const honored = ccHonored();
    const x = runHcd('mut');
    // the mutant root itself must run clean: a shell error on its replaced line (a plant) is not a control
    assert.ok(!/command not found|syntax error/.test(x.out), `hcd mutant: the mutant root printed a shell error${tail(x)}`);
    assert.equal(x.log.length, 6, `hcd mutant: node spawns${tail(x)}`);
    assert.equal(x.log[0], '--version' + HCD_ALL, `hcd mutant: --version line${tail(x)}`);
    assert.equal(x.log[1], '--v8-options +NODE_V8_COVERAGE +NODE_REDIRECT_WARNINGS', `hcd mutant: --v8-options line${tail(x)}`);
    for (const l of x.log.slice(2)) assert.equal(l, HCD_DRV + HCD_ALL, `hcd mutant: a driver run line${tail(x)}`);
    assert.ok(x.covN >= 1, `hcd mutant: no coverage entry (${x.covN})${tail(x)}`);
    t.diagnostic(`E5hcd: compile-cache probe honored=${honored} on ${process.version}`);
    ccCheck(honored, x.ccMade, ' (heap-count-diff mutant)' + tail(x));
    assert.ok(x.warn !== null && x.warn.includes('env-strip'), `hcd mutant: warn file lacks the warning (${JSON.stringify(x.warn)})${tail(x)}`);
    assert.throws(() => checkHcd(x), (e) => e instanceof assert.AssertionError && /hcd: a node spawn saw one of the 4 names/.test(e.message));
});

// ---- E3ir / E5ir (ir-diff G2b B5): the live root on THIS node through the logging wrapper ----
// DRIVERS (G2b-D1): the committed fold-1 driver, read and sha256-checked against its MANIFEST row, written into two dirs.
// Default --runs 3: 9 spawns = 3 probes (-p, --v8-options of v8fl_read, --v8-options of the Turbolev check) + 2 x 3
// driver runs, whose $1 is the first trace flag (no --v8-flags). ALLOW is typed here as in ir-diff-live.test.mjs; on any
// other node the run is the exit-2 refusal after the one -p spawn.
// E5ir (control): a private copy of the live root with the Q-ENV unset line -> `:`, the anchor exactly once in the tool
// part (self_test() left out). The -p, Turbolev and driver spawns still strip all 4 by PROBE_ENV; v8fl_read strips only
// NODE_OPTIONS and NODE_COMPILE_CACHE, so exactly its line leaks the other two. A refusal leg never gets to v8fl_read,
// so there the control also empties PROBE_ENV (as E5ia) and the -p line carries the names.
const IR_UNSET = ['\nunset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS\n', '\n:\n'];
const IR_PROBE_ENV = ['PROBE_ENV=(env -u NODE_OPTIONS -u NODE_V8_COVERAGE -u NODE_COMPILE_CACHE -u NODE_REDIRECT_WARNINGS)',
    'PROBE_ENV=(env)'];
const IR_DRIVER = 'drivers/fold-1.T.p0.mjs';
const IR_RUN = '--trace-turbo-graph';   // $1 of every driver run
const IR_MAJOR = Number(process.versions.node.split('.')[0]);
const IR_ALLOWED = [24, 26, 27].includes(IR_MAJOR) || (IR_MAJOR === 22 && ['arm64', 'x64'].includes(process.arch));
// one tool call is about 2 s on an M4 Pro; GitHub macOS runs such rows 12 to 13 times slower
// (CI run 51629599988; the other live files' 600 s)
const IR_REAL_CAP = 600000;
function irDriver() {
    const dir = join(ROOT, 'test', 'fixtures', 'ir-diff');
    const rows = readFileSync(join(dir, 'MANIFEST.sha256'), 'utf8').split('\n').filter((l) => l.endsWith('  ' + IR_DRIVER));
    assert.equal(rows.length, 1, `ir: MANIFEST.sha256 rows for ${IR_DRIVER}`);
    const text = readFileSync(join(dir, IR_DRIVER), 'utf8');
    assert.equal(createHash('sha256').update(text).digest('hex'), rows[0].slice(0, 64), `ir: ${IR_DRIVER} does not match its MANIFEST sha256`);
    return text;
}
// apply the edits to the tool part only: self_test() quotes tool text and is neither searched nor edited
function irMutant(src, edits) {
    const lines = src.split('\n');
    const start = lines.indexOf('self_test() {');
    const cli = lines.findIndex((l) => l.startsWith('# CLI PARSING & VALIDATION'));
    const end = lines.lastIndexOf('}', cli);
    assert.ok(start > 0 && end > start && cli > end, 'E5ir: self_test() cut points');
    let head = `${lines.slice(0, start).join('\n')}\n`;
    const self = `${lines.slice(start, end + 1).join('\n')}\n`;
    let rest = lines.slice(end + 1).join('\n');
    for (const [from, to] of edits) {
        const n = head.split(from).length - 1 + (rest.split(from).length - 1);
        assert.equal(n, 1, `E5ir mutant anchor must match exactly once in the tool part: ${from.slice(0, 60)}`);
        head = head.replace(from, () => to);
        rest = rest.replace(from, () => to);
    }
    return head + self + rest;
}
function runIr(which) {
    const d = mkdtempSync(join(tmpdir(), 'es-'));
    MADE.push(d);
    try {
        for (const n of ['fk', 'tmp', 'drv', 'cwd']) mkdirSync(join(d, n));
        let root = join(ROOT, 'ir-diff.sh');
        if (which === 'mut') {
            const s = irMutant(readFileSync(root, 'utf8'), IR_ALLOWED ? [IR_UNSET] : [IR_UNSET, IR_PROBE_ENV]);
            root = join(d, 'drv', 'ir-diff.e5ir.sh');
            writeFileSync(root, s);
        }
        const text = irDriver();
        const drv = (n) => join(put(join(d, 'drv', n), { 'fold-1.T.p0.mjs': text }), 'fold-1.T.p0.mjs');
        const node = wrapper(d);
        const r = capSync('bash', [root, '--node', node, '--fn', 'target', drv('a'), drv('b')],
            { encoding: 'utf8', cwd: join(d, 'cwd'), killSignal: 'SIGKILL', env: probeEnv(d, '--trace-warnings') },
            IR_REAL_CAP, `env-strip ir-diff real ${which}`);
        const logf = join(d, 'fk', 'env.log');
        const log = existsSync(logf) ? readFileSync(logf, 'utf8').split('\n').filter(Boolean) : [];
        if (which === 'new') assert.deepEqual(readdirSync(join(d, 'tmp')), [], 'ir-diff: TMPDIR holds entries after the run');
        return {
            status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', out: (r.stdout || '') + (r.stderr || ''), log, node,
            covN: existsSync(join(d, 'cov')) ? readdirSync(join(d, 'cov')).length : -1,
            ccMade: existsSync(join(d, 'cc')),
            warn: existsSync(join(d, 'warn.txt')) ? readFileSync(join(d, 'warn.txt'), 'utf8') : null,
        };
    } finally { rmSync(d, { recursive: true, force: true }); }
}
function checkIr(x) {   // E3ir's checks (E5ir asserts they throw on its mutant); the leak first: nothing else may mask it
    assert.deepEqual(leaks(x), [], `ir: a node spawn saw one of the 4 names${tail(x)}`);
    if (IR_ALLOWED) {
        assert.equal(x.status, 0, `ir rc${tail(x)}`);
        assert.deepEqual(x.stdout.split('\n').filter((l) => l.startsWith('VERDICT ')), ['VERDICT SAME'], `ir VERDICT${tail(x)}`);
        assert.equal(x.log.length, 9, `ir: node spawns${tail(x)}`);
        assert.deepEqual(x.log.slice(0, 3), ['-p', '--v8-options', '--v8-options'], `ir: spawns 1-3 are not the probes${tail(x)}`);
        assert.deepEqual(x.log.slice(3), Array(6).fill(IR_RUN), `ir: spawns 4-9 are not driver runs${tail(x)}`);
    } else {
        const why = IR_MAJOR === 22 ? `node 22 on architecture ${process.arch} is not known (arm64 and x64 are)`
            : `node major ${IR_MAJOR} is not known (22, 24, 26 and 27 are)`;
        assert.equal(x.status, 2, `ir rc${tail(x)}`);
        assert.equal(x.stdout, '', `ir: stdout of a refusal${tail(x)}`);
        assert.equal(x.stderr, `ir-diff: ${why}: ${x.node} is ${process.version} ${process.platform}-${process.arch}\nVERDICT NO-VERDICT\n`,
            `ir: the refusal text${tail(x)}`);
        assert.deepEqual(x.log, ['-p'], `ir: spawns of the refusal${tail(x)}`);
    }
    assert.equal(x.covN, -1, `ir: NODE_V8_COVERAGE dir was created (${x.covN} entries)`);
    assert.equal(x.ccMade, false, 'ir: NODE_COMPILE_CACHE dir was created');
    assert.equal(x.warn, null, 'ir: NODE_REDIRECT_WARNINGS file was written');
}
test('E3ir ir-diff real node (live root): rc 0 / SAME / exactly 9 spawns, the 4 names in none, no cov / cc / warn file; a node with no '
    + 'graph banner is the exact refusal after 1 spawn', { skip }, () => {
    checkIr(runIr('new'));
});
test('E5ir ir-diff real node (control, mutant: Q-ENV unset line -> `:`): the names reach a spawn and E3ir\'s checks throw on the leak', { skip }, () => {
    const x = runIr('mut');
    // the mutant root itself must run clean: a shell error on its replaced line (a plant) is not a control
    assert.ok(!/command not found|syntax error/.test(x.out), `ir mutant: the mutant root printed a shell error${tail(x)}`);
    assert.ok(leaks(x).length >= 1, `ir mutant: no spawn line holds a name${tail(x)}`);
    if (IR_ALLOWED) {
        assert.equal(x.log.length, 9, `ir mutant: node spawns${tail(x)}`);
        assert.deepEqual(leaks(x), ['--v8-options +NODE_V8_COVERAGE +NODE_REDIRECT_WARNINGS'], `ir mutant: the leak set${tail(x)}`);
    } else {
        assert.equal(x.status, 2, `ir mutant rc${tail(x)}`);
        assert.deepEqual(x.log, ['-p' + NAMES.map((n) => ` +${n}`).join('')], `ir mutant: the leak set${tail(x)}`);
    }
    assert.throws(() => checkIr(x), (e) => e instanceof assert.AssertionError && /ir: a node spawn saw one of the 4 names/.test(e.message));
});

// ---- E6: the pin row (one spelling with the other history rows) ----
test(`E6 pin: the ${PIN} history is reachable and holds the 4 control roots (skips when 0560272 is unreachable, FAILS under CI=true)`, { skip: skip || histSkip(hasPin) }, () => {
    histGate(hasPin);
    assert.throws(() => histGate('x'), assert.AssertionError);   // teeth: an unreachable pin fails the gate
    const d = mkdtempSync(join(tmpdir(), 'es-'));
    MADE.push(d);
    try {
        for (const tool of PIN4) {
            rootOf(tool, 'old', d);   // asserts the sha8 constant
            rmSync(join(d, 'old'), { recursive: true, force: true });
        }
    }
    finally { rmSync(d, { recursive: true, force: true }); }
});

// ---- E7: retention (the per-run TMPDIR check is in runTool; this row runs last) ----
test('E7 retention: every es- dir this file created is gone', { skip }, () => {
    // E1 + 10 live-root rows + E5sd (its tool run + the cc probe) + E3ia + E5ia + E3hcd + E5hcd + E3ir + E5ir;
    // + 8 control rows + E6 when the 0560272 pin is reachable; + E4sd when the 4dc6a53 pin is reachable
    const floor = 19 + (hasPin === true ? 9 : 0) + (hasProto === true ? 1 : 0);
    assert.ok(MADE.length >= floor, `coverage floor: ${MADE.length} dirs made, want >= ${floor}`);
    const left = MADE.filter((p) => existsSync(p));
    assert.deepEqual(left, [], 'a row left its temp dir behind');
});
