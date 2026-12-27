// test/ir-diff-docs.test.mjs -- doc truth for ir-diff (l8 G2a B4, A-DOCPIN): the README.md and llms.txt Known-limits
// bullets equal the -h "Not detected" block, compared whole; the LEDGER number is LEARNED from the README bullet (llms
// carries the same one, LEDGER.md has exactly one "**#<n> ir-diff" line). Modelled on heap-count-diff-docs.
// Spawns: ONE `bash ir-diff.sh -h` through capSync (0 node, 0 git). The controls are in-memory strings built from the
// -h text by generic mutations plus planted documents; each asserts its own reason text.
// Without the docs the four live rows are red with "no ir-diff bullet". Old code (no root): every
// row that reads -h fails, none skips.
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
const NAMED = ['two functions named NAME', 'OSR', 'a trace and a log that agree but are not V8\'s', 'Turbolev'];
const KIND = {
    readme: { re: /^- `ir-diff` does not detect \(LEDGER #(\d+)\): /, make: (n) => `- \`ir-diff\` does not detect (LEDGER #${n}): ` },
    llms: { re: /^- #(\d+): ir-diff does not detect: /, make: (n) => `- #${n}: ir-diff does not detect: ` },
};
const DIFFERS = /bullet body != -h Not detected block/;
const N = '999';   // planted number of the controls

function cleanEnv() {
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (k.startsWith('GIT_')) env[k] = undefined;
    for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS',
        'NODE_TEST_CONTEXT', 'EDITOR', 'VISUAL', 'TMPDIR', 'POSIXLY_CORRECT', 'SHELLOPTS', 'BASHOPTS', 'BASH_ENV',
        'ENV', 'CDPATH', 'OUT_NAMES']) env[k] = undefined;
    return env;
}

function notDetectedBlock(h) {
    const L = h.split('\n');
    const at = L.flatMap((l, i) => (l === HEADER ? [i] : []));
    assert.equal(at.length, 1, `-h: ${at.length} "${HEADER}" lines, want 1`);
    const b = [];
    for (let k = at[0] + 1; k < L.length && L[k].startsWith(' '); k++) b.push(L[k]);
    return collapse(b.join('\n'));
}
// The one ir-diff bullet inside `## Known limits` -> { n, body }.
function knownLimitsBullet(doc, kind) {
    const L = doc.split('\n');
    const s = L.indexOf('## Known limits');
    assert.ok(s >= 0, 'no "## Known limits" section');
    let e = s + 1;
    while (e < L.length && !L[e].startsWith('## ')) e++;
    const at = [];
    for (let k = s + 1; k < e; k++) if (KIND[kind].re.test(L[k])) at.push(k);
    assert.ok(at.length > 0, `no ir-diff bullet (${kind}, ${KIND[kind].make('<n>')})`);
    assert.equal(at.length, 1, `${at.length} ir-diff bullets, want 1`);
    const out = [L[at[0]]];
    for (let k = at[0] + 1; k < e; k++) {
        const l = L[k];
        if (l.trim() === '' || l.startsWith('- ') || l.startsWith('#')) break;
        out.push(l);
    }
    const n = KIND[kind].re.exec(L[at[0]])[1];
    return { n, body: collapse(out.join('\n')).slice(collapse(KIND[kind].make(n)).length).trim() };
}
function checkKnownLimits(doc, kind, block) {
    const n = block.split('; ').length;
    assert.ok(n >= MIN_ITEMS, `-h block has ${n} item(s), want >= ${MIN_ITEMS}`);
    assert.equal(knownLimitsBullet(doc, kind).body, block, 'bullet body != -h Not detected block (compared whole)');
}
function checkSameNumber(readme, llms) {
    const a = knownLimitsBullet(readme, 'readme').n;
    const b = knownLimitsBullet(llms, 'llms').n;
    assert.equal(b, a, `llms.txt number #${b} != README number #${a}`);
}
function checkLedger(readme, ledger) {
    const { n } = knownLimitsBullet(readme, 'readme');
    const got = ledger.split('\n').filter((l) => l.startsWith(`**#${n} ir-diff`)).length;
    assert.equal(got, 1, `LEDGER.md: ${got} "**#${n} ir-diff" lines, want 1`);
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
const plant = (kind, body, copies = 1, n = N) => '# T\n\n## Known limits\n\n- other bullet\n'
    + `${wrap(KIND[kind].make(n), body)}\n`.repeat(copies) + '- next bullet\n\n## End\n';
// one word changed: the first word of 4 or more letters gets a suffix.
function changeWord(s) {
    const out = s.replace(/[A-Za-z]{4,}/, (w) => `${w}x`);
    assert.notEqual(out, s, 'the word mutation changed nothing');
    return out;
}

let H = null;
function help() {
    if (H === null) {
        const sh = join(ROOT, 'ir-diff.sh');
        const r = capSync('bash', [sh, '-h'], { encoding: 'utf8', env: cleanEnv() }, 60000, 'ir-diff.sh -h');
        assert.equal(r.status, 2, r.stdout + r.stderr);   // -h exits 2 (usage)
        H = r.stdout;
    }
    return H;
}
const block = () => notDetectedBlock(help());

test(`-h exits 2 and its Not detected block has >= ${MIN_ITEMS} items, the four named limits in separate items`,
    { skip }, () => {
    const items = block().split('; ');
    assert.ok(items.length >= MIN_ITEMS, block());
    const at = NAMED.map((w) => items.findIndex((it) => it.includes(w)));
    for (let k = 0; k < NAMED.length; k++) assert.ok(at[k] >= 0, `-h block lacks ${NAMED[k]}`);
    assert.equal(new Set(at).size, NAMED.length, `named limits share an item: ${at.join()}`);
});
test('live: README Known-limits bullet == -h Not detected block', { skip }, () => {
    checkKnownLimits(rd('README.md'), 'readme', block());
});
test('live: llms.txt Known-limits bullet == -h Not detected block', { skip }, () => {
    checkKnownLimits(rd('llms.txt'), 'llms', block());
});
test('live: llms.txt carries the LEDGER number of the README bullet', { skip }, () => {
    checkSameNumber(rd('README.md'), rd('llms.txt'));
});
test('live: LEDGER.md has exactly one "**#<n> ir-diff" line for the README number', { skip }, () => {
    checkLedger(rd('README.md'), rd('LEDGER.md'));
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
        assert.throws(() => checkKnownLimits(plant(kind, block(), 0), kind, block()), /no ir-diff bullet/, kind);
        assert.throws(() => checkKnownLimits(plant(kind, block(), 2), kind, block()), /2 ir-diff bullets/, kind);
    }
});
test('control: a 1-item block is refused, even with an equal bullet', { skip }, () => {
    for (const kind of ['readme', 'llms']) {
        assert.throws(() => checkKnownLimits(plant(kind, 'one item'), kind, 'one item'), /block has 1 item/, kind);
    }
});
test('control: equal README / llms numbers pass, different numbers fail', { skip }, () => {
    checkSameNumber(plant('readme', block()), plant('llms', block()));
    assert.throws(() => checkSameNumber(plant('readme', block()), plant('llms', block(), 1, '998')),
        /llms\.txt number #998 != README number #999/);
});
test('control: the LEDGER line once passes, absent or doubled fails', { skip }, () => {
    const readme = plant('readme', block());
    const line = `**#${N} ir-diff planted entry**`;
    checkLedger(readme, `# L\n\n${line}\n`);
    assert.throws(() => checkLedger(readme, `# L\n\n**#${N}0 ir-diff other**\n`), /0 "\*\*#999 ir-diff" lines/);
    assert.throws(() => checkLedger(readme, `# L\n\n${line}\n${line}\n`), /2 "\*\*#999 ir-diff" lines/);
});
test('control: a bullet outside "## Known limits" does not count', { skip }, () => {
    for (const kind of ['readme', 'llms']) {
        const stray = `## Other\n\n${wrap(KIND[kind].make(N), block())}\n`;
        const none = `${plant(kind, block(), 0)}\n${stray}`;
        assert.throws(() => checkKnownLimits(none, kind, block()), /no ir-diff bullet/, kind);
        checkKnownLimits(`${stray}\n${plant(kind, block())}`, kind, block());
    }
});
