// test/ablate-live.test.mjs -- allocation-diff.sh --ablate and deopt-diff.sh --ablate on the node that runs this file: V8
// really allocates, inlines, deopts or invalidates otherwise once the flag is off, and a flag that must not matter does not.
// ORACLE: test/fixtures/ablate/rows.tsv (its header is the grammar), written before its rows were first run. What a row must
// read comes from that table; the record lines on v26.8.2 and the mutants' own readings (TEETH) are written out here. TIER: DETERMINISTIC. The rows were admitted on darwin arm64: 20 of
// 20 runs on node v26.8.2, 10 of 10 on v22.23.5, v24.22.3, v26.13.1, v26.15.1 and v27.0.0-alpha.0.1.0. On linux-x64 a capture
// read every row as expected, 20 of 20, on seven versions of node 22, 24 and 26 (run 52394008475, LEDGER #277); node 27 there is
// UNVERIFIED. All ten rows of the table are in this file; none was stopped.
// NOT ASSERTED: how many collections a leg shows (only none / some), the invalidation count of MF-D2's ablated leg. The record
// lines of deopt-diff are asserted on v26.8.2 only. A NO-VERDICT is never run again: it fails, with the raw trace around
// `@@LITE-MARK end`. One shape passes, by name, at most once per run: LOST1 (LEDGER #138, rulings and conditions at lost1() below).
// STARTS: the tools get a --node wrapper that logs each argv. It runs the real node for every driver run (52) and once per
// distinct `--version` / `--v8-options` argv (9), then replays that output. The last test holds the file to 61.
// TEETH: one test per MF row, on a copy of the tool that passes FLAG to no driver run. Its own reading is asserted, so that a
// broken copy is never taken for a caught one.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nulTmpDir } from './nul-awk.mjs';
import { capSync } from './spawn-cap.mjs';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const FIX = join(HERE, 'fixtures', 'ablate');
const CAP = 120000;
const MAX_STARTS = 61;
const MAJOR = process.versions.node.split('.')[0];
const EXACT = process.version === 'v26.8.2';
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only'
    : existsSync(process.execPath) ? false : 'process.execPath is not a file: no real node to run';
const ENV = { ...process.env };
for (const k of Object.keys(ENV)) {
    if (k.startsWith('GIT_') || ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'EDITOR', 'VISUAL']
        .includes(k)) delete ENV[k];
}
ENV.NODE_V8_COVERAGE = undefined;   // not deleted: node's child_process puts a missing key back
ENV.LANGUAGE = 'en';   // bash 5 translates its messages; broken() reads the English one

