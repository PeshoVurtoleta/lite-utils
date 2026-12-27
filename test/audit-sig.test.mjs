// test/audit-sig.test.mjs -- b70 unit G-SIG-1 (helper batch B3) + b71 unit G-SIG-2 (helper batch B3): black-box rows for the SIGINT /
// SIGTERM / SIGHUP handling of all five roots (bytecode-budget bb, deopt-diff dd, ic-diff ic, allocation-diff ad,
// inlining-budget-diff ibd), from .handoff/PLAN-b67-gsig.md + PLAN-b70-gsig2.md ASSERTIONS and rulings Q-B67-STDIN, Q-B70-ADPIPE,
// never from what a root printed. TWO old twins per tool: `git show 465881b:<root>` (G-SIG-1's parent, no signal trap) and
// `git show 085c54d:<root>` (G-SIG-2's parent: the G-SIG-1 roots as committed, bb / ibd probe and ad run still inside $( )); each
// SKIPs when its commit is unreachable and FAILs under CI_STRICT (CI === 'true'). Every row has an old twin or a mutant that
// turns it red (law 6), or says it is a regression pin.
// Own fake node (bash, shebang /bin/bash): logs one line per call, answers --version / -p / --v8-options (tracked fixture). A
// DRIVER call (argv holds one of -e [bb base_list], --trace-deopt-verbose [dd], --log-ic [ic], --trace-turbo-inlining [ibd trace
// run], --trace-gc [ad]) is held ONCE (the first, an atomic mkdir) when `hold` exists; a PROBE call (HOLD=probe / STDIN_ON=probe:
// bb --print-bytecode with a filter other than `*`; ibd --print-bytecode without --trace-turbo-inlining) is held once when
// `holdprobe` exists. A held call writes its pid to <case>/pid, then `exec sleep N`, so the pid IS the sleeper (30 s for every live
// A1 row). The tool's stdout / stderr go to files (no pipe a surviving sleeper could hold open); the signal goes to the TOOL pid
// only (never the group); a final SIGKILL of the own detached group + the pid read from the fake's file runs in `finally` (law 10).
// Signal rows use async spawn only (law 8); every async child gets armCap + noTimeout first (law 1).
//   ROW A1   (G-SIG-1) per tool x SIGTERM / SIGINT / SIGHUP, the driver run held 30 s: status 2, signal null; `<tool>: interrupted
//            (SIG<X>)` exactly once over stdout + stderr; 0 `unexpected error`; exactly 1 `^VERDICT \S+$` line over both streams; the
//            driver pid is dead (ESRCH) at tool exit; the tool exits within 10 s of the signal (ia: within its --timeout + 5 s,
//            IA-CI20) (overrun = named failure). ONE oracle
//            function (a1Problems): empty live, non-empty on the old twin.
//   ROW A1o  OLD twin 465881b per tool (dd ic bb ibd) x signal fails the A1 oracle (no signal trap). ad is not here: its wait is A1o2.
//   ROW A1 G-SIG-2   the same oracle, per scenario x signal: ad (diff mode, run held 30 s), bb first probe (diff mode AND file mode),
//            ibd first bytecode probe. REPLACES the old ad "sleep 3 + 5 s" rows (ad exits within 10 s now, like the others).
//   ROW A1o2 OLD twin 085c54d, the four scenarios, hold 15 s, SIGTERM: each overruns the 10 s bound (the assertion names OVERRUN)
//   ROW A2   (G-SIG-1) retention, 3 cycles x 3 signals per tool, private TMPDIR per run: 0 entries in TMPDIR for bb dd ic ad; ibd (no
//            --out, private cwd): exactly 1 `inl-diff-*` dir and 0 `inlining-budget-diff.*`.
//   ROW A2 G-SIG-2   the same in the probe phase (bb probe diff + file, ibd probe). Teeth: a mutant dropping `rm -f -- "$BB_TMP"` from
//            bb's EXIT trap leaves exactly 1 bytecode-budget.*; a mutant dropping ibd's IBD_TMP trap leaves exactly 1
//            inlining-budget-diff.*. A2 pin: the 085c54d twin leaves 0 (its $( ) finishes and runs rm).
//   ROW A2o  the 465881b bb leaves exactly 1 entry (G-SIG-1 tooth)
//   ROW RMFAIL (ruling Q-B71-TRAPS, review r1 blocker 1) bb probe diff + ibd bytecode probe: the fake's first probe call replaces
//            its temp file (<prefix>.??????) with a DIRECTORY holding one file (so the EXIT trap's rm -f fails), writes its pid,
//            then kill -TERM $PPID (the tool) and exec sleep 5: rc 2, signal null, `<tool>: interrupted (SIGTERM)` once, 1 VERDICT
//            line over both streams. Red on the pre-fix trap (rm before set +e: the failing rm ends the trap with rc 1 and the
//            prologue's fail-closed EXIT trap never runs).
//   ROW A3   --out DIR: report.txt ends exactly `<tool>: interrupted (SIGTERM)\nVERDICT NO-VERDICT\n`, exactly 1 VERDICT line, all 5
//            tools; OLD twin 465881b per tool fails it
//   ROW A4   (G-SIG-1) a copy of the root with `sh -c "exit 2"` after the ANCHOR: rc 2, stderr exactly `<tool>: unexpected error (exit
//            2)\nVERDICT NO-VERDICT\n`, all 5; the same injection into the 465881b root gives EMPTY stderr (red twin)
//   ROW A5   `FINAL=1; kill -TERM $$; exit 1` after the ANCHOR: rc 1, no signal, no `interrupted` text; the 465881b injection ends by
//            the signal, never rc 1 (red twin)
//   ROW STDIN ruling Q-B67-STDIN: the fake copies its stdin to a file (stdin.bin: the first driver call; stdin2.bin: the first probe
//            call); each tool is spawned with known stdin bytes. The first driver run of dd ic ad ibd (trace run) and the first PROBE of
//            bb and ibd see exactly those bytes; bb's base_list -e call keeps 0 bytes (documented /dev/null). Per-site mutant (the
//            site line's ` <&0 &` -> ` &`, count-checked on the line text; ibd has two sites, trace and probe) reads 0 bytes, all
//            sites. Pins: the 085c54d ad run, bb probe and ibd probe read the bytes too (inherited inside $( )).
//   ROW A4 G-SIG-2   ad append fail-closed (`ulimit -f 32; trap '' XFSZ`, --zero --runs 3, no --out): rc 2, stdout has `  NO-VERDICT
//            -- driver: cannot read driver output in run 1 (append exited 1)`, TMPDIR empty. Teeth: the 085c54d twin and a mutant
//            without ad's 64 KiB append line both avoid that line (the fake writes no marker, so run 1 reads `unparseable`, rc 2 on every build).
//   ROW H    `-h` and `--help` give rc 2 with EMPTY stderr on all 5 (pin: the 465881b root gives the same); a mutant that drops
//            `DIED=1` from the `usage; DIED=1; exit 2` line prints `unexpected error` (teeth)
//   ROW RET  the mkdtemp top is removed in after(); the live `git status --porcelain` `??` set is unchanged
//   ROW T    (b72 CI-HANG, .handoff/PLAN-b72-cihang.md ASSERTION 5) a text gate, no spawn: 0 operand-less `wait` commands in
//            lib/prologue.sh + the 5 roots (whole comment lines skipped); the aed6684 twin (b72's parent) has exactly 6 (red
//            there); synthetic must-match 6 / must-not 0 lists pin the matcher.
//   ROW W    (b72 CI-HANG, ASSERTION 4) a signal between the driver's `&` and drv_wait: per root a copy with `kill -TERM $$; `
//            prefixed (after a wait for the held driver's pid file) to the drv_wait line of its first held run; armGroup cap
//            20000. Live: rc 2, signal null, interrupted once, 1 VERDICT, exit < 10 s, the held driver dead, the group gone, TMPDIR
//            0 (ibd: its 1 inl-diff-*). Twin aed6684: a named timeout whose ps dump names the held `sleep 30` (red). Also ROW PSUB
//            (bash >= 5), described at its rows.
// shape-diff (sd, 1.2.0 b108 X2-B2, PLAN-SD-X2 tasks 6-8 + Q-B103-SIGTEXT (a)): the 6th root joins ROW A1 and ROW A2 only (SIG_NAMES;
// NAMES stays 5: the 465881b / 085c54d / aed6684 / 65e500c twins have no sd root); its driver run is the fake's DRIVER call by
// --log-maps. Its teeth are private-copy mutants of the live root (exact-once): ROW A1o-sd (the main run's sig_arm re-arm dropped
// -> the signal is only noted: interrupted 0 times, the held driver alive at exit) and ROW A2o-sd (the EXIT trap's rm dropped ->
// exactly 1 shape-diff.* left). ROW MKSIG (Q-B105-MKSIG): a mktemp shim first on PATH sends INT / TERM / HUP to the tool while
// sd's temp-dir mktemp runs -> rc 2, interrupted once, 1 VERDICT, TMPDIR [], 0 driver runs; its tooth drops the noted signal's
// re-delivery (interrupted 0 times, 6 driver runs: a window witness). The hold line itself has no tooth (replaced by sig_arm the
// rows stay green on bash 3.2 and 5.3): for it the MKSIG rows are regression pins (Q-B108-MKSIG-TOOTH). ROW T and ROW TR scan
// shape-diff.sh too (0 spawns; TR live 8 -> 10 trap lines with rm), each with an in-memory sd mutant tooth.
// code-size-diff (csd, 1.3.0 csd-130 A13 (ii)): the 7th root joins ROW A1 and ROW A2 only, exactly as sd did (SIG_NAMES; NAMES
// stays 5: no csd root at the twin pins); its driver run is the fake's DRIVER call by --log-code, and the fake answers its
// provenance probe (`-p` with a process.arch expression) with one `v26.8.2 14.6.202.34-node.28 darwin-arm64` line. Its tooth is
// ROW A1o-csd (mutant M8, exact-once on a private copy of the live root: the `sig_arm` re-arm after the temp-dir mktemp -> `:`,
// so the noting traps stay: the signal is only noted). Through SIG_NAMES csd also joins ROW T (0 bare waits) and ROW TR (live
// 10 -> 12 trap lines with rm: its self-test and main-run traps, both `set +e` first).
// import-audit (ia, 1.4.0 ia-140 G2 B2, PLAN-G2-refusal T6): the 8th root joins ROW A1, A2, T and TR through
// SIG_NAMES (NAMES stays 5); its held driver run is the canary, the fake's DRIVER call by --trace-gc (TRACE_FLAGS),
// under the root's own _sig (the process-group kill of SPEC C-NOLIB). Teeth, exact-once on private copies of the live
// root: ROW A1o-ia (its _sig's final `die "interrupted (SIG$1)"` -> `:`: interrupted 0 times), ROW A2o-ia
// (ia_exit_chain's rm dropped: exactly 1 import-audit.* left in TMPDIR) and the in-memory ROW TR tooth ia. TR live
// 12 -> 13 (its one `trap "` line with rm, ia_exit_chain).
// heap-count-diff (hcd, the heap-count-diff minor): the 9th root joins ROW A1, A2, T and TR through SIG_NAMES
// (NAMES stays 5); its held driver run is the fake's DRIVER call by the VALUE of its --require
// (`<tmp>/heapcount.cjs`). hcd arms the shared trap once, in the prologue, with no noting hold around its temp-dir
// mktemp, so it has no ROW MKSIG. Teeth, exact-once on private copies of the live root: ROW A1o-hcd (_sig's two dying
// lines -> `:`: the driver is killed, then the run goes on, interrupted 0 times and nothing else wrong), ROW A2o-hcd
// (the main EXIT trap's rm dropped: exactly 1 heap-count-diff.* left in TMPDIR, the A1 oracle still empty) and the
// in-memory ROW TR tooth hcd. TR live 13 -> 15 (its self-test and main-run traps, both `set +e` first).
// ir-diff (ir, the ir-diff minor): the 10th root joins ROW A1, A2, T and TR through SIG_NAMES (NAMES stays 5); its held
// driver run is the fake's DRIVER call by --log-code (TRACE_FLAGS, in every driver run and in no probe call), and its
// provenance probe names process.arch, as csd's: the fake needs nothing new. ROW A1 ir first run reads the fake's call log:
// three probe calls, then the held call = run 1 of the before side, and no call after it. ir notes a signal while its
// temp-dir mktemp runs (IRD_SIG), so it joins ROW MKSIG (3 rows + the re-delivery tooth). Teeth, exact-once in the root
// outside its self_test() (which quotes tool text): ROW A1o-ir (the re-arm after mktemp -> `:`, as csd's M8), ROW A2o-ir
// (the main EXIT trap's rm of IRD_TMP dropped: exactly 1 ir-diff.* left in TMPDIR, the A1 oracle still empty) and the
// in-memory ROW TR tooth ir. TR live 15 -> 17 (its self-test and main-run traps, both `set +e` first).
// IA-CI20 (ruling Q-IA144-CI20 (a) + A26 Q-CI20-TWIN): ia's A1 limit is its own --timeout + 5 s (20000 ms at the default 15,
// read from the live root's `TIMEOUT=<n>` line, exactly once, 1..300, else this file throws at load); the other 9 tools keep
// 10000. An unserved signal ends at ia's --timeout watchdog, so a 10 s literal sat below the tool's own worst case (two macOS
// CI reds at 15017 / 15140 ms, rc 2, interrupted once). ROW CI20 limit pins the read (no spawn); ROW CI20 oracle: synthetic
// runs on a1Problems (ia 20001 ms -> OVERRUN limit 20000 ms, ia 20000 -> none, ic 10001 -> limit 10000 ms); ROW CI20 twin
// (must fail): a live-root mutant with `sleep 25` in ia's _sig after its FINAL guard -> the only problem is the OVERRUN,
// limit 20000 ms. A2-ia-20 prints how many of its 60 signals exited after 10 s (REPORTED, gates nothing).
// Per-child caps are explicit (capSync / armCap, 60 s, 45 s for the G-SIG-2 signal rows; no raw timeout key: spawn-cap.test.mjs S5).
// Private dirs under one mkdtemp top.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawn as spawnAsync } from 'node:child_process';
import { capSync, armCap, armGroup, noTimeout, psGroup } from './spawn-cap.mjs';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync, existsSync, chmodSync, realpathSync, openSync, closeSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = fileURLToPath(import.meta.url);
const PKG = join(dirname(HERE), '..');
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const BASH = existsSync('/bin/bash') ? '/bin/bash' : '/usr/bin/bash';
const OPTS_FIX = join(PKG, 'test', 'fixtures', 'v8flags', 'v8-options.v26.8.2.txt');
const OLD_SHA = '465881b';
const OLD2_SHA = '085c54d';   // G-SIG-2's parent: the G-SIG-1 roots as committed (probe / run still inside $( ))
const CI_STRICT = process.env.CI === 'true';
const SIGS = ['TERM', 'INT', 'HUP'];

function cleanEnv(extra = {}) {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_')) delete e[k];
    for (const k of ['NODE', 'NODE_OPTIONS', 'EDITOR', 'VISUAL', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'NODE_TEST_CONTEXT', 'TMPDIR', 'OUTDIR', 'ME', 'POSIXLY_CORRECT', 'SHELLOPTS', 'BASH_ENV', 'ENV', 'CDPATH', 'FINAL']) delete e[k];
    e.GIT_CONFIG_GLOBAL = '/dev/null';
    e.GIT_CONFIG_NOSYSTEM = '1';
    e.NODE_V8_COVERAGE = undefined;
    return { ...e, ...extra };
}
const spawn = (cmd, args, opts, what, cap = 60000) => capSync(cmd, args, { encoding: 'utf8', env: cleanEnv(), maxBuffer: 1 << 26, ...opts }, cap, what);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let TOP = null, seq = 0;
function mkTop() { if (TOP === null) TOP = realpathSync(mkdtempSync(join(tmpdir(), 'audit-sig-'))); return TOP; }
function mk(name) { const d = join(mkTop(), `${name}-${++seq}`); mkdirSync(d, { recursive: true }); return d; }
const untracked = () => spawn('git', ['status', '--porcelain'], { cwd: PKG }, 'git status --porcelain', 30000).stdout.split('\n').filter((l) => l.startsWith('?? ')).sort();
let GIT0 = null;
before(() => { mkTop(); GIT0 = untracked(); });
after(() => {
    const top = TOP;
    if (top !== null) rmSync(top, { recursive: true, force: true });
    TOP = null;
    assert.ok(top === null || !existsSync(top), `ROW RET: the mkdtemp top ${top} was not removed`);
    assert.deepEqual(untracked(), GIT0, 'ROW RET: the live repo gained / lost untracked entries');
});

