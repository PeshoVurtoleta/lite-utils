// test/allocation-diff.test.mjs -- ../allocation-diff.sh: --self-test (canned --trace-gc text + its own fake node),
// mutants, exit wiring (Y6), the self-test's temp-dir removal (Y7), -h, and the -h refusal claims no self-test row gates.
// ORACLE: .handoff/PLAN-phase4-g1.md TASK 6 + the addenda that add mutants (M11-M13 A6, M14-M17, M18-M20, "M10 in B3 = a
// 4-stage tr no-op"), the B2 mutant table (.handoff/evidence/p4g1/b2/mutants.py: anchors, descriptions and designed rows
// copied verbatim, rows mapped from its label prefixes) and the B2 reviews (evidence/p4g1/b2-review/REVIEW.txt: the
// ungated -h claims, Y6, Y7), never what the script printed. TIER: DETERMINISTIC (no V8 spawn but the A1 live row, which reads only the grammar text: the self-test feeds canned
// text and its own fake node; the refusal rows below run this file's OWN logging fake node and mktemp shim).
// Mutants: each is ONE exact-once edit (an anchor that matches 0 or > 1 times fails the row) on a temp copy of the built
// root script; it must exit 1 with the FAILED summary and FAIL every designed row (found by label prefix, so a mutant
// that breaks only some other row is not a kill). Each revert row reruns the kill assertion on the UNMUTATED copy and
// requires it to throw. Every mutant self-test runs with TMPDIR = its own private dir, removed afterwards.
// MD-33 (PLAN A15 / A16): an unreadable --out DIR/raw (0300 / 0000 / 0600, a symlink to a 0300 dir) is refused before any
// spawn; the B2h mutant (that guard line removed from the root script) must turn the 0300 row red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, chmodSync, mkdirSync, rmSync, readdirSync, existsSync, symlinkSync, openSync, closeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, relative, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { probeAwk, buildNulCutAwk, nulTmpDir } from './nul-awk.mjs';
import { capSync, armCap, noTimeout } from './spawn-cap.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'allocation-diff.sh');
const C = 112;  // 112 since l3-g1 added checks 107-112 AB1-AB6 (--ablate, PLAN-l3-v3 G1; src 0e42d4bf / root 404f2728). 106
                // since s1-delta rung 2 added checks 91-106 S1-1..S1-16 (PLAN-s1-delta TASK 4; src 77ce6ca1 / root
                // 1ed70f8d). 90 since b123 added checks 86-90 IL1-IL5 (Q-B123-GCSET). Self-test ok lines at b100 GA-B1a (src 54d474c1 / root 4831c3ac, sha256; 76 at B2a 00ab0dac / 8e795263,
                // 78 since G5 B1 added checks 77 / 78, 79 since b43 G-ENV added check 79 Q-ENV, 83 since b63 g3 B1 added
                // checks 80-83 R6 / PRETEN / R26 / R8, 85 since b100 GA-B1a added checks 84 / 85 Q-ADZ-NC); a new check
                // moves this literal
const PAR = 6;  // mutant self-tests in flight at once
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const ROOTUSER = typeof process.getuid === 'function' && process.getuid() === 0;
// the host environment never reaches the script (NODE_OPTIONS / NODE_V8_COVERAGE / NODE_COMPILE_CACHE /
// NODE_REDIRECT_WARNINGS would reach a node -- the fake node exits 7, so a mutant that drops a strip would be killed by
// the host leak, not by its row: `node --test --experimental-test-coverage` sets NODE_V8_COVERAGE; NODE would pick
// another node; editor vars are git's; BASH_ENV / ENV would be sourced by every bash the script starts; CDPATH makes
// `cd` print; SHELLOPTS / BASHOPTS / POSIXLY_CORRECT change every bash's options; BASH_FUNC_* are exported functions)
const ENV = { ...process.env };
for (const k of ['NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'NODE', 'GIT_EDITOR',
    'EDITOR', 'VISUAL', 'BASH_ENV', 'ENV', 'TMPDIR', 'CDPATH', 'SHELLOPTS', 'BASHOPTS', 'POSIXLY_CORRECT']) delete ENV[k];
for (const k of Object.keys(ENV)) if (k.startsWith('BASH_FUNC_')) delete ENV[k];
// node's child_process re-adds NODE_V8_COVERAGE to a spawn env that lacks the KEY (coverage always propagates), so
// the delete alone is undone at every spawn; an own key holding undefined is never passed on: the child sees none
ENV.NODE_V8_COVERAGE = undefined;
// b37 ruling "NUL mutants": gawk / mawk (Linux) keep a NUL inside a record, so the tr '\000' '?' defense is unobservable
// there and M10 survives. NUL_MUTANTS (and their revert checks) run with the BSD-NUL shim first on PATH when the probe
// says the host awk is NUL-clean; on a truncating host (macOS) they run as before. The shim is built on every host: the
// control row runs the UNMUTATED self-test under it (test/nul-awk.mjs; its full pin rows are in deopt-diff.test.mjs).
const NUL_MUTANTS = new Set(['M10']);
const NUL = skip ? null : probeAwk(ENV);
// b39 NL: nulTmpDir removes it on exit AND on SIGINT / SIGTERM (then re-raises), so a killed run leaks no ad-nul-* dir
const NULDIR = skip ? null : nulTmpDir('ad-nul-');
const NULSHIM = skip ? null : buildNulCutAwk(NULDIR, ENV);
const nulFor = (name) => (NUL && NUL.nulClean && NUL_MUTANTS.has(name) ? NULSHIM.dir : null);
const SRC = readFileSync(SCRIPT, 'utf8');
function count(src, from) { return src.split(from).length - 1; }
// the MD-33 guard (B2h; root 8e795263 :845 / src 00ab0dac :775), one whole line: the B2h mutant deletes exactly it
const RAWGUARD = '  [[ ! -e "$OUT/raw" || ( -r "$OUT/raw" && -x "$OUT/raw" ) ]] || die "--out: $OUT/raw is not readable"\n';
// MD-50 / MD-56 (PLAN-md46 G5): the --version probe line, the v8fl_check call right after it, and the first disk write
// (gcn.cjs into the temp dir); whole lines, the V1-V3 mutants' anchors
const VERLINE = 'GOT_VER=$(env -u NODE_OPTIONS "$NODE_BIN" --version 2>/dev/null) || die "cannot run $NODE_BIN --version"\n';
const V8CALL = 'v8fl_check "$NODE_BIN"\n';
const GCNLINE = 'gcn_cjs >"$T/gcn.cjs" || die "cannot write $T/gcn.cjs"\n';
// Q-ENV (PLAN-b42-genv TASK 5, b43): the one top line that unsets the 4 node env vars before the prologue; with it in place
// a per-spawn `env -u NODE_OPTIONS` belt is redundant, so a mutant that drops a belt also deletes this line (E5)
const ENVTOP = 'unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS   # Q-ENV: no node spawn sees one\n';
// b63 lane g3 (G3 audit R6 / R8 / R20 / R26 + Q-RL-PRETEN): whole lines of the root, the M-* mutants' anchors.
// PRETEN_PIN = TRACE_FLAGS with the pretenuring pin; WORKER_LINE = the R20 main-thread line of the guard preload
const PRETEN_PIN = 'TRACE_FLAGS=(--trace-gc --min-semi-space-size=1 --max-semi-space-size=1 --no-concurrent-recompilation --no-allocation-site-pretenuring)\n';
const PRETEN_ARM = '    *allocation-site-pretenuring*)\n';
const R6_ARM = '    *stress-concurrent-inlining*)\n';
const R26_LINE = '[[ "$NODE_BIN" != *=* ]] || die "node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): $NODE_BIN"\n';
const R8_Y = "ycount() { printf '%s\\n' \"$1\" | awk '/^Y /{n++} END{print n+0}'; }\n";
const R8_O = "o=$(printf '%s\\n' \"$1\" | awk '/^O /{n++} END{print n+0}')\n";
const WORKER_LINE = "if (!require('worker_threads').isMainThread) return;\n";
const M_PRETEN_PIN = [[PRETEN_PIN, PRETEN_PIN.replace(' --no-allocation-site-pretenuring)', ')')]];
const M_R8 = [[R8_Y, "ycount() { printf '%s\\n' \"$1\" | grep -c '^Y ' || true; }\n"]];
const M_WORKER = [[WORKER_LINE, '']];

// The C self-test rows in print order: a prefix of each "ok <label>" that names exactly that one row.
const ROW = [null,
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
];
// b123 Q-B123-GCSET (a): the GC_AWK ` (interleaved)` drop line (the M-il-* / IL_TEETH anchor)
const IL_LINE = '  if (k == k0) { kb = k; if (sub(/ \\(interleaved\\)$/, "", kb) && (kb == "Scavenge" || kb == "Minor Mark-Sweep")) k = kb }\n';

function okLines(out) { return out.split('\n').filter((l) => l.startsWith('ok ')); }
function rowLines(out) { return out.split('\n').filter((l) => l.startsWith('ok ') || l.startsWith('FAIL ')); }

