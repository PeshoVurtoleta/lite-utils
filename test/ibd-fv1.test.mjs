// test/ibd-fv1.test.mjs -- fv1-132 B4: gate rows A1-A5 for the built root inlining-budget-diff.sh (LiteUtils 1.3.2,
// F-V1:
// newer V8 / non-eager Maglev prints an anonymous callee as an empty name column, and a V8 whose Maglev trace never
// prints non-small eager inlines made `--tiers maglev` read SAME with 0 lines on both sides).
// ORACLE: .handoff/fv1-132/PLAN.md ASSERTIONS A1-A5 + ADDENDA A1-A5 and the rulings Q-FV1-HOW (a) / PROBECONC (a).
// Every expected value below comes from those texts or from counting the canned bytes by hand; none is copied from
// a run.
//   * Fake node: answers --version / --v8-options / -p, logs every argv, answers an argv ending in `ibd-probe.mjs` with
//     probe.txt (a real probe cut, test/fixtures/inlining-budget-diff/fv1/probe-v2.<node>.txt) and otherwise cats its
//     last argument (the driver IS the canned trace of its side; a turbo argv cats the t.<name> copy).
//   * A1  anon: v27a non-eager bytes, `--fn Small` -> rc 2 "no trace of Small" (the old root: SAME rc 0); `--fn top`
//         control -> rc 0 SAME; the dec names the anon callee `(anon)` (SCOPE then selects no line for Small).
//   * A2  blind: fake V8 13.6 and V8 15.6 default bytes, 2 -> 1 pair, --tiers maglev --runs 2 -> rc 2, the blind text,
//         0 maglev driver spawns, 1 probe spawn (= old spawns - 4 + 1); notier (V8 12.4); control v26.8.2 -> rc 1 DIFF.
//   * A3  mutants of the root copy (anchor must match exactly once, else the row FAILS): "always ok", `==2` -> `>=1`,
//         "unit filter dropped"; each turns a named row from NO-VERDICT to "maglev probe ok".
//   * A4  live, opt-in (LITEUTILS_IBD_LIVE=1; Q-FV1-A4LIVE (a): a real comparison is never part of the default
//         npm test): this node (process.execPath, keyed on process.versions.v8) and the all-nodes lane over
//         .handoff/nodes.
//   * A2d default tiers (no --tiers), probe not ok (v24 blind / v22 notier probe bytes, v26 turbo bytes): rc 2, the
//         maglev NO-VERDICT line sits after the === turbo section, before VERDICT (fv1-132 qa, FILLER 299); mutant
//         "blindearly" (that text printed before the tier loop, nothing inside it) must turn the order check red;
//         mutant "maglev2" (a 2nd `=== maglev` line inside the loop, FILLER 301) must turn the count check red.
//   * A5  spawn deltas (fake v26, RUNS=2): turbo 0, maglev +1, default tiers +1 over the driver runs; TMPDIR unchanged
//         after 3 runs; no orphan of ours (PPID 1).
//   * A5t total spawns, every argv line (fv1-132 qa, FILLER 298; --no-bytecode, RUNS=2): 3 preflight (-p, --v8-options
//         x2) + 4 per tier + 1 probe when maglev is a tier -> turbo 7 / maglev 8 / default 12 (old roots: 7 / 7 / 11).
// History rows: run this file against a frozen older root copied in as inlining-budget-diff.sh; rows marked "[probe]"
// must be red there, rows marked "[pin]" are regression pins (green on every root).
// Spawn caps: capSync only. Every temp dir is under one private mkdtemp root, removed on exit.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdirSync, writeFileSync, readFileSync, chmodSync, rmSync, mkdtempSync, realpathSync } from 'node:fs';
import { readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOTSH = join(HERE, '..', 'inlining-budget-diff.sh');
const FV1 = join(HERE, 'fixtures', 'inlining-budget-diff', 'fv1');
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const CAP = 180000;

function cleanEnv(extra = {}) {
    const e = { ...process.env, ...extra };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_') || k.startsWith('BASH_FUNC_')) delete e[k];
    for (const k of ['EDITOR', 'VISUAL', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'BASH_ENV',
        'ENV', 'CDPATH', 'SHELLOPTS', 'BASHOPTS', 'POSIXLY_CORRECT', 'OUTDIR']) delete e[k];
    e.NODE_V8_COVERAGE = undefined;   // not a delete: node's child_process re-inserts a missing NODE_V8_COVERAGE key
    delete e.NODE;                    // npm exports NODE and the root defaults --node to it
    return e;
}
const ENV = cleanEnv();

const PRIV = skip ? null : realpathSync(mkdtempSync(join(tmpdir(), 'ibdfv1-')));
if (PRIV) after(() => rmSync(PRIV, { recursive: true, force: true }));
let nB = 0;
function putBuild(name, text) {
    const p = join(PRIV, `${++nB}-${name}.sh`);
    writeFileSync(p, text, 'latin1'); chmodSync(p, 0o755);
    return { name, path: p };
}
const ROOT_TEXT = skip ? '' : readFileSync(ROOTSH, 'latin1');
const ROOT_B = skip ? null : putBuild('root', ROOT_TEXT);
// the count check runs inside the row (an old root has no such anchor: the row must FAIL there, not crash the file)
function variant(name, from, to) {
    const n = ROOT_TEXT.split(from).length - 1;
    assert.equal(n, 1, `variant ${name}: anchor ${JSON.stringify(from)} matched ${n} times (want 1)`);
    return putBuild(name, ROOT_TEXT.replace(from, () => to));
}

const fix = (n) => readFileSync(join(FV1, n), 'latin1');
const V8TABLE = [
    '  --turbofan (enable TurboFan)', '        type: bool  default: --turbofan',
    '  --maglev-non-eager-inlining (non-eager inlining)', '        type: bool  default: --no-maglev-non-eager-inlining',
    '  --max-inlined-bytecode-size (maximum size of bytecode for a single inlining)',
    '        type: int  default: --max-inlined-bytecode-size=460',
    '  --max-maglev-inlined-bytecode-size (maximum size of bytecode for a single Maglev inlining)',
    '        type: int  default: --max-maglev-inlined-bytecode-size=100',
    '  --max-inlined-bytecode-size-small (maximum size of bytecode considered for small function inlining)',
    '        type: int  default: --max-inlined-bytecode-size-small=30',
    '  --reserve-inline-budget-scale-factor (scale factor of bytecode size used to calculate the inlining budget)',
    '        type: float  default: --reserve-inline-budget-scale-factor=1.2',
].join('\n');
const fakeNode = (ver) => `#!/bin/sh
h=$(dirname "$0")
printf '%s\\n' "$*" >>"$h/argv"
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
case " $* " in *" --trace-turbo-inlining "*) [ -f "$h/t.$last" ] && { cat "$h/t.$last"; exit 0; } ;; esac
cat "$last"
`;
// real node identities (PROVENANCE.txt) -> fake -p answer
const VER = {
    v22: 'v22.23.5 (V8 12.4.254.21-node.57)', v24: 'v24.22.3 (V8 13.6.233.17-node.63)',
    v26: 'v26.8.2 (V8 14.6.202.34-node.28)', v27a: 'v27.0.0-alpha.0.1.0 (V8 15.6.75.50-node.11)',
};
// canned bytes per node label: the probe, and the 2 -> 1 pair (before: med at 2 sites; after: 1 site), maglev argv
const CUT = {
    v22: { ver: VER.v22, probe: 'probe-v2.v22.23.5.txt', b: 'pair-before.v22.23.5.txt', a: 'pair-after.v22.23.5.txt' },
    v24: { ver: VER.v24, probe: 'probe-v2.v24.22.3.txt', b: 'pair-before.v24.22.3.txt', a: 'pair-after.v24.22.3.txt' },
    v26: { ver: VER.v26, probe: 'probe-v2.v26.8.2.txt', b: 'pair-before.v26.8.2.txt', a: 'pair-after.v26.8.2.txt',
        tb: 'pair-before-turbo.v26.8.2.txt', ta: 'pair-after-turbo.v26.8.2.txt' },
    v27a: { ver: VER.v27a, probe: 'probe-v2.v27a.txt', b: 'pair-before.v27a.txt', a: 'pair-after.v27a.txt' },
    v27ane: { ver: VER.v27a, probe: 'probe-v2.v27a.ne.txt', b: 'probe_anon.v27a.ne.txt', a: 'probe_anon.v27a.ne.txt' },
};

// one run: opts { cut, probeText?, args (tool args after --node), env? } -> { rc, out, argv[], dir, outDir }
let nR = 0;
function run(build, o) {
    const c = CUT[o.cut];
    const dir = mkdtempSync(join(PRIV, `r${++nR}-`));
    const tmp = join(dir, 'tmp'); mkdirSync(tmp);
    const node = join(dir, 'node'); writeFileSync(node, fakeNode(c.ver)); chmodSync(node, 0o755);
    writeFileSync(join(dir, 'probe.txt'), o.probeText ?? fix(c.probe), 'latin1');
    writeFileSync(join(dir, 'b.trace'), fix(c.b), 'latin1'); writeFileSync(join(dir, 'a.trace'), fix(c.a), 'latin1');
    if (c.tb) {
        writeFileSync(join(dir, 't.b.trace'), fix(c.tb), 'latin1');
        writeFileSync(join(dir, 't.a.trace'), fix(c.ta), 'latin1');
    }
    const outDir = join(dir, 'out');
    const args = [build.path, '--node', node, '--no-bytecode', '--runs', String(o.runs ?? 2), ...o.args,
        '--out', outDir,
        'b.trace', 'a.trace'];
    const r = capSync('bash', args, { cwd: dir, env: { ...ENV, TMPDIR: tmp }, encoding: 'utf8', killSignal: 'SIGKILL',
        maxBuffer: 1 << 26 }, CAP, `${build.name} ${o.cut} ${o.args.join(' ')}`);
    const out = (r.stdout || '') + (r.stderr || '');
    let argv = [];
    try { argv = readFileSync(join(dir, 'argv'), 'utf8').split('\n').filter(Boolean); } catch { /* no spawn logged */ }
    return { rc: r.status, out, argv, dir, tmp, outDir, verdicts: out.split('\n').filter((l) => /^VERDICT /.test(l)) };
}
const isProbe = (l) => /ibd-probe\.mjs$/.test(l);
const nProbe = (a) => a.filter(isProbe).length;
const nMagDrv = (a) => a.filter((l) => l.includes('--trace-maglev-inlining') && !isProbe(l)).length;
const nTurDrv = (a) => a.filter((l) => l.includes('--trace-turbo-inlining')).length;
const BLIND = 'this V8\'s Maglev trace does not print non-small eager inlines (probe: 0 of 2 lines); use --tiers turbo';
const NOTIER = 'the Maglev probe did not tier up, so the trace has no inlining decisions at all';
const OKLINE = '  maglev probe ok: this V8\'s Maglev trace printed 2 of 2 inlines';
const MAG = ['--tiers', 'maglev', '--fn', 'host'];

// ---- A1: anonymous callee ----
const NE = '--v8-flags=--maglev-non-eager-inlining';
test('A1 anon [red on d7386f35]: v27a non-eager bytes, --fn Small -> rc 2 "no trace of Small", never SAME',
    { skip }, () => {
    const o = run(ROOT_B, { cut: 'v27ane', args: ['--tiers', 'maglev', '--fn', 'Small', NE] });
    assert.equal(o.rc, 2, o.out);
    assert.match(o.out, /Small: NO-VERDICT -- no trace of Small/, o.out);
    assert.ok(!o.verdicts.includes('VERDICT SAME'), o.out);
});
test('A1 anon [red on d7386f35]: the dec names the anonymous callee (anon), no dec row names Small (SCOPE: 0 lines)',
    { skip }, () => {
    const o = run(ROOT_B, { cut: 'v27ane', args: ['--tiers', 'maglev', '--fn', 'Small', NE] });
    const dec = readFileSync(join(o.outDir, 'dec', 'maglev.before.1.tsv'), 'latin1').split('\n');
    assert.ok(dec.some((l) => /\tINLINE\S* \(anon\) /.test(l)), 'no INLINE (anon) row in the dec:\n' + dec.join('\n'));
    assert.ok(dec.some((l) => /\tSKIP\S* \(anon\) /.test(l)), 'no SKIP (anon) row in the dec');
    assert.ok(!dec.some((l) => /^\S+\t\S+ Small /.test(l)), 'a dec row names Small as the callee');
});
test('A1 anon control [pin]: --fn top on the same bytes -> rc 0 VERDICT SAME', { skip }, () => {
    const o = run(ROOT_B, { cut: 'v27ane', args: ['--tiers', 'maglev', '--fn', 'top', NE] });
    assert.equal(o.rc, 0, o.out); assert.deepEqual(o.verdicts, ['VERDICT SAME'], o.out);
});

// ---- A2: blind / notier ----
for (const [cut, label] of [['v24', 'V8 13.6'], ['v27a', 'V8 15.6 default flags']]) {
    test(`A2 blind [probe]: fake ${label}, 2 -> 1 pair, maglev --runs 2 -> rc 2, blind text, 0 maglev drivers, 1 probe`,
        { skip }, () => {
        const o = run(ROOT_B, { cut, args: MAG });
        assert.equal(o.rc, 2, o.out); assert.deepEqual(o.verdicts, ['VERDICT NO-VERDICT'], o.out);
        assert.ok(o.out.includes('=== maglev: NO-VERDICT -- ' + BLIND), o.out);
        assert.equal(nMagDrv(o.argv), 0, 'maglev driver spawns\n' + o.argv.join('\n'));
        assert.equal(nProbe(o.argv), 1, 'probe spawns (old runs 4 maglev drivers, no probe: old - 4 + 1)');
    });
}
test('A2 notier [probe]: fake V8 12.4 (no Maglev unit) -> rc 2, "did not tier up", 0 maglev drivers',
    { skip }, () => {
    const o = run(ROOT_B, { cut: 'v22', args: MAG });
    assert.equal(o.rc, 2, o.out);
    assert.ok(o.out.includes('=== maglev: NO-VERDICT -- ' + NOTIER
        + ' (node <= 22 does not run Maglev by default: use --tiers turbo)'), o.out);
    assert.equal(nMagDrv(o.argv), 0); assert.equal(nProbe(o.argv), 1);
});
test('A2 control [pin]: v26.8.2 bytes (probe ok), 2 -> 1 pair -> rc 1 DIFF, every differing line names med',
    { skip }, () => {
    const o = run(ROOT_B, { cut: 'v26', args: MAG });
    assert.equal(o.rc, 1, o.out); assert.deepEqual(o.verdicts, ['VERDICT DIFF'], o.out);
    const d = o.out.split('\n').filter((l) => /^ +before=\d+ after=\d+ /.test(l));
    assert.ok(d.length >= 1, o.out);
    for (const l of d) assert.ok(l.includes('SharedFunctionInfo med>'), l);
});
test('A2 control [probe]: v26.8.2 probe ok -> the first line under === maglev is the probe-ok line', { skip }, () => {
    const o = run(ROOT_B, { cut: 'v26', args: MAG });
    const L = o.out.split('\n'); const i = L.indexOf('=== maglev');
    assert.ok(i >= 0, o.out);
    assert.ok(L[i + 1].startsWith(OKLINE), o.out);
    for (const w of ['NO-VERDICT', 'SAME', 'DIFF', '0/0)', 'null control']) assert.ok(!L[i + 1].includes(w), L[i + 1]);
});

// ---- A3: mutants of the probe classifier ----
const v26probe = fix('probe-v2.v26.8.2.txt').split('\n');
const CALLEE = /^== Inlining 0x[0-9a-f]+ <SharedFunctionInfo ibdProbeCallee>$/;
const calleeAt = v26probe.map((l, i) => (CALLEE.test(l) ? i : -1)).filter((i) => i >= 0);
const osrDone = v26probe.findIndex((l) => /\(target MAGLEV\) OSR - took/.test(l));
// synthetic probes cut from the real v26.8.2 bytes by stated line edits (its host unit holds exactly 2 callee lines)
const SYN = {
    one: v26probe.filter((l, i) => i !== calleeAt[1]).join('\n'),                          // 1 inline line -> blind:1
    // 3 inline lines: the second callee line twice
    three: [...v26probe.slice(0, calleeAt[1] + 1), v26probe[calleeAt[1]],
        ...v26probe.slice(calleeAt[1] + 1)].join('\n'),
    // both callee lines only in the OSR unit
    osr: v26probe.filter((l, i) => i !== calleeAt[0] && i !== calleeAt[1])
        .flatMap((l, i, a) => (a.indexOf(l) === i && /\(target MAGLEV\) OSR - took/.test(l)
            ? [v26probe[calleeAt[0]], v26probe[calleeAt[1]], l] : [l])).join('\n'),
};
test('A3 synthetic probes (real v26.8.2 bytes edited): 1 line, 3 lines, OSR-only -> blind, never ok', { skip }, () => {
    assert.equal(calleeAt.length, 2, 'the v26 probe fixture holds 2 callee lines');
    assert.ok(osrDone > 0);
    for (const [k, n] of [['one', 1], ['three', 3], ['osr', 0]]) {
        const o = run(ROOT_B, { cut: 'v26', args: MAG, probeText: SYN[k] });
        assert.equal(o.rc, 2, `${k}\n${o.out}`);
        assert.ok(o.out.includes(`(probe: ${n} of 2 lines); use --tiers turbo`), `${k}\n${o.out}`);
        assert.equal(nMagDrv(o.argv), 0, k);
    }
});
const MUT = [
    ['always ok', 'END { print (!d ? "notier" : (n == 2 ? "ok" : "blind:" (n + 0))) }', 'END { print "ok" }',
        ['v24-probe', 'one', 'osr']],
    ['==2 -> >=1', '(n == 2 ? "ok"', '(n >= 1 ? "ok"', ['one']],
    ['unit filter dropped', '$1 == "ibdProbeHost@ML" {\n', '{\n', ['osr']],
];
const ROWS = {
    'v24-probe': () => ({ cut: 'v24', args: MAG }),
    one: () => ({ cut: 'v26', args: MAG, probeText: SYN.one }),
    osr: () => ({ cut: 'v26', args: MAG, probeText: SYN.osr }),
};
for (const [name, from, to, rows] of MUT) {
    test(`A3 mutant "${name}": anchor once in the root; it turns ${rows.join(' + ')} to "maglev probe ok"`,
        { skip }, () => {
        const m = variant(name, from, to);
        for (const r of rows) {
            const base = run(ROOT_B, ROWS[r]());
            assert.ok(base.out.includes('NO-VERDICT'), `${r}: the unmutated root is not NO-VERDICT\n${base.out}`);
            assert.ok(!base.out.includes(OKLINE), r);
            const o = run(m, ROWS[r]());
            assert.ok(o.out.includes(OKLINE), `mutant ${name} left row ${r} NO-VERDICT:\n${o.out}`);
        }
    });
}

// ---- A4: live node (opt-in, LITEUTILS_IBD_LIVE=1; Q-FV1-A4LIVE (a)) ----
const V8V = process.versions.v8;
// text of .handoff/fv1-132/pair/{before,after}.mjs, embedded so CI has it (the callee is `med`, the host `host`)
const MED = 'function med(a, b) {\n  let s = (a * 3 + b) | 0;\n  s = (s ^ (s >>> 3)) | 0;\n'
    + '  s = (s + a * 7 - b * 5) | 0;\n  s = (s ^ (s << 2)) | 0;\n  s = (s + (a & 15) * (b | 1)) | 0;\n'
    + '  return (s + 11) | 0;\n}\n';
const TAIL = 'let acc = 0;\nfor (let i = 0; i < 150000; i++) acc = (acc + host(i)) | 0;\nconsole.log(acc);\n';
const HOST = 'function host(x) {\n  const y = (x ^ 5) | 0;\n  const z = (y * 3 + x) | 0;\n  return ';
const PAIR_B = MED + HOST + '(med(x, 1) + med(z, 2)) | 0;\n}\n' + TAIL;
// after: one call site (pair/after.mjs: the second call replaced by inline arithmetic, host still >= 30 bytecode bytes)
const PAIR_A = MED + HOST + '(med(x, 1) + ((z + 2) | 0)) | 0;\n}\n' + TAIL;
function liveRun(build, nodePath = process.execPath) {
    const dir = realpathSync(mkdtempSync(join(PRIV, 'live-')));
    const tmp = join(dir, 'tmp'); mkdirSync(tmp);
    writeFileSync(join(dir, 'b.mjs'), PAIR_B); writeFileSync(join(dir, 'a.mjs'), PAIR_A);
    const args = [build.path, '--node', nodePath, '--no-bytecode', '--runs', '2', ...MAG,
        '--out', join(dir, 'out'), 'b.mjs', 'a.mjs'];
    const r = capSync('bash', args, { cwd: dir, env: { ...ENV, TMPDIR: tmp }, encoding: 'utf8', killSignal: 'SIGKILL',
        maxBuffer: 1 << 26 }, CAP, `${build.name} A4 live ${nodePath}`);
    const out = (r.stdout || '') + (r.stderr || '');
    return { rc: r.status, out, verdicts: out.split('\n').filter((l) => /^VERDICT /.test(l)) };
}
// the expectation per V8 (PLAN A4): 14.6 -> DIFF naming med; 13.6.* / 15.6.* -> blind rc 2; 12.* -> notier rc 2;
// any other V8 -> never SAME
function checkLive(v8, o) {
    assert.ok(!o.verdicts.includes('VERDICT SAME'), `V8 ${v8}: SAME on a 2 -> 1 pair\n${o.out}`);
    if (/^14\.6\./.test(v8)) {
        assert.equal(o.rc, 1, o.out); assert.deepEqual(o.verdicts, ['VERDICT DIFF'], o.out);
        const d = o.out.split('\n').filter((l) => /^ +before=\d+ after=\d+ /.test(l));
        assert.ok(d.length >= 1, o.out);
        for (const l of d) assert.ok(l.includes('SharedFunctionInfo med>'), l);   // the callee of the pair is `med`
    } else if (/^(13\.6|15\.6)\./.test(v8)) {
        assert.equal(o.rc, 2, o.out); assert.ok(o.out.includes(BLIND), o.out);
    } else if (/^12\./.test(v8)) {
        assert.equal(o.rc, 2, o.out); assert.ok(o.out.includes(NOTIER), o.out);
    } else {
        assert.notEqual(o.rc, 0, `V8 ${v8}\n${o.out}`);
    }
}
// this node: red on a root without the probe only where V8 != 14.6 (on 14.6 it is a pin: the old roots read DIFF too)
const LIVE_SKIP = skip
    || (process.env.LITEUTILS_IBD_LIVE !== '1' ? 'real node runs are opt-in (LITEUTILS_IBD_LIVE=1)' : false);
test(`A4 live [pin on V8 14.6, probe elsewhere]: this node (V8 ${V8V})`, { skip: LIVE_SKIP }, () => {
    checkLive(V8V, liveRun(ROOT_B));
});
// opt-in all-nodes lane: every node under .handoff/nodes/<ver>/x/*/bin/node (a private copy has no .handoff/: set
// IBD_FV1_NODES_DIR), same expectations keyed on each node's V8; red on d7386f35 / 6054a131 (13.6 / 15.6 / 12.4 nodes)
const NODES_DIR = process.env.IBD_FV1_NODES_DIR || join(HERE, '..', '.handoff', 'nodes');
const LIVE = process.env.LITEUTILS_IBD_LIVE === '1';
test('A4 live all nodes [probe]: every node of the nodes dir (opt-in, LITEUTILS_IBD_LIVE=1)',
    { skip: skip || (!LIVE ? 'real node runs are opt-in (LITEUTILS_IBD_LIVE=1)' : false) }, () => {
    const found = [];
    for (const v of readdirSync(NODES_DIR)) {
        const x = join(NODES_DIR, v, 'x');
        let ds; try { ds = readdirSync(x); } catch { continue; }
        for (const d of ds) found.push(join(x, d, 'bin', 'node'));
    }
    assert.ok(found.length >= 4, `want >= 4 nodes under ${NODES_DIR}, found ${found.length}`);
    const seen = new Set();
    for (const n of found) {
        const q = capSync(n, ['-p', 'process.versions.v8'], { encoding: 'utf8', env: ENV }, 30000, `${n} -p`);
        assert.equal(q.status, 0, n);   // fv1-132 qa (FILLER 297): a node whose -p fails never reaches "any other V8"
        const v8 = q.stdout.trim();
        assert.match(v8, /^\d+\.\d+\./, n);
        seen.add(v8.split('.')[0]);
        checkLive(v8, liveRun(ROOT_B, n));
    }
    for (const m of ['12', '13', '14', '15']) assert.ok(seen.has(m), `no node of V8 ${m}.x was run`);
});

// ---- A5: spawn deltas, TMPDIR retention, orphans ----
const DELTA = [
    ['turbo', ['--tiers', 'turbo', '--fn', 'host'], { t: 4, m: 0, p: 0 }],
    ['maglev', ['--tiers', 'maglev', '--fn', 'host'], { t: 0, m: 4, p: 1 }],
    ['default tiers', ['--fn', 'host'], { t: 4, m: 4, p: 1 }],
];
for (const [label, args, w] of DELTA) {
    // 2 sides x RUNS=2 per tier is the driver count; the probe adds exactly 1 spawn, only when maglev is a tier
    test(`A5 spawns [${w.p ? 'probe' : 'pin'}]: fake v26, RUNS=2, ${label}: ${w.t}t + ${w.m}m + ${w.p}p`,
        { skip }, () => {
        const o = run(ROOT_B, { cut: 'v26', args });
        assert.equal(nTurDrv(o.argv), w.t, o.argv.join('\n'));
        assert.equal(nMagDrv(o.argv), w.m, o.argv.join('\n'));
        assert.equal(nProbe(o.argv), w.p, o.argv.join('\n'));
    });
}
// A5t (FILLER 298): the TOTAL argv lines, so a spawn of any other kind (a second -p, a stray --v8-options) is counted.
// From the source text: -p (NODE_V), --v8-options (v8fl_read), --v8-options (LIMITS); --no-bytecode drops the 2
// --print-bytecode runs; 2 sides x RUNS=2 drivers per tier; 1 probe iff maglev is a tier. Old roots: no probe.
test('A5t total spawns [probe]: fake v26, RUNS=2: turbo 7, maglev 8, default tiers 12 argv lines (3 preflight)',
    { skip }, () => {
    for (const [label, args, total] of [['turbo', DELTA[0][1], 7], ['maglev', DELTA[1][1], 8],
        ['default tiers', DELTA[2][1], 12]]) {
        const o = run(ROOT_B, { cut: 'v26', args });
        const pre = o.argv.filter((l) => !l.includes('--trace-turbo-inlining')
            && !l.includes('--trace-maglev-inlining'));
        assert.deepEqual(pre, ['-p process.version + " (V8 " + process.versions.v8 + ")"', '--v8-options',
            '--v8-options'],
            `${label}: the preflight spawns\n${o.argv.join('\n')}`);
        assert.equal(o.argv.length, total, `${label}: total spawns\n${o.argv.join('\n')}`);
    }
});

// ---- A2d (FILLER 299): default tiers, probe not ok -> the NO-VERDICT text is printed INSIDE the maglev section ----
const BLIND_LINE = '=== maglev: NO-VERDICT -- ' + BLIND;
const NOTIER_LINE = '=== maglev: NO-VERDICT -- ' + NOTIER
    + ' (node <= 22 does not run Maglev by default: use --tiers turbo)';
const A2D = [['v24 blind', 'probe-v2.v24.22.3.txt', BLIND_LINE], ['v22 notier', 'probe-v2.v22.23.5.txt', NOTIER_LINE]];
// the tier loop runs turbo then maglev (default TIERS turbo,maglev): === turbo ... then the maglev line, then VERDICT
function checkA2d(o, want) {
    const L = o.out.split('\n');
    const t = L.findIndex((l) => l.startsWith('=== turbo'));
    const m = L.indexOf(want);
    const v = L.findIndex((l) => /^VERDICT /.test(l));
    assert.ok(t >= 0 && m >= 0 && v >= 0, `=== turbo ${t}, maglev line ${m}, VERDICT ${v}\n${o.out}`);
    assert.ok(t < m && m < v, `order: === turbo ${t} < maglev line ${m} < VERDICT ${v}\n${o.out}`);
    const nm = L.filter((l) => l.startsWith('=== maglev')).length;
    assert.equal(nm, 1, `count: ${nm} lines start with === maglev (want 1)\n${o.out}`);
}
for (const [label, probe, want] of A2D) {
    test(`A2d default tiers [probe]: ${label} probe + v26 turbo bytes -> rc 2, maglev NO-VERDICT after === turbo`,
        { skip }, () => {
        const o = run(ROOT_B, { cut: 'v26', args: ['--fn', 'host'], probeText: fix(probe) });
        assert.equal(o.rc, 2, o.out); assert.deepEqual(o.verdicts, ['VERDICT NO-VERDICT'], o.out);
        checkA2d(o, want);
        assert.equal(nTurDrv(o.argv), 4, o.argv.join('\n')); assert.equal(nMagDrv(o.argv), 0, o.argv.join('\n'));
        assert.equal(nProbe(o.argv), 1, o.argv.join('\n'));
    });
}
// mutant "blindearly" (G2 review nit): the not-ok text printed before the tier loop, the maglev tier skipped silently
const LOOP_HEAD = ['VERDICT=SAME', 'for tier in "${TIER_LIST[@]}"; do'];
const NOTOK_BODY = [
    '    if [[ $PROBE_CLASS == notier ]]; then',
    '      x="the Maglev probe did not tier up, so the trace has no inlining decisions at all"',
    '      say "=== maglev: NO-VERDICT -- $x (node <= 22 does not run Maglev by default: use --tiers turbo)"',
    '    else',
    '      x="this V8\'s Maglev trace does not print non-small eager inlines (probe: '
        + '${PROBE_CLASS#blind:} of 2 lines)"',
    '      say "=== maglev: NO-VERDICT -- $x; use --tiers turbo"',
    '    fi'];
const EARLY_FROM = [...LOOP_HEAD,
    '  # a maglev tier whose probe is not ok runs no driver (the probe text prints here, so a tier that dies first '
        + 'leaves one',
    '  # VERDICT line)',
    '  if [[ $tier == maglev && $PROBE_CLASS != ok ]]; then', ...NOTOK_BODY,
    '    VERDICT=NO-VERDICT; say ""; continue', '  fi', ''].join('\n');
const EARLY_TO = ['VERDICT=SAME', 'if [[ -n $PROBE_CLASS && $PROBE_CLASS != ok ]]; then', ...NOTOK_BODY,
    '    VERDICT=NO-VERDICT; say ""', 'fi', LOOP_HEAD[1],
    '  if [[ $tier == maglev && $PROBE_CLASS != ok ]]; then continue; fi', ''].join('\n');
test('A2d mutant "blindearly": anchor once in the root; the text moves before === turbo and the order check goes red',
    { skip }, () => {
    const m = variant('blindearly', EARLY_FROM, EARLY_TO);
    for (const [label, probe, want] of A2D) {
        const o = run(m, { cut: 'v26', args: ['--fn', 'host'], probeText: fix(probe) });
        assert.ok(o.out.split('\n').includes(want), `${label}: the mutant prints no maglev line\n${o.out}`);
        assert.throws(() => checkA2d(o, want), { name: 'AssertionError', message: /^order: / },
            `${label}: blindearly survived\n${o.out}`);
    }
});
// mutant "maglev2" (FILLER 301, REVIEW-QA-R1 reviewer mutant R3): a 2nd `=== maglev` line printed inside the tier
// loop, after the not-ok text: the order check still holds, the one-line count check goes red
const TWO_FROM = ['    VERDICT=NO-VERDICT; say ""; continue', '  fi',
    '  for k in $(seq 1 "$RUNS"); do   # interleaved, so slow drift on the host hits both sides alike', ''].join('\n');
const TWO_TO = TWO_FROM.replace('    VERDICT=NO-VERDICT;',
    () => '    say "=== maglev (mutant R3)"; VERDICT=NO-VERDICT;');
test('A2d mutant "maglev2": anchor once in the root; a 2nd === maglev line in the loop and the count check goes red',
    { skip }, () => {
    const m = variant('maglev2', TWO_FROM, TWO_TO);
    for (const [label, probe, want] of A2D) {
        const o = run(m, { cut: 'v26', args: ['--fn', 'host'], probeText: fix(probe) });
        const L = o.out.split('\n');
        assert.ok(L.includes(want) && L.includes('=== maglev (mutant R3)'), `${label}: the mutant lines\n${o.out}`);
        assert.throws(() => checkA2d(o, want), { name: 'AssertionError', message: /^count: 2 lines start with / },
            `${label}: maglev2 survived\n${o.out}`);
    }
});

test('A5 retention [pin]: 3 default-tier runs leave TMPDIR as it was and no PPID-1 process of ours', { skip }, () => {
    const dir = mkdtempSync(join(PRIV, 'ret-'));
    const tmp = join(dir, 'tmp'); mkdirSync(tmp);
    const node = join(dir, 'node'); writeFileSync(node, fakeNode(VER.v26)); chmodSync(node, 0o755);
    writeFileSync(join(dir, 'probe.txt'), fix(CUT.v26.probe), 'latin1');
    for (const [n, k] of [['b', 'b'], ['a', 'a'], ['t.b', 'tb'], ['t.a', 'ta']]) {
        writeFileSync(join(dir, n + '.trace'), fix(CUT.v26[k]), 'latin1');
    }
    const before = readdirSync(tmp).sort();
    for (let i = 1; i <= 3; i++) {
        const r = capSync('bash', [ROOT_B.path, '--node', node, '--no-bytecode', '--runs', '2', '--fn', 'host', '--out',
            join(dir, `out${i}`), 'b.trace', 'a.trace'], { cwd: dir, env: { ...ENV, TMPDIR: tmp }, encoding: 'utf8',
            killSignal: 'SIGKILL', maxBuffer: 1 << 26 }, CAP, `${ROOT_B.name} A5 retention ${i}`);
        assert.ok(r.status === 0 || r.status === 1 || r.status === 2, `run ${i} rc ${r.status}`);
    }
    assert.deepEqual(readdirSync(tmp).sort(), before, 'TMPDIR listing changed');
    const ps = capSync('ps', ['-axo', 'ppid=,command='], { encoding: 'utf8' }, 30000, 'ps');
    const orphans = (ps.stdout || '').split('\n').filter((l) => /^\s*1\s/.test(l) && l.includes(PRIV));
    assert.deepEqual(orphans, [], 'orphans of ours with PPID 1');
});
