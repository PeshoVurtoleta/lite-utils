// test/ibd-names.test.mjs -- inlining-budget-diff: WHOLE_AWK, the scan that refuses a trace in which a raw function
// name can stand in for V8's own lines (ibd-names PLAN RULES R1-R4 + ADDENDUM A1 R7; PRINT-SITES.md; T0-HANDBACK.md).
// Three parts. CANNED: the program, extracted from src/inlining-budget-diff.sh, run in awk on hand-written traces.
// MUTANTS: one text edit of that program each, killed by one canned row with an exact answer; a planted syntax
// error is the control (it must read as a crash, never as a kill). LIVE: real nodes; every row first proves that the
// line it is about stands at a line start in the trace. Every expectation is derived from the rules and the measured
// print forms, never from a run of the build under test.
// S14 (ibd-token): text after a `- target:` end, and a reason holding `x> y` in the off, recompilation, Cannot consider
// and FeedbackCell forms. V8 never prints `>` there, so each is refused. Regression pins: WHOLE_AWK is unchanged by
// ibd-token; the teeth are the W23 mutants, one per row.
// ibd-longname changes WHOLE_AWK: every line over 36 bytes that starts INLINE / SKIP is a column line, whatever byte
// 38
// is. S9.outside-long (a 40 byte name outside every unit) read clean before; mutant W24 puts the old test back.
// IBD_ROOT=<path> runs the live TOOL rows against another build (must-fail proof: the frozen 9d411a3 root).
// NODES under CSDL_NODES_DIR (default <repo>/.handoff/nodes), v26.8.2 at /opt/homebrew/bin/node (IBD_NODE_2682).
// A node that is not there is a NAMED skip; with none of them the PATH node is the one column. IBD_AWK picks the awk.
// Spawns: capSync only (test/spawn-cap.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', 'src', 'inlining-budget-diff.sh');
const ROOT = process.env.IBD_ROOT || join(HERE, '..', 'inlining-budget-diff.sh');
const AWK = process.env.IBD_AWK || 'awk';
const AWK_CAP = 60000;
const NODE_CAP = 60000;
const TOOL_CAP = 200000;
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;

const ENV = { ...process.env };
for (const k of ['NODE', 'NODE_OPTIONS', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'ME']) delete ENV[k];
ENV.NODE_V8_COVERAGE = undefined;   // not a delete: node's child_process re-inserts a missing NODE_V8_COVERAGE key

function priv() { return mkdtempSync(join(tmpdir(), 'ibdn-')); }
function rm(d) { rmSync(d, { recursive: true, force: true }); }

// ---- the program under test ---------------------------------------------------------------------------------------
function extract() {
    const lines = readFileSync(SRC, 'utf8').split('\n');
    const opens = lines.map((l, i) => (l === "WHOLE_AWK='" ? i : -1)).filter((i) => i >= 0);
    assert.equal(opens.length, 1, `lines equal to WHOLE_AWK=' in ${SRC}`);
    const end = lines.indexOf("'", opens[0] + 1);
    assert.ok(end > opens[0], `no closing quote line after WHOLE_AWK=' in ${SRC}`);
    return lines.slice(opens[0] + 1, end).join('\n') + '\n';
}

// ---- canned data --------------------------------------------------------------------------------------------------
// `@@ id|tier|answer` then the trace. Answer: `clean`, or `N:Ck` = "line N <cause k>". Markers: <ESC>, <CR>, <G> (the
// glyph U+26A1), <P30>name</P30> (the name left-aligned in a 30 column field).
const CAUSE = {
    C1: 'ends as a V8 line that holds a function name, but does not start as one',
    C2: 'starts as a V8 line that holds a function name, but does not end as V8 ends it',
    C3: 'holds more function names than V8 prints there',
    C4: 'is an inlining decision outside every compile record',
};
const answer = (s) => (s === 'clean' ? s : `line ${s.split(':')[0]} ${CAUSE[s.split(':')[1]]}`);

