// test/import-audit-probes-merged.test.mjs -- ia-140 G3 B3 T5 (PLAN-G3-rows T5, A2-A5; SPEC C-ROWIDS, C-S5,
// C-REFUSELEG, C-PREMCAP, C-HELPERS): run-probes.sh lane 3 (10 rows) + lane 4 (31 rows) = 41 rows on the built root
// import-audit.sh through test/import-audit-rows.mjs (FROZEN, G3 B1).
//   lane 3: 8 data rows dir[...] (runRow) + bespoke pct%20dir-dirty (the %20 dir loads the real file: DIRTY) and
//           short-vs-long-AA (a short dir and a > 120-char dir read the same CLEAN baseline).
//   lane 4: 22 data merged rows (runRow; premise first, then the audit in its stdin / stdout mode) + 9 bespoke:
//           merged-premise-teeth (a private copy of the helper whose row table points C5-limit-worker-file at the
//           broken twin: the row fails on its premise and the root never runs), pty-unavailable-fails /
//           pty-not-in-effect-fails (C5-limit-worker-pty with no script binary / a fake script giving no terminal:
//           the row FAILS, never skips), R-attacks-* x4 (metaRow: judgeAttack on canned input), PC-cap-inner (the
//           premise child cap, 2 s, fires in both premise scripts) and PC-cap-outer (capSync group:true kills a hung
//           premise script: `premise __hang_self timed out after 3000 ms (killed by SIGKILL)`, no "(child cap)").
// Refusal legs (a major outside 24 / 26 / 27): every tool row asserts the exact refusal (iaLive inside toolRun); the
// pure rows run their own check. Every row first requires the root (a missing root is red, never a skip). IA_ROW=<id>
// runs exactly that row; the closing lanes test demands executed == declared (41) and 0 FAIL. Spawns: capSync only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, readdirSync, symlinkSync, chmodSync }
    from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { capSync } from './spawn-cap.mjs';
import { iaRefusal, IA_MAJOR, IA_MEASURED } from './ia-live.mjs';
import {
    FIX, FILES, IA_ROW, iaRowCheck, iaWant, lanesVerdict, declaredFor, runRow, toolRun, premiseRun, workDir,
    verifyOutput, readingHead, metaRow, rowsOf, PROBE_ROWS,
} from './import-audit-rows.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', 'import-audit.sh');
const FILE = FILES.merged;
const REFUSE = iaRefusal(IA_MAJOR) !== null;
iaRowCheck();   // an IA_ROW no row file declares throws here: the whole file is red

const RAN = [];
const FAILED = [];
function row(id, title, fn) {
    test(`[${id}] ${title}`, { skip: iaWant(id) ? false : `IA_ROW=${IA_ROW}` }, async () => {
        RAN.push(id);
        try {
            assert.ok(existsSync(ROOT), `root ${ROOT} is missing (no built import-audit.sh: every row is red)`);
            await fn();
        } catch (e) { FAILED.push(id); throw e; }
    });
}
const passRow = (id, o = {}) => {
    const r = runRow(ROOT, id, o);
    if (REFUSE) assert.equal(r.res, 'refused', `[${id}] refusal leg`);
    else assert.equal(r.res, 'pass', r.reading);
};
const flat = (s) => s.split('\n').join('|');
const bl = (out) => {
    const l = out.split('\n').find((x) => x.includes('baseline snapshot:'));
    return l ? l.trim() : '';
};
// PPID-1 leftovers of the PC rows: a node whose args name __hang_ or pc-hang.mjs
function ppid1Pc() {
    const r = capSync('ps', ['-Ao', 'ppid=,args='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }, 30000,
        'ps PPID-1 census');
    assert.equal(r.status, 0, `ps rc ${r.status}`);
    return r.stdout.split('\n').filter((l) => /^\s*1\s/.test(l) && (l.includes('__hang_') || l.includes('pc-hang.mjs')))
        .length;
}

