// test/import-audit-namekill.test.mjs -- C-NAMEKILL (LEDGER #184, ruling Q-LRB-FIX (a), lane B Unit 2).
// run_one_audit read tflag once, when node's wait returned, before the drain waits: a drain cat that opened its FIFO
// and then stalled was SIGKILLed by the watchdog at the bound, and the reason read `(drain cat exit 137/0)` with no
// trace of who killed the cat (PROBES.md C2, the 1.4.1 macOS C1/TRUST red at 60.3 s). The fix re-reads tflag after the
// drain waits: tflag + a 137 -> `..., killed at the <T>s bound`; any other signal death (rc > 128) -> `..., killed
// outside the watchdog`; a plain non-zero exit keeps the old text. Still NO-VERDICT in every case.
// Fixture: the root's own --self-test stub node (the STUBEOF block, extracted from the root under test; 0 real node
// spawns) and a PATH `cat` shim (bash 3.2) that acts only when IA_TEST_NK_MATCH and IA_TEST_NK_LEDGER are set and its
// stdin is a FIFO. It names its fd 1 (readlink /proc/$$/fd/1, else lsof -Fn); a name ending in IA_TEST_NK_MATCH
// appends `<$$> <mode> <name>` to the ledger, then by IA_TEST_NK_MODE: stall = a child-free `read -t 40` on a private
// FIFO no one writes; kill = the shim SIGKILLs itself (its FIFO already open: no watchdog involved); none = nothing;
// forge = drain stdin to EOF, wait 1 s (node's wait has returned), write the canary tflag ($TMP_DIR/timeout.canary)
// itself, then SIGTERM itself (rc 143: a forged tflag with a non-137 signal death).
// Every path ends in `exec -a cat <real cat>`, so argv and PID are unchanged. Every name read is also logged to
// `<ledger>.names` (H.fdNameSh): a row whose ledger is empty fails `NK-NAME: ...` with the reads, so a name the shim
// could not read is told apart from a cat that never started (the ia-census R4 red: `ledger=[]`, cause unproven).
// A shim that cannot tell whether its stdin is a FIFO logs that to `<ledger>.fd0` (fd0GateSh): the row fails
// `FD0-UNREAD: ...`.
// 11 rows: R1 bound (canary fd-1 stall, --timeout 2), R2 outside (canary fd-1 self-kill, --timeout 60), R3 run chain
// (run 1 fd-3 stall, --timeout 2), R4 control (shim on, mode none -> CLEAN), R5 parity + revert: R1 / R2 / R3
// against the pre-fix root `git show c315b02:import-audit.sh` (reachable, on origin/main) read the old text and fail
// the new pins, R6 forge (tflag present, cat exit 143 -> outside the watchdog: the bound arm needs a 137, not any
// signal; kills the `== 137` -> `> 128` mutant), R7 must-fail control of NK-NAME (R4 with both name sources dead), R8 must-fail
// control of FD0-UNREAD (R4, no readable stdin kind), FD1-FD3 the fd kind read itself (test/fd-kind.mjs).
// Stall rows are ordering-exact (FILLER B-1): their --node starts a fd-less sentinel in node's process group on every
// audit.mjs run n (canary = 1, run k = k + 1), and a PATH `sleep` shim holds the watchdog's `sleep <--timeout>` (one
// argument equal to the --timeout value; every other sleep execs /bin/sleep unchanged) after the real sleep until the
// ledger names the stalled cat's run n AND sentinel n died by a kill: main's `kill -KILL -- -$SIG_PGID` runs strictly
// after its first tflag read, so a main-shell stall can no longer read "timed out". No handshake within 20 s -> the
// shim writes hold.giveup, exits 3, and the row fails `NK-HOLD ...` (red, never green).
// The history row skips locally when git or the commit is unavailable; CI=true FAILS it (CI_STRICT, as audit-g1).
// Every spawn goes through capSync (C-S5).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, chmodSync, existsSync, statSync, accessSync,
    constants } from 'node:fs';
