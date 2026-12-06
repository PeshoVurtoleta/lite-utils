// test/import-audit-b7stall.test.mjs -- C-B7RACE A36 (lite-utils s25 Unit 1, PLAN-U1 TASK 4, ASSERTIONS A1-A5;
// SPEC C-B7RACE, C-HELP, C-S5). The 1.4.0 macOS red: --self-test check B7-canary-markers read the reason
// `fd 1/3 held open by a descendant (drain cat exit 0/137)` instead of `markers: no @@LITE-MARK end`. Reproduced
// (s25/probe/FINDINGS-U1.md P2): a canary fd-3 drain cat that opened its FIFO but stalled past --timeout gets killed
// by the watchdog. The fix gives every self-test stub check that reaches a run a literal ` --timeout 60` (was the
// default 15): a host stall under 60 s no longer flips a pinned reason.
// Fixture: a PATH `cat` shim (bash 3.2) that acts only when IA_STUB_CANARY_NOEND=1 (the B7-canary-markers check),
// IA_TEST_B7_LEDGER is set and its stdin is a FIFO. It names its fd 1 (readlink /proc/$$/fd/1, else lsof -Fn);
// for a name ending .fd3 it appends `<$$> <name>` to the ledger (`<$$> nofifo` when IA_TEST_B7_FIFO is not a FIFO)
// and stalls 20 s with no child (a `read -t 20` on a private FIFO no one writes). Every path ends in
// `exec -a cat <real cat>` (the real cat by the H.pidShim PATH fs scan), so argv and PID are unchanged.
// Rows: the anchor / census of the live root's self_test slice; ONE --self-test of a private copy of the live root
// (every check ok, the stall 20 s < 60 s reads the markers reason); its retention; ONE --self-test of the twin = the
// live root with only the B7-canary-markers anchor's ` --timeout 60` taken out (exact-once, split / join) -- the
// permanent must-fail control: the default 15 s bound fires inside the 20 s stall and exactly that check reads the
// drain reason; its retention. A4: no kill after a run; the shim's stall ends by itself within 20 s.
// No real node spawn (C-HELP: --self-test dispatches before the node read). Every spawn goes through capSync (C-S5),
// each self-test capped at M.SELFTEST_CAP; about 30 s per run.
// F1 rows (lr3-C, Q-LR3C-F1 (a) "Self-test retry once", LEDGER #214): self_test() re-runs a stub-run
// check ONCE when its message names a drain cat killed at the 60s bound (st_run); a second hit is the reading.
// Fixture: a second PATH `cat` shim that acts only for the A1 check (IA_STUB_RECORD="G proto Array.map
// [changed]") on its canary fd-3 drain cat (fd 1 named as above, ending /run.canary.fd3, stdin a FIFO = after
// the FIFO open) while its ledger holds fewer than IA_TEST_F1_N lines: it appends `<$$> <name>` and stalls 15 s
// (the watchdog kills it at the 10 s bound, exit 137). Copies: the A1 anchor --timeout 60 -> 10 and the
// recognizer 60s bound -> 10s bound, exact once each. R-census (st_run env x26, 0 msg=$( lines with the 60 s
// bound, the recognizer once, no st_run outside self_test); R-ctl (no stall: rc 0, 0 notes); R-once (1 stall:
// A1 ok, 81 ok, the stderr note once, 0 on stdout); R-twice (2 stalls: A1 FAILs with the 10s drain reason, 1
// note); R-revert (`git show 6830830:import-audit.sh`, before the retry, A1 anchor only: 1 stall FAILs A1). About
// 20-30 s per run; the history row skips locally when the pin is unreachable, CI=true fails it (CI_STRICT).
// R-reset (fix round 1, review r1): a second shim stalls ONCE the NF-selftest-v26 run.1.fd3 drain, the C1 --out
// run.2.fd3 drain and the nullctl canary fd-1 drain (CI 47614119213), each site at 10 s: 81 ok, 3 notes. The C1
// check itself proves the st_rm reset: a re-run that kept --out is refused ("raw is not empty") before any drain
// starts, so the shim's stale run.2.fd3 probe cannot fire and its empty list proves nothing by itself.
// Must-fail: F1-REPORT.md "Fix round 1".
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync, chmodSync, existsSync, statSync,
    accessSync, constants } from 'node:fs';
