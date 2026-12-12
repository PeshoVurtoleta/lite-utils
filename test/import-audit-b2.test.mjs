// test/import-audit-b2.test.mjs -- IA-B2 rows (burst ia-151b / ia-151c / ia-152), moved out of import-audit-attacks.test.mjs (A35).
// Why its own file: the census rows [C8] / [K8] of test/import-audit-census.test.mjs pin ROW_FILE attacks.test.mjs to ONE
// dynamic title site and the literal titles [atk-control:lazy1:null, lanes]; 24 b2:* ids plus [lanes-b2] there broke them.
// This file is NOT in the census H.FILES list and its ids are not ROW_FILE ids. Spawns: toolRun (capSync) only, no raw cap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IA_MAJOR } from './ia-live.mjs';
import { FIX, IA_ROW, toolRun, workDir } from './import-audit-rows.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', 'import-audit.sh');

// ---- IA-B2 rows (burst ia-151b, B2t; spec = PLAN-DRIVER-v1 A1-A5 + RULINGS A27 / A28 / A29) --------------------------
// Written from the spec, not from the new driver. Each row runs the root on one fixture of test/fixtures/import-audit-b2
// (a sibling dir: a file under fixtures/import-audit/ reddens the census [C4] "no extra file" row) in mode `null`,
// --runs 2 --timeout 15, and names its majors (24 / 26 / 27; real node = the node running this file; off-major = skip
// with a reason). The ids are not ROW_FILE ids: they run only when IA_ROW is unset, and have their own [lanes-b2].
// Both-build controls (must PASS on ae5b37e7 too): lazy1 / lazy2 / static-lazy-read, print-1024, the fmtKey corpus
// parity row, the must-fail twin, lex-new-name, lex-control-1plus1.
const B2 = join(HERE, 'fixtures', 'import-audit-b2');
const MAJ = Object.freeze([24, 26, 27]);
// measured T6 (B2a, N26 26.8.2): driver exited 1
const THROW_TICK_RC = 1;
const IDS2 = [];
const RAN2 = [];
const FAILED2 = [];
const eligible = (majors) => majors.includes(IA_MAJOR);
function row2(id, majors, title, fn, extraSkip = false) {
    IDS2.push([id, majors, extraSkip]);
    const skip = IA_ROW !== undefined ? `IA_ROW=${IA_ROW}: B2 rows run only in a full run`
        : !eligible(majors) ? `node major ${IA_MAJOR} not in {${majors}}` : extraSkip;
    test(`[${id}] ${title}`, { skip }, async (t) => {
        RAN2.push(id);
        try {
            assert.ok(existsSync(ROOT), `root ${ROOT} is missing (no built import-audit.sh: every row is red)`);
            await fn(t);
        } catch (e) { FAILED2.push(id); throw e; }
    });
}
// every audit runs in its own work dir and must leave its TMPDIR empty (ia-fill C; must-fail: [b2-tmp control])
function run2(file, what, extra = [], root = ROOT) {
    const work = workDir();
    try {
        const t = toolRun(root, { args: ['--runs', '2', '--timeout', '15', ...extra, file], mode: 'null', what, work });
        assert.equal(t.refused, false, `${what}: refusal leg on a measured major`);
        assert.equal(t.err, '', `${what}: ${t.err}`);
        assert.deepEqual(readdirSync(work.tmp), [], `${what}: the private TMPDIR is not empty after the audit`);
        return { out: t.out, rc: t.rc, lines: t.out.split('\n') };
    } finally {
        work.done();
    }
}
const recs = (lines) => lines.filter((l) => /^ {2}[GHPELM] /.test(l));
const nov = (lines) => lines.filter((l) => /^ {2}NO-VERDICT/.test(l));
const dump = (a) => `rc=${a.rc}\n${a.out}`;
function wantDirty(a, want, what) {
    assert.equal(a.rc, 1, `${what}: exit\n${dump(a)}`);
    assert.deepEqual(recs(a.lines), want, `${what}: records\n${dump(a)}`);
    assert.ok(a.lines.includes('VERDICT DIRTY'), `${what}: VERDICT DIRTY\n${dump(a)}`);
}
function wantClean(a, what) {
    assert.equal(a.rc, 0, `${what}: exit\n${dump(a)}`);
    assert.ok(a.lines.includes('VERDICT CLEAN'), `${what}: VERDICT CLEAN\n${dump(a)}`);
}

