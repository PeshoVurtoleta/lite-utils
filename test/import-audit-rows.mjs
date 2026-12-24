// test/import-audit-rows.mjs -- the ONE row helper of the import-audit row files (ia-140 G3 B1 T2; SPEC C-HELPERS,
// C-ROWIDS, C-S5, C-PREMCAP, C-MAWK, C-REFUSELEG, C-RESEARCH). Holds no tests; its census + self rows are
// test/import-audit-census.test.mjs. Owner G3 B1: a change goes back to B1. Every spawn goes through capSync.
//
// Row tables (data, read at import from test/fixtures/import-audit/, byte copies of research/import-audit/probes/ plus
// two port-new files, MANIFEST.sha256):
//   PROBE_ROWS   the 208 run-probes.sh rows in source order (PROBE-ROWS.tsv): { id, lane, kind, file, rc, verdict,
//                arg, premise, recs }. kind probe / exact / merged / premise / twin / dir rows run through runRow();
//                bespoke rows are code in their row file, or bespokeRow (BESPOKE_IDS). Research ids verbatim: 8 ids
//                name 2 rows each (a lane-1 premise row and a lane-2 matrix row: DUP_IDS), so ROW_FILE values are
//                arrays.
//   ATTACK_ROWS  the 17 ATTACK-EXPECT.tsv rows, id `atk:<case>:<mode>`; ASSERT_ROWS the 14 ASSERT-EXPECT.tsv rows,
//                id `asrt:<case>:<mode>`.
//   ROW_FILE     Map id -> frozen array of row-file names (lane 0 + 2 -> probes-core, 1 -> probes-premise, 3 + 4 ->
//                probes-merged, atk -> attacks, asrt -> assert; PORT_NEW_ROWS add their own). G4 resolves killing ids
//                here.
// IA_ROW=<id> runs exactly that row (exact match); iaRowCheck() throws on an IA_ROW no row file declares (an AU-* id
// of the awk-unit file, auIds(), is declared: no row of a row file runs).
// Matchers (pure, ports of run-probes.sh / run-attacks.sh): verifyOutput, recsOf, readingHead, mergedMatch, lanesOk,
// judgeAttack, ereAll. Runs: toolRun (the built root through a /bin/bash -c wrapper; refusal legs through G2's
// iaLive), premiseRun (capSync group:true), premFails (the twin check), inject (split / join, exactly one match),
// runRow(root, id) -> { res, reading } for the data kinds, bespokeRow(root, id) -> { res, reading } for the 8
// mutant-killing bespoke rows (C-G4BESPOKE: ANCHORS, psRows, ppid1Mine; C-PPID1SCOPE: pidShim, ledgerRows; A16:
// GATE_POLLS, the gated pidShim), watchdogRow(root, { ledgerTo }) -> { res, reading } for NB-watchdog-no-orphan
// (own37 count: exec-ed or pre-exec shim; ledgerTo: a copy of that ledger, ia-census A1), metaRow(id, modPath)
// for the 12 lane-0 rows and the 4 R-attacks teeth, teethRow(id, modPath) -> { pass, detail } for the 7 runner-teeth
// rows (TEETH_IDS, DELTA-B3 R1; the PC rows count via ppid1Hang(dirs)).
import { readFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync, copyFileSync, accessSync, statSync, existsSync,
    readdirSync, symlinkSync, realpathSync, lstatSync, constants } from 'node:fs';
import { join, dirname, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { capSync, noTimeout } from './spawn-cap.mjs';
import { IA_MAJOR, IA_MEASURED, iaRefusal, iaShim, iaLive } from './ia-live.mjs';

export const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'import-audit');
export const STATICS_FLOOR = 300;
export const FLOORS = Object.freeze({ globals: 60, protos: 450, statics: STATICS_FLOOR });
export const LANES_DECLARED = Object.freeze([12, 73, 82, 10, 31]);
export const N_PROBE = 208;
export const N_ATTACK = 17;
export const N_ASSERT = 14;
export const DUP_IDS = Object.freeze(['add-global', 'change-global', 'delete-global', 'delete-proto-prop',
    'open-timer', 'protector-array-iter', 'tamper-primordials', 'throws']);
export const FILES = Object.freeze({
    core: 'import-audit-probes-core.test.mjs', premise: 'import-audit-probes-premise.test.mjs',
    merged: 'import-audit-probes-merged.test.mjs', attacks: 'import-audit-attacks.test.mjs',
    assert: 'import-audit-assert.test.mjs',
});
// rows the port adds (not research ids): the G1-RISK FILLER real-node row of T3 (B2 uses this id verbatim)
export const PORT_NEW_ROWS = Object.freeze({ 'real-node-fd1-writesync': FILES.core });
export const TOOL_CAP = 600000;
export const PREM_CAP_MS = 300000;
const KINDS = new Set(['probe', 'exact', 'merged', 'premise', 'twin', 'dir', 'bespoke']);

// ---- tables -----------------------------------------------------------------------------------------------------
const dataLines = (text) => text.split('\n').filter((l) => l !== '' && !l.startsWith('#'));
export function parseProbeRows(text) {
    return dataLines(text).map((l, i) => {
        const f = l.split('\t');
        const lane = Number(f[1]);
        if (f.length < 8 || !(Number.isInteger(lane) && lane >= 0 && lane <= 4) || !KINDS.has(f[2]) || f[0] === '') {
            throw new Error(`PROBE-ROWS.tsv data line ${i + 1} malformed: ${JSON.stringify(l)}`);
        }
        return Object.freeze({ id: f[0], lane, kind: f[2], file: f[3], rc: f[4], verdict: f[5], arg: f[6],
            premise: f[7], recs: Object.freeze(f.slice(8)) });
    });
}
export function parseAttackRows(text) {
    return dataLines(text).map((l, i) => {
        const f = l.split('\t');
        if (f.length !== 5) throw new Error(`ATTACK-EXPECT.tsv data line ${i + 1}: ${f.length} fields, want 5`);
        return Object.freeze({ id: `atk:${f[0]}:${f[1]}`, case: f[0], mode: f[1], exits: f[2], rx: f[3], tag: f[4] });
    });
}
export function parseAssertRows(text) {
    return dataLines(text).map((l, i) => {
        const f = l.split('\t');
        if (f.length !== 6) throw new Error(`ASSERT-EXPECT.tsv data line ${i + 1}: ${f.length} fields, want 6`);
        return Object.freeze({ id: `asrt:${f[0]}:${f[1]}`, case: f[0], mode: f[1], rc: f[2], verdict: f[3], rx: f[4],
            premise: f[5] });
    });
}
const fx = (p) => readFileSync(join(FIX, p), 'latin1');
export const PROBE_ROWS = Object.freeze(parseProbeRows(fx('PROBE-ROWS.tsv')));
export const ATTACK_ROWS = Object.freeze(parseAttackRows(fx('attacks/ATTACK-EXPECT.tsv')));
export const ASSERT_ROWS = Object.freeze(parseAssertRows(fx('assert/ASSERT-EXPECT.tsv')));
export const laneFile = (lane) => [FILES.core, FILES.premise, FILES.core, FILES.merged, FILES.merged][lane];
export function buildRowFile(probe = PROBE_ROWS, attack = ATTACK_ROWS, assertRows = ASSERT_ROWS) {
    const m = new Map();
    const put = (id, file) => { const a = m.get(id) || []; if (!a.includes(file)) a.push(file); m.set(id, a); };
    for (const r of probe) put(r.id, laneFile(r.lane));
    for (const r of attack) put(r.id, FILES.attacks);
    for (const r of assertRows) put(r.id, FILES.assert);
    for (const [id, file] of Object.entries(PORT_NEW_ROWS)) put(id, file);
    for (const [id, a] of m) m.set(id, Object.freeze(a));
    return m;
}
export const ROW_FILE = buildRowFile();
export const declaredFor = (file) => [...ROW_FILE].filter(([, a]) => a.includes(file)).map(([id]) => id);

// ---- IA_ROW (exact match) ---------------------------------------------------------------------------------------
export const IA_ROW = process.env.IA_ROW;
// the AU-* ids, read as text on demand only (this helper is also copied alone: no read at import)
export function auIds() {
    const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'import-audit-awk-units.test.mjs'), 'utf8');
    const m = /^const DECLARED = Object\.freeze\(\[([^\]]*)\]\);/m.exec(src);
    const ids = m === null ? [] : [...m[1].matchAll(/'(AU-[^']+)'/g)].map((x) => x[1]);
    if (ids.length === 0) throw new Error('auIds: no DECLARED AU- list in import-audit-awk-units.test.mjs');
    return ids;
}
const isAu = (id) => id.startsWith('AU-') && auIds().includes(id);
export function iaRowCheck(rowFile = ROW_FILE) {
    if (IA_ROW === undefined) return null;
    if (!rowFile.has(IA_ROW) && !isAu(IA_ROW)) {
        throw new Error(`IA_ROW=${JSON.stringify(IA_ROW)}: no row file declares that id`);
    }
    return IA_ROW;
}
export const iaWant = (id) => IA_ROW === undefined || IA_ROW === id;
// a row file's closing lanes test: executed == declared and 0 FAIL; under IA_ROW exactly the one row ran and passed
// (0 rows when IA_ROW names a row of another file). ran / failed: arrays of the ids this file executed / failed.
export function lanesVerdict(file, ran, failed) {
    if (IA_ROW !== undefined && !ROW_FILE.has(IA_ROW) && !isAu(IA_ROW)) return { ok: false,
        why: `${file}: IA_ROW=${JSON.stringify(IA_ROW)} names no declared row` };
    const want = IA_ROW === undefined ? declaredFor(file)
        : (ROW_FILE.get(IA_ROW) || []).includes(file) ? [IA_ROW] : [];
    const a = [...ran].sort(); const b = [...want].sort();
    if (a.length !== b.length || a.some((x, i) => x !== b[i])) {
        return { ok: false, why: `${file}: ran [${a.join(' , ')}] != declared [${b.join(' , ')}]` };
    }
    if (failed.length !== 0) return { ok: false, why: `${file}: ${failed.length} FAIL [${failed.join(' , ')}]` };
    return { ok: true, why: `${file}: ${a.length} ran, 0 FAIL` };
}

