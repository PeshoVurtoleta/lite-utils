// test/ir-diff-key.test.mjs -- L8 G2a B2 (PLAN-l8-g2a-v3 TASK 3, ASSERTIONS 1 and 2, G2a-D2): the two awk programs of
// ir-diff (IR_AWK, the key of one trace; FORGE_AWK, the TurboFan code records of one log), cut out of the root between
// their marker lines and run under the PATH awk (LC_ALL=C) over the committed corpus of six node builds. No node run is
// judged here; no root is executed. Expected texts come from golden/*.tsv (trimmed traces, B0) or are typed here.
//   1  MANIFEST: one row and one sha256 per file of corpus/ golden/ drivers/.    2  KEY parity of the 78 cells.
//   3  FORGE parity of the 78 cells, forge-only / forge-plus, the refusals.       4  canned one-token edits (K1-K5, N1-N3,
//   every NO-VERDICT text).   5  the last Turboshaft section wins.   6  static hot-region budget (with controls).
//   7  seam twins, each a one-edit copy of the awk text, each red on its own row; a planted syntax error reads "broken".
// Old code: no root, so every row that reads it is red (MANIFEST stays green). No skip except win32. Await-free.
// Spawns only through capSync. One mkdtemp top, removed in after(); TMPDIR is a private dir that must stay empty.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, realpathSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(PKG, 'ir-diff.sh');
const FIX = join(PKG, 'test', 'fixtures', 'ir-diff');
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;

let TOP = null, TMP = null;
before(() => { TOP = realpathSync(mkdtempSync(join(tmpdir(), 'ird-key-'))); TMP = join(TOP, 'tmp'); mkdirSync(TMP); });
after(() => {
    let left = [];
    if (TOP !== null) { left = readdirSync(TMP); rmSync(TOP, { recursive: true, force: true }); }
    assert.deepEqual(left, [], 'the private TMPDIR is not empty');
    assert.ok(TOP === null || !existsSync(TOP), `the mkdtemp top ${TOP} was not removed`);
});

function cleanEnv() {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_')) e[k] = undefined;
    for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS',
        'NODE_TEST_CONTEXT', 'EDITOR', 'VISUAL', 'TMPDIR', 'POSIXLY_CORRECT', 'SHELLOPTS', 'BASHOPTS', 'BASH_ENV', 'ENV',
        'CDPATH', 'OUT_NAMES', 'AWKPATH', 'AWKLIBPATH']) e[k] = undefined;
    return { ...e, LC_ALL: 'C', TMPDIR: TMP };
}
// latin1 both ways: the traces hold V8's non-ASCII glyphs and awk must see the same bytes
function awk(prog, vars, text) {
    const args = [];
    for (const [k, v] of Object.entries(vars)) args.push('-v', `${k}=${v}`);
    return capSync('awk', [...args, prog], { env: cleanEnv(), input: Buffer.from(text, 'latin1'), encoding: 'latin1', maxBuffer: 1 << 26 }, 600000, 'awk');
}

// ---- the programs, cut out of the root ----
function toolPart() {
    const lines = readFileSync(ROOT, 'utf8').split('\n');
    const a = lines.indexOf('self_test() {');
    const b = lines.findIndex((l) => l.startsWith('# CLI PARSING & VALIDATION'));
    assert.ok(a >= 0 && b > a, 'the self_test() .. CLI PARSING cut was not found');
    let z = b;
    while (z > a && lines[z] !== '}') z--;
    assert.ok(z > a, 'no closing brace of self_test()');
    return [...lines.slice(0, a), ...lines.slice(z + 1)];
}
let PROGS = null;
function progs() {
    if (PROGS !== null) return PROGS;
    const lines = toolPart();
    const cut = (mark, name) => {
        const at = (m) => lines.map((l, i) => (l === m ? i : -1)).filter((i) => i >= 0);
        const a = at(`# @@${mark}-begin`), b = at(`# @@${mark}-end`);
        assert.equal(a.length, 1, `${mark}-begin lines in the tool part`);
        assert.equal(b.length, 1, `${mark}-end lines in the tool part`);
        const body = lines.slice(a[0] + 1, b[0]).join('\n');
        const open = `${name}='`, s = body.indexOf(open), e = body.lastIndexOf("'");
        assert.ok(s >= 0 && e > s + open.length, `${name} quotes`);
        const text = body.slice(s + open.length, e);
        assert.ok(!text.includes("'"), `${name} holds a single quote`);
        return text;
    };
    PROGS = { ir: cut('ir-awk', 'IR_AWK'), forge: cut('forge-awk', 'FORGE_AWK') };
    return PROGS;
}

