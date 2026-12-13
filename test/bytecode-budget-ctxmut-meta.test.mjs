// test/bytecode-budget-ctxmut-meta.test.mjs -- L12 G3: checks of the mutant table and of the code that judges
// a mutant (test/bytecode-budget-ctxmut-lib.mjs). Every check is also given an input it must refuse. The mutants of the
// table run in the offline-a / -b / -c and e2e files; here only three self-tests run: a control, a comment edit, a
// broken CTX_AWK.
// Under BB_CTXMUT_ROOT / BB_CTXMUT_SRC = a build without the --context code this file is red and names 46 of the 47 ids
// (REFUSE-SELFTEST edits a line that is older than --context).
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, chmodSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { psGroup } from './spawn-cap.mjs';
import { MUT, TITLES, FAMILIES, SELFTEST_CAP, rowsOf, roots, sha8, countOf, anchorCheck, regionCheck, makeVariant,
    cleanEnv, privateTmp, runSelfTest, parseSelfTest, isTitle, rowNosOf,
    classifyOffline } from './bytecode-budget-ctxmut-lib.mjs';

// yield once before each test, so a file death still shows the reports of the tests that ended before it
beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const OPTS = { skip: process.platform === 'win32' ? 'bash script: POSIX hosts only' : false };
const rt = roots(), tmp = privateTmp(), env = cleanEnv({ TMPDIR: tmp.dir });
after(() => tmp.drop());
const LANES = ['offline', 'e2e'];
const ALL = LANES.flatMap((lane) => rowsOf(lane).map((row) => ({ row, lane })));
const byId = (id) => MUT.find((m) => m.id === id);
const errOf = (fn) => { try { fn(); } catch (e) { return e.message; } return null; };
const edit = (id, lane, e) => ({ id, [lane]: { ...e } });

// ---- the table ------------------------------------------------------------------------------------------------------
function tableCheck(mut) {
    const ids = mut.map((m) => m.id), dup = ids.find((x, i) => ids.indexOf(x) !== i);
    if (dup) throw new Error(`table: duplicate id ${dup}`);
    if (ids.length !== 47) throw new Error(`table: ${ids.length} ids, want 47`);
    const both = mut.filter((m) => m.offline && m.e2e).map((m) => m.id).join(' ');
    if (both !== 'COL-LEN COL-CTX COL-NOCELL COL-REG') throw new Error(`table: in both lanes: ${both}`);
    for (const [lane, total] of [['offline', 34], ['e2e', 17]]) {
        const rows = mut.filter((m) => m[lane]), n = {};
        for (const m of rows) n[m.fam] = (n[m.fam] || 0) + 1;
        for (const f of new Set([...Object.keys(n), ...Object.keys(FAMILIES[lane])])) {
            const w = FAMILIES[lane][f];
            if (n[f] !== w) throw new Error(`table: ${lane} ${f} has ${n[f]}, want ${w}`);
        }
        if (rows.length !== total) throw new Error(`table: ${lane} has ${rows.length} rows, want ${total}`);
    }
    const seen = new Map();   // a kill set two rows share needs a `got` text that tells them apart
    for (const { id, offline: o } of mut.filter((m) => m.offline)) {
        if (!Array.isArray(o.kill) || !o.kill.length) throw new Error(`table: ${id}: no kill set`);
        if (new Set(o.kill).size !== o.kill.length || o.kill.some((n) => !Object.hasOwn(TITLES, n))) {
            throw new Error(`table: ${id}: bad kill set`);
        }
        if (o.got && !o.kill.includes(o.got[0])) throw new Error(`table: ${id}: got row not in the kill set`);
        const k = String(o.kill), g = seen.get(k) || [];
        if (g.length && (!o.got || g.includes(undefined) || g.includes(String(o.got)))) {
            throw new Error(`table: ${id}: the kill set of another row, and no got text to tell them apart`);
        }
        seen.set(k, [...g, o.got && String(o.got)]);
    }
    for (const { id, e2e: e } of mut.filter((m) => m.e2e)) {
        if (!Array.isArray(e.reds) || !e.reds.includes(e.label)) throw new Error(`table: ${id}: no red label`);
        if (!e.run || !e.head || !Array.isArray(e.tok) || e.green.length !== 2) {
            throw new Error(`table: ${id}: no judged text`);
        }
    }
}
const swap = (id, f) => MUT.map((m) => (m.id === id ? f(m) : m));

