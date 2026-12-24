// test/heap-count-diff-cli.test.mjs -- hcd G2a B1 (PLAN-G2a T1 + T2, ASSERTIONS 1-3, A-R1DEV rows, REVIEW-B2-r1
// NON-BLOCKING 3): every refusal of the heap-count-diff root's option section, the --out report.txt / raw refusals,
// the v8flags allowlist rows, the accept rows (spawn budget), a DIE census, and one mutant per refusal family.
//   Fake node (bash, written per case): appends one line per call (its arguments, NL / CR shown as `?`) to the case's
//   spawn.log; --version -> v26.8.2; --v8-options -> the tracked fixture test/fixtures/v8flags/v8-options.v26.8.2.txt;
//   a driver call (it has `--require <..>/heapcount.cjs`) writes `N <ctor> <n>` per name of HC_CTORS, `B 1000` and
//   `R ok` to fd 3 from a per-case table (n by driver file name), and a snap.heapsnapshot into HC_DIR when HC_KEEP is 1;
//   any other call exits 97 with a line on stderr. No real node runs the tool in this file.
//   ROWS (one table, one loop):
//     R-* refusal rows: rc 2, stdout '', stderr exactly `heap-count-diff: <msg>\nVERDICT NO-VERDICT\n`, the exact call
//       list (0 calls before the first spawn; the two V8 allowlist stages 2 calls), the case tree (path, kind, size,
//       mode, sha256 of every entry) unchanged, the private TMPDIR empty. Families: --ctor (incl. the A-R1DEV rows
//       `Foo,` / `Foo,,Bar` / `Foo,Foo`), --runs, DRIVERs, option parse, --self-test / --help, --v8-flags (before any
//       spawn; `--experimental-default-config-file` with 0 spawns), --node, newline / CR in every value and name, --out.
//     O-* --out rows (hard link, symlink, -ef before / after DRIVER, raw a symlink / not empty / a file, chmod rows).
//     A-* allowlist rows: exactly the --version and --v8-options calls (--log-all, a multi-flag value, node options, a
//       numeric flag without a value, a bool with a value, --no- on a number, a trace flag), plus the node's own
//       failures on those two calls.
//     K-* accept rows: --runs 2 / default / 3 / 20 = 6 / 6 / 8 / 42 calls (2 + 2 x RUNS), the runs alternate
//       before / after, the head names before then after, one allowed tuning flag, a run reads the caller's stdin,
//       the verdict lines, the --out file set.
//   DC census: every `die "..."` / nl_refuse / nl_dir label of the root's option section maps to >= 1 row id or is named
//   in UNREACHED with the reason; controls: one injected site, one removed site.
//   T2 mutants: one exact-once split / join edit of a private copy of the root per family; an anchor that does not
//   match exactly once FAILS the row by name; each kill row passes unmutated and fails mutated, on the named defect.
// Expected texts are typed by hand from the plan / T0 facts, never read from the code under test.
// Old code: HEAD with no root heap-count-diff.sh: every root row fails (bash exit 127), none skips.
// Spawns only through capSync. No timing assertion. One mkdtemp top (removed in after()); a private dir and TMPDIR per case.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import {
    mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, chmodSync, realpathSync, symlinkSync,
    linkSync, readdirSync, lstatSync, readlinkSync, renameSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = fileURLToPath(import.meta.url);
const PKG = join(dirname(HERE), '..');
const ROOT = join(PKG, 'heap-count-diff.sh');
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const BASH = existsSync('/bin/bash') ? '/bin/bash' : '/usr/bin/bash';
const OPTS_FIX = join(PKG, 'test', 'fixtures', 'v8flags', 'v8-options.v26.8.2.txt');
const CI_STRICT = process.env.CI === 'true';
const UID0 = typeof process.getuid === 'function' && process.getuid() === 0;
const PERMSKIP = UID0 && !CI_STRICT ? 'uid 0: a chmod cannot deny root, the row cannot hold' : false;
const NLT = 'a newline or a CR is not allowed (it would forge report lines)';
const HDR1 = 'heap-count-diff.sh -- live OBJECT COUNTS per constructor name at driver exit, DRIVER_BEFORE vs DRIVER_AFTER, on one';

function cleanEnv(extra = {}) {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_')) e[k] = undefined;
    for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_V8_COVERAGE', 'EDITOR', 'VISUAL', 'GIT_EDITOR',
        'GIT_SEQUENCE_EDITOR', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'NODE_TEST_CONTEXT', 'TMPDIR', 'OUTDIR',
        'POSIXLY_CORRECT', 'SHELLOPTS', 'BASHOPTS', 'BASH_ENV', 'ENV', 'CDPATH', 'HC_DIR', 'HC_CTORS', 'HC_KEEP']) {
        e[k] = undefined;   // never a bare delete: npm test exports NODE and the root reads $NODE
    }
    e.GIT_CONFIG_GLOBAL = '/dev/null';
    e.GIT_CONFIG_NOSYSTEM = '1';
    return { ...e, ...extra };
}
const spawn = (cmd, args, opts, what, cap = 60000) =>
    capSync(cmd, args, { encoding: 'utf8', env: cleanEnv(), maxBuffer: 1 << 26, ...opts }, cap, what);

let TOP = null, seq = 0;
function mkTop() { if (TOP === null) TOP = realpathSync(mkdtempSync(join(tmpdir(), 'hcd-cli-'))); return TOP; }
function mk(name) { const d = join(mkTop(), `${name}-${++seq}`); mkdirSync(d, { recursive: true }); return d; }
before(() => { mkTop(); });
after(() => {
    const top = TOP;
    if (top !== null) rmSync(top, { recursive: true, force: true });
    TOP = null;
    assert.ok(top === null || !existsSync(top), `A5: the mkdtemp top ${top} was not removed`);
});

const rd = (p) => readFileSync(p, 'utf8');
const sha = (b) => createHash('sha256').update(b).digest('hex');
const msgOf = (r) => `rc=${r.status}\n--- stdout\n${JSON.stringify(r.stdout)}\n--- stderr\n${JSON.stringify(r.stderr)}`;
const shq = (s) => `'${s.split("'").join("'\\''")}'`;
const j = (c, ...p) => join(c.dir, ...p);

