// test/import-audit-qa.test.mjs -- unit IA-QA (burst ia-qa, program ia-144-fix, lite-utils 1.5.1): boundary rows
// written by the qa agent from the rulings (RULINGS-audit-fix-150-144.md CURRENT C-IA-2..15 + RULINGS-ia152.md
// A39-A43), independent of the coders. Only boundaries no existing row gates are here.
//
// Rows and the assertion each gates (must-fail evidence = the frozen 278f34f root, sha256-8 ae5b37e7, probed by IA-QA):
//   [qa:ru-00]       C-IA-4 echo: `--runs 00` passes the digit cap, fails the range -> echoed normalised '0'.
//                    ae5b37e7: refused with got '00' (the raw text).
//   [qa:ru-2p64p2]   C-IA-4 / CLI A3: `--runs 2^64 + 2` (wraps to 2 in bash arithmetic) refused as typed, 0 calls.
//                    ae5b37e7: accepted (2 node calls, then a canary NO-VERDICT on stdout, nothing on stderr).
//   [qa:ru-020]      C-IA-4 digit cap N+1 at the range max: `--runs 020` refused as typed '020', 0 calls.
//                    ae5b37e7: accepted as octal 16 (2 node calls).
//   [qa:h-*]         the ruled -h texts, whitespace-collapsed (wrapping is free, the words are binding):
//                    C-IA-2 I4 residual, C-IA-3 pending sentences, C-IA-5 W limit + cause, C-IA-7 seq cause,
//                    C-IA-8 I1 residual, C-IA-9 :27 / :77, C-IA-10 GPROTO, A40 (1) / (2) with their placement.
//                    ae5b37e7: every text is absent from its -h (0 hits each).
//   [qa:doc-*]       C-IA-7 / A40 (2) / C-IA-9: README.md and llms.txt carry the C-IA-7 / A40 (2) cause copies and the
//                    identity sentences (backticks stripped, whitespace collapsed). The Not-detected copies are
//                    gated by import-audit-docs.test.mjs A1 (README / llms block == -h block) together with [qa:h-*].
//                    Revert evidence: the 278f34f README.md / llms.txt (git cat-file) swapped in -> red.
//   [qa:a6-retention control]  CLI A5 / DRIVER A6: a real-node print-8193 audit (the new W / X paths) leaves the
//                    private TMPDIR empty. CONTROL: must pass on BOTH builds (darwin, measured majors only).
//   [qa:a6-retention must-fail]  the same audit on a root copy whose EXIT trap keeps $TMP_DIR must fail that row's
//                    TMPDIR check (withCase), and only that check.
// Spawns: capSync only (spawn-cap.mjs S5). Env stripped per row; each row its own mkdtemp, removed in finally.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync, readFileSync, readdirSync, rmSync, existsSync,
    realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { capSync } from './spawn-cap.mjs';
import { IA_MAJOR, iaRefusal } from './ia-live.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = join(HERE, '..');
const ROOT = join(PKG, 'import-audit.sh');
const STRIP = ['NODE', 'NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS',
    'NODE_TEST_CONTEXT', 'GIT_EDITOR', 'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL', 'IA_ROW', 'IA_TEST_AWK_DIR',
    'BASH_ENV', 'ENV', 'GREP_OPTIONS', 'CDPATH', 'SHELLOPTS', 'BASHOPTS', 'POSIXLY_CORRECT', 'OUTDIR', 'REPORT'];
function cleanEnv(tmp, extra = {}) {
    const e = { ...process.env };
    for (const k of STRIP) e[k] = undefined;   // never a bare delete: child_process re-inserts NODE_V8_COVERAGE
    e.TMPDIR = tmp;
    return { ...e, ...extra };
}
// one row's private dir: dir/{tmp, bin/node (a logging fake), M.mjs}; removed in finally, TMPDIR asserted empty
function withCase(fn) {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'ia-qa-')));
    try {
        const c = { dir, tmp: join(dir, 'tmp'), bin: join(dir, 'bin'), log: join(dir, 'calls.log'),
            mod: join(dir, 'M.mjs') };
        mkdirSync(c.tmp); mkdirSync(c.bin);
        c.node = join(c.bin, 'node');
        writeFileSync(c.node, ['#!/bin/bash', `printf '%s\\n' "$*" >> '${c.log}'`,
            'case "$1" in --version) printf \'v26.8.2\\n\' ;; esac', 'exit 0', ''].join('\n'));
        chmodSync(c.node, 0o755);
        writeFileSync(c.mod, 'export {};\n');
        c.calls = () => (existsSync(c.log) ? readFileSync(c.log, 'utf8').split('\n').slice(0, -1) : []);
        fn(c);
        assert.deepEqual(readdirSync(c.tmp), [], 'the private TMPDIR is not empty after the row');
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}
const run = (c, args, what, cap = 120000, root = ROOT) => capSync('/bin/bash', [root, ...args],
    { cwd: c.dir, encoding: 'utf8', env: cleanEnv(c.tmp), maxBuffer: 1 << 24 }, cap, what);
