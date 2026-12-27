// test/suite-run-rows.mjs -- helpers + check functions of test/suite-run.test.mjs (lanes r5 lane T, suite-run 1.5.0
// PLAN-G2 B3). No test() here: the test file and a later mutants file iterate the ONE list G2_CHECKS.
// Oracle = PLAN-G2 ASSERTIONS 1-3, 5 and the P0 rows, written from the spec text and the refusal texts of lib/stage.sh
// and lib/common.sh (shipped unedited into the runner), never from the runner's code.
// Every check is `check...(root, opts) -> null | 'problem text'` (A5: a promise of that). A runner misbehaviour (a
// wrong exit, a missing line, a run killed at its cap) comes back as text; a failure of the harness itself (the
// private git repo, a file system call) throws, so a "non-null" row never passes on a broken harness.
// Roots: DRAFT = the frozen research draft (fixture), LIVE = env SUITE_RUN_ROOT or PKG/suite-run.sh. The runner is
// spawned as BASH (env SUITE_RUN_BASH or `bash`) with cwd = the env dir and one line on stdin.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, realpathSync, lstatSync,
    copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { capSync } from './spawn-cap.mjs';
import { rec, fileBy, gone } from './pid-identity.mjs';

export const PKG = dirname(dirname(fileURLToPath(import.meta.url)));
export const DRAFT = join(PKG, 'test', 'fixtures', 'suite-run', 'draft.sh');
export const LIVE = process.env.SUITE_RUN_ROOT || join(PKG, 'suite-run.sh');
export const BASH = process.env.SUITE_RUN_BASH || 'bash';
export const RUN_CAP = 120000;
export const US = '\x1f';
export const TOOLS7 = ['allocation-diff', 'bytecode-budget', 'code-size-diff', 'deopt-diff', 'ic-diff',
    'inlining-budget-diff', 'shape-diff'];
export const M1 = 'export function add(a, b) { return a + b; }\n';
export const M2 = 'export function add(a, b) { return (a + b) | 0; }\n';
export const DRIVER = "import './M.js';\n";
export const NOTE = 'p stage: NOTE before and after modules are byte-identical: '
    + 'this run is a null control (expect SAME)';
export const DEMOTED = 'before and after modules are byte-identical: the DIFF is run-to-run noise';
export const KEPT = ', baseline kept (no verdict)';

// a conforming report: head, blank line, body, blank line, VERDICT line
export const OK = (w, body = 'body line') => `head line\n\n${body}\n\nVERDICT ${w}\n`;
export const sha8 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 8);

export function cleanEnv(extra = {}) {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_') || k.startsWith('npm_')) e[k] = undefined;
    for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS',
        'NODE_TEST_CONTEXT', 'TMPDIR', 'ME', 'EDITOR', 'VISUAL', 'POSIXLY_CORRECT', 'SHELLOPTS', 'BASH_ENV', 'ENV',
        'CDPATH']) {
        e[k] = undefined;   // undefined, never a bare delete: node re-adds NODE_V8_COVERAGE otherwise
    }
    return { ...e, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', ...extra };
}

// [major, minor] of BASH; throws when BASH does not run (a harness failure, never a problem text)
export function bashVer() {
    const r = capSync(BASH, ['-c', 'echo "${BASH_VERSINFO[0]} ${BASH_VERSINFO[1]}"'],
        { encoding: 'utf8', env: cleanEnv() }, 30000, 'suite-run rows: bash version');
    const m = /^(\d+) (\d+)\n$/.exec(r.stdout);
    if (r.status !== 0 || m === null) throw new Error(`bashVer: ${BASH} gave exit ${r.status}: ${r.stdout}${r.stderr}`);
    return [Number(m[1]), Number(m[2])];
}

// The fake tool, copied as <tools>/<tool>.sh for the seven. One ledger line per spawn (tool, argv joined by 0x1f,
// pid). For run number n (the 1-based count of ledger lines) it saves the files named by the two LAST argv words as
// <snap>/<n>.{before,after}.drv and, when SRT_MOD is set, the sibling file of that name from each driver's directory
// as <snap>/<n>.{before,after}.mod; a missing file leaves <name>.missing, never an error. Then it replays
// <ctl>/<tool>.{out,err,rc,mode}; mode grand = a bounded `sleep 30` grandchild (pid -> <ledger>.pids), then wait.
const FAKE = [
    '#!/bin/bash',
    't=$(basename "$0" .sh)',
    'c=$SRT_CTL/$t',
    'av=; f=1; b=; a=',
    'for x in "$@"; do',
    '  if [ $f = 1 ]; then f=0; else av=$av$(printf "\\037"); fi',
    '  av=$av$x; b=$a; a=$x',
    'done',
    'printf "%s\\t%s\\t%s\\n" "$t" "$av" "$$" >> "$SRT_LEDGER"',
    'n=$(wc -l < "$SRT_LEDGER" | tr -d " ")',
    'sv() { if [ -n "$1" ] && [ -f "$1" ]; then cp "$1" "$2"; else : > "$2.missing"; fi; }',
    'mkdir -p "$SRT_SNAP"',
    'sv "$b" "$SRT_SNAP/$n.before.drv"; sv "$a" "$SRT_SNAP/$n.after.drv"',
    'if [ -n "${SRT_MOD-}" ]; then',
    '  m1=; m2=',
    '  [ -n "$b" ] && m1=$(dirname "$b")/$SRT_MOD',
    '  [ -n "$a" ] && m2=$(dirname "$a")/$SRT_MOD',
    '  sv "$m1" "$SRT_SNAP/$n.before.mod"; sv "$m2" "$SRT_SNAP/$n.after.mod"',
    'fi',
    'mode=plain; [ -f "$c.mode" ] && mode=$(cat "$c.mode")',
    'case $mode in',
    '  grand) sleep 30 & echo $! >> "$SRT_LEDGER.pids"; wait;;',
    'esac',
    '[ -f "$c.out" ] && cat "$c.out"',
    '[ -f "$c.err" ] && cat "$c.err" >&2',
    'rc=0; [ -f "$c.rc" ] && rc=$(cat "$c.rc")',
    'exit "$rc"',
    '',
].join('\n');

