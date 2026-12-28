// .github/nightly-verdict.mjs -- the job `verdict` of nightly.yml: says in words what the night means. Not shipped.
// It reads the job list of this run, gives each of the eight legs one word, and prints one result line:
//   GREEN      completed, success, at least one step, a runner name
//   RED        conclusion failure
//   NO RUNNER  cancelled AND 0 steps AND an empty runner name: GitHub never gave the leg a machine
//   UNKNOWN    everything else, and every answer that can not be read
// Exit 0: all green, or some legs without a runner and the rest green (a warning). Everything else is exit 1.
// Reads GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_API_URL, GITHUB_STEP_SUMMARY and GH_TOKEN (optional).
// A new leg in the matrix of nightly.yml goes into LEGS too: test/nightly-verdict.test.mjs compares the two.
import { appendFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const LEGS = [
    'nightly (ubuntu-latest, node latest, part 1/2)',
    'nightly (ubuntu-latest, node latest, part 2/2)',
    'nightly (ubuntu-latest, node 22, part 1/2)',
    'nightly (ubuntu-latest, node 22, part 2/2)',
    'nightly (macos-latest, node latest, part 1/2)',
    'nightly (macos-latest, node latest, part 2/2)',
    'nightly (macos-latest, node 22, part 1/2)',
    'nightly (macos-latest, node 22, part 2/2)',
];
const OWN_JOB = 'verdict';
const [GREEN, RED, NO_RUNNER, UNKNOWN] = ['GREEN', 'RED', 'NO RUNNER', 'UNKNOWN'];
const ROUNDS = 5;
const PAUSE_MS = 15000;
const REQUEST_MS = 20000;
const NO_LIST = 'no job list';   // the why of every leg when the answer can not be read; the result says it once

// text of the API -> one short ASCII token that can not hold a new line
function quote(s) {
    const q = JSON.stringify(s).replace(/[^\x20-\x7e]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
    return q.length > 100 ? q.slice(0, 97) + '...' : q;
}

// an error -> its name and code, never its message: a message can quote the request headers
function errorName(e) {
    const name = /^[A-Za-z]{1,40}$/.test(e?.name) ? e.name : 'error';
    const code = [e?.code, e?.cause?.code].find((c) => typeof c === 'string' && /^[A-Z][A-Z0-9_]{1,40}$/.test(c));
    return code ? `${name} ${code}` : name;
}

const statusText = (status) => (typeof status === 'number' ? `HTTP ${status}` : status);

// one job of the API -> { word, why }
export function classify(job) {
    const unknown = (why) => ({ word: UNKNOWN, why });
    const { status, conclusion, steps, runner_name: runner } = job;
    if (typeof status !== 'string') return unknown('status is not a string');
    if (conclusion !== null && typeof conclusion !== 'string') return unknown('conclusion is not a string or null');
    if (!Array.isArray(steps)) return unknown('steps is not an array');
    if (runner !== null && typeof runner !== 'string') return unknown('runner_name is not a string or null');
    if (status !== 'completed') return unknown(`status ${quote(status)}`);
    if (conclusion === 'failure') return { word: RED, why: '' };
    const noSteps = steps.length === 0;
    const noName = runner === null || runner === '';
    if (conclusion === 'success' && !noSteps && !noName) return { word: GREEN, why: '' };
    if (conclusion === 'cancelled' && noSteps && noName) return { word: NO_RUNNER, why: '' };
    return unknown(`conclusion ${conclusion === null ? 'null' : quote(conclusion)}, ${steps.length} steps, `
        + `runner name ${quote(runner ?? '')}`);
}

// the words of the legs + the problems of the job list -> the result, worst first
function decide(legs, problems, pending) {
    const of = (word) => legs.filter((l) => l.word === word);
    const names = (word) => of(word).map((l) => l.name).join('; ');
    let code = 1;
    let level = 'error';
    let result;
    if (of(RED).length > 0) result = `a test or step failed: ${names(RED)}`;
    else if (problems.length > 0 || of(UNKNOWN).length > 0) {
        const why = of(UNKNOWN).filter((l) => l.why !== NO_LIST).map((l) => `${l.name}: ${l.why}`);
        result = `cannot tell: ${[...problems, ...why].join('; ')}`;
    } else if (of(NO_RUNNER).length === legs.length) result = 'nothing was tested: no leg got a runner';
    else if (of(NO_RUNNER).length > 0) {
        [code, level, result] = [0, 'warning', `NOT TESTED tonight: ${names(NO_RUNNER)}`];
    } else [code, level, result] = [0, '', `all ${legs.length} legs ran and are green`];
    const lines = legs.map((l) => `${l.word.padEnd(10)} ${l.name}${l.why ? `: ${l.why}` : ''}`);
    return { code, result, lines: [...lines, result],
        note: level ? `::${level}::${result.replace(/%/g, '%25')}` : '', pending };
}

// one answer -> { code, result, lines, note, pending }; status: the HTTP status, or a text: why there is none
export function judge(status, text) {
    const unread = (why) => decide(LEGS.map((name) => ({ name, word: UNKNOWN, why: NO_LIST })), [why], false);
    if (status !== 200) return unread(statusText(status));
    let body;
    try { body = JSON.parse(text); } catch { return unread('the answer is not JSON'); }
    const jobs = body?.jobs;
    if (!Array.isArray(jobs)) return unread('the answer has no jobs array');
    const problems = [];
    if (body.total_count !== jobs.length) {
        problems.push(`total_count ${typeof body.total_count === 'number' ? body.total_count : 'is not a number'}, `
            + `${jobs.length} jobs in the answer`);
    }
    const found = new Map(LEGS.map((name) => [name, []]));
    let own = 0;
    for (const job of jobs) {
        const name = job?.name;
        if (name === OWN_JOB) own++;
        else if (found.has(name)) found.get(name).push(job);
        else problems.push(typeof name === 'string' ? `unexpected job ${quote(name)}` : 'a job without a name');
    }
    if (own > 1) problems.push(`${own} jobs named ${OWN_JOB}`);
    const legs = LEGS.map((name) => {
        const mine = found.get(name);
        if (mine.length !== 1) return { name, word: UNKNOWN, why: `${mine.length} times in the job list` };
        return { name, ...classify(mine[0]) };
    });
    const pending = [...found.values()].flat().some((j) => typeof j.status === 'string' && j.status !== 'completed');
    return decide(legs, problems, pending);
}

async function get(fetch, url, token) {
    const headers = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' };
    if (token) headers.authorization = `Bearer ${token}`;
    try {
        const res = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(REQUEST_MS) });
        return { status: res.status, text: await res.text() };
    } catch (e) {
        return { status: `no answer (${errorName(e)})`, text: '' };
    }
}

