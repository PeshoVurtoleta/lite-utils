// test/ibd-blank.test.mjs -- inlining-budget-diff: a function name that starts or ends in a blank (ibd-blank PLAN,
// ASSERTIONS 3; PLAN-DECISIONS P5, P6). A blank is 0x20, TAB or CR. Verdict rows through the tool, judged by the exit
// code first. Every expected value is the ASSERTIONS 3 table; none is copied from a run of the new build.
// Live drivers, `--fn a`: in `same.*` a plain `a` is called 3 times (never compiled) and only the look-alike name is
// hot, so `--fn a` has no evidence: exit 2. In `diff.*` a real hot `a` is unchanged and only the look-alike's body
// grows: `--fn a` is SAME, exit 0. On V8 15.6 (node 27 alpha) the name column pads with blanks, so `a ` and `a  ` cannot
// be told from `a` there: a run that prints them whole is NO-VERDICT, exit 2, with its own reason (P6: not a miss).
// Each live row first proves that the look-alike name stands in a V8 name place of the traces.
// Must-fail on the frozen dcf14ce3 root (exit codes from evidence/t0/t0.txt): maglev same.lead / same.tab (0, here 2),
// maglev and default diff.lead / diff.tab (1, here 0), v27 same.* (0, here 2) and diff.* (1, here 0 or 2).
// The other live rows and the `--fn host` rows are regression pins. The fake-node rows need no node binary.
// IBD_ROOT=<path> runs every row against another build. NODES under CSDL_NODES_DIR (default <repo>/.handoff/nodes),
// v26.8.2 at /opt/homebrew/bin/node (IBD_NODE_2682). A node that is not there is a NAMED skip.
// Spawns: capSync only (test/spawn-cap.mjs). IBD_ROWS=1 prints one `row <cell> --fn <name> rc=<exit>` line per run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync, chmodSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.IBD_ROOT || join(HERE, '..', 'inlining-budget-diff.sh');
const NODE_CAP = 60000;
const TOOL_CAP = 120000;
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;

const ENV = { ...process.env };
for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'ME', 'BASH_ENV']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;   // not a delete: node's child_process re-inserts a missing NODE_V8_COVERAGE key

function priv() { return mkdtempSync(join(tmpdir(), 'ibdb-')); }
function rm(d) { rmSync(d, { recursive: true, force: true }); }

const GUARD = 'a: NO-VERDICT -- no trace of a in before run 1';
const BLANK_END = 'a function name that ends in blanks reads as a --fn name';

// ---- drivers ------------------------------------------------------------------------------------------------------
const NAMES = { lead: ' a', tab: '\ta', trail: 'a ', trail2: 'a  ', tabtrail: 'a\t', crlead: '\ra', crtrail: 'a\r',
    both: ' a ' };
const SMALL = 'return (x + 1) | 0;';
let BIG = 'let y = x | 0; ';
for (let i = 0; i < 120; i++) BIG += `y = (y * 31 + ${i}) | 0; `;
BIG += 'return y;';
const hostOf = (q) => `function host(m) { let s = 0; for (let i = 0; i < m; i++) s = (s + o[${q}](i)) | 0; return s; }\n`;
function driver(shape, form, side) {
    const q = JSON.stringify(NAMES[form]);
    if (shape === 'same') {
        return `function a(x) { return x - 1; }\na(1); a(2); a(3);\nconst o = { ${q}(x) { ${SMALL} } };\n` +
            `${hostOf(q)}for (let j = 0; j < 400; j++) host(2000);\n`;
    }
    return 'function inc(x) { return x + 1; }\n' +
        'function a(m) { let s = 0; for (let i = 0; i < m; i++) s = (s + inc(i)) | 0; return s; }\n' +
        `const o = { ${q}(x) { ${side === 'before' ? SMALL : BIG} } };\n` +
        `${hostOf(q)}for (let j = 0; j < 400; j++) { a(2000); host(2000); }\n`;
}