test('ctxmut meta M1: 47 unique ids, 34 offline + 17 e2e rows, the family counts; a bent table is refused by name',
    OPTS, (t) => {
    t.diagnostic(`src ${rt.shaSrc} root ${rt.shaRoot}${rt.override ? ` OVERRIDE ${rt.override}` : ''}`);
    tableCheck(MUT);
    assert.equal(ALL.length, 51);
    assert.throws(() => tableCheck(MUT.slice(0, 46)), /^Error: table: 46 ids, want 47$/);
    assert.throws(() => tableCheck(swap('FRM-CAP', (m) => ({ ...m, id: 'FRM-NAME' }))), /duplicate id FRM-NAME/);
    assert.throws(() => tableCheck(swap('FRM-CAP', (m) => ({ ...m, fam: 'R2' }))),
        /offline (FRAME has 4|R2 has 5), want/);
    assert.throws(() => tableCheck(swap('R4-EVAL', (m) => ({ ...m, offline: { ...m.offline, kill: [] } }))),
        /R4-EVAL: no kill set/);
    assert.throws(() => tableCheck(swap('R2-SUM-OFF', (m) => ({ ...m, offline: { ...m.offline, got: undefined } }))),
        /R2-SUM-SHORT: the kill set of another row/);
    assert.throws(() => tableCheck(swap('R3-DEFAULT', (m) => ({ ...m, e2e: { ...m.e2e, reds: [] } }))),
        /R3-DEFAULT: no red label/);
});

test('ctxmut meta M1b: each `from` lies in its region of src; a wrong region is refused by id', OPTS, () => {
    assert.deepEqual(ALL.map(({ row, lane }) => errOf(() => regionCheck(row, lane, rt))).filter(Boolean), []);
    const bent = (region) => edit('COL-LEN', 'offline', { ...byId('COL-LEN').offline, region });
    assert.throws(() => regionCheck(bent('ctx_resolve'), 'offline', rt), /COL-LEN: anchor not in region ctx_resolve/);
    assert.throws(() => regionCheck(bent('nowhere'), 'offline', rt), /COL-LEN: unknown region nowhere/);
});

// ---- anchors and variants -------------------------------------------------------------------------------------------
test('ctxmut meta M2: each of the 51 edits matches once in src, once in root, in no lib, passes bash -n and is a ' +
    'build of its own', OPTS, () => {
    const errs = [], shas = new Map();
    for (const { row, lane } of ALL) {
        const v = makeVariant(row, lane, rt, tmp.dir);
        if (v.applyErr) { errs.push(`${lane} ${v.applyErr.message}`); continue; }
        v.drop();
        if (shas.has(v.shaV)) errs.push(`${lane} ${row.id}: the same build as ${shas.get(v.shaV)}`);
        shas.set(v.shaV, row.id);
    }
    assert.ok(errs.length === 0, `${errs.length} of ${ALL.length} edits refused:\n${errs.join('\n')}`);
    // refused by id: a text of lib/common.sh, a text also in a lib, a double match, an edit bash cannot parse
    const col = byId('COL-LEN'), { from } = col.offline;
    const common = rt.libs['common.sh'].split('\n').find((l) => l.length > 40 && countOf(rt.root, l) === 1);
    assert.ok(common, 'lib/common.sh has a line the root holds once');
    assert.throws(() => anchorCheck(edit('X-COMMON', 'offline', { from: common, to: '' }), 'offline', rt),
        /X-COMMON: MATCH0 in src/);
    assert.throws(() => anchorCheck(col, 'offline', { ...rt, libs: { ...rt.libs, 'x.sh': `# ${from}\n` } }),
        /COL-LEN: anchor in lib \(x\.sh\)/);
    for (const k of ['src', 'root']) {
        assert.throws(() => anchorCheck(col, 'offline', { ...rt, [k]: rt[k] + from }),
            new RegExp(`COL-LEN: MATCH2 in ${k}`));
    }
    const noParse = edit('X-PARSE', 'e2e', { from: byId('REFUSE-MAX').e2e.from, to: 'if true; die' });
    const bad = makeVariant(noParse, 'e2e', rt, tmp.dir);
    assert.match(String(bad.applyErr), /X-PARSE: bash -n exit [1-9]/);
    assert.deepEqual(tmp.left(), []);
});

