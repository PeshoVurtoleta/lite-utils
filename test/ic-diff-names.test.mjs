// test/ic-diff-names.test.mjs -- IC_AWK of ../ic-diff.sh run straight through `awk` (icsd-names B2). No node tool run, no
// bash: the program text is cut out of the BUILT root (`IC_AWK='` ... lone quote line) and fed canned --log-ic rows, fns=get.
// ORACLE: the unit's design rules C1 to C6 (X texts word for word) and the ASSERTIONS of its ic-diff plan, numbered here as
// there; every expected line is derived by hand from those, never from a run of the engine. '|' in an expected line is one TAB.
// OLD = the v1.6.0 root (commit 7ad2dc3, ic-diff.sh sha256/8 15e1f3f6), read with `git show`; skipped when unreachable,
// a failure under CI=true. A row whose OLD output equals the new one is a regression pin and says "stay".
// Mutants: one anchored, exact-once edit of the program; the named row must then differ. A crash (awk rc != 0) is never a kill.
// Spawns: capSync only (test/spawn-cap.mjs); `awk` is the host's awk, run under LC_ALL=C.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { capSync } from './spawn-cap.mjs';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');
const AWK_CAP = 20000;
const skip = process.platform === 'win32' ? 'awk row: POSIX hosts only' : false;

// ---- the programs ------------------------------------------------------------------------------------------------------
function extract(text, name) {
    const a0 = `\n${name}='\n`;
    const i = text.indexOf(a0);
    assert.ok(i >= 0 && text.indexOf(a0, i + 1) < 0, `${name}=' appears exactly once`);
    const s = i + a0.length;
    const e = text.indexOf("\n'\n", s);
    assert.ok(e > s, `${name} closes with a lone quote line`);
    return text.slice(s, e + 1);
}
const PROG = extract(readFileSync(join(PKG, 'ic-diff.sh'), 'latin1'), 'IC_AWK');

const OLD_SHA = '7ad2dc3';
const OLD_SHA8 = '15e1f3f6';
let OLD = null;
let OLD_WHY = false;
if (!skip) {
    const have = capSync('git', ['cat-file', '-e', `${OLD_SHA}^{commit}`], { cwd: PKG }, 30000, 'git cat-file ic names');
    if (have.status === 0) {
        const r = capSync('git', ['show', `${OLD_SHA}:ic-diff.sh`], { cwd: PKG, maxBuffer: 1 << 26 }, 30000, 'git show ic names');
        assert.equal(r.status, 0, `git show ${OLD_SHA}:ic-diff.sh`);
        assert.equal(createHash('sha256').update(r.stdout).digest('hex').slice(0, 8), OLD_SHA8);
        OLD = extract(r.stdout.toString('latin1'), 'IC_AWK');
    } else OLD_WHY = `commit ${OLD_SHA} not available (shallow clone?)`;
}
const OLD_SKIP = skip || (OLD_WHY && process.env.CI !== 'true' ? OLD_WHY : false);

function runAwk(prog, lines) {
    const r = capSync('awk', ['-v', 'fns=get', prog], {
        input: Buffer.from(lines.join('\n') + '\n', 'latin1'), env: { ...process.env, LC_ALL: 'C' }, maxBuffer: 1 << 24,
    }, AWK_CAP, 'awk IC_AWK (ic-diff-names)');
    const out = r.stdout.toString('latin1');
    return { rc: r.status, err: r.stderr.toString('latin1'), out: out === '' ? [] : out.replace(/\n$/, '').replaceAll('\t', '|').split('\n') };
}

