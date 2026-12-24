// test/shape-diff-names.test.mjs -- MAP_AWK and SHAPE_STDOUT_AWK of ../shape-diff.sh run straight through `awk`
// (sd-names B2; PLAN.md sections 1 SPEC, 4 ASSERTIONS, 5 MUTANTS). No node tool run, no bash: the two program texts
// are cut out of the BUILT root (`NAME='` ... lone quote line) and fed canned trace text. Every expected record is
// derived from PLAN.md by hand, never from a run of the engine. '|' in an expected record stands for one TAB; D = the transition s{Any;const}->d{Any;const}.
// Rows: A1-A12 (stdout), M1-M12g (log; DELTA-1 / DELTA-2 on top of PLAN). A13 and M10 are self-test rows (unedited there).
// Stay rows (A1, A8, A8b, A12, M3, M4, M5b, M6 stay, M9d, M9e, M11b, M12c, M12e) are regression pins.
// Mutants: one anchored text of one program is replaced; the named row must then show `got` (string = exact line,
// RegExp = the line matches). A crash (awk rc != 0) is never a kill.
// Spawns: capSync only (test/spawn-cap.mjs); `awk` is the host's awk, run under LC_ALL=C.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', 'shape-diff.sh');
const AWK_CAP = 20000;
const skip = process.platform === 'win32' ? 'awk row: POSIX hosts only' : false;

// ---- the programs, cut out of the root (latin1: bytes) -----------------------------------------------------------------
const rootText = readFileSync(ROOT, 'latin1');
function extract(name) {
    const a0 = `\n${name}='\n`;
    const i = rootText.indexOf(a0);
    assert.ok(i >= 0 && rootText.indexOf(a0, i + 1) < 0, `${name}=' appears exactly once`);
    const s = i + a0.length;
    const e = rootText.indexOf("\n'\n", s);
    assert.ok(e > s, `${name} closes with a lone quote line`);
    return rootText.slice(s, e + 1);
}
const PROGS = { out: extract('SHAPE_STDOUT_AWK'), log: extract('MAP_AWK') };
test('P0 both programs were cut out and hold no single quote', () => {
    assert.ok(PROGS.out.includes('function strip_frame('));
    assert.ok(PROGS.log.includes('function norm_esc_str('));
    for (const p of Object.values(PROGS)) assert.ok(!p.includes("'"));
});

// ---- running -----------------------------------------------------------------------------------------------------------
function runAwk(kind, prog, lines) {
    const vars = kind === 'log' ? ['-v', 'fns=target', '-v', 'inc_trans=0'] : ['-v', 'fns=target'];
    const r = capSync('awk', [...vars, prog], {
        input: Buffer.from(lines.join('\n') + '\n', 'latin1'), env: { ...process.env, LC_ALL: 'C' }, maxBuffer: 1 << 24,
    }, AWK_CAP, `awk ${kind} program (sd-names)`);
    const out = r.stdout.toString('latin1');
    return { rc: r.status, err: r.stderr.toString('latin1'), out: out === '' ? [] : out.replace(/\n$/, '').replaceAll('\t', '|').split('\n') };
}
const classify = (r) => (r.rc === 0 ? 'ok' : 'crash');
const matches = (got, want) => got.length === want.length && want.every((w, i) => (w instanceof RegExp ? w.test(got[i]) : w === got[i]));
const killed = (r, good) => classify(r) === 'ok' && !matches(r.out, good);

// ---- canned text -------------------------------------------------------------------------------------------------------
const BS = String.fromCharCode(92);                 // one backslash: log escapes are literal text
const NL = BS + 'n';                                // the log's escape for a line break
const P = 'file:///w/d.mjs';
const T1 = '~target+1 at file:///w/f.mjs:1';
const U1 = ' (uninitialized field)';
const D = 's{Any;const}->d{Any;const}';
const G = (k, f) => `[generalizing]${k}:${D}${U1} [${f}]`;
const R = (k, f) => `[reconfiguring]${k}: kData, attrs: [WEC] [${f}]`;
const KN = 'PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS';
const TL = ' from 0x5 <FixedArray[3]> to 0x6 <FixedDoubleArray[3]>';
const EL = (f) => `elements transition [${KN}] in ${f} for 0x4 <JSArray[3]>${TL}`;

const Xout = (why, n = 1, more = '') => `X ${why} at out line ${n}${more}`;
const REST = 'the rest of a broken trace line';
const TWO_OFF = 'frame text with two offsets';
const TWO_BR = 'two frame brackets in one line';
const HEAD = 'trace text not at line start';
const TAIL = 'malformed elements transition (tail)';