// ---- matchers (pure) --------------------------------------------------------------------------------------------
const BL_RE = /baseline snapshot: globals=[0-9]+ protos=[0-9]+ statics=[0-9]+ resources=[0-9]+/;
export function verifyOutput(grc, wrc, txt, wv, reqs = [], floor = STATICS_FLOOR) {
    if (String(grc) !== String(wrc)) return false;
    if (!txt.includes(`VERDICT ${wv}`)) return false;
    if (wv === 'CLEAN' || wv === 'DIRTY') {
        const bl = txt.split('\n').find((l) => BL_RE.test(l));
        if (bl === undefined) return false;
        const num = (k) => { const m = new RegExp(`.*${k}=([0-9]+)`).exec(bl); return m ? Number(m[1]) : NaN; };
        const g = num('globals'); const p = num('protos'); const s = num('statics');
        if (!(g >= FLOORS.globals && p >= FLOORS.protos && s >= floor)) return false;
    }
    for (const req of reqs) if (req !== '' && !txt.includes(req)) return false;
    return true;
}
const REC_RE = /^ {2}[GHPELM] .* x[0-9]+$/;
export const recsOf = (txt) => txt.split('\n').filter((l) => REC_RE.test(l)).map((l) => l.slice(2)).join(';');
export function readingHead(txt) {
    const w = txt.split('\n').filter((l) => l.startsWith('  NO-VERDICT -- ') || l.startsWith('import-audit: '))
        .map((l) => l.replace(/^ {2}/, '')).join(' | ');
    return `why=[${w || '(none)'}] records=[${recsOf(txt)}]`;
}
export function mergedMatch(grc, wrc, txt, wv, recs = []) {
    if (!verifyOutput(grc, wrc, txt, wv, [''])) return { ok: false, why: 'rc/verdict/baseline' };
    const rs = recsOf(txt);
    if (wv === 'CLEAN' && rs !== '') return { ok: false, why: `CLEAN with records [${rs}]` };
    for (const req of recs) {
        if (!`;${rs};`.includes(`;${req};`)) return { ok: false, why: `missing record [${req}] in [${rs}]` };
    }
    return { ok: true, why: '' };
}
// lane0..lane4 counts and the FAIL count; anything but integers fails closed
export function lanesOk(...a) {
    if (a.length !== 6 || !a.every(Number.isInteger)) return false;
    return a[0] > 0 && a[1] > 0 && a[2] > 0 && a[3] > 0 && a[4] > 0 && a[5] === 0;
}
// every `;;`-separated ERE must match some line (grep -Eq per line); `-` = none. The census pins the ERE subset.
export function ereAll(out, rx) {
    if (rx === '-') return true;
    const lines = out.split('\n');
    return rx.split(';;').every((one) => { const re = new RegExp(one); return lines.some((l) => re.test(l)); });
}
export function judgeAttack(c, m, out, rc, exits, rx, tag = '-') {
    if (!(tag === '-' || tag === 'limit' || /^todo:./.test(tag))) {
        throw new Error(`RUNNER-FAIL: bad tag [${tag}] for ${c}`);
    }
    const lines = out.split('\n');
    let verdict = 'NONE';
    for (const l of lines) {
        if (l.startsWith('VERDICT ')) { verdict = l.split(' ')[1] || ''; break; }
        if (l.includes('NO-VERDICT')) { verdict = 'NO-VERDICT'; break; }
    }
    const recs = lines.filter((l) => /^ {2}[GHPELM] /.test(l)).map((l) => `${l.slice(2)};`).join('');
    const ok = `|${exits}|`.includes(`|${rc}|`) && ereAll(out, rx);
    const result = tag.startsWith('todo:') ? (ok ? 'XPASS' : 'TODO') : (ok ? 'PASS' : 'MISMATCH');
    const line = `ROW ${c} ${m} exit=${rc} verdict=${verdict} records=[${recs}] want_exit=${exits} tag=${tag}`;
    return { ok, result, line };
}

// ---- environment ------------------------------------------------------------------------------------------------
let awkDirMemo;
// IA_TEST_AWK_DIR (C-MAWK): its awk goes first on PATH; fails closed unless `<dir>/awk -W version` says mawk.
export function awkDir(env = process.env) {
    if (env.IA_TEST_AWK_DIR === undefined) return null;
    if (env === process.env && awkDirMemo !== undefined) return awkDirMemo;
    const d = env.IA_TEST_AWK_DIR;
    if (!isAbsolute(d)) throw new Error(`IA_TEST_AWK_DIR must be an absolute dir, got ${JSON.stringify(d)}`);
    const awk = join(d, 'awk');
    try { accessSync(awk, constants.X_OK); } catch { throw new Error(`IA_TEST_AWK_DIR=${d}: no executable awk`); }
    const r = capSync(awk, ['-W', 'version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }, 30000,
        'IA_TEST_AWK_DIR awk -W version');
    const first = String(r.stdout).split('\n')[0];
    if (r.status !== 0 || !/^mawk /.test(first)) {
        throw new Error(`IA_TEST_AWK_DIR=${d}: awk -W version does not say mawk (rc ${r.status}): `
            + JSON.stringify(first));
    }
    if (env === process.env) awkDirMemo = d;
    return d;
}
const DROP = ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'GIT_EDITOR',
    'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL', 'CDPATH', 'IA_ROW'];
export function rowEnv(tmp, extra = {}) {
    const e = { ...process.env };
    for (const k of DROP) delete e[k];
    e.NODE_V8_COVERAGE = undefined;   // not a delete: child_process re-inserts a missing key
    e.LC_ALL = 'C';
    e.IA_ENV_PRESET = 'ia-preset-value';
    e.TMPDIR = tmp;
    const a = awkDir();
    if (a !== null) e.PATH = `${a}:${e.PATH}`;
    return { ...e, ...extra };
}
const PROBE_ENV = ['env', '-u', 'NODE_OPTIONS', '-u', 'NODE_V8_COVERAGE', '-u', 'NODE_COMPILE_CACHE', '-u',
    'NODE_REDIRECT_WARNINGS', '-u', 'NODE'];
// a private work dir (cwd + TMPDIR of every child), removed by the caller via done()
export function workDir() {
    const d = mkdtempSync(join(tmpdir(), 'ia-row-'));
    mkdirSync(join(d, 'tmp'));
    return { dir: d, tmp: join(d, 'tmp'), done: () => rmSync(d, { recursive: true, force: true }) };
}
export function checkNode(node) {
    if (typeof node !== 'string' || !isAbsolute(node)) throw new TypeError(`node must be an absolute path: ${node}`);
    try { accessSync(node, constants.X_OK); } catch { throw new TypeError(`node not executable: ${node}`); }
    if (!statSync(node).isFile()) throw new TypeError(`node not a file: ${node}`);
    return node;
}