// ---- canned rows (ASSERTIONS head) --------------------------------------------------------------------------------------
const V = 'v8-version,14,6,202,34,-node.28,0';
const U = 'file:///w/drv.js';
const a = '0x3bcd762b6930';
const b = '0x3bcd762b7000';
const m = '0x3bcd762b5000';
const cc = (A, name) => `code-creation,JS,10,1,${A},8,${name},0x1,~`;
const si = (A, id) => `code-source-info,${A},${id},0,9,C0O0,,`;
const ic = (A, key) => `LoadIC,${A},1,3,12,0,1,0x5,${key},,`;
const ss = (id, url) => `script-source,${id},${url},x`;
const S = ss(7, U);
const P0 = [V, cc(m, `main ${U}:1:1`), S, si(m, 7)];   // lines 1-4
const G = cc(a, `get ${U}:2:13`);
const I = si(a, 7);
const L = ic(a, 'x');
const Y = ic(b, 'y');
const HEAPN = 'new,MemoryChunk,0x1f00,262144';
const HEAPD = 'delete,MemoryChunk,0x1f00';

const REC = 'S get|LoadIC|drv.js:3:12|x|1||';
const RECY = 'S get|LoadIC|drv.js:3:12|y|1||';
const GAP = 'no code-source-info row for a code-creation of a target';
const TXT = "the script text of a code-creation is not its script's url";
const NONE = 'no code-source-info row in the log';
const TWO = 'two script-source rows for one script id';
const SSP = 'script-source does not parse';
const CSP = 'code-source-info does not parse';
const NOF = 'code-source-info does not follow its code-creation';
const NOS = 'no script-source row for the script of a code-source-info row';
const X = (why, n, more = 0) => `X ${why} at log line ${n}${more ? ` (+${more} more X line(s))` : ''}`;

// [id, lines, expected new output, expected v1.6.0 output]. old === null means "stay": v1.6.0 prints the same.
const ROWS = [];
const row = (id, lines, want, old = null) => ROWS.push({ id, lines, want, old });

row('1 a row of each kind', [...P0, G, I, L], [REC]);
row('1b script-source directly before its source-info row', [V, G, S, I, L], [REC]);
// 2: `get /users <url>` is a method named `get /users`, not get. v1.6.0 takes it (rest starts with /)
row('2 name holding a slash', [...P0, G, I, cc(b, `get /users ${U}:4:3`), si(b, 7), Y, L], [REC], [RECY, REC]);
row('3 eval, url <unknown>', [...P0, G, I, `code-creation,Eval,10,1,${b},8,get /users :1:12,0x1,~`, ss(8, '<unknown>'), si(b, 8), Y, L], [REC], // v1.6.0 takes the base from the NAME: after its last `/`, `users `
    ['S get|LoadIC|users :3:12|y|1||', REC]);
