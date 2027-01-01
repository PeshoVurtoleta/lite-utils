// test/allocation-diff-mutants.mjs -- the mutants of the self-test rows 1-112 of `allocation-diff.sh --self-test`: the tables B2, NEW,
// S1M and ABM with their anchor texts, the wiring edits EW and Y7, the list of each test file (LISTS), and mutantPool, which starts
// the self-tests of ONE list and makes its kill and revert tests. Two test files share the mutants, each in a pool of its own:
// allocation-diff.test.mjs and allocation-diff-t2.test.mjs. The --d8 mutants are in allocation-diff-d8.test.mjs.
// A new mutant goes into a table AND into one list of LISTS, else the list test of allocation-diff.test.mjs is red.
// Holds no tests of its own; starts nothing and writes nothing at import.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { skip, launch, judgeKill, judgeRevert } from './allocation-diff-kill.mjs';

export const ROOTUSER = typeof process.getuid === 'function' && process.getuid() === 0;
// the mutants that a NUL-clean awk hides (b37 ruling; allocation-diff.test.mjs says how they run): they need its NUL shim
export const NUL_MUTANTS = new Set(['M10']);
// the MD-33 guard (B2h; root 8e795263 :845 / src 00ab0dac :775), one whole line: the B2h mutant deletes exactly it
export const RAWGUARD = '  [[ ! -e "$OUT/raw" || ( -r "$OUT/raw" && -x "$OUT/raw" ) ]] || die "--out: $OUT/raw is not readable"\n';
// MD-50 / MD-56 (PLAN-md46 G5): the --version probe line, the v8fl_check call right after it, and the first disk write
// (gcn.cjs into the temp dir); whole lines, the V1-V3 mutants' anchors
export const VERLINE = 'GOT_VER=$(env -u NODE_OPTIONS "$NODE_BIN" --version 2>/dev/null) || die "cannot run $NODE_BIN --version"\n';
const V8CALL = 'v8fl_check "$NODE_BIN"\n';
const GCNLINE = 'gcn_cjs >"$T/gcn.cjs" || die "cannot write $T/gcn.cjs"\n';
// Q-ENV (PLAN-b42-genv TASK 5, b43): the one top line that unsets the 4 node env vars before the prologue; with it in place
// a per-spawn `env -u NODE_OPTIONS` belt is redundant, so a mutant that drops a belt also deletes this line (E5)
const ENVTOP = 'unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS   # Q-ENV: no node spawn sees one\n';
// b63 lane g3 (G3 audit R6 / R8 / R20 / R26 + Q-RL-PRETEN): whole lines of the root, the M-* mutants' anchors.
// PRETEN_PIN = TRACE_FLAGS with the pretenuring pin; WORKER_LINE = the R20 main-thread line of the guard preload
const PRETEN_PIN = 'TRACE_FLAGS=(--trace-gc --min-semi-space-size=1 --max-semi-space-size=1 --no-concurrent-recompilation --no-allocation-site-pretenuring)\n';
const PRETEN_ARM = '    *allocation-site-pretenuring*)\n';
const R6_ARM = '    *stress-concurrent-inlining*)\n';
const R26_LINE = '[[ "$NODE_BIN" != *=* ]] || die "node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): $NODE_BIN"\n';
const R8_Y = "ycount() { printf '%s\\n' \"$1\" | awk '/^Y /{n++} END{print n+0}'; }\n";
const R8_O = "o=$(printf '%s\\n' \"$1\" | awk '/^O /{n++} END{print n+0}')\n";
const WORKER_LINE = "if (!require('worker_threads').isMainThread) return;\n";
export const M_PRETEN_PIN = [[PRETEN_PIN, PRETEN_PIN.replace(' --no-allocation-site-pretenuring)', ')')]];
export const M_R8 = [[R8_Y, "ycount() { printf '%s\\n' \"$1\" | grep -c '^Y ' || true; }\n"]];
export const M_WORKER = [[WORKER_LINE, '']];

// b123 Q-B123-GCSET (a): the GC_AWK ` (interleaved)` drop line (the M-il-* / IL_TEETH anchor)
export const IL_LINE = '  if (k == k0) { kb = k; if (sub(/ \\(interleaved\\)$/, "", kb) && (kb == "Scavenge" || kb == "Minor Mark-Sweep")) k = kb }\n';

// --- mutants: [id, designed rows, description, exact-once edits] ---
// B2 table (mutants.py, 72 rows): anchors / rows / descriptions verbatim (json-escaped); its "M10 tr removed" (a
// 3-stage pipeline: every e2e row dies on the PIPESTATUS read) is M10b here, M10 is the plan's 4-stage tr no-op. G6 / G7
// are built from the three judge loops exactly as mutants.py builds them (P0 = the p loop, C0 = the count loop, O0 = the
// O loop).
const P0 = "  for ((i = 0; i < n; i++)); do\n    if [[ ${jp[$i]} == 0 ]]; then JWHY=\"no GC line between @@LITE-MARK end and the tool's exit fence in run $((i + 1))\"; return 0; fi\n  done\n";
// C0 re-anchored by s1-delta B3: the count loop with rung 2's D4 arm (delta / a / NV, the JNOTE accept) inside g < c
const C0 = "  for ((i = 0; i < n; i++)); do\n    c=${JCNT[$i]:-}\n    if [[ -z \"$c\" ]]; then JWHY=\"no guard count in run $((i + 1))\"; return 0; fi\n    g=$((10#${jg[$i]})); c=$((10#$c))\n    if ((g < c)); then\n      d=$((c - g)); w=lines; [[ $d != 1 ]] || w=line\n" +
    "      # D4: delta NV -> a tie, refused; d <= delta and d <= a -> the first d lines after gcn count toward this match only\n" +
    "      # (never Y / O, p or the null control); else delta 0 -> the text as before, delta >= 1 -> it names delta and a\n" +
    "      t=${JDLT[$i]:-}\n" +
    "      if [[ $t == NV ]]; then JWHY=\"trace lost $d GC $w in run $((i + 1)) (guard count $c, trace $g, window match a tie)\"; return 0; fi\n" +
    "      t=$((10#$t)); f=$((10#${ja[$i]}))\n" +
    "      if ((d <= t && d <= f)); then\n" +
    "        JNOTE=\"${JNOTE}run $((i + 1)) guard count $c = trace $g + $d GC $w after the exit fence (window $t)\"$'\\n'; continue\n" +
    "      fi\n" +
    "      if ((t == 0)); then JWHY=\"trace lost $d GC $w in run $((i + 1)) (guard count $c, trace $g)\"; return 0; fi\n" +
    "      JWHY=\"trace lost $d GC $w in run $((i + 1)) (guard count $c, trace $g, window $t, after the fence $f)\"; return 0\n" +
    "    fi\n    if ((g > c)); then\n      d=$((g - c)); w=lines; [[ $d != 1 ]] || w=line\n      JWHY=\"$d GC $w in run $((i + 1)) the guard did not count (guard count $c, trace $g)\"; return 0\n    fi\n  done\n";