// A copy of the script in DIR, with exact-once edits (each anchor must match exactly once, else the row is invalid).
function variant(dir, name, edits) {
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
function gate() { return new Promise((res) => { const go = () => { active++; res(); }; if (active < PAR) go(); else waiting.push(go); }); }
function release() { active--; const w = waiting.shift(); if (w) w(); }
function runSelfTest(path, tmp, extra = {}) {
    return new Promise((res) => {
        const c = spawn('bash', [path, '--self-test'], { env: { ...ENV, TMPDIR: tmp, ...extra } });
        let out = ''; let err = '';
        // SIGTERM, not SIGKILL: the self-test's EXIT trap then removes its own mktemp dir
        const h = armCap(c, 630000, 'SIGTERM');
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
function launch(name, edits, shim = false, nulDir = null) {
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
function lazy(f) { let p = null; return () => { if (!p) { p = f(); p.catch(() => {}); } return p; }; }

// --- row 1: the in-repo script; row 2: an unmodified copy outside the repo (os.tmpdir), the mutants' baseline ---
const root = lazy(() => launch('root', null));
const base = lazy(() => launch('baseline', [['#!/usr/bin/env bash\n', '#!/usr/bin/env bash\n']]));
// the unmutated copy under the NUL shim: the control row, and the revert baseline of NUL_MUTANTS on a NUL-clean host
const nbase = lazy(() => launch('baseline-nul', [['#!/usr/bin/env bash\n', '#!/usr/bin/env bash\n']], false, NULSHIM.dir));
function assertGreen(r) {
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
function assertClean(r) { assert.deepEqual(r.left, [], `left in TMPDIR: ${r.left.join(' ')}`); }

test(`allocation-diff --self-test: exactly ${C} checks (the parsed summary count and the ok lines), 0 FAIL, exit 0`, { skip }, async () => {
    assertGreen(await root());
});

test('allocation-diff --self-test: an unmodified copy outside the repo (os.tmpdir) passes, the same ok labels in the same order', { skip }, async () => {
    const r = await base();
    assertGreen(r);
    assert.ok(relative(dirname(SCRIPT), r.dir).startsWith('..'), `the copy ${r.dir} is inside the repo`);
    assert.deepEqual(okLines(r.stdout), okLines((await root()).stdout));
});

test('allocation-diff --self-test: the ROW table names each printed row in order, each prefix exactly one row', { skip }, async () => {
    const rows = rowLines((await base()).stdout);
    assert.equal(rows.length, C);
    assert.equal(ROW.length, C + 1);
    for (let i = 1; i <= C; i++) {
        assert.ok(rows[i - 1].startsWith('ok ' + ROW[i]), `row ${i} is "${rows[i - 1]}", want prefix "${ROW[i]}"`);
        assert.equal(rows.filter((l) => l.startsWith('ok ' + ROW[i])).length, 1, `prefix "${ROW[i]}" must match exactly one row`);
    }
});

// --- mutants: [id, designed rows, description, exact-once edits] ---
// B2 table (mutants.py, 72 rows): anchors / rows / descriptions verbatim (json-escaped); its "M10 tr removed" (a
// 3-stage pipeline: every e2e row dies on the PIPESTATUS read) is M10b here, M10 is the plan's 4-stage tr no-op. G6 / G7
// are built from the three judge loops exactly as mutants.py builds them (P0 = the p loop, C0 = the count loop, O0 = the
// O loop).
const P0 = "  for ((i = 0; i < n; i++)); do\n    if [[ ${jp[$i]} == 0 ]]; then JWHY=\"no GC line between @@LITE-MARK end and the tool's exit fence in run $((i + 1))\"; return 0; fi\n  done\n";
// C0 re-anchored by s1-delta B3: the count loop with rung 2's D4 arm (delta / a / NV, the JNOTE accept) inside g < c
const C0 = "  for ((i = 0; i < n; i++)); do\n    c=${JCNT[$i]:-}\n    if [[ -z \"$c\" ]]; then JWHY=\"no guard count in run $((i + 1))\"; return 0; fi\n    g=$((10#${jg[$i]})); c=$((10#$c))\n    if ((g < c)); then\n      d=$((c - g)); w=lines; [[ $d != 1 ]] || w=line\n" +
    "      # D4: delta NV -> a tie, refused; d <= delta and d <= a -> the first d lines after gcn count toward this match only\n" +
    "      # (never Y / O, p or the null control); else delta 0 -> the text as before, delta >= 1 -> it names delta and a\n" +
    "      t=${JDLT[$i]:-}\n" +
    "      if [[ $t == NV ]]; then JWHY=\"trace lost $d GC $w in run $((i + 1)) (guard count $c, trace $g, window match a tie)\"; return 0; fi\n" +
    "      t=$((10#$t)); f=$((10#${ja[$i]}))\n" +
    "      if ((d <= t && d <= f)); then\n" +
    "        JNOTE=\"${JNOTE}run $((i + 1)) guard count $c = trace $g + $d GC $w after the exit fence (window $t)\"$'\\n'; continue\n" +
    "      fi\n" +
    "      if ((t == 0)); then JWHY=\"trace lost $d GC $w in run $((i + 1)) (guard count $c, trace $g)\"; return 0; fi\n" +
    "      JWHY=\"trace lost $d GC $w in run $((i + 1)) (guard count $c, trace $g, window $t, after the fence $f)\"; return 0\n" +
    "    fi\n    if ((g > c)); then\n      d=$((g - c)); w=lines; [[ $d != 1 ]] || w=line\n      JWHY=\"$d GC $w in run $((i + 1)) the guard did not count (guard count $c, trace $g)\"; return 0\n    fi\n  done\n";
// s1-delta rung 2 (D3): the GC_AWK after-gcn rule now skips GC-prefixed lines (they reach the grammar and `a`); the BEGIN
// line inits a. M17 / W2 / W4 re-anchored on them (same defect, new text)
const ST3_LINE = "st == 3 && !/^\\[[0-9]+:0x/ { if ($0 == \"@@LITE-MARK gcn\") x(\"@@LITE-MARK gcn given twice\"); next }";
const BEGIN_LINE = "BEGIN { st = 0; ss = 0; se = 0; g = 0; p = 0; a = 0 }";
const O0 = "  for ((i = 0; i < n; i++)); do\n    o=$(printf '%s\\n' \"${JREC[$i]}\" | awk '!f && /^O /{ print substr($0, 3); f = 1 }')\n    if [[ -n \"$o\" ]]; then JWHY=\"old-generation GC in the window in run $((i + 1)) ($o)\"; return 0; fi\n  done\n";
// b100 Q-ADZ-NC (PLAN-GA TASK 4): judge()'s --zero class loop (young 0 vs young >= 1 of run k vs run 1, right after the
// O loop), the multiset loop's --zero bypass (JEQ = 0, no NO-VERDICT) and the two NONZERO lines: the M-znc-* / M-zline-* /
// M-order* / M-jeq-* anchors. ZL_IF = the class test line up to its JWHY.
const ZL_WHY = 'JWHY="null control: run $((i + 1)) differs from run 1 (--zero: run 1 young $a | run $((i + 1)) young $yk)"';
const ZL_IF = '      if (((a == 0) != (yk == 0))); then ';
const ZL = '  if [[ $ZERO == 1 ]]; then\n    local a yk\n    a=$(ycount "${JREC[0]}")\n    for ((i = 1; i < n; i++)); do\n' +
    '      yk=$(ycount "${JREC[$i]}")\n' + ZL_IF + ZL_WHY + '; return 0; fi\n    done\n  fi\n';
const ZMS_LINE = '      if [[ $ZERO == 1 ]]; then JEQ=0; continue; fi\n';
const ZN_OLD = '        VERDICT=NONZERO; say "  NONZERO -- $Y young GC(s) in the window (every run equal to run 1)"\n';
const ZN_NEW = '        VERDICT=NONZERO; say "  NONZERO -- young GC(s) in the window in every run (young per run $YL0)"\n';
const M_ORDER_O = [[O0 + ZL, ZL + O0]];
const B2 = [
    ["M1", [1, 14], "window ignored",
        [["  if (st == 1) {\n    if (yg)",
          "  if (1) {\n    if (yg)"]]],
    ["M2", [6], "started accepted",
        [["$0 == \"@@LITE-MARK start\" {",
          "index($0, \"@@LITE-MARK start\") == 1 {"]]],
    ["M3", [3], "Mark-Compact young",
        [["yg = (k == \"Scavenge\" || k == \"Minor Mark-Sweep\")",
          "yg = (k == \"Scavenge\" || k == \"Minor Mark-Sweep\" || k == \"Mark-Compact\")"]]],
    ["M4", [2], "ms kept in the Y record",
        [["    if (yg) print \"Y \" k\n",
          "    if (yg) print \"Y \" k \" \" $2\n"]]],
    ["M5", [16, 30], "sort -u verdict multiset (multiset() lives in lib/common.sh: the src-side y_ms is mutated)",
        [["y_ms() { printf '%s\\n' \"$1\" | awk '/^Y /{ print \"*\\t\" substr($0, 3) }' | multiset; }",
          "y_ms() { printf '%s\\n' \"$1\" | awk '/^Y /{ print \"*\\t\" substr($0, 3) }' | sort -u | multiset; }"]]],
    ["M6", [17], "SAME test inverted",
        [["if [[ \"$MSB\" == \"$MSA\" ]]; then",
          "if [[ \"$MSB\" != \"$MSA\" ]]; then"]]],
    ["M7", [20], "p guard removed",
        [["if [[ ${jp[$i]} == 0 ]]",
          "if [[ ${jp[$i]} == none ]]"]]],
    ["M8", [22], "null control skipped",
        [["for ((i = 1; i < n; i++)); do\n    nk=",
          "for ((i = n; i < n; i++)); do\n    nk="]]],
    ["M9", [19], "--zero tests > 1",
        [["if [[ $Y -eq 0 ]]",
          "if [[ $Y -le 1 ]]"]]],
    ["M9b", [18], "--zero tests == 1",
        [["if [[ $Y -eq 0 ]]",
          "if [[ $Y -eq 1 ]]"]]],
    ["M10b", [25], "tr removed",
        [["| tr '\\000' '?' | awk \"$GC_AWK\"",
          "| awk \"$GC_AWK\""]]],
    ["M12", [4], "(during sweeping) fold removed",
        [[" sub(/ \\(during sweeping\\)$/, \"\", k)",
          ""]]],
    ["M13", [5], "old list as prefix",
        [["od = (k == \"Mark-Compact\" ||",
          "od = (k ~ /^Mark-Compact/ ||"]]],
    ["M14", [21], "p check reads g",
        [["jp[$i]=${BASH_REMATCH[2]}",
          "jp[$i]=${BASH_REMATCH[1]}"]]],
    ["M15", [5], "kind by substring",
        [["yg = (k == \"Scavenge\" || k == \"Minor Mark-Sweep\")",
          "yg = (index(k, \"Scavenge\") > 0 || index(k, \"Minor Mark-Sweep\") > 0)"]]],
    ["M16", [7], "ERE $ dropped",
        [["; (GC in old space requested)?$/) {",
          "; (GC in old space requested)?/) {"]]],
    ["M17", [1, 28], "lines after gcn counted",
        [[ST3_LINE,
          "st == 3 && /^\\[[0-9]+:0x/ { g++; p++; next }\n" + ST3_LINE]]],
    ["M18", [9], "collector group widened",
        [["; (GC in old space requested)?$/) {",
          "; ([A-Za-z][A-Za-z ]*)?$/) {"]]],
    ["M19", [8, 38], "pairing removed",
        [["if ((yg && $0 !~ /; $/) ||",
          "if (0 && (yg && $0 !~ /; $/) ||"]]],
    ["M20", [29], "null control run 2 only",
        [["for ((i = 1; i < n; i++)); do\n    nk=",
          "for ((i = 1; i < 2 && i < n; i++)); do\n    nk="]]],
    ["W1", [10], "not-at-line-start rule removed",
        [["st == 1 && /\\[[0-9]+:0x/ {",
          "0 && /\\[[0-9]+:0x/ {"]]],
    ["W2", [11, 50], "gcn twice not flagged",
        [[ST3_LINE,
          "st == 3 && !/^\\[[0-9]+:0x/ { next }"]]],
    ["W3", [12], "no-start X dropped",
        [["if (!ss) x(\"no @@LITE-MARK start\"); else",
          "if (0) x(\"no @@LITE-MARK start\"); else"]]],
    ["W4", [13, 41], "CR stripped before matching",
        [[BEGIN_LINE,
          BEGIN_LINE + "\n{ sub(/\\r$/, \"\") }"]]],
    ["W5", [27], "gcn-missing X only before end",
        [["  if (st < 3) {\n",
          "  if (st < 2) {\n"]]],
    ["S1", [15], "gcn.cjs text off by one byte",
        [["i < 131072; i++)",
          "i < 131071; i++)"]]],
    ["J1", [23], "O check removed",
        [["awk '!f && /^O /{ print substr($0, 3); f = 1 }'",
          "awk '!f && /^Q /{ print substr($0, 3); f = 1 }'"]]],
    ["J2", [24], "driver exit not checked",
        [["    *) JWHY=\"driver exited ${JRC[$i]} in run $((i + 1))\"; return 0 ;;",
          "    *) ;;"]]],
    ["J3", [26, 40], "driver exit named before awk",
        [["if [[ $a != 0 ]]; then RUN_RC=\"awk $a\"; elif",
          "if [[ $n != 0 ]]; then RUN_RC=$n; elif [[ $a != 0 ]]; then RUN_RC=\"awk $a\"; elif"]]],
    ["J4", [40], "tee named before tr",
        [["elif [[ $r != 0 ]]; then RUN_RC=\"tr $r\"; elif [[ $t != 0 ]]; then RUN_RC=\"tee $t\";",
          "elif [[ $t != 0 ]]; then RUN_RC=\"tee $t\"; elif [[ $r != 0 ]]; then RUN_RC=\"tr $r\";"]]],
    ["J5", [42], "no-G check removed",
        [["if [[ ! \"$last\" =~ $G_RE ]]; then JWHY=\"unparseable --trace-gc output in run $((i + 1)): no G record\"; return 0; fi",
          "[[ \"$last\" =~ $G_RE ]] || true"]]],
    ["K1", [39], "driver exit checked in run 1 only",
        [["  for ((i = 0; i < n; i++)); do\n    case \"${JRC[$i]}\" in",
          "  for ((i = 0; i < 1; i++)); do\n    case \"${JRC[$i]}\" in"]]],
    ["K2", [39], "p checked in run 1 only",
        [["  for ((i = 0; i < n; i++)); do\n    if [[ ${jp[$i]} == 0 ]]",
          "  for ((i = 0; i < 1; i++)); do\n    if [[ ${jp[$i]} == 0 ]]"]]],
    ["K3", [39], "X checked in run 1 only",
        [["if [[ -n \"$x\" ]]; then JWHY=\"unparseable",
          "if [[ -n \"$x\" && $i == 0 ]]; then JWHY=\"unparseable"]]],
    // b71 G-SIG-2: the run is `( cd "$1" && exec env .. 3>"$5" ) >"$T/run.out" <&0 &` (E1 / E4 / E5 / R1 re-anchored)
    ["E1", [31], "stderr merged into stdout",
        [["\"./$2\" 2>\"$4\" 3>\"$5\" )",
          "\"./$2\" 2>&1 3>\"$5\" )"]]],
    ["E2", [32], "--zero side named before",
        [["  SIDES=(driver)\n",
          "  SIDES=(before)\n"]]],
    ["E3", [33], "trace flags before v8 extra",
        [["\"$NODE_BIN\" ${V8_EXTRA[@]+\"${V8_EXTRA[@]}\"} \"${TRACE_FLAGS[@]}\" \\\n",
          "\"$NODE_BIN\" \"${TRACE_FLAGS[@]}\" ${V8_EXTRA[@]+\"${V8_EXTRA[@]}\"} \\\n"]]],
    ["E4", [33, 34], "driver passed bare (no ./)",
        [["\"./$2\" 2>\"$4\" 3>\"$5\" )",
          "\"$2\" 2>\"$4\" 3>\"$5\" )"]]],
    // E5 (b43 G-ENV): the Q-ENV top line deleted too, else that unset strips NODE_OPTIONS first and E5 is EQUIVALENT
    ["E5", [35], "NODE_OPTIONS kept in the runs",
        [["( cd \"$1\" && exec env -u NODE_OPTIONS \"$NODE_BIN\"",
          "( cd \"$1\" && exec env \"$NODE_BIN\""],
         [ENVTOP, ""]]],
    ["E6", [36], "failing --version ignored",
        [["2>/dev/null) || die \"cannot run $NODE_BIN --version\"",
          "2>/dev/null) || true"]]],
    ["E7", [37], "default --runs 3 (MD-31 reverted)",
        [["ZERO=0; RUNS=5;",
          "ZERO=0; RUNS=3;"]]],
    ["G1", [46], "missing count read as 0",
        [["c=${JCNT[$i]:-}",
          "c=${JCNT[$i]:-0}"]]],
    ["G2", [44, 49], "g < count branch removed",
        [["if ((g < c)); then",
          "if ((0)); then"]]],
    ["G3", [45], "g > count branch removed",
        [["if ((g > c)); then",
          "if ((0)); then"]]],
    ["G5", [48], "count checked in run 1 only",
        [["for ((i = 0; i < n; i++)); do\n    c=${JCNT",
          "for ((i = 0; i < 1; i++)); do\n    c=${JCNT"]]],
    ["G6", [52], "count after O",
        [[P0 + C0 + O0,
          P0 + O0 + C0]]],
    // row 103 (S1-13: p = 0 with an acceptable '4 1') added by s1-delta B3: the count loop first records the D5 note
    ["G7", [51, 103], "count before p",
        [[P0 + C0,
          C0 + P0]]],
    ["G8", [47], "count regex unanchored",
        // re-anchored by s1-delta B3 on rung 1's 2-field CNT_RE (D1); the same defect: no ^ / \n$ anchors, any digit run
        [["CNT_RE=$'^(0|[1-9][0-9]{0,8}) (0|[1-9][0-9]{0,8}|NV)\\n$'",
          "CNT_RE='([0-9]+) ([0-9]+|NV)'"]]],
    ["G9", [47], "NUL length check dropped",
        [["[[ \"${#c}\" == \"$sz\" && \"$c\" =~ $CNT_RE ]]",
          "[[ \"$c\" =~ $CNT_RE ]]"]]],
    ["G12", [43, 53], "--require dropped",
        [["--require \"$T/gcn.cjs\" \"./$2\"",
          "\"./$2\""]]],
    // R1 (b71 G-SIG-2): the parse is its own $( ) after the run; `3>>` (append) keeps the count, so only the awk's fd 3 differs
    ["R1", [54], "fd 3 open for the whole pipeline",
        [["tx=$(<\"$T/run.out\" tee",
          "tx=$(exec 3>>\"$5\"; <\"$T/run.out\" tee"]]],
    ["R4", [56], "-ef check of the BEFORE driver only",
        [["  for ((i = 0; i < ${#POS[@]}; i++)); do   # -ef",
          "  for ((i = 0; i < 1; i++)); do   # -ef"]]],
    ["R8", [72, 55], "temp dir not removed",
        [["if [[ -n \\\"\\$T\\\" ]]; then rm -rf \\\"\\$T\\\"; fi; ",
          ""]]],
    // N1 (PLAN D1 (2)): row 56 only; row 57's od1 / od3 hard link now reaches MD-37 ("has another hard link") with the
    // -ef loop gone (C-25: the two back each other up), so row 57 belongs to the N1p pair mutant in NEW
    ["N1", [56], "--out report.txt == driver check removed",
        [["[[ ! \"$OUT/report.txt\" -ef \"${POS[$i]}\" ]] ||",
          "true ||"]]],
    ["N2", [33, 55], "bare mktemp -d",
        [["mktemp -d \"$TB/allocation-diff.XXXXXX\"",
          "mktemp -d"]]],
    ["N3", [55], "relative TMPDIR not made absolute",
        [["[[ \"$TB\" == /* ]] || TB=\"$PWD/$TB\"",
          "true"]]],
    ["P1", [58], "node not made absolute (A13 fix reverted)",
        [["NODE_BIN=\"${NODE_DIR%/}/$(basename -- \"$NODE_RES\")\"",
          "NODE_BIN=\"$NODE_RES\""]]],
    ["H1", [59], "-h states default 3",
        [["node runs per side, 2..20 (default 5)",
          "node runs per side, 2..20 (default 3)"]]],
    ["H2", [59], "-h exits 0",
        [["-h|--help) [[ $EQ -eq 0 ]] || die \"$a takes no value\"; usage; DIED=1; exit 2 ;;",   // b70 G-SIG-1: DIED=1 (silent trap)
          "-h|--help) [[ $EQ -eq 0 ]] || die \"$a takes no value\"; usage; FINAL=1; exit 0 ;;"]]],
    ["F1", [60], "--zero takes 2 DRIVERs",
        [["[[ ${#POS[@]} -eq 1 ]] || die \"--zero takes",
          "[[ ${#POS[@]} -ge 1 ]] || die \"--zero takes"]]],
    ["F2", [61], "diff takes 1 DRIVER",
        [["[[ ${#POS[@]} -eq 2 ]] || die \"need exactly two",
          "[[ ${#POS[@]} -ge 1 ]] || die \"need exactly two"]]],
    ["F3", [62], "--runs 1 accepted",
        [["[[ $RUNS -ge 2 && $RUNS -le 20 ]]",
          "[[ $RUNS -ge 1 && $RUNS -le 20 ]]"]]],
    ["F4", [63], "--runs 21 accepted",
        [["[[ $RUNS -ge 2 && $RUNS -le 20 ]]",
          "[[ $RUNS -ge 2 && $RUNS -le 21 ]]"]]],
    ["F5", [64, 67], "_ not read as -",
        [["  g=\"${f//_/-}\"\n",
          "  g=\"$f\"\n"]]],
    ["F6", [65], "semi-space refusal removed",
        [["    *semi-space*)\n",
          "    *semi-spacex*)\n"]]],
    ["F7", [66], "predictable refusal removed",
        [["    *predictable-gc-schedule*)\n",
          "    *predictable-gc-schedulex*)\n"]]],
    ["F8", [68, 71], "non-flag accepted",
        [["[[ \"$f\" == --[A-Za-z]* ]] || die",
          "[[ \"$f\" == * ]] || die"]]],
    ["F9", [69], "no did-you-mean hint",
        [["die \"unknown option $a$(hint \"$a\") (see --help)\"",
          "die \"unknown option $a (see --help)\""]]],
    ["F10", [70], "newline in --out accepted",
        [["[[ \"$V8FLAGS$OUT$NODE_BIN\" != *",
          "[[ \"$V8FLAGS$NODE_BIN\" != *"]]],
    // D1-D3 re-pinned (PLAN D2-6 / MD-43): the one widened prefix arm; D3's old "prefix refusal" is now the design
    ["D1", [71, 75], "--require / --import accepted",
        [["    --require*|--import*|--loader*|--experimental-loader*)\n",
          "    --requirex)\n"]]],
    ["D2", [71, 75], "only the =FILE forms refused",
        [["    --require*|--import*|--loader*|--experimental-loader*)\n",
          "    --require=*|--import=*|--loader=*|--experimental-loader=*)\n"]]],
    ["D3", [75], "loader globs dropped",
        [["    --require*|--import*|--loader*|--experimental-loader*)\n",
          "    --require*|--import*)\n"]]],
];
// Plan mutants not in the B2 table: M10 (A13 addendum "M10 in B3 = a 4-stage tr no-op": NUL bytes reach the record awk,
// the pipeline keeps its 4 exits) and M11 (A6 "guard compare removed": the count loop deleted). Designed rows from the
// ASSERTIONS that name them (A3 M10 row; A6 count 7 / count 5 / absent).
const NEW = [
    ['M10', [25], '4-stage tr no-op (tr maps NUL to NUL, 4 pipeline exits kept)',
        [["| tr '\\000' '?' | awk \"$GC_AWK\"",
          "| tr '\\000' '\\000' | awk \"$GC_AWK\""]]],
    ['M11', [44, 45, 46], 'guard compare removed (the count loop deleted)',
        [[C0, '']]],
    // B2h (A15 TASK 3h / A16 (b)): the MD-33 guard line removed; at euid 0 row 73 expects the emptiness refusal, which
    // the guard never gives, so the mutant cannot be killed there (skipped at euid 0)
    ['B2h', [73], 'MD-33 unreadable-raw guard line removed',
        [[RAWGUARD, '']]],
    // D4 / D5 / D6 (PLAN D1 Other changes, D2-6, D3-1): the MD-39 env-file / config-file arm, the MD-42 module arm cut to
    // its exact forms, the MD-44 eval / print arm; each is the one check (74 / 75 / 76) that gates its arm
    ['D4', [74], 'env-file / config-file refusal removed',
        [["    --env-file*|--experimental-config-file*|--experimental-default-config-file*)\n",
          "    --env-filex)\n"]]],
    ['D5', [75], 'exact forms only (no prefix match)',
        [["    --require*|--import*|--loader*|--experimental-loader*)\n",
          "    --require|--require=*|--import|--import=*|--loader|--loader=*|--experimental-loader|--experimental-loader=*)\n"]]],
    ['D6', [76], 'eval / print refusal removed',
        [["    --eval*|--print*)\n",
          "    --evalx)\n"]]],
    // N1p (PLAN D1 (2)): the DRIVER -ef loop AND MD-37 (the hard-link refusal) both dropped. Each alone backs the other
    // up on row 57 (od1 / od3 share one inode), so only the pair kills it; each half alone surviving row 57 is logged
    // in the B2b evidence, not gated here.
    ['N1p', [57], '--out report.txt == driver check AND the hard-link check removed',
        [["[[ ! \"$OUT/report.txt\" -ef \"${POS[$i]}\" ]] ||",
          "true ||"],
         ["[[ ! -e \"$OUT/report.txt\" ]] || { RL=",
          "true || { RL="]]],
    // V1-V3 (PLAN-md46 G5 TASK 4, MD-50 / MD-56): the v8fl_check call (lib/v8flags.sh's --v8-options read + allowlist)
    // removed, moved above the --version probe, moved after the first disk write (gcn.cjs into the temp dir)
    ['V1', [16, 71, 77, 78], 'v8fl_check call removed (no --v8-options read, no allowlist)',
        [[V8CALL, '']]],
    // V2 rows (b40 ADV2, re-derived on a mutant self-test): 36 a failing --version now comes after a --v8-options spawn
    // (2 spawns, want 1); 71 / 77 an allowlist refusal (and 77's failing --v8-options) now precedes the --version spawn
    // (1 spawn, want 2; 77 also pins the spawn log (--v8-options alone)); 78 the spawn log opens --v8-options --version
    ['V2', [36, 71, 77, 78], 'v8fl_check (the --v8-options read) moved above the --version probe',
        [[VERLINE + V8CALL, V8CALL + VERLINE]]],
    ['V3', [77], 'v8fl_check (the --v8-options read) moved after the gcn.cjs write into the temp dir',
        [[VERLINE + V8CALL, VERLINE],
         [GCNLINE, GCNLINE + V8CALL]]],
    // M-env-off (PLAN-b42-genv TASK 6 / A1): the Q-ENV top line deleted; the 3 vars no belt strips reach the fake node,
    // which exits 7 at --version: row 79 only (2|VERDICT NO-VERDICT|1|0)
    ['M-env-off', [79], 'Q-ENV top unset line deleted',
        [[ENVTOP, '']]],
    // b63 lane g3 (PLAN-b63-g3 TASK 7): one mutant per new behaviour. M-preten-pin: the pretenuring pin dropped from
    // TRACE_FLAGS (the spawn argv row 33); M-preten-arm / M-r6-arm: the refusal arm's glob made unmatchable (the flag then
    // reaches the --v8-options allowlist: 2 spawns, rows 81 / 80); M-r26: the = refusal line deleted (env reads the path as
    // NAME=value: "cannot run", not the R26 die line, row 82); M-r8 / M-r8o: ycount / the old count back on `grep -c`
    // (a failing grep leaves the count empty: row 83's verdict and its counts line); M-worker: the R20 main-thread line
    // deleted (the preload hash, row 15; the live Worker row below is its second kill)
    ['M-preten-pin', [33], '--no-allocation-site-pretenuring dropped from TRACE_FLAGS', M_PRETEN_PIN],
    ['M-preten-arm', [81], 'pretenuring refusal arm unmatchable',
        [[PRETEN_ARM, '    *allocation-site-pretenuringx*)\n']]],
    ['M-r6-arm', [80], 'stress-concurrent-inlining refusal arm unmatchable',
        [[R6_ARM, '    *stress-concurrent-inliningx*)\n']]],
    ['M-r26', [82], 'R26 = in the resolved node path refusal deleted',
        [[R26_LINE, '']]],
    ['M-r8', [83], 'ycount back on grep -c (a failing grep reads young as empty)', M_R8],
    ['M-r8o', [83], 'the old count back on grep -c (a failing grep reads old as empty)',
        [[R8_O, "o=$(printf '%s\\n' \"$1\" | grep -c '^O ' || true)\n"]]],
    ['M-worker', [15], 'R20 main-thread line deleted from the guard preload', M_WORKER],
    // b100 Q-ADZ-NC (PLAN-GA TASK 4, ASSERTIONS 1 / 2): one mutant per new behaviour, each red on exactly its designed
    // rows (EXACT below). M-znc-ms: the multiset loop's --zero bypass deleted (a multiset difference is the old null-control
    // NO-VERDICT again: 311,312,312, row 84); M-znc-off: the class test never fires (0,0,1 falls through to the multiset
    // bypass and reads ZERO, row 85); M-znc-run2 / M-znc-last: the reason names run 2 / the last differing run (0,0,1 /
    // 1,0,0, row 85); M-zline-old / M-zline-new: JEQ = 0 prints the old NONZERO line / every NONZERO prints the new one
    // (row 84 / rows 19 and 83). Added by the GA-B1a reviewer (nit 1): M-order (the class loop above the guard-count loop:
    // gnc 3,0,3 with count 9 in run 3 names the null control, row 52) and M-jeq-noreset (judge() no longer sets JEQ = 1:
    // every NONZERO takes the new line, rows 19, 72, 83); M-orderO (the class loop above the O loop) survives the self-test
    // and is the teeth of the fake-node precedence row below. Since l3-g1 each --ablate leg is judged by the
    // same --zero class code: M-znc-ms is also red at row 108 (base 3,3 / ablated 4,5) and M-znc-off at row 109.
    ['M-znc-ms', [84, 108], '--zero multiset bypass deleted (old behaviour: a multiset difference is NO-VERDICT)', [[ZMS_LINE, '']]],
    ['M-znc-off', [85, 109], '--zero class test never fires', [[ZL_IF, '      if ((0)); then ']]],
    ['M-znc-run2', [85], '--zero class reason always names run 2',
        [[ZL_WHY, 'JWHY="null control: run 2 differs from run 1 (--zero: run 1 young $a | run 2 young $yk)"']]],
    ['M-znc-last', [85], '--zero class reason names the last differing run, not the first',
        [[ZL_WHY + '; return 0; fi\n    done\n  fi\n', ZL_WHY + '; fi\n    done\n    [[ -z "$JWHY" ]] || return 0\n  fi\n']]],
    ['M-zline-old', [84], 'JEQ = 0 prints the old NONZERO line', [[ZN_NEW, ZN_OLD]]],
    ['M-zline-new', [19, 83], 'every NONZERO prints the new line', [['      if [[ $JEQ == 1 ]]; then\n', '      if [[ $JEQ == 2 ]]; then\n']]],
    ['M-order', [52], '--zero class loop above the guard-count loop', [[C0 + O0 + ZL, ZL + C0 + O0]]],
    ['M-jeq-noreset', [19, 72, 83, 93, 94, 99, 104], 'judge() does not reset JEQ = 1', [['  JV=NO-VERDICT; JWHY=""; JEQ=1; JNOTE=""\n', '  JV=NO-VERDICT; JWHY=""; JNOTE=""\n']]],   // re-anchored s1-delta B3 (rung 2 added JNOTE=""; kills S1-3 / S1-4 / S1-9 / S1-14 too: each reaches the --zero NONZERO line, which reads JEQ)
    // b123 Q-B123-GCSET (a): one mutant per new behaviour (IL_LINE = the GC_AWK drop line, once in the root)
    ['M-il-drop', [86, 87], 'the ` (interleaved)` drop removed (the HEAD 388d7c0 behaviour)', [[IL_LINE, '']]],
    ['M-il-young', [88], 'the young-base check removed (an old kind drops ` (interleaved)` too)',
        [[' && (kb == "Scavenge" || kb == "Minor Mark-Sweep")) k = kb }', ') k = kb }']]],
    ['M-il-one', [89], 'the one-suffix guard removed (a ` (during sweeping)` line also drops ` (interleaved)`)',
        [['  if (k == k0) { kb = k;', '  if (1) { kb = k;']]],
    // b123 review r1 (reviewer mutant ad-noanch): the ` (interleaved)` drop not anchored at the end of the kind
    ['ad-noanch', [90], 'the ` (interleaved)` drop unanchored (`$` removed)',
        [['sub(/ \\(interleaved\\)$/, "", kb)', 'sub(/ \\(interleaved\\)/, "", kb)']]],
];
// the b100 Q-ADZ-NC mutants: red on their designed rows AND on no other row (PLAN-GA TASK 4)
const EXACT = new Set(['M-znc-ms', 'M-znc-off', 'M-znc-run2', 'M-znc-last', 'M-zline-old', 'M-zline-new', 'M-order', 'M-jeq-noreset']);
// s1-delta (PLAN-s1-delta TASK 5): rung 2's mutants (.handoff/s1-delta/evidence/B2/mutants/*.patch, run-mutants.sh's
// mutants.tsv), each bound to the S1 rows its SUMMARY.txt line shows red on bash 3.2 (and on bash 5 for S1-M12 / DLA /
// DLB, where only the rows red on both bashes are designed). Rung 2's M4 / M7 / M12 are S1-M4 / S1-M7 / S1-M12 here
// (the B2 table already holds M4 / M7 / M12). AFT is the one mutant that designs row 91 (S1-1: `a` counted at all).
const S1_ACCEPT = 'if ((d <= t && d <= f)); then';
const S1_TIE = 'if [[ $t == NV ]]; then JWHY="trace lost $d GC $w in run $((i + 1)) (guard count $c, trace $g, window match a tie)"; return 0; fi';
const S1_GRAM = 'if (st != 3) x("GC line does not match the --trace-gc grammar"); next';
const S1_DLT = 'RUN_DLT=${BASH_REMATCH[2]}; fi';
const S1M = [
    ['SM1', [96, 102, 104, 105, 106], 'accept d <= delta (a dropped)', [[S1_ACCEPT, 'if ((d <= t)); then']]],
    ['SM2', [95, 97], 'accept d <= a (delta dropped)', [[S1_ACCEPT, 'if ((d <= f)); then']]],
    ['SM3', [100], 'NV read as delta 0', [[S1_TIE, 'if [[ $t == NV ]]; then t=0; fi']]],
    ['SM3b', [100], 'NV accepted (read as delta d)', [[S1_TIE, 'if [[ $t == NV ]]; then t=$d; fi']]],
    ['SM4', [92, 102], 'a counted on the prefix only (a non-grammar line after gcn counts)', [[S1_GRAM, 'if (st != 3) x("GC line does not match the --trace-gc grammar"); else a++; next']]],
    ['SM5', [101], 'old one-field count accepted as delta 0',
        [["(0|[1-9][0-9]{0,8}) (0|[1-9][0-9]{0,8}|NV)\\n$'", "(0|[1-9][0-9]{0,8})( (0|[1-9][0-9]{0,8}|NV))?\\n$'"],
         [S1_DLT, 'RUN_DLT=${BASH_REMATCH[3]:-0}; fi']]],
    ['S1-M4', [98, 99, 100], 'CNT_RE without NV (an NV count file reads no guard count)', [["(0|[1-9][0-9]{0,8}|NV)\\n$'", "(0|[1-9][0-9]{0,8})\\n$'"]]],
    ['S1-M7', [93, 94, 95, 96, 97, 100, 102, 104, 105, 106], 'delta read from the count field', [[S1_DLT, 'RUN_DLT=${BASH_REMATCH[1]}; fi']]],
    ['S1-M12', [105], 'the after side keeps no delta (DL1 never appended)', [['CN1+=("$RUN_CNT"); DL1+=("$RUN_DLT");', 'CN1+=("$RUN_CNT");']]],
    ['DLA', [105], 'the after side judged with the before deltas', [['JCNT=("${CN1[@]}"); JDLT=("${DL1[@]}")', 'JCNT=("${CN1[@]}"); JDLT=("${DL0[@]}")']]],
    ['DLB', [106], 'the before side judged with the after deltas', [['JCNT=("${CN0[@]}"); JDLT=("${DL0[@]}"); judge; VB', 'JCNT=("${CN0[@]}"); JDLT=("${DL1[@]}"); judge; VB']]],
    ['JD0', [104], 'delta of run 1 read for every run', [['t=${JDLT[$i]:-}', 't=${JDLT[0]:-}']]],
    ['JA0', [104], 'a of run 1 read for every run', [['f=$((10#${ja[$i]}))', 'f=$((10#${ja[0]}))']]],
    ['JAP', [94, 96, 97, 102, 104, 105, 106], 'a read from the p field of the G record', [['ja[$i]=${BASH_REMATCH[3]}', 'ja[$i]=${BASH_REMATCH[2]}']]],
    ['AFT', [91, 92, 93, 94, 96, 97, 104, 105, 106], 'a never counted (grammar lines after gcn skipped)', [['if (st == 3) { a++; next }', 'if (st == 3) { next }']]],
];
// l3-g1 (PLAN-l3-v3 Part B G1, ADDENDA A8-A11): the --ablate mutants, >= 1 per row 107-112 plus every one that survived a
// review round until its row was sharpened (REVIEW-B1a-r1 / -r2, REVIEW-B1b-r1). Rows and reasons as measured by B1b and its
// reviewers (.handoff/w1223/l3-g1/evidence: B1b-r2/mutants.py, REVIEW-B1b-r2/run.py). All are EXACT. 5th field [row, regex]:
// the text that row FAILs with, so a build that is red for another cause (e.g. a shell error) is no kill.
const ABL_BASE = 'JRC=("${RC0[@]}"); JREC=("${REC0[@]}"); JDLT=("${DL0[@]}"); abl_judge';
const ABL_LEG = 'JRC=("${RC1[@]}"); JREC=("${REC1[@]}"); JDLT=("${DL1[@]}"); abl_judge';
const ABM = [
    ['M-abl-E2', [107], 'FLAG missing on the ablated leg from run 3 on',
        [['[[ -n "$ABLATE" && $i == 1 ]]', '[[ -n "$ABLATE" && $i == 1 && $k -lt 3 ]]']],
        [107, /(T --require G \.\/driver\.js\/){2}$/m]],
    ['M-abl-both', [107, 112], 'FLAG on both legs',
        [['[[ -n "$ABLATE" && $i == 1 ]]', '[[ -n "$ABLATE" ]]']],
        [107, /8-options\/T --no-opt --require G/m]],
    ['M-abl-plain', [108, 109], 'each leg judged by the plain judge (ZERO = 0: the diff-mode multiset null control)',
        [['local ZERO=1; judge', 'local ZERO=0; judge']],
        [108, /kind\(s\) differ/m]],
    ['M-abl-dl1', [108], "the ablated leg judged with the base leg's deltas",
        [[ABL_LEG, ABL_LEG.replace('DL1', 'DL0')]],
        [108, /NO-VERDICT -- ablated: trace lost 1 GC line/m]],
    ['M-abl-dl0', [108], "the base leg judged with the ablated leg's deltas",
        [[ABL_BASE, ABL_BASE.replace('DL0', 'DL1')]],
        [108, /NO-VERDICT -- base: trace lost 1 GC line in run 1/m]],
    ['M-abl-note1', [108], "the ablated leg prints the base leg's notes",
        [['note_lines ablated "$NA"', 'note_lines ablated "$NB"']],
        [108, /young per run 4,5\/  SAME/m]],
    ['M-abl-note0', [108], "the base leg's notes dropped",
        [['"$YL0"; note_lines base "$NB"', '"$YL0"']],
        [108, /young per run 0,0\/  ablated: run 1 young 0.*  SAME -- /m]],
    ['M-abl-leg1', [109], 'the ablated leg not judged',
        [['abl_judge; VA=$JV', 'abl_judge; VA=OK']],
        [109, /DIFF -- ablation changed the window: base NONZERO -> ablated ZERO/m]],
    ['M-abl-rc1', [109], "the ablated leg judged with the base leg's exit codes",
        [[ABL_LEG, ABL_LEG.replace('RC1', 'RC0')]],
        [109, /ablated: driver exited 3 in run 1/m]],
    ['M-abl-rc0', [109], "the base leg judged with the ablated leg's exit codes",
        [[ABL_BASE, ABL_BASE.replace('RC0', 'RC1')]],
        [109, /base: driver exited 4 in run 2/m]],
    ['M-abl-zero', [110], '--ablate with --zero accepted',
        [['  [[ $ZERO == 0 ]] || die "--ablate and --zero cannot be combined (see --help)"\n', '']],
        [110, /--zero --ablate --no-opt \S+: 0\|VERDICT SAME/m]],
    ['M-abl-nodrv', [110], 'the ablate-mode "DRIVER not found" line dropped (the diff-mode text names a side)',
        [['  [[ -f "${POS[0]}" && -r "${POS[0]}" ]] || die "DRIVER not found (or not a readable file): ${POS[0]}"\n', '  :\n']],
        [110, /DRIVER \(base\) not found/m]],
    ['M-abl-range', [111], 'the range test of N dropped (V8 wraps 4294967756 to the default 460: a false SAME)',
        [[' && abl_fits "$t" "$n"', '']],
        [111, /size=4294967756 \S+: 0\|/m]],
    ['M-abl-u64', [111], 'the uint64 / size_t bound at 2^64 - 1 (V8 keeps the default from 2^63 on)',
        [['size_t:[0-9]*) m=9223372036854775807', 'size_t:[0-9]*) m=18446744073709551615']],
        [111, /--seed=9223372036854775808 \S+: 0\|/m]],
    ['M-abl-u32', [111], 'the uint bound one too high',
        [['m=4294967295', 'm=4294967296']],
        [111, /--u32=4294967296 \S+: 0\|/m]],
    ['M-abl-szt', [111], 'the size_t range dropped (every size_t N refused)',
        [['uint64:[0-9]*|size_t:[0-9]*)', 'uint64:[0-9]*)']],
        [111, /: 32(#0\|VERDICT SAME\|7\|1\|0\|1){2}#2\|VERDICT NO-VERDICT\|2\|0\|0\|0#0/m]],
    ['M-abl-neg', [111], 'every negative int refused',
        [['int:-*) m=2147483648 ;; int:*)', 'int:-*) return 1 ;; int:*)']],
        [111, /: 32#0\|VERDICT SAME\|7\|1\|0\|1#2\|VERDICT NO-VERDICT\|2\|0\|0\|0#0/m]],
    ['M-abl-under', [111], "`_` in the listed default's name not read as `-`",
        [['d=${ABL_DEF%%=*}; d="${d//_/-}${ABL_DEF:${#d}}"', 'd=$ABL_DEF']],
        [111, /--under-flag \S+: 2\|VERDICT NO-VERDICT\|2\|0\|0\| allocation-diff: --ablate takes --no-/m]],
    ['M-abl-H8', [107, 108, 109, 111], "FLAG's row found by name prefix (--opt reads --opt-x)",
        [['re="$nl%$ABL_KEY ([^$nl]+)$nl"', 're="$nl%$ABL_KEY[^ $nl]* ([^$nl]+)$nl"']],
        [111, /shows --opt-x/m]],
    ['M-abl-held', [107, 108, 109, 111, 112], 'the node is not asked whether FLAG took effect (abl_held returns 0)',
        [['  local a ad how="with it"\n', '  return 0; local a ad how="with it"\n']],
        [111, /--ablate --no-inert \S+: 0\|/m]],
    ['M-abl-H4', [112], 'the read with FLAG gets only the first --v8-flags token',
        [['abl_row "$1" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} "$2"', 'abl_row "$1" ${V8_EXTRA[@]+"${V8_EXTRA[0]}"} "$2"']],
        [112, /8-options\/--expose-gc --max-inlined-bytecode-size=0 --v8-options/m]],
    ['M-abl-noop', [111], 'the no-op test of an integer FLAG dropped',
        [['if [[ "$n" == "$m" ]]; then is=noop; else is=on; fi', 'is=on']],
        [111, /size=460 \S+: 0\|/m]],
    ['M-abl-pct', [107, 108, 109, 111, 112], 'the default rows printed without their `%`',
        [['{ print "%" p " "', '{ print p " "']],
        [111, /lists no default for --max-inlined/m]],
];
const MUTANTS = [...B2, ...NEW, ...S1M, ...ABM];
for (const m of ABM) EXACT.add(m[0]);
const NONROOT = new Set(['B2h']);

// R8 drops the script's own trap rm: the self-test row 55 run with TMPDIR unset then leaves /tmp/allocation-diff.XXXXXX
// behind (two such dirs from the B2 mutant runs were found in /tmp). R8 therefore runs ALONE, after every other
// self-test of this file has settled, under the PATH-first logging mktemp shim (launch shim = true): exactly the paths
// its mktemp calls created are removed, never another run's /tmp entry (B3 review r1 nit: the cross-run race).
const EXCL = new Set(['R8']);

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

// --- exit wiring (Y6, B2 review): a self-test whose row FAILs must exit non-zero. EW1 flips ONE canned expectation (row
// 59's -h grep count 1 -> 9); EWa (Y6: the self-test's return code dropped) and EWb (the summary ignoring fails) break
// the wiring on top of EW1 and must make the row's assertion throw.
const EW1 = ['"2|allocation-diff.sh --|1|1"', '"2|allocation-diff.sh --|1|9"'];
const EW = [
    ['EW1-one-expectation-flipped', [EW1]],
    ['EWa-Y6-self-test-rc-dropped', [EW1, ['if self_test; then FINAL=1; exit 0; else FINAL=1; exit 1; fi', 'self_test || true; FINAL=1; exit 0']]],
    ['EWb-summary-ignores-fails', [EW1, ['if [[ $fails -eq 0 && $oks -gt 0 ]]; then', 'if [[ $oks -gt 0 ]]; then']]],
];
// Y7 (B2 review): the self-test's EXIT trap no longer removes its own temp dir (the self-test itself stays green)
const Y7 = ['Y7-self-test-trap-rm-dropped', [['rm -rf \\"\\$ST_D\\"; ', '']]];
function assertWired(r) {
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const fl = r.stdout.split('\n').filter((l) => l.startsWith('FAIL '));
    assert.equal(fl.length, 1, fl.join('\n'));
    assert.ok(fl[0].startsWith('FAIL ' + ROW[59]), fl[0]);
    assert.equal(okLines(r.stdout).length, C - 1);
    assert.match(r.stdout, /^self-test: 1 check\(s\) FAILED$/m);
    assert.doesNotMatch(r.stdout, /^self-test: \d+ check\(s\) ok$/m);
}

// launched together by the FIRST test that needs one (so a --test-name-pattern run that selects none spawns none)
let KILLS = null; let WIRES = null; let Y7R = null;
function kills() {
    if (KILLS) return KILLS;
    const others = [root(), base(), nbase()];   // nbase too: R8 still runs alone after every other self-test
    KILLS = MUTANTS.map(([name, , , edits]) => {
        if (EXCL.has(name)) return null;
        const p = launch(name, edits, false, nulFor(name)); p.catch(() => {}); others.push(p); return p;
    });
    WIRES = EW.map(([name, edits]) => { const p = launch(name, edits); p.catch(() => {}); others.push(p); return p; });
    Y7R = launch(Y7[0], Y7[1]); Y7R.catch(() => {}); others.push(Y7R);
    const settled = Promise.allSettled(others);
    MUTANTS.forEach(([name, , , edits], i) => {
        if (!EXCL.has(name)) return;
        KILLS[i] = (async () => {
            await settled;
            const r = await launch(name, edits, true);
            assert.ok(r.logged.length > 0, `${name}: the logging mktemp shim saw no call (not on PATH?)`);
            return r;
        })();
        KILLS[i].catch(() => {});
    });
    return KILLS;
}
function wires() { kills(); return WIRES; }
function y7r() { kills(); return Y7R; }

test('allocation-diff mutant table: B2 holds mutants.py\'s 72 rows, ids unique, M1-M20 present, every self-test row designed by >= 1 mutant', () => {
    assert.equal(B2.length, 72);
    assert.equal(new Set(MUTANTS.map((m) => m[0])).size, MUTANTS.length, 'mutant ids are unique');
    for (let i = 1; i <= 20; i++) assert.ok(MUTANTS.some((m) => m[0] === `M${i}`), `M${i} is in the table`);
    const designed = new Set();
    for (const [name, rows] of MUTANTS) {
        assert.ok(rows.length > 0, `${name} designs no row`);
        for (const n of rows) { assert.ok(Number.isInteger(n) && n >= 1 && n <= C, `${name}: row ${n}`); designed.add(n); }
    }
    for (const [name, rows, , , why] of ABM) assert.ok(EXACT.has(name) && rows.includes(why[0]), `${name}: exact rows and a reason`);
    for (let n = 1; n <= C; n++) assert.ok(designed.has(n), `row ${n} "${ROW[n]}" is no mutant's designed row`);
});

MUTANTS.forEach(([name, rows, desc, , why], i) => {
    const sk = skip || (NONROOT.has(name) && ROOTUSER ? 'euid 0 reads a 0300 dir: the guard never fires' : false);
    test(`allocation-diff --self-test MUST FAIL on mutant ${name} (${desc}) at row(s) ${rows.join(',')}`, { skip: sk }, async (t) => {
        const r = await kills()[i];
        if (r.logged) t.diagnostic(`${name}: removed the ${r.logged.length} logged mktemp path(s), ${r.leaked.length} left outside its dir: ${r.leaked.join(' ')}`);
        assertKilled(name, r, rows);
        if (EXACT.has(name)) {
            const fl = r.stdout.split('\n').filter((l) => l.startsWith('FAIL '));
            assert.equal(fl.length, rows.length, `mutant ${name}: red on rows other than ${rows.join(',')}\n${fl.join('\n')}`);
            assertClean(r);   // PLAN-GA ASSERTION 4: the mutant's self-test temp dir is gone too
        }
        if (why) assert.match(gotOf(r, why[0]), why[1], `mutant ${name}: row ${why[0]} is red for another reason`);
    });
    test(`allocation-diff mutant ${name}: revert check (the unmutated copy fails the same kill assertion)`, { skip }, async () => {
        const r = await (nulFor(name) ? nbase() : base());   // a NUL mutant under the shim reverts against the shimmed copy
        assert.throws(() => assertKilled(name, r, rows), assert.AssertionError, `mutant ${name}: the kill assertion passes with no mutation`);
    });
});

test(`allocation-diff --self-test exit wiring (Y6): one flipped canned expectation -> exit 1, exactly 1 FAIL (row 59), ${C - 1} ok, "self-test: 1 check(s) FAILED"`, { skip }, async () => {
    assertWired(await wires()[0]);
});
test('allocation-diff --self-test exit wiring (Y6): revert checks (unmutated copy, rc dropped, summary ignoring fails) each fail the assertion', { skip }, async () => {
    const b = await base();
    assert.throws(() => assertWired(b), assert.AssertionError);
    for (const i of [1, 2]) {
        const r = await wires()[i];
        assert.equal(r.status, 0, `${EW[i][0]}: the wiring mutant must exit 0 (else it does not test the wiring)\n${r.stdout}`);
        assert.throws(() => assertWired(r), assert.AssertionError, EW[i][0]);
    }
});

test('allocation-diff --self-test temp dir (Y7): TMPDIR is empty after the green runs (in-repo, copy) and the red run (EW1)', { skip }, async () => {
    assertClean(await root());
    assertClean(await base());
    const red = await wires()[0];
    assert.equal(red.status, 1);
    assertClean(red);
});
test('allocation-diff --self-test temp dir (Y7): revert check (the trap rm dropped: still green, the assertion throws)', { skip }, async () => {
    const r = await y7r();
    assertGreen(r);   // Y7 survives the self-test: only this row sees it
    assert.throws(() => assertClean(r), assert.AssertionError);
    assert.equal(r.left.length, 1, r.left.join(' '));
    assert.match(r.left[0], /^allocation-diff-st\.[A-Za-z0-9]{6}$/);
});

// --- b37 "NUL mutants": probe + shim (their own rows; the full shim pin is in deopt-diff.test.mjs)
test('nul-awk probe: the host awk reads a<NUL>b as length 3 (NUL-clean) or 1 (truncating); M10 takes the shim iff NUL-clean', { skip }, (t) => {
    t.diagnostic(`host awk ${NUL.awk}: length(a<NUL>b) = ${NUL.len} -> ${NUL.nulClean ? 'NUL-clean: M10 runs under the shim' : 'truncating: M10 runs as is'}`);
    assert.ok(NUL.len === 1 || NUL.len === 3, String(NUL.len));
    assert.equal(NUL.nulClean, NUL.len === 3);
    for (const [name] of MUTANTS) assert.equal(nulFor(name), NUL.nulClean && NUL_MUTANTS.has(name) ? NULSHIM.dir : null, name);
    assert.ok(MUTANTS.some(([m]) => m === 'M10'));
    // the shim: first on its PATH, a truncating awk whatever the host awk is, never itself
    assert.deepEqual(probeAwk({ ...ENV, PATH: NULSHIM.dir + ':' + ENV.PATH }), { awk: NULSHIM.awk, len: 1, nulClean: false });
    assert.ok(NULSHIM.real.startsWith('/') && NULSHIM.real !== NULSHIM.awk && !NULSHIM.real.startsWith(NULSHIM.dir + '/'), NULSHIM.real);
    const r = spawnSync(NULSHIM.awk, ['{ print NR ":" $0 }'], { input: Buffer.from('a\0b\nc\n', 'latin1'), env: ENV });
    assert.deepEqual([r.status, r.stdout.toString('latin1')], [0, '1:a\n2:c\n']);
});
test(`allocation-diff --self-test under the NUL shim (control): the UNMUTATED copy passes all ${C} checks, row 25 (A3 M10) included`, { skip }, async () => {
    const r = await nbase();
    assertGreen(r);
    assert.equal(okLines(r.stdout).filter((l) => l.startsWith('ok ' + ROW[25])).length, 1);
});

// --- the refusal rig: this file's OWN logging fake node and mktemp shim. The fake node logs its argv per spawn and
// answers --version (anything else, --v8-options too: exit 0, no output -- so v8fl_check dies "--v8-options printed
// nothing" after 2 spawns; only the B2h mutant row gets that far). PATH = mktemp shim, fake node dir, host PATH; TMPDIR =
// d/tmp; cwd = d/cwd. `ents` lists every entry under d (the two logs excepted): a refusal writes nothing anywhere.
// The capped run's name: the -h / refusal / B2h revert checks run it INSIDE assert.throws, so their predicates rethrow
// this run's by-name timeout / spawn error instead of counting it as a kill (capSync's two messages).
const AD_RUN = 'allocation-diff rig run';
// built from AD_RUN (escaped), the same constant the capSync `what` below uses, so the two cannot drift
const AD_RUN_RE = new RegExp(`^${AD_RUN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\S+ (timed out after \\d+ ms \\(|spawn error )`);
function capErr(e) { return e instanceof Error && AD_RUN_RE.test(e.message); }
function rig() {
    const d = mkdtempSync(join(tmpdir(), 'ad-rf-'));
    const fk = join(d, 'fk'); const mk = join(d, 'mk'); const dr = join(d, 'dr');
    for (const x of [fk, mk, dr, join(d, 'tmp'), join(d, 'cwd')]) mkdirSync(x);
    const bash = process.env.BASH && process.env.BASH.startsWith('/') ? process.env.BASH : '/bin/bash';
    const log = join(d, 'node.log'); const mkl = join(d, 'mk.log');
    writeFileSync(join(fk, 'node'), [`#!${bash}`, `printf '%s\\n' "$*" >>'${log}'`,
        'case "$1" in --version) echo v26.8.2 ;; esac', 'exit 0', ''].join('\n'));
    chmodSync(join(fk, 'node'), 0o755);
    const real = spawnSync('bash', ['-c', 'command -v mktemp'], { encoding: 'utf8', env: ENV }).stdout.trim();
    assert.ok(real.startsWith('/'), `mktemp not found: "${real}"`);
    writeFileSync(join(mk, 'mktemp'), [`#!${bash}`, `printf '%s\\n' "$*" >>'${mkl}'`, `exec '${real}' "$@"`, ''].join('\n'));
    chmodSync(join(mk, 'mktemp'), 0o755);
    for (const f of ['a.js', 'b.js', 'z.js']) writeFileSync(join(dr, f), '');
    const run = (script, args, o = {}) => {
        writeFileSync(log, ''); writeFileSync(mkl, '');
        const r = capSync('bash', [script, ...args], {
            encoding: 'utf8', cwd: o.cwd || join(d, 'cwd'),
            env: { ...ENV, PATH: mk + ':' + fk + ':' + process.env.PATH, TMPDIR: o.tmpdir || join(d, 'tmp'), ...(o.env || {}) },
        }, 120000, `${AD_RUN} ${basename(script)}`);
        const lines = (f) => readFileSync(f, 'utf8').split('\n').filter(Boolean);
        return { status: r.status, stdout: r.stdout, stderr: r.stderr, out: r.stdout + r.stderr, argv: lines(log), mk: lines(mkl) };
    };
    const ents = () => {
        const acc = [];
        const walk = (p) => {
            for (const e of readdirSync(p, { withFileTypes: true })) {
                const q = join(p, e.name);
                if (q === log || q === mkl) continue;
                acc.push(relative(d, q));
                if (e.isDirectory() && !e.isSymbolicLink()) { try { walk(q); } catch { acc.push(relative(d, q) + '/<unreadable>'); } }
            }
        };
        walk(d);
        return acc.sort();
    };
    const modes = [];   // [path, mode] restored before removal
    return {
        d, dr, node: join(fk, 'node'), a: join(dr, 'a.js'), b: join(dr, 'b.js'), z: join(dr, 'z.js'), run, ents,
        chmod: (p, m) => { modes.push(p); chmodSync(p, m); },
        done: () => { for (const p of modes) { try { chmodSync(p, 0o755); } catch { /* gone */ } } rmSync(d, { recursive: true, force: true }); },
    };
}
function withRig(fn) { const g = rig(); try { fn(g); } finally { g.done(); } }
// refused: exit 2, stdout empty, stderr exactly the die line + VERDICT NO-VERDICT, 0 node spawns, 0 mktemp, 0 new entries
function refused(g, script, args, msg, o = {}) {
    const b0 = g.ents();
    const r = g.run(script, args, o);
    const what = JSON.stringify(args);
    assert.equal(r.status, 2, `${what}\n${r.out}`);
    assert.equal(r.stdout, '', `${what}: stdout`);
    assert.equal(r.stderr, `allocation-diff: ${msg}\nVERDICT NO-VERDICT\n`, what);
    assert.deepEqual(r.argv, [], `${what}: node spawned`);
    assert.deepEqual(r.mk, [], `${what}: mktemp called`);
    assert.deepEqual(g.ents(), b0, `${what}: entries written`);
}
// the env key bash exports a function named node under (BASH_FUNC_node%% on bash 3.2 / 5.x), taken from bash itself
const FUNC_KEY = (() => {
    const r = spawnSync('bash', ['-c', 'node() { :; }; export -f node; env'], { encoding: 'utf8', env: ENV });
    const l = (r.stdout || '').split('\n').find((x) => /^[^=]*node[^=]*=\(\) \{/.test(x));
    return l ? l.slice(0, l.indexOf('=')) : null;
})();
const NOTFILE = 'node binary is not a file on PATH (a function, alias or builtin?): ';

// --- -h (TASK 6: exit 2): the usage text = the header comment from line 2 through the first blank line, "# " stripped,
// on stdout (stderr empty), --help the same, 0 spawns, 0 mktemp, nothing written ---
const USAGE = (() => {
    const L = SRC.split('\n');
    const e = L.indexOf('', 1);
    return L.slice(1, e + 1).map((l) => l.replace(/^# ?/, '')).join('\n') + '\n';
})();
const HELP_LINES = [
    'allocation-diff.sh -- young-generation GC EVENT COUNTS inside a marked window of a driver, DRIVER_BEFORE vs',
    '  -h, --help         this text (exit 2)',
    '                     absolute path: a bare name through PATH (`command -v`; a function, alias or builtin is',
    '                     DIR/raw must be absent, or an empty, readable (and searchable) directory that is not a symlink;',
    '                     node options from a file into the measured process), and every --eval* / --print* flag, a',
    '  Each value option is given at most once and never empty; --v8-flags / --node take no newline, --out and DRIVER',
    '  paths no newline or CR. --self-test takes no other argument. --zero / --self-test / --help take no =value. An',
    '  unknown option exits 2 with a did-you-mean hint.',
    '                     non-flags). Accepted: V8 flags this node lists in --v8-options -- bool as --flag or --no-flag',
    // b37 Q-H1 (maintainer ruling "Say 'at the latest'"): the shared MD-46 refusal sentence, as wrapped in this -h
    '                     snapshot / file flags. Refused, exit 2 at the latest after one --v8-options read and before any',
    '                     measured run: every node option (--run, --test, --watch, --check, --inspect, --cpu-prof,',
    // Q-P2S1-MMS22 (a): the node 22 exception of --minor-ms (row AD-14 below runs it)
    '                     On node 22 a run with --minor-ms is always NO-VERDICT: its GC profiler does not name a Minor',
    '                     Mark-Sweep, so the guard cannot count it.',
    '  exits 2 before any node is spawned and before anything is written, except a --v8-flags flag outside the allowlist',
    // l3-g1: --ablate (its usage line, what SAME claims, the effect check, its known gap, where each refusal stops)
    '  allocation-diff.sh [opts] --ablate FLAG DRIVER           ablate mode: SAME / DIFF',
    "  --ablate FLAG      ablate mode: exactly one DRIVER, run as two legs: `base` (the script's own flags and --v8-flags)",
    '                     -> SAME, different -> DIFF; the counts are REPORTED. SAME means FLAG changed nothing this tool',
    '                     measures in this window on this node. It is not proof the optimization is unused: the window may',
    '                     else exit 2 before any measured run: "--ablate FLAG has no effect on this node: --v8-options',
    '                     value (e.g. --no-turbofan under --v8-flags --jitless) is not seen, and can read SAME.',
    '  --runs / --v8-flags / --node / --ablate and an option name take no newline or CR either.',
    '  or an --ablate FLAG refused against the listing (both after the --version and --v8-options spawns), or an --ablate',
    '  FLAG without effect (after 1 spawn more, 2 with --v8-flags). Spawns: one `node --version` (a failing one exits 2',
];
function assertHelp(script) {
    withRig((g) => {
        const b0 = g.ents();
        const h = g.run(script, ['-h']);
        assert.equal(h.status, 2, h.out);
        assert.equal(h.stderr, '');
        assert.equal(h.stdout, USAGE);
        const lines = h.stdout.split('\n');
        assert.equal(lines[0], HELP_LINES[0]);
        for (const l of HELP_LINES) assert.ok(lines.includes(l), `-h lacks the line "${l}"`);
        assert.doesNotMatch(h.stdout, /^VERDICT /m);
        assert.deepEqual([h.argv, h.mk], [[], []]);
        const hh = g.run(script, ['--help']);
        assert.equal(hh.status, 2, hh.out);
        assert.equal(hh.stderr, '');
        assert.equal(hh.stdout, h.stdout);
        assert.deepEqual([hh.argv, hh.mk], [[], []]);
        assert.deepEqual(g.ents(), b0);
    });
}
// b70 G-SIG-1 (A3): 'usage; DIED=1; exit 0' is EQUIVALENT (DIED keeps the trap silent and it exits 2), so the h-exit0
// mutant is replaced by h-nodied: DIED=1 dropped -> the trap prints "unexpected error (exit 2)" on stderr (the row's
// empty-stderr check goes red)
const HELP_TEETH = [
    ['h-nodied', [['usage; DIED=1; exit 2 ;;', 'usage; exit 2 ;;']]],
    ['h-stderr', [['usage; DIED=1; exit 2 ;;', 'usage >&2; DIED=1; exit 2 ;;']]],
    ['h-from-line-3', [["sed -n '2,/^$/{s/^# \\{0,1\\}//;p;}'", "sed -n '3,/^$/{s/^# \\{0,1\\}//;p;}'"]]],
];
test('allocation-diff -h / --help: exit 2, the header usage on stdout (stderr empty), key claim lines, 0 spawns, 0 mktemp', { skip }, () => {
    assertHelp(SCRIPT);
});
test(`allocation-diff -h: revert checks (${HELP_TEETH.map((x) => x[0]).join(', ')}) fail the row`, { skip }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-h-'));
    try {
        for (const [n, edits] of HELP_TEETH) {
            const p = variant(dir, n, edits);   // outside throws: a bad anchor is a row error, never a kill
            assert.throws(() => assertHelp(p), (e) => { if (capErr(e)) throw e; t.diagnostic(`teeth ${n}: ${e.message.split('\n')[0]}`); return e instanceof assert.AssertionError; }, n);
        }
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

// --- refusal rows: one per -h claim the self-test does not gate (B2 review: "Ungated -h claims"). Each form: exit 2,
// the exact die line, 0 node spawns (a logging fake node wherever a spawn could happen), 0 mktemp, 0 entries written.
// [label, fn(script), teeth: [name, edits, needs a non-root user?]]. A row marked CLAIM-MISMATCH asserts the ACTUAL
// behaviour where it differs from the -h claim (a finding; the script is not changed here). None is left at B2b: the
// two former ones (an alias holding a /, a dangling --out symlink) are refusal rows with teeth.
const NL = '\n';
const RAWMSG = (o) => (ROOTUSER ? `--out: ${o}/raw is not empty (give a new or empty DIR)` : `--out: ${o}/raw is not readable`);
// raw/ mode 0300 holding driver/run.1.txt ("OLD-RESULT"): the B3 review r1 blocker case
function setup0300(g) {
    const o = join(g.d, 'o5');
    mkdirSync(join(o, 'raw', 'driver'), { recursive: true }); writeFileSync(join(o, 'raw', 'driver', 'run.1.txt'), 'OLD-RESULT\n');
    g.chmod(join(o, 'raw'), 0o300);
    return o;
}
function raw0300(g, script) {
    const o = setup0300(g);
    refused(g, script, ['--node', g.node, '--runs', '2', '--out', o, '--zero', g.z], RAWMSG(o));
    refused(g, script, ['--node', g.node, '--runs', '2', '--out', o, g.a, g.b], RAWMSG(o));
    chmodSync(join(o, 'raw'), 0o700);
    assert.deepEqual(readdirSync(o), ['raw']);
    assert.deepEqual([readdirSync(join(o, 'raw')), readdirSync(join(o, 'raw', 'driver'))], [['driver'], ['run.1.txt']]);
    assert.equal(readFileSync(join(o, 'raw', 'driver', 'run.1.txt'), 'utf8'), 'OLD-RESULT\n');
}
const RF = [
    ['node is a builtin (--node echo, NODE=printf), an exported function named node, an alias (BASH_ENV + expand_aliases) -> refused, not a file on PATH',
        (script) => withRig((g) => {
            refused(g, script, ['--node', 'echo', '--zero', g.z], NOTFILE + 'echo -> echo');
            refused(g, script, ['--zero', g.z], NOTFILE + 'printf -> printf', { env: { NODE: 'printf' } });
            assert.ok(FUNC_KEY, 'cannot tell how bash exports a function named node');
            refused(g, script, ['--zero', g.z], NOTFILE + 'node -> node', { env: { [FUNC_KEY]: `() { printf 'func %s\\n' "$*" >>'${join(g.d, 'node.log')}'; }` } });
            // the one row that sets BASH_ENV: it defines the alias inside the script's own bash
            writeFileSync(join(g.d, 'benv'), 'shopt -s expand_aliases\nalias node=nodex\n');
            refused(g, script, ['--zero', g.z], NOTFILE + "node -> alias node='nodex'", { env: { BASH_ENV: join(g.d, 'benv') } });
        }),
        [['node-path-check-removed', [['[[ "$NODE_RES" == */* ]] || die', 'true || die']]]]],
    // An alias whose value holds a `/` passes the `*/*` check (`command -v` prints "alias node='<path>'"); the
    // executable-file check (B2a --node entry) refuses it before any spawn (was CLAIM-MISMATCH: "cannot run /node'
    // --version" after the cd failed).
    ['an alias holding a / (alias node=<abs fake node>) -> refused before any spawn, "not an executable file: alias node=\'<path>\'"',
        (script) => withRig((g) => {
            writeFileSync(join(g.d, 'benv'), `shopt -s expand_aliases\nalias node='${g.node}'\n`);
            refused(g, script, ['--zero', g.z], `node binary is not an executable file: alias node='${g.node}'`, { env: { BASH_ENV: join(g.d, 'benv') } });
        }),
        [['node-exec-check-removed', [['[[ -f "$NODE_RES" && -x "$NODE_RES" ]] || die', 'true || die']]]]],
    ['--out DIR whose raw is not empty (a file, an empty subdir, a dotfile) or is not a directory -> refused',
        (script) => withRig((g) => {
            const o = (n) => join(g.d, n);
            mkdirSync(join(o('o1'), 'raw'), { recursive: true }); writeFileSync(join(o('o1'), 'raw', 'keep'), 'K\n');
            mkdirSync(join(o('o2'), 'raw', 'sub'), { recursive: true });
            mkdirSync(join(o('o3'), 'raw'), { recursive: true }); writeFileSync(join(o('o3'), 'raw', '.hidden'), '');
            mkdirSync(o('o4')); writeFileSync(join(o('o4'), 'raw'), 'R\n');
            for (const n of ['o1', 'o2', 'o3']) {
                refused(g, script, ['--node', g.node, '--runs', '2', '--out', o(n), '--zero', g.z], `--out: ${o(n)}/raw is not empty (give a new or empty DIR)`);
                refused(g, script, ['--node', g.node, '--runs', '2', '--out', o(n), g.a, g.b], `--out: ${o(n)}/raw is not empty (give a new or empty DIR)`);
            }
            refused(g, script, ['--node', g.node, '--out', o('o4'), '--zero', g.z], `--out: ${o('o4')}/raw exists and is not a directory`);
            assert.equal(readFileSync(join(o('o1'), 'raw', 'keep'), 'utf8'), 'K\n');
            assert.equal(readFileSync(join(o('o4'), 'raw'), 'utf8'), 'R\n');
        }),
        [['raw-empty-check-removed', [['[[ -z "$(ls -A "$OUT/raw" 2>/dev/null)" ]] || die', 'true || die']]],
         ['raw-dir-check-removed', [['[[ ! -e "$OUT/raw" || -d "$OUT/raw" ]] || die', 'true || die']]]]],
    // MD-33 (A15 / A16 (a) (c)): an unreadable raw/ is refused before any spawn (the B2h guard), never read as empty by
    // `ls -A ... 2>/dev/null` (the fail-open the B3 review r1 found: raw/ 0300 ran and blanked run.1.txt). Each form: exit
    // 2, `--out: <DIR>/raw is not readable`, 0 spawns, 0 mktemp, raw/ contents unchanged. At euid 0 (which reads and
    // searches any dir) every form holds an entry and is refused as non-empty instead, as self-test row 73 expects;
    // there o8 (a raw/ symlink) reads 'is a symlink' (MD-36, checked right after the readable check, PLAN D2-2).
    ['--out DIR whose raw/ is mode 0300 holding driver/run.1.txt (--zero, diff) -> refused before any spawn, "is not readable", run.1.txt bytes unchanged',
        (script) => withRig((g) => raw0300(g, script)),
        [['raw-readable-check-removed', [[RAWGUARD, '']], true]]],
    ['--out DIR whose raw/ is mode 0000 (holding a file), 0600 (fails -x, holding a file) or a symlink to a mode 0300 dir (holding a file) -> refused before any spawn, "is not readable", contents unchanged',
        (script) => withRig((g) => {
            const o6 = join(g.d, 'o6'); const o7 = join(g.d, 'o7'); const o8 = join(g.d, 'o8'); const t8 = join(g.d, 't8');
            for (const [o, m] of [[o6, 0o000], [o7, 0o600]]) {
                mkdirSync(join(o, 'raw'), { recursive: true }); writeFileSync(join(o, 'raw', 'f'), 'F\n'); g.chmod(join(o, 'raw'), m);
            }
            mkdirSync(t8); writeFileSync(join(t8, 'f'), 'F8\n'); mkdirSync(o8); symlinkSync(t8, join(o8, 'raw')); g.chmod(t8, 0o300);
            for (const o of [o6, o7, o8]) {
                refused(g, script, ['--node', g.node, '--runs', '2', '--out', o, '--zero', g.z], (ROOTUSER && o === o8 ? `--out: ${o8}/raw is a symlink (refused: the writes would follow it)` : RAWMSG(o)));
                refused(g, script, ['--node', g.node, '--runs', '2', '--out', o, g.a, g.b], (ROOTUSER && o === o8 ? `--out: ${o8}/raw is a symlink (refused: the writes would follow it)` : RAWMSG(o)));
            }
            for (const p of [join(o6, 'raw'), join(o7, 'raw'), t8]) chmodSync(p, 0o700);
            assert.deepEqual([readdirSync(join(o6, 'raw')), readdirSync(join(o7, 'raw')), readdirSync(t8)], [['f'], ['f'], ['f']]);
            assert.deepEqual([readFileSync(join(o6, 'raw', 'f'), 'utf8'), readFileSync(join(o7, 'raw', 'f'), 'utf8'), readFileSync(join(t8, 'f'), 'utf8')], ['F\n', 'F\n', 'F8\n']);
            assert.deepEqual([readdirSync(o6), readdirSync(o7), readdirSync(o8)], [['raw'], ['raw'], ['raw']]);
        }),
        [['raw-readable-check-removed', [[RAWGUARD, '']], true],
         ['raw-readable-no-x', [['( -r "$OUT/raw" && -x "$OUT/raw" )', '( -r "$OUT/raw" )']], true],
         ['raw-readable-no-r', [['( -r "$OUT/raw" && -x "$OUT/raw" )', '( -x "$OUT/raw" )']], true]]],
    // A dangling --out symlink: the A8 walk (C-11) stops at the link itself (not a directory) and refuses before any
    // spawn (was CLAIM-MISMATCH: refused only after the --version spawn and the mktemp).
    ['--out DIR a dangling symlink -> refused before any spawn, "cannot create <od>/raw/driver (<od> is not a writable directory)", nothing written',
        (script) => withRig((g) => {
            const od = join(g.d, 'od');
            symlinkSync(join(g.d, 'nowhere', 'x'), od);
            refused(g, script, ['--node', g.node, '--runs', '2', '--out', od, '--zero', g.z], `--out: cannot create ${od}/raw/driver (${od} is not a writable directory)`);
            assert.equal(existsSync(join(g.d, 'nowhere')), false);
        }),
        [['out-walk-check-removed', [['[[ -d "$OUT_UP" && -w "$OUT_UP" && -x "$OUT_UP" ]] || die', 'true || die']]]]],
    ['--out DIR that exists and is not a directory (a file, a symlink to a file) -> refused, the file intact',
        (script) => withRig((g) => {
            const f = join(g.d, 'of'); writeFileSync(f, 'OF\n');
            const l = join(g.d, 'ol'); symlinkSync(f, l);
            refused(g, script, ['--node', g.node, '--out', f, '--zero', g.z], `--out: ${f} exists and is not a directory`);
            refused(g, script, ['--node', g.node, '--out', l, g.a, g.b], `--out: ${l} exists and is not a directory`);
            assert.equal(readFileSync(f, 'utf8'), 'OF\n');
        }),
        [['out-dir-check-removed', [['[[ ! -e "$OUT" || -d "$OUT" ]] || die', 'true || die']]]]],
    ['a value option given twice (--runs, --runs= then --runs, --node, --v8-flags, --out) -> refused',
        (script) => withRig((g) => {
            const od = join(g.d, 'od');
            refused(g, script, ['--node', g.node, '--runs', '3', '--runs', '3', '--zero', g.z], '--runs given twice');
            refused(g, script, ['--node', g.node, '--runs=3', '--runs', '4', g.a, g.b], '--runs given twice');
            refused(g, script, ['--node', g.node, '--node', g.node, '--zero', g.z], '--node given twice');
            refused(g, script, ['--node', g.node, '--v8-flags', '--expose-gc', '--v8-flags=--expose-gc', '--zero', g.z], '--v8-flags given twice');
            refused(g, script, ['--node', g.node, '--out', od, '--out', od, '--zero', g.z], '--out given twice');
            assert.equal(existsSync(od), false);
        }),
        [['twice-check-removed', [['[[ "$GOTOPT" != *" $a "* ]] || die', 'true || die']]]]],
    ['a value option given empty (--runs \'\', --runs=, --node \'\', --v8-flags=, --out \'\') or with no value -> refused',
        (script) => withRig((g) => {
            refused(g, script, ['--node', g.node, '--runs', '', '--zero', g.z], '--runs needs a non-empty value');
            refused(g, script, ['--node', g.node, '--runs=', '--zero', g.z], '--runs needs a non-empty value');
            refused(g, script, ['--node', '', '--zero', g.z], '--node needs a non-empty value');
            refused(g, script, ['--node', g.node, '--v8-flags=', g.a, g.b], '--v8-flags needs a non-empty value');
            refused(g, script, ['--node', g.node, '--out', '', '--zero', g.z], '--out needs a non-empty value');
            refused(g, script, ['--node', g.node, '--zero', g.z, '--runs'], '--runs needs a value');
        }),
        [['empty-check-removed', [['[[ -n "$v" ]] || die "$a needs a non-empty value"', 'true || die "$a needs a non-empty value"']]]]],
    // TMPDIR = a path that does not exist: a self-test started by mistake dies at its first (logged) mktemp
    ['=value on --zero / --self-test / --help (=1 and empty =) -> refused, "takes no value"',
        (script) => withRig((g) => {
            const o = { tmpdir: join(g.d, 'none') };
            for (const v of ['=1', '=']) {
                refused(g, script, ['--node', g.node, `--zero${v}`, g.z], '--zero takes no value', o);
                refused(g, script, [`--self-test${v}`], '--self-test takes no value', o);
                refused(g, script, ['--node', g.node, `--help${v}`, g.a, g.b], '--help takes no value', o);
            }
        }),
        [['eq-help-check-removed', [['-h|--help) [[ $EQ -eq 0 ]] || die', '-h|--help) true || die']]],
         ['eq-self-test-check-removed', [['--self-test) [[ $EQ -eq 0 ]] || die', '--self-test) true || die']]],
         ['eq-zero-check-removed', [['--zero) [[ $EQ -eq 0 ]] || die', '--zero) true || die']]]]],
    ['--self-test with another argument (a DRIVER before / after, --runs, --zero before / after, --out, --node, --v8-flags) -> refused',
        (script) => withRig((g) => {
            const o = { tmpdir: join(g.d, 'none') };
            const M = '--self-test takes no other argument';
            refused(g, script, ['--self-test', g.z], M, o);
            refused(g, script, [g.z, '--self-test'], M, o);
            refused(g, script, ['--self-test', '--runs', '3'], M, o);
            refused(g, script, ['--self-test', '--zero'], M, o);
            refused(g, script, ['--zero', '--self-test'], M, o);
            refused(g, script, ['--self-test', '--out', join(g.d, 'od')], M, o);
            refused(g, script, ['--self-test', '--node', g.node], M, o);
            refused(g, script, ['--self-test', '--v8-flags', '--expose-gc'], M, o);
        }),
        [['self-test-args-check-removed', [['[[ -z "${GOTOPT// /}" && ${#POS[@]} -eq 0 && $ZERO == 0 ]] || die', 'true || die']]],
         ['self-test-args-no-option-check', [['[[ -z "${GOTOPT// /}" && ${#POS[@]}', '[[ ${#POS[@]}']]],
         ['self-test-args-no-driver-check', [['&& ${#POS[@]} -eq 0 && $ZERO == 0 ]]', '&& $ZERO == 0 ]]']]],
         ['self-test-args-no-zero-check', [['-eq 0 && $ZERO == 0 ]] || die "--self-test', '-eq 0 ]] || die "--self-test']]]]],
    ['a newline in a DRIVER path (an existing file, before / after / --zero, a missing one), in --node, in --v8-flags -> refused',
        (script) => withRig((g) => {
            const nl = join(g.dr, `a${NL}b.js`); writeFileSync(nl, '');
            refused(g, script, ['--node', g.node, '--zero', nl], 'DRIVER: a newline or a CR is not allowed (it would forge report lines)');
            refused(g, script, ['--node', g.node, nl, g.b], 'DRIVER: a newline or a CR is not allowed (it would forge report lines)');
            refused(g, script, ['--node', g.node, g.a, nl], 'DRIVER: a newline or a CR is not allowed (it would forge report lines)');
            refused(g, script, ['--node', g.node, g.a, join(g.dr, `no${NL}such.js`)], 'DRIVER: a newline or a CR is not allowed (it would forge report lines)');
            refused(g, script, ['--node', `${g.node}${NL}x`, '--zero', g.z], '--v8-flags / --out / --node: a newline is not allowed');
            refused(g, script, ['--node', g.node, '--v8-flags', `--expose-gc${NL}--expose-gc`, '--zero', g.z], '--v8-flags / --out / --node: a newline is not allowed');
        }),
        [['driver-newline-check-removed', [['nl_refuse "DRIVER" ${POS[@]+"${POS[@]}"}', 'true']]],
         ['option-newline-check-out-only', [['[[ "$V8FLAGS$OUT$NODE_BIN" != *', '[[ "$OUT" != *']]]]],
    ['blank --v8-flags (a space, spaces, space-tab-space, --v8-flags= + space) -> refused, "got only blanks"',
        (script) => withRig((g) => {
            for (const v of [' ', '   ', ' \t ']) {
                refused(g, script, ['--node', g.node, '--v8-flags', v, '--zero', g.z], '--v8-flags needs at least one flag, got only blanks');
            }
            refused(g, script, ['--node', g.node, '--v8-flags= ', g.a, g.b], '--v8-flags needs at least one flag, got only blanks');
        }),
        [['blank-check-removed', [['[[ -z "$V8FLAGS" || ${#V8_EXTRA[@]} -gt 0 ]] || die', 'true || die']]]]],
    ['DRIVER not found or not a readable file (before / after / --zero missing, a directory, a dangling symlink, mode 000) -> refused',
        (script) => withRig((g) => {
            const miss = join(g.dr, 'missing.js'); const dang = join(g.dr, 'dang.js'); symlinkSync(join(g.dr, 'nowhere.js'), dang);
            const M = (side, p) => `DRIVER (${side}) not found (or not a readable file): ${p}`;
            refused(g, script, ['--node', g.node, miss, g.b], M('before', miss));
            refused(g, script, ['--node', g.node, g.a, miss], M('after', miss));
            refused(g, script, ['--node', g.node, '--zero', miss], M('driver', miss));
            refused(g, script, ['--node', g.node, '--zero', g.dr], M('driver', g.dr));
            refused(g, script, ['--node', g.node, g.a, dang], M('after', dang));
            if (!ROOTUSER) {
                const u = join(g.dr, 'u.js'); writeFileSync(u, ''); g.chmod(u, 0o000);
                refused(g, script, ['--node', g.node, u, g.b], M('before', u));
            }
        }),
        [['driver-check-removed', [['[[ -f "${POS[$i]}" && -r "${POS[$i]}" ]] || die', 'true || die']]],
         ['driver-check-no-f', [['[[ -f "${POS[$i]}" && -r "${POS[$i]}" ]] ||', '[[ -r "${POS[$i]}" ]] ||']]],
         ['driver-check-no-r', [['[[ -f "${POS[$i]}" && -r "${POS[$i]}" ]] ||', '[[ -f "${POS[$i]}" ]] ||']], true]]],
    ['node not found (--node <abs missing>: not an executable file; --node <bare missing>, NODE=<bare missing>: not found) -> refused',
        (script) => withRig((g) => {
            const nope = join(g.d, 'nope', 'node');
            refused(g, script, ['--node', nope, '--zero', g.z], `node binary is not an executable file: ${nope}`);
            refused(g, script, ['--node', 'nosuchnode-ad', g.a, g.b], 'node binary not found: nosuchnode-ad');
            refused(g, script, ['--zero', g.z], 'node binary not found: nosuchnode-ad', { env: { NODE: 'nosuchnode-ad' } });
        }),
        [['node-not-found-fallback', [['NODE_RES=$(command -v -- "$NODE_BIN" 2>/dev/null) || die "node binary not found: $NODE_BIN"',
            'NODE_RES=$(command -v -- "$NODE_BIN" 2>/dev/null) || NODE_RES=$NODE_BIN']]]]],
    // AD-07 / AD-16: two refusals whose removal gives a wrong ZERO. The run on znRig's node comes FIRST (exit and
    // VERDICT: the mutant dies there on 0 ZERO), then refused() (0 spawns, 0 mktemp, 0 entries) on the logging rig.
    ['--v8-flags --concurrent-recompilation (the script pins its --no- form) -> refused, "the script sets ... itself"',
        (script) => {
            withZn((g) => {
                const r = g.run(script, [g.NO, '--runs', '2', '--v8-flags', '--concurrent-recompilation', '--zero', g.drv.z0]);
                assert.deepEqual([r.status, p2Verdict(r)], [2, 'NO-VERDICT'], `got ${r.status} ${p2Verdict(r)}\n${r.out}`);
            }, [], ['  --concurrent-recompilation (optimizing hot functions asynchronously on a separate thread)', '        type: bool  default: --concurrent-recompilation']);
            withRig((g) => refused(g, script, ['--node', g.node, '--v8-flags', '--concurrent-recompilation', '--zero', g.z],
                '--v8-flags must not set --concurrent-recompilation: the script sets --trace-gc --min-semi-space-size=1 --max-semi-space-size=1 --no-concurrent-recompilation --no-allocation-site-pretenuring itself'));
        },
        [['own-refuse-no-concurrent', [['*trace-gc*|*concurrent-recompilation*)', '*trace-gc*)']], false, /^got 0 ZERO\n/]]],
    // The FIFO is held open 'r+' by this process, so a mutant's write to it never blocks. A directory is refused by
    // the same line, but it alone gives no exit flip: without the -f test the hard-link line right after refuses it.
    ['--out DIR whose report.txt is a FIFO or a directory -> refused, "cannot write <DIR>/report.txt"',
        (script) => {
            const withFifo = (o, fn) => {
                const p = join(o, 'report.txt'); mkdirSync(o);
                capSync('mkfifo', [p], { env: ENV }, 30000, 'mkfifo report.txt');
                const fd = openSync(p, 'r+');
                try { fn(); } finally { closeSync(fd); }
            };
            withZn((g) => withFifo(join(g.d, 'of'), () => {
                const r = g.run(script, [g.NO, '--runs', '2', '--out', join(g.d, 'of'), '--zero', g.drv.z0]);
                assert.deepEqual([r.status, p2Verdict(r)], [2, 'NO-VERDICT'], `got ${r.status} ${p2Verdict(r)}\n${r.out}`);
            }));
            withRig((g) => withFifo(join(g.d, 'of'), () => {
                const od = join(g.d, 'od'); mkdirSync(join(od, 'report.txt'), { recursive: true });
                for (const o of [join(g.d, 'of'), od]) refused(g, script, ['--node', g.node, '--out', o, '--zero', g.z], `--out: cannot write ${o}/report.txt`);
            }));
        },
        [['out-report-no-f', [['( -f "$OUT/report.txt" && -w "$OUT/report.txt" )', '( -w "$OUT/report.txt" )']], false, /^got 0 ZERO\n/]]],
];
for (const [label, fn, teeth] of RF) {
    test(`allocation-diff refused: ${label}`, { skip }, () => { fn(SCRIPT); });
    if (teeth.length === 0) continue;
    test(`allocation-diff refused: ${label}: revert checks (${teeth.map((x) => x[0]).join(', ')}) each fail the row`, { skip }, (t) => {
        const dir = mkdtempSync(join(tmpdir(), 'ad-t-'));
        try {
            for (const [n, edits, nonRoot, want] of teeth) {
                if (nonRoot && ROOTUSER) { t.diagnostic(`teeth ${n}: skipped (root reads a mode 000 file)`); continue; }
                const p = variant(dir, n, edits);   // outside throws: a bad anchor is a row error, never a kill
                assert.throws(() => fn(p), (e) => { if (capErr(e)) throw e; t.diagnostic(`teeth ${n}: ${e.message.split('\n')[0]}`); return e instanceof assert.AssertionError && (!want || want.test(e.message)); }, `teeth ${n}`);
            }
        } finally { rmSync(dir, { recursive: true, force: true }); }
    });
}

// --- B2h mutant (A15 TASK 3h): the root script with the MD-33 guard line deleted (one line fewer) must turn the 0300
// row red: it gets past the refusal and spawns node (A15, before MD-50: exit 2 after the runs, run.1.txt blanked; since
// G5 B1 the rig's fake prints no --v8-options list, so it exits 2 after the --version and --v8-options spawns). Non-root
// only.
test('allocation-diff B2h mutant: the root script minus the MD-33 guard line (line count -1) turns the raw/ 0300 row red (spawns > 0, no "is not readable")', { skip: skip || (ROOTUSER ? 'euid 0 reads a 0300 dir: the guard never fires' : false) }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-b2h-'));
    try {
        const p = variant(dir, 'B2h-guard-removed', [[RAWGUARD, '']]);
        const mt = readFileSync(p, 'utf8');
        assert.equal(SRC.split('\n').length - mt.split('\n').length, 1, 'the B2h mutant removes exactly one line');
        assert.equal(count(mt, 'is not readable"'), 0);
        assert.throws(() => withRig((g) => raw0300(g, p)), (e) => { if (capErr(e)) throw e; t.diagnostic(`B2h: ${e.message.split('\n')[0]}`); return e instanceof assert.AssertionError; });
        withRig((g) => {
            const o = setup0300(g);
            const r = g.run(p, ['--node', g.node, '--runs', '2', '--out', o, '--zero', g.z]);
            t.diagnostic(`B2h direct: exit ${r.status}, ${r.argv.length} spawn(s), ${r.mk.length} mktemp`);
            assert.ok(r.argv.length > 0, `B2h: no node spawn\n${r.out}`);
            assert.doesNotMatch(r.stderr, /is not readable/);
            assert.ok(r.status !== 2 || r.stderr !== `allocation-diff: ${RAWMSG(o)}\nVERDICT NO-VERDICT\n`, r.out);
        });
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

// --- Q-A1 (b56, audit 2026-11-04 A1): GC_AWK reads one OR MORE spaces before `(average` / `(+ ...)`, node v22's spacing.
// This file's OWN fake node (--version v22.23.4; a run cats ./trace.txt, writes the guard count to fd 3, exit 0). Fixture
// lines: the audit's real v22.23.4 Scavenge line (FINDINGS A1), and its real Mark-Compact line with a `(+ ...)` group
// (a Mark-Compact in the window is NO-VERDICT, so the group line sits before `start`; one row keeps it in the window).
const A1_S22 = '[3188:0x2d309000]       99 ms: Scavenge 4.8 (5.4) -> 4.0 (6.4) MB, pooled: 0 MB, 1.95 / 0.00 ms  (average mu = 1.000, current mu = 1.000) allocation failure; ';
const A1_M22 = '[3546:0x9a67000]       99 ms: Mark-Compact 28.2 (30.2) -> 21.5 (27.3) MB, pooled: 0 MB, 13.62 / 0.00 ms  (+ 1.6 ms in 0 steps since start of marking, biggest step 0.0 ms, walltime since start of marking 25 ms) (average mu = 0.850, current mu = 0.850) finalize incremental marking via stack guard; GC in old space requested';
const A1_GRAM = 'GC line does not match the --trace-gc grammar';
const A1_NV = (side) => `  NO-VERDICT -- ${side}: unparseable --trace-gc output in run 1: ${A1_GRAM}`;
const [A1_ST, A1_END, A1_GCN] = ['start', 'end', 'gcn'].map((m) => `@@LITE-MARK ${m}`);
// the run-of-spaces text after `ms` / after the group, replaced by the shape under test
const a1Ms = (l, to) => { assert.equal(count(l, ' ms  ('), 1); return l.replace(' ms  (', () => to); };
const a1Group = (l, to) => { assert.equal(count(l, ') (average'), 1); return l.replace(') (average', () => to); };
const a1Cut = (l, gone) => { assert.equal(count(l, gone), 1); return l.replace(gone, ''); };
function a1Rig() {
    const d = mkdtempSync(join(tmpdir(), 'ad-a1-'));
    const bash = process.env.BASH && process.env.BASH.startsWith('/') ? process.env.BASH : '/bin/bash';
    const node = join(d, 'node');
    writeFileSync(node, [`#!${bash}`, 'case "$1" in --version) echo v22.23.4; exit 0 ;;',
        "  --v8-options) printf '%s\\n' '  --expose-gc (expose gc extension)' '        type: bool  default: --no-expose-gc'; exit 0 ;; esac",
        'cat ./trace.txt',
        // s1-delta D1: the fd-3 line in the contract of the guard preload this run was handed: `<count> 0` when the
        // --require file is the S1 preload (it holds `function gcnMatch(`), else HEAD's one-field `<count>` (the history
        // roots of the parity rows read that one; a 2-field line there would be "no guard count")
        'req=""; pv=""; for a in "$@"; do if [ "$pv" = --require ]; then req=$a; fi; pv=$a; done',
        'if [[ -n $req && $(<"$req") == *"function gcnMatch("* ]]; then two=" 0"; else two=""; fi',
        'printf "%s%s\\n" "$(cat ./count)" "$two" >&3', 'exit 0', ''].join('\n'));
    chmodSync(node, 0o755);
    mkdirSync(join(d, 'tmp'));
    let k = 0;
    const drv = (lines) => {
        const dir = join(d, `d${k++}`);
        mkdirSync(dir);
        const gcn = lines.indexOf(A1_GCN);
        assert.ok(gcn >= 0);
        writeFileSync(join(dir, 'driver.js'), '');
        writeFileSync(join(dir, 'trace.txt'), lines.join('\n') + '\n');
        writeFileSync(join(dir, 'count'), `${lines.slice(0, gcn).filter((l) => /^\[\d+:0x/.test(l)).length}\n`);
        return join(dir, 'driver.js');
    };
    const run = (script, args) => {
        const r = capSync('bash', [script, '--node', node, ...args], { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: join(d, 'tmp') } }, 120000, `${AD_RUN} ${basename(script)}`);
        return { status: r.status, stdout: r.stdout, stderr: r.stderr, out: r.stdout + r.stderr, L: r.stdout.split('\n') };
    };
    return { drv, run, done: () => rmSync(d, { recursive: true, force: true }) };
}
function withA1(fn) { const g = a1Rig(); try { fn(g); } finally { g.done(); } }
// a window of `lines`, one fence GC line after `end`, the guard's gcn
const a1Trace = (lines, before = []) => [...before, A1_ST, ...lines, A1_END, A1_S22, A1_GCN];
function a1Verdict(r, rc, verdict, line) {
    assert.equal(r.status, rc, r.out);
    assert.equal(r.L.filter((l) => l.startsWith('VERDICT ')).join('|'), `VERDICT ${verdict}`, r.out);
    assert.equal(r.L.filter((l) => l === line).length, 1, `want one "${line}"\n${r.out}`);
    assert.equal(count(r.out, A1_GRAM), 0, r.out);
}
const A1_N3 = '  NONZERO -- 3 young GC(s) in the window (every run equal to run 1)';
const a1Y3 = (l) => a1Trace([l, l, l]);
function a1Accepts(script) {
    withA1((g) => {
        // no group: two spaces (the audit's verbatim line), five spaces -> NONZERO 3, every line read
        for (const l of [A1_S22, a1Ms(A1_S22, ' ms     (')]) {
            a1Verdict(g.run(script, ['--runs', '3', '--zero', g.drv(a1Y3(l))]), 1, 'NONZERO', A1_N3);
        }
        // the group, before `start`: two spaces after ms and one after the group (the audit's verbatim line); two after the group
        for (const l of [A1_M22, a1Group(A1_M22, ')  (average'), a1Group(a1Ms(A1_M22, ' ms     ('), ')     (average')]) {
            a1Verdict(g.run(script, ['--runs', '3', '--zero', g.drv(a1Trace([A1_S22, A1_S22, A1_S22], [l]))]), 1, 'NONZERO', A1_N3);
        }
        // the normal ends of both modes, on node-22-format lines only: ZERO, SAME, DIFF
        a1Verdict(g.run(script, ['--runs', '3', '--zero', g.drv(a1Trace([]))]), 0, 'ZERO', '  ZERO -- no young GC in the window (every run equal to run 1)');
        a1Verdict(g.run(script, ['--runs', '3', g.drv(a1Y3(A1_S22)), g.drv(a1Y3(A1_S22))]), 0, 'SAME', '  SAME -- identical young-GC multiset in the window (before 3 | after 3)');
        a1Verdict(g.run(script, ['--runs', '3', g.drv(a1Y3(A1_S22)), g.drv(a1Trace([A1_S22]))]), 1, 'DIFF', '  DIFF -- young-GC multiset in the window differs (before 3 | after 1)');
        // the group line IN the window parses: the old-space refusal names it, never the grammar
        a1Verdict(g.run(script, ['--runs', '3', '--zero', g.drv(a1Trace([A1_M22]))]), 2, 'NO-VERDICT', '  NO-VERDICT -- driver: old-generation GC in the window in run 1 (Mark-Compact)');
    });
}
const A1_WIDE = ' ms +(\\(\\+ [^()]*\\) +)?\\(average mu';
const A1_TEETH = [
    ['A1-reverted', [[A1_WIDE, ' ms (\\(\\+ [^()]*\\) )?\\(average mu']]],
    ['A1-ms-one-space', [[A1_WIDE, ' ms (\\(\\+ [^()]*\\) +)?\\(average mu']]],
    ['A1-group-one-space', [[A1_WIDE, ' ms +(\\(\\+ [^()]*\\) )?\\(average mu']]],
];
test('allocation-diff Q-A1: node v22.23.4 GC lines (`ms  (average`, `ms  (+ ...) (average`, wider runs) -> NONZERO 3 / ZERO / SAME / DIFF, no grammar text', { skip }, () => {
    a1Accepts(SCRIPT);
});
test(`allocation-diff Q-A1: revert checks (${A1_TEETH.map((x) => x[0]).join(', ')}) fail the row`, { skip }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-a1t-'));
    try {
        for (const [n, edits] of A1_TEETH) {
            const p = variant(dir, n, edits);   // outside throws: a bad anchor is a row error, never a kill
            assert.throws(() => a1Accepts(p), (e) => { if (capErr(e)) throw e; t.diagnostic(`teeth ${n}: ${e.message.split('\n')[0]}`); return e instanceof assert.AssertionError; }, n);
        }
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
// the widening did not open the grammar: each shape in the window -> exit 2, the grammar die, exact
const A1_BAD = [
    ['no (average, no group', a1Cut(A1_S22, '(average mu = 1.000, current mu = 1.000) ')],
    ['no (average, after the group', a1Cut(A1_M22, '(average mu = 0.850, current mu = 0.850) ')],
    ['a tab for the run after ms', a1Ms(A1_S22, ' ms\t(')],
    ['a tab inside the run after ms', a1Ms(A1_S22, ' ms \t (')],
    ['no space after ms', a1Ms(A1_S22, ' ms(')],
    ['garbage after ms', a1Ms(A1_S22, ' ms  x (')],
    ['a tab for the run after the group', a1Group(A1_M22, ')\t(average')],
    ['no space after the group', a1Group(A1_M22, ')(average')],
    ['garbage after the group', a1Group(A1_M22, ') x (average')],
];
function a1Refuses(script) {
    withA1((g) => {
        for (const [what, l] of A1_BAD) {
            const r = g.run(script, ['--runs', '2', '--zero', g.drv(a1Trace([l]))]);
            assert.equal(r.status, 2, `${what}\n${r.out}`);
            assert.equal(r.L.filter((x) => x.startsWith('VERDICT ')).join('|'), 'VERDICT NO-VERDICT', `${what}\n${r.out}`);
            assert.equal(r.L.filter((x) => x === A1_NV('driver')).length, 1, `${what}\n${r.out}`);
        }
    });
}
const A1_OPEN_TEETH = [
    ['A1-ms-tab-class', [[A1_WIDE, ' ms[ \t]+(\\(\\+ [^()]*\\) +)?\\(average mu']]],
    ['A1-ms-any-text', [[A1_WIDE, ' ms.*(\\(\\+ [^()]*\\) +)?\\(average mu']]],
    ['A1-group-tab-class', [[A1_WIDE, ' ms +(\\(\\+ [^()]*\\)[ \t]*)?\\(average mu']]],
];
test(`allocation-diff Q-A1 control: ${A1_BAD.length} malformed node-22-format lines (no (average, a tab, no space, garbage) -> exit 2, the grammar reason`, { skip }, () => {
    a1Refuses(SCRIPT);
});
test(`allocation-diff Q-A1 control: revert checks (${A1_OPEN_TEETH.map((x) => x[0]).join(', ')}) fail the row`, { skip }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-a1o-'));
    try {
        for (const [n, edits] of A1_OPEN_TEETH) {
            const p = variant(dir, n, edits);
            assert.throws(() => a1Refuses(p), (e) => { if (capErr(e)) throw e; t.diagnostic(`teeth ${n}: ${e.message.split('\n')[0]}`); return e instanceof assert.AssertionError; }, n);
        }
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
// A real node (the runner's own binary, whichever CI leg): the shipped grammar reads this node's --trace-gc lines. No
// timing or GC-count assertion: ZERO, NONZERO and a NO-VERDICT that is not the grammar's all pass; the driver must have
// run (the counts line). A red here on a node version is a real grammar gap of that version, not a flake.
const A1_LIVE_DRIVER = ["const fs = require('fs');", 'const keep = new Array(1024);', 'function hot(i) { return { a: i, b: i + 1 }; }',
    'for (let i = 0; i < 20000; i++) keep[i & 1023] = hot(i);', "fs.writeSync(1, '@@LITE-MARK start\\n');",
    'for (let i = 0; i < 300000; i++) keep[i & 1023] = hot(i);', "fs.writeSync(1, '@@LITE-MARK end\\n');", ''].join('\n');
// b98 U8c (Q-B97-L2FIX (a), FINDING-b97-L2TRACE): every live row runs with --out <its mkdtemp>/out; on a guard
// NO-VERDICT the run's raw stdout (the GC lines around end / gcn) becomes r.diag, so a CI sighting names H1 / H2 / H3.
// guardNv: the FIRST `  NO-VERDICT -- <side>: ` line whose reason is one of judge()'s 3 guard strings (trace lost with or without a D4 suffix)
// (src/allocation-diff.sh judge(); singular "line" exactly when d = 1), anchored; else null. c, g null for "no guard count".
const GNV_LINE = /^ {2}NO-VERDICT -- (before|after|driver): (.*)$/;
// s1-delta D4 (B3): "trace lost" also carries one of the two window-match suffixes judge() prints for count > g -- ",
// window <delta>, after the fence <a>" (delta >= 1, a canonical decimal each) or ", window match a tie" (delta NV)
const GNV_LOST = /^trace lost (\d+) GC (lines?) in run (\d+) \(guard count (\d+), trace (\d+)(?:, window [1-9]\d*, after the fence (?:0|[1-9]\d*)|, window match a tie)?\)$/;
const GNV_UNCOUNTED = /^(\d+) GC (lines?) in run (\d+) the guard did not count \(guard count (\d+), trace (\d+)\)$/;
const GNV_NONE = /^no guard count in run (\d+)$/;
function guardNv(stdout) {
    for (const l of String(stdout).split('\n')) {
        const m = GNV_LINE.exec(l);
        if (!m) continue;
        const side = m[1], reason = m[2];
        for (const re of [GNV_LOST, GNV_UNCOUNTED]) {
            const x = re.exec(reason);
            if (x && (x[2] === 'line') === (x[1] === '1')) return { side, reason, k: Number(x[3]), c: Number(x[4]), g: Number(x[5]) };
        }
        const n = GNV_NONE.exec(reason);
        if (n) return { side, reason, k: Number(n[1]), c: null, g: null };
    }
    return null;
}
// the dump of <out>/raw/<side>/run.<k>.txt: a header, the GC-line counts per stretch (+ the reason's c / g), then the raw
// lines from 3 before `@@LITE-MARK end` to EOF (<= 60, each <= 200 chars). Never throws; never '' on a guard NV.
const GNV_GC = /^\[\d+:0x[0-9a-f]+\]/;
const GNV_MARKS = ['@@LITE-MARK start', '@@LITE-MARK end', '@@LITE-MARK gcn'];
// b100 Q-B100-BASEDIAG: the stretch counter, factored out of guardDump (its output byte-identical: the canned before /
// after row below runs the HEAD body, guardDumpHead) and shared with the D-F64 baseline line. L = the raw lines (no
// trailing ''); n = GC lines before start / start..end / end..gcn / after gcn; at = 1-based line of each mark, in order
// (0 = none: the later marks are then not looked for)
function gcStretch(L) {
    const n = [0, 0, 0, 0], at = [0, 0, 0];
    let seg = 0;
    for (let i = 0; i < L.length; i++) {
        if (seg < 3 && L[i] === GNV_MARKS[seg]) { at[seg] = i + 1; seg++; continue; }
        if (GNV_GC.test(L[i])) n[seg]++;
    }
    return { n, at };
}
function guardDump(outDir, nv) {
    const head = `guard NO-VERDICT dump (${process.version} ${process.platform}/${process.arch}): ${nv.reason}`;
    const p = join(outDir, 'raw', nv.side, `run.${nv.k}.txt`);
    let txt;
    try { txt = readFileSync(p, 'latin1'); } catch (e) { return `${head}\nraw file missing or unreadable: ${p} (${e && e.code ? e.code : String(e)})`; }
    const L = txt.split('\n');
    if (L.length && L[L.length - 1] === '') L.pop();
    const { n, at } = gcStretch(L);
    const sh = (x) => (x === null ? 'none' : String(x));
    const cnt = `GC lines: before start ${n[0]}, start..end ${n[1]}, end..gcn ${n[2]}, after gcn ${n[3]} | guard count ${sh(nv.c)}, trace ${sh(nv.g)}` +
        ` | marks at line start ${at[0] || 'none'} end ${at[1] || 'none'} gcn ${at[2] || 'none'} of ${L.length} | ${p}`;
    const from = at[1] ? Math.max(0, at[1] - 1 - 3) : Math.max(0, L.length - 60);
    const tail = L.slice(from, from + 60).map((l) => (l.length > 200 ? l.slice(0, 200) : l));
    const cut = L.length - from - tail.length;
    return [head, cnt, ...(at[1] ? [] : ['(no @@LITE-MARK end line: the last lines follow)']), ...tail, ...(cut > 0 ? [`(${cut} more line(s) cut)`] : [])].join('\n');
}
// b100 Q-B100-BASEDIAG (a): the ONE D-F64 baseline line of a --zero run, printed by the L2 row on every run so each CI leg
// records its baseline: `D-F64 baseline (<ver> <plat>/<arch>): run k a/b/c/d count C; ...` per run k = 1..runs of
// <out>/raw/driver/run.k.txt, a/b/c/d = gcStretch's n. C: the guard count of the guard NO-VERDICT's own run (`none` for
// "no guard count"); g = a+b+c for the runs judge() passed (the runs before that one, or every run of a ZERO / NONZERO
// verdict: judge checked count == g there); `?` after it and on any other outcome (fail closed: no count judge did not
// check). A raw file that cannot be read -> `run k raw missing`; a missing mark -> `run k no <mark>`, no number. Never throws.
// s1-delta D5 (B3, REVIEW-B2-r1 carry): a run judge() accepted as count = g + d prints its REPORTED note line; for such a
// run C is the note's guard count (the count judge checked), never g.
const F64_NOTE = /^ {2}driver: run (\d+) guard count (\d+) = trace \d+ \+ \d+ GC lines? after the exit fence \(window \d+\)$/;
function f64Base(outDir, stdout, runs) {
    const head = `D-F64 baseline (${process.version} ${process.platform}/${process.arch}): `;
    try {
        const nv = guardNv(stdout);
        const judged = !nv && /^VERDICT (ZERO|NONZERO)$/m.test(String(stdout));
        const acc = {};
        for (const l of String(stdout).split('\n')) { const m = F64_NOTE.exec(l); if (m) acc[m[1]] = m[2]; }
        const parts = [];
        for (let k = 1; k <= runs; k++) {
            let txt;
            try { txt = readFileSync(join(outDir, 'raw', 'driver', `run.${k}.txt`), 'latin1'); } catch { parts.push(`run ${k} raw missing`); continue; }
            const L = txt.split('\n');
            if (L.length && L[L.length - 1] === '') L.pop();
            const { n, at } = gcStretch(L);
            const miss = at.indexOf(0);
            if (miss >= 0) { parts.push(`run ${k} no ${GNV_MARKS[miss]}`); continue; }
            const g = String(n[0] + n[1] + n[2]);
            const gc = acc[k] !== undefined ? acc[k] : g;   // the count judge checked: g, or the accepted c = g + d
            let c = '?';
            if (nv && nv.side === 'driver') c = k < nv.k ? gc : k === nv.k ? (nv.c === null ? 'none' : String(nv.c)) : '?';
            else if (judged) c = gc;
            parts.push(`run ${k} ${n.join('/')} count ${c}`);
        }
        return head + parts.join('; ');
    } catch (e) { return head + 'not read (' + String(e && e.message ? e.message : e).split('\n')[0] + ')'; }
}
// r.diag / r.msg for a live run; r.msg is an assertion MESSAGE only (every count / match stays on r.out or r.L)
function liveDiag(r, outDir) {
    const nv = guardNv(r.stdout);
    r.diag = nv ? guardDump(outDir, nv) : '';
    r.msg = r.out + (r.diag ? '\n' + r.diag : '');
    return r;
}
const emitDiag = (t, r) => { if (r.diag) t.diagnostic(r.diag); };
function a1Live(script) {
    const d = mkdtempSync(join(tmpdir(), 'ad-a1l-'));
    try {
        writeFileSync(join(d, 'driver.js'), A1_LIVE_DRIVER);
        // d is cwd, TMPDIR and the driver dir at once (no drv/ / tmp/ split, no A3 check here): out sits in d, made by the tool
        const out = join(d, 'out');
        const r = capSync('bash', [script, '--node', process.execPath, '--runs', '2', '--zero', '--out', out, join(d, 'driver.js')], { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: d } }, 120000, `${AD_RUN} ${basename(script)}`);
        return liveDiag({ status: r.status, out: r.stdout + r.stderr, stdout: r.stdout }, out);
    } finally { rmSync(d, { recursive: true, force: true }); }
}
const A1_LIVE_TEETH = ['A1-live-control', [[A1_WIDE, A1_WIDE.replace(' ms +(', ' ms #(')]]];
test(`allocation-diff Q-A1 live (${process.version}): a real node's --trace-gc lines never read as "does not match the --trace-gc grammar"`, { skip }, (t) => {
    const r = a1Live(SCRIPT);
    emitDiag(t, r);
    assert.ok([0, 1, 2].includes(r.status), r.msg);
    assert.match(r.out, /^ {2}driver: run 1 young \d+/m, r.msg);
    assert.equal(count(r.out, 'does not match the --trace-gc grammar'), 0, r.msg);
});
test('allocation-diff Q-A1 live: must-fail control (a root whose grammar refuses every line) shows the grammar text on this node', { skip }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-a1c-'));
    try {
        const r = a1Live(variant(dir, A1_LIVE_TEETH[0], A1_LIVE_TEETH[1]));
        emitDiag(t, r);
        assert.equal(r.status, 2, r.msg);
        assert.ok(count(r.out, 'does not match the --trace-gc grammar') >= 1, r.msg);
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
// --- b63 lane g3 live rows (PLAN-b63-g3 ASSERTIONS A1-A3, A7-A9; ADDENDUM A2: tier DETERMINISTIC -- GC counts and exits
// on the runner's own node, no clock). The drivers are PLAN-b63-g3's "Drivers", inline. Every run: --node
// process.execPath, cwd = the driver's dir, TMPDIR = a fresh empty dir (A3: nothing left in it, the driver dir holds only
// driver.js). D-LIT sends ~19 MB of young literals through the 1 MB semi-space; on node v26.8.2 (V8 14.6) allocation-site
// pretenuring moves that site to old space, so without the script's --no-allocation-site-pretenuring pin it reads young
// 0, ZERO (the A5 mutant twin: measured on v26 only, skipped with the reason on other majors). The 18 / 19 window-edge flip
// lands on exit 2, accepted (A1: exit 1 or 2, never ZERO).
const G3_LIT = ["'use strict';", "const fs = require('fs');", 'function make(i) { return { a: i, b: i + 1, c: null }; }',
    'const keep = [];', 'for (let i = 0; i < 50000; i++) keep.push(make(i));', 'const ring = new Array(1024).fill(null);',
    'let rk = 0;', 'function hot(n) {', '  for (let i = 0; i < n; i++) {', '    const o = make(i);',
    '    if ((i & 1023) === 0) { ring[rk] = o; rk = (rk + 1) & 1023; }', '  }', '}', 'hot(20000);', 'hot(20000);',
    "fs.writeSync(1, '@@LITE-MARK start\\n');", 'hot(400000);', "fs.writeSync(1, '@@LITE-MARK end\\n');",
    'globalThis.sink = keep.length + ring.length;', ''].join('\n');
const G3_F64 = ["'use strict';", "const fs = require('fs');", 'function make(i) { return { a: i, b: i + 1, c: null }; }',
    'const keep = [];', 'for (let i = 0; i < 50000; i++) keep.push(make(i));', 'const f64 = new Float64Array(1024);',
    'function fill(n) {', '  for (let i = 0; i < n; i++) f64[i & 1023] = i * 0.5;', '}', 'for (let k = 0; k < 10; k++) fill(100000);',
    "fs.writeSync(1, '@@LITE-MARK start\\n');", 'fill(4000000);', "fs.writeSync(1, '@@LITE-MARK end\\n');",
    'globalThis.sink = keep.length + f64[7];', ''].join('\n');
// R20: an eval Worker allocates in the window; 'end' is written on its 'exit'
const G3_WORKER = ["'use strict';", "const fs = require('fs');", "const { Worker } = require('worker_threads');",
    "fs.writeSync(1, '@@LITE-MARK start\\n');", 'const w = new Worker(',
    "  'const ring = new Array(1024).fill(null);\\n' +", "  'for (let i = 0; i < 400000; i++) ring[i & 1023] = { a: i, b: i + 1 };\\n' +",
    "  'globalThis.sink = ring;\\n',", '  { eval: true });', "w.on('exit', () => { fs.writeSync(1, '@@LITE-MARK end\\n'); });", ''].join('\n');
// a child_process.fork() child inherits execArgv, so the guard preload (main thread there too) runs in it as well
const G3_FORK = ["'use strict';", "const fs = require('fs');", "if (process.argv[2] !== 'child') {",
    "  fs.writeSync(1, '@@LITE-MARK start\\n');", "  fs.writeSync(1, '@@LITE-MARK end\\n');",
    "  require('child_process').fork(__filename, ['child'], { stdio: 'inherit' });", '}', ''].join('\n');
const G3_SKIP = skip || (existsSync(process.execPath) ? false : 'process.execPath is not a file: no real node to run');
const G3_V26 = /^v26\./.test(process.version) ? false : 'the pretenuring teeth (a mutant reading D-LIT as ZERO) were measured on node v26.8.2 (V8 14.6) only; ' + process.version + ' skipped';
// the darwin twin: GREP_OPTIONS=-P makes BSD grep -c exit 2 (no -P support); the root's grep -c era read the counts empty
const G3_GOPT = (() => {
    if (G3_SKIP) return G3_SKIP;
    const r = spawnSync('grep', ['-c', 'x'], { input: '', env: { ...ENV, GREP_OPTIONS: '-P' } });
    return r.status === 2 ? false : 'GREP_OPTIONS=-P does not make this host\'s grep -c fail (exit ' + r.status + '; the twin needs BSD grep, darwin)';
})();
// base = N > 0: r.base = the D-F64 baseline line of runs 1..N (f64Base), read before the --out dir is removed
function g3Live(script, driver, args, env = {}, base = 0) {
    const d = mkdtempSync(join(tmpdir(), 'ad-g3l-'));
    try {
        const dd = join(d, 'drv'); const tmp = join(d, 'tmp');
        const out = join(d, 'out');   // a sibling of drv/ and tmp/ (A3's left / drv unchanged), made by the tool
        mkdirSync(dd); mkdirSync(tmp);
        writeFileSync(join(dd, 'driver.js'), driver);
        const r = capSync('bash', [script, '--node', process.execPath, ...args, '--out', out, join(dd, 'driver.js')], { encoding: 'utf8', cwd: dd, env: { ...ENV, TMPDIR: tmp, ...env } }, 120000, `${AD_RUN} ${basename(script)}`);
        const x = liveDiag({ status: r.status, out: r.stdout + r.stderr, stdout: r.stdout, L: r.stdout.split('\n'), left: readdirSync(tmp), drv: readdirSync(dd) }, out);
        if (base > 0) x.base = f64Base(out, r.stdout, base);
        return x;
    } finally { rmSync(d, { recursive: true, force: true }); }
}
// the head pin line (g3LitOk, l2Ok)
const G3_PIN_HEAD = 'mode    zero  runs 3  v8 flags ';
const G3_PIN_TAIL = ' --no-concurrent-recompilation --no-allocation-site-pretenuring';
// A1 on one D-LIT run, A3 on its dirs (the caller emits r.diag: g3LitOk has no t)
function g3LitOk(r) {
    assert.ok(r.status === 1 || r.status === 2, 'D-LIT exit ' + r.status + '\n' + r.msg);
    assert.equal(count(r.out, 'VERDICT ZERO'), 0, r.msg);
    assert.match(r.out, /^ {2}driver: run 1 young [1-9]/m, r.msg);
    assert.ok(r.L.some((l) => l.startsWith(G3_PIN_HEAD) && l.endsWith(G3_PIN_TAIL)), r.msg);
    assert.deepEqual(r.left, [], 'left in TMPDIR');
    assert.deepEqual(r.drv, ['driver.js']);
}
test('allocation-diff Q-RL-PRETEN live L1 (A1 + A3): D-LIT (a pretenurable literal site) --zero --runs 3, 3 invocations -> each exit 1 or 2, never ZERO, run 1 young >= 1, the pin in the head; TMPDIR empty', { skip: G3_SKIP }, (t) => {
    for (let k = 0; k < 3; k++) { const r = g3Live(SCRIPT, G3_LIT, ['--zero', '--runs', '3']); emitDiag(t, r); g3LitOk(r); }
});
test('allocation-diff Q-RL-PRETEN live L1 teeth (A5 mutant twin): the root minus the --no-allocation-site-pretenuring pin reads D-LIT as exit 0 VERDICT ZERO, and L1 fails on it', { skip: G3_SKIP || G3_V26 }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-g3t-'));
    try {
        const r = g3Live(variant(dir, 'M-preten-pin-live', M_PRETEN_PIN), G3_LIT, ['--zero', '--runs', '3']);
        emitDiag(t, r);
        assert.equal(r.status, 0, r.msg);
        assert.equal(r.L.filter((l) => l.startsWith('VERDICT ')).join('|'), 'VERDICT ZERO', r.msg);
        assert.throws(() => g3LitOk(r), assert.AssertionError);
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
// Q-B97-L2ROW (a): L2 passes on exit 0 ZERO, or on exit 2 whose ONLY NO-VERDICT is 'trace lost 1 GC line in run k (guard
// count c, trace c-1)' with the counts line still young 0,0,0 / old 0 (the A2 control stays proven). Returns 'zero' or
// 'guard1'; anything else throws AssertionError. Both branches: the head pin line, one counts line, A3.
const L2_COUNTS = /^ {2}driver: run 1 young 0, old 0 in the window; .*; young per run 0,0,0$/;
// s1-delta D4 (B3): the same "trace lost 1" class with judge()'s window-match suffixes; for d = 1 a refused delta >= 1 has
// a = 0, so the window suffix is ", window <delta>, after the fence 0" (delta canonical, >= 1) or ", window match a tie"
const L2_GUARD1 = /^ {2}NO-VERDICT -- driver: trace lost 1 GC line in run ([1-3]) \(guard count (\d+), trace (\d+)(?:, window [1-9]\d*, after the fence 0|, window match a tie)?\)$/;
// the HEAD (81cc8f6) L2_GUARD1, inlined: the parity half of the D4 fixtures below
const L2_GUARD1_HEAD = /^ {2}NO-VERDICT -- driver: trace lost 1 GC line in run ([1-3]) \(guard count (\d+), trace (\d+)\)$/;
function l2Ok(r) {
    const m = r.msg === undefined ? r.out : r.msg;
    assert.ok(r.L.some((l) => l.startsWith(G3_PIN_HEAD) && l.endsWith(G3_PIN_TAIL)), 'the head pin line\n' + m);
    assert.equal(r.L.filter((l) => L2_COUNTS.test(l)).length, 1, 'one counts line, young 0,0,0 / old 0\n' + m);
    assert.deepEqual([r.left, r.drv], [[], ['driver.js']], 'A3\n' + m);
    const v = r.L.filter((l) => l.startsWith('VERDICT ')).join('|');
    const nv = r.L.filter((l) => l.startsWith('  NO-VERDICT -- '));
    if (r.status === 0) {
        assert.equal(v, 'VERDICT ZERO', m);
        assert.equal(nv.length, 0, m);
        return 'zero';
    }
    if (r.status === 2) {
        assert.equal(v, 'VERDICT NO-VERDICT', m);
        assert.equal(nv.length, 1, 'exactly one NO-VERDICT line\n' + m);
        const x = L2_GUARD1.exec(nv[0]);
        assert.ok(x, 'the only NO-VERDICT is "trace lost 1 GC line"\n' + m);
        assert.equal(Number(x[3]), Number(x[2]) - 1, 'trace = guard count - 1\n' + m);
        return 'guard1';
    }
    assert.fail(`L2 exit ${r.status} (want 0 ZERO or 2 "trace lost 1 GC line")\n${m}`);
}
test('allocation-diff Q-RL-PRETEN live L2 (A2 control): D-F64 (no allocation in the window) --zero --runs 3 -> exit 0 VERDICT ZERO, or exit 2 whose only NO-VERDICT is "trace lost 1 GC line" (trace = count - 1; Q-B97-L2ROW (a)); young 0,0,0, old 0 either way', { skip: G3_SKIP }, (t) => {
    const r = g3Live(SCRIPT, G3_F64, ['--zero', '--runs', '3'], {}, 3);
    emitDiag(t, r);
    // Q-B100-BASEDIAG (a): the ONE baseline line, on every run (ZERO, guard1 or red), before l2Ok can throw
    t.diagnostic(r.base);
    assert.ok(r.base.startsWith('D-F64 baseline (') && !r.base.includes('\n'), r.base);
    const how = l2Ok(r);
    if (how === 'guard1') t.diagnostic('L2 accepted guard NO-VERDICT (Q-B97-L2ROW (a)): ' + r.L.find((l) => l.startsWith('  NO-VERDICT -- ')));
});
// AD-14 / AD-15 (this runner's own node; GC counts and exits, no clock): two branches of the guard's count that no
// other row reads. An outcome that is not named here is red.
//   AD-14 --minor-ms (young GCs are Minor Mark-Sweep). Node 22: exit 2, "the guard did not count" (count < trace:
//         its GCProfiler does not report these GCs as MinorMarkSweep). Other majors: exit 1 NONZERO, or liveLost1.
//   AD-15 process.exit(0) in the driver: 'beforeExit' never fires, so the 1st profiler is read on exit. Exit 0
//         ZERO, or liveLost1 with no window-match suffix (delta reads 0 after process.exit(), -h R6).
// liveLost1 = exit 2 whose ONLY NO-VERDICT is "trace lost 1 GC line" (trace = count - 1): one GC between the gcn
// write and the count read, the flake Q-B97-L2ROW (a) accepts in L2 above. A larger loss is red: one GC does not
// explain it.
const LIVE_V22 = /^v22\./.test(process.version);
const liveV = (r) => [r.status, r.L.filter((l) => l.startsWith('VERDICT ')).join('|'), r.L.filter((l) => l.startsWith('  NO-VERDICT -- ')).length];
function liveLost1(r, suffix) {
    assert.deepEqual(liveV(r), [2, 'VERDICT NO-VERDICT', 1], r.msg);
    const x = guardNv(r.stdout);
    assert.ok(x && x.c !== null && x.c === x.g + 1, 'the only NO-VERDICT is "trace lost 1 GC line"\n' + r.msg);
    if (!suffix) assert.ok(x.reason.endsWith(`trace ${x.g})`), 'no window-match suffix\n' + r.msg);
}
// the outcome of both twins, and of AD-14 on node 22
function liveUncounted(r) {
    assert.deepEqual(liveV(r), [2, 'VERDICT NO-VERDICT', 1], r.msg);
    const x = guardNv(r.stdout);
    assert.ok(x && x.c !== null && x.c < x.g, 'the only NO-VERDICT is "the guard did not count"\n' + r.msg);
}
function liveBase(r, head, countsRe) {
    assert.equal(r.L.filter((l) => l.startsWith(head)).length, 1, 'the head line\n' + r.msg);
    assert.equal(r.L.filter((l) => countsRe.test(l)).length, 1, 'the counts line\n' + r.msg);
    assert.deepEqual([r.left, r.drv], [[], ['driver.js']], 'A3\n' + r.msg);
}
function mmsOk(r) {
    liveBase(r, 'mode    zero  runs 2  v8 flags --minor-ms --trace-gc ', /^ {2}driver: run 1 young [1-9]\d* \[Minor Mark-Sweep x[1-9]\d*\], old 0 in the window; /);
    if (LIVE_V22) { liveUncounted(r); return; }
    if (r.status === 2) { liveLost1(r, true); return; }
    assert.deepEqual(liveV(r), [1, 'VERDICT NONZERO', 0], r.msg);
}
function pexitOk(r) {
    liveBase(r, 'mode    zero  runs 2  v8 flags --trace-gc ', /^ {2}driver: run 1 young 0, old 0 in the window; .*; young per run 0,0$/);
    if (r.status === 2) { liveLost1(r, false); return; }
    assert.deepEqual(liveV(r), [0, 'VERDICT ZERO', 0], r.msg);
}
const liveMms = (script) => g3Live(script, A1_LIVE_DRIVER, ['--zero', '--runs', '2', '--v8-flags', '--minor-ms']);
const livePexit = (script) => g3Live(script, G3_F64 + 'process.exit(0);\n', ['--zero', '--runs', '2']);
const LIVE_TEETH = [
    ['M-mms-uncounted', [["const t = st[i].gcType;\n    if (t === 'Scavenge' || t === 'MinorMarkSweep' ||", "const t = st[i].gcType;\n    if (t === 'Scavenge' ||"]]],
    ['M-pexit-uncounted', [['  if (gcnP !== null) n += gcnCount(gcnP.stop().statistics);\n', '']]],
];
const liveSaw = (r) => r.L.filter((l) => /^(VERDICT| {2}(NO-VERDICT|NONZERO|ZERO) --)/.test(l)).join(' / ');
function liveTwin(t, i, run, ok) {
    const dir = mkdtempSync(join(tmpdir(), 'ad-lvt-'));
    try {
        const r = run(variant(dir, ...LIVE_TEETH[i]));
        t.diagnostic(`${LIVE_TEETH[i][0]}: ${liveSaw(r)}`);
        liveUncounted(r);
        assert.deepEqual([r.left, r.drv], [[], ['driver.js']], 'A3\n' + r.msg);
        assert.throws(() => ok(r), assert.AssertionError);
    } finally { rmSync(dir, { recursive: true, force: true }); }
}
test('allocation-diff AD-14 live: D-YOUNG --zero --runs 2 --v8-flags --minor-ms -> NONZERO on Minor Mark-Sweep (or only "trace lost 1 GC line"); node 22: NO-VERDICT "the guard did not count"', { skip: G3_SKIP }, (t) => {
    const r = liveMms(SCRIPT);
    emitDiag(t, r); t.diagnostic(liveSaw(r));
    mmsOk(r);
});
test('allocation-diff AD-14 live twin (M-mms-uncounted, MinorMarkSweep out of gcnCount): NO-VERDICT "the guard did not count", the row fails', { skip: G3_SKIP || (LIVE_V22 ? 'node 22: the unmutated root already reads "the guard did not count" here, so the twin shows nothing' : false) }, (t) => {
    liveTwin(t, 0, liveMms, mmsOk);
});
test('allocation-diff AD-15 live: D-F64 ending in process.exit(0), --zero --runs 2 -> ZERO (or only "trace lost 1 GC line", no window-match suffix); young 0,0, old 0', { skip: G3_SKIP }, (t) => {
    const r = livePexit(SCRIPT);
    emitDiag(t, r); t.diagnostic(liveSaw(r));
    pexitOk(r);
});
test('allocation-diff AD-15 live twin (M-pexit-uncounted, the 1st profiler not read on exit): NO-VERDICT "the guard did not count", the row fails', { skip: G3_SKIP }, (t) => {
    liveTwin(t, 1, livePexit, pexitOk);
});
// the canned pin (no spawn): fixtures from the b96 CI sighting (.handoff/evidence/b96-ci/137420421262-ubuntu-node26-failed.log
// :4928-4936, verbatim; its cut first line taken from a local node v26.8.2 run's head line 1)
const L2_CI = ['allocation-diff  node v26.8.2  /opt/homebrew/bin/node  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)',
    'driver  /tmp/ad-g3l-Rdz7Mc/drv/driver.js  sha256/8 157c4dc3',
    'mode    zero  runs 3  v8 flags --trace-gc --min-semi-space-size=1 --max-semi-space-size=1 --no-concurrent-recompilation --no-allocation-site-pretenuring',
    '',
    '  driver: run 1 young 0, old 0 in the window; 12 GC line(s) before the fence, 6 after end; young per run 0,0,0',
    '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 13, trace 12)',
    '',
    'VERDICT NO-VERDICT', ''].join('\n');
const L2_CI_NV = '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 13, trace 12)';
const L2_CI_COUNTS = '  driver: run 1 young 0, old 0 in the window; 12 GC line(s) before the fence, 6 after end; young per run 0,0,0';
// exact-once edits on a fixture text (split / join: no `$` expansion); an anchor matching 0 or > 1 times is a row error
function l2Edit(text, edits) {
    let s = text;
    for (const [from, to] of edits) {
        if (count(s, from) !== 1) throw new Error(`l2Edit anchor matched ${count(s, from)} times: ${from}`);
        s = s.split(from).join(to);
    }
    return s;
}
const l2Fx = (status, edits = [], extra = {}) => { const out = l2Edit(L2_CI, edits); return { status, out, L: out.split('\n'), left: [], drv: ['driver.js'], ...extra }; };
const L2_ZERO = [[L2_CI_NV, '  ZERO -- no young GC in the window (every run equal to run 1)'], ['VERDICT NO-VERDICT', 'VERDICT ZERO']];
const l2Reason = (why) => [[L2_CI_NV, '  NO-VERDICT -- driver: ' + why]];
const l2Young = (per) => [[L2_CI_COUNTS, L2_CI_COUNTS.replace('young per run 0,0,0', 'young per run ' + per)]];
const L2_PASS = [
    ['the CI sighting verbatim', l2Fx(2), 'guard1'],
    ['run 3 (guard count 14, trace 13)', l2Fx(2, l2Reason('trace lost 1 GC line in run 3 (guard count 14, trace 13)')), 'guard1'],
    ['a ZERO run', l2Fx(0, L2_ZERO), 'zero'],
    // s1-delta D4 (L2_D4: the HEAD L2_GUARD1 refuses both)
    ['D4 window text (window 1, after the fence 0)', l2Fx(2, l2Reason('trace lost 1 GC line in run 1 (guard count 13, trace 12, window 1, after the fence 0)')), 'guard1'],
    ['D4 tie text, run 2', l2Fx(2, l2Reason('trace lost 1 GC line in run 2 (guard count 13, trace 12, window match a tie)')), 'guard1'],
];
const L2_D4 = L2_PASS.slice(-2);
const L2_FAIL = [
    ['(i) old-generation reason', l2Fx(2, l2Reason('old-generation GC in the window in run 1 (Mark-Compact)'))],
    ['(i) no guard count', l2Fx(2, l2Reason('no guard count in run 1'))],
    ['(ii) trace lost 2 GC lines', l2Fx(2, l2Reason('trace lost 2 GC lines in run 1 (guard count 14, trace 12)'))],
    ['(iii) young per run 1,0,0', l2Fx(2, l2Young('1,0,0'))],
    ['(iii) young per run 0,1,0', l2Fx(2, l2Young('0,1,0'))],
    ['(iii) young per run 0,0,1', l2Fx(2, l2Young('0,0,1'))],
    ['(iii) run 1 young 1', l2Fx(2, [[L2_CI_COUNTS, L2_CI_COUNTS.replace('run 1 young 0, old 0', 'run 1 young 1 [Scavenge 1], old 0')]])],
    ['(iii) run 1 old 1', l2Fx(2, [[L2_CI_COUNTS, L2_CI_COUNTS.replace('old 0 in the window', 'old 1 in the window')]])],
    ['(iv) the guard did not count', l2Fx(2, l2Reason('1 GC line in run 1 the guard did not count (guard count 12, trace 13)'))],
    ['trace != count - 1 (13, 11)', l2Fx(2, l2Reason('trace lost 1 GC line in run 1 (guard count 13, trace 11)'))],
    ['status 1', l2Fx(1)],
    ['status 2 with VERDICT ZERO', l2Fx(2, [['VERDICT NO-VERDICT', 'VERDICT ZERO']])],
    ['the head pin line missing', l2Fx(2, [[' --no-concurrent-recompilation --no-allocation-site-pretenuring\n', ' --no-concurrent-recompilation\n']])],
    ['left non-empty', l2Fx(2, [], { left: ['allocation-diff.Ab12Cd'] })],
    ['drv not only driver.js', l2Fx(0, L2_ZERO, { drv: ['driver.js', 'x'] })],
    ['status 0 with VERDICT NO-VERDICT (no NO-VERDICT line)', l2Fx(0, [L2_ZERO[0]])],
    ['status 0, VERDICT ZERO, a NO-VERDICT line', l2Fx(0, [L2_ZERO[1]])],
    ['two NO-VERDICT lines', l2Fx(2, [[L2_CI_NV, L2_CI_NV + '\n' + L2_CI_NV.replace('run 1 (guard count 13, trace 12)', 'run 2 (guard count 13, trace 12)')]])],
    // s1-delta D4 mis-shapes: an accepted shape (a 1 >= d), window 0, a leading zero, 2 lines with a tie, a tail, trace != count - 1
    ['D4 window 1, after the fence 1 (judge accepts that run)', l2Fx(2, l2Reason('trace lost 1 GC line in run 1 (guard count 13, trace 12, window 1, after the fence 1)'))],
    ['D4 window 0, after the fence 0', l2Fx(2, l2Reason('trace lost 1 GC line in run 1 (guard count 13, trace 12, window 0, after the fence 0)'))],
    ['D4 window 01', l2Fx(2, l2Reason('trace lost 1 GC line in run 1 (guard count 13, trace 12, window 01, after the fence 0)'))],
    ['D4 tie, 2 GC lines', l2Fx(2, l2Reason('trace lost 2 GC lines in run 1 (guard count 14, trace 12, window match a tie)'))],
    ['D4 tie with a tail', l2Fx(2, l2Reason('trace lost 1 GC line in run 1 (guard count 13, trace 12, window match a tie) x'))],
    ['D4 window, trace != count - 1 (13, 11)', l2Fx(2, l2Reason('trace lost 1 GC line in run 1 (guard count 13, trace 11, window 1, after the fence 0)'))],
];
test(`allocation-diff Q-B97-L2ROW canned pin (no spawn): l2Ok -> ${L2_PASS.length} fixtures pass ('guard1' / 'zero'), ${L2_FAIL.length} throw AssertionError (another reason, 2 lines lost, young > 0, uncounted, trace != count - 1, status, verdict, head pin, A3, two NO-VERDICT)`, (t) => {
    for (const [n, fx, want] of L2_PASS) assert.equal(l2Ok(fx), want, n);
    for (const [n, fx] of L2_FAIL) {
        assert.throws(() => l2Ok(fx), (e) => { t.diagnostic(`refused ${n}: ${e.message.split('\n')[0]}`); return e instanceof assert.AssertionError; }, n);
    }
});
// parity: the HEAD ccd531f L2 body (test/allocation-diff.test.mjs :1330-1333), inlined: it fails the CI fixture the new row accepts
function l2Strict(r) {
    assert.equal(r.status, 0, r.out);
    assert.equal(r.L.filter((l) => l.startsWith('VERDICT ')).join('|'), 'VERDICT ZERO', r.out);
    assert.ok(r.L.some((l) => /^ {2}driver: run 1 young 0, old 0 in the window; .*; young per run 0,0,0$/.test(l)), r.out);
    assert.deepEqual([r.left, r.drv], [[], ['driver.js']]);
}
test('allocation-diff Q-B97-L2ROW parity (no spawn): the HEAD strict L2 body throws on the CI sighting and passes the ZERO fixture; l2Ok accepts both', () => {
    assert.throws(() => l2Strict(l2Fx(2)), assert.AssertionError);
    l2Strict(l2Fx(0, L2_ZERO));
    assert.deepEqual([l2Ok(l2Fx(2)), l2Ok(l2Fx(0, L2_ZERO))], ['guard1', 'zero']);
});
test('allocation-diff s1-delta D4 L2 parity (no spawn): the HEAD L2_GUARD1 refuses both D4 fixtures l2Ok accepts; the CI sighting text matches both regexes', () => {
    assert.equal(L2_D4.length, 2);
    for (const [n, fx] of L2_D4) {
        const nv = fx.L.filter((l) => l.startsWith('  NO-VERDICT -- '));
        assert.equal(nv.length, 1, n);
        assert.equal(L2_GUARD1_HEAD.test(nv[0]), false, n);
        assert.equal(L2_GUARD1.test(nv[0]), true, n);
        assert.equal(l2Ok(fx), 'guard1', n);
    }
    assert.deepEqual([L2_GUARD1_HEAD.test(L2_CI_NV), L2_GUARD1.test(L2_CI_NV)], [true, true]);
});
// guardNv pins (no spawn): judge()'s 3 guard grammars, singular and plural; the first guard line wins; others -> null
const GNV_PARSE = [
    ['  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 13, trace 12)', { side: 'driver', k: 1, c: 13, g: 12 }],
    ['  NO-VERDICT -- after: trace lost 2 GC lines in run 3 (guard count 14, trace 12)', { side: 'after', k: 3, c: 14, g: 12 }],
    ['  NO-VERDICT -- before: 1 GC line in run 2 the guard did not count (guard count 12, trace 13)', { side: 'before', k: 2, c: 12, g: 13 }],
    ['  NO-VERDICT -- driver: 3 GC lines in run 1 the guard did not count (guard count 0, trace 3)', { side: 'driver', k: 1, c: 0, g: 3 }],
    ['  NO-VERDICT -- driver: no guard count in run 2', { side: 'driver', k: 2, c: null, g: null }],
    // s1-delta D4: the two suffixed "trace lost" texts (GNV_D4: the HEAD GNV_LOST reads each as null)
    ['  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6, window 1, after the fence 0)', { side: 'driver', k: 1, c: 7, g: 6 }],
    ['  NO-VERDICT -- after: trace lost 2 GC lines in run 2 (guard count 8, trace 6, window 1, after the fence 12)', { side: 'after', k: 2, c: 8, g: 6 }],
    ['  NO-VERDICT -- before: trace lost 3 GC lines in run 1 (guard count 9, trace 6, window match a tie)', { side: 'before', k: 1, c: 9, g: 6 }],
];
const GNV_D4 = GNV_PARSE.slice(-3).map((x) => x[0]);
// the HEAD (81cc8f6) GNV_LOST, inlined: the parity half of the D4 rows above
const GNV_LOST_HEAD = /^trace lost (\d+) GC (lines?) in run (\d+) \(guard count (\d+), trace (\d+)\)$/;
const GNV_NULL = [
    '  NO-VERDICT -- driver: old-generation GC in the window in run 1 (Mark-Compact)',
    '  NO-VERDICT -- driver: unparseable --trace-gc output in run 1: @@LITE-MARK gcn given twice',
    '  NO-VERDICT -- driver: trace lost 1 GC lines in run 1 (guard count 13, trace 12)',
    '  NO-VERDICT -- driver: trace lost 2 GC line in run 1 (guard count 14, trace 12)',
    '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 13, trace 12',
    '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 13, trace 12) x',
    '  NO-VERDICT -- driver: 1 GC lines in run 1 the guard did not count (guard count 12, trace 13)',
    '  NO-VERDICT -- driver: no guard count in run 2 ',
    '   NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 13, trace 12)',
    '  driver: trace lost 1 GC line in run 1 (guard count 13, trace 12)',
    // s1-delta D4 near-misses: window 0 (judge prints the plain text then), a leading zero, a missing part, a tail, both
    // suffixes, no comma, a suffix on the uncounted / no-count grammars (judge never prints those)
    '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6, window 0, after the fence 0)',
    '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6, window 01, after the fence 0)',
    '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6, window 1, after the fence 00)',
    '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6, window 1, after the fence)',
    '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6, window 1)',
    '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6, window NV, after the fence 0)',
    '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6, window match a tie) x',
    '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6, window match a tie, window 1, after the fence 0)',
    '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6 window match a tie)',
    '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6, window match a tie',
    '  NO-VERDICT -- driver: trace lost 1 GC lines in run 1 (guard count 7, trace 6, window match a tie)',
    '  NO-VERDICT -- driver: 1 GC line in run 1 the guard did not count (guard count 5, trace 6, window match a tie)',
    '  NO-VERDICT -- driver: no guard count in run 1 (window match a tie)',
];
test(`allocation-diff guardNv pins (no spawn): ${GNV_PARSE.length} guard reasons parse (singular / plural, all 3 grammars, the 2 D4 suffixes), the first guard line wins, ${GNV_NULL.length} non-guard / near-miss lines -> null`, () => {
    for (const [l, want] of GNV_PARSE) {
        assert.deepEqual(guardNv(`head\n${l}\n\nVERDICT NO-VERDICT\n`), { ...want, reason: l.slice(l.indexOf(': ') + 2) }, l);
    }
    // parity: the HEAD regex reads none of the D4 texts (HEAD's guardNv read them as null, so the T6 control's guard skip did not fire)
    assert.equal(GNV_D4.length, 3);
    for (const l of GNV_D4) assert.equal(GNV_LOST_HEAD.test(l.slice(l.indexOf(': ') + 2)), false, l);
    for (const l of GNV_NULL) assert.equal(guardNv(`head\n${l}\n\nVERDICT NO-VERDICT\n`), null, l);
    const two = `${GNV_NULL[0]}\n${GNV_PARSE[1][0]}\n${GNV_PARSE[0][0]}\n`;
    assert.equal(guardNv(two).side, 'after', 'the first GUARD line, after a non-guard one');
    assert.equal(guardNv(''), null);
});
// --- b100 Q-B100-BASEDIAG (a) canned pins (no spawn). The raw fixture = run 1 of the CI dump (run 45133611956, ubuntu
// node v26.13.1, the L2 row: .handoff/evidence/b100-ci/DUMP-run45133611956-ubuntu-node26-L2.txt): its lines 5-16 verbatim
// (the dump starts 3 lines before `end`); lines 1-4 are GC lines the dump cut, rebuilt in the same shape (the dump's
// counts line: before start 6, marks at line start 7 end 8 gcn 15 of 16).
const F64_GC = (ms, v) => `[3171108:0x2f326000]       ${ms} ms: Scavenge ${v} MB, pooled: 0.0 MB, 1.00 / 0.00 ms (average mu = 1.000, current mu = 1.000) allocation failure; `;
const F64_L73 = '[3171108:0x2f326000]       73 ms: Scavenge 8.2 (10.3) -> 7.3 (10.3) MB, pooled: 0.0 MB, 0.23 / 0.00 ms (average mu = 1.000, current mu = 1.000) allocation failure; ';
const F64_RAW = [F64_GC(44, '6.0 (7.5) -> 5.9 (7.8)'), F64_GC(46, '6.3 (7.8) -> 6.1 (8.0)'), F64_GC(48, '6.6 (8.0) -> 6.4 (8.3)'), F64_GC(50, '6.9 (8.3) -> 6.8 (8.8)'),
    '[3171108:0x2f326000]       52 ms: Scavenge 7.1 (8.8) -> 7.1 (9.0) MB, pooled: 0.0 MB, 1.92 / 0.00 ms (average mu = 1.000, current mu = 1.000) allocation failure; ',
    '[3171108:0x2f326000]       54 ms: Scavenge 7.5 (9.0) -> 7.2 (9.8) MB, pooled: 0.0 MB, 1.48 / 0.00 ms (average mu = 1.000, current mu = 1.000) allocation failure; ',
    '@@LITE-MARK start', '@@LITE-MARK end',
    '[3171108:0x2f326000]       63 ms: Scavenge 8.1 (10.3) -> 7.3 (10.3) MB, pooled: 0.0 MB, 0.48 / 0.00 ms (average mu = 1.000, current mu = 1.000) allocation failure; ',
    '[3171108:0x2f326000]       65 ms: Scavenge 8.2 (10.3) -> 7.3 (10.3) MB, pooled: 0.0 MB, 0.28 / 0.00 ms (average mu = 1.000, current mu = 1.000) allocation failure; ',
    '[3171108:0x2f326000]       67 ms: Scavenge 8.2 (10.3) -> 7.3 (10.3) MB, pooled: 0.0 MB, 0.20 / 0.00 ms (average mu = 1.000, current mu = 1.000) allocation failure; ',
    '[3171108:0x2f326000]       69 ms: Scavenge 8.2 (10.3) -> 7.3 (10.3) MB, pooled: 0.0 MB, 0.19 / 0.00 ms (average mu = 1.000, current mu = 1.000) allocation failure; ',
    '[3171108:0x2f326000]       71 ms: Scavenge 8.2 (10.3) -> 7.3 (10.3) MB, pooled: 0.0 MB, 0.18 / 0.00 ms (average mu = 1.000, current mu = 1.000) allocation failure; ',
    F64_L73, '@@LITE-MARK gcn', F64_L73].join('\n') + '\n';
// the HEAD (6643647) guardDump body, inlined verbatim: the before of the gcStretch factoring
function guardDumpHead(outDir, nv) {
    const head = `guard NO-VERDICT dump (${process.version} ${process.platform}/${process.arch}): ${nv.reason}`;
    const p = join(outDir, 'raw', nv.side, `run.${nv.k}.txt`);
    let txt;
    try { txt = readFileSync(p, 'latin1'); } catch (e) { return `${head}\nraw file missing or unreadable: ${p} (${e && e.code ? e.code : String(e)})`; }
    const L = txt.split('\n');
    if (L.length && L[L.length - 1] === '') L.pop();
    const n = [0, 0, 0, 0], at = [0, 0, 0];   // at: 1-based line of each mark, in order; 0 = none
    let seg = 0;
    for (let i = 0; i < L.length; i++) {
        if (seg < 3 && L[i] === GNV_MARKS[seg]) { at[seg] = i + 1; seg++; continue; }
        if (GNV_GC.test(L[i])) n[seg]++;
    }
    const sh = (x) => (x === null ? 'none' : String(x));
    const cnt = `GC lines: before start ${n[0]}, start..end ${n[1]}, end..gcn ${n[2]}, after gcn ${n[3]} | guard count ${sh(nv.c)}, trace ${sh(nv.g)}` +
        ` | marks at line start ${at[0] || 'none'} end ${at[1] || 'none'} gcn ${at[2] || 'none'} of ${L.length} | ${p}`;
    const from = at[1] ? Math.max(0, at[1] - 1 - 3) : Math.max(0, L.length - 60);
    const tail = L.slice(from, from + 60).map((l) => (l.length > 200 ? l.slice(0, 200) : l));
    const cut = L.length - from - tail.length;
    return [head, cnt, ...(at[1] ? [] : ['(no @@LITE-MARK end line: the last lines follow)']), ...tail, ...(cut > 0 ? [`(${cut} more line(s) cut)`] : [])].join('\n');
}
// an --out dir whose raw/driver holds run.<k>.txt = texts[k - 1] (null = no file); fn(out) runs, the dir is removed
function withRaw(texts, fn) {
    const d = mkdtempSync(join(tmpdir(), 'ad-f64-'));
    try {
        const rd = join(d, 'out', 'raw', 'driver');
        mkdirSync(rd, { recursive: true });
        texts.forEach((x, i) => { if (x !== null) writeFileSync(join(rd, `run.${i + 1}.txt`), x); });
        return fn(join(d, 'out'));
    } finally { rmSync(d, { recursive: true, force: true }); }
}
const F64_RAW_NOEND = l2Edit(F64_RAW, [['@@LITE-MARK end\n', '']]);
const F64_RAW_NOGCN = l2Edit(F64_RAW, [['@@LITE-MARK gcn\n', '']]);
test('allocation-diff guardDump after the gcStretch factoring (no spawn): byte-identical to the HEAD body on the CI raw, no end, no gcn, a 70-line raw (tail cut, a 250-char line) and a missing file; the CI counts line', () => {
    const long = ['@@LITE-MARK start', '@@LITE-MARK end', ...Array.from({ length: 66 }, (_, i) => (i === 5 ? 'x'.repeat(250) : F64_L73)), '@@LITE-MARK gcn', F64_L73].join('\n') + '\n';
    const nvs = [guardNv(L2_CI), guardNv(l2Edit(L2_CI, l2Reason('no guard count in run 1'))), guardNv(l2Edit(L2_CI, l2Reason('trace lost 1 GC line in run 2 (guard count 13, trace 12)')))];
    assert.deepEqual(nvs.map((x) => x && x.k), [1, 1, 2]);
    let n = 0;
    for (const texts of [[F64_RAW], [F64_RAW_NOEND], [F64_RAW_NOGCN], [long], [null], [F64_RAW, null]]) {
        withRaw(texts, (out) => {
            for (const nv of nvs) { assert.equal(guardDump(out, nv), guardDumpHead(out, nv)); n++; }
        });
    }
    assert.equal(n, 18);
    withRaw([F64_RAW], (out) => {
        const D = guardDump(out, nvs[0]).split('\n');
        assert.equal(D[1], 'GC lines: before start 6, start..end 0, end..gcn 6, after gcn 1 | guard count 13, trace 12 | marks at line start 7 end 8 gcn 15 of 16 | ' + join(out, 'raw', 'driver', 'run.1.txt'));
    });
});
test('allocation-diff D-F64 baseline line (Q-B100-BASEDIAG (a), no spawn): the CI raw -> "run 1 6/0/6/1 count 13"; g / ? / none per run; raw missing; a missing mark prints no number; one line, never throws', () => {
    const H = `D-F64 baseline (${process.version} ${process.platform}/${process.arch}): `;
    const C2 = l2Edit(L2_CI, l2Reason('trace lost 1 GC line in run 2 (guard count 13, trace 12)'));
    const cases = [
        ['the CI sighting (run 1 NO-VERDICT, runs 2 / 3 not written)', [F64_RAW, null, null], L2_CI, 'run 1 6/0/6/1 count 13; run 2 raw missing; run 3 raw missing'],
        ['the CI sighting, 3 raws: runs after the NO-VERDICT run -> ?', [F64_RAW, F64_RAW, F64_RAW], L2_CI, 'run 1 6/0/6/1 count 13; run 2 6/0/6/1 count ?; run 3 6/0/6/1 count ?'],
        ['the NO-VERDICT in run 2: run 1 -> g', [F64_RAW, F64_RAW, F64_RAW], C2, 'run 1 6/0/6/1 count 12; run 2 6/0/6/1 count 13; run 3 6/0/6/1 count ?'],
        ['a ZERO run: every run -> g', [F64_RAW, F64_RAW, F64_RAW], l2Edit(L2_CI, L2_ZERO), 'run 1 6/0/6/1 count 12; run 2 6/0/6/1 count 12; run 3 6/0/6/1 count 12'],
        ['no guard count in run 1 -> none', [F64_RAW, F64_RAW, null], l2Edit(L2_CI, l2Reason('no guard count in run 1')), 'run 1 6/0/6/1 count none; run 2 6/0/6/1 count ?; run 3 raw missing'],
        ['a non-guard NO-VERDICT -> ? everywhere', [F64_RAW, F64_RAW, F64_RAW], l2Edit(L2_CI, l2Reason('old-generation GC in the window in run 2 (Mark-Compact)')), 'run 1 6/0/6/1 count ?; run 2 6/0/6/1 count ?; run 3 6/0/6/1 count ?'],
        // s1-delta D5 (B3): a run accepted as count = g + d -> its note's count, never g (HEAD printed 12 there)
        ['an accepted run 2 (note: guard count 13 = trace 12 + 1), ZERO -> run 2 count 13', [F64_RAW, F64_RAW, F64_RAW], l2Edit(L2_CI, [...L2_ZERO, [L2_CI_COUNTS, L2_CI_COUNTS + '\n  driver: run 2 guard count 13 = trace 12 + 1 GC line after the exit fence (window 1)']]), 'run 1 6/0/6/1 count 12; run 2 6/0/6/1 count 13; run 3 6/0/6/1 count 12'],
        ['an accepted run 1, the NO-VERDICT in run 2 -> run 1 count 13', [F64_RAW, F64_RAW, F64_RAW], l2Edit(C2, [[L2_CI_COUNTS, L2_CI_COUNTS + '\n  driver: run 1 guard count 13 = trace 12 + 1 GC line after the exit fence (window 2)']]), 'run 1 6/0/6/1 count 13; run 2 6/0/6/1 count 13; run 3 6/0/6/1 count ?'],
        ['fail-closed control: no gcn mark / no end mark -> the mark named, no number', [F64_RAW_NOGCN, F64_RAW_NOEND, F64_RAW], l2Edit(L2_CI, L2_ZERO), 'run 1 no @@LITE-MARK gcn; run 2 no @@LITE-MARK end; run 3 6/0/6/1 count 12'],
    ];
    for (const [what, texts, stdout, want] of cases) withRaw(texts, (out) => assert.equal(f64Base(out, stdout, 3), H + want, what));
    // the fail-closed control has teeth: its entries hold no digit at all past the run index
    withRaw([F64_RAW_NOGCN], (out) => {
        const e = f64Base(out, L2_CI, 1).slice(H.length);
        assert.equal(e, 'run 1 no @@LITE-MARK gcn');
        assert.doesNotMatch(e.slice('run 1 '.length), /\d/);
    });
    // never throws: no dir, no stdout, a directory where the raw file should be
    assert.equal(f64Base(undefined, undefined, 2), H + 'run 1 raw missing; run 2 raw missing');
    withRaw([], (out) => { mkdirSync(join(out, 'raw', 'driver', 'run.1.txt')); assert.equal(f64Base(out, null, 1), H + 'run 1 raw missing'); });
    for (const [, texts, stdout] of cases) withRaw(texts, (out) => assert.ok(!f64Base(out, stdout, 3).includes('\n')));
});
// A8 (R20): the preload returns at once in a Worker (no fence, no count); the Worker's trace lines reach the trace only.
// No t.diagnostic of r.diag here (b98 U8c T3 exemption): "the guard did not count" is this row's EXPECTED reason (D-WORKER
// by design), not a guard sighting; r.msg still carries the dump into a failure message.
function g3WorkerOk(script) {
    const r = g3Live(script, G3_WORKER, ['--zero', '--runs', '2']);
    assert.equal(r.status, 2, r.msg);
    const nv = r.L.filter((l) => l.startsWith('  NO-VERDICT -- driver: '));
    assert.equal(nv.length, 1, r.msg);
    assert.ok(nv[0].includes(' the guard did not count (guard count '), nv[0]);
    assert.equal(count(nv[0], '@@LITE-MARK gcn'), 0, nv[0]);
}
test('allocation-diff R20 live (A8): D-WORKER (a Worker allocating in the window) --zero --runs 2 -> exit 2, NO-VERDICT "the guard did not count", never a @@LITE-MARK gcn reason', { skip: G3_SKIP }, () => {
    g3WorkerOk(SCRIPT);
});
test('allocation-diff R20 live: revert check (M-worker, the main-thread line deleted: the Worker writes its own gcn) fails the row', { skip: G3_SKIP }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-g3w-'));
    try {
        const p = variant(dir, 'M-worker-live', M_WORKER);
        assert.throws(() => g3WorkerOk(p), (e) => { if (capErr(e)) throw e; t.diagnostic('M-worker: ' + e.message.split('\n')[0]); return e instanceof assert.AssertionError; });
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
// b98 U8c T6: the dump reads the right --out file (D-WORKER's NO-VERDICT is a guard reason by design); control: an L2 run
// that read ZERO has r.diag ''
test('allocation-diff guard NO-VERDICT dump live (b98 U8c, Q-B97-L2FIX (a)): D-WORKER --zero --runs 2 -> r.diag has the header, "the guard did not count", a @@LITE-MARK end line and the counts line; an L2 ZERO run -> r.diag empty', { skip: G3_SKIP }, (t) => {
    const r = g3Live(SCRIPT, G3_WORKER, ['--zero', '--runs', '2']);
    assert.ok(r.diag.startsWith('guard NO-VERDICT dump ('), r.msg);
    const D = r.diag.split('\n');
    assert.ok(D[0].includes('the guard did not count'), r.msg);
    assert.equal(D.filter((l) => l === '@@LITE-MARK end').length, 1, r.msg);
    assert.equal(D.filter((l) => l.startsWith('GC lines: before start ')).length, 1, r.msg);
    t.diagnostic('T6 dump (D-WORKER, the expected reason, not a sighting):\n' + r.diag);
    const z = g3Live(SCRIPT, G3_F64, ['--zero', '--runs', '3']);
    if (guardNv(z.stdout)) { emitDiag(t, z); t.skip('control not measured: this L2 run itself read a guard NO-VERDICT'); return; }
    assert.equal(z.L.filter((l) => l.startsWith('VERDICT ')).join('|'), 'VERDICT ZERO', z.msg);
    assert.equal(z.diag, '', z.msg);
});
// A9 control: a fork() child's guard is a second main thread, with or without the R20 line (documented, unchanged)
test('allocation-diff R20 live control (A9): D-FORK (fork() after end) -> exit 2, "@@LITE-MARK gcn given twice", on the root and on M-worker', { skip: G3_SKIP }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-g3f-'));
    try {
        for (const p of [SCRIPT, variant(dir, 'M-worker-fork', M_WORKER)]) {
            const r = g3Live(p, G3_FORK, ['--zero', '--runs', '2']);
            emitDiag(t, r);
            assert.equal(r.status, 2, r.msg);
            assert.equal(r.L.filter((l) => l === '  NO-VERDICT -- driver: unparseable --trace-gc output in run 1: @@LITE-MARK gcn given twice').length, 1, r.msg);
        }
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
// A7 (R8, darwin): GREP_OPTIONS=-P with the host's real grep first on PATH; D-YOUNG (A1_LIVE_DRIVER) still NONZERO
function g3GoptOk(script, t) {
    const r = g3Live(script, A1_LIVE_DRIVER, ['--zero', '--runs', '2'], { GREP_OPTIONS: '-P' });
    emitDiag(t, r);
    assert.equal(r.status, 1, r.msg);
    assert.equal(r.L.filter((l) => l.startsWith('VERDICT ')).join('|'), 'VERDICT NONZERO', r.msg);
    assert.match(r.out, /^ {2}driver: run 1 young [1-9]\d* \[[^\]]*\], old 0 in the window; /m, r.msg);
}
test('allocation-diff R8 live (A7): GREP_OPTIONS=-P (grep -c exits 2) -> D-YOUNG --zero --runs 2 still exit 1 VERDICT NONZERO, old 0', { skip: G3_GOPT }, (t) => {
    g3GoptOk(SCRIPT, t);
});
test('allocation-diff R8 live: revert check (M-r8, ycount back on grep -c: young read empty, ZERO) fails the row', { skip: G3_GOPT }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-g3g-'));
    try {
        const p = variant(dir, 'M-r8-live', M_R8);
        assert.throws(() => g3GoptOk(p, t), (e) => { if (capErr(e)) throw e; t.diagnostic('M-r8: ' + e.message.split('\n')[0]); return e instanceof assert.AssertionError; });
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('allocation-diff -h: the A4 Driver-contract paragraph (scalar replacement is not an allocation), each phrase once', { skip }, () => {
    withRig((g) => {
        const h = g.run(SCRIPT, ['-h']);
        assert.equal(h.status, 2, h.out);
        for (const s of ['An allocation TurboFan scalar-replaces is not an allocation', '`keep[i & 1023] = hot(i)`', 'correct measurement there: the optimized code does not allocate']) {
            assert.equal(count(h.stdout, s), 1, `-h must hold "${s}" exactly once\n${h.stdout}`);
        }
        const L = h.stdout.split('\n');
        assert.ok(L.indexOf('  the objects reachable: `keep[i & 1023] = hot(i)`.') > L.findIndex((l) => l.startsWith('Driver contract: ')), 'the paragraph sits after the Driver contract line');
        assert.ok(L.indexOf('  the objects reachable: `keep[i & 1023] = hot(i)`.') < L.findIndex((l) => l.startsWith('Guard: gcn.cjs')), 'the paragraph sits inside the Driver contract section');
    });
});

// --- b100 Q-ADZ-NC (PLAN-GA TASK 4, ASSERTION 3): this file's OWN fake node + canned traces (a JS port of the GA-B1a
// golden cells.sh, .handoff/frozen/b100-ga/golden/: the self-test's LS / LMC lines and win / rep / mkd shapes), matrix M
// = 13 cells at --runs 3 plus -h. The fake node: --version v26.8.2, a --v8-options list, else (a run) a per-driver-dir run
// counter n, cat ./trace.<n>.txt or ./trace.txt, and (with --require) the guard count on fd 3 (./count, else the GC lines
// of that trace before gcn). Parity: `git show 6643647:allocation-diff.sh` (sha256/8 d7a6ec3e, tag v1.1.1) vs the live
// root, same rig, same paths: 10 cells byte-identical (stdout, stderr, exit); the 3 --zero null-control cells differ in
// exactly the reason (and for 311,312,312 the verdict) line; -h in exactly the ZN_HELP lines. History pin: skipped
// when 6643647 is unreachable, FAILS under CI_STRICT (CI=true).
const ZN_SHA = '6643647';
const ZN_SHA8 = 'd7a6ec3e';
const CI_STRICT = process.env.CI === 'true';
const PKG = dirname(SCRIPT);
const GITENV = (() => { const e = { ...ENV }; for (const k of Object.keys(e)) if (k.startsWith('GIT_')) delete e[k]; return e; })();
const haveZn = skip ? 'POSIX hosts only' : (capSync('git', ['cat-file', '-e', `${ZN_SHA}^{commit}`], { cwd: PKG, env: GITENV }, 30000, 'git cat-file').status === 0 ? true : `commit ${ZN_SHA} not available (shallow clone?)`);
const ZN_SKIP = skip || (haveZn === true || CI_STRICT ? false : haveZn);
function znOldRoot(dir) {
    if (haveZn !== true) assert.fail(`${haveZn} (CI=true: a history row fails, never skips)`);
    const g = capSync('git', ['show', `${ZN_SHA}:allocation-diff.sh`], { cwd: PKG, env: GITENV, encoding: 'buffer' }, 30000, 'git show allocation-diff.sh');
    assert.equal(g.status, 0, `git show ${ZN_SHA}:allocation-diff.sh failed (CI_STRICT: an unreachable pin is a failure)`);
    assert.equal(createHash('sha256').update(g.stdout).digest('hex').slice(0, 8), ZN_SHA8);
    const p = join(dir, 'old-allocation-diff.sh');
    writeFileSync(p, g.stdout);
    chmodSync(p, 0o755);
    return p;
}
const ZN_LS = '[30520:0x7966000000]       39 ms: Scavenge 5.0 (6.1) -> 4.3 (6.6) MB, pooled: 0.0 MB, 0.48 / 0.00 ms (average mu = 1.000, current mu = 1.000) allocation failure; ';
const ZN_LMC = '[71888:0x78e8000000]       15 ms: Mark-Compact 4.5 (5.4) -> 4.0 (5.4) MB, pooled: 0.0 MB, 1.03 / 0.00 ms (average mu = 0.921, current mu = 0.921) testing; GC in old space requested';
const znRep = (l, n) => Array(n).fill(l).join('\n');
const znWin = (b) => [A1_ST, b, A1_END, ZN_LS, A1_GCN].join('\n');
const ZN_Z0 = [A1_ST, A1_END, ZN_LS, ZN_LS, A1_GCN].join('\n');
// [dir, trace.txt, { run: trace.<run>.txt }, count]
const ZN_DRV = [
    ['y3', znWin(znRep(ZN_LS, 3))], ['y3b', znWin(znRep(ZN_LS, 3))], ['y5', znWin(znRep(ZN_LS, 5))], ['y1', znWin(ZN_LS)],
    ['z0', ZN_Z0], ['p0', [A1_ST, A1_END, A1_GCN].join('\n')],
    ['nc', znWin(znRep(ZN_LS, 3)), { 2: znWin(znRep(ZN_LS, 4)) }],
    ['mc', znWin(ZN_LS + '\n' + ZN_LMC)],
    ['d666', znWin(znRep(ZN_LS, 666))], ['e666', znWin(znRep(ZN_LS, 666)), { 3: znWin(znRep(ZN_LS, 667)) }],
    ['glost', znWin(znRep(ZN_LS, 3)), {}, '5'],
    ['z311', znWin(znRep(ZN_LS, 312)), { 1: znWin(znRep(ZN_LS, 311)) }],
    ['z001', ZN_Z0, { 3: znWin(ZN_LS) }], ['z100', ZN_Z0, { 1: znWin(ZN_LS) }],
    // the precedence row (GA-B1a reviewer nit 1): run 1 young 0, run 2 a young GC and a Mark-Compact in the window
    ['z0mc', ZN_Z0, { 2: znWin(ZN_LS + '\n' + ZN_LMC) }],
];
const ZN_V8O = ['  --expose-gc (expose gc extension)', '        type: bool  default: --no-expose-gc',
    '  --allow-natives-syntax (allow natives syntax)', '        type: bool  default: --no-allow-natives-syntax'];
// extra = more driver tuples, a 5th field { file: text } writes more files beside driver.js:
// nocount.<n> = run n writes no guard count, rc.<n> = run n exits with that code. v8o = more --v8-options lines.
// run(.., env): merged last.
function znRig(extra = [], v8o = []) {
    const d = mkdtempSync(join(tmpdir(), 'ad-zn-'));
    const bash = process.env.BASH && process.env.BASH.startsWith('/') ? process.env.BASH : '/bin/bash';
    const fk = join(d, 'fk'); const dr = join(d, 'dr');
    for (const x of [fk, dr, join(d, 'cwd'), join(d, 'tmp')]) mkdirSync(x);
    writeFileSync(join(fk, 'node'), [`#!${bash}`, 'd=$(dirname "$0")',
        "case \"$1\" in --version) echo v26.8.2; exit 0 ;; --v8-options) printf '%s\\n' " + [...ZN_V8O, ...v8o].map((l) => `'${l}'`).join(' ') + '; exit 0 ;; esac',
        'c="$d/$(basename "$PWD").n"; n=$(( $(cat "$c" 2>/dev/null || echo 0) + 1 )); echo "$n" >"$c"',
        'req=""; pv=""', 'for a in "$@"; do if [ "$pv" = --require ]; then req=$a; fi; pv=$a; done',
        'if [ -f "./trace.$n.txt" ]; then tf="./trace.$n.txt"; else tf=./trace.txt; fi', 'cat "$tf"',
        'if [ -n "$req" ]; then',
        // s1-delta D1: `<count> 0` for the S1 preload (`function gcnMatch(` in the --require file), else the one-field
        // `<count>` the 6643647 root reads (as in a1Rig)
        '  if [[ $(<"$req") == *"function gcnMatch("* ]]; then two=" 0"; else two=""; fi',
        "  if [ -f ./count ]; then c=$(cat ./count); else c=$(awk '$0 == \"@@LITE-MARK gcn\" { exit } /\\[[0-9]+:0x/ { c++ } END { printf \"%d\", c }' \"$tf\"); fi",
        '  if [ -f "./nocount.$n" ]; then exit 0; fi',
        '  printf "%s%s\\n" "$c" "$two" >&3',
        'fi', 'if [ -f "./rc.$n" ]; then exit "$(cat "./rc.$n")"; fi', 'exit 0', ''].join('\n'));
    chmodSync(join(fk, 'node'), 0o755);
    const drv = {};
    for (const [name, text, per = {}, cnt, files = {}] of [...ZN_DRV, ...extra]) {
        const p = join(dr, name); mkdirSync(p);
        writeFileSync(join(p, 'driver.js'), '');
        writeFileSync(join(p, 'trace.txt'), text + '\n');
        for (const [k, t] of Object.entries(per)) writeFileSync(join(p, `trace.${k}.txt`), t + '\n');
        if (cnt !== undefined) writeFileSync(join(p, 'count'), cnt + '\n');
        for (const [k, t] of Object.entries(files)) writeFileSync(join(p, k), t);
        drv[name] = join(p, 'driver.js');
    }
    const run = (script, args, env = {}) => {
        for (const f of readdirSync(fk)) if (f.endsWith('.n')) rmSync(join(fk, f));
        const r = capSync('bash', [script, ...args], { encoding: 'utf8', cwd: join(d, 'cwd'), env: { ...ENV, TMPDIR: join(d, 'tmp'), ...env } }, 120000, `${AD_RUN} ${basename(script)}`);
        return { status: r.status, stdout: r.stdout, stderr: r.stderr, out: r.stdout + r.stderr, L: r.stdout.split('\n') };
    };
    return { d, drv, run, NO: '--node=' + join(fk, 'node'), done: () => rmSync(d, { recursive: true, force: true }) };
}
function withZn(fn, extra, v8o) { const g = znRig(extra, v8o); try { return fn(g); } finally { g.done(); } }
// [cell, args (after --node), exit, VERDICT] -- exit / verdict as the 6643647 root gives them (the GA-B1a golden rc list)
const ZN_M = [
    ['d-3v3', ['--runs', '3', 'y3', 'y3b'], 0, 'SAME'], ['d-3v5', ['--runs', '3', 'y3', 'y5'], 1, 'DIFF'],
    ['d-nc', ['--runs', '3', 'y3', 'nc'], 2, 'NO-VERDICT'], ['d-666x3-e666', ['--runs', '3', 'd666', 'e666'], 2, 'NO-VERDICT'],
    ['z-000', ['--runs', '3', '--zero', 'z0'], 0, 'ZERO'], ['z-111', ['--runs', '3', '--zero', 'y1'], 1, 'NONZERO'],
    ['z-333', ['--runs', '3', '--zero', 'y3'], 1, 'NONZERO'], ['z-mc', ['--runs', '3', '--zero', 'mc'], 2, 'NO-VERDICT'],
    ['z-glost', ['--runs', '3', '--zero', 'glost'], 2, 'NO-VERDICT'], ['z-p0', ['--runs', '3', '--zero', 'p0'], 2, 'NO-VERDICT'],
    ['z-311-312-312', ['--runs', '3', '--zero', 'z311'], 2, 'NO-VERDICT'], ['z-001', ['--runs', '3', '--zero', 'z001'], 2, 'NO-VERDICT'],
    ['z-100', ['--runs', '3', '--zero', 'z100'], 2, 'NO-VERDICT'],
];
const ZN_NV = '  NO-VERDICT -- driver: null control: ';
// the 3 changed cells: [new exit, exact-once edits that turn the 6643647 stdout into the live root's]
const ZN_CHANGED = {
    'z-311-312-312': [1, [[ZN_NV + 'run 2 differs from run 1 (1 kind(s) differ, first: run 1 x311 | run 2 x312  Scavenge)\n', '  NONZERO -- young GC(s) in the window in every run (young per run 311,312,312)\n'],
        ['VERDICT NO-VERDICT\n', 'VERDICT NONZERO\n']]],
    'z-001': [2, [[ZN_NV + 'run 3 differs from run 1 (1 kind(s) differ, first: run 1 x0 | run 3 x1  Scavenge)\n', ZN_NV + 'run 3 differs from run 1 (--zero: run 1 young 0 | run 3 young 1)\n']]],
    'z-100': [2, [[ZN_NV + 'run 2 differs from run 1 (1 kind(s) differ, first: run 1 x1 | run 2 x0  Scavenge)\n', ZN_NV + 'run 2 differs from run 1 (--zero: run 1 young 1 | run 2 young 0)\n']]],
};
// -h: the TASK 2 header lines (PLAN-GA spec item 5), "# " stripped as usage() strips it
const znH = (ls) => ls.map((l) => l.replace(/^# ?/, '')).join('\n') + '\n';
const ZN_HELP = [
    [znH(['#   --zero             gate mode: exactly one DRIVER. No young GC in the window of run 1 (and every run equal to',
        '#                      run 1) -> ZERO, exit 0; else NONZERO, exit 1. Takes no value. ZERO means less than one']),
     znH(['#   --zero             gate mode: exactly one DRIVER. No young GC in the window in any run -> ZERO, exit 0; a young',
        '#                      GC in the window in every run -> NONZERO, exit 1 (the counts may differ from run to run); in',
        '#                      some runs only -> NO-VERDICT (null control), exit 2. Takes no value. ZERO means less than one'])],
    [znH(['#   --runs N           node runs per side, 2..20 (default 5). Run 1 vs runs 2..N is the null control.']),
     znH(['#   --runs N           node runs per side, 2..20 (default 5). Run 1 vs runs 2..N is the null control (with --zero:',
        '#                      young 0 vs young >= 1 per run).'])],
    [znH(['#   null control: run <k> differs from run 1 (<n> kind(s) differ, first: run 1 x<a> | run <k> x<b>  <kind>)']),
     znH(['#   null control: run <k> differs from run 1 (<n> kind(s) differ, first: run 1 x<a> | run <k> x<b>  <kind>)',
        '#   null control: run <k> differs from run 1 (--zero: run 1 young <a> | run <k> young <b>)   (--zero only: the first',
        '#                                    run with young 0 where run 1 has young >= 1, or the reverse; the line above is',
        '#                                    diff mode only)'])],
    [znH(['#   whose count differs "    before=<n> after=<m>  <kind>"; --zero: "  ZERO -- ..." or "  NONZERO -- ...";']),
     znH(['#   whose count differs "    before=<n> after=<m>  <kind>"; --zero: "  ZERO -- ..." or "  NONZERO -- ..." ("  NONZERO',
        '#   -- young GC(s) in the window in every run (young per run <y1>,<y2>,..)" when the runs\' young multisets differ);'])],
    // b123 Q-B123-GCSET (a): the GC line paragraph (the ` (interleaved)` drop, v22.23.5, the known-refused texts)
    [znH(["#   the text between ` ms: ` and the first numeric token, one trailing ` (during sweeping)` dropped. Young = exactly",
        "#   Scavenge, Minor Mark-Sweep, whose lines end `; ` (no collector text); old = exactly Mark-Compact, Incremental",
        "#   Mark-Compact, whose lines end `; GC in old space requested`. These collector texts are the ones recorded on node",
        "#   v26.8.2, not every text node can print: a GC line with any other reads X (NO-VERDICT), as does a line of one",
        "#   class with the other class's text. Any other kind inside the window reads X; outside it, it is only counted."]),
     znH(["#   the text between ` ms: ` and the first numeric token, at most ONE suffix dropped: one trailing ` (during sweeping)`",
        "#   (V8 14.6 / 15.6), else one trailing ` (interleaved)` only when the rest is exactly Scavenge or Minor Mark-Sweep",
        "#   (V8 12.4 / 13.6 src/heap/gc-tracer.cc Print: a young GC that ran while a full GC cycle was running; node 22 / 24).",
        "#   A kind with both suffixes, and Mark-Compact (interleaved) / Incremental Mark-Compact (interleaved), stay unknown",
        "#   kinds. Young = exactly Scavenge, Minor Mark-Sweep, whose lines end `; ` (no collector text); old = exactly",
        "#   Mark-Compact, Incremental Mark-Compact, whose lines end `; GC in old space requested`. These kind and collector",
        "#   texts are the ones recorded on node v26.8.2 and v22.23.5 (`Minor Mark-Sweep (interleaved)`: from the V8 12.4 /",
        "#   13.6 gc-tracer.cc source alone), not every text node can print: a GC line with any other reads X (NO-VERDICT), as",
        "#   does a line of one class with the other class's text. Any other kind inside the window reads X; outside it, it is",
        "#   only counted. Known-refused (printable per the gc-tracer.cc source, shown by no node log): the kind",
        "#   `Incremental Minor Mark-Sweep` (V8 14.x+) and the ` (reduce)` suffix (every V8) read X."])],
    // s1-delta B3 (PLAN-s1-delta TASK 5): the src header hunks of the S1 window match (Guard, Markers, the G record,
    // the guard-count reasons, the D5 Report line, the R1-R6 residuals); an append hunk carries its preceding line
    [znH(["#   exit fence), writes `@@LITE-MARK gcn` to fd 1, then the count to fd 3. The count must equal g",
        "#   (below), else the side reads NO-VERDICT: it catches a GC line lost from the trace (or glued after other text",
        "#   outside the window). GCs in your own 'exit' listeners land after gcn and are not counted; an allocating one",
        "#   can read \"the guard did not count\". The guard is proven for drivers that write markers with fs.writeSync(1);",
        "#   a console.log driver's counts may shift under the preload. Its preload is part of the measured process: a GC",
        "#   at either edge of the window (`start` or `end`) can land before or after that marker from run to run. A flip",
        "#   within one side reads NO-VERDICT; a flip in every run of one side and in no run of the other reads DIFF by 1",
        "#   on identical drivers."]),
     znH(["#   exit fence), writes `@@LITE-MARK gcn` to fd 1, then one line `<count> <delta>` to fd 3. delta is the window",
        "#   match: a 3rd profiler R starts right before the gcn write and stops after the guard's 2nd profiler Q; Q's last",
        "#   records are matched against R's first by the key [gcType, used / total heap before / after] (DISTINCT: exactly",
        "#   one overlap length k and no key of Q's last k repeated earlier in Q or later in R -> delta = the counted records",
        "#   among those k; no overlap -> 0). A tie, a repeated key or a malformed record reads NV; process.exit() before",
        "#   'beforeExit' (Q never started) reads 0. The count must equal g (below), or exceed it by d <= min(delta, a): a",
        "#   GC the guard counted after the gcn write, whose line lands after gcn, is accepted and REPORTED (one line per",
        "#   run, Report below). Else the side reads NO-VERDICT: it catches a GC line lost from the trace (or glued after",
        "#   other text outside the window). GCs in your own 'exit' listeners land after gcn and are not counted (a line",
        "#   of theirs can raise a); an allocating one can read \"the guard did not count\". The guard is proven for",
        "#   drivers that write markers with fs.writeSync(1); a console.log driver's counts may shift under the preload.",
        "#   Its preload is part of the measured process: a GC at either edge of the window (`start` or `end`) can land",
        "#   before or after that marker from run to run. A flip within one side reads NO-VERDICT; a flip in every run of",
        "#   one side and in no run of the other reads DIFF by 1 on identical drivers."])],
    [znH(["#   ignored. The output after gcn is read to EOF, never parsed (a second gcn line excepted)."]),
     znH(["#   ignored. The output after gcn is read to EOF: a line that matches the GC line grammar is counted (a, below), a",
        "#   second gcn line is X, any other line is ignored (no X)."])],
    [znH(["#   G <g> <p>             last: g = GC lines before gcn, p = those between end and gcn"]),
     znH(["#   G <g> <p> <a>         last: g = GC lines before gcn, p = those between end and gcn, a = the lines after gcn that",
        "#                         match the GC line grammar (counted only, never a record); a G of 2 fields is no G record"])],
    [znH(["#   no guard count in run <k>        (the fd-3 count is missing, empty or not one canonical decimal line (no sign,",
        "#                                    no leading zero, <= 9 digits); never read as 0)",
        "#   trace lost <d> GC line(s) in run <k> (guard count <c>, trace <g>)               (g < count)"]),
     znH(["#   no guard count in run <k>        (the fd-3 file is missing, empty or not one line `<count> <delta>` (count a",
        "#                                    canonical decimal: no sign, no leading zero, <= 9 digits; delta the same or",
        "#                                    NV), the old one-field `<count>` line included; never read as 0)",
        "#   trace lost <d> GC line(s) in run <k> (guard count <c>, trace <g>)               (g < count, delta 0)",
        "#   trace lost <d> GC line(s) in run <k> (guard count <c>, trace <g>, window <delta>, after the fence <a>)",
        "#                                    (g < count, delta >= 1, and d > delta or d > a: not accepted)",
        "#   trace lost <d> GC line(s) in run <k> (guard count <c>, trace <g>, window match a tie)   (g < count, delta NV)"])],
    [znH(["#   end; young per run <y1>,<y2>,..\" (REPORTED), the verdict line(s), a blank line and \"VERDICT <v>\". Diff mode:"]),
     znH(["#   end; young per run <y1>,<y2>,..\" (REPORTED), right after it one line per run of that side accepted with count",
        "#   > g, \"  <side>: run <k> guard count <c> = trace <g> + <d> GC line(s) after the exit fence (window <delta>)\"",
        "#   (REPORTED; such a line can stand above a NO-VERDICT that a later run or a later check gives), the verdict",
        "#   line(s), a blank line and \"VERDICT <v>\". Diff mode:"])],
    [znH(["#   straight into old space (no young GC), which would read a young-allocating window as ZERO."]),
     znH(["#   straight into old space (no young GC), which would read a young-allocating window as ZERO.",
        "#   The window match (count = g + d) has its own residuals: a GC between R's start and the gcn write (its line",
        "#   before gcn) plus a lost line plus any line after gcn reads as an accepted window GC, and so does such a GC",
        "#   plus one the guard counts twice (its 1st and 2nd profiler) plus any line after gcn (R1); an R-only record",
        "#   whose key equals Q's last pre-window records exactly, those keys unique in both lists, reads as a window GC",
        "#   (an accept also needs a count fault) (R2); a real window GC whose key differs between Q and R reads delta 0",
        "#   and is refused (R3); a window GC whose fence printed no other GC line before gcn still reads the p = 0",
        "#   NO-VERDICT (R4); a window GC whose key equals a fence GC's reads NV and is refused (R5); after process.exit()",
        "#   before 'beforeExit' delta reads 0, so a window GC is refused as before the match (R6)."])],
    // l3-g1 (PLAN-l3-v3 G1): the --ablate header hunks 9d411a3 -> root 404f2728; an insert hunk carries its preceding line
    [znH(['# DRIVER_AFTER (diff mode) or one DRIVER against none (--zero), on one node binary. Counts, never bytes.']),
     znH(['# DRIVER_AFTER (diff mode), one DRIVER against none (--zero), or one DRIVER without and with one V8 flag (--ablate), on',
        '# one node binary. Counts, never bytes.'])],
    [znH(['#   allocation-diff.sh [opts] --zero DRIVER                  gate mode: ZERO / NONZERO']),
     znH(['#   allocation-diff.sh [opts] --zero DRIVER                  gate mode: ZERO / NONZERO',
        '#   allocation-diff.sh [opts] --ablate FLAG DRIVER           ablate mode: SAME / DIFF'])],
    [znH(['#   --runs N           node runs per side, 2..20 (default 5). Run 1 vs runs 2..N is the null control (with --zero:',
        '#                      young 0 vs young >= 1 per run).']),
     znH(["#   --ablate FLAG      ablate mode: exactly one DRIVER, run as two legs: `base` (the script's own flags and --v8-flags)",
        '#                      and `ablated` (the same, then FLAG as the last V8 flag). FLAG is one V8 flag that changes this',
        "#                      node's default: `--no-<bool>` for a bool flag that is on by default, or `--<integer flag>=N`",
        "#                      with N a canonical decimal (a minus sign is allowed) in the range of the flag's type (uint64 and",
        '#                      size_t: 0 to 2^63 - 1, the most V8 accepts) and not the default. Each leg is judged as --zero',
        '#                      judges its driver: no young GC in the window in any run -> class ZERO, a young GC in every run',
        '#                      -> class NONZERO, in some runs only -> NO-VERDICT. Then only the two classes are compared: equal',
        '#                      -> SAME, different -> DIFF; the counts are REPORTED. SAME means FLAG changed nothing this tool',
        '#                      measures in this window on this node. It is not proof the optimization is unused: the window may',
        '#                      run a tier the flag does not govern (e.g. Maglev code under --no-turbo-escape). An ablation can',
        '#                      move the result either way (switching inlining off can remove allocation). Refused before any',
        '#                      spawn: --ablate with --zero; no DRIVER or more than one; a FLAG that is not one token (`--`, a',
        '#                      letter, no blank); a FLAG on the list that --v8-flags refuses before any spawn (below:',
        '#                      *trace-gc* to --print*, the same texts); and a FLAG whose name --v8-flags already sets (`_` read',
        '#                      as `-`, a leading no- and =value dropped). Refused after the --version and --v8-options spawns:',
        '#                      a FLAG outside the --v8-flags allowlist below; a flag this node lists with no default; a no-op',
        "#                      (FLAG states the node's default); and any other form (a bool that is off by default switched on,",
        "#                      a float or maybe_bool flag, a non-canonical N or one outside the range of the flag's type).",
        '#                      Refused last: a FLAG this node takes but does not apply (it can do so in silence). The node is',
        '#                      asked: one more --v8-options read with --v8-flags and then FLAG and, when --v8-flags is given,',
        '#                      one with --v8-flags alone. The first must list the value FLAG asks for, the second another one,',
        '#                      else exit 2 before any measured run: "--ablate FLAG has no effect on this node: --v8-options',
        '#                      shows <value> with it" (or "with and without it": e.g. --v8-flags holds an alias of FLAG, as',
        '#                      --no-opt is of --no-turbofan). A FLAG that another flag makes void without changing its listed',
        '#                      value (e.g. --no-turbofan under --v8-flags --jitless) is not seen, and can read SAME.',
        '#   --runs N           node runs per side, 2..20 (default 5). Run 1 vs runs 2..N is the null control (with --zero /',
        '#                      --ablate: young 0 vs young >= 1 per run).'])],
    [znH(['#                      DIR/raw/<side>/run.<k>.err (its stderr); <side> = before / after, or driver with --zero.']),
     znH(['#                      DIR/raw/<side>/run.<k>.err (its stderr); <side> = before / after, driver with',
        '#                      --zero, base / ablated with --ablate.'])],
    [znH(['#   --runs / --v8-flags / --node and an option name take no newline or CR either.']),
     znH(['#   --runs / --v8-flags / --node / --ablate and an option name take no newline or CR either.'])],
    [znH(['# DRIVER: an existing readable file (two in diff mode, one with --zero), each run as']),
     znH(['# DRIVER: an existing readable file (two in diff mode, one with --zero or --ablate), each run as'])],
    [znH(['#   --no-allocation-site-pretenuring --require <tmp>/gcn.cjs ./<driver file name> 3><tmp>/gcn.<side>.<k>` with cwd =',
        '#   its directory (`./` keeps a file name starting with `-` a path), NODE_OPTIONS, NODE_V8_COVERAGE,',
        '#   NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped (unset at start, for every spawn), stderr to its own file',
        '#   (never merged into stdout), stdout to a regular file in the temp dir (never a pipe), read after the run through',
        '#   tee (to the --out raw file, else /dev/null), tr (every NUL byte becomes `?`; the raw file keeps the NUL) and the',
        '#   record awk, then 64 KiB is appended to it (a TMPDIR still full when the run ends fails that append) and it is',
        '#   removed. Only records are held in memory, never trace text. Runs alternate before / after, k = 1..N.']),
     znH(['#   --no-allocation-site-pretenuring [FLAG] --require <tmp>/gcn.cjs ./<driver file name> 3><tmp>/gcn.<side>.<k>`',
        '#   ([FLAG]: the ablated leg of --ablate only) with cwd = its directory (`./` keeps a file name starting with `-` a',
        '#   path), NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped (unset at start, for',
        '#   every spawn), stderr to its own file (never merged into stdout), stdout to a regular file in the temp dir (never a',
        '#   pipe), read after the run through tee (to the --out raw file, else /dev/null), tr (every NUL byte becomes `?`; the',
        '#   raw file keeps the NUL) and the record awk, then 64 KiB is appended to it (a TMPDIR still full when the run ends',
        '#   fails that append) and it is removed. Only records are held in memory, never trace text. Runs alternate before /',
        '#   after (base / ablated with --ablate), k = 1..N.'])],
    [znH(['#   one side and in no run of the other reads DIFF by 1 on identical drivers.']),
     znH(['#   one side and in no run of the other reads DIFF by 1 on identical drivers. With --zero / --ablate only a flip',
        '#   between young 0 and young >= 1 counts.'])],
    [znH(['#   null control: run <k> differs from run 1 (--zero: run 1 young <a> | run <k> young <b>)   (--zero only: the first',
        '#                                    run with young 0 where run 1 has young >= 1, or the reverse; the line above is',
        '#                                    diff mode only)',
        '# Report: a head (node, drivers with sha256/8, mode, flags), per side whose run 1 exited 0 its counts line']),
     znH(['#   null control: run <k> differs from run 1 (--zero: run 1 young <a> | run <k> young <b>)   (--zero and each',
        '#                                    --ablate leg: the first run with young 0 where run 1 has young >= 1, or the',
        '#                                    reverse; the line above is diff mode only)',
        '# Report: a head (node, drivers with sha256/8, mode, flags; with --ablate also "ablate  FLAG  (node',
        '#   default: <default>)"), per side whose run 1 exited 0 its counts line'])],
    [znH(["#   -- young GC(s) in the window in every run (young per run <y1>,<y2>,..)\" when the runs' young multisets differ);"]),
     znH(["#   -- young GC(s) in the window in every run (young per run <y1>,<y2>,..)\" when the runs' young multisets differ);",
        '#   --ablate: "  SAME -- ablation did not change the zero / non-zero class (base <y> | ablated <y>, counts REPORTED)"',
        "#   (run 1's counts) or \"  DIFF -- ablation changed the window: base <class> -> ablated <class>\", <class> = ZERO or",
        '#   NONZERO;'])],
    [znH(['#   (after the --version and --v8-options spawns). Spawns: one `node --version` (a failing one exits 2 before',
        '#   anything is written), one `node --v8-options` (also with no --v8-flags; a failing one exits 2 the same way), then',
        '#   2 x runs driver runs (1 x runs with --zero): runs 5 -> 12 spawns (7 with --zero), runs 3 -> 8 (5).']),
     znH(['#   or an --ablate FLAG refused against the listing (both after the --version and --v8-options spawns), or an --ablate',
        '#   FLAG without effect (after 1 spawn more, 2 with --v8-flags). Spawns: one `node --version` (a failing one exits 2',
        '#   before anything is written), one `node --v8-options` (also with no --v8-flags; a failing one exits 2 the same way),',
        '#   with --ablate one more with FLAG (and one without it when --v8-flags is given; a failing one exits 2 the same way),',
        '#   then 2 x runs driver runs, --ablate included (1 x runs with --zero): runs 5 -> 12 spawns (7 with --zero, 13 with',
        '#   --ablate, 14 with --ablate and --v8-flags), runs 3 -> 8 (5, 9, 10).'])],
    // d8-g1 (Q-P2S1-MMS22 (a)): the node 22 --minor-ms sentence at the end of --v8-flags; carries its preceding line
    [znH(["#                      --snapshot-blob, ...), every string-valued V8 flag, and the tool's own flags above."]),
     znH(["#                      --snapshot-blob, ...), every string-valued V8 flag, and the tool's own flags above.",
        '#                      On node 22 a run with --minor-ms is always NO-VERDICT: its GC profiler does not name a Minor',
        '#                      Mark-Sweep, so the guard cannot count it.'])],
];
const znVerdict = (r) => r.L.filter((l) => l.startsWith('VERDICT ')).join('|');
function znParity(oldP, newP) {
    return withZn((g) => {
        const res = [];
        for (const [cell, args, rc, v] of ZN_M) {
            const a = args.map((x) => (g.drv[x] ? g.drv[x] : x));
            const o = g.run(oldP, [g.NO, ...a]);
            const n = g.run(newP, [g.NO, ...a]);
            // the rig reproduces the golden cell on the old root (else a rig that broke every cell alike would pass)
            assert.deepEqual([o.status, znVerdict(o)], [rc, 'VERDICT ' + v], `${cell} on ${ZN_SHA}\n${o.out}`);
            assert.equal(o.stderr, '', `${cell} on ${ZN_SHA}: stderr`);
            const ch = ZN_CHANGED[cell];
            if (ch) {
                assert.deepEqual([n.status, n.stdout, n.stderr], [ch[0], l2Edit(o.stdout, ch[1]), o.stderr], `${cell}: only the reason / verdict line differs\n${n.out}`);
            } else {
                assert.deepEqual([n.status, n.stdout, n.stderr], [o.status, o.stdout, o.stderr], `${cell}: byte-identical to ${ZN_SHA}\n${n.out}`);
            }
            res.push(cell);
        }
        const oh = g.run(oldP, ['-h']); const nh = g.run(newP, ['-h']);
        assert.deepEqual([oh.status, nh.status, oh.stderr, nh.stderr], [2, 2, '', '']);
        assert.equal(nh.stdout, l2Edit(oh.stdout, ZN_HELP), '-h: only the ZN_HELP lines differ');
        return res;
    });
}
test(`allocation-diff Q-ADZ-NC parity (fake node, history pin ${ZN_SHA}): ${ZN_M.length} matrix cells, ${ZN_M.length - Object.keys(ZN_CHANGED).length} byte-identical to git show ${ZN_SHA}:allocation-diff.sh, ${Object.keys(ZN_CHANGED).join(' / ')} differ in exactly the reason (and verdict) line, -h in exactly the ZN_HELP lines`, { skip: ZN_SKIP }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-znp-'));
    try {
        assert.equal(znParity(znOldRoot(dir), SCRIPT).length, 13);
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
test(`allocation-diff Q-ADZ-NC parity: revert check (the ${ZN_SHA} root on both sides) fails the row`, { skip: ZN_SKIP }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-znr-'));
    try {
        const p = znOldRoot(dir);
        assert.throws(() => znParity(p, p), (e) => { if (capErr(e)) throw e; t.diagnostic('revert: ' + e.message.split('\n')[0]); return e instanceof assert.AssertionError; });
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
// precedence (GA-B1a reviewer nit 1): the O-record check comes before the --zero class loop. --zero --runs 2, run 1 young 0,
// run 2 a young GC + a Mark-Compact in the window -> exit 2, the old-generation reason naming run 2 (the class loop would
// name the null control instead: M-orderO)
const ZN_ORDER_NV = '  NO-VERDICT -- driver: old-generation GC in the window in run 2 (Mark-Compact)';
function znOrderOk(script) {
    withZn((g) => {
        const r = g.run(script, [g.NO, '--runs', '2', '--zero', g.drv.z0mc]);
        assert.equal(r.status, 2, r.out);
        assert.equal(znVerdict(r), 'VERDICT NO-VERDICT', r.out);
        const nv = r.L.filter((l) => l.startsWith('  NO-VERDICT -- '));
        assert.deepEqual(nv, [ZN_ORDER_NV], `NO-VERDICT line(s) ${JSON.stringify(nv)}\n${r.out}`);
        assert.equal(r.L.filter((l) => l.startsWith('  driver: run 1 young 0, old 0 in the window; ') && l.endsWith('; young per run 0,1')).length, 1, r.out);
        assert.equal(r.stderr, '', r.out);
    });
}
test('allocation-diff Q-ADZ-NC precedence (fake node): --zero, run 1 young 0, run 2 a Mark-Compact in the window -> exit 2 "old-generation GC in the window in run 2 (Mark-Compact)", never the null control', { skip }, () => {
    znOrderOk(SCRIPT);
});
test('allocation-diff Q-ADZ-NC precedence: revert check (M-orderO, the --zero class loop above the O loop) fails the row', { skip }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-zno-'));
    try {
        const p = variant(dir, 'M-orderO', M_ORDER_O);
        assert.throws(() => znOrderOk(p), (e) => { if (capErr(e)) throw e; t.diagnostic('M-orderO: ' + e.message.split('\n')[0]); return e instanceof assert.AssertionError; });
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

// --- P2 rows (outside mutant pass, verified 2026-12-08; AD-01..AD-22): conditions of the root that no self-test row and no row above
// decides, on znRig's fake node. ORACLE: the text of src/allocation-diff.sh, never what the script printed. Row:
// exit, the one VERDICT word (stdout + stderr), the exact line once, stderr, an empty TMPDIR. Twin: the root and a
// copy with ONE edit in the same rig (same paths); the copy must give exactly `mut` ([exit, VERDICT]) and must fail
// the row check. AD-18..AD-22 are report rows: no edit of those conditions changes the exit code, so the rule "judge
// by the exit code" cannot be met. `same` stands in for it: the copy's stdout and report.txt equal the root's byte
// for byte, but for the one listed edit.
const P2_ZM = l2Edit(ZN_LS, [[' ms: Scavenge ', ' ms: Minor Mark-Sweep ']]);
const P2_UP = '  NO-VERDICT -- driver: unparseable --trace-gc output in run 1: ';
const p2T = (...l) => l.join('\n');
const p2Bad = (from, to) => p2T(l2Edit(ZN_LS, [[from, to]]), A1_ST, A1_END, ZN_LS, A1_GCN);
const p2Zero = (id, what, trace, reason, edit) => ({ id, what, drv: [['x', trace]], args: ['--runs', '2', '--zero', 'x'], rc: 2, v: 'NO-VERDICT',
    line: P2_UP + reason, edit, mut: [0, 'ZERO'] });
const P2_END2 = ['else if (st == 2) x("@@LITE-MARK end given twice"); ', ''];
const P2_BEGIN = 'BEGIN { st = 0; ss = 0; se = 0; g = 0; p = 0; a = 0 }\n';
// AD-21: an awk whose GC_AWK run drains stdin, makes run.out read-only (so the append after it fails too) and exits 5
function p2AwkShim(g) {
    const sd = join(g.d, 'shim'); mkdirSync(sd, { recursive: true });
    const real = capSync('bash', ['-c', 'command -v awk'], { encoding: 'utf8', env: ENV }, 30000, 'command -v awk').stdout.trim();
    assert.ok(real.startsWith('/') && !real.includes("'"), `awk not found: "${real}"`);
    writeFileSync(join(sd, 'awk'), ['#!/bin/sh', 'case "$1" in *"function x(why)"*) cat >/dev/null; chmod 444 "$TMPDIR"/allocation-diff.*/run.out; exit 5 ;; esac',
        `exec '${real}' "$@"`, ''].join('\n'));
    chmodSync(join(sd, 'awk'), 0o755);
    return { PATH: sd + ':' + ENV.PATH };
}
const P2_ROWS = [
    p2Zero('AD-01', 'a second start marker inside the window', p2T(A1_ST, A1_ST, A1_END, ZN_LS, A1_GCN), '@@LITE-MARK start given twice or after @@LITE-MARK end',
        ['if (st != 0) x("@@LITE-MARK start given twice', 'if (st > 1) x("@@LITE-MARK start given twice']),
    p2Zero('AD-02', 'a second end marker', p2T(A1_ST, A1_END, A1_END, ZN_LS, A1_GCN), '@@LITE-MARK end given twice', P2_END2),
    p2Zero('AD-02b', 'a young GC between two end markers (without the check: a wrong ZERO)', p2T(A1_ST, A1_END, ZN_LS, A1_END, ZN_LS, A1_GCN), '@@LITE-MARK end given twice', P2_END2),
    p2Zero('AD-03', 'GC line grammar: an isolate address that is not hex', p2Bad('0x7966000000]', '0x79g6000000]'), A1_GRAM,
        [String.raw`0x[0-9a-f]+\] +[0-9]+ ms: [A-Z]`, String.raw`0x[0-9a-z]+\] +[0-9]+ ms: [A-Z]`]),
    p2Zero('AD-04', 'GC line grammar: a time that is not an integer', p2Bad(' 39 ms: ', ' 39.5 ms: '), A1_GRAM, ['+[0-9]+ ms: [A-Z]', '+[0-9.]+ ms: [A-Z]']),
    p2Zero('AD-05', 'GC line grammar: a pooled size that is not a number', p2Bad('pooled: 0.0 MB', 'pooled: ?.0 MB'), A1_GRAM, ['pooled: [0-9.]+ MB', 'pooled: [0-9.?]+ MB']),
    p2Zero('AD-06', 'GC line grammar: a pause that is not a number', p2Bad('0.48 / 0.00 ms', '0.48 / x ms'), A1_GRAM, [String.raw`\/ [0-9.]+ ms +`, String.raw`\/ [0-9.x]+ ms +`]),
    { id: 'AD-08', what: String.raw`--v8-flags '--expose\-gc': the backslash is kept, the flag refused by name, no driver run`,
        args: ['--runs', '2', '--v8-flags', String.raw`--expose\-gc`, '--zero', 'z0'], rc: 2, v: 'NO-VERDICT',
        err: String.raw`allocation-diff: --v8-flags must not set --expose\-gc: only V8 tuning flags of this node binary are accepted (node's own options, and V8 flags that log, trace, print, profile, dump or take a file or path, are refused)` + '\nVERDICT NO-VERDICT\n',
        more: (r) => assert.deepEqual([r.stdout, r.ran], ['', []], 'no report, no driver run'),
        edit: ['read -r -a V8_EXTRA', 'read -a V8_EXTRA'], mut: [0, 'ZERO'] },
    { id: 'AD-10', what: 'run 2 writes no guard count', drv: [['x', ZN_Z0, {}, undefined, { 'nocount.2': '' }]], args: ['--runs', '2', '--zero', 'x'], rc: 2, v: 'NO-VERDICT',
        line: '  NO-VERDICT -- driver: no guard count in run 2',
        edit: ['if [[ -z "$c" ]]; then JWHY=', 'if [[ -z "$c" ]]; then if ((i > 0)); then continue; fi; JWHY='], mut: [0, 'ZERO'] },
    { id: 'AD-12', what: 'null control: run 1 a Scavenge, run 2 a Minor Mark-Sweep, equal counts (canned: every run of a call gets one flag set, so no real input is known)',
        drv: [['x', znWin(ZN_LS), { 2: znWin(P2_ZM) }]], args: ['--runs', '2', 'x', 'y1'], rc: 2, v: 'NO-VERDICT',
        line: '  NO-VERDICT -- before: null control: run 2 differs from run 1 (2 kind(s) differ, first: run 1 x0 | run 2 x1  Minor Mark-Sweep)',
        edit: [String.raw`/^[YO] /{ print "*\t" substr($0, 3) }`, String.raw`/^[YO] /{ print "*\tgc" }`], mut: [0, 'SAME'] },
    { id: 'AD-13', what: 'before a Scavenge, after a Minor Mark-Sweep, equal counts (canned: both sides get one flag set, so no real input is known)',
        drv: [['x', znWin(P2_ZM)]], args: ['--runs', '2', 'y1', 'x'], rc: 1, v: 'DIFF',
        line: '  DIFF -- young-GC multiset in the window differs (before 1 | after 1)',
        edit: ['if [[ "$MSB" == "$MSA" ]]; then', 'if [[ "$YB" == "$YA" ]]; then'], mut: [0, 'SAME'] },
    { id: 'AD-17', what: '--runs 08 is read as decimal 8', args: ['--runs', '08', '--zero', 'z0'], rc: 0, v: 'ZERO',
        line: '  driver: run 1 young 0, old 0 in the window; 2 GC line(s) before the fence, 2 after end; young per run 0,0,0,0,0,0,0,0',
        more: (r) => assert.equal(r.L.filter((l) => l.startsWith('mode    zero  runs 8  v8 flags ')).length, 1, r.out),
        edit: [' && RUNS=$((10#$RUNS)) && [[ $RUNS -ge 2', ' && [[ $RUNS -ge 2'], mut: [2, 'NO-VERDICT'],
        mutErr: "allocation-diff: --runs must be an integer in [2, 20] (null control), got '08'\nVERDICT NO-VERDICT\n" },
    { id: 'AD-18', what: 'report row: the per-kind DIFF line is in report.txt too, report.txt = stdout', args: ['--runs', '2', '--out', 'OUT', 'y3', 'y1'], rc: 1, v: 'DIFF',
        line: '    before=3 after=1  Scavenge', more: (r) => assert.equal(r.report, r.stdout, 'report.txt = stdout'),
        edit: ['do say "  $l"; done < <(awk "$MSDIFF_AWK"', 'do echo "  $l"; done < <(awk "$MSDIFF_AWK"'], mut: [1, 'DIFF'],
        same: { report: ['    before=3 after=1  Scavenge\n', ''] } },
    { id: 'AD-19', what: 'report row: run 1 exits 3 -> no counts line', drv: [['x', ZN_Z0, {}, undefined, { 'rc.1': '3' }]], args: ['--runs', '2', '--zero', 'x'], rc: 2, v: 'NO-VERDICT',
        line: '  NO-VERDICT -- driver: driver exited 3 in run 1', more: (r) => assert.equal(count(r.stdout, '  driver: run 1 '), 0, r.out),
        edit: ['side_line() { if [[ "$2" == 0 ]]', 'side_line() { if [[ -n "$2" ]]'], mut: [2, 'NO-VERDICT'],
        same: { stdout: ['  NO-VERDICT -- driver: driver exited 3 in run 1\n', '  driver: run 1 young 0, old 0 in the window; 2 GC line(s) before the fence, 2 after end; young per run -,0\n  NO-VERDICT -- driver: driver exited 3 in run 1\n'] } },
    { id: 'AD-20', what: 'report row: run 2 exits 3 -> "-" in young per run', drv: [['x', znWin(ZN_LS), { 2: znWin(znRep(ZN_LS, 2)) }, undefined, { 'rc.2': '3' }]],
        args: ['--runs', '2', '--zero', 'x'], rc: 2, v: 'NO-VERDICT', line: '  NO-VERDICT -- driver: driver exited 3 in run 2',
        more: (r) => assert.equal(r.L.filter((l) => l.startsWith('  driver: run 1 ') && l.endsWith('; young per run 1,-')).length, 1, r.out),
        edit: ['if [[ "$RUN_RC" == 0 ]]; then y=$(ycount "$RUN_TX"); else y=-; fi', 'y=$(ycount "$RUN_TX")'], mut: [2, 'NO-VERDICT'],
        same: { stdout: ['; young per run 1,-\n', '; young per run 1,2\n'] } },
    { id: 'AD-21', what: 'report row: the record awk and the append both fail -> awk is named', env: p2AwkShim, args: ['--runs', '2', '--zero', 'z0'], rc: 2, v: 'NO-VERDICT',
        skip: ROOTUSER ? 'euid 0 appends to a mode 0444 file: the second failure cannot be set up' : false,
        line: '  NO-VERDICT -- driver: cannot read driver output in run 1 (awk exited 5)',
        edit: ["if [[ $ar != 0 && $RUN_RC != *' '* ]]", 'if [[ $ar != 0 ]]'], mut: [2, 'NO-VERDICT'],
        same: { stdout: ['(awk exited 5)', '(append exited 1)'] } },
    { id: 'AD-22', what: 'report row: no end and no gcn marker -> the missing end is named first', drv: [['x', p2T(A1_ST, ZN_LS)]], args: ['--runs', '2', '--zero', 'x'], rc: 2, v: 'NO-VERDICT',
        line: P2_UP + 'no @@LITE-MARK end', edit: ['; else if (!se) x("no @@LITE-MARK end")', ''], mut: [2, 'NO-VERDICT'],
        same: { stdout: [P2_UP + 'no @@LITE-MARK end\n', P2_UP + "no @@LITE-MARK gcn (the tool's exit fence)\n"] } },
];
const P2_EDITS = P2_ROWS.map((w) => ['M-' + w.id, [w.edit]]);
const P2_BROKEN = [['M-broken-bash', [[VERLINE, 'if then\n' + VERLINE]]], ['M-broken-awk', [[P2_BEGIN, 'function (\n' + P2_BEGIN]]]];
// the VERDICT word(s) of a run, stdout and stderr (a refusal prints it on stderr)
function p2Verdict(r) { return r.out.split('\n').filter((l) => l.startsWith('VERDICT ')).map((l) => l.slice(8)).join('|'); }
function p2Run(g, w, script) {
    const out = join(g.d, 'out');
    rmSync(out, { recursive: true, force: true });   // the same --out path for the root and the copy
    const r = g.run(script, [g.NO, ...w.args.map((x) => (x === 'OUT' ? out : g.drv[x] || x))], w.env ? w.env(g) : {});
    r.left = readdirSync(join(g.d, 'tmp'));
    r.ran = readdirSync(join(g.d, 'fk')).filter((f) => f.endsWith('.n'));
    r.report = existsSync(join(out, 'report.txt')) ? readFileSync(join(out, 'report.txt'), 'utf8') : null;
    return r;
}
function p2Check(w, r) {
    assert.deepEqual([r.status, p2Verdict(r)], [w.rc, w.v], `${w.id}: exit, VERDICT\n${r.out}`);
    assert.equal(r.stderr, w.err || '', `${w.id}: stderr`);
    if (w.line) assert.equal(r.L.filter((l) => l === w.line).length, 1, `${w.id}: want one "${w.line}"\n${r.out}`);
    if (w.line && w.rc === 2) assert.equal(r.L.filter((l) => l.startsWith('  NO-VERDICT -- ')).length, 1, `${w.id}: one NO-VERDICT line\n${r.out}`);
    assert.deepEqual(r.left, [], `${w.id}: left in TMPDIR`);
    if (w.more) w.more(r);
}
// the twin judge; its two refusals of a wrong copy are named, so the broken-build control can tell why it refused
function p2Twin(g, w, copy) {
    const a = p2Run(g, w, SCRIPT);
    p2Check(w, a);
    const b = p2Run(g, w, copy);
    assert.deepEqual([b.status, p2Verdict(b)], w.mut, `P2 twin verdict: ${w.id}\n${b.out}`);
    if (w.mutErr) assert.ok(b.stderr.endsWith(w.mutErr), `P2 twin text: ${w.id}\n${b.stderr}`);
    if (w.same) {
        const ed = (k) => (w.same[k] ? l2Edit(a[k], [w.same[k]]) : a[k]);
        assert.deepEqual([b.stdout, b.report, b.stderr], [ed('stdout'), ed('report'), a.stderr], `P2 twin text: ${w.id}`);
    }
    assert.deepEqual(b.left, [], `${w.id} twin: left in TMPDIR`);
    assert.throws(() => p2Check(w, b), assert.AssertionError, `${w.id}: the row check passes on the copy`);
    return b;
}
function p2Copy(name, edits, fn) {
    const dir = mkdtempSync(join(tmpdir(), 'ad-p2t-'));
    try { fn(variant(dir, name, edits)); } finally { rmSync(dir, { recursive: true, force: true }); }
}
for (let i = 0; i < P2_ROWS.length; i++) {
    const w = P2_ROWS[i];
    test(`allocation-diff P2 ${w.id}: ${w.what} -> exit ${w.rc} ${w.v}`, { skip: skip || w.skip }, () => {
        withZn((g) => p2Check(w, p2Run(g, w, SCRIPT)), w.drv);
    });
    test(`allocation-diff P2 ${w.id} twin: one edit -> exit ${w.mut[0]} ${w.mut[1]}${w.same ? ', only the listed text differs' : ''}, the row fails`, { skip: skip || w.skip }, () => {
        p2Copy(...P2_EDITS[i], (p) => withZn((g) => p2Twin(g, w, p), w.drv));
    });
}
test('allocation-diff P2 control: a well-formed GC line before start is accepted -> exit 0 ZERO (AD-03..AD-06 are refused for the one bad field)', { skip }, () => {
    const w = { id: 'AD-03..06 control', args: ['--runs', '2', '--zero', 'x'], rc: 0, v: 'ZERO', line: '  ZERO -- no young GC in the window (every run equal to run 1)' };
    withZn((g) => p2Check(w, p2Run(g, w, SCRIPT)), [['x', p2T(ZN_LS, A1_ST, A1_END, ZN_LS, A1_GCN)]]);
});
test('allocation-diff P2 control: the twin judge refuses a copy that does not parse (bash, awk) for AD-10, AD-17 and AD-22', { skip }, (t) => {
    for (const [name, edits] of P2_BROKEN) {
        p2Copy(name, edits, (p) => {
            for (const w of P2_ROWS.filter((x) => ['AD-10', 'AD-17', 'AD-22'].includes(x.id))) {
                withZn((g) => {
                    assert.match(p2Run(g, w, p).stderr, /syntax error/, `${name}: the copy must not parse`);
                    assert.throws(() => p2Twin(g, w, p), (e) => { if (capErr(e)) throw e; t.diagnostic(`${name} ${w.id}: ${e.message.split('\n')[0]}`); return e instanceof assert.AssertionError && /^P2 twin (verdict|text): /.test(e.message); }, `${name} ${w.id}`);
                }, w.drv);
            }
        });
    }
});

// --- anchors: every edit this file makes (mutants, wiring, Y7, -h and refusal teeth, the g3 live teeth) matches EXACTLY once in the script
test('allocation-diff anchors: every mutant / wiring / Y7 / teeth anchor matches exactly once in allocation-diff.sh', () => {
    const all = [...MUTANTS.map((m) => [m[0], m[3]]), ...EW, Y7, ...HELP_TEETH, ...RF.flatMap((r) => r[2]), ...A1_TEETH, ...A1_OPEN_TEETH, A1_LIVE_TEETH,
        ['M-preten-pin-live', M_PRETEN_PIN], ['M-worker-live', M_WORKER], ['M-r8-live', M_R8], ['M-orderO', M_ORDER_O], ...LIVE_TEETH, ...P2_EDITS, ...P2_BROKEN];
    assert.ok(all.length >= MUTANTS.length + 20);
    for (const [name, edits] of all) {
        for (const [from, to] of edits) {
            assert.notEqual(from, to, `${name}: a no-op edit`);
            const n = count(SRC, from);
            assert.equal(n, 1, `${name}: anchor matched ${n} times: ${JSON.stringify(from).slice(0, 120)}`);
        }
    }
});

// ---- b123 Q-B123-GCSET (a) (.handoff/b123/Q-B123.md, maintainer ruling 2026-11-27): one trailing ` (interleaved)` is
// dropped ONLY after Scavenge / Minor Mark-Sweep (V8 12.4 / 13.6 src/heap/gc-tracer.cc: a young GC that ran while a full
// GC cycle was running), at most one suffix per line; any other (interleaved) kind stays unknown (X). ORACLE: the ruling
// + the b123 u0 probe (v22.23.5 guard-old-gc: young total 10 every run, Scavenge / Scavenge (interleaved) split 2/8 .. 6/4),
// never what the script printed. This file's OWN a1 fake node (no V8 spawn). IL_S22 = gc.v22.run1.out line 4, IL_P22 =
// line 2, verbatim. HEAD twin + parity: history pin 388d7c0 (allocation-diff.sh sha256/8 4831c3ac), skipped when
// unreachable, FAILS under CI_STRICT.
const IL_S22 = '[17005:0x7a0980c000]       17 ms: Scavenge (interleaved) 3.8 (6.6) -> 3.8 (6.6) MB, pooled: 0 MB, 0.17 / 0.00 ms  (average mu = 1.000, current mu = 1.000) external memory pressure; ';
const IL_P22 = '[17005:0x7a0980c000]       16 ms: Scavenge 4.0 (5.1) -> 3.8 (6.1) MB, pooled: 0 MB, 0.21 / 0.00 ms  (average mu = 1.000, current mu = 1.000) external memory pressure; ';
const ilSub = (l, a, b) => { assert.equal(count(l, a), 1); return l.split(a).join(b); };
const IL_MMS = ilSub(IL_S22, ' ms: Scavenge (interleaved) ', ' ms: Minor Mark-Sweep (interleaved) ');
const IL_MC = ilSub(A1_M22, ' ms: Mark-Compact ', ' ms: Mark-Compact (interleaved) ');
const IL_DS = ilSub(IL_S22, ' (interleaved) ', ' (interleaved) (during sweeping) ');
const ilRep = (l, n) => Array(n).fill(l);
const ilNV = (why) => `  NO-VERDICT -- driver: unparseable --trace-gc output in run 1: unknown GC kind '${why}' in the window`;
function ilRow(script) {
    withA1((g) => {
        a1Verdict(g.run(script, ['--runs', '3', '--zero', g.drv(a1Y3(IL_S22))]), 1, 'NONZERO', A1_N3);
        a1Verdict(g.run(script, ['--runs', '3', '--zero', g.drv(a1Y3(IL_MMS))]), 1, 'NONZERO', A1_N3);
        // the probe's interleaved share moves, the young total does not: 2/8 vs 5/5 -> SAME (Scavenge x10 both sides)
        a1Verdict(g.run(script, ['--runs', '3', g.drv(a1Trace([...ilRep(IL_P22, 2), ...ilRep(IL_S22, 8)])), g.drv(a1Trace([...ilRep(IL_P22, 5), ...ilRep(IL_S22, 5)]))]),
            0, 'SAME', '  SAME -- identical young-GC multiset in the window (before 10 | after 10)');
        a1Verdict(g.run(script, ['--runs', '3', '--zero', g.drv(a1Trace([IL_MC]))]), 2, 'NO-VERDICT', ilNV('Mark-Compact (interleaved)'));
        a1Verdict(g.run(script, ['--runs', '3', '--zero', g.drv(a1Trace([IL_DS]))]), 2, 'NO-VERDICT', ilNV('Scavenge (interleaved)'));
    });
}
const IL_TEETH = [
    ['M-il-drop', [[IL_LINE, '']]],
    ['M-il-young', [[' && (kb == "Scavenge" || kb == "Minor Mark-Sweep")) k = kb }', ') k = kb }']]],
    ['M-il-one', [['  if (k == k0) { kb = k;', '  if (1) { kb = k;']]],
];
test('allocation-diff Q-B123-GCSET: v22 Scavenge (interleaved) / Minor Mark-Sweep (interleaved) read young; share 2/8 vs 5/5 SAME; Mark-Compact (interleaved) and a two-suffix line NO-VERDICT', { skip }, () => {
    ilRow(SCRIPT);
});
test(`allocation-diff Q-B123-GCSET: revert checks (${IL_TEETH.map((x) => x[0]).join(', ')}) fail the row`, { skip }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-ilt-'));
    try {
        for (const [n, edits] of IL_TEETH) {
            const p = variant(dir, n, edits);   // outside throws: a bad anchor is a row error, never a kill
            assert.throws(() => ilRow(p), (e) => { if (capErr(e)) throw e; t.diagnostic(`teeth ${n}: ${e.message.split('\n')[0]}`); return e instanceof assert.AssertionError; }, n);
        }
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
const B123_OLD = '388d7c0';
// [row, the 388d7c0 (= 81cc8f6) ok line, the s1-delta ok line]
const S1_RELABEL = [
    [1, "ok A1' records: 2 Scavenge, start, 3 Scavenge, op 7, end, 1 Scavenge, gcn, 2 Scavenge -> 3x 'Y Scavenge' + 'G 6 1'",
        "ok A1' records: 2 Scavenge, start, 3 Scavenge, op 7, end, 1 Scavenge, gcn, 2 Scavenge -> 3x 'Y Scavenge' + 'G 6 1 2'"],
    [14, "ok A5' records: 5,000 GC lines before start + 5,000 between end and gcn -> exactly 1 record line 'G 10000 5000'",
        "ok A5' records: 5,000 GC lines before start + 5,000 between end and gcn -> exactly 1 record line 'G 10000 5000 0'"],
    [15, "ok A14 gcn_cjs() is p4-guard/0d/gcn.cjs + the R20 main-thread line: sha256 2089e91f.., 2042 bytes",
        "ok A14 gcn_cjs() is p4-guard/0d/gcn.cjs + the R20 main-thread line + S1 D2 + the IPC guard: sha256 92dd437b.., 4623 bytes"],
    [47, "ok A14(b) e2e: 16 count files that are not one canonical decimal line (empty, no newline, sign, leading zero, 10 digits, NUL, CR, 2 lines, ...) -> each 'no guard count'",
        "ok A14(b) e2e: 26 count files that are not one '<count> <delta>' line (empty, no newline, sign, leading zero, 10 digits, NUL, CR, 2 lines, the old one-field 'N', a missing / doubled / signed / padded / lower-case / glued / tab-separated delta, ...) -> each 'no guard count'"],
];
const B123_OLD8 = '4831c3ac';
const b123Have = skip ? 'POSIX hosts only' : (capSync('git', ['cat-file', '-e', `${B123_OLD}^{commit}`], { cwd: PKG, env: GITENV }, 30000, 'git cat-file b123').status === 0 ? true : `commit ${B123_OLD} not available (shallow clone?)`);
const B123_SKIP = skip || (b123Have === true || CI_STRICT ? false : b123Have);
function b123OldRoot(dir) {
    if (b123Have !== true) assert.fail(`${b123Have} (CI=true: a history row fails, never skips)`);
    const g = capSync('git', ['show', `${B123_OLD}:allocation-diff.sh`], { cwd: PKG, env: GITENV, encoding: 'buffer' }, 30000, 'git show allocation-diff.sh b123');
    assert.equal(g.status, 0, `git show ${B123_OLD}:allocation-diff.sh failed (CI_STRICT: an unreachable pin is a failure)`);
    assert.equal(createHash('sha256').update(g.stdout).digest('hex').slice(0, 8), B123_OLD8);
    const p = join(dir, 'b123-old-allocation-diff.sh'); writeFileSync(p, g.stdout); chmodSync(p, 0o755);
    return p;
}
test(`allocation-diff Q-B123-GCSET HEAD twin: git show ${B123_OLD}:allocation-diff.sh reads Scavenge (interleaved) X 'unknown GC kind', exit 2 (red on old)`, { skip: B123_SKIP }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-b123-'));
    try {
        const old = b123OldRoot(dir);
        assert.throws(() => ilRow(old), (e) => { if (capErr(e)) throw e; return e instanceof assert.AssertionError; });
        withA1((g) => a1Verdict(g.run(old, ['--runs', '3', '--zero', g.drv(a1Y3(IL_S22))]), 2, 'NO-VERDICT', ilNV('Scavenge (interleaved)')));
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
test(`allocation-diff Q-B123-GCSET parity: traces without (interleaved) -> byte-identical to ${B123_OLD} (stdout, stderr, exit)`, { skip: B123_SKIP }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-b123p-'));
    try {
        const old = b123OldRoot(dir);
        withA1((g) => {
            const k = (l, a, b) => ilSub(l, a, b);
            const y3 = g.drv(a1Y3(A1_S22)), y1 = g.drv(a1Trace([A1_S22])), z = g.drv(a1Trace([]));
            const cells = [['--zero', y3], ['--zero', z], ['--zero', g.drv(a1Trace([A1_M22]))], ['--zero', g.drv(a1Y3(IL_P22))],
                ['--zero', g.drv(a1Trace([k(A1_S22, ' ms: Scavenge ', ' ms: Foo ')]))],
                ['--zero', g.drv(a1Trace([k(A1_S22, ' ms: Scavenge ', ' ms: Incremental Minor Mark-Sweep ')]))],
                ['--zero', g.drv(a1Trace([k(A1_M22, ' ms: Mark-Compact ', ' ms: Mark-Compact (reduce) ')]))],
                ['--zero', g.drv(a1Y3(k(A1_S22, ' ms: Scavenge ', ' ms: Scavenge (during sweeping) ')))],
                ['--zero', g.drv(a1Y3(k(A1_S22, ' ms: Scavenge ', ' ms: Minor Mark-Sweep (during sweeping) ')))],
                [y3, y3], [y3, y1], [y1, z]];
            for (const c of cells) {
                const rn = g.run(SCRIPT, ['--runs', '3', ...c]);
                const ro = g.run(old, ['--runs', '3', ...c]);
                assert.equal(rn.status, ro.status, `${c}\n${rn.out}\n${ro.out}`);
                assert.equal(rn.stdout, ro.stdout, String(c));
                assert.equal(rn.stderr, ro.stderr, String(c));
            }
        });
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
test(`allocation-diff Q-B123-GCSET parity: the ${B123_OLD} self-test ok labels = the live rows 1-85 (rows 1, 14, 15, 47 relabelled by s1-delta); rows 86-90 = IL1-IL5, 91-106 = S1-1..S1-16, 107-112 = AB1-AB6`, { skip: B123_SKIP }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-b123s-'));
    try {
        const tmp = join(dir, 'tmp'); mkdirSync(tmp);
        const ro = await runSelfTest(b123OldRoot(dir), tmp);
        noTimeout(ro);
        assert.equal(ro.status, 0, ro.stdout + ro.stderr);
        const lo = okLines(ro.stdout), ln = okLines((await base()).stdout);
        assert.equal(lo.length, 85);
        // s1-delta rungs 1 / 2 relabelled rows 1 / 14 (the G records gain a), 15 (the A14 re-pin) and 47 (the A14(b) list):
        // each old label sits at its row on 388d7c0 and becomes the new one; every other row is byte-identical
        const want = lo.slice();
        for (const [row, from, to] of S1_RELABEL) { assert.equal(lo[row - 1], from, `388d7c0 row ${row}`); want[row - 1] = to; }
        assert.deepEqual(ln.slice(0, 85), want);
        for (let i = 86; i <= C; i++) assert.ok(ln[i - 1].startsWith('ok ' + ROW[i]), ln[i - 1]);
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