import { join, isAbsolute } from 'node:path';
import { tmpdir } from 'node:os';
import { capSync } from './spawn-cap.mjs';
import * as M from './ia-mutants-lib.mjs';
import * as H from './import-audit-rows.mjs';

const TOP = mkdtempSync(join(tmpdir(), 'ia-b7stall-'));
after(() => { rmSync(TOP, { recursive: true, force: true }); });

const TOK = ' --timeout 60';
const ANCHOR = 'IA_STUB_CANARY_NOEND=1 /bin/bash "$SELF" --node "$stub" --timeout 60 --runs 2';
const ANCHOR_OLD = ANCHOR.split(TOK).join('');
const L_B7 = 'B7-canary-markers: canary without the end marker -> NO-VERDICT naming it (rc 2, 0 module runs)';
const TWIN_FAILS = [`FAIL ${L_B7}: got [2:0:0] want [2:1:0]`];
const DRAIN = 'protector liveness canary failed (fd 1/3 held open by a descendant (drain cat exit 0/137, '
    + 'killed at the 15s bound))';
const STALL_MS = 20000;
const count = (t, s) => t.split(s).length - 1;

// the self_test slice: `self_test() {` line up to the CLI PARSING banner (fail closed: a missing bound throws)
function slice(text) {
    const a = text.indexOf('\nself_test() {\n');
    const b = text.indexOf('\n# CLI PARSING', a);
    if (a < 0 || b < 0) throw new Error(`self_test slice bounds not found (${a}, ${b})`);
    return text.slice(a, b);
}

// the real cat: the first regular executable `cat` of an absolute PATH entry other than bin (H.pidShim's rule)
function realCat(path, bin) {
    for (const d of path.split(':')) {
        if (!isAbsolute(d) || join(d) === bin) continue;
        const p = join(d, 'cat');
        let ok = false;
        try { ok = statSync(p).isFile(); accessSync(p, constants.X_OK); } catch { ok = false; }
        if (ok) return p;
    }
    throw new Error(`no executable cat on PATH ${path}`);
}

function shim(bin, real) {
    for (const p of [bin, real]) if (p.includes("'")) throw new TypeError(`a ' in a path: ${p}`);
    mkdirSync(bin, { recursive: true });
    const f = join(bin, 'cat');
    writeFileSync(f, [
        '#!/bin/bash',
        'if [[ "${IA_STUB_CANARY_NOEND:-}" == 1 && -n "${IA_TEST_B7_LEDGER:-}" && -p /dev/fd/0 ]]; then',
        '  ia_n=""',
        '  if [[ -L /proc/$$/fd/1 ]]; then',
        '    ia_n=$(readlink /proc/$$/fd/1)',
        '  else',
        '    ia_l=/usr/sbin/lsof',
        '    [[ -x "$ia_l" ]] || ia_l=$(command -v lsof) || ia_l=""',
        '    if [[ -n "$ia_l" ]]; then',
        '      while IFS= read -r ia_x; do',
        '        case "$ia_x" in n*) ia_n=${ia_x#n} ;; esac',
        '      done < <("$ia_l" -a -p $$ -d 1 -Fn 2>/dev/null)',
        '    fi',
        '  fi',
        '  case "$ia_n" in',
        '    *.fd3)',
        '      if [[ -p "${IA_TEST_B7_FIFO:-}" ]]; then',
        '        printf \'%s %s\\n\' "$$" "$ia_n" >> "$IA_TEST_B7_LEDGER"',
        `        read -r -t ${STALL_MS / 1000} _ <> "$IA_TEST_B7_FIFO" || true`,
        '      else',
        '        printf \'%s nofifo\\n\' "$$" >> "$IA_TEST_B7_LEDGER"',
        '      fi ;;',
        '  esac',
        'fi',
        `exec -a cat '${real}' "$@"`,
        '',
    ].join('\n'), { mode: 0o755 });
    accessSync(f, constants.X_OK);
}