// ---- fake node, cases ----
function fakeText(c, o) {
    const n = o.n ?? { 'before.cjs': 1000, 'after.cjs': 1000 };
    const ver = o.ver === 'exit1' ? 'exit 1' : "printf 'v26.8.2\\n'; exit 0";
    const v8 = {
        fixture: `cat ${shq(OPTS_FIX)}; exit 0`, exit1: 'exit 1', empty: 'exit 0', junk: "printf 'nothing here\\n'; exit 0",
    }[o.v8 ?? 'fixture'];
    return ['#!/bin/bash', 'l="$*"; l=${l//$\'\\n\'/?}; l=${l//$\'\\r\'/?}', `printf '%s\\n' "$l" >> ${shq(c.log)}`,
        'case "$1" in', `  --version) ${ver} ;;`, `  --v8-options) ${v8} ;;`, 'esac',
        'drv=0; for a in "$@"; do case "$a" in */heapcount.cjs) drv=1 ;; esac; done',
        'if [[ $drv == 1 ]]; then',
        ...(o.stdin ? [`  cat >> ${shq(j(c, 'stdin.got'))}`] : []),
        '  b=${!#}; b=${b#./}; n=0', '  case "$b" in',
        ...Object.entries(n).map(([k, v]) => `    ${k}) n=${v} ;;`), '  esac',
        '  if [[ "$HC_KEEP" == 1 ]]; then printf "snap\\n" > "$HC_DIR/snap.heapsnapshot"; fi',
        '  IFS=,; for c in $HC_CTORS; do printf "N %s %s\\n" "$c" "$n" >&3; done; unset IFS',
        '  printf "B 1000\\n" >&3; printf "R ok\\n" >&3; exit 0', 'fi',
        'echo "fake node: unrecognised call: $*" >&2', 'exit 97', ''].join('\n');
}
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// one case: dir/{bin/node, cwd, tmp, drv/before.cjs, drv/after.cjs}; dir/o is never created by a refused run
function mkCase(o = {}) {
    const dir = mk('c');
    const c = { dir, bin: join(dir, 'bin'), cwd: join(dir, 'cwd'), tmp: join(dir, 'tmp'), drv: join(dir, 'drv'),
        o: join(dir, 'o'), log: join(dir, 'spawn.log') };
    for (const d of [c.bin, c.cwd, c.tmp, c.drv]) mkdirSync(d, { recursive: true });
    c.node = join(c.bin, 'node');
    writeFileSync(c.node, fakeText(c, o)); chmodSync(c.node, 0o755);
    c.b = join(c.drv, 'before.cjs'); writeFileSync(c.b, 'before driver\n');
    c.a = join(c.drv, 'after.cjs'); writeFileSync(c.a, 'after driver\n');
    const re = new RegExp(`${escRe(c.tmp)}/heap-count-diff\\.[A-Za-z0-9]{6}/`, 'g');
    c.calls = () => (existsSync(c.log) ? rd(c.log).split('\n').slice(0, -1).map((l) => l.replace(re, '<T>/')) : []);
    return c;
}
// every entry under the case dir but spawn.log / stdin.got (recursive, sorted): kind, size, mode, sha256
function tree(c) {
    const out = [];
    const walk = (rel) => {
        let names;
        try { names = readdirSync(rel === '' ? c.dir : join(c.dir, rel)).sort(); } catch { return; }
        for (const n of names) {
            const p = rel === '' ? n : `${rel}/${n}`;
            if (p === 'spawn.log' || p === 'stdin.got') continue;
            const abs = join(c.dir, p);
            const s = lstatSync(abs);
            const mode = (s.mode & 0o7777).toString(8);
            if (s.isSymbolicLink()) out.push(`${JSON.stringify(p)} l ${readlinkSync(abs)}`);
            else if (s.isDirectory()) { out.push(`${JSON.stringify(p)} d ${mode}`); walk(p); }
            else {
                let h = 'unreadable';
                try { h = sha(readFileSync(abs)); } catch { /* mode 000 */ }
                out.push(`${JSON.stringify(p)} f ${s.size} ${mode} ${h}`);
            }
        }
    };
    walk('');
    return out;
}

// ---- the rows ----
const V = ['--version', '--v8-options'];
const CALLS = { 0: [], 1: ['--version'], 2: V };
const D = (name, fl = '') => `${fl}--no-concurrent-recompilation --require <T>/heapcount.cjs ./${name}`;
const runs = (n, fl = '') => {
    const o = [...V];
    for (let k = 0; k < n; k++) o.push(D('before.cjs', fl), D('after.cjs', fl));
    return o;
};
const R = (id, title, args, m, more = {}) => ({ id, title, kind: 'refuse', args, msg: m, calls: 0, ...more });
const K = (id, title, args, more = {}) => ({ id, title, kind: 'accept', args, rc: 0, calls: () => runs(2), ...more });
const N = (c) => ['--node', c.node];
const DR = (c) => [c.b, c.a];
const std = (c, ...mid) => [...N(c), '--ctor', 'Foo', ...mid, ...DR(c)];
const ctorRow = (id, v, m) => R(id, `--ctor ${JSON.stringify(v)}`, (c) => [...N(c), '--ctor', v, ...DR(c)], m);
const runsRow = (id, v, m) => R(id, `--runs ${JSON.stringify(v)}`, (c) => std(c, '--runs', v), m);
const RUNS_MSG = (v) => `--runs must be an integer in [2, 20] (null control), got '${v}'`;
const EMPTY_MSG = (v) => `--ctor: an empty name (a leading, trailing or double comma) in '${v}'`;
const v8Row = (id, v, m, more = {}) => R(id, `--v8-flags ${JSON.stringify(v)}`, (c) => std(c, '--v8-flags', v), m, more);
const mns = (f, why) => `--v8-flags must not set ${f}: ${why}`;
const ALLOW = (f) => mns(f, "only V8 tuning flags of this node binary are accepted (node's own options, and V8 flags that log, trace, print, profile, dump or take a file or path, are refused)");
const WHY_REC = 'the script sets --no-concurrent-recompilation itself';
const WHY_STR = "--stress-concurrent-inlining implies --concurrent-recompilation in V8, which overrides the script's --no-concurrent-recompilation (every spelling of the flag is refused)";
const WHY_PRE = "it loads a module of yours into the measured process (a preload or a module loader; a --require one runs ahead of the script's own --require <tmp>/heapcount.cjs)";
const WHY_ENV = 'it loads environment variables or node options from a file (e.g. a NODE_OPTIONS preload) into the measured process';
const WHY_EVA = 'it runs code of yours in the measured process instead of the driver (node evaluates it; the driver becomes argv and never runs)';
const allowRow = (id, v, more = {}) => R(id, `--v8-flags ${JSON.stringify(v)} (allowlist)`, (c) => std(c, '--v8-flags', v),
    ALLOW(v.split(' ').pop()), { calls: 2, ...more });
// setups
const oDir = (c) => mkdirSync(c.o);
const outArgs = (c) => std(c, '--out', c.o);
const hardlink = (c) => { oDir(c); writeFileSync(j(c, 'twin.txt'), 'twin\n'); linkSync(j(c, 'twin.txt'), join(c.o, 'report.txt')); };
const outRow = (id, title, setup, m, more = {}) => R(id, title, outArgs, m, { setup, ...more });
const nodeRow = (id, title, v, m, more = {}) => R(id, title, (c) => ['--node', typeof v === 'function' ? v(c) : v, '--ctor', 'Foo', ...DR(c)], m, more);
const nlRow = (id, title, args, label) => R(id, title, args, `${label}: ${NLT}`);

