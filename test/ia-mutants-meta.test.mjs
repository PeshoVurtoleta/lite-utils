// test/ia-mutants-meta.test.mjs -- pins and must-fail controls of the import-audit mutant table and its helper
// (ia-140 G4 B1 T3; PLAN-G4 A1 / A3 / A4 as amended by g4/b0/DELTA-B0.md D-7, D-8, D-9, D-11; SPEC C-G4NF, C-RUNMUT,
// C-REFUSELEG, C-RESEARCH, C-S5). Pure rows read test/fixtures/ia-mutants/root.tsv, the LIVE research table (sha8
// pinned), the built root and test/import-audit-cli.test.mjs; the rows that run a mutant to a kill verdict skip on a
// refusal leg with the cli MUTSKIP reason (majorGate). Titles do not start with `[`: no id here is a ROW_FILE id (C8
// binds those).
// The 103 pin (80 root + 23 runner rows, B3 R3 T6c) is here; the mutant runs are B2a / B2b and ia-mutants-runner.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync, copyFileSync, lstatSync, readlinkSync,
    realpathSync, existsSync, mkdirSync, symlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { capSync } from './spawn-cap.mjs';
import * as H from './import-audit-rows.mjs';
import * as M from './ia-mutants-lib.mjs';

// a private TMPDIR: under npm test the files run concurrently in the shared TMPDIR (ia-mut- / ia-row- dir counts)
const TMP_SAVED = process.env.TMPDIR;
const META_TMP = mkdtempSync(join(tmpdir(), 'ia-mutmeta-top-'));
process.env.TMPDIR = META_TMP;
after(() => {
    if (TMP_SAVED === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = TMP_SAVED;
    rmSync(META_TMP, { recursive: true, force: true });
});

const MUTSKIP = M.majorGate();
const N_ROOT = 80;
const N_KILLERS = 71;
const KILL_SPLIT = { selftest: 20, data: 43, bespoke: 8 };
const SOURCE_LINE = '# SOURCE: research/import-audit/probes/mutants/MUTANTS.tsv sha8 61335c97 (the 80 '
    + 'import-audit.prototype.sh rows in';
// C-G4NF (A10 <- Q-S4-NFMUT (a)): the 3 re-anchored rows (M_fmt: IA-B2 T11), exact old / new /
// token; the label is research's
const NF = Object.freeze({
    M_nf_v22: ['  22) die "Node 22: trackPromises', '  22) : "Node 22: trackPromises', 'VERDICT CLEAN'],
    M_nf_floor: ['  24|26|27) ;;', '  23|24|26|27) ;;', 'VERDICT CLEAN'],
    M_fmt: ['    else if (c === 0) r += "\\\\\\\\0";\\n', '', 'NO-VERDICT -- raw NUL byte in fd-3 in run 1'],
});
const TOKEN = 'VERDICT CLEAN';
const sha8 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 8);
const rd = (p) => readFileSync(p, 'latin1');
// the table is read once; a parse error is re-thrown by every row that needs it (red by name, not a load crash)
function loadTable() {
    try { return { t: M.readTable(), err: null }; } catch (e) { return { t: null, err: e }; }
}
const LOADED = loadTable();
function tbl() {
    if (LOADED.err !== null) throw LOADED.err;
    return LOADED.t;
}
const leftovers = () => readdirSync(META_TMP).filter((n) => n.startsWith('ia-mut-') || n.startsWith('ia-row-'));

// ---- oracles (read the raw research table; never the lib's parse of it) --------------------------------------------
function tableProblems(text) {
    let t;
    try { t = M.tableOf(text); } catch (e) { return [e.message]; }
    const bad = [];
    if (t.rows.length !== N_ROOT) bad.push(`rows ${t.rows.length} != ${N_ROOT}`);
    if (t.source === null || !t.source.startsWith(SOURCE_LINE)) bad.push('no single `# SOURCE:` line naming sha8');
    if (JSON.stringify(t.reanchored) !== JSON.stringify(Object.keys(NF))) {
        bad.push(`RE-ANCHORED ${JSON.stringify(t.reanchored)} != ${JSON.stringify(Object.keys(NF))}`);
    }
    return bad;
}
function parityProblems(t, researchText) {
    const bad = [];
    const res = researchText.split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'))
        .filter((c) => c[1] === 'import-audit.prototype.sh');
    const want = res.map((c) => c[0]).join(',');
    if (t.rows.map((r) => r.id).join(',') !== want) bad.push('root.tsv ids (in order) != research prototype ids');
    const byId = new Map(res.map((c) => [c[0], c]));
    for (const r of t.rows) {
        const c = byId.get(r.id);
        if (c === undefined) { bad.push(`${r.id}: not a research row`); continue; }
        const got = [r.id, r.target, r.old, r.neu, r.row, r.token];
        const nf = (t.reanchored || []).includes(r.id) ? NF[r.id] : undefined;
        const exp = nf ? [c[0], 'import-audit.sh', nf[0], nf[1], c[4], nf[2]]
            : [c[0], 'import-audit.sh', c[2], c[3], c[4], c[5]];
        for (let k = 0; k < 6; k++) if (got[k] !== exp[k]) bad.push(`${r.id} column ${k + 1} differs`);
    }
    return bad;
}
function killerProblems(rows) {
    const bad = [];
    for (const r of rows) {
        if (r.row.startsWith(M.SELFTEST)) continue;
        const f = H.ROW_FILE.get(r.row);
        if (f === undefined) { bad.push(`${r.id}: killing row [${r.row}] not in ROW_FILE`); continue; }
        if (f.length !== 1) bad.push(`${r.id}: killing row [${r.row}] maps to ${f.length} files`);
        const n = H.rowsOf(r.row).length;
        if (n !== 1) bad.push(`${r.id}: killing row [${r.row}] names ${n} rows (rowsOf)`);
        if (H.DUP_IDS.includes(r.row)) bad.push(`${r.id}: killing row [${r.row}] is a DUP_IDS id`);
    }
    return bad;
}
function killerCount(rows) {
    const k = [...new Set(rows.map((r) => r.row))];
    const split = { selftest: 0, data: 0, bespoke: 0 };
    for (const id of k) {
        if (id.startsWith(M.SELFTEST)) split.selftest++;
        else if (H.rowsOf(id).length === 1 && H.rowsOf(id)[0].kind === 'bespoke') split.bespoke++;
        else split.data++;
    }
    const bad = k.length === N_KILLERS ? [] : [`distinct killing rows ${k.length} != ${N_KILLERS}`];
    if (JSON.stringify(split) !== JSON.stringify(KILL_SPLIT)) bad.push(`split ${JSON.stringify(split)}`);
    return bad;
}
// one planted edit of the table text (exactly one match, split / join)
function plant(text, a, b) {
    const p = text.split(a);
    assert.equal(p.length, 2, `plant: ${JSON.stringify(a.slice(0, 60))} matched ${p.length - 1} times`);
    return p.join(b);
}
const rowLine = (text, id) => text.split('\n').find((l) => l.startsWith(`${id}\t`));

