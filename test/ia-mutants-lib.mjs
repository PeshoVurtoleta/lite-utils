// test/ia-mutants-lib.mjs -- the ONE mutant helper of the import-audit mutant files (ia-140 G4 B1 T2; SPEC C-HELPERS,
// C-RUNMUT, C-G4NF, C-G4PLAN, C-REFUSELEG, C-S5; PLAN-G4 T2 as amended by g4/b0/DELTA-B0.md D-3..D-8). Holds no
// tests; its pins and must-fail controls are test/ia-mutants-meta.test.mjs. Owner G4 B1: a change goes back to B1.
// Every spawn goes through capSync (test/spawn-cap.mjs); the refusal check is ia-live.mjs iaRefusal, never re-done.
//
// parseTable(text) -> rows [{ id, target, old, neu, row, token, line }] (old / neu still escaped): 6 TAB columns,
//                 unique ids, non-empty id / target / old / row / token; a self-test token holding `] want [` is
//                 refused (the want side is not in the reading). Throws `parseTable: line <n>: <why>`.
// readTable(path) / tableOf(text) -> { rows, text, source, reanchored }: the `# SOURCE:` line and the
//                 `# RE-ANCHORED:` id list (null when the line is missing or repeated).
// decode(s)       research escapes: \n = NL, \t = TAB, \\ = backslash; any other backslash stays as it is.
// mutate(row, { root }) -> { rc, why, dir, copy, done }: decode, then H.inject (exactly one literal match + bash -n)
//                 into a private mkdtemp dir (prefix ia-mut-, with tmp/ inside). rc 0 ok, 3 match count != 1,
//                 4 bash -n failed; done() removes the dir.
// driverOf(text)  the DRIVER_JS value: from "\nDRIVER_JS='" (exactly once) to the next "\n'\n", the NL before the
//                 closing quote included (byte-equal to `eval` + printf %s "$DRIVER_JS"); null when either is missing.
// driverCheck(copy, { node }) -> { ok, why }: writes <dir of copy>/driver.mjs, then `node --check` on it; no
//                 DRIVER_JS, a spawn error or a non-zero rc -> ok false (ERROR for the mutant).
// kill(copy, row, o) -> outcome: a selftest:<label> row = one `--self-test` of the copy + selftestReading; any other
//                 row = H.runRow(copy, id) (data kinds only: a bespoke id throws there, so reads ERROR here, D-6).
// outcome         { timedOut, error, res, reading }: res 'pass' / 'fail' / 'refused' / null.
// attempt(fn)     runs fn() -> outcome; a throw becomes an outcome: a capSync cap message (first line `<what> timed
//                 out after <n> ms (...)`, an AssertionError) -> timedOut, any other throw -> error.
// selftestReading(out, label) -> { res, reading, why }: exactly one line `ok <label>` or `FAIL <label>: got [`
//                 (neither or both -> res null, D-5); a FAIL reading = that line plus its continuation lines (joined
//                 by |) cut after the got side's `]` (before the LAST `] want [`), then its `  msg [..]` line(s).
// classify(outcome, token) law-1 order: TIMEOUT > ERROR > FAIL with the token = KILLED, FAIL without it =
//                 WRONG-REASON > PASS = SURVIVED; anything else (res 'refused' on a run leg, null) -> ERROR.
// runMutant(row, o) -> { verdict, outcome, stage }: mutate -> driverCheck -> kill -> classify (1 bash -n, 1 node
//                 --check, 1 killing invocation), the private dir removed after.
// majorGate(major = IA_MAJOR) -> false (run) or the skip reason, the cli MUTSKIP text with the major (D-3).
// CLI_MUTS / cliDoubleCounts(rows, rootText) / cliDrift(cliText): the cli T5 mutants M-MAJ / M-22 / M-ORD / M-EF
//                 (copied from test/import-audit-cli.test.mjs) and the D-8 non-double-count check + drift guard.
// Runner mutants (ia-140 G4 B3 R2 = B1b; DELTA-B3 section 2, C-RUNMUT): the target is a G3 JS module, not the root.
// mutateModule(row) -> { rc, why, dir, url, done }: target allow-list first (MODULE_TARGETS, else rc 5, no dir made);
//                 a private mkdtemp dir (prefix ia-mut-) holding COPIES of import-audit-rows.mjs, spawn-cap.mjs and
//                 ia-live.mjs. Helper target: fixtures/import-audit is a symlink to the live FX. Fixture target: a real
//                 fixtures/import-audit (and assert/) dir of per-entry symlinks, the target itself COPIED. Then
//                 decode + split/join exactly once (else rc 3), then `node --check` on the edited file through
//                 capSync (else rc 4). url = file URL of the copied helper; done() removes the dir (idempotent).
// attemptAsync(fn) the async twin of attempt (same law-1 order: a capSync cap message first).
// killModule(url, id) -> outcome: id in the module's META_IDS -> metaRow(id, url); id in TEETH_KILLERS (the 7 R1
//                 teeth ids of the DELTA-B3 MAP) -> the module's teethRow(id, url) only when the module exports
//                 teethRow AND lists the id in its TEETH_IDS, else ERROR by name; any other id -> ERROR by name.
// runRunnerMutant(row) -> { verdict, outcome, stage }: mutateModule -> killModule -> classify; rc != 0 -> ERROR at
//                 stage mutate; the private dir removed after (finally).
// selftestRun(copy) -> { status, stdout }: the one `--self-test` spawn of a mutated root copy (killSelftest's).
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync, copyFileSync, symlinkSync, readdirSync,
    constants as fsc } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { capSync } from './spawn-cap.mjs';
