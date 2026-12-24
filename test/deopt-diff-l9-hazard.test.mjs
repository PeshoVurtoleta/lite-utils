// test/deopt-diff-l9-hazard.test.mjs -- damaged invalidation lines through ../deopt-diff.sh: a real `[marking dependent code`
// line that is cut, glued after other output, or holds a NUL or a CR must end NO-VERDICT, never SAME. The trace text is built
// here from the captures in test/fixtures/deopt-diff/node-26.8.2 and served by a fake node (deopt-diff-l9-harness.mjs), so
// every row gives the same answer on every node. TIER: DETERMINISTIC.
// ORACLE: the undamaged pair reads DIFF (FX-N1, deopt-diff-l9-fixtures.test.mjs), so a damaged record is lost evidence and SAME
// is wrong. A glued line of ANOTHER function (H3) hides nothing about --fn and must not cost the verdict.
// Rows: H1 / H1b cut line, H2 / H3 glued line of --fn / of another function, H4 NUL in front, H5 CR in the reason, A5 an
// invalidation of a function whose compile line is gone.
// Mutants: MT, M5a, M5b, Mg, M6, MCR, MO each remove one rule; the row states the exact wrong report that comes out.
// A script without invalidation records reads SAME on H1, H1b, H2, H4 and H5. H3 and A5 are red on it by text only (it reads
// SAME and NO-VERDICT there too) and prove nothing about it: their proofs are Mg and MO.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ENV, SCRIPT, broken, fixture, lastLine, run, side, skip, variant } from './deopt-diff-l9-harness.mjs';
import { buildNulCutAwk, nulTmpDir, probeAwk } from './nul-awk.mjs';

beforeEach(() => new Promise((r) => setImmediate(r)));

const PROTO = 'dependent prototype chain changed';
const counts = (n) => `0 deopt(s), ${n} invalidation(s)`;
const NOT_AT_START = 'trace text not at line start';
const TORN = 'marking: torn trace line';

// ---- the damaged traces ---------------------------------------------------------------------------------------------------
// every piece that is cut, replaced or moved must be in its source exactly once
function lineOf(text, start, piece) {
    const hit = text.split('\n').filter((l) => l.startsWith(start) && l.includes(piece));
    assert.equal(hit.length, 1, `want one line '${start}..${piece}..', found ${hit.length}`);
    return hit[0];
}
function swap(text, from, to) {
    const parts = text.split(from);
    assert.equal(parts.length, 2, `want '${from}' exactly once, found ${parts.length - 1}`);
    return parts.join(to);
}
function plus(text, line) {
    assert.ok(text.endsWith('\n'), 'the trace must end with a line break');
    return `${text}${line}\n`;
}
function cut(line) {
    const at = line.indexOf('<SharedFunctionInfo');
    assert.ok(at > 0 && line.lastIndexOf('<SharedFunctionInfo') === at, line);
    return line.slice(0, at);
}
const MARK = '[marking dependent code ';
const clean = () => {
    const text = fixture('l9-p5-nomut.txt');
    assert.ok(!text.includes(MARK), 'l9-p5-nomut.txt must hold no marking line');
    return text;
};
const mono = () => {
    const text = fixture('mono.txt');
    assert.ok(!text.includes(MARK), 'mono.txt must hold no marking line');
    return text;
};
const mark = () => lineOf(fixture('l9-p5-proto.txt'), MARK, ' <SharedFunctionInfo target>) ');
const markOff = () => lineOf(fixture('b-invalidate.txt'), MARK, ' <SharedFunctionInfo offFn>) ');
const CR = PROTO.split('type').join('type\r');
const noCompile = () => {
    const text = fixture('l9-p5-proto.txt');
    return swap(text, `${lineOf(text, '[completed compiling ', ' <JSFunction target (sfi = ')}\n`, '');
};

