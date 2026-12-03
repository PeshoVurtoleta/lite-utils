// test/import-audit-probes-core.test.mjs -- the import-audit probe rows of lanes 0 and 2 (ia-140 G3 B2 T3; PLAN-G3
// T3, A2, A3, A5; SPEC C-ROWIDS, C-S5, C-REFUSELEG, C-HELPERS). 95 rows declared for FILES.core:
//   lane 0 (12)  the run-probes.sh control rows, run as H.metaRow (pure matcher checks, no spawn);
//   lane 2 (82)  68 data rows (37 probe + 31 exact kinds) through H.runRow against the
//                built root, and 14 bespoke rows ported from research/import-audit/probes/run-probes.sh (6 of them
//                inject one anchor into a private root copy; NB-runner-no-node is a helper self-row: the helper refuses
//                a non-absolute / non-executable node before any spawn);
//   port-new (1) real-node-fd1-writesync (G1 RISK FILLER): MODULE `fs.writeSync(1,'x')` reads CLEAN on the port root.
// The file starts with the anchor census (each of the 6 inject anchors matches exactly once in the built root) and
// ends with the lanes test (H.lanesVerdict: executed == declared, 0 FAIL; under IA_ROW exactly 1 row ran and passed).
// Ids are the research ids verbatim; a DUP_IDS id runs its lane-2 row here. Every row first asserts the built root
// exists (fail closed: no root -> every row is red, never skipped). Refusal legs (a major outside 24 / 26 / 27): every
// tool run goes through H.toolRun, whose G2 iaLive asserts the exact refusal; lane 0 and the self-row run as on any
// major. Every spawn goes through capSync (the helper's, or this file's `ps` read).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as H from './import-audit-rows.mjs';
import { iaRefusal, IA_MAJOR } from './ia-live.mjs';
import { capSync, noTimeout } from './spawn-cap.mjs';

H.iaRowCheck();
const PKG = dirname(dirname(fileURLToPath(import.meta.url)));
const ROOT = join(PKG, 'import-audit.sh');
const FILE = H.FILES.core;
const REFUSAL = iaRefusal(IA_MAJOR) !== null;
const fx = (p) => join(H.FIX, p);
const flat = (s) => s.split('\n').join('|');
const toolFail = (id, fields, out) => `${H.readingHead(out)} ${fields} out=${flat(out).slice(0, 200)}\n`
    + `READING [${id}] ${flat(out)}`;

// ---- the 6 inject anchors (run-probes.sh :20-24, :729, :748-752, :766; prototype text, single match in the root)
const LZ_GONE_NEW = 'const _getOwnPropDesc = Object.getOwnPropertyDescriptor; '
    + 'Object.defineProperty(globalThis, "Buffer", '
    + '{ value: Object.getOwnPropertyDescriptor(globalThis, "Buffer").get.call(globalThis), writable: true, '
    + 'configurable: true });';
const WTRAP_NEW = [
    'Object.defineProperty(globalThis, "__ia_walk_trap_g", { configurable: true, get() { throw new Error("walk ran a '
        + 'global getter"); } });',
    'const _iaTrapFn = () => 0;',
    'Object.defineProperty(_iaTrapFn, "prototype", { configurable: true, get() { throw new Error("walk ran a prototype '
        + 'getter"); } });',
    'Object.defineProperty(globalThis, "__ia_walk_trap_f", { configurable: true, writable: true, value: _iaTrapFn });',
    'let g0 = snapDesc(globalThis);',
].join('\n');
const ANCHORS = Object.freeze({
    'C2-trace-awk-dead': ['st == 1 && /Invalidating protector cell / {',
        'st == 1 && /Invalidating protector cellX / {'],
    'C6-walk-no-getter': ['let g0 = snapDesc(globalThis);', WTRAP_NEW],
    'C6-dead-walk': ['for (let wi = 0; wi < g0.keys.length; wi++) {', 'for (let wi = 0; wi < 0; wi++) {'],
    'ST-dead-statics': ['for (let si = 0; si < g0.keys.length; si++) {', 'for (let si = 0; si < 0; si++) {'],
    'LZ-entry-gone': ['const _getOwnPropDesc = Object.getOwnPropertyDescriptor;', LZ_GONE_NEW],
    'NB-g0-nonconverge': ['for (let pass = 0; pass < 4 && ',
        'for (let pass = 0; (globalThis["__ia_grow" + pass] = 1, pass < 4) && '],
});