// <dir>/<name> -> <dir>/<real>/sub: `<name>/..` is <real> physically, <dir> logically
const dotdot = (c, name, real) => { mkdirSync(j(c, real, 'sub'), { recursive: true }); symlinkSync(j(c, real, 'sub'), j(c, name)); };
const nodeAt = (d) => { mkdirSync(d); writeFileSync(join(d, 'node'), '#!/bin/bash\nexit 0\n'); chmodSync(join(d, 'node'), 0o755); };
const ROWS = [
    // --ctor (T1, A-R1DEV)
    R('R-ctor-none', 'no --ctor', (c) => [...N(c), ...DR(c)], 'need --ctor LIST (constructor names, comma separated; see --help)'),
    R('R-ctor-empty-val', "--ctor ''", (c) => [...N(c), '--ctor', '', ...DR(c)], '--ctor needs a non-empty value'),
    ctorRow('R-ctor-1x', '1x', "--ctor: each name must be an identifier, got '1x'"),
    ctorRow('R-ctor-dash', 'a-b', "--ctor: each name must be an identifier, got 'a-b'"),
    ctorRow('R-ctor-space', 'a b', "--ctor: each name must be an identifier, got 'a b'"),
    ctorRow('R-ctor-trail', 'Foo,', EMPTY_MSG('Foo,')),
    ctorRow('R-ctor-dbl', 'Foo,,Bar', EMPTY_MSG('Foo,,Bar')),
    ctorRow('R-ctor-lead', ',Foo', EMPTY_MSG(',Foo')),
    ctorRow('R-ctor-dup', 'Foo,Foo', '--ctor: Foo given twice'),
    ctorRow('R-ctor-dup3', 'Foo,Bar,Foo', '--ctor: Foo given twice'),
    R('R-ctor-twice', '--ctor twice', (c) => [...N(c), '--ctor', 'Foo', '--ctor', 'Bar', ...DR(c)], '--ctor given twice'),
    R('R-ctor-noval', '--ctor last, no value', (c) => [...N(c), ...DR(c), '--ctor'], '--ctor needs a value'),
    // --runs
    runsRow('R-runs-1', '1', RUNS_MSG('1')), runsRow('R-runs-21', '21', RUNS_MSG('21')), runsRow('R-runs-abc', 'abc', RUNS_MSG('abc')),
    runsRow('R-runs-frac', '3.5', RUNS_MSG('3.5')), runsRow('R-runs-100', '100', RUNS_MSG('100')),
    runsRow('R-runs-neg', '-1', RUNS_MSG('-1')), runsRow('R-runs-0', '0', RUNS_MSG('0')),
    runsRow('R-runs-empty', '', '--runs needs a non-empty value'),
    R('R-runs-twice', '--runs twice', (c) => std(c, '--runs', '2', '--runs', '3'), '--runs given twice'),
    R('R-runs-noval', '--runs last, no value', (c) => [...std(c), '--runs'], '--runs needs a value'),
    // DRIVERs
    R('R-drv-0', 'no DRIVER', (c) => [...N(c), '--ctor', 'Foo'], 'need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got 0 (see --help)'),
    R('R-drv-1', '1 DRIVER', (c) => [...N(c), '--ctor', 'Foo', c.b], 'need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got 1 (see --help)'),
    R('R-drv-3', '3 DRIVERs', (c) => [...std(c), c.a], 'need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got 3 (see --help)'),
    R('R-drv-missing-before', 'DRIVER_BEFORE missing', (c) => [...N(c), '--ctor', 'Foo', j(c, 'drv', 'nope.cjs'), c.a],
        (c) => `DRIVER (before) not found (or not a readable file): ${j(c, 'drv', 'nope.cjs')}`),
    R('R-drv-missing-after', 'DRIVER_AFTER missing', (c) => [...N(c), '--ctor', 'Foo', c.b, j(c, 'drv', 'nope.cjs')],
        (c) => `DRIVER (after) not found (or not a readable file): ${j(c, 'drv', 'nope.cjs')}`),
    R('R-drv-dir', 'DRIVER_AFTER a directory', (c) => [...N(c), '--ctor', 'Foo', c.b, c.drv],
        (c) => `DRIVER (after) not found (or not a readable file): ${c.drv}`),
    R('R-drv-unreadable', 'DRIVER_BEFORE mode 000', DR_ARGS_STD(), (c) => `DRIVER (before) not found (or not a readable file): ${c.b}`,
        { setup: (c) => chmodSync(c.b, 0), perm: true }),
    nlRow('R-drv-nl-lf', 'a LF in a DRIVER name', (c) => [...N(c), '--ctor', 'Foo', c.b, 'x\ny.cjs'], 'DRIVER'),
    nlRow('R-drv-nl-cr', 'a CR in a DRIVER name', (c) => [...N(c), '--ctor', 'Foo', c.b, 'x\ry.cjs'], 'DRIVER'),
    // option parse
    R('R-unk-bogus', 'unknown option', (c) => std(c, '--bogus'), 'unknown option --bogus (see --help)'),
    R('R-unk-ctors', 'unknown option, hint --ctor', (c) => ['--ctors', 'Foo', ...DR(c)], 'unknown option --ctors (did you mean --ctor?) (see --help)'),
    R('R-unk-run', 'unknown option, hint --runs', (c) => ['--run', '3', ...DR(c)], 'unknown option --run (did you mean --runs?) (see --help)'),
    R('R-unk-short', 'unknown short option', (c) => std(c, '-x'), 'unknown option -x (see --help)'),
    nlRow('R-unk-nl-lf', 'a LF in an option name', (c) => std(c, '--bad\nopt'), 'unknown option'),
    nlRow('R-unk-nl-cr', 'a CR in an option name', (c) => std(c, '--bad\ropt'), 'unknown option'),
    R('R-st-other', '--self-test with an option', () => ['--self-test', '--ctor', 'Foo'], '--self-test takes no other argument'),
    R('R-st-pos', '--self-test with a positional', (c) => ['--self-test', c.b], '--self-test takes no other argument'),
    R('R-st-eq', '--self-test=1', () => ['--self-test=1'], '--self-test takes no value'),
    R('R-help-eq', '--help=x', () => ['--help=x'], '--help takes no value'),
    // --v8-flags, refused before any spawn
    R('R-v8-empty', "--v8-flags ''", (c) => std(c, '--v8-flags', ''), '--v8-flags needs a non-empty value'),
    R('R-v8-noval', '--v8-flags last, no value', (c) => [...std(c), '--v8-flags'], '--v8-flags needs a value'),
    R('R-v8-twice', '--v8-flags twice', (c) => std(c, '--v8-flags', '--max-lazy', '--v8-flags', '--max-lazy'), '--v8-flags given twice'),
    v8Row('R-v8-blank', ' ', '--v8-flags needs at least one flag, got only blanks'),
    v8Row('R-v8-bare', 'x', "--v8-flags takes flags only (each starts with -- and a letter), got 'x'"),
    v8Row('R-v8-single', '-x', "--v8-flags takes flags only (each starts with -- and a letter), got '-x'"),
    v8Row('R-v8-digit', '--1x', "--v8-flags takes flags only (each starts with -- and a letter), got '--1x'"),
    v8Row('R-v8-rec', '--no-concurrent-recompilation', mns('--no-concurrent-recompilation', WHY_REC)),
    v8Row('R-v8-rec-us', '--concurrent_recompilation', mns('--concurrent_recompilation', WHY_REC)),
    v8Row('R-v8-stress', '--stress-concurrent-inlining', mns('--stress-concurrent-inlining', WHY_STR)),
    v8Row('R-v8-stress-us', '--stress_concurrent_inlining', mns('--stress_concurrent_inlining', WHY_STR)),
    v8Row('R-v8-require', '--require=x', mns('--require=x', WHY_PRE)),
    v8Row('R-v8-import', '--import=x', mns('--import=x', WHY_PRE)),
    v8Row('R-v8-loader', '--loader=x', mns('--loader=x', WHY_PRE)),
    v8Row('R-v8-xloader', '--experimental-loader=x', mns('--experimental-loader=x', WHY_PRE)),
    v8Row('R-v8-envfile', '--env-file=x', mns('--env-file=x', WHY_ENV)),
    v8Row('R-v8-xcfg', '--experimental-config-file=x', mns('--experimental-config-file=x', WHY_ENV)),
    v8Row('R-v8-xdef', '--experimental-default-config-file', mns('--experimental-default-config-file', WHY_ENV)),
    v8Row('R-v8-eval', '--eval=1', mns('--eval=1', WHY_EVA)),
    v8Row('R-v8-print', '--print=1', mns('--print=1', WHY_EVA)),
    v8Row('R-v8-second', '--max-lazy --require=x', mns('--require=x', WHY_PRE)),
    // --v8-flags allowlist (H-BUILD): refused after --version and --v8-options, 0 driver calls
    allowRow('A-logall', '--log-all'), allowRow('A-multi', '--max-lazy --log-all'), allowRow('A-trace', '--trace-gc'),
    allowRow('A-nodeopt', '--cpu-prof'), allowRow('A-int-noval', '--stack-size'), allowRow('A-bool-val', '--max-lazy=1'),
    allowRow('A-nospace', '--nomax-lazy'), allowRow('A-neg-int', '--no-stack-size'), allowRow('A-own', '--ctor=Foo'),
    R('A-logall-out', '--log-all with a new --out DIR: refused before DIR is made', (c) => std(c, '--v8-flags', '--log-all', '--out', c.o), ALLOW('--log-all'), { calls: 2 }),
    R('A-ver-fail', '--version exits 1', std, (c) => `cannot run ${c.node} --version`, { calls: 1, fake: { ver: 'exit1' } }),
    R('A-opts-fail', '--v8-options exits 1', std, (c) => `cannot run ${c.node} --v8-options`, { calls: 2, fake: { v8: 'exit1' } }),
    R('A-opts-empty', '--v8-options prints nothing', std, (c) => `${c.node} --v8-options printed nothing`, { calls: 2, fake: { v8: 'empty' } }),
    R('A-opts-junk', '--v8-options lists no flag', std, (c) => `${c.node} --v8-options lists no V8 flag`, { calls: 2, fake: { v8: 'junk' } }),
    // --node
    R('R-node-noval', '--node last, no value', (c) => ['--ctor', 'Foo', ...DR(c), '--node'], '--node needs a value'),
    nodeRow('R-node-notfound', 'bare name not on PATH', 'hcd-no-such-node-xyz', 'node binary not found: hcd-no-such-node-xyz'),
    nodeRow('R-node-builtin', 'bare name that is a builtin', 'cd', 'node binary is not a file on PATH (a function, alias or builtin?): cd -> cd'),
    nodeRow('R-node-nonexec', 'a file without the exec bit', (c) => j(c, 'nx'), (c) => `node binary is not an executable file: ${j(c, 'nx')}`,
        { setup: (c) => writeFileSync(j(c, 'nx'), '#!/bin/bash\nexit 0\n') }),
    nodeRow('R-node-dir', 'a directory', (c) => c.bin, (c) => `node binary is not an executable file: ${c.bin}`),
    nodeRow('R-node-slash', 'a path with a slash that is missing', '/nonexistent/hcd-node', 'node binary is not an executable file: /nonexistent/hcd-node'),
    nodeRow('R-node-eq', 'an = in the resolved path', (c) => j(c, 'a=b', 'node'),
        (c) => `node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): ${j(c, 'a=b', 'node')}`,
        { setup: (c) => { mkdirSync(j(c, 'a=b')); writeFileSync(j(c, 'a=b', 'node'), '#!/bin/bash\nexit 0\n'); chmodSync(j(c, 'a=b', 'node'), 0o755); } }),
    nodeRow('R-node-cd', 'a bare name in a PATH directory whose name ends in a LF', 'hcd-n', (c) => `node binary: cannot resolve the directory of ${j(c, 'p\n')}/hcd-n`,
        { setup: (c) => { nodeAt(j(c, 'p\n')); renameSync(j(c, 'p\n', 'node'), j(c, 'p\n', 'hcd-n')); }, env: (c) => ({ PATH: `${j(c, 'p\n')}:${process.env.PATH}` }) }),
    // a symlink before '..' (the logical and the physical directory differ): the resolved name is checked, not only the raw one
    R('R-drv-dotdot', "a symlink before '..' in a DRIVER path", (c) => [...N(c), '--ctor', 'Foo', `${c.dir}/s/../x.cjs`, c.a],
        (c) => `DRIVER (before): cannot resolve the directory of ${c.dir}/s/../x.cjs (a symlink before '..'?)`,
        { setup: (c) => { dotdot(c, 's', 'real'); writeFileSync(j(c, 'real', 'x.cjs'), 'x\n'); writeFileSync(j(c, 'x.cjs'), 'decoy\n'); } }),
    nodeRow('R-node-dotdot', "a symlink before '..' in --node", (c) => `${c.dir}/s/../bin/node`,
        (c) => `node binary is not an executable file: ${c.dir}/s/../bin/node`, { setup: (c) => { dotdot(c, 's', 'real'); nodeAt(j(c, 'real', 'bin')); } }),
    { ...nlRow('R-nl-node-res', 'a LF in the resolved --node', (c) => ['--node', `${c.dir}/s/../b/node`, '--ctor', 'Foo', ...DR(c)], '--node (resolved)'),
        setup: (c) => { dotdot(c, 's', 'N\nL'); nodeAt(j(c, 'N\nL', 'b')); } },
    { ...nlRow('R-nl-node-res-eq', 'a LF and an = in the resolved --node', (c) => ['--node', `${c.dir}/s/../a=b/node`, '--ctor', 'Foo', ...DR(c)], '--node (resolved)'),
        setup: (c) => { dotdot(c, 's', 'N\nL'); nodeAt(j(c, 'N\nL', 'a=b')); } },
    { ...nlRow('R-nl-drv-res', 'a LF in the resolved DRIVER', (c) => [...N(c), '--ctor', 'Foo', c.b, `${c.dir}/s/../b/x.cjs`], 'DRIVER (resolved)'),
        setup: (c) => { dotdot(c, 's', 'N\nL'); mkdirSync(j(c, 'N\nL', 'b')); writeFileSync(j(c, 'N\nL', 'b', 'x.cjs'), 'x\n'); } },
    { ...nlRow('R-nl-out-res', 'a LF in the resolved --out', (c) => std(c, '--out', `${c.dir}/s/../o`), '--out (resolved)'),
        setup: (c) => dotdot(c, 's', 'N\nL') },
    // newline / CR in every raw value
    nlRow('R-nl-runs-lf', 'a LF in --runs', (c) => std(c, '--runs', '3\n'), '--runs'),
    nlRow('R-nl-runs-cr', 'a CR in --runs', (c) => std(c, '--runs', '3\r'), '--runs'),
    nlRow('R-nl-v8-lf', 'a LF in --v8-flags', (c) => std(c, '--v8-flags', '--max-lazy\n--max-lazy'), '--v8-flags'),
    nlRow('R-nl-v8-cr', 'a CR in --v8-flags', (c) => std(c, '--v8-flags', '--x\r'), '--v8-flags'),
    nlRow('R-nl-node-lf', 'a LF in --node', (c) => ['--node', 'a\nb', '--ctor', 'Foo', ...DR(c)], '--node'),
    nlRow('R-nl-node-cr', 'a CR in --node', (c) => ['--node', 'a\rb', '--ctor', 'Foo', ...DR(c)], '--node'),
    nlRow('R-nl-ctor-lf', 'a LF in --ctor', (c) => [...N(c), '--ctor', 'Foo\nBar', ...DR(c)], '--ctor'),
    nlRow('R-nl-ctor-cr', 'a CR in --ctor', (c) => [...N(c), '--ctor', 'Foo\rBar', ...DR(c)], '--ctor'),
    nlRow('R-nl-out-lf', 'a LF in --out', (c) => std(c, '--out', `${c.o}\n`), '--out'),
    nlRow('R-nl-out-cr', 'a CR in --out', (c) => std(c, '--out', `${c.o}\r`), '--out'),
    { ...nlRow('R-nl-cwd', 'a LF in the cwd', std, 'the cwd'), setup: (c) => { c.cwd = j(c, 'cw\nd'); mkdirSync(c.cwd); } },
    // --out (O-*): report.txt, raw/
    outRow('O-hardlink', 'report.txt has another hard link', hardlink, (c) => `--out: ${c.o}/report.txt has another hard link (refused: the write would change that file too)`),
    outRow('O-symlink', 'report.txt a symlink', (c) => { oDir(c); writeFileSync(j(c, 'target.txt'), 'target\n'); symlinkSync(j(c, 'target.txt'), join(c.o, 'report.txt')); },
        (c) => `--out: ${c.o}/report.txt is a symlink (refused: the write would follow it)`),
    outRow('O-ef-before-hl', 'report.txt is a hard link of DRIVER_BEFORE', (c) => { oDir(c); linkSync(c.b, join(c.o, 'report.txt')); },
        (c) => `--out: ${c.o}/report.txt is the DRIVER (before) ${c.b}`),
    outRow('O-ef-after-hl', 'report.txt is a hard link of DRIVER_AFTER', (c) => { oDir(c); linkSync(c.a, join(c.o, 'report.txt')); },
        (c) => `--out: ${c.o}/report.txt is the DRIVER (after) ${c.a}`),
    outRow('O-ef-before-sl', 'report.txt is a symlink to DRIVER_BEFORE', (c) => { oDir(c); symlinkSync(c.b, join(c.o, 'report.txt')); },
        (c) => `--out: ${c.o}/report.txt is the DRIVER (before) ${c.b}`),
    outRow('O-raw-symlink', 'raw a symlink to a dir', (c) => { oDir(c); mkdirSync(j(c, 'real')); symlinkSync(j(c, 'real'), join(c.o, 'raw')); },
        (c) => `--out: ${c.o}/raw is a symlink (refused: the writes would follow it)`),
    outRow('O-raw-nonempty', 'raw not empty', (c) => { mkdirSync(join(c.o, 'raw'), { recursive: true }); writeFileSync(join(c.o, 'raw', 'x'), 'x\n'); },
        (c) => `--out: ${c.o}/raw is not empty (give a new or empty DIR)`),
    outRow('O-raw-file', 'raw a regular file', (c) => { oDir(c); writeFileSync(join(c.o, 'raw'), 'x\n'); },
        (c) => `--out: ${c.o}/raw exists and is not a directory`),
    outRow('O-out-file', '--out a regular file', (c) => writeFileSync(c.o, 'x\n'), (c) => `--out: ${c.o} exists and is not a directory`),
    outRow('O-raw-unreadable', 'raw mode 000', (c) => { mkdirSync(join(c.o, 'raw'), { recursive: true }); chmodSync(join(c.o, 'raw'), 0); },
        (c) => `--out: ${c.o}/raw is not readable`,
        { perm: true, cleanup: (c) => chmodSync(join(c.o, 'raw'), 0o755) }),
    outRow('O-raw-ro', 'raw mode 555', (c) => { mkdirSync(join(c.o, 'raw'), { recursive: true }); chmodSync(join(c.o, 'raw'), 0o555); },
        (c) => `--out: cannot create ${c.o}/raw/before and ${c.o}/raw/after (${c.o}/raw is not a writable directory)`,
        { perm: true, cleanup: (c) => chmodSync(join(c.o, 'raw'), 0o755) }),
    outRow('O-out-ro', '--out mode 555', (c) => { oDir(c); chmodSync(c.o, 0o555); }, (c) => `--out: cannot write ${c.o}/report.txt`,
        { perm: true, cleanup: (c) => chmodSync(c.o, 0o755) }),
    outRow('O-report-ro', 'report.txt mode 444', (c) => { oDir(c); writeFileSync(join(c.o, 'report.txt'), 'old\n'); chmodSync(join(c.o, 'report.txt'), 0o444); },
        (c) => `--out: cannot write ${c.o}/report.txt`, { perm: true }),
    // accept rows (K-*): the spawn budget 2 + 2 x RUNS, the order, the verdict lines
    K('K-help', '-h: rc 2, the header on stdout, 0 calls', () => ['-h'], {
        rc: 2, calls: () => [],
        check: (c, r, f) => {
            if (r.stdout.split('\n')[0] !== HDR1) f.push(`check: -h line 1 is ${JSON.stringify(r.stdout.split('\n')[0])}`);
            if (r.stderr !== '') f.push(`check: -h stderr is ${JSON.stringify(r.stderr)}`);
        },
    }),
    K('K-help-long', '--help: rc 2, the header on stdout, 0 calls', () => ['--help'], {
        rc: 2, calls: () => [],
        check: (c, r, f) => { if (r.stdout.split('\n')[0] !== HDR1) f.push('check: --help line 1 differs'); },
    }),
    K('K-runs-default', 'no --runs: 2 runs = 6 calls', (c) => std(c)),
    K('K-runs-2', '--runs 2 = 6 calls', (c) => std(c, '--runs', '2')),
    K('K-runs-eq', '--runs=2 = 6 calls', (c) => std(c, '--runs=2')),
    K('K-runs-3', '--runs 3: the runs alternate before / after', (c) => std(c, '--runs', '3'), { calls: () => runs(3) }),
    K('K-runs-20', '--runs 20 = 42 calls', (c) => std(c, '--runs', '20'), { calls: () => runs(20) }),
    K('K-ctor-two', '--ctor Foo,Bar', (c) => [...N(c), '--ctor', 'Foo,Bar', ...DR(c)], {
        check: (c, r, f) => {
            const l = r.stdout.split('\n');
            const i = l.indexOf('  Foo: SAME'), k = l.indexOf('  Bar: SAME');
            if (i < 0 || k < 0 || i > k) f.push(`stdout: Foo / Bar SAME lines at ${i} / ${k}`);
        },
    }),
    K('K-ctor-ident', '--ctor with _ and $ names', (c) => [...N(c), '--ctor', 'Foo,_b$,$c9', ...DR(c)]),
    K('K-v8-one', 'one allowed tuning flag (bool)', (c) => std(c, '--v8-flags', '--max-lazy'), { calls: () => runs(2, '--max-lazy ') }),
    K('K-v8-two', 'two allowed tuning flags (bool, numeric)', (c) => std(c, '--v8-flags', '--max-lazy --stack-size=900'),
        { calls: () => runs(2, '--max-lazy --stack-size=900 ') }),
    K('K-v8-neg', 'an allowed --no-<bool> flag', (c) => std(c, '--v8-flags', '--no-max-lazy'), { calls: () => runs(2, '--no-max-lazy ') }),
    K('K-same', 'equal counts: SAME, rc 0', (c) => std(c), {
        check: (c, r, f) => {
            const l = r.stdout.split('\n');
            for (const w of ['  Foo: before 1000 | after 1000 live object(s) at exit (every run equal to run 1)', '  Foo: SAME', 'VERDICT SAME']) {
                if (!l.includes(w)) f.push(`stdout: no line ${JSON.stringify(w)}`);
            }
        },
    }),
    K('K-diff', 'counts 1000 vs 1200: DIFF, rc 1', (c) => std(c), {
        rc: 1, fake: { n: { 'before.cjs': 1000, 'after.cjs': 1200 } },
        check: (c, r, f) => {
            const l = r.stdout.split('\n');
            const want = ['  Foo: before 1000 | after 1200 live object(s) at exit (every run equal to run 1)', '  Foo: DIFF',
                '    before=1000 after=1200  Foo', 'VERDICT DIFF'];
            for (const w of want) if (!l.includes(w)) f.push(`stdout: no line ${JSON.stringify(w)}`);
        },
    }),
    K('K-zero', '0 vs 0: NO-VERDICT, rc 2', (c) => std(c), {
        rc: 2, fake: { n: { 'before.cjs': 0, 'after.cjs': 0 } },
        check: (c, r, f) => {
            const l = r.stdout.split('\n');
            const w = '  Foo: NO-VERDICT -- no object of Foo on either side: no such constructor, or none alive at exit';
            if (!l.includes(w)) f.push(`stdout: no line ${JSON.stringify(w)}`);
            if (!l.includes('VERDICT NO-VERDICT')) f.push('stdout: no VERDICT NO-VERDICT line');
        },
    }),
    K('K-head', 'the head names before, then after (sha256/8 of each file)', (c) => std(c), {
        check: (c, r, f) => {
            const l = r.stdout.split('\n');
            const h = (p) => createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 8);
            const b = `before  ${c.b}  sha256/8 ${h(c.b)}`, a = `after   ${c.a}  sha256/8 ${h(c.a)}`;
            const ib = l.indexOf(b), ia = l.indexOf(a);
            if (ib < 0 || ia < 0) f.push(`stdout: head lines missing (before ${ib}, after ${ia}); want ${JSON.stringify([b, a])}`);
            else if (ia !== ib + 1) f.push(`stdout: before at ${ib}, after at ${ia}`);
        },
    }),
    K('K-stdin', 'a run reads the caller stdin', (c) => std(c), {
        input: 'hello\n', fake: { stdin: true },
        check: (c, r, f) => {
            const p = j(c, 'stdin.got');
            const got = existsSync(p) ? rd(p) : null;
            // 4 driver runs share one pipe: the first read takes it all, the others see EOF
            if (got !== 'hello\n') f.push(`check: the drivers read ${JSON.stringify(got)} from stdin, want "hello\\n"`);
        },
    }),
    K('K-out', '--out: report.txt + raw/<side>/run.<k>.{out,err,fd3,heapsnapshot}', (c) => std(c, '--out', c.o), {
        check: (c, r, f) => {
            const rep = join(c.o, 'report.txt');
            if (!existsSync(rep)) { f.push('check: no report.txt'); return; }
            if (!rd(rep).endsWith('VERDICT SAME\n')) f.push('check: report.txt does not end with VERDICT SAME');
            if (!r.stdout.endsWith('VERDICT SAME\n')) f.push('stdout: does not end with VERDICT SAME');
            const want = [1, 2].flatMap((k) => ['out', 'err', 'fd3', 'heapsnapshot'].map((x) => `run.${k}.${x}`)).sort();
            for (const s of ['before', 'after']) {
                const got = existsSync(join(c.o, 'raw', s)) ? readdirSync(join(c.o, 'raw', s)).sort() : [];
                if (JSON.stringify(got) !== JSON.stringify(want)) f.push(`check: raw/${s} holds ${JSON.stringify(got)}`);
            }
        },
    }),
    K('K-out-rawempty', '--out with an existing empty raw/', (c) => std(c, '--out', c.o), {
        setup: (c) => mkdirSync(join(c.o, 'raw'), { recursive: true }),
    }),
];
function DR_ARGS_STD() { return (c) => [...N(c), '--ctor', 'Foo', ...DR(c)]; }

