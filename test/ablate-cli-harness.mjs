// test/ablate-cli-harness.mjs -- the oracle and the rig of test/ablate-cli.test.mjs. Holds no tests. An import writes nothing
// and starts nothing: the one temp dir (abl-cli-*) is made on first use and removed on exit / SIGINT / SIGTERM.
//
// ORACLE (JS only). Written from the header of lib/ablate.sh, the rulings behind it (range of N; 2^63 - 1 as the upper bound
// of uint64 / size_t; the node is asked again) and the allowlist rule of lib/v8flags.sh (MD-53, MD-58). No text is shared.
//   readListing(text)       a --v8-options text -> Map: name (`_` read as `-`) -> { type, def }, def = the default text as
//                           printed, or null. A name line counts only when the NEXT line is its type line; the first entry wins
//   canonical(s), fits(type, s)   is s a canonical decimal; does it lie in the type's range (BigInt)
//   rule(flag, table)       -> { kind: 'on', def, key, ask } | { kind: 'noop' | 'form' | 'nodef' | 'refused', die }
//   heldRule({ node, flag, key, ask, tokens, a, b })  -> { die: null | text, reads } for the default texts a / b (null = none)
//                           that the listings with FLAG / with the tokens alone show; reads = the argv of every read of the node
//   sweepFlags(table)       two FLAGs per flag: the one that would change it, the one that states its default
//   argvLog({ tool, tokens, flag, runs })   the whole log of the fake node for one accepted --ablate run; a run that is
//                           refused after n starts has logged the first n of these lines
// LISTINGS
//   RECORDED, CRAFTED       node v26.8.2's own; a small one with every type and the shapes the recorded one lacks
//   entry(name, type, def)  one flag of a listing, two lines
//   withDefault(text, name, def)   the same listing with another default for one flag (null: no `default:` at all)
// RIG
//   ENV, CAP, skip          house env (no NODE*, editor or GIT_* variable); ms per child; the `skip` value of every row
//   file(name, text, mode)  a new file in the temp dir, in a folder of its own -> its path
//   folder({ name: text })  a new folder in the temp dir that holds these files -> its path
//   runIn(cmd, args, env, what, input)  one child through capSync in a new cwd and TMPDIR, both EMPTY after it, else it throws
//                           -> { status, out, err, tmp }, tmp = the TMPDIR it had
//   fakeNode() -> { node, log() }  the fake's path never changes; log() returns and clears its lines, `<arg>...|NODE_OPTIONS|
//                           NODE_COMPILE_CACHE` per start. It reads its orders from FAKE_* variables (see FAKE below)
//   LIVE, variant(name, edits), broken(r)  LIVE = { v8flags, ablate } = the two fragments; variant -> the same shape on copies,
//                           edits = [key, from, to], each matching exactly once; broken -> null, or why r is no run at all
//   drive(frag, mode, args, { env, input })  driver.sh on a fragment pair (modes: see DRIVER) -> runIn's result
//   TOOLS, ROOT[tool]       the two tools with --ablate; their built roots
//   rootVariant(tool, name, edits), brokenRoot(r)   as variant and broken, for a copy of a root and a run of one (its last
//                           line is a VERDICT line, on stdout or on stderr)
//   missingPin(tool), pinnedRoot(tool)   why the root from before --ablate is not in the git history here (false: it is);
//                           a copy of it, sha256 checked
//   cli(tool, script, args, env, out)  one run on the fake node (deopt-diff: --fn target) -> runIn's result + { log, tree }:
//                           the argv log, the random part of gcn.cjs's temp dir cut out; tree = the names --out made (out = true:
//                           in a new folder; out = a folder: there, and it stays)
//   wholeRun(tool, script, args, env)  cli with --out at the same path on every call, removed after it -> its result + { parts },
//                           a Map of all a run shows: exit, stdout, stderr, argv, tree (each entry, its kind and mode) and
//                           `file <name>` with the bytes of each file
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nulTmpDir } from './nul-awk.mjs';
import { capSync } from './spawn-cap.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const CAP = 210000;
export const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
export const ENV = { ...process.env };
for (const k of Object.keys(ENV)) {
    if (k.startsWith('GIT_') || ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'EDITOR', 'VISUAL']
        .includes(k)) delete ENV[k];
}
ENV.NODE_V8_COVERAGE = undefined;   // not deleted: node's child_process puts a missing key back
ENV.LANGUAGE = 'en';   // bash 5 translates its messages (gettext); broken() reads the English ones. No character class moves