row('4 stay: a folder name ending in a space', [V, cc(a, 'get /w/a /lib.cjs:2:13'), ss(7, '/w/a /lib.cjs'), I, L], ['S get|LoadIC|lib.cjs:3:12|x|1||']);
row('4b stay: url with regex characters is compared as text', [V, cc(a, 'get file:///w/a+(b)[c].js:2:13'), ss(7, 'file:///w/a+(b)[c].js'), I, L], ['S get|LoadIC|a+(b)[c].js:3:12|x|1||']);
row('4c a url that differs by one character where a regex would take any', [...P0, cc(a, 'get file:///w/drvXjs:2:13'), I], [X(TXT, 6)], []);
row('5a gap before an IC row', [...P0, G, L], [X(GAP, 6)], [REC]);
row('5b gap at the end of the log', [...P0, G], [X(GAP, 5)], []);
row('5c gap before another code-creation', [...P0, G, cc(b, `other ${U}:9:1`), si(b, 7)], [X(GAP, 6)], []);
// END and the IC rule name the same line when the IC row is the last one, so a row after it tells them apart
row('5d gap is named at the IC row, not later', [...P0, G, L, cc(b, `other ${U}:9:1`), si(b, 7)], [X(GAP, 6)], [REC]);
row('6 name holding another url', [...P0, cc(a, 'get /users file:///w/other.js:4:3'), I], [X(TXT, 6)], []);
row('7 no accepted code-source-info row', [V, 'code-creation,Builtin,3,1,0x1000,8,Foo'], [X(NONE, 2)], []);
// an excerpt with no source rows at all: the gap at the IC row, then C6 at the last line
row('7b no source rows at all', [V, G, L], [X(GAP, 3, 1)], [REC]);
row('8a two script-source rows for one id', [...P0, S], [X(TWO, 5)], []);
row('8d two script-source rows for one id, another url', [...P0, ss(7, 'file:///w/b.js')], [X(TWO, 5)], []);
row('8b script-source with 3 fields', [...P0, 'script-source,8,file:///w/b.js'], [X(SSP, 5)], []);
row('8c script-source id not decimal', [...P0, ss('z', 'file:///w/b.js')], [X(SSP, 5)], []);
row('9 whole heap rows carry', [...P0, G, HEAPN, HEAPD, I, L], [REC]);
row('10a another row does not carry', [...P0, G, 'v8-platform,z', I, L], [X(GAP, 6, 1)], [REC]);
row('10b heap row with a tail does not carry', [...P0, G, `${HEAPN} ${U}:9:1,0x1,~`, I, L], [X(GAP, 6, 1)], [REC]);
row('10c heap row with one field more does not carry', [...P0, G, `${HEAPN},1`, I, L], [X(GAP, 6, 1)], [REC]);
row('10d heap row with text before does not carry', [...P0, G, `new,x,${HEAPN}`, I, L], [X(GAP, 6, 1)], [REC]);
row('10e heap row with a space in the kind does not carry', [...P0, G, 'new,Memory Chunk,0x1f00,262144', I, L], [X(GAP, 6, 1)], [REC]);
row('11a another address', [...P0, G, si('0x3bcd762b6931', 7), L], [X(NOF, 6, 1)], [REC]);
row('11b source-info not right after', [...P0, si(m, 7)], [X(NOF, 5)], []);
row('11c source-info with 4 fields', [...P0, G, `code-source-info,${a},7,0`, L], [X(CSP, 6, 1)], [REC]);
row('11c2 source-info id not decimal', [...P0, G, si(a, 'z'), L], [X(CSP, 6, 1)], [REC]);
row('11d no script-source row for the id', [...P0, G, si(a, 9), L], [X(NOS, 6)], [REC]);
// C3 holds for every source-info row, not only for the asked function's
row('11e no script-source row for the id, not a target', [...P0, cc(b, `other ${U}:9:1`), si(b, 9)], [X(NOS, 6)], []);
row('11f source-info with 4 fields, not a target', [...P0, cc(b, `other ${U}:9:1`), `code-source-info,${b},7,0`], [X(CSP, 6)], []);
row('12 the row above is a forged target', [...P0, cc(b, `q ${U}:9:1`), cc(a, `get ${U}:9:1`), si(b, 7), L], [X(NOF, 7, 1)], [REC]);
row('13 the address of the row above', [...P0, cc(b, `q ${U}:9:1`), G, I, L, cc('0x10', `z ${U}:9:1`), si(b, 7)], [REC, X(NOF, 10)], [REC]);
row('14 a name ends its row and starts a script-source row', [...P0, cc(a, `get ${U}:9:1`), `script-source,999999,z ${U}:9:1,0x1,~`, I, L], [X(SSP, 6, 2)], [REC]);
row('15 stay: a kind outside the allowlist, one X only', [...P0, `code-creation,JS,14,1,${a},8,get ${U}:2:13,0x1,~`, I], [X('code kind outside the allowlist: JS,14', 5)]);
// review r1: B1 the digits half of C4 "exactly", B2 the distance condition of both carries, B3 the no-line:col half of C5
row('16 name is get <own url>:1:2', [...P0, G, I, cc(b, `get ${U}:1:2 ${U}:4:3`), si(b, 7), Y, L], [REC], [RECY, REC]);
// the RegExp row covers get's addresses, so an accepted source-info row would hide get's site with no X at all
row('17 a script-source row carries only the row right before it', [V, G, S, I, `code-creation,JS,10,1,${b},64,z ${U}:1:1,0x1,~`,
    'code-creation,RegExp,4,1,0x0,99999999999999999,q', 'v8-platform,z /w/z.js:9:1,0x1,~', 'script-source,8,/w/z.js,x', si(b, 8), L], [X(NOF, 9)], []);