const BYID = new Map(ROWS.map((r) => [r.id, r]));

// run one row against ROOTPATH: { f: failure strings, r, seen: calls + stderr }; each failure starts with its tag (rc / stdout / stderr /
// calls / tree / tmp / check)
function run(root, row) {
    const c = mkCase(row.fake ?? {});
    if (row.setup) row.setup(c);
    const t0 = tree(c);
    const args = row.args(c);
    const r = spawn(BASH, [root, ...args], { cwd: c.cwd, env: cleanEnv({ TMPDIR: c.tmp, ...(row.env ? row.env(c) : {}) }),
        ...(row.input !== undefined ? { input: row.input } : {}) }, `${row.id} heap-count-diff`);
    const t1 = tree(c);
    const f = [];
    const rc = row.kind === 'refuse' ? 2 : row.rc;
    if (r.status !== rc) f.push(`rc: ${r.status}, want ${rc}`);
    const want = row.kind === 'refuse' ? CALLS[row.calls] : row.calls(c);
    const got = c.calls();
    if (JSON.stringify(got) !== JSON.stringify(want)) f.push(`calls: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
    if (row.kind === 'refuse') {
        const m = typeof row.msg === 'function' ? row.msg(c) : row.msg;
        if (r.stdout !== '') f.push(`stdout: ${JSON.stringify(r.stdout)}, want ''`);
        const w = `heap-count-diff: ${m}\nVERDICT NO-VERDICT\n`;
        if (r.stderr !== w) f.push(`stderr: ${JSON.stringify(r.stderr)}, want ${JSON.stringify(w)}`);
        if (JSON.stringify(t0) !== JSON.stringify(t1)) f.push(`tree: changed\n--- before\n${t0.join('\n')}\n--- after\n${t1.join('\n')}`);
    } else if (row.check) row.check(c, r, f);
    const left = readdirSync(c.tmp);
    if (left.length !== 0) f.push(`tmp: TMPDIR holds ${JSON.stringify(left)}`);
    if (row.cleanup) row.cleanup(c);
    return { f, r, seen: `${JSON.stringify(got)}\n${r.stderr}` };
}

test('F-1 the fake node refuses an unrecognised call (exit 97, a line on stderr)', { skip }, () => {
    const c = mkCase();
    const r = spawn(c.node, ['--bogus'], {}, 'F-1 fake node');
    assert.equal(r.status, 97);
    assert.equal(r.stderr, 'fake node: unrecognised call: --bogus\n');
    assert.deepEqual(c.calls(), ['--bogus']);
});

test('rows: ids unique, every refuse / accept row well formed', () => {
    assert.equal(BYID.size, ROWS.length, 'duplicate row id');
    assert.ok(ROWS.length >= 110, `row floor: ${ROWS.length}`);
    for (const row of ROWS) {
        assert.match(row.id, /^[RAKO]-[a-z0-9-]+$/);
        assert.equal(typeof row.args, 'function', row.id);
    }
});

for (const row of ROWS) {
    test(`${row.id}: ${row.title}`, { skip: skip || (row.perm ? PERMSKIP : false) }, () => {
        const { f, r } = run(ROOT, row);
        assert.deepEqual(f, [], `${row.id}\n${f.join('\n')}\n${msgOf(r)}`);
    });
}

// ---- DC: the DIE census ----
const SEC_BEGIN = '# options (every check below';
const SEC_END = '\neval "set -- $(trap -p EXIT)"';
const norm = (t) => t.slice(0, 40).split('"')[0];
function siteKeys(text) {
    const b = text.indexOf(SEC_BEGIN), e = text.indexOf(SEC_END);
    if (b < 0 || e < b) return null;
    const sec = text.slice(b, e).split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    const keys = [];
    for (const m of sec.matchAll(/\bdie "/g)) keys.push(norm(sec.slice(m.index + 5).split('\n')[0]));
    for (const m of sec.matchAll(/\bnl_(?:refuse|dir) "([^"]*)"/g)) keys.push(`nl:${m[1]}`);
    for (const m of sec.matchAll(/\busage;/g)) keys.push('usage');
    for (const m of sec.matchAll(/\bif self_test;/g)) keys.push('self_test');
    for (const m of sec.matchAll(/\bv8fl_check "\$NODE_BIN"/g)) keys.push('call:v8fl_check');
    return keys;
}
const A_ROWS = ['A-logall', 'A-logall-out', 'A-multi', 'A-trace', 'A-nodeopt', 'A-int-noval', 'A-bool-val', 'A-nospace', 'A-neg-int', 'A-own', 'A-opts-fail', 'A-opts-empty', 'A-opts-junk'];
const NL_ROWS = (...l) => l;
// [template as T0 lists it (norm()ed), count in the section, row ids]
const DIE_MAP = [
    ['$a needs a value', 1, ['R-ctor-noval', 'R-runs-noval', 'R-v8-noval', 'R-node-noval']],
    ['$a takes no value', 2, ['R-st-eq', 'R-help-eq']],
    ['$a given twice', 1, ['R-ctor-twice', 'R-runs-twice', 'R-v8-twice']],
    ['$a needs a non-empty value', 1, ['R-ctor-empty-val', 'R-runs-empty', 'R-v8-empty']],
    ['nl:unknown option', 1, ['R-unk-nl-lf', 'R-unk-nl-cr']],
    ['unknown option $a$(hint "$a") (see --help)', 1, ['R-unk-bogus', 'R-unk-ctors', 'R-unk-run', 'R-unk-short']],
    ['--self-test takes no other argument', 1, ['R-st-other', 'R-st-pos']],
    ['nl:--runs', 1, NL_ROWS('R-nl-runs-lf', 'R-nl-runs-cr')],
    ['nl:--v8-flags', 1, NL_ROWS('R-nl-v8-lf', 'R-nl-v8-cr')],
    ['nl:--node', 1, NL_ROWS('R-nl-node-lf', 'R-nl-node-cr')],
    ['nl:--ctor', 1, NL_ROWS('R-nl-ctor-lf', 'R-nl-ctor-cr')],
    ['need --ctor LIST (constructor names, comma separated; see --help)', 1, ['R-ctor-none']],
    ["--ctor: an empty name (a leading, trailing or double comma) in '$CTORS'", 1, ['R-ctor-trail', 'R-ctor-dbl', 'R-ctor-lead']],
    ["--ctor: each name must be an identifier, got '$t'", 1, ['R-ctor-1x', 'R-ctor-dash', 'R-ctor-space']],
    ['--ctor: $t given twice', 1, ['R-ctor-dup', 'R-ctor-dup3']],
    ["--runs must be an integer in [2, 20] (null control), got '$RUNS'", 1, ['R-runs-1', 'R-runs-21', 'R-runs-abc', 'R-runs-frac', 'R-runs-100', 'R-runs-neg', 'R-runs-0']],
    ['--v8-flags needs at least one flag, got only blanks', 1, ['R-v8-blank']],
    ["--v8-flags takes flags only (each starts with -- and a letter), got '$f'", 1, ['R-v8-bare', 'R-v8-single', 'R-v8-digit']],
    ['--v8-flags must not set $f: the script sets --no-concurrent-recompilation itself', 1, ['R-v8-rec', 'R-v8-rec-us']],
    ['--v8-flags must not set $f: --stress-concurrent-inlining implies', 1, ['R-v8-stress', 'R-v8-stress-us']],
    ['--v8-flags must not set $f: it loads a module of yours', 1, ['R-v8-require', 'R-v8-import', 'R-v8-loader', 'R-v8-xloader', 'R-v8-second']],
    ['--v8-flags must not set $f: it loads environment variables', 1, ['R-v8-envfile', 'R-v8-xcfg', 'R-v8-xdef']],
    ['--v8-flags must not set $f: it runs code of yours', 1, ['R-v8-eval', 'R-v8-print']],
    ['need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got ${#POS[@]} (see --help)', 1, ['R-drv-0', 'R-drv-1', 'R-drv-3']],
    ['nl:DRIVER', 1, ['R-drv-nl-lf', 'R-drv-nl-cr']],
    ['DRIVER (${SIDES[$i]}) not found (or not a readable file): ${POS[$i]}', 1, ['R-drv-missing-before', 'R-drv-missing-after', 'R-drv-dir', 'R-drv-unreadable']],
    ['nl:--out', 1, ['R-nl-out-lf', 'R-nl-out-cr']],
    ['--out: $OUT exists and is not a directory', 1, ['O-out-file']],
    ['--out: $OUT/raw exists and is not a directory', 1, ['O-raw-file']],
    ['--out: $OUT/raw is not readable', 1, ['O-raw-unreadable']],
    ['--out: $OUT/raw is a symlink (refused: the writes would follow it)', 1, ['O-raw-symlink']],
    ['--out: $OUT/raw is not empty (give a new or empty DIR)', 1, ['O-raw-nonempty']],
    ['--out: $OUT/report.txt is the DRIVER (${SIDES[$i]}) ${POS[$i]}', 1, ['O-ef-before-hl', 'O-ef-after-hl', 'O-ef-before-sl']],
    ['--out: $OUT/report.txt is a symlink (refused: the write would follow it)', 1, ['O-symlink']],
    ['--out: cannot write $OUT/report.txt', 1, ['O-out-ro', 'O-report-ro']],
    ['--out: $OUT/report.txt has another hard link (refused: the write would change that file too)', 1, ['O-hardlink']],
    ['--out: cannot create $OUT/raw/before and $OUT/raw/after ($OUT_UP is not a writable directory)', 1, ['O-raw-ro']],
    ['node binary not found: $NODE_BIN', 1, ['R-node-notfound']],
    ['node binary is not a file on PATH (a function, alias or builtin?): $NODE_BIN -> $NODE_RES', 1, ['R-node-builtin']],
    ['node binary is not an executable file: $NODE_RES', 2, ['R-node-nonexec', 'R-node-dir', 'R-node-slash', 'R-node-dotdot']],
    ['node binary: cannot resolve the directory of $NODE_RES', 1, ['R-node-cd']],
    ['node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): $NODE_BIN', 1, ['R-node-eq']],
    ["DRIVER (${SIDES[$i]}): cannot resolve the directory of ${POS[$i]} (a symlink before '..'?)", 1, ['R-drv-dotdot']],
    ['nl:the cwd', 1, ['R-nl-cwd']],
    ['nl:--node (resolved)', 2, ['R-nl-node-res', 'R-nl-node-res-eq']],
    ['nl:DRIVER (resolved)', 1, ['R-nl-drv-res']],
    ['nl:--out (resolved)', 1, ['R-nl-out-res']],
    ['cannot run $NODE_BIN --version', 1, ['A-ver-fail']],
    ['call:v8fl_check', 1, A_ROWS],
    ['usage', 1, ['K-help', 'K-help-long']],
    ['self_test', 1, []],
];
const UNREACHED = new Map([
    ['self_test', 'runs the real-node self-test: no real node runs the tool in this file (the self-test count is a G1 / pin row)'],
].map(([k, v]) => [norm(k), v]));
function census(text, rowIds = new Set(ROWS.map((r) => r.id))) {
    const keys = siteKeys(text);
    if (keys === null) return ['the option section markers are missing'];
    const have = new Map();
    for (const k of keys) have.set(k, (have.get(k) ?? 0) + 1);
    const map = new Map();
    for (const [t, n, rows] of DIE_MAP) map.set(norm(t), { n, rows });
    const bad = [];
    for (const [k, n] of have) {
        const m = map.get(k);
        if (!m) bad.push(`unmapped site ${JSON.stringify(k)} x${n}`);
        else if (m.n !== n) bad.push(`site ${JSON.stringify(k)}: ${n} in the root, ${m.n} in the map`);
    }
    for (const [k, m] of map) {
        if (!have.has(k)) bad.push(`stale map key ${JSON.stringify(k)}`);
        for (const id of m.rows) if (!rowIds.has(id)) bad.push(`map row ${id} of ${JSON.stringify(k)} is not a row`);
        if (m.rows.length === 0 && !UNREACHED.has(k)) bad.push(`site ${JSON.stringify(k)}: no row and no UNREACHED reason`);
        if (m.rows.length > 0 && UNREACHED.has(k)) bad.push(`site ${JSON.stringify(k)}: mapped and also UNREACHED`);
    }
    const mapped = new Set([...map.values()].flatMap((m) => m.rows));
    for (const row of ROWS) {
        if (row.kind === 'refuse' && !mapped.has(row.id)) bad.push(`refuse row ${row.id} maps to no site`);
    }
    return bad;
}
const rootText = () => rd(ROOT);
test('DC census: every die / nl_refuse / nl_dir site of the option section maps to a row or UNREACHED', { skip }, () => {
    assert.deepEqual(census(rootText()), []);
    for (const [k, why] of UNREACHED) assert.ok(why.length > 20, `UNREACHED ${k} needs a reason`);
});
test('DC control: one injected die site turns the census red', { skip }, () => {
    const t = rootText();
    const at = '\neval "set -- $(trap -p EXIT)"';
    assert.equal(t.split(at).length, 2, 'anchor must match exactly once');
    const bad = census(t.split(at).join('\n[[ x ]] || die "injected hcd site"' + at));
    assert.ok(bad.some((x) => x.startsWith('unmapped site "injected hcd site')), bad.join('\n'));
});
test('DC control: one removed site turns the census red', { skip }, () => {
    const t = rootText();
    const at = 'nl_refuse "--ctor" "$CTORS"\n';
    assert.equal(t.split(at).length, 2, 'anchor must match exactly once');
    const bad = census(t.split(at).join(''));
    assert.ok(bad.some((x) => x.startsWith('stale map key "nl:--ctor"')), bad.join('\n'));
});

// ---- T2: one mutant per family ----
const GUARD = (a) => ({ anchor: a, repl: a.replace(/ \|\| die$/, ' || :') });
const NEVER = (a) => ({ anchor: a, repl: '--hcd-mutant-never)' });
const MUTS = [
    { id: 'M-noctor', ...GUARD('[[ -n "$CTORS" ]] || die'), rows: ['R-ctor-none'], tags: ['stderr'], seen: /an empty name [(]a leading.*in ''/ },
    { id: 'M-ctor-empty', ...GUARD('[[ ",$CTORS," != *,,* ]] || die'), rows: ['R-ctor-trail', 'R-ctor-dbl', 'R-ctor-lead'], tags: ['stderr'], seen: /each name must be an identifier, got ''/ },
    { id: 'M-ctor-dup', ...GUARD('[[ "$seen" != *",$t,"* ]] || die'), rows: ['R-ctor-dup', 'R-ctor-dup3'], tags: ['calls', 'rc'], seen: /heapcount[.]cjs [.]/ },
    { id: 'M-ctor-ident', ...GUARD('[[ "$t" =~ ^[A-Za-z_$][A-Za-z0-9_$]*$ ]] || die'), rows: ['R-ctor-1x', 'R-ctor-dash', 'R-ctor-space'], tags: ['calls', 'rc'], seen: /heapcount[.]cjs [.]/ },
    { id: 'M-runs-range', anchor: '[[ "$RUNS" =~ ^[0-9]{1,2}$ ]] && RUNS=$((10#$RUNS)) && [[ $RUNS -ge 2 && $RUNS -le 20 ]]',
        repl: '[[ "$RUNS" =~ ^[0-9]{1,2}$ ]] && RUNS=$((10#$RUNS))', rows: ['R-runs-1', 'R-runs-21'], tags: ['calls', 'rc'], seen: /heapcount[.]cjs [.]/ },
    { id: 'M-drivers-2', ...GUARD('[[ ${#POS[@]} -eq 2 ]] || die'), rows: ['R-drv-0', 'R-drv-1', 'R-drv-3'], tags: ['calls', 'rc', 'stderr'], seen: /POS\[.*: unbound variable|heapcount[.]cjs/ },
    { id: 'M-driver-file', ...GUARD('[[ -f "${POS[$i]}" && -r "${POS[$i]}" ]] || die'), rows: ['R-drv-missing-before', 'R-drv-dir'], tags: ['calls', 'rc', 'stderr'], seen: /DRIVER [(]before[)]: cannot resolve the directory of|Is a directory/ },
    { id: 'M-nl-runs', anchor: 'nl_refuse "--runs" "$RUNS"', repl: ':', rows: ['R-nl-runs-lf', 'R-nl-runs-cr'], tags: ['stderr'], seen: /--runs must be an integer/ },
    { id: 'M-nl-v8', anchor: 'nl_refuse "--v8-flags" "$V8FLAGS"', repl: ':', rows: ['R-nl-v8-lf', 'R-nl-v8-cr'], tags: ['calls', 'stderr'], seen: /heapcount[.]cjs|must not set --x\r: only V8/ },
    { id: 'M-nl-node', anchor: 'nl_refuse "--node" "$NODE_BIN"', repl: ':', rows: ['R-nl-node-lf', 'R-nl-node-cr'], tags: ['stderr'], seen: /node binary not found: a[\r\n]b/ },
    { id: 'M-nl-ctor', anchor: 'nl_refuse "--ctor" "$CTORS"', repl: ':', rows: ['R-nl-ctor-lf', 'R-nl-ctor-cr'], tags: ['stderr'], seen: /must be an identifier, got 'Foo[\r\n]Bar'/ },
    { id: 'M-nl-driver', anchor: 'nl_refuse "DRIVER" "${POS[@]}"', repl: ':', rows: ['R-drv-nl-lf', 'R-drv-nl-cr'], tags: ['stderr'], seen: /DRIVER [(]after[)] not found [(]or not a readable file[)]: x[\r\n]y/ },
    { id: 'M-nl-optname', anchor: 'nl_refuse "unknown option" "$a"', repl: ':', rows: ['R-unk-nl-lf', 'R-unk-nl-cr'], tags: ['calls', 'rc'], seen: /heapcount[.]cjs [.]/ },
    { id: 'M-nl-out', anchor: 'nl_refuse "--out" "$OUT"', repl: ':', rows: ['R-nl-out-lf', 'R-nl-out-cr'], tags: ['stderr'], seen: /--out [(]resolved[)]: / },
    { id: 'M-v8fl-check', anchor: 'v8fl_check "$NODE_BIN"', repl: ':', rows: ['A-logall', 'A-multi', 'A-nodeopt', 'A-trace'], tags: ['calls', 'rc'], seen: /heapcount[.]cjs [.]/ },
    { id: 'M-v8-require', ...NEVER('--require*|--import*|--loader*|--experimental-loader*)'), rows: ['R-v8-require', 'R-v8-import', 'R-v8-loader', 'R-v8-xloader'], tags: ['calls'], seen: /only V8 tuning flags of this node binary/ },
    { id: 'M-v8-eval', ...NEVER('--eval*|--print*)'), rows: ['R-v8-eval', 'R-v8-print'], tags: ['calls'], seen: /only V8 tuning flags of this node binary/ },
    { id: 'M-v8-xdefault', anchor: '|--experimental-default-config-file*)', repl: ')', rows: ['R-v8-xdef'], tags: ['calls'], seen: /only V8 tuning flags of this node binary/ },
    { id: 'M-out-ef', ...GUARD('[[ ! "$OUT/report.txt" -ef "${POS[$i]}" ]] || die'), rows: ['O-ef-before-hl', 'O-ef-after-hl', 'O-ef-before-sl'], tags: ['stderr'], seen: /has another hard link|is a symlink/ },
    { id: 'M-out-symlink', ...GUARD('[[ ! -L "$OUT/report.txt" ]] || die'), rows: ['O-symlink'], tags: ['calls', 'tree'], seen: /heapcount[.]cjs [.]/ },
    { id: 'M-out-hardlink', anchor: '[[ ! -e "$OUT/report.txt" ]] || { RL=', repl: 'true || { RL=', rows: ['O-hardlink'], tags: ['calls', 'tree'], seen: /heapcount[.]cjs [.]/ },
    { id: 'M-raw-symlink', ...GUARD('[[ ! -L "$OUT/raw" ]] || die'), rows: ['O-raw-symlink'], tags: ['calls', 'tree'], seen: /heapcount[.]cjs [.]/ },
    { id: 'M-raw-nonempty', ...GUARD('[[ -z "$(ls -A "$OUT/raw" 2>/dev/null)" ]] || die'), rows: ['O-raw-nonempty'], tags: ['calls', 'tree'], seen: /heapcount[.]cjs [.]/ },
    { id: 'M-node-exec', ...GUARD('[[ -f "$NODE_RES" && -x "$NODE_RES" ]] || die'), rows: ['R-node-nonexec'], tags: ['stderr'], seen: /cannot run .*nx --version/ },
    // REVIEW-B2-r1 NON-BLOCKING 3
    { id: 'M-alternate', anchor: 'RWHY=(); BYTES=(); CNT=()\nfor ((k = 1; k <= RUNS; k++)); do\n  for i in 0 1; do\n',
        repl: 'RWHY=(); BYTES=(); CNT=()\nfor i in 0 1; do\n  for ((k = 1; k <= RUNS; k++)); do\n', rows: ['K-runs-3'], tags: ['calls'], seen: /before[.]cjs","--no[^"]*before[.]cjs/ },
    { id: 'M-head-order', anchor: 'say "before  ${DESC[0]}"', repl: 'say "before  ${DESC[1]}"', rows: ['K-head'], tags: ['stdout'], seen: /heapcount[.]cjs [.]/ },
    { id: 'M-stdin', anchor: '<&0 &', repl: '&', rows: ['K-stdin'], tags: ['check'], seen: /heapcount[.]cjs [.]/ },
];
test('mutants: ids unique, kill rows exist and are not chmod rows', () => {
    assert.equal(new Set(MUTS.map((m) => m.id)).size, MUTS.length);
    for (const m of MUTS) {
        assert.ok(m.rows.length > 0, m.id);
        for (const id of m.rows) assert.ok(BYID.has(id) && !BYID.get(id).perm, `${m.id}: unknown or chmod row ${id}`);
        assert.notEqual(m.anchor, m.repl, `${m.id}: the edit is a no-op`);
    }
});
for (const m of MUTS) {
    test(`T2 ${m.id}: red on its own row(s) for its own reason; the unmutated copy passes the same oracle`, { skip }, () => {
        const src = rd(ROOT);
        const parts = src.split(m.anchor);
        assert.equal(parts.length, 2, `${m.id}: anchor must match exactly once, matched ${parts.length - 1}`);
        const out = parts.join(m.repl);
        assert.equal(out.length - src.length, m.repl.length - m.anchor.length, `${m.id}: the edit changed more than the anchor`);
        const p = join(mk('mut'), `${m.id}.sh`);
        writeFileSync(p, out);
        for (const id of m.rows) {
            const row = BYID.get(id);
            const base = run(ROOT, row);
            assert.deepEqual(base.f, [], `${m.id} / ${id}: the unmutated root must pass\n${base.f.join('\n')}`);
            const mut = run(p, row);
            assert.ok(mut.f.length > 0, `${m.id} / ${id}: mutant not caught, the row stayed green\n${msgOf(mut.r)}`);
            assert.ok(m.tags.some((t) => mut.f.some((x) => x.startsWith(`${t}:`))),
                `${m.id} / ${id}: red, but not on ${m.tags.join('|')}\n${mut.f.join('\n')}`);
            assert.match(mut.seen, m.seen, `${m.id} / ${id}: red, but not for its own reason`);
        }
    });
}
