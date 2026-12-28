// test/deopt-diff.test.mjs -- ../deopt-diff.sh --self-test (canned trace text) plus fake-node e2e rows.
// ORACLE: the expected rows come from the P3G1 plan ASSERTIONS A1-A4 (.handoff/PLAN-phase3-g1.md) and the script's
// documented NO-VERDICT reasons, never from copying what the script printed. TIER: DETERMINISTIC (no V8 spawn: every
// sub-run uses the self-test's canned text or a fake node written in a temp dir; the real before / after trace runs are
// STATISTICAL / REPORTED tier and never part of npm test). The must-fail rows prove the self-test has teeth: each mutant
// of the script (one exact-once edit on a copy) must turn it red on the DESIGNED row(s), found by label prefix, so a
// mutant that breaks the wrong row is not a kill. The revert rows rerun the same assertion on the UNMUTATED output and
// require it to throw (the row would be red if the mutant did nothing).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, chmodSync, mkdirSync, rmSync, readdirSync, copyFileSync, realpathSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { probeAwk, buildNulCutAwk, buildNulCleanAwk, nulTmpDir } from './nul-awk.mjs';
import { capSync, armCap, noTimeout, timeoutMsg } from './spawn-cap.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'deopt-diff.sh');
const CHECKS = 157;   // every `check` call in self_test(): 53 driver-mode rows + 21 ref/file rows (S1-S4, R1-R17) + 13 tier rows (T1-T13)
                     // + 5 B-four dd refusal rows (checks 88-92: MD-36, MD-37, MD-39, MD-42, MD-44) + 3 MD-46 --v8-flags
                     // allowlist rows (checks 93-95: MD-50 accepted, MD-50 refused after the read, MD-56 a failing read;
                     // PLAN-md46 G2 TASK 3) + 2 G-ENV rows (checks 96-97: Q-ENV e2e, T14 D5; PLAN-b42-genv TASK 3) + 2 G-TRACKED
                     // staged rows (checks 98-99: GT1, GT2, after R17, need git; PLAN-b42-gtracked TASK 4) + 8 b61 G2 rows
                     // (4 records rows: a torn line-start bailout head, a torn head glued after driver text, a torn head followed
                     // by a whole other-fn bailout, a torn head glued after `[bailout end. `; 2 R6 kConcurrent e2e rows, the R6
                     // stress-concurrent-inlining refusal, the R26 '=' refusal; PLAN-b61-g2 TASK 5: 99 -> 105, A2 item 1: 105 -> 107);
                     // + 7 L9 G1 parser rows (N1, N2, N3, N4a, N4b, N5, N6; PLAN-G1 T3: 107 -> 114);
                     // + 11 L9 G2 judge rows (invalidation records in the null control and the verdict, the MAGLEV drop, the orphan rule;
                     // PLAN-G2 T3: 114 -> 125);
                     // + 15 L9 U1 rows (names and events: Y1-Y9, O1-O6, T15, less the retired I1; PLAN l9-u1 T3: 125 -> 140);
                     // + 14 L3 G2 rows (Y10, a name ending ` (sfi =`; DA1-DA13, --ablate; PLAN-g2 T3, T7: 140 -> 154);
                     // + 3 L3 G2 rows (WA1-WA3, the Wasm lines; PLAN-g2 T8: 154 -> 157);
                     // a new check moves this literal.
                     // The S-9 fixture rows F1-F17 (FIXTURE_ROWS below) run only under --self-test --fixtures DIR: not counted here
