// test/bytecode-budget-context-rows.mjs -- L12 G2a B2 (C-ROW) + G2b B2: the fake node, the awk / tr shims, the runner
// and the row
// checker of the --context e2e rows. Exports runCtxRow(scriptPath, rowId) -> { res, reading } (+ .off for a pair),
// expectOf(rowId), checkLabel, ROW_IDS, RF_IDS, DIFF_IDS. Oracle: PLAN-G2a-v4 s2 / s5, PLAN-G2b-v4 (ASSERTIONS) and
// test/fixtures/bytecode-budget-context/ (EXPECT.tsv, EXPECT-diff.tsv, argv-*.txt, hand-counted bodies; see its
// README.md), never the implementation.
// G2b: DIFF_IDS are the 12 --diff --context runs (pair, file and ref mode); they are NOT in ROW_IDS, so the report
// tests keep their 85 labels. The fake node prefixes the COUNT / body / drv keys with `before.` / `after.` when its cwd
// is a directory named before / after (else empty: the report rows are unchanged).
// One run = one private dir P: P/tmp (the script's TMPDIR, asserted empty), P/state (config + counters), P/bin (the
// awk / tr shims, P/node as `node`), P/w (cwd), P/node (the fake), P/out (--out).
// capSync only; no kill timers; no endless loops.
import { capSync } from './spawn-cap.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, chmodSync,
    existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const FIX = join(HERE, 'fixtures', 'bytecode-budget-context');
const FIXB = join(HERE, 'fixtures', 'bytecode-budget', 'node-26.8.2');
export const DRIVER = join(FIXB, 'driver.mjs');
const EXCERPT = join(FIXB, 'v8-options-excerpt.txt');
const CAP = 120000;

// C-HARNESS cleanEnv: NODE_V8_COVERAGE = undefined (delete is not a strip), the node / editor names dropped
const STRIP = ['NODE', 'NODE_OPTIONS', 'GIT_EDITOR', 'EDITOR', 'VISUAL', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE',
    'GIT_OBJECT_DIRECTORY', 'GIT_COMMON_DIR', 'GIT_CEILING_DIRECTORIES'];
function cleanEnv(extra) {
    const e = { ...process.env };
    for (const k of STRIP) delete e[k];
    e.NODE_V8_COVERAGE = undefined;
    return { ...e, ...extra };
}