function prefixCheck(prefix) {
    const n = countOf(rt.src, `check "ctx: ${prefix}`);
    if (n !== 1) throw new Error(`prefix "${prefix}" starts ${n} titles`);
}
test('ctxmut meta M3: each title prefix starts one self-test title of src; `S-1 a` is refused', OPTS, () => {
    assert.deepEqual(Object.values(TITLES).map((p) => errOf(() => prefixCheck(p))).filter(Boolean), []);
    assert.throws(() => prefixCheck('S-1 a'), /prefix "S-1 a" starts ([2-9]|\d\d) titles/);
});

test('ctxmut meta M4: an edit that changes nothing, a MATCH0 and a MATCH2 read ERROR with no spawn and nothing left',
    OPTS, () => {
    const aux = mkdtempSync(join(tmp.dir, 'm4-')), PATH0 = process.env.PATH;
    const box = join(aux, 'box'), log = join(aux, 'spawns'), bin = join(aux, 'bin');
    mkdirSync(box); mkdirSync(bin); writeFileSync(log, '');
    writeFileSync(join(bin, 'bash'), `#!/bin/sh\necho x >> '${log}'\nPATH='${PATH0}'; export PATH\nexec bash "$@"\n`);
    chmodSync(join(bin, 'bash'), 0o755);
    const spawns = () => countOf(readFileSync(log, 'utf8'), 'x\n');
    const { from, to, kill } = byId('COL-LEN').offline;
    const two = { ...rt, root: rt.root + from };
    try {
        process.env.PATH = `${bin}:${PATH0}`;
        for (const [id, e, texts, why] of [
            ['X-SAME', { from, to: from }, rt, 'X-SAME: the edit changes nothing'],
            ['X-ZERO', { from: from + ' no such text', to }, rt, 'X-ZERO: MATCH0 in src'],
            ['X-TWO', { from, to }, two, 'X-TWO: MATCH2 in root'],
        ]) {
            const v = makeVariant(edit(id, 'offline', e), 'offline', texts, box);
            const o = classifyOffline({ ...v, kill });
            assert.deepEqual([o.kind, o.why], ['ERROR', `not applied: ${why}`]);
            assert.equal(v.path, undefined, `${id}: nothing to run`);
        }
        assert.equal(spawns(), 0);
        assert.deepEqual(readdirSync(box), []);
        // the counters see a spawn and a directory: one good edit makes 1 of each
        const v = makeVariant(byId('COL-LEN'), 'offline', rt, box);
        assert.equal(v.applyErr, undefined);
        assert.equal(spawns(), 1);
        assert.equal(readdirSync(box).length, 1);
    } finally { process.env.PATH = PATH0; rmSync(aux, { recursive: true, force: true }); }
});

