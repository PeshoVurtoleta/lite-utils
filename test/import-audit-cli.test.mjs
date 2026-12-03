// test/import-audit-cli.test.mjs -- ia-140 G2 B1 (PLAN-G2-refusal T2-T4; SPEC C-MAJORS, C-HELP, C-REFUSELEG,
// C-S5): every refusal of the import-audit root's CLI section, the node-version / majors gate, -h and --self-test,
// one live row on this node, the test/ia-live.mjs helper teeth, and the prototype twin.
//   T2 refusal rows (U option / parse, C cwd, M MODULE, N --node, RU --runs, TO --timeout, V8 --v8-flags, O --out):
//      rc 2, 0 stdout bytes, stderr == `import-audit: <msg>\nVERDICT NO-VERDICT\n`, the fake node's call list exactly
//      [] / [--version] / [--version, --v8-options], the --out target absent where the row names one, the private
//      TMPDIR empty, and the case tree (every entry, its size and mode) unchanged: the refusal precedes every write
//      (LEDGER law 3). Rows that need a chmod to hold skip under uid 0 with the reason and FAIL under CI=true.
//      The root's "cannot resolve directory" sites (node binary; MODULE, twice) are UNREACHABLE: `-f` needs the same
//      search bit as `cd`. Rows N-12 / M-10 keep them, asserting the earlier check that refuses first.
//      A positional is checked by the loop's `option name` NL / CR check before the MODULE one: the `MODULE:` label is
//      reached only after `--` (M-6); a bare positional gets `option name:` (M-7).
//      Controls K-T6 (cwd a symlink, logical PWD) and K-T5a (`--out sl/o`, sl a symlink to a dir): no refusal, >= 2
//      calls.
//   T3 probe rows P-* (1 call each); V-22 / V-23 / V-25 / V-28 refused after the one --version read (Q-IA-MAJORS
//      (a), Q-IA-NF1SPAWN (a)); V-24 / V-26 / V-27 pass it (>= 2 calls, neither refusal text). H-1 / H-2: -h / --help
//      exit 2, the header on stdout (line 1 exact, all 6 options), 0 stderr bytes, 0 calls (C-HELP). S-1: --self-test
//      alone rc 0, 0 calls of the fake node given as $NODE. L-1: the root on THIS node through iaShim, MODULE
//      `export {};`: a measured major gives rc 0 and `VERDICT CLEAN`, any other its exact refusal (iaLive).
//   HT helper teeth: iaLive refused on a v22 fake with major 22, throws with major 22 on a v26 fake and with major 26
//      on a v22 fake; a synthetic timed-out r throws "timed out after" before any other check; r.error throws by its
//      code; iaRefusal against the literal texts; iaShim's log form.
//   T4 twin: the prototype (git show PROTO_PIN, sha256/8 797aa224) through the same T2 / T3 rows must fail EXACTLY
//      {V-23, V-25, V-28, H-1, H-2}; every other row passes the same byte-exact oracle (parity). An unreachable pin
//      skips locally and FAILS under CI=true.
// Old code: HEAD before the port has no root import-audit.sh: every root row fails (bash exit 127), none skips.
// Fake node (bash): appends one line per call (its arguments, NL / CR shown as `?`) to the case's spawn.log, answers
// --version per row and --v8-options from the tracked fixture, else exits 0. Spawns only through capSync (C-S5). No
// timing assertions. One mkdtemp top (removed in after()); a private dir and TMPDIR per row; the live `??` set must
// not move.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { IA_MAJOR, iaRefusal, iaShim, iaLive } from './ia-live.mjs';
import {
    mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, chmodSync, realpathSync, symlinkSync,
    linkSync, readdirSync, lstatSync, statSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = fileURLToPath(import.meta.url);
const PKG = join(dirname(HERE), '..');
const ROOT = join(PKG, 'import-audit.sh');
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const BASH = existsSync('/bin/bash') ? '/bin/bash' : '/usr/bin/bash';
const OPTS_FIX = join(PKG, 'test', 'fixtures', 'v8flags', 'v8-options.v26.8.2.txt');
const CI_STRICT = process.env.CI === 'true';
const UID0 = typeof process.getuid === 'function' && process.getuid() === 0;
const PERMSKIP = UID0 && !CI_STRICT ? 'uid 0: a chmod cannot deny root, the row cannot hold' : false;
const PROTO_PIN = '0d66b3c', PROTO_SHA8 = '797aa224';
const PROTO_PATH = 'research/import-audit/import-audit.prototype.sh';
const NLT = 'a newline or a CR is not allowed (it would forge report lines)';
const T22 = 'Node 22: trackPromises unsupported, the PromiseHook guard cannot hold';
const TN = 'not a measured major for import-audit (24, 26, 27)';
const FAM = 'log/trace/print/prof/dump/snapshot/file flags are refused before spawn';
const OPT6 = ['--node', '--runs', '--timeout', '--v8-flags', '--out', '--self-test'];
const CALLS = { 0: [], 1: ['--version'], 2: ['--version', '--v8-options'] };

function cleanEnv(extra = {}) {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_')) e[k] = undefined;
    for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_V8_COVERAGE', 'EDITOR', 'VISUAL', 'GIT_EDITOR',
        'GIT_SEQUENCE_EDITOR', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'NODE_TEST_CONTEXT', 'TMPDIR', 'OUTDIR',
        'ME', 'OUT_NAMES', 'REPORT', 'POSIXLY_CORRECT', 'SHELLOPTS', 'BASHOPTS', 'BASH_ENV', 'ENV', 'CDPATH']) {
        e[k] = undefined;   // never a bare delete: npm test exports NODE and the root reads $NODE
    }
    e.GIT_CONFIG_GLOBAL = '/dev/null';
    e.GIT_CONFIG_NOSYSTEM = '1';
    return { ...e, ...extra };
}
const spawn = (cmd, args, opts, what, cap = 60000) =>
    capSync(cmd, args, { encoding: 'utf8', env: cleanEnv(), maxBuffer: 1 << 26, ...opts }, cap, what);

