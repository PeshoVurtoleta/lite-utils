// test/shape-diff-cw-live.test.mjs -- ../shape-diff.sh class-window (1.3.1 T-1) on REAL node spawns, one tier per V8.
// ORACLE: PLAN-G3r-gates.md task G3r-4 / ASSERTION 2 (amending PLAN-G3-gates.md task G3-5, ASSERTIONS A2 / A3) and
// PLAN.md CURRENT C-11 / C-13 / C-16; the expected strings are the plan's, never read back from a run of the tool.
// Rows: L18 Box A/A -> SAME; R3T2 / R3T4b (V8 13.6 / 14.6 / 15.6: rc 2 + exactly 1 allowlist line per side;
// 12.4: 0 ambiguous lines);
// V8AUDIT (wrapper rewrites log line 1 to 12.9 -> rc 2 + the unaudited suffix; the 14,6 control -> rc 0 SAME);
// V8AUDIT-L2 (wrapper swaps log lines 1 and 2 -> suffix `V8 ?`, Q-CW131-T2LINE1 (a)).
// Every row has a bddbaa9 twin (sha256-8 2478f409, `git show bddbaa9:shape-diff.sh`): 0 `class-window` lines, and the
// new assertion must FAIL on it (control rows: 0 `class-window` lines only).
// Locally a missing commit SKIPs, CI=true FAILS.
// Tier = process.versions.v8 major.minor: 12.4 / 13.6 / 14.6 / 15.6; any other V8 SKIPs with the reason.
// Drivers (research/class-window/cases/...) are read in place, every file sha256-pinned; a drifted one fails the row.
// Spawns: capSync only (300000 ms per tool run, nominal). cwd and TMPDIR are private mktemp dirs, removed after, and
// TMPDIR must hold 0 entries at the end of every run. Child env drops NODE, NODE_OPTIONS, NODE_COMPILE_CACHE,
// NODE_REDIRECT_WARNINGS and the editor variables; NODE_V8_COVERAGE = undefined (node re-adds a deleted key).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = join(HERE, '..');
const ROOT = join(PKG, 'shape-diff.sh');
const CASES = join(PKG, 'research', 'class-window', 'cases');
const NODE = process.execPath;
const TOOL_CAP = 300000;
const GIT_CAP = 30000;
const winSkip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const CI_STRICT = process.env.CI === 'true';

const ENV = { ...process.env };
for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'GIT_EDITOR',
    'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;   // not a delete: node's child_process re-inserts a missing NODE_V8_COVERAGE key
const GIT_ENV = Object.fromEntries(Object.entries(ENV).filter(([k]) => !k.startsWith('GIT_')));
GIT_ENV.GIT_CONFIG_GLOBAL = '/dev/null'; GIT_ENV.GIT_CONFIG_NOSYSTEM = '1';

const V8K = process.versions.v8.split('.').slice(0, 2).join('.');
const TIERS = ['12.4', '13.6', '14.6', '15.6'];
const tierSkip = winSkip || (TIERS.includes(V8K) ? false : `V8 ${V8K} is not an audited tier (${TIERS.join(' / ')})`);
const ALLOW = process.versions.v8 && V8K !== '12.4';   // 13.6+ prints the class-window allowlist line

// sha256 of the research files at HEAD 96f3a82 (the bytes the rows were proven with)
const PINS = {
    'L18-mocks-box/drv.mjs': 'eb0f370eb07707ae14a7f6358859f2c888fbe22cf14fcef73b9bf8a84c0bac95',
    'r3/R3T2/drv.mjs': '9686badaf62c0e5f42a1bd6aeb54753dc67632489331cbb13759169265eb6690',
    'r3/R3T2/lib.mjs': '962f56b09c801669b14dfe5b0a30846d577a8644cccc595f2fb20140a109ff69',
    'r3/R3T4b/drv.mjs': '9686badaf62c0e5f42a1bd6aeb54753dc67632489331cbb13759169265eb6690',
    'r3/R3T4b/lib.mjs': 'f6809281d5039353e008575c78b235564022c79390959d8513925ddbcc3741b2',
};
function drv(rel) {
    const p = join(CASES, rel);
    const got = createHash('sha256').update(readFileSync(p)).digest('hex');
    assert.equal(got, PINS[rel], `driver drift: research/class-window/cases/${rel} sha256 differs from its pin`);
    return p;
}
// pin every file of a case dir that the driver imports (lib.mjs) before the run
function pinCase(dir) { for (const rel of Object.keys(PINS)) if (rel.startsWith(dir + '/')) drv(rel); }

