// test/import-audit-awk-units.test.mjs -- C-NVKILL (ia-140 burst s20 Unit 2 (b) + the (d) control; neon-verify
// VERIFY.md 4.2 + T3-03, proposals/import-audit-awk-units.test.mjs, proposals/T3-budgets.md item 3; SPEC C-NVKILL,
// C-S5, C-HELPERS, C-ROWIDS, C-RESEARCH). Awk-unit rows for the END blocks of the root's TRACE_AWK and FD3_CHECK_AWK.
// Each row reads the program text from the root M.ROOT points at (the line `NAME='` up to the next line that is
// exactly `'`, start line matched exactly once), runs it with awk under H.rowEnv (LC_ALL=C; IA_TEST_AWK_DIR puts mawk
// first on PATH when set; the ci.yml / nightly.yml mawk-first step sets it for this file, C-MAWK A32) on a fixed stdin,
// and pins the WHOLE output. Kills (neon T1 survivors):
//   AU-trace-no-marks      T1-21  `st != 2 && m == ""` -> `st == 1 && m == ""` (no marker at all -> no M -> CLEAN)
//   AU-fd3-dup-baseline    T1-23  `b_ok != 1 || ` -> `b_ok < 1 || ` (two B lines accepted -> CLEAN)
//   AU-fd3-globals-floor   T1-24  `g < 60 || ` -> `g < 0 || ` (dead globals walk -> CLEAN); each floor pinned alone
// Each of the three carries its must-fail control in-file: the twin = the program with the mutant's edit applied
// (split / join, anchor exactly once, never String.replace); the twin's output on the killing input is pinned to the
// wrong value and differs from the live pin, so the row's own assertion reads red on the mutant.
//   AU-a6-token-anchor     D-15 WRONG-REASON fix of PROBE-ROWS.tsv A6-hang-tla (spawns nothing): the row's token is
//   the whole run-1 timeout line, built here from the root's own templates (`cwhy=` / canary `say`, `why=` / run
//   `say`, each exactly once); H.verifyOutput accepts the run-1 reading and refuses the canary-timeout reading.
//   Must-fail control: the old token `timed out after 1s` is accepted on the canary-timeout reading (the false pass).
// Ids AU-* are not ROW_FILE ids (asserted in [lanes]); IA_ROW=<AU id> runs that row only, any other IA_ROW runs none.
// The last test is [lanes]: executed == declared (9: the 4 above + the 5 W rows of IA-B2 T8) and 0 FAIL. Spawns: awk only, capSync only (C-S5), no node: no
// refusal-leg skip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { capSync } from './spawn-cap.mjs';
import * as M from './ia-mutants-lib.mjs';
import * as H from './import-audit-rows.mjs';

const FILE = 'import-audit-awk-units.test.mjs';
const ROOT_TEXT = readFileSync(M.ROOT, 'latin1');
const AWK_CAP = 30000;
const IA_ROW = process.env.IA_ROW;
const DECLARED = Object.freeze(['AU-trace-no-marks', 'AU-fd3-dup-baseline', 'AU-fd3-globals-floor',
    'AU-a6-token-anchor', 'AU-fd3-w-8193', 'AU-fd3-w-trailing', 'AU-fd3-w-unexpected', 'AU-fd3-w-fraction',
    'AU-fd3-w-x-wins']);
const RAN = [];
const FAILED = [];