const ROWS = [];
const row = (id, lines, want) => ROWS.push({ id, kind: 'out', lines, want });
const lrow = (id, lines, want, todo = false) => ROWS.push({ id, kind: 'log', lines, want, todo });
const L5 = false;

// stdout
const A1 = `E target|GEN|f.mjs:1|x:${D}|1`;
row('A1', [G('x', T1)], [A1]);
row('A2 (H1)', [G('x', T1), `z:D${U1} [~real+9 at file:///w/f.mjs:7]`], [A1, Xout(REST, 2)]);
row('A2b (H2)', ['[generalizing]x:s{Any;const}->s{Any;const}' + U1 + ' []', `z:D${U1} [${T1}]`], [Xout(REST, 2)]);
const F3 = `~target+5 at /a:3 z+12 at ${P}:5`;
row('A3 (H3)', [G('x', F3)], [Xout(TWO_OFF)]);
row('A3b (H4)', [G('x', `~f) [~target+1 at /x:3+12 at ${P}:5`)], [Xout(TWO_OFF)]);
row('A3c', [EL(F3)], [Xout(TWO_OFF)]);
row('A4', [G('x', `~f) [~target+12 at ${P}:5`)], [`UE GEN|user:f) [~target|x:${D}`]);
row('A4b', [R('x', `~f] [~target+12 at ${P}:5`)], ['UE RECONF|user:f] [~target|x: kData, attrs: [WEC]']);
row('A5', [G('x', `~f${U1} [~target+12 at ${P}:5`)], [Xout(TWO_BR)]);
row('A5b', [R('a: kData, attrs: [W] [b', T1)], [Xout(TWO_BR)]);
row('A6', [G('x', `~look at me+5 at ${P}:3`)], [`UE GEN|user:look at me|x:${D}`]);
row('A7 (H5)', [G('x', `~'target+5 at ${P}:3`)], [`UE GEN|user:'target|x:${D}`]);
row('A7b', [G('x', `otarget+5 at ${P}:3`)], [`UE GEN|user:otarget|x:${D}`]);
row('A7c', [EL('of+33 at <unknown>:<unknown>')], [`UE ELEM|of|${KN}`]);
for (const m of ['~', '^', 'new ~', '']) row(`A8 stay [${m}]`, [G('x', `${m}target+5 at ${P}:3`)], [`E target|GEN|d.mjs:3|x:${D}|1`]);
for (const m of ['+', "*'", "o+'", 'o*', 'new *']) {
    row(`A8b stay [${m}]`, [G('x', `${m}target+5 at ${P}:3`)], [`E target|GEN|d.mjs:opt|x:${D}|1`, `O target|GEN|x:${D}`]);
}
row('A9 (H9) generalizing', ['hi' + G('x', T1)], [Xout(HEAD)]);
row('A9 (H9) reconfiguring', ['hi' + R('x', T1)], [Xout(HEAD)]);
row('A9 (H9) elements', ['hi' + EL(T1)], [Xout(HEAD)]);
row('A10 (H7)', [`elements transition [${KN}] in ~target+9 at ${P}:5 for 0x4 <Foo`, 'z map = 0x9>' + TL], [Xout(TAIL, 1, ' (+1 more X line(s))')]);
row('A11a', ['z:D (+2 maps) []'], [Xout(REST)]);   // an empty frame: with one, E3 matches too and a dropped E1 survives
row('A11b', ['z: ACCESSORS, attrs: [] []'], [Xout(REST)]);
row('A11c', ['b+12 at <unknown>:<unknown>]'], [Xout(REST)]);
row('A11d', ['z>' + TL], [Xout(REST)]);
// A11e: E1 again, with another of its reason texts
row('A11e', [`z:D${U1} []`], [Xout(REST)]);
for (const [i, l] of ['hello', 'ready at 12:30]', '[ 1, 2 ]', '    at foo (file:///w/a.mjs:3:5)', 'moved from 0x1 to 0x2', '12 +5 at noon'].entries()) {
    row(`A12 stay ${i + 1}`, [l], []);
}