export function lexists(p) {
    try { lstatSync(p); return true; } catch (err) {
        if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return false;
        throw err;
    }
}

export function setTool(e, t, { out = '', err = null, rc = 0, mode = null } = {}) {
    const c = join(e.ctl, t);
    writeFileSync(`${c}.out`, out);
    if (err === null) rmSync(`${c}.err`, { force: true }); else writeFileSync(`${c}.err`, err);
    writeFileSync(`${c}.rc`, String(rc));
    if (mode === null) rmSync(`${c}.mode`, { force: true }); else writeFileSync(`${c}.mode`, mode);
}
export const setAll = (e, spec) => { for (const t of TOOLS7) setTool(e, t, spec); };

// the env dir: tools (the seven fakes, SAME exit 0), ctl, snap, rtmp (the runner's TMPDIR); base is NOT created
function mkBase() {
    const d = realpathSync(mkdtempSync(join(tmpdir(), 'srt-')));
    const e = { d, tools: join(d, 'tools'), ctl: join(d, 'ctl'), snap: join(d, 'snap'), rtmp: join(d, 'rtmp'),
        base: join(d, 'base'), ledger: join(d, 'ledger.txt') };
    e.cleanup = () => rmSync(d, { recursive: true, force: true });
    try {
        for (const p of [e.tools, e.ctl, e.snap, e.rtmp]) mkdirSync(p);
        for (const t of TOOLS7) writeFileSync(join(e.tools, `${t}.sh`), FAKE);
        setAll(e, { out: OK('SAME') });
    } catch (err) { e.cleanup(); throw err; }
    return e;
}

// a two-driver pair (before.mjs + after.mjs + lite.conf) under e.pkg
export function twoDriver(e, name, conf) {
    const p = join(e.pkg, 'bench', 'lite', name);
    mkdirSync(p, { recursive: true });
    writeFileSync(join(p, 'before.mjs'), 'export default 1;\n');
    writeFileSync(join(p, 'after.mjs'), 'export default 2;\n');
    writeFileSync(join(p, 'lite.conf'), conf);
    return p;
}

// P0 env: no git repo, PKG_DIR = <d>/pkg, the two-driver pair p
function mkPlain(conf) {
    const e = mkBase();
    try {
        e.pkg = join(e.d, 'pkg');
        e.pair = twoDriver(e, 'p', conf);
    } catch (err) { e.cleanup(); throw err; }
    return e;
}

const GIT_C = ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgSign=false', '-c', 'tag.gpgSign=false',
    '-c', 'user.name=t', '-c', 'user.email=t@t'];
