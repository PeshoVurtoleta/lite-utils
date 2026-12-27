// test/suite-run-g1.test.mjs -- suite-run runner core, lane S (LiteUtils 1.5.0 PLAN-G1 ASSERTIONS 1-4). Oracle =
//    the spec
// (PLAN-G1 SPEC + ASSERTIONS, PROPOSAL A1-A10, REVIEW-claims D-5 / D-6, the lane-S coder brief "Contract
//    details"), written
// before and independent of the runner. The runner root is PKG/suite-run.sh, or env SUITE_RUN_ROOT (a frozen
//    draft, for the
// must-fail check). Fake tools (helpers module) log argv / ME / TMPDIR / stdin per spawn and replay canned output.
// A1  16 refusals: rc 2, stderr exactly `suite-run: ...` + `VERDICT NO-VERDICT`, 0 spawns, no baseline dir, no
//    WORK left
//   A2  17 conformance cases (A5): status / word / note on the run line, runner exit code, no baseline for status 2
//   A3  exit = worst (2 > 1 > 0); baseline move / kept / head-only / A-A with a stable --out
// A4  census: --timeout 1 vs a grandchild sleeper and a TERM-ignoring one; 5 runs: TMPDIR, ME, stdin, nothing left
//    behind
//   ARGV  the exact argv order of the contract for all seven tools
// Spec gaps resolved here (each is a reading of the contract, flagged in the lane report): a status-2 run line carries
// `, baseline kept (no verdict)` also when no baseline exists yet; a nonconforming run prints the word NO-VERDICT.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { OK, TOOLS7, mkEnv, setTool, mkPair, std, run, readLedger, readPids, workLeft }
    from './suite-run-g1-rows.mjs';
import { rec, fileBy, gone } from './pid-identity.mjs';

function withEnv(fn) {
    return async () => {
        const e = mkEnv();
        try { await fn(e); } finally { e.cleanup(); }
    };
}
const GOOD = 'tools=deopt-diff\nfn=add\n';

// ---- A1: refusals
//    -------------------------------------------------------------------------------------------------------
function checkRefusal(e, r) {
    assert.equal(r.status, 2, `rc 2 (stderr: ${r.stderr})`);
    assert.ok(!/^VERDICT /m.test(r.stdout), 'no VERDICT line on stdout');
    assert.equal(r.errLines.length, 2, `stderr is exactly 2 lines: ${JSON.stringify(r.stderr)}`);
    assert.match(r.errLines[0], /^suite-run: \S/);
    assert.equal(r.errLines[1], 'VERDICT NO-VERDICT');
    assert.equal(readLedger(e), null, '0 fake spawns');
    assert.ok(!existsSync(e.base), 'no baseline dir');
    assert.deepEqual(workLeft(e), [], '0 suite-run.* in the runner TMPDIR');
}
const A1 = [
    ['V1 no fn= for a fn tool', 'tools=deopt-diff\n'],
    ['V2 unknown key', `${GOOD}bogus=1\n`],
    ['V3 runner-owned extra deopt-diff.out=x', `${GOOD}deopt-diff.out=x\n`],
    ['V4 non-pair tool import-audit', 'tools=import-audit\nfn=add\n'],
    ['A2 space in the fn ibd gets', 'tools=inlining-budget-diff\nfn=a b\n'],
    ['A2 @ in deopt-diff fn', 'tools=deopt-diff\nfn=add@1\n'],
    ['A2 empty fn=', 'tools=deopt-diff\nfn=\n'],
    ['A2 trailing comma', 'tools=deopt-diff\nfn=add,\n'],
    ['A2 doubled comma', 'tools=deopt-diff\nfn=add,,sub\n'],
    ['A4 runs=1', `${GOOD}runs=1\n`],
    ['A4 runs=30 with deopt-diff', `${GOOD}runs=30\n`],
    ['duplicate key', `${GOOD}fn=sub\n`],
    ['extra for a tool not in tools=', `${GOOD}shape-diff.include-transitions\n`],
];
for (const [label, conf] of A1) {
    test(`A1 refusal: ${label}`, withEnv(async (e) => {
        mkPair(e, 'a', conf);
        checkRefusal(e, run(e, std(e), `A1 ${label}`));
    }));
}
test('A1 refusal: V5 good pair a + bad pair b spawns nothing', withEnv(async (e) => {
    mkPair(e, 'a', GOOD);
    mkPair(e, 'b', `${GOOD}bogus=1\n`);
    checkRefusal(e, run(e, std(e), 'A1 V5'));
}));
test('A1 refusal: V6 --tools as the last argument', withEnv(async (e) => {
    mkPair(e, 'a', GOOD);
    checkRefusal(e, run(e, ['--node', '/bin/sh', '--baseline', e.base, e.pkg, '--tools'], 'A1 V6'));
}));
test('A1 refusal: --only names no pair', withEnv(async (e) => {
    mkPair(e, 'a', GOOD);
    checkRefusal(e, run(e, std(e, ['--only', 'nosuch']), 'A1 only'));
}));