// ---- the oracle ---------------------------------------------------------------------------------------------------------
const dashed = (s) => s.split('_').join('-');
const NAME_CHARS = new Set('abcdefghijklmnopqrstuvwxyz0123456789_-');
function nameOf(line) {   // `  --<name> (help)` -> the name as printed, else null
    if (!line.startsWith('  --')) return null;
    const end = line.indexOf(' ', 4);
    if (end < 5 || line[end + 1] !== '(') return null;
    const name = line.slice(4, end);
    return [...name].every((c) => NAME_CHARS.has(c)) ? name : null;
}
export function readListing(text) {
    const lines = text.split('\n');
    const table = new Map();
    for (let i = 0; i + 1 < lines.length; i++) {
        const name = nameOf(lines[i]);
        const body = lines[i + 1].trimStart();
        if (name === null || !lines[i + 1].startsWith(' ') || !body.startsWith('type: ')) continue;
        const cut = body.indexOf('default: ');
        const row = { type: body.slice(6).split(' ')[0], def: cut < 0 ? null : body.slice(cut + 9) };
        if (!table.has(dashed(name))) table.set(dashed(name), row);
    }
    return table;
}

export const canonical = (s) => /^-?[0-9]+$/.test(s) && String(BigInt(s)) === s;
const RANGE = new Map([
    ['int', [-(2n ** 31n), 2n ** 31n - 1n]], ['int64', [-(2n ** 63n), 2n ** 63n - 1n]],
    ['uint', [0n, 2n ** 32n - 1n]], ['uint64', [0n, 2n ** 63n - 1n]], ['size_t', [0n, 2n ** 63n - 1n]],
]);
export function fits(type, s) {
    if (!RANGE.has(type)) return false;
    const [lo, hi] = RANGE.get(type);
    return BigInt(s) >= lo && BigInt(s) <= hi;
}
// the MD-53 families: a name is refused when one of its dash-separated words is in here
const DENIED = new Set(['log', 'logfile', 'prof', 'profile', 'profiling', 'profiler', 'trace', 'print', 'perf', 'redirect', 'dump',
    'stats', 'verbose', 'snapshot', 'gdbjit', 'counters', 'help', 'abort', 'fuzzing', 'file', 'logger']);
const defDashed = (def) => {   // `_` read as `-`, in the name part only
    const eq = def.indexOf('=');
    return eq < 0 ? dashed(def) : dashed(def.slice(0, eq)) + def.slice(eq);
};
export function rule(flag, table) {
    const refused = { kind: 'refused', die: `--ablate must not set ${flag}: only V8 tuning flags of this node binary are accepted`
        + " (node's own options, and V8 flags that log, trace, print, profile, dump or take a file or path, are refused)" };
    const eq = flag.indexOf('=');
    const head = dashed(eq < 0 ? flag : flag.slice(0, eq));
    const value = eq < 0 ? null : flag.slice(eq + 1);
    if (!head.startsWith('--') || value === '') return refused;
    let key = head.slice(2);
    const neg = !table.has(key) && key.startsWith('no-');
    if (neg) key = key.slice(3);
    if (!table.has(key)) return refused;
    const { type, def } = table.get(key);
    const boolish = type === 'bool' || type === 'maybe_bool';
    if (type === 'string' || key.split('-').some((w) => DENIED.has(w))) return refused;
    if (boolish ? value !== null : neg || value === null) return refused;
    if (def === null) return { kind: 'nodef', die: `--ablate ${flag}: this node lists no default for --${key} in --v8-options` };
    const form = { kind: 'form', die: `--ablate takes --no-<bool> or --<integer flag>=N (got ${flag}, default ${def})` };
    const noop = { kind: 'noop', die: `--ablate ${flag} is a no-op on this node (default: ${def})` };
    const shown = defDashed(def);
    if (type === 'bool') {
        if (shown !== `--${key}` && shown !== `--no-${key}`) return form;
        const isOn = shown === `--${key}`;
        if (isOn && neg) return { kind: 'on', def, key, ask: `--no-${key}` };
        return isOn || neg ? noop : form;   // it asks for the state the flag is in, or turns a flag on
    }
    if (!RANGE.has(type) || !shown.startsWith(`--${key}=`) || !/^-?[0-9]+$/.test(shown.slice(key.length + 3))) return form;
    if (!canonical(value) || !fits(type, value)) return form;
    return value === shown.slice(key.length + 3) ? noop : { kind: 'on', def, key, ask: `--${key}=${value}` };
}

