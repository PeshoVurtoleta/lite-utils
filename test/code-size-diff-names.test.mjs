// test/code-size-diff-names.test.mjs -- CODESIZE_AWK of ../code-size-diff.sh run straight through `awk` on canned
// --log-code text (icsd-names B2; DESIGN.md C1-C7 + D2 / D3, PLAN-cs.md SPEC and ASSERTIONS N1-N16). No node tool run,
// no bash: the program text is cut out of the BUILT root (`CODESIZE_AWK='` ... lone quote line). Every expected line is
// written by hand from the rules, never from a run of the engine. '|' in an expected line stands for one TAB.
// Run with fns=hot, CSD_DDIR=/w, CSD_DBASE=drv.mjs.
// Must-fail rows (`old: true`) also run the v1.6.0 awk (`git show 7ad2dc3:code-size-diff.sh`, sha256 8539ac0f) and
// require its records to differ; without that history they skip, under CI=true they fail. Every other row is a
// regression pin. CSDN_ROOT overrides the root for a revert check.
// Mutants: one anchored text of the program is replaced, the named row must then print `got`. A crash (awk rc != 0) is
// never a kill.
// Spawns: capSync only (test/spawn-cap.mjs); `awk` is the host's awk, run under LC_ALL=C.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = join(HERE, '..');
const ROOT = process.env.CSDN_ROOT || join(PKG, 'code-size-diff.sh');
const AWK_CAP = 20000;
const GIT_CAP = 60000;
const OLD_REF = '7ad2dc3';   // v1.6.0, by commit: a clone without tags has it too
const OLD_SHA8 = '8539ac0f';
const CI_STRICT = process.env.CI === 'true';
const skip = process.platform === 'win32' ? 'awk row: POSIX hosts only' : false;

// ---- the program, cut out of the root (latin1: bytes) ------------------------------------------------------------------
function extract(text, what) {
    const a0 = "\nCODESIZE_AWK='\n";
    const i = text.indexOf(a0);
    assert.ok(i >= 0 && text.indexOf(a0, i + 1) < 0, `${what}: CODESIZE_AWK=' appears exactly once`);
    const s = i + a0.length;
    const e = text.indexOf("\n'\n", s);
    assert.ok(e > s, `${what}: CODESIZE_AWK closes with a lone quote line`);
    return text.slice(s, e + 1);
}
const PROG = extract(readFileSync(ROOT, 'latin1'), 'root');

function gitEnv() {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_')) delete e[k];
    e.GIT_CONFIG_GLOBAL = '/dev/null';
    e.GIT_CONFIG_NOSYSTEM = '1';
    return e;
}
const git = (args) => capSync('git', ['-C', PKG, ...args], { env: gitEnv(), maxBuffer: 1 << 26 }, GIT_CAP, `git ${args.join(' ')}`);
const hasOld = skip ? skip
    : git(['cat-file', '-e', `${OLD_REF}^{commit}`]).status === 0 ? true : `no git history with ${OLD_REF}: not checked, never passed`;
let OLD_PROG = null;
function oldProg() {
    if (OLD_PROG !== null) return OLD_PROG;
    assert.equal(hasOld, true, `${hasOld} (CI=true: a history row fails, never skips)`);
    const g = git(['show', `${OLD_REF}:code-size-diff.sh`]);
    assert.equal(g.status, 0, String(g.stderr));
    assert.equal(createHash('sha256').update(g.stdout).digest('hex').slice(0, 8), OLD_SHA8, `${OLD_REF} root sha256`);
    return (OLD_PROG = extract(g.stdout.toString('latin1'), OLD_REF));
}

// ---- running -----------------------------------------------------------------------------------------------------------
function runAwk(prog, lines, ddir = '/w', fns = 'hot') {
    const r = capSync('awk', ['-v', `fns=${fns}`, prog], {
        input: Buffer.from(lines.join('\n') + '\n', 'latin1'),
        env: { ...process.env, LC_ALL: 'C', CSD_DDIR: ddir, CSD_DBASE: 'drv.mjs' }, maxBuffer: 1 << 24,
    }, AWK_CAP, 'awk CODESIZE_AWK (icsd-names)');
    const out = r.stdout.toString('latin1');
    return { rc: r.status, err: r.stderr.toString('latin1'), out: out === '' ? [] : out.replace(/\n$/, '').replaceAll('\t', '|').split('\n') };
}
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const classify = (r) => (r.rc === 0 ? 'ok' : 'crash');
const killed = (r, want) => classify(r) === 'ok' && !same(r.out, want);