import { join, isAbsolute } from 'node:path';
import { tmpdir } from 'node:os';
import { capSync } from './spawn-cap.mjs';
import { fdKindSh, fd0GateSh, fd0Check } from './fd-kind.mjs';
import * as M from './ia-mutants-lib.mjs';
import * as H from './import-audit-rows.mjs';

const TOP = mkdtempSync(join(tmpdir(), 'ia-namekill-'));
after(() => { rmSync(TOP, { recursive: true, force: true }); });

const OLD_SHA = 'c315b02';
const CI_STRICT = process.env.CI === 'true';
const histSkip = (have) => (have === true || CI_STRICT ? false : have);
const RUN_CAP = 120000;
// STALL_S > --timeout 2 + HOLD_S + slack: a stalled cat outlives the latest watchdog fire; SENT_S > 2 + HOLD_S
const STALL_S = 40;
const HOLD_S = 20;
const SENT_S = 40;
const CAN = '  NO-VERDICT -- protector liveness canary failed (fd 1/3 held open by a descendant (drain cat exit 137/0';
const L_R1 = `${CAN}, killed at the 2s bound))`;
const L_R2 = `${CAN}, killed outside the watchdog))`;
const L_CAN_OLD = `${CAN}))`;
const RUN1 = '  NO-VERDICT -- fd 1/3 held open by a descendant (drain cat exit 0/137';
const L_R3 = `${RUN1}, killed at the 2s bound) in run 1`;
const L_R3_OLD = `${RUN1}) in run 1`;
const STUB_A = '\n  cat > "$stub" <<\'STUBEOF\'\n';
const STUB_B = '\nSTUBEOF\n';

const lineCount = (out, l) => out.split('\n').filter((x) => x === l).length;
const lastLine = (out) => { const ls = out.replace(/\n$/, '').split('\n'); return ls[ls.length - 1]; };

