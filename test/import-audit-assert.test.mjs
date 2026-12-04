// test/import-audit-assert.test.mjs -- ia-140 G3 B3 T6b (PLAN-G3-rows T6, A2-A5; SPEC C-ROWIDS, C-S5, C-REFUSELEG,
// C-PREMCAP, C-HELPERS): the 14 assert rows of ASSERT-EXPECT.tsv (run-assert.sh port) on the built root
// import-audit.sh, ids `asrt:<case>:<mode>` as ROW_FILE has them.
//   Each row: the premise first (premise column: pass = `premises.mjs <case>` exits 0; fail-on-broken = that AND
//   `premises.mjs <case>.broken` exits 1; n/a = none; each under capSync group:true, C-PREMCAP), then one root run
//   `--runs 2 --timeout 15 assert/<case>.mjs` in its stdout mode (file = a file, stdin /dev/null; pipe = `| cat`;
//   pty = script(1), IA_PTY_ON proves the terminal), then: exit == want, the LAST `VERDICT ` line == want, every `;;`
//   ERE matches some line as a JS RegExp (no grep). A premise failure is red (PREMISE-FAIL), never a skip.
//   Control (run-assert.sh CONTROL, pure, no extra spawn): the asrt:same-value-new-attrs:file output judged against
//   exit 0 / CLEAN / no records must MISMATCH. Not a ROW_FILE id ([asrt-control:same-value-new-attrs:file]), kept out
//   of RAN (the lanes count stays 14), runs only when IA_ROW is unset.
// Refusal legs (a major outside 24 / 26 / 27): the premise is skipped (as runRow does) and every row asserts the exact
// refusal (iaLive inside toolRun). Every row first requires the root (a missing root is red, never a skip). The closing
// lanes test demands executed == declared (14) and 0 FAIL. Spawns: capSync only (inside the helper).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { iaRefusal, IA_MAJOR } from './ia-live.mjs';
import {
    FIX, FILES, IA_ROW, iaRowCheck, iaWant, lanesVerdict, declaredFor, toolRun, premiseRun, ereAll, recsOf,
    ASSERT_ROWS,
} from './import-audit-rows.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', 'import-audit.sh');
const FILE = FILES.assert;
const REFUSE = iaRefusal(IA_MAJOR) !== null;
const MODE = Object.freeze({ file: 'null', pipe: 'stdout-pipe', pty: 'stdout-pty' });
const PREMS = new Set(['pass', 'fail-on-broken', 'n/a']);
iaRowCheck();   // an IA_ROW no row file declares throws here: the whole file is red

const RAN = [];
const FAILED = [];
function row(id, title, fn) {
    test(`[${id}] ${title}`, { skip: iaWant(id) ? false : `IA_ROW=${IA_ROW}` }, async () => {
        RAN.push(id);
        try {
            assert.ok(existsSync(ROOT), `root ${ROOT} is missing (no built import-audit.sh: every row is red)`);
            await fn();
        } catch (e) { FAILED.push(id); throw e; }
    });
}
const flat = (s) => s.split('\n').join('|');
const verdictOf = (out) => {
    const v = out.split('\n').filter((l) => l.startsWith('VERDICT ')).pop();
    return v === undefined ? '' : v.slice('VERDICT '.length);
};
// run_assert check_row: exit, last VERDICT line, every ERE -> '' (match) or the reason
function checkRow(rc, out, wexit, wverd, rx) {
    if (String(rc) !== wexit) return `exit ${rc} != ${wexit}`;
    if (verdictOf(out) !== wverd) return `verdict [${verdictOf(out)}] != ${wverd}`;
    if (!ereAll(out, rx)) return `records [${recsOf(out)}] miss ${rx}`;
    return '';
}
const PREM = join(FIX, 'assert', 'premises.mjs');
const OUTS = new Map();   // id -> the tool output of a measured run (the control reads asrt:same-value-new-attrs:file)

for (const r of ASSERT_ROWS) {
    row(r.id, `${r.case} stdout ${r.mode} premise ${r.premise}: exit ${r.rc} ${r.verdict}`, () => {
        assert.ok(PREMS.has(r.premise), `unknown premise column ${r.premise}`);
        assert.ok(r.mode in MODE, `unknown stdout mode ${r.mode}`);
        if (!REFUSE && r.premise !== 'n/a') {
            const p = premiseRun(PREM, [r.case], { what: `premise ${r.case}` });
            assert.equal(p.rc, 0, `PREMISE-FAIL: ${r.case} exit ${p.rc}: ${flat(p.out).slice(0, 240)}`);
            if (r.premise === 'fail-on-broken') {
                const b = premiseRun(PREM, [`${r.case}.broken`], { what: `premise ${r.case}.broken` });
                assert.equal(b.rc, 1, `PREMISE-FAIL: ${r.case}.broken must exit 1 (teeth) but exited ${b.rc}: `
                    + flat(b.out).slice(0, 240));
            }
        }
        // --timeout 15 (was 5 through 619e303): macOS CI read 1-2 rows per leg out at 5 s (ia-140-s15 Unit 0); 3x
        // headroom. Worst case if every run hangs to it: 14 rows x (canary + 2 runs) x 15 s = 630 s (was 210 s),
        // far inside the 7200000 ms per-file --test-timeout (node 22 bounds a whole file) and TOOL_CAP 600 s per row.
        const t = toolRun(ROOT, { args: ['--runs', '2', '--timeout', '15', join(FIX, 'assert', `${r.case}.mjs`)],
            mode: MODE[r.mode], what: `[${r.id}]` });
        if (t.refused) { assert.equal(REFUSE, true, 'refused on a measured major'); return; }
        assert.equal(t.err, '', `[${r.id}] mode ${r.mode}: ${t.err}\nREADING [${r.id}] ${flat(t.out)}`);
        OUTS.set(r.id, { rc: t.rc, out: t.out });
        const why = checkRow(t.rc, t.out, r.rc, r.verdict, r.rx);
        assert.equal(why, '', `MISMATCH ${why}: exit=${t.rc} verdict=${verdictOf(t.out)} records=[${recsOf(t.out)}]`
            + `\nREADING [${r.id}] ${flat(t.out)}`);
    });
}

// the run-assert.sh CONTROL (out of the lanes count, see header)
const CTL = 'asrt:same-value-new-attrs:file';
test(`[asrt-control:same-value-new-attrs:file] must-fail control: ${CTL} output vs exit 0 / CLEAN / - MISMATCHes`,
    { skip: IA_ROW === undefined ? false : `IA_ROW=${IA_ROW}: the control runs only in a full run` }, () => {
        assert.ok(existsSync(ROOT), `root ${ROOT} is missing (no built import-audit.sh: every row is red)`);
        if (REFUSE) { assert.equal(OUTS.size, 0, 'a refusal leg stored a measured output'); return; }
        const o = OUTS.get(CTL);
        assert.ok(o !== undefined, `${CTL} produced no output (its row failed first)`);
        assert.notEqual(checkRow(o.rc, o.out, '0', 'CLEAN', '-'), '',
            'CONTROL FAILED: a wrong expectation reported PASS');
        assert.equal(checkRow(o.rc, o.out, '1', 'DIRTY', '^  G changed parseInt x1$'), '', 'the control output moved');
    });

// ---- lanes -------------------------------------------------------------------------------------------------------
test(`[lanes] ${FILE}: executed == declared (${declaredFor(FILE).length}), 0 FAIL`, () => {
    assert.equal(declaredFor(FILE).length, 14);
    const v = lanesVerdict(FILE, RAN, FAILED);
    assert.ok(v.ok, v.why);
});
