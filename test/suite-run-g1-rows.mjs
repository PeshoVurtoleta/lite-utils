// test/suite-run-g1-rows.mjs -- helpers for test/suite-run-g1.test.mjs (lane S, PLAN-G1 ASSERTIONS 1-4). No test()
//    here.
// Oracle = PLAN-G1 SPEC / ASSERTIONS, PROPOSAL A1-A10 and the lane-S coder brief "Contract details", never the
//    runner code.
// The runner root is PKG/suite-run.sh, or the file named by env SUITE_RUN_ROOT (the orchestrator aims it at a
//    frozen draft).
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync, realpathSync }
    from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { capSync } from './spawn-cap.mjs';

export const PKG = dirname(dirname(fileURLToPath(import.meta.url)));
export const ROOT = process.env.SUITE_RUN_ROOT || join(PKG, 'suite-run.sh');
export const US = '\x1f';
export const TOOLS7 = ['allocation-diff', 'bytecode-budget', 'code-size-diff', 'deopt-diff', 'ic-diff',
    'inlining-budget-diff', 'shape-diff'];
export const ALL8 = [...TOOLS7, 'import-audit'];

// a fake tool: logs one ledger line (tool, argv US-joined, ME, TMPDIR, stdin state, TMPDIR exists, pid), then
//    replays the
// control files <ctl>/<tool>.{out,err,rc,mode}. mode grand = a grandchild `sleep 300` then wait; grandterm =
//    ignores TERM.
const FAKE = [
    '#!/bin/bash',
    't=$(basename "$0" .sh)',
    'c=$SRG1_CTL/$t',
    'av=; f=1',
    'for x in "$@"; do if [ $f = 1 ]; then f=0; else av=$av$(printf "\\037"); fi; av=$av$x; done',
    'IFS= read -r -t 2 _l; r=$?',
    'case $r in 0) s=data;; 1) s=eof;; *) s=open;; esac',
    'd=n; [ -d "${TMPDIR-}" ] && d=y',
    'printf "%s\\t%s\\tME=%s\\tTMPDIR=%s\\tSTDIN=%s\\tDIR=%s\\tPID=%s\\n" "$t" "$av" "${ME-<unset>}" ' +
        '"${TMPDIR-<unset>}" "$s" "$d" "$$" >> "$SRG1_LEDGER"',
    'mode=plain; [ -f "$c.mode" ] && mode=$(cat "$c.mode")',
    'case $mode in',
    '  grand) sleep 300 & echo $! >> "$SRG1_LEDGER.pids"; wait;;',
    '  grandterm) trap "" TERM; sleep 300 & echo $! >> "$SRG1_LEDGER.pids"; while :; do sleep 1; done;;',
    "  termsame) trap 'cat \"$c.out\"; exit 0' TERM; sleep 300 & echo $! >> \"$SRG1_LEDGER.pids\"; wait; exit 0;;",
    'esac',
    '[ -f "$c.out" ] && cat "$c.out"',
    '[ -f "$c.err" ] && cat "$c.err" >&2',
    'rc=0; [ -f "$c.rc" ] && rc=$(cat "$c.rc")',
    'exit "$rc"',
    '',
].join('\n');

// a conforming report: head, blank line, body, blank line, VERDICT line (A5)
export const OK = (w, body = 'body line') => `head line\n\n${body}\n\nVERDICT ${w}\n`;

export function cleanEnv(extra = {}) {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_') || k.startsWith('npm_')) e[k] = undefined;
    for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS',
        'NODE_TEST_CONTEXT', 'TMPDIR', 'ME', 'POSIXLY_CORRECT', 'SHELLOPTS', 'BASH_ENV', 'ENV', 'CDPATH']) {
        e[k] = undefined;
    }
    return { ...e, ...extra };   // undefined, never a bare delete: node re-adds NODE_V8_COVERAGE otherwise
}

