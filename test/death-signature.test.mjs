// test/death-signature.test.mjs -- gate for test/death-reporter.mjs (the `FILE DIED` line) and the beforeEach flush
// hook (test/ext-audit.test.mjs). Runs `node --test` with the EXACT reporter flags of package.json "test" on the
// fixtures in test/fixtures/death/ (outside the test/*.test.mjs glob). It reproduces a dead file's SIGNATURE, not
// the unknown cause (.handoff/evidence/b27/u2-file-death-investigation.md). TIER: DETERMINISTIC.
// Oracle: the node child's real fate (the fixture kills / exits itself), never what the reporter printed elsewhere.
// Control: spec-only flags print no `FILE DIED` line, so the reporter is what adds it.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// this file is all spawnSync too: yield before each test so a death here names the last test that passed
beforeEach(() => new Promise((r) => setImmediate(r)));

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIX = 'test/fixtures/death/';
const SCRIPT = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts.test;
const GLOB = "'test/*.test.mjs'";
const DEATH = '--test-reporter=./test/death-reporter.mjs --test-reporter-destination=stderr';
const SPEC_ONLY = ['--test', '--test-reporter=spec'];
const PASS = '\u2714 '; // spec's pass mark
// node < 24 stamps no data.entryFile on a file child's events (probed on v22.23.4, .handoff/evidence/b35-ci/
// entryfile-probe.log): the reporter cannot see a death that node hid after a failed subtest, so that row skips there.
const NODE_MAJOR = Number(process.versions.node.split('.')[0]);
const HIDDEN_SKIP = NODE_MAJOR < 24 ? 'node < 24 stamps no data.entryFile: a hidden death is not detectable (reporter: node >= 24 only)' : false;

// package.json "test" minus `node` and the glob: the gate runs what npm test runs
function npmTestFlags() {
  const t = SCRIPT.split(' ');
  assert.equal(t[0], 'node', 'test script starts with node');
  assert.equal(t[t.length - 1], GLOB, 'test script keeps the glob last');
  return t.slice(1, -1);
}

function run(flags, fixture) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // inherited from our own runner it would make the nested run a file child
  // runner.js FORCE_COLOR: node's runner sets FORCE_COLOR=1 in file children when a built-in reporter destination is a
  // color TTY; copied into the nested run it colors spec's lines and passed() stops matching. Pin plain text.
  delete env.FORCE_COLOR; env.NO_COLOR = '1';
  const r = capSync(process.execPath, [...flags, FIX + fixture], { cwd: ROOT, env, encoding: 'utf8' }, 60000, `nested node --test ${fixture}`);
  assert.equal(r.error, undefined, 'nested node --test spawned and finished');   // backstop: capSync already throws on r.error
  return { status: r.status, out: r.stdout, err: r.stderr, died: (r.stdout + r.stderr).split('\n').filter((l) => l.startsWith('FILE DIED ')) };
}

function passed(out, name) {
  return out.split('\n').some((l) => l.trimStart().startsWith(PASS + name + ' ('));
}

test('T2: package.json "test" keeps spec on stdout, adds the death reporter on stderr, keeps the glob', () => {
  assert.ok(SCRIPT.includes('--test-reporter=spec --test-reporter-destination=stdout'), SCRIPT);
  assert.ok(SCRIPT.includes(DEATH), SCRIPT);
  npmTestFlags();
});

test('SIGTERM row: exactly one FILE DIED line with signal=SIGTERM, on stderr; spec names the third test as passed', () => {
  const r = run(npmTestFlags(), 'sigterm.fixture.mjs');
  assert.equal(r.status, 1, 'the run fails');
  assert.equal(r.died.length, 1, 'one FILE DIED line:\n' + r.err);
  assert.match(r.died[0], /^FILE DIED test\/fixtures\/death\/sigterm\.fixture\.mjs exitCode=null signal=SIGTERM after=\d+ms$/);
  assert.ok(r.err.includes(r.died[0]), 'the line is on stderr');
  assert.ok(!r.out.includes('FILE DIED'), 'stdout (spec) has no FILE DIED line');
  assert.ok(passed(r.out, 'three-sync-pass'), 'third test reported passed before the death:\n' + r.out);
});

test('exit-code row: process.exit(3) -> exactly one FILE DIED line with exitCode=3 signal=null', () => {
  const r = run(npmTestFlags(), 'exit3.fixture.mjs');
  assert.equal(r.status, 1, 'the run fails');
  assert.equal(r.died.length, 1, 'one FILE DIED line:\n' + r.err);
  assert.match(r.died[0], /^FILE DIED test\/fixtures\/death\/exit3\.fixture\.mjs exitCode=3 signal=null after=\d+ms$/);
  assert.ok(passed(r.out, 'three-sync-pass'), 'third test reported passed before the exit:\n' + r.out);
});

test('hidden-status row: a death after a failed subtest (node drops its file event) -> one FILE DIED line, status unknown', { skip: HIDDEN_SKIP }, () => {
  const r = run(npmTestFlags(), 'fail-then-term.fixture.mjs');
  assert.equal(r.status, 1, 'the run fails');
  assert.equal(r.died.length, 1, 'one FILE DIED line:\n' + r.err);
  assert.match(r.died[0], /^FILE DIED test\/fixtures\/death\/fail-then-term\.fixture\.mjs exitCode=unknown signal=unknown after=unknown /);
});