// ---- tool run ---------------------------------------------------------------------------------------------------
const PTY_INNER = 'if [ -t 1 ]; then echo IA_PTY_ON; fi; "$@"; echo "IA_PTY_RC=$?"';
const WRAP = {
    subst: 'f=$1; shift; rc=0; out=$("$@" 2>&1) || rc=$?; printf \'%s\' "$out" > "$f"; exit $rc',
    null: 'f=$1; shift; "$@" </dev/null >"$f" 2>&1',
    'stdin-file': 'f=$1; shift; "$@" <"$IA_STDIN" >"$f" 2>&1',
    'stdin-pipe': 'set -o pipefail; f=$1; shift; printf \'hi\\n\' | "$@" >"$f" 2>&1',
    'stdout-pipe': 'set -o pipefail; f=$1; shift; "$@" </dev/null 2>&1 | cat >"$f"',
    'stdout-pty': 'f=$1; shift; command -v "$IA_SCRIPT" >/dev/null 2>&1 || { : > "$f.noscript"; exit 0; }\n'
        + 'if [ "$IA_LINUX" = 1 ]; then printf -v cmd \'%q \' /bin/bash -c "$IA_PTY_INNER" ia-pty "$@"\n'
        + '  "$IA_SCRIPT" -qec "$cmd" /dev/null </dev/null >"$f" 2>&1 || true\n'
        + 'else "$IA_SCRIPT" -q /dev/null /bin/bash -c "$IA_PTY_INNER" ia-pty "$@" </dev/null >"$f" 2>&1 || true; fi',
};
const REFUSE_WRAP = { 'stdin-file': '"$@" <"$IA_STDIN"', 'stdin-pipe': 'printf \'hi\\n\' | "$@"' };
// toolRun(root, { args, mode = 'subst', node, major, scriptBin = 'script', cwd, env, work, cap, what })
//   -> { refused: true, r } on a refusal leg (iaLive checked the exact refusal), else
//   -> { refused: false, r, rc, out, err } (out: subst = the $(...) text; file modes = the file, CR stripped and
//      trailing NLs dropped as T_OUT=$(tr -d '\r' < f); err: non-empty = the mode could not run as specified).
export function toolRun(root, o = {}) {
    const { args = [], mode = 'subst', node = process.execPath, major = IA_MAJOR, scriptBin = 'script' } = o;
    checkNode(node);
    if (typeof root !== 'string' || !isAbsolute(root)) throw new TypeError(`root must be an absolute path: ${root}`);
    if (!(mode in WRAP)) throw new TypeError(`toolRun: unknown mode ${mode}`);
    const w = o.work ? { ...o.work, done: () => {} } : workDir();
    try {
        const sd = mkdtempSync(join(w.dir, 'shim-'));
        const shim = iaShim(sd, node);
        const f = join(sd, 'tool.out');
        writeFileSync(join(sd, 'stdin.txt'), 'hello\n');
        const env = rowEnv(w.tmp, { IA_STDIN: join(sd, 'stdin.txt'), IA_SCRIPT: scriptBin, IA_PTY_INNER: PTY_INNER,
            IA_LINUX: process.platform === 'linux' ? '1' : '0', ...(o.env || {}) });
        const tail = [...PROBE_ENV, '/bin/bash', root, '--node', shim.bin, ...args];
        const what = o.what || `import-audit ${mode} ${args.join(' ')}`;
        const opts = { cwd: o.cwd || w.dir, env, encoding: 'latin1', stdio: ['ignore', 'pipe', 'pipe'],
            maxBuffer: 1 << 26 };
        const cap = o.cap || TOOL_CAP;
        if (iaRefusal(major) !== null) {
            const s = REFUSE_WRAP[mode] || '"$@" </dev/null';
            const r = capSync('/bin/bash', ['-c', s, 'ia-row', ...tail], opts, cap, what);
            r.what = what;
            iaLive(r, shim, null, { major });
            return { refused: true, r };
        }
        const r = capSync('/bin/bash', ['-c', WRAP[mode], 'ia-row', f, ...tail], opts, cap, what);
        r.what = what;
        iaLive(r, shim, () => {}, { major });
        let err = '';
        let rc = r.status;
        let out = '';
        try { out = readFileSync(f, 'latin1'); } catch { err = `no output file from the ${mode} run`; }
        if (mode !== 'subst') out = out.split('\r').join('').replace(/\n+$/, '');
        if (mode === 'stdout-pty') {
            let noscript = false;
            try { statSync(`${f}.noscript`); noscript = true; } catch { /* the script binary was found */ }
            if (noscript) return { refused: false, r, rc, out: '', err: `PTY unavailable: no ${scriptBin} on PATH` };
            if (!out.includes('IA_PTY_ON')) err = `PTY not in effect (no IA_PTY_ON marker; script=${scriptBin})`;
            const m = out.split('\n').map((l) => /^.*IA_PTY_RC=([0-9]+)$/.exec(l)).filter(Boolean).pop();
            if (!m) return { refused: false, r, rc, out, err: err || 'no IA_PTY_RC line from the pty run' };
            rc = Number(m[1]);
        }
        return { refused: false, r, rc, out, err };
    } finally {
        w.done();
    }
}

// ---- premise run (C-PREMCAP: capSync group:true; timeout text `premise <case> timed out after <ms> ms (killed by
// SIGKILL)` comes from spawn-cap.mjs) -> { rc, out }: stdout + stderr merged into one pipe, stdin /dev/null.
export function premiseCap(env = process.env) {
    const s = env.IA_PREM_RUNNER_CAP_S;
    if (s === undefined) return PREM_CAP_MS;
    if (!/^[1-9][0-9]*$/.test(s)) throw new Error(`IA_PREM_RUNNER_CAP_S is not a positive integer: ${s}`);
    return Number(s) * 1000;
}
const SIGNUM = { SIGKILL: 9, SIGTERM: 15, SIGINT: 2, SIGHUP: 1, SIGABRT: 6, SIGSEGV: 11, SIGPIPE: 13 };
export function premiseRun(script, args, o = {}) {
    const node = checkNode(o.node || process.execPath);
    const w = workDir();
    try {
        const what = o.what || `premise ${args[0]}`;
        const r = capSync('/bin/bash', ['-c', 'exec "$@" 2>&1', 'ia-prem', ...PROBE_ENV, ...(o.envArgs || []), node,
            script, ...args], { cwd: w.dir, env: rowEnv(w.tmp), encoding: 'latin1', stdio: ['ignore', 'pipe', 'pipe'],
            maxBuffer: 1 << 26, group: true, killSignal: 'SIGKILL', detached: true }, o.cap || premiseCap(), what);
        const rc = r.status !== null ? r.status : 128 + (SIGNUM[r.signal] || 0);
        return { rc, out: String(r.stdout).replace(/\n+$/, ''), r };
    } finally {
        w.done();
    }
}

// ---- inject: a private copy, exactly one literal match (split / join), then `bash -n` -> 0 ok / 3 match / 4 syntax
export function inject(src, dst, old, neu) {
    const t = readFileSync(src, 'latin1');
    const parts = t.split(old);
    if (parts.length !== 2) return { rc: 3, why: `anchor matched ${parts.length - 1} times, want 1` };
    writeFileSync(dst, parts.join(neu), 'latin1');
    const r = capSync('/bin/bash', ['-n', dst], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }, 30000,
        'bash -n injected copy');
    return r.status === 0 ? { rc: 0, why: '' } : { rc: 4, why: `bash -n rc ${r.status}: ${r.stderr}` };
}

