// test/build.test.mjs -- build.sh drift gate (A3), fail-closed aborts (A4), determinism / retention (A5).
// Oracle: the build.sh contract in .handoff/PLAN-phase1.md TASK 3, not the implementation. Every case builds
// into a temp dir; anything that mutates src/ or lib/ works on a copy of the repo, never the live tree.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import {
    mkdtempSync, readFileSync, writeFileSync, readdirSync, mkdirSync, cpSync, rmSync, existsSync, statSync, symlinkSync, chmodSync,
    renameSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Every row is synchronous spawnSync, which buffers each report until the event loop turns: a file death then shows
// 0 subtests. Yield once BEFORE each test so the previous test's report flushes (afterEach runs before its own
// test's report, so it would lose the last pass; proven by test/death-signature.test.mjs teeth, b27 u2-instr).
beforeEach(() => new Promise((r) => setImmediate(r)));

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const SHELLS = ['bash', '/bin/bash'];
const NAME = 'inlining-budget-diff.sh';
const GEN = readdirSync(join(ROOT, 'src')).filter((f) => f.endsWith('.sh')).sort();   // the build roster, read from src/
// The .mjs allowlist, typed from SPEC-alloc-per-op.md 4.G3 TASK 4 (never read from build.sh or src/): build.sh copies
// each src/<name>.mjs verbatim to the root.
const MJS = ['alloc-per-op.mjs'];
const MJS_NAME = MJS[0];
const MJS_SRC = `src/${MJS_NAME}`;

const tmps = [];
function mk(prefix) { const d = mkdtempSync(join(tmpdir(), prefix)); tmps.push(d); return d; }
function cleanup() { for (const d of tmps.splice(0)) rmSync(d, { recursive: true, force: true }); }

// A copy of the repo's build inputs and generated outputs: build.sh, src/, lib/, root *.sh and *.mjs.
function repoCopy() {
    const d = mk('bld-copy-');
    cpSync(join(ROOT, 'build.sh'), join(d, 'build.sh'));
    cpSync(join(ROOT, 'src'), join(d, 'src'), { recursive: true });
    cpSync(join(ROOT, 'lib'), join(d, 'lib'), { recursive: true });
    for (const f of readdirSync(ROOT)) if (f.endsWith('.sh') || f.endsWith('.mjs')) cpSync(join(ROOT, f), join(d, f));
    return d;
}
function build(dir, out, shell = 'bash') {
    const args = ['build.sh'];
    if (out !== undefined) args.push(out);
    return capSync(shell, args, { cwd: dir, encoding: 'utf8' }, 60000, `${shell} build.sh`);
}
// the root tools: *.sh minus build.sh, plus *.mjs (the drift set check)
function rootTools(dir) { return readdirSync(dir).filter((f) => (f.endsWith('.sh') && f !== 'build.sh') || f.endsWith('.mjs')).sort(); }
function tmpLeft(dir) { return readdirSync(dir).filter((f) => /^\..*\.tmp\./.test(f)); }

// Drift report: every problem between a built dir and the committed root files of `repo`.
//   differs:<f>  built file not byte-equal to root file; missing-root:<f> built but not committed;
//   stray:<f>    root *.sh (minus build.sh) or *.mjs that the build does not produce; mode:<f> exec bits differ.
function drift(builtDir, repo) {
    const built = readdirSync(builtDir).filter((f) => !f.startsWith('.')).sort();
    const probs = [];
    for (const f of built) {
        const rp = join(repo, f);
        if (!existsSync(rp)) probs.push('missing-root:' + f);
        else if (!readFileSync(join(builtDir, f)).equals(readFileSync(rp))) probs.push('differs:' + f);
        else if ((statSync(join(builtDir, f)).mode & 0o111) !== (statSync(rp).mode & 0o111)) probs.push('mode:' + f);
    }
    for (const f of rootTools(repo)) if (!built.includes(f)) probs.push('stray:' + f);
    return probs;
}
function editOnce(path, from, to) {
    const s = readFileSync(path, 'utf8');
    const n = s.split(from).length - 1;
    assert.equal(n, 1, `anchor ${JSON.stringify(from)} must match exactly once in ${path}, matched ${n}`);
    writeFileSync(path, s.replace(from, () => to));
}

// ---- A3: drift ----
for (const shell of SHELLS) {
    const skipShell = skip || (shell !== 'bash' && !existsSync(shell) ? `${shell} absent` : false);
    test(`A3 drift (${shell}): live build equals committed root scripts, same file set`, { skip: skipShell }, () => {
        try {
            const out = mk('bld-out-');
            const r = build(ROOT, out, shell);
            assert.equal(r.status, 0, r.stdout + r.stderr);
            assert.deepEqual(drift(out, ROOT), []);
            assert.ok(readdirSync(out).includes(NAME));
            assert.ok(readdirSync(out).includes(MJS_NAME));
        } finally { cleanup(); }
    });
}

test('A3 drift: a stray root extra.sh fails the set check', { skip }, () => {
    try {
        const copy = repoCopy();
        writeFileSync(join(copy, 'extra.sh'), '#!/usr/bin/env bash\n');
        const out = mk('bld-out-');
        assert.equal(build(copy, out).status, 0);
        assert.deepEqual(drift(out, copy), ['stray:extra.sh']);
    } finally { cleanup(); }
});

