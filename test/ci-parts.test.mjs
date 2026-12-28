// test/ci-parts.test.mjs -- the test files run in parts on GitHub (matrix.part = K/N): every part has a job, and the
// parts together are all files. DETERMINISTIC; P1 to P3 read text, P4 runs node on five one-line files.
//   P1 ci.yml and nightly.yml: every os x node has the parts 1/N .. N/N, each once; N = 2 on both systems.
//   P2 the step `npm test`: its exact text, the same in both files, without an if:.
//   P3 the command that step makes from package.json: the "test" script plus one --test-shard, nothing else.
//   P4 node --test-shard on this node: 1/2 and 2/2 share no file and miss none; 1/1 is every file.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { matrixJobs, jobNames } from './ci-matrix.mjs';
import { capSync } from './spawn-cap.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WF = ['.github/workflows/ci.yml', '.github/workflows/nightly.yml'];
const TEXT = Object.fromEntries(WF.map((f) => [f, readFileSync(join(ROOT, f), 'utf8')]));
const WANT = {
    [WF[0]]: { legs: ['ubuntu-latest', 'macos-latest'].flatMap((o) => ['22', '24', '26', '26.8.2'].map((n) => `${o} ${n}`)), jobs: 16 },
    [WF[1]]: { legs: ['ubuntu-latest', 'macos-latest'].flatMap((o) => ['latest', '22'].map((n) => `${o} ${n}`)), jobs: 8 },
};
const PARTS = { 'ubuntu-latest': ['1/2', '2/2'], 'macos-latest': ['1/2', '2/2'] };
function sub(text, from, to) {
    assert.equal(text.split(from).length - 1, 1, `anchor must match exactly once: ${JSON.stringify(from)}`);
    return text.split(from).join(to);
}

// one workflow -> problems of its parts
function partProblems(file, yaml) {
    const legs = new Map();
    for (const j of matrixJobs(yaml)) {
        const k = `${j.os} ${j.node}`;
        legs.set(k, [...(legs.get(k) ?? []), j.part]);
    }
    const p = [];
    for (const k of WANT[file].legs) if (!legs.has(k)) p.push(`${k}: no job`);
    for (const [k, parts] of legs) {
        if (!WANT[file].legs.includes(k)) p.push(`${k}: not a leg`);
        const want = PARTS[k.split(' ')[0]] ?? [];
        if ([...parts].sort().join(' ') !== want.join(' ')) p.push(`${k}: parts ${parts.join(' ')}, want ${want.join(' ')}`);
    }
    return p;
}
for (const f of WF) {
    test(`P1 ${f}: every os x node runs all its parts, each once`, () => {
        assert.deepEqual(partProblems(f, TEXT[f]), []);
        const names = jobNames(TEXT[f]);
        assert.equal(names.length, WANT[f].jobs);
        assert.equal(new Set(names).size, names.length, 'two jobs with one name');
    });
    test(`P1 controls ${f}: a part less, a part twice, another N, the whole suite too, an exclude line, an OS less`, () => {
        const y = TEXT[f];
        const n = WANT[f].legs.length / 2;
        const LIST = "part: ['1/2', '2/2']\n";
        const U = "          - { os: ubuntu-latest, part: '2/2' }\n";
        const M = "          - { os: macos-latest, part: '2/2' }\n";
        const EXCLUDE = `${LIST}        exclude:\n`;
        const cases = [
            ['a part less', sub(y, LIST, "part: ['1/2']\n"), 2 * n, /^\S+ \S+: parts 1\/2, want 1\/2 2\/2$/],
            ['a part twice', sub(y, LIST, "part: ['1/2', '2/2', '2/2']\n"), 2 * n, /: parts 1\/2 2\/2 2\/2, want /],
            ['another N', sub(y, LIST, "part: ['1/2', '2/2', '2/3']\n"), 2 * n, / 2\/3, want /],
            ['the whole suite too', sub(y, LIST, "part: ['1/1', '1/2', '2/2']\n"), 2 * n, /: parts 1\/1 1\/2 2\/2, want /],
            ['an exclude line, ubuntu', sub(y, LIST, EXCLUDE + U), n, /^ubuntu-latest \S+: parts 1\/2, want 1\/2 2\/2$/],
            ['an exclude line, macOS', sub(y, LIST, EXCLUDE + M), n, /^macos-latest \S+: parts 1\/2, want 1\/2 2\/2$/],
            ['an exclude line after a comment', sub(y, LIST, `${EXCLUDE}${U}      # note\n${M}`), 2 * n,
                /^\S+ \S+: parts 1\/2, want 1\/2 2\/2$/],
            ['an OS less', sub(y, 'os: [ubuntu-latest, macos-latest]', 'os: [ubuntu-latest]'), n, /^macos-latest \S+: no job$/],
        ];
        for (const [label, text, count, re] of cases) {
            const p = partProblems(f, text);
            assert.equal(p.length, count, `${label}: ${p.join('\n')}`);
            for (const x of p) assert.match(x, re, label);
        }
        for (const [label, text, re] of [
            ['an include:', sub(y, LIST, `${LIST}        include: [{ os: x }]\n`), /a matrix line it does not read/],
            ['an exclude line that drops nothing', sub(y, LIST, EXCLUDE + M + M), /drops no job/],
            ['an exclude line after a blank line', sub(y, LIST, `${EXCLUDE}${U}\n${M}`),
                /a matrix line it does not read/],
            ['no matrix', sub(y, '      matrix:\n', '      matrx:\n'), /no matrix/],
        ]) assert.throws(() => partProblems(f, text), re, label);
    });
}