// ---- runRow: the data kinds ---------------------------------------------------------------------------------------
const flat = (s) => s.split('\n').join('|');
const fail = (id, head, out) => `${head} out=${flat(out).slice(0, 200)}\nREADING [${id}] ${flat(out)}`;
export function rowsOf(id, lane) {
    return PROBE_ROWS.filter((r) => r.id === id && (lane === undefined || r.lane === lane));
}
// run-probes.sh prem_fails: assert/premises.mjs <arg> FAILED as a premise (rc 1 + its `PREMISE: [<arg>]` line)
// -> { failedAsPremise, read, rc, out }; o: { node, what } (what defaults to premiseRun's `premise <arg>`)
export function premFails(arg, o = {}) {
    const p = premiseRun(join(FIX, 'assert/premises.mjs'), [arg], { node: o.node, what: o.what });
    return { failedAsPremise: p.rc === 1 && p.out.includes(`PREMISE: [${arg}]`), read: `rc=${p.rc} ${flat(p.out)}`,
        rc: p.rc, out: p.out };
}
// runRow(root, id, { lane, node, major }) -> { res: 'pass' | 'fail' | 'refused', reading } (reading untruncated; ''
// on a pass). A DUP_IDS id needs its lane. Bespoke rows throw: they are code in their row file (BESPOKE_IDS run
// through bespokeRow).
export function runRow(root, id, o = {}) {
    const rs = rowsOf(id, o.lane);
    if (rs.length !== 1) throw new Error(`runRow: ${rs.length} rows for [${id}] lane ${o.lane} (DUP_IDS need a lane)`);
    const row = rs[0];
    const node = o.node || process.execPath;
    const major = o.major === undefined ? IA_MAJOR : o.major;
    const file = row.file === '' ? '' : join(FIX, row.file);
    if (row.kind === 'twin') {
        const p = premFails(`${row.arg}.broken`, { node });
        const ok = p.failedAsPremise;
        return { res: ok ? 'pass' : 'fail', reading: ok ? '' : `rc=${p.rc} out=${flat(p.out)}` };
    }
    if (row.kind === 'premise') {
        const p = premiseRun(join(FIX, 'check-premises.mjs'), [row.arg, file], { node });
        const ok = p.rc === 0 && p.out.includes(`PREMISE OK [${row.arg}]`);
        return { res: ok ? 'pass' : 'fail', reading: ok ? '' : `rc=${p.rc} out=${flat(p.out)}` };
    }
    if (row.kind === 'probe' || row.kind === 'exact') {
        const t = toolRun(root, { args: [...(row.arg ? row.arg.split(' ') : []), file], node, major, what: `[${id}]` });
        if (t.refused) return { res: 'refused', reading: '' };
        const recs = recsOf(t.out);
        const ok = row.kind === 'probe' ? verifyOutput(t.rc, row.rc, t.out, row.verdict, row.recs)
            : verifyOutput(t.rc, row.rc, t.out, row.verdict, ['']) && recs === row.recs[0];
        const head = `${readingHead(t.out)} got_rc=${t.rc} want=${row.rc}/${row.verdict}`
            + (row.kind === 'exact' ? ` records=[${recs}] want_records=[${row.recs[0]}]` : '');
        return { res: ok ? 'pass' : 'fail', reading: ok ? '' : fail(id, head, t.out) };
    }
    if (row.kind === 'dir') {
        const w = workDir();
        try {
            const d = join(w.dir, 'tricky', row.arg);
            mkdirSync(d, { recursive: true });
            copyFileSync(join(FIX, 'empty.mjs'), join(d, 'm.mjs'));
            const dash = row.arg === '-';
            const t = toolRun(root, { args: dash ? ['--', '-/m.mjs'] : [join(d, 'm.mjs')], node, major, work: w,
                cwd: dash ? join(w.dir, 'tricky') : w.dir, env: dash ? { OLDPWD: '/nonexistent_ia_oldpwd' } : {},
                what: `[${id}]` });
            if (t.refused) return { res: 'refused', reading: '' };
            const ok = verifyOutput(t.rc, 0, t.out, 'CLEAN', ['']);
            const reading = ok ? '' : fail(id, `${readingHead(t.out)} rc=${t.rc}`, t.out);
            return { res: ok ? 'pass' : 'fail', reading };
        } finally {
            w.done();
        }
    }
    if (row.kind === 'merged') {
        const mode = row.arg === 'null' ? 'null' : row.arg;
        if (iaRefusal(major) === null) {
            const pw = row.premise;
            if (pw !== '-') {
                const ap = pw.startsWith('ap:');
                if (!ap && !pw.startsWith('cp:')) return { res: 'fail', reading: `premise ${pw} unknown` };
                const c = pw.slice(3);
                const p = ap ? premiseRun(join(FIX, 'assert/premises.mjs'), [c], { node })
                    : premiseRun(join(FIX, 'check-premises.mjs'), [c, file], { node });
                if (!(p.rc === 0 && p.out.includes(`PREMISE OK [${c}]`))) {
                    return { res: 'fail', reading: `premise ${pw} failed rc=${p.rc}: ${flat(p.out).slice(0, 160)}` };
                }
            }
        }
        const t = toolRun(root, { args: [file], mode, node, major, scriptBin: o.scriptBin, what: `[${id}]` });
        if (t.refused) return { res: 'refused', reading: '' };
        if (t.err) {
            return { res: 'fail', reading: `${readingHead(t.out)} mode=${mode} premise=${row.premise} ${t.err}` };
        }
        const m = mergedMatch(t.rc, row.rc, t.out, row.verdict, row.recs);
        return { res: m.ok ? 'pass' : 'fail', reading: m.ok ? '' : fail(id, `${readingHead(t.out)} mode=${mode} `
            + `premise=${row.premise} got_rc=${t.rc} want=${row.rc}/${row.verdict} ${m.why}`, t.out) };
    }
    throw new Error(`runRow: [${id}] is a bespoke row (${BESPOKE_IDS.includes(id) ? 'run it with bespokeRow'
        : `code in ${laneFile(row.lane)}`})`);
}

// ---- bespokeRow: the 8 lane-2 bespoke rows that kill root mutants (C-G4BESPOKE; run-probes.sh :642-849) -----------
// Bodies moved from import-audit-probes-core.test.mjs (its rows call bespokeRow(ROOT, id)): the same conditions and
// fail texts, each assert now a { res, reading } return. G4 runs them on a mutated copy. The root is an argument only.
// the 6 inject anchors (run-probes.sh :20-24, :729, :748-752, :766; prototype text, single match in the root)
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
export const ANCHORS = Object.freeze({
    'C2-trace-awk-dead': Object.freeze(['st == 1 && /Invalidating protector cell / {',
        'st == 1 && /Invalidating protector cellX / {']),
    'C6-walk-no-getter': Object.freeze(['let g0 = snapDesc(globalThis);', WTRAP_NEW]),
    'C6-dead-walk': Object.freeze(['for (let wi = 0; wi < g0.keys.length; wi++) {',
        'for (let wi = 0; wi < 0; wi++) {']),
    'ST-dead-statics': Object.freeze(['for (let si = 0; si < g0.keys.length; si++) {',
        'for (let si = 0; si < 0; si++) {']),
    'LZ-entry-gone': Object.freeze(['const _getOwnPropDesc = Object.getOwnPropertyDescriptor;', LZ_GONE_NEW]),
    'NB-g0-nonconverge': Object.freeze(['for (let pass = 0; pass < 4 && ',
        'for (let pass = 0; (globalThis["__ia_grow" + pass] = 1, pass < 4) && ']),
});
export const BESPOKE_IDS = Object.freeze(['C2-trace-awk-dead', 'NB-g0-nonconverge', 'C1-detached-inherit',
    'C5-env-write', 'C6-walk-no-getter', 'C6-dead-walk', 'ST-dead-statics', 'LZ-entry-gone']);
