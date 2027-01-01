// test/ibd-longname.test.mjs -- inlining-budget-diff: a function name over 30 bytes is read whole, and a Maglev line
// that starts INLINE / SKIP but is not V8's own line is NO-VERDICT (ibd-longname PLAN T7, ASSERTIONS 4; PLAN-
// DECISIONS
// D5, D6). V8 15.6 pads its name column to 30 bytes; a longer name is printed whole, up to the colour code behind it.
// Every expected value is the T7 table; none is copied from a run of the new build. Judged by the exit code first,
// then
// by the reason text. Each row title names the exit on the old root 227a1e78 ("old N"): where it differs from the new
// exit the row is a must-fail proof; "old = new" rows are regression pins.
// Each row first proves that the name stands whole in a name place of the raw run-1 trace of each side the run got to
// (the before side at least).
// IBD_ROOT=<path> runs every row against another build. NODES under CSDL_NODES_DIR (default <repo>/.handoff/nodes).
// A node that is not there is a NAMED skip. Spawns: capSync only (test/spawn-cap.mjs). capSync blocks its thread, so
// each tool run has a worker thread of its own and the rows run side by side. IBD_ROWS=1 prints one
// `row <cell> --fn <name> rc=<exit>` line per run.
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

// ---- node ---------------------------------------------------------------------------------------------------------
const NODES_DIR = process.env.CSDL_NODES_DIR || join(HERE, '..', '.handoff', 'nodes');
const LABEL = 'v27.0.0-alpha.0.1.0';
function column() {
    if (skip) return { why: skip };
    const bin = join(NODES_DIR, LABEL, 'x', `node-${LABEL}-darwin-arm64`, 'bin', 'node');
    if (!existsSync(bin)) return { why: `node binary not found: ${bin}` };
    const r = capSync(bin, ['--version'], { encoding: 'utf8', env: { ...ENV } }, NODE_CAP, `${bin} --version`);
    const v = String(r.stdout).trim();
    if (v !== LABEL) return { why: `${bin} is ${v}, the row needs exactly ${LABEL}` };
    return { bin };
}
const V27 = column();
const gate = V27.why ? `named skip: ${LABEL}: ${V27.why}` : false;

// ---- names (byte lengths) -----------------------------------------------------------------------------------------
const A30 = 'a' + 'b'.repeat(29);
const E15 = String.fromCharCode(0xe9).repeat(15);                // U+00E9 is 2 bytes: 30 bytes
const L31 = 'a' + 'b'.repeat(30);
const L40 = 'a' + 'b'.repeat(39);
const LONG5 = {
    '31 letters': L31,
    '30 letters+TAB': `${A30}\t`,
    '30 letters+CR': `${A30}\r`,
    '40 letters': L40,
    'utf31': `${E15}a`,
};
const ESC = String.fromCharCode(27);

// ---- drivers ------------------------------------------------------------------------------------------------------
const SMALL = 'return (x + 1) | 0;';
let BIG = 'let y = x | 0; ';
for (let i = 0; i < 120; i++) BIG += `y = (y * 31 + ${i}) | 0; `;
BIG += 'return y;';
const NO_COLOUR = "require('v8').setFlagsFromString('--no-log-colour');\n";
const hostOf = (q) => `function host(m) { let s = 0; for (let i = 0; i < m; i++) s = (s + o[${q}](i)) | 0; return s; }\n` +
    'for (let j = 0; j < 400; j++) host(2000);\n';
// equal = the same driver on both sides; diff = the body of `name` grows on the after side
function driver(shape, name, side) {
    const q = JSON.stringify(name);
    const body = shape === 'diff' && side === 'after' ? BIG : SMALL;
    return `const o = { ${q}(x) { ${body} } };\n${hostOf(q)}`;
}
// `name` is called 3 times (never compiled); only its first 30 bytes, another function, is hot
function twinDriver(name) {
    const q = JSON.stringify(name);
    const t = JSON.stringify(name.slice(0, 30));
    return `const o = { ${q}(x) { ${SMALL} }, ${t}(x) { ${SMALL} } };\no[${q}](1); o[${q}](2); o[${q}](3);\n${hostOf(t)}`;
}

// ---- SIGTERM / SIGINT / SIGHUP ------------------------------------------------------------------------------------
// group: true gives every tool its own process group, which outlives this file: GROUP notes the group id, stop()
// kills it
const PRIV = skip ? null : mkdtempSync(join(tmpdir(), 'ibdl-'));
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
        for (const [dir, side] of [['b', 'before'], ['a', 'after']]) {
            const src = row.shape === 'twin' ? twinDriver(row.name) : driver(row.shape, row.name, side);
            writeFileSync(join(d, dir, 'd.js'), pre + src);
        }
        const args = ['-c', GROUP, 'sh', `${d}.pid`, ROOT, '--node', V27.bin, ...row.extra, '--no-bytecode', '--runs', '2',
            '--fn', row.fn, '--out', join(d, 'o'), 'b/d.js', 'a/d.js'];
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
    } finally {
        rmSync(`${d}.pid`, { force: true });
        rmSync(d, { recursive: true, force: true });
    }
}