// ---- the classifier on made-up runs: no spawn -----------------------------------------------------------------------
const OTHER = Array.from({ length: 69 }, (_, i) => `other ${i + 1}`);
const titleOf = (n) => `ctx: ${TITLES[n]} (made up)`;
const OK_TITLES = [...OTHER, ...Object.keys(TITLES).map(titleOf)];
function out(fail, got = {}, { count = fail.length, less = [], more = [] } = {}) {
    const bad = new Set(fail.map(titleOf)), L = [];
    for (const x of [...OK_TITLES, ...more]) {
        if (more.includes(x) || bad.has(x)) {
            const n = fail.find((y) => titleOf(y) === x);
            L.push(`FAIL ${x}`, '     want: w', `     got:  ${got[n] || 'g'}`);
        } else if (!less.includes(x)) L.push(`ok   ${x}`);
    }
    const ok = L.filter((l) => l.startsWith('ok')).length;
    return [...L, '', count ? `self-test: ${count} check(s) FAILED` : `self-test: ${ok} check(s) ok`, ''].join('\n');
}
const CTL = { status: 0, stdout: out([]) };
const X0 = { what: 'w', cap: 5, kill: [14, 35, 36, 37], got: [36, 'G'], control: CTL,
    shaV: '11111111', shaC: '22222222', r: { status: 1, stdout: out([14, 35, 36, 37], { 36: 'G' }) } };
const run1 = (status, ...a) => ({ r: { status, signal: status === null ? 'SIGKILL' : null, stdout: out(...a) } });
const G = { 36: 'G' };
const late = (s) => new assert.AssertionError({ message: s });
const CASES = [
    ['the designed run', 'KILLED', {}],
    ['a superset of the rows', 'WRONG-REASON', run1(1, [14, 35, 36, 37, 38], G)],
    ['a subset of the rows', 'WRONG-REASON', run1(1, [14, 35, 36], G)],
    ['one row swapped for another', 'WRONG-REASON', run1(1, [14, 35, 36, 38], G)],
    ['the count line off by one', 'WRONG-REASON', run1(1, [14, 35, 36, 37], G, { count: 5 })],
    ['exit 2', 'WRONG-REASON', run1(2, [14, 35, 36, 37], G)],
    ['exit 0 with the FAIL rows', 'WRONG-REASON', run1(0, [14, 35, 36, 37], G)],
    ['another got text', 'WRONG-REASON', run1(1, [14, 35, 36, 37], { 36: 'H' })],
    ['one ok title missing', 'WRONG-REASON', run1(1, [14, 35, 36, 37], G, { less: ['other 7'] })],
    ['a FAIL title the table does not know', 'WRONG-REASON',
        run1(1, [14, 35, 36, 37], G, { more: ['other x'], count: 5 })],
    ['no FAIL row, exit 1', 'WRONG-REASON', run1(1, [])],
    ['no FAIL row, exit 0, one ok title missing', 'WRONG-REASON', run1(0, [], {}, { less: ['other 7'] })],
    ['the control output', 'SURVIVED', run1(0, [])],
    ['a death by signal', 'ERROR', run1(null, [14, 35, 36, 37], G)],
    ['no run at all', 'ERROR', { r: undefined }],
    ['the edit was not applied', 'ERROR', { applyErr: new Error('MATCH0') }],
    ['the variant is the control', 'ERROR', { shaV: '22222222' }],
    ['no sha8', 'ERROR', { shaV: undefined }],
    ['no control run', 'ERROR', { control: undefined }],
    ['a red control run', 'ERROR', { control: { status: 0, stdout: out([1]) } }],
    ['an empty kill set', 'ERROR', { kill: [] }],
    ['the cap', 'TIMEOUT', { err: late('w timed out after 5 ms (killed by SIGKILL)\n') }],
    ['a spawn error whose output tells of a cap', 'ERROR',
        { err: late('w spawn error ENOBUFS\nw timed out after 5 ms (killed by SIGKILL)') }],
];
const misread = (classify) => CASES.filter(([, kind, x]) => classify({ ...X0, ...x }).kind !== kind)
    .map(([name]) => name);
test(`ctxmut meta M5: ${CASES.length} made-up runs read as designed; a classifier that always says KILLED is refused`,
    OPTS, () => {
    assert.deepEqual(misread(classifyOffline), []);
    assert.deepEqual(misread(() => ({ kind: 'KILLED' })), CASES.slice(1).map(([name]) => name));
    assert.ok(misread(() => ({ kind: 'SURVIVED' })).includes('the designed run'));
});