// log
const L1 = 'v8-version,14,6,202,34,-node.28,0';
const CC = (addr, name, mk = '~') => `code-creation,JS,10,210,${addr},64,${name},0x9002,${mk}`;
const L2 = `code-creation,JS,10,200,0x1000,64,target ${P}:5:1,0x9001,~`;
const MT = (k) => `map,Transition,310,0x701,0x702,0x1010,5,3,,${k}`;
const SS = (url) => `script-source,20,${url},s`;
const CSI = 'code-source-info,0x2000,20,0,9,C0O0';
const STAYREC = ['K target', 'R target', 'T target|1', 'N target'];
const Xlog = (why, n) => `X ${why} at log line ${n}`;
const BRK = 'a name holds a line break and trace text';
const PATHX = 'a function name looks like target and a script path';
const SCRX = 'a script name holds a line break';

for (const [id, k] of [['generalizing', `x${NL}[generalizing]z`], ['reconfiguring', `x${NL}[reconfiguring]z`], ['elements', `x${NL}elements transition [A`]]) {
    lrow(`M1 ${id}`, [L1, L2, MT(k)], ['K target', Xlog(BRK, 3)]);
}
// M2: stdout shows a two-byte character by its low byte (U+010A = line break, U+015B = `[`)
lrow('M2 break', [L1, L2, MT(`x${BS}u010a[generalizing]z`)], ['K target', Xlog(BRK, 3)]);
lrow('M2 bracket', [L1, L2, MT(`x${NL}${BS}u015bgeneralizing]z`)], ['K target', Xlog(BRK, 3)]);
lrow('M3a stay', [L1, L2, MT(`a${NL}b`)], STAYREC);
lrow('M3b stay', [L1, L2, MT('x[generalizing]z')], STAYREC);
lrow('M3c stay', [L1, L2, MT(`x${BS}${NL}[generalizing]z`)], STAYREC);
// M4: a function name stands raw in field 7, so a backslash and an n there are two characters; a real break cuts the row
lrow('M4 stay', [L1, L2, CC('0x2000', `q${NL}[generalizing]z ${P}:9:1`)], ['K target']);
lrow('M4b', [L1, L2, ...CC('0x2000', `q\n[generalizing]z ${P}:9:1`).split('\n')], ['K target', Xlog('JS code-creation does not parse (JS)', 3) + ' (+1 more X line(s))']);
// M5: a key with no map row of its own stands only in map-details, escaped twice
const MD = (key) => `map-details,300,0x702,a${NL} - elements kind: HOLEY_ELEMENTS${NL} [0]: #${key}`;
lrow('M5', [L1, L2, MD(`x${BS}${BS}x0a[generalizing]z (const`)], ['K target', Xlog(BRK, 3)]);
lrow('M5b stay', [L1, L2, MD(`x${BS}${BS}x0ay`)], ['K target']);
lrow('M6', [L1, L2, CC('0x2000', `'target ${P}:9:1`)], ['K target', Xlog("a function is named 'target", 3)]);
lrow('M6 stay', [L1, L2, CC('0x2000', `'other ${P}:9:1`)], ['K target']);
const forged = (url) => CC('0x2000', `target /a/b ${url}:9:3`, '*');
const M7REC = ['K target', 'R target', Xlog(PATHX, 4)];
lrow('M7 (H6)', [L1, SS(P), forged(P), CSI], M7REC);
lrow('M8', [L1, forged(P), SS(P), CSI], M7REC);
lrow('M9', [L1, SS('node:x'), forged('node:x'), CSI], M7REC);
// M9b: field url holds raw UTF-8 U+00C4 (bytes C3 84), script-source writes the same letter as an escape
const RAWC4 = String.fromCharCode(0xc3, 0x84);
lrow('M9b', [L1, SS(`/w/${BS}xc4/d.cjs`), forged(`/w/${RAWC4}/d.cjs`), CSI], M7REC);
// M9c: `target /a/b` compiled by new Function: no path in the url
lrow('M9c', [L1, SS('<unknown>'), CC('0x2000', 'target /a/b :9:3', '*'), CSI], M7REC);
const KR = ['K target', 'R target'];
const honest = CC('0x2000', `target ${P}:9:3`, '*');
lrow('M9d stay honest', [L1, SS(P), honest, CSI], KR);
lrow('M9d stay no csi', [L1, SS(P), forged(P)], KR);
lrow('M9d stay no script-source', [L1, forged(P), CSI], KR);
lrow('M9d stay other url', [L1, SS('file:///w/other.mjs'), honest, CSI], KR);
// M9e: the code-source-info row at that address belongs to another function: the target's name is not judged by it
const other = `code-creation,JS,10,220,0x2000,64,other ${P}:11:1,0x9003,~`;
lrow('M9e stay code-creation', [L1, SS(P), forged(P), other, CSI], KR);
lrow('M9e code-move', [L1, SS(P), forged(P), 'code-move,0x2000,0x3000', CSI], [...KR, Xlog('code-source-info does not follow its code-creation', 5)]);
lrow('M11', [L1, SS(`/w/a${NL}b.js`)], [Xlog(SCRX, 2)]);
lrow('M11b stay two-byte', [L1, L2, SS(`/w/${BS}u010a.js`)], ['K target']);
lrow('M11b stay backslash', [L1, L2, SS(`/w/a${BS}${NL}b.js`)], ['K target']);

