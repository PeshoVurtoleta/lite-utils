// test/bytecode-budget-ctxmut-lib.mjs -- L12 G3: the mutant table of the bytecode-budget --context code and the code
// that applies, runs and judges a mutant. Holds no tests and spawns nothing at import; the rows run in
// test/bytecode-budget-ctxmut-{meta,offline-a,offline-b,offline-c,e2e}.test.mjs.
// 47 ids, 51 (id, lane) rows: 34 offline (killed by --self-test), 17 e2e (killed by a fake-node row of
// test/bytecode-budget-context-rows.mjs). The 4 COL ids are in both lanes, with one edit per lane: the self-test never
// calls ctx_keys, and a column dropped inside CTX_AWK reads NO-VERDICT end to end.
// Every mutant is ONE edit (from -> to) whose `from` is in src once, in the built root once and in no lib/*.sh.
// Fail closed: an outcome is KILLED or SURVIVED only when every check says so; the rest is TIMEOUT, ERROR or
// WRONG-REASON, and each of those is red.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { capSync } from './spawn-cap.mjs';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const R = String.raw;
export const SELFTEST_CAP = 180000;                       // ms, one --self-test run
export const E2E_CAP = 120000;                            // ms, the cap of bytecode-budget-context-rows.mjs
export const E2E_WHAT = 'bytecode-budget.sh ctx row on';  // its spawn label (no run of this table has an `off` leg)
const SYNTAX_CAP = 20000;

// The 60 `check "ctx: ..."` titles of --self-test by place: the title starts `ctx: ` + the text here.
export const TITLES = {
    1: 'S-1 / S-6 golden', 2: 'S-8 show=0', 3: 'S-6 slots=0', 4: 'S-8 a NoCell store with cap=0',
    5: 'S-1 exact name', 6: 'S-1 same-name records', 7: 'S-1 the anonymous', 8: 'S-1 a glued header',
    9: 'S-1 a length line with no header', 10: 'S-1 a fn header not followed',
    11: 'S-1 a length has 1..9 digits', 12: 'S-1 one line per header', 13: 'S-2 a bad op token',
    14: 'S-2 .Wide / .ExtraWide', 15: 'S-2 the op is the token', 16: 'S-3 no instruction line',
    17: 'S-3 offsets chain from 0', 18: 'S-3 the last offset',
    19: 'S-4 Register count missing', 20: 'S-4 Register count twice', 21: 'S-4 Register count malformed',
    22: 'S-4 Frame size missing', 23: 'S-4 Frame size twice', 24: 'S-4 Frame size malformed', 25: 'S-6 reg and frame',
    26: 'S-5 CreateEvalContext', 27: 'S-5 CreateWithContext', 28: 'S-5 CallRuntime',
    29: 'S-5 a second CreateFunctionContext*', 30: 'S-6 ctx is the [n]', 31: 'S-6 a CreateFunctionContext operand',
    32: 'S-6 nocell counts', 33: 'S-6 a NoCell store operand', 34: 'S-6 star16', 35: 'S-7 an op naming context',
    36: 'S-7 the list match', 37: 'S-7 an empty list', 38: 'S-9 scan=1: a NoCell op',
    39: 'S-9 scan=1: a NoCell name only in an operand', 40: 'S-7 lists: 12.4 / 13.6 / 14.6 / 15.6 hold',
    41: 'S-7 lists: only 14.6 / 15.6', 42: 'S-10 resolve: V8 14.6, a NoCell op seen',
    43: 'S-10 resolve: 14.6, none seen', 44: 'S-10 resolve: 12.4 / 13.6 absent', 45: 'S-10 resolve: 12.4 / 13.6 with',
    46: 'S-10 resolve: an uncensused major', 47: 'S-10 resolve: SEEN not exactly',
    48: 'S-10 resolve: a V8 version', 49: 'S-10 resolve: an empty flag table', 50: 'S-10 resolve is pure bash',
    51: 'S-3 a line with the position marker', 52: 'S-9 scan=1 behind the position marker',
    53: 'S-3 a malformed position marker', 54: 'S-3 a capital that is not S or E',
    55: 'S-1 a function name not closed on its line', 56: 'S-1 a header inside an open listing',
    57: "S-1 a 'Handler Table' line with no listing open", 58: "S-1 a record ends at its 'Handler Table' line",
    59: "S-1 COUNT_AWK's n = the line count", 60: 'S-7 the depth script-context ops',
};

export const FAMILIES = {
    offline: { COL: 4, FRAME: 5, R2: 4, R4: 5, R7: 4, ABSENT: 1, OPSET: 4, DETAIL: 4, LOOSE: 3 },
    e2e: { COL: 4, PROMOTE: 4, R3: 3, OPSET: 1, REFUSE: 3, LOOSE: 2 },
};

