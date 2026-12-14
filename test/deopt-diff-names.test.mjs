// test/deopt-diff-names.test.mjs -- DEOPT_AWK of ../deopt-diff.sh run straight through `awk` (l9-u1 T4; PLAN.md SPEC,
// X texts, MUTANTS; PLAN-ADDENDUM A-1, A-8). No node, no bash: the program text is cut out of the BUILT root
// (`DEOPT_AWK='` ... `'`), then fed canned V8 trace text built from the shapes V8 prints (see test/fixtures/deopt-diff).
// Every expected output below is derived from PLAN.md (rule order 1-7, "whole" tails, X texts) by hand, never by running
// the engine. Output record shapes (unchanged by the unit): `I fn@KIND<TAB>reason`, `D fn@TIER<TAB>kind (reason)`,
// `E fn@TARGET`, `X why`.
// Rows: O1-O4 (the MAGLEV drop is per EVENT), Y1-Y9 (X1, X2, forged tail, own reason, X4, X5, glued head, natural names,
// the --always-turbofan ending), L1 (a documented limit, pinned).
// Mutants: each row of MUTANTS replaces ONE anchored text of DEOPT_AWK and must change the output of its named row to
// the exact text given (a crash, rc != 0, is never a kill); a planted syntax error must classify as a crash.
// Mutant anchors are exact texts of the built DEOPT_AWK (each must match once).
// Last: 0 X over every tracked fixture (test/fixtures/deopt-diff/node-26.8.2/*.txt) for every function name in it.
// Spawns: capSync only (test/spawn-cap.mjs); `awk` is the host's awk (POSIX features only are used by the program).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', 'deopt-diff.sh');
const FIXDIR = join(HERE, 'fixtures', 'deopt-diff', 'node-26.8.2');
const AWK_CAP = 20000;
const skip = process.platform === 'win32' ? 'awk row: POSIX hosts only' : false;

// ---- the program, cut out of the root ---------------------------------------------------------------------------------
const rootText = readFileSync(ROOT, 'latin1');
const A0 = "\nDEOPT_AWK='\n";
function extract(text) {
    const i = text.indexOf(A0);
    assert.ok(i >= 0 && text.indexOf(A0, i + 1) < 0, 'DEOPT_AWK=\' appears exactly once');
    const s = i + A0.length;
    const e = text.indexOf("\n'\n", s);
    assert.ok(e > s, 'DEOPT_AWK closes with a lone quote line');
    return text.slice(s, e + 1);
}
const PROG = extract(rootText);
test('P0 the program starts with `function names(` (anchor AWK0) and holds no quote', () => {
    assert.ok(PROG.startsWith('function names('), PROG.slice(0, 40));
    assert.ok(!PROG.includes("'"), 'a single quote would end the shell quoting');
});

// ---- running it -------------------------------------------------------------------------------------------------------
function runAwk(prog, fn, lines) {
    const r = capSync('awk', ['-v', `fn=${fn}`, prog], { encoding: 'utf8', input: lines.join('\n') + '\n', maxBuffer: 1 << 24 },
        AWK_CAP, `awk DEOPT_AWK fn=${fn}`);
    const out = String(r.stdout);
    return { rc: r.status, err: String(r.stderr), out: out === '' ? [] : out.replace(/\n$/, '').split('\n') };
}
// 'ok' (rc 0), 'crash' (rc != 0: a mutant with a syntax error is not a kill)
function classify(r) { return r.rc === 0 ? 'ok' : 'crash'; }
// a mutant is KILLED iff the program ran (rc 0) and printed something different from the good text
function killed(r, good) { return classify(r) === 'ok' && JSON.stringify(r.out) !== JSON.stringify(good); }

// ---- canned V8 text ---------------------------------------------------------------------------------------------------
const W = 'dependent prototype chain changed';
const M = (kind, id, nm = 'f', sfi = '0x2a', why = W) =>
    `[marking dependent code 0x1f <Code ${kind}> (${sfi} <SharedFunctionInfo ${nm}>) (opt id ${id}) for deoptimization, reason: ${why}]`;