export function heldRule({ node, flag, key, ask, tokens, a, b }) {
    const withFlag = [...tokens, flag, '--v8-options'];
    const without = [...tokens, '--v8-options'];
    const reads = [['--v8-options'], withFlag];
    const missing = (argv) => `${[node, ...argv].join(' ')} lists no default for --${key}`;
    if (a === null) return { die: missing(withFlag), reads };
    let same = false;
    if (tokens.length > 0) {
        reads.push(without);
        if (b === null) return { die: missing(without), reads };
        same = defDashed(a) === defDashed(b);
    }
    if (!same && defDashed(a) === ask) return { die: null, reads };
    return { die: `--ablate ${flag} has no effect on this node: --v8-options shows ${a} ${same ? 'with and without it' : 'with it'}`, reads };
}

// what each tool gives every measured run: its own V8 flags, and after FLAG the preload with the guard
const OWN = {
    'allocation-diff': { flags: ['--trace-gc', '--min-semi-space-size=1', '--max-semi-space-size=1', '--no-concurrent-recompilation',
        '--no-allocation-site-pretenuring'], preload: ['--require', 'T/gcn.cjs'] },
    'deopt-diff': { flags: ['--trace-deopt-verbose', '--trace-opt', '--no-concurrent-recompilation'], preload: [] },
};
export function argvLog({ tool, tokens, flag, runs }) {
    const { flags, preload } = OWN[tool];
    const leg = (more) => [...tokens, ...flags, ...more, ...preload, './driver.js'];
    const starts = [['--version'], ['--v8-options'], [...tokens, flag, '--v8-options']];
    if (tokens.length > 0) starts.push([...tokens, '--v8-options']);
    for (let k = 0; k < runs; k++) starts.push(leg([]), leg([flag]));   // base, then ablated
    return starts.map((argv) => `${argv.map((a) => `<${a}>`).join('')}|unset|unset`);
}

export function sweepFlags(table) {
    return [...table].flatMap(([name, { type, def }]) => {
        assert.notEqual(def, null, `${name}: the recorded listing states every default`);
        const value = def.slice(def.indexOf('=') + 1);
        let change = `--${name}=x`;   // string
        if (type === 'bool') change = def.startsWith('--no-') ? `--${name}` : `--no-${name}`;
        else if (type === 'maybe_bool') change = `--no-${name}`;
        else if (type === 'float') change = `--${name}=${Number(value) + 1}`;
        else if (type !== 'string') change = `--${name}=${BigInt(value) > 0n ? BigInt(value) - 1n : BigInt(value) + 1n}`;
        return [change, def];
    });
}

// ---- the listings -------------------------------------------------------------------------------------------------------
export const RECORDED = readFileSync(join(HERE, 'fixtures', 'v8flags', 'v8-options.v26.8.2.txt'), 'utf8');
export const entry = (name, type, def) => `  --${name} (${name})\n        type: ${type}${def === null ? '' : `  default: ${def}`}\n`;
export const CRAFTED = [
    'Synopsis:\n  shell [options] [--shell] [<file>...]\n\nOptions:\n',
    entry('bool-on', 'bool', '--bool-on'),
    entry('bool-off', 'bool', '--no-bool-off'),
    entry('int-f', 'int', '--int-f=460'),
    entry('neg-int', 'int', '--neg-int=-3'),
    entry('odd-int', 'int', '--odd-int=1x'),
    entry('void-int', 'int', '--void-int='),
    entry('int64-f', 'int64', '--int64-f=-5'),
    entry('uint-f', 'uint', '--uint-f=7'),
    entry('uint64-f', 'uint64', '--uint64-f=18446744073709551615'),
    entry('size-f', 'size_t', '--size-f=0'),
    entry('short-f', 'int16', '--short-f=3'),   // an integer type no rule names
    entry('float-f', 'float', '--float-f=1.5'),
    entry('float-b', 'float', '--float-b=1.5 of 2'),
    entry('maybe-f', 'maybe_bool', '--maybe-f=unset'),
    entry('string-f', 'string', '--string-f="a  b c"'),
    entry('trace-f', 'bool', '--trace-f'),
    entry('opt-x', 'bool', '--opt-x'),   // before `opt`: a lookup by name prefix finds this one
    entry('opt', 'bool', '--opt'),
    entry('under_flag', 'bool', '--under_flag'),
    entry('under_int', 'int', '--under_int=9'),
    entry('no-warp', 'bool', '--no-warp'),   // a flag whose own name starts with no-; it is on
    entry('foreign', 'bool', '--bool-on'),   // its default names another flag
    entry('nodef', 'int', null),
    entry('nodef-b', 'bool', null),
    '  --lost (a name line with no type line)\n',
    '  --late (a name line, a help line, then the type line)\n        more help\n        type: bool  default: --late\n',
    entry('last', 'bool', '--last'),
    '\nThe default of a flag stands after its type.\n',
].join('');
export function withDefault(text, name, def) {
    const lines = text.split('\n');
    const at = lines.flatMap((l, i) => (nameOf(l) === name ? [i + 1] : []));
    assert.equal(at.length, 1, `listing: ${name} must have exactly one entry, has ${at.length}`);
    const m = /^( +type: [a-z0-9_]+)(?: {2}default: .*)?$/.exec(lines[at[0]]);
    assert.ok(m, `listing: ${name} has no type line`);
    lines[at[0]] = def === null ? m[1] : `${m[1]}  default: ${def}`;
    return lines.join('\n');
}