const rd = (p) => readFileSync(p, 'utf8');
const ls = (d) => readdirSync(d).sort();
const msg = (r) => `rc=${r.status} sig=${r.signal}\n--- stdout\n${JSON.stringify(r.stdout)}\n--- stderr\n${JSON.stringify(r.stderr)}`;
function once(src, from, to, what) {   // an exact-once, count-checked edit
    const n = src.split(from).length - 1;
    assert.equal(n, 1, `${what}: anchor must match exactly once, matched ${n}`);
    return src.replace(from, () => to);
}

// ---- tools ----
const NAMES = ['bytecode-budget', 'deopt-diff', 'ic-diff', 'allocation-diff', 'inlining-budget-diff'];
const SHORT = { 'bytecode-budget': 'bb', 'deopt-diff': 'dd', 'ic-diff': 'ic', 'allocation-diff': 'ad', 'inlining-budget-diff': 'ibd', 'shape-diff': 'sd',
    'code-size-diff': 'csd', 'import-audit': 'ia', 'heap-count-diff': 'hcd', 'ir-diff': 'ir' };
// ROW A1 / A2 only (sd 1.2.0 b108, csd 1.3.0 csd-130 A13 (ii), ia 1.4.0 ia-140 G2 B2, hcd, ir): the twin rows stay NAMES
// (no sd / csd / ia / hcd / ir root at their pins)
const SIG_NAMES = [...NAMES, 'shape-diff', 'code-size-diff', 'import-audit', 'heap-count-diff', 'ir-diff'];
const HOLD = () => 30;   // the held driver run's sleep, seconds (G-SIG-2: ad is killed at once too, so 30 s for all five)
const LIVE = (t) => join(PKG, `${t}.sh`);
const toolArgs = (t, a, b) => {
    switch (t) {
        case 'bytecode-budget': return ['--diff', '--fn', 'add', a, b];
        case 'deopt-diff': return ['--fn', 'add', a, b];
        case 'ic-diff': return ['--fn', 'get', a, b];
        case 'allocation-diff': return [a, b];
        case 'shape-diff': return ['--fn', 'f', a, b];
        case 'code-size-diff': return ['--fn', 'f', a, b];
        case 'import-audit': return [a];   // one MODULE; its first driver run (the canary) is held
        case 'heap-count-diff': return ['--ctor', 'Foo', a, b];
        case 'ir-diff': return ['--fn', 'f', a, b];
        default: return ['--tiers', 'turbo', '--no-bytecode', '--fn', 'read.set', a, b];
    }
};
// Roster row (Q-G2B-ROSTER (a)): SIG_NAMES is a hand list, so a root it lacks would leave every other row here green.
// It must be, with the one named exclusion, exactly the .sh bin targets of package.json, read at run time. suite-run is
// left out on purpose: it runs the tools, not a driver, and its signal rows are in test/suite-run-audit.test.mjs.
test('ROSTER: SIG_NAMES + {suite-run} are exactly the .sh bin targets of package.json', () => {
    const bin = JSON.parse(readFileSync(join(PKG, 'package.json'), 'utf8')).bin;
    const bins = Object.values(bin).filter((f) => f.endsWith('.sh')).sort();
    const hand = [...SIG_NAMES, 'suite-run'].map((t) => `${t}.sh`).sort();
    const missing = bins.filter((f) => !hand.includes(f)), extra = hand.filter((f) => !bins.includes(f));
    assert.deepEqual(hand, bins, `SIG_NAMES: missing [${missing.join(' ')}], not a .sh bin target `
        + `[${extra.join(' ')}]; the list: ${hand.join(' ')}`);
});
const ANCHOR = 'export LC_ALL=C   # byte-wise sort / awk: stable multisets, emoji stripped as bytes\n';

// ---- the old twins ----
const haveSha = (sha) => (spawn('git', ['cat-file', '-e', `${sha}^{commit}`], { cwd: PKG }, 'git cat-file').status === 0 ? true : `commit ${sha} not available (shallow clone?)`);
const skipFor = (h) => skip || (h === true || CI_STRICT ? false : h);
const OLDSKIP = skipFor(haveSha(OLD_SHA));
const OLD2SKIP = skipFor(haveSha(OLD2_SHA));
const OLD = {};
function oldRoot(t, sha = OLD_SHA) {
    const key = `${sha}:${t}`;
    if (OLD[key]) return OLD[key];
    const g = spawn('git', ['show', `${sha}:${t}.sh`], { cwd: PKG, encoding: 'buffer' }, `git show ${t}.sh`, 30000);
    assert.equal(g.status, 0, `git show ${sha}:${t}.sh failed (CI_STRICT: an unreachable pin is a failure)`);
    const p = join(mk('old'), `${t}.sh`);
    writeFileSync(p, g.stdout); chmodSync(p, 0o755);
    return (OLD[key] = p);
}
const oldRoot2 = (t) => oldRoot(t, OLD2_SHA);
test(`the old twins are git show ${OLD_SHA}:<root> (5 roots)`, { skip: OLDSKIP }, () => { for (const t of NAMES) assert.ok(existsSync(oldRoot(t)), t); });
test(`the G-SIG-2 twins are git show ${OLD2_SHA}:<root> (5 roots)`, { skip: OLD2SKIP }, () => { for (const t of NAMES) assert.ok(existsSync(oldRoot2(t)), t); });

// a copy of a root text with edits (each count-checked once)
function mutant(t, base, key, edits) {
    let src = base === 'old' ? rd(oldRoot(t)) : base === 'old2' ? rd(oldRoot2(t)) : rd(LIVE(t));
    for (const [from, to] of edits) src = once(src, from, to, `${t} ${key}`);
    const p = join(mk('mut'), `${t}.sh`);
    writeFileSync(p, src); chmodSync(p, 0o755);
    return p;
}

// ---- fake node + case ----
function fakeText(dir) {
    // -p: csd's and ir's provenance probe (the expression names process.arch) reads one `<version> <v8> <platform-arch>` line; ibd's reads v0.
    // drv = a DRIVER call (--log-maps: every sd driver run; --log-code: every csd and ir driver run, no probe of either; first one: stdin copied when catstdin exists and is not "probe"; held when `hold` exists).
    // */heapcount.cjs: every hcd driver run, by the value of its --require (never by --require itself).
    // drv2 = a PROBE call (bb: --print-bytecode with a filter other than `*`; ibd: --print-bytecode without
    // --trace-turbo-inlining): the first one copies stdin to stdin2.bin (catstdin, any content) and is held when `holdprobe` exists.
    return ['#!/bin/bash', `D=${JSON.stringify(dir)}`, 'printf "%s\\n" "$*" >> "$D/log"',
        'case "$1" in',
        '  --version) echo v26.8.2; exit 0 ;;',
        '  -p) case "$2" in *process.arch*) echo "v26.8.2 14.6.202.34-node.28 darwin-arm64" ;; *) echo "v0 (V8 0)" ;; esac; exit 0 ;;',
        `  --v8-options) cat ${JSON.stringify(OPTS_FIX)}; exit 0 ;;`,
        'esac',
        'drv=0; drv2=0; pb=0; ti=0; star=0',
        'for a; do case "$a" in -e|--trace-deopt-verbose|--log-ic|--trace-turbo-inlining|--trace-gc|--log-maps|--log-code|*/heapcount.cjs) drv=1 ;; esac; done',
        'for a; do case "$a" in --print-bytecode) pb=1 ;; --trace-turbo-inlining) ti=1 ;; --print-bytecode-filter=\'*\') star=1 ;; esac; done',
        'if [ "$pb" = 1 ] && [ "$ti" = 0 ] && [ "$star" = 0 ]; then drv2=1; fi',
        'cs=""; [ -f "$D/catstdin" ] && cs=$(cat "$D/catstdin")',
        'if [ "$drv2" = 1 ] && mkdir "$D/first2" 2>/dev/null; then',
        '  if [ -f "$D/catstdin" ]; then cat > "$D/stdin2.bin"; fi',
        '  if [ -f "$D/rmfail" ]; then',
        '    for f in "$TMPDIR/$(cat "$D/rmfail")".??????; do [ -f "$f" ] || continue; rm -f -- "$f"; mkdir -- "$f"; : > "$f/keep"; done',
        '    echo $$ > "$D/pid.tmp"; mv "$D/pid.tmp" "$D/pid"',
        '    kill -TERM $PPID; exec sleep 5',
        '  fi',
        '  if [ -f "$D/holdprobe" ]; then',
        '    echo $$ > "$D/pid.tmp"; mv "$D/pid.tmp" "$D/pid"',
        '    exec sleep "$(cat "$D/holdprobe")"',
        '  fi',
        'fi',
        'if [ "$drv" = 1 ] && mkdir "$D/first" 2>/dev/null; then',
        '  if [ -f "$D/catstdin" ] && [ "$cs" != probe ]; then cat > "$D/stdin.bin"; fi',
        // b96 RMFAIL2: `plant` (glob prefix) -> a 0500 subdir holding a file inside each matching temp DIR of TMPDIR (rm -rf then fails);
        // `rmfail2` (glob prefix) -> each matching temp FILE becomes a non-empty dir, the pid is written, then SIGTERM to the tool
        '  if [ -f "$D/plant" ]; then',
        '    for f in "$TMPDIR/$(cat "$D/plant")".??????; do [ -d "$f" ] || continue; mkdir "$f/locked"; : > "$f/locked/x"; chmod 500 "$f/locked"; done',
        '  fi',
        '  if [ -f "$D/rmfail2" ]; then',
        '    for f in "$TMPDIR/$(cat "$D/rmfail2")".??????; do [ -f "$f" ] || continue; rm -f -- "$f"; mkdir -- "$f"; : > "$f/keep"; done',
        '    echo $$ > "$D/pid.tmp"; mv "$D/pid.tmp" "$D/pid"',
        '    kill -TERM $PPID; exec sleep 5',
        '  fi',
        '  if [ -f "$D/hold" ]; then',
        // S26 G1A5: `detach` -> a /bin/sleep 30 in its OWN process group (set -m) holding the held
        // driver's fd 1 / 2 / 3; its pid -> dpid
        '    if [ -f "$D/detach" ]; then',
        '      set -m; ( exec /bin/sleep 30 ) & echo $! > "$D/dpid.tmp"; mv "$D/dpid.tmp" "$D/dpid"; set +m',
        '    fi',
        '    echo $$ > "$D/pid.tmp"; mv "$D/pid.tmp" "$D/pid"',
        '    exec sleep "$(cat "$D/hold")"',
        '  fi',
        'fi',
        'echo "driver ran"', 'exit 0', ''].join('\n');
}
// one case: dir/{node, a/driver.js, b/driver.js, tmp, cwd, out(not created)}; hold = seconds the first driver run sleeps (0 = none)
// detach: S26 G1A5, a detached fd holder in the held driver run (see the fake)
function mkCase(t, { hold = 0, holdProbe = 0, catstdin = false, detach = false } = {}) {   // catstdin: false | true (driver + probe copy stdin) | 'probe' (probe only)
    const dir = mk(`case-${SHORT[t]}`);
    const c = { dir, tmp: join(dir, 'tmp'), cwd: join(dir, 'cwd'), out: join(dir, 'out'), node: join(dir, 'node'),
        a: join(dir, 'a', 'driver.js'), b: join(dir, 'b', 'driver.js'), pidf: join(dir, 'pid'), so: join(dir, 'stdout.txt'), se: join(dir, 'stderr.txt') };
    for (const d of [c.tmp, c.cwd, dirname(c.a), dirname(c.b)]) mkdirSync(d, { recursive: true });
    writeFileSync(c.a, '// driver a\n'); writeFileSync(c.b, '// driver b (differs)\n');
    writeFileSync(c.node, fakeText(dir)); chmodSync(c.node, 0o755);
    writeFileSync(join(dir, 'log'), '');
    if (hold > 0) writeFileSync(join(dir, 'hold'), `${hold}\n`);
    if (holdProbe > 0) writeFileSync(join(dir, 'holdprobe'), `${holdProbe}\n`);
    if (catstdin) writeFileSync(join(dir, 'catstdin'), catstdin === 'probe' ? 'probe' : '');
    if (detach) writeFileSync(join(dir, 'detach'), '');
    c.detach = detach;
    c.args = (extra = []) => ['--node', c.node, ...extra, ...toolArgs(t, c.a, c.b)];
    return c;
}
function isDead(pid) { try { process.kill(pid, 0); return false; } catch (e) { return e.code === 'ESRCH'; } }

// async tool run: wait for the held driver run to start, send `sig` to the TOOL pid, wait for the tool's exit
async function runTool({ root, t, c, args, sig, what, cap = 60000 }) {
    const so = openSync(c.so, 'w'), se = openSync(c.se, 'w');
    let child;
    try { child = spawnAsync(BASH, [root, ...args], { cwd: c.cwd, env: cleanEnv({ TMPDIR: c.tmp }), detached: true, stdio: ['ignore', so, se] }); }
    finally { closeSync(so); closeSync(se); }
    const h = armCap(child, cap, 'SIGKILL');
    let ex = null;
    const exited = new Promise((res) => {
        child.once('exit', (status, signal) => { ex = { status, signal, t: Date.now() }; res(ex); });
        child.once('error', (error) => { ex = { status: null, signal: null, error, t: Date.now() }; res(ex); });
    });
    let driverPid = null;
    try {
        const t0 = Date.now();
        while (ex === null && !existsSync(c.pidf) && Date.now() - t0 < 30000) await sleep(20);
        if (existsSync(c.pidf)) driverPid = Number(rd(c.pidf).trim());
        let tSig = null;
        if (ex === null && driverPid !== null) { tSig = Date.now(); process.kill(child.pid, `SIG${sig}`); }
        else if (ex === null) { process.kill(child.pid, 'SIGKILL'); }
        await exited;
        h.clear();
        const dead = driverPid !== null ? isDead(driverPid) : null;
        // S26 G1A5: the tool's own group at its exit (before the finally's group kill)
        const psExit = c.detach ? psGroup(child.pid) : null;
        const r = { status: ex.status, signal: ex.signal, stdout: rd(c.so), stderr: rd(c.se), timedOut: h.timedOut, cap: h.cap, error: ex.error };
        noTimeout(r, what);
        assert.ok(driverPid !== null && tSig !== null, `${what}: the held driver run never started (tool ended first or 30 s passed)\n${msg(r)}`);
        return { ...r, driverPid, driverDead: dead, ms: ex.t - tSig, c, pgid: child.pid, psExit, args };
    } finally {
        try { process.kill(-child.pid, 'SIGKILL'); } catch { /* group gone */ }
        if (driverPid !== null && !isDead(driverPid)) { try { process.kill(driverPid, 'SIGKILL'); } catch { /* gone */ } }   // a pid this run started
    }
}