// the old root: bddbaa9:shape-diff.sh, sha256-8 2478f409 (copy of the test/shape-diff.test.mjs OLD_SD_SHA8 mechanism)
const OLD_SHA = 'bddbaa9'; const OLD_SHA8 = '2478f409';
const haveOld = winSkip ? false : (capSync('git', ['cat-file', '-e', `${OLD_SHA}^{commit}`],
    { cwd: PKG, encoding: 'utf8', env: GIT_ENV }, GIT_CAP, 'git cat-file').status === 0
    ? true : `commit ${OLD_SHA} not available (shallow clone?)`);
const oldSkip = tierSkip || (haveOld === true || CI_STRICT ? false : haveOld);
let OLD = null;
function oldRoot(dir) {
    if (OLD === null) {
        const g = capSync('git', ['show', `${OLD_SHA}:shape-diff.sh`], { cwd: PKG, encoding: 'buffer', env: GIT_ENV },
            GIT_CAP, 'git show shape-diff.sh');
        assert.equal(g.status, 0, `git show ${OLD_SHA}:shape-diff.sh failed (CI=true: an unreachable pin fails)`);
        const h8 = createHash('sha256').update(g.stdout).digest('hex').slice(0, 8);
        assert.equal(h8, OLD_SHA8, 'the old twin is not 2478f409');
        OLD = g.stdout;
    }
    const p = join(dir, 'shape-diff.old.sh');
    writeFileSync(p, OLD); chmodSync(p, 0o755);
    return p;
}

function priv(tag) { return mkdtempSync(join(tmpdir(), `cwl-${tag}-`)); }
// The V8AUDIT wrapper: runs process.execPath (rc kept), then rewrites the isolate log beside the --logfile target.
// mode rep:  line 1 -> `v8-version,<maj>,<min>,0,0,-node.0,0`;  mode swap: log lines 1 and 2 exchanged.
// No `exec` (FILLER 274): the rewrite runs after node exits, so node must stay a child. A capSync timeout kills the
// whole process group instead (run() spawns the root with group: true: root, wrapper, node and awk die together).
// Residual: the root's own _sig SIGKILLs the wrapper pid only, which leaves its node running to its end. With
// detached: true a terminal SIGINT to node --test no longer reaches the root's group either; it runs to its end.
function wrapperText(mode, rep) {
    return `#!/bin/bash
"${NODE}" "$@"; rc=$?
lf=""; for a in "$@"; do case "$a" in --logfile=*) lf="\${a#--logfile=}" ;; esac; done
if [ -n "$lf" ]; then
  d=$(dirname "$lf"); b=$(basename "$lf")
  for f in "$d"/isolate-*-"$b"; do
    [ -f "$f" ] || continue
    awk -v mode="${mode}" -v rep="${rep}" 'NR == 1 { if (mode == "rep") { print rep; next } hold = $0; next }
      NR == 2 && mode == "swap" { print; print hold; next } { print }' "$f" > "$f.rw" && mv "$f.rw" "$f"
  done
fi
exit $rc
`;
}
// One tool run: private cwd + TMPDIR (+ private wrapper dir); returns { status, out, left } (left = TMPDIR entries).
function run(root, fn, a, b, wrap) {
    const cwd = priv('cwd'); const tmp = priv('tmp'); const wd = priv('w');
    try {
        let node = NODE;
        if (wrap) {
            node = join(wd, 'node-wrap.sh');
            writeFileSync(node, wrapperText(wrap.mode, wrap.rep)); chmodSync(node, 0o755);
        }
        const sd = root === 'new' ? ROOT : oldRoot(wd);
        const r = capSync('bash', [sd, '--node', node, '--runs', '2', '--fn', fn, a, b],
            { encoding: 'utf8', cwd, env: { ...ENV, TMPDIR: tmp }, maxBuffer: 64 * 1024 * 1024, group: true }, TOOL_CAP,
            `shape-diff.sh class-window ${fn} (live)`);
        return { status: r.status, out: r.stdout + r.stderr, left: readdirSync(tmp) };
    } finally {
        for (const d of [cwd, tmp, wd]) rmSync(d, { recursive: true, force: true });
    }
}
const lines = (r, sub) => r.out.split('\n').filter((l) => l.includes(sub));
const CWSUB = "ambiguous target function 'C' defined at >1 location in run 1 (class-window: allowlist: ";
const unaud = (v) => `(class-window: unaudited: class-window not audited for V8 ${v})`;
const noLeft = (r, label) => assert.deepEqual(r.left, [], `${label}: entries left in the private TMPDIR`);