function gitRaw(repo, args) {
    const r = capSync('git', [...GIT_C, '-C', repo, ...args], { env: cleanEnv(), maxBuffer: 1 << 24 }, 30000,
        `suite-run rows: git ${args[0]}`);
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: exit ${r.status}: ${String(r.stderr)}`);
    return r.stdout;
}
const git = (repo, args) => String(gitRaw(repo, args));

export const stagedConf = (tools, mod = 'src/M.js') => `tools=${tools}\nfn=add\nmodule=${mod}\n`;

// the private git repo. layout 'top': the repo root IS PKG_DIR; 'sub': PKG_DIR = <repo>/pk (module= stays relative to
// the repo toplevel). src/M.js is the one tracked file: commit 1 = M1 (tag r1), commit 2 = M2 (tag r2). The staged
// pair p (driver.mjs + lite.conf) is untracked. <d>/fb/M.js (M1) and <d>/fa/M.js (M2) are the frozen copies of file
// mode, outside the repo. Every fake starts as a conforming DIFF (exit 1).
export function mkStaged({ layout = 'top', tools = 'deopt-diff' } = {}) {
    if (layout !== 'top' && layout !== 'sub') throw new Error(`mkStaged: layout ${String(layout)}`);
    const e = mkBase();
    try {
        e.repo = join(e.d, 'repo');
        e.pkg = layout === 'sub' ? join(e.repo, 'pk') : e.repo;
        e.pair = join(e.pkg, 'bench', 'lite', 'p');
        e.mod = join(e.repo, 'src', 'M.js');
        mkdirSync(join(e.repo, 'src'), { recursive: true });
        mkdirSync(e.pair, { recursive: true });
        git(e.repo, ['init', '-q']);
        e.sha = {};
        for (const [tag, text] of [['r1', M1], ['r2', M2]]) {
            writeFileSync(e.mod, text);
            git(e.repo, ['add', '--', 'src/M.js']);
            git(e.repo, ['commit', '-q', '-m', tag]);
            git(e.repo, ['tag', tag]);
            e.sha[tag] = git(e.repo, ['rev-parse', '--verify', `${tag}^{commit}`]).trim();
        }
        writeFileSync(join(e.pair, 'driver.mjs'), DRIVER);
        writeFileSync(join(e.pair, 'lite.conf'), stagedConf(tools));
        e.fb = join(e.d, 'fb', 'M.js');
        e.fa = join(e.d, 'fa', 'M.js');
        mkdirSync(dirname(e.fb));
        mkdirSync(dirname(e.fa));
        writeFileSync(e.fb, M1);
        writeFileSync(e.fa, M2);
        setAll(e, { out: OK('DIFF'), rc: 1 });
    } catch (err) { e.cleanup(); throw err; }
    return e;
}

const lines = (s) => { const l = String(s).split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };

// one runner invocation. A spawn the cap killed (or any spawn error) is returned as r.fail, never thrown.
export function run(root, e, args, what, extra = {}) {
    const env = cleanEnv({ TMPDIR: e.rtmp, SRT_LEDGER: e.ledger, SRT_CTL: e.ctl, SRT_SNAP: e.snap, ...extra });
    const t0 = Date.now();
    let r;
    try {
        r = capSync(BASH, [root, ...args], { encoding: 'utf8', env, cwd: e.d, maxBuffer: 1 << 24,
            input: 'caller stdin line\n' }, RUN_CAP, what);
    } catch (err) {
        r = { status: null, stdout: '', stderr: '', fail: `${what}: ${lines(err && err.message)[0]}` };
    }
    if (r.fail === undefined) r.fail = null;
    r.wall = Date.now() - t0;
    r.outLines = lines(r.stdout);
    r.errLines = lines(r.stderr);
    return r;
}

export function readLedger(e) {
    if (!lexists(e.ledger)) return null;
    return lines(readFileSync(e.ledger, 'utf8')).map((l) => {
        const f = l.split('\t');
        return { tool: f[0], argv: f[1] === '' ? [] : f[1].split(US), pid: Number(f[2]) };
    });
}
export const spawns = (e) => (readLedger(e) || []).length;
export const readPids = (e) => (lexists(`${e.ledger}.pids`)
    ? lines(readFileSync(`${e.ledger}.pids`, 'utf8')).map(Number) : []);
const snapRead = (e, n, name) => (lexists(join(e.snap, `${n}.${name}`))
    ? readFileSync(join(e.snap, `${n}.${name}`)) : null);

// the recursive listing of p (name, type, file size); an absent p is the listing '<absent>'
export function listing(p) {
    if (!lexists(p)) return '<absent>';
    return readdirSync(p, { recursive: true }).map(String).sort().map((n) => {
        const s = lstatSync(join(p, n));
        return `${n} ${s.isDirectory() ? 'd' : s.isSymbolicLink() ? 'l' : `f ${s.size}`}`;
    }).join('\n');
}

// the bound of a "this ledger pid is gone" wait (./pid-identity.mjs; ledger pids only: no host-wide census)
const GONE_MS = 2000;
// a still-live ledger pid is ended by its PID (a row that failed must not leave a `sleep 30` behind)
function reap(pids) {
    for (const p of pids) {
        if (!(Number.isInteger(p) && p > 1)) continue;
        try { process.kill(p, 'SIGKILL'); } catch (err) { if (err.code !== 'ESRCH') throw err; }
    }
}

const err1 = (r) => (r.errLines.length > 0 ? r.errLines[0] : '(no stderr line)');
const exitP = (r, want, tag = '') => (r.fail !== null ? r.fail
    : r.status === want ? null : `runner exit ${r.status}, want ${want}${tag}; stderr line 1: ${err1(r)}`);
const last = (r) => (r.outLines.length > 0 ? r.outLines[r.outLines.length - 1] : '(no stdout line)');
const count = (arr, pred) => arr.filter(pred).length;
const REF = (b, a) => ['--before-ref', b, '--after-ref', a];
const liveArgs = (e, extra = []) => ['--tools', e.tools, '--node', '/bin/sh', '--baseline', e.base, ...extra, e.pkg];
const STAGE = (e) => join(e.base, 'p', 'stage');
const MODENV = { SRT_MOD: 'M.js' };

// ---- P0 (dialect 'draft' | 'live') ---------------------------------------------------------------------------
function dialectOf(opts) {
    const d = opts && opts.dialect;
    if (d !== 'draft' && d !== 'live') throw new Error(`P0 check: opts.dialect is ${String(d)}, want draft or live`);
    return d;
}
const p0Conf = (dialect, tools, fn = true) =>
    `${dialect === 'draft' ? 'scripts' : 'tools'}=${tools}\n${fn ? 'fn=add\n' : ''}`;
const p0Args = (dialect, e) => (dialect === 'draft' ? ['--tools', e.tools, '--baseline', e.base, e.pkg] : liveArgs(e));

// P0a: the conf names allocation-diff only, no v8 flags -> exit 0, its SAME run line, 1 spawn with no --fn
export function checkP0a(root, opts) {
    const dialect = dialectOf(opts);
    const e = mkPlain(p0Conf(dialect, 'allocation-diff', false));
    try {
        const r = run(root, e, p0Args(dialect, e), `suite-run P0a (${dialect})`);
        const x = exitP(r, 0);
        if (x !== null) return x;
        const want = 'p allocation-diff: VERDICT SAME (exit 0)';
        if (count(r.outLines, (l) => l.startsWith(want)) !== 1) return `no single run line "${want}...": ${r.stdout}`;
        const rows = readLedger(e) || [];
        if (rows.length !== 1) return `${rows.length} spawns, want 1`;
        if (rows[0].tool !== 'allocation-diff') return `spawned ${rows[0].tool}, want allocation-diff`;
        const av = rows[0].argv;
        if (av.some((w) => w === '--fn' || w.startsWith('--fn='))) return `--fn in the argv: ${av.join(' ')}`;
        return null;
    } finally { e.cleanup(); }
}

// P0b: --tools as the LAST argument -> exit 2 with a `suite-run: ...` stderr line (live: also the two-line refusal
// shape and 0 spawns)
export function checkP0b(root, opts) {
    const dialect = dialectOf(opts);
    const e = mkPlain(p0Conf(dialect, 'deopt-diff'));
    try {
        const head = dialect === 'draft' ? [] : ['--node', '/bin/sh'];
        const r = run(root, e, [...head, '--baseline', e.base, e.pkg, '--tools'], `suite-run P0b (${dialect})`);
        const x = exitP(r, 2);
        if (x !== null) return x;
        if (!r.errLines.some((l) => /^suite-run: \S/.test(l))) return `no "suite-run: ..." stderr line: ${r.stderr}`;
        if (dialect === 'live') {
            const el = r.errLines;
            if (el.length !== 2 || !/^suite-run: \S/.test(el[0]) || el[1] !== 'VERDICT NO-VERDICT') {
                return `stderr is not the two-line refusal: ${JSON.stringify(r.stderr)}`;
            }
            if (/^VERDICT /m.test(r.stdout)) return `a stdout VERDICT line on a refusal: ${r.stdout}`;
            if (readLedger(e) !== null) return `${spawns(e)} spawns on a refusal, want 0`;
        }
        return null;
    } finally { e.cleanup(); }
}

// P0c / P0d / P0e: one deopt-diff run whose report does not conform -> the runner exits 2
function p0Bad(root, opts, id, tool) {
    const dialect = dialectOf(opts);
    const e = mkPlain(p0Conf(dialect, 'deopt-diff'));
    try {
        setTool(e, 'deopt-diff', tool);
        const r = run(root, e, p0Args(dialect, e), `suite-run ${id} (${dialect})`);
        const x = exitP(r, 2);
        if (x !== null) return x;
        if (spawns(e) !== 1) return `${spawns(e)} spawns, want 1 (the exit 2 is not this run's verdict)`;
        return null;
    } finally { e.cleanup(); }
}
// the fake exits 0 and prints no VERDICT line
export const checkP0c = (root, opts) => p0Bad(root, opts, 'P0c', { out: 'head line\n\nbody line\n', rc: 0 });
// the fake prints a conforming DIFF report but exits 0
export const checkP0d = (root, opts) => p0Bad(root, opts, 'P0d', { out: OK('DIFF'), rc: 0 });
// the fake exits 0 with VERDICT SAME on stderr only
export const checkP0e = (root, opts) => p0Bad(root, opts, 'P0e',
    { out: 'head line\n\nbody line\n', err: 'VERDICT SAME\n', rc: 0 });

