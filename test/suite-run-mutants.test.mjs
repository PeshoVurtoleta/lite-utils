// test/suite-run-mutants.test.mjs -- suite-run staged pairs, lanes r6 lane M (LiteUtils 1.5.0 PLAN-G2 B4, task 7).
// PLAN-G2 ASSERTION 4 (teeth): each mutant of the runner makes EXACTLY its pinned checks non-null. The checks are
// ALL = the rows module's G2_CHECKS (30) + STAGE_CHECKS of ./suite-run-stage.test.mjs (9) = 39 ids.
// Tier: DETERMINISTIC (fake tools, private git repos, no node started by the runner).
//   roster    39 checks, unique ids, the 9 stage ids by name (a silently empty import fails this row), every WANT id
//             is a known id, in the order of ALL, and holds the mutant's named checks.
//   control   the unmutated private copy (byte-equal to the source root): all 39 checks are null.
//   <Mn> ...  the mutant, written to its OWN private path <tmp>/<Mn>/suite-run.sh (a distinct path per mutant, so the
//             rows module's memoized A1 / A3 scenarios never mix roots) and accepted by `bash -n` (a mutant that does
//             not parse is BROKEN, never a kill); EVERY check of ALL runs on it; the non-null ids must equal WANT.
//             The assertion message lists every non-null id with its problem text.
// Source root: LIVE (env SUITE_RUN_ROOT, else PKG/suite-run.sh), read once. An edit is [old lines, new lines], each
// joined by a newline; `old` must occur exactly ONCE in the text at its turn (BROKEN-ANCHOR otherwise). The anchors
// necessarily quote the root's text (seeded from lane S's mutants.sh M17-M24, M26, M35): that is the only place the
// root's code is read. Every string of the table is single-quoted with no escape, so a one-off can read it back.
// A check that THROWS on a mutant is recorded as non-null with `threw: ...` (the row still shows the whole picture);
// a throw is a failure of the harness (the rows module's contract), so a second assertion refuses any `threw:` entry:
// a kill is a problem text, never a broken harness.
// The STAGE_CHECKS import: the symbol below is set BEFORE a dynamic import, so the stage file registers no row here
// (see its header; a static import would be hoisted above the assignment).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { capSync } from './spawn-cap.mjs';
import { LIVE, BASH, G2_CHECKS, cleanEnv, resetScenarios } from './suite-run-rows.mjs';

const CHECKS_ONLY = Symbol.for('lite-utils.suite-run-stage.checks-only');
globalThis[CHECKS_ONLY] = true;
const { STAGE_CHECKS } = await import('./suite-run-stage.test.mjs');

const ALL = [...G2_CHECKS, ...STAGE_CHECKS];
const ALL_IDS = ALL.map(([id]) => id);
const A1_ALL = (layout) => ['A1verdict', 'A1argv', 'A1content', 'A1gone', 'A1desc'].map((n) => `${n} [${layout}]`);
const MS8 = ['abs', 'empty', 'dot', 'dotdot'].flatMap((n) => [`MS${n} [ref]`, `MS${n} [file]`]);
const STAGE_IDS = [...MS8, '2Pstage'];

