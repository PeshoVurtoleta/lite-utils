// test/import-audit-docs.test.mjs -- doc truth for import-audit (ia-140 G7 B3), from G7/s17/CONTRACT.md; plus the
// README Testing-list rows (s26 B2 TASK 5, ASSERTION A5).
// Spawns: ONE `bash import-audit.sh -h` through capSync (0 node spawns), plus two git spawns through capSync (cat-file
// -e and show of the 5732c51 README, the Testing-list history row). Everything else is static reads; the planted
// copies of the controls are in-memory strings. Checkers are pure; each live row and its controls share one checker.
// History form as pack.test.mjs: a missing pin skips locally with a reason and FAILS under CI=true.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { capSync } from './spawn-cap.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const rd = (n) => readFileSync(join(ROOT, n), 'utf8');
const collapse = (s) => s.replace(/\s+/g, ' ').trim();
const count = (s, t) => s.split(t).length - 1;

// ---- CONTRACT phrases ----
const R22 = 'Node 22: trackPromises unsupported, the PromiseHook guard cannot hold';
const RMAJ = 'Node <N>: not a measured major for import-audit (24, 26, 27)';
const GC = 'young GCs are REPORTED only and never change the verdict';
const SWEEP = new RegExp('seven bash|all eight|eight (tools|commands|standalone)|Eight standalone|' +
    'six other bash|seven of the eight|The eighth|' +
    // heap-count-diff (the tenth tool): the phrases the nine-tool docs carried
    'Ten standalone|nine self-contained|eight bash|[Tt]en commands|all nine tools|run all nine \\(|' +
    'nine standalone CLIs|[Tt]he nine tools|nine bash roots|nine bash, one node|' +
    'nine of the ten need|The ninth|tenth command|other six bash|Run all seven|' +
    // ir-diff (the eleventh tool): the phrases the ten-tool docs carried
    'Eleven (standalone|commands)|ten self-contained|nine bash|eleven commands|all ten( tools)?|The ten tools|' +
    'ten standalone CLIs|ten bash roots|ten bash, one node|ten of the eleven|The tenth, `alloc|' +
    '[Aa]n eleventh command|The eleventh command|seven other bash|Seven of the bash tools');
const KIND = {
    readme: '- `import-audit` does not detect (LEDGER #182): ',
    llms: '- #182: import-audit does not detect: ',
};

// ---- spans (CONTRACT S) ----
function lineSpan(text, isStart, isStop, what) {
    const L = text.split('\n');
    const i = L.findIndex(isStart);
    if (i < 0) throw new Error(`${what}: span start not found`);
    let j = i + 1;
    while (j < L.length && !isStop(L[j])) j++;
    return L.slice(i, j).join('\n');
}
const readmeSpan = (t) => lineSpan(t, (l) => l === '## import-audit', (l) => l.startsWith('## '),
    'README import-audit');
const llmsSpan = (t) => lineSpan(t, (l) => l === '### import-audit (import-audit.sh)',
    (l) => l.startsWith('## ') || l.startsWith('### '), 'llms.txt import-audit');
const roadmapSpan = (t) => lineSpan(t, (l) => l.startsWith('- L1 import-audit.sh'),
    (l) => l.startsWith('- ') || l.startsWith('#'), 'ROADMAP L1');
function changelogSpan(t) {
    const L = t.split('\n');
    const u = L.findIndex((l) => l.startsWith('## [1.4.0] - '));
    if (u < 0) throw new Error('CHANGELOG: no [1.4.0]');
    let e = u + 1;
    while (e < L.length && !L[e].startsWith('## ')) e++;
    const head = '- import-audit (`import-audit.sh`, `bin: import-audit`, ';
    let i = -1, added = false;
    for (let k = u + 1; k < e; k++) {
        if (L[k].startsWith('### ')) added = L[k].trim() === '### Added';
        else if (added && L[k].startsWith(head)) { i = k; break; }
    }
    if (i < 0) throw new Error('CHANGELOG: import-audit bullet under [1.4.0] ### Added not found');
    let j = i + 1;
    while (j < e && L[j].startsWith('  ')) j++;
    return L.slice(i, j).join('\n');
}