// ---- lane 3 ------------------------------------------------------------------------------------------------------
for (const r of PROBE_ROWS.filter((x) => x.lane === 3 && x.kind === 'dir')) {
    row(r.id, `tricky dir ${JSON.stringify(r.arg)}: rc 0 CLEAN`, () => passRow(r.id));
}
row('pct%20dir-dirty', 'a module under pct%20dir is the real file: rc 1 DIRTY, G added __ia_added x1', () => {
    const w = workDir();
    try {
        const d = join(w.dir, 'tricky', 'pct%20dir');
        mkdirSync(d, { recursive: true });
        copyFileSync(join(FIX, 'add-global.mjs'), join(d, 'dirty.mjs'));
        const t = toolRun(ROOT, { args: [join(d, 'dirty.mjs')], work: w, what: '[pct%20dir-dirty]' });
        if (REFUSE) { assert.equal(t.refused, true); return; }
        assert.ok(verifyOutput(t.rc, 1, t.out, 'DIRTY', ['G added __ia_added x1']),
            `${readingHead(t.out)} rc=${t.rc}\nREADING [pct%20dir-dirty] ${flat(t.out)}`);
    } finally { w.done(); }
});
row('short-vs-long-AA', 'a short dir and a > 120-char dir: both rc 0 CLEAN, identical baseline line', () => {
    const w = workDir();
    try {
        const s = join(w.dir, 'c2', 's');
        const l = join(w.dir, 'c2', 'long_aaaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbbb',
            'ccccccccccccccccccccccccc', 'ddddddddddddddddddddddddd');
        assert.ok(l.length > 120, `long dir is ${l.length} chars`);
        for (const d of [s, l]) {
            mkdirSync(d, { recursive: true });
            copyFileSync(join(FIX, 'empty.mjs'), join(d, 'm.mjs'));
        }
        const ts = toolRun(ROOT, { args: [join(s, 'm.mjs')], work: w, what: '[short-vs-long-AA] short' });
        const tl = toolRun(ROOT, { args: [join(l, 'm.mjs')], work: w, what: '[short-vs-long-AA] long' });
        if (REFUSE) { assert.equal(ts.refused && tl.refused, true); return; }
        const why = `rc_s=${ts.rc} rc_l=${tl.rc} bl_s=[${bl(ts.out)}] bl_l=[${bl(tl.out)}]\nREADING [short-vs-long-AA] `
            + `--- short dir|${flat(ts.out)}|--- long dir|${flat(tl.out)}`;
        assert.ok(verifyOutput(ts.rc, 0, ts.out, 'CLEAN', ['']) && verifyOutput(tl.rc, 0, tl.out, 'CLEAN', [''])
            && bl(ts.out) !== '' && bl(ts.out) === bl(tl.out), why);
    } finally { w.done(); }
});

// ---- lane 4: data rows -------------------------------------------------------------------------------------------
for (const r of PROBE_ROWS.filter((x) => x.lane === 4 && x.kind === 'merged')) {
    row(r.id, `${r.file} mode ${r.arg} premise ${r.premise}: rc ${r.rc} ${r.verdict}`, () => passRow(r.id));
}

// ---- lane 4: runner teeth ----------------------------------------------------------------------------------------
// merged-premise-teeth: a private copy of the helper (+ spawn-cap.mjs, ia-live.mjs) whose fixtures dir links every
// entry of FIX except PROBE-ROWS.tsv, rewritten so C5-limit-worker-file reads ap:worker-handles.broken on
// assert/worker-handles.broken.mjs; the root is a marker script that must never run. Measured-major path forced
// (the helper skips premises on refusal legs by design).
row('merged-premise-teeth', 'a broken-twin limit row fails on its premise, before any audit', async () => {
    const w = workDir();
    try {
        const m = join(w.dir, 'mod');
        const fx = join(m, 'fixtures', 'import-audit');
        mkdirSync(fx, { recursive: true });
        for (const f of ['import-audit-rows.mjs', 'spawn-cap.mjs', 'ia-live.mjs']) {
            copyFileSync(join(HERE, f), join(m, f));
        }
        for (const n of readdirSync(FIX)) if (n !== 'PROBE-ROWS.tsv') symlinkSync(join(FIX, n), join(fx, n));
        const src = readFileSync(join(FIX, 'PROBE-ROWS.tsv'), 'latin1');
        const old = 'C5-limit-worker-file\t4\tmerged\tassert/worker-handles.mjs\t0\tCLEAN\tnull\tap:worker-handles';
        const neu = 'C5-limit-worker-file\t4\tmerged\tassert/worker-handles.broken.mjs\t0\tCLEAN\tnull\t'
            + 'ap:worker-handles.broken';
        assert.equal(src.split(old).length, 2, 'the C5-limit-worker-file row must match exactly once');
        writeFileSync(join(fx, 'PROBE-ROWS.tsv'), src.split(old).join(neu), 'latin1');
        const marker = join(w.dir, 'root-ran');
        const fake = join(w.dir, 'marker-root.sh');
        writeFileSync(fake, `#!/bin/bash\n: > '${marker}'\nexit 0\n`);
        chmodSync(fake, 0o755);
        const H = await import(`${pathToFileURL(join(m, 'import-audit-rows.mjs')).href}?premise-teeth`);
        assert.equal(H.rowsOf('C5-limit-worker-file')[0].premise, 'ap:worker-handles.broken');
        const r = H.runRow(fake, 'C5-limit-worker-file', { major: IA_MEASURED[1] });
        assert.equal(r.res, 'fail', `the broken-twin row did not fail: ${r.reading}`);
        assert.ok(r.reading.startsWith('premise ap:worker-handles.broken failed'), `reading: ${r.reading}`);
        assert.equal(existsSync(marker), false, 'the root ran after a failed premise');
        assert.equal(rowsOf('C5-limit-worker-file')[0].premise, 'ap:worker-handles', 'the live table moved');
    } finally { w.done(); }
});
row('pty-unavailable-fails', 'no script binary: C5-limit-worker-pty FAILS with `PTY unavailable`, never skips', () => {
    const bin = '/nonexistent/ia-no-script';
    const r = runRow(ROOT, 'C5-limit-worker-pty', { scriptBin: bin });
    if (REFUSE) { assert.equal(r.res, 'refused'); return; }
    assert.equal(r.res, 'fail', 'the pty row passed with no script binary');
    assert.ok(r.reading.includes(`PTY unavailable: no ${bin} on PATH`), `reading: ${r.reading}`);
});
row('pty-not-in-effect-fails', 'a fake script giving no terminal: C5-limit-worker-pty FAILS with `PTY not in effect`',
    () => {
        const w = workDir();
        try {
            const fake = join(w.dir, 'fake-script');
            writeFileSync(fake, ['#!/bin/bash',
                '# fake script(1): runs the command with NO terminal (BSD and util-linux argument forms)',
                'if [ "$1" = "-q" ] && [ "$2" = "/dev/null" ]; then shift 2; exec "$@"; fi',
                'if [ "$1" = "-qec" ]; then exec /bin/bash -c "$2"; fi', 'exit 64', ''].join('\n'));
            chmodSync(fake, 0o755);
            const r = runRow(ROOT, 'C5-limit-worker-pty', { scriptBin: fake });
            if (REFUSE) { assert.equal(r.res, 'refused'); return; }
            assert.equal(r.res, 'fail', 'the pty row passed with no terminal');
            assert.ok(r.reading.includes('PTY not in effect'), `reading: ${r.reading}`);
        } finally { w.done(); }
    });