// ---- what a report must say -------------------------------------------------------------------------------------------------
// want: { status, verdict, deltas }, every line exact; the damaged side is always `before`
const refused = (fn, why) => ({ status: 2, verdict: `  ${fn}: NO-VERDICT -- before: ${why}`, deltas: [] });
const unread = (fn, why) => refused(fn, `unparseable trace line naming '${fn}' in run 1: ${why}`);
const SAME0 = (fn) => ({ status: 0, verdict: `  ${fn}: SAME -- identical deopt multiset (before ${counts(0)} | after ${counts(0)})`, deltas: [] });
const DIFF1 = (reason) => ({ status: 1, verdict: `  target: DIFF -- deopt multiset differs (before ${counts(1)} | after ${counts(0)})`,
    deltas: [`    before=1 after=0  [target@TURBOFAN_JS] dep-invalidate (${reason})`] });
function check(r, want, fn, what) {
    const msg = `${what}\n${r.out}${r.err}`;
    assert.equal(broken(r), null, msg);
    const lines = r.out.split('\n');
    const said = lines.filter((l) => ['SAME', 'DIFF', 'NO-VERDICT'].some((v) => l.startsWith(`  ${fn}: ${v} -- `)));
    assert.deepEqual(said, [want.verdict], msg);
    assert.deepEqual(lines.filter((l) => /^ {4}before=\d/.test(l)), want.deltas, msg);
    assert.equal(lastLine(r.out), ['VERDICT SAME', 'VERDICT DIFF', 'VERDICT NO-VERDICT'][want.status], msg);
    assert.equal(r.status, want.status, msg);
    assert.equal(r.spawns.length, 8, `fake-node starts: ${r.spawns.join(' ; ')}`);
}
const HAZARDS = {
    'H1': { what: 'a marking line cut before the function name', fn: 'target', clean, bad: () => plus(clean(), cut(mark())),
        want: unread('target', TORN) },
    'H1b': { what: 'the cut line of another function (the name is lost, so it counts for every --fn)', fn: 'add', clean: mono,
        bad: () => plus(mono(), cut(markOff())), want: unread('add', TORN) },
    'H2': { what: 'a marking line glued after other output', fn: 'target', clean, bad: () => plus(clean(), `....${mark()}`),
        want: unread('target', NOT_AT_START) },
    'H3': { what: 'a glued marking line of another function', fn: 'add', clean: mono, bad: () => plus(mono(), `....${markOff()}`),
        want: SAME0('add') },
    'H4': { what: 'a NUL in front of a marking line', fn: 'target', clean, bad: () => plus(clean(), `\0${mark()}`),
        want: unread('target', NOT_AT_START) },
    'H5': { what: 'a CR inside the reason', fn: 'target', clean, bad: () => plus(clean(), swap(mark(), PROTO, CR)),
        want: unread('target', 'marking: CR or bracket in the reason') },
    'A5': { what: 'an invalidation without the compile line of its function', fn: 'target', clean, bad: noCompile,
        want: refused('target', "invalidation of 'target' without an optimized compile in run 1") },
};
function hazard(script, id, env) { const h = HAZARDS[id]; return run(script, h.fn, side(h.bad()), side(h.clean()), env); }
for (const [id, h] of Object.entries(HAZARDS)) {
    test(`${id} ${h.what} -> exit ${h.want.status}, exact line`, { skip }, () => { check(hazard(SCRIPT, id), h.want, h.fn, id); });
}