const V146 = '14.6.202.34-node.28\n', V124 = '12.4.254.21-node.57\n';
const R40 = 'R 40 3 2 2 5 40 0 -\n';
const F146 = { };                                     // flag row + NoCell op in the baseline (the defaults)
const NOCAP = { flag: false, seen: false };
// every run: args (without --node / DRIVER), fake knobs, per-fn bodies (one key per run, the last repeats), awk shim
// actions 'fn:n' -> ['fail'] | ['out', text] (n = the fn's n-th context call; fn -scan = the baseline scan), tr shim
// failures (the n-th `tr '\000' ..` call: 1 base, 2 scan, then 2 per probe: COUNT, context), per-fn driver exit codes.
const CFG = {
    // A2 / A2' (pairs: mode-off then mode-on in the same dir, so the head's node path is the same)
    'a2-146': { pair: true, args: ['--fn', 'f,dup', '--context'], bodies: { f: ['f1'], dup: ['dup2'] } },
    'a2-124': { pair: true, ...NOCAP, v8: V124, args: ['--fn', 'c,d', '--context'], bodies: { c: ['c12'],
        d: ['c12'] } },
    'a2-out': { pair: true, out: true, args: ['--fn', 'f,dup', '--context', '--slots'], bodies: { f: ['f1'],
        dup: ['dup2'] } },
    // A3 / A3b
    'a3-146': { args: ['--fn', 'f,dup,get value', '--context'], bodies: { f: ['f1'], dup: ['dup2'],
        'get value': ['nc'] } },
    'a3-slots': { args: ['--fn', 'f,g,dup,dist,s16', '--context', '--slots'], bodies: { f: ['f1'], g: ['nc'],
        dup: ['dup2'], dist: ['f1_dist'], s16: ['f1_s16'] } },
    'a3-124': { ...NOCAP, v8: V124, args: ['--fn', 'c', '--context'], bodies: { c: ['c12'] } },
    'a3-v99': { ...NOCAP, v8: '99.1.0\n', args: ['--fn', 'c', '--context'], bodies: { c: ['c12'] } },
    'a3b-noflag': { flag: false, args: ['--fn', 'f', '--context'], bodies: { f: ['f1'] } },
    'a3b-noseen': { seen: false, args: ['--fn', 'f', '--context'], bodies: { f: ['f1'] } },
    // A4
    'a4-slots': { args: ['--fn', 'n_dist,n_frame,n_s16,n_slot', '--context', '--slots'],
        bodies: { n_dist: ['f1', 'f1_dist'], n_frame: ['f1', 'f1_frame'], n_s16: ['f1', 'f1_s16'], n_slot: ['f1',
            'f1_slot'] } },
    'a4-noslots': { args: ['--fn', 'n_slot', '--context'], bodies: { n_slot: ['f1', 'f1_slot'] } },
    'a4-r3': { args: ['--fn', 'n_r3', '--context', '--runs', '3'], bodies: { n_r3: ['f1', 'f1', 'f1_dist'] } },
    // A7: the version read (a fake -p answer), the baseline scan, the capability on V8 13.6; --out: raw/ stays empty
    'a7-ver-rc3': { out: true, v8rc: 3, args: ['--fn', 'f,g', '--context'] },
    'a7-ver-empty': { out: true, v8: '', args: ['--fn', 'f,g', '--context'] },
    'a7-ver-2lines': { out: true, v8: '14.6.202.34-node.28\n15.0.0\n', args: ['--fn', 'f,g', '--context'] },
    'a7-ver-ctrl': { out: true, v8: '14.6.\x01x\n', args: ['--fn', 'f,g', '--context'] },
    'a7-ver-v14': { out: true, v8: 'v14.6.1\n', args: ['--fn', 'f,g', '--context'] },
    'a7-ver-5maj': { out: true, v8: '14600.6.1\n', args: ['--fn', 'f,g', '--context'] },
    'a7-ver-5min': { out: true, v8: '14.60000.1\n', args: ['--fn', 'f,g', '--context'] },
    'a7-scan-awk': { out: true, awk: { '-scan:1': ['fail'] }, args: ['--fn', 'f,g', '--context'] },
    'a7-scan-tr': { out: true, trFail: [2], args: ['--fn', 'f,g', '--context'] },
    'a7-scan-bad': { out: true, awk: { '-scan:1': ['out', 'bogus\n'] }, args: ['--fn', 'f,g', '--context'] },
    'a7-v136': { out: true, v8: '13.6.233.8-node.20\n', seen: false, args: ['--fn', 'f,g', '--context'] },
    'a7b': { pair: true, baseRc: 3, args: ['--fn', 'f,g', '--context'] },
    // A8: the judge (J1-J9); awk shims put the bad text in place of the context parse's output
    'a8-146': {
        args: ['--fn', 'j1_r1,j1_r2,j2_r1,j2_r2,j5_twoctx,j5_fancy,j6,j7,j8,j9,j5_n2,j7_n2,j9_n2,prec,' +
            'j8_n2,j6_0,j7_torn,j4_none,j4_join', '--context'],
        bodies: { j5_twoctx: ['twoctx'], j5_fancy: ['fancy'], j5_n2: ['dup2'], j7_n2: ['dup2'], j9_n2: ['dup2'],
            j8_n2: ['dup2'], j4_join: ['dup2'] },
        drv: { prec: 3 },
        awk: {
            'j1_r1:1': ['out', 'x'], 'j1_r2:2': ['out', 'x'], 'j2_r1:1': ['fail'], 'j2_r2:2': ['fail'],
            'j6:1': ['out', R40 + R40], 'j6:2': ['out', R40 + R40], 'j7:1': ['out', 'R foo\n'], 'j7:2': ['out',
                'R foo\n'],
            'j8:1': ['out', 'R 41 3 2 2 5 40 0 -\n'], 'j8:2': ['out', 'R 41 3 2 2 5 40 0 -\n'],
            'j9:1': ['out', 'R 40 3 - - 5 40 0 -\n'], 'j9:2': ['out', 'R 40 3 - - 5 40 0 -\n'],
            'j5_n2:1': ['out', R40 + 'B twoctx\n'], 'j5_n2:2': ['out', R40 + 'B twoctx\n'],
            'j7_n2:1': ['out', R40 + 'R bad\n'], 'j7_n2:2': ['out', R40 + 'R bad\n'],
            'j9_n2:1': ['out', R40 + 'R 10 0 - - 2 16 0 -\n'], 'j9_n2:2': ['out', R40 + 'R 10 0 - - 2 16 0 -\n'],
            'prec:1': ['fail'], 'prec:2': ['fail'],
            'j8_n2:1': ['out', R40 + 'R 11 0 0 0 2 16 0 -\n'], 'j8_n2:2': ['out', R40 + 'R 11 0 0 0 2 16 0 -\n'],
            'j6_0:1': ['out', ''], 'j6_0:2': ['out', ''], 'j4_none:2': ['out', ''],
            'j7_torn:1': ['out', 'R 40 3 2 2 5 40\n'], 'j7_torn:2': ['out', 'R 40 3 2 2 5 40\n'],
            'j4_join:2': ['out', R40 + 'R 10 0 0 0 2 16 1 -\n'],
        },
    },
    'a8-tr1': { trFail: [4], args: ['--fn', 'j3_r1', '--context'] },
    'a8-tr2': { trFail: [6], args: ['--fn', 'j3_r2', '--context'] },
    'a8-124': { ...NOCAP, v8: V124, args: ['--fn', 'j5_nc,j9_z', '--context'], bodies: { j5_nc: ['f1'], j9_z: ['c12'] },
        awk: { 'j9_z:1': ['out', 'R 24 3 0 0 3 24 0 -\n'], 'j9_z:2': ['out', 'R 24 3 0 0 3 24 0 -\n'] } },
    'a8-nocap': { ...NOCAP, args: ['--fn', 'j5_nocap', '--context'], bodies: { j5_nocap: ['f1'] } },
};
// the 21 table fns t01..t21: the shim prints "B <code>" (the 20 codes plus zzz; plan s5 A8 "J5 table")
const TAB = ['glued', 'orphan', 'nolen', 'reg-missing', 'reg-dup', 'reg-bad', 'frame-missing', 'frame-dup',
    'frame-bad', 'gap',
    'opcode', 'eval', 'with', 'newfnctx', 'twoctx', 'unlisted FooContext', 'nocap-nocell', 'operand', 'noins', 'trunc',
        'zzz'];
{
    const awk = {}, names = [];
    TAB.forEach((c, i) => {
        const n = 't' + String(i + 1).padStart(2, '0');
        names.push(n); awk[n + ':1'] = ['out', 'B ' + c + '\n']; awk[n + ':2'] = ['out', 'B ' + c + '\n'];
    });
    CFG['a8-tab'] = { args: ['--fn', names.join(','), '--context'], awk };
}
// A1 refusals: argv only (no fake spawn must happen). G2b: rf9 / rf10 (--context --diff) are gone: the pair is accepted
const RF = {
    rf1: ['--context=x'], rf2: ['--context', '--context'], rf3: ['--slots=x'], rf4: ['--context', '--slots', '--slots'],
    rf5: ['--context', '--max', 'add=6', '--node-version', 'v26.8.2', '@D'], rf6: ['--self-test', '--context'],
    rf7: ['--self-test', '--slots'], rf8: ['--slots', '--fn', 'f', '@D'],
};
export const RF_IDS = Object.keys(RF);
export const ROW_IDS = [...RF_IDS, ...Object.keys(CFG)];

