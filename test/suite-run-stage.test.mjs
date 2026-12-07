// test/suite-run-stage.test.mjs -- suite-run staged pairs, lanes r6 lane M (LiteUtils 1.5.0 PLAN-G2 B4, task 7).
// Only the rows test/suite-run.test.mjs does not have: the seventh runner refusal seen from outside (8 checks) and
// the two-pair stage probe (1 check). Tier: DETERMINISTIC (fake tools, a private git repo per check, no node started
// by the runner: `--node /bin/sh`). Helpers come from ./suite-run-rows.mjs (lane T's module, imported, never edited).
// Oracle sources (the spec texts, never the runner's code paths):
//   (a) NEXT-S "FOR LANE T" + Q-LR5S-MODSHAPE: the two ruled wordings of the seventh refusal, the two-line refusal
//       shape, "both modes", and the order of the refusals inside one pair.
//   (b) PLAN-G2 SPEC: the stage `<B>/<name>/stage` is written in pass 2 before the pair's first tool and removed
//       after the pair's LAST run; lane T's finding F-T2 (no other check sees a root that keeps pair 1's stage while
//       pair 2 runs: the exit-time cleanup hides the last pair).
// Rows: `G2 <id> (live root)`, 9 of them (env SUITE_RUN_ROOT, else PKG/suite-run.sh). No history twins here: the
// permanent teeth of these 9 checks are the mutants M8 and M3 of test/suite-run-mutants.test.mjs.
// The CHECKS_ONLY switch: the mutants file needs STAGE_CHECKS without these 9 rows registered a second time, and the
// batch owns two files (no third module). The rows are registered UNLESS globalThis[CHECKS_ONLY] === true, a symbol
// only the mutants file sets, before its dynamic import. It is never an environment variable and never process.argv
// (either could switch the rows off from outside: fail-open). It needs node's default process isolation per test
// file: with isolation off, the mutants file's assignment would reach this file's own run and drop its rows.
// Spec readings (each flagged in the lane hand-back):
//   1. "0 spawns" = no ledger file at all (a fake appends its ledger line before anything else).
//   2. The refusal shape is read as the brief rules it: stderr line 1 is EXACTLY the ruled line; exactly one stderr
//      line is `VERDICT NO-VERDICT` (a count, not a position); exit 2; no stdout line starts with `VERDICT `.
//   3. A control counts as refused on an exit other than 0 / 1 OR on 0 spawns.
//   4. File mode: every module= value has the basename M.js = basename(--after), so the sixth refusal (the file-mode
//      basename check) cannot be what refuses it; ref mode: r1 and r2 are commits, so no ref refusal can either.
//   5. "the stage is there" = `<B>/<name>/stage` is a directory entry (-e or -L) at the moment a tool runs.
//   6. Pairs run in glob order (p, then q), and "removed after the pair's last run" = before the next pair's first
//      tool starts: while q's tool runs, p's stage is absent.
//   7. Nothing is asserted about q's stage while p runs (the spec does not rule it).
//   8. No row pins WHERE the seventh refusal sits among the others (NEXT-S: R3 | R1 | R2 | R7 | R4 | R6): every MS
//      run gives its staging options and a basename M.js. A row for it is a FILLER (it would also enter M8's WANT).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIVE, DRIVER, mkStaged, stagedConf, run, readLedger, spawns, listing, lexists }
    from './suite-run-rows.mjs';

const CHECKS_ONLY = Symbol.for('lite-utils.suite-run-stage.checks-only');

// the two-line equivalents of the rows module's unexported helpers
const err1 = (r) => (r.errLines.length > 0 ? r.errLines[0] : '(no stderr line)');
const exitP = (r, want) => (r.fail !== null ? r.fail
    : r.status === want ? null : `runner exit ${r.status}, want ${want}; stderr line 1: ${err1(r)}`);
const liveArgs = (e, extra) => ['--tools', e.tools, '--node', '/bin/sh', '--baseline', e.base, ...extra, e.pkg];
const REF12 = ['--before-ref', 'r1', '--after-ref', 'r2'];
const MODENV = { SRT_MOD: 'M.js' };