test('A3 drift: lib mutant differs in exactly the src files that include lib/common.sh, revert is 0', { skip }, () => {
    try {
        const copy = repoCopy();
        // expected set derived from the build inputs (exact marker line), not hardcoded
        const users = readdirSync(join(copy, 'src')).filter((f) => f.endsWith('.sh') &&
            readFileSync(join(copy, 'src', f), 'utf8').split('\n').includes('# @include lib/common.sh')).sort();
        assert.ok(users.length >= 2, 'expected >= 2 src files including lib/common.sh: ' + users);
        const lib = join(copy, 'lib', 'common.sh');
        const orig = readFileSync(lib);
        editOnce(lib, 'echo DIFF', 'echo SAME');          // root file deliberately NOT rebuilt
        const out1 = mk('bld-out-');
        assert.equal(build(copy, out1).status, 0);
        assert.deepEqual(drift(out1, copy), users.map((f) => 'differs:' + f));
        writeFileSync(lib, orig);                          // revert
        const out2 = mk('bld-out-');
        assert.equal(build(copy, out2).status, 0);
        assert.deepEqual(drift(out2, copy), []);
    } finally { cleanup(); }
});

test('A3 drift: a hand-edited root file is exactly 1 mismatch', { skip }, () => {
    try {
        const copy = repoCopy();
        const p = join(copy, NAME);
        writeFileSync(p, readFileSync(p, 'utf8') + '# hand edit\n');
        const out = mk('bld-out-');
        assert.equal(build(copy, out).status, 0);
        assert.deepEqual(drift(out, copy), ['differs:' + NAME]);
    } finally { cleanup(); }
});

// ---- A4: fail closed ----
// [label, mutate(copy), basename the stderr must name]
const appendTo = (rel, text) => (c) => writeFileSync(join(c, rel), readFileSync(join(c, rel), 'utf8') + text);
const CASES = [
    ['missing include', appendTo(`src/${NAME}`, '# @include lib/nope.sh\n'), 'nope.sh'],
    ['lib includes itself', appendTo('lib/common.sh', '# @include lib/common.sh\n'), 'common.sh'],
    ['lib includes another lib', appendTo('lib/args.sh', '# @include lib/common.sh\n'), 'args.sh'],
    ['lib near-miss: case-insensitive @Include', appendTo('lib/args.sh', '# @Include lib/common.sh\n'), 'lib/args.sh'],
    ['near-miss: two spaces after #', appendTo(`src/${NAME}`, '#  @include lib/common.sh\n'), NAME],
    ['near-miss: trailing space', appendTo(`src/${NAME}`, '# @include lib/common.sh \n'), NAME],
    ['lib without final newline', (c) => {
        const p = join(c, 'lib', 'args.sh');
        const b = readFileSync(p);
        assert.equal(b[b.length - 1], 0x0a);
        writeFileSync(p, b.subarray(0, b.length - 1));
    }, 'args.sh'],
    ['src/build.sh', (c) => writeFileSync(join(c, 'src', 'build.sh'), '#!/usr/bin/env bash\n'), 'src/build.sh'],
    ['near-miss: case-insensitive @Include', appendTo(`src/${NAME}`, '# @Include lib/common.sh\n'), 'malformed @include marker'],
    ['off-grammar marker at a real file (lib/./common.sh)', appendTo(`src/${NAME}`, '# @include lib/./common.sh\n'), NAME],
    ['NUL byte in src', appendTo(`src/${NAME}`, 'x=1\0y=2\n'), `NUL byte`],
    ['NUL byte in src names the file', appendTo(`src/${NAME}`, 'x=1\0y=2\n'), `src/${NAME}`],
    ['NUL byte in lib', appendTo('lib/args.sh', 'x=1\0y=2\n'), 'NUL byte'],
    ['NUL byte in lib names the file', appendTo('lib/args.sh', 'x=1\0y=2\n'), 'lib/args.sh'],
    ['lib with only #: lines', (c) => writeFileSync(join(c, 'lib', 'args.sh'), '#: nothing\n'), 'lib/args.sh'],
    ['generated output fails bash -n', appendTo(`src/${NAME}`, 'if then\n'), `src/${NAME}`],
];

for (const [label, mutate, named] of CASES) {
    test(`A4 fail closed: ${label}`, { skip }, () => {
        try {
            const copy = repoCopy();
            const before = readFileSync(join(copy, NAME));
            const beforeMjs = readFileSync(join(copy, MJS_NAME));   // a missing root .mjs fails here (never SKIP)
            mutate(copy);
            const r = build(copy);                       // default OUTDIR = copy root
            assert.equal(r.status, 2, r.stdout + r.stderr);
            assert.match(r.stderr, /^build\.sh: /m);
            assert.ok(r.stderr.includes(named), `stderr must name ${named}: ${r.stderr}`);
            assert.ok(readFileSync(join(copy, NAME)).equals(before), 'root script changed by an aborted build');
            assert.ok(readFileSync(join(copy, MJS_NAME)).equals(beforeMjs), 'root .mjs changed by an aborted build');
            assert.deepEqual(tmpLeft(copy), []);
        } finally { cleanup(); }
    });
}

// ---- A5: determinism / retention ----
test('A5: 5 builds into one OUTDIR are byte-identical; aborts leave exactly 1 file and no temps', { skip }, () => {
    try {
        const out = mk('bld-out-');
        let first = null;
        for (let i = 0; i < 5; i++) {
            const r = build(ROOT, out);
            assert.equal(r.status, 0, r.stdout + r.stderr);
            const cur = readFileSync(join(out, NAME));
            if (first === null) first = cur; else assert.ok(cur.equals(first), `build ${i} differs`);
        }
        assert.deepEqual(readdirSync(out).sort(), [...GEN, ...MJS].sort());   // G3 A1: every src .sh + 1 .mjs, 0 temps
        for (const [label, mutate] of CASES) {
            const copy = repoCopy();
            mutate(copy);
            const r = build(copy, out);
            assert.equal(r.status, 2, `${label}: ${r.stdout}${r.stderr}`);
        }
        assert.deepEqual(readdirSync(out).sort(), [...GEN, ...MJS].sort());  // exactly the built set => 0 .tmp leftovers
        assert.ok(readFileSync(join(out, NAME)).equals(first));
        assert.deepEqual(tmpLeft(out), []);
    } finally { cleanup(); }
});