function row(id, title, fn) {
    test(`[${id}] ${title}`, { skip: IA_ROW === undefined || IA_ROW === id ? false : `IA_ROW=${IA_ROW}` }, () => {
        RAN.push(id);
        try { fn(); } catch (e) { FAILED.push(id); throw e; }
    });
}
// `s` with the literal `old` replaced by `neu`, `old` present exactly once (split / join: no `$'` expansion)
function once(s, old, neu, what) {
    const p = s.split(old);
    assert.equal(p.length, 2, `${what}: anchor matched ${p.length - 1} times, want 1: ${old}`);
    return p.join(neu);
}
// the program between `\nNAME='\n` (exactly once) and the first following line that is exactly `'`
function prog(name) {
    const parts = ROOT_TEXT.split(`\n${name}='\n`);
    assert.equal(parts.length, 2, `${name}: start line matched ${parts.length - 1} times, want 1`);
    const end = parts[1].indexOf("\n'\n");
    assert.ok(end > 0, `${name}: no closing quote line`);
    return parts[1].slice(0, end + 1);
}
function awk(p, input, what) {
    const w = H.workDir();
    try {
        const r = capSync('awk', [p], { cwd: w.dir, env: H.rowEnv(w.tmp), input, encoding: 'latin1',
            stdio: ['pipe', 'pipe', 'pipe'] }, AWK_CAP, what);
        assert.equal(r.status, 0, `${what}: awk rc ${r.status}: ${r.stderr}`);
        return r.stdout;
    } finally {
        w.done();
    }
}
const B = (g, p, s) => `B globals=${g} protos=${p} statics=${s} resources=0\n`;
const OK = (g, p, s) => `OK globals=${g} protos=${p} statics=${s} resources=0\n`;
const BAD = (b, g, p, s) => `ERR empty or malformed baseline snapshot (b=${b} g=${g} p=${p} s=${s})\n`;

// ---- (b) awk units -----------------------------------------------------------------------------------------------
row('AU-trace-no-marks', 'no @@LITE-MARK line at all -> M no @@LITE-MARK start; twin T1-21 drops the M line', () => {
    const p = prog('TRACE_AWK');
    const gc = '[1:0x1] 0.5 ms: Scavenge 1.0 (2.0) -> 0.5 (2.0) MB\n';
    const want = 'M no @@LITE-MARK start\nY 0\n';
    assert.equal(awk(p, '', 'trace empty'), want);
    assert.equal(awk(p, gc, 'trace gc only'), want);
    // passing twin of the st == 1 branch (a --self-test label too; kept so the pair reads by KIND, not presence)
    assert.equal(awk(p, '@@LITE-MARK start\n', 'trace start only'), 'M no @@LITE-MARK end\nY 0\n');
    // must-fail control: the T1-21 edit drops the M line, so the assertion above reads red on the twin
    const t = once(p, 'if (st != 2 && m == "")', 'if (st == 1 && m == "")', 'T1-21 twin');
    const got = awk(t, '', 'twin trace empty');
    assert.equal(got, 'Y 0\n');
    assert.notEqual(got, want);
});

row('AU-fd3-dup-baseline', 'two B lines -> ERR (b=2 ...), one B line -> OK; twin T1-23 reads the two as OK', () => {
    const p = prog('FD3_CHECK_AWK');
    const two = `${B(144, 1046, 2000)}${B(144, 1046, 2000)}R ok\n`;
    const want = BAD(2, 144, 1046, 2000);
    assert.equal(awk(p, `${B(144, 1046, 2000)}R ok\n`, 'fd3 one B'), OK(144, 1046, 2000));
    assert.equal(awk(p, two, 'fd3 two B'), want);
    // must-fail control: the T1-23 edit accepts two B lines
    const t = once(p, 'if (b_ok != 1 || ', 'if (b_ok < 1 || ', 'T1-23 twin');
    const got = awk(t, two, 'twin fd3 two B');
    assert.equal(got, OK(144, 1046, 2000));
    assert.notEqual(got, want);
});

row('AU-fd3-globals-floor', 'at the floors -> OK; g / p / s one below, each alone -> ERR; twin T1-24 reads g-1 OK',
    () => {
        const p = prog('FD3_CHECK_AWK');
        const F = H.FLOORS;
        const g1 = `${B(F.globals - 1, F.protos, F.statics)}R ok\n`;
        const want = BAD(1, F.globals - 1, F.protos, F.statics);
        assert.equal(awk(p, `${B(F.globals, F.protos, F.statics)}R ok\n`, 'fd3 at floors'),
            OK(F.globals, F.protos, F.statics));
        assert.equal(awk(p, g1, 'fd3 g-1'), want);
        assert.equal(awk(p, `${B(F.globals, F.protos - 1, F.statics)}R ok\n`, 'fd3 p-1'),
            BAD(1, F.globals, F.protos - 1, F.statics));
        assert.equal(awk(p, `${B(F.globals, F.protos, F.statics - 1)}R ok\n`, 'fd3 s-1'),
            BAD(1, F.globals, F.protos, F.statics - 1));
        // must-fail control: the T1-24 edit drops the globals floor
        const t = once(p, `g < ${F.globals} || `, 'g < 0 || ', 'T1-24 twin');
        const got = awk(t, g1, 'twin fd3 g-1');
        assert.equal(got, OK(F.globals - 1, F.protos, F.statics));
        assert.notEqual(got, want);
    });