// P3G4 T4: the node v26.8.2 real-trace fixture set; --self-test --fixtures FIX adds FIXTURE_ROWS "ok fixture F<n> ..." rows
const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'deopt-diff', 'node-26.8.2');
const FIXTURE_ROWS = 17;
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
// the host environment never reaches the script (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE or
// NODE_REDIRECT_WARNINGS would make the fake node exit 7 on a mutant without the top unset, e.g. under
// `node --test --experimental-test-coverage`; editor vars are git's). NODE_V8_COVERAGE = undefined, not a delete:
// node's child_process re-inserts a missing NODE_V8_COVERAGE key into the child env.
const ENV = { ...process.env };
for (const k of ['NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'GIT_EDITOR', 'EDITOR', 'VISUAL']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;
// b37 ruling "NUL mutants": gawk / mawk (Linux) keep a NUL inside a record, so the tr '\000' '?' defense is unobservable
// there and T1 / Rf survive. NUL_MUTANTS (and their revert checks) run with the BSD-NUL shim first on PATH when the probe
// says the host awk is NUL-clean; on a truncating host (macOS) they run as before. The shim is built on every host: the
// control row runs the UNMUTATED self-test under it, and the pin rows below test it (test/nul-awk.mjs).
const NUL_MUTANTS = new Set(['T1-tr-replaced-by-cat', 'Rf-tr-after-awk']);
const NUL = skip ? null : probeAwk(ENV);
// b39 NL: nulTmpDir removes it on exit AND on SIGINT / SIGTERM (then re-raises), so a killed run leaks no dd-nul-* dir
const NULDIR = skip ? null : nulTmpDir('dd-nul-');
const NULSHIM = skip ? null : buildNulCutAwk(NULDIR, ENV);
const NULENV = skip ? null : { ...ENV, PATH: NULSHIM.dir + ':' + ENV.PATH };
const envFor = (name) => (NUL && NUL.nulClean && NUL_MUTANTS.has(name) ? NULENV : ENV);

// cap 360000 (was 120000; 3x the max, rounded up to 60000): CI run 42056284029, the plain self-test took 107.8 s (macOS node 26.8.2) / 102.1 s (macOS node 22)
const SELF_CAP = 360000;
function selfTest(path, extra = [], cap = SELF_CAP) {
    const t0 = Date.now();
    // capSync (test/spawn-cap.mjs) throws a timed-out run by name ("self-test timed out after <cap> ms (...)")
    const r = capSync('bash', [path, '--self-test', ...extra], { encoding: 'utf8', env: ENV }, cap, 'self-test');
    r.ms = Date.now() - t0;   // ms: elapsed wall ms
    return r;
}
function okCount(out) { return (out.match(/^ok /gm) || []).length; }
// a run its cap killed (selfTest / runOne / e2e) fails by name through spawn-cap.mjs noTimeout / timeoutMsg (b41 Q-TN2: one
// wording, "<what> timed out after <cap> ms (...)" then the stdout tail, which carries the ok rows), never as a bare
// `null !== 0`

// A copy of the script in a temp dir, with exact-once edits (each must match exactly once, else the row is invalid).
function variant(dir, name, edits) {
    let src = readFileSync(SCRIPT, 'utf8');
    for (const [from, to] of edits) {
        const n = src.split(from).length - 1;
        assert.equal(n, 1, `mutant ${name}: anchor must match exactly once, matched ${n}`);
        src = src.replace(from, () => to);
    }
    const p = join(dir, `${name}.sh`);
    writeFileSync(p, src);
    chmodSync(p, 0o755);
    return p;
}

test('deopt-diff --self-test: every check passes', { skip }, () => {
    const r = selfTest(SCRIPT);
    noTimeout(r);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, new RegExp(`^self-test: ${CHECKS} check\\(s\\) ok$`, 'm'));
    assert.doesNotMatch(r.stdout, /^FAIL /m);
    assert.equal(okCount(r.stdout), CHECKS);
});

// One unmutated run outside the repo, shared as the baseline for every revert check below.
// A baseline capSync threw (timeout / spawn error) is cached too: every revert row rethrows it, none re-runs the baseline.
let BASE = null;
let BASE_ERR = null;
function base() {
    if (BASE) return BASE;
    if (BASE_ERR) throw BASE_ERR;
    const dir = mkdtempSync(join(tmpdir(), 'dd-base-'));
    try { BASE = selfTest(variant(dir, 'baseline', [['#!/usr/bin/env bash\n', '#!/usr/bin/env bash\n']])); }
    catch (e) { BASE_ERR = e; throw e; }
    finally { rmSync(dir, { recursive: true, force: true }); }
    return BASE;
}

test('deopt-diff --self-test: an unmodified copy outside the repo passes (baseline for the mutants)', { skip }, () => {
    const r = base();
    noTimeout(r);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(okCount(r.stdout), CHECKS);
});

// designed-row label prefixes (the "FAIL <label>: <got>" lines of the self-test)
const R = {
    tee: 'e2e --out: a tee failure on a driver exiting 3', awk: 'e2e --out: an awk + tr + tee failure',
    tr: 'e2e --out: a tr + tee failure', nul: 'e2e --out: driver text, a NUL', nul0: 'e2e: a NUL, then a bailout',
    ge: "e2e: '[completed compilingX' glued", r304: 'records: exact names -- fn=ad and fn=addX',
    r305: 'records: exact names -- fn=add on an addX trace',
};
const PREC = 'if [[ $a != 0 ]]; then RUN_RC="awk $a"; elif [[ $r != 0 ]]; then RUN_RC="tr $r"; elif [[ $t != 0 ]]; then RUN_RC="tee $t"; else RUN_RC=$n; fi';
const RS = 'tee "${3:-/dev/null}" | tr \'\\000\' \'?\' | awk "$KEEP_AWK";';
const KEEP = 'KEEP_AWK=\'/^\\[/ || index($0, "[bailout") > 0 || index($0, "[completed compiling") > 0\'';
const AWK0 = "DEOPT_AWK='\nfunction names(";
const REC_NEW = 'rec() { printf \'%s\\n\' "$2" | { awk -v fn="$1" "$DEOPT_AWK" || echo "!awk exited $?"; } | tr \'\\t\\n\' \'|;\'; }';
const REC_OLD = 'rec() { printf \'%s\\n\' "$2" | awk -v fn="$1" "$DEOPT_AWK" | tr \'\\t\\n\' \'|;\'; }';
const W1 = [AWK0, "DEOPT_AWK='\nBEGIN { if (fn == \"ad\") exit 3 }\nfunction names("];
const W2 = [AWK0, "DEOPT_AWK='\nBEGIN { if (fn == \"value\") exit 3 }\nfunction names("];
const GE_X = 'else if (index($0, "[bailout") > 0 || index($0, "[completed compiling") > 0) x(';
const RUNSIDE = (x) => `RUN_RC="${x}"`;
// MD-46 (PLAN-md46 G2 TASK 1): the one v8fl_check call line, right after GOT_VER, before the --out mkdir block
const V8FL_CALL = 'v8fl_check "$NODE_BIN"   # lib/v8flags.sh: ONE --v8-options read, then the --v8-flags allowlist (MD-50..58)\n';
// L3 G2: the --ablate checks stand between that call and the --out mkdir block
const ABL_CALL = 'if [[ -n "$ABLATE" ]]; then abl_check "$ABLATE"; abl_held "$NODE_BIN" "$ABLATE"; fi   # lib/ablate.sh; no `||` list: set -e stays live inside\n';
const OUT_BLOCK = 'if [[ -n "$OUT" ]]; then\n' +
    '  mkdir -p -- "$OUT/raw/$LEG_B" "$OUT/raw/$LEG_A" 2>/dev/null || die "--out: cannot create $OUT/raw/$LEG_B and $OUT/raw/$LEG_A"\n' +
    '  # keep the logical OUT name when it is the same directory as the given OUT, else print the physical one\n' +
    '  OUT_L=$(cd -- "$OUT" && pwd); [[ "$OUT_L" -ef "$OUT" ]] || OUT_L=$(cd -P -- "$OUT" && pwd -P); OUT=$OUT_L\n' +
    '  REPORT="$OUT/report.txt"; { : >"$REPORT"; } 2>/dev/null || die "--out: cannot write $REPORT"   # backstop: a write that races the check\n' +
    'fi\n';

// [name, edits, designed row prefixes]. Coder mutants M1-M7, S1-S4, Na-Ne; reviewer K1-K4, K7, T1-T6, W1-W2 (round 2);
// reviewer Ra-Rf, Rn (designed rows reasoned from the precedence line awk > tr > tee > driver exit and the NUL rows).
// L3 G2 T8: the three Wasm rules of DEOPT_AWK and the line before them
const WASM_OPEN = String.raw`/\[bailout \(kind: / { OPEN = 1 }`;
const WASM_W = String.raw`/^\[bailout \(kind: [a-z-]+, reason: [^][]*, type: Wasm\): begin\. deoptimizing (wasm-function\[[0-9]+\]|[^][]*), function index [0-9]+, bytecode offset [0-9]+, deopt exit [0-9]+, FP to SP delta [0-9]+, pc 0x[0-9a-f]+\]$/ { next }`;
const WASM_H = String.raw`/\[bailout \(kind: [a-z-]+, reason: [^][]*, type: Wasm\): begin\. deoptimizing / { x("bailout: torn trace line"); next }   # the Wasm prefix V8 prints itself, but not a whole Wasm head`;
const WASM_T = String.raw`/, function index -?[0-9]+, bytecode offset -?[0-9]+, deopt exit -?[0-9]+, FP to SP delta -?[0-9]+, pc 0x[0-9a-f]+\]$/ { x("bailout: torn trace line"); next }   # the last piece of a Wasm function name that holds a line break`;
// the exact red rows of each mutant and the text its red row prints (measured)
const WAROWS = {
    w: ['WA1 ', 'WA2 ', 'WA3 '], o: ['WA1 ', 'WA2 ', 'WA3 '], g: ['WA2 '], n: ['WA2 ', 'WA3 '],
    h: ['WA3 '], c: ['WA3 '], t: ['WA2 ', 'WA3 '], k: ['WA2 ', 'WA3 '],
};
const WAWHY = {
    w: /^FAIL WA1 .*: E add@TURBOFAN_JS;X bailout: torn trace line;D add@/m,
    o: /^FAIL WA1 .*: E add@TURBOFAN_JS;X bailout: end line without a begin line;D add@/m,
    g: /^FAIL WA2 .*: X bailout: torn trace line;X bailout: torn trace line;##X bailout: torn trace line;#/m,   // the glued head gives nothing
    n: /^FAIL WA2 .*: X bailout: torn trace line;#X bailout: torn trace line;#/m,   // the cut name gives one X, not two
    h: /^FAIL WA3 .*#D add@TURBOFAN_JS\|deopt-eager \(wrong call target, type: Wasm\);#/m,   // the first piece is read as a deopt of add
    c: /^FAIL WA3 .*#X bailout: torn trace line;(#D add@TURBOFAN_JS\|deopt-eager \(not a Smi\);){3}#$/m,   // the three glued names give their D and no X
    t: /^FAIL WA3 .*: D add@TURBOFAN_JS\|deopt-eager \(not a Smi\);#/m,   // the plain last piece: the D and no X
    k: /^FAIL WA3 .*: D add@TURBOFAN_JS\|deopt-eager \(not a Smi\);#/m,
};
const MUTANTS = [
    ['M1-offset-kept-in-D', [['  print "D " fn "@" t "\\t" k " (" r ")"; next',
        '  o = $0; sub(/.*bytecode offset /, "", o); sub(/,.*/, "", o); print "D " fn "@" t "\\t" k " (" r ") @" o; next']],
        ['records: a copy with every 0x']],
    ['M2-evidence-from-JSFunction-line', [['  next\n}\nsubstr($0, 1, 8) == "[bailout" {',
        '}\nsubstr($0, 1, 8) == "[bailout" || index($0, "<JSFunction " fn " ") {']],
        ['records: the frame dump']],
    ['M3-prefix-name-match', [['    if (s == "" || c == ">" || substr(s, 1, 8) == " (sfi = ") return 1', '    return 1']],
        ['records: exact names -- fn=ad and fn=addX']],
    ['M4-sort-u', [['multiset() { sort | uniq -c; }', 'multiset() { sort -u | uniq -c; }']],
        ['diff_fn: 1 deopt vs 2 identical deopts']],
    ['M5-final-dropped', [['FINAL=1; case "$VERDICT" in SAME) exit 0 ;; DIFF) exit 1 ;;',
        'case "$VERDICT" in SAME) FINAL=1; exit 0 ;; DIFF) exit 1 ;;']],
        ['e2e: 1 deopt vs 2 identical deopts (R=3)']],
    ['M6-guard-removed', [['  if [[ -z "$first" ]]; then JWHY="no optimized compile', '  if false; then JWHY="no optimized compile']],
        ['judge: no E and no D in run 1 -> the guard']],
    ['M7-null-control-skipped', [['  for ((i = 1; i < n; i++)); do\n    nk=$(nc_ms', '  for ((i = n; i < n; i++)); do\n    nk=$(nc_ms']],
        ['judge: run 3 with DIFFERENT D records']],
    ['S1-no-OSR-suffix', [['  if (r ~ /^ OSR - took .*\\]$/) t = t "-OSR"', '  if (r ~ /^ OSR - took .*\\]$/) t = t']],
        ['records: an OSR compile']],
    ['S2-multisets-from-run-2', [['MSB=$(d_ms "${RECB[0]}"); MSA=$(d_ms "${RECA[0]}")', 'MSB=$(d_ms "${RECB[1]}"); MSA=$(d_ms "${RECA[1]}")']],
        ['diff_fn: the verdict multisets are read from run 1']],
    ['S3-worst-returns-2nd', [['worst() { # NO-VERDICT > DIFF > SAME', 'worst() { echo "$2"; return 0; }\nworst_orig() { # NO-VERDICT > DIFF > SAME']],
        ['worst: NO-VERDICT > DIFF > SAME, both argument orders']],
    ['S4-glue-filter-reverted', [[KEEP, 'KEEP_AWK=\'/^\\[/\'']],
        ['e2e: a bailout glued after driver output']],
    ['Na-empty-reason-label', [['x("bailout: empty reason or a tab")', 'x("bailout: empty reason")']],
        ['records: a bailout with an empty reason or a tab']],
    // MD-46: the v8fl_check call sits between GOT_VER and the --out block; Nb moves only the --version probe below the block
    ['Nb-version-probe-after-mkdir', [[
        'GOT_VER=$(env -u NODE_OPTIONS "$NODE_BIN" --version 2>/dev/null) || die "cannot run $NODE_BIN --version"\n' +
        V8FL_CALL + ABL_CALL +
        'if [[ -n "$OUT" ]]; then\n' +
        '  mkdir -p -- "$OUT/raw/$LEG_B" "$OUT/raw/$LEG_A" 2>/dev/null || die "--out: cannot create $OUT/raw/$LEG_B and $OUT/raw/$LEG_A"\n' +
        '  # keep the logical OUT name when it is the same directory as the given OUT, else print the physical one\n' +
        '  OUT_L=$(cd -- "$OUT" && pwd); [[ "$OUT_L" -ef "$OUT" ]] || OUT_L=$(cd -P -- "$OUT" && pwd -P); OUT=$OUT_L\n' +
        '  REPORT="$OUT/report.txt"; { : >"$REPORT"; } 2>/dev/null || die "--out: cannot write $REPORT"   # backstop: a write that races the check\n' +
        'fi\n',
        V8FL_CALL + ABL_CALL +
        'if [[ -n "$OUT" ]]; then\n' +
        '  mkdir -p -- "$OUT/raw/$LEG_B" "$OUT/raw/$LEG_A" 2>/dev/null || die "--out: cannot create $OUT/raw/$LEG_B and $OUT/raw/$LEG_A"\n' +
        '  # keep the logical OUT name when it is the same directory as the given OUT, else print the physical one\n' +
        '  OUT_L=$(cd -- "$OUT" && pwd); [[ "$OUT_L" -ef "$OUT" ]] || OUT_L=$(cd -P -- "$OUT" && pwd -P); OUT=$OUT_L\n' +
        '  REPORT="$OUT/report.txt"; { : >"$REPORT"; } 2>/dev/null || die "--out: cannot write $REPORT"   # backstop: a write that races the check\n' +
        'fi\n' +
        'GOT_VER=$(env -u NODE_OPTIONS "$NODE_BIN" --version 2>/dev/null) || die "cannot run $NODE_BIN --version"\n']],
        ['e2e --out: a failing node --version']],
    ['Nc-tee-failure-as-driver-exit', [['RUN_RC="tee $t"', 'RUN_RC=$t']],
        ['e2e --out: a tee failure']],
    ['Nd-trace-file-names-accepted', [['    *trace-file-names*)\n', '    *trace-file-names-OFF*)\n']],
        ['refused before any spawn: a trace-file-names flag in --v8-flags']],
    ['Ne-completed-compilingX-dropped', [[
        '  if (substr($0, 1, 20) == "[completed compiling") x("completed compiling: no space after the prefix")\n' +
        '  else if (index($0, "[bailout") > 0 || index($0, "[completed compiling") > 0) x("trace text not at line start")\n',
        '  if (index($0, "[bailout") > 0 || index($0, "[completed compiling ") > 0) x("trace text not at line start")\n']],
        ["records: a line starting '[completed compilingX'"]],
    ['K1-node-named-first', [['if [[ $a != 0 ]]; then RUN_RC="awk $a"; elif',
        'if [[ $n != 0 ]]; then RUN_RC=$n; elif [[ $a != 0 ]]; then RUN_RC="awk $a"; elif']],
        [R.tee, R.awk, R.tr]],
    ['K2-awk-failure-ignored', [['if [[ $a != 0 ]]; then RUN_RC="awk $a"; elif', 'if false; then RUN_RC="awk $a"; elif']], [R.awk]],
    ['K3-completed-clause-dropped', [[KEEP, 'KEEP_AWK=\'/^\\[/ || index($0, "[bailout") > 0\'']], [R.ge]],
    ['K4-trailing-space-restored', [[KEEP, 'KEEP_AWK=\'/^\\[/ || index($0, "[bailout") > 0 || index($0, "[completed compiling ") > 0\'']], [R.ge]],
    ['K7-tee-before-awk', [[PREC, 'if [[ $t != 0 ]]; then RUN_RC="tee $t"; elif [[ $a != 0 ]]; then RUN_RC="awk $a"; elif [[ $r != 0 ]]; then RUN_RC="tr $r"; else RUN_RC=$n; fi']],
        [R.awk]],
    ['T1-tr-replaced-by-cat', [[RS, 'tee "${3:-/dev/null}" | cat | awk "$KEEP_AWK";']], [R.nul, R.nul0]],
    ['T2-tr-maps-NUL-to-newline', [[RS, 'tee "${3:-/dev/null}" | tr \'\\000\' \'\\n\' | awk "$KEEP_AWK";']], [R.nul, R.nul0]],
    ['T3-tr-failure-ignored', [['elif [[ $r != 0 ]]; then RUN_RC="tr $r"; elif', 'elif false; then RUN_RC="tr $r"; elif']], [R.tr]],
    ['T4-tr-before-awk', [[PREC, 'if [[ $r != 0 ]]; then RUN_RC="tr $r"; elif [[ $a != 0 ]]; then RUN_RC="awk $a"; elif [[ $t != 0 ]]; then RUN_RC="tee $t"; else RUN_RC=$n; fi']],
        [R.awk]],
    ['T5-tee-before-tr', [[PREC, 'if [[ $a != 0 ]]; then RUN_RC="awk $a"; elif [[ $t != 0 ]]; then RUN_RC="tee $t"; elif [[ $r != 0 ]]; then RUN_RC="tr $r"; else RUN_RC=$n; fi']],
        [R.tr]],
    ['T6-tr-before-tee', [[RS, 'tr \'\\000\' \'?\' | tee "${3:-/dev/null}" | awk "$KEEP_AWK";']], [R.nul]],
    ['W1-awk-exits-3-for-ad', [W1], [R.r304]],
    ['W2-awk-exits-3-for-value', [W2], [R.r305]],
    ['Ra-node-between-awk-and-tr', [['elif [[ $r != 0 ]]; then RUN_RC="tr $r"; elif',
        'elif [[ $n != 0 ]]; then RUN_RC=$n; elif [[ $r != 0 ]]; then RUN_RC="tr $r"; elif']], [R.tee, R.tr]],
    ['Rb-node-between-tr-and-tee', [['elif [[ $t != 0 ]]; then RUN_RC="tee $t"; else',
        'elif [[ $n != 0 ]]; then RUN_RC=$n; elif [[ $t != 0 ]]; then RUN_RC="tee $t"; else']], [R.tee]],
    ['Rc-r-read-from-field-2', [['r=${BASH_REMATCH[3]}', 'r=${BASH_REMATCH[2]}']], [R.tr]],
    ['Rd-a-read-from-field-3', [['a=${BASH_REMATCH[4]}', 'a=${BASH_REMATCH[3]}']], [R.awk]],
    ['Re-tr-deletes-NUL', [[RS, 'tee "${3:-/dev/null}" | tr -d \'\\000\' | awk "$KEEP_AWK";']], [R.nul0]],
    ['Rf-tr-after-awk', [[RS, 'tee "${3:-/dev/null}" | awk "$KEEP_AWK" | tr \'\\000\' \'?\';']], [R.nul0]],
    ['Rn-glued-E-clause-dropped', [[GE_X, 'else if (index($0, "[bailout") > 0) x(']], [R.ge]],
    // L9 U1 (PLAN l9-u1 MUTANTS m4, m10, m12), each red on EXACTLY its designed rows (4th field true): the MAGLEV drop run-wide
    // again (a `[` line no longer ends an event), the rule on the five name-carrying compile lines never matches, a `[` line
    // inside an open bailout record is read as usual
    ['L9U1-m4-drop-run-wide', [[' && NH > 0 { flush() }', ' && 0 { flush() }']],
        ['records: a lazy deopt keeps a reason with parens', 'O3 event: ', 'O4 event: ', 'O5 diff_fn: '], true],
    ['L9U1-m10-name-rule-off', [['/^\\[(marking|manually marking|compiling method|completed compiling|disabled optimization for) 0x/ {', '0 {']],
        ['Y1 names: ', 'Y2 names: ', 'Y3 names: ', 'Y4 names: ', 'Y9 names: '], true],
    ['L9U1-m12-inside-rule-off', [['OPEN && substr($0, 1, 1) == "[" {', '0 {']], ['Y5 names: ', 'Y7 names: ', 'WA2 ', 'T15 '], true],
    // L3 G2 T7 (5th field: the text its red row must hold): the search for a second ` (sfi = ` starts one byte early, on V8's own last blank
    ['L3G2-second-sfi-from-p-plus-7', [['index(substr($0, p + 8), " (sfi = ") > 0', 'index(substr($0, p + 7), " (sfi = ") > 0']],
        ['Y10 names: '], true, /^FAIL Y10 names: .*: X compile: a second \(sfi = in the line;#/m],
    // L3 G2 T8, the Wasm lines: WASM_W = a whole Wasm head is skipped, WASM_H = any other line with V8's Wasm prefix is X, WASM_T = any
    // other line that ends as a Wasm head is X. wasm-prefix-at-line-start puts back the `^` the first plan had on WASM_H: a name glued
    // after driver text then forges a deopt (Q-DDA-WASMGLUE)
    ['L3G2-wasm-whole-off', [[WASM_W, '0 { next }']], WAROWS.w, true, WAWHY.w],
    ['L3G2-wasm-whole-above-open', [[WASM_OPEN + '\n', ''], [WASM_W, WASM_W + '\n' + WASM_OPEN]], WAROWS.o, true, WAWHY.o],
    ['L3G2-wasm-whole-glued', [[WASM_W, WASM_W.replace('/^', '/')]], WAROWS.g, true, WAWHY.g],
    ['L3G2-wasm-whole-no-tail', [[WASM_W, WASM_W.replace(/, function index .*$/, '/ { next }')]], WAROWS.n, true, WAWHY.n],
    ['L3G2-wasm-prefix-off', [[WASM_H, '0 { next }']], WAROWS.h, true, WAWHY.h],
    ['L3G2-wasm-prefix-at-line-start', [[WASM_H, '/^' + WASM_H.slice(1)]], WAROWS.c, true, WAWHY.c],
    ['L3G2-wasm-tail-off', [[WASM_T, '0 { next }']], WAROWS.t, true, WAWHY.t],
    ['L3G2-wasm-keep-off', [["KEEP_AWK+=' || index($0, \", function index \") > 0'\n", '']], WAROWS.k, true, WAWHY.k],
];
// The REPORTED tier section's mutant table (P3G3 PLAN TASK 6 + A9 (4)): G1-G6, V1-V3 of ASSERTIONS A1-A3, TW1-TW7 =
// A9's W1-W7 (renamed: this file's old table already holds W1 / W2). Designed row = the self-test's `T<n> ` row the
// plan names (A1: G1-G3; A2: G4, G5; A3: G6, V1, V2 -> T7; V3 -> T8 + T11; A9 (4): W1-W7), confirmed red in
// .handoff/evidence/p3g3/b2/muts.log, b2-review/rmuts.log, b3/. The prefix ends in a space, so `T1 ` never names T10-T13.
const TR = (n) => `T${n} `;
const OKL = '  if [[ $ok == 1 ]]; then say "$out"; else say "tier    $1  $2  unreadable (awk exited $rc)"; fi';
const L0 = 'tier_fn "$fn" "$LEG_B" "${RCB[0]}" "${TXB[0]}"; tier_fn "$fn" "$LEG_A" "${RCA[0]}" "${TXA[0]}"';
const HDR = 'say "tier    REPORTED: run 1 of each side, never part of the verdict"';
const FORFN = 'for fn in "${TARGETS[@]}"; do';
// b100 G-C Branch S (PLAN-GC TASK 1): tier_fn's two TIER_AWK producers with their stderr dropped (NEW) and the 6643647
// HEAD form (OLD); TW8 and the b100 T11-PIPE e2e rows below put OLD back
const NEW_557 = `<(printf '%s\\n' "$rec" 2>/dev/null) <(printf '%s\\n' "$4" 2>/dev/null)`;
const OLD_557 = `<(printf '%s\\n' "$rec") <(printf '%s\\n' "$4")`;
const TIER_MUTANTS = [
    ['G1-every-D-a-cycle', [['    if (EV[i] == "deopt") p++; else { c += p; p = 0 }', '    if (EV[i] == "deopt") c++; else p = 0']], [TR(1)]],
    ['G2-pairing-across-a-bracket-line', [['  if (substr($0, 1, 1) == "[") {\n    PD = 0\n', '  if (substr($0, 1, 1) == "[") {\n']], [TR(3)]],
    ['G3-path-not-basenamed', [['b = substr(g, 1, RSTART - 1); sub(/.*\\//, "", b)', 'b = substr(g, 1, RSTART - 1)']], [TR(2)]],
    ['G4-marker-order-le', [['else if (NM > 0 && n + 0 <= LM + 0)', 'else if (NM > 0 && n + 0 < LM + 0)']], [TR(5)]],
    ['G5-no-last-marker-before-TF', [['{ TF = 1; TA = LM }', '{ TF = 1 }']], [TR(4)]],
    ['G6-KEEP-clause-removed', [["KEEP_AWK+=' || index($0, \";;; deoptimize at \") > 0 || index($0, \"@@LITE-MARK\") > 0'", "KEEP_AWK+=' || 0'"]], [TR(7)]],
    ['V1-unreadable-markers-fold-NO-VERDICT', [[OKL, OKL + '; [[ "$out" != *"markers unreadable"* ]] || VERDICT=NO-VERDICT']], [TR(7)]],
    ['V2-tier-line-printed-as-fn-line', [['  if [[ $ok == 1 ]]; then say "$out";', '  if [[ $ok == 1 ]]; then say "${out//tier    /  }";']], [TR(7)]],
    // V3 (A3 / A9 N6): a TIER_AWK exit != 0 folds NO-VERDICT into VERDICT, so the exit code moves 1 -> 2 (cut after the
    // MD-20 print, the one place tier_fn holds TIER_AWK's rc; DEOPT_AWK's rec pass and the "not reported" path untouched)
    ['V3-tier-awk-failure-moves-exit', [[OKL, OKL + '; [[ $rc == 0 ]] || VERDICT=NO-VERDICT']], [TR(8), TR(11)]],
    ['TW1-after-side-reads-before-rc', [['tier_fn "$fn" "$LEG_A" "${RCA[0]}"', 'tier_fn "$fn" "$LEG_A" "${RCB[0]}"']], [TR(13)]],
    ['TW2-tier-from-run-2', [[L0, 'tier_fn "$fn" "$LEG_B" "${RCB[1]}" "${TXB[1]}"; tier_fn "$fn" "$LEG_A" "${RCA[1]}" "${TXA[1]}"']], [TR(10)]],
    ['TW3-first-fn-only', [[FORFN + '\n  ' + L0, 'for fn in "${TARGETS[0]}"; do\n  ' + L0]], [TR(9)]],
    ['TW4-header-in-the-fn-loop', [[HDR + '   # A5: in every report that reaches VERDICT\n' + FORFN + '\n', FORFN + '\n' + HDR + '\n']], [TR(9)]],
    ['TW5-after-before-swapped', [[L0, 'tier_fn "$fn" "$LEG_A" "${RCA[0]}" "${TXA[0]}"; tier_fn "$fn" "$LEG_B" "${RCB[0]}" "${TXB[0]}"']], [TR(9)]],
    ['TW6-awk-rc-not-tested', [['if [[ $rc == 0 && -n "$out" ]]; then', 'if [[ -n "$out" ]]; then']], [TR(11)]],
    ['TW7-first-line-test-only', [['[[ "$rest" == *$\'\\n\'* ]] || break;', 'break;']], [TR(12)]],
    // TW8 (b100 PLAN-GC TASK 4): the producers' 2>/dev/null reverted -> T11 leg 2 (SIGPIPE ignored, 16384 pad lines)
    // counts the producers' `write error` lines (GC-B1 review: `|2|11|differs`)
    ['TW8-producer-stderr-back', [[NEW_557, OLD_557]], [TR(11)]],
];
// The B-four dd refusal mutant table (.handoff/PLAN-ext-audit-gB-four-dd.md TASK 5, ASSERTION A2): each of M36, M37, M40,
// M42, M44 turns the self-test red on EXACTLY its one check (85-89), M40 / M42 / M44 also on DA12 (own_refuse serves --ablate too), never another; the edit sites are those of the
// approved B1 mutants (.handoff/evidence/ext-audit-b4/dd/a2/). M36 / M37 neutralize the MD-36 / MD-37 test; M40 / M42 /
// M44 delete the env-file / module / eval-print arm of own_refuse's case.
const MD39 = '    --env-file*|--experimental-config-file*|--experimental-default-config-file*)\n      die "$1 must not set $f: it loads environment variables or node options from a file (e.g. a NODE_OPTIONS preload) into the measured process" ;;\n';
const MD42 = '    --require*|--import*|--loader*|--experimental-loader*)\n      die "$1 must not set $f: it loads a module of yours into the measured process (a preload or a module loader)" ;;\n';
const MD44 = '    --eval*|--print*)\n      die "$1 must not set $f: it runs code of yours in the measured process instead of the driver (--eval / --print: node evaluates it and the driver becomes argv), or prints V8 internals into the measured run (V8\'s --print-* flags)" ;;\n';
const OUT_MUTANTS = [
    ['M36-raw-symlink-test-off', [['  [[ ! -L "$OUT/raw" ]] || die "--out: $OUT/raw is a symlink', '  true || die "--out: $OUT/raw is a symlink']],
        ['refused before any spawn: MD-36 --out DIR whose raw/ is a symlink']],
    ['M37-report-hard-link-test-off', [['[[ ! -e "$OUT/report.txt" ]] || { RL=$(find "$OUT/report.txt" -links +1 2>/dev/null) && [[ -z "$RL" ]]; } || die', 'true || die']],
        ['refused before any spawn: MD-37 --out DIR whose report.txt has a second hard link']],
    ['M40-env-file-arm-deleted', [[MD39, '']], ['MD-39 refused before any spawn: --v8-flags --env-file=F', 'DA12 ']],
    ['M42-module-arm-deleted', [[MD42, '']], ['MD-42 refused before any spawn: --v8-flags --loader=F', 'DA12 ']],
    ['M44-eval-print-arm-deleted', [[MD44, '']], ['MD-44 refused before any spawn: --v8-flags --eval=F', 'DA12 ']],
];
// The MD-46 G2 mutant table (PLAN-md46 G2 TASK 4, ASSERTIONS A1 / A2): M-v8fl-off deletes the call (no --v8-options read:
// the refused token runs, FAKE_V8O_RC is never seen, every spawn pin reads 7); M-v8fl-late moves it below the --out mkdir
// block, the --ablate checks with it (the refusals still exit 2 after 2 spawns, but OUT now exists). Designed rows = checks 94 (b) and 95 (c).
const V8B = 'MD-50 refused after the --v8-options read';
const V8C = 'MD-56 a failing node --v8-options';
const V8FL_MUTANTS = [
    ['M-v8fl-off', [[V8FL_CALL, '']], [V8B, V8C]],
    ['M-v8fl-late', [[V8FL_CALL + ABL_CALL + OUT_BLOCK, OUT_BLOCK + V8FL_CALL + ABL_CALL]], [V8B, V8C]],
];
// The G-ENV mutant table (PLAN-b42-genv TASK 4, ASSERTIONS A1 / A2), each red on EXACTLY its one row: M-env-off deletes
// the top unset line (the fake node then exits 7 at --version on the exported NODE_V8_COVERAGE: Q-ENV, check 96);
// M-d5-off restores the node-26-only TIER_AWK regex (node 22's `(target TURBOFAN)` reads "not compiled": T14, check 97).
const TOPLINE = 'unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS   # Q-ENV: no node spawn sees one\n';
const GENV_MUTANTS = [
    ['M-env-off', [[TOPLINE, '']], ['Q-ENV e2e']],
    ['M-d5-off', [['\\(target TURBOFAN(_JS)?\\)( OSR)? - took', '\\(target TURBOFAN_JS\\)( OSR)? - took']], [TR(14)]],
];
// Controls (must SURVIVE: W1 / W2 on the pre-r2 rec() body that swallowed an awk failure -- that is the gap W1 / W2 close)
const CONTROLS = [
    ['C1-W1-on-old-rec', [W1, [REC_NEW, REC_OLD]]],
    ['C2-W2-on-old-rec', [W2, [REC_NEW, REC_OLD]]],
];

// red = exit 1 and the summary line; every designed row is among the FAIL lines (by label prefix). exact: the FAIL
// lines are the designed rows and nothing else ("<rows> check(s) FAILED")
function assertKilled(name, r, rows, exact = false) {
    noTimeout(r);
    assert.equal(r.status, 1, `mutant ${name} survived: ${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /^self-test: \d+ check\(s\) FAILED$/m);
    const fl = r.stdout.split('\n').filter((l) => l.startsWith('FAIL '));
    if (exact) {
        assert.match(r.stdout, new RegExp(`^self-test: ${rows.length} check\\(s\\) FAILED$`, 'm'), `mutant ${name}: not exactly its row(s)\n${fl.join('\n')}`);
        assert.equal(fl.length, rows.length, `mutant ${name}: ${fl.length} FAIL line(s), designed ${rows.length}\n${fl.join('\n')}`);
    }
    for (const row of rows) {
        assert.ok(fl.some((l) => l.startsWith('FAIL ' + row)),
            `mutant ${name}: expected a FAIL line starting "${row}"\n${fl.join('\n')}`);
    }
}

assert.equal(MUTANTS.length, 48, 'the mutant table holds the 29 + 7 rows of the plan + 3 of L9 U1 + 1 + 8 of L3 G2');
assert.equal(OUT_MUTANTS.length, 5, 'the B-four dd mutant table holds M36, M37, M40, M42, M44 (TASK 5)');
assert.equal(TIER_MUTANTS.length, 17, 'the tier mutant table holds G1-G6, V1-V3, TW1-TW7 (P3G3 TASK 6 + A9 (4)), TW8 (b100 PLAN-GC TASK 4)');
assert.equal(V8FL_MUTANTS.length, 2, 'the MD-46 G2 mutant table holds M-v8fl-off and M-v8fl-late (PLAN-md46 G2 TASK 4)');
assert.equal(GENV_MUTANTS.length, 2, 'the G-ENV mutant table holds M-env-off and M-d5-off (PLAN-b42-genv TASK 4)');
// The mutant self-tests are independent, so they run in parallel (6 at a time) from module load; each test awaits its own.
let active = 0;
const waiting = [];
function gate() { return new Promise((res) => { const go = () => { active++; res(); }; if (active < 6) go(); else waiting.push(go); }); }
function release() { active--; const w = waiting.shift(); if (w) w(); }
// A run is timed on the event loop, and a spawnSync row blocks it: when the loop frees, the cap timer fires before the
// poll phase delivers the exit of a run that already ended. So the cap (armCap, test/spawn-cap.mjs) waits ONE setImmediate
// (check phase, after poll) and kills only a run whose 'exit' has not arrived by then ('close' comes later still, in the
// close-callbacks phase: .handoff/evidence/b40-ta/phase-probe.out). RUN_CAP 540000 (was 180000; 3x 165.6 s = 496.8 s, rounded up to 60000): CI run
// 42087141421, the first 6 mutant runs end only when the loop frees after the two spawnSync rows "every check passes" +
// "an unmodified copy" = 106.1 + 59.4 = 165.6 s (ubuntu node 24, job 127455187537; 164.4 s ubuntu node 26, job
// 127455187797; 104.3-140.6 s on the other 6 legs), and T1 / Rf run under the NUL shim like NBASE (114.0-165.3 s)
const RUN_CAP = 540000;   // the per-run cap of the mutant runs; a run gets its own cap via runOne / launch
function runOne(path, extra = [], env = ENV, cap = RUN_CAP) {
    return new Promise((res) => {
        const c = spawn('bash', [path, '--self-test', ...extra], { env });
        let out = ''; let err = ''; const t0 = Date.now();
        // SIGTERM, not SIGKILL: the script's EXIT trap then removes its own mktemp dir
        const h = armCap(c, cap, 'SIGTERM');
        c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; });
        // every caller runs noTimeout(r) before its status asserts (assertKilled, the control / fixture rows)
        c.on('close', (status, signal) => {
            h.clear();
            res({ status, signal, stdout: out, stderr: err, timedOut: h.timedOut, cap: h.cap, what: 'self-test', ms: Date.now() - t0 });
        });
    });
}
// the temp dir is made inside the gate, so an interrupted run leaves at most 6 dirs, never one per mutant
function launch(name, edits, extra = [], env = ENV, cap = RUN_CAP) {
    return (async () => {
        await gate();
        const dir = mkdtempSync(join(tmpdir(), `dd-${name.slice(0, 3)}-`));
        try { return await runOne(variant(dir, name.replace(/[^A-Za-z0-9]/g, '_'), edits), extra, env, cap); }
        finally { rmSync(dir, { recursive: true, force: true }); release(); }
    })();
}
const KILLS = skip ? null : MUTANTS.map(([name, edits]) => { const p = launch(name, edits, [], envFor(name)); p.catch(() => {}); return p; });
// the unmutated copy under the NUL shim: the control row, and the revert baseline of NUL_MUTANTS on a NUL-clean host
// cap 900000 (was 180000; the 22-23 unreached rows are the heavier S / R rows): CI run 42056284029, SIGTERMed at 180 s after 69-70 of 92 ok rows on both macOS legs (node 26.8.2, node 22)
const NBASE = skip ? null : launch('baseline-nul', [['#!/usr/bin/env bash\n', '#!/usr/bin/env bash\n']], [], NULENV, 900000);
if (NBASE) NBASE.catch(() => {});
const TKILLS = skip ? null : TIER_MUTANTS.map(([name, edits]) => { const p = launch(name, edits); p.catch(() => {}); return p; });
const OKILLS = skip ? null : OUT_MUTANTS.map(([name, edits]) => { const p = launch(name, edits); p.catch(() => {}); return p; });
const VKILLS = skip ? null : V8FL_MUTANTS.map(([name, edits]) => { const p = launch(name, edits); p.catch(() => {}); return p; });
const GKILLS = skip ? null : GENV_MUTANTS.map(([name, edits]) => { const p = launch(name, edits); p.catch(() => {}); return p; });
const SURV = skip ? null : CONTROLS.map(([name, edits]) => { const p = launch(name, edits); p.catch(() => {}); return p; });
// a row's 4th field, when given, overrides the table's exact; its 5th is a regex the mutant run's output must match
function killRows(table, kills, tableExact = false) { table.forEach(([name, , rows, exact = tableExact, why], i) => {
    test(`deopt-diff --self-test MUST FAIL on mutant ${name}${exact ? ` (exactly its designed row${rows.length > 1 ? 's' : ''})` : ''}`, { skip }, async (t) => {
        const r = await kills[i];
        t.diagnostic(`${name} mutant run: ${r.ms} ms of its ${r.cap} ms cap`);   // the CI log then measures every mutant run
        assertKilled(name, r, rows, exact);
        if (why) assert.match(r.stdout, why, `mutant ${name}: red for another reason`);
    });
    // revert check: the unmutated script must NOT satisfy the same assertion (one shared baseline run)
    test(`deopt-diff mutant ${name}: revert check (the unmutated run fails the same assertion)`, { skip }, async () => {
        // a NUL mutant run under the shim is reverted against the unmutated run under the same shim
        const b = envFor(name) === ENV ? base() : await NBASE;
        noTimeout(b);   // outside the throws: a timed-out baseline must not pass the revert check
        // each designed prefix names exactly ONE ok line of the baseline (a widened prefix such as 'e2e' would match many)
        const oks = b.stdout.split('\n').filter((l) => l.startsWith('ok '));
        for (const row of rows) {
            assert.equal(oks.filter((l) => l.startsWith('ok ' + row)).length, 1, `prefix "${row}" must match exactly one self-test row`);
        }
        assert.throws(() => assertKilled(name, b, rows, exact), assert.AssertionError, `mutant ${name}: the kill assertion passes with no mutation`);
    });
}); }
killRows(MUTANTS, KILLS);
killRows(TIER_MUTANTS, TKILLS);
killRows(OUT_MUTANTS, OKILLS, true);
killRows(V8FL_MUTANTS, VKILLS);
killRows(GENV_MUTANTS, GKILLS, true);
CONTROLS.forEach(([name], i) => {
    test(`deopt-diff --self-test control ${name} must SURVIVE`, { skip }, async () => {
        const r = await SURV[i];
        noTimeout(r);
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.equal(okCount(r.stdout), CHECKS);
    });
});

// --- b37 "NUL mutants": the probe + shim pinned (their own rows). ORACLE: the ruling's BSD record semantics (a record
// is cut at its first NUL) and the real awk run directly on the same input, never the shim's own output.
function awkRun(bin, args, input, env = ENV) {
    const r = capSync(bin, args, { input: input === undefined ? undefined : Buffer.from(input, 'latin1'), env }, 30000, 'awk run');
    return { status: r.status, out: r.stdout ? r.stdout.toString('latin1') : '', err: r.stderr ? r.stderr.toString('latin1') : '' };
}
test('nul-awk probe: the host awk reads a<NUL>b as length 3 (NUL-clean) or 1 (truncating); the NUL mutants take the shim iff NUL-clean', { skip }, (t) => {
    t.diagnostic(`host awk ${NUL.awk}: length(a<NUL>b) = ${NUL.len} -> ${NUL.nulClean ? 'NUL-clean: T1 / Rf run under the shim' : 'truncating: T1 / Rf run as is'}`);
    assert.ok(NUL.len === 1 || NUL.len === 3, String(NUL.len));
    assert.equal(NUL.nulClean, NUL.len === 3);
    for (const n of NUL_MUTANTS) assert.ok(MUTANTS.some(([m]) => m === n), `${n} is in MUTANTS`);
    for (const [name] of [...MUTANTS, ...TIER_MUTANTS, ...OUT_MUTANTS, ...V8FL_MUTANTS]) {
        assert.equal(envFor(name), NUL.nulClean && NUL_MUTANTS.has(name) ? NULENV : ENV, name);
    }
});
test('nul-awk shim: first on PATH, execs the real awk (never itself), cuts a<NUL>b to a, NUL-free input and argv byte-identical, exit status kept', { skip }, () => {
    const { awk, real, dir } = NULSHIM;
    assert.ok(real.startsWith('/') && !realpathSync(real).startsWith(dir + '/') && realpathSync(real) !== awk, real);
    assert.equal(readFileSync(awk, 'utf8').split(`my $real = '${real}';`).length - 1, 1, 'the real awk path is baked in, once');
    assert.equal(probeAwk(NULENV).awk, awk, 'the shim is the first awk on the NUL PATH');
    assert.deepEqual(probeAwk(NULENV), { awk, len: 1, nulClean: false });
    assert.equal(awkRun(awk, ['{ print }'], 'a\0b\n').out, 'a\n');
    assert.equal(awkRun(awk, ['{ print NR ":" $0 }'], 'x\0y\nab\n\0zz\nq').out, '1:x\n2:ab\n3:\n4:q\n');
    // a final NUL-led record with no trailing newline stays a record (empty), as on BSD awk (the oracle, when present)
    const LASTNUL = [['{ print NR ":" $0 } END { print NR }'], 'x\n\0y'];
    assert.equal(awkRun(awk, ...LASTNUL).out, '1:x\n2:\n2\n');
    if (process.platform === 'darwin') assert.equal(awkRun('/usr/bin/awk', ...LASTNUL).out, '1:x\n2:\n2\n', 'BSD awk oracle');
    // a NUL line longer than one 65536-byte read: the cut carries across the shim's sysread chunks
    assert.equal(awkRun(awk, ['{ print NR ":" length($0) ":" substr($0, 1, 3) }'], 'a\0' + 'z'.repeat(70000) + '\nb\n').out, '1:1:a\n2:1:b\n');
    const dd = mkdtempSync(join(tmpdir(), 'dd-nulpin-'));
    try {
        writeFileSync(join(dd, 'f1'), 'u:v\nw:z\n');
        const cases = [
            [['-F', ':', '-v', 'k=K', '{ print k, NF, $2, (FILENAME == ARGV[1]) }', join(dd, 'f1')], '', 0, 'K 2 v 1\nK 2 z 1\n'],
            [['{ print length($0) ":" $0 }'], 'p q\tr\n\nlast \x7f~', 0, '5:p q\tr\n0:\n7:last \x7f~\n'],
            [['BEGIN { exit 3 }'], 'x\n', 3, ''],
            [['{ exit 4 }'], 'x\n', 4, ''],
            [['{'], 'x\n', -1, ''],
        ];
        for (const [args, input, rc, text] of cases) {
            const want = awkRun(real, args, input); const got = awkRun(awk, args, input);
            // the oracle: the real awk itself gives the status / text this case was written for (-1: any non-zero)
            assert.deepEqual([rc < 0 ? want.status !== 0 : want.status === rc, want.out], [true, text], `real awk: ${args.join(' ')}`);
            assert.deepEqual({ status: got.status, out: got.out }, { status: want.status, out: want.out }, args.join(' '));
        }
        assert.deepEqual([awkRun(awk, ['BEGIN { exit 3 }'], '').status, awkRun(awk, ['{ exit 4 }'], 'x\n').status], [3, 4]);
        assert.notEqual(awkRun(awk, ['{'], 'x\n').status, 0, 'a syntax error stays non-zero');
        // never itself: a second shim written into a dir that already holds one, that dir first on PATH, still execs the real awk
        const sd = join(dd, 'again'); mkdirSync(sd);
        const s1 = buildNulCutAwk(sd, ENV);
        const s2 = buildNulCutAwk(sd, { ...ENV, PATH: s1.dir + ':' + ENV.PATH });
        assert.deepEqual([s2.awk, realpathSync(s2.real)], [s1.awk, realpathSync(real)]);
        assert.equal(awkRun(s2.awk, ['{ print }'], 'q\0r\n').out, 'q\n');
        // stdin that never reaches EOF (a FIFO held open read-write): an awk that never reads stdin still exits
        const r = capSync('bash', ['-c', 'mkfifo "$1/ff" && exec 3<>"$1/ff" && exec "$2" "BEGIN { print 7 }" <&3', 'pin', dd, awk],
            { encoding: 'utf8', env: ENV }, 20000, 'awk FIFO-stdin pin');
        assert.deepEqual([r.status, r.stdout], [0, '7\n'], r.stderr);
    } finally { rmSync(dd, { recursive: true, force: true }); }
});
test('nul-awk shim on an EMULATED NUL-clean awk (the Linux case on any host): the probe reads 3 under it, 1 with the shim first', { skip }, () => {
    const dd = mkdtempSync(join(tmpdir(), 'dd-nulemu-'));
    try {
        mkdirSync(join(dd, 'emu')); mkdirSync(join(dd, 'cut'));
        const emu = buildNulCleanAwk(join(dd, 'emu'), ENV);
        const envE = { ...ENV, LC_ALL: 'C', PATH: emu.dir + ':' + ENV.PATH };   // C locale: 0xFF is one byte = one char
        assert.deepEqual(probeAwk(envE), { awk: emu.awk, len: 3, nulClean: true });
        assert.equal(awkRun(emu.awk, ['{ print }'], 'a\0b\n').out, 'a\0b\n', 'the emulator keeps the NUL in and out');
        const cut = buildNulCutAwk(join(dd, 'cut'), envE);
        assert.equal(cut.real, emu.awk, 'the shim execs the next awk on PATH (the emulator), not itself');
        const envC = { ...envE, PATH: cut.dir + ':' + envE.PATH };
        assert.deepEqual(probeAwk(envC), { awk: cut.awk, len: 1, nulClean: false });
        assert.equal(awkRun(cut.awk, ['{ print }'], 'a\0b\nc\n').out, 'a\nc\n');
    } finally { rmSync(dd, { recursive: true, force: true }); }
});
// >>> b39 NL gate: the shim dir survives no SIGINT / SIGTERM (test/nul-awk.mjs nulTmpDir). ORACLE: the dir path the
// child printed and the kernel's report of how the child died (close code / signal), never the helper's own word. A
// child node imports the helper, builds the shim in nulTmpDir(), prints `READY <dir>` once DIR/awk is written, then
// blocks until its stdin ends; the parent signals it on that line (no sleep), or (the exit row) ends its stdin. TMPDIR = a private dir the parent removes, so a red run (the
// dir leaked) leaves nothing in the host tmpdir. HEAD's inline 'exit'-only rm fails both signal rows (the dir is left);
// a cleanup that does not re-raise fails them too (the child survives to the cap, or exits with a code).
const NUL_AWK_JS = join(dirname(fileURLToPath(import.meta.url)), 'nul-awk.mjs');
const NULSIG_CAP = 60000;   // new cap = the b38 rule's floor (60000 ms): these rows are new and have no CI timing yet
const NULSIG_CHILD = [
    'const { nulTmpDir, buildNulCutAwk } = await import(process.argv[1]);',
    "const d = nulTmpDir('dd-nulsig-'); buildNulCutAwk(d, process.env);",
    "process.stdout.write('READY ' + d + '\\n');",
    "process.stdin.on('end', () => process.exit(0)); process.stdin.resume();",
    'setInterval(() => {}, 1 << 30);',
].join('\n');
function nulSigRun(sig) {   // sig null: no signal; the parent ends the child's stdin after READY and it exits 0
    const td = mkdtempSync(join(tmpdir(), 'dd-nulsigt-'));
    return new Promise((done) => {
        const ch = spawn(process.execPath, ['--input-type=module', '-e', NULSIG_CHILD, pathToFileURL(NUL_AWK_JS).href],
            { env: { ...ENV, TMPDIR: td }, stdio: ['pipe', 'pipe', 'pipe'] });
        let out = '', err = '', dir = null, built = false;
        const h = armCap(ch, NULSIG_CAP, 'SIGKILL');
        ch.stdout.setEncoding('utf8'); ch.stderr.setEncoding('utf8');
        ch.stderr.on('data', (c) => { err += c; });
        ch.stdout.on('data', (c) => {
            out += c;
            const m = dir === null && /^READY (\/[^\n]*)\n/.exec(out);
            if (m) { dir = m[1]; built = existsSync(join(dir, 'awk')); if (sig) ch.kill(sig); else ch.stdin.end(); }
        });
        ch.on('close', (code, signal) => {
            h.clear();
            const left = dir !== null && existsSync(dir);
            const ents = readdirSync(td);
            rmSync(td, { recursive: true, force: true });
            done({ code, signal, dir, built, left, ents, out, err, timedOut: h.timedOut, cap: h.cap, td });
        });
    });
}
function nulSigReady(r) {
    // by name, before the status asserts: a child alive at its cap swallowed the signal (no re-raise)
    noTimeout({ status: r.code, signal: r.signal, stdout: r.out, stderr: r.err, timedOut: r.timedOut, cap: r.cap },
        'nulTmpDir child (alive at its cap: the signal was swallowed, no re-raise)');
    assert.ok(r.dir !== null && r.dir.startsWith(r.td + '/dd-nulsig-') && r.built, `a READY line naming the built shim dir: ${JSON.stringify(r.out)} ${r.err}`);
}
for (const sig of ['SIGINT', 'SIGTERM']) {
    test(`nulTmpDir: a ${sig}-killed test process removes its shim dir and still dies by ${sig} (status null, signal ${sig})`, { skip }, async () => {
        const r = await nulSigRun(sig);
        nulSigReady(r);
        assert.deepEqual({ code: r.code, signal: r.signal }, { code: null, signal: sig }, `${r.out}${r.err}`);
        assert.equal(r.left, false, `${r.dir} left behind after ${sig}`);
        assert.deepEqual(r.ents, [], 'nothing left in the private TMPDIR');
    });
}
test('nulTmpDir: a normal exit still removes the shim dir (the exit handler), exit 0', { skip }, async () => {
    const r = await nulSigRun(null);
    nulSigReady(r);
    assert.deepEqual({ code: r.code, signal: r.signal }, { code: 0, signal: null }, `${r.out}${r.err}`);
    assert.equal(r.left, false, `${r.dir} left behind after exit`);
    assert.deepEqual(r.ents, [], 'nothing left in the private TMPDIR');
});
test('nulTmpDir pin: deopt-diff / allocation-diff take NULDIR from the helper (no inline mkdtemp, no exit-only rm)', { skip }, () => {
    const dirT = dirname(fileURLToPath(import.meta.url));
    for (const [file, p] of [['deopt-diff.test.mjs', 'dd'], ['allocation-diff.test.mjs', 'ad']]) {
        const src = readFileSync(join(dirT, file), 'utf8');
        const lines = src.split('\n');
        assert.equal(lines.filter((l) => l === "const NULDIR = skip ? null : nulTmpDir('" + p + "-nul-');").length, 1, `${file}: NULDIR from nulTmpDir, once`);
        assert.equal(lines.filter((l) => /^const NULDIR\b/.test(l)).length, 1, `${file}: one NULDIR`);
        assert.equal(lines.filter((l) => /^import \{[^}]*\bnulTmpDir\b[^}]*\} from '\.\/nul-awk\.mjs';$/.test(l)).length, 1, `${file}: imports nulTmpDir`);
        assert.equal(src.split("tmpdir(), '" + p + "-nul-'").length - 1, 0, `${file}: no inline mkdtemp of the shim dir`);
        assert.equal(lines.filter((l) => /process\.on\('exit'[^\n]*NULDIR/.test(l)).length, 0, `${file}: no exit-only rm of NULDIR`);
    }
});
// <<< b39 NL gate
test(`deopt-diff --self-test under the NUL shim (control): the UNMUTATED copy passes all ${CHECKS} checks, the NUL rows included`, { skip }, async (t) => {
    const r = await NBASE;
    t.diagnostic(`NUL control ran ${r.ms} ms of its ${r.cap} ms cap`);   // the CI log then measures NBASE
    noTimeout(r);
    assert.equal(r.status, 0, `NUL control ran ${r.ms} ms of its ${r.cap} ms cap\n` + r.stdout + r.stderr);
    assert.equal(okCount(r.stdout), CHECKS);
    const oks = r.stdout.split('\n').filter((l) => l.startsWith('ok '));
    for (const row of [R.nul, R.nul0]) assert.equal(oks.filter((l) => l.startsWith('ok ' + row)).length, 1, row);
});
// b38 CI-TIMEOUT: a run its cap kills says so. ORACLE: a fake self-test that sleeps 5 s (its sleep detached from the
// pipes, so the kill closes them at once) and the caps given here, never the script. Both runners: runOne (async, armCap)
// and selfTest (capSync). Cap 300 ms -> timedOut, status null, "timed out after 300 ms" (selfTest: thrown by name);
// cap 60000 ms -> exit 0, no timeout.
test('runOne / selfTest cap: a 5 s fake self-test under a 300 ms cap -> timedOut, status null, "timed out after 300 ms"; under 60000 ms -> exit 0', { skip }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dd-cap-'));
    try {
        const p = join(dir, 'slow.sh');
        writeFileSync(p, '#!/usr/bin/env bash\nsleep 5 </dev/null >/dev/null 2>&1\necho "ok fake slow self-test"\n');
        chmodSync(p, 0o755);
        // runOne (armCap) returns the timed-out run: timedOut, status null, noTimeout throws it by name
        const r = await runOne(p, [], ENV, 300);
        assert.equal(r.timedOut, true, `runOne: cap 300 ms on a 5 s run must time out (status ${r.status})`);
        assert.equal(r.status, null, 'runOne');
        assert.ok(timeoutMsg(r).includes('timed out after 300 ms'), `runOne: "${timeoutMsg(r)}"`);
        assert.throws(() => noTimeout(r), /timed out after 300 ms/, 'runOne');
        // b41 Q-TN2: selfTest is capSync, which THROWS a timed-out run by name instead of returning it; the throw is
        // captured (never inside assert.throws) and must be that by-name timeout, killed by SIGTERM (so status null)
        let thrown = null;
        try { selfTest(p, [], 300); } catch (e) { thrown = e; }
        assert.ok(thrown instanceof assert.AssertionError && thrown.message.startsWith('self-test timed out after 300 ms (killed by SIGTERM)\n'),
            `selfTest: cap 300 ms on a 5 s run must throw "self-test timed out after 300 ms (killed by SIGTERM)", got ${thrown && thrown.message}`);
        for (const [how, go] of [['runOne', (cap) => runOne(p, [], ENV, cap)], ['selfTest', async (cap) => selfTest(p, [], cap)]]) {
            const c = await go(60000);   // the inverse control: a cap above the sleep
            assert.deepEqual([c.timedOut, c.status, c.stdout], [false, 0, 'ok fake slow self-test\n'], `${how}: ${c.stderr}`);
            assert.equal(timeoutMsg(c), '', how);
            noTimeout(c);
        }
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
// b40 TA: the b39 CI-FIX mechanism (CI run 42087141421, reviewer NIT 2). ORACLE: a fake self-test that prints one ok
// line, then (last act) writes its pid to a marker and exits; a spawnSync blocker that returns only after the marker
// exists AND ps shows that pid gone or a zombie (kill -0 answers for a zombie) AND a further sleep of cap + 700 ms. The
// run then EXITED and its cap ELAPSED while the loop was blocked: it is no timeout, exit 0, its ok line.
test('runOne cap: a run that exited while a spawnSync blocked the loop past its 300 ms cap -> timedOut false, status 0, its ok line', { skip }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dd-blk-'));
    try {
        const mark = join(dir, 'pid');
        const p = join(dir, 'fast.sh');
        writeFileSync(p, `#!/usr/bin/env bash\necho "ok fake fast self-test"\necho $$ > '${mark}.tmp' && mv '${mark}.tmp' '${mark}'\n`);
        chmodSync(p, 0o755);
        const blk = join(dir, 'block.sh');
        writeFileSync(blk, ['#!/usr/bin/env bash', '[ -n "$(ps -o stat= -p $$ 2>/dev/null)" ] || exit 5',
            'i=0; while [ ! -s "$1" ] && [ $i -lt 600 ]; do sleep 0.1; i=$((i + 1)); done; [ -s "$1" ] || exit 3', 'pid=$(cat "$1")',
            'i=0; while [ $i -lt 600 ]; do st=$(ps -o stat= -p "$pid" 2>/dev/null | tr -d \' \'); case $st in "" | Z*) break ;; esac; sleep 0.1; i=$((i + 1)); done',
            'case $st in "" | Z*) ;; *) exit 4 ;; esac', 'sleep "$2"', ''].join('\n'));
        chmodSync(blk, 0o755);
        const cap = 300; const t0 = Date.now();
        const run = runOne(p, [], ENV, cap);
        const b = capSync('bash', [blk, mark, '1.0'], { encoding: 'utf8', env: ENV }, 120000, 'loop blocker');   // blocks the loop
        assert.equal(b.status, 0, `blocker: 3 = no marker, 4 = the fake still runs, 5 = no ps (${b.signal}) ${b.stderr}`);
        assert.ok(Date.now() - t0 >= cap + 700, 'the loop was blocked past the cap');
        const r = await run;
        assert.deepEqual([r.timedOut, r.status, r.signal, r.stdout], [false, 0, null, 'ok fake fast self-test\n'], `${timeoutMsg(r)} ${r.stderr}`);
        assert.ok(r.ms >= cap, `runOne saw ${r.ms} ms, its cap ${cap} ms was due`);
        assert.equal(timeoutMsg(r), '');
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('timeoutMsg: a timed-out run with a null signal prints its real exit status, never an assumed "killed by SIGTERM"', { skip }, () => {
    // b41 Q-TN2: spawn-cap.mjs timeoutMsg (one wording); the stdout tail carries the ok rows
    const m1 = timeoutMsg({ timedOut: true, cap: 300, signal: null, status: 1, stdout: 'ok a\nok b\n', what: 'self-test' });
    assert.equal(m1, 'self-test timed out after 300 ms (exit status 1, no signal)\n--- stdout (last 8 lines):\nok a\nok b\n--- stderr:\n');
    assert.ok(!m1.includes('SIGTERM'), m1);
    assert.equal(timeoutMsg({ timedOut: true, cap: 300, signal: 'SIGTERM', status: null, stdout: '', what: 'self-test' }),
        'self-test timed out after 300 ms (killed by SIGTERM)\n--- stdout (last 8 lines):\n\n--- stderr:\n');
    assert.equal(timeoutMsg({ timedOut: false, cap: 300, signal: null, status: 1, stdout: '', what: 'self-test' }), '');
    assert.equal(timeoutMsg({ timedOut: true, cap: 300, signal: 'SIGTERM', status: null, stdout: '', what: 'e2e run' }),
        'e2e run timed out after 300 ms (killed by SIGTERM)\n--- stdout (last 8 lines):\n\n--- stderr:\n');
});

// =====================================================================================================================
// P3G4 T4: --self-test --fixtures FIX (the S-9 real-trace rows F1-F17). ORACLE: the P3G4 G4 plan (C + F ok rows and the
// summary line computed from the constants; one `FAIL fixture <driver>.txt` line per missing file; the DESIGNED F rows
// of the M1 / M3 / S1 mutants from .handoff/evidence/p3g4/gv-mutants/MANIFEST.txt), never what the script printed.
// =====================================================================================================================
const FIXN = CHECKS + FIXTURE_ROWS;
const FX = (n) => `fixture F${n} `;   // ends in a space: `fixture F1 ` never names F10-F17
function assertFixturesOk(r) {
    noTimeout(r);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.doesNotMatch(r.stdout, /^FAIL /m);
    assert.equal(okCount(r.stdout), FIXN, `want ${CHECKS} + ${FIXTURE_ROWS} ok rows`);
    const fx = r.stdout.split('\n').filter((l) => l.startsWith('ok fixture '));
    assert.equal(fx.length, FIXTURE_ROWS, `want ${FIXTURE_ROWS} 'ok fixture ' rows`);
    for (let n = 1; n <= FIXTURE_ROWS; n++) assert.equal(fx.filter((l) => l.startsWith('ok ' + FX(n))).length, 1, `one ok row for F${n}`);
    const lines = r.stdout.split('\n').filter((l) => l !== '');
    assert.equal(lines[lines.length - 1], `self-test: ${FIXN} check(s) ok`);
}
// a copy of FIX without deopt.txt: exit 1, the summary FAILED line, exactly one missing-file line and it names deopt.txt
const MISSING = (x) => `FAIL fixture ${x}.txt: missing or not a readable file`;
function assertMissingDeopt(r) {
    noTimeout(r);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /^self-test: \d+ check\(s\) FAILED$/m);
    const lines = r.stdout.split('\n');
    assert.ok(lines.includes(MISSING('deopt')), `missing "${MISSING('deopt')}"\n${r.stdout}`);
    assert.deepEqual(lines.filter((l) => /^FAIL fixture \S+\.txt: missing or not a readable file$/.test(l)), [MISSING('deopt')]);
}
// ifalse: the fixture block never runs, so the run is green with C rows and no fixture row -- red on the C + F count only
function assertCountKill(r) {
    noTimeout(r);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(okCount(r.stdout), CHECKS);
    assert.doesNotMatch(r.stdout, /^ok fixture /m);
    assert.throws(() => assertFixturesOk(r), new RegExp(`want ${CHECKS} \\+ ${FIXTURE_ROWS} ok rows`));
}
const MUT_EDITS = (n) => MUTANTS.find(([m]) => m === n)[1];   // the same exact-once edits as the canned-trace table
const FIX_MUTANTS = [
    ['M1-offset-kept-in-D', MUT_EDITS('M1-offset-kept-in-D'), [1, 3, 5, 7, 12, 15, 16].map(FX)],
    ['M3-prefix-name-match', MUT_EDITS('M3-prefix-name-match'), [8, 10].map(FX)],
    ['S1-OSR-dropped', MUT_EDITS('S1-no-OSR-suffix'), [6, 17].map(FX)],
];
const IFALSE = [['  if [[ -n "$FIXTURES" ]]; then\n    local FXD', '  if false; then\n    local FXD']];
const FXARGS = ['--fixtures', FIX];
// FIX_CAP 780000 for the 5 --fixtures runs (was RUN_CAP 180000; 3x 253.7 s = 761.0 s, rounded up to 60000): CI run
// 42087141421, ubuntu node 24 (job 127455187537: ifalse, M1, M3, S1) and node 26 (job 127455187797: M1, M3) failed
// "timed out after 180000 ms" with their output COMPLETE (ok + FAIL = 109 rows, ifalse 92, the summary line printed):
// they ended while the spawnSync rows "--fixtures FIX" + "--fixtures COPY" (79.4 + 87.1 s, ubuntu 24) blocked the loop.
// Bound per leg = FIX + COPY + the longer of the two (one --fixtures run): 253.7 s ubuntu 24, 248.9 s ubuntu 26,
// 88.5-215.2 s on the other 6 legs. Each row logs its run ms (loop-timed, so a blocked loop counts) for the next CI run.
const FIX_CAP = 780000;
const FBASE = skip ? null : launch('baseline-fix', [['#!/usr/bin/env bash\n', '#!/usr/bin/env bash\n']], FXARGS, ENV, FIX_CAP);
const FKILLS = skip ? null : FIX_MUTANTS.map(([name, edits]) => launch(name, edits, FXARGS, ENV, FIX_CAP));
const IKILL = skip ? null : launch('ifalse', IFALSE, FXARGS, ENV, FIX_CAP);
const fxMs = (t, name, r) => t.diagnostic(`${name} --fixtures run: ${r.ms} ms of its ${r.cap} ms cap`);
for (const p of [FBASE, IKILL, ...(FKILLS || [])]) if (p) p.catch(() => {});

test(`deopt-diff --self-test --fixtures FIX: exit 0, ${CHECKS} + ${FIXTURE_ROWS} ok rows, ${FIXTURE_ROWS} 'ok fixture ' rows, last line 'self-test: ${FIXN} check(s) ok'`, { skip }, () => {
    assertFixturesOk(selfTest(SCRIPT, FXARGS));
});
test('deopt-diff --self-test --fixtures FIX: an unmodified copy outside the repo passes (baseline for the fixture mutants)', { skip }, async (t) => {
    const r = await FBASE;
    fxMs(t, 'baseline-fix', r);
    assertFixturesOk(r);
});
test('deopt-diff --self-test --fixtures COPY (FIX without deopt.txt) -> exit 1 and a FAIL fixture deopt.txt line', { skip }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'dd-fx-'));
    try {
        const cp = join(dir, 'fx');
        mkdirSync(cp);
        for (const n of readdirSync(FIX)) if (n !== 'deopt.txt') copyFileSync(join(FIX, n), join(cp, n));
        assertMissingDeopt(selfTest(SCRIPT, ['--fixtures', cp]));
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('deopt-diff --fixtures missing-file row: revert check (the full FIX run fails the same assertion)', { skip }, async () => {
    const b = await FBASE;
    noTimeout(b);
    assert.throws(() => assertMissingDeopt(b), assert.AssertionError);
});
test(`deopt-diff --self-test --fixtures MUST FAIL the C + F count on mutant ifalse (the fixture block never runs)`, { skip }, async (t) => {
    const r = await IKILL;
    fxMs(t, 'ifalse', r);
    assertCountKill(r);
});
test('deopt-diff mutant ifalse: revert check (the unmutated --fixtures run fails the same assertion)', { skip }, async () => {
    const b = await FBASE;
    noTimeout(b);
    assert.throws(() => assertCountKill(b), assert.AssertionError);
});
FIX_MUTANTS.forEach(([name, , rows], i) => {
    test(`deopt-diff --self-test --fixtures MUST FAIL on mutant ${name} (its designed fixture rows)`, { skip }, async (t) => {
        const r = await FKILLS[i];
        fxMs(t, name, r);
        assertKilled(name, r, rows);
    });
    test(`deopt-diff mutant ${name} --fixtures: revert check (the unmutated run fails the same assertion)`, { skip }, async () => {
        const b = await FBASE;
        noTimeout(b);
        const oks = b.stdout.split('\n').filter((l) => l.startsWith('ok '));
        for (const row of rows) assert.equal(oks.filter((l) => l.startsWith('ok ' + row)).length, 1, `prefix "${row}" must match exactly one self-test row`);
        assert.throws(() => assertKilled(name, b, rows), assert.AssertionError, `mutant ${name}: the kill assertion passes with no mutation`);
    });
});

// PLAN-md46 G1 "Shared -h text for G2-G5, verbatim" (MD-46), compared with all whitespace runs collapsed to one space
const V8FL_HELP = 'Accepted: V8 flags this node lists in --v8-options -- bool as --flag or --no-flag (never --noflag), numeric as ' +
    '--flag=N -- except log / trace / print / prof / perf / dump / snapshot / file flags. Refused, exit 2 at the latest ' +
    'after one --v8-options read and before any measured run: every node option (--run, --test, --watch, --check, ' +
    '--inspect, --cpu-prof, --snapshot-blob, ...), every string-valued V8 flag, and the tool\'s own flags above.';
// L3 G2 (PLAN-g2 T6): the --ablate parts of -h, the same way: the usage line, the maintainer-approved text of what SAME
// claims (PROPOSAL-l3-ablation, verbatim) and the spawn counts
const ABL_HELP = ['deopt-diff.sh [opts] --fn LIST --ablate FLAG DRIVER ablate mode: one driver, without and with FLAG',
    'SAME means FLAG changed nothing this tool measures in this window on this node. It is not proof the optimization is ' +
    'unused: the window may run a tier the flag does not govern (e.g. Maglev code under --no-turbo-escape). An ablation can ' +
    'move the result either way (switching inlining off can remove allocation).',
    '2 + 2 x runs in all (8 at --runs 3). With --ablate one more', '3 + 2 x runs in all (9 at --runs 3)', '4 + 2 x runs in all (10 at --runs 3)'];
function assertHelp(r) {
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stdout, /^deopt-diff\.sh -- the DEOPTIMIZATIONS of NAMED functions/m);
    assert.match(r.stdout, /cannot read driver output in run <k> \(<mktemp\|tee\|tr\|awk\|append> exited <rc>\)/);
    assert.match(r.stdout, /the first failure in the order awk > tr > tee > append > driver exit\s+is named/);
    const flat = r.stdout.replace(/\s+/g, ' ');
    assert.equal(flat.split(V8FL_HELP).length - 1, 1, 'the shared MD-46 -h text exactly once (whitespace collapsed)');
    assert.ok(flat.includes('-r / -e / -p are refused as non-flags. ' + V8FL_HELP), 'the shared text follows the -r / -e / -p sentence');
    for (const x of ABL_HELP) assert.equal(flat.split(x).length - 1, 1, `the --ablate text exactly once: ${x}`);
}
test('deopt-diff -h: exit 2, the usage header (reason list and precedence line) and the shared MD-46 --v8-flags text', { skip }, () => {
    const r = capSync('bash', [SCRIPT, '-h'], { encoding: 'utf8', env: ENV }, 60000, 'deopt-diff -h');
    assertHelp(r);
    // must fail: the same -h less any one of the --ablate texts (startsWith: node 26 puts `0 !== 1` after a given message)
    const flat = r.stdout.split('\n').map((l) => l.trim()).join('\n');
    for (const x of ABL_HELP) {
        const cut = flat.replace(new RegExp(x.split(' ').map((w) => w.replace(/[^A-Za-z0-9]/g, '\\$&')).join('\\s+')), '');
        assert.notEqual(cut, flat, x);
        assert.throws(() => assertHelp({ ...r, stdout: cut }), (e) => e.message.startsWith(`the --ablate text exactly once: ${x}`));
    }
});

// --- e2e rows from the B2-r2 review: fail-closed shapes no self-test row pins. A fake node (bash) answers --version
// with v26.8.2, --v8-options with a canned list (MD-46: test/fixtures/v8flags/v8-options.v26.8.2.txt lines 1551-1552,
// verbatim) and otherwise cats ./trace.txt of its cwd (the driver's dir); every spawn is logged, both answers included.
// Canned V8 node v26.8.2 lines (copied from the self-test's canned trace; fn = add).
const E9 = '[completed compiling 0x060e65bf5b89 <JSFunction add (sfi = 0xf7e008dc999)> (target TURBOFAN_JS) - took 0.009, 0.245, 0.003 ms]';
const D10 = '[bailout (kind: deopt-eager, reason: not a Smi): begin. deoptimizing 0x060e65bf5b89 <JSFunction add (sfi = 0xf7e008dc999)>, 0x140083075c49 <Code TURBOFAN_JS>, opt id 2, bytecode offset 2, deopt exit 0, FP to SP delta 32, caller SP 0x00016eeed198, pc 0x00011f6425b4]';
const REASON = (why) => `  add: NO-VERDICT -- after: unparseable trace line naming 'add' in run 1: ${why}`;

// run SCRIPTPATH: before = the mono trace (E only), after = AFTER (raw bytes); -> { status, lines, spawns, out }
const E2E_CAP = 60000;   // the per-run cap of an e2e run (capSync: a timed-out run throws "e2e run timed out after ...")
// ign (b100 T11-PIPE, e2eIgn below): null = the plain run; { trap } = the TIER_AWK shim first on PATH, and with trap true
// the run goes through `bash -c 'trap "" PIPE; exec bash "$@"'` (SIGPIPE ignored)
function e2e(script, after, ign = null) {
    const dir = mkdtempSync(join(tmpdir(), 'dd-e2e-'));
    try {
        const fk = join(dir, 'fk');
        mkdirSync(fk);
        writeFileSync(join(fk, 'node'), [`#!${process.env.BASH || '/bin/bash'}`, 'd=$(dirname "$0")', 'echo x >>"$d/log"',
            'case "$1" in --version) echo v26.8.2; exit 0 ;; esac', 'case "$1" in --v8-options) cat "$d/v8o.txt"; exit 0 ;; esac',
            'if [ -f ./trace.txt ]; then cat ./trace.txt; fi', 'exit 0', ''].join('\n'));
        chmodSync(join(fk, 'node'), 0o755);
        writeFileSync(join(fk, 'v8o.txt'), '  --allow-natives-syntax (allow natives syntax)\n        type: bool  default: --no-allow-natives-syntax\n');
        for (const [n, text] of [['before', E9 + '\n'], ['after', after]]) {
            mkdirSync(join(dir, n));
            writeFileSync(join(dir, n, 'driver.js'), '');
            writeFileSync(join(dir, n, 'trace.txt'), text);
        }
        writeFileSync(join(fk, 'log'), '');
        let args = [script, '--node', join(fk, 'node'), '--fn', 'add', join(dir, 'before', 'driver.js'), join(dir, 'after', 'driver.js')];
        let env = ENV;
        if (ign) {
            // the self-test's T11 shim (mktaw tap): on `-v side=*` as args 3-4 (TIER_AWK only) print a tier line, exit 5,
            // never read its inputs; every other awk execs the host awk (NUL.awk: the absolute path probeAwk found)
            const ta = join(dir, 'tap');
            mkdirSync(ta);
            writeFileSync(join(ta, 'awk'), [`#!${process.env.BASH || '/bin/bash'}`,
                'case "${3:-} ${4:-}" in "-v side="*) echo "tier    add  x  PARTIAL"; exit 5 ;; esac', `exec ${NUL.awk} "$@"`, ''].join('\n'));
            chmodSync(join(ta, 'awk'), 0o755);
            env = { ...ENV, PATH: ta + ':' + ENV.PATH };
            if (ign.trap) args = ['-c', 'trap "" PIPE; exec bash "$@"', 'bash', ...args];
        }
        const r = capSync('bash', args, { encoding: 'utf8', env, cwd: dir }, E2E_CAP, 'e2e run');
        const out = r.stdout + r.stderr;
        // timedOut / cap / signal / stdout / stderr / what: the shape noTimeout reads (a revert row checks it outside its throws)
        return { status: r.status, out, lines: out.split('\n'), spawns: readFileSync(join(fk, 'log'), 'utf8').split('\n').filter(Boolean).length,
            timedOut: r.timedOut, cap: r.cap, signal: r.signal, stdout: r.stdout, stderr: r.stderr, what: r.what };
    } finally { rmSync(dir, { recursive: true, force: true }); }
}
// exit 2, one VERDICT line (NO-VERDICT, never SAME / DIFF), 8 spawns (R=3: 1 version + 1 --v8-options + 3 + 3), the OWN reason line
function assertX(r, why) {
    assert.equal(r.status, 2, r.out);
    assert.deepEqual(r.lines.filter((l) => l.startsWith('VERDICT ')), ['VERDICT NO-VERDICT'], r.out);
    assert.equal(r.spawns, 8, r.out);
    assert.ok(r.lines.includes(REASON(why)), `missing reason line "${REASON(why)}"\n${r.out}`);
}
const E_ROWS = [
    // E1: the real V8 glue -- a non-bracket glue token (so KEEP_AWK keeps it only through its clause), then the E line WITH its space after "compiling", then a D line
    ['E1 glued ....[completed compiling (with the space) then a D line', `....${E9}\n${D10}\n`, 'trace text not at line start',
        // teeth: without the glued-E clause the E vanishes, the D alone counts: after has 1 deopt vs 0 -> DIFF exit 1
        [[GE_X, 'else if (index($0, "[bailout") > 0) x(']]],
    // E2: CR glue -- "abc" CR then the bailout on one physical line
    ['E2 CR glue: abc CR [bailout ...] on one line', `${E9}\nabc\r${D10}\n`, 'trace text not at line start',
        // teeth: without the bailout clause the line is silently dropped -> after = 1 E, 0 D -> SAME exit 0
        [['else if (index($0, "[bailout") > 0 || index($0, "[completed compiling") > 0) x(', 'else if (index($0, "[completed compiling") > 0) x(']]],
    // E3: a CRLF-terminated bailout: the CR stays on the line, so the record fails its own parse (never SAME / DIFF)
    ['E3 CRLF bailout', `${E9}\n${D10}\r\n`, 'bailout: after code tier',
        // teeth: a record awk that strips the trailing CR parses the bailout and counts a deopt (after 0 -> 1) -> DIFF exit 1, not 2
        [[AWK0, "DEOPT_AWK='\n{ sub(/\\r$/, \"\") }\nfunction names("]]],
];
for (const [label, after, why, teeth] of E_ROWS) {
    test(`deopt-diff e2e ${label} -> exit 2, NO-VERDICT, '${why}'`, { skip }, () => {
        assertX(e2e(SCRIPT, after), why);
    });
    test(`deopt-diff e2e ${label}: revert check (a script lacking the guard fails the row)`, { skip }, () => {
        const dir = mkdtempSync(join(tmpdir(), 'dd-et-'));
        try {
            const p = variant(dir, 'teeth', teeth);
            const r = e2e(p, after);
            noTimeout(r);   // a timed-out teeth run already threw inside e2e (capSync); a no-op kept as a guard outside the throws
            assert.throws(() => assertX(r, why), assert.AssertionError);
        } finally { rmSync(dir, { recursive: true, force: true }); }
    });
}

// --- b50 G-DDAWK T1 (PLAN-b50-ddawk.md ASSERTIONS 1, 2, 4). ORACLE: the plan text only, never the script's output.
// Each row was written BEFORE its fix (todo until G-DDAWK landed). The
// frozen b50-audit-before-bd0192f build fails every row (exit 0 / 1, or the reason / tier line missing). Teeth: a
// per-clause revert variant() of the NEW awk line must fail the row that only that clause can catch (rows
// that also hold a second bad byte, e.g. 'E9 CR D10', carry no variant).
const dropClause = (cl, tail, k) =>
    ['if (' + cl.join(' || ') + tail, 'if (' + cl.filter((_, i) => i !== k).join(' || ') + tail];
const CL1 = ['index(r, "\\r") > 0', 'index(r, "[") > 0', 'index(r, "]") > 0'];   // plan TASK 1 (bailout reason)
const CL2 = ['substr(s, p, 3) != ">, "', 'index(s, "]") != length(s)', 'index(s, "[") > 0',
    'index(s, "\\r") > 0'];   // TASK 2
const CL3 = ['index(r, "]") != length(r)', 'index(r, "[") > 0', 'index(r, "\\r") > 0'];   // TASK 3 (compiled)
const TL1 = ') { x("bailout: CR or bracket in the reason")';
const TL2 = ') { x("bailout: after code tier")';
const TL3 = ') { x("completed compiling: after target")';
const DE = E9.slice(0, -1);   // E9 without its closing bracket
const DD = D10.slice(0, -1);
const RS1 = 'bailout: CR or bracket in the reason';
const RS2 = 'bailout: after code tier';
const RS3 = 'completed compiling: after target';
// L9 U1: one line that holds two ` (sfi = ` is refused by the name rule, which runs before the record's own parse (was RS3)
const RS4 = 'compile: a second (sfi = in the line';
const reasonD = (to) => `${E9}\n${D10.replace('not a Smi', to)}\n`;
const A3_ROWS = [
    // [label, after trace, reason, [[variant name, edits], ...] each failing THIS row]
    ['A3 E9 CR D10', `${E9}\r${D10}\n`, RS4, []],
    ['A3 E9 space D10 (one space between, not glued)', `${E9} ${D10}\n`, RS4, []],
    ['A3 E9 minus ] then [x]', `${DE}[x]\n`, RS3, [['A3c-no-bracket-clause', [dropClause(CL3, TL3, 1)]]]],
    ['A3 E9 minus ] then CR x]', `${DE}\rx]\n`, RS3, [['A3c-no-CR-clause', [dropClause(CL3, TL3, 2)]]]],
    ['A3 E9 space x]', `${E9} x]\n`, RS3, [['A3c-no-close-clause', [dropClause(CL3, TL3, 0)]]]],
    ['A3 D10 space D10', `${E9}\n${D10} ${D10}\n`, RS2, []],
    ['A3 D10 space E9', `${E9}\n${D10} ${E9}\n`, RS2, []],
    ['A3 D10 minus ] then CR junk]', `${E9}\n${DD}\rjunk]\n`, RS2,
        [['A3b-no-CR-clause', [dropClause(CL2, TL2, 3)]]]],
    ['A3 D10 minus ] then [x]', `${E9}\n${DD}[x]\n`, RS2,
        [['A3b-no-bracket-clause', [dropClause(CL2, TL2, 2)]]]],
    ['A3 D10 space x]', `${E9}\n${D10} x]\n`, RS2, [['A3b-no-close-clause', [dropClause(CL2, TL2, 1)]]]],
    ['A3 reason with CR', reasonD('not a Smi\rX'), RS1, [['A3a-no-CR-clause', [dropClause(CL1, TL1, 0)]]]],
    ['A3 reason with [', reasonD('not a [Smi'), RS1, [['A3a-no-open-clause', [dropClause(CL1, TL1, 1)]]]],
    ['A3 reason with ]', reasonD('not a Smi]'), RS1, [['A3a-no-close-clause', [dropClause(CL1, TL1, 2)]]]],
];
for (const [label, after, why, isos] of A3_ROWS) {
    test(`deopt-diff e2e G-DDAWK ${label} -> exit 2, NO-VERDICT, '${why}'`, { skip }, () => {
        assertX(e2e(SCRIPT, after), why);
    });
    for (const [vname, edits] of isos) {
        test(`deopt-diff e2e G-DDAWK ${label}: revert ${vname} (the clause removed fails the row)`,
            { skip }, () => {
                const dir = mkdtempSync(join(tmpdir(), 'dd-ea3-'));
                try {
                    const r = e2e(variant(dir, vname, edits), after);
                    noTimeout(r);
                    assert.throws(() => assertX(r, why), assert.AssertionError);
                } finally { rmSync(dir, { recursive: true, force: true }); }
            });
    }
}

// A4: a glued '[completed compilingX' record, then 20000 good E lines: judge() must drain its pipe (no SIGPIPE on
// the printf feeding awk), so the X reason is read and the tier line counts all 20000 compiles. Text: the plan.
const A4_AFTER = '[completed compilingX' + E9.slice(20) + '\n' + (E9 + '\n').repeat(20000);
const A4_TIER = 'tier    add  after  compiles MAGLEV 0, MAGLEV-OSR 0, TURBOFAN_JS 20000, TURBOFAN_JS-OSR 0';
// A4_TIER text confirmed: B1 stop gate (out-a4.txt) / b50 review
const A4_WHY = 'completed compiling: no space after the prefix';
const X_NEW = "awk '/^X / && !n++ { print substr($0, 3) }'";
const X_OLD = "awk '/^X /{ print substr($0, 3); exit }'";   // the frozen early-exit form (SIGPIPE on printf)
function assertA4(r) {
    assertX(r, A4_WHY);
    assert.equal(r.lines.filter((l) => l === REASON(A4_WHY)).length, 1, r.out.slice(0, 4000));
    const nt = r.lines.filter((l) => l.includes(A4_TIER)).length;
    assert.equal(nt, 1, `want one "${A4_TIER}"\n${r.out.slice(0, 3000)}`);
    assert.doesNotMatch(r.out, /Broken pipe|unexpected error/);
}
test('deopt-diff e2e G-DDAWK A4 glued record then 20000 E lines -> exit 2, reason once, tier line, no SIGPIPE',
    { skip }, () => { assertA4(e2e(SCRIPT, A4_AFTER)); });
test('deopt-diff e2e G-DDAWK A4: revert (judge() with the early exit back fails the row)',
    { skip }, () => {
        const dir = mkdtempSync(join(tmpdir(), 'dd-ea4-'));
        try {
            const r = e2e(variant(dir, 'A4-exit-back', [[X_NEW, X_OLD]]), A4_AFTER);
            noTimeout(r);
            assert.throws(() => assertA4(r), assert.AssertionError);
        } finally { rmSync(dir, { recursive: true, force: true }); }
    });

// b100 T11-PIPE (PLAN-GC Branch S TASK 4, ASSERTION A2; rulings Q-B100-T11 (a), Q-B100-T11-556 (a)): tier_fn's two
// <(printf ...) producers feed a TIER_AWK that may exit before it reads them. With SIGPIPE ignored (as the CI runner is
// inferred to do) a producer still writing gets EPIPE and bash's printf prints `printf: write error: Broken pipe`
// into the tool's stderr. The after trace carries 16384 `@@LITE-MARK pad` lines (256 KiB > the 64 KiB pipe buffer),
// so the "$4" producer blocks on a full pipe and the text is deterministic (P1: 10/10 with SIGPIPE ignored, 0/10 at
// default; .handoff/evidence/b100-t11/P1-summary.txt). ORACLE: the plan's row text, never the script's output.
// Before = E9, after = E9 + pad: no deopt either side, so the verdict is SAME (exit 0); the shim's exit 5 is REPORTED
// only (one unreadable tier line per side), never part of the verdict.
const IGN_AFTER = E9 + '\n' + '@@LITE-MARK pad\n'.repeat(16384);
const IGN_UNR = ['before', 'after'].map((s) => `tier    add  ${s}  unreadable (awk exited 5)`);
const e2eIgn = (script, after, trap = true) => e2e(script, after, { trap });
function assertIgn(r) {
    assert.equal(r.status, 0, r.out.slice(0, 3000));
    assert.deepEqual(r.lines.filter((l) => l.startsWith('VERDICT ')), ['VERDICT SAME'], r.out.slice(0, 3000));
    assert.equal(r.spawns, 8, r.out.slice(0, 3000));
    assert.equal(r.lines.filter((l) => l.includes('unreadable (awk exited 5)')).length, 2, r.out.slice(0, 3000));
    for (const l of IGN_UNR) assert.ok(r.lines.includes(l), `missing "${l}"\n${r.out.slice(0, 3000)}`);
    assert.doesNotMatch(r.out, /PARTIAL/);
    assert.doesNotMatch(r.stderr, /write error|Broken pipe/);
    assert.doesNotMatch(r.out, /write error|Broken pipe/);
}
test('deopt-diff e2e b100 T11-PIPE: SIGPIPE ignored, TIER_AWK exits 5 unread, 256 KiB after trace -> exit 0, VERDICT SAME, 2 unreadable lines, no write error',
    { skip }, () => { assertIgn(e2eIgn(SCRIPT, IGN_AFTER)); });
test('deopt-diff e2e b100 T11-PIPE: twin (the producers\' 2>/dev/null reverted) fails the row with a producer write error',
    { skip }, (t) => {
        const dir = mkdtempSync(join(tmpdir(), 'dd-eig-'));
        try {
            const r = e2eIgn(variant(dir, 'T11-producer-stderr-back', [[NEW_557, OLD_557]]), IGN_AFTER);
            noTimeout(r);
            assert.throws(() => assertIgn(r), assert.AssertionError);
            assert.match(r.stderr, /write error/, r.out.slice(0, 3000));   // the trigger fires (A2: >= 1 match)
            t.diagnostic(`twin: exit ${r.status}, ${(r.stderr.match(/write error/g) || []).length} write error line(s) in stderr`);
        } finally { rmSync(dir, { recursive: true, force: true }); }
    });
test('deopt-diff e2e b100 T11-PIPE: control -- the same twin with SIGPIPE at default passes the row (the trap wrapper is load-bearing)',
    { skip }, () => {
        const dir = mkdtempSync(join(tmpdir(), 'dd-eig-'));
        try {
            const r = e2eIgn(variant(dir, 'T11-producer-stderr-back', [[NEW_557, OLD_557]]), IGN_AFTER, false);
            noTimeout(r);
            assertIgn(r);
        } finally { rmSync(dir, { recursive: true, force: true }); }
    });

// A5: an `@@LITE-MARK op ...` line that also carries `;;; deoptimize at` text is a MARKER line, no deopt position:
// the bad op line is reported (exit 1 DIFF: after has 1 deopt, before 0), never swallowed as the position.
const A5_TIER = 'tier    add  after  ops until TURBOFAN_JS: markers unreadable '
    + '(bad op line: want @@LITE-MARK op <1-15 digits>)';
const A5_POS = ';;; deoptimize at <file:///work/drv.js:1:31>';
const A5_G = 'if (PD > 0 && substr($0, 1, 11) != "@@LITE-MARK" && (p = index($0, ";;; deoptimize at ")) > 0)';
const A5_NOG = 'if (PD > 0 && (p = index($0, ";;; deoptimize at ")) > 0)';
function assertA5(r) {
    assert.equal(r.status, 1, r.out);
    assert.deepEqual(r.lines.filter((l) => l.startsWith('VERDICT ')), ['VERDICT DIFF'], r.out);
    assert.equal(r.spawns, 8, r.out);
    assert.equal(r.lines.filter((l) => l.includes(A5_TIER)).length, 1, `want one "${A5_TIER}"\n${r.out}`);
}
for (const [label, op] of [['op BOGUS', 'BOGUS'], ['op 7', '7']]) {
    // the 'op 7' row: the trailing text makes the op line bad (intended; confirmed: b50 review)
    const after = `${E9}\n${D10}\n@@LITE-MARK op ${op}    ${A5_POS}\n`;
    test(`deopt-diff e2e G-DDAWK A5 marker line '${label}' + deoptimize text -> exit 1 DIFF, markers unreadable`,
        { skip }, () => { assertA5(e2e(SCRIPT, after)); });
    test(`deopt-diff e2e G-DDAWK A5 '${label}': revert (without the @@LITE-MARK guard the row fails)`,
        { skip }, () => {
            const dir = mkdtempSync(join(tmpdir(), 'dd-ea5-'));
            try {
                const r = e2e(variant(dir, 'A5-no-guard', [[A5_G, A5_NOG]]), after);
                noTimeout(r);
                assert.throws(() => assertA5(r), assert.AssertionError);
            } finally { rmSync(dir, { recursive: true, force: true }); }
        });
}
