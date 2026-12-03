// test/import-audit-probes-core.test.mjs -- the import-audit probe rows of lanes 0 and 2 (ia-140 G3 B2 T3; PLAN-G3
// T3, A2, A3, A5; SPEC C-ROWIDS, C-S5, C-REFUSELEG, C-HELPERS). 95 rows declared for FILES.core:
//   lane 0 (12)  the run-probes.sh control rows, run as H.metaRow (pure matcher checks, no spawn);
//   lane 2 (82)  68 data rows (37 probe + 31 exact kinds) through H.runRow against the
//                built root, and 14 bespoke rows ported from research/import-audit/probes/run-probes.sh (the 8 that
//                kill root mutants run as H.bespokeRow(ROOT, id), C-G4BESPOKE; 6 of them inject one anchor into a
//                private root copy; NB-runner-no-node is a helper self-row: the helper refuses a non-absolute /
//                non-executable node before any spawn);
//   port-new (1) real-node-fd1-writesync (G1 RISK FILLER): MODULE `fs.writeSync(1,'x')` reads CLEAN on the port root.
// The file starts with the anchor census (each of the 6 inject anchors matches exactly once in the built root; its
// subtest runs bespokeRow on a private root copy and checks it refuses a data id / an unknown id by name) and
// ends with the lanes test (H.lanesVerdict: executed == declared, 0 FAIL; under IA_ROW exactly 1 row ran and passed).
// Ids are the research ids verbatim; a DUP_IDS id runs its lane-2 row here. Every row first asserts the built root
// exists (fail closed: no root -> every row is red, never skipped). Refusal legs (a major outside 24 / 26 / 27): every
// tool run goes through H.toolRun, whose G2 iaLive asserts the exact refusal; lane 0 and the self-row run as on any
// major. Every spawn goes through capSync (the helper's).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as H from './import-audit-rows.mjs';
import { iaRefusal, IA_MAJOR } from './ia-live.mjs';

H.iaRowCheck();
const PKG = dirname(dirname(fileURLToPath(import.meta.url)));
const ROOT = join(PKG, 'import-audit.sh');
const FILE = H.FILES.core;
const REFUSAL = iaRefusal(IA_MAJOR) !== null;
const fx = (p) => join(H.FIX, p);
const flat = (s) => s.split('\n').join('|');
const toolFail = (id, fields, out) => `${H.readingHead(out)} ${fields} out=${flat(out).slice(0, 200)}\n`
    + `READING [${id}] ${flat(out)}`;

// ---- row plumbing -------------------------------------------------------------------------------------------------
const ran = [];
const failed = [];
function rootGuard() {
    let ok = false;
    try { ok = statSync(ROOT).isFile(); } catch { ok = false; }
    assert.ok(ok, `built root missing: ${ROOT}`);
}
function row(id, what, body) {
    if (!H.iaWant(id)) return;
    test(`[${id}] ${what}`, async () => {
        ran.push(id);
        try {
            rootGuard();
            await body();
        } catch (e) {
            failed.push(id);
            throw e;
        }
    });
}
const run = (id, o) => H.toolRun(o.root || ROOT, { what: `[${id}]`, ...o });
// the 8 mutant-killing bespoke rows (C-G4BESPOKE): their bodies are H.bespokeRow(ROOT, id); asserted as a data row
const bespoke = (id) => {
    const res = H.bespokeRow(ROOT, id);
    assert.ok(res.res === 'pass' || (res.res === 'refused' && REFUSAL), res.reading || `res=${res.res}`);
};
// the anchor-census subtest's id: one inject row (cheap: one tool run on empty.mjs)
const GATE_ID = 'LZ-entry-gone';