// L5: a function name can close its own row and add whole rows; V8's code-source-info row of the real function still comes
const Q = 'code-creation,JS,10,210,0x2000,64,q /w/f.mjs:9:1,0x9002,~';
const FT = 'code-creation,JS,10,211,0x10,64,target /w/f.mjs:1:1,0x9,*';
const CSIX = Xlog('code-source-info does not follow its code-creation', 5);
lrow('M12', [L1, Q, FT, `code-creation,JS,10,212,0x20,64,z ${P}:9:9,0x9002,~`, CSI], [...KR, CSIX], L5);
lrow('M12b', [L1, Q, FT, `new,z ${P}:9:9,0x9002,~`, CSI], [...KR, CSIX], L5);
// M12d: the forged tail behind a whole heap row is an unknown row; M12d2: a heap row carries the wrong address on
const HEAP = 'new,MemoryChunk,0x1f00,262144';
lrow('M12d', [L1, Q, FT, HEAP, `z ${P}:9:9,0x9002,~`, CSI], [...KR, Xlog(`unknown event z ${P}:9:9`, 5) + ' (+1 more X line(s))'], L5);
lrow('M12d2', [L1, Q, FT, `code-creation,JS,10,212,0x20,64,z ${P}:9:9,0x9002,~`, HEAP, CSI], [...KR, CSIX.replace('line 5', 'line 6')], L5);
// M12g is in no DELTA: no forged code-creation, so the address is right and only the line distance tells
lrow('M12g', [L1, Q, 'map-details,300,0x702,a', `new,z ${P}:9:9,0x9002,~`, CSI], [CSIX], L5);
// M12e: V8 writes whole heap rows there (seen in genuine logs); M12f: anything else is not one
for (const [id, mid] of [['new', ['new,MemoryChunk,0xe7eee840000,262144']], ['delete', ['delete,LargeObjectChunk,0x1f00']],
    ['script-source, new', [SS(P), HEAP]], ['new, script-source', [HEAP, SS(P)]]]) lrow(`M12e stay ${id}`, [L1, honest, ...mid, CSI], KR);
for (const [id, bad] of [['space', 'new,Memory Chunk,0x1f00,262144'], ['extra field', `${HEAP},1`], ['text before', `new,x,${HEAP}`]]) {
    lrow(`M12f ${id}`, [L1, honest, bad, CSI], [...KR, CSIX.replace('line 5', 'line 4')], L5);
}
lrow('M12c stay script-source between', [L1, honest, SS(P), CSI], KR);
lrow('M12c stay two pairs', [L1, SS(P), honest, CSI, other.replace('0x2000', '0x3000'), CSI.replace('0x2000', '0x3000')], KR);

