// test/nightly-verdict.test.mjs -- .github/nightly-verdict.mjs, the script of the last job of nightly.yml
// (Q-W1223-NORUNNER (a)). DETERMINISTIC, no network: ask() gets a fake fetch, a run of the script a preloaded one.
//   W1 the matrix and the name: template of nightly.yml give exactly LEGS, both ways.
//   W2 the text of the job `verdict`.
//   J1 four real answers of the GitHub API (test/fixtures/nightly-verdict/, bytes as received, sha256 pinned). They are
//      from the time of four legs; today() gives them the eight names of now (every leg is two jobs since then).
//   J2 planted answers: a real one, parsed, with ONE edit; exit code and the whole result sentence.
//   J3 must-fail: variants of the script, one exact replacement each, and the J2 rows each one turns red, by exit
//      code; a planted broken build has to fail as a load error, not as a red row.
//   A1.. ask(): the order, number and options of the requests, the pauses, no token in what it returns.
//   E1.. the script as a process: exit codes, output, summary file, malformed variables, a throw inside main.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { jobNames } from './ci-matrix.mjs';
import { capSync } from './spawn-cap.mjs';
import * as live from '../.github/nightly-verdict.mjs';

const { LEGS, judge, ask } = live;
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);
const SCRIPT = join(ROOT, '.github', 'nightly-verdict.mjs');
const FIX = join(HERE, 'fixtures', 'nightly-verdict');
const CAP = 60000;
const TOKEN = 'ghs_PLANTEDtoken0123456789';
const TMP = mkdtempSync(join(tmpdir(), 'nv-'));
after(() => rmSync(TMP, { recursive: true, force: true }));
let seq = 0;
function dir() { const d = join(TMP, String(++seq)); mkdirSync(d); return d; }

const [UL, UL2, U22, U222, ML, ML2, M22, M222] = ['nightly (ubuntu-latest, node latest, part 1/2)',
    'nightly (ubuntu-latest, node latest, part 2/2)', 'nightly (ubuntu-latest, node 22, part 1/2)',
    'nightly (ubuntu-latest, node 22, part 2/2)', 'nightly (macos-latest, node latest, part 1/2)',
    'nightly (macos-latest, node latest, part 2/2)', 'nightly (macos-latest, node 22, part 1/2)',
    'nightly (macos-latest, node 22, part 2/2)'];
const REAL = {
    noMacLatest: ['run-51321132606.json', 'b521fbb1ea6bb37eb4d29e7bee7db2a30e427a95ee1e71c7b497734124446585'],
    noMac22: ['run-51575548720.json', 'b35d7ce717d40a618bfe761cab41f1cf52deb836481d9f031ac2c1389b00f41e'],
    red: ['run-50611581467.json', '1d443586b36e38198155cad2b4852c9674d4dacbca2b2a7e0ca51a42c489b61e'],
    green: ['run-50794226391.json', '1c553d79b807b415c4ddb21e764125817e901cbccef01cec0e0215ada68827ea'],
};
// a real answer with the names of now: every job becomes part 1/2, and its part 2/2 is planted, a copy of the ubuntu
// node 22 job, which is green in all four answers
function today(text) {
    const d = JSON.parse(text);
    const was = d.jobs;
    assert.equal(was.length, 4);
    assert.equal(d.total_count, 4);
    const u22 = was.find((j) => j.name === 'nightly (ubuntu-latest, node 22)');
    d.jobs = was.flatMap((j) => {
        const named = (k) => j.name.replace(/\)$/, `, part ${k})`);
        return [{ ...j, name: named('1/2') }, { ...u22, name: named('2/2') }];
    });
    d.total_count = d.jobs.length;
    return JSON.stringify(d);
}
const raw = (run) => today(readFileSync(join(FIX, REAL[run][0]), 'utf8'));
const ALL_GREEN = 'all 8 legs ran and are green';