const msg = (r) => `rc=${r.status}\n--- stdout\n${JSON.stringify(r.stdout)}\n--- stderr\n${JSON.stringify(r.stderr)}`;

// ---- C-IA-4: refusal boundaries no cli row gates -----------------------------------------------------------------
for (const [id, val, echo] of [['ru-00', '00', '0'], ['ru-2p64p2', '18446744073709551618', '18446744073709551618'],
    ['ru-020', '020', '020']]) {
    test(`[qa:${id}] --runs ${val}: rc 2, exactly "--runs must be 2..20, got '${echo}'", 0 node calls (C-IA-4)`, () => {
        withCase((c) => {
            const r = run(c, ['--node', c.node, '--runs', val, c.mod], `ia-qa ${id}`);
            assert.equal(r.status, 2, msg(r));
            assert.equal(r.stderr, `import-audit: --runs must be 2..20, got '${echo}'\nVERDICT NO-VERDICT\n`, msg(r));
            assert.equal(r.stdout, '', msg(r));
            assert.deepEqual(c.calls(), [], `node calls\n${msg(r)}`);
        });
    });
}

// ---- -h ruled texts ---------------------------------------------------------------------------------------------
const flat = (s) => s.replace(/\s+/g, ' ');
function helpText() {
    let out = null;
    withCase((c) => {
        const r = run(c, ['-h'], 'ia-qa -h', 60000);
        assert.equal(r.status, 2, msg(r));
        out = r.stdout;
    });
    return out;
}
function section(text, start, what) {
    const i = text.indexOf(start);
    assert.ok(i >= 0, `-h has no "${start}" (${what})`);
    const j = text.indexOf('\n\n', i);
    return flat(j < 0 ? text.slice(i) : text.slice(i, j));
}
const ND = 'Not detected (known limits):';
const NV = '2 NO-VERDICT';
const H_ROWS = [
    ['h-ciai2-i4', ND, 'C-IA-2 I4 residual (A27 verbatim)', 'global lexical bindings made by a classic script '
        + '(vm.runInThisContext or vm.Script: const / let / class at its top level) '
        + 'are not globalThis keys and are not '
        + 'seen when the name is new (one that shadows an existing own global reads `G changed <key> [lexical]`)'],
    ['h-ciai2-codegen', NV, 'C-IA-2 disallow-codegen cause', 'or `--v8-flags --disallow-code-generation-from-strings` '
        + '(the lexical probe cannot run, so the protector liveness canary fails: "protector liveness canary failed '
        + '(driver exited 1)"),'],
    ['h-ciai3-pending', ND, 'C-IA-3 pending sentences', 'work a module starts at import whose callback needs a later '
        + 'event-loop turn (crypto, zlib; on node 26 / 27 also fs callbacks and fs/promises) is not seen: '
        + 'node lists no '
        + 'active resource for it; the same fs.readFile module reads DIRTY (`H FSReqCallback`) on node 24 and CLEAN on '
        + '26 / 27;'],
    ['h-ciai5-limit+a40-1', ND, 'C-IA-5 Known limit, A40 (1) right after it', 'a write larger than the pipe buffer '
        + '(8192 bytes on macOS) to stdout at import reads NO-VERDICT; a protector invalidation or GC line V8 drops '
        + 'while a stdout write MODULE made at import keeps the fd-1 pipe full mid-window, when the pipe drains before '
        + 'the end marker (a pipe still full at the end marker reads NO-VERDICT);'],
    ['h-ciai5-cause+a40-2', NV, 'C-IA-5 W cause (A29 text), A40 (2) right after it', 'or "the module left <n> bytes '
        + 'unwritten on stdout at window end (a write larger than the pipe buffer (8192 bytes on macOS))" (a write '
        + 'MODULE made at import was still queued at end), or an EAGAIN at the end-marker write: "fd 1 pipe full at '
        + 'the end marker (EAGAIN): trace lines may be lost" (V8 may have dropped trace lines on the full pipe),'],
    ['h-ciai7-seq', NV, 'C-IA-7 run-loop cause', 'or a run loop that ran a different number of audits than --runs '
        + '(e.g. a missing or failing seq),'],
    ['h-ciai8-i1', ND, 'C-IA-8 I1 residual (A34 verbatim)', 'an assignment to performance (on node 26 / 27 also '
        + 'localStorage, sessionStorage) is not seen: node\'s setter for these accessor globals keeps the descriptor'],
    ['h-ciai9-27', '0 CLEAN', 'C-IA-9 :27', '(by descriptor; Buffer / process also by identity; plain-identifier '
        + 'globals also by lexical shadow)'],
    ['h-ciai9-77', 'Global statics,', 'C-IA-9 :77', 'each getter runs once before the baseline and once after import '
        + '(an identity check)'],
    ['h-ciai10-gproto', ND, 'C-IA-10 GPROTO limit', 'other hidden objects not in the 11, the global '
        + 'object\'s own [[Prototype]] included, module-private classes)'],
];
for (const [id, start, what, want] of H_ROWS) {
    test(`[qa:${id}] -h section "${start}" holds the ruled text: ${what}`, () => {
        const sec = section(helpText(), start, what);
        assert.ok(sec.includes(want), `${what}: not found in the -h section "${start}":\n${sec}`);
    });
}