// ---- P2, P3 ----
const EXPR = "require('./package.json').scripts.test.replace(/^node --test /, '$&--test-shard=${{ matrix.part }} ')";
const STEP = ['      - name: npm test', '        run: |', `          cmd=$(node -p "${EXPR}")`, '          echo "$cmd"',
    '          npm exec -c "$cmd"', ''].join('\n');
// the step up to the next step, without comment lines; a blank line does not end it
const npmStep = (y) => /^ {6}- name: npm test\n(?:(?! {6}- ).*\n)*/m.exec(y)?.[0].replace(/^ *#.*\n/gm, '');
test('P2 the step "npm test" of ci.yml and nightly.yml: exactly one, its exact text', () => {
    for (const f of WF) {
        assert.equal(TEXT[f].split('- name: npm test\n').length - 1, 1, f);
        assert.equal(npmStep(TEXT[f]), STEP, f);
        assert.match(TEXT[f], /^defaults:\n {2}run:\n {4}shell: bash\n/m, `${f}: bash -e ends the step when node -p fails`);
    }
});
test('P2 controls: an if:, a continue-on-error: and the whole suite in every part are red', () => {
    for (const f of WF) {
        for (const [from, to] of [['          npm exec -c "$cmd"\n', '          npm exec -c "$cmd"\n        if: false\n'],
            ['          npm exec -c "$cmd"\n', '          npm exec -c "$cmd"\n        continue-on-error: true\n'],
            ['          npm exec -c "$cmd"\n', '          npm exec -c "$cmd"\n\n        if: false\n'],
            ['          npm exec -c "$cmd"\n', '          npm exec -c "$cmd"\n      # note\n        if: false\n'],
            ['          npm exec -c "$cmd"\n', '          npm test\n']]) assert.notEqual(npmStep(sub(TEXT[f], from, to)), STEP, to);
    }
});
const SCRIPT = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts.test;
// what bash hands to node -p: inside its double quotes `$&` stays, `$(`, `${` and a backtick would not
function commandFor(part, cwd = ROOT) {
    const js = EXPR.replace('${{ matrix.part }}', () => part);
    const r = capSync('bash', ['-c', `node -p "${js}"`], { cwd, encoding: 'utf8',
        env: { ...process.env, PATH: `${dirname(process.execPath)}:${process.env.PATH}` } }, 60000, 'node -p');
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trimEnd();
}
test('P3 the command of part K/N is the "test" script plus --test-shard=K/N, nothing else', () => {
    for (const part of ['1/1', '1/2', '2/2']) {
        const got = commandFor(part);
        assert.equal(got.split(`--test-shard=${part} `).length - 1, 1, got);
        assert.equal(got.replace(`--test-shard=${part} `, ''), SCRIPT);
        assert.ok(got.startsWith(`node --test --test-shard=${part} --`), got);
    }
});

// ---- P4 ----
const DIR = mkdtempSync(join(tmpdir(), 'cip-'));
after(() => rmSync(DIR, { recursive: true, force: true }));
const FILES = ['a', 'b', 'c', 'd', 'e'];
for (const n of FILES) writeFileSync(join(DIR, `${n}.test.mjs`), `import { test } from 'node:test'; test('file ${n}', () => {});\n`);
function shard(part) {
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;   // from our own runner: it would make the nested run a file child
    const r = capSync(process.execPath, ['--test', `--test-shard=${part}`, '--test-reporter=tap', '*.test.mjs'],
        { cwd: DIR, env, encoding: 'utf8' }, 120000, `node --test-shard=${part}`);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return [...r.stdout.matchAll(/^ *ok \d+ - file (\w)$/gm)].map((m) => m[1]).sort();
}
test('P4 the parts 1/2 and 2/2 are all files, none twice; 1/1 is all files', () => {
    const [one, two] = [shard('1/2'), shard('2/2')];
    assert.ok(one.length > 0 && two.length > 0, `${one} | ${two}`);
    assert.deepEqual([...one, ...two].sort(), FILES);
    assert.deepEqual(shard('1/1'), FILES);
});