// ---- A1: the Known-limits bullet vs the -h "Not detected" block ----
function notDetectedBlock(h) {
    const L = h.split('\n');
    const i = L.indexOf('Not detected (known limits):');
    if (i < 0) throw new Error('-h: no "Not detected (known limits):" line');
    const b = [];
    for (let k = i + 1; k < L.length && L[k].startsWith(' '); k++) b.push(L[k]);
    return collapse(b.join('\n'));
}
function knownLimitsBullet(doc, kind) {
    const L = doc.split('\n');
    const s = L.findIndex((l) => l === '## Known limits');
    if (s < 0) throw new Error('no "## Known limits" section');
    let e = s + 1;
    while (e < L.length && !L[e].startsWith('## ')) e++;
    const first = L.slice(s, e).findIndex((l) => l.startsWith(KIND[kind]));
    if (first < 0) throw new Error(`no import-audit bullet starting ${KIND[kind]}`);
    const out = [L[s + first]];
    for (let k = s + first + 1; k < e; k++) {
        const l = L[k];
        if (l.trim() === '' || l.startsWith('- ') || l.startsWith('#')) break;
        out.push(l);
    }
    return collapse(out.join('\n'));
}
function checkKnownLimits(doc, kind, block) {
    assert.ok(Buffer.byteLength(block) >= 1000, `block is ${Buffer.byteLength(block)} bytes, want >= 1000`);
    const got = knownLimitsBullet(doc, kind);
    const pre = collapse(KIND[kind]);
    assert.ok(got.startsWith(pre), 'bullet prefix');
    assert.equal(got.slice(pre.length).trim(), block, 'bullet body != -h Not detected block (compared whole)');
}
// plant: a README / llms-shaped doc carrying a bullet for `body`, wrapped at 120 columns (in memory only).
function wrap(first, body) {
    const lines = [];
    let cur = first.trimEnd();
    for (const w of body.split(' ')) {
        if (cur.length + 1 + w.length > 120) { lines.push(cur); cur = '  ' + w; } else cur += ' ' + w;
    }
    lines.push(cur);
    return lines.join('\n');
}
const plant = (kind, body) =>
    '# T\n\n## Known limits\n\n- other bullet\n' + wrap(KIND[kind], body) + '\n- next bullet\n\n## End\n';
const throwsOrFalse = (fn) => { try { fn(); return false; } catch { return true; } };