// one row per condition the rows above leave open (R1)
lrow('M9h stay honest path', [L1, SS('/w/d.cjs'), CC('0x2000', 'target /w/d.cjs:9:3', '*'), CSI], KR);
lrow('M5c', [L1, L2, MD(`x${BS}${BS}u010a[generalizing]z (const`)], ['K target', Xlog(BRK, 3)]);
lrow('M11c', [L1, SS(`node:a${NL}b`)], [Xlog(SCRX, 2)]);
for (const [id, mid] of [['M12h', SS(P)], ['M12i', HEAP]]) {
    lrow(id, [L1, Q, 'map-details,300,0x702,a', `new,z ${P}:9:9,0x9002,~`, mid, CSI], [CSIX.replace('line 5', 'line 6')], L5);
}
row('A4c', [`[generalizing]x:${D} (field type generalization) [~f) [~target+12 at ${P}:5]`], [`UE GEN|user:f) [~target|x:${D}`]);
row('A10b', [`elements transition [${KN}] in ~target+9 at ${P}:5 for 0x4 <Foo> to 0x6 <FixedDoubleArray[3]>`], [Xout(TAIL)]);
row('A11f', [`b+12 at ${P}:5]`], [Xout(REST)]);
// two more conditions that no row held (QA)
row('A3d', [R('x', F3)], [Xout(TWO_OFF)]);
lrow('M5d', [L1, L2, MD(`x${BS}${BS}x0A[generalizing]z (const`)], ['K target', Xlog(BRK, 3)]);
test('R0 canned lines are ASCII except the raw bytes of M9b', () => {
    for (const c of ROWS) {
        if (c.id === 'M9b') continue;
        for (const l of c.lines) assert.match(l, /^[\x20-\x7e]*$/, c.id);
    }
});
for (const c of ROWS) {
    test(`R ${c.id}`, { skip, todo: c.todo }, () => {
        const r = runAwk(c.kind, PROGS[c.kind], c.lines);
        assert.equal(r.rc, 0, `awk exited ${r.rc}: ${r.err}`);
        assert.deepEqual(r.out, c.want, c.id);
    });
}
test('R coverage floor: >= 50 canned rows, every id family of PLAN section 4 present', () => {
    assert.ok(ROWS.length >= 50, `rows: ${ROWS.length}`);
    for (const p of ['A1', 'A2', 'A2b', 'A3', 'A3b', 'A3c', 'A4', 'A4b', 'A5', 'A5b', 'A6', 'A7', 'A7b', 'A7c', 'A8', 'A8b', 'A9', 'A10', 'A11a', 'A12',
        'M1', 'M2', 'M3a', 'M4', 'M4b', 'M5', 'M5b', 'M6', 'M7', 'M8', 'M9', 'M9b', 'M9c', 'M9d', 'M9e', 'M11', 'M11b', 'M12', 'M12b', 'M12c', 'M12d', 'M12d2', 'M12e', 'M12f', 'M12g']) {
        assert.ok(ROWS.some((c) => c.id === p || c.id.startsWith(p + ' ')), `no row ${p}`);
    }
});

// ---- crash control -----------------------------------------------------------------------------------------------------
// `syntax error here;` alone is valid awk (a concatenation), so its plant adds an open paren to be a real error.
for (const [id, plant] of [['if then', '\n{ if then }\n'], ['syntax error here', '\n{ syntax error here; ( }\n']]) {
    test(`K planted \`${id}\` reads as a crash, not a kill`, { skip }, () => {
        for (const c of [ROWS.find((r) => r.id === 'A1'), ROWS.find((r) => r.id === 'M3a stay')]) {
            const bad = runAwk(c.kind, PROGS[c.kind] + plant, c.lines);
            assert.equal(classify(bad), 'crash', `${c.kind}: rc ${bad.rc}`);
            assert.equal(killed(bad, c.want), false);
        }
    });
}
test('K2 (spawn-free): the matcher kills on a changed, extra or missing line only', () => {
    assert.equal(killed({ rc: 0, out: ['a'] }, ['a']), false);
    assert.equal(killed({ rc: 0, out: ['a'] }, [/^a$/]), false);
    assert.equal(killed({ rc: 0, out: ['b'] }, ['a']), true);
    assert.equal(killed({ rc: 0, out: [] }, ['a']), true);
    assert.equal(killed({ rc: 2, out: [] }, ['a']), false);
});

// ---- mutants (PLAN section 5) ------------------------------------------------------------------------------------------
// find / repl: text of the built root's awk programs, each find exactly once. A mutant with no find is one of rule L5: `todo`.
const MUTANTS = [];
const mut = (id, what, rowId, got, find = '', repl = '') => MUTANTS.push({ id, what, row: rowId, find, repl, got });
const stay = STAYREC;
mut('m1a', 'S1 the > 1 test dropped (GEN)', 'A3 (H3)', [/^(E target\|GEN\|d\.mjs:5\|x:.*\|1|UE GEN\|user:.*\|x:.*)$/],
    'failx("frame text with two offsets"); return 0',
    'a = a');
mut('m1b', 'S1 the > 1 test dropped (ELEM)', 'A3c', [/^(E target\|ELEM\|d\.mjs:5\|PACKED_SMI_ELEMENTS -> PACKED_DOUBLE_ELEMENTS\|1|UE ELEM\|.*)$/],
    'failx("frame text with two offsets"); return 0',
    'a = a');
mut('m2', 'split at the first " at "', 'A6', [`UE GEN|other:~look|x:${D}`],
    'if (match(s, /\\+[0-9]+ at /)) {',
    'if (0) {');
mut('m3', 'GEN pos override dropped', 'A4', [`E target|GEN|d.mjs:5|x:${D}${U1} [~f)|1`],
    'pos = v8_pos(line, RE_G, pos)',
    'if (v8_pos(line, RE_G, pos) < 0) pos = -1');