// ---- (d) A6-hang-tla token anchor (VERIFY T3-03; spawns nothing) -------------------------------------------------
// the root's reason templates (single-quoted: `${TIMEOUT}` / `$k` / `$cwhy` / `$why` stay literal shell text)
const T_CWHY = 'timed out after ${TIMEOUT}s';
const T_CANARY = '  NO-VERDICT -- protector liveness canary failed ($cwhy)';
const T_WHY = 'timed out after ${TIMEOUT}s in run $k';
const T_RUN = '  NO-VERDICT -- $why';
const canaryLine = (d) => once(T_CANARY, '$cwhy', once(T_CWHY, '${TIMEOUT}', String(d), 'cwhy'), 'canary say');
const runLine = (d, k) => once(T_RUN, '$why',
    once(once(T_WHY, '${TIMEOUT}', String(d), 'why'), '$k', String(k), 'why k'), 'run say');
const OLD_TOKEN = 'timed out after 1s';
const NEW_TOKEN = '  NO-VERDICT -- timed out after 5s in run 1';

row('AU-a6-token-anchor', 'A6-hang-tla token = the run-1 timeout line: canary-timeout reading refused (D-15)', () => {
    for (const [what, line] of [['canary cwhy', `  cwhy="${T_CWHY}"\n`], ['canary say', `  say "${T_CANARY}"\n`],
        ['run why', `    why="${T_WHY}"\n`], ['run say', `    say "${T_RUN}"\n`]]) {
        assert.equal(ROOT_TEXT.split(line).length - 1, 1, `root template ${what}: want exactly 1 line ${line}`);
    }
    const rs = H.PROBE_ROWS.filter((r) => r.id === 'A6-hang-tla');
    assert.equal(rs.length, 1, 'A6-hang-tla rows');
    const r = rs[0];
    assert.deepEqual([r.lane, r.kind, r.file, r.rc, r.verdict, r.arg, r.premise, [...r.recs]],
        [2, 'probe', 'hang-tla.mjs', '2', 'NO-VERDICT', '--timeout 5', '', [NEW_TOKEN]]);
    const reads = (line, recs) => H.verifyOutput('2', r.rc, `${line}\nVERDICT NO-VERDICT\n`, r.verdict, recs);
    assert.equal(runLine(5, 1), NEW_TOKEN, 'the token is the whole run-1 timeout line');
    assert.equal(reads(runLine(5, 1), r.recs), true, 'run-1 timeout reading');
    assert.equal(reads(canaryLine(5), r.recs), false, 'canary-timeout reading must not match the new token');
    assert.equal(reads(canaryLine(1), r.recs), false, 'canary-timeout reading at 1 s');
    // must-fail control: the old token (run-probes.sh / RESEARCH.md IA-G1 text) passes the canary-timeout reading
    assert.equal(reads(canaryLine(1), [OLD_TOKEN]), true, 'CONTROL: old token vs canary timeout (the false pass)');
    assert.equal(reads(runLine(1, 1), [OLD_TOKEN]), true, 'CONTROL: old token vs run-1 timeout');
});

// ---- IA-B2 (T8, ruled I5 + A28 + A29): the fd-3 record `W <n>` = n bytes left unwritten on stdout at window end ----
// Expected texts come from the ruling, not from the new awk. The input keeps the baseline well formed (at the floors)
// so the W branch is the only one that can speak. W 0 / W 1.5 / W + X read the same on the old awk (unexpected / X
// text); each of those rows therefore also asserts a valid W line, which the old awk reads as `unexpected` (red there).
const W_ERR = (n) => `ERR the module left ${n} bytes unwritten on stdout at window end `
    + '(a write larger than the pipe buffer (8192 bytes on macOS))\n';