// ---- G2b: the 12 --diff --context runs. mode: pair (two driver dirs P/drv/before, P/drv/after) | file | ref (the
// module is `mod.key`: its content is the body key, read by the fake node from ./mod.key in the staged cwd). bodies are
// keyed `before.<fn>` / `after.<fn>` (one key per run, the last repeats; `a+b` = both bodies in one print); awk /
// drv as in CFG. Bodies and expected values: PLAN-G2b-v4 ASSERTIONS A1-A4' (hand-derived), never a run.
const D_OK = ['--context'];
const DCFG = {
    'd1-146': { diff: 'pair', args: ['--fn', 'len,ctx,nc,reg,two', ...D_OK, '--slots'], bodies: {
        'after.len': ['f1_len'], 'after.ctx': ['f1_ctx'], 'after.nc': ['f1_nc3'], 'after.reg': ['f1_reg'],
        'after.two': ['f1_lenctx'] } },
    'd2-same': { diff: 'pair', args: ['--fn', 'dist,frame,s16,slot,ord', ...D_OK, '--slots'], bodies: {
        'after.dist': ['f1_dist'], 'after.frame': ['f1_frame'], 'after.s16': ['f1_s16'], 'after.slot': ['f1_slot'],
        'before.ord': ['f1+nc'], 'after.ord': ['nc+f1'] } },
    'd3-multi': { diff: 'pair', args: ['--fn', 'cnt,gone,dup,one,pair', ...D_OK], bodies: {
        'after.cnt': ['f1_len+f1'], 'before.gone': ['f1+f1_len'], 'after.dup': ['f1+f1'], 'before.one': ['f1+f1_len'],
        'after.one': ['f1_lenctx+f1'],
        'before.pair': ['f1+f1_lenctx'], 'after.pair': ['f1_ctx+f1_len'] } },
    'd3-124': { diff: 'pair', ...NOCAP, v8: V124, args: ['--fn', 'c_same,c_ctx,c_cnt', ...D_OK], bodies: {
        'before.c_same': ['c12'], 'after.c_same': ['c12'], 'before.c_ctx': ['c12'], 'after.c_ctx': ['c12_ctx'],
        'before.c_cnt': ['c12'], 'after.c_cnt': ['c12+c12'] } },
    'd3-v99': { diff: 'pair', ...NOCAP, v8: '99.1.0\n', args: ['--fn', 'c_same', ...D_OK], bodies: {
        'before.c_same': ['c12'], 'after.c_same': ['c12'] } },
    'd4-side': { diff: 'pair', args: ['--fn', 'a_null,b_null,both,jfirst,good', ...D_OK], bodies: {
        'after.a_null': ['f1', 'f1_s16'], 'before.b_null': ['f1', 'f1_s16'], 'before.both': ['twoctx'],
        'after.both': ['fancy'] }, drv: { 'after.jfirst': 3 }, awk: { 'jfirst:2': ['fail'], 'jfirst:4': ['fail'] } },
    'd4-plain': { diff: 'pair', pair: true, args: ['--fn', 'f,g', ...D_OK], bodies: { 'after.f': ['f1_len'] } },
    'd4-file': { diff: 'file', args: ['--fn', 'f', ...D_OK], mod: ['f1', 'f1_ctx'] },
    'd4-ref': { diff: 'ref', args: ['--fn', 'f', ...D_OK], mod: ['f1', 'f1_ctx'], refs: ['r1', 'r2'] },
    'd4-refsame': { diff: 'ref', args: ['--fn', 'f', ...D_OK], mod: ['f1', 'f1_ctx'], refs: ['r1', 'r1'] },
    'd7-stop': { diff: 'file', v8rc: 3, args: ['--fn', 'f,g', ...D_OK], mod: ['f1', 'f1_ctx'] },
    'd7-base': { diff: 'pair', pair: true, baseRc: 3, args: ['--fn', 'f,g', ...D_OK] },
};
export const DIFF_IDS = Object.keys(DCFG);