// ---- A2 / A3 / A4 checkers ----
function checkRefusals(span) {
    const c = collapse(span);
    assert.ok(c.includes(R22), 'missing the Node 22 refusal string');
    assert.ok(c.includes(RMAJ), 'missing the not-a-measured-major refusal string');
    assert.equal(count(c, '>= 24'), 0, '">= 24" must not appear');
}
function checkTier(span) {
    assert.equal(count(span, 'STATISTICAL'), 0, '"STATISTICAL" must not appear');
    assert.ok(collapse(span).includes(GC), 'missing the young-GC REPORTED-only phrase');
}
function checkSweep(text) {
    const hits = text.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => SWEEP.test(l)).map(([n]) => n);
    assert.deepEqual(hits, [], `stale tool-count phrasing on lines ${hits.join(', ')}`);
    // F408: a phrase wrapped across lines only shows in the collapsed text.
    const wrapped = collapse(text).match(new RegExp(SWEEP.source, 'g')) || [];
    assert.deepEqual(wrapped, [], `stale tool-count phrasing (wrapped) : ${wrapped.join(' | ')}`);
}
// F409: the watched-prototype wording in the README import-audit span.
function checkProtoWording(span) {
    const c = collapse(span);
    assert.ok(c.includes('every data-property global function that has one'), 'missing "every data-property global"');
    assert.ok(c.includes('not an accessor global such as `Buffer`'), 'missing "not an accessor global such as Buffer"');
}
// F411: the import-audit bullet is the top-level bullet right after the LAST code-size-diff bullet.
function checkPlacement(doc, kind) {
    const L = doc.split('\n');
    const s = L.findIndex((l) => l === '## Known limits');
    if (s < 0) throw new Error('no "## Known limits" section');
    let e = s + 1;
    while (e < L.length && !L[e].startsWith('## ')) e++;
    const bullets = L.slice(s, e).filter((l) => l.startsWith('- '));
    const csd = (l) => (kind === 'readme' ? l.startsWith('- `code-size-diff`')
        : l.startsWith('- #') && l.slice(0, 30).includes(': code-size-diff:'));
    let last = -1, ia = -1;
    bullets.forEach((l, i) => { if (csd(l)) last = i; if (l.startsWith(KIND[kind])) ia = i; });
    assert.ok(last >= 0, 'no code-size-diff bullet in Known limits');
    assert.ok(ia >= 0, 'no import-audit bullet in Known limits');
    assert.equal(ia, last + 1, 'import-audit bullet is not right after the last code-size-diff bullet');
}
function paragraph(text, startsWith) {
    const L = text.split('\n');
    const i = L.findIndex((l) => l.startsWith(startsWith));
    if (i < 0) throw new Error(`no paragraph starting ${startsWith}`);
    let j = i;
    while (j < L.length && L[j].trim() !== '') j++;
    return L.slice(i, j).join('\n');
}
const checkNamed = (p) => assert.ok(p.includes('`import-audit`'), 'paragraph must name `import-audit`');

// ---- the one spawn ----
let H = null;
function help() {
    if (H === null) {
        const sh = join(ROOT, 'import-audit.sh');
        const r = capSync('bash', [sh, '-h'], { encoding: 'utf8' }, 60000, 'import-audit.sh -h');
        assert.equal(r.status, 2, r.stdout + r.stderr);   // -h exits 2 (usage)
        assert.ok(r.stdout.length > 0, 'empty -h stdout');
        H = r.stdout;
    }
    return H;
}

test('A1 -h exits 2 with non-empty stdout; the Not detected block is >= 1000 bytes', { skip }, () => {
    assert.ok(Buffer.byteLength(notDetectedBlock(help())) >= 1000);
});
test('A1 live: README Known-limits bullet == -h Not detected block', { skip }, () => {
    checkKnownLimits(rd('README.md'), 'readme', notDetectedBlock(help()));
});
test('A1 live: llms.txt Known-limits bullet == -h Not detected block', { skip }, () => {
    checkKnownLimits(rd('llms.txt'), 'llms', notDetectedBlock(help()));
});
const ITEMS = (b) => b.split('; ');
for (const kind of ['readme', 'llms']) {
    test(`A1 control: planted ${kind} bullet equal to the block passes`, { skip }, () => {
        const b = notDetectedBlock(help());
        checkKnownLimits(plant(kind, b), kind, b);
    });
    test(`A1 control: ${kind} bullet with one item dropped fails`, { skip }, () => {
        const b = notDetectedBlock(help());
        const it = ITEMS(b);
        assert.ok(it.length > 5);
        const bad = [...it.slice(0, 3), ...it.slice(4)].join('; ');
        assert.ok(throwsOrFalse(() => checkKnownLimits(plant(kind, bad), kind, b)), 'checker accepted a dropped item');
    });
    test(`A1 control: ${kind} bullet with one item added fails`, { skip }, () => {
        const b = notDetectedBlock(help());
        const bad = b.replace('worker threads;', 'worker threads; a planted extra item;');
        assert.notEqual(bad, b);
        assert.ok(throwsOrFalse(() => checkKnownLimits(plant(kind, bad), kind, b)), 'checker accepted an added item');
    });
    test(`A1 control: ${kind} bullet with one word changed fails`, { skip }, () => {
        const b = notDetectedBlock(help());
        const bad = b.replace('unhandled rejection', 'unhandled rejections');
        assert.notEqual(bad, b);
        assert.ok(throwsOrFalse(() => checkKnownLimits(plant(kind, bad), kind, b)), 'checker accepted a changed word');
    });
}
test('A1 control: a block under 1000 bytes is refused', { skip }, () => {
    assert.ok(throwsOrFalse(() => checkKnownLimits(plant('readme', 'short'), 'readme', 'short')));
});

