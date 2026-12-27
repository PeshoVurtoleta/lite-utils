// test/ir-diff-cli.test.mjs -- ird G2a B1 (PLAN-l8-g2a-v3 TASK 2, ASSERTIONS 3 and 5, addenda G2a-A2): the CLI of
// ir-diff.sh. Every pre-spawn refusal, the allowlist / major / Turbolev stops and their spawn budget, the --out
// refusals, CR / LF at every nl_refuse / nl_dir call site, the accept rows on real corpus files, --self-test,
// retention, a DIE census and one twin per family.
//   Fake node: test/fixtures/ir-diff/cli/fake-node.sh, copied per case to <case>/bin/node with node.cfg beside it. It
//   keeps a SPAWN ledger (NL / CR as `?`, a driver run adds its `pwd -P`) and serves the corpus named by the driver
//   file (test/fixtures/ir-diff/corpus/v26.8.2/<fixture>.stdout + .log). No real node runs the tool in this file.
//   Expected texts are typed by hand from the tool's documented behavior; key lines come from the G0 reference keys
//   of the same fixtures, never from the root under test.
//   Not here (test/out-input-refuse.test.mjs): the rep_refuse (input file as report.txt) rows and OUT_NAMES.
// Old code: no root ir-diff.sh: every row that reads the root fails (bash exit 127), none skips.
// Spawns only through capSync. No timing assertion. One mkdtemp top (removed in after()); a private dir and TMPDIR per case.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import {
    mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, chmodSync, realpathSync, symlinkSync,
    linkSync, readdirSync, lstatSync, readlinkSync, copyFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = fileURLToPath(import.meta.url);
const PKG = join(dirname(HERE), '..');
const ROOT = join(PKG, 'ir-diff.sh');
const FAKE = join(PKG, 'test', 'fixtures', 'ir-diff', 'cli', 'fake-node.sh');
const CORPUS = join(PKG, 'test', 'fixtures', 'ir-diff', 'corpus', 'v26.8.2');
const OPTS_FIX = join(PKG, 'test', 'fixtures', 'v8flags', 'v8-options.v26.8.2.txt');
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const BASH = existsSync('/bin/bash') ? '/bin/bash' : '/usr/bin/bash';
const CI_STRICT = process.env.CI === 'true';
const UID0 = typeof process.getuid === 'function' && process.getuid() === 0;
const PERMSKIP = UID0 && !CI_STRICT ? 'uid 0: a chmod cannot deny root, the row cannot hold' : false;

function cleanEnv(extra = {}) {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_')) e[k] = undefined;
    for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS',
        'NODE_TEST_CONTEXT', 'EDITOR', 'VISUAL', 'GIT_EDITOR', 'GIT_SEQUENCE_EDITOR', 'TMPDIR', 'POSIXLY_CORRECT',
        'SHELLOPTS', 'BASHOPTS', 'BASH_ENV', 'ENV', 'CDPATH', 'OUT_NAMES']) {
        e[k] = undefined;   // never a bare delete: npm test exports NODE and the root reads $NODE
    }
    e.GIT_CONFIG_GLOBAL = '/dev/null';
    e.GIT_CONFIG_NOSYSTEM = '1';
    return { ...e, ...extra };
}
// Cap 600 s: the slowest call takes about 10 s on an M4 Pro; GitHub macOS runs such rows 12 to 13 times slower (CI run 51629599988).
const spawn = (cmd, args, opts, what, cap = 600000) =>
    capSync(cmd, args, { encoding: 'utf8', env: cleanEnv(), maxBuffer: 1 << 26, ...opts }, cap, what);

let TOP = null, seq = 0;
function mkTop() { if (TOP === null) TOP = realpathSync(mkdtempSync(join(tmpdir(), 'irdc-'))); return TOP; }
function mk(name) { const d = join(mkTop(), `${name}-${++seq}`); mkdirSync(d, { recursive: true }); return d; }
before(() => { mkTop(); });
after(() => {
    const top = TOP;
    if (top !== null) rmSync(top, { recursive: true, force: true });
    TOP = null;
    assert.ok(top === null || !existsSync(top), `the mkdtemp top ${top} was not removed`);
});

