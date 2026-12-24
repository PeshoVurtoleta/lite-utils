// test/bytecode-budget-parity.test.mjs -- L12 G4 (R-8): mode-off parity of the live ../bytecode-budget.sh against the
// frozen build F. Oracle: .handoff/l12-plan/PLAN-G4-parity.md S1-S7 / T1-T3 / A1-A3 with the PLAN-G4-v2 deltas
// (D-G4-5 argv record, D-G4-6 TMPDIR = P/t, D-G4-7 N_CTX pins, D-G4-8 writes) and SPEC C-HARNESS / C-COUNTLINE /
// C-FREEZE / C-ROWS; rows from the B0 census .handoff/l12-plan/evidence/g4-freeze/REFUSALS.tsv (123 rows: 113
// reachable, 2 S5-exempt, 8 unreachable), not from a run of the new build.
// Both builds run from ONE path P/bin/bytecode-budget.sh, installed in turn (frozen, then new), with the same cwd,
// env, PATH, TMPDIR (P/t), stdin (/dev/null) and OUT; the work tree P/w is rebuilt from scratch before every run.
// Compared bytes pass through no replace and no normalization.
// B2a (PLAN-G4 T4 + PLAN-G4-v2 D-G4-5 / T5 M8a-c / A4'): 8 live rows on a real node through an argv-logging shim, and
// the three argv mutants of the new build (prefix, tail, order).
// B2b (PLAN-G4 T5 / T6 + PLAN-G4-v2 T5, A2' / A5'; C-M7): must-fail controls M1-M6, M9, C1-C3, the compare() branch
// controls (report.txt, raw/, P/w) and the M7 row (stub module ./bytecode-budget-parity-m7.mjs, static import).
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { capSync } from './spawn-cap.mjs';
import { MUTANT_M7 } from './bytecode-budget-parity-m7.mjs';
import {
    mkdtempSync, readFileSync, writeFileSync, chmodSync, rmSync, readdirSync, mkdirSync, cpSync, copyFileSync,
    existsSync, lstatSync, realpathSync, symlinkSync, linkSync, renameSync, readlinkSync, unlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Every row is synchronous; yield once BEFORE each test so the previous test's report flushes (as
// test/bytecode-budget.test.mjs:17).
beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const SCRIPT = join(ROOT, 'bytecode-budget.sh');
const FIXSRC = join(HERE, 'fixtures', 'bytecode-budget', 'node-26.8.2');
// F = the L12-start HEAD = the v1.5.1 commit (C-FREEZE); its bytecode-budget.sh is sha256-8 deeee04c (src f4cd760d),
// reachable from origin/main (B0 a-git.txt). Read by `git show F:bytecode-budget.sh`, never from the live tree.
const F = '81cc8f61cf600e8a824ba689a7dc3ac2e292a829';
const F_SHA8 = 'deeee04c';
// Frozen self-test counts (the frozen output's count line; B0 hand-back): K_P = C 69 and K_F = 93 = C 69 + F 24 of
// test/bytecode-budget.test.mjs:23-24.
const K_P = 69;
const K_F = 93;
// the rung that adds context self-test rows bumps these in the same commit (C-ROWS)
const N_CTX_PLAIN = 65, N_CTX_FIX = 65;   // L12 G1 50 + l12-ctxfix 4 + bb-u2 11 (5 count: rows, 6 ctx: rows)
const R_N = 113;      // REFUSALS.tsv reachable rows: 111 pre-spawn + 2 post-spawn
const CAP = 120000;
const SELF_CAP = 180000;
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;

// CI=true (GitHub Actions): a missing F FAILS the row instead of skipping; locally it skips with the reason
// (test/bytecode-budget.test.mjs:718-733).
const CI_STRICT = process.env.CI === 'true';
const histSkip = (have) => (have === true || CI_STRICT ? false : have);
const histGate = (have) => { if (have !== true) assert.fail(`${have} (CI=true: a history row fails, never skips)`); };

// cleanEnv (C-HARNESS): NODE_V8_COVERAGE = undefined (delete is not a strip: node re-adds it), and the editor / node
// names plus the six GIT_* names of lib/stage.sh:31 dropped.
const STRIP = ['NODE', 'NODE_OPTIONS', 'GIT_EDITOR', 'EDITOR', 'VISUAL', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE',
    'GIT_OBJECT_DIRECTORY', 'GIT_COMMON_DIR', 'GIT_CEILING_DIRECTORIES'];
function cleanEnv(extra = {}) {
    const e = { ...process.env };
    for (const k of STRIP) delete e[k];
    e.NODE_V8_COVERAGE = undefined;
    return { ...e, ...extra };
}
const sha8 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 8);

// ---- S1 frozen build
const fzGit = skip ? null
    : capSync('git', ['-C', ROOT, 'show', `${F}:bytecode-budget.sh`], { env: cleanEnv(), maxBuffer: 1 << 26 },
        30000, 'git show F:bytecode-budget.sh');
const haveF = fzGit !== null && fzGit.status === 0 ? true
    : `git show ${F.slice(0, 8)}:bytecode-budget.sh failed (shallow clone or no git)`;
const FZ = haveF === true ? fzGit.stdout : null;
const fzSha8 = FZ === null ? '' : sha8(FZ);
// every parity row: F present (histGate) and byte-exact (sha8), else red before any run
function frozenOk() {
    histGate(haveF);
    assert.equal(fzSha8, F_SHA8, `git show ${F.slice(0, 8)}:bytecode-budget.sh is not sha256-8 ${F_SHA8}`);
}
const fzSkip = skip || histSkip(haveF);

// ---- T4 node check (B2a), run BEFORE P exists: a throw at load skips after(), and a process 'exit' hook left P behind
// too (measured, B2b; node:test rethrows the load error, exit code 7), so every load-time spawn (S1 git show, this)
// precedes the mkdtemp
const NV = process.version;
function nodeUsable() {   // no catch: a cap / spawn error throws at load and fails the file (spawn-cap.mjs:21-22)
    if (skip || !existsSync(process.execPath) || process.execPath.includes("'")) return false;
    const r = capSync(process.execPath, ['--version'], { env: cleanEnv(), encoding: 'utf8' }, 30000,
        'node --version');
    return r.status === 0 && r.stdout === `${NV}\n`;
}
const execOk = nodeUsable();

// ---- S6 private dir P (realpath: the prefixes below spell W as the root prints it)
const P = skip ? '' : realpathSync(mkdtempSync(join(tmpdir(), 'bb-parity-')));
const W = join(P, 'w');
const T = join(P, 't');
const LOGD = join(P, 'log');
const ARGV = join(LOGD, 'argv.log');
const BIN = join(P, 'bin', 'bytecode-budget.sh');
const STUBD = join(P, 'stub');
const FIX = join(P, 'fix');
const BASEPATH = `${STUBD}:/usr/bin:/bin:/usr/sbin:/sbin`;
const CR = '\r', NL = '\n';

// chmod u+rwx down a tree (rows chmod 000 / 555 dirs), so rmSync can empty it
function fixPerms(d) {
    let st;
    try { st = lstatSync(d); } catch { return; }
    if (!st.isDirectory()) return;
    chmodSync(d, 0o755);
    for (const n of readdirSync(d)) fixPerms(join(d, n));
}
function teardownOf(d) { fixPerms(d); rmSync(d, { recursive: true, force: true }); }
function teardown() { teardownOf(P); }
// the retention check (A5'): '' when d is gone, else the problem (C2 is its must-fail twin)
const retained = (d) => (existsSync(d) ? `${d} still exists after the run` : '');
after(() => { if (P !== '') teardown(); });

// stub node (fakeNode shape, test/bytecode-budget.test.mjs:255-289): --version, --v8-options; every spawn appends
// one record "== $#" then each argument (D-G4-5) to P/log/argv.log
before(() => {
    if (skip) return;
    for (const d of ['bin', 'stub', 'log', 't']) mkdirSync(join(P, d), { recursive: true });
    cpSync(FIXSRC, FIX, { recursive: true });
    writeFileSync(join(STUBD, 'node'), `#!/bin/sh
{ printf '%s\\n' "== $#" "$@"; } >>'${ARGV}'
case "$1" in
  --version) echo v26.8.2; exit 0 ;;
  --v8-options) cat '${join(FIX, 'v8-options-excerpt.txt')}'; exit 0 ;;
esac
exit 0
`);
    chmodSync(join(STUBD, 'node'), 0o755);
});