// one --self-test of `text` as a private root copy under the cat shim; ledger + FIFO beside (not inside) its TMPDIR
function selftest(name, text) {
    const dir = join(TOP, name);
    const tmp = join(dir, 'tmp');
    mkdirSync(tmp, { recursive: true });
    const bin = join(dir, 'bin');
    const ledger = join(dir, 'ledger');
    const fifo = join(dir, 'stall.fifo');
    const mk = capSync('mkfifo', [fifo], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }, 30000,
        `mkfifo ${fifo}`);
    assert.equal(mk.status, 0, `mkfifo rc ${mk.status}: ${mk.stderr}`);
    const env = H.rowEnv(tmp, { IA_TEST_B7_LEDGER: ledger, IA_TEST_B7_FIFO: fifo });
    shim(bin, realCat(env.PATH, bin));
    env.PATH = `${bin}:${env.PATH}`;
    const copy = join(dir, 'import-audit.sh');
    writeFileSync(copy, text, 'latin1');
    chmodSync(copy, 0o755);
    const t0 = Date.now();
    const r = capSync('/bin/bash', [copy, '--self-test'], { cwd: dir, env, encoding: 'latin1',
        stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }, M.SELFTEST_CAP, `--self-test of ${copy}`);
    const wall = Date.now() - t0;
    const lines = existsSync(ledger) ? readFileSync(ledger, 'latin1').split('\n').filter((l) => l !== '') : [];
    const pids = lines.map((l) => {
        const m = /^([1-9][0-9]*) (.+)$/.exec(l);
        if (m === null) throw new Error(`ledger ${ledger}: malformed line ${JSON.stringify(l)}`);
        return Number(m[1]);
    });
    const left = pids.filter((p) => {
        try { process.kill(p, 0); return true; } catch (e) { return e.code !== 'ESRCH'; }
    });
    return { status: r.status, stdout: String(r.stdout), wall, lines, pids, left, tmp: readdirSync(tmp) };
}

const LIVE = readFileSync(M.ROOT, 'latin1');
let LIVE_RUN = null;
let TWIN_RUN = null;
const liveRun = () => (LIVE_RUN === null ? (LIVE_RUN = selftest('live', LIVE)) : LIVE_RUN);
const failLines = (out) => out.split('\n').filter((l) => l.startsWith('FAIL '));
const lastLine = (out) => { const ls = out.replace(/\n$/, '').split('\n'); return ls[ls.length - 1]; };

test('A1 census: the self_test slice holds --timeout 60 x26, the B7 anchor x1, --timeout 1 x1, --timeout 9 x2', () => {
    const s = slice(LIVE);
    assert.deepEqual([count(s, TOK), count(s, ANCHOR), count(s, '--timeout 1 '), count(s, '--timeout 9 ')],
        [26, 1, 1, 2], '[--timeout 60, B7 anchor, --timeout 1, --timeout 9] in the self_test slice');
});

test('A2 live: B7-canary-markers reads ok under a 20 s fd-3 drain stall; rc 0, 0 FAIL, 81 checks ok', () => {
    const c = liveRun();
    const s = M.selftestReading(c.stdout, L_B7);
    assert.equal(s.res, 'pass', `B7 label: res ${s.res} (${s.why || s.reading}); self-test rc ${c.status}`);
    assert.equal(c.status, 0, c.stdout.slice(-2000));
    assert.deepEqual(failLines(c.stdout), []);
    assert.equal(lastLine(c.stdout), 'self-test: 81 check(s) ok');
    assert.equal(c.lines.length, 1, `ledger lines [${c.lines.join(' | ')}]`);
    assert.ok(c.lines[0].endsWith('/run.canary.fd3'), `ledger line ${c.lines[0]}`);
    assert.ok(c.wall >= STALL_MS && c.wall < M.SELFTEST_CAP, `wall ${c.wall} ms`);
});
test('A4 live: every ledger PID is gone after the run (no kill), the private TMPDIR is empty', () => {
    const c = liveRun();
    assert.ok(c.pids.length >= 1, 'the shim never stalled (empty ledger)');
    assert.deepEqual(c.left, [], `ledger PIDs alive after the live self-test: ${c.left.join(' ')}`);
    assert.deepEqual(c.tmp, []);
});

