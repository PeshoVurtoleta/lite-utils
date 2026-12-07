// test/suite-run.test.mjs -- suite-run staged pairs, lanes r5 lane T (LiteUtils 1.5.0 PLAN-G2 B3).
// Oracle = PLAN-G2 ASSERTIONS 1-3 and 5 plus the P0 rows, written from the spec text (and the refusal texts of
// lib/stage.sh / lib/common.sh), independent of the runner's code. Tier: DETERMINISTIC (fake tools, a private git
// repo per row, no node started by the runner: `--node /bin/sh`). The checks live in ./suite-run-rows.mjs.
//   P0-a..e   the five defects of the frozen research draft (test/fixtures/suite-run/draft.sh): each check is
//             non-null on the draft and null on the live root. Draft facts (by hand, evidence V4-P0-byhand.log):
//             a and b "runner exit 1", c / d / e "runner exit 0". P0-a on the draft is a bash < 4.4 fact
//             ("${args[@]}" of an empty array under set -u): under bash >= 4.4 the draft passes it, and the row
//             asserts null there instead (no skip).
//   fixture   draft.sh is the frozen draft, by sha256/8.
//   G2 <id> (live root)                    the check is null on the live root (env SUITE_RUN_ROOT, else
//             PKG/suite-run.sh). RED on any pre-G2 root by design.
//   G2 <id> ... on the pre-G2 root 46e60c9 the history twin (permanent teeth): the same check on the root read
//             from git history (accepted only at sha256/8 91f0f107) is non-null. Missing history: CI=true FAILS the
//             row, locally it skips with the reason. Never a skip keyed on the live root's state.
// Spec readings (each flagged in the lane hand-back): the staged pair's driver.mjs and lite.conf are untracked;
// "0 entries in the runner's private TMPDIR" = the directory handed to the runner as TMPDIR is empty afterwards;
// a control counts as refused on exit 2 OR on fewer spawns than its pairs need.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { capSync } from './spawn-cap.mjs';
import { PKG, DRAFT, LIVE, BASH, G2_CHECKS, bashVer, cleanEnv, sha8, checkP0a, checkP0b, checkP0c, checkP0d,
    checkP0e } from './suite-run-rows.mjs';

const DRAFT_SHA8 = 'd631e9af';
const PRE = '46e60c9';
const PRE_SHA8 = '91f0f107';

// ---- P0 ---------------------------------------------------------------------------------------------------------
const [BMAJ, BMIN] = bashVer();   // throws when BASH does not run: no row may pass on a broken harness
const BASH_44 = BMAJ > 4 || (BMAJ === 4 && BMIN >= 4);
const P0 = [
    ['a', checkP0a, 'runner exit 1, want 0', 'allocation-diff alone, no v8 flags, runs'],
    ['b', checkP0b, 'runner exit 1, want 2', '--tools as the last argument is refused'],
    ['c', checkP0c, 'runner exit 0, want 2', 'exit 0 with no VERDICT line is NO-VERDICT'],
    ['d', checkP0d, 'runner exit 0, want 2', 'a DIFF report with exit 0 is NO-VERDICT'],
    ['e', checkP0e, 'runner exit 0, want 2', 'VERDICT SAME on stderr only is NO-VERDICT'],
];
for (const [id, fn, draftWant, what] of P0) {
    const passes = id === 'a' && BASH_44;
    const half = passes
        ? `null on the frozen draft (bash ${BMAJ}.${BMIN} >= 4.4: the empty-array defect needs bash < 4.4)`
        : `non-null on the frozen draft ("${draftWant}")`;
    test(`P0-${id}: ${what}: ${half}, null on the live root`, async () => {
        const d = await fn(DRAFT, { dialect: 'draft' });
        if (passes) assert.equal(d, null, `the draft under ${BASH} ${BMAJ}.${BMIN}`);
        else {
            assert.notEqual(d, null, 'the draft passes: the check has no teeth');
            assert.ok(d.startsWith(draftWant), `the draft problem is "${d}", want it to start "${draftWant}"`);
        }
        assert.equal(await fn(LIVE, { dialect: 'live' }), null, `live root ${LIVE}`);
    });
}

// ---- the fixture ------------------------------------------------------------------------------------------------
test(`fixture: draft.sh is the frozen draft (sha256/8 ${DRAFT_SHA8})`, () => {
    assert.equal(sha8(readFileSync(DRAFT)), DRAFT_SHA8);
});

// ---- G2 on the live root ----------------------------------------------------------------------------------------
for (const [id, fn] of G2_CHECKS) {
    test(`G2 ${id} (live root)`, async () => {
        assert.equal(await fn(LIVE), null, `live root ${LIVE}`);
    });
}

// ---- history twins: the same checks on the pre-G2 root ----------------------------------------------------------
const preShow = capSync('git', ['-C', PKG, 'show', `${PRE}:suite-run.sh`], { env: cleanEnv(), maxBuffer: 1 << 26 },
    30000, `git show ${PRE}:suite-run.sh`);
const havePre = preShow.status === 0 ? true : `no git history with ${PRE}:suite-run.sh: not checked, never passed`;
const CI_STRICT = process.env.CI === 'true';
const histSkip = (have) => (have === true || CI_STRICT ? false : have);
const histGate = (have) => { if (have !== true) assert.fail(`${have} (CI=true: a history row fails, never skips)`); };
// the pre-G2 root as a private file, accepted only at its pinned sha256/8
async function withPre(fn) {
    histGate(havePre);
    assert.equal(sha8(preShow.stdout), PRE_SHA8, `${PRE}:suite-run.sh is not the pinned pre-G2 root`);
    const d = realpathSync(mkdtempSync(join(tmpdir(), 'srt-')));
    try {
        const root = join(d, 'suite-run.sh');
        writeFileSync(root, preShow.stdout);
        return await fn(root);
    } finally { rmSync(d, { recursive: true, force: true }); }
}
for (const [id, fn] of G2_CHECKS) {
    test(`G2 ${id} is non-null on the pre-G2 root ${PRE}`, { skip: histSkip(havePre) }, async () => {
        const p = await withPre(fn);
        assert.notEqual(p, null, `the check passes on the pre-G2 root ${PRE}: no teeth`);
        assert.equal(typeof p, 'string');
    });
}