import { IA_MAJOR, iaRefusal } from './ia-live.mjs';
import * as H from './import-audit-rows.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const PKG = dirname(HERE);
export const ROOT = join(PKG, 'import-audit.sh');
export const TABLE = join(HERE, 'fixtures', 'ia-mutants', 'root.tsv');
export const RESEARCH_TABLE = join(PKG, 'research', 'import-audit', 'probes', 'mutants', 'MUTANTS.tsv');
export const RESEARCH_SHA8 = '61335c97';
export const CLI_FILE = join(HERE, 'import-audit-cli.test.mjs');
export const SELFTEST = 'selftest:';
export const SELFTEST_CAP = 300000;
export const CHECK_CAP = 60000;
const TAB = '\t';
const BASH = '/bin/bash';

// ---- env: every NODE* var dropped (NODE_V8_COVERAGE set undefined: node re-adds a missing key), editors, row vars
const DROP = ['GIT_EDITOR', 'EDITOR', 'VISUAL', 'GIT_SEQUENCE_EDITOR', 'IA_ROW', 'IA_TEST_AWK_DIR', 'CDPATH'];
export function cleanEnv(extra = {}) {
    const e = {};
    for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('NODE') && !DROP.includes(k)) e[k] = v;
    e.NODE_V8_COVERAGE = undefined;
    e.LC_ALL = 'C';
    return { ...e, ...extra };
}