// ---- the A1 bound (IA-CI20): ia = its own --timeout + 5 s; the default is read from the live root text, fail closed ----
const IA_TO_RE = /^TIMEOUT=([0-9]+)$/gm;
function iaDefaultTimeout(src) {
    const m = [...src.matchAll(IA_TO_RE)];
    if (m.length !== 1) throw new Error(`IA-CI20: import-audit.sh must hold exactly 1 \`TIMEOUT=<n>\` line, found ${m.length}`);
    const v = Number(m[0][1]);
    if (!(v >= 1 && v <= 300)) throw new Error(`IA-CI20: import-audit.sh TIMEOUT=${m[0][1]} is outside 1..300`);
    return v;
}
const IA_TO_DEFAULT = iaDefaultTimeout(rd(LIVE('import-audit')));   // throws at load: no ia row runs on an unread bound
function a1Limit(t, args) {
    if (t !== 'import-audit') return 10000;   // G-SIG-2 A1: every other tool, ad included, exits within 10 s of the signal
    if (!Array.isArray(args)) throw new Error('a1Limit: an import-audit run without its args (fail closed)');
    if (args.some((a) => typeof a === 'string' && a.startsWith('--timeout='))) throw new Error('a1Limit: --timeout=N is not read here, pass --timeout N');
    const at = args.flatMap((a, i) => (a === '--timeout' ? [i] : []));
    if (at.length === 0) return 1000 * (IA_TO_DEFAULT + 5);
    const v = args[at[0] + 1];
    if (at.length !== 1 || typeof v !== 'string' || !/^[0-9]+$/.test(v) || !(Number(v) >= 1 && Number(v) <= 300)) {
        throw new Error(`a1Limit: unreadable --timeout in ${JSON.stringify(args)} (fail closed)`);
    }
    return 1000 * (Number(v) + 5);
}

// ---- the A1 oracle (one function) ----
function a1Problems(t, sig, r) {
    const p = [];
    const limit = a1Limit(t, r.args);   // 10000 ms; ia: its --timeout + 5 s (IA-CI20, 20000 ms at the default)
    const both = r.stdout + r.stderr;
    const line = `${t}: interrupted (SIG${sig})`;
    const n = both.split(line).length - 1;
    const nv = (both.match(/^VERDICT \S+$/gm) || []).length;
    if (r.status !== 2) p.push(`status ${r.status}, want 2`);
    if (r.signal !== null) p.push(`ended by signal ${r.signal}, want none`);
    if (n !== 1) p.push(`"${line}" appears ${n} times, want 1`);
    if (/unexpected error/.test(both)) p.push('"unexpected error" is present, want 0');
    if (nv !== 1) p.push(`${nv} VERDICT lines over both streams, want 1`);
    if (r.driverDead !== true) p.push('the driver pid is still alive at tool exit');
    if (r.ms > limit) p.push(`OVERRUN: the tool exited ${r.ms} ms after the signal, limit ${limit} ms`);
    return p;
}
const holdCase = (t) => mkCase(t, { hold: HOLD(t) });
const oldHoldCase = (t) => mkCase(t, { hold: t === 'allocation-diff' ? 3 : 12 });   // > the 10 s bound: an old root that waits the driver out still overruns (ad: A3 / A2 only; its A1 twin is the 085c54d one)

// ======================================================= A1 =======================================================
for (const t of SIG_NAMES) for (const sig of SIGS) {
    test(`A1 ${SHORT[t]} SIG${sig} during the driver run: rc 2 no signal, interrupted once, 1 VERDICT, driver dead, exit in time`, { skip }, async () => {
        const c = holdCase(t);
        const r = await runTool({ root: LIVE(t), t, c, args: c.args(), sig, what: `${t} SIG${sig}` });
        assert.deepEqual(a1Problems(t, sig, r), [], msg(r));
    });
}
for (const t of NAMES) if (t !== 'allocation-diff') for (const sig of SIGS) {   // ad: its wait is the 085c54d twin below (A1o2)
    test(`A1o OLD twin ${SHORT[t]} SIG${sig}: the ${OLD_SHA} root fails the A1 oracle (no signal trap)`, { skip: OLDSKIP }, async () => {
        const c = oldHoldCase(t);
        const r = await runTool({ root: oldRoot(t), t, c, args: c.args(), sig, what: `old ${t} SIG${sig}` });
        const p = a1Problems(t, sig, r);
        assert.ok(p.length > 0, `the old root passed the A1 oracle (a vacuous row)\n${msg(r)}`);
        assert.ok(p.some((x) => /interrupted|status|signal|OVERRUN/.test(x)), `old failed for an unexpected reason: ${p.join('; ')}`);
    });
}


// ---- G-SIG-2 scenarios: the driver run that is held (ad: its run; bb: the first probe, diff and file mode; ibd: the first bytecode probe) ----
function fileModeArgs(c) {   // bb ref/file mode: --driver F --before F --after F --out DIR (three plain files in the case dir)
    const drv = join(c.dir, 'fdriver.mjs'), bf = join(c.dir, 'fbefore.mjs'), af = join(c.dir, 'fafter.mjs');
    writeFileSync(drv, "import './fafter.mjs';\n"); writeFileSync(bf, '// before module\n'); writeFileSync(af, '// after module (differs)\n');
    return ['--node', c.node, '--diff', '--fn', 'add', '--out', c.out, '--driver', drv, '--before', bf, '--after', af];
}
const SCEN = [
    { id: 'ad diff run', t: 'allocation-diff', mk: (hold) => mkCase('allocation-diff', { hold }), args: (c) => c.args() },
    { id: 'bb probe diff', t: 'bytecode-budget', mk: (hold) => mkCase('bytecode-budget', { holdProbe: hold }), args: (c) => c.args() },
    { id: 'bb probe file', t: 'bytecode-budget', mk: (hold) => mkCase('bytecode-budget', { holdProbe: hold }), args: (c) => fileModeArgs(c) },
    { id: 'ibd probe', t: 'inlining-budget-diff', mk: (hold) => mkCase('inlining-budget-diff', { holdProbe: hold }),
        args: (c) => ['--node', c.node, '--tiers', 'turbo', '--fn', 'read.set', c.a, c.b] },   // no --no-bytecode: the bytecode probe runs
];
const runScen = (sc, root, sig, hold, what, cap = 60000) => { const c = sc.mk(hold); return runTool({ root, t: sc.t, c, args: sc.args(c), sig, what: `${sc.id} ${what}`, cap }); };

// ======================================================= A1 (G-SIG-2: the probe / run phase) =======================================================
for (const sc of SCEN) for (const sig of SIGS) {
    test(`A1 G-SIG-2 ${sc.id} SIG${sig}: rc 2 no signal, interrupted once, 1 VERDICT, held pid dead, exit within 10 s`, { skip }, async () => {
        const r = await runScen(sc, LIVE(sc.t), sig, 30, `SIG${sig}`, 45000);
        assert.deepEqual(a1Problems(sc.t, sig, r), [], msg(r));
    });
}
// twin: the 085c54d roots keep the held run inside $( ): the tool exits only after the 15 s hold, so it fails the 10 s bound
// (ms = exit - signal; the signal lands right after the hold starts, so ms > 10 s with 15 s of hold). One shared run per scenario (A1o2 + A2 pin).
let TW2 = null;
const twin2 = () => (TW2 ??= Promise.all(SCEN.map((sc) => runScen(sc, oldRoot2(sc.t), 'TERM', 15, 'twin 085c54d SIGTERM', 45000))));
test(`A1o2 OLD twin ${OLD2_SHA}: the held run (ad run, bb probe diff + file, ibd probe) outlives the 10 s bound after SIGTERM`, { skip: OLD2SKIP }, async () => {
    const runs = await twin2();
    for (const [i, r] of runs.entries()) {
        const p = a1Problems(SCEN[i].t, 'TERM', r);
        assert.ok(p.some((x) => /OVERRUN/.test(x)), `${SCEN[i].id}: the old root did not overrun the 10 s bound: ${p.join('; ') || 'no problems'}\n${msg(r)}`);
        assert.ok(r.ms >= 10000, `${SCEN[i].id}: exit ${r.ms} ms after the signal, want > 10000 (hold 15 s)`);
    }
});

// ======================================================= A2 =======================================================
async function retentionCycle(t, root) {
    const runs = await Promise.all(SIGS.map((sig) => { const c = holdCase(t); return runTool({ root, t, c, args: c.args(), sig, what: `${t} SIG${sig} retention` }); }));
    return runs;
}
for (const t of SIG_NAMES) {
    test(`A2 retention ${SHORT[t]}: 3 cycles x 3 signals, ${t === 'inlining-budget-diff' ? 'exactly 1 inl-diff-* dir, 0 inlining-budget-diff.* in TMPDIR' : '0 entries in TMPDIR'}`, { skip }, async () => {
        for (let cycle = 1; cycle <= 3; cycle++) {
            const runs = await retentionCycle(t, LIVE(t));
            for (const [i, r] of runs.entries()) {
                const w = `cycle ${cycle} SIG${SIGS[i]}\n${msg(r)}\nTMPDIR: ${JSON.stringify(ls(r.c.tmp))} cwd: ${JSON.stringify(ls(r.c.cwd))}`;
                if (t === 'inlining-budget-diff') {
                    // the default OUT is $TMPDIR/inl-diff-<timestamp> ("always kept", usage text of the tool)
                    const inl = ls(r.c.tmp).filter((n) => n.startsWith('inl-diff-'));
                    assert.equal(inl.length, 1, w);
                    assert.ok(statSync(join(r.c.tmp, inl[0])).isDirectory(), w);
                    assert.deepEqual(ls(r.c.tmp).filter((n) => n.startsWith('inlining-budget-diff.')), [], w);
                } else {
                    assert.deepEqual(ls(r.c.tmp), [], w);
                }
            }
        }
    });
}
// G-SIG-2: retention in the probe / run phase (bb probe diff + file, ibd bytecode probe; ad is the A2 row above, its run is held now)
const a2Entries = (t, r) => `\nTMPDIR: ${JSON.stringify(ls(r.c.tmp))}`;
function a2Check(t, r, w) {
    if (t === 'inlining-budget-diff') {
        const inl = ls(r.c.tmp).filter((n) => n.startsWith('inl-diff-'));
        assert.equal(inl.length, 1, w);
        assert.deepEqual(ls(r.c.tmp).filter((n) => n.startsWith('inlining-budget-diff.')), [], w);
    } else {
        assert.deepEqual(ls(r.c.tmp), [], w);
    }
}
for (const sc of SCEN.filter((x) => x.t !== 'allocation-diff')) {
    test(`A2 G-SIG-2 retention ${sc.id}: 3 cycles x 3 signals in the probe phase, ${sc.t === 'inlining-budget-diff' ? 'exactly 1 inl-diff-*, 0 inlining-budget-diff.*' : '0 entries'} in TMPDIR`, { skip }, async () => {
        for (let cycle = 1; cycle <= 3; cycle++) {
            const runs = await Promise.all(SIGS.map((sig) => runScen(sc, LIVE(sc.t), sig, 30, `SIG${sig} retention`, 45000)));
            for (const [i, r] of runs.entries()) a2Check(sc.t, r, `cycle ${cycle} SIG${SIGS[i]}\n${msg(r)}${a2Entries(sc.t, r)}`);
        }
    });
}
test(`A2 pin ${OLD2_SHA} twin: the old probe / run phase leaves 0 temp entries (its $( ) finishes and runs rm; a regression pin, not a tooth)`, { skip: OLD2SKIP }, async () => {
    const runs = await twin2();
    for (const [i, r] of runs.entries()) a2Check(SCEN[i].t, r, `${SCEN[i].id}\n${msg(r)}${a2Entries(SCEN[i].t, r)}`);
});
// teeth: one fix reverted in a private copy of the live root
test('A2 tooth bb: a mutant dropping `rm -f -- "$BB_TMP"` from the EXIT trap leaves exactly 1 bytecode-budget.* after SIGTERM in the probe', { skip }, async () => {
    const t = 'bytecode-budget';
    const m = mutant(t, 'live', 'no BB_TMP rm in trap', [['[[ -z \\$BB_TMP ]] || rm -f -- \\"\\$BB_TMP\\"; ', '']]);
    const r = await runScen(SCEN[1], m, 'TERM', 30, 'bb trap mutant');
    assert.equal(ls(r.c.tmp).filter((n) => n.startsWith('bytecode-budget.')).length, 1, `TMPDIR: ${JSON.stringify(ls(r.c.tmp))}\n${msg(r)}`);
});
test('A2 tooth ibd: a mutant dropping the IBD_TMP trap leaves exactly 1 inlining-budget-diff.* after SIGTERM in the probe', { skip }, async () => {
    const t = 'inlining-budget-diff';
    const m = mutant(t, 'live', 'no IBD_TMP rm in trap', [['[[ -z \\$IBD_TMP ]] || rm -f -- \\"\\$IBD_TMP\\"; ', '']]);
    const r = await runScen(SCEN[3], m, 'TERM', 30, 'ibd trap mutant');
    assert.equal(ls(r.c.tmp).filter((n) => n.startsWith('inlining-budget-diff.')).length, 1, `TMPDIR: ${JSON.stringify(ls(r.c.tmp))}\n${msg(r)}`);
});

// ======================================================= RMFAIL =======================================================
// the fake sends the SIGTERM itself (kill -TERM $PPID from the probe call), so this runner sends none: it waits for the tool's
// exit (armCap + noTimeout, law 1 / 8), then SIGKILLs its own detached group and the pid the fake wrote (law 10)
async function runSelfSig(root, t, c, args, what, cap = 45000, extra = {}) {   // extra: more child env (ROW MKSIG: PATH)
    const so = openSync(c.so, 'w'), se = openSync(c.se, 'w');
    let child;
    try { child = spawnAsync(BASH, [root, ...args], { cwd: c.cwd, env: cleanEnv({ TMPDIR: c.tmp, ...extra }), detached: true, stdio: ['ignore', so, se] }); }
    finally { closeSync(so); closeSync(se); }
    const h = armCap(child, cap, 'SIGKILL');
    try {
        const ex = await new Promise((res) => {
            child.once('exit', (status, signal) => res({ status, signal }));
            child.once('error', (error) => res({ status: null, signal: null, error }));
        });
        h.clear();
        const r = { status: ex.status, signal: ex.signal, stdout: rd(c.so), stderr: rd(c.se), timedOut: h.timedOut, cap: h.cap, error: ex.error };
        noTimeout(r, what);
        return r;
    } finally {
        try { process.kill(-child.pid, 'SIGKILL'); } catch { /* group gone */ }
        const pid = existsSync(c.pidf) ? Number(rd(c.pidf).trim()) : null;
        if (pid !== null && !isDead(pid)) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } }   // the fake this run started
    }
}
for (const sc of [SCEN[1], SCEN[3]]) {
    const pre = `${sc.t}.`;
    test(`RMFAIL ${sc.id}: the probe's temp file replaced by a non-empty DIRECTORY (rm -f fails in the EXIT trap) + SIGTERM -> rc 2, interrupted once, 1 VERDICT`, { skip }, async () => {
        const c = sc.mk(0);
        writeFileSync(join(c.dir, 'rmfail'), sc.t);
        const r = await runSelfSig(LIVE(sc.t), sc.t, c, sc.args(c), `${sc.id} rmfail SIGTERM`);
        const both = r.stdout + r.stderr;
        const w = `${msg(r)}\nTMPDIR: ${JSON.stringify(ls(c.tmp))}`;
        const dirs = ls(c.tmp).filter((n) => n.startsWith(pre));
        assert.equal(dirs.length, 1, `the fake did not plant the directory (vacuous row)\n${w}`);
        assert.ok(statSync(join(c.tmp, dirs[0])).isDirectory(), w);
        assert.equal(r.status, 2, w);
        assert.equal(r.signal, null, w);
        assert.equal(both.split(`${sc.t}: interrupted (SIGTERM)`).length - 1, 1, w);
        assert.equal((both.match(/^VERDICT \S+$/gm) || []).length, 1, w);
    });
}
// ======================================================= RMFAIL2 (b96, PLAN-GA ASSERTION 2) =======================================================
// The six chained EXIT traps ran `rm` BEFORE `set +e`: a failing rm ended the trap with rc 1 (a wrong DIFF exit) and the
// prologue's fail-closed trap never ran. Expected values from the plan: ad (plant in its main temp dir T) and ic (plant in IC_TMP,
// no --out): rc equals the rc of the same run without the plant (2), signal null, exactly 1 `^VERDICT \S+$`. dd (RUN_TMP replaced
// by a non-empty dir, then the fake SIGTERMs the tool): rc 2, `deopt-diff: interrupted (SIGTERM)` once, 1 VERDICT. The B95 twin
// (`git show 65e500c:<root>`, the roots as released in 1.1.0) gives rc 1 for each. The plant survived is the FIRST check (as root
// the 0500 dir is removable and the row is vacuous: that check names it). The restore of the chmod runs in `finally`.
const B95_SHA = '65e500c';
const B95SKIP = skipFor(haveSha(B95_SHA));
const RMFAIL2 = [
    { t: 'allocation-diff', pre: 'allocation-diff.', mode: 'plant' },
    { t: 'ic-diff', pre: 'ic-diff.', mode: 'plant' },
    { t: 'deopt-diff', pre: 'deopt-diff.', mode: 'rmfail2' },
];
function unlockTree(d) {   // restore 0700 on every dir below d so rmSync can clean it (own planted dirs only)
    if (!existsSync(d)) return;
    try { chmodSync(d, 0o700); } catch { /* gone */ }
    for (const e of readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) unlockTree(join(d, e.name));
}
async function rmfail2Run(root, sc, plant) {
    const c = mkCase(sc.t);
    if (plant) writeFileSync(join(c.dir, sc.mode), sc.t);
    try {
        const r = await runSelfSig(root, sc.t, c, c.args(), `${sc.t} rmfail2 ${plant ? 'plant' : 'control'}`);
        const left = ls(c.tmp);
        const both = r.stdout + r.stderr;
        const w = `${msg(r)}\nTMPDIR: ${JSON.stringify(left)}`;
        const planted = left.filter((n) => n.startsWith(sc.pre));
        return { r, both, w, left, planted, c, nv: (both.match(/^VERDICT \S+$/gm) || []).length };
    } finally { unlockTree(c.tmp); }
}
function survived(o, sc) {   // the first check of every planted row
    assert.equal(o.planted.length, 1, `the plant did not survive (vacuous row; running as root makes the 0500 dir removable?) uid=${process.getuid ? process.getuid() : '?'}\n${o.w}`);
}
for (const sc of RMFAIL2) {
    test(`RMFAIL2 ${SHORT[sc.t]}: an rm that fails in the EXIT trap keeps the run's code (rc 2, 1 VERDICT${sc.mode === 'rmfail2' ? ', interrupted once' : ', equals the no-plant rc'})`, { skip }, async () => {
        const o = await rmfail2Run(LIVE(sc.t), sc, true);
        survived(o, sc);
        assert.equal(o.r.signal, null, o.w);
        assert.equal(o.r.status, 2, o.w);
        assert.equal(o.nv, 1, o.w);
        if (sc.mode === 'rmfail2') assert.equal(o.both.split(`${sc.t}: interrupted (SIGTERM)`).length - 1, 1, o.w);
        else {
            const base = await rmfail2Run(LIVE(sc.t), sc, false);
            assert.equal(base.r.status, 2, `no-plant control: want rc 2\n${base.w}`);
            assert.equal(o.r.status, base.r.status, o.w);
            assert.deepEqual(base.left, [], `no-plant control must leave TMPDIR empty\n${base.w}`);
        }
        // retention: TMPDIR holds exactly the one planted entry (cleaned in finally, then the top is removed by after())
        assert.equal(o.left.length, 1, o.w);
    });
    test(`RMFAIL2 twin ${B95_SHA} ${SHORT[sc.t]}: the same run gives rc 1 (the rm failure ends the old trap, a wrong DIFF exit)`, { skip: skip || B95SKIP }, async () => {
        const o = await rmfail2Run(oldRoot(sc.t, B95_SHA), sc, true);
        survived(o, sc);
        assert.equal(o.r.signal, null, o.w);
        assert.equal(o.r.status, 1, o.w);
    });
}