test('A4 fail closed: an abort on a later src publishes no earlier output', { skip }, () => {
    try {
        const copy = repoCopy();
        writeFileSync(join(copy, 'src', 'a-ok.sh'), '#!/bin/bash\necho ok\n');
        appendTo(`src/${NAME}`, '#  @include lib/common.sh\n')(copy);
        const r = build(copy);
        assert.equal(r.status, 2, r.stdout + r.stderr);
        assert.equal(existsSync(join(copy, 'a-ok.sh')), false, 'a-ok.sh published by an aborted build');
        assert.deepEqual(tmpLeft(copy), []);
    } finally { cleanup(); }
});

test('A5: build from cwd / by absolute path into a new nested OUTDIR equals the committed scripts', { skip }, () => {
    try {
        const out = join(mk('bld-out-'), 'new', 'dir');
        const r = capSync('bash', [join(ROOT, 'build.sh'), out], { cwd: '/', encoding: 'utf8' }, 60000, 'bash build.sh (cwd /)');
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.deepEqual(drift(out, ROOT), []);
    } finally { cleanup(); }
});

// ---- G3 (b88 B1): the .mjs step. ORACLE: .handoff/SPEC-alloc-per-op.md 4.G3 TASKS 2 / 4 and ASSERTIONS 1-4 (CURRENT
// C-25 / C-31 change none of them). A .mjs is copied byte for byte (never through the .sh expander), checked, made
// executable and moved only by the one final move loop, all or nothing with the .sh outputs. Must-fail controls:
// the HEAD build.sh (no .mjs step) turns the A5 set row, the verbatim rows, the drift baseline and every MJS_CASES
// row red (.handoff/b88/b1/revert.txt); each named build.sh mutant is in .handoff/b88/b1/mutants.txt.
const MJS_LINE1 = '#!/usr/bin/env node';

test('G3 A2 verbatim: the live build copies src .mjs byte for byte, executable', { skip }, () => {
    try {
        const out = mk('bld-out-');
        const r = build(ROOT, out);
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.ok(readFileSync(join(out, MJS_NAME)).equals(readFileSync(join(ROOT, MJS_SRC))), 'built .mjs differs from src');
        assert.equal(statSync(join(out, MJS_NAME)).mode & 0o777, 0o755);
        assert.deepEqual(tmpLeft(out), []);
    } finally { cleanup(); }
});

test('G3 A2 verbatim: planted @SCRIPT@ and "# @include lib/common.sh" lines in the src .mjs pass through untouched', { skip }, () => {
    try {
        const copy = repoCopy();
        const p = join(copy, MJS_SRC);
        const PLANT_S = '@SCRIPT@';
        const PLANT_I = '# @include lib/common.sh';
        writeFileSync(p, readFileSync(p, 'utf8') + `/*\n${PLANT_S}\n${PLANT_I}\n*/\n`);   // a block comment: node --check passes
        const out = mk('bld-out-');
        const r = build(copy, out);
        assert.equal(r.status, 0, r.stdout + r.stderr);
        const got = readFileSync(join(out, MJS_NAME));
        assert.ok(got.equals(readFileSync(p)), 'built .mjs is not byte-equal to the planted src');
        const lines = got.toString('utf8').split('\n');
        assert.equal(lines.filter((l) => l === PLANT_S).length, 1, '@SCRIPT@ line count');
        assert.equal(lines.filter((l) => l === PLANT_I).length, 1, '@include line count');
    } finally { cleanup(); }
});

// drift: each mutation of a copy yields exactly one finding; the unmutated copy yields none
const DRIFT_MUTS = [
    ['none (baseline)', () => {}, []],
    ['root .mjs 1-byte edit', (c) => {
        const p = join(c, MJS_NAME);
        const b = readFileSync(p);
        const i = b.indexOf(0x0a) + 1;                 // first byte of line 2 (line 1 stays the shebang)
        b[i] = b[i] === 0x2f ? 0x2a : 0x2f;
        writeFileSync(p, b);
    }, [`differs:${MJS_NAME}`]],
    ['src .mjs edited, root not rebuilt', appendTo(MJS_SRC, '// src edit\n'), [`differs:${MJS_NAME}`]],
    ['root .mjs removed', (c) => rmSync(join(c, MJS_NAME)), [`missing-root:${MJS_NAME}`]],
    ['stray root extra.mjs', (c) => writeFileSync(join(c, 'extra.mjs'), MJS_LINE1 + '\n'), ['stray:extra.mjs']],
    ['root .mjs chmod 0644', (c) => chmodSync(join(c, MJS_NAME), 0o644), [`mode:${MJS_NAME}`]],
];
for (const [label, mutate, want] of DRIFT_MUTS) {
    test(`G3 A3 drift: ${label} -> ${JSON.stringify(want)}`, { skip }, () => {
        try {
            const copy = repoCopy();
            mutate(copy);
            const out = mk('bld-out-');
            const r = build(copy, out);
            assert.equal(r.status, 0, r.stdout + r.stderr);
            assert.deepEqual(drift(out, copy), want);
        } finally { cleanup(); }
    });
}

// fail closed: [label, mutate(copy), what stderr must hold (the file + the check), run(copy) or undefined]
const exportedNodeFn = (copy) => capSync('bash', ['-c', 'node() { return 0; }; export -f node; exec bash build.sh', 'build'],
    { cwd: copy, encoding: 'utf8' }, 60000, 'bash build.sh (node is an exported function)');