// ---- A1 (ASSERTION 1): ONE env per (root, layout), the runner invoked TWICE; five checks read the capture -----
const A1_TOOLS = ['deopt-diff', 'bytecode-budget'];
const SCEN = new Map();
export const resetScenarios = () => SCEN.clear();   // a mutants file that rewrites a root in place calls this
function memo(key, make) {
    if (!SCEN.has(key)) SCEN.set(key, make());
    return SCEN.get(key);
}
function a1(root, opts) {
    const layout = (opts && opts.layout) || 'top';
    return memo(`A1\n${root}\n${layout}`, () => {
        const e = mkStaged({ layout, tools: A1_TOOLS.join(',') });
        try {
            const inv = [];
            let seen = 0;
            for (let i = 1; i <= 2; i++) {
                const r = run(root, e, liveArgs(e, REF('r1', 'r2')), `suite-run A1 ${layout} #${i}`, MODENV);
                const all = readLedger(e) || [];
                inv.push({ r, stage: lexists(STAGE(e)), rows: all.slice(seen), first: seen + 1 });
                seen = all.length;
            }
            for (const v of inv) {
                v.snaps = v.rows.map((_, k) => ({ n: v.first + k,
                    bd: snapRead(e, v.first + k, 'before.drv'), ad: snapRead(e, v.first + k, 'after.drv'),
                    bm: snapRead(e, v.first + k, 'before.mod'), am: snapRead(e, v.first + k, 'after.mod') }));
            }
            return { layout, inv, sha: e.sha, blob1: gitRaw(e.repo, ['cat-file', 'blob', 'r1:src/M.js']),
                blob2: gitRaw(e.repo, ['cat-file', 'blob', 'r2:src/M.js']),
                wantB: join(STAGE(e), 'before', 'driver.mjs'), wantA: join(STAGE(e), 'after', 'driver.mjs'),
                pairDriver: join(e.pair, 'driver.mjs'), driver: readFileSync(join(e.pair, 'driver.mjs')) };
        } finally { e.cleanup(); }
    });
}
// the first problem over the two invocations, tagged with the invocation number
function each2(s, fn) {
    for (let i = 0; i < 2; i++) {
        const v = s.inv[i];
        const p = v.r.fail !== null ? v.r.fail : fn(v, i + 1);
        if (p !== null) return `invocation ${i + 1}: ${p}`;
    }
    return null;
}
const isRunLine = (l) => /^p [a-z-]+: VERDICT /.test(l);