// ---- corpus and golden ----
const NODES = ['v22.23.5', 'v24.22.3', 'v26.3.1', 'v26.8.2', 'v26.13.1', 'v27a'];
const BANNER = (node) => (node === 'v22.23.5'
    ? { want: 'V8.TFTurboshaftRecreateSchedule', nwant: 2 }
    : { want: 'V8.TFTurboshaftSpecialRPOScheduling', nwant: 1 });
const NAMES = ['call-inlined', 'callee-a', 'callee-b', 'ea-esc-prop', 'ea-noesc-prop', 'fold-1', 'fold-2', 'fold-arr',
    'guard-a', 'guard-b', 'wb-any', 'wb-obj', 'wb-smi'];
const CELLS = NODES.flatMap((n) => NAMES.map((f) => `${n}/${f}`));
const nodeOf = (cell) => cell.split('/')[0];
const read = (cell, ext) => readFileSync(join(FIX, 'corpus', `${cell}.${ext}`), 'latin1');
const tsv = (name) => readFileSync(join(FIX, 'golden', name), 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'));
const goldenKeys = (cell) => tsv('key.tsv').filter((r) => r[0] === cell).map((r) => r[1]);

// the whole output of one IR_AWK run: KEY lines sorted (they are in print order), then everything else in order
const shape = (out) => {
    const l = out.split('\n');
    return [...l.filter((x) => x.startsWith('KEY\t')).sort(), ...l.filter((x) => !x.startsWith('KEY\t'))].join('\n');
};
const keyed = (keys, units = 1) => [...keys.map((k) => `KEY\t${k}`).sort(), `UNITS\t${units}`, ''].join('\n');
const refused = (why, units = 1) => `X\t${why}\nUNITS\t${units}\n`;
const runIr = (ir, node, text) => awk(ir, { fn: 'target', ...BANNER(node) }, text);
const runForge = (forge, text, fn = 'target') => awk(forge, { fn }, text);
// null = the output is the expected one; else what differs
const diff = (r, got, want) => (r.status === 0 && got === want ? null : `rc ${r.status}\n got: ${JSON.stringify(got)}\nwant: ${JSON.stringify(want)}\n${r.stderr}`);
const irRow = (ir, node, text, want) => { const r = runIr(ir, node, text); return diff(r, shape(r.stdout), want); };
const forgeRow = (forge, text, want) => { const r = runForge(forge, text); return diff(r, r.stdout, want); };

// ---- in-memory edits: an anchor must match exactly once ----
function once(text, from, to) {
    const p = text.split(from);
    assert.equal(p.length, 2, `anchor ${JSON.stringify(from)} matches ${p.length - 1} time(s), want 1`);
    return p.join(to);
}
// [first line, end line) of the kept section: the first line with the node's banner up to the next banner
function keptRange(lines, node) {
    const a = lines.indexOf(`----- ${BANNER(node).want} -----`);
    assert.ok(a >= 0, `no ${BANNER(node).want} line`);
    let b = a + 1;
    while (b < lines.length && !/^(----- |--- )/.test(lines[b])) b++;
    return [a + 1, b];
}
// one-token edit inside the kept section only (the same op text is printed by the earlier sections too)
function kept(cell, from, to, text = read(cell, 'stdout')) {
    const lines = text.split('\n');
    const [a, b] = keptRange(lines, nodeOf(cell));
    return [...lines.slice(0, a), ...once(lines.slice(a, b).join('\n'), from, to).split('\n'), ...lines.slice(b)].join('\n');
}
const swapKey = (keys, from, to) => {
    const i = keys.indexOf(from);
    assert.ok(i >= 0, `golden has no key ${from}`);
    return keys.map((k, j) => (j === i ? to : k));
};

// =====================================================================================================================
// 1. MANIFEST
// =====================================================================================================================
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
function manifestProblems(manifest, files) {
    const rows = new Map(), out = [];
    for (const l of manifest.split('\n')) {
        if (l === '' || l.startsWith('#')) continue;
        const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(l);
        if (m === null) { out.push(`bad row: ${l}`); continue; }
        if (rows.has(m[2])) out.push(`two rows: ${m[2]}`);
        rows.set(m[2], m[1]);
    }
    for (const [name, buf] of files) {
        if (!rows.has(name)) out.push(`no row: ${name}`);
        else if (rows.get(name) !== sha(buf)) out.push(`sha differs: ${name}`);
    }
    for (const name of rows.keys()) if (!files.has(name)) out.push(`no file: ${name}`);
    return out;
}
test('MANIFEST: every corpus / golden / drivers file has exactly one row and its sha256; a flipped byte is named', () => {
    const files = new Map();
    for (const top of ['corpus', 'golden', 'drivers']) {
        for (const d of readdirSync(join(FIX, top), { recursive: true, withFileTypes: true })) {
            if (!d.isFile()) continue;
            const full = join(d.parentPath ?? d.path, d.name);
            files.set(full.slice(FIX.length + 1).split('\\').join('/'), readFileSync(full));
        }
    }
    const manifest = readFileSync(join(FIX, 'MANIFEST.sha256'), 'utf8');
    assert.ok(files.size >= 2 * (CELLS.length + 12), `only ${files.size} files`);
    assert.deepEqual(manifestProblems(manifest, files), []);
    const name = 'corpus/v26.8.2/fold-1.stdout';
    const flipped = Buffer.from(files.get(name));
    flipped[100] ^= 1;
    assert.deepEqual(manifestProblems(manifest, new Map([...files, [name, flipped]])), [`sha differs: ${name}`]);
});

// =====================================================================================================================
// 2, 3. parity
// =====================================================================================================================
test('KEY parity: the 78 cells give the golden keys, UNITS 1, no X; the golden is not vacuous', { skip }, () => {
    assert.equal(CELLS.length, 78);
    assert.deepEqual([...new Set(tsv('key.tsv').map((r) => r[0]))].sort(), [...CELLS].sort());
    const { ir } = progs(), bad = [];
    for (const cell of CELLS) {
        const p = irRow(ir, nodeOf(cell), read(cell, 'stdout'), keyed(goldenKeys(cell)));
        if (p !== null) bad.push(`${cell}: ${p}`);
    }
    assert.deepEqual(bad, []);
    const all = tsv('key.tsv');
    const count = (re, node) => all.filter((r) => re.test(r[1]) && node(r[0])).length;
    const any = () => true, v22 = (c) => c.startsWith('v22.');
    for (const re of [/^AllocCall /, /^JSCall /, /^StoreWB /]) assert.ok(count(re, any) >= 1, String(re));
    assert.ok(count(/^DeoptimizeIf /, (c) => !v22(c)) >= 1, 'v24+ DeoptimizeIf');
    assert.ok(count(/^DeoptimizeIf \[negated\]$/, v22) >= 1, 'v22 [negated]');
    assert.ok(count(/^DeoptimizeIf \[plain\]$/, v22) >= 1, 'v22 [plain]');
});

test('FORGE parity: the 78 cells give the counts of golden/forge.tsv', { skip }, () => {
    const rows = tsv('forge.tsv');
    assert.deepEqual(rows.map((r) => r[0]).sort(), [...CELLS].sort());
    const { forge } = progs(), bad = [];
    for (const [cell, n] of rows) {
        const p = forgeRow(forge, read(cell, 'log'), `${n}\n`);
        if (p !== null) bad.push(`${cell}: ${p}`);
    }
    assert.deepEqual(bad, []);
});

// T0, "Forge cells": what the two programs read from a forged driver
const V22_FORGE_ONLY = 'unknown banner on the last Turboshaft section: ----- V8.TFTurboshaftSpecialRPOScheduling ----- '
    + '(want ----- V8.TFTurboshaftRecreateSchedule -----)';
const TWO_UNITS = 'the trace holds 2 Begin and 2 Finished line(s), want 1 and 1';
test('FORGE forge cells: forge-only is FORGE 0 and 1 unit, forge-plus is FORGE 1 and 2 units with its X', { skip }, () => {
    const { ir, forge } = progs(), ctl = new Map(tsv('forge-control.tsv').map((r) => [r[0], r.slice(1)]));
    assert.equal(ctl.size, 12);
    for (const node of NODES) {
        assert.deepEqual(ctl.get(`${node}/forge-only`), ['0', '1']);
        assert.deepEqual(ctl.get(`${node}/forge-plus`), ['1', '2']);
        assert.equal(forgeRow(forge, read(`${node}/forge-only`, 'log'), '0\n'), null, `${node} forge-only log`);
        assert.equal(forgeRow(forge, read(`${node}/forge-plus`, 'log'), '1\n'), null, `${node} forge-plus log`);
        const only = node === 'v22.23.5' ? refused(V22_FORGE_ONLY) : keyed(['AllocCall dyn size=dyn']);
        assert.equal(irRow(ir, node, read(`${node}/forge-only`, 'stdout'), only), null, `${node} forge-only trace`);
        assert.equal(irRow(ir, node, read(`${node}/forge-plus`, 'stdout'), refused(TWO_UNITS, 2)), null, `${node} forge-plus trace`);
    }
});

// a TurboFan record of target in the v26.8.2 fold-1 log: line number (1-based), the text, its fields
function record() {
    const text = read('v26.8.2/fold-1', 'log');
    const lines = text.split('\n');
    const i = lines.findIndex((l) => l.startsWith('code-creation,JS,') && l.endsWith(",*'") && l.includes(',target '));
    assert.ok(i >= 0, 'no TurboFan record of target');
    const f = lines[i].split(',');
    assert.equal(f.length, 9);
    return { text, lines, i, f };
}
const WHOLE = (n) => `X\ta code record in the log is not whole (line ${n})\n`;
function cutRecordRow(forge) {
    const { lines, i, f } = record();
    const cut = [...lines]; cut[i] = f.slice(0, 7).join(',');   // ends before the sfi and the marker
    return forgeRow(forge, cut.join('\n'), WHOLE(i + 1));
}
test('FORGE refusals: a cut record, a bad marker / kind / address / size / sfi; other names and OSR not counted', { skip }, () => {
    const { forge } = progs();
    assert.equal(cutRecordRow(forge), null, 'cut record');
    const { text, lines, i, f } = record();
    assert.equal(forgeRow(forge, text, '1\n'), null, 'unedited log');
    const bad = [['marker', 8, '??'], ['kind', 2, 'x'], ['address', 4, '12'], ['size', 5, 'a'], ['sfi', 7, 'sfi']];
    for (const [what, k, v] of bad) {
        const l = [...lines]; l[i] = f.map((x, j) => (j === k ? v : x)).join(',');
        assert.equal(forgeRow(forge, l.join('\n'), WHOLE(i + 1)), null, what);
    }
    for (const name of ['xtarget', 'target2']) {
        const extra = f.map((x, j) => (j === 6 ? x.replace(/^target /, `${name} `) : x)).join(',');
        assert.notEqual(extra, lines[i]);
        assert.equal(forgeRow(forge, `${text}${extra}\n`, '1\n'), null, name);
    }
    const osr = [...lines]; osr[i] = [...f.slice(0, 8), "o*'"].join(',');
    assert.equal(forgeRow(forge, osr.join('\n'), '0\n'), null, 'an OSR record');
    assert.equal(forgeRow(forge, '', '0\n'), null, 'empty log');
    const nofn = runForge(forge, '', '');
    assert.equal(diff(nofn, nofn.stdout, 'X\tno fn given\n'), null, 'no fn');
});

// =====================================================================================================================
// 4. canned rows: each is a problem function of the IR_AWK text, so the twins of row 7 reuse them
// =====================================================================================================================
const CA = 'v26.8.2/callee-a', F1 = 'v26.8.2/fold-1', F2 = 'v26.8.2/fold-2', CI22 = 'v22.23.5/call-inlined';
const DI = '35: DeoptimizeIf(#34, #30)[negated, WrongCallTarget, FeedbackSource(INVALID)]';
const DIK = 'DeoptimizeIf [negated, WrongCallTarget, FeedbackSource(INVALID)]';
const HA = '33: Constant()[heap object: ';
const STUB = 'stub=CEntry_Return1_ArgvOnStack_NoBuiltinExit';

// callee-a with the meta of one DeoptimizeIf replaced -> the golden with that one key replaced
const metaRow = (ir, meta, key) => irRow(ir, 'v26.8.2',
    kept(CA, DI, DI.replace('[negated, WrongCallTarget, FeedbackSource(INVALID)]', () => meta)),
    keyed(swapKey(goldenKeys(CA), DIK, key)));
const addrMeta = (a) => `[negated, WrongCallTarget, FeedbackSource(${a})]`;
const n1 = (ir) => metaRow(ir, addrMeta('0x1234abcd'), 'DeoptimizeIf [negated, WrongCallTarget, FeedbackSource(0xADDR)]')
    ?? metaRow(ir, addrMeta('0x7FfE00'), 'DeoptimizeIf [negated, WrongCallTarget, FeedbackSource(0xADDR)]');
const n2 = (ir) => metaRow(ir, addrMeta('#12'), 'DeoptimizeIf [negated, WrongCallTarget, FeedbackSource(#ID)]')
    ?? metaRow(ir, addrMeta('#4071'), 'DeoptimizeIf [negated, WrongCallTarget, FeedbackSource(#ID)]');
const n3 = (ir) => metaRow(ir, '[negated,   WrongCallTarget, \t \tFeedbackSource(INVALID)]', DIK);

// the callee constant of callee-a with another function print
function calleeCase(print) {
    const lines = read(CA, 'stdout').split('\n');
    const [a, b] = keptRange(lines, 'v26.8.2');
    const line = lines.slice(a, b).find((l) => l.includes(HA) && l.includes('<JSFunction ha '));
    assert.ok(line, 'no callee constant');
    const next = line.replace(/<JSFunction ha \(sfi = (0x[0-9a-f]+)\)>\]$/, (m, s) => print(s));
    assert.notEqual(next, line);
    return { text: kept(CA, line, next), payload: next.slice(next.indexOf('heap object: ')) };
}
const jsRow = (ir, print, target) => irRow(ir, 'v26.8.2', calleeCase(print).text,
    keyed(swapKey(goldenKeys(CA), 'JSCall [JS:js-call:r1s2i6f1] target=ha', `JSCall [JS:js-call:r1s2i6f1] target=${target}`)));
