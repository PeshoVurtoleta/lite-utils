// test/ic-diff.test.mjs -- ../ic-diff.sh: --self-test (canned --log-ic text + a fake node), mutants, -h, A4 rows.
// ORACLE: .handoff/PLAN-phase5-g1.md TASK 6 + ASSERTIONS A1-A4 as amended by A2 / A6 / A7 / A9 / A10, and the B2
// mutant table (.handoff/evidence/p5g1/b2/mutants.py: anchors, descriptions and designed rows copied verbatim), never
// what the script printed. TIER: DETERMINISTIC (no V8 spawn: the self-test feeds canned text and its own fake node; the
// A4 / argv rows below run this file's OWN fake node, written in a temp dir). A real-node verdict is STATISTICAL and is
// never part of npm test.
// Mutants: each is ONE exact-once edit (an anchor that matches 0 or > 1 times fails the row) on a temp copy of the
// built root script; it must exit 1 with the FAILED summary and FAIL every designed row (found by label prefix, so a
// mutant that breaks only some other row is not a kill). Each revert row reruns the kill assertion on the UNMUTATED
// copy and requires it to throw. Not in the table: M-sigwin (B2: SURVIVES on bash 3.2, which runs a pending INT / TERM
// trap only after the $(mktemp) assignment completes -- a host-semantics survivor, not a kill row).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, chmodSync, mkdirSync, rmSync, readdirSync, realpathSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, relative, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { capSync, armGroup, noTimeout } from './spawn-cap.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'ic-diff.sh');
const C = 120;   // icd-report: 105 -> 120 (rows 106-120 = RP1-RP15, appended last). icd-move: 95 -> 105 (rows 96-105 = MV1-MV10, appended last; row 14 has a new label). icsd-names: 85 -> 95 (rows 86-95, appended last). b123 Q-B123-H: 83 -> 85 (rows 84 HM1, 85 HM2, appended last). b70 NULLCTL: 81 -> 83 (rows 82 NC3, 83 NC4, appended last). Was 81: self-test ok lines at b64 G4 r1 fix ic (src f1568ac8 / root 50a6fc34, PLAN-b64-g4 TASK 7: rows 77-81 R13a, R13b, R14, R26, R6); a new check moves this literal
const PAR = 6;  // mutant self-tests in flight at once
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
// the host environment never reaches the script (NODE_OPTIONS / NODE_V8_COVERAGE / NODE_COMPILE_CACHE /
// NODE_REDIRECT_WARNINGS would make the fake nodes exit 7, so a mutant that drops a strip would be killed by the host
// leak, not by its row: `node --test --experimental-test-coverage` sets NODE_V8_COVERAGE; NODE would pick another
// node; editor vars are git's)
const ENV = { ...process.env };
for (const k of ['NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'NODE', 'GIT_EDITOR',
    'EDITOR', 'VISUAL']) delete ENV[k];
// node's child_process re-adds NODE_V8_COVERAGE to a spawn env that lacks the KEY (coverage always propagates), so
// the delete alone is undone at every spawn; an own key holding undefined is never passed on: the child sees none
ENV.NODE_V8_COVERAGE = undefined;

// The 120 self-test rows in print order: a prefix of each "ok <label>" that names exactly that one row.
const ROW = [null,
    /*  1 */ 'A1 records: mono fn=get',
    /*  2 */ 'A1 records: the LAST',
    /*  3 */ 'A1 records: exact names',
    /*  4 */ 'A1 records: every pc,',
    /*  5 */ 'A1 join NEWEST-FIRST: a',
    /*  6 */ 'A1 code-move: get moved,',
    /*  7 */ 'A1 / D-b keyed',
    /*  8 */ "A2 D-d getter: fn='get",
    /*  9 */ 'S6 one-digit line /',
    /* 10 */ 'S6 a key equal',
    /* 11 */ "S6 'X,X' at a",
    /* 12 */ 'S6 / A2 an',
    /* 13 */ 'A2 an IC pc',
    /* 14 */ 'A2 a code-move from',
    /* 15 */ 'A2 a 10-field IC',
    /* 16 */ 'A2 an IC line',
    /* 17 */ 'A2 M15 a torn',
    /* 18 */ 'A2 KeyedHasIC -> X',
    /* 19 */ 'A2 code-creation JS,14 ->',
    /* 20 */ 'A9 hex width: an',
    /* 21 */ 'A9 hex width: a code-move',
    /* 22 */ 'judge: 3 identical runs',
    /* 23 */ 'judge A2: driver exit',
    /* 24 */ 'judge: a log reason',
    /* 25 */ 'judge A2: an X',
    /* 26 */ 'judge A2: run 2',
    /* 27 */ 'judge A2: no IC',
    /* 28 */ 'judge A2: every site',
    /* 29 */ 'D-b a Symbol key',
    /* 30 */ 'A3 diff_fn: {1,1} vs',
    /* 31 */ 'A9 basename collision: get',
    /* 32 */ 'A3 / A7 R-a',
    /* 33 */ 'A3 e2e: mono vs',
    /* 34 */ 'A7 R-b: --runs 2',
    /* 35 */ 'A7 R-c / K2:',
    /* 36 */ 'A7 R-d / K2:',
    /* 37 */ 'A7 R-e / K3:',
    /* 38 */ 'A7 K1: --version exit',
    /* 39 */ 'A7 R-f / K4:',
    /* 40 */ 'A7 R-g control: a',
    /* 41 */ 'A4 --out: exit 1',
    /* 42 */ 'A2 e2e: no isolate',
    /* 43 */ 'A2 / M16 e2e:',
    /* 44 */ 'A2 e2e: 2 v8-version',
    /* 45 */ 'A9 e2e: a NUL',
    /* 46 */ 'A2 e2e: no final',
    /* 47 */ 'A2 e2e: driver exit',
    /* 48 */ 'A2 e2e: an unresolved',
    /* 49 */ 'A2 e2e: run 2',
    /* 50 */ 'A2 e2e: --fn nosuch',
    /* 51 */ 'bug class: a driver',
    /* 52 */ 'A9 relative PATH (PATH=nm:...):',
    /* 53 */ 'A4 retention: 3 x',
    /* 54 */ 'A9 signal window: a',
    /* 55 */ 'refused before any spawn: repeated',
    /* 56 */ 'refused before any spawn: qualified',
    /* 57 */ 'refused before any spawn: --runs 1',
    /* 58 */ 'refused before any spawn: --runs 21',
    /* 59 */ 'refused before any spawn: one',
    /* 60 */ 'refused before any spawn: a log',
    /* 61 */ 'refused before any spawn: a snapshot',
    /* 62 */ 'refused before any spawn: a non-flag',
    /* 63 */ 'refused before any spawn: unknown',
    /* 64 */ 'refused before any spawn: a node',
    /* 65 */ 'refused before any spawn: a bare',
    /* 66 */ 'refused before any spawn: walk',
    /* 67 */ 'refused before any spawn: MD-36',
    /* 68 */ 'refused before any spawn: MD-37',
    /* 69 */ 'refused before any spawn: MD-38',
    /* 70 */ 'refused before any spawn: MD-40',
    /* 71 */ 'refused before any spawn: MD-42',
    /* 72 */ 'refused before any spawn: MD-44',
    /* 73 */ 'MD-46 allowlist (with --out):',
    /* 74 */ 'MD-56: a --v8-options list',
    /* 75 */ 'K3 second call: the hashed',
    /* 76 */ 'Q-ENV: NODE_OPTIONS,',
    /* 77 */ 'R13a',
    /* 78 */ 'R13b',
    /* 79 */ 'R14 ',
    /* 80 */ 'R26 ',
    /* 81 */ 'R6 ',
    /* 82 */ 'NC3 ',
    /* 83 */ 'NC4 ',
    /* 84 */ 'HM1 ',
    /* 85 */ 'HM2 ',
    // icsd-names: the source-info rows of C1 to C6 and C8, appended last
    /* 86 */ 'SN1 ',
    /* 87 */ 'SN2 ',
    /* 88 */ 'SN3 ',
    /* 89 */ 'SN4 ',
    /* 90 */ 'SN5 ',
    /* 91 */ 'SN6 ',
    /* 92 */ 'SN7 ',
    /* 93 */ 'SN8 ',
    /* 94 */ 'SN9 ',
    /* 95 */ 'SN10 ',
    // icd-move: a code-move from a start the log has not named, appended last
    /* 96 */ 'MV1 ',
    /* 97 */ 'MV2 ',
    /* 98 */ 'MV3 ',
    /* 99 */ 'MV4 ',
    /* 100 */ 'MV5 ',
    /* 101 */ 'MV6 ',
    /* 102 */ 'MV7 ',
    /* 103 */ 'MV8 ',
    /* 104 */ 'MV9 ',
    /* 105 */ 'MV10 ',
    // icd-report: --report, appended last
    /* 106 */ 'RP1 ',
    /* 107 */ 'RP2 ',
    /* 108 */ 'RP3 ',
    /* 109 */ 'RP4 ',
    /* 110 */ 'RP5 ',
    /* 111 */ 'RP6 ',
    /* 112 */ 'RP7 ',
    /* 113 */ 'RP8 ',
    /* 114 */ 'RP9 ',
    /* 115 */ 'RP10 ',
    /* 116 */ 'RP11 ',
    /* 117 */ 'RP12 ',
    /* 118 */ 'RP13 ',
    /* 119 */ 'RP14 ',
    /* 120 */ 'RP15 ',
];

function selfTest(path) {
    return capSync('bash', [path, '--self-test'], { encoding: 'utf8', env: ENV, group: true }, 300000, `ic-diff --self-test (${basename(path)})`);
}
function okLines(out) { return out.split('\n').filter((l) => l.startsWith('ok ')); }
function rowLines(out) { return out.split('\n').filter((l) => l.startsWith('ok ') || l.startsWith('FAIL ')); }

// A copy of the script in DIR, with exact-once edits (each anchor must match exactly once, else the row is invalid).
// b43 G-ENV (PLAN-b42-genv TASK 7 / 8): the Q-ENV top unset, a whole line. A mutant that drops a per-spawn env strip
// (M22, M-v8fl-env, trace-env) also deletes it, else the top unset hides the drop (EQUIVALENT; census b43-env-ic).
const ENV_TOP = 'unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS   # Q-ENV: once, before any spawn; no probe, allowlist read or trace run inherits them (the per-spawn strips stay)\n';
function variant(dir, name, edits) {
    let src = readFileSync(SCRIPT, 'utf8');
    for (const [from, to] of edits) {
        const n = src.split(from).length - 1;
        assert.equal(n, 1, `mutant ${name}: anchor must match exactly once, matched ${n}`);
        src = src.replace(from, () => to);
    }
    const p = join(dir, `${name.replace(/[^A-Za-z0-9]/g, '_')}.sh`);
    writeFileSync(p, src);
    chmodSync(p, 0o755);
    return p;
}

// --- row 1: the in-repo script; row 2: an unmodified copy outside the repo (os.tmpdir), the mutants' baseline ---
// a capped run that threw (timed out / spawn error, by name) is cached as its error: every later row rethrows it at
// once instead of rerunning a 300 s self-test
let ROOT = null;
let ROOT_ERR = null;
function root() {
    if (ROOT_ERR) throw ROOT_ERR;
    if (!ROOT) { try { ROOT = selfTest(SCRIPT); } catch (e) { ROOT_ERR = e; throw e; } }
    return ROOT;
}
let BASE = null;
let BASE_ERR = null;
let BASE_DIR = null;
function base() {
    if (BASE) return BASE;
    if (BASE_ERR) throw BASE_ERR;
    const dir = mkdtempSync(join(tmpdir(), 'icd-base-'));
    BASE_DIR = dir;
    try { BASE = selfTest(variant(dir, 'baseline', [['#!/usr/bin/env bash\n', '#!/usr/bin/env bash\n']])); }
    catch (e) { BASE_ERR = e; throw e; }
    finally { rmSync(dir, { recursive: true, force: true }); }
    return BASE;
}
function assertGreen(r) {
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, new RegExp(`^self-test: ${C} check\\(s\\) ok$`, 'm'));
    assert.doesNotMatch(r.stdout, /^FAIL /m);
    assert.equal(okLines(r.stdout).length, C);
    assert.equal(r.stderr, '');
}

test(`ic-diff --self-test: exactly ${C} ok lines, 0 FAIL, exit 0`, { skip }, () => {
    assertGreen(root());
});

test('ic-diff --self-test: an unmodified copy outside the repo (os.tmpdir) passes, the same ok labels in the same order', { skip }, () => {
    const r = base();
    assertGreen(r);
    assert.ok(relative(dirname(SCRIPT), BASE_DIR).startsWith('..'), `the copy ${BASE_DIR} is inside the repo`);
    assert.deepEqual(okLines(r.stdout), okLines(root().stdout));
});

test('ic-diff --self-test: the ROW table names each printed row in order, each prefix exactly one row', { skip }, () => {
    const rows = rowLines(base().stdout);
    assert.equal(rows.length, C);
    for (let i = 1; i <= C; i++) {
        assert.ok(rows[i - 1].startsWith('ok ' + ROW[i]), `row ${i} is "${rows[i - 1]}", want prefix "${ROW[i]}"`);
        assert.equal(rows.filter((l) => l.startsWith('ok ' + ROW[i])).length, 1, `prefix "${ROW[i]}" must match exactly one row`);
    }
    // a mutant's reason (5th entry): one per designed row, and never a text the label alone prints
    for (const [name, rs, , , why] of MUTANTS) {
        if (!why) continue;
        assert.deepEqual(Object.keys(why).map(Number), rs, `mutant ${name}: one reason per designed row`);
        for (const n of rs) assert.doesNotMatch(rows[n - 1], why[n], `mutant ${name}: row ${n}'s label alone matches the reason`);
    }
});