const CMPL = (nm, tgt = 'TURBOFAN_JS', osr = '') => `[completed compiling 0x9 <JSFunction ${nm} (sfi = 0x2a)> (target ${tgt})${osr} - took 0.1, 0.2, 0.3 ms]`;
const CMPI = (nm, tgt = 'TURBOFAN_JS') => `[compiling method 0x9 <JSFunction ${nm} (sfi = 0x2a)> (target ${tgt}), mode: ConcurrencyMode::kSynchronous]`;
const MARK = (nm) => `[marking 0x9 <JSFunction ${nm} (sfi = 0x2a)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: hot and stable]`;
const MANU = (nm) => `[manually marking 0x9 <JSFunction ${nm} (sfi = 0x2a)> for optimization to TURBOFAN_JS, ConcurrencyMode::kSynchronous]`;
const BEG = (nm, why = 'not a Smi') =>
    `[bailout (kind: deopt-eager, reason: ${why}): begin. deoptimizing 0x9 <JSFunction ${nm} (sfi = 0x2a)>, 0x8 <Code TURBOFAN_JS>, opt id 1, bytecode offset 2, deopt exit 0, FP to SP delta 32, caller SP 0x7, pc 0x6]`;
const END = '[bailout end. code_invalidation: invalidated, took 0.263 ms]';
const TAB = '\t';
const IR = (kind, nm = 'f', why = W) => `I ${nm}@${kind}${TAB}${why}`;
const DR = (nm = 'f', why = 'not a Smi') => `D ${nm}@TURBOFAN_JS${TAB}deopt-eager (${why})`;
const ER = (nm = 'f', t = 'TURBOFAN_JS') => `E ${nm}@${t}`;
const X1 = 'X compile: torn trace line';
const X2 = 'X compile: a second (sfi = in the line';
const X4 = 'X bailout: trace line inside a bailout record';
const X5 = 'X bailout: end line without a begin line';