// ---- W: nightly.yml ----
const YML = readFileSync(join(ROOT, '.github', 'workflows', 'nightly.yml'), 'utf8');
function sub(text, from, to) {
    assert.equal(text.split(from).length - 1, 1, `anchor must match exactly once: ${JSON.stringify(from)}`);
    return text.split(from).join(to);
}
test('W1 the matrix of nightly.yml and its name: template give exactly LEGS', () => {
    assert.deepEqual(jobNames(YML), [...LEGS].sort());
    assert.deepEqual([...LEGS].sort(), [UL, UL2, U22, U222, ML, ML2, M22, M222].sort());
});
test('W1 controls: another node, an OS less, a part less and another name: template are red', () => {
    const NODE = "node: ['latest', '22']";
    const want = [...LEGS].sort();
    const more = jobNames(sub(YML, NODE, "node: ['latest', '22', '24']"));
    assert.equal(more.length, 12);
    assert.notDeepEqual(more, want);
    const ONE_OS = sub(YML, 'os: [ubuntu-latest, macos-latest]', 'os: [ubuntu-latest]');
    assert.deepEqual(jobNames(ONE_OS), [UL, UL2, U22, U222].sort());
    const ONE_PART = sub(YML, "part: ['1/2', '2/2']", "part: ['1/2']");
    assert.deepEqual(jobNames(ONE_PART), [UL, U22, ML, M22].sort());
    assert.notDeepEqual(jobNames(sub(YML, 'name: nightly (', 'name: night (')), want);
});
test('W2 the job verdict: the keys in order, the checkout of the test job, the token on one step only', () => {
    const uses = /^ {6}- name: checkout\n( {8}uses: \S+)$/m.exec(YML)[1];
    assert.equal(YML.slice(YML.indexOf('\n  verdict:\n') + 1), ['  verdict:', '    name: verdict', '    needs: test',
        '    if: ${{ always() }}', '    runs-on: ubuntu-latest', '    steps:', '      - name: checkout', uses,
        '        with:', '          persist-credentials: false', '      - name: nightly verdict',
        '        run: node .github/nightly-verdict.mjs', '        env:', '          GH_TOKEN: ${{ github.token }}',
        ''].join('\n'));
    assert.match(YML, /^permissions:\n {2}contents: read\n\n/m);
});

// ---- J1: real answers ----
test('J1 real answers: the four saved job lists are the bytes GitHub sent', () => {
    for (const [file, sha] of Object.values(REAL)) {
        assert.equal(createHash('sha256').update(readFileSync(join(FIX, file))).digest('hex'), sha, file);
    }
});
const REAL_WANT = [
    ['noMacLatest', 0, [`GREEN      ${UL}`, `GREEN      ${UL2}`, `GREEN      ${U22}`, `GREEN      ${U222}`,
        `NO RUNNER  ${ML}`, `GREEN      ${ML2}`, `GREEN      ${M22}`, `GREEN      ${M222}`, `NOT TESTED tonight: ${ML}`], `::warning::NOT TESTED tonight: ${ML}`],
    ['noMac22', 0, [`GREEN      ${UL}`, `GREEN      ${UL2}`, `GREEN      ${U22}`, `GREEN      ${U222}`,
        `GREEN      ${ML}`, `GREEN      ${ML2}`, `NO RUNNER  ${M22}`, `GREEN      ${M222}`, `NOT TESTED tonight: ${M22}`], `::warning::NOT TESTED tonight: ${M22}`],
    ['red', 1, [`RED        ${UL}`, `GREEN      ${UL2}`, `GREEN      ${U22}`, `GREEN      ${U222}`, `GREEN      ${ML}`,
        `GREEN      ${ML2}`, `GREEN      ${M22}`, `GREEN      ${M222}`, `a test or step failed: ${UL}`], `::error::a test or step failed: ${UL}`],
    ['green', 0, [`GREEN      ${UL}`, `GREEN      ${UL2}`, `GREEN      ${U22}`, `GREEN      ${U222}`, `GREEN      ${ML}`,
        `GREEN      ${ML2}`, `GREEN      ${M22}`, `GREEN      ${M222}`, ALL_GREEN], ''],
];
for (const [run, code, lines, note] of REAL_WANT) {
    test(`J1 real answer ${REAL[run][0]}: exit ${code}, ${JSON.stringify(lines.at(-1).slice(0, 30))}`, () => {
        const v = judge(200, raw(run));
        assert.deepEqual([v.code, v.lines, v.note, v.pending], [code, lines, note, false]);
    });
}