// ---- canned text (PLAN-cs.md ASSERTIONS) -------------------------------------------------------------------------------
const P = [
    'v8-version,14,6,202,34,-node.28,0',
    'code-creation,Script,10,1,0x100,50, file:///w/drv.mjs:1:1,0x9,~',
    'script-source,1,file:///w/drv.mjs,',
    'code-source-info,0x100,1,0,9,,,',
];
const J = (a, s, t) => `code-creation,JS,10,1,${a},${s},${t},0x9,~`;
const S = (i, u) => `script-source,${i},${u},`;
const I = (a, i) => `code-source-info,${a},${i},0,9,,,`;
const D = 'hot file:///w/drv.mjs:2:13';
const JD = J('0x200', 38, D);
const BUILTIN = 'code-creation,Builtin,3,1,0x1,9,B';
const R = (s, p, lc) => `C hot|ignition|ignition|${s}|${p}|${lc}|0`;
const RD = R(38, '<driver>', '2:13');

// the X texts of C1 - C6, word for word
const PARSE = 'script-source does not parse';
const DUP = 'two script-source rows for one script id';
const CPARSE = 'code-source-info does not parse';
const FOLLOW = 'code-source-info does not follow its code-creation';
const NOSS = 'no script-source row for the script of a code-source-info row';
const MISS = 'no code-source-info row for a code-creation of a target';
const TEXT = 'the script text of a code-creation is not its script\'s url';
const NONE = 'no code-source-info row in the log';
const X = (why, n, k = 0) => `X ${why} at log line ${n}${k ? ` (+${k} more X line(s))` : ''}`;
const DBAD = 'X the driver dir CSD_DDIR or the driver name CSD_DBASE is empty or not normalized';

const ROWS = [];
// old: true = must fail on v1.6.0; rows = the lines after P (or the whole log with raw: true)
function row(id, rows, want, { old = false, raw = false, ddir = '/w', fns = 'hot' } = {}) {
    ROWS.push({ id, lines: raw ? rows : [...P, ...rows], want, old, ddir, fns });
}
const HEAP_NEW = 'new,MemoryChunk,0x1f00,262144';
const HEAP_DEL = 'delete,MemoryChunk,0x1f00';

