// test/import-audit-census.test.mjs -- census of the import-audit row tables + the row helper's self rows (ia-140 G3
// B1 T7; SPEC C-ROWIDS, C-RESEARCH, C-S5, C-PREMCAP, C-MAWK, C-REFUSELEG). Census rows C* spawn nothing: they read
// the fixture tables, MANIFEST.sha256, research/ bytes (read-only) and MUTANTS.tsv. Each has a must-fail control (K*).
// Helper self rows H* spawn through capSync only (via the helper). Pins come from T0
// (.handoff/ia-140/evidence/g3/T0.txt):
// 208 rows = lanes 12 / 73 / 82 / 10 / 31, the sorted id list (8 research ids name 2 rows each) hashes to ID_SHA both
// from the static text of run-probes.sh at 84fad57 and from the PASS lines of the F2 D1 v26.8.2 log; 17 / 14 rows;
// 99 byte copies + 2 port-new files. The row files of B2 / B3 bind here through ROW_FILE / declaredFor (row C6).
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, mkdtempSync, mkdirSync, rmSync, cpSync, writeFileSync, chmodSync,
    existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import * as H from './import-audit-rows.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = dirname(HERE);
const RESEARCH = join(PKG, 'research', 'import-audit', 'probes');
const ROOT = join(PKG, 'import-audit.sh');
const ID_SHA = 'f8feff844b71fbd72afaeb4ff9ce8b96d0684e9be8ab53549ee172bac8903b14';
const N_COPIES = 99;
const PORT_NEW = ['pc-hang.mjs', 'PROBE-ROWS.tsv'];
const sha = (b) => createHash('sha256').update(b).digest('hex');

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
});

// ---- helper self rows (spawn via the helper's capSync) ------------------------------------------------------------
const fakeBin = (dir, name, body) => {
    const p = join(dir, name);
    writeFileSync(p, `#!/bin/bash\n${body}\n`); chmodSync(p, 0o755);
    return p;
};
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
        process.env.IA_ROW = 'no-such-row';
        try {
            const m = await import(`${pathToFileURL(join(HERE, 'import-audit-rows.mjs')).href}?h6`);
            assert.throws(() => m.iaRowCheck(), /no row file declares/);
            assert.equal(m.lanesVerdict(m.FILES.core, [], []).ok, false);
        } finally { delete process.env.IA_ROW; }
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
    test('[H7] retention: no ia-row- / ia-census- entry left in TMPDIR', () => {
        const left = readdirSync(tmpdir()).filter((n) => n.startsWith('ia-row-') || n.startsWith('ia-census-'));
        assert.deepEqual(left, []);
    });
});