// Three runs of their own, in neither ROW_IDS nor DIFF_IDS: the run and label counts of EXPECT.tsv / EXPECT-diff.tsv
// are pinned by the census tests of the two test files, so their expectations are here, in the same { kind, value }
// shape. x1: a pair run with --out; x2 / x3: the two NoCell capability refusals of a7-scan-awk / a7-v136 in diff mode
const XCFG = {
    'x1-out': { diff: 'pair', out: true, ...NOCAP, v8: V124, args: ['--fn', 'c_same', ...D_OK], bodies: {
        'before.c_same': ['c12'], 'after.c_same': ['c12'] } },
    'x2-scan': { diff: 'pair', awk: { '-scan:1': ['fail'] }, args: ['--fn', 'f,g', ...D_OK] },
    'x3-v136': { diff: 'pair', v8: '13.6.233.8-node.20\n', seen: false, args: ['--fn', 'f,g', ...D_OK] },
};
export const X_IDS = Object.keys(XCFG);
const E = (kind, value) => ({ kind, value });
function refused(why) {
    const fn = (f) => [E('has', `  ${f}: NO-VERDICT -- context: ${why}`),
        ...[': before', '[', ': SAME', ': DIFF'].map((s) => E('nopfx', `  ${f}${s}`))];
    return { run: [E('exit', '2'), E('probes', '0'), E('bases', '1'), E('ps', '1'), E('hasn', '1|VERDICT NO-VERDICT')],
        f: fn('f'), g: fn('g') };
}
const XEXPECT = {
    'x1-out': { run: [E('exit', '0')],
        c_same: [E('has', '  c_same: SAME -- identical (len, ctx, reg) multiset (nocell -: not read)')] },
    'x2-scan': refused('cannot read the NoCell capability from the baseline (scan: awk exited 3)'),
    'x3-v136': refused('NoCell capability present on V8 13.6, whose census has no NoCell op'),
};

// ---- EXPECT.tsv: run, label, kind, value  (\n in a value = a newline)
let EXPECT = null;
export function expectOf(rowId) {
    if (!EXPECT) {
        EXPECT = {};
        for (const file of ['EXPECT.tsv', 'EXPECT-diff.tsv']) {
            for (const l of readFileSync(join(FIX, file), 'utf8').split('\n')) {
                if (!l || l.startsWith('#')) continue;
                const [run, label, kind, ...v] = l.split('\t');
                ((EXPECT[run] ??= {})[label] ??= []).push({ kind, value: v.join('\t').replace(/\\n/g, '\n') });
            }
        }
    }
    return EXPECT[rowId] || XEXPECT[rowId] || {};
}

// ---- the fake node + shims
function realTool(name) {
    const r = capSync('sh', ['-c', 'command -v ' + name], { encoding: 'utf8' }, 20000, 'command -v ' + name);
    assert.equal(r.status, 0, 'no ' + name + ' on PATH');
    return r.stdout.trim();
}
const q = (s) => JSON.stringify(s);
function writeExec(p, text) { writeFileSync(p, text); chmodSync(p, 0o755); }
const fnKey = (fn) => fn.replace(/ /g, '-');