export function checkA1verdict(root, opts) {
    const s = a1(root, opts);
    for (let i = 0; i < 2; i++) {
        const x = exitP(s.inv[i].r, 1, ` (invocation ${i + 1})`);
        if (x !== null) return x;
    }
    return each2(s, (v) => {
        for (const t of A1_TOOLS) {
            const want = `p ${t}: VERDICT DIFF (exit 1)`;
            const n = count(v.r.outLines, (l) => l.startsWith(want));
            if (n !== 1) return `${n} run lines "${want}...", want 1: ${v.r.stdout}`;
        }
        if (last(v.r) !== 'VERDICT DIFF') return `last stdout line "${last(v.r)}", want "VERDICT DIFF"`;
        if (v.rows.length !== 2) return `${v.rows.length} spawns, want 2`;
        return null;
    });
}
export function checkA1argv(root, opts) {
    const s = a1(root, opts);
    return each2(s, (v) => {
        if (v.rows.length !== 2) return `${v.rows.length} spawns, want 2 (stderr line 1: ${err1(v.r)})`;
        for (const row of v.rows) {
            const two = row.argv.slice(-2);
            if (two.length !== 2 || two[0] !== s.wantB || two[1] !== s.wantA) {
                return `${row.tool}: the two last argv words are ${JSON.stringify(two)}, want `
                    + JSON.stringify([s.wantB, s.wantA]);
            }
        }
        return null;
    });
}
export function checkA1content(root, opts) {
    const s = a1(root, opts);
    const m1 = Buffer.from(M1);
    const m2 = Buffer.from(M2);
    if (!m1.equals(s.blob1) || !m2.equals(s.blob2)) throw new Error('A1: the repo blobs at r1 / r2 are not M1 / M2');
    return each2(s, (v) => {
        if (v.snaps.length !== 2) return `${v.snaps.length} spawns, want 2 (stderr line 1: ${err1(v.r)})`;
        for (const q of v.snaps) {
            for (const [name, got, want] of [['before module', q.bm, s.blob1], ['after module', q.am, s.blob2],
                ['before driver', q.bd, s.driver], ['after driver', q.ad, s.driver]]) {
                if (got === null) return `run ${q.n}: the ${name} was not a file when the tool ran`;
                if (!got.equals(want)) {
                    return `run ${q.n}: the ${name} is ${JSON.stringify(String(got))}, want `
                        + JSON.stringify(String(want));
                }
            }
        }
        return null;
    });
}
export function checkA1gone(root, opts) {
    const s = a1(root, opts);
    return each2(s, (v) => {
        if (v.rows.length !== 2) return `${v.rows.length} spawns, want 2 (stderr line 1: ${err1(v.r)})`;
        return v.stage ? '<B>/p/stage is left after the run' : null;
    });
}
export function checkA1desc(root, opts) {
    const s = a1(root, opts);
    const want = [`p stage: before r1 @ ${s.sha.r1.slice(0, 12)}  src/M.js  sha256/8 ${sha8(M1)}`,
        `p stage: after r2 @ ${s.sha.r2.slice(0, 12)}  src/M.js  sha256/8 ${sha8(M2)}`,
        `p stage: driver ${s.pairDriver}  sha256/8 ${sha8(s.driver)}`];
    return each2(s, (v) => {
        const o = v.r.outLines;
        const first = o.findIndex(isRunLine);
        if (first < 0) return `no run line of pair p on stdout (stderr line 1: ${err1(v.r)})`;
        for (const w of want) {
            const n = count(o, (l) => l === w);
            if (n !== 1) return `${n} stdout lines "${w}", want 1: ${v.r.stdout}`;
            if (o.indexOf(w) > first) return `"${w}" comes after the first run line`;
        }
        if (o.some((l) => l.startsWith('p stage: NOTE'))) return 'a "p stage: NOTE" line on a run whose modules differ';
        return null;
    });
}