// ---- A2: conformance (17 cases)
//    -------------------------------------------------------------------------------------------
const KEPT = ', baseline kept (no verdict)';
const NC = 'nonconforming';
// [label, stdout, stderr, rc, status, word, rest-of-run-line after `(exit <rc>)`]
const A2 = [
    ['0 SAME conforming', OK('SAME'), null, 0, 0, 'SAME', ', new baseline'],
    ['1 DIFF conforming', OK('DIFF'), null, 1, 1, 'DIFF', ', new baseline'],
    ['2 stdout NO-VERDICT, no note', OK('NO-VERDICT'), null, 2, 2, 'NO-VERDICT', KEPT],
    ['2 refusal shape, no note', '', 'tool: bad option\nVERDICT NO-VERDICT\n', 2, 2, 'NO-VERDICT', KEPT],
    ['2 D-11 interrupted after the verdict line', OK('NO-VERDICT'), 'VERDICT NO-VERDICT\n', 2, 2, 'NO-VERDICT',
        `, interrupted after the verdict line${KEPT}`],
    ['NC rc 0 and no VERDICT', 'head line\n\nbody line\n', null, 0, 2, 'NO-VERDICT', NC],
    ['NC DIFF with rc 0', OK('DIFF'), null, 0, 2, 'NO-VERDICT', NC],
    ['NC VERDICT on stderr only (P0-e)', 'head line\n\nbody line\n', 'VERDICT SAME\n', 0, 2, 'NO-VERDICT', NC],
    ['NC two VERDICT lines', 'head line\n\nbody\n\nVERDICT SAME\n\nVERDICT SAME\n', null, 0, 2, 'NO-VERDICT', NC],
    ['NC rc 3', OK('SAME'), null, 3, 2, 'NO-VERDICT', NC],
    ['NC rc 137', OK('SAME'), null, 137, 2, 'NO-VERDICT', NC],
    ['NC rc 2 and nothing', '', null, 2, 2, 'NO-VERDICT', NC],
    ['NC X1 rc 0 SAME + stderr VERDICT (D-5)', OK('SAME'), 'VERDICT NO-VERDICT\n', 0, 2, 'NO-VERDICT', NC],
    ['NC X2 VERDICT alone, no blank line (D-6)', 'VERDICT SAME\n', null, 0, 2, 'NO-VERDICT', NC],
    ['NC ZERO (D-5 X5)', OK('ZERO'), null, 0, 2, 'NO-VERDICT', NC],
    ['NC VERDICT not last', `${OK('SAME')}trailing line\n`, null, 0, 2, 'NO-VERDICT', NC],
    ['NC no trailing newline', OK('SAME').slice(0, -1), null, 0, 2, 'NO-VERDICT', NC],
];
const A2X = [
    ['NC non-blank line before VERDICT (D-6)', 'head line\n\nbody line\nVERDICT SAME\n', null, 0, 2, 'NO-VERDICT', NC],
    ['NC NUL byte in the body', OK('SAME', 'body\0line'), null, 0, 2, 'NO-VERDICT', NC],
];
test('A2 has 17 cases', () => assert.equal(A2.length, 17));
for (const [label, out, err, rc, status, word, rest] of [...A2, ...A2X]) {
    test(`A2 conformance: ${label}`, withEnv(async (e) => {
        mkPair(e, 'a', GOOD);
        setTool(e, 'deopt-diff', { out, err, rc });
        const r = run(e, std(e), `A2 ${label}`);
        const line = r.outLines.find((l) => l.startsWith('a deopt-diff: '));
        assert.ok(line, `run line present: ${JSON.stringify(r.stdout)}`);
        const head = `a deopt-diff: VERDICT ${word} (exit ${rc})`;
        assert.ok(line.startsWith(head), `run line starts ${head}; got ${line}`);
        const tail = line.slice(head.length);
        if (rest === NC) {
            assert.ok(tail.startsWith(', nonconforming: '), `nonconforming note; got ${line}`);
            assert.ok(tail.endsWith(KEPT), `baseline kept; got ${line}`);
        } else {
            assert.equal(tail, rest, `run line tail; got ${line}`);
        }
        assert.equal(r.status, status, `runner exit = status (stderr ${r.stderr})`);
        const verdicts = r.outLines.filter((l) => l.startsWith('VERDICT '));
        assert.deepEqual(verdicts, [`VERDICT ${word}`], 'one VERDICT line on stdout');
        assert.equal(r.outLines[r.outLines.length - 1], `VERDICT ${word}`, 'VERDICT is the last line');
        const hasTxt = existsSync(join(e.base, 'a', 'deopt-diff.txt'));
        assert.equal(hasTxt, status <= 1, 'baseline body only for status <= 1');
    }));
}