// ---- table --------------------------------------------------------------------------------------------------------
export function parseTable(text) {
    if (typeof text !== 'string') throw new TypeError('parseTable: text must be a string');
    const rows = [];
    const seen = new Set();
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (l === '' || l.startsWith('#')) continue;
        const at = `parseTable: line ${i + 1}`;
        const c = l.split(TAB);
        if (c.length !== 6) throw new Error(`${at}: ${c.length} columns, want 6`);
        const [id, target, old, neu, row, token] = c;
        if (id === '') throw new Error(`${at}: empty id`);
        if (seen.has(id)) throw new Error(`${at}: duplicate id ${id}`);
        if (target === '') throw new Error(`${at}: empty target (id ${id})`);
        if (old === '') throw new Error(`${at}: empty old text (id ${id})`);
        if (row === '') throw new Error(`${at}: empty killing row (id ${id})`);
        if (token === '') throw new Error(`${at}: empty token (id ${id})`);
        if (row.startsWith(SELFTEST) && token.includes('] want [')) {
            throw new Error(`${at}: self-test token holds \`] want [\` (id ${id})`);
        }
        seen.add(id);
        rows.push({ id, target, old, neu, row, token, line: i + 1 });
    }
    return rows;
}
export const readTable = (path = TABLE) => tableOf(readFileSync(path, 'latin1'));
export function tableOf(text) {
    const heads = text.split('\n').filter((l) => l.startsWith('#'));
    const src = heads.filter((l) => l.startsWith('# SOURCE: '));
    const re = heads.filter((l) => l.startsWith('# RE-ANCHORED: '));
    return { rows: parseTable(text), text, source: src.length === 1 ? src[0] : null,
        reanchored: re.length === 1 ? re[0].slice('# RE-ANCHORED: '.length).split(' ').filter((s) => s !== '') : null };
}
export function decode(s) {
    let o = '';
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (c === '\\' && i < s.length - 1) {
            const x = s[i + 1];
            if (x === 'n') { o += '\n'; i++; continue; }
            if (x === 't') { o += '\t'; i++; continue; }
            if (x === '\\') { o += '\\'; i++; continue; }
        }
        o += c;
    }
    return o;
}
export const kindOf = (row) => (row.row.startsWith(SELFTEST) ? 'selftest'
    : (H.rowsOf(row.row).length === 1 ? H.rowsOf(row.row)[0].kind : 'unknown'));

// ---- outcomes -----------------------------------------------------------------------------------------------------
const CAP_FIRST = /^.* timed out after [0-9]+ ms \((?:killed by [A-Z0-9]+|exit status -?[0-9]+, no signal)\)$/;
function thrown(e) {
    const msg = String(e && e.message !== undefined ? e.message : e);
    const first = msg.split('\n')[0];
    const capped = !!e && e.code === 'ERR_ASSERTION' && CAP_FIRST.test(first);
    return { timedOut: capped, error: first === '' ? 'threw (empty message)' : first, res: null, reading: msg };
}
export function attempt(fn) {
    try {
        return fn();
    } catch (e) {
        return thrown(e);
    }
}
export async function attemptAsync(fn) {
    try {
        return await fn();
    } catch (e) {
        return thrown(e);
    }
}
export function classify(o, token) {
    if (typeof token !== 'string' || token === '') throw new TypeError('classify: token must be a non-empty string');
    if (o === null || typeof o !== 'object') throw new TypeError('classify: outcome must be an object');
    if (o.timedOut === true) return 'TIMEOUT';
    if (o.error) return 'ERROR';
    if (o.res === 'fail') return String(o.reading).includes(token) ? 'KILLED' : 'WRONG-REASON';
    if (o.res === 'pass') return 'SURVIVED';
    return 'ERROR';
}

// ---- self-test reading (research run-mutants.sh run_row, CASES rev 12; D-5: neither / both -> null) ---------------
export function selftestReading(out, label) {
    const lines = String(out).split('\n');
    const okl = `ok ${label}`;
    const fl = `FAIL ${label}: got [`;
    let nok = 0, nf = 0, at = -1;
    for (let i = 0; i < lines.length; i++) {
        if (lines[i] === okl) nok++;
        else if (lines[i].startsWith(fl)) { nf++; at = i; }
    }
    if (nok + nf !== 1) {
        const why = `self-test label [${label}]: ${nok} ok / ${nf} FAIL lines, want exactly 1`;
        return { res: null, reading: '', why };
    }
    if (nok === 1) return { res: 'pass', reading: '', why: '' };
    let r = lines[at];
    const ms = [];
    for (let i = at + 1; i < lines.length; i++) {
        const l = lines[i];
        if (l.startsWith('ok ') || l.startsWith('FAIL ') || l.startsWith('self-test: ')) break;
        if (l.startsWith('  msg [')) ms.push(l);
        else if (ms.length === 0) r += `|${l}`;
    }
    const cut = r.lastIndexOf('] want [');
    if (cut < fl.length) return { res: null, reading: r, why: `self-test label [${label}]: no \`] want [\`` };
    r = r.slice(0, cut + 1);
    return { res: 'fail', reading: ms.length === 0 ? r : `${r}|${ms.join('|')}`, why: '' };
}