const CANNED = String.raw`
@@ S2.opt|turbo|clean
[marking 0x1 <JSFunction host (sfi = 0x2)> for optimization to TURBOFAN_JS, ConcurrencyMode::kConcurrent, reason: hot]
[marking 0x1 <JSFunction host (sfi = 0x2)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent]
[marking 0x1 <JSFunction host (sfi = 0x2)> for optimized recompilation because --always-turbofan]
[marking 0x1 <JSFunction (sfi = 0x2)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: hot and stable]
[manually marking 0x1 <JSFunction host (sfi = 0x2)> for optimization to TURBOFAN_JS, ConcurrencyMode::kConcurrent]
[disabled optimization for 0x1 <SharedFunctionInfo host>, reason: Optimization is disabled]
[completed optimizing 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS)]
[evicting optimized code marked for deoptimization (dependency change) for host]
@@ S2.cr|turbo|clean
[marking 0x1 <JSFunction host (sfi = 0x2)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent]<CR>
@@ S2.turbo|turbo|clean
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Considering 0x3 {0x4 <SharedFunctionInfo leaf>} for inlining with 0x5 {0x6 <FeedbackVector[1]>}
Cannot consider 0x3 {0x4 <FeedbackCell[many closures]>} for inlining (no feedback vector)
Cannot consider 0x3 {0x4 <FeedbackCell[one closure]>} for inlining (no feedback vector)
Cannot consider 0x3 {0x4 <SharedFunctionInfo leaf>} for inlining (no bytecode)
Cannot consider 0x3 {0x4 <SharedFunctionInfo leaf>} for inlining (reason: function is too big)
Cannot consider 0x3 {0x4 <SharedFunctionInfo leaf>} for inlining with <FeedbackVector> (no feedback vector)
Not considering 0x3 {0x4 <SharedFunctionInfo leaf>} for inlining (feedback vector changed)
Not considering call site #12:JSCall, because of recursive inlining
1 candidate(s) for inlining:
- candidate: JSCall node #12 with frequency unknown, 1 target(s):
- candidate: JSCall node #13 with frequency 1, has_heapnum_param:1, 1 target(s):
  - target: 0x3 {0x4 <SharedFunctionInfo leaf>}, bytecode size: 84
  - target: 0x3 {0x4 <SharedFunctionInfo leaf>}, bytecode size: 84, existing opt code's inlined bytecode size: 12
  - target: 0x3 {0x4 <SharedFunctionInfo leaf>}, no bytecode
Not inlining 0x3 {0x4 <SharedFunctionInfo leaf>} into 0x1 {0x2 <SharedFunctionInfo host>} because source is missing.
Not inlining 0x3 {0x4 <SharedFunctionInfo leaf>} because callee is a class constructor
Inlining small function(s) at call site #12:JSCall
Inlining 0x3 {0x4 <SharedFunctionInfo leaf>} into 0x1 {0x2 <SharedFunctionInfo host>}
Inlining 0x3 {0x4 <SharedFunctionInfo leaf>} into 0x1 {0x2 <SharedFunctionInfo host>} (inside try-block)
Inlining 0x3 {0x4 <SharedFunctionInfo>} into 0x1 {0x2 <SharedFunctionInfo host>}
Inlinee contains 1 calls without local exception handler; linking to surrounding exception handler.
Budget used: 84/920 -- 1 candidate(s) for inlining:
Considering wasm function [0] add of module 0x7 for inlining
Considering Wasm function [0] add of module 0x7 for inlining
- not inlining: function body contains unsupported instructions
[completed compiling 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS) - took 0.011, 0.527, 0.004 ms]
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV) OSR, mode: ConcurrencyMode::kSynchronous]
[completed compiling 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV) OSR - took 0.000, 0.120, 0.042 ms]
@@ S2.maglev|maglev|clean
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
== Inlining 0x3 <SharedFunctionInfo leaf>
== Inlining 0x3 <SharedFunctionInfo>
  greedy inlining 0x3 {0x4 <SharedFunctionInfo leaf>}: small function, skipping max-depth
  greedy inlining 0x3 {0x4 <SharedFunctionInfo leaf>}: small function with heap number inputs
  cannot inline 0x3 {0x4 <SharedFunctionInfo leaf>}: big function, size (84) >= max-size (27)
  cannot inline 0x3 {0x4 <SharedFunctionInfo leaf>}: exceeds bytecode limit
  cannot inline 0x3 {0x4 <SharedFunctionInfo leaf>}: inlining depth (2) >= max-depth (2)
  cannot inline 0x3 {0x4 <SharedFunctionInfo leaf>}: use unsupported NewTargetOrGenerator register
  cannot inline 0x3 {0x4 <SharedFunctionInfo leaf>}: 24
  considering 0x3 {0x4 <SharedFunctionInfo leaf>} for inlining
Considering for inlining 1 : 0x3 {0x4 <SharedFunctionInfo leaf>} score:1.5
  non-eager inlining 0x3 {0x4 <SharedFunctionInfo leaf>}
> generated 16 nodes. small_budget += 84 ~~> 84
> Main budget exhausted (940 > 920)
>> Small budget exhausted (90 > 80)
> Does not have heapnum in/out. Uses: {n13}
Begin compiling method ul > li using Maglev
Finished compiling method a>b using Maglev
[completed compiling 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV) - took 0.001, 2.011, 0.023 ms]
@@ S2.ml|maglev|clean
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
[ML:7] == Inlining 0x3 <SharedFunctionInfo leaf>
[ML:7]   cannot inline 0x3 {0x4 <SharedFunctionInfo leaf>}: 24
[TLV:3] == Inlining 0x3 <SharedFunctionInfo leaf>
[completed compiling 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV) - took 0.001, 2.011, 0.023 ms]
@@ S3.mark|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[marking 0x1 <JSFunction ho
@@ S3.begin|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[compiling method 0x1 <JSFunction ho
@@ S3.end|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[completed compiling 0x1 <JSFunction ho
@@ S3.off|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[disabled optimization for 0x1 <SharedFunctionInfo ho
@@ S3.fn|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[completed optimizing 0x1 <JSFunction ho
@@ S3.inl|maglev|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
== Inlining 0x3 <SharedFunctionInfo le
@@ S3.wasm|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Considering wasm function [0] ad
@@ S3.considering-turbo|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Considering 0x3 {0x4 <SharedFunctionInfo le
@@ S3.cannot-consider|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Cannot consider 0x3 {0x4 <SharedFunctionInfo le
@@ S3.not-considering|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Not considering 0x3 {0x4 <SharedFunctionInfo le
@@ S3.target|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
  - target: 0x3 {0x4 <SharedFunctionInfo le
@@ S3.inlining|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Inlining 0x3 {0x4 <SharedFunctionInfo le
@@ S3.inlining-into|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Inlining 0x3 {0x4 <SharedFunctionInfo a>}
@@ S3.inlining-end|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Inlining 0x3 {0x4 <SharedFunctionInfo a>} into 0x1 {0x2 <SharedFunctionInfo ho
@@ S3.not-inlining|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Not inlining 0x3 {0x4 <SharedFunctionInfo le
@@ S3.greedy|maglev|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
  greedy inlining 0x3 {0x4 <SharedFunctionInfo le
@@ S3.cannot-inline|maglev|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
  cannot inline 0x3 {0x4 <SharedFunctionInfo le
@@ S3.cannot-inline-end|maglev|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
  cannot inline 0x3 {0x4 <SharedFunctionInfo a>}: x>
@@ S3.considering-maglev|maglev|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
  considering 0x3 {0x4 <SharedFunctionInfo le
@@ S3.non-eager|maglev|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
  non-eager inlining 0x3 {0x4 <SharedFunctionInfo le
@@ S3.for-inlining|maglev|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
Considering for inlining 1 : 0x3 {0x4 <SharedFunctionInfo le
@@ S3.other|maglev|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
some newer line 0x3 {0x4 <SharedFunctionInfo le
@@ S4.marking|turbo|2:C1
[marking 0x1 <JSFunction a (sfi = 0x2)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent]
b (sfi = 0x3)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent]
@@ S4.target|turbo|1:C1
b (sfi = 0x3)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
@@ S4.reason|turbo|1:C1
b>, reason: Optimization is disabled]
@@ S4.module|turbo|1:C1
b of module 0x7 for inlining
@@ S4.two|turbo|2:C1
[marking 0x1 <JSFunction a (sfi = 0x2)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent]
b (sfi = 0x3)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent]
c (sfi = 0x4)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent]
@@ S4.glued-ctl|turbo|clean
text[marking 0x1 <JSFunction host (sfi = 0x2)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent]
@@ S4.glued-cut|turbo|1:C2
text[marking 0x1 <JSFunction ho
@@ S4.sfi-ctl|turbo|clean
b (sfi
@@ S5.gt|turbo|2:C1
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
b>
@@ S5.brace|maglev|2:C1
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
b>}: x
@@ S5.try|turbo|2:C1
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
TRY b>} for inlining (no bytecode)
@@ S5.gt-outside|turbo|clean
b>
@@ S5.brace-outside|maglev|clean
b>}: x
@@ S6.sfi|maglev|2:C3
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
== Inlining 0x1 <SharedFunctionInfo x>} into 0x1 {0x2 <SharedFunctionInfo ghost>
@@ S6.jsfunction|turbo|1:C3
[marking 0x1 <JSFunction x (sfi = 0x3)> (sfi = 0x2)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent]
@@ S6.three|turbo|2:C3
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Inlining 0x3 {0x4 <SharedFunctionInfo a>} into 0x1 {0x2 <SharedFunctionInfo b <SharedFunctionInfo c>}
@@ S6.sfi-in-decision|maglev|2:C3
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
  cannot inline 0x3 {0x4 <SharedFunctionInfo a>}: x (sfi = 0x2)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent]
@@ S6.ctl|turbo|clean
[marking 0x1 <JSFunction a (b) (sfi = 0x2)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent]
[marking 0x1 <JSFunction a {b} (sfi = 0x2)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent]
[compiling method 0x1 <JSFunction x => y (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Considering 0x3 {0x4 <SharedFunctionInfo a (b)>} for inlining with 0x5 {0x6 <FeedbackVector[1]>}
Considering 0x3 {0x4 <SharedFunctionInfo a {b}>} for inlining with 0x5 {0x6 <FeedbackVector[1]>}
Inlining 0x3 {0x4 <SharedFunctionInfo x => y>} into 0x1 {0x2 <SharedFunctionInfo ul > li>}
@@ S7.between|turbo|2:C4
[marking 0x1 <JSFunction a (sfi = 0x3)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: x]
Cannot consider 0x1 {0x2 <SharedFunctionInfo host>} for inlining (no feedback vector)
[marking 0x1 <JSFunction b (sfi = 0x3)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: x]
@@ S7.inlining|turbo|1:C4
Inlining 0x3 {0x4 <SharedFunctionInfo leaf>} into 0x1 {0x2 <SharedFunctionInfo host>}
@@ S7.not-inlining|turbo|1:C4
Not inlining 0x3 {0x4 <SharedFunctionInfo leaf>} because callee is a class constructor
@@ S7.not-considering|turbo|1:C4
Not considering 0x3 {0x4 <SharedFunctionInfo leaf>} for inlining (feedback vector changed)
@@ S7.eq|maglev|1:C4
== Inlining 0x1 <SharedFunctionInfo host>
@@ S7.greedy|maglev|1:C4
  greedy inlining 0x3 {0x4 <SharedFunctionInfo leaf>}: small function, skipping max-depth
@@ S7.cannot-inline|maglev|1:C4
  cannot inline 0x3 {0x4 <SharedFunctionInfo leaf>}: 24
@@ S7.in-unit|turbo|clean
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Cannot consider 0x1 {0x2 <SharedFunctionInfo host>} for inlining (no feedback vector)
@@ S7.driver|maglev|clean
Cannot consider that
SKIP  x
@@ S8.aborted|turbo|3:C4
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[aborted optimizing 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS) because: x]
Cannot consider 0x1 {0x2 <SharedFunctionInfo host>} for inlining (no feedback vector)
@@ S8.completed|turbo|3:C4
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[completed compiling 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS) - took 0.001, 0.100, 0.001 ms]
Cannot consider 0x1 {0x2 <SharedFunctionInfo host>} for inlining (no feedback vector)
@@ S8.reopened|turbo|clean
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[completed compiling 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS) - took 0.001, 0.100, 0.001 ms]
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Cannot consider 0x1 {0x2 <SharedFunctionInfo host>} for inlining (no feedback vector)
@@ S8.after-text|turbo|clean
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[completed compiling 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS) - took 0.001, 0.100, 0.001 ms]
<b>
@@ S9.column|maglev|clean
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
<ESC>[90m[ML:1] <ESC>[0m<ESC>[91m<G> SKIP   <ESC>[0m<ESC>[96m<P30>x>}</P30><ESC>[0m big function<ESC>[0m
@@ S9.column-try|maglev|clean
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
<ESC>[90m[ML:1] <ESC>[0m<ESC>[93m<G> TRY    <ESC>[0m<ESC>[96m<P30>x>}</P30><ESC>[0m Score: 0.01<ESC>[0m
@@ S9.column-push|maglev|clean
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
<ESC>[90m[ML:1] <ESC>[0m<ESC>[93m<G> PUSH   <ESC>[0m<ESC>[96m<P30>x>}</P30><ESC>[0m Score: 0.01<ESC>[0m
@@ S9.outside|maglev|1:C4
<ESC>[90m[ML:1] <ESC>[0m<ESC>[92m<G> INLINE <ESC>[0m<ESC>[96m<P30>ghost</P30><ESC>[0m <ESC>[0m
@@ S9.outside-skip|maglev|1:C4
SKIP   <P30>host</P30> big function
@@ S9.outside-long|maglev|1:C4
<ESC>[90m[ML:1] <ESC>[0m<ESC>[92m<G> INLINE <ESC>[0m<ESC>[96maaaaaaaaaabbbbbbbbbbccccccccccdddddddddd<ESC>[0m <ESC>[0m
@@ S9.outside-turbo|turbo|clean
SKIP   <P30>host</P30> big function
@@ S12.a-skip|maglev|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
SKIP   aaaaaaaaaabbbbbbbbbbcccccccccc
@@ S12.a-inline|maglev|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
INLINE aaaaaaaaaabbbbbbbbbbcccccccccc
@@ S12.a-colour|maglev|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
<ESC>[90m[ML:1] <ESC>[0m<ESC>[91m<G> SKIP   <ESC>[0m<ESC>[96maaaaaaaaaabbbbbbbbbbcccccccccc
@@ S12.a-reason|maglev|clean
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
SKIP   aaaaaaaaaabbbbbbbbbbcccccccccc big function
@@ S12.a-turbo|turbo|clean
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
SKIP   aaaaaaaaaabbbbbbbbbbcccccccccc
@@ S12.b-text|maglev|3:C1
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
[ML:1]           Generated 16 nodes. regular_budget += 84 ~~> 84
hello
@@ S12.b-tlv|maglev|3:C1
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
[TLV:1]           Generated 16 nodes. regular_budget += 84 ~~> 84
hello
@@ S12.b-forged|maglev|3:C1
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
<ESC>[90m[ML:1] <ESC>[0m<ESC>[93m<G> TRY    <ESC>[0m<ESC>[96m<P30>leaf</P30><ESC>[0m Score: 0.01<ESC>[0m
Cannot consider 0x1 {0x2 <SharedFunctionInfo host>} for inlining (no feedback vector)
@@ S12.b-unprefixed|maglev|clean
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
hello
@@ S12.b-bare|maglev|clean
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
---------------------------------------------------
Begin compiling method host using Maglev
[ML:1]           Generated 16 nodes. regular_budget += 84 ~~> 84
---------------------------------------------------
Finished compiling method host using Maglev
[completed compiling 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV) - took 0.001, 2.011, 0.023 ms]
@@ S12.b-turbo|turbo|clean
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[ML:1]           Generated 16 nodes. regular_budget += 84 ~~> 84
hello
@@ S12.stale|maglev|clean
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
[ML:1]           Generated 16 nodes. regular_budget += 84 ~~> 84
[completed compiling 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV) - took 0.001, 2.011, 0.023 ms]
[compiling method 0x1 <JSFunction run (sfi = 0x3)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
hello
@@ R.b|turbo|1:C2
[marking 0x1 <JSFunction a>} for inlining with 0x1 {0x2 <FeedbackVector[1]>}
Cannot consider 0x1 {0x2 <SharedFunctionInfo host>} for inlining (no feedback vector)
b (sfi = 0x3)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: hot and stable]
@@ R.e1|turbo|1:C2
[marking 0x1 <JSFunction a
[compiling method 0x1 <JSFunction ghost (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[completed compiling 0x1 <JSFunction ghost (sfi = 0x2)> (target TURBOFAN_JS) - took 0.001, 0.100, 0.001 ms]
b (sfi = 0x3)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: hot and stable]
@@ R.g|maglev|4:C1
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
== Inlining 0x3 <SharedFunctionInfo a>
== Inlining 0x1 <SharedFunctionInfo host>
b>
@@ R.i1|maglev|4:C1
[compiling method 0x1 <JSFunction other (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
  cannot inline 0x3 {0x4 <SharedFunctionInfo a>}: x
  cannot inline 0x1 {0x2 <SharedFunctionInfo host>}: maximum inlining ids
b>}: it has not been compiled/run with feedback yet
@@ R.n2|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Cannot consider 0x3 {0x4 <SharedFunctionInfo a
[aborted 0x1
b>} for inlining (no feedback vector)
@@ R.residual|turbo|clean
[marking 0x1 <JSFunction a (sfi = 0x2)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: x]
[compiling method 0x1 <JSFunction ghost (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[completed compiling 0x1 <JSFunction ghost (sfi = 0x2)> (target TURBOFAN_JS) - took 0.001, 0.100, 0.001 ms]
[marking 0x1 <JSFunction b (sfi = 0x3)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent]
@@ S13.mark|maglev|2:C2
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
[marking 0x1 <JSFunction a (sfi = 0x2)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent] x
@@ S13.reason|maglev|2:C2
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
[marking 0x1 <JSFunction a (sfi = 0x2)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: a> b]
@@ S13.begin|maglev|2:C2
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous] x
@@ S13.end|maglev|2:C2
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
[completed compiling 0x1 <JSFunction h (sfi = 0x2)> (target MAGLEV) - took 1, 1, 1 ms] x
@@ S13.off|maglev|2:C2
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
[disabled optimization for 0x1 <SharedFunctionInfo a>, reason: y] x
@@ S13.inl|maglev|2:C2
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
== Inlining 0x3 <SharedFunctionInfo a> x
@@ S13.wasm|turbo|2:C2
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Considering wasm function [0] f of module 0x7 for inlining x
@@ S13.considering-turbo|turbo|2:C2
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Considering 0x3 {0x4 <SharedFunctionInfo a>} for inlining with 0x5 {0x6 <FeedbackVector[1]>} x
@@ S13.considering-maglev|maglev|2:C2
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
  considering 0x3 {0x4 <SharedFunctionInfo a>} for inlining x
@@ S13.non-eager|maglev|2:C2
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
  non-eager inlining 0x3 {0x4 <SharedFunctionInfo a>} x
@@ S13.not-inlining|turbo|2:C2
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Not inlining 0x3 {0x4 <SharedFunctionInfo a>} because x>
@@ S13.greedy|maglev|2:C2
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
  greedy inlining 0x3 {0x4 <SharedFunctionInfo a>}: small function x>
@@ S13.for-inlining|maglev|2:C2
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
Considering for inlining 1 : 0x3 {0x4 <SharedFunctionInfo a>} score:1>
@@ S13.cannot-consider|turbo|2:C2
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Cannot consider 0x3 {0x4 <SharedFunctionInfo a>} for inlining (no bytecode) x
@@ S13.begin-finished|maglev|clean
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
Begin compiling method x>} using Maglev
Finished compiling method x>} using Maglev
@@ S13.bailout|turbo|3:C4
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[bailout end. took 0.100 ms]
Cannot consider 0x3 {0x4 <SharedFunctionInfo a>} for inlining (no bytecode)
@@ S13.bracket|maglev|clean
[compiling method 0x1 <JSFunction h (sfi = 0x2)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
[ML:1]   Generated 1 nodes.
[evicting optimized code marked for deoptimization (dependency change) for h]
@@ S14.target|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
  - target: 0x3 {0x4 <SharedFunctionInfo a>}, bytecode size: 84 x>
@@ S14.off-reason|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[disabled optimization for 0x1 <SharedFunctionInfo a>, reason: x> y]
@@ S14.recompile-reason|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[marking 0x1 <JSFunction a (sfi = 0x2)> for optimized recompilation because x> y]
@@ S14.cannot-reason|turbo|2:C2
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Cannot consider 0x3 {0x4 <SharedFunctionInfo a>} for inlining (x> y)
@@ S14.cell-reason|turbo|2:C1
[compiling method 0x1 <JSFunction host (sfi = 0x2)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
Cannot consider 0x3 {0x4 <FeedbackCell[one closure]>} for inlining (x> y)
`;