export function psRows() {
    const r = capSync('ps', ['-Ao', 'pid=,ppid=,args='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 1 << 24 }, 30000, 'ps -Ao pid=,ppid=,args=');
    noTimeout(r, 'ps -Ao pid=,ppid=,args=');
    if (r.status !== 0) throw new Error(`ps rc ${r.status}: ${r.stderr}`);
    return String(r.stdout).split('\n').map((l) => l.trim()).filter((l) => l !== '').map((l) => l.split(/\s+/));
}
// pidShim(dir, path, { gate }) -> { bin, ledger } (C-PPID1SCOPE): bin/cat and bin/sleep append `<$$> <name>` to the
// ledger, then `exec -a <name> <real>`, so argv is unchanged. <real> = the first regular executable file of that name
// in `path` (an fs scan, no spawn; relative entries and bin itself are skipped). Throws on a relative dir, a `'` in
// any path, or no real binary on `path`. The ledger file is created by the first shim run (missing = empty).
// gate (A16, Q-S9-C1GATE): a positive integer poll count; omitted = the ungated shim (byte-identical to 838848d).
// Gated, each shim still logs first, then waits: a sleep until the ledger holds >= 2 `cat` lines (both canary drain
// cats), a cat until it holds >= 1 `sleep` line. The wait reads the ledger only through `done < '<ledger>'` (a drain
// cat's stdin is the FIFO), polls with the REAL sleep 0.1 by absolute path (a PATH sleep is this shim) at most <gate>
// times, ignores the poll status, and every path ends in the same `exec -a` line (no exit / return / set -e: a wait
// that runs out still execs). Bash 3.2 syntax only.
const SHIM_NAMES = Object.freeze(['cat', 'sleep']);
export const GATE_POLLS = 80;
const GATE_ON = Object.freeze({ cat: ['sleep', 1], sleep: ['cat', 2] });
export function pidShim(dir, path, o = {}) {
    if (typeof dir !== 'string' || !isAbsolute(dir)) throw new TypeError(`pidShim: dir must be absolute: ${dir}`);
    if (typeof path !== 'string') throw new TypeError(`pidShim: path must be a string, got ${typeof path}`);
    for (const k of Object.keys(o)) if (k !== 'gate') throw new TypeError(`pidShim: unknown option ${k} (gate)`);
    const gate = Object.hasOwn(o, 'gate') ? o.gate : undefined;
    if (Object.hasOwn(o, 'gate') && !(Number.isSafeInteger(gate) && gate > 0)) {
        throw new TypeError(`pidShim: gate must be a positive integer poll count, got ${String(gate)}`);
    }
    const bin = join(dir, 'bin');
    const ledger = join(dir, 'ledger');
    const real = {};
    for (const n of SHIM_NAMES) {
        for (const d of path.split(':')) {
            if (!isAbsolute(d) || join(d) === bin) continue;
            const p = join(d, n);
            let ok = false;
            try { ok = statSync(p).isFile(); accessSync(p, constants.X_OK); } catch { ok = false; }
            if (ok) { real[n] = p; break; }
        }
        if (real[n] === undefined) throw new Error(`pidShim: no executable ${n} on path ${path}`);
    }
    for (const p of [bin, ledger, real.cat, real.sleep]) {
        if (p.includes("'")) throw new TypeError(`pidShim: a ' in a path: ${p}`);
    }
    mkdirSync(bin, { recursive: true });
    for (const n of SHIM_NAMES) {
        const f = join(bin, n);
        const wait = gate === undefined ? '' : ['ia_n=0', `while [ "$ia_n" -lt ${gate} ]; do`, '  ia_c=0',
            '  while read -r ia_p ia_w; do', `    if [ "$ia_w" = ${GATE_ON[n][0]} ]; then ia_c=$((ia_c + 1)); fi`,
            `    if [ "$ia_c" -ge ${GATE_ON[n][1]} ]; then break 2; fi`, `  done < '${ledger}'`,
            `  '${real.sleep}' 0.1`, '  ia_n=$((ia_n + 1))', 'done', ''].join('\n');
        const head = `#!/bin/bash\nprintf '%s ${n}\\n' "$$" >> '${ledger}'\n`;
        writeFileSync(f, `${head}${wait}exec -a ${n} '${real[n]}' "$@"\n`, { mode: 0o755 });
        accessSync(f, constants.X_OK);
    }
    return { bin, ledger };
}
// ledgerRows(ledger) -> [{ pid, name }] in ledger order; ledger absolute (TypeError otherwise); a missing ledger file
// is []; a malformed line throws (fail closed)
export function ledgerRows(ledger) {
    if (typeof ledger !== 'string' || !isAbsolute(ledger)) {
        throw new TypeError(`ledger must be an absolute path: ${ledger}`);
    }
    let t = '';
    try { t = readFileSync(ledger, 'latin1'); } catch (e) {
        if (e.code === 'ENOENT') return [];
        throw e;
    }
    return t.split('\n').filter((l) => l !== '').map((l) => {
        const m = /^([1-9][0-9]*) (cat|sleep)$/.exec(l);
        if (!m) throw new Error(`ledger ${ledger}: malformed line ${JSON.stringify(l)}`);
        return { pid: m[1], name: m[2] };
    });
}
// C1_TIMEOUT: bespokeRow C1's --timeout, in seconds (was 2 through 619e303; macOS CI read the canary and run 1 out
// at 2 s, ia-140-s15 Unit 0). Each run_one_audit arms its watchdog `sleep $TIMEOUT` right after spawning node; at
// expiry it kills the node group and both drain cats by PID. The fixture's detached `/bin/sleep 6` starts s >= 0
// after run 1's node spawn and holds fd 1 until s + 6; the watchdog fires at g + TIMEOUT (g = its shim's start, the
// gate already open in run 1: < s, node boots first). Run 1 reads `fd 1/3 held open by a descendant` only while
// g + TIMEOUT < s + 6, so TIMEOUT stays <= 6 - 1: 5 keeps a 1 s margin to the fixture's sleep and gives the canary
// and run 1 2.5x the old 2 s. The wall bound moves in step: 2 x TIMEOUT (canary + run 1) + the old 5 s slack.
const C1_TIMEOUT = '5';
// run-probes.sh ppid1_mine, scoped to OUR pids (C-PPID1SCOPE): ps rows of a ledger pid with PPID 1 and the argv of
// its ledger name, `cat`, or `sleep <C1_TIMEOUT>` (C1's watchdog, `sleep 5`) for a sleep line. The fixture's
// `/bin/sleep 6` exits by itself: not counted.
function mineRows(ledger) {
    const own = new Set(ledgerRows(ledger).map((x) => `${x.pid} ${x.name}`));
    if (own.size === 0) return [];
    return psRows().filter((f) => f[1] === '1' && own.has(`${f[0]} ${f[2]}`)
        && (f[2] === 'cat' || f[3] === C1_TIMEOUT));
}
export const ppid1Mine = (ledger) => mineRows(ledger).length;
// SIGKILL by PID (ESRCH ignored) the rows mineRows listed; never by pattern
function killMine(rows) {
    for (const f of rows) {
        const pid = Number(f[0]);
        if (!(Number.isInteger(pid) && pid > 1)) continue;
        try { process.kill(pid, 'SIGKILL'); } catch (e) { if (e.code !== 'ESRCH') throw e; }
    }
}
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
const B_PASS = Object.freeze({ res: 'pass', reading: '' });
const B_REFUSED = Object.freeze({ res: 'refused', reading: '' });
// the row's assertion text: readingHead, the row's fields, the first 200 chars, then the untruncated READING line
const bFail = (id, fields, out) => ({ res: 'fail', reading: fail(id, `${readingHead(out)} ${fields}`, out) });
// a private root copy with one anchor replaced (exactly one match); an inject rc != 0 is a harness error: it throws
function bInject(root, id, w, name) {
    const dst = join(w.dir, name);
    const [old, neu] = ANCHORS[id];
    const inj = inject(root, dst, old, neu);
    if (inj.rc !== 0) throw new Error(`[${id}] inject rc ${inj.rc}: ${inj.why}`);
    return { dst, rc: inj.rc };
}
// one inject row, run on empty.mjs: NO-VERDICT (rc 2) with wantReason
function injectRow(root, id, wantReason, ro) {
    const w = workDir();
    try {
        const inj = bInject(root, id, w, `inj-${id}.sh`);
        const t = toolRun(inj.dst, { ...ro, args: [join(FIX, 'empty.mjs')], work: w });
        if (t.refused) return B_REFUSED;
        return verifyOutput(t.rc, 2, t.out, 'NO-VERDICT', [wantReason]) ? B_PASS
            : bFail(id, `inject_rc=${inj.rc} rc=${t.rc}`, t.out);
    } finally {
        w.done();
    }
}
const B_INJECT = Object.freeze({
    'C2-trace-awk-dead': 'protector liveness canary failed (missing P ArraySpeciesLookupChain)',
    'C6-dead-walk': 'empty or malformed baseline snapshot (b=1 g=',
    'ST-dead-statics': 'empty or malformed baseline snapshot',
    'LZ-entry-gone': 'driver exited 1',
    'NB-g0-nonconverge': 'driver exited 3',
});
// bespokeRow(root, id, { node, major }) -> { res: 'pass' | 'fail' | 'refused', reading } (runRow's shape: reading
// untruncated, '' on a pass). Throws on a non-BESPOKE_IDS id, an unknown option, a root that is not an absolute
// path to a file, and an inject rc != 0.
export function bespokeRow(root, id, o = {}) {
    if (!BESPOKE_IDS.includes(id)) {
        throw new Error(`bespokeRow: [${id}] is not one of the ${BESPOKE_IDS.length} bespoke rows (data rows: runRow)`);
    }
    for (const k of Object.keys(o)) {
        if (k !== 'node' && k !== 'major') throw new TypeError(`bespokeRow: unknown option ${k} (node, major)`);
    }
    if (typeof root !== 'string' || !isAbsolute(root)) {
        throw new TypeError(`bespokeRow: root must be an absolute path: ${root}`);
    }
    let isFile = false;
    try { isFile = statSync(root).isFile(); } catch { isFile = false; }
    if (!isFile) throw new TypeError(`bespokeRow: root is not a file: ${root}`);
    const ro = { what: `[${id}]`, node: o.node || process.execPath, major: o.major === undefined ? IA_MAJOR : o.major };
    if (id in B_INJECT) return injectRow(root, id, B_INJECT[id], ro);
    if (id === 'C6-walk-no-getter') {
        const w = workDir();
        try {
            const inj = bInject(root, id, w, 'inj-wtrap.sh');
            const t = toolRun(inj.dst, { ...ro, args: [join(FIX, 'empty.mjs')], work: w });
            if (t.refused) return B_REFUSED;
            return verifyOutput(t.rc, 0, t.out, 'CLEAN', ['']) && recsOf(t.out) === '' ? B_PASS
                : bFail(id, `inject_rc=${inj.rc} rc=${t.rc}`, t.out);
        } finally {
            w.done();
        }
    }
    if (id === 'C5-env-write') {
        const w = workDir();
        try {
            const outDir = join(w.dir, 'c5-envw');
            const t = toolRun(root, { ...ro, args: ['--out', outDir, join(FIX, 'env-write.mjs')], mode: 'null',
                work: w });
            if (t.refused) {
                return existsSync(outDir) ? { res: 'fail', reading: `refusal leg wrote --out ${outDir}` } : B_REFUSED;
            }
            let nRaw = 0;
            try { nRaw = readdirSync(join(outDir, 'raw')).length; } catch { nRaw = 0; }
            let rep = false;
            try { rep = statSync(join(outDir, 'report.txt')).size > 0; } catch { rep = false; }
            const ctlFile = join(w.dir, 'c5-envw-ctl.txt');
            writeFileSync(ctlFile, `x=${SECRET}\n`);
            const ctl = hitsIn([ctlFile]).length;
            const hits = [...(t.out.includes(SECRET) ? ['<stdout+stderr>'] : []), ...hitsIn([outDir])];
            const m = mergedMatch(t.rc, 1, t.out, 'DIRTY', ['E added __IA_ENV_ADDED x1']);
            return m.ok && rep && nRaw >= 6 && ctl === 1 && hits.length === 0 ? B_PASS : bFail(id,
                `rc=${t.rc} match=[${m.why || 'ok'}] report=${rep ? 'yes' : 'no'} raw_files=${nRaw} grep_ctl=${ctl} `
                + `value_hits=[${hits.join(' ')}]`, t.out);
        } finally {
            w.done();
        }
    }
    // C1-detached-inherit: a detached grandchild holding fd 1 -> NO-VERDICT in < 15 s (C1_TIMEOUT 5), no PPID-1 cat /
    // sleep left.
    // C-PPID1SCOPE: the root runs behind a private PATH shim; only ledger pids count, and are SIGKILLed by PID after.
    if (id !== 'C1-detached-inherit') throw new Error(`bespokeRow: [${id}] has no body`);
    const w = workDir();
    let s = null;
    try {
        s = pidShim(join(w.dir, 'pidbin'), rowEnv(w.tmp).PATH, { gate: GATE_POLLS });
        const before = ppid1Mine(s.ledger);
        const t0 = Date.now();
        const t = toolRun(root, { ...ro,
            args: ['--timeout', C1_TIMEOUT, '--runs', '2', join(FIX, 'detached-inherit.mjs')], work: w,
            env: { PATH: `${s.bin}:${rowEnv(w.tmp).PATH}` } });
        const wall = Date.now() - t0;
        if (t.refused) return B_REFUSED;
        pause(7000);
        const after = ppid1Mine(s.ledger);
        const catPids = ledgerRows(s.ledger).filter((x) => x.name === 'cat').map((x) => x.pid);
        const cats = catPids.length;
        // Q-S9-C1CANARY (a): only run 1's line-anchored drain NO-VERDICT passes; a canary failure always fails the row
        // C-NAMEKILL (LEDGER #184): the watchdog kills the held drain cat at the bound, and the reason names it
        const run1 = new RegExp('^  NO-VERDICT -- fd 1/3 held open by a descendant \\(drain cat exit [0-9]+/[0-9]+, '
            + `killed at the ${C1_TIMEOUT}s bound\\) in run 1$`, 'm');
        const ok = verifyOutput(t.rc, 2, t.out, 'NO-VERDICT', ['fd 1/3 held open by a descendant']) && wall < 15000
            && run1.test(t.out);
        return ok && cats >= 1
        && after <= before ? B_PASS
            : bFail(id, `rc=${t.rc} wall=${wall}ms ppid1_before=${before} after=${after} ledger_cats=${cats} `
                + `cat_pids=[${catPids.join(' ')}]`, t.out);
    } finally {
        try { if (s !== null) killMine(mineRows(s.ledger)); } finally { w.done(); }
    }
}
// own37(ledger, bin, rows) -> the ps rows of the ledger's own `sleep 37`: exec-ed, or a shim still before its exec
export function own37(ledger, bin, rows = psRows()) {
    const pids = new Set(ledgerRows(ledger).filter((x) => x.name === 'sleep').map((x) => String(x.pid)));
    return rows.filter((f) => pids.has(f[0]) && ((f[2] === 'sleep' && f[3] === '37')
        || (f[2] === '/bin/bash' && f.slice(3).join(' ') === `${join(bin, 'sleep')} 37`)));
}
// watchdogRow(root, { node, major, ledgerTo }) -> { res: 'pass' | 'fail' | 'refused', reading } (bespokeRow's shape
// and checks: options node / major / ledgerTo only, root an absolute path to a file). NB-watchdog-no-orphan behind
// the own-pid ledger (C-PPID1SCOPE A16): the root runs `--runs 2 --timeout 37 empty.mjs` behind the GATED pidShim
// (the canary's watchdog sleep always logs). Pass iff CLEAN rc 0, >= 1 ledger `sleep` line, and 0 live own37 rows (a
// ledger sleep pid, exec-ed as `sleep 37` or still its shim before the exec; any PPID). The finally SIGKILLs by PID
// only the PPID-1 own37 rows; a sleep still parented by its watchdog subshell is left alone (killing it would wake the
// subshell into kill-by-PID lines on stale pids).
// ledgerTo (ia-census A1): an absolute path; after that PPID-1 kill and before the work dir goes, the finally copies
// the row's own (inner) ledger there when it exists. A missing inner ledger copies nothing: the caller fails closed on
// a missing copy. Omitted = no copy (the 950fcda behavior). A path that already exists (a dangling link too) is refused
// before any spawn (ia-fill C): a stale file must never read as this run's copy; the copy itself is COPYFILE_EXCL.
export function watchdogRow(root, o = {}) {
    for (const k of Object.keys(o)) {
        if (k !== 'node' && k !== 'major' && k !== 'ledgerTo') {
            throw new TypeError(`watchdogRow: unknown option ${k} (node, major, ledgerTo)`);
        }
    }
    const ledgerTo = o.ledgerTo;
    if ('ledgerTo' in o && !(typeof ledgerTo === 'string' && isAbsolute(ledgerTo))) {
        throw new TypeError(`watchdogRow: ledgerTo must be an absolute path: ${String(ledgerTo)}`);
    }
    if (ledgerTo !== undefined && lstatSync(ledgerTo, { throwIfNoEntry: false }) !== undefined) {
        throw new TypeError(`watchdogRow: ledgerTo already exists: ${ledgerTo}`);
    }
    if (typeof root !== 'string' || !isAbsolute(root)) {
        throw new TypeError(`watchdogRow: root must be an absolute path: ${root}`);
    }
    let isFile = false;
    try { isFile = statSync(root).isFile(); } catch { isFile = false; }
    if (!isFile) throw new TypeError(`watchdogRow: root is not a file: ${root}`);
    const id = 'NB-watchdog-no-orphan';
    const ro = { what: `[${id}]`, node: o.node || process.execPath, major: o.major === undefined ? IA_MAJOR : o.major };
    const w = workDir();
    let s = null;
    try {
        s = pidShim(join(w.dir, 'pidbin'), rowEnv(w.tmp).PATH, { gate: GATE_POLLS });
        const t = toolRun(root, { ...ro, args: ['--runs', '2', '--timeout', '37', join(FIX, 'empty.mjs')], work: w,
            env: { PATH: `${s.bin}:${rowEnv(w.tmp).PATH}` } });
        if (t.refused) return B_REFUSED;
        const sleeps = ledgerRows(s.ledger).filter((x) => x.name === 'sleep').length;
        const left = own37(s.ledger, s.bin).length;
        return verifyOutput(t.rc, 0, t.out, 'CLEAN', ['']) && sleeps >= 1 && left === 0 ? B_PASS
            : bFail(id, `rc=${t.rc} sleep_left=${left} ledger_sleeps=${sleeps}`, t.out);
    } finally {
        try { if (s !== null) killMine(own37(s.ledger, s.bin).filter((f) => f[1] === '1')); } finally {
            try {
                if (s !== null && ledgerTo !== undefined && existsSync(s.ledger)) {
                    copyFileSync(s.ledger, ledgerTo, constants.COPYFILE_EXCL);
                }
            } finally { w.done(); }
        }
    }
}