// ---- (a) the seventh runner refusal: the shape of module=, both modes -------------------------------------------
const REL = (v) => `suite-run: p: module= must be relative to the top of the git repository, got '${v}'`;
const SEG = (v) => `suite-run: p: module= must not have an empty, '.' or '..' segment, got '${v}'`;
const MS_VALUES = [
    ['abs', '/abs/M.js', REL],
    ['empty', 'src//M.js', SEG],
    ['dot', 'src/./M.js', SEG],
    ['dotdot', 'src/../src/M.js', SEG],
];
const MS_MODES = [
    ['ref', () => REF12],
    ['file', (e) => ['--before', e.fb, '--after', e.fa]],
];

// like the rows module's checkRefusal: (i) a control that must run, in its own env; (ii) the defect in a fresh env
export function checkModShape(root, id, value, want, modeArgs) {
    // (i) the CONTROL: the same mode with module=src/M.js is not refused
    let e = mkStaged();
    try {
        const r = run(root, e, liveArgs(e, modeArgs(e)), `suite-run ${id} control`, MODENV);
        if (r.fail !== null) return `control: ${r.fail}`;
        const n = spawns(e);
        if (!(r.status === 0 || r.status === 1) || n < 1) {
            return `control refused: ${err1(r)} (exit ${r.status}, ${n} spawns; want exit 0 or 1, >= 1 spawn)`;
        }
    } finally { e.cleanup(); }
    // (ii) the defect, in a fresh env
    e = mkStaged();
    try {
        writeFileSync(join(e.pair, 'lite.conf'), stagedConf('deopt-diff', value));
        const args = liveArgs(e, modeArgs(e));
        const before = listing(e.base);
        const r = run(root, e, args, `suite-run ${id} defect`, MODENV);
        const x = exitP(r, 2);
        if (x !== null) return x;
        if (r.outLines.some((l) => l.startsWith('VERDICT '))) {
            return `a stdout VERDICT line on a refusal (stderr line 1: ${err1(r)}): ${r.stdout}`;
        }
        if (err1(r) !== want) return `stderr line 1 is "${err1(r)}", want exactly "${want}"`;
        const nv = r.errLines.filter((l) => l === 'VERDICT NO-VERDICT').length;
        if (nv !== 1) return `${nv} stderr lines "VERDICT NO-VERDICT", want 1 (stderr line 1: ${err1(r)}): ${r.stderr}`;
        if (readLedger(e) !== null) {
            return `${spawns(e)} spawns before the refusal, want no ledger (stderr line 1: ${err1(r)})`;
        }
        const after = listing(e.base);
        if (after !== before) {
            return `the baseline dir changed on a refusal (stderr line 1: ${err1(r)}): `
                + `${JSON.stringify(before)} -> ${JSON.stringify(after)}`;
        }
        return null;
    } finally { e.cleanup(); }
}

// ---- (b) the two-pair probe -------------------------------------------------------------------------------------
// The PROBE fake, written over <tools>/deopt-diff.sh and <tools>/bytecode-budget.sh of the env dir: the rows
// module's ledger line (tool, argv joined by 0x1f, pid), then one line `<tool> <pair> present|absent` for pair p and
// pair q in <snap>/probe.txt (is <SRT_BASE>/<pair>/stage a directory entry right now?), then <ctl>/<tool>.{out,err,rc}
const PROBE = [
    '#!/bin/bash',
    't=$(basename "$0" .sh)',
    'c=$SRT_CTL/$t',
    'av=; f=1',
    'for x in "$@"; do',
    '  if [ $f = 1 ]; then f=0; else av=$av$(printf "\\037"); fi',
    '  av=$av$x',
    'done',
    'printf "%s\\t%s\\t%s\\n" "$t" "$av" "$$" >> "$SRT_LEDGER"',
    'mkdir -p "$SRT_SNAP"',
    'for p in p q; do',
    '  s=absent',
    '  if [ -e "$SRT_BASE/$p/stage" ] || [ -L "$SRT_BASE/$p/stage" ]; then s=present; fi',
    '  printf "%s %s %s\\n" "$t" "$p" "$s" >> "$SRT_SNAP/probe.txt"',
    'done',
    '[ -f "$c.out" ] && cat "$c.out"',
    '[ -f "$c.err" ] && cat "$c.err" >&2',
    'rc=0; [ -f "$c.rc" ] && rc=$(cat "$c.rc")',
    'exit "$rc"',
    '',
].join('\n');
const PROBE_TOOLS = ['deopt-diff', 'bytecode-budget'];