mut('m4', 'GEN two-bracket test dropped', 'A5', [/^(E target\|GEN\|d\.mjs:5\|x:.*\|1|UE GEN\|user:f .*\|x:.*)$/],
    '  pos = v8_pos(line, RE_G, pos)\n',
    '  pos = v8_pos(line, RE_G, pos); if (pos < 0) { NX--; pos = match(line, RE_G) + RLENGTH - 2 }\n');
mut('m5', 'RECONF pos override dropped', 'A4b', [Xout('malformed reconfiguring line (payload)')],
    '  pos = v8_pos(line, RE_R, frame_pos(line, "] [", 16))\n',
    '  pos = frame_pos(line, "] [", 16); if (v8_pos(line, RE_R, pos) < 0) pos = -1\n');
mut('m6', 'RECONF two-bracket test dropped', 'A5b', [/^(E target\|RECONF\|f\.mjs:1\|.*\|1|UE RECONF\|user:b: .*)$/],
    '  pos = v8_pos(line, RE_R, frame_pos(line, "] [", 16))\n',
    '  pos = v8_pos(line, RE_R, frame_pos(line, "] [", 16)); if (pos < 0) { NX--; pos = match(line, RE_R) + RLENGTH - 2 }\n');
mut('m7', "a ' stripped after ~", 'A7 (H5)', [`E target|GEN|d.mjs:3|x:${D}|1`],
    'sub(/^[~^]/, "", s)',
    'sub(/^[~^]\\047?/, "", s)');
mut('m8a', 'a bare o stripped (GEN)', 'A7b', [`E target|GEN|d.mjs:3|x:${D}|1`],
    'sub(/^o?[+*]\\047?/, "", s)',
    'sub(/^o?[+*]?\\047?/, "", s)');
mut('m8b', 'a bare o stripped (ELEM)', 'A7c', [`UE ELEM|f|${KN}`],
    'sub(/^o?[+*]\\047?/, "", s)',
    'sub(/^o?[+*]?\\047?/, "", s)');
mut('m9', "the \\047? of the marker dropped", "A8b stay [*']", [`UE GEN|user:'target|x:${D}`],
    'sub(/^o?[+*]\\047?/, "", s)',
    'sub(/^o?[+*]/, "", s)');
mut('m10', 'the o? of the marker dropped', 'A8b stay [o*]', [`UE GEN|user:o*target|x:${D}`],
    'sub(/^o?[+*]\\047?/, "", s)',
    'sub(/^[+*]\\047?/, "", s)');
// a dropped S3a head falls to S3b (E1 / E2 / E4)
mut('m11a', 'S3a [generalizing] head dropped', 'A9 (H9) generalizing', [Xout(REST)],
    '~ /\\[generalizing\\]|\\[reconf',
    '~ /\\[reconf');
mut('m11b', 'S3a [reconfiguring] head dropped', 'A9 (H9) reconfiguring', [Xout(REST)],
    '|\\[reconfiguring\\]|',
    '|');
mut('m11c', 'S3a elements transition head dropped', 'A9 (H9) elements', [Xout(REST)],
    '|elements transition \\[/ {',
    '/ {');
mut('m12', 'S4 dropped', 'A10 (H7)', [`E target|ELEM|d.mjs:5|${KN}|1`, Xout(REST, 2)],
    'failx("malformed elements transition (tail)"); next',
    '');
mut('m13a', 'E1 dropped', 'A11e', [],
    '$0 ~ (RE_G ".*\\\\]$") || ',
    '');
mut('m13b', 'E2 dropped', 'A11b', [],
    '$0 ~ (RE_R ".*\\\\]$") || ',
    '');
mut('m13c', 'E3 dropped', 'A11c', [],
    '/\\+[0-9]+ at .*:([0-9]+|<unknown>)\\]$/ || ',
    '');
mut('m13d', 'E4 dropped', 'A11d', [],
    ' || / from 0x[0-9a-fA-F]+ <.*> to 0x[0-9a-fA-F]+ <.*>$/ {',
    ' {');
mut('m14', 'L1 on $10 dropped', 'M1 generalizing', stay,
    'if (index($10, "\\\\") > 0 && forged($10))',
    'if (0)');
mut('m16', 'L1m dropped', 'M5', ['K target'],
    'if (index($0, "\\\\\\\\") > 0 && ',
    'if (0 && ');
mut('m17', 'low byte dropped', 'M2 break', stay,
    'v = v % 256; ',
    '');