// ---- A2 (ASSERTION 2): refusals R1..R12 -----------------------------------------------------------------------
// setup(e, defect) edits a fresh staged env (layout top, tools=deopt-diff) and returns the runner args; defect
// false = the CONTROL (the same env without the defect: it must run), true = the refused run.
// One rule for all twelve, checked before the per-id `must`: in G2 the four staging options exist and the staged
// form is built, so neither phrase can be a G2 refusal of these rows (the pre-G2 root refuses R3 and R5 with them).
export const PRE_G2_REFUSAL = /unknown option|not built yet/;
const ref12 = (e) => liveArgs(e, REF('r1', 'r2'));
const put = (e, name, text) => writeFileSync(join(e.pair, name), text);
export const REFUSALS = {
    R1: { must: /driver\.mjs/, setup(e, defect) {
        if (defect) { put(e, 'before.mjs', DRIVER); put(e, 'after.mjs', DRIVER); }
        return ref12(e);
    } },
    R2: { must: /module=/, setup(e, defect) {
        if (defect) put(e, 'lite.conf', 'tools=deopt-diff\nfn=add\n');
        return ref12(e);
    } },
    R3: { must: /module=/, setup(e, defect) {
        rmSync(join(e.pair, 'driver.mjs'));
        twoDriver(e, 'p', defect ? stagedConf('deopt-diff') : 'tools=deopt-diff\nfn=add\n');
        return liveArgs(e);
    } },
    R4: { must: /--(before|after)(-ref)?/, mustNot: /go together/, setup(e, defect) {
        return defect ? liveArgs(e) : ref12(e);
    } },
    R5: { must: /--(before|after)(-ref)?|staged|driver\.mjs/, setup(e, defect) {
        twoDriver(e, 'q', 'tools=deopt-diff\nfn=add\n');
        return liveArgs(e, defect ? ['--only', 'q', ...REF('r1', 'r2')] : ['--only', 'q']);
    } },
    R6: { must: /module=/, mustNot: /must import/, setup(e, defect) {
        const n = join(dirname(e.fa), 'N.js');
        copyFileSync(e.fa, n);
        return liveArgs(e, ['--before', e.fb, '--after', defect ? n : e.fa]);
    } },
    R7: { must: /are exclusive: give one pair/, setup(e, defect) {
        return liveArgs(e, defect ? [...REF('r1', 'r2'), '--before', e.fb] : REF('r1', 'r2'));
    } },
    R8: { must: /--before-ref and --after-ref go together/, setup(e, defect) {
        return liveArgs(e, defect ? ['--before-ref', 'r1'] : REF('r1', 'r2'));
    } },
    R9: { must: /--before-ref: 'nosuch' is not a commit in /, setup(e, defect) {
        return liveArgs(e, REF(defect ? 'nosuch' : 'r1', 'r2'));
    } },
    R10: { must: /--before is a git-tracked working-tree file/, setup(e, defect) {
        return liveArgs(e, ['--before', defect ? e.mod : e.fb, '--after', e.fa]);
    } },
    R11: { must: /left by an interrupted run/, setup(e, defect) {
        if (defect) {
            mkdirSync(join(STAGE(e), 'before'), { recursive: true });
            writeFileSync(join(STAGE(e), 'before', 'x'), 'left\n');
        }
        return ref12(e);
    } },
    R12: { must: /has no file src\/Nope\.js/, minSpawns: 2, setup(e, defect) {
        const q = join(e.pkg, 'bench', 'lite', 'q');
        mkdirSync(q);
        writeFileSync(join(q, 'driver.mjs'), defect ? "import './Nope.js';\n" : DRIVER);
        writeFileSync(join(q, 'lite.conf'), stagedConf('deopt-diff', defect ? 'src/Nope.js' : 'src/M.js'));
        return ref12(e);
    } },
};

export function checkRefusal(root, id) {
    const spec = REFUSALS[id];
    if (spec === undefined) throw new Error(`checkRefusal: no refusal ${String(id)}`);
    // (i) the CONTROL: the same env without the defect is not refused
    let e = mkStaged();
    try {
        const r = run(root, e, spec.setup(e, false), `suite-run ${id} control`, MODENV);
        if (r.fail !== null) return `control: ${r.fail}`;
        const n = spawns(e);
        const min = spec.minSpawns || 1;
        if (!(r.status === 0 || r.status === 1) || n < min) {
            return `control refused: ${err1(r)} (exit ${r.status}, ${n} spawns; want exit 0 or 1, >= ${min} spawns)`;
        }
    } finally { e.cleanup(); }
    // (ii) the defect, in a fresh env
    e = mkStaged();
    try {
        const args = spec.setup(e, true);
        const before = listing(e.base);
        const r = run(root, e, args, `suite-run ${id} defect`, MODENV);
        const x = exitP(r, 2);
        if (x !== null) return x;
        if (r.outLines.some((l) => l.startsWith('VERDICT '))) return `a stdout VERDICT line on a refusal: ${r.stdout}`;
        if (!err1(r).startsWith('suite-run: ')) return `stderr line 1 is not "suite-run: ...": ${err1(r)}`;
        const nv = count(r.errLines, (l) => l === 'VERDICT NO-VERDICT');
        if (nv !== 1) return `${nv} stderr lines "VERDICT NO-VERDICT", want 1: ${r.stderr}`;
        if (readLedger(e) !== null) return `${spawns(e)} spawns before the refusal, want no ledger`;
        const after = listing(e.base);
        if (after !== before) {
            return `the baseline dir changed on a refusal: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`;
        }
        if (PRE_G2_REFUSAL.test(err1(r))) return `stderr line 1 is a pre-G2 refusal (${PRE_G2_REFUSAL}): ${err1(r)}`;
        if (!spec.must.test(err1(r))) return `stderr line 1 does not match ${spec.must}: ${err1(r)}`;
        if (spec.mustNot && spec.mustNot.test(err1(r))) return `stderr line 1 matches ${spec.mustNot}: ${err1(r)}`;
        return null;
    } finally { e.cleanup(); }
}