// the self-test stub node of a root text (fail closed: a missing or doubled block throws)
function stubOf(text) {
    const a = text.indexOf(STUB_A);
    if (a < 0 || text.indexOf(STUB_A, a + 1) >= 0) throw new Error(`STUBEOF block start found ${a < 0 ? 0 : 2}+ times`);
    const b = text.indexOf(STUB_B, a + STUB_A.length);
    if (b < 0) throw new Error('STUBEOF block end not found');
    return text.slice(a + STUB_A.length, b + 1);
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

function shim(bin, real, names) {
    for (const p of [bin, real]) if (p.includes("'")) throw new TypeError(`a ' in a path: ${p}`);
    mkdirSync(bin, { recursive: true });
    const f = join(bin, 'cat');
    writeFileSync(f, [
        '#!/bin/bash',
        'fk_k=', 'if [[ -n "${IA_TEST_NK_MATCH:-}" && -n "${IA_TEST_NK_LEDGER:-}" ]]; then',
        ...fd0GateSh('  ', 'IA_TEST_NK_LEDGER', names), 'fi', 'if [[ "$fk_k" == pipe ]]; then',
        ...H.fdNameSh('  ', 'IA_TEST_NK_LEDGER', names),
        '  case "$ia_n" in',
        '    *"$IA_TEST_NK_MATCH")',
        '      printf \'%s %s %s\\n\' "$$" "${IA_TEST_NK_MODE:-}" "$ia_n" >> "$IA_TEST_NK_LEDGER"',
        '      case "${IA_TEST_NK_MODE:-}" in',
        '        stall)',
        `          [[ ! -p "\${IA_TEST_NK_FIFO:-}" ]] || read -r -t ${STALL_S} _ <> "$IA_TEST_NK_FIFO" || true ;;`,
        '        kill) kill -KILL $$ ;;',
        '        forge)',
        '          while IFS= read -r _; do :; done',
        '          ia_s=""; [[ ! -f "${IA_TEST_NK_SENT:-}" ]] || IFS= read -r ia_s < "$IA_TEST_NK_SENT" || true',
        '          ia_i=0',
        '          while [[ -n "$ia_s" ]] && kill -0 "$ia_s" 2>/dev/null && (( ia_i < 20 )); do',
        '            read -r -t 1 _ <> "$IA_TEST_NK_FIFO" || true; ia_i=$((ia_i + 1))',
        '          done',
        '          [[ -n "$ia_s" ]] && ! kill -0 "$ia_s" 2>/dev/null || kill -KILL $$',
        '          ia_d=${ia_n%/*}; printf \'1\\n\' > "${ia_d%/*}/timeout.canary"; kill -TERM $$ ;;',
        '      esac ;;',
        '  esac',
        'fi',
        `exec -a cat '${real}' "$@"`,
        '',
    ].join('\n'), { mode: 0o755 });
    accessSync(f, constants.X_OK);
}

// R6's --node: on the first audit.mjs run it starts a fd-less sentinel `sleep` in node's process group and records
// its PID; main's `kill -KILL -- -$SIG_PGID` runs strictly after the first tflag read, so its death orders forge
function sentNode(stub, sent) {
    for (const p of [stub, sent]) if (p.includes("'")) throw new TypeError(`a ' in a path: ${p}`);
    return ['#!/bin/bash', 'for ia_a in "$@"; do :; done', 'case "${ia_a:-}" in', '  */audit.mjs)',
        `    if [[ ! -e '${sent}' ]]; then`, '      sleep 30 </dev/null >/dev/null 2>&1 3>&- &',
        `      printf '%s\\n' "$!" > '${sent}'`, '    fi ;;', 'esac', `exec '${stub}' "$@"`, ''].join('\n');
}

// the stall rows' --node: audit.mjs run n (a counter only this wrapper writes; main waits each run) starts a fd-less
// sentinel in node's process group, PID -> sent.<n>; one that ends on its own writes sent.<n>.natural before it exits
function stallNode(stub, sent, cnt) {
    for (const p of [stub, sent, cnt]) if (p.includes("'")) throw new TypeError(`a ' in a path: ${p}`);
    return ['#!/bin/bash', 'for ia_a in "$@"; do :; done', 'case "${ia_a:-}" in', '  */audit.mjs)',
        `    ia_n=0; [[ ! -f '${cnt}' ]] || IFS= read -r ia_n < '${cnt}' || ia_n=bad`,
        '    case "$ia_n" in ""|*[!0-9]*) ia_n=bad ;; *) ia_n=$((ia_n + 1)) ;; esac',
        `    printf '%s\\n' "$ia_n" > '${cnt}'`,
        `    ( /bin/sleep ${SENT_S}; : > '${sent}'."$ia_n".natural ) </dev/null >/dev/null 2>&1 3>&- &`,
        `    printf '%s\\n' "$!" > '${sent}'."$ia_n" ;;`, 'esac', `exec '${stub}' "$@"`, ''].join('\n');
}

// the stall rows' PATH `sleep`: only the watchdog's `sleep <to>` is held (the root's one sleep with that argument on
// this path; the stub's sleeps need IA_STUB_*SLEEP, unset here); anything else execs /bin/sleep unchanged. Held: the
// real sleep first, then the handshake (ledger run n + sentinel n dead, no natural marker) -> n >> fired, exit 0;
// none within HOLD_S s -> giveup names the missing step, exit 3 (fail closed: the watchdog still fires)
function sleepShim(bin, to, p) {
    for (const v of Object.values(p)) if (v.includes("'")) throw new TypeError(`a ' in a path: ${v}`);
    const f = join(bin, 'sleep');
    const nat = `'${p.sent}'."$ia_n".natural`;
    writeFileSync(f, ['#!/bin/bash',
        `if [[ $# -ne 1 || "$1" != '${to}' ]]; then exec -a sleep /bin/sleep "$@"; fi`,
        '/bin/sleep "$1" || exit $?',
        `ia_end=$((SECONDS + ${HOLD_S})); ia_why='no ledger line'`,
        'while :; do',
        '  ia_n=""; ia_l=""',
        `  if [[ -f '${p.ledger}' ]] && IFS= read -r ia_l < '${p.ledger}'; then`,
        '    ia_b=${ia_l##*/}; ia_why="ledger line not a drain run: $ia_l"',
        '    case "$ia_b" in',
        '      run.canary.out|run.canary.fd3) ia_n=1 ;;',
        '      run.*.out|run.*.fd3) ia_k=${ia_b#run.}; ia_k=${ia_k%.*}',
        '        case "$ia_k" in ""|0*|*[!0-9]*) ;; *) ia_n=$((ia_k + 1)) ;; esac ;;',
        '    esac',
        '  fi',
        '  if [[ -n "$ia_n" ]]; then',
        '    ia_p=""; ia_why="sentinel $ia_n never recorded"',
        `    [[ ! -f '${p.sent}'."$ia_n" ]] || IFS= read -r ia_p < '${p.sent}'."$ia_n" || ia_p=""`,
        '    case "$ia_p" in ""|0*|*[!0-9]*) ia_p="" ;; esac',
        '    if [[ -n "$ia_p" ]]; then',
        '      ia_why="sentinel $ia_n (pid $ia_p) still alive"',
        '      if ! kill -0 "$ia_p" 2>/dev/null; then',
        `        [[ ! -e ${nat} ]] || { ia_why="sentinel $ia_n (pid $ia_p) ended on its own"; break; }`,
        `        printf '%s\\n' "$ia_n" >> '${p.fired}'; exit 0`,
        '      fi',
        '    fi',
        '  fi',
        '  (( SECONDS < ia_end )) || break',
        `  read -r -t 1 _ <> '${p.fifo}' || true`,
        'done',
        `printf 'no handshake within ${HOLD_S}s (%s)\\n' "$ia_why" > '${p.giveup}'`,
        'exit 3', ''].join('\n'), { mode: 0o755 });
    accessSync(f, constants.X_OK);
}

// one audit of a private copy of `text` with its own stub node under the cat shim; stdout + stderr merged in order
function audit(name, text, to, mode, match, names = {}) {
    const dir = join(TOP, name);
    const tmp = join(dir, 'tmp');
    mkdirSync(tmp, { recursive: true });
    const bin = join(dir, 'bin');
    const ledger = join(dir, 'ledger');
    const fifo = join(dir, 'stall.fifo');
    const srun = join(dir, 'srun');
    const mk = capSync('mkfifo', [fifo], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }, 30000,
        `mkfifo ${fifo}`);
    assert.equal(mk.status, 0, `mkfifo rc ${mk.status}: ${mk.stderr}`);
    const stub = join(dir, 'stub');
    writeFileSync(stub, stubOf(text), { mode: 0o755 });
    const sent = join(dir, 'sentinel');
    const node = mode === 'forge' || mode === 'stall' ? join(dir, 'node-sent') : stub;
    if (mode === 'forge') writeFileSync(node, sentNode(stub, sent), { mode: 0o755 });
    if (mode === 'stall') writeFileSync(node, stallNode(stub, sent, join(dir, 'nruns')), { mode: 0o755 });
    const fired = join(dir, 'hold.fired');
    const giveup = join(dir, 'hold.giveup');
    const mod = join(dir, 'mod.mjs');
    writeFileSync(mod, 'export const n = 1;\n');
    const env = H.rowEnv(tmp, { IA_STUB_LOG: join(dir, 'spawns'), IA_STUB_RUN: srun, IA_TEST_NK_LEDGER: ledger,
        IA_TEST_NK_FIFO: fifo, IA_TEST_NK_MATCH: match, IA_TEST_NK_MODE: mode, IA_TEST_NK_SENT: sent });
    shim(bin, realCat(env.PATH, bin), names);
    if (mode === 'stall') sleepShim(bin, String(to), { ledger, sent, fifo, fired, giveup });
    env.PATH = `${bin}:${env.PATH}`;
    const copy = join(dir, 'import-audit.sh');
    writeFileSync(copy, text, 'latin1');
    chmodSync(copy, 0o755);
    const t0 = Date.now();
    const r = capSync('/bin/bash', ['-c', 'exec /bin/bash "$@" 2>&1', 'nk', copy, '--node', node, '--timeout',
        String(to), '--runs', '2', mod], { cwd: dir, env, encoding: 'latin1', stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 1 << 24 }, RUN_CAP, `audit ${name}`);
    const wall = Date.now() - t0;
    fd0Check(ledger);
    const lines = existsSync(ledger) ? readFileSync(ledger, 'latin1').split('\n').filter((l) => l !== '') : [];
    const pids = lines.map((l) => {
        const m = /^([1-9][0-9]*) (stall|kill|none|forge) (.+)$/.exec(l);
        if (m === null) throw new Error(`ledger ${ledger}: malformed line ${JSON.stringify(l)}`);
        return Number(m[1]);
    });
    const left = pids.filter((p) => {
        try { process.kill(p, 0); return true; } catch (e) { return e.code !== 'ESRCH'; }
    });
    const mruns = existsSync(srun) ? Number(readFileSync(srun, 'latin1').trim()) : 0;
    const hold = mode !== 'stall' ? null : { giveup: existsSync(giveup) ? readFileSync(giveup, 'latin1') : null,
        fired: existsSync(fired) ? readFileSync(fired, 'latin1').split('\n').filter((l) => l !== '') : [] };
    return { status: r.status, out: String(r.stdout), wall, lines, left, mruns, hold, reads: H.nameReads(ledger) };
}

