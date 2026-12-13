// test/bytecode-context-docs.test.mjs -- doc truth for `bytecode-budget --context` (L12 G7, PLAN-G7-v3.md section 3).
//   D1 the eight limit sentences: equal to the Limits block of the shipped root's header; in README.md and llms.txt the
//      block once and each sentence once. A later -h rewording turns D1 red.
//   D2 the README example holds the seven lines built from the frozen EXPECT.tsv (real code, node v26.8.2).
//   D3 the two synopsis texts in both docs and in the header; --context and --slots in the root's OPTS=.
//   D4 both docs' suite-run limits name --context as long as suite-run.sh does not hold it.
//   D5 the README list of this mode's test files equals the files on disk.
// Static reads only: no spawn, no write, no temp dir. Every checker is pure (text in, list of problems out); each live
// row and its controls call the same checker, and a control compares the whole problem list. No count is pinned here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (n) => readFileSync(join(ROOT, n), 'utf8');
const collapse = (s) => s.replace(/\s+/g, ' ').trim();
const count = (s, t) => s.split(t).length - 1;

// A checker's own finding. found() turns only these into problem texts: a TypeError stays a crash, never a "red" row.
class Problem extends Error {}
function found(fn) {
    try { return fn(); } catch (e) { if (e instanceof Problem) return [e.message]; throw e; }
}
// the one line for which isStart holds, and the lines after it up to isStop
function span(text, isStart, isStop, what) {
    const L = text.split('\n');
    const at = L.flatMap((l, i) => (isStart(l) ? [i] : []));
    if (at.length !== 1) throw new Problem(`${what}: found ${at.length} times, want 1`);
    let j = at[0] + 1;
    while (j < L.length && !isStop(L[j])) j++;
    return L.slice(at[0], j).join('\n');
}
const DOCS = {
    'README.md': { head: '## bytecode-budget', stop: /^## / },
    'llms.txt': { head: '### bytecode-budget (bytecode-budget.sh)', stop: /^###? / },
};
const section = (doc, text) =>
    span(text, (l) => l === DOCS[doc].head, (l) => DOCS[doc].stop.test(l), `${doc} "${DOCS[doc].head}"`);
// the leading comment of a root, one entry per line, without its `#`
function header(root) {
    const L = root.split('\n').slice(1);
    const end = L.findIndex((l) => !l.startsWith('#'));
    return (end < 0 ? L : L.slice(0, end)).map((l) => l.slice(1)).join('\n');
}
function optsOf(text, what) {
    const L = text.split('\n').filter((l) => /^OPTS="[^"]*"$/.test(l));
    if (L.length !== 1) throw new Problem(`${what}: ${L.length} OPTS= lines, want 1`);
    return L[0].slice('OPTS="'.length, -1).split(' ');
}

// ---- D1 ----
const S = [
    'ctx counts the function context only: the size of a block context is not in the bytecode.',
    'A context that grows shows in ctx only for the function that owns it, if that one is in --fn.',
    'A function that only uses that context reads the same ctx.',
    'Its len can change when a slot number needs a wide operand on one side, a context between the two appears or ' +
        'goes away, or a variable it uses turns from var to let / const or back (reg can move then too).',
    'On node 26 / 27 its nocell can change when the context passes --function-context-cells-max-size.',
    'nocell is a static hazard count: it makes no claim that the cell path never allocates.',
    'reg does not show a short-Star loss when Register count is already past 16.',
    'star16 is report-only: no value of it sets the verdict or the exit code.',
];
const BLOCK = S.join(' ');
const checkHeaderLimits = (root) => found(() => {
    const b = span(header(root), (l) => l.endsWith(' Limits:'), (l) => l.startsWith(' Diff lines ('),
        'header "Limits:"');
    const got = collapse(b.split('\n').slice(1).join('\n'));
    return got === BLOCK ? [] : [`header Limits block differs from the sentences: ${got}`];
});
const checkLimits = (doc, text) => found(() => {
    const all = collapse(text);
    const p = [];
    const inSection = count(collapse(section(doc, text)), BLOCK);
    if (inSection !== 1) p.push(`${doc}: limits block ${inSection} times in its section, want 1`);
    if (count(all, BLOCK) !== 1) p.push(`${doc}: limits block ${count(all, BLOCK)} times, want 1`);
    S.forEach((s, i) => {
        if (count(all, s) !== 1) p.push(`${doc}: sentence ${i + 1} ${count(all, s)} times, want 1`);
    });
    return p;
});

// ---- D2 ----
const EXPECT = 'test/fixtures/bytecode-budget/r5-node-26.8.2/EXPECT.tsv';
const FN = 'createRegistry';
const VERDICT_COLS = ['len', 'ctx', 'nocell', 'reg'];
// the rows of one kind as objects keyed by the names of its `#<kind>` line
function rowsOf(tsv, kind) {
    const L = tsv.split('\n').map((l) => l.split('\t'));
    const heads = L.filter((c) => c[0] === `#${kind}`);
    if (heads.length !== 1) throw new Problem(`EXPECT: ${heads.length} #${kind} heads, want 1`);
    const cols = heads[0];
    return L.filter((c) => c[0] === kind).map((c) => (name) => {
        const k = cols.indexOf(name, 1);
        if (k < 0) throw new Problem(`EXPECT: no column ${name} in #${kind}`);
        if (!c[k]) throw new Problem(`EXPECT: an empty ${name} cell in a ${kind} row`);
        return c[k];
    });
}
function oneRow(rows, what) {
    if (rows.length !== 1) throw new Problem(`EXPECT: ${rows.length} rows for ${what}, want 1`);
    return rows[0];
}
// the lines of the -h "Context lines" and "Diff lines" blocks, for the one case that compares FN alone
function exampleLines(tsv) {
    const kase = oneRow(rowsOf(tsv, 'case').filter((r) => r('fns') === FN), `case ${FN}`);
    const sides = rowsOf(tsv, 'side');
    const [b, a] = ['before', 'after'].map((w) =>
        oneRow(sides.filter((r) => r('side') === kase(w) && r('fn') === FN), `side ${kase(w)} ${FN}`));
    const ctxLine = (tag, r) => `  ${FN}[${r('hdr')}] ${tag} len=${r('len')} ctx=${r('ctx')} ` +
        `nocell=${r('nocell')}(distinct=${r('distinct')}) reg=${r('reg')} frame=${r('frame')} star16=${r('star16')}`;
    const changed = VERDICT_COLS.filter((c) => b(c) !== a(c)).map((c) => `${c}(${b(c)}->${a(c)})`).join(',');
    if (kase('changed-per-fn') !== `${FN}=${changed}`) {
        throw new Problem(`EXPECT: case says ${kase('changed-per-fn')}, its side rows give ${FN}=${changed}`);
    }
    const tuples = [['before=1 after=0', b], ['before=0 after=1', a]];
    return [
        ctxLine('before', b),
        ctxLine('after ', a),
        `  ${FN}: DIFF -- changed: ${changed}`,
        ...tuples.map(([n, r]) => `    ${n}  ${r('len')} ctx=${r('ctx')} nocell=${r('nocell')} reg=${r('reg')}`),
        ...[['before', b], ['after ', a]].map(([tag, r]) =>
            `  ${FN}: ${tag} ${r('hdr').split('/')[1]} match(es): ${r('len')}`),
    ];
}
const checkExample = (readme, tsv) => found(() => {
    const L = section('README.md', readme).split('\n');
    return exampleLines(tsv).flatMap((want) => {
        const n = L.filter((l) => l === want).length;
        return n === 1 ? [] : [`README.md example line ${n} times, want 1: ${want}`];
    });
});

// ---- D3 ----
const SYNOPSIS = [
    'bytecode-budget.sh [opts] --context [--slots] --fn LIST DRIVER # report + context',
    'each --diff form also takes --context [--slots]: context and registers are then compared too',
];
const synopsisProblems = (what, text) => SYNOPSIS.flatMap((s, i) => {
    const n = count(collapse(text), s);
    return n === 1 ? [] : [`${what}: synopsis text ${i + 1} ${n} times, want 1`];
});
const checkDocSynopsis = (doc, text) => found(() => synopsisProblems(doc, section(doc, text)));
const checkRootSynopsis = (root) => found(() => {
    const opts = optsOf(root, 'bytecode-budget.sh');
    return [
        ...synopsisProblems('header', header(root)),
        ...['--context', '--slots'].filter((o) => !opts.includes(o))
            .map((o) => `bytecode-budget.sh: ${o} is not in OPTS=`),
    ];
});

// ---- D4 ----
const CTX_RE = /--context(?![\w-])/g;
const bulletStop = (l) => l.trim() === '' || /^(- |#)/.test(l);
const SUITE_BULLET = {
    'README.md': (t) => span(
        span(t, (l) => l === '## suite-run', (l) => l.startsWith('## '), 'README.md "## suite-run"'),
        (l) => l.startsWith('- **Limits.**'), bulletStop, 'README.md suite-run Limits bullet'),
    'llms.txt': (t) => span(t, (l) => l.startsWith('- suite-run: there is no'), bulletStop,
        'llms.txt "- suite-run: there is no" bullet'),
};
const checkSuiteRunDoc = (doc, text) => found(() => {
    const n = (SUITE_BULLET[doc](text).match(CTX_RE) || []).length;
    return n > 0 ? [] : [`${doc}: the suite-run limit does not name --context`];
});
const checkSuiteRunRoot = (root) => found(() => {
    optsOf(root, 'suite-run.sh');      // an empty or wrong file is a problem, not "0 times"
    const n = (root.match(CTX_RE) || []).length;
    return n === 0 ? [] : [`suite-run.sh: holds --context ${n} times, want 0 (the docs say it is not offered)`];
});

// ---- D5 ----
const LIST_HEAD = 'Test files of the bytecode context mode';
const FILE_RE = /^bytecode-(budget-(context|realcode|ctxmut|parity)|context-docs)/;
const checkFileList = (readme, dir) => found(() => {
    const disk = dir.filter((n) => FILE_RE.test(n));
    const list = span(readme, (l) => l.startsWith(LIST_HEAD), (l) => /^(Test files of |Scripts:|## )/.test(l),
        `README.md "${LIST_HEAD}"`);
    const named = [...list.matchAll(/`test\/([^`/]+)`\s+\(/g)].map((m) => m[1]);
    const p = [];
    if (disk.length === 0) p.push('test/: no file of the context mode on disk');
    if (named.length === 0) p.push('README.md file list: names no file');
    for (const n of new Set([...disk, ...named])) {
        const k = named.filter((x) => x === n).length;
        if (!disk.includes(n)) p.push(`README.md file list: ${n} is not such a file on disk`);
        else if (k !== 1) p.push(`README.md file list: ${n} ${k} times, want 1`);
    }
    return p.sort();
});

// ---- planted texts of the controls (in memory only) ----
function wrap(text, pre, next = pre) {
    const out = [pre];
    for (const w of text.split(' ')) {
        if (out[out.length - 1].length + 1 + w.length > 118) out.push(next);
        out[out.length - 1] += ` ${w}`;
    }
    return out.join('\n');
}
// a planted edit must hit exactly one place
function edit(text, from, to) {
    assert.equal(count(text, from), 1, `control anchor: ${from}`);
    return text.split(from).join(to);
}
const plantDoc = (doc, body) => `# T\n\n${DOCS[doc].head}\n\n${body}\n\n${DOCS[doc].head.split(' ')[0]} next\n\ntail\n`;
const plantRoot = (limits, opts = '--fn --context --slots') => '#!/usr/bin/env bash\n# x.sh -- planted\n#\n' +
    `#   ${SYNOPSIS[0].replace(' # ', '      # ')}\n#   (${SYNOPSIS[1]})\n#\n# line in the head says which. Limits:\n` +
    `${wrap(limits, '#  ')}\n# Diff lines (planted):\n#   more\nset -u\nOPTS="${opts}"\n`;

// ---- tests ----
test('D1 the header Limits block of bytecode-budget.sh equals the eight sentences', () => {
    assert.deepEqual(checkHeaderLimits(rd('bytecode-budget.sh')), []);
});
for (const doc of Object.keys(DOCS)) {
    test(`D1 ${doc} holds the limits block once and each of its sentences once`, () => {
        assert.deepEqual(checkLimits(doc, rd(doc)), []);
    });
}
test('D1 controls: a doubled, a reworded, a swapped, a misplaced and a ninth sentence are each named', () => {
    assert.deepEqual(checkHeaderLimits(plantRoot(BLOCK)), []);
    const nine = `${BLOCK} A ninth sentence.`;
    assert.deepEqual(checkHeaderLimits(plantRoot(nine)), [`header Limits block differs from the sentences: ${nine}`]);
    assert.deepEqual(checkHeaderLimits(edit(plantRoot(BLOCK), 'Limits:', 'Bounds:')),
        ['header "Limits:": found 0 times, want 1']);
    const swapped = [S[1], S[0], ...S.slice(2)].join(' ');
    for (const doc of Object.keys(DOCS)) {
        const good = plantDoc(doc, wrap(BLOCK, '-', ' '));
        const none = [`${doc}: limits block 0 times in its section, want 1`, `${doc}: limits block 0 times, want 1`];
        assert.deepEqual(checkLimits(doc, good), []);
        assert.deepEqual(checkLimits(doc, `${good}${S[7]}\n`), [`${doc}: sentence 8 2 times, want 1`]);
        const reworded = edit(BLOCK, 'Its len can change when', 'Its len changes only if');
        assert.deepEqual(checkLimits(doc, plantDoc(doc, reworded)),
            [...none, `${doc}: sentence 4 0 times, want 1`]);
        assert.deepEqual(checkLimits(doc, plantDoc(doc, swapped)), none);
        assert.deepEqual(checkLimits(doc, `${plantDoc(doc, 'x')}${BLOCK}\n`), [none[0]]);
        assert.deepEqual(checkLimits(doc, `${good}${BLOCK}\n`),
            [`${doc}: limits block 2 times, want 1`, ...S.map((s, i) => `${doc}: sentence ${i + 1} 2 times, want 1`)]);
        assert.deepEqual(checkLimits(doc, BLOCK), [`${doc} "${DOCS[doc].head}": found 0 times, want 1`]);
        assert.deepEqual(checkLimits(doc, good + good), [`${doc} "${DOCS[doc].head}": found 2 times, want 1`]);
    }
});

test('D2 the README example holds each of the seven lines built from EXPECT.tsv once', () => {
    assert.deepEqual(checkExample(rd('README.md'), rd(EXPECT)), []);
});
test('D2 controls: a changed README number or EXPECT cell and a missing head, column or row are each named', () => {
    const tsv = rd(EXPECT);
    const lines = exampleLines(tsv);
    const good = plantDoc('README.md', `\`\`\`\n${lines.join('\n')}\n\`\`\``);
    const miss = (l, n = 0) => `README.md example line ${n} times, want 1: ${l}`;
    assert.equal(new Set(lines).size, 7);
    assert.deepEqual(checkExample(good, tsv), []);

    const kase = rowsOf(tsv, 'case').find((r) => r('fns') === FN);
    const row = rowsOf(tsv, 'side').find((r) => r('side') === kase('after') && r('fn') === FN);
    const up = (v) => String(Number(v) + 1);
    const readme = good.split(row('len')).join(up(row('len')));
    assert.deepEqual(checkExample(readme, tsv), [lines[1], lines[2], lines[4], lines[6]].map((l) => miss(l)));
    assert.deepEqual(checkExample(edit(good, lines[0], `${lines[0]}\n${lines[0]}`), tsv), [miss(lines[0], 2)]);

    // ctx + 1 in the after row: alone it disagrees with the case row; in both rows the README lines are stale
    const prefix = (r, ctx) => ['side', r('side'), FN, r('hdr'), r('len'), ctx, ''].join('\t');
    const cell = edit(tsv, prefix(row, row('ctx')), prefix(row, up(row('ctx'))));
    const was = kase('changed-per-fn');
    const now = edit(was, `->${row('ctx')})`, `->${up(row('ctx'))})`);
    assert.deepEqual(checkExample(good, cell), [`EXPECT: case says ${was}, its side rows give ${now}`]);
    const both = edit(cell, was, now);
    assert.deepEqual(checkExample(good, both), [1, 2, 4].map((i) => miss(exampleLines(both)[i])));

    assert.deepEqual(checkExample(good, edit(tsv, '#side\t', '#sides\t')), ['EXPECT: 0 #side heads, want 1']);
    assert.deepEqual(checkExample(good, edit(tsv, '\tstar16\t', '\tstar\t')), ['EXPECT: no column star16 in #side']);
    const rowLine = tsv.split('\n').find((l) => l.startsWith(prefix(row, row('ctx'))));
    assert.deepEqual(checkExample(good, edit(tsv, `${rowLine}\n`, '')),
        [`EXPECT: 0 rows for side ${row('side')} ${FN}, want 1`]);
    assert.deepEqual(checkExample(good, edit(tsv, rowLine, prefix(row, ''))),
        ['EXPECT: an empty ctx cell in a side row']);
    assert.deepEqual(checkExample(good, ''), ['EXPECT: 0 #case heads, want 1']);
});

test('D3 both synopsis texts stand once in each doc section and in the header; OPTS= has --context and --slots', () => {
    assert.deepEqual([
        ...checkRootSynopsis(rd('bytecode-budget.sh')),
        ...Object.keys(DOCS).flatMap((doc) => checkDocSynopsis(doc, rd(doc))),
    ], []);
});
test('D3 controls: a synopsis cut, doubled or outside the section and a short OPTS= are each named', () => {
    const root = plantRoot(BLOCK);
    assert.deepEqual(checkRootSynopsis(root), []);
    assert.deepEqual(checkRootSynopsis(`${root}# ${SYNOPSIS.join('\n# ')}\n`), [],
        'only the leading comment is the header');
    assert.deepEqual(checkRootSynopsis(edit(root, '--context [--slots] --fn', '--context --fn')),
        ['header: synopsis text 1 0 times, want 1']);
    assert.deepEqual(checkRootSynopsis(plantRoot(BLOCK, '--fn --context')),
        ['bytecode-budget.sh: --slots is not in OPTS=']);
    assert.deepEqual(checkRootSynopsis(plantRoot(BLOCK, '--fn --contexts --slots')),
        ['bytecode-budget.sh: --context is not in OPTS=']);
    assert.deepEqual(checkRootSynopsis(edit(root, 'OPTS=', 'OPT=')), ['bytecode-budget.sh: 0 OPTS= lines, want 1']);
    for (const doc of Object.keys(DOCS)) {
        const good = plantDoc(doc, `    ${SYNOPSIS[0].replace(' # ', '      # ')}\n    # ${SYNOPSIS[1]}`);
        assert.deepEqual(checkDocSynopsis(doc, good), []);
        assert.deepEqual(checkDocSynopsis(doc, edit(good, '--context [--slots] --fn', '--context --fn')),
            [`${doc}: synopsis text 1 0 times, want 1`]);
        assert.deepEqual(checkDocSynopsis(doc, edit(good, '--context [--slots]:', '--context:')),
            [`${doc}: synopsis text 2 0 times, want 1`]);
        assert.deepEqual(checkDocSynopsis(doc, edit(good, SYNOPSIS[1], `${SYNOPSIS[1]}\n${SYNOPSIS[1]}`)),
            [`${doc}: synopsis text 2 2 times, want 1`]);
        assert.deepEqual(checkDocSynopsis(doc, `${plantDoc(doc, 'x')}${SYNOPSIS.join('\n')}\n`),
            [`${doc}: synopsis text 1 0 times, want 1`, `${doc}: synopsis text 2 0 times, want 1`]);
    }
});

test('D4 the suite-run limits of README.md and llms.txt name --context, which suite-run.sh does not hold', () => {
    assert.deepEqual([
        ...checkSuiteRunRoot(rd('suite-run.sh')),
        ...Object.keys(DOCS).flatMap((doc) => checkSuiteRunDoc(doc, rd(doc))),
    ], []);
});
test('D4 controls: the clause removed, the bullet missing and --context planted in suite-run are each named', () => {
    const clause = ' and its `--context`';
    const good = {
        'README.md': `## suite-run\n\n- **Limits.** The gate mode${clause}\n  report are not offered.\n` +
            '- next --context\n\n## End\n',
        'llms.txt': `- suite-run: there is no gate mode${clause}\n  report.\n- next --context\n`,
    };
    const bullet = {
        'README.md': ['- **Limits.**', 'README.md suite-run Limits bullet: found 0 times, want 1'],
        'llms.txt': ['- suite-run: there is no', 'llms.txt "- suite-run: there is no" bullet: found 0 times, want 1'],
    };
    for (const doc of Object.keys(DOCS)) {
        assert.deepEqual(checkSuiteRunDoc(doc, good[doc]), []);
        assert.deepEqual(checkSuiteRunDoc(doc, edit(good[doc], clause, '')),
            [`${doc}: the suite-run limit does not name --context`]);
        assert.deepEqual(checkSuiteRunDoc(doc, edit(good[doc], clause, ' and its `--context-x`')),
            [`${doc}: the suite-run limit does not name --context`]);
        assert.deepEqual(checkSuiteRunDoc(doc, edit(good[doc], bullet[doc][0], '- other')), [bullet[doc][1]]);
    }
    const root = 'OPTS="--tools --only"\nrun "$tool"\n';
    assert.deepEqual(checkSuiteRunRoot(root), []);
    assert.deepEqual(checkSuiteRunRoot(edit(root, 'run "$tool"', 'run "$tool" --context')),
        ['suite-run.sh: holds --context 1 times, want 0 (the docs say it is not offered)']);
    assert.deepEqual(checkSuiteRunRoot(''), ['suite-run.sh: 0 OPTS= lines, want 1']);
});

test('D5 the README list of the context mode names exactly the test files on disk', () => {
    assert.deepEqual(checkFileList(rd('README.md'), readdirSync(join(ROOT, 'test'))), []);
});
test('D5 controls: a missing, a stale, a doubled name, an empty list and an empty directory are each named', () => {
    const [a, b, c] = ['bytecode-budget-context.test.mjs', 'bytecode-budget-ctxmut-lib.mjs',
        'bytecode-context-docs.test.mjs'];
    const dir = [a, b, c, 'bytecode-budget.test.mjs', 'pack.test.mjs'];
    const doc = (names) => `${LIST_HEAD} (repo-only):\n\n${names.map((n) => `- \`test/${n}\` (1): x.\n`).join('')}` +
        '\nTest files of another tool:\n\n- `test/pack.test.mjs` (1)\n';
    const pre = 'README.md file list:';
    assert.deepEqual(checkFileList(doc([a, b, c]), dir), []);
    assert.deepEqual(checkFileList(doc([c, a, b]), dir), [], 'the order of the names is free');
    assert.deepEqual(checkFileList(doc([a, c]), dir), [`${pre} ${b} 0 times, want 1`]);
    assert.deepEqual(checkFileList(edit(doc([a, b, c]), `${b}\` (1)`, `${b}\``), dir), [`${pre} ${b} 0 times, want 1`],
        'an entry is a name and its parenthesis');
    assert.deepEqual(checkFileList(doc([a, b, c]), [a, c]), [`${pre} ${b} is not such a file on disk`]);
    assert.deepEqual(checkFileList(doc([a, b, b, c]), dir), [`${pre} ${b} 2 times, want 1`]);
    assert.deepEqual(checkFileList(doc([]), dir),
        [...[a, b, c].map((n) => `${pre} ${n} 0 times, want 1`), `${pre} names no file`]);
    assert.deepEqual(checkFileList(doc([]), []),
        [`${pre} names no file`, 'test/: no file of the context mode on disk']);
    assert.deepEqual(checkFileList('', dir), [`README.md "${LIST_HEAD}": found 0 times, want 1`]);
    assert.throws(() => checkFileList(null, dir), TypeError, 'a crash is never a problem text');
});
