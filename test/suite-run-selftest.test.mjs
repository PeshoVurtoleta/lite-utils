// test/suite-run-selftest.test.mjs -- lanes r4 lane S, B2: the node:test gate of `suite-run.sh --self-test`
// (the runner's own canned checks over fake tools).
// Contract (PLAN-G1 B2): lines `ok <ID> ...` / `FAIL <ID> ...: <got>` + `  want: <want>`; last line
// `self-test: <N> check(s) ok` (exit 0) or `self-test: <F> check(s) FAILED (<N> ok)` (exit 1); one private
// sr-st.* dir under TMPDIR, removed at exit; the self-test never starts node.
// The row count is NOT pinned (G2 adds rows): the summary N must equal the number of `ok ` lines.
//   ST1  two runs in ONE private TMPDIR pass (exit 0, every line `ok `, summary N = ok-line count), leave 0 entries;
//        PATH starts with a fake `node` (ledger + exit 97) and NODE names it: the ledger must not exist afterwards.
//   ST2  teeth: a root copy with ONE exact-once edit of the verdict map
//          from  SAME) x=0 ;; DIFF) x=1 ;; NO-VERDICT) x=2 ;;
//          to    ZERO) x=0 ;; SAME) x=0 ;; DIFF) x=1 ;; NO-VERDICT) x=2 ;;
//        (the runner then accepts VERDICT ZERO): exit 1, a `FAIL C15` line (the ZERO conformance row), 0 entries left.
//   ST3  `--self-test` takes no other argument: four argument shapes each rc 2, stdout empty, stderr exactly
//        2 lines (`suite-run: ...`, `VERDICT NO-VERDICT`), and no self-test dir made.
//   SR-CI1 (sr-150-ci unit B, ruling Q-SR150CI-J04): J04's reap of what a SIGKILLed runner left must not let one
//        ledger process act on the death of a sibling. A POSIX sh `ps` shim first on PATH widens the race window at
//        the one point it exists: while J04's st_reap examines the watchdog subshell W (pids.k present, fd9.led holds
//        the `sleep 8` and `sleep 300` lines, the real `ps -o command=` of the pid names suite-run) the shim logs
//        `reap-wait` and holds that ps call until an EVENT: W ran on (its own `sleep 3` reached the shim in the
//        runner tree: `ran-on` + srci.s3, logged `s3`), or W or a child of W is stopped (`stopped` /
//        `child-stopped`); 10 s without either logs `bound`. NEW (the LIVE root): exit 0, `self-test: 138 check(s)
//        ok`, >= 1 reap-wait, 0 ran-on, 0 bound. Teeth: the fd5e719 root from git history (sha256 prefix pinned;
//        CI=true fails a missing history, locally it is a skip with the reason) under the same shim: >= 1 ran-on.
//        Race 2 of the ruling (kill -0 answers for a zombie that a loaded host reaps late) has NO deterministic gate
//        here: st_live's stat check is REPORTED by CI only (Q-SR150CI-J04).
//   SR-CI2 (sr-j04 unit T, ruling Q-SRJ04-FIX): the `--timeout` rows (P01-P03, S12) tolerate a 1.5 s stall before the
//        fake tool is ready. A POSIX sh `ps` shim first on PATH holds (1.5 s, absolute sleep, logs `held`) the one
//        `ps -o pgid= -p <pid>` call whose TMPDIR is under a `*/rtmp/*` path and whose pid is a deopt-diff.sh fake.
//        NEW (the LIVE root): exit 0, `self-test: 138 check(s) ok`, >= 4 `held`. Teeth: the 7219bde root from git
//        history (sha256 prefix 1f36d5d0 pinned; CI=true fails a missing history, locally a skip with the reason):
//        exit 1, the FAIL ids include P01, P02, P03 and every FAIL id is one of P01, P02, P03, S12.
//   T1 (sr-j04): ST1, ST2, SR-CI1 (both legs) and SR-CI2 put `fails(stdout)` (every FAIL line + its `  want: ` line)
//        at the TOP of every assertion message, ahead of msg()'s 4000-char tails.
// The 14 B2 mutants of PLAN-G1 TASK 8 live in the lane evidence (not in npm test).
// Spawns only via capSync (spawn-cap.mjs; S5 census).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, chmodSync, realpathSync, readdirSync,
    accessSync, constants as FS } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = dirname(dirname(fileURLToPath(import.meta.url)));
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const BASH = '/bin/bash';
const ROOT = process.env.SUITE_RUN_ROOT || join(PKG, 'suite-run.sh');
const ST_CAP = 300000;
const ARG_CAP = 30000;
// the ZERO conformance row ("X5 (D-5) VERDICT ZERO -> nonconforming"), read from a live mutant run
const ZERO_ID = 'C15';