// an empty ledger is named before any other check: a name the shim could not read, or no cat on the wanted file
function nkName(c) {
    if (c.lines.length > 0) return;
    const bad = H.unnamed(c.reads);
    assert.fail(`NK-NAME: the shim logged no drain cat: ${bad !== '' ? bad : 'every name was read, none matched'}; `
        + `reads=[${c.reads.join(' | ')}] rc=${c.status} mruns=${c.mruns}\n${c.out.slice(-2000)}`);
}

// a stall row's watchdog hold: no give-up (named, checked first), fired exactly once, for node run n
function held(c, n) {
    nkName(c);
    const why = `rc=${c.status} wall=${c.wall}ms ledger=[${c.lines.join(' | ')}]\n${c.out.slice(-2000)}`;
    assert.equal(c.hold.giveup, null, `NK-HOLD: the watchdog sleep shim gave up: ${c.hold.giveup}${why}`);
    assert.deepEqual(c.hold.fired, [String(n)], `NK-HOLD: the watchdog sleep shim fired for [${c.hold.fired}]\n${why}`);
}

// one row's reading: rc, the exact line once, last line, module runs, ledger shape, no ledger PID alive
function check(c, want) {
    nkName(c);
    const why = `rc=${c.status} wall=${c.wall}ms mruns=${c.mruns} ledger=[${c.lines.join(' | ')}] `
        + `reads=[${c.reads.join(' | ')}]\n`
        + c.out.slice(-3000);
    assert.equal(c.status, want.rc, why);
    if (want.line !== undefined) assert.equal(lineCount(c.out, want.line), 1, `want once: ${want.line}\n${why}`);
    assert.equal(lastLine(c.out), want.last, why);
    assert.equal(c.mruns, want.mruns, why);
    assert.equal(c.lines.length, 1, why);
    assert.ok(c.lines[0].endsWith(want.ledger), why);
    assert.equal(c.lines[0].split(' ')[1], want.mode, why);
    assert.deepEqual(c.left, [], `ledger PIDs alive after the run: ${c.left.join(' ')}`);
}