// ---- row plumbing -------------------------------------------------------------------------------------------------
const ran = [];
const failed = [];
function rootGuard() {
    let ok = false;
    try { ok = statSync(ROOT).isFile(); } catch { ok = false; }
    assert.ok(ok, `built root missing: ${ROOT}`);
}
function row(id, what, body) {
    if (!H.iaWant(id)) return;
    test(`[${id}] ${what}`, async () => {
        ran.push(id);
        try {
            rootGuard();
            await body();
        } catch (e) {
            failed.push(id);
            throw e;
        }
    });
}
const run = (id, o) => H.toolRun(o.root || ROOT, { what: `[${id}]`, ...o });
function psRows() {
    const r = capSync('ps', ['-Ao', 'pid=,ppid=,args='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 1 << 24 }, 30000, 'ps -Ao pid=,ppid=,args=');
    noTimeout(r, 'ps -Ao pid=,ppid=,args=');
    assert.equal(r.status, 0, `ps rc ${r.status}: ${r.stderr}`);
    return String(r.stdout).split('\n').map((l) => l.trim()).filter((l) => l !== '').map((l) => l.split(/\s+/));
}
// run-probes.sh ppid1_mine: PPID-1 `cat`, watchdog `sleep 2`, the grandchild `/bin/sleep 6`
const ppid1Mine = () => psRows().filter((f) => f[1] === '1' && (f[2] === 'cat' || (f[2] === 'sleep' && f[3] === '2')
    || (f[2] === '/bin/sleep' && f[3] === '6'))).length;
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const SECRET = 'IA_SECRET_VALUE_MUST_NOT_LEAK';
function hitsIn(paths) {
    const hits = [];
    const walk = (p) => {
        let st;
        try { st = statSync(p); } catch { return; }
        if (st.isDirectory()) { for (const n of readdirSync(p)) walk(join(p, n)); return; }
        if (readFileSync(p, 'latin1').includes(SECRET)) hits.push(p);
    };
    for (const p of paths) walk(p);
    return hits;
}
// one inject row: a private root copy with one anchor replaced (exactly one match), run on empty.mjs
function injectRow(id, wantReason) {
    const w = H.workDir();
    try {
        const dst = join(w.dir, `inj-${id}.sh`);
        const [old, neu] = ANCHORS[id];
        const inj = H.inject(ROOT, dst, old, neu);
        assert.equal(inj.rc, 0, `[${id}] inject rc ${inj.rc}: ${inj.why}`);
        const t = run(id, { root: dst, args: [fx('empty.mjs')], work: w });
        if (t.refused) return;
        assert.ok(H.verifyOutput(t.rc, 2, t.out, 'NO-VERDICT', [wantReason]),
            toolFail(id, `inject_rc=${inj.rc} rc=${t.rc}`, t.out));
    } finally {
        w.done();
    }
}