function cleanEnv(extra = {}) {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_')) delete e[k];
    for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS',
        'NODE_TEST_CONTEXT', 'EDITOR',
        'VISUAL', 'TMPDIR', 'OUTDIR', 'ME', 'OUT_NAMES', 'POSIXLY_CORRECT', 'SHELLOPTS', 'BASH_ENV', 'ENV', 'CDPATH',
        'SUITE_RUN_ROOT']) delete e[k];
    e.NODE_V8_COVERAGE = undefined;   // node re-adds a deleted NODE_V8_COVERAGE (memory b43): set it undefined
    return { ...e, ...extra };
}
const msg = (r) => `rc=${r.status}\n--- stdout\n${String(r.stdout).slice(-4000)}`
    + `\n--- stderr\n${String(r.stderr).slice(-4000)}`;

let TOP = null, seq = 0;
function mk(name) {
    if (TOP === null) TOP = realpathSync(mkdtempSync(join(tmpdir(), 'srst-')));
    const d = join(TOP, `${name}-${++seq}`); mkdirSync(d, { recursive: true }); return d;
}
after(() => { if (TOP !== null) rmSync(TOP, { recursive: true, force: true }); });

function editOnce(text, from, to, what) {
    const n = text.split(from).length - 1;
    assert.equal(n, 1, `${what}: the anchor ${JSON.stringify(from)} matched ${n} times (want 1)`);
    const out = text.replace(from, () => to);
    assert.notEqual(out, text, `${what}: the edit changed nothing`);
    return out;
}

// a fake node first on PATH and in NODE: records any start in a ledger, exits 97
function fakeNode() {
    const d = mk('fakenode');
    const ledger = join(d, 'ledger.txt');
    const bin = join(d, 'node');
    writeFileSync(bin, `#!/bin/sh\necho "started $*" >> '${ledger}'\nexit 97\n`);
    chmodSync(bin, 0o755);
    return { d, bin, ledger };
}
function runRoot(root, args, tmp, fake, cap, what) {
    const cwd = mk('cwd');
    const env = cleanEnv({ PWD: cwd, TMPDIR: tmp });
    if (fake) { env.PATH = fake.d + delimiter + (process.env.PATH || ''); env.NODE = fake.bin; }
    return capSync(BASH, [root, ...args], { cwd, env, encoding: 'utf8', maxBuffer: 1 << 26 }, cap, what);
}
// every FAIL line of a self-test stdout and the `  want: ` line right after it (T1: the next red names its check)
function fails(out) {
    const L = lines(out), o = [];
    for (let i = 0; i < L.length; i++) {
        if (!L[i].startsWith('FAIL ')) continue;
        o.push(L[i]);
        if (i + 1 < L.length && L[i + 1].startsWith('  want: ')) o.push(L[i + 1]);
    }
    return o.length ? `FAILS:\n${o.join('\n')}\n` : '';
}
const lines = (s) => String(s).split('\n').filter((l, i, a) => !(i === a.length - 1 && l === ''));
const entries = (tmp) => readdirSync(tmp).sort();