// ---- mutate + DRIVER_JS -------------------------------------------------------------------------------------------
export function mutate(row, o = {}) {
    const root = o.root || ROOT;
    const dir = mkdtempSync(join(tmpdir(), 'ia-mut-'));
    mkdirSync(join(dir, 'tmp'));
    const copy = join(dir, 'import-audit.sh');
    const done = () => rmSync(dir, { recursive: true, force: true });
    let m;
    try {
        m = H.inject(root, copy, decode(row.old), decode(row.neu));
    } catch (e) {
        done();
        throw e;
    }
    return { rc: m.rc, why: m.why, dir, copy, done };
}
const DRV_OPEN = "\nDRIVER_JS='";
const DRV_CLOSE = "\n'\n";
export function driverOf(text) {
    const a = text.indexOf(DRV_OPEN);
    if (a < 0 || text.indexOf(DRV_OPEN, a + 1) >= 0) return null;
    const s = a + DRV_OPEN.length;
    const b = text.indexOf(DRV_CLOSE, s);
    return b < 0 ? null : text.slice(s, b + 1);
}
export function driverCheck(copy, o = {}) {
    const js = driverOf(readFileSync(copy, 'latin1'));
    if (js === null) return { ok: false, why: `driverCheck: no single DRIVER_JS='...' value in ${copy}` };
    const f = join(dirname(copy), 'driver.mjs');
    writeFileSync(f, js, 'latin1');
    const node = o.node || process.execPath;
    let r = null;
    const t = attempt(() => {
        r = capSync(node, ['--check', f], { cwd: dirname(copy), env: cleanEnv(), encoding: 'latin1',
            stdio: ['ignore', 'pipe', 'pipe'] }, CHECK_CAP, `node --check ${f}`);
        return { timedOut: false, error: '', res: null, reading: '' };
    });
    if (t.timedOut || t.error) return { ok: false, why: `driverCheck: ${t.error}` };
    if (r.status !== 0) {
        const err = String(r.stderr).slice(0, 400);
        return { ok: false, why: `driverCheck: node --check driver.mjs rc ${r.status}: ${err}` };
    }
    return { ok: true, why: '' };
}

// ---- kills ----------------------------------------------------------------------------------------------------------
export function selftestRun(copy) {
    const dir = dirname(copy);
    const r = capSync(BASH, [copy, '--self-test'], { cwd: dir, env: H.rowEnv(join(dir, 'tmp')),
        encoding: 'latin1', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }, SELFTEST_CAP,
    `--self-test of ${copy}`);
    return { status: r.status, stdout: r.stdout };
}
export function killSelftest(copy, label) {
    // stdout only (research run_capped reads 2>&1): root check() echoes there; a check line on stderr -> ERROR
    return attempt(() => {
        const r = selftestRun(copy);
        const s = selftestReading(r.stdout, label);
        if (s.res === null) {
            return { timedOut: false, error: `${s.why} (self-test rc ${r.status})`, res: null, reading: '' };
        }
        return { timedOut: false, error: '', res: s.res, reading: s.reading };
    });
}
export function killData(copy, id, o = {}) {
    return attempt(() => {
        const r = H.runRow(copy, id, o.node ? { node: o.node } : {});
        return { timedOut: false, error: '', res: r.res, reading: r.reading };
    });
}
export function kill(copy, row, o = {}) {
    return row.row.startsWith(SELFTEST) ? killSelftest(copy, row.row.slice(SELFTEST.length))
        : killData(copy, row.row, o);
}
export function runMutant(row, o = {}) {
    const m = attempt(() => ({ timedOut: false, error: '', res: null, reading: '', m: mutate(row, o) }));
    if (m.error) return { verdict: classify(m, row.token), outcome: m, stage: 'mutate' };
    try {
        if (m.m.rc !== 0) {
            const e = { timedOut: false, error: `mutate rc ${m.m.rc}: ${m.m.why}`, res: null, reading: '' };
            return { verdict: classify(e, row.token), outcome: e, stage: 'mutate' };
        }
        const d = driverCheck(m.m.copy, o);
        if (!d.ok) {
            const e = { timedOut: false, error: d.why, res: null, reading: '' };
            return { verdict: classify(e, row.token), outcome: e, stage: 'driverCheck' };
        }
        const k = kill(m.m.copy, row, o);
        return { verdict: classify(k, row.token), outcome: k, stage: 'kill' };
    } finally {
        m.m.done();
    }
}