// ---- lane 2 bespoke rows (run-probes.sh :642-849) ---------------------------------------------------------------
const BESPOKE = {
    'C5-env-write': ['key-only E record; the sentinel value in no stdout / stderr / report.txt / raw file', () => {
        const w = H.workDir();
        try {
            const outDir = join(w.dir, 'c5-envw');
            const t = run('C5-env-write', { args: ['--out', outDir, fx('env-write.mjs')], mode: 'null', work: w });
            if (t.refused) { assert.ok(!existsSync(outDir), `refusal leg wrote --out ${outDir}`); return; }
            let nRaw = 0;
            try { nRaw = readdirSync(join(outDir, 'raw')).length; } catch { nRaw = 0; }
            let rep = false;
            try { rep = statSync(join(outDir, 'report.txt')).size > 0; } catch { rep = false; }
            const ctlFile = join(w.dir, 'c5-envw-ctl.txt');
            writeFileSync(ctlFile, `x=${SECRET}\n`);
            const ctl = hitsIn([ctlFile]).length;
            const hits = [...(t.out.includes(SECRET) ? ['<stdout+stderr>'] : []), ...hitsIn([outDir])];
            const m = H.mergedMatch(t.rc, 1, t.out, 'DIRTY', ['E added __IA_ENV_ADDED x1']);
            assert.ok(m.ok && rep && nRaw >= 6 && ctl === 1 && hits.length === 0, toolFail('C5-env-write',
                `rc=${t.rc} match=[${m.why || 'ok'}] report=${rep ? 'yes' : 'no'} raw_files=${nRaw} grep_ctl=${ctl} `
                + `value_hits=[${hits.join(' ')}]`, t.out));
        } finally {
            w.done();
        }
    }],
    'A5-accessor-no-invoke': ['accessor global added: DIRTY G added __ia_trap_getter x1, getter never run', () => {
        const t = run('A5-accessor-no-invoke', { args: [fx('accessor-global-add.mjs')] });
        if (t.refused) return;
        assert.ok(H.verifyOutput(t.rc, 1, t.out, 'DIRTY', ['G added __ia_trap_getter x1']),
            toolFail('A5-accessor-no-invoke', `rc=${t.rc}`, t.out));
    }],
    // deviation from research: the root's stdout goes to a file where research used $(...); teeth kept, the root
    // always gives the driver /dev/null stdin.
    'B2-stdin-pipe-vs-null': ['attacks/stdin.mjs: stdin /dev/null and stdin a pipe both read CLEAN', () => {
        const a = run('B2-stdin-pipe-vs-null', { args: [fx('attacks/stdin.mjs')] });
        const b = run('B2-stdin-pipe-vs-null', { args: [fx('attacks/stdin.mjs')], mode: 'stdin-pipe' });
        if (a.refused && b.refused) return;
        const ok = H.verifyOutput(a.rc, 0, a.out, 'CLEAN', ['']) && H.verifyOutput(b.rc, 0, b.out, 'CLEAN', [''])
            && b.err === '';
        assert.ok(ok, toolFail('B2-stdin-pipe-vs-null', `rc_null=${a.rc} rc_pipe=${b.rc} err=[${b.err}]`,
            `--- stdin null\n${a.out}\n--- stdin pipe\n${b.out}`));
    }],
    'NB-watchdog-no-orphan': ['--runs 2 --timeout 37 on empty.mjs: CLEAN, 0 `sleep 37` left', () => {
        const t = run('NB-watchdog-no-orphan', { args: ['--runs', '2', '--timeout', '37', fx('empty.mjs')] });
        if (t.refused) return;
        const left = psRows().filter((f) => f[2] === 'sleep' && f[3] === '37').length;
        assert.ok(H.verifyOutput(t.rc, 0, t.out, 'CLEAN', ['']) && left === 0,
            toolFail('NB-watchdog-no-orphan', `rc=${t.rc} sleep_left=${left}`, t.out));
    }],
    'C1-detached-inherit': ['detached grandchild holding fd 1: NO-VERDICT in < 9 s, no PPID-1 cat / sleep left', () => {
        const before = ppid1Mine();
        const t0 = Date.now();
        const t = run('C1-detached-inherit', { args: ['--timeout', '2', '--runs', '2', fx('detached-inherit.mjs')] });
        const wall = Date.now() - t0;
        if (t.refused) return;
        pause(7000);
        const after = ppid1Mine();
        assert.ok(H.verifyOutput(t.rc, 2, t.out, 'NO-VERDICT', ['fd 1/3 held open by a descendant']) && wall < 9000
            && after <= before, toolFail('C1-detached-inherit',
            `rc=${t.rc} wall=${wall}ms ppid1_before=${before} after=${after}`, t.out));
    }],
    'C2-plive-canary-isolated': ['empty.mjs CLEAN; the canary P ArraySpeciesLookupChain never leaks', () => {
        const t = run('C2-plive-canary-isolated', { args: [fx('empty.mjs')] });
        if (t.refused) return;
        const leak = t.out.includes('ArraySpeciesLookupChain');
        assert.ok(H.verifyOutput(t.rc, 0, t.out, 'CLEAN', ['']) && !leak,
            toolFail('C2-plive-canary-isolated', `rc=${t.rc} leaked_canary=${leak ? 'yes' : 'no'}`, t.out));
    }],
    'C2-trace-awk-dead': ['injected dead TRACE_AWK protector regex -> NO-VERDICT through the canary', () =>
        injectRow('C2-trace-awk-dead', 'protector liveness canary failed (missing P ArraySpeciesLookupChain)')],
    'C6-walk-no-getter': ['injected getter traps before g0 -> CLEAN, 0 records (the walk runs no getter)', () => {
        const w = H.workDir();
        try {
            const dst = join(w.dir, 'inj-wtrap.sh');
            const [old, neu] = ANCHORS['C6-walk-no-getter'];
            const inj = H.inject(ROOT, dst, old, neu);
            assert.equal(inj.rc, 0, `[C6-walk-no-getter] inject rc ${inj.rc}: ${inj.why}`);
            const t = run('C6-walk-no-getter', { root: dst, args: [fx('empty.mjs')], work: w });
            if (t.refused) return;
            assert.ok(H.verifyOutput(t.rc, 0, t.out, 'CLEAN', ['']) && H.recsOf(t.out) === '',
                toolFail('C6-walk-no-getter', `inject_rc=${inj.rc} rc=${t.rc}`, t.out));
        } finally {
            w.done();
        }
    }],
    'C6-dead-walk': ['injected walk bound 0 -> NO-VERDICT through the protos floor', () =>
        injectRow('C6-dead-walk', 'empty or malformed baseline snapshot (b=1 g=')],
    'ST-dead-statics': ['injected statics walk bound 0 -> NO-VERDICT through the statics floor', () =>
        injectRow('ST-dead-statics', 'empty or malformed baseline snapshot')],
    'LZ-entry-gone': ['injected data Buffer before the LZ1 check -> driver exit 1, NO-VERDICT', () =>
        injectRow('LZ-entry-gone', 'driver exited 1')],
    'NB-g0-nonconverge': ['injected non-converging g0 -> driver exit 3, NO-VERDICT', () =>
        injectRow('NB-g0-nonconverge', 'driver exited 3')],
    'NB-runner-no-node': ['helper self-row: a non-absolute / non-executable node is refused before any spawn', () => {
        const sv = process.env.TMPDIR;
        // a late workDir() then throws ENOENT, not the exact TypeError, so a late refusal still fails the row
        process.env.TMPDIR = '/nonexistent_ia_nb_nn';
        try {
            const bad = [['node', 'node must be an absolute path: node'],
                [fx('empty.mjs'), `node not executable: ${fx('empty.mjs')}`], ['/', 'node not a file: /']];
            for (const [node, msg] of bad) {
                assert.throws(() => H.checkNode(node), { name: 'TypeError', message: msg });
                assert.throws(() => H.toolRun(ROOT, { node, args: [fx('empty.mjs')] }),
                    { name: 'TypeError', message: msg });
                assert.throws(() => H.premiseRun(fx('check-premises.mjs'), ['empty', fx('empty.mjs')], { node }),
                    { name: 'TypeError', message: msg });
            }
        } finally {
            if (sv === undefined) delete process.env.TMPDIR;
            else process.env.TMPDIR = sv;
        }
    }],
    'B8-alloc-reported-only': ['alloc-import.mjs: CLEAN with young GCs > 0 (REPORTED only)', () => {
        const t = run('B8-alloc-reported-only', { args: [fx('alloc-import.mjs')] });
        if (t.refused) return;
        const m = t.out.split('\n').map((l) => /.*young GCs during import per run: ([0-9,]*)/.exec(l)).find(Boolean);
        const vals = m ? m[1] : '';
        const r1 = vals.split(',')[0];
        assert.ok(H.verifyOutput(t.rc, 0, t.out, 'CLEAN', ['']) && /^[0-9]+$/.test(r1) && Number(r1) >= 1,
            toolFail('B8-alloc-reported-only', `rc=${t.rc} young_gc=${vals || 'none'}`, t.out));
    }],
};