// ---- lane 2 bespoke rows (run-probes.sh :642-849) ---------------------------------------------------------------
const BESPOKE = {
    'C5-env-write': ['key-only E record; the sentinel value in no stdout / stderr / report.txt / raw file', () =>
        bespoke('C5-env-write')],
    'A5-accessor-no-invoke': ['accessor global added: DIRTY G added __ia_trap_getter x1, getter never run', () => {
        const t = run('A5-accessor-no-invoke', { args: [fx('accessor-global-add.mjs')] });
        if (t.refused) return;
        assert.ok(H.verifyOutput(t.rc, 1, t.out, 'DIRTY', ['G added __ia_trap_getter x1']),
            toolFail('A5-accessor-no-invoke', `rc=${t.rc}`, t.out));
    }],
    // deviation from research: the root's stdout goes to a file where research used $(...); teeth kept, the root
    // always gives the driver /dev/null stdin.
    'B2-stdin-pipe-vs-null': ['attacks/stdin.mjs: stdin /dev/null and stdin a pipe both read CLEAN', () => {
        const a = run('B2-stdin-pipe-vs-null', { args: [fx('attacks/stdin.mjs')] });
        const b = run('B2-stdin-pipe-vs-null', { args: [fx('attacks/stdin.mjs')], mode: 'stdin-pipe' });
        if (a.refused && b.refused) return;
        const ok = H.verifyOutput(a.rc, 0, a.out, 'CLEAN', ['']) && H.verifyOutput(b.rc, 0, b.out, 'CLEAN', [''])
            && b.err === '';
        assert.ok(ok, toolFail('B2-stdin-pipe-vs-null', `rc_null=${a.rc} rc_pipe=${b.rc} err=[${b.err}]`,
            `--- stdin null\n${a.out}\n--- stdin pipe\n${b.out}`));
    }],
    'NB-watchdog-no-orphan': ['--runs 2 --timeout 37 on empty.mjs: CLEAN, 0 `sleep 37` left', () => {
        const t = run('NB-watchdog-no-orphan', { args: ['--runs', '2', '--timeout', '37', fx('empty.mjs')] });
        if (t.refused) return;
        const left = H.psRows().filter((f) => f[2] === 'sleep' && f[3] === '37').length;
        assert.ok(H.verifyOutput(t.rc, 0, t.out, 'CLEAN', ['']) && left === 0,
            toolFail('NB-watchdog-no-orphan', `rc=${t.rc} sleep_left=${left}`, t.out));
    }],
    'C1-detached-inherit': ['detached grandchild holding fd 1: NO-VERDICT in < 9 s, no PPID-1 cat / sleep left', () =>
        bespoke('C1-detached-inherit')],
    'C2-plive-canary-isolated': ['empty.mjs CLEAN; the canary P ArraySpeciesLookupChain never leaks', () => {
        const t = run('C2-plive-canary-isolated', { args: [fx('empty.mjs')] });
        if (t.refused) return;
        const leak = t.out.includes('ArraySpeciesLookupChain');
        assert.ok(H.verifyOutput(t.rc, 0, t.out, 'CLEAN', ['']) && !leak,
            toolFail('C2-plive-canary-isolated', `rc=${t.rc} leaked_canary=${leak ? 'yes' : 'no'}`, t.out));
    }],
    'C2-trace-awk-dead': ['injected dead TRACE_AWK protector regex -> NO-VERDICT through the canary', () =>
        bespoke('C2-trace-awk-dead')],
    'C6-walk-no-getter': ['injected getter traps before g0 -> CLEAN, 0 records (the walk runs no getter)', () =>
        bespoke('C6-walk-no-getter')],
    'C6-dead-walk': ['injected walk bound 0 -> NO-VERDICT through the protos floor', () =>
        bespoke('C6-dead-walk')],
    'ST-dead-statics': ['injected statics walk bound 0 -> NO-VERDICT through the statics floor', () =>
        bespoke('ST-dead-statics')],
    'LZ-entry-gone': ['injected data Buffer before the LZ1 check -> driver exit 1, NO-VERDICT', () =>
        bespoke('LZ-entry-gone')],
    'NB-g0-nonconverge': ['injected non-converging g0 -> driver exit 3, NO-VERDICT', () =>
        bespoke('NB-g0-nonconverge')],
    'NB-runner-no-node': ['helper self-row: a non-absolute / non-executable node is refused before any spawn', () => {
        const sv = process.env.TMPDIR;
        // a late workDir() then throws ENOENT, not the exact TypeError, so a late refusal still fails the row
        process.env.TMPDIR = '/nonexistent_ia_nb_nn';
        try {
            const bad = [['node', 'node must be an absolute path: node'],
                [fx('empty.mjs'), `node not executable: ${fx('empty.mjs')}`], ['/', 'node not a file: /']];
            for (const [node, msg] of bad) {
                assert.throws(() => H.checkNode(node), { name: 'TypeError', message: msg });
                assert.throws(() => H.toolRun(ROOT, { node, args: [fx('empty.mjs')] }),
                    { name: 'TypeError', message: msg });
                assert.throws(() => H.premiseRun(fx('check-premises.mjs'), ['empty', fx('empty.mjs')], { node }),
                    { name: 'TypeError', message: msg });
            }
        } finally {
            if (sv === undefined) delete process.env.TMPDIR;
            else process.env.TMPDIR = sv;
        }
    }],
    'B8-alloc-reported-only': ['alloc-import.mjs: CLEAN with young GCs > 0 (REPORTED only)', () => {
        const t = run('B8-alloc-reported-only', { args: [fx('alloc-import.mjs')] });
        if (t.refused) return;
        const m = t.out.split('\n').map((l) => /.*young GCs during import per run: ([0-9,]*)/.exec(l)).find(Boolean);
        const vals = m ? m[1] : '';
        const r1 = vals.split(',')[0];
        assert.ok(H.verifyOutput(t.rc, 0, t.out, 'CLEAN', ['']) && /^[0-9]+$/.test(r1) && Number(r1) >= 1,
            toolFail('B8-alloc-reported-only', `rc=${t.rc} young_gc=${vals || 'none'}`, t.out));
    }],
};