// ---- the table ----------------------------------------------------------------------------------------------------------
const IDS = ['MF-A1', 'MF-A2', 'MF-A3', 'MF-D1', 'MF-D2', 'AA-1', 'AA-2', 'AA-3', 'HELD-A', 'HELD-D'];
const COLS = 'id tool driver args candidates starts m22 m24 m26 m27'.split(' ');
const TABLE = readFileSync(join(FIX, 'rows.tsv'), 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'));
assert.equal(TABLE.find((c) => c[0] === '#id')?.join(' '), `#${COLS.join(' ')}`, 'rows.tsv: the columns moved');
const SHAS = new Map(TABLE.filter((c) => c[0] === '#sha256').map((c) => [c[1], c[2]]));
const ROWS = new Map(TABLE.filter((c) => !c[0].startsWith('#')).map((c) => {
    assert.ok(c.length === COLS.length && c.every((x) => x !== ''), `rows.tsv: ${c[0]} has not ${COLS.length} filled cells`);
    return [c[0], Object.fromEntries(COLS.map((k, i) => [k, c[i]]))];
}));
// `<exit code> <verdict> [<key>=<value> ...]` -> legs: class per leg, fns: verdict per function, deopts, body, none
function parseCell(text) {
    const [rc, verdict, ...pairs] = text.split(' ');
    const w = { rc: Number(rc), verdict, legs: {}, fns: {}, deopts: null, body: null, none: null };
    for (const p of pairs) {
        const [k, v] = p.split('=');
        if (k === 'base' || k === 'ablated') w.legs[k] = v;
        else if (k === 'deopts' || k === 'body' || k === 'none') w[k] = v;
        else w.fns[k] = v;
    }
    return w;
}
function want(id) {
    const row = ROWS.get(id);
    assert.ok(row, `rows.tsv has no row ${id}`);
    const cell = row[`m${MAJOR}`];
    if (cell === undefined) assert.fail(`rows.tsv has no column for node major ${MAJOR} (${process.version}): measure it first, never guess`);
    return { tool: row.tool, starts: Number(row.starts), ...parseCell(cell) };
}

// ---- the rig ------------------------------------------------------------------------------------------------------------
// $S holds the logs and the kept outputs: starts = every argv, real = the argv the real node got. An output is kept only when the
// node exited 0 and printed something; any other argv becomes the real node (exec: its pid and its fds)
const quoted = (s) => `'${s.split("'").join("'\\''")}'`;
const wrapper = (store, node) => `#!/bin/bash
S=${quoted(store)}
N=${quoted(node)}
printf '%s\\n' "$*" >>"$S/starts"
f=
if [ "$*" = --version ]; then f=out.version
elif [ $# -gt 0 ] && [ "\${!#}" = --v8-options ]; then a="$*"; f="out.\${a// /,}"; fi
if [ -z "$f" ]; then
  printf '%s\\n' "$*" >>"$S/real"
  exec "$N" "$@"
fi
if [ ! -s "$S/$f" ]; then
  printf '%s\\n' "$*" >>"$S/real"
  "$N" "$@" >"$S/new.$$"; rc=$?
  if [ $rc -ne 0 ] || [ ! -s "$S/new.$$" ]; then cat "$S/new.$$"; rm -f "$S/new.$$"; exit $rc; fi
  mv "$S/new.$$" "$S/$f" || exit 97
fi
exec cat "$S/$f"
`;
let made = null;
function rig() {
    if (made) return made;
    const pads = realpathSync(mkdtempSync('/tmp/l3.'));   // short and of one length on a host: the driver's path length is part of a row
    const rm = () => rmSync(pads, { recursive: true, force: true });
    process.on('exit', rm);
    const dir = nulTmpDir('abl-live-');
    for (const s of ['SIGINT', 'SIGTERM']) process.prependOnceListener(s, rm);   // before nulTmpDir's own, which raises the signal again
    const store = join(dir, 'store');
    mkdirSync(store);
    mkdirSync(join(dir, 'bin'));
    const node = join(dir, 'bin', 'node');
    writeFileSync(node, wrapper(store, process.execPath), { mode: 0o755 });
    const lines = (name) => (existsSync(join(store, name)) ? readFileSync(join(store, name), 'utf8').split('\n').slice(0, -1) : []);
    made = { dir, pads, node, starts: () => lines('starts'), real: () => lines('real') };
    return made;
}
const leftovers = (dirs) => dirs.flatMap(([name, dir, own]) => readdirSync(dir).filter((x) => x !== own).map((x) => `${name}/${x}`));
// one call of a tool: the row's driver in a directory of its own whose path makes the driver's path len characters long, a new cwd
// and TMPDIR; --out, the logs and the kept outputs lie outside all three
function call(script, id, { len = 36, flag = null } = {}) {
    const g = rig();
    const row = ROWS.get(id);
    const text = readFileSync(join(FIX, row.driver));
    assert.equal(createHash('sha256').update(text).digest('hex'), SHAS.get(row.driver), `${row.driver} is not the driver rows.tsv was admitted with`);
    const pad = len - g.pads.length - row.driver.length - 2;
    assert.ok(pad >= 1, `${g.pads} is too long for a driver path of ${len} characters`);
    const drv = join(g.pads, 'p'.repeat(pad));
    const priv = mkdtempSync(join(g.dir, 'call-'));
    const [cwd, tmp, tree] = ['cwd', 'tmp', 'tree'].map((n) => join(priv, n));
    for (const d of [drv, cwd, tmp]) mkdirSync(d);
    try {
        const file = join(drv, row.driver);
        assert.equal(file.length, len);
        writeFileSync(file, text);
        const args = row.args.split(' ').map((a) => (a === '@HELD' ? flag : a));
        const from = g.starts().length;
        const r = capSync('bash', [script, '--node', g.node, '--out', tree, ...args, file],
            { cwd, encoding: 'utf8', maxBuffer: 1 << 26, env: { ...ENV, TMPDIR: tmp } }, CAP, `${id} ${row.tool}`);
        return { status: r.status, out: r.stdout, err: r.stderr, starts: g.starts().slice(from), tree,
            left: leftovers([['cwd', cwd], ['TMPDIR', tmp], ['driver dir', drv, row.driver]]) };
    } finally {
        rmSync(drv, { recursive: true, force: true });
    }
}
const live = (tool) => join(HERE, '..', tool);
// a row runs once per file, whoever asks for it; a run that threw throws the same error again
const memo = new Map();
function run(id) {
    if (!memo.has(id)) {
        const w = want(id);
        try { memo.set(id, { r: call(live(w.tool), id, { len: w.body === null ? 36 : 120 }) }); } catch (e) { memo.set(id, { e }); }
    }
    const { r, e } = memo.get(id);
    if (e) throw e;
    return r;
}

// ---- reading a call -----------------------------------------------------------------------------------------------------
// the raw trace around `@@LITE-MARK end` of every run, for a NO-VERDICT that fails
function aroundEnd(tree) {
    const raw = join(tree, 'raw');
    if (!existsSync(raw)) return '';
    return readdirSync(raw).sort().flatMap((leg) => readdirSync(join(raw, leg)).filter((f) => f.endsWith('.txt')).sort().map((f) => {
        const L = readFileSync(join(raw, leg, f), 'utf8').split('\n');
        const at = L.indexOf('@@LITE-MARK end');
        return `--- raw/${leg}/${f}${at < 0 ? ': no end marker' : ` from line ${Math.max(at - 3, 0) + 1}`}\n${L.slice(at < 0 ? -12 : Math.max(at - 3, 0), at < 0 ? undefined : at + 14).join('\n')}`;
    })).join('\n');
}
function show(r) {
    const raw = r.tree && /^VERDICT NO-VERDICT$/m.test(r.out) ? `\n${aroundEnd(r.tree)}` : '';
    return `exit ${r.status}\n--- stdout\n${r.out}--- stderr\n${r.err}--- node starts\n${r.starts.join('\n')}${raw}`;
}
// one line for the log: what the call read, whatever was wanted
function reading(r) {
    const all = (re, f) => [...r.out.matchAll(re)].map(f);
    const v = /^VERDICT (.*)$/m.exec(r.out + r.err);
    return [`exit ${r.status}`, v ? v[1] : 'no VERDICT line',
        ...all(/^ {2}(base|ablated): run 1 .*; young per run (.*)$/gm, (m) => `${m[1]}=${m[2]}`),
        ...all(/^ {2}(\S+): (base|ablated) .* (\d+) deopt\(s\), (\d+) invalidation\(s\)$/gm, (m) => `${m[1]}/${m[2]}=${m[3]}d${m[4]}i`),
        ...all(/^ {2}(\S+): (SAME|DIFF|NO-VERDICT) -- /gm, (m) => `${m[1]}:${m[2]}`), `${r.starts.length} starts`].join('  ');
}
const body = (r) => r.out.slice(r.out.indexOf('\n\n') + 2);   // the report below its first empty line
const records = (r) => r.out.split('\n').filter((l) => l.startsWith('    base='));
function classOf(list) {   // `young per run` of --runs 2
    const n = list.split(',');
    if (n.length !== 2) return `${n.length} RUNS`;
    if (n.every((x) => x === '0')) return 'ZERO';
    return n.every((x) => /^[1-9]\d*$/.test(x)) ? 'NONZERO' : 'MIXED';
}
// LOST1: the tool's guard counted one collection more than it read trace lines (#138). All five conditions of the rulings
// Q-L3G3-138 (a) and Q-DDAG-LOST1 (a):
// (1) exit 2 with exactly one line `  NO-VERDICT -- <leg>: <reason>`; (2) the reason is one lost line in one run; (3) both
// `young per run` lists are of the row's classes (allocRow has shown it); (4) the leg must read NONZERO; (5) both
// counts lines read `old 0 in the window` (allocRow). A mutant's own reading is held to its own classes: a line lost in a leg that
// must read 0,0 proves nothing there either.
// At most one LOST1 per run of this file, mutants included: note() counts them.
// LIMIT: the tool stops judging a leg at the first run that lost a line. A loss in run 1 hides every guard fault of run 2 (a
// bigger loss, a line too many, no count), and any loss hides an old-generation collection in the window of run 2
// (the counts lines show run 1 only), or one whose own line is the lost one, in either run; LOST1 passes all the same. The class
// cannot come out wrong through this: the tool reads it from run 1, which lacks one line at most, and a lost line only makes a
// count too low.
// Where both legs must read ZERO (MF-A3 on node 22, the mutants of MF-A1 and MF-A2 on every node) (4) never holds: there a lost
// line fails the test
const LOST1 = /^ {2}NO-VERDICT -- (base|ablated): trace lost 1 GC line in run [12] \(guard count (\d+), trace (\d+)(?:, window [1-9]\d*, after the fence 0|, window match a tie)?\)$/;
function lost1(w, nv, need) {
    need(nv.length === 1, `${nv.length} NO-VERDICT lines, want one`);
    const m = LOST1.exec(nv[0]);
    need(m && Number(m[2]) === Number(m[3]) + 1, `a NO-VERDICT that is not one lost line:${nv[0]}`);
    need(w.legs[m[1]] === 'NONZERO', `the lost line is in the ${m[1]} leg, which must read ${w.legs[m[1]]}`);
    return 'LOST1';
}
const COUNTS_A = /^ {2}(base|ablated): run 1 young (\d+)(?: \[[^\]]*\])?, old \d+ in the window; \d+ GC line\(s\) before the fence, \d+ after end; young per run (\S+)$/;
function allocRow(w, r, L, verdict, need) {
    const c = L.map((l) => COUNTS_A.exec(l)).filter(Boolean);
    need(c.map((m) => m[1]).join() === 'base,ablated', `counts lines: ${c.map((m) => m[1]).join() || 'none'}, want one per leg`);
    for (const [, leg, , list] of c) need(classOf(list) === w.legs[leg], `${leg} reads ${classOf(list)} (${list}), want ${w.legs[leg]}`);
    const nv = L.filter((l) => l.startsWith('  NO-VERDICT -- '));
    const cl = L.filter((l) => /^ {2}(?:SAME|DIFF) -- /.test(l));
    if (r.status === 2 && verdict === 'NO-VERDICT' && nv.length > 0 && cl.length === 0) {
        const got = lost1(w, nv, need);
        need(c.every((m) => m[0].includes(', old 0 in the window; ')), 'a lost line, and an old-generation collection in the window of run 1');
        return got;
    }
    need(nv.length === 0, `NO-VERDICT line(s):${nv.join()}`);
    const line = w.verdict === 'DIFF' ? `  DIFF -- ablation changed the window: base ${w.legs.base} -> ablated ${w.legs.ablated}`
        : `  SAME -- ablation did not change the zero / non-zero class (base ${c[0][2]} | ablated ${c[1][2]}, counts REPORTED)`;
    need(cl.length === 1 && cl[0] === line, `the class line is not "${line.trim()}" but "${cl.join().trim()}"`);
    return 'PASS';
}
const COUNTS_D = /^ {2}([\w$]+): (base {4}|ablated )\d+ optimized compile\(s\)(?: \[[^\]]*\])?, (\d+) deopt\(s\), (\d+) invalidation\(s\)$/;
const deoptCounts = (r) => r.out.split('\n').map((l) => COUNTS_D.exec(l)).filter(Boolean)
    .map((m) => ({ fn: m[1], leg: m[2].trim(), deopts: m[3], invalidations: m[4] }));