// ---- rows: [id, fn, input lines, exact output lines] -------------------------------------------------------------------
const ROWS = [];
const row = (id, fn, lines, out) => ROWS.push({ id, fn, lines, out });
// O1: a MAGLEV record is dropped only inside one event that also holds a TURBOFAN(_JS) record, same sfi, same reason, higher id
row('O1a maglev then turbofan', 'f', [M('MAGLEV', 1), M('TURBOFAN_JS', 2)], [IR('TURBOFAN_JS')]);
row('O1b turbofan then maglev', 'f', [M('TURBOFAN_JS', 2), M('MAGLEV', 1)], [IR('TURBOFAN_JS')]);
row('O1c two maglev lines', 'f', [M('MAGLEV', 1), M('MAGLEV', 2), M('TURBOFAN_JS', 3)], [IR('TURBOFAN_JS')]);
row('O1d name with a space (get value)', 'get value', [M('MAGLEV', 1, 'get value'), M('TURBOFAN_JS', 2, 'get value')], [IR('TURBOFAN_JS', 'get value')]);
row('O1e at sign in the reason', 'f', [M('MAGLEV', 1, 'f', '0x2a', 'a@b'), M('TURBOFAN_JS', 2, 'f', '0x2a', 'a@b')], [IR('TURBOFAN_JS', 'f', 'a@b')]);
row('O1f kind TURBOFAN drops too', 'f', [M('MAGLEV', 1), M('TURBOFAN', 2)], [IR('TURBOFAN')]);
// O2: kept
row('O2a equal opt id', 'f', [M('MAGLEV', 2), M('TURBOFAN_JS', 2)], [IR('MAGLEV'), IR('TURBOFAN_JS')]);
row('O2b lower opt id', 'f', [M('MAGLEV', 5), M('TURBOFAN_JS', 3)], [IR('MAGLEV'), IR('TURBOFAN_JS')]);
row('O2c other sfi', 'f', [M('MAGLEV', 1, 'f', '0x2a'), M('TURBOFAN_JS', 2, 'f', '0x2b')], [IR('MAGLEV'), IR('TURBOFAN_JS')]);
row('O2d other reason', 'f', [M('MAGLEV', 1, 'f', '0x2a', 'r1'), M('TURBOFAN_JS', 2, 'f', '0x2a', 'r2')], [IR('MAGLEV', 'f', 'r1'), IR('TURBOFAN_JS', 'f', 'r2')]);
row('O2e kind MAGLEV_X is not MAGLEV', 'f', [M('MAGLEV_X', 1), M('TURBOFAN_JS', 2)], [IR('MAGLEV_X'), IR('TURBOFAN_JS')]);
row('O2f kind TURBOFAN_X is not TURBOFAN', 'f', [M('MAGLEV', 1), M('TURBOFAN_X', 2)], [IR('MAGLEV'), IR('TURBOFAN_X')]);
row('O2g alone', 'f', [M('MAGLEV', 1)], [IR('MAGLEV')]);
row('O2h two MAGLEV records, no newer code', 'f', [M('MAGLEV', 1), M('MAGLEV', 2)], [IR('MAGLEV'), IR('MAGLEV')]);
row('O1h opt ids compare as numbers (10 above 9)', 'f', [M('TURBOFAN_JS', 10), M('MAGLEV', 9)], [IR('TURBOFAN_JS')]);
// O3: a group is one unbroken run of marking lines
row('O3a compile line between', 'f', [M('MAGLEV', 1), CMPL('f'), M('TURBOFAN_JS', 2)], [IR('MAGLEV'), ER(), IR('TURBOFAN_JS')]);
row('O3b whole bailout of another fn between', 'f', [M('MAGLEV', 1), BEG('g'), END, M('TURBOFAN_JS', 2)], [IR('MAGLEV'), IR('TURBOFAN_JS')]);
row('O3c marking line of another fn between', 'f', [M('MAGLEV', 1), M('TURBOFAN_JS', 7, 'other', '0x3c'), M('TURBOFAN_JS', 2)], [IR('TURBOFAN_JS')]);
row('O3d marker and code-dump lines between', 'f', [M('MAGLEV', 1), '@@LITE-MARK 5', ';;; deoptimize at <a:1:1>, not a Smi', M('TURBOFAN_JS', 2)], [IR('TURBOFAN_JS')]);
row('O4c X waits with the held I', 'f', [M('MAGLEV', 1), M('TURBOFAN_JS', 3, 'f', '0x2a', '')], [IR('MAGLEV'), 'X marking: empty reason or a tab']);
// O1g/O3e/O4d: the r1b breaks (TOP is the HIGHEST turbofan id; an event ends the hold AND its TOP; an X slot is not a MAGLEV)
row('O1g highest turbofan id wins, not the last', 'f', [M('TURBOFAN_JS', 3), M('TURBOFAN_JS', 1), M('MAGLEV', 2)], [IR('TURBOFAN_JS'), IR('TURBOFAN_JS')]);
row('O3e a turbofan id of the last event is not kept', 'f', [M('TURBOFAN_JS', 5), CMPL('f'), M('MAGLEV', 2)], [IR('TURBOFAN_JS'), ER(), IR('MAGLEV')]);
row('O4d an X in a slot a MAGLEV record used before is kept', 'f',
    [M('TURBOFAN_JS', 5, 'f', '0x2c', 'zz'), M('MAGLEV', 1), CMPL('f'), M('TURBOFAN_JS', 9), M('TURBOFAN_JS', 3, 'f', '0x2a', '')],
    [IR('TURBOFAN_JS', 'f', 'zz'), IR('MAGLEV'), ER(), IR('TURBOFAN_JS'), 'X marking: empty reason or a tab']);