row('N1 heap rows carry', [JD, HEAP_NEW, HEAP_DEL, I('0x200', 1)], [RD]);
row('N1b script-source carries', [J('0x200', 38, 'hot /w/a.cjs:3:2'), S(2, '/w/a.cjs'), I('0x200', 2)], [R(38, 'a.cjs', '3:2')]);
row('N2 whole text against the url', [J('0x200', 99, 'hot /x /w/a.cjs:3:2'), S(2, '/w/a.cjs'), I('0x200', 2)], [], { old: true });
row('N3a space in the url', [J('0x200', 38, 'hot /w/a /lib.cjs:3:2'), S(2, '/w/a /lib.cjs'), I('0x200', 2)], [R(38, 'a /lib.cjs', '3:2')]);
row('N3b the url decides, not $7', [J('0x200', 38, 'hot /w/a /lib.cjs:3:2'), S(2, '/lib.cjs'), I('0x200', 2)], [], { old: true });
row('N4 url <unknown> is empty text', [J('0x200', 38, 'hot /x :1:1'), S(2, '<unknown>'), I('0x200', 2)], [], { old: true });
row('N5a text is not the url', [J('0x200', 38, 'hot /w/b.cjs:3:2'), S(2, '/w/a.cjs'), I('0x200', 2)], [X(TEXT, 7)], { old: true });
row('N5b no :line:col', [J('0x200', 38, 'hot file:///w/drv.mjs'), I('0x200', 1)], [X(TEXT, 6)], { old: true });
row('N6a missing at end of log', [JD], [X(MISS, 5)], { old: true });
row('N6b missing before another row', [JD, BUILTIN, BUILTIN], [X(MISS, 6)], { old: true });
row('N6c another function needs no source row', [J('0x200', 38, 'other file:///w/drv.mjs:2:13')], []);
row('N6d missing, slash path', [J('0x200', 38, 'hot /w/a.cjs:3:2')], [X(MISS, 5)], { old: true });
row('N7 no code-source-info at all', [P[0], BUILTIN], [X(NONE, 2)], { old: true, raw: true });
row('N7b a refused row is not accepted', [P[0], I('0x100', 1)], [X(FOLLOW, 2, 1)], { old: true, raw: true });
row('N8a id not decimal', ['script-source,x,/w/a.cjs,'], [X(PARSE, 5)], { old: true });
row('N8a three fields', ['script-source,2,/w/a.cjs'], [X(PARSE, 5)], { old: true });
row('N8a five fields', ['script-source,2,/w/a.cjs,,'], [X(PARSE, 5)], { old: true });
row('N8b id seen twice', [S(1, '/w/a.cjs')], [X(DUP, 5)], { old: true });
row('N9a a broken script-source does not carry', [JD, 'script-source,7,z', I('0x200', 1)], [X(PARSE, 6, 2)], { old: true });
row('N9b a second script-source does not carry', [JD, S(1, '/w/a.cjs'), I('0x200', 1)], [X(DUP, 6, 2)], { old: true });
for (const [id, mid] of [['not hex', 'new,MemoryChunk,zz'], ['other event', 'v8-platform,z'], ['extra field', `${HEAP_NEW},1`],
    ['space in kind', 'new,Memory Chunk,0x1f00,262144'], ['text before', `new,x,${HEAP_NEW}`]]) {
    row(`N10 ${id} does not carry`, [JD, mid, I('0x200', 1)], [X(MISS, 6, 1)], { old: true });
}
row('N11a other address', [JD, I('0x201', 1)], [X(FOLLOW, 6, 1)], { old: true });
row('N11a same number, other text', [JD, I('0x0200', 1)], [X(FOLLOW, 6, 1)], { old: true });
row('N11b four fields', [JD, 'code-source-info,0x200,1,0'], [X(CPARSE, 6, 1)], { old: true });
row('N11b id not decimal', [JD, 'code-source-info,0x200,-1,0,9'], [X(CPARSE, 6, 1)], { old: true });
row('N11c id without script-source', [JD, I('0x200', 9)], [X(NOSS, 6, 1)], { old: true });
row('N11d second source row', [JD, I('0x200', 1), I('0x200', 1)], [RD, X(FOLLOW, 7)], { old: true });
row('N11e row above is not 9 fields', ['code-creation,Builtin,3,1,0x200,9,B', I('0x200', 1)], [X(FOLLOW, 6)], { old: true });
row('N12 forged rows', [JD, I('0x200', 1), 'code-creation,JS,10,1,0x300,22,z /z.cjs:1:1,0x1,~',
    'code-creation,JS,10,1,0x2000,999,hot /w/a.cjs:2:8,0x1,~', J('0x10', 9, 'z /w/a.cjs:3:2'), S(2, '/w/a.cjs'), I('0x300', 2)],
    [RD, X(MISS, 9, 1)], { old: true });
row('N13 the source row is owned before the marker checks', ['code-creation,JS,11,1,0x200,38,hot file:///w/drv.mjs:2:13,0x9,~', I('0x200', 1)],
    ['X tier-marker/CodeKind conflict: ignition seen with kinds 10 and 11 at log line 5']);
row('N14 U keeps its place', [JD, I('0x200', 1), J('0x210', 40, 'hot file:///w/a%0Ab/x.mjs:4:1'), S(2, 'file:///w/a%0Ab/x.mjs'),
    I('0x210', 2), J('0x220', 41, D), I('0x220', 1)], [RD, 'U hot|control byte in script path', R(41, '<driver>', '2:13')]);
row('N15 a bad driver dir prints its X line only', [JD], [DBAD], { ddir: 'w' });
row('N16 an eval row is never a target', ['code-creation,Eval,10,1,0x200,38,hot /w/a.cjs:1:1,0x9,~'], []);