// ---- one rule removed at a time -----------------------------------------------------------------------------------------------
const TORN_RULE = 'p == 1 && !snames($0) && !whole($0) { x("marking: torn trace line"); next }';
const KEEP_CLAUSE = 'KEEP_AWK+=\' || index($0, "[marking dependent code") > 0\'';
const GLUE_RULE = 'p > 1 && snames(substr($0, p)) { x("trace text not at line start"); next }';
const TR = 'tee "${3:-/dev/null}" | tr \'\\000\' \'?\' | awk "$KEEP_AWK";';
const CR_RULE = 'if (index(r, "\\r") > 0 || index(r, "[") > 0 || index(r, "]") > 0) { x("marking: CR or bracket in the reason"); next }';
const ORPHAN_RULE = 'if [[ "$r" == "I "* || "$r" == *$\'\\n\'"I "* ]] && [[ "$r" != "E "* && "$r" != *$\'\\n\'"E "* ]]; then';
// BSD awk ends a line at a NUL, gawk and mawk do not: M6 is visible only on the first kind, so on a host with the second the
// row puts an awk that cuts at a NUL first on PATH
let cutEnv = null;
function nulEnv() {
    if (!cutEnv) cutEnv = { PATH: `${buildNulCutAwk(nulTmpDir('dd-l9-nul-'), ENV).dir}:${ENV.PATH}` };
    return cutEnv;
}
const MUTANTS = {
    'MT': { what: 'a cut line is not refused', edit: [TORN_RULE, ''], cells: { H1: SAME0('target'), H1b: SAME0('add') } },
    'M5a': { what: 'a glued line is not kept', edit: [KEEP_CLAUSE, ''], cells: { H2: SAME0('target') } },
    'M5b': { what: 'a glued line is not refused', edit: [GLUE_RULE, ''], cells: { H2: SAME0('target') } },
    'Mg': { what: 'a glued line is refused for every function', edit: [GLUE_RULE, swap(GLUE_RULE, ' && snames(substr($0, p))', '')],
        cells: { H3: unread('add', NOT_AT_START) } },
    'M6': { what: 'a NUL reaches awk', edit: [TR, swap(TR, "tr '\\000' '?'", 'cat')], cells: { H4: SAME0('target') }, nul: true },
    'MCR': { what: 'a CR in the reason is accepted', edit: [CR_RULE, swap(CR_RULE, 'index(r, "\\r") > 0 || ', '')], cells: { H5: DIFF1(CR) } },
    'MO': { what: 'an invalidation without a compile is accepted', edit: [ORPHAN_RULE, 'if false; then'], cells: { A5: DIFF1(PROTO) } },
};
for (const [m, { what, edit, cells, nul }] of Object.entries(MUTANTS)) {
    const title = Object.entries(cells).map(([id, w]) => `${id} reads exit ${w.status}`).join(', ');
    test(`${m} mutant (${what}): ${title}`, { skip }, () => {
        const env = nul && probeAwk(ENV).nulClean ? nulEnv() : {};
        const script = variant(m, [edit]);
        for (const [id, want] of Object.entries(cells)) check(hazard(script, id, env), want, HAZARDS[id].fn, `${m} x ${id}`);
    });
}
test('H4 with an awk that cuts at a NUL first on PATH: the script itself still refuses', { skip }, () => {
    check(hazard(SCRIPT, 'H4', nulEnv()), HAZARDS.H4.want, 'target', 'H4 + cut awk');
});

// ---- planted controls: a copy that does not parse is a broken build, never a kill --------------------------------------------
// (`syntax error here;` is valid awk, three empty variables, so the awk copy gets `if then`)
for (const [id, edit] of [
    ['`if then` in the shell code', [ORPHAN_RULE, `if then\n  ${ORPHAN_RULE}`]],
    ['`syntax error here;` in the shell code', [ORPHAN_RULE, `syntax error here;\n  ${ORPHAN_RULE}`]],
    ['`if then` in the awk program', [TORN_RULE, `if then\n${TORN_RULE}`]],
]) {
    test(`control: ${id} is reported as a broken build`, { skip }, () => {
        const r = hazard(variant('planted', [edit]), 'H1');
        assert.match(String(broken(r)), /^broken build: .*(syntax error|syntax: command not found)/i, `exit ${r.status}\n${r.out}${r.err}`);
        assert.throws(() => check(r, SAME0('target'), 'target', id), /broken build/);
    });
}