// ---- the rig ------------------------------------------------------------------------------------------------------------
let made = null;
function root() { made ??= nulTmpDir('abl-cli-'); return made; }
export function file(name, text, mode = 0o644) {
    const p = join(mkdtempSync(join(root(), 'f-')), name);
    writeFileSync(p, text);
    chmodSync(p, mode);
    return p;
}
export function folder(files) {
    const dir = mkdtempSync(join(root(), 'd-'));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
    return dir;
}
export function runIn(cmd, args, env, what, input = '') {
    const priv = mkdtempSync(join(root(), 'run-'));
    const cwd = join(priv, 'cwd');
    const tmp = join(priv, 'tmp');
    mkdirSync(cwd);
    mkdirSync(tmp);
    try {
        const r = capSync(cmd, args, { cwd, encoding: 'utf8', input, maxBuffer: 1 << 26, env: { ...ENV, ...env, TMPDIR: tmp } }, CAP, what);
        assert.deepEqual([readdirSync(cwd), readdirSync(tmp)], [[], []], `${what} left files in its cwd or TMPDIR`);
        return { status: r.status, out: r.stdout, err: r.stderr, tmp };
    } finally {
        rmSync(priv, { recursive: true, force: true });
    }
}

// The fake node. FLAG = $FAKE_FLAG counts as given only when it is not empty AND one of the arguments; that one test guards
// both the listing and the trace, so a tool that drops FLAG shows it in its verdict, not only in the argv log.
//   last argument --v8-options: $FAKE_D when it is the only argument, else $FAKE_A with FLAG, else $FAKE_B (unset: $FAKE_D);
//                               FAKE_DIE=1: the whole listing, then death by SIGKILL
//   first argument --version:   v26.8.2
//   else a run:                 $FAKE_ON with FLAG, else ./trace.txt, else $FAKE_OFF; with --require FILE also allocation-diff's
//                               guard count on fd 3 (`<count> 0` for a preload that has gcnMatch, else `<count>`)
const FAKE = `#!/bin/bash
{ for a in "$@"; do printf '<%s>' "$a"; done; printf '|%s|%s\\n' "\${NODE_OPTIONS-unset}" "\${NODE_COMPILE_CACHE-unset}"; } >>"$FAKE_LOG"
on=0; req=""; last=""
for a in "$@"; do
  if [[ -n "\${FAKE_FLAG:-}" && "$a" == "$FAKE_FLAG" ]]; then on=1; fi
  if [[ "$last" == --require ]]; then req=$a; fi
  last=$a
done
if [[ "$last" == --v8-options ]]; then
  if [[ $# -eq 1 ]]; then f=$FAKE_D; elif [[ $on -eq 1 ]]; then f=$FAKE_A; else f=\${FAKE_B:-$FAKE_D}; fi
  if [[ -n "\${FAKE_DIE:-}" ]]; then cat "$f"; kill -KILL $$; fi
  exec cat "$f"
fi
if [[ "\${1:-}" == --version ]]; then echo v26.8.2; exit; fi
if [[ $on -eq 1 ]]; then f=$FAKE_ON; elif [[ -f ./trace.txt ]]; then f=./trace.txt; else f=$FAKE_OFF; fi
cat "$f" || exit 9
if [[ -n "$req" ]]; then
  two=""; if [[ $(<"$req") == *"function gcnMatch("* ]]; then two=" 0"; fi
  c=$(awk '$0 == "@@LITE-MARK gcn" { exit } /\\[[0-9]+:0x/ { c++ } END { printf "%d", c }' "$f")
  printf '%s%s\\n' "$c" "$two" >&3
fi
`;
let fake = null;
export function fakeNode() {
    if (fake) return fake;
    const node = file('node', FAKE, 0o755);
    const path = file('spawns.log', '');
    fake = {
        node,
        env: { FAKE_LOG: path },
        log() {
            const lines = readFileSync(path, 'utf8').split('\n').filter(Boolean);
            writeFileSync(path, '');
            return lines;
        },
    };
    return fake;
}

