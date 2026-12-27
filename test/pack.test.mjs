// test/pack.test.mjs -- the publish shape of @zakkster/lite-utils (b76 Phase 6, PLAN-b76-p6.md ASSERTIONS A1-A6; rulings
// Q-P6-BIN, Q-P6-REPO, Q-P6-PRIVATE, Q-P6-KEYWORDS (a)). Oracle: the plan's lists, not the package.json under test.
//   A1 `npm pack --dry-run --json` in a private decoy copy lists exactly the 17 shipped paths (SPEC-alloc-per-op G3
//      TASK 6: the root alloc-per-op.mjs ships, src/ never does).
//      Its json: npm <= 11 an array of one, npm 12 an object keyed by the package name (npm/cli PR 9247; Q-B78-PACK).
//   A2 package.json fields (no "private", bin, description, repository / homepage / bugs, engines, license, author,
//      keywords) and `npm pkg fix` leaves it byte-identical.
//   A3 an offline tarball install gives twelve node_modules/.bin commands; each `-h` exits 2 and its stdout line 1
//      starts with its bin target and ` -- ` (e.g. `alloc-per-op.mjs -- `). The installed `suite-run`, run with no
//      --tools on a one-pair package with a fake --node, gets past its tools check and spawns the shipped deopt-diff.sh
//      (Q-LR6P-BINTOOLS (a): the default --tools is the physical directory of the script, not node_modules/.bin).
//   A4 README.md, llms.txt, CHANGELOG.md: ASCII except U+00D7 / U+00B5, no tool-call tag substring.
//   A5 README.md and llms.txt each hold the LEDGER #124 sentence verbatim, exactly once.
//   A6 no shipped bash root holds an @include marker or a source / `.` of a lib/ file (a root never sources at run time).
//   A6b every shipped .mjs root: line 1 `#!/usr/bin/env node`, the A4 byte / tag rules, every literal module specifier
//      (static import, export-from, literal `import('...')`) starts `node:`, and no `createRequire` token (zero deps).
//   A7 ci.yml and nightly.yml each hold exactly one `<interp> <target> --self-test` step per WANT_BIN target, named
//      `<bin> --self-test`, the interpreter set by the extension (.sh bash, .mjs node). Pure regex, no spawn. No job
//      has an if: or a continue-on-error:, but for one line `if: ${{ always() }}` in the job `verdict` of nightly.yml.
//   A7v (Q-W1223-NORUNNER (a)) nightly.yml: `verdict` is one job, the last one, with `needs: test` and that if: line.
//      The history rows do not call it (the old files have no such job). No spawn.
//   A7m (C-MAWK A8, A32) ci.yml and nightly.yml each hold one `import-audit rows (mawk first)` step right after npm
//      test: the exact `if:`, a run: body byte-identical in both, `export IA_TEST_AWK_DIR` and the test -f loop
//      present, its fs=(...) == FILES of test/import-audit-rows.mjs + test/import-audit-awk-units.test.mjs, node --test
//      fed "${fs[@]}" after the export, and `PATH="$d:$PATH" bash import-audit.sh --self-test` exactly once, after the
//      node --test command's last line (C-MAWK A28). No spawn.
//   A8 (Q-S26-RCTOKEN (a); s26 TASK 3) research-capture.yml: no line outside a comment matches /ia-|import-audit|Q-IA-/
//      (a substring match: an in-word `ia-` such as `media-` is flagged too, fail closed), and the comment lines that
//      match are exactly the one allowlisted line, pinned by its full text (not its line number). No spawn.
//   A9 (C-TIMEOUT A31 <- Q-S20-CITIME (a); s26 B2 TASK 4) ci.yml and nightly.yml each hold exactly one timeout-minutes
//      line, at the job level (indent 4), reading `${{ matrix.os == 'macos-latest' && 240 || 180 }}`. No spawn.
// Must-fail controls: A1 / A2 / A3 run the 861f3d3 package.json (private, no files[], no bin) and must see the old shape
// (history rows: SKIP locally when the commit is unreachable, FAIL under CI=true, law 9). A2 also plants a "./" bin path
// that npm pkg fix rewrites, and reads the 4ba780b package.json (the 1.2.1 release: no code-size-diff bin and files[]
// entry; csd-130g G3) as a history row. A4 / A5 / A6 run their checker on planted copies (U+2014, a tag, a doubled or missing
// sentence, an include line, a source line) that must be flagged. A6b plants 8 defects (1 finding each) plus 2 clean
// controls; A7 reads the 694800e ci.yml (no alloc-per-op, code-size-diff, heap-count-diff, import-audit,
// ir-diff, shape-diff or suite-run step), the 37efd97 ci.yml (the 1.1.2 release: no code-size-diff, heap-count-diff,
// import-audit, ir-diff, shape-diff or suite-run step; b105 G-X B1 TASK 2) and the 4ba780b ci.yml (the 1.2.1 release: no
// code-size-diff, heap-count-diff, import-audit, ir-diff or suite-run step; csd-130g G3) as history rows like the above,
// and plants a `bash` interpreter for the .mjs, a duplicated step, a renamed step, a removed step, a run line with no
// name line, a key after run: and a job-level if:; and, on the live nightly.yml, `if: ${{ always() }}` on `test`,
// that line doubled or `if: false` on `verdict`, a continue-on-error on either job, and a `verdict` job in ci.yml:
// 1 finding each. A7v plants no `verdict`, no needs, no if: and a job after it: 1 finding each.
// The f2d04b7 rows (A7_IA_SHA, the 1.3.2 release, the last before
// import-audit; ia-140 G5) are history rows too: A1 packs WANT_FILES minus heap-count-diff.sh, import-audit.sh, ir-diff.sh
// and suite-run.sh, A2 flags exactly bin / files / description (its version finding filtered out, so no release moves the
// row), A3 installs exactly the old 8 .bin entries, and A7 flags its ci.yml and its nightly.yml each for exactly the
// missing heap-count-diff, import-audit, ir-diff and suite-run steps. The 2592dfd rows (A7_SR_SHA, the 1.4.3 release,
// the last before suite-run was packaged; PLAN-G2 B2) are history rows too: A1 packs WANT_FILES minus
// heap-count-diff.sh, ir-diff.sh and suite-run.sh, A2 flags exactly bin / files / description (version filtered out the same way),
// A3 installs exactly the old 9 .bin entries, and A7 flags its ci.yml and its nightly.yml each for exactly the missing
// heap-count-diff, ir-diff and suite-run steps. The A7_HCD_SHA rows (the last release before heap-count-diff; the commit is
// named in that const only) are history rows too: A1 packs WANT_FILES minus heap-count-diff.sh and ir-diff.sh, A2 flags exactly bin /
// files / description (version filtered out the same way), A3 installs exactly the old 10 .bin entries, and A7 flags
// its ci.yml and its nightly.yml each for exactly the missing heap-count-diff and ir-diff steps. The A7_IR_SHA rows (a commit
// of origin/main that packs heap-count-diff and not ir-diff) are the same for ir-diff alone: A1 packs WANT_FILES minus
// ir-diff.sh, A2 flags bin / files / description, A3 installs the old 11 .bin entries, A7 flags both workflows for
// exactly the missing ir-diff step. The rows "A7_HCD_SHA is filled" and "A7_IR_SHA is filled"
// fail everywhere, locally too, while their const holds no commit id: a forgotten landing step is not a shallow clone.
// The 5434177 row (A3_BT_SHA: its root
// suite-run.sh is the pre-fix build, full sha256 asserted) is a history row too: A3 installs that root the same way
// and its default --tools run is refused before any spawn, `no deopt-diff.sh (a regular file) under <.bin>`.
// A7m plants, on the live workflow text, a nightly-only body drift, a file dropped from fs=(...), `!= '24'`, a missing
// export line, the export moved after node --test, the step moved before npm test, the self-test line dropped, the
// awk-unit file dropped from fs=(...) and the self-test line moved before node --test: each flagged by name.
// A8 reads the 5c3efa4 research-capture.yml (the ia lanes before their retirement) as a history row: exactly 30
// non-comment findings and 18 comment findings. It plants, on the live text, a `run: bash import-audit.sh` line, a
// second comment mention, the allowlisted line edited by one character, the allowlisted line with its token removed,
// a `media-` word, the allowlisted line duplicated, the allowlisted line indented and a trailing `# import-audit`
// comment on a run: line: 1 finding each.
// A9 reads the f2d04b7 ci.yml and nightly.yml (`timeout-minutes: 180`) as a history row (exactly 1 finding per file)
// and plants, per live file, 240 -> 200, `|| 180` -> `|| 240`, the line duplicated, the line removed and the line at
// indent 6 (step level): 1 finding each.
// npm runs as `process.execPath <npm-cli.js>`, never through PATH; no npm-cli.js = SKIP locally, FAIL under CI=true.
// npm() asserts NPM before the spawn, so CI=true with no npm-cli.js fails by name, not as a TypeError (b96 U4, G-C TASK 7b).
// The child env drops every npm_* key and NODE, sets NODE_V8_COVERAGE undefined (a delete is not a strip), strips the git /
// editor steering keys, and points npm at a private cache, an empty userconfig and a dead registry (offline only); it sets
// NODE_DISABLE_COMPILE_CACHE=1 and a private TMPDIR, so npm 11+ (lib/cli.js calls module.enableCompileCache()) leaves no
// node-compile-cache dir in the shared os.tmpdir() (G-C TASK 7c; row "A1 compile cache").
// pkgProblems pins files[] to the 16-entry FILES_FIELD (the 17 packed paths minus package.json, which npm always
// packs).
// Every temp dir is `pack-*` under os.tmpdir(), removed in after(). Every spawn goes through capSync (S5 census).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { FILES } from './import-audit-rows.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, rmSync, existsSync, realpathSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

// Every row is synchronous spawnSync, which buffers each report until the event loop turns: yield once BEFORE each test
// so the previous test's report flushes (build.test.mjs:17, b27 u2-instr).
beforeEach(() => new Promise((r) => setImmediate(r)));

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const OLD_SHA = '861f3d3';
const CI_STRICT = process.env.CI === 'true';
const histSkip = (have) => (have === true || CI_STRICT ? false : have);
const NPM_CAP = 90000;   // TASK 0e: pack 0.16-0.31 s, install 0.16 s wall (evidence/b76-p6); cap <= 120 s
const H_CAP = 30000;     // TASK 0e: each -h 0.18-0.29 s wall
const SR_CAP = 60000;    // lr7 P probe-1: one .bin/suite-run run (refused, or one tool spawned) 1 s wall; cap <= 120 s

const ROOTS = ['allocation-diff.sh', 'bytecode-budget.sh', 'code-size-diff.sh', 'deopt-diff.sh',
    'heap-count-diff.sh', 'ic-diff.sh', 'import-audit.sh', 'inlining-budget-diff.sh', 'ir-diff.sh',
    'shape-diff.sh', 'suite-run.sh'];
const MJS_ROOTS = ['alloc-per-op.mjs'];   // G3 TASK 6: the node roots build.sh copies verbatim from src/ (build.test MJS)
const DOCS = ['README.md', 'LICENSE', 'CHANGELOG.md', 'llms.txt'];
const WANT_FILES = ['CHANGELOG.md', 'LICENSE', 'README.md', 'alloc-per-op.mjs', 'allocation-diff.sh', 'bytecode-budget.sh',
    'code-size-diff.sh', 'deopt-diff.sh', 'heap-count-diff.sh', 'ic-diff.sh', 'import-audit.sh',
    'inlining-budget-diff.sh', 'ir-diff.sh', 'llms.txt', 'package.json', 'shape-diff.sh', 'suite-run.sh'];
// package.json files[] exactly (G-C TASK 7a): WANT_FILES minus package.json, in the package.json order. A1 alone cannot
// see an entry dropped from files[] when npm packs that file anyway: npm auto-includes every bin target (ic-diff.sh, ...)
// and README.md (plus package.json and LICENSE), so A1 stays green on such a package.json; this pin is the gate for them.
const FILES_FIELD = ['alloc-per-op.mjs', 'allocation-diff.sh', 'bytecode-budget.sh', 'code-size-diff.sh', 'deopt-diff.sh',
    'heap-count-diff.sh', 'ic-diff.sh', 'import-audit.sh', 'inlining-budget-diff.sh', 'ir-diff.sh',
    'shape-diff.sh', 'suite-run.sh', 'README.md', 'LICENSE', 'CHANGELOG.md', 'llms.txt'];
const DECOYS = ['stray.sh', '.handoff/x', 'audit/x', 'src/x.sh', 'lib/x.sh', 'test/x.mjs', 'build.sh', 'LEDGER.md', 'ROADMAP.md',
    'src/alloc-per-op.mjs', 'stray.mjs', 'research/alloc-probe/x.mjs', 'mocks/run.mjs'];