const k2byte = (ir) => jsRow(ir, (s) => `<JSFunction h-a (sfi = ${s})>]`, 'h?a');
const k2dyn = (ir) => jsRow(ir, (s) => `<JSFunction (sfi = ${s})>]`, 'dyn');
function k2sfi(ir) {
    const c = calleeCase((s) => `<JSFunction ha (sfi = 0x1) (sfi = ${s})>]`);
    return irRow(ir, 'v26.8.2', c.text, refused(`a JS call whose callee constant has no readable name: ${c.payload.slice(0, 80)}`));
}
function k3(ir) {
    const k = `Call [Code:StackGuardWithGap:r1s1i5f1] ${STUB}`;
    return irRow(ir, 'v26.8.2', kept(CA, '<Code BUILTIN CEntry_Return1_ArgvOnStack_NoBuiltinExit>', '<Code BUILTIN Other_Stub2>'),
        keyed(swapKey(goldenKeys(CA), k, 'Call [Code:StackGuardWithGap:r1s1i5f1] stub=Other_Stub2')));
}
// node 22: one negated DeoptimizeIf [1, ..] turned [0, ..], and the plain one turned [1, ..] in a second case
function k5(ir) {
    const g = goldenKeys(CI22), neg = 'DeoptimizeIf [negated]', plain = 'DeoptimizeIf [plain]';
    return irRow(ir, 'v22.23.5', kept(CI22, '[1, 0x756583dc70]', '[0, 0x756583dc70]'), keyed(swapKey(g, neg, plain)))
        ?? irRow(ir, 'v22.23.5', kept(CI22, '[0, 0x756583fd88]', '[1, 0x756583fd88]'), keyed(swapKey(g, plain, neg)));
}
const sizeRow = (ir) => irRow(ir, 'v26.8.2', read(F2, 'stdout'), keyed(goldenKeys(F2)));
const sizeDyn = (ir) => irRow(ir, 'v26.8.2', kept(F2, '36: Constant()[word64: 64]', '36: Constant()[external: 0x3e <x>]'),
    keyed(swapKey(goldenKeys(F2), 'AllocCall AllocateInYoungGeneration size=64', 'AllocCall AllocateInYoungGeneration size=dyn')));