// ---- real runs ------------------------------------------------------------------------------------------------------
const COMMENT = edit('X-COMMENT', 'offline', { from: '# Without --context a run never calls any of it.',
    to: '# Without --context no run calls any of it.' });
const BROKEN = edit('X-BROKEN', 'offline', { from: '  st = 0\n}\nfunction cx_body(',
    to: '  st = 0\nfunction cx_body(' });
const runs = new Map();
function selfRun(row) {   // row null: the control, the same root text in a directory of its own
    const key = row ? row.id : 'control';
    if (runs.has(key)) return runs.get(key);
    let x;
    if (row) {
        const v = makeVariant(row, 'offline', rt, tmp.dir);
        assert.equal(v.applyErr, undefined, String(v.applyErr));
        try { x = { ...runSelfTest(v.path, env, SELFTEST_CAP), shaV: v.shaV, shaC: v.shaC }; } finally { v.drop(); }
    } else {
        const dir = mkdtempSync(join(tmp.dir, 'control-'));
        try {
            writeFileSync(join(dir, 'bytecode-budget.sh'), rt.root);
            x = runSelfTest(join(dir, 'bytecode-budget.sh'), env, SELFTEST_CAP);
        } finally { rmSync(dir, { recursive: true, force: true }); }
    }
    runs.set(key, x);
    return x;
}
const judge = (x, row) => classifyOffline({ ...x, kill: row.offline.kill, got: row.offline.got,
    control: selfRun(null).r });

test('ctxmut meta M6: a comment edit reads SURVIVED against each offline row; a broken CTX_AWK does not', OPTS, (t) => {
    const x = selfRun(COMMENT), kinds = (y) => [...new Set(rowsOf('offline').map((m) => judge(y, m).kind))];
    t.diagnostic(`variant ${x.shaV} control ${x.shaC}: exit ${x.r && x.r.status}`);
    assert.deepEqual(kinds(x), ['SURVIVED'], judge(x, byId('COL-LEN')).why);
    assert.ok(!kinds(selfRun(BROKEN)).includes('SURVIVED'));
});

function brokenCheck(r) {   // rows 1-39 are red; a ctx: row added later (51-54) may join them
    const { fail, ok } = parseSelfTest(r.stdout);
    const miss = Object.keys(TITLES).map(Number).filter((n) => n <= 39 && !fail.some((f) => isTitle(f.title, n)));
    if (miss.length) throw new Error(`rows ${miss.join(',')} are not red`);
    if (r.status !== 1 || !ok.length) throw new Error(`exit ${r.status}, ${ok.length} ok lines`);
    return fail;
}
test('ctxmut meta M7: a CTX_AWK that does not parse turns rows 1-39 red and is KILLED for none of the 34 rows', OPTS,
    (t) => {
    const x = selfRun(BROKEN);
    assert.equal(x.err, undefined, String(x.err));
    const fail = brokenCheck(x.r), rows = fail.flatMap((f) => rowNosOf(f.title)).sort((a, b) => a - b);
    t.diagnostic(`variant ${x.shaV} control ${x.shaC}: ${fail.length} FAIL, rows ${rows.join(',')}`);
    const kinds = rowsOf('offline').map((m) => judge(x, m).kind);
    assert.deepEqual(kinds, Array(34).fill('WRONG-REASON'));
    assert.throws(() => brokenCheck(selfRun(null).r), /rows 1,2,3,.*,39 are not red/);
});