// ---- A3 (ASSERTION 3): byte-identical modules demote a DIFF --------------------------------------------------
const ALL7 = TOOLS7.join(',');
const noteCount = (r) => count(r.outLines, (l) => l === NOTE);
// every tool has exactly one run line, the demoted one (alone or with the baseline-kept note)
function demotedP(r, tools) {
    for (const t of tools) {
        const mine = r.outLines.filter((l) => l.startsWith(`p ${t}: `));
        const want = `p ${t}: VERDICT NO-VERDICT (exit 1), ${DEMOTED}`;
        if (mine.length !== 1) return `${mine.length} run lines of ${t}, want 1: ${r.stdout}`;
        if (mine[0] !== want && mine[0] !== want + KEPT) {
            return `${t}: run line "${mine[0]}", want "${want}" [+ "${KEPT}"]`;
        }
    }
    return null;
}
function runLinesP(r, tools, word, rc) {
    for (const t of tools) {
        const want = `p ${t}: VERDICT ${word} (exit ${rc})`;
        const mine = r.outLines.filter((l) => l.startsWith(`p ${t}: `));
        if (mine.length !== 1 || !mine[0].startsWith(want)) {
            return `${t}: run lines ${JSON.stringify(mine)}, want one "${want}..."`;
        }
    }
    return null;
}
// the r2 -> r2 run with DIFF fakes over all seven tools, fresh baseline dir (checkA3demote and checkA3note)
function a3(root) {
    return memo(`A3\n${root}`, () => {
        const e = mkStaged({ tools: ALL7 });
        try {
            const r = run(root, e, liveArgs(e, REF('r2', 'r2')), 'suite-run A3 same refs', MODENV);
            return { r, n: spawns(e) };
        } finally { e.cleanup(); }
    });
}
export function checkA3demote(root) {
    const s = a3(root);
    const x = exitP(s.r, 2);
    if (x !== null) return x;
    const d = demotedP(s.r, TOOLS7);
    if (d !== null) return d;
    if (last(s.r) !== 'VERDICT NO-VERDICT') return `last stdout line "${last(s.r)}", want "VERDICT NO-VERDICT"`;
    return s.n === 7 ? null : `${s.n} spawns, want 7`;
}
export function checkA3note(root) {
    const s = a3(root);
    if (s.r.fail !== null) return s.r.fail;
    if (s.n !== 7) return `${s.n} spawns, want 7 (exit ${s.r.status}; stderr line 1: ${err1(s.r)})`;
    const n = noteCount(s.r);
    return n === 1 ? null : `${n} stdout lines "${NOTE}", want 1: ${s.r.stdout}`;
}
export function checkA3baseline(root) {
    const txt = (e, t, suffix = '.txt') => join(e.base, 'p', `${t}${suffix}`);
    // (a) a fresh baseline dir: the demoted run writes no <tool>.txt
    let e = mkStaged({ tools: ALL7 });
    try {
        const r = run(root, e, liveArgs(e, REF('r2', 'r2')), 'suite-run A3 baseline (a)', MODENV);
        const x = exitP(r, 2, ' ((a) fresh baseline, same refs)');
        if (x !== null) return x;
        if (spawns(e) !== 7) return `(a) ${spawns(e)} spawns, want 7`;
        for (const t of TOOLS7) if (lexists(txt(e, t))) return `(a) the demoted run wrote ${t}.txt`;
    } finally { e.cleanup(); }
    // (b) a seeded baseline dir: r1 -> r2 with body A writes 7 baselines; the same-ref run with body B moves none
    e = mkStaged({ tools: ALL7 });
    try {
        setAll(e, { out: OK('DIFF', 'body A'), rc: 1 });
        const r1 = run(root, e, liveArgs(e, REF('r1', 'r2')), 'suite-run A3 baseline (b) seed', MODENV);
        const x1 = exitP(r1, 1, ' ((b) the seeding r1 -> r2 run)');
        if (x1 !== null) return x1;
        for (const t of TOOLS7) if (!lexists(txt(e, t))) return `(b) the seeding run wrote no ${t}.txt`;
        const seeded = TOOLS7.map((t) => readFileSync(txt(e, t)));
        if (!seeded.every((b) => String(b).includes('body A'))) return '(b) a seeded <tool>.txt does not hold "body A"';
        setAll(e, { out: OK('DIFF', 'body B'), rc: 1 });
        const r2 = run(root, e, liveArgs(e, REF('r2', 'r2')), 'suite-run A3 baseline (b) same refs', MODENV);
        const x2 = exitP(r2, 2, ' ((b) the same-ref run)');
        if (x2 !== null) return x2;
        if (spawns(e) !== 14) return `(b) ${spawns(e)} spawns over the two runs, want 14`;
        for (let i = 0; i < TOOLS7.length; i++) {
            const t = TOOLS7[i];
            const kept = lexists(txt(e, t)) && readFileSync(txt(e, t)).equals(seeded[i]);
            if (!kept) return `(b) the demoted run moved ${t}.txt`;
            if (lexists(txt(e, t, '.prev.txt'))) return `(b) the demoted run wrote ${t}.prev.txt`;
        }
        return null;
    } finally { e.cleanup(); }
}
export function checkA3diffRefs(root) {
    const e = mkStaged({ tools: ALL7 });
    try {
        const r = run(root, e, liveArgs(e, REF('r1', 'r2')), 'suite-run A3 control r1 -> r2', MODENV);
        const x = exitP(r, 1);
        if (x !== null) return x;
        const p = runLinesP(r, TOOLS7, 'DIFF', 1);
        if (p !== null) return p;
        const o = r.outLines;
        if (o.some((l) => l.startsWith('p stage: NOTE'))) return 'a "p stage: NOTE" line on a run whose modules differ';
        if (o.some((l) => l.includes(DEMOTED))) return 'a demoted run line on a run whose modules differ';
        return spawns(e) === 7 ? null : `${spawns(e)} spawns, want 7`;
    } finally { e.cleanup(); }
}
export function checkA3same(root) {
    const e = mkStaged({ tools: ALL7 });
    try {
        setAll(e, { out: OK('SAME'), rc: 0 });
        const r = run(root, e, liveArgs(e, REF('r2', 'r2')), 'suite-run A3 control SAME', MODENV);
        const x = exitP(r, 0);
        if (x !== null) return x;
        const p = runLinesP(r, TOOLS7, 'SAME', 0);
        if (p !== null) return p;
        if (r.outLines.some((l) => l.includes(DEMOTED))) return 'a SAME run line is demoted';
        if (noteCount(r) !== 1) return `${noteCount(r)} stdout lines "${NOTE}", want 1: ${r.stdout}`;
        if (last(r) !== 'VERDICT SAME') return `last stdout line "${last(r)}", want "VERDICT SAME"`;
        return spawns(e) === 7 ? null : `${spawns(e)} spawns, want 7`;
    } finally { e.cleanup(); }
}
export function checkA3file(root) {
    const tools = ['deopt-diff', 'ic-diff'];
    const e = mkStaged({ tools: tools.join(',') });
    try {
        writeFileSync(e.fb, M2);   // fb/M.js and fa/M.js: the SAME bytes
        const r = run(root, e, liveArgs(e, ['--before', e.fb, '--after', e.fa]), 'suite-run A3 file mode', MODENV);
        const x = exitP(r, 2);
        if (x !== null) return x;
        const d = demotedP(r, tools);
        if (d !== null) return d;
        if (noteCount(r) !== 1) return `${noteCount(r)} stdout lines "${NOTE}", want 1: ${r.stdout}`;
        return spawns(e) === 2 ? null : `${spawns(e)} spawns, want 2`;
    } finally { e.cleanup(); }
}