export const LIVE = { v8flags: join(HERE, '..', 'lib', 'v8flags.sh'), ablate: join(HERE, '..', 'lib', 'ablate.sh') };
function once(name, where, text, from, to) {
    const n = text.split(from).length - 1;
    assert.equal(n, 1, `${name}: anchor ${JSON.stringify(from)} must match exactly once in ${where}.sh, matched ${n}`);
    return text.split(from).join(to);
}
export function variant(name, edits) {
    const text = { v8flags: readFileSync(LIVE.v8flags, 'utf8'), ablate: readFileSync(LIVE.ablate, 'utf8') };
    for (const [key, from, to] of edits) text[key] = once(name, key, text[key], from, to);
    return { v8flags: file('v8flags.sh', text.v8flags), ablate: file('ablate.sh', text.ablate) };
}

// driver.sh V8FLAGS ABLATE MODE ARG...: sources the pair in a root's order, under a root's shell options. die prints on stdout, so
// a message the shell adds on stderr (a child killed by a signal) never mixes with it. Every whole run ends in `end` or `die:`.
//   table prep|plain NODE     V8FL_TAB, read with / without abl_prep
//   check NODE                per stdin FLAG, in a subshell of its own: `on|ABL_DEF|ABL_KEY|ABL_ASK` or `die: text`, then `rc N`
//   int                       per stdin line N: abl_int's status
//   fits                      per stdin line `TYPE N`: abl_fits' status
//   held NODE FLAG TOKEN...   a root's order: v8fl_check, abl_check, abl_held; then what the last one left of the first read
//   row KEY NODE ARG...       abl_row alone, no other read before it
const DRIVER = `set -euo pipefail
die() { printf 'die: %s\\n' "$*"; exit 2; }
V8_EXTRA=()
source "$1"
source "$2"
MODE=$3
shift 3
case "$MODE" in
  table)
    if [[ "$1" == prep ]]; then abl_prep; fi
    v8fl_read "$2"
    printf '%s' "$V8FL_TAB" ;;
  check)
    abl_prep
    v8fl_check "$1"
    while IFS= read -r f; do
      set +e
      ( set -e; abl_check "$f"; printf 'on|%s|%s|%s\\n' "$ABL_DEF" "$ABL_KEY" "$ABL_ASK" )
      rc=$?
      set -e
      printf 'rc %s\\n' "$rc"
    done ;;
  int)
    while IFS= read -r n; do if abl_int "$n"; then echo 0; else echo 1; fi; done ;;
  fits)
    while read -r t n; do if abl_fits "$t" "$n"; then echo 0; else echo 1; fi; done ;;
  held)
    node=$1; flag=$2
    shift 2
    V8_EXTRA=("$@")
    abl_prep
    v8fl_check "$node"
    abl_check "$flag"
    tab=$V8FL_TAB
    abl_held "$node" "$flag"
    kept=moved
    if [[ "$V8FL_TAB" == "$tab" ]]; then kept=kept; fi
    printf 'accepted|%s|%s|%s|%s\\n' "$ABL_DEF" "$ABL_KEY" "$ABL_ASK" "$kept" ;;
  row)
    ABL_KEY=$1
    shift
    abl_prep
    abl_row "$@"
    printf 'accepted|%s|%s\\n' "$ABL_ROW" "$ABL_ROWD" ;;
  *) echo "driver: unknown mode $MODE" >&2; exit 64 ;;
esac
echo end
`;
let driver = null;
export function drive(frag, mode, args, { env = {}, input = '' } = {}) {
    driver ??= file('driver.sh', DRIVER);
    return runIn('bash', [driver, frag.v8flags, frag.ablate, mode, ...args], { ...fakeNode().env, ...env }, `driver.sh ${mode}`, input);
}