test('A3 twin: the B7 anchor without --timeout 60 -> exactly B7-canary-markers FAILs with the drain reason', () => {
    assert.equal(count(LIVE, ANCHOR), 1, 'twin anchor count');
    TWIN_RUN = selftest('twin', LIVE.split(ANCHOR).join(ANCHOR_OLD));
    const c = TWIN_RUN;
    assert.equal(c.status, 1, `twin self-test rc ${c.status}`);
    assert.deepEqual(failLines(c.stdout), TWIN_FAILS);
    const s = M.selftestReading(c.stdout, L_B7);
    assert.equal(s.res, 'fail', `B7 label: res ${s.res} (${s.why})`);
    assert.ok(s.reading.includes(DRAIN), `B7 twin reading: ${s.reading}`);
    assert.equal(lastLine(c.stdout), 'self-test: 1 check(s) FAILED (80 ok)');
    assert.ok(c.wall >= 15000, `twin wall ${c.wall} ms`);
});
test('A4 twin: every ledger PID is gone after the run (no kill), the private TMPDIR is empty', () => {
    assert.notEqual(TWIN_RUN, null, 'the twin row did not run');
    assert.equal(TWIN_RUN.lines.length, 1, `ledger lines [${TWIN_RUN.lines.join(' | ')}]`);
    assert.deepEqual(TWIN_RUN.left, [], `ledger PIDs alive after the twin self-test: ${TWIN_RUN.left.join(' ')}`);
    assert.deepEqual(TWIN_RUN.tmp, []);
});

// ---- F1 (Q-LR3C-F1 (a)): a stub check whose drain cat is killed at the 60s bound is re-run once ------------------
const L_A1 = 'A1: replaced prototype method record -> DIRTY (rc 1)';
const A1_ANCHOR = 'IA_STUB_RECORD="G proto Array.map [changed]" /bin/bash "$SELF" --node "$stub" --timeout 60';
const A1_TWIN = A1_ANCHOR.split(TOK).join(' --timeout 10');
const RECOG = ', killed at the 60s bound)"*)';
const RECOG_TWIN = ', killed at the 10s bound)"*)';
const RECOG_LINE = '      case "$msg" in *"drain cat exit "*", killed at the 60s bound)"*) ;; *) break ;; esac';
const NOTE = 'self-test: drain cat killed at the 60s bound; re-running the check once';
const DRAIN10 = 'protector liveness canary failed (fd 1/3 held open by a descendant (drain cat exit 0/137, '
    + 'killed at the 10s bound))';
const A1_FAILS = [`FAIL ${L_A1}: got [2:0] want [1:1]`];
const F1_STALL_S = 15;
const F1_OLD_SHA = '6830830';
const CI_STRICT = process.env.CI === 'true';
const histSkip = (have) => (have === true || CI_STRICT ? false : have);
const lineCount = (t, l) => t.split('\n').filter((x) => x === l).length;

// the A1 check's canary fd-3 drain cat stalls F1_STALL_S s (after its FIFO open) while the ledger has < N lines
function f1Shim(bin, real) {
    for (const p of [bin, real]) if (p.includes("'")) throw new TypeError(`a ' in a path: ${p}`);
    mkdirSync(bin, { recursive: true });
    const f = join(bin, 'cat');
    writeFileSync(f, [
        '#!/bin/bash',
        'ia_r="G proto Array.map [changed]"',
        'if [[ "${IA_STUB_RECORD:-}" == "$ia_r" && -n "${IA_TEST_F1_LEDGER:-}" && -p /dev/fd/0 ]]; then',
        '  ia_c=0',
        '  if [[ -f "$IA_TEST_F1_LEDGER" ]]; then',
        '    while IFS= read -r _; do ia_c=$((ia_c + 1)); done < "$IA_TEST_F1_LEDGER"',
        '  fi',
        '  if [[ $ia_c -lt ${IA_TEST_F1_N:-0} ]]; then',
        '    ia_n=""',
        '    if [[ -L /proc/$$/fd/1 ]]; then',
        '      ia_n=$(readlink /proc/$$/fd/1)',
        '    else',
        '      ia_l=/usr/sbin/lsof',
        '      [[ -x "$ia_l" ]] || ia_l=$(command -v lsof) || ia_l=""',
        '      if [[ -n "$ia_l" ]]; then',
        '        while IFS= read -r ia_x; do',
        '          case "$ia_x" in n*) ia_n=${ia_x#n} ;; esac',
        '        done < <("$ia_l" -a -p $$ -d 1 -Fn 2>/dev/null)',
        '      fi',
        '    fi',
        '    case "$ia_n" in',
        '      */run.canary.fd3)',
        '        if [[ -p "${IA_TEST_F1_FIFO:-}" ]]; then',
        '          printf \'%s %s\\n\' "$$" "$ia_n" >> "$IA_TEST_F1_LEDGER"',
        `          read -r -t ${F1_STALL_S} _ <> "$IA_TEST_F1_FIFO" || true`,
        '        else',
        '          printf \'%s nofifo\\n\' "$$" >> "$IA_TEST_F1_LEDGER"',
        '        fi ;;',
        '    esac',
        '  fi',
        'fi',
        `exec -a cat '${real}' "$@"`,
        '',
    ].join('\n'), { mode: 0o755 });
    accessSync(f, constants.X_OK);
}