// review rounds (REVIEW-cs-r1 / r2, REVIEW-ic-r1): the tail V8 appends to the last line of a crafted name, the url check,
// the distance test of both carry rules, and the whole-name match
const V8TAIL = ' file:///w/drv.mjs:3:2,0x9,~';
row('N9c script-source id with V8 tail', [JD, `script-source,7${V8TAIL}`, I('0x200', 1)], [X(PARSE, 6, 2)], { old: true });
row('N10 heap row with V8 tail does not carry', [JD, `${HEAP_NEW}${V8TAIL}`, I('0x200', 1)], [X(MISS, 6, 1)], { old: true });
row('N3c a url that does not start with / or file:/// is no target', [J('0x200', 38, 'hot /x b/l.cjs:2:13'), S(2, 'b/l.cjs'), I('0x200', 2)],
    [], { old: true, fns: 'hot,hot /x' });
const OTHER = J('0x200', 38, 'other file:///w/drv.mjs:2:13');
row('N11f another event, then script-source: no carry over the gap', [OTHER, 'v8-platform,z', S(2, '/w/a.cjs'), I('0x200', 1)], [X(FOLLOW, 8)], { old: true });
row('N11g another event, then a heap row: no carry over the gap', [OTHER, 'v8-platform,z', HEAP_NEW, I('0x200', 1)], [X(FOLLOW, 8)], { old: true });
// C1 and C3 hold for every row, not only for a target's
row('N8c the same id and url twice', [S(1, 'file:///w/drv.mjs')], [X(DUP, 5)], { old: true });
row('N11h id without script-source, not a target', [OTHER, I('0x200', 9)], [X(NOSS, 6)], { old: true });
row('N11i four fields, not a target', [OTHER, 'code-source-info,0x200,1,0'], [X(CPARSE, 6)], { old: true });
row('N2b own url and line:col inside the name', [J('0x200', 99, 'hot file:///w/drv.mjs:1:2 file:///w/drv.mjs:4:3'), I('0x200', 1)], [], { old: true });

for (const c of ROWS) {
    test(`R ${c.id}`, { skip }, () => {
        const r = runAwk(PROG, c.lines, c.ddir, c.fns);
        assert.equal(r.rc, 0, `awk exited ${r.rc}: ${r.err}`);
        assert.deepEqual(r.out, c.want);
    });
    if (!c.old) continue;
    test(`F ${c.id}: the ${OLD_REF} awk prints other records`, { skip: skip || (hasOld === true || CI_STRICT ? false : hasOld) }, () => {
        const r = runAwk(oldProg(), c.lines, c.ddir, c.fns);
        assert.equal(r.rc, 0, `the ${OLD_REF} awk exited ${r.rc}: ${r.err}`);
        assert.ok(!same(r.out, c.want), `the old awk already prints ${JSON.stringify(r.out)}`);
        // by record: a refusal row must be answered by the old awk with no X line at all
        if (c.want.some((l) => l.startsWith('X '))) assert.ok(!r.out.some((l) => l.startsWith('X ')), JSON.stringify(r.out));
        else assert.ok(r.out.some((l) => /^[CU] /.test(l)), JSON.stringify(r.out));
    });
}
test('R coverage floor: every id N1 - N16 has a row, >= 38 must-fail rows', () => {
    for (let n = 1; n <= 16; n++) assert.ok(ROWS.some((c) => new RegExp(`^N${n}[a-z]? `).test(c.id)), `no row N${n}`);
    assert.ok(ROWS.filter((c) => c.old).length >= 38, `must-fail rows: ${ROWS.filter((c) => c.old).length}`);
});

// ---- crash control -----------------------------------------------------------------------------------------------------
test('K a planted `function (` reads as a crash, not a kill', { skip }, () => {
    for (const id of ['N1 heap rows carry', 'N16 an eval row is never a target']) {
        const c = ROWS.find((r) => r.id === id);
        const bad = runAwk(`${PROG}\nfunction (\n`, c.lines, c.ddir, c.fns);
        assert.equal(classify(bad), 'crash', `${id}: rc ${bad.rc}`);
        assert.equal(killed(bad, c.want), false);
    }
});

