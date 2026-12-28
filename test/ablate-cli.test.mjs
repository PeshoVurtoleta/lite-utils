// test/ablate-cli.test.mjs -- lib/ablate.sh (the --ablate FLAG checks) by itself, against a JS reader and rule (BigInt for N)
// over the 964 flags of the recorded v26.8.2 listing and over a crafted one; then --ablate of the two built roots that hold it,
// allocation-diff.sh and deopt-diff.sh, from one table. TIER: DETERMINISTIC (fake node, no timing).
// LIMIT (LEDGER #260): the fake node lists what the row tells it. These rows prove what the fragment and the tools do with a
// listing, never that a real node holds the value.
//
// Rows (each is a function of a fragment pair -> its list of problems, [] = green):
//   F-READ   the whole table with and without abl_prep, both listings: its `%` rows are the JS reader's, the rest is untouched
//   F-SWEEP  every recorded flag twice: the FLAG that would change it and the one that states its default
//   F-CRAFT  FLAGs on the crafted listing: aliases by prefix, a name that starts with no-, int64, blanks, a foreign default
//   F-INT    abl_int and abl_fits: every type at both bounds and one past them
//   F-HELD   abl_held on D / A / B listings (the first read, with FLAG, without it), each with 0 and 2 --v8-flags tokens
//   F-FAIL   abl_row alone: awk that prints its rows and fails, a node killed after a whole listing, no such node, an empty listing
// Teeth: FM1-FM7 (one-match edits on copies), run on every row but F-SWEEP, turn exactly their declared rows red, each with
// its reason text; a planted `if then` is a broken build, never a kill. bash is the one on PATH (3.2 on macOS, 5 on Linux).
// Both roots (a cell is run on each; what it wants is written once):
//   SAME-TEXT  20 refusals: exit 2, the whole output, the node starts with their argv, no --out tree
//   ACCEPTED   A1 the default --runs, a trace that follows FLAG: DIFF. A2 two --v8-flags tokens, one trace for both legs: SAME.
//              The whole argv log of each
//   PARITY     PA1, PD1, PD2: the modes that take no --ablate, against the root from before it (from the git history): exit code,
//              stdout, stderr, argv log and --out tree, byte for byte
// Teeth: TM1-TM3 on each root move the exit code of their own cell and of no other cell of TEETH; a changed word of one text is
// red; the root from before --ablate exits 2 on A1 with no node start; an empty argument in the slot of FLAG moves the argv log
// of PARITY and nothing else. Without the commit of the old root its rows are red when CI is 'true', a named skip elsewhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { whichOn } from './nul-awk.mjs';
import {
    CRAFTED, ENV, LIVE, RECORDED, ROOT, TOOLS, argvLog, broken, brokenRoot, canonical, cli, drive, entry, fakeNode, file, fits,
    folder, heldRule, missingPin, pinnedRoot, readListing, rootVariant, rule, runIn, skip, sweepFlags, variant, wholeRun, withDefault,
} from './ablate-cli-harness.mjs';

const REC = readListing(RECORDED);
const CRA = readListing(CRAFTED);
const listing = new Map();   // one file per text
function onDisk(text) {
    if (!listing.has(text)) listing.set(text, file('listing.txt', text));
    return listing.get(text);
}
const some = (problems) => (problems.length > 6 ? [...problems.slice(0, 6), `... ${problems.length - 6} more`] : problems);
function diffs(what, got, want) {   // line by line; the counts first
    const p = got.length === want.length ? [] : [`${what}: ${got.length} rows, want ${want.length}`];
    for (let i = 0; i < want.length; i++) if (got[i] !== want[i]) p.push(`${what}: got ${got[i]}, want ${want[i]}`);
    return some(p);
}
const clean = (r) => broken(r) ?? (r.err === '' ? null : `stderr: ${r.err}`);

// ---- the rows -----------------------------------------------------------------------------------------------------------
function fRead(frag) {
    const p = [];
    for (const [what, text, table] of [['recorded', RECORDED, REC], ['crafted', CRAFTED, CRA]]) {
        const read = (how) => drive(frag, 'table', [how, fakeNode().node], { env: { FAKE_D: onDisk(text) } });
        const plain = read('plain');
        const prep = read('prep');
        const bad = clean(plain) ?? clean(prep);
        if (bad) return [bad];
        const rows = prep.out.split('\n');
        const extra = rows.filter((l) => l.startsWith('%'));
        const want = [...table].filter(([, row]) => row.def !== null).map(([name, row]) => `%${name} ${row.def}`);
        if (extra.length === 0) p.push(`${what}: 0 % rows, want ${want.length}`);
        else p.push(...diffs(`${what} % rows`, extra, want));
        if (rows.filter((l) => !l.startsWith('%')).join('\n') !== plain.out) p.push(`${what}: the rows without % differ from the plain table`);
        p.push(...diffs(`${what} plain`, plain.out.split('\n'), ['', ...[...table].map(([name, row]) => `${name} ${row.type}`), 'end', '']));
    }
    return p;
}

const spoken = (v) => (v.kind === 'on' ? `on|${v.def}|${v.key}|${v.ask} rc 0` : `die: ${v.die} rc 2`);
function checkAll(frag, text, table, flags) {
    fakeNode().log();
    const r = drive(frag, 'check', [fakeNode().node], { env: { FAKE_D: onDisk(text) }, input: `${flags.join('\n')}\n` });
    const bad = clean(r);
    if (bad) return [bad];
    const got = r.out.split(/\n(?=rc \d+\n)/).join(' ').split('\n').slice(0, -2);   // one line per FLAG; `end` is dropped
    const p = got.length === flags.length ? [] : [`${got.length} answers for ${flags.length} FLAGs`];
    flags.forEach((f, i) => { if (got[i] !== spoken(rule(f, table))) p.push(`${f}: got ${got[i]}, want ${spoken(rule(f, table))}`); });
    const log = fakeNode().log();
    if (log.length !== 1) p.push(`${log.length} node spawns, want 1`);
    return some(p);
}