// the new assertions, one function each, so a twin can prove the old root fails the same oracle
function assertBox(r, label) {
    assert.equal(r.status, 0, `${label}: rc\n${r.out}`);
    assert.deepEqual(r.out.split('\n').filter((l) => l.startsWith('VERDICT ')), ['VERDICT SAME'], `${label}\n${r.out}`);
    assert.equal(lines(r, 'ambiguous target function').length, 0, `${label}: an ambiguous line\n${r.out}`);
}
function assertR3(r, label) {
    if (!ALLOW) {
        assert.equal(lines(r, CWSUB).length, 0, `${label}: 12.4 must print 0 allowlist lines\n${r.out}`);
        assert.equal(lines(r, "ambiguous target function 'C'").length, 0, `${label}: 12.4 ambiguous line\n${r.out}`);
        const nv = r.out.split('\n').filter((l) => l.startsWith('VERDICT ')).length;
        assert.equal(nv, 1, `${label}: VERDICT\n${r.out}`);
        return;
    }
    assert.equal(r.status, 2, `${label}: rc\n${r.out}`);
    // A/A prints one reason line per side (before, after): exactly 1 allowlist line PER SIDE
    // (PLAN-G3r ASSERTION 2 as ruled: Q-G3R-ALLOW (a), PLAN.md A-20 / C-13)
    for (const side of ['before', 'after']) {
        const n = lines(r, `NO-VERDICT -- ${side}: ${CWSUB}`).length;
        assert.equal(n, 1, `${label}: exactly 1 ${side} allowlist line\n${r.out}`);
    }
    assert.equal(lines(r, CWSUB).length, 2, `${label}: 2 allowlist lines in all\n${r.out}`);
}
function assertAudit(r, v, label) {
    assert.equal(r.status, 2, `${label}: rc\n${r.out}`);
    // A/A prints one reason line per side (before, after), as for the allowlist rows (FILLER 274: exact, not >= 1)
    for (const side of ['before', 'after']) {
        const n = lines(r, `NO-VERDICT -- ${side}: `).filter((l) => l.endsWith(unaud(v))).length;
        assert.equal(n, 1, `${label}: exactly 1 ${side} line ending ${unaud(v)}\n${r.out}`);
    }
    assert.equal(lines(r, unaud(v)).length, 2, `${label}: 2 lines with ${unaud(v)} in all\n${r.out}`);
}
// in-memory control (FILLER 274): one line per side passes; one side only (passed the old `>= 1`) or a 3rd line is red
test('V8AUDIT in-memory control: 1 unaudited line per side passes; 1 side only, a 2nd after line, after twice, '
    + 'a stray 3rd are red', () => {
    const ln = (s) => `NO-VERDICT -- ${s}: ambiguous target function 'Box' defined at >1 location ${unaud('12.9')}`;
    const r = (L) => ({ status: 2, out: [...L, 'VERDICT NO-VERDICT', ''].join('\n') });
    assertAudit(r([ln('before'), ln('after')]), '12.9', 'ctl');
    for (const [L, re] of [[[ln('before')], /exactly 1 after line/],
        [[ln('before'), ln('after'), ln('after')], /exactly 1 after line/],
        [[ln('after'), ln('after')], /exactly 1 before line/],
        [[ln('before'), ln('after'), `x ${unaud('12.9')}`], /2 lines with/]]) {
        assert.throws(() => assertAudit(r(L), '12.9', 'ctl'), { name: 'AssertionError', message: re }, L.join('\n'));
    }
});
const noCw = (r, label) =>
    assert.equal(lines(r, '(class-window: ').length, 0, `${label}: old root printed a (class-window: line\n${r.out}`);
