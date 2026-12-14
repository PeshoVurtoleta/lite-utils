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
// recognizer line -> recogTwin([60]): the 10s text or the shipped 60s text, exact once each (ia-fill B: a host stall
// of any other check is re-run as the tool rules, at most one per self-test, counted apart by f1Notes). R-census
// (st_run env x26, 0 msg=$( lines with the 60 s bound, the recognizer once, no st_run outside self_test); R-ctl (no
// stall: rc 0, 0 notes); R-host (the l12-g1b gate red on purpose: C1 --out's canary fd-1 cat stalled once); R-once (1 stall:
// A1 ok, 81 ok, the stderr note once, 0 on stdout); R-twice (2 stalls: A1 FAILs with the 10s drain reason, 1
// note); R-revert (`git show 6830830:import-audit.sh`, before the retry, A1 anchor only: 1 stall FAILs A1;
// A25: an extra FAIL passes only with the 60s texts, on 60s rows only (26 rows at 60, 2 RS rows at 9, A6 at 1
// in 6830830); no-spawn controls c0-c5). About 20-30 s per run; the history row
// skips locally when the pin is unreachable, CI=true fails it (CI_STRICT).
// R-reset (fix round 1, review r1): a second shim stalls ONCE the NF-selftest-v26 run.1.fd3 drain, the C1 --out
// run.2.fd3 drain and the nullctl canary fd-1 drain (CI 47614119213), each site at 10 s: 81 ok, 3 notes. The C1
// check itself proves the st_rm reset: a re-run that kept --out is refused ("raw is not empty") before any drain
// starts, so the shim's stale run.2.fd3 probe cannot fire and its empty list proves nothing by itself.
// Must-fail: F1-REPORT.md "Fix round 1".
// FD0 gate: the shims learn their stdin kind from fd0GateSh (test/fd-kind.mjs): one that cannot tell fails the row FD0-UNREAD.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync, chmodSync, existsSync, statSync,
    accessSync, constants } from 'node:fs';
import { join, isAbsolute } from 'node:path';
import { tmpdir } from 'node:os';
import { capSync } from './spawn-cap.mjs';
import { fd0GateSh, fd0Check } from './fd-kind.mjs';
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