// FLAG -> the outcome as a person reads it off the crafted listing: rule() must agree before it judges the fragment
const CRAFT = {
    on: ['--no-bool-on', '--no_bool_on', '--no-opt', '--no-opt-x', '--no-under-flag', '--no-under_flag', '--no-no-warp', '--no-last',
        '--int-f=100', '--int_f=0', '--int-f=2147483647', '--int-f=-2147483648', '--neg-int=3', '--int64-f=7', '--int64-f=5',
        '--uint-f=0', '--uint-f=4294967295', '--uint64-f=1', '--size-f=9', '--under-int=1', '--under_int=-9'],
    noop: ['--bool-on', '--no-bool-off', '--opt', '--under-flag', '--no-warp', '--int-f=460', '--neg-int=-3', '--int64-f=-5',
        '--uint-f=7', '--size-f=0', '--under-int=9'],
    form: ['--bool-off', '--int-f=2147483648', '--int-f=4294967756', '--int-f=0460', '--int-f=abc', '--int-f=1=2', '--uint-f=-1',
        '--uint-f=4294967296', '--uint64-f=18446744073709551615', '--odd-int=4', '--void-int=4', '--short-f=4', '--float-f=1.5', '--float-b=2',
        '--maybe-f', '--no-maybe-f', '--foreign', '--no-foreign'],
    nodef: ['--nodef=3', '--nodef-b', '--no-nodef-b'],
    refused: ['--string-f=x', '--no-trace-f', '--int-f', '--int-f=', '--no-int-f', '--bool-on=1', '--no-bool-on=1', '--warp',
        '--lost', '--no-late', '--no-nope', '--BOOL-ON', '--no-', '--', 'opt'],
};
const CRAFT_FLAGS = Object.values(CRAFT).flat();
const fCraft = (frag) => checkAll(frag, CRAFTED, CRA, CRAFT_FLAGS);

const TYPES = ['int', 'int64', 'uint', 'uint64', 'size_t'];
const ARABIC_ONE = String.fromCharCode(0x661);   // a digit of another script
const INTS = ['0', '1', '7', '460', '-1', '-460', '1'.repeat(40), `-${'9'.repeat(40)}`,
    '', '-', '--1', '-0', '00', '01', '-01', '+1', '1e3', '1.5', '0x10', ' 1', '1 ', '1 2', 'x', ARABIC_ONE, `1${ARABIC_ONE}`];
const BOUNDS = [31n, 32n, 63n, 64n].flatMap((k) => [2n ** k - 1n, 2n ** k, 2n ** k + 1n]).flatMap((n) => [`${n}`, `-${n}`]);
const FITS = [...TYPES, 'int16', 'float'].flatMap((t) => ['0', '1', '-1', '9', '10', '-10', '1'.repeat(40), `-${'1'.repeat(40)}`, ...BOUNDS]
    .map((n) => `${t} ${n}`));
function fInt(frag) {
    const p = [];
    for (const [mode, cells, yes] of [['int', INTS, canonical], ['fits', FITS, (c) => fits(...c.split(' '))]]) {
        const r = drive(frag, mode, [], { input: `${cells.join('\n')}\n` });
        const bad = clean(r);
        if (bad) return [bad];
        const got = r.out.split('\n').slice(0, -2);
        if (got.length !== cells.length) p.push(`abl_${mode}: ${got.length} answers for ${cells.length} cells`);
        cells.forEach((c, i) => { if (got[i] !== (yes(c) ? '0' : '1')) p.push(`abl_${mode} ${c}: got ${got[i]}, want ${yes(c) ? 0 : 1}`); });
    }
    return some(p);
}

// [FLAG, flag as listed, default in A, default in B, outcome with 0 tokens, with 2]. D is HELD_D; null = the entry has no default.
// Outcome: ok; 'with' / 'both' = "with it" / "with and without it"; noA / noB = that listing has no default for the flag
const HELD = [
    ['--no-bool-on', 'bool-on', '--no-bool-on', '--bool-on', 'ok', 'ok'],
    ['--no-bool-on', 'bool-on', '--bool-on', '--bool-on', 'with', 'both'],                          // the node ignores it
    ['--no-bool-on', 'bool-on', '--no-bool-on', '--no-bool-on', 'ok', 'both'],                      // a token has set it already
    ['--int-f=100', 'int-f', '--int-f=100', '--int-f=460', 'ok', 'ok'],
    ['--int-f=100', 'int-f', '--int-f=50', '--int-f=460', 'with', 'with'],                          // the node cuts the value
    ['--int-f=100', 'int-f', '--int-f=460', '--int-f=100', 'with', 'with'],                         // it holds without FLAG only
    ['--uint64-f=9223372036854775807', 'uint64-f', '--uint64-f=9223372036854775807', '--uint64-f=18446744073709551615', 'ok', 'ok'],
    ['--no-under-flag', 'under_flag', '--no-under_flag', '--no-under-flag', 'ok', 'both'],          // `_` in A, `-` in B
    ['--no-under-flag', 'under_flag', '--no-under-flag', '--no-under_flag', 'ok', 'both'],          // `-` in A, `_` in B
    ['--no-under_flag', 'under_flag', '--no-under_flag', '--under_flag', 'ok', 'ok'],
    ['--no-bool-on', 'bool-on', null, '--bool-on', 'noA', 'noA'],
    ['--no-bool-on', 'bool-on', '--no-bool-on', null, 'ok', 'noB'],
    ['--no-opt', 'opt', '--no-opt', '--opt', 'ok', 'ok'],   // A and B list opt-x before opt, D has no opt-x
];
const TOKENS = ['--bool-off', '--size-f=1'];
const HELD_D = CRAFTED.split('  --opt-x (opt-x)\n        type: bool  default: --opt-x\n').join('');
const DIRTY = 0;   // the HELD line that runs with node's own variables set
function heldCases() {
    return HELD.flatMap(([flag, name, a, b, zero, two], i) => [[[], zero], [TOKENS, two]].map(([tokens, outcome]) => {
        const v = rule(flag, CRA);
        const want = heldRule({ node: fakeNode().node, flag, key: v.key, ask: v.ask, tokens, a, b });
        return { flag, name, a, b, tokens, outcome, v, want, dirty: i === DIRTY, id: `${flag} A ${a} B ${b} ${tokens.length} tokens` };
    }));
}
function fHeld(frag) {
    const p = [];
    for (const c of heldCases()) {
        fakeNode().log();
        const env = {
            FAKE_FLAG: c.flag, FAKE_D: onDisk(HELD_D),
            FAKE_A: onDisk(withDefault(CRAFTED, c.name, c.a)), FAKE_B: onDisk(withDefault(CRAFTED, c.name, c.b)),
            ...(c.dirty ? { NODE_OPTIONS: '--no-warnings', NODE_COMPILE_CACHE: '/nonexistent-abl-cache' } : {}),
        };
        const r = drive(frag, 'held', [fakeNode().node, c.flag, ...c.tokens], { env });
        const bad = clean(r);
        if (bad) return [bad];
        const want = c.want.die === null ? `accepted|${c.v.def}|${c.v.key}|${c.v.ask}|kept\nend\n` : `die: ${c.want.die}\n`;
        const line = (s) => s.trimEnd().split('\n').join(' ');
        if (r.out !== want || r.status !== (c.want.die === null ? 0 : 2)) {
            p.push(`${c.id}: got ${line(r.out)} (exit ${r.status}), want ${line(want)}`);
        }
        const reads = c.want.reads.map((argv) => `${argv.map((a) => `<${a}>`).join('')}|unset|unset`);
        p.push(...diffs(`${c.id}: node argv`, fakeNode().log(), reads));
    }
    return some(p);
}

