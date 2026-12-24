// test/import-audit-cli.test.mjs -- ia-140 G2 B1 (PLAN-G2-refusal T2-T4; SPEC C-MAJORS, C-HELP, C-REFUSELEG,
// C-S5): every refusal of the import-audit root's CLI section, the node-version / majors gate, -h and --self-test,
// one live row on this node, the test/ia-live.mjs helper teeth, and the prototype twin.
//   T2 refusal rows (U option / parse, C cwd, M MODULE, N --node, RU --runs, TO --timeout, V8 --v8-flags, O --out):
//      rc 2, 0 stdout bytes, stderr == `import-audit: <msg>\nVERDICT NO-VERDICT\n`, the fake node's call list exactly
//      [] / [--version] / [--version, --v8-options], the --out target absent where the row names one, the private
//      TMPDIR empty, and the case tree (every entry, its size and mode) unchanged: the refusal precedes every write
//      (LEDGER law 3). Rows that need a chmod to hold skip under uid 0 with the reason and FAIL under CI=true.
//      The two `cd` "cannot resolve directory" sites (node binary; MODULE, the 1st) are UNVERIFIED: bash's non-posix
//      `cd` retries a failed logical chdir physically, which needs only the search bits `-f` already used. N-12 / M-10
//      map to them and pin the earlier refusal. The `-ef` sites are reached by N-13 / M-11 (a symlink `..` and a decoy
//      at the logical path) and `MODULE (resolved)` by M-12 (the logical chdir denied, the physical fallback lands on a
//      NL path).
//      A positional is checked by the loop's `option name` NL / CR check before the MODULE one: the `MODULE:` label is
//      reached only after `--` (M-6); a bare positional gets `option name:` (M-7).
//      Controls K-T6 (cwd a symlink, logical PWD) and K-T5a (`--out sl/o`, sl a symlink to a dir): no refusal, >= 2
//      calls.
//   T3 probe rows P-* (1 call each); V-22 / V-23 / V-25 / V-28 refused after the one --version read (Q-IA-MAJORS
//      (a), Q-IA-NF1SPAWN (a)); V-24 / V-26 / V-27 pass it (>= 2 calls, neither refusal text). H-1 / H-2: -h / --help
//      exit 2, the header on stdout (line 1 exact, all 6 options), 0 stderr bytes, 0 calls (C-HELP). S-1: --self-test
//      alone rc 0, 0 calls of the fake node given as $NODE. L-1: the root on THIS node through iaShim, MODULE
//      `export {};`: a measured major gives rc 0 and `VERDICT CLEAN`, any other its exact refusal (iaLive).
//   IA-B1 (ia-151b; RULINGS A23, A24, A31): RU-9..11 / TO-8..10 the decimal, digit-capped --runs / --timeout (a value
//      over the cap echoes as typed, one under it normalised); V8-14..16 two flags that move tool-owned values; N-14 an
//      `=` in the resolved node path. Stub rows (every leg): AC-1 / AC-2 leading-zero values read as decimal; SQ-1..3 a
//      seq shim first on PATH (exit 127 / `1` / `1 2 3 4`, --runs 3, the dirty stub) -> rc 2, `the run loop ran N of 3
//      audits` on stderr; SQ-4 a shim printing `1 1 1` -> rc 2, `NO-VERDICT -- the run loop ended at run 1 of 3` on
//      STDOUT (the root's `say`); G-1 / G-2 GREP_OPTIONS=-q / -v cannot hide or forge a record (darwin only: GNU grep
//      ignores GREP_OPTIONS; each row first proves its env carries GREP_OPTIONS and this grep obeys it). Real-node rows
//      (24 / 26 / 27 only, C-REFUSELEG): PF-1 <TF> --print-flag-values (trace flags on, semi-space 1 / 1, no concurrent
//      recompilation; controls K1 / K2: the flags V8-16 / V8-14 refuse move those values); GL-1 / GL-2 = G-1 / G-2 on
//      the real node.
//   HT helper teeth: iaLive refused on a v22 fake with major 22, throws with major 22 on a v26 fake and with major 26
//      on a v22 fake; a synthetic timed-out r throws "timed out after" before any other check; r.error throws by its
//      code; iaRefusal against the literal texts; iaShim's log form.
//   T4 twin: the prototype (git show PROTO_PIN, sha256/8 797aa224) through the same T2 / T3 rows must fail EXACTLY
//      {V-23, V-25, V-28, H-1, H-2} + the IA-B1 rows it predates (TWIN_IAB1, by id); every other row passes the same
//      byte-exact oracle (parity). An unreachable pin
//      skips locally and FAILS under CI=true.
//   T5 (G2 B2) mutants of a private copy of the root, each one exact-once split / join edit (an anchor that does not
//      match exactly once FAILS the row by name): M-MAJ (the measured-majors arm -> accept every major >= 24),
//      M-22 (the Node 22 arm dropped), M-ORD (the Node 22 arm after the catch-all), M-EF (both `-ef` resolve checks
//      -> `-e` of the logical name: the decoy rows N-13 / M-11 spawn). Each runs every row but L-1, PF-1, GL-1, GL-2
//      (the real-node rows:
//      a version-gate mutant crosses it unchanged on a measured major) and must fail EXACTLY its kill set; M-0 (the
//      unmutated copy) passes every killing row (revert check). M-22 + a v22 fake: iaLive(major 22) throws (A4). On a
//      refusal-leg major (any but 24 / 26 / 27) the mutant rows SKIP with the reason (C-REFUSELEG).
//   VS (S26 G1A2) VS-24 / VS-26 / VS-27: the root through a stub fake node (no real node: every leg), --runs 2 (VS-26:
//      --runs 3, so a run loop pinned to `seq 1 2` is red): rc 0, last line `VERDICT CLEAN`, the call list EXACTLY
//      [--version, canary, then one run per --runs]. STUB_MUTS M-NOCAN / M-RUN1 / M-RUNN / M-RUNX each fail all 3 VS
//      rows; M-0 passes them.
//   DC DIE census (text, no spawn): every refusal site of the root's CLI section (the `CLI PARSING & VALIDATION`
//      header up to the first write, `TMP_DIR=$(mktemp`): each `die "..."`, each nl_refuse / nl_dir label, need,
//      rep_refuse, v8fl_check, usage, self_test; keyed by its case arm and numbered when repeated) maps to >= 1 row id
//      of ROWS, every DIE_MAP key is a site, every refuse row is mapped. Controls: a synthetic die line injected into
//      the section, and one site deleted, each turn the census red. A shape pin: the two `cd` sites' lines run
//      `cd -- "$NODE_DIR"` / `cd -- "$MOD_DIR"`, the `executable file` site and MODULE #2 hold `-ef` (control: the two
//      MODULE lines swapped). REACH: each mapped refuse row's msg matches its site's die template (`$VAR` / `${..}` =
//      .+, `$( )` = .*, `$a` = the site's case arm, the rest literal, whole message; a mapped site but usage /
//      self_test with 0 refuse rows is red); the 2 UNVERIFIED `cd` sites are exempt by name (control: the
//      r1 map goes red naming each mismatch).
//   ia-flake (CI run 48512601121): the T4 / T5 / VS collectors keep each failing row's full assertion text (rowWhy:
//      rc, stdout, stderr, the diff; bounded), not its first line; [T5 why] pins that on M-ORD's V-22 / S-1 (+1 test).
//   ci-160 (CI run 49139077600; Q-CI160-DRAINRERUN (a), LEDGER #214): runRow runs a row ONCE more when its stdout names
//      a drain cat the watchdog killed at the 15s bound (a host stall, not the root's reading); a second hit is the
//      reading. [DR *] pins it: one stall passes, two fail, another drain reason or another bound is never re-run.
// Old code: HEAD before the port has no root import-audit.sh: every root row fails (bash exit 127), none skips.
// Fake node (bash): appends one line per call (its arguments, NL / CR shown as `?`) to the case's spawn.log, answers
// --version per row and --v8-options from the tracked fixture, else exits 0. Spawns only through capSync (C-S5). No
// timing assertions. One mkdtemp top (removed in after()); a private dir and TMPDIR per row; the live `??` set must
// not move.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { fd0GateSh, fd0Check } from './fd-kind.mjs';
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
const PROTO_PIN = '0d66b3c0947a42f4f246b35e5c5f25bdbfe0bfbb', PROTO_SHA8 = '797aa224';
const PROTO_PATH = 'research/import-audit/import-audit.prototype.sh';
const NLT = 'a newline or a CR is not allowed (it would forge report lines)';
const T22 = 'Node 22: trackPromises unsupported, the PromiseHook guard cannot hold';
const TN = 'not a measured major for import-audit (24, 26, 27)';
const FAM = 'log/trace/print/prof/dump/snapshot/file flags are refused before spawn';
const OPT6 = ['--node', '--runs', '--timeout', '--v8-flags', '--out', '--self-test'];
const CALLS = { 0: [], 1: ['--version'], 2: ['--version', '--v8-options'] };
const TOWN = 'conflicts with tool-owned trace flags';
const DARWIN = process.platform === 'darwin';
// IA-B1 (ia-151b): G-* / GL-* have teeth only where grep honours GREP_OPTIONS (BSD grep; GNU grep ignores it)
const GSKIP = DARWIN ? false : 'GREP_OPTIONS rows: darwin only (GNU grep ignores GREP_OPTIONS, the row has no teeth)';
// real-node rows (PF-1, GL-*): measured majors only (C-REFUSELEG)
const LIVESKIP = iaRefusal(IA_MAJOR) === null ? false
    : `C-REFUSELEG: major ${IA_MAJOR} is a refusal leg (real-node rows run on 24 / 26 / 27 only)`;