function setup(P, cfg) {
    for (const d of ['bin', 'state', 'tmp', 'w']) mkdirSync(join(P, d));
    const S = join(P, 'state');
    const v8 = cfg.v8 === undefined ? V146 : cfg.v8;
    writeFileSync(join(S, 'v8.out'), Buffer.from(v8, 'latin1'));
    for (const [fn, keys] of Object.entries(cfg.bodies || {})) writeFileSync(join(S, 'body.' + fnKey(fn)),
        keys.join(' '));
    for (const [fn, rc] of Object.entries(cfg.drv || {})) writeFileSync(join(S, 'drv.' + fnKey(fn)), String(rc));
    for (const [k, [act, text]] of Object.entries(cfg.awk || {})) {
        writeFileSync(join(S, 'act.' + k), act);
        if (act === 'out') writeFileSync(join(S, 'out.' + k), text);
    }
    writeFileSync(join(S, 'trfail'), (cfg.trFail || []).join(' '));
    if (cfg.diff) setupDiff(P, cfg);
    const seenLine = cfg.seen === false ? '' : "printf '           0xbfa1cd34f00 @    0 : 10 11 " +
        "            StaCurrentContextSlotNoCell [2]\\n'\n";
    const flagRows = cfg.flag === false ? '' : "printf '  --function-context-cells (...)\\n" +
        "        type: bool  default: --function-context-cells\\n'\n";
    writeExec(join(P, 'node'), `#!/bin/sh
S=${q(S)}
echo "$*" >> "$S/argv.log"
pwd >> "$S/cwd.log"
case "$1" in
  --version) [ -z "\${NODE_OPTIONS+x}" ] || exit 7; echo v26.8.2; exit 0 ;;
  --v8-options) cat ${q(EXCERPT)}
${flagRows}    exit 0 ;;
  -p) [ -z "\${NODE_OPTIONS+x}" ] || exit 7; cat "$S/v8.out"; exit ${cfg.v8rc || 0} ;;
esac
[ -z "\${NODE_OPTIONS+x}" ] || exit 7
case "$*" in *"--print-bytecode-filter=*"*)
  printf '[generated bytecode for function: __base (0x1 <SharedFunctionInfo __base>)]\\nBytecode length: 1\\n'
${seenLine}  exit ${cfg.baseRc || 0} ;;
esac
fn=
for a in "$@"; do case "$a" in --print-bytecode-filter=*) fn="\${a#--print-bytecode-filter=}" ;; esac; done
f=$(printf '%s' "$fn" | sed 's/ /-/g')
sd=; case "$(basename "$(pwd)")" in before) sd=before. ;; after) sd=after. ;; esac
f=$sd$f
mkdir -p "$S/ctr"; n=0; [ -f "$S/ctr/COUNT.$f" ] && n=$(cat "$S/ctr/COUNT.$f"); n=$((n+1)); echo $n > "$S/ctr/COUNT.$f"
keys=f1; [ -f ./mod.key ] && keys=$(cat ./mod.key); [ -f "$S/body.$f" ] && keys=$(cat "$S/body.$f")
set -- $keys; i=$n; [ "$i" -le $# ] || i=$#; eval "b=\\\${$i}"
rc=0; [ -f "$S/drv.$f" ] && rc=$(cat "$S/drv.$f")
for x in $(printf '%s' "$b" | sed 's/+/ /g'); do sed "s/@@FN@@/$fn/" ${q(FIX)}/"$x".txt; done
exit $rc
`);
    // also as `node` on PATH: a run without --node (rf6, rf7) must not start a real node unseen
    writeExec(join(P, 'bin', 'node'), `#!/bin/sh\nexec ${q(join(P, 'node'))} "$@"\n`);
    const RAWK = realTool('awk'), RTR = realTool('tr');
    writeExec(join(P, 'bin', 'awk'), `#!/bin/sh
S=${q(S)}
fn=; key=
for a in "$@"; do case "$a" in fn=*) fn="\${a#fn=}" ;; cap=[01]) key=1 ;; scan=1) key=1; fn=-scan ;; esac; done
[ -n "$key" ] || exec ${q(RAWK)} "$@"
f=$(printf '%s' "$fn" | sed 's/ /-/g')
mkdir -p "$S/ctr"; n=0; [ -f "$S/ctr/awk.$f" ] && n=$(cat "$S/ctr/awk.$f"); n=$((n+1)); echo $n > "$S/ctr/awk.$f"
act=; [ -f "$S/act.$f:$n" ] && act=$(cat "$S/act.$f:$n")
case "$act" in
  fail) ${q(RAWK)} "$@"; exit 3 ;;
  out) cat > /dev/null; cat "$S/out.$f:$n"; exit 0 ;;
esac
exec ${q(RAWK)} "$@"
`);
    writeExec(join(P, 'bin', 'tr'), `#!/bin/sh
S=${q(S)}
if [ "$1" = '\\000' ]; then
  mkdir -p "$S/ctr"; n=0; [ -f "$S/ctr/tr" ] && n=$(cat "$S/ctr/tr"); n=$((n+1)); echo $n > "$S/ctr/tr"
  case " $(cat "$S/trfail") " in *" $n "*) ${q(RTR)} "$@"; exit 3 ;; esac
fi
exec ${q(RTR)} "$@"
`);
}