test(`A2o OLD twin bb: the ${OLD_SHA} bytecode-budget leaves exactly 1 entry in TMPDIR after SIGTERM`, { skip: OLDSKIP }, async () => {
    const t = 'bytecode-budget';
    const c = oldHoldCase(t);
    const r = await runTool({ root: oldRoot(t), t, c, args: c.args(), sig: 'TERM', what: 'old bb SIGTERM retention' });
    assert.equal(ls(c.tmp).length, 1, `TMPDIR: ${JSON.stringify(ls(c.tmp))}\n${msg(r)}`);
});
// ---- shape-diff (1.2.0 b108 X2-B2): ROW A1o-sd, ROW A2o-sd, ROW MKSIG (Q-B105-MKSIG) ----
const SDT = 'shape-diff';
// sd re-arms the shared trap after its temp-dir mktemp (the Q-B105-MKSIG hold), so the held driver run is guarded by THAT sig_arm;
// dropping it (exact-once: the no---out branch, the one the A1 rows take) leaves the hold's noting traps in place: the signal is only noted.
// Not the prologue's sig_arm (final-trap SIGARM): dropping THAT one passes the A1 oracle (b108 measured, 0 problems x 3 signals: the
// re-arm after mktemp guards the driver run), a vacuous twin
const SD_REARM = '  sig_arm; [[ -z $SD_SIG ]] || _sig "$SD_SIG"\n  [[ -n "$TMP_DIR" ]] || die "cannot create temp dir"\n';
const SD_NOREARM = [SD_REARM, '  [[ -z $SD_SIG ]] || _sig "$SD_SIG"\n  [[ -n "$TMP_DIR" ]] || die "cannot create temp dir"\n'];
const SD_TRAP_RM = 'if [[ -n \\$TMP_DIR && -d \\$TMP_DIR ]]; then rm -rf -- \\"\\$TMP_DIR\\"; fi; ';
const SD_HOLD = 'SD_SIG=""; trap \'SD_SIG=INT\' INT; trap \'SD_SIG=TERM\' TERM; trap \'SD_SIG=HUP\' HUP\n';
for (const sig of SIGS) {
    test(`A1o-sd mutant SIG${sig}: sd with the main run's sig_arm re-arm dropped fails the A1 oracle by name (the signal is only noted: interrupted 0 times, the held driver alive at exit)`, { skip }, async (t) => {
        const m = mutant(SDT, 'live', 'no re-arm after mktemp', [SD_NOREARM]);
        const c = oldHoldCase(SDT);
        const r = await runTool({ root: m, t: SDT, c, args: c.args(), sig, what: `sd no-rearm SIG${sig}` });
        const p = a1Problems(SDT, sig, r);
        t.diagnostic(`A1o-sd SIG${sig}: ${p.join('; ')}`);
        assert.ok(p.length > 0, `the mutant passed the A1 oracle (a vacuous row)\n${msg(r)}`);
        assert.ok(p.some((x) => /interrupted|status|signal|OVERRUN/.test(x)), `mutant failed for an unexpected reason: ${p.join('; ')}`);
        // b108 measured (bash 3.2.57): the noted signal ends drv_wait's `wait` early (a trapped signal), the run goes on and the
        // tool exits rc 2 / 1 VERDICT while the held sleeper still runs: exactly these two problems. b110 (ci 45696658560, macos node
        // 26.8.2, SIGINT only; its SIGTERM / SIGHUP rows took ~1 s on that leg): the noted signal did not cut drv_wait's wait short
        // (e.g. it landed before the wait began), so the tool waited out the 12 s hold (exit 12495 ms after the signal): the sleeper is
        // dead at exit and the second problem is OVERRUN instead. p[0] stays
        // exact; every later entry is the driver-alive text or an OVERRUN, and there is at least one (no wall-clock-exact list)
        assert.equal(p[0], `"${SDT}: interrupted (SIG${sig})" appears 0 times, want 1`, `${p.join('; ')}\n${msg(r)}`);
        assert.ok(p.length >= 2 && p.slice(1).every((x) => x === 'the driver pid is still alive at tool exit' || /^OVERRUN: /.test(x)),
            `want the interrupted problem plus driver-alive and / or OVERRUN only: ${p.join('; ')}\n${msg(r)}`);
    });
}
test('A2o-sd mutant: sd with its EXIT trap\'s rm dropped leaves exactly 1 shape-diff.* in TMPDIR after SIGTERM in the driver run', { skip }, async () => {
    const m = mutant(SDT, 'live', 'no TMP_DIR rm in trap', [[SD_TRAP_RM, '']]);
    const c = holdCase(SDT);
    const r = await runTool({ root: m, t: SDT, c, args: c.args(), sig: 'TERM', what: 'sd trap-rm mutant SIGTERM' });
    assert.equal(ls(c.tmp).filter((n) => n.startsWith('shape-diff.')).length, 1, `TMPDIR: ${JSON.stringify(ls(c.tmp))}\n${msg(r)}`);
    assert.equal(ls(c.tmp).length, 1, `TMPDIR: ${JSON.stringify(ls(c.tmp))}`);
});
// ROW MKSIG (Q-B105-MKSIG, SPEC-1.2.0 A9): a mktemp shim first on PATH runs the real mktemp, logs its argv, writes its pid, sends
// SIG<X> to the tool (its process-group leader: the tool is spawned detached) and only then prints the dir: the signal lands while
// sd's `TMP_DIR=$(mktemp -d .../shape-diff.XXXXXX)` runs. The hold notes it; sig_arm + re-delivery die through _sig after
// TMP_DIR names the dir, so the EXIT trap removes it.
const MKTEMP = existsSync('/usr/bin/mktemp') ? '/usr/bin/mktemp' : '/bin/mktemp';
function mkShim(c, sig) {
    const bin = join(c.dir, 'bin'); mkdirSync(bin);
    writeFileSync(join(bin, 'mktemp'), ['#!/bin/bash', `D=${JSON.stringify(c.dir)}`, 'printf "%s\\n" "$*" >> "$D/mk.log"',
        `out=$(${JSON.stringify(MKTEMP)} "$@") || exit $?`,
        'echo $$ > "$D/pid.tmp"; mv "$D/pid.tmp" "$D/pid"',
        'pg=$(ps -o pgid= -p $$ | tr -d " ")', `kill -${sig} "$pg"`,
        'printf "%s\\n" "$out"', ''].join('\n'));
    chmodSync(join(bin, 'mktemp'), 0o755);
    return { PATH: `${bin}:${process.env.PATH}` };
}
async function mksigRun(root, sig, t = SDT) {
    const c = mkCase(t);
    const r = await runSelfSig(root, t, c, c.args(), `${SHORT[t]} mksig SIG${sig}`, 45000, mkShim(c, sig));
    const mk = existsSync(join(c.dir, 'mk.log')) ? rd(join(c.dir, 'mk.log')).split('\n').filter(Boolean) : [];
    const node = rd(join(c.dir, 'log')).split('\n').filter(Boolean);
    const w = `${msg(r)}\nTMPDIR: ${JSON.stringify(ls(c.tmp))}\nmktemp calls: ${JSON.stringify(mk)}\nnode calls: ${JSON.stringify(node)}`;
    assert.equal(mk.length, 1, `exactly 1 mktemp call (the temp dir), want the shim hit\n${w}`);
    assert.match(mk[0], new RegExp(`^-d .*/${t}\\.XXXXXX$`), w);
    assert.ok(existsSync(c.pidf), `the shim never signalled (vacuous)\n${w}`);
    return { r, c, mk, node, w, both: r.stdout + r.stderr };
}
for (const sig of SIGS) {
    test(`MKSIG sd SIG${sig} while the temp-dir mktemp runs: rc 2 no signal, interrupted once, 1 VERDICT, TMPDIR [], 0 driver runs`, { skip }, async () => {
        const { r, c, node, w, both } = await mksigRun(LIVE(SDT), sig);
        assert.equal(r.status, 2, w);
        assert.equal(r.signal, null, w);
        assert.equal(both.split(`${SDT}: interrupted (SIG${sig})`).length - 1, 1, w);
        assert.equal((both.match(/^VERDICT \S+$/gm) || []).length, 1, w);
        assert.deepEqual(ls(c.tmp), [], w);
        assert.equal(node.filter((l) => /--log-maps/.test(l)).length, 0, `0 driver runs after the signal\n${w}`);
    });
}
// tooth (window witness): sd with the noted signal's re-delivery dropped (`sig_arm; [[ -z $SD_SIG ]] || _sig "$SD_SIG"` -> `sig_arm`,
// exact-once, the no---out branch): the signal the shim sent was only NOTED by the hold, so the run goes on: interrupted 0 times and
// all 6 driver runs (2 sides x --runs 3) happen. This proves the signal landed inside the hold window, not after sig_arm.
// The hold line itself has NO tooth here: replaced by sig_arm (exact-once) the row stays green on bash 3.2.57 and 5.3.20 (b108,
// measured: bash runs the trap only after `TMP_DIR=$(...)` has assigned, so the EXIT trap removes the dir either way) -> the three
// MKSIG rows are regression pins for the hold (Q-B108-MKSIG-TOOTH)
test('MKSIG tooth sd: re-delivery of the noted signal dropped -> SIGTERM in the mktemp window is only noted: interrupted 0 times, 6 driver runs', { skip }, async () => {
    const m = mutant(SDT, 'live', 'no re-delivery after mktemp', [[SD_REARM, '  sig_arm\n  [[ -n "$TMP_DIR" ]] || die "cannot create temp dir"\n']]);
    const { node, w, both } = await mksigRun(m, 'TERM');
    assert.equal(both.split(`${SDT}: interrupted (SIGTERM)`).length - 1, 0, w);
    assert.equal(node.filter((l) => /--log-maps/.test(l)).length, 6, w);
});
// ---- code-size-diff (1.3.0 csd-130 A13 (ii)): ROW A1o-csd, the tooth of the csd A1 SIGTERM row ----
// csd re-arms the shared trap after its temp-dir mktemp (the noting hold, as sd), so the held driver run is guarded by THAT
// sig_arm. Mutant M8 (exact-once on a private copy of the live root; the anchor holds the mktemp line, so it is the re-arm and
// not the prologue's sig_arm): `sig_arm` -> `:` leaves the hold's noting traps in place, so the signal is only noted
const CSDT = 'code-size-diff';
const CSD_MKTEMP = 'CSD_TMP=$(mktemp -d "${TMPDIR:-/tmp}/code-size-diff.XXXXXX") || CSD_TMP=""\n';
const CSD_M8 = [CSD_MKTEMP + 'sig_arm; [[ -z $CSD_SIG ]] || _sig "$CSD_SIG"\n', CSD_MKTEMP + ':; [[ -z $CSD_SIG ]] || _sig "$CSD_SIG"\n'];
test('A1o-csd mutant M8 SIGTERM: csd with the re-arm after its temp-dir mktemp made `:` fails the A1 oracle by name (the signal is only noted: interrupted 0 times, the held driver alive at exit or an OVERRUN)', { skip }, async (t) => {
    const m = mutant(CSDT, 'live', 'M8 no re-arm after mktemp', [CSD_M8]);
    const c = oldHoldCase(CSDT);
    const r = await runTool({ root: m, t: CSDT, c, args: c.args(), sig: 'TERM', what: 'csd M8 SIGTERM' });
    const p = a1Problems(CSDT, 'TERM', r);
    t.diagnostic(`A1o-csd M8 SIGTERM: ${p.join('; ')}`);
    assert.ok(p.length > 0, `the mutant passed the A1 oracle (a vacuous row)\n${msg(r)}`);
    // the same shape as A1o-sd: p[0] exact; every later entry is the driver-alive text or an OVERRUN, at least one
    assert.equal(p[0], `"${CSDT}: interrupted (SIGTERM)" appears 0 times, want 1`, `${p.join('; ')}\n${msg(r)}`);
    assert.ok(p.length >= 2 && p.slice(1).every((x) => x === 'the driver pid is still alive at tool exit' || /^OVERRUN: /.test(x)),
        `want the interrupted problem plus driver-alive and / or OVERRUN only: ${p.join('; ')}\n${msg(r)}`);
});
// ---- import-audit (1.4.0 ia-140 G2 B2, PLAN-G2-refusal T6): ROW A1o-ia and ROW A2o-ia, the A1 / A2 teeth ----
// The held run is the canary; ia's own _sig (SPEC C-NOLIB) kills the driver group, then dies. A1o-ia: that final
// `die "interrupted (SIG$1)"` -> `:` (exact-once; the prologue's _sig says it inside an if), so the run goes on
// after the kill: interrupted 0 times. A2o-ia: ia_exit_chain's `rm -rf` of $TMP_DIR dropped: exactly 1
// import-audit.* left.
const IAT = 'import-audit';
test('A1o-ia mutant SIGTERM: ia with its _sig\'s die made `:` fails the A1 oracle by name (interrupted 0 times)',
    { skip }, async (t) => {
        const m = mutant(IAT, 'live', 'ia _sig die dropped', [['\n  die "interrupted (SIG$1)"\n}', '\n  :\n}']]);
        const c = holdCase(IAT);
        const r = await runTool({ root: m, t: IAT, c, args: c.args(), sig: 'TERM', what: 'ia _sig mutant SIGTERM' });
        const p = a1Problems(IAT, 'TERM', r);
        t.diagnostic(`A1o-ia SIGTERM: ${p.join('; ')}`);
        assert.ok(p.includes(`"${IAT}: interrupted (SIGTERM)" appears 0 times, want 1`), `${p.join('; ')}\n${msg(r)}`);
    });