test('silent row: an ordinary failing subtest in a file that ends normally prints no FILE DIED line', () => {
  const r = run(npmTestFlags(), 'failing.fixture.mjs');
  assert.equal(r.status, 1, 'the run fails (x-fails)');
  assert.ok(r.out.includes('x-fails'), 'the failure is reported by spec');
  assert.ok(passed(r.out, 'four-ends'), 'the file ran to its end');
  assert.deepEqual(r.died, [], 'no FILE DIED line');
});

test('must-fail control: the same SIGTERM run with spec-only flags has no FILE DIED line', () => {
  const r = run(SPEC_ONLY, 'sigterm.fixture.mjs');
  assert.equal(r.status, 1, 'the run fails');
  assert.ok(r.out.includes("'test failed'"), 'spec prints only test failed');
  assert.deepEqual(r.died, [], 'spec alone cannot name the signal');
  assert.ok(!r.out.includes('SIGTERM') && !r.err.includes('SIGTERM'), 'nor does it mention it');
});

// B2: the flush hook must be in every await-free spawnSync file, and in every fixture (one exact line, imported)
const HOOK = 'beforeEach(() => new Promise((r) => setImmediate(r)));';
const SYNC_FILES = ['ext-audit.test.mjs', 'build.test.mjs', 'bytecode-budget.test.mjs', 'bytecode-budget-stage.test.mjs',
  'bytecode-budget-diff-boundary.test.mjs', 'inlining-budget-diff.test.mjs', 'death-signature.test.mjs',
  'ext-audit-alloc.test.mjs', 'deopt-diff-live.test.mjs', 'bytecode-budget-order.test.mjs', 'env-strip.test.mjs',
  'tracked.test.mjs', 'final-trap.test.mjs', 'judge-drain.test.mjs',
  // 1.2.0 (Q-B103-DEATHROW (a)): the two shape-diff files their owners declare await-free (0 `await`, b107 census)
  'shape-diff.test.mjs', 'shape-diff-live.test.mjs',
  // the heap-count-diff minor: the two files that tool's owners declare await-free (0 `await`)
  'heap-count-diff-cli.test.mjs', 'heap-count-diff-counter.test.mjs',
  // ir-diff (G2b B5): its three await-free files. Not ir-diff-docs.test.mjs: it has no hook line by design (A-DOCPIN)
  'ir-diff-cli.test.mjs', 'ir-diff-key.test.mjs', 'ir-diff-live.test.mjs'];
const SD_FILES = ['shape-diff.test.mjs', 'shape-diff-live.test.mjs'];
const HCD_FILES = ['heap-count-diff-cli.test.mjs', 'heap-count-diff-counter.test.mjs'];
const IR_FILES = ['ir-diff-cli.test.mjs', 'ir-diff-key.test.mjs', 'ir-diff-live.test.mjs'];

// one file's check: the hook line exactly once, beforeEach imported from node:test
function hookCheck(f, src) {
  assert.equal(src.split('\n').filter((l) => l === HOOK).length, 1, f + ': the hook line exactly once');
  assert.match(src, /^import \{ [^}]*\bbeforeEach\b[^}]* \} from 'node:test';$/m, f + ': beforeEach imported from node:test');
}

test('hook row: every all-sync test file and every death fixture has the beforeEach flush hook exactly once', () => {
  assert.equal(SYNC_FILES.length, 21, 'SYNC_FILES: 14 + the 2 shape-diff files + the 2 heap-count-diff files + the 3 ir-diff files');
  const files = SYNC_FILES.map((f) => 'test/' + f).concat(readdirSync(join(ROOT, FIX)).sort().map((f) => FIX + f));
  assert.ok(files.length >= SYNC_FILES.length + 4, 'fixtures listed: ' + files.join(' '));
  for (const f of files) hookCheck(f, readFileSync(join(ROOT, f), 'utf8'));
});

// the control's body, shared by the shape-diff, heap-count-diff and ir-diff rows: each file with its hook line stripped
function stripControl(files, want) {
  assert.equal(files.length, want, `stripControl: ${want} files`);
  for (const f of files) {
    assert.ok(SYNC_FILES.includes(f), f + ' is in SYNC_FILES');
    const src = readFileSync(join(ROOT, 'test', f), 'utf8');
    const lines = src.split('\n');
    assert.equal(lines.filter((l) => l === HOOK).length, 1, f + ': the live file holds the hook line once (the strip anchor)');
    const stripped = lines.filter((l) => l !== HOOK).join('\n');
    assert.equal(stripped.length, src.length - HOOK.length - 1, f + ': exactly the hook line and its newline removed');
    assert.throws(() => hookCheck('test/' + f, stripped), (e) => e instanceof assert.AssertionError && /: the hook line exactly once/.test(e.message));
  }
}

test('hook row control: each shape-diff file with its hook line stripped (a private in-memory copy) fails the check /exactly once/', () => {
  stripControl(SD_FILES, 2);
});

test('hook row control: each heap-count-diff file with its hook line stripped (a private in-memory copy) fails the check /exactly once/', () => {
  stripControl(HCD_FILES, 2);
});

test('hook row control: each ir-diff file with its hook line stripped (a private in-memory copy) fails the check /exactly once/', () => {
  stripControl(IR_FILES, 3);
});