// a node preload that exits 0 would make `node --check` pass a broken file unless build.sh unsets NODE_OPTIONS
const nodeOptionsPreload = (c) => {
    const pre = join(mk('bld-pre-'), 'exit0.cjs');
    writeFileSync(pre, 'process.exit(0);\n');
    return capSync('bash', ['build.sh'], { cwd: c, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '--require=' + pre } },
        60000, 'bash build.sh (NODE_OPTIONS preload)');
};
// a cp first on PATH that copies, then appends one byte to the destination: only the cmp -s check can catch it
const corruptingCp = (c) => {
    const fake = mk('bld-fakecp-');
    writeFileSync(join(fake, 'cp'), '#!/bin/sh\n/bin/cp "$@" || exit $?\nfor a in "$@"; do last=$a; done\nprintf x >> "$last"\n');
    chmodSync(join(fake, 'cp'), 0o755);
    return capSync('bash', ['build.sh'], { cwd: c, encoding: 'utf8', env: { ...process.env, PATH: fake + ':' + process.env.PATH } },
        60000, 'bash build.sh (corrupting cp on PATH)');
};
const MJS_CASES = [
    ['src .mjs absent', (c) => rmSync(join(c, MJS_SRC)), `${MJS_SRC}: not found`],
    ['NUL byte in the src .mjs', appendTo(MJS_SRC, '// x\0y\n'), `${MJS_SRC}: contains a NUL byte`],
    ['src .mjs without final newline', (c) => {
        const p = join(c, MJS_SRC);
        const b = readFileSync(p);
        assert.equal(b[b.length - 1], 0x0a);
        writeFileSync(p, b.subarray(0, b.length - 1));
    }, `${MJS_SRC}: empty or no final newline`],
    ['src .mjs line 1 not the shebang', (c) => {
        const p = join(c, MJS_SRC);
        const s = readFileSync(p, 'utf8');
        assert.ok(s.startsWith(MJS_LINE1 + '\n'), 'src line 1 is the shebang');
        writeFileSync(p, '#!/usr/bin/node' + s.slice(MJS_LINE1.length));
    }, `${MJS_SRC}: line 1 is not exactly`],
    ['src .mjs fails node --check', appendTo(MJS_SRC, 'if (\n'), `${MJS_SRC}: node --check fails`],
    ['unknown src/x.mjs', (c) => writeFileSync(join(c, 'src', 'x.mjs'), MJS_LINE1 + '\n'), 'src/x.mjs: not on the .mjs allowlist'],
    ['node is not an absolute path (exported function)', () => {}, `${MJS_SRC}: node --check needs node at an absolute path`, exportedNodeFn],
    // review b88 B1 r1 (gate teeth): NODE_OPTIONS unset (O4), line 1 exact (O6), regular file / no symlink (O3), cmp -s (O1)
    ['NODE_OPTIONS preload exits 0', appendTo(MJS_SRC, 'if (\n'), `${MJS_SRC}: node --check fails`, nodeOptionsPreload],
    ['src .mjs line 1 ends in CR (CRLF shebang)', (c) => {
        const p = join(c, MJS_SRC);
        const s = readFileSync(p, 'utf8');
        assert.ok(s.startsWith(MJS_LINE1 + '\n'));
        writeFileSync(p, MJS_LINE1 + '\r' + s.slice(MJS_LINE1.length));
    }, `${MJS_SRC}: line 1 is not exactly`],
    ['src .mjs is a symlink', (c) => {
        const p = join(c, MJS_SRC);
        renameSync(p, join(c, 'src', 'real.txt'));
        symlinkSync('real.txt', p);
    }, `${MJS_SRC}: not a regular file`],
    ['src .mjs is a directory', (c) => { const p = join(c, MJS_SRC); rmSync(p); mkdirSync(p); }, `${MJS_SRC}: not a regular file`],
    ['cp corrupts the copy (fake cp first on PATH)', () => {}, `${MJS_SRC}: copy is not byte-equal to its src`, corruptingCp],
];
for (const [label, mutate, named, run] of MJS_CASES) {
    test(`G3 A4 fail closed: ${label}`, { skip }, () => {
        try {
            const copy = repoCopy();
            const before = readFileSync(join(copy, NAME));
            const beforeMjs = readFileSync(join(copy, MJS_NAME));
            mutate(copy);
            const r = run ? run(copy) : build(copy);   // default OUTDIR = copy root
            assert.equal(r.status, 2, r.stdout + r.stderr);
            assert.match(r.stderr, /^build\.sh: /m);
            assert.ok(r.stderr.includes(named), `stderr must hold ${named}: ${r.stderr}`);
            assert.ok(readFileSync(join(copy, NAME)).equals(before), 'root script changed by an aborted build');
            assert.ok(readFileSync(join(copy, MJS_NAME)).equals(beforeMjs), 'root .mjs changed by an aborted build');
            assert.deepEqual(tmpLeft(copy), []);
        } finally { cleanup(); }
    });
}

test('G3 A4 cross-kind all or nothing: a hand-edited root .sh survives a .mjs abort, a hand-edited root .mjs survives a .sh abort', { skip }, () => {
    try {
        // (a) the .mjs step aborts AFTER every .sh output passed (node --check): no .sh output may be published
        const c1 = repoCopy();
        appendTo(NAME, '# hand edit\n')(c1);
        const sh1 = readFileSync(join(c1, NAME));
        const mjs1 = readFileSync(join(c1, MJS_NAME));
        appendTo(MJS_SRC, 'if (\n')(c1);
        const r1 = build(c1);
        assert.equal(r1.status, 2, r1.stdout + r1.stderr);
        assert.ok(r1.stderr.includes(`${MJS_SRC}: node --check fails`), r1.stderr);
        assert.ok(readFileSync(join(c1, NAME)).equals(sh1), 'hand-edited root .sh overwritten by a .mjs abort');
        assert.ok(readFileSync(join(c1, MJS_NAME)).equals(mjs1), 'root .mjs changed by a .mjs abort');
        assert.deepEqual(tmpLeft(c1), []);
        // (b) a .sh output fails bash -n: the root .mjs may not be published either
        const c2 = repoCopy();
        appendTo(MJS_NAME, '// hand edit\n')(c2);
        const mjs2 = readFileSync(join(c2, MJS_NAME));
        appendTo(`src/${NAME}`, 'if then\n')(c2);
        const r2 = build(c2);
        assert.equal(r2.status, 2, r2.stdout + r2.stderr);
        assert.ok(r2.stderr.includes(`src/${NAME}`), r2.stderr);
        assert.ok(readFileSync(join(c2, MJS_NAME)).equals(mjs2), 'hand-edited root .mjs overwritten by a .sh abort');
        assert.deepEqual(tmpLeft(c2), []);
    } finally { cleanup(); }
});

