// test/allocation-diff-kill.mjs -- what the three mutant files allocation-diff.test.mjs, allocation-diff-t2.test.mjs and
// allocation-diff-d8.test.mjs share, so that a mutant is judged by ONE code: the row labels ROW and the row count C of
// `allocation-diff.sh --self-test`, a mutated copy (variant), the self-test runner (launch) and the kill judge (judgeKill /
// judgeRevert). Holds no tests; starts nothing and writes nothing at import.
// Three files, because node 22 applies --test-timeout to a whole file and all the mutants in one need too long for it.
import assert from 'node:assert/strict';
import { spawnSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, chmodSync, mkdirSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, relative, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { armCap, noTimeout } from './spawn-cap.mjs';

export const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'allocation-diff.sh');
export const C = 146;  // 146 since d8-g1 G1b added checks 122-146 F14, RD1-RD10, RE1-RE14 (--d8: the run and the verdict). 121 since d8-g1 G1a added checks 113-121 D8-X..D8-PCID (--d8, PLAN-l11-g1a-v2; src f31ef5b8 / root 4af7a213). 112 since l3-g1 added checks 107-112 AB1-AB6 (--ablate, PLAN-l3-v3 G1; src 0e42d4bf / root 404f2728). 106
                // since s1-delta rung 2 added checks 91-106 S1-1..S1-16 (PLAN-s1-delta TASK 4; src 77ce6ca1 / root
                // 1ed70f8d). 90 since b123 added checks 86-90 IL1-IL5 (Q-B123-GCSET). Self-test ok lines at b100 GA-B1a (src 54d474c1 / root 4831c3ac, sha256; 76 at B2a 00ab0dac / 8e795263,
                // 78 since G5 B1 added checks 77 / 78, 79 since b43 G-ENV added check 79 Q-ENV, 83 since b63 g3 B1 added
                // checks 80-83 R6 / PRETEN / R26 / R8, 85 since b100 GA-B1a added checks 84 / 85 Q-ADZ-NC); a new check
                // moves this literal
// rows D8_FROM..C are the --d8 rows: their mutants are in allocation-diff-d8.test.mjs, those of the rows before in
// allocation-diff-mutants.mjs. allocation-diff-d8.test.mjs and allocation-diff.test.mjs check that every row of their part of
// 1..C has a mutant.
export const D8_FROM = 113;
export const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
// the host environment never reaches the script (NODE_OPTIONS / NODE_V8_COVERAGE / NODE_COMPILE_CACHE /
// NODE_REDIRECT_WARNINGS would reach a node -- the fake node exits 7, so a mutant that drops a strip would be killed by
// the host leak, not by its row: `node --test --experimental-test-coverage` sets NODE_V8_COVERAGE; NODE would pick
// another node; editor vars are git's; BASH_ENV / ENV would be sourced by every bash the script starts; CDPATH makes
// `cd` print; SHELLOPTS / BASHOPTS / POSIXLY_CORRECT change every bash's options; BASH_FUNC_* are exported functions)
export const ENV = { ...process.env };
for (const k of ['NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'NODE', 'GIT_EDITOR',
    'EDITOR', 'VISUAL', 'BASH_ENV', 'ENV', 'TMPDIR', 'CDPATH', 'SHELLOPTS', 'BASHOPTS', 'POSIXLY_CORRECT']) delete ENV[k];
for (const k of Object.keys(ENV)) if (k.startsWith('BASH_FUNC_')) delete ENV[k];
// node's child_process re-adds NODE_V8_COVERAGE to a spawn env that lacks the KEY (coverage always propagates), so
// the delete alone is undone at every spawn; an own key holding undefined is never passed on: the child sees none
ENV.NODE_V8_COVERAGE = undefined;
export const SRC = readFileSync(SCRIPT, 'utf8');
export function count(src, from) { return src.split(from).length - 1; }