// --- mutants: [id, designed rows, description, exact-once edits] ---
// B2 table (mutants.py, 62 rows minus M-sigwin): anchors / rows / descriptions verbatim (json-escaped).
const B2 = [
    ["M-own-rest", [1], "owner: any rest accepted (node's own `get node:...` counted)",
        [["if (substr(r, 1, 1) == \"/\" || substr(r, 1, 8) == \"file:///\") {",
          "if (1) {"]]],
    ["M6", [2], "first IC line per site kept, not the last",
        [["FIN[k] = $7; MOD[k] = $10;",
          "if (!(k in FIN)) FIN[k] = $7; MOD[k] = $10;"]]],
    ["M9", [3], "fn matched as a bare prefix of the code name",
        [["if (substr(nm, 1, length(f) + 1) != f \" \") continue\n    r = substr(nm, length(f) + 2)",
          "if (index(nm, f) != 1) continue\n    r = substr(nm, index(nm, \" \") + 1)"],
         // icsd-names C4: the url equality in bind() would hide the prefix match, so it goes too
         ["if (substr(PT, 1, length(p)) == p && substr(PT, length(p) + 1) ~ /^[0-9]+:[0-9]+$/) {", "if (1) {"]]],
    ["M-pc-label", [4], "the pc leaks into the record",
        [["SS[NS] = cb[h] \":\" $4 \":\" $5;",
          "SS[NS] = cb[h] \":\" $4 \":\" $5 \"@\" $2;"]]],
    ["M2", [5], "join oldest-first",
        [["for (i = n; i >= 1; i--) if (lv[i] && p >= cs[i] && p < ce[i])",
          "for (i = 1; i <= n; i++) if (lv[i] && p >= cs[i] && p < ce[i])"]]],
    ["M5", [6], "code-move ignored",
        [["lv[h] = 0; add(hex($3), ce[h] - cs[h], ck[h], cf[h], cb[h], cp[h]); next",
          "next"]]],
    ["M14", [7, 29], "raw keyed key in the record",
        [["key = (substr($1, 1, 5) == \"Keyed\" || $1 == \"StoreInArrayLiteralIC\") ? \"[]\" : $9",
          "key = $9"]]],
    ["M13", [8], "fn split at the first space",
        [["if (substr(nm, 1, length(f) + 1) != f \" \") continue\n    r = substr(nm, length(f) + 2)",
          "if (substr(nm, 1, index(nm, \" \") - 1) != f) continue\n    r = substr(nm, index(nm, \" \") + 1)"]]],
    ["M17", [9], "state read by regex, not field 7",
        [["FIN[k] = $7; MOD[k] = $10;",
          "FIN[k] = substr($0, match($0, /,[X01P^NDG],[X01P^NDG],/) + 3, 1); MOD[k] = $10;"]]],
    ["M18", [10], "a line whose key is fn kept outside fn's code",
        [["if (cf[h] == \"\") next",
          "if (cf[h] == \"\" && $9 != FNS[1]) next"]]],
    ["M19", [11], "state class without X",
        [["split(\"X 0 1 P ^ H N D G\", t, \" \")",   // b123 Q-B123-H: the anchor follows the allowlist (+ H)
          "split(\"0 1 P ^ H N D G\", t, \" \")"]]],
    ["M4", [12], "unresolved pc dropped",
        [["if (!h) { x(\"unresolved pc (no code-creation holds it: compile cache or user snapshot code?)\"); next }",
          "if (!h) next"]]],
    ["M11", [13], "optimized-code IC kept",
        [["if (ck[h] == \"12\" || ck[h] == \"13\") {",
          "if (0) {"]]],
    // icd-move: the anchor follows the new branch (an unknown start makes an unknown entry, no X at the code-move line)
    ["M-move-unknown", [14, 97], "code-move from an unknown start ignored",
        [["if (!h || ck[h] == \"?\") {",
          "if (!h) next\n  if (ck[h] == \"?\") {"]]],
    ["M-nf11", [15], "IC field count unchecked",
        [["if (NF != 11) { x(\"IC line not 11 fields\"); next }",
          ""]]],
    ["M-tab", [16], "TAB in an IC line accepted",
        [[" || index($0, \"\\t\") > 0) { x(\"IC line does not parse\")",
          ") { x(\"IC line does not parse\")"]]],
    ["M15", [17], "unknown non-IC events skipped (event allowlist removed)",
        [["{ if ($1 ~ /IC$/) x(\"unknown IC kind \" safe($1)); else x(\"unknown event \" safe($1)) }",
          "{ if ($1 ~ /IC$/) x(\"unknown IC kind \" safe($1)) }"]]],
    ["M-ickind", [18], "KeyedHasIC in the IC allowlist",
        [["split(\"KeyedLoadIC KeyedStoreIC",
          "split(\"KeyedHasIC KeyedLoadIC KeyedStoreIC"]]],
    ["M-cckind", [19], "JS,14 in the code-kind allowlist",
        [["split(\"Eval,10 JS,10 JS,11 JS,12 JS,13 Script,10\"",
          "split(\"Eval,10 JS,10 JS,11 JS,12 JS,13 JS,14 Script,10\""]]],
    ["M-w-ic", [20], "IC pc width check removed",
        [["$2 !~ /^0x[0-9a-fA-F]+$/ || length($2) > 15 || $4",
          "$2 !~ /^0x[0-9a-fA-F]+$/ || $4"]]],
    ["M-w-cc", [20], "code-creation start width check removed",
        [[" || length($5) > 15 || $6",
          " || $6"]]],
    ["M-w-move", [21], "code-move width check removed",
        [[" || length($2) > 15 || length($3) > 15) { x(\"code-move",
          ") { x(\"code-move"]]],
    ["M-sites", [22, 28], "non-X site count inverted",
        [["if ($5 != \"X\") m++",
          "if ($5 == \"X\") m++"]]],
    ["M-rc", [23], "driver exit ignored by judge",
        [["if [[ \"${JRC[$i]}\" != 0 ]]; then",
          "if [[ \"${JRC[$i]}\" == x ]]; then"]]],
    ["M-order", [24], "all driver exits before any log reason (not run by run)",
        [["    if [[ \"${JRC[$i]}\" != 0 ]]; then JWHY=\"driver exited ${JRC[$i]} in run $((i + 1))\"; return 0; fi\n    if [[ -n \"${JLOG[$i]}\" ]]",
          "    if [[ \"${JRC[$i]}\" != 0 ]]; then JWHY=\"driver exited ${JRC[$i]} in run $((i + 1))\"; return 0; fi\n  done\n  for ((i = 0; i < n; i++)); do\n    if [[ -n \"${JLOG[$i]}\" ]]"]]],
    ["M-xrec", [25, 48], "X records not checked",
        [["if [[ -n \"$x\" ]]; then JWHY=\"unreadable IC log",
          "if false; then JWHY=\"unreadable IC log"]]],
    ["M8", [26, 49], "null control skipped",
        [["if [[ \"$nk\" != \"$first\" ]]; then",
          "if false; then"]]],
    ["M7", [27, 50], "empty guard removed",
        [["if [[ \"${c% *}\" == 0 ]]; then",
          "if false; then"]]],
    ["M7b", [28], "all-X guard removed",
        [["if [[ \"${c#* }\" == 0 ]]; then",
          "if false; then"]]],
    ["M3", [30], "multiset via sort -u",
        [["multiset() { sort | uniq -c; }",
          "multiset() { sort -u | uniq -c; }"]]],
    ["M-basename", [31], "site key by basename",
        [["k = cf[h] SUBSEP $1 SUBSEP cp[h] SUBSEP",
          "k = cf[h] SUBSEP $1 SUBSEP cb[h] SUBSEP"]]],
    ["M10", [32], "no FINAL=1 before the verdict exit",
        [["FINAL=1; case \"$VERDICT\" in",
          "case \"$VERDICT\" in"]]],
    ["M-trap-rm", [33, 53], "the EXIT trap's rm removed",
        [["if [[ -n \\$IC_TMP ]]; then rm -rf \\\"\\$IC_TMP\\\"; fi; ",
          ""]]],
    ["M21", [32, 34], "a --version probe per trace run",
        [["  if [[ -n \"$OUT\" ]]; then out=\"$rd/run.$4.out\"; fi\n",
          "  if [[ -n \"$OUT\" ]]; then out=\"$rd/run.$4.out\"; fi\n  \"${PROBE_ENV[@]}\" \"$NODE_RES\" --version >/dev/null 2>&1\n"]]],
    ["M23", [35], "--no-node-snapshot on the --version probe",
        [["GOT_VER=$(\"${PROBE_ENV[@]}\" \"$NODE_RES\" --version 2>/dev/null)",
          "GOT_VER=$(\"${PROBE_ENV[@]}\" \"$NODE_RES\" --version --no-node-snapshot 2>/dev/null)"]]],
    // b43 G-ENV census: + the Q-ENV top-unset delete (else EQUIVALENT: the top unset hides the dropped strip)
    ["M22", [36], "env strip dropped from the --version probe",
        [["GOT_VER=$(\"${PROBE_ENV[@]}\" \"$NODE_RES\" --version 2>/dev/null)",
          "GOT_VER=$(\"$NODE_RES\" --version 2>/dev/null)"],
         [ENV_TOP, ""]]],
    ["M24", [75], "--v8-options exit ignored",
        [["[[ \"$V8O_RC\" == 0 ]] || die \"cannot run $NODE_RES --v8-options\"",
          "true"]]],
    ["M25", [75], "empty --v8-options output accepted",
        [["[[ \"$V8O_N\" =~ ^[0-9]+$ && \"$V8O_N\" != 0 ]] || die \"$NODE_RES --v8-options printed nothing\"",
          "true"]]],
    ["M-ver", [38], "--version exit ignored",
        [["|| die \"cannot run $NODE_RES --version\"",
          "|| true"]]],
    ["M26", [39], "--v8-options hashed from a $(...) value",
        [["V8O=$(exec 4>&1; { \"${PROBE_ENV[@]}\" \"$NODE_RES\" --v8-options 2>/dev/null | tee /dev/fd/3 | sha8 - >&4\n  printf 'rc %s\\n' \"${PIPESTATUS[0]}\" >&4; } 3>&1 | wc -c | sed 's/^ */bytes /') || true",
          "V8O_T=$(\"${PROBE_ENV[@]}\" \"$NODE_RES\" --v8-options 2>/dev/null) && V8O_R=0 || V8O_R=$?\nV8O=$(printf '%s\\n' \"rc $V8O_R\" \"bytes ${#V8O_T}\" \"$(printf '%s\\n' \"$V8O_T\" | sha8 -)\")"]]],
    ["M-optverdict", [40], "the v8-opts hash moves the verdict",
        [["\nVERDICT=SAME\n",
          "\nVERDICT=SAME; [[ $V8O_SHA == ea67e28d ]] || VERDICT=DIFF\n"]]],
    ["M-nomv", [41], "isolate file copied, not renamed",
        [["mv -f \"${LF[0]}\" \"$lf\" ||",
          "cp \"${LF[0]}\" \"$lf\" ||"]]],
    ["M-nolog", [42], "missing isolate log not checked",
        [["if [[ ${#LF[@]} -eq 0 ]]; then",
          "if false; then"]]],
    ["M16", [43], "isolate file count not checked",
        [["if [[ ${#LF[@]} -gt 1 ]]; then",
          "if false; then"]]],
    ["M-v8ver", [44], "v8-version line count not checked",
        [["if [[ \"$n\" != 1 ]]; then RUN_LOG=",
          "if false; then RUN_LOG="]]],
    ["M-nul", [45], "NUL check removed",
        [["if ! tr -d '\\000' <\"$lf\" | cmp -s - \"$lf\"; then",
          "if false; then"]]],
    ["M-nl", [46], "final newline check removed",
        [["if [[ \"$(tail -c 1 \"$lf\"; printf x)\" != $'\\nx' ]]; then",
          "if false; then"]]],
    ["M-rc0", [47], "run_side drops the driver exit",
        [["RUN_RC=$rc; RUN_LOG=\"\"",
          "RUN_RC=0; RUN_LOG=\"\""]]],
    ["M-dash", [51], "driver passed as its bare name",
        [["\"--logfile=$rd/run.log\" \"./$3\" )",
          "\"--logfile=$rd/run.log\" \"$3\" )"]]],
    ["M-relpath", [52], "trace runs spawn the unresolved NODE_BIN",
        [["exec \"${PROBE_ENV[@]}\" \"$NODE_RES\" ${V8_EXTRA",
          "exec \"${PROBE_ENV[@]}\" \"$NODE_BIN\" ${V8_EXTRA"]]],
    ["M-sigflag", [54], "a signal noted during mktemp never re-raised",
        [["  sig_arm; [[ -z $IC_SIG ]] || _sig \"$IC_SIG\"\n",   // b70 G-SIG-1: the noted signal re-raised through the shared trap
          "  sig_arm\n"]]],
    ["M-r-repeat", [55], "repeated fn accepted",
        [["[[ \"$SEEN\" != *\"|$t|\"* ]] || die",
          "true || die"]]],
    ["M-r-qual", [56], "FN_RE not applied",
        [["[[ \"$t\" =~ $FN_RE ]] || die",
          "true || die"]]],
    ["M-r-runs1", [57], "--runs 1 accepted",
        [["[[ $RUNS -ge 2 && $RUNS -le 20 ]]",
          "[[ $RUNS -ge 1 && $RUNS -le 20 ]]"]]],
    ["M-r-runs21", [58], "--runs 21 accepted",
        [["[[ $RUNS -ge 2 && $RUNS -le 20 ]]",
          "[[ $RUNS -ge 2 && $RUNS -le 21 ]]"]]],
    ["M-r-pos", [59], "one DRIVER accepted",
        [["[[ ${#POS[@]} -eq 2 ]] || die",
          "[[ ${#POS[@]} -ge 1 ]] || die"]]],
    ["M-r-log", [60], "*log* flags accepted",
        [["    *log*|*prof*|",
          "    *prof*|"]]],
    ["M-r-snap", [61], "*snapshot* flags accepted",
        [["|*interpreted-frames-native-stack*|*snapshot*)",
          "|*interpreted-frames-native-stack*)"]]],
    ["M-r-flag", [62], "non-flag in --v8-flags accepted",
        [["[[ \"$f\" == --[A-Za-z]* ]] || die",
          "true || die"]]],
    ["M-r-unknown", [63], "unknown option ignored",
        [["    -*) die \"unknown option $a$(hint \"$a\") (see --help)\" ;;",
          "    -*) ;;"]]],
    ["M-r-node", [65], "unresolvable --node accepted as given",
        [["NODE_RES=$(command -v -- \"$NODE_BIN\" 2>/dev/null) || die \"node binary not found: $NODE_BIN\"",
          "NODE_RES=$(command -v -- \"$NODE_BIN\" 2>/dev/null) || NODE_RES=$NODE_BIN"]]],
];
// Plan M1-M26 not in the B2 table (A1: M1; A2 addendum: M12; A6 S6: M20 = the guess half of "guess / skip", M4 is the
// skip half). Designed rows from the ASSERTIONS that name them.
const NEW = [
    ['M1', [1, 5], 'join filtered to fn: only fn-owned code-creation entries kept (A1)',
        [['  add(hex($5), $6 + 0, $3, "", "", "")\n',
          '  if (NF == 9 && owner($7) != "") add(hex($5), $6 + 0, $3, "", "", "")\n']]],
    ['M12', [35], '--no-node-snapshot dropped from the trace flags (A2 / K2)',
        [['TRACE_FLAGS=(--log-ic --log-source-code --no-concurrent-recompilation --no-node-snapshot)',
          'TRACE_FLAGS=(--log-ic --log-source-code --no-concurrent-recompilation)']]],
    ['M20', [12], 'an unresolved pc guessed as the newest code entry, never X (S6)',
        [['if (!h) { x("unresolved pc (no code-creation holds it: compile cache or user snapshot code?)"); next }',
          'if (!h) h = n']]],
    // A11: the -f/-x and -ef lines backstop each other on a missing file, so the self-test kills them as a PAIR (each
    // alone survives; test/ext-audit.test.mjs kills each alone)
    ['M-r-nodefile', [64], 'a missing slash path passes both the -f/-x and -ef checks',
        [['[[ -f "$NODE_RES" && -x "$NODE_RES" ]] || die', 'true || die'],
         ['[[ "$NODE_C" -ef "$NODE_RES" ]] || die', 'true || die']]],
    // gB B-four ic (.handoff/PLAN-ext-audit-gB-four-ic.md TASK 5 / A2, C-25): the B1 scratch mutants, anchors and edits
    // copied from .handoff/evidence/ext-audit-b4/ic/mutants/make.py (each measured there at exactly 1 FAILED, on its
    // row). Not here (survive the self-test, killed in test/ext-audit.test.mjs): M42u, M44u, M-walk-dot, M-walk-x,
    // M-walk-parent, M-links0; P36 (MD-36 after the ls -A line) kills row 67 there too.
    ['M-walk', [66], 'walk die: `[[ -d ... -x "$OUT_UP" ]] || die` -> `true || die`',
        [['  [[ -d "$OUT_UP" && -w "$OUT_UP" && -x "$OUT_UP" ]] || die "--out: cannot create',
          '  true || die "--out: cannot create']]],
    ['M-walkL', [66], 'walk loop: `&& ! -L "$OUT_UP"` dropped',
        [['while [[ ! -e "$OUT_UP" && ! -L "$OUT_UP" && "$OUT_UP" != . ]]; do OUT_UP=$(dirname -- "$OUT_UP"); done',
          'while [[ ! -e "$OUT_UP" && "$OUT_UP" != . ]]; do OUT_UP=$(dirname -- "$OUT_UP"); done']]],
    ['M-walkd', [66], 'walk check: `-d "$OUT_UP" && ` dropped',
        [['  [[ -d "$OUT_UP" && -w "$OUT_UP" && -x "$OUT_UP" ]] || die "--out: cannot create',
          '  [[ -w "$OUT_UP" && -x "$OUT_UP" ]] || die "--out: cannot create']]],
    ['M36', [67], 'MD-36 line: `[[ ! -L "$OUT/raw" ]] ||` -> `true ||`',
        [['  [[ ! -L "$OUT/raw" ]] || die "--out: $OUT/raw is a symlink (refused: the writes would follow it)"\n',
          '  true || die "--out: $OUT/raw is a symlink (refused: the writes would follow it)"\n']]],
    ['M37', [68], 'MD-37 line: the link test -> `true || die ...`',
        [['  [[ ! -e "$OUT/report.txt" ]] || { RL=$(find "$OUT/report.txt" -links +1 2>/dev/null) && [[ -z "$RL" ]]; } || die',
          '  true || die']]],
    ['M38', [69], 'MD-38 line -> `true`',
        [["[[ \"$NODE_RES\" != *$'\\n'* ]] || die \"node binary: a newline is not allowed in the resolved path\"\n",
          'true\n']]],
    ['M40', [70], 'env-file arm -> `--env-filex)`',
        [['    --env-file*|--experimental-config-file*|--experimental-default-config-file*)\n',
          '    --env-filex)\n']]],
    ['M42', [71], 'preload arm -> `--requirex)`',
        [['    --require*|--import*|--loader*|--experimental-loader*)\n',
          '    --requirex)\n']]],
    ['M42x', [71], 'preload arm -> exact forms',
        [['    --require*|--import*|--loader*|--experimental-loader*)\n',
          '    --require|--require=*|--import|--import=*|--loader|--loader=*|--experimental-loader|--experimental-loader=*)\n']]],
    ['M44', [72], 'eval arm -> `--evalx)`',
        [['    --eval*|--print*)\n',
          '    --evalx)\n']]],
    ['M44x', [72], 'eval arm -> exact forms `--eval|--eval=*|--print|--print=*)`',
        [['    --eval*|--print*)\n',
          '    --eval|--eval=*|--print|--print=*)\n']]],
    // MD-46 G4 TASK 5 (PLAN-md46.md; A3 addendum): the allowlist wiring. v8fl_check deleted -> row 73 (every refused
    // flag runs) and row 74 (the synopsis-only list is never read); moved after the OUT / mktemp block (accepted runs
    // unchanged) -> rows 54, 73-75 (OUT / mktemp before the refusal or the hashed probe);
    // v8fl_read's env strip dropped (the anchor is the INCLUDED lib text, once in the root) -> row 36 (the fake exits 7
    // on the allowlist read when NODE_OPTIONS reaches it); moved after the hashed --v8-options probe, before the INT /
    // TERM trap (b36 ic B2 review NIT 2) -> rows 73-74 only (row 75's K3 die still fires: the read order swaps, the
    // spawn count and the die text do not)
    ['M-v8fl-call', [73, 74], 'v8fl_check call deleted (no allowlist read, no refusal)',
        [['\nv8fl_check "$NODE_RES"\n', '\n']]],
    ['M-v8fl-late', [54, 73, 74, 75], 'v8fl_check moved after the OUT / mktemp block (accepted runs unchanged)',
        [['\nv8fl_check "$NODE_RES"\n', '\n'],
         ['  RUNROOT="$IC_TMP"\nfi\n', '  RUNROOT="$IC_TMP"\nfi\nv8fl_check "$NODE_RES"\n']]],
    ['M-v8fl-env', [36], 'v8fl_read env strip dropped (NODE_OPTIONS / NODE_COMPILE_CACHE reach the allowlist read; the Q-ENV top unset deleted too)',
        [['  raw=$(env -u NODE_OPTIONS -u NODE_COMPILE_CACHE "$1" --v8-options 2>/dev/null) || rc=$?\n',
          '  raw=$("$1" --v8-options 2>/dev/null) || rc=$?\n'],
         [ENV_TOP, '']]],
    ['M-v8fl-afterhash', [73, 74], 'v8fl_check moved after the hashed --v8-options probe, before the INT / TERM trap',
        [['\nv8fl_check "$NODE_RES"\n', '\n'],
         ['\n[[ "$V8O_SHA" =~ ^[0-9a-f]{8}$ ]] || die "cannot hash the $NODE_RES --v8-options output"\n',
          '\n[[ "$V8O_SHA" =~ ^[0-9a-f]{8}$ ]] || die "cannot hash the $NODE_RES --v8-options output"\nv8fl_check "$NODE_RES"\n']]],
    // b43 G-ENV TASK 8 (PLAN-b42-genv A1): the Q-ENV top unset deleted -> row 76 only (NODE_V8_COVERAGE /
    // NODE_REDIRECT_WARNINGS reach the fake node at --version; NODE_OPTIONS / NODE_COMPILE_CACHE stay stripped per spawn)
    ['M-env-off', [76], 'Q-ENV top unset deleted (NODE_V8_COVERAGE / NODE_REDIRECT_WARNINGS reach every spawn)',
        [[ENV_TOP, '']]],
    // b64 G4 TASK 8 (PLAN-b64-g4; anchors and rows from .handoff/lanes/g4/evidence/mut-b1.py, each measured there at
    // exactly its rows: mut-b1-a.txt / mut-b1-b.txt). Not gated: IC_ABS's `|| die` (unreachable: under set -e the
    // failed cd still exits 2).
    ['M-pct', [77, 78], 'the % in the run dir not doubled (V8 expands a lone %p / %t in --logfile)',
        [["rd=${rd//%/%%} && ", '']]],
    ['M-pct-parent', [77, 78], 'the % doubled in the parent before the subshell (the parent glob then reads the doubled dir)',
        [["  ( cd \"$2\" && rd=${rd//%/%%} && exec ", "  rd=${rd//%/%%}; ( cd \"$2\" && exec "]]],
    ['M-pct-first', [77], 'only the first % doubled',
        [["rd=${rd//%/%%} && ", "rd=${rd/\\%/%%} && "]]],
    ['M-pct-p', [77], 'only %p doubled',
        [["rd=${rd//%/%%} && ", "rd=${rd//%p/%%p} && "]]],
    ['M-abs', [79], 'the private log dir not made absolute (a relative TMPDIR reaches --logfile relative to the driver dir)',
        [["  IC_ABS=$(cd -- \"$IC_TMP\" && pwd) || die \"cannot resolve the private log dir $IC_TMP\"; IC_TMP=$IC_ABS\n", '']]],
    ['M-eq', [80], 'the = in the resolved node path check -> `true`',
        [["[[ \"$NODE_RES\" != *=* ]] || die \"node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): $NODE_RES\"\n", 'true\n']]],
    ['M-eq-bin', [80], 'the = check reads NODE_BIN, not NODE_RES (the PATH route passes it)',
        [["[[ \"$NODE_RES\" != *=* ]] || die \"node binary: an = is not allowed", "[[ \"$NODE_BIN\" != *=* ]] || die \"node binary: an = is not allowed"]]],
    ['M-sci', [81], 'the *stress-concurrent-inlining* refusal arm deleted',
        [["    *stress-concurrent-inlining*)\n      die \"--v8-flags must not set $f: --stress-concurrent-inlining implies --concurrent-recompilation in V8, which overrides the script's --no-concurrent-recompilation (a background compile makes the IC log a race; every spelling of the flag is refused)\" ;;\n", '']]],
    ['M-sci-exact', [81], 'the refusal arm matches only the exact --stress-concurrent-inlining',
        [['    *stress-concurrent-inlining*)\n', '    --stress-concurrent-inlining)\n']]],
    // b70 NULLCTL (PLAN-b70-nullctl TASK 3): the null control compares run 2 only (survived the self-test before row 82)
    ['M-nc-k3', [82], 'null control compares run 2 only',
        [['for ((i = 1; i < n; i++)); do\n    nk=$(s_ms', 'for ((i = 1; i < 2 && i < n; i++)); do\n    nk=$(s_ms']]],
    // r1 review: the before side judged on run 1 only (its null control never runs; survived NC3)
    ['M-nc-bef', [83], 'before side judged on run 1 only (before null control off)',
        [['JRC=("${RCB[@]}"); JLOG=("${LGB[@]}"); JREC=("${REB[@]}"); judge', 'JRC=("${RCB[0]}"); JLOG=("${LGB[0]}"); JREC=("${REB[0]}"); judge']]],
    // b123 Q-B123-H (a): H dropped from the state allowlist (the HEAD 388d7c0 behaviour: a P->H line reads X)
    ['M-H-st', [84, 85], 'IC state H removed from the allowlist ST',
        [['split("X 0 1 P ^ H N D G", t, " ")', 'split("X 0 1 P ^ N D G", t, " ")']]],
    // icd-move (PLAN-icmove-v1 MUTANTS + ADDENDUM-1 item 2): where unknown moved code starts and ends, and what names it
    ['M-mv-nochunk', [96], 'the chunk rows are never read: unknown code always runs to 2^53',
        [['if (p >= ks[j] && p < ke[j]) return ke[j]', 'if (0) return ke[j]']]],
    ['M-mv-coderange', [98], 'a new,CodeRange row counts as a memory chunk',
        [['$1 == "new" && $2 == "MemoryChunk" {', '$1 == "new" && $2 ~ /^(MemoryChunk|CodeRange)$/ {']]],
    ['M-mv-forget', [98], 'an unreadable new,MemoryChunk row is skipped, older chunks stay trusted',
        [['  else nk = 0\n', '']]],
    ['M-mv-oldchunk', [99], 'the OLDEST chunk row that holds the address counts',
        [['for (j = nk; j >= 1; j--) if (p >= ks[j]', 'for (j = 1; j <= nk; j++) if (p >= ks[j]']]],
    ['M-mv-edge', [99], 'a chunk that ends exactly at the address holds it',
        [['if (p >= ks[j] && p < ke[j]) return', 'if (p >= ks[j] && p <= ke[j]) return']]],
    ['M-mv-older', [97], 'the next start of an OLDER live entry ends the range too',
        [['add(p, room(p) - p, "?", "", "", "");', 'e = room(p); for (i = 1; i <= n; i++) if (lv[i] && cs[i] > p && cs[i] < e) e = cs[i]; add(p, e - p, "?", "", "", "");']]],
    ['M-mv-nocut', [101], 'a later start inside the range does not end it',
        [['    if (cs[u] < s && s < ce[u]) ce[u] = s\n', '']]],
    ['M-mv-named', [100], 'a later entry at the start does not name it',
        [['    if (cs[u] == s) { lv[u] = 0; continue }\n', '']]],
    ['M-mv-zero', [100], 'an entry of size 0 names it',
        [['if (nu && z > 0) cut(s);', 'if (nu) cut(s);']]],
    ['M-mv-higher', [102], 'a later entry clears every unknown at or above its start',
        [['if (cs[u] == s) { lv[u] = 0; continue }', 'if (s <= cs[u]) { lv[u] = 0; continue }']]],
    ['M-mv-cover', [102], 'a later entry clears an unknown whose start it covers from below',
        [['function cut(s,   j, m, u) {', 'function cut(s, z,   j, m, u) {'],
         ['if (nu && z > 0) cut(s);', 'if (nu && z > 0) cut(s, z);'],
         ['if (cs[u] == s) { lv[u] = 0; continue }', 'if (s <= cs[u] && cs[u] < s + z) { lv[u] = 0; continue }']]],
    ['M-mv-again', [103], 'unknown code moved again keeps its size (the known-code branch)',
        [['if (!h || ck[h] == "?") {', 'if (!h) {']]],
    ['M-mv-oldlive', [103], 'unknown code moved again stays live at its old address',
        [['    if (h) lv[h] = 0\n', '']]],
    ['M-mv-accept', [14, 97], 'an IC line in unknown code is skipped, no X',
        [['if (ck[h] == "?") { x("IC pc in moved code the log had not announced (code-move from an unknown start)"); next }', 'if (ck[h] == "?") next']]],
    ['M-mv-grow', [96], 'a later start above the range moves its end up',
        [['if (cs[u] < s && s < ce[u]) ce[u] = s', 'if (cs[u] < s) ce[u] = s']]],
    ['M-mv-below', [96], 'a newer chunk row above the address ends the range',
        [['if (p >= ks[j] && p < ke[j]) return', 'if (p < ke[j]) return']]],
    ['M-mv-chunktext', [98], 'the size of a chunk row is not checked',
        [[' && $4 ~ /^[0-9]+$/ && length($4) <= 15 && $4 > 0) { ks[++nk]', ') { ks[++nk]']]],
    ['M-mv-chunk0', [98], 'a chunk row of size 0 counts as readable',
        [['length($4) <= 15 && $4 > 0) { ks[++nk]', 'length($4) <= 15) { ks[++nk]']]],
    ['M-mv-zerofrom', [103], 'a move finds an entry of size 0 at its old address',
        [['if (lv[i] && cs[i] == p && ce[i] > p) { h = i; break }', 'if (lv[i] && cs[i] == p) { h = i; break }']]],
    // Q-ICM-OLDPLACE (a): the old address inside code the log has named
    ['M-mv-oldplace', [104], 'the old address is not looked at',
        [['if (lv[i] && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x(', 'if (0 && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x(']]],
    ['M-mv-oldagain', [104], 'only for a start no entry has, not for unknown code moved again',
        [['for (i = n; i >= 1; i--) if (lv[i] && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x(', 'if (!h) for (i = n; i >= 1; i--) if (lv[i] && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x(']]],
    ['M-mv-oldnewer', [104], 'unknown code moved again: only entries newer than it count',
        [['for (i = n; i >= 1; i--) if (lv[i] && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x(', 'for (i = n; i > h; i--) if (lv[i] && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x(']]],
    ['M-mv-oldfirst', [104], 'the first entry of the log is not looked at',
        [['for (i = n; i >= 1; i--) if (lv[i] && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x(', 'for (i = n; i > 1; i--) if (lv[i] && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x(']]],
    ['M-mv-oldkind', [104], 'only JavaScript code counts as named',
        [['for (i = n; i >= 1; i--) if (lv[i] && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x(', 'for (i = n; i >= 1; i--) if (lv[i] && ck[i] == "10" && p >= cs[i] && p < ce[i]) { x(']]],
    ['M-mv-oldstart', [104], 'the first byte of the entry is left out',
        [[' && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x(', ' && ck[i] != "?" && p > cs[i] && p < ce[i]) { x(']]],
    ['M-mv-oldlast', [104], 'the last byte of the entry is left out',
        [[' && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x(', ' && ck[i] != "?" && p >= cs[i] && p < ce[i] - 1) { x(']]],
    ['M-mv-oldend', [105], 'one byte past the entry counts as inside',
        [[' && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x(', ' && ck[i] != "?" && p >= cs[i] && p <= ce[i]) { x(']]],
    ['M-mv-oldunk', [105], 'unknown code counts as named',
        [[' && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x(', ' && p >= cs[i] && p < ce[i]) { x(']]],
    ['M-mv-oldgone', [105], 'an entry that has moved away still counts',
        [['if (lv[i] && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x(', 'if (1 && ck[i] != "?" && p >= cs[i] && p < ce[i]) { x(']]],
    // icd-report (PLAN-report-v1 MUTANTS + DELTA-1 D-8): --report. The 5th entry is the reason: row -> what the FAIL line must
    // print, so a row that is red for another cause is not a kill. M-rp-st is not here: a self-test row for it would start
    // the self-test again without end (its teeth are the outer test `--report beside --self-test` at the end of this file)
    ['M-rp-word', [106], 'the words of P and N swapped',
        [['^ recompute-handler P polymorphic N megamorphic H', '^ recompute-handler N polymorphic P megamorphic H']],
        { 106: /    drv\.js:5:1  LoadIC  x  P megamorphic;    drv\.js:6:1  LoadIC  x  N polymorphic;/ }],
    ['M-rp-xhide', [106], 'X sites left out of the list (still counted)',
        [['      if (!match($3, ', '      if ($5 == "X") next\n      if (!match($3, ']],
        { 106: /: OK\|  get: OK -- 9 site\(s\);    drv\.js:2:1  LoadIC  x  0 uninitialized;/ }],
    ['M-rp-mod', [107], 'the modifier not printed',
        [['W[$5], ($6 != "" ? " " $6 : "")', 'W[$5], ""']],
        { 107: /    drv\.js:4:5  KeyedStoreIC  \[\]  1 monomorphic;$/ }],
    ['M-rp-line', [108], 'the line sorted as text',
        [[' -k2,2n ', ' -k2,2 ']],
        { 108: /    a\.js:20:1  LoadIC  x  1 monomorphic;    drv\.js:10:2  LoadIC  x  1 monomorphic;    drv\.js:9:9  LoadIC  a / }],
    ['M-rp-col', [108], 'the column sorted as text',
        [[' -k3,3n ', ' -k3,3 ']],
        { 108: /    a\.js:20:1  LoadIC  x  1 monomorphic;    drv\.js:9:10  LoadIC  x  1 monomorphic;    drv\.js:9:9  LoadIC  a / }],
    ['M-rp-uniq', [109], 'sort -u: equal site lines become one',
        [["| sort -t $'\\t' -k1,1 ", "| sort -u -t $'\\t' -k1,1 "]],
        { 109: /#OK\|  get: OK -- 2 site\(s\);    x\.js:3:12  LoadIC  x  1 monomorphic;$/ }],
    // the two survivors of the engine review (ADDENDUM item 5)
    ['M-rp-prefix', [109], 'the list of get also takes the sites of `get value`',
        [['p = "S " fn "\\t"\n      n = split(', 'p = "S " fn\n      n = split(']],
        { 109: /#OK\|  get: OK -- 1 site\(s\);    drv\.js:3:12  LoadIC  x  1 monomorphic;    drv\.js:3:12  LoadIC  y  1 monomorphic;  get value: OK -- 1 site/ }],
    ['M-rp-anchor', [108], 'line:col taken from the first :n:n of the place, not from its end',
        [['match($3, /:[0-9]+:[0-9]+$/)', 'match($3, /:[0-9]+:[0-9]+/)']],
        { 108: /    x y:3:4\.js:20:1  LoadIC  x  1 monomorphic;    x y:3:4\.js:9:1  LoadIC  x  1 monomorphic;$/ }],
    ['M-rp-side', [110, 115], '`before: ` in front of the reason',
        [['NO-VERDICT -- $JWHY"; VERDICT="NO-VERDICT"', 'NO-VERDICT -- before: $JWHY"; VERDICT="NO-VERDICT"']],
        { 110: /: NO-VERDICT\|  get: NO-VERDICT -- before: unreadable IC log in run 2: /,
            115: /: 2\|VERDICT NO-VERDICT\|6\|1\|0\|0\|0#2\|VERDICT NO-VERDICT\|6\|1\|0\|0$/ }],
    ['M-rp-fold', [111, 115], 'a NO-VERDICT fn does not set VERDICT',
        [['-- $JWHY"; VERDICT="NO-VERDICT"; return 0; fi', '-- $JWHY"; return 0; fi']],
        { 111: /: OK\|  cold: NO-VERDICT -- no IC site of 'cold' in run 1 /,
            115: /: 0\|VERDICT OK\|6\|1\|1\|1\|0#0\|VERDICT OK\|6\|1\|1\|0$/ }],
    ['M-rp-first', [115], 'only the first fn is reported',
        [['for fn in "${TARGETS[@]}"; do report_fn "$fn"; done', 'report_fn "${TARGETS[0]}"']],
        { 115: /: 2\|VERDICT NO-VERDICT\|6\|1\|1\|0\|0#2\|VERDICT NO-VERDICT\|6\|1\|1\|0$/ }],
    ['M-rp-cold', [111], '0 sites read as OK in report_fn',
        [['if [[ $JV != OK ]]; then say ', 'if [[ $JV != OK && $JWHY != "no IC site of "* ]]; then say ']],
        { 111: /: OK\|  cold: OK -- 0 site\(s\);;  get: OK -- 1 site\(s\);/ }],
    ['M-rp-run1', [113, 115], 'report_fn judges run 1 only (no null control)',
        [['  JRC=("${RCB[@]}")\n  JLOG=("${LGB[@]}")\n  JREC=("${REB[@]}")\n', '  JRC=("${RCB[0]}")\n  JLOG=("${LGB[0]}")\n  JREC=("${REB[0]}")\n']],
        { 113: /: OK\|  get: OK -- 1 site\(s\);    drv\.js:3:12  LoadIC  x  1 monomorphic;#OK\|  get: OK -- 1 site\(s\);/,
            115: /: 2\|VERDICT NO-VERDICT\|6\|1\|1\|1\|0#0\|VERDICT OK\|6\|1\|0\|1$/ }],
    // s_ms is shared with diff mode: rows 26 and 82 (the null control's text) go red as well
    ['M-nc-noloc', [113], 'the null control does not see line:col',
        [['print "*\\t" substr($0, length(p) + 1)', 'r = substr($0, length(p) + 1); sub(/:[0-9]+:[0-9]+\\t/, "\\t", r); print "*\\t" r']],
        { 113: /: OK\|  get: OK -- 1 site\(s\);    drv\.js:3:12  LoadIC  x  1 monomorphic;#OK\|  get: OK -- 1 site\(s\);/ }],
    ['M-rp-exit', [114], 'VERDICT OK exits 2',
        [['in SAME|OK) exit 0 ;;', 'in SAME) exit 0 ;;']],
        { 114: /: 2\|VERDICT OK\|6\|1\|1\|1\|1\|0#2\|VERDICT OK\|5\|1$/ }],
    ['M-rp-both', [114], 'the one driver also runs as `after`',
        [['REB+=("$RUN_REC"); continue; fi', 'REB+=("$RUN_REC"); run_side after "$DRV_B_DIR" "$DRV_B_BASE" "$k"; continue; fi']],
        { 114: /: 0\|VERDICT OK\|9\|1\|1\|1\|1\|0#0\|VERDICT OK\|7\|1$/ }],
    ['M-rp-tee', [116], 'the site lines go to stdout only, not to report.txt',
        [['  say "$rows"\n', "  printf '%s\\n' \"$rows\"\n"]],
        { 116: /\.\/raw\/one\/run\.3\.out \.\/report\.txt \|differs$/ }],
    ['M-rp-dir', [116], 'report mode writes raw/before (all three places, so that every run still works)',
        [['mkdir -p -- "$OUT/raw/one"; else', 'mkdir -p -- "$OUT/raw/before"; else'], ['mkdir "$IC_TMP/one"; else', 'mkdir "$IC_TMP/before"; else'],
         ['run_side one "$DRV_B_DIR"', 'run_side before "$DRV_B_DIR"']],
        { 116: /: 0\|VERDICT OK\|6\|0\|\.\/raw \.\/raw\/before \.\/raw\/before\/run\.1\.log / }],
    ['M-rp-two', [117], 'report mode takes more than one driver',
        [['[[ ${#POS[@]} -eq 1 ]] || die "report mode', '[[ ${#POS[@]} -ge 1 ]] || die "report mode']],
        { 117: /: 2\|VERDICT NO-VERDICT\|0\|0\|1#0\|VERDICT OK\|6\|1\|0#0\|VERDICT OK\|6\|1\|0$/ }],
    ['M-rp-dup', [118], 'a second --report accepted',
        [['[[ $IC_MODE == diff ]] || die "$a given more than once"; ', '']],
        { 118: /: #0\|VERDICT OK\|6\|1\|0(#2\|VERDICT NO-VERDICT\|0\|0\|1){4}$/ }],
    ['M-rp-eq', [118], '--report=x and --report= accepted',
        [['--report) [[ $EQ -eq 0 ]] || die "$a takes no value"; ', '--report) ']],
        { 118: /: #2\|VERDICT NO-VERDICT\|0\|0\|1(#0\|VERDICT OK\|6\|1\|0){2}(#2\|VERDICT NO-VERDICT\|0\|0\|1){2}$/ }],
    ['M-rp-hint', [119], 'the hint at every count, not only at 1',
        [['if [[ ${#POS[@]} -eq 1 ]]; then IC_HINT=', 'if true; then IC_HINT=']],
        { 119: /: (#2\|VERDICT NO-VERDICT\|0\|0\|1){5}(#2\|VERDICT NO-VERDICT\|0\|0\|0){2}$/ }],
];
const MUTANTS = [...B2, ...NEW];
assert.equal(B2.length, 61, 'the B2 table holds mutants.py\'s 62 rows minus M-sigwin');
assert.equal(new Set(MUTANTS.map((m) => m[0])).size, MUTANTS.length, 'mutant ids are unique');
// plan TASK 6 (A2 / A6 / A7): M1-M26 all present (M7 also as M7b)
for (let i = 1; i <= 26; i++) assert.ok(MUTANTS.some((m) => m[0] === `M${i}`), `M${i} is in the table`);

// red = exit 1, the FAILED summary, every designed row among the FAIL lines (by label prefix). A run its cap killed
// fails BY NAME first (noTimeout), never as "survived" (status null). WHY (row -> RegExp): the FAIL line must also print that
// reason. Returns the FAIL lines of the designed rows.
function assertKilled(name, r, rows, why = {}) {
    noTimeout(r, `mutant ${name}: ${r.what}`);
    assert.equal(r.status, 1, `mutant ${name} survived: ${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /^self-test: \d+ check\(s\) FAILED$/m);
    const fl = r.stdout.split('\n').filter((l) => l.startsWith('FAIL '));
    return rows.map((n) => {
        const l = fl.find((x) => x.startsWith('FAIL ' + ROW[n]));
        assert.ok(l !== undefined, `mutant ${name}: expected row ${n} "${ROW[n]}" to FAIL\n${fl.join('\n')}`);
        if (why[n]) assert.match(l, why[n], `mutant ${name}: row ${n} is red for another reason\n${l}`);
        return l;
    });
}

// The mutant self-tests are independent: they run PAR at a time from module load; each test awaits its own.
let active = 0;
const waiting = [];
function gate() { return new Promise((res) => { const go = () => { active++; res(); }; if (active < PAR) go(); else waiting.push(go); }); }
function release() { active--; const w = waiting.shift(); if (w) w(); }
function runOne(path) {
    return new Promise((res) => {
        const c = spawn('bash', [path, '--self-test'], { env: ENV, detached: true });   // b72 CI-HANG: its own group, so armGroup can reap it
        let out = ''; let err = '';
        // SIGTERM, not SIGKILL: the self-test's EXIT trap then removes its own mktemp dir
        const h = armGroup(c, 300000, 'SIGTERM');
        c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; });
        c.on('close', (status, signal) => {
            h.clear();
            res({ status, signal, stdout: out, stderr: err, timedOut: h.timedOut, cap: h.cap, ps: h.ps, pgid: h.pgid, what: `ic-diff --self-test (${basename(path)})` });
        });
    });
}
// the temp dir is made inside the gate, so an interrupted run leaves at most PAR dirs
function launch(name, edits) {
    return (async () => {
        await gate();
        const dir = mkdtempSync(join(tmpdir(), 'icd-m-'));
        try { return await runOne(variant(dir, name, edits)); }
        finally { rmSync(dir, { recursive: true, force: true }); release(); }
    })();
}

// --- exit wiring (TASK 6 / A10): a self-test whose row FAILs must exit non-zero. EW1 flips ONE canned expectation
// (row 32's spawn count 9 -> 10); EWa / EWb break the wiring on top of EW1 and must make the row's assertion throw.
const EW1 = ['"1|VERDICT DIFF|9|1|1|--version+--v8-options+--v8-options|1"', '"1|VERDICT DIFF|10|1|1|--version+--v8-options+--v8-options|1"'];
const EW = [
    ['EW1-one-expectation-flipped', [EW1]],
    ['EWa-self-test-rc-dropped', [EW1, ['if self_test; then FINAL=1; exit 0; else FINAL=1; exit 1; fi', 'self_test || true; FINAL=1; exit 0']]],
    ['EWb-summary-ignores-fails', [EW1, ['if [[ $fails -eq 0 && $oks -gt 0 ]]; then', 'if [[ $oks -gt 0 ]]; then']]],
];
function assertWired(r) {
    noTimeout(r);
    assert.notEqual(r.status, 0, r.stdout + r.stderr);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const fl = r.stdout.split('\n').filter((l) => l.startsWith('FAIL '));
    assert.equal(fl.length, 1, fl.join('\n'));
    assert.ok(fl[0].startsWith('FAIL ' + ROW[32]), fl[0]);
    assert.equal(okLines(r.stdout).length, C - 1);
    assert.match(r.stdout, /^self-test: 1 check\(s\) FAILED$/m);
    assert.doesNotMatch(r.stdout, /^self-test: \d+ check\(s\) ok$/m);
}

// launched together by the FIRST test that needs one (so a --test-name-pattern run that selects none spawns none)
let KILLS = null; let WIRES = null;
function kills() {
    if (!KILLS) {
        KILLS = MUTANTS.map(([name, , , edits]) => { const p = launch(name, edits); p.catch(() => {}); return p; });
        WIRES = EW.map(([name, edits]) => { const p = launch(name, edits); p.catch(() => {}); return p; });
    }
    return KILLS;
}
function wires() { kills(); return WIRES; }

MUTANTS.forEach(([name, rows, desc, , why], i) => {
    test(`ic-diff --self-test MUST FAIL on mutant ${name} (${desc}) at row(s) ${rows.join(',')}`, { skip }, async (t) => {
        const fl = assertKilled(name, await kills()[i], rows, why);
        if (why) for (const l of fl) t.diagnostic(`reason ${name}: ${l}`);
    });
    test(`ic-diff mutant ${name}: revert check (the unmutated copy fails the same kill assertion)`, { skip }, () => {
        const b = base();
        assert.throws(() => assertKilled(name, b, rows), assert.AssertionError, `mutant ${name}: the kill assertion passes with no mutation`);
    });
});

test('ic-diff --self-test exit wiring: one flipped canned expectation -> exit 1, exactly 1 FAIL (row 32), 119 ok, the FAILED summary', { skip }, async () => {
    assertWired(await wires()[0]);
});
test('ic-diff --self-test exit wiring: revert checks (unmutated copy, rc dropped, summary ignoring fails) each fail the assertion', { skip }, async () => {
    const b = base();
    assert.throws(() => assertWired(b), assert.AssertionError);
    for (const i of [1, 2]) {
        const r = await wires()[i];
        noTimeout(r);
        assert.equal(r.status, 0, `${EW[i][0]}: the wiring mutant must exit 0 (else it does not test the wiring)\n${r.stdout}`);
        assert.throws(() => assertWired(r), assert.AssertionError, EW[i][0]);
    }
});

// --- -h (TASK 5 / 6): exit 2, the usage text on stdout (nothing on stderr), --help the same ---
const HELP_LINES = [
    'ic-diff.sh -- the INLINE-CACHE states of NAMED functions, DRIVER_BEFORE vs DRIVER_AFTER, on one node binary:',
    '  ic-diff.sh [opts] --fn LIST DRIVER_BEFORE DRIVER_AFTER     driver mode: two drivers, one verdict',
    '  ic-diff.sh --self-test                                       canned checks, a fake node (no real node)',
    '  -h, --help         this text (exit 2)',
    '                     "self-test: <n> check(s) FAILED" (exit 1)',
    // b37 Q-H1 (maintainer ruling "Say 'at the latest'"): the shared MD-46 refusal sentence, as wrapped in ic-diff's -h
    '                     file flags. Refused, exit 2 at the latest after one --v8-options read and before any measured',
    '                     run: every node option (--run, --test, --watch, --check, --inspect, --cpu-prof, --snapshot-blob,',
    'Spawns, every one under `env -u NODE_OPTIONS -u NODE_COMPILE_CACHE`: one --version, two --v8-options (the',
    '  --v8-flags allowlist read, then the hashed probe), then 2 x runs trace runs (runs 3: 9 spawns); a failing probe',
    '  <node> --v8-options`, `ic-diff: <node> --v8-options printed nothing`, `ic-diff: <node> --v8-options lists no V8',
    '  flag`, `ic-diff: cannot hash the <node> --v8-options output`.',
    '  --v8-flags allowlist: it exits 2 after the --version and the first --v8-options spawn, still before any disk write.',
    '  With --out: no mktemp; DIR holds report.txt and raw/<side>/run.<k>.{log,out} (4 x runs + 1 files; 13 for runs 3).',
    // b70 G-SIG-1: the signal sentence moved to its own Signals: paragraph (lib/prologue.sh shared trap)
    '  `mktemp -d "${TMPDIR:-/tmp}/ic-diff.XXXXXX"` after the three probes, removed on every exit.',
    'Signals: SIGINT / SIGTERM / SIGHUP during a trace run SIGKILLs that run at once (its output is never read), then',
    '  "ic-diff: interrupted (SIG<NAME>)" + VERDICT NO-VERDICT on stderr (and as the last two lines of DIR/report.txt',
    '  S fn<TAB>kind<TAB>base:line:col<TAB>key<TAB>final<TAB>mod<TAB>slow',
    'Verdict, over every fn (NO-VERDICT > DIFF > SAME): exit 0 SAME, 1 DIFF, 2 NO-VERDICT.',
    'Any unexpected failure (a command that fails outside the checks above) exits 2 NO-VERDICT, never 1.',
];
// every X reason and every NO-VERDICT reason the plan names (A2, A5 D-c, A9 coder extras), as -h words them
const HELP_HAS = [
    'unresolved pc (no code-creation holds it: compile cache or user snapshot code?)',
    'IC pc in optimized code (Maglev / Turbofan, kind <12|13>)', 'IC pc in moved code the log had not announced (code-move from an unknown start)', 'code-move from an unknown start inside code the log has named', 'code-move does not parse',
    'IC line not 11 fields', 'IC line does not parse', 'IC state outside X01P^HNDG', 'code-creation does not parse',
    'code kind outside the allowlist: <type,kind>', 'unknown IC kind <$1>', 'unknown event <$1>',
    'driver exited <rc> in run <k>', 'no IC log (no isolate-0x*-*-run.log written) in run <k>',
    'another isolate or process logged (<n> isolate-0x*-*-run.log files) in run <k>',
    'the log holds <n> v8-version line(s), want 1 in run <k>', 'a NUL byte in the log in run <k>',
    'the log has no final newline in run <k>', 'cannot read the log (awk exited <rc>) in run <k>',
    'unreadable IC log in run <k>: <X why>', 'null control: run <k> differs from run 1',
    "no IC site of '<fn>' in run 1", "every IC site of '<fn>' is X (no feedback) in run 1",
    '`v8-opts sha256/8 <x>`', 'env -u NODE_OPTIONS <node> --v8-options | shasum -a 256',
    '--no-node-snapshot --logfile=<abs run dir>/run.log ./<driver file name>',
    'Tier: on a user driver the verdict is STATISTICAL', '--self-test is DETERMINISTIC',
    'Not detected: two sites of fn that swap states', 'a name with a slash is a path, never looked up on PATH',
    '--out: cannot create DIR/raw/before and DIR/raw/after (<first existing ancestor> is',
    'node binary: a newline is not allowed in the resolved path',
    // b64 G4 TASK 7 (PLAN-b64-g4 R26 / R6)
    'node binary: an = is not allowed in the resolved path', '*stress-concurrent-inlining*',
    // icsd-names: the X reasons of C1 / C3 / C5 / C6, word for word, and the flag C8 adds
    'script-source does not parse', 'two script-source rows for one script id', 'code-source-info does not parse',
    'code-source-info does not follow its code-creation', 'no script-source row for the script of a code-source-info row',
    'no code-source-info row for a code-creation of a target', "the script text of a code-creation is not its script's url",
    'no code-source-info row in the log', '--log-source-code',
];
// the two capped runs, made OUTSIDE any assert.throws (a by-name timeout must not read as a kill)
function helpRuns(script) {
    return [capSync('bash', [script, '-h'], { encoding: 'utf8', env: ENV }, 60000, `ic-diff -h (${basename(script)})`),
        capSync('bash', [script, '--help'], { encoding: 'utf8', env: ENV }, 60000, `ic-diff --help (${basename(script)})`)];
}
function assertHelp([h, hh]) {
    assert.equal(h.status, 2, h.stdout + h.stderr);
    assert.equal(hh.status, 2, hh.stdout + hh.stderr);
    assert.equal(h.stderr, '');
    assert.equal(hh.stdout, h.stdout);
    const lines = h.stdout.split('\n');
    assert.equal(lines[0], HELP_LINES[0]);
    for (const l of HELP_LINES) assert.ok(lines.includes(l), `-h lacks the line "${l}"`);
    for (const s of HELP_HAS) assert.ok(h.stdout.includes(s), `-h lacks "${s}"`);
    assert.doesNotMatch(h.stdout, /^VERDICT /m);
}
test('ic-diff -h / --help: exit 2, the usage on stdout (stderr empty), key lines, every X and NO-VERDICT reason', { skip }, () => {
    assertHelp(helpRuns(SCRIPT));
});
test('ic-diff -h: revert checks (usage exiting 0, usage on stderr) fail the row', { skip }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'icd-h-'));
    try {
        // b70 G-SIG-1 (A3): 'usage; DIED=1; exit 0' is EQUIVALENT (DIED keeps the trap silent and it exits 2), so the
        // b56 h-exit0 mutant is replaced by h-nodied: DIED=1 dropped -> the trap prints "unexpected error (exit 2)"
        for (const [n, to] of [['h-nodied', 'usage; exit 2 ;;'], ['h-stderr', 'usage >&2; DIED=1; exit 2 ;;']]) {
            const p = variant(dir, n, [['usage; DIED=1; exit 2 ;;', to]]);   // outside throws: a bad anchor is a row error, never a kill
            const hr = helpRuns(p);
            if (n === 'h-nodied') for (const r of hr) assert.equal(r.stderr, 'ic-diff: unexpected error (exit 2)\nVERDICT NO-VERDICT\n', `${n}: ${r.stderr}`);
            assert.throws(() => assertHelp(hr), (e) => { t.diagnostic(`teeth ${n}: ${e.message.split('\n')[0]}`); return e instanceof assert.AssertionError; }, n);
        }
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

// --- Q-I1 (b56) + Q-B66-IC24 (b66): the -h known limit, one line, exact (a ruling: DOCUMENT, no allowlist change);
// node 24 measured in CI run 42850759205 (v24.22.2: the same Builtin,2 NO-VERDICT as v22.23.4)
const KNOWN_LIMIT_22_24 = 'Known limit: on node 22 and 24 this tool ends NO-VERDICT (the code-kind numbering table is V8 14.x only), by design until a node 22 / 24 numbering is adopted; a NO-VERDICT, never a wrong verdict.';
test('ic-diff -h: the node 22 and 24 known limit, one whole line, exactly once (Q-B66-IC24)', { skip }, () => {
    const [h] = helpRuns(SCRIPT);
    assert.equal(h.status, 2, h.stdout + h.stderr);
    assert.equal(h.stdout.split('\n').filter((l) => l === KNOWN_LIMIT_22_24).length, 1, h.stdout);
    assert.equal(h.stdout.split('on node 22 and 24').length - 1, 1, h.stdout);
    assert.equal(h.stdout.split('on node 22').length - 1, 1, h.stdout);   // an old-text or duplicated line fails
});
// b96 U6 (PLAN-GA TASK 7): V8 15.6 shares the 14.x code-kind numbering (README and llms already say it); one whole line
const V8_156_LINE = 'V8 15.6 (node 27 alpha) uses the same V8 14.x numbering (CODE_KIND_LIST identical at 14.6.202.34 and 15.6.75.25, read from source), so the tool gives verdicts there.';
test('ic-diff -h: the V8 15.6 numbering line, one whole line, exactly once', { skip }, () => {
    const [h] = helpRuns(SCRIPT);
    assert.equal(h.status, 2, h.stdout + h.stderr);
    assert.equal(h.stdout.split('\n').filter((l) => l === V8_156_LINE).length, 1, h.stdout);
    assert.equal(h.stdout.split('V8 15.6').length - 1, 1, h.stdout);   // a duplicated or reworded second line fails
});

// --- A4 (+ A7 K1 / K2) on this file's OWN fake node and mktemp shim (independent of the self-test's fake). The fake
// node logs its argv per spawn, exits 7 when NODE_OPTIONS or NODE_COMPILE_CACHE reaches it (every run below sets
// both), answers --version / --v8-options (a synopsis + one name / type entry verbatim from
// test/fixtures/v8flags/v8-options.v26.8.2.txt, lazy-feedback-allocation, so the allowlist read finds a V8 flag; the
// rows below pass no --v8-flags), else is a trace run: exit 9 unless its last argument is an existing file
// whose name does not start with '-' as node would read it, copy ./ic.log to isolate-0x1000-<pid>-<basename of
// --logfile> beside the --logfile path, ./term -> SIGTERM to its parent (the script), exit ./rc or 0. Canned log:
// node v26.8.2 lines (recheck2 mono capture, path shortened), get's LoadIC site final 1 (mono) or 1 then P (poly).
// the capped A4 run's name: a revert check runs fn(p) INSIDE assert.throws (each fn interleaves runs and asserts), so its
// predicate rethrows this run's by-name timeout / spawn error instead of counting it as a kill (capSync's two messages)
const A4_RUN = 'ic-diff A4 run';
function capErr(e) { return e instanceof Error && (e.message.startsWith(`${A4_RUN} timed out after `) || e.message.startsWith(`${A4_RUN} spawn error `)); }
// icsd-names (C3 / C5 / C6): the source rows V8 writes. After each 9-field JS / Eval / Script code-creation row: its
// script-source row (first sight of the url) and its code-source-info row. A row that needs a MISSING source row is written
// raw, never through this.
function src(text) {
    const ids = new Map();
    return text.split('\n').flatMap((l) => {
        const f = l.split(',');
        if (f.length !== 9 || f[0] !== 'code-creation' || !['JS', 'Eval', 'Script'].includes(f[1])) return [l];
        const bare = f[6].replace(/:\d+:\d+$/, '');
        const url = bare.slice(bare.lastIndexOf(' ') + 1);
        const out = [l];
        if (!ids.has(url)) { ids.set(url, 101 + ids.size); out.push(`script-source,${ids.get(url)},${url},x`); }
        out.push(`code-source-info,${f[4]},${ids.get(url)},0,9,C0O0,,`);
        return out;
    }).join('\n');
}
const V8V = 'v8-version,14,6,202,34,-node.28,0';
const CC_GET = 'code-creation,JS,10,98536,0x3bcd762b6930,5,get file:///w/drv.js:2:13,0x29a78805a970,~';
const L01 = 'LoadIC,0x3bcd762b6930,98551,3,12,0,1,0x29a78805c239,x,,';
const L1P = 'LoadIC,0x3bcd762b6932,98560,3,12,1,P,0x29a78805c261,x,,';
const MONO = src([V8V, CC_GET, L01, ''].join('\n'));
const POLY = src([V8V, CC_GET, L01, L1P, ''].join('\n'));
// Q-I1 (b56, audit 2026-11-04 I1): node 22's V8 12.4 code-kind numbering (a real line shape, kinds one lower than 14.x). The
// C7 / C9 allowlist is NOT widened: each such log stays X, the allowlist's own text.
const V8V12 = 'v8-version,12,4,254,21,-node.33,0';
// CC_GET is in it so that C6 adds no second X: the Builtin,2 row at line 2 stays the first and only one
const N22_BUILTIN = src([V8V12, 'code-creation,Builtin,2,98500,0x3bcd76100000,8,ArrayPush', CC_GET, ''].join('\n'));
const N22_JS9 = src([V8V12, 'code-creation,JS,9,98536,0x3bcd762b6930,5,get file:///w/drv.js:2:13,0x29a78805a970,~', ''].join('\n'));
const TB = '\t';
// a KeyedStoreIC site of get, final 1, with no mod (ks0) or mod .GROW (ksg): the mod field reaches the V record
const KS0 = 'KeyedStoreIC,0x3bcd762b6930,98551,3,12,0,1,0x29a78805c239,0,,';
const KSG = 'KeyedStoreIC,0x3bcd762b6930,98551,3,12,0,1,0x29a78805c239,0,.GROW,';

function rig() {
    const d = mkdtempSync(join(tmpdir(), 'icd-a4-'));
    const fk = join(d, 'fk'); const mk = join(d, 'mk'); const dr = join(d, 'dr');
    for (const x of [fk, mk, dr, join(d, 'tmp'), join(d, 'cwd'), join(d, 'cc')]) mkdirSync(x);
    const bash = process.env.BASH && process.env.BASH.startsWith('/') ? process.env.BASH : '/bin/bash';
    writeFileSync(join(fk, 'node'), [`#!${bash}`, 'd=$(dirname "$0")', 'printf "%s\\n" "$*" >>"$d/log"',
        'if [ -n "${NODE_OPTIONS+x}" ] || [ -n "${NODE_COMPILE_CACHE+x}" ]; then echo "env leaked"; exit 7; fi',
        'case "$1" in --version) echo v26.8.2; exit 0 ;; --v8-options) if [ -f "$d/opts_rc" ]; then exit "$(cat "$d/opts_rc")"; fi; printf "Synopsis:\\n  a4 fake\\n  --lazy-feedback-allocation (Allocate feedback vectors lazily)\\n        type: bool  default: --lazy-feedback-allocation\\n"; exit 0 ;; esac',
        'lf=""; for a; do case "$a" in --logfile=*) lf="${a#--logfile=}" ;; esac; done; last="${!#}"',
        'case "$last" in -*) echo "bad option: $last" >&2; exit 9 ;; esac',
        '[ -f "$last" ] || { echo "no driver: $last" >&2; exit 9; }',
        'if [ -n "$lf" ] && [ -f ./ic.log ]; then cp ./ic.log "$(dirname "$lf")/isolate-0x1000-$$-$(basename "$lf")"; fi',
        'if [ -f ./term ]; then kill -TERM "$PPID"; fi',
        'if [ -f ./rc ]; then exit "$(cat ./rc)"; fi', 'exit 0', ''].join('\n'));
    chmodSync(join(fk, 'node'), 0o755);
    const real = spawnSync('bash', ['-c', 'command -v mktemp'], { encoding: 'utf8', env: ENV }).stdout.trim();
    assert.ok(real.startsWith('/'), `mktemp not found: "${real}"`);
    writeFileSync(join(mk, 'mktemp'), [`#!${bash}`, `printf '%s\\n' "$*" >>'${join(d, 'mk.log')}'`, `exec '${real}' "$@"`, ''].join('\n'));
    chmodSync(join(mk, 'mktemp'), 0o755);
    const drv = (name, file, log, extra = {}) => {
        mkdirSync(join(dr, name));
        writeFileSync(join(dr, name, file), '');
        writeFileSync(join(dr, name, 'ic.log'), log);
        for (const [k, v] of Object.entries(extra)) writeFileSync(join(dr, name, k), v);
        return join(dr, name, file);
    };
    const D = {
        mono: drv('mono', 'driver.js', MONO), poly: drv('poly', 'driver.js', POLY),
        rc3: drv('rc3', 'driver.js', MONO, { rc: '3\n' }), term: drv('term', 'driver.js', MONO, { term: '' }),
        dashb: drv('dashb', '-x.js', MONO), dasha: drv('dasha', '-y.js', MONO),
        ks0: drv('ks0', 'driver.js', src([V8V, CC_GET, KS0, ''].join('\n'))), ksg: drv('ksg', 'driver.js', src([V8V, CC_GET, KSG, ''].join('\n'))),
        n22b: drv('n22b', 'driver.js', N22_BUILTIN), n22j: drv('n22j', 'driver.js', N22_JS9),
    };
    // one run of SCRIPT with NODE_OPTIONS + NODE_COMPILE_CACHE set, PATH = shim first, TMPDIR = d/tmp, cwd = d/cwd;
    // NODE = the --node value (default: the fake's absolute path)
    const run = (script, args, node = join(fk, 'node')) => {
        writeFileSync(join(fk, 'log'), ''); writeFileSync(join(d, 'mk.log'), '');
        const r = capSync('bash', [script, '--node', node, ...args], {
            encoding: 'utf8', cwd: join(d, 'cwd'),
            env: { ...ENV, PATH: mk + ':' + process.env.PATH, TMPDIR: join(d, 'tmp'), NODE_OPTIONS: '--st-probe', NODE_COMPILE_CACHE: join(d, 'cc') },
        }, 120000, A4_RUN);
        const lines = (f) => readFileSync(f, 'utf8').split('\n').filter(Boolean);
        return { status: r.status, out: r.stdout + r.stderr, stdout: r.stdout, stderr: r.stderr, argv: lines(join(fk, 'log')), mk: lines(join(d, 'mk.log')) };
    };
    // every entry (recursive) under TMPDIR, cwd and the driver dirs
    const ents = () => {
        const acc = [];
        const walk = (p) => { for (const e of readdirSync(p, { withFileTypes: true })) { const q = join(p, e.name); acc.push(relative(d, q)); if (e.isDirectory()) walk(q); } };
        for (const p of [join(d, 'tmp'), join(d, 'cwd'), dr]) walk(p);
        return acc.sort();
    };
    return { d, D, fk, run, ents, tmp: join(d, 'tmp'), done: () => rmSync(d, { recursive: true, force: true }) };
}
function verdicts(out) { return out.split('\n').filter((l) => l.startsWith('VERDICT ')); }
// Q-I1: a node-22-numbered log: exit 2, NO-VERDICT on the run's first X, the allowlist named exactly. The widening the audit
// warned of (read JS,11 as baseline) is the teeth: Builtin,2 or JS,9 admitted -> the row goes red.
function node22Row(script) {
    const g = rig();
    try {
        for (const [dv, kind] of [[g.D.n22b, 'Builtin,2'], [g.D.n22j, 'JS,9']]) {
            const r = g.run(script, ['--fn', 'get', dv, dv]);
            assert.equal(r.status, 2, r.out);
            assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT'], r.out);
            const why = `unreadable IC log in run 1: code kind outside the allowlist: ${kind} at log line 2`;
            assert.deepEqual(r.stdout.split('\n').filter((l) => l.startsWith('  get: ')), [`  get: NO-VERDICT -- before: ${why}`, `  get: NO-VERDICT -- after: ${why}`], r.out);
        }
    } finally { g.done(); }
}

// A4 / K1 spawns + mktemp: R=3 SAME -> 9 spawns (--version, --v8-options = the allowlist read, --v8-options = the
// hashed probe, 6 trace runs), mktemp -d exactly once
function a4Spawns(script) {
    const g = rig();
    try {
        let r = g.run(script, ['--fn', 'get', g.D.mono, g.D.mono]);
        assert.equal(r.status, 0, r.out);
        assert.deepEqual(verdicts(r.out), ['VERDICT SAME'], r.out);
        assert.equal(r.argv.length, 9, r.argv.join('\n'));
        assert.equal(r.argv[0], '--version'); assert.equal(r.argv[1], '--v8-options'); assert.equal(r.argv[2], '--v8-options');
        for (const a of r.argv.slice(3)) {
            assert.equal(a.split(' ').filter((w) => w === '--no-node-snapshot').length, 1, a);
            assert.match(a, /(^| )--log-ic --log-source-code --no-concurrent-recompilation( |$)/);   // C8
            assert.match(a, / \.\/driver\.js$/);
        }
        assert.deepEqual(r.mk, [`-d ${g.tmp}/ic-diff.XXXXXX`]);
        r = g.run(script, ['--runs', '2', '--fn', 'get', g.D.mono, g.D.poly]);
        assert.equal(r.status, 1, r.out);
        assert.equal(r.argv.length, 7, r.argv.join('\n'));
        assert.equal(r.mk.length, 1);
        assert.ok(r.out.split('\n').includes(`  before=0 after=1  get${TB}LoadIC${TB}x${TB}P`), r.out);
        r = g.run(script, ['--runs', '20', '--fn', 'get', g.D.mono, g.D.mono]);
        assert.equal(r.status, 0, r.out);
        assert.equal(r.argv.length, 43);
        assert.equal(r.mk.length, 1);
        assert.deepEqual(readdirSync(g.tmp), []);
    } finally { g.done(); }
}
// A4 --out: 0 mktemp, exactly 13 files: report.txt + raw/{before,after}/run.{1,2,3}.{log,out}; no isolate file
function a4Out(script) {
    const g = rig();
    try {
        const o = join(g.d, 'o');
        const r = g.run(script, ['--out', o, '--fn', 'get', g.D.mono, g.D.poly]);
        assert.equal(r.status, 1, r.out);
        assert.equal(r.argv.length, 9);
        assert.equal(r.mk.length, 0, r.mk.join('\n'));
        const files = [];
        const walk = (p) => { for (const e of readdirSync(p, { withFileTypes: true })) { const q = join(p, e.name); if (e.isDirectory()) walk(q); else files.push(relative(o, q)); } };
        walk(o);
        const want = ['report.txt'];
        for (const s of ['after', 'before']) for (const k of [1, 2, 3]) for (const x of ['log', 'out']) want.push(`raw/${s}/run.${k}.${x}`);
        assert.deepEqual(files.sort(), want.sort());
        assert.equal(files.length, 13);
        assert.ok(readFileSync(join(o, 'report.txt'), 'utf8').split('\n').includes('VERDICT DIFF'));
        assert.equal(readFileSync(join(o, 'raw', 'after', 'run.2.log'), 'utf8'), POLY);
        assert.deepEqual(readdirSync(g.tmp), []);
    } finally { g.done(); }
}
// A4 retention: 3 cycles of SAME / DIFF / NO-VERDICT + 1 SIGTERM mid-run (in run 1) -> 1 mktemp each, 0 new entries
// in TMPDIR, cwd and the driver dirs
function a4Retention(script) {
    const g = rig();
    try {
        const b0 = g.ents();
        for (let i = 0; i < 3; i++) {
            for (const [a, b, rc, v] of [[g.D.mono, g.D.mono, 0, 'SAME'], [g.D.mono, g.D.poly, 1, 'DIFF'], [g.D.rc3, g.D.mono, 2, 'NO-VERDICT']]) {
                const r = g.run(script, ['--fn', 'get', a, b]);
                assert.equal(r.status, rc, r.out);
                assert.deepEqual(verdicts(r.out), [`VERDICT ${v}`], r.out);
                assert.equal(r.argv.length, 9);
                assert.equal(r.mk.length, 1);
                assert.deepEqual(g.ents(), b0, `cycle ${i + 1} ${v}`);
            }
        }
        const r = g.run(script, ['--fn', 'get', g.D.term, g.D.mono]);
        assert.equal(r.status, 2, r.out);
        assert.ok(r.out.split('\n').includes('ic-diff: interrupted (SIGTERM)'), r.out);   // b70 G-SIG-1: the signal is named
        assert.equal(r.mk.length, 1);
        assert.equal(r.argv.length, 4, r.argv.join('\n'));
        assert.deepEqual(g.ents(), b0, 'after the SIGTERM');
    } finally { g.done(); }
}
// shipped hardening (A10): the driver argv is ./<name>, so a driver named -x.js runs as a file (B2 real-node check:
// b/-x.js vs a/-y.js -> DIFF); here -x.js vs -y.js -> SAME, every trace argv ends in ./-x.js or ./-y.js
function argvDash(script) {
    const g = rig();
    try {
        const r = g.run(script, ['--fn', 'get', g.D.dashb, g.D.dasha]);
        assert.equal(r.status, 0, r.out);
        assert.deepEqual(verdicts(r.out), ['VERDICT SAME'], r.out);
        assert.equal(r.argv.length, 9);
        assert.deepEqual(r.argv.slice(3).map((a) => a.slice(a.lastIndexOf(' ') + 1)), ['./-x.js', './-y.js', './-x.js', './-y.js', './-x.js', './-y.js']);
    } finally { g.done(); }
}

// verdict fold over fns (plan A3 / -h "NO-VERDICT > DIFF > SAME"): get DIFF + nosuch NO-VERDICT -> NO-VERDICT, exit 2,
// in both --fn orders, and every fn reported: get's DIFF line once, nosuch's NO-VERDICT once per side (review r1)
function foldNV(script) {
    const g = rig();
    try {
        for (const fl of ['get,nosuch', 'nosuch,get']) {
            const r = g.run(script, ['--fn', fl, g.D.mono, g.D.poly]);
            assert.equal(r.status, 2, r.out);
            assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT'], r.out);
            const L = r.out.split('\n');
            assert.equal(L.filter((l) => l.startsWith('  get: DIFF -- ')).length, 1, r.out);
            // nosuch is NO-VERDICT on BOTH sides: one line per side (self-test row 50, -h `<before|after>: <reason>`)
            assert.deepEqual(L.filter((l) => l.startsWith('  nosuch: NO-VERDICT -- ')).map((l) => l.slice('  nosuch: NO-VERDICT -- '.length).split(':')[0]), ['before', 'after'], r.out);
        }
    } finally { g.done(); }
}
// the mod field is part of V (MD-26: final[ mod]): 1 vs 1 .GROW at one KeyedStoreIC site -> DIFF (review r1)
function modRow(script) {
    const g = rig();
    try {
        const r = g.run(script, ['--fn', 'get', g.D.ks0, g.D.ksg]);
        assert.equal(r.status, 1, r.out);
        assert.deepEqual(verdicts(r.out), ['VERDICT DIFF'], r.out);
        const L = r.out.split('\n');
        assert.ok(L.includes('  before=1 after=0  get' + TB + 'KeyedStoreIC' + TB + '[]' + TB + '1'), r.out);
        assert.ok(L.includes('  before=0 after=1  get' + TB + 'KeyedStoreIC' + TB + '[]' + TB + '1 .GROW'), r.out);
    } finally { g.done(); }
}
// --node <relative> (b35 G4 B1 review NIT 2): the allowlist read runs the RESOLVED absolute path, so its die names it.
// Every --v8-options call of the fake exits 1 (fk/opts_rc; the exact argv assert pins the single read) under
// --node ../fk/node from cwd d/cwd -> exit 2, stdout empty, stderr = the die line + VERDICT NO-VERDICT, 2 spawns
// (--version, --v8-options), 0 mktemp; the die path is absolute, exists, is the fake (realpath), and the relative
// ../fk/node appears nowhere
function relNodeDie(script) {
    const g = rig();
    try {
        writeFileSync(join(g.fk, 'opts_rc'), '1\n');
        const r = g.run(script, ['--fn', 'get', g.D.mono, g.D.mono], '../fk/node');
        assert.equal(r.status, 2, r.out);
        assert.equal(r.stdout, '', r.out);
        const L = r.stderr.split('\n').filter(Boolean);
        assert.equal(L.length, 2, r.out);
        const m = /^ic-diff: cannot run (.+) --v8-options$/.exec(L[0]);
        assert.ok(m, r.out);
        assert.ok(m[1].startsWith('/'), `the die names a relative path: ${m[1]}`);
        assert.ok(existsSync(m[1]), r.out);
        assert.equal(realpathSync(m[1]), realpathSync(join(g.fk, 'node')), r.out);
        assert.equal(L[1], 'VERDICT NO-VERDICT', r.out);
        assert.ok(!r.out.includes('../fk/node'), r.out);
        assert.deepEqual(r.argv, ['--version', '--v8-options']);
        assert.equal(r.mk.length, 0, r.mk.join('\n'));
    } finally { g.done(); }
}

// --- b123 Q-B123-H (a) (.handoff/b123/Q-B123.md, maintainer ruling 2026-11-27): IC state H = HOMOMORPHIC (V8 15.6.75.50
// src/ic/ic.cc TransitionMarkFromState; src/common/globals.h InlineCacheState) is a state of its own, compared verbatim,
// never folded into N. ORACLE: the ruling + the b123 u0 probe (get's same-handler LoadIC: node 27 0->1 1->P P->P P->P P->H,
// node 22 / 24 / 26 ... P->N), never what the script printed. Canned logs through this file's OWN fake node (no V8 spawn):
// poly (final P) vs the node 27 shape (final H) -> DIFF P / H; the node <= 26 shape (final N) vs the node 27 shape -> DIFF
// N / H (a fold into N would read SAME); node 27 vs node 27 -> SAME.
const LPP = 'LoadIC,0x3bcd762b6932,98570,3,12,P,P,0x29a78805c289,x,,';
const H_N26 = src([V8V, CC_GET, L01, L1P, LPP, LPP.replace(',P,P,', ',P,N,'), ''].join('\n'));
const H_N27 = src([V8V, CC_GET, L01, L1P, LPP, LPP.replace(',P,P,', ',P,H,'), ''].join('\n'));
assert.ok(H_N26.includes(',P,N,') && H_N27.includes(',P,H,'), 'Q-B123-H fixtures: the state edit changed nothing');
function hDrv(g, name, log) {
    mkdirSync(join(g.d, 'dr', name)); writeFileSync(join(g.d, 'dr', name, 'driver.js'), ''); writeFileSync(join(g.d, 'dr', name, 'ic.log'), log);
    return join(g.d, 'dr', name, 'driver.js');
}
function hRow(script) {
    const g = rig();
    try {
        const n26 = hDrv(g, 'h-n26', H_N26), n27 = hDrv(g, 'h-n27', H_N27);
        for (const [b, fb] of [[g.D.poly, 'P'], [n26, 'N']]) {
            const r = g.run(script, ['--fn', 'get', b, n27]);
            assert.equal(r.status, 1, r.out);
            assert.deepEqual(verdicts(r.out), ['VERDICT DIFF'], r.out);
            const L = r.out.split('\n');
            assert.ok(L.includes(`  before=1 after=0  get${TB}LoadIC${TB}x${TB}${fb}`), r.out);
            assert.ok(L.includes(`  before=0 after=1  get${TB}LoadIC${TB}x${TB}H`), r.out);
        }
        const r = g.run(script, ['--fn', 'get', n27, n27]);
        assert.equal(r.status, 0, r.out);
        assert.deepEqual(verdicts(r.out), ['VERDICT SAME'], r.out);
    } finally { g.done(); }
}

// C8: a user --v8-flags with (no-)log-source-code stays refused before any run (regression pin: v1.6.0 refuses *log* too)
test('ic-diff --v8-flags --no-log-source-code / --log_source_code: exit 2, 0 spawns, 0 mktemp', { skip }, () => {
    const g = rig();
    try {
        for (const f of ['--no-log-source-code', '--log_source_code']) {
            const r = g.run(SCRIPT, ['--v8-flags', f, '--fn', 'get', g.D.mono, g.D.mono]);
            assert.equal(r.status, 2, r.out);
            assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT'], r.out);
            assert.deepEqual(r.argv, [], r.out);
            assert.deepEqual(r.mk, [], r.out);
        }
    } finally { g.done(); }
});

const A4 = [
    ['A4 / K1: R=3 -> 9 spawns (the 3 probes first, --no-node-snapshot once per trace argv), mktemp -d once; R=2 -> 7; R=20 -> 43', a4Spawns,
        // teeth: a --version probe per trace run (B2 M21); the env strip dropped from the trace spawns (fake exits 7);
        // --no-node-snapshot dropped (M12); the mktemp moved into run_side (one per run)
        [['M21', [['  if [[ -n "$OUT" ]]; then out="$rd/run.$4.out"; fi\n', '  if [[ -n "$OUT" ]]; then out="$rd/run.$4.out"; fi\n  "${PROBE_ENV[@]}" "$NODE_RES" --version >/dev/null 2>&1\n']]],
         ['trace-env', [['exec "${PROBE_ENV[@]}" "$NODE_RES" ${V8_EXTRA', 'exec "$NODE_RES" ${V8_EXTRA'], [ENV_TOP, '']]],
         ['M12', [['TRACE_FLAGS=(--log-ic --log-source-code --no-concurrent-recompilation --no-node-snapshot)', 'TRACE_FLAGS=(--log-ic --log-source-code --no-concurrent-recompilation)']]],
         ['no-source-code', [['TRACE_FLAGS=(--log-ic --log-source-code ', 'TRACE_FLAGS=(--log-ic ']]],
         ['mktemp-per-run', [['  local -a LF\n', '  local -a LF\n  if [[ -z "$OUT" ]]; then rmdir "$(mktemp -d "${TMPDIR:-/tmp}/ic-diff.XXXXXX")"; fi\n']]]]],
    ['A4 --out: 0 mktemp, exactly 13 files (report.txt + raw/<side>/run.<k>.{log,out}), report holds the verdict', a4Out,
        [['out-mktemp', [['if [[ -n "$OUT" ]]; then\n  if [[ $IC_MODE == report ]]; then mkdir -p -- "$OUT/raw/one"', 'if [[ -n "$OUT" ]]; then\n  rmdir "$(mktemp -d "${TMPDIR:-/tmp}/ic-diff.XXXXXX")"\n  if [[ $IC_MODE == report ]]; then mkdir -p -- "$OUT/raw/one"']]],
         ['M-nomv', [['mv -f "${LF[0]}" "$lf" ||', 'cp "${LF[0]}" "$lf" ||']]]]],
    ['A4 retention: 3 x (SAME / DIFF / NO-VERDICT) + 1 SIGTERM mid-run -> 1 mktemp each, 0 new entries in TMPDIR, cwd, driver dirs', a4Retention,
        // teeth (plan A4): red when the trap's rm is removed
        [['M-trap-rm', [['if [[ -n \\$IC_TMP ]]; then rm -rf \\"\\$IC_TMP\\"; fi; ', '']]],
         // b70 G-SIG-1: ic's own INT / TERM trap is folded into the shared one (lib/prologue.sh): no signal trap at all =
         // the prologue sig_arm call dropped + the post-mktemp re-arm replaced by a reset to the default
         ['no-int-term-trap', [['\nsig_arm\nREPORT=""', '\nREPORT=""'],
            ['  sig_arm; [[ -z $IC_SIG ]]', '  trap - INT TERM HUP; [[ -z $IC_SIG ]]']]]]],
    ['shipped ./$3: drivers named -x.js / -y.js run as files (every trace argv ends ./<name>), SAME', argvDash,
        [['M-dash', [['"--logfile=$rd/run.log" "./$3" )', '"--logfile=$rd/run.log" "$3" )']]]]],
    ['verdict fold: get DIFF + nosuch NO-VERDICT (both --fn orders) -> exit 2, VERDICT NO-VERDICT, one line per fn', foldNV,
        // teeth: worst() ranks DIFF over NO-VERDICT (X1); only the first fn is judged (X16)
        [['X1', [['  if [[ $1 == NO-VERDICT || $2 == NO-VERDICT ]]; then echo NO-VERDICT\n  elif [[ $1 == DIFF || $2 == DIFF ]]; then echo DIFF',
            '  if [[ $1 == DIFF || $2 == DIFF ]]; then echo DIFF\n  elif [[ $1 == NO-VERDICT || $2 == NO-VERDICT ]]; then echo NO-VERDICT']]],
         ['X16', [['for fn in "${TARGETS[@]}"; do diff_fn "$fn"; done', 'diff_fn "${TARGETS[0]}"']]]]],
    ['mod in V: KeyedStoreIC final 1 vs 1 .GROW -> exit 1 DIFF, the before=1 after=0 and before=0 after=1 lines', modRow,
        // teeth: v_ms drops the mod (X13); IC_AWK never keeps it (X13b)
        [['X13', [['"\\t" $5 ($6 != "" ? " " $6 : "") }', '"\\t" $5 }']]],
         ['X13b', [['MOD[k] = $10;', 'MOD[k] = "";']]]]],
    ['Q-I1 node 22 numbering: a Builtin,2 / JS,9 entry -> exit 2 NO-VERDICT, "code kind outside the allowlist: <kind>" (the C7 / C9 tables unwidened)', node22Row,
        // teeth: node 22's kinds admitted (the C7 / C9 widening the Q-I1 ruling forbids)
        [['M-c7-node22', [['split("Builtin,3 BytecodeHandler,0 RegExp,4", t, " ")', 'split("Builtin,2 Builtin,3 BytecodeHandler,0 RegExp,4", t, " ")']]],
         ['M-c9-node22', [['split("Eval,10 JS,10 JS,11 JS,12 JS,13 Script,10", t, " ")', 'split("JS,9 Eval,10 JS,10 JS,11 JS,12 JS,13 Script,10", t, " ")']]]]],
    ['--node <relative> + the allowlist --v8-options read exits 1 -> exit 2, the die names the ABSOLUTE resolved path, 2 spawns, 0 mktemp', relNodeDie,
        // teeth: the allowlist read runs the caller's --node value, not the resolved path (b35 G4 B1 review NIT 2)
        [['M-v8fl-bin', [['\nv8fl_check "$NODE_RES"\n', '\nv8fl_check "$NODE_BIN"\n']]]]],
    ['Q-B123-H homomorphic: P vs H and N vs H at get\'s site -> exit 1 DIFF (H verbatim, never N); H vs H -> SAME', hRow,
        // teeth: H dropped from the allowlist (the HEAD 388d7c0 refusal); H folded into N
        [['M-H-st', [['split("X 0 1 P ^ H N D G", t, " ")', 'split("X 0 1 P ^ N D G", t, " ")']]],
         ['M-H-fold', [['FIN[k] = $7; MOD[k] = $10;', 'FIN[k] = ($7 == "H" ? "N" : $7); MOD[k] = $10;']]]]],
];
for (const [label, fn, teeth] of A4) {
    test(`ic-diff ${label}`, { skip }, () => { fn(SCRIPT); });
    test(`ic-diff ${label}: revert checks (${teeth.map((x) => x[0]).join(', ')}) each fail the row`, { skip }, (t) => {
        const dir = mkdtempSync(join(tmpdir(), 'icd-t-'));
        try {
            for (const [n, edits] of teeth) {
                const p = variant(dir, n, edits);   // outside throws: a bad anchor is a row error, never a kill
                assert.throws(() => fn(p), (e) => { if (capErr(e)) throw e; t.diagnostic(`teeth ${n}: ${e.message.split('\n')[0]}`); return e instanceof assert.AssertionError; }, `teeth ${n}`);
            }
        } finally { rmSync(dir, { recursive: true, force: true }); }
    });
}

// ---- b73 F-A NOCASE (ic-fable-1): an inherited BASHOPTS=nocasematch must not fold letter case in the verdict ----
// ORACLE: audit/2026-11-11-final/opus/cross/CROSSCHECK.md "ic-fable-1" (keys `value` vs `Value` are a real DIFF) and fable
// REVIEW.md ic-fable-1 GATE. Two canned --log-ic logs that differ ONLY in the letter case of one IC key (x vs X): DIFF,
// exit 1, under bash >= 4.1 with BASHOPTS=nocasematch in the child env (bash 3.2 does not read BASHOPTS: no teeth there).
// bash >= 4.1: $LITEUTILS_BASH5, else the first of /opt/homebrew/Cellar/bash/*/bin/bash, /usr/local/Cellar/bash/*/bin/bash,
// /bin/bash, /usr/bin/bash with BASH_VERSINFO >= 4.1; none: a counted SKIP locally, FAIL under CI_STRICT on linux (the
// PSUB rule of test/audit-sig.test.mjs). OLD twin = `git show ef9cf7f:ic-diff.sh` (the parent of this fix): SAME, exit 0
// under the same env (red on old); unreachable: SKIP locally, FAIL under CI_STRICT. Control: BASHOPTS unset -> DIFF on both.
const NC_PKG = dirname(SCRIPT);
const NC_STRICT = process.env.CI === 'true';
const NC_OLD = 'ef9cf7f';
function ncFindBash41() {
    const cands = [];
    if (process.env.LITEUTILS_BASH5) cands.push(process.env.LITEUTILS_BASH5);
    for (const cel of ['/opt/homebrew/Cellar/bash', '/usr/local/Cellar/bash']) {
        if (existsSync(cel)) for (const v of readdirSync(cel).sort()) cands.push(join(cel, v, 'bin', 'bash'));
    }
    cands.push('/bin/bash', '/usr/bin/bash');
    for (const b of cands) {
        if (!existsSync(b)) continue;
        const r = capSync(b, ['-c', 'echo "${BASH_VERSINFO[0]} ${BASH_VERSINFO[1]}"'], { encoding: 'utf8', env: ENV }, 30000, `${b} BASH_VERSINFO`);
        const [ma, mi] = r.stdout.trim().split(' ').map(Number);
        if (r.status === 0 && (ma > 4 || (ma === 4 && mi >= 1))) return b;
        if (process.env.LITEUTILS_BASH5 === b) return null;   // an explicit choice that is not bash >= 4.1: no silent fallback
    }
    return null;
}
const NC_BASH = skip ? null : ncFindBash41();
const NC_SKIP = skip || (NC_BASH !== null ? false : (NC_STRICT && process.platform === 'linux') ? false
    : `no bash >= 4.1 found (LITEUTILS_BASH5=${process.env.LITEUTILS_BASH5 ?? 'unset'}, Cellar, /bin/bash, /usr/bin/bash)`);
const ncHave = skip ? 'skip' : (capSync('git', ['cat-file', '-e', `${NC_OLD}^{commit}`], { cwd: NC_PKG, env: ENV, encoding: 'utf8' }, 30000, 'git cat-file ic NOCASE').status === 0
    ? true : `commit ${NC_OLD} not available (shallow clone?)`);
const NC_OLDSKIP = NC_SKIP || (ncHave === true || NC_STRICT ? false : ncHave);
const L01_CASE = L01.replace(',x,,', ',X,,');
assert.notEqual(L01_CASE, L01, 'NOCASE fixture: the key edit changed nothing');
function ncRig() {
    const g = rig();
    const dv = (name, log) => { mkdirSync(join(g.d, 'dr', name)); writeFileSync(join(g.d, 'dr', name, 'driver.js'), ''); writeFileSync(join(g.d, 'dr', name, 'ic.log'), log); return join(g.d, 'dr', name, 'driver.js'); };
    g.lo = dv('nc-lower', MONO); g.up = dv('nc-upper', src([V8V, CC_GET, L01_CASE, ''].join('\n')));
    return g;
}
// one run of SCRIPT under NC_BASH, keys x (before) vs X (after); bashopts === null: BASHOPTS / SHELLOPTS absent from the env
function ncRun(g, script, bashopts) {
    const env = { ...ENV, TMPDIR: g.tmp };
    for (const k of ['BASHOPTS', 'SHELLOPTS', 'BASH_ENV', 'ENV', 'POSIXLY_CORRECT']) delete env[k];
    if (bashopts !== null) env.BASHOPTS = bashopts;
    const r = capSync(NC_BASH, [script, '--node', join(g.fk, 'node'), '--fn', 'get', g.lo, g.up], { encoding: 'utf8', cwd: join(g.d, 'cwd'), env }, 120000, `ic-diff NOCASE ${basename(script)} BASHOPTS=${bashopts}`);
    return { status: r.status, out: r.stdout + r.stderr };
}
let NC_OLD_PATH = null;
function ncOldRoot(dir) {
    const r = capSync('git', ['show', `${NC_OLD}:ic-diff.sh`], { cwd: NC_PKG, env: ENV, encoding: 'buffer', maxBuffer: 1 << 26 }, 30000, 'git show ic NOCASE old');
    assert.equal(r.status, 0, `git show ${NC_OLD}:ic-diff.sh failed (CI_STRICT: an unreachable pin is a failure)`);
    NC_OLD_PATH = join(dir, 'ic-diff.old.sh'); writeFileSync(NC_OLD_PATH, r.stdout); chmodSync(NC_OLD_PATH, 0o755);
    return NC_OLD_PATH;
}
const ncDiff = (r) => { assert.equal(r.status, 1, r.out); assert.deepEqual(verdicts(r.out), ['VERDICT DIFF'], r.out); assert.match(r.out, /^  get: DIFF -- /m, r.out);
    const L = r.out.split('\n'); assert.ok(L.includes('  before=1 after=0  get' + TB + 'LoadIC' + TB + 'x' + TB + '1'), r.out); assert.ok(L.includes('  before=0 after=1  get' + TB + 'LoadIC' + TB + 'X' + TB + '1'), r.out); };
test(`ic-diff NOCASE bash >= 4.1 is available (${NC_BASH ?? 'none'}): CI_STRICT on linux fails without one`, { skip: NC_SKIP }, () => {
    assert.ok(NC_BASH !== null, 'no bash >= 4.1: the NOCASE rows cannot run');
});
test('ic-diff NOCASE (ic-fable-1): BASHOPTS=nocasematch, IC keys x vs X -> exit 1, VERDICT DIFF (bash >= 4.1)', { skip: NC_SKIP }, () => {
    const g = ncRig();
    try { ncDiff(ncRun(g, SCRIPT, 'nocasematch')); } finally { g.done(); }
});
test('ic-diff NOCASE revert check: the live root minus `shopt -u nocasematch` reads SAME, exit 0 (the row has teeth)', { skip: NC_SKIP }, () => {
    const g = ncRig();
    try {
        const p = variant(g.d, 'nc-noshopt', [[/\nshopt -u nocasematch [^\n]*\n/.exec(readFileSync(SCRIPT, 'utf8'))?.[0] ?? 'NO-SHOPT-LINE', '\n']]);
        const r = ncRun(g, p, 'nocasematch');
        assert.equal(r.status, 0, r.out); assert.deepEqual(verdicts(r.out), ['VERDICT SAME'], r.out);
        assert.throws(() => ncDiff(r), assert.AssertionError);
    } finally { g.done(); }
});
test(`ic-diff NOCASE old twin: git show ${NC_OLD}:ic-diff.sh under BASHOPTS=nocasematch reads SAME, exit 0 (red on old)`, { skip: NC_OLDSKIP }, () => {
    const g = ncRig();
    try {
        const r = ncRun(g, ncOldRoot(g.d), 'nocasematch');
        assert.equal(r.status, 0, r.out); assert.deepEqual(verdicts(r.out), ['VERDICT SAME'], r.out);
        assert.throws(() => ncDiff(r), assert.AssertionError);
    } finally { g.done(); }
});
test(`ic-diff NOCASE control: BASHOPTS unset -> exit 1, VERDICT DIFF on the live root and on ${NC_OLD}`, { skip: NC_OLDSKIP }, () => {
    const g = ncRig();
    try { ncDiff(ncRun(g, SCRIPT, null)); ncDiff(ncRun(g, ncOldRoot(g.d), null)); } finally { g.done(); }
});

// ---- b123 Q-B123-H HEAD twin + parity. History pin 388d7c0 (the HEAD before b123; ic-diff.sh sha256/8 2dfe6507):
// skipped when unreachable, FAILS under CI_STRICT (CI=true). Red on old: the H site reads X 'IC state outside X01P^NDG'.
// Parity: on inputs WITHOUT state H the live root and 388d7c0 print byte-identical stdout / stderr / exit / spawn argv,
// the refusal text X01P^NDG -> X01P^HNDG excepted (cell q shows the rename is the ONLY change); the self-test ok labels
// of rows 1-83 are the old 83 labels, the same rename and row 14 excepted (icd-move: its cell 1 needs an IC line in the
// moved code now; both labels are pinned as literals).
const B123_OLD = '388d7c0';
const B123_OLD8 = '2dfe6507';
const b123Have = skip ? 'skip' : (capSync('git', ['cat-file', '-e', `${B123_OLD}^{commit}`], { cwd: NC_PKG, env: ENV, encoding: 'utf8' }, 30000, 'git cat-file ic b123').status === 0
    ? true : `commit ${B123_OLD} not available (shallow clone?)`);
const B123_SKIP = skip || (b123Have === true || NC_STRICT ? false : b123Have);
const b123Map = (s) => s.split('X01P^NDG').join('X01P^HNDG');
const B123_OLD14 = 'ok A2 a code-move from an unknown start -> X; one with 4 fields -> X \'code-move does not parse\'';
const B123_NEW14 = 'ok A2 a code-move from an unknown start, then an IC line in the moved code -> X; one with 4 fields -> X \'code-move does not parse\'';
// icsd-names C8: the live root adds --log-source-code (argv, `mode` line). Taken out of the NEW side only, and asserted to be
// there once in every trace argv; kept apart from b123Map, whose changes `renamed` counts
const noSrcFlag = (s) => s.split(' --log-source-code').join('');
function b123OldRoot(dir) {
    if (b123Have !== true) assert.fail(`${b123Have} (CI=true: a history row fails, never skips)`);
    const r = capSync('git', ['show', `${B123_OLD}:ic-diff.sh`], { cwd: NC_PKG, env: ENV, encoding: 'buffer', maxBuffer: 1 << 26 }, 30000, 'git show ic b123 old');
    assert.equal(r.status, 0, `git show ${B123_OLD}:ic-diff.sh failed (CI_STRICT: an unreachable pin is a failure)`);
    assert.equal(createHash('sha256').update(r.stdout).digest('hex').slice(0, 8), B123_OLD8);
    const p = join(dir, 'ic-diff.b123-old.sh'); writeFileSync(p, r.stdout); chmodSync(p, 0o755);
    return p;
}
test(`ic-diff Q-B123-H HEAD twin: git show ${B123_OLD}:ic-diff.sh reads the H site X 'IC state outside X01P^NDG', exit 2 NO-VERDICT (red on old)`, { skip: B123_SKIP }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'icd-b123-'));
    try {
        const old = b123OldRoot(dir);
        assert.throws(() => hRow(old), (e) => { if (capErr(e)) throw e; return e instanceof assert.AssertionError; });
        const g = rig();
        try {
            const r = g.run(old, ['--fn', 'get', g.D.poly, hDrv(g, 'h-n27', H_N27)]);
            assert.equal(r.status, 2, r.out);
            assert.deepEqual(verdicts(r.out), ['VERDICT NO-VERDICT'], r.out);
            assert.match(r.out, /^  get: NO-VERDICT -- after: unreadable IC log in run 1: IC state outside X01P\^NDG at log line 8$/m, r.out);
        } finally { g.done(); }
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
test(`ic-diff Q-B123-H parity: inputs without H -> byte-identical to ${B123_OLD} (stdout, stderr, exit, argv), the refusal text renamed only`, { skip: B123_SKIP }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'icd-b123p-'));
    const g = rig();
    try {
        const old = b123OldRoot(dir);
        const q = hDrv(g, 'h-q', src([V8V, CC_GET, L01.replace(',0,1,', ',0,Q,'), ''].join('\n')));
        const D = g.D;
        const cells = [[D.mono, D.mono], [D.mono, D.poly], [D.poly, D.mono], [D.ks0, D.ksg], [D.n22b, D.n22j], [D.mono, q], [D.rc3, D.mono], [D.dashb, D.dasha]];
        let renamed = 0;
        for (const [b, a] of cells) {
            const rn = g.run(SCRIPT, ['--fn', 'get', b, a]);
            const ro = g.run(old, ['--fn', 'get', b, a]);
            assert.equal(rn.status, ro.status, `${b} ${a}\n${rn.out}\n${ro.out}`);
            assert.equal(noSrcFlag(rn.stdout), b123Map(ro.stdout), `${b} ${a}`);
            assert.equal(noSrcFlag(rn.stderr), b123Map(ro.stderr), `${b} ${a}`);
            for (const x of rn.argv.filter((w) => w.includes('--logfile='))) assert.equal(x.split(' ').filter((w) => w === '--log-source-code').length, 1, x);
            const tdir = (v) => v.map((x) => x.replace(/\/ic-diff\.[A-Za-z0-9]{6}\//, '/ic-diff.XXXXXX/'));   // the mktemp name is per run
            assert.deepEqual(tdir(rn.argv).map(noSrcFlag), tdir(ro.argv));
            if (b123Map(ro.out) !== ro.out) renamed++;
        }
        assert.equal(renamed, 1, 'exactly the state-Q cell carries the renamed refusal text');
    } finally { g.done(); rmSync(dir, { recursive: true, force: true }); }
});
test(`ic-diff Q-B123-H parity: the ${B123_OLD} self-test ok labels = the live rows 1-83 (the refusal text renamed, row 14 relabelled by icd-move, nothing else); rows 84 / 85 = HM1 / HM2`, { skip: B123_SKIP }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'icd-b123s-'));
    try {
        const ro = selfTest(b123OldRoot(dir));
        assert.equal(ro.status, 0, ro.stdout + ro.stderr);
        const lo = okLines(ro.stdout), ln = okLines(base().stdout);
        assert.equal(lo.length, 83);
        assert.equal(lo[13], B123_OLD14);
        assert.equal(ln[13], B123_NEW14);
        assert.deepEqual(ln.slice(0, 83), lo.map((l, i) => (i === 13 ? B123_NEW14 : b123Map(l))));
        assert.ok(ln[83].startsWith('ok ' + ROW[84]) && ln[84].startsWith('ok ' + ROW[85]), ln.slice(83).join('\n'));
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- icd-report (PLAN-report-v1 TASK 7, DELTA-1 D-4 / D-8, ADDENDUM item 3): --report from outside. History pin e553958 (its ic-diff.sh,
// sha256/8 79e32c43, is the root as it was before --report): skipped when unreachable, FAILS under CI=true.

// (i) --self-test beside --report. NODE holds the fake and --node is never given: with --node the refusal comes from GOTOPT even
// without the IC_MODE test, and M-rp-st would survive. On the pin the same call is refused too, by another text (unknown option).
const RP_ST_ORDERS = [['--self-test', '--report'], ['--report', '--self-test']];
function rpBare(g, script, args, extra = {}) {
    writeFileSync(join(g.fk, 'log'), ''); writeFileSync(join(g.d, 'mk.log'), '');
    const r = capSync('bash', [script, ...args], {
        encoding: 'utf8', cwd: join(g.d, 'cwd'), group: true,
        env: { ...ENV, PATH: join(g.d, 'mk') + ':' + process.env.PATH, TMPDIR: g.tmp, NODE: join(g.fk, 'node'), ...extra },
    }, 300000, A4_RUN);
    const lines = (f) => readFileSync(f, 'utf8').split('\n').filter(Boolean);
    return { status: r.status, stdout: r.stdout, stderr: r.stderr, out: r.stdout + r.stderr, argv: lines(join(g.fk, 'log')), mk: lines(join(g.d, 'mk.log')) };
}
function assertStRefused(r) {
    assert.equal(r.status, 2, r.out);
    assert.equal(r.stdout, '', r.out);
    assert.equal(r.stderr, 'ic-diff: --self-test takes no other argument\nVERDICT NO-VERDICT\n');
    assert.deepEqual(r.argv, [], r.out);
    assert.deepEqual(r.mk, [], r.out);
}
test('ic-diff --report beside --self-test, both orders, NODE=<fake> and no --node: exit 2, the one die line, 0 spawns, 0 mktemp', { skip }, () => {
    const g = rig();
    try { for (const args of RP_ST_ORDERS) assertStRefused(rpBare(g, SCRIPT, args)); } finally { g.done(); }
});
test('ic-diff --report beside --self-test: revert check M-rp-st (the IC_MODE test dropped) reaches the self-test in both orders', { skip }, () => {
    const g = rig();
    try {
        // the self-test body is a one-line stub in both copies (a real one would run whole, twice); the stub alone stays refused
        const stub = ['  if self_test; then FINAL=1; exit 0;', '  if echo "self-test reached"; then FINAL=1; exit 0;'];
        const drop = [' && $IC_MODE == diff ]] || die "--self-test takes no other argument"', ' ]] || die "--self-test takes no other argument"'];
        const ctl = variant(g.d, 'st-stub', [stub]), mut = variant(g.d, 'M-rp-st', [drop, stub]);
        for (const args of RP_ST_ORDERS) {
            assertStRefused(rpBare(g, ctl, args));
            const r = rpBare(g, mut, args);
            assert.equal(r.status, 0, r.out);
            assert.equal(r.stdout, 'self-test reached\n', r.out);
            assert.throws(() => assertStRefused(r), assert.AssertionError);
        }
    } finally { g.done(); }
});

// (ii) without --report nothing changed: 8 two-driver cells (9 spawns each) + 14 refusals (0 spawns), the live root vs the pin, in
// one rig: exit, stdout, stderr, spawn argv, mktemp argv. Only the mktemp name inside argv is normalised. The one ruled
// difference is the hint in the one-driver refusal.
const RP_OLD = 'e553958';
const RP_OLD8 = '79e32c43';
const RP_HINT = ' (one driver: --report)';
const rpHave = skip ? 'skip' : (capSync('git', ['cat-file', '-e', `${RP_OLD}^{commit}`], { cwd: NC_PKG, env: ENV, encoding: 'utf8' }, 30000, 'git cat-file ic report').status === 0
    ? true : `commit ${RP_OLD} not available (shallow clone?)`);
const RP_SKIP = skip || (rpHave === true || NC_STRICT ? false : rpHave);
function rpOldRoot(dir) {
    if (rpHave !== true) assert.fail(`${rpHave} (CI=true: a history row fails, never skips)`);
    const r = capSync('git', ['show', `${RP_OLD}:ic-diff.sh`], { cwd: NC_PKG, env: ENV, encoding: 'buffer', maxBuffer: 1 << 26 }, 30000, 'git show ic report old');
    assert.equal(r.status, 0, `git show ${RP_OLD}:ic-diff.sh failed (CI_STRICT: an unreachable pin is a failure)`);
    assert.equal(createHash('sha256').update(r.stdout).digest('hex').slice(0, 8), RP_OLD8);
    const p = join(dir, 'ic-diff.rp-old.sh'); writeFileSync(p, r.stdout); chmodSync(p, 0o755);
    return p;
}
const RP_RUN_CELLS = ['mono mono', 'mono poly', 'poly mono', 'ks0 ksg', 'n22b n22j', 'mono q', 'rc3 mono', 'dashb dasha'];
// SCRIPT vs the pin -> the cells that differ, as { cell, fields, n (new run), o (old run) }
function rpDiffs(script) {
    const g = rig();
    try {
        const old = rpOldRoot(g.d);
        const D = { ...g.D, q: hDrv(g, 'h-q', src([V8V, CC_GET, L01.replace(',0,1,', ',0,Q,'), ''].join('\n'))) };
        const two = [D.mono, D.poly], none = join(g.d, 'dr', 'none.js');
        const cells = [
            ...RP_RUN_CELLS.map((c) => [c, ['--fn', 'get', ...c.split(' ').map((x) => D[x])], 9]),
            ['0 drivers', ['--fn', 'get'], 0],
            ['1 driver', ['--fn', 'get', D.mono], 0],
            ['3 drivers', ['--fn', 'get', ...two, D.mono], 0],
            ['before missing', ['--fn', 'get', none, D.mono], 0],
            ['after missing', ['--fn', 'get', D.mono, none], 0],
            ['no --fn', two, 0],
            ['--runs 1', ['--runs', '1', '--fn', 'get', ...two], 0],
            ['--nod x', ['--fn', 'get', '--nod', 'x', ...two], 0],
            ['--r', ['--fn', 'get', '--r', ...two], 0],
            ['--re', ['--fn', 'get', '--re', ...two], 0],
            ['--help=x', ['--help=x'], 0],
            ['--self-test --runs 3', ['--self-test', '--runs', '3'], 0],
            ['--v8-flags=--log_ic', ['--v8-flags=--log_ic', '--fn', 'get', ...two], 0],
            ['--out below a regular file', ['--out', join(g.fk, 'node', 'o'), '--fn', 'get', ...two], 0],
        ];
        const res = [];
        for (const [cell, args, spawns] of cells) {
            const o = g.run(old, args), n = g.run(script, args);
            assert.equal(o.argv.length, spawns, `${cell}: the pin itself must make ${spawns} spawns\n${o.out}`);   // else equal says little
            if (spawns === 0) assert.equal(o.status, 2, `${cell}: ${o.out}`);
            const v = (r) => ({ status: r.status, stdout: r.stdout, stderr: r.stderr, mk: r.mk.join('\n'),
                argv: r.argv.map((x) => x.replace(/\/ic-diff\.[A-Za-z0-9]{6}\//, '/ic-diff.XXXXXX/')).join('\n') });
            const vn = v(n), vo = v(o);
            const fields = Object.keys(vo).filter((k) => vn[k] !== vo[k]);
            if (fields.length) res.push({ cell, fields, n: vn, o: vo });
        }
        return res;
    } finally { g.done(); }
}
const rpNames = (d) => d.map((x) => `${x.cell}: ${x.fields.join(' ')}`);
function assertRpParity(d) {
    assert.deepEqual(rpNames(d), ['1 driver: stderr'], d.map((x) => `${x.cell}\n--- new\n${x.n.stdout}${x.n.stderr}--- old\n${x.o.stdout}${x.o.stderr}`).join('\n'));
    assert.equal(d[0].n.stderr.split(RP_HINT).length - 1, 1, d[0].n.stderr);
    assert.equal(d[0].n.stderr.split(RP_HINT).join(''), d[0].o.stderr);
}
test(`ic-diff --report parity: 22 calls without --report -> byte-identical to ${RP_OLD} (exit, stdout, stderr, argv, mktemp); only the one-driver refusal has the hint more`, { skip: RP_SKIP }, () => {
    assertRpParity(rpDiffs(SCRIPT));
});
// (iii)
test('ic-diff --report parity must-fail control: a copy whose mode line always says report differs in the 8 two-driver cells', { skip: RP_SKIP }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'icd-rpc-'));
    try {
        const d = rpDiffs(variant(dir, 'mode-line', [['say "mode    $IC_MODE  runs ', 'say "mode    report  runs ']]));
        assert.deepEqual(rpNames(d), [...RP_RUN_CELLS.map((c) => `${c}: stdout`), '1 driver: stderr']);
        assert.throws(() => assertRpParity(d), assert.AssertionError);
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

// (iv) D-4: a failing site_lines (a state letter without a word) ends in the EXIT trap, never in an OK line with a short list.
// self_test runs inside an `if`, where set -e is off, so no self-test row can see this.
const RP_CUT = ['^ recompute-handler P polymorphic N megamorphic H', '^ recompute-handler N megamorphic H'];
const rpPoly = (g, script) => g.run(script, ['--report', '--fn', 'get', g.D.poly]);
function assertListFailed(r) {
    assert.equal(r.status, 2, r.out);
    assert.equal(r.stderr, 'ic-diff: unexpected error (exit 1)\nVERDICT NO-VERDICT\n', r.out);
    assert.deepEqual(r.stdout.split('\n').filter((l) => l.startsWith('  get: ') || l.startsWith('VERDICT ')), [], r.out);
    assert.equal(r.argv.length, 6, r.argv.join('\n'));
}
test('ic-diff --report: a site list that fails (P has no word) -> exit 2, `unexpected error (exit 1)`, no fn line; the unedited script lists the site', { skip }, () => {
    const g = rig();
    try {
        const ok = rpPoly(g, SCRIPT);
        assert.equal(ok.status, 0, ok.out);
        assert.ok(ok.stdout.includes('\n  get: OK -- 1 site(s)\n    drv.js:3:12  LoadIC  x  P polymorphic\n\nVERDICT OK\n'), ok.out);
        assertListFailed(rpPoly(g, variant(g.d, 'no-word-P', [RP_CUT])));
        assert.deepEqual(readdirSync(g.tmp), []);
    } finally { g.done(); }
});
test('ic-diff --report: must-fail control, the same copy with `local rows=$(...)` hides the failure and reads OK, exit 0', { skip }, () => {
    const g = rig();
    try {
        const r = rpPoly(g, variant(g.d, 'local-rows', [RP_CUT, ['  rows=$(site_lines "${REB[0]}" "$fn")\n', '  local rows=$(site_lines "${REB[0]}" "$fn")\n']]));
        assert.equal(r.status, 0, r.out);
        assert.ok(r.stdout.includes('\n  get: OK -- 1 site(s)\n\n\nVERDICT OK\n'), r.out);
        assert.throws(() => assertListFailed(r), assert.AssertionError);
    } finally { g.done(); }
});

// (v) ADDENDUM items 1 and 3: bash keeps the export flag of a name it assigns, so a global of the script that has the name of an
// exported variable of the caller would change what every driver sees. MODE, HINT1, OUT_MK and B_NAME were the first names of
// IC_MODE, IC_HINT, IC_MKDIRS and IC_BNAME. The fake node also logs these four per spawn; --out is there because IC_MKDIRS is
// set only with it.
const RP_ENV = { MODE: 'production', HINT1: 'x', OUT_MK: 'x', B_NAME: 'x' };
const RP_SEEN = Object.values(RP_ENV).join('|');
function envRig() {
    const g = rig();
    const f = join(g.fk, 'node'), a = 'printf "%s\\n" "$*" >>"$d/log"\n', s = readFileSync(f, 'utf8');
    assert.equal(s.split(a).length - 1, 1, 'the fake node logs its argv on one line');
    writeFileSync(f, s.replace(a, () => a + 'printf "%s|%s|%s|%s\\n" "${MODE-unset}" "${HINT1-unset}" "${OUT_MK-unset}" "${B_NAME-unset}" >>"$d/env"\n'));
    return g;
}
// one call in MODE (diff: mono vs poly, 9 spawns, exit 1; report: mono, 6 spawns, exit 0), OUT = "" or a new --out dir -> the
// four values as each spawn saw them
function envSeen(g, script, mode, out) {
    writeFileSync(join(g.fk, 'env'), '');
    const r = rpBare(g, script, [...(mode === 'report' ? ['--report'] : []), ...(out ? ['--out', out] : []), '--fn', 'get', g.D.mono, ...(mode === 'report' ? [] : [g.D.poly])], RP_ENV);
    assert.equal(r.status, mode === 'report' ? 0 : 1, r.out);
    const seen = readFileSync(join(g.fk, 'env'), 'utf8').split('\n').filter(Boolean);
    assert.equal(r.argv.length, mode === 'report' ? 6 : 9, r.argv.join('\n'));
    assert.equal(seen.length, r.argv.length, 'one env line per spawn');
    return seen;
}
const allSee = (seen, want) => assert.deepEqual(seen, seen.map(() => want));
test('ic-diff --report environment: exported MODE, HINT1, OUT_MK and B_NAME reach every spawn unchanged, in diff mode and in report mode, with and without --out', { skip }, () => {
    const g = envRig();
    try {
        for (const mode of ['diff', 'report']) for (const out of ['', join(g.d, `eo-${mode}`)]) allSee(envSeen(g, SCRIPT, mode, out), RP_SEEN);
    } finally { g.done(); }
});
test(`ic-diff --report environment: ${RP_OLD} hands the same four values to every spawn in diff mode, with and without --out`, { skip: RP_SKIP }, () => {
    const g = envRig();
    try {
        const old = rpOldRoot(g.d);
        for (const out of ['', join(g.d, 'eo-old')]) allSee(envSeen(g, old, 'diff', out), RP_SEEN);
    } finally { g.done(); }
});
test('ic-diff --report environment: revert checks, each IC_ name renamed back (IC_MODE -> MODE, IC_HINT, IC_MKDIRS, IC_BNAME) changes what every spawn sees', { skip }, () => {
    const g = envRig();
    try {
        const text = readFileSync(SCRIPT, 'utf8');
        const od = join(g.d, 'eo-');   // + "<old name>-<mode>"
        // [name now, name before, its value in diff mode, its value in report mode (null: not assigned there)]
        for (const [now, was, vd, vr] of [['IC_MODE', 'MODE', 'diff', 'report'], ['IC_HINT', 'HINT1', '', null],
            ['IC_MKDIRS', 'OUT_MK', `${od}OUT_MK-diff/raw/before and ${od}OUT_MK-diff/raw/after`, `${od}OUT_MK-report/raw/one`],
            ['IC_BNAME', 'B_NAME', 'DRIVER (before)', 'DRIVER']]) {
            assert.ok(text.includes(now), `${now} is not in the script`);
            const p = join(g.d, `was-${was}.sh`); writeFileSync(p, text.split(now).join(was)); chmodSync(p, 0o755);
            for (const [mode, v] of [['diff', vd], ['report', vr]]) {
                const seen = envSeen(g, p, mode, `${od}${was}-${mode}`);
                allSee(seen, Object.entries(RP_ENV).map(([k, x]) => (k === was && v !== null ? v : x)).join('|'));
                if (v !== null) assert.throws(() => allSee(seen, RP_SEEN), assert.AssertionError);
            }
        }
    } finally { g.done(); }
});