// region name -> [first text, end text]: the part of src a `from` must lie in (regionCheck)
export const REGIONS = {
    CTX_AWK: ["\nCTX_AWK='\n", "\n'\n"],
    ctx_resolve: ['\nctx_resolve() {\n', '\n}\n'],
    ctx_keys: ['\nctx_keys() {', '\n'],
    ctx_cmp: ['\nctx_cmp() {\n', '\n}\n'],
    ctx_scan: ['\nctx_scan() {', '\n}\n'],
    ctx_ready: ['\nctx_ready() {', '\n}\n'],
    options: ['\n# options (every check below runs before any node is spawned', '\nif [[ -n "$BEFORE_REF$AFTER_REF'],
};

// ---- the table ------------------------------------------------------------------------------------------------------
// offline: { region, from, to, kill: [row of TITLES], got?: [row, its exact `got:` text], lane: the G1 revert lane's id
//   or NEW, equiv?: { from, to } an edit that SURVIVES, so never a mutant }
// e2e: { region, from, to, run, reds: [every red label], label: the judged one, head: how its message starts,
//   tok: [texts its message holds], spawns?: { min } | { eq: [argv lines] },
//   green: [run, label], resident?: { file, title, from, to }, equiv? }
const RFIX = '    before=0 after=1  40 ctx=3 nocell=2 reg=5 ';
const SAMELINE = (l) => `\n  ${l}: SAME -- identical (len, ctx, nocell, reg) multiset\n`;
const DIFFLINE = (l, ch) => `\n  ${l}: DIFF -- changed: ${ch}\n`;
const hasHead = (run, l, line) => `[${run}/${l}] has line: ${JSON.stringify(line)}`;
const CDIFF = 'test/bytecode-budget-context-diff.test.mjs', CTEST = 'test/bytecode-budget-context.test.mjs';

// COL: one column of the record is lost: offline in the CTX_AWK record, e2e in the ctx_keys tuple (DIFF reads SAME)
const colE = (from, to, label, ch, other, resident) => ({ region: 'ctx_keys', from, to, run: 'd1-146',
    reds: ['len', 'ctx', 'nc', 'reg', 'two'], label,
    head: hasHead('d1-146', label, `  ${label}: DIFF -- changed: ${ch}`),
    tok: [SAMELINE(label), other], green: ['d1-146', 'run'], resident: { file: CDIFF, ...resident } });
const CTX34 = DIFFLINE('ctx', 'ctx(3->4)');
const COL = [
    { id: 'COL-LEN', fam: 'COL',
        offline: { region: 'CTX_AWK', from: 'else print "R " ln " " cx', to: 'else print "R " 1 " " cx',
            kill: [1, 2, 3, 5, 6, 7, 14, 15, 28, 30, 32, 34, 35, 51], lane: 'NEW',
            equiv: { from: 'else print "R " ln " " cx', to: 'else print "R " nx " " cx' } },
        e2e: colE(R`"*\t" $2 " ctx="`, R`"*\t" " ctx="`, 'len', 'len(40->100)', CTX34,
            { title: 'ctx_keys len column constant', from: R`"*\t" $2`, to: R`"*\t40"` }) },
    { id: 'COL-CTX', fam: 'COL',
        offline: { region: 'CTX_AWK', from: 'ln " " cx " " a', to: 'ln " " 0 " " a', kill: [30], lane: 'NEW' },
        e2e: colE('" ctx=" $3 " nocell="', '" nocell="', 'ctx', 'ctx(3->4)', DIFFLINE('len', 'len(40->100)'),
            { title: 'ctx_keys ctx column constant', from: '" ctx=" $3', to: '" ctx=3"' }) },
    { id: 'COL-NOCELL', fam: 'COL',
        offline: { region: 'CTX_AWK', from: 'a = nc " " nk', to: 'a = 0 " " nk',
            kill: [1, 3, 14, 32, 51], lane: 'NEW' },
        e2e: colE('" nocell=" $4 " reg="', '" reg="', 'nc', 'nocell(2->3)', CTX34,
            { title: 'ctx_keys nocell column constant', from: '" nocell=" $4', to: '" nocell=2"' }) },
    { id: 'COL-REG', fam: 'COL',
        offline: { region: 'CTX_AWK', from: 'a " " rv " " fv', to: 'a " " 1 " " fv', kill: [25, 34, 51], lane: 'NEW' },
        e2e: colE('$4 " reg=" $6 }', '$4 }', 'reg', 'reg(5->6)', CTX34,
            { title: 'ctx_keys reg column constant', from: '" reg=" $6', to: '" reg=5"' }) },
];

const off = (id, fam, lane, kill, from, to, more = {}) => ({ id, fam,
    offline: { region: 'CTX_AWK', from, to, kill, lane, ...more } });