// two staged pairs, p (deopt-diff) then q (bytecode-budget), one ref-mode invocation, both fakes a conforming DIFF
export function check2Pstage(root) {
    const e = mkStaged({ tools: 'deopt-diff' });
    try {
        const q = join(e.pkg, 'bench', 'lite', 'q');
        mkdirSync(q);
        writeFileSync(join(q, 'driver.mjs'), DRIVER);
        writeFileSync(join(q, 'lite.conf'), stagedConf('bytecode-budget'));
        for (const t of PROBE_TOOLS) writeFileSync(join(e.tools, `${t}.sh`), PROBE);
        const r = run(root, e, liveArgs(e, REF12), 'suite-run 2Pstage', { SRT_BASE: e.base });
        const x = exitP(r, 1);
        if (x !== null) return x;
        const rows = readLedger(e) || [];
        if (rows.length !== 2) return `${rows.length} spawns, want 2 (stderr line 1: ${err1(r)})`;
        const order = rows.map((w) => w.tool).join(' ');
        if (order !== PROBE_TOOLS.join(' ')) return `the tools ran as "${order}", want "${PROBE_TOOLS.join(' ')}"`;
        const pf = join(e.snap, 'probe.txt');
        const probe = lexists(pf) ? readFileSync(pf, 'utf8').split('\n') : [];
        // what tool `t` saw of pair `pair`: 'present' / 'absent', or the reason there is no single probe line
        const saw = (t, pair) => {
            const head = `${t} ${pair} `;
            const mine = probe.filter((l) => l.startsWith(head));
            return mine.length === 1 ? mine[0].slice(head.length) : `(${mine.length} probe lines "${head}...")`;
        };
        if (saw('deopt-diff', 'p') !== 'present') {
            return `the probe did not see p's stage while p ran (deopt-diff p: ${saw('deopt-diff', 'p')})`;
        }
        if (saw('bytecode-budget', 'q') !== 'present') {
            return `the probe did not see q's stage while q ran (bytecode-budget q: ${saw('bytecode-budget', 'q')})`;
        }
        if (saw('bytecode-budget', 'p') !== 'absent') {
            return "pair p's stage is still there while pair q runs "
                + `(bytecode-budget p: ${saw('bytecode-budget', 'p')})`;
        }
        for (const pair of ['p', 'q']) {
            if (lexists(join(e.base, pair, 'stage'))) return `<B>/${pair}/stage is left after the run`;
        }
        return null;
    } finally { e.cleanup(); }
}

// ---- the list: [id, (root) => null | problem] -- the contract of the rows module's G2_CHECKS ---------------------
export const STAGE_CHECKS = [
    ...MS_VALUES.flatMap(([name, value, line]) => MS_MODES.map(([mode, modeArgs]) => {
        const id = `MS${name} [${mode}]`;
        return [id, (root) => checkModShape(root, id, value, line(value), modeArgs)];
    })),
    ['2Pstage', (root) => check2Pstage(root)],
];

// ---- the rows (not registered when the mutants file imports this file for STAGE_CHECKS) --------------------------
if (globalThis[CHECKS_ONLY] !== true) {
    for (const [id, fn] of STAGE_CHECKS) {
        test(`G2 ${id} (live root)`, async () => {
            assert.equal(await fn(LIVE), null, `live root ${LIVE}`);
        });
    }
}