const LIVE = readFileSync(M.ROOT, 'latin1');

test('R1 bound: canary fd-1 drain cat stalls past --timeout 2 -> killed at the 2s bound, 0 module runs', () => {
    const c = audit('r1', LIVE, 2, 'stall', '/run.canary.out');
    held(c, 1);
    check(c, { rc: 2, line: L_R1, last: 'VERDICT NO-VERDICT', mruns: 0, ledger: '/run.canary.out', mode: 'stall' });
    assert.ok(c.wall >= 2000 && c.wall < STALL_S * 1000, `wall ${c.wall} ms: the watchdog, not the stall, ended it`);
});

test('R2 outside: canary fd-1 drain cat SIGKILLs itself -> killed outside the watchdog, 0 module runs, < 30 s', () => {
    const c = audit('r2', LIVE, 60, 'kill', '/run.canary.out');
    check(c, { rc: 2, line: L_R2, last: 'VERDICT NO-VERDICT', mruns: 0, ledger: '/run.canary.out', mode: 'kill' });
    assert.ok(c.wall < 30000, `wall ${c.wall} ms`);
});

test('R3 run chain: run 1 fd-3 drain cat stalls past --timeout 2 -> killed at the 2s bound in run 1, 1 run', () => {
    const c = audit('r3', LIVE, 2, 'stall', '/run.1.fd3');
    held(c, 2);
    check(c, { rc: 2, line: L_R3, last: 'VERDICT NO-VERDICT', mruns: 1, ledger: '/run.1.fd3', mode: 'stall' });
});