const TRUNC = 'if (cd == "" && nx != ln) cd = "trunc"';
const EV = 'if (CN == "CreateEvalContext") { cd = "eval"; return }';
const WI = 'if (CN == "CreateWithContext") { cd = "with"; return }';
const SCUR = 'if (CN == "StaCurrentContextSlotNoCell") {';
const OFFLINE = [
    off('FRM-NAME', 'FRAME', 'name-cut-space', [7], 'p = index(nm, " (0x")', 'p = index(nm, " ")'),
    off('FRM-CAP', 'FRAME', 'len-10-digits', [11], 'length(v) < 10)', 'length(v) < 11)'),
    off('FRM-GLUED', 'FRAME', 'glued-col1-missed', [8], 'index(tl, HD) { cx_close(); print "B glued"',
        'index($0, HD) > 1 { cx_close(); print "B glued"'),
    off('FRM-ORPHAN', 'FRAME', 'alt-orphan-outside-only', [9, 12], '!ah && substr($0, 1, LL) == LT {',
        '!ah && st == 0 && substr($0, 1, LL) == LT {'),
    off('FRM-RESET', 'FRAME', 'NEW', [56], 'cx_close(); ah = 1; nm = substr',
        'if (index($0, HD fn " (0x") == 1) cx_close(); ah = 1; nm = substr'),
    off('R2-NOINS', 'R2', 'noins-off', [16], 'if (cd == "" && !ni) cd = "noins"',
        'if (cd == "" && ni < 0) cd = "noins"'),
    off('R2-SUM-OFF', 'R2', 'NEW', [18], TRUNC, '', { got: [18, 'R 5 0 0 0 1 8 0 -|R 1 0 0 0 1 8 0 -'] }),
    off('R2-SUM-SHORT', 'R2', 'trunc-over-only', [18], TRUNC, 'if (cd == "" && nx > ln) cd = "trunc"',
        { got: [18, 'R 5 0 0 0 1 8 0 -|B trunc'] }),
    off('R2-SUM-OVER', 'R2', 'NEW', [18], TRUNC, 'if (cd == "" && nx < ln) cd = "trunc"',
        { got: [18, 'B trunc|R 1 0 0 0 1 8 0 -'] }),
    off('R4-EVAL', 'R4', 'eval-off', [26], EV, ''),
    off('R4-WITH', 'R4', 'with-off', [27], WI, ''),
    off('R4-NEWFN', 'R4', 'newfnctx-exact', [28], 'substr(CR, 1, 20) == "[NewFunctionContext]"',
        'CR == "[NewFunctionContext]"'),
    off('R4-TWOCTX', 'R4', 'twoctx-cells-only', [29], 'if (cf && nf) {',
        'if (cf && nf && CN == "CreateFunctionContextWithCells") {'),
    off('R4-NOCELL-OPERAND', 'R4', 'operand-searched', [15], SCUR,
        'if (CN == "StaCurrentContextSlotNoCell" || index(CR, "StaCurrentContextSlotNoCell")) {'),
    off('R7-REG-MISSING', 'R7', 'NEW', [19], 'if (!rn) { cd = "reg-missing"; return }', 'if (!rn) { rn = 1 }'),
    off('R7-REG-DUP', 'R7', 'regdup-off', [20], 'if (rn) { cd = "reg-dup"; return }',
        'if (rn < 0) { cd = "reg-dup"; return }'),
    off('R7-REG-BAD', 'R7', 'regbad-as-zero', [21], 'if (v < 0) { cd = "reg-bad" }', 'if (v < 0) { rn = 1 }'),
    off('R7-FRAME-MISSING', 'R7', 'framemiss-as-zero', [22], 'if (!fz) { cd = "frame-missing"; return }',
        'if (!fz) { fz = 1 }'),
    off('ABSENT-OFF', 'ABSENT', 'NEW', [4], 'cap != 1) { cd = "nocap-nocell"', 'cap == 2) { cd = "nocap-nocell"'),
    off('OPSET-UNLISTED-OFF', 'OPSET', 'alt-tolower-off', [14, 35, 36, 37], 'lc = tolower(CN)', 'lc = CN',
        { got: [36, 'R 3 0 0 0 1 8 0 -|R 3 0 0 0 1 8 0 -#R 4 2 - - 1 8 0 -'] }),
    off('OPSET-DENYLIST', 'OPSET', 'NEW', [14, 35, 36, 37], '!(CN in OK)) {', 'CN ~ /^Create/ && !(CN in OK)) {',
        { got: [36, 'R 3 0 0 0 1 8 0 -|R 3 0 0 0 1 8 0 -#B unlisted CreateFunctionContextWithCells'] }),
    off('OPSET-WIDE-KEPT', 'OPSET', 'NEW', [14, 34, 38], R`sub(/\.(Wide|ExtraWide)$/, "", CN); return 1`, 'return 1'),
    off('OPSET-NEWEST', 'OPSET', 'NEW', [42, 43, 44, 45, 50], '12.4) CTX_OPS=$CTX_OPS_12_4 ;;',
        '12.4|13.6|14.6) CTX_OPS=$CTX_OPS_15_6 ;;', { region: 'ctx_resolve' }),
    off('DET-DISTINCT', 'DETAIL', 'NEW', [32], 'a = nc " " nk', 'a = nc " " nc',
        { got: [32, 'R 19 0 5 5 1 8 0 0:4;1:2'] }),
    off('DET-FRAME', 'DETAIL', 'NEW', [1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 14, 15, 25, 28, 30, 32, 34, 35, 51],
        'fz = 1; fv = v', 'fz = 1; fv = rv', { equiv: { from: 'fz = 1; fv = v', to: 'fz = 1; fv = rv * 8' } }),
    off('DET-STAR16', 'DETAIL', 'star-gt', [34], 'substr(CR, 2) + 0 >= 16', 'substr(CR, 2) + 0 > 16'),
    off('DET-SLOT-DEPTH', 'DETAIL', 'key-depth-dropped', [32], 'cx_key((x + 0) ":" (s + 0))',
        'cx_key("0:" (s + 0))', { got: [32, 'R 19 0 5 2 1 8 0 0:4;0:2'] }),
    off('NAME-PREFIX', 'LOOSE', 'name-dotted-prefix', [5, 12], 'if (nm == fn) cx_open()',
        'if (nm == fn || index(nm, fn ".") == 1) cx_open()'),
    off('NOCELL-ONEANCHOR', 'LOOSE', 'NEW', [1, 3, 32], SCUR, 'if (CN ~ /CurrentContextSlotNoCell$/) {'),
    off('OP-PREFIX', 'LOOSE', 'list-prefix-match', [36], '!(CN in OK)) {',
        '!(CN in OK) && !(substr(CN, 1, length(CN) - 1) in OK)) {'),
];