const BROKEN = /syntax error|unexpected (?:EOF|end of file)|unterminated|command not found|unbound variable|bad substitution|awk: (?!.*warning)/i;
function brokenBy(r, whole) {   // the text decides: bash 3.2 can end 0 after a parse error
    const bad = r.err.split('\n').filter((l) => BROKEN.test(l));
    if (bad.length > 0) return `broken build: ${bad.join(' | ')}`;
    return whole ? null : `broken build: no last line (exit ${r.status}): ${r.err.trim()}`;
}
export const broken = (r) => brokenBy(r, /(?:^|\n)(?:end|die: [^\n]*)\n$/.test(r.out));
export const brokenRoot = (r) => brokenBy(r, /(?:^|\n)VERDICT (?:SAME|DIFF|NO-VERDICT)\n$/.test(r.err === '' ? r.out : r.err));

// ---- the two roots ------------------------------------------------------------------------------------------------------
const PKG = join(HERE, '..');
export const TOOLS = Object.keys(OWN);
export const ROOT = Object.fromEntries(TOOLS.map((tool) => [tool, join(PKG, `${tool}.sh`)]));
export function rootVariant(tool, name, edits) {
    let text = readFileSync(ROOT[tool], 'utf8');
    for (const [from, to] of edits) text = once(name, tool, text, from, to);
    return file(`${tool}.sh`, text, 0o755);
}
// the last root of each tool that has no --ablate
const PIN = { 'allocation-diff': ['45d6963:allocation-diff.sh', '65bb1549'], 'deopt-diff': ['cbfc0e8:deopt-diff.sh', '6f6e7b4c'] };
const git = (cmd, ...args) => capSync('git', [cmd, ...args], { cwd: PKG, env: ENV, maxBuffer: 1 << 26 }, 30000, `git ${cmd}`);
export function missingPin(tool) {
    const [spec] = PIN[tool];
    return git('cat-file', '-e', spec).status === 0 ? false : `${spec} is not in the git history here`;
}
export function pinnedRoot(tool) {
    const [spec, sha8] = PIN[tool];
    const r = git('show', spec);
    assert.equal(r.status, 0, `git show ${spec}: ${r.stderr}`);
    assert.equal(createHash('sha256').update(r.stdout).digest('hex').slice(0, 8), sha8, `${spec} is not the pinned script`);
    return file(`${tool}.sh`, r.stdout, 0o755);
}

export function cli(tool, script, args, env, out = false) {
    const { node, env: own, log } = fakeNode();
    const parent = typeof out === 'string' ? out : mkdtempSync(join(root(), 'out-'));   // outside the run's cwd, so that a tree is a result, not a throw
    log();
    const argv = [script, ...(tool === 'deopt-diff' ? ['--fn', 'target'] : []), '--node', node, ...(out ? ['--out', join(parent, 'tree')] : []), ...args];
    const r = runIn('bash', argv, { ...own, ...env }, `${tool}.sh`);
    const lines = log().map((l) => {
        const [before, ...rest] = l.split(`${r.tmp}/${tool}.`);
        return before + rest.map((after) => `T${after.slice(6)}`).join('');   // mktemp's XXXXXX
    });
    return { ...r, log: lines, tree: readdirSync(parent, { recursive: true }).sort() };
}
export function wholeRun(tool, script, args, env) {
    const parent = join(root(), 'whole');   // one path for every call: the report prints it
    mkdirSync(parent);
    try {
        const r = cli(tool, script, args, env, parent);
        const parts = new Map([['exit', String(r.status)], ['stdout', r.out], ['stderr', r.err], ['argv', r.log.join('\n')]]);
        parts.set('tree', r.tree.map((name) => {
            const s = lstatSync(join(parent, name));
            assert.ok(s.isFile() || s.isDirectory(), `--out tree: ${name} is neither a file nor a directory`);
            if (s.isFile()) parts.set(`file ${name}`, readFileSync(join(parent, name), 'latin1'));   // one character per byte
            return `${name} ${s.isFile() ? 'file' : 'dir'} ${(s.mode & 0o777).toString(8)}`;
        }).join('\n'));
        return { ...r, parts };
    } finally {
        rmSync(parent, { recursive: true, force: true });
    }
}