// ---- the fd-1 name read of the PATH `cat` shims (ia-fill A; import-audit-namekill / -b7stall) ---------------------
// fdNameSh(indent, ledgerVar, o) -> the bash lines that set ia_n to the name of the shim's fd 1 (readlink
// /proc/$$/fd/1, else lsof -Fn) and append one line per read to "$<ledgerVar>.names": `<pid> <how> <rc> <name>`
// (how = proc | lsof | none; the name is empty when the read gave none). A shim acts only on a matching name, so
// without this file a failed read and a cat that never started look the same (the ia-census R4 red, `ledger=[]`).
// o.proc / o.lsof: the two sources, replaced only by the must-fail control. nameReads(ledger) -> the lines;
// unnamed(reads) -> '' or the sentence that names every read without a name (or says that no shim read at all).
export function fdNameSh(ind, ledgerVar, o = {}) {
    const { proc = '/proc/$$/fd/1', lsof = '/usr/sbin/lsof' } = o;
    return ['ia_n=""; ia_w="none 0"', `if [[ -L ${proc} ]]; then`, `  ia_n=$(readlink ${proc}); ia_w="proc $?"`,
        'else', `  ia_l=${lsof}`, '  [[ -x "$ia_l" ]] || ia_l=$(command -v lsof) || ia_l=""',
        '  if [[ -n "$ia_l" ]]; then', '    while IFS= read -r ia_x; do',
        '      case "$ia_x" in n*) ia_n=${ia_x#n} ;; rc*) ia_w="lsof ${ia_x#rc}" ;; esac',
        '    done < <("$ia_l" -a -p $$ -d 1 -Fn 2>/dev/null; printf \'rc%s\\n\' "$?")', '  fi', 'fi',
        `printf '%s %s %s\\n' "$$" "$ia_w" "$ia_n" >> "$${ledgerVar}.names"`].map((l) => ind + l);
}
export function nameReads(ledger) {
    const f = `${ledger}.names`;
    return existsSync(f) ? readFileSync(f, 'latin1').split('\n').filter((l) => l !== '') : [];
}
export function unnamed(reads) {
    if (reads.length === 0) return 'no shim read at all';
    const bad = reads.filter((l) => !/^[1-9][0-9]* (proc|lsof) 0 \/.+$/.test(l));
    return bad.length === 0 ? ''
        : `fd-1 name unread in ${bad.length} of ${reads.length} shim reads [${bad.join(' | ')}]`;
}

// ---- meta rows: pure checks run against the helper module at modPath (G4 re-targets runner mutants onto a copy) ----
export const META_IDS = Object.freeze(['zero-evidence-reject', 'wrong-token-reject', 'exact-extra-record-reject',
    'merged-line-exact-reject', 'merged-clean-record-reject', 'lane-zero-reject[0]', 'lane-zero-reject[1]',
    'lane-zero-reject[2]', 'lane-zero-reject[3]', 'lane-zero-reject[4]', 'lane-fail-reject', 'statics-floor-reject',
    'R-attacks-mismatch-exit', 'R-attacks-todo-red', 'R-attacks-xpass', 'R-attacks-bad-tag']);