test('A2 live: README import-audit span holds both refusal strings, no ">= 24"', () => {
    checkRefusals(readmeSpan(rd('README.md')));
});
test('A2 live: llms.txt import-audit span holds both refusal strings, no ">= 24"', () => {
    checkRefusals(llmsSpan(rd('llms.txt')));
});
test('A2 live: import-audit.sh holds both refusal strings (fixed-string)', () => {
    const s = rd('import-audit.sh');
    assert.ok(s.includes(R22), 'import-audit.sh lacks the Node 22 string');
    assert.ok(s.includes(RMAJ), 'import-audit.sh lacks the major string');
});
test('A2 live: CHANGELOG span carries both strings, no ">= 24"', () => {
    checkRefusals(changelogSpan(rd('CHANGELOG.md')));
});
test('A2 control: a span with both strings passes; one string deleted fails; ">= 24" added fails', () => {
    const ok = `x\n${R22}\n${RMAJ}\n`;
    checkRefusals(ok);
    assert.ok(throwsOrFalse(() => checkRefusals(ok.replace(R22, ''))));
    assert.ok(throwsOrFalse(() => checkRefusals(ok.replace(RMAJ, ''))));
    assert.ok(throwsOrFalse(() => checkRefusals(ok + 'needs >= 24\n')));
    assert.ok(throwsOrFalse(() => checkRefusals(ok + 'needs >=\n  24\n')));
});

test('A3 live: README import-audit span: GC tier phrase, no STATISTICAL', () => {
    checkTier(readmeSpan(rd('README.md')));
});
test('A3 live: llms.txt import-audit span: GC tier phrase, no STATISTICAL', () => {
    checkTier(llmsSpan(rd('llms.txt')));
});
test('A3 live: CHANGELOG import-audit span: GC tier phrase, no STATISTICAL', () => {
    checkTier(changelogSpan(rd('CHANGELOG.md')));
});
test('A3 live: ROADMAP L1 span: GC tier phrase, no STATISTICAL', () => { checkTier(roadmapSpan(rd('ROADMAP.md'))); });
test('A3 control: phrase passes (even wrapped); planted STATISTICAL fails; phrase removed fails', () => {
    const ok = 'a young GCs are REPORTED only and\n  never change the verdict b';
    checkTier(ok);
    assert.ok(throwsOrFalse(() => checkTier(ok + ' STATISTICAL')));
    assert.ok(throwsOrFalse(() => checkTier('a b')));
});

test('A4 live: README.md has 0 stale tool-count phrases', () => { checkSweep(rd('README.md')); });
test('A4 live: llms.txt has 0 stale tool-count phrases', () => { checkSweep(rd('llms.txt')); });
test('A4 live: README "After an npm install the" paragraph names `import-audit`', () => {
    checkNamed(paragraph(rd('README.md'), 'After an npm install the'));
});
test('A4 live: llms.txt "After an npm install the commands are in" block names `import-audit`', () => {
    checkNamed(paragraph(rd('llms.txt'), 'After an npm install the commands are in'));
});
test('A4 control: clean text passes; planted stale phrases fail; unnamed paragraph fails', () => {
    checkSweep('ten tools\n');
    for (const p of ['six other\nbash', 'all\n  eight']) {
        assert.ok(throwsOrFalse(() => checkSweep(`ok\nthe ${p} here\n`)), JSON.stringify(p));
    }
    for (const p of ['eight tools', 'all eight', 'seven bash', 'Eight standalone', 'The eighth', 'seven of the eight',
        'six other bash', 'eight commands', 'eight standalone', 'Ten standalone', 'nine self-contained', 'eight bash',
        'ten commands', 'Ten commands', 'all nine tools', 'run all nine (', 'nine standalone CLIs',
        'the nine tools', 'The nine tools', 'nine bash roots', 'nine bash, one node',
        'nine of the ten need', 'The ninth', 'tenth command', 'other six bash',
        'Run all seven']) {
        assert.ok(throwsOrFalse(() => checkSweep(`ok\nthe ${p} here\n`)), p);
    }
    checkNamed('x `import-audit` y');
    assert.ok(throwsOrFalse(() => checkNamed('x `deopt-diff` y')));
});