function deoptRow(w, r, L, need) {
    const fns = Object.keys(w.fns);
    const c = deoptCounts(r);
    need(c.map((x) => `${x.fn}/${x.leg}`).join() === fns.flatMap((f) => [`${f}/base`, `${f}/ablated`]).join(),
        `counts lines: ${c.map((x) => `${x.fn}/${x.leg}`).join() || 'none'}, want base and ablated of ${fns.join()}`);
    const v = L.map((l) => /^ {2}([\w$]+): (SAME|DIFF|NO-VERDICT) -- /.exec(l)).filter(Boolean);
    for (const f of fns) {
        const got = v.filter((m) => m[1] === f).map((m) => m[2]);
        // a NO-VERDICT may have one line per leg
        need(got.every((x) => x === w.fns[f]) && (got.length === 1 || (got.length === 2 && got[0] === 'NO-VERDICT')), `${f} reads ${got.join('+') || 'nothing'}, want ${w.fns[f]}`);
    }
    need(v.every((m) => fns.includes(m[1])), `a verdict of a function nobody asked for: ${v.map((m) => m[1]).join()}`);
    if (w.deopts !== null) for (const x of c) need(x.deopts === w.deopts, `${x.fn} has ${x.deopts} deopt(s) on the ${x.leg} leg, want ${w.deopts}`);
    return 'PASS';
}
// THE ROW CHECK: a call against one cell of the table -> 'PASS' or 'LOST1', else it throws; the first line says why. It starts nothing
function check(w, r) {
    const need = (ok, why) => { if (!ok) assert.fail(`${why}\n${show(r)}`); };
    need(r.left.length === 0, `left behind: ${r.left.join(' ')}`);
    need(r.starts.length === w.starts, `${r.starts.length} node starts logged, want ${w.starts}`);
    const L = r.out.split('\n');
    const v = L.filter((l) => l.startsWith('VERDICT '));
    need(v.length === 1 && r.out.endsWith(`\n${v[0]}\n`), `${v.length} VERDICT line(s) on stdout, want one, the last line`);
    const verdict = v[0].slice(8);
    const got = w.tool === 'allocation-diff.sh' ? allocRow(w, r, L, verdict, need) : deoptRow(w, r, L, need);
    if (got === 'LOST1') return got;
    need(verdict === w.verdict, `VERDICT ${verdict}, want ${w.verdict}`);
    need(r.status === w.rc, `exit ${r.status}, want ${w.rc}`);
    return got;
}
// the check of a HELD row: h = the flag this node takes and drops, and its default as the listing prints it
function checkHeld(w, r, h) {
    const need = (ok, why) => { if (!ok) assert.fail(`${why}\n${show(r)}`); };
    need(r.left.length === 0, `left behind: ${r.left.join(' ')}`);
    need(r.starts.join('\n') === ['--version', '--v8-options', `${h.flag} --v8-options`].join('\n') && r.starts.length === w.starts, `${r.starts.length} node starts logged, want the ${w.starts} reads`);
    need(r.status === w.rc, `exit ${r.status}, want ${w.rc}`);
    need(r.out === '', 'stdout is not empty');
    need(r.err === `${w.tool.slice(0, -3)}: --ablate ${h.flag} has no effect on this node: --v8-options shows ${h.def} with it\nVERDICT NO-VERDICT\n`, 'stderr is not the two lines of the refusal');
    need(!existsSync(r.tree), 'a refused call made its --out tree');
}