// G2b: the driver dirs (each driver imports ./mod.key; in pair mode no module file exists, so the fake node falls back
// to the body files), the frozen / live module files of file mode, the fixture repo of ref mode (r1 = mod[0],
// r2 = mod[1])
function setupDiff(P, cfg) {
    for (const side of ['before', 'after']) {
        mkdirSync(join(P, 'drv', side), { recursive: true });
        writeFileSync(join(P, 'drv', side, 'driver.mjs'), "import './mod.key';\n");
    }
    if (cfg.diff === 'file') {
        mkdirSync(join(P, 'frz')); writeFileSync(join(P, 'frz', 'mod.key'), cfg.mod[0]);
        writeFileSync(join(P, 'w', 'mod.key'), cfg.mod[1]);
    }
    if (cfg.diff === 'ref') {
        const R = join(P, 'repo'), env = cleanEnv({ GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' });
        const git = (...a) => {
            const r = capSync('git', ['-c', 'maintenance.auto=false', '-c', 'gc.auto=0', '-c',
                'core.hooksPath=/dev/null', '-c', 'user.name=t', '-c', 'user.email=t@t', '-c',
                'commit.gpgsign=false', '-c', 'tag.gpgSign=false', ...a],
                { cwd: R, encoding: 'utf8', env }, 20000, 'git ' + a[0]);
            assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`);
        };
        mkdirSync(join(R, 'src'), { recursive: true });
        git('init', '-q');
        writeFileSync(join(R, 'src', 'mod.key'), cfg.mod[0]); git('add', '.'); git('commit', '-q', '-m', 'r1');
        git('tag', 'r1');
        writeFileSync(join(R, 'src', 'mod.key'), cfg.mod[1]); git('add', '.'); git('commit', '-q', '-m', 'r2');
        git('tag', 'r2');
    }
}

function snapshot(dir) {
    const o = {};
    const walk = (rel) => {
        for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
            const r = rel ? rel + '/' + e.name : e.name;
            if (e.isDirectory()) { o[r + '/'] = ''; walk(r); } else o[r] = readFileSync(join(dir, r), 'latin1');
        }
    };
    walk('');
    return o;
}

export function conformOf(res, diff = false) {
    const lines = res.stdout.split('\n');
    if (lines[lines.length - 1] === '') lines.pop();
    const v = lines.filter((l) => /^VERDICT /.test(l));
    const last = lines[lines.length - 1] || '';
    const want = diff ? (last === 'VERDICT SAME' ? 0 : last === 'VERDICT DIFF' ? 1 : last === 'VERDICT NO-VERDICT' ? 2 :
        -1) : (last === 'VERDICT REPORTED' ? 0 : last === 'VERDICT NO-VERDICT' ? 2 : -1);
    const why = [];
    if (v.length !== 1) why.push(`${v.length} stdout VERDICT lines`);
    if (!/^VERDICT /.test(last)) why.push('the last stdout line is not the VERDICT line');
    if (lines[lines.length - 2] !== '') why.push('no blank line before the VERDICT line');
    if (/^VERDICT /m.test(res.stderr)) why.push('stderr holds a VERDICT line');
    if (want < 0 || res.status !== want) why.push(`exit ${res.status} for '${last}'`);
    return { ok: why.length === 0, why: why.join('; ') };
}

function oneRun(script, P, cfg, args, mode, cap) {
    const S = join(P, 'state'), OUT = join(P, 'out');
    rmSync(join(S, 'ctr'), { recursive: true, force: true });
    rmSync(join(S, 'argv.log'), { force: true });
    rmSync(join(S, 'cwd.log'), { force: true });
    rmSync(OUT, { recursive: true, force: true });
    for (const e of readdirSync(join(P, 'tmp'))) rmSync(join(P, 'tmp', e), { recursive: true, force: true });
    const a = args.map((x) => (x === '@D' ? DRIVER : x));
    // --self-test refuses --node by itself, so a row with it runs without --node: the refusal it reads must be its own
    const full = [script, ...(a.includes('--self-test') ? [] : ['--node', join(P, 'node')]), ...a];
    if (cfg.diff) {
        const DB = join(P, 'drv', 'before', 'driver.mjs'), DA = join(P, 'drv', 'after', 'driver.mjs');
        full.push('--diff');
        if (cfg.diff === 'pair') full.push(...(cfg.out ? ['--out', OUT] : []), DB, DA);
        else if (cfg.diff === 'file') full.push('--before', join(P, 'frz', 'mod.key'), '--after',
            join(P, 'w', 'mod.key'), '--driver', DB, '--out', OUT);
        else full.push('--before-ref', cfg.refs[0], '--after-ref', cfg.refs[1], '--module', 'src/mod.key', '--repo',
            join(P, 'repo'), '--driver', DB, '--out', OUT);
    } else {
        if (cfg.out) full.push('--out', OUT);
        if (cfg.refuse === undefined) full.push(DRIVER);
    }
    const env = cleanEnv({ PATH: join(P, 'bin') + ':' + process.env.PATH, TMPDIR: join(P, 'tmp') });
    // group: a run its cap ends leaves no process of the script's behind
    const res = capSync('bash', full, { encoding: 'utf8', env, cwd: join(P, 'w'), stdio: ['ignore', 'pipe', 'pipe'],
        group: true }, cap, `bytecode-budget.sh ctx row ${mode}`);
    const log = join(S, 'argv.log');
    const spawns = existsSync(log) ? readFileSync(log, 'latin1').split('\n').filter(Boolean) : [];
    const clog = join(S, 'cwd.log');
    const cwds = existsSync(clog) ? readFileSync(clog, 'latin1').split('\n').filter(Boolean) : [];
    const reading = { spawns, cwds, tmpLeft: readdirSync(join(P, 'tmp')), out: existsSync(OUT) ? snapshot(OUT) : null,
        conform: conformOf(res, !!cfg.diff), mode };
    return { res, reading };
}

const CACHE = new Map();
export function runCtxRow(script, rowId, cap = CAP) {   // a run with another cap is neither read from CACHE nor kept
    const key = script + '|' + rowId;
    if (cap === CAP && CACHE.has(key)) return CACHE.get(key);
    assert.ok(ROW_IDS.includes(rowId) || DIFF_IDS.includes(rowId) || X_IDS.includes(rowId), 'unknown row ' + rowId);
    const P = mkdtempSync(join(tmpdir(), 'bb-ctx-'));
    let out;
    try {
        const refuse = RF[rowId];
        const cfg = refuse ? { refuse: true } : (CFG[rowId] || DCFG[rowId] || XCFG[rowId]);
        setup(P, cfg);
        const args = refuse || cfg.args;
        if (cfg.pair) {
            const off = oneRun(script, P, cfg, args.filter((x) => x !== '--context' && x !== '--slots'), 'off', cap);
            const on = oneRun(script, P, cfg, args, 'on', cap);
            out = { ...on, off };
        } else out = oneRun(script, P, cfg, args, 'on', cap);
    } finally { rmSync(P, { recursive: true, force: true }); }
    if (cap === CAP) CACHE.set(key, out);
    return out;
}

// ---- the row checker: every assertion names its run / label / kind and the expected text (the controls match it)
const probesOf = (sp) => sp.filter((l) => l.includes('--print-bytecode-filter=') &&
    !l.includes('--print-bytecode-filter=*'));
const basesOf = (sp) => sp.filter((l) => l.includes('--print-bytecode-filter=*'));
const psOf = (sp) => sp.filter((l) => l.startsWith('-p '));
export function checkLabel(rr, rowId, label) {
    const list = expectOf(rowId)[label];
    assert.ok(list && list.length, `[${rowId}/${label}] no expectation in EXPECT.tsv`);
    const { res, reading: rd } = rr;
    const lines = res.stdout.split('\n');
    const tag = (k, v) => `[${rowId}/${label}] ${k}: ${JSON.stringify(v)}`;
    const ctx = `\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`;
    for (const { kind, value } of list) {
        switch (kind) {
            case 'exit': assert.equal(res.status, Number(value), tag('exit', Number(value)) + ctx); break;
            case 'has': assert.ok(lines.includes(value), tag('has line', value) + ctx); break;
            case 'pfx': assert.ok(lines.some((l) => l.startsWith(value)), tag('has a line starting',
                value) + ctx); break;
            case 'nopfx': assert.ok(!lines.some((l) => l.startsWith(value)), tag('no line starts', value) + ctx); break;
            case 'hasn': {
                const [n, text] = [value.slice(0, value.indexOf('|')), value.slice(value.indexOf('|') + 1)];
                assert.equal(lines.filter((l) => l === text).length, Number(n), tag(`exactly ${n} line(s)`,
                    text) + ctx); break;
            }
            case 'order': {
                const [a, b] = value.split('||');
                const ia = lines.indexOf(a);
                const ib = b.startsWith('^') ? lines.findIndex((l) => l.startsWith(b.slice(1))) : lines.indexOf(b);
                assert.ok(ia >= 0 && ib >= 0 && ia < ib, tag('order (first before second)',
                    value) + ` at ${ia} / ${ib}` + ctx); break;
            }
            case 'seq': {   // consecutive lines, split on ||; an item that starts with ^ is a line prefix
                const w = value.split('||');
                const hit = (l, x) => l !== undefined && (x.startsWith('^') ? l.startsWith(x.slice(1)) : l === x);
                assert.ok(lines.some((_, i) => w.every((x, j) => hit(lines[i + j], x))), tag('consecutive lines',
                    value) + ctx); break;
            }
            case 'fnline': {
                const [fn, sub, not] = value.split('||');
                assert.ok(lines.some((l) => l.startsWith('  ' + fn.split(':')[0] + ': ') && l.includes(sub) &&
                    !l.includes(not)),
                    tag('a verdict line with', value) + ctx); break;
            }
            case 'probes': assert.equal(probesOf(rd.spawns).length, Number(value), tag('probe records',
                Number(value)) + '\n' + rd.spawns.join('\n')); break;
            case 'bases': assert.equal(basesOf(rd.spawns).length, Number(value), tag('baseline records',
                Number(value)) + '\n' + rd.spawns.join('\n')); break;
            case 'ps': assert.equal(psOf(rd.spawns).length, Number(value), tag('-p records',
                Number(value)) + '\n' + rd.spawns.join('\n')); break;
            case 'argvon': assert.equal(rd.spawns.join('\n') + '\n', readFileSync(join(FIX, value), 'utf8'),
                tag('argv records (mode on)', value)); break;
            case 'argvoff': assert.equal(rr.off.reading.spawns.join('\n') + '\n', readFileSync(join(FIX, value),
                'utf8'), tag('argv records (mode off)', value)); break;
            case 'rawempty':
                assert.deepEqual(Object.keys(rd.out || {}).filter((k) => k.startsWith('raw/') && k !== 'raw/'), [],
                    tag('raw/ empty', '') + ctx); break;
            case 'reportsame': assert.equal((rd.out || {})['report.txt'], res.stdout, tag('report.txt == stdout',
                '') + ctx); break;
            case 'same': assert.equal(res.stdout, rr.off.res.stdout, tag('mode-on stdout == mode-off stdout',
                '') + ctx); assert.equal(res.status, rr.off.res.status); break;
            case 'err': assert.equal(res.stderr, value, tag('stderr', value)); break;
            case 'offexit': assert.equal(rr.off.res.status, Number(value), tag('mode-off exit', Number(value)) + ctx);
                break;
            case 'diffblock': {   // the verdict line, then exactly the `    before=` rows right below it, in order
                const [head, ...rows] = value.split('||');
                const i = lines.indexOf(head);
                assert.ok(i >= 0, tag('has line', head) + ctx);
                const got = [];
                for (let j = i + 1; j < lines.length && lines[j].startsWith('    before='); j++) got.push(lines[j]);
                assert.deepEqual(got, rows, tag('the rows right after ' + JSON.stringify(head), rows) + ctx); break;
            }
            case 'sides': {   // the cwd of each fn probe, in order: each ends in '/' + the token
                const want = value.split(' ');
                const got = rd.spawns.map((l, i) => [l, rd.cwds[i]]).filter(([l]) => probesOf([l]).length === 1)
                    .map(([, c]) => c);
                assert.equal(got.length, want.length, tag('probe count', want.length) + '\n' + got.join('\n'));
                want.forEach((w, i) => assert.ok(got[i] !== undefined && got[i].endsWith('/' + w),
                    tag(`probe ${i + 1} cwd ends in`, w) + ' got ' + got[i]));
                break;
            }
            case 'rawdirs': assert.deepEqual(Object.keys(rd.out || {}).filter((k) => k.startsWith('raw/')).sort(),
                ['raw/', 'raw/after/', 'raw/before/'], tag('raw/ holds only before/ and after/, no file', '') + ctx);
                break;
            case 'outhas': assert.ok(Object.hasOwn(rd.out || {}, value), tag('--out holds', value) + ctx); break;
            case 'nospawn': assert.deepEqual(rd.spawns, [], tag('no spawn', '')); break;
            case 'nostdverdict': assert.ok(!/^VERDICT /m.test(res.stdout), tag('no stdout VERDICT', '') + ctx); break;
            default: assert.fail('unknown EXPECT kind ' + kind);
        }
    }
}
export const labelsOf = (rowId) => Object.keys(expectOf(rowId)).filter((l) => l !== 'run');