// one --self-test (stdout and stderr kept apart) of `text` under the F1 shim with n stalls
function f1Selftest(name, text, n, shimFn = f1Shim) {
    const dir = join(TOP, name);
    const tmp = join(dir, 'tmp');
    mkdirSync(tmp, { recursive: true });
    const bin = join(dir, 'bin');
    const ledger = join(dir, 'ledger');
    const fifo = join(dir, 'stall.fifo');
    const probe = join(dir, 'probe');
    const mk = capSync('mkfifo', [fifo], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }, 30000,
        `mkfifo ${fifo}`);
    assert.equal(mk.status, 0, `mkfifo rc ${mk.status}: ${mk.stderr}`);
    const env = H.rowEnv(tmp, { IA_TEST_F1_LEDGER: ledger, IA_TEST_F1_FIFO: fifo, IA_TEST_F1_N: String(n),
        IA_TEST_F1_PROBE: probe });
    shimFn(bin, realCat(env.PATH, bin));
    env.PATH = `${bin}:${env.PATH}`;
    const copy = join(dir, 'import-audit.sh');
    writeFileSync(copy, text, 'latin1');
    chmodSync(copy, 0o755);
    const t0 = Date.now();
    const r = capSync('/bin/bash', [copy, '--self-test'], { cwd: dir, env, encoding: 'latin1',
        stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }, M.SELFTEST_CAP, `--self-test of ${copy}`);
    const wall = Date.now() - t0;
    const lines = existsSync(ledger) ? readFileSync(ledger, 'latin1').split('\n').filter((l) => l !== '') : [];
    const pids = lines.map((l) => {
        const m = /^([1-9][0-9]*) (.+)$/.exec(l);
        if (m === null) throw new Error(`ledger ${ledger}: malformed line ${JSON.stringify(l)}`);
        return Number(m[1]);
    });
    const left = pids.filter((p) => {
        try { process.kill(p, 0); return true; } catch (e) { return e.code !== 'ESRCH'; }
    });
    const probes = existsSync(probe) ? readFileSync(probe, 'latin1').split('\n').filter((l) => l !== '') : [];
    return { status: r.status, stdout: String(r.stdout), stderr: String(r.stderr), wall, lines, left,
        tmp: readdirSync(tmp), probes };
}

// the copy: the A1 anchor's --timeout 60 -> 10 and (recog) the recognizer's 60s bound -> 10s bound, exact once each
function f1Twin(text, recog) {
    assert.equal(count(text, A1_ANCHOR), 1, 'A1 anchor count');
    const t = text.split(A1_ANCHOR).join(A1_TWIN);
    if (!recog) return t;
    assert.equal(count(t, RECOG), 1, 'recognizer count');
    return t.split(RECOG).join(RECOG_TWIN);
}

function f1Ledger(c, n) {
    assert.equal(c.lines.length, n, `ledger lines [${c.lines.join(' | ')}]`);
    for (const l of c.lines) assert.ok(l.endsWith('/run.canary.fd3'), `ledger line ${l}`);
    assert.deepEqual(c.left, [], `ledger PIDs alive after the self-test: ${c.left.join(' ')}`);
    assert.deepEqual(c.tmp, []);
}

test('F1 R-census: self_test holds st_run env x26, no msg=$( line with --timeout 60, the recognizer x1; '
    + 'no st_run outside self_test', () => {
    const s = slice(LIVE);
    const a = LIVE.indexOf(s);
    const rest = LIVE.slice(0, a) + LIVE.slice(a + s.length);
    const msgT60 = s.split('\n').filter((l) => l.includes('msg=$(') && l.includes(TOK)).length;
    assert.deepEqual([count(s, 'st_run env '), msgT60, count(s, RECOG), count(LIVE, RECOG), count(rest, 'st_run'),
        count(s, RECOG_LINE)], [26, 0, 1, 1, 0, 1],
        '[st_run env, msg=$( + --timeout 60, recognizer in slice, recognizer, st_run outside, recognizer line]');
});