// `id :: from :: to :: killing row :: the mutant's answer on that row`. from occurs exactly once in the program;
// <NL> is a newline. R.residual above pins one form of the limit that -h states (`Not excluded:`).
const MUTANTS = String.raw`
W1.mark :: function whole(k, s) { :: function whole(k, s) { if (k == "mark") return 1 :: S3.mark :: clean
W1.begin :: function whole(k, s) { :: function whole(k, s) { if (k == "begin") return 1 :: S3.begin :: clean
W1.end :: function whole(k, s) { :: function whole(k, s) { if (k == "end") return 1 :: S3.end :: clean
W1.off :: function whole(k, s) { :: function whole(k, s) { if (k == "off") return 1 :: S3.off :: clean
W1.fn :: function whole(k, s) { :: function whole(k, s) { if (k == "fn") return 1 :: S3.fn :: clean
W1.inl :: function whole(k, s) { :: function whole(k, s) { if (k == "inl") return 1 :: S3.inl :: clean
W1.wasm :: function whole(k, s) { :: function whole(k, s) { if (k == "wasm") return 1 :: S3.wasm :: clean
W1.Considering :: function whole(k, s) { :: function whole(k, s) { if (k == "Considering") return 1 :: S3.considering-turbo :: clean
W1.Cannot-consider :: function whole(k, s) { :: function whole(k, s) { if (k == "Cannot consider") return 1 :: S3.cannot-consider :: clean
W1.Not-considering :: function whole(k, s) { :: function whole(k, s) { if (k == "Not considering") return 1 :: S3.not-considering :: clean
W1.target :: function whole(k, s) { :: function whole(k, s) { if (k == "- target:") return 1 :: S3.target :: clean
W1.Inlining :: function whole(k, s) { :: function whole(k, s) { if (k == "Inlining") return 1 :: S3.inlining :: clean
W1.Not-inlining :: function whole(k, s) { :: function whole(k, s) { if (k == "Not inlining") return 1 :: S3.not-inlining :: clean
W1.greedy :: function whole(k, s) { :: function whole(k, s) { if (k == "greedy inlining") return 1 :: S3.greedy :: clean
W1.cannot-inline :: function whole(k, s) { :: function whole(k, s) { if (k == "cannot inline") return 1 :: S3.cannot-inline :: clean
W1.considering :: function whole(k, s) { :: function whole(k, s) { if (k == "considering") return 1 :: S3.considering-maglev :: clean
W1.non-eager :: function whole(k, s) { :: function whole(k, s) { if (k == "non-eager inlining") return 1 :: S3.non-eager :: clean
W1.for-inlining :: function whole(k, s) { :: function whole(k, s) { if (k ~ /^Considering for/) return 1 :: S3.for-inlining :: clean
W1.other :: return s ~ />[}]/<NL>} :: return 1<NL>} :: S3.other :: clean
W1.cannot-inline-end :: return s ~ />[}]: / && s ~ /[^>}]$/ :: return s ~ />[}]: / :: S3.cannot-inline-end :: clean
W1.Inlining-into :: return s ~ />[}] into 0x[0-9a-f]+ [{]0x[0-9a-f]+ <SharedFunctionInfo/ && :: return :: S3.inlining-into :: clean
W1.Inlining-end ::  && s ~ />[}]( \(inside try-block\))?$/ ::  :: S3.inlining-end :: clean
W2 :: |optimized recompilation because [^<>]* ::  :: S2.opt :: 3:C2
W3 :: no("holds more function names than V8 prints there") :: u = u :: S6.sfi :: clean
W3d :: > (s ~ /^\[/) || :: > 1 || :: S6.sfi-in-decision :: clean
W3b :: ? 2 : 1) :: ? 2 : 2) :: S6.sfi :: clean
W4 :: function orphan(s) { :: function orphan(s) { return 0 :: S4.marking :: clean
W5 :: return s ~ />[}]/ || s ~ />$/ :: return 0 :: S5.gt :: clean
W5b :: if (!u || (tier :: if ((tier :: S5.gt-outside :: 1:C1
W5c :: (tier == "maglev" && s ~ /^[^A-Za-z=]*(INLINE :: (s ~ /^[^A-Za-z=]*(INLINE :: S5.try :: clean
W5d :: SKIP|TRY|PUSH :: SKIP|PUSH :: S9.column-try :: 2:C1
W5e :: SKIP|TRY|PUSH :: SKIP|TRY :: S9.column-push :: 2:C1
W6 :: k == "" && match(s, :: 0 && match(s, :: S4.glued-ctl :: 1:C1
W7 :: && d ~ /^(Inlining 0x| :: && 0 && d ~ /^(Inlining 0x| :: S7.between :: clean
W7b :: index(d, "SharedFunctionInfo") :: 1 :: S7.driver :: 1:C4
W8 :: if (col || ( :: if (( :: S9.outside-skip :: clean
W24 :: length(d) > 36) :: length(d) > 36 && substr(d, 38, 1) ~ /^ ?$/) :: S9.outside-long :: clean
W9a :: (completed compiling|aborted|bailout) :: (completed compiling|bailout) :: S8.aborted :: clean
W9b :: (completed compiling|aborted|bailout) :: (aborted|bailout) :: S8.completed :: clean
W9c :: u = 1 :: u = 0 :: S8.reopened :: 4:C4
W10 :: gsub(/\033\[[0-9;]*[mK]/, "", n) :: gsub(/nomatch/, "", n) :: S9.column :: 2:C1
W11 :: (ML|TLV):[0-9]+\] */, "", n) :: (nomatch):[0-9]+\] */, "", n) :: S2.ml :: 2:C1
W12 :: sub(/\r$/, "", l) :: sub(/nomatch/, "", l) :: S2.cr :: 1:C2
W13 :: if (bad == "") bad = :: bad = :: S4.two :: 3:C1
W14 :: length(d) == 37 :: length(d) == -37 :: S12.a-skip :: clean
W15 :: pf = 1 :: pf = 2 - 2 :: S12.b-text :: clean
W16 :: pf = 0 :: pf = pf :: S12.stale :: 5:C1
W17 :: pf && tier == "maglev" && :: pf && :: S12.b-turbo :: 3:C1
W18 :: col = (tier == "maglev" && :: col = ( :: S12.a-turbo :: 2:C2
W19.mark :: |optimized recompilation because [^<>]*)\]$/ :: |optimized recompilation because [^<>]*)\]/ :: S13.mark :: clean
W19.reason :: (, reason: [^<>]*)?|optimized :: (, reason: .*)?|optimized :: S13.reason :: clean
W19.begin :: mode: ConcurrencyMode::k[A-Za-z]+\]$/ :: mode: ConcurrencyMode::k[A-Za-z]+\]/ :: S13.begin :: clean
W19.end :: - took [-+0-9.e, ]+ms\]$/ :: - took [-+0-9.e, ]+ms\]/ :: S13.end :: clean
W19.off :: if (k == "off") return s ~ />, reason: [^<>]*\]$/ :: if (k == "off") return s ~ />, reason: [^<>]*\]/ :: S13.off :: clean
W19.inl :: if (k == "inl") return s ~ />$/ :: if (k == "inl") return s ~ />/ :: S13.inl :: clean
W19.wasm :: if (k == "wasm") return s ~ / of module 0x[0-9a-f]+ for inlining$/ :: if (k == "wasm") return s ~ / of module 0x[0-9a-f]+ for inlining/ :: S13.wasm :: clean
W19.considering-turbo :: <FeedbackVector\[[0-9]+\]>[}]$/ :: <FeedbackVector\[[0-9]+\]>[}]/ :: S13.considering-turbo :: clean
W19.considering-maglev :: if (k == "considering") return s ~ />[}] for inlining$/ :: if (k == "considering") return s ~ />[}] for inlining/ :: S13.considering-maglev :: clean
W19.non-eager :: if (k == "non-eager inlining") return s ~ />[}]$/ :: if (k == "non-eager inlining") return s ~ />[}]/ :: S13.non-eager :: clean
W19.not-inlining :: because [^<>]*$/ :: because / :: S13.not-inlining :: clean
W19.greedy :: small function[^<>]*$/ :: small function/ :: S13.greedy :: clean
W19.for-inlining :: score:[^<>]*$/ :: score:/ :: S13.for-inlining :: clean
W19.cannot-consider :: ( with [^()]*)? \([^<>]*\)$/ :: ( with [^()]*)? \([^<>]*\)/ :: S13.cannot-consider :: clean
W20 :: (Begin|Finished) compiling method .* using Maglev$/) return 0 :: (Begin|Finished) compiling method nomatch$/) return 0 :: S13.begin-finished :: 2:C1
W21 :: (completed compiling|aborted|bailout) :: (completed compiling|aborted) :: S13.bailout :: clean
W22 :: else if (n ~ /^\[/) next :: else if (n ~ /^\[nomatch/) next :: S13.bracket :: 3:C1
W23.target :: [0-9]+)?)$/ :: [0-9]+)?)/ :: S14.target :: clean
W23.off :: if (k == "off") return s ~ />, reason: [^<>]* :: if (k == "off") return s ~ />, reason: .* :: S14.off-reason :: clean
W23.recompile :: |optimized recompilation because [^<>]* :: |optimized recompilation because .* :: S14.recompile-reason :: clean
W23.cannot :: ( with [^()]*)? \([^<>]*\)$/ :: ( with [^()]*)? \(.*\)$/ :: S14.cannot-reason :: clean
W23.cell :: <FeedbackCell\[[a-z ]+\]>[}] for inlining \([^<>]*\)$/ :: <FeedbackCell\[[a-z ]+\]>[}] for inlining \(.*\)$/ :: S14.cell-reason :: clean
`;