let TOP = null, seq = 0;
function mkTop() { if (TOP === null) TOP = realpathSync(mkdtempSync(join(tmpdir(), 'ia-cli-'))); return TOP; }
function mk(name) { const d = join(mkTop(), `${name}-${++seq}`); mkdirSync(d, { recursive: true }); return d; }
const untracked = () => spawn('git', ['status', '--porcelain'], { cwd: PKG }, 'git status --porcelain', 30000)
    .stdout.split('\n').filter((l) => l.startsWith('?? ')).sort();
let GIT0 = null;
before(() => { mkTop(); GIT0 = untracked(); });
after(() => {
    const top = TOP;
    if (top !== null) rmSync(top, { recursive: true, force: true });
    TOP = null;
    assert.ok(top === null || !existsSync(top), `A5: the mkdtemp top ${top} was not removed`);
    assert.deepEqual(untracked(), GIT0, 'A5: the live repo gained / lost untracked entries');
});

const rd = (p) => readFileSync(p, 'utf8');
const msg = (r) => `rc=${r.status}\n--- stdout\n${JSON.stringify(r.stdout)}\n--- stderr\n${JSON.stringify(r.stderr)}`;
const shq = (s) => `'${s.split("'").join("'\\''")}'`;

// ---- fake node, cases ----
const VER = {
    exit1: 'exit 1', empty: 'exit 0', bare: "printf 'v24\\n'; exit 0", ctrl: "printf 'v2\\001.0.0\\n'; exit 0",
};
function fakeText(log, ver) {
    const v = VER[ver] ?? `printf '%s\\n' ${shq(ver)}; exit 0`;
    return ['#!/bin/bash', 'l="$*"; l=${l//$\'\\n\'/?}; l=${l//$\'\\r\'/?}', `printf '%s\\n' "$l" >> ${shq(log)}`,
        'case "$1" in', `  --version) ${v} ;;`, `  --v8-options) cat ${shq(OPTS_FIX)}; exit 0 ;;`, 'esac', 'exit 0', '']
        .join('\n');
}
function putFake(p, log, ver = 'v26.8.2') { writeFileSync(p, fakeText(log, ver)); chmodSync(p, 0o755); }
// one case: dir/{bin/node, cwd, tmp, m/Mod.mjs}; dir/o is never created by a refused run
function mkCase(ver = 'v26.8.2') {
    const dir = mk('c');
    const c = {
        dir, bin: join(dir, 'bin'), cwd: join(dir, 'cwd'), tmp: join(dir, 'tmp'), m: join(dir, 'm'), o: join(dir, 'o'),
    };
    for (const d of [c.bin, c.cwd, c.tmp, c.m]) mkdirSync(d, { recursive: true });
    c.log = join(dir, 'spawn.log');
    c.node = join(c.bin, 'node');
    putFake(c.node, c.log, ver);
    c.mod = join(c.m, 'Mod.mjs'); writeFileSync(c.mod, 'export const x = 1;\n');
    c.spawns = () => (existsSync(c.log) ? rd(c.log).split('\n').slice(0, -1) : []);
    return c;
}
// every entry under the case dir but spawn.log (recursive, sorted, kind / size, mode): a refusal before any write
// keeps it
const tree = (c) => readdirSync(c.dir, { recursive: true }).map(String).filter((p) => p !== 'spawn.log').sort()
    .map((p) => {
        const s = lstatSync(join(c.dir, p));
        const k = s.isDirectory() ? 'd' : s.isSymbolicLink() ? 'l' : s.size;
        return `${JSON.stringify(p)} ${k} ${(s.mode & 0o7777).toString(8)}`;
    });

