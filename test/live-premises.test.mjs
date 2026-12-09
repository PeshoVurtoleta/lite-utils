// test/live-premises.test.mjs -- three live rows on process.execPath (neon-1209 U3b; SUMMARY ADOPT 10-12, VERIFY-A
// 03 s3.1c, 03 s1.4b alt, 03 s4.1 / 4.2 modified). Each row runs the ROOT scripts on the node that runs this file, so
// every CI leg (22, 24, 26 latest, 26.8.2; ubuntu + macOS) checks its own node. No timing is claimed or gated.
//
// L1 ArrayBufferDetaching DIRTY (import-audit). A module that calls `ab.transfer()` at import spends V8's
//    ArrayBufferDetaching protector cell; import-audit records it as `P ArrayBufferDetaching` (TRACE_AWK, the
//    `print "P " c` line, src/import-audit.sh:674) and prints each record as `  <record> x<n>` under the DIRTY head
//    (src/import-audit.sh:1696-1697). Runs on majors 24..26 only, skipped BY MAJOR (never by an observed state):
//    22 -> "import-audit refuses node 22" (its -h: 22 is refused right after `node --version`);
//    >= 27 -> "27 reads CLEAN: ruling A16 / Q-N1209-R2" (27a tracks array buffer views by default, so the cell is not
//    spent; the variance waits for an -h line first);
//    any other major -> "import-audit refuses node N (not a measured major)".
//    Teeth: the twin module (same ArrayBuffer, no transfer) reads CLEAN, and the DIRTY oracle is asserted FALSE on it.
// L2 turbolev implication premise. code-size-diff (src/code-size-diff.sh:34) and inlining-budget-diff
//    (src/inlining-budget-diff.sh:1179) refuse --turbolev and --turbolev-future BY NAME and let every other
//    `--turbolev-*` tuning flag through: that is safe only while no other such flag turns Turbolev on. The set read
//    here = every `turbolev-<x>` row of lib/v8flags.sh's V8FL_TAB (v8fl_read on process.execPath, the same fragment
//    test/v8flags.test.mjs sources) of type bool / maybe_bool that v8fl_ok accepts as `--<name>`, minus the two
//    guarded names. Each one runs `node --<name> --print-flag-values -e 0`, which must print exactly one
//    `--no-turbolev` line. Not vacuous: on major 22 the table must list NO `turbolev` name at all (asserted by name);
//    on any other major an empty set fails. Teeth: the baseline (no flag) prints `--no-turbolev`, and each guarded
//    name this node lists prints `--turbolev` (the check reads the flip: --turbolev-future implies --turbolev).
// L3 suite-run real-node round trip. ROOT suite-run.sh (its -h: seven tools, PKG_DIR/bench/lite/<name>/ two-driver
//    pairs, lite.conf keys tools= / fn= / v8-flags=) on a private package with ONE pair, before.mjs == after.mjs,
//    tools=bytecode-budget,deopt-diff: both runs read SAME, the summary counts 2 SAME, exit 0. The same pair with
//    `v8-flags=--trace-gc` (a trace-family flag: refused by every tool's allowlist on every major, V8FL_RE): both
//    runs read NO-VERDICT (exit 2) and each .err names the refusal, suite-run exits 2. The refused leg is the
//    must-fail of the SAME leg (same pair, one conf line changed).
// Every temp dir is a private mkdtemp under os.tmpdir(), removed in finally. Caps: capSync only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { capSync } from './spawn-cap.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NODE = process.execPath;
const MAJOR = Number(process.versions.node.split('.')[0]);
const posix = process.platform === 'win32' ? 'bash scripts: POSIX hosts only' : false;
const ENV = { ...process.env };
for (const k of ['NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE', 'GIT_EDITOR', 'EDITOR', 'VISUAL', 'GIT_SEQUENCE_EDITOR']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined; // node re-adds a deleted NODE_V8_COVERAGE to a child env; undefined drops it
const CAP = 600000;

function work(prefix) { return mkdtempSync(join(tmpdir(), prefix)); }
const why = (r) => `rc=${r.status} signal=${r.signal}\n--- stdout\n${r.stdout}\n--- stderr\n${r.stderr}`;

// ---- L1 -------------------------------------------------------------------------------------------------------------
function l1Skip(major) {
    if (major === 22) return 'import-audit refuses node 22';
    if (major >= 27) return '27 reads CLEAN: ruling A16 / Q-N1209-R2';
    if (major < 24 || major > 26) return `import-audit refuses node ${major} (not a measured major)`;
    return false;
}
const ABD_BLOCK = '  DIRTY -- the import leaves behind (every run equal to run 1):\n  P ArrayBufferDetaching x1\n\nVERDICT DIRTY\n';
// the oracle: rc 1, the one record, the verdict line last
const abdDirty = (r) => r.status === 1 && String(r.stdout).endsWith(ABD_BLOCK);
function audit(dir, file, body) {
    const m = join(dir, file);
    writeFileSync(m, body);
    return capSync('bash', [join(ROOT, 'import-audit.sh'), '--node', NODE, m],
        { encoding: 'utf8', env: { ...ENV, TMPDIR: dir }, stdio: ['ignore', 'pipe', 'pipe'] }, CAP, `import-audit ${file}`);
}
test(`L1 ArrayBufferDetaching: ab.transfer() at import reads DIRTY with the one record "P ArrayBufferDetaching x1" (rc 1); the twin without transfer reads CLEAN and fails the DIRTY oracle (node ${process.versions.node})`, { skip: posix || l1Skip(MAJOR) }, () => {
    const d = work('lp-l1-');
    try {
        const r = audit(d, 'transfer.mjs', 'const ab = new ArrayBuffer(8);\nab.transfer();\nexport const x = 1;\n');
        assert.ok(abdDirty(r), `transfer at import must read DIRTY "P ArrayBufferDetaching x1", ${why(r)}`);
        const c = audit(d, 'twin.mjs', 'const ab = new ArrayBuffer(8);\nexport const x = ab.byteLength;\n');
        assert.equal(c.status, 0, `twin without transfer must read CLEAN, ${why(c)}`);
        assert.ok(String(c.stdout).endsWith('\nVERDICT CLEAN\n'), `twin: VERDICT CLEAN last, ${why(c)}`);
        assert.equal(abdDirty(c), false, 'teeth: the DIRTY oracle must be false on the twin');
    } finally {
        rmSync(d, { recursive: true, force: true });
    }
});

// ---- L2 -------------------------------------------------------------------------------------------------------------
const GUARDED = ['turbolev', 'turbolev-future']; // refused by name by code-size-diff and inlining-budget-diff
const TL_DRIVER = [
    'die() { printf "die: %s\\n" "$*" >&2; exit 3; }',
    'source "$1"',
    'v8fl_read "$2"',
    'printf "%s\\n" "$V8FL_TAB" | while read -r n t; do',
    '  case "$n" in turbolev|turbolev-*) if v8fl_ok "--$n"; then a=acc; else a=ref; fi; printf "%s %s %s\\n" "$n" "$t" "$a" ;; esac',
    'done',
    '',
].join('\n');
function tlRows() { // -> [{ name, type, acc }] for every turbolev / turbolev-* row of V8FL_TAB on NODE
    const d = work('lp-l2-');
    try {
        const drv = join(d, 'tl.sh');
        writeFileSync(drv, TL_DRIVER);
        const r = capSync('bash', [drv, join(ROOT, 'lib', 'v8flags.sh'), NODE],
            { encoding: 'utf8', env: ENV, stdio: ['ignore', 'pipe', 'pipe'] }, CAP, 'v8fl_read turbolev rows');
        assert.equal(r.status, 0, `v8fl_read on ${NODE}, ${why(r)}`);
        return r.stdout.split('\n').filter(Boolean).map((l) => {
            const [name, type, acc] = l.split(' ');
            return { name, type, acc: acc === 'acc' };
        });
    } finally {
        rmSync(d, { recursive: true, force: true });
    }
}
function tlState(flags) { // the --turbolev / --no-turbolev line(s) of `node <flags> --print-flag-values -e 0`
    const r = capSync(NODE, [...flags, '--print-flag-values', '-e', '0'],
        { encoding: 'utf8', env: ENV, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 24 }, CAP, `node ${flags.join(' ')} --print-flag-values`);
    assert.equal(r.status, 0, `node ${flags.join(' ')} --print-flag-values, rc=${r.status}\n${r.stderr}`);
    return r.stdout.split('\n').filter((l) => l === '--turbolev' || l === '--no-turbolev');
}
test(`L2 turbolev premise: every accepted --turbolev-* bool flag other than the two guarded names leaves --no-turbolev; the guarded names flip it; 22 lists no turbolev flag (node ${process.versions.node})`, { skip: posix }, () => {
    const rows = tlRows();
    const set = rows.filter((x) => x.name.startsWith('turbolev-') && (x.type === 'bool' || x.type === 'maybe_bool')
        && x.acc && !GUARDED.includes(x.name)).map((x) => x.name);
    if (MAJOR === 22) {
        assert.deepEqual(rows, [], 'node 22 lists no turbolev flag by name (measured on v22.23.5): the guards have nothing to cover');
        return;
    }
    assert.ok(set.length > 0, `node ${process.versions.node}: no accepted --turbolev-* bool flag (rows ${JSON.stringify(rows)}): the row would be vacuous`);
    assert.deepEqual(tlState([]), ['--no-turbolev'], 'baseline: Turbolev is off by default (else the premise check reads nothing)');
    const listed = GUARDED.filter((g) => rows.some((x) => x.name === g));
    assert.ok(listed.includes('turbolev'), `node ${process.versions.node} lists turbolev-* flags but not --turbolev itself`);
    for (const g of listed) assert.deepEqual(tlState(['--' + g]), ['--turbolev'], `control: --${g} must print --turbolev`);
    const bad = set.filter((f) => { const s = tlState(['--' + f]); return !(s.length === 1 && s[0] === '--no-turbolev'); });
    assert.deepEqual(bad, [], `--turbolev-* flags that turn Turbolev on past the by-name guards (set ${JSON.stringify(set)})`);
});

// ---- L3 -------------------------------------------------------------------------------------------------------------
const PAIR = 'function f(a) { return a + 1; }\nlet s = 0;\nfor (let i = 0; i < 20000; i++) s = f(s);\nif (s !== 20000) throw new Error("f");\n';
const TOOLS = ['bytecode-budget', 'deopt-diff'];
function suiteRun(conf) { // a fresh private package + baseline dir per run; -> { r, err } (err = each tool's .err text)
    const d = work('lp-l3-');
    try {
        const pair = join(d, 'pkg', 'bench', 'lite', 'p1');
        mkdirSync(pair, { recursive: true });
        writeFileSync(join(pair, 'before.mjs'), PAIR);
        copyFileSync(join(pair, 'before.mjs'), join(pair, 'after.mjs'));
        writeFileSync(join(pair, 'lite.conf'), conf);
        const base = join(d, 'base');
        const r = capSync('bash', [join(ROOT, 'suite-run.sh'), '--node', NODE, '--timeout', '300', '--baseline', base, join(d, 'pkg')],
            { encoding: 'utf8', env: { ...ENV, TMPDIR: d }, stdio: ['ignore', 'pipe', 'pipe'] }, CAP, 'suite-run');
        const err = {};
        for (const t of TOOLS) { try { err[t] = readFileSync(join(base, 'p1', t + '.err'), 'utf8'); } catch { err[t] = null; } }
        return { r, err };
    } finally {
        rmSync(d, { recursive: true, force: true });
    }
}
test(`L3 suite-run round trip: one two-driver pair, before == after, tools=bytecode-budget,deopt-diff -> both SAME, exit 0; the same pair with v8-flags=--trace-gc -> both NO-VERDICT (exit 2), suite-run exit 2 (node ${process.versions.node})`, { skip: posix }, () => {
    const conf = 'tools=bytecode-budget,deopt-diff\nfn=f\n';
    const a = suiteRun(conf);
    assert.equal(a.r.status, 0, `A vs A must exit 0, ${why(a.r)}`);
    assert.equal(a.r.stdout, 'p1 bytecode-budget: VERDICT SAME (exit 0), new baseline\np1 deopt-diff: VERDICT SAME (exit 0), new baseline\n'
        + 'suite-run: 2 run(s) over 1 pair(s): 2 SAME, 0 DIFF, 0 NO-VERDICT\nVERDICT SAME\n', `A vs A report, ${why(a.r)}`);
    const b = suiteRun(conf + 'v8-flags=--trace-gc\n');
    assert.equal(b.r.status, 2, `refused flag must exit 2, ${why(b.r)}`);
    const L = b.r.stdout.split('\n');
    for (const t of TOOLS) {
        assert.ok(L.some((l) => l.startsWith(`p1 ${t}: VERDICT NO-VERDICT (exit 2)`)), `refused flag: ${t} reads NO-VERDICT (exit 2), ${why(b.r)}`);
        assert.ok(b.err[t] !== null && b.err[t].includes('--v8-flags must not set --trace-gc'), `refused flag: ${t}.err names the refusal, got ${JSON.stringify(b.err[t])}`);
    }
    assert.ok(b.r.stdout.endsWith('suite-run: 2 run(s) over 1 pair(s): 0 SAME, 0 DIFF, 2 NO-VERDICT\nVERDICT NO-VERDICT\n'), `refused flag summary, ${why(b.r)}`);
});