const CONTROLS = [
    ['X1', 'function no(t) {', 'function no(t) { if then'],
    ['X2', 'function no(t) {', 'function no(t) { syntax error here );'],
];

const expand = (s) => s.replace(/<P30>(.*?)<\/P30>/g, (m, n) => n.padEnd(30)).split('<ESC>').join(String.fromCharCode(27))
    .split('<CR>').join(String.fromCharCode(13)).split('<G>').join(String.fromCharCode(0x26a1));
const ROWS = new Map();
for (const block of CANNED.split('\n@@ ').slice(1)) {
    const [head, ...body] = block.replace(/\n$/, '').split('\n');
    const [id, tier, exp] = head.split('|');
    assert.ok(!ROWS.has(id), `duplicate canned id ${id}`);
    ROWS.set(id, { id, tier, exp: answer(exp), text: expand(body.join('\n')) + '\n' });
}
const MUTS = MUTANTS.trim().split('\n').map((l) => {
    const [id, from, to, row, ans] = l.split(' :: ').map((f) => f.split('<NL>').join('\n'));
    return { id, from, to, row, ans };
});

// one bash spawn for a list of { key, prog, row } jobs -> Map key -> { rc, out }
function awkRun(jobs) {
    const d = priv();
    try {
        const progs = new Map();
        const man = jobs.map((j, i) => {
            if (!progs.has(j.prog)) {
                const p = join(d, `p${progs.size}.awk`);
                writeFileSync(p, j.prog);
                progs.set(j.prog, p);
            }
            const t = join(d, `t${i}.txt`);
            writeFileSync(t, j.row.text);
            return `${j.key}\t${progs.get(j.prog)}\t${j.row.tier}\t${t}`;
        });
        writeFileSync(join(d, 'man'), man.join('\n') + '\n');
        const sh = 'while IFS=$\'\\t\' read -r k p t f; do out=$("$0" -v tier="$t" -f "$p" <"$f" 2>/dev/null); ' +
            'printf \'%s\\t%s\\t%s\\n\' "$k" "$?" "$out"; done <man';
        const r = capSync('/bin/bash', ['-c', sh, AWK], { encoding: 'utf8', cwd: d, env: { ...ENV } }, AWK_CAP, 'canned awk');
        assert.equal(r.status, 0, r.stderr);
        const res = new Map();
        for (const l of r.stdout.split('\n').filter(Boolean)) {
            const [k, rc, out] = l.split('\t');
            res.set(k, { rc: Number(rc), out });
        }
        assert.equal(res.size, jobs.length, 'one result line per job');
        return res;
    } finally { rm(d); }
}