// ---- the mutants: id, name, named (PLAN-G2 task 7), want (pinned, in the order of ALL), edits --------------------
// Every id of `want` beyond `named` carries its reason from the spec, in the comment above the mutant.
const MUTANTS = [
    // A3: a demoted run exits 2 and never writes a baseline. With no demotion the same-ref run of DIFF fakes exits 1:
    //   A3baseline  its (a) leg wants exit 2 of the same-ref run before it looks at the baseline files
    //   A3file      "same-content frozen copies in file mode -> demoted" (ASSERTION 3, the last control)
    { id: 'M1', name: 'no demotion', named: ['A3demote'], want: ['A3demote', 'A3baseline', 'A3file'], edits: [
        [['  [[ ${PSAME[$1]} -eq 1 && $ST -eq 1 ]] || return 0'],
            ['  return 0']],
    ] },
    { id: 'M2', name: 'SAME demoted too', named: ['A3same'], want: ['A3same'], edits: [
        [['  [[ ${PSAME[$1]} -eq 1 && $ST -eq 1 ]] || return 0'],
            ['  [[ ${PSAME[$1]} -eq 1 && $ST -le 1 ]] || return 0']],
    ] },
    // F-T2: with only this site dropped the exit-time cleanup still removes the LAST pair's stage, so every one-pair
    // scenario stays null: 2Pstage (two staged pairs) is the one check that can see it.
    { id: 'M3', name: 'no stage removal after the last run of the pair (the whole statement)', named: ['2Pstage'],
        want: ['2Pstage'], edits: [
            [['  if [[ -n "$STAGE_DIR" && ( $i -eq $NP || "${PG[$i]}" != "${PG[$((i - 1))]}" ) ]]; then',
                '    rm -rf -- "$STAGE_DIR"; STAGE_DIR=""',
                '  fi',
                ''],
            ['']],
        ] },
    // SPEC: the stage is "removed after the pair's last run and by the cleanup trap", and "a leftover stage is
    // refused before any spawn". With both sites dropped every staged run leaves its stage, so:
    //   A1verdict / A1argv / A1content / A1desc  the 2nd invocation of the A1 scenario is the leftover refusal (exit
    //               2, 0 spawns, no run line): ASSERTION 1 "same on a 2nd invocation"
    //   A3baseline  its (b) leg runs twice into one <B>: the 2nd run is refused, 7 spawns over the two runs, want 14
    //   A5census    invocation 2 of 20 is the leftover refusal (exit 2, want 1)
    //   A5capped    ASSERTION 5 reading: the stage is absent after the capped run too
    //   2Pstage     pair p's stage is there while pair q runs
    { id: 'M3b', name: 'both stage removal sites dropped (after the last run + the cleanup hook)',
        named: ['A1gone [top]', 'A1gone [sub]'],
        want: [...A1_ALL('top'), ...A1_ALL('sub'), 'A3baseline', 'A5census', 'A5capped', '2Pstage'], edits: [
            [['  if [[ -n "$STAGE_DIR" && ( $i -eq $NP || "${PG[$i]}" != "${PG[$((i - 1))]}" ) ]]; then',
                '    rm -rf -- "$STAGE_DIR"; STAGE_DIR=""',
                '  fi',
                ''],
            ['']],
            [['  [[ -z "$STAGE_DIR" || ! -d "$STAGE_DIR" ]] || rm -rf -- "$STAGE_DIR"',
                ''],
            ['']],
        ] },
    { id: 'M4', name: 'mixed-form refusal gone', named: ['R1'], want: ['R1'], edits: [
        [['|| die "$1: driver.mjs (the staged form) together with $x (the two-driver form): keep one form"'],
            ['|| true']],
    ] },
    { id: 'M5', name: 'no-staged-pair refusal gone', named: ['R5'], want: ['R5'], edits: [
        [['if [[ $STG_OPT -eq 1 && ${#SG_NAME[@]} -eq 0 ]]; then'],
            ['if false; then']],
    ] },
    { id: 'M6', name: 'file-mode basename check gone', named: ['R6'], want: ['R6'], edits: [
        [['"$(basename -- "$3")" == "$(basename -- "$AFTER_FILE")"'],
            ['"x" == "x"']],
    ] },
    // The skip is taken ONLY for a staged pair 2 (or later) that stage_check would refuse: a good pair 2 keeps its real
    // pass-1 stage_check, a bad one is left to pass 2, after pair 1 has spawned. Why not the plain skip (lane S's M23
    // form): it also breaks every GOOD run of two staged pairs (pair 2 has no pinned shas), so R12 would be non-null
    // through its CONTROL leg only and its defect leg would never be shown to have teeth.
    { id: 'M7', name: 'pass-1 stage_check skipped for a staged pair 2 it would refuse (the refusal left to pass 2)',
        named: ['R12'], want: ['R12'], edits: [
            [['  STAGE_ABS_B=""; STAGE_ABS_A=""; STAGE_SHA_B=""; STAGE_SHA_A=""',
                '  stage_check',
                ''],
            ['  STAGE_ABS_B=""; STAGE_ABS_A=""; STAGE_SHA_B=""; STAGE_SHA_A=""',
                '  if [[ ${#SG_NAME[@]} -ge 1 ]] && ! ( stage_check ) >/dev/null 2>&1; then :; else stage_check; fi',
                '']],
        ] },
    { id: 'M8', name: 'the seventh runner refusal dropped, both wordings', named: MS8, want: MS8, edits: [
        [['  [[ "$3" != /* ]] || die "$1: module= must be relative'],
            ['  true || die "$1: module= must be relative']],
        [['  case "/$3/" in',
            '    */./*|*/../*|*//*) die "$1: module= must not have'],
        ['  case "" in',
            '    x) die "$1: module= must not have']],
    ] },
];

// the source root, bytes kept as they are (latin1 maps every byte to one char and back)
const SRC = readFileSync(LIVE, 'latin1');
const TOP = realpathSync(mkdtempSync(join(tmpdir(), 'srm-')));
after(() => rmSync(TOP, { recursive: true, force: true }));