const e2e = (id, fam, region, from, to, run, reds, label, head, tok, green, more = {}) => ({ id, fam,
    e2e: { region, from, to, run, reds, label, head, tok, green, ...more } });
// PROMOTE: a detail column joins the ctx_keys tuple, so a SAME reads DIFF
const prom = (id, add, reds, label, rowEnd) => e2e(id, 'PROMOTE', 'ctx_keys', `" reg=" $6 }' | multiset; }`,
    `" reg=" $6 ${add} }' | multiset; }`, 'd2-same', reds, label,
    hasHead('d2-same', label, `  ${label}: SAME -- identical (len, ctx, nocell, reg) multiset`),
    [`\n  ${label}: DIFF -- changed: pairing (`, '\nVERDICT DIFF\n', RFIX + rowEnd], ['d2-same', 'ord']);
const READY = 'ctx_resolve "$CTX_SEEN" "$V8FL_TAB" "$CTX_V8"';
const NOCAP = '  f: NO-VERDICT -- context: match 1 in run 1: a NoCell store on a node without the NoCell capability';
const CAPOR = R`"$seen" == 1 || "$tab" == *$'\n'"function-context-cells "*`;
const SLOTGO = '[[ $SLOTS == 0 || $CONTEXT == 1 ]] || ';
const E2E = [
    prom('PROMOTE-DISTINCT', '" distinct=" $5', ['run', 'dist'], 'dist', 'distinct=1'),
    prom('PROMOTE-FRAME', '" frame=" $7', ['run', 'frame'], 'frame', 'frame=48'),
    prom('PROMOTE-STAR16', '" star16=" $8', ['run', 's16'], 's16', 'star16=1'),
    prom('PROMOTE-SLOTS', '" slots=" $9', ['run', 'dist', 'slot'], 'slot', 'slots=0:1;0:3'),
    e2e('R3-DEFAULT', 'R3', 'ctx_scan', R`$'S 0\n@ 0 0') CTX_SEEN=0 ;;`, R`$'S 0\n@ 0 0') CTX_SEEN=1 ;;`,
        'a8-nocap', ['run', 'j5_nocap'], 'j5_nocap', '[a8-nocap/j5_nocap] has line: "  j5_nocap: NO-VERDICT',
        ['  j5_nocap[1/1] len=40 ctx=3 nocell=2(distinct=2)', 'VERDICT REPORTED'], ['a3b-noflag', 'f']),
    e2e('R3-nostreamcap', 'R3', 'ctx_ready', READY, 'ctx_resolve 0 "$V8FL_TAB" "$CTX_V8"', 'a3b-noflag',
        ['run', 'f'], 'f', '[a3b-noflag/f] has line: "  f[1/1] len=40', [NOCAP], ['a3b-noseen', 'f'],
        { resident: { file: CTEST,
            title: 'A3b capability from the flag row only (scan ignored): NOFLAG red, NOSEEN green',
            from: CAPOR, to: R`"$tab" == *$'\n'"function-context-cells "*` } }),
    e2e('R3-noflagcap', 'R3', 'ctx_ready', READY, R`ctx_resolve "$CTX_SEEN" $'\nx bool\n' "$CTX_V8"`, 'a3b-noseen',
        ['run', 'f'], 'f', '[a3b-noseen/f] has line: "  f[1/1] len=40', [NOCAP], ['a3b-noflag', 'f'],
        { resident: { file: CTEST,
            title: 'A3b capability from the baseline scan only (flag row ignored): NOSEEN red, NOFLAG green',
            from: CAPOR, to: '"$seen" == 1' } }),
    e2e('OPSET-UNCENSUS', 'OPSET', 'ctx_resolve',
        '; CTX_NOTE="NOTE    NoCell census not captured for V8 $maj"; return 0 ;;', ' ;;', 'a3-v99', ['run', 'c'], 'c',
        '[a3-v99/c] exactly 1 line(s): "NOTE    NoCell census not captured for V8 99.1"',
        ['\nNOTE    NoCell opcode family absent on this node/V8', '  c[1/1] len=24 ctx=3 nocell=-'],
        ['a3b-noflag', 'f'],
        { equiv: { from: '*) CTX_OPS=$CTX_OPS_15_6; CTX_NOTE=',
            to: '*) CTX_OPS=$CTX_OPS_15_6; CTX_SHOW=$CTX_CAP; CTX_NOTE=' } }),
    e2e('REFUSE-MAX', 'REFUSE', 'options', '[[ $CONTEXT == 0 || -z "$MAXLIST" ]] || die', 'true || die', 'rf5',
        ['run'], 'run', '[rf5/run] exit: 2', ['  add: OVER -- length(s) 40 > max 6', 'VERDICT OVER'], ['rf8', 'run'],
        { spawns: { min: 1 } }),
    e2e('REFUSE-SELFTEST', 'REFUSE', 'options', 'g="${GOTOPT// --fixtures /}"',
        'g="${GOTOPT// --fixtures /}"; g="${g// --context /}"; CONTEXT=0', 'rf6', ['run'], 'run', '[rf6/run] exit: 2',
        ['\nself-test: ', ' check(s) ok'], ['rf7', 'run'], { spawns: { eq: [] } }),
    e2e('REFUSE-SLOTS', 'REFUSE', 'options', SLOTGO + 'die', 'true || die', 'rf8', ['run'], 'run',
        '[rf8/run] exit: 2', ['  f: REPORTED -- 1 match(es), not gated', 'VERDICT REPORTED'], ['rf5', 'run'],
        { spawns: { min: 1 } }),
    e2e('REFUSE-ORDER', 'LOOSE', 'options', SLOTGO + 'die "--slots goes only with --context"',
        SLOTGO + '{ "$NODE_BIN" --version >/dev/null 2>&1 || true; die "--slots goes only with --context"; }', 'rf8',
        ['run'], 'run', '[rf8/run] no spawn:', [], ['rf5', 'run'], { spawns: { eq: ['--version'] } }),
    e2e('CHANGED-ORDER', 'LOOSE', 'ctx_cmp', 'for c in len:2 ctx:3 nocell:4 reg:6; do',
        'for c in ctx:3 len:2 nocell:4 reg:6; do', 'd1-146', ['two'], 'two',
        hasHead('d1-146', 'two', '  two: DIFF -- changed: len(40->100),ctx(3->4)'),
        [DIFFLINE('two', 'ctx(3->4),len(40->100)')], ['d1-146', 'len']),
];