let cannedRes = null;
const canned = () => (cannedRes ||= awkRun([...ROWS.values()].map((row) => ({ key: row.id, prog: extract(), row }))));
for (const row of ROWS.values()) {
    test(`canned ${row.id} (${row.tier}): ${row.exp.slice(0, 60)}`, { skip }, () => {
        assert.deepEqual(canned().get(row.id), { rc: 0, out: row.exp });
    });
}

// a mutant job, or the reason its edit does not apply
function mutate(prog, from, to) {
    const parts = prog.split(from);
    return parts.length === 2 ? { prog: parts.join(to) } : { why: `[${from}] occurs ${parts.length - 1} times, not once` };
}
let mutRes = null;
function mutants() {
    if (mutRes) return mutRes;
    const prog = extract();
    const jobs = [];
    for (const m of MUTS) {
        const x = mutate(prog, m.from, m.to);
        if (x.prog) jobs.push({ key: m.id, prog: x.prog, row: ROWS.get(m.row) });
    }
    for (const [id, from, to] of CONTROLS) {
        const x = mutate(prog, from, to);
        if (x.prog) jobs.push({ key: id, prog: x.prog, row: ROWS.get('S2.opt') });
    }
    return (mutRes = awkRun(jobs));
}
for (const m of MUTS) {
    test(`mutant ${m.id} is killed by ${m.row}`, { skip }, () => {
        assert.equal(mutate(extract(), m.from, m.to).why, undefined);
        const want = answer(m.ans);
        assert.notEqual(want, ROWS.get(m.row).exp, 'the table itself: the mutant answer must differ from the row');
        assert.deepEqual(mutants().get(m.id), { rc: 0, out: want });
    });
}
for (const [id, from, to] of CONTROLS) {
    test(`control ${id}: a planted syntax error reads as a crash, not as a kill`, { skip }, () => {
        assert.equal(mutate(extract(), from, to).why, undefined);
        const r = mutants().get(id);
        assert.notEqual(r.rc, 0);
        assert.equal(r.out, '');
    });
}