// ---- the rows -----------------------------------------------------------------------------------------------------
test(`[anchor-census] ${FILE}: each of the 6 inject anchors matches exactly once in the built root`, () => {
    const src = readFileSync(ROOT, 'latin1');
    const n = Object.fromEntries(Object.entries(ANCHORS).map(([id, [old]]) => [id, src.split(old).length - 1]));
    assert.deepEqual(n, Object.fromEntries(Object.keys(ANCHORS).map((id) => [id, 1])));
    const table = H.PROBE_ROWS.filter((r) => r.lane === 2 && r.kind === 'bespoke').map((r) => r.id).sort();
    assert.deepEqual(Object.keys(BESPOKE).sort(), table);
    for (const id of Object.keys(ANCHORS)) assert.ok(table.includes(id), `anchor row ${id} not a lane-2 bespoke row`);
});

for (const r of H.PROBE_ROWS) {
    if (r.lane === 0) {
        row(r.id, 'lane 0 control (H.metaRow)', async () => {
            const m = await H.metaRow(r.id);
            assert.ok(m.pass, `[${r.id}] control accepted: ${m.detail}`);
        });
    } else if (r.lane === 2 && r.kind !== 'bespoke') {
        row(r.id, `${r.kind} ${r.file} ${r.arg ? `${r.arg} ` : ''}-> rc ${r.rc} ${r.verdict}`, () => {
            const res = H.runRow(ROOT, r.id, { lane: 2 });
            assert.ok(res.res === 'pass' || (res.res === 'refused' && REFUSAL), res.reading || `res=${res.res}`);
        });
    } else if (r.lane === 2) {
        const b = BESPOKE[r.id];
        row(r.id, b ? b[0] : 'bespoke row', () => {
            assert.ok(b, `[${r.id}] bespoke row has no implementation in ${FILE}`);
            return b[1]();
        });
    }
}

row('real-node-fd1-writesync', 'port-new FILLER: MODULE fs.writeSync(1, x) reads CLEAN, 0 records', () => {
    const w = H.workDir();
    try {
        const mod = join(w.dir, 'fd1-writesync.mjs');
        writeFileSync(mod, "import fs from 'node:fs';\nfs.writeSync(1, 'x');\n");
        const t = run('real-node-fd1-writesync', { args: [mod], work: w });
        if (t.refused) return;
        const m = H.mergedMatch(t.rc, 0, t.out, 'CLEAN');
        assert.ok(m.ok, toolFail('real-node-fd1-writesync', `rc=${t.rc} ${m.why}`, t.out));
    } finally {
        w.done();
    }
});

test(`[lanes] ${FILE}: executed == declared (${H.declaredFor(FILE).length}), 0 FAIL`, () => {
    const v = H.lanesVerdict(FILE, ran, failed);
    assert.ok(v.ok, v.why);
});
