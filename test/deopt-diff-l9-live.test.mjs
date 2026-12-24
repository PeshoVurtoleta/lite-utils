// test/deopt-diff-l9-live.test.mjs -- ../deopt-diff.sh on REAL node runs of the l9-p5 natives pair: `target` is optimized, then
// l9-p5-proto.mjs changes a prototype it depends on; l9-p5-nomut.mjs is the same driver without that write.
// ORACLE: exit codes and lines registered before the first run, then met by the admission runs; never copied from a run of
// this file. The `before` / `after` header lines hold absolute paths and are never asserted.
// TIER: DETERMINISTIC. Admission on v26.8.2, 2026-12-23, build 9d411a3 / 400be58c: exit 1 in 20 of 20 runs of proto|nomut,
// exit 0 in 20 of 20 of proto|copy, one distinct stdout per pair (temp path masked). Nodes 22, 24, 26.13 and 27: 40 of 40
// exit codes (5 runs per pair and node). Load average 3.5 to 6.3; codes and text only, no timing.
// Exit codes, the VERDICT line and 8 node starts are asserted on EVERY node, the exact lines only on v26.8.2. MA's null-control
// reason is asserted on every node too.
// Mutants (each one exact-once edit on a copy): MI prints no invalidation record, so N1 reads SAME; MA puts the raw trace line,
// whose addresses vary per run, into the record, so the null control refuses N2. A run that broke is never a kill.
// NOT covered here:
//   - an invalidation that hits MAGLEV code alone, and the rule that drops a MAGLEV record: `target` only gets TurboFan code
//     (rows C-K, gc0|gc1 and g03h of deopt-diff-l9-fixtures.test.mjs)
//   - a change of the reason text: node 22 prints one text for every reason, `code dependencies`
//   - the strict reading of names and marking lines: build c8729e69, from before it, passes N1 and N2 too (MI and MA are red
//     there only because their anchor is missing). deopt-diff-names*.test.mjs prove that part.
// Build fc66f071, from before invalidations were read, answers SAME / exit 0 on N1: that wrong verdict is what N1 is for.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CAP, ENV, FIX, SCRIPT, broken, lastLine, skip, variant } from './deopt-diff-l9-harness.mjs';
import { capSync } from './spawn-cap.mjs';

beforeEach(() => new Promise((r) => setImmediate(r)));

const PROTO = join(FIX, 'l9-p5-proto.mjs');
const NOMUT = join(FIX, 'l9-p5-nomut.mjs');
const EXACT = process.version === 'v26.8.2';
const quote = (s) => `'${s.split("'").join("'\\''")}'`;

function withDir(fn) {
    const d = mkdtempSync(join(tmpdir(), 'dd-l9live-'));
    try { return fn(d); } finally { rmSync(d, { recursive: true, force: true }); }
}
function withCopy(fn) {
    return withDir((d) => { const c = join(d, 'l9-p5-proto.mjs'); copyFileSync(PROTO, c); return fn(c); });
}

// One live run on the node of this process: cwd and TMPDIR are new and must be empty afterwards; --node is a wrapper that
// logs the arguments of every start.
function live(script, before, after) {
    return withDir((d) => {
        const cwd = join(d, 'cwd');
        const tmp = join(d, 'tmp');
        const log = join(d, 'spawns.log');
        const wrap = join(d, 'node-wrap.sh');
        mkdirSync(cwd);
        mkdirSync(tmp);
        writeFileSync(log, '');
        writeFileSync(wrap, `#!/bin/sh\necho "$*" >> ${quote(log)}\nexec ${quote(process.execPath)} "$@"\n`);
        chmodSync(wrap, 0o755);
        const r = capSync('bash', [script, '--fn', 'target', '--node', wrap, '--v8-flags', '--allow-natives-syntax', before, after],
            { cwd, encoding: 'utf8', env: { ...ENV, TMPDIR: tmp } }, CAP, 'deopt-diff.sh --fn target (live)');
        assert.deepEqual([readdirSync(cwd), readdirSync(tmp)], [[], []], 'the run left files in its cwd or TMPDIR');
        const spawns = readFileSync(log, 'utf8').split('\n').filter(Boolean);
        return { status: r.status, out: r.stdout, err: r.stderr, spawns };
    });
}