test('A4 control: the ten-tool phrases fail the sweep', () => {
    for (const p of ['Eleven standalone', 'Eleven commands', 'ten self-contained', 'nine bash scripts', 'nine bash tools',
        'ten bash roots', 'eleven commands', 'all eleven commands', 'all ten tools', 'all ten',
        'ten standalone CLIs', 'The ten tools', 'ten bash, one node', 'ten of the eleven', 'The tenth, `alloc-per-op`',
        'An eleventh command', 'The eleventh command', 'seven other bash', 'Seven of the bash tools']) {
        assert.ok(throwsOrFalse(() => checkSweep(`ok\nthe ${p} here\n`)), p);
    }
});

test('A4 control: the eleven-tool phrases pass the sweep', () => {
    for (const p of ['Twelve standalone', 'Twelve commands', 'eleven self-contained', 'ten bash scripts', 'ten bash tools',
        'eleven tools', 'all eleven tools', 'eleven bash scripts', 'eleven bash roots', 'twelve commands',
        'all twelve commands', 'eleven standalone CLIs', 'The eleven tools', 'eleven bash, one node',
        'eleven of the twelve', 'The eleventh, `alloc-per-op`', 'A twelfth command', 'The twelfth command',
        'Eight of the bash tools', 'eight compare two', 'Seven of the other bash diff tools', 'the seven driver-pair tools']) {
        checkSweep(`ok\nthe ${p} here\n`);
    }
});

test('F409 live: README import-audit span says every data-property global function; not an accessor global',
    () => { checkProtoWording(readmeSpan(rd('README.md'))); });
test('F409 live: -h says the watched prototypes come from a globalThis data property', { skip }, () => {
    assert.ok(collapse(help()).includes('`.prototype` of every globalThis data property whose value is a function'));
});
test('F409 control: old wording fails; wrapped new wording passes', () => {
    const neu = 'x (the 11 hidden intrinsics, and the `.prototype` of every data-property global function\n' +
        '  that has one; not an accessor global such as\n  `Buffer`) y';
    checkProtoWording(neu);
    const old = 'x (the 11 hidden intrinsics, and the `.prototype` of every global function that has one) y';
    assert.ok(throwsOrFalse(() => checkProtoWording(old)));
    assert.ok(throwsOrFalse(() => checkProtoWording(neu.replace('data-property ', ''))), 'data-property');
    assert.ok(throwsOrFalse(() => checkProtoWording(neu.replace('not an accessor', 'not a'))), 'Buffer clause');
});