// ---- nodes --------------------------------------------------------------------------------------------------------
const NODES_DIR = process.env.CSDL_NODES_DIR || join(HERE, '..', '.handoff', 'nodes');
const pinned = (v) => join(NODES_DIR, v, 'x', `node-${v}-darwin-arm64`, 'bin', 'node');
const HB = process.env.IBD_NODE_2682 || '/opt/homebrew/bin/node';
function column(label, bin) {
    if (skip) return { label, why: skip };
    if (!existsSync(bin)) return { label, why: `node binary not found: ${bin}` };
    const r = capSync(bin, ['--version'], { encoding: 'utf8', env: { ...ENV } }, NODE_CAP, `${bin} --version`);
    const v = String(r.stdout).trim();
    if (v !== label) return { label, why: `${bin} is ${v}, the row needs exactly ${label}` };
    return { label, bin };
}
const V268 = column('v26.8.2', HB);
const V27 = column('v27.0.0-alpha.0.1.0', pinned('v27.0.0-alpha.0.1.0'));
const gate = (node) => (node.why ? `named skip: ${node.label}: ${node.why}` : false);

// ---- one tool run -------------------------------------------------------------------------------------------------
function tool(d, what, fn, extra, bin, before, after) {
    const args = [ROOT, '--node', bin, ...extra, '--no-bytecode', '--runs', '2', '--fn', fn, '--out', join(d, 'o'),
        before, after];
    const r = capSync('/bin/bash', args,
        { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: join(d, 'tmp') }, maxBuffer: 64 * 1024 * 1024 },
        TOOL_CAP, what);
    if (process.env.IBD_ROWS) console.log(`row ${what} --fn ${JSON.stringify(fn)} rc=${r.status}`);
    return { rc: r.status, out: String(r.stdout) + String(r.stderr),
        verdicts: String(r.stdout).split('\n').filter((l) => /^VERDICT /.test(l)) };
}