// ---- A3: exit and baseline
//    ------------------------------------------------------------------------------------------------
test('A3 SAME + DIFF -> exit 1, last line VERDICT DIFF', withEnv(async (e) => {
    mkPair(e, 'a', 'tools=deopt-diff,ic-diff\nfn=add\n');
    setTool(e, 'deopt-diff', { out: OK('SAME'), rc: 0 });
    setTool(e, 'ic-diff', { out: OK('DIFF'), rc: 1 });
    const r = run(e, std(e), 'A3 same+diff');
    assert.equal(r.status, 1);
    assert.equal(r.outLines[r.outLines.length - 1], 'VERDICT DIFF');
    assert.equal(readLedger(e).length, 2);
}));
test('A3 SAME + DIFF + NO-VERDICT -> exit 2, last line VERDICT NO-VERDICT', withEnv(async (e) => {
    mkPair(e, 'a', 'tools=deopt-diff,ic-diff,shape-diff\nfn=add\n');
    setTool(e, 'deopt-diff', { out: OK('SAME'), rc: 0 });
    setTool(e, 'ic-diff', { out: OK('DIFF'), rc: 1 });
    setTool(e, 'shape-diff', { out: OK('NO-VERDICT'), rc: 2 });
    const r = run(e, std(e), 'A3 worst');
    assert.equal(r.status, 2);
    assert.equal(r.outLines[r.outLines.length - 1], 'VERDICT NO-VERDICT');
}));
test('A3 baseline: new, A/A, head-only, body move, status 2; stable --out', withEnv(async (e) => {
    mkPair(e, 'a', GOOD);
    const txt = join(e.base, 'a', 'deopt-diff.txt');
    const prev = join(e.base, 'a', 'deopt-diff.prev.txt');
    const lineOf = (r) => r.outLines.find((l) => l.startsWith('a deopt-diff: '));
    setTool(e, 'deopt-diff', { out: OK('SAME', 'body one') });
    let r = run(e, std(e), 'A3 run1');
    assert.equal(lineOf(r), 'a deopt-diff: VERDICT SAME (exit 0), new baseline');
    const body1 = readFileSync(txt);
    assert.ok(body1.length > 0 && body1.includes('body one'), 'body stored');
    // A/A: same bytes again -> .txt equal, no baseline note
    r = run(e, std(e), 'A3 run2');
    assert.equal(lineOf(r), 'a deopt-diff: VERDICT SAME (exit 0)');
    assert.ok(readFileSync(txt).equals(body1), 'A/A .txt equal');
    assert.ok(!existsSync(prev), 'no .prev.txt without a move');
    // head-only change: nothing moves
    setTool(e, 'deopt-diff', { out: `other head\n\nbody one\n\nVERDICT SAME\n` });
    r = run(e, std(e), 'A3 head-only');
    assert.equal(lineOf(r), 'a deopt-diff: VERDICT SAME (exit 0)');
    assert.ok(readFileSync(txt).equals(body1), 'head-only change leaves .txt');
    assert.ok(!existsSync(prev));
    // body move: exit unchanged, note, indented diff, .prev.txt = the old body
    setTool(e, 'deopt-diff', { out: OK('SAME', 'body two') });
    r = run(e, std(e), 'A3 move');
    assert.equal(r.status, 0, 'a body move leaves the exit unchanged');
    assert.ok(lineOf(r).endsWith(', baseline moved'), lineOf(r));
    assert.ok(r.outLines.some((l) => /^ {4}< /.test(l)), 'indented diff line (old side)');
    assert.ok(r.outLines.some((l) => /^ {4}> /.test(l)), 'indented diff line (new side)');
    assert.ok(readFileSync(prev).equals(body1), '.prev.txt = old body');
    const body2 = readFileSync(txt);
    assert.ok(!body2.equals(body1) && body2.includes('body two'));
    // status 2 run: .txt untouched, kept note
    setTool(e, 'deopt-diff', { out: '', rc: 2 });
    r = run(e, std(e), 'A3 status2');
    assert.equal(r.status, 2);
    assert.ok(lineOf(r).endsWith(', baseline kept (no verdict)'), lineOf(r));
    assert.ok(readFileSync(txt).equals(body2), 'status-2 run leaves .txt');
    // the stable --out path is identical across all five runs and is <base>/<name>/<tool>.out
    const outs = readLedger(e).map((l) => l.argv[l.argv.indexOf('--out') + 1]);
    assert.equal(outs.length, 5);
    assert.deepEqual([...new Set(outs)], [join(e.base, 'a', 'deopt-diff.out')]);
}));