export const MUT = [...COL, ...OFFLINE, ...E2E];
export const rowsOf = (lane) => MUT.filter((m) => m[lane] !== undefined);

// ---- texts, anchors, variants ---------------------------------------------------------------------------------------
export const sha8 = (text) => createHash('sha256').update(text).digest('hex').slice(0, 8);
export const countOf = (text, s) => text.split(s).length - 1;

// the live texts, or the files BB_CTXMUT_ROOT / BB_CTXMUT_SRC name (evidence runs only: print `override`)
export function roots() {
    const over = ['BB_CTXMUT_ROOT', 'BB_CTXMUT_SRC'].filter((k) => process.env[k]);
    const rootPath = process.env.BB_CTXMUT_ROOT || join(REPO, 'bytecode-budget.sh');
    const srcPath = process.env.BB_CTXMUT_SRC || join(REPO, 'src', 'bytecode-budget.sh');
    const libs = {};
    for (const n of readdirSync(join(REPO, 'lib')).filter((x) => x.endsWith('.sh')).sort()) {
        libs[n] = readFileSync(join(REPO, 'lib', n), 'utf8');
    }
    assert.ok(Object.keys(libs).length > 0, 'ctxmut roots: no lib/*.sh');
    const src = readFileSync(srcPath, 'utf8'), root = readFileSync(rootPath, 'utf8');
    return { src, root, libs, srcPath, rootPath, shaSrc: sha8(src), shaRoot: sha8(root),
        override: over.map((k) => `${k}=${process.env[k]}`).join(' ') };
}