// ---- mutants (PLAN-cs.md ASSERTIONS, column "Mutant killed") -----------------------------------------------------------
// edits: [find, repl] texts of the built root's program, each find exactly once. got = the whole output under the mutant.
// N11d: the engine does not clear PN after an accepted source row (the old line can never equal NR - 1 again); m-n11d
// plants the observable fault, an accepted source row that carries.
const MUTANTS = [];
const mut = (id, what, rowId, got, ...edits) => MUTANTS.push({ id, what, row: rowId, got, edits });
const HEAP_RE = '/^(new|delete),[A-Za-z]+,0x[0-9a-fA-F]+(,[0-9]+)?$/';
const CARRY = 'if (PN == NR - 1) PN = NR\n  next\n}\n';

mut('m-n1', 'heap carry dropped', 'N1 heap rows carry', [X(FOLLOW, 8, 1)],
    [`${CARRY}$1 == "code-source-info"`, 'next\n}\n$1 == "code-source-info"']);
// the prelude's own pair needs the carry too: FOLLOW at line 4 and at line 7, then the waiting target and no source row
mut('m-n1b', 'script-source carry dropped', 'N1b script-source carries', [X(FOLLOW, 4, 3)],
    ['URL[$2] = $3\n  if (PN == NR - 1) PN = NR', 'URL[$2] = $3']);
mut('m-n2', 'only the start of the whole text compared', 'N2 whole text against the url', [R(99, 'a.cjs', '3:2')],
    ['if (h == fn_pfx[i] u)', 'if (index(h, fn_pfx[i]) == 1)']);
mut('m-n3a', 'url cut at a space', 'N3a space in the url', [X(TEXT, 7)],
    ['URL[$2] = $3', 'split($3, uu, " "); URL[$2] = uu[1]']);
mut('m-n3b', 'decided from $7 alone', 'N3b the url decides, not $7', [R(38, 'a /lib.cjs', '3:2')],
    ['if (h == fn_pfx[i] u) { emit_rec(flist[i], u, lc)', 'if (index(h, fn_pfx[i]) == 1) { emit_rec(flist[i], substr(h, length(fn_pfx[i]) + 1), lc)']);
mut('m-n4', '<unknown> not read as empty', 'N4 url <unknown> is empty text', [X(TEXT, 7)],
    ['v = (u == "<unknown>") ? " " : " " u', 'v = " " u']);
for (const [id, r] of [['m-n5a', 'N5a text is not the url'], ['m-n5b', 'N5b no :line:col']]) {
    mut(id, 'TEXT failx dropped', r, [], ['failx("the script text of a code-creation is not its script\\047s url")', 'u = u']);
}
mut('m-n6a', 'END check of the waiting target dropped', 'N6a missing at end of log', [],
    ['if (PM) failx("no code-source-info row for a code-creation of a target")', '']);
mut('m-n6b', 'the next-row check dropped', 'N6b missing before another row', [X(MISS, 7)],
    ['PM { failx("no code-source-info row for a code-creation of a target"); PM = 0 }', '']);
mut('m-n6c', 'every JS row waits for a source row', 'N6c another function needs no source row', [X(MISS, 5)],
    ['name_loc = $7\n', 'name_loc = $7\n  PT = $7; PS = $6; PM = 1\n']);
mut('m-n7', 'no-source-row-at-all check dropped', 'N7 no code-source-info at all', [],
    ['if (!NCSI) failx("no code-source-info row in the log")', '']);
mut('m-n8a-count', 'field count dropped', 'N8a three fields', [], ['NF != 4 || ', '']);
mut('m-n8a-id', 'decimal id check dropped', 'N8a id not decimal', [], [' || $2 !~ /^[0-9]+$/', '']);
const DUPCHK = 'if ($2 in URL) { failx("two script-source rows for one script id"); next }';
mut('m-n8b', 'duplicate check dropped', 'N8b id seen twice', [], [DUPCHK, '']);
mut('m-n9a', 'a short script-source accepted and carried', 'N9a a broken script-source does not carry', [RD], ['NF != 4 || ', '']);
mut('m-n9b', 'duplicate check dropped', 'N9b a second script-source does not carry', [X(TEXT, 7)], [DUPCHK, '']);
mut('m-n10-loose', 'any new / delete row carries', 'N10 not hex does not carry', [RD], [` && ${HEAP_RE}`, '']);
mut('m-n10-event', 'another event carries', 'N10 other event does not carry', [RD],
    [`($1 == "new" || $1 == "delete") && ${HEAP_RE}`, '$1 == "v8-platform"']);