// ---- A5 (ASSERTION 5): nothing is left behind -----------------------------------------------------------------
export async function checkA5census(root) {
    const e = mkStaged();
    try {
        const recs = [];   // one { pid, by } per ledger line, taken after ITS invocation: 20 lines share one last mtime
        for (let i = 1; i <= 20; i++) {
            const r = run(root, e, liveArgs(e, REF('r1', 'r2')), `suite-run A5 census #${i}`, MODENV);
            const x = exitP(r, 1, ` (invocation ${i} of 20)`);
            if (x !== null) return x;
            for (const row of (readLedger(e) || []).slice(recs.length)) recs.push(rec(row.pid, fileBy(e.ledger)));
        }
        const rows = readLedger(e) || [];
        if (rows.length !== 20) return `${rows.length} spawns over 20 invocations, want 20`;
        if (recs.length !== 20) return `${recs.length} of 20 fake pids recorded: a ledger line came after the last invocation`;
        const left = readdirSync(e.rtmp);
        if (left.length !== 0) return `${left.length} entries left in the runner's TMPDIR: ${left.join(' ')}`;
        if (lexists(STAGE(e))) return '<B>/p/stage is left after the runs';
        for (const c of recs) if (!(await gone(c, GONE_MS))) return `the fake pid ${c.pid} is still alive`;
        return null;
    } finally { e.cleanup(); }
}
export async function checkA5capped(root) {
    const e = mkStaged();
    try {
        setTool(e, 'deopt-diff', { out: OK('DIFF'), rc: 1, mode: 'grand' });
        const r = run(root, e, liveArgs(e, ['--timeout', '1', ...REF('r1', 'r2')]), 'suite-run A5 capped run', MODENV);
        const x = exitP(r, 2);
        if (x !== null) return x;
        if (!r.outLines.some((l) => l.startsWith('p deopt-diff: ') && l.includes('timed out after 1 s'))) {
            return `no run line of deopt-diff with "timed out after 1 s" (stderr line 1: ${err1(r)}): ${r.stdout}`;
        }
        const rows = readLedger(e) || [];
        const kids = readPids(e);
        if (rows.length !== 1 || kids.length !== 1) {
            return `${rows.length} fake spawns and ${kids.length} sleepers, want 1 and 1`;
        }
        const fake = rec(rows[0].pid, fileBy(e.ledger)), kid = rec(kids[0], fileBy(`${e.ledger}.pids`));
        if (!(await gone(fake, GONE_MS))) return `the fake pid ${fake.pid} is still alive`;
        if (!(await gone(kid, GONE_MS))) return `the sleeper pid ${kid.pid} is still alive`;
        if (r.wall > 10000) return `the capped run took ${r.wall} ms, want <= 10000`;
        if (lexists(STAGE(e))) return '<B>/p/stage is left after the capped run';
        const left = readdirSync(e.rtmp);
        return left.length === 0 ? null : `${left.length} entries left in the runner's TMPDIR: ${left.join(' ')}`;
    } finally {
        reap([...(readLedger(e) || []).map((x) => x.pid), ...readPids(e)]);
        e.cleanup();
    }
}

// ---- the ONE list: [id, (root) => problem | promise of problem] ------------------------------------------------
const A1_FNS = [['A1verdict', checkA1verdict], ['A1argv', checkA1argv], ['A1content', checkA1content],
    ['A1gone', checkA1gone], ['A1desc', checkA1desc]];
export const REFUSAL_IDS = Object.keys(REFUSALS);
export const G2_CHECKS = [
    ...['top', 'sub'].flatMap((layout) => A1_FNS.map(
        ([n, fn]) => [`${n} [${layout}]`, (root) => fn(root, { layout })])),
    ...REFUSAL_IDS.map((id) => [id, (root) => checkRefusal(root, id)]),
    ['A3demote', (root) => checkA3demote(root)],
    ['A3note', (root) => checkA3note(root)],
    ['A3baseline', (root) => checkA3baseline(root)],
    ['A3diffRefs', (root) => checkA3diffRefs(root)],
    ['A3same', (root) => checkA3same(root)],
    ['A3file', (root) => checkA3file(root)],
    ['A5census', (root) => checkA5census(root)],
    ['A5capped', (root) => checkA5capped(root)],
];