// A1: G changed Buffer / process by identity (node's setter keeps the accessor descriptor). Old build: exit 0 CLEAN.
for (const [f, rec] of [['set-buffer.mjs', '  G changed Buffer x1'], ['set-buffer.cjs', '  G changed Buffer x1'],
    ['set-process-shim.mjs', '  G changed process x1'], ['set-process-shim.cjs', '  G changed process x1']]) {
    row2(`b2:A1:${f}`, MAJ, `${f}: exit 1, exactly [${rec.trim()}]`, () => {
        wantDirty(run2(join(B2, f), `[b2:A1:${f}]`), [rec], f);
    });
}
for (const [id, f] of [['lazy1', join(FIX, 'attacks', 'lazy1.mjs')], ['lazy2', join(FIX, 'attacks', 'lazy2.mjs')],
    ['static-lazy-read', join(FIX, 'static-lazy-read.mjs')]]) {
    row2(`b2:A1:ctl:${id}`, MAJ, `control ${id}: a lazy global READ stays CLEAN (both builds)`, () => {
        wantClean(run2(f, `[b2:A1:ctl:${id}]`), id);
    });
}

// A2: work queued during import runs inside the window. Old build: exit 0 CLEAN (nextTick, then-chain), exit 0 (throw).
row2('b2:A2:nexttick-global', MAJ, 'process.nextTick adds a global: exit 1, exactly [G added __ia_tick x1]', () => {
    wantDirty(run2(join(B2, 'nexttick-global.mjs'), '[b2:A2:nexttick-global]'), ['  G added __ia_tick x1'], 'nexttick');
});
row2('b2:A2:then-chain-64', MAJ, 'a 64-deep then-chain adds a global: exit 1, exactly [G added __ia_chain x1]', () => {
    wantDirty(run2(join(B2, 'then-chain-64.mjs'), '[b2:A2:then-chain-64]'), ['  G added __ia_chain x1'], 'chain');
});
row2('b2:A2:throwing-nexttick', MAJ, `a throwing nextTick: exit 2, one NO-VERDICT line (driver rc ${THROW_TICK_RC}, measured T6)`,
    () => {
        const a = run2(join(B2, 'throwing-nexttick.mjs'), '[b2:A2:throwing-nexttick]');
        assert.equal(a.rc, 2, dump(a));
        assert.deepEqual(nov(a.lines), [`  NO-VERDICT -- driver exited ${THROW_TICK_RC} in run 1`], dump(a));
        assert.ok(a.lines.includes('VERDICT NO-VERDICT'), dump(a));
    });

// A3 (A28 + A29): a stdout write left unwritten at window end -> NO-VERDICT with the ruled line; print-1024 CLEAN.
// The print-8192 control was retired in ia-152 IA-B2f: an exact pipe-size write fits whole only when the fd-1 trace
// pipe is empty; under load (12 x yes) print-8192 read NO-VERDICT in 29 of 40 audits (2 W, 27 A39), while 4096 / 1024
// / 64 read CLEAN 20 of 20 each.
const W_LINE = (n) => `  NO-VERDICT -- the module left ${n} bytes unwritten on stdout at window end `
    + '(a write larger than the pipe buffer (8192 bytes on macOS))';
// X_LINE (A39): any EAGAIN at the end marker -> NO-VERDICT, never CLEAN (trace lines on the full pipe may be lost).
const X_LINE = '  NO-VERDICT -- fd-3 check failed in run 1: internal field drift: fd 1 pipe full at the end marker '
    + '(EAGAIN): trace lines may be lost';