test('F1 R-ctl: the 10 s copy under the shim, no stall -> rc 0, 81 checks ok, 0 re-run notes', () => {
    const c = f1Selftest('f1-ctl', f1Twin(LIVE, true), 0);
    assert.equal(c.status, 0, c.stdout.slice(-2000));
    assert.deepEqual(failLines(c.stdout), []);
    assert.equal(lastLine(c.stdout), 'self-test: 81 check(s) ok');
    assert.equal(count(c.stderr, NOTE), 0, `stderr: ${c.stderr}`);
    assert.equal(count(c.stdout, NOTE), 0);
    f1Ledger(c, 0);
});

test('F1 R-once: A1 canary fd-3 drain cat stalled once past the 10 s bound -> re-run, A1 ok, 81 ok, 1 note', () => {
    const c = f1Selftest('f1-once', f1Twin(LIVE, true), 1);
    const s = M.selftestReading(c.stdout, L_A1);
    assert.equal(s.res, 'pass', `A1 label: res ${s.res} (${s.why || s.reading}); self-test rc ${c.status}`);
    assert.equal(c.status, 0, c.stdout.slice(-2000));
    assert.deepEqual(failLines(c.stdout), []);
    assert.equal(lastLine(c.stdout), 'self-test: 81 check(s) ok');
    assert.equal(lineCount(c.stderr, NOTE), 1, `stderr: ${c.stderr}`);
    assert.equal(count(c.stderr, NOTE), 1, `stderr: ${c.stderr}`);
    assert.equal(count(c.stdout, NOTE), 0);
    f1Ledger(c, 1);
    assert.ok(c.wall >= 10000 && c.wall < M.SELFTEST_CAP, `wall ${c.wall} ms`);
});

test('F1 R-twice: stalled on both attempts -> A1 FAILs with the 10s drain reason, 1 FAILED (80 ok), 1 note', () => {
    const c = f1Selftest('f1-twice', f1Twin(LIVE, true), 2);
    assert.equal(c.status, 1, `self-test rc ${c.status}`);
    assert.deepEqual(failLines(c.stdout), A1_FAILS);
    const s = M.selftestReading(c.stdout, L_A1);
    assert.equal(s.res, 'fail', `A1 label: res ${s.res} (${s.why})`);
    assert.ok(s.reading.includes(DRAIN10), `A1 reading: ${s.reading}`);
    assert.equal(lastLine(c.stdout), 'self-test: 1 check(s) FAILED (80 ok)');
    assert.equal(lineCount(c.stderr, NOTE), 1, `stderr: ${c.stderr}`);
    assert.equal(count(c.stderr, NOTE), 1, `stderr: ${c.stderr}`);
    assert.equal(count(c.stdout, NOTE), 0);
    f1Ledger(c, 2);
    assert.ok(c.wall >= 20000 && c.wall < M.SELFTEST_CAP, `wall ${c.wall} ms`);
});

// R-revert: the root before the retry, from git at a reachable pinned commit (never the live tree)
const GIT_ENV = { ...process.env };
for (const k of Object.keys(GIT_ENV)) if (k.startsWith('GIT_')) delete GIT_ENV[k];
for (const k of ['EDITOR', 'VISUAL', 'NODE', 'NODE_OPTIONS']) delete GIT_ENV[k];
GIT_ENV.GIT_CONFIG_GLOBAL = '/dev/null';
GIT_ENV.GIT_CONFIG_NOSYSTEM = '1';
GIT_ENV.NODE_V8_COVERAGE = undefined;
const g = capSync('git', ['-C', M.PKG, 'show', `${F1_OLD_SHA}:import-audit.sh`], { env: GIT_ENV,
    encoding: 'latin1', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 24 }, 60000,
    `git show ${F1_OLD_SHA}:import-audit.sh`);
