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