test('A2o-ia mutant SIGTERM: ia_exit_chain without its rm leaves exactly 1 import-audit.* in TMPDIR', { skip },
    async () => {
    const m = mutant(IAT, 'live', 'ia exit chain rm dropped',
        [['set +e; [[ -z \\$TMP_DIR || ! -d \\$TMP_DIR ]] || rm -rf -- \\"\\$TMP_DIR\\"; (exit', 'set +e; (exit']]);
    const c = holdCase(IAT);
    const r = await runTool({ root: m, t: IAT, c, args: c.args(), sig: 'TERM', what: 'ia exit chain mutant SIGTERM' });
    assert.equal(ls(r.c.tmp).filter((n) => n.startsWith('import-audit.')).length, 1,
        `TMPDIR: ${JSON.stringify(ls(r.c.tmp))}\n${msg(r)}`);
});
// ---- heap-count-diff: ROW A1o-hcd and ROW A2o-hcd, the A1 / A2 teeth ----
// A1o-hcd: _sig's two dying lines -> `:`, so _sig kills and reaps the held driver and returns: the run goes on over
// its 4 driver runs and ends NO-VERDICT, and the missing interrupted line is the only problem. A2o-hcd: the main EXIT
// trap without its rm: the signal is served as live (the A1 oracle is empty, stderr has only the two lines of the live
// root: a broken trap would add its own), exactly 1 heap-count-diff.* left.
const HCT = 'heap-count-diff';
const HC_DIE = '  if declare -F die >/dev/null; then die "interrupted (SIG$1)"; fi\n'
    + '  DIED=1; printf \'heap-count-diff: interrupted (SIG%s)\\nVERDICT NO-VERDICT\\n\' "$1" >&2; exit 2\n';
const HC_TRAP_RM = 'if [[ -n \\"\\$T\\" ]]; then rm -rf \\"\\$T\\"; fi; ';
test('A1o-hcd mutant SIGTERM: hcd with its _sig\'s dying lines made `:` fails the A1 oracle on interrupted 0 times only', { skip },
    async (t) => {
        const m = mutant(HCT, 'live', 'hcd _sig die dropped', [[HC_DIE, '  :\n']]);
        const c = holdCase(HCT);
        const r = await runTool({ root: m, t: HCT, c, args: c.args(), sig: 'TERM', what: 'hcd _sig mutant SIGTERM' });
        const p = a1Problems(HCT, 'TERM', r);
        t.diagnostic(`A1o-hcd SIGTERM: ${p.join('; ')}`);
        assert.deepEqual(p, [`"${HCT}: interrupted (SIGTERM)" appears 0 times, want 1`], msg(r));
        const runs = rd(join(c.dir, 'log')).split('\n').filter((l) => l.includes('/heapcount.cjs '));
        assert.equal(runs.length, 4, `the run goes on over all 4 driver runs\n${msg(r)}`);
        assert.deepEqual(ls(c.tmp), [], `TMPDIR: ${JSON.stringify(ls(c.tmp))}\n${msg(r)}`);
    });
test('A2o-hcd mutant SIGTERM: hcd with its main EXIT trap\'s rm dropped leaves exactly 1 heap-count-diff.* in TMPDIR, the A1 oracle empty',
    { skip }, async () => {
        const m = mutant(HCT, 'live', 'hcd trap rm dropped', [[HC_TRAP_RM, '']]);
        const c = holdCase(HCT);
        const r = await runTool({ root: m, t: HCT, c, args: c.args(), sig: 'TERM', what: 'hcd trap-rm mutant SIGTERM' });
        const w = `TMPDIR: ${JSON.stringify(ls(c.tmp))}\n${msg(r)}`;
        assert.deepEqual(a1Problems(HCT, 'TERM', r), [], w);
        assert.equal(r.stderr, `${HCT}: interrupted (SIGTERM)\nVERDICT NO-VERDICT\n`, w);
        assert.equal(ls(c.tmp).length, 1, w);
        assert.match(ls(c.tmp)[0], /^heap-count-diff\.[^.]+$/, w);
    });
// ---- ir-diff: ROW A1 ir first run, ROW A1o-ir, ROW A2o-ir, ROW MKSIG ir ----
// Every anchor is counted and edited in the TOOL PART only: the root without its self_test() body, which quotes tool text.
const IRT = 'ir-diff';
function irEdit(from, to, what) {   // -> the live root text with one exact-once edit outside self_test()
    const src = rd(LIVE(IRT));
    const at = src.indexOf('\nself_test() {\n'), cli = src.indexOf('\n# CLI PARSING & VALIDATION');
    const end = src.lastIndexOf('\n}\n', cli);
    assert.ok(at > 0 && end > at && cli > end, `${what}: self_test() not found (${at} ${end} ${cli})`);
    const parts = [src.slice(0, at), src.slice(at, end), src.slice(end)];
    const n = [0, 2].map((i) => parts[i].split(from).length - 1);
    assert.equal(n[0] + n[1], 1, `${what}: anchor must match exactly once in the tool part, matched ${n[0]} + ${n[1]}`);
    const i = n[0] === 1 ? 0 : 2;
    parts[i] = parts[i].replace(from, () => to);
    return parts.join('');
}
function irMutant(from, to, what) {
    const p = join(mk('mut'), `${IRT}.sh`);
    writeFileSync(p, irEdit(from, to, what)); chmodSync(p, 0o755);
    return p;
}
const IR_REARM = 'sig_arm; [[ -z $IRD_SIG ]] || _sig "$IRD_SIG"\n';   // right after the temp-dir mktemp
const IR_TRAP_RM = 'if [[ -n \\$IRD_TMP ]]; then rm -rf \\"\\$IRD_TMP\\"; fi; ';
const irCalls = (c) => rd(join(c.dir, 'log')).split('\n').filter(Boolean);
const irDrivers = (calls) => calls.filter((l) => / --log-code /.test(l));
test('A1 ir first run: the held call is run 1 of the before side, after 3 probe calls (-p, --v8-options twice), and no call follows the signal',
    { skip }, async () => {
        const c = holdCase(IRT);
        const r = await runTool({ root: LIVE(IRT), t: IRT, c, args: c.args(), sig: 'TERM', what: 'ir first run SIGTERM' });
        assert.deepEqual(a1Problems(IRT, 'TERM', r), [], msg(r));
        const calls = irCalls(c), w = `node calls: ${JSON.stringify(calls)}\n${msg(r)}`;
        assert.equal(calls.length, 4, w);
        assert.match(calls[0], /^-p .*process\.arch$/, w);
        assert.deepEqual(calls.slice(1, 3), ['--v8-options', '--v8-options'], w);
        assert.match(calls[3], / --log-code --logfile=.+\/before\/v8\.log --no-logfile-per-isolate \.\/driver\.js$/, w);
    });
// ir re-arms the shared trap after its temp-dir mktemp (the noting hold, as csd), so the held driver run is guarded by THAT
// sig_arm: `:` in its place leaves the noting traps, the signal is only noted and the run goes on over all 6 driver runs
test('A1o-ir mutant SIGTERM: ir with the re-arm after its temp-dir mktemp made `:` fails the A1 oracle by name (the signal is only '
    + 'noted: interrupted 0 times, the held driver alive at exit or an OVERRUN), 6 driver runs', { skip }, async (t) => {
    const m = irMutant(IR_REARM, IR_REARM.replace('sig_arm;', () => ':;'), 'ir no re-arm after mktemp');
    const c = oldHoldCase(IRT);
    const r = await runTool({ root: m, t: IRT, c, args: c.args(), sig: 'TERM', what: 'ir no-rearm SIGTERM' });
    const p = a1Problems(IRT, 'TERM', r);
    t.diagnostic(`A1o-ir SIGTERM: ${p.join('; ')}`);
    // the same shape as A1o-sd: p[0] exact; every later entry is the driver-alive text or an OVERRUN, at least one
    assert.equal(p[0], `"${IRT}: interrupted (SIGTERM)" appears 0 times, want 1`, `${p.join('; ')}\n${msg(r)}`);
    assert.ok(p.length >= 2 && p.slice(1).every((x) => x === 'the driver pid is still alive at tool exit' || /^OVERRUN: /.test(x)),
        `want the interrupted problem plus driver-alive and / or OVERRUN only: ${p.join('; ')}\n${msg(r)}`);
    assert.equal(irDrivers(irCalls(c)).length, 6, `the run goes on over all 6 driver runs\n${msg(r)}`);
});
test('A2o-ir mutant SIGTERM: ir with its main EXIT trap\'s rm dropped leaves exactly 1 ir-diff.* in TMPDIR, the A1 oracle empty',
    { skip }, async () => {
        const m = irMutant(IR_TRAP_RM, '', 'ir trap rm dropped');
        const c = holdCase(IRT);
        const r = await runTool({ root: m, t: IRT, c, args: c.args(), sig: 'TERM', what: 'ir trap-rm mutant SIGTERM' });
        const w = `TMPDIR: ${JSON.stringify(ls(c.tmp))}\n${msg(r)}`;
        assert.deepEqual(a1Problems(IRT, 'TERM', r), [], w);
        assert.equal(r.stderr, `${IRT}: interrupted (SIGTERM)\nVERDICT NO-VERDICT\n`, w);
        assert.equal(ls(c.tmp).length, 1, w);
        assert.match(ls(c.tmp)[0], /^ir-diff\.[^.]+$/, w);
    });
for (const sig of SIGS) {
    test(`MKSIG ir SIG${sig} while the temp-dir mktemp runs: rc 2 no signal, interrupted once, 1 VERDICT, TMPDIR [], 0 driver runs`, { skip }, async () => {
        const { r, c, node, w, both } = await mksigRun(LIVE(IRT), sig, IRT);
        assert.equal(r.status, 2, w);
        assert.equal(r.signal, null, w);
        assert.equal(both.split(`${IRT}: interrupted (SIG${sig})`).length - 1, 1, w);
        assert.equal((both.match(/^VERDICT \S+$/gm) || []).length, 1, w);
        assert.deepEqual(ls(c.tmp), [], w);
        assert.equal(node.length, 3, `the 3 probe calls only\n${w}`);
        assert.equal(irDrivers(node).length, 0, `0 driver runs after the signal\n${w}`);
    });
}
// the window witness, as MKSIG tooth sd: without the re-delivery the signal of the shim is only noted
test('MKSIG tooth ir: re-delivery of the noted signal dropped -> SIGTERM in the mktemp window is only noted: interrupted 0 times, 6 driver runs', { skip }, async () => {
    const m = irMutant(IR_REARM, 'sig_arm\n', 'ir no re-delivery after mktemp');
    const { node, w, both } = await mksigRun(m, 'TERM', IRT);
    assert.equal(both.split(`${IRT}: interrupted (SIGTERM)`).length - 1, 0, w);
    assert.equal(irDrivers(node).length, 6, w);
});
// ---- ROW A2-ia-20 (S26 Unit B G1A5, PLAN-B-engine TASK 3, ASSERTION A2): ia retention with a DETACHED fd holder ----
// The held canary (the fake's first --trace-gc call) first starts `set -m; ( exec /bin/sleep 30 ) &`: a sleep
// in its own process group, outside ia's SIG_PGID kill, holding the driver's fd 1 / 3 (the drain fifos) and
// fd 2. Per run: the A1 oracle, TMPDIR [], the tool's own group (pgid = the tool pid) empty at its exit, the
// holder alive at tool exit (a real holder), then SIGKILL by its recorded pid -> ESRCH within 2 s, its group
// and the tool's group empty. 20 cycles x 3 signals (parallel per cycle). Every holder is killed by pid in the
// row and again in an after() net (never a pattern kill).
const DPIDS = new Set();
after(() => {
    for (const p of DPIDS) if (!isDead(p)) { try { process.kill(p, 'SIGKILL'); } catch { /* gone */ } }
    DPIDS.clear();
});
function dpidOf(c) {
    const f = join(c.dir, 'dpid');
    if (!existsSync(f)) return null;
    const p = Number(rd(f).trim());
    if (!Number.isInteger(p) || p <= 1) return null;
    DPIDS.add(p);
    return p;
}
// rows of a psGroup dump; -1 = no reading (fail closed)
const groupRows = (text) => (typeof text !== 'string' || /^ps failed/.test(text) ? -1 : text.split('\n').length - 1);
async function a2iaRun(root, sig, what) {
    const c = mkCase(IAT, { hold: HOLD(IAT), detach: true });
    let dpid = null;
    try {
        const r = await runTool({ root, t: IAT, c, args: c.args(), sig, what });
        dpid = dpidOf(c);
        const p = a1Problems(IAT, sig, r);
        const left = ls(c.tmp);
        if (left.length !== 0) p.push(`TMPDIR holds ${JSON.stringify(left)}, want []`);
        if (groupRows(r.psExit) !== 0) p.push(`the tool's group ${r.pgid} at its exit, want empty:\n${r.psExit}`);
        if (dpid === null) p.push('no dpid: the detached holder never started');
        else if (isDead(dpid)) p.push(`the detached holder ${dpid} was already dead at tool exit (not a real holder)`);
        else {
            try { process.kill(dpid, 'SIGKILL'); } catch { /* raced */ }
            const t0 = Date.now();
            while (!isDead(dpid) && Date.now() - t0 < 2000) await sleep(20);
            if (!isDead(dpid)) p.push(`the detached holder ${dpid} is alive 2 s after its SIGKILL`);
            else DPIDS.delete(dpid);
            const g = psGroup(dpid);
            if (groupRows(g) !== 0) p.push(`the holder's group ${dpid} after its SIGKILL, want empty:\n${g}`);
        }
        const g2 = psGroup(r.pgid);
        if (groupRows(g2) !== 0) p.push(`the tool's group ${r.pgid} after the holder's SIGKILL, want empty:\n${g2}`);
        return { r, p };
    } finally {
        if (dpid === null) dpid = dpidOf(c);
        // this run's holder
        if (dpid !== null && !isDead(dpid)) { try { process.kill(dpid, 'SIGKILL'); } catch { /* gone */ } }
    }
}
test('A2-ia-20 detached fd holder: 20 cycles x 3 signals, A1 oracle, TMPDIR [], groups empty, holder real, 20/20 clean',
    { skip }, async (t) => {
        let clean = 0, late = 0;
        const bad = [];
        for (let cycle = 1; cycle <= 20; cycle++) {
            const runs = await Promise.all(SIGS.map((sig) => a2iaRun(LIVE(IAT), sig,
                `ia SIG${sig} detach cycle ${cycle}`)));
            late += runs.filter(({ r }) => r.ms > 10000).length;
            const pc = runs.flatMap(({ r, p }, i) => p.map((x) => `cycle ${cycle} SIG${SIGS[i]}: ${x}\n${msg(r)}`));
            if (pc.length === 0) clean++;
            else bad.push(...pc);
        }
        t.diagnostic(`A2-ia-20: ${clean}/20 clean cycles`);
        t.diagnostic(`A2-ia-20: ${late}/60 signals exited after 10 s (REPORTED)`);   // IA-CI20: gates nothing
        assert.deepEqual(bad, []);
        assert.equal(clean, 20);
    });