function fFail(frag) {
    const { node } = fakeNode();
    const gone = '/nonexistent-abl/node';
    const env = { FAKE_FLAG: '--no-bool-on', FAKE_D: onDisk(CRAFTED), FAKE_A: onDisk(CRAFTED) };
    const awk = whichOn('awk', ENV.PATH, ENV);
    assert.ok(awk.startsWith('/') && !awk.includes("'"), `awk on PATH: ${awk}`);
    const shim = file('awk', `#!/bin/sh\n'${awk}' "$@"\nexit 5\n`, 0o755);
    const p = [];
    for (const [what, exe, more, text] of [
        ['awk exit 5', node, { PATH: `${shim.slice(0, -'/awk'.length)}:${ENV.PATH}` }, 'die: NODE --no-bool-on --v8-options lists no V8 flag\n'],
        ['node killed', node, { FAKE_DIE: '1' }, 'die: cannot run NODE --no-bool-on --v8-options\n'],
        ['no such node', gone, {}, 'die: cannot run NODE --no-bool-on --v8-options\n'],
        ['empty listing', node, { FAKE_A: onDisk('') }, 'die: NODE --no-bool-on --v8-options printed nothing\n'],
    ]) {
        fakeNode().log();
        const r = drive(frag, 'row', ['bool-on', exe, '--no-bool-on'], { env: { ...env, ...more } });
        const bad = what === 'node killed' ? broken(r) : clean(r);   // bash names the killed child on stderr
        if (bad) return [bad];
        const want = text.replace('NODE', () => exe);
        const got = r.out.startsWith('accepted') ? 'accepted' : `got ${r.out.trimEnd()}`;
        if (r.out !== want || r.status !== 2) p.push(`${what}: ${got} (exit ${r.status}), want ${want.trimEnd()}`);
        const n = fakeNode().log().length;
        if (n !== (exe === gone ? 0 : 1)) p.push(`${what}: ${n} starts of the fake node`);
    }
    return p;
}

const ROWS = { 'F-READ': fRead, 'F-CRAFT': fCraft, 'F-INT': fInt, 'F-HELD': fHeld, 'F-FAIL': fFail };

// ---- the oracle by itself ----
const tally = (xs) => Object.fromEntries([...new Set(xs)].sort().map((x) => [x, xs.filter((y) => y === x).length]));
const SWEEP = sweepFlags(REC);
test('oracle: the recorded listing has 964 flags by type and default; the outcomes of the 1928 sweep FLAGs', () => {
    assert.equal(createHash('sha256').update(RECORDED).digest('hex').slice(0, 8), '5ab84606');
    // by a plain count of its lines, without the reader
    assert.deepEqual(tally([...RECORDED.matchAll(/^ +type: ([a-z0-9_]+) {2}default: ./gm)].map((m) => m[1])),
        { bool: 754, float: 12, int: 105, maybe_bool: 10, size_t: 22, string: 42, uint: 20, uint64: 2 });
    assert.deepEqual(tally([...REC.values()].map((r) => r.type)),
        { bool: 751, float: 12, int: 105, maybe_bool: 10, size_t: 22, string: 42, uint: 20, uint64: 2 }, 'three bools have an uppercase name: no reader takes them');
    const bools = [...REC].filter(([, r]) => r.type === 'bool');
    assert.deepEqual([bools.filter(([n, r]) => r.def === `--${n}`).length, bools.filter(([n, r]) => r.def === `--no-${n}`).length], [242, 509]);
    assert.equal(SWEEP.length, 1928);
    assert.deepEqual(tally(SWEEP.map((f) => rule(f, REC).kind)), { form: 299, noop: 624, on: 359, refused: 646 });
});
test('oracle: rule() reads every crafted FLAG as a person does, heldRule() every D / A / B line', () => {
    assert.equal(CRA.size, 25);
    for (const [kind, flags] of Object.entries(CRAFT)) for (const f of flags) assert.equal(rule(f, CRA).kind, kind, f);
    const tail = {
        with: / with it$/, both: / with and without it$/,
        noA: /(?:node|size-f=1) --no-bool-on --v8-options lists no /, noB: /size-f=1 --v8-options lists no /,
    };
    assert.equal(readListing(HELD_D).size, 24);
    assert.equal(heldCases().length, 26);
    for (const c of heldCases()) {
        assert.equal(c.v.kind, 'on', `${c.id}: FLAG must pass abl_check on D`);
        if (c.outcome === 'ok') assert.equal(c.want.die, null, c.id);
        else assert.match(String(c.want.die), tail[c.outcome], c.id);
    }
    assert.deepEqual([INTS.filter(canonical).length, FITS.filter((c) => fits(...c.split(' '))).length], [8, 60]);
});

// ---- the live fragment ----
for (const [id, row] of Object.entries(ROWS)) test(`${id} the live fragment: no problem`, { skip }, () => { assert.deepEqual(row(LIVE), []); });
const PARTS = 4;
for (let k = 0; k < PARTS; k++) {
    test(`F-SWEEP ${k + 1}/${PARTS} the live fragment: outcome, text, ABL_DEF, ABL_KEY, ABL_ASK of 482 FLAGs, 1 node spawn`, { skip }, () => {
        const flags = SWEEP.filter((f, i) => i % PARTS === k);
        assert.equal(flags.length, 482);
        assert.deepEqual(checkAll(LIVE, RECORDED, REC, flags), []);
    });
}