// want: { status, verdict, lines }; lines are checked on v26.8.2 only
function check(r, want) {
    const msg = `${r.out}${r.err}`;
    assert.equal(broken(r), null, msg);
    assert.equal(r.status, want.status, msg);
    assert.equal(lastLine(r.out), want.verdict, msg);
    assert.equal(r.spawns.length, 8, `node starts (--version, --v8-options, 3 + 3 runs): ${r.spawns.join(' ; ')}`);
    if (!EXACT) return;
    const lines = r.out.split('\n');
    for (const l of want.lines) assert.ok(lines.includes(l), `missing line: ${l}\n${msg}`);
}
const COMPILES = '1 optimized compile(s) [target@TURBOFAN_JS x1], 0 deopt(s)';
const N1 = { status: 1, verdict: 'VERDICT DIFF', lines: [
    `  target: before ${COMPILES}, 1 invalidation(s)`,
    `  target: after  ${COMPILES}, 0 invalidation(s)`,
    '  target: DIFF -- deopt multiset differs (before 0 deopt(s), 1 invalidation(s) | after 0 deopt(s), 0 invalidation(s))',
    '    before=1 after=0  [target@TURBOFAN_JS] dep-invalidate (dependent prototype chain changed)',
] };
const N2 = { status: 0, verdict: 'VERDICT SAME', lines: [
    `  target: before ${COMPILES}, 1 invalidation(s)`,
    `  target: after  ${COMPILES}, 1 invalidation(s)`,
    '  target: SAME -- identical deopt multiset (before 0 deopt(s), 1 invalidation(s) | after 0 deopt(s), 1 invalidation(s))',
] };

test(`D0 diagnostic: exact lines are asserted only on node v26.8.2 (this node: ${process.version})`, { skip }, (t) => {
    t.diagnostic(EXACT ? 'exact lines + exit codes' : `exit codes only on ${process.version}`);
});

test('N1 the prototype write against none: exit 1, DIFF (exact lines on v26.8.2), 8 node starts', { skip }, () => {
    check(live(SCRIPT, PROTO, NOMUT), N1);
});

test('N2 the prototype write against a byte-identical copy: exit 0, SAME (exact lines on v26.8.2), 8 node starts', { skip }, () => {
    withCopy((copy) => check(live(SCRIPT, PROTO, copy), N2));
});

// ANCHOR: the one place that stores an invalidation record. MSET: a line of shell code, for the planted controls.
const ANCHOR = 'H[++NH] = "I " fn "@" t "\\t" r;';
const MSET = 'd_ms() { printf \'%s\\n\' "$1" | awk "$I_AWK"\' /^D /{ print substr($0, 3) }\' | multiset; }';

test('MI mutant: no invalidation record -> N1 exits 0 (red); a copy that does not parse is a broken build, not a kill', { skip }, () => {
    const r = live(variant('MI', [[ANCHOR, `next; ${ANCHOR}`]]), PROTO, NOMUT);
    check(r, { status: 0, verdict: 'VERDICT SAME', lines: [
        '  target: SAME -- identical deopt multiset (before 0 deopt(s), 0 invalidation(s) | after 0 deopt(s), 0 invalidation(s))',
    ] });
    assert.throws(() => check(r, N1), assert.AssertionError, 'N1 is red on MI');
    for (const bad of ['if then', 'syntax error here;']) {
        const p = live(variant('planted', [[MSET, `${bad}\n${MSET}`]]), PROTO, NOMUT);
        assert.match(String(broken(p)), /^broken build: .*(syntax error|syntax: command not found)/i, `${bad}: exit ${p.status}\n${p.out}${p.err}`);
        assert.throws(() => check(p, N1), /broken build/, bad);
    }
    check(live(SCRIPT, PROTO, NOMUT), N1);
});

test('MA mutant: the record holds the raw trace line -> the null control refuses N2, exit 2 (red)', { skip }, () => {
    withCopy((copy) => {
        const r = live(variant('MA', [[ANCHOR, 'H[++NH] = "I " fn "@" t "\\t" r " " $0;']]), PROTO, copy);
        check(r, { status: 2, verdict: 'VERDICT NO-VERDICT', lines: [] });
        const why = '  target: NO-VERDICT -- before: null control: run 2 differs from run 1 ';
        assert.ok(r.out.split('\n').some((l) => l.startsWith(why)), `missing line: ${why}\n${r.out}`);
        assert.throws(() => check(r, N2), assert.AssertionError, 'N2 is red on MA');
        check(live(SCRIPT, PROTO, copy), N2);
    });
});