// ---- the rows ----
const R = (id, title, args, m, more = {}) => ({ id, title, kind: 'refuse', args, msg: m, calls: 0, ...more });
const P = (id, title, args, more = {}) => ({ id, title, kind: 'pass', args, ...more });
const mod = (c) => [c.mod];
const out = (c) => ['--out', c.o, c.mod];
const j = (c, ...p) => join(c.dir, ...p);
// setups
const oLink = (c) => { mkdirSync(j(c, 'real')); symlinkSync(j(c, 'real'), c.o); };
const oKeep = (c) => { mkdirSync(c.o); writeFileSync(join(c.o, 'report.txt'), 'keep\n'); };
const nsFile = (name, text) => (c) => { mkdirSync(j(c, 'ns')); writeFileSync(j(c, 'ns', name), text(c)); };
const notFound = (p) => `MODULE not found (or not a readable file): ${p}`;
const notExec = (p) => `node binary is not executable: ${p}`;
const repIn = (c, x) => `--out: ${c.o}/report.txt is an input file of this run (${x}): the run would overwrite it`;
const ROWS = [
    // U: option / parse
    R('U-1', 'unknown option, no hint', (c) => ['--bogus', c.mod], () => 'unknown option: --bogus (see --help)'),
    R('U-2', 'unknown option with a did-you-mean', (c) => ['--nod', 'x', c.mod],
        () => 'unknown option: --nod (did you mean --node?) (see --help)'),
    R('U-3', '--help=1', (c) => ['--help=1', c.mod], () => '--help takes no =value'),
    R('U-4', '--self-test=x', () => ['--self-test=x'], () => '--self-test takes no =value'),
    R('U-5', '--runs= (empty =value)', (c) => ['--runs=', c.mod], () => '--runs must not be empty'),
    R('U-6', '--node as the last argument', (c) => [c.mod, '--node'], () => '--node needs a value'),
    R('U-7', 'an option name with a NL', (c) => ['--x\ny', c.mod], () => `option name: ${NLT}`),
    R('U-8', '--self-test then MODULE', (c) => ['--self-test', c.mod], () => '--self-test takes no other argument'),
    R('U-9', 'MODULE then --self-test', (c) => [c.mod, '--self-test'], () => '--self-test takes no other argument'),
    R('U-10', '--runs 3 then --self-test', () => ['--runs', '3', '--self-test'],
        () => '--self-test takes no other argument'),
    R('U-11', 'a one-dash unknown option', (c) => ['-x', c.mod], () => 'unknown option: -x (see --help)'),
    // C: the cwd
    R('C-1', 'the cwd holds a NL', mod, () => `the cwd: ${NLT}`,
        { setup: (c) => mkdirSync(j(c, 'w\nd')), cwd: (c) => j(c, 'w\nd') }),
    R('C-2', 'the cwd holds a CR', mod, () => `the cwd: ${NLT}`,
        { setup: (c) => mkdirSync(j(c, 'w\rd')), cwd: (c) => j(c, 'w\rd') }),
    // M: MODULE
    R('M-1', 'no MODULE', () => [], () => 'expected exactly 1 MODULE file, got 0 (see --help)'),
    R('M-2', 'two MODULEs', (c) => [c.mod, c.mod], () => 'expected exactly 1 MODULE file, got 2 (see --help)'),
    R('M-3', 'MODULE missing', (c) => [join(c.m, 'nope.mjs')], (c) => notFound(join(c.m, 'nope.mjs'))),
    R('M-4', 'MODULE a directory', (c) => [c.m], (c) => notFound(c.m)),
    R('M-5', 'MODULE unreadable (mode 000)', mod, (c) => notFound(c.mod), { perm: (c) => [[c.mod, 0o000]] }),
    R('M-6', 'MODULE after -- holds a NL', () => ['--', 'a\nb.mjs'], () => `MODULE: ${NLT}`),
    R('M-7', 'a bare positional holding a CR: the loop\'s option name check refuses first', () => ['a\rb.mjs'],
        () => `option name: ${NLT}`),
    R('M-8', 'MODULE is --out/report.txt (rep_refuse, direct)', (c) => ['--out', c.o, join(c.o, 'report.txt')],
        (c) => repIn(c, `${c.o}/report.txt`), { setup: oKeep }),
    R('M-9', 'MODULE a symlink to --out/report.txt (rep_refuse, -ef)', (c) => ['--out', c.o, join(c.m, 'ln.mjs')],
        (c) => repIn(c, join(c.m, 'ln.mjs')),
        { setup: (c) => { oKeep(c); symlinkSync(join(c.o, 'report.txt'), join(c.m, 'ln.mjs')); } }),
    R('M-10', 'UNREACHABLE "MODULE: cannot resolve directory" (both sites): -f needs the search bit cd needs',
        (c) => [j(c, 'ns', 'Mod.mjs')], (c) => notFound(j(c, 'ns', 'Mod.mjs')),
        { setup: nsFile('Mod.mjs', () => 'export {};\n'), perm: (c) => [[j(c, 'ns'), 0o600]] }),
    // N: --node
    R('N-1', '--node a bare name not on PATH', (c) => ['--node', 'no-such-node-ia140', c.mod],
        () => 'node binary not found: no-such-node-ia140'),
    R('N-2', '--node a missing path', (c) => ['--node', join(c.bin, 'gone'), c.mod],
        (c) => notExec(join(c.bin, 'gone'))),
    R('N-3', '--node a file with no x bit', (c) => ['--node', join(c.bin, 'plain'), c.mod],
        (c) => notExec(join(c.bin, 'plain')), { setup: (c) => writeFileSync(join(c.bin, 'plain'), '#!/bin/bash\n') }),
    R('N-4', '--node a directory', (c) => ['--node', c.bin, c.mod], (c) => notExec(c.bin)),
    R('N-5', '--node holds a NL', (c) => ['--node', 'a\nb', c.mod], () => `--node: ${NLT}`),
    R('N-6', '--node holds a CR', (c) => ['--node', 'a\rb', c.mod], () => `--node: ${NLT}`),
    R('N-7', '--node resolved through a PATH dir holding a CR', (c) => ['--node', 'ianode', c.mod],
        () => `--node (resolved): ${NLT}`,
        { setup: (c) => { mkdirSync(j(c, 'p\rq')); putFake(j(c, 'p\rq', 'ianode'), c.log); },
            env: (c) => ({ PATH: `${j(c, 'p\rq')}:${process.env.PATH}` }) }),
    R('N-8', 'env NODE a missing path', mod, (c) => notExec(join(c.bin, 'gone')),
        { env: (c) => ({ NODE: join(c.bin, 'gone') }) }),
    R('N-9', 'env NODE holds a NL', mod, () => `--node: ${NLT}`, { env: () => ({ NODE: 'a\nb' }) }),
    R('N-10', '--node twice', (c) => ['--node', c.node, '--node', c.node, c.mod], () => '--node given more than once'),
    R('N-11', '--node \'\'', (c) => ['--node', '', c.mod], () => '--node must not be empty'),
    R('N-12', 'UNREACHABLE "node binary: cannot resolve directory": -f needs the search bit cd needs',
        (c) => ['--node', j(c, 'ns', 'node'), c.mod], (c) => notExec(j(c, 'ns', 'node')),
        { setup: nsFile('node', (c) => fakeText(c.log, 'v26.8.2')), perm: (c) => [[j(c, 'ns'), 0o600]] }),
    // RU: --runs
    R('RU-1', '--runs 1', (c) => ['--runs', '1', c.mod], () => "--runs must be 2..20, got '1'"),
    R('RU-2', '--runs 21', (c) => ['--runs', '21', c.mod], () => "--runs must be 2..20, got '21'"),
    R('RU-3', '--runs abc', (c) => ['--runs', 'abc', c.mod], () => "--runs must be 2..20, got 'abc'"),
    R('RU-4', '--runs -3', (c) => ['--runs', '-3', c.mod], () => "--runs must be 2..20, got '-3'"),
    R('RU-5', '--runs holds a NL', (c) => ['--runs', '2\n', c.mod], () => `--runs: ${NLT}`),
    R('RU-6', '--runs twice', (c) => ['--runs', '2', '--runs', '3', c.mod], () => '--runs given more than once'),
    // TO: --timeout
    R('TO-1', '--timeout 0', (c) => ['--timeout', '0', c.mod], () => "--timeout must be 1..300, got '0'"),
    R('TO-2', '--timeout 301', (c) => ['--timeout', '301', c.mod], () => "--timeout must be 1..300, got '301'"),
    R('TO-3', '--timeout 1.5', (c) => ['--timeout', '1.5', c.mod], () => "--timeout must be 1..300, got '1.5'"),
    R('TO-4', '--timeout holds a CR', (c) => ['--timeout', '5\r', c.mod], () => `--timeout: ${NLT}`),
    R('TO-5', '--timeout twice', (c) => ['--timeout=5', '--timeout', '6', c.mod],
        () => '--timeout given more than once'),
    // V8: --v8-flags
    R('V8-1', '--v8-flags only blanks', (c) => ['--v8-flags', ' ', c.mod],
        () => '--v8-flags needs at least one flag, got only blanks'),
    R('V8-2', '--v8-flags not a flag', (c) => ['--v8-flags', 'foo', c.mod],
        () => "--v8-flags takes flags only (each starts with -- and a letter), got 'foo'"),
    R('V8-3', '--v8-flags tool-owned --trace-gc', (c) => ['--v8-flags', '--trace-gc', c.mod],
        () => '--v8-flags must not set --trace-gc: conflicts with tool-owned trace flags'),
    R('V8-4', '--v8-flags tool-owned, underscore form', (c) => ['--v8-flags', '--max_semi_space_size=2', c.mod],
        () => '--v8-flags must not set --max_semi_space_size=2: conflicts with tool-owned trace flags'),
    R('V8-5', '--v8-flags preload --require', (c) => ['--v8-flags', '--require=x', c.mod],
        () => '--v8-flags must not set --require=x: node preload/eval/print flag is refused'),
    R('V8-6', '--v8-flags family --prof', (c) => ['--v8-flags', '--prof', c.mod],
        () => `--v8-flags must not set --prof: ${FAM}`),
    R('V8-7', '--v8-flags second token in a family', (c) => ['--v8-flags', '--stack-size=900 --logfile=x', c.mod],
        () => `--v8-flags must not set --logfile=x: ${FAM}`),
    R('V8-8', '--v8-flags holds a NL', (c) => ['--v8-flags', '--a\n--b', c.mod], () => `--v8-flags: ${NLT}`),
    R('V8-9', '--v8-flags twice', (c) => ['--v8-flags', '--stack-size=900', '--v8-flags', '--stack-size=900', c.mod],
        () => '--v8-flags given more than once'),
    R('V8-10', '--v8-flags allowlist miss on v26.8.2 (2 calls)', (c) => ['--v8-flags', '--no-such-flag-ia140', c.mod],
        () => '--v8-flags must not set --no-such-flag-ia140: only V8 tuning flags of this node binary are accepted '
            + "(node's own options, and V8 flags that log, trace, print, profile, dump or take a file or path, "
            + 'are refused)',
        { calls: 2 }),
    R('V8-11', 'the same flag on v22.22.0: the major refusal first (1 call)',
        (c) => ['--v8-flags', '--no-such-flag-ia140', c.mod], () => T22, { calls: 1, ver: 'v22.22.0' }),
    // O: --out
    R('O-1', '--out a symlink', out, (c) => `--out: ${c.o} is a symlink (refused)`, { setup: oLink }),
    R('O-2', '--out a symlink with a trailing /', (c) => ['--out', `${c.o}/`, c.mod],
        (c) => `--out: ${c.o} is a symlink (refused)`, { setup: oLink }),
    R('O-3', '--out a symlink with a trailing /.', (c) => ['--out', `${c.o}/.`, c.mod],
        (c) => `--out: ${c.o} is a symlink (refused)`, { setup: oLink }),
    R('O-4', '--out a file', out, (c) => `--out: ${c.o} exists and is not a directory`,
        { setup: (c) => writeFileSync(c.o, 'f\n') }),
    R('O-5', '--out/raw a file', out, (c) => `--out: ${c.o}/raw exists and is not a directory`,
        { setup: (c) => { mkdirSync(c.o); writeFileSync(join(c.o, 'raw'), 'f\n'); } }),
    R('O-6', '--out/raw unreadable (mode 000)', out, (c) => `--out: ${c.o}/raw is not readable`,
        { setup: (c) => mkdirSync(join(c.o, 'raw'), { recursive: true }), perm: (c) => [[join(c.o, 'raw'), 0o000]] }),
    R('O-7', '--out/raw a symlink to an empty dir', out, (c) => `--out: ${c.o}/raw is a symlink (refused)`,
        { setup: (c) => { mkdirSync(c.o); mkdirSync(j(c, 'e')); symlinkSync(j(c, 'e'), join(c.o, 'raw')); } }),
    R('O-8', '--out/raw not empty', out, (c) => `--out: ${c.o}/raw is not empty (give a new or empty DIR)`,
        { setup: (c) => {
            mkdirSync(join(c.o, 'raw'), { recursive: true }); writeFileSync(join(c.o, 'raw', 'x'), 'x\n');
        } }),
    R('O-9', '--out/report.txt a symlink', out, (c) => `--out: ${c.o}/report.txt is a symlink (refused)`,
        { setup: (c) => {
            mkdirSync(c.o); writeFileSync(j(c, 'rt'), 'keep\n'); symlinkSync(j(c, 'rt'), join(c.o, 'report.txt'));
        } }),
    R('O-10', '--out/report.txt read-only (mode 444)', out, (c) => `--out: cannot write ${c.o}/report.txt`,
        { setup: oKeep, perm: (c) => [[join(c.o, 'report.txt'), 0o444]] }),
    R('O-11', '--out/report.txt a directory', out, (c) => `--out: cannot write ${c.o}/report.txt`,
        { setup: (c) => mkdirSync(join(c.o, 'report.txt'), { recursive: true }) }),
    R('O-12', '--out a read-only dir (mode 555)', out, (c) => `--out: cannot write ${c.o}/report.txt`,
        { setup: (c) => mkdirSync(c.o), perm: (c) => [[c.o, 0o555]] }),
    R('O-13', '--out/report.txt with another hard link', out,
        (c) => `--out: ${c.o}/report.txt has another hard link (refused)`,
        { setup: (c) => {
            mkdirSync(c.o); writeFileSync(j(c, 'twin'), 'keep\n'); linkSync(j(c, 'twin'), join(c.o, 'report.txt'));
        } }),
    R('O-14', '--out under a read-only parent (mode 555)', (c) => ['--out', j(c, 'ro', 'new'), c.mod],
        (c) => `--out: cannot create ${j(c, 'ro', 'new')}/raw (${j(c, 'ro')} is not a writable directory)`,
        { setup: (c) => mkdirSync(j(c, 'ro')), perm: (c) => [[j(c, 'ro'), 0o555]], out: (c) => j(c, 'ro', 'new') }),
    R('O-15', '--out under a file', (c) => ['--out', j(c, 'f', 'x'), c.mod],
        (c) => `--out: cannot create ${j(c, 'f', 'x')}/raw (${j(c, 'f')} is not a writable directory)`,
        { setup: (c) => writeFileSync(j(c, 'f'), 'f\n') }),
    R('O-16', '--out holds a NL', (c) => ['--out', j(c, 'o\nx'), c.mod], () => `--out: ${NLT}`,
        { out: (c) => j(c, 'o\nx') }),
    R('O-17', '--out resolves (physical, `..` through a symlink) to a NL path',
        (c) => ['--out', `${j(c, 'sl')}/../o`, c.mod], () => `--out (resolved): ${NLT}`,
        { setup: (c) => {
            mkdirSync(j(c, 'r\nx', 'deep'), { recursive: true }); symlinkSync(j(c, 'r\nx', 'deep'), j(c, 'sl'));
        },
            out: (c) => j(c, 'r\nx', 'o') }),
    R('O-18', '--out twice', (c) => ['--out', c.o, '--out', c.o, c.mod], () => '--out given more than once',
        { out: (c) => c.o }),
    // K: controls (no refusal, the run reaches the canary)
    P('K-T6', 'control: the cwd a symlink (logical PWD) is not refused', mod,
        { setup: (c) => symlinkSync(c.cwd, j(c, 'cl')), cwd: (c) => j(c, 'cl'), not: ['the cwd:'] }),
    P('K-T5a', 'control: --out sl/o (sl a symlink to a dir) is not refused', (c) => ['--out', j(c, 'sl', 'o'), c.mod],
        { setup: (c) => { mkdirSync(j(c, 'sd')); symlinkSync(j(c, 'sd'), j(c, 'sl')); }, not: ['--out'] }),
    // P: the --version probe (1 call each)
    R('P-1', '--version exits 1', mod, (c) => `cannot probe ${c.node} --version`, { calls: 1, ver: 'exit1' }),
    R('P-2', '--version prints nothing', mod, (c) => `cannot read version from ${c.node}`, { calls: 1, ver: 'empty' }),
    R('P-3', '--version prints v24', mod, () => 'cannot parse node version: v24', { calls: 1, ver: 'bare' }),
    R('P-4', '--version prints a non-printable byte (shown as ?)', mod, () => 'cannot parse node version: v2?.0.0',
        { calls: 1, ver: 'ctrl' }),
    // V: the majors gate (C-MAJORS): refused right after the one --version read
    R('V-22', 'v22.22.0 refused', mod, () => T22, { calls: 1, ver: 'v22.22.0' }),
    R('V-23', 'v23.11.0 refused', mod, () => `Node 23: ${TN}`, { calls: 1, ver: 'v23.11.0' }),
    R('V-25', 'v25.2.1 refused', mod, () => `Node 25: ${TN}`, { calls: 1, ver: 'v25.2.1' }),
    R('V-28', 'v28.0.0 refused', mod, () => `Node 28: ${TN}`, { calls: 1, ver: 'v28.0.0' }),
    P('V-24', 'v24.22.3 passes the gate', mod, { ver: 'v24.22.3' }),
    P('V-26', 'v26.8.2 passes the gate', mod, { ver: 'v26.8.2' }),
    P('V-27', 'v27.0.0-alpha.0.1.0 passes the gate', mod, { ver: 'v27.0.0-alpha.0.1.0' }),
    // H / S: -h, --help (C-HELP), --self-test
    { id: 'H-1', title: '-h: the header on stdout, exit 2', kind: 'help', args: () => ['-h'] },
    { id: 'H-2', title: '--help: the header on stdout, exit 2', kind: 'help', args: () => ['--help'] },
    { id: 'S-1', title: '--self-test alone: rc 0, 0 calls of $NODE', kind: 'selftest', args: () => ['--self-test'],
        cap: 300000 },
    // L: the root on THIS node (measured major -> CLEAN; any other -> its exact refusal)
    { id: 'L-1', title: `the root on this node (major ${IA_MAJOR}) through iaShim, MODULE export {}`, kind: 'live',
        args: (c) => ['--node', c.shim.bin, join(c.m, 'E.mjs')], cap: 300000,
        setup: (c) => {
            mkdirSync(j(c, 'shim')); c.shim = iaShim(j(c, 'shim')); writeFileSync(join(c.m, 'E.mjs'), 'export {};\n');
        } },
];