// the name stands whole in V8's name place: kind, colour off, cyan, the name (padded to 30 BYTES when shorter),
// colour
// off, a blank. A driver with --no-log-colour: the plain column line, no ESC byte.
function proof(o, row) {
    const full = row.name + ' '.repeat(Math.max(0, 30 - Buffer.byteLength(row.name)));
    const kinds = ['INLINE ', 'SKIP   '];
    const has = row.noColour
        ? (text) => text.split('\n').some((l) => kinds.some((k) => l.includes(`${k}${full} `)) && !l.includes(ESC))
        : (text) => kinds.some((k) => text.includes(`${k}${ESC}[0m${ESC}[96m${full}${ESC}[0m `));
    // a run that the tool stops while it reads the before trace has no after trace to read
    const sides = o.raw.some((r) => r.side === 'after') ? ['before', 'after'] : ['before'];
    for (const side of sides) {
        assert.ok(o.raw.some((r) => r.side === side && has(r.text)),
            `${row.cell}: the ${side} trace does not hold ${JSON.stringify(row.name)} whole in V8's name place: ` +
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

// ---- the table (PLAN T7) ------------------------------------------------------------------------------------------
const NE = '--v8-flags=--maglev-non-eager-inlining';
const MAGLEV = ['--tiers', 'maglev', NE];
const guard = (x) => `${x}: NO-VERDICT -- no trace of ${x} in before run 1`;
const CANNOT = 'inlining-budget-diff: cannot normalize ';
const STAND_IN = "a function name can stand in for V8's own lines";

const ROWS = [];
function add(label, shape, name, fn, exp, old, reason, more = {}) {
    ROWS.push({ cell: `${label} ${shape}`, shape, name, fn, exp, old, reason, extra: MAGLEV, ...more });
}
for (const [label, name] of Object.entries(LONG5)) {
    add(label, 'equal', name, 'host', 0, 2);
    add(label, 'diff', name, 'host', 1, 2);
}
for (const [label, name] of [['31 letters', L31], ['40 letters', L40]]) {
    add(`${label} --fn LONG`, 'equal', name, name, 0, 2);
    add(`${label} --fn LONG`, 'diff', name, name, 1, 2);
    // the trace holds the 30 byte twin only, so the proof is of the twin
    add(`${label} --fn LONG`, 'twin', name, name, 2, 2, guard(name), { shown: name.slice(0, 30) });
}
for (const [shape, exp] of [['equal', 0], ['diff', 1]]) {
    add('default tiers, 31 letters', shape, L31, 'host', exp, 2, undefined, { extra: [NE] });
}
add('driver --no-log-colour', 'equal', 'leaf', 'host', 2, 0, CANNOT, { noColour: true });
// 30 bytes, then the name's own ESC[0m: with the codes stripped the old root's 30 byte column is in place
add('ESC[0m in a name', 'equal', `${'a'.repeat(30)}${ESC}[0m`, 'host', 2, 0, CANNOT);
// `ab\ncd` leaves a first piece under 37 bytes, which the old root refuses too: a pin (PLAN T7 predicted old 0). The
// row behind it has a 30 byte first piece, a whole column for the old root, and asks for the name that piece reads as
// (under --concurrent only a decision line that names --fn is evidence): there the old root answers 0, must-fail
add('line break in a name, --concurrent', 'equal', 'ab\ncd', 'host', 2, 2, CANNOT,
    { extra: [...MAGLEV, '--concurrent'] });
add('line break after 30 bytes, --concurrent', 'equal', `${'a'.repeat(30)}\ncd`, 'a'.repeat(30), 2, 0, CANNOT,
    { extra: [...MAGLEV, '--concurrent'] });
add('line break in a name', 'equal', 'ab\ncd', 'host', 2, 2, STAND_IN);
add('utf30', 'equal', E15, 'host', 0, 0);

const TITLE = "inlining-budget-diff: a name over 30 bytes, or a column line that is not V8's, live";
describe(TITLE, { concurrency: SIDE_BY_SIDE }, () => {
    for (const r of ROWS) {
        test(`live ${LABEL} ${r.cell}: exit ${r.exp} (old ${r.old})`, { skip: gate }, async () => {
            const o = await live(r);
            proof(o, r.shown ? { ...r, name: r.shown } : r);
            judge(o, r.exp, r.reason);
        });
    }
});
