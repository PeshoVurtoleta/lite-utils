// test/ibd-30go.test.mjs -- inlining-budget-diff: a function name over 30 bytes whose 31st byte is a blank (ibd-30go
// PLAN task 6, ASSERTIONS 4; PLAN-DECISIONS D3, D5). V8 15.6 pads its name column to 30 bytes; a longer name is printed
// whole, ending at the colour code behind it. X is a real function of 1 / 29 / 30 bytes, the look-alike is X padded to
// 30 plus more bytes. Live drivers, `--fn X`: in `same.*` X is called 3 times (never compiled) and only the look-alike
// is hot, so there is no evidence for X: exit 2. In `diff.*` a hot X is unchanged and only the look-alike's body grows:
// exit 0. Every expected value is the task 6 table; none is copied from a run of the new build. Judged by the exit code
// first, then by the reason text. Each row title names the exit on the old root 2b41164a ("old N"): where it differs
// from the new exit the row is a must-fail proof; "old = new" rows are regression pins. A `same.*` row with a blank as
// byte 31 and nothing behind it keeps exit 2 and changes its reason only.
// ibd-longname (PLAN T6) reads every name over 30 bytes whole and refuses a column line without V8's codes. Four rows
// moved from the root before it, 227a1e78: the P+TAB / P+CR `same.*` rows keep exit 2, their reason is now the guard
// (227a1e78: "cannot normalize"); the two --no-log-colour rows are now exit 2 "cannot normalize" (227a1e78 and
// 2b41164a: 0 for same, 1 for diff), so they are must-fail rows, no longer pins.
// Each traced row first proves that the look-alike stands whole in a name place of the raw run-1 trace of each side the
// run got to (the before side at least).
// IBD_ROOT=<path> runs every row against another build. NODES under CSDL_NODES_DIR (default <repo>/.handoff/nodes),
// v26.8.2 at /opt/homebrew/bin/node (IBD_NODE_2682). A node that is not there is a NAMED skip.
// Spawns: capSync only (test/spawn-cap.mjs). capSync blocks its thread, so each tool run has a worker thread of its
// own and the rows run side by side. IBD_ROWS=1 prints one `row <cell> --fn <name> rc=<exit>` line per run.
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync, rmSync, renameSync } from 'node:fs';
import { tmpdir, availableParallelism } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.IBD_ROOT || join(HERE, '..', 'inlining-budget-diff.sh');
const NODE_CAP = 60000;
const TOOL_CAP = 180000;
const SIDE_BY_SIDE = Math.max(1, Math.min(6, availableParallelism()));
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;

const ENV = { ...process.env };
for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'ME', 'BASH_ENV']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;   // not a delete: node's child_process re-inserts a missing NODE_V8_COVERAGE key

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

// ---- names --------------------------------------------------------------------------------------------------------
const X = { 1: 'a', 29: 'a' + 'b'.repeat(28), 30: 'a' + 'b'.repeat(29) };   // ASCII: bytes = characters
const TAILS = {
    'P+blank+x': ' x',
    '60 blanks+x': ' '.repeat(29) + 'x',
    '60 one blank': ' ' + 'x'.repeat(29),
    'P+blank': ' ',
    'P+TAB': '\t',
    'P+CR': '\r',
};
const lookAlike = (n, tail) => X[n].padEnd(30) + TAILS[tail];

// ---- drivers (form of the plan's gen30) ---------------------------------------------------------------------------
const SMALL = 'return (x + 1) | 0;';
let BIG = 'let y = x | 0; ';
for (let i = 0; i < 120; i++) BIG += `y = (y * 31 + ${i}) | 0; `;
BIG += 'return y;';
const NO_COLOUR = "require('v8').setFlagsFromString('--no-log-colour');\n";
// shape: same = X cold; diff = X hot, only the look-alike grows; callee = only X's own callee grows;
// equal = the diff driver, both sides the same
function driver(shape, x, look, side) {
    const q = JSON.stringify(look);
    const host = `function host(m) { let s = 0; for (let i = 0; i < m; i++) s = (s + o[${q}](i)) | 0; return s; }\n`;
    if (shape === 'same') {
        return `function ${x}(x) { return x - 1; }\n${x}(1); ${x}(2); ${x}(3);\nconst o = { ${q}(x) { ${SMALL} } };\n` +
            `${host}for (let j = 0; j < 400; j++) host(2000);\n`;
    }
    const after = side === 'after';
    const inc = shape === 'callee' && after ? BIG : 'return x + 1;';
    const body = shape === 'diff' && after ? BIG : SMALL;
    return `function inc(x) { ${inc} }\n` +
        `function ${x}(m) { let s = 0; for (let i = 0; i < m; i++) s = (s + inc(i)) | 0; return s; }\n` +
        `const o = { ${q}(x) { ${body} } };\n${host}for (let j = 0; j < 400; j++) { ${x}(2000); host(2000); }\n`;
}