function cleanEnv(extra = {}) {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_')) e[k] = undefined;
    for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_V8_COVERAGE', 'EDITOR', 'VISUAL', 'GIT_EDITOR',
        'GIT_SEQUENCE_EDITOR', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'NODE_TEST_CONTEXT', 'TMPDIR', 'OUTDIR',
        'ME', 'OUT_NAMES', 'REPORT', 'POSIXLY_CORRECT', 'SHELLOPTS', 'BASHOPTS', 'BASH_ENV', 'ENV', 'CDPATH',
        'GREP_OPTIONS']) {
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
function putFake(p, log, ver = 'v26.8.2', text = fakeText) { writeFileSync(p, text(log, ver)); chmodSync(p, 0o755); }
// one case: dir/{bin/node, cwd, tmp, m/Mod.mjs}; dir/o is never created by a refused run
function mkCase(ver = 'v26.8.2', text = fakeText) {
    const dir = mk('c');
    const c = {
        dir, bin: join(dir, 'bin'), cwd: join(dir, 'cwd'), tmp: join(dir, 'tmp'), m: join(dir, 'm'), o: join(dir, 'o'),
    };
    for (const d of [c.bin, c.cwd, c.tmp, c.m]) mkdirSync(d, { recursive: true });
    c.log = join(dir, 'spawn.log');
    c.node = join(c.bin, 'node');
    putFake(c.node, c.log, ver, text);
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
// IA-B1 stub rows (ORACLE.stubv): rc, the exact call list (--version, the canary, n runs), then check(r, why)
const S = (id, title, args, n, rc, check, more = {}) => ({ id, title, kind: 'stubv', fake: stubText, ver: 'v26.8.2',
    args, n, rc, check, env: () => ({ IA_MODULE_PATH: undefined, ...(more.gopt ? { GREP_OPTIONS: more.gopt } : {}) }),
    ...more });
const mod2 = (c) => ['--runs', '2', c.mod];
// a seq shim first on PATH: logs its arguments to <case>/seq.log, then runs body
const seqShim = (body) => (c) => {
    mkdirSync(j(c, 'sq'));
    writeFileSync(j(c, 'sq', 'seq'), `#!/bin/bash\nprintf '%s\\n' "$*" >> ${shq(j(c, 'seq.log'))}\n${body}\n`);
    chmodSync(j(c, 'sq', 'seq'), 0o755);
};
const SQ = (id, title, body, n, check) => S(id, title, (c) => ['--runs', '3', c.mod], n, 2, check,
    { fake: stubDirty, setup: seqShim(body), seq: true,
        env: (c) => ({ IA_MODULE_PATH: undefined, PATH: `${j(c, 'sq')}:${process.env.PATH}` }) });
// stderr ENDS with the die (a bash 3.2 job-control fork may first write `child setpgid ...: Operation not permitted`
// to the root's stderr: measured 1 in 25 on SQ-1, ia-151b), and holds the die line exactly once
const sqDie = (n) => (r, why) => {
    const d = `import-audit: the run loop ran ${n} of 3 audits (is seq missing or failing?)\n`;
    assert.ok(r.stderr.endsWith(`${d}VERDICT NO-VERDICT\n`), `ran ${n} of 3: the stderr tail, ${why}`);
    assert.equal(r.stderr.split(d).length - 1, 1, `ran ${n} of 3: the die line once, ${why}`);
    assert.doesNotMatch(r.stdout, /^VERDICT /m, `ran ${n} of 3: a VERDICT line on stdout, ${why}`);
};
const gDirty = (r, why) => {
    assert.ok(r.stdout.includes('\n  G added ia_dirty x1\n'), `the G added ia_dirty line, ${why}`);
    assert.match(r.stdout, /\nVERDICT DIRTY\n$/, `the last line, ${why}`);
};
const gClean = (r, why) => assert.match(r.stdout, /\nVERDICT CLEAN\n$/, `the last line, ${why}`);
// a real-node GREP_OPTIONS row (ORACLE.glive): the root through iaShim, --runs 2, MODULE <m>/G.mjs = text
const GL = (id, title, text, gopt, rc, check) => ({ id, title, kind: 'glive', gopt, rc, check, cap: 300000,
    skipWhy: GSKIP || LIVESKIP, args: (c) => ['--node', c.shim.bin, '--runs', '2', join(c.m, 'G.mjs')],
    env: () => ({ GREP_OPTIONS: gopt }),
    setup: (c) => {
        mkdirSync(j(c, 'shim')); c.shim = iaShim(j(c, 'shim')); writeFileSync(join(c.m, 'G.mjs'), text);
    } });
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
    R('M-10', 'MODULE in a dir with no search bit: "not found" first; the 1st (cd) site '
        + '"MODULE: cannot resolve directory" is UNVERIFIED',
        (c) => [j(c, 'ns', 'Mod.mjs')], (c) => notFound(j(c, 'ns', 'Mod.mjs')),
        { setup: nsFile('Mod.mjs', () => 'export {};\n'), perm: (c) => [[j(c, 'ns'), 0o600]] }),
    R('M-11', 'MODULE l/../Mod.mjs, l a symlink to m/sub, a decoy cwd/Mod.mjs: the -ef site refuses',
        () => ['l/../Mod.mjs'], () => 'MODULE: cannot resolve directory of l/../Mod.mjs',
        { setup: (c) => {
            mkdirSync(join(c.m, 'sub')); symlinkSync(join(c.m, 'sub'), join(c.cwd, 'l'));
            writeFileSync(join(c.cwd, 'Mod.mjs'), 'export const decoy = 1;\n');
        } }),
    R('M-12', 'MODULE l/../d/mod.mjs, cwd/d mode 600: the physical cd fallback lands on a NL path',
        () => ['l/../d/mod.mjs'], () => `MODULE (resolved): ${NLT}`,
        { setup: (c) => {
            mkdirSync(j(c, 'a\nb', 'sub'), { recursive: true }); mkdirSync(j(c, 'a\nb', 'd'));
            writeFileSync(j(c, 'a\nb', 'd', 'mod.mjs'), 'export {};\n');
            symlinkSync(j(c, 'a\nb', 'sub'), join(c.cwd, 'l')); mkdirSync(join(c.cwd, 'd'));
        },
            perm: (c) => [[join(c.cwd, 'd'), 0o600]] }),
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
    R('N-12', '--node in a dir with no search bit: "not executable" first; the (cd) site '
        + '"node binary: cannot resolve directory" is UNVERIFIED',
        (c) => ['--node', j(c, 'ns', 'node'), c.mod], (c) => notExec(j(c, 'ns', 'node')),
        { setup: nsFile('node', (c) => fakeText(c.log, 'v26.8.2')), perm: (c) => [[j(c, 'ns'), 0o600]] }),
    R('N-13', '--node l/../node, l a symlink to bin/sub, a decoy cwd/node: the -ef site refuses',
        (c) => ['--node', 'l/../node', c.mod], () => 'node binary is not an executable file: l/../node',
        { setup: (c) => {
            mkdirSync(join(c.bin, 'sub')); symlinkSync(join(c.bin, 'sub'), join(c.cwd, 'l'));
            putFake(join(c.cwd, 'node'), c.log);
        } }),
    R('N-14', '--node <c>/a=b/node: env would read the path as a NAME=value operand',
        (c) => ['--node', j(c, 'a=b', 'node'), c.mod],
        (c) => 'node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, '
            + `not as the program): ${j(c, 'a=b', 'node')}`,
        { setup: (c) => { mkdirSync(j(c, 'a=b')); putFake(j(c, 'a=b', 'node'), c.log); } }),
    // RU: --runs
    R('RU-1', '--runs 1', (c) => ['--runs', '1', c.mod], () => "--runs must be 2..20, got '1'"),
    R('RU-2', '--runs 21', (c) => ['--runs', '21', c.mod], () => "--runs must be 2..20, got '21'"),
    R('RU-3', '--runs abc', (c) => ['--runs', 'abc', c.mod], () => "--runs must be 2..20, got 'abc'"),
    R('RU-4', '--runs -3', (c) => ['--runs', '-3', c.mod], () => "--runs must be 2..20, got '-3'"),
    R('RU-5', '--runs holds a NL', (c) => ['--runs', '2\n', c.mod], () => `--runs: ${NLT}`),
    R('RU-6', '--runs twice', (c) => ['--runs', '2', '--runs', '3', c.mod], () => '--runs given more than once'),
    R('RU-7', '--runs as the last argument', (c) => [c.mod, '--runs'], () => '--runs needs a value'),
    R('RU-8', '--runs \'\'', (c) => ['--runs', '', c.mod], () => '--runs must not be empty'),
    // IA-B1 (A23): decimal only, bounded digits; a value over the digit cap echoes as typed, one under it normalised
    R('RU-9', '--runs 024 (octal 20 before IA-B1)', (c) => ['--runs', '024', c.mod],
        () => "--runs must be 2..20, got '024'"),
    R('RU-10', '--runs 000 (regression: refused before and after)', (c) => ['--runs', '000', c.mod],
        () => "--runs must be 2..20, got '000'"),
    R('RU-11', '--runs 01 (normalised echo)', (c) => ['--runs', '01', c.mod], () => "--runs must be 2..20, got '1'"),
    // TO: --timeout
    R('TO-1', '--timeout 0', (c) => ['--timeout', '0', c.mod], () => "--timeout must be 1..300, got '0'"),
    R('TO-2', '--timeout 301', (c) => ['--timeout', '301', c.mod], () => "--timeout must be 1..300, got '301'"),
    R('TO-3', '--timeout 1.5', (c) => ['--timeout', '1.5', c.mod], () => "--timeout must be 1..300, got '1.5'"),
    R('TO-4', '--timeout holds a CR', (c) => ['--timeout', '5\r', c.mod], () => `--timeout: ${NLT}`),
    R('TO-5', '--timeout twice', (c) => ['--timeout=5', '--timeout', '6', c.mod],
        () => '--timeout given more than once'),
    R('TO-6', '--timeout as the last argument', (c) => [c.mod, '--timeout'], () => '--timeout needs a value'),
    R('TO-7', '--timeout \'\'', (c) => ['--timeout', '', c.mod], () => '--timeout must not be empty'),
    R('TO-8', '--timeout 0454 (over the digit cap, echoed as typed)', (c) => ['--timeout', '0454', c.mod],
        () => "--timeout must be 1..300, got '0454'"),
    R('TO-9', '--timeout 000 (normalised echo)', (c) => ['--timeout', '000', c.mod],
        () => "--timeout must be 1..300, got '0'"),
    R('TO-10', '--timeout 2^64 + 1 (wrapped to 1 before IA-B1)', (c) => ['--timeout', '18446744073709551617', c.mod],
        () => "--timeout must be 1..300, got '18446744073709551617'"),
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
    R('V8-12', '--v8-flags as the last argument', (c) => [c.mod, '--v8-flags'], () => '--v8-flags needs a value'),
    R('V8-13', '--v8-flags \'\'', (c) => ['--v8-flags', '', c.mod], () => '--v8-flags must not be empty'),
    // IA-B1: two flags that move tool-owned ones (PF-1 controls): refused as tool-owned, before any spawn
    R('V8-14', '--v8-flags --stress-concurrent-inlining', (c) => ['--v8-flags', '--stress-concurrent-inlining', c.mod],
        () => `--v8-flags must not set --stress-concurrent-inlining: ${TOWN}`),
    R('V8-15', '--v8-flags --stress_concurrent_inlining_attach_code (underscore form)',
        (c) => ['--v8-flags', '--stress_concurrent_inlining_attach_code', c.mod],
        () => `--v8-flags must not set --stress_concurrent_inlining_attach_code: ${TOWN}`),
    R('V8-16', '--v8-flags --predictable-gc-schedule', (c) => ['--v8-flags', '--predictable-gc-schedule', c.mod],
        () => `--v8-flags must not set --predictable-gc-schedule: ${TOWN}`),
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
    R('O-19', '--out as the last argument', (c) => [c.mod, '--out'], () => '--out needs a value'),
    R('O-20', '--out \'\'', (c) => ['--out', '', c.mod], () => '--out must not be empty'),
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
    // IA-B1 stub rows (every leg, no real node): AC accepted values, SQ the run-loop count (a seq shim first on
    // PATH, the dirty stub), G GREP_OPTIONS (darwin)
    S('AC-1', '--runs 08 is decimal 8: rc 0 CLEAN, exactly 10 calls, mode line `runs 8`',
        (c) => ['--runs', '08', c.mod], 8, 0, (r, why) => {
            assert.match(r.stdout, /^mode {4}runs 8 {2}timeout \d+s {2}/m, `AC-1: the mode line, ${why}`);
            assert.match(r.stdout, /\nVERDICT CLEAN\n$/, `AC-1: the last line, ${why}`);
        }),
    S('AC-2', '--runs 2 --timeout 010 is decimal 10 (octal 8): mode line `timeout 10s`',
        (c) => ['--runs', '2', '--timeout', '010', c.mod], 2, 0, (r, why) => {
            assert.match(r.stdout, /^mode {4}runs 2 {2}timeout 10s {2}v8 flags /m, `AC-2: the mode line, ${why}`);
            assert.match(r.stdout, /\nVERDICT CLEAN\n$/, `AC-2: the last line, ${why}`);
        }),
    SQ('SQ-1', 'seq shim silent, exit 127: the loop ran 0 of 3 -> rc 2 (was CLEAN)', 'exit 127', 0, sqDie(0)),
    SQ('SQ-2', 'seq shim prints 1: the loop ran 1 of 3 -> rc 2', 'echo 1', 1, sqDie(1)),
    SQ('SQ-3', 'seq shim prints 1 2 3 4: the loop ran 4 of 3 -> rc 2', 'echo 1 2 3 4', 4, sqDie(4)),
    SQ('SQ-4', 'seq shim prints 1 1 1 (A24 / A31): 3 runs, never compared -> `ended at run 1 of 3`, rc 2',
        'echo 1 1 1', 3, (r, why) => {
            assert.ok(r.stdout.endsWith('  NO-VERDICT -- the run loop ended at run 1 of 3\n\nVERDICT NO-VERDICT\n'),
                `SQ-4: the stdout tail, ${why}`);
            assert.doesNotMatch(r.stderr, /^(import-audit: |VERDICT )/m, `SQ-4: a die on stderr, ${why}`);
        }),
    S('G-1', 'GREP_OPTIONS=-q, the dirty stub: rc 1 DIRTY with the `G added ia_dirty` line', mod2, 2, 1, gDirty,
        { fake: stubDirty, gopt: '-q', skipWhy: GSKIP }),
    S('G-2', 'GREP_OPTIONS=-v, the clean stub: rc 0 CLEAN', mod2, 2, 0, gClean, { gopt: '-v', skipWhy: GSKIP }),
    // IA-B1 real-node rows (measured majors only): PF-1 the tool-owned flags as this node reads them; GL-* = G-* live
    { id: 'PF-1', title: 'node <TF> --print-flag-values: trace flags on, semi-space 1 / 1, no concurrent recompilation',
        kind: 'pf', args: () => [], skipWhy: LIVESKIP, run: (c) => pfRun(c, []),
        want: { trace_protector_invalidation: 'true', trace_gc: 'true', min_semi_space_size: '1',
            max_semi_space_size: '1', concurrent_recompilation: 'false' } },
    GL('GL-1', 'real node, GREP_OPTIONS=-q, MODULE `globalThis.ia_dirty = 1;`: rc 1 DIRTY with the G line',
        'globalThis.ia_dirty = 1;\n', '-q', 1, gDirty),
    GL('GL-2', 'real node, GREP_OPTIONS=-v, MODULE `export {};`: rc 0 CLEAN', 'export {};\n', '-v', 0, gClean),
];
// rows a loop (T4 / T5) cannot run on this host: a chmod row under uid 0, or a row with a skip reason here
const cannotRun = (row) => (row.perm && UID0) || !!row.skipWhy;

// ---- one row: setup, tree, chmod, run, restore; the oracle's error is returned (never a swallowed spawn) ----
// DRAIN15: the whole NO-VERDICT line (canary or run k) of a drain cat killed (137) at the 15s bound, nothing else
const D15 = 'fd 1\\/3 held open by a descendant \\(drain cat exit (?:137\\/\\d+|\\d+\\/137), '
    + 'killed at the 15s bound\\)';
const DRAIN15 = new RegExp(
    `^ {2}NO-VERDICT -- (?:protector liveness canary failed \\(${D15}\\)|${D15} in run \\d+)$`, 'm');
const RERUNS = [];   // { id, e, out } of each first reading that was replaced: its error (or null) and its stdout
function runRow(row, root) {
    const a = runOnce(row, root);
    if (!DRAIN15.test(a.r.stdout)) return a.e;
    RERUNS.push({ id: row.id, e: a.e, out: a.r.stdout });
    process.stderr.write(`import-audit-cli ${row.id}: drain cat killed at the 15s bound; re-running the row once\n`);
    return runOnce(row, root).e;
}
function runOnce(row, root) {   // -> { r, e }: the run and the oracle's error (null = passed), in a fresh case dir
    const c = mkCase(row.ver, row.fake);
    if (row.setup) row.setup(c);
    const t0 = tree(c);
    const perm = (row.perm ? row.perm(c) : []).map(([p, m]) => [p, m, statSync(p).mode & 0o7777]);
    const cwd = row.cwd ? row.cwd(c) : c.cwd;
    const env = cleanEnv({ TMPDIR: c.tmp, NODE: c.node, PWD: cwd, ...(row.env ? row.env(c) : {}) });
    c.env = env;
    for (const [p, m] of perm) chmodSync(p, m);
    let r;
    try {
        r = row.run ? row.run(c)
            : capSync(BASH, [root, ...row.args(c)], { cwd, env, encoding: 'utf8', maxBuffer: 1 << 26 },
                row.cap ?? 60000, `import-audit ${row.id}`);
    } finally {
        for (const [p, , m0] of perm) chmodSync(p, m0);
    }
    try {
        ORACLE[row.kind](row, c, r, t0);
        return { r, e: null };
    } catch (e) {
        return { r, e };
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
    test(`[${row.id}] ${row.title}`, { skip: skip || (row.perm ? PERMSKIP : false) || row.skipWhy || false }, () => {
        if (row.perm && UID0) assert.fail(`${row.id}: uid 0 (CI=true): a chmod row cannot hold`);
        const e = runRow(row, ROOT);
        if (e) throw e;
    });
}
// PF-1 controls: each flag V8-14 / V8-16 refuses moves a tool-owned value PF-1 pins (and PF-1's parse sees the move)
const PF_K = [
    ['K1', '--predictable-gc-schedule', 'semi-space 4 / 4', { min_semi_space_size: '4', max_semi_space_size: '4' }],
    ['K2', '--stress-concurrent-inlining', 'concurrent recompilation on', { concurrent_recompilation: 'true' }],
];
for (const [k, flag, what, want] of PF_K) {
    test(`[PF-1 ${k}] control: <TF> ${flag} -> ${what}`, { skip: skip || LIVESKIP }, () => {
        const r = pfRun({ cwd: mk('pf') }, [flag]);
        assert.equal(r.status, 0, msg(r));
        const v = pfValues(r.stdout);
        for (const [f, x] of Object.entries(want)) assert.equal(v.get(f), x, `PF-1 ${k}: ${f}`);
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
    tmpEmpty({ id: 'HT-1' }, c);
});
test('[HT-2] iaLive throws: major 22 on a v26 fake node (the run is not refused)', { skip }, () => {
    const c = mkCase('v26.8.2');
    const r = fakeRun(c, [c.mod], 'HT-2');
    assert.ok(r.status !== null && c.spawns().length >= 2, `HT-2 premise: the v26 run went past --version\n${msg(r)}`);
    assert.throws(() => iaLive(r, c, () => {}, { major: 22 }), { name: 'AssertionError' });
    tmpEmpty({ id: 'HT-2' }, c);
});
test('[HT-3] iaLive throws: major 26 on a v22 fake node (a refusal text on a measured major)', { skip }, () => {
    const c = mkCase('v22.22.0');
    const r = fakeRun(c, [c.mod], 'HT-3');
    let called = 0;
    assert.throws(() => iaLive(r, c, () => { called++; }, { major: 26 }), /refusal text on a measured major/);
    assert.equal(called, 0, 'HT-3: verdict ran after the refusal text');
    tmpEmpty({ id: 'HT-3' }, c);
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

// ia-flake: a failing row's detail in the T4 / T5 / VS collectors is its FULL assertion text (rc, stdout, stderr, the
// call-list diff), bounded to WHY_LINES lines and WHY_CHARS characters, then a `[... N more lines cut]` line; a line
// over WHY_LINE chars keeps its head and tail (one JSON stdout line can pass 6000 chars and would hide the stderr
// after it: S-1); each row's block starts with `<id>: ` (CI run 48512601121 printed only `SQ-2: SQ-2: the stub node
// calls, rc=2`)
const WHY_LINES = 80;
const WHY_CHARS = 6000;
const WHY_LINE = 1000;
function rowWhy(id, e) {
    const lines = String(e instanceof Error ? e.message : e).split('\n');
    const out = [];
    let n = 0;
    for (const l of lines) {
        if (out.length === WHY_LINES || n >= WHY_CHARS) break;
        const h = WHY_LINE / 2;
        const t = l.length > WHY_LINE ? `${l.slice(0, h)} [... ${l.length - WHY_LINE} chars cut] ${l.slice(-h)}` : l;
        out.push(t);
        n += t.length + 1;
    }
    if (out.length < lines.length) out.push(`[... ${lines.length - out.length} more lines cut]`);
    return `${id}: ${out.join('\n')}`;
}

// ---- T4: the prototype twin (law-6 control): fails EXACTLY these rows, passes every other byte for byte ----
// L-1 on an unmeasured major but 22 (C-REFUSELEG): the prototype runs it (>= 24) or says `Node >= 24 required`
// IA-B1 (measured on the prototype, N26 darwin, ia-151b): it predates every IA-B1 row but RU-10 and PF-1 (those pass);
// G-* run on darwin only, GL-* on darwin and a measured major (the rows a host cannot run are not run)
const TWIN_IAB1 = ['RU-9', 'RU-11', 'TO-8', 'TO-9', 'TO-10', 'V8-14', 'V8-15', 'V8-16', 'N-14', 'AC-1', 'AC-2',
    'SQ-1', 'SQ-2', 'SQ-3', 'SQ-4', ...(GSKIP ? [] : ['G-1', 'G-2']), ...(GSKIP || LIVESKIP ? [] : ['GL-1', 'GL-2'])];
const TWIN_FAIL = ['H-1', 'H-2', 'V-23', 'V-25', 'V-28', ...(IA_MAJOR !== 22 && iaRefusal(IA_MAJOR) ? ['L-1'] : []),
    ...TWIN_IAB1];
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
            if (cannotRun(row)) continue;
            const e = runRow(row, p);
            if (e) { failing.push(row.id); why.push(rowWhy(row.id, e)); }
        }
        assert.deepEqual(failing.sort(), [...TWIN_FAIL].sort(), why.join('\n'));
    });

// ---- T5 (G2 B2): exact-once mutants of a private copy of the root (A3, A4) ----
// the real-node rows: a version-gate mutant crosses them unchanged on a measured major (not run per mutant)
const LIVE_IDS = ['L-1', 'PF-1', 'GL-1', 'GL-2'];
const MUTSKIP = skip || (iaRefusal(IA_MAJOR) === null ? false
    : `C-REFUSELEG: major ${IA_MAJOR} is a refusal leg (mutant rows run on 24 / 26 / 27 only)`);
const ARM22 = `  22) die "${T22}" ;;\n`;
const ARMOK = '  24|26|27) ;;\n';
const ARMN = '  *) die "Node $NODE_MAJOR: not a measured major for import-audit (24, 26, 27)" ;;\n';
const MUTS = {
    'M-MAJ': { what: 'the measured-majors arm -> accept every major >= 24', from: ARMOK + ARMN,
        to: '  *) [[ $NODE_MAJOR -ge 24 ]] || die "Node $NODE_MAJOR: not a measured major for import-audit '
            + '(24, 26, 27)" ;;\n',
        kill: ['S-1', 'V-25', 'V-28'] },
    'M-22': { what: 'the Node 22 arm dropped', from: ARM22, to: '', kill: ['S-1', 'V-22', 'V8-11'] },
    'M-ORD': { what: 'the Node 22 arm after the catch-all', from: ARM22 + ARMOK + ARMN, to: ARMOK + ARMN + ARM22,
        kill: ['S-1', 'V-22', 'V8-11'] },
    'M-EF': { what: 'both -ef resolve checks -> -e of the logical name (VR5)',
        edits: [['[[ "$NODE_C" -ef "$NODE_RES" ]]', '[[ -e "$NODE_C" ]]'],
            ['[[ "$MOD_ABS" -ef "$MOD" ]]', '[[ -e "$MOD_ABS" ]]']],
        kill: ['M-11', 'N-13'] },
};
const PLAN_KILL = { 'M-MAJ': ['V-25', 'V-28'], 'M-22': ['V-22'], 'M-ORD': ['V-22'], 'M-EF': ['M-11', 'N-13'] };
const mutDone = new Map();
function mutRoot(id, map = MUTS) {   // exactly one match or the row fails by name (never a silent no-op)
    if (mutDone.has(id)) return mutDone.get(id);
    const src = rd(ROOT);
    let out = src;
    if (id !== 'M-0') {
        for (const [from, to] of map[id].edits ?? [[map[id].from, map[id].to]]) {
            const n = out.split(from).length - 1;
            assert.equal(n, 1, `${id}: the anchor ${JSON.stringify(from)} must match exactly once in ${ROOT}, `
                + `matched ${n}`);
            out = out.split(from).join(to);
        }
        assert.notEqual(out, src, `${id}: the copy equals the root`);
    }
    const p = join(mk(`mut-${id}`), 'import-audit.sh');
    writeFileSync(p, out); chmodSync(p, 0o755);
    mutDone.set(id, p);
    return p;
}
function failingSet(root, keep) {
    const failing = [], why = [];
    for (const row of ROWS) {
        if (!keep(row) || cannotRun(row)) continue;
        const e = runRow(row, root);
        if (e) { failing.push(row.id); why.push(rowWhy(row.id, e)); }
    }
    return { failing: failing.sort(), why: why.join('\n') };
}
for (const [id, m] of Object.entries(MUTS)) {
    test(`[T5 ${id}] ${m.what}: every row but ${LIVE_IDS.join(' ')} fails EXACTLY ${m.kill.join(' ')}`,
        { skip: MUTSKIP }, () => {
            const { failing, why } = failingSet(mutRoot(id), (row) => !LIVE_IDS.includes(row.id));
            for (const k of PLAN_KILL[id]) {
                assert.ok(failing.includes(k), `${id}: the plan's killing row ${k} passed\n${why}`);
            }
            assert.deepEqual(failing, [...m.kill].sort(), why);
        });
}
const KILL_ALL = [...new Set(Object.values(MUTS).flatMap((m) => m.kill))].sort();
test(`[T5 M-0] revert check: the unmutated private copy passes every killing row (${KILL_ALL.join(' ')})`,
    { skip: MUTSKIP }, () => {
        const { failing, why } = failingSet(mutRoot('M-0'), (row) => KILL_ALL.includes(row.id));
        assert.deepEqual(failing, [], why);
    });
// ia-flake: two M-ORD killing rows; V-22's text is `exact stderr` + the diff, S-1's carries msg(r) with a stdout line
// over 6000 chars (the stderr after it must survive the bound); the old first-line collector is red here
test('[T5 why] a failing row\'s detail keeps its full assertion text (rc, stdout, stderr, the diff)', { skip: MUTSKIP },
    () => {
        const { failing, why } = failingSet(mutRoot('M-ORD'), (row) => row.id === 'S-1' || row.id === 'V-22');
        assert.deepEqual(failing, ['S-1', 'V-22'], why);
        assert.ok(why.startsWith('V-22: V-22: exact stderr\n'), `V-22's block first, then its diff\n${why}`);
        const i = why.indexOf('\nS-1: S-1 rc=1\n');
        assert.ok(i > 0, `S-1's block starts a line with its id and rc\n${why}`);
        const v22 = why.slice(0, i).split('\n');
        const s1 = why.slice(i + 1).split('\n');
        assert.ok(v22.length > 3, `V-22: the diff lines after the first line\n${why}`);
        assert.ok(v22.some((l) => l.includes('not a measured major for import-audit (24, 26, 27)')),
            `V-22: the actual stderr in the diff\n${why}`);
        assert.ok(v22.some((l) => l.includes('trackPromises unsupported')), `V-22: the expected stderr\n${why}`);
        assert.equal(s1[1], '--- stdout', why);
        assert.ok(s1[2].startsWith('"') && s1[2].includes(' chars cut] '),
            `S-1: the long stdout line, head + tail\n${why}`);
        const k = s1.indexOf('--- stderr');
        assert.ok(k === 3 && s1[4].startsWith('"'), `S-1: the stderr after the long stdout line\n${why}`);
        assert.ok(s1.every((l) => l.length <= WHY_LINE + 40), `S-1: every line bounded\n${why}`);
    });
// ia-census L4: rowWhy's 80-line bound and its cut marker, pure (spawns nothing): 100 lines keep the first 80 in order
// then `[... 20 more lines cut]`; 80 lines take no marker; 81 lines cut 1
test('[T5 why-cap] rowWhy keeps the first 80 lines, then one `[... N more lines cut]` line', () => {
    const ls = (n) => Array.from({ length: n }, (_, i) => `line ${i}`);
    const keep = ['X: line 0', ...ls(80).slice(1)];
    assert.deepEqual(rowWhy('X', new Error(ls(100).join('\n'))).split('\n'), [...keep, '[... 20 more lines cut]']);
    assert.deepEqual(rowWhy('X', new Error(ls(80).join('\n'))).split('\n'), keep);
    assert.deepEqual(rowWhy('X', new Error(ls(81).join('\n'))).split('\n'), [...keep, '[... 1 more lines cut]']);
});
test('[T5 M-22-A4] M-22 + a v22 fake node: iaLive(major 22) throws; the unmutated copy is refused', { skip: MUTSKIP },
    () => {
        const run = (root, c, what) => spawn(BASH, [root, c.mod],
            { cwd: c.cwd, env: cleanEnv({ TMPDIR: c.tmp, NODE: c.node }) }, what);
        const c = mkCase('v22.22.0');
        const r = run(mutRoot('M-22'), c, 'T5 M-22-A4');
        assert.equal(r.status, 2, msg(r));
        assert.throws(() => iaLive(r, c, null, { major: 22 }), { name: 'AssertionError' }, msg(r));
        const c0 = mkCase('v22.22.0');
        assert.equal(iaLive(run(mutRoot('M-0'), c0, 'T5 M-0-A4'), c0, null, { major: 22 }), 'refused');
    });

// ---- VS (S26 G1A2): the measured majors through a stub fake node, the exact call list ----
// The stub models the root's own self-test stub: on IA_MODULE_PATH */canary.mjs it prints the canary markers, the
// ArraySpeciesLookupChain cell and fd3 `B .. / R ok`; on any other driver call the run markers and fd3. Its log line
// is `$*` with the private TMP_DIR ($TMPDIR/import-audit.*) shown as `$T`, plus ` @${IA_MODULE_PATH##*/}` on a driver
// call. A VS row wants rc 0, a last line `VERDICT CLEAN` and EXACTLY 2 + RUNS calls (--version, the canary, RUNS runs;
// RUNS 2, VS-26 3, so `seq 1 2` survives no row): the V-24 / V-26 / V-27 oracle (>= 2 calls) cannot see a dropped
// canary or a run count off by one. STUB_MUTS go through mutRoot in their own map (MUTS, the T4 / T5 sets
// untouched); each must fail all 3 VS rows, M-0 passes them.
const TF = '--trace-protector-invalidation --trace-gc --min-semi-space-size=1 --max-semi-space-size=1 '
    + '--no-concurrent-recompilation';
function stubText(log, ver, dirty = false) {
    const v = VER[ver] ?? `printf '%s\\n' ${shq(ver)}; exit 0`;
    return ['#!/bin/bash', 'p="${TMPDIR:-/nonexistent-ia-s26}/import-audit."; l=; s=',
        'for a in "$@"; do',
        '  if [[ "$a" == "$p"* ]]; then r=${a#"$p"}; case "$r" in */*) a="\\$T/${r#*/}" ;; *) a=\'$T\' ;; esac; fi',
        '  l="$l$s$a"; s=\' \'', 'done', '[[ -z "${IA_MODULE_PATH+x}" ]] || l="$l @${IA_MODULE_PATH##*/}"',
        'l=${l//$\'\\n\'/?}; l=${l//$\'\\r\'/?}', `printf '%s\\n' "$l" >> ${shq(log)}`,
        'case "$1" in', `  --version) ${v} ;;`, `  --v8-options) cat ${shq(OPTS_FIX)}; exit 0 ;;`, 'esac',
        'if [[ "${IA_MODULE_PATH:-}" == */canary.mjs ]]; then',
        "  printf '%s\\n' '@@LITE-MARK start' 'Invalidating protector cell ArraySpeciesLookupChain' '@@LITE-MARK end'",
        "  printf '%s\\n' 'B globals=144 protos=1046 statics=2000 resources=0' 'R ok' >&3", '  exit 0', 'fi',
        "printf '%s\\n' '@@LITE-MARK start' '@@LITE-MARK end'",
        `printf '%s\\n' 'B globals=144 protos=1046 statics=2000 resources=2'${dirty ? " 'G added ia_dirty'" : ''} `
            + "'R ok' >&3", 'exit 0', ''].join('\n');
}
// IA-B1: the dirty stub, one `G added ia_dirty` fd-3 record per audit run (never in the canary)
function stubDirty(log, ver) { return stubText(log, ver, true); }
// a GREP_OPTIONS row's premise: the row's own env carries GREP_OPTIONS to a bash child, and this host's grep obeys it
// (-v inverts, -q silences): else the row passes vacuously
function gPremise(row, c) {
    assert.equal(c.env.GREP_OPTIONS, row.gopt, `${row.id} premise: the row env lost GREP_OPTIONS`);
    const p = spawn(BASH, ['-c', "printf '%s\\n' a b | grep a"], { env: c.env, cwd: c.cwd }, `${row.id} premise`);
    assert.equal(p.stdout, row.gopt === '-v' ? 'b\n' : '', `${row.id} premise: grep ignores GREP_OPTIONS ${row.gopt}`);
}
ORACLE.stubv = (row, c, r) => {
    const why = msg(r);
    if (row.gopt) gPremise(row, c);
    assert.equal(r.status, row.rc, `${row.id} ${why}`);
    const drv = (m) => `${TF} $T/audit.mjs @${m}`;
    assert.deepEqual(c.spawns(), ['--version', drv('canary.mjs'), ...Array(row.n).fill(drv('Mod.mjs'))],
        `${row.id}: the stub node calls, ${why}`);
    if (row.seq) assert.equal(rd(j(c, 'seq.log')), '1 3\n', `${row.id}: the seq shim ran once as seq 1 3`);
    row.check(r, `${row.id} ${why}`);
    if (row.rc !== 0) assert.ok(!`${r.stdout}${r.stderr}`.includes('VERDICT CLEAN'), `${row.id}: VERDICT CLEAN`);
    tmpEmpty(row, c);
};
ORACLE.glive = (row, c, r) => {
    gPremise(row, c);
    iaLive(r, c.shim, (v) => {
        const why = `${row.id} ${msg(v)}`;
        assert.equal(v.status, row.rc, why);
        assert.equal(c.shim.spawns().length, 4, `${row.id}: --version, the canary, 2 runs; ${why}`);
        row.check(v, why);
    });
    tmpEmpty(row, c);
};
// PF-1: the tool-owned flags (TF, pinned to the root by the VS call lists) as this node reads them
function pfRun(c, extra) {
    return capSync(process.execPath, [...TF.split(' '), ...extra, '--print-flag-values', '-e', '0'],
        { cwd: c.cwd, env: cleanEnv(), encoding: 'utf8', maxBuffer: 1 << 26 }, 60000, `PF ${extra.join(' ')}`);
}
// --print-flag-values prints one flag per line (measured on N24 / N26 / N27): `--name` (true), `--no-name` (false),
// `--name=value`; a key printed twice reads 'DUP' (fail closed)
function pfValues(out) {
    const m = new Map();
    for (const l of out.split('\n')) {
        const x = /^--(no-)?([a-z0-9][a-z0-9-]*)(?:=(.*))?$/.exec(l);
        if (!x) continue;
        const k = x[2].split('-').join('_');
        m.set(k, m.has(k) ? 'DUP' : x[3] !== undefined ? x[3] : x[1] ? 'false' : 'true');
    }
    return m;
}
ORACLE.pf = (row, c, r) => {
    assert.equal(r.status, 0, `${row.id} ${msg(r)}`);
    const v = pfValues(r.stdout);
    for (const [k, want] of Object.entries(row.want)) {
        assert.equal(v.get(k), want, `${row.id}: ${k} as --print-flag-values prints it`);
    }
};
ORACLE.stub = (row, c, r) => {
    const why = msg(r);
    assert.equal(r.status, 0, `${row.id} ${why}`);
    assert.match(r.stdout, /\nVERDICT CLEAN\n$/, `${row.id}: the last line, ${why}`);
    const drv = (m) => `${TF} $T/audit.mjs @${m}`;
    assert.deepEqual(c.spawns(), ['--version', drv('canary.mjs'), ...Array(row.runs).fill(drv('Mod.mjs'))],
        `${row.id}: the stub node calls, ${why}`);
    tmpEmpty(row, c);
};
const VS_ROWS = [['v24.22.3', 2], ['v26.8.2', 3], ['v27.0.0-alpha.0.1.0', 2]].map(([v, runs]) => ({
    id: `VS-${v.split('.')[0].slice(1)}`, runs,
    title: `${v} through the stub node, --runs ${runs}: rc 0 CLEAN, exactly ${2 + runs} calls`,
    kind: 'stub', fake: stubText, ver: v, args: (c) => ['--runs', String(runs), c.mod],
    env: () => ({ IA_MODULE_PATH: undefined }),
}));
const VS_IDS = VS_ROWS.map((r) => r.id);
const STUB_MUTS = {
    'M-NOCAN': { what: 'the canary spawn -> `:`',
        from: 'run_one_audit "canary" "$CANARY_RAW" "$TMP_DIR/audit.mjs" "$TMP_DIR/canary.mjs"\n', to: ':\n' },
    'M-RUN1': { what: 'the run loop starts at 2', from: 'seq 1 "$RUNS"', to: 'seq 2 "$RUNS"' },
    'M-RUNN': { what: 'the run loop drops the last run', from: 'seq 1 "$RUNS"', to: 'seq 1 $((RUNS - 1))' },
    'M-RUNX': { what: 'the run loop starts at 0', from: 'seq 1 "$RUNS"', to: 'seq 0 "$RUNS"' },
};
function vsFailing(root) {
    const failing = [], why = [];
    for (const row of VS_ROWS) {
        const e = runRow(row, root);
        if (e) { failing.push(row.id); why.push(rowWhy(row.id, e)); }
    }
    return { failing, why: why.join('\n') };
}
for (const row of VS_ROWS) {
    test(`[${row.id}] ${row.title}`, { skip }, () => {
        const e = runRow(row, ROOT);
        if (e) throw e;
    });
}
for (const [id, m] of Object.entries(STUB_MUTS)) {
    test(`[VS ${id}] ${m.what}: ${VS_IDS.join(' ')} each fail`, { skip }, () => {
        const { failing, why } = vsFailing(mutRoot(id, STUB_MUTS));
        assert.deepEqual(failing, VS_IDS, `${id}: the failing VS rows\n${why}`);
    });
}
test(`[VS M-0] revert check: the unmutated private copy passes ${VS_IDS.join(' ')}`, { skip }, () => {
    const { failing, why } = vsFailing(mutRoot('M-0', STUB_MUTS));
    assert.deepEqual(failing, [], why);
});

// ---- DR (ci-160): the one re-run of a row whose drain cat the host stalled ----
// A `cat` shim first on PATH acts only on a drain cat (stdin a FIFO), on one cat per case dir (an atomic mkdir named
// after TMPDIR) and in the first `n` case dirs: `sleep` stalls it past the bound (the watchdog SIGKILLs it), `kill`
// ends it at once by a signal (the reason reads `killed outside the watchdog`). cases() = the case dirs that ran.
function drRow(id, n, act, args = mod2, o = {}) {
    const d = mk('dr'), led = join(d, 'led'), bin = join(d, 'bin');
    mkdirSync(led); mkdirSync(bin);
    const real = ['/bin/cat', '/usr/bin/cat'].find((x) => existsSync(x));
    writeFileSync(join(bin, 'cat'), ['#!/bin/bash', `led=${shq(led)}`, ...fd0GateSh('', 'led', o),
        `if [[ "$fk_k" == pipe ]] && mkdir "$led/\${TMPDIR//\\//_}" 2>/dev/null; then`,
        `  h=("$led"/*); if (( \${#h[@]} <= ${n} )); then ${act}; fi`,
        'fi', `exec ${real} "$@"`, ''].join('\n'));
    chmodSync(join(bin, 'cat'), 0o755);
    const row = S(id, 'the clean stub under the cat shim', args, 2, 0, gClean,
        { env: () => ({ IA_MODULE_PATH: undefined, PATH: `${bin}:${process.env.PATH}` }) });
    return { row, cases: () => { fd0Check(led); return readdirSync(led).length; } };
}
const DR_STALL = 'exec sleep 60';
function drRun(dr, root = ROOT) {   // { e, cases, re }: the reading, the case dirs, the first readings replaced
    const k = RERUNS.length;
    const e = runRow(dr.row, root);
    return { e, cases: dr.cases(), re: RERUNS.slice(k) };
}
const drText = (e) => String(e instanceof Error ? e.message : e);
// [DR once] runs a mutant leg's kind of root (a private copy), where both CI reds were; the other DR rows run ROOT.
test('[DR once] one stall at the 15s bound: the row runs twice and passes; its first reading alone was red (rc 2)',
    { skip }, () => {
        const x = drRun(drRow('DR-once', 1, DR_STALL), mutRoot('M-0'));
        assert.equal(x.e, null, drText(x.e));
        assert.deepEqual([x.cases, x.re.length], [2, 1]);
        assert.ok(x.re[0].e instanceof assert.AssertionError, 'without the re-run the row is red');
        assert.match(drText(x.re[0].e), /^DR-once rc=2\n/);
        assert.ok(drText(x.re[0].e).includes('killed at the 15s bound'), drText(x.re[0].e));
        assert.match(x.re[0].out, DRAIN15);
    });
test('[DR twice] a stall in both runs is the reading: the row fails with the drain text, and there is no third run',
    { skip }, () => {
        const x = drRun(drRow('DR-twice', 9, DR_STALL));
        assert.ok(x.e instanceof assert.AssertionError, 'a second stall passed');
        assert.ok(drText(x.e).includes('killed at the 15s bound'), drText(x.e));
        assert.deepEqual([x.cases, x.re.length], [2, 1]);
    });
for (const [id, why, act, args, text] of [
    ['DR-sig', 'a drain cat killed by a signal, not by the watchdog', 'kill -KILL $$', mod2,
        'killed outside the watchdog'],
    ['DR-16s', 'a stall at another bound (--timeout 16)', DR_STALL,
        (c) => ['--runs', '2', '--timeout', '16', c.mod], 'killed at the 16s bound'],
]) {
    test(`[${id}] no re-run: ${why} reads \`${text}\` and is the reading at once`, { skip }, () => {
        const x = drRun(drRow(id, 1, act, args));
        assert.ok(x.e instanceof assert.AssertionError, `${id}: the row passed`);
        assert.ok(drText(x.e).includes(text), drText(x.e));
        assert.deepEqual([x.cases, x.re.length], [1, 0]);
    });
}
test('[DR fd0] control: a shim that cannot tell its stdin is a FIFO stalls no cat, and the row fails by that name (FD0-UNREAD)',
    { skip }, () => {
        const dr = drRow('DR-fd0', 9, DR_STALL, mod2, { fd0: '/nonexistent/fd/0' }), k = RERUNS.length;
        assert.equal(runRow(dr.row, ROOT), null, 'a cat was stalled: the row did not pass');
        assert.equal(RERUNS.length, k, 'a cat was stalled: the row was run again');
        assert.throws(() => dr.cases(), { name: 'AssertionError',
            message: /^FD0-UNREAD: [1-9][0-9]* cat shim\(s\) could not tell whether their stdin is a FIFO \[[1-9][0-9]* unread/ });
    });
test('[DR text] DRAIN15 takes the canary and the run line with a 137, and no near miss', () => {
    const H = '  NO-VERDICT -- ', C = `${H}protector liveness canary failed (`;
    const D = (x, b = 'killed at the 15s bound') => `fd 1/3 held open by a descendant (drain cat exit ${x}, ${b})`;
    const hit = (l) => DRAIN15.test(`head\n${l}\n\nVERDICT NO-VERDICT\n`);
    for (const l of [`${C}${D('137/0')})`, `${C}${D('0/137')})`, `${H}${D('0/137')} in run 2`,
        `${H}${D('137/137')} in run 11`]) assert.ok(hit(l), l);
    for (const l of [`${C}${D('137/0', 'killed at the 60s bound')})`, `${C}${D('137/0', 'killed at the 115s bound')})`,
        `${C}${D('137/0', 'killed outside the watchdog')})`, `${C}${D('143/0')})`, `${H}${D('0/137')}`,
        `${C}${D('137/0')}) x`, `x${C}${D('137/0')})`, `module  ${C}${D('137/0')})`, `${C}timed out after 15s)`]) {
        assert.ok(!hit(l), l);
    }
});

// ---- DC (G2 B2): the DIE census of the root's CLI section (a text gate, no spawn) ----
// Site keys: `[<case arm>) ]<die text | nl_refuse <label> | nl_dir <label> | need | rep_refuse | v8fl_check | usage |
// self_test>`, ` #<n>` from the 2nd repeat on. UNVERIFIED sites map to the row that pins the earlier refusal.
const DIE_MAP = {
    '--help|--self-test) $a takes no =value': ['U-3', 'U-4'],
    '*) $a must not be empty': ['U-5'],
    'nl_refuse option name': ['U-7', 'M-7'],
    '-h|--help) usage': ['H-1', 'H-2'],
    '--self-test) --self-test takes no other argument': ['U-8', 'U-9', 'U-10'],
    '--self-test) self_test': ['S-1'],
    '--node) --node given more than once': ['N-10'],
    '--node) need': ['U-6'],
    '--node) $a must not be empty': ['N-11'],
    '--runs) --runs given more than once': ['RU-6'],
    '--runs) need': ['RU-7'],
    '--runs) $a must not be empty': ['RU-8'],
    '--timeout) --timeout given more than once': ['TO-5'],
    '--timeout) need': ['TO-6'],
    '--timeout) $a must not be empty': ['TO-7'],
    '--v8-flags) --v8-flags given more than once': ['V8-9'],
    '--v8-flags) need': ['V8-12'],
    '--v8-flags) $a must not be empty': ['V8-13'],
    '--out) --out given more than once': ['O-18'],
    '--out) need': ['O-19'],
    '--out) $a must not be empty': ['O-20'],
    '-*) unknown option: $a$(hint ': ['U-1', 'U-2', 'U-11'],
    'nl_refuse the cwd': ['C-1', 'C-2'],
    'nl_refuse --node': ['N-5', 'N-6', 'N-9'],
    'nl_refuse --runs': ['RU-5'],
    'nl_refuse --timeout': ['TO-4'],
    'nl_refuse --v8-flags': ['V8-8'],
    'nl_refuse MODULE': ['M-6'],
    'nl_refuse --out': ['O-16'],
    'expected exactly 1 MODULE file, got ${#POS[@]} (see --help)': ['M-1', 'M-2'],
    'MODULE not found (or not a readable file): $MOD': ['M-3', 'M-4', 'M-5', 'M-10'],
    '--runs must be 2..20, got \'$RUNS\'': ['RU-1', 'RU-2', 'RU-3', 'RU-4', 'RU-9', 'RU-10', 'RU-11'],
    '--timeout must be 1..300, got \'$TIMEOUT\'': ['TO-1', 'TO-2', 'TO-3', 'TO-8', 'TO-9', 'TO-10'],
    '--v8-flags needs at least one flag, got only blanks': ['V8-1'],
    '--v8-flags takes flags only (each starts with -- and a letter), got \'$f\'': ['V8-2'],
    '--v8-flags must not set $f: conflicts with tool-owned trace flags': ['V8-3', 'V8-4', 'V8-14', 'V8-15', 'V8-16'],
    '--v8-flags must not set $f: node preload/eval/print flag is refused': ['V8-5'],
    [`--v8-flags must not set $f: ${FAM}`]: ['V8-6', 'V8-7'],
    '--out: $OUT is a symlink (refused)': ['O-1', 'O-2', 'O-3'],
    '--out: $OUT exists and is not a directory': ['O-4'],
    '--out: $OUT/raw exists and is not a directory': ['O-5'],
    '--out: $OUT/raw is not readable': ['O-6'],
    '--out: $OUT/raw is a symlink (refused)': ['O-7'],
    '--out: $OUT/raw is not empty (give a new or empty DIR)': ['O-8'],
    '--out: $OUT/report.txt is a symlink (refused)': ['O-9'],
    '--out: cannot write $OUT/report.txt': ['O-10', 'O-11', 'O-12'],
    '--out: $OUT/report.txt has another hard link (refused)': ['O-13'],
    '--out: cannot create $OUT/raw ($OUT_UP is not a writable directory)': ['O-14', 'O-15'],
    'nl_dir --out (resolved)': ['O-17'],
    rep_refuse: ['M-8', 'M-9'],
    'node binary not found: $NODE_BIN': ['N-1'],
    'node binary is not executable: $NODE_RES': ['N-2', 'N-3', 'N-4', 'N-8', 'N-12'],
    // UNVERIFIED: non-posix cd retries a failed logical chdir physically (needs only the search bits -f used)
    'node binary: cannot resolve directory of $NODE_RES': ['N-12'],
    'node binary is not an executable file: $NODE_RES': ['N-13'],
    'nl_refuse --node (resolved)': ['N-7'],
    ['node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the '
        + 'program): $NODE_RES']: ['N-14'],
    'MODULE: cannot resolve directory of $MOD': ['M-10'],   // UNVERIFIED: the cd site, as the node binary one
    'MODULE: cannot resolve directory of $MOD #2': ['M-11'],
    'nl_refuse MODULE (resolved)': ['M-12'],
    'cannot probe $NODE_RES --version': ['P-1'],
    'cannot read version from $NODE_RES': ['P-2'],
    'cannot parse node version: ${GOT_VER//[^ -~]/?}': ['P-3', 'P-4'],
    [`22) ${T22}`]: ['V-22', 'V8-11'],
    '*) Node $NODE_MAJOR: not a measured major for import-audit (24, 26, 27)': ['V-23', 'V-25', 'V-28'],
    v8fl_check: ['V8-10'],
};
// the full die argument (a `$( ... )` with its own quotes kept whole); the site key keeps the short form
const DIE_FULL = /\bdie "((?:[^"\\$]|\\.|\$\((?:[^()]|\([^()]*\))*\)|\$)*)"/g;
function dieSites(src) {   // -> [{ k, arm, line, tpl }] per site of the CLI section (fails closed on a moved bound)
    const ls = src.split('\n');
    const a = ls.filter((l) => /^# CLI PARSING & VALIDATION/.test(l));
    const b = ls.filter((l) => /^TMP_DIR=\$\(mktemp /.test(l));
    assert.equal(a.length, 1, 'DC: the CLI section header must match exactly once');
    assert.equal(b.length, 1, 'DC: the first-write bound (TMP_DIR=$(mktemp ...) must match exactly once');
    const sec = ls.slice(ls.indexOf(a[0]) + 1, ls.indexOf(b[0]));
    const sites = [], seen = new Map();
    const add = (arm, what, line, tpl) => {
        const k0 = arm ? `${arm}) ${what}` : what;
        const n = (seen.get(k0) ?? 0) + 1;
        seen.set(k0, n);
        sites.push({ k: n === 1 ? k0 : `${k0} #${n}`, arm, line, tpl });
    };
    for (const line of sec) {
        if (/^\s*#/.test(line)) continue;
        const code = line.replace(/\s#\s.*$/, '');
        const arm = (/^\s*([^\s()]+)\)\s/.exec(code) ?? [])[1] ?? '';
        const hits = [];
        const full = new Map([...code.matchAll(DIE_FULL)].map((m) => [m.index, m[1]]));
        for (const m of code.matchAll(/\bdie "((?:[^"\\]|\\.)*)"/g)) {
            hits.push([m.index, m[1], { die: full.get(m.index) }]);
        }
        for (const m of code.matchAll(/\b(nl_refuse|nl_dir) "([^"]*)"/g)) {
            hits.push([m.index, `${m[1]} ${m[2]}`, { nl: m[2], via: m[1] }]);
        }
        for (const m of code.matchAll(/(?<![\w-])(need|rep_refuse|v8fl_check|usage|self_test)(?![\w-])/g)) {
            if (code.slice(m.index - 1, m.index) !== '"' && !/^\s*\w+\(\)/.test(code)) {
                hits.push([m.index, m[1], { fn: m[1] }]);
            }
        }
        for (const [, what, tpl] of hits.sort((x, y) => x[0] - y[0])) add(arm, what, line, tpl);
    }
    return sites;
}
// TASK 5 shape pin: the two `cd` sites and the two `-ef` sites, by source line
const SHAPE = {
    'node binary: cannot resolve directory of $NODE_RES': /\$\(cd -- "\$NODE_DIR"/,
    'MODULE: cannot resolve directory of $MOD': /\$\(cd -- "\$MOD_DIR"/,
    'node binary is not an executable file: $NODE_RES': /\s-ef\s/,
    'MODULE: cannot resolve directory of $MOD #2': /\s-ef\s/,
};
function censusProblems(src, map = DIE_MAP) {
    const sites = dieSites(src), keys = sites.map((s) => s.k), p = [];
    const ids = new Set(ROWS.map((r) => r.id));
    for (const k of keys) if (!Object.hasOwn(map, k)) p.push(`site with no row: ${JSON.stringify(k)}`);
    for (const k of Object.keys(map)) {
        if (!keys.includes(k)) p.push(`DIE_MAP key with no site: ${JSON.stringify(k)}`);
    }
    for (const [k, v] of Object.entries(map)) {
        if (v.length === 0) p.push(`${JSON.stringify(k)} maps to 0 rows`);
        for (const id of v) if (!ids.has(id)) p.push(`${JSON.stringify(k)} maps to an unknown row ${id}`);
    }
    const mapped = new Set(Object.values(map).flat());
    for (const r of ROWS) if (r.kind === 'refuse' && !mapped.has(r.id)) p.push(`refuse row ${r.id} maps to no site`);
    for (const [k, re] of Object.entries(SHAPE)) {
        const s = sites.find((x) => x.k === k);
        if (!s || !re.test(s.line)) p.push(`shape: ${JSON.stringify(k)} is not on a ${re} line`);
    }
    return { keys, p };
}
test('[DC-1] DIE census: every refusal site of the CLI section maps to >= 1 row and back', () => {
    const { keys, p } = censusProblems(rd(ROOT));
    assert.equal(keys.length, Object.keys(DIE_MAP).length, `sites ${keys.length}: ${JSON.stringify(keys)}`);
    assert.deepEqual(p, []);
});
const swapOnce = (src, x, y) => {   // exact-once swap of two whole lines
    for (const l of [x, y]) assert.equal(src.split(l).length - 1, 1, `swap anchor ${JSON.stringify(l)}: not once`);
    return src.split(x).join('\0').split(y).join(x).split('\0').join(y);
};
test('[DC-2] DIE census controls: a synthetic die line, one site deleted, the 2 MODULE lines swapped: each red', () => {
    const src = rd(ROOT), at = 'nl_refuse "the cwd" "$PWD"\n';
    assert.equal(src.split(at).length - 1, 1, 'DC-2: the injection anchor must match exactly once');
    const inj = src.split(at).join(`${at}[[ -n "$PWD" ]] || die "ia-140 synthetic census die"\n`);
    assert.deepEqual(censusProblems(inj).p, ['site with no row: "ia-140 synthetic census die"']);
    const del = '    --out) [[ $SEEN_OUT -eq 0 ]] || die "--out given more than once"; ';
    assert.equal(src.split(del).length - 1, 1, 'DC-2: the deletion anchor must match exactly once');
    const { p } = censusProblems(src.split(del).join('    --out) '));
    assert.deepEqual(p, ['DIE_MAP key with no site: "--out) --out given more than once"']);
    const md = 'die "MODULE: cannot resolve directory of $MOD"\n', mk1 = 'MODULE: cannot resolve directory of $MOD';
    const sw = swapOnce(src, `MOD_DIR=$(cd -- "$MOD_DIR" 2>/dev/null && pwd) || ${md}`,
        `[[ "$MOD_ABS" -ef "$MOD" ]] || ${md}`);
    assert.deepEqual(censusProblems(sw).p, [`shape: ${JSON.stringify(mk1)} is not on a ${SHAPE[mk1]} line`,
        `shape: ${JSON.stringify(`${mk1} #2`)} is not on a /\\s-ef\\s/ line`]);
});

// ---- DC REACH (Q-S3-DCREACH (b)): a mapped refuse row's msg matches its site's die template ----
// Template: `$VAR` / `${...}` = .+, `$( ... )` = .* (a hint may print nothing), `\x` = x, the rest literal; whole
// message. `$a` is bound to the site's case arm (`--a|--b` = either, `-*` = -.+, `*` or no arm = .+). Every mapped
// site but usage / self_test has >= 1 refuse row. A call site (need / rep_refuse / v8fl_check) takes the die templates
// of that function's body; nl_refuse / nl_dir <label> take nl_refuse's with `$l` = the label (nl_dir must hand its
// label to nl_refuse). Pinned exempt list: EXACTLY the 2 UNVERIFIED `cd` sites (their rows pin the earlier refusal);
// never widened to pass a row.
const REACH_EXEMPT = ['node binary: cannot resolve directory of $NODE_RES', 'MODULE: cannot resolve directory of $MOD'];
const SYN = (() => {   // a synthetic case for the msg functions (no file is made)
    const dir = '/ia140/c';
    return { dir, bin: `${dir}/bin`, cwd: `${dir}/cwd`, tmp: `${dir}/tmp`, m: `${dir}/m`, o: `${dir}/o`,
        node: `${dir}/bin/node`, mod: `${dir}/m/Mod.mjs`, log: `${dir}/spawn.log` };
})();
const reEsc = (ch) => ch.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const armRe = (arm) => (arm === '' || arm === '*' ? '.+' : arm === '-*' ? '-.+'
    : `(?:${arm.split('|').map((x) => x.split('').map(reEsc).join('')).join('|')})`);
function tplRe(t, arm) {
    let s = '';
    for (let i = 0; i < t.length;) {
        const r = /^(?:\\.|\$\((?:[^()]|\([^()]*\))*\)|\$\{[^}]*\}|\$(?:[A-Za-z_]\w*|[0-9#?@*$!-]))/.exec(t.slice(i));
        if (r) {
            const x = r[0];
            s += x === '$a' || x === '${a}' ? armRe(arm)
                : x[0] === '\\' ? reEsc(x[1]) : x[1] === '(' ? '.*' : '.+';
            i += x.length;
        } else {
            s += reEsc(t[i]);
            i += 1;
        }
    }
    return new RegExp(`^${s}$`, 's');
}
function fnBody(src, name) {   // the lines of `name() {` up to the first `}` line
    const ls = src.split('\n');
    const at = ls.findIndex((l) => l.startsWith(`${name}() {`));
    if (at < 0) return [];
    const end = ls.findIndex((l, i) => i > at && /^}/.test(l));
    return ls.slice(at, end < 0 ? ls.length : end + 1);
}
const fnTpls = (src, name) => fnBody(src, name).filter((l) => !/^\s*#/.test(l))
    .flatMap((l) => [...l.matchAll(DIE_FULL)].map((m) => m[1]));
function siteTpls(src, s) {
    if (s.tpl.die !== undefined) return [s.tpl.die];
    if (s.tpl.nl !== undefined) {
        if (s.tpl.via === 'nl_dir' && !fnBody(src, 'nl_dir').some((l) => /\bnl_refuse "\$1"/.test(l))) return [];
        return fnTpls(src, 'nl_refuse').map((t) => t.split('$l').join(s.tpl.nl.split('$').join('\\$')));
    }
    return fnTpls(src, s.tpl.fn);
}
function reachProblems(src, map = DIE_MAP) {
    const sites = dieSites(src), p = [];
    for (const [k, v] of Object.entries(map)) {
        const s = sites.find((x) => x.k === k);
        if (REACH_EXEMPT.includes(k) || !s) continue;   // a key with no site is the census's finding
        const res = siteTpls(src, s).map((t) => tplRe(t, s.arm));
        const rows = v.map((id) => ROWS.find((r) => r.id === id)).filter((r) => r && r.kind === 'refuse');
        if (!rows.length && !['usage', 'self_test'].includes(s.tpl.fn)) {
            p.push(`REACH: site ${JSON.stringify(k)} has 0 refuse rows`);
        }
        if (rows.length && !res.length) p.push(`REACH: site ${JSON.stringify(k)} has no die template`);
        for (const r of rows) {
            const m = r.msg(SYN);
            if (res.length && !res.some((re) => re.test(m))) {
                p.push(`REACH: row ${r.id} ${JSON.stringify(m)} does not match site ${JSON.stringify(k)}`);
            }
        }
    }
    return p;
}
test('[DC-3] DIE census REACH: every mapped refuse row matches its site\'s die template (2 cd sites exempt)', () => {
    assert.equal(REACH_EXEMPT.length, 2, 'REACH_EXEMPT is pinned to exactly the 2 UNVERIFIED cd sites');
    for (const k of REACH_EXEMPT) {
        assert.ok(Object.hasOwn(DIE_MAP, k) && /cd --/.test(SHAPE[k]?.source ?? ''), `exempt ${k}: not a cd site`);
    }
    assert.deepEqual(reachProblems(rd(ROOT)), []);
});
test('[DC-4] DIE census REACH controls: the r1 map (N-12 / M-10 / M-6 + C-1 on the 3 reached sites), a row of another '
    + 'arm on a `$a` template (die / need), a site with 0 refuse rows: each red', () => {
    const src = rd(ROOT);
    const r1 = { ...DIE_MAP, 'node binary is not an executable file: $NODE_RES': ['N-12'],
        'MODULE: cannot resolve directory of $MOD #2': ['M-10'], 'nl_refuse MODULE (resolved)': ['M-6', 'C-1'] };
    const nl = (t) => JSON.stringify(`${t}: ${NLT}`);
    assert.deepEqual(reachProblems(src, r1), [
        `REACH: row N-12 ${JSON.stringify(notExec(j(SYN, 'ns', 'node')))} does not match site `
            + `${JSON.stringify('node binary is not an executable file: $NODE_RES')}`,
        `REACH: row M-10 ${JSON.stringify(notFound(j(SYN, 'ns', 'Mod.mjs')))} does not match site `
            + `${JSON.stringify('MODULE: cannot resolve directory of $MOD #2')}`,
        `REACH: row M-6 ${nl('MODULE')} does not match site ${JSON.stringify('nl_refuse MODULE (resolved)')}`,
        `REACH: row C-1 ${nl('the cwd')} does not match site ${JSON.stringify('nl_refuse MODULE (resolved)')}`,
    ]);
    assert.deepEqual(censusProblems(src, r1).p,
        ['refuse row M-11 maps to no site', 'refuse row M-12 maps to no site', 'refuse row N-13 maps to no site']);
    // `$a` is the arm's own option (shared templates), and a site with no refuse row is red
    const one = (k, id) => reachProblems(src, { ...DIE_MAP, [k]: [id] });
    const no = (id, msg, k) => [`REACH: row ${id} ${JSON.stringify(msg)} does not match site ${JSON.stringify(k)}`];
    const empty = '--runs) $a must not be empty';
    assert.deepEqual(one(empty, 'N-11'), no('N-11', '--node must not be empty', empty));
    assert.deepEqual(one('--runs) need', 'U-6'), no('U-6', '--node needs a value', '--runs) need'));
    assert.deepEqual(one('--runs) need', 'H-1'), ['REACH: site "--runs) need" has 0 refuse rows']);
});