const rd = (p) => readFileSync(p, 'utf8');
const sha = (b) => createHash('sha256').update(b).digest('hex');
const msgOf = (r) => `rc=${r.status}\n--- stdout\n${JSON.stringify(r.stdout)}\n--- stderr\n${JSON.stringify(r.stderr)}`;
const shq = (s) => `'${s.split("'").join("'\\''")}'`;
const j = (c, ...p) => join(c.dir, ...p);
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---- fake node, cases ----
// <path> = a copy of the stub plus its node.cfg
function putNode(c, path, o = {}, log = c.log) {
    mkdirSync(dirname(path), { recursive: true });
    copyFileSync(FAKE, path); chmodSync(path, 0o755);
    let opts = o.opts === 'empty' ? '' : OPTS_FIX;
    if (o.opts && o.opts !== 'empty') { opts = j(c, 'v8opts.txt'); writeFileSync(opts, o.opts(rd(OPTS_FIX))); }
    writeFileSync(`${path}.cfg`, [`FK_LOG=${shq(log)}`, `FK_MAJOR=${o.major ?? 26}`, `FK_P=${o.p ?? 'ok'}`,
        `FK_OPTS=${shq(opts)}`, `FK_OPTS_RC=${o.optsRc ?? 0}`, `FK_CORPUS=${shq(CORPUS)}`, ''].join('\n'));
}
// one case: dir/{bin/node, cwd, tmp, d1/b.mjs, d2/a.mjs}; dir/o is never created by a refused run
function mkCase(o = {}) {
    const dir = mk('c');
    const c = { dir, bin: join(dir, 'bin'), cwd: join(dir, 'cwd'), tmp: join(dir, 'tmp'), d1: join(dir, 'd1'),
        d2: join(dir, 'd2'), o: join(dir, 'o'), log: join(dir, 'spawn.log') };
    for (const d of [c.bin, c.cwd, c.tmp, c.d1, c.d2]) mkdirSync(d, { recursive: true });
    c.node = join(c.bin, 'node');
    putNode(c, c.node, o);
    c.b = join(c.d1, 'b.mjs'); writeFileSync(c.b, `${o.fx?.[0] ?? 'fold-1'}\n`);
    c.a = join(c.d2, 'a.mjs'); writeFileSync(c.a, `${o.fx?.[1] ?? 'fold-1'}\n`);
    return c;
}
const ledger = (c, p = c.log) => {
    const re = new RegExp(`${escRe(c.tmp)}/ir-diff\\.[A-Za-z0-9]{6}/`, 'g');
    return existsSync(p) ? rd(p).split('\n').slice(0, -1).map((l) => l.replace(re, '<T>/')) : [];
};
// every entry under the case dir but the ledgers (recursive, sorted): kind, size, mode, sha256
function tree(c) {
    const out = [];
    const walk = (rel) => {
        let names;
        try { names = readdirSync(rel === '' ? c.dir : join(c.dir, rel)).sort(); } catch { return; }
        for (const n of names) {
            const p = rel === '' ? n : `${rel}/${n}`;
            if (n === 'spawn.log' || n === 'spawn2.log') continue;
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

// ---- the expected spawns ----
const PROBE = 'SPAWN -p process.version + " " + process.versions.v8 + " " + process.platform + "-" + process.arch';
const VOPT = 'SPAWN --v8-options';
const CALLS = [[], [PROBE], [PROBE, VOPT], [PROBE, VOPT, VOPT]];
const TF = '--trace-turbo-graph --trace-turbo-filter=target --no-concurrent-recompilation --no-node-snapshot --log-code';
const drvLine = (root, side, path, fl = '') =>
    `SPAWN ${fl}${TF} --logfile=${root}/${side}/v8.log --no-logfile-per-isolate ./${path.slice(path.lastIndexOf('/') + 1)} @ ${dirname(path)}`;
function diffCalls(c, n, { fl = '', root = '<T>' } = {}) {
    const o = [...CALLS[3]];
    for (let k = 0; k < n; k++) o.push(drvLine(root, 'before', c.b, fl), drvLine(root, 'after', c.a, fl));
    return o;
}
const repCalls = (c, n, root = '<T>') => [...CALLS[3], ...Array(n).fill(drvLine(root, 'one', c.b))];

// ---- the expected output ----
const HEAD = (c, mode, runs, { graph = 'V8.TFTurboshaftSpecialRPOScheduling', fl = '', node = c.node,
    ver = 'v26.8.2  v8 14.6.202.34-node.21  platform darwin-arm64' } = {}) => [
    `ir-diff  node ${ver}  ${node}  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)`,
    `mode    ${mode}  runs ${runs}  fn target  graph '${graph}'  v8 flags ${fl}${TF}`,
];
const DRIVERS = (c) => [`before  ${c.b}`, `after   ${c.a}`, ''];
const lines = (...l) => `${l.join('\n')}\n`;
const SAME_TAIL = ['  target: SAME -- identical key multiset, 5 counted operations', '', 'VERDICT SAME'];
const sameOut = (c, runs, o) => lines(...HEAD(c, 'diff', runs, o), ...DRIVERS(c), ...SAME_TAIL);
// G0 reference keys (they predate the stub= suffix; the stub name is read from the trace's Code constant): fold-1 and fold-arr differ only in the AllocCall size (32 / 64), 5 counted operations each
const DIFF_TAIL = ['  target: DIFF -- the key multiset differs (before: 5 counted operations, after: 5 counted operations)',
    '  before=1 after=0  AllocCall AllocateInYoungGeneration size=32',
    '  before=0 after=1  AllocCall AllocateInYoungGeneration size=64', '', 'VERDICT DIFF'];
const REPORT_TAIL = ['  target: OK -- 5 counted operations',
    '  count=1  AllocCall AllocateInYoungGeneration size=32',
    '  count=1  Call [Code:StackGuardWithGap:r1s1i5f1] stub=CEntry_Return1_ArgvOnStack_NoBuiltinExit',
    '  count=2  DeoptimizeIf [negated, NotASmi, FeedbackSource(INVALID)]',
    '  count=1  StoreWB TaggedPointer, PointerWriteBarrier', '', 'VERDICT OK'];

// ---- the rows ----
const R = (id, title, args, m, more = {}) => ({ id, title, kind: 'refuse', args, msg: m, calls: 0, ...more });
const K = (id, title, args, more = {}) => ({ id, title, kind: 'accept', args, rc: 0, calls: (c) => diffCalls(c, 2), ...more });
const N = (c) => ['--node', c.node];
const F = ['--fn', 'target'];
const std = (c, ...mid) => [...N(c), ...F, ...mid, c.b, c.a];
const std2 = (c, ...mid) => std(c, '--runs', '2', ...mid);
const rep = (c, ...drv) => [...N(c), ...F, '--report', ...drv];

const RUNS_MSG = (v) => `--runs must be 2..20, got '${v}'`;
const IDENT = (v) => `--fn takes one identifier (letters, digits, _ and $; no digit first), got '${v}'`;
const NLT = 'a newline or a CR is not allowed (it would forge report lines)';
const DN = (n) => `diff mode requires exactly 2 drivers (DRIVER_BEFORE DRIVER_AFTER), got ${n}`;
const RN = (n) => `report mode requires exactly 1 driver, got ${n}`;
const SYNC = 'conflicts with synchronous compilation (a concurrent compile could tear the trace)';
const DIS = 'it turns off the V8 trace flags this tool reads (node 27 then prints 0 units)';
const PRE = 'node preload/eval/print flag is refused';
const TLV = "Turbolev replaces the TurboFan front end, so the trace would not be TurboFan's";
const IFN = 'it logs code of mixed kinds under one tier marker, so the code records could not be counted';
const ALLOWED = "only V8 tuning flags of this node binary are accepted (node's own options, and V8 flags that log, trace, print, profile, dump or take a file or path, are refused)";
const mns = (f, why) => `--v8-flags must not set ${f}: ${why}`;

const nameRow = (id, v, m) => R(id, `--fn ${JSON.stringify(v)}`, (c) => [...N(c), '--fn', v, c.b, c.a], m);
const runsRow = (id, v, m = RUNS_MSG(v)) => R(id, `--runs ${JSON.stringify(v)}`, (c) => std(c, '--runs', v), m);
const v8Row = (id, v, why, more = {}) => R(id, `--v8-flags ${JSON.stringify(v)}`, (c) => std(c, '--v8-flags', v), mns(v, why), more);
const allowRow = (id, v) => R(id, `--v8-flags ${JSON.stringify(v)} (allowlist)`, (c) => std(c, '--v8-flags', v), mns(v, ALLOWED), { calls: 2 });
const nodeRow = (id, title, v, m, more = {}) => R(id, title, (c) => ['--node', typeof v === 'function' ? v(c) : v, ...F, c.b, c.a], m, more);
const nlRow = (id, title, args, label, more = {}) => R(id, title, args, `${label}: ${NLT}`, more);

const oDir = (c) => mkdirSync(c.o);
const outRow = (id, title, setup, m, more = {}) => R(id, title, (c) => std(c, '--out', c.o), m, { setup, ...more });
const ro = (dirs) => (c) => { for (const [p, m] of dirs) chmodSync(j(c, p), m); };
// <dir>/s -> <dir>/<real>/sub: `s/..` is <real> physically, <dir> logically
const dotdot = (c, real) => { mkdirSync(j(c, real, 'sub'), { recursive: true }); symlinkSync(j(c, real, 'sub'), j(c, 's')); };
const putDrv = (p, fx = 'fold-1') => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, `${fx}\n`); };
const viaS = (c, tail) => `${c.dir}/s/../${tail}`;

const ROWS = [
    // --fn
    R('R-fn-none', 'no --fn', (c) => [...N(c), c.b, c.a], '--fn NAME is required'),
    R('R-fn-empty', "--fn ''", (c) => [...N(c), '--fn', '', c.b, c.a], '--fn must not be empty'),
    nameRow('R-fn-1x', '1x', IDENT('1x')), nameRow('R-fn-dash', 'a-b', IDENT('a-b')), nameRow('R-fn-space', 'a b', IDENT('a b')),
    nameRow('R-fn-get', 'get x', IDENT('get x')), nameRow('R-fn-set', 'set x', IDENT('set x')),
    R('R-fn-noval', '--fn last, no value', (c) => [...N(c), c.b, c.a, '--fn'], '--fn needs a value'),
    // DRIVERs
    R('R-drv-0', 'diff: 0 DRIVERs', (c) => [...N(c), ...F], DN(0)),
    R('R-drv-1', 'diff: 1 DRIVER', (c) => [...N(c), ...F, c.b], DN(1)),
    R('R-drv-3', 'diff: 3 DRIVERs', (c) => [...std(c), c.a], DN(3)),
    R('R-drv-rep0', 'report: 0 DRIVERs', (c) => rep(c), RN(0)),
    R('R-drv-rep2', 'report: 2 DRIVERs', (c) => rep(c, c.b, c.a), RN(2)),
    R('R-drv-miss-b', 'DRIVER_BEFORE missing', (c) => [...N(c), ...F, j(c, 'no.mjs'), c.a], (c) => `DRIVER_BEFORE not readable: ${j(c, 'no.mjs')}`),
    R('R-drv-miss-a', 'DRIVER_AFTER missing', (c) => [...N(c), ...F, c.b, j(c, 'no.mjs')], (c) => `DRIVER_AFTER not readable: ${j(c, 'no.mjs')}`),
    R('R-drv-miss-rep', 'report: DRIVER missing', (c) => rep(c, j(c, 'no.mjs')), (c) => `DRIVER not readable: ${j(c, 'no.mjs')}`),
    R('R-drv-dir', 'a directory as DRIVER', (c) => [...N(c), ...F, c.b, c.d2], (c) => `DRIVER_AFTER not readable: ${c.d2}`),
    R('R-drv-dir-b', 'a directory as DRIVER_BEFORE', (c) => [...N(c), ...F, c.d1, c.a], (c) => `DRIVER_BEFORE not readable: ${c.d1}`),
    R('R-drv-dir-rep', 'report: a directory as DRIVER', (c) => rep(c, c.d1), (c) => `DRIVER not readable: ${c.d1}`),
    R('R-drv-000', 'DRIVER_BEFORE mode 000', (c) => std(c), (c) => `DRIVER_BEFORE not readable: ${c.b}`,
        { setup: (c) => chmodSync(c.b, 0), perm: true }),
    // --runs
    runsRow('R-runs-1', '1'), runsRow('R-runs-21', '21'), runsRow('R-runs-abc', 'abc'), runsRow('R-runs-0', '0'),
    runsRow('R-runs-100', '100'), runsRow('R-runs-neg', '-1'), runsRow('R-runs-frac', '3.5'),
    runsRow('R-runs-empty', '', '--runs must not be empty'),
    R('R-runs-noval', '--runs last, no value', (c) => [...std(c), '--runs'], '--runs needs a value'),
    R('R-node-noval', '--node last, no value', (c) => [...F, c.b, c.a, '--node'], '--node needs a value'),
    R('R-v8-noval', '--v8-flags last, no value', (c) => [...std(c), '--v8-flags'], '--v8-flags needs a value'),
    R('R-out-noval', '--out last, no value', (c) => [...std(c), '--out'], '--out needs a value'),
    R('R-v8-empty', "--v8-flags ''", (c) => std(c, '--v8-flags', ''), '--v8-flags must not be empty'),
    R('R-node-empty', "--node ''", (c) => ['--node', '', ...F, c.b, c.a], '--node must not be empty'),
    R('R-out-empty', "--out ''", (c) => std(c, '--out', ''), '--out must not be empty'),
    // options
    R('R-unk-bogus', 'unknown option, no hint', (c) => std(c, '--bogus'), 'unknown option: --bogus (see --help)'),
    R('R-unk-hint', 'unknown option with a hint', (c) => std(c, '--run'), 'unknown option: --run (did you mean --runs?) (see --help)'),
    R('R-unk-hint2', 'unknown option longer than a known one', (c) => std(c, '--nodex'), 'unknown option: --nodex (did you mean --node?) (see --help)'),
    R('R-unk-short', 'unknown short option', (c) => std(c, '-x'), 'unknown option: -x (see --help)'),
    R('R-twice-report', '--report twice', (c) => [...N(c), ...F, '--report', '--report', c.b], '--report given more than once'),
    R('R-twice-fn', '--fn twice', (c) => std(c, '--fn', 'x'), '--fn given more than once'),
    R('R-twice-runs', '--runs twice', (c) => std(c, '--runs', '2', '--runs', '3'), '--runs given more than once'),
    R('R-twice-node', '--node twice', (c) => std(c, '--node', c.node), '--node given more than once'),
    R('R-twice-v8', '--v8-flags twice', (c) => std(c, '--v8-flags', '--max-lazy', '--v8-flags', '--max-lazy'), '--v8-flags given more than once'),
    R('R-twice-out', '--out twice', (c) => std(c, '--out', c.o, '--out', c.o), '--out given more than once'),
    R('R-eq-report', '--report=x', (c) => [...N(c), ...F, '--report=x', c.b], '--report takes no =value'),
    R('R-eq-st', '--self-test=x', () => ['--self-test=x'], '--self-test takes no =value'),
    R('R-eq-help', '--help=x', () => ['--help=x'], '--help takes no =value'),
    R('R-eq-dd', '--=x', (c) => std(c, '--=x'), '-- takes no =value'),
    R('R-eq-empty', '--fn= with nothing after the =', (c) => [...N(c), '--fn=', c.b, c.a], '--fn must not be empty'),
    R('R-st-other', '--self-test after an option', (c) => [...N(c), '--self-test'], '--self-test takes no other argument'),
    R('R-st-pos', '--self-test before arguments', (c) => ['--self-test', ...std(c)], '--self-test takes no other argument'),
    // --node
    nodeRow('R-node-notfound', 'bare name not on PATH', 'ird-no-such-node', 'node binary not found: ird-no-such-node'),
    nodeRow('R-node-builtin', 'bare name that is a builtin', 'cd', 'node binary is not a file on PATH: cd -> cd'),
    nodeRow('R-node-slash', 'a path that does not exist', '/nonexistent/ird-node', 'node binary is not executable: /nonexistent/ird-node'),
    nodeRow('R-node-nonexec', 'a file without the exec bit', (c) => j(c, 'nx'), (c) => `node binary is not executable: ${j(c, 'nx')}`,
        { setup: (c) => writeFileSync(j(c, 'nx'), '#!/bin/bash\n') }),
    nodeRow('R-node-dir', 'a directory', (c) => c.bin, (c) => `node binary is not executable: ${c.bin}`),
    nodeRow('R-node-eq', 'an = in the resolved path', (c) => j(c, 'a=b', 'node'),
        (c) => `node binary: an = is not allowed in the resolved path: ${j(c, 'a=b', 'node')}`, { setup: (c) => putNode(c, j(c, 'a=b', 'node')) }),
    nodeRow('R-node-cd', 'a PATH directory whose name ends in a LF', 'ird-n',
        (c) => `node binary: cannot resolve directory of ${j(c, 'p\n')}/ird-n`,
        { setup: (c) => putNode(c, j(c, 'p\n', 'ird-n')), env: (c) => ({ PATH: `${j(c, 'p\n')}:${process.env.PATH}` }) }),
    nodeRow('R-node-dotdot', "a symlink before '..' in --node", (c) => viaS(c, 'bin/node'),
        (c) => `node binary is not an executable file: ${viaS(c, 'bin/node')}`,
        { setup: (c) => { dotdot(c, 'real'); putNode(c, j(c, 'real', 'bin', 'node')); } }),
    R('R-drv-dd-b', "a symlink before '..' in DRIVER_BEFORE", (c) => [...N(c), ...F, viaS(c, 'x.mjs'), c.a],
        (c) => `DRIVER_BEFORE: cannot resolve directory of ${viaS(c, 'x.mjs')}`,
        { setup: (c) => { dotdot(c, 'real'); putDrv(j(c, 'real', 'x.mjs')); putDrv(j(c, 'x.mjs'), 'decoy'); } }),
    R('R-drv-dd-a', "a symlink before '..' in DRIVER_AFTER", (c) => [...N(c), ...F, c.b, viaS(c, 'x.mjs')],
        (c) => `DRIVER_AFTER: cannot resolve directory of ${viaS(c, 'x.mjs')}`,
        { setup: (c) => { dotdot(c, 'real'); putDrv(j(c, 'real', 'x.mjs')); putDrv(j(c, 'x.mjs'), 'decoy'); } }),
    R('R-drv-dd-rep', "report: a symlink before '..' in DRIVER", (c) => rep(c, viaS(c, 'x.mjs')),
        (c) => `DRIVER: cannot resolve directory of ${viaS(c, 'x.mjs')}`,
        { setup: (c) => { dotdot(c, 'real'); putDrv(j(c, 'real', 'x.mjs')); putDrv(j(c, 'x.mjs'), 'decoy'); } }),
    // --v8-flags: before any spawn
    v8Row('R-v8-rec', '--concurrent-recompilation', SYNC), v8Row('R-v8-rec-us', '--concurrent_recompilation', SYNC),
    v8Row('R-v8-rec-no', '--no-concurrent-recompilation', SYNC), v8Row('R-v8-spark', '--concurrent-sparkplug', SYNC),
    v8Row('R-v8-spark-us', '--no_concurrent_sparkplug', SYNC), v8Row('R-v8-stress', '--stress-concurrent-inlining', SYNC),
    v8Row('R-v8-stress-us', '--stress_concurrent_inlining', SYNC),
    v8Row('R-v8-dis', '--disallow-developer-only-features', DIS), v8Row('R-v8-dis-us', '--disallow_developer_only_features', DIS),
    v8Row('R-v8-require', '--require=x', PRE), v8Row('R-v8-import', '--import=x', PRE), v8Row('R-v8-loader', '--loader=x', PRE),
    v8Row('R-v8-xloader', '--experimental-loader=x', PRE), v8Row('R-v8-envfile', '--env-file=x', PRE),
    v8Row('R-v8-xcfg', '--experimental-config-file=x', PRE), v8Row('R-v8-xdef', '--experimental-default-config-file', PRE),
    v8Row('R-v8-eval', '--eval=1', PRE), v8Row('R-v8-print', '--print', PRE), v8Row('R-v8-printbc', '--print-bytecode', PRE),
    v8Row('R-v8-turbolev', '--turbolev', TLV), v8Row('R-v8-turbolev-eq', '--turbolev=false', TLV),
    v8Row('R-v8-tlf', '--turbolev-future', TLV), v8Row('R-v8-tlf-us', '--turbolev_future=true', TLV),
    v8Row('R-v8-ifns', '--interpreted-frames-native-stack', IFN), v8Row('R-v8-ifns-us', '--interpreted_frames_native_stack=true', IFN),
    R('R-v8-bare', 'a token without --', (c) => std(c, '--v8-flags', 'max-lazy'), "--v8-flags takes flags only (each starts with -- and a letter), got 'max-lazy'"),
    R('R-v8-single', 'a single dash', (c) => std(c, '--v8-flags', '-x'), "--v8-flags takes flags only (each starts with -- and a letter), got '-x'"),
    R('R-v8-blank', 'only blanks', (c) => std(c, '--v8-flags', '  \t '), '--v8-flags needs at least one flag, got only blanks'),
    // allowlist: exactly -p and one --v8-options
    allowRow('A-graph', '--trace-turbo-graph'), allowRow('A-filter', '--trace-turbo-filter=x'), allowRow('A-logcode', '--log-code'),
    allowRow('A-logfile', '--logfile=x'), allowRow('A-nologiso', '--no-logfile-per-isolate'), allowRow('A-deopt', '--trace-deopt'),
    allowRow('A-inspect', '--inspect'), allowRow('A-int-noval', '--stack-size'),
    R('A-opts-fail', '--v8-options exits 1', (c) => std(c), (c) => `cannot run ${c.node} --v8-options`, { calls: 2, fake: { optsRc: 1 } }),
    R('A-opts-empty', '--v8-options prints nothing', (c) => std(c), (c) => `${c.node} --v8-options printed nothing`, { calls: 2, fake: { opts: 'empty' } }),
    R('A-opts-junk', '--v8-options lists no flag', (c) => std(c), (c) => `${c.node} --v8-options lists no V8 flag`,
        { calls: 2, fake: { opts: () => 'nothing here\n' } }),
    // node version / architecture: 1 spawn
    R('R-major23', 'node major 23', (c) => std(c), (c) => `node major 23 is not known (22, 24, 26 and 27 are): ${c.node} is v23.11.1 darwin-arm64`,
        { calls: 1, fake: { major: 23 } }),
    R('R-arch22', 'node 22 on another architecture', (c) => std(c),
        (c) => `node 22 on architecture s390x is not known (arm64 and x64 are): ${c.node} is v22.23.5 linux-s390x`, { calls: 1, fake: { major: '22-s390x' } }),
    R('R-p-junk', '-p prints junk', (c) => std(c), (c) => `cannot read node version / V8 version / platform-arch from ${c.node}`,
        { calls: 1, fake: { p: 'junk' } }),
    R('R-p-exit1', '-p exits 1', (c) => std(c), (c) => `cannot probe ${c.node}`, { calls: 1, fake: { p: 'exit1' } }),
    // Turbolev default: exactly 3 spawns, 0 driver runs
    R('R-tl-on', 'Turbolev on by default', (c) => std(c), "Turbolev is on by default in this V8 (on off): the trace would not be TurboFan's",
        { calls: 3, fake: { opts: (t) => t.replace('default: --no-turbolev\n', 'default: --turbolev\n') } }),
    R('R-tlf-on', 'Turbolev-future on by default', (c) => std(c), "Turbolev is on by default in this V8 (off on): the trace would not be TurboFan's",
        { calls: 3, fake: { opts: (t) => t.replace('default: --no-turbolev-future\n', 'default: --turbolev-future\n') } }),
    R('R-tl-unread', 'the --turbolev default cannot be read', (c) => std(c), (c) => `cannot read the --turbolev default from ${c.node} --v8-options`,
        { calls: 3, fake: { opts: (t) => t.replace('default: --no-turbolev\n', 'default: maybe\n') } }),
    R('R-tlf-unread', 'the --turbolev-future default cannot be read', (c) => std(c), (c) => `cannot read the --turbolev default from ${c.node} --v8-options`,
        { calls: 3, fake: { opts: (t) => t.replace('default: --no-turbolev-future\n', 'default: maybe\n') } }),
    // mktemp itself prints to stderr first, so only the end of stderr is exact
    R('R-tmpdir', 'TMPDIR does not exist', (c) => std(c), 'cannot create a private temp dir (mktemp -d)',
        { calls: 3, tail: true, env: (c) => ({ TMPDIR: j(c, 'no-tmp') }) }),
    // --out
    outRow('O-dir-symlink', 'DIR a symlink', (c) => { mkdirSync(j(c, 'r')); symlinkSync(j(c, 'r'), c.o); }, (c) => `--out: ${c.o} is a symlink (refused)`),
    outRow('O-dir-file', 'DIR a file', (c) => writeFileSync(c.o, 'f\n'), (c) => `--out: ${c.o} exists and is not a directory`),
    outRow('O-raw-symlink', 'raw a symlink', (c) => { oDir(c); mkdirSync(j(c, 'r')); symlinkSync(j(c, 'r'), join(c.o, 'raw')); },
        (c) => `--out: ${c.o}/raw is a symlink (refused)`),
    outRow('O-raw-file', 'raw a file', (c) => { oDir(c); writeFileSync(join(c.o, 'raw'), 'f\n'); }, (c) => `--out: ${c.o}/raw exists and is not a directory`),
    outRow('O-raw-nonempty', 'raw not empty', (c) => { mkdirSync(join(c.o, 'raw'), { recursive: true }); writeFileSync(join(c.o, 'raw', 'z'), 'z\n'); },
        (c) => `--out: ${c.o}/raw is not empty (give a new or empty DIR)`),
    outRow('O-rep-symlink', 'report.txt a symlink', (c) => { oDir(c); writeFileSync(j(c, 't'), 't\n'); symlinkSync(j(c, 't'), join(c.o, 'report.txt')); },
        (c) => `--out: ${c.o}/report.txt is a symlink (refused)`),
    outRow('O-rep-hardlink', 'report.txt a hard link', (c) => { oDir(c); writeFileSync(j(c, 't'), 't\n'); linkSync(j(c, 't'), join(c.o, 'report.txt')); },
        (c) => `--out: ${c.o}/report.txt has another hard link (refused)`),
    R('O-dashx-hardlink', '--out -x is read as ./-x (a hard-linked report.txt is seen)', (c) => std(c, '--out', '-x'),
        '--out: ./-x/report.txt has another hard link (refused)',
        { setup: (c) => { mkdirSync(join(c.cwd, '-x')); writeFileSync(j(c, 't'), 't\n'); linkSync(j(c, 't'), join(c.cwd, '-x', 'report.txt')); } }),
    outRow('O-rep-ro', 'report.txt not writable', (c) => { oDir(c); writeFileSync(join(c.o, 'report.txt'), 'x\n'); chmodSync(join(c.o, 'report.txt'), 0o444); },
        (c) => `--out: cannot write ${c.o}/report.txt`, { perm: true }),
    outRow('O-dir-ro', 'DIR not writable, no report.txt', (c) => { oDir(c); chmodSync(c.o, 0o555); }, (c) => `--out: cannot write ${c.o}/report.txt`,
        { perm: true, cleanup: ro([['o', 0o755]]) }),
    outRow('O-raw-ro', 'raw cannot be created', (c) => { oDir(c); writeFileSync(join(c.o, 'report.txt'), 'x\n'); chmodSync(c.o, 0o555); },
        (c) => `--out: cannot create ${c.o}/raw (${c.o} is not a writable directory)`, { perm: true, cleanup: ro([['o', 0o755]]) }),
    outRow('O-raw-unreadable', 'raw not readable', (c) => { mkdirSync(join(c.o, 'raw'), { recursive: true }); chmodSync(join(c.o, 'raw'), 0); },
        (c) => `--out: ${c.o}/raw is not readable`, { perm: true, cleanup: ro([['o/raw', 0o755]]) }),
    // a driver name with a newline, without `--`: an option name
    nlRow('R-nl-drv-noddash', 'a LF in a DRIVER name before --', (c) => [...N(c), ...F, c.b, 'x\ny.mjs'], 'option name'),
];
// CR and LF at every nl_refuse / nl_dir call site
for (const [s, ch] of [['lf', '\n'], ['cr', '\r']]) {
    const S = s.toUpperCase();
    const bad = `N${ch}L`;
    const res = (id, title, args, label, setup) => ROWS.push(nlRow(`R-nl-${id}-${s}`, `a ${S} in ${title}`, args, label, { setup }));
    const plain = (id, title, args, label) => res(id, title, args, label);
    plain('opt', 'an option name', (c) => std(c, `--bad${ch}opt`), 'option name');
    res('cwd', 'the cwd', (c) => std2(c), 'the cwd', (c) => { c.cwd = j(c, bad); mkdirSync(c.cwd); });
    plain('fn', '--fn', (c) => [...N(c), '--fn', `tar${ch}get`, c.b, c.a], '--fn');
    plain('runs', '--runs', (c) => std(c, '--runs', `3${ch}`), '--runs');
    plain('node', '--node', (c) => ['--node', `a${ch}b`, ...F, c.b, c.a], '--node');
    plain('v8', '--v8-flags', (c) => std(c, '--runs', '2', '--v8-flags', s === 'lf' ? '--max-lazy\n--max-lazy' : '--max-lazy\r'), '--v8-flags');
    plain('drv-b', 'DRIVER_BEFORE', (c) => [...N(c), ...F, '--', `x${ch}y.mjs`, c.a], 'DRIVER');
    plain('drv-a', 'DRIVER_AFTER', (c) => [...N(c), ...F, '--', c.b, `x${ch}y.mjs`], 'DRIVER');
    plain('drv-rep', 'the report DRIVER', (c) => [...N(c), ...F, '--report', '--', `x${ch}y.mjs`], 'DRIVER');
    plain('out', '--out', (c) => std(c, '--out', `${c.o}${ch}`), '--out');
    res('out-res', 'the resolved --out', (c) => std2(c, '--out', viaS(c, 'o')), '--out (resolved)', (c) => dotdot(c, bad));
    res('node-res', 'the resolved --node', (c) => ['--node', viaS(c, 'b/node'), ...F, '--runs', '2', c.b, c.a], '--node (resolved)',
        (c) => { dotdot(c, bad); putNode(c, j(c, bad, 'b', 'node')); });
    res('drvres-b', 'the resolved DRIVER_BEFORE', (c) => [...N(c), ...F, '--runs', '2', viaS(c, 'w/x.mjs'), c.a], 'DRIVER (resolved)',
        (c) => { dotdot(c, bad); putDrv(j(c, bad, 'w', 'x.mjs')); });
    res('drvres-a', 'the resolved DRIVER_AFTER', (c) => [...N(c), ...F, '--runs', '2', c.b, viaS(c, 'w/x.mjs')], 'DRIVER (resolved)',
        (c) => { dotdot(c, bad); putDrv(j(c, bad, 'w', 'x.mjs')); });
    res('drvres-rep', 'the resolved report DRIVER', (c) => [...rep(c, viaS(c, 'w/x.mjs')), '--runs', '2'], 'DRIVER (resolved)',
        (c) => { dotdot(c, bad); putDrv(j(c, bad, 'w', 'x.mjs')); });
}

// ---- accept rows ----
const want = (r, f, out) => { if (r.stdout !== out) f.push(`stdout: ${JSON.stringify(r.stdout)}, want ${JSON.stringify(out)}`); if (r.stderr !== '') f.push(`stderr: ${JSON.stringify(r.stderr)}`); };
const has = (r, f, w) => { const l = r.stdout.split('\n'); for (const x of w) if (!l.includes(x)) f.push(`stdout: no line ${JSON.stringify(x)}`); };
const listing = (c, f, root, sides, runs) => {
    const ls = (p) => (existsSync(p) ? readdirSync(p).sort() : null);
    const eq = (p, w) => { const g = ls(p); if (JSON.stringify(g) !== JSON.stringify(w)) f.push(`check: ${p} holds ${JSON.stringify(g)}, want ${JSON.stringify(w)}`); };
    eq(root, ['raw', 'report.txt']); eq(join(root, 'raw'), sides);
    const files = [];
    for (let k = 1; k <= runs; k++) for (const x of ['err', 'log', 'out']) files.push(`run.${k}.${x}`);
    for (const s of sides) eq(join(root, 'raw', s), files.sort());
};
const reportIs = (f, path, out) => { const g = existsSync(path) ? rd(path) : null; if (g !== out) f.push(`check: report.txt ${JSON.stringify(g)} != stdout`); };
const outHead = (c, dir) => lines(...HEAD(c, 'diff', 2), `out     ${dir}`, ...DRIVERS(c), ...SAME_TAIL);
const nodeEnv = (c) => ({ NODE: c.node });
ROWS.push(
    K('K-runs2', '--runs 2: 3 + 4 spawns, the exact output', (c) => std2(c), { check: (c, r, f) => want(r, f, sameOut(c, 2)) }),
    K('K-default', 'default runs 3: 3 + 6 spawns', (c) => std(c), { calls: (c) => diffCalls(c, 3), check: (c, r, f) => want(r, f, sameOut(c, 3)) }),
    K('K-runs20', '--runs 20: 3 + 40 spawns', (c) => std(c, '--runs', '20'), { calls: (c) => diffCalls(c, 20), check: (c, r, f) => want(r, f, sameOut(c, 20)) }),
    K('K-diff', 'fold-1 / fold-arr: DIFF, exit 1', (c) => std2(c), {
        rc: 1, fake: { fx: ['fold-1', 'fold-arr'] },
        check: (c, r, f) => want(r, f, lines(...HEAD(c, 'diff', 2), ...DRIVERS(c), ...DIFF_TAIL)),
    }),
    K('K-report', '--report: 3 + 3 spawns, OK', (c) => rep(c, c.b), {
        calls: (c) => repCalls(c, 3), check: (c, r, f) => want(r, f, lines(...HEAD(c, 'report', 3), `driver  ${c.b}`, '', ...REPORT_TAIL)),
    }),
    K('K-ddash', 'drivers after --, =value forms', (c) => [`--node=${c.node}`, '--fn=target', '--runs=2', '--', c.b, c.a],
        { check: (c, r, f) => want(r, f, sameOut(c, 2)) }),
    K('K-node-env', '$NODE is read when --node is absent', (c) => [...F, '--runs', '2', c.b, c.a], {
        env: nodeEnv, check: (c, r, f) => want(r, f, sameOut(c, 2)),
    }),
    // PATH's `node` is a stub too (its own ledger), so no real node can run here
    K('K-node-env-path', '$NODE wins over node on PATH', (c) => [...F, '--runs', '2', c.b, c.a], {
        env: (c) => ({ NODE: c.node, PATH: `${j(c, 'path')}:${process.env.PATH}` }),
        setup: (c) => putNode(c, j(c, 'path', 'node'), {}, j(c, 'spawn2.log')),
        check: (c, r, f) => { want(r, f, sameOut(c, 2)); if (existsSync(j(c, 'spawn2.log'))) f.push('check: the PATH node was spawned'); },
    }),
    K('K-node-wins', '--node wins over $NODE', (c) => std2(c), {
        env: (c) => ({ NODE: j(c, 'other', 'node') }),
        setup: (c) => putNode(c, j(c, 'other', 'node'), {}, j(c, 'spawn2.log')),
        check: (c, r, f) => { want(r, f, sameOut(c, 2)); if (existsSync(j(c, 'spawn2.log'))) f.push('check: $NODE was spawned'); },
    }),
    K('K-natives', '--v8-flags --allow-natives-syntax reaches every driver run', (c) => std2(c, '--v8-flags', '--allow-natives-syntax'), {
        calls: (c) => diffCalls(c, 2, { fl: '--allow-natives-syntax ' }),
        check: (c, r, f) => want(r, f, sameOut(c, 2, { fl: '--allow-natives-syntax ' })),
    }),
    K('K-tune', 'two tuning flags (numeric and bool)', (c) => std2(c, '--v8-flags', '--max-lazy --stack-size=900'), {
        calls: (c) => diffCalls(c, 2, { fl: '--max-lazy --stack-size=900 ' }),
        check: (c, r, f) => want(r, f, sameOut(c, 2, { fl: '--max-lazy --stack-size=900 ' })),
    }),
    K('K-noturbolev', '--no-turbolev is an accepted bool', (c) => std2(c, '--v8-flags', '--no-turbolev'), {
        calls: (c) => diffCalls(c, 2, { fl: '--no-turbolev ' }),
    }),
    K('K-24', 'node 24 is known', (c) => std2(c), {
        fake: { major: 24 }, check: (c, r, f) => want(r, f, sameOut(c, 2, { ver: 'v24.22.3  v8 13.6.233.17-node.50  platform darwin-arm64' })),
    }),
    K('K-27', 'node 27 is known', (c) => std2(c), {
        fake: { major: 27 }, check: (c, r, f) => want(r, f, sameOut(c, 2, { ver: 'v27.0.0  v8 14.9.1.1-node.1  platform darwin-arm64' })),
    }),
    // node 22 passes the node gate with its own banner; the node 26 corpus then has no such section: NO-VERDICT
    K('K-22arm', 'node 22 arm64 banner', (c) => std2(c), {
        rc: 2, fake: { major: 22 },
        check: (c, r, f) => has(r, f, [HEAD(c, 'diff', 2, { graph: 'V8.TFTurboshaftRecreateSchedule', ver: 'v22.23.5  v8 12.4.254.21-node.56  platform darwin-arm64' })[1], 'VERDICT NO-VERDICT']),
    }),
    K('K-22x64', 'node 22 x64 banner', (c) => std2(c), {
        rc: 2, fake: { major: '22-x64' },
        check: (c, r, f) => has(r, f, [HEAD(c, 'diff', 2, { graph: 'before instruction selection' })[1], 'VERDICT NO-VERDICT']),
    }),
    K('K-out', '--out: report.txt == stdout, raw/<side>/run.<k>.{out,err,log}, the out line', (c) => std2(c, '--out', c.o), {
        calls: (c) => diffCalls(c, 2, { root: `${c.o}/raw` }),
        check: (c, r, f) => { want(r, f, outHead(c, c.o)); reportIs(f, join(c.o, 'report.txt'), r.stdout); listing(c, f, c.o, ['after', 'before'], 2); },
    }),
    K('K-out-old', 'an old report.txt is emptied first; an empty raw/ is accepted', (c) => std2(c, '--out', c.o), {
        setup: (c) => { mkdirSync(join(c.o, 'raw'), { recursive: true }); writeFileSync(join(c.o, 'report.txt'), 'OLD\n'); },
        calls: (c) => diffCalls(c, 2, { root: `${c.o}/raw` }),
        check: (c, r, f) => reportIs(f, join(c.o, 'report.txt'), r.stdout),
    }),
    K('K-out-rep', '--report --out: raw/one', (c) => rep(c, '--out', c.o, c.b), {
        calls: (c) => repCalls(c, 3, `${c.o}/raw`),
        check: (c, r, f) => { reportIs(f, join(c.o, 'report.txt'), r.stdout); listing(c, f, c.o, ['one'], 3); },
    }),
    K('K-out-dashx', '--out -x works as ./-x', (c) => std2(c, '--out', '-x'), {
        calls: (c) => diffCalls(c, 2, { root: `${c.cwd}/-x/raw` }),
        check: (c, r, f) => { want(r, f, outHead(c, join(c.cwd, '-x'))); listing(c, f, join(c.cwd, '-x'), ['after', 'before'], 2); },
    }),
    ...[['-h', 'K-help'], ['--help', 'K-help-long']].map(([a, id]) => K(id, `${a}: the header on stdout, exit 2`, () => [a], {
        rc: 2, calls: () => [],
        check: (c, r, f) => { if (!r.stdout.startsWith('ir-diff.sh -- ')) f.push('stdout: no header'); if (r.stderr !== '') f.push(`stderr: ${r.stderr}`); },
    })),
);
const BYID = new Map(ROWS.map((r) => [r.id, r]));

// run one row against ROOTPATH: failure strings, each starting with its tag (rc / stdout / stderr / calls / tree / tmp / check)
function run(root, row) {
    const c = mkCase(row.fake ?? {});
    if (row.setup) row.setup(c);
    const t0 = tree(c);
    const args = row.args(c);
    const r = spawn(BASH, [root, ...args], { cwd: c.cwd, env: cleanEnv({ TMPDIR: c.tmp, ...(row.env ? row.env(c) : {}) }) },
        `${row.id} ir-diff`);
    const t1 = tree(c);
    const f = [];
    const rc = row.kind === 'refuse' ? 2 : row.rc;
    if (r.status !== rc) f.push(`rc: ${r.status}, want ${rc}`);
    const wc = row.kind === 'refuse' ? CALLS[row.calls] : row.calls(c);
    const got = ledger(c);
    if (JSON.stringify(got) !== JSON.stringify(wc)) f.push(`calls: ${JSON.stringify(got)}, want ${JSON.stringify(wc)}`);
    if (row.kind === 'refuse') {
        const m = typeof row.msg === 'function' ? row.msg(c) : row.msg;
        if (r.stdout !== '') f.push(`stdout: ${JSON.stringify(r.stdout)}, want ''`);
        const w = `ir-diff: ${m}\nVERDICT NO-VERDICT\n`;
        if (row.tail ? !r.stderr.endsWith(w) : r.stderr !== w) f.push(`stderr: ${JSON.stringify(r.stderr)}, want ${JSON.stringify(w)}`);
        if (JSON.stringify(t0) !== JSON.stringify(t1)) f.push(`tree: changed\n--- before\n${t0.join('\n')}\n--- after\n${t1.join('\n')}`);
    } else {
        const v = r.stdout.split('\n').filter((l) => /^VERDICT (SAME|DIFF|OK|NO-VERDICT)$/.test(l));
        if (!row.id.startsWith('K-help') && v.length !== 1) f.push(`stdout: ${v.length} VERDICT lines`);
        if (row.check) row.check(c, r, f);
    }
    const left = readdirSync(c.tmp);
    if (left.length !== 0) f.push(`tmp: TMPDIR holds ${JSON.stringify(left)}`);
    if (row.cleanup) row.cleanup(c);
    return { f, r, seen: `${JSON.stringify(got)}\n${r.stderr}` };
}

test('F-1 the fake node is mode 755 and refuses an unrecognised call (exit 97)', { skip }, () => {
    assert.equal(lstatSync(FAKE).mode & 0o111, 0o111, 'fake-node.sh must be committed 100755');
    const c = mkCase();
    const r = spawn(c.node, ['--bogus'], {}, 'F-1 fake node');
    assert.equal(r.status, 97);
    assert.equal(r.stderr, 'fake node: unrecognised call: --bogus\n');
    assert.deepEqual(ledger(c), ['SPAWN --bogus']);
});

test('rows: ids unique, row floor', () => {
    assert.equal(BYID.size, ROWS.length, 'duplicate row id');
    assert.ok(ROWS.length >= 170, `row floor: ${ROWS.length}`);
});

for (const row of ROWS) {
    test(`${row.id}: ${row.title}`, { skip: skip || (row.perm ? PERMSKIP : false) }, () => {
        const { f, r } = run(ROOT, row);
        assert.deepEqual(f, [], `${row.id}\n${f.join('\n')}\n${msgOf(r)}`);
    });
}

test('--self-test: exit 0, the last line counts 242 checks', { skip }, () => {
    const d = mk('st');
    const r = spawn(BASH, [ROOT, '--self-test'], { cwd: d, env: cleanEnv({ TMPDIR: d }) }, '--self-test');
    assert.equal(r.status, 0, r.stderr + r.stdout.slice(-2000));
    assert.equal(r.stdout.split('\n').filter((l) => l !== '').at(-1), 'self-test: 242 check(s) ok');
});

// ---- retention (ASSERTION 5) ----
// 20 refusals and 5 accepted runs under ONE private TMPDIR; returns what is left in it
function retention(root) {
    const tmp = mk('ret');
    const cycle = (args, c, rc) => {
        const r = spawn(BASH, [root, ...args], { cwd: c.cwd, env: cleanEnv({ TMPDIR: tmp }) }, 'retention ir-diff');
        assert.equal(r.status, rc, msgOf(r));
    };
    const ids = ['R-fn-none', 'R-drv-1', 'A-logcode', 'R-major23', 'R-tl-on'];
    for (let k = 0; k < 20; k++) {
        const row = BYID.get(ids[k % ids.length]);
        const c = mkCase(row.fake ?? {});
        cycle(row.args(c), c, 2);
    }
    for (let k = 0; k < 5; k++) { const c = mkCase(); cycle(std2(c), c, 0); }
    return readdirSync(tmp);
}
test('retention: 20 refusal cycles and 5 accepted runs leave 0 entries in TMPDIR', { skip }, () => {
    assert.deepEqual(retention(ROOT), []);
});

// ---- DC: the DIE census ----
const SEC_BEGIN = 'OPTS="--fn --report';
const SEC_END = '\nsay "ir-diff  node ';
const norm = (t) => t.slice(0, 40).split('"')[0];
function siteKeys(text) {
    const b = text.indexOf(SEC_BEGIN), e = text.indexOf(SEC_END);
    if (b < 0 || e < b) return null;
    const sec = text.slice(b, e).split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    const keys = [];
    for (const m of sec.matchAll(/\bdie "/g)) keys.push(norm(sec.slice(m.index + 5).split('\n')[0]));
    for (const m of sec.matchAll(/\bnl_(?:refuse|dir) "([^"]*)"/g)) keys.push(`nl:${m[1]}`);
    for (const m of sec.matchAll(/\bneed "\$@"/g)) keys.push('call:need');
    for (const m of sec.matchAll(/\busage;/g)) keys.push('usage');
    for (const m of sec.matchAll(/; self_test ;;/g)) keys.push('self_test');
    for (const m of sec.matchAll(/\bv8fl_check "\$NODE_RES"/g)) keys.push('call:v8fl_check');
    for (const m of sec.matchAll(/\brep_refuse "/g)) keys.push('call:rep_refuse');
    return keys;
}
const nl = (...ids) => ids.flatMap((i) => [`R-nl-${i}-lf`, `R-nl-${i}-cr`]);
// [the die text (norm()ed) or call, count in the section, row ids]
const DIE_MAP = [
    ['$a takes no =value', 1, ['R-eq-report', 'R-eq-st', 'R-eq-help', 'R-eq-dd']],
    ['$a must not be empty', 6, ['R-eq-empty', 'R-fn-empty', 'R-runs-empty', 'R-node-empty', 'R-v8-empty', 'R-out-empty']],
    ['call:need', 5, ['R-fn-noval', 'R-runs-noval', 'R-node-noval', 'R-v8-noval', 'R-out-noval']],
    ['nl:option name', 1, [...nl('opt'), 'R-nl-drv-noddash']],
    ['usage', 1, ['K-help', 'K-help-long']],
    ['--self-test takes no other argument', 1, ['R-st-other', 'R-st-pos']],
    ['self_test', 1, []],
    ['--report given more than once', 1, ['R-twice-report']],
    ['--fn given more than once', 1, ['R-twice-fn']],
    ['--runs given more than once', 1, ['R-twice-runs']],
    ['--node given more than once', 1, ['R-twice-node']],
    ['--v8-flags given more than once', 1, ['R-twice-v8']],
    ['--out given more than once', 1, ['R-twice-out']],
    ['unknown option: $a$(hint ', 1, ['R-unk-bogus', 'R-unk-hint', 'R-unk-hint2', 'R-unk-short']],
    ['nl:the cwd', 1, nl('cwd')], ['nl:--fn', 1, nl('fn')], ['nl:--runs', 1, nl('runs')], ['nl:--node', 1, nl('node')],
    ['nl:--v8-flags', 1, nl('v8')], ['nl:DRIVER', 1, nl('drv-b', 'drv-a', 'drv-rep')], ['nl:--out', 1, nl('out')],
    ["--runs must be 2..20, got '$RUNS_ARG'", 1, ['R-runs-1', 'R-runs-21', 'R-runs-abc', 'R-runs-0', 'R-runs-100', 'R-runs-neg', 'R-runs-frac']],
    ['--fn NAME is required', 1, ['R-fn-none']],
    ['--fn takes one identifier (letters, digits, _ and \\$; no digit first)', 1, ['R-fn-1x', 'R-fn-dash', 'R-fn-space', 'R-fn-get', 'R-fn-set']],
    ['diff mode requires exactly 2 drivers (DRIVER_BEFORE DRIVER_AFTER), got ${#POS[@]}', 1, ['R-drv-0', 'R-drv-1', 'R-drv-3']],
    ['DRIVER_BEFORE not readable: ${POS[0]}', 1, ['R-drv-miss-b', 'R-drv-dir-b', 'R-drv-000']],
    ['DRIVER_AFTER not readable: ${POS[1]}', 1, ['R-drv-miss-a', 'R-drv-dir']],
    ['$MODE mode requires exactly 1 driver, got ${#POS[@]}', 1, ['R-drv-rep0', 'R-drv-rep2']],
    ['DRIVER not readable: ${POS[0]}', 1, ['R-drv-miss-rep', 'R-drv-dir-rep']],
    ['--v8-flags must not be empty', 1, []],
    ['--v8-flags needs at least one flag, got only blanks', 1, ['R-v8-blank']],
    ["--v8-flags takes flags only (each starts with -- and a letter), got '$f'", 1, ['R-v8-bare', 'R-v8-single']],
    ['--v8-flags must not set $f: conflicts with', 1, ['R-v8-rec', 'R-v8-rec-us', 'R-v8-rec-no', 'R-v8-spark', 'R-v8-spark-us', 'R-v8-stress', 'R-v8-stress-us']],
    ['--v8-flags must not set $f: it turns off', 1, ['R-v8-dis', 'R-v8-dis-us']],
    ['--v8-flags must not set $f: node preload', 1, ['R-v8-require', 'R-v8-import', 'R-v8-loader', 'R-v8-xloader', 'R-v8-envfile', 'R-v8-xcfg', 'R-v8-xdef', 'R-v8-eval', 'R-v8-print', 'R-v8-printbc']],
    ['--v8-flags must not set $f: Turbolev rep', 1, ['R-v8-turbolev', 'R-v8-turbolev-eq', 'R-v8-tlf', 'R-v8-tlf-us']],
    ['--v8-flags must not set $f: it logs code', 1, ['R-v8-ifns', 'R-v8-ifns-us']],
    ['--out: $OUT is a symlink (refused)', 1, ['O-dir-symlink']],
    ['--out: $OUT exists and is not a directory', 1, ['O-dir-file']],
    ['--out: $OUT/raw exists and is not a directory', 1, ['O-raw-file']],
    ['--out: $OUT/raw is not readable', 1, ['O-raw-unreadable']],
    ['--out: $OUT/raw is a symlink (refused)', 1, ['O-raw-symlink']],
    ['--out: $OUT/raw is not empty (give a new or empty DIR)', 1, ['O-raw-nonempty']],
    ['--out: $OUT/report.txt is a symlink (refused)', 1, ['O-rep-symlink']],
    ['--out: cannot write $OUT/report.txt', 1, ['O-rep-ro', 'O-dir-ro']],
    ['--out: $OUT/report.txt has another hard link (refused)', 1, ['O-rep-hardlink', 'O-dashx-hardlink']],
    ['--out: cannot create $OUT/raw ($OUT_UP is not a writable directory)', 1, ['O-raw-ro']],
    ['nl:--out (resolved)', 2, nl('out-res')],
    ['call:rep_refuse', 1, []],
    ['node binary not found: $NODE_BIN', 1, ['R-node-notfound']],
    ['node binary is not a file on PATH: $NODE_BIN -> $NODE_RES', 1, ['R-node-builtin']],
    ['node binary is not executable: $NODE_RES', 1, ['R-node-slash', 'R-node-nonexec', 'R-node-dir']],
    ['node binary: cannot resolve directory of $NODE_RES', 1, ['R-node-cd']],
    ['node binary is not an executable file: $NODE_RES', 1, ['R-node-dotdot']],
    ['nl:--node (resolved)', 1, nl('node-res')],
    ['node binary: an = is not allowed in the resolved path: $NODE_RES', 1, ['R-node-eq']],
    ['DRIVER_BEFORE: cannot resolve directory of ${POS[0]}', 2, ['R-drv-dd-b']],
    ['DRIVER_AFTER: cannot resolve directory of ${POS[1]}', 2, ['R-drv-dd-a']],
    ['nl:DRIVER (resolved)', 2, nl('drvres-b', 'drvres-a', 'drvres-rep')],
    ['DRIVER: cannot resolve directory of ${POS[0]}', 2, ['R-drv-dd-rep']],
    ['cannot probe $NODE_RES', 1, ['R-p-exit1']],
    ['cannot read node version / V8 version / platform-arch from $NODE_RES', 1, ['R-p-junk']],
    ['$WANT: $NODE_RES is $GOT_VER $GOT_PA', 1, ['R-major23', 'R-arch22']],
    ['call:v8fl_check', 1, ['A-graph', 'A-filter', 'A-logcode', 'A-logfile', 'A-nologiso', 'A-deopt', 'A-inspect', 'A-int-noval', 'A-opts-fail', 'A-opts-empty', 'A-opts-junk']],
    ['cannot run $NODE_RES --v8-options', 1, []],
    ['Turbolev is on by default in this V8 ($TL_STATE)', 1, ['R-tl-on', 'R-tlf-on']],
    ['cannot read the --turbolev default from $NODE_RES --v8-options', 1, ['R-tl-unread', 'R-tlf-unread']],
    ['cannot create a private temp dir (mktemp -d)', 1, ['R-tmpdir']],
    ['cannot resolve the private temp dir $IRD_TMP', 1, []],
    ['cannot create the private dirs in $IRD_TMP', 3, []],
    ['--out: cannot create $OUT/raw/{before,after}', 1, []],
    ['--out: cannot create $OUT/raw/one', 1, []],
    ['--out: cannot write $REPORT', 1, []],
];
const UNREACHED = new Map([
    ['self_test', 'the --self-test run is its own test below (242 checks), not a row of the table'],
    ['--v8-flags must not be empty', 'the option case arm already dies on an empty --v8-flags value'],
    ['call:rep_refuse', 'the input-as-report.txt rows live in test/out-input-refuse.test.mjs'],
    ['cannot run $NODE_RES --v8-options', 'the same stub answer already dies in v8fl_read on the read before it'],
    ['cannot resolve the private temp dir $IRD_TMP', 'cd into the dir mktemp just made cannot fail without a race'],
    ['cannot create the private dirs in $IRD_TMP', 'mkdir inside the dir mktemp just made cannot fail without a race'],
    ['--out: cannot create $OUT/raw/{before,after}', 'the pre-check of OUT_UP already refuses an uncreatable raw dir'],
    ['--out: cannot create $OUT/raw/one', 'the pre-check of OUT_UP already refuses an uncreatable raw dir'],
    ['--out: cannot write $REPORT', 'the pre-check already refuses an unwritable report.txt'],
].map(([k, v]) => [norm(k), v]));
// not counted above: the post-mkdir nl_refuse of --out is a backstop (nl_dir refuses first), and the cd-failure arms of
// the DRIVER resolution share their text with the -ef arm, which the R-drv-dd rows reach
function census(text, rowIds = new Set(ROWS.map((r) => r.id))) {
    const keys = siteKeys(text);
    if (keys === null) return ['the CLI section markers are missing'];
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
    for (const row of ROWS) if (row.kind === 'refuse' && !mapped.has(row.id)) bad.push(`refuse row ${row.id} maps to no site`);
    return bad;
}
test('DC census: every die / nl_refuse / nl_dir site of the CLI and set-up part maps to a row or UNREACHED', { skip }, () => {
    assert.deepEqual(census(rd(ROOT)), []);
    for (const [k, why] of UNREACHED) assert.ok(why.length > 20, `UNREACHED ${k} needs a reason`);
});
test('DC control: one injected die site turns the census red', { skip }, () => {
    const t = rd(ROOT);
    const at = SEC_END;
    assert.equal(t.split(at).length, 2, 'anchor must match exactly once');
    const bad = census(t.split(at).join(`\n[[ x ]] || die "injected ird site"${at}`));
    assert.ok(bad.some((x) => x.startsWith('unmapped site "injected ird site')), bad.join('\n'));
});
test('DC control: one removed site turns the census red', { skip }, () => {
    const t = rd(ROOT);
    const at = 'nl_refuse "--fn" "$FN"\n';
    assert.equal(t.split(at).length, 2, 'anchor must match exactly once');
    const bad = census(t.split(at).join(''));
    assert.ok(bad.some((x) => x.startsWith('stale map key "nl:--fn"')), bad.join('\n'));
});

// ---- twins: a private copy of the root, one edit of the tool part (self_test() quotes many of its texts) ----
function mutate(src, anchor, repl, id) {
    const a = src.indexOf('\nself_test() {');
    const z = src.indexOf('# CLI PARSING & VALIDATION');
    const e = src.lastIndexOf('\n}\n', z);
    assert.ok(a > 0 && e > a && z > e, `${id}: the self_test() cut points are missing`);
    const parts = [src.slice(0, a), src.slice(a, e + 3), src.slice(e + 3)];
    const n = [0, 2].reduce((s, i) => s + parts[i].split(anchor).length - 1, 0);
    assert.equal(n, 1, `${id}: anchor must match exactly once in the tool part, matched ${n}`);
    for (const i of [0, 2]) parts[i] = parts[i].split(anchor).join(repl);
    return parts.join('');
}
// GUARD: the die whose text starts with t becomes a no-op
const G = (t, pre = '') => [`${pre}die "${t}`, `${pre}: "${t}`];
const DRIVES = /--trace-turbo-graph/;
const nlr = (...i) => i.flatMap((x) => [`R-nl-${x}-lf`, `R-nl-${x}-cr`]);
const M = (id, [anchor, repl], rows, seen, tags = ['calls', 'rc', 'stderr']) => ({ id, anchor, repl, rows, seen, tags });
const ERR = ['stderr'];
const MUTS = [
    // refusal families
    M('fn-required', G('--fn NAME is required'), ['R-fn-none'], /got ''/, ERR),
    M('fn-ident', G('--fn takes one identifier'), ['R-fn-1x', 'R-fn-dash'], DRIVES),
    M('empty-value', ['[[ -n "$v" ]] || die "$a must not be empty"; FN=', '[[ -n "$v" ]] || : ; FN='], ['R-fn-empty'], /--fn NAME is required/, ERR),
    M('eq-empty', ['--fn|--runs|--node|--v8-flags|--out) [[ -n "$v" ]] || die', '--fn|--runs|--node|--v8-flags|--out) [[ -n "$v" ]] || :'], ['R-eq-empty'], /takes one identifier/),
    M('eq-flag', G('$a takes no =value'), ['R-eq-report'], DRIVES),
    M('twice-runs', G('--runs given more than once'), ['R-twice-runs'], DRIVES),
    M('need', ['[[ $# -ge 2 ]] || die', '[[ $# -ge 2 ]] || :'], ['R-runs-noval'], /unbound variable/),
    M('unknown', ['-*) die "unknown option: $a$(hint "$a") (see --help)" ;;', '-*) shift ;;'], ['R-unk-bogus'], DRIVES),
    M('self-alone', ['die "--self-test takes no other argument"; self_test ;;', 'shift ;;'], ['R-st-pos'], DRIVES),
    M('runs-range', G('--runs must be 2..20'), ['R-runs-1', 'R-runs-21'], DRIVES),
    M('two-drivers', G('diff mode requires exactly 2 drivers'), ['R-drv-3'], DRIVES),
    M('one-driver', G('$MODE mode requires exactly 1 driver'), ['R-drv-rep2'], DRIVES),
    M('drv-before', G('DRIVER_BEFORE not readable'), ['R-drv-miss-b'], /cannot resolve directory/, ERR),
    M('drv-after', G('DRIVER_AFTER not readable'), ['R-drv-miss-a'], /cannot resolve directory/, ERR),
    M('drv-report', G('DRIVER not readable'), ['R-drv-miss-rep'], /cannot resolve directory/, ERR),
    M('v8-blank', G('--v8-flags needs at least one flag'), ['R-v8-blank'], /unbound variable|--trace-turbo-graph/),
    M('v8-dashes', G('--v8-flags takes flags only'), ['R-v8-bare'], /only V8 tuning flags/),
    M('v8-sync', G('--v8-flags must not set $f: conflicts'), ['R-v8-rec', 'R-v8-stress-us'], /only V8 tuning flags|--trace-turbo-graph/),
    M('v8-disallow', G('--v8-flags must not set $f: it turns off'), ['R-v8-dis'], /only V8 tuning flags|--trace-turbo-graph/),
    M('v8-preload', G('--v8-flags must not set $f: node preload'), ['R-v8-require', 'R-v8-eval'], /only V8 tuning flags/),
    M('v8-turbolev', G('--v8-flags must not set $f: Turbolev'), ['R-v8-turbolev', 'R-v8-tlf-us'], /only V8 tuning flags|--trace-turbo-graph/),
    M('v8-frames', G('--v8-flags must not set $f: it logs code'), ['R-v8-ifns'], /only V8 tuning flags|--trace-turbo-graph/),
    M('v8-allow', ['v8fl_check "$NODE_RES"\n', ':\n'], ['A-logcode', 'A-graph'], DRIVES),
    M('major', ['graph_banner "$NODE_MAJOR" "${GOT_PA##*-}" || die', 'graph_banner "$NODE_MAJOR" "${GOT_PA##*-}" || :'], ['R-major23', 'R-arch22'], /--v8-options/),
    M('turbolev-on', G('Turbolev is on by default'), ['R-tl-on'], DRIVES),
    M('turbolev-unread', G('cannot read the --turbolev default'), ['R-tl-unread'], DRIVES),
    M('out-dir-symlink', G('--out: $OUT is a symlink'), ['O-dir-symlink'], DRIVES),
    M('out-dir-file', G('--out: $OUT exists and is not a directory'), ['O-dir-file'], /cannot create|cannot write/, ERR),
    M('out-raw-file', G('--out: $OUT/raw exists and is not a directory'), ['O-raw-file'], /is not readable|is not empty|cannot create/, ERR),
    M('out-raw-symlink', G('--out: $OUT/raw is a symlink'), ['O-raw-symlink'], DRIVES),
    M('out-raw-nonempty', G('--out: $OUT/raw is not empty'), ['O-raw-nonempty'], DRIVES),
    M('out-rep-symlink', G('--out: $OUT/report.txt is a symlink'), ['O-rep-symlink'], DRIVES),
    M('out-rep-hardlink', G('--out: $OUT/report.txt has another hard link'), ['O-rep-hardlink'], DRIVES),
    M('node-notfound', G('node binary not found'), ['R-node-notfound'], /not a file on PATH/, ERR),
    M('node-builtin', G('node binary is not a file on PATH'), ['R-node-builtin'], /not executable/, ERR),
    M('node-exec', G('node binary is not executable'), ['R-node-nonexec'], /cannot probe/, ERR),
    M('node-ef', G('node binary is not an executable file'), ['R-node-dotdot'], DRIVES),
    M('node-eq', G('node binary: an = is not allowed'), ['R-node-eq'], /cannot probe|--v8-options|SPAWN/),
    // CR / LF, one twin per call site
    M('nl-option', ['nl_refuse "option name" "$a"', ':'], nlr('opt'), /unknown option/, ERR),
    M('nl-cwd', ['nl_refuse "the cwd" "$PWD"', ':'], nlr('cwd'), DRIVES),
    M('nl-fn', ['nl_refuse "--fn" "$FN"', ':'], nlr('fn'), /takes one identifier/, ERR),           // FN_RE shadows: text only
    M('nl-runs', ['nl_refuse "--runs" "$RUNS"', ':'], nlr('runs'), /--runs must be 2[.][.]20/, ERR), // 2..20 shadows: text only
    M('nl-node', ['nl_refuse "--node" "$NODE_BIN"', ':'], nlr('node'), /node binary not found/, ERR), // missing file shadows: text only
    M('nl-v8', ['nl_refuse "--v8-flags" "$V8FLAGS"', ':'], nlr('v8'), /SPAWN -p/, ['calls']),        // killed by its probe spawn
    M('nl-driver', ['nl_refuse "DRIVER" ${POS[@]+"${POS[@]}"}', ':'], nlr('drv-b', 'drv-a', 'drv-rep'), /not readable/, ERR), // text only
    M('nl-out', ['nl_refuse "--out" "$OUT"', ':'], nlr('out'), /--out [(]resolved[)]/, ERR),         // nl_dir shadows: text only
    M('nl-out-res', ['nl_dir "--out (resolved)" "$OUT"', ':'], nlr('out-res'), /SPAWN -p/, ['calls']),
    M('nl-node-res', ['nl_refuse "--node (resolved)" "$NODE_RES"', ':'], nlr('node-res'), DRIVES),
    M('nl-drv-res', ['nl_refuse "DRIVER (resolved)" "$DRV_B_DIR/$DRV_B_BASE" "$DRV_A_DIR/$DRV_A_BASE"', ':'], nlr('drvres-b', 'drvres-a'), DRIVES),
    M('nl-drv-res-rep', ['nl_refuse "DRIVER (resolved)" "$DRV_DIR/$DRV_BASE"', ':'], nlr('drvres-rep'), DRIVES),
    // accept rows
    M('env-node', ['NODE_BIN="${NODE:-node}"', 'NODE_BIN=node'], ['K-node-env-path'], /^\[\]\n$/),
    M('dashx', ['[[ "$OUT" != -* ]] || OUT="./$OUT"', ':'], ['O-dashx-hardlink'], DRIVES),
    M('report-emptied', ['{ : >"$REPORT"; } 2>/dev/null', '{ : >>"$REPORT"; } 2>/dev/null'], ['K-out-old'], DRIVES, ['check']),
    M('out-line', ['then say "out     $OUT"; fi', 'then :; fi'], ['K-out'], DRIVES, ['stdout']),
    M('runs-20', ['$RUNS -le 20 ]]', '$RUNS -le 19 ]]'], ['K-runs20'], /--runs must be 2[.][.]20/),
    M('alternate', ['run_side after  "$DRV_A_DIR" "$DRV_A_BASE" "$k"', 'run_side after  "$DRV_B_DIR" "$DRV_B_BASE" "$k"'], ['K-runs2'], /[/]after[/]v8[.]log --no-logfile-per-isolate [.][/]b[.]mjs/, ['calls']),
];
test('twins: ids unique, kill rows exist and are not chmod rows', () => {
    assert.equal(new Set(MUTS.map((m) => m.id)).size, MUTS.length);
    for (const m of MUTS) {
        assert.ok(m.rows.length > 0, m.id);
        for (const id of m.rows) assert.ok(BYID.has(id) && !BYID.get(id).perm, `${m.id}: unknown or chmod row ${id}`);
        assert.notEqual(m.anchor, m.repl, `${m.id}: the edit is a no-op`);
    }
});
const twinFile = (id, text) => { const p = join(mk('mut'), 'ir-diff.sh'); writeFileSync(p, text); return p; };
for (const m of MUTS) {
    test(`twin ${m.id}: red on its own row(s) for its own reason; the unmutated copy passes`, { skip }, () => {
        const src = rd(ROOT);
        const same = twinFile(m.id, src);
        const p = twinFile(m.id, mutate(src, m.anchor, m.repl, m.id));
        for (const id of m.rows) {
            const row = BYID.get(id);
            const base = run(same, row);
            assert.deepEqual(base.f, [], `${m.id} / ${id}: the unmutated copy must pass\n${base.f.join('\n')}`);
            const mut = run(p, row);
            assert.ok(mut.f.length > 0, `${m.id} / ${id}: twin not caught, the row stayed green\n${msgOf(mut.r)}`);
            assert.ok(m.tags.some((t) => mut.f.some((x) => x.startsWith(`${t}:`))),
                `${m.id} / ${id}: red, but not on ${m.tags.join('|')}\n${mut.f.join('\n')}`);
            assert.match(mut.seen, m.seen, `${m.id} / ${id}: red, but not for its own reason`);
        }
    });
}
test('twin trap-rm: the rm -rf dropped from the EXIT trap leaves exactly 5 entries', { skip }, () => {
    const p = twinFile('trap-rm', mutate(rd(ROOT), 'then rm -rf \\"\\$IRD_TMP\\"; fi', 'then :; fi', 'trap-rm'));
    const left = retention(p);
    assert.equal(left.length, 5, JSON.stringify(left));
    for (const n of left) assert.match(n, /^ir-diff\.[A-Za-z0-9]{6}$/);
});
test('control: a broken build (a planted `if then`) is red on a row', { skip }, () => {
    const p = twinFile('broken', mutate(rd(ROOT), 'hint() { local o;', 'if then\nhint() { local o;', 'broken'));
    const { f, r } = run(p, BYID.get('R-fn-none'));
    assert.ok(f.some((x) => x.startsWith('stderr:')), f.join('\n'));
    assert.match(r.stderr, /syntax error/);
});