// ---- live drivers -------------------------------------------------------------------------------------------------
// A non-small body (the callee must not be inlined as a small function). BIG + MARK_CALLS: V8 marks that function for
// optimization and the run ends before it compiles (call counts per V8 major: measured in T0, probe/MARK.txt).
const MED = `  let s = (a * 3 + b) | 0;
  s = (s ^ (s >>> 3)) | 0;
  s = (s + a * 7 - b * 5) | 0;
  s = (s ^ (s << 2)) | 0;
  s = (s + (a & 15) * (b | 1)) | 0;
`;
const BASE = `function leaf(a, b) {
${MED}  return (s + 11) | 0;
}
function host(x) {
  const y = (x ^ 5) | 0;
  return (leaf(x, 1) + leaf(y, 2)) | 0;
}
function run1(n) { let s = 0; for (let i = 0; i < n; i++) s = (s + host(i)) | 0; return s; }
let acc = run1(150000);
`;
const END = 'console.log(acc);\n';
const q = JSON.stringify;
const method = (name) => `({ ${q(name)}(a, b) {\n${MED}  return (s + 13) | 0;\n} })[${q(name)}]`;
const hot = (name) => `const F = ${method(name)};
function other(x) { const y = (x ^ 9) | 0; return (F(x, 1) + F(y, 2)) | 0; }
function run2(n) { let s = 0; for (let i = 0; i < n; i++) s = (s + other(i)) | 0; return s; }
acc = (acc + run2(150000)) | 0;
`;
const cold = (name) => `const F = ${method(name)};
function other(a) {
  const b = 3;
${MED}  if ((a & 0x1ffff) === 30) s = (s + F(a, 1)) | 0;
  return s;
}
function run2(n) { let s = 0; for (let i = 0; i < n; i++) s = (s + other(i)) | 0; return s; }
acc = (acc + run2(150000)) | 0;
`;
const marked = (name) => `const F = ({ ${q(name)}(a, b) {\n${MED}${'  s = (s + a) | 0;\n'.repeat(60)}  return s;
} })[${q(name)}];
const M = ({ 12: 3010, 13: 410, 14: 410, 15: 410 })[process.versions.v8.split('.')[0]];
for (let i = 0; i < M; i++) acc = (acc + F(i, 1)) | 0;
`;
const SF = '0x1 {0x2 <SharedFunctionInfo host>}';
const CC = `Cannot consider ${SF} for inlining (no feedback vector)`;
const GHOST = '0x1 <JSFunction ghost (sfi = 0x2)> (target TURBOFAN_JS)';
const E1 = `a\n[compiling method ${GHOST}, mode: ConcurrencyMode::kSynchronous]\n` +
    `[completed compiling ${GHOST} - took 0.001, 0.100, 0.001 ms]\nb`;
