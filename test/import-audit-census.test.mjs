// test/import-audit-census.test.mjs -- census of the import-audit row tables + the row helper's self rows (ia-140 G3
// B1 T7; SPEC C-ROWIDS, C-RESEARCH, C-S5, C-PREMCAP, C-MAWK, C-REFUSELEG). Census rows C* spawn nothing: they read
// the fixture tables, MANIFEST.sha256, research/ bytes (read-only) and MUTANTS.tsv. Each has a must-fail control (K*).
// Helper self rows H* spawn through capSync only (via the helper); the SCOPE-* rows (C-PPID1SCOPE) plant their
// orphans through capSync and SIGKILL them by ledger PID in the row's finally. Pins come from T0
// (.handoff/ia-140/evidence/g3/T0.txt):
// 208 rows = lanes 12 / 73 / 82 / 10 / 31, the sorted id list (8 research ids name 2 rows each) hashes to ID_SHA both
// from the static text of run-probes.sh at 84fad57 and from the PASS lines of the F2 D1 v26.8.2 log; 17 / 14 rows;
// 99 byte copies + 2 port-new files. The row files of B2 / B3 bind here through ROW_FILE / declaredFor (row C6).
// G3-LEDGER2 B2a (C-PPID1SCOPE A16): rows [PC-own-stub], [PC-foreign], [C1-canary-held], [GATE-shim] and the [H9] env /
// no-root literals (FILLER 352 / 353) -> 34 tests. Every pid a row plants goes into PLANTED, is SIGKILLed by PID in
// that row's finally, and [H7] (kept last) asserts every PLANTED pid is gone.
// G3-LEDGER2 B2b (A16 watchdogRow + gate): rows [NBW-own], [NBW-foreign], [NBW-vacuous], [NBW-delay], [GATE-delay]
// (D-A6 cases a + b) and [NBW-retention] (A10) -> 40 tests; [H7]'s PLANTED floor 5 -> 9 (6 on a refusal leg).
// ia-flake F1: a plant's identity is pid + known-born-by second (stamp / livePlants: a recycled pid is no plant);
// row [H7-identity] -> 41 tests; [H7]'s PLANTED floor 9 -> 10 (7 on a refusal leg).
// ia-census: row [H7-closed] (plantRows' fail-closed branches through its ps seam; plants nothing, the [H7] floor
// stays 10 / 7) -> 42 tests; [NBW-retention] reads the own (inner) ledger through its watchdogRow ledgerTo copy.
import test, { describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, mkdtempSync, mkdirSync, rmSync, rmdirSync, cpSync, writeFileSync,
    chmodSync, existsSync, symlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import * as H from './import-audit-rows.mjs';
import { parseTable } from './ia-mutants-lib.mjs';
import { capSync } from './spawn-cap.mjs';
import { iaRefusal, IA_MAJOR } from './ia-live.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = dirname(HERE);
const RESEARCH = join(PKG, 'research', 'import-audit', 'probes');
const ROOT = join(PKG, 'import-audit.sh');
const ID_SHA = 'f8feff844b71fbd72afaeb4ff9ce8b96d0684e9be8ab53549ee172bac8903b14';
const N_COPIES = 99;
const PORT_NEW = ['pc-hang.mjs', 'PROBE-ROWS.tsv'];
const sha = (b) => createHash('sha256').update(b).digest('hex');
// a private TMPDIR: under npm test the row files run concurrently in the shared TMPDIR, racing [H7] on ia-row- dirs
const TMP_SAVED = process.env.TMPDIR;
const CENSUS_TMP = mkdtempSync(join(tmpdir(), 'ia-census-top-'));
process.env.TMPDIR = CENSUS_TMP;
after(() => {
    if (TMP_SAVED === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = TMP_SAVED;
    rmSync(CENSUS_TMP, { recursive: true, force: true });
});

// ---- oracles (independent of the helper: they read the raw tables) ----------------------------------------------
function probeCensus(rows) {
    const err = [];
    if (rows.length !== H.N_PROBE) err.push(`rows ${rows.length} != ${H.N_PROBE}`);
    const lanes = [0, 1, 2, 3, 4].map((l) => rows.filter((r) => r.lane === l).length);
    const want = H.LANES_DECLARED.join('/');
    if (lanes.join('/') !== want) err.push(`lanes ${lanes.join('/')} != ${want}`);
    const ids = rows.map((r) => r.id);
    const digest = sha(`${[...ids].sort().join('\n')}\n`);
    if (digest !== ID_SHA) err.push(`sorted id list sha256 ${digest} != T0(b) ${ID_SHA}`);
    const dups = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))].sort();
    if (dups.join(',') !== [...H.DUP_IDS].sort().join(',')) err.push(`duplicate ids [${dups}] != DUP_IDS`);
    for (const d of dups) {
        const ls = rows.filter((r) => r.id === d).map((r) => `${r.lane}:${r.kind}`).sort().join(',');
        if (!/^1:premise,2:(probe|exact)$/.test(ls)) err.push(`dup ${d} rows ${ls}, want lane-1 premise + lane-2`);
    }
    const keys = rows.map((r) => `${r.lane}\t${r.id}`);
    if (new Set(keys).size !== keys.length) err.push('a (lane, id) pair repeats');
    return err;
}
function listFiles(dir, pre = '') {
    return readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory()
        ? listFiles(join(dir, n), `${pre}${n}/`) : [`${pre}${n}`]));
}
function manifestCheck(dir, research) {
    const err = [];
    const lines = readFileSync(join(dir, 'MANIFEST.sha256'), 'latin1').split('\n').filter((l) => l !== '');
    let portNew = false; const copies = []; const pn = [];
    for (const l of lines) {
        if (l === '# port-new') { portNew = true; continue; }
        if (l.startsWith('#')) continue;
        const m = /^([0-9a-f]{64}) {2}(\S.*)$/.exec(l);
        if (!m) { err.push(`bad MANIFEST line ${l}`); continue; }
        (portNew ? pn : copies).push([m[1], m[2]]);
    }
    if (copies.length !== N_COPIES) err.push(`copies ${copies.length} != ${N_COPIES}`);
    if (pn.map((x) => x[1]).join(',') !== PORT_NEW.join(',')) err.push(`port-new [${pn.map((x) => x[1])}]`);
    const listed = [...copies, ...pn].map((x) => x[1]).sort();
    const have = listFiles(dir).filter((f) => f !== 'MANIFEST.sha256').sort();
    if (listed.join('\n') !== have.join('\n')) err.push(`disk != MANIFEST (${have.length} / ${listed.length})`);
    for (const [h, f] of [...copies, ...pn]) {
        if (!existsSync(join(dir, f))) { err.push(`missing ${f}`); continue; }
        if (sha(readFileSync(join(dir, f))) !== h) err.push(`sha drift ${f}`);
    }
    if (research) {
        for (const [h, f] of copies) {
            if (!existsSync(join(research, f))) err.push(`research/ has no ${f}`);
            else if (sha(readFileSync(join(research, f))) !== h) err.push(`not a byte copy of research/${f}`);
        }
    }
    return err;
}
const ERE_OK = /\\[.()[\]\\]/g;
function ereCensus(cells) {
    const bad = [];
    for (const rx of cells) {
        for (const p of rx.split(';;')) {
            const core = p.replace(ERE_OK, '').replace(/^\^/, '').replace(/\$$/, '');
            if (/[.[\]()*+?{}|\\^$]/.test(core)) bad.push(p);
        }
    }
    return bad;
}
const killing = () => readFileSync(join(RESEARCH, 'mutants', 'MUTANTS.tsv'), 'latin1').split('\n')
    .filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t')[4]);
// [C8] static binding of a row file's `[<id>]` titles to ROW_FILE (G4 runs a killing id via IA_ROW in ROW_FILE's file).
// (1) one `const FILE = [H.]FILES.<key>;`, header names test/<FILES[key]>; (2) one dynamic title site, `[${id}]` in
// `function row(id, ...)`; every row(...) id is r.id of a table loop (PROBE_ROWS lane L, the last `r.lane` / `x.lane`
// test between the loop header and the call, laneFile(L) == file; ATTACK_ROWS / ASSERT_ROWS only in their file), a
// quoted literal, or the var of a `for (const v of ['..'])` loop whose first statement is row(v, ...); literal ids =
// those + `r.id === '..'` + the 4-space quoted keys of top-level const objects (core BESPOKE, premise LZ): literals and
// table data rows (non-bespoke) are disjoint subsets of declaredFor(file) and, with H.META_IDS when the file runs
// metaRow(r.id), cover it as TEXT (text coverage only: that each covered id really runs is enforced at runtime by
// [lanes]); (3) the literal titles == the pinned set, none a ROW_FILE id; (4) one [lanes] test, the last test site,
// holding the file's only lanesVerdict(FILE, <ran>, <failed>) call, asserted, over the arrays row() pushes.
const LIT_TITLES = Object.freeze({ core: ['anchor-census', 'lanes'], premise: ['lanes'], merged: ['lanes'],
    attacks: ['atk-control:lazy1:null', 'lanes'], assert: ['asrt-control:same-value-new-attrs:file', 'lanes'] });