test('R4 control: the shim on the canary fd-1 cat, no stall / no kill -> rc 0, VERDICT CLEAN, 2 module runs', () => {
    const c = audit('r4', LIVE, 60, 'none', '/run.canary.out');
    check(c, { rc: 0, last: 'VERDICT CLEAN', mruns: 2, ledger: '/run.canary.out', mode: 'none' });
    assert.ok(!c.out.includes('drain cat exit'), c.out.slice(-2000));
});

// R5: the pre-fix root from git at a reachable pinned commit (never the live tree)
const GIT_ENV = { ...process.env };
for (const k of Object.keys(GIT_ENV)) if (k.startsWith('GIT_')) delete GIT_ENV[k];
for (const k of ['EDITOR', 'VISUAL', 'NODE', 'NODE_OPTIONS']) delete GIT_ENV[k];
GIT_ENV.GIT_CONFIG_GLOBAL = '/dev/null';
GIT_ENV.GIT_CONFIG_NOSYSTEM = '1';
GIT_ENV.NODE_V8_COVERAGE = undefined;
const g = capSync('git', ['-C', M.PKG, 'show', `${OLD_SHA}:import-audit.sh`], { env: GIT_ENV, encoding: 'latin1',
    stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 24 }, 60000, `git show ${OLD_SHA}:import-audit.sh`);
const OLD = g.status === 0 ? String(g.stdout) : null;
const HAVE_OLD = OLD !== null && OLD.length > 0 ? true
    : `git show ${OLD_SHA}:import-audit.sh unavailable (rc ${g.status}): history pin not reachable here`;

