// test/import-audit-probes-merged.test.mjs -- ia-140 G3 B3 T5 (PLAN-G3-rows T5, A2-A5; SPEC C-ROWIDS, C-S5,
// C-REFUSELEG, C-PREMCAP, C-HELPERS): run-probes.sh lane 3 (10 rows) + lane 4 (31 rows) = 41 rows on the built root
// import-audit.sh through test/import-audit-rows.mjs (FROZEN, G3 B1).
//   lane 3: 8 data rows dir[...] (runRow) + bespoke pct%20dir-dirty (the %20 dir loads the real file: DIRTY) and
//           short-vs-long-AA (a short dir and a > 120-char dir read the same CLEAN baseline).
//   lane 4: 22 data merged rows (runRow; premise first, then the audit in its stdin / stdout mode) + 9 bespoke:
//           merged-premise-teeth (a private copy of the helper whose row table points C5-limit-worker-file at the
//           broken twin: the row fails on its premise and the root never runs), pty-unavailable-fails /
//           pty-not-in-effect-fails (C5-limit-worker-pty with no script binary / a fake script giving no terminal:
//           the row FAILS, never skips), R-attacks-* x4 (metaRow: judgeAttack on canned input), PC-cap-inner (the
//           premise child cap, 2 s, fires in both premise scripts) and PC-cap-outer (capSync group:true kills a hung
//           premise script: `premise __hang_self timed out after 3000 ms (killed by SIGKILL)`, no "(child cap)"; once
//           through the row's cap, once through IA_PREM_RUNNER_CAP_S=3). The 5 non-metaRow bespoke rows run as
//           teethRow(id) (G3-TEETH: their bodies live in the helper, so G4 runs them on a mutated copy).
// Refusal legs (a major outside 24 / 26 / 27): every tool row asserts the exact refusal (iaLive inside toolRun); the
// pure rows run their own check. Every row first requires the root (a missing root is red, never a skip). IA_ROW=<id>
// runs exactly that row; the closing lanes test demands executed == declared (41) and 0 FAIL. Spawns: capSync only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { iaRefusal, IA_MAJOR } from './ia-live.mjs';
import {
    FIX, FILES, IA_ROW, iaRowCheck, iaWant, lanesVerdict, declaredFor, runRow, toolRun, workDir,
    verifyOutput, readingHead, metaRow, teethRow, PROBE_ROWS,
} from './import-audit-rows.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', 'import-audit.sh');
const FILE = FILES.merged;
const REFUSE = iaRefusal(IA_MAJOR) !== null;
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
const passRow = (id, o = {}) => {
    const r = runRow(ROOT, id, o);
    if (REFUSE) assert.equal(r.res, 'refused', `[${id}] refusal leg`);
    else assert.equal(r.res, 'pass', r.reading);
};
const flat = (s) => s.split('\n').join('|');
const bl = (out) => {
    const l = out.split('\n').find((x) => x.includes('baseline snapshot:'));
    return l ? l.trim() : '';
};
// a G3-TEETH row: teethRow on the live helper must pass (its detail names the defect otherwise)
const teeth = async (id) => {
    const t = await teethRow(id);
    assert.equal(t.pass, true, t.detail);
};