for (const id of ['R-attacks-mismatch-exit', 'R-attacks-todo-red', 'R-attacks-xpass', 'R-attacks-bad-tag']) {
    row(id, 'judgeAttack teeth on canned lazy1 output (metaRow)', async () => {
        const m = await metaRow(id);
        assert.equal(m.pass, true, m.detail);
    });
}
row('PC-cap-inner', 'child cap 2 s fires in both premise scripts: rc 1, child-cap reason, 0 PPID-1 leftovers', () => {
    const before = ppid1Pc();
    const w = workDir();
    try {
        const hang = join(w.dir, 'pc-hang.mjs');
        copyFileSync(join(FIX, 'pc-hang.mjs'), hang);
        const o = { envArgs: ['IA_PREM_CHILD_CAP_S=2'], cap: 13000 };
        const c = premiseRun(join(FIX, 'check-premises.mjs'), ['__hang_child', hang], { ...o, what: 'premise cp' });
        const a = premiseRun(join(FIX, 'assert', 'premises.mjs'), ['__hang_child', hang], { ...o, what: 'premise ap' });
        assert.equal(c.rc, 1, `check-premises rc: ${flat(c.out)}`);
        assert.ok(c.out.includes('PREMISE FAIL [__hang_child]: premise timed out after 2s (child cap)'), flat(c.out));
        assert.equal(a.rc, 1, `premises.mjs rc: ${flat(a.out)}`);
        assert.ok(a.out.includes('PREMISE: [__hang_child] premise timed out after 2s (child cap)'), flat(a.out));
    } finally { w.done(); }
    assert.ok(ppid1Pc() <= before, 'PC-cap-inner left a PPID-1 hang node');
});
row('PC-cap-outer', 'capSync group:true kills a hung premise script: the C-PREMCAP text, no "(child cap)"', () => {
    const before = ppid1Pc();
    const cases = [['check-premises.mjs', ['__hang_self', join(FIX, 'empty.mjs')]],
        [join('assert', 'premises.mjs'), ['__hang_self']]];
    for (const [script, args] of cases) {
        let msg = '';
        try {
            premiseRun(join(FIX, script), args, { cap: 3000 });
        } catch (e) { msg = String(e.message); }
        assert.ok(msg.startsWith('premise __hang_self timed out after 3000 ms (killed by SIGKILL)'),
            `${script}: want the C-PREMCAP text, got [${flat(msg).slice(0, 240)}]`);
        assert.ok(!msg.includes('(child cap)'), `${script}: the child cap masked the outer cap`);
    }
    assert.ok(ppid1Pc() <= before, 'PC-cap-outer left a PPID-1 hang node');
});

// ---- lanes -------------------------------------------------------------------------------------------------------
test(`[lanes] ${FILE}: executed == declared (${declaredFor(FILE).length}), 0 FAIL`, () => {
    assert.equal(declaredFor(FILE).length, 41);
    const v = lanesVerdict(FILE, RAN, FAILED);
    assert.ok(v.ok, v.why);
});