// A43: print-8193 may end with X instead of W: an end-marker EAGAIN under load (A36, 4-8% of audits) is tested before
// W in FD3_CHECK_AWK, so the single NO-VERDICT line is exactly one of the two allowed lines, never both, never none.
row2('b2:A3:print-8193', MAJ, 'print-8193 (darwin only): exit 2, exactly the ruled W line (n = 8193) or the A39 X line', () => {
    const a = run2(join(B2, 'print-8193.mjs'), '[b2:A3:print-8193]');
    assert.equal(a.rc, 2, dump(a));
    const got = JSON.stringify(nov(a.lines));
    assert.ok(got === JSON.stringify([W_LINE(8193)]) || got === JSON.stringify([X_LINE]), `NO-VERDICT lines: ${got}\n${dump(a)}`);
    assert.ok(a.lines.includes('VERDICT NO-VERDICT'), dump(a));
}, process.platform === 'darwin' ? false : `platform ${process.platform}: the 8192-byte pipe is a macOS fact (A29)`);
row2('b2:A3:print-1024', MAJ, 'control print-1024: CLEAN (both builds)', () => {
    wantClean(run2(join(B2, 'print-1024.mjs'), '[b2:A3:print-1024]'), 'print-1024');
});
row2('b2:A3:linux-report', MAJ, 'REPORTED (linux): print-8193 and print-70000 verdicts, asserts nothing', (t) => {
    for (const n of [8193, 70000]) {
        const a = run2(join(B2, `print-${n}.mjs`), `[b2:A3:linux-report:${n}]`);
        t.diagnostic(`print-${n} on linux node ${process.versions.node}: rc=${a.rc} verdict/records: ${a.lines.filter(
            (l) => /^(VERDICT|  )/.test(l)).join(' | ')}`);
    }
}, process.platform === 'linux' ? false : `platform ${process.platform}: the REPORTED probe runs on linux only`);

// A36 / A37 / A38 / A39 / A41 (bursts ia-151c, ia-152): ruled contract (A38): the bounded retry only lands the end marker;
// any EAGAIN at the end marker -> X -> NO-VERDICT, never CLEAN, because V8 trace lines on the full pipe may be lost.
// A41: the fixture is deterministic (eagain-end-marker.mjs swaps fd 1 for its own full O_NONBLOCK FIFO across the end
// marker). darwin only: measured on darwin only (ia-152). Each of the EAG_K audits must give exactly the A39 line.
// FIXTURE-FACTS (ia-152, darwin, --runs 2): the A39 build gave the A39 line in run 1 in 53 of 53 audits on node 26.8.2,
// 10 of 10 on 24.22.3, 10 of 10 on 27.0.0-alpha.0.1.0; the 6ca69495 root `driver exited 1` and the 582c2af6 root
// `markers: no @@LITE-MARK end`, 12 of 12 each on 26.8.2.
const EAG_K = 5;
row2('b2:A37:eagain-end-marker', MAJ, 'end-marker EAGAIN (darwin only): 5 audits, each exactly the A39 NO-VERDICT line', () => {
    for (let k = 1; k <= EAG_K; k++) {
        const a = run2(join(B2, 'eagain-end-marker.mjs'), `[b2:A37:eagain-end-marker] audit ${k}/${EAG_K}`);
        assert.equal(a.rc, 2, `audit ${k}: exit\n${dump(a)}`);
        assert.deepEqual(nov(a.lines), [X_LINE], `audit ${k}: NO-VERDICT lines\n${dump(a)}`);
        assert.ok(a.lines.includes('VERDICT NO-VERDICT'), `audit ${k}: VERDICT NO-VERDICT\n${dump(a)}`);
    }
}, process.platform === 'darwin' ? false : `platform ${process.platform}: measured on darwin only (ia-152)`);
// r2 nit: EBADF at the end marker (the module closed fd 1) is not retried: the driver just exits 1.
row2('b2:A38:ebadf-end-marker', MAJ, 'MODULE closes fd 1 (darwin only): EBADF at the end marker is not retried: exactly driver exited 1', () => {
    const a = run2(join(B2, 'ebadf-end-marker.mjs'), '[b2:A38:ebadf-end-marker]');
    assert.equal(a.rc, 2, dump(a));
    assert.deepEqual(nov(a.lines), ['  NO-VERDICT -- driver exited 1 in run 1'], dump(a));
    assert.ok(a.lines.includes('VERDICT NO-VERDICT'), dump(a));
}, process.platform === 'darwin' ? false : `platform ${process.platform}: measured on darwin only (ia-152)`);