// ---- N1: OUTDIR must not be src/ or lib/ ----
function hashTree(dir) {
    const out = {};
    for (const d of ['src', 'lib']) for (const f of readdirSync(join(dir, d)).sort()) out[`${d}/${f}`] = readFileSync(join(dir, d, f)).toString('base64');
    return out;
}
for (const kind of ['src', 'symlink to lib']) {
    test(`N1: OUTDIR = ${kind} is refused, src/ and lib/ unchanged`, { skip }, () => {
        try {
            const copy = repoCopy();
            const before = hashTree(copy);
            let out = 'src';
            if (kind !== 'src') { out = join(mk('bld-link-'), 'l'); symlinkSync(join(copy, 'lib'), out); }
            const r = build(copy, out);
            assert.equal(r.status, 2, r.stdout + r.stderr);
            assert.ok(r.stderr.includes('must not be src/ or lib/'), r.stderr);
            assert.deepEqual(hashTree(copy), before);
            assert.deepEqual(tmpLeft(copy), []);
        } finally { cleanup(); }
    });
}

// ---- N2 extras: root script unchanged is covered by the CASES loop (NUL rows) ----

// ---- N3: only LEADING #: lines are stripped from a lib ----
test('N3: a trailing "#: kept" line in a lib survives exactly once', { skip }, () => {
    try {
        const copy = repoCopy();
        appendTo('lib/args.sh', '#: kept\n')(copy);
        const out = mk('bld-out-');
        const r = build(copy, out);
        assert.equal(r.status, 0, r.stdout + r.stderr);
        const text = readFileSync(join(out, NAME), 'utf8');
        assert.equal(text.split('\n#: kept\n').length - 1, 1);
    } finally { cleanup(); }
});

// ---- N5: a read-only OUTDIR aborts with "cannot write", not the generic trap message ----
test('N5: a read-only OUTDIR aborts with status 2, "cannot write", and no output', { skip: skip || process.getuid?.() === 0 }, () => {
    const o = mk('bld-ro-');
    try {
        const copy = repoCopy();
        chmodSync(o, 0o555);
        let r;
        try { r = build(copy, o); } finally { chmodSync(o, 0o755); }   // restore before any assert so cleanup works
        assert.equal(r.status, 2, r.stdout + r.stderr);
        assert.match(r.stderr, /cannot write/);
        assert.deepEqual(readdirSync(o), []);
    } finally { cleanup(); }
});

// ---- N6: a non-UTF-8 byte under a UTF-8 locale builds byte-exact ----
// Teeth on BSD/macOS tr only (GNU tr is byte-oriented, so on Linux this passes even without LC_ALL=C).
test('N6: a 0xff byte in a lib under LC_ALL=en_US.UTF-8 builds byte-exact', { skip }, () => {
    try {
        const copy = repoCopy();
        const p = join(copy, 'lib', 'args.sh');
        const probe = Buffer.from('# \xff\n', 'latin1');
        writeFileSync(p, Buffer.concat([readFileSync(p), probe]));
        const out = mk('bld-out-');
        const r = capSync('bash', ['build.sh', out], {
            cwd: copy, encoding: 'utf8', env: { ...process.env, LC_ALL: 'en_US.UTF-8' },
        }, 60000, 'bash build.sh (LC_ALL UTF-8)');
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.ok(readFileSync(join(out, NAME)).includes(probe), 'output lost the 0xff byte');
    } finally { cleanup(); }
});

// ---- N4: an unexpected command failure aborts closed via the EXIT trap ----
test('N4: a failing chmod aborts with status 2 and "unexpected error"', { skip }, () => {
    try {
        const copy = repoCopy();
        const fake = mk('bld-fake-');
        writeFileSync(join(fake, 'chmod'), '#!/bin/sh\nexit 1\n');
        chmodSync(join(fake, 'chmod'), 0o755);
        const out = mk('bld-out-');
        const r = capSync('bash', ['build.sh', out], {
            cwd: copy, encoding: 'utf8', env: { ...process.env, PATH: fake + ':' + process.env.PATH },
        }, 60000, 'bash build.sh (failing chmod)');
        assert.equal(r.status, 2, r.stdout + r.stderr);
        assert.match(r.stderr, /unexpected error/);
        assert.deepEqual(readdirSync(out), []);
    } finally { cleanup(); }
});