// ---- A4: process / disk census
//    --------------------------------------------------------------------------------------------
const NOISE = /Terminated|Killed|^\[[0-9]+\]/m;
for (const [label, mode] of [['grandchild sleeper', 'grand'], ['TERM-ignoring fake', 'grandterm'],
    ['TERM-trapping fake that prints SAME and exits 0', 'termsame']]) {
    test(`A4 --timeout 1 vs ${label}: named, bounded, nothing left`, withEnv(async (e) => {
        mkPair(e, 'a', GOOD);
        setTool(e, 'deopt-diff', { out: OK('SAME'), mode });
        const r = run(e, std(e, ['--timeout', '1']), `A4 ${label}`, 60000, true);
        const line = r.outLines.find((l) => l.startsWith('a deopt-diff: '));
        assert.match(line, /^a deopt-diff: VERDICT NO-VERDICT \(exit \d+\), timed out after 1 s \(tool process group/);
        assert.match(line, /timed out after 1 s \(tool process group killed\)/);
        assert.equal(r.status, 2);
        assert.ok(r.wall < 6000, `wall ${r.wall} ms < 6000`);
        assert.ok(!NOISE.test(r.stderr), `stderr free of job notices: ${JSON.stringify(r.stderr)}`);
        const recs = [...readPids(e).map((p) => rec(p, fileBy(`${e.ledger}.pids`))),
            ...readLedger(e).map((l) => rec(l.pid, fileBy(e.ledger)))];
        assert.ok(recs.length >= 2, 'recorded the fake and its grandchild');
        for (const x of recs) assert.ok(await gone(x, 2000), `pid ${x.pid} is dead`);
        assert.deepEqual(workLeft(e), [], 'WORK removed');
    }));
}
test('A4 five runs: TMPDIR tmp.<i>, ME unset, stdin at EOF, nothing left', withEnv(async (e) => {
    const five = ['bytecode-budget', 'code-size-diff', 'deopt-diff', 'ic-diff', 'shape-diff'];
    mkPair(e, 'a', `tools=${five.join(',')}\nfn=add\n`);
    const r = run(e, std(e), 'A4 five runs');
    assert.equal(r.status, 0, r.stderr);
    const led = readLedger(e);
    assert.deepEqual(led.map((l) => l.tool), five, 'tools run in tools= order');
    const parents = new Set(led.map((l) => l.tmpdir.slice(0, l.tmpdir.lastIndexOf('/'))));
    assert.equal(parents.size, 1, 'one WORK dir');
    const [work] = [...parents];
    assert.equal(work.slice(0, work.lastIndexOf('/')), e.rtmp, 'WORK lives in the runner TMPDIR');
    assert.match(work.slice(work.lastIndexOf('/') + 1), /^suite-run\.[A-Za-z0-9]+$/);
    const names = led.map((l) => l.tmpdir.slice(l.tmpdir.lastIndexOf('/') + 1));
    for (const n of names) assert.match(n, /^tmp\.\d+$/);
    assert.equal(new Set(names).size, 5, 'five distinct tmp.<i>');
    for (const l of led) {
        assert.equal(l.me, '<unset>', 'ME unset (the runner env had ME=m9)');
        assert.equal(l.stdin, 'eof', 'stdin at EOF');
        assert.equal(l.dir, 'y', 'TMPDIR existed during the run');
        assert.ok(!existsSync(l.tmpdir), `${l.tmpdir} removed`);
    }
    assert.deepEqual(workLeft(e), [], 'WORK gone');
}));

// ---- ARGV: the exact order for all seven tools
//    ---------------------------------------------------------------------------------
test('ARGV exact order for the seven tools', withEnv(async (e) => {
    const dir = mkPair(e, 'a', [
        `tools=${TOOLS7.join(',')}`, 'fn=add,get', 'v8-flags=--no-lazy-feedback-allocation', 'runs=4',
        'inlining-budget-diff.no-bytecode', 'code-size-diff.tiers=ignition,sparkplug',
        'inlining-budget-diff.tiers=turbo', 'shape-diff.include-transitions', 'inlining-budget-diff.only-fn',
        'shape-diff.fn=add,get value', ''].join('\n'));
    const r = run(e, std(e), 'ARGV');
    assert.equal(r.status, 0, r.stderr);
    const extras = {
        'code-size-diff': ['--tiers', 'ignition,sparkplug'],
        'inlining-budget-diff': ['--no-bytecode', '--tiers', 'turbo', '--only-fn'],
        'shape-diff': ['--include-transitions'],
    };
    const led = readLedger(e);
    assert.deepEqual(led.map((l) => l.tool), TOOLS7);
    for (const l of led) {
        const t = l.tool;
        const want = ['--node', '/bin/sh'];
        if (t === 'bytecode-budget') want.push('--diff');
        if (t !== 'allocation-diff') want.push('--fn', t === 'shape-diff' ? 'add,get value' : 'add,get');
        want.push('--v8-flags', '--no-lazy-feedback-allocation', '--runs', '4', ...(extras[t] || []),
            '--out', join(e.base, 'a', `${t}.out`), join(dir, 'before.mjs'), join(dir, 'after.mjs'));
        assert.deepEqual(l.argv, want, t);
    }
}));