// ---- the teeth ----
const P_RULE = 'p != "" { if (match($0, /^ +type: [a-z0-9_]+/)) { t = substr($0, RSTART, RLENGTH); sub(/^ +type: /, "", t); print p " " t }; p = "" }';
const P_NAME = '/^  --[a-z0-9_-]+ \\(/ { p = $1; sub(/^--/, "", p); gsub(/_/, "-", p) }';
const MUTANTS = [   // [id, what, edits, red rows, the row that names the reason, the reason]
    ['FM1', 'abl_check finds its default row by name prefix', [['ablate', 're="$nl%$b ([^$nl]+)$nl"', 're="$nl%$b[^ ]* ([^$nl]+)$nl"']],
        ['F-CRAFT'], 'F-CRAFT', /^--no-opt: got die: [^,]*, default --opt-x\) rc 2,/],
    ['FM2', 'abl_int takes -0', [['ablate', '0) [[ "$1" == 0 ]] ;;', '0) : ;;']], ['F-INT'], 'F-INT', /^abl_int -0: got 0, want 1$/],
    ['FM3', 'the negative int64 bound one lower', [['ablate', 'int64:-*) m=9223372036854775808', 'int64:-*) m=9223372036854775807']],
        ['F-INT'], 'F-INT', /^abl_fits int64 -9223372036854775808: got 1, want 0$/],
    ['FM4', 'abl_row keeps the rows of a failed awk', [['ablate', '|| rows=""', '|| :']], ['F-FAIL'], 'F-FAIL', /^awk exit 5: accepted /],
    ['FM5', 'the awk variable p of lib/v8flags.sh renamed',
        [['v8flags', P_RULE, P_RULE.replaceAll('print p ', 'print q ').replace('p != ""', 'q != ""').replace('p = "" }', 'q = "" }')],
            ['v8flags', P_NAME, '/^  --[a-z0-9_-]+ \\(/ { q = $1; sub(/^--/, "", q); gsub(/_/, "-", q) }']],
        ['F-READ', 'F-CRAFT', 'F-HELD'], 'F-READ', /^recorded: 0 % rows, want 964$/],
    ['FM6a', "abl_held compares A's row as printed", [['ablate', 'ad=$ABL_ROWD', 'ad=$ABL_ROW']], ['F-HELD'], 'F-HELD',
        /^--no-under-flag A --no-under_flag B --no-under-flag 2 tokens: got die: .* shows --no-under_flag with it \(exit 2\), want .* with and without it$/],
    ['FM6b', "abl_held compares B's row as printed", [['ablate', '[[ "$ABL_ROWD" == "$ad" ]]', '[[ "$ABL_ROW" == "$ad" ]]']], ['F-HELD'], 'F-HELD',
        /^--no-under-flag A --no-under-flag B --no-under_flag 2 tokens: got accepted\|/],
    ['FM7', 'ABL_AWK prints the last field', [['ablate', 'substr($0, index($0, "default: ") + 9)', '$NF']], ['F-READ', 'F-CRAFT'], 'F-READ',
        /^recorded % rows: got %testing-string-flag world!", want %testing-string-flag --testing-string-flag="Hello, world!"$/],
];
const redOf = (frag) => Object.fromEntries(Object.entries(ROWS).map(([id, row]) => [id, row(frag)]).filter(([, p]) => p.length > 0));
for (const [id, what, edits, red, at, reason] of MUTANTS) {
    test(`${id} ${what}: red is ${red.join(' + ')}, by its reason`, { skip }, (t) => {
        const got = redOf(variant(id, edits));
        const all = Object.values(got).flat();
        t.diagnostic(`${id} measured red: ${Object.keys(got).join(' + ')}; ${got[at]?.find((p) => reason.test(p))}`);
        assert.deepEqual(all.filter((p) => p.startsWith('broken build')), [], 'a broken build is no kill');
        assert.deepEqual(Object.keys(got), red, all.join('\n'));
        assert.ok(got[at].some((p) => reason.test(p)), `${at} does not name ${reason}:\n${got[at].join('\n')}`);
    });
}
test('control: a planted `if then` is a broken build in every row and matches no reason', { skip }, () => {
    const got = redOf(variant('broken', [['ablate', 'ABL_KEY=""; ABL_ASK=""', 'if then\nABL_KEY=""; ABL_ASK=""']]));
    assert.deepEqual(Object.keys(got), Object.keys(ROWS));
    for (const p of Object.values(got).flat()) {
        assert.match(p, /^broken build: .*syntax error/);
        for (const m of MUTANTS) assert.doesNotMatch(p, m[5]);
    }
});

