// test/mocks-runner.test.mjs -- deterministic runner gate for mocks/run.mjs (Q-MK-SELFTEST (a), PLAN-mocks T3 / A2).
// Runs mocks/run.mjs --self-test (fake tool only, 0 real V8 invocations) and kills all 27 mutants (16 T3 + 7 csd-130
// report-mode M-RPT + 4 ia-140 audit-mode M-AUD) on private mktemp copies (each with a revert control). Every runner
// child uses capSync(..., { group: true }) from ./spawn-cap.mjs; A7's git reads use capSync with a GIT_*-stripped env.
// s26 Unit B: A1 pins the import-audit corpus (--list == README catalogue == case dirs, 3 planted controls); A2 runs
// the real import-audit.sh corpus against 3 C-G6BTEETH mutants on private copies (a measured major only, iaRefusal;
// revert + forbid controls).
// B16: `--tool heap-count-diff` is known on the runner; twin: a copy without its WANT_TOOLS entry refuses the name.
// B17: the same for `--tool ir-diff`; second twin: an entry without mode report refuses the report cases.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { iaRefusal } from './ia-live.mjs';
import {
    mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, chmodSync, existsSync, cpSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = fileURLToPath(import.meta.url);
const ROOT = join(dirname(HERE), '..');
const RUNNER = join(ROOT, 'mocks', 'run.mjs');
const skip = process.platform === 'win32' ? 'fake bash self-test: POSIX hosts only' : false;

const ROW_CAP = 30000;
const FULL_CAP = 60000;

const BASE_ENV = { ...process.env };
for (const k of ['NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'GIT_EDITOR', 'VISUAL', 'EDITOR']) {
    BASE_ENV[k] = undefined;
}
BASE_ENV.NODE_V8_COVERAGE = undefined;

let TOP = null;
let seq = 0;
function mkTop() {
    if (TOP === null) TOP = mkdtempSync(join(tmpdir(), 'mocks-runner-t-'));
    return TOP;
}
function mk(name) {
    const d = join(mkTop(), `${name}-${++seq}`);
    mkdirSync(d, { recursive: true });
    return d;
}
before(() => { mkTop(); });
after(() => {
    if (TOP !== null) rmSync(TOP, { recursive: true, force: true });
    TOP = null;
});

function stageCopy(tag, srcText) {
    const base = mk(tag);
    const repo = join(base, 'repo');
    const mocksDir = join(repo, 'mocks');
    const tmp = join(base, 'tmp');
    mkdirSync(mocksDir, { recursive: true });
    mkdirSync(tmp, { recursive: true });
    writeFileSync(join(repo, 'package.json'), '{}\n');
    const copyPath = join(mocksDir, 'run.mjs');
    writeFileSync(copyPath, srcText);
    chmodSync(copyPath, 0o755);
    return { copyPath, tmp };
}

function runRunner(scriptPath, args, tmp, cap, what) {
    const env = { ...BASE_ENV, TMPDIR: tmp };
    return capSync(process.execPath, [scriptPath, ...args], { encoding: 'utf8', env, group: true }, cap, what);
}

function mutateOnce(src, target, replacement, label) {
    const parts = src.split(target);
    assert.equal(parts.length - 1, 1, `${label}: anchor must match exactly once, matched ${parts.length - 1}`);
    return parts.join(replacement);
}

test('A6 source hygiene: mocks/run.mjs is pure ASCII (0 CR, 0 NUL) and imports node: built-ins only', () => {
    const buf = readFileSync(RUNNER);
    for (let i = 0; i < buf.length; i++) {
        const b = buf[i];
        assert.ok(
            b === 0x09 || b === 0x0a || (b >= 0x20 && b <= 0x7e),
            `mocks/run.mjs: non-ASCII or control byte 0x${b.toString(16)} at offset ${i}`
        );
    }
    const text = buf.toString('utf8');
    const imports = [...text.matchAll(/^\s*import\s+[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    assert.ok(imports.length > 0, 'mocks/run.mjs must have static node: imports');
    for (const spec of imports) {
        assert.ok(spec.startsWith('node:'), `mocks/run.mjs: non-node import ${JSON.stringify(spec)}`);
    }
});

test('A2 full --self-test: all 18 rows S1-S18 pass and leave 0 temp dirs', { skip }, () => {
    const tmp = mk('full-st-tmp');
    const r = runRunner(RUNNER, ['--self-test', '--node', process.execPath], tmp, FULL_CAP, 'mocks --self-test');
    assert.equal(r.status, 0, `expected exit 0, got ${r.status}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`);
    assert.match(r.stdout, /^self-test: 18 row\(s\) ok$/m);
    for (let i = 1; i <= 18; i++) {
        assert.match(r.stdout, new RegExp(`^ok S${i} `, 'm'), `missing ok S${i}`);
    }
    assert.deepEqual(readdirSync(tmp), [], 'self-test must leave 0 temp entries in TMPDIR');
});

test('A2 --self-test unknown row exits 2', { skip }, () => {
    const tmp = mk('bad-row-tmp');
    const r = runRunner(RUNNER, ['--self-test=S99', '--node', process.execPath], tmp, ROW_CAP, 'mocks --self-test=S99');
    assert.equal(r.status, 2, `expected exit 2, got ${r.status}`);
    assert.match(r.stderr, /unknown row/);
});

// 27 single-path mutants: 16 from PLAN-mocks T3 (R6, R15 M-APO2) + 7 M-RPT from csd-130 PLAN-mocks-gr TASK 4
// (report mode) + 4 M-AUD from ia-140 PLAN-G6-mocks T2 (audit mode, S18):
// each runs ONLY its killing row plus an unmutated revert control.
const MUTANTS = [
    {
        id: 'M-TEETH',
        row: 'S10',
        desc: 'teeth passes on TIMEOUT',
        target: 'const ok = !decoded.fatal && decoded.consistent && decoded.got === c.teethGot && decoded.got !== resolvedExp.verdict;',
        replacement: 'const ok = decoded.fatal || (decoded.consistent && decoded.got === c.teethGot && decoded.got !== resolvedExp.verdict);',
    },
    {
        id: 'M-ZERO',
        row: 'S11',
        desc: 'zero selected cases exits 0',
        target: "  if (cases.length === 0) {\n    process.stderr.write('mocks/run.mjs: no cases selected\\n');\n    process.exit(2);\n  }",
        replacement: "  if (cases.length === 0) {\n    process.exit(0);\n  }",
    },
    {
        id: 'M-VERDICT',
        row: 'S6',
        desc: 'missing VERDICT line skipped',
        target: "    if (found.length === 0) {\n      return { got: rcWord, fatal: false, consistent: false, reason: 'missing VERDICT line' };\n    }",
        replacement: "    if (found.length === 0) {\n      return { got: rcWord, fatal: false, consistent: true, reason: '' };\n    }",
    },
    {
        id: 'M-REASON',
        row: 'S3',
        desc: 'text checked across whole stdout instead of single line',
        target: 'const hit = lines.find((line) => matcher.all.every((tok) => line.includes(tok)));',
        replacement: 'const joined = lines.join("\\n"); const hit = matcher.all.every((tok) => joined.includes(tok)) ? joined : undefined;',
    },
    {
        id: 'M-STDERR',
        row: 'S4',
        desc: 'stderr matcher accepted on change DIFF case',
        target: 'if (item.stream === \'stderr\' && !allowStderr) {',
        replacement: 'if (false && item.stream === \'stderr\' && !allowStderr) {',
    },
    {
        id: 'M-FORBID',
        row: 'S5',
        desc: 'forbid check disabled',
        target: 'for (const bad of resolvedExp.forbid) {',
        replacement: 'for (const bad of []) {',
    },
    {
        id: 'M-GROUP',
        row: 'S8',
        desc: 'group kill replaced with child.kill',
        target: "process.kill(-child.pid, 'SIGKILL');",
        replacement: "child.kill('SIGKILL');",
    },
    {
        id: 'M-SYMLINK',
        row: 'S12',
        desc: 'lstatSync replaced by statSync (follows symlinks on --keep/--json)',
        target: 'selfLstat = fs.lstatSync(abs);',
        replacement: 'selfLstat = fs.statSync(abs);',
    },
    {
        id: 'M-OUTSIDE',
        row: 'S12',
        desc: 'inside-repo check disabled for --keep and --json',
        target: 'if (resolved === repoReal || resolved.startsWith(repoReal + path.sep)) {',
        replacement: 'if (false && (resolved === repoReal || resolved.startsWith(repoReal + path.sep))) {',
    },
    {
        id: 'M-ENV-COV',
        row: 'S13',
        desc: 'NODE_V8_COVERAGE deleted instead of set to undefined',
        target: '  for (const k of SCRUB_ENV_KEYS) {\n    env[k] = undefined;\n  }',
        replacement: '  for (const k of SCRUB_ENV_KEYS) {\n    delete env[k];\n  }',
    },
    {
        id: 'M-ENV-BASH',
        row: 'S13',
        desc: 'BASH_ENV omitted from scrub list',
        target: "  'BASH_ENV',\n",
        replacement: '',
    },
    {
        id: 'M-KNOWN',
        row: 'S9',
        desc: 'known swallows TIMEOUT as KNOWN',
        target: "    if (decoded.fatal || !decoded.consistent) {\n      return { status: 'MISMATCH', fail: true, detail: decoded.reason || decoded.got };\n    }",
        replacement: "    if (decoded.fatal || !decoded.consistent) {\n      return { status: 'KNOWN', fail: false, detail: decoded.got };\n    }",
    },
    {
        id: 'M-STRICTKNOWN',
        row: 'S9',
        desc: '--strict-known ignored (KNOWN-MATCH exits 0)',
        target: "      return {\n        status: 'KNOWN-MATCH',\n        fail: Boolean(strictKnown),\n        detail: `known=${c.known} now matches`,\n      };",
        replacement: "      return {\n        status: 'KNOWN-MATCH',\n        fail: false,\n        detail: `known=${c.known} now matches`,\n      };",
    },
    {
        id: 'M-SCHEMA',
        row: 'S11',
        desc: 'unknown top-level key in case.json accepted',
        target: '  for (const k of Object.keys(raw)) {\n    if (!TOP_KEYS.has(k)) {\n      throw new Error(`${id}: unknown key in case.json: ${JSON.stringify(k)}`);\n    }\n  }',
        replacement: '  for (const k of Object.keys(raw)) { void k; }',
    },
    {
        id: 'M-APO',
        row: 'S7',
        desc: 'alloc-per-op summary cross-check skipped',
        target: '  if (res.status === 0 || res.status === 1) {\n    if (summaryWords.length === 0) {',
        replacement: "  if (res.status === 0 || res.status === 1) {\n    return { got: rcWord, fatal: false, consistent: true, reason: '' };\n    if (summaryWords.length === 0) {",
    },
    {
        id: 'M-APO2',
        row: 'S7',
        desc: 'exit 2 with a PASS / FAIL summary accepted as NO-VERDICT (R15)',
        target: "    if (summaryWords.some((w) => w !== 'NO-VERDICT')) {",
        replacement: '    if (false) {',
    },
    {
        id: 'M-RPT-MODE',
        row: 'S15',
        desc: 'report mode missing from MODES (HEAD 933f4cb MODES)',
        target: "  report: ['OK', null, 'NO-VERDICT'],\n",
        replacement: '',
    },
    {
        id: 'M-RPT-TOOL',
        row: 'S15',
        desc: 'code-size-diff WANT_TOOLS entry without report (HEAD 933f4cb WANT_TOOLS)',
        target: "dir: 'code-size-diff', modes: ['diff', 'report'], isMjs: false }],",
        replacement: "dir: 'code-size-diff', modes: ['diff'], isMjs: false }],",
    },
    {
        id: 'M-RPT-RC1',
        row: 'S16',
        desc: 'no-verdict-word exit arm deleted (exit 1 under report not fatal)',
        target: "  if (typeof rcWord !== 'string') {\n    return { got: `RC${res.status}`, fatal: true, consistent: true, reason: `exit ${res.status} has no verdict word in mode ${c.mode}` };\n  }\n",
        replacement: '',
    },
    {
        id: 'M-RPT-HOLE',
        row: 'S16',
        desc: 'no-verdict-word arm tests undefined only (a null word slips through)',
        target: "if (typeof rcWord !== 'string') {",
        replacement: 'if (rcWord === undefined) {',
    },
    {
        id: 'M-RPT-WORD1',
        row: 'S16',
        desc: 'report exit 1 reads as OK',
        target: "report: ['OK', null, 'NO-VERDICT'],",
        replacement: "report: ['OK', 'OK', 'NO-VERDICT'],",
    },
    {
        id: 'M-RPT-WORDS',
        row: 'S17',
        desc: 'report mode accepts a DIFF verdict word',
        target: "report: ['OK', null, 'NO-VERDICT'],",
        replacement: "report: ['OK', 'DIFF', 'NO-VERDICT'],",
    },
    {
        id: 'M-RPT-TOOLMODE',
        row: 'S17',
        desc: 'per-tool mode check dropped (report accepted on shape-diff.sh)',
        target: '|| !toolSpec.modes.includes(mode)) {',
        replacement: ') {',
    },
    {
        id: 'M-AUD-MODE',
        row: 'S18',
        desc: 'audit mode missing from MODES (HEAD 9d73c35 MODES)',
        target: "  audit: ['CLEAN', 'DIRTY', 'NO-VERDICT'],\n",
        replacement: '',
    },
    {
        id: 'M-AUD-TOOL',
        row: 'S18',
        desc: 'import-audit WANT_TOOLS entry without audit (diff only)',
        target: "modes: ['audit'], isMjs: false }],",
        replacement: "modes: ['diff'], isMjs: false }],",
    },
    {
        id: 'M-AUD-WORDS',
        row: 'S18',
        desc: 'audit exit 0 / exit 1 words swapped (CLEAN <-> DIRTY)',
        target: "audit: ['CLEAN', 'DIRTY', 'NO-VERDICT'],",
        replacement: "audit: ['DIRTY', 'CLEAN', 'NO-VERDICT'],",
    },
    {
        id: 'M-AUD-ROW',
        row: 'S18',
        desc: 'the S18 tool-map entry is a copy, not the real WANT_TOOLS entry',
        target: "['import-audit.sh', WANT_TOOLS.get('import-audit.sh')],",
        replacement: "['import-audit.sh', { dir: 'import-audit', modes: ['audit'], isMjs: false }],",
    },
];

const ORIGINAL_SRC = readFileSync(RUNNER, 'utf8');

for (const m of MUTANTS) {
    test(`A2 mutant ${m.id} (${m.desc}) dies on ${m.row} and revert control passes`, { skip }, () => {
        const mutated = mutateOnce(ORIGINAL_SRC, m.target, m.replacement, m.id);
        // 1. Revert control: unmutated copy passes the killing row
        const ctrl = stageCopy(`ctrl-${m.id}`, ORIGINAL_SRC);
        const cr = runRunner(ctrl.copyPath, [`--self-test=${m.row}`, '--node', process.execPath], ctrl.tmp, ROW_CAP, `ctrl ${m.id}`);
        assert.equal(cr.status, 0, `${m.id} control failed (exit ${cr.status}):\n${cr.stdout}\n${cr.stderr}`);
        assert.match(cr.stdout, new RegExp(`^ok ${m.row} `, 'm'));

        // 2. Mutant: mutated copy MUST fail the killing row (exit 1)
        const mut = stageCopy(`mut-${m.id}`, mutated);
        const mr = runRunner(mut.copyPath, [`--self-test=${m.row}`, '--node', process.execPath], mut.tmp, ROW_CAP, `mut ${m.id}`);
        assert.equal(mr.status, 1, `${m.id} SURVIVED (expected exit 1, got ${mr.status}):\n${mr.stdout}\n${mr.stderr}`);
        assert.match(mr.stdout, new RegExp(`^FAIL ${m.row} `, 'm'));
    });
}

// R17 gates on a private repo copy (fake root tool, one case): exit discipline and refusal order.
function stageRepoCopy(tag) {
    const base = mk(tag);
    const repo = join(base, 'repo');
    const caseDir = join(repo, 'mocks', 'shape-diff', 'c1');
    const tmp = join(base, 'tmp');
    mkdirSync(caseDir, { recursive: true });
    mkdirSync(tmp, { recursive: true });
    writeFileSync(join(repo, 'package.json'), '{}\n');
    const tool = join(repo, 'shape-diff.sh');
    writeFileSync(tool, '#!/usr/bin/env bash\necho "VERDICT SAME"\nexit 0\n');
    chmodSync(tool, 0o755);
    const copyPath = join(repo, 'mocks', 'run.mjs');
    writeFileSync(copyPath, ORIGINAL_SRC);
    chmodSync(copyPath, 0o755);
    writeFileSync(join(caseDir, 'driver.mjs'), '// c1\n');
    writeFileSync(join(caseDir, 'case.json'), JSON.stringify({
        tool: 'shape-diff.sh', class: 'c1', kind: 'same', claim: 'c1 claim',
        files: { a: 'driver.mjs' }, argv: ['{a}'],
        expect: { verdict: 'SAME' },
    }, null, 2) + '\n');
    return { base, repo, copyPath, tmp };
}

test('G-B1 R17: a plain run and an --explain run leave 0 entries in TMPDIR (stage removed via finally)', { skip }, () => {
    const s = stageRepoCopy('g-b1');
    const r = runRunner(s.copyPath, ['--node', process.execPath], s.tmp, ROW_CAP, 'G-B1 run');
    assert.equal(r.status, 0, `run: expected exit 0, got ${r.status}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`);
    assert.match(r.stdout, /^summary: 1\/1 as expected /m);
    assert.deepEqual(readdirSync(s.tmp), [], 'plain run left its stage dir in TMPDIR');
    const e = runRunner(s.copyPath, ['--node', process.execPath, '--explain', 'shape-diff/c1'], s.tmp, ROW_CAP, 'G-B1 explain');
    assert.equal(e.status, 0, `explain: expected exit 0, got ${e.status}\nstdout:\n${e.stdout}\nstderr:\n${e.stderr}`);
    assert.match(e.stdout, /^result: OK /m);
    assert.deepEqual(readdirSync(s.tmp), [], '--explain left its stage dir in TMPDIR');
});

test('G-B2 R17: --keep inside the repo is refused before the --node probe spawns', { skip }, () => {
    const s = stageRepoCopy('g-b2');
    const marker = join(s.base, 'probe-ran.marker');
    const fakeNode = join(s.base, 'fake-node');
    writeFileSync(fakeNode, `#!/bin/sh\n/usr/bin/touch '${marker}'\necho v99.0.0\nexit 0\n`);
    chmodSync(fakeNode, 0o755);
    const r = runRunner(s.copyPath, ['--node', fakeNode, '--keep', join(s.repo, 'x')], s.tmp, ROW_CAP, 'G-B2 run');
    assert.equal(r.status, 2, `expected exit 2, got ${r.status}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`);
    assert.match(r.stderr, /--keep: must resolve outside repository/);
    assert.equal(readdirSync(s.base).includes('probe-ran.marker'), false, '--node probe spawned before the --keep refusal');
    assert.equal(readdirSync(s.repo).includes('x'), false, '--keep dir created inside the repo');
});

const rootSkip = skip || (typeof process.getuid === 'function' && process.getuid() === 0 ? 'root ignores directory modes' : false);
test('G-B3 R17: a --keep directory that cannot be created exits 2 with a mocks/run.mjs: message (no uncaught throw)', { skip: rootSkip }, () => {
    const s = stageRepoCopy('g-b3');
    const ro = join(s.base, 'ro');
    mkdirSync(ro);
    chmodSync(ro, 0o555);
    try {
        const r = runRunner(s.copyPath, ['--node', process.execPath, '--keep', join(ro, 'sub')], s.tmp, ROW_CAP, 'G-B3 run');
        assert.equal(r.status, 2, `expected exit 2, got ${r.status}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`);
        assert.match(r.stderr, /^mocks\/run\.mjs: --keep: cannot create directory /m);
        assert.deepEqual(readdirSync(s.tmp), [], 'refused --keep run left entries in TMPDIR');
    } finally {
        chmodSync(ro, 0o755);
    }
});

// ---- A7 (csd-130 G-R TASK 5, K-6): report mode end to end on a private repo copy -----------------------------------------
// History form as test/code-size-diff-qa.test.mjs: a missing pin skips locally and FAILS under CI=true.
const CI_STRICT = process.env.CI === 'true';
const histSkip = (have) => (have === true || CI_STRICT ? false : have);
const histGate = (have) => { if (have !== true) assert.fail(`${have} (CI=true: a history row fails, never skips)`); };

function cleanEnv(extra = {}) {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_')) delete e[k];
    for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'NODE_TEST_CONTEXT', 'EDITOR', 'VISUAL',
        'POSIXLY_CORRECT', 'SHELLOPTS', 'BASH_ENV', 'ENV', 'CDPATH']) delete e[k];
    e.GIT_CONFIG_GLOBAL = '/dev/null';
    e.GIT_CONFIG_NOSYSTEM = '1';
    e.NODE_V8_COVERAGE = undefined;   // node re-adds a deleted NODE_V8_COVERAGE (memory b43): set it undefined
    return { ...e, ...extra };
}
const gitRun = (args, opts, what) =>
    capSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', env: cleanEnv(), maxBuffer: 1 << 26, ...opts }, 60000, what);

// HEAD before report mode: the runner of 933f4cb (= .handoff/csd-130/frozen/933f4cb-539f76e2/mocks/run.mjs)
const OLD_RUNNER = { pin: '933f4cb', path: 'mocks/run.mjs', sha8: '539f76e2' };
const hasOldRunner = skip ? 'POSIX hosts only'
    : gitRun(['cat-file', '-e', `${OLD_RUNNER.pin}^{commit}`], {}, 'mocks-runner git cat-file').status === 0
        ? true : `no git history with ${OLD_RUNNER.pin}: not checked, never passed`;
function oldRunnerText() {
    const g = gitRun(['show', `${OLD_RUNNER.pin}:${OLD_RUNNER.path}`], { encoding: 'buffer' }, 'mocks-runner git show old runner');
    assert.equal(g.status, 0, `git show ${OLD_RUNNER.pin}:${OLD_RUNNER.path} failed: ${g.stderr}`);
    assert.equal(createHash('sha256').update(g.stdout).digest('hex').slice(0, 8), OLD_RUNNER.sha8, `the old runner is not ${OLD_RUNNER.sha8}`);
    return g.stdout.toString('utf8');
}

// A private repo copy: a fake root code-size-diff.sh (touches <base>/spawned.marker, prints VERDICT OK, exits toolExit)
// and one report-mode case mocks/code-size-diff/r1 (kind same, expect OK, argv carries --report).
function stageReportCopy(tag, runnerText, toolExit) {
    const base = mk(tag);
    const repo = join(base, 'repo');
    const caseDir = join(repo, 'mocks', 'code-size-diff', 'r1');
    const tmp = join(base, 'tmp');
    mkdirSync(caseDir, { recursive: true });
    mkdirSync(tmp, { recursive: true });
    writeFileSync(join(repo, 'package.json'), '{}\n');
    const marker = join(base, 'spawned.marker');
    const tool = join(repo, 'code-size-diff.sh');
    writeFileSync(tool, `#!/bin/sh\n/usr/bin/touch '${marker}'\necho "VERDICT OK"\nexit ${toolExit}\n`);
    chmodSync(tool, 0o755);
    const copyPath = join(repo, 'mocks', 'run.mjs');
    writeFileSync(copyPath, runnerText);
    chmodSync(copyPath, 0o755);
    writeFileSync(join(caseDir, 'driver.mjs'), '// r1\n');
    writeFileSync(join(caseDir, 'case.json'), JSON.stringify({
        tool: 'code-size-diff.sh', mode: 'report', class: 'r1', kind: 'same', claim: 'r1 claim',
        files: { a: 'driver.mjs' }, argv: ['--report', '{a}'],
        expect: { verdict: 'OK' },
    }, null, 2) + '\n');
    return { base, copyPath, tmp, marker };
}

test('A7 report mode (csd-130 G-R, K-6): the live runner runs a report case (exit 0, tool spawned), the 933f4cb runner refuses it at schema before any tool spawn (exit 2), an exit 1 under report reads RC1 (exit 1); 0 TMPDIR entries each -- red on the 933f4cb runner (skips without 933f4cb history, FAILS under CI=true)', { skip: skip || histSkip(hasOldRunner) }, () => {
    histGate(hasOldRunner);
    const out = (r) => `exit ${r.status}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`;

    const live = stageReportCopy('a7-live', ORIGINAL_SRC, 0);
    const lr = runRunner(live.copyPath, ['--node', process.execPath], live.tmp, ROW_CAP, 'A7 live');
    assert.equal(lr.status, 0, `live: expected exit 0, got ${out(lr)}`);
    assert.match(lr.stdout, /^summary: 1\/1 as expected /m, `live: ${out(lr)}`);
    assert.match(lr.stdout, /^OK +code-size-diff\/r1 +expect=OK +got=OK /m, `live: ${out(lr)}`);
    assert.equal(existsSync(live.marker), true, 'live: the runner never spawned the fake code-size-diff.sh');
    assert.deepEqual(readdirSync(live.tmp), [], 'live: TMPDIR not empty');

    const old = stageReportCopy('a7-old', oldRunnerText(), 0);
    const or = runRunner(old.copyPath, ['--node', process.execPath], old.tmp, ROW_CAP, 'A7 old runner');
    assert.equal(or.status, 2, `933f4cb: expected exit 2, got ${out(or)}`);
    assert.match(or.stderr, /invalid mode "report" for tool code-size-diff\.sh/, `933f4cb: ${out(or)}`);
    assert.equal(existsSync(old.marker), false, '933f4cb: the tool was spawned before the schema refusal (law 3)');
    assert.deepEqual(readdirSync(old.tmp), [], '933f4cb: TMPDIR not empty');

    const rc1 = stageReportCopy('a7-rc1', ORIGINAL_SRC, 1);
    const rr = runRunner(rc1.copyPath, ['--node', process.execPath], rc1.tmp, ROW_CAP, 'A7 exit-1 variant');
    assert.equal(rr.status, 1, `exit-1 variant: expected exit 1, got ${out(rr)}`);
    assert.match(rr.stdout, /^RC1 +code-size-diff\/r1 +expect=OK +got=RC1 /m, `exit-1 variant: ${out(rr)}`);
    assert.ok(rr.stdout.includes('(exit 1 has no verdict word in mode report)'), `exit-1 variant: ${out(rr)}`);
    assert.equal(existsSync(rc1.marker), true, 'exit-1 variant: the runner never spawned the fake code-size-diff.sh');
    assert.deepEqual(readdirSync(rc1.tmp), [], 'exit-1 variant: TMPDIR not empty');
});

// ---- A1 (s26 Unit B TASK 1): the import-audit corpus list == the README catalogue == the case dirs ------------------
// `--list` prints a `cases: N` header, then one row per case (`<id padded to 40> <kind> ...`). The catalogue is the
// `` | `id` | `` rows of mocks/import-audit/README.md. corpusProblems returns every finding (an empty list = clean):
// header count, per-prefix tally, duplicates in each source, and each set against the other two, both directions.
const IA_CASES = 93;
const IA_TALLY = { aa: 1, c: 14, g: 6, l: 6, 'n-': 33, 'nv-': 21, s: 4, t: 7, teeth: 1 };
const iaPrefix = (id) => (/^teeth-/.test(id) ? 'teeth' : /^aa-/.test(id) ? 'aa' : /^nv-/.test(id) ? 'nv-'
    : /^n-/.test(id) ? 'n-' : /^[cglst]\d/.test(id) ? id[0] : `? (${id})`);
function corpusProblems(listOut, catalogueText, dirs) {
    const out = [];
    const lines = String(listOut).split('\n');
    if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
    const hm = /^cases: (\d+)$/.exec(lines[0] === undefined ? '' : lines[0]);
    if (hm === null) out.push(`--list line 1 is not "cases: N": ${JSON.stringify(lines[0])}`);
    const list = [];
    for (const l of lines.slice(1)) {
        const id = l.split(' ')[0];
        if (!id.startsWith('import-audit/')) out.push(`--list row is not an import-audit case: ${JSON.stringify(l)}`);
        else list.push(id.slice('import-audit/'.length));
    }
    const rows = lines.length - 1;
    if (hm !== null && Number(hm[1]) !== rows) out.push(`--list header says ${hm[1]}, ${rows} rows`);
    if (hm !== null && Number(hm[1]) !== IA_CASES) out.push(`--list count ${hm[1]}, want ${IA_CASES}`);
    const tally = {};
    for (const id of list) tally[iaPrefix(id)] = (tally[iaPrefix(id)] || 0) + 1;
    for (const k of new Set([...Object.keys(IA_TALLY), ...Object.keys(tally)])) {
        const got = tally[k] || 0;
        const want = IA_TALLY[k] || 0;
        if (got !== want) out.push(`--list prefix ${k}: ${got}, want ${want}`);
    }
    const cat = [...String(catalogueText).matchAll(/^\| `([^`]+)` \|/gm)].map((m) => m[1]);
    const src = [['--list', list], ['catalogue', cat], ['dirs', [...dirs]]];
    for (const [name, ids] of src) {
        const seen = new Set();
        for (const id of ids) {
            if (seen.has(id)) out.push(`${name}: duplicate id ${id}`);
            seen.add(id);
        }
    }
    const say = { '--list': 'in --list', catalogue: 'in the catalogue', dirs: 'a dir' };
    for (const [an, a] of src) {
        for (const [bn, b] of src) {
            if (an === bn) continue;
            const bs = new Set(b);
            for (const id of new Set(a)) if (!bs.has(id)) out.push(`${an} id ${id} not ${say[bn]}`);
        }
    }
    return out;
}
const IA_LIST_ARGS = (node) => ['--list', '--tool', 'import-audit', '--node', node];
const caseDirsOf = (repo) => readdirSync(join(repo, 'mocks', 'import-audit'), { withFileTypes: true })
    .filter((e) => e.isDirectory()).map((e) => e.name);

// A private repo copy for the import-audit corpus: package.json, mocks/run.mjs, mocks/import-audit/** (cpSync) and,
// when iaText is given, a root import-audit.sh at mode 755. discoverCases reads only the dirs present under mocks/.
function stageIaCopy(tag, iaText = null) {
    const base = mk(tag);
    const repo = join(base, 'repo');
    const tmp = join(base, 'tmp');
    mkdirSync(join(repo, 'mocks'), { recursive: true });
    mkdirSync(tmp, { recursive: true });
    writeFileSync(join(repo, 'package.json'), '{}\n');
    const copyPath = join(repo, 'mocks', 'run.mjs');
    writeFileSync(copyPath, ORIGINAL_SRC);
    chmodSync(copyPath, 0o755);
    cpSync(join(ROOT, 'mocks', 'import-audit'), join(repo, 'mocks', 'import-audit'), { recursive: true });
    if (iaText !== null) {
        const tool = join(repo, 'import-audit.sh');
        writeFileSync(tool, iaText);
        chmodSync(tool, 0o755);
    }
    return { base, repo, copyPath, tmp };
}

const A1_LIVE = `A1 corpus list: --list --tool import-audit prints "cases: ${IA_CASES}" + ${IA_CASES} rows, tally `
    + `${JSON.stringify(IA_TALLY)}, and the --list ids == the README catalogue == the case dirs (both directions, `
    + 'no duplicates)';
test(A1_LIVE, { skip }, () => {
    const tmp = mk('a1-live-tmp');
    const r = runRunner(RUNNER, IA_LIST_ARGS(process.execPath), tmp, ROW_CAP, 'A1 --list');
    assert.equal(r.status, 0, `expected exit 0, got ${r.status}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`);
    assert.equal(r.stdout.split('\n')[0], `cases: ${IA_CASES}`);
    const cat = readFileSync(join(ROOT, 'mocks', 'import-audit', 'README.md'), 'utf8');
    assert.deepEqual(corpusProblems(r.stdout, cat, caseDirsOf(ROOT)), []);
    assert.deepEqual(readdirSync(tmp), [], '--list left entries in TMPDIR');
});

const A1_CTRL = 'A1 corpus list controls (private copies, each through the copy\'s own --list): a dropped case dir '
    + '= exactly 4 findings, a stale catalogue row = exactly 2, a dropped catalogue row = exactly 2';
test(A1_CTRL, { skip }, () => {
    const listOf = (s, what) => {
        const r = runRunner(s.copyPath, IA_LIST_ARGS(process.execPath), s.tmp, ROW_CAP, what);
        assert.equal(r.status, 0, `${what}: exit ${r.status}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`);
        assert.deepEqual(readdirSync(s.tmp), [], `${what}: TMPDIR not empty`);
        return r.stdout;
    };
    const catPath = (s) => join(s.repo, 'mocks', 'import-audit', 'README.md');
    const ROW_PS1 = /^\| `n-s-ps1-prevent-ext-obj` \|.*\n/m;

    const a = stageIaCopy('a1-nodir');
    rmSync(join(a.repo, 'mocks', 'import-audit', 'n-s-ps1-prevent-ext-obj'), { recursive: true });
    assert.deepEqual(corpusProblems(listOf(a, 'A1 drop dir'), readFileSync(catPath(a), 'utf8'), caseDirsOf(a.repo)), [
        `--list count 92, want ${IA_CASES}`,
        '--list prefix n-: 32, want 33',
        'catalogue id n-s-ps1-prevent-ext-obj not in --list',
        'catalogue id n-s-ps1-prevent-ext-obj not a dir',
    ]);

    const b = stageIaCopy('a1-stale');
    const bText = readFileSync(catPath(b), 'utf8');
    const bAt = bText.indexOf('| `teeth-wrong-expect` |');
    const bAgain = bText.indexOf('| `teeth-wrong-expect` |', bAt + 1);
    assert.ok(bAt > 0 && bAgain === -1, 'stale control: anchor row not unique');
    const stale = '| `zz-gone` | `same` | stale row | stale |\n';
    writeFileSync(catPath(b), bText.slice(0, bAt) + stale + bText.slice(bAt));
    assert.deepEqual(corpusProblems(listOf(b, 'A1 stale row'), readFileSync(catPath(b), 'utf8'), caseDirsOf(b.repo)), [
        'catalogue id zz-gone not in --list',
        'catalogue id zz-gone not a dir',
    ]);

    const c = stageIaCopy('a1-norow');
    const cText = readFileSync(catPath(c), 'utf8');
    assert.equal((cText.match(new RegExp(ROW_PS1.source, 'gm')) || []).length, 1, 'drop-row control: row not unique');
    writeFileSync(catPath(c), cText.replace(ROW_PS1, () => ''));
    assert.deepEqual(corpusProblems(listOf(c, 'A1 drop row'), readFileSync(catPath(c), 'utf8'), caseDirsOf(c.repo)), [
        '--list id n-s-ps1-prevent-ext-obj not in the catalogue',
        'dirs id n-s-ps1-prevent-ext-obj not in the catalogue',
    ]);
});

// ---- A2 (s26 Unit B TASK 2, SPEC C-G6BTEETH): the import-audit corpus kills three import-audit.sh mutants ----------
// Each mutant runs on a private copy (stageIaCopy) with `--only import-audit/<prefix>` (the 11 cases of its prefix):
// exit 1, exactly one MISMATCH line, naming import-audit/<target>, and `summary: 10/11`. Revert control: the unmutated
// copy with `--only import-audit/<target>` reads OK and exits 0. Anchors: M_pext and M_destroyed_type are the
// test/fixtures/ia-mutants/root.tsv rows (decoded; an empty new text = delete); the stdout-leak envLine variant is
// REVIEW-G6b-A-R1 blocker 1, killed on n-p-e1 by the secret forbid alone (its own control strips that forbid).
// Node 22 is the refusal leg: every case reads NO-VERDICT there (C-MOCKS22), so the mutants cannot be told apart.
const IA_TEETH_CAP = 300000;
const IA_MAJOR_HERE = Number(process.versions.node.split('.')[0]);
const teethSkip = skip
    || (iaRefusal(IA_MAJOR_HERE) !== null ? 'refusal leg: every case NO-VERDICT (C-MOCKS22)' : false);
const IA_SECRET = 'IA_SECRET_VALUE_MUST_NOT_LEAK';
const decodeTsv = (s) => s.replace(/\\(n|t|\\)/g, (m, ch) => (ch === 'n' ? '\n' : ch === 't' ? '\t' : '\\'));
function tsvMutant(id) {
    const text = readFileSync(join(ROOT, 'test', 'fixtures', 'ia-mutants', 'root.tsv'), 'latin1');
    const rows = text.split('\n').filter((l) => l.startsWith(`${id}\t`));
    assert.equal(rows.length, 1, `root.tsv: ${rows.length} rows for ${id}, want 1`);
    const c = rows[0].split('\t');
    assert.equal(c[1], 'import-audit.sh', `root.tsv ${id}: target file`);
    return { target: decodeTsv(c[2]), replacement: decodeTsv(c[3]) };
}
const ENV_LEAK = {
    target: 'function envLine(kind, k) { return "E " + kind + " " + fmtKey(k) + "\\n"; }',
    replacement: 'function envLine(kind, k) { return "E " + kind + " " + fmtKey(k) + "\\nE " + kind + " " + '
        + '_env[k] + "\\n"; }',
};
const TEETH = [
    { id: 'M_pext', prefix: 'n-s-', target: 'n-s-ps1-prevent-ext-obj', anchor: () => tsvMutant('M_pext') },
    { id: 'M_env_stdout_leak', prefix: 'n-p-', target: 'n-p-e1-env-add', anchor: () => ENV_LEAK },
    {
        id: 'M_destroyed_type', prefix: 'n-v-', target: 'n-v-g5-destroyed-drift',
        anchor: () => tsvMutant('M_destroyed_type'),
    },
];
function iaRun(s, only, what) {
    const args = ['--tool', 'import-audit', '--only', `import-audit/${only}`, '--node', process.execPath];
    const r = runRunner(s.copyPath, args, s.tmp, IA_TEETH_CAP, what);
    assert.deepEqual(readdirSync(s.tmp), [], `${what}: TMPDIR not empty`);
    return r;
}
const misLines = (out) => out.split('\n').filter((l) => l.startsWith('MISMATCH '));
const iaOut = (r) => `exit ${r.status}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`;
const iaText = () => readFileSync(join(ROOT, 'import-audit.sh'), 'utf8');

for (const m of TEETH) {
    const title = `A2 corpus teeth ${m.id} (C-G6BTEETH): --only import-audit/${m.prefix} exits 1 with exactly 1 `
        + 'MISMATCH '
        + `(import-audit/${m.target}), summary 10/11; revert control: the unmutated copy reads OK on ${m.target}`;
    test(title, { skip: teethSkip }, () => {
        const src = iaText();
        const a = m.anchor();
        const mutated = mutateOnce(src, a.target, a.replacement, m.id);

        const ctl = stageIaCopy(`a2-ctl-${m.id}`, src);
        const cr = iaRun(ctl, m.target, `A2 ctl ${m.id}`);
        assert.equal(cr.status, 0, `${m.id} revert control: ${iaOut(cr)}`);
        const okRe = new RegExp(`^OK +import-audit/${m.target} `, 'm');
        assert.match(cr.stdout, okRe, `${m.id} revert control: ${iaOut(cr)}`);
        assert.match(cr.stdout, /^summary: 1\/1 as expected /m, `${m.id} revert control: ${iaOut(cr)}`);

        const mut = stageIaCopy(`a2-mut-${m.id}`, mutated);
        const mr = iaRun(mut, m.prefix, `A2 mut ${m.id}`);
        assert.equal(mr.status, 1, `${m.id} SURVIVED (expected exit 1): ${iaOut(mr)}`);
        const mis = misLines(mr.stdout);
        assert.equal(mis.length, 1, `${m.id}: ${mis.length} MISMATCH lines, want 1: ${iaOut(mr)}`);
        assert.match(mis[0], new RegExp(`^MISMATCH +import-audit/${m.target} `), `${m.id}: wrong case: ${mis[0]}`);
        assert.match(mr.stdout, /^summary: 10\/11 as expected /m, `${m.id}: ${iaOut(mr)}`);
        if (m.id === 'M_env_stdout_leak') {
            assert.ok(mis[0].includes(`forbid matched "${IA_SECRET}"`), `${m.id}: not the secret forbid: ${mis[0]}`);
        }
    });
}

const A2_FORBID = `A2 corpus teeth forbid control (C-G6BTEETH): with ${IA_SECRET} stripped from n-p-e1's forbid list, `
    + 'the stdout-leak mutant reads OK (0 MISMATCH) -- the secret forbid alone kills it';
test(A2_FORBID, { skip: teethSkip }, () => {
    const mutated = mutateOnce(iaText(), ENV_LEAK.target, ENV_LEAK.replacement, 'M_env_stdout_leak');
    const s = stageIaCopy('a2-forbidless', mutated);
    const cj = join(s.repo, 'mocks', 'import-audit', 'n-p-e1-env-add', 'case.json');
    const j = JSON.parse(readFileSync(cj, 'utf8'));
    const kept = j.expect.forbid.filter((f) => f !== IA_SECRET);
    assert.equal(j.expect.forbid.length - kept.length, 1, `n-p-e1 forbid must hold ${IA_SECRET} exactly once`);
    j.expect.forbid = kept;
    writeFileSync(cj, JSON.stringify(j, null, 2) + '\n');
    const r = iaRun(s, 'n-p-e1-env-add', 'A2 forbidless');
    assert.equal(r.status, 0, `forbidless: ${iaOut(r)}`);
    assert.equal(misLines(r.stdout).length, 0, `forbidless: ${iaOut(r)}`);
    assert.match(r.stdout, /^OK +import-audit\/n-p-e1-env-add /m, `forbidless: ${iaOut(r)}`);
});

// ---- B16: the runner knows heap-count-diff ------------------------------------------------------------------------
const HCD_LIST_ARGS = ['--list', '--tool', 'heap-count-diff', '--node', process.execPath];
const hcdOut = (r) => `exit ${r.status}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`;

test('B16 mocks: --list --tool heap-count-diff is known on the runner (exit 0, the ids are exactly the case dirs)', { skip }, () => {
    const r = runRunner(RUNNER, HCD_LIST_ARGS, mk('b16-live-tmp'), ROW_CAP, 'B16 --list');
    assert.equal(r.status, 0, hcdOut(r));
    const dirs = readdirSync(join(ROOT, 'mocks', 'heap-count-diff'), { withFileTypes: true })
        .filter((e) => e.isDirectory()).map((e) => `heap-count-diff/${e.name}`).sort();
    const [head, ...rows] = r.stdout.trimEnd().split('\n');
    assert.ok(dirs.length > 0, 'no case dir under mocks/heap-count-diff');
    assert.equal(head, `cases: ${dirs.length}`, hcdOut(r));
    assert.deepEqual(rows.map((l) => l.split(' ')[0]).sort(), dirs, hcdOut(r));
});

test('B16 must-fail twin: a run.mjs copy without its WANT_TOOLS heap-count-diff entry (exact-once) refuses the name as an unknown --tool value (exit 2); the unmutated copy in the same layout does not', { skip }, () => {
    const line = "  ['heap-count-diff.sh', { dir: 'heap-count-diff', modes: ['diff'], isMjs: false }],\n";
    const mutated = mutateOnce(ORIGINAL_SRC, line, '', 'B16 mutant');
    const ctl = stageCopy('b16-ctl', ORIGINAL_SRC);
    const cr = runRunner(ctl.copyPath, HCD_LIST_ARGS, ctl.tmp, ROW_CAP, 'B16 control');
    assert.equal(cr.status, 2, hcdOut(cr));
    assert.equal(cr.stderr, 'mocks/run.mjs: no cases selected\n', hcdOut(cr));
    const mut = stageCopy('b16-mut', mutated);
    const mr = runRunner(mut.copyPath, HCD_LIST_ARGS, mut.tmp, ROW_CAP, 'B16 mutant');
    assert.equal(mr.status, 2, hcdOut(mr));
    assert.ok(mr.stderr.includes('--tool: unknown value "heap-count-diff" (allowed: shape-diff, '), hcdOut(mr));
});

// ---- B17: the runner knows ir-diff, in both modes -----------------------------------------------------------------
const IRD_LIST_ARGS = ['--list', '--tool', 'ir-diff', '--node', process.execPath];
const IRD_LINE = "  ['ir-diff.sh', { dir: 'ir-diff', modes: ['diff', 'report'], isMjs: false }],\n";

test('B17 mocks: --list --tool ir-diff is known on the runner (exit 0, the ids are exactly the case dirs, report cases included)', { skip }, () => {
    const r = runRunner(RUNNER, IRD_LIST_ARGS, mk('b17-live-tmp'), ROW_CAP, 'B17 --list');
    assert.equal(r.status, 0, hcdOut(r));
    const dirs = readdirSync(join(ROOT, 'mocks', 'ir-diff'), { withFileTypes: true })
        .filter((e) => e.isDirectory()).map((e) => `ir-diff/${e.name}`).sort();
    const [head, ...rows] = r.stdout.trimEnd().split('\n');
    assert.ok(dirs.includes('ir-diff/report-ok') && dirs.includes('ir-diff/report-no-unit'), 'no report case under mocks/ir-diff');
    assert.equal(head, `cases: ${dirs.length}`, hcdOut(r));
    assert.deepEqual(rows.map((l) => l.split(' ')[0]).sort(), dirs, hcdOut(r));
});

test('B17 must-fail twins: a run.mjs copy without its WANT_TOOLS ir-diff entry (exact-once) refuses the name (exit 2); one whose entry has no report mode refuses a report case; the unmutated copy in the same layout does neither', { skip }, () => {
    const REPORT_CASE = readFileSync(join(ROOT, 'mocks', 'ir-diff', 'report-ok', 'case.json'));
    const REPORT_DRV = readFileSync(join(ROOT, 'mocks', 'ir-diff', 'report-ok', 'program.mjs'));
    const run = (tag, src, withCase) => {
        const c = stageCopy(tag, src);
        if (withCase) {
            const d = join(dirname(c.copyPath), 'ir-diff', 'report-ok');
            mkdirSync(d, { recursive: true });
            writeFileSync(join(d, 'case.json'), REPORT_CASE);
            writeFileSync(join(d, 'program.mjs'), REPORT_DRV);
        }
        return runRunner(c.copyPath, IRD_LIST_ARGS, c.tmp, ROW_CAP, tag);
    };
    const c0 = run('b17-ctl', ORIGINAL_SRC, false);
    assert.equal(c0.status, 2, hcdOut(c0));
    assert.equal(c0.stderr, 'mocks/run.mjs: no cases selected\n', hcdOut(c0));
    const m0 = run('b17-mut', mutateOnce(ORIGINAL_SRC, IRD_LINE, '', 'B17 mutant'), false);
    assert.equal(m0.status, 2, hcdOut(m0));
    assert.ok(m0.stderr.includes('--tool: unknown value "ir-diff" (allowed: shape-diff, '), hcdOut(m0));
    const c1 = run('b17-ctl-report', ORIGINAL_SRC, true);
    assert.equal(c1.status, 0, hcdOut(c1));
    const m1 = run('b17-mut-report', mutateOnce(ORIGINAL_SRC, IRD_LINE, IRD_LINE.replace("['diff', 'report']", "['diff']"), 'B17 report mutant'), true);
    assert.equal(m1.status, 2, hcdOut(m1));
    assert.ok(m1.stderr.includes('invalid mode "report" for tool ir-diff.sh'), hcdOut(m1));
});