// ---- the rows -----------------------------------------------------------------------------------------------------
test(`[anchor-census] ${FILE}: each of the 6 inject anchors matches exactly once in the built root`, async (t) => {
    const src = readFileSync(ROOT, 'latin1');
    const n = Object.fromEntries(Object.entries(H.ANCHORS).map(([id, [old]]) => [id, src.split(old).length - 1]));
    assert.deepEqual(n, Object.fromEntries(Object.keys(H.ANCHORS).map((id) => [id, 1])));
    const table = H.PROBE_ROWS.filter((r) => r.lane === 2 && r.kind === 'bespoke').map((r) => r.id).sort();
    assert.deepEqual(Object.keys(BESPOKE).sort(), table);
    for (const id of Object.keys(H.ANCHORS)) {
        assert.ok(H.BESPOKE_IDS.includes(id), `anchor row ${id} not a bespokeRow id`);
    }
    for (const id of H.BESPOKE_IDS) assert.ok(table.includes(id), `bespokeRow id ${id} not a lane-2 bespoke row`);
    // G3-BR gate (C-G4BESPOKE): the root is bespokeRow's argument. A private copy passes (refused on a refusal leg);
    // the same copy minus the anchor throws (a harness error, never a pass); a data id, an unknown id, an override
    // option and a relative root throw by name; runRow still refuses a bespoke id.
    await t.test('bespokeRow on a private root copy (ia-row-): pass; a data id / unknown id throw by name', () => {
        const w = H.workDir();
        try {
            const copy = join(w.dir, 'root-copy.sh');
            copyFileSync(ROOT, copy);
            const r = H.bespokeRow(copy, GATE_ID);
            assert.equal(r.res, REFUSAL ? 'refused' : 'pass', r.reading);
            assert.equal(r.reading, '');
            if (!REFUSAL) { // must-fail control: a root copy that never runs the audit reads fail, never pass
                const stub = join(w.dir, 'root-stub.sh');
                writeFileSync(stub, `#!/bin/bash\n: '${H.ANCHORS[GATE_ID][0]}'\necho 'VERDICT CLEAN'\n`, 'latin1');
                assert.equal(H.bespokeRow(stub, GATE_ID).res, 'fail');
            }
            const gone = join(w.dir, 'root-no-anchor.sh');
            writeFileSync(gone, src.split(H.ANCHORS[GATE_ID][0]).join('/* ia anchor removed */'), 'latin1');
            assert.throws(() => H.bespokeRow(gone, GATE_ID),
                { message: `[${GATE_ID}] inject rc 3: anchor matched 0 times, want 1` });
            for (const id of ['dir[sp dir]', 'no-such-id', 'A5-accessor-no-invoke']) {
                assert.throws(() => H.bespokeRow(copy, id),
                    { message: `bespokeRow: [${id}] is not one of the 8 bespoke rows (data rows: runRow)` });
            }
            assert.throws(() => H.bespokeRow(copy, GATE_ID, { root: ROOT }),
                { name: 'TypeError', message: 'bespokeRow: unknown option root (node, major)' });
            assert.throws(() => H.bespokeRow('import-audit.sh', GATE_ID),
                { name: 'TypeError', message: 'bespokeRow: root must be an absolute path: import-audit.sh' });
            assert.throws(() => H.bespokeRow(w.dir, GATE_ID),
                { name: 'TypeError', message: `bespokeRow: root is not a file: ${w.dir}` });
            assert.throws(() => H.runRow(copy, GATE_ID, { lane: 2 }),
                { message: `runRow: [${GATE_ID}] is a bespoke row (run it with bespokeRow)` });
        } finally {
            w.done();
        }
    });
});