// ---- MD-46 G1 TASK 7 / G4 TASK 7: the roster of src files that include lib/v8flags.sh ----
// ORACLE: .handoff/PLAN-md46.md G1 TASK 7 (subset) as tightened by G4 TASK 7 (equality, after G5 B1 landed): the set
// must EQUAL {deopt-diff, bytecode-budget, ic-diff, allocation-diff, inlining-budget-diff, shape-diff, code-size-diff,
// import-audit, heap-count-diff, ir-diff}
// (ibd joined under MD-54, U1 b55; shape-diff under 1.2.0, b105 G-X B1 TASK 5; code-size-diff under 1.3.0, csd-130 G3
// TASK 1; import-audit under 1.4.0, ia-140 G1 T7; heap-count-diff, hcd G2b B1; ir-diff, L8 G2b B1). Marker grammar: build.sh header (the WHOLE line). The controls
// prove the predicate has teeth both ways: a fictitious x.sh holding the marker (an extra member), and an ic, a
// shape-diff, a code-size-diff, an import-audit, a heap-count-diff or an ir-diff src copy with the marker removed (a missing
// member) each fail it.
const V8FL_MARKER = '# @include lib/v8flags.sh';
const V8FL_ALLOWED = new Set(['deopt-diff', 'bytecode-budget', 'ic-diff', 'allocation-diff', 'inlining-budget-diff', 'shape-diff',
    'code-size-diff', 'import-audit', 'heap-count-diff', 'ir-diff']);
function includesV8fl(text) { return text.split('\n').includes(V8FL_MARKER); }
function v8flRoster(srcTexts) { // Map<file, text> -> sorted names (no .sh) of the files that include the fragment
    return [...srcTexts].filter(([, t]) => includesV8fl(t)).map(([f]) => f.replace(/\.sh$/, '')).sort();
}
function v8flRosterOk(srcTexts) {
    const set = v8flRoster(srcTexts);
    return set.length === V8FL_ALLOWED.size && set.every((n) => V8FL_ALLOWED.has(n));
}
const liveSrc = () => new Map(GEN.map((f) => [f, readFileSync(join(ROOT, 'src', f), 'utf8')]));

function assertV8flRoster(m) {
    assert.ok(m.has(NAME), 'ibd src must be in the roster read from src/');
    const set = v8flRoster(m);
    for (const n of set) assert.ok(V8FL_ALLOWED.has(n), `${n} may not include lib/v8flags.sh`);
    assert.deepEqual(set, [...V8FL_ALLOWED].sort(),
        'the lib/v8flags.sh roster must equal {dd, bb, ic, alloc, ibd, sd, csd, ia, hcd, ir}');
    assert.equal(v8flRosterOk(m), true);
}
test('G4 T7 roster: src files including lib/v8flags.sh are exactly {dd, bb, ic, alloc, ibd, sd, csd, ia, hcd,'
    + ' ir} (MD-54, 1.2.0, 1.3.0, 1.4.0, hcd G2b, L8 G2b)', { skip }, () => {
    assertV8flRoster(liveSrc());
});

test('G1 / G4 T7 controls: a fictitious x.sh with the marker, an ic, a shape-diff, a code-size-diff, an'
    + ' import-audit, a heap-count-diff and an ir-diff src copy with it removed, each fail the roster row (must-fail controls)', { skip }, () => {
    const m = liveSrc();
    m.set('x.sh', V8FL_MARKER + '\n');
    assert.equal(v8flRoster(m).includes('x'), true);
    assert.equal(v8flRosterOk(m), false);
    assert.throws(() => assertV8flRoster(m), assert.AssertionError);
    // G4 T7: an ic src copy (private temp dir) with the marker line removed -> the roster lacks ic -> the row fails
    try {
        const d = mk('bld-v8fl-');
        const ic = m.get('ic-diff.sh');
        assert.equal(ic.split('\n').filter((l) => l === V8FL_MARKER).length, 1, 'ic src holds the marker line exactly once');
        writeFileSync(join(d, 'ic-diff.sh'), ic.split('\n').filter((l) => l !== V8FL_MARKER).join('\n'));
        const m4 = liveSrc();
        m4.set('ic-diff.sh', readFileSync(join(d, 'ic-diff.sh'), 'utf8'));
        assert.equal(includesV8fl(m4.get('ic-diff.sh')), false);
        assert.equal(v8flRoster(m4).includes('ic-diff'), false);
        assert.equal(v8flRosterOk(m4), false);
        assert.throws(() => assertV8flRoster(m4), assert.AssertionError);
        // b105 G-X B1 TASK 5: the same for a shape-diff src copy (the 6th member; A4 must-fail)
        const sd = m.get('shape-diff.sh');
        assert.equal(sd.split('\n').filter((l) => l === V8FL_MARKER).length, 1, 'shape-diff src holds the marker line exactly once');
        writeFileSync(join(d, 'shape-diff.sh'), sd.split('\n').filter((l) => l !== V8FL_MARKER).join('\n'));
        const m5 = liveSrc();
        m5.set('shape-diff.sh', readFileSync(join(d, 'shape-diff.sh'), 'utf8'));
        assert.equal(v8flRoster(m5).includes('shape-diff'), false);
        assert.equal(v8flRosterOk(m5), false);
        assert.throws(() => assertV8flRoster(m5), assert.AssertionError);
        // csd-130 G3 TASK 1: the same for a code-size-diff src copy (the 7th member; A5 must-fail)
        const csd = m.get('code-size-diff.sh');
        assert.equal(csd.split('\n').filter((l) => l === V8FL_MARKER).length, 1, 'code-size-diff src holds the marker line exactly once');
        writeFileSync(join(d, 'code-size-diff.sh'), csd.split('\n').filter((l) => l !== V8FL_MARKER).join('\n'));
        const m6 = liveSrc();
        m6.set('code-size-diff.sh', readFileSync(join(d, 'code-size-diff.sh'), 'utf8'));
        assert.equal(v8flRoster(m6).includes('code-size-diff'), false);
        assert.equal(v8flRosterOk(m6), false);
        assert.throws(() => assertV8flRoster(m6), assert.AssertionError);
        // ia-140 G1 T7: the same for an import-audit src copy (the 8th member; must-fail)
        const ia = m.get('import-audit.sh');
        assert.equal(ia.split('\n').filter((l) => l === V8FL_MARKER).length, 1,
            'import-audit src holds the marker line exactly once');
        writeFileSync(join(d, 'import-audit.sh'), ia.split('\n').filter((l) => l !== V8FL_MARKER).join('\n'));
        const m7 = liveSrc();
        m7.set('import-audit.sh', readFileSync(join(d, 'import-audit.sh'), 'utf8'));
        assert.equal(v8flRoster(m7).includes('import-audit'), false);
        assert.equal(v8flRosterOk(m7), false);
        assert.throws(() => assertV8flRoster(m7), assert.AssertionError);
        // hcd G2b B1: the same for a heap-count-diff src copy (the 9th member; must-fail)
        const hcd = m.get('heap-count-diff.sh');
        assert.equal(hcd.split('\n').filter((l) => l === V8FL_MARKER).length, 1,
            'heap-count-diff src holds the marker line exactly once');
        writeFileSync(join(d, 'heap-count-diff.sh'), hcd.split('\n').filter((l) => l !== V8FL_MARKER).join('\n'));
        const m8 = liveSrc();
        m8.set('heap-count-diff.sh', readFileSync(join(d, 'heap-count-diff.sh'), 'utf8'));
        assert.equal(v8flRoster(m8).includes('heap-count-diff'), false);
        assert.equal(v8flRosterOk(m8), false);
        assert.throws(() => assertV8flRoster(m8), assert.AssertionError);
        // L8 G2b B1: the same for an ir-diff src copy (the 10th member; must-fail)
        const ir = m.get('ir-diff.sh');
        assert.equal(ir.split('\n').filter((l) => l === V8FL_MARKER).length, 1, 'ir-diff src holds the marker line exactly once');
        writeFileSync(join(d, 'ir-diff.sh'), ir.split('\n').filter((l) => l !== V8FL_MARKER).join('\n'));
        const m9 = liveSrc();
        m9.set('ir-diff.sh', readFileSync(join(d, 'ir-diff.sh'), 'utf8'));
        assert.equal(v8flRoster(m9).includes('ir-diff'), false);
        assert.equal(v8flRosterOk(m9), false);
        assert.throws(() => assertV8flRoster(m9), assert.AssertionError);
    } finally { cleanup(); }
    // and an allowed tool does not fail it (the predicate is not a blanket refusal)
    const m2 = liveSrc();
    m2.set('ic-diff.sh', m2.get('ic-diff.sh') + '\n' + V8FL_MARKER + '\n');
    assert.equal(v8flRosterOk(m2), true);
    // a near-miss (trailing space) is not a marker: build.sh would abort it, the roster does not count it. The ibd src
    // holds the real marker since MD-54, so the near-miss goes on a NAME copy with that line removed.
    const m3 = liveSrc();
    const nearLines = m3.get(NAME).split('\n');
    assert.equal(nearLines.filter((l) => l === V8FL_MARKER).length, 1, 'ibd src holds the marker line exactly once');
    m3.set(NAME, nearLines.filter((l) => l !== V8FL_MARKER).join('\n') + '\n' + V8FL_MARKER + ' \n');
    assert.equal(v8flRoster(m3).includes('inlining-budget-diff'), false);
});