// ---- both roots: the refusals ----
const LIST = RECORDED + entry('nodef', 'int', null) + entry('inert', 'bool', '--inert');
const NO_DEFAULTS = LIST.split('\n').map((l) => l.split('  default: ')[0]).join('\n');
const MAGLEV_OFF = withDefault(LIST, 'maglev-escape-analysis', '--no-maglev-escape-analysis');   // as on v22
const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
// real runs of node v26.8.2, one with and one without the records the tool compares; each is judged OK as a leg
const TRACE = {
    'allocation-diff': { off: fixture('allocation-diff/node-26.8.2/alloc.run1.out'), on: fixture('allocation-diff/node-26.8.2/zero.run1.out') },
    'deopt-diff': { off: fixture('deopt-diff/node-26.8.2/l9-p5-proto.txt'), on: fixture('deopt-diff/node-26.8.2/l9-p5-nomut.txt') },
};
let driverJs = null;
const args = (c, ...own) => {
    driverJs ??= file('driver.js', '');
    const flag = ['--ablate', c.flag];
    return [...own, ...(c.tokens.length > 0 ? ['--v8-flags', c.tokens.join(' ')] : []), ...flag, ...(c.kind === 'twice' ? flag : []),
        ...Array(c.drivers).fill(driverJs)];
};
const listings = (c) => {
    const shown = (def) => onDisk(def === undefined ? c.d : withDefault(c.d, c.name, def));
    return { FAKE_FLAG: c.flag, FAKE_D: onDisk(c.d), FAKE_A: shown(c.a), FAKE_B: shown(c.b) };
};
// kind = the outcome as a person reads it: one of rule()'s, or `held` (the node does not take it), `pinned` (--v8-flags sets the
// same flag), `count` (of DRIVERs), `twice`, `shape` (not one flag), `token` (a --v8-flags token is refused first).
// d = the listing; a / b = the default of flag `name` with FLAG / with the tokens alone, when it is another one
const cell = (kind, flag, spawns, more = {}) => ({ kind, flag, spawns, tokens: [], drivers: 1, d: LIST, ...more });
const REFUSED = {
    'a bool that is on': cell('noop', '--turbo-escape', 2),
    'a bool that is off': cell('noop', '--no-maglev-escape-analysis', 2, { d: MAGLEV_OFF }),
    'an integer at its default': cell('noop', '--max-inlined-bytecode-size=460', 2),
    'set by --v8-flags too': cell('pinned', '--no-turbo-escape', 0, { tokens: ['--turbo-escape'] }),
    'a string flag': cell('refused', '--turbo-filter=x', 2),
    'a trace flag': cell('refused', '--no-trace-osr', 2),
    "node's own option": cell('refused', '--no-warnings', 2),
    'an unknown flag': cell('refused', '--no-nope', 2),
    'a bool turned on': cell('form', '--expose-gc', 2),
    'no default for this flag': cell('nodef', '--nodef=3', 2),
    'no default in the whole listing': cell('nodef', '--no-turbo-escape', 2, { d: NO_DEFAULTS }),
    'no effect': cell('held', '--no-inert', 3, { name: 'inert', a: '--inert', b: '--inert' }),
    'set through its alias': cell('held', '--no-turbofan', 4, { name: 'turbofan', a: '--no-turbofan', b: '--no-turbofan', tokens: ['--no-opt'] }),
    'no DRIVER': cell('count', '--no-turbo-escape', 0, { drivers: 0 }),
    'two DRIVERs': cell('count', '--no-turbo-escape', 0, { drivers: 2 }),
    'given twice': cell('twice', '--no-turbo-escape', 0),
    'no leading --': cell('shape', 'no-opt', 0),
    'set by --v8-flags too, and no DRIVER': cell('pinned', '--no-turbo-escape', 0, { tokens: ['--turbo-escape'], drivers: 0 }),
    'two flags in one, and two DRIVERs': cell('shape', '--no-opt --no-turbo-escape', 0, { drivers: 2 }),
    'a refused --v8-flags token, and a no-op': cell('token', '--turbo-escape', 2, { tokens: ['--trace-osr'] }),
};
function dieText(c) {
    const table = readListing(c.d);
    const v = rule(c.flag, table);
    if (c.kind === 'pinned') return `--ablate ${c.flag}: --v8-flags already sets ${c.tokens[0]} (one flag cannot be both pinned and ablated)`;
    if (c.kind === 'count') return `--ablate takes exactly one DRIVER, got ${c.drivers} (see --help)`;
    if (c.kind === 'twice') return '--ablate given twice';
    if (c.kind === 'shape') return `--ablate takes one flag (-- and a letter, no blank), got '${c.flag}'`;
    if (c.kind === 'token') return rule(c.tokens[0], table).die.split('--ablate must').join('--v8-flags must');
    if (c.kind === 'held') return heldRule({ ...c, node: fakeNode().node, key: v.key, ask: v.ask }).die;
    return v.die;
}
function refusedRow(tool, script, c) {   // -> { p, r }: the problems, the run
    // the run's trace is the same with and without FLAG: a tool that takes the FLAG ends 0, never 2
    const r = cli(tool, script, args(c, '--runs', '2'), { ...listings(c), FAKE_OFF: TRACE[tool].off, FAKE_ON: TRACE[tool].off }, true);
    const bad = brokenRoot(r);
    if (bad) return { p: [bad], r };
    const p = r.status === 2 ? [] : [`exit ${r.status}, want 2`];
    const want = `${tool}: ${dieText(c)}\nVERDICT NO-VERDICT\n`;
    if (r.out !== '' || r.err !== want) p.push(`text: got ${JSON.stringify(r.out + r.err)}, want ${JSON.stringify(want)}`);
    p.push(...diffs('node argv', r.log, argvLog({ tool, ...c, runs: 0 }).slice(0, c.spawns)));
    if (r.tree.length > 0) p.push(`--out tree: ${r.tree.join(' ')}`);
    return { p, r };
}
test('oracle: the 20 refusals are of the kind they say, on listings that hold what the cells need', () => {
    assert.deepEqual([REC.has('nodef'), REC.has('inert'), readListing(LIST).size], [false, false, 966]);
    assert.equal([...readListing(NO_DEFAULTS).values()].filter((row) => row.def !== null).length, 0);
    assert.deepEqual(tally(Object.values(REFUSED).map((c) => c.kind)),
        { count: 2, form: 1, held: 2, nodef: 2, noop: 3, pinned: 2, refused: 4, shape: 2, token: 1, twice: 1 });
    for (const [id, c] of Object.entries(REFUSED)) {
        const got = rule(c.flag, readListing(c.d)).kind;
        if (['noop', 'form', 'nodef', 'refused'].includes(c.kind)) assert.equal(got, c.kind, id);
        if (c.kind === 'held') assert.equal(got, 'on', id);
        if (c.kind === 'token') assert.deepEqual([rule(c.tokens[0], REC).kind, got], ['refused', 'noop'], id);
        assert.ok(argvLog({ tool: 'deopt-diff', ...c, runs: 0 }).length >= c.spawns, id);
    }
});
for (const [id, c] of Object.entries(REFUSED)) {
    test(`SAME-TEXT ${id} (${c.flag}): exit 2 after ${c.spawns} node starts, one text in both tools`, { skip }, () => {
        const rows = TOOLS.map((tool) => refusedRow(tool, ROOT[tool], c));
        assert.deepEqual(rows.map(({ p }) => p), [[], []]);
        const [x, y] = rows.map(({ r }, i) => r.err.slice(TOOLS[i].length));
        assert.equal(x, y);
    });
}

// ---- both roots: the accepted FLAGs ----
const ACCEPTED = {
    A1: { flag: '--no-turbo-escape', tokens: [], drivers: 1, d: LIST, name: 'turbo-escape', a: '--no-turbo-escape', own: [], follows: true,
        exit: 1, verdict: 'VERDICT DIFF', runs: { 'allocation-diff': 5, 'deopt-diff': 3 }, spawns: { 'allocation-diff': 13, 'deopt-diff': 9 } },
    A2: { flag: '--max-inlined-bytecode-size=0', tokens: ['--allow-natives-syntax', '--no-sparkplug'], drivers: 1, d: LIST,
        name: 'max-inlined-bytecode-size', a: '--max-inlined-bytecode-size=0', own: ['--runs', '2'], follows: false,
        exit: 0, verdict: 'VERDICT SAME', runs: { 'allocation-diff': 2, 'deopt-diff': 2 }, spawns: { 'allocation-diff': 8, 'deopt-diff': 8 } },
};
function acceptedRow(tool, script, c) {
    const { off, on } = TRACE[tool];
    const r = cli(tool, script, args(c, ...c.own), { ...listings(c), FAKE_OFF: off, FAKE_ON: c.follows ? on : off });
    const bad = brokenRoot(r);
    if (bad) return { p: [bad], r };
    const p = r.status === c.exit ? [] : [`exit ${r.status}, want ${c.exit}`];
    const lines = r.out.split('\n');
    if (r.err !== '') p.push(`stderr: ${r.err}`);
    if (lines.at(-2) !== c.verdict) p.push(`verdict: got ${lines.at(-2)}, want ${c.verdict}`);
    const head = `ablate  ${c.flag}  (node default: ${readListing(c.d).get(c.name).def})`;
    if (lines.filter((l) => l === head).length !== 1) p.push(`no line: ${head}`);
    if (r.log.length !== c.spawns[tool]) p.push(`${r.log.length} node starts, want ${c.spawns[tool]}`);
    p.push(...diffs('node argv', r.log, argvLog({ tool, ...c, runs: c.runs[tool] })));
    return { p, r };
}
for (const [id, c] of Object.entries(ACCEPTED)) {
    for (const tool of TOOLS) {
        test(`ACCEPTED ${id} ${tool} ${[...c.tokens, c.flag].join(' ')}: ${c.verdict}, exit ${c.exit}, ${c.spawns[tool]} node starts, the whole argv log`, { skip }, () => {
            assert.deepEqual(acceptedRow(tool, ROOT[tool], c).p, []);
        });
    }
}