// A4: fmtKey without RegExp (neon IA-neon-2). Old build: exit 2 (driver throws in fmtKey).
row2('b2:A4:regexp-replace', MAJ, 'RegExp.prototype[Symbol.replace] = 42: exit 1 with the escaped proto record', () => {
    const a = run2(join(B2, 'regexp-replace.mjs'), '[b2:A4:regexp-replace]');
    wantDirty(a, ['  G proto RegExp.Symbol(Symbol.replace) [changed] x1'], 'regexp-replace');
});
row2('b2:A4:regexp-exec', MAJ, 'RegExp.prototype.exec = () => 42: exit 1 with the proto record', () => {
    wantDirty(run2(join(B2, 'regexp-exec.mjs'), '[b2:A4:regexp-exec]'), ['  G proto RegExp.exec [changed] x1'], 'exec');
});
row2('b2:A4:regexp-del-nl', MAJ, 'delete replace + key "a\\nb": exit 1, both records, newline escaped', () => {
    const a = run2(join(B2, 'regexp-del-nl.mjs'), '[b2:A4:regexp-del-nl]');
    wantDirty(a, ['  G added a\\nb x1', '  G proto RegExp.Symbol(Symbol.replace) [deleted] x1'], 'del-nl');
});

// fmtKey corpus: the function text is cut out of the root, run in a private vm context, compared with an independent
// reference (per UTF-16 unit: 92 -> two backslashes, 10 -> \n, 13 -> \r, 9 -> \t, 0 -> \0, else the unit itself).
const ROOT_TEXT = existsSync(ROOT) ? readFileSync(ROOT, 'latin1') : '';
function fmtSrc() {
    const parts = ROOT_TEXT.split('\nfunction fmtKey(k) {\n');
    assert.equal(parts.length, 2, `fmtKey: start line matched ${parts.length - 1} times, want 1`);
    const end = parts[1].indexOf('\n}\n');
    assert.ok(end > 0, 'fmtKey: no closing brace line');
    return `function fmtKey(k) {\n${parts[1].slice(0, end)}\n}\n`;
}
const HELPERS = 'const _uncurry = Function.prototype.bind.bind(Function.prototype.call);\n'
    + 'const _symToString = _uncurry(Symbol.prototype.toString); const _String = String;\n'
    + 'const _strReplace = _uncurry(String.prototype.replace); const _strCharCodeAt = _uncurry(String.prototype.charCodeAt);\n'
    + 'const _strCharAt = _uncurry(String.prototype.charAt);\n';
function loadFmt(src, tamper = '') {
    const ctx = vm.createContext({});
    vm.runInContext(`${HELPERS}${src}\nglobalThis.__fmt = fmtKey;\n`, ctx);
    if (tamper !== '') vm.runInContext(tamper, ctx);
    return ctx.__fmt;
}
const REF_MAP = { 92: '\\\\', 10: '\\n', 13: '\\r', 9: '\\t', 0: '\\0' };
function refFmt(k) {
    const s = typeof k === 'symbol' ? k.toString() : String(k);
    let r = '';
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); r += c in REF_MAP ? REF_MAP[c] : s[i]; }
    return r;
}
const CORPUS = ['', 'abc', 'Buffer', 'a\\b', 'a\nb', 'a\rb', 'a\tb', 'a\0b', '\0', 'a\\n\n\\', '\0\n\r\t\\x',
    'line\u2028sep', 'lone\uD800hi', 'astral\u{1F600}x', 'x'.repeat(10000), 'y\n'.repeat(5000), Symbol(), Symbol('a\nb'),
    Symbol.iterator, Symbol('t\tab\\'), Symbol('z\0z')];
const TAMPER = 'RegExp.prototype[Symbol.replace] = 42; RegExp.prototype.exec = () => 42; '
    + 'String.prototype.replace = () => "T"; String.prototype.charCodeAt = () => 0; String.prototype.charAt = () => "Z"; '
    + 'Symbol.prototype.toString = () => "T";';
row2('b2:A4:fmtkey-corpus', MAJ, 'fmtKey over the corpus equals the reference (parity pin, both builds)', () => {
    const f = loadFmt(fmtSrc());
    for (const k of CORPUS) assert.equal(f(k), refFmt(k), `key ${JSON.stringify(String(k).slice(0, 40))}`);
});
row2('b2:A4:fmtkey-tamper', MAJ, 'fmtKey with RegExp / String prototypes tampered still equals the reference', () => {
    const f = loadFmt(fmtSrc(), TAMPER);
    for (const k of CORPUS) assert.equal(f(k), refFmt(k), `tampered, key ${JSON.stringify(String(k).slice(0, 40))}`);
});
row2('b2:A4:fmtkey-mutant', MAJ, 'must-fail control: fmtKey without its NUL arm differs from the reference on a NUL key', () => {
    const src = fmtSrc();
    const arms = ['    else if (c === 0) r += "\\\\0";\n', '  s = _strReplace(s, /\\0/g, "\\\\0");\n'];
    const hit = arms.filter((a) => src.split(a).length === 2);
    assert.equal(hit.length, 1, `NUL arm anchors matched: ${hit.length}`);
    const f = loadFmt(src.split(hit[0]).join(''));
    assert.notEqual(f('a\0b'), refFmt('a\0b'));
    assert.equal(f('a\0b'), 'a\0b');
    assert.equal(f('a\nb'), refFmt('a\nb'));
});