row('18 a heap row carries only the row right before it', [...P0, cc(b, `q ${U}:9:1`), 'v8-platform,z', HEAPN, si(b, 7)], [X(NOF, 8)], []);
row('19 a target name with no line:col', [...P0, cc(a, `get ${U}`), I, L], [X(TXT, 6)], [REC]);
// 4 fields, V8's own tail: the id field is `7 <url>:9:1`, so digits at one end only must not pass
row('20 script-source id with a tail', [...P0, G, `script-source,7 ${U}:9:1,0x1,~`, I, L], [X(SSP, 6, 2)], [REC]);

for (const r of ROWS) {
    test(`ic-diff names ${r.id}`, { skip }, () => {
        const got = runAwk(PROG, r.lines);
        assert.equal(got.rc, 0, got.err);
        assert.deepEqual(got.out, r.want);
    });
}
for (const r of ROWS) {
    test(`ic-diff names ${r.id}: on v1.6.0 ${r.old === null ? 'the same (regression pin)' : 'it differs (red on old)'}`, { skip: OLD_SKIP }, () => {
        assert.ok(OLD, `${OLD_WHY} (CI=true: a history row fails, never skips)`);
        const got = runAwk(OLD, r.lines);
        assert.equal(got.rc, 0, got.err);
        assert.deepEqual(got.out, r.old === null ? r.want : r.old);
        if (r.old !== null) assert.notDeepEqual(r.old, r.want);
    });
}

// ---- mutants: [id, rows that must differ, exact-once edits] --------------------------------------------------------------
const MUTANTS = [
    ['script-source-no-carry', ['1', '1b'], [['URL[$2] = $3; if (PN == NR - 1) PN = NR', 'URL[$2] = $3']]],
    ['old-prefix-bind', ['2', '3', '6'], [['if (substr(PT, 1, length(p)) == p && substr(PT, length(p) + 1) ~ /^[0-9]+:[0-9]+$/) {', 'if (1) {']]],
    ['unknown-not-empty', ['3'], [['  if (u == "<unknown>") u = ""\n', '']]],
    ['split-url-at-last-space', ['4'], [['  p = PF " " u ":"\n', '  sub(/^.* /, "", u); p = PF " " u ":"\n']]],
    ['url-as-regex', ['4b', '4c'], [['substr(PT, 1, length(p)) == p &&', 'PT ~ ("^" p) &&']]],
    ['no-gap-at-IC', ['5d'], [['$1 in IC {\n  if (PF != "") gap()\n', '$1 in IC {\n']]],
    ['no-gap-at-END', ['5b'], [['  if (PF != "") gap()\n  if (!NCSI)', '  if (!NCSI)']]],
    ['no-gap-on-other-rows', ['5c'], [['PF != "" { gap() }\n', '']]],
    ['no-script-text-X', ['4c', '6'], [['x("the script text of a code-creation is not its script\\047s url")', 'u = u']]],
    ['no-C6', ['7'], [['  if (!NCSI) x("no code-source-info row in the log")\n', '']]],
    ['second-id-accepted', ['8a'], [['if ($2 in URL) {', 'if (0) {']]],
    ['second-id-other-url-accepted', ['8d'], [['if ($2 in URL) {', 'if (($2 in URL) && URL[$2] == $3) {']]],
    ['script-source-any-fields', ['8b', '14'], [['NF != 4 || ', '']]],
    ['script-source-any-id', ['8c'], [[' || $2 !~ /^[0-9]+$/) { x("script-source', ') { x("script-source']]],
    ['heap-no-carry', ['9'], [['{ if (PN == NR - 1) PN = NR; next }', '{ next }']]],
    ['another-row-carries', ['10a'], [['PF != "" { gap() }\n', '$1 == "v8-platform" { if (PN == NR - 1) PN = NR; next }\nPF != "" { gap() }\n']]],
    ['heap-regex-open-end', ['10b', '10c'], [['(,[0-9]+)?$/', '(,[0-9]+)?/']]],
    ['heap-regex-open-start', ['10d'], [['/^(new|delete),', '/(new|delete),']]],
    ['heap-regex-any-kind', ['10e'], [[',[A-Za-z]+,0x[0-9a-fA-F]+(,', ',[^,]+,0x[0-9a-fA-F]+(,']]],
    ['no-distance-test', ['11b'], [['PN != NR - 1 || ', '']]],
    ['source-info-any-fields', ['11c'], [['NF < 5 || ', '']]],
    ['source-info-any-id', ['11c2'], [[' || $3 !~ /^[0-9]+$/', '']]],
    ['no-script-id-check', ['11e'], [['  if (!($3 in URL)) { x("no script-source row for the script of a code-source-info row"); PF = ""; next }\n', '']]],
    ['script-id-check-for-targets-only', ['11e'], [['if (!($3 in URL)) {', 'if (PF != "" && !($3 in URL)) {']]],
    ['source-info-parse-for-targets-only', ['11f'], [['if (NF < 5 || $3 !~ /^[0-9]+$/) {', 'if (PF != "" && (NF < 5 || $3 !~ /^[0-9]+$/)) {']]],
    ['pending-not-cleared-on-no-script', ['11d'], [['row"); PF = ""; next }', 'row"); next }']]],
    ['no-address-test', ['12', '13'], [[' || ($2 "") != PA', '']]],
    ['pending-set-after-kind-check', ['15'], [['  if (NF == 9) { PN = NR; PA = $5 }\n', ''],
        ['  add(hex($5), $6 + 0, $3, "", "", "")\n', '  if (NF == 9) { PN = NR; PA = $5 }\n  add(hex($5), $6 + 0, $3, "", "", "")\n']]],
    ['bind-any-after-url', ['16'], [[' && substr(PT, length(p) + 1) ~ /^[0-9]+:[0-9]+$/', '']]],
    ['script-source-carries-always', ['17'], [['URL[$2] = $3; if (PN == NR - 1) PN = NR', 'URL[$2] = $3; PN = NR']]],
    ['heap-carries-always', ['18'], [['{ if (PN == NR - 1) PN = NR; next }', '{ PN = NR; next }']]],
    ['no-line-col-test', ['19'], [['!sub(/:[0-9]+:[0-9]+$/, "", r) || ', 'sub(/:[0-9]+:[0-9]+$/, "", r) < 0 || ']]],
    ['script-source-id-digits-first', ['20'], [['$2 !~ /^[0-9]+$/) { x("script-source', '$2 !~ /^[0-9]+/) { x("script-source']]],
    ['script-source-id-digits-last', ['20'], [['$2 !~ /^[0-9]+$/) { x("script-source', '$2 !~ /[0-9]+$/) { x("script-source']]],
];