test('A2-ia-20 control: one SIGTERM cycle of the same oracle on the A1o-ia mutant (_sig die made `:`) fails it by name',
    { skip }, async (t) => {
        const m = mutant(IAT, 'live', 'ia _sig die dropped', [['\n  die "interrupted (SIG$1)"\n}', '\n  :\n}']]);
        const { r, p } = await a2iaRun(m, 'TERM', 'ia _sig mutant SIGTERM detach');
        t.diagnostic(`A2-ia-20 control: ${p.join('; ')}`);
        assert.ok(p.includes(`"${IAT}: interrupted (SIGTERM)" appears 0 times, want 1`), `${p.join('; ')}\n${msg(r)}`);
    });
// ---- IA-CI20 (ruling Q-IA144-CI20 (a), A26 Q-CI20-TWIN "Both a + b"): the ia limit, its pin, its oracle rows, its twin ----
test('CI20 ia limit: the live root\'s TIMEOUT line matched once, default 15 -> ia limit 20000 ms; --timeout 7 -> 12000; other tools 10000', () => {
    assert.equal([...rd(LIVE(IAT)).matchAll(IA_TO_RE)].length, 1);
    assert.equal(IA_TO_DEFAULT, 15);
    assert.equal(a1Limit(IAT, []), 20000);
    assert.equal(a1Limit(IAT, ['--node', 'n', '--timeout', '7', 'm.mjs']), 12000);
    for (const t of SIG_NAMES) if (t !== IAT) assert.equal(a1Limit(t, undefined), 10000, t);
    assert.throws(() => a1Limit(IAT, undefined), /fail closed/);
    assert.throws(() => iaDefaultTimeout('TIMEOUT=15\nTIMEOUT=16\n'), /exactly 1/);
    assert.throws(() => iaDefaultTimeout('TIMEOUT=0\n'), /outside 1\.\.300/);
    assert.throws(() => iaDefaultTimeout('TIMEOUT=301\n'), /outside 1\.\.300/);
    for (const a of [['--timeout=7'], ['--timeout'], ['--timeout', 'x'], ['--timeout', '0'], ['--timeout', '301'],
        ['--timeout', '7', '--timeout', '7']]) assert.throws(() => a1Limit(IAT, a), /a1Limit: /, JSON.stringify(a));
});
// a synthetic run that passes every A1 leg but the clock
const ci20Run = (t, ms) => ({ status: 2, signal: null, stdout: '', stderr: `${t}: interrupted (SIGTERM)\nVERDICT NO-VERDICT\n`, driverDead: true, ms, args: [] });
test('CI20 oracle ia 20001 ms: exactly one problem, the OVERRUN with limit 20000 ms', () => {
    assert.deepEqual(a1Problems(IAT, 'TERM', ci20Run(IAT, 20001)), ['OVERRUN: the tool exited 20001 ms after the signal, limit 20000 ms']);
});
test('CI20 oracle ia 20000 ms: no problem (the bound is inclusive)', () => {
    assert.deepEqual(a1Problems(IAT, 'TERM', ci20Run(IAT, 20000)), []);
});
test('CI20 oracle ic-diff 10001 ms: the other tools keep limit 10000 ms', () => {
    assert.deepEqual(a1Problems('ic-diff', 'TERM', ci20Run('ic-diff', 10001)), ['OVERRUN: the tool exited 10001 ms after the signal, limit 10000 ms']);
});
// must fail: the signal is served (driver group killed, interrupted once, rc 2), but 25 s late, past the 20 s ia limit and
// past the 15 s watchdog; the anchor is ia's own _sig (the prologue's has an unquoted $FINAL), exact-once
const IA_SIG_GUARD = '_sig() {\n  [[ -z "$FINAL" ]] || return 0\n';
test('CI20 twin: ia with `sleep 25` in its _sig after the FINAL guard serves SIGTERM late -> the only problem is the OVERRUN, limit 20000 ms',
    { skip }, async (t) => {
        const m = mutant(IAT, 'live', 'ia _sig sleep 25', [[IA_SIG_GUARD, `${IA_SIG_GUARD}  sleep 25\n`]]);
        const c = holdCase(IAT);
        const r = await runTool({ root: m, t: IAT, c, args: c.args(), sig: 'TERM', what: 'ia _sig sleep 25 SIGTERM' });
        const p = a1Problems(IAT, 'TERM', r);
        t.diagnostic(`CI20 twin: ${p.join('; ')}`);
        assert.equal(p.length, 1, `${p.join('; ')}\n${msg(r)}`);
        assert.match(p[0], /^OVERRUN: the tool exited [0-9]+ ms after the signal, limit 20000 ms$/, `${p.join('; ')}\n${msg(r)}`);
    });
// no sig_arm-dropped mutant for A2: a killed bash still runs its EXIT trap (bash 3.2 measured: the trap cleans TMPDIR), so such a mutant
// does not leak; the bb old twin above is the only retention tooth the spec names (the other four are regression pins here).

// ======================================================= A3 =======================================================
function a3Problems(t, c) {
    const f = join(c.out, 'report.txt');
    if (!existsSync(f)) return [`${f} does not exist`];
    const rep = rd(f);
    const p = [];
    const want = `${t}: interrupted (SIGTERM)\nVERDICT NO-VERDICT\n`;
    if (!rep.endsWith(want)) p.push(`report.txt does not end with ${JSON.stringify(want)}: tail ${JSON.stringify(rep.slice(-120))}`);
    const nv = (rep.match(/^VERDICT \S+$/gm) || []).length;
    if (nv !== 1) p.push(`${nv} VERDICT lines in report.txt, want 1`);
    return p;
}
for (const t of NAMES) {
    test(`A3 ${SHORT[t]} --out: SIGTERM leaves report.txt ending "interrupted (SIGTERM)" + VERDICT NO-VERDICT, 1 VERDICT line`, { skip }, async () => {
        const c = holdCase(t);
        const r = await runTool({ root: LIVE(t), t, c, args: c.args(['--out', c.out]), sig: 'TERM', what: `${t} --out SIGTERM` });
        assert.deepEqual(a3Problems(t, c), [], msg(r));
    });
    test(`A3 OLD twin ${SHORT[t]}: the ${OLD_SHA} root's report.txt lacks the interrupted ending`, { skip: OLDSKIP }, async () => {
        const c = oldHoldCase(t);
        const r = await runTool({ root: oldRoot(t), t, c, args: c.args(['--out', c.out]), sig: 'TERM', what: `old ${t} --out SIGTERM` });
        assert.ok(a3Problems(t, c).length > 0, `the old root passed the A3 oracle\n${msg(r)}`);
    });
}

// ================================================= A4 / A5 (injection) =================================================
const INJ_A4 = 'sh -c "exit 2"\n';
const INJ_A5 = 'FINAL=1; kill -TERM $$; exit 1\n';
function injected(t, base, inj) { return mutant(t, base, `inject ${inj.trim()}`, [[ANCHOR, ANCHOR + inj]]); }
function runInjected(root, t) {
    const c = mkCase(t);
    return spawn(BASH, [root], { cwd: c.cwd, env: cleanEnv({ TMPDIR: c.tmp }), stdio: ['ignore', 'pipe', 'pipe'] }, `${t} injected`, 60000);
}
for (const t of NAMES) {
    const want = `${t}: unexpected error (exit 2)\nVERDICT NO-VERDICT\n`;
    test(`A4 ${SHORT[t]}: an rc-2 abort that is not a die -> rc 2, stderr exactly the unexpected-error line + VERDICT NO-VERDICT`, { skip }, () => {
        const r = runInjected(injected(t, 'live', INJ_A4), t);
        assert.equal(r.status, 2, msg(r));
        assert.equal(r.stderr, want, msg(r));
    });
    test(`A4 OLD twin ${SHORT[t]}: the same injection into the ${OLD_SHA} root gives EMPTY stderr`, { skip: OLDSKIP }, () => {
        const r = runInjected(injected(t, 'old', INJ_A4), t);
        assert.equal(r.status, 2, msg(r));
        assert.equal(r.stderr, '', msg(r));
        assert.notEqual(r.stderr, want);
    });
    test(`A5 ${SHORT[t]}: a signal after FINAL=1 -> rc 1, no interrupted text`, { skip }, () => {
        const r = runInjected(injected(t, 'live', INJ_A5), t);
        assert.equal(r.status, 1, msg(r));
        assert.equal(r.signal, null, msg(r));
        assert.doesNotMatch(r.stdout + r.stderr, /interrupted/, msg(r));
    });
    test(`A5 OLD twin ${SHORT[t]}: the same injection into the ${OLD_SHA} root ends by the signal (SIGTERM or 143), never rc 1`, { skip: OLDSKIP }, () => {
        const r = runInjected(injected(t, 'old', INJ_A5), t);
        assert.ok(r.signal === 'SIGTERM' || r.status === 143, msg(r));
        assert.notEqual(r.status, 1, msg(r));
    });
}

// ======================================================= STDIN =======================================================
const STDIN_BYTES = 'b70-stdin: line one\nline two 0123456789\n';
// catstdin: true = the first driver call AND the first probe call copy stdin (bb, ad, dd, ic); 'probe' = only the first probe call (ibd:
// its trace run would otherwise eat the pipe); where = 'first' (stdin.bin) or 'second' (stdin2.bin, the probe)
function stdinRun(root, t, { args = null, catstdin = true, where = 'first' } = {}) {
    const c = mkCase(t, { catstdin });
    const r = capSync(BASH, [root, ...(args ? args(c) : c.args())], { encoding: 'utf8', env: cleanEnv({ TMPDIR: c.tmp }), cwd: c.cwd, input: STDIN_BYTES, maxBuffer: 1 << 26 }, 60000, `${t} stdin`);
    const f = join(c.dir, where === 'first' ? 'stdin.bin' : 'stdin2.bin');
    assert.ok(existsSync(f), `the ${where} copy never happened (no ${f})\n${msg(r)}\nlog: ${rd(join(c.dir, 'log'))}`);
    const f1 = join(c.dir, 'stdin.bin'), f2 = join(c.dir, 'stdin2.bin');
    return { r, got: existsSync(f1) ? readFileSync(f1, 'utf8') : null, got2: existsSync(f2) ? readFileSync(f2, 'utf8') : null };
}
const IBD_PROBE_ARGS = (c) => ['--node', c.node, '--tiers', 'turbo', '--fn', 'read.set', c.a, c.b];   // no --no-bytecode: the probe runs
// the run / probe site text, per tool (a count-checked LINE fragment; ibd has two `<&0 &` sites, bb and ad one)
const SITE = {
    'deopt-diff': ' <&0 &', 'ic-diff': ' <&0 &',
    'allocation-diff': '>"$T/run.out" <&0 &',
    'bytecode-budget': '>"$BB_TMP" 2>&1 <&0 &',
    'inlining-budget-diff.trace': '>"$raw" 2>&1 <&0 &',
    'inlining-budget-diff.probe': '>"$IBD_TMP" 2>&1 <&0 &',
};
const unsite = (from) => [from, from.replace(' <&0 &', ' &')];
for (const t of NAMES) {
    const ad = t === 'allocation-diff', bb = t === 'bytecode-budget', ibd = t === 'inlining-budget-diff';
    test(`STDIN ${SHORT[t]}: the first ${bb ? 'probe' : 'driver'} run sees exactly the caller's stdin bytes${bb ? ' (the base_list -e call keeps its documented /dev/null)' : ''}`, { skip }, () => {
        const { r, got, got2 } = stdinRun(LIVE(t), t);
        if (bb) {
            assert.equal(got, '', `bb base_list (-e call) stdin is /dev/null (usage text: "stdin /dev/null")\n${msg(r)}`);
            assert.equal(got2, STDIN_BYTES, `bb first probe run\n${msg(r)}`);
        } else {
            assert.equal(got, STDIN_BYTES, msg(r));
        }
    });
    const site = ibd ? SITE['inlining-budget-diff.trace'] : SITE[t];
    test(`STDIN mutant ${SHORT[t]} (the ${bb ? 'probe' : 'run'} site's " <&0 &" -> " &"): ${bb ? 'the first probe' : 'the first driver run'} sees 0 bytes`, { skip }, () => {
        const m = mutant(t, 'live', 'no <&0', [unsite(site)]);
        const { r, got, got2 } = stdinRun(m, t);
        assert.equal(bb ? got2 : got, '', msg(r));
    });
    if (ad || bb) {
        test(`STDIN pin ${SHORT[t]}: the ${OLD2_SHA} root (run / probe still inside $( ), stdin inherited) reads the caller's bytes`, { skip: OLD2SKIP }, () => {
            const { r, got, got2 } = stdinRun(oldRoot2(t), t);
            assert.equal(bb ? got2 : got, STDIN_BYTES, `a regression pin: the old twin already read them\n${msg(r)}`);
        });
    }
}
// ibd's bytecode probe (G-SIG-2): the trace run does not copy stdin (STDIN_ON=probe), so the FIRST probe call is the reader
test('STDIN ibd probe: the first bytecode probe run sees exactly the caller\'s stdin bytes', { skip }, () => {
    const { r, got2 } = stdinRun(LIVE('inlining-budget-diff'), 'inlining-budget-diff', { args: IBD_PROBE_ARGS, catstdin: 'probe', where: 'second' });
    assert.equal(got2, STDIN_BYTES, msg(r));
});
test('STDIN mutant ibd probe (the probe site\'s " <&0 &" -> " &"; the trace site stays): the first bytecode probe sees 0 bytes', { skip }, () => {
    const m = mutant('inlining-budget-diff', 'live', 'no <&0 on probe', [unsite(SITE['inlining-budget-diff.probe'])]);
    const { r, got2 } = stdinRun(m, 'inlining-budget-diff', { args: IBD_PROBE_ARGS, catstdin: 'probe', where: 'second' });
    assert.equal(got2, '', msg(r));
});
test(`STDIN pin ibd probe: the ${OLD2_SHA} root's first bytecode probe (inside $( ), stdin inherited) reads the caller's bytes`, { skip: OLD2SKIP }, () => {
    const { r, got2 } = stdinRun(oldRoot2('inlining-budget-diff'), 'inlining-budget-diff', { args: IBD_PROBE_ARGS, catstdin: 'probe', where: 'second' });
    assert.equal(got2, STDIN_BYTES, `a regression pin\n${msg(r)}`);
});

// ======================================================= A4 (ad append fail-closed, G-SIG-2) =======================================================
// `ulimit -f 32` (a 32 KiB file-size limit; bash counts 1024-byte blocks, POSIX mode 512: 16 / 32 KiB, both under the 64 KiB append) with
// SIGXFSZ ignored makes the append fail with EFBIG, as a full TMPDIR does. The tool runs under a bash -c wrapper (limits are inherited).
function a4Run(root) {
    const t = 'allocation-diff';
    const c = mkCase(t);
    const r = spawn(BASH, ['-c', "ulimit -f 32; trap '' XFSZ; exec \"$0\" \"$@\"", BASH, root, '--node', c.node, '--zero', '--runs', '3', c.a], { cwd: c.cwd, env: cleanEnv({ TMPDIR: c.tmp }), stdio: ['ignore', 'pipe', 'pipe'] }, 'ad append fail', 60000);
    return { r, c };
}
const A4_LINE = '  NO-VERDICT -- driver: cannot read driver output in run 1 (append exited 1)';
test('A4 ad: a failing 64 KiB append -> rc 2, the NO-VERDICT append line in run 1, TMPDIR empty', { skip }, () => {
    const { r, c } = a4Run(LIVE('allocation-diff'));
    assert.equal(r.status, 2, msg(r));
    assert.ok(r.stdout.split('\n').includes(A4_LINE), `want the line ${JSON.stringify(A4_LINE)}\n${msg(r)}`);
    assert.deepEqual(ls(c.tmp), [], msg(r));
});
test(`A4 OLD twin ${OLD2_SHA} ad: the same limits do not give the append NO-VERDICT (run 1 is the unparseable reason)`, { skip: OLD2SKIP }, () => {
    const { r } = a4Run(oldRoot2('allocation-diff'));
    // the fake driver writes no @@LITE-MARK, so rc is 2 on every build here; the tooth is the run-1 reason: the append line is absent
    assert.ok(r.stdout.includes('driver: unparseable --trace-gc output in run 1'), `want the unparseable reason\n${msg(r)}`);
    assert.ok(!r.stdout.includes(A4_LINE) && !/append exited/.test(r.stdout), msg(r));
});
test('A4 tooth ad: a mutant dropping the 64 KiB append line gives no append NO-VERDICT (run 1 is the unparseable reason)', { skip }, () => {
    const m = mutant('allocation-diff', 'live', 'no append', [['  { printf \'%65536s\' \'\' >>"$T/run.out"; } 2>/dev/null || ar=$?\n', '']]);
    const { r } = a4Run(m);
    // the fake driver writes no @@LITE-MARK, so rc is 2 on every build here; the tooth is the run-1 reason: the append line is absent
    assert.ok(r.stdout.includes('driver: unparseable --trace-gc output in run 1'), `want the unparseable reason\n${msg(r)}`);
    assert.ok(!r.stdout.includes(A4_LINE) && !/append exited/.test(r.stdout), msg(r));
});