function mutate(text, id, edits) {
    let out = text;
    edits.forEach(([oldLines, newLines], k) => {
        const old = oldLines.join('\n');
        const neu = newLines.join('\n');
        assert.ok(old.length > 0, `${id} edit ${k + 1}: an empty anchor`);
        assert.notEqual(old, neu, `${id} edit ${k + 1}: old and new are the same text`);
        const n = out.split(old).length - 1;
        if (n !== 1) throw new Error(`BROKEN-ANCHOR ${id} edit ${k + 1}: ${n} matches`);
        out = out.split(old).join(neu);
    });
    return out;
}

// the private root of one mutant (or of the control): its own path, accepted by `bash -n`
function privateRoot(id, text) {
    const dir = join(TOP, id);
    mkdirSync(dir);
    const root = join(dir, 'suite-run.sh');
    writeFileSync(root, text, 'latin1');
    const r = capSync(BASH, ['-n', root], { encoding: 'utf8', env: cleanEnv() }, 30000,
        `suite-run mutants: bash -n of ${id}`);
    if (r.status !== 0) throw new Error(`BROKEN ${id}: bash -n exit ${r.status}: ${r.stderr}`);
    return root;
}

// every check of ALL on one root: [id, problem] of the non-null ones (a throw is recorded, never a row crash)
async function nonNull(root) {
    const out = [];
    try {
        for (const [id, fn] of ALL) {
            let p;
            try { p = await fn(root); } catch (err) { p = `threw: ${err && err.message}`; }
            if (p !== null) out.push([id, String(p)]);
        }
    } finally { resetScenarios(); }
    return out;
}
const picture = (found) => (found.length === 0 ? '  (none)'
    : found.map(([id, p]) => `  ${id}: ${p}`).join('\n'));

// ---- the rows ----------------------------------------------------------------------------------------------------
test('roster: 39 checks with unique ids, the 9 stage ids, every WANT list in the order of ALL', () => {
    assert.deepEqual(STAGE_CHECKS.map(([id]) => id), STAGE_IDS, 'STAGE_CHECKS of ./suite-run-stage.test.mjs');
    assert.equal(G2_CHECKS.length, 30, 'G2_CHECKS of ./suite-run-rows.mjs');
    assert.equal(ALL.length, 39);
    assert.equal(new Set(ALL_IDS).size, ALL.length, `ids are not unique: ${ALL_IDS.join(', ')}`);
    for (const [id, fn] of ALL) assert.equal(typeof fn, 'function', `${id} has no check function`);
    assert.equal(new Set(MUTANTS.map((m) => m.id)).size, MUTANTS.length, 'mutant ids are not unique');
    assert.deepEqual(MUTANTS.map((m) => m.id), ['M1', 'M2', 'M3', 'M3b', 'M4', 'M5', 'M6', 'M7', 'M8'],
        'the mutant table');
    for (const id of STAGE_IDS) assert.ok(MUTANTS.some((m) => m.want.includes(id)), `no mutant kills "${id}"`);
    for (const m of MUTANTS) {
        assert.ok(m.want.length > 0, `${m.id}: an empty WANT list`);
        for (const id of m.want) assert.ok(ALL_IDS.includes(id), `${m.id}: WANT id "${id}" is not a check`);
        assert.deepEqual(m.want, ALL_IDS.filter((id) => m.want.includes(id)),
            `${m.id}: WANT is not in the order of ALL`);
        for (const id of m.named) assert.ok(m.want.includes(id), `${m.id}: the named check "${id}" is not in WANT`);
    }
});

test('control: the unmutated private copy is byte-equal to the source root and all 39 checks are null', async () => {
    const root = privateRoot('control', SRC);
    assert.ok(readFileSync(root).equals(readFileSync(LIVE)), `the private copy differs from ${LIVE}`);
    const found = await nonNull(root);
    assert.deepEqual(found.map(([id]) => id), [], `non-null on the unmutated copy of ${LIVE}:\n${picture(found)}`);
});

for (const m of MUTANTS) {
    test(`${m.id} ${m.name}: exactly [${m.want.join(', ')}] non-null`, async () => {
        const root = privateRoot(m.id, mutate(SRC, m.id, m.edits));
        const found = await nonNull(root);
        assert.deepEqual(found.map(([id]) => id), m.want,
            `mutant ${m.id} (${m.name}) of ${LIVE}: the non-null checks are\n${picture(found)}`);
        const threw = found.filter(([, p]) => p.startsWith('threw: ')).map(([id]) => id);
        assert.deepEqual(threw, [],
            `mutant ${m.id}: a check threw (a broken harness is not a kill):\n${picture(found)}`);
    });
}