const noVerdict = (ir, text, why, units = 1) => irRow(ir, 'v26.8.2', text, refused(why, units));
const WANT = '----- V8.TFTurboshaftSpecialRPOScheduling -----';
const whole = () => read(F1, 'stdout');
const osr = (ir) => noVerdict(ir, kept(F1, '3: Parameter()[1]', '3: OsrValue()[1]'), 'OSR compile of target');
const banner = (ir) => noVerdict(ir, once(whole(), WANT, '----- V8.TFTurboshaftSomethingElse -----'),
    `unknown banner on the last Turboshaft section: ----- V8.TFTurboshaftSomethingElse ----- (want ${WANT})`);
const ascii = (ir) => noVerdict(ir, kept(CA, DI, DI.replace('INVALID', 'INVAL' + String.fromCharCode(0xc3, 0x89) + 'D')),
    'a non-ASCII byte in a key: DeoptimizeIf [negated, WrongCallTarget, FeedbackSource(INVAL??D)]');

test('K1 / K3: size from operand 2, size=dyn, one stub Call kind', { skip }, () => {
    const { ir } = progs();
    assert.equal(sizeRow(ir), null);
    assert.equal(sizeDyn(ir), null);
    assert.equal(k3(ir), null);
});
test('N1 / N2 / N3: an address, an id and blanks inside a key normalise', { skip }, () => {
    const { ir } = progs();
    assert.equal(n1(ir), null);
    assert.equal(n2(ir), null);
    assert.equal(n3(ir), null);
});
test('K2: a byte outside the class is ?, a nameless callee is dyn, a name holding sfi text is X', { skip }, () => {
    const { ir } = progs();
    assert.equal(k2byte(ir), null);
    assert.equal(k2dyn(ir), null);
    assert.equal(k2sfi(ir), null);
});
test('K5: node 22 [1, is negated and [0, is plain', { skip }, () => { assert.equal(k5(progs().ir), null); });
test('NO-VERDICT: OSR, another / missing / doubled banner, no Turboshaft, no codegen, late graph', { skip }, () => {
    const { ir } = progs();
    assert.equal(osr(ir), null);
    assert.equal(banner(ir), null);
    assert.equal(noVerdict(ir, once(whole(), `${WANT}\n`, ''),
        `unknown banner on the last Turboshaft section: ----- V8.TFTurboshaftDecompressionOptimization ----- (want ${WANT})`), null, 'missing');
    const cg = '----- Instruction sequence after instruction selection -----';
    assert.equal(noVerdict(ir, once(whole(), cg, `${WANT}\n${cg}`), `the banner ${WANT} is printed 2 time(s), want 1`), null, 'twice');
    const noTs = whole().split('\n').map((l) => l.replace(/^ *(MERGE|BLOCK|LOOP) B/, 'x$1 B')).join('\n');
    assert.equal(noVerdict(ir, noTs, 'no Turboshaft section'), null);
    assert.equal(noVerdict(ir, whole().split('----- Instruction sequence ').join('----- Instruction seq '),
        'no Instruction sequence section (codegen)'), null);
    const fin = 'Finished compiling method target using TurboFan';
    assert.equal(noVerdict(ir, once(whole(), fin, `----- V8.TFLateGraph -----\n${fin}`),
        'a graph section after the Instruction sequence: ----- V8.TFLateGraph -----'), null);
});
test('NO-VERDICT: two units, another Begin name, undefined operand, repeated / falling id, torn line', { skip }, () => {
    const { ir } = progs();
    assert.equal(noVerdict(ir, whole() + whole(), TWO_UNITS, 2), null);
    const begin = 'Begin compiling method target using TurboFan';
    assert.equal(noVerdict(ir, once(whole(), begin, 'Begin compiling method other using TurboFan'),
        'the unit is not target: Begin compiling method other using TurboFan'), null);
    assert.equal(noVerdict(ir, kept(F2, 'Call(#34, #36)', 'Call(#34, #9999)'), 'an op reads #9999, which the graph never defines'), null);
    assert.equal(noVerdict(ir, kept(F1, ' 27: Goto()', ' 6: Goto()'), 'op id 6 is printed twice in the graph'), null);
    assert.equal(noVerdict(ir, kept(F1, ' 9: Constant()', ' 5: Constant()'), 'op id 5 goes down inside a block'), null);
    const torn = kept(F1, '1: Parameter()[0, %this]', '1: Parameter()[0, %th');
    const lines = torn.split('\n');
    const [a, b] = keptRange(lines, 'v26.8.2');
    const i = lines.slice(a, b).indexOf('    1: Parameter()[0, %th');
    assert.ok(i >= 0);
    assert.equal(noVerdict(ir, torn, `line ${i + 1} of the graph is not a whole op line:     1: Parameter()[0, %th`), null);
});
test('NO-VERDICT: 0 units, no fn / want / nwant, another Finished name, a banner that opens twice, a banner that cuts', { skip }, () => {
    const { ir } = progs();
    assert.equal(noVerdict(ir, '', '0 units', 0), null);
    for (const v of [{ fn: '' }, { want: '' }, { nwant: 0 }]) {
        const r = awk(ir, { fn: 'target', ...BANNER('v26.8.2'), ...v }, whole());
        assert.equal(diff(r, r.stdout, refused('no fn, want or nwant given')), null, JSON.stringify(v));
    }
    const fin = 'Finished compiling method target using TurboFan';
    assert.equal(noVerdict(ir, once(whole(), fin, 'Finished compiling method other using TurboFan'),
        'the unit does not end as target: Finished compiling method other using TurboFan'), null);
    const W22 = `----- ${BANNER('v22.23.5').want} -----`;
    assert.equal(irRow(ir, 'v22.23.5', once(read('v22.23.5/fold-1', 'stdout'), `${W22}\n--- BLOCK`, `${W22}\nMERGE B0\n--- BLOCK`),
        refused(`the banner ${W22} opens 2 Turboshaft sections, want 1`)), null);
    assert.equal(noVerdict(ir, kept(F1, ' 109: Return', '\n----- x -----\n 109: Return'), 'a banner cuts the last Turboshaft section: ----- x -----'), null);
});
test('NO-VERDICT: non-ASCII in a key, a stub Call with no builtin; non-ASCII in a DidntThrow line is legal', { skip }, () => {
    const { ir } = progs();
    assert.equal(ascii(ir), null);
    const e = String.fromCharCode(0xc3, 0x89);
    const lines = read(CA, 'stdout').split('\n');
    const [a, b] = keptRange(lines, 'v26.8.2');
    const dt = lines.slice(a, b).find((l) => l.includes('DidntThrow(#19)'));
    assert.equal(irRow(ir, 'v26.8.2', kept(CA, dt, dt.replace('i a', `i ${e}`)), keyed(goldenKeys(CA))), null);
    assert.equal(noVerdict(ir, kept(CA, 'Call(#18, #5,', 'Call(#7, #5,'),
        'stub Call with no builtin name: Call(#7, #5, #15, #16, #17, #7)[Code:StackGuardWithGap:r1s1i5f1]'), null);
});