function script(name, lines) {
    const dir = mkdtempSync(join(tmp.dir, `${name}-`)), path = join(dir, 'bytecode-budget.sh');
    writeFileSync(path, ['#!/bin/bash', ...lines, ''].join('\n'));
    return { path, dir, drop: () => rmSync(dir, { recursive: true, force: true }) };
}
const ENDS = ["awk 'BEGIN { i = 1 }'", 'echo done'];
function members(text, pgid) {
    assert.ok(!text.startsWith('ps failed'), text);
    return text.split('\n').slice(1).filter((l) => l.trim().split(/\s+/)[2] === String(pgid));
}
test('ctxmut meta M8: an awk that never ends reads TIMEOUT and none of its process group is left', OPTS, (t) => {
    const loops = script('m8', ["awk 'BEGIN { while (1) i++ }'", 'echo done']), ends = script('m8-ends', ENDS);
    try {
        const o = classifyOffline({ ...X0, r: undefined, ...runSelfTest(loops.path, env, 3000) });
        assert.equal(o.kind, 'TIMEOUT', o.why);
        const m = /\n--- ps \(pgid (\d+)\):\n([^]*)$/.exec(o.why);
        assert.ok(m, `no process list in: ${o.why}`);
        const pgid = Number(m[1]), before = members(m[2], pgid);
        assert.ok(before.some((l) => l.includes('awk')), `the awk is a member at the cap: ${m[2]}`);
        const t0 = Date.now();
        let left = members(psGroup(pgid), pgid);
        while (left.length && Date.now() - t0 < 20000) left = members(psGroup(pgid), pgid);
        t.diagnostic(`pgid ${pgid}: ${before.length} at the cap, ${left.length} left after ${Date.now() - t0} ms`);
        assert.deepEqual(left, []);
        const e = classifyOffline({ ...X0, r: undefined, ...runSelfTest(ends.path, env, 30000) });
        assert.equal(e.kind, 'WRONG-REASON', `a script that ends is no TIMEOUT: ${e.why}`);
    } finally { loops.drop(); ends.drop(); }
});

test('ctxmut meta M9: a run with no bash on PATH reads ERROR; the same script with bash does not', OPTS, () => {
    const s = script('m9', ENDS), none = join(s.dir, 'empty');
    mkdirSync(none);
    try {
        const x = runSelfTest(s.path, { ...env, PATH: none }, 30000);
        const o = classifyOffline({ ...X0, r: undefined, ...x });
        assert.equal(o.kind, 'ERROR', o.why);
        assert.match(o.why, / spawn error ENOENT/);
        const e = classifyOffline({ ...X0, r: undefined, ...runSelfTest(s.path, env, 30000) });
        assert.equal(e.kind, 'WRONG-REASON', e.why);
    } finally { s.drop(); }
});

// ---- nothing left, nothing run twice, nothing left out --------------------------------------------------------------
test('ctxmut meta M10: a variant leaves nothing in its private directory; a run that skips one cleanup is seen', OPTS,
    () => {
    const ids = ['COL-LEN', 'FRM-CAP', 'OPSET-NEWEST'];
    const leaks = (skipped) => ids.filter((id) => {
        const own = privateTmp();
        try {
            const v = makeVariant(byId(id), 'offline', rt, own.dir);
            assert.equal(v.applyErr, undefined, String(v.applyErr));
            if (id !== skipped) v.drop();
            return own.left().length !== 0;
        } finally { own.drop(); }
    });
    assert.deepEqual(leaks(null), []);
    assert.deepEqual(leaks('FRM-CAP'), ['FRM-CAP']);
});

test('ctxmut meta A5: with its `from` cut out of a text, each of the 51 edits reads MATCH0 by its own id', OPTS, () => {
    for (const { row, lane } of ALL) {
        const cut = (k) => ({ ...rt, [k]: rt[k].split(row[lane].from).join('') });
        assert.equal(errOf(() => anchorCheck(row, lane, rt)), null);
        for (const k of ['src', 'root']) {
            assert.equal(errOf(() => anchorCheck(row, lane, cut(k))), `${row.id}: MATCH0 in ${k}`);
        }
    }
});