// ---- lane 3 ------------------------------------------------------------------------------------------------------
for (const r of PROBE_ROWS.filter((x) => x.lane === 3 && x.kind === 'dir')) {
    row(r.id, `tricky dir ${JSON.stringify(r.arg)}: rc 0 CLEAN`, () => passRow(r.id));
}
row('pct%20dir-dirty', 'a module under pct%20dir is the real file: rc 1 DIRTY, G added __ia_added x1', () => {
    const w = workDir();
    try {
        const d = join(w.dir, 'tricky', 'pct%20dir');
        mkdirSync(d, { recursive: true });
        copyFileSync(join(FIX, 'add-global.mjs'), join(d, 'dirty.mjs'));
        const t = toolRun(ROOT, { args: [join(d, 'dirty.mjs')], work: w, what: '[pct%20dir-dirty]' });
        if (REFUSE) { assert.equal(t.refused, true); return; }
        assert.ok(verifyOutput(t.rc, 1, t.out, 'DIRTY', ['G added __ia_added x1']),
            `${readingHead(t.out)} rc=${t.rc}\nREADING [pct%20dir-dirty] ${flat(t.out)}`);
    } finally { w.done(); }
});
row('short-vs-long-AA', 'a short dir and a > 120-char dir: both rc 0 CLEAN, identical baseline line', () => {
    const w = workDir();
    try {
        const s = join(w.dir, 'c2', 's');
        const l = join(w.dir, 'c2', 'long_aaaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbbb',
            'ccccccccccccccccccccccccc', 'ddddddddddddddddddddddddd');
        assert.ok(l.length > 120, `long dir is ${l.length} chars`);
        for (const d of [s, l]) {
            mkdirSync(d, { recursive: true });
            copyFileSync(join(FIX, 'empty.mjs'), join(d, 'm.mjs'));
        }
        const ts = toolRun(ROOT, { args: [join(s, 'm.mjs')], work: w, what: '[short-vs-long-AA] short' });
        const tl = toolRun(ROOT, { args: [join(l, 'm.mjs')], work: w, what: '[short-vs-long-AA] long' });
        if (REFUSE) { assert.equal(ts.refused && tl.refused, true); return; }
        const why = `rc_s=${ts.rc} rc_l=${tl.rc} bl_s=[${bl(ts.out)}] bl_l=[${bl(tl.out)}]\nREADING [short-vs-long-AA] `
            + `--- short dir|${flat(ts.out)}|--- long dir|${flat(tl.out)}`;
        assert.ok(verifyOutput(ts.rc, 0, ts.out, 'CLEAN', ['']) && verifyOutput(tl.rc, 0, tl.out, 'CLEAN', [''])
            && bl(ts.out) !== '' && bl(ts.out) === bl(tl.out), why);
    } finally { w.done(); }
});

// ---- lane 4: data rows -------------------------------------------------------------------------------------------
for (const r of PROBE_ROWS.filter((x) => x.lane === 4 && x.kind === 'merged')) {
    row(r.id, `${r.file} mode ${r.arg} premise ${r.premise}: rc ${r.rc} ${r.verdict}`, () => passRow(r.id));
}

// ---- lane 4: runner teeth ----------------------------------------------------------------------------------------
// merged-premise-teeth, pty-unavailable-fails, pty-not-in-effect-fails, PC-cap-inner, PC-cap-outer: teethRow(id) on
// the live helper (the bodies and their refusal-leg handling are in the helper, G3-TEETH).
row('merged-premise-teeth', 'a broken-twin limit row fails on its premise, before any audit',
    () => teeth('merged-premise-teeth'));
row('pty-unavailable-fails', 'no script binary: C5-limit-worker-pty FAILS with `PTY unavailable`, never skips',
    () => teeth('pty-unavailable-fails'));
row('pty-not-in-effect-fails', 'a fake script giving no terminal: C5-limit-worker-pty FAILS with `PTY not in effect`',
    () => teeth('pty-not-in-effect-fails'));
for (const id of ['R-attacks-mismatch-exit', 'R-attacks-todo-red', 'R-attacks-xpass', 'R-attacks-bad-tag']) {
    row(id, 'judgeAttack teeth on canned lazy1 output (metaRow)', async () => {
        const m = await metaRow(id);
        assert.equal(m.pass, true, m.detail);
    });
}
row('PC-cap-inner', 'child cap 2 s fires in both premise scripts: rc 1, child-cap reason, 0 PPID-1 leftovers',
    () => teeth('PC-cap-inner'));
row('PC-cap-outer', 'capSync group:true kills a hung premise script: the C-PREMCAP text, no "(child cap)"',
    () => teeth('PC-cap-outer'));

// ---- lanes -------------------------------------------------------------------------------------------------------
test(`[lanes] ${FILE}: executed == declared (${declaredFor(FILE).length}), 0 FAIL`, () => {
    assert.equal(declaredFor(FILE).length, 41);
    const v = lanesVerdict(FILE, RAN, FAILED);
    assert.ok(v.ok, v.why);
});