const UNEXP = (n) => `ERR unexpected fd-3 record (${n} line(s))\n`;
const BF = () => B(H.FLOORS.globals, H.FLOORS.protos, H.FLOORS.statics);
const OKF = () => OK(H.FLOORS.globals, H.FLOORS.protos, H.FLOORS.statics);

row('AU-fd3-w-8193', 'W 8193 -> the ruled ERR line; W 1 and W 10 -> the same text with their n; no W -> OK', () => {
    const p = prog('FD3_CHECK_AWK');
    assert.equal(awk(p, `${BF()}R ok\n`, 'fd3 no W'), OKF());
    assert.equal(awk(p, `${BF()}W 8193\nR ok\n`, 'fd3 W 8193'), W_ERR(8193));
    assert.equal(awk(p, `${BF()}W 1\nR ok\n`, 'fd3 W 1'), W_ERR(1));
    assert.equal(awk(p, `${BF()}W 10\nR ok\n`, 'fd3 W 10'), W_ERR(10));
});
row('AU-fd3-w-trailing', 'W after `R ok` -> the trailing-record error (the W line is not read as a record)', () => {
    const p = prog('FD3_CHECK_AWK');
    assert.equal(awk(p, `${BF()}R ok\nW 8193\n`, 'fd3 W after R ok'), 'ERR trailing line after R ok (1 line(s))\n');
    // control: the same W before `R ok` is the W error
    assert.equal(awk(p, `${BF()}W 8193\nR ok\n`, 'fd3 W before R ok'), W_ERR(8193));
});
row('AU-fd3-w-unexpected', 'W 0 -> the existing unexpected-record form; W 1 (the smallest valid) -> the W ERR', () => {
    const p = prog('FD3_CHECK_AWK');
    assert.equal(awk(p, `${BF()}W 0\nR ok\n`, 'fd3 W 0'), UNEXP(1));
    assert.equal(awk(p, `${BF()}W 1\nR ok\n`, 'fd3 W 1 boundary'), W_ERR(1));
});
row('AU-fd3-w-fraction', 'W 1.5 -> the existing unexpected-record form; W 15 -> the W ERR', () => {
    const p = prog('FD3_CHECK_AWK');
    assert.equal(awk(p, `${BF()}W 1.5\nR ok\n`, 'fd3 W 1.5'), UNEXP(1));
    assert.equal(awk(p, `${BF()}W 15\nR ok\n`, 'fd3 W 15 boundary'), W_ERR(15));
});
row('AU-fd3-w-x-wins', 'W + an X line -> the X text wins; the same W without X -> the W ERR', () => {
    const p = prog('FD3_CHECK_AWK');
    const want = 'ERR internal field drift: process.stdout.writableLength is string\n';
    assert.equal(awk(p, `${BF()}X process.stdout.writableLength is string\nW 8193\nR ok\n`, 'fd3 X then W'), want);
    assert.equal(awk(p, `${BF()}W 8193\nX process.stdout.writableLength is string\nR ok\n`, 'fd3 W then X'), want);
    assert.equal(awk(p, `${BF()}W 8193\nR ok\n`, 'fd3 W alone'), W_ERR(8193));
});

// ---- lanes -------------------------------------------------------------------------------------------------------
test(`[lanes] ${FILE}: executed == declared (${DECLARED.length}), 0 FAIL`, () => {
    for (const id of DECLARED) assert.equal(H.ROW_FILE.has(id), false, `${id} is a ROW_FILE id`);
    const want = IA_ROW === undefined ? [...DECLARED] : DECLARED.includes(IA_ROW) ? [IA_ROW] : [];
    assert.deepEqual([...RAN].sort(), want.sort(), `${FILE}: ran [${RAN.join(' , ')}] != declared`);
    assert.deepEqual(FAILED, [], `${FILE}: ${FAILED.length} FAIL [${FAILED.join(' , ')}]`);
});