// ---- J2: planted answers ----
// a real answer with one edit; total_count follows the list unless the edit is about total_count itself
function plant(run, edit, count = true) {
    const d = JSON.parse(raw(run));
    edit(d, (name) => d.jobs.find((j) => j.name === name));
    if (count) d.total_count = d.jobs.length;
    return JSON.stringify(d);
}
const noRunner = (j) => Object.assign(j, { conclusion: 'cancelled', steps: [], runner_name: '' });
const own = { name: 'verdict', status: 'in_progress', conclusion: null, steps: [], runner_name: 'GitHub Actions 1' };
const NOLIST = (why) => `cannot tell: ${why}`;
const LONG = 'x'.repeat(300);
// [id, status, text, exit code, result]
const ROWS = [
    ['cancelled, 23 steps', 200, plant('noMacLatest', (d, j) => { j(ML).steps = j(UL).steps; }), 1,
        `cannot tell: ${ML}: conclusion "cancelled", 23 steps, runner name ""`],
    ['cancelled, a runner name', 200, plant('noMacLatest', (d, j) => { j(ML).runner_name = 'GitHub Actions 7'; }), 1,
        `cannot tell: ${ML}: conclusion "cancelled", 0 steps, runner name "GitHub Actions 7"`],
    ['cancelled, runner name null', 200, plant('noMacLatest', (d, j) => { j(ML).runner_name = null; }), 0,
        `NOT TESTED tonight: ${ML}`],
    ['two legs without a runner', 200, plant('noMacLatest', (d, j) => { noRunner(j(M22)); }), 0,
        `NOT TESTED tonight: ${ML}; ${M22}`],
    ['both parts without a runner', 200, plant('noMacLatest', (d, j) => { noRunner(j(ML2)); }), 0,
        `NOT TESTED tonight: ${ML}; ${ML2}`],
    ['eight legs without a runner', 200, plant('noMacLatest', (d) => { d.jobs.forEach(noRunner); }), 1,
        'nothing was tested: no leg got a runner'],
    ['no runner beside a red', 200, plant('noMacLatest', (d, j) => { j(U22).conclusion = 'failure'; }), 1,
        `a test or step failed: ${U22}`],
    ['no runner beside an unknown', 200, plant('noMacLatest', (d, j) => { j(U22).conclusion = 'skipped'; }), 1,
        `cannot tell: ${U22}: conclusion "skipped", 23 steps, runner name "GitHub Actions 1000008251"`],
    ['a red beside an unknown', 200, plant('red', (d, j) => { j(M22).conclusion = 'skipped'; }), 1,
        `a test or step failed: ${UL}`],
    ['timed_out', 200, plant('green', (d, j) => { j(ML).conclusion = 'timed_out'; }), 1,
        `cannot tell: ${ML}: conclusion "timed_out", 23 steps, runner name "GitHub Actions 1000007862"`],
    ['conclusion null', 200, plant('green', (d, j) => { j(ML).conclusion = null; }), 1,
        `cannot tell: ${ML}: conclusion null, 23 steps, runner name "GitHub Actions 1000007862"`],
    ['success, 0 steps', 200, plant('green', (d, j) => { j(ML).steps = []; }), 1,
        `cannot tell: ${ML}: conclusion "success", 0 steps, runner name "GitHub Actions 1000007862"`],
    ['success, no runner name', 200, plant('green', (d, j) => { j(ML).runner_name = ''; }), 1,
        `cannot tell: ${ML}: conclusion "success", 23 steps, runner name ""`],
    ['success, runner name null', 200, plant('green', (d, j) => { j(ML).runner_name = null; }), 1,
        `cannot tell: ${ML}: conclusion "success", 23 steps, runner name ""`],
    ['not completed', 200, plant('green', (d, j) => { j(ML).status = 'in_progress'; }), 1,
        `cannot tell: ${ML}: status "in_progress"`],
    ['status missing', 200, plant('green', (d, j) => { delete j(ML).status; }), 1,
        `cannot tell: ${ML}: status is not a string`],
    ['conclusion a number', 200, plant('green', (d, j) => { j(ML).conclusion = 0; }), 1,
        `cannot tell: ${ML}: conclusion is not a string or null`],
    ['steps not an array', 200, plant('noMacLatest', (d, j) => { j(ML).steps = { length: 0 }; }), 1,
        `cannot tell: ${ML}: steps is not an array`],
    ['runner name missing', 200, plant('noMacLatest', (d, j) => { delete j(ML).runner_name; }), 1,
        `cannot tell: ${ML}: runner_name is not a string or null`],
    ['7 legs', 200, plant('green', (d) => { d.jobs = d.jobs.filter((j) => j.name !== ML); }), 1,
        `cannot tell: ${ML}: 0 times in the job list`],
    ['a leg twice', 200, plant('green', (d, j) => { d.jobs.push(j(ML)); }), 1,
        `cannot tell: ${ML}: 2 times in the job list`],
    ['a renamed leg', 200, plant('green', (d, j) => { j(ML).name = 'nightly (macos-latest, node 26)'; }), 1,
        `cannot tell: unexpected job "nightly (macos-latest, node 26)"; ${ML}: 0 times in the job list`],
    ['a ninth job', 200, plant('green', (d, j) => { d.jobs.push({ ...j(ML), name: 'extra' }); }), 1,
        'cannot tell: unexpected job "extra"'],
    ['a job that is null', 200, plant('green', (d) => { d.jobs.push(null); }), 1, 'cannot tell: a job without a name'],
    ['the own job', 200, plant('green', (d) => { d.jobs.push(own); }), 0, ALL_GREEN],
    ['the own job twice', 200, plant('green', (d) => { d.jobs.push(own, own); }), 1,
        'cannot tell: 2 jobs named verdict'],
    ['total_count 9', 200, plant('green', (d) => { d.total_count = 9; }, false), 1,
        'cannot tell: total_count 9, 8 jobs in the answer'],
    ['total_count a string', 200, plant('green', (d) => { d.total_count = '8'; }, false), 1,
        'cannot tell: total_count is not a number, 8 jobs in the answer'],
    ['a name with a command', 200, plant('green', (d, j) => {
        d.jobs.push({ ...j(ML), name: 'x\n::error::y\r\u2028%0A\u00e9' });
    }), 1, 'cannot tell: unexpected job "x\\n::error::y\\r\\u2028%0A\\u00e9"'],
    ['a long name', 200, plant('green', (d, j) => { d.jobs.push({ ...j(ML), name: LONG }); }), 1,
        `cannot tell: unexpected job "${LONG.slice(0, 96)}...`],
    ['no jobs array', 200, '{"total_count":0,"jobs":{"length":0}}', 1, NOLIST('the answer has no jobs array')],
    ['body null', 200, 'null', 1, NOLIST('the answer has no jobs array')],
    ['empty body', 200, '', 1, NOLIST('the answer is not JSON')],
    ['HTML body', 200, '<!DOCTYPE html><html><body>Unicorn!</body></html>', 1, NOLIST('the answer is not JSON')],
    ['HTTP 403', 403, raw('green'), 1, NOLIST('HTTP 403')],
    ['no answer', 'no answer (TimeoutError)', raw('green'), 1, NOLIST('no answer (TimeoutError)')],
];
for (const [id, status, text, code, result] of ROWS) {
    test(`J2 planted: ${id} -> exit ${code}`, () => {
        const v = judge(status, text);
        assert.deepEqual([v.code, v.result], [code, result]);
        assert.equal(v.lines.length, LEGS.length + 1);
        LEGS.forEach((name, i) => assert.ok(/^(GREEN|RED|NO RUNNER|UNKNOWN) +/.test(v.lines[i])
            && v.lines[i].slice(11).startsWith(name), v.lines[i]));
        assert.equal(v.lines.at(-1), result);
        for (const l of [...v.lines, v.note]) assert.match(l, /^[\x20-\x7e]*$/);
        const level = code === 1 ? '::error::' : result === ALL_GREEN ? '' : '::warning::';
        assert.equal(v.note, level && level + result.replaceAll('%', '%25'));
    });
}