// s1-delta rung 2 (D3): the GC_AWK after-gcn rule now skips GC-prefixed lines (they reach the grammar and `a`); the BEGIN
// line inits a. M17 / W2 / W4 re-anchored on them (same defect, new text)
const ST3_LINE = "st == 3 && !/^\\[[0-9]+:0x/ { if ($0 == \"@@LITE-MARK gcn\") x(\"@@LITE-MARK gcn given twice\"); next }";
const BEGIN_LINE = "BEGIN { st = 0; ss = 0; se = 0; g = 0; p = 0; a = 0 }";
const O0 = "  for ((i = 0; i < n; i++)); do\n    o=$(printf '%s\\n' \"${JREC[$i]}\" | awk '!f && /^O /{ print substr($0, 3); f = 1 }')\n    if [[ -n \"$o\" ]]; then JWHY=\"old-generation GC in the window in run $((i + 1)) ($o)\"; return 0; fi\n  done\n";
// b100 Q-ADZ-NC (PLAN-GA TASK 4): judge()'s --zero class loop (young 0 vs young >= 1 of run k vs run 1, right after the
// O loop), the multiset loop's --zero bypass (JEQ = 0, no NO-VERDICT) and the two NONZERO lines: the M-znc-* / M-zline-* /
// M-order* / M-jeq-* anchors. ZL_IF = the class test line up to its JWHY.
const ZL_WHY = 'JWHY="null control: run $((i + 1)) differs from run 1 (--zero: run 1 young $a | run $((i + 1)) young $yk)"';
const ZL_IF = '      if (((a == 0) != (yk == 0))); then ';
const ZL = '  if [[ $ZERO == 1 ]]; then\n    local a yk\n    a=$(ycount "${JREC[0]}")\n    for ((i = 1; i < n; i++)); do\n' +
    '      yk=$(ycount "${JREC[$i]}")\n' + ZL_IF + ZL_WHY + '; return 0; fi\n    done\n  fi\n';