const P = 'a (sfi = 0x2)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: x]\n' +
    `${CC}\n[marking 0x1 <JSFunction b`;
const I1 = `a>}: x\n  cannot inline ${SF}: maximum inlining ids\nb`;
const Q = `aaaaaaaaaabbbbbbbbbbcccccccccc\n  cannot inline ${SF}: maximum inlining ids\nb`;
const KEYS = ['ul > li', 'a>b', 'x => y', 'a (b)', 'a {b}'];
const ORDINARY = `const O = {
${KEYS.map((k, i) => `  ${q(k)}(a, b) {\n${MED}  return (s + ${i}) | 0;\n  },`).join('\n')}
  'tiny > t'(a) { return (a + 1) | 0; },
};
function calls(x) { return (${KEYS.map((k) => `O[${q(k)}](x, 1)`).join(' + ')} + O['tiny > t'](x)) | 0; }
function run(n) { let s = 0; for (let i = 0; i < n; i++) s = (s + calls(i)) | 0; return s; }
console.log(run(150000));
`;

// ---- nodes --------------------------------------------------------------------------------------------------------
const NODES_DIR = process.env.CSDL_NODES_DIR || join(HERE, '..', '.handoff', 'nodes');
const pinned = (v) => join(NODES_DIR, v, 'x', `node-${v}-darwin-arm64`, 'bin', 'node');
const HB = process.env.IBD_NODE_2682 || '/opt/homebrew/bin/node';
function column(label, bin, probe) {
    if (skip) return { label, why: skip };
    if (!existsSync(bin)) return { label, why: `node binary not found: ${bin}` };
    if (!probe) return { label, bin, major: Number(label.slice(1).split('.')[0]) };
    const r = capSync(bin, ['--version'], { encoding: 'utf8', env: { ...ENV } }, NODE_CAP, `${bin} --version`);
    const v = String(r.stdout).trim();
    if (label !== 'PATH' && v !== label) return { label, why: `${bin} is ${v}, the row needs exactly ${label}` };
    return { label: label === 'PATH' ? `${v} PATH` : label, bin, major: Number(v.slice(1).split('.')[0]) };
}
const N = {
    v22: column('v22.23.5', pinned('v22.23.5')),
    v24: column('v24.22.3', pinned('v24.22.3')),
    v268: column('v26.8.2', HB, true),
    v2613: column('v26.13.1', pinned('v26.13.1')),
    v27: column('v27.0.0-alpha.0.1.0', pinned('v27.0.0-alpha.0.1.0')),
};
if (Object.values(N).every((n) => n.why) && !skip) N.path = column('PATH', process.execPath, true);
const gate = (node) => (node.why ? `named skip: ${node.label}: ${node.why}` : false);
const turboNodes = Object.values(N);
const pick = (...keys) => (N.path ? [N.path] : keys.map((k) => N[k]));