const F1_OLD = g.status === 0 ? String(g.stdout) : null;
const HAVE_F1_OLD = F1_OLD !== null && F1_OLD.length > 0 ? true
    : `git show ${F1_OLD_SHA}:import-audit.sh unavailable (rc ${g.status}): history pin not reachable here`;

test(`F1 R-revert: the ${F1_OLD_SHA} root (no re-run), A1 at 10 s, one stall -> A1 FAILs with the drain reason`,
    { skip: histSkip(HAVE_F1_OLD) }, () => {
        assert.equal(HAVE_F1_OLD, true, `${HAVE_F1_OLD} (CI_STRICT: an unreachable pin is a failure)`);
        assert.ok(F1_OLD !== LIVE, 'the pinned old root equals the live root: nothing to revert-check');
        assert.deepEqual([count(F1_OLD, 'st_run'), count(F1_OLD, RECOG)], [0, 0], 'the pinned root already re-runs');
        const c = f1Selftest('f1-revert', f1Twin(F1_OLD, false), 1);
        assert.equal(c.status, 1, `self-test rc ${c.status}`);
        assert.deepEqual(failLines(c.stdout), A1_FAILS);
        const s = M.selftestReading(c.stdout, L_A1);
        assert.equal(s.res, 'fail', `A1 label: res ${s.res} (${s.why})`);
        assert.ok(s.reading.includes(DRAIN10), `A1 reading: ${s.reading}`);
        assert.equal(lastLine(c.stdout), 'self-test: 1 check(s) FAILED (80 ok)');
        assert.equal(count(c.stderr, NOTE), 0, `stderr: ${c.stderr}`);
        f1Ledger(c, 1);
    });

// ---- R-reset (fix round 1): st_run's reset and per-attempt rc, at sites that read spawns(), --out and the rc ----
// v: NF-selftest-v26 (IA_STUB_VER=v26.0.0) run.1.fd3, stalled once (wants rc 0 and spawns() 4);
// o: C1 --out (IA_STUB_RECORD="G added foo") run.2.fd3, stalled once; on a later run.1.fd3 drain of that site the
//    shim appends the name to IA_TEST_F1_PROBE when a run.2.fd3 already sits beside it (cannot fire: the tool
//    refuses a kept raw/ first, see the header);
// n: nullctl (IA_STUB_DRIFT_RUN=3) canary fd-1 drain run.canary.out, stalled once (the CI 47614119213 red).
const NF_ANCHOR = 'IA_STUB_VER="$maj" \\\n      /bin/bash "$SELF" --node "$stub" --timeout 60';
const OUT_ANCHOR = 'IA_STUB_RECORD="G added foo" /bin/bash "$SELF" --node "$stub" --timeout 60';
const NUL_ANCHOR = 'IA_STUB_DRIFT_RUN=3 /bin/bash "$SELF" --node "$stub" --timeout 60';
const RESET_SFX = ['/run.1.fd3', '/run.2.fd3', '/run.canary.out'];