// ---- A1: the 80-row pin, parity, killers, D-8, D-9 ----------------------------------------------------------------
test('A1 pin: root.tsv holds 80 rows, unique ids, SOURCE + RE-ANCHORED header lines', () => {
    assert.deepEqual(tableProblems(rd(M.TABLE)), []);
    const T = tbl();
    assert.equal(new Set(T.rows.map((r) => r.id)).size, N_ROOT);
    assert.ok(T.rows.every((r) => r.target === 'import-audit.sh'));
});
test('A1 pin controls: a 79-row copy, a duplicate id, an empty token, 7 columns each read red by name', () => {
    const T = tbl();
    const last = rowLine(T.text, T.rows[N_ROOT - 1].id);
    assert.deepEqual(tableProblems(plant(T.text, `${last}\n`, '')), [`rows ${N_ROOT - 1} != ${N_ROOT}`]);
    const [a, b] = T.rows;
    const dup = tableProblems(plant(T.text, `\n${b.id}\t`, `\n${a.id}\t`));
    assert.match(dup.join('\n'), new RegExp(`^parseTable: line ${b.line}: duplicate id ${a.id}$`));
    const l = rowLine(T.text, a.id);
    const empty = tableProblems(plant(T.text, l, `${l.slice(0, l.lastIndexOf('\t'))}\t`));
    assert.match(empty.join('\n'), new RegExp(`^parseTable: line ${a.line}: empty token \\(id ${a.id}\\)$`));
    assert.match(tableProblems(plant(T.text, l, `${l}\textra`)).join('\n'),
        /^parseTable: line \d+: 7 columns, want 6$/);
    assert.match(tableProblems(plant(T.text, '# RE-ANCHORED: M_nf_v22 M_nf_floor M_fmt', '# RE-ANCHORED: M_nf_v22'))
        .join('\n'), /^RE-ANCHORED \["M_nf_v22"\] != /);
});
test('A1 parity: every row equals the LIVE research table (sha8 61335c97), columns 1, 3-6; nf rows per C-G4NF', () => {
    const T = tbl();
    const res = readFileSync(M.RESEARCH_TABLE);
    assert.equal(sha8(res), M.RESEARCH_SHA8, 'the research mutant table moved (C-RESEARCH: never edited)');
    assert.deepEqual(parityProblems(T, res.toString('latin1')), []);
});
test('A1 parity controls: an edited token, an edited nf row, a dropped RE-ANCHORED line each read red by name', () => {
    const T = tbl();
    const res = rd(M.RESEARCH_TABLE);
    const a = T.rows[0];
    const l = rowLine(T.text, a.id);
    const tok = M.tableOf(plant(T.text, l, `${l.slice(0, l.lastIndexOf('\t'))}\tVERDICT DIRTY`));
    assert.deepEqual(parityProblems(tok, res), [`${a.id} column 6 differs`]);
    const nf = M.tableOf(plant(T.text, '  22) : "Node 22: trackPromises', '  22) true "Node 22: trackPromises'));
    assert.deepEqual(parityProblems(nf, res), ['M_nf_v22 column 4 differs']);
    const noRe = M.tableOf(plant(T.text, '# RE-ANCHORED: M_nf_v22 M_nf_floor M_fmt\n', ''));
    assert.deepEqual(parityProblems(noRe, res), ['M_fmt column 3 differs', 'M_nf_v22 column 3 differs',
        'M_nf_v22 column 4 differs',
        'M_nf_v22 column 6 differs', 'M_nf_floor column 3 differs', 'M_nf_floor column 4 differs']);
});
test('A1 killers: each killing id has 1 ROW_FILE file, rowsOf == 1, none in DUP_IDS; planted `throws` is red', () => {
    const T = tbl();
    assert.deepEqual(killerProblems(T.rows), []);
    const a = T.rows.find((r) => !r.row.startsWith(M.SELFTEST));
    const bad = killerProblems([{ ...a, row: 'throws' }]);
    assert.deepEqual(bad, [`${a.id}: killing row [throws] maps to 2 files`,
        `${a.id}: killing row [throws] names 2 rows (rowsOf)`,
        `${a.id}: killing row [throws] is a DUP_IDS id`]);
});
test('A1 D-9: 71 distinct killing rows = 20 labels + 43 data ids + 8 bespoke ids; a 72nd id is red', () => {
    const T = tbl();
    assert.deepEqual(killerCount(T.rows), []);
    const seen = new Map();
    for (const r of T.rows) seen.set(r.row, (seen.get(r.row) || 0) + 1);
    const i = T.rows.findIndex((r) => seen.get(r.row) > 1);
    const rows = T.rows.map((r, k) => (k === i ? { ...r, row: 'selftest:planted 72nd killing label' } : r));
    assert.deepEqual(killerCount(rows), [`distinct killing rows 72 != ${N_KILLERS}`,
        `split ${JSON.stringify({ ...KILL_SPLIT, selftest: KILL_SPLIT.selftest + 1 })}`]);
});
test('A1 D-8: no row double-counts a cli T5 mutant (id, (old, new), bytes); every old text matches once', () => {
    const T = tbl();
    assert.deepEqual(M.cliDoubleCounts(T.rows, rd(M.ROOT)), []);
});
test('A1 D-8 controls: planted ARM22 -> "", M-EF pair 1, a cli id read red by the cli mutant name', () => {
    const T = tbl();
    const root = rd(M.ROOT);
    const row = (id, old, neu) => ({ id, target: 'import-audit.sh', old, neu, row: 'empty', token: TOKEN });
    assert.deepEqual(M.cliDoubleCounts([row('P22', `  22) die "${M.CLI_T22}" ;;\\n`, '')], root),
        ['P22 double-counts cli M-22: same (old, new)', 'P22 double-counts cli M-22: same bytes']);
    assert.deepEqual(M.cliDoubleCounts([row('PEF', '[[ "$NODE_C" -ef "$NODE_RES" ]]', '[[ -e "$NODE_C" ]]')], root),
        ['PEF double-counts cli M-EF: same (old, new)']);
    assert.deepEqual(M.cliDoubleCounts([{ ...T.rows[0], id: 'M-ORD' }], root),
        ['M-ORD: the id is a cli mutant id (double-counts cli M-ORD)']);
});
test('A1 D-8 drift guard: the cli ARM / T22 / PLAN_KILL lines once, MUTSKIP once, its T5 block == CLI_MUTS', () => {
    assert.deepEqual(M.cliDrift(rd(M.CLI_FILE)), []);
});
test('A1 D-8 drift controls: a cli copy with a 5th PLAN_KILL key, an edited M-MAJ arm, MUTSKIP moved are red', () => {
    const cli = rd(M.CLI_FILE);
    const pk = M.CLI_LINES[4];
    const five = M.cliDrift(plant(cli, pk, pk.split(" };").join(", 'M-X': ['V-1'] };")));
    assert.deepEqual(five, [`cli line found 0 times, want 1: ${pk}`,
        'cli PLAN_KILL keys [M-MAJ,M-22,M-ORD,M-EF,M-X] != [M-22,M-EF,M-MAJ,M-ORD]']);
    const maj = M.cliDrift(plant(cli, "|| die \"Node $NODE_MAJOR: not a measured major for import-audit '",
        "|| die \"Node $NODE_MAJOR: not a measured MAJOR for import-audit '"));
    assert.deepEqual(maj, ['cli M-MAJ edits differ from CLI_MUTS']);
    const sk = M.cliDrift(plant(cli, 'is a refusal leg (mutant rows run on 24 / 26 / 27 only)`',
        'is a refusal leg (mutant rows run on 24 / 26 only)`'));
    assert.equal(sk.length, 1);
    assert.match(sk[0], /^cli MUTSKIP reason found 0 times, want 1: /);
    const ev = M.cliDrift(plant(cli, 'const MUTS = {', 'const MUTS = {{'));
    assert.equal(ev.length, 1, ev.join('\n'));
    assert.match(ev[0], /^cli T5 block does not evaluate: /);
});