const ZMS_LINE = '      if [[ $ZERO == 1 ]]; then JEQ=0; continue; fi\n';
const ZN_OLD = '        VERDICT=NONZERO; say "  NONZERO -- $Y young GC(s) in the window (every run equal to run 1)"\n';
const ZN_NEW = '        VERDICT=NONZERO; say "  NONZERO -- young GC(s) in the window in every run (young per run $YL0)"\n';
export const M_ORDER_O = [[O0 + ZL, ZL + O0]];
export const B2 = [
    ["M1", [1, 14], "window ignored",
        [["  if (st == 1) {\n    if (yg)",
          "  if (1) {\n    if (yg)"]]],
    ["M2", [6], "started accepted",
        [["$0 == \"@@LITE-MARK start\" {",
          "index($0, \"@@LITE-MARK start\") == 1 {"]]],
    ["M3", [3], "Mark-Compact young",
        [["yg = (k == \"Scavenge\" || k == \"Minor Mark-Sweep\")",
          "yg = (k == \"Scavenge\" || k == \"Minor Mark-Sweep\" || k == \"Mark-Compact\")"]]],
    ["M4", [2], "ms kept in the Y record",
        [["    if (yg) print \"Y \" k\n",
          "    if (yg) print \"Y \" k \" \" $2\n"]]],
    ["M5", [16, 30], "sort -u verdict multiset (multiset() lives in lib/common.sh: the src-side y_ms is mutated)",
        [["y_ms() { printf '%s\\n' \"$1\" | awk '/^Y /{ print \"*\\t\" substr($0, 3) }' | multiset; }",
          "y_ms() { printf '%s\\n' \"$1\" | awk '/^Y /{ print \"*\\t\" substr($0, 3) }' | sort -u | multiset; }"]]],
    ["M6", [17], "SAME test inverted",
        [["if [[ \"$MSB\" == \"$MSA\" ]]; then",
          "if [[ \"$MSB\" != \"$MSA\" ]]; then"]]],
    ["M7", [20], "p guard removed",
        [["if [[ ${jp[$i]} == 0 ]]",
          "if [[ ${jp[$i]} == none ]]"]]],
    ["M8", [22], "null control skipped",
        [["for ((i = 1; i < n; i++)); do\n    nk=",
          "for ((i = n; i < n; i++)); do\n    nk="]]],
    ["M9", [19], "--zero tests > 1",
        [["if [[ $Y -eq 0 ]]",
          "if [[ $Y -le 1 ]]"]]],
    ["M9b", [18], "--zero tests == 1",
        [["if [[ $Y -eq 0 ]]",
          "if [[ $Y -eq 1 ]]"]]],
    ["M10b", [25], "tr removed",
        [["| tr '\\000' '?' | awk ${D8V[@]+\"${D8V[@]}\"} \"$GC_AWK\"",
          "| awk ${D8V[@]+\"${D8V[@]}\"} \"$GC_AWK\""]]],
    ["M12", [4], "(during sweeping) fold removed",
        [[" sub(/ \\(during sweeping\\)$/, \"\", k)",
          ""]]],
    ["M13", [5], "old list as prefix",
        [["od = (k == \"Mark-Compact\" ||",
          "od = (k ~ /^Mark-Compact/ ||"]]],
    ["M14", [21], "p check reads g",
        [["jp[$i]=${BASH_REMATCH[2]}",
          "jp[$i]=${BASH_REMATCH[1]}"]]],
    ["M15", [5], "kind by substring",
        [["yg = (k == \"Scavenge\" || k == \"Minor Mark-Sweep\")",
          "yg = (index(k, \"Scavenge\") > 0 || index(k, \"Minor Mark-Sweep\") > 0)"]]],
    ["M16", [7], "ERE $ dropped",
        [["; (GC in old space requested)?$/) {",
          "; (GC in old space requested)?/) {"]]],
    // d8-g1 G1b: a mutant that edits GC_AWK also reddens the --d8 records rows; M17 all of RD1-RD10 (123-132: each has a GC
    // line after gcn), M19 RD3 (125: a Scavenge line with the old-space collector text)
    ["M17", [1, 28, 123, 124, 125, 126, 127, 128, 129, 130, 131, 132], "lines after gcn counted",
        [[ST3_LINE,
          "st == 3 && /^\\[[0-9]+:0x/ { g++; p++; next }\n" + ST3_LINE]]],
    ["M18", [9], "collector group widened",
        [["; (GC in old space requested)?$/) {",
          "; ([A-Za-z][A-Za-z ]*)?$/) {"]]],
    ["M19", [8, 38, 125], "pairing removed",
        [["if ((yg && $0 !~ /; $/) ||",
          "if (0 && (yg && $0 !~ /; $/) ||"]]],
    ["M20", [29], "null control run 2 only",
        [["for ((i = 1; i < n; i++)); do\n    nk=",
          "for ((i = 1; i < 2 && i < n; i++)); do\n    nk="]]],
    ["W1", [10], "not-at-line-start rule removed",
        [["st == 1 && /\\[[0-9]+:0x/ {",
          "0 && /\\[[0-9]+:0x/ {"]]],
    ["W2", [11, 50], "gcn twice not flagged",
        [[ST3_LINE,
          "st == 3 && !/^\\[[0-9]+:0x/ { next }"]]],
    ["W3", [12], "no-start X dropped",
        [["if (!ss) x(\"no @@LITE-MARK start\"); else",
          "if (0) x(\"no @@LITE-MARK start\"); else"]]],
    ["W4", [13, 41], "CR stripped before matching",
        [[BEGIN_LINE,
          BEGIN_LINE + "\n{ sub(/\\r$/, \"\") }"]]],
    ["W5", [27], "gcn-missing X only before end",
        [["  if (st < 3) {\n",
          "  if (st < 2) {\n"]]],
    ["S1", [15], "gcn.cjs text off by one byte",
        [["let i = 0; i < 131072; i++)",   // `let`: the fence.js of --d8 has the same loop with `var`
          "let i = 0; i < 131071; i++)"]]],
    ["J1", [23], "O check removed",
        [["awk '!f && /^O /{ print substr($0, 3); f = 1 }'",
          "awk '!f && /^Q /{ print substr($0, 3); f = 1 }'"]]],
    ["J2", [24], "driver exit not checked",
        [["    *) JWHY=\"driver exited ${JRC[$i]} in run $((i + 1))\"; return 0 ;;",
          "    *) ;;"]]],
    ["J3", [26, 40], "driver exit named before awk",
        [["if [[ $a != 0 ]]; then RUN_RC=\"awk $a\"; elif",
          "if [[ $n != 0 ]]; then RUN_RC=$n; elif [[ $a != 0 ]]; then RUN_RC=\"awk $a\"; elif"]]],
    ["J4", [40], "tee named before tr",
        [["elif [[ $r != 0 ]]; then RUN_RC=\"tr $r\"; elif [[ $t != 0 ]]; then RUN_RC=\"tee $t\";",
          "elif [[ $t != 0 ]]; then RUN_RC=\"tee $t\"; elif [[ $r != 0 ]]; then RUN_RC=\"tr $r\";"]]],
    ["J5", [42], "no-G check removed",
        [["if [[ ! \"$last\" =~ $G_RE ]]; then JWHY=\"unparseable --trace-gc output in run $((i + 1)): no G record\"; return 0; fi",
          "[[ \"$last\" =~ $G_RE ]] || true"]]],
    ["K1", [39], "driver exit checked in run 1 only",
        [["  for ((i = 0; i < n; i++)); do\n    case \"${JRC[$i]}\" in",
          "  for ((i = 0; i < 1; i++)); do\n    case \"${JRC[$i]}\" in"]]],
    ["K2", [39], "p checked in run 1 only",
        [["  for ((i = 0; i < n; i++)); do\n    if [[ ${jp[$i]} == 0 ]]",
          "  for ((i = 0; i < 1; i++)); do\n    if [[ ${jp[$i]} == 0 ]]"]]],
    ["K3", [39], "X checked in run 1 only",
        [["if [[ -n \"$x\" ]]; then JWHY=\"unparseable",
          "if [[ -n \"$x\" && $i == 0 ]]; then JWHY=\"unparseable"]]],
    // b71 G-SIG-2: the run is `( cd "$1" && exec env .. 3>"$5" ) >"$T/run.out" <&0 &` (E1 / E4 / E5 / R1 re-anchored)
    ["E1", [31], "stderr merged into stdout",
        [["\"./$2\" 2>\"$4\" 3>\"$5\" )",
          "\"./$2\" 2>&1 3>\"$5\" )"]]],
    ["E2", [32], "--zero side named before",
        [["  SIDES=(driver)\n",
          "  SIDES=(before)\n"]]],
    ["E3", [33], "trace flags before v8 extra",
        [["\"$NODE_BIN\" ${V8_EXTRA[@]+\"${V8_EXTRA[@]}\"} \"${TRACE_FLAGS[@]}\" \\\n",
          "\"$NODE_BIN\" \"${TRACE_FLAGS[@]}\" ${V8_EXTRA[@]+\"${V8_EXTRA[@]}\"} \\\n"]]],
    ["E4", [33, 34], "driver passed bare (no ./)",
        [["\"./$2\" 2>\"$4\" 3>\"$5\" )",
          "\"$2\" 2>\"$4\" 3>\"$5\" )"]]],
    // E5 (b43 G-ENV): the Q-ENV top line deleted too, else that unset strips NODE_OPTIONS first and E5 is EQUIVALENT
    ["E5", [35], "NODE_OPTIONS kept in the runs",
        [["( cd \"$1\" && exec env -u NODE_OPTIONS \"$NODE_BIN\"",
          "( cd \"$1\" && exec env \"$NODE_BIN\""],
         [ENVTOP, ""]]],
    ["E6", [36], "failing --version ignored",
        [["2>/dev/null) || die \"cannot run $NODE_BIN --version\"",
          "2>/dev/null) || true"]]],
    ["E7", [37], "default --runs 3 (MD-31 reverted)",
        [["ZERO=0; RUNS=5;",
          "ZERO=0; RUNS=3;"]]],
    ["G1", [46], "missing count read as 0",
        [["c=${JCNT[$i]:-}",
          "c=${JCNT[$i]:-0}"]]],
    ["G2", [44, 49], "g < count branch removed",
        [["if ((g < c)); then",
          "if ((0)); then"]]],
    // 137 / 140 (RE5, RE8): d8 mode has the same branch, with W for g
    ["G3", [45, 137, 140], "g > count branch removed",
        [["if ((g > c)); then",
          "if ((0)); then"]]],
    ["G5", [48], "count checked in run 1 only",
        [["for ((i = 0; i < n; i++)); do\n    c=${JCNT",
          "for ((i = 0; i < 1; i++)); do\n    c=${JCNT"]]],
    ["G6", [52], "count after O",
        [[P0 + C0 + O0,
          P0 + O0 + C0]]],
    // row 103 (S1-13: p = 0 with an acceptable '4 1') added by s1-delta B3: the count loop first records the D5 note
    ["G7", [51, 103], "count before p",
        [[P0 + C0,
          C0 + P0]]],
    ["G8", [47], "count regex unanchored",
        // re-anchored by s1-delta B3 on rung 1's 2-field CNT_RE (D1); the same defect: no ^ / \n$ anchors, any digit run
        [["CNT_RE=$'^(0|[1-9][0-9]{0,8}) (0|[1-9][0-9]{0,8}|NV)\\n$'",
          "CNT_RE='([0-9]+) ([0-9]+|NV)'"]]],
    ["G9", [47], "NUL length check dropped",
        [["[[ \"${#c}\" == \"$sz\" && \"$c\" =~ $CNT_RE ]]",
          "[[ \"$c\" =~ $CNT_RE ]]"]]],
    ["G12", [43, 53], "--require dropped",
        [["--require \"$T/gcn.cjs\" \"./$2\"",
          "\"./$2\""]]],
    // R1 (b71 G-SIG-2): the parse is its own $( ) after the run; `3>>` (append) keeps the count, so only the awk's fd 3 differs
    ["R1", [54], "fd 3 open for the whole pipeline",
        [["tx=$(<\"$T/run.out\" tee",
          "tx=$(exec 3>>\"$5\"; <\"$T/run.out\" tee"]]],
    ["R4", [56], "-ef check of the BEFORE driver only",
        [["  for ((i = 0; i < ${#POS[@]}; i++)); do   # -ef",
          "  for ((i = 0; i < 1; i++)); do   # -ef"]]],
    // 142 (RE10): the same trap in d8 mode
    ["R8", [72, 55, 142], "temp dir not removed",
        [["if [[ -n \\\"\\$T\\\" ]]; then rm -rf \\\"\\$T\\\"; fi; ",
          ""]]],
    // N1 (PLAN D1 (2)): row 56 only; row 57's od1 / od3 hard link now reaches MD-37 ("has another hard link") with the
    // -ef loop gone (C-25: the two back each other up), so row 57 belongs to the N1p pair mutant in NEW
    ["N1", [56], "--out report.txt == driver check removed",
        [["[[ ! \"$OUT/report.txt\" -ef \"${POS[$i]}\" ]] ||",
          "true ||"]]],
    ["N2", [33, 55], "bare mktemp -d",
        [["mktemp -d \"$TB/allocation-diff.XXXXXX\"",
          "mktemp -d"]]],
    ["N3", [55], "relative TMPDIR not made absolute",
        [["[[ \"$TB\" == /* ]] || TB=\"$PWD/$TB\"",
          "true"]]],
    ["P1", [58], "node not made absolute (A13 fix reverted)",
        [["NODE_BIN=\"${NODE_DIR%/}/$(basename -- \"$NODE_RES\")\"",
          "NODE_BIN=\"$NODE_RES\""]]],
    ["H1", [59], "-h states default 3",
        [["node runs per side, 2..20 (default 5)",
          "node runs per side, 2..20 (default 3)"]]],
    ["H2", [59], "-h exits 0",
        [["-h|--help) [[ $EQ -eq 0 ]] || die \"$a takes no value\"; usage; DIED=1; exit 2 ;;",   // b70 G-SIG-1: DIED=1 (silent trap)
          "-h|--help) [[ $EQ -eq 0 ]] || die \"$a takes no value\"; usage; FINAL=1; exit 0 ;;"]]],
    ["F1", [60], "--zero takes 2 DRIVERs",
        [["[[ ${#POS[@]} -eq 1 ]] || die \"--zero takes",
          "[[ ${#POS[@]} -ge 1 ]] || die \"--zero takes"]]],
    ["F2", [61], "diff takes 1 DRIVER",
        [["[[ ${#POS[@]} -eq 2 ]] || die \"need exactly two",
          "[[ ${#POS[@]} -ge 1 ]] || die \"need exactly two"]]],
    ["F3", [62], "--runs 1 accepted",
        [["[[ $RUNS -ge 2 && $RUNS -le 20 ]]",
          "[[ $RUNS -ge 1 && $RUNS -le 20 ]]"]]],
    ["F4", [63], "--runs 21 accepted",
        [["[[ $RUNS -ge 2 && $RUNS -le 20 ]]",
          "[[ $RUNS -ge 2 && $RUNS -le 21 ]]"]]],
    ["F5", [64, 67], "_ not read as -",
        [["  g=\"${f//_/-}\"\n",
          "  g=\"$f\"\n"]]],
    ["F6", [65], "semi-space refusal removed",
        [["    *semi-space*)\n",
          "    *semi-spacex*)\n"]]],
    ["F7", [66], "predictable refusal removed",
        [["    *predictable-gc-schedule*)\n",
          "    *predictable-gc-schedulex*)\n"]]],
    ["F8", [68, 71], "non-flag accepted",
        [["[[ \"$f\" == --[A-Za-z]* ]] || die",
          "[[ \"$f\" == * ]] || die"]]],
    ["F9", [69], "no did-you-mean hint",
        [["die \"unknown option $a$(hint \"$a\") (see --help)\"",
          "die \"unknown option $a (see --help)\""]]],
    ["F10", [70], "newline in --out accepted",
        [["[[ \"$V8FLAGS$OUT$NODE_BIN\" != *",
          "[[ \"$V8FLAGS$NODE_BIN\" != *"]]],
    // D1-D3 re-pinned (PLAN D2-6 / MD-43): the one widened prefix arm; D3's old "prefix refusal" is now the design
    ["D1", [71, 75], "--require / --import accepted",
        [["    --require*|--import*|--loader*|--experimental-loader*)\n",
          "    --requirex)\n"]]],
    ["D2", [71, 75], "only the =FILE forms refused",
        [["    --require*|--import*|--loader*|--experimental-loader*)\n",
          "    --require=*|--import=*|--loader=*|--experimental-loader=*)\n"]]],
    ["D3", [75], "loader globs dropped",
        [["    --require*|--import*|--loader*|--experimental-loader*)\n",
          "    --require*|--import*)\n"]]],
];
// Plan mutants not in the B2 table: M10 (A13 addendum "M10 in B3 = a 4-stage tr no-op": NUL bytes reach the record awk,
// the pipeline keeps its 4 exits) and M11 (A6 "guard compare removed": the count loop deleted). Designed rows from the
// ASSERTIONS that name them (A3 M10 row; A6 count 7 / count 5 / absent).
const NEW = [
    ['M10', [25], '4-stage tr no-op (tr maps NUL to NUL, 4 pipeline exits kept)',
        [["| tr '\\000' '?' | awk ${D8V[@]+\"${D8V[@]}\"} \"$GC_AWK\"",
          "| tr '\\000' '\\000' | awk ${D8V[@]+\"${D8V[@]}\"} \"$GC_AWK\""]]],
    ['M11', [44, 45, 46], 'guard compare removed (the count loop deleted)',
        [[C0, '']]],
    // B2h (A15 TASK 3h / A16 (b)): the MD-33 guard line removed; at euid 0 row 73 expects the emptiness refusal, which
    // the guard never gives, so the mutant cannot be killed there (skipped at euid 0)
    ['B2h', [73], 'MD-33 unreadable-raw guard line removed',
        [[RAWGUARD, '']]],
    // D4 / D5 / D6 (PLAN D1 Other changes, D2-6, D3-1): the MD-39 env-file / config-file arm, the MD-42 module arm cut to
    // its exact forms, the MD-44 eval / print arm; each is the one check (74 / 75 / 76) that gates its arm
    ['D4', [74], 'env-file / config-file refusal removed',
        [["    --env-file*|--experimental-config-file*|--experimental-default-config-file*)\n",
          "    --env-filex)\n"]]],
    ['D5', [75], 'exact forms only (no prefix match)',
        [["    --require*|--import*|--loader*|--experimental-loader*)\n",
          "    --require|--require=*|--import|--import=*|--loader|--loader=*|--experimental-loader|--experimental-loader=*)\n"]]],
    ['D6', [76], 'eval / print refusal removed',
        [["    --eval*|--print*)\n",
          "    --evalx)\n"]]],
    // N1p (PLAN D1 (2)): the DRIVER -ef loop AND MD-37 (the hard-link refusal) both dropped. Each alone backs the other
    // up on row 57 (od1 / od3 share one inode), so only the pair kills it; each half alone surviving row 57 is logged
    // in the B2b evidence, not gated here.
    ['N1p', [57], '--out report.txt == driver check AND the hard-link check removed',
        [["[[ ! \"$OUT/report.txt\" -ef \"${POS[$i]}\" ]] ||",
          "true ||"],
         ["[[ ! -e \"$OUT/report.txt\" ]] || { RL=",
          "true || { RL="]]],
    // V1-V3 (PLAN-md46 G5 TASK 4, MD-50 / MD-56): the v8fl_check call (lib/v8flags.sh's --v8-options read + allowlist)
    // removed, moved above the --version probe, moved after the first disk write (gcn.cjs into the temp dir)
    ['V1', [16, 71, 77, 78], 'v8fl_check call removed (no --v8-options read, no allowlist)',
        [[V8CALL, '']]],
    // V2 rows (b40 ADV2, re-derived on a mutant self-test): 36 a failing --version now comes after a --v8-options spawn
    // (2 spawns, want 1); 71 / 77 an allowlist refusal (and 77's failing --v8-options) now precedes the --version spawn
    // (1 spawn, want 2; 77 also pins the spawn log (--v8-options alone)); 78 the spawn log opens --v8-options --version
    ['V2', [36, 71, 77, 78], 'v8fl_check (the --v8-options read) moved above the --version probe',
        [[VERLINE + V8CALL, V8CALL + VERLINE]]],
    ['V3', [77], 'v8fl_check (the --v8-options read) moved after the gcn.cjs write into the temp dir',
        [[VERLINE + V8CALL, VERLINE],
         [GCNLINE, GCNLINE + V8CALL]]],
    // M-env-off (PLAN-b42-genv TASK 6 / A1): the Q-ENV top line deleted; the 3 vars no belt strips reach the fake node,
    // which exits 7 at --version: row 79 only (2|VERDICT NO-VERDICT|1|0)
    ['M-env-off', [79], 'Q-ENV top unset line deleted',
        [[ENVTOP, '']]],
    // b63 lane g3 (PLAN-b63-g3 TASK 7): one mutant per new behaviour. M-preten-pin: the pretenuring pin dropped from
    // TRACE_FLAGS (the spawn argv row 33); M-preten-arm / M-r6-arm: the refusal arm's glob made unmatchable (the flag then
    // reaches the --v8-options allowlist: 2 spawns, rows 81 / 80); M-r26: the = refusal line deleted (env reads the path as
    // NAME=value: "cannot run", not the R26 die line, row 82); M-r8 / M-r8o: ycount / the old count back on `grep -c`
    // (a failing grep leaves the count empty: row 83's verdict and its counts line); M-worker: the R20 main-thread line
    // deleted (the preload hash, row 15; the live Worker row of allocation-diff.test.mjs is its second kill)
    ['M-preten-pin', [33], '--no-allocation-site-pretenuring dropped from TRACE_FLAGS', M_PRETEN_PIN],
    ['M-preten-arm', [81], 'pretenuring refusal arm unmatchable',
        [[PRETEN_ARM, '    *allocation-site-pretenuringx*)\n']]],
    ['M-r6-arm', [80], 'stress-concurrent-inlining refusal arm unmatchable',
        [[R6_ARM, '    *stress-concurrent-inliningx*)\n']]],
    ['M-r26', [82], 'R26 = in the resolved node path refusal deleted',
        [[R26_LINE, '']]],
    ['M-r8', [83], 'ycount back on grep -c (a failing grep reads young as empty)', M_R8],
    ['M-r8o', [83], 'the old count back on grep -c (a failing grep reads old as empty)',
        [[R8_O, "o=$(printf '%s\\n' \"$1\" | grep -c '^O ' || true)\n"]]],
    ['M-worker', [15], 'R20 main-thread line deleted from the guard preload', M_WORKER],
    // b100 Q-ADZ-NC (PLAN-GA TASK 4, ASSERTIONS 1 / 2): one mutant per new behaviour, each red on exactly its designed
    // rows (EXACT below). M-znc-ms: the multiset loop's --zero bypass deleted (a multiset difference is the old null-control
    // NO-VERDICT again: 311,312,312, row 84); M-znc-off: the class test never fires (0,0,1 falls through to the multiset
    // bypass and reads ZERO, row 85); M-znc-run2 / M-znc-last: the reason names run 2 / the last differing run (0,0,1 /
    // 1,0,0, row 85); M-zline-old / M-zline-new: JEQ = 0 prints the old NONZERO line / every NONZERO prints the new one
    // (row 84 / rows 19 and 83). Added by the GA-B1a reviewer (nit 1): M-order (the class loop above the guard-count loop:
    // gnc 3,0,3 with count 9 in run 3 names the null control, row 52) and M-jeq-noreset (judge() no longer sets JEQ = 1:
    // every NONZERO takes the new line, rows 19, 72, 83); M-orderO (the class loop above the O loop) survives the self-test
    // and is the teeth of the fake-node precedence row of allocation-diff.test.mjs. Since l3-g1 each --ablate leg is judged by the
    // same --zero class code: M-znc-ms is also red at row 108 (base 3,3 / ablated 4,5) and M-znc-off at row 109.
    ['M-znc-ms', [84, 108], '--zero multiset bypass deleted (old behaviour: a multiset difference is NO-VERDICT)', [[ZMS_LINE, '']]],
    ['M-znc-off', [85, 109], '--zero class test never fires', [[ZL_IF, '      if ((0)); then ']]],
    ['M-znc-run2', [85], '--zero class reason always names run 2',
        [[ZL_WHY, 'JWHY="null control: run 2 differs from run 1 (--zero: run 1 young $a | run 2 young $yk)"']]],
    ['M-znc-last', [85], '--zero class reason names the last differing run, not the first',
        [[ZL_WHY + '; return 0; fi\n    done\n  fi\n', ZL_WHY + '; fi\n    done\n    [[ -z "$JWHY" ]] || return 0\n  fi\n']]],
    ['M-zline-old', [84], 'JEQ = 0 prints the old NONZERO line', [[ZN_NEW, ZN_OLD]]],
    ['M-zline-new', [19, 83, 133], 'every NONZERO prints the new line', [['      if [[ $JEQ == 1 ]]; then\n', '      if [[ $JEQ == 2 ]]; then\n']]],
    ['M-order', [52], '--zero class loop above the guard-count loop', [[C0 + O0 + ZL, ZL + C0 + O0]]],
    ['M-jeq-noreset', [19, 72, 83, 93, 94, 99, 104, 120, 133, 142], 'judge() does not reset JEQ = 1', [['  JV=NO-VERDICT; JWHY=""; JEQ=1; JNOTE=""\n', '  JV=NO-VERDICT; JWHY=""; JNOTE=""\n']]],   // re-anchored s1-delta B3 (rung 2 added JNOTE=""; kills S1-3 / S1-4 / S1-9 / S1-14 too: each reaches the --zero NONZERO line, which reads JEQ; so do D8-NODE, RE1 and RE10)
    // b123 Q-B123-GCSET (a): one mutant per new behaviour (IL_LINE = the GC_AWK drop line, once in the root)
    ['M-il-drop', [86, 87], 'the ` (interleaved)` drop removed (the HEAD 388d7c0 behaviour)', [[IL_LINE, '']]],
    ['M-il-young', [88], 'the young-base check removed (an old kind drops ` (interleaved)` too)',
        [[' && (kb == "Scavenge" || kb == "Minor Mark-Sweep")) k = kb }', ') k = kb }']]],
    ['M-il-one', [89], 'the one-suffix guard removed (a ` (during sweeping)` line also drops ` (interleaved)`)',
        [['  if (k == k0) { kb = k;', '  if (1) { kb = k;']]],
    // b123 review r1 (reviewer mutant ad-noanch): the ` (interleaved)` drop not anchored at the end of the kind
    ['ad-noanch', [90], 'the ` (interleaved)` drop unanchored (`$` removed)',
        [['sub(/ \\(interleaved\\)$/, "", kb)', 'sub(/ \\(interleaved\\)/, "", kb)']]],
];
// the b100 Q-ADZ-NC mutants: red on their designed rows AND on no other row (PLAN-GA TASK 4)
export const EXACT = new Set(['M-znc-ms', 'M-znc-off', 'M-znc-run2', 'M-znc-last', 'M-zline-old', 'M-zline-new', 'M-order', 'M-jeq-noreset']);
// s1-delta (PLAN-s1-delta TASK 5): rung 2's mutants (.handoff/s1-delta/evidence/B2/mutants/*.patch, run-mutants.sh's
// mutants.tsv), each bound to the S1 rows its SUMMARY.txt line shows red on bash 3.2 (and on bash 5 for S1-M12 / DLA /
// DLB, where only the rows red on both bashes are designed). Rung 2's M4 / M7 / M12 are S1-M4 / S1-M7 / S1-M12 here
// (the B2 table already holds M4 / M7 / M12). AFT is the one mutant that designs row 91 (S1-1: `a` counted at all).
const S1_ACCEPT = 'if ((d <= t && d <= f)); then';
const S1_TIE = 'if [[ $t == NV ]]; then JWHY="trace lost $d GC $w in run $((i + 1)) (guard count $c, trace $g, window match a tie)"; return 0; fi';
const S1_GRAM = 'if (st != 3) x("GC line does not match the --trace-gc grammar"); next';
const S1_DLT = 'RUN_DLT=${BASH_REMATCH[2]}; fi';
const S1M = [
    ['SM1', [96, 102, 104, 105, 106], 'accept d <= delta (a dropped)', [[S1_ACCEPT, 'if ((d <= t)); then']]],
    ['SM2', [95, 97], 'accept d <= a (delta dropped)', [[S1_ACCEPT, 'if ((d <= f)); then']]],
    ['SM3', [100], 'NV read as delta 0', [[S1_TIE, 'if [[ $t == NV ]]; then t=0; fi']]],
    ['SM3b', [100], 'NV accepted (read as delta d)', [[S1_TIE, 'if [[ $t == NV ]]; then t=$d; fi']]],
    ['SM4', [92, 102], 'a counted on the prefix only (a non-grammar line after gcn counts)', [[S1_GRAM, 'if (st != 3) x("GC line does not match the --trace-gc grammar"); else a++; next']]],
    ['SM5', [101], 'old one-field count accepted as delta 0',
        [["(0|[1-9][0-9]{0,8}) (0|[1-9][0-9]{0,8}|NV)\\n$'", "(0|[1-9][0-9]{0,8})( (0|[1-9][0-9]{0,8}|NV))?\\n$'"],
         [S1_DLT, 'RUN_DLT=${BASH_REMATCH[3]:-0}; fi']]],
    ['S1-M4', [98, 99, 100], 'CNT_RE without NV (an NV count file reads no guard count)', [["(0|[1-9][0-9]{0,8}|NV)\\n$'", "(0|[1-9][0-9]{0,8})\\n$'"]]],
    ['S1-M7', [93, 94, 95, 96, 97, 100, 102, 104, 105, 106], 'delta read from the count field', [[S1_DLT, 'RUN_DLT=${BASH_REMATCH[1]}; fi']]],
    ['S1-M12', [105], 'the after side keeps no delta (DL1 never appended)', [['CN1+=("$RUN_CNT"); DL1+=("$RUN_DLT");', 'CN1+=("$RUN_CNT");']]],
    ['DLA', [105], 'the after side judged with the before deltas', [['JCNT=("${CN1[@]}"); JDLT=("${DL1[@]}")', 'JCNT=("${CN1[@]}"); JDLT=("${DL0[@]}")']]],
    ['DLB', [106], 'the before side judged with the after deltas', [['JCNT=("${CN0[@]}"); JDLT=("${DL0[@]}"); judge; VB', 'JCNT=("${CN0[@]}"); JDLT=("${DL1[@]}"); judge; VB']]],
    ['JD0', [104], 'delta of run 1 read for every run', [['t=${JDLT[$i]:-}', 't=${JDLT[0]:-}']]],
    ['JA0', [104], 'a of run 1 read for every run', [['f=$((10#${ja[$i]}))', 'f=$((10#${ja[0]}))']]],
    ['JAP', [94, 96, 97, 102, 104, 105, 106], 'a read from the p field of the G record', [['ja[$i]=${BASH_REMATCH[3]}', 'ja[$i]=${BASH_REMATCH[2]}']]],
    ['AFT', [91, 92, 93, 94, 96, 97, 104, 105, 106], 'a never counted (grammar lines after gcn skipped)', [['if (st == 3) { a++; next }', 'if (st == 3) { next }']]],
];
// l3-g1 (PLAN-l3-v3 Part B G1, ADDENDA A8-A11): the --ablate mutants, >= 1 per row 107-112 plus every one that survived a
// review round until its row was sharpened (REVIEW-B1a-r1 / -r2, REVIEW-B1b-r1). Rows and reasons as measured by B1b and its
// reviewers (.handoff/w1223/l3-g1/evidence: B1b-r2/mutants.py, REVIEW-B1b-r2/run.py). All are EXACT. 5th field [row, regex]:
// the text that row FAILs with, so a build that is red for another cause (e.g. a shell error) is no kill.
const ABL_BASE = 'JRC=("${RC0[@]}"); JREC=("${REC0[@]}"); JDLT=("${DL0[@]}"); abl_judge';
const ABL_LEG = 'JRC=("${RC1[@]}"); JREC=("${REC1[@]}"); JDLT=("${DL1[@]}"); abl_judge';
export const ABM = [
    ['M-abl-E2', [107], 'FLAG missing on the ablated leg from run 3 on',
        [['[[ -n "$ABLATE" && $i == 1 ]]', '[[ -n "$ABLATE" && $i == 1 && $k -lt 3 ]]']],
        [107, /(T --require G \.\/driver\.js\/){2}$/m]],
    ['M-abl-both', [107, 112], 'FLAG on both legs',
        [['[[ -n "$ABLATE" && $i == 1 ]]', '[[ -n "$ABLATE" ]]']],
        [107, /8-options\/T --no-opt --require G/m]],
    ['M-abl-plain', [108, 109], 'each leg judged by the plain judge (ZERO = 0: the diff-mode multiset null control)',
        [['local ZERO=1; judge', 'local ZERO=0; judge']],
        [108, /kind\(s\) differ/m]],
    ['M-abl-dl1', [108], "the ablated leg judged with the base leg's deltas",
        [[ABL_LEG, ABL_LEG.replace('DL1', 'DL0')]],
        [108, /NO-VERDICT -- ablated: trace lost 1 GC line/m]],
    ['M-abl-dl0', [108], "the base leg judged with the ablated leg's deltas",
        [[ABL_BASE, ABL_BASE.replace('DL0', 'DL1')]],
        [108, /NO-VERDICT -- base: trace lost 1 GC line in run 1/m]],
    ['M-abl-note1', [108], "the ablated leg prints the base leg's notes",
        [['note_lines ablated "$NA"', 'note_lines ablated "$NB"']],
        [108, /young per run 4,5\/  SAME/m]],
    ['M-abl-note0', [108], "the base leg's notes dropped",
        [['"$YL0"; note_lines base "$NB"', '"$YL0"']],
        [108, /young per run 0,0\/  ablated: run 1 young 0.*  SAME -- /m]],
    ['M-abl-leg1', [109], 'the ablated leg not judged',
        [['abl_judge; VA=$JV', 'abl_judge; VA=OK']],
        [109, /DIFF -- ablation changed the window: base NONZERO -> ablated ZERO/m]],
    ['M-abl-rc1', [109], "the ablated leg judged with the base leg's exit codes",
        [[ABL_LEG, ABL_LEG.replace('RC1', 'RC0')]],
        [109, /ablated: driver exited 3 in run 1/m]],
    ['M-abl-rc0', [109], "the base leg judged with the ablated leg's exit codes",
        [[ABL_BASE, ABL_BASE.replace('RC0', 'RC1')]],
        [109, /base: driver exited 4 in run 2/m]],
    ['M-abl-zero', [110], '--ablate with --zero accepted',
        [['  [[ $ZERO == 0 ]] || die "--ablate and --zero cannot be combined (see --help)"\n', '']],
        [110, /--zero --ablate --no-opt \S+: 0\|VERDICT SAME/m]],
    ['M-abl-nodrv', [110], 'the ablate-mode "DRIVER not found" line dropped (the diff-mode text names a side)',
        [['  [[ -f "${POS[0]}" && -r "${POS[0]}" ]] || die "DRIVER not found (or not a readable file): ${POS[0]}"\n', '  :\n']],
        [110, /DRIVER \(base\) not found/m]],
    ['M-abl-range', [111], 'the range test of N dropped (V8 wraps 4294967756 to the default 460: a false SAME)',
        [[' && abl_fits "$t" "$n"', '']],
        [111, /size=4294967756 \S+: 0\|/m]],
    ['M-abl-u64', [111], 'the uint64 / size_t bound at 2^64 - 1 (V8 keeps the default from 2^63 on)',
        [['size_t:[0-9]*) m=9223372036854775807', 'size_t:[0-9]*) m=18446744073709551615']],
        [111, /--seed=9223372036854775808 \S+: 0\|/m]],
    ['M-abl-u32', [111], 'the uint bound one too high',
        [['m=4294967295', 'm=4294967296']],
        [111, /--u32=4294967296 \S+: 0\|/m]],
    ['M-abl-szt', [111], 'the size_t range dropped (every size_t N refused)',
        [['uint64:[0-9]*|size_t:[0-9]*)', 'uint64:[0-9]*)']],
        [111, /: 32(#0\|VERDICT SAME\|7\|1\|0\|1){2}#2\|VERDICT NO-VERDICT\|2\|0\|0\|0#0/m]],
    ['M-abl-neg', [111], 'every negative int refused',
        [['int:-*) m=2147483648 ;; int:*)', 'int:-*) return 1 ;; int:*)']],
        [111, /: 32#0\|VERDICT SAME\|7\|1\|0\|1#2\|VERDICT NO-VERDICT\|2\|0\|0\|0#0/m]],
    ['M-abl-under', [111], "`_` in the listed default's name not read as `-`",
        [['d=${ABL_DEF%%=*}; d="${d//_/-}${ABL_DEF:${#d}}"', 'd=$ABL_DEF']],
        [111, /--under-flag \S+: 2\|VERDICT NO-VERDICT\|2\|0\|0\| allocation-diff: --ablate takes --no-/m]],
    ['M-abl-H8', [107, 108, 109, 111], "FLAG's row found by name prefix (--opt reads --opt-x)",
        [['re="$nl%$ABL_KEY ([^$nl]+)$nl"', 're="$nl%$ABL_KEY[^ $nl]* ([^$nl]+)$nl"']],
        [111, /shows --opt-x/m]],
    ['M-abl-held', [107, 108, 109, 111, 112], 'the node is not asked whether FLAG took effect (abl_held returns 0)',
        [['  local a ad how="with it"\n', '  return 0; local a ad how="with it"\n']],
        [111, /--ablate --no-inert \S+: 0\|/m]],
    ['M-abl-H4', [112], 'the read with FLAG gets only the first --v8-flags token',
        [['abl_row "$1" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} "$2"', 'abl_row "$1" ${V8_EXTRA[@]+"${V8_EXTRA[0]}"} "$2"']],
        [112, /8-options\/--expose-gc --max-inlined-bytecode-size=0 --v8-options/m]],
    ['M-abl-noop', [111], 'the no-op test of an integer FLAG dropped',
        [['if [[ "$n" == "$m" ]]; then is=noop; else is=on; fi', 'is=on']],
        [111, /size=460 \S+: 0\|/m]],
    ['M-abl-pct', [107, 108, 109, 111, 112], 'the default rows printed without their `%`',
        [['{ print "%" p " "', '{ print p " "']],
        [111, /lists no default for --max-inlined/m]],
];
// the --d8 mutants (rows D8_FROM..C) have their own table, file and pool: test/allocation-diff-d8.test.mjs
export const MUTANTS = [...B2, ...NEW, ...S1M, ...ABM];
for (const m of ABM) EXACT.add(m[0]);
export const NONROOT = new Set(['B2h']);

// R8 drops the script's own trap rm: the self-test row 55 run with TMPDIR unset then leaves /tmp/allocation-diff.XXXXXX
// behind (two such dirs from the B2 mutant runs were found in /tmp). R8 therefore runs ALONE, after every other
// self-test of its file has settled, under the PATH-first logging mktemp shim (launch shim = true): exactly the paths
// its mktemp calls created are removed, never another run's /tmp entry (B3 review r1 nit: the cross-run race).
// The other mutant files may run beside it: the leak check reads the shim's log only, so it cannot see their temp paths.
export const EXCL = new Set(['R8']);

// --- exit wiring (Y6, B2 review): a self-test whose row FAILs must exit non-zero. EW1 flips ONE canned expectation (row
// 59's -h grep count 1 -> 9); EWa (Y6: the self-test's return code dropped) and EWb (the summary ignoring fails) break
// the wiring on top of EW1 and must make the row's assertion throw.
const EW1 = ['"2|allocation-diff.sh --|1|1"', '"2|allocation-diff.sh --|1|9"'];
export const EW = [
    ['EW1-one-expectation-flipped', [EW1]],
    ['EWa-Y6-self-test-rc-dropped', [EW1, ['if self_test; then FINAL=1; exit 0; else FINAL=1; exit 1; fi', 'self_test || true; FINAL=1; exit 0']]],
    ['EWb-summary-ignores-fails', [EW1, ['if [[ $fails -eq 0 && $oks -gt 0 ]]; then', 'if [[ $oks -gt 0 ]]; then']]],
];
// Y7 (B2 review): the self-test's EXIT trap no longer removes its own temp dir (the self-test itself stays green)
export const Y7 = ['Y7-self-test-trap-rm-dropped', [['rm -rf \\"\\$ST_D\\"; ', '']]];

// Which file runs which mutant: every id of MUTANTS is in exactly ONE list. The split is by the number of self-tests:
// allocation-diff.test.mjs gets fewer mutants, because its other rows cost time too.
export const LISTS = {
    'allocation-diff.test.mjs': [
        'M1 M2 M3 M4 M5 M6 M7 M8 M9 M9b M10b M12 M13 M14 M15 M16 M17 M18 M19 M20 W1 W2 W3 W4 W5 S1 J1 J2 J3 J4 J5 K1 K2',
        'K3 E1 E2 E3 E4 E5 E6 E7 G1 G2 G3 G5 G6 G7 G8 G9 G12 R1 R4 N1 N2 N3 P1 H1 H2 M10',
    ].join(' ').split(' '),
    'allocation-diff-t2.test.mjs': [
        'R8 F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 D1 D2 D3 M11 B2h D4 D5 D6 N1p V1 V2 V3 M-env-off M-preten-pin M-preten-arm',
        'M-r6-arm M-r26 M-r8 M-r8o M-worker M-znc-ms M-znc-off M-znc-run2 M-znc-last M-zline-old M-zline-new M-order',
        'M-jeq-noreset M-il-drop M-il-young M-il-one ad-noanch SM1 SM2 SM3 SM3b SM4 SM5 S1-M4 S1-M7 S1-M12 DLA DLB JD0',
        'JA0 JAP AFT M-abl-E2 M-abl-both M-abl-plain M-abl-dl1 M-abl-dl0 M-abl-note1 M-abl-note0 M-abl-leg1 M-abl-rc1',
        'M-abl-rc0 M-abl-zero M-abl-nodrv M-abl-range M-abl-u64 M-abl-u32 M-abl-szt M-abl-neg M-abl-under M-abl-H8',
        'M-abl-held M-abl-H4 M-abl-noop M-abl-pct',
    ].join(' ').split(' '),
};
// what is wrong with LISTS for the mutant ids of the table: [] = each id is in exactly one list, once, and no list names another id
export function listProblems(ids, lists) {
    const bad = [];
    for (const id of ids) {
        const inn = Object.keys(lists).filter((f) => lists[f].includes(id));
        if (inn.length !== 1) bad.push(`${id}: in ${inn.length} lists${inn.map((f) => ' ' + f).join('')}`);
    }
    for (const [f, l] of Object.entries(lists)) {
        l.forEach((id, i) => {
            if (!ids.includes(id)) bad.push(`${id}: in the list of ${f}, not in the table`);
            if (l.indexOf(id) !== i) bad.push(`${id}: twice in the list of ${f}`);
        });
    }
    return bad;
}
// the ids whose tests a file made (mutantPool's `registered`) = its list; url = the file's import.meta.url
export function assertRegistered(url, registered, lists = LISTS) {
    const file = basename(fileURLToPath(url));
    assert.ok(lists[file], `${file} has no list`);
    assert.deepEqual([...registered].sort(), [...lists[file]].sort(), `${file} registered other mutants than its list says`);
}

// The self-tests of one test file: ids = its list, base = its unmutated copy, others = more runs of the pool (lazy, like base),
// extra = more [name, edits] variants (EW, Y7), nulFor(name) = the NUL shim dir a mutant needs, or null, and nbase = the
// unmutated copy under that shim. All are launched together by the FIRST test that needs one (so a --test-name-pattern run
// that selects none spawns none).
export function mutantPool({ ids, base, others: more = [], extra = [], nulFor = () => null, nbase = null }) {
    const mine = MUTANTS.filter((m) => ids.includes(m[0]));
    const registered = [];
    let KILLS = null; let EXTRA = null;
    function kills() {
        if (KILLS) return KILLS;
        const others = [base, ...more].map((f) => f());   // nbase too: R8 still runs alone after every other self-test
        KILLS = mine.map(([name, , , edits]) => {
            if (EXCL.has(name)) return null;
            const p = launch(name, edits, false, nulFor(name)); p.catch(() => {}); others.push(p); return p;
        });
        EXTRA = extra.map(([name, edits]) => { const p = launch(name, edits); p.catch(() => {}); others.push(p); return p; });
        const settled = Promise.allSettled(others);
        mine.forEach(([name, , , edits], i) => {
            if (!EXCL.has(name)) return;
            KILLS[i] = (async () => {
                await settled;
                const r = await launch(name, edits, true);
                assert.ok(r.logged.length > 0, `${name}: the logging mktemp shim saw no call (not on PATH?)`);
                return r;
            })();
            KILLS[i].catch(() => {});
        });
        return KILLS;
    }
    function register() {
        mine.forEach(([name, rows, desc, , why], i) => {
            const sk = skip || (NONROOT.has(name) && ROOTUSER ? 'euid 0 reads a 0300 dir: the guard never fires' : false);
            test(`allocation-diff --self-test MUST FAIL on mutant ${name} (${desc}) at row(s) ${rows.join(',')}`, { skip: sk }, async (t) => {
                const r = await kills()[i];
                if (r.logged) t.diagnostic(`${name}: removed the ${r.logged.length} logged mktemp path(s), ${r.leaked.length} left outside its dir: ${r.leaked.join(' ')}`);
                judgeKill(name, r, rows, EXACT.has(name), why);
            });
            test(`allocation-diff mutant ${name}: revert check (the unmutated copy fails the same kill assertion)`, { skip }, async () => {
                const r = await (nulFor(name) ? nbase() : base());   // a NUL mutant under the shim reverts against the shimmed copy
                judgeRevert(name, r, rows);
            });
            registered.push(name);
        });
    }
    return { register, registered, extras() { kills(); return EXTRA; } };
}