// =====================================================================================================================
// 5. the last Turboshaft section wins
// =====================================================================================================================
const lastRow = (ir) => irRow(ir, 'v26.8.2', whole(), keyed(goldenKeys(F1)));
// one section of fold-1 as a unit of its own, under the want banner
function oneSection(name) {
    const lines = whole().split('\n');
    const a = lines.indexOf(`----- V8.TFTurboshaft${name} -----`);
    assert.ok(a >= 0, name);
    let b = a + 1;
    while (!/^(----- |--- )/.test(lines[b])) b++;
    return ['Begin compiling method target using TurboFan', WANT, ...lines.slice(a + 1, b),
        '----- Instruction sequence x -----', 'Finished compiling method target using TurboFan', ''].join('\n');
}
test('last section wins: fold-1 v26.8.2 holds 3 Turboshaft sections of distinct keys, the golden is the last', { skip }, () => {
    const { ir } = progs();
    // T0 (a) / sections.tsv: v26.8.2 fold-1 whole sections BuildGraph = A4, MachineLowering = B6, kept = D5
    const sets = [['BuildGraph', 4], ['MachineLowering', 6], ['SpecialRPOScheduling', 5]].map(([name, n]) => {
        const r = runIr(ir, 'v26.8.2', oneSection(name));
        const keys = r.stdout.split('\n').filter((l) => l.startsWith('KEY\t')).sort();
        assert.equal(keys.length, n, `${name}: ${r.stdout}`);
        return keys.join('\n');
    });
    assert.equal(new Set(sets).size, 3);
    assert.equal(lastRow(ir), null);
});