// ---- J3: must-fail variants ----
const SRC = readFileSync(SCRIPT, 'utf8');
function variant(name, from, to) {
    const p = join(dir(), `${name.replace(/[^A-Za-z0-9]/g, '_')}.mjs`);
    writeFileSync(p, sub(SRC, from, to));
    return import(pathToFileURL(p).href);
}
// the rows whose exit code differs from the wanted one; a throw is its own word, never a plain red row
function redRows(mod) {
    return ROWS.flatMap(([id, status, text, code]) => {
        let got;
        try { got = mod.judge(status, text).code; } catch (e) { got = `threw ${e.name}`; }
        return got === code ? [] : [`${id}: ${got}`];
    });
}
const IS_NO_RUNNER = "conclusion === 'cancelled' && noSteps && noName";
const IS_GREEN = "conclusion === 'success' && !noSteps && !noName";
const MUTANTS = [
    ['any cancelled is NO RUNNER', IS_NO_RUNNER, "conclusion === 'cancelled'",
        ['cancelled, 23 steps: 0', 'cancelled, a runner name: 0']],
    ['NO RUNNER without the steps', IS_NO_RUNNER, "conclusion === 'cancelled' && noName", ['cancelled, 23 steps: 0']],
    ['NO RUNNER without the runner name', IS_NO_RUNNER, "conclusion === 'cancelled' && noSteps",
        ['cancelled, a runner name: 0']],
    ['a failure is GREEN', '{ word: RED,', '{ word: GREEN,', ['no runner beside a red: 0']],
    ['no all-legs rule', 'of(NO_RUNNER).length === legs.length', 'false', ['eight legs without a runner: 0']],
    ['GREEN without the steps', IS_GREEN, "conclusion === 'success' && !noName", ['success, 0 steps: 0']],
    ['GREEN without the runner name', IS_GREEN, "conclusion === 'success' && !noSteps",
        ['success, no runner name: 0', 'success, runner name null: 0']],
    ['no status rule', "if (status !== 'completed')", 'if (false)', ['not completed: 0']],
    ['a doubled leg passes', 'mine.length !== 1', 'mine.length === 0', ['a leg twice: 0']],
    ['total_count is not read', 'body.total_count !== jobs.length', 'false',
        ['total_count 9: 0', 'total_count a string: 0']],
    ['two own jobs pass', 'if (own > 1)', 'if (false)', ['the own job twice: 0']],
];
test('J3 control: the live script turns no row red', () => assert.deepEqual(redRows(live), []));
for (const [name, from, to, want] of MUTANTS) {
    test(`J3 must-fail: ${name}`, async () => {
        assert.deepEqual(redRows(await variant(name, from, to)), want);
    });
}
test('J3 control: a planted broken build fails as a load error', async () => {
    const e = await variant('broken', 'export function classify(job) {', 'function (').then(() => null, (x) => x);
    assert.equal(e?.name, 'SyntaxError');
});