// ---- per-run work tree
function reset() {
    for (const d of [W, T, LOGD]) { fixPerms(d); rmSync(d, { recursive: true, force: true }); mkdirSync(d); }
}
// a copy of src with exactly one occurrence of old filled (split/join, one-match count check)
function edit1(src, dst, old, nw) {
    const s = readFileSync(src, 'utf8');
    const n = s.split(old).length - 1;
    assert.equal(n, 1, `edit1: anchor must match exactly once in ${src}, matched ${n}`);
    writeFileSync(dst, s.split(old).join(nw));
}
const ADD_OLD = 'function add(a, b) { return a + b; }';
const ADD_NEW = 'function add(a, b) { return a + b + 1; }';
const DRVSRC = () => join(FIX, 'driver.mjs');
// plain concatenation, never join(): join folds 'L/../x' lexically, and the '..' rows need the name as written
const w = (rel) => `${W}/${rel}`;
function base() {   // the files most rows share
    for (const d of ['fz', 'a', 'drv', 'drv2', 'drv3', 'empty']) mkdirSync(w(d));
    copyFileSync(DRVSRC(), w('d.mjs'));
    writeFileSync(w('drv.mjs'), "import './mod.mjs';\n");
    copyFileSync(DRVSRC(), w('fz/mod.mjs'));
    edit1(DRVSRC(), w('a/mod.mjs'), ADD_OLD, ADD_NEW);
    copyFileSync(DRVSRC(), w('drv/driver.mjs'));
    copyFileSync(DRVSRC(), w('drv2/driver.mjs'));
    edit1(DRVSRC(), w('drv3/driver.mjs'), ADD_OLD, ADD_NEW);
}
const GIT_ID = {
    GIT_AUTHOR_NAME: 'g4', GIT_AUTHOR_EMAIL: 'g4@example.invalid', GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z',
    GIT_COMMITTER_NAME: 'g4', GIT_COMMITTER_EMAIL: 'g4@example.invalid', GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
};
// git's detached auto-maintenance (commit -> `git maintenance run --auto`) holds .git/objects/maintenance.lock past the
// setup call; a lock that is there BEFORE a row and gone AFTER it reddens the P/w listing (CI runs #197 #199 #201, git
// 2.56.1, c061-c071). Off on every setup call; the tool under test only reads that repo (rev-parse / ls-files /
// ls-tree / cat-file), which never starts maintenance. The one other git call, `git show F:` at load, runs in ROOT,
// not in a fixture repo.
const GIT_BASE = ['-c', 'init.defaultBranch=main', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
const GIT_NOMAINT = ['-c', 'maintenance.auto=false', '-c', 'gc.auto=0'];
function gitRun(opts, args) {   // r of one setup git call under the option set opts, status unchecked
    return capSync('git', [...GIT_BASE, ...opts, ...args],
        { env: cleanEnv({ ...GIT_ID, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }),
            encoding: 'utf8' }, 30000, `setup git ${args.join(' ')}`);
}
function G(...args) {   // git: fixed identity and dates, no hooks, no signing, no host / system config, no maintenance
    const r = gitRun(GIT_NOMAINT, args);
    assert.equal(r.status, 0, `setup git ${args.join(' ')}: ${r.stderr}`);
}
function mkrepo() {   // W/repo: c1 = mod.mjs (driver) + link.mjs (symlink), c2 = mod.mjs one-match edited
    const repo = w('repo');
    mkdirSync(repo);
    G('-C', repo, 'init', '-q');
    copyFileSync(DRVSRC(), join(repo, 'mod.mjs'));
    symlinkSync('mod.mjs', join(repo, 'link.mjs'));
    G('-C', repo, 'add', 'mod.mjs', 'link.mjs');
    G('-C', repo, 'commit', '-q', '-m', 'c1');
    edit1(DRVSRC(), join(repo, 'mod.mjs'), ADD_OLD, ADD_NEW);
    G('-C', repo, 'add', 'mod.mjs');
    G('-C', repo, 'commit', '-q', '-m', 'c2');
}
function symdots() { mkdirSync(w('real/sub'), { recursive: true }); symlinkSync(w('real/sub'), w('L')); }
// W/LC -> W/c<CR>/sub; W/c<CR>/x exists, W/x does not (bash's logical cd falls back to the physical name)
function crdots() {
    mkdirSync(w(`c${CR}/sub`), { recursive: true }); mkdirSync(w(`c${CR}/x`)); symlinkSync(w(`c${CR}/sub`), w('LC'));
}
function stubCopy(dst) { copyFileSync(join(STUBD, 'node'), dst); chmodSync(dst, 0o755); }
// P/nogit: every /usr/bin, /bin, /usr/sbin, /sbin name but git*, as symlinks (built once)
function nogit() {
    const d = join(P, 'nogit');
    if (existsSync(d)) return d;
    mkdirSync(d);
    const seen = new Set();
    for (const s of ['/usr/bin', '/bin', '/usr/sbin', '/sbin']) {
        let names;
        try { names = readdirSync(s); } catch { continue; }
        for (const n of names) {
            if (n.startsWith('git') || seen.has(n)) continue;
            seen.add(n);
            symlinkSync(join(s, n), join(d, n));
        }
    }
    return d;
}
// listing of a dir: one line per path (type, mode (octal, & 0o7777: a chmod-only write shows), sha8 of every readable
// regular file and of a link's target text, name)
function lst(dir) {
    const out = [];
    const walk = (abs, rel) => {
        let st;
        try { st = lstatSync(abs); } catch { return; }
        const t = st.isSymbolicLink() ? 'l' : st.isFIFO() ? 'p' : st.isDirectory() ? 'd' : st.isFile() ? 'f' : 'o';
        let h = '-';
        if (t === 'f') {
            try { h = sha8(readFileSync(abs)); } catch { h = '-'; }
        }
        if (t === 'l') { try { h = sha8(Buffer.from(readlinkSync(abs))); } catch { h = '-'; } }
        out.push(`${t} ${(st.mode & 0o7777).toString(8)} ${h} ${rel}`);
        if (t !== 'd') return;
        let names;
        try { names = readdirSync(abs); } catch { return; }
        for (const n of names.sort()) walk(join(abs, n), `${rel}/${n}`);
    };
    walk(dir, '.');
    return out.join('\n');
}
// the names under OUT/raw, RECURSIVE (diff mode writes raw/before/* and raw/after/*): relative paths, a dir with a
// trailing '/', sorted; null when raw/ cannot be read (absent, not a dir, no permission)
function rawNames(dir) {
    const out = [];
    const walk = (abs, rel) => {
        let names;
        try { names = readdirSync(abs); } catch { return false; }
        for (const n of names) {
            const a = join(abs, n);
            let st = null;
            try { st = lstatSync(a); } catch { st = null; }
            if (st !== null && st.isDirectory()) { out.push(`${rel}${n}/`); walk(a, `${rel}${n}/`); }
            else out.push(rel + n);
        }
        return true;
    };
    return walk(dir, '') ? out.sort() : null;
}
// carry (b): the P/w listing a run leaves, as the two builds are compared (post + live rows, stream 'P/w'): every line
// of lst(W) after the run (post), where a line equal to its pre line (the run left that path as the setup made it)
// keeps type, mode and name with its hash elided as '=' (setup bytes such as a fixture repo's .git/index carry stat
// data that differ per setup), and the hash of every regular file under OUT/raw/ (rawRel, './o/raw/') is '*' (node's
// output: names only, as S2 reads raw/). Every path the run made or changed keeps its hash; a removed path is absent.
function wKey(pre, post, rawRel) {
    const was = new Set(pre.split('\n'));
    return post.split('\n').map((l) => {
        const m = /^(\S+) (\S+) \S+ (.*)$/.exec(l);
        if (m === null) return l;
        if (was.has(l)) return `${m[1]} ${m[2]} = ${m[3]}`;
        return m[1] === 'f' && rawRel !== null && m[3].startsWith(rawRel) ? `f ${m[2]} * ${m[3]}` : l;
    }).join('\n');
}
// the P/w lines only one build left (a P/w failure message)
function wDiff(fz, nw) {
    const a = fz.wKey.split('\n'), b = nw.wKey.split('\n');
    const sa = new Set(a), sb = new Set(b);
    return `\n--- P/w frozen only:\n${a.filter((l) => !sb.has(l)).join('\n')}`
        + `\n--- P/w new only:\n${b.filter((l) => !sa.has(l)).join('\n')}`;
}

// ---- one run: fresh P/w (base + the row's setup), the build installed at BIN, the row's argv
function runOnce(build, label, row) {
    reset();
    base();
    if (row.setup) row.setup();
    writeFileSync(BIN, build);
    chmodSync(BIN, 0o755);
    const wPre = lst(W);
    const env = cleanEnv({ PATH: row.path || BASEPATH, TMPDIR: T, ...(row.env || {}) });
    const cap = row.args[0] === '--self-test' ? SELF_CAP : CAP;
    const r = capSync('/bin/bash', [BIN, ...row.args], { cwd: row.cwd || W, env, stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 1 << 26 }, cap, `bb-parity ${row.id} ${label}`);
    const rec = {
        stdout: r.stdout, stderr: r.stderr, status: r.status, signal: r.signal,
        argv: existsSync(ARGV) ? readFileSync(ARGV) : null,
        pre: wPre, post: lst(W), tLeft: readdirSync(T).length, out: null, outThere: false, wKey: '',
    };
    const oi = row.args.indexOf('--out');
    const o = oi >= 0 ? row.args[oi + 1] : '';
    rec.wKey = wKey(rec.pre, rec.post, o.startsWith(`${W}/`) ? `.${o.slice(W.length)}/raw/` : null);
    if (oi >= 0) {
        rec.outThere = existsSync(o);
        let rep = null, raw = null;
        const rp = join(o, 'report.txt');
        try { if (lstatSync(rp).isFile()) rep = readFileSync(rp); } catch { rep = null; }
        raw = rawNames(join(o, 'raw'));
        rec.out = { report: rep, raw };
    }
    return rec;
}
const sameBuf = (a, b) => (a === null || b === null ? a === b : a.equals(b));
// compare(fz, nw, withW) -> the first differing stream: stdout, stderr, exit, argv.log (absent vs present counts), with
// --out report.txt (bytes) and raw/ (recursive names, rawNames), and with withW (post + live rows) P/w (wKey); ''
// when all equal
function compare(fz, nw, withW = false) {
    if (!fz.stdout.equals(nw.stdout)) return 'stdout';
    if (!fz.stderr.equals(nw.stderr)) return 'stderr';
    if (fz.status !== nw.status || fz.signal !== nw.signal) return 'exit';
    if (!sameBuf(fz.argv, nw.argv)) return 'argv.log';
    if ((fz.out === null) !== (nw.out === null)) return 'report.txt';
    if (fz.out !== null) {
        if (!sameBuf(fz.out.report, nw.out.report)) return 'report.txt';
        if (JSON.stringify(fz.out.raw) !== JSON.stringify(nw.out.raw)) return 'raw/';
    }
    if (withW && fz.wKey !== nw.wKey) return 'P/w';
    return '';
}
const show = (rec) => `exit ${rec.status}/${rec.signal}\n--- stdout:\n${rec.stdout.toString('latin1')}`
    + `\n--- stderr:\n${rec.stderr.toString('latin1')}`;

// C-COUNTLINE: exit 0 and empty stderr on both; the frozen stdout minus its last 2 lines (blank + count) is a byte
// prefix of the new stdout; then exactly N lines matching ^ok{3 blanks}, one blank line, `self-test: <K+N> check(s) ok`
// and nothing else. -> problem string, or '' (B2b's C1 control calls it: frozen vs frozen N=0 '', N=1 a problem).
function countLineRule(fz, nw, K, N) {
    for (const [n, r] of [['frozen', fz], ['new', nw]]) {
        if (r.status !== 0 || r.signal !== null) return `${n}: exit ${r.status}/${r.signal}, want 0`;
        if (r.stderr.length !== 0) return `${n}: stderr is not empty`;
    }
    const f = fz.stdout.toString('latin1');
    const nwOut = nw.stdout.toString('latin1');
    const tail = `\nself-test: ${K} check(s) ok\n`;
    if (!f.endsWith(`\n${tail}`)) return `frozen: stdout does not end with a blank line + the count line ${K}`;
    const head = f.slice(0, f.length - tail.length);
    if (!nwOut.startsWith(head)) {
        let i = 0;
        while (i < head.length && head[i] === nwOut[i]) i++;
        return `new: the frozen stdout (minus blank + count) is not a byte prefix; first difference at byte ${i}`;
    }
    const rest = nwOut.slice(head.length);
    if (!rest.endsWith('\n')) return 'new: stdout does not end with a newline';
    const lines = rest.slice(0, -1).split('\n');
    if (lines.length !== N + 2) return `new: ${lines.length - 2} line(s) after the frozen prefix, want ${N} ok line(s)`;
    for (let i = 0; i < N; i++) if (!/^ok {3}/.test(lines[i])) return `new: added line ${i + 1} is not an ok line`;
    if (lines[N] !== '') return 'new: no blank line before the count line';
    if (lines[N + 1] !== `self-test: ${K + N} check(s) ok`) return `new: count line "${lines[N + 1]}", want ${K + N}`;
    return '';
}

// ---- T2 refusal table: one entry per REFUSALS.tsv reachable row (id = the census case id, line = the root line at F)
// kind: pre = refused before any spawn or write; post = v8fl_check refusal; postmm = gate version mismatch.
// opts: setup, cwd, env, path, outPre (the setup creates OUT itself, so OUT absence is not the budget)
// Unreachable (REFUSALS.tsv, not rows), each with its reason:
//   :1282 no function named (--fn / --max is empty) -- :1265 makes the list non-empty and :1267 refuses a leading,
//         trailing or double comma, so IFS=, read yields >= 1 entry
//   :1349 node binary: cannot resolve the directory of -- :1347 passed (the kernel searched every directory of the
//         path) and the bash logical cd falls back to the physical path
//   :1375 --out (resolved): a newline or a CR -- backstop; nl_dir (:1360) replays the mkdir -p walk incl. the
//         physical name before the write
//   :1377 --out: cannot write -- :1370 / :1371 passed (a writable regular file or none in a writable DIR); only a
//         race or a full disk
//   :409  --after: cannot resolve its symlink chain -- :635 -f passed, so the chain resolves within the kernel cap
//         (32 macOS / 40 Linux) <= 40 hops; readlink and cd -P cannot then fail
//   :421  symlink chain too long (or a loop) at -- as :409 (resolve_links in refuse_live runs after :635 -f)
//   :422  cannot read the symlink -- [[ -L ]] just held; readlink on it fails only in a race
//   :424  cannot resolve the directory of -- lstat of the link needed search permission on that directory; cd -P
//         into it then succeeds
// S5-exempt (not rows): `-h` (usage output) and `--fnx` (its refusal carries a did-you-mean hint); the --zzz row
// asserts the frozen build prints no hint.
const D = w('d.mjs');
const SR = (...a) => ['--diff', '--fn', 'add', ...a];
const SF = (...a) => SR('--before', w('fz/mod.mjs'), '--after', w('a/mod.mjs'), '--driver', w('drv.mjs'),
    '--out', w('o'), ...a);
const RR = (...a) => SR('--out', w('o'), '--driver', w('drv.mjs'), '--repo', w('repo'), ...a);
const FA = (...a) => ['--fn', 'add', ...a];
const SFX = (b, a, d, ...x) => SR('--before', b, '--after', a, '--driver', d, '--out', w('o'), ...x);
const NONASCII = `m${String.fromCharCode(0xe9)}d.mjs`;   // UTF-8 c3 a9 on the wire
const PATHX = (dir) => `${STUBD}:${dir}:/usr/bin:/bin:/usr/sbin:/sbin`;
const ROWS = [];
const row = (id, line, kind, pfx, args, o = {}) => ROWS.push({ id, line, kind, pfx, args, ...o });
const pre = (id, line, pfx, args, o) => row(id, line, 'pre', pfx, args, o);
pre('c001', 1211, '--fn needs a value', ['--fn']);
pre('c002', 1218, '--help takes no value', ['--help=x']);
pre('c004', 1219, '--self-test takes no value', ['--self-test=1']);
pre('c005', 1221, '--diff takes no value', ['--diff=x']);
pre('c006', 1222, '--diff given twice', ['--diff', '--diff']);
pre('c007', 1225, '--fn given twice (give one comma list)', ['--fn', 'a', '--fn', 'b']);
pre('c008', 1228, '--fn needs a non-empty value', ['--fn=']);
pre('c009', 1235, 'unknown option: a newline or a CR is not allowed', [`--zz${NL}z`]);
pre('c010', 1236, 'unknown option --zzz (see --help)', ['--zzz'], { noHint: true });
pre('c012', 1244, '--self-test takes only --fixtures DIR', ['--self-test', '--fn', 'add']);
pre('c013', 1245, '--fixtures: a newline or a CR is not allowed', ['--self-test', '--fixtures', `a${CR}b`]);
pre('c014', 1246, '--fixtures: not a readable directory', ['--self-test', '--fixtures', w('nosuch')]);
pre('c015', 1249, '--fixtures goes with --self-test', ['--fixtures', W, '--fn', 'add', D]);
pre('c016', 1250, '--fn / --max / --v8-flags: a newline is not allowed', ['--fn', `a${NL}b`, D]);
pre('c017', 1251, 'DRIVER / --out: a newline is not allowed', FA(w(`d${NL}.mjs`)));
pre('c018', 1254, '--fn: a newline or a CR is not allowed', ['--fn', `a${CR}b`, D]);
pre('c019', 1255, '--max: a newline or a CR is not allowed', ['--max', `add=1${CR}`, D]);
pre('c020', 1256, '--node-version: a newline or a CR is not allowed', FA('--node-version', `v1${NL}`, D));
pre('c021', 1257, '--runs: a newline or a CR is not allowed', FA('--runs', `2${NL}`, D));
pre('c022', 1258, '--v8-flags: a newline or a CR is not allowed', FA('--v8-flags', `--a${CR}`, D));
pre('c023', 1259, '--node: a newline or a CR is not allowed', FA('--node', `n${NL}x`, D));
pre('c024', 1260, '--diff and --max are exclusive', ['--diff', '--max', 'add=1']);
pre('c025', 1262, '--before-ref/--after-ref and --before/--after need --diff', FA('--before-ref', 'a', D));
pre('c026', 1263, '--driver / --module / --repo go only with', FA('--driver', w('drv.mjs'), D));
pre('c027', 1265, 'need --fn LIST (report) or --max fn=N[,fn=N] (gate)', [D]);
pre('c028', 1266, '--fn (report) and --max (gate) are exclusive', FA('--max', 'add=1', D));
pre('c029', 1268, '--fn / --max: empty entry (stray comma)', ['--fn', 'add,', D]);
pre('c030', 1273, "--max entries are fn=N, got 'add'", ['--max', 'add', D]);
pre('c031', 1275, '--max add: N must be an integer of 1..9 digits', ['--max', 'add=x', D]);
pre('c032', 1278, 'gate mode (--max) needs --node-version vX.Y.Z', ['--max', 'add=1', D]);
pre('c033', 1285, 'fn must be a short V8 function name', ['--fn', 'Store.read', D]);
pre('c034', 1286, "fn 'add' is given twice", ['--fn', 'add,add', D]);
pre('c035', 1290, '--out: two fn names equal up to case', ['--fn', 'add,ADD', '--out', w('o'), D]);
pre('c036', 1294, '--node-version must be vX.Y.Z', FA('--node-version', '26.8.2', D));
pre('c037', 1296, '--runs must be an integer in [2, 20]', FA('--runs', '1', D));
pre('c038', 1298, '--v8-flags needs at least one flag, got only blanks', FA('--v8-flags', ' ', D));
pre('c039', 1300, '--v8-flags takes flags only', FA('--v8-flags', 'x', D));
pre('c040', 1302, '--v8-flags must not set --print-bytecode: the probe sets', FA('--v8-flags', '--print-bytecode', D));
pre('c041', 1305, '--v8-flags must not set --require=x: it loads a module', FA('--v8-flags', '--require=x', D));
pre('c042', 1307, '--v8-flags must not set --env-file=x: it loads environment', FA('--v8-flags', '--env-file=x', D));
pre('c043', 1309, '--v8-flags must not set --eval=x: it runs code', FA('--v8-flags', '--eval=x', D));
pre('c044', 1314, '--v8-flags: --max-inlined-bytecode-size needs =N',
    FA('--v8-flags', '--max-inlined-bytecode-size', D));
pre('c045', 1316, '--v8-flags: --reserve-inline-budget-scale-factor=x needs =X',
    FA('--v8-flags', '--reserve-inline-budget-scale-factor=x', D));
pre('c046', 1320, 'DRIVER: a newline or a CR is not allowed', FA(w(`d${CR}.mjs`)));
pre('c047', 1321, '--out: a newline or a CR is not allowed', FA('--out', w(`o${CR}`), D));
pre('c048', 1323, 'the cwd: a newline or a CR is not allowed', SR('--before-ref', 'a', '--after-ref', 'b'),
    { setup: () => mkdirSync(w(`c${CR}`)), cwd: w(`c${CR}`) });
// stage_check (root :588-678; lib/stage.sh inlined)
pre('c049', 590, '--before-ref/--after-ref (ref mode) and --before/--after (file mode) are exclusive',
    SR('--before-ref', 'a', '--after', w('a/mod.mjs')));
pre('c050', 594, '--before-ref and --after-ref go together', SR('--before-ref', 'a'));
pre('c051', 597, '--before and --after go together', SR('--before', w('fz/mod.mjs')));
pre('c052', 599, 'ref mode takes no DRIVER paths (give --driver FILE), got 1',
    SR('--before-ref', 'a', '--after-ref', 'b', D));
pre('c053', 601, '--before-ref / --after-ref / --before / --after / --module / --driver / --repo: a newline',
    SR('--before-ref', 'a', '--after-ref', `b${CR}`));
pre('c054', 604, 'ref mode needs --out DIR', SR('--before-ref', 'a', '--after-ref', 'b'));
pre('c055', 605, 'ref mode needs --driver FILE', SR('--before-ref', 'a', '--after-ref', 'b', '--out', w('o')));
pre('c056', 606, '--driver not found (or not a readable file)',
    SR('--before-ref', 'a', '--after-ref', 'b', '--out', w('o'), '--driver', w('nosuch')));
pre('c057', 607, 'GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE',
    SR('--before-ref', 'a', '--after-ref', 'b', '--out', w('o'), '--driver', w('drv.mjs')),
    { env: { GIT_DIR: w('x') } });
pre('c058', 608, 'ref mode needs git',
    SR('--before-ref', 'a', '--after-ref', 'b', '--out', w('o'), '--driver', w('drv.mjs')), { nogit: true });
pre('c059', 610, '--repo is not a git work tree',
    SR('--before-ref', 'a', '--after-ref', 'b', '--out', w('o'), '--driver', w('drv.mjs'), '--repo', w('norepo')),
    { setup: () => mkdirSync(w('norepo')) });
pre('c060', 612, 'ref mode: the cwd is not inside a git work tree',
    SR('--before-ref', 'a', '--after-ref', 'b', '--out', w('o'), '--driver', w('drv.mjs')));
pre('c061', 615, 'ref mode needs --module REL', RR('--before-ref', 'HEAD~1', '--after-ref', 'HEAD'), { setup: mkrepo });
pre('c062', 616, "--module must be relative to the repo root, got '/x'",
    RR('--before-ref', 'HEAD~1', '--after-ref', 'HEAD', '--module', '/x'), { setup: mkrepo });
pre('c063', 617, "--module must not have an empty, '.' or '..' segment",
    RR('--before-ref', 'HEAD~1', '--after-ref', 'HEAD', '--module', 'a/../b'), { setup: mkrepo });
pre('c064', 621, "--before-ref must not start with '-', got '-x'",
    RR('--before-ref', '-x', '--after-ref', 'HEAD', '--module', 'mod.mjs'), { setup: mkrepo });
pre('c065', 622, "--before-ref: 'nosuch' is not a commit in",
    RR('--before-ref', 'nosuch', '--after-ref', 'HEAD', '--module', 'mod.mjs'), { setup: mkrepo });
pre('c066', 623, '--before-ref: HEAD~1 (',
    RR('--before-ref', 'HEAD~1', '--after-ref', 'HEAD', '--module', 'nofile.mjs'), { setup: mkrepo });
pre('c067', 627, '--before-ref: link.mjs at HEAD~1 is not a regular file in git (mode 120000)',
    RR('--before-ref', 'HEAD~1', '--after-ref', 'HEAD', '--module', 'link.mjs'), { setup: mkrepo });
pre('c068', 632, 'file mode takes no --module', SF('--module', 'x'));
pre('c069', 635, '--before not found (or not a readable file)', SFX(w('nosuch'), w('a/mod.mjs'), w('drv.mjs')));
pre('c070', 439, '--before is a git-tracked working-tree file', SFX(w('repo/mod.mjs'), w('a/mod.mjs'), w('drv.mjs')),
    { setup: mkrepo });
pre('c071', 448, '--before is the same file as the live', SFX(w('hl/mod.mjs'), w('a/mod.mjs'), w('drv.mjs')),
    { setup: () => { mkrepo(); mkdirSync(w('hl')); linkSync(w('repo/mod.mjs'), w('hl/mod.mjs')); }, cwd: w('repo') });
pre('c072', 399, '--before: git failed while checking whether', SF(),
    { setup: () => { mkdirSync(w('garb')); writeFileSync(w('garb/.git'), 'garbage\n'); }, cwd: w('garb') });
pre('c073', 538, '--before: git failed while checking whether', SFX(w('garb2/mod.mjs'), w('a/mod.mjs'), w('drv.mjs')),
    { setup: () => {
        mkdirSync(w('garb2')); writeFileSync(w('garb2/.git'), 'garbage\n'); copyFileSync(DRVSRC(), w('garb2/mod.mjs'));
    } });
pre('c074', 638, '--before and --after are the same file', SFX(w('fz/mod.mjs'), w('fz/mod.mjs'), w('drv.mjs')));
pre('c075', 642, '--before: cannot resolve the directory of', SFX(w('L/../mod.mjs'), w('a/mod.mjs'), w('drv.mjs')),
    { setup: () => { symdots(); copyFileSync(DRVSRC(), w('real/mod.mjs')); } });
pre('c076', 643, '--after: cannot resolve the directory of', SFX(w('fz/mod.mjs'), w('L/../mod.mjs'), w('drv.mjs')),
    { setup: () => { symdots(); copyFileSync(w('a/mod.mjs'), w('real/mod.mjs')); } });
pre('c077', 646, 'the module and --driver have the same file name (drv.mjs)',
    SFX(w('fz/mod.mjs'), w('a/drv.mjs'), w('drv.mjs')), { setup: () => copyFileSync(w('a/mod.mjs'), w('a/drv.mjs')) });
pre('c078', 648, 'the module and --driver have the same file name up to case',
    SFX(w('fz/mod.mjs'), w('a/MOD.mjs'), w('dc/mod.mjs')),
    { setup: () => {   // via a tmp name: a case-insensitive file system sees mod.mjs and MOD.mjs as one name
        mkdirSync(w('dc')); writeFileSync(w('dc/mod.mjs'), "import './MOD.mjs';\n");
        copyFileSync(w('a/mod.mjs'), w('a/MOD.mjs.tmp')); rmSync(w('a/mod.mjs'));
        renameSync(w('a/MOD.mjs.tmp'), w('a/MOD.mjs'));
    } });
pre('c079', 650, 'the module or --driver file name has a non-ASCII byte',
    SFX(w('fz/mod.mjs'), w(`a/${NONASCII}`), w('drv.mjs')),
    { setup: () => copyFileSync(w('a/mod.mjs'), w(`a/${NONASCII}`)) });
pre('c080', 664, "--driver must import './mod.mjs'", SFX(w('fz/mod.mjs'), w('a/mod.mjs'), w('noimp.mjs')),
    { setup: () => writeFileSync(w('noimp.mjs'), '// no import\n') });
pre('c081', 668, '--driver: cannot resolve the directory of', SFX(w('fz/mod.mjs'), w('a/mod.mjs'), w('L/../drv.mjs')),
    { setup: () => { symdots(); copyFileSync(w('drv.mjs'), w('real/drv.mjs')); } });
pre('c082', 670, '--before / --after / --driver (resolved): a newline or a CR',
    SFX(w('LC/../x/mod.mjs'), w('a/mod.mjs'), w('drv.mjs')),
    { setup: () => { crdots(); copyFileSync(DRVSRC(), w(`c${CR}/x/mod.mjs`)); } });
pre('c083', 671, `--out: ${w('o/stage')} is a symlink`, SF(),
    { setup: () => { mkdirSync(w('o')); symlinkSync(w('empty'), w('o/stage')); }, outPre: true });
pre('c084', 675, `--out: ${w('o/stage')} is not empty`, SF(),
    { setup: () => { mkdirSync(w('o/stage'), { recursive: true }); writeFileSync(w('o/stage/junk'), ''); },
        outPre: true });
pre('c085', 677, `--out: cannot create ${w('o/stage')} (${w('o')} is not writable)`, SF(),
    { setup: () => { mkdirSync(w('o')); chmodSync(w('o'), 0o555); }, outPre: true });
// diff (two DRIVERs) and report: positional checks
pre('c086', 1326, '--diff needs exactly two DRIVER files (BEFORE AFTER), got 1', SR(D));
pre('c087', 1327, 'DRIVER (before) not found', SR(w('nosuch'), D));
pre('c088', 1328, 'DRIVER (after) not found', SR(D, w('nosuch')));
const symDrv = () => { symdots(); copyFileSync(D, w('real/driver.mjs')); };
pre('c089', 1330, 'DRIVER (before): cannot resolve the directory', SR(w('L/../driver.mjs'), D), { setup: symDrv });
pre('c090', 1332, 'DRIVER (after): cannot resolve the directory', SR(D, w('L/../driver.mjs')), { setup: symDrv });
pre('c091', 1336, 'need exactly one DRIVER file, got 0', FA());
pre('c092', 1337, 'DRIVER not found', FA(w('nosuch')));
pre('c093', 1339, 'DRIVER: cannot resolve the directory', FA(w('L/../driver.mjs')), { setup: symDrv });
// node binary resolution
pre('c094', 1345, 'node binary not found: nosuchnodexyz', FA('--node', 'nosuchnodexyz', D));
pre('c095', 1346, 'node binary is not a file on PATH', FA('--node', 'echo', D));
pre('c096', 1347, 'node binary is not an executable file', FA('--node', w('notexec'), D),
    { setup: () => writeFileSync(w('notexec'), 'x\n') });
pre('c097', 1351, 'node binary is not an executable file', FA('--node', w('L/../nodex'), D),
    { setup: () => { symdots(); stubCopy(w('real/nodex')); } });
pre('c098', 1352, 'node binary: a newline is not allowed in the resolved path', FA('--node', 'nodex', D),
    { setup: () => { mkdirSync(w(`n${NL}l`)); stubCopy(w(`n${NL}l/nodex`)); }, path: PATHX(w(`n${NL}l`)) });
pre('c099', 1353, 'node binary: an = is not allowed in the resolved path', FA('--node', w('a=b/node'), D),
    { setup: () => { mkdirSync(w('a=b')); stubCopy(w('a=b/node')); } });
pre('c100', 1356, 'the cwd: a newline or a CR is not allowed', FA(D),
    { setup: () => mkdirSync(w(`c${CR}`)), cwd: w(`c${CR}`) });
pre('c101', 1357, '--node (resolved): a newline or a CR is not allowed', FA('--node', 'nodex', D),
    { setup: () => { mkdirSync(w(`c${CR}`)); stubCopy(w(`c${CR}/nodex`)); }, path: PATHX(w(`c${CR}`)) });
const crDrv = () => { crdots(); copyFileSync(D, w(`c${CR}/x/d.mjs`)); };
pre('c102', 1358, 'DRIVER (resolved): a newline or a CR is not allowed', FA(w('LC/../x/d.mjs')), { setup: crDrv });
pre('c103', 1359, 'DRIVER (resolved): a newline or a CR is not allowed', SR(w('LC/../x/d.mjs'), D), { setup: crDrv });
pre('c104', 1360, '--out (resolved): a newline or a CR is not allowed', FA('--out', w('LC/../new'), D),
    { setup: crdots });
// --out pre-write checks
const OUTD = FA('--out', w('o'), D);
pre('c105', 1363, `--out: ${w('o/raw')} is not readable`, OUTD,
    { setup: () => { mkdirSync(w('o/raw'), { recursive: true }); chmodSync(w('o/raw'), 0o000); }, outPre: true });
pre('c106', 1364, `--out: ${w('o/raw')} is a symlink`, OUTD,
    { setup: () => { mkdirSync(w('o')); symlinkSync(w('empty'), w('o/raw')); }, outPre: true });
pre('c107', 1365, `--out: ${w('o/raw')} is not writable`, OUTD,
    { setup: () => { mkdirSync(w('o/raw'), { recursive: true }); chmodSync(w('o/raw'), 0o555); }, outPre: true });
pre('c108', 458, `--out: ${w('o/report.txt')} is an input file`, FA('--out', w('o'), w('o/report.txt')),
    { setup: () => { mkdirSync(w('o')); copyFileSync(D, w('o/report.txt')); }, outPre: true });
pre('c109', 1367, `--out: ${w('o/report.txt')} is a symlink`, OUTD,
    { setup: () => { mkdirSync(w('o')); writeFileSync(w('x'), ''); symlinkSync(w('x'), w('o/report.txt')); },
        outPre: true });
pre('c110', 1370, `--out: cannot write ${w('o/report.txt')}`, OUTD,
    { setup: () => {
        mkdirSync(w('o'));
        const r = capSync('mkfifo', [w('o/report.txt')], { encoding: 'utf8' }, 30000, 'setup mkfifo');
        assert.equal(r.status, 0, `setup mkfifo: ${r.stderr}`);
    }, outPre: true });
pre('c111', 1371, `--out: ${w('o/report.txt')} has another hard link`, OUTD,
    { setup: () => { mkdirSync(w('o')); writeFileSync(w('keep'), 'KEEP\n'); linkSync(w('keep'), w('o/report.txt')); },
        outPre: true });
pre('c112', 1372, `--out: cannot create ${w('ofile/raw')}`, FA('--out', w('ofile'), D),
    { setup: () => writeFileSync(w('ofile'), 'f\n'), outPre: true });
pre('c113', 1376, `--out: ${w('o/raw')} is not empty`, OUTD,
    { setup: () => { mkdirSync(w('o/raw'), { recursive: true }); writeFileSync(w('o/raw/junk'), ''); }, outPre: true });
// post-spawn exit-2 classes a stub node reaches (they write OUT by design: writes = o, o/raw, o/report.txt)
row('c114', 580, 'post', '--v8-flags must not set --bogus-flag: only V8 tuning flags',
    FA('--v8-flags', '--bogus-flag', '--out', w('o'), D));
row('c115', 1407, 'postmm', '  add: NO-VERDICT -- node version mismatch',
    ['--max', 'add=1', '--node-version', 'v0.0.1', '--out', w('o'), D]);

const NEW = () => readFileSync(SCRIPT);
// one record per (build bytes, row id): the runs are deterministic (B0 A/A), so a control reuses the frozen and the
// unmutated records of the rows above it instead of re-running them; a mutant build is always a fresh run
const MEMO = new Map();
function runKept(build, label, row) {
    const k = `${createHash('sha256').update(build).digest('hex')} ${row.id}`;
    if (!MEMO.has(k)) MEMO.set(k, runOnce(build, label, row));
    return MEMO.get(k);
}
const rowOf = (r) => (r.nogit ? { ...r, path: `${STUBD}:${nogit()}` } : r);
function runBoth(r) {
    const o = rowOf(r);
    const fz = runKept(FZ, 'frozen', o);
    const nw = runKept(NEW(), 'new', o);
    return { fz, nw };
}
const nameOf = (s) => (P === '' ? s : s.split(P).join('P'));

// ---- harness rows
test(`parity harness: F ${F.slice(0, 8)} (v1.5.1) bytecode-budget.sh is sha256-8 ${F_SHA8}`, { skip: fzSkip }, () => {
    frozenOk();
});
test(`parity harness: the refusal table holds R_N = ${R_N} reachable rows (111 pre-spawn + 2 post-spawn)`,
    { skip }, () => {
        assert.equal(ROWS.length, R_N);
        assert.equal(new Set(ROWS.map((r) => r.id)).size, R_N, 'row ids are unique');
        assert.equal(ROWS.filter((r) => r.kind === 'pre').length, 111);
        assert.equal(ROWS.filter((r) => r.kind !== 'pre').length, 2);
    });

// ---- T2 refusal rows (refusalChecks: C3 runs the same checks on a row whose OUT the harness pre-creates)
function refusalChecks(r, fz, nw) {
    const want = `bytecode-budget: ${r.pfx}`;
    assert.equal(fz.status, 2, `frozen exit ${fz.status}, want 2\n${show(fz)}`);
    if (r.kind === 'postmm') {
        assert.ok(fz.stdout.toString('latin1').includes(r.pfx), `frozen stdout lacks the prefix\n${show(fz)}`);
    } else {
        assert.ok(fz.stderr.toString('latin1').startsWith(want), `frozen stderr lacks the prefix\n${show(fz)}`);
    }
    if (r.noHint) assert.ok(!/did you mean/.test(fz.stderr.toString('latin1')), 'S5: --zzz must carry no hint');
    const d = compare(fz, nw, r.kind !== 'pre');
    assert.equal(d, '', `new != frozen on ${d}\n=== frozen ${show(fz)}\n=== new ${show(nw)}`
        + (d === 'P/w' ? wDiff(fz, nw) : ''));
    for (const [n, rec] of [['frozen', fz], ['new', nw]]) {
        assert.equal(rec.tLeft, 0, `${n}: P/t holds ${rec.tLeft} entr(ies) after the run`);
        if (r.kind !== 'pre') continue;
        // law 3 spawn budget: no spawn and no write before the refusal
        assert.equal(rec.argv, null, `${n}: argv.log present (a spawn before the refusal)`);
        assert.equal(rec.post, rec.pre, `${n}: the run changed P/w (a write before the refusal)`);
        if (rec.out !== null && !r.outPre) assert.equal(rec.outThere, false, `${n}: OUT exists after the refusal`);
    }
}
for (const r of ROWS) {
    test(nameOf(`parity refusal ${r.id} (F:${r.line}, ${r.kind}) ${r.pfx}`), { skip: fzSkip }, () => {
        frozenOk();
        const { fz, nw } = runBoth(r);
        refusalChecks(r, fz, nw);
    });
}

// ---- T3 self-test rows (C-COUNTLINE)
const SELF = [
    ['plain', ['--self-test'], K_P, N_CTX_PLAIN],
    ['--fixtures P/fix', ['--self-test', '--fixtures', FIX], K_F, N_CTX_FIX],
];
for (const [label, args, K, N] of SELF) {
    test(`parity self-test (${label}): exit 0, stderr empty; frozen ${K} lines prefix + ${N} context line(s)`,
        { skip: fzSkip }, () => {
            frozenOk();
            const { fz, nw } = runBoth({ id: `self-${label}`, args });
            assert.equal(countLineRule(fz, nw, K, N), '', `=== frozen ${show(fz)}\n=== new ${show(nw)}`);
            assert.equal(fz.tLeft, 0, 'frozen: P/t is not empty after the self-test');
            assert.equal(nw.tLeft, 0, 'new: P/t is not empty after the self-test');
            // carry (c): argv.log compared too -- absent on both (the self-test spawns no node)
            assert.equal(fz.argv, null, `frozen: argv.log present (the self-test spawned node)\n${fz.argv}`);
            assert.equal(nw.argv, null, `new: argv.log present (the self-test spawned node)\n${nw.argv}`);
        });
}

// ---- T4 live rows (B2a): a real node (process.execPath) through the logging shim P/bin/node, which appends the
// same "== $#" + argv record as the stub (D-G4-5, LEDGER #190: the WHOLE argv the root sends) and then execs the node.
// The rows run on every host that runs the refusal rows (liveSkip of test/bytecode-budget.test.mjs:699 is the
// platform skip alone); a missing / unrunnable process.execPath is the only extra skip (local only; CI=true runs and
// fails), never a tree state (#196).
const SHIM = join(P, 'bin', 'node');
const IS_2682 = NV === 'v26.8.2';   // NV and execOk (nodeUsable): above P
const liveSkip = fzSkip || (execOk || CI_STRICT ? false : `no usable node at ${process.execPath}`);
// every row that runs the real node starts here: under CI=true an unusable node fails each such row on its own
const liveOk = () => { if (!execOk) assert.fail(`no usable node at ${process.execPath} (CI=true: the row fails)`); };
before(() => {
    if (skip) return;
    writeFileSync(SHIM, `#!/bin/sh
{ printf '%s\\n' "== $#" "$@"; } >>'${ARGV}'
exec '${process.execPath}' "$@"
`);
    chmodSync(SHIM, 0o755);
});
const LN = (...a) => ['--node', SHIM, ...a];
const DRV = w('drv/driver.mjs');
const FNS = ['--fn', 'add,mid,dup'];
// exit = the frozen exit pinned (A4); null = not pinned on this node (WITHIN holds on v26.8.2 alone)
const LIVE = [
    { id: 'l1', what: 'report --fn add,mid,dup', exit: 0, args: LN(...FNS, DRV) },
    { id: 'l2', what: 'gate --max add=6,mid=211,dup=19 (WITHIN on v26.8.2)', exit: IS_2682 ? 0 : null,
        args: LN('--max', 'add=6,mid=211,dup=19', '--node-version', NV, DRV) },
    { id: 'l3', what: 'gate --max mid=1 (OVER)', exit: 1, args: LN('--max', 'mid=1', '--node-version', NV, DRV) },
    { id: 'l4', what: 'gate --node-version v0.0.1 (mismatch)', exit: 2,
        args: LN('--max', 'add=6,mid=211,dup=19', '--node-version', 'v0.0.1', DRV) },
    // C-SUITESHAPE (B0 SUITESHAPE.txt): --node, --diff, --fn, --out, BEFORE, AFTER in suite-run's order
    { id: 'l5', what: 'diff SAME in the suite-run argv shape', exit: 0,
        args: LN('--diff', ...FNS, '--out', w('o'), DRV, w('drv2/driver.mjs')) },
    { id: 'l6', what: 'diff DIFF vs a one-match-edited driver copy', exit: 1,
        args: LN('--diff', ...FNS, DRV, w('drv3/driver.mjs')) },
    { id: 'l7', what: 'diff file staging (mod.mjs, drv.mjs imports it)', exit: 1,
        args: LN('--diff', ...FNS, '--before', w('fz/mod.mjs'), '--after', w('a/mod.mjs'), '--driver', w('drv.mjs'),
            '--out', w('o')) },
    { id: 'l8', what: 'diff ref staging (private repo, two commits)', exit: 1, setup: mkrepo,
        args: LN('--diff', ...FNS, '--before-ref', 'HEAD~1', '--after-ref', 'HEAD', '--module', 'mod.mjs',
            '--driver', w('drv.mjs'), '--repo', w('repo'), '--out', w('o')) },
];
const liveOf = (id) => LIVE.find((c) => c.id === id);
// every S2 stream that differs (compare() names only the first): the mutant rows record what else moved
function moved(fz, nw) {
    const m = [];
    if (!fz.stdout.equals(nw.stdout)) m.push('stdout');
    if (!fz.stderr.equals(nw.stderr)) m.push('stderr');
    if (fz.status !== nw.status || fz.signal !== nw.signal) m.push('exit');
    if (!sameBuf(fz.argv, nw.argv)) m.push('argv.log');
    if ((fz.out === null) !== (nw.out === null)) m.push('report.txt');
    else if (fz.out !== null) {
        if (!sameBuf(fz.out.report, nw.out.report)) m.push('report.txt');
        if (JSON.stringify(fz.out.raw) !== JSON.stringify(nw.out.raw)) m.push('raw/');
    }
    if (fz.wKey !== nw.wKey) m.push('P/w');
    return m;
}
function liveChecks(c, fz, nw) {   // the per-run facts every live run must show (both builds)
    for (const [n, rec] of [['frozen', fz], ['new', nw]]) {
        assert.equal(rec.tLeft, 0, `${n}: P/t holds ${rec.tLeft} entr(ies) after the run`);
        assert.notEqual(rec.argv, null, `${n}: no argv.log (no spawn logged: the shim and the PATH stub write the same `
            + `ARGV file)\n${show(rec)}`);
        if (c.args.includes('--out')) {
            assert.notEqual(rec.out.report, null, `${n}: no OUT/report.txt\n${show(rec)}`);
            assert.ok(rec.out.raw !== null && rec.out.raw.length > 0, `${n}: OUT/raw is empty or unreadable`);
        }
    }
}
for (const c of LIVE) {
    const pin = c.exit === null ? `exit not pinned on ${NV}` : `frozen exit ${c.exit}`;
    test(`parity live ${c.id} ${c.what}: ${pin}, new == frozen (stdout, stderr, exit, argv.log, OUT, P/w)`,
        { skip: liveSkip }, () => {
            liveOk();
            frozenOk();
            const { fz, nw } = runBoth(c);
            if (c.exit !== null) {
                assert.equal(fz.status, c.exit, `frozen exit ${fz.status}, want ${c.exit}\n${show(fz)}`);
            } else {   // carry (d), #213: off v26.8.2 the gate still reaches a verdict (WITHIN 0 or OVER 1, never 2)
                assert.ok(fz.status === 0 || fz.status === 1, `frozen exit ${fz.status}, want 0 or 1\n${show(fz)}`);
            }
            const d = compare(fz, nw, true);
            assert.equal(d, '', `new != frozen on ${d}\n=== frozen ${show(fz)}\n=== new ${show(nw)}`
                + (d === 'P/w' ? wDiff(fz, nw) : ''));
            liveChecks(c, fz, nw);
        });
}

// ---- M8a / M8b / M8c (PLAN-G4-v2 T5, A4'): argv mutants of the NEW build's copy in P/mut (split/join, one-match
// anchors of B0 ANCHORS.tsv at F); each must make compare() name argv.log on its cases, the unmutated copy stays green
// on the same cases (revert check); the full moved list is printed as a diagnostic.
const MUT = join(P, 'mut');
const FLAGS = '--no-flush-bytecode --print-bytecode \\';   // F:1471 WITH its trailing ` \` (the pair alone is 5 lines)
const M8 = [
    ['M8a', 1471, 'prefix: --stack-size=984 inserted before the probe flags', FLAGS, `--stack-size=984 ${FLAGS}`],
    ['M8b', 1472, 'tail: the last probe argument ./$4 -> .//$4', '"./$4" ) >"$BB_TMP"', '".//$4" ) >"$BB_TMP"'],
    ['M8c', 1471, 'order: --no-flush-bytecode --print-bytecode swapped', FLAGS,
        '--print-bytecode --no-flush-bytecode \\'],
];
const M8_CASES = ['l1', 'l5'];   // report (no --out) and the suite-run-shape diff (--out, raw/before + raw/after)
for (const [id, line, what, old, nwText] of M8) {
    test(`parity mutant ${id} (F:${line}) ${what}: compare() names argv.log on ${M8_CASES.join(', ')}; `
        + 'the unmutated copy is green', { skip: liveSkip }, (t) => {
        liveOk();
        frozenOk();
        mkdirSync(MUT, { recursive: true });
        const src = join(MUT, 'new.sh');
        const dst = join(MUT, `${id}.sh`);
        writeFileSync(src, NEW());
        edit1(src, dst, old, nwText);
        const unm = readFileSync(src);
        const mut = readFileSync(dst);
        for (const cid of M8_CASES) {
            const c = liveOf(cid);
            const fz = runOnce(FZ, 'frozen', c);
            const mu = runOnce(mut, id, c);
            const un = runOnce(unm, 'unmutated', c);
            const m = moved(fz, mu);
            t.diagnostic(`${id} ${cid}: moved ${m.join(',') || 'none'}`);
            assert.equal(compare(fz, mu), 'argv.log', `${id} ${cid}: moved ${m.join(',') || 'none'}\n${show(mu)}`);
            assert.equal(compare(fz, un), '', `${id} ${cid}: the unmutated copy differs (revert check)`);
            liveChecks(c, fz, mu);
            liveChecks(c, fz, un);
        }
    });
}

// ---- B2b must-fail controls (PLAN-G4 T5, PLAN-G4-v2 T5): mutants of the NEW build's copy in P/mut (split/join,
// one-match anchors of B0 ANCHORS.tsv at F); each runs only its own cases, asserts its named stream, and the unmutated
// copy is green on the same cases (revert check). Frozen and unmutated records come from runKept (no re-run).
function mutant(id, old, nwText) {
    mkdirSync(MUT, { recursive: true });
    const src = join(MUT, 'new.sh');
    const dst = join(MUT, `${id}.sh`);
    writeFileSync(src, NEW());
    edit1(src, dst, old, nwText);
    return readFileSync(dst);
}
// live stream controls: [id, F line, what, old, new, cases, the stream compare() names, every stream that moves].
// M1 / M2: PLAN-G4 A4. Mrep / Mraw (carry (a)) and Mpw (carry (b)) each reach their own compare() branch: nothing
// compare() reads before it moves; report.txt and raw/ are files in P/w/o, so P/w (read last) moves with them.
const SAY = `say() { printf '%s\\n' "$*" | tee -a "$REPORT"; }`;
const DIFFEND = 'FINAL=1; case "$VERDICT" in SAME) exit 0 ;;';
const GATEEND = 'case "$VERDICT" in WITHIN|REPORTED)';
const MLIVE = [
    ['M1', 1569, 'report line spacing', '$n match(es): $lens', '$n match(es):  $lens', ['l1', 'l3'], 'stdout',
        ['stdout']],
    ['M2', 1580, 'OVER) exit 1 -> exit 3', 'OVER) exit 1', 'OVER) exit 3', ['l3'], 'exit', ['exit']],
    ['Mrep', 375, 'say() without its tee to report.txt', SAY, `say() { printf '%s\\n' "$*"; }`, ['l5'], 'report.txt',
        ['report.txt', 'P/w']],
    ['Mraw', 1556, 'an extra OUT/raw/after/zz.txt', DIFFEND, `: >"$OUT/raw/after/zz.txt"; ${DIFFEND}`, ['l5'], 'raw/',
        ['raw/', 'P/w']],
    ['Mpw', 1580, 'a stray file in the driver dir', GATEEND, `: >"$DRV_DIR/zz.txt"; ${GATEEND}`, ['l1'], 'P/w',
        ['P/w']],
    ['Mpwmod', 1580, 'the driver file edited in place', GATEEND, `printf x >>"$DRV_DIR/driver.mjs"; ${GATEEND}`,
        ['l1'], 'P/w', ['P/w']],
];
for (const [id, line, what, old, nwText, cases, want, mv] of MLIVE) {
    test(`parity mutant ${id} (F:${line}) ${what}: compare() names ${want} on ${cases.join(', ')}, moved `
        + `${mv.join(', ')}; the unmutated copy is green`, { skip: liveSkip }, (t) => {
        liveOk();
        frozenOk();
        const mut = mutant(id, old, nwText);
        for (const cid of cases) {
            const c = liveOf(cid);
            const fz = runKept(FZ, 'frozen', c);
            const mu = runOnce(mut, id, c);
            const un = runKept(NEW(), 'new', c);
            const m = moved(fz, mu);
            t.diagnostic(`${id} ${cid}: moved ${m.join(',') || 'none'}`);
            assert.equal(compare(fz, mu, true), want, `${id} ${cid}: moved ${m.join(',') || 'none'}\n${show(mu)}`);
            assert.deepEqual(m, mv, `${id} ${cid}: moved streams`);
            assert.equal(compare(fz, un, true), '', `${id} ${cid}: the unmutated copy differs (revert check)`);
            liveChecks(c, fz, un);
        }
    });
}
// M9 (A5', #197): the per-probe tmp cleanup (F:1482-1483, two-line anchor; the one-line form matches twice) dropped
const M9_OLD = 'ar=$?\n  rm -f -- "$BB_TMP" || true; BB_TMP=""';
test('parity mutant M9 (F:1482-1483) the per-probe tmp cleanup dropped: liveChecks names P/t on l1; '
    + 'the unmutated copy is green', { skip: liveSkip }, (t) => {
    liveOk();
    frozenOk();
    const c = liveOf('l1');
    const mut = mutant('M9', M9_OLD, 'ar=$?\n  BB_TMP=""');
    const fz = runKept(FZ, 'frozen', c);
    const mu = runOnce(mut, 'M9', c);
    const un = runKept(NEW(), 'new', c);
    t.diagnostic(`M9 l1: P/t holds ${mu.tLeft}; moved ${moved(fz, mu).join(',') || 'none'}`);
    assert.throws(() => liveChecks(c, fz, mu), /^AssertionError.*new: P\/t holds [1-9][0-9]* entr\(ies\) after/);
    liveChecks(c, fz, un);
});
// M3 (A2): every refusal row against the mutant; exactly one moves, on stderr
test('parity mutant M3 (F:1296) --runs `in [2, 20]` -> `in [2, 21]`: exactly one refusal row moves (c037, stderr); '
    + 'the unmutated copy is green', { skip: fzSkip }, (t) => {
    frozenOk();
    const mut = mutant('M3', 'in [2, 20]', 'in [2, 21]');
    const red = [];
    for (const r of ROWS) {
        const o = rowOf(r);
        const d = compare(runKept(FZ, 'frozen', o), runOnce(mut, 'M3', o), r.kind !== 'pre');
        if (d !== '') red.push(`${r.id} ${d}`);
    }
    t.diagnostic(`M3 moved rows: ${red.join('; ') || 'none'}`);
    assert.deepEqual(red, ['c037 stderr']);
    const r37 = ROWS.find((r) => r.id === 'c037'), o37 = rowOf(r37);
    assert.equal(compare(runKept(FZ, 'frozen', o37), runKept(NEW(), 'new', o37)), '', 'c037: revert check');
});
// M4-M6 (A3): self-test mutants on the plain mode; countLineRule must return the named problem
const SELF_PLAIN = { id: 'self-plain', args: ['--self-test'] };
const NP = N_CTX_PLAIN;
const MSELF = [
    ['M4', 802, 'the first self-test row name (prefix check)', 'count 1, bad 0, its length"',
        'count 1, bad 0, its len"', 'new: the frozen stdout (minus blank + count) is not a byte prefix; '],
    ['M5', 1196, 'the count line $oks -> $((oks + 1)) (count check)', 'echo "self-test: $oks check(s) ok"',
        'echo "self-test: $((oks + 1)) check(s) ok"', `new: count line "self-test: ${K_P + NP + 1} check(s) ok", `
        + `want ${K_P + NP}`],
    ['M6', 1195, 'a phantom ok line with no oks++ (line-count check)', '  rm -rf "$d"; echo',
        '  echo "ok   ctx: phantom"\n  rm -rf "$d"; echo', `new: ${NP + 1} line(s) after the frozen prefix, want ${NP} `
        + 'ok line(s)'],
];
for (const [id, line, what, old, nwText, want] of MSELF) {
    test(`parity mutant ${id} (F:${line}) ${what}: countLineRule names it; the unmutated copy is green`,
        { skip: fzSkip }, (t) => {
            frozenOk();
            const mut = mutant(id, old, nwText);
            const fz = runKept(FZ, 'frozen', SELF_PLAIN);
            const mu = runOnce(mut, id, SELF_PLAIN);
            const un = runKept(NEW(), 'new', SELF_PLAIN);
            const got = countLineRule(fz, mu, K_P, NP);
            t.diagnostic(`${id}: ${got}`);
            assert.ok(got.startsWith(want), `${id}: countLineRule gave "${got}", want "${want}..."`);
            assert.equal(countLineRule(fz, un, K_P, NP), '', `${id}: the unmutated copy fails (revert check)`);
        });
}
// C1 (A3): the comparator alone, on the frozen plain self-test output
test('parity control C1 (comparator): countLineRule frozen vs frozen is green at N=0, red at N=1; a one-byte stdout '
    + 'edit (prefix, count digit) is red', { skip: fzSkip }, () => {
    frozenOk();
    const fz = runKept(FZ, 'frozen', SELF_PLAIN);
    assert.equal(countLineRule(fz, fz, K_P, 0), '');
    assert.equal(countLineRule(fz, fz, K_P, 1), 'new: 0 line(s) after the frozen prefix, want 1 ok line(s)');
    const edited = (i) => { const b = Buffer.from(fz.stdout); b[i] ^= 1; return { ...fz, stdout: b }; };
    const digit = fz.stdout.length - ' check(s) ok\n'.length - 1;
    assert.ok(countLineRule(fz, edited(0), K_P, 0).startsWith('new: the frozen stdout (minus blank + count) is not '
        + 'a byte prefix; first difference at byte 0'));
    assert.ok(countLineRule(fz, edited(digit), K_P, 0).startsWith('new: count line "self-test: '));
});
// C2 (A5', #197): the retention check's must-fail twin, on a throwaway P' inside P (a failed row leaves it to P)
test("parity control C2 (#197): teardown skipped on a throwaway P' -> retained() is red; teardownOf -> green",
    { skip }, () => {
        const p2 = mkdtempSync(join(P, 'c2-'));
        mkdirSync(join(p2, 'w', 'ro'), { recursive: true });
        writeFileSync(join(p2, 'w', 'ro', 'f'), 'x\n');
        chmodSync(join(p2, 'w', 'ro'), 0o555);
        mkdirSync(join(p2, 'w', 'none'));
        chmodSync(join(p2, 'w', 'none'), 0o000);
        assert.equal(retained(p2), `${p2} still exists after the run`, 'C2: retained() must name the skipped teardown');
        teardownOf(p2);
        assert.equal(retained(p2), '', 'C2: teardownOf removes P\'');
    });
// C3 (A2'): the OUT-absent check of a pre-spawn --out row must fail when OUT exists after the refusal
test('parity control C3 (A2\'): c035 with OUT pre-created by the harness -> its OUT-absent check is red; c035 as '
    + 'tabled is green', { skip: fzSkip }, () => {
    frozenOk();
    const r = ROWS.find((x) => x.id === 'c035');
    assert.ok(r.kind === 'pre' && !r.setup && !r.outPre && r.args.includes('--out'), 'C3: c035 is a plain --out row');
    const pc = { ...r, id: 'C3-c035', setup: () => mkdirSync(w('o')) };
    const bad = runBoth(pc);
    assert.throws(() => refusalChecks(pc, bad.fz, bad.nw), /frozen: OUT exists after the refusal/);
    const good = runBoth(r);
    refusalChecks(r, good.fz, good.nw);
});

// ---- M7 (C-M7, Q-L12R-M7STUB (a)): MUTANT_M7 is imported statically (no module = the file fails, never a skip, #196).
// landed false (the stub): the new root's one `OPTS="` line holds no --context. landed true (the rung that adds
// --context to OPTS swaps in { landed: true, old, new }, CONTEXT=0 -> CONTEXT=1): OPTS holds --context and the
// one-match mutant reddens the report case l1 while the unmutated copy stays green.
const CTX_RE = /(^|[\s"])--context([\s"=]|$)/;
test(`parity mutant M7 (C-M7) context on by default: MUTANT_M7.landed ${MUTANT_M7.landed}`,
    { skip: MUTANT_M7.landed === true ? liveSkip : fzSkip }, (t) => {
        frozenOk();
        assert.equal(typeof MUTANT_M7.landed, 'boolean', 'MUTANT_M7.landed must be a boolean');
        const opts = NEW().toString('latin1').split('\n').filter((l) => l.startsWith('OPTS="'));
        assert.equal(opts.length, 1, `the new root holds ${opts.length} OPTS=" line(s), want 1`);
        if (MUTANT_M7.landed === false) {
            assert.ok(!CTX_RE.test(opts[0]), `MUTANT_M7 is the stub but OPTS holds --context: land M7\n${opts[0]}`);
            return;
        }
        liveOk();
        assert.ok(CTX_RE.test(opts[0]), `MUTANT_M7.landed is true but OPTS holds no --context\n${opts[0]}`);
        assert.ok(typeof MUTANT_M7.old === 'string' && typeof MUTANT_M7.new === 'string', 'MUTANT_M7: old / new');
        const c = liveOf('l1');
        const mut = mutant('M7', MUTANT_M7.old, MUTANT_M7.new);
        const fz = runKept(FZ, 'frozen', c);
        const mu = runOnce(mut, 'M7', c);
        t.diagnostic(`M7 l1: moved ${moved(fz, mu).join(',') || 'none'}`);
        assert.notEqual(compare(fz, mu, true), '', 'M7: context on by default must redden the report case');
        assert.equal(compare(fz, runKept(NEW(), 'new', c), true), '', 'M7: the unmutated copy differs');
    });

// ---- fixture git: no auto-maintenance child (CI #197 / #199 / #201; the race is git's, so the control reads git's own
// trace, not a timing). One fixture commit with GIT_TRACE2_EVENT in a private dir P/gtrace-*, outside the listed
// tree P/w; the children of the traced commit that are `git maintenance ...` or `git gc ...` come from the trace's
// child_start events (argv), never from a lock file or a wait.
// git(...args) is G itself, or the control's call: the old options, with autoDetach off so that no process outlives it.
function maintChildren(git) {
    const d = mkdtempSync(join(P, 'gtrace-'));
    const tr = join(d, 'trace.json'), repo = join(d, 'r');
    mkdirSync(repo);
    git('-C', repo, 'init', '-q');
    writeFileSync(join(repo, 'a'), 'a\n');
    git('-C', repo, 'add', 'a');
    process.env.GIT_TRACE2_EVENT = tr;   // cleanEnv copies process.env at call time
    try { git('-C', repo, 'commit', '-q', '-m', 'c'); } finally { delete process.env.GIT_TRACE2_EVENT; }
    const kids = [];
    let seen = 0;   // the traced commit's own cmd_name event; 0 = nothing was measured
    maintChildren.lines = [];   // every trace line that names a maintenance / gc process (diagnostic only)
    for (const ln of readFileSync(tr, 'utf8').split('\n')) {
        if (ln === '') continue;
        const e = JSON.parse(ln);
        if (e.event === 'cmd_name' && e.name === 'commit') seen++;
        if (e.event === 'child_start' && Array.isArray(e.argv) && e.argv[0] === 'git'
            && (e.argv[1] === 'maintenance' || e.argv[1] === 'gc')) kids.push(e.argv.join(' '));
        if (/"(maintenance|gc)"/.test(ln)) maintChildren.lines.push(ln.length > 300 ? ln.slice(0, 300) : ln);
    }
    assert.equal(seen, 1, `the trace holds ${seen} commit event(s), want 1: nothing was measured`);
    return kids;
}
function noMaintChild(kids) { assert.deepEqual(kids, [], 'a fixture commit started a maintenance / gc child'); }
test('parity harness: G() options leave the fixture commit without a maintenance child', { skip }, () => {
    const kids = maintChildren(G);
    noMaintChild(kids);
});
test('parity harness: must-fail control, the same check is red without the G() options', { skip }, (t) => {
    const kids = maintChildren((...a) => {
        const r = gitRun(['-c', 'maintenance.autoDetach=false', '-c', 'gc.autoDetach=false'], a);
        assert.equal(r.status, 0, `control git ${a.join(' ')}: ${r.stderr}`);
    });
    const gv = capSync('git', ['--version'], { env: cleanEnv(), encoding: 'utf8' }, 30000, 'git --version')
        .stdout.trim();
    if (kids.length === 0) {
        // this git starts no maintenance child under its defaults: the control proves nothing here (host reason)
        const why = `${gv}: no maintenance / gc child with default options; the control cannot show the race`;
        if (CI_STRICT) assert.fail(why + ' (CI=true: fails, never skips)');
        t.skip(why);
        return;
    }
    t.diagnostic(`${gv}: child argv without the G() options (autoDetach off): ${kids[0]}`);
    for (const ln of maintChildren.lines) t.diagnostic(`trace: ${ln}`);   // child_start / child_exit / its own cmd_name
    assert.throws(() => noMaintChild(kids), /a fixture commit started a maintenance \/ gc child/);
});

// ---- the listing itself: a link is listed with the hash of its target text
test('parity harness: lst() tells a re-pointed link from the old one (same name, same mode)', { skip }, () => {
    const d = mkdtempSync(join(tmpdir(), 'bb-lst-'));
    try {
        symlinkSync('one', join(d, 'link'));
        const a = lst(d);
        assert.equal(lst(d), a, 'the unchanged tree lists the same twice');
        unlinkSync(join(d, 'link'));
        symlinkSync('two', join(d, 'link'));
        assert.notEqual(lst(d), a, 'a re-pointed link must change the listing');
    } finally { rmSync(d, { recursive: true, force: true }); }
});

// ---- retention: P removed (existsSync on the known path, never a scan of the shared tmpdir)
test('parity harness: teardown removes P', { skip }, () => {
    assert.equal(existsSync(P), true, 'P exists before teardown');
    teardown();
    assert.equal(retained(P), '', 'P is gone after teardown');
});