test('F411 live: README import-audit bullet follows the last code-size-diff bullet', () => {
    checkPlacement(rd('README.md'), 'readme');
});
test('F411 live: llms.txt import-audit bullet follows the last code-size-diff bullet', () => {
    checkPlacement(rd('llms.txt'), 'llms');
});
test('F411 control: right order passes; ia before csd fails; another bullet between fails', () => {
    for (const kind of ['readme', 'llms']) {
        const csd = kind === 'readme' ? '- `code-size-diff`: a\n  cont' : '- #160: code-size-diff: a\n  cont';
        const ia = KIND[kind] + 'body';
        const mk = (...b) => '# T\n\n## Known limits\n\n- first\n' + b.join('\n') + '\n\n## End\n';
        checkPlacement(mk(csd, ia, '- tail'), kind);
        checkPlacement(mk(csd, csd, ia), kind);
        assert.ok(throwsOrFalse(() => checkPlacement(mk(ia, csd, '- tail'), kind)), kind + ' ia before csd');
        assert.ok(throwsOrFalse(() => checkPlacement(mk(csd, '- other', ia), kind)), kind + ' bullet between');
        assert.ok(throwsOrFalse(() => checkPlacement(mk('- x', ia), kind)), kind + ' no csd');
        assert.ok(throwsOrFalse(() => checkPlacement(mk(csd, '- x'), kind)), kind + ' no ia');
        const lone = '# T\n\n## Known limits\n\n' + ia + '\n';
        assert.ok(throwsOrFalse(() => checkPlacement(lone, kind)), kind + ' ia first, no csd');
    }
});