// ---- one row: setup, tree, chmod, run, restore; the oracle's error is returned (never a swallowed spawn) ----
function runRow(row, root) {
    const c = mkCase(row.ver);
    if (row.setup) row.setup(c);
    const t0 = tree(c);
    const perm = (row.perm ? row.perm(c) : []).map(([p, m]) => [p, m, statSync(p).mode & 0o7777]);
    const cwd = row.cwd ? row.cwd(c) : c.cwd;
    const env = cleanEnv({ TMPDIR: c.tmp, NODE: c.node, PWD: cwd, ...(row.env ? row.env(c) : {}) });
    for (const [p, m] of perm) chmodSync(p, m);
    let r;
    try {
        r = capSync(BASH, [root, ...row.args(c)], { cwd, env, encoding: 'utf8', maxBuffer: 1 << 26 },
            row.cap ?? 60000, `import-audit ${row.id}`);
    } finally {
        for (const [p, , m0] of perm) chmodSync(p, m0);
    }
    try {
        ORACLE[row.kind](row, c, r, t0);
        return null;
    } catch (e) {
        return e;
    }
}
const tmpEmpty = (row, c) => assert.deepEqual(readdirSync(c.tmp), [], `${row.id}: the private TMPDIR is not empty`);
const ORACLE = {
    refuse(row, c, r, t0) {
        const why = msg(r);
        assert.equal(r.status, 2, `${row.id} ${why}`);
        assert.equal(r.stdout, '', `${row.id}: 0 stdout bytes, ${why}`);
        assert.equal(r.stderr, `import-audit: ${row.msg(c)}\nVERDICT NO-VERDICT\n`, `${row.id}: exact stderr`);
        assert.deepEqual(c.spawns(), CALLS[row.calls], `${row.id}: the fake node calls`);
        if (row.out) assert.ok(!existsSync(row.out(c)), `${row.id}: --out ${JSON.stringify(row.out(c))} was created`);
        tmpEmpty(row, c);
        assert.deepEqual(tree(c), t0, `${row.id}: the case tree changed`);
    },
    pass(row, c, r) {
        const why = msg(r);
        const s = c.spawns();
        assert.ok(s.length >= 2 && s[0] === '--version', `${row.id}: >= 2 calls, the first --version, got `
            + `${JSON.stringify(s)}\n${why}`);
        for (const t of [T22, TN, ...(row.not ?? [])]) {
            assert.ok(!r.stderr.includes(t), `${row.id}: stderr holds ${JSON.stringify(t)}\n${why}`);
        }
        tmpEmpty(row, c);
    },
    help(row, c, r) {
        const why = msg(r);
        assert.equal(r.status, 2, `${row.id} ${why}`);
        assert.equal(r.stderr, '', `${row.id}: 0 stderr bytes, ${why}`);
        assert.equal(r.stdout.split('\n')[0], 'import-audit.sh -- audit sideEffects:false on ESM/CJS module import',
            `${row.id} ${why}`);
        for (const o of OPT6) assert.match(r.stdout, new RegExp(`^ {2}${o} `, 'm'), `${row.id}: help names ${o}`);
        assert.deepEqual(c.spawns(), [], `${row.id}: 0 calls`);
        tmpEmpty(row, c);
    },
    selftest(row, c, r) {
        const why = msg(r);
        assert.equal(r.status, 0, `${row.id} ${why}`);
        assert.match(r.stdout, /\nself-test: \d+ check\(s\) ok\n$/, `${row.id} ${why}`);
        assert.deepEqual(c.spawns(), [], `${row.id}: the fake $NODE was called`);
        tmpEmpty(row, c);
    },
    live(row, c, r) {
        iaLive(r, c.shim, (v) => {
            assert.equal(v.status, 0, `${row.id} ${msg(v)}`);
            assert.match(v.stdout, /\nVERDICT CLEAN\n$/, `${row.id} ${msg(v)}`);
        });
        tmpEmpty(row, c);
    },
};