// ---- SIGTERM / SIGINT / SIGHUP ------------------------------------------------------------------------------------
// group: true gives every tool its own process group, which outlives this file: GROUP notes the group id, stop()
// kills it
const PRIV = skip ? null : mkdtempSync(join(tmpdir(), 'ibdg-'));
const GROUP = 'echo $$ >"$1" || exit 1; shift; exec /bin/bash "$@"';
function stop() {
    const dead = `${PRIV}.dead`;
    renameSync(PRIV, dead);   // first: a tool that starts from now on has no cwd and cannot write its pid file
    for (const f of readdirSync(dead).filter((e) => e.endsWith('.pid'))) {
        const n = Number(readFileSync(join(dead, f), 'utf8'));
        if (n > 1) try { process.kill(-n, 'SIGKILL'); } catch { /* the group has ended */ }
    }
    rmSync(dead, { recursive: true, force: true, maxRetries: 5 });
    process.exit(143);
}
if (PRIV) {
    for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.once(s, stop);
    after(() => rmSync(PRIV, { recursive: true, force: true }));
}

// ---- one tool run, in a worker thread -----------------------------------------------------------------------------
const WORKER = `const { workerData: w, parentPort } = require('node:worker_threads');
import(w.helper).then(({ capSync }) => {
    const r = capSync('/bin/bash', w.args, w.opts, w.cap, w.what);
    parentPort.postMessage({ status: r.status, stdout: String(r.stdout), stderr: String(r.stderr) });
});`;
function cappedBash(args, opts, what) {
    return new Promise((resolve, reject) => {
        const helper = new URL('./spawn-cap.mjs', import.meta.url).href;
        const w = new Worker(WORKER, { eval: true, workerData: { helper, args, opts, cap: TOOL_CAP, what } });
        let got = null;
        w.on('message', (m) => { got = m; });
        w.on('error', reject);
        w.on('exit', () => (got ? resolve(got) : reject(new Error(`${what}: the worker ended with no result`))));
    });
}

// -> { rc, out, verdicts, raw: [{ side, text }] of run 1 }
async function live(row) {
    const d = mkdtempSync(join(PRIV, 'c-'));
    try {
        for (const s of ['a', 'b', 'tmp']) mkdirSync(join(d, s));
        const pre = row.noColour ? NO_COLOUR : '';
        writeFileSync(join(d, 'b', 'd.js'), pre + driver(row.shape, X[row.n], row.look, 'before'));
        writeFileSync(join(d, 'a', 'd.js'), pre + driver(row.shape, X[row.n], row.look, 'after'));
        const args = ['-c', GROUP, 'sh', `${d}.pid`, ROOT, '--node', row.node.bin, ...row.extra, '--no-bytecode', '--runs', '2', '--fn', row.fn,
            '--out', join(d, 'o'), 'b/d.js', 'a/d.js'];
        const r = await cappedBash(args, { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: join(d, 'tmp') },
            maxBuffer: 64 * 1024 * 1024, group: true }, row.cell);
        if (process.env.IBD_ROWS) console.log(`row ${row.cell} --fn ${JSON.stringify(row.fn)} rc=${r.status}`);
        const rawDir = join(d, 'o', 'raw');
        const raw = [];
        for (const f of existsSync(rawDir) ? readdirSync(rawDir) : []) {
            const m = /\.(before|after)\.1\.txt$/.exec(f);
            if (m) raw.push({ side: m[1], text: readFileSync(join(rawDir, f), 'utf8') });
        }
        const stray = readdirSync(d).filter((e) => !['a', 'b', 'o', 'tmp'].includes(e));
        assert.deepEqual(stray, [], `${row.cell}: stray entries in the cwd`);
        assert.deepEqual(readdirSync(join(d, 'tmp')), [], `${row.cell}: TMPDIR not empty`);
        return { rc: r.status, out: r.stdout + r.stderr, raw,
            verdicts: r.stdout.split('\n').filter((l) => /^VERDICT /.test(l)) };
    } finally { rmSync(`${d}.pid`, { force: true }); rmSync(d, { recursive: true, force: true }); }
}