// ---- Testing list (s26 B2 TASK 5, ASSERTION A5): README "Test files of import-audit" == the files on disk ----
// Oracle: readdirSync(test/) (every test/import-audit-* and test/ia-* file), never a list copied from the README.
// The section runs from the line starting "Test files of import-audit" to the next line starting "Scripts:". A file is
// LISTED when a bullet (a "- " line plus its "  " continuations) in that section holds its backticked `test/...` name
// followed by " (" (its count or role): a prose mention (", with the shared rows in `test/import-audit-rows.mjs`." or
// "this file and `test/spawn-cap.test.mjs`,") is not a listing. Every disk file listed exactly once; nothing else.
// 1.4.0: the section lists 19 files and lacks test/import-audit-b7stall.test.mjs and
// test/import-audit-namekill.test.mjs
const README_SHA = '5732c51';
const CI_STRICT = process.env.CI === 'true';
const histSkip = (have) => (have === true || CI_STRICT ? false : have);
const histGate = (have) => { if (have !== true) assert.fail(`${have} (CI=true: a history row fails, never skips)`); };
// git child env: no inherited git steering, no global config, no editor (as pack.test.mjs)
function gitEnv() {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (k.startsWith('GIT_')) delete e[k];
    for (const k of ['NODE', 'NODE_OPTIONS', 'EDITOR', 'VISUAL']) delete e[k];
    e.GIT_CONFIG_GLOBAL = '/dev/null';
    e.GIT_CONFIG_NOSYSTEM = '1';
    e.NODE_V8_COVERAGE = undefined;
    return e;
}
const haveReadme = capSync('git', ['cat-file', '-e', `${README_SHA}^{commit}`],
    { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000, 'git cat-file README').status === 0
    ? true : `commit ${README_SHA} not available (shallow clone?)`;
const TL_START = 'Test files of import-audit';
const TL_STOP = 'Scripts:';
const TL_NAME_RE = /`(test\/[^`\s]+)` \(/g;
const iaDiskNames = () => readdirSync(join(ROOT, 'test'), { withFileTypes: true })
    .filter((d) => d.isFile() && /^(import-audit-|ia-)/.test(d.name)).map((d) => `test/${d.name}`).sort();
// (README text, disk names) -> problems; a missing or doubled anchor, or no end line, is one finding (fails closed)
function testingListProblems(readme, diskNames) {
    const L = readme.split('\n');
    const at = L.flatMap((l, i) => (l.startsWith(TL_START) ? [i] : []));
    if (at.length !== 1) return [`README: ${at.length} "${TL_START}" lines, want 1`];
    let e = at[0] + 1;
    while (e < L.length && !L[e].startsWith(TL_STOP)) e++;
    if (e === L.length) return [`README: no "${TL_STOP}" line after "${TL_START}"`];
    const bullets = [];
    let cur = null;
    for (const l of L.slice(at[0] + 1, e)) {
        if (l.startsWith('- ')) { if (cur !== null) bullets.push(cur); cur = l; }
        else if (cur !== null && l.startsWith('  ')) cur += ' ' + l;
        else if (cur !== null) { bullets.push(cur); cur = null; }
    }
    if (cur !== null) bullets.push(cur);
    const listed = bullets.flatMap((b) => [...collapse(b).matchAll(TL_NAME_RE)].map((m) => m[1]));
    const p = [];
    for (const n of diskNames) if (!listed.includes(n)) p.push(`README lacks ${n}`);
    const seen = new Set();
    for (const n of listed) {
        if (seen.has(n)) continue;
        seen.add(n);
        if (!diskNames.includes(n)) p.push(`README lists ${n}, not on disk`);
        const k = listed.filter((x) => x === n).length;
        if (k > 1) p.push(`README lists ${n} ${k} times`);
    }
    return p;
}

test('Testing live: README "Test files of import-audit" lists exactly the test/import-audit-* + test/ia-* files on '
    + 'disk, each once (s26 A5)', () => {
    const names = iaDiskNames();
    assert.ok(names.length >= 20, `only ${names.length} test/import-audit-* + test/ia-* files on disk`);
    assert.deepEqual(testingListProblems(rd('README.md'), names), []);
});
test('Testing controls: a stale name, an extra disk name, a duplicate, the anchor removed and the end line removed '
    + 'give 1 finding each; a stale bullet before the anchor or after "Scripts:" gives 0', () => {
    const r = rd('README.md');
    const names = iaDiskNames();
    const sub = (from, to) => {
        assert.equal(r.split(from).length - 1, 1, `control anchor ${JSON.stringify(from)}`);
        return r.split(from).join(to);
    };
    const END = '\nScripts: ';
    const STALE = '- `test/import-audit-gone.test.mjs` (3): a stale name.\n';
    const cases = [
        ['stale name', sub(END, `\n${STALE}${END}`), names,
            'README lists test/import-audit-gone.test.mjs, not on disk'],
        ['extra disk name', r, [...names, 'test/ia-extra.test.mjs'], 'README lacks test/ia-extra.test.mjs'],
        ['duplicate', sub(END, '\n- `test/ia-live.mjs` (again).\n' + END), names,
            'README lists test/ia-live.mjs 2 times'],
        ['anchor removed', sub(TL_START, 'Test files of the toolkit'), names, `README: 0 "${TL_START}" lines, want 1`],
        ['end line removed', sub(END, '\nScript list: '), names, `README: no "${TL_STOP}" line after "${TL_START}"`],
    ];
    for (const [label, text, disk, want] of cases) assert.deepEqual(testingListProblems(text, disk), [want], label);
    const outside = [sub(TL_START, `${STALE}\n${TL_START}`), sub(END, `${END}x\n\n${STALE}`)];
    for (const text of outside) assert.deepEqual(testingListProblems(text, names), [], 'a bullet outside the section');
});
test(`Testing RED (history): the ${README_SHA} README (1.4.0) gives exactly ["README lacks `
    + 'test/import-audit-b2.test.mjs", "README lacks test/import-audit-b7stall.test.mjs", '
    + '"README lacks test/import-audit-namekill.test.mjs", "README lacks test/import-audit-qa.test.mjs"]',
    { skip: histSkip(haveReadme) }, () => {
    histGate(haveReadme);
    const g = capSync('git', ['show', `${README_SHA}:README.md`], { cwd: ROOT, encoding: 'utf8', env: gitEnv() }, 30000,
        'git show README');
    assert.equal(g.status, 0, `git show ${README_SHA}:README.md failed (CI_STRICT: an unreachable pin is a failure): `
        + g.stderr);
    assert.deepEqual(testingListProblems(g.stdout, iaDiskNames()), ['README lacks test/import-audit-b2.test.mjs',
        'README lacks test/import-audit-b7stall.test.mjs', 'README lacks test/import-audit-namekill.test.mjs',
        'README lacks test/import-audit-qa.test.mjs']);
});