const CLEAN_LAZY = (bl) => `${bl}\nVERDICT CLEAN`;
export async function metaRow(id, modPath = import.meta.url) {
    const m = await import(modPath);
    const bl = `  baseline snapshot: globals=143 protos=1034 statics=${m.STATICS_FLOOR * 2} resources=2 (REPORTED)`;
    const lz = /^lane-zero-reject\[([0-4])\]$/.exec(id);
    if (lz) {
        const c = [1, 1, 1, 1, 1]; c[Number(lz[1])] = 0;
        const pass = !m.lanesOk(...c, 0);
        return { pass, detail: `final accounting ${pass ? 'on' : 'accepted'} lane${lz[1]}=0` };
    }
    switch (id) {
    case 'zero-evidence-reject': return { pass: !m.verifyOutput(0, 0,
        '  baseline snapshot: globals=0 protos=0 statics=0 resources=0 (REPORTED)\nVERDICT CLEAN', 'CLEAN', ['']),
    detail: 'verify_output on a globals=0 baseline' };
    case 'wrong-token-reject': return { pass: !m.verifyOutput(1, 1, `${bl}\n  G added foo x1\nVERDICT DIRTY`, 'DIRTY',
        ['G added bar x1']), detail: 'verify_output on a mismatched record token' };
    case 'exact-extra-record-reject': return { pass: m.recsOf('  H PipeWrap x3\n  H ProcessWrap x1\n  H Timeout x1\n'
        + 'VERDICT DIRTY') !== 'H PipeWrap x3;H ProcessWrap x1', detail: 'EXACT matcher on an extra record' };
    case 'merged-line-exact-reject': { const r = m.mergedMatch(1, 1, `${bl}\n  G added foo x10\nVERDICT DIRTY`, 'DIRTY',
        ['G added foo x1']); return { pass: !r.ok, detail: `merged matcher x10 for x1 (${r.why})` }; }
    case 'merged-clean-record-reject': { const r = m.mergedMatch(0, 0, `${bl}\n  H Timeout x1\nVERDICT CLEAN`, 'CLEAN');
        return { pass: !r.ok, detail: `merged matcher CLEAN with a record (${r.why})` }; }
    case 'lane-fail-reject': { const pass = !m.lanesOk(1, 1, 1, 1, 1, 1);
        return { pass, detail: `final accounting ${pass ? 'on' : 'accepted'} FAIL=1` }; }
    case 'statics-floor-reject': { const pass = !m.verifyOutput(0, 0, '  baseline snapshot: globals=143 protos=1034 '
        + 'statics=0 resources=2 (REPORTED)\nVERDICT CLEAN', 'CLEAN', ['']);
        return { pass, detail: `verify_output ${pass ? 'on' : 'accepted'} statics=0` }; }
    case 'R-attacks-mismatch-exit': { const j = m.judgeAttack('lazy1', 'null', CLEAN_LAZY(bl), 0, '1', '-', '-');
        return { pass: j.result === 'MISMATCH', detail: `${j.line} -> ${j.result}` }; }
    case 'R-attacks-todo-red': { const j = m.judgeAttack('lazy1', 'null', CLEAN_LAZY(bl), 0, '1', '-', 'todo:IA');
        return { pass: j.result === 'TODO', detail: `${j.line} -> ${j.result}` }; }
    case 'R-attacks-xpass': { const j = m.judgeAttack('lazy1', 'null', CLEAN_LAZY(bl), 0, '0|1|2', '-', 'todo:IA');
        return { pass: j.result === 'XPASS', detail: `${j.line} -> ${j.result}` }; }
    case 'R-attacks-bad-tag': {
        let msg = '';
        try { m.judgeAttack('lazy1', 'null', CLEAN_LAZY(bl), 0, '0', '-', 'zzz'); } catch (e) { msg = e.message; }
        return { pass: msg === 'RUNNER-FAIL: bad tag [zzz] for lazy1', detail: `threw [${msg}]` };
    }
    default: throw new Error(`metaRow: [${id}] is not a meta row`);
    }
}

// ---- teeth rows (DELTA-B3 R1, G3-TEETH): the 7 runner-teeth checks, moved from the row files (probes-core
// NB-runner-no-node, probes-merged merged-premise-teeth / pty-* / PC-cap-*, probes-premise premise-broken-control) and
// run against the helper module at modPath (G4 kills the R1-marked runner mutants on a mutated copy). Every call goes
// through m = await import(modPath). teethRow(id, modPath, { root }) -> { pass, detail }; a fail detail carries the
// MAP token of the mutant the row kills, a pass detail never does. root (absolute) defaults to the import-audit.sh of
// the package whose fixtures m.FIX links to (realpath of m.FIX/MANIFEST.sha256, so a copy in a tmp dir finds it).
// Order == ia-mutants-lib.mjs TEETH_KILLERS (ia-mutants-meta.test.mjs deep-equals the two).
export const TEETH_IDS = Object.freeze(['NB-runner-no-node', 'merged-premise-teeth', 'pty-unavailable-fails',
    'pty-not-in-effect-fails', 'premise-broken-control', 'PC-cap-inner', 'PC-cap-outer']);