// the look-alike stands whole in a name place of the raw traces of both sides. V8 15.6: cyan, the name, colour off, a
// blank. V8 14.6: the SharedFunctionInfo / JSFunction forms. --no-log-colour: the plain column line, no ESC byte.
function proof(o, row) {
    const n = row.look;
    const has = {
        colour: (l) => l.includes(`\x1b[96m${n}\x1b[0m `),
        plain: (l) => (l.includes(`INLINE ${n} `) || l.includes(`SKIP   ${n} `)) && !l.includes('\x1b'),
        v146: (l) => l.includes(`<SharedFunctionInfo ${n}>`) || l.includes(`<JSFunction ${n} (sfi = 0x`),
    }[row.place];
    // a run that the tool stops while it reads the before trace ("cannot normalize"; the old root's blank-end refusal)
    // has no after trace to read
    const sides = o.raw.some((r) => r.side === 'after') ? ['before', 'after'] : ['before'];
    for (const side of sides) {
        assert.ok(o.raw.some((r) => r.side === side && r.text.split('\n').some(has)),
            `${row.cell}: no ${row.place} name place of the ${side} trace holds ${JSON.stringify(n)}: ` +
            `the row would prove nothing\n${o.out}`);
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

// ---- the table (PLAN task 6) --------------------------------------------------------------------------------------
const MAGLEV = ['--tiers', 'maglev'];
const NE = '--v8-flags=--maglev-non-eager-inlining';
const CONFIGS = {
    ne: { id: 'v27 maglev non-eager', node: V27, extra: [...MAGLEV, NE], place: 'colour' },
    def: { id: 'v27 default non-eager', node: V27, extra: [NE], place: 'colour' },
    nocol: { id: 'v27 maglev non-eager, driver --no-log-colour', node: V27, extra: [...MAGLEV, NE], place: 'plain',
        noColour: true },
    m268: { id: 'v26.8.2 maglev', node: V268, extra: MAGLEV, place: 'v146' },
    d268: { id: 'v26.8.2 default', node: V268, extra: [], place: 'v146' },
};
const guard = (x) => `${x}: NO-VERDICT -- no trace of ${x} in before run 1`;
const CANNOT = 'inlining-budget-diff: cannot normalize ';

// [config, shape, X bytes, tail, fn ('X' or 'host'), new exit, old exit, reason of an exit 2]
const ROWS = [];
const add = (cfg, shape, n, tail, fn, exp, old, reason) => ROWS.push({ cfg, shape, n, tail, fn, exp, old, reason });
for (const n of [1, 29, 30]) {
    for (const tail of ['P+blank+x', '60 blanks+x', '60 one blank']) {
        add('ne', 'same', n, tail, 'X', 2, 0, guard(X[n]));
        add('ne', 'diff', n, tail, 'X', 0, 1);
    }
    add('ne', 'same', n, 'P+blank', 'X', 2, 2, guard(X[n]));
    add('ne', 'diff', n, 'P+blank', 'X', 0, 2);
}
for (const tail of ['P+TAB', 'P+CR']) add('ne', 'same', 30, tail, 'X', 2, 2, guard(X[30]));
for (const n of [1, 30]) {
    add('def', 'same', n, 'P+blank+x', 'X', 2, 2, guard(X[n]));
    add('def', 'diff', n, 'P+blank+x', 'X', 0, 1);
    for (const cfg of ['m268', 'd268']) {
        add(cfg, 'same', n, 'P+blank+x', 'X', 2, 2, guard(X[n]));
        add(cfg, 'diff', n, 'P+blank+x', 'X', 0, 0);
    }
}
add('nocol', 'same', 1, 'P+blank+x', 'X', 2, 0, CANNOT);
add('nocol', 'diff', 1, 'P+blank+x', 'X', 2, 1, CANNOT);
// controls on v27: the verdicts the tool must still reach beside a look-alike
for (const n of [1, 30]) {
    add('ne', 'callee', n, 'P+blank+x', 'X', 1, 1);
    add('ne', 'equal', n, 'P+blank+x', 'X', 0, 0);
    add('ne', 'same', n, 'P+blank+x', 'host', 0, 0);
    add('ne', 'diff', n, 'P+blank+x', 'host', 1, 1);
}

describe('inlining-budget-diff: a name over 30 bytes, live', { concurrency: SIDE_BY_SIDE }, () => {
    for (const r of ROWS) {
        const c = CONFIGS[r.cfg];
        const x = X[r.n];
        const fn = r.fn === 'host' ? 'host' : x;
        const what = r.fn === 'host' ? 'host' : 'X';
        const cell = `${c.id} ${r.shape} X${r.n} ${r.tail} --fn ${what}`;
        test(`live ${cell}: exit ${r.exp} (old ${r.old})`, { skip: gate(c.node) }, async () => {
            const row = { ...c, cell, shape: r.shape, n: r.n, look: lookAlike(r.n, r.tail), fn };
            const o = await live(row);
            proof(o, row);
            judge(o, r.exp, r.reason);
        });
    }
    // the tool refuses the flag itself, before any trace: only a driver can take the codes away
    const c = CONFIGS.ne;
    test('live v27 --v8-flags=--no-log-colour: exit 2, flag refusal (old 2)', { skip: gate(c.node) }, async () => {
        const row = { ...c, cell: 'flag refusal', shape: 'same', n: 1, look: lookAlike(1, 'P+blank+x'), fn: 'a',
            extra: [...MAGLEV, '--v8-flags=--no-log-colour'] };
        const o = await live(row);
        judge(o, 2, 'inlining-budget-diff: --v8-flags must not set --no-log-colour');
        assert.deepEqual(o.raw, [], `a refusal must come before any trace\n${o.out}`);
    });
});