test('ST1 --self-test passes twice in one private TMPDIR: all lines ok, summary = ok count, 0 left, no node',
    { skip }, () => {
    const tmp = mk('tmp');
    const fake = fakeNode();
    for (let k = 1; k <= 2; k++) {
        const r = runRoot(ROOT, ['--self-test'], tmp, fake, ST_CAP, `suite-run --self-test run ${k}`);
        assert.equal(r.status, 0, `${fails(r.stdout)}run ${k}\n${msg(r)}`);
        const L = lines(r.stdout);
        assert.ok(L.length >= 2, `${fails(r.stdout)}run ${k}: too few lines\n${msg(r)}`);
        const m = /^self-test: ([0-9]+) check\(s\) ok$/.exec(L[L.length - 1]);
        assert.ok(m, `${fails(r.stdout)}run ${k}: last line is not the ok summary\n${msg(r)}`);
        const body = L.slice(0, -1);
        assert.ok(body.every((l) => l.startsWith('ok ')), `${fails(r.stdout)}run ${k}: a non-ok line\n${msg(r)}`);
        assert.ok(!/^FAIL /m.test(r.stdout), `${fails(r.stdout)}run ${k}: a FAIL line\n${msg(r)}`);
        assert.equal(Number(m[1]), body.length, `run ${k}: summary count != number of ok lines`);
        assert.deepEqual(entries(tmp), [], `after run ${k}: entries left in the private TMPDIR`);
        assert.equal(existsSync(fake.ledger), false, `run ${k}: the self-test started node: ${
            existsSync(fake.ledger) ? readFileSync(fake.ledger, 'utf8') : ''}`);
    }
});

test('ST2 teeth: a root copy that accepts VERDICT ZERO fails the ZERO conformance row (C15), exit 1, 0 entries left',
    { skip }, () => {
    const p = join(mk('mut'), 'suite-run.sh');
    writeFileSync(p, editOnce(readFileSync(ROOT, 'latin1'), 'SAME) x=0 ;; DIFF) x=1 ;; NO-VERDICT) x=2 ;;',
        'ZERO) x=0 ;; SAME) x=0 ;; DIFF) x=1 ;; NO-VERDICT) x=2 ;;', 'ST2 mutant'), 'latin1');
    chmodSync(p, 0o755);
    const tmp = mk('muttmp');
    const r = runRoot(p, ['--self-test'], tmp, null, ST_CAP, 'suite-run --self-test (ST2 mutant)');
    assert.equal(r.status, 1, fails(r.stdout) + msg(r));
    const L = lines(r.stdout);
    assert.match(L[L.length - 1], /^self-test: [0-9]+ check\(s\) FAILED \([0-9]+ ok\)$/, fails(r.stdout) + msg(r));
    const fl = L.filter((l) => l.startsWith('FAIL '));
    assert.ok(fl.length >= 1, `${fails(r.stdout)}no FAIL line\n${msg(r)}`);
    assert.ok(fl.some((l) => l.startsWith(`FAIL ${ZERO_ID} `)), `${fails(r.stdout)}no FAIL ${ZERO_ID} line\n${msg(r)}`);
    assert.deepEqual(entries(tmp), [], 'entries left in the private TMPDIR');
});

test('ST3 --self-test takes no other argument: four shapes each rc 2, empty stdout, 2 stderr lines, no self-test dir',
    { skip }, () => {
    const shapes = [['--self-test', 'x'], ['x', '--self-test'], ['--self-test', '--timeout=3'], ['--self-test=1']];
    for (const args of shapes) {
        const tmp = mk('tmp');
        const r = runRoot(ROOT, args, tmp, null, ARG_CAP, `suite-run ${args.join(' ')}`);
        const what = `${JSON.stringify(args)}\n${msg(r)}`;
        assert.equal(r.status, 2, what);
        assert.equal(r.stdout, '', what);
        const E = lines(r.stderr);
        assert.equal(E.length, 2, what);
        assert.match(E[0], /^suite-run: /, what);
        assert.equal(E[1], 'VERDICT NO-VERDICT', what);
        assert.deepEqual(entries(tmp), [], `${JSON.stringify(args)}: entries left in the private TMPDIR`);
    }
});

// ---- SR-CI1 (J04 reap races) ------------------------------------------------------------------------------------
const OLD_COMMIT = 'fd5e719';
const OLD_SHA_PREFIX = '42e3d93f';
const CI_STRICT = process.env.CI === 'true';
const SRCI_CAP = 300000;
const oldShow = skip ? null : capSync('git', ['-C', PKG, 'show', `${OLD_COMMIT}:suite-run.sh`],
    { env: cleanEnv(), maxBuffer: 1 << 26 }, 30000, `git show ${OLD_COMMIT}:suite-run.sh`);