// ---- runner mutants (R2 = B1b): a private copy of the G3 helper (or of a fixture premise script under it) ---------
export const MODULE_HELPER = 'import-audit-rows.mjs';
const FX_REL = 'fixtures/import-audit';
const FX = join(HERE, 'fixtures', 'import-audit');
export const MODULE_TARGETS = Object.freeze([MODULE_HELPER, `${FX_REL}/check-premises.mjs`,
    `${FX_REL}/assert/premises.mjs`]);
const MODULE_COPIES = Object.freeze([MODULE_HELPER, 'spawn-cap.mjs', 'ia-live.mjs']);
// the 7 killing rows R1 adds to the helper as TEETH_IDS / teethRow (DELTA-B3 MAP, killers marked R1)
export const TEETH_KILLERS = Object.freeze(['NB-runner-no-node', 'merged-premise-teeth', 'pty-unavailable-fails',
    'pty-not-in-effect-fails', 'premise-broken-control', 'PC-cap-inner', 'PC-cap-outer']);
// a real dir dst holding one symlink per entry of src, the names in skip left out
function linkEntries(src, dst, skip) {
    mkdirSync(dst);
    for (const n of readdirSync(src)) if (!skip.includes(n)) symlinkSync(join(src, n), join(dst, n));
}
// '' when `node --check file` exits 0, else the why
function nodeCheck(file, dir) {
    let r = null;
    const t = attempt(() => {
        r = capSync(process.execPath, ['--check', file], { cwd: dir, env: cleanEnv(), encoding: 'latin1',
            stdio: ['ignore', 'pipe', 'pipe'] }, CHECK_CAP, `node --check ${file}`);
        return { timedOut: false, error: '', res: null, reading: '' };
    });
    if (t.timedOut || t.error) return `node --check: ${t.error}`;
    return r.status === 0 ? '' : `node --check rc ${r.status}: ${String(r.stderr).slice(0, 400)}`;
}
export function mutateModule(row) {
    const t = row.target;
    if (!MODULE_TARGETS.includes(t)) {
        return { rc: 5, why: `target [${t}] not allowed, want one of: ${MODULE_TARGETS.join(', ')}`, dir: null,
            url: null, done: () => {} };
    }
    const dir = mkdtempSync(join(tmpdir(), 'ia-mut-'));
    const done = () => rmSync(dir, { recursive: true, force: true });
    try {
        for (const f of MODULE_COPIES) copyFileSync(join(HERE, f), join(dir, f), fsc.COPYFILE_EXCL);
        const fx = join(dir, 'fixtures', 'import-audit');
        mkdirSync(join(dir, 'fixtures'));
        if (t === MODULE_HELPER) {
            symlinkSync(FX, fx);
        } else {
            const rel = t.slice(FX_REL.length + 1);
            linkEntries(FX, fx, ['assert', rel]);
            linkEntries(join(FX, 'assert'), join(fx, 'assert'), rel.startsWith('assert/') ? [rel.slice(7)] : []);
            // EXCL: the target path is a fresh file, never a symlink written through to the live fixture
            copyFileSync(join(FX, rel), join(fx, rel), fsc.COPYFILE_EXCL);
        }
        const file = join(dir, t);
        const url = pathToFileURL(join(dir, MODULE_HELPER)).href;
        const parts = readFileSync(file, 'latin1').split(decode(row.old));
        if (parts.length !== 2) {
            return { rc: 3, why: `anchor matched ${parts.length - 1} times, want 1`, dir, url, done };
        }
        writeFileSync(file, parts.join(decode(row.neu)), 'latin1');
        const why = nodeCheck(file, dir);
        return { rc: why === '' ? 0 : 4, why, dir, url, done };
    } catch (e) {
        done();
        throw e;
    }
}
const errOut = (error) => ({ timedOut: false, error, res: null, reading: '' });
export async function killModule(url, id) {
    return attemptAsync(async () => {
        const m = await import(url);
        let r;
        if (Array.isArray(m.META_IDS) && m.META_IDS.includes(id)) {
            r = await m.metaRow(id, url);
        } else if (TEETH_KILLERS.includes(id)) {
            if (typeof m.teethRow !== 'function') return errOut(`killer ${id}: teethRow missing in module`);
            if (!Array.isArray(m.TEETH_IDS) || !m.TEETH_IDS.includes(id)) {
                return errOut(`killer ${id}: not in the module's TEETH_IDS`);
            }
            r = await m.teethRow(id, url);
        } else {
            return errOut(`killer ${id}: not a META_IDS / TEETH_IDS id`);
        }
        if (r === null || typeof r !== 'object' || typeof r.pass !== 'boolean') {
            return errOut(`killer ${id}: the row returned no { pass: boolean, detail }`);
        }
        return { timedOut: false, error: '', res: r.pass ? 'pass' : 'fail', reading: String(r.detail) };
    });
}
export async function runRunnerMutant(row) {
    const m = attempt(() => ({ timedOut: false, error: '', res: null, reading: '', m: mutateModule(row) }));
    if (m.error) return { verdict: classify(m, row.token), outcome: m, stage: 'mutate' };
    try {
        if (m.m.rc !== 0) {
            const e = errOut(`mutateModule rc ${m.m.rc}: ${m.m.why}`);
            return { verdict: classify(e, row.token), outcome: e, stage: 'mutate' };
        }
        const k = await killModule(m.m.url, row.row);
        return { verdict: classify(k, row.token), outcome: k, stage: 'kill' };
    } finally {
        m.m.done();
    }
}