function mutate(id, edits) {
    let p = PROG;
    for (const [from, to] of edits) {
        const n = p.split(from).length - 1;
        assert.equal(n, 1, `mutant ${id}: anchor must match exactly once, matched ${n}: ${from}`);
        p = p.replace(from, () => to);
    }
    return p;
}
const byId = (id) => { const r = ROWS.find((x) => x.id.split(' ')[0] === id); assert.ok(r, `no row ${id}`); return r; };
const killed = (got, want) => got.rc === 0 && JSON.stringify(got.out) !== JSON.stringify(want);

for (const [id, rows, edits] of MUTANTS) {
    test(`ic-diff names mutant ${id}: changes the record of row(s) ${rows.join(',')}`, { skip }, () => {
        const p = mutate(id, edits);
        for (const rid of rows) {
            const r = byId(rid);
            const got = runAwk(p, r.lines);
            assert.equal(got.rc, 0, `mutant ${id} row ${rid} crashed (not a kill): ${got.err}`);
            assert.ok(killed(got, r.want), `mutant ${id} survived row ${rid}: ${JSON.stringify(got.out)}`);
        }
    });
}

test('ic-diff names mutant control: a planted `function (` is a crash, never a kill', { skip }, () => {
    const r = byId('1');
    const got = runAwk(`function (\n${PROG}`, r.lines);
    assert.notEqual(got.rc, 0, JSON.stringify(got.out));
    assert.equal(killed(got, r.want), false);
});