mut('m-n10-end', 'heap pattern without $', 'N10 extra field does not carry', [RD],
    [HEAP_RE, '/^(new|delete),[A-Za-z]+,0x[0-9a-fA-F]+(,[0-9]+)?/']);
mut('m-n10-start', 'heap pattern without ^', 'N10 text before does not carry', [RD],
    [HEAP_RE, '/(new|delete),[A-Za-z]+,0x[0-9a-fA-F]+(,[0-9]+)?$/']);
mut('m-n10-kind', 'heap pattern with any kind text', 'N10 space in kind does not carry', [RD],
    [HEAP_RE, '/^(new|delete),[^,]+,0x[0-9a-fA-F]+(,[0-9]+)?$/']);
mut('m-n11a-drop', 'address check dropped', 'N11a other address', [RD], [' || $2 "" != PA', '']);
mut('m-n11a-num', 'address compared as a number (leading zeros ignored)', 'N11a same number, other text', [RD],
    ['if (PN != NR - 1 || $2 "" != PA)', 'sub(/^0x0+/, "0x", $2); if (PN != NR - 1 || $2 "" != PA)']);
const CPCHK = 'if (NF < 5 || $3 !~ /^[0-9]+$/) { failx("code-source-info does not parse"); next }';
mut('m-n11b', 'code-source-info parse check dropped', 'N11b four fields', [RD], [CPCHK, '']);
mut('m-n11c', 'script id check dropped', 'N11c id without script-source', [X(TEXT, 6)],
    ['if (!($3 in URL)) { failx("no script-source row for the script of a code-source-info row"); next }', '']);
mut('m-n11d', 'an accepted source row carries', 'N11d second source row', [RD], ['PM = 0\n  next\n', 'PM = 0; PN = NR\n  next\n']);
mut('m-n11e', 'the waiting row need not have 9 fields', 'N11e row above is not 9 fields', [],
    ['$1 == "code-creation" && NF == 9 {', '$1 == "code-creation" {']);
mut('m-n11-pm', 'a refused source row clears the waiting target', 'N11a other address', [X(FOLLOW, 6)],
    ['failx("code-source-info does not follow its code-creation"); next', 'failx("code-source-info does not follow its code-creation"); PM = 0; next']);
mut('m-n12', 'the next-row check emits a record', 'N12 forged rows', [RD, R(999, 'z', '1:1'), X(FOLLOW, 11)],
    ['PM { failx("no code-source-info row for a code-creation of a target"); PM = 0 }', 'PM { emit_rec("hot", "/w/z", "1:1"); PM = 0 }']);
const OWN = '$1 == "code-creation" && NF == 9 { PA = $5 ""; PN = NR }\n';
mut('m-n13', 'the source row owned only after the marker checks', 'N13 the source row is owned before the marker checks',
    ['X tier-marker/CodeKind conflict: ignition seen with kinds 10 and 11 at log line 5 (+1 more X line(s))'],
    [OWN, ''], ['  k_to_tier[knum] = bt\n', '  k_to_tier[knum] = bt\n  PA = $5 ""; PN = NR\n']);
mut('m-n14', 'U dropped', 'N14 U keeps its place', [RD, R(41, '<driver>', '2:13')],
    ['printf "U %s\\t%s\\n", f, UW; return', 'return']);
mut('m-n15', 'the missing-row X printed before the dir check', 'N15 a bad driver dir prints its X line only', [X(MISS, 5), DBAD],
    ['END {\n', 'END {\n  if (PM) printf "X %s at log line %d\\n", "no code-source-info row for a code-creation of a target", NR\n']);
