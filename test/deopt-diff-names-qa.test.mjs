// test/deopt-diff-names-qa.test.mjs -- ../deopt-diff.sh: ORDINARY multi-line data in the frame of a deopt is not refused.
// The rule "a line starting `[` inside a bailout record is X for every fn" rests on one V8 fact: V8 prints a STRING or symbol
// VALUE of the frame with its line breaks escaped, and a regexp's source holds none (V8 escapes them when it makes the
// regexp); only NAMES are printed raw. If a V8 printed values raw, every
// parser that deopts on INI / TOML text would read NO-VERDICT. L rows: the real node running this file. K row: the same
// record with a real line break in it must be refused (so the L rows can fail). B rows: opt id and group-size boundaries.
// Spawns: capSync only (test/spawn-cap.mjs).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'deopt-diff.sh');
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const ENV = { ...process.env };
for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS',
    'GIT_EDITOR', 'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;   // not a delete: node's child_process re-inserts a missing NODE_V8_COVERAGE key

// ---- L: real node, the value that makes g deopt holds a line break, then `[` -------------------------------------------
const VALUES = [
    ['a string (INI text)', "'name=demo\\n[server]\\nport=80\\n'"],
    ['a two-byte string', "'na\\u00efve\\u65e5\\n[server]\\nport=80\\n'"],
    ['a symbol', "Symbol('q\\n[server]')"],
    ['a regexp', "new RegExp('q\\n[server]', 'm')"],
];
const driver = (v) => `function g(a, b) { return a + b; }
%PrepareFunctionForOptimization(g); g(1, 2); g(1, 3);
%OptimizeFunctionOnNextCall(g); g(1, 4);
try { g(${v}, 1); } catch { /* a symbol does not add */ }
`;
for (const [what, v] of VALUES) {
    test(`L ${what} with a line break and a "[" in a deopt frame: A/A reads SAME with 1 deopt, not NO-VERDICT`, { skip }, () => {
        const d = mkdtempSync(join(tmpdir(), 'ddq-'));
        try {
            for (const s of ['a', 'b', 'tmp']) mkdirSync(join(d, s));
            for (const s of ['a', 'b']) writeFileSync(join(d, s, 'd.mjs'), driver(v));
            const r = capSync('/bin/bash', [ROOT, '--node', process.execPath, '--runs', '2', '--fn', 'g', '--out', 'o',
                '--v8-flags', '--allow-natives-syntax', 'b/d.mjs', 'a/d.mjs'],
            { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: join(d, 'tmp') } }, 120000, `deopt-diff.sh ${what}`);
            const out = String(r.stdout) + String(r.stderr);
            const one = '1 deopt(s), 0 invalidation(s)';
            assert.ok(out.split('\n').includes(`  g: SAME -- identical deopt multiset (before ${one} | after ${one})`), out);
            assert.equal(r.status, 0, out);
            // teeth: the value really is in g's record of the trace that was read, with text before its `[` on the same line
            const rec = readFileSync(join(d, 'o', 'raw', 'after', 'run.1.txt'), 'utf8').split('[bailout (kind: ').slice(1)
                .map((x) => x.split('\n[bailout end.')[0]).find((x) => x.split('\n')[0].includes('<JSFunction g (sfi = ')) ?? 'no record of g';
            assert.match(rec, /^[^[\n].*\[server\]/m, `the value is printed on one line of the bailout record\n${rec}`);
            assert.deepEqual(readdirSync(join(d, 'tmp')), []);
        } finally { rmSync(d, { recursive: true, force: true }); }
    });
}

// ---- K, B: canned text straight through DEOPT_AWK of the built root ----------------------------------------------------
const text = readFileSync(ROOT, 'utf8');
const A0 = "\nDEOPT_AWK='\n";
assert.equal(text.split(A0).length, 2, 'DEOPT_AWK opens exactly once');
const PROG = text.split(A0)[1].split("\n'\n")[0];
function recs(lines, fn = 'f') {
    const r = capSync('awk', ['-v', `fn=${fn}`, PROG], { encoding: 'utf8', input: lines.join('\n') + '\n', maxBuffer: 1 << 24 }, 20000, 'awk DEOPT_AWK');
    assert.equal(r.status, 0, String(r.stderr));
    return String(r.stdout).split('\n').filter(Boolean);
}
const BEG = '[bailout (kind: deopt-eager, reason: not a Smi): begin. deoptimizing 0x9 <JSFunction g (sfi = 0x2a)>, 0x8 <Code TURBOFAN_JS>, opt id 1, pc 0x6]';
const END = '[bailout end. code_invalidation: invalidated, took 0.2 ms]';
const M = (kind, id, sfi = '0x2a') =>
    `[marking dependent code 0x1f <Code ${kind}> (${sfi} <SharedFunctionInfo f>) (opt id ${id}) for deoptimization, reason: r]`;
const I = (kind) => `I f@${kind}\tr`;

test('K control: the same value printed RAW (a real line break before "[") is refused for every fn', { skip }, () => {
    for (const [fn, own] of [['f', []], ['g', ['D g@TURBOFAN_JS\tdeopt-eager (not a Smi)']]]) {   // g: the fn of the record itself
        assert.deepEqual(recs([BEG, '      2: 0x1 ; x2 0x1 <String[10]: #q\\n[server]>', END], fn), own);
        assert.deepEqual(recs([BEG, '      2: 0x1 ; x2 0x1 <String[10]: #q', '[server]>', END], fn),
            [...own, 'X bailout: trace line inside a bailout record']);
    }
});
for (const [lo, hi] of [[0, 1], [2 ** 30 - 1, 2 ** 30], [2 ** 31 - 1, 2 ** 31], [2 ** 32 - 1, 2 ** 32], [2 ** 53 - 1, 2 ** 53]]) {
    test(`B opt ids ${lo} and ${hi}: the higher TURBOFAN_JS id drops the MAGLEV record, the lower one does not`, { skip }, () => {
        assert.deepEqual(recs([M('MAGLEV', lo), M('TURBOFAN_JS', hi)]), [I('TURBOFAN_JS')]);
        assert.deepEqual(recs([M('MAGLEV', hi), M('TURBOFAN_JS', lo)]), [I('MAGLEV'), I('TURBOFAN_JS')]);
    });
}
test('B one event of 1000 marking lines: one sfi -> 1 record; 999 sfis -> only the MAGLEV record of the TURBOFAN_JS sfi goes', { skip }, () => {
    const n = [...Array(999).keys()];
    assert.deepEqual(recs([...n.map((i) => M('MAGLEV', i)), M('TURBOFAN_JS', 5000)]), [I('TURBOFAN_JS')]);
    assert.deepEqual(recs([...n.map((i) => M('MAGLEV', i, `0x${(i + 4096).toString(16)}`)), M('TURBOFAN_JS', 5000, '0x1000')]),
        [...Array(998).fill(I('MAGLEV')), I('TURBOFAN_JS')]);
});