// ======================================================= H (-h) =======================================================
for (const t of NAMES) {
    const run = (root, flag) => { const c = mkCase(t); return spawn(BASH, [root, flag], { cwd: c.cwd, env: cleanEnv({ TMPDIR: c.tmp }) }, `${t} ${flag}`, 60000); };
    test(`H ${SHORT[t]}: -h and --help give rc 2 with EMPTY stderr`, { skip }, () => {
        for (const flag of ['-h', '--help']) {
            const r = run(LIVE(t), flag);
            assert.equal(r.status, 2, `${flag}\n${msg(r)}`);
            assert.equal(r.stderr, '', `${flag}\n${msg(r)}`);
            assert.ok(r.stdout.length > 0, `${flag}: usage text on stdout`);
        }
    });
    test(`H regression pin ${SHORT[t]}: the ${OLD_SHA} root also gives rc 2 with EMPTY stderr on -h / --help`, { skip: OLDSKIP }, () => {
        for (const flag of ['-h', '--help']) {
            const r = run(oldRoot(t), flag);
            assert.equal(r.status, 2, `${flag}\n${msg(r)}`);
            assert.equal(r.stderr, '', `${flag}\n${msg(r)}`);
        }
    });
    test(`H mutant ${SHORT[t]} (DIED=1 dropped from the -h line): -h prints "unexpected error"`, { skip }, () => {
        const m = mutant(t, 'live', 'no DIED on -h', [['usage; DIED=1; exit 2', 'usage; exit 2']]);
        const r = run(m, '-h');
        assert.equal(r.stderr, `${t}: unexpected error (exit 2)\nVERDICT NO-VERDICT\n`, msg(r));
    });
}