// ---- both roots: the teeth ----
const missing = Object.fromEntries(TOOLS.map((tool) => [tool, skip ? false : missingPin(tool)]));
function historyTest(tool, title, fn) {   // a row that runs pinnedRoot(tool)
    test(title, { skip: skip || (process.env.CI === 'true' ? false : missing[tool]) }, (t) => {
        if (missing[tool]) assert.fail(`${missing[tool]} (CI=true: a history row fails, never skips)`);
        fn(t);
    });
}
const TEETH = ['a bool that is on', 'a bool that is off', 'no effect', 'A1'];
const teethRow = (tool, script) => Object.fromEntries(TEETH.map((id) => [id,
    id in ACCEPTED ? acceptedRow(tool, script, ACCEPTED[id]) : refusedRow(tool, script, REFUSED[id])]));
const NOOP_TEST = ']] || [[ $neg -eq 0';
const LEG = { 'allocation-diff': ['then LEGX=("$ABLATE");', 'then LEGX=();'], 'deopt-diff': ['run.$k.txt}" "$ABLATE"; RCA', 'run.$k.txt}"; RCA'] };
const ROOT_MUTANTS = [   // [id, what, edits of a root, the red cells, exit of the root / of the mutant in the first of them, its reason,
    // the reason in A1 when A1 is red beside it]
    ['TM1', 'the ablated leg runs without FLAG', (tool) => [LEG[tool]], ['A1'], 1, 0,
        /^node argv: got <--trace-[^|]*\|unset\|unset, want <--trace-[^|]*<--no-turbo-escape>[^|]*\|unset\|unset$/],
    ['TM2', 'the no-op test accepts a bool that is off', () => [[NOOP_TEST, ']]; then is=on; elif [[ $neg -eq 0']], ['a bool that is off'], 2, 0,
        /^text: got .*ablate {2}--no-maglev-escape-analysis {2}\(node default: --no-maglev-escape-analysis\).*VERDICT SAME.*, want .* is a no-op on this node /],
    ['TM3', 'the node is not asked again', () => [['abl_check "$ABLATE"; abl_held "$NODE_BIN" "$ABLATE"; fi', 'abl_check "$ABLATE"; fi']], ['no effect', 'A1'], 2, 0,   // A1: one node start less, the exit code stays
        /^text: got .*ablate {2}--no-inert {2}\(node default: --inert\).*VERDICT SAME.*, want .* has no effect on this node: /,
        (tool) => `${ACCEPTED.A1.spawns[tool] - 1} node starts, want ${ACCEPTED.A1.spawns[tool]}`],
];
for (const [id, what, edits, red, good, bad, reason, inA1] of ROOT_MUTANTS) {
    const own = red[0];
    for (const tool of TOOLS) {
        test(`${id} ${tool}, ${what}: '${own}' exits ${bad} for ${good}, no other exit code moves; red is ${red.join(' + ')}`, { skip }, (t) => {
            const live = teethRow(tool, ROOT[tool]);
            const got = teethRow(tool, rootVariant(tool, id, edits(tool)));
            const { p, r } = got[own];
            t.diagnostic(`${id} ${tool} '${own}': exit ${live[own].r.status} -> ${r.status}; ${p.find((x) => reason.test(x))?.slice(0, 200)}`);
            assert.deepEqual(TEETH.filter((c) => got[c].p.some((x) => x.startsWith('broken build'))), [], 'a broken build is no kill');
            assert.deepEqual([live[own].r.status, r.status], [good, bad]);
            assert.deepEqual(TEETH.filter((c) => got[c].r.status !== live[c].r.status), [own]);
            assert.deepEqual([TEETH.filter((c) => live[c].p.length > 0), TEETH.filter((c) => got[c].p.length > 0)], [[], red], p.join('\n'));
            assert.ok(p.some((x) => reason.test(x)), `no problem names ${reason}:\n${p.join('\n')}`);
            if (inA1) assert.ok(got.A1.p.includes(inA1(tool)), `A1 does not say '${inA1(tool)}':\n${got.A1.p.join('\n')}`);
            if (own in REFUSED) assert.ok(p.some((x) => x.startsWith('--out tree: tree tree/raw ')), `an accepted run shows no --out tree:\n${p.join('\n')}`);
        });
    }
}
test('control: one changed word in the no-op text of deopt-diff is red in the no-op cells alone, by the text', { skip }, () => {
    const got = teethRow('deopt-diff', rootVariant('deopt-diff', 'word', [['is a no-op on this node (default: $ABL_DEF)', 'is a no-op on that node (default: $ABL_DEF)']]));
    assert.deepEqual(TEETH.filter((c) => got[c].p.length > 0), TEETH.slice(0, 2));
    for (const c of TEETH.slice(0, 2)) assert.match(got[c].p.join('\n'), /^text: got [^\n]* on that node [^\n]*, want [^\n]* on this node [^\n]*$/);
});
for (const tool of TOOLS) {
    test(`control: a planted \`if then\` in ${tool} is a broken build in every cell and matches no reason`, { skip }, () => {
        const got = teethRow(tool, rootVariant(tool, 'broken', [['ABL_KEY=""; ABL_ASK=""', 'if then\nABL_KEY=""; ABL_ASK=""']]));
        for (const p of Object.values(got).map((x) => x.p.join('\n'))) {
            assert.match(p, /^broken build: .*syntax error/);
            for (const m of ROOT_MUTANTS) assert.doesNotMatch(p, m[6]);
        }
    });
    historyTest(tool, `old build: ${tool} from before --ablate exits 2 on A1 with no node start (now ${ACCEPTED.A1.exit})`, () => {
        const { r } = acceptedRow(tool, pinnedRoot(tool), ACCEPTED.A1);
        assert.deepEqual([r.status, r.log, r.out, r.err], [2, [], '', `${tool}: unknown option --ablate (see --help)\nVERDICT NO-VERDICT\n`]);
    });
}