function laneOf(row, lane) {
    const m = row && row[lane];
    if (!m || typeof m.from !== 'string' || m.from === '' || typeof m.to !== 'string') {
        throw new Error(`${row && row.id}: no ${lane} edit`);
    }
    return m;
}

export function anchorCheck(row, lane, rt) {
    const { from } = laneOf(row, lane);
    for (const k of ['src', 'root']) {
        const n = countOf(rt[k], from);
        if (n !== 1) throw new Error(`${row.id}: MATCH${n} in ${k}`);
    }
    for (const [n, text] of Object.entries(rt.libs)) {
        if (text.includes(from)) throw new Error(`${row.id}: anchor in lib (${n})`);
    }
}

export function regionCheck(row, lane, rt) {
    const { from, region } = laneOf(row, lane);
    if (!Object.hasOwn(REGIONS, region)) throw new Error(`${row.id}: unknown region ${region}`);
    const [a, b] = REGIONS[region];
    if (countOf(rt.src, a) !== 1) throw new Error(`${row.id}: region ${region} starts ${countOf(rt.src, a)} times`);
    const i = rt.src.indexOf(a), j = rt.src.indexOf(b, i + a.length);
    if (j < 0) throw new Error(`${row.id}: region ${region} has no end`);
    if (!rt.src.slice(i, j).includes(from)) throw new Error(`${row.id}: anchor not in region ${region}`);
}

// C-HARNESS: NODE_V8_COVERAGE = undefined (delete is not a strip), the node / editor / git names dropped
const STRIP = ['NODE', 'NODE_OPTIONS', 'GIT_EDITOR', 'EDITOR', 'VISUAL', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE',
    'GIT_OBJECT_DIRECTORY', 'GIT_COMMON_DIR', 'GIT_CEILING_DIRECTORIES'];
export function cleanEnv(extra = {}) {
    const e = { ...process.env };
    for (const k of STRIP) delete e[k];
    e.NODE_V8_COVERAGE = undefined;
    return { ...e, ...extra };
}

// a private directory: hand `dir` to makeVariant (and to a child as TMPDIR); left() lists what is still in it
export function privateTmp() {
    const dir = mkdtempSync(join(tmpdir(), 'bb-ctxmut-'));
    return { dir, left: () => readdirSync(dir), drop: () => rmSync(dir, { recursive: true, force: true }) };
}

// makeVariant -> { path, shaV, shaC, drop } (its own new directory under dir), or { applyErr } with nothing left in
// dir. Nothing is spawned for a bad anchor or an edit that changes nothing.
export function makeVariant(row, lane, rt, dir) {
    let own = null;
    try {
        anchorCheck(row, lane, rt);
        const { from, to } = laneOf(row, lane);
        const text = rt.root.split(from).join(to);
        const shaV = sha8(text), shaC = sha8(rt.root);
        if (shaV === shaC) throw new Error(`${row.id}: the edit changes nothing`);
        own = mkdtempSync(join(dir, `${row.id}-${lane}-`));
        const path = join(own, 'bytecode-budget.sh');
        writeFileSync(path, text);
        const r = capSync('bash', ['-n', path], { encoding: 'utf8', env: cleanEnv(), group: true }, SYNTAX_CAP,
            `bash -n ${row.id}`);
        if (r.status !== 0) throw new Error(`${row.id}: bash -n exit ${r.status} ${r.stderr}`);
        const mine = own;
        return { path, shaV, shaC, drop: () => rmSync(mine, { recursive: true, force: true }) };
    } catch (e) {
        if (own !== null) rmSync(own, { recursive: true, force: true });
        return { applyErr: e };
    }
}

// ---- runs -----------------------------------------------------------------------------------------------------------
// runSelfTest -> { r, what, cap } or { err, what, cap }: the throw of a capped or failed spawn is data for classify*
export function runSelfTest(path, env = cleanEnv(), cap = SELFTEST_CAP) {
    const what = `ctxmut self-test ${basename(dirname(path))}`;
    try {
        const r = capSync('bash', [path, '--self-test'], { encoding: 'utf8', env, cwd: dirname(path), group: true,
            stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }, cap, what);
        return { r, what, cap };
    } catch (e) {
        return { err: e || new Error('empty throw'), what, cap };
    }
}