mut('m18a', 'L1 [generalizing] head dropped', 'M1 generalizing', stay,
    'index(s, "\\n[generalizing]") > 0 || ',
    '');
mut('m18b', 'L1 [reconfiguring] head dropped', 'M1 reconfiguring', stay,
    'index(s, "\\n[reconfiguring]") > 0 || ',
    '');
mut('m18c', 'L1 elements transition head dropped', 'M1 elements', stay,
    ' || index(s, "\\nelements transition ") > 0',
    '');
mut('m19', 'L1 line-break requirement dropped', 'M3c stay', ['K target', Xlog(BRK, 3)],
    '"\\n[generalizing]"',
    '"[generalizing]"');
mut('m20', 'L1 backslash-pair decode dropped', 'M3c stay', ['K target', Xlog(BRK, 3)],
    'else if (c == "\\\\") { out = out "\\\\"; s = substr(s, i + 2) }',
    'else if (c == "\\\\") { s = substr(s, i + 1) }');
mut('m21', 'L2 dropped', 'M7 (H6)', KR,
    'if (csi_f != "" && csi_n == NR - 1 && $2 == csi_a && ($3 in sc_url)) {',
    'if (0) {');
mut('m22', 'L2 cleared by script-source', 'M8', KR,
    '$1 == "script-source" {\n',
    '$1 == "script-source" {\n  csi_f = ""\n');
mut('m23', 'L2 node: url not stored', 'M9', KR,
    '  sc_url[$2] = u_norm',
    '  if (substr($3, 1, 5) != "node:") sc_url[$2] = u_norm');
mut('m24', 'L2 norm_esc_str dropped', 'M9b', KR,
    'u_norm = norm_esc_str(csi_u)',
    'u_norm = csi_u');
mut('m25', 'L2 as a plain !=', 'M9d stay other url', [...KR, Xlog(PATHX, 4)],
    'if ((length(u_norm) >= length(u_tail) && substr(u_norm, length(u_norm) - length(u_tail) + 1) == u_tail) ||',
    'if ((" " u_norm) != u_tail ||');
mut('m26', 'L3 dropped', 'M11', [],
    'if (index(u_norm, "\\n") > 0)',
    'if (0)');
mut('m27', 'L2 non-path half dropped', 'M9c', KR,
    ' || (substr(u_tail, 2, 1) != "/" && substr(u_tail, 2, 8) != "file:///")',
    '');
mut('m28', 'L3 with low bytes', 'M11b stay two-byte', ['K target', Xlog(SCRX, 3)],
    'if (index(u_norm, "\\n") > 0)',
    'if (index(low_text($3), "\\n") > 0)');
mut('m29', 'L4 dropped', 'M6', ['K target'],
    'if ($2 == "JS" && substr($7, 1, 1) == "\\047" && (f = owner(substr($7, 2))) != "")',
    'if (0)');