// ---- both roots: the modes --ablate does not touch ----
// Each cell is one run of the root from before --ablate and one of the live root on the same paths; every part of wholeRun() must
// be equal. The listing is the recorded one, FAKE_FLAG is not set, and each run reads the trace.txt of its own cwd (no other)
const textOf = (path) => readFileSync(path, 'utf8');
const side = (path) => join(folder({ 'driver.js': '', 'trace.txt': textOf(path) }), 'driver.js');
const TWO = ['--v8-flags', '--allow-natives-syntax --no-sparkplug', '--runs', '2'];
const RUN_FILES = (...ext) => ['after', 'before'].flatMap((s) => [1, 2].flatMap((k) => ext.map((e) => `raw/${s}/run.${k}.${e}`)));
// exit, starts, files, lines = what the old run must show, so that two runs that did nothing are not taken for parity
const OLD_MODES = {
    PA1: { tool: 'allocation-diff', what: 'diff mode, two --v8-flags tokens', exit: 1, starts: 6,
        args: () => [...TWO, side(TRACE['allocation-diff'].off), side(TRACE['allocation-diff'].on)],
        files: [...RUN_FILES('err', 'txt'), 'report.txt'], lines: ['    before=8 after=0  Scavenge', 'VERDICT DIFF'] },
    PD1: { tool: 'deopt-diff', what: 'diff mode, two --v8-flags tokens, an invalidation of --fn in the report', exit: 1, starts: 6,
        args: () => [...TWO, side(TRACE['deopt-diff'].off), side(TRACE['deopt-diff'].on)],
        files: [...RUN_FILES('txt'), 'report.txt'],
        lines: ['    before=1 after=0  [target@TURBOFAN_JS] dep-invalidate (dependent prototype chain changed)', 'VERDICT DIFF'] },
    PD2: { tool: 'deopt-diff', what: 'file mode, two byte-identical modules', exit: 0, starts: 6,
        args: () => {   // the staged module is the trace.txt beside the staged driver
            const module = () => join(folder({ 'trace.txt': textOf(TRACE['deopt-diff'].off) }), 'trace.txt');
            return ['--runs', '2', '--driver', file('driver.js', "import './trace.txt';\n"), '--before', module(), '--after', module()];
        },
        files: [...RUN_FILES('txt'), 'report.txt', ...['after', 'before'].flatMap((s) => [`stage/${s}/driver.js`, `stage/${s}/trace.txt`])],
        lines: ['NOTE    before and after modules are byte-identical: this run is a null control (expect SAME)',
            '  target: SAME -- identical deopt multiset (before 0 deopt(s), 1 invalidation(s) | after 0 deopt(s), 1 invalidation(s))', 'VERDICT SAME'] },
};
// What a root may show otherwise than the old one, on purpose: { name, cells, part, from, to }: in these cells `from`, found
// exactly once in that part of the old run, reads `to` in the live one. An entry that is not used in each of its cells is red
const ALLOWED = { 'allocation-diff': [], 'deopt-diff': [] };
const strayEntries = (allowed) => Object.entries(allowed).flatMap(([tool, list]) => list
    .filter((d) => d.cells.length === 0 || !d.cells.every((id) => OLD_MODES[id]?.tool === tool))
    .map((d) => `allowed difference '${d.name}' of ${tool} names no cell, or none of that tool`));
function compared(id, old, now, allowed = ALLOWED) {   // -> { p, moved }: the problems, the parts that differ
    const c = OLD_MODES[id];
    const bad = brokenRoot(old) ?? brokenRoot(now);
    if (bad) return { p: [bad], moved: [] };
    const p = old.status === c.exit ? [] : [`old run: exit ${old.status}, want ${c.exit}`];
    if (old.log.length !== c.starts) p.push(`old run: ${old.log.length} node starts, want ${c.starts}`);
    const files = [...old.parts.keys()].filter((k) => k.startsWith('file '));
    p.push(...diffs('old run, files', files, c.files.map((f) => `file tree/${f}`)));
    for (const l of c.lines) if (!old.out.split('\n').includes(l)) p.push(`old run: no line: ${l}`);
    const want = new Map(old.parts);
    for (const { name, cells, part, from, to } of allowed[c.tool]) {
        if (!cells.includes(id)) continue;
        const n = [old.parts, want].map((m) => (m.get(part) ?? '').split(from).length - 1);   // an entry never matches what another one put in
        if (from === '' || from === to || n[0] !== 1 || n[1] !== 1) p.push(`allowed difference '${name}' is not used in ${id}: '${from}' matches ${n[0]} times in ${part}`);
        else want.set(part, want.get(part).split(from).join(to));
    }
    const moved = [...new Set([...want.keys(), ...now.parts.keys()])].filter((k) => want.get(k) !== now.parts.get(k));
    for (const k of moved) p.push(...diffs(k, ...[now, { parts: want }].map((r) => (r.parts.get(k) ?? '<absent>').split('\n'))));
    return { p, moved };
}
function parity(id, script, allowed = ALLOWED) {   // -> compared()'s result + the two runs
    const { tool, args: argv } = OLD_MODES[id];
    const own = argv();
    const [old, now] = [pinnedRoot(tool), script].map((s) => wholeRun(tool, s, own, { FAKE_D: onDisk(RECORDED) }));
    return { ...compared(id, old, now, allowed), old, now };
}
const cellsOf = (tool) => Object.keys(OLD_MODES).filter((id) => OLD_MODES[id].tool === tool);
for (const [id, c] of Object.entries(OLD_MODES)) {
    historyTest(c.tool, `PARITY ${id} ${c.tool} ${c.what}: exit ${c.exit}, output, argv log and --out tree are those of the root from before --ablate`, () => {
        assert.deepEqual(parity(id, ROOT[c.tool]).p, []);
    });
}
test('control: a parity of two runs that did nothing is red in each cell; no allowed difference is a stray', () => {
    for (const [id, c] of Object.entries(OLD_MODES)) {
        const out = c.lines.at(-1) + '\n';
        const none = { status: c.exit, out, err: '', log: [], parts: new Map([['exit', String(c.exit)], ['stdout', out], ['stderr', ''], ['argv', ''], ['tree', '']]) };
        const { p, moved } = compared(id, none, none);
        assert.deepEqual(moved, []);
        for (const want of [`old run: 0 node starts, want ${c.starts}`, `old run, files: 0 rows, want ${c.files.length}`, `old run: no line: ${c.lines[0]}`]) {
            assert.ok(p.includes(want), `${id} does not say '${want}':\n${p.join('\n')}`);
        }
    }
    assert.deepEqual(strayEntries(ALLOWED), []);
    const d = (name, cells) => ({ name, cells, part: 'stdout', from: 'a', to: 'b' });
    assert.deepEqual(strayEntries({ 'allocation-diff': [d('w', []), d('x', ['PA1'])], 'deopt-diff': [d('y', ['PD1', 'PA1']), d('z', ['PD3'])] }).map((s) => s.split("'")[1]), ['w', 'y', 'z']);
});
const EMPTY_SLOT = { 'allocation-diff': ['else LEGX=(); fi', 'else LEGX=(""); fi'], 'deopt-diff': ['${4:+"$4"}', '"${4:-}"'] };
const ONE_WORD = {   // [edit of the root, the line's words in the old report, in the new one]
    'allocation-diff': [['say "mode    diff  runs $RUNS', 'say "mode    diff, runs $RUNS'], 'mode    diff  runs 2', 'mode    diff, runs 2'],
    'deopt-diff': [['say "tier    REPORTED: run 1 of each side', 'say "tier    REPORTED: run 1 of both sides'], 'run 1 of each side', 'run 1 of both sides'],
};
for (const tool of TOOLS) {
    historyTest(tool, `control: an empty argument in the slot of FLAG in ${tool}: ${cellsOf(tool).join(' and ')} differ in the argv log alone`, (t) => {
        const script = rootVariant(tool, 'empty-slot', [EMPTY_SLOT[tool]]);
        for (const id of cellsOf(tool)) {
            const { p, moved, old, now } = parity(id, script);
            t.diagnostic(`${id}: ${moved.join(', ')}; ${p[0]?.slice(0, 250)}`);
            assert.deepEqual(moved, ['argv'], p.join('\n'));   // so the exit code, the report, stderr and the tree are equal
            assert.deepEqual([p.length, p.filter((x) => /^argv: got <--.*<><.*\|unset\|unset, want <--/.test(x)).length], [4, 4], p.join('\n'));
            assert.deepEqual(now.log.map((l) => l.split('<>').length - 1), [0, 0, 1, 1, 1, 1]);
            assert.deepEqual(now.log.map((l) => l.split('<>').join('')), old.log);
        }
    });
    historyTest(tool, `control: a planted \`if then\` in ${tool} is a broken build in ${cellsOf(tool).join(' and ')}, never a difference`, () => {
        const script = rootVariant(tool, 'broken', [['ABL_KEY=""; ABL_ASK=""', 'if then\nABL_KEY=""; ABL_ASK=""']]);
        for (const id of cellsOf(tool)) {
            const { p, moved } = parity(id, script);
            assert.deepEqual([p.length, moved], [1, []]);
            assert.match(p[0], /^broken build: .*syntax error/);
        }
    });
    historyTest(tool, `control: a changed word in the report of ${tool} is red; as an allowed difference it is not, and an unused entry is`, () => {
        const [id] = cellsOf(tool);
        const [edit, from, to] = ONE_WORD[tool];
        const { p, moved, old, now } = parity(id, rootVariant(tool, 'word', [edit]));
        assert.deepEqual(moved, ['stdout', 'file tree/report.txt'], p.join('\n'));
        const inOut = { name: 'word', cells: [id], part: 'stdout', from, to };
        const inFile = { ...inOut, name: 'word in the file', part: 'file tree/report.txt' };
        const judge = (live, ...list) => compared(id, old, live, { [tool]: list });
        assert.deepEqual(judge(now, inOut, inFile), { p: [], moved: [] });
        assert.deepEqual(judge(now, inOut).moved, ['file tree/report.txt']);
        assert.deepEqual(judge(old, inOut, inFile).moved, ['stdout', 'file tree/report.txt']);   // the root no longer shows it
        const undone = judge(old, inOut, { ...inOut, name: 'back', from: to, to: from }).p;
        assert.ok(undone.some((x) => x.startsWith("allowed difference 'back' is not used in ")), 'two entries that undo each other pass');
        for (const unused of [{ from: 'no such words' }, { from: '' }, { to: from }, { part: 'stderr' }, { part: 'file tree/gone' }]) {
            const got = judge(now, { ...inOut, name: 'extra', ...unused }, inOut, inFile);
            assert.deepEqual([got.p.length, got.moved], [1, []]);
            assert.match(got.p[0], /^allowed difference 'extra' is not used in P[AD]1: /);
        }
    });
}