// The C self-test rows in print order: a prefix of each "ok <label>" that names exactly that one row.
export const ROW = [null,
    /*  1 */ "A1' records: 2",
    /*  2 */ 'A1 records: every',
    /*  3 */ 'A1 / A3',
    /*  4 */ 'A3 records: Scavenge',
    /*  5 */ "A3 / A1'",
    /*  6 */ 'A1 M2 records:',
    /*  7 */ "A1'' records: N1",
    /*  8 */ "A1'' records: N5",
    /*  9 */ "A1'' records: U1",
    /* 10 */ 'A3 records: x',
    /* 11 */ "A3' records: gcn",
    /* 12 */ "A3' records: no",
    /* 13 */ 'A13 records: a',
    /* 14 */ "A5' records: 5,000",
    /* 15 */ 'A14 gcn_cjs() is',
    /* 16 */ 'A2 e2e: diff',
    /* 17 */ "A2 / A2'",
    /* 18 */ "A2' e2e: --zero",
    /* 19 */ 'A2 M9 e2e:',
    /* 20 */ "A3' e2e: markers",
    /* 21 */ "A3' M14 e2e:",
    /* 22 */ 'A3 M8 e2e:',
    /* 23 */ 'A3 e2e: a Mark-Compact',
    /* 24 */ 'A3 e2e: driver',
    /* 25 */ 'A3 M10 e2e:',
    /* 26 */ 'A3 e2e: an',
    /* 27 */ "A3' e2e: gcn",
    /* 28 */ "A3' M17 e2e:",
    /* 29 */ 'A9 M20 e2e:',
    /* 30 */ 'A12(d) e2e: 667',
    /* 31 */ 'A3 e2e: a driver',
    /* 32 */ 'e2e: --zero --out',
    /* 33 */ 'A14(e) e2e: spawn',
    /* 34 */ 'A14(e) e2e: a',
    /* 35 */ 'e2e: NODE_OPTIONS set',
    /* 36 */ 'e2e: a failing',
    /* 37 */ 'A10 MD-31 e2e:',
    /* 38 */ "A1'' e2e: N1-N7",
    /* 39 */ 'A13 e2e: in',
    /* 40 */ 'A13 e2e: tee',
    /* 41 */ 'A13 e2e: a CR',
    /* 42 */ 'A13 e2e: the record',
    /* 43 */ 'A6 e2e: G',
    /* 44 */ 'A6 e2e: count 7',
    /* 45 */ 'A6 e2e: count 5',
    /* 46 */ 'A6 e2e: fd',
    /* 47 */ 'A14(b) e2e: 26',   // s1-delta rung 1: 16 HEAD bodies in the 2-field form + 10 new (was 'A14(b) e2e: 16')
    /* 48 */ 'e2e: a count',
    /* 49 */ 'A13 e2e: a torn',
    /* 50 */ 'A13 e2e: a driver-written',
    /* 51 */ 'A6 judge order e2e: X',
    /* 52 */ 'A6 judge order e2e: Mark-Compact',
    /* 53 */ 'A6 e2e: R=3',
    /* 54 */ 'e2e: fd 3',
    /* 55 */ 'A13 e2e: the temp',
    /* 56 */ 'A14(a) e2e: --out',
    /* 57 */ 'e2e: --out ../od1',
    /* 58 */ 'A13 e2e relative',
    /* 59 */ '-h: exit 2,',
    /* 60 */ 'refused before any spawn: --zero',
    /* 61 */ 'refused before any spawn: diff',
    /* 62 */ 'refused before any spawn: --runs 1',
    /* 63 */ 'refused before any spawn: --runs 21',
    /* 64 */ 'refused before any spawn: --v8-flags --trace_gc_verbose',
    /* 65 */ 'refused before any spawn: --v8-flags --max-semi-space-size=4',
    /* 66 */ 'refused before any spawn: --v8-flags --predictable-gc-schedule',
    /* 67 */ 'refused before any spawn: --v8-flags --predictable_gc_schedule',
    /* 68 */ 'refused before any spawn: a non-flag',
    /* 69 */ 'refused before any spawn: unknown',
    /* 70 */ 'refused before any spawn: a newline',
    /* 71 */ 'A14(d) refused before',
    /* 72 */ 'A5 retention: 3',
    /* 73 */ 'MD-33 refused before',
    /* 74 */ 'MD-39 refused before',
    /* 75 */ 'MD-42 refused before',
    /* 76 */ 'MD-44 refused before',
    /* 77 */ 'MD-50 refused after',
    /* 78 */ 'MD-50 accepted:',
    /* 79 */ 'Q-ENV e2e:',
    /* 80 */ 'R6 refused before',
    /* 81 */ 'PRETEN refused before',
    /* 82 */ 'R26 refused before',
    /* 83 */ 'R8 e2e:',
    /* 84 */ 'Q-ADZ-NC NONZERO e2e:',
    /* 85 */ 'Q-ADZ-NC null control e2e:',
    /* 86 */ 'IL1 records:',
    /* 87 */ 'IL2 records:',
    /* 88 */ 'IL3 records:',
    /* 89 */ 'IL4 records:',
    /* 90 */ 'IL5 records:',
    // s1-delta rung 2 (PLAN-s1-delta TASK 4, ASSERTIONS A1-A3): S1-1..S1-16 ('S1-1 ' alone would also prefix S1-10..16)
    /* 91 */ 'S1-1 records',
    /* 92 */ 'S1-2 records',
    /* 93 */ 'S1-3 A1',
    /* 94 */ 'S1-4 A1',
    /* 95 */ 'S1-5 A2',
    /* 96 */ 'S1-6 A2',
    /* 97 */ 'S1-7 A2',
    /* 98 */ 'S1-8 A2',
    /* 99 */ 'S1-9 A2',
    /* 100 */ 'S1-10 A3',
    /* 101 */ 'S1-11 A3',
    /* 102 */ 'S1-12 A3',
    /* 103 */ 'S1-13 D4',
    /* 104 */ 'S1-14 e2e',
    /* 105 */ 'S1-15 e2e',
    /* 106 */ 'S1-16 e2e',
    // l3-g1 (PLAN-l3-v3 Part B G1, ADDENDA A8-A11): --ablate
    /* 107 */ 'AB1 DIFF',
    /* 108 */ 'AB2 SAME',
    /* 109 */ 'AB3 NO-VERDICT',
    /* 110 */ 'AB4 --ablate',
    /* 111 */ 'AB5 --ablate',
    /* 112 */ 'AB6 --ablate',
    // d8-g1 G1a (PLAN-l11-g1a-v2 T6): --d8
    /* 113 */ 'D8-X --d8',
    /* 114 */ 'D8-OPT --d',
    /* 115 */ 'D8-RES --d8',
    /* 116 */ 'D8-CFG v8_build_config.json',
    /* 117 */ 'D8-ID the identity',
    /* 118 */ 'D8-HELP the',
    /* 119 */ 'D8-ARM --v8-flags',
    /* 120 */ 'D8-NODE --d8',
    /* 121 */ 'D8-PCID pcid_js()',
    // d8-g1 G1b: the fence, the records C and W, the measured d8 run and its verdict
    /* 122 */ 'F14 fence_js()',
    /* 123 */ 'RD1 records',
    /* 124 */ 'RD2 records',
    /* 125 */ 'RD3 records',
    /* 126 */ 'RD4 records',
    /* 127 */ 'RD5 records',
    /* 128 */ 'RD6 records',
    /* 129 */ 'RD7 records',
    /* 130 */ 'RD8 records',
    /* 131 */ 'RD9 records',
    /* 132 */ 'RD10 records',
    /* 133 */ 'RE1 --d8',
    /* 134 */ 'RE2 --d8',
    /* 135 */ 'RE3 --d8',
    /* 136 */ 'RE4 --d8',
    /* 137 */ 'RE5 --d8',
    /* 138 */ 'RE6 --d8',
    /* 139 */ 'RE7 --d8',
    /* 140 */ 'RE8 --d8',
    /* 141 */ 'RE9 --d8',
    /* 142 */ 'RE10 --d8',
    /* 143 */ 'RE11 --d8',
    /* 144 */ 'RE12 --d8',
    /* 145 */ 'RE13 --d8',
    /* 146 */ 'RE14 --d8',
];