mut('m-n16', 'the JS-only test dropped', 'N16 an eval row is never a target', [X(MISS, 5)], ['  if (ty != "JS") next\n', '']);
const IDCHK = '$2 !~ /^[0-9]+$/';
mut('m-n9c-start', 'script id test without ^', 'N9c script-source id with V8 tail', [RD], [IDCHK, '$2 !~ /[0-9]+$/']);
mut('m-n9c-end', 'script id test without $', 'N9c script-source id with V8 tail', [RD], [IDCHK, '$2 !~ /^[0-9]+/']);
mut('m-n10-tail', 'heap pattern without $', 'N10 heap row with V8 tail does not carry', [RD],
    [HEAP_RE, '/^(new|delete),[A-Za-z]+,0x[0-9a-fA-F]+(,[0-9]+)?/']);
mut('m-n3c', 'url check of bind dropped', 'N3c a url that does not start with / or file:/// is no target',
    ['C hot /x|ignition|ignition|38|../l.cjs|2:13|0'], ['if (substr(u, 1, 1) != "/" && substr(u, 1, 8) != "file:///") return', '']);
mut('m-n11f', 'script-source carries without the distance test', 'N11f another event, then script-source: no carry over the gap', [],
    ['URL[$2] = $3\n  if (PN == NR - 1) PN = NR', 'URL[$2] = $3\n  PN = NR']);
mut('m-n11g', 'heap row carries without the distance test', 'N11g another event, then a heap row: no carry over the gap', [],
    [`${CARRY}$1 == "code-source-info"`, 'PN = NR\n  next\n}\n$1 == "code-source-info"']);
mut('m-n8c', 'an equal second script-source accepted', 'N8c the same id and url twice', [], ['if ($2 in URL) {', 'if (($2 in URL) && URL[$2] != $3) {']);
mut('m-n11h-drop', 'script id check dropped', 'N11h id without script-source, not a target', [],
    ['if (!($3 in URL)) { failx("no script-source row for the script of a code-source-info row"); next }', '']);
mut('m-n11h-target', 'script id checked for a target only', 'N11h id without script-source, not a target', [],
    ['if (!($3 in URL)) {', 'if (PM && !($3 in URL)) {']);
mut('m-n11i', 'source row parsed for a target only', 'N11i four fields, not a target', [],
    ['if (NF < 5 || $3 !~ /^[0-9]+$/) {', 'if (PM && (NF < 5 || $3 !~ /^[0-9]+$/)) {']);
mut('m-n2b-end', ':line:col taken without $', 'N2b own url and line:col inside the name',
    [R(99, '<driver>', '1:2 file:///w/drv.mjs:4:3')], ['match(PT, /:[0-9]+:[0-9]+$/)', 'match(PT, /:[0-9]+:[0-9]+/)']);
mut('m-n2b-prefix', 'only the start of the text compared', 'N2b own url and line:col inside the name', [R(99, '<driver>', '4:3')],
    ['if (h == fn_pfx[i] u)', 'if (index(h, fn_pfx[i] u) == 1)']);

test('M0 every mutant names a row, its `got` differs from that row, ids unique, every id N1 - N16 has a mutant', () => {
    assert.equal(new Set(MUTANTS.map((m) => m.id)).size, MUTANTS.length, 'duplicate mutant id');
    for (const m of MUTANTS) {
        const c = ROWS.find((r) => r.id === m.row);
        assert.ok(c, `${m.id}: row ${m.row}`);
        assert.ok(!same(c.want, m.got), `${m.id}: got equals the good output`);
    }
    // N13 - N16 and N1, N3a, N6c included
    for (let n = 1; n <= 16; n++) assert.ok(MUTANTS.some((m) => new RegExp(`^N${n}[a-z]? `).test(m.row)), `no mutant for N${n}`);
});
for (const m of MUTANTS) {
    test(`M ${m.id} (${m.what}) is killed by row "${m.row}"`, { skip }, () => {
        const c = ROWS.find((r) => r.id === m.row);
        let prog = PROG;
        for (const [find, repl] of m.edits) {
            const parts = prog.split(find);
            assert.equal(parts.length, 2, `${m.id}: anchor ${JSON.stringify(find)} matches ${parts.length - 1} times`);
            prog = parts.join(repl);
        }
        const r = runAwk(prog, c.lines, c.ddir, c.fns);
        assert.equal(classify(r), 'ok', `${m.id} crashed (rc ${r.rc}): ${r.err}`);
        assert.ok(killed(r, c.want), `${m.id} survived row ${c.id}`);
        assert.deepEqual(r.out, m.got);
    });
}