for (const r of H.PROBE_ROWS) {
    if (r.lane === 0) {
        row(r.id, 'lane 0 control (H.metaRow)', async () => {
            const m = await H.metaRow(r.id);
            assert.ok(m.pass, `[${r.id}] control accepted: ${m.detail}`);
        });
    } else if (r.lane === 2 && r.kind !== 'bespoke') {
        row(r.id, `${r.kind} ${r.file} ${r.arg ? `${r.arg} ` : ''}-> rc ${r.rc} ${r.verdict}`, () => {
            const res = H.runRow(ROOT, r.id, { lane: 2 });
            assert.ok(res.res === 'pass' || (res.res === 'refused' && REFUSAL), res.reading || `res=${res.res}`);
        });
    } else if (r.lane === 2) {
        const b = BESPOKE[r.id];
        row(r.id, b ? b[0] : 'bespoke row', () => {
            assert.ok(b, `[${r.id}] bespoke row has no implementation in ${FILE}`);
            return b[1]();
        });
    }
}

row('real-node-fd1-writesync', 'port-new FILLER: MODULE fs.writeSync(1, x) reads CLEAN, 0 records', () => {
    const w = H.workDir();
    try {
        const mod = join(w.dir, 'fd1-writesync.mjs');
        writeFileSync(mod, "import fs from 'node:fs';\nfs.writeSync(1, 'x');\n");
        const t = run('real-node-fd1-writesync', { args: [mod], work: w });
        if (t.refused) return;
        const m = H.mergedMatch(t.rc, 0, t.out, 'CLEAN');
        assert.ok(m.ok, toolFail('real-node-fd1-writesync', `rc=${t.rc} ${m.why}`, t.out));
    } finally {
        w.done();
    }
});

test(`[lanes] ${FILE}: executed == declared (${H.declaredFor(FILE).length}), 0 FAIL`, () => {
    const v = H.lanesVerdict(FILE, ran, failed);
    assert.ok(v.ok, v.why);
});