// ---- G-TRACKED (b45, plan .handoff/PLAN-b42-gtracked.md A4): the roster of src files that include lib/tracked.sh ----
// ORACLE: A4, as amended by b50 G-SHL3 N1 (.handoff/PLAN-b50-shl3.md ASSERTION 3). The srcs that include
// lib/tracked.sh
// are exactly {dd, bb, ic, alloc, ibd, sd, csd} (sd: 1.2.0, b105 G-X B1 TASK 5; csd: 1.3.0, csd-130 G3 TASK 1). Each
// of those seven roots holds 2
// `is_tracked()` definition lines
// (common.sh's,
// then the fragment's). The tracked.sh marker line comes AFTER the common.sh marker line (bash keeps the last
// definition). Must-fail controls: ibd with the marker removed, ic with it removed, bb with it moved above
// common.sh, (b105) shape-diff with it removed, and (csd-130) code-size-diff with it removed.
const TRK_MARKER = '# @include lib/tracked.sh';
const COM_MARKER = '# @include lib/common.sh';
const TRK_ALLOWED = ['allocation-diff', 'bytecode-budget', 'code-size-diff', 'deopt-diff', 'ic-diff', 'inlining-budget-diff',
    'shape-diff'];
const TRK_FILES = TRK_ALLOWED.map((n) => n + '.sh');
const trkLines = (t) => t.split('\n');
function trkRoster(m) { return [...m].filter(([, t]) => trkLines(t).includes(TRK_MARKER)).map(([f]) => f.replace(/\.sh$/, '')).sort(); }
function trkOrderProblems(m) { // names whose tracked.sh marker is not strictly after exactly one common.sh marker
    const bad = [];
    for (const [f, t] of m) {
        const L = trkLines(t);
        if (!L.includes(TRK_MARKER)) continue;
        const c = L.indexOf(COM_MARKER);
        if (L.filter((l) => l === COM_MARKER).length !== 1 || L.filter((l) => l === TRK_MARKER).length !== 1 || !(L.indexOf(TRK_MARKER) > c) || c < 0) bad.push(f);
    }
    return bad;
}
function assertTrkRoster(m) {
    assert.ok(m.has(NAME), 'ibd src must be in the roster read from src/');
    assert.deepEqual(trkRoster(m), TRK_ALLOWED, 'the lib/tracked.sh roster must equal {dd, bb, ic, alloc, ibd, sd, csd}');
    assert.deepEqual(trkOrderProblems(m), [], 'the lib/tracked.sh marker must come after the lib/common.sh marker');
}
const defLines = (t) => t.split('\n').filter((l) => /^is_tracked\(\)/.test(l)).length;