// ---- the 103 pin (B3 R3 T6c; DELTA-B3 section 3, C-RUNMUT): runner.tsv beside root.tsv -----------------------------
const RUNNER_TABLE = join(M.PKG, 'test', 'fixtures', 'ia-mutants', 'runner.tsv');
const N_RUNNER = 23;
const N_ALL = 103;
const RUNNER_SOURCE = '# SOURCE: research/import-audit/probes/mutants/MUTANTS.tsv sha8 61335c97 (23 runner rows; '
    + 'columns 2-4, 6 re-targeted per C-RUNMUT)';
// the 2 PC-inner rows keep research columns 3 / 4 byte for byte (DELTA-B3 MAP)
const RUNNER_VERBATIM = Object.freeze(['M_pc_inner_cp', 'M_pc_inner_ap']);
// runner killers: in exactly one of META_IDS / TEETH_IDS, AND killerProblems (both lists are PROBE-ROWS ids, so the
// ROW_FILE oracle applies: 1 file, rowsOf == 1, never a DUP_IDS id)
function runnerKillerProblems(rows) {
    const bad = [];
    for (const r of rows) {
        const n = [H.META_IDS.includes(r.row), H.TEETH_IDS.includes(r.row)].filter(Boolean).length;
        if (n !== 1) bad.push(`${r.id}: killing row [${r.row}] is in ${n} of META_IDS / TEETH_IDS, want 1`);
    }
    return [...bad, ...killerProblems(rows)];
}
// runText: runner.tsv text; rootRows: root.tsv rows; researchText: the LIVE research table (raw, never the lib's parse)
function pinProblems(runText, rootRows, researchText) {
    let t;
    try { t = M.tableOf(runText); } catch (e) { return [e.message]; }
    const bad = [];
    if (t.rows.length !== N_RUNNER) bad.push(`runner rows ${t.rows.length} != ${N_RUNNER}`);
    if (rootRows.length + t.rows.length !== N_ALL) {
        bad.push(`root ${rootRows.length} + runner ${t.rows.length} = ${rootRows.length + t.rows.length} != ${N_ALL}`);
    }
    if (t.source !== RUNNER_SOURCE) bad.push('runner.tsv: no single `# SOURCE:` line equal to the T6a header');
    const rootIds = new Set(rootRows.map((r) => r.id));
    for (const r of t.rows) {
        if (rootIds.has(r.id)) bad.push(`${r.id}: runner id equals a root id`);
        if (Object.hasOwn(M.CLI_MUTS, r.id)) bad.push(`${r.id}: the id is a cli mutant id (M.CLI_MUTS)`);
    }
    const res = researchText.split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'))
        .filter((c) => c[1] !== 'import-audit.prototype.sh');
    if (t.rows.map((r) => r.id).join(',') !== res.map((c) => c[0]).join(',')) {
        bad.push('runner.tsv ids (in order) != research non-prototype ids');
    }
    const byId = new Map(res.map((c) => [c[0], c]));
    for (const r of t.rows) {
        const c = byId.get(r.id);
        if (c === undefined) { bad.push(`${r.id}: not a research row`); continue; }
        if (r.row !== c[4]) bad.push(`${r.id} column 5 differs`);
        if (RUNNER_VERBATIM.includes(r.id)) {
            if (r.old !== c[2]) bad.push(`${r.id} column 3 differs`);
            if (r.neu !== c[3]) bad.push(`${r.id} column 4 differs`);
        }
    }
    bad.push(...runnerKillerProblems(t.rows));
    for (const r of t.rows) {
        if (!M.MODULE_TARGETS.includes(r.target)) {
            bad.push(`${r.id}: target [${r.target}] not a MODULE_TARGETS path`);
            continue;
        }
        if (r.old.includes('\\')) bad.push(`${r.id}: backslash in the old text`);
        const n = rd(join(M.PKG, 'test', r.target)).split(M.decode(r.old)).length - 1;
        if (n !== 1) bad.push(`${r.id}: old text matched ${n} times in ${r.target}, want 1`);
    }
    return bad;
}
const runText = () => rd(RUNNER_TABLE);
test('103 pin: root.tsv 80 + runner.tsv 23 = 103 unique ids, parity, killers, each old text once in its target', () => {
    const res = readFileSync(M.RESEARCH_TABLE);
    assert.equal(sha8(res), M.RESEARCH_SHA8, 'the research mutant table moved (C-RESEARCH: never edited)');
    assert.deepEqual(pinProblems(runText(), tbl().rows, res.toString('latin1')), []);
    const all = [...tbl().rows, ...M.readTable(RUNNER_TABLE).rows].map((r) => r.id);
    assert.equal(new Set(all).size, N_ALL);
});
test('103 pin controls: 22-row copy, runner id = root id (MB2), id M-22, killer `throws`, column 3 / 4 change, '
    + 'moved SOURCE line, backslash in the old text: red by name',
    () => {
        const text = runText();
        const rootRows = tbl().rows;
        const res = rd(M.RESEARCH_TABLE);
        const R = M.readTable(RUNNER_TABLE).rows;
        const a = R[0];
        const last = rowLine(text, R[N_RUNNER - 1].id);
        assert.deepEqual(pinProblems(plant(text, `${last}\n`, ''), rootRows, res), [`runner rows 22 != ${N_RUNNER}`,
            `root ${N_ROOT} + runner 22 = 102 != ${N_ALL}`, 'runner.tsv ids (in order) != research non-prototype ids']);
        const mb2 = pinProblems(plant(text, `\n${a.id}\t`, '\nMB2\t'), rootRows, res);
        assert.deepEqual(mb2, ['MB2: runner id equals a root id',
            'runner.tsv ids (in order) != research non-prototype ids', 'MB2: not a research row']);
        const m22 = pinProblems(plant(text, `\n${a.id}\t`, '\nM-22\t'), rootRows, res);
        assert.deepEqual(m22, ['M-22: the id is a cli mutant id (M.CLI_MUTS)',
            'runner.tsv ids (in order) != research non-prototype ids', 'M-22: not a research row']);
        const l = rowLine(text, a.id).split('\t');
        const thr = pinProblems(plant(text, l.join('\t'), [...l.slice(0, 4), 'throws', l[5]].join('\t')), rootRows,
            res);
        assert.deepEqual(thr, [`${a.id} column 5 differs`,
            `${a.id}: killing row [throws] is in 0 of META_IDS / TEETH_IDS, want 1`,
            `${a.id}: killing row [throws] maps to 2 files`, `${a.id}: killing row [throws] names 2 rows (rowsOf)`,
            `${a.id}: killing row [throws] is a DUP_IDS id`]);
        const cp = rowLine(text, 'M_pc_inner_cp');
        const c3 = cp.split('1000, killSignal').join('1000,  killSignal');
        assert.deepEqual(pinProblems(plant(text, cp, c3), rootRows, res), ['M_pc_inner_cp column 3 differs',
            'M_pc_inner_cp: old text matched 0 times in fixtures/import-audit/check-premises.mjs, want 1']);
        const c4 = cp.split('process.env });').join('process.env  });');
        assert.deepEqual(pinProblems(plant(text, cp, c4), rootRows, res), ['M_pc_inner_cp column 4 differs']);
        assert.deepEqual(pinProblems(plant(text, RUNNER_SOURCE, `${RUNNER_SOURCE} `), rootRows, res),
            ['runner.tsv: no single `# SOURCE:` line equal to the T6a header']);
        const ml = 'M_mm_line\timport-audit-rows.mjs\t';
        const bs = pinProblems(plant(text, `\n${ml}if`, `\n${ml}\\if`), rootRows, res);
        assert.deepEqual(bs, ['M_mm_line: backslash in the old text',
            'M_mm_line: old text matched 0 times in import-audit-rows.mjs, want 1']);
    });