// =====================================================================================================================
// 6. the hot region, read as text (a proxy: nothing is timed)
// =====================================================================================================================
const HOT_REGEX = ['/^Begin compiling method /', '/^Finished compiling method /', '/^----- /', '/^--- /',
    '/^----- Instruction sequence /', '/^ *(MERGE|BLOCK|LOOP) B[0-9]/'];
// strings and comments removed, regex literals replaced by R and collected
function strip(code) {
    const regexes = [];
    const re = /"(?:\\.|[^"\\\n])*"|#[^\n]*|(^|[~(,!{};]|\|\||&&)([ \t]*)(\/(?:\\.|\[\^?\]?(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/)/gm;
    const out = code.replace(re, (m, pre, sp, lit) => {
        if (lit !== undefined) { regexes.push(lit); return `${pre}${sp}R`; }
        return m.startsWith('"') ? 'S' : '';
    });
    return { out, regexes };
}
function hotProblems(ir) {
    const parts = ir.split(/^# @@ir-hot-(?:begin|end)$/m);
    const b = ir.split('\n').filter((l) => l === '# @@ir-hot-begin').length;
    const e = ir.split('\n').filter((l) => l === '# @@ir-hot-end').length;
    if (b !== 1 || e !== 1 || parts.length !== 3) return ['marker pair'];
    const p = [], hot = strip(parts[1]), code = hot.out;
    if (/\b(for|while|do)\b/.test(code)) p.push('loop');
    if (/\b(sub|gsub|split|match|substr|index|sprintf|length|tolower|toupper)\b/.test(code)) p.push('string function');
    if (/\b(print|printf|getline)\b/.test(code)) p.push('output');
    const stores = code.match(/\b\w+\[[^\]]*\]\s*(=(?!=)|[-+*/%^]=|\+\+|--)/g) ?? [];
    if (stores.length !== 1) p.push(`array stores ${stores.length}`);
    for (const r of hot.regexes) if (!HOT_REGEX.includes(r)) p.push(`regex ${r}`);
    if (code.includes('/')) p.push('unread slash');
    let depth = 0;
    for (const line of strip(parts[0] + parts[2]).out.split('\n')) {
        if (depth === 0 && line.trim() !== '' && !/^(function |BEGIN |END )/.test(line)) p.push(`main rule outside: ${line.trim()}`);
        for (const c of line) depth += c === '{' ? 1 : c === '}' ? -1 : 0;
    }
    return p;
}
test('hot region: no loop, string function or output, one array store, only the listed regexes; controls', { skip }, () => {
    const { ir } = progs();
    assert.deepEqual(hotProblems(ir), []);
    const begin = '# @@ir-hot-begin\n', end = '# @@ir-hot-end';
    const close = 'insec = 0; ts = 0; n = 0';
    const controls = [
        ['copy loop', once(ir, close, `for (i = 1; i <= n; i++) K2[i] = L[g, i]\n  ${close}`), ['loop', 'array stores 2']],
        ['copy loop without blanks', once(ir, close, `for(i=1;i<=n;i++) K2[i]=L[g,i]\n  ${close}`), ['loop', 'array stores 2']],
        ['rule after hot-end', once(ir, end, `${end}\n{ sub(/\\r$/, "") }`), ['main rule outside: { sub(R, S) }']],
        ['per-line OsrValue', once(ir, begin, `${begin}/OsrValue/ { o = 1 }\n`), ['regex /OsrValue/']],
        ['per-line print', once(ir, begin, `${begin}{ print "RAW", $0 }\n`), ['output']],
    ];
    for (const [what, text, want] of controls) assert.deepEqual(hotProblems(text), want, what);
});