const TABLE_FILE = Object.freeze({ ATTACK_ROWS: 'attacks', ASSERT_ROWS: 'assert' });
const LANES_TAIL = /const v = (?:H\.)?lanesVerdict\(FILE, (\w+), (\w+)\);\s+assert\.ok\(v\.ok, v\.why\);\s+\}\);\s*$/;
const quoted = (s) => [...s.matchAll(/'([^'\\\n]*)'/g)].map((m) => m[1]);
function titleProblems(src, fileKey) {
    const err = [];
    const file = H.FILES[fileKey];
    if (file === undefined) return [`no H.FILES.${fileKey}`];
    const decl = new Set(H.declaredFor(file));
    if (!src.startsWith(`// test/${file} -- `)) err.push(`header does not name test/${file}`);
    const fk = [...src.matchAll(/^const FILE = (?:H\.)?FILES\.(\w+);$/gm)].map((m) => m[1]);
    if (fk.join(',') !== fileKey) err.push(`FILE = FILES.[${fk}] != FILES.${fileKey}`);
    // title sites
    if (/(?<![\w.$])test\.\w+\(/.test(src)) err.push('a test.<x>( site');
    if ((src.match(/from 'node:test'/g) || []).length !== 1
        || !/^import (?:test|\{ test \}) from 'node:test';$/m.test(src)) {
        err.push('node:test not imported as exactly `test`');
    }
    const all = [...src.matchAll(/(?<![\w.$])test\(/g)];
    const sites = [...src.matchAll(/(?<![\w.$])test\(\s*[`']\[([^\]\n]*)\]/g)];
    if (all.length !== sites.length) err.push(`${all.length - sites.length} test( site(s) without a [<id>] title`);
    const dyn = sites.filter((m) => m[1].includes('${'));
    if (dyn.length !== 1 || dyn[0][1] !== '${id}') {
        err.push(`dynamic title sites [${dyn.map((m) => m[1])}] != [\${id}]`);
    }
    if ((src.match(/function row\(/g) || []).length !== 1
        || !/function row\(id, \w+, \w+\) \{\n(?:\s*if \(!(?:H\.)?iaWant\(id\)\) return;\n)?\s*test\(`\[\$\{id\}\] /
            .test(src)) err.push('the dynamic title is not the first test( of one `function row(id, ...)`');
    const lit = sites.filter((m) => !m[1].includes('${')).map((m) => m[1]);
    if ([...lit].sort().join(',') !== LIT_TITLES[fileKey].join(',')) {
        err.push(`literal titles [${[...lit].sort()}] != pinned [${LIT_TITLES[fileKey]}]`);
    }
    for (const t of lit) if (H.ROW_FILE.has(t)) err.push(`literal title [${t}] is a ROW_FILE id`);
    const last = sites[sites.length - 1];
    const lv = [...src.matchAll(/lanesVerdict\(/g)];
    if (last === undefined || last[1] !== 'lanes' || lv.length !== 1 || lv[0].index < last.index
        || !src.startsWith('lanesVerdict(FILE, ', lv[0].index)) {
        err.push('no last [lanes] test holding the only lanesVerdict(FILE, ...) call');
    }
    const lt = LANES_TAIL.exec(src);
    const rb = /\nfunction row\(id, \w+, \w+\) \{\n[\s\S]*?\n\}\n/.exec(src);
    const once = (s) => src.split(s).length === 2;
    if (lt === null || rb === null || lt[1] === lt[2]
        || ![`const ${lt[1]} = [];\n`, `const ${lt[2]} = [];\n`, `${lt[1]}.push(`, `${lt[2]}.push(`].every(once)
        || !rb[0].includes(`${lt[1]}.push(id);`) || !rb[0].includes(`${lt[2]}.push(id);`)) {
        err.push('[lanes] does not assert lanesVerdict(FILE, <ran>, <failed>) over the arrays row() pushes');
    }
    // row(...) id sources
    const data = new Set(); const lits = []; let meta = false;
    for (const m of src.matchAll(/(?<!function )(?<![\w.$])row\(([^,\n]*),/g)) {
        const a = m[1].trim();
        if (/^'[^'\\]*'$/.test(a)) { lits.push(a.slice(1, -1)); continue; }
        const pre = src.slice(0, m.index);
        if (a === 'r.id') {
            const h = pre.lastIndexOf('for (const r of ');
            const t = h < 0 ? null
                : /^for \(const r of (?:H\.)?(PROBE_ROWS|ATTACK_ROWS|ASSERT_ROWS)\b/.exec(src.slice(h));
            if (t === null) { err.push(`row(r.id) at ${m.index} is not in a table loop`); continue; }
            if (t[1] !== 'PROBE_ROWS') {
                if (TABLE_FILE[t[1]] !== fileKey) err.push(`${t[1]} looped in ${fileKey}`);
                else for (const r of H[t[1]]) data.add(r.id);
                continue;
            }
            const ln = [...src.slice(h, m.index).matchAll(/\b[rx]\.lane [!=]== ([0-4])\b/g)].pop();
            if (ln === undefined) { err.push(`row(r.id) at ${m.index}: no lane filter`); continue; }
            if (H.laneFile(Number(ln[1])) !== file) {
                err.push(`row(r.id) loops lane ${ln[1]}, not ${file}`); continue;
            }
            for (const r of H.PROBE_ROWS) if (r.lane === Number(ln[1]) && r.kind !== 'bespoke') data.add(r.id);
            continue;
        }
        const f = /^\w+$/.test(a) ? new RegExp(`for \\(const ${a} of \\[([^\\]]*)\\]\\) \\{\\s*$`).exec(pre) : null;
        if (f === null) { err.push(`row(${a}, ...): id not provable`); continue; }
        if (!/^\s*'[^'\\\n]*'(?:\s*,\s*'[^'\\\n]*')*\s*$/.test(f[1])) {
            err.push(`row(${a}, ...): for-of list is not all literals`); continue;
        }
        lits.push(...quoted(f[1]));
    }
    const dupLit = lits.filter((x, i) => lits.indexOf(x) !== i);
    if (dupLit.length) err.push(`row ids listed twice [${dupLit}]`);
    for (const m of src.matchAll(/\br\.id === '([^'\\\n]*)'/g)) lits.push(m[1]);
    for (const m of src.matchAll(/^const \w+ = (?:Object\.freeze\()?\{\n([\s\S]*?)^\}/gm)) {
        for (const k of m[1].matchAll(/^ {4}'([^'\\\n]+)':/gm)) lits.push(k[1]);
    }
    if (/metaRow\(r\.id\)/.test(src)) meta = true;
    for (const x of new Set(lits)) {
        if (!decl.has(x)) err.push(`literal id ${x} not declared for ${file}`);
        else if (data.has(x)) err.push(`literal id ${x} is also a table data row`);
    }
    for (const x of data) if (!decl.has(x)) err.push(`data id ${x} not declared for ${file}`);
    const cover = new Set([...data, ...lits, ...(meta ? H.META_IDS : [])]);
    for (const x of decl) if (!cover.has(x)) err.push(`declared id ${x} has no row site in ${file}`);
    return err;
}
const rowSrc = (k) => readFileSync(join(HERE, H.FILES[k]), 'utf8');
const mut1 = (src, old, neu) => {
    const p = src.split(old);
    assert.equal(p.length, 2, `mutant anchor ${JSON.stringify(old)} must match once`);
    return p.join(neu);
};
const redFor = (src, k, rx) => {
    const p = titleProblems(src, k);
    assert.ok(p.some((x) => rx.test(x)), `want ${rx} in [${p.join(' | ')}]`);
};

describe('census (0 spawns)', () => {
    test('[C1] PROBE-ROWS: 208 rows, lanes 12 / 73 / 82 / 10 / 31, id list == T0(b), dups == DUP_IDS', () => {
        assert.deepEqual(probeCensus(H.PROBE_ROWS), []);
    });
    test('[C2] 17 attack + 14 assert rows, ids unique, disjoint from the probe ids', () => {
        const a = H.ATTACK_ROWS.map((r) => r.id); const s = H.ASSERT_ROWS.map((r) => r.id);
        assert.equal(a.length, H.N_ATTACK); assert.equal(new Set(a).size, H.N_ATTACK);
        assert.equal(s.length, H.N_ASSERT); assert.equal(new Set(s).size, H.N_ASSERT);
        const p = new Set(H.PROBE_ROWS.map((r) => r.id));
        assert.deepEqual([...a, ...s].filter((x) => p.has(x)), []);
    });
    test('[C3] MUTANTS.tsv: 103 rows, 21 selftest, 82 row-killed (71 ids), all in ROW_FILE, none a dup', () => {
        const k = killing();
        const rows = k.filter((x) => !x.startsWith('selftest:'));
        assert.equal(k.length, 103); assert.equal(k.length - rows.length, 21);
        assert.equal(rows.length, 82); assert.equal(new Set(rows).size, 71);
        assert.deepEqual(rows.filter((x) => !H.ROW_FILE.has(x)), []);
        assert.deepEqual(rows.filter((x) => H.DUP_IDS.includes(x)), []);
    });
    test('[C4] MANIFEST: 99 byte copies == research/ bytes + 2 port-new, every sha holds, no extra file', () => {
        assert.deepEqual(manifestCheck(H.FIX, RESEARCH), []);
    });
    test('[C5] ERE census: attack col 4 / assert col 5 use only ^ $ \\. \\( \\) \\[ \\] \\\\ ;; and compile', () => {
        const cells = [...H.ATTACK_ROWS, ...H.ASSERT_ROWS].map((r) => r.rx).filter((x) => x !== '-');
        assert.equal(cells.length, 19);
        assert.deepEqual(ereCensus(cells), []);
        for (const c of cells) for (const p of c.split(';;')) assert.doesNotThrow(() => new RegExp(p));
    });
    test('[C6] ROW_FILE / declaredFor bind the 5 row files: 95 / 73 / 41 / 17 / 14', () => {
        const n = Object.fromEntries(Object.entries(H.FILES).map(([k, f]) => [k, H.declaredFor(f).length]));
        assert.deepEqual(n, { core: 95, premise: 73, merged: 41, attacks: 17, assert: 14 });
        for (const [id, a] of H.ROW_FILE) {
            const want = H.DUP_IDS.includes(id) ? 2 : 1;
            assert.equal(a.length, want, `${id} -> [${a}]`);
        }
        assert.equal(H.ROW_FILE.size, 200 + 17 + 14 + 1);
        for (const r of H.PROBE_ROWS) {
            if (r.kind !== 'bespoke' && r.file !== '') assert.ok(existsSync(join(H.FIX, r.file)), `${r.id}: ${r.file}`);
        }
    });
    test('[C7] lanesOk: all lanes > 0 and FAIL 0 pass; non-integers fail closed', () => {
        assert.equal(H.lanesOk(...H.LANES_DECLARED, 0), true);
        assert.equal(H.lanesOk(1, 1, 1, 1, 1, '0'), false);
        assert.equal(H.lanesOk(1, 1, 1, 1, NaN, 0), false);
    });
    test('[C8] the 5 row files bind their `[<id>]` titles to ROW_FILE: FILE, 1 dynamic site, literals, [lanes]', () => {
        assert.deepEqual(Object.keys(H.FILES).sort(), Object.keys(LIT_TITLES).sort());
        for (const k of Object.keys(H.FILES)) assert.deepEqual(titleProblems(rowSrc(k), k), [], k);
    });
});

describe('must-fail controls (each red on a planted defect)', () => {
    test('[K1] table minus one id is red', () => {
        assert.notDeepEqual(probeCensus(H.PROBE_ROWS.filter((r) => r.id !== 'C5-env-write')), []);
    });
    test('[K2] a duplicate id is red (a non-dup row repeated; a renamed id too)', () => {
        const rows = [...H.PROBE_ROWS];
        rows[rows.findIndex((r) => r.id === 'empty')] = { ...rows.find((r) => r.id === 'C6-dead-walk') };
        assert.notDeepEqual(probeCensus(rows), []);
        assert.notDeepEqual(probeCensus(H.PROBE_ROWS.map((r) => (r.id === 'empty' ? { ...r, id: 'empty2' } : r))), []);
    });
    test('[K3] a 1-byte flip of a fixture in a private copy is red', () => {
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        try {
            cpSync(H.FIX, d, { recursive: true });
            assert.deepEqual(manifestCheck(d, RESEARCH), []);
            const f = join(d, 'add-global.mjs');
            const b = readFileSync(f); b[0] ^= 1; writeFileSync(f, b);
            assert.deepEqual(manifestCheck(d, RESEARCH), ['sha drift add-global.mjs']);
            // the same flip carried into MANIFEST (a re-pinned copy) is red against the research/ bytes
            const mf = join(d, 'MANIFEST.sha256');
            const old = readFileSync(mf, 'latin1');
            const line = old.split('\n').find((l) => l.endsWith('  add-global.mjs'));
            writeFileSync(mf, old.split(line).join(`${sha(b)}  add-global.mjs`), 'latin1');
            assert.deepEqual(manifestCheck(d, RESEARCH), ['not a byte copy of research/add-global.mjs']);
        } finally {
            rmSync(d, { recursive: true, force: true });
        }
    });
    test('[K4] lanesOk with any lane at 0 is red (and FAIL 1)', () => {
        for (let z = 0; z < 5; z++) {
            const c = [...H.LANES_DECLARED]; c[z] = 0;
            assert.equal(H.lanesOk(...c, 0), false, `lane${z}=0`);
        }
        assert.equal(H.lanesOk(...H.LANES_DECLARED, 1), false);
    });
    test('[K5] ERE census flags a construct outside the subset', () => {
        assert.deepEqual(ereCensus(['^  G added .* x1$', '^a\\.b$;;x+']), ['^  G added .* x1$', 'x+']);
    });
    test('[K6] C8: a literal title reusing a ROW_FILE id is red', () => {
        redFor(mut1(rowSrc('attacks'), "test('[atk-control:lazy1:null] ", "test('[atk:lazy1:null] "), 'attacks',
            /^literal title \[atk:lazy1:null\] is a ROW_FILE id$/);
        redFor(mut1(rowSrc('premise'), '\ntest(`[lanes] ', "\ntest('[empty] x', () => {});\ntest(`[lanes] "), 'premise',
            /^literal title \[empty\] is a ROW_FILE id$/);
        redFor(mut1(rowSrc('attacks'), "import { test } from 'node:test';", "import { test, it } from 'node:test';"),
            'attacks', /^node:test not imported as exactly `test`$/);
    });
    test('[K7] C8: a FILE constant naming another row file is red', () => {
        redFor(mut1(rowSrc('attacks'), 'const FILE = FILES.attacks;', 'const FILE = FILES.assert;'), 'attacks',
            /^FILE = FILES\.\[assert\] != FILES\.attacks$/);
        redFor(mut1(rowSrc('core'), 'const FILE = H.FILES.core;', 'const FILE = H.FILES.merged;'), 'core',
            /^FILE = FILES\.\[merged\] != FILES\.core$/);
    });
    test('[K8] C8: two dynamic title sites, or none, is red', () => {
        redFor(mut1(rowSrc('attacks'), '\n// ---- lanes',
            '\nfor (const r of ATTACK_ROWS) test(`[${r.id}] again`, () => {});\n// ---- lanes'), 'attacks',
            /^dynamic title sites \[\$\{id\},\$\{r\.id\}\] != /);
        redFor(mut1(rowSrc('merged'), 'test(`[${id}] ${title}`', 'test(`${id} ${title}`'), 'merged',
            /^dynamic title sites \[\] != /);
    });
    test('[K9] C8: a bespoke literal id not declared for its file is red (and its declared row is uncovered)', () => {
        const src = mut1(rowSrc('core'), "\n    'C5-env-write': [", "\n    'C5-env-writeX': [");
        redFor(src, 'core', /^literal id C5-env-writeX not declared for /);
        redFor(src, 'core', /^declared id C5-env-write has no row site in /);
        redFor(mut1(rowSrc('premise'), "\n    'LZ-proof-twin': [", "\n    'LZ-proof-buffer2': ["), 'premise',
            /^literal id LZ-proof-buffer2 not declared for /);
        redFor(mut1(rowSrc('merged'), "'R-attacks-xpass', ", "'R-attacks-xpass', 'PC-cap-inner', "), 'merged',
            /^row ids listed twice \[PC-cap-inner\]$/);
    });
    test('[K10] C8: a lane loop of another file, or lanesVerdict of another file, is red', () => {
        redFor(mut1(rowSrc('premise'), 'if (r.lane !== 1) continue;', 'if (r.lane !== 2) continue;'), 'premise',
            /^row\(r\.id\) loops lane 2, not /);
        redFor(mut1(rowSrc('attacks'), 'lanesVerdict(FILE, ', 'lanesVerdict(FILES.core, '), 'attacks',
            /^no last \[lanes\] test holding /);
        redFor(mut1(rowSrc('attacks'), '    assert.ok(v.ok, v.why);\n});\n', '    void v;\n});\n'), 'attacks',
            /^\[lanes\] does not assert lanesVerdict/);
        redFor(mut1(rowSrc('core'), 'H.lanesVerdict(FILE, ran, failed)',
            'H.lanesVerdict(FILE, H.declaredFor(FILE), failed)'), 'core', /^\[lanes\] does not assert lanesVerdict/);
    });
});

// ---- helper self rows (spawn via the helper's capSync) ------------------------------------------------------------
const fakeBin = (dir, name, body) => {
    const p = join(dir, name);
    writeFileSync(p, `#!/bin/bash\n${body}\n`); chmodSync(p, 0o755);
    return p;
};
// ---- C-PPID1SCOPE ledger rows: orphans planted through capSync, SIGKILLed by ledger PID (never by pattern) --------
const ORPHAN = '( exec </dev/null >/dev/null 2>&1; sleep 9 | cat & )';
const shimEnv = (bin) => ({ ...process.env, PATH: `${bin}:${process.env.PATH}` });
// the ledger's raw lines (independent of H.ledgerRows)
const rawLedger = (l) => (existsSync(l) ? readFileSync(l, 'latin1').split('\n').filter((x) => x !== '') : []);
const pausePlant = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// PPID-1 ps rows of the given ledgers' pids whose argv is `cat` / `sleep <n>` (what the shims exec)
function orphanRows(ledgers) {
    const pids = new Set(ledgers.flatMap((l) => rawLedger(l).map((x) => x.split(' ')[0])));
    if (pids.size === 0) return [];
    return H.psRows().filter((f) => pids.has(f[0]) && f[1] === '1' && (f[2] === 'cat' || f[2] === 'sleep'));
}
// plant one `sleep 9 | cat` orphan with the shim bin first on PATH; bounded wait until both pids are logged and ps
// shows them exec'd as PPID-1 `cat` / `sleep 9` -> the 2 ledger pids
function plant(bin, ledger) {
    const r = capSync('/bin/bash', ['-c', ORPHAN], { env: shimEnv(bin), stdio: ['ignore', 'pipe', 'pipe'],
        encoding: 'utf8' }, 30000, 'plant a sleep 9 | cat orphan');
    assert.equal(r.status, 0, `plant rc ${r.status}: ${r.stderr}`);
    const end = Date.now() + 10000;
    for (;;) {
        const pids = rawLedger(ledger).map((x) => x.split(' ')[0]);
        const rows = orphanRows([ledger]).filter((f) => (f[2] === 'cat' && f.length === 3)
            || (f[2] === 'sleep' && f[3] === '9'));
        if (pids.length === 2 && rows.length === 2) return pids;
        assert.ok(Date.now() < end, `orphan not ready in 10 s: ledger [${rawLedger(ledger)}] rows ${rows.length}`);
        pausePlant(100);
    }
}
// SIGKILL by PID every PPID-1 cat / sleep of these ledgers (ESRCH ignored)
function sweep(ledgers) {
    for (const f of orphanRows(ledgers)) {
        const pid = Number(f[0]);
        if (!(Number.isInteger(pid) && pid > 1)) continue;
        try { process.kill(pid, 'SIGKILL'); } catch (e) { if (e.code !== 'ESRCH') throw e; }
    }
}
// the stamped plants (stamp(): pid + known-born-by second) still alive as a cat / sleep after a bounded 5 s wait
function aliveAfterKill(recs) {
    const end = Date.now() + 5000;
    for (;;) {
        const left = plantRows(recs).filter((r) => r.argv0 === 'cat' || r.argv0 === 'sleep').map((r) => r.text);
        if (left.length === 0 || Date.now() > end) return left;
        pausePlant(100);
    }
}
// every plant a census row makes (stub hang nodes, the PC-foreign node, ...), as stamp() records: each row SIGKILLs
// its own by PID in its finally; [H7] asserts none is alive (livePlants). Later rows append here.
const PLANTED = [];
// [PC-own-stub]: the stub's plant (argv = node + the stub's premiseRun args) and its two fired-cap answers
const STUB_PLANT = '( exec </dev/null >/dev/null 2>&1; exec "$0" -e "setTimeout(()=>{},30000)" "$@" ) & echo $!';
const STUB_CHILD = 'PREMISE FAIL [__hang_child]: premise timed out after 2s (child cap)\n'
    + 'PREMISE: [__hang_child] premise timed out after 2s (child cap)';
const STUB_OUTER = 'premise __hang_self timed out after 3000 ms (killed by SIGKILL)';
// [PC-foreign]: PPID 1 at once (the bash parent exits), exec-ed as `<node> -e .. __hang_self <dir>/x` 1 s later
const PCF_PLANT = '( exec </dev/null >/dev/null 2>&1; /bin/sleep 1; exec "$0" -e "setTimeout(()=>{},30000)" '
    + '"$IA_PCF_ARG" "$1/x" ) & echo $!';
const killPids = (pids) => {
    for (const p of pids) {
        const pid = Number(p);
        if (!(Number.isInteger(pid) && pid > 1)) continue;
        try { process.kill(pid, 'SIGKILL'); } catch (e) { if (e.code !== 'ESRCH') throw e; }
    }
};
// G3-LEDGER2 B2b: [NBW-foreign]'s plant, PPID 1 at once, exec-ed as a bare `sleep 37` that no ledger logged
const NBW_PLANT = '( exec </dev/null >/dev/null 2>&1; exec -a sleep /bin/sleep 37 ) & echo $!';
// ia-flake F1: [H7-identity]'s plant, the same shape as a distinct `sleep 43`
const IDN_PLANT = '( exec </dev/null >/dev/null 2>&1; exec -a sleep /bin/sleep 43 ) & echo $!';
const IA_REFUSED = iaRefusal(IA_MAJOR) !== null;
// a private root copy with exactly one anchor replaced (H.inject rc 0, else red)
const rootCopy = (d, name, old, neu) => {
    const dst = join(d, name);
    const inj = H.inject(ROOT, dst, old, neu);
    assert.equal(inj.rc, 0, `${name}: ${inj.why}`);
    return dst;
};
// ia-flake F1: a plant's identity is its pid + a known-born-by second. stamp(pids) takes `by` right after the row
// learns the pids, so every plant started at or before `by`; a process now holding that pid that STARTED after `by`
// is a recycled slot (under npm test the pid space wraps in minutes: [H7] once read another file's M13.sh as a plant).
const stamp = (pids) => {
    const by = Math.floor(Date.now() / 1000);
    return pids.map((pid) => ({ pid, by }));
};
// pure: is a process whose ps lstart reads `lstartText` (local time) the plant born by `by`? An unparsable start is
// NaN and reads alive (fail closed); start <= by + 2 alive; start > by + 2 a recycled pid. The 2 s slack (ia-census
// B1): Linux procps lstart may read up to 1 s late, so a plant born at `by` must not read as recycled.
function plantAlive(lstartText, by) {
    return !(Date.parse(lstartText) / 1000 > by + 2);
}
// ONE ps of the plants' pids -> the alive rows { pid, argv0, text: '<pid> <lstart> <args>' }. ps rc 1 with no output
// = none of the pids exists; any other rc, a bad record or an unparsable line throws (fail closed). ps(list) is the
// seam [H7-closed] feeds fakes through (a capSync result: status, signal, stdout, stderr); default the real ps.
function plantRows(recs, ps = (list) => capSync('ps', ['-o', 'pid=,lstart=,args=', '-p', list],
    { env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }, 30000,
    `ps -o pid=,lstart=,args= -p ${list}`)) {
    if (recs.length === 0) return [];
    for (const r of recs) {
        if (!(/^[1-9][0-9]*$/.test(r.pid) && Number.isInteger(r.by))) {
            throw new TypeError(`plantRows: bad plant record ${JSON.stringify(r)}`);
        }
    }
    const list = recs.map((r) => r.pid).join(',');
    const r = ps(list);
    const out = String(r.stdout);
    if (r.status === 1 && out === '' && String(r.stderr) === '') return [];
    if (r.status !== 0) throw new Error(`ps -p ${list}: rc ${r.status} signal ${r.signal}: ${r.stderr}`);
    const rows = [];
    for (const line of out.split('\n').map((l) => l.trim()).filter((l) => l !== '')) {
        const t = line.split(/\s+/);
        const mine = recs.filter((x) => x.pid === t[0]);
        if (t.length < 6 || mine.length === 0) throw new Error(`ps -p ${list}: unparsable row [${line}]`);
        const lstart = t.slice(1, 6).join(' ');
        if (mine.some((x) => plantAlive(lstart, x.by))) {
            rows.push({ pid: t[0], argv0: t[6], text: [t[0], lstart, ...t.slice(6)].join(' ') });
        }
    }
    return rows;
}
// the plants still alive (`<pid> <lstart> <args>`, any argv) after a bounded wait of `ms` (0 = one look)
function livePlants(recs, ms = 5000) {
    const end = Date.now() + ms;
    for (;;) {
        const left = plantRows(recs).map((r) => r.text);
        if (left.length === 0 || Date.now() >= end) return left;
        pausePlant(100);
    }
}
describe('helper self rows', () => {
    test('[H1] the 16 meta rows pass; a lanesOk mutant in a private copy fails lane-zero-reject[0]', async () => {
        for (const id of H.META_IDS) {
            const r = await H.metaRow(id);
            assert.equal(r.pass, true, `[${id}] ${r.detail}`);
        }
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        try {
            for (const f of ['import-audit-rows.mjs', 'spawn-cap.mjs', 'ia-live.mjs']) {
                cpSync(join(HERE, f), join(d, f));
            }
            cpSync(H.FIX, join(d, 'fixtures', 'import-audit'), { recursive: true });
            const src = readFileSync(join(d, 'import-audit-rows.mjs'), 'utf8');
            const parts = src.split('return a[0] > 0 && a[1] > 0');
            assert.equal(parts.length, 2, 'mutant anchor must match once');
            writeFileSync(join(d, 'import-audit-rows.mjs'), parts.join('return a[1] > 0'));
            const m = pathToFileURL(join(d, 'import-audit-rows.mjs')).href;
            assert.equal((await H.metaRow('lane-zero-reject[0]', m)).pass, false);
            assert.equal((await H.metaRow('lane-zero-reject[1]', m)).pass, true);
        } finally {
            rmSync(d, { recursive: true, force: true });
        }
    });
    test('[H2] IA_TEST_AWK_DIR fails closed unless awk -W version says mawk', () => {
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        try {
            const gnu = join(d, 'gnu'); const mawk = join(d, 'mawk'); const none = join(d, 'none');
            for (const x of [gnu, mawk, none]) mkdirSync(x);
            fakeBin(gnu, 'awk', 'echo "GNU Awk 5.3.0, API 4.0"');
            fakeBin(mawk, 'awk', 'echo "mawk 1.3.4 20240123"');
            const why = (env) => { try { H.awkDir(env); return ''; } catch (e) { return e.message; } };
            assert.match(why({ IA_TEST_AWK_DIR: gnu }), /does not say mawk/);
            assert.match(why({ IA_TEST_AWK_DIR: none }), /no executable awk/);
            assert.match(why({ IA_TEST_AWK_DIR: 'rel/dir' }), /absolute dir/);
            assert.match(why({ IA_TEST_AWK_DIR: '' }), /absolute dir/);
            assert.equal(H.awkDir({ IA_TEST_AWK_DIR: mawk }), mawk);
            assert.equal(H.awkDir({}), null);
        } finally {
            rmSync(d, { recursive: true, force: true });
        }
    });
    test('[H3] a refusal leg goes through G2 iaLive: fake Node 22 refused; a fake v26 claimed as 22 is red', () => {
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        try {
            const real = process.execPath;
            const n22 = fakeBin(d, 'node22', `[ "$1" = --version ] && { echo v22.9.0; exit 0; }; exec '${real}' "$@"`);
            const n26 = fakeBin(d, 'node26', '[ "$1" = --version ] && { echo v26.0.0; exit 0; }; exit 3');
            const t = H.toolRun(ROOT, { args: [join(H.FIX, 'empty.mjs')], node: n22, major: 22 });
            assert.equal(t.refused, true);
            let msg = '';
            try {
                H.toolRun(ROOT, { args: [join(H.FIX, 'empty.mjs')], node: n26, major: 22 });
            } catch (e) { msg = e.message; }
            assert.match(msg, /refusal leg/);
            let tm = '';
            try { H.toolRun(ROOT, { node: 'node' }); } catch (e) { tm = e.message; }
            assert.match(tm, /absolute path/);
        } finally {
            rmSync(d, { recursive: true, force: true });
        }
    });
    test('[H4] premise watchdog: `premise <case> timed out after <ms> ms (killed by SIGKILL)`', () => {
        let msg = '';
        try { H.premiseRun(join(H.FIX, 'pc-hang.mjs'), ['--inner'], { cap: 1500 }); }
        catch (e) { msg = e.message; }
        assert.ok(msg.startsWith('premise --inner timed out after 1500 ms (killed by SIGKILL)\n')
            && msg.includes('\n--- ps (pgid '), msg);
        assert.equal(H.premiseCap({}), 300000);
        assert.equal(H.premiseCap({ IA_PREM_RUNNER_CAP_S: '3' }), 3000);
        assert.throws(() => H.premiseCap({ IA_PREM_RUNNER_CAP_S: '03' }), /not a positive integer/);
    });
    test('[H5] inject: exactly one match or rc 3; a syntax break is rc 4', () => {
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        try {
            const s = join(d, 's.sh'); const o = join(d, 'o.sh');
            writeFileSync(s, 'a=1\nb=2\nb=2\n');
            assert.equal(H.inject(s, o, 'a=1', 'a=3').rc, 0);
            assert.equal(readFileSync(o, 'utf8'), 'a=3\nb=2\nb=2\n');
            assert.equal(H.inject(s, o, 'b=2', 'b=3').rc, 3);
            assert.equal(H.inject(s, o, 'zz', 'b=3').rc, 3);
            assert.equal(H.inject(s, o, 'a=1', 'if then').rc, 4);
        } finally {
            rmSync(d, { recursive: true, force: true });
        }
    });
    test('[H6] IA_ROW: unset runs every row; lanesVerdict demands executed == declared, 0 FAIL', async () => {
        assert.equal(H.iaRowCheck(), null);
        assert.equal(H.iaWant('anything'), true);
        const ids = H.declaredFor(H.FILES.attacks);
        assert.equal(H.lanesVerdict(H.FILES.attacks, ids, []).ok, true);
        assert.equal(H.lanesVerdict(H.FILES.attacks, ids.slice(1), []).ok, false);
        assert.equal(H.lanesVerdict(H.FILES.attacks, ids, [ids[0]]).ok, false);
        // an AU-* id is declared (auIds = the awk-unit file's own row() calls) and wants 0 rows here
        const au = [...readFileSync(join(HERE, 'import-audit-awk-units.test.mjs'), 'utf8')
            .matchAll(/^row\('(AU-[^']+)'/gm)].map((x) => x[1]);
        assert.deepEqual(H.auIds(), au);
        const saved = process.env.IA_ROW;
        const load = (v, q) => {
            process.env.IA_ROW = v;
            return import(`${pathToFileURL(join(HERE, 'import-audit-rows.mjs')).href}?${q}`);
        };
        try {
            for (const [v, q] of [['no-such-row', 'h6'], ['AU-nosuch', 'h6no']]) {
                const m = await load(v, q);
                assert.throws(() => m.iaRowCheck(), /no row file declares/);
                assert.equal(m.lanesVerdict(m.FILES.core, [], []).ok, false);
            }
            const a = await load(au[0], 'h6au');
            assert.equal(a.iaRowCheck(), au[0]);
            assert.equal(a.lanesVerdict(a.FILES.core, [], []).ok, true);
        } finally {
            if (saved === undefined) delete process.env.IA_ROW;
            else process.env.IA_ROW = saved;
        }
    });
    test('[H8] matchers: ereAll per-line RegExp, verifyOutput rc, recsOf whole line', () => {
        assert.equal(H.ereAll('  G added foo x10', '^  G added foo x1$'), false);
        assert.equal(H.ereAll('a\nb', '^b$'), true);
        assert.equal(H.ereAll('aXb', 'a\\.b'), false);
        assert.equal(H.ereAll('a\nb', 'a;;^c$'), false);
        const bl = '  baseline snapshot: globals=143 protos=1034 statics=600 resources=2 (REPORTED)';
        assert.equal(H.verifyOutput(1, 0, `${bl}\nVERDICT CLEAN`, 'CLEAN', ['']), false);
        assert.equal(H.verifyOutput(0, 0, `${bl}\nVERDICT CLEAN`, 'CLEAN', ['']), true);
        assert.equal(H.recsOf('  G added foo x1 tail\n  H Timeout x1'), 'H Timeout x1');
    });
    test('[SCOPE-own] a shim-logged `sleep 9 | cat` orphan: ppid1Mine(L) 1 (sleep 9 is not `sleep 5`), then 0 alive',
        () => {
            for (const bad of [undefined, 'rel/ledger']) {
                let tm = '';
                try { H.ppid1Mine(bad); } catch (e) { tm = `${e.name}: ${e.message}`; }
                assert.match(tm, /^TypeError: /,
                    `ppid1Mine(${bad}) must throw: the ledger is required (no host-wide count)`);
            }
            const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
            const ledgers = [];
            try {
                assert.throws(() => H.pidShim(join(d, "q'x"), process.env.PATH), TypeError);
                assert.throws(() => H.pidShim('rel/x', process.env.PATH), TypeError);
                const s = H.pidShim(join(d, 'L'), process.env.PATH);
                ledgers.push(s.ledger);
                assert.equal(H.ppid1Mine(s.ledger), 0, 'a missing ledger file counts as empty');
                const pids = plant(s.bin, s.ledger);
                const recs = stamp(pids);
                assert.equal(H.ppid1Mine(s.ledger), 1, `ledger [${rawLedger(s.ledger)}]: want the cat only`);
                assert.deepEqual(H.ledgerRows(s.ledger).map((x) => x.name).sort(), ['cat', 'sleep']);
                sweep(ledgers);
                assert.deepEqual(aliveAfterKill(recs), [], 'ledger pids alive after the kill by PID');
            } finally {
                sweep(ledgers);
                rmSync(d, { recursive: true, force: true });
            }
        });
    test('[SCOPE-foreign] an orphan logged in L2 only: ppid1Mine(L1) 0, ppid1Mine(L2) 1', () => {
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        const ledgers = [];
        try {
            const s1 = H.pidShim(join(d, 'L1'), process.env.PATH);
            const s2 = H.pidShim(join(d, 'L2'), process.env.PATH);
            ledgers.push(s1.ledger, s2.ledger);
            // L1 is not empty: one shim `cat` that exited (not an orphan)
            const r = capSync('/bin/bash', ['-c', 'cat </dev/null'], { env: shimEnv(s1.bin),
                stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }, 30000, 'shim cat </dev/null');
            assert.equal(r.status, 0, `shim cat rc ${r.status}: ${r.stderr}`);
            assert.equal(rawLedger(s1.ledger).length, 1, `L1 [${rawLedger(s1.ledger)}]`);
            plant(s2.bin, s2.ledger);
            assert.equal(H.ppid1Mine(s1.ledger), 0,
                'a foreign orphan (logged in L2 only) counted in L1: host-wide count');
            assert.equal(H.ppid1Mine(s2.ledger), 1, `L2 [${rawLedger(s2.ledger)}]`);
        } finally {
            sweep(ledgers);
            rmSync(d, { recursive: true, force: true });
        }
    });
    test('[SCOPE-vacuous] C1 on a root copy with PATH=/usr/bin:/bin after RUN_RC=0: fail, ledger_cats=0', () => {
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        try {
            const dst = join(d, 'path-reset.sh');
            const inj = H.inject(ROOT, dst, 'RUN_RC=0\nRUN_TIMED_OUT=0',
                'RUN_RC=0\nPATH=/usr/bin:/bin\nRUN_TIMED_OUT=0');
            assert.equal(inj.rc, 0, inj.why);
            const b = H.bespokeRow(dst, 'C1-detached-inherit');
            if (iaRefusal(IA_MAJOR) !== null) {
                assert.equal(b.res, 'refused', b.reading);
                return;
            }
            assert.ok(b.res === 'fail' && b.reading.includes(' ledger_cats=0 '),
                `want res fail with ledger_cats=0 (the shim was bypassed), got res=${b.res} reading=${b.reading}`);
        } finally {
            rmSync(d, { recursive: true, force: true });
        }
    });
    // A7: a stub premise module (FIX = H.FIX, premiseRun only) plants one PPID-1 node naming its args (so the row's
    // workDir), then answers like a fired cap (both child-cap texts rc 1 / the C-PREMCAP throw): each PC row must read
    // exactly its leftover detail. Stub pids -> PLANTED, SIGKILLed by PID below.
    test('[PC-own-stub] a PPID-1 hang node naming the row workDir fails PC-cap-inner / -outer by name', async () => {
        for (const bad of [[''], ['rel'], []]) {
            assert.throws(() => H.ppid1Hang(bad), TypeError, `ppid1Hang(${JSON.stringify(bad)}) must throw`);
        }
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        const pidFile = join(d, 'stub.pids');
        const pids = [];
        const recs = [];
        try {
            const url = (f) => JSON.stringify(pathToFileURL(join(HERE, f)).href);
            const stub = join(d, 'stub.mjs');
            writeFileSync(stub, ["import { appendFileSync } from 'node:fs';",
                `import { capSync } from ${url('spawn-cap.mjs')};`,
                `export { FIX } from ${url('import-audit-rows.mjs')};`,
                `const PLANT = ${JSON.stringify(STUB_PLANT)};`,
                'export function premiseRun(script, args) {',
                "    const r = capSync('/bin/bash', ['-c', PLANT, process.execPath, ...args],",
                "        { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }, 30000, 'stub: plant a hang node');",
                `    appendFileSync(${JSON.stringify(pidFile)}, String(r.stdout).trim() + '\\n');`,
                "    if (r.status !== 0) throw new Error('stub plant rc ' + r.status + ': ' + r.stderr);",
                `    if (args[0] === '__hang_child') return { rc: 1, out: ${JSON.stringify(STUB_CHILD)} };`,
                `    throw new Error(${JSON.stringify(STUB_OUTER)});`, '}', ''].join('\n'));
            for (const id of ['PC-cap-inner', 'PC-cap-outer']) {
                const r = await H.teethRow(id, pathToFileURL(stub).href, { root: ROOT });
                const got = rawLedger(pidFile).filter((p) => !pids.includes(p));
                pids.push(...got);
                const st = stamp(got);
                recs.push(...st);
                PLANTED.push(...st);
                assert.equal(got.length, 2, `[${id}] stub pids [${got}]: want one plant per case`);
                assert.deepEqual(r, { pass: false, detail: `${id} left a PPID-1 hang node` }, `[${id}]`);
                killPids(got);
            }
        } finally {
            killPids(rawLedger(pidFile));
            rmSync(d, { recursive: true, force: true });
        }
        assert.deepEqual(livePlants(recs), [], 'stub pids alive after the kill by PID');
    });
    // A6: a foreign PPID-1 node `<node> -e .. __hang_self <sibling dir>/x` exec-ed 1 s into PC-cap-outer is not the
    // row's leftover. The __hang_self token reaches argv only at that exec (an env var), so a pre-B1 `before` count
    // taken at the row's start cannot absorb it (838848d reads `PC-cap-outer left a PPID-1 hang node`).
    test('[PC-foreign] a foreign PPID-1 __hang_self node outside the workDir leaves PC-cap-outer green', async () => {
        const sib = mkdtempSync(join(tmpdir(), 'ia-census-'));
        let pid = '';
        let recs = [];
        try {
            const r = capSync('/bin/bash', ['-c', PCF_PLANT, process.execPath, sib], { env: { ...process.env,
                IA_PCF_ARG: '__hang_self' }, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }, 30000,
            'plant a foreign __hang_self node exec-ed 1 s later');
            assert.equal(r.status, 0, `plant rc ${r.status}: ${r.stderr}`);
            pid = String(r.stdout).trim();
            assert.match(pid, /^[1-9][0-9]*$/);
            recs = stamp([pid]);
            PLANTED.push(...recs);
            const t = await H.teethRow('PC-cap-outer');
            const row = H.psRows().find((f) => f[0] === pid);
            const a = row === undefined ? '' : row.slice(2).join(' ');
            assert.deepEqual(t, { pass: true,
                detail: 'the outer cap fired in both premise scripts; 0 PPID-1 leftovers' });
            assert.ok(row !== undefined && row[1] === '1' && a.includes(`__hang_self ${sib}/x`),
                `non-vacuity: the plant ${pid} is no live PPID-1 __hang_self row at the row's end: [${row}]`);
        } finally {
            killPids([pid]);
            rmSync(sib, { recursive: true, force: true });
        }
        assert.deepEqual(livePlants(recs), [], 'the foreign plant alive after the kill by PID');
    });
    // D-A1: the canary itself made to hold fd 1 (detached-inherit appended by the absolute /bin/cat, so no ledger
    // line): C1 must fail on the canary, never pass on its NO-VERDICT text (838848d passes it)
    test('[C1-canary-held] a canary that holds fd 1 fails C1 with `protector liveness canary failed`', () => {
        assert.ok(!H.FIX.includes("'"), `FIX holds a ': ${H.FIX}`);
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        try {
            const old = 'printf \'Object.defineProperty(Array, Symbol.species, { configurable: true, get() { return '
                + 'Array; } });\\n\' > "$TMP_DIR/canary.mjs"\n';
            const neu = `${old}/bin/cat '${join(H.FIX, 'detached-inherit.mjs')}' >> "$TMP_DIR/canary.mjs"\n`;
            const dst = join(d, 'canary-held.sh');
            const inj = H.inject(ROOT, dst, old, neu);
            assert.equal(inj.rc, 0, inj.why);
            const b = H.bespokeRow(dst, 'C1-detached-inherit');
            if (iaRefusal(IA_MAJOR) !== null) {
                assert.equal(b.res, 'refused', b.reading);
                return;
            }
            assert.ok(b.res === 'fail' && b.reading.includes('protector liveness canary failed'),
                `want res fail on the canary, got res=${b.res} reading=${b.reading}`);
        } finally {
            rmSync(d, { recursive: true, force: true });
        }
    });
    // D-A5 (D-A3 / D-A4 teeth, no root): a gated sleep that never sees its 2 cats gives up after 3 polls and still
    // execs (rc 0); a gated cat reads the ledger by redirection only, so its stdin reaches the real cat whole
    test('[GATE-shim] pidShim gate 3: the give-up path still execs; a gated cat passes its stdin through', () => {
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        try {
            const s = H.pidShim(join(d, 'G'), process.env.PATH, { gate: 3 });
            const t0 = Date.now();
            const r1 = capSync(join(s.bin, 'sleep'), ['0'], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'latin1' },
                30000, 'gated shim sleep 0');
            const el = Date.now() - t0;
            const l1 = rawLedger(s.ledger);
            assert.equal(r1.status, 0, `(i) the give-up path did not exec: rc ${r1.status} ${r1.stderr}`);
            assert.ok(l1.length === 1 && /^[1-9][0-9]* sleep$/.test(l1[0]), `(i) ledger [${l1}]`);
            assert.ok(el >= 300, `(i) elapsed ${el} ms < 300: the 3 polls did not run`);
            // D-A3: the give-up path must exec the REAL binary (an `exit 0` there reads like `sleep 0`): a gated cat
            // on a fresh ledger (no sleep line) gives up after 3 polls and must still pass its stdin through
            const g0 = H.pidShim(join(d, 'G0'), process.env.PATH, { gate: 3 });
            const r0 = capSync(join(g0.bin, 'cat'), [], { input: 'give-up\n', encoding: 'latin1' }, 30000,
                'gated shim cat, give-up path');
            assert.ok(r0.status === 0 && r0.stdout === 'give-up\n',
                `(i) the give-up path did not exec the real cat: rc ${r0.status} [${r0.stdout}]`);
            const input = Array.from({ length: 2000 }, (_, k) => `line ${k} known text`).join('\n') + '\n';
            const r2 = capSync(join(s.bin, 'cat'), [], { input, encoding: 'latin1' }, 30000, 'gated shim cat');
            const l2 = rawLedger(s.ledger);
            assert.equal(r2.status, 0, `(ii) rc ${r2.status} ${r2.stderr}`);
            assert.ok(r2.stdout === input, `(ii) stdout ${r2.stdout.length} B != the ${input.length} B input`);
            assert.ok(l2.length === 2 && / sleep$/.test(l2[0]) && /^[1-9][0-9]* cat$/.test(l2[1]),
                `(ii) ledger [${l2}]`);
            // an inherited gate is no option: only an own `gate` writes the wait loop
            const p = H.pidShim(join(d, 'P'), process.env.PATH, Object.create({ gate: 3 }));
            const waits = (x) => readFileSync(join(x.bin, 'sleep'), 'latin1').includes('ia_n=');
            assert.deepEqual([waits(p), waits(s)], [false, true], 'wait loop: inherited gate / own gate');
        } finally {
            rmSync(d, { recursive: true, force: true });
        }
    });
    // A3: a root copy whose every run_one_audit (canary + 2 runs) orphans one PATH `sleep "$TIMEOUT"` (a shim pid, so
    // the row's own ledger logs it): watchdogRow must read it as left over, and its finally must SIGKILL it (PPID 1)
    test('[NBW-own] a root that orphans its own watchdog `sleep 37`: fail sleep_left>=1, every plant dead', () => {
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        const pf = join(d, 'nbw.pids');
        try {
            assert.ok(!pf.includes("'"), `a ' in ${pf}`);
            // own37 on planted ps rows: 101 exec-ed, 102 still the shim; a cat pid, an unlogged pid, 38, another bin no
            const led = join(d, 'own37.ledger');
            writeFileSync(led, '101 sleep\n102 sleep\n103 cat\n');
            const sh = (pid, bin, t) => [pid, '1', '/bin/bash', join(bin, 'sleep'), t];
            const ps = [['101', '1', 'sleep', '37'], sh('102', '/x/bin', '37'), sh('103', '/x/bin', '37'),
                sh('104', '/x/bin', '37'), sh('102', '/x/bin', '38'), sh('102', '/y/bin', '37')];
            assert.deepEqual(H.own37(led, '/x/bin', ps), ps.slice(0, 2), 'own37 on the planted rows');
            const rm = '  rm -f "$p1" "$p3"\n';
            const dst = rootCopy(d, 'nbw-own.sh', rm,
                `${rm}  ( exec </dev/null >/dev/null 2>&1; sleep "$TIMEOUT" & echo $! >> '${pf}' )\n`);
            const b = H.watchdogRow(dst);
            const pids = rawLedger(pf);
            const recs = stamp(pids);
            PLANTED.push(...recs);
            if (IA_REFUSED) {
                assert.equal(b.res, 'refused', b.reading);
                return;
            }
            assert.ok(b.res === 'fail' && /sleep_left=[1-9]/.test(b.reading),
                `want res fail with sleep_left>=1 (own orphans), got res=${b.res} reading=${b.reading}`);
            assert.equal(pids.length, 3, `nbw.pids [${pids}]: want one plant per run_one_audit (canary + 2 runs)`);
            assert.deepEqual(livePlants(recs), [], 'nbw.pids alive after watchdogRow returned (its PPID-1 kill)');
        } finally {
            killPids(rawLedger(pf));
            rmSync(d, { recursive: true, force: true });
        }
    });
    // A2: a foreign PPID-1 `sleep 37` that no ledger logged is not the row's leftover (the 838848d probes-core NB body
    // counted it host-wide: sleep_left=1); non-vacuity: the plant is still a live PPID-1 `sleep 37` afterwards
    test('[NBW-foreign] a foreign PPID-1 `sleep 37` leaves watchdogRow(ROOT) green and stays alive', () => {
        let pid = '';
        let recs = [];
        const isPlant = () => {
            const f = H.psRows().find((g) => g[0] === pid);
            return f !== undefined && f.length === 4 && f[1] === '1' && f[2] === 'sleep' && f[3] === '37';
        };
        try {
            const r = capSync('/bin/bash', ['-c', NBW_PLANT], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' },
                30000, 'plant a foreign PPID-1 sleep 37');
            assert.equal(r.status, 0, `plant rc ${r.status}: ${r.stderr}`);
            pid = String(r.stdout).trim();
            assert.match(pid, /^[1-9][0-9]*$/);
            recs = stamp([pid]);
            PLANTED.push(...recs);
            const end = Date.now() + 10000;
            while (!isPlant()) {
                assert.ok(Date.now() < end, `the plant ${pid} is no PPID-1 \`sleep 37\` within 10 s`);
                pausePlant(100);
            }
            const b = H.watchdogRow(ROOT);
            if (IA_REFUSED) assert.equal(b.res, 'refused', b.reading);
            else assert.ok(b.res === 'pass', `want res pass (a foreign sleep), got res=${b.res} reading=${b.reading}`);
            assert.ok(isPlant(), `non-vacuity: the plant ${pid} is no live PPID-1 \`sleep 37\` after watchdogRow`);
        } finally {
            killPids([pid]);
        }
        assert.deepEqual(livePlants(recs), [], 'the foreign plant alive after the kill by PID');
    });
    // A4: the [SCOPE-vacuous] PATH-reset copy bypasses the shims, so the own ledger logs no sleep: fail closed
    test('[NBW-vacuous] watchdogRow on the PATH-reset root copy: fail, ledger_sleeps=0', () => {
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        try {
            const dst = rootCopy(d, 'path-reset.sh', 'RUN_RC=0\nRUN_TIMED_OUT=0',
                'RUN_RC=0\nPATH=/usr/bin:/bin\nRUN_TIMED_OUT=0');
            const b = H.watchdogRow(dst);
            if (IA_REFUSED) {
                assert.equal(b.res, 'refused', b.reading);
                return;
            }
            assert.ok(b.res === 'fail' && b.reading.includes(' ledger_sleeps=0 '),
                `want res fail with ledger_sleeps=0 (the shim was bypassed), got res=${b.res} reading=${b.reading}`);
        } finally {
            rmSync(d, { recursive: true, force: true });
        }
    });
    // A5: the watchdog's sleep logs 3 s late; the cat-side gate holds the drain cats until it has, so the run cannot
    // end (and kill its watchdog) before the ledger holds a sleep line
    // the watchdog sleep line of the root (C-ROOTSLEEP RS-2: a failing sleep records its rc)
    const WDOG_LINE = '    sleep "$TIMEOUT" || printf \'%s\\n\' "$?" > "$wfail" || true\n';
    test('[NBW-delay] watchdog sleep 3 s late: watchdogRow passes (the cat-side gate waits for it)', () => {
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        try {
            const dst = rootCopy(d, 'nbw-delay.sh', WDOG_LINE, `    /bin/sleep 3; ${WDOG_LINE.trimStart()}`);
            const b = H.watchdogRow(dst);
            if (IA_REFUSED) assert.equal(b.res, 'refused', b.reading);
            else assert.ok(b.res === 'pass', `want res pass, got res=${b.res} reading=${b.reading}`);
        } finally {
            rmSync(d, { recursive: true, force: true });
        }
    });
    // A1 / D-A6: drain cats that exec 3 s late; the sleep-side gate holds the canary watchdog until both canary cats
    // logged. (a) both cats late (838848d: canary 137/137, ledger_cats=0); (b) only the fd-3 cat late (a sleep
    // threshold of 1 lets the canary watchdog start after the fd-1 cat: `drain cat exit 0/137`, red by D-A1). Both
    // cases run.
    test('[GATE-delay] drain cats 3 s late: C1 passes with (a) both cats late and (b) the fd-3 cat late', () => {
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        try {
            const cats = '  cat < "$p1" > "$raw/run.$k.out" &\n  c1pid=$!\n  cat < "$p3" > "$raw/run.$k.fd3" &';
            const dl = '{ /bin/sleep 3; exec cat; }';
            const cases = [['a', cats, cats.split('cat <').join(`${dl} <`)],
                ['b', '  cat < "$p3" > "$raw/run.$k.fd3" &', `  ${dl} < "$p3" > "$raw/run.$k.fd3" &`]];
            const bad = [];
            for (const [k, old, neu] of cases) {
                const b = H.bespokeRow(rootCopy(d, `gate-delay-${k}.sh`, old, neu), 'C1-detached-inherit');
                if (b.res !== (IA_REFUSED ? 'refused' : 'pass')) bad.push(`(${k}) res=${b.res} reading=${b.reading}`);
            }
            assert.deepEqual(bad, [], `want ${IA_REFUSED ? 'refused' : 'pass'} in both cases`);
        } finally {
            rmSync(d, { recursive: true, force: true });
        }
    });
    // A10: an outer, ungated census shim first on PATH is what pidShim inside watchdogRow takes as the real cat /
    // sleep (gate polls exec through it too), so every pid the row's own ledger logs that reached its exec is logged
    // again here under the same pid (an independent copy of the own ledger); after each of 3 runs none of those pids
    // is alive. ia-census A2: the own (inner) ledger is read from its ledgerTo copy too, because a fast audit kills the
    // watchdog group after its gated sleep shim logged but before it exec-ed, leaving no outer sleep line.
    // Per run: the inner copy holds a sleep and a cat line, the outer ledger a cat line, every outer cat pid is an
    // inner cat pid, and no inner or outer pid is alive. Control first: a live pid (this process) in the inner lines
    // reads as left over (the check takes the union, not the outer pids only).
    const nbwPid = (x) => x.split(' ')[0];
    const nbwLeft = (inner, outer, ms = 5000) => livePlants(stamp([...new Set([...inner, ...outer].map(nbwPid))]), ms);
    // the per-run ledger checks of [NBW-retention] (its controls: a live inner pid, a live outer-only pid)
    const nbwRun = (k, li, lo, ms) => {
        assert.ok(li.some((x) => / sleep$/.test(x)) && li.some((x) => / cat$/.test(x)),
            `run ${k}: the inner ledger copy holds no sleep / cat line [${li}] (vacuous)`);
        assert.ok(lo.some((x) => / cat$/.test(x)),
            `run ${k}: the outer ledger saw no cat line [${lo}] (vacuous)`);
        const innerCats = new Set(li.filter((x) => / cat$/.test(x)).map(nbwPid));
        const stray = lo.filter((x) => / cat$/.test(x)).map(nbwPid).filter((p) => !innerCats.has(p));
        assert.deepEqual(stray, [], `run ${k}: outer cat pids not in the inner copy [${li}]`);
        assert.deepEqual(nbwLeft(li, lo, ms), [], `run ${k}: own ledger pids alive`);
    };
    test('[NBW-retention] three watchdogRow(ROOT) runs each leave 0 own ledger pids alive', () => {
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        const sv = process.env.PATH;
        const ledgers = [];
        try {
            const ctl = nbwLeft([`${process.pid} sleep`], [], 0);
            assert.ok(ctl.length === 1 && ctl[0].startsWith(`${process.pid} `),
                `control: a live pid in the inner lines must read as left over, got [${ctl}]`);
            const dead = String(capSync('/bin/bash', ['-c', 'echo $$'], { encoding: 'utf8' }, 30000, 'a pid that ends')
                .stdout).trim();
            assert.match(dead, /^[1-9][0-9]*$/);
            assert.throws(() => nbwRun(0, [`${process.pid} sleep`, `${dead} cat`], [`${dead} cat`], 0),
                /own ledger pids alive/);
            assert.throws(() => nbwRun(0, [`${dead} sleep`, `${dead} cat`], [`${dead} cat`, `${process.pid} sleep`], 0),
                /own ledger pids alive/);
            for (const v of ['rel/ledger', 7, null, undefined]) {
                assert.throws(() => H.watchdogRow(ROOT, { ledgerTo: v }),
                    { name: 'TypeError', message: `watchdogRow: ledgerTo must be an absolute path: ${String(v)}` });
            }
            assert.throws(() => H.watchdogRow(ROOT, { ledger: '/x' }),
                { name: 'TypeError', message: 'watchdogRow: unknown option ledger (node, major, ledgerTo)' });
            // ia-fill C: an existing ledgerTo (a file, a dangling link) is refused and left as it was
            const stale = join(d, 'stale');
            const dang = join(d, 'dangling');
            writeFileSync(stale, 'old\n');
            symlinkSync(join(d, 'nowhere'), dang);
            for (const v of [stale, dang]) {
                assert.throws(() => H.watchdogRow(ROOT, { ledgerTo: v }),
                    { name: 'TypeError', message: `watchdogRow: ledgerTo already exists: ${v}` });
            }
            assert.deepEqual([readFileSync(stale, 'utf8'), existsSync(join(d, 'nowhere'))], ['old\n', false]);
            assert.equal(typeof sv, 'string', 'PATH is unset');
            for (let k = 1; k <= 3; k++) {
                const o = H.pidShim(join(d, `O${k}`), sv);
                const inner = join(d, `I${k}`);
                ledgers.push(o.ledger, inner);
                let b;
                process.env.PATH = `${o.bin}:${sv}`;
                try { b = H.watchdogRow(ROOT, { ledgerTo: inner }); } finally { process.env.PATH = sv; }
                if (IA_REFUSED) {
                    assert.equal(b.res, 'refused', b.reading);
                    continue;
                }
                assert.ok(existsSync(inner), `run ${k}: no inner ledger copy at ${inner} (vacuous)`);
                const li = rawLedger(inner);
                const lo = rawLedger(o.ledger);
                nbwRun(k, li, lo);
                assert.ok(b.res === 'pass', `run ${k}: want res pass, got res=${b.res} reading=${b.reading}`);
            }
        } finally {
            process.env.PATH = sv;
            sweep(ledgers);
            rmSync(d, { recursive: true, force: true });
        }
    });
    // G3-TEETH (DELTA-B3 R1-5): TEETH_IDS in ia-mutants-lib TEETH_KILLERS order; the 7 rows pass on the live helper and
    // no pass detail holds a MAP token; the R1-3 meta details say `accepted` only on a fail. A planted copy (helper +
    // spawn-cap + ia-live, fixtures linked) with lanesOk -> true, the statics floor dropped and checkNode's isAbsolute
    // dropped (M_refuse) fails the 7 R1-3 meta rows and NB-runner-no-node by their tokens.
    test('[H9] teethRow: the 7 teeth rows pass on the live helper; a planted copy fails them by token', async () => {
        assert.deepEqual([...H.TEETH_IDS], ['NB-runner-no-node', 'merged-premise-teeth', 'pty-unavailable-fails',
            'pty-not-in-effect-fails', 'premise-broken-control', 'PC-cap-inner', 'PC-cap-outer']);
        assert.ok(Object.isFrozen(H.TEETH_IDS));
        // the tokens are runner.tsv's own, one per mutant whose killing row is a teeth row
        const teethTokens = (text) => {
            const rows = parseTable(text);
            return H.TEETH_IDS.flatMap((id) => {
                const t = rows.filter((r) => r.row === id).map((r) => r.token);
                if (t.length === 0) throw new Error(`runner.tsv: no token for [${id}]`);
                return t;
            });
        };
        const tsv = readFileSync(join(HERE, 'fixtures', 'ia-mutants', 'runner.tsv'), 'latin1');
        const tokens = teethTokens(tsv);
        assert.equal(tokens.length, 9);
        const nbTok = parseTable(tsv).find((r) => r.row === 'NB-runner-no-node').token;
        assert.throws(() => teethTokens(''), { message: 'runner.tsv: no token for [NB-runner-no-node]' });
        assert.throws(() => teethTokens('x'), { message: 'parseTable: line 1: 1 columns, want 6' });
        const env0 = [process.env.IA_PREM_RUNNER_CAP_S, process.env.TMPDIR];
        for (const id of H.TEETH_IDS) {
            assert.ok(!H.META_IDS.includes(id), `${id} is a META_IDS id`);
            const r = await H.teethRow(id);
            // per row too: a leaked TMPDIR breaks the next row's workDir() first (ENOENT, a wrong-reason red)
            assert.deepEqual([process.env.IA_PREM_RUNNER_CAP_S, process.env.TMPDIR], env0,
                `[${id}] a teeth row leaked env`);
            assert.equal(r.pass, true, `[${id}] ${r.detail}`);
            assert.equal(typeof r.detail, 'string');
            assert.deepEqual(tokens.filter((t) => r.detail.includes(t)), [], `[${id}] pass detail ${r.detail}`);
        }
        assert.deepEqual([process.env.IA_PREM_RUNNER_CAP_S, process.env.TMPDIR], env0, 'a teeth row leaked env');
        const r13 = ['lane-zero-reject[0]', 'lane-zero-reject[1]', 'lane-zero-reject[2]', 'lane-zero-reject[3]',
            'lane-zero-reject[4]', 'lane-fail-reject', 'statics-floor-reject'];
        for (const id of r13) {
            const r = await H.metaRow(id);
            assert.ok(r.pass === true && !r.detail.includes('accepted'), `[${id}] ${JSON.stringify(r)}`);
        }
        const d = mkdtempSync(join(tmpdir(), 'ia-census-'));
        try {
            for (const f of ['import-audit-rows.mjs', 'spawn-cap.mjs', 'ia-live.mjs']) {
                cpSync(join(HERE, f), join(d, f));
            }
            mkdirSync(join(d, 'fixtures'));
            symlinkSync(H.FIX, join(d, 'fixtures', 'import-audit'));
            let src = readFileSync(join(d, 'import-audit-rows.mjs'), 'utf8');
            src = mut1(src, 'return a[0] > 0 && a[1] > 0 && a[2] > 0 && a[3] > 0 && a[4] > 0 && a[5] === 0;',
                'return true;');
            src = mut1(src, ' && s >= floor))', '))');
            src = mut1(src, "typeof node !== 'string' || !isAbsolute(node)", "typeof node !== 'string'");
            writeFileSync(join(d, 'import-audit-rows.mjs'), src);
            const m = pathToFileURL(join(d, 'import-audit-rows.mjs')).href;
            for (let k = 0; k < 5; k++) {
                assert.deepEqual(await H.metaRow(`lane-zero-reject[${k}]`, m),
                    { pass: false, detail: `final accounting accepted lane${k}=0` });
            }
            assert.deepEqual(await H.metaRow('lane-fail-reject', m),
                { pass: false, detail: 'final accounting accepted FAIL=1' });
            assert.deepEqual(await H.metaRow('statics-floor-reject', m),
                { pass: false, detail: 'verify_output accepted statics=0' });
            const nb = await H.teethRow('NB-runner-no-node', m);
            assert.ok(nb.pass === false && nb.detail.includes(nbTok), JSON.stringify(nb));
        } finally {
            rmSync(d, { recursive: true, force: true });
        }
        await assert.rejects(H.teethRow('no-such-teeth'), { message: 'teethRow: [no-such-teeth] is not one of the 7 '
            + 'teeth rows' });
        await assert.rejects(H.teethRow('PC-cap-inner', undefined, { cap: 1 }),
            { name: 'TypeError', message: 'teethRow: unknown option cap (root)' });
        await assert.rejects(H.teethRow('pty-unavailable-fails', undefined, { root:
            '/nonexistent/ia/import-audit.sh' }), { message: 'teethRow: no root at /nonexistent/ia/import-audit.sh' });
    });
    // ia-census C3: plantRows' fail-closed branches through its ps seam (fake capSync results, spawns nothing): a bad
    // record throws a TypeError before any ps; ps rc 1 with stderr or stdout, rc 2, a signal, a row of < 6 fields and a
    // row of a pid not asked for each throw. Controls: rc 1 with no output = none alive; the ctime row reads alive at
    // its own second and recycled 1 h earlier.
    test('[H7-closed] plantRows fails closed on bad records and every ps answer but rc 0 / quiet rc 1', () => {
        const calls = [];
        const fake = (status, stdout, stderr = '', signal = null) => (list) => {
            calls.push(list);
            return { status, signal, stdout, stderr };
        };
        const ct = 'Thu Dec  3 03:05:06 2026';
        const cs = Date.parse(ct) / 1000;
        assert.ok(Number.isInteger(cs), `ctime shape [${ct}] unparsable: ${cs}`);
        const rec = { pid: '4242', by: cs };
        const row = `4242 ${ct} sleep 43\n`;
        for (const bad of [{ pid: '0', by: cs }, { pid: '12a', by: cs }, { pid: '4242', by: 1.5 }, { pid: '4242' }]) {
            assert.throws(() => plantRows([bad], fake(0, row)),
                { name: 'TypeError', message: /^plantRows: bad plant / }, JSON.stringify(bad));
        }
        assert.deepEqual(calls, [], 'a bad record reached ps');
        const thrown = [
            ['rc 1 + stderr', fake(1, '', 'ps: boom\n'), /^ps -p 4242: rc 1 signal null: ps: boom/],
            ['rc 1 + stdout', fake(1, row), /^ps -p 4242: rc 1 signal null: $/],
            ['rc 2', fake(2, '', ''), /^ps -p 4242: rc 2 signal null: $/],
            ['SIGKILL', fake(null, '', '', 'SIGKILL'), /^ps -p 4242: rc null signal SIGKILL: $/],
            ['5 fields', fake(0, '4242 Thu Dec  3 03:05:06\n'),
                /^ps -p 4242: unparsable row \[4242 Thu Dec {2}3 03:05:06\]$/],
            ['pid not asked', fake(0, `4343 ${ct} sleep 43\n`), /^ps -p 4242: unparsable row \[4343 /],
        ];
        const bad = [];
        for (const [what, ps, rx] of thrown) {
            let got = 'no throw';
            try { got = `returned ${JSON.stringify(plantRows([rec], ps))}`; } catch (e) { got = e.message; }
            if (!rx.test(got)) bad.push(`${what}: ${got}`);
        }
        assert.deepEqual(bad, [], 'each ps answer must throw its own message');
        assert.deepEqual(plantRows([rec], fake(1, '', '')), [], 'rc 1 with no output = none alive');
        assert.deepEqual(plantRows([rec], fake(0, row)),
            [{ pid: '4242', argv0: 'sleep', text: '4242 Thu Dec 3 03:05:06 2026 sleep 43' }], 'the ctime row, alive');
        assert.deepEqual(plantRows([{ pid: '4242', by: cs - 3600 }], fake(0, row)), [],
            'started 1 h after by: recycled');
        assert.deepEqual(calls, Array(9).fill('4242'), 'one ps per call, of the record pid');
        assert.deepEqual(plantRows([], fake(2, '')), [], 'no records: no ps');
        assert.equal(calls.length, 9, 'no records reached ps');
    });
    // ia-flake F1: a plant's identity is pid + known-born-by second. (a) a live plant reads alive (teeth); (b) the same
    // pid read with a `by` 1 h before its start = a recycled pid held by another process (the gate-c [H7] false red:
    // 96500 was another file's M13.sh); (c) plantAlive fails closed on an unparsable start; (d) killed -> gone;
    // (e) a same-pid record with an older by beside the plant's own cannot hide the live plant
    test('[H7-identity] livePlants keys a plant by pid + born-by second: a recycled pid is no plant', () => {
        let pid = '';
        let recs = [];
        try {
            const r = capSync('/bin/bash', ['-c', IDN_PLANT], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' },
                30000, 'plant a PPID-1 sleep 43');
            assert.equal(r.status, 0, `plant rc ${r.status}: ${r.stderr}`);
            pid = String(r.stdout).trim();
            assert.match(pid, /^[1-9][0-9]*$/);
            recs = stamp([pid]);
            const rec = recs[0];
            PLANTED.push(rec);
            const a = livePlants([rec], 0);
            assert.deepEqual(a.map((x) => x.split(' ')[0]), [pid], `(a) a live plant must read alive: [${a}]`);
            const b = livePlants([{ pid, by: rec.by - 3600 }], 0);
            assert.deepEqual(b, [], '(b) a process that started after by (a recycled pid) read as the plant');
            const e = livePlants([{ pid, by: rec.by - 3600 }, rec], 0);
            assert.deepEqual(e.map((x) => x.split(' ')[0]), [pid],
                `(e) an older same-pid record hid the live plant: [${e}]`);
            const lst = a[0].split(' ').slice(1, 6).join(' ');
            const s = Date.parse(lst) / 1000;
            assert.ok(Number.isInteger(s) && s <= rec.by, `(c) lstart [${lst}] -> ${s}, by ${rec.by}`);
            assert.equal(plantAlive('not a date', 0), true, '(c) an unparsable start must read alive (fail closed)');
            assert.equal(plantAlive(lst, s - 3600), false, '(c) a start 1 h after by must read recycled');
            assert.equal(plantAlive(lst, s), true, '(c) a start == by must read alive');
            assert.equal(plantAlive(lst, s - 2), true, '(c) a start 2 s after by is inside the slack: alive');
            assert.equal(plantAlive(lst, s - 3), false, '(c) a start 3 s after by is past the slack: recycled');
            const ct = 'Thu Dec  3 03:05:06 2026';
            const cs = Date.parse(ct) / 1000;
            assert.ok(Number.isInteger(cs), `(c) ctime shape [${ct}] unparsable: ${cs}`);
            assert.deepEqual([plantAlive(ct, cs - 3600), plantAlive(ct, cs)], [false, true], `(c) [${ct}]`);
        } finally {
            killPids([pid]);
        }
        assert.deepEqual(livePlants(recs), [], `(d) the plant ${pid} alive after the kill by PID`);
    });
    test('[H7] retention: nothing left in the census TMPDIR; every PLANTED pid is gone', () => {
        assert.equal(tmpdir(), CENSUS_TMP, 'the census TMPDIR redirect is live');
        const censusLeft = () => readdirSync(CENSUS_TMP).sort();
        const left = censusLeft();
        assert.deepEqual(left, []);
        // control: an entry of any other prefix is seen
        const st = join(CENSUS_TMP, 'ia-st.x');
        mkdirSync(st);
        assert.deepEqual(censusLeft(), ['ia-st.x']);
        rmdirSync(st);
        assert.deepEqual(censusLeft(), []);
        const pids = PLANTED.map((x) => x.pid);
        assert.ok(PLANTED.every((x) => /^[1-9][0-9]*$/.test(x.pid) && Number.isInteger(x.by)),
            `PLANTED ${JSON.stringify(PLANTED)}`);
        // floor: 4 stub + 1 PC-foreign + 1 NBW-foreign + 1 H7-identity pids, + 3 NBW-own pids on a measured leg
        // (canary + 2 runs; a refusal leg runs no run_one_audit): 10 / 7
        const floor = IA_REFUSED ? 7 : 10;
        assert.ok(PLANTED.length >= floor, `PLANTED [${pids}]: want >= ${floor} (4 stub + 1 PC-foreign + 1 `
            + `NBW-foreign + 1 H7-identity${IA_REFUSED ? '' : ' + 3 NBW-own'} pids)`);
        assert.deepEqual(livePlants(PLANTED), [], `PLANTED pids alive [${pids}]`);
    });
});
