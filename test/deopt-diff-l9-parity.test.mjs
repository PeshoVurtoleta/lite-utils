// test/deopt-diff-l9-parity.test.mjs -- on traces without an invalidation of --fn, ../deopt-diff.sh must report what it
// reported before it read invalidations. ORACLE: the script at d630dbe (from the git history, sha256 checked), run on the same
// two dirs; its stdout, with only the new wording filled in (`expected` below), must equal ours byte for byte, exit code
// included. The traces are the captures in test/fixtures/deopt-diff/node-26.8.2, served by a fake node
// (deopt-diff-l9-harness.mjs), so every row gives the same answer on every node. TIER: DETERMINISTIC.
// Teeth, on every pair: the unedited old report is not ours; the lines that differ are the counts lines and the verdict line of
// --fn, no other; Mp, a copy with one space less in the `tier` line, is not equal, and by that line alone.
// Without that commit (a shallow clone, no .git) the pairs are red when CI is 'true' and a named skip elsewhere.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ENV, SCRIPT, broken, fixture, lastLine, run, side, skip, variant } from './deopt-diff-l9-harness.mjs';
import { nulTmpDir } from './nul-awk.mjs';
import { capSync } from './spawn-cap.mjs';

beforeEach(() => new Promise((r) => setImmediate(r)));

const OLD = 'd630dbe:deopt-diff.sh';
const OLD_SHA8 = 'fc66f071';
const CI_STRICT = process.env.CI === 'true';
const GIT_ENV = { ...ENV };
for (const k of Object.keys(GIT_ENV)) if (k.startsWith('GIT_')) delete GIT_ENV[k];
const git = (...args) => capSync('git', args, { cwd: dirname(SCRIPT), env: GIT_ENV, maxBuffer: 1 << 26 }, 30000, `git ${args[0]} ${OLD}`);
const missing = !skip && git('cat-file', '-e', OLD).status !== 0 ? `${OLD} is not in the git history here` : false;
const pairSkip = skip || (CI_STRICT ? false : missing);

let oldPath = null;
function oldScript() {
    if (missing) assert.fail(`${missing} (CI=true: a history row fails, never skips)`);
    if (oldPath) return oldPath;
    const r = git('show', OLD);
    assert.equal(r.status, 0, String(r.stderr));
    assert.equal(createHash('sha256').update(r.stdout).digest('hex').slice(0, 8), OLD_SHA8, `${OLD} is not the pinned script`);
    const p = join(nulTmpDir('dd-l9-old-'), 'deopt-diff.sh');
    writeFileSync(p, r.stdout);
    chmodSync(p, 0o755);
    oldPath = p;
    return p;
}

// the old report in the new wording: `, 0 invalidation(s)` ends each counts line, and the verdict line names both counts
function expected(out, fn) {
    return out.split('\n').map((l) => {
        if (!l.startsWith(`  ${fn}: `)) return l;
        if (/: (?:before|after ) \d+ optimized compile\(s\).*, \d+ deopt\(s\)$/.test(l)) return `${l}, 0 invalidation(s)`;
        return l.replace(/\(before (\d+) \| after (\d+)\)$/,
            (_, b, a) => `(before ${b} deopt(s), 0 invalidation(s) | after ${a} deopt(s), 0 invalidation(s))`);
    }).join('\n');
}
function changed(a, b) {
    const x = a.split('\n');
    const y = b.split('\n');
    assert.equal(x.length, y.length, `line counts differ\n${a}\n${b}`);
    return y.filter((l, i) => l !== x[i]);
}

const TIER = 'say "tier    REPORTED';
const VERDICTS = ['SAME', 'DIFF', 'NO-VERDICT'];
// [before, after, --fn, exit]
const PAIRS = [
    ['deopt', 'mono', 'add', 1],
    ['deopt', 'deopt', 'add', 0],
    ['mono', 'mono', 'add', 0],
    ['c-inlined', 'c-inlined', 'outer', 0],
    ['e-getter', 'e-getter', 'get value', 0],
    ['d-osr', 'd-osr', 'loopFn', 0],
    ['f-marks', 'mono', 'add', 0],
    ['mono', 'mono', 'nosuch', 2],
];
for (const [b, a, fn, exit] of PAIRS) {
    test(`parity ${b} | ${a}, --fn '${fn}': the d630dbe report in the new wording, exit ${exit}`, { skip: pairSkip }, () => {
        const old = oldScript();
        const sides = [side(fixture(`${b}.txt`)), side(fixture(`${a}.txt`))];
        const was = run(old, fn, ...sides);
        const now = run(SCRIPT, fn, ...sides);
        const mp = run(variant('Mp', [[TIER, 'say "tier   REPORTED']]), fn, ...sides);
        for (const [who, r] of [['old', was], ['new', now], ['Mp', mp]]) {
            assert.equal(broken(r), null, `${who}\n${r.out}${r.err}`);
            assert.equal(r.status, exit, `${who}\n${r.out}`);
            assert.equal(lastLine(r.out), `VERDICT ${VERDICTS[exit]}`, `${who}\n${r.out}`);
            assert.equal(r.spawns.length, 8, `${who}: ${r.spawns.join(' ; ')}`);
        }
        assert.equal(now.out, expected(was.out, fn));
        // teeth
        const head = [`  ${fn}: before `, `  ${fn}: after  `, ...(exit === 2 ? [] : [`  ${fn}: ${VERDICTS[exit]} -- `])];
        const diff = changed(was.out, now.out);
        assert.deepEqual(diff.map((l, i) => l.startsWith(head[i] ?? '\n')), head.map(() => true), `lines that differ:\n${diff.join('\n')}`);
        const tier = changed(expected(was.out, fn), mp.out);
        assert.deepEqual(tier.map((l) => l.slice(0, 16)), ['tier   REPORTED:'], `Mp must differ in the tier line alone:\n${tier.join('\n')}`);
    });
}

// ---- planted controls: a copy that does not parse is a broken build, never a kill --------------------------------------------
for (const plant of ['if then', 'syntax error here;']) {
    test(`control: \`${plant}\` in a copy is reported as a broken build`, { skip }, () => {
        const s = side(fixture('mono.txt'));
        const r = run(variant('planted', [[TIER, `${plant}\n${TIER}`]]), 'add', s, s);
        assert.match(String(broken(r)), /^broken build: .*(syntax error|syntax: command not found)/i, `exit ${r.status}\n${r.out}${r.err}`);
    });
}