row('Y9 always-turbofan manual marking line is whole', 'f', ['[manually marking 0x9 <JSFunction f (sfi = 0x2a)> for optimized recompilation because --always-turbofan]'], []);
// L1: a documented limit (PLAN -h "Not detected": a name that forges a complete, balanced begin / end pair): outside any
// bailout record, after V8's own `;;; deoptimize at <` text, the pair reads as a real D. Pinned, not endorsed.
row('L1 limit pin: forged balanced pair after ;;; deoptimize at <', 'f', [';;; deoptimize at <a', BEG('f'), END, '>, not a Smi'], [DR()]);
// O4: record order E / D / I / X is the order of the text
row('O4a E I D I', 'f', [CMPL('f'), M('MAGLEV', 1), BEG('f'), END, M('TURBOFAN_JS', 2)], [ER(), IR('MAGLEV'), DR(), IR('TURBOFAN_JS')]);
row('O4b held I then X', 'f', [M('MAGLEV', 1), '[completed compiling 0x9 <JSFunction f (sfi = 0x2a)> (target: TURBOFAN_JS) - took 1 ms]'],
    [IR('MAGLEV'), 'X completed compiling: target']);
// Y1: X1 for every prefix, for fn = f (the line names another function) and fn = foo (the line names fn)
const TORN = {
    marking: '[marking 0x9 <JSFunction foo', manual: '[manually marking 0x9 <JSFunction foo',
    compiling: '[compiling method 0x9 <JSFunction foo', completed: '[completed compiling 0x9 <JSFunction foo',
    disabled: '[disabled optimization for 0x9 <SharedFunctionInfo foo',
};
for (const [k, t] of Object.entries(TORN)) {
    row(`Y1 ${k} torn, fn f`, 'f', [t], [X1]);
    row(`Y1 ${k} torn, fn foo`, 'foo', [t], k === 'completed' ? ['X completed compiling: malformed function'] : [X1]);
}
row('Y1 disabled whole, no X', 'f', ['[disabled optimization for 0x9 <SharedFunctionInfo foo>, reason: Optimization is always disabled]'], []);
// Y2: a second ` (sfi = ` in a line of one of the five prefixes
const TWO = ' (sfi = 0x1)> b';
row('Y2 marking', 'f', [`[marking 0x9 <JSFunction a${TWO} (sfi = 0x2a)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: hot and stable]`], [X2]);
row('Y2 manually marking', 'f', [`[manually marking 0x9 <JSFunction a${TWO} (sfi = 0x2a)> for optimization to TURBOFAN_JS, ConcurrencyMode::kSynchronous]`], [X2]);
row('Y2 compiling', 'f', [`[compiling method 0x9 <JSFunction a${TWO} (sfi = 0x2a)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]`], [X2]);
row('Y2 completed', 'f', [`[completed compiling 0x9 <JSFunction a${TWO} (sfi = 0x2a)> (target TURBOFAN_JS) - took 0.1, 0.2, 0.3 ms]`], [X2]);
row('Y2 disabled', 'f', [`[disabled optimization for 0x9 <SharedFunctionInfo a${TWO} (sfi = 0x2a)>, reason: Optimization is always disabled]`], [X2]);
row('Y2 control: one sfi, whole lines, no X', 'f', [MARK('a'), MANU('a'), CMPI('a'), CMPL('a')], []);
// Y3: a completed line that ends like a compiling line is not whole (a name cannot forge its own tail)
row('Y3 completed with the compiling tail', 'f', ['[completed compiling 0x9 <JSFunction foo (sfi = 0x2a)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]'], [X1]);
row('Y3 compiling with the completed tail', 'f', ['[compiling method 0x9 <JSFunction foo (sfi = 0x2a)> (target TURBOFAN_JS) - took 0.1, 0.2, 0.3 ms]'], [X1]);
row('Y3 marking with the compiling tail', 'f', ['[marking 0x9 <JSFunction foo (sfi = 0x2a)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]'], [X1]);
row('Y3 control: compiling with its own tail', 'f', [CMPI('foo')], []);
// Y4: a completed line naming fn keeps its own reason
row('Y4 completed naming fn keeps its reason', 'f', ['[completed compiling 0x9 <JSFunction f (sfi = 0x2a)> (target: TURBOFAN_JS) - took 1 ms]'], ['X completed compiling: target']);
// Y5: any line starting with `[` inside a bailout record is X
row('Y5 marking line inside', 'f', [BEG('f'), M('TURBOFAN_JS', 2)], [DR(), X4]);
row('Y5 compile line inside', 'f', [BEG('f'), CMPL('f')], [DR(), X4]);
row('Y5 other bracket line inside', 'f', [BEG('f'), '[something else]'], [DR(), X4]);
row('Y5 second head inside', 'f', [BEG('f'), BEG('f')], [DR(), X4]);
row('Y5 control: closed first', 'f', [BEG('f'), END, M('TURBOFAN_JS', 2)], [DR(), IR('TURBOFAN_JS')]);
// Y6: an end line with no open record
row('Y6 end alone', 'f', [END], [X5]);
row('Y6 end forge shape', 'f', [BEG('g'), END, M('TURBOFAN_JS', 2), END], [IR('TURBOFAN_JS'), X5]);
row('Y6 control: two whole records', 'f', [BEG('f'), END, BEG('f'), END], [DR(), DR()]);
// Y7: a bailout head glued after other output opens a record, also after an end line
row('Y7 glued head opens', 'f', ['....' + BEG('g'), CMPL('f')], [X4]);
row('Y7 glued head after an end line reopens', 'f', [BEG('g'), END + '....' + BEG('g'), CMPL('f')], [X4]);
row('Y7 a glued end line does not close', 'f', [BEG('g'), '....' + END, CMPL('f')], [X4]);
row('Y7 control: gluebase', 'f', ['....' + BEG('g'), END, CMPL('f')], [ER()]);
// Y8: natural names are not X
for (const nm of ['ul > li', 'a [b] c', '[Symbol.iterator]']) {
    row(`Y8 name ${nm}`, nm, [MARK(nm), MANU(nm), CMPI(nm), CMPL(nm)], [ER(nm)]);
}
row('Y8 anonymous function, fn target', 'target', [MARK(''), MANU(''), CMPI(''), CMPL('')], []);
row('Y8 OSR', 'f', ['[compiling method 0x9 <JSFunction f (sfi = 0x2a)> (target TURBOFAN_JS) OSR, mode: ConcurrencyMode::kSynchronous]', CMPL('f', 'TURBOFAN_JS', ' OSR')], [ER('f', 'TURBOFAN_JS-OSR')]);