mut('m30', 'L4 without the owner test', 'M6 stay', ['K target', /^X a function is named '.* at log line 3$/],
    '&& (f = owner(substr($7, 2))) != "")',
    ')');
mut('m31', 'L2 not cleared by another code-creation', 'M9e stay code-creation', [...KR, Xlog(PATHX, 5)],
    'csi_a = $5; csi_n = NR; csi_f = ""',
    'csi_a = $5; csi_n = NR');
mut('m33', 'L5 dropped', 'M12', KR,
    'if (csi_n != NR - 1 || $2 != csi_a) failx(',
    'if (0) failx(');
mut('m34', 'L5 address compare dropped', 'M12', KR,
    'if (csi_n != NR - 1 || $2 != csi_a) failx(',
    'if (csi_n != NR - 1) failx(');
mut('m35', 'L5 next-line compare dropped', 'M12g', [],
    'if (csi_n != NR - 1 || $2 != csi_a) failx(',
    'if ($2 != csi_a) failx(');
mut('m36', 'L5 script-source does not carry on', 'M12c stay script-source between', [...KR, CSIX.replace('line 5', 'line 4')],
    '  if (csi_n == NR - 1) csi_n = NR   # L5\n',
    '');
mut('m37', 'L5 heap rows do not carry', 'M12e stay new', [...KR, CSIX.replace('line 5', 'line 4')],
    'if (csi_n == NR - 1 && $0 ~ /^(new|delete),[A-Za-z]+,0x[0-9a-fA-F]+(,[0-9]+)?$/)',
    'if (0)');
mut('m38', 'L5 heap pattern without ^', 'M12f text before', KR,
    '$0 ~ /^(new|delete),[A-Za-z]+,0x[0-9a-fA-F]+(,[0-9]+)?$/',
    '$0 ~ /(new|delete),[A-Za-z]+,0x[0-9a-fA-F]+(,[0-9]+)?$/');
mut('m39', 'L5 heap pattern without $', 'M12f extra field', KR,
    '$0 ~ /^(new|delete),[A-Za-z]+,0x[0-9a-fA-F]+(,[0-9]+)?$/',
    '$0 ~ /^(new|delete),[A-Za-z]+,0x[0-9a-fA-F]+(,[0-9]+)?/');
mut('m40', 'L5 heap pattern with any kind text', 'M12f space', KR,
    '$0 ~ /^(new|delete),[A-Za-z]+,0x[0-9a-fA-F]+(,[0-9]+)?$/',
    '$0 ~ /^(new|delete),[^,]+,0x[0-9a-fA-F]+(,[0-9]+)?$/');

mut('m41', 'L2 refuses a plain path url', 'M9h stay honest path', [...KR, Xlog(PATHX, 4)], 'substr(u_tail, 2, 1) != "/" && ', '');
mut('m42', 'L1m without the two-byte break', 'M5c', ['K target'], '|u[0-9a-fA-F][0-9a-fA-F]0[aA])/', ')/');
mut('m43', 'L3 skips a node: url', 'M11c', [], 'if (index(u_norm, "\\n") > 0)', 'if (substr($3, 1, 5) != "node:" && index(u_norm, "\\n") > 0)');
mut('m44', 'L5 script-source carries over a gap', 'M12h', [], '  if (csi_n == NR - 1) csi_n = NR   # L5\n', '  csi_n = NR\n');
mut('m45', 'L5 heap rows carry over a gap', 'M12i', [], '{ if (csi_n == NR - 1 && $0 ~', '{ if ($0 ~');
mut('m46', 'S1a without the field type generalization reason', 'A4c', [`E target|GEN|d.mjs:5|x:${D} (field type generalization) [~f)|1`], '|field type generalization|', '|');
mut('m47', 'S4 without the from part', 'A10b', [`E target|ELEM|d.mjs:5|${KN}|1`], ' <.*> from 0x[0-9a-fA-F]+ <.*> to 0x[0-9a-fA-F]+ <.*>$/) {', ' <.*> to 0x[0-9a-fA-F]+ <.*>$/) {');
mut('m48', 'E3 without the line number', 'A11f', [], '([0-9]+|<unknown>)\\]$/', '(<unknown>)\\]$/');
mut('m49', 'S1 not on reconfiguring lines', 'A3d', ['E target|RECONF|d.mjs:5|x: kData, attrs: [WEC]|1'],
    '  if (!split_at(bracket, "malformed reconfiguring frame (missing at)")) next\n',
    '  FR = substr(bracket, 1, index(bracket, " at ") - 1); LOC = substr(bracket, index(bracket, " at ") + 4)\n');
mut('m50', 'L1m with lower-case hex only', 'M5d', ['K target'], '|x0[aA]|u[0-9a-fA-F][0-9a-fA-F]0[aA])/', '|x0a|u[0-9a-fA-F][0-9a-fA-F]0a)/');
test('M0 every mutant names a row that exists, and its `got` differs from that row', () => {
    assert.equal(new Set(MUTANTS.map((m) => m.id)).size, MUTANTS.length, 'duplicate mutant id');
    for (const m of MUTANTS) {
        const c = ROWS.find((r) => r.id === m.row);
        assert.ok(c, `${m.id}: row ${m.row}`);
        assert.ok(!matches(c.want.map(String), m.got), `${m.id}: got equals the good output`);
    }
});
for (const m of MUTANTS) {
    const todo = m.find === '' ? L5 : false;
    test(`M ${m.id} (${m.what}) is killed by row "${m.row}"`, { skip, todo }, () => {
        const c = ROWS.find((r) => r.id === m.row);
        const prog = PROGS[c.kind];
        assert.ok(m.find !== '' && prog.split(m.find).length === 2, `${m.id}: anchor matches exactly once`);
        const r = runAwk(c.kind, prog.split(m.find).join(m.repl), c.lines);
        assert.equal(classify(r), 'ok', `${m.id} crashed (rc ${r.rc}): ${r.err}`);
        assert.ok(killed(r, c.want), `${m.id} survived row ${c.id}`);
        assert.ok(matches(r.out, m.got), `${m.id}: output under the mutant: ${JSON.stringify(r.out)}`);
    });
}