// ---- ROW T (b72 CI-HANG, ASSERTION 5): no operand-less `wait` command (a text gate; no spawn) ----
// An operand-less wait waits for every child of the shell, a killed one or not; _sig reaps by pid (lib/prologue.sh). A `wait`
// counts when it stands in command position (line start, after ; & | { ( ! or then / do / else / elif / if / while / until) and
// is followed by the end of the line, a ; & | ) } or a redirection: no operand. Whole comment lines are skipped (a trailing comment
// is scanned: a false hit is loud). The twin is `git show aed6684:<f>` (b72's parent: `wait 2>/dev/null || true` in _sig, once
// in lib/prologue.sh and once per root).
const PRE_SHA = 'aed6684';
const PRESKIP = skipFor(haveSha(PRE_SHA));
const T_FILES = ['lib/prologue.sh', ...SIG_NAMES.map((t) => `${t}.sh`)];   // Q-B103-SIGTEXT (a): shape-diff.sh joins the live list; code-size-diff.sh too (csd-130 A13 (ii))
const T_TWIN_FILES = ['lib/prologue.sh', ...NAMES.map((t) => `${t}.sh`)];   // the aed6684 twin has no shape-diff.sh / code-size-diff.sh
const T_RE = /(?:^|[;&|{(!]|\b(?:then|do|else|elif|if|while|until)\b)\s*wait(?=\s*(?:$|[;&|)}]|\d*[<>]))/g;
function bareWaits(src) {   // -> [{ n, line }] one per operand-less wait command
    const hits = [];
    src.split('\n').forEach((line, i) => {
        if (/^\s*#/.test(line)) return;
        for (const m of line.matchAll(T_RE)) hits.push({ n: i + 1, line, at: m.index });
    });
    return hits;
}
const T_MATCH = ['wait', 'wait;', 'x && wait', '{ wait; }', 'wait 2>/dev/null || true', 'wait >/dev/null'];
const T_NOMATCH = ['wait "$p"', 'wait $SIG_PID', '# wait', 'drv_wait', 'await x', 'wait_for'];
test('T synthetic: the 6 must-match lines give exactly 1 hit each (6), the 6 must-not lines give 0', () => {
    const per = T_MATCH.map((l) => bareWaits(l).length);
    assert.deepEqual(per, [1, 1, 1, 1, 1, 1], `must-match per line: ${JSON.stringify(T_MATCH)}`);
    assert.equal(bareWaits(T_MATCH.join('\n')).length, 6, 'must-match total');
    const not = T_NOMATCH.map((l) => bareWaits(l).length);
    assert.deepEqual(not, [0, 0, 0, 0, 0, 0], `must-not per line: ${JSON.stringify(T_NOMATCH)}`);
    assert.equal(bareWaits(T_NOMATCH.join('\n')).length, 0, 'must-not total');
});
test('T live: 0 operand-less wait commands in lib/prologue.sh and the 10 roots (shape-diff.sh, code-size-diff.sh, import-audit.sh, heap-count-diff.sh, ir-diff.sh included)', () => {
    const hits = T_FILES.flatMap((f) => bareWaits(rd(join(PKG, f))).map((h) => `${f}:${h.n}: ${h.line}`));
    assert.equal(hits.length, 0, `operand-less wait:\n${hits.join('\n')}`);
});
test(`T twin ${PRE_SHA}: exactly 6 operand-less wait commands (1 in lib/prologue.sh, 1 per root; the live gate is red there)`, { skip: PRESKIP }, () => {
    const per = T_TWIN_FILES.map((f) => {
        const g = spawn('git', ['show', `${PRE_SHA}:${f}`], { cwd: PKG }, `git show ${PRE_SHA}:${f}`, 30000);
        assert.equal(g.status, 0, `git show ${PRE_SHA}:${f} failed (CI_STRICT: an unreachable pin is a failure)`);
        return bareWaits(g.stdout).length;
    });
    assert.deepEqual(per, [1, 1, 1, 1, 1, 1], `per file ${JSON.stringify(T_TWIN_FILES)}`);
    assert.equal(per.reduce((a, b) => a + b, 0), 6);
});
test('T tooth sd: an in-memory shape-diff.sh with _sig\'s reap made operand-less (wait "$p" -> wait) gives exactly 1 hit, in shape-diff.sh', () => {
    const src = once(rd(LIVE('shape-diff')), 'for p in $k; do wait "$p" 2>/dev/null || true; done', 'for p in $k; do wait 2>/dev/null || true; done', 'sd T tooth');
    const hits = T_FILES.flatMap((f) => bareWaits(f === 'shape-diff.sh' ? src : rd(join(PKG, f))).map((h) => f));
    assert.deepEqual(hits, ['shape-diff.sh']);
});

// ---- ROW TR (b96, PLAN-GA ASSERTION 1): an EXIT trap runs `set +e` BEFORE its `rm` (a text gate; no spawn) ----
// A `trap "` line (whole comment lines skipped) that holds an rm command is an OFFENDER when that rm stands before its `set +e`
// (or there is no `set +e`): a failing rm under set -e ends the trap with rc 1 before `(exit $rc)` restores the run's code.
// Live (10 roots + lib/*.sh): exactly 17 trap lines with rm (8 + sd 2 + csd 2 + import-audit.sh's ia_exit_chain 1
// + hcd 2 + ir 2), 0 offenders. The `git show 65e500c:<f>` twin has exactly 6 offenders
// (ad 2, dd 2, ic 2; bb and ibd already had the order right). Synthetic lists pin the matcher (6 offender shapes match, the bb
// and ibd shapes do not). An unreachable pin FAILs under CI_STRICT.
const TR_FILES = [...readdirSync(join(PKG, 'lib')).filter((f) => f.endsWith('.sh')).sort().map((f) => `lib/${f}`), ...SIG_NAMES.map((t) => `${t}.sh`)];   // + shape-diff.sh (Q-B103-SIGTEXT (a)), + code-size-diff.sh (csd-130); the 65e500c twin list stays NAMES
function rmTraps(src) {   // -> [{ n, line, bad }] one per `trap "` line holding an rm command
    const hits = [];
    src.split('\n').forEach((line, i) => {
        if (/^\s*#/.test(line) || !/\btrap\s+"/.test(line)) return;
        const rm = line.search(/(?:^|[;&|{(\s"])rm\s+-/);
        if (rm < 0) return;
        const se = line.indexOf('set +e');
        hits.push({ n: i + 1, line, bad: se < 0 || rm < se });
    });
    return hits;
}
const TR_BAD = [
    'trap "st_rc=\\$?; rm -rf \\"\\$ST_D\\"; set +e; (exit \\$st_rc); $old" EXIT',
    'trap "t_rc=\\$?; if [[ -n \\"\\$T\\" ]]; then rm -rf \\"\\$T\\"; fi; set +e; (exit \\$t_rc); $OLD_TRAP" EXIT',
    'trap "st_rc=\\$?; [[ -z \\$RUN_TMP ]] || rm -f -- \\"\\$RUN_TMP\\"; set +e; (exit \\$st_rc); $old" EXIT',
    '  trap "st_rc=\\$?; rm -rf \\"\\$ST_D\\"; set +e; (exit \\$st_rc); $old" EXIT',
    '  trap "ic_rc=\\$?; if [[ -n \\$IC_TMP ]]; then rm -rf \\"\\$IC_TMP\\"; fi; set +e; (exit \\$ic_rc); $IC_OLD" EXIT',
    'trap "x=\\$?; rm -f a" EXIT',
];
const TR_OK = [
    'trap "bb_rc=\\$?; set +e; [[ -z \\$BB_TMP ]] || rm -f -- \\"\\$BB_TMP\\"; (exit \\$bb_rc); $old" EXIT',
    'trap "ibd_rc=\\$?; set +e; [[ -z \\$IBD_TMP ]] || rm -f -- \\"\\$IBD_TMP\\"; (exit \\$ibd_rc); $old" EXIT',
];
test('TR synthetic: the 6 offender shapes match (bad), the bb and ibd shapes are rm traps but not bad, a comment line and an rm-less trap give none', () => {
    assert.deepEqual(TR_BAD.map((l) => rmTraps(l).map((h) => h.bad)), TR_BAD.map(() => [true]));
    assert.deepEqual(TR_OK.map((l) => rmTraps(l).map((h) => h.bad)), TR_OK.map(() => [false]));
    assert.equal(rmTraps('# trap "x=\\$?; rm -rf a; set +e" EXIT').length, 0);
    assert.equal(rmTraps('trap "set +e; echo hi" EXIT').length, 0);
});
test('TR live: exactly 17 trap lines with rm over the 10 roots (shape-diff.sh: 2, code-size-diff.sh: 2, import-audit.sh: 1, heap-count-diff.sh: 2, ir-diff.sh: 2) and lib/*.sh, 0 with rm before set +e', () => {
    const all = TR_FILES.flatMap((f) => rmTraps(rd(join(PKG, f))).map((h) => ({ f, ...h })));
    assert.equal(all.filter((h) => h.f === 'shape-diff.sh').length, 2, 'shape-diff.sh trap lines with rm');
    assert.equal(all.filter((h) => h.f === 'code-size-diff.sh').length, 2, 'code-size-diff.sh trap lines with rm (self-test, main run)');
    assert.equal(all.filter((h) => h.f === 'import-audit.sh').length, 1,
        'import-audit.sh trap lines with rm (ia_exit_chain)');
    assert.equal(all.filter((h) => h.f === 'heap-count-diff.sh').length, 2,
        'heap-count-diff.sh trap lines with rm (self-test, main run)');
    assert.equal(all.filter((h) => h.f === 'ir-diff.sh').length, 2, 'ir-diff.sh trap lines with rm (self-test, main run)');
    assert.equal(all.length, 17, `trap lines with rm: ${JSON.stringify(all.map((h) => `${h.f}:${h.n}`))}`);
    const bad = all.filter((h) => h.bad).map((h) => `${h.f}:${h.n}: ${h.line}`);
    assert.equal(bad.length, 0, `rm before set +e:\n${bad.join('\n')}`);
});
test('TR tooth sd: an in-memory shape-diff.sh with the main-run trap\'s rm moved before set +e adds exactly 1 offender (17 lines, 1 bad, in shape-diff.sh)', () => {
    const from = 'sd_rc=\\$?; set +e; if [[ -n \\$TMP_DIR && -d \\$TMP_DIR ]]; then rm -rf -- \\"\\$TMP_DIR\\"; fi; (exit';
    const to = 'sd_rc=\\$?; if [[ -n \\$TMP_DIR && -d \\$TMP_DIR ]]; then rm -rf -- \\"\\$TMP_DIR\\"; fi; set +e; (exit';
    const src = once(rd(LIVE('shape-diff')), from, to, 'sd TR tooth');
    const all = TR_FILES.flatMap((f) => rmTraps(f === 'shape-diff.sh' ? src : rd(join(PKG, f))).map((h) => ({ f, ...h })));
    assert.equal(all.length, 17);   // the live 17 (csd-130: + code-size-diff.sh's 2; ia-140: + import-audit.sh's 1; + heap-count-diff.sh's 2; + ir-diff.sh's 2)
    assert.deepEqual(all.filter((h) => h.bad).map((h) => h.f), ['shape-diff.sh']);
});
test('TR tooth ia: an in-memory import-audit.sh with ia_exit_chain\'s rm moved before set +e adds exactly 1 offender '
    + '(17 lines, 1 bad, in import-audit.sh)', () => {
    const from = 'ia_rc=\\$?; set +e; [[ -z \\$TMP_DIR || ! -d \\$TMP_DIR ]] || rm -rf -- \\"\\$TMP_DIR\\"; (exit';
    const to = 'ia_rc=\\$?; [[ -z \\$TMP_DIR || ! -d \\$TMP_DIR ]] || rm -rf -- \\"\\$TMP_DIR\\"; set +e; (exit';
    const src = once(rd(LIVE('import-audit')), from, to, 'ia TR tooth');
    const all = TR_FILES.flatMap((f) => rmTraps(f === 'import-audit.sh' ? src : rd(join(PKG, f)))
        .map((h) => ({ f, ...h })));
    assert.equal(all.length, 17);
    assert.deepEqual(all.filter((h) => h.bad).map((h) => h.f), ['import-audit.sh']);
});
test('TR tooth hcd: an in-memory heap-count-diff.sh with the main-run trap\'s rm moved before set +e adds exactly 1 offender '
    + '(17 lines, 1 bad, in heap-count-diff.sh)', () => {
    const from = `t_rc=\\$?; set +e; ${HC_TRAP_RM}(exit`;
    const to = `t_rc=\\$?; ${HC_TRAP_RM}set +e; (exit`;
    const src = once(rd(LIVE(HCT)), from, to, 'hcd TR tooth');
    const all = TR_FILES.flatMap((f) => rmTraps(f === 'heap-count-diff.sh' ? src : rd(join(PKG, f)))
        .map((h) => ({ f, ...h })));
    assert.equal(all.length, 17);
    assert.deepEqual(all.filter((h) => h.bad).map((h) => h.f), ['heap-count-diff.sh']);
});
test('TR tooth ir: an in-memory ir-diff.sh with the main-run trap\'s rm moved before set +e adds exactly 1 offender '
    + '(17 lines, 1 bad, in ir-diff.sh)', () => {
    const src = irEdit(`ird_rc=\\$?; set +e; ${IR_TRAP_RM}(exit`, `ird_rc=\\$?; ${IR_TRAP_RM}set +e; (exit`, 'ir TR tooth');
    const all = TR_FILES.flatMap((f) => rmTraps(f === 'ir-diff.sh' ? src : rd(join(PKG, f)))
        .map((h) => ({ f, ...h })));
    assert.equal(all.length, 17);
    assert.deepEqual(all.filter((h) => h.bad).map((h) => h.f), ['ir-diff.sh']);
});
test(`TR twin ${B95_SHA}: exactly 8 trap lines with rm, exactly 6 offenders (ad 2, dd 2, ic 2; the live gate is red there)`, { skip: B95SKIP }, () => {
    const lt = spawn('git', ['ls-tree', '--name-only', B95_SHA, 'lib/'], { cwd: PKG }, `git ls-tree ${B95_SHA} lib/`, 30000);
    assert.equal(lt.status, 0, `git ls-tree ${B95_SHA} lib/ failed (CI_STRICT: an unreachable pin is a failure)`);
    const twinFiles = [...lt.stdout.split('\n').filter((f) => f.endsWith('.sh')), ...NAMES.map((t) => `${t}.sh`)];
    const all = twinFiles.flatMap((f) => {
        const g = spawn('git', ['show', `${B95_SHA}:${f}`], { cwd: PKG }, `git show ${B95_SHA}:${f}`, 30000);
        assert.equal(g.status, 0, `git show ${B95_SHA}:${f} failed (CI_STRICT: an unreachable pin is a failure)`);
        return rmTraps(g.stdout).map((h) => ({ f, ...h }));
    });
    assert.equal(all.length, 8);
    const per = {};
    for (const h of all) if (h.bad) per[h.f] = (per[h.f] || 0) + 1;
    assert.deepEqual(per, { 'allocation-diff.sh': 2, 'deopt-diff.sh': 2, 'ic-diff.sh': 2 });
});

// ---- ROW PSUB (b72 CI-HANG; final-review finding lib-opus-c-1, reproduced at aed6684): the trap's reap never waits for a
// process substitution. On bash >= 5 an operand-less `wait` also waits for a live `< <( )` writer that nobody drains (the
// trap has INT / TERM / HUP ignored): the old _sig hangs until SIGKILL; bash 3.2 exits 2 either way, so the row is only
// meaningful on bash >= 5 (bash 3.2 runs nothing here). Per root, a copy with ONE line injected right before its first
// options line (after sig_arm and lib/common.sh): `echo $$ >"$PSUB_PIDF"; while IFS= read -r l; do kill -TERM $$; done < <(yes x |
// head -c 2000000)` (the pid file names the group even when capSync throws).
// No args reach anything else. capSync, killSignal SIGKILL (spawnSync blocks the loop; the trapped tool ignores SIGTERM), cap
// 10000 ms, detached (own group). Want: rc 2, signal null, stderr exactly `<tool>: interrupted (SIGTERM)\nVERDICT NO-VERDICT\n`,
// no timeout; the group is empty within 3000 ms (the writer dies of SIGPIPE once bash is gone), then a SIGKILL of the own group
// (law 10). Twin: the same injection into `git show aed6684:<root>` is a named timeout (red). bash 5: $LITEUTILS_BASH5, else
// the first of /opt/homebrew/Cellar/bash/*/bin/bash, /usr/local/Cellar/bash/*/bin/bash, /bin/bash, /usr/bin/bash with
// BASH_VERSINFO[0] >= 5; none: SKIP locally, FAIL under CI_STRICT on linux (ubuntu's /bin/bash is 5.x).
const PSUB_INJ = 'echo $$ >"$PSUB_PIDF"; while IFS= read -r l; do kill -TERM $$; done < <(yes x | head -c 2000000)\n';
const PSUB_ANCHOR = {
    'allocation-diff': 'ZERO=0; RUNS=5; NODE_BIN="${NODE:-node}"; V8FLAGS=""; OUT=""; SELFTEST=0; POS=(); GOTOPT=" "; REPORT=/dev/null; T=""\n',
    'bytecode-budget': 'FNLIST=""; MAXLIST=""; WANT_VER=""; RUNS=2; NODE_BIN="${NODE:-node}"; V8FLAGS=""; OUT=""\n',
    'deopt-diff': 'FNLIST=""; RUNS=3; NODE_BIN="${NODE:-node}"; V8FLAGS=""; OUT=""; SELFTEST=0; FIXTURES=""; POS=(); GOTOPT=" "; REPORT=/dev/null\n',
    'ic-diff': 'FNLIST=""; RUNS=3; NODE_BIN="${NODE:-node}"; V8FLAGS=""; OUT=""; SELFTEST=0; POS=(); GOTOPT=" "; REPORT=/dev/null',   // no \n: the twin (aed6684) line ends here, the live one adds ; OUT_NAMES="" (b74 F-C)
    'inlining-budget-diff': 'FNS="${ME:-m0}"; RUNS=3; TIERS="turbo,maglev"; ONLY=0; CONCURRENT=0; DRIVER=""; REPO=""\n',
};
function findBash5() {
    const cands = [];
    if (process.env.LITEUTILS_BASH5) cands.push(process.env.LITEUTILS_BASH5);
    for (const cel of ['/opt/homebrew/Cellar/bash', '/usr/local/Cellar/bash']) {
        if (existsSync(cel)) for (const v of ls(cel)) cands.push(join(cel, v, 'bin', 'bash'));
    }
    cands.push('/bin/bash', '/usr/bin/bash');
    for (const b of cands) {
        if (!existsSync(b)) continue;
        const r = spawn(b, ['-c', 'echo "${BASH_VERSINFO[0]}"'], {}, `${b} BASH_VERSINFO`, 30000);
        if (r.status === 0 && Number(r.stdout.trim()) >= 5) return b;
        if (process.env.LITEUTILS_BASH5 === b) return null;   // an explicit choice that is not bash >= 5: no silent fallback
    }
    return null;
}
const BASH5 = skip ? null : findBash5();
const B5SKIP = skip || (BASH5 !== null ? false : (CI_STRICT && process.platform === 'linux') ? false
    : `no bash >= 5 found (LITEUTILS_BASH5=${process.env.LITEUTILS_BASH5 ?? 'unset'}, Cellar, /bin/bash, /usr/bin/bash)`);
const PRE_TXT = {};
function preText(f) {
    if (PRE_TXT[f] !== undefined) return PRE_TXT[f];
    const g = spawn('git', ['show', `${PRE_SHA}:${f}`], { cwd: PKG }, `git show ${PRE_SHA}:${f}`, 30000);
    assert.equal(g.status, 0, `git show ${PRE_SHA}:${f} failed (CI_STRICT: an unreachable pin is a failure)`);
    return (PRE_TXT[f] = g.stdout);
}
function psubRoot(t, src) {
    const p = join(mk('psub'), `${t}.sh`);
    writeFileSync(p, once(src, PSUB_ANCHOR[t], PSUB_INJ + PSUB_ANCHOR[t], `${t} PSUB injection`)); chmodSync(p, 0o755);
    return p;
}
async function psubRun(t, root, what) {   // -> capSync result (rethrows its named timeout); the own group is gone either way
    let pid = null;
    const pidf = join(mk('psub-pid'), 'pid');
    try {
        let r = null, err = null;
        try { r = capSync(BASH5, [root], { encoding: 'utf8', env: cleanEnv({ TMPDIR: mk('psub-tmp'), PSUB_PIDF: pidf }), cwd: mk('psub-cwd'), stdio: ['ignore', 'pipe', 'pipe'], detached: true, killSignal: 'SIGKILL' }, 10000, what); }
        catch (e) { err = e; }
        if (existsSync(pidf)) pid = Number(rd(pidf).trim());
        assert.ok(Number.isInteger(pid) && pid > 0, `${what}: the injected line never wrote its pid (${err ? err.message : msg(r)})`);
        if (r !== null) assert.equal(r.pid, pid, `${what}: the pid file names another process`);
        const t0 = Date.now();
        let gone = false;
        while (!gone && Date.now() - t0 < 3000) {   // macOS: EPERM while the group holds only a zombie not yet reaped by launchd
            try { process.kill(-pid, 0); } catch (e) { gone = e.code === 'ESRCH'; if (!gone && e.code !== 'EPERM') throw e; }
            if (!gone) await sleep(20);
        }
        assert.ok(gone, `${what}: process group ${pid} still has members 3000 ms after the tool exited (the writer outlived bash)`);
        if (err) throw err;
        return r;
    } finally {
        if (pid !== null) { try { process.kill(-pid, 'SIGKILL'); } catch { /* group gone */ } }
    }
}
test(`PSUB bash >= 5 is available (${BASH5 ?? 'none'}): CI_STRICT on linux fails without one`, { skip: B5SKIP }, () => {
    assert.ok(BASH5 !== null, 'no bash >= 5: the PSUB rows cannot run');
});
for (const t of NAMES) {
    test(`PSUB ${SHORT[t]} (bash >= 5 only; 3.2 exits 2 on old and new): SIGTERM while a < <( ) writer is undrained -> rc 2, interrupted once, no hang`, { skip: B5SKIP }, async () => {
        const r = await psubRun(t, psubRoot(t, rd(LIVE(t))), `PSUB ${SHORT[t]} ${BASH5}`);
        assert.equal(r.timedOut, false, msg(r));
        assert.equal(r.status, 2, msg(r));
        assert.equal(r.signal, null, msg(r));
        assert.equal(r.stderr, `${t}: interrupted (SIGTERM)\nVERDICT NO-VERDICT\n`, msg(r));
    });
    test(`PSUB twin ${PRE_SHA} ${SHORT[t]} (bash >= 5): the old _sig's operand-less wait hangs on the writer -> named timeout`, { skip: B5SKIP || PRESKIP }, async () => {
        const what = `PSUB twin ${SHORT[t]} ${BASH5}`;
        await assert.rejects(psubRun(t, psubRoot(t, preText(`${t}.sh`)), what),
            (e) => { assert.match(String(e && e.message), new RegExp(`^${what.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')} timed out after 10000 ms \\(killed by SIGKILL\\)`)); return true; });
    });
}

// ---- ROW W (b72 CI-HANG, ASSERTION 4): a signal that lands between the driver's `&` and drv_wait's `SIG_PID=$!` ----
// The copy prefixes `until [ -e "$W_PIDF" ]; do sleep 0.05; done; kill -TERM $$; ` to the drv_wait line right after the first held
// driver run (bb: the probe site, held via holdprobe; its base_list run comes first and is not held): the signal lands while
// the fake driver holds (its pid file is written), so the dead-driver check has a pid. SIG_PID is still empty there: the new _sig finds the run in
// $(jobs -pr) and kills it; the old one (aed6684) skipped its kill and its operand-less wait sat out the 30 s run. Spawned
// detached under armGroup (cap 20000, SIGTERM, grace 5000), r built from 'close' with ps / pgid (law 1: a hang is a named
// failure with a ps dump). The shell is $LITEUTILS_W_BASH when set (e.g. a bash 5), else the file's BASH.
const W_BASH = process.env.LITEUTILS_W_BASH || BASH;
const W_SITE = {
    'bytecode-budget': ['\n  drv_wait; nrc=$DRV_RC\n', { holdProbe: 30 }],
    'deopt-diff': ['\n  drv_wait; nrc=$DRV_RC\n', { hold: 30 }],
    'ic-diff': ['\n  drv_wait; rc=$DRV_RC\n', { hold: 30 }],
    'allocation-diff': ['\n  drv_wait; nrc=$DRV_RC\n', { hold: 30 }],
    'inlining-budget-diff': ['\n  drv_wait\n', { hold: 30 }],
};
function wRoot(t, src) {
    const [from] = W_SITE[t];
    const p = join(mk('w'), `${t}.sh`);
    writeFileSync(p, once(src, from, from.replace('\n  drv_wait', () => '\n  until [ -e "$W_PIDF" ]; do sleep 0.05; done; kill -TERM $$; drv_wait'), `${t} W injection`)); chmodSync(p, 0o755);
    return p;
}
async function groupGone(pgid, ms) {   // macOS: EPERM while the group holds only a zombie not yet reaped
    const t0 = Date.now();
    for (;;) {
        try { process.kill(-pgid, 0); } catch (e) { if (e.code === 'ESRCH') return true; if (e.code !== 'EPERM') throw e; }
        if (Date.now() - t0 >= ms) return false;
        await sleep(20);
    }
}
async function runW(t, root, what) {
    const c = mkCase(t, W_SITE[t][1]);
    const so = openSync(c.so, 'w'), se = openSync(c.se, 'w');
    let child;
    try { child = spawnAsync(W_BASH, [root, ...c.args()], { cwd: c.cwd, env: cleanEnv({ TMPDIR: c.tmp, W_PIDF: c.pidf }), detached: true, stdio: ['ignore', so, se] }); }
    finally { closeSync(so); closeSync(se); }
    const t0 = Date.now();
    let ex = null;
    const closed = new Promise((res) => {
        child.once('close', (status, signal) => { ex = { status, signal, t: Date.now() }; res(); });
        child.once('error', (error) => { ex = { status: null, signal: null, error, t: Date.now() }; res(); });
    });
    const h = armGroup(child, 20000, 'SIGTERM');
    let driverPid = null;
    try {
        await closed;
        h.clear();
        if (existsSync(c.pidf)) driverPid = Number(rd(c.pidf).trim());
        const r = { status: ex.status, signal: ex.signal, stdout: rd(c.so), stderr: rd(c.se), timedOut: h.timedOut, cap: h.cap, ps: h.ps, pgid: h.pgid, error: ex.error };
        noTimeout(r, what);
        const gone = await groupGone(child.pid, 3000);
        return { ...r, driverPid, driverDead: driverPid === null ? null : isDead(driverPid), gone, ms: ex.t - t0, c };
    } finally {
        try { process.kill(-child.pid, 'SIGKILL'); } catch { /* group gone */ }
        if (driverPid !== null && !isDead(driverPid)) { try { process.kill(driverPid, 'SIGKILL'); } catch { /* gone */ } }   // a pid this run started
    }
}
for (const t of NAMES) {
    test(`W ${SHORT[t]}: SIGTERM between the driver's & and drv_wait -> rc 2, interrupted once, 1 VERDICT, < 10 s, driver dead, group gone, TMPDIR clean`, { skip }, async () => {
        const r = await runW(t, wRoot(t, rd(LIVE(t))), `W ${SHORT[t]} ${W_BASH}`);
        const both = r.stdout + r.stderr;
        const m = `${msg(r)}\nms=${r.ms} driverPid=${r.driverPid} TMPDIR=${JSON.stringify(ls(r.c.tmp))}`;
        assert.equal(r.status, 2, m);
        assert.equal(r.signal, null, m);
        assert.equal(both.split(`${t}: interrupted (SIGTERM)`).length - 1, 1, m);
        assert.equal((both.match(/^VERDICT \S+$/gm) || []).length, 1, m);
        assert.ok(r.ms < 10000, `exit after ${r.ms} ms, limit 10000\n${m}`);
        assert.ok(r.driverPid !== null && r.driverDead === true, `the held driver pid ${r.driverPid} is not dead (null: it never held)\n${m}`);
        assert.ok(r.gone, `process group ${r.pgid} still has members 3000 ms after close\n${m}`);
        const tmp = ls(r.c.tmp);
        if (t === 'inlining-budget-diff') assert.ok(tmp.length === 1 && tmp[0].startsWith('inl-diff-'), m);
        else assert.deepEqual(tmp, [], m);
    });
}
let TWW = null;   // the 5 twins run at once (each waits out the 20 s cap)
const twinsW = () => (TWW ??= Promise.all(NAMES.map((t) => runW(t, wRoot(t, preText(`${t}.sh`)), `W twin ${SHORT[t]} ${W_BASH}`).then((r) => ({ r }), (e) => ({ e })))));
for (const [i, t] of NAMES.entries()) {
    test(`W twin ${PRE_SHA} ${SHORT[t]}: the old _sig skips its kill (SIG_PID empty) and waits the held run out -> named timeout, ps names sleep 30`, { skip: PRESKIP }, async () => {
        const out = (await twinsW())[i];
        assert.ok(out.e, `the twin did not time out: ${out.r ? msg(out.r) : ''}`);
        const em = String(out.e && out.e.message);
        assert.match(em, new RegExp(`^W twin ${SHORT[t]} \\S+ timed out after 20000 ms`), em);
        assert.match(em, /--- ps \(pgid \d+\)/, em);
        assert.match(em, /sleep 30/, em);
    });
}