for (const c of ROWS) {
    test(`R ${c.id}`, { skip }, () => {
        const r = runAwk(PROG, c.fn, c.lines);
        assert.equal(r.rc, 0, `awk exited ${r.rc}: ${r.err}`);
        assert.deepEqual(r.out, c.out, c.id);
    });
}
test('R coverage floor: >= 50 canned rows, each of O1-O4 and Y1-Y8 present', () => {
    assert.ok(ROWS.length >= 50, `rows: ${ROWS.length}`);
    for (const p of ['O1', 'O2', 'O3', 'O4', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7', 'Y8']) {
        assert.ok(ROWS.some((c) => c.id.startsWith(p + ' ') || c.id.startsWith(p)), `no row ${p}`);
    }
});

// ---- crash control ----------------------------------------------------------------------------------------------------
test('K the planted syntax error reads as a crash (rc != 0), not as a kill', { skip }, () => {
    const bad = PROG + '\n{ if ( }\n';
    const r = runAwk(bad, 'f', [M('MAGLEV', 1), M('TURBOFAN_JS', 2)]);
    assert.equal(classify(r), 'crash', `rc ${r.rc}`);
    assert.equal(killed(r, [IR('TURBOFAN_JS')]), false);
    const ok = runAwk(PROG, 'f', [M('MAGLEV', 1), M('TURBOFAN_JS', 2)]);
    assert.equal(classify(ok), 'ok');
    assert.equal(killed(ok, [IR('TURBOFAN_JS')]), false);
    assert.equal(killed({ rc: 0, err: '', out: [] }, [IR('TURBOFAN_JS')]), true);
});

// ---- mutants ----------------------------------------------------------------------------------------------------------
// find = ONE exact text of DEOPT_AWK,
// repl = its replacement, got = the exact output the named row must show under the mutant (derived by hand from the
// mutated rule).
const DROP = 'if (HM[i] && (HK[i] in TOP) && TOP[HK[i]] > HO[i]) continue';
const KEYLINE = 'HK[NH] = a SUBSEP r';
const FLUSHLINE = 'substr($0, 1, 1) == "[" && substr($0, 1, 23) != "[marking dependent code" && NH > 0 { flush() }';
const OPENLINE = '/\\[bailout \\(kind: / { OPEN = 1 }';
const MUTANTS = [
    { id: 'm1', what: 'no sfi test in the drop (key = reason only)', row: 'O2c other sfi', find: KEYLINE, repl: 'HK[NH] = r', got: [IR('TURBOFAN_JS')] },
    { id: 'm2', what: 'no reason test in the drop (key = sfi only)', row: 'O2d other reason', find: KEYLINE, repl: 'HK[NH] = a', got: [IR('TURBOFAN_JS', 'f', 'r2')] },
    { id: 'm3', what: 'opt id compared with >=', row: 'O2a equal opt id', find: 'TOP[HK[i]] > HO[i]', repl: 'TOP[HK[i]] >= HO[i]', got: [IR('TURBOFAN_JS')] },
    { id: 'm3b', what: 'no opt id test', row: 'O2b lower opt id', find: DROP, repl: 'if (HM[i] && (HK[i] in TOP)) continue', got: [IR('TURBOFAN_JS')] },
    { id: 'm4', what: 'no flush (the old run-wide rule)', row: 'O3a compile line between', find: '&& NH > 0 { flush() }', repl: '&& NH > 0 && 0 { flush() }', got: [ER(), IR('TURBOFAN_JS')] },
    { id: 'm5', what: 'drop every MAGLEV', row: 'O2g alone', find: DROP, repl: 'if (HM[i]) continue', got: [] },
    { id: 'm6', what: 'never drop', row: 'O1a maglev then turbofan', find: DROP, repl: 'if (0) continue', got: [IR('MAGLEV'), IR('TURBOFAN_JS')] },
    { id: 'm7', what: 'flush on any line', row: 'O3c marking line of another fn between', find: FLUSHLINE, repl: 'NH > 0 { flush() }', got: [IR('MAGLEV'), IR('TURBOFAN_JS')] },
    { id: 'm8', what: 'kind by prefix (MAGLEV_X counts as MAGLEV)', row: 'O2e kind MAGLEV_X is not MAGLEV', find: 'HM[NH] = (t == "MAGLEV")', repl: 'HM[NH] = (substr(t, 1, 6) == "MAGLEV")', got: [IR('TURBOFAN_JS')] },
    { id: 'm8b', what: 'TURBOFAN by prefix (TURBOFAN_X counts as newer code)', row: 'O2f kind TURBOFAN_X is not TURBOFAN', find: '(t == "TURBOFAN_JS" || t == "TURBOFAN")', repl: '(substr(t, 1, 8) == "TURBOFAN")', got: [IR('TURBOFAN_X')] },
    { id: 'm9', what: 'no X2', row: 'Y2 marking', find: 'if (p > 0 && index(substr($0, p + 8), " (sfi = ") > 0) { x("compile: a second (sfi = in the line"); next }', repl: '', got: [] },
    { id: 'm10', what: 'no X1', row: 'Y1 marking torn, fn f', find: 'if (!cwhole($0) && !(substr($0, 1, 21) == "[completed compiling " && names($0))) { x("compile: torn trace line"); next }', repl: '', got: [] },
    { id: 'm10b', what: 'no X1 for the disabled prefix only', row: 'Y1 disabled torn, fn f', find: 'if (!cwhole($0) && !(substr', repl: 'if (!cwhole($0) && substr($0, 1, 9) != "[disabled" && !(substr', got: [] },
    { id: 'm11', what: 'loose tail on the completed line', row: 'Y3 completed with the compiling tail', find: String.raw`\(target [A-Z_]+\)( OSR)? - took .*\]$/`, repl: String.raw`.*\]$/`, got: [] },
    { id: 'm12', what: 'no INSIDE rule', row: 'Y5 marking line inside', find: 'OPEN && substr($0, 1, 1) == "[" { x("bailout: trace line inside a bailout record"); next }', repl: '', got: [DR(), IR('TURBOFAN_JS')] },
    { id: 'm13', what: 'no X5', row: 'Y6 end alone', find: '{ if (!OPEN) { x("bailout: end line without a begin line"); next } OPEN = 0 }', repl: '{ OPEN = 0 }', got: [] },
    { id: 'm14', what: 'OPEN only at line start', row: 'Y7 glued head opens', find: OPENLINE, repl: 'substr($0, 1, 16) == "[bailout (kind: " { OPEN = 1 }', got: [ER()] },
    { id: 'm15', what: 'the end line never reopens', row: 'Y7 glued head after an end line reopens', find: OPENLINE, repl: '/\\[bailout \\(kind: / && substr($0, 1, 13) != "[bailout end." { OPEN = 1 }', got: [ER()] },
    { id: 'm17', what: 'TOP = the last turbofan line, not the highest id', row: 'O1g highest turbofan id wins, not the last', find: '&& (!(HK[NH] in TOP) || o > TOP[HK[NH]])', repl: '', got: [IR('TURBOFAN_JS'), IR('TURBOFAN_JS'), IR('MAGLEV')] },
    { id: 'm18', what: 'TOP is not cleared at the end of an event', row: 'O3e a turbofan id of the last event is not kept', find: 'NH = 0; split("", TOP)', repl: 'NH = 0', got: [IR('TURBOFAN_JS'), ER()] },
    { id: 'm19', what: 'an X slot keeps the HM of the record that used it', row: 'O4d an X in a slot a MAGLEV record used before is kept', find: 'H[++NH] = "X " why; HM[NH] = 0 }', repl: 'H[++NH] = "X " why }', got: [IR('TURBOFAN_JS', 'f', 'zz'), IR('MAGLEV'), ER(), IR('TURBOFAN_JS')] },
    { id: 'm20', what: 'the old marking regex (no always-turbofan ending)', row: 'Y9 always-turbofan manual marking line is whole', find: String.raw`for (optimization to [A-Z_]+, ConcurrencyMode::k[A-Za-z]+(, reason: .*)?|optimized recompilation because --always-turbofan)\]$/`, repl: String.raw`for optimization to [A-Z_]+, ConcurrencyMode::k[A-Za-z]+(, reason: .*)?\]$/`, got: [X1] },
    { id: 'm16', what: 'an X is printed at once while I records are held', row: 'O4c X waits with the held I', find: 'function x(why) { if (NH > 0) { H[++NH] = "X " + why; HM[NH] = 0 } else print "X " why }'.replace('"X " + why', '"X " why'), repl: 'function x(why) { print "X " why }', got: ['X marking: empty reason or a tab', IR('MAGLEV')] },
    { id: 'm21', what: 'a MAGLEV line counts as newer code', row: 'O2h two MAGLEV records, no newer code', find: '(t == "TURBOFAN_JS" || t == "TURBOFAN")', repl: '(t == "TURBOFAN_JS" || t == "TURBOFAN" || t == "MAGLEV")', got: [IR('MAGLEV')] },
    { id: 'm22', what: 'opt ids compare as text', row: 'O1h opt ids compare as numbers (10 above 9)', find: 'o = substr(s, 1, RLENGTH - 1) + 0', repl: 'o = substr(s, 1, RLENGTH - 1) ""', got: [IR('TURBOFAN_JS'), IR('MAGLEV')] },
    { id: 'm23', what: 'no X2 for the disabled prefix', row: 'Y2 disabled', find: 'if (p > 0 && index(substr($0, p + 8)', repl: 'if (p > 0 && substr($0, 1, 9) != "[disabled" && index(substr($0, p + 8)', got: [] },
    { id: 'm24', what: 'loose tail on the compiling line', row: 'Y3 compiling with the completed tail', find: String.raw`\(target [A-Z_]+\)( OSR)?, mode: ConcurrencyMode::k[A-Za-z]+\]$/`, repl: String.raw`.*\]$/`, got: [] },
    { id: 'm25', what: 'loose tail on the marking lines', row: 'Y3 marking with the compiling tail', find: String.raw`for (optimization to [A-Z_]+, ConcurrencyMode::k[A-Za-z]+(, reason: .*)?|optimized recompilation because --always-turbofan)\]$/`, repl: String.raw`.*\]$/`, got: [] },
    { id: 'm26', what: 'an end line glued after other output closes', row: 'Y7 a glued end line does not close', find: 'substr($0, 1, 13) == "[bailout end." {', repl: 'index($0, "[bailout end.") > 0 {', got: [ER()] },
];
for (const m of MUTANTS) {
    const c = ROWS.find((r) => r.id === m.row);
    test(`M ${m.id} (${m.what}) is killed by row "${m.row}"`, { skip }, () => {
        assert.ok(c, `row ${m.row} exists`);
        assert.equal(PROG.split(m.find).length, 2, `${m.id}: anchor matches exactly once`);
        const r = runAwk(PROG.replace(m.find, () => m.repl), c.fn, c.lines);
        assert.equal(classify(r), 'ok', `${m.id} crashed (rc ${r.rc}): ${r.err}`);
        assert.ok(killed(r, c.out), `${m.id} survived row ${c.id}`);
        assert.deepEqual(r.out, m.got, `${m.id}: exact text under the mutant`);
    });
}

// ---- fixtures: 0 X ------------------------------------------------------------------------------------------------------
test('F 0 X over every tracked fixture, for every function name in it', { skip }, () => {
    const files = readdirSync(FIXDIR).filter((f) => f.endsWith('.txt')).sort();
    assert.ok(files.length >= 8, `fixtures: ${files.length}`);
    let nonEmpty = 0, wantRuns = 0, wantRecs = 0;
    for (const f of files) {
        const lines = readFileSync(join(FIXDIR, f), 'latin1').split('\n');
        if (lines[lines.length - 1] === '') lines.pop();
        const names = new Set();
        for (const l of lines) {
            for (const m of l.matchAll(/<JSFunction (.*?) \(sfi = 0x[0-9a-f]+\)>/g)) names.add(m[1]);
            for (const m of l.matchAll(/<SharedFunctionInfo ([^>]*)>/g)) names.add(m[1]);
        }
        for (const nm of [...names].sort()) {
            const r = runAwk(PROG, nm, lines);
            assert.equal(r.rc, 0, `${f} fn ${nm}: awk exited ${r.rc}: ${r.err}`);
            assert.deepEqual(r.out.filter((l) => l.startsWith('X ')), [], `${f} fn ${nm}`);
            if (r.out.length) nonEmpty++;
            // independent reference (the fixture text, not the engine): a name has a record iff a compile-completed or bailout
            // line carries it as <JSFunction NAME (sfi = ..)>, or a marking-dependent-code line as <SharedFunctionInfo NAME>) (opt id
            wantRuns++;
            if (lines.some((l) => ((l.startsWith('[completed compiling ') || l.startsWith('[bailout (kind: ')) && l.includes(`<JSFunction ${nm} (sfi = `))
                || (l.startsWith('[marking dependent code ') && l.includes(`<SharedFunctionInfo ${nm}>) (opt id `)))) wantRecs++;
        }
    }
    // a record for exactly the names the text carries
    assert.equal(nonEmpty, wantRecs, `names with records: engine ${nonEmpty}, fixture text ${wantRecs}`);
    assert.ok(wantRuns >= 18 && wantRecs >= 3, `fixtures shrank: ${wantRuns} names, ${wantRecs} with records`);
});
