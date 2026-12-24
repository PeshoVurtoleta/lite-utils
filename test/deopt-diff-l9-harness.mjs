// test/deopt-diff-l9-harness.mjs -- runs ../deopt-diff.sh on canned trace text through a fake node. Holds no tests. An import
// writes nothing and starts nothing: the one temp dir (dd-l9-*) is made on first use and removed on exit / SIGINT / SIGTERM.
//
//   ENV              process.env without the variables that reach node or git; NODE_V8_COVERAGE is set to undefined, not
//                    deleted (node's child_process puts a missing key back)
//   SCRIPT, FIX      ../deopt-diff.sh; the captures in test/fixtures/deopt-diff/node-26.8.2
//   CAP, skip        the cap of one run in ms; the `skip` value of every row (POSIX hosts only)
//   fixture(name)    the text of FIX/<name>
//   side(text)       -> { dir, driver }: a NEW dir with an empty driver.js and trace.txt = text. Equal texts still get two dirs
//   run(script, fn, before, after, extraEnv = {})  before / after = side() results
//                    -> { status, out, err, spawns }; spawns = one argv string per start of the fake node. cwd and TMPDIR are
//                    new and must be empty after the run. The fake's path never changes, so two scripts run on the same two
//                    sides print the same header
//   variant(name, edits, base = SCRIPT)  -> path of a copy of base; each [from, to] of edits must match exactly once
//   broken(r)        null when r ended with a verdict and no shell / awk error on stderr, else the reason. A mutant whose
//                    run is broken is never a kill (bash 3.2 can end 0 after a parse error, so the text decides, not status)
//   lastLine(out)    the last line that is not blank
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nulTmpDir } from './nul-awk.mjs';
import { capSync } from './spawn-cap.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const SCRIPT = join(HERE, '..', 'deopt-diff.sh');
export const FIX = join(HERE, 'fixtures', 'deopt-diff', 'node-26.8.2');
export const CAP = 120000;
export const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
export const ENV = { ...process.env };
for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'GIT_EDITOR', 'GIT_SEQUENCE_EDITOR',
    'EDITOR', 'VISUAL']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;

const OPTIONS = join(HERE, 'fixtures', 'v8flags', 'v8-options.v26.8.2.txt');
const quote = (s) => `'${s.split("'").join("'\\''")}'`;
let made = null;
function root() {
    if (made) return made;
    const dir = nulTmpDir('dd-l9-');
    const fake = join(dir, 'node');
    const log = join(dir, 'spawns.log');
    writeFileSync(fake, `#!/bin/sh\necho "$*" >> ${quote(log)}\ncase "$1" in\n--version) echo v26.8.2; exit 0 ;;\n`
        + `--v8-options) exec cat ${quote(OPTIONS)} ;;\nesac\nexec cat ./trace.txt\n`);
    chmodSync(fake, 0o755);
    made = { dir, fake, log };
    return made;
}

export function fixture(name) { return readFileSync(join(FIX, name), 'utf8'); }

export function side(text) {
    const dir = mkdtempSync(join(root().dir, 'side-'));
    const driver = join(dir, 'driver.js');
    writeFileSync(driver, '');
    writeFileSync(join(dir, 'trace.txt'), text);
    return { dir, driver };
}

export function run(script, fn, before, after, extraEnv = {}) {
    const { dir, fake, log } = root();
    const priv = mkdtempSync(join(dir, 'run-'));
    const cwd = join(priv, 'cwd');
    const tmp = join(priv, 'tmp');
    mkdirSync(cwd);
    mkdirSync(tmp);
    writeFileSync(log, '');
    try {
        const r = capSync('bash', [script, '--fn', fn, '--node', fake, before.driver, after.driver],
            { cwd, encoding: 'utf8', env: { ...ENV, ...extraEnv, TMPDIR: tmp } }, CAP, `deopt-diff.sh --fn ${fn} (canned)`);
        assert.deepEqual([readdirSync(cwd), readdirSync(tmp)], [[], []], 'the run left files in its cwd or TMPDIR');
        const spawns = readFileSync(log, 'utf8').split('\n').filter(Boolean);
        return { status: r.status, out: r.stdout, err: r.stderr, spawns };
    } finally {
        rmSync(priv, { recursive: true, force: true });
    }
}

export function variant(name, edits, base = SCRIPT) {
    let src = readFileSync(base, 'utf8');
    for (const [from, to] of edits) {
        const n = src.split(from).length - 1;
        assert.equal(n, 1, `mutant ${name}: anchor must match exactly once, matched ${n}`);
        src = src.replace(from, () => to);
    }
    const p = join(mkdtempSync(join(root().dir, 'mut-')), `${name}.sh`);
    writeFileSync(p, src);
    chmodSync(p, 0o755);
    return p;
}

export function lastLine(out) {
    const l = out.split('\n').filter((x) => x.trim() !== '');
    return l.length ? l[l.length - 1] : '';
}

const BROKEN = /syntax error|unexpected (?:EOF|end of file)|unterminated|command not found|unbound variable|bad substitution|awk: (?!.*warning)/i;
export function broken(r) {
    const bad = r.err.split('\n').filter((l) => BROKEN.test(l));   // gawk: the source line first, `^ syntax error` on the next
    if (bad.length > 0) return `broken build: ${bad.join(' | ')}`;
    return /^VERDICT (?:SAME|DIFF|NO-VERDICT)$/.test(lastLine(r.out)) ? null : `broken build: no verdict line (exit ${r.status})`;
}