function twinFails(fn, r, label) {
    noCw(r, label);
    assert.throws(() => fn(r), assert.AssertionError, `${label}: the new assertion must FAIL on the old root`);
}

const BOX = () => drv('L18-mocks-box/drv.mjs');
test('L18 Box A/A -> SAME, rc 0, 0 ambiguous lines', { skip: tierSkip }, () => {
    const p = BOX(); const r = run('new', 'Box', p, p);
    assertBox(r, 'L18'); noLeft(r, 'L18');
});
test('L18 twin bddbaa9: 0 (class-window: lines, the SAME assertion fails', { skip: oldSkip }, () => {
    const p = BOX(); const r = run('old', 'Box', p, p);
    twinFails((x) => assertBox(x, 'L18-old'), r, 'L18 twin'); noLeft(r, 'L18 twin');
});

for (const c of ['R3T2', 'R3T4b']) {
    const what = ALLOW ? 'rc 2 + exactly 1 allowlist line per side' : '0 ambiguous lines + 1 VERDICT line (12.4)';
    test(`${c} on V8 ${V8K}: ${what}`, { skip: tierSkip }, () => {
        pinCase(`r3/${c}`); const p = drv(`r3/${c}/drv.mjs`); const r = run('new', 'C', p, p);
        assertR3(r, c); noLeft(r, c);
    });
    const tw = ALLOW ? ', the allowlist assertion fails' : ', the no-ambiguous-line assertion fails';
    test(`${c} twin bddbaa9: 0 (class-window: lines${tw}`, { skip: oldSkip }, () => {
        pinCase(`r3/${c}`); const p = drv(`r3/${c}/drv.mjs`); const r = run('old', 'C', p, p);
        twinFails((x) => assertR3(x, `${c}-old`), r, `${c} twin`);
        noLeft(r, `${c} twin`);
    });
}

const W129 = { mode: 'rep', rep: 'v8-version,12,9,0,0,-node.0,0' };
const W146 = { mode: 'rep', rep: 'v8-version,14,6,0,0,-node.0,0' };
const WSWAP = { mode: 'swap', rep: '' };
test('V8AUDIT 12.9: rc 2 + the unaudited suffix for V8 12.9', { skip: tierSkip }, () => {
    const p = BOX(); const r = run('new', 'Box', p, p, W129);
    assertAudit(r, '12.9', 'V8AUDIT'); noLeft(r, 'V8AUDIT');
});
test('V8AUDIT control (14,6 rewrite): rc 0 SAME', { skip: tierSkip }, () => {
    const p = BOX(); const r = run('new', 'Box', p, p, W146);
    assertBox(r, 'V8AUDIT-ctl'); noLeft(r, 'V8AUDIT-ctl');
});
test('V8AUDIT-L2 (log lines 1 and 2 swapped): rc 2 + the unaudited suffix for V8 ?', { skip: tierSkip }, () => {
    const p = BOX(); const r = run('new', 'Box', p, p, WSWAP);
    assertAudit(r, '?', 'V8AUDIT-L2'); noLeft(r, 'V8AUDIT-L2');
});
test('V8AUDIT twin bddbaa9: 0 (class-window: lines, the 12.9 assertion fails', { skip: oldSkip }, () => {
    const p = BOX(); const r = run('old', 'Box', p, p, W129);
    twinFails((x) => assertAudit(x, '12.9', 'V8AUDIT-old'), r, 'V8AUDIT twin'); noLeft(r, 'V8AUDIT twin');
});
test('V8AUDIT control twin bddbaa9 (14,6 rewrite): 0 (class-window: lines', { skip: oldSkip }, () => {
    const p = BOX(); const r = run('old', 'Box', p, p, W146);
    noCw(r, 'V8AUDIT-ctl twin'); noLeft(r, 'V8AUDIT-ctl twin');
});
test('V8AUDIT-L2 twin bddbaa9: 0 (class-window: lines, the `V8 ?` assertion fails', { skip: oldSkip }, () => {
    const p = BOX(); const r = run('old', 'Box', p, p, WSWAP);
    twinFails((x) => assertAudit(x, '?', 'V8AUDIT-L2-old'), r, 'V8AUDIT-L2 twin'); noLeft(r, 'V8AUDIT-L2 twin');
});