// A5 (ruled A27 + I4): the indirect-eval `var <name>;` probe. Old build: exit 0 CLEAN on every row but the controls.
row2('b2:A5:let-settimeout', MAJ, 'let setTimeout in a classic script: exit 1, exactly [G changed setTimeout [lexical] x1]', () => {
    wantDirty(run2(join(B2, 'lex-let-settimeout.mjs'), '[b2:A5:let-settimeout]'),
        ['  G changed setTimeout [lexical] x1'], 'let setTimeout');
});
row2('b2:A5:let-crypto', MAJ, 'let crypto (an accessor global): exit 1, exactly [G changed crypto [lexical] x1]', () => {
    wantDirty(run2(join(B2, 'lex-let-crypto.mjs'), '[b2:A5:let-crypto]'), ['  G changed crypto [lexical] x1'], 'let crypto');
});
row2('b2:A5:ctl-new-name', MAJ, 'limit row let __ia_lexnew (a NEW name): CLEAN, not seen (both builds)', () => {
    wantClean(run2(join(B2, 'lex-new-name.mjs'), '[b2:A5:ctl-new-name]'), 'let __ia_lexnew');
});
row2('b2:A5:ctl-1plus1', MAJ, 'control vm.runInThisContext("1 + 1"): CLEAN (both builds)', () => {
    wantClean(run2(join(B2, 'lex-control-1plus1.mjs'), '[b2:A5:ctl-1plus1]'), '1 + 1');
});
row2('b2:A5:disallow-codegen', MAJ, '--v8-flags --disallow-code-generation-from-strings: exit 2 (the probe cannot run)', () => {
    const a = run2(join(B2, 'lex-control-1plus1.mjs'), '[b2:A5:disallow-codegen]',
        ['--v8-flags', '--disallow-code-generation-from-strings']);
    assert.equal(a.rc, 2, dump(a));
    assert.ok(a.lines.includes('VERDICT NO-VERDICT'), dump(a));
    assert.deepEqual(nov(a.lines), ['  NO-VERDICT -- protector liveness canary failed (driver exited 1)'], dump(a));
});

const TRAP_RM = '|| rm -rf -- \\"\\$TMP_DIR\\"; (exit';
test('[b2-tmp control] a root whose EXIT trap keeps $TMP_DIR fails the TMPDIR check of run2',
    { skip: IA_ROW !== undefined ? `IA_ROW=${IA_ROW}: B2 rows run only in a full run`
        : !eligible(MAJ) ? `node major ${IA_MAJOR} not in {${MAJ}}` : false }, () => {
        const parts = ROOT_TEXT.split(TRAP_RM);
        assert.equal(parts.length, 2, `EXIT trap anchor matched ${parts.length - 1} times, want 1`);
        const w = workDir();
        try {
            const root = join(w.dir, 'import-audit.sh');
            writeFileSync(root, parts.join('|| :; (exit'), 'latin1');
            assert.throws(() => run2(join(B2, 'lex-control-1plus1.mjs'), '[b2-tmp control]', [], root),
                { name: 'AssertionError', message: /^\[b2-tmp control\]: the private TMPDIR is not empty/ });
        } finally {
            w.done();
        }
    });

test('[lanes-b2] IA-B2 rows: executed == eligible, 0 FAIL', () => {
    const want = IDS2.filter(([, m, x]) => IA_ROW === undefined && eligible(m) && x === false).map(([id]) => id);
    assert.deepEqual([...RAN2].sort(), want.sort(), 'B2 rows executed');
    assert.deepEqual(FAILED2, [], `${FAILED2.length} B2 FAIL [${FAILED2.join(' , ')}]`);
    assert.equal(IDS2.length, 26);
});