test('G-TRACKED A4 roster: src files including lib/tracked.sh are exactly {dd, bb, ic, alloc, ibd, sd, csd}', { skip },
    () => {
    assertTrkRoster(liveSrc());
});
test('G-TRACKED A4 order: in each of the seven srcs the lib/tracked.sh marker is after the lib/common.sh marker',
    { skip }, () => {
    const m = liveSrc();
    for (const f of TRK_FILES) {
        const L = trkLines(m.get(f));
        assert.ok(L.indexOf(COM_MARKER) >= 0 && L.indexOf(TRK_MARKER) > L.indexOf(COM_MARKER), `${f}: tracked.sh marker (${L.indexOf(TRK_MARKER)}) must follow common.sh (${L.indexOf(COM_MARKER)})`);
    }
});
test('G-TRACKED A4 roots: each of the seven built roots has 2 is_tracked() lines', { skip }, () => {
    for (const f of TRK_FILES) assert.equal(defLines(readFileSync(join(ROOT, f), 'utf8')), 2, f);
});
test('G-TRACKED A4 controls: ibd with the marker removed, ic with it removed, bb with it moved above ' +
    'common.sh, sd with it removed, csd with it removed each fail (must-fail controls)', { skip }, () => {
    const m = liveSrc();
    assert.equal(trkLines(m.get(NAME)).filter((l) => l === TRK_MARKER).length, 1,
        'ibd src holds the marker exactly once');
    m.set(NAME, trkLines(m.get(NAME)).filter((l) => l !== TRK_MARKER).join('\n'));
    assert.equal(trkRoster(m).includes('inlining-budget-diff'), false);
    assert.throws(() => assertTrkRoster(m), assert.AssertionError);
    const m2 = liveSrc();
    assert.equal(trkLines(m2.get('ic-diff.sh')).filter((l) => l === TRK_MARKER).length, 1, 'ic src holds the marker exactly once');
    m2.set('ic-diff.sh', trkLines(m2.get('ic-diff.sh')).filter((l) => l !== TRK_MARKER).join('\n'));
    assert.equal(trkRoster(m2).includes('ic-diff'), false);
    assert.throws(() => assertTrkRoster(m2), assert.AssertionError);
    const m3 = liveSrc();
    const L = trkLines(m3.get('bytecode-budget.sh')).filter((l) => l !== TRK_MARKER);
    L.splice(L.indexOf(COM_MARKER), 0, TRK_MARKER);                 // tracked.sh marker directly above common.sh's
    m3.set('bytecode-budget.sh', L.join('\n'));
    assert.deepEqual(trkOrderProblems(m3), ['bytecode-budget.sh']);
    assert.throws(() => assertTrkRoster(m3), assert.AssertionError);
    const m4 = liveSrc();
    assert.equal(trkLines(m4.get('shape-diff.sh')).filter((l) => l === TRK_MARKER).length, 1, 'shape-diff src holds the marker exactly once');
    m4.set('shape-diff.sh', trkLines(m4.get('shape-diff.sh')).filter((l) => l !== TRK_MARKER).join('\n'));
    assert.equal(trkRoster(m4).includes('shape-diff'), false);
    assert.throws(() => assertTrkRoster(m4), assert.AssertionError);
    const m5 = liveSrc();                                            // csd-130 G3 TASK 1: the 7th member (A5 must-fail)
    assert.equal(trkLines(m5.get('code-size-diff.sh')).filter((l) => l === TRK_MARKER).length, 1, 'code-size-diff src holds the marker exactly once');
    m5.set('code-size-diff.sh', trkLines(m5.get('code-size-diff.sh')).filter((l) => l !== TRK_MARKER).join('\n'));
    assert.equal(trkRoster(m5).includes('code-size-diff'), false);
    assert.throws(() => assertTrkRoster(m5), assert.AssertionError);
    assertTrkRoster(liveSrc());                                      // the live tree is not a blanket failure
});

// ---- L3 G1 / G2 (PLAN-l3-v3 Part B): the roster of src files that include lib/ablate.sh ----
// ORACLE: the plans: --ablate is a mode of allocation-diff (G1) and deopt-diff (G2), so the set must EQUAL
// {allocation-diff, deopt-diff}. Predicate and controls as in the lib/v8flags.sh roster above: a fictitious x.sh with the
// marker (an extra member) and a src copy of either member without it (a missing member) each fail the row.
const ABL_MARKER = '# @include lib/ablate.sh';
function assertAblRoster(m) {
    const set = [...m].filter(([, t]) => t.split('\n').includes(ABL_MARKER)).map(([f]) => f.replace(/\.sh$/, '')).sort();
    assert.deepEqual(set, ['allocation-diff', 'deopt-diff'], 'the lib/ablate.sh roster must equal {allocation-diff, deopt-diff}');
}
test('L3 G1 roster: src files including lib/ablate.sh are exactly {allocation-diff, deopt-diff}', { skip }, () => {
    assertAblRoster(liveSrc());
});
test('L3 G1 controls: a fictitious x.sh with the lib/ablate.sh marker, an allocation-diff and a deopt-diff src copy with it'
    + ' removed, each fail the roster row (must-fail controls)', { skip }, () => {
    const m = liveSrc();
    m.set('x.sh', ABL_MARKER + '\n');
    assert.throws(() => assertAblRoster(m), assert.AssertionError);
    for (const f of ['allocation-diff.sh', 'deopt-diff.sh']) {
        const m2 = liveSrc();
        const L = m2.get(f).split('\n');
        assert.equal(L.filter((l) => l === ABL_MARKER).length, 1, `${f}: src holds the marker line exactly once`);
        m2.set(f, L.filter((l) => l !== ABL_MARKER).join('\n'));
        assert.throws(() => assertAblRoster(m2), assert.AssertionError, f);
    }
    assertAblRoster(liveSrc());                                      // the live tree is not a blanket failure
});