for (const row of ROWS) {
    test(`[${row.id}] ${row.title}`, { skip: skip || (row.perm ? PERMSKIP : false) }, () => {
        if (row.perm && UID0) assert.fail(`${row.id}: uid 0 (CI=true): a chmod row cannot hold`);
        const e = runRow(row, ROOT);
        if (e) throw e;
    });
}

// ---- HT: test/ia-live.mjs teeth ----
const fakeRun = (c, args, what) =>
    spawn(BASH, [ROOT, ...args], { cwd: c.cwd, env: cleanEnv({ TMPDIR: c.tmp, NODE: c.node }) }, what);
test('[HT-1] iaLive: major 22 on a v22 fake node -> refused (exact stderr, [--version], --out absent)',
    { skip }, () => {
    const c = mkCase('v22.22.0');
    const r = fakeRun(c, ['--out', c.o, c.mod], 'HT-1');
    assert.equal(iaLive(r, c, null, { major: 22, out: c.o }), 'refused');
});
test('[HT-2] iaLive throws: major 22 on a v26 fake node (the run is not refused)', { skip }, () => {
    const c = mkCase('v26.8.2');
    const r = fakeRun(c, [c.mod], 'HT-2');
    assert.ok(r.status !== null && c.spawns().length >= 2, `HT-2 premise: the v26 run went past --version\n${msg(r)}`);
    assert.throws(() => iaLive(r, c, () => {}, { major: 22 }), { name: 'AssertionError' });
});
test('[HT-3] iaLive throws: major 26 on a v22 fake node (a refusal text on a measured major)', { skip }, () => {
    const c = mkCase('v22.22.0');
    const r = fakeRun(c, [c.mod], 'HT-3');
    let called = 0;
    assert.throws(() => iaLive(r, c, () => { called++; }, { major: 26 }), /refusal text on a measured major/);
    assert.equal(called, 0, 'HT-3: verdict ran after the refusal text');
});
test('[HT-4] iaLive: a timed-out r throws "timed out after" before any other check; r.error by its code', () => {
    const to = { timedOut: true, cap: 5, signal: 'SIGTERM', status: null, stdout: '', stderr: '', what: 'synthetic' };
    assert.throws(() => iaLive(to, null, null, { major: 'not a major' }),
        /synthetic timed out after 5 ms \(killed by SIGTERM\)/);
    const er = { timedOut: false, error: Object.assign(new Error('x'), { code: 'ENOENT' }), status: null };
    assert.throws(() => iaLive(er, null, null, { major: 'not a major' }), /spawn error ENOENT/);
    assert.throws(() => iaLive({ status: 2, stdout: '', stderr: '' }, { spawns: () => [] }, null, { major: 24 }),
        TypeError);
});
test('[HT-7] iaLive: each refusal-leg check alone throws; a verdict leg with no captured stderr throws', () => {
    const w = iaRefusal(22), sh = (s) => ({ spawns: () => s }), one = sh(['--version']);
    const ok = { status: 2, stdout: '', stderr: w };
    assert.equal(iaLive(ok, one, null, { major: 22 }), 'refused');
    const bad = [[{ ...ok, status: 1 }, one], [{ ...ok, stdout: 'x' }, one], [{ ...ok, stderr: w.slice(1) }, one],
        [ok, sh(['--version', '--v8-options'])], [ok, sh([])], [ok, one, PKG]];
    for (const [r, s, o] of bad) {
        assert.throws(() => iaLive(r, s, null, { major: 22, out: o }), { name: 'AssertionError' }, JSON.stringify(r));
    }
    assert.throws(() => iaLive({ status: 0, stdout: '' }, sh([]), () => {}, { major: 26 }), TypeError);
});
test('[HT-5] iaRefusal: the literal texts, null on 24 / 26 / 27, fail closed on a non-integer', () => {
    assert.equal(iaRefusal(22), `import-audit: ${T22}\nVERDICT NO-VERDICT\n`);
    for (const n of [0, 23, 25, 28, 99]) {
        assert.equal(iaRefusal(n), `import-audit: Node ${n}: ${TN}\nVERDICT NO-VERDICT\n`);
    }
    for (const n of [24, 26, 27]) assert.equal(iaRefusal(n), null);
    for (const b of ['24', 24.5, NaN, -1, 10000, undefined, null]) {
        assert.throws(() => iaRefusal(b), TypeError, String(b));
    }
});
test('[HT-6] iaShim: one log line per call (NL / CR as ?), then exec of the real binary', { skip }, () => {
    const d = mk('shim');
    const s = iaShim(d, '/bin/echo');
    assert.deepEqual(s.spawns(), []);
    const r = spawn(s.bin, ['--version', 'a\nb\rc'], {}, 'HT-6');
    assert.equal(r.status, 0, msg(r));
    assert.equal(r.stdout, '--version a\nb\rc\n');
    spawn(s.bin, ['two'], {}, 'HT-6b');
    spawn(s.bin, [], {}, 'HT-6c');
    assert.deepEqual(s.spawns(), ['--version a?b?c', 'two', '']);
    assert.throws(() => iaShim(d, 'rel/node'), TypeError);
    assert.throws(() => iaShim(d, '/a\nb'), TypeError);
});