const WANT_BIN = {
    'alloc-per-op': 'alloc-per-op.mjs', 'allocation-diff': 'allocation-diff.sh', 'bytecode-budget': 'bytecode-budget.sh',
    'code-size-diff': 'code-size-diff.sh', 'deopt-diff': 'deopt-diff.sh', 'heap-count-diff': 'heap-count-diff.sh',
    'ic-diff': 'ic-diff.sh', 'import-audit': 'import-audit.sh', 'inlining-budget-diff': 'inlining-budget-diff.sh',
    'ir-diff': 'ir-diff.sh', 'shape-diff': 'shape-diff.sh', 'suite-run': 'suite-run.sh',
};
const A7_SHA = '694800e';   // the last commit whose ci.yml has no alloc-per-op step (A7 history must-fail)
const A7_SD_SHA = '37efd97';   // 1.1.2, the last release before shape-diff: its ci.yml has no shape-diff step (b105 G-X B1)
const A7_CSD_SHA = '4ba780b';   // 1.2.1, the last release before code-size-diff: no code-size-diff step / bin / files entry (csd-130g G3)
const A7_IA_SHA = 'f2d04b7';   // 1.3.2, the last release before import-audit: no import-audit step / bin / files entry
// 1.4.3, the last release before suite-run was packaged: its tree has the root, no suite-run step / bin / files entry
const A7_SR_SHA = '2592dfd';
// The last release before heap-count-diff: no heap-count-diff step / bin / files entry
const A7_HCD_SHA = '0266bb3';   // LANDING-PIN: the release commit just before heap-count-diff (reachable from origin/main)
// Before ir-diff: heap-count-diff is packaged, no ir-diff step / bin / files entry
const A7_IR_SHA = '8ae775b';   // LANDING-PIN: the last release commit before ir-diff, once there is one (reachable from origin/main)
// A commit whose root suite-run.sh is the pre-fix build (sha256/8 d3a94ba7: default --tools = the logical directory of
// $0, so a run through an npm bin link looks for the tools in node_modules/.bin; Q-LR6P-BINTOOLS (a) fixed the root
// in ea94182). Reachable: pushed, an ancestor of origin/main. The last commit with that root is f68822a, an ancestor
// too; 5434177 is the one pinned. A3_BT_ROOT = the full sha256 of its suite-run.sh blob: the A3 RED default --tools
// row asserts it before packing, so that row can never silently run a fixed root.
const A3_BT_SHA = '5434177';
const A3_BT_ROOT = 'd3a94ba7270264470809859ef6811c827c0b99e7854a84e07a56791e6fbc665f';
const DESC = 'Standalone V8-diagnostic CLIs (eleven bash scripts, one node tool) with fail-closed verdicts';
const REPO = 'git+https://github.com/PeshoVurtoleta/lite-utils.git';
const HOME = 'https://github.com/PeshoVurtoleta/lite-utils#readme';
const BUGS = 'https://github.com/PeshoVurtoleta/lite-utils/issues';
const S124 = 'an inherited SHELLOPTS=noexec runs nothing and exits 0; callers must require the VERDICT line, not only the exit code';
// tool-call tag substrings, built from parts so this file never holds one
const TAGS = ['<' + 'function_calls', '</' + 'function_calls', '<' + 'invoke', '</' + 'invoke', '<' + 'parameter name=',
    '</' + 'parameter>', 'antml' + ':'];