// runE2e -> { err } or { rr, labels, greenErr }: the killing run, then the green leg. `rows` is the module
// bytecode-budget-context-rows.mjs. A throw of runCtxRow is never a red label: it comes back as err.
export function runE2e(row, path, rows) {
    const m = laneOf(row, 'e2e');
    const labels = [...(rows.expectOf(m.run).run ? ['run'] : []), ...rows.labelsOf(m.run)];
    let rr, gr;
    try { rr = rows.runCtxRow(path, m.run); gr = rows.runCtxRow(path, m.green[0]); } catch (e) {
        return { err: e || new Error('empty throw'), labels };
    }
    let greenErr = null;
    try { rows.checkLabel(gr, ...m.green); } catch (e) { greenErr = e || new Error('empty throw'); }
    return { rr, labels, greenErr };
}

// ---- outcomes -------------------------------------------------------------------------------------------------------
// kind: KILLED | SURVIVED | WRONG-REASON | TIMEOUT | ERROR; only KILLED is green
// the START of the message only: it also embeds the child's stdout, which may hold any text
export function outcomeOfThrow(err, what, cap) {
    const msg = String((err && err.message) || err);
    const late = err instanceof assert.AssertionError && msg.startsWith(`${what} timed out after ${cap} ms (`);
    return { kind: late ? 'TIMEOUT' : 'ERROR', why: msg };
}

const given = (v) => v !== undefined && v !== null;
const isSha = (s) => typeof s === 'string' && /^[0-9a-f]{8,64}$/.test(s);
// the checks both lanes share, ahead of any judging: an outcome, or null
function early(x, what, cap) {
    if (given(x.applyErr)) return { kind: 'ERROR', why: `not applied: ${x.applyErr.message || x.applyErr}` };
    if (given(x.err)) return outcomeOfThrow(x.err, what, cap);
    if (!isSha(x.shaV) || !isSha(x.shaC)) return { kind: 'ERROR', why: `no sha8: ${x.shaV} / ${x.shaC}` };
    if (x.shaV === x.shaC) return { kind: 'ERROR', why: 'the variant is the control' };
    return null;
}

// parseSelfTest(stdout) -> { ok: [title], fail: [{ title, want, got }], last: the last non-empty line }
export function parseSelfTest(stdout) {
    const ok = [], fail = [];
    let cur = null, key = null, last = '';
    for (const l of String(stdout).split('\n')) {
        if (l !== '') last = l;
        if (l.startsWith('ok   ')) { ok.push(l.slice(5)); cur = null; continue; }
        if (l.startsWith('FAIL ')) {
            cur = { title: l.slice(5), want: null, got: null }; key = null; fail.push(cur); continue;
        }
        if (cur === null) continue;
        if (key === null && l.startsWith('     want: ')) { key = 'want'; cur.want = l.slice(11); continue; }
        if (key === 'want' && l.startsWith('     got:  ')) { key = 'got'; cur.got = l.slice(11); continue; }
        if (l === '' && key === 'got') { cur = null; continue; }   // the empty line ahead of the count line
        if (key !== null) cur[key] += '\n' + l;                    // a value of more than one line
    }
    return { ok, fail, last };
}
export const isTitle = (title, n) => Object.hasOwn(TITLES, n) && title.startsWith('ctx: ' + TITLES[n]);
export const rowNosOf = (title) => Object.keys(TITLES).map(Number).filter((n) => isTitle(title, n));
const eqList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

// classifyOffline({ applyErr, err, what, cap, r, kill, got, control, shaV, shaC }) -> { kind, why, shaV, shaC }
// r: the variant's run, control: the unmutated root's run ({ status, stdout } of each is read)
export function classifyOffline(x) {
    return { ...judgeOffline(x), shaV: x.shaV, shaC: x.shaC };
}
function judgeOffline(x) {
    const e = early(x, x.what, x.cap);
    if (e) return e;
    const { r, control: c } = x;
    if (!given(r) || typeof r.status !== 'number') {
        return { kind: 'ERROR', why: `no exit status (${r ? `signal ${r.signal}` : 'no run'})` };
    }
    if (!given(c) || c.status !== 0) return { kind: 'ERROR', why: 'no green control run' };
    const C = parseSelfTest(c.stdout);
    if (C.fail.length || !C.ok.length || new Set(C.ok).size !== C.ok.length ||
        C.last !== `self-test: ${C.ok.length} check(s) ok`) {
        return { kind: 'ERROR', why: 'the control run is not green' };
    }
    if (!Array.isArray(x.kill) || !x.kill.length || new Set(x.kill).size !== x.kill.length) {
        return { kind: 'ERROR', why: 'no kill set' };
    }
    const V = parseSelfTest(r.stdout);
    if (r.status === 0 && !V.fail.length && eqList(V.ok, C.ok) && V.last === C.last) {
        return { kind: 'SURVIVED', why: `exit 0, the control's ${C.ok.length} ok titles` };
    }
    const wrong = (why) => ({ kind: 'WRONG-REASON', why });
    if (r.status !== 1) return wrong(`exit ${r.status}, want 1`);
    const want = [...x.kill].sort((a, b) => a - b), hit = [];
    for (const f of V.fail) {
        const n = rowNosOf(f.title);
        if (n.length !== 1) return wrong(`FAIL "${f.title}" is ${n.length} rows of TITLES`);
        hit.push(n[0]);
    }
    hit.sort((a, b) => a - b);
    if (!eqList(hit, want)) return wrong(`FAIL rows ${hit.join(',') || 'none'}, want ${want.join(',')}`);
    if (V.last !== `self-test: ${want.length} check(s) FAILED`) return wrong(`last line "${V.last}"`);
    const rest = C.ok.filter((t) => !want.some((n) => isTitle(t, n)));
    if (rest.length !== C.ok.length - want.length) return wrong('the control lacks a designed title');
    if (!eqList(V.ok, rest)) return wrong(`${V.ok.length} ok titles, not the control's ${rest.length} others`);
    if (given(x.got)) {
        const f = V.fail.find((y) => isTitle(y.title, x.got[0]));
        if (!f || f.got !== x.got[1]) return wrong(`row ${x.got[0]} got "${f && f.got}", want "${x.got[1]}"`);
    }
    return { kind: 'KILLED', why: `rows ${want.join(',')}` };
}

