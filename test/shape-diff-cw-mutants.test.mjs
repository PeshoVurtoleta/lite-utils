// test/shape-diff-cw-mutants.test.mjs -- ../shape-diff.sh class-window (1.3.1): 35 research mutants ported onto the
// SHIPPED code, each killed by the shipped `--self-test` on a private mutant copy of the built root.
// SPEC: .handoff/cw-131/PLAN.md CURRENT C-13 (A-17, A-21: Q-CW131-MUTSET (a), Q-CW131-UNCOV (b)) and C-16;
// PLAN-G3r-gates.md G3r-5 + ASSERTIONS 3-5; PLAN-G3-gates.md G3-6 (harness); BRIEF-G3r-B3-coder.md + its ADDENDUM.
// ORACLE: the mutant edits are research/class-window/probes/run-mutants.sh (sha256-8 691851bd, 140 mutants) re-expressed
// as exact-once anchors on the shipped MAP_AWK; the kill classes are pinned from the C.3 kill table
// (.handoff/evidence/class-window/r3/r3f/r3f-fix/C3/KILL-TABLE-r3f-fix.md, 448d4c5f), never read back from a run.
// CENSUS (140, checked by name against run-mutants.sh below): 35 run here; T-2 (7, fields mode is not shipped):
// MF1-MF5, MB5-chain-scope, MN4-map-create; EQUIV (2): MA-st-mem, MS-r2d-guard; STEPF (1): MA-stepf; print-only (1):
// MN1-one-loc-span; research-only 94 (run by run-mutants.sh against the prototype only). No swap.
// KILL: the mutant self-test does not print `self-test: C check(s) ok` (C read once from test/shape-diff.test.mjs) and
// prints >= 1 FAIL row that is DECISION (an `A <fn>` / `X` record appears or vanishes; a lost row counts too) or CLASS
// (same records, another `class-window: <class>:` token). A FAIL row with neither (TEXT) is not a kill.
// CLASS list (pinned): MT9-class-kw, MS-r3d-digit, MT-her-empty. DECISION = the other 32.
// UNCOVERED identity classes (pinned; REASONS.tsv 0cafa608, 18 identity classes; re-derived from the kill run):
//   unaudited   engine-only: the prototype never prints it; teeth = CWN2 / CWN3 + G3r-4 (shape-diff-cw-live V8AUDIT)
//   no-location unprintable by the shipped engine (REVIEW-G2-B1 deviation: 0 `no compiled location` in src / root)
//   init-mix    printed by the engine (src cw_ident ctor/init checks) but no self-test row expects it (FILLER: a
//               post-1.3.1 self-test row)
// A row's classes: its `class-window: <class>:` tokens, plus `log` for an X record on a CW row (a shipped log error is
// K + the X line, the prototype's LOG_ERR / class log).
// SIZING (evidence .handoff/cw-131/evidence/g3r-b3/): one built-root self-test T = 7 s (node v26.8.2, load1 2.66,
// PRELIMINARY host, nominal); 37 runs x 7 s = about 4.3 min < 30 min -> one file.
// Spawns: capSync only (group: true, ST_CAP per self-test, PS_CAP for ps). Every run gets a private mkdtemp dir (cwd +
// TMPDIR) under os.tmpdir(), removed after; its TMPDIR must hold 0 entries. Child env drops NODE, NODE_OPTIONS and the
// editor variables (shape-diff.test.mjs list); NODE_V8_COVERAGE = undefined (node re-adds a deleted key);
// PATH=/usr/bin:/bin. The last row asserts 0 PPID-1 awk / bash orphans naming a private dir.
// Anchors holding a backslash are built with String.fromCharCode(92) (the edit tools decode backslash-u text).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync, chmodSync, existsSync }
    from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = join(HERE, '..');
const ROOT = join(PKG, 'shape-diff.sh');
const SRC = join(PKG, 'src', 'shape-diff.sh');
const RUN_MUTANTS = join(PKG, 'research', 'class-window', 'probes', 'run-mutants.sh');
const RUN_MUTANTS_SHA = '691851bd3782b7a302f5134b4d007218fcb60d6833d7ecb6f37c188e4b2b20eb';
const REASONS = join(PKG, 'research', 'class-window', 'cases', 'REASONS.tsv');
const BASH = '/bin/bash';
const ST_CAP = 180000;   // one --self-test (about 7 s locally, nominal)
const PS_CAP = 30000;
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;

