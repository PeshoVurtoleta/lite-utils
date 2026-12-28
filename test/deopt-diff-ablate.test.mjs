// test/deopt-diff-ablate.test.mjs -- the mutants of ../deopt-diff.sh --ablate (L3 G2, PLAN-g2 T5): every one must turn exactly
// its designed DA rows of --self-test red, for its designed reason. ORACLE: the rows and texts of the plan's T5 table; the
// exact sets were measured, and are the same DA rows on the whole self-test and on the cut one below. TIER: DETERMINISTIC (a fake node only).
// A whole self-test per mutant would be slow, and the slow CI legs are near their limit. So a run here is a CUT copy: the
// script with the edit, less the self-test rows before DA1, none of which gives --ablate (cut() below; the script itself has
// no way to run one row). M-why-swap, M-raw-base and M-tier-leg break the old modes too: older rows see that, not this file. The first test proves the cut: the unmutated cut copy runs DA1-DA13, all ok, and nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { armCap, noTimeout } from './spawn-cap.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'deopt-diff.sh');
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
// NODE_V8_COVERAGE = undefined, not a delete: node's child_process puts a missing key back into the child env
const ENV = { ...process.env };
for (const k of ['NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'GIT_EDITOR', 'EDITOR', 'VISUAL']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;
const ROWS = 13;   // DA1-DA13

// --- the mutants: [name, what, the exact red rows, edits (one match each), [row, a regex on the text that row FAILs with]] ---
// The three M-flag-* also redden DA7 and DA11: their fake node exits 3 on the leg it knows by the end of its argv.
const LEG_RUN = '"${TRACE_FLAGS[@]}" ${4:+"$4"} "./$2"';
const MS = '    MSB=$(d_ms "${RECB[0]}"); MSA=$(d_ms "${RECA[0]}")\n';
const NOI = (x) => `$(d_ms "$(printf '%s\\n' "\${${x}[0]}" | grep -v '^I ')")`;   // d_ms without the I records
const ORPHAN = 'JWHY="invalidation of \'$fn\' without an optimized compile in run 1"; return 0';
const NULLC = 'JWHY="null control: run $((i + 1)) differs from run 1 ($dl)"; return 0';
const HELD = '; abl_held "$NODE_BIN" "$ABLATE"; fi';
const NL_OUT = '[[ -z "$OUT" ]] || nl_refuse "--out (resolved)" "$OUT"';
const ABM = [
    ['M-flag-off', 'FLAG missing on the ablated leg', [1, 7, 10, 11],
        [[LEG_RUN, '"${TRACE_FLAGS[@]}" "./$2"']],
        [1, /8-options\/(T \.\/driver\.js\/){4}/]],
    ['M-flag-both', 'FLAG on both legs', [1, 7, 10, 11],
        [[LEG_RUN, '"${TRACE_FLAGS[@]}" ${ABLATE:+"$ABLATE"} "./$2"']],
        [1, /8-options\/(T --no-turbo-inlining \.\/driver\.js\/){4}/]],
    ['M-flag-first', 'FLAG before the trace flags', [1, 7, 10, 11],
        [[LEG_RUN, '${4:+"$4"} "${TRACE_FLAGS[@]}" "./$2"']],
        [1, /--no-turbo-inlining T \.\/driver\.js\//]],
    ['M-rename', 'the record lines say before / after', [1, 2, 4, 5, 8, 10],
        [['if [[ -n "$ABLATE" ]]; then l=${l/before=/', 'if false; then l=${l/before=/']],
        [1, /    before=1 after=0  \[add@TURBOFAN_JS\]/]],
    ['M-no-inval', 'invalidations not compared in ablate mode', [2],
        [[MS, `    if [[ -n "$ABLATE" ]]; then MSB=${NOI('RECB')}; MSA=${NOI('RECA')}; else\n${MS}    fi\n`]],
        [2, /^FAIL .*: 0\|VERDICT SAME\|/]],
    ['M-compiles', 'compiles compared in ablate mode (nc_ms for d_ms)', [3, 4, 5, 8],
        [[MS, `${MS}    if [[ -n "$ABLATE" ]]; then MSB=$(nc_ms "\${RECB[0]}"); MSA=$(nc_ms "\${RECA[0]}"); fi\n`]],
        [3, /^FAIL .*: 1\|VERDICT DIFF\|/]],
    ['M-state-base', 'the not-compiled state off on base', [4, 8],
        [['if [[ $VB == NO-VERDICT && $IB == 1 && $VA == OK ]]; then', 'if false; then']],
        [4, /NO-VERDICT -- base: no optimized compile of 'other'/]],
    ['M-state-abl', 'the not-compiled state off on ablated', [5],
        [['elif [[ $VA == NO-VERDICT && $IA == 1 && $VB == OK ]]; then', 'elif false; then']],
        [5, /NO-VERDICT -- ablated: no optimized compile of 'add'/]],
    ['M-state-empty', 'the state as an empty multiset', [4, 5, 8],
        [['B) MSB=$NCT ;; A) MSA=$NCT ;;', 'B) MSB="" ;; A) MSA="" ;;']],
        [5, /^FAIL .*: 0\|VERDICT SAME\|/]],
    ['M-state-both', 'not compiled on both legs taken as two OK legs', [6],
        [['if [[ $VB == NO-VERDICT && $IB == 1 && $VA == OK ]]; then', 'if [[ $IB == 1 && $IA == 1 ]]; then VB=OK; VA=OK; elif [[ $VB == NO-VERDICT && $IB == 1 && $VA == OK ]]; then']],
        [6, /^FAIL .*: 0\|VERDICT SAME\|/]],
    ['M-why-swap', 'each leg prints the reason of the other', [6, 7, 8, 9],
        [['NO-VERDICT -- $LEG_B: $WB"', 'NO-VERDICT -- $LEG_B: $WA"'], ['NO-VERDICT -- $LEG_A: $WA"', 'NO-VERDICT -- $LEG_A: $WB"']],
        [7, /base: unparseable trace line naming 'add'.*ablated: no optimized compile/]],
    ['M-x-state', 'an unreadable trace line taken as "not compiled"', [7],
        [[': $x"; return 0; fi', ': $x"; JINL=1; return 0; fi']],
        [7, /1\|VERDICT DIFF/]],
    ['M-old-state', 'the state compared without --ablate too', [6],
        [['if [[ -n "$ABLATE" ]]; then   # NCL', 'if true; then   # NCL']],
        [6, /#1\|VERDICT DIFF\|6\|0/]],
    ['M-read-state', 'an unreadable driver output taken as "not compiled"', [7],
        [['exited ${JRC[$i]#* })"; return 0', 'exited ${JRC[$i]#* })"; JINL=1; return 0']],
        [7, /1\|VERDICT DIFF/]],
    ['M-orphan-state', 'an invalidation without a compile taken as "not compiled"', [8],
        [[ORPHAN, ORPHAN.replace('return 0', 'JINL=1; return 0')]],
        [8, /1\|VERDICT DIFF/]],
    ['M-jinl-kept', 'JINL not reset per leg and fn', [8],
        [['JV=NO-VERDICT; JWHY=""; JINL=0', 'JV=NO-VERDICT; JWHY=""']],
        [8, /1\|VERDICT DIFF/]],
    ['M-null-state', 'a null control failure taken as "not compiled"', [9],
        [[NULLC, NULLC.replace('return 0', 'JINL=1; return 0')]],
        [9, /1\|VERDICT DIFF/]],
    ['M-raw-base', "the ablated leg's raw output written to raw/base", [7, 10],
        [['"${OUT:+$OUT/raw/$LEG_A/run.$k.txt}"', '"${OUT:+$OUT/raw/$LEG_B/run.$k.txt}"']],
        [10, /\|\. \.\/raw \.\/raw\/ablated \.\/raw\/base \.\/raw\/base\/run\.1\.txt/]],
    ['M-raw-extra', 'an extra empty raw/before', [10],
        [['mkdir -p -- "$OUT/raw/$LEG_B" "$OUT/raw/$LEG_A"', 'mkdir -p -- "$OUT/raw/before" "$OUT/raw/$LEG_B" "$OUT/raw/$LEG_A"']],
        [10, / \.\/raw\/before /]],
    ['M-tier-leg', "the ablated tier lines read base's run", [11],
        [['tier_fn "$fn" "$LEG_A" "${RCA[0]}" "${TXA[0]}"', 'tier_fn "$fn" "$LEG_A" "${RCA[0]}" "${TXB[0]}"']],
        [11, /tier    add  ablated  cycles 0: TURBOFAN_JS > deopt/]],
    ['M-r-form', 'the one-token form not tested', [12],
        [['[[ "$ABLATE" == --[A-Za-z]* && "$ABLATE" != *[[:space:]]* ]] || die "--ablate takes one flag', 'true || die "--ablate takes one flag']],
        [12, /--ablate -r \S+: 2\|VERDICT NO-VERDICT\|2\|/]],
    ['M-r-pair', 'a ref / file pair not refused', [12],
        [['[[ $STAGED == 0 ]] || die "--ablate and a ref', 'true || die "--ablate and a ref']],
        [12, /--before a --after b: .*got 0/]],
    ['M-r-count', 'the DRIVER count not tested', [12],
        [['[[ ${#POS[@]} -eq 1 ]] || die "--ablate takes exactly', 'true || die "--ablate takes exactly']],
        [12, /--ablate --no-turbo-inlining (\S+) \1: 1\|VERDICT DIFF\|7\|/]],
    ['M-r-none', 'the ablate-mode "DRIVER not found" dropped (the other text names a side)', [12],
        [['[[ -f "${POS[0]}" && -r "${POS[0]}" ]] || die "DRIVER not found', 'true || die "DRIVER not found']],
        [12, /\/none: .*DRIVER \(before\) not found/]],
    ['M-r-nl', 'a newline or CR in FLAG refused by the form test, which echoes it', [12],
        [['nl_refuse "--ablate" "$ABLATE"\n', '']],
        [12, /no blank\), got '--no-turbo-inlining\nVERDICT SAME'/]],
    ['M-r-own', "FLAG not held against the script's own refusal list", [12],
        [['own_refuse "--ablate" "$ABLATE"\n', ':\n']],
        [12, /--ablate --trace_opt \S+: 2\|VERDICT NO-VERDICT\|2\|/]],
    ['M-r-pinned', 'a FLAG that --v8-flags already sets not refused', [12],
        [['[[ "$FLAG_NAME" != "$ABL_NAME" ]] || die', 'true || die']],
        [12, /--v8-flags --turbo-inlining --ablate --no-turbo-inlining \S+: 1\|VERDICT DIFF\|8\|/]],
    ['M-r-twice', "--ablate twice gets --fn's text", [12],
        [['      [[ "$a" != --ablate || "$GOTOPT" != *" $a "* ]] || die "$a given twice"\n', '']],
        [12, /--ablate given twice \(give one comma list\)/]],
    ['M-held-off', 'the node is not asked whether FLAG took effect', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13],
        [[HELD, '; fi']],
        [13, /--ablate --no-inert \S+: 1\|VERDICT DIFF\|6\|0\|tree /]],
    ['M-held-late', 'the node asked after --out was made', [13],
        [[HELD, '; fi'], [NL_OUT, `if [[ -n "$ABLATE" ]]; then abl_held "$NODE_BIN" "$ABLATE"; fi\n${NL_OUT}`]],
        [13, /--ablate --no-inert \S+: 2\|VERDICT NO-VERDICT\|3\|0\|tree /]],
];
// the control: a syntax error where --ablate is read. Red, but no reason above may fit it
const BROKEN = ['C-syntax', 'a planted syntax error', null, [['  LEG_B=base; LEG_A=ablated;', '  if then\n  LEG_B=base; LEG_A=ablated;']]];

function one(src, from, to, what) {
    assert.equal(src.split(from).length - 1, 1, `${what}: must match exactly once: ${from}`);
    return src.replace(from, () => to);
}
// the self-test less its rows before DA1; the definitions the DA rows use (canned lines, fake node, spawn, has) stay
const CUTS = [
    ['  # --- DEOPT_AWK: records ---\n', '  # --- this script end to end: a fake node (bash) logs argv'],
    ['  has() { grep -c -F -x -e "$1" "$d/sp.out" || true; }\n', '  # --- DA1-DA13: --ablate (L3 G2).'],
];
function cut(src) {
    for (const [a, b] of CUTS) {
        for (const x of [a, b]) one(src, x, x, 'cut');
        const i = src.indexOf(a) + a.length; const j = src.indexOf(b);
        assert.ok(i < j, `cut: ${a} comes before ${b}`);
        src = src.slice(0, i) + src.slice(j);
    }
    return one(src, CUTS[1][1], `  local o="" y=""\n${CUTS[1][1]}`, 'cut');   // two locals of the cut rows
}

// 6 at a time, started by the first test that needs one
let active = 0;
const waiting = [];
function gate() { return new Promise((res) => { const go = () => { active++; res(); }; if (active < 6) go(); else waiting.push(go); }); }
function release() { active--; const w = waiting.shift(); if (w) w(); }
const RUN_CAP = 240000;
function runOne(path) {
    return new Promise((res) => {
        const c = spawn('bash', [path, '--self-test'], { env: ENV });
        let out = ''; let err = ''; const t0 = Date.now();
        const h = armCap(c, RUN_CAP, 'SIGTERM');   // SIGTERM: the script's EXIT trap then removes its own temp dir
        c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; });
        c.on('close', (status, signal) => {
            h.clear();
            res({ status, signal, stdout: out, stderr: err, timedOut: h.timedOut, cap: h.cap, what: 'cut self-test', ms: Date.now() - t0 });
        });
    });
}
function launch([name, , , edits]) {
    const p = (async () => {
        await gate();
        const dir = mkdtempSync(join(tmpdir(), 'dda-mut-'));
        try {
            let src = readFileSync(SCRIPT, 'utf8');
            for (const [from, to] of edits) src = one(src, from, to, `mutant ${name}`);
            const f = join(dir, 'deopt-diff.sh');
            writeFileSync(f, cut(src)); chmodSync(f, 0o755);
            return await runOne(f);
        } finally { rmSync(dir, { recursive: true, force: true }); release(); }
    })();
    p.catch(() => {});
    return p;
}
let RUNS = null;
function runs() {
    if (!RUNS) RUNS = { base: launch(['unmutated', '', null, []]), broken: launch(BROKEN), mut: ABM.map(launch) };
    return RUNS;
}

const blocks = (r) => r.stdout.split(/^(?=(?:ok|FAIL) DA\d+ )/m).filter((b) => /^(?:ok|FAIL) DA/.test(b));
const num = (b) => Number(/^\S+ DA(\d+)/.exec(b)[1]);
const red = (r) => blocks(r).filter((b) => b.startsWith('FAIL ')).map(num);
// what row n printed instead of its expectation; '' when it is not red
const gotOf = (r, n) => (blocks(r).find((b) => b.startsWith(`FAIL DA${n} `)) ?? '').split('\n  want: ')[0];
function assertKilled(r, [name, , rows, , [row, why]]) {
    noTimeout(r);
    assert.equal(r.status, 1, `mutant ${name} survived: ${r.stdout}${r.stderr}`);
    assert.deepEqual(blocks(r).map(num), Array.from({ length: ROWS }, (_, i) => i + 1), `mutant ${name}: not every row ran`);
    assert.deepEqual(red(r), rows, `mutant ${name}: not exactly its rows\n${r.stdout}`);
    assert.match(r.stdout, new RegExp(`^self-test: ${rows.length} check\\(s\\) FAILED$`, 'm'));
    assert.match(gotOf(r, row), why, `mutant ${name}: DA${row} is red for another reason`);
}

test('deopt-diff --ablate mutants: the cut, unmutated self-test runs exactly DA1-DA13, all ok', { skip }, async (t) => {
    const r = await runs().base;
    noTimeout(r);
    t.diagnostic(`cut self-test: ${r.ms} ms of its ${r.cap} ms cap`);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.deepEqual(r.stdout.split('\n').filter((l) => /^(ok|FAIL) /.test(l)).map((l) => /^\S+ \S+/.exec(l)[0]), Array.from({ length: ROWS }, (_, i) => `ok DA${i + 1}`));
    assert.match(r.stdout, new RegExp(`^self-test: ${ROWS} check\\(s\\) ok$`, 'm'));
});

test('deopt-diff --ablate mutants: the table holds 30, and every DA row is red under at least one', { skip }, () => {
    assert.equal(ABM.length, 30);
    assert.deepEqual([...new Set(ABM.flatMap((m) => m[2]))].sort((a, b) => a - b), Array.from({ length: ROWS }, (_, i) => i + 1));
});

test('deopt-diff --ablate mutants, control: a planted syntax error is red and fits no reason of the table', { skip }, async () => {
    const r = await runs().broken;
    noTimeout(r);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout + r.stderr, /syntax error/);
    for (const m of ABM) {
        assert.ok(red(r).includes(m[4][0]), `DA${m[4][0]} is not red`);
        assert.doesNotMatch(gotOf(r, m[4][0]), m[4][1], `the reason of ${m[0]} fits a broken build`);
    }
});

ABM.forEach((m, i) => {
    test(`deopt-diff --ablate mutant ${m[0]} (${m[1]}): exactly ${m[2].map((n) => `DA${n}`).join(' ')} red, for its reason`, { skip }, async (t) => {
        const r = await runs().mut[i];
        t.diagnostic(`${m[0]}: ${r.ms} ms of its ${r.cap} ms cap`);
        assertKilled(r, m);
        const b = await runs().base;   // the unmutated run must fail the same assertion
        noTimeout(b);
        assert.throws(() => assertKilled(b, m), assert.AssertionError);
    });
});