// ---- A: ask() ----
const URL_ = 'https://api.example/repos/o/r/actions/runs/1/jobs?filter=latest&per_page=100';
// answers: one per request, [status, text] or an Error to throw; more requests than answers = the test fails
async function asked(answers, token = TOKEN) {
    const calls = [];
    const sleeps = [];
    const fetch = async (url, opts) => {
        calls.push({ url, ...opts });
        const a = answers[calls.length - 1];
        assert.ok(a !== undefined, `request ${calls.length} was not expected`);
        if (a instanceof Error) throw a;
        return new Response(a[1], { status: a[0] });
    };
    const got = await ask({ fetch, sleep: async (ms) => { sleeps.push(ms); }, url: URL_, token });
    assert.ok(!JSON.stringify(got).includes(TOKEN), 'the token is in what ask() returns');
    for (const c of calls) assert.equal(c.url, URL_);
    return { ...got, calls, sleeps, auth: calls.map((c) => c.headers.authorization ?? '') };
}
const BEARER = `Bearer ${TOKEN}`;
const OK200 = [200, raw('green')];
const LAGS = [200, plant('green', (d, j) => { j(ML).status = 'in_progress'; j(ML).conclusion = null; })];
test('A1 the first answer is 200: one request, with the token, no redirect followed, bounded at 20 s', async (t) => {
    const fn = 'timeout';
    const made = t.mock.method(AbortSignal, fn);
    const r = await asked([OK200]);
    assert.deepEqual([r.status, r.text, r.auth, r.sleeps], [...OK200, [BEARER], []]);
    assert.deepEqual(r.log, ['round 1, with the token: HTTP 200']);
    assert.equal(r.calls[0].redirect, 'error');
    assert.deepEqual(made.mock.calls.map((c) => c.arguments), [[20000]]);
    assert.equal(r.calls[0].signal, made.mock.calls[0].result);
});
test('A2 the token is refused (403): asked again without it, in the same round', async () => {
    const r = await asked([[403, 'no'], OK200]);
    assert.deepEqual([r.status, r.text, r.auth, r.sleeps], [...OK200, [BEARER, ''], []]);
    assert.deepEqual(r.log, ['round 1, with the token: HTTP 403', 'round 1, without a token: HTTP 200']);
});
test('A3 no token: one request per round, without the header', async () => {
    const r = await asked([[502, 'bad'], OK200], '');
    assert.deepEqual([r.status, r.auth, r.sleeps], [200, ['', ''], [15000]]);
});
test('A4 a throw, a time-out and a body that breaks off, then 200; an error gives its name and code only', async () => {
    const down = new TypeError(`fetch failed ${TOKEN}`, { cause: Object.assign(new Error(TOKEN), { code: 'ENOTFOUND' }) });
    const slow = new DOMException(`aborted ${TOKEN}`, 'TimeoutError');
    const odd = Object.assign(new Error('x'), { name: `Odd ${TOKEN}`, code: TOKEN });
    const r = await asked([down, slow, odd, OK200]);
    assert.deepEqual([r.status, r.auth, r.sleeps], [200, [BEARER, '', BEARER, ''], [15000]]);
    assert.deepEqual(r.log, ['round 1, with the token: no answer (TypeError ENOTFOUND)',
        'round 1, without a token: no answer (TimeoutError)', 'round 2, with the token: no answer (error)',
        'round 2, without a token: HTTP 200']);
    const broken = { status: 200, text: async () => { throw new TypeError('terminated'); } };
    let n = 0;
    const b = await ask({ fetch: async () => (++n === 1 ? broken : new Response(raw('green'))), sleep: async () => {},
        url: URL_, token: '' });
    assert.deepEqual([b.status, b.log], [200, ['round 1, without a token: no answer (TypeError)',
        'round 2, without a token: HTTP 200']]);
});
test('A5 five bad rounds: 10 requests, 4 pauses of 15 s, then UNKNOWN', async () => {
    const r = await asked(Array.from({ length: 10 }, (_, i) => [i % 2 ? 429 : 403, raw('green')]));
    assert.deepEqual([r.calls.length, r.sleeps], [10, [15000, 15000, 15000, 15000]]);
    const v = judge(r.status, r.text);
    assert.deepEqual([v.code, v.result], [1, 'cannot tell: HTTP 429']);
});
test('A6 a leg is in_progress, then completed: asked again after a pause', async () => {
    const r = await asked([LAGS, LAGS, OK200]);
    assert.deepEqual([r.calls.length, r.sleeps, r.auth], [3, [15000, 15000], [BEARER, BEARER, BEARER]]);
    assert.equal(judge(r.status, r.text).code, 0);
});
test('A7 a leg stays in_progress: 5 requests, 4 pauses, judged as it is', async () => {
    const r = await asked([LAGS, LAGS, LAGS, LAGS, LAGS]);
    assert.deepEqual([r.calls.length, r.sleeps.length], [5, 4]);
    const v = judge(r.status, r.text);
    assert.deepEqual([v.code, v.result], [1, `cannot tell: ${ML}: status "in_progress"`]);
});
test('A8 the own job in_progress and a 200 that is not JSON are not asked for again', async () => {
    assert.equal((await asked([[200, plant('green', (d) => { d.jobs.push(own); })]])).calls.length, 1);
    assert.equal((await asked([[200, '<html>']])).calls.length, 1);
});