// ---- npm-cli.js: $npm_execpath under npm, else the npm bundled beside this node (official layout, then Homebrew's) ----
function findNpm() {
    const cands = [];
    const ep = process.env.npm_execpath;
    if (ep && basename(ep) === 'npm-cli.js') cands.push(ep);
    const nd = dirname(realpathSync(process.execPath));
    cands.push(join(nd, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'));
    cands.push(join(nd, '..', 'libexec', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'));
    return cands.find((p) => existsSync(p)) || null;
}
const NPM = findNpm();
const NPMSKIP = skip || (NPM !== null || CI_STRICT ? false : 'npm-cli.js not found beside this node (and no $npm_execpath)');

let TOP = null;
let seq = 0;
function mkTop() { if (TOP === null) TOP = realpathSync(mkdtempSync(join(tmpdir(), 'pack-'))); return TOP; }
function mk(name) { const d = join(mkTop(), `${name}-${++seq}`); mkdirSync(d, { recursive: true }); return d; }
before(() => { mkTop(); });
after(() => { if (TOP !== null) rmSync(TOP, { recursive: true, force: true }); TOP = null; });

// git child env: no inherited git steering, no global config, no editor
function gitEnv() {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_')) delete e[k];
    for (const k of ['NODE', 'NODE_OPTIONS', 'EDITOR', 'VISUAL']) delete e[k];
    e.GIT_CONFIG_GLOBAL = '/dev/null';
    e.GIT_CONFIG_NOSYSTEM = '1';
    e.NODE_V8_COVERAGE = undefined;
    return e;
}
// npm child env (TASK 0a): every npm_* key and NODE dropped (npm exports NODE to its children), coverage undefined,
// editors stripped, a private cache, an empty userconfig, no update notifier, a dead registry
function npmEnv() {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (/^npm_/i.test(k)) delete e[k];
    for (const k of ['NODE', 'NODE_OPTIONS', 'GIT_EDITOR', 'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL']) delete e[k];
    e.NODE_V8_COVERAGE = undefined;
    const d = mk('npmhome');
    writeFileSync(join(d, 'npmrc'), '');
    e.npm_config_cache = join(d, 'cache');
    e.npm_config_userconfig = join(d, 'npmrc');
    e.npm_config_update_notifier = 'false';
    e.npm_config_registry = 'http://127.0.0.1:9';
    // G-C TASK 7c: no compile cache, and a private TMPDIR (removed with TOP), so nothing lands in the shared os.tmpdir()
    e.NODE_DISABLE_COMPILE_CACHE = '1';
    e.TMPDIR = join(d, 'tmp');
    mkdirSync(e.TMPDIR);
    return e;
}
// r.tmpdir = the child's private TMPDIR
function npm(args, cwd, what) {
    assert.ok(NPM, `${what}: npm-cli.js not found beside this node (and no $npm_execpath); under CI=true this is a failure, not a skip`);
    const env = npmEnv();
    const r = capSync(process.execPath, [NPM, ...args], { cwd, encoding: 'utf8', env, maxBuffer: 1 << 26 }, NPM_CAP, what);
    r.tmpdir = env.TMPDIR;
    return r;
}
// every entry (files and dirs, recursive) under <tmp>/node-compile-cache; an absent dir is 0
function compileCacheEntries(tmp) {
    const c = join(tmp, 'node-compile-cache');
    return existsSync(c) ? readdirSync(c, { recursive: true }).length : 0;
}

// ---- the 861f3d3 package.json (history pin) ----
const haveOld = skip ? skip : (capSync('git', ['cat-file', '-e', `${OLD_SHA}^{commit}`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git cat-file').status === 0
    ? true : `commit ${OLD_SHA} not available (shallow clone?)`);
const OLDSKIP = skip || histSkip(haveOld);
let OLD_PKG = null;
function oldPkg() {
    if (OLD_PKG === null) {
        const g = capSync('git', ['show', `${OLD_SHA}:package.json`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git show');
        assert.equal(g.status, 0, `git show ${OLD_SHA}:package.json failed (CI_STRICT: an unreachable pin is a failure): ${g.stderr}`);
        OLD_PKG = g.stdout;
    }
    return OLD_PKG;
}
// ---- the f2d04b7 (1.3.2) files (A7_IA_SHA history pin; read by the A1 / A2 / A3 / A7 RED rows) ----
const haveA7IA = capSync('git', ['cat-file', '-e', `${A7_IA_SHA}^{commit}`],
    { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git cat-file A7 IA').status === 0
    ? true : `commit ${A7_IA_SHA} not available (shallow clone?)`;
function iaShow(file) {
    const g = capSync('git', ['show', `${A7_IA_SHA}:${file}`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000,
        `git show A7 IA ${file}`);
    assert.equal(g.status, 0,
        `git show ${A7_IA_SHA}:${file} failed (CI_STRICT: an unreachable pin is a failure): ${g.stderr}`);
    return g.stdout;
}
// ---- the 2592dfd (1.4.3) files (A7_SR_SHA history pin; read by the A1 / A2 / A3 / A7 RED rows) ----
const haveA7SR = capSync('git', ['cat-file', '-e', `${A7_SR_SHA}^{commit}`],
    { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git cat-file A7 SR').status === 0
    ? true : `commit ${A7_SR_SHA} not available (shallow clone?)`;
function srShow(file) {
    const g = capSync('git', ['show', `${A7_SR_SHA}:${file}`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000,
        `git show A7 SR ${file}`);
    assert.equal(g.status, 0,
        `git show ${A7_SR_SHA}:${file} failed (CI_STRICT: an unreachable pin is a failure): ${g.stderr}`);
    return g.stdout;
}
// ---- the A7_HCD_SHA files (history pin; read by the A1 / A2 / A3 / A7 RED rows) ----
const haveA7HCD = capSync('git', ['cat-file', '-e', `${A7_HCD_SHA}^{commit}`],
    { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git cat-file A7 HCD').status === 0
    ? true : `commit ${A7_HCD_SHA} not available (shallow clone?)`;
function hcdShow(file) {
    const g = capSync('git', ['show', `${A7_HCD_SHA}:${file}`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000,
        `git show A7 HCD ${file}`);
    assert.equal(g.status, 0,
        `git show ${A7_HCD_SHA}:${file} failed (CI_STRICT: an unreachable pin is a failure): ${g.stderr}`);
    return g.stdout;
}
// ---- the A7_IR_SHA files (history pin; read by the A1 / A2 / A3 / A7 RED rows) ----
const haveA7IR = capSync('git', ['cat-file', '-e', `${A7_IR_SHA}^{commit}`],
    { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git cat-file A7 IR').status === 0
    ? true : `commit ${A7_IR_SHA} not available (shallow clone?)`;
function irShow(file) {
    const g = capSync('git', ['show', `${A7_IR_SHA}:${file}`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000,
        `git show A7 IR ${file}`);
    assert.equal(g.status, 0,
        `git show ${A7_IR_SHA}:${file} failed (CI_STRICT: an unreachable pin is a failure): ${g.stderr}`);
    return g.stdout;
}
// ---- the 5434177 root suite-run.sh (A3_BT_SHA history pin; read by the A3 RED default --tools row) ----
const haveA3BT = capSync('git', ['cat-file', '-e', `${A3_BT_SHA}^{commit}`],
    { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git cat-file A3 BT').status === 0
    ? true : `commit ${A3_BT_SHA} not available (shallow clone?)`;
function btShow(file) {
    const g = capSync('git', ['show', `${A3_BT_SHA}:${file}`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000,
        `git show A3 BT ${file}`);
    assert.equal(g.status, 0,
        `git show ${A3_BT_SHA}:${file} failed (CI_STRICT: an unreachable pin is a failure): ${g.stderr}`);
    return g.stdout;
}

// a private copy holding only what pack needs plus the decoys; never test/fixtures, never .gitignore (files[] alone must
// keep .handoff/ and audit/ out)
function decoyCopy(pkgText) {
    const d = mk('copy');
    for (const f of [...ROOTS, ...MJS_ROOTS, ...DOCS]) {
        assert.ok(existsSync(join(ROOT, f)), `live ${f} is missing: it ships`);
        cpSync(join(ROOT, f), join(d, f));
    }
    for (const f of DECOYS) { mkdirSync(dirname(join(d, f)), { recursive: true }); writeFileSync(join(d, f), 'decoy\n'); }
    writeFileSync(join(d, 'package.json'), pkgText);
    return d;
}
// pure (Q-B78-PACK): the sorted path list of a `npm pack --json` result in exactly one of two shapes: (i) an array of
// exactly one entry whose name is `name` (npm <= 11); (ii) a plain object with exactly one own key, equal to `name`
// (the package.json under test, never the json), whose value's name is `name` too (npm 12). Either entry holds a
// files array of { path: string }.
// Anything else fails with a message naming the shape.
function packEntry(j, name, what) {
    assert.ok(typeof name === 'string' && name !== '', `${what}: expected package name ${JSON.stringify(name)}`);
    let e, shape;
    if (Array.isArray(j)) {
        shape = 'array shape (npm <= 11)';
        assert.ok(j.length === 1, `${what}: ${shape} must hold exactly one package, got ${j.length}`);
        e = j[0];
        assert.ok(e !== null && typeof e === 'object' && e.name === name, `${what}: ${shape}: the entry's name must be ${JSON.stringify(name)}, got ${JSON.stringify(e && e.name)}`);
    } else if (j !== null && typeof j === 'object' && Object.getPrototypeOf(j) === Object.prototype) {
        shape = 'keyed shape (npm 12)';
        const keys = Reflect.ownKeys(j).map(String);
        assert.ok(keys.length === 1 && keys[0] === name, `${what}: ${shape} must hold exactly one key ${JSON.stringify(name)}, got ${JSON.stringify(keys)}`);
        e = j[name];
        assert.ok(e !== null && typeof e === 'object' && e.name === name, `${what}: ${shape}: the entry's name must be ${JSON.stringify(name)}, got ${JSON.stringify(e && e.name)}`);
    } else {
        assert.fail(`${what}: neither the array shape (npm <= 11) nor the keyed shape (npm 12): ${j === null ? 'null' : typeof j}`);
    }
    assert.ok(e !== null && typeof e === 'object' && Array.isArray(e.files), `${what}: ${shape}: the entry has no files array`);
    for (const x of e.files) {
        assert.ok(x !== null && typeof x === 'object' && typeof x.path === 'string', `${what}: ${shape}: a files element without a string path: ${JSON.stringify(x)}`);
    }
    return e.files.map((x) => x.path).sort();
}
function dryRun(dir, what) {
    const name = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).name;   // the text decoyCopy wrote
    const r = npm(['pack', '--dry-run', '--json', '--ignore-scripts', '--offline'], dir, what);
    assert.equal(r.status, 0, `${what}: exit ${r.status}\n${r.stderr}`);
    return packEntry(JSON.parse(r.stdout), name, what);
}
// pack to a tgz, install it offline into a fresh dir; returns that dir's node_modules/.bin
function installTgz(dir, what) {
    const dest = mk('tgz');
    const p = npm(['pack', '--ignore-scripts', '--offline', '--pack-destination', dest], dir, `${what} npm pack`);
    assert.equal(p.status, 0, `${what} npm pack: exit ${p.status}\n${p.stderr}`);
    const tgz = readdirSync(dest).filter((f) => f.endsWith('.tgz'));
    assert.equal(tgz.length, 1, `${what}: one tarball, got ${tgz.join(' ')}`);
    const inst = mk('inst');
    const i = npm(['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', join(dest, tgz[0])], inst, `${what} npm install`);
    assert.equal(i.status, 0, `${what} npm install: exit ${i.status}\n${i.stderr}`);
    return join(inst, 'node_modules', '.bin');
}
// One default --tools run of an installed .bin/suite-run (Q-LR6P-BINTOOLS (a)). The package: one two-driver pair as
// the runner's own self-test builds it (st_pkg / st_pair: before.mjs, after.mjs, lite.conf tools=deopt-diff + fn=add).
// --node: a fake (a /bin/sh script that appends its arguments to <itself>.led and exits 97), never a real node.
// PATH: a directory holding only a second copy of that fake as `node`, then the inherited PATH -- a node looked up
// by name would be that copy (its ledger must stay absent); bash and the userland stay the host's. TMPDIR, the
// baseline root and the package are under mk(): nothing lands in os.tmpdir() or in the install.
const FAKE_NODE = '#!/bin/sh\nprintf \'%s\\n\' "$*" >>"$0.led"\nexit 97\n';
function srDefaultTools(bin, what) {
    const d = mk('sr');
    const pair = join(d, 'pkg', 'bench', 'lite', 'a');
    mkdirSync(pair, { recursive: true });
    writeFileSync(join(pair, 'before.mjs'), 'export default 1;\n');
    writeFileSync(join(pair, 'after.mjs'), 'export default 2;\n');
    writeFileSync(join(pair, 'lite.conf'), 'tools=deopt-diff\nfn=add\n');
    const fake = join(d, 'fake', 'node');
    const pathNode = join(d, 'pathnode', 'node');
    for (const f of [fake, pathNode]) {
        mkdirSync(dirname(f));
        writeFileSync(f, FAKE_NODE, { mode: 0o755 });
    }
    mkdirSync(join(d, 'tmp'));
    const env = { ...gitEnv(), PATH: `${dirname(pathNode)}:${process.env.PATH}`, TMPDIR: join(d, 'tmp') };
    const r = capSync(join(bin, 'suite-run'), ['--node', fake, '--baseline', join(d, 'base'), join(d, 'pkg')],
        { cwd: dirname(dirname(bin)), encoding: 'utf8', env }, SR_CAP, `${what}: .bin/suite-run`);
    r.led = `${fake}.led`;
    r.pathLed = `${pathNode}.led`;
    r.msg = `exit ${r.status} signal ${r.signal}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`;
    return r;
}

// ---- checkers (pure; the must-fail controls feed them planted inputs) ----
function pkgProblems(text) {
    const p = [];
    let o;
    try { o = JSON.parse(text); } catch (e) { return ['json: ' + e.message]; }
    if (text !== JSON.stringify(o, null, 2) + '\n') p.push('format: not 2-space JSON with one trailing newline');
    if (/[^\x00-\x7f]/.test(text)) p.push('ascii: a non-ASCII byte');
    if (Object.hasOwn(o, 'private')) p.push('private: present');
    try { assert.deepEqual(o.bin, WANT_BIN); } catch { p.push('bin: ' + JSON.stringify(o.bin)); }
    try { assert.deepEqual(o.files, FILES_FIELD); } catch { p.push('files: ' + JSON.stringify(o.files)); }
    if (o.description !== DESC) p.push('description: ' + JSON.stringify(o.description));
    if (!(o.repository && o.repository.type === 'git' && o.repository.url === REPO)) p.push('repository: ' + JSON.stringify(o.repository));
    if (o.homepage !== HOME) p.push('homepage: ' + JSON.stringify(o.homepage));
    if (!(o.bugs && o.bugs.url === BUGS)) p.push('bugs: ' + JSON.stringify(o.bugs));
    if (!(o.engines && o.engines.node === '>=22')) p.push('engines.node: ' + JSON.stringify(o.engines));
    if (o.license !== 'MIT') p.push('license: ' + JSON.stringify(o.license));
    if (!(typeof o.author === 'string' && o.author.startsWith('Zahary Shinikchiev'))) p.push('author: ' + JSON.stringify(o.author));
    if (!(Array.isArray(o.keywords) && o.keywords.length > 0)) p.push('keywords: ' + JSON.stringify(o.keywords));
    if (o.version !== '1.9.0') p.push('version: ' + JSON.stringify(o.version) + ' (the 1.9.0 release; 1.0.0 was Q-B78-VERSION)');
    return p;
}
// bytes > 0x7F other than U+00D7 (C3 97) / U+00B5 (C2 B5), one finding per UTF-8 sequence; and tool-call tag substrings
function docProblems(name, buf) {
    const p = [];
    for (let i = 0; i < buf.length; i++) {
        const b = buf[i];
        if (b < 0x80) continue;
        if ((b === 0xc3 && buf[i + 1] === 0x97) || (b === 0xc2 && buf[i + 1] === 0xb5)) { i++; continue; }
        p.push(`${name}: byte 0x${b.toString(16)} at offset ${i} (line ${buf.subarray(0, i).toString('latin1').split('\n').length})`);
        if (p.length >= 5) break;
        if (b >= 0xc0) while (i + 1 < buf.length && (buf[i + 1] & 0xc0) === 0x80) i++;   // one finding per UTF-8 sequence
    }
    const s = buf.toString('latin1');
    for (const t of TAGS) if (s.includes(t)) p.push(`${name}: tool-call tag substring ${JSON.stringify(t.replace('<', 'LT '))}`);
    return p;
}
function count124(text) { return text.split(S124).length - 1; }
const INC_RE = /@include/i;
const SRC_RE = /(?:^|[;&|({]|\bthen|\bdo|\belse)\s*(?:source|\.)\s+.*\blib\/[\w.-]+\.sh/;
function rootProblems(name, text) {
    const p = [];
    text.split('\n').forEach((l, i) => {
        if (INC_RE.test(l)) p.push(`${name}:${i + 1} include marker: ${l.slice(0, 80)}`);
        if (SRC_RE.test(l)) p.push(`${name}:${i + 1} sources a lib file: ${l.slice(0, 80)}`);
    });
    return p;
}
// A6b (pure): a shipped .mjs root imports only node: builtins. Literal specifiers only: `from '...'` (static import and
// export-from), a bare `import '...'`, and the first quoted literal argument of `import(` (whatever follows it);
// `import(p)` is not literal and is not judged. A matching literal in a comment or string is judged too (fail closed: reword it).
const MJS_SHEBANG = '#!/usr/bin/env node';
const SPEC_RES = [
    ['from', /\bfrom\s*(['"])([^'"\n]*)\1/g],
    ['import', /\bimport\s*(['"])([^'"\n]*)\1/g],
    ['import()', /\bimport\s*\(\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*(['"`])([^'"`\n]*)\1/g],
];
const lineAt = (s, i) => s.slice(0, i).split('\n').length;
function mjsProblems(name, buf) {
    const p = [];
    const s = buf.toString('utf8');
    const l1 = s.split('\n')[0];
    if (l1 !== MJS_SHEBANG) p.push(`${name}:1 line 1 is not ${MJS_SHEBANG}: ${l1.slice(0, 80)}`);
    p.push(...docProblems(name, buf));
    for (const [kind, re] of SPEC_RES) {
        for (const m of s.matchAll(re)) if (!m[2].startsWith('node:')) p.push(`${name}:${lineAt(s, m.index)} ${kind} specifier ${JSON.stringify(m[2])} is not node:`);
    }
    for (const m of s.matchAll(/\bcreateRequire\b/g)) p.push(`${name}:${lineAt(s, m.index)} createRequire token`);
    return p;
}
// A7 (pure regex, no spawn): every `run: <interp> <target> --self-test` line (exactly that, so the --fixtures steps are
// not self-test steps) with the `- name:` line right above it.
const STEP_RE = /^( *)- name: ([^\n]*)\n\1 {2}run: (\S+) (\S+) --self-test[ \t]*$/gm;
const RUN_RE = /^ +run: (\S+) (\S+) --self-test[ \t]*$/gm;
function selfTestSteps(yaml) {
    return [...yaml.matchAll(STEP_RE)].map((m) => ({ name: m[2], interp: m[3], target: m[4], line: lineAt(yaml, m.index) + 1 }));
}
// a workflow text -> its jobs in file order, { head, lines: [{ text, at }] }; at = the offset of the line. A job starts
// at any line of indent 2 below `jobs:`, so an unusual spelling still ends the job before it.
function jobsOf(yaml) {
    const jobs = [];
    let at = 0;
    let on = false;
    for (const text of yaml.split('\n')) {
        if (/^[^\s#]/.test(text)) on = text === 'jobs:';
        else if (on && /^ {2}[^\s#]/.test(text)) jobs.push({ head: text, lines: [] });
        else if (on && jobs.length > 0) jobs[jobs.length - 1].lines.push({ text, at });
        at += text.length + 1;
    }
    return jobs;
}
const VERDICT_HEAD = '  verdict:';
const VERDICT_IF = '    if: ${{ always() }}';
// the offset of the one allowed job-level if: line (nightly.yml, job `verdict`, its first such line), else -1
function allowedIfAt(file, yaml) {
    if (file !== WF[1]) return -1;
    const job = jobsOf(yaml).find((j) => j.head === VERDICT_HEAD);
    return job?.lines.find((l) => l.text === VERDICT_IF)?.at ?? -1;
}
function selfTestProblems(file, yaml) {
    const p = [];
    const steps = selfTestSteps(yaml);
    const runs = [...yaml.matchAll(RUN_RE)].length;
    if (runs !== steps.length) p.push(`${file}: ${runs} self-test run lines, ${steps.length} with a "- name:" line right above`);
    for (const m of yaml.matchAll(/^( *)run: \S+ \S+ --self-test[ \t]*\n(?:[ \t]*(?:#[^\n]*)?\n)*\1(?!run:|#)\S/gm)) p.push(`${file}:${lineAt(yaml, m.index)} a self-test step has a key after run:`);
    const okIf = allowedIfAt(file, yaml);
    for (const m of yaml.matchAll(/^ {4}(?:if|continue-on-error):/gm)) if (m.index !== okIf) p.push(`${file}:${lineAt(yaml, m.index)} a job-level ${m[0].trim()}`);
    for (const [bin, target] of Object.entries(WANT_BIN)) {
        const mine = steps.filter((s) => s.target === target);
        if (mine.length !== 1) { p.push(`${file}: ${target}: ${mine.length} self-test steps, want 1`); continue; }
        const want = target.endsWith('.mjs') ? 'node' : target.endsWith('.sh') ? 'bash' : '?';
        if (mine[0].interp !== want) p.push(`${file}:${mine[0].line} ${target}: interpreter ${mine[0].interp}, want ${want}`);
        if (mine[0].name !== `${bin} --self-test`) p.push(`${file}:${mine[0].line} ${target}: step name ${JSON.stringify(mine[0].name)}, want "${bin} --self-test"`);
    }
    const known = new Set(Object.values(WANT_BIN));
    for (const s of steps) if (!known.has(s.target)) p.push(`${file}:${s.line} self-test step for ${s.target}, not a WANT_BIN target`);
    return p;
}
const LIVE_PKG = () => readFileSync(join(ROOT, 'package.json'), 'utf8');

// ---- A1 ----
// packEntry canned rows (no npm spawn, so outside NPMSKIP; Q-B78-PACK). The keyed entry is a trimmed npm 12.2.2 sample.
const PN = '@zakkster/lite-utils';
const cFiles = () => [{ path: 'llms.txt', size: 11309, mode: 420 }, { path: 'LICENSE', size: 1099, mode: 420 }];
const cKeyed = () => ({ [PN]: { id: `${PN}@0.0.0`, name: PN, version: '0.0.0', size: 263302, unpackedSize: 834368,
    shasum: 'cbcc6e9d194b00855d0c5bf9123abb9a652d6d60', filename: 'zakkster-lite-utils-0.0.0.tgz', files: cFiles(), entryCount: 2, bundled: [] } });
const cArr = () => [{ id: `${PN}@0.0.0`, name: PN, version: '0.0.0', files: cFiles(), entryCount: 2, bundled: [] }];
test('packEntry canned: an array of one (npm <= 11) -> its sorted paths', () => {
    assert.deepEqual(packEntry(cArr(), PN, 'canned'), ['LICENSE', 'llms.txt']);
});
test('packEntry canned: an object keyed by the package name (npm 12) -> its sorted paths', () => {
    assert.deepEqual(packEntry(cKeyed(), PN, 'canned'), ['LICENSE', 'llms.txt']);
});
const keyedWith = (patch) => { const o = cKeyed(); patch(o[PN]); return o; };
for (const [label, json, re] of [
    ['an array of two', () => [...cArr(), ...cArr()], /array shape \(npm <= 11\) must hold exactly one package, got 2/],
    ['an empty array', () => [], /array shape \(npm <= 11\) must hold exactly one package, got 0/],
    ['an object with two keys', () => ({ ...cKeyed(), other: cKeyed()[PN] }), /keyed shape \(npm 12\) must hold exactly one key/],
    ['an object keyed by another name', () => ({ '@zakkster/lite-other': { ...cKeyed()[PN] } }), /keyed shape \(npm 12\) must hold exactly one key/],
    ['an array of one whose name differs', () => [{ ...cArr()[0], name: '@zakkster/lite-other' }], /array shape \(npm <= 11\): the entry's name must be/],
    ['a keyed value whose name differs', () => keyedWith((e) => { e.name = '@zakkster/lite-other'; }), /keyed shape \(npm 12\): the entry's name must be/],
    ['an entry with no files', () => keyedWith((e) => { delete e.files; }), /keyed shape \(npm 12\): the entry has no files array/],
    ['files not an array', () => [{ ...cArr()[0], files: { path: 'LICENSE' } }], /array shape \(npm <= 11\): the entry has no files array/],
    ['a file without a string path', () => keyedWith((e) => { e.files.push({ size: 1, mode: 420 }); }), /keyed shape \(npm 12\): a files element without a string path/],
    ['null', () => null, /neither the array shape \(npm <= 11\) nor the keyed shape \(npm 12\): null/],
    ['a string', () => 'x', /neither the array shape \(npm <= 11\) nor the keyed shape \(npm 12\): string/],
]) {
    test(`packEntry canned must-fail: ${label}`, () => {
        assert.throws(() => packEntry(json(), PN, 'canned'), re);
    });
}
// an unfilled pin would only SKIP the four history rows on a local run: this row fails it by name, never skips
test('A7_HCD_SHA is filled: the LANDING-PIN line holds a commit id, not its placeholder', () => {
    assert.match(A7_HCD_SHA, /^[0-9a-f]{7,40}$/,
        `A7_HCD_SHA is ${A7_HCD_SHA}: fill the LANDING-PIN line of test/pack.test.mjs with the last release commit `
        + 'before heap-count-diff (reachable from origin/main)');
});
test('A7_IR_SHA is filled: the LANDING-PIN line holds a commit id, not a placeholder', () => {
    assert.match(A7_IR_SHA, /^[0-9a-f]{7,40}$/,
        `A7_IR_SHA is ${A7_IR_SHA}: fill the LANDING-PIN line of test/pack.test.mjs with a commit of origin/main that `
        + 'packs heap-count-diff and not ir-diff');
});
test('A1 npm pack --dry-run --json lists exactly the 17 shipped paths; no decoy, src/, lib/, test/, research/, '
    + 'build.sh, LEDGER, ROADMAP, audit/, .handoff/', { skip: NPMSKIP }, () => {
    const files = dryRun(decoyCopy(LIVE_PKG()), 'A1 pack --dry-run');
    assert.deepEqual(files, WANT_FILES);
    for (const f of DECOYS) assert.ok(!files.includes(f), `decoy ${f} packed`);
});
test('A1 compile cache: the A1 dry run leaves 0 node-compile-cache entries in its private TMPDIR (NODE_DISABLE_COMPILE_CACHE=1)', { skip: NPMSKIP }, () => {
    const d = decoyCopy(LIVE_PKG());
    const r = npm(['pack', '--dry-run', '--json', '--ignore-scripts', '--offline'], d, 'A1 compile cache pack --dry-run');
    assert.equal(r.status, 0, `A1 compile cache: exit ${r.status}\n${r.stderr}`);
    assert.deepEqual(packEntry(JSON.parse(r.stdout), JSON.parse(LIVE_PKG()).name, 'A1 compile cache'), WANT_FILES);
    assert.ok(typeof r.tmpdir === 'string' && existsSync(r.tmpdir), `private TMPDIR ${r.tmpdir} missing`);
    assert.equal(compileCacheEntries(r.tmpdir), 0, `${r.tmpdir}/node-compile-cache holds entries: ${existsSync(join(r.tmpdir, 'node-compile-cache')) ? readdirSync(join(r.tmpdir, 'node-compile-cache'), { recursive: true }).slice(0, 5).join(' ') + ' ...' : ''}`);
});
test(`A1 RED (history): the ${OLD_SHA} package.json in the same decoy copy packs src/ and test/ entries`, { skip: NPMSKIP || OLDSKIP }, () => {
    const files = dryRun(decoyCopy(oldPkg()), 'A1 RED pack --dry-run');
    assert.notDeepEqual(files, WANT_FILES);
    assert.ok(files.includes('src/x.sh') && files.includes('test/x.mjs'), `old pack list: ${files.join(' ')}`);
});
test(`A1 RED (history): the ${A7_IA_SHA} package.json (1.3.2) packs exactly the 17 paths minus heap-count-diff.sh, `
    + 'import-audit.sh, ir-diff.sh and suite-run.sh', { skip: NPMSKIP || histSkip(haveA7IA) }, () => {
        const files = dryRun(decoyCopy(iaShow('package.json')), 'A1 RED IA pack --dry-run');
        assert.deepEqual(files, WANT_FILES.filter((f) => f !== 'heap-count-diff.sh' && f !== 'import-audit.sh'
            && f !== 'ir-diff.sh' && f !== 'suite-run.sh'));
        assert.equal(files.length, WANT_FILES.length - 4,
            'control anchor: WANT_FILES holds heap-count-diff.sh, import-audit.sh, ir-diff.sh and suite-run.sh once each');
    });
// the decoy copy holds the live suite-run.sh (ROOTS has it): the 1.4.3 package.json must not pack it
test(`A1 RED (history): the ${A7_SR_SHA} package.json (1.4.3) packs exactly the 17 paths minus heap-count-diff.sh, `
    + 'ir-diff.sh and suite-run.sh',
    { skip: NPMSKIP || histSkip(haveA7SR) }, () => {
        const files = dryRun(decoyCopy(srShow('package.json')), 'A1 RED SR pack --dry-run');
        assert.deepEqual(files, WANT_FILES.filter((f) => f !== 'heap-count-diff.sh' && f !== 'ir-diff.sh'
            && f !== 'suite-run.sh'));
        assert.equal(files.length, WANT_FILES.length - 3,
            'control anchor: WANT_FILES holds heap-count-diff.sh, ir-diff.sh and suite-run.sh once each');
    });
test(`A1 RED (history): the ${A7_HCD_SHA} package.json (the last release before heap-count-diff) packs exactly the 17 `
    + 'paths minus heap-count-diff.sh and ir-diff.sh', { skip: NPMSKIP || histSkip(haveA7HCD) }, () => {
        const files = dryRun(decoyCopy(hcdShow('package.json')), 'A1 RED HCD pack --dry-run');
        assert.deepEqual(files, WANT_FILES.filter((f) => f !== 'heap-count-diff.sh' && f !== 'ir-diff.sh'));
        assert.equal(files.length, WANT_FILES.length - 2,
            'control anchor: WANT_FILES holds heap-count-diff.sh and ir-diff.sh once each');
    });
// the decoy copy holds the live ir-diff.sh (ROOTS has it): a package.json without the entry must not pack it
test(`A1 RED (history): the ${A7_IR_SHA} package.json (before ir-diff) packs exactly the 17 paths minus ir-diff.sh`,
    { skip: NPMSKIP || histSkip(haveA7IR) }, () => {
        const files = dryRun(decoyCopy(irShow('package.json')), 'A1 RED IR pack --dry-run');
        assert.deepEqual(files, WANT_FILES.filter((f) => f !== 'ir-diff.sh'));
        assert.equal(files.length, WANT_FILES.length - 1, 'control anchor: WANT_FILES holds ir-diff.sh once');
    });

// ---- A2 ----
test('A2 package.json: no private; bin, repository, homepage, bugs, engines, license, author, keywords as ruled; npm pkg fix leaves it byte-identical', { skip: NPMSKIP }, () => {
    const text = LIVE_PKG();
    assert.deepEqual(pkgProblems(text), []);
    const d = mk('fix');
    writeFileSync(join(d, 'package.json'), text);
    const r = npm(['pkg', 'fix'], d, 'A2 npm pkg fix');
    assert.equal(r.status, 0, `npm pkg fix: exit ${r.status}\n${r.stderr}`);
    assert.equal(readFileSync(join(d, 'package.json'), 'utf8'), text, 'npm pkg fix rewrote package.json');
});
test('A2 controls: a planted "./" bin path is rewritten by npm pkg fix; a planted private key and a dropped bin are flagged', { skip: NPMSKIP }, () => {
    const o = JSON.parse(LIVE_PKG());
    o.bin['ic-diff'] = './ic-diff.sh';
    const planted = JSON.stringify(o, null, 2) + '\n';
    const d = mk('fixc');
    writeFileSync(join(d, 'package.json'), planted);
    const r = npm(['pkg', 'fix'], d, 'A2 control npm pkg fix');
    assert.equal(r.status, 0, `npm pkg fix: exit ${r.status}\n${r.stderr}`);
    assert.notEqual(readFileSync(join(d, 'package.json'), 'utf8'), planted, 'npm pkg fix left a "./" bin path alone: the byte-identical check has no teeth');
    const p = JSON.parse(LIVE_PKG());
    p.private = true;
    delete p.repository;
    assert.deepEqual(pkgProblems(JSON.stringify(p, null, 2) + '\n'), ['private: present', 'repository: undefined']);
    assert.deepEqual(pkgProblems(LIVE_PKG().replace(/\n$/, '')), ['format: not 2-space JSON with one trailing newline']);
    // G-C TASK 7a: files[] without ic-diff.sh (a bin target) or README.md still packs both (A1 green), so only the pin sees it
    for (const drop of ['ic-diff.sh', 'README.md']) {
        const q = JSON.parse(LIVE_PKG());
        q.files = q.files.filter((f) => f !== drop);
        assert.equal(q.files.length, FILES_FIELD.length - 1, `control anchor: live files[] holds ${drop} once`);
        assert.deepEqual(pkgProblems(JSON.stringify(q, null, 2) + '\n'), ['files: ' + JSON.stringify(q.files)], `files[] without ${drop}`);
    }
});
test(`A2 RED (history): the ${OLD_SHA} package.json is flagged (private true, no bin)`, { skip: OLDSKIP }, () => {
    const p = pkgProblems(oldPkg());
    assert.ok(p.includes('private: present'), p.join('\n'));
    assert.ok(p.includes('bin: undefined'), p.join('\n'));
});
// The 4ba780b pin (A7_CSD_SHA) is read here by A2 and below by A7: defined before both rows.
const haveA7CSD = capSync('git', ['cat-file', '-e', `${A7_CSD_SHA}^{commit}`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git cat-file A7 CSD').status === 0
    ? true : `commit ${A7_CSD_SHA} not available (shallow clone?)`;
test(`A2 RED (history): the ${A7_CSD_SHA} package.json (1.2.1) has no code-size-diff / heap-count-diff / `
    + 'import-audit / ir-diff / suite-run bin and files[] entry and the "six bash" description: exactly those three findings '
    + 'plus its 1.2.1 version',
    { skip: histSkip(haveA7CSD) }, () => {
    const g = capSync('git', ['show', `${A7_CSD_SHA}:package.json`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git show A2 CSD');
    assert.equal(g.status, 0, `git show ${A7_CSD_SHA}:package.json failed (CI_STRICT: an unreachable pin is a failure): ${g.stderr}`);
    assert.deepEqual(pkgProblems(g.stdout), [
        'bin: {"alloc-per-op":"alloc-per-op.mjs","allocation-diff":"allocation-diff.sh","bytecode-budget":"bytecode-budget.sh","deopt-diff":"deopt-diff.sh","ic-diff":"ic-diff.sh","inlining-budget-diff":"inlining-budget-diff.sh","shape-diff":"shape-diff.sh"}',
        'files: ["alloc-per-op.mjs","allocation-diff.sh","bytecode-budget.sh","deopt-diff.sh","ic-diff.sh","inlining-budget-diff.sh","shape-diff.sh","README.md","LICENSE","CHANGELOG.md","llms.txt"]',
        'description: "Standalone V8-diagnostic CLIs (six bash scripts, one node tool) with fail-closed verdicts"',
        'version: "1.2.1" (the 1.9.0 release; 1.0.0 was Q-B78-VERSION)',
    ]);
});
// version: findings filtered out, so no release edit ever moves this row
test(`A2 RED (history): the ${A7_IA_SHA} package.json (1.3.2) is flagged for exactly bin, files and description`,
    { skip: histSkip(haveA7IA) }, () => {
        const p = pkgProblems(iaShow('package.json')).filter((x) => !x.startsWith('version: '));
        assert.deepEqual(p, [
            'bin: {"alloc-per-op":"alloc-per-op.mjs","allocation-diff":"allocation-diff.sh",'
                + '"bytecode-budget":"bytecode-budget.sh","code-size-diff":"code-size-diff.sh",'
                + '"deopt-diff":"deopt-diff.sh","ic-diff":"ic-diff.sh",'
                + '"inlining-budget-diff":"inlining-budget-diff.sh","shape-diff":"shape-diff.sh"}',
            'files: ["alloc-per-op.mjs","allocation-diff.sh","bytecode-budget.sh","code-size-diff.sh","deopt-diff.sh",'
                + '"ic-diff.sh","inlining-budget-diff.sh","shape-diff.sh","README.md","LICENSE","CHANGELOG.md",'
                + '"llms.txt"]',
            'description: "Standalone V8-diagnostic CLIs (seven bash scripts, one node tool) '
                + 'with fail-closed verdicts"',
        ]);
    });
// version: findings filtered out here too (2592dfd is 1.4.3; the next release moves the version pin, not this row)
test(`A2 RED (history): the ${A7_SR_SHA} package.json (1.4.3) is flagged for exactly bin, files and description`,
    { skip: histSkip(haveA7SR) }, () => {
        const p = pkgProblems(srShow('package.json')).filter((x) => !x.startsWith('version: '));
        assert.deepEqual(p, [
            'bin: {"alloc-per-op":"alloc-per-op.mjs","allocation-diff":"allocation-diff.sh",'
                + '"bytecode-budget":"bytecode-budget.sh","code-size-diff":"code-size-diff.sh",'
                + '"deopt-diff":"deopt-diff.sh","ic-diff":"ic-diff.sh","import-audit":"import-audit.sh",'
                + '"inlining-budget-diff":"inlining-budget-diff.sh","shape-diff":"shape-diff.sh"}',
            'files: ["alloc-per-op.mjs","allocation-diff.sh","bytecode-budget.sh","code-size-diff.sh","deopt-diff.sh",'
                + '"ic-diff.sh","import-audit.sh","inlining-budget-diff.sh","shape-diff.sh","README.md","LICENSE",'
                + '"CHANGELOG.md","llms.txt"]',
            'description: "Standalone V8-diagnostic CLIs (eight bash scripts, one node tool) '
                + 'with fail-closed verdicts"',
        ]);
    });
// version: findings filtered out here too, so filling the pin or cutting a release never moves this row
test(`A2 RED (history): the ${A7_HCD_SHA} package.json (the last release before heap-count-diff) is flagged for `
    + 'exactly bin, files and description', { skip: histSkip(haveA7HCD) }, () => {
        const p = pkgProblems(hcdShow('package.json')).filter((x) => !x.startsWith('version: '));
        assert.deepEqual(p, [
            'bin: {"alloc-per-op":"alloc-per-op.mjs","allocation-diff":"allocation-diff.sh",'
                + '"bytecode-budget":"bytecode-budget.sh","code-size-diff":"code-size-diff.sh",'
                + '"deopt-diff":"deopt-diff.sh","ic-diff":"ic-diff.sh","import-audit":"import-audit.sh",'
                + '"inlining-budget-diff":"inlining-budget-diff.sh","shape-diff":"shape-diff.sh",'
                + '"suite-run":"suite-run.sh"}',
            'files: ["alloc-per-op.mjs","allocation-diff.sh","bytecode-budget.sh","code-size-diff.sh","deopt-diff.sh",'
                + '"ic-diff.sh","import-audit.sh","inlining-budget-diff.sh","shape-diff.sh","suite-run.sh","README.md",'
                + '"LICENSE","CHANGELOG.md","llms.txt"]',
            'description: "Standalone V8-diagnostic CLIs (nine bash scripts, one node tool) '
                + 'with fail-closed verdicts"',
        ]);
    });
// version: findings filtered out here too, as above
test(`A2 RED (history): the ${A7_IR_SHA} package.json (before ir-diff) is flagged for exactly bin, files and description`,
    { skip: histSkip(haveA7IR) }, () => {
        const p = pkgProblems(irShow('package.json')).filter((x) => !x.startsWith('version: '));
        assert.deepEqual(p, [
            'bin: {"alloc-per-op":"alloc-per-op.mjs","allocation-diff":"allocation-diff.sh",'
                + '"bytecode-budget":"bytecode-budget.sh","code-size-diff":"code-size-diff.sh",'
                + '"deopt-diff":"deopt-diff.sh","heap-count-diff":"heap-count-diff.sh","ic-diff":"ic-diff.sh",'
                + '"import-audit":"import-audit.sh","inlining-budget-diff":"inlining-budget-diff.sh",'
                + '"shape-diff":"shape-diff.sh","suite-run":"suite-run.sh"}',
            'files: ["alloc-per-op.mjs","allocation-diff.sh","bytecode-budget.sh","code-size-diff.sh","deopt-diff.sh",'
                + '"heap-count-diff.sh","ic-diff.sh","import-audit.sh","inlining-budget-diff.sh","shape-diff.sh",'
                + '"suite-run.sh","README.md","LICENSE","CHANGELOG.md","llms.txt"]',
            'description: "Standalone V8-diagnostic CLIs (ten bash scripts, one node tool) '
                + 'with fail-closed verdicts"',
        ]);
    });

// ---- A3 ----
test('A3 offline tarball install: node_modules/.bin/<name> -h exits 2 for all 12, stdout line 1 starts '
    + '"<bin target> -- "', { skip: NPMSKIP }, () => {
    const bin = installTgz(decoyCopy(LIVE_PKG()), 'A3');
    assert.deepEqual(readdirSync(bin).sort(), Object.keys(WANT_BIN).sort());
    const env = gitEnv();
    for (const name of Object.keys(WANT_BIN)) {
        const r = capSync(join(bin, name), ['-h'], { cwd: dirname(dirname(bin)), encoding: 'utf8', env }, H_CAP, `.bin/${name} -h`);
        assert.equal(r.status, 2, `${name} -h exit ${r.status} signal ${r.signal}\n${r.stderr}`);
        assert.ok(r.stdout.split('\n')[0].startsWith(`${WANT_BIN[name]} -- `), `${name} -h line 1: ${r.stdout.split('\n')[0]}`);
    }
});
test(`A3 RED (history): the ${OLD_SHA} package.json installs no .bin entry`, { skip: NPMSKIP || OLDSKIP }, () => {
    const bin = installTgz(decoyCopy(oldPkg()), 'A3 RED');
    const have = existsSync(bin) ? readdirSync(bin) : [];
    for (const name of Object.keys(WANT_BIN)) assert.ok(!have.includes(name), `old package installs .bin/${name}`);
});
test(`A3 RED (history): the ${A7_IA_SHA} package.json (1.3.2) installs exactly the old 8 .bin entries, no import-audit `
    + 'and no suite-run', { skip: NPMSKIP || histSkip(haveA7IA) }, () => {
        const bin = installTgz(decoyCopy(iaShow('package.json')), 'A3 RED IA');
        assert.deepEqual(readdirSync(bin).sort(), ['alloc-per-op', 'allocation-diff', 'bytecode-budget',
            'code-size-diff', 'deopt-diff', 'ic-diff', 'inlining-budget-diff', 'shape-diff']);
    });
test(`A3 RED (history): the ${A7_SR_SHA} package.json (1.4.3) installs exactly the old 9 .bin entries, no suite-run`,
    { skip: NPMSKIP || histSkip(haveA7SR) }, () => {
        const bin = installTgz(decoyCopy(srShow('package.json')), 'A3 RED SR');
        assert.deepEqual(readdirSync(bin).sort(), ['alloc-per-op', 'allocation-diff', 'bytecode-budget',
            'code-size-diff', 'deopt-diff', 'ic-diff', 'import-audit', 'inlining-budget-diff', 'shape-diff']);
    });
test(`A3 RED (history): the ${A7_HCD_SHA} package.json (the last release before heap-count-diff) installs exactly the `
    + 'old 10 .bin entries, no heap-count-diff', { skip: NPMSKIP || histSkip(haveA7HCD) }, () => {
        const bin = installTgz(decoyCopy(hcdShow('package.json')), 'A3 RED HCD');
        assert.deepEqual(readdirSync(bin).sort(), ['alloc-per-op', 'allocation-diff', 'bytecode-budget',
            'code-size-diff', 'deopt-diff', 'ic-diff', 'import-audit', 'inlining-budget-diff', 'shape-diff',
            'suite-run']);
    });
test(`A3 RED (history): the ${A7_IR_SHA} package.json (before ir-diff) installs exactly the old 11 .bin entries, no ir-diff`,
    { skip: NPMSKIP || histSkip(haveA7IR) }, () => {
        const bin = installTgz(decoyCopy(irShow('package.json')), 'A3 RED IR');
        assert.deepEqual(readdirSync(bin).sort(), ['alloc-per-op', 'allocation-diff', 'bytecode-budget',
            'code-size-diff', 'deopt-diff', 'heap-count-diff', 'ic-diff', 'import-audit', 'inlining-budget-diff',
            'shape-diff', 'suite-run']);
    });
// Q-LR6P-BINTOOLS (a): node_modules/.bin holds `deopt-diff`, never `deopt-diff.sh`; the tools are beside the bin
// target. The fake node exits 97, so the real deopt-diff.sh refuses (`cannot run <node> --version`, its exit 2): the
// run line and the fake's one-line ledger are the proof that the shipped tool was found and started (lr7 P probe-1).
// stderr is not pinned empty (a run that spawns; lr4-S): only the tools-check refusal must be absent.
test('A3 suite-run default --tools: the installed node_modules/.bin/suite-run with no --tools (a fake --node, one '
    + 'pair) gets past the tools check: the shipped deopt-diff.sh is spawned and starts the fake node once',
    { skip: NPMSKIP }, () => {
        const bin = installTgz(decoyCopy(LIVE_PKG()), 'A3 default tools');
        const r = srDefaultTools(bin, 'A3 default tools');
        assert.ok(!r.stderr.includes('no deopt-diff.sh (a regular file) under'),
            `refused at the tools check, nothing spawned: ${r.msg}`);
        assert.equal(r.stdout.split('\n')[0], 'a deopt-diff: VERDICT NO-VERDICT (exit 2), baseline kept (no verdict)',
            `stdout line 1 is not the run line of pair a: ${r.msg}`);
        assert.ok(r.stdout.endsWith('\nVERDICT NO-VERDICT\n'), `last stdout line: ${r.msg}`);
        assert.equal(r.status, 2, r.msg);
        assert.ok(existsSync(r.led), `the fake --node was never started: ${r.msg}`);
        assert.equal(readFileSync(r.led, 'utf8'), '--version\n', 'the fake --node ledger: one start, `--version`');
        assert.ok(!existsSync(r.pathLed), 'a node was looked up through PATH (the decoy copy ran)');
    });
test(`A3 RED (history): the ${A3_BT_SHA} root suite-run.sh (the pre-fix build) installed and run the same way is `
    + 'refused before any spawn: exit 2, "a: no deopt-diff.sh (a regular file) under <node_modules/.bin>"',
    { skip: NPMSKIP || histSkip(haveA3BT) }, () => {
        const d = decoyCopy(LIVE_PKG());
        writeFileSync(join(d, 'suite-run.sh'), btShow('suite-run.sh'));
        assert.equal(createHash('sha256').update(readFileSync(join(d, 'suite-run.sh'))).digest('hex'), A3_BT_ROOT,
            `${A3_BT_SHA}:suite-run.sh is not the pre-fix root: this row would not run the old default`);
        const bin = installTgz(d, 'A3 RED default tools');
        const r = srDefaultTools(bin, 'A3 RED default tools');
        assert.equal(r.status, 2, r.msg);
        assert.deepEqual(r.stderr.split('\n'), [`suite-run: a: no deopt-diff.sh (a regular file) under ${bin}`,
            'VERDICT NO-VERDICT', ''], r.msg);
        assert.equal(r.stdout, '', r.msg);
        assert.equal(existsSync(r.led) ? readFileSync(r.led, 'utf8') : null, null,
            'the fake --node was started: its ledger');
        assert.ok(!existsSync(r.pathLed), 'a node was looked up through PATH (the decoy copy ran)');
    });

// ---- A4 ----
// red until the README / llms.txt helpers land clean text (expected during b76 B2 / B3)
test('A4 README.md, llms.txt, CHANGELOG.md: no byte > 0x7F but U+00D7 / U+00B5, no tool-call tag substring', { skip }, () => {
    const p = [];
    for (const f of ['README.md', 'llms.txt', 'CHANGELOG.md']) {
        assert.ok(existsSync(join(ROOT, f)), `${f} is missing`);
        p.push(...docProblems(f, readFileSync(join(ROOT, f))));
    }
    assert.deepEqual(p, []);
});
test('A4 controls: a planted U+2014 copy and a planted tag are flagged; U+00D7 / U+00B5 pass', { skip }, () => {
    const d = mk('a4');
    const f = join(d, 'README.md');
    writeFileSync(f, readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8') + 'a \u2014 b\n');
    const p = docProblems('README.md', readFileSync(f));
    assert.ok(p.length >= 1 && p.some((x) => x.includes('byte 0xe2')), p.join('\n'));
    assert.deepEqual(docProblems('x', Buffer.from('n \u00d7 2, 5 \u00b5s\n', 'utf8')), []);
    assert.equal(docProblems('x', Buffer.from('a ' + TAGS[2] + ' b\n')).length, 1);
    assert.equal(docProblems('x', Buffer.from('\u00e9', 'utf8')).length, 1);
});

// ---- A5 ----
// red until the README / llms.txt helpers land the #124 sentence (expected during b76 B2 / B3)
test('A5 README.md and llms.txt each hold the LEDGER #124 sentence verbatim, exactly once', { skip }, () => {
    for (const f of ['README.md', 'llms.txt']) {
        assert.ok(existsSync(join(ROOT, f)), `${f} is missing`);
        assert.equal(count124(readFileSync(join(ROOT, f), 'utf8')), 1, `${f}: #124 sentence count`);
    }
});
test('A5 controls: a doubled sentence, a missing one and a one-word edit are not 1', { skip }, () => {
    assert.equal(count124(`x ${S124}.\ny ${S124}.\n`), 2);
    assert.equal(count124('nothing here\n'), 0);
    assert.equal(count124(S124.replace('not only', 'not just')), 0);
    assert.equal(count124(`- ${S124} (LEDGER #124).\n`), 1);
});

// ---- A6 ----
test('A6 no shipped root holds an @include marker or a source / . of a lib/ file', { skip }, () => {
    const p = [];
    for (const f of ROOTS) p.push(...rootProblems(f, readFileSync(join(ROOT, f), 'utf8')));
    assert.deepEqual(p, []);
});
test('A6 controls: a root copy with a planted include line, or a planted source / . of lib/, is flagged', { skip }, () => {
    const d = mk('a6');
    const live = readFileSync(join(ROOT, 'bytecode-budget.sh'), 'utf8');
    const lines = live.split('\n');
    for (const plant of ['# @include lib/common.sh', 'source "$(dirname "$0")/lib/common.sh"', '. ./lib/prologue.sh',
        '  [[ -r lib/args.sh ]] && . lib/args.sh']) {
        const f = join(d, 'bytecode-budget.sh');
        writeFileSync(f, [...lines.slice(0, 2), plant, ...lines.slice(2)].join('\n'));
        const p = rootProblems('bytecode-budget.sh', readFileSync(f, 'utf8'));
        assert.equal(p.length, 1, `plant ${plant}: ${p.join('\n')}`);
        assert.ok(p[0].startsWith('bytecode-budget.sh:3 '), p[0]);
    }
});

// ---- A6b ----
test('A6b every shipped .mjs root: node shebang, ASCII / no tag, only node: specifiers, no createRequire', { skip }, () => {
    const p = [];
    for (const f of MJS_ROOTS) {
        assert.ok(existsSync(join(ROOT, f)), `live ${f} is missing: it ships (run build.sh)`);
        p.push(...mjsProblems(f, readFileSync(join(ROOT, f))));
    }
    assert.deepEqual(p, []);
});
test('A6b controls: 8 plants give exactly 1 finding each; import \'node:fs\' and import(p) give 0', { skip }, () => {
    const lines = readFileSync(join(ROOT, MJS_ROOTS[0]), 'utf8').split('\n');
    const plantAt3 = (l) => Buffer.from([...lines.slice(0, 2), l, ...lines.slice(2)].join('\n'), 'utf8');
    const cases = [
        ['shebang', Buffer.from(['#!/usr/bin/env bash', ...lines.slice(1)].join('\n'), 'utf8'), /:1 line 1 is not/],
        ['U+2014', plantAt3('// a \u2014 b'), /byte 0xe2 at offset \d+ \(line 3\)/],
        ['from lite-leak', plantAt3("import { createLeakTracker } from 'lite-leak';"), /:3 from specifier "lite-leak" is not node:/],
        ['from nodemailer', plantAt3("import x from 'nodemailer';"), /:3 from specifier "nodemailer" is not node:/],
        ['export-from', plantAt3("export {a} from './x.mjs';"), /:3 from specifier "\.\/x\.mjs" is not node:/],
        ['import(fs)', plantAt3("const fsm = await import('fs');"), /:3 import\(\) specifier "fs" is not node:/],
        ['import() 2-arg', plantAt3("const pkg = await import('./package.json', { with: { type: 'json' } });"), /:3 import\(\) specifier "\.\/package\.json" is not node:/],
        ['createRequire', plantAt3('const req = createRequire(import.meta.url);'), /:3 createRequire token/],
    ];
    for (const [label, buf, re] of cases) {
        const p = mjsProblems(MJS_ROOTS[0], buf);
        assert.equal(p.length, 1, `plant ${label}: ${p.join('\n')}`);
        assert.match(p[0], re, `plant ${label}`);
    }
    assert.deepEqual(mjsProblems('x.mjs', plantAt3("import 'node:fs';")), []);
    assert.deepEqual(mjsProblems('x.mjs', plantAt3('const m = await import(p);')), []);
});

// ---- A7 ----
const WF = ['.github/workflows/ci.yml', '.github/workflows/nightly.yml'];
test('A7 ci.yml and nightly.yml: exactly one self-test step per WANT_BIN target (12), named "<bin> --self-test", '
    + 'interpreter by extension', () => {
    for (const f of WF) {
        const y = readFileSync(join(ROOT, f), 'utf8');
        assert.deepEqual(selfTestProblems(f, y), []);
        assert.equal(selfTestSteps(y).length, Object.keys(WANT_BIN).length, `${f}: self-test step count`);
    }
});
test('A7 controls: a planted `bash alloc-per-op.mjs`, a duplicated step, a renamed step, a removed step, a step with no name line, a key after run: and a job-level if: are each flagged once', () => {
    const y = readFileSync(join(ROOT, WF[0]), 'utf8');
    const STEP = '      - name: alloc-per-op --self-test\n        run: node alloc-per-op.mjs --self-test\n';
    const n = Object.keys(WANT_BIN).length;
    const NONAME_RE = new RegExp(`${n + 1} self-test run lines, ${n} with a "- name:" line right above`);
    assert.equal(y.split(STEP).length - 1, 1, 'live ci.yml: the alloc-per-op step text (control anchor)');
    const cases = [
        ['bash interpreter', y.replace(STEP, STEP.replace('run: node ', 'run: bash ')), /alloc-per-op\.mjs: interpreter bash, want node/],
        ['duplicated step', y.replace(STEP, STEP + STEP), /alloc-per-op\.mjs: 2 self-test steps, want 1/],
        ['renamed step', y.replace(STEP, STEP.replace('name: alloc-per-op ', 'name: alloc ')), /step name "alloc --self-test", want "alloc-per-op --self-test"/],
        ['removed step', y.replace(STEP, ''), /alloc-per-op\.mjs: 0 self-test steps, want 1/],
        ['no name line', y.replace(STEP, STEP + '        run: node alloc-per-op.mjs --self-test\n'), NONAME_RE],
        ['if: false after run', y.replace(STEP, STEP + '        if: false\n'), /:\d+ a self-test step has a key after run:/],
        ['job-level if', y.replace('    runs-on: ${{ matrix.os }}\n', '    runs-on: ${{ matrix.os }}\n    if: false\n'), /:\d+ a job-level if:/],
        ['comment then if: false after run', y.replace(STEP, STEP + '        # off for now\n        if: false\n'), /:\d+ a self-test step has a key after run:/],
    ];
    for (const [label, text, re] of cases) {
        const p = selfTestProblems(WF[0], text);
        assert.equal(p.length, 1, `${label}: ${p.join('\n')}`);
        assert.match(p[0], re, label);
    }
});
test('A7 controls, the one allowed if: line: always() on the test job, the line doubled or `if: false` on verdict, '
    + 'continue-on-error on either job and a verdict job in ci.yml are each flagged once', () => {
    const [ci, y] = WF.map((f) => readFileSync(join(ROOT, f), 'utf8'));
    const sub = (from, to) => {
        assert.equal(y.split(from).length - 1, 1, `live nightly.yml: control anchor ${JSON.stringify(from)}`);
        return y.split(from).join(to);
    };
    const TEST_ON = '    runs-on: ${{ matrix.os }}\n';
    const OK = `${VERDICT_IF}\n`;
    const COE = '    continue-on-error: true\n';
    const cases = [
        ['always() on test', WF[1], sub(TEST_ON, TEST_ON + OK), /:\d+ a job-level if:$/],
        ['the line moved to test', WF[1], sub(OK, '').split(TEST_ON).join(TEST_ON + OK), /:\d+ a job-level if:$/],
        ['if: false on verdict', WF[1], sub(OK, '    if: false\n'), /:\d+ a job-level if:$/],
        ['the line doubled', WF[1], sub(OK, OK + OK), /:\d+ a job-level if:$/],
        ['continue-on-error on test', WF[1], sub(TEST_ON, TEST_ON + COE), /:\d+ a job-level continue-on-error:$/],
        ['continue-on-error on verdict', WF[1], sub(OK, OK + COE), /:\d+ a job-level continue-on-error:$/],
        ['verdict in ci.yml', WF[0], `${ci}${VERDICT_HEAD}\n    needs: test\n${OK}    runs-on: ubuntu-latest\n`,
            /:\d+ a job-level if:$/],
    ];
    for (const [label, file, text, re] of cases) {
        const p = selfTestProblems(file, text);
        assert.equal(p.length, 1, `${label}: ${p.join('\n')}`);
        assert.ok(p[0].startsWith(`${file}:`), `${label}: ${p[0]}`);
        assert.match(p[0], re, label);
    }
});
// A7v: nightly.yml -> problems of its job `verdict`; without the if: line GitHub skips the job when a leg is not green
function verdictProblems(yaml) {
    const jobs = jobsOf(yaml);
    const mine = jobs.filter((j) => j.head === VERDICT_HEAD);
    if (mine.length !== 1) return [`${WF[1]}: ${mine.length} jobs named verdict, want 1`];
    const p = [];
    if (jobs[jobs.length - 1] !== mine[0]) p.push(`${WF[1]}: verdict is not the last job`);
    for (const want of ['    needs: test', VERDICT_IF]) {
        const n = mine[0].lines.filter((l) => l.text === want).length;
        if (n !== 1) p.push(`${WF[1]}: verdict has ${n} lines "${want.trim()}", want 1`);
    }
    return p;
}
test('A7v nightly.yml: verdict is one job, the last one, with needs: test and if: ${{ always() }}', () => {
    assert.deepEqual(verdictProblems(readFileSync(join(ROOT, WF[1]), 'utf8')), []);
});
test('A7v controls: no verdict job, no needs, no if: and a job after it are each flagged once', () => {
    const y = readFileSync(join(ROOT, WF[1]), 'utf8');
    const sub = (from, to) => {
        assert.equal(y.split(from).length - 1, 1, `live nightly.yml: control anchor ${JSON.stringify(from)}`);
        return y.split(from).join(to);
    };
    const cases = [
        ['no job', y.slice(0, y.indexOf(`\n${VERDICT_HEAD}\n`) + 1), `${WF[1]}: 0 jobs named verdict, want 1`],
        ['no needs', sub('    needs: test\n', ''), `${WF[1]}: verdict has 0 lines "needs: test", want 1`],
        ['no if', sub(`${VERDICT_IF}\n`, ''), `${WF[1]}: verdict has 0 lines "if: \${{ always() }}", want 1`],
        ['a job after it', `${y}  other:\n    runs-on: ubuntu-latest\n`, `${WF[1]}: verdict is not the last job`],
    ];
    for (const [label, text, want] of cases) assert.deepEqual(verdictProblems(text), [want], label);
});
const haveA7 = capSync('git', ['cat-file', '-e', `${A7_SHA}^{commit}`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git cat-file A7').status === 0
    ? true : `commit ${A7_SHA} not available (shallow clone?)`;
test(`A7 RED (history): the ${A7_SHA} ci.yml has no alloc-per-op, code-size-diff, heap-count-diff, import-audit, `
    + 'ir-diff, shape-diff or suite-run step and is flagged for exactly those seven', { skip: histSkip(haveA7) }, () => {
    const g = capSync('git', ['show', `${A7_SHA}:${WF[0]}`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git show A7');
    assert.equal(g.status, 0, `git show ${A7_SHA}:${WF[0]} failed (CI_STRICT: an unreachable pin is a failure): ${g.stderr}`);
    assert.deepEqual(selfTestProblems(WF[0], g.stdout), [`${WF[0]}: alloc-per-op.mjs: 0 self-test steps, want 1`, `${WF[0]}: code-size-diff.sh: 0 self-test steps, want 1`,
        `${WF[0]}: heap-count-diff.sh: 0 self-test steps, want 1`,
        `${WF[0]}: import-audit.sh: 0 self-test steps, want 1`, `${WF[0]}: ir-diff.sh: 0 self-test steps, want 1`,
        `${WF[0]}: shape-diff.sh: 0 self-test steps, want 1`,
        `${WF[0]}: suite-run.sh: 0 self-test steps, want 1`]);
});
const haveA7SD = capSync('git', ['cat-file', '-e', `${A7_SD_SHA}^{commit}`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git cat-file A7 SD').status === 0
    ? true : `commit ${A7_SD_SHA} not available (shallow clone?)`;
test(`A7 RED (history): the ${A7_SD_SHA} ci.yml (1.1.2) has no code-size-diff, heap-count-diff, import-audit, `
    + 'ir-diff, shape-diff or suite-run step and is flagged for exactly those six', { skip: histSkip(haveA7SD) }, () => {
    const g = capSync('git', ['show', `${A7_SD_SHA}:${WF[0]}`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git show A7 SD');
    assert.equal(g.status, 0, `git show ${A7_SD_SHA}:${WF[0]} failed (CI_STRICT: an unreachable pin is a failure): ${g.stderr}`);
    const p = selfTestProblems(WF[0], g.stdout);
    assert.equal(p.length, 6, p.join('\n'));
    assert.deepEqual(p, [`${WF[0]}: code-size-diff.sh: 0 self-test steps, want 1`,
        `${WF[0]}: heap-count-diff.sh: 0 self-test steps, want 1`,
        `${WF[0]}: import-audit.sh: 0 self-test steps, want 1`, `${WF[0]}: ir-diff.sh: 0 self-test steps, want 1`,
        `${WF[0]}: shape-diff.sh: 0 self-test steps, want 1`,
        `${WF[0]}: suite-run.sh: 0 self-test steps, want 1`]);
});
test(`A7 RED (history): the ${A7_CSD_SHA} ci.yml (1.2.1) has no code-size-diff, heap-count-diff, import-audit, `
    + 'ir-diff or suite-run step and is flagged for exactly those five', { skip: histSkip(haveA7CSD) }, () => {
    const g = capSync('git', ['show', `${A7_CSD_SHA}:${WF[0]}`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git show A7 CSD');
    assert.equal(g.status, 0, `git show ${A7_CSD_SHA}:${WF[0]} failed (CI_STRICT: an unreachable pin is a failure): ${g.stderr}`);
    const p = selfTestProblems(WF[0], g.stdout);
    assert.equal(p.length, 5, p.join('\n'));
    assert.match(p[0], /code-size-diff\.sh: 0 self-test steps, want 1/);
    assert.equal(p[1], `${WF[0]}: heap-count-diff.sh: 0 self-test steps, want 1`);
    assert.equal(p[2], `${WF[0]}: import-audit.sh: 0 self-test steps, want 1`);
    assert.equal(p[3], `${WF[0]}: ir-diff.sh: 0 self-test steps, want 1`);
    assert.equal(p[4], `${WF[0]}: suite-run.sh: 0 self-test steps, want 1`);
});
test(`A7 RED (history): the ${A7_IA_SHA} ci.yml and nightly.yml (1.3.2) each lack exactly the heap-count-diff, `
    + 'import-audit, ir-diff and suite-run steps', { skip: histSkip(haveA7IA) }, () => {
        for (const f of WF) {
            assert.deepEqual(selfTestProblems(f, iaShow(f)), [`${f}: heap-count-diff.sh: 0 self-test steps, want 1`,
                `${f}: import-audit.sh: 0 self-test steps, want 1`,
                `${f}: ir-diff.sh: 0 self-test steps, want 1`,
                `${f}: suite-run.sh: 0 self-test steps, want 1`]);
        }
    });
test(`A7 RED (history): the ${A7_SR_SHA} ci.yml and nightly.yml (1.4.3) each lack exactly the heap-count-diff, `
    + 'ir-diff and suite-run steps', { skip: histSkip(haveA7SR) }, () => {
        for (const f of WF) {
            assert.deepEqual(selfTestProblems(f, srShow(f)), [`${f}: heap-count-diff.sh: 0 self-test steps, want 1`,
                `${f}: ir-diff.sh: 0 self-test steps, want 1`,
                `${f}: suite-run.sh: 0 self-test steps, want 1`]);
        }
    });
test(`A7 RED (history): the ${A7_HCD_SHA} ci.yml and nightly.yml (the last release before heap-count-diff) each lack `
    + 'only the heap-count-diff and ir-diff steps', { skip: histSkip(haveA7HCD) }, () => {
        for (const f of WF) {
            assert.deepEqual(selfTestProblems(f, hcdShow(f)), [`${f}: heap-count-diff.sh: 0 self-test steps, want 1`,
                `${f}: ir-diff.sh: 0 self-test steps, want 1`]);
        }
    });
test(`A7 RED (history): the ${A7_IR_SHA} ci.yml and nightly.yml (before ir-diff) each lack only the ir-diff step`,
    { skip: histSkip(haveA7IR) }, () => {
        for (const f of WF) assert.deepEqual(selfTestProblems(f, irShow(f)), [`${f}: ir-diff.sh: 0 self-test steps, want 1`]);
    });

// ---- A8 (Q-S26-RCTOKEN (a) "non-comment lines 0 tokens + a 1-line comment allowlist"; s26 TASK 3) ----
// research-capture.yml runs research lanes only: after the ia lane retirement (636ebb0) no import-audit token may run
// there. A comment line is /^\s*#/; any other line (a trailing `# ...` on a run: line too) is code. Pure text, no
// spawn.
const RC = '.github/workflows/research-capture.yml';
const RC_SHA = '5c3efa4';   // before the ia lane retirement: 30 code lines and 18 comment lines hold a token
const RC_TOKEN = /ia-|import-audit|Q-IA-/;
// the one allowlisted comment line (s21 U2), whole-line text
const RC_ALLOW = "# import-audit root's --self-test runs under mawk in ci.yml / nightly.yml); "
    + 'the bc lanes are unchanged (they pass';
const RC_CODE = 'non-comment token';
const RC_NOTE = 'comment token, not the allowlisted line';
// one workflow text -> problems, each naming file:line and the line text; a missing allowlisted line is a finding
// (a stale allowlist fails closed) unless an edited copy of it is already flagged as an unlisted comment
function rcTokenProblems(file, yaml) {
    const p = [];
    let seen = 0;
    let unlisted = 0;
    yaml.split('\n').forEach((l, i) => {
        if (!RC_TOKEN.test(l)) return;
        if (!/^\s*#/.test(l)) { p.push(`${file}:${i + 1} ${RC_CODE}: ${l.trim()}`); return; }
        if (l === RC_ALLOW && seen++ === 0) return;
        unlisted++;
        p.push(`${file}:${i + 1} ${RC_NOTE}: ${l.trim()}`);
    });
    if (seen === 0 && unlisted === 0) p.push(`${file}: the allowlisted comment line is absent (stale allowlist)`);
    return p;
}
test('A8 research-capture.yml: 0 import-audit tokens outside comments; the comment hits are exactly the allowlisted '
    + 'line (Q-S26-RCTOKEN (a))', () => {
    assert.deepEqual(rcTokenProblems(RC, readFileSync(join(ROOT, RC), 'utf8')), []);
});
test('A8 controls: a run: bash import-audit.sh line, a second comment mention, the allowlisted line edited by one '
    + 'char or stripped of its token, a media- word, a trailing # import-audit on a run: line: 1 finding each', () => {
    const y = readFileSync(join(ROOT, RC), 'utf8');
    assert.equal(y.split(`\n${RC_ALLOW}\n`).length - 1, 1, 'live: the allowlisted line (control anchor)');
    const n = y.split('\n').length;   // a line appended after the final newline lands on line n
    const at = (line) => y.endsWith('\n') ? `${y}${line}\n` : `${y}\n${line}\n`;
    const atN = y.endsWith('\n') ? n : n + 1;
    const allowAt = y.split('\n').indexOf(RC_ALLOW) + 1;
    const edited = RC_ALLOW.replace('the bc lanes', 'the bc lane');
    const cases = [
        ['run: bash import-audit.sh', at('        run: bash import-audit.sh'),
            `${RC}:${atN} ${RC_CODE}: run: bash import-audit.sh`],
        ['second comment mention', at('# see the import-audit lanes'),
            `${RC}:${atN} ${RC_NOTE}: # see the import-audit lanes`],
        ['allowlisted line edited by one char', y.split(RC_ALLOW).join(edited),
            `${RC}:${allowAt} ${RC_NOTE}: ${edited}`],
        ['allowlisted line token removed', y.split(RC_ALLOW).join(RC_ALLOW.replace('import-audit', 'importaudit')),
            `${RC}: the allowlisted comment line is absent (stale allowlist)`],
        ['media- word (substring match, flagged)', at('        run: echo media-type'),
            `${RC}:${atN} ${RC_CODE}: run: echo media-type`],
        ['trailing comment on a run: line', at('        run: echo ok # import-audit'),
            `${RC}:${atN} ${RC_CODE}: run: echo ok # import-audit`],
        ['allowlisted line duplicated', at(RC_ALLOW), `${RC}:${atN} ${RC_NOTE}: ${RC_ALLOW}`],
        ['allowlisted line indented', y.split(`\n${RC_ALLOW}\n`).join(`\n  ${RC_ALLOW}\n`),
            `${RC}:${allowAt} ${RC_NOTE}: ${RC_ALLOW}`],
    ];
    for (const [label, text, want] of cases) assert.deepEqual(rcTokenProblems(RC, text), [want], label);
});
const haveRC = capSync('git', ['cat-file', '-e', `${RC_SHA}^{commit}`],
    { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git cat-file A8 RC').status === 0
    ? true : `commit ${RC_SHA} not available (shallow clone?)`;
test(`A8 RED (history): the ${RC_SHA} research-capture.yml (ia lanes live) gives exactly 30 non-comment and 18 comment `
    + 'findings', { skip: histSkip(haveRC) }, () => {
    const g = capSync('git', ['show', `${RC_SHA}:${RC}`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000,
        'git show A8 RC');
    assert.equal(g.status, 0,
        `git show ${RC_SHA}:${RC} failed (CI_STRICT: an unreachable pin is a failure): ${g.stderr}`);
    const p = rcTokenProblems(RC, g.stdout);
    const kind = (k) => p.filter((x) => x.includes(` ${k}: `)).length;
    assert.equal(kind(RC_CODE), 30, p.join('\n'));
    assert.equal(kind(RC_NOTE), 18, p.join('\n'));
    assert.equal(p.length, 48, p.join('\n'));
});

// ---- A7m (C-MAWK A8, Q-S3-MAWKGATE (a); C-MAWK A32) ----
// The ubuntu mawk-first step of ci.yml / nightly.yml, pure text (no spawn). Oracle for its file list: FILES of
// test/import-audit-rows.mjs (the row registry) plus the awk-unit file named here (C-MAWK A32; it is not a FILES row
// file), never a copy of the workflow's own list.
const MAWK_STEP = 'import-audit rows (mawk first)';
const MAWK_IF = "runner.os == 'Linux' && matrix.node != '22'";
const MAWK_FILES = [...Object.values(FILES).map((f) => `test/${f}`), 'test/import-audit-awk-units.test.mjs'];
// the root's --self-test under the same mawk shim (C-MAWK A28): exactly once, after the node --test command
const MAWK_SELF = 'PATH="$d:$PATH" bash import-audit.sh --self-test';
const MAWK_LINES = ['for f in "${fs[@]}"; do',
    'test -f "$f" || { echo "::error::import-audit rows (mawk first): no $f (C-MAWK)"; exit 1; }', 'done',
    'export IA_TEST_AWK_DIR="$d"', MAWK_SELF];
const STEP_NAME_RE = /^ {6}- name: ([^\n]*)$/gm;
const TEST_PATH_RE = /test\/[\w.-]+\.test\.mjs/g;
// one workflow -> { p: problems, body: the run: block (10-space indent removed) or null }
function mawkStepOf(file, yaml, want) {
    const names = [...yaml.matchAll(STEP_NAME_RE)];
    const at = names.flatMap((m, i) => (m[1] === MAWK_STEP ? [i] : []));
    if (at.length !== 1) return { p: [`${file}: ${at.length} "${MAWK_STEP}" steps, want 1`], body: null };
    const i = at[0];
    const p = [];
    const prev = i === 0 ? null : names[i - 1][1];
    if (prev !== 'npm test') p.push(`${file}: the mawk step follows ${JSON.stringify(prev)}, want "npm test"`);
    const end = i + 1 < names.length ? names[i + 1].index : yaml.length;
    // the step's lines after its name line: blank or indent >= 8 (an indent-6 comment belongs to the next step)
    const own = [];
    for (const l of yaml.slice(names[i].index, end).split('\n').slice(1)) {
        if (l === '' || /^ {8}/.test(l)) own.push(l); else break;
    }
    const keys = own.filter((l) => /^ {8}\S/.test(l)).map((l) => l.slice(8).split(':')[0]);
    if (keys.join(',') !== 'if,run') p.push(`${file}: mawk step keys [${keys}], want [if,run]`);
    const ifs = own.filter((l) => l.startsWith('        if: ')).map((l) => l.slice(12));
    if (ifs.length !== 1 || ifs[0] !== MAWK_IF) {
        p.push(`${file}: mawk step if: ${JSON.stringify(ifs)}, want ${MAWK_IF}`);
    }
    const r = own.indexOf('        run: |');
    if (r < 0) { p.push(`${file}: mawk step has no "run: |" block`); return { p, body: null }; }
    const bl = own.slice(r + 1).map((l) => l.slice(10));
    while (bl.length > 0 && bl[bl.length - 1] === '') bl.pop();
    const body = bl.join('\n');
    for (const want1 of MAWK_LINES) {
        const n = bl.filter((l) => l.trim() === want1).length;
        if (n !== 1) p.push(`${file}: mawk run: has ${n} line(s) ${JSON.stringify(want1)}, want 1`);
    }
    const fsm = /^fs=\(([^)]*)\)$/m.exec(body);
    if (fsm === null) { p.push(`${file}: mawk run: has no fs=(...) array`); return { p, body }; }
    const arr = fsm[1].trim().split(/\s+/).filter((s) => s !== '');
    for (const w of want) if (!arr.includes(w)) p.push(`${file}: mawk fs=(...) lacks ${w}`);
    for (const a of arr) if (!want.includes(a)) p.push(`${file}: mawk fs=(...) has ${a}, not a mawk-step file`);
    if (new Set(arr).size !== arr.length) p.push(`${file}: mawk fs=(...) repeats a file`);
    const outside = (body.slice(0, fsm.index) + body.slice(fsm.index + fsm[0].length)).match(TEST_PATH_RE) || [];
    if (outside.length > 0) p.push(`${file}: mawk run: names ${outside.join(' ')} outside fs=(...)`);
    const nodeAt = bl.flatMap((l, k) => (l.startsWith('node --test ') ? [k] : []));
    if (nodeAt.length !== 1) {
        p.push(`${file}: mawk run: has ${nodeAt.length} node --test lines, want 1`);
        return { p, body };
    }
    const late = bl.findIndex((l) => l.trim() === MAWK_LINES[3]);
    if (!(late < nodeAt[0])) p.push(`${file}: mawk run: ${JSON.stringify(MAWK_LINES[3])} after node --test`);
    let cmd = '';
    let last = nodeAt[0]; // the node --test command's last line (it spans backslash continuations)
    for (let k = nodeAt[0]; k < bl.length; k++) {
        last = k;
        cmd += bl[k].trim();
        if (!cmd.endsWith('\\')) break;
        cmd = cmd.slice(0, -1) + ' ';
    }
    if (!cmd.endsWith(' "${fs[@]}"')) p.push(`${file}: mawk node --test does not end with "\${fs[@]}"`);
    const self = bl.findIndex((l) => l.trim() === MAWK_SELF);
    if (self >= 0 && !(self > last)) {
        p.push(`${file}: mawk run: ${JSON.stringify(MAWK_SELF)} before the end of node --test`);
    }
    return { p, body };
}
// [[file, yaml], ...] -> problems; the run: body must be byte-identical across the workflows
function mawkStepProblems(wfs, want = MAWK_FILES) {
    const got = wfs.map(([f, y]) => [f, mawkStepOf(f, y, want)]);
    const p = got.flatMap(([, g]) => g.p);
    const bodies = got.filter(([, g]) => g.body !== null);
    for (const [f, g] of bodies.slice(1)) {
        if (g.body !== bodies[0][1].body) p.push(`${bodies[0][0]} / ${f}: mawk run: bodies differ`);
    }
    return p;
}
const wfText = () => WF.map((f) => [f, readFileSync(join(ROOT, f), 'utf8')]);
test('A7m ci.yml and nightly.yml: one "import-audit rows (mawk first)" step right after npm test, exact if:, '
    + 'the same run: body, IA_TEST_AWK_DIR exported, fs=(...) == FILES + awk units, the root --self-test once after '
    + 'node --test (C-MAWK A8, A32)', () => {
    assert.ok(MAWK_FILES.length > 1, 'FILES of test/import-audit-rows.mjs is empty');
    assert.deepEqual(mawkStepProblems(wfText()), []);
});
test('A7m controls: a planted drift, a dropped file, != \'24\', a missing export line, the step moved before '
    + 'npm test, the export moved after node --test, the self-test line dropped, the awk-unit file dropped and the '
    + 'self-test line moved before node --test are each flagged by name', () => {
    const wfs = wfText();
    const both = (from, to) => wfs.map(([f, y]) => {
        assert.equal(y.split(from).length - 1, 1, `${f}: control anchor ${JSON.stringify(from)}`);
        return [f, y.replace(from, () => to)];
    });
    const stepOf = (y) => {
        const a = y.indexOf(`      - name: ${MAWK_STEP}\n`);
        return y.slice(a, y.indexOf('\n      - name: ', a) + 1);
    };
    const NPM = '      - name: npm test\n';
    const moved = wfs.map(([f, y]) => {
        const s = stepOf(y);
        assert.equal(y.split(NPM).length - 1, 1, `${f}: npm test step anchor`);
        return [f, y.replace(s, '').replace(NPM, () => s + NPM)];
    });
    const DR = '          d=$(mktemp -d)\n';
    const drift = [wfs[0], [wfs[1][0], wfs[1][1].replace(DR, '          d=$(mktemp -d -t ia)\n')]];
    assert.notEqual(drift[1][1], wfs[1][1], 'drift control anchor');
    const EXP = '          export IA_TEST_AWK_DIR="$d"\n';
    const END = ' --test-reporter-destination=stderr "${fs[@]}"\n';
    const late = both(EXP, '').map(([f, y]) => {
        assert.equal(y.split(END).length - 1, 1, `${f}: node --test end anchor`);
        return [f, y.replace(END, () => END + EXP)];
    });
    const ASR = '\n            test/import-audit-assert.test.mjs test/import-audit-awk-units.test.mjs)\n';
    const AWK = ' test/import-audit-awk-units.test.mjs)\n';
    const SELF = `          ${MAWK_SELF}\n`;
    const NODE = '          node --test ';
    const early = both(SELF, '').map(([f, y]) => {
        assert.equal(y.split(NODE).length - 1, 1, `${f}: node --test start anchor`);
        return [f, y.replace(NODE, () => SELF + NODE)];
    });
    const cases = [
        ['planted drift', drift, 1,
            /^\.github\/workflows\/ci\.yml \/ \.github\/workflows\/nightly\.yml: mawk run: bodies differ$/],
        ['dropped file', both(ASR, '\n            test/import-audit-awk-units.test.mjs)\n'), 2,
            /: mawk fs=\(\.\.\.\) lacks test\/import-audit-assert\.test\.mjs$/],
        ["!= '24'", both("matrix.node != '22'\n", "matrix.node != '24'\n"), 2, /: mawk step if: .*!= '24'.*, want /],
        ['missing export', both('          export IA_TEST_AWK_DIR="$d"\n', ''), 2,
            /: mawk run: has 0 line\(s\) "export IA_TEST_AWK_DIR=\\"\$d\\"", want 1$/],
        ['moved before npm test', moved, 2,
            /: the mawk step follows "full history \(not a shallow clone\)", want "npm test"$/],
        ['export after node --test', late, 2, /: mawk run: "export IA_TEST_AWK_DIR=\\"\$d\\"" after node --test$/],
        ['self-test dropped', both(SELF, ''), 2,
            /: mawk run: has 0 line\(s\) "PATH=\\"\$d:\$PATH\\" bash import-audit\.sh --self-test", want 1$/],
        ['awk-unit file dropped', both(AWK, ')\n'), 2,
            /: mawk fs=\(\.\.\.\) lacks test\/import-audit-awk-units\.test\.mjs$/],
        ['self-test before node --test', early, 2,
            /: mawk run: "PATH=\\"\$d:\$PATH\\" bash import-audit\.sh --self-test" before the end of node --test$/],
    ];
    for (const [label, text, n, re] of cases) {
        const p = mawkStepProblems(text);
        assert.equal(p.length, n, `${label}: ${p.join('\n')}`);
        for (const x of p) assert.match(x, re, label);
    }
});

// ---- A9 (C-TIMEOUT A31 <- Q-S20-CITIME (a); s26 B2 TASK 4) ----
// Oracle: the ruled expression (ia-140 SPEC C-TIMEOUT), never the workflow's own line. Pure text, no spawn.
const TIMEOUT_EXPR = "${{ matrix.os == 'macos-latest' && 240 || 180 }}";
const TIMEOUT_RE = /^([ \t]*)timeout-minutes[ \t]*:(.*)$/gm;
// one workflow -> problems: exactly one timeout-minutes key line (comments do not match), job level, the ruled value
function timeoutProblems(file, yaml) {
    const m = [...yaml.matchAll(TIMEOUT_RE)];
    if (m.length !== 1) return [`${file}: ${m.length} timeout-minutes lines, want 1`];
    const p = [];
    if (m[0][1] !== '    ') p.push(`${file}: timeout-minutes at indent ${m[0][1].length}, want 4 (job level)`);
    const v = m[0][2].trim();
    if (v !== TIMEOUT_EXPR) {
        p.push(`${file}: timeout-minutes ${JSON.stringify(v)}, want ${JSON.stringify(TIMEOUT_EXPR)}`);
    }
    return p;
}
test('A9 ci.yml and nightly.yml: exactly one job-level timeout-minutes, the C-TIMEOUT A31 expression '
    + '(macOS 240, ubuntu 180)', () => {
    for (const f of WF) assert.deepEqual(timeoutProblems(f, readFileSync(join(ROOT, f), 'utf8')), [], f);
});
test('A9 controls: 240 -> 200, `|| 180` -> `|| 240`, the line duplicated, the line removed and the line at indent 6: '
    + '1 finding each, per file', () => {
    const LINE = `    timeout-minutes: ${TIMEOUT_EXPR}\n`;
    for (const f of WF) {
        const y = readFileSync(join(ROOT, f), 'utf8');
        const sub = (from, to) => {
            assert.equal(y.split(from).length - 1, 1, `${f}: control anchor ${JSON.stringify(from)}`);
            return y.split(from).join(to);
        };
        const cases = [
            ['240 -> 200', sub('&& 240 ||', '&& 200 ||'), /: timeout-minutes ".*&& 200 \|\| 180 \}\}", want "/],
            ['|| 180 -> || 240', sub('|| 180 }}', '|| 240 }}'), /: timeout-minutes ".*&& 240 \|\| 240 \}\}", want "/],
            ['line duplicated', sub(LINE, LINE + LINE), /: 2 timeout-minutes lines, want 1$/],
            ['line removed', sub(LINE, ''), /: 0 timeout-minutes lines, want 1$/],
            ['step indent', sub(LINE, `  ${LINE}`), /: timeout-minutes at indent 6, want 4 \(job level\)$/],
        ];
        for (const [label, text, re] of cases) {
            const p = timeoutProblems(f, text);
            assert.equal(p.length, 1, `${f} ${label}: ${p.join('\n')}`);
            assert.ok(p[0].startsWith(`${f}: `), `${f} ${label}: ${p[0]}`);
            assert.match(p[0], re, `${f} ${label}`);
        }
    }
});
test(`A9 RED (history): the ${A7_IA_SHA} ci.yml and nightly.yml (1.3.2, timeout-minutes 180) give exactly 1 `
    + 'finding per file', { skip: histSkip(haveA7IA) }, () => {
    for (const f of WF) {
        assert.deepEqual(timeoutProblems(f, iaShow(f)),
            [`${f}: timeout-minutes "180", want ${JSON.stringify(TIMEOUT_EXPR)}`]);
    }
});
