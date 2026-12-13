// test/bytecode-budget-ctxmut-e2e.test.mjs -- L12 G3: the 17 e2e mutants of the bytecode-budget --context code.
// Each one is a one-edit copy of the root, run on a fake-node row of bytecode-budget-context-rows.mjs, and must go red
// exactly there: the designed labels, the designed message, the designed spawns, and a green leg that stays green.
// The table and the judge are in bytecode-budget-ctxmut-lib.mjs.
// Controls: the 9 runs on the unmutated root are green; a broken CTX_AWK, reworded refusals, another mutant's run
// and a stored kill with one part of its proof changed are never KILLED.
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import * as ROWS from './bytecode-budget-context-rows.mjs';
import { rowsOf, roots, privateTmp, makeVariant, regionCheck, runE2e,
    classifyE2e } from './bytecode-budget-ctxmut-lib.mjs';

// One event-loop turn before each test, so the report of the one before it is out (as bytecode-budget.test.mjs does).
beforeEach(() => new Promise((r) => setImmediate(r)));

const OPTS = { skip: process.platform === 'win32' ? 'bash script: POSIX hosts only' : false };
const RT = roots();
const TABLE = rowsOf('e2e');
const N_KILL = 17, N_RUNS = 9;
const KILLRUNS = [...new Set(TABLE.map((m) => m.e2e.run))];
// every directory of this file, the rows module's own included, is made under TMP.dir; the last test finds it empty
const TMP = privateTmp();
process.env.TMPDIR = TMP.dir;
after(() => TMP.drop());

const labelsFor = (run) => [...(ROWS.expectOf(run).run ? ['run'] : []), ...ROWS.labelsOf(run)];
// every run of this file by name -> its { res, reading }; the rows module caches per script path, so a name is one run
const RUNS = new Map();
function runOn(name, path, run) {
    const rr = ROWS.runCtxRow(path, run);
    RUNS.set(`${name} ${run}`, rr);
    return rr;
}
const judge = (v, row, rr) => classifyE2e({ shaV: v.shaV, shaC: v.shaC, row, rr, labels: labelsFor(row.e2e.run),
    checkLabel: ROWS.checkLabel, greenErr: null });
// makes the variant, hands it to fn, always removes it
function withVariant(row, fn) {
    regionCheck(row, 'e2e', RT);
    const v = makeVariant(row, 'e2e', RT, TMP.dir);
    try { return fn(v); } finally { if (v.drop) v.drop(); }
}
const probesIn = (rr) => rr.reading.spawns.filter((l) => /--print-bytecode-filter=[^*]/.test(l)).length;

// ---- the unmutated root ---------------------------------------------------------------------------------------------
for (const run of KILLRUNS) {
    test(`ctxmut e2e control ${run}: every label is green on the unmutated root`, OPTS, (t) => {
        const rr = runOn('control', RT.rootPath, run), labels = labelsFor(run);
        for (const l of labels) ROWS.checkLabel(rr, run, l);
        assert.ok(labels.length > 0, `${run}: no label`);
        assert.deepEqual(rr.reading.tmpLeft, [], `${run}: left in TMPDIR`);
        t.diagnostic(`control ${run} GREEN labels=${labels.join(',')} spawns=${rr.reading.spawns.length} ` +
            `root ${RT.shaRoot} src ${RT.shaSrc}`);
    });
}

// ---- the mutants ----------------------------------------------------------------------------------------------------
const KILLS = new Map();   // id -> { v, rr }: the killing run, read again by the off-diagonal controls
const started = new Set();
for (const row of TABLE) {
    const m = row.e2e;
    test(`ctxmut e2e kill ${row.id}: ${m.run} red ${m.reds.join(',')}, ${m.green.join('/')} green`, OPTS, (t) => {
        started.add(row.id);
        withVariant(row, (v) => {
            const rows = { ...ROWS, runCtxRow: (path, run) => runOn(row.id, path, run) };
            const x = v.applyErr ? {} : runE2e(row, v.path, rows);
            const o = classifyE2e({ ...v, ...x, row, checkLabel: ROWS.checkLabel });
            const n = x.rr ? x.rr.reading.spawns.length : '-';
            t.diagnostic(`${row.id} ${o.kind} reds=${o.reds.join(',')} spawns=${n} ` +
                `variant ${o.shaV} control ${o.shaC}`);
            if (x.rr) KILLS.set(row.id, { v, rr: x.rr });
            assert.equal(o.kind, 'KILLED', `${row.id}: ${o.kind}: ${o.why}`);
        });
    });
}

// ---- controls that must not read KILLED -----------------------------------------------------------------------------
const kindsOf = (o) => Object.fromEntries(Object.entries(o).map(([id, x]) => [id, x.kind]));
const all = (ids, kind) => Object.fromEntries(ids.map((id) => [id, kind]));