// ---- major gate (D-3: C-REFUSELEG; the reason is the cli MUTSKIP text, :545-546) -----------------------------------
export const MUTSKIP_TPL = 'C-REFUSELEG: major ${IA_MAJOR} is a refusal leg (mutant rows run on 24 / 26 / 27 only)';
export function majorGate(major = IA_MAJOR) {
    return iaRefusal(major) === null ? false : MUTSKIP_TPL.split('${IA_MAJOR}').join(String(major));
}

// ---- cli T5 mutants (copied from test/import-audit-cli.test.mjs :547-563) + D-8 non-double-count ------------------
export const CLI_T22 = 'Node 22: trackPromises unsupported, the PromiseHook guard cannot hold';
const ARM22 = `  22) die "${CLI_T22}" ;;\n`;
const ARMOK = '  24|26|27) ;;\n';
const ARMN = '  *) die "Node $NODE_MAJOR: not a measured major for import-audit (24, 26, 27)" ;;\n';
export const CLI_MUTS = Object.freeze({
    'M-MAJ': Object.freeze([[ARMOK + ARMN, '  *) [[ $NODE_MAJOR -ge 24 ]] || die "Node $NODE_MAJOR: not a measured '
        + 'major for import-audit (24, 26, 27)" ;;\n']]),
    'M-22': Object.freeze([[ARM22, '']]),
    'M-ORD': Object.freeze([[ARM22 + ARMOK + ARMN, ARMOK + ARMN + ARM22]]),
    'M-EF': Object.freeze([['[[ "$NODE_C" -ef "$NODE_RES" ]]', '[[ -e "$NODE_C" ]]'],
        ['[[ "$MOD_ABS" -ef "$MOD" ]]', '[[ -e "$MOD_ABS" ]]']]),
});
// the cli source lines D-8 binds verbatim (each exactly once in the cli file)
export const CLI_LINES = Object.freeze([
    "const T22 = 'Node 22: trackPromises unsupported, the PromiseHook guard cannot hold';",
    'const ARM22 = `  22) die "${T22}" ;;\\n`;',
    "const ARMOK = '  24|26|27) ;;\\n';",
    "const ARMN = '  *) die \"Node $NODE_MAJOR: not a measured major for import-audit (24, 26, 27)\" ;;\\n';",
    "const PLAN_KILL = { 'M-MAJ': ['V-25', 'V-28'], 'M-22': ['V-22'], 'M-ORD': ['V-22'], 'M-EF': ['M-11', 'N-13'] };",
]);
// edits applied in order, each exactly once -> { text, why }
export function applyEdits(text, edits) {
    let t = text;
    for (const [a, b] of edits) {
        const p = t.split(a);
        if (p.length !== 2) return { text: null, why: `anchor ${JSON.stringify(a)} matched ${p.length - 1} times` };
        t = p.join(b);
    }
    return { text: t, why: '' };
}
export function cliDoubleCounts(rows, rootText) {
    const bad = [];
    const cli = [];
    for (const [cid, edits] of Object.entries(CLI_MUTS)) {
        const m = applyEdits(rootText, edits);
        if (m.text === null) bad.push(`cli ${cid}: ${m.why} in the root`);
        cli.push([cid, edits, m.text]);
    }
    for (const r of rows) {
        if (Object.hasOwn(CLI_MUTS, r.id)) bad.push(`${r.id}: the id is a cli mutant id (double-counts cli ${r.id})`);
        const o = decode(r.old), n = decode(r.neu);
        const m = applyEdits(rootText, [[o, n]]);
        if (m.text === null) bad.push(`${r.id}: old text ${m.why} in the root, want 1`);
        for (const [cid, edits, ct] of cli) {
            const dc = `${r.id} double-counts cli ${cid}`;
            if (edits.some(([a, b]) => a === o && b === n)) bad.push(`${dc}: same (old, new)`);
            if (m.text !== null && ct !== null && m.text === ct) bad.push(`${dc}: same bytes`);
        }
    }
    return bad;
}
const countLine = (text, line) => `\n${text}\n`.split(`\n${line}\n`).length - 1;
export function cliDrift(cliText) {
    const bad = [];
    for (const l of CLI_LINES) {
        const n = countLine(cliText, l);
        if (n !== 1) bad.push(`cli line found ${n} times, want 1: ${l}`);
    }
    const tpl = `\`${MUTSKIP_TPL}\``;
    const nt = cliText.split(tpl).length - 1;
    if (nt !== 1) bad.push(`cli MUTSKIP reason found ${nt} times, want 1: ${tpl}`);
    // the whole T5 block, evaluated from the cli text, must equal CLI_MUTS (a copy that cannot drift silently)
    const a = cliText.indexOf('\nconst ARM22 = ');
    const p = cliText.indexOf('\nconst PLAN_KILL = ', a + 1);
    const e = p < 0 ? -1 : cliText.indexOf('\n', p + 1);
    if (a < 0 || e < 0) return [...bad, 'cli T5 block (const ARM22 .. const PLAN_KILL) not found'];
    let got;
    try {
        got = new Function('T22', `${cliText.slice(a + 1, e)}\nreturn { MUTS, PLAN_KILL };`)(CLI_T22);
    } catch (err) {
        return [...bad, `cli T5 block does not evaluate: ${err.message}`];
    }
    const want = Object.keys(CLI_MUTS).sort().join(',');
    if (Object.keys(got.MUTS).sort().join(',') !== want) {
        bad.push(`cli MUTS keys [${Object.keys(got.MUTS)}] != [${want}]`);
    }
    if (Object.keys(got.PLAN_KILL).sort().join(',') !== want) {
        bad.push(`cli PLAN_KILL keys [${Object.keys(got.PLAN_KILL)}] != [${want}]`);
    }
    for (const [cid, m] of Object.entries(got.MUTS)) {
        const ed = m.edits ?? [[m.from, m.to]];
        if (JSON.stringify(ed) !== JSON.stringify(CLI_MUTS[cid])) bad.push(`cli ${cid} edits differ from CLI_MUTS`);
    }
    return bad;
}