// classifyE2e({ applyErr, err, row, rr, checkLabel, labels, greenErr, shaV, shaC }) -> { kind, why, reds, shaV, shaC }
// rr: the killing run's { res, reading }; labels: every label of that run; greenErr: null = the green leg passed
// (not given = it did not run: never KILLED). SURVIVED = no label is red, whatever the green leg says.
export function classifyE2e(x) {
    const reds = [];
    return { ...judgeE2e(x, reds), reds, shaV: x.shaV, shaC: x.shaC };
}
// a red label is an AssertionError of checkLabel that names its run and label, with an expectation behind it
const isRed = (e, run, label) => e instanceof assert.AssertionError && e.message.startsWith(`[${run}/${label}] `) &&
    !e.message.startsWith(`[${run}/${label}] no expectation`);
function judgeE2e(x, reds) {
    const e = early(x, E2E_WHAT, E2E_CAP);
    if (e) return e;
    const m = x.row && x.row.e2e;
    if (!m || !Array.isArray(m.reds) || !m.reds.length || !m.reds.includes(m.label) || !m.head) {
        return { kind: 'ERROR', why: 'no e2e row' };
    }
    if (!x.rr || !x.rr.res || !x.rr.reading || typeof x.rr.res.status !== 'number') {
        return { kind: 'ERROR', why: 'no exit status' };
    }
    if (!Array.isArray(x.labels) || m.reds.some((l) => !x.labels.includes(l))) {
        return { kind: 'ERROR', why: 'the label list lacks a designed label' };
    }
    const msgs = {};
    for (const l of x.labels) {
        try { x.checkLabel(x.rr, m.run, l); } catch (err) {
            if (!isRed(err, m.run, l)) return { kind: 'ERROR', why: `${l}: ${(err && err.message) || err}` };
            reds.push(l); msgs[l] = err.message;
        }
    }
    if (!reds.length) return { kind: 'SURVIVED', why: `no red label of ${x.labels.length}` };
    const wrong = (why) => ({ kind: 'WRONG-REASON', why });
    if (!eqList([...reds].sort(), [...m.reds].sort())) return wrong(`red ${reds.join(',')}, want ${m.reds.join(',')}`);
    const msg = msgs[m.label];
    if (!msg.startsWith(m.head)) return wrong(`${m.label} starts ${JSON.stringify(msg.slice(0, 160))}`);
    for (const t of m.tok) if (!msg.includes(t)) return wrong(`${m.label} lacks ${JSON.stringify(t)}\n${msg}`);
    const sp = x.rr.reading.spawns;
    if (m.spawns) {
        if (!Array.isArray(sp)) return { kind: 'ERROR', why: 'no spawn list' };
        const good = m.spawns.eq ? eqList(sp, m.spawns.eq) : m.spawns.min >= 1 && sp.length >= m.spawns.min;
        if (!good) return wrong(`spawns ${JSON.stringify(sp)}, want ${JSON.stringify(m.spawns)}`);
    }
    if (x.greenErr === undefined) return { kind: 'ERROR', why: 'the green leg did not run' };
    if (x.greenErr !== null) {
        if (isRed(x.greenErr, ...m.green)) return wrong(`green leg ${m.green.join('/')} is red: ${x.greenErr.message}`);
        return outcomeOfThrow(x.greenErr, E2E_WHAT, E2E_CAP);
    }
    return { kind: 'KILLED', why: `red ${reds.join(',')}` };
}