// ---- T4: the prototype twin (law-6 control): fails EXACTLY these rows, passes every other byte for byte ----
// L-1 on an unmeasured major but 22 (C-REFUSELEG): the prototype runs it (>= 24) or says `Node >= 24 required`
const TWIN_FAIL = ['H-1', 'H-2', 'V-23', 'V-25', 'V-28', ...(IA_MAJOR !== 22 && iaRefusal(IA_MAJOR) ? ['L-1'] : [])];
const haveProto = spawn('git', ['cat-file', '-e', `${PROTO_PIN}:${PROTO_PATH}`], { cwd: PKG }, 'git cat-file proto')
    .status === 0 ? true : `${PROTO_PIN}:${PROTO_PATH} not available (shallow clone?)`;
const PROTOSKIP = skip || (haveProto === true || CI_STRICT ? false : haveProto);
test(`[T4] prototype twin (${PROTO_PIN} ${PROTO_SHA8}): the failing set is exactly ${TWIN_FAIL.join(' ')}`,
    { skip: PROTOSKIP }, () => {
        const g = spawn('git', ['show', `${PROTO_PIN}:${PROTO_PATH}`], { cwd: PKG, encoding: 'buffer' },
            'git show proto', 30000);
        assert.equal(g.status, 0, `git show ${PROTO_PIN}:${PROTO_PATH} failed (CI=true: an unreachable pin fails)`);
        const sha8 = createHash('sha256').update(g.stdout).digest('hex').slice(0, 8);
        assert.equal(sha8, PROTO_SHA8, 'the prototype bytes moved');
        const p = join(mk('proto'), 'import-audit.sh');
        writeFileSync(p, g.stdout); chmodSync(p, 0o755);
        const failing = [];
        const why = [];
        for (const row of ROWS) {
            if (row.perm && UID0) continue;
            const e = runRow(row, p);
            if (e) { failing.push(row.id); why.push(`${row.id}: ${String(e.message).split('\n')[0]}`); }
        }
        assert.deepEqual(failing.sort(), [...TWIN_FAIL].sort(), why.join('\n'));
    });