test('ctxmut e2e must-fail: a broken CTX_AWK is WRONG-REASON for the 13 probing mutants, SURVIVED for the 4 refusals',
    OPTS, (t) => {
        const NL = '\n';
        const broken = { id: 'BROKEN-AWK', e2e: { region: 'CTX_AWK', from: `}${NL}function cx_open() {`,
            to: `${NL}function cx_open() {` } };
        const WHY = 'cannot read the NoCell capability from the baseline (scan: awk exited';
        const out = {};
        withVariant(broken, (v) => {
            assert.equal(v.applyErr, undefined, String(v.applyErr));
            for (const run of KILLRUNS) {
                const rr = runOn('BROKEN-AWK', v.path, run);
                assert.equal(probesIn(rr), 0, `${run}: probes\n${rr.reading.spawns.join(NL)}`);
                if (!run.startsWith('rf')) {
                    assert.ok(rr.res.stdout.includes(WHY), `${run}: no "${WHY}"\n${rr.res.stdout}`);
                }
                for (const row of TABLE.filter((r) => r.e2e.run === run)) out[row.id] = judge(v, row, rr);
            }
            t.diagnostic(`BROKEN-AWK ${JSON.stringify(kindsOf(out))} variant ${v.shaV} control ${v.shaC}`);
        });
        const rf = ['REFUSE-MAX', 'REFUSE-SELFTEST', 'REFUSE-SLOTS', 'REFUSE-ORDER'];
        const probing = TABLE.map((r) => r.id).filter((id) => !rf.includes(id));
        assert.equal(probing.length, 13);
        assert.deepEqual(kindsOf(out), { ...all(probing, 'WRONG-REASON'), ...all(rf, 'SURVIVED') });
    });

test('ctxmut e2e must-fail: a reworded refusal is WRONG-REASON for the 4 refusal mutants', OPTS, (t) => {
    const WORDS = [
        ['rf5', 'die "--context and --max are exclusive: ', 'die "--context and --max do not mix: '],
        ['rf6', 'die "--self-test takes only --fixtures DIR"', 'die "--self-test takes --fixtures DIR only"'],
        ['rf8', 'die "--slots goes only with --context"', 'die "--slots needs --context"'],
    ];
    const ids = ['REFUSE-MAX', 'REFUSE-SELFTEST', 'REFUSE-SLOTS', 'REFUSE-ORDER'], out = {};
    for (const [run, from, to] of WORDS) {
        withVariant({ id: `WORDS-${run}`, e2e: { region: 'options', from, to } }, (v) => {
            assert.equal(v.applyErr, undefined, String(v.applyErr));
            const rr = runOn(`WORDS-${run}`, v.path, run);
            for (const row of TABLE.filter((r) => r.e2e.run === run)) {
                const o = out[row.id] = judge(v, row, rr);
                assert.ok(o.why.startsWith(`run starts "[${run}/run] stderr: `), `${row.id}: ${o.why}`);
            }
            t.diagnostic(`WORDS-${run} variant ${v.shaV} control ${v.shaC}`);
        });
    }
    assert.deepEqual(kindsOf(out), all(ids, 'WRONG-REASON'));
});

// the stored killing run of one mutant against the row of each other mutant of its family: no new run
for (const fam of ['COL', 'PROMOTE']) {
    test(`ctxmut e2e must-fail: a ${fam} mutant read as another ${fam} mutant is WRONG-REASON, 12 of 12`, OPTS, (t) => {
        const rows = TABLE.filter((r) => r.fam === fam), got = {}, tokenOnly = {};
        for (const a of rows) {
            const k = KILLS.get(a.id);
            assert.ok(k, `${a.id}: no stored killing run`);
            for (const b of rows.filter((r) => r !== a)) {
                const o = judge(k.v, b, k.rr);
                got[`${a.id} as ${b.id}`] = o;
                // where the judged label is red too, the message alone must tell the two apart
                if (o.reds.includes(b.e2e.label)) {
                    tokenOnly[`${a.id} as ${b.id}`] = judge(k.v, { ...b, e2e: { ...b.e2e, reds: o.reds } }, k.rr);
                }
            }
        }
        t.diagnostic(`${fam} pairs=${Object.keys(got).length} judged-by-message=${Object.keys(tokenOnly).join('; ')}`);
        assert.equal(Object.keys(got).length, 12);
        assert.deepEqual(kindsOf(got), all(Object.keys(got), 'WRONG-REASON'));
        assert.deepEqual(kindsOf(tokenOnly), all(Object.keys(tokenOnly), 'WRONG-REASON'));
        if (fam === 'PROMOTE') assert.ok(Object.hasOwn(tokenOnly, 'PROMOTE-SLOTS as PROMOTE-DISTINCT'));
        else assert.equal(Object.keys(tokenOnly).length, 12);
    });
}