function resetShim(bin, real) {
    for (const p of [bin, real]) if (p.includes("'")) throw new TypeError(`a ' in a path: ${p}`);
    mkdirSync(bin, { recursive: true });
    const f = join(bin, 'cat');
    writeFileSync(f, [
        '#!/bin/bash',
        'ia_k=""',
        'if [[ "${IA_STUB_VER:-}" == v26.0.0 ]]; then ia_k=v; fi',
        'if [[ "${IA_STUB_RECORD:-}" == "G added foo" ]]; then ia_k=o; fi',
        'if [[ "${IA_STUB_DRIFT_RUN:-}" == 3 ]]; then ia_k=n; fi',
        'if [[ -n "$ia_k" && -n "${IA_TEST_F1_LEDGER:-}" && -p /dev/fd/0 ]]; then',
        '  ia_n=""',
        '  if [[ -L /proc/$$/fd/1 ]]; then',
        '    ia_n=$(readlink /proc/$$/fd/1)',
        '  else',
        '    ia_l=/usr/sbin/lsof',
        '    [[ -x "$ia_l" ]] || ia_l=$(command -v lsof) || ia_l=""',
        '    if [[ -n "$ia_l" ]]; then',
        '      while IFS= read -r ia_x; do',
        '        case "$ia_x" in n*) ia_n=${ia_x#n} ;; esac',
        '      done < <("$ia_l" -a -p $$ -d 1 -Fn 2>/dev/null)',
        '    fi',
        '  fi',
        '  ia_v=0; ia_o=0; ia_c=0',
        '  if [[ -f "$IA_TEST_F1_LEDGER" ]]; then',
        '    while IFS= read -r ia_x; do',
        '      case "$ia_x" in',
        '        */run.1.fd3) ia_v=$((ia_v + 1)) ;;',
        '        */run.2.fd3) ia_o=$((ia_o + 1)) ;;',
        '        */run.canary.out) ia_c=$((ia_c + 1)) ;;',
        '      esac',
        '    done < "$IA_TEST_F1_LEDGER"',
        '  fi',
        '  ia_s=0',
        '  case "$ia_k:$ia_n" in',
        '    v:*/run.1.fd3) [[ $ia_v -ge 1 ]] || ia_s=1 ;;',
        '    o:*/run.2.fd3) [[ $ia_o -ge 1 ]] || ia_s=1 ;;',
        '    n:*/run.canary.out) [[ $ia_c -ge 1 ]] || ia_s=1 ;;',
        '    o:*/run.1.fd3)',
        '      if [[ -e "${ia_n%/*}/run.2.fd3" && -n "${IA_TEST_F1_PROBE:-}" ]]; then',
        '        printf \'%s\\n\' "$ia_n" >> "$IA_TEST_F1_PROBE"',
        '      fi ;;',
        '  esac',
        '  if [[ $ia_s == 1 ]]; then',
        '    if [[ -p "${IA_TEST_F1_FIFO:-}" ]]; then',
        '      printf \'%s %s\\n\' "$$" "$ia_n" >> "$IA_TEST_F1_LEDGER"',
        `      read -r -t ${F1_STALL_S} _ <> "$IA_TEST_F1_FIFO" || true`,
        '    else',
        '      printf \'%s nofifo\\n\' "$$" >> "$IA_TEST_F1_LEDGER"',
        '    fi',
        '  fi',
        'fi',
        `exec -a cat '${real}' "$@"`,
        '',
    ].join('\n'), { mode: 0o755 });
    accessSync(f, constants.X_OK);
}

// the copy: the three stalled sites' --timeout 60 -> 10 and the recognizer's 60s bound -> 10s bound, exact once each
function resetTwin(text) {
    let t = text;
    for (const a of [NF_ANCHOR, OUT_ANCHOR, NUL_ANCHOR, RECOG]) assert.equal(count(t, a), 1, `anchor count: ${a}`);
    for (const a of [NF_ANCHOR, OUT_ANCHOR, NUL_ANCHOR]) t = t.split(a).join(a.split(TOK).join(' --timeout 10'));
    return t.split(RECOG).join(RECOG_TWIN);
}

test('F1 R-reset: NF-v26 run.1.fd3, C1 --out run.2.fd3, nullctl canary fd-1 stalled once each (10 s) -> every '
    + 're-run starts reset: 81 ok, 3 notes', () => {
    const c = f1Selftest('f1-reset', resetTwin(LIVE), 0, resetShim);
    assert.deepEqual(failLines(c.stdout), [], c.stdout.slice(-3000));
    assert.equal(c.status, 0, `self-test rc ${c.status}`);
    assert.equal(lastLine(c.stdout), 'self-test: 81 check(s) ok');
    assert.equal(lineCount(c.stderr, NOTE), 3, `stderr: ${c.stderr}`);
    assert.equal(count(c.stderr, NOTE), 3, `stderr: ${c.stderr}`);
    assert.equal(count(c.stdout, NOTE), 0);
    assert.deepEqual(c.probes, [], 'a stale --out run.2.fd3 sat beside the re-run (st_rm reset)');
    assert.deepEqual(RESET_SFX.map((x) => c.lines.filter((l) => l.endsWith(x)).length), [1, 1, 1],
        `ledger lines [${c.lines.join(' | ')}]`);
    assert.equal(c.lines.length, 3, `ledger lines [${c.lines.join(' | ')}]`);
    assert.deepEqual(c.left, [], `ledger PIDs alive after the self-test: ${c.left.join(' ')}`);
    assert.deepEqual(c.tmp, []);
    assert.ok(c.wall >= 30000 && c.wall < M.SELFTEST_CAP, `wall ${c.wall} ms`);
});