export function okLines(out) { return out.split('\n').filter((l) => l.startsWith('ok ')); }

// A copy of the script in DIR, with exact-once edits (each anchor must match exactly once, else the row is invalid).
export function variant(dir, name, edits) {
    let src = SRC;
    for (const [from, to] of edits) {
        const n = count(src, from);
        assert.equal(n, 1, `mutant ${name}: anchor must match exactly once, matched ${n}`);
        src = src.replace(from, () => to);
    }
    const p = join(dir, `${name.replace(/[^A-Za-z0-9]/g, '_')}.sh`);
    writeFileSync(p, src);
    chmodSync(p, 0o755);
    return p;
}

// --- the self-test runner: async, PAR at a time; TMPDIR = a private empty dir whose entries are returned as `left` ---
let active = 0;
const waiting = [];
let PAR = 1;   // self-tests in flight at once: each file sets its own
export function selfTestsAtOnce(n) { PAR = n; }
function gate() { return new Promise((res) => { const go = () => { active++; res(); }; if (active < PAR) go(); else waiting.push(go); }); }
function release() { active--; const w = waiting.shift(); if (w) w(); }
export function runSelfTest(path, tmp, extra = {}) {
    return new Promise((res) => {
        const c = spawn('bash', [path, '--self-test'], { env: { ...ENV, TMPDIR: tmp, ...extra } });
        let out = ''; let err = '';
        // SIGTERM, not SIGKILL: the self-test's EXIT trap then removes its own mktemp dir
        // 3600000 (was 630000): under the NUL shim the 146 rows need more than 630 s on the macOS CI legs (LEDGER #290)
        const h = armCap(c, 3600000, 'SIGTERM');
        c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; });
        // a spawn error (ENOENT, EAGAIN, ...) is kept, not thrown: 'close' still fires, h.clear() runs and the caller's
        // noTimeout reports "<what> spawn error <code>" by name (deopt-diff-boundary.test.mjs's selfTestRun idiom)
        let se = null;
        c.on('error', (e) => { se = e; });
        c.on('close', (status, signal) => {
            h.clear();
            res({ status, signal, stdout: out, stderr: err, left: readdirSync(tmp), timedOut: h.timedOut, cap: h.cap, error: se, what: `allocation-diff --self-test (${basename(path)})` });
        });
    });
}
// the temp dir is made inside the gate, so an interrupted run leaves at most PAR dirs. edits = null: the script itself.
// shim = true: a PATH-first logging mktemp (every path it creates, one per line, in dir/mk.paths); every logged path that
// still exists after the run is removed (exactly those: no other /tmp entry is read or touched) and the ones outside dir
// are returned as `leaked`, all logged paths as `logged`.
function realMktemp() {
    const real = spawnSync('bash', ['-c', 'command -v mktemp'], { encoding: 'utf8', env: ENV }).stdout.trim();
    assert.ok(real.startsWith('/') && !real.includes("'"), `mktemp not found: "${real}"`);
    return real;
}
export function launch(name, edits, shim = false, nulDir = null) {
    return (async () => {
        await gate();
        const dir = mkdtempSync(join(tmpdir(), 'ad-m-'));
        let failed = false;
        try {
            const tmp = join(dir, 'tmp'); mkdirSync(tmp);
            const p = edits ? variant(dir, name, edits) : SCRIPT;
            let extra = nulDir ? { PATH: nulDir + ':' + ENV.PATH } : {}; let pl = null;
            if (shim) {
                assert.ok(!dir.includes("'"), dir);
                const sd = join(dir, 'shim'); mkdirSync(sd); pl = join(dir, 'mk.paths'); writeFileSync(pl, '');
                writeFileSync(join(sd, 'mktemp'), ['#!/bin/bash', `o=$('${realMktemp()}' "$@") || exit $?`,
                    `printf '%s\\n' "$o" >>'${pl}'`, `printf '%s\\n' "$o"`, ''].join('\n'));
                chmodSync(join(sd, 'mktemp'), 0o755);
                extra = { PATH: sd + ':' + (extra.PATH || ENV.PATH) };
            }
            const r = await runSelfTest(p, tmp, extra);
            r.dir = dir;
            // a run its cap killed (or a spawn error) rejects BY NAME here, before any caller reads its status: in a
            // finally, so a throw from the shim cleanup cannot replace the named error (it surfaces only when noTimeout passes)
            try {
                if (pl) {
                    r.logged = readFileSync(pl, 'utf8').split('\n').filter(Boolean);
                    r.leaked = r.logged.filter((q) => existsSync(q) && relative(dir, q).startsWith('..'));
                    for (const q of r.logged) if (q.startsWith('/')) rmSync(q, { recursive: true, force: true });
                }
            } finally { noTimeout(r); }
            return r;
        } catch (e) { failed = true; throw e; } finally {
            // the dir removal never masks the body's error (named or not); it throws only after a clean body.
            // release() runs either way, so a failed removal cannot leak a PAR slot and stall the queued launches
            try { rmSync(dir, { recursive: true, force: true }); } catch (e) { if (!failed) throw e; } finally { release(); }
        }
    })();
}
export function lazy(f) { let p = null; return () => { if (!p) { p = f(); p.catch(() => {}); } return p; }; }