function shim(bin, real, o = {}) {
    for (const p of [bin, real]) if (p.includes("'")) throw new TypeError(`a ' in a path: ${p}`);
    mkdirSync(bin, { recursive: true });
    const f = join(bin, 'cat');
    writeFileSync(f, [
        '#!/bin/bash',
        'fk_k=', 'if [[ "${IA_STUB_CANARY_NOEND:-}" == 1 && -n "${IA_TEST_B7_LEDGER:-}" ]]; then',
        ...fd0GateSh('  ', 'IA_TEST_B7_LEDGER', o), 'fi', 'if [[ "$fk_k" == pipe ]]; then',
        ...H.fdNameSh('  ', 'IA_TEST_B7_LEDGER'),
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
    fd0Check(ledger);
    const lines = existsSync(ledger) ? readFileSync(ledger, 'latin1').split('\n').filter((l) => l !== '') : [];
    const pids = lines.map((l) => {
        const m = /^([1-9][0-9]*) (.+)$/.exec(l);
        if (m === null) throw new Error(`ledger ${ledger}: malformed line ${JSON.stringify(l)}`);
        return Number(m[1]);
    });
    const left = pids.filter((p) => {
        try { process.kill(p, 0); return true; } catch (e) { return e.code !== 'ESRCH'; }
    });
    return { status: r.status, stdout: String(r.stdout), wall, lines, pids, left, tmp: readdirSync(tmp),
        reads: H.nameReads(ledger) };
}

// a ledger short of its stalls is named first when a shim could not read its fd-1 name or no shim read at all
// (H.fdNameSh logs every read)
function named(c, n) {
    if (c.lines.length >= n) return;
    const bad = H.unnamed(c.reads);
    assert.equal(bad, '', `B7-NAME: ${c.lines.length} of ${n} stalls logged: ${bad}`);
}

const LIVE = readFileSync(M.ROOT, 'latin1');
let LIVE_RUN = null;
let TWIN_RUN = null;
const liveRun = () => (LIVE_RUN === null ? (LIVE_RUN = selftest('live', LIVE)) : LIVE_RUN);
const failLines = (out) => out.split('\n').filter((l) => l.startsWith('FAIL '));
// every FAIL line and its one-line tool reading (check() prints it right below): the whole output, never a tail (#245)
const failDump = (out) => out.split('\n').filter((l) => /^(FAIL |  msg \[)/.test(l)).join('\n');
const lastLine = (out) => { const ls = out.replace(/\n$/, '').split('\n'); return ls[ls.length - 1]; };

test('A1 census: the self_test slice holds --timeout 60 x26, the B7 anchor x1, --timeout 1 x1, --timeout 9 x2', () => {
    const s = slice(LIVE);
    assert.deepEqual([count(s, TOK), count(s, ANCHOR), count(s, '--timeout 1 '), count(s, '--timeout 9 ')],
        [26, 1, 1, 2], '[--timeout 60, B7 anchor, --timeout 1, --timeout 9] in the self_test slice');
});

test('A2 live: B7-canary-markers reads ok under a 20 s fd-3 drain stall; rc 0, 0 FAIL, 81 checks ok', () => {
    const c = liveRun();
    named(c, 1);
    const s = M.selftestReading(c.stdout, L_B7);
    assert.equal(s.res, 'pass', `B7 label: res ${s.res} (${s.why || s.reading}); self-test rc ${c.status}`);
    assert.deepEqual(failLines(c.stdout), [], failDump(c.stdout));
    assert.equal(c.status, 0, c.stdout.slice(-2000));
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
    named(c, 1);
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
const RECOG_LINE = '      case "$msg" in *"drain cat exit "*", killed at the 60s bound)"*) ;; *) break ;; esac';
// the twins' recognizer line: the injected 10 s stalls AND the shipped bound, so the 25 other checks keep the tool's
// one re-run (Q-LR3C-F1 (a)). Until ia-fill the twins read only the 10s text, which took that re-run away: one host
// stall (#214: a drain cat hung 60 s, 82.1 s wall vs 22.2 s, neighbours at normal speed) reddened R-ctl at C1 --out.
// Each other bound is an arm of its own that adds hostNote(<bound>) on stderr before NOTE, so every note is attributed.
const hostNote = (b) => `F1 twin: re-run on the ${b}s arm`;
const recogTwin = (bounds) => ['      case "$msg" in *"drain cat exit "*", killed at the 10s bound)"*) ;;',
    ...bounds.map((b) => `        *"drain cat exit "*", killed at the ${b}s bound)"*) `
        + `[[ $a != 1 ]] || printf '%s\\n' "${hostNote(b)}" >&2 ;;`), '        *) break ;; esac'].join('\n');
const HOST_MAX = 1;
const NOTE = 'self-test: drain cat killed at the 60s bound; re-running the check once';
const DRAIN10 = 'protector liveness canary failed (fd 1/3 held open by a descendant (drain cat exit 0/137, '
    + 'killed at the 10s bound))';
const A1_FAILS = [`FAIL ${L_A1}: got [2:0] want [1:1]`];
const F1_STALL_S = 15;
const F1_OLD_SHA = '6830830';
const CI_STRICT = process.env.CI === 'true';
const histSkip = (have) => (have === true || CI_STRICT ? false : have);
const lineCount = (t, l) => t.split('\n').filter((x) => x === l).length;

// the A1 check's canary fd-3 drain cat (R-host: the drain cat `sfx` of the check whose IA_STUB_RECORD is `rec`) stalls
// F1_STALL_S s (after its FIFO open) while the ledger has < N lines
function f1Shim(bin, real, rec = 'G proto Array.map [changed]', sfx = '/run.canary.fd3', o = {}) {
    for (const p of [bin, real]) if (p.includes("'")) throw new TypeError(`a ' in a path: ${p}`);
    mkdirSync(bin, { recursive: true });
    const f = join(bin, 'cat');
    writeFileSync(f, [
        '#!/bin/bash',
        `ia_r="${rec}"`,
        'fk_k=', 'if [[ "${IA_STUB_RECORD:-}" == "$ia_r" && -n "${IA_TEST_F1_LEDGER:-}" ]]; then',
        ...fd0GateSh('  ', 'IA_TEST_F1_LEDGER', o), 'fi', 'if [[ "$fk_k" == pipe ]]; then',
        '  ia_c=0',
        '  if [[ -f "$IA_TEST_F1_LEDGER" ]]; then',
        '    while IFS= read -r _; do ia_c=$((ia_c + 1)); done < "$IA_TEST_F1_LEDGER"',
        '  fi',
        '  if [[ $ia_c -lt ${IA_TEST_F1_N:-0} ]]; then',
        ...H.fdNameSh('    ', 'IA_TEST_F1_LEDGER'),
        '    case "$ia_n" in',
        `      *${sfx})`,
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
    fd0Check(ledger);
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
        tmp: readdirSync(tmp), probes, reads: H.nameReads(ledger) };
}

// the copy: the A1 anchor's --timeout 60 -> 10 and (recog) the recognizer line -> recogTwin([60]), exact once each
function f1Twin(text, recog) {
    assert.equal(count(text, A1_ANCHOR), 1, 'A1 anchor count');
    const t = text.split(A1_ANCHOR).join(A1_TWIN);
    if (!recog) return t;
    assert.equal(count(t, RECOG_LINE), 1, 'recognizer count');
    return t.split(RECOG_LINE).join(recogTwin([60]));
}

// n injected stalls -> exactly n + h re-run notes, h = the re-runs the host caused at the shipped 60s bound (at most
// HOST_MAX, each named on stderr by the twin's own arm), none on stdout. A host re-run is reported, never silent. Returns h.
function f1Notes(c, n, t = null) {
    const h = lineCount(c.stderr, hostNote(60));
    const why = `stderr: ${c.stderr}`;
    assert.ok(h <= HOST_MAX, `${h} host re-runs, at most ${HOST_MAX}; ${why}`);
    assert.equal(lineCount(c.stderr, NOTE), n + h, `re-run notes, want ${n} injected + ${h} host; ${why}`);
    assert.deepEqual([count(c.stderr, NOTE), count(c.stderr, hostNote(60))], [n + h, h], why);
    assert.deepEqual([count(c.stdout, NOTE), count(c.stdout, hostNote(60))], [0, 0], 'a note on stdout');
    if (h > 0 && t !== null) t.diagnostic(`${h} host stall(s) at the 60s bound, re-run once (LEDGER #214)`);
    return h;
}

function f1Ledger(c, n, sfx = '/run.canary.fd3') {
    assert.equal(c.lines.length, n, `ledger lines [${c.lines.join(' | ')}]`);
    for (const l of c.lines) assert.ok(l.endsWith(sfx), `ledger line ${l}`);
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

test('F1 R-ctl: the 10 s copy under the shim, no stall -> rc 0, 81 checks ok, 0 re-run notes but a host one', (t) => {
    const c = f1Selftest('f1-ctl', f1Twin(LIVE, true), 0);
    assert.deepEqual(failLines(c.stdout), [], failDump(c.stdout));
    assert.equal(c.status, 0, c.stdout.slice(-2000));
    assert.equal(lastLine(c.stdout), 'self-test: 81 check(s) ok');
    f1Notes(c, 0, t);
    f1Ledger(c, 0);
});

// R-host: the l12-g1b gate red, on purpose: C1 --out's canary fd-1 drain cat hangs past its bound once (11 s here, on
// an arm of its own beside the 60s one). Without the host arms this row fails exactly as the gate did:
// `FAIL C1: --out fresh dir ...: got [2:0] want [1:1]`.
test('F1 R-host: a host-class stall of C1 --out (canary fd-1, 11 s) in the twin -> re-run by its own arm, 81 ok, '
    + '1 note', (t) => {
    const TO = ' --timeout 11';
    assert.equal(count(LIVE, OUT_ANCHOR), 1, 'C1 --out anchor count');
    assert.equal(count(LIVE, RECOG_LINE), 1, 'recognizer count');
    const text = LIVE.split(OUT_ANCHOR).join(OUT_ANCHOR.split(TOK).join(TO)).split(RECOG_LINE).join(recogTwin([11, 60]));
    const c = f1Selftest('f1-host', text, 1, (b, r) => f1Shim(b, r, 'G added foo', '/run.canary.out'));
    named(c, 1);
    assert.deepEqual(failLines(c.stdout), [], c.stdout.slice(-3000));
    assert.equal(c.status, 0, `self-test rc ${c.status}`);
    assert.equal(lastLine(c.stdout), 'self-test: 81 check(s) ok');
    assert.equal(lineCount(c.stderr, hostNote(11)), 1, `11s arm notes; stderr: ${c.stderr}`);
    f1Notes(c, 1, t);
    f1Ledger(c, 1, '/run.canary.out');
    assert.ok(c.wall >= 11000 && c.wall < M.SELFTEST_CAP, `wall ${c.wall} ms`);
});

test('B7-NAME control (no spawn): a short ledger with an unread name or no read -> throws; every name read, or no stall missing -> '
    + 'no throw', () => {
    const ok = '12 lsof 0 /x/run.1.fd3';
    for (const r of ['13 lsof 1 ', '13 lsof 0 ', '13 none 0 ', '13 proc 1 ']) {
        assert.throws(() => named({ lines: [], reads: [ok, r] }, 1), (e) => e.name === 'AssertionError'
            && e.message.startsWith(`B7-NAME: 0 of 1 stalls logged: fd-1 name unread in 1 of 2 shim reads [${r}]`), r);
    }
    assert.throws(() => named({ lines: [], reads: [] }, 1),
        { name: 'AssertionError', message: /^B7-NAME: 0 of 1 stalls logged: no shim read at all/ });
    named({ lines: [], reads: [ok, '14 proc 0 /y/run.2.fd3'] }, 1);
    named({ lines: ['12 /x/run.1.fd3'], reads: ['13 lsof 1 '] }, 1);
});

test('F1 notes accounting (no spawn): a note with no cause, a host note with no re-run, 2 host re-runs, stdout -> throw', () => {
    const c = (n, h, out = '') => ({ stderr: `${`${hostNote(60)}\n`.repeat(h)}${`${NOTE}\n`.repeat(n)}`, stdout: out });
    assert.deepEqual([f1Notes(c(0, 0), 0), f1Notes(c(1, 1), 0), f1Notes(c(2, 1), 1)], [0, 1, 1]);
    assert.throws(() => f1Notes(c(1, 0), 0), /want 0 injected \+ 0 host/);
    assert.throws(() => f1Notes(c(0, 1), 0), /want 0 injected \+ 1 host/);
    assert.throws(() => f1Notes(c(1, 1), 1), /want 1 injected \+ 1 host/);
    assert.throws(() => f1Notes(c(2, 2), 0), /2 host re-runs, at most 1/);
    assert.throws(() => f1Notes(c(0, 0, `${NOTE}\n`), 0), /a note on stdout/);
});

test('F1 R-once: A1 canary fd-3 drain cat stalled once past the 10 s bound -> re-run, A1 ok, 81 ok, 1 note', (t) => {
    const c = f1Selftest('f1-once', f1Twin(LIVE, true), 1);
    named(c, 1);
    const s = M.selftestReading(c.stdout, L_A1);
    assert.equal(s.res, 'pass', `A1 label: res ${s.res} (${s.why || s.reading}); self-test rc ${c.status}`);
    assert.deepEqual(failLines(c.stdout), [], failDump(c.stdout));
    assert.equal(c.status, 0, c.stdout.slice(-2000));
    assert.equal(lastLine(c.stdout), 'self-test: 81 check(s) ok');
    f1Notes(c, 1, t);
    f1Ledger(c, 1);
    assert.ok(c.wall >= 10000 && c.wall < M.SELFTEST_CAP, `wall ${c.wall} ms`);
});

test('F1 R-twice: stalled on both attempts -> A1 FAILs with the 10s drain reason, 1 FAILED (80 ok), 1 note', (t) => {
    const c = f1Selftest('f1-twice', f1Twin(LIVE, true), 2);
    named(c, 2);
    assert.equal(c.status, 1, `self-test rc ${c.status}`);
    assert.deepEqual(failLines(c.stdout), A1_FAILS);
    const s = M.selftestReading(c.stdout, L_A1);
    assert.equal(s.res, 'fail', `A1 label: res ${s.res} (${s.why})`);
    assert.ok(s.reading.includes(DRAIN10), `A1 reading: ${s.reading}`);
    assert.equal(lastLine(c.stdout), 'self-test: 1 check(s) FAILED (80 ok)');
    f1Notes(c, 1, t);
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

// R-revert oracle (A25, pure: stdout + the root text that ran). The no-retry root can fail a SECOND stub check under
// load when its own drain or run hits the bound (05:17Z gate: zero-evidence, got [2:0]). A1_FAILS[0] is the teeth
// (exactly once, the 10s drain reason); an extra FAIL is tolerated only when its reading holds the 60s texts, on
// 60s rows only (26 rows at 60, 2 RS rows at 9, A6 at 1 in 6830830). A row naming no --timeout counts as 60
// (texts printed at 6830830 import-audit.sh :1030 `killed at the ${TIMEOUT}s bound`, :1802 / :1845 `timed out
// after ${TIMEOUT}s`).
const F1_OLD_BOUND_S = 60;
function rowTimeout(root, label) {
    const ls = root.split('\n');
    const at = ls.findIndex((l) => l.trimStart().startsWith(`check "${label}"`));
    if (at < 0) return null;
    for (let i = at - 1; i >= 0 && !ls[i].trimStart().startsWith('check '); i--) {
        const m = / --timeout ([0-9]+) /.exec(ls[i]);
        if (m !== null) return Number(m[1]);
    }
    return null;
}
function revertExtras(out) {
    return failLines(out).filter((l) => l !== A1_FAILS[0]).map((l) => {
        const at = l.indexOf(': got [');
        const label = at < 0 ? null : l.slice('FAIL '.length, at);
        const s = label === null ? { res: null, reading: '', why: 'no `: got [`' } : M.selftestReading(out, label);
        return { line: l, label, res: s.res, reading: s.reading, why: s.why };
    });
}
const dumpExtras = (xs) => (xs.length === 0 ? 'extra FAILs: none' : `extra FAILs (${xs.length}): `
    + xs.map((x) => `[${x.line}] reading [${x.reading || x.why}]`).join(' ; '));
function revertOracle(out, root) {
    const fl = failLines(out);
    const xs = revertExtras(out);
    const d = dumpExtras(xs);
    assert.equal(fl.filter((l) => l === A1_FAILS[0]).length, 1, `A1 FAIL line exactly once; ${d}`);
    const s = M.selftestReading(out, L_A1);
    assert.equal(s.res, 'fail', `A1 label: res ${s.res} (${s.why}); ${d}`);
    assert.ok(s.reading.includes(DRAIN10), `A1 reading: ${s.reading}; ${d}`);
    for (const x of xs) {
        assert.equal(x.res, 'fail', `extra FAIL unreadable: ${x.line} (${x.why}); ${d}`);
        const n = rowTimeout(root, x.label) ?? F1_OLD_BOUND_S;
        assert.equal(n, F1_OLD_BOUND_S, `extra FAIL on a row whose --timeout is ${n}, not ${F1_OLD_BOUND_S} (A25: 60s bound texts only): ${x.line}; ${d}`);
        const b = [`killed at the ${n}s bound`, `timed out after ${n}s`];
        assert.ok(b.some((t) => x.reading.includes(t)),
            `extra FAIL with no bound reason (${b.join(' / ')}): ${x.line}; ${d}`);
    }
    const want = `self-test: ${fl.length} check(s) FAILED (${81 - fl.length} ok)`;
    assert.equal(lastLine(out), want, `summary line, want "${want}"; ${d}`);
    return xs;
}

test(`F1 R-revert: the ${F1_OLD_SHA} root (no re-run), A1 at 10 s, one stall -> A1 FAILs with the drain reason`,
    { skip: histSkip(HAVE_F1_OLD) }, () => {
        assert.equal(HAVE_F1_OLD, true, `${HAVE_F1_OLD} (CI_STRICT: an unreachable pin is a failure)`);
        assert.ok(F1_OLD !== LIVE, 'the pinned old root equals the live root: nothing to revert-check');
        assert.deepEqual([count(F1_OLD, 'st_run'), count(F1_OLD, RECOG)], [0, 0], 'the pinned root already re-runs');
        const text = f1Twin(F1_OLD, false);
        const c = f1Selftest('f1-revert', text, 1);
        named(c, 1);
        const d = dumpExtras(revertExtras(c.stdout));
        assert.equal(c.status, 1, `self-test rc ${c.status}; ${d}`);
        revertOracle(c.stdout, text);
        assert.equal(count(c.stderr, NOTE), 0, `stderr: ${c.stderr}; ${d}`);
        f1Ledger(c, 1);
    });

// ---- R-revert oracle controls (A25): no spawn, synthetic stdout in the live --self-test format --------------------
// ZE_ROOT: the zero-evidence row of 6830830 import-audit.sh :1275-1279, verbatim (its --timeout 60 sets the bound).
const L_ZE = 'zero-evidence: empty baseline snapshot refused end-to-end (rc 2)';
const ZE_ROOT = [
    '  # Zero-evidence baseline refusal end-to-end',
    '  : >"$scnt"; rm -f "$srun"; rc=0',
    '  msg=$(IA_STUB_LOG="$scnt" IA_STUB_RUN="$srun" IA_STUB_BAD_BASE=1 /bin/bash "$SELF" --node "$stub" --timeout 60 '
        + '--runs 2 "$dummy" 2>&1) || rc=$?',
    '  h=0; case "$msg" in *"empty or malformed baseline snapshot"*"VERDICT NO-VERDICT"*) h=1 ;; esac',
    `  check "${L_ZE}" "$rc:$h" "2:1"`,
    '',
].join('\n');
const drainMsg = (bound) => '  msg [  NO-VERDICT -- protector liveness canary failed (fd 1/3 held open by a descendant '
    + `(drain cat exit 0/137, ${bound}))|VERDICT NO-VERDICT]`;
// fails: [label, got, want, msg line or null]; the rest of the 81 checks are elided (the oracle reads FAIL lines)
function synthOut(fails, last) {
    const ls = ['ok trace: protector and young GC inside window only'];
    for (const [label, got, want, msg] of fails) {
        ls.push(`FAIL ${label}: got [${got}] want [${want}]`);
        if (msg !== null) ls.push(msg);
    }
    ls.push('ok A4: NODE_REDIRECT_WARNINGS stripped', last);
    return `${ls.join('\n')}\n`;
}
const A1_ROW = [L_A1, '2:0', '1:1', `  msg [  NO-VERDICT -- ${DRAIN10}|VERDICT NO-VERDICT]`];
const ZE_ROW = (msg) => [L_ZE, '2:0', '2:1', msg];
// the 05:17Z gate's two FAIL lines (NPMTEST.log :6778 / :6790), the extra reading a drain killed at the 60s bound
const OUT_0517 = synthOut([A1_ROW, ZE_ROW(drainMsg('killed at the 60s bound'))],
    'self-test: 2 check(s) FAILED (79 ok)');

test('F1 R-revert oracle c0: the 05:17Z shape (A1 + zero-evidence killed at the 60s bound, 2 FAILED (79 ok)) passes; '
    + 'the bound comes from the row\'s own --timeout 60', () => {
    assert.equal(rowTimeout(ZE_ROOT, L_ZE), 60);
    assert.deepEqual(failLines(OUT_0517), [A1_FAILS[0],
        'FAIL zero-evidence: empty baseline snapshot refused end-to-end (rc 2): got [2:0] want [2:1]']);
    const xs = revertOracle(OUT_0517, ZE_ROOT);
    assert.deepEqual(xs.map((x) => x.label), [L_ZE]);
    const t = synthOut([A1_ROW, ZE_ROW('  msg [import-audit: run 1 timed out after 60s|VERDICT NO-VERDICT]')],
        'self-test: 2 check(s) FAILED (79 ok)');
    revertOracle(t, ZE_ROOT);
});

test('F1 R-revert oracle c1: A1 passes + one tolerated extra FAIL (killed at the 60s bound) -> throws', () => {
    const out = synthOut([ZE_ROW(drainMsg('killed at the 60s bound'))], 'self-test: 1 check(s) FAILED (80 ok)')
        .replace('ok trace:', `ok ${L_A1}\nok trace:`);
    assert.throws(() => revertOracle(out, ZE_ROOT), /A1 FAIL line exactly once/);
});

test('F1 R-revert oracle c2: A1 FAIL + an extra FAIL with no bound text -> throws', () => {
    for (const msg of [drainMsg('killed outside the watchdog'), drainMsg('killed at the 15s bound'),
        '  msg [import-audit: run 1 timed out after 600s|VERDICT NO-VERDICT]', '  msg [VERDICT CLEAN]', null]) {
        const out = synthOut([A1_ROW, ZE_ROW(msg)], 'self-test: 2 check(s) FAILED (79 ok)');
        assert.throws(() => revertOracle(out, ZE_ROOT), /extra FAIL with no bound reason/, `msg ${msg}`);
    }
});

test('F1 R-revert oracle c3: the 05:17Z FAIL lines with an N / total mismatch in the summary -> throws', () => {
    for (const last of ['self-test: 1 check(s) FAILED (80 ok)', 'self-test: 2 check(s) FAILED (80 ok)',
        'self-test: 2 check(s) FAILED (78 ok)']) {
        const out = synthOut([A1_ROW, ZE_ROW(drainMsg('killed at the 60s bound'))], last);
        assert.throws(() => revertOracle(out, ZE_ROOT), /summary line, want/, last);
    }
});

// A6_ROOT: the A6 row of 6830830 import-audit.sh :1287-1291, verbatim (--timeout 1: its PASSING msg holds
// `timed out after 1s`, so a bound text taken from the row's own --timeout would tolerate any A6 FAIL)
const L_A6 = 'A6: hanging run killed by process-group timeout -> NO-VERDICT (rc 2)';
const A6_ROOT = [
    '  # A6: per-run timeout kills process group -> NO-VERDICT \'timed out after 1s\' (rc 2)',
    '  : >"$scnt"; rc=0',
    '  msg=$(IA_STUB_LOG="$scnt" IA_STUB_SLEEP=10 /bin/bash "$SELF" --node "$stub" --timeout 1 --runs 2 "$dummy" '
        + '2>&1) || rc=$?',
    '  h=0; case "$msg" in *"timed out after 1s"*"VERDICT NO-VERDICT"*) h=1 ;; esac',
    `  check "${L_A6}" "$rc:$h" "2:1"`,
    '',
].join('\n');

test('F1 R-revert oracle c4: A1 FAIL + an A6 FAIL (a --timeout 1 row) reading `timed out after 1s` -> throws', () => {
    assert.equal(rowTimeout(A6_ROOT, L_A6), 1);
    const out = synthOut([A1_ROW, [L_A6, '1:1', '2:1', '  msg [  NO-VERDICT -- timed out after 1s in run 1|VERDICT '
        + 'NO-VERDICT]']], 'self-test: 2 check(s) FAILED (79 ok)');
    assert.throws(() => revertOracle(out, A6_ROOT), /--timeout is 1, not 60/);
});

test('F1 R-revert oracle c5: A1 FAILs got [2:0] with a non-DRAIN10 reading, no other FAIL -> throws', () => {
    const a1x = synthOut([[L_A1, '2:0', '1:1', drainMsg('killed outside the watchdog')]],
        'self-test: 1 check(s) FAILED (80 ok)');
    assert.throws(() => revertOracle(a1x, ZE_ROOT), /A1 reading/);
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

function resetShim(bin, real, o = {}) {
    for (const p of [bin, real]) if (p.includes("'")) throw new TypeError(`a ' in a path: ${p}`);
    mkdirSync(bin, { recursive: true });
    const f = join(bin, 'cat');
    writeFileSync(f, [
        '#!/bin/bash',
        'ia_k=""',
        'if [[ "${IA_STUB_VER:-}" == v26.0.0 ]]; then ia_k=v; fi',
        'if [[ "${IA_STUB_RECORD:-}" == "G added foo" ]]; then ia_k=o; fi',
        'if [[ "${IA_STUB_DRIFT_RUN:-}" == 3 ]]; then ia_k=n; fi',
        'fk_k=', 'if [[ -n "$ia_k" && -n "${IA_TEST_F1_LEDGER:-}" ]]; then',
        ...fd0GateSh('  ', 'IA_TEST_F1_LEDGER', o), 'fi', 'if [[ "$fk_k" == pipe ]]; then',
        ...H.fdNameSh('  ', 'IA_TEST_F1_LEDGER'),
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

// the copy: the three stalled sites' --timeout 60 -> 10 and the recognizer line -> recogTwin([60]), exact once each
function resetTwin(text) {
    let t = text;
    for (const a of [NF_ANCHOR, OUT_ANCHOR, NUL_ANCHOR, RECOG_LINE]) assert.equal(count(t, a), 1, `anchor count: ${a}`);
    for (const a of [NF_ANCHOR, OUT_ANCHOR, NUL_ANCHOR]) t = t.split(a).join(a.split(TOK).join(' --timeout 10'));
    return t.split(RECOG_LINE).join(recogTwin([60]));
}

test('F1 R-reset: NF-v26 run.1.fd3, C1 --out run.2.fd3, nullctl canary fd-1 stalled once each (10 s) -> every '
    + 're-run starts reset: 81 ok, 3 notes', (t) => {
    const c = f1Selftest('f1-reset', resetTwin(LIVE), 0, resetShim);
    named(c, 3);
    assert.deepEqual(failLines(c.stdout), [], c.stdout.slice(-3000));
    assert.equal(c.status, 0, `self-test rc ${c.status}`);
    assert.equal(lastLine(c.stdout), 'self-test: 81 check(s) ok');
    f1Notes(c, 3, t);
    assert.deepEqual(c.probes, [], 'a stale --out run.2.fd3 sat beside the re-run (st_rm reset)');
    assert.deepEqual(RESET_SFX.map((x) => c.lines.filter((l) => l.endsWith(x)).length), [1, 1, 1],
        `ledger lines [${c.lines.join(' | ')}]`);
    assert.equal(c.lines.length, 3, `ledger lines [${c.lines.join(' | ')}]`);
    assert.deepEqual(c.left, [], `ledger PIDs alive after the self-test: ${c.left.join(' ')}`);
    assert.deepEqual(c.tmp, []);
    assert.ok(c.wall >= 30000 && c.wall < M.SELFTEST_CAP, `wall ${c.wall} ms`);
});

// the stdin gate of the three shims above (fd0GateSh, LEDGER #250), each run by hand on a pipe: with the real path it reads its fd-1
// name and logs no FD0-UNREAD line; with every stdin reading wrong it acts as a plain cat and says so
test('FD0 gate: each of the three cat shims acts on a pipe; one that cannot tell logs FD0-UNREAD and passes its input on', () => {
    const real = realCat(process.env.PATH, join(TOP, 'fd0'));
    for (const [id, mk, env, v] of [
        ['b7', (b, o) => shim(b, real, o), { IA_STUB_CANARY_NOEND: '1' }, 'IA_TEST_B7_LEDGER'],
        ['f1', (b, o) => f1Shim(b, real, 'R', '/none', o), { IA_STUB_RECORD: 'R', IA_TEST_F1_N: '1' }, 'IA_TEST_F1_LEDGER'],
        ['reset', (b, o) => resetShim(b, real, o), { IA_STUB_VER: 'v26.0.0' }, 'IA_TEST_F1_LEDGER'],
    ]) {
        for (const fd0 of [undefined, '/nonexistent/fd/0']) {
            const dir = join(TOP, 'fd0', `${id}-${fd0 === undefined ? 'live' : 'bad'}`);
            const led = join(dir, 'ledger');
            mk(join(dir, 'bin'), { fd0 });
            const r = capSync('/bin/bash', ['-c', 'echo x | "$1" > "$2"', 'fd0', join(dir, 'bin', 'cat'), join(dir, 'out')],
                { env: H.rowEnv(dir, { ...env, [v]: led }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }, 30000,
                `fd0 ${id}`);
            assert.deepEqual([r.status, r.stderr, readFileSync(join(dir, 'out'), 'utf8')], [0, '', 'x\n'], `${id} ${fd0}`);
            assert.equal(H.nameReads(led).length, fd0 === undefined ? 1 : 0, `${id} ${fd0}: fd-1 name reads`);
            if (fd0 === undefined) fd0Check(led);
            else assert.throws(() => fd0Check(led), { name: 'AssertionError', message: /^FD0-UNREAD: 1 cat shim/ }, id);
        }
        const dir = join(TOP, 'fd0', `${id}-null`), led = join(dir, 'ledger');   // a stdin that is no FIFO: the shim stays silent
        mk(join(dir, 'bin'), {});
        const r = capSync('/bin/bash', ['-c', '"$1" </dev/null', 'fd0', join(dir, 'bin', 'cat')],
            { env: H.rowEnv(dir, { ...env, [v]: led }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }, 30000, `fd0 ${id} null`);
        assert.deepEqual([r.status, r.stdout, r.stderr, readdirSync(dir)], [0, '', '', ['bin']], `${id}: acted on /dev/null`);
    }
    assert.equal(count(readFileSync(new URL(import.meta.url), 'latin1'), '\n    fd0Check(ledger);\n'), 2, 'selftest and f1Selftest call fd0Check');
});
