// test/heap-count-diff-docs.test.mjs -- doc truth for heap-count-diff (hcd G2a B4, A-DOCPIN): the README.md and
// llms.txt Known-limits bullets equal the -h "Not detected" block, compared whole. Modelled on import-audit-docs A1.
// Spawns: ONE `bash heap-count-diff.sh -h` through capSync (0 node, 0 git). The controls are in-memory strings built
// from the -h text by generic mutations (no wording of the block is pinned here); each asserts its own reason text.
// Old docs: both live rows fail with "no heap-count-diff bullet". No root: every row that reads -h fails, none skips.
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

const HEADER = 'Not detected (known limits):';
const MIN_ITEMS = 4;
const KIND = {
    readme: '- `heap-count-diff` does not detect (LEDGER #232): ',
    llms: '- #232: heap-count-diff does not detect: ',
};
const DIFFERS = /bullet body != -h Not detected block/;

function notDetectedBlock(h) {
    const L = h.split('\n');
    const at = L.flatMap((l, i) => (l === HEADER ? [i] : []));
    assert.equal(at.length, 1, `-h: ${at.length} "${HEADER}" lines, want 1`);
    const b = [];
    for (let k = at[0] + 1; k < L.length && L[k].startsWith(' '); k++) b.push(L[k]);
    return collapse(b.join('\n'));
}
function knownLimitsBullet(doc, kind) {
    const L = doc.split('\n');
    const s = L.indexOf('## Known limits');
    assert.ok(s >= 0, 'no "## Known limits" section');
    let e = s + 1;
    while (e < L.length && !L[e].startsWith('## ')) e++;
    const at = [];
    for (let k = s + 1; k < e; k++) if (L[k].startsWith(KIND[kind])) at.push(k);
    assert.ok(at.length > 0, `no heap-count-diff bullet starting ${KIND[kind]}`);
    assert.equal(at.length, 1, `${at.length} heap-count-diff bullets, want 1`);
    const out = [L[at[0]]];
    for (let k = at[0] + 1; k < e; k++) {
        const l = L[k];
        if (l.trim() === '' || l.startsWith('- ') || l.startsWith('#')) break;
        out.push(l);
    }
    return collapse(out.join('\n'));
}
function checkKnownLimits(doc, kind, block) {
    const n = block.split('; ').length;
    assert.ok(n >= MIN_ITEMS, `-h block has ${n} item(s), want >= ${MIN_ITEMS}`);
    const got = knownLimitsBullet(doc, kind);
    assert.equal(got.slice(collapse(KIND[kind]).length).trim(), block,
        'bullet body != -h Not detected block (compared whole)');
}
// plant: a doc-shaped string carrying `copies` bullets for `body`, wrapped at 120 columns (in memory only).
function wrap(first, body) {
    const lines = [];
    let cur = first.trimEnd();
    for (const w of body.split(' ')) {
        if (cur.length + 1 + w.length > 120) { lines.push(cur); cur = '  ' + w; } else cur += ' ' + w;
    }
    lines.push(cur);
    return lines.join('\n');
}
const plant = (kind, body, copies = 1) => '# T\n\n## Known limits\n\n- other bullet\n'
    + `${wrap(KIND[kind], body)}\n`.repeat(copies) + '- next bullet\n\n## End\n';
// one word changed: the first word of 4 or more letters gets a suffix.
function changeWord(s) {
    const out = s.replace(/[A-Za-z]{4,}/, (w) => `${w}x`);
    assert.notEqual(out, s, 'the word mutation changed nothing');
    return out;
}

let H = null;
function help() {
    if (H === null) {
        const sh = join(ROOT, 'heap-count-diff.sh');
        const r = capSync('bash', [sh, '-h'], { encoding: 'utf8' }, 60000, 'heap-count-diff.sh -h');
        assert.equal(r.status, 2, r.stdout + r.stderr);   // -h exits 2 (usage)
        H = r.stdout;
    }
    return H;
}
const block = () => notDetectedBlock(help());

test(`-h exits 2 and its Not detected block has >= ${MIN_ITEMS} items, the two unused mechanisms among them`,
    { skip }, () => {
    const b = block();
    assert.ok(b.split('; ').length >= MIN_ITEMS, b);
    for (const w of ['--trace-gc-object-stats', 'v8.queryObjects']) assert.ok(b.includes(w), `-h block lacks ${w}`);
});
test('live: README Known-limits bullet == -h Not detected block', { skip }, () => {
    checkKnownLimits(rd('README.md'), 'readme', block());
});
test('live: llms.txt Known-limits bullet == -h Not detected block', { skip }, () => {
    checkKnownLimits(rd('llms.txt'), 'llms', block());
});
for (const kind of ['readme', 'llms']) {
    test(`control: planted ${kind} bullet equal to the block passes`, { skip }, () => {
        checkKnownLimits(plant(kind, block()), kind, block());
    });
    test(`control: ${kind} bullet with one item dropped fails`, { skip }, () => {
        const it = block().split('; ');
        const bad = [it[0], ...it.slice(2)].join('; ');
        assert.throws(() => checkKnownLimits(plant(kind, bad), kind, block()), DIFFERS);
    });
    test(`control: ${kind} bullet with one item added fails`, { skip }, () => {
        const it = block().split('; ');
        const bad = [it[0], 'a planted extra item', ...it.slice(1)].join('; ');
        assert.throws(() => checkKnownLimits(plant(kind, bad), kind, block()), DIFFERS);
    });
    test(`control: ${kind} bullet with one word changed fails`, { skip }, () => {
        assert.throws(() => checkKnownLimits(plant(kind, changeWord(block())), kind, block()), DIFFERS);
    });
}
test('control: one word changed in the -h block fails against the unchanged bullet', { skip }, () => {
    for (const kind of ['readme', 'llms']) {
        assert.throws(() => checkKnownLimits(plant(kind, block()), kind, changeWord(block())), DIFFERS, kind);
    }
});
test('control: the -h header 0 times or 2 times is refused', { skip }, () => {
    const h = help();
    const parts = h.split(`${HEADER}\n`);
    assert.equal(parts.length, 2, 'header anchor');
    assert.throws(() => notDetectedBlock(parts.join('\n')), /-h: 0 "Not detected \(known limits\):" lines/);
    assert.throws(() => notDetectedBlock(`${h}\n${HEADER}\n  x\n`), /-h: 2 "Not detected \(known limits\):" lines/);
});
test('control: a doc bullet prefix 0 times or 2 times is refused', { skip }, () => {
    for (const kind of ['readme', 'llms']) {
        assert.throws(() => checkKnownLimits(plant(kind, block(), 0), kind, block()),
            /no heap-count-diff bullet/, kind);
        assert.throws(() => checkKnownLimits(plant(kind, block(), 2), kind, block()),
            /2 heap-count-diff bullets/, kind);
    }
});
test('control: a 1-item block is refused, even with an equal bullet', { skip }, () => {
    for (const kind of ['readme', 'llms']) {
        assert.throws(() => checkKnownLimits(plant(kind, 'one item'), kind, 'one item'), /block has 1 item/, kind);
    }
});