// =====================================================================================================================
// 7. seam twins: one exact-once edit of the awk text, red on its own row
// =====================================================================================================================
// 'survived' (the row passed), 'broken' (awk did not run the program) or 'killed'
function judgeTwin(which, text, row) {
    const probe = which === 'ir' ? runIr(text, 'v26.8.2', read(F1, 'stdout')) : runForge(text, read(F1, 'log'));
    const spoke = which === 'ir' ? /^UNITS\t\d+$/m.test(probe.stdout) : probe.stdout !== '';
    if (probe.status !== 0 || !spoke) return 'broken';
    return row(text) === null ? 'survived' : 'killed';
}
const K5_LINES = '  if (op == "DeoptimizeIf" && raw ~ /^\\[1[],]/) return "DeoptimizeIf [negated]"\n'
    + '  if (op == "DeoptimizeIf" && raw ~ /^\\[0[],]/) return "DeoptimizeIf [plain]"\n';
const IR_TWINS = [
    ['N1 dropped', 'gsub(/0x[0-9a-fA-F]+/, "0xADDR", s); ', '', n1],
    ['N2 dropped', 'gsub(/#[0-9]+/, "#ID", s); ', '', n2],
    ['N3 dropped', 'gsub(/[ \\t]+/, " ", s)', '', n3],
    ['K5 v22 lines dropped', K5_LINES, '', k5],
    ['OSR guard dropped', 'if (osr) { x("OSR compile of " fn); return }', '', osr],
    ['ASCII guard dropped', 'if (s ~ /[^ -~]/) x("a non-ASCII byte in a key: " clean(s))\n    else if', 'if', ascii],
    ['banner check dropped', 'if (kept_b != wantln) { x(', 'if (0) { x(', banner],
    ['K2 ? rule dropped', 'gsub(/[^A-Za-z0-9_$.]/, "?", c)', '', k2byte],
    ['K1 operand 2 ignored', 's = operand(r, 2)', 's = ""', sizeRow],
    ['stub= dropped', 'return "Call " meta " stub=" c', 'return "Call " meta', k3],
    ['swap keeps the first', 'if (ts) { kept = g;', 'if (ts && !kept) { kept = g;', lastRow],
    ['swap keeps the second', 'if (ts) { kept = g;', 'if (ts && nsec++ < 2) { kept = g;', lastRow],
];
for (const [name, from, to, row] of IR_TWINS) {
    test(`twin, IR_AWK ${name}: the row passes on the root and fails on the copy`, { skip }, () => {
        const { ir } = progs();
        assert.equal(row(ir), null, 'the unmutated row');
        assert.equal(judgeTwin('ir', once(ir, from, to), row), 'killed');
    });
}
test('twin, the swap copies fail for the named reason: the banner of the section they kept', { skip }, () => {
    const { ir } = progs();
    for (const [n, section] of [[10, 'BuildGraph'], [11, 'MachineLowering']]) {
        const [, from, to] = IR_TWINS[n];
        const why = `unknown banner on the last Turboshaft section: ----- V8.TFTurboshaft${section} ----- (want ${WANT})`;
        assert.equal(noVerdict(once(ir, from, to), whole(), why), null, section);
    }
});
const starRow = (forge) => forgeRow(forge, read(F1, 'log'), '1\n');
const FORGE_TWINS = [
    ["marker *' dropped", '($9 == "*" || $9 == "*\\047")', '($9 == "*")', starRow],
    ['whole-record check dropped', 'if (NF != 9 || !($9 in mk) || $3 !~ /^[0-9]+$/ || $5 !~ /^0x[0-9a-fA-F]+$/ || '
        + '$6 !~ /^[0-9]+$/ || $8 !~ /^0x[0-9a-fA-F]+$/) {', 'if (0) {', cutRecordRow],
];
for (const [name, from, to, row] of FORGE_TWINS) {
    test(`twin, FORGE_AWK ${name}: the row passes on the root and fails on the copy`, { skip }, () => {
        const { forge } = progs();
        assert.equal(row(forge), null, 'the unmutated row');
        assert.equal(judgeTwin('forge', once(forge, from, to), row), 'killed');
    });
}
test('broken-build control: a planted syntax error reads as broken, never as killed', { skip }, () => {
    const { ir, forge } = progs();
    const irBad = once(ir, 'function judge(', 'function (');
    assert.equal(judgeTwin('ir', irBad, osr), 'broken');
    assert.doesNotMatch(runIr(irBad, 'v26.8.2', whole()).stdout, /^UNITS\t/m);
    assert.equal(judgeTwin('forge', `function (\n${forge}`, starRow), 'broken');
});