export function assertGreen(r) {
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const m = /^self-test: (\d+) check\(s\) ok$/m.exec(r.stdout);
    assert.ok(m, `no "self-test: <n> check(s) ok" line\n${r.stdout}`);
    assert.equal(Number(m[1]), C, `the self-test counted ${m[1]} checks, want exactly ${C}`);
    assert.doesNotMatch(r.stdout, /^FAIL /m);
    assert.equal(okLines(r.stdout).length, C);
    assert.equal(r.stdout.split('\n').filter((l) => l.startsWith('self-test: ')).length, 1);
    assert.equal(r.stderr, '');
}
// Y7: the self-test's own mktemp dir (TMPDIR/allocation-diff-st.XXXXXX) is gone after it exits
export function assertClean(r) { assert.deepEqual(r.left, [], `left in TMPDIR: ${r.left.join(' ')}`); }

// what row N printed instead of its expectation: the text between `FAIL <label>: ` and its `  want: ` line ('' = row not red)
function gotOf(r, n) {
    const m = r.stdout.split(/^(?=(?:ok|FAIL) )/m).find((b) => b.startsWith('FAIL ' + ROW[n]));
    return m ? m.split('\n  want: ')[0] : '';
}
// red = exit 1, the FAILED summary, every designed row among the FAIL lines (by label prefix)
function assertKilled(name, r, rows) {
    assert.equal(r.status, 1, `mutant ${name} survived: ${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /^self-test: \d+ check\(s\) FAILED$/m);
    const fl = r.stdout.split('\n').filter((l) => l.startsWith('FAIL '));
    for (const n of rows) {
        assert.ok(fl.some((l) => l.startsWith('FAIL ' + ROW[n])), `mutant ${name}: expected row ${n} "${ROW[n]}" to FAIL\n${fl.join('\n')}`);
    }
}
// the reasons of a mutant: none, one pair [row, regex], or a list of such pairs
export function reasonsOf(why) { return !why ? [] : Array.isArray(why[0]) ? why : [why]; }
// the kill of a mutant: assertKilled; with `exact` no other row is red and TMPDIR is empty; every pair of `why` = that
// row FAILs with that text (a build that is red for another cause, e.g. a shell error, is no kill)
export function judgeKill(name, r, rows, exact, why) {
    assertKilled(name, r, rows);
    if (exact) {
        const fl = r.stdout.split('\n').filter((l) => l.startsWith('FAIL '));
        assert.equal(fl.length, rows.length, `mutant ${name}: red on rows other than ${rows.join(',')}\n${fl.join('\n')}`);
        assertClean(r);   // PLAN-GA ASSERTION 4: the mutant's self-test temp dir is gone too
    }
    for (const [n, re] of reasonsOf(why)) assert.match(gotOf(r, n), re, `mutant ${name}: row ${n} is red for another reason`);
}
// the revert check: the unmutated run r fails the same kill assertion
export function judgeRevert(name, r, rows) {
    assert.throws(() => assertKilled(name, r, rows), assert.AssertionError, `mutant ${name}: the kill assertion passes with no mutation`);
}