// ---- README / llms.txt copies of the -h run-loop / EAGAIN causes + identity sentences (C-IA-7, A40 (2), C-IA-9) -----
const docFlat = (f) => flat(readFileSync(join(PKG, f), 'utf8').split('`').join(''));
const DOC_WANT = [
    ['C-IA-7', 'a run loop that ran a different number of audits than --runs (e.g. a missing or failing seq)'],
    ['A40 (2)', 'an EAGAIN at the end-marker write (fd 1 pipe full at the end marker (EAGAIN): '
        + 'trace lines may be lost)'],
    ['C-IA-9 :27', 'Buffer / process also by identity; plain-identifier globals also by lexical shadow'],
    ['C-IA-9 :77', 'once before the baseline and once after import (an identity check)'],
];
for (const f of ['README.md', 'llms.txt']) {
    test(`[qa:doc-${f}] ${f} carries the C-IA-7 / A40 (2) / C-IA-9 copies (revert: the 278f34f ${f})`, () => {
        const t = docFlat(f);
        const miss = DOC_WANT.filter(([, w]) => !t.includes(w)).map(([k]) => k);
        assert.deepEqual(miss, [], `${f} lacks: ${miss.join(', ')}`);
    });
}

// ---- A6 retention CONTROL (both builds): a real-node audit of print-8193 leaves the private TMPDIR empty ----------
const A6SKIP = process.platform !== 'darwin' ? `platform ${process.platform}: print-8193 is a darwin row (A29)`
    : iaRefusal(IA_MAJOR) !== null ? `node major ${IA_MAJOR} is a refusal leg (24 / 26 / 27 only)` : false;
function a6Audit(c, root) {
    const fx = join(HERE, 'fixtures', 'import-audit-b2', 'print-8193.mjs');
    const r = run(c, ['--node', process.execPath, '--runs', '2', '--timeout', '15', fx], 'ia-qa a6', 180000, root);
    assert.ok(r.status === 1 || r.status === 2, msg(r));
    assert.match(r.stdout, /\nVERDICT (DIRTY|NO-VERDICT)\n$/, msg(r));
}
test('[qa:a6-retention control] CONTROL (passes on both builds): a real-node print-8193 audit, rc 1 or 2, '
    + 'private TMPDIR empty', { skip: A6SKIP }, () => {
    withCase((c) => a6Audit(c, ROOT));
});
const TRAP_RM = '|| rm -rf -- \\"\\$TMP_DIR\\"; (exit';
test('[qa:a6-retention must-fail] the same audit on a root whose EXIT trap keeps $TMP_DIR -> fails the TMPDIR check',
    { skip: A6SKIP }, () => {
        const parts = readFileSync(ROOT, 'latin1').split(TRAP_RM);
        assert.equal(parts.length, 2, `EXIT trap anchor matched ${parts.length - 1} times, want 1`);
        let kept = null;
        assert.throws(() => withCase((c) => {
            const root = join(c.dir, 'import-audit.sh');
            writeFileSync(root, parts.join('|| :; (exit'), 'latin1');
            a6Audit(c, root);
            kept = readdirSync(c.tmp);
        }), { name: 'AssertionError', message: /^the private TMPDIR is not empty after the row/ });
        assert.ok(kept !== null && kept.length === 1 && kept[0].startsWith('import-audit.'), `kept: ${kept}`);
    });