// stored kills with one part of their proof changed: no new run
test('ctxmut e2e must-fail: a kill with other spawns, a red or missing green leg or one more red label is not KILLED',
    OPTS, () => {
        const proof = (id, e = {}) => {
            const row = TABLE.find((r) => r.id === id), k = KILLS.get(id);
            assert.ok(k, `${id}: no stored killing run`);
            return { k, row: { ...row, e2e: { ...row.e2e, ...e } }, x: { shaV: k.v.shaV, shaC: k.v.shaC, rr: k.rr,
                labels: labelsFor(row.e2e.run), checkLabel: ROWS.checkLabel, greenErr: null } };
        };
        const kind = ({ x, row }, more = {}) => classifyE2e({ ...x, row, ...more }).kind;
        const order = proof('REFUSE-ORDER'), reading = { ...order.x.rr.reading, spawns: ['--version', '-p x'] };
        const red = new assert.AssertionError({ message: '[rf5/run] exit: 2' });
        assert.equal(kind(order), 'KILLED');
        assert.equal(kind(order, { rr: { ...order.x.rr, reading } }), 'WRONG-REASON');
        assert.equal(kind(order, { greenErr: red }), 'WRONG-REASON');
        assert.equal(kind(order, { greenErr: undefined }), 'ERROR');
        const none = proof('REFUSE-SLOTS'), empty = { ...none.x.rr.reading, spawns: [] };
        assert.equal(kind(none), 'KILLED');
        assert.equal(kind(none, { rr: { ...none.x.rr, reading: empty } }), 'WRONG-REASON');
        assert.equal(kind(proof('PROMOTE-SLOTS')), 'KILLED');
        assert.equal(kind(proof('PROMOTE-SLOTS', { reds: ['run', 'slot'] })), 'WRONG-REASON');
        // a COL kill needs the SAME line itself: the same red labels with a NO-VERDICT line there are another reason
        const col = proof('COL-LEN'), { res } = col.x.rr, SAME = '\n  len: SAME -- identical';
        assert.equal(res.stdout.split(SAME).length, 2);
        const stdout = res.stdout.split(SAME).join('\n  len: NO-VERDICT -- made up');
        assert.equal(kind(col, { rr: { ...col.x.rr, res: { ...res, stdout } } }), 'WRONG-REASON');
        // runE2e reads the green leg: `two` is the red label of this run (both legs come from the rows module's cache)
        const { k, row } = proof('CHANGED-ORDER', { green: ['d1-146', 'two'] });
        assert.match(String(runE2e(row, k.v.path, ROWS).greenErr), /\[d1-146\/two\] /);
    });

// rf6 and rf7 run without --node: their `no spawn` needs the `node` in P/bin
test('ctxmut e2e must-fail: a node started ahead of the --self-test refusal turns rf6 and rf7 red', OPTS, () => {
    const from = 'die "--self-test takes only --fixtures DIR"';
    const to = `{ "$NODE_BIN" --version >/dev/null 2>&1; ${from}; }`;
    withVariant({ id: 'SPAWN-FIRST', e2e: { region: 'options', from, to } }, (v) => {
        assert.equal(v.applyErr, undefined, String(v.applyErr));
        for (const run of ['rf6', 'rf7']) {
            const rr = runOn('SPAWN-FIRST', v.path, run);
            assert.throws(() => ROWS.checkLabel(rr, run, 'run'), /\[rf[67]\/run\] no spawn: /);
        }
    });
});

// ---- the file itself ------------------------------------------------------------------------------------------------
test(`ctxmut e2e: ${N_KILL} kill tests ran on ${N_RUNS} runs; src and root are unchanged`, OPTS, (t) => {
    t.diagnostic(`root ${RT.shaRoot} src ${RT.shaSrc} override ${RT.override || 'none'}`);
    assert.equal(started.size, N_KILL, `ran ${[...started].join(' ') || 'none'}`);
    assert.equal(KILLRUNS.length, N_RUNS, KILLRUNS.join(' '));
    const now = roots();
    assert.deepEqual([now.shaSrc, now.shaRoot], [RT.shaSrc, RT.shaRoot]);
});
test('ctxmut e2e: no run and no variant leaves an entry in its TMPDIR', OPTS, (t) => {
    const list = [...RUNS];
    t.diagnostic(`runs=${list.length} spawns=${list.reduce((n, [, r]) => n + r.reading.spawns.length, 0)} ` +
        `probes=${list.reduce((n, [, r]) => n + probesIn(r), 0)}`);
    assert.ok(list.length > 0, 'no run');
    assert.deepEqual(list.filter(([, r]) => r.reading.tmpLeft.length).map(([n, r]) => [n, r.reading.tmpLeft]), []);
    assert.deepEqual(TMP.left(), []);
});