// ---- the rig ----
function caught(fn) { try { fn(); } catch (e) { return e; } return null; }
test('control: a run that leaves a file in its cwd or in TMPDIR throws, a clean one does not', { skip }, () => {
    const stub = file('stub.sh', 'if [ -n "$1" ]; then : >"$1"; fi\nif [ -n "$2" ]; then : >"$TMPDIR/$2"; fi\n');
    const go = (...args) => caught(() => runIn('bash', [stub, ...args], {}, 'stub.sh'));
    assert.equal(go('', ''), null);
    for (const args of [['left', ''], ['', 'left']]) assert.match(String(go(...args)), /stub\.sh left files in its cwd or TMPDIR/);
});
test('control: variant() refuses an anchor that matches 0 times or twice', { skip }, () => {
    for (const [from, n] of [['no such text', 0], ['abl_row "$1"', 2]]) {
        assert.match(String(caught(() => variant('x', [['ablate', from, 'y']]))), new RegExp(`must match exactly once in ablate\\.sh, matched ${n}`));
    }
});
test('the fake node: its listing and its trace follow FLAG among the arguments; the guard count goes to fd 3', { skip }, () => {
    const { node, log } = fakeNode();
    const env = {
        FAKE_FLAG: '--f', FAKE_D: file('d', 'D\n'), FAKE_A: file('a', 'A\n'), FAKE_ON: file('on', '[1:0x1] on\n[1:0x1] on\n'),
        FAKE_OFF: file('off', '[1:0x1] off\n@@LITE-MARK gcn\n[1:0x1] after\n'),
    };
    const B = { FAKE_B: file('b', 'B\n') };
    const S1 = file('s1.cjs', 'function gcnMatch() {}\n');
    const S0 = file('s0.cjs', '// an older preload\n');
    const off = '[1:0x1] off\n@@LITE-MARK gcn\n[1:0x1] after\n';
    const on = '[1:0x1] on\n[1:0x1] on\n';
    log();
    const cells = [
        [{}, ['--v8-options'], 'D\n'], [B, ['--t', '--f', '--v8-options'], 'A\n'], [B, ['--t', '--v8-options'], 'B\n'], [{}, ['--t', '--v8-options'], 'D\n'],
        [{ ...B, FAKE_FLAG: '' }, ['', '--v8-options'], 'B\n'], [{}, ['--version'], 'v26.8.2\n'],
        [{}, ['--f', './x.js'], on], [{}, ['--fx', './x.js'], off], [{ FAKE_FLAG: '' }, ['', './x.js'], off],
        [{}, ['--f', '--require', S1, './x.js'], `${on}2 0\n`], [{}, ['--require', S0, './x.js'], `${off}1\n`],
    ];
    for (const [more, argv, want] of cells) {
        const r = runIn('bash', ['-c', '"$@" 3>&1', 'bash', node, ...argv], { ...fakeNode().env, ...env, ...more }, 'fake node');
        assert.deepEqual([r.status, r.out, r.err], [0, want, ''], argv.join(' '));
    }
    assert.deepEqual(log(), cells.map(([, argv]) => `${argv.map((a) => `<${a}>`).join('')}|unset|unset`));
});