// ---- majorGate (D-3), decode, selftestReading, classify (A4) -----------------------------------------------------
test('majorGate: 24 / 26 / 27 run; 22 and any unmeasured major skip with the cli MUTSKIP text; bad one throws', () => {
    for (const m of [24, 26, 27]) assert.equal(M.majorGate(m), false, `major ${m}`);
    assert.equal(M.majorGate(22), 'C-REFUSELEG: major 22 is a refusal leg (mutant rows run on 24 / 26 / 27 only)');
    assert.equal(M.majorGate(25), 'C-REFUSELEG: major 25 is a refusal leg (mutant rows run on 24 / 26 / 27 only)');
    assert.equal(M.majorGate(28), 'C-REFUSELEG: major 28 is a refusal leg (mutant rows run on 24 / 26 / 27 only)');
    assert.throws(() => M.majorGate('26'), TypeError);
    assert.throws(() => M.majorGate(26.5), TypeError);
});
test('decode: \\n \\t \\\\ only; any other backslash stays; parseTable refuses a `] want [` self-test token', () => {
    assert.equal(M.decode('a\\nb\\tc\\\\d\\0e\\'), 'a\nb\tc\\d\\0e\\');
    assert.equal(M.decode('\\\\n'), '\\n');
    assert.throws(() => M.parseTable('X\tt\to\tn\tselftest:l\tgot [1] want [2]\n'),
        /^Error: parseTable: line 1: self-test token holds `\] want \[` \(id X\)$/);
    assert.throws(() => M.parseTable('X\tt\t\tn\tempty\tVERDICT CLEAN\n'),
        /^Error: parseTable: line 1: empty old text/);
});
test('cleanEnv drops NODE*, editor and row vars; NODE_V8_COVERAGE is an own key set to undefined', () => {
    const KEYS = ['NODE', 'NODE_OPTIONS', 'IA_ROW', 'IA_TEST_AWK_DIR', 'GIT_EDITOR'];
    const saved = KEYS.map((k) => [k, Object.hasOwn(process.env, k), process.env[k]]);
    try {
        for (const k of KEYS) process.env[k] = `ia-mut-${k}`;
        const e = M.cleanEnv();
        assert.deepEqual(KEYS.filter((k) => Object.hasOwn(e, k)), []);
        assert.ok(Object.hasOwn(e, 'NODE_V8_COVERAGE'), 'NODE_V8_COVERAGE must be an own key');
        assert.equal(e.NODE_V8_COVERAGE, undefined);
    } finally {
        for (const [k, had, v] of saved) {
            if (had) process.env[k] = v;
            else delete process.env[k];
        }
    }
});
test('A4 selftestReading: one ok / FAIL line, got side cut before the LAST `] want [`, msg appended; else null', () => {
    const L = 'NF-selftest-v22: Node 22 refused after --version -> NO-VERDICT (rc 2, 1 spawn)';
    const wantSide = M.selftestReading(`ok a\nFAIL ${L}: got [0:4:0] want [${TOKEN}]\nok b\n`, L);
    assert.deepEqual(wantSide, { res: 'fail', reading: `FAIL ${L}: got [0:4:0]`, why: '' });
    const withMsg = M.selftestReading(`FAIL ${L}: got [a] want [b] want [2:1:1]\n  msg [x|${TOKEN}]\nok c\n`, L);
    assert.deepEqual(withMsg, { res: 'fail', reading: `FAIL ${L}: got [a] want [b]|  msg [x|${TOKEN}]`, why: '' });
    assert.deepEqual(M.selftestReading(`FAIL ${L}: got [p\nq] want [r]\n  msg [m]\nz\n`, L).reading,
        `FAIL ${L}: got [p|q]|  msg [m]`);
    assert.equal(M.selftestReading(`ok ${L}\n`, L).res, 'pass');
    assert.equal(M.selftestReading(`ok ${L} (more)\n`, L).res, null);
    assert.equal(M.selftestReading(`ok ${L}\nFAIL ${L}: got [1] want [2]\n`, L).res, null);
    assert.equal(M.selftestReading(`FAIL ${L}: got [1] want [2]\nFAIL ${L}: got [1] want [2]\n`, L).res, null);
    assert.equal(M.selftestReading(`FAIL ${L}: got [1]\n`, L).res, null);
});
test('A4 classify law-1 order: TIMEOUT > ERROR > FAIL+token KILLED / FAIL WRONG-REASON > PASS SURVIVED', () => {
    const o = (x) => ({ timedOut: false, error: '', res: null, reading: '', ...x });
    const rows = [
        [o({ timedOut: true, error: 'e', res: 'fail', reading: TOKEN }), 'TIMEOUT'],
        [o({ error: 'spawn error ENOENT', res: 'fail', reading: TOKEN }), 'ERROR'],
        [o({ res: 'fail', reading: `x ${TOKEN} y` }), 'KILLED'],
        [o({ res: 'fail', reading: 'VERDICT DIRTY' }), 'WRONG-REASON'],
        [o({ res: 'pass', reading: TOKEN }), 'SURVIVED'],
        [o({ res: 'refused', reading: TOKEN }), 'ERROR'],
        [o({ res: null, reading: TOKEN }), 'ERROR'],
        [o({ res: 'FAIL', reading: TOKEN }), 'ERROR'],
    ];
    for (const [x, v] of rows) assert.equal(M.classify(x, TOKEN), v, JSON.stringify(x));
    assert.throws(() => M.classify(o({ res: 'fail' }), ''), TypeError);
    assert.throws(() => M.classify(null, TOKEN), TypeError);
});
test('A4 a cap-killed child whose output holds the token reads TIMEOUT, never KILLED', () => {
    // capSync throws on its cap (law 1); attempt() turns that throw into a TIMEOUT outcome, asserted right here
    const out = M.attempt(() => capSync('/bin/sh', ['-c', 'printf "%s\\n" "$1"; exec sleep 30', 'ia-a4', TOKEN],
        { env: M.cleanEnv(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }, 1500, 'A4 cap control'));
    assert.equal(out.timedOut, true, JSON.stringify(out));
    assert.match(out.error, /^A4 cap control timed out after 1500 ms \(killed by SIGTERM\)$/);
    assert.ok(out.reading.includes(TOKEN), 'the cap message carries the token (stdout tail)');
    assert.equal(M.classify(out, TOKEN), 'TIMEOUT');
    assert.equal(M.classify({ ...out, res: 'fail' }, TOKEN), 'TIMEOUT');
    assert.notEqual(M.classify({ ...out, res: 'fail' }, TOKEN), 'KILLED');
    const fake = M.attempt(() => { throw new Error('x timed out after 5 ms (killed by SIGTERM)'); });
    assert.equal(fake.timedOut, false, 'a non-assertion throw is never a cap');
    assert.equal(M.classify(fake, TOKEN), 'ERROR');
});
test('A4 an ENOENT node reads ERROR (driverCheck and a raw spawn), never KILLED', () => {
    const d = mkdtempSync(join(tmpdir(), 'ia-mut-'));
    try {
        const copy = join(d, 'import-audit.sh');
        copyFileSync(M.ROOT, copy);
        const dc = M.driverCheck(copy, { node: '/nonexistent-ia-mut/node' });
        assert.equal(dc.ok, false);
        assert.match(dc.why, /^driverCheck: node --check .* spawn error ENOENT$/);
        const out = M.attempt(() => capSync('/nonexistent-ia-mut/node', ['--version'], { env: M.cleanEnv(),
            encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }, 10000, `ENOENT control ${TOKEN}`));
        assert.equal(out.timedOut, false);
        assert.match(out.error, /spawn error ENOENT$/);
        assert.equal(M.classify(out, TOKEN), 'ERROR');
        assert.notEqual(M.classify({ ...out, res: 'fail', reading: TOKEN }, TOKEN), 'KILLED');
    } finally {
        rmSync(d, { recursive: true, force: true });
    }
});
test('A4 a FAIL without the token reads WRONG-REASON, never KILLED (the token only on the want side)', () => {
    const L = 'B3/MB2: --runs 1 refused (rc 2, 0 spawns)';
    const s = M.selftestReading(`ok x\nFAIL ${L}: got [0:4:0] want [${TOKEN}]\n`, L);
    const out = { timedOut: false, error: '', res: s.res, reading: s.reading };
    assert.equal(M.classify(out, TOKEN), 'WRONG-REASON');
    assert.notEqual(M.classify(out, TOKEN), 'KILLED');
});

// ---- A3: DRIVER_JS (FM2) -------------------------------------------------------------------------------------------
const SYN = Object.freeze({ id: 'SYN_driver_break', target: 'import-audit.sh', old: '_reallyExit(0);',
    neu: '_reallyExit(0;', row: 'empty', token: 'driver exited 1', line: 0 });
test('A3 DRIVER_JS: the extract equals the bash-eval value byte for byte, passes node --check; driverOf fails closed',
    () => {
    const text = rd(M.ROOT);
    const js = M.driverOf(text);
    assert.ok(js !== null && js.length > 1000, 'DRIVER_JS extract');
    const a = text.indexOf("\nDRIVER_JS='") + 1;
    const asg = text.slice(a, text.indexOf("\n'\n", a) + 2);
    const r = capSync('/bin/bash', ['-c', 'eval "$1"; printf %s "$DRIVER_JS"', 'ia-drv', asg], { env: M.cleanEnv(),
        encoding: 'latin1', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }, 60000, 'bash eval DRIVER_JS');
    assert.equal(r.status, 0, String(r.stderr));
    assert.ok(r.stdout === js, `bash-eval ${r.stdout.length} B != extract ${js.length} B`);
    const d = mkdtempSync(join(tmpdir(), 'ia-mut-'));
    try {
        copyFileSync(M.ROOT, join(d, 'import-audit.sh'));
        assert.deepEqual(M.driverCheck(join(d, 'import-audit.sh')), { ok: true, why: '' });
    } finally {
        rmSync(d, { recursive: true, force: true });
    }
    assert.equal(M.driverOf(`${text}\nDRIVER_JS='x\n'\n`), null, 'two openers');
    assert.equal(M.driverOf("a\nDRIVER_JS='x' # no lone close"), null, 'no closing line');
});
test('A3 a broken DRIVER_JS copy (`_reallyExit(0;`) reads ERROR at driverCheck, never KILLED', { skip: MUTSKIP },
    () => {
    const v = M.runMutant(SYN);
    assert.equal(v.stage, 'driverCheck', JSON.stringify(v));
    assert.equal(v.verdict, 'ERROR');
    assert.match(v.outcome.error, /^driverCheck: node --check driver\.mjs rc 1: /);
    assert.deepEqual(leftovers(), []);
});
test('D-4 mutate rc 3 (anchor matches 0 times) and rc 4 (bash -n fails) read ERROR at mutate, never KILLED', () => {
    const r3 = M.runMutant({ ...SYN, old: 'ia-mut-no-such-anchor' });
    assert.deepEqual([r3.stage, r3.verdict], ['mutate', 'ERROR'], JSON.stringify(r3));
    assert.match(r3.outcome.error, /^mutate rc 3: anchor matched 0 times, want 1$/);
    const r4 = M.runMutant({ ...SYN, old: 'self_test() {', neu: 'self_test() { (' });
    assert.deepEqual([r4.stage, r4.verdict], ['mutate', 'ERROR'], JSON.stringify(r4).slice(0, 400));
    assert.match(r4.outcome.error, /^mutate rc 4: bash -n rc 2: /);
    assert.deepEqual(leftovers(), []);
});
test('A3 driverCheck-removed control: the same copy run without driverCheck reads KILLED by `driver exited 1`',
    { skip: MUTSKIP }, () => {
        assert.equal(M.kindOf(SYN), 'probe');
        const m = M.mutate(SYN);
        try {
            assert.equal(m.rc, 0, m.why);
            const out = M.killData(m.copy, SYN.row);
            assert.equal(M.classify(out, SYN.token), 'KILLED', JSON.stringify(out).slice(0, 600));
        } finally {
            m.done();
        }
        assert.deepEqual(leftovers(), []);
    });
// ---- R2 (B1b): runner mutants on a private helper / fixture copy (DELTA-B3 section 2 R2-3) --------------------------
const MMC = Object.freeze({ id: 'M_mm_clean', target: M.MODULE_HELPER, old: "if (wv === 'CLEAN' && rs !== '') return",
    neu: 'if (false) return', row: 'merged-clean-record-reject', token: 'merged matcher CLEAN with a record ()',
    line: 0 });
const same = (row, x = {}) => ({ ...row, neu: row.old, ...x });
const FX_PREM = 'fixtures/import-audit/check-premises.mjs';
const FX_APREM = 'fixtures/import-audit/assert/premises.mjs';
async function runErr(row, re) {
    const v = await M.runRunnerMutant(row);
    assert.equal(v.verdict, 'ERROR', JSON.stringify(v).slice(0, 600));
    assert.notEqual(v.verdict, 'KILLED');
    assert.match(v.outcome.error, re);
    return v;
}
test('R2 mutateModule rc 3: an anchor matching 0 times and one matching 4 times read ERROR at mutate, never KILLED',
    async () => {
        const v = await runErr(same(MMC, { old: 'ia-mut-no-such-anchor' }),
            /^mutateModule rc 3: anchor matched 0 times, want 1$/);
        assert.equal(v.stage, 'mutate');
        const n = rd(join(M.PKG, 'test', M.MODULE_HELPER)).split('STATICS_FLOOR').length - 1;
        assert.equal(n, 4, 'the 4-match anchor moved');
        const w = await runErr({ ...MMC, old: 'STATICS_FLOOR', neu: 'STATICS_FLOOR_X' },
            /^mutateModule rc 3: anchor matched 4 times, want 1$/);
        assert.equal(w.stage, 'mutate');
        assert.deepEqual(leftovers(), []);
    });
test('R2 mutateModule rc 4: a helper and a fixture edit that break `node --check` read ERROR at mutate, never KILLED',
    async () => {
        const a = 'export async function metaRow(id, modPath = import.meta.url) {';
        const v = await runErr({ ...MMC, old: a, neu: `${a}{(` }, /^mutateModule rc 4: node --check rc 1: /);
        assert.equal(v.stage, 'mutate');
        const b = 'const [caseId, modPath] = process.argv.slice(2);';
        const w = await runErr({ ...MMC, target: FX_PREM, old: b, neu: `${b}{(` },
            /^mutateModule rc 4: node --check rc 1: .*check-premises\.mjs/);
        assert.equal(w.stage, 'mutate');
        assert.deepEqual(leftovers(), []);
    });
test('R2 mutateModule rc 5: a target outside the allow-list reads ERROR before any dir is made, never KILLED',
    async () => {
        const a = 'export function capSync(cmd, args, opts, cap, what) {';
        for (const target of ['spawn-cap.mjs', 'fixtures/import-audit/empty.mjs', '../import-audit.sh']) {
            const m = M.mutateModule({ ...MMC, target, old: a, neu: a });
            assert.deepEqual([m.rc, m.dir, m.url], [5, null, null], target);
            assert.match(m.why, /^target \[.*\] not allowed, want one of: import-audit-rows\.mjs, /);
            m.done();
            const v = await runErr({ ...MMC, target, old: a, neu: a }, /^mutateModule rc 5: target \[/);
            assert.equal(v.stage, 'mutate');
            assert.deepEqual(leftovers(), [], target);
        }
    });
test('R2 killModule: an unknown killer id reads ERROR by name; so does a non-object row result', async () => {
    await runErr(same(MMC, { row: 'no-such-killer' }), /^killer no-such-killer: not a META_IDS \/ TEETH_IDS id$/);
    await runErr(same(MMC, { row: 'throws' }), /^killer throws: not a META_IDS \/ TEETH_IDS id$/);
    await runErr({ ...MMC, old: "case 'merged-clean-record-reject': {",
        neu: "case 'merged-clean-record-reject': return 'pass'; case 'ia-mut-unused': {" },
    /^killer merged-clean-record-reject: the row returned no \{ pass: boolean, detail \}$/);
    await runErr({ ...MMC, old: "case 'merged-clean-record-reject': {",
        neu: "case 'merged-clean-record-reject': return { detail: 'merged matcher CLEAN with a record ()' }; "
            + "case 'ia-mut-unused': {" },
    /^killer merged-clean-record-reject: the row returned no \{ pass: boolean, detail \}$/);
    assert.deepEqual(leftovers(), []);
});
// A13 (Q-S6-R2TEETH (b)): the TEETH branch of killModule measured against private stub modules in META_TMP (no
// helper copy, so it runs on every tree, R1 landed or not); META_IDS = [] sends every TEETH_KILLERS id to the branch
let stubN = 0;
function teethStub(body) {
    const f = join(realpathSync(META_TMP), `teeth-stub-${stubN++}.mjs`);
    writeFileSync(f, `export const META_IDS = Object.freeze([]);\n${body}`, 'latin1');
    return pathToFileURL(f).href;
}
const STUB_ROW = 'export async function teethRow(id, modPath) {\n'
    + '    return { pass: false, detail: `planted teeth ${id} url=${modPath === import.meta.url}` };\n}\n';
const STUB_IDS = (ids) => `export const TEETH_IDS = Object.freeze(${JSON.stringify(ids)});\n`;
async function stubErr(url, id, re) {
    const k = await M.killModule(url, id);
    assert.equal(M.classify(k, id), 'ERROR', JSON.stringify(k));
    assert.match(k.error, re);
}
test('R2 TEETH killModule on stub modules: teethRow missing / id not in TEETH_IDS / no pass bit read ERROR by name; '
    + 'teethRow + TEETH_IDS reads KILLED', async () => {
    assert.equal(M.TEETH_KILLERS.length, 7);
    const miss = (id) => new RegExp(`^killer ${id}: teethRow missing in module$`);
    const notIn = (id) => new RegExp(`^killer ${id}: not in the module's TEETH_IDS$`);
    const bare = teethStub('');
    const idsOnly = teethStub(STUB_IDS([...M.TEETH_KILLERS]));
    const rowOnly = teethStub(STUB_ROW);
    const both = teethStub(`${STUB_ROW}${STUB_IDS(['PC-cap-inner'])}`);
    const noPass = teethStub("export async function teethRow(id) { return { detail: 'planted teeth ' + id }; }\n"
        + STUB_IDS(['PC-cap-inner']));
    for (const id of M.TEETH_KILLERS) {
        await stubErr(bare, id, miss(id));
        await stubErr(idsOnly, id, miss(id));
        await stubErr(rowOnly, id, notIn(id));
        if (id !== 'PC-cap-inner') await stubErr(both, id, notIn(id));
    }
    await stubErr(noPass, 'PC-cap-inner', /^killer PC-cap-inner: the row returned no \{ pass: boolean, detail \}$/);
    const k = await M.killModule(both, 'PC-cap-inner');
    const tok = 'planted teeth PC-cap-inner url=true';
    assert.deepEqual([M.classify(k, tok), k.res, k.reading], ['KILLED', 'fail', tok], JSON.stringify(k));
    await stubErr(both, 'no-such-killer', /^killer no-such-killer: not a META_IDS \/ TEETH_IDS id$/);
    // the one R1-dependent sub-case: a plain if, never a skip
    for (const id of M.TEETH_KILLERS) assert.ok(!H.META_IDS.includes(id), id);
    if (typeof H.teethRow === 'function' || H.TEETH_IDS !== undefined) {
        assert.deepEqual(M.TEETH_KILLERS, [...H.TEETH_IDS]);
    } else {
        for (const id of M.TEETH_KILLERS) await runErr(same(MMC, { row: id, token: id }), miss(id));
    }
    assert.deepEqual(leftovers(), []);
});
test('R2 mutateModule decodes research escapes: a two-line `\\n` anchor matches once and its decoded new text lands',
    async () => {
        const a = "const rs = recsOf(txt);\\n    if (wv === 'CLEAN' && rs !== '') return";
        const m = M.mutateModule({ ...MMC, old: a, neu: `${a} /* ia-mut\\tdecoded */` });
        try {
            assert.equal(m.rc, 0, m.why);
            const got = rd(join(m.dir, M.MODULE_HELPER));
            const want = "const rs = recsOf(txt);\n    if (wv === 'CLEAN' && rs !== '') return /* ia-mut\tdecoded */";
            assert.equal(got.split(want).length, 2);
            assert.equal(got.includes('ia-mut\\tdecoded'), false);
        } finally {
            m.done();
        }
        assert.deepEqual(leftovers(), []);
    });
test('R2 layouts: helper target links FX; fixture targets = real per-entry symlink dirs + the target COPIED',
    async () => {
        const live = (p) => join(M.PKG, 'test', p);
        const shaOf = () => [FX_PREM, FX_APREM].map((p) => sha8(readFileSync(live(p))));
        const before = shaOf();
        const h = M.mutateModule(same(MMC));
        try {
            assert.equal(h.rc, 0, h.why);
            const fx = join(h.dir, 'fixtures', 'import-audit');
            assert.ok(lstatSync(fx).isSymbolicLink());
            assert.equal(readlinkSync(fx), live('fixtures/import-audit'));
            for (const f of [M.MODULE_HELPER, 'spawn-cap.mjs', 'ia-live.mjs']) {
                assert.ok(lstatSync(join(h.dir, f)).isFile(), f);
            }
            assert.equal(h.url, pathToFileURL(join(h.dir, M.MODULE_HELPER)).href);
        } finally {
            h.done();
            h.done();
        }
        assert.equal(existsSync(h.dir), false);
        const planted = '// ia-mut planted line';
        for (const [t, a] of [[FX_PREM, 'const [caseId, modPath] = process.argv.slice(2);'],
            [FX_APREM, 'const arg = process.argv[2];']]) {
            const m = M.mutateModule({ ...MMC, target: t, old: a, neu: `${a} ${planted}` });
            try {
                assert.equal(m.rc, 0, m.why);
                const fx = join(m.dir, 'fixtures', 'import-audit');
                for (const d of [fx, join(fx, 'assert')]) {
                    assert.ok(lstatSync(d).isDirectory() && !lstatSync(d).isSymbolicLink(), d);
                }
                const tgt = join(m.dir, t);
                assert.ok(lstatSync(tgt).isFile() && !lstatSync(tgt).isSymbolicLink(), t);
                assert.ok(rd(tgt).includes(planted));
                assert.deepEqual(readdirSync(fx).sort(), readdirSync(live('fixtures/import-audit')).sort());
                assert.deepEqual(readdirSync(join(fx, 'assert')).sort(),
                    readdirSync(live('fixtures/import-audit/assert')).sort());
                const links = [...readdirSync(fx).filter((n) => n !== 'assert').map((n) => join(fx, n)),
                    ...readdirSync(join(fx, 'assert')).map((n) => join(fx, 'assert', n))].filter((p) => p !== tgt);
                assert.ok(links.length > 60 && links.every((p) => lstatSync(p).isSymbolicLink()));
                const mod = await import(m.url);
                assert.equal(mod.FIX, join(realpathSync(m.dir), 'fixtures', 'import-audit'));
            } finally {
                m.done();
            }
        }
        assert.deepEqual(shaOf(), before, 'a live fixture premise script changed');
        assert.deepEqual(leftovers(), []);
    });
test('R2 the copied helper imports its COPIED spawn-cap.mjs / ia-live.mjs: either removed reads ERROR at import',
    async () => {
        for (const f of ['spawn-cap.mjs', 'ia-live.mjs']) {
            const m = M.mutateModule(same(MMC));
            try {
                assert.equal(m.rc, 0, m.why);
                rmSync(join(m.dir, f));
                const k = await M.killModule(m.url, MMC.row);
                assert.equal(M.classify(k, MMC.token), 'ERROR', JSON.stringify(k));
                const miss = join(realpathSync(m.dir), f);
                assert.ok(k.error.includes('Cannot find module') && k.error.includes(miss), k.error);
            } finally {
                m.done();
            }
        }
        assert.deepEqual(leftovers(), []);
    });
test('R2 M_mm_clean (DELTA-B3 MAP) on a helper copy reads KILLED by merged-clean-record-reject', { skip: MUTSKIP },
    async () => {
        assert.ok(H.META_IDS.includes(MMC.row));
        const v = await M.runRunnerMutant(MMC);
        assert.deepEqual([v.stage, v.verdict], ['kill', 'KILLED'], JSON.stringify(v));
        assert.equal(v.outcome.res, 'fail');
        assert.deepEqual(leftovers(), []);
    });
test('R2 control: the same layout UNmutated passes merged-clean-record-reject (SURVIVED, never KILLED)', async () => {
    const v = await M.runRunnerMutant(same(MMC));
    assert.deepEqual([v.stage, v.verdict, v.outcome.res], ['kill', 'SURVIVED', 'pass'], JSON.stringify(v));
    assert.deepEqual(leftovers(), []);
});
// ---- G4A5 (S26 Unit B TASK 4, ASSERTION A4): the spawn ledger of runMutant ----------------------------------------
// capSync (spawn-cap.mjs) calls the builtin ESM import `spawnSync` of node:child_process, so a child node started with
// `--import <preload>` sees every spawn: the preload wraps the child_process spawn / exec family (each one
// logged, so a spawn outside spawnSync is counted too) and calls syncBuiltinESMExports(), which moves the live
// ESM bindings. The
// runner (a child, spawned via capSync) runs M.runMutant on 2 data-row mutants and writes each one's ledger as JSON.
// Oracle: exactly [bash -n <copy>, node --check <dir of copy>/driver.mjs, bash <copy> ...] (the kill: /bin/bash -c
// <wrap> ... /bin/bash <copy> ...), in that order; the same 3 on a refusal leg (toolRun's refused path is one spawn).
// Control: a private lib copy whose runMutant skips driverCheck -> 2 spawns, no --check, red.
const LEDGER_IDS = ['MJ1', 'M_pext'];
const LEDGER_CAP = 240000;
const LEDGER_PRELOAD = [
    "import cp from 'node:child_process';",
    "import { syncBuiltinESMExports } from 'node:module';",
    'const L = (globalThis.__IA_SPAWNS = []);',
    "for (const fn of ['spawnSync', 'spawn', 'execFileSync', 'execFile', 'execSync', 'exec', 'fork']) {",
    '    const orig = cp[fn];',
    '    cp[fn] = function (cmd, args, ...rest) {',
    '        L.push({ fn, cmd: String(cmd), args: Array.isArray(args) ? args.map(String) : [] });',
    '        return orig.call(this, cmd, args, ...rest);',
    '    };',
    '}',
    'syncBuiltinESMExports();',
    ''].join('\n');
const LEDGER_RUNNER = [
    "import { writeFileSync } from 'node:fs';",
    'const [libUrl, idsJson, out, root] = process.argv.slice(2);',
    'const L = globalThis.__IA_SPAWNS;',
    "if (!Array.isArray(L)) throw new Error('ledger preload not loaded');",
    'const M = await import(libUrl);',
    'const rows = M.readTable().rows;',
    'const res = [];',
    'for (const id of JSON.parse(idsJson)) {',
    '    const row = rows.find((r) => r.id === id);',
    "    if (row === undefined) throw new Error('no table row ' + id);",
    '    const kind = M.kindOf(row);',
    '    L.length = 0;',
    '    const v = M.runMutant(row, { root });',
    "    const error = v.outcome.error || '';",
    '    res.push({ id, kind, stage: v.stage, verdict: v.verdict, error, spawns: L.slice() });',
    '}',
    'writeFileSync(out, JSON.stringify({ execPath: process.execPath, res }));',
    ''].join('\n');
function ledgerRun(libFile, what) {
    const d = mkdtempSync(join(META_TMP, 'ia-ledger-'));
    try {
        const pre = join(d, 'preload.mjs');
        const run = join(d, 'runner.mjs');
        const out = join(d, 'ledger.json');
        writeFileSync(pre, LEDGER_PRELOAD);
        writeFileSync(run, LEDGER_RUNNER);
        const r = capSync(process.execPath, ['--import', pathToFileURL(pre).href, run, pathToFileURL(libFile).href,
            JSON.stringify(LEDGER_IDS), out, M.ROOT], { cwd: d, env: M.cleanEnv(), encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }, LEDGER_CAP, what);
        assert.equal(r.status, 0, `${what}: rc ${r.status} signal ${r.signal}\n${r.stderr}`);
        return JSON.parse(readFileSync(out, 'utf8'));
    } finally {
        rmSync(d, { recursive: true, force: true });
    }
}
const ledgerShape = (e) => JSON.stringify(e.spawns.map((x) => [x.fn, x.cmd, ...x.args.slice(0, 2)]));
function ledgerProblems(e, node) {
    const p = [];
    const s = e.spawns;
    if (s.length !== 3) p.push(`${e.id}: ${s.length} spawns, want 3`);
    const [a, b, c] = s;
    const copy = a && a.args.length === 2 && a.args[0] === '-n' ? a.args[1] : null;
    if (!a || a.fn !== 'spawnSync' || a.cmd !== '/bin/bash' || copy === null
        || !/\/ia-mut-[^/]+\/import-audit\.sh$/.test(copy)) p.push(`${e.id}: spawn 1 is not bash -n <copy>`);
    const want2 = JSON.stringify(['--check', copy === null ? '' : join(dirname(copy), 'driver.mjs')]);
    if (!b || b.fn !== 'spawnSync' || b.cmd !== node || JSON.stringify(b.args) !== want2) {
        p.push(`${e.id}: spawn 2 is not node --check <dir>/driver.mjs`);
    }
    const i = c && copy !== null ? c.args.indexOf(copy) : -1;
    if (!c || c.fn !== 'spawnSync' || c.cmd !== '/bin/bash' || c.args[0] !== '-c' || i < 2
        || c.args[i - 1] !== '/bin/bash') {
        p.push(`${e.id}: spawn 3 is not bash <copy> ...`);
    }
    return p;
}
test('G4A5 ledger: runMutant spawns exactly [bash -n <copy>, node --check <dir>/driver.mjs, bash <copy> ...]',
    (t) => {
        const L = ledgerRun(join(M.PKG, 'test', 'ia-mutants-lib.mjs'), 'G4A5 ledger runner');
        assert.deepEqual(L.res.map((e) => e.id), LEDGER_IDS);
        for (const e of L.res) {
            t.diagnostic(`${e.id} (${e.kind}): stage ${e.stage} verdict ${e.verdict} ledger ${ledgerShape(e)}`);
            assert.ok(e.kind === 'probe' || e.kind === 'exact', `${e.id}: kind ${e.kind}, want a data row`);
            assert.deepEqual(ledgerProblems(e, L.execPath), [], `${ledgerShape(e)} ${e.error}`);
        }
        assert.deepEqual(leftovers(), []);
    });
test('G4A5 control: a lib copy whose runMutant skips driverCheck spawns 2 (no node --check), red on the ledger oracle',
    (t) => {
        const d = mkdtempSync(join(META_TMP, 'ia-ledger-ctl-'));
        try {
            const td = join(d, 'test');
            mkdirSync(td);
            for (const f of ['import-audit-rows.mjs', 'spawn-cap.mjs', 'ia-live.mjs']) {
                copyFileSync(join(M.PKG, 'test', f), join(td, f));
            }
            symlinkSync(join(M.PKG, 'test', 'fixtures'), join(td, 'fixtures'));
            const from = 'const d = driverCheck(m.m.copy, o);';
            const parts = rd(join(M.PKG, 'test', 'ia-mutants-lib.mjs')).split(from);
            assert.equal(parts.length - 1, 1, 'G4A5 control anchor must match exactly once');
            writeFileSync(join(td, 'ia-mutants-lib.mjs'), parts.join("const d = { ok: true, why: '' };"), 'latin1');
            const L = ledgerRun(join(td, 'ia-mutants-lib.mjs'), 'G4A5 control runner');
            assert.deepEqual(L.res.map((e) => e.id), LEDGER_IDS);
            for (const e of L.res) {
                const p = ledgerProblems(e, L.execPath);
                t.diagnostic(`${e.id} control: ${ledgerShape(e)} -> ${p.join('; ')}`);
                assert.equal(e.spawns.length, 2, ledgerShape(e));
                assert.ok(!e.spawns.some((x) => x.args[0] === '--check'), ledgerShape(e));
                assert.ok(p.includes(`${e.id}: 2 spawns, want 3`), p.join('; '));
            }
        } finally {
            rmSync(d, { recursive: true, force: true });
        }
        assert.deepEqual(leftovers(), []);
    });
test('A5 this file leaves no ia-mut- / ia-row- dir in its private TMPDIR', () => {
    assert.deepEqual(leftovers(), []);
});