export function mkEnv() {
    const d = realpathSync(mkdtempSync(join(tmpdir(), 'srg1-')));
    const e = { d, pkg: join(d, 'pkg'), tools: join(d, 'tools'), ctl: join(d, 'ctl'), rtmp: join(d, 'rtmp'),
        base: join(d, 'base'), ledger: join(d, 'ledger.txt') };
    for (const p of [e.pkg, e.tools, e.ctl, e.rtmp]) mkdirSync(p, { recursive: true });
    mkdirSync(join(e.pkg, 'bench', 'lite'), { recursive: true });
    for (const t of ALL8) {
        writeFileSync(join(e.tools, `${t}.sh`), FAKE);
        setTool(e, t, { out: OK('SAME') });
    }
    e.cleanup = () => rmSync(d, { recursive: true, force: true });
    return e;
}

export function setTool(e, t, { out = '', err = null, rc = 0, mode = null } = {}) {
    const c = join(e.ctl, t);
    writeFileSync(`${c}.out`, out);
    if (err === null) rmSync(`${c}.err`, { force: true }); else writeFileSync(`${c}.err`, err);
    writeFileSync(`${c}.rc`, String(rc));
    if (mode === null) rmSync(`${c}.mode`, { force: true }); else writeFileSync(`${c}.mode`, mode);
}

export function mkPair(e, name, conf) {
    const p = join(e.pkg, 'bench', 'lite', name);
    mkdirSync(p, { recursive: true });
    writeFileSync(join(p, 'before.mjs'), 'export default 1;\n');
    writeFileSync(join(p, 'after.mjs'), 'export default 2;\n');
    writeFileSync(join(p, 'lite.conf'), conf);
    return p;
}

export const std = (e, extra = []) => ['--tools', e.tools, '--node', '/bin/sh', '--baseline', e.base, ...extra, e.pkg];

export function run(e, args, what, cap = 30000, group = false) {
    const env = cleanEnv({ TMPDIR: e.rtmp, SRG1_LEDGER: e.ledger, SRG1_CTL: e.ctl, ME: 'm9' });
    const t0 = Date.now();
    const o = { encoding: 'utf8', env, cwd: e.d, maxBuffer: 1 << 24,
        input: 'caller stdin line\n' };
    if (group) o.group = true;
    const r = capSync('bash', [ROOT, ...args], o, cap, what);
    r.wall = Date.now() - t0;
    r.outLines = r.stdout.split('\n');
    if (r.outLines[r.outLines.length - 1] === '') r.outLines.pop();
    r.errLines = r.stderr.split('\n');
    if (r.errLines[r.errLines.length - 1] === '') r.errLines.pop();
    return r;
}

export function readLedger(e) {
    if (!existsSync(e.ledger)) return null;
    return readFileSync(e.ledger, 'utf8').split('\n').filter((l) => l !== '').map((l) => {
        const f = l.split('\t');
        const g = (k) => f.find((x) => x.startsWith(`${k}=`)).slice(k.length + 1);
        return { tool: f[0], argv: f[1].split(US), me: g('ME'), tmpdir: g('TMPDIR'), stdin: g('STDIN'), dir: g('DIR'),
            pid: Number(g('PID')) };
    });
}

export const readPids = (e) => (existsSync(`${e.ledger}.pids`)
    ? readFileSync(`${e.ledger}.pids`, 'utf8').split('\n').filter((l) => l !== '').map(Number) : []);

export const workLeft = (e) => readdirSync(e.rtmp).filter((n) => n.startsWith('suite-run.'));

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// true once kill(pid, 0) answers ESRCH, polling up to ~2 s (a reaped process leaves the table a moment after the kill)
export async function gone(pid) {
    for (let i = 0; i < 40; i++) {
        try { process.kill(pid, 0); } catch (err) { return err.code === 'ESRCH'; }
        await sleep(50);
    }
    return false;
}