// ---- the HELD flag ------------------------------------------------------------------------------------------------------
const dashed = (s) => s.split('_').join('-');
function defaults(listing) {   // a --v8-options text -> name (`_` read as `-`) -> its default as printed; the first entry counts
    const L = listing.split('\n');
    const m = new Map();
    for (let i = 0; i + 1 < L.length; i++) {
        const name = /^ {2}--([a-z0-9_-]+) \(/.exec(L[i]);
        const def = /^ +type: .*?default: (.*)$/.exec(L[i + 1]);
        if (name && def && !m.has(dashed(name[1]))) m.set(dashed(name[1]), def[1]);
    }
    return m;
}
// plain, asked = { status, out } of the listing without flags / with every candidate and --no-turbo-escape. The first candidate that is
// on in both -> { flag, def, rows }; flag = null when none is left. A listing that failed, or a --no-turbo-escape that did not show, says
// nothing about the candidates: it throws
function pickHeld(candidates, plain, asked) {
    for (const [name, x] of [['plain', plain], ['second', asked]]) assert.ok(x.status === 0 && x.out !== '', `the ${name} --v8-options listing failed (exit ${x.status}, ${x.out.length} characters)`);
    const [a, b] = [defaults(plain.out), defaults(asked.out)];
    const state = (m, name) => dashed(m.get(name) ?? '');
    assert.equal(state(a, 'turbo-escape'), '--turbo-escape', 'the plain listing does not show turbo-escape as on');
    assert.equal(state(b, 'turbo-escape'), '--no-turbo-escape', 'the second listing does not show turbo-escape as off');
    const names = candidates.map((c) => c.slice('--no-'.length));
    const rows = names.map((n) => `${n}: ${a.get(n) ?? 'not listed'} -> ${b.get(n) ?? 'not listed'}`).join('; ');
    const n = names.find((x) => state(a, x) === `--${x}` && state(b, x) === `--${x}`);
    return n === undefined ? { flag: null, def: null, rows } : { flag: `--no-${n}`, def: a.get(n), rows };
}
function heldFlag(id) {
    const candidates = ROWS.get(id).candidates.split(' ');
    const list = (flags) => {
        const r = capSync(rig().node, [...flags, '--v8-options'], { cwd: rig().dir, encoding: 'utf8', maxBuffer: 1 << 26, env: ENV }, CAP, `${id} --v8-options`);
        return { status: r.status, out: r.stdout };
    };
    return pickHeld(candidates, list([]), list([...candidates, '--no-turbo-escape']));
}

// ---- the ten rows -------------------------------------------------------------------------------------------------------
let lost = 0;   // LOST1 results of this file, mutants included
function note(t, id, got, r) {
    t.diagnostic(`${id} ${process.version}: ${got}  ${reading(r)}`);
    if (got !== 'LOST1') return;
    t.diagnostic(`${id} LOST1 (#138), the whole report:\n${r.out}`);
    lost += 1;
    assert.ok(lost <= 1, `${id} is LOST1 number ${lost} of this file: one is the race of #138, more are a fault of the tool or the node`);
}
function rowOk(t, id) {
    const r = run(id);
    note(t, id, check(want(id), r), r);
    return r;
}
test('MF-A1 --no-turbo-escape: without escape analysis the window allocates (ZERO -> NONZERO), exit 1 DIFF', { skip }, (t) => { rowOk(t, 'MF-A1'); });
test('MF-A2 --no-turbo-inlining: escape analysis cannot see into a call that is not inlined (ZERO -> NONZERO), exit 1 DIFF', { skip }, (t) => { rowOk(t, 'MF-A2'); });
test('MF-A3 --no-maglev-inlining, the other direction: NONZERO -> ZERO, exit 1 DIFF; on node 22 ZERO on both legs, exit 0 SAME', { skip }, (t) => { rowOk(t, 'MF-A3'); });
test('MF-D1 --no-turbo-inlining: the deopt moves from outer to inner, both functions DIFF, exit 1', { skip }, (t) => {
    const r = rowOk(t, 'MF-D1');
    if (EXACT) {
        assert.deepEqual(records(r), ['    base=0 ablated=1  [inner@TURBOFAN_JS] deopt-eager (wrong map)',
            '    base=1 ablated=0  [not compiled: inlined only or never optimized]', '    base=1 ablated=0  [outer@TURBOFAN_JS] deopt-eager (wrong map)'], show(r));
    }
});
test('MF-D2 --no-turbo-inlining: no deopt on either leg, the invalidations differ (Q-L3G2-INVAL (a)), exit 1 DIFF', { skip }, (t) => {
    const r = rowOk(t, 'MF-D2');
    if (EXACT) {
        assert.deepEqual(records(r), ['    base=0 ablated=1  [outer@MAGLEV] dep-invalidate (dependent prototype chain changed)',
            '    base=1 ablated=0  [outer@TURBOFAN_JS] dep-invalidate (dependent prototype chain changed)'], show(r));
    }
});
// the control of both AA rows: the same check, on a report whose base leg is ZERO
function aaRow(t, id) {
    rowOk(t, id);
    const other = run('MF-A1');
    const w = { ...want(id), starts: other.starts.length };
    assert.throws(() => check(w, other), (e) => e instanceof assert.AssertionError && e.message.startsWith('base reads ZERO (0,0), want NONZERO\n'));
}
test('AA-1 --no-turbo-escape on an object that escapes anyway: NONZERO on both legs, exit 0 SAME; the check fails on the report of MF-A1', { skip }, (t) => { aaRow(t, 'AA-1'); });
test('AA-2 --no-turbo-escape while --v8-flags has turned TurboFan off: NONZERO on both legs, exit 0 SAME; the check fails on the report of MF-A1', { skip }, (t) => { aaRow(t, 'AA-2'); });
test('AA-3 the driver path does not count (#158): MF-D1 with a path of 120 characters gives the report of the path of 36; the report of MF-D2 is another', { skip }, (t) => {
    const r = rowOk(t, 'AA-3');
    const first = run(want('AA-3').body);
    assert.equal(body(r), body(first), 'the reports below the head differ');
    assert.notEqual(body(run('MF-D2')), body(first), 'control: two rows with one report');
});
function heldRow(t, id) {
    const w = want(id);
    const h = heldFlag(id);
    if (h.flag === null) {
        assert.equal(w.none, 'SKIP', `no candidate is left on ${process.version}, re-derive the candidates of ${id}: ${h.rows}`);
        t.skip(`no flag that ${process.version} takes and drops: ${h.rows}`);
        return;
    }
    const r = call(live(w.tool), id, { flag: h.flag });
    checkHeld(w, r, h);
    t.diagnostic(`${id} ${process.version}: PASS  ${h.flag}, listed as ${h.def}  ${reading(r)}`);
}
test('HELD-A allocation-diff: a flag this node takes and drops -> exit 2, the exact text, three reads, no driver run, no --out tree', { skip }, (t) => { heldRow(t, 'HELD-A'); });
test('HELD-D deopt-diff: a flag this node takes and drops -> exit 2, the exact text, three reads, no driver run, no --out tree', { skip }, (t) => { heldRow(t, 'HELD-D'); });

// ---- teeth: the tool that drops FLAG ------------------------------------------------------------------------------------
const DROP = {
    'allocation-diff.sh': ['then LEGX=("$ABLATE");', 'then LEGX=();'],
    'deopt-diff.sh': ['${4:+"$4"} ', ''],
};
function variant(tool, [from, to]) {
    const text = readFileSync(live(tool), 'utf8');
    const n = text.split(from).length - 1;
    assert.equal(n, 1, `${tool}: the anchor ${JSON.stringify(from)} must match once, matched ${n}`);
    const p = join(mkdtempSync(join(rig().dir, 'mut-')), tool);
    writeFileSync(p, text.split(from).join(to), { mode: 0o755 });
    return p;
}
// null, or why the call is no run of a tool at all: every row check throws on that too, and it proves nothing
function broken(r) {
    const at = r.err.split('\n').find((l) => l.includes('syntax error'));
    if (at !== undefined) return `broken build: ${at}`;
    return r.starts.length === 0 ? 'broken build: no node start' : null;
}
// own = the cell of what the mutant itself reads; caught = how the first line of the row check's refusal starts, null: it passes the row
const V24 = MAJOR !== '22';
const TEETH = {
    'MF-A1': { own: '0 SAME base=ZERO ablated=ZERO', caught: 'ablated reads ZERO (0,0), want NONZERO' },
    'MF-A2': { own: '0 SAME base=ZERO ablated=ZERO', caught: 'ablated reads ZERO (0,0), want NONZERO' },
    'MF-A3': V24 ? { own: '0 SAME base=NONZERO ablated=NONZERO', caught: 'ablated reads NONZERO (' } : { own: '0 SAME base=ZERO ablated=ZERO', caught: null },
    'MF-D1': V24 ? { own: '2 NO-VERDICT inner=NO-VERDICT outer=SAME', caught: 'inner reads NO-VERDICT+NO-VERDICT, want DIFF' } : { own: '0 SAME inner=SAME outer=SAME', caught: 'inner reads SAME, want DIFF' },
    'MF-D2': { own: '0 SAME outer=SAME deopts=0', caught: 'outer reads SAME, want DIFF' },
};
function tooth(t, id, r = call(variant(want(id).tool, DROP[want(id).tool]), id)) {
    const w = want(id);
    const { own, caught } = TEETH[id];
    assert.equal(broken(r), null, show(r));
    note(t, `${id} without FLAG`, check({ ...w, ...parseCell(own) }, r), r);
    if (caught === null) assert.equal(check(w, r), 'PASS');
    else assert.throws(() => check(w, r), (e) => e instanceof assert.AssertionError && e.message.startsWith(caught), `the row check of ${id} must fail with "${caught}"`);
    return r;
}
test('teeth MF-A1: without FLAG the tool reads ZERO on both legs, exit 0, and the row fails', { skip }, (t) => { tooth(t, 'MF-A1'); });
test('teeth MF-A2: without FLAG the tool reads ZERO on both legs, exit 0, and the row fails', { skip }, (t) => { tooth(t, 'MF-A2'); });
test('teeth MF-A3: without FLAG the tool reads NONZERO on both legs, exit 0, and the row fails; on node 22 it passes the row, which has no teeth there', { skip }, (t) => { tooth(t, 'MF-A3'); });
test('teeth MF-D1: without FLAG inner is never compiled on either leg, exit 2 (node 22: SAME, exit 0), and the row fails', { skip }, (t) => {
    const r = tooth(t, 'MF-D1');
    const why = (leg) => `  inner: NO-VERDICT -- ${leg}: no optimized compile of 'inner' in run 1 (`;
    if (V24) for (const leg of ['base', 'ablated']) assert.equal(r.out.split('\n').filter((l) => l.startsWith(why(leg))).length, 1, `${leg}\n${show(r)}`);
});
test('teeth MF-D2: without FLAG both legs show one invalidation, exit 0 SAME, and the row fails', { skip }, (t) => {
    const r = tooth(t, 'MF-D2');
    assert.deepEqual(deoptCounts(r).map((x) => x.invalidations), ['1', '1'], show(r));
});

// ---- the controls of this file ------------------------------------------------------------------------------------------
const CANNED = { tool: 'allocation-diff.sh', starts: 7, ...parseCell('1 DIFF base=ZERO ablated=NONZERO') };
const counts = (leg, list, old = 0) => `  ${leg}: run 1 young ${list.split(',')[0]}, old ${old} in the window; 9 GC line(s) before the fence, 7 after end; young per run ${list}`;
const LOSS = 'trace lost 1 GC line in run 2 (guard count 32, trace 31)';
function canned({ base = '0,0', ablated = '11,11', lines = [`  NO-VERDICT -- ablated: ${LOSS}`], verdict = 'NO-VERDICT', status = 2, left = [], old = {} } = {}) {
    const out = ['allocation-diff  node v0', 'mode    ablate', '', counts('base', base, old.base), counts('ablated', ablated, old.ablated), ...lines, '', `VERDICT ${verdict}`, ''].join('\n');
    return { status, out, err: '', starts: Array(7).fill('start'), left, tree: null };
}
const listing = (...defs) => ({ status: 0, out: defs.map((d) => `  ${d.replace('--no-', '--')} (help)\n        type: bool  default: ${d}\n`).join('') });
test(`control: a planted syntax error is a broken build, never a kill; a file left behind, every LOST1 outside its five conditions, a second LOST1 and a failed HELD probe are refused; at most ${MAX_STARTS} node starts`, { skip }, (t) => {
    assert.deepEqual([...ROWS.keys()], IDS, 'the rows of the table and of this file');
    // a planted `if then`: the row check throws on it as on a mutant, broken() tells them apart
    for (const id of ['MF-A1', 'MF-D1']) {
        const w = want(id);
        const r = call(variant(w.tool, [`#!/usr/bin/env bash\n# ${w.tool} `, `#!/usr/bin/env bash\nif then\n# ${w.tool} `]), id);
        t.diagnostic(`${id} planted: ${broken(r)}; ${reading(r)}`);
        assert.match(broken(r) ?? 'a run', /^broken build: .*syntax error/, show(r));
        assert.equal(r.starts.length, 0, show(r));
        for (const x of [w, { ...w, ...parseCell(TEETH[id].own) }]) assert.throws(() => check(x, r), assert.AssertionError);
    }
    // a file left behind
    const dir = mkdtempSync(join(rig().dir, 'plant-'));
    assert.deepEqual(leftovers([['cwd', dir]]), []);
    writeFileSync(join(dir, 'planted'), '');
    assert.deepEqual(leftovers([['cwd', dir]]), ['cwd/planted']);
    assert.deepEqual(leftovers([['driver dir', dir, 'planted']]), []);
    // the row check on canned reports: [what, report, 'PASS' / 'LOST1' or how the refusal starts, the cell if not CANNED's]
    const both = { ...CANNED, ...parseCell('0 SAME base=NONZERO ablated=NONZERO') };
    const nv = (leg, why) => `  NO-VERDICT -- ${leg}: ${why}`;
    const own = { ...CANNED, ...parseCell(TEETH['MF-A1'].own) };
    const old1 = 'a lost line, and an old-generation collection in the window of run 1';
    const diff = ['  DIFF -- ablation changed the window: base ZERO -> ablated NONZERO'];
    const cases = [
        ['the report the row wants', { lines: diff, verdict: 'DIFF', status: 1 }, 'PASS'],
        ['the same with a file left behind', { lines: diff, verdict: 'DIFF', status: 1, left: ['cwd/planted'] }, 'left behind: cwd/planted'],
        ['one line lost in the NONZERO leg', {}, 'LOST1'],
        ['the same, window text', { lines: [nv('ablated', `${LOSS.slice(0, -1)}, window 1, after the fence 0)`)] }, 'LOST1'],
        ['the same, a tie', { lines: [nv('ablated', `${LOSS.slice(0, -1)}, window match a tie)`)] }, 'LOST1'],
        ['(1) a second NO-VERDICT line', { base: '11,11', lines: [nv('base', LOSS), nv('ablated', LOSS)] }, '2 NO-VERDICT lines, want one', both],
        ['(1) exit 1', { status: 1 }, 'NO-VERDICT line(s):'],
        ['(1) a class line beside it', { lines: [nv('ablated', LOSS), ...diff] }, 'NO-VERDICT line(s):'],
        ['(2) two lines lost', { lines: [nv('ablated', 'trace lost 2 GC lines in run 2 (guard count 33, trace 31)')] }, 'a NO-VERDICT that is not one lost line:'],
        ['(2) counts that do not differ by one', { lines: [nv('ablated', 'trace lost 1 GC line in run 2 (guard count 33, trace 31)')] }, 'a NO-VERDICT that is not one lost line:'],
        ['(2) a line too many', { lines: [nv('ablated', '1 GC line in run 2 the guard did not count (guard count 31, trace 32)')] }, 'a NO-VERDICT that is not one lost line:'],
        ['(2) a collection of the old generation', { lines: [nv('ablated', 'old-generation GC in the window in run 2 (Mark-Compact)')] }, 'a NO-VERDICT that is not one lost line:'],
        ['(3) the losing leg reads ZERO', { ablated: '0,0' }, 'ablated reads ZERO (0,0), want NONZERO'],
        ['(3) one run of the losing leg reads ZERO', { ablated: '11,0' }, 'ablated reads MIXED (11,0), want NONZERO'],
        ['(3) the other leg reads NONZERO', { base: '1,1' }, 'base reads NONZERO (1,1), want ZERO'],
        ['(4) the loss is in the ZERO leg', { lines: [nv('base', LOSS)] }, 'the lost line is in the base leg, which must read ZERO'],
        ['(5) an old-generation collection in the base line', { old: { base: 1 } }, old1],
        ['(5) an old-generation collection in the ablated line', { old: { ablated: 1 } }, old1],
        ['(2) only a collection of the old generation, in run 1', { lines: [nv('ablated', 'old-generation GC in the window in run 1 (Mark-Compact)')], old: { ablated: 1 } }, 'a NO-VERDICT that is not one lost line:'],
        ['a mutant: an old-generation collection beside the lost line', { base: '11,11', lines: [nv('base', LOSS)], old: { ablated: 1 } }, old1, both],
        ['a mutant: a line lost in a leg that reads 0,0', { ablated: '0,0' }, 'the lost line is in the ablated leg, which must read ZERO', own],
        ['a mutant: two lines lost', { ablated: '0,0', lines: [nv('ablated', 'trace lost 2 GC lines in run 1 (guard count 33, trace 31)')] }, 'a NO-VERDICT that is not one lost line:', own],
        ['a mutant: no guard count', { ablated: '0,0', lines: [nv('ablated', 'no guard count in run 1')] }, 'a NO-VERDICT that is not one lost line:', own],
        ['a mutant: lines the guard did not count', { ablated: '0,0', lines: [nv('base', '11 GC lines in run 1 the guard did not count (guard count 20, trace 31)')] }, 'a NO-VERDICT that is not one lost line:', own],
    ];
    for (const [what, how, expected, w = CANNED] of cases) {
        let got;
        try { got = check(w, canned(how)); } catch (e) { if (!(e instanceof assert.AssertionError)) throw e; got = e.message.split('\n')[0]; }
        if (expected === 'PASS' || expected === 'LOST1') assert.equal(got, expected, what);
        else assert.ok(got.startsWith(expected), `${what}: ${got}`);
    }
    // the same through tooth(): a mutant that lost a line in a leg reading 0,0 has shown nothing
    assert.throws(() => tooth(t, 'MF-A1', canned({ ablated: '0,0' })), (e) => e instanceof assert.AssertionError && e.message.startsWith('the lost line is in the ablated leg, which must read ZERO\n'));
    // a second LOST1, and one of a mutant. They are canned: the count of the real rows is put back, and nothing goes to the log
    const real1 = lost;
    const quiet = { diagnostic() {} };
    const second = (id) => (e) => e instanceof assert.AssertionError && e.message.startsWith(`${id} is LOST1 number 2 of this file`);
    lost = 0;
    for (const got of ['PASS', 'LOST1']) note(quiet, 'canned', got, canned());   // a PASS does not count
    assert.throws(() => note(quiet, 'canned', 'LOST1', canned()), second('canned'));
    lost = 1;
    if (V24) assert.throws(() => tooth(quiet, 'MF-A3', canned({ base: '11,11' })), second('MF-A3 without FLAG'));   // on 22 both its legs must read ZERO
    lost = real1;
    // the HELD probe
    const two = ['--no-one', '--no-two'];
    const plain = listing('--one', '--two', '--turbo-escape');
    assert.equal(pickHeld(two, plain, listing('--one', '--two', '--no-turbo-escape')).flag, '--no-one');
    assert.equal(pickHeld(two, plain, listing('--no-one', '--two', '--no-turbo-escape')).flag, '--no-two');
    assert.equal(pickHeld(two, listing('--no-one', '--two', '--turbo-escape'), listing('--one', '--no-two', '--no-turbo-escape')).flag, null);
    for (const [a, b, re] of [
        [{ status: 0, out: '' }, plain, /^the plain --v8-options listing failed/], [{ ...plain, status: 1 }, plain, /^the plain --v8-options listing failed/],
        [plain, { status: 0, out: '' }, /^the second --v8-options listing failed/], [plain, { ...plain, status: null }, /^the second --v8-options listing failed/],
        [listing('--one', '--no-turbo-escape'), plain, /^the plain listing does not show turbo-escape as on/], [plain, plain, /^the second listing does not show turbo-escape as off/],
    ]) assert.throws(() => pickHeld(two, a, b), { message: re });
    // the budget, counted by the wrapper over the whole file
    const real = rig().real();
    const reads = real.filter((l) => l === '--version' || l.endsWith('--v8-options')).length;
    t.diagnostic(`node starts of this file: ${real.length} real (${reads} option reads, ${real.length - reads} driver runs), ${rig().starts().length} logged`);
    assert.ok(real.length <= MAX_STARTS, `${real.length} real node starts, at most ${MAX_STARTS}:\n${real.join('\n')}`);
});
