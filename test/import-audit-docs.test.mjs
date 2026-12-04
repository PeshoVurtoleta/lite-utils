// test/import-audit-docs.test.mjs -- doc truth for import-audit (ia-140 G7 B3), from G7/s17/CONTRACT.md.
// ONE spawn: `bash import-audit.sh -h` through capSync (0 node spawns). Everything else is static reads; the planted
// copies of the controls are in-memory strings. Checkers are pure; each live row and its controls share one checker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
    'six other bash|seven of the eight|The eighth');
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
    const u = L.findIndex((l) => l.startsWith('## [Unreleased]'));
    if (u < 0) throw new Error('CHANGELOG: no [Unreleased]');
    let e = u + 1;
    while (e < L.length && !L[e].startsWith('## ')) e++;
    const head = '- import-audit (`import-audit.sh`, `bin: import-audit`, ';
    let i = -1, added = false;
    for (let k = u + 1; k < e; k++) {
        if (L[k].startsWith('### ')) added = L[k].trim() === '### Added';
        else if (added && L[k].startsWith(head)) { i = k; break; }
    }
    if (i < 0) throw new Error('CHANGELOG: import-audit bullet under [Unreleased] ### Added not found');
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
    checkSweep('nine tools\n');
    for (const p of ['eight tools', 'all eight', 'seven bash', 'Eight standalone', 'The eighth', 'seven of the eight',
        'six other bash', 'eight commands', 'eight standalone']) {
        assert.ok(throwsOrFalse(() => checkSweep(`ok\nthe ${p} here\n`)), p);
    }
    checkNamed('x `import-audit` y');
    assert.ok(throwsOrFalse(() => checkNamed('x `deopt-diff` y')));
});