const haveOld = oldShow !== null && oldShow.status === 0
    ? true : `no git history with ${OLD_COMMIT}:suite-run.sh: the teeth leg not checked, never passed`;
// the first executable <name> on an absolute PATH entry, resolved when the shim is written
function which(name) {
    for (const d of (process.env.PATH || '').split(delimiter)) {
        if (!d.startsWith('/')) continue;
        const p = join(d, name);
        try { accessSync(p, FS.X_OK); return p; } catch { /* next entry */ }
    }
    return null;
}
// the ps shim of SR-CI1 (header): runner-tree context = TMPDIR ends in /rtmp; any other context reacts to a -p query
function psShim(ps, sl) {
    return [
        '#!/bin/sh',
        `R='${ps}'; Z='${sl}'`,
        'case "${TMPDIR-}" in',
        '  */rtmp)',
        '    S=${TMPDIR%/rtmp}',
        '    if [ -f "$S/pids.k" ] && grep -q \'^sleep 8: \' "$S/fd9.led" 2>/dev/null &&',
        '        grep -q \'^sleep 300: \' "$S/fd9.led" 2>/dev/null; then',
        '      echo ran-on >>"$SRCI_LOG"; : >"$S/srci.s3"',
        '    fi ;;',
        '  *)',
        '    q=""; x=""',
        '    for a in "$@"; do [ "$x" != -p ] || q=$a; x=$a; done',
        '    if [ -n "$q" ]; then',
        '      for k in "${TMPDIR:-/tmp}"/*/pids.k; do',
        '        [ -f "$k" ] || continue',
        '        S=${k%/pids.k}',
        '        grep -q \'^sleep 8: \' "$S/fd9.led" 2>/dev/null && grep -q \'^sleep 300: \' "$S/fd9.led" 2>/dev/null ||',
        '          continue',
        '        case $("$R" -o command= -p "$q" 2>/dev/null) in *suite-run*) ;; *) continue ;; esac',
        '        echo reap-wait >>"$SRCI_LOG"; n=0',
        '        while :; do',
        '          if [ -f "$S/srci.s3" ]; then echo s3 >>"$SRCI_LOG"; break; fi',
        '          case $("$R" -o stat= -p "$q" 2>/dev/null | tr -d \' \') in T*) echo stopped >>"$SRCI_LOG"; break ;; esac',
        '          if "$R" -A -o ppid= -o stat= 2>/dev/null | awk -v p="$q" \'$1 == p && $2 ~ /^T/ { f = 1 } END { exit !f }\'',
        '          then echo child-stopped >>"$SRCI_LOG"; break; fi',
        '          if [ "$n" -ge 100 ]; then echo bound >>"$SRCI_LOG"; break; fi',
        '          "$Z" 0.1; n=$((n + 1))',
        '        done',
        '        break',
        '      done',
        '    fi ;;',
        'esac',
        'exec "$R" "$@"',
        '',
    ].join('\n');
}
function srciRun(root, what) {
    const ps = which('ps'), sl = which('sleep');
    assert.ok(ps !== null && sl !== null, `no absolute ps / sleep on PATH (ps ${ps}, sleep ${sl})`);
    const d = mk('srci');
    assert.ok(!/suite-run|'/.test(d + ps + sl), `a path names suite-run or holds a quote: ${d} ${ps} ${sl}`);
    const shim = join(d, 'shim'), tmp = join(d, 'tmp'), log = join(d, 'srci.log'), cwd = mk('cwd');
    mkdirSync(shim); mkdirSync(tmp);
    writeFileSync(join(shim, 'ps'), psShim(ps, sl)); chmodSync(join(shim, 'ps'), 0o755);
    const env = cleanEnv({ PWD: cwd, TMPDIR: tmp, SRCI_LOG: log, PATH: shim + delimiter + (process.env.PATH || '') });
    const r = capSync(BASH, [root, '--self-test'], { cwd, env, encoding: 'utf8', maxBuffer: 1 << 26 }, SRCI_CAP, what);
    const L = existsSync(log) ? lines(readFileSync(log, 'utf8')) : [];
    return { r, L, n: (w) => L.filter((l) => l === w).length, pic: `${fails(r.stdout)}SRCI_LOG: ${JSON.stringify(L)}\n${msg(r)}` };
}

test('SR-CI1 J04 reap: no ledger process runs on after a sibling is killed (PATH ps shim)', { skip }, (t) => {
    const a = srciRun(ROOT, 'suite-run --self-test (SR-CI1 NEW, ps shim)');
    assert.equal(a.r.status, 0, a.pic);
    const L = lines(a.r.stdout);
    assert.equal(L[L.length - 1], 'self-test: 138 check(s) ok', a.pic);
    assert.ok(a.n('reap-wait') >= 1, `NEW: the shim never held a ps call on the watchdog subshell\n${a.pic}`);
    assert.equal(a.n('ran-on'), 0, `NEW: a ledger process ran on after a sibling was killed\n${a.pic}`);
    assert.equal(a.n('bound'), 0, `NEW: a held ps call ended by its 10 s bound, not by an event\n${a.pic}`);
    t.diagnostic(`SR-CI1 NEW SRCI_LOG: ${JSON.stringify(a.L)}`);
    // teeth: the fd5e719 root (st_reap KILLs in ledger order) under the same shim
    if (haveOld !== true) {
        if (CI_STRICT) assert.fail(`${haveOld} (CI=true: a history row fails, never skips)`);
        t.skip(haveOld);
        return;
    }
    const sha = createHash('sha256').update(oldShow.stdout).digest('hex');
    assert.ok(sha.startsWith(OLD_SHA_PREFIX), `${OLD_COMMIT}:suite-run.sh is sha256 ${sha}, want a prefix of ${OLD_SHA_PREFIX}`);
    const old = join(mk('old'), 'suite-run.sh');
    writeFileSync(old, oldShow.stdout); chmodSync(old, 0o755);
    const o = srciRun(old, `suite-run --self-test (SR-CI1 teeth, ${OLD_COMMIT}, ps shim)`);
    t.diagnostic(`SR-CI1 ${OLD_COMMIT} SRCI_LOG: ${JSON.stringify(o.L)}`);
    assert.ok(o.n('ran-on') >= 1, `${OLD_COMMIT}: no ran-on (the watchdog did not run on after its sleep was killed)\n${o.pic}`);
});

// ---- SR-CI2 (the --timeout rows tolerate a stall before the fake is ready) --------------------------------------
const SLOW_COMMIT = '7219bde';
const SLOW_SHA_PREFIX = '1f36d5d0';
const slowShow = skip ? null : capSync('git', ['-C', PKG, 'show', `${SLOW_COMMIT}:suite-run.sh`],
    { env: cleanEnv(), maxBuffer: 1 << 26 }, 30000, `git show ${SLOW_COMMIT}:suite-run.sh`);
const haveSlow = slowShow !== null && slowShow.status === 0
    ? true : `no git history with ${SLOW_COMMIT}:suite-run.sh: the teeth leg not checked, never passed`;
// the ps shim of SR-CI2 (header): a `-o pgid= -p <pid>` call whose TMPDIR is under */rtmp/* (the fake tool's WORK/tmp.<i>
// inside the runner's rtmp; the plain */rtmp value is the runner itself, never held) for a deopt-diff.sh pid is held 1.5 s
function slowShim(ps, sl) {
    return [
        '#!/bin/sh',
        `R='${ps}'; Z='${sl}'`,
        'case "${TMPDIR-}" in',
        '  */rtmp/*)',
        '    q=""; x=""; g=""',
        '    for a in "$@"; do [ "$x" != -p ] || q=$a; [ "$a" != pgid= ] || g=1; x=$a; done',
        '    if [ -n "$q" ] && [ -n "$g" ]; then',
        '      case $("$R" -o command= -p "$q" 2>/dev/null) in',
        '        *deopt-diff.sh*) echo held >>"$SRCI_LOG"; "$Z" 1.5 ;;',
        '      esac',
        '    fi ;;',
        'esac',
        'exec "$R" "$@"',
        '',
    ].join('\n');
}
function slowRun(root, what) {
    const ps = which('ps'), sl = which('sleep');
    assert.ok(ps !== null && sl !== null, `no absolute ps / sleep on PATH (ps ${ps}, sleep ${sl})`);
    const d = mk('srci2');
    assert.ok(!/suite-run|'/.test(d + ps + sl), `a path names suite-run or holds a quote: ${d} ${ps} ${sl}`);
    const shim = join(d, 'shim'), tmp = join(d, 'tmp'), log = join(d, 'srci2.log'), cwd = mk('cwd');
    mkdirSync(shim); mkdirSync(tmp);
    writeFileSync(join(shim, 'ps'), slowShim(ps, sl)); chmodSync(join(shim, 'ps'), 0o755);
    const env = cleanEnv({ PWD: cwd, TMPDIR: tmp, SRCI_LOG: log, PATH: shim + delimiter + (process.env.PATH || '') });
    const r = capSync(BASH, [root, '--self-test'], { cwd, env, encoding: 'utf8', maxBuffer: 1 << 26 }, SRCI_CAP, what);
    const L = existsSync(log) ? lines(readFileSync(log, 'utf8')) : [];
    return { r, L, n: (w) => L.filter((l) => l === w).length, pic: `${fails(r.stdout)}SRCI_LOG: ${JSON.stringify(L)}\n${msg(r)}` };
}

test('SR-CI2 the --timeout rows tolerate a 1.5 s stall before the fake is ready (PATH ps shim)', { skip }, (t) => {
    const a = slowRun(ROOT, 'suite-run --self-test (SR-CI2 NEW, ps shim)');
    assert.equal(a.r.status, 0, a.pic);
    const L = lines(a.r.stdout);
    assert.equal(L[L.length - 1], 'self-test: 138 check(s) ok', a.pic);
    assert.ok(a.n('held') >= 4, `NEW: the shim held ${a.n('held')} fake ps call(s), want >= 4 (P01-P03 + S12)\n${a.pic}`);
    t.diagnostic(`SR-CI2 NEW SRCI_LOG: ${JSON.stringify(a.L)}`);
    // teeth: the 7219bde root (--timeout 1, the fake sets its trap late) under the same shim
    if (haveSlow !== true) {
        if (CI_STRICT) assert.fail(`${haveSlow} (CI=true: a history row fails, never skips)`);
        t.skip(haveSlow);
        return;
    }
    const sha = createHash('sha256').update(slowShow.stdout).digest('hex');
    assert.ok(sha.startsWith(SLOW_SHA_PREFIX), `${SLOW_COMMIT}:suite-run.sh is sha256 ${sha}, want a prefix of ${SLOW_SHA_PREFIX}`);
    const old = join(mk('slow'), 'suite-run.sh');
    writeFileSync(old, slowShow.stdout); chmodSync(old, 0o755);
    const o = slowRun(old, `suite-run --self-test (SR-CI2 teeth, ${SLOW_COMMIT}, ps shim)`);
    t.diagnostic(`SR-CI2 ${SLOW_COMMIT} SRCI_LOG: ${JSON.stringify(o.L)}`);
    assert.equal(o.r.status, 1, `${SLOW_COMMIT}: want exit 1 under the stall\n${o.pic}`);
    const ids = lines(o.r.stdout).filter((l) => l.startsWith('FAIL ')).map((l) => l.split(' ')[1]);
    for (const id of ['P01', 'P02', 'P03']) {
        assert.ok(ids.includes(id), `${SLOW_COMMIT}: no FAIL ${id} (ids ${JSON.stringify(ids)})\n${o.pic}`);
    }
    const bad = ids.filter((id) => !['P01', 'P02', 'P03', 'S12'].includes(id));
    assert.deepEqual(bad, [], `${SLOW_COMMIT}: FAIL ids outside P01 P02 P03 S12\n${o.pic}`);
});
