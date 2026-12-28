// test/ablate-cli.test.mjs -- lib/ablate.sh (the --ablate FLAG checks) by itself, against a JS reader and rule (BigInt for N)
// over the 964 flags of the recorded v26.8.2 listing and over a crafted one. TIER: DETERMINISTIC (fake node, no timing).
// LIMIT (LEDGER #260): the fake node lists what the row tells it. These rows prove what the fragment does with a listing, never
// that a real node holds the value.
//
// Rows (each is a function of a fragment pair -> its list of problems, [] = green):
//   F-READ   the whole table with and without abl_prep, both listings: its `%` rows are the JS reader's, the rest is untouched
//   F-SWEEP  every recorded flag twice: the FLAG that would change it and the one that states its default
//   F-CRAFT  FLAGs on the crafted listing: aliases by prefix, a name that starts with no-, int64, blanks, a foreign default
//   F-INT    abl_int and abl_fits: every type at both bounds and one past them
//   F-HELD   abl_held on D / A / B listings (the first read, with FLAG, without it), each with 0 and 2 --v8-flags tokens
//   F-FAIL   abl_row alone: awk that prints its rows and fails, a node killed after a whole listing, no such node, an empty listing
// Teeth: FM1-FM7 (one-match edits on copies) turn exactly their declared rows red, each with its reason text; a planted
// `if then` is a broken build, never a kill. bash is the one on PATH (3.2 on macOS, 5 on Linux).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { whichOn } from './nul-awk.mjs';
import {
    CRAFTED, ENV, LIVE, RECORDED, broken, canonical, drive, fakeNode, file, fits, heldRule, readListing, rule, runIn, skip,
    sweepFlags, variant, withDefault,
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

// [FLAG, flag as listed, default in A, default in B, outcome with 0 tokens, with 2]. D is CRAFTED; null = the entry has no default.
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
];
const TOKENS = ['--bool-off', '--size-f=1'];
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
            FAKE_FLAG: c.flag, FAKE_D: onDisk(CRAFTED),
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
    assert.equal(heldCases().length, 24);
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