test(`R5 parity + revert: the ${OLD_SHA} root reads the old R1 / R2 / R3 text, fails the new pins`,
    { skip: histSkip(HAVE_OLD) }, () => {
        assert.equal(HAVE_OLD, true, `${HAVE_OLD} (CI_STRICT: an unreachable pin is a failure)`);
        assert.ok(OLD !== LIVE, 'the pinned old root equals the live root: nothing to revert-check');
        assert.ok(!OLD.includes('killed outside the watchdog'), 'the old root already names the kill');
        const a = audit('r5-bound', OLD, 2, 'stall', '/run.canary.out');
        held(a, 1);
        check(a, { rc: 2, line: L_CAN_OLD, last: 'VERDICT NO-VERDICT',
            mruns: 0, ledger: '/run.canary.out', mode: 'stall' });
        assert.equal(lineCount(a.out, L_R1), 0, 'the old root printed the new R1 line');
        const b = audit('r5-outside', OLD, 60, 'kill', '/run.canary.out');
        check(b, { rc: 2, line: L_CAN_OLD, last: 'VERDICT NO-VERDICT',
            mruns: 0, ledger: '/run.canary.out', mode: 'kill' });
        assert.equal(lineCount(b.out, L_R2), 0, 'the old root printed the new R2 line');
        const r = audit('r5-run', OLD, 2, 'stall', '/run.1.fd3');
        held(r, 2);
        check(r, { rc: 2, line: L_R3_OLD, last: 'VERDICT NO-VERDICT', mruns: 1, ledger: '/run.1.fd3', mode: 'stall' });
        assert.equal(lineCount(r.out, L_R3), 0, 'the old root printed the new R3 line');
    });

const L_R6 = '  NO-VERDICT -- protector liveness canary failed (fd 1/3 held open by a descendant '
    + '(drain cat exit 143/0, killed outside the watchdog))';
test('R6 forged tflag + SIGTERM after node exit: a non-137 signal death is never the bound', () => {
    const c = audit('r6', LIVE, 60, 'forge', '/run.canary.out');
    check(c, { rc: 2, line: L_R6, last: 'VERDICT NO-VERDICT',
        mruns: 0, ledger: '/run.canary.out', mode: 'forge' });
});

// R7: R4 with both name sources dead (no /proc link, an lsof that exits 1): the tool's reading is R4's (rc 0, CLEAN,
// 2 runs) and the ledger is empty, the exact shape of the ia-census red; the row must fail, and say why
test('R7 must-fail control: R4 with a shim that cannot read its fd-1 name -> fails NK-NAME, name unread', () => {
    const c = audit('r7', LIVE, 60, 'none', '/run.canary.out', { proc: '/nonexistent/fd/1', lsof: '/usr/bin/false' });
    assert.deepEqual([c.status, lastLine(c.out), c.mruns, c.lines], [0, 'VERDICT CLEAN', 2, []], c.out.slice(-2000));
    assert.equal(c.reads.length, 6, `3 runs x 2 drain cats, reads=[${c.reads.join(' | ')}]`);
    assert.throws(() => check(c, { rc: 0, last: 'VERDICT CLEAN', mruns: 2, ledger: '/run.canary.out', mode: 'none' }),
        { name: 'AssertionError', message: /^NK-NAME: .*: fd-1 name unread in 6 of 6 shim reads \[[0-9]+ lsof 1 / });
});

// R8: R4 with a shim whose every stdin reading is wrong (one such reading fits the CI 49229389997 R7 red: 5 name reads, want 6)
test('R8 must-fail control: R4 with a shim that cannot tell its stdin is a FIFO -> FD0-UNREAD, a line for each of the 6 drain cats', () => {
    // 7: with the path forced, the stub node's own cat (its run counter, read once, in run 2) cannot tell either
    let e = null;
    try { audit('r8', LIVE, 60, 'none', '/run.canary.out', { fd0: '/nonexistent/fd/0' }); } catch (x) { e = x; }
    assert.match(String(e && e.message), /^FD0-UNREAD: 7 cat shim\(s\) .* \[([1-9][0-9]* unread( \| |\])){7}/);
    assert.ok(!existsSync(join(TOP, 'r8', 'ledger')), 'the shim acted on a stdin it could not read');
    assert.equal(readFileSync(join(TOP, 'r8', 'srun'), 'latin1').trim(), '2', 'the audit itself ran both module runs');
});

// FD rows (LEDGER #250): fdKindSh (test/fd-kind.mjs), the stdin / stdout kind read of every cat shim here, in b7stall and in cli, and of
// the fake nodes of audit-g1 / g2 / g5. macOS can misread /dev/fd/<n> while another process reads the same number; the rows need no race:
// a bash function named `[` gives the wrong answers.
const FD_DIR = join(TOP, 'fdkind');
mkdirSync(FD_DIR);
capSync('mkfifo', [join(FD_DIR, 'p')], { stdio: 'ignore' }, 30000, 'mkfifo fdkind');
writeFileSync(join(FD_DIR, 'f'), 'x\n');
// `head` + the fragment for fd `fd` in shell `sh`, with the redirection `redir` -> "<kind> <readings>"
function fdKind(fd, redir, { sh = '/bin/bash', head = '', path } = {}) {
    const text = [head, ...fdKindSh(fd, { path }), 'echo "$fk_k $fk_i" >&2'].join('\n');
    const r = capSync('/bin/bash', ['-c', `cd "$1" && exec ${sh} -c "$2" ${redir}`, 'fd', FD_DIR, text],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }, 30000, `fdKind ${sh} ${redir}`);
    assert.equal(r.status, 0, `rc ${r.status}: ${r.stderr}`);
    return r.stderr.trim();
}
// the first `k` file-type tests answer false; with `sock`, `-S` answers true as long as they do (a file read as 10 | 04 = 14)
const fdWrong = (k, sock = false) => 'fk_w=0\nfunction [ { case "$1" in -[pfcdSb]) fk_w=$((fk_w + 1)); '
    + `if (( fk_w <= ${k} )); then ${sock ? '[[ "$1" == -S ]]; return $?' : 'return 1'}; fi ;; esac; builtin [ "$@"; }`;