// 6 rows have a near twin, a shipped control in another file: it must be there as the table says and be another build
const lit = (s) => `'${s.split('\\').join('\\\\').split("'").join("\\'").split('\n').join('\\n')}'`;
function residentCheck(row) {
    const { resident: q, from, to } = row.e2e, text = readFileSync(join(HERE, '..', q.file), 'utf8');
    const head = `control('${q.title}',`, n = countOf(text, head);
    if (n !== 1) throw new Error(`${row.id}: the resident title is ${n} times in ${q.file}`);
    let rest = text.slice(text.indexOf(head) + head.length);
    for (const [k, s] of [['from', q.from], ['to', q.to]]) {
        rest = rest.trimStart();
        if (!rest.startsWith(lit(s) + ',')) {
            throw new Error(`${row.id}: the resident ${k} is not the one in ${q.file}`);
        }
        rest = rest.slice(lit(s).length + 1);
    }
    anchorCheck(edit(row.id, 'e2e', q), 'e2e', rt);
    const build = (a, b) => sha8(rt.root.split(a).join(b));
    if (build(q.from, q.to) === build(from, to)) throw new Error(`${row.id}: the build of its resident control`);
}
test('ctxmut meta: the 6 resident controls are in their files and are other builds than ours', OPTS, () => {
    const rows = rowsOf('e2e').filter((m) => m.e2e.resident);
    assert.deepEqual(rows.map((m) => m.id),
        ['COL-LEN', 'COL-CTX', 'COL-NOCELL', 'COL-REG', 'R3-nostreamcap', 'R3-noflagcap']);
    for (const row of rows) {
        residentCheck(row);
        const q = row.e2e.resident, bent = (e) => ({ ...row, e2e: { ...row.e2e, ...e } });
        const res = (e) => bent({ resident: { ...q, ...e } });
        for (const [r2, why] of [[bent({ from: q.from, to: q.to }), 'the build of its'],
            [res({ title: 'no such control' }), 'the resident title is 0 times'],
            [res({ to: q.to + 'x' }), 'the resident to is not']]) {
            assert.throws(() => residentCheck(r2), new RegExp(`^Error: ${row.id}: ${why}`));
        }
    }
});

const MARK = '// ---- from here on the a / b / c files hold the same text';
function splitCheck(texts) {
    const ids = [], tails = new Set();
    for (const [k, text] of Object.entries(texts)) {
        const [top, tail] = text.split(MARK);
        const m = /\nconst FILE = '(\w)', PLANNED = (\d+);\nconst IDS = \[([^\]]*)\];\n/.exec(top);
        if (!m || m[1] !== k || tail === undefined) throw new Error(`offline-${k}: no ID list`);
        const own = [...m[3].matchAll(/'([^']+)'/g)].map((x) => x[1]);
        if (own.length !== Number(m[2])) throw new Error(`offline-${k}: ${own.length} ids, PLANNED ${m[2]}`);
        ids.push(...own); tails.add(tail);
    }
    if (tails.size !== 1) throw new Error('the a / b / c files differ below the mark');
    const want = rowsOf('offline').map((m) => m.id);
    for (const id of new Set([...want, ...ids])) {
        const n = ids.filter((x) => x === id).length;
        if (n !== 1 || !want.includes(id)) throw new Error(`${id}: in the a / b / c files ${n} times`);
    }
}
test('ctxmut meta: the a / b / c files run each of the 34 offline rows once', OPTS, () => {
    const texts = {};
    for (const k of ['a', 'b', 'c']) {
        texts[k] = readFileSync(join(HERE, `bytecode-budget-ctxmut-offline-${k}.test.mjs`), 'utf8');
    }
    splitCheck(texts);
    const cut = (k, from, to) => ({ ...texts, [k]: texts[k].split(from).join(to) });
    assert.throws(() => splitCheck(cut('b', "'R4-WITH', ", '')), /offline-b: 11 ids, PLANNED 12/);
    assert.throws(() => splitCheck(cut('b', 'R4-WITH', 'R4-EVAL')), /R4-EVAL: in the a \/ b \/ c files 2 times/);
    assert.throws(() => splitCheck(cut('c', 'tmp.left()', '[]')), /differ below the mark/);
});

test('ctxmut meta: 0 entries left in the private TMPDIR', OPTS, () => {
    assert.deepEqual(tmp.left(), []);
});