const firstLine = (s) => String(s).split('\n')[0];
const tOut = (pass, bad, ok) => ({ pass, detail: pass ? ok : bad.join(' ; ') });
// ppid1Hang(dirs) -> the PPID-1 leftovers of the PC rows (C-PPID1SCOPE A16, the D-12 form, Q-S9-PCSCOPE (a)): ps rows
// with PPID 1 whose joined args name one of dirs (the row's private workDir) AND __hang_ or pc-hang.mjs. dirs: a
// non-empty array of non-empty absolute paths, else TypeError (an empty or relative dir would match foreign rows).
export function ppid1Hang(dirs) {
    if (!Array.isArray(dirs) || dirs.length === 0
        || !dirs.every((d) => typeof d === 'string' && d !== '' && isAbsolute(d))) {
        throw new TypeError('ppid1Hang: dirs must be a non-empty array of non-empty absolute paths');
    }
    return psRows().filter((f) => {
        if (f[1] !== '1') return false;
        const a = f.slice(2).join(' ');
        return dirs.some((d) => a.includes(d)) && (a.includes('__hang_') || a.includes('pc-hang.mjs'));
    }).length;
}
const refusing = () => iaRefusal(IA_MAJOR) !== null;
// the pty rows: C5-limit-worker-pty through m.runRow with scriptBin; it must FAIL with `want`, never pass or skip
function ptyTeeth(m, root, scriptBin, passed, want) {
    const r = m.runRow(root, 'C5-limit-worker-pty', { scriptBin });
    if (refusing()) {
        return tOut(r.res === 'refused', [`refusal leg: res=${r.res} ${r.reading}`], 'refusal leg: refused');
    }
    if (r.res !== 'fail') return tOut(false, [`${passed} (res=${r.res})`], '');
    return tOut(r.reading.includes(want), [`reading: ${r.reading}`], `the pty row failed: ${want}`);
}
const TEETH = {
    // a non-absolute / non-executable node is refused by name before any spawn
    'NB-runner-no-node': async (m, root) => {
        const bad = [];
        const sv = process.env.TMPDIR;
        // a late workDir() then throws ENOENT, not the exact TypeError, so a late refusal still fails the row
        process.env.TMPDIR = '/nonexistent_ia_nb_nn';
        try {
            const empty = join(m.FIX, 'empty.mjs');
            const nodes = [['node', 'node must be an absolute path: node'],
                [empty, `node not executable: ${empty}`], ['/', 'node not a file: /']];
            for (const [node, msg] of nodes) {
                const calls = [['checkNode', () => m.checkNode(node)],
                    ['toolRun', () => m.toolRun(root, { node, args: [empty] })],
                    ['premiseRun', () => m.premiseRun(join(m.FIX, 'check-premises.mjs'), ['empty', empty], { node })]];
                for (const [fn, call] of calls) {
                    let e = null;
                    try { call(); } catch (x) { e = x === null || x === undefined ? new Error(String(x)) : x; }
                    if (e === null) { bad.push(`${fn}(${node}) did not throw`); continue; }
                    const em = String(e.message);
                    if (e.name !== 'TypeError' || em !== msg) {
                        const nm = e.name === 'TypeError' ? '' : `${e.name} `;
                        bad.push(`${fn}(${node}) threw ${nm}[${firstLine(em)}]`);
                    }
                }
            }
        } finally {
            if (sv === undefined) delete process.env.TMPDIR;
            else process.env.TMPDIR = sv;
        }
        return tOut(bad.length === 0, bad, 'checkNode / toolRun / premiseRun refused the 3 bad nodes by name');
    },
    // a private copy of the module at modPath (+ its spawn-cap.mjs, ia-live.mjs) whose fixtures dir links every entry
    // of m.FIX except PROBE-ROWS.tsv, rewritten so C5-limit-worker-file reads ap:worker-handles.broken on
    // assert/worker-handles.broken.mjs; the root is a marker script that must never run. Measured-major path forced
    // (the helper skips premises on refusal legs by design). The marker is checked first; a runRow throw is caught.
    'merged-premise-teeth': async (m, root, modPath) => {
        const bad = [];
        const w = workDir();
        try {
            const md = join(w.dir, 'mod');
            const fx = join(md, 'fixtures', 'import-audit');
            mkdirSync(fx, { recursive: true });
            const src = fileURLToPath(modPath);
            copyFileSync(src, join(md, 'import-audit-rows.mjs'));
            for (const f of ['spawn-cap.mjs', 'ia-live.mjs']) copyFileSync(join(dirname(src), f), join(md, f));
            for (const n of readdirSync(m.FIX)) if (n !== 'PROBE-ROWS.tsv') symlinkSync(join(m.FIX, n), join(fx, n));
            const tsv = readFileSync(join(m.FIX, 'PROBE-ROWS.tsv'), 'latin1');
            const old = 'C5-limit-worker-file\t4\tmerged\tassert/worker-handles.mjs\t0\tCLEAN\tnull\tap:worker-handles';
            const neu = 'C5-limit-worker-file\t4\tmerged\tassert/worker-handles.broken.mjs\t0\tCLEAN\tnull\t'
                + 'ap:worker-handles.broken';
            const parts = tsv.split(old);
            if (parts.length !== 2) {
                return tOut(false, [`the C5-limit-worker-file row matched ${parts.length - 1} times, want 1`], '');
            }
            writeFileSync(join(fx, 'PROBE-ROWS.tsv'), parts.join(neu), 'latin1');
            const marker = join(w.dir, 'root-ran');
            const fake = join(w.dir, 'marker-root.sh');
            writeFileSync(fake, `#!/bin/bash\n: > '${marker}'\nexit 0\n`, { mode: 0o755 });
            const H2 = await import(`${pathToFileURL(join(md, 'import-audit-rows.mjs')).href}?premise-teeth`);
            const prem = H2.rowsOf('C5-limit-worker-file').map((x) => x.premise).join(',');
            if (prem !== 'ap:worker-handles.broken') bad.push(`the copy's row reads premise [${prem}]`);
            let r = null;
            let threw = '';
            try {
                r = H2.runRow(fake, 'C5-limit-worker-file', { major: IA_MEASURED[1] });
            } catch (e) { threw = firstLine(e && e.message); }
            if (existsSync(marker)) bad.push('the root ran after a failed premise');
            if (r === null) bad.push(`runRow threw [${threw}]`);
            else if (r.res !== 'fail') bad.push(`the broken-twin row did not fail: res=${r.res} ${r.reading}`);
            else if (!r.reading.startsWith('premise ap:worker-handles.broken failed')) {
                bad.push(`reading: ${r.reading}`);
            }
            const live = m.rowsOf('C5-limit-worker-file').map((x) => x.premise).join(',');
            if (live !== 'ap:worker-handles') bad.push(`the live table moved: premise [${live}]`);
        } finally { w.done(); }
        return tOut(bad.length === 0, bad, 'the broken-twin limit row failed on its premise; the root never ran');
    },
    // C5-limit-worker-pty with no script binary FAILS with `PTY unavailable`, never skips
    'pty-unavailable-fails': async (m, root) => {
        const bin = '/nonexistent/ia-no-script';
        return ptyTeeth(m, root, bin, 'the pty row passed with no script binary', `PTY unavailable: no ${bin} on PATH`);
    },
    // a fake script(1) giving no terminal (BSD and util-linux argument forms): the row FAILS with `PTY not in effect`
    'pty-not-in-effect-fails': async (m, root) => {
        const w = workDir();
        try {
            const fake = join(w.dir, 'fake-script');
            writeFileSync(fake, ['#!/bin/bash',
                '# fake script(1): runs the command with NO terminal (BSD and util-linux argument forms)',
                'if [ "$1" = "-q" ] && [ "$2" = "/dev/null" ]; then shift 2; exec "$@"; fi',
                'if [ "$1" = "-qec" ]; then exec /bin/bash -c "$2"; fi', 'exit 64', ''].join('\n'), { mode: 0o755 });
            return ptyTeeth(m, root, fake, 'the pty row passed with no terminal', 'PTY not in effect');
        } finally { w.done(); }
    },
    // the twin check on the POSITIVE module same-value-new-attrs is rejected (run-probes.sh :465)
    'premise-broken-control': async (m) => {
        const p = m.premFails('same-value-new-attrs', { what: 'premise premise-broken-control' });
        return tOut(!p.failedAsPremise, [`the twin check accepted a POSITIVE module: ${p.read}`],
            `the twin check rejected the POSITIVE module: ${p.read}`);
    },
    // the premise child cap (2 s) fires in both premise scripts: rc 1, the child-cap reason, 0 PPID-1 leftovers
    'PC-cap-inner': async (m) => {
        const bad = [];
        const w = workDir();
        try {
            const hang = join(w.dir, 'pc-hang.mjs');
            copyFileSync(join(m.FIX, 'pc-hang.mjs'), hang);
            const why = 'premise timed out after 2s (child cap)';
            const cases = [['cp', 'check-premises.mjs', `PREMISE FAIL [__hang_child]: ${why}`],
                ['ap', join('assert', 'premises.mjs'), `PREMISE: [__hang_child] ${why}`]];
            for (const [tag, script, want] of cases) {
                let p;
                try {
                    p = m.premiseRun(join(m.FIX, script), ['__hang_child', hang], { envArgs: ['IA_PREM_CHILD_CAP_S=2'],
                        cap: 13000, what: `premise ${tag}` });
                } catch (e) { bad.push(`${tag} threw [${firstLine(e && e.message)}]`); continue; }
                if (!(p.rc === 1 && p.out.includes(want))) {
                    bad.push(`${tag} rc=${p.rc} want 1 [${want}]: ${flat(p.out)}`);
                }
            }
        } finally { w.done(); }
        if (ppid1Hang([w.dir]) > 0) bad.push('PC-cap-inner left a PPID-1 hang node');
        return tOut(bad.length === 0, bad, 'the child cap fired in cp and ap; 0 PPID-1 leftovers');
    },
    // capSync group:true kills a hung premise script with the C-PREMCAP text, no "(child cap)". Case 1 passes the
    // row's cap (o.cap 3000, IA_PREM_RUNNER_CAP_S unset); case 2 passes no o.cap and runs through
    // IA_PREM_RUNNER_CAP_S=3 (the asrt rows' path). The env is restored after each case; every case's defect is kept.
    // Both cases name the row's private workDir (an empty.mjs copy; case 2's trailing `<w>/own` is an argument
    // premises.mjs ignores for __hang_self), so ppid1Hang([w.dir]) counts only this row's hang nodes.
    'PC-cap-outer': async (m) => {
        const bad = [];
        const K = 'IA_PREM_RUNNER_CAP_S';
        const w = workDir();
        try {
            copyFileSync(join(m.FIX, 'empty.mjs'), join(w.dir, 'empty.mjs'));
            const cases = [['check-premises.mjs', ['__hang_self', join(w.dir, 'empty.mjs')], { cap: 3000 }, undefined],
                [join('assert', 'premises.mjs'), ['__hang_self', join(w.dir, 'own')], {}, '3']];
            for (const [script, args, ro, env] of cases) {
                const sv = process.env[K];
                let p = null;
                let msg = null;
                try {
                    if (env === undefined) delete process.env[K];
                    else process.env[K] = env;
                    p = m.premiseRun(join(m.FIX, script), args, ro);
                } catch (e) {
                    msg = String(e && e.message);
                } finally {
                    if (sv === undefined) delete process.env[K];
                    else process.env[K] = sv;
                }
                if (msg === null) {
                    bad.push(`${script}: the outer cap never fired (rc=${p.rc} ${flat(p.out).slice(0, 160)})`);
                    continue;
                }
                if (!msg.startsWith('premise __hang_self timed out after 3000 ms (killed by SIGKILL)')) {
                    bad.push(`${script}: want the C-PREMCAP text, got [${flat(msg).slice(0, 240)}]`);
                }
                if (msg.includes('(child cap)')) bad.push(`${script}: the child cap masked the outer cap`);
            }
        } finally { w.done(); }
        if (ppid1Hang([w.dir]) > 0) bad.push('PC-cap-outer left a PPID-1 hang node');
        return tOut(bad.length === 0, bad, 'the outer cap fired in both premise scripts; 0 PPID-1 leftovers');
    },
};
export async function teethRow(id, modPath = import.meta.url, o = {}) {
    if (!TEETH_IDS.includes(id)) throw new Error(`teethRow: [${id}] is not one of the ${TEETH_IDS.length} teeth rows`);
    for (const k of Object.keys(o)) if (k !== 'root') throw new TypeError(`teethRow: unknown option ${k} (root)`);
    const m = await import(modPath);
    const root = o.root !== undefined ? o.root
        : join(dirname(realpathSync(join(m.FIX, 'MANIFEST.sha256'))), '..', '..', '..', 'import-audit.sh');
    if (typeof root !== 'string' || !isAbsolute(root)) throw new TypeError(`teethRow: root must be absolute: ${root}`);
    if (!existsSync(root)) throw new Error(`teethRow: no root at ${root}`);
    return TEETH[id](m, root, modPath);
}
