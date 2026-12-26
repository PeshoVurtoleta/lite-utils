// test/ci-matrix.mjs -- the jobs GitHub makes from the matrix of a workflow of this repository, from its text. Used by
// test/ci-parts.test.mjs and test/nightly-verdict.test.mjs. It reads one form only: `key: [a, b]` lines, then exclude:
// with one `- { key: value, ... }` per line. Every other line throws: what it can not read, it does not guess.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
const bare = (v) => v.trim().replace(/^'(.*)'$/, '$1');
function fail(what) { throw new Error(`ci-matrix: ${what}`); }

// the workflow text -> [{ os, node, part }, ...] of the job `test`, one object per job
export function matrixJobs(yaml) {
    const block = /^ {6}matrix:\n((?:(?: {8}.*|[ \t]*(?:#.*)?)\n)+)/m.exec(yaml.slice(yaml.indexOf('\n  test:\n') + 1)) ?? fail('no matrix');
    let jobs = [{}];
    let excluding = false;
    for (const line of block[1].trimEnd().split('\n')) {
        if (/^ *#/.test(line)) continue;
        const list = excluding ? null : /^ {8}(\w+): \[([^\][{}]*)\]$/.exec(line);
        const drop = excluding ? /^ {10}- \{ ([^{}]*) \}$/.exec(line) : null;
        if (list) {
            if (list[1] in jobs[0]) fail(`the key ${list[1]} twice`);
            jobs = jobs.flatMap((j) => list[2].split(',').map((v) => ({ ...j, [list[1]]: bare(v) })));
        } else if (line === '        exclude:') excluding = true;
        else if (drop) {
            const want = drop[1].split(',').map((kv) => /^ *(\w+): (.*)$/.exec(kv) ?? fail(`exclude entry ${kv}`));
            const kept = jobs.filter((j) => !want.every(([, k, v]) => j[k] === bare(v)));
            if (kept.length === jobs.length) fail(`an exclude line that drops no job: ${line.trim()}`);
            jobs = kept;
        } else fail(`a matrix line it does not read: ${JSON.stringify(line)}`);
    }
    return jobs;
}

// the workflow text -> the sorted names of those jobs, from the name: line right below `test:`
export function jobNames(yaml) {
    const name = /^ {2}test:\n {4}name: (.*)$/m.exec(yaml)?.[1] ?? fail('no name: right below test:');
    return matrixJobs(yaml).map((j) => name.replace(/\$\{\{ matrix\.(\w+) \}\}/g, (_, k) => j[k] ?? fail(`name: uses matrix.${k}`)))
        .sort();
}