// ---- live: through the tool (the verdict rows) --------------------------------------------------------------------
const PREFIX = "a function name can stand in for V8's own lines: line ";
function tool(node, { tier, fn, v8, before, after, forgedIn, forged, cause, label }) {
    const d = priv();
    try {
        for (const s of ['a', 'b', 'tmp']) mkdirSync(join(d, s));
        writeFileSync(join(d, 'b', 'd.mjs'), before);
        writeFileSync(join(d, 'a', 'd.mjs'), after);
        const args = [ROOT, '--node', node.bin, '--tiers', tier, '--no-bytecode', '--runs', '2', '--fn', fn,
            ...(v8 ? [`--v8-flags=${v8}`] : []), '--out', join(d, 'o'), 'b/d.mjs', 'a/d.mjs'];
        const r = capSync('/bin/bash', args,
            { encoding: 'utf8', cwd: d, env: { ...ENV, TMPDIR: join(d, 'tmp') }, maxBuffer: 64 * 1024 * 1024 },
            TOOL_CAP, `${label} on ${node.label}`);
        const out = String(r.stdout) + String(r.stderr);
        const raw = join(d, 'o', 'raw', forgedIn);
        assert.ok(existsSync(raw), `${label}: no trace ${forgedIn}\n${out}`);
        assert.ok(readFileSync(raw, 'utf8').split('\n').some((l) => forged.test(l)),
            `${label}: the forged line ${forged} is at no line start of ${forgedIn}\n${out}`);
        assert.equal(r.status, 2, `${label}: exit code\n${out}`);
        const at = out.indexOf(PREFIX);
        assert.ok(at >= 0, `${label}: no name refusal\n${out}`);
        assert.match(out.slice(at + PREFIX.length).split(' (')[0], new RegExp(`^[0-9]+ ${cause}$`), `${label}\n${out}`);
        assert.deepEqual(readdirSync(d).sort(), ['a', 'b', 'o', 'tmp'], `${label}: stray entries in the cwd`);
        assert.deepEqual(readdirSync(join(d, 'tmp')), [], `${label}: TMPDIR not empty`);
    } finally { rm(d); }
}
for (const node of turboNodes) {
    test(`live e1 (a forged compile record of a function that never compiled) on ${node.label}: exit 2`,
        { skip: gate(node) }, () => {
            const x = BASE + hot(E1) + END;
            tool(node, { tier: 'turbo', fn: 'ghost', before: x, after: x, forgedIn: 'turbo.before.1.txt',
                forged: /^\[compiling method 0x1 <JSFunction ghost /, cause: CAUSE.C2, label: 'e1' });
        });
}
const qNode = pick('v27')[0];
const qWhy = gate(qNode) || (qNode.major < 27 ? `named skip: q needs the 15.x column tracer, ${qNode.label}` : false);
test(`live q (a 30 column name line, then a forged decision) on ${qNode.label}: exit 2`, { skip: qWhy }, () => {
    tool(qNode, { tier: 'maglev', fn: 'host', v8: '--maglev-non-eager-inlining', before: BASE + cold('plain') + END,
        after: BASE + cold(Q) + END, forgedIn: 'maglev.after.1.txt',
        forged: /^ {2}cannot inline 0x1 \{0x2 <SharedFunctionInfo host>\}: maximum inlining ids$/, cause: CAUSE.C2, label: 'q' });
});

// ---- live: direct traces read by the extracted program ------------------------------------------------------------
function direct(node, tier, driver, label) {
    const d = priv();
    try {
        writeFileSync(join(d, 'd.mjs'), driver);
        const flag = tier === 'turbo' ? '--trace-turbo-inlining' : '--trace-maglev-inlining';
        const r = capSync('/bin/bash', ['-c', 'exec "$@" >trace.txt 2>&1', 'sh', node.bin, '--trace-opt', flag,
            '--no-concurrent-recompilation',
            ...(tier === 'maglev' && node.major >= 27 ? ['--maglev-non-eager-inlining'] : []), 'd.mjs'], { cwd: d, env: { ...ENV } }, NODE_CAP, `${label} on ${node.label}`);
        const trace = readFileSync(join(d, 'trace.txt'), 'utf8').split('\0').join('?');
        assert.equal(r.status, 0, `${label}: node exited ${r.status}\n${trace.slice(-2000)}`);
        const res = awkRun([{ key: 'k', prog: extract(), row: { tier, text: trace } }]).get('k');
        assert.equal(res.rc, 0, `${label}: awk exit`);
        // eslint-disable-next-line no-control-regex
        return { lines: trace.split('\n').map((l) => l.replace(/\x1b\[[0-9;]*[mK]/g, '')), out: res.out };
    } finally { rm(d); }
}
// an ordinary run: a line naming the key that is a decision (not a [..] record, not a Begin / Finished line). The key:
// V8 13.6 Maglev (major 24) names an ACCEPTED callee only in `greedy inlining` (small ones), so 'tiny > t' there.
function ordinary(node, tier) {
    const t = direct(node, tier, ORDINARY, 'ordinary keys');
    const name = tier === 'maglev' && node.major === 24 ? 'tiny > t' : 'ul > li';
    assert.ok(t.lines.some((l) => l.includes(name) && !/^(\[[a-z]|Begin |Finished )/.test(l)),
        `no decision line names '${name}' in the ${tier} trace: the row would prove nothing`);
    assert.equal(t.out, 'clean');
}
for (const node of turboNodes) {
    test(`live ordinary keys, turbo, on ${node.label}: clean (regression pin)`, { skip: gate(node) },
        () => ordinary(node, 'turbo'));
}
for (const node of pick('v24', 'v268', 'v27')) {
    const why = gate(node) || (node.major < 23 ? `named skip: no Maglev by default, ${node.label}` : false);
    test(`live ordinary keys, maglev, on ${node.label}: clean (regression pin)`, { skip: why },
        () => ordinary(node, 'maglev'));
}
for (const node of pick('v268', 'v2613')) {
    const why = gate(node) || (node.major !== 26 ? `named skip: i1 is measured on 26.x, ${node.label}` : false);
    test(`live i1 (a marked-never name in Maglev's cannot-inline line) on ${node.label}: refused`, { skip: why }, () => {
        const t = direct(node, 'maglev', BASE + cold(I1) + END, 'i1');
        const want = /^ {2}cannot inline 0x1 \{0x2 <SharedFunctionInfo host>\}: maximum inlining ids$/;
        assert.ok(t.lines.some((l) => want.test(l)), 'the forged line is at no line start');
        const last = t.lines.findIndex((l) => l.startsWith('b>}: '));
        assert.ok(last >= 0, "the name's last line is at no line start");
        assert.equal(t.out, `line ${last + 1} ${CAUSE.C1}`);
    });
}
for (const node of turboNodes) {
    test(`live p (a whole marking line, then a decision outside any unit) on ${node.label}: refused`,
        { skip: gate(node) }, () => {
            const t = direct(node, 'turbo', BASE + marked(P) + END, 'p');
            const head = /^\[marking 0x[0-9a-f]+ <JSFunction a \(sfi = 0x2\)> for optimization to MAGLEV, /;
            assert.ok(t.lines.some((l) => head.test(l)), 'no [marking line for p: V8 never printed the name');
            const at = t.lines.indexOf(CC);
            assert.ok(at >= 0, 'the forged decision is at no line start');
            assert.equal(t.out, `line ${at + 1} ${CAUSE.C4}`);
        });
}