// kind + a lower bound on the readings: on macOS a real misreading can add one (an exact count would flake on the race itself)
const fdFrom = (got, kind, n) => {
    const [k, i] = got.split(' ');
    assert.ok(k === kind && Number(i) >= n, `got "${got}", want ${kind} after >= ${n} readings`);
};
test('FD1 fdKindSh in sh and bash: a FIFO, a pipe, a file, /dev/null, a directory, a closed fd and a socket are each named', () => {
    for (const sh of ['/bin/sh', '/bin/bash']) {
        for (const [fd, redir, want] of [[0, '<>p', 'pipe'], [0, '<f', 'file'], [0, '</dev/null', 'chr'], [0, '<.', 'dir'],
            [0, '<&-', 'closed'], [1, '>o', 'file'], [1, '>/dev/null', 'chr'], [1, '1<>p', 'pipe'], [1, '>&-', 'closed'], [1, '', 'other']]) {
            assert.equal(fdKind(fd, redir, { sh }).split(' ')[0], want, `${sh} fd ${fd} ${redir}`);
        }
    }
});
test('FD2 fdKindSh: 60 wrong readings in a row are read again (FIFO -> pipe, file -> file, also when it reads as a socket)', () => {
    fdFrom(fdKind(0, '<>p', { head: fdWrong(360) }), 'pipe', 61);
    fdFrom(fdKind(0, '<f', { head: fdWrong(360) }), 'file', 61);
    fdFrom(fdKind(0, '<f', { head: fdWrong(150, true) }), 'file', 31);
});
test('FD3 control: the one-shot `[ -p ]` takes one wrong reading of a FIFO as "not a pipe"; fdKindSh with no answer at all says unread', () => {
    const old = capSync('/bin/bash', ['-c', `cd "$1" && exec /bin/bash -c "$2" <>p`, 'fd', FD_DIR,
        `${fdWrong(1)}\nif [ -p /dev/fd/0 ]; then echo pipe; else echo not; fi`],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }, 30000, 'FD3 one-shot');
    assert.equal(old.stdout, 'not\n', old.stderr);
    fdFrom(fdKind(0, '<>p', { head: fdWrong(1) }), 'pipe', 2);
    assert.equal(fdKind(0, '<>p', { head: fdWrong(6000) }), 'unread 1000');
    assert.equal(fdKind(0, '<>p', { path: '/nonexistent/fd/0' }), 'unread 1000');
});