// ---- E: the script as a process ----
const PRE = join(dir(), 'preload.mjs');
writeFileSync(PRE, `import { appendFileSync, readFileSync } from 'node:fs';
const E = process.env;
globalThis.fetch = async (url, o) => {
    appendFileSync(E.NV_LOG, JSON.stringify([url, o.headers.authorization ?? '']) + '\\n');
    if (E.NV_MODE === 'hang') return new Promise(() => {});
    if (E.NV_MODE === 'refuse' && o.headers.authorization) return new Response('no', { status: 403 });
    return new Response(readFileSync(E.NV_BODY, 'utf8'));
};
if (E.NV_MODE === 'throw') console.log = () => { throw new Error('planted'); };
`);
function run(answer, env = {}, script = SCRIPT) {
    const d = dir();
    writeFileSync(join(d, 'body.json'), raw(answer));
    const all = { PATH: process.env.PATH, NODE_V8_COVERAGE: undefined, GITHUB_REPOSITORY: 'PeshoVurtoleta/lite-utils',
        GITHUB_RUN_ID: '51321132606', GITHUB_API_URL: 'https://api.github.com', GITHUB_STEP_SUMMARY: join(d, 'sum.md'),
        GH_TOKEN: TOKEN, NV_LOG: join(d, 'log'), NV_BODY: join(d, 'body.json'), ...env };
    const r = capSync(process.execPath, ['--import', pathToFileURL(PRE).href, script],
        { cwd: d, env: all, encoding: 'utf8' }, CAP, 'nightly-verdict.mjs');
    const read = (p) => (p && existsSync(p) ? readFileSync(p, 'utf8') : '');
    const got = { status: r.status, out: r.stdout.split('\n').slice(0, -1), err: r.stderr,
        summary: read(join(d, 'sum.md')), calls: read(join(d, 'log')).split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
    assert.ok(!(r.stdout + r.stderr + got.summary).includes(TOKEN), 'the token is in the output');
    return got;
}
const JOBS_URL = 'https://api.github.com/repos/PeshoVurtoleta/lite-utils/actions/runs/51321132606/jobs'
    + '?filter=latest&per_page=100';
for (const [answer, code, lines, note] of REAL_WANT) {
    test(`E1 the script on ${REAL[answer][0]}: exit ${code}, the lines in the log and in the summary`, () => {
        const r = run(answer);
        assert.deepEqual([r.status, r.err], [code, '']);
        assert.deepEqual(r.out, ['asked: round 1, with the token: HTTP 200', ...lines, ...(note ? [note] : [])]);
        assert.equal(r.summary, `### nightly verdict\n\n${lines.map((l) => `- ${l}\n`).join('')}`);
        assert.deepEqual(r.calls, [[JOBS_URL, BEARER]]);
    });
}
test('E2 the token is refused: the same answer without it; no GH_TOKEN at all: one request', () => {
    const r = run('green', { NV_MODE: 'refuse' });
    assert.deepEqual([r.status, r.calls], [0, [[JOBS_URL, BEARER], [JOBS_URL, '']]]);
    const none = run('green', { GH_TOKEN: undefined });
    assert.deepEqual([none.status, none.calls], [0, [[JOBS_URL, '']]]);
});
test('E3 a missing or malformed variable: exit 1, named, no request', () => {
    const cases = [
        ...[undefined, '', 'lite-utils', 'a/b/c', '../..', 'o/..', 'o/r?x', 'o/r\n']
            .map((v) => ['GITHUB_REPOSITORY', v]),
        ...[undefined, '', '12a', '-1', '1/2', '1\n'].map((v) => ['GITHUB_RUN_ID', v]),
        ...[undefined, '', 'http://api.github.com', 'https://u:p@api.github.com', 'https://api.github.com/',
            'https://api.github.com?x'].map((v) => ['GITHUB_API_URL', v]),
    ];
    for (const [k, v] of cases) {
        const r = run('green', { [k]: v });
        const what = `${k}=${JSON.stringify(v)}`;
        assert.deepEqual([r.status, r.calls], [1, []], what);
        assert.equal(r.out.at(-1), `::error::cannot tell: missing or malformed: ${k}`, what);
        assert.match(r.summary, /- cannot tell: missing or malformed: /, what);
    }
});
test('E4 a summary that is missing or can not be written: exit 1 with the reason, all green or not', () => {
    const r = run('green', { GITHUB_STEP_SUMMARY: join(TMP, 'no-such-dir', 'sum.md') });
    assert.deepEqual([r.status, r.out.at(-1)], [1, '::error::the run summary was not written: Error ENOENT']);
    const none = run('green', { GITHUB_STEP_SUMMARY: undefined });
    assert.deepEqual([none.status, none.calls], [1, []]);
    assert.ok(none.out.includes('::error::cannot tell: missing or malformed: GITHUB_STEP_SUMMARY'), none.out.join('\n'));
});
test('E5 a throw inside main is exit 1; an end before the answer is not exit 0', () => {
    const r = run('green', { NV_MODE: 'throw' });
    assert.equal(r.status, 1);
    assert.match(r.err, /Error: planted/);
    const hang = run('green', { NV_MODE: 'hang' });
    assert.ok(Number.isInteger(hang.status) && hang.status !== 0, `exit ${hang.status}`);
    assert.deepEqual([hang.calls.length, hang.out], [1, []]);
});
test('E6 started through a symlink the script still runs', () => {
    const link = join(dir(), 'link.mjs');
    symlinkSync(SCRIPT, link);
    const r = run('red', {}, link);
    assert.deepEqual([r.status, r.out.at(-1)], [1, `::error::a test or step failed: ${UL}`]);
});