// a round = with the token (when there is one), then without it when that was not 200. A leg that is not completed
// yet is asked for again: the job list can lag behind `needs`. Returns the last answer, one log line per request.
export async function ask({ fetch, sleep, url, token }) {
    const log = [];
    let last;
    for (let round = 1; round <= ROUNDS; round++) {
        if (round > 1) await sleep(PAUSE_MS);
        for (const t of token ? [token, ''] : ['']) {
            last = await get(fetch, url, t);
            log.push(`round ${round}, ${t ? 'with the token' : 'without a token'}: ${statusText(last.status)}`);
            if (last.status === 200) break;
        }
        if (last.status === 200 && !judge(200, last.text).pending) break;
    }
    return { ...last, log };
}

const ENV_RULES = {
    GITHUB_REPOSITORY: /^[A-Za-z0-9][A-Za-z0-9-]*\/(?!\.{1,2}$)[A-Za-z0-9._-]+$/,
    GITHUB_RUN_ID: /^[0-9]+$/,
    GITHUB_API_URL: /^https:\/\/[A-Za-z0-9.-]+(?::[0-9]+)?(?:\/[A-Za-z0-9_-]+)*$/,
    GITHUB_STEP_SUMMARY: /./,
};

async function main(env) {
    const bad = Object.keys(ENV_RULES).filter((k) => !ENV_RULES[k].test(env[k] ?? ''));
    const got = bad.length > 0 ? { status: `missing or malformed: ${bad.join(', ')}`, text: '', log: [] } : await ask({
        fetch: globalThis.fetch,
        sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        url: `${env.GITHUB_API_URL}/repos/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`
            + '/jobs?filter=latest&per_page=100',
        token: env.GH_TOKEN,
    });
    const v = judge(got.status, got.text);
    for (const l of got.log) console.log(`asked: ${l}`);
    for (const l of v.lines) console.log(l);
    if (v.note) console.log(v.note);
    try {
        appendFileSync(env.GITHUB_STEP_SUMMARY, `### nightly verdict\n\n${v.lines.map((l) => `- ${l}\n`).join('')}`);
    } catch (e) {
        console.log(`::error::the run summary was not written: ${errorName(e)}`);
        return 1;
    }
    return v.code;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await main(process.env);
}
