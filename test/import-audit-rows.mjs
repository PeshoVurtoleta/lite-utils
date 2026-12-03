// test/import-audit-rows.mjs -- the ONE row helper of the import-audit row files (ia-140 G3 B1 T2; SPEC C-HELPERS,
// C-ROWIDS, C-S5, C-PREMCAP, C-MAWK, C-REFUSELEG, C-RESEARCH). Holds no tests; its census + self rows are
// test/import-audit-census.test.mjs. Owner G3 B1: a change goes back to B1. Every spawn goes through capSync.
//
// Row tables (data, read at import from test/fixtures/import-audit/, byte copies of research/import-audit/probes/ plus
// two port-new files, MANIFEST.sha256):
//   PROBE_ROWS   the 208 run-probes.sh rows in source order (PROBE-ROWS.tsv): { id, lane, kind, file, rc, verdict,
//                arg, premise, recs }. kind probe / exact / merged / premise / twin / dir rows run through runRow();
//                bespoke rows are code in their row file. Research ids verbatim: 8 ids name 2 rows each (a lane-1
//                premise row and a lane-2 matrix row: DUP_IDS), so ROW_FILE values are arrays.
//   ATTACK_ROWS  the 17 ATTACK-EXPECT.tsv rows, id `atk:<case>:<mode>`; ASSERT_ROWS the 14 ASSERT-EXPECT.tsv rows,
//                id `asrt:<case>:<mode>`.
//   ROW_FILE     Map id -> frozen array of row-file names (lane 0 + 2 -> probes-core, 1 -> probes-premise, 3 + 4 ->
//                probes-merged, atk -> attacks, asrt -> assert; PORT_NEW_ROWS add their own). G4 resolves killing ids
//                here.
// IA_ROW=<id> runs exactly that row (exact match); iaRowCheck() throws on an IA_ROW no row file declares.
// Matchers (pure, ports of run-probes.sh / run-attacks.sh): verifyOutput, recsOf, readingHead, mergedMatch, lanesOk,
// judgeAttack, ereAll. Runs: toolRun (the built root through a /bin/bash -c wrapper; refusal legs through G2's
// iaLive), premiseRun (capSync group:true), inject (split / join, exactly one match), runRow(root, id) -> { res,
// reading } for the data kinds, metaRow(id, modPath) for the 12 lane-0 rows and the 4 R-attacks teeth.
import { readFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync, copyFileSync, accessSync, statSync, constants }
    from 'node:fs';
import { join, dirname, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { capSync } from './spawn-cap.mjs';
import { IA_MAJOR, iaRefusal, iaShim, iaLive } from './ia-live.mjs';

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
export function iaRowCheck(rowFile = ROW_FILE) {
    if (IA_ROW === undefined) return null;
    if (!rowFile.has(IA_ROW)) throw new Error(`IA_ROW=${JSON.stringify(IA_ROW)}: no row file declares that id`);
    return IA_ROW;
}
export const iaWant = (id) => IA_ROW === undefined || IA_ROW === id;
// a row file's closing lanes test: executed == declared and 0 FAIL; under IA_ROW exactly the one row ran and passed
// (0 rows when IA_ROW names a row of another file). ran / failed: arrays of the ids this file executed / failed.
export function lanesVerdict(file, ran, failed) {
    if (IA_ROW !== undefined && !ROW_FILE.has(IA_ROW)) return { ok: false,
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
// runRow(root, id, { lane, node, major }) -> { res: 'pass' | 'fail' | 'refused', reading } (reading untruncated; ''
// on a pass). A DUP_IDS id needs its lane. Bespoke rows throw: they are code in their row file.
export function runRow(root, id, o = {}) {
    const rs = rowsOf(id, o.lane);
    if (rs.length !== 1) throw new Error(`runRow: ${rs.length} rows for [${id}] lane ${o.lane} (DUP_IDS need a lane)`);
    const row = rs[0];
    const node = o.node || process.execPath;
    const major = o.major === undefined ? IA_MAJOR : o.major;
    const file = row.file === '' ? '' : join(FIX, row.file);
    if (row.kind === 'premise' || row.kind === 'twin') {
        const twin = row.kind === 'twin';
        const p = twin ? premiseRun(join(FIX, 'assert/premises.mjs'), [`${row.arg}.broken`], { node })
            : premiseRun(join(FIX, 'check-premises.mjs'), [row.arg, file], { node });
        const ok = twin ? p.rc === 1 && p.out.includes(`PREMISE: [${row.arg}.broken]`)
            : p.rc === 0 && p.out.includes(`PREMISE OK [${row.arg}]`);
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
    throw new Error(`runRow: [${id}] is a bespoke row (code in ${laneFile(row.lane)})`);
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
        return { pass: !m.lanesOk(...c, 0), detail: `final accounting on lane${lz[1]}=0` };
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
    case 'lane-fail-reject': return { pass: !m.lanesOk(1, 1, 1, 1, 1, 1), detail: 'final accounting on FAIL=1' };
    case 'statics-floor-reject': return { pass: !m.verifyOutput(0, 0, '  baseline snapshot: globals=143 protos=1034 '
        + 'statics=0 resources=2 (REPORTED)\nVERDICT CLEAN', 'CLEAN', ['']), detail: 'verify_output on statics=0' };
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