const ENV = { ...process.env };
for (const k of ['NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'NODE', 'GIT_EDITOR',
    'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL', 'FAKE_LOG', 'FAKE_VER', 'FAKE_VER_RC', 'BASH_ENV', 'CDPATH', 'BASHOPTS',
    'SHELLOPTS', 'POSIXLY_CORRECT', 'ENV']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;   // not a delete: node's child_process re-inserts a missing NODE_V8_COVERAGE key

// C: the self-test ok count, read from its one pin in test/shape-diff.test.mjs (never typed here)
const C_PINS = [...readFileSync(join(HERE, 'shape-diff.test.mjs'), 'utf8').matchAll(/^const C = (\d+);/gm)];
const C = C_PINS.length === 1 ? Number(C_PINS[0][1]) : NaN;
const ST_OK = `self-test: ${C} check(s) ok`;

const B = String.fromCharCode(92);   // one backslash
const BB = B + B;

// id, area (run-mutants.sh), edits [[old, new], ...] (a 2nd edit applies to the 1st edit's result)
const MUTANTS = [
    ['MA1-inst-start(MI8)', 'allowlist', [['    if (inst_n > 0 && s == inst_first_s && e == inst_last_e) {',
        '    if (inst_n > 0 && s >= inst_first_s && e == inst_last_e) {']]],
    ['MX-ncls0(B2)', 'literal-B2', [['  if (n_ctor != 1) return cw_why(', '  if (n_ctor > 1) return cw_why(']]],
    ['MB3-csi-tie', 'literal-B3', [['$1 == "code-creation" {\n  last_cc = 0', '$1 == "code-creation" {\n  if (0) last_cc = 0']]],
    ['MB4-ss-dup', 'literal-B4', [['  if (($2 in ss_seen) && (ss_raw[$2] != $4 || ss_url[$2] != u_norm)) {',
        '  if (0 && ($2 in ss_seen)) {']]],
    ['MB6-html-esm', 'literal-B6', [[
        '    if (c == "<" && pos + 3 < ULEN && U[pos + 1] == "!" && U[pos + 2] == "-" && U[pos + 3] == "-") {\n' +
        '      if (!SCR_CJS) { TOK_ERR = "HTML-like comment outside .cjs"; return 0 }',
        '    if (c == "<" && pos + 3 < ULEN && U[pos + 1] == "!" && U[pos + 2] == "-" && U[pos + 3] == "-") {\n' +
        '      if (0 && !SCR_CJS) { TOK_ERR = "HTML-like comment outside .cjs"; return 0 }']]],
    ['MN2-uni-zs', 'nit-2', [['    if (c in UNI_ZS) {', '    if (0 && (c in UNI_ZS)) {']]],
    ['MN3-vt-ws', 'nit-3', [['c == "' + BB + 'u000b" || c == "' + BB + 'u000c"', 'c == "' + BB + 'u000c"']]],
    ['MN5-malformed-cc', 'nit-5', [['    failx("JS code-creation does not parse (" safe($2) ")")',
        '    if (0) failx("JS code-creation does not parse (" safe($2) ")")']]],
    ['MI1-nscrs', 'identity', [['  if (n_scrs != 1) return cw_why(', '  if (0 && n_scrs != 1) return cw_why(']]],
    ['MI3-ncls', 'identity', [['  if (ncls != 1) return cw_why(', '  if (ncls < 1) return cw_why(']]],
    ['MT8-brace-depth', 'tokenizer', [['      DEPTH++\n      BTOP++\n      BSTACK[BTOP] = "B"',
        '      if (0) DEPTH++\n      BTOP++\n      BSTACK[BTOP] = "B"']]],
    ['MT9-class-kw', 'tokenizer', [['    if (TK_K[t] == "ID" && TK_T[t] == "class" && (t == 1 || TK_T[t - 1] != ".")) {',
        '    if (TK_K[t] == "ID" && (TK_T[t] == "class" || TK_T[t] == "function") && (t == 1 || TK_T[t - 1] != ".")) {']]],
    ['MT11-unesc-x2c', 'unescape', [['    else if (nx == "x") {', '    else if (0 && nx == "x") {']]],
    ['MT-dots', 'dots', [['    if (c == "." && pos + 2 < ULEN && U[pos + 1] == "." && U[pos + 2] == ".") {',
        '    if (0 && c == "." && pos + 2 < ULEN) {'],
    ['    mem = (LT_K == "PUNC" && LT_T == ".") ? 1 : 0',
        '    mem = (LT_K == "PUNC" && LT_T == "." && !(LT_S > 0 && U[LT_S - 1] == ".")) ? 1 : 0']]],
    ['MS-r1-ws', 'slash-r1', [['(NL_WS || NL_CM)', '(0 || NL_CM)']]],
    ['MS-r2-dots', 'slash-r2', [['mem = (LT_K == "PUNC" && LT_T == ".") ? 1 : 0',
        'mem = (LT_K == "PUNC" && (LT_T == "." || LT_T == "...")) ? 1 : 0']]],
    ['MS-r3-brace', 'slash-r3', [['if (LT_K == "PUNC" && LT_T == "}") return', 'if (0) return']]],
    ['MS-r2d-regex', 'slash-r2d', [['    if (LT_K == "NUM" || LT_K == "STR" || LT_K == "TPL" || LT_K == "REGEX") return "DIV"',
        '    if (LT_K == "NUM" || LT_K == "STR" || LT_K == "TPL") return "DIV"']]],
    ['MS-r2r-route', 'slash-r2r', [['  if (LT_K == "PUNC" && (LT_T in RE_OPS)) return "RE"', '  if (0) return "RE"']]],
    ['MS-r3d-digit', 're-flags', [['  if (pos < lim && U[pos] ~ /^[0-9]$/) {', '  if (0) {']]],
    ['MT-r29', 'tokenizer', [['    if (is_nl(U[pos])) { TOK_ERR = "unterminated regex literal"; return -1 }',
        '    if (0) { TOK_ERR = "unterminated regex literal"; return -1 }']]],
    ['MK-for', 'keyword', [['split("if while for with", hk, " ")', 'split("if while with", hk, " ")']]],
    ['MP-push', 'stack', [['      BTOP++; BSTACK[BTOP] = "P"; BHEAD[BTOP] = hd', '      BHEAD[BTOP + 1] = hd']]],
    ['MA-K1', 'agree-K', [['split("1 2 3 4 5 6 7 8 9 10", kc, " ")', 'split("2 3 4 5 6 7 8 9 10", kc, " ")']]],
    ['MA-scanerr', 'agree-step', [['  TOK_ERR = "slash: scan error in the " RNAME[r] " reading: " TOK_ERR; return 0',
        '  TOK_ERR = ""; return ag_take(3 - r) + 1']]],
    ['MA-st-stack', 'agree-state', [['  if (RS_FST[1] != RS_FST[2]) return 0', '  if (0) return 0']]],
    ['MT-lsps', 'lsps', [[BB + 'ufeff" || c == "' + BB + 'u2028" || c == "' + BB + 'u2029") }', BB + 'ufeff") }']]],
    ['MT-numdot', 'numdot', [['      pos = num_scan(pos)',
        '      pos++; while (pos < ULEN && U[pos] ~ /^[0-9A-Za-z_.]/) pos++']]],
    ['MT-numend', 'numdot', [['  if (p < ULEN && (is_id_start(U[p]) || is_dig(U[p]) || U[p] == "' + BB + '")) {',
        '  if (0) {']]],
    ['MT-idesc', 'escape', [['    if (c == "' + BB + '") { TOK_ERR = "escape sequence in code"; return 0 }',
        '    if (0) { TOK_ERR = "escape sequence in code"; return 0 }']]],
    ['MT-header', 'header', [['        else return cw_why("header", "class " f " is not followed by { or extends")',
        '        else open_t = body_open(t + 2, TK_D[t], 0)']]],
    ['MT-heritage', 'heritage', [['open_t = body_open(t + 3, TK_D[t], 1)', 'open_t = body_open(t + 3, TK_D[t], 0)']]],
    ['MT-her-fn', 'heritage', [['split("class function new async await yield", hn, " ")',
        'split("class new async await yield", hn, " ")']]],
    ['MT-her-empty', 'heritage', [['      if (chk && j == j0) { HER_TOK = tt; return -2 }',
        '      if (0) { HER_TOK = tt; return -2 }']]],
    ['MT-tripwire', 'tripwire', [['  if (tw >= 0) return cw_why(', '  if (0) return cw_why(']]],
];
const CLASS_PIN = ['MS-r3d-digit', 'MT-her-empty', 'MT9-class-kw'];
const CENSUS = {
    t2: ['MF1-key-sym', 'MF2-tomap-cfs', 'MF3-from-icc', 'MF4-from-nocfs', 'MF5-mapmove', 'MB5-chain-scope', 'MN4-map-create'],
    equiv: ['MA-st-mem', 'MS-r2d-guard'],
    stepf: ['MA-stepf'],
    print: ['MN1-one-loc-span'],
};
// REASONS.tsv 0cafa608: the 18 identity (AMBIGUOUS) classes
const IDENTITY = ['allowlist', 'body', 'class-count', 'csi', 'ctor-count', 'duplicate', 'escape', 'header', 'init-mix', 'log',
    'no-location', 'script-count', 'sid', 'slash', 'tokenizer', 'tripwire', 'unaudited', 'unescape'];
const UNCOVERED_PIN = {
    'init-mix': 'printed by the engine but no self-test row expects it (FILLER: a post-1.3.1 self-test row)',
    'no-location': 'unprintable by the shipped engine (REVIEW-G2-B1 deviation; 0 `no compiled location` in src / root)',
    unaudited: 'engine-only (the prototype never prints it); teeth = CWN2 / CWN3 + G3r-4',
};
// the texts each of which must sit in >= 1 kill's FAIL output (escape, tripwire, header, tokenizer N1 / N2)
const MUST_SEE = ['class-window: escape: ', 'class-window: tripwire: ', 'class-window: header: ',
    'class-window: tokenizer: member access on a numeric literal',
    'class-window: tokenizer: identifier or digit directly after a number'];

const count = (hay, needle) => hay.split(needle).length - 1;
// exact-once split / join edit (never String.replace: `$'` / `$&` in the bash text would expand)
function applyEdits(text, edits) {
    let t = text;
    for (const [o, n] of edits) {
        const c = count(t, o);
        if (c !== 1) throw new Error(`anchor matches ${c} times: ${o}`);
        t = t.split(o).join(n);
    }
    return t;
}

const PRIV = [];
function priv(tag) {
    const d = realpathSync(mkdtempSync(join(tmpdir(), `cwm-${tag.replace(/[^A-Za-z0-9-]/g, '_')}-`)));
    PRIV.push(d);
    return d;
}
// one --self-test of `text` as a private root copy; returns { status, out, left }
function selfTest(text, what) {
    const d = priv(what);
    try {
        mkdirSync(join(d, 'tmp')); mkdirSync(join(d, 'cwd'));
        const p = join(d, 'shape-diff.sh');
        writeFileSync(p, text); chmodSync(p, 0o755);
        const r = capSync(BASH, [p, '--self-test'], { cwd: join(d, 'cwd'), encoding: 'utf8', group: true,
            maxBuffer: 64 * 1024 * 1024, env: { ...ENV, PATH: '/usr/bin:/bin', TMPDIR: join(d, 'tmp') } }, ST_CAP,
            `shape-diff.sh --self-test (${what})`);
        return { status: r.status, out: r.stdout + r.stderr, left: readdirSync(join(d, 'tmp')) };
    } finally { rmSync(d, { recursive: true, force: true }); }
}

// ---- classification (pure JS) ---------------------------------------------------------------------------------------
function rowKey(label, n) {
    const w = label.split(' ');
    if (w[0] === 'CWA') return `CWA:${(w[1] || '').replace(/:$/, '')}`;
    return w[0].startsWith('CW') ? w[0] : `r${n}`;
}
function records(s) { return s.split(/[;#]/); }
function decKey(s) {
    return records(s).map((x) => (x.startsWith('A ') ? 'A ' + x.slice(2).split('|')[0] : x.startsWith('X ') ? 'X' : ''))
        .filter((x) => x !== '').join(',');
}
function clsKey(s) {
    return records(s).filter((x) => x.startsWith('A ')).map((x) => {
        const m = /\|class-window: ([a-z-]+): /.exec(x);
        return m ? m[1] : '-';
    }).join(',');
}
function classesOf(s, label) {
    const out = new Set();
    for (const x of records(s)) {
        const m = /class-window: ([a-z-]+): /.exec(x);
        if (x.startsWith('A ') && m) out.add(m[1]);
        if (x.startsWith('X ') && label.startsWith('CW')) out.add('log');
    }
    return out;
}
function parse(out) {
    const rows = [];
    for (const l of out.split('\n')) {
        if (l.startsWith('ok ')) rows.push({ label: l.slice(3), ok: true });
        else if (l.startsWith('FAIL ')) {
            const i = l.indexOf(': got [');
            if (i < 0) { rows.push({ label: l.slice(5), ok: false, bad: true, got: '', want: '', raw: l }); continue; }
            const rest = l.slice(i + 7); const j = rest.lastIndexOf('] want [');
            rows.push({ label: l.slice(5, i), ok: false, got: j < 0 ? rest : rest.slice(0, j),
                want: j < 0 ? '' : rest.slice(j + 8).replace(/\]$/, ''), raw: l });
        }
    }
    return rows;
}
// -> { killed, kind (DECISION | CLASS | null), rows: [key...], fails: [FAIL lines], classes: Set, textOnly, syntax }
// syntax = output lines naming `syntax error` (FILLER 278): a mutant that breaks the awk dies on nearly every row, so
// any such line makes it NOT killed (a broken port is no kill)
function classify(out, revertLabels) {
    const lines = out.split('\n').filter((l) => l !== '');
    const summary = lines.length ? lines[lines.length - 1] : '';
    const rows = parse(out);
    const fails = rows.filter((r) => !r.ok);
    const kill = []; const classes = new Set(); let dec = 0; let cls = 0; let text = 0;
    rows.forEach((r, i) => {
        if (r.ok) return;
        for (const c of classesOf(r.got, r.label)) classes.add(c);
        for (const c of classesOf(r.want, r.label)) classes.add(c);
        if (r.bad || decKey(r.got) !== decKey(r.want)) { dec++; kill.push(rowKey(r.label, i + 1)); }
        else if (clsKey(r.got) !== clsKey(r.want)) { cls++; kill.push(rowKey(r.label, i + 1)); }
        else text++;
    });
    const have = new Map();
    for (const r of rows) have.set(r.label, (have.get(r.label) || 0) + 1);
    (revertLabels || []).forEach((l, i) => {
        const n = have.get(l) || 0;
        if (n > 0) { have.set(l, n - 1); return; }
        dec++; kill.push(`lost:${rowKey(l, i + 1)}`);
    });
    const syntax = lines.filter((l) => l.includes('syntax error')).length;
    const killed = summary !== ST_OK && !fails.some((r) => r.bad) && fails.length >= 1 && dec + cls >= 1
        && syntax === 0;
    return { killed, kind: !killed ? null : dec > 0 ? 'DECISION' : 'CLASS', rows: kill, classes, text,
        fails: fails.map((r) => r.raw), summary, syntax };
}

// ---- rows ------------------------------------------------------------------------------------------------------------
test('C is read exactly once from test/shape-diff.test.mjs (const C = <n>;)', () => {
    assert.equal(C_PINS.length, 1, 'want exactly one `const C = <n>;` line in test/shape-diff.test.mjs');
    assert.ok(Number.isInteger(C) && C > 0, `C = ${C}`);
});

test('anchors: every edit of the 35 mutants matches exactly once in src/shape-diff.sh AND shape-diff.sh', () => {
    assert.equal(MUTANTS.length, 35);
    const bad = [];
    for (const [file, text] of [['src/shape-diff.sh', readFileSync(SRC, 'utf8')], ['shape-diff.sh', readFileSync(ROOT, 'utf8')]]) {
        for (const [id, , edits] of MUTANTS) {
            let t = text;
            edits.forEach(([o, n], k) => {
                const c0 = count(text, o); const c = count(t, o);
                if (c0 !== 1 || c !== 1) bad.push(`${file} ${id} edit ${k + 1}: ${c0} in the file, ${c} after the earlier edits`);
                if (c === 1) t = t.split(o).join(n);
            });
            if (t === text) bad.push(`${file} ${id}: the edit leaves the file unchanged`);
        }
    }
    assert.deepEqual(bad, []);
});

test('census: 35 run + 7 T-2 + 2 EQUIV + 1 STEPF + 1 print-only + 94 research-only = 140 names of run-mutants.sh', () => {
    const buf = readFileSync(RUN_MUTANTS);
    assert.equal(createHash('sha256').update(buf).digest('hex'), RUN_MUTANTS_SHA, 'run-mutants.sh drifted from 691851bd');
    const txt = buf.toString('utf8');
    const kind = new Map();
    for (const m of txt.matchAll(/^ {2}test_mutant "([^"$][^"]*)" "[^"]*" (MUT|EQUIV|STEPF) /gm)) {
        assert.ok(!kind.has(m[1]), `duplicate ${m[1]}`); kind.set(m[1], m[2]);
    }
    const a = txt.indexOf("<<'MUTANT_TSV_EOF'\n"); const b = txt.indexOf('\nMUTANT_TSV_EOF\n', a);
    assert.ok(a > 0 && b > a, 'MUTANT_TSV_EOF block not found');
    for (const l of txt.slice(txt.indexOf('\n', a) + 1, b).split('\n')) {
        if (l === '' || l.startsWith('#')) continue;
        const f = l.split('\t');
        if (f[2] === 'CTRL') continue;
        assert.ok(!kind.has(f[0]), `duplicate ${f[0]}`); kind.set(f[0], f[2]);
    }
    assert.equal(kind.size, 140);
    const run = MUTANTS.map((m) => m[0]);
    const named = [...run, ...CENSUS.t2, ...CENSUS.equiv, ...CENSUS.stepf, ...CENSUS.print];
    assert.equal(new Set(named).size, named.length, 'census categories overlap');
    for (const n of named) assert.ok(kind.has(n), `${n} is not a run-mutants.sh mutant`);
    for (const n of [...run, ...CENSUS.t2, ...CENSUS.print]) assert.equal(kind.get(n), 'MUT', n);
    for (const n of CENSUS.equiv) assert.equal(kind.get(n), 'EQUIV', n);
    for (const n of CENSUS.stepf) assert.equal(kind.get(n), 'STEPF', n);
    const research = [...kind.keys()].filter((n) => !named.includes(n));
    assert.deepEqual([run.length, CENSUS.t2.length, CENSUS.equiv.length, CENSUS.stepf.length, CENSUS.print.length,
        research.length], [35, 7, 2, 1, 1, 94]);
});

test('the 18 identity classes are REASONS.tsv\'s AMBIGUOUS classes; the uncovered pin is a subset', () => {
    const got = new Set();
    for (const l of readFileSync(REASONS, 'utf8').split('\n')) {
        const f = l.split('\t');
        if (!l.startsWith('#') && f[0] === 'AMBIGUOUS' && f.length === 8) got.add(f[2]);
    }
    assert.deepEqual([...got].sort(), IDENTITY);
    for (const c of Object.keys(UNCOVERED_PIN)) assert.ok(IDENTITY.includes(c), c);
});

test('controls (pure JS): a synthetic DECISION FAIL is a kill, a CLASS FAIL is a CLASS kill, a TEXT-only FAIL is not', () => {
    const labels = ['CW1 a', 'CW2 b', 'CW3 c'];
    const want = 'K C;A C|class-window: body: x;';
    const mk = (got, w = want) => `ok CW1 a\nFAIL CW2 b: got [${got}] want [${w}]\nok CW3 c\n\nself-test: 1 check(s) FAILED (2 ok)\n`;
    const d = classify(mk('K C;'), labels);
    assert.deepEqual([d.killed, d.kind, d.rows], [true, 'DECISION', ['CW2']]);
    const c = classify(mk('K C;A C|class-window: header: x;'), labels);
    assert.deepEqual([c.killed, c.kind, c.rows], [true, 'CLASS', ['CW2']]);
    const t = classify(mk('K C;A C|class-window: body: y;'), labels);
    assert.deepEqual([t.killed, t.kind, t.rows, t.text], [false, null, [], 1]);
    const lost = classify('ok CW1 a\nFAIL CW2 b: got [K C;] want [K C;]\n', labels);
    assert.deepEqual([lost.killed, lost.kind, lost.rows], [true, 'DECISION', ['lost:CW3']]);
    const pass = classify(`ok CW1 a\nok CW2 b\nok CW3 c\n\nself-test: 3 check(s) ok\n`, labels);
    assert.equal(pass.killed, false);
    assert.equal(classify('FAIL self-test: mktemp -d\n', labels).killed, false);
    // FILLER 278: the DECISION kill above plus one awk `syntax error` line (stderr) -> not killed, flagged
    const syn = classify(mk('K C;').replace('ok CW3', 'awk: syntax error at source line 1\nok CW3'), labels);
    assert.deepEqual([syn.killed, syn.kind, syn.rows, syn.syntax], [false, null, ['CW2'], 1]);
    assert.equal(d.syntax, 0);
    assert.equal(ST_OK.startsWith('self-test: '), true);
});

let REVERT = null;
test('revert copy: the unmutated root prints `self-test: C check(s) ok`, C ok rows, 0 FAIL, 0 TMPDIR entries', { skip }, () => {
    const text = readFileSync(ROOT, 'utf8');
    const r = selfTest(text, 'revert');
    const rows = parse(r.out);
    assert.deepEqual(r.left, []);
    assert.equal(r.status, 0, r.out.slice(-2000));
    assert.equal(r.out.trimEnd().split('\n').pop(), ST_OK);
    assert.equal(rows.filter((x) => x.ok).length, C);
    assert.equal(rows.filter((x) => !x.ok).length, 0);
    REVERT = rows.map((x) => x.label);
});

const RESULT = new Map();
for (const [id, area, edits] of MUTANTS) {
    const want = CLASS_PIN.includes(id) ? 'CLASS' : 'DECISION';
    test(`mutant ${id} (${area}): killed by the shipped --self-test, ${want}`, { skip }, () => {
        assert.ok(REVERT, 'the revert row did not pass: no row baseline');
        const r = selfTest(applyEdits(readFileSync(ROOT, 'utf8'), edits), id);
        assert.deepEqual(r.left, [], `${id}: TMPDIR entries left`);
        const k = classify(r.out, REVERT);
        RESULT.set(id, k);
        assert.notEqual(r.status, 0, `${id}: the self-test exited 0`);
        assert.equal(k.syntax, 0, `${id}: ${k.syntax} output line(s) name a syntax error (a broken port, not a kill)`);
        assert.ok(k.killed, `${id} survived: ${k.summary}; TEXT rows ${k.text}\n${k.fails.join('\n')}`);
        assert.equal(k.kind, want, `${id}: kill class; rows ${k.rows.join(' ')}`);
    });
}

test('kill table: 35 / 35 killed, DECISION 32 + CLASS 3 (pinned by name), coverage texts, uncovered == pin', { skip }, (t) => {
    const table = [...RESULT.keys()].sort().map((id) => {
        const k = RESULT.get(id);
        return `KT ${id} ${k.kind} ${k.rows.join(',')}`;
    });
    for (const l of table) t.diagnostic(l);
    assert.equal(RESULT.size, 35, 'every mutant row ran');
    const killed = [...RESULT].filter(([, k]) => k.killed);
    assert.equal(killed.length, 35);
    assert.deepEqual(killed.filter(([, k]) => k.kind === 'CLASS').map(([id]) => id).sort(), CLASS_PIN);
    assert.deepEqual(killed.filter(([, k]) => k.kind === 'DECISION').map(([id]) => id).sort(),
        MUTANTS.map((m) => m[0]).filter((id) => !CLASS_PIN.includes(id)).sort());
    const missing = MUST_SEE.filter((s) => !killed.some(([, k]) => k.fails.some((l) => l.includes(s))));
    assert.deepEqual(missing, [], 'texts no kill shows in its FAIL output');
    const covered = new Set();
    for (const [, k] of killed) for (const c of k.classes) covered.add(c);
    const uncovered = IDENTITY.filter((c) => !covered.has(c));
    t.diagnostic(`UNCOVERED ${uncovered.join(',')}`);
    assert.deepEqual(uncovered, Object.keys(UNCOVERED_PIN).sort());
});

test('retention: every private dir removed, 0 PPID-1 awk / bash orphans naming one', { skip }, () => {
    assert.ok(PRIV.length >= 36, `private dirs ${PRIV.length}`);
    assert.deepEqual(PRIV.filter((d) => existsSync(d)), []);
    const r = capSync('ps', ['-A', '-o', 'ppid=,pid=,command='], { encoding: 'utf8', env: ENV }, PS_CAP, 'ps orphan scan');
    assert.equal(r.status, 0, r.stderr);
    const orphans = r.stdout.split('\n').filter((l) => {
        const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l);
        return m && m[1] === '1' && /\b(awk|bash)\b/.test(m[3]) && PRIV.some((d) => m[3].includes(d));
    });
    assert.deepEqual(orphans, []);
});
