// test/import-audit-attacks.test.mjs -- ia-140 G3 B3 T6a (PLAN-G3-rows T6, A2-A5; SPEC C-ROWIDS, C-S5, C-REFUSELEG,
// C-HELPERS): the 17 reviewer-attack rows of ATTACK-EXPECT.tsv (run-attacks.sh port) on the built root import-audit.sh,
// ids `atk:<case>:<mode>` as ROW_FILE has them, plus the run-attacks.sh must-fail control (lazy1 null demanding exit
// 1 must MISMATCH).
//   Each row: one root run `--runs 2 --timeout 15 attacks/<case>.mjs` in its stdin mode (null = /dev/null, file =
//   a file, pipe = `printf 'hi\n' |`) through toolRun, then judgeAttack (exit in the row's set, every `;;` ERE matches
//   some line as a JS RegExp, no grep): PASS, or TODO for a todo:<item> row; MISMATCH / XPASS is red.
//   The control is NOT a ROW_FILE id: it is titled [atk-control:lazy1:null], kept out of RAN (the lanes count stays
//   17 == declaredFor) and runs only when IA_ROW is unset (an IA_ROW run is exactly one declared row).
// Deviation from research: the root's stdout goes to a file where research used $(...); C5-env-write runs with null
// stdin where research inherited the runner's stdin (teeth kept: the root always gives the driver /dev/null stdin).
// Refusal legs (a major outside 24 / 26 / 27): every row, the control too, asserts the exact refusal (iaLive inside
// toolRun). Every row first requires the root (a missing root is red, never a skip). The closing lanes test demands
// executed == declared (17) and 0 FAIL. Spawns: capSync only (inside the helper).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { iaRefusal, IA_MAJOR } from './ia-live.mjs';
import {
    FIX, FILES, IA_ROW, iaRowCheck, iaWant, lanesVerdict, declaredFor, toolRun, judgeAttack, ATTACK_ROWS,
} from './import-audit-rows.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', 'import-audit.sh');
const FILE = FILES.attacks;
const REFUSE = iaRefusal(IA_MAJOR) !== null;
const MODE = Object.freeze({ null: 'null', file: 'stdin-file', pipe: 'stdin-pipe' });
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
// one attack run -> null on a refusal leg (toolRun asserted the exact refusal), else { out, rc }
function attackRun(c, m, what) {
    assert.ok(m in MODE, `unknown stdin mode ${m}`);
    // --timeout 15 (was 5 through 619e303): macOS CI read 1-2 rows per leg out at 5 s (ia-140-s15 Unit 0); 3x
    // headroom. Worst case if every run hangs to it: 18 runs (17 rows + the control) x (canary + 2 runs) x 15 s =
    // 810 s (was 270 s), far inside the 7200000 ms per-file --test-timeout (node 22 bounds a whole file).
    const t = toolRun(ROOT, { args: ['--runs', '2', '--timeout', '15', join(FIX, 'attacks', `${c}.mjs`)], mode: MODE[m],
        what });
    if (t.refused) { assert.equal(REFUSE, true, 'refused on a measured major'); return null; }
    assert.equal(t.err, '', `${what}: ${t.err}`);
    return { out: t.out, rc: t.rc };
}

for (const r of ATTACK_ROWS) {
    row(r.id, `${r.case} stdin ${r.mode}: exit in {${r.exits}}, records ${r.rx === '-' ? 'none required' : r.rx}`
        + ` (tag ${r.tag})`, () => {
        const a = attackRun(r.case, r.mode, `[${r.id}]`);
        if (a === null) return;
        const j = judgeAttack(r.case, r.mode, a.out, a.rc, r.exits, r.rx, r.tag);
        assert.ok(j.result === 'PASS' || j.result === 'TODO',
            `${j.line} -> ${j.result}\nREADING [${r.id}] ${flat(a.out)}`);
    });
}

// the run-attacks.sh control: lazy1 is CLEAN; demanding exit 1 must MISMATCH (out of the lanes count, see header)
test('[atk-control:lazy1:null] must-fail control: lazy1 null judged against exit 1 MISMATCHes',
    { skip: IA_ROW === undefined ? false : `IA_ROW=${IA_ROW}: the control runs only in a full run` }, () => {
        assert.ok(existsSync(ROOT), `root ${ROOT} is missing (no built import-audit.sh: every row is red)`);
        const a = attackRun('lazy1', 'null', '[atk-control:lazy1:null]');
        if (a === null) return;
        const j = judgeAttack('lazy1', 'null', a.out, a.rc, '1', '-', '-');
        assert.equal(j.result, 'MISMATCH', `${j.line} -> ${j.result}: CONTROL PASSED (runner has no teeth)`);
        const k = judgeAttack('lazy1', 'null', a.out, a.rc, '0', '-', '-');
        assert.equal(k.result, 'PASS', `${k.line} -> ${k.result}: the control output is not the CLEAN lazy1 reads`);
    });

// ---- lanes -------------------------------------------------------------------------------------------------------
test(`[lanes] ${FILE}: executed == declared (${declaredFor(FILE).length}), 0 FAIL`, () => {
    assert.equal(declaredFor(FILE).length, 17);
    const v = lanesVerdict(FILE, RAN, FAILED);
    assert.ok(v.ok, v.why);
});