// -> the tool result + `lines`: every run-1 raw trace line of both sides, ANSI stripped
function live(node, what, shape, form, extra, fn) {
    const d = priv();
    try {
        for (const s of ['a', 'b', 'tmp']) mkdirSync(join(d, s));
        writeFileSync(join(d, 'b', 'd.js'), driver(shape, form, 'before'));
        writeFileSync(join(d, 'a', 'd.js'), driver(shape, form, 'after'));
        const o = tool(d, what, fn, extra, node.bin, 'b/d.js', 'a/d.js');
        const raw = join(d, 'o', 'raw');
        const files = existsSync(raw) ? readdirSync(raw).filter((f) => /\.(before|after)\.1\.txt$/.test(f)) : [];
        assert.ok(files.length > 0, `${what}: no run-1 trace\n${o.out}`);
        // eslint-disable-next-line no-control-regex
        o.lines = files.flatMap((f) => readFileSync(join(raw, f), 'utf8').replace(/\x1b\[[0-9;]*[mK]/g, '').split('\n'));
        assert.deepEqual(readdirSync(d).sort(), ['a', 'b', 'o', 'tmp'], `${what}: stray entries in the cwd`);
        assert.deepEqual(readdirSync(join(d, 'tmp')), [], `${what}: TMPDIR not empty`);
        return o;
    } finally { rm(d); }
}

// the V8 15.6 name column: 30 bytes after `INLINE ` / `SKIP   `, padded with 0x20
function columnName(line) {
    const d = line.replace(/^\[(ML|TLV):[0-9]+\] */, '').replace(/^[^A-Za-z=]+/, '');
    return /^(INLINE |SKIP {3})/.test(d) ? d.slice(7, 37).replace(/ +$/, '') : null;
}
// the look-alike name stands where V8 prints a name. A column drops blanks at the end, so there it must match the name
// without them; a row that expects the blank-end refusal also needs a whole-name text with the blanks.
function proof(o, form, needWhole) {
    const n = NAMES[form];
    const whole = o.lines.some((l) => l.includes(`<JSFunction ${n} (sfi = 0x`) || l.includes(`<SharedFunctionInfo ${n}>`));
    const col = o.lines.some((l) => columnName(l) === n.replace(/ +$/, ''));
    assert.ok(whole || col, `no V8 name place holds ${JSON.stringify(n)}: the row would prove nothing\n${o.out}`);
    if (needWhole) {
        const t = o.lines.some((l) => l.includes(`<JSFunction ${n} (sfi = 0x`) || l.includes(`<SharedFunctionInfo ${n}>, reason: `));
        assert.ok(t, `no whole-name text holds ${JSON.stringify(n)}\n${o.out}`);
    }
}

function judge(o, exp, reason) {
    assert.equal(o.rc, exp, `exit code\n${o.out}`);
    if (exp === 2) {
        // the named refusal, not a crash (which also ends NO-VERDICT)
        assert.ok(o.out.includes(reason), `want the reason ${JSON.stringify(reason)}\n${o.out}`);
    } else {
        assert.deepEqual(o.verdicts, [exp === 0 ? 'VERDICT SAME' : 'VERDICT DIFF'], o.out);
    }
}

// ---- live: 8 forms x same / diff x 3 configs (ASSERTIONS 3) -------------------------------------------------------
const CONFIGS = [
    { id: 'v26.8.2 maglev', node: V268, extra: ['--tiers', 'maglev'], v156: false,
        fails: { same: ['lead', 'tab'], diff: ['lead', 'tab'] } },
    { id: 'v26.8.2 default', node: V268, extra: [], v156: false, fails: { same: [], diff: ['lead', 'tab'] } },
    { id: 'v27 maglev non-eager', node: V27, v156: true,
        extra: ['--tiers', 'maglev', '--v8-flags=--maglev-non-eager-inlining'],
        fails: { same: Object.keys(NAMES), diff: Object.keys(NAMES) } },
];
for (const c of CONFIGS) {
    for (const shape of ['same', 'diff']) {
        for (const form of Object.keys(NAMES)) {
            const ends = c.v156 && (form === 'trail' || form === 'trail2');
            const exp = ends || shape === 'same' ? 2 : 0;
            const tail = c.fails[shape].includes(form) ? '' : ' (regression pin)';
            test(`live ${c.id} ${shape}.${form} --fn a: exit ${exp}${tail}`, { skip: gate(c.node) }, () => {
                const o = live(c.node, `${c.id} ${shape}.${form}`, shape, form, c.extra, 'a');
                proof(o, form, ends);
                judge(o, exp, ends ? BLANK_END : GUARD);
            });
        }
        // control: the same trace gives a verdict for a plain name (both roots)
        const exp = shape === 'same' ? 0 : 1;
        test(`live control: ${c.id} ${shape}.lead --fn host: exit ${exp} (regression pin)`, { skip: gate(c.node) }, () => {
            const o = live(c.node, `control ${c.id} ${shape}`, shape, 'lead', c.extra, 'host');
            proof(o, 'lead', false);
            judge(o, exp, '');
        });
    }
}

// ---- fake node: canned traces, so a host without the named nodes still has rows that can fail --------------------
// The traces are hand-written in V8's line forms. The probe answer is the real probe cut of the fv1 fixtures.
const FV1 = join(HERE, 'fixtures', 'inlining-budget-diff', 'fv1');
const V8TABLE = [
    '  --turbofan (enable TurboFan)', '        type: bool  default: --turbofan',
    '  --maglev-non-eager-inlining (non-eager inlining)', '        type: bool  default: --no-maglev-non-eager-inlining',
    '  --max-inlined-bytecode-size (maximum size of bytecode for a single inlining)',
    '        type: int  default: --max-inlined-bytecode-size=460',
    '  --max-maglev-inlined-bytecode-size (maximum size of bytecode for a single Maglev inlining)',
    '        type: int  default: --max-maglev-inlined-bytecode-size=100',
    '  --max-inlined-bytecode-size-small (maximum size of bytecode considered for small function inlining)',
    '        type: int  default: --max-inlined-bytecode-size-small=30',
].join('\n');
const fakeNode = (ver) => `#!/bin/sh
h=$(dirname "$0")
case "$1" in
  --version) echo ${ver.split(' ')[0]}; exit 0 ;;
  --v8-options) cat <<'EOT'
${V8TABLE}
EOT
    exit 0 ;;
  -p) echo "${ver}"; exit 0 ;;
esac
for a; do last=$a; done
case "$last" in ibd-probe.mjs|*/ibd-probe.mjs) cat "$h/probe.txt"; exit 0 ;; esac
cat "$last"
`;
const FAKES = {
    v156: { ver: 'v27.0.0-alpha.0.1.0 (V8 15.6.75.50-node.11)', probe: 'probe-v2.v27a.ne.txt' },
    v146: { ver: 'v26.8.2 (V8 14.6.202.34-node.28)', probe: 'probe-v2.v26.8.2.txt' },
};

const fnRef = (name) => `0x1 <JSFunction ${name} (sfi = 0x2)>`;
const marking = (name) => `[marking ${fnRef(name)} for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: hot and stable]`;
const disabled = (name) => `[disabled optimization for 0x2 <SharedFunctionInfo ${name}>, reason: Optimization is disabled]`;
const unit = (name, body) => [
    `[compiling method ${fnRef(name)} (target MAGLEV), mode: ConcurrencyMode::kSynchronous]`,
    ...body,
    `[completed compiling ${fnRef(name)} (target MAGLEV) - took 0.000, 0.100, 0.000 ms]`,
];
const SMALLR = 'Small function, skipping max-depth';
// a column line with V8's own colour codes: kind, colour off, cyan, the padded name, colour off, reason, colour off
const CSI = `${String.fromCharCode(27)}[`;
const cf = (colour, kind, name, reason) =>
    `${CSI}90m[ML:1] ${CSI}0m${CSI}${colour}m${kind}${CSI}0m${CSI}96m${name.padEnd(30)}${CSI}0m ${reason}${CSI}0m`;
const inl = (name) => cf(92, `${String.fromCharCode(0x26a1)} INLINE `, name, SMALLR);
const skp = (name) => cf(91, `${String.fromCharCode(0x274c)} SKIP   `, name, 'big function, size (331) >= max-size (100)');
const greedy = (name) => [
    `  greedy inlining 0x3 {0x4 <SharedFunctionInfo ${name}>}: small function, skipping max-depth`,
    `== Inlining 0x4 <SharedFunctionInfo ${name}>`,
];
const text = (...parts) => parts.flat().join('\n') + '\n';
const aUnit = unit('a', [inl('inc')]);   // the real `a` of the diff rows: its own unit, the same on both sides

function fake(id, fn, v8, before, after) {
    const d = priv();
    try {
        mkdirSync(join(d, 'tmp'));
        writeFileSync(join(d, 'node'), fakeNode(FAKES[v8].ver));
        chmodSync(join(d, 'node'), 0o755);
        writeFileSync(join(d, 'probe.txt'), readFileSync(join(FV1, FAKES[v8].probe)));
        writeFileSync(join(d, 'b.trace'), before);
        writeFileSync(join(d, 'a.trace'), after);
        return tool(d, `fake ${id}`, fn, ['--tiers', 'maglev'], join(d, 'node'), 'b.trace', 'a.trace');
    } finally { rm(d); }
}
function fakeRow(title, v8, fn, before, after, exp, reason) {
    test(`fake node: ${title}: exit ${exp}`, { skip }, () => judge(fake(title, fn, v8, before, after), exp, reason));
}
const both = (title, v8, fn, trace, exp, reason) => fakeRow(title, v8, fn, trace, trace, exp, reason);

for (const [form, label] of [['lead', "' a'"], ['tab', "TAB + 'a'"]]) {
    both(`15.6 column ${label} only, --fn a`, 'v156', 'a', text(unit('host', [inl(NAMES[form])])), 2, GUARD);
}
fakeRow("15.6 real a unchanged, ' a' goes INLINE -> SKIP, --fn a", 'v156', 'a',
    text(aUnit, unit('host', [inl(' a')])), text(aUnit, unit('host', [skp(' a')])), 0, '');
fakeRow('15.6 real a unchanged, control --fn host sees the INLINE -> SKIP (regression pin)', 'v156', 'host',
    text(aUnit, unit('host', [inl(' a')])), text(aUnit, unit('host', [skp(' a')])), 1, '');
both("15.6 column a, marking 'a ' whole, --fn a", 'v156', 'a',
    text(marking('a '), unit('host', [inl('a ')])), 2, BLANK_END);
both("15.6 column a, disabled-optimization 'a ' whole, --fn a", 'v156', 'a',
    text(disabled('a '), unit('host', [inl('a ')])), 2, BLANK_END);
both("15.6 column a, 'a ' whole after the column line, --fn a", 'v156', 'a',
    text(unit('host', [inl('a ')]), marking('a ')), 2, BLANK_END);
both("15.6 column a, marking 'a' with no blank, --fn a (regression pin)", 'v156', 'a',
    text(marking('a'), unit('host', [inl('a')])), 0, '');
both("15.6 'a ' in the trace, --fn m0 asks for another name (regression pin)", 'v156', 'm0',
    text(marking('a '), unit('host', [inl('a '), inl('m0')])), 0, '');
both("14.6 maglev lines name ' a' only, --fn a", 'v146', 'a',
    text(unit('host', greedy(' a'))), 2, GUARD);
both("14.6 maglev lines name ' a', control --fn host (regression pin)", 'v146', 'host',
    text(unit('host', greedy(' a'))), 0, '');
