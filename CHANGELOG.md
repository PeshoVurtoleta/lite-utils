# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- deopt-diff `--ablate FLAG DRIVER` (L3 G2). One driver, run as two legs that differ by one V8 flag: `base` (the
  script's flags and `--v8-flags`) and `ablated` (the same, then FLAG). Each leg is judged as driver mode judges a
  side. Per `--fn` function the deopt and invalidation records of the two legs are compared, not the compiles: `SAME`
  exit 0, `DIFF` exit 1, `NO-VERDICT` exit 2. A function with no optimized compile on ONE leg, the other leg fine, is
  a compared state (`[not compiled: inlined only or never optimized]`) and reads `DIFF`; on both legs it stays
  `NO-VERDICT`. FLAG is `--no-<bool>` with a default of on, or `--<integer flag>=N` in range and not the default. The
  tool then reads the flag list again with FLAG and exits 2 before any measured run when the node did not take the
  value ("--ablate FLAG has no effect on this node"). It goes with no ref or file pair and takes exactly one DRIVER.
  Cost at `--runs` 3: 9 node starts (10 with `--v8-flags`); driver mode stays at 8. `SAME` is not proof that the flag
  does nothing or that the optimization is unused: a flag that another flag makes void while the node still lists the
  value asked for (e.g. `--no-turbofan` under `--v8-flags --jitless`) is not refused, and reads `SAME`, or
  `NO-VERDICT` where nothing is optimized. Exit-code meanings of the other modes are unchanged, and `--v8-flags`
  refuses the same flags as before. Self-test 140 -> 157 checks. LEDGER #276. Root `deopt-diff.sh` sha256-8
  6f6e7b4c -> a41fadfc.
- ic-diff `--report --fn LIST DRIVER`. One driver, and one line per IC site that V8 logged for each function:
  `<file>:<line>:<col>  <IC kind>  <key>  <state>`, sorted by place. `OK` exit 0 when every function has at least one site
  with feedback and all runs agree, `NO-VERDICT` exit 2 otherwise, never exit 1. A function without a result names its reason and the
  other functions still list their sites. A megamorphic site is a result, not a failure. Only logged sites are listed:
  code that never ran, a load that ran only before V8 gave the function its feedback, or a read that never missed because it
  shares its V8 feedback slot with another read of the same name on the same variable, has no line, so `OK -- 5
  site(s)` does not mean that the function has only 5. All functions of one name share one list. Cost at `--runs` 3: 6
  node starts (two drivers: 9). Without `--report` only `-h` and one refusal change: with exactly one driver it adds
  `(one driver: --report)`. Self-test 105 -> 120 checks. On node 22 and 24 it ends `NO-VERDICT`, as the tool does there.
  Tier: STATISTICAL on a user driver, `--self-test` DETERMINISTIC. LEDGER #281. Root `ic-diff.sh` sha256-8
  79e32c43 -> b57d3f43.

### Changed

- deopt-diff `-h`: it now says how a function name ending ` (sfi =` reads (X "malformed function" for the function
  named before that text only). The reading itself did not change.

### Fixed

- ic-diff: a move from an unknown start inside named code is NO-VERDICT again. V8 logs nothing when code dies. When it
  moves code from an address the log had not named, and that address lies inside code the log has named, that named code
  is gone, and an IC line read there before the move may have been the moved code's. 1.9.0 counted such a line for the
  named function (SAME on a hand-made log; 1.8.0 refused every move from an unknown start). The refusal reads `code-move
  from an unknown start inside code the log has named`. In 14 recorded logs with 17 such moves none has its old address
  in named code, so none loses its verdict. Root `ic-diff.sh` sha256-8 fc8259c5 -> 79e32c43; `--self-test` 103 -> 105
  checks. Tier: deterministic. LEDGER #274.
- deopt-diff: a program whose Wasm code deoptimizes no longer reads `NO-VERDICT` for that reason, unless the
  deoptimizing function's name holds `[` or `]`. A whole Wasm bailout head is skipped and not counted. Every other
  line that starts with V8's Wasm bailout text or ends as a Wasm head ends is still refused, also Wasm text glued
  after other output, and so is a real Wasm function name that holds `[` or `]` (V8's own `wasm-function[N]` is read).
  Known limit: one crafted form of a Wasm function name (the name closes its own head, writes whole forged records and
  opens a new whole Wasm head) is accepted and its forged records count. This also closes a hole of 1.8.0 and 1.9.0:
  a Wasm function name crafted with line breaks so that its first piece looked like a JavaScript bailout head could forge a
  deopt of another function, and the verdict was `DIFF` (seen on node v26.8.2); it now reads `NO-VERDICT`.
- inlining-budget-diff: on V8 15.6 (node 27 alpha, with `--v8-flags=--maglev-non-eager-inlining`) a function name over 30
  bytes is read whole, up to the colour code V8 writes behind it. Before, also in 1.9.0, such a name ended the run in
  exit 2, or, when its 31st byte was a blank, was read as its first 30 bytes without the blanks at their end: a function
  named `a`, 30 blanks, `x` counted for `--fn a`, which gave a wrong `SAME` or a wrong `DIFF`. A Maglev trace line that
  starts `INLINE` / `SKIP` and is not exactly V8's own line, colour codes included, is now `NO-VERDICT`, exit 2, also with
  `--concurrent`: a driver that switches V8's colours off, an ESC byte or a line break in a function name, two threads
  that print into one line (`-h`). Root `inlining-budget-diff.sh` sha256-8 2b41164a -> 93fed5ea; `--self-test`
  145 -> 157 checks. Tier: deterministic. LEDGER #282, #283.

### Tests

- ic-diff: 2 self-test rows (MV9, MV10) and 10 one-line mutants for the old address of a move.
- CI and the nightly run the test files on ubuntu in two halves too, as on macOS: 16 jobs per push instead of 12, 8 per
  night instead of 6. One ubuntu job of 1.9.0 took 171 of its 180 minutes. `test/ci-parts.test.mjs`,
  `test/nightly-verdict.test.mjs` and the verdict job follow; their test counts do not change. LEDGER #275.
- New `test/deopt-diff-ablate.test.mjs` (33 tests): mutants of the `--ablate` rows of the deopt-diff self-test.
  `test/deopt-diff.test.mjs` 195 -> 213.
- New `test/ablate-cli.test.mjs` (69 tests, fake node) with its helper `test/ablate-cli-harness.mjs`: `lib/ablate.sh`
  against a JS reader over the 964 flags of the recorded v26.8.2 listing; both tools' `--ablate` refusals and argv from
  one table; the modes without `--ablate` byte for byte against the roots of 45d6963 (allocation-diff) and cbfc0e8
  (deopt-diff): output, exit code, argv log and `--out` tree.
- New `test/ablate-live.test.mjs` (16 tests): live `--ablate` rows of allocation-diff and deopt-diff on the running
  node, 61 node starts. On linux-x64 all ten rows read as expected on seven node versions (22, 24, 26; 20 calls per row
  and version, run 52394008475). LEDGER #277.
- allocation-diff: `--self-test` 112 -> 121 checks, for the first part of `--d8`, which checks the d8 binary and
  the options (the runs: below). `test/allocation-diff.test.mjs` 399 -> 402 tests: without `--d8`, 34 fake-node cases
  give the output of 1.8.0, byte for byte, except that `--d` and `--d8x` now get a did-you-mean hint. New
  `test/allocation-diff-d8.test.mjs` (74): 36 mutants of the new checks. Both files judge a mutant with the same code,
  `test/allocation-diff-kill.mjs`. Root `allocation-diff.sh` sha256-8 b56ed024 -> 4af7a213.
- New `test/ibd-30go.test.mjs` (49): function names over 30 bytes on node 26.8.2 and the node 27 alpha (live rows, skipped
  by name where that node is absent). New `test/ibd-longname.test.mjs` (24): the other names over 30 bytes, and lines that
  are not V8's own (live rows on the node 27 alpha). `test/inlining-budget-diff.test.mjs` +28 mutants, and 4 broken-build
  controls instead of 1.
- ic-diff: 15 self-test rows (RP1-RP15), 22 mutants, each held to a text on its FAIL line, and 9 outer tests:
  refusals beside `--self-test`, calls without `--report` byte for byte against the root of e553958, a failing site
  list, and exported variables that must reach the driver unchanged. `test/ic-diff.test.mjs` 280 -> 333.
- mocks: 3 report-mode cases for ic-diff (20 -> 23; all tools 305 -> 308); mocks are not in npm test.
- allocation-diff: `--self-test` 121 -> 146 checks: the fence, the records C and W, and `--d8` runs on a fake d8 up to the
  verdict. `test/allocation-diff-d8.test.mjs` 74 -> 125 tests: 25 more mutants (61), and a test of the mutant judge on canned
  outputs. `test/allocation-diff.test.mjs` 402 -> 244 tests: 81 of its 140 mutants moved to the new
  `test/allocation-diff-t2.test.mjs` (164 tests); the tables are in the helper `test/allocation-diff-mutants.mjs`, and a
  test checks that every mutant is in exactly one file. New: the first 121 checks are those of 7e5df7c, byte for byte; the
  comparison with 1.8.0 looks at the working directory too. The self-test's fakes now ask "is fd 3 open" with a dup:
  `[ -e /dev/fd/3 ]` can be wrong on macOS under load and made a check red for no reason (LEDGER #250); the fake node of
  `test/ext-audit-alloc.test.mjs` too. Root `allocation-diff.sh` sha256-8 4af7a213 -> 90e3c5bc.
- alloc-per-op: four test files give a measured child 120 s instead of 31 s before they end it as hung. In a full run
  beside the allocation-diff mutant files one row passed 31 s. No check changed. LEDGER #289.
- allocation-diff: its three test files give one self-test run 60 minutes instead of 10.5 before they end it as hung. On
  the four macOS CI legs of bdb67aa the run under the slow NUL shim was still going at 630 s. No check changed.
  LEDGER #290.

## [1.9.0] - 2026-12-28

Minor: ir-diff, a new tool (the operations that cost in the TurboFan code of one function, before against after). Three
tools read some runs differently from 1.8.0: inlining-budget-diff no longer reads `a>b`, `a@b` or ` a` as `a`;
alloc-per-op no longer says FAIL for one small jump of the heap reading; ic-diff no longer gives up when V8 moves code
that it is still creating. No exit-code meaning changed.

inlining-budget-diff could judge the wrong function. Every release up to 1.8.0 can read a function named `a>b`, `a@b`
or `a (sfi`, or one with a TAB after the `a`, or with a blank in front of it (Maglev), as `--fn a` (measured on 1.8.0;
the same match is in the code of every release since 1.0.0). On V8 15.6 (node 27 alpha, with
`--v8-flags=--maglev-non-eager-inlining`) that includes `a b`, so the getter `get g` counted for `--fn get`. If your
driver defines functions with such names, run the comparison again:

| Up to 1.8.0 | Now | When |
|------|-----|------|
| SAME or DIFF | NO-VERDICT | `a` never compiled, only the look-alike did |
| DIFF | SAME | `a` did not change, only the look-alike did |
| SAME or DIFF | NO-VERDICT | V8 15.6: the run also prints a function `a ` (a blank at the end) |

alloc-per-op could say FAIL for a lane that allocates nothing. When V8 finishes compiling a function in the background
during a measured window, the heap reading jumps by a few hundred KB that nobody allocated. Seen once in 3,453 self-test
runs on CI (a reading of 0.704 B/op where the truth is 0). Now one high window alone is NO VERDICT, exit 2:

| Up to 1.8.0 | Now | When |
|------|-----|------|
| FAIL | NO VERDICT | exactly one of windows 1..K-1 is above `--max` plus the band, and it is no more than about 2 MB above `--max` in that window (4 MB below `--n 1000000`) |

This also covers a real burst of that size when it hits only one window. If your lane allocates in rare bursts, raise
`--windows` so that more than one window sees one.

### Added

- ir-diff (`ir-diff.sh`, `bin: ir-diff`, the eleventh tool and the eleventh bash root): the operations that cost
  (allocations, calls, deopt checks, write barriers) in the TurboFan code of ONE named function, `BEFORE` vs `AFTER`, on
  one node binary (LEDGER #233). `ir-diff.sh [opts] --fn NAME BEFORE AFTER`, or `--report --fn NAME DRIVER` for the list
  of one driver; flags `--runs N` (2..20, default 3), `--node BIN`, `--v8-flags STR` (the allowlist), `--out DIR`,
  `--self-test`. Exits: 0 `SAME` / `OK`, 1 `DIFF`, 2 `NO-VERDICT` or a refusal. It reads the last Turboshaft graph
  before instruction selection and compares a multiset of keys; the driver must make TurboFan compile the function
  exactly once (README shows the shape). The number of graphs must equal the number of TurboFan records in V8's own code
  log, so printed text alone cannot forge a verdict. Node majors 22 (arm64 and x64), 24, 26 and 27; x64 is REPORTED from
  one hosted capture of the trace format, not a run of the tool. Tier: DETERMINISTIC. `suite-run` does not run it.

### Fixed

- inlining-budget-diff: `--fn` matches the whole printed function name, which ends at V8's own last ending in the line.
  The guard, the scope of the verdict and the budget rows use one rule. The budget report prints such names whole, and
  `--out DIR` holds one more file per tier, side and run, `stage/<tier>.<side>.<run>.names`. Output for ordinary names
  is unchanged. `-h` lists every name that cannot be told apart. Root `inlining-budget-diff.sh` sha256-8 fdf4b40c ->
  dcf14ce3; `--self-test` 125 -> 133 checks. Tier: deterministic. LEDGER #265.
- inlining-budget-diff: in a Maglev trace, blanks, TABs and CRs at an end of a function name, and runs of blanks inside
  it, now belong to the name. Before, a function named ` a` counted for `--fn a`: a wrong `SAME` (`--tiers maglev`) or a
  wrong `DIFF` (default tiers too), both measured on 1.8.0 with node 26.8.2. On V8 15.6 (node 27 alpha) `a ` prints as
  `a`: with `--fn a` that is `NO-VERDICT`, exit 2, when another line of the run prints `a ` whole. Output for ordinary
  names is unchanged. Root `inlining-budget-diff.sh` sha256-8 dcf14ce3 -> 2b41164a; `--self-test` 133 -> 145 checks.
  Tier: deterministic. LEDGER #270.
- alloc-per-op: a gate lane is FAIL when at least two judged windows are above `--max` plus the band, or when one is
  above `--max` by more than `4 x hiFixed + 0.001 x` its reading. One smaller high window alone is NO VERDICT, and the
  text names it: `(one high window: w 4)`. PASS, the band, the A/B mode, the measurement and the keys of `--json` are
  unchanged. The self-check before each run judges its empty lane by the same rule, so one such jump no longer stops
  the run. A run with one such lane and one `FAIL` lane now exits 2, not 1, because `NO VERDICT` of any lane wins; the
  `FAIL` lane still prints `FAIL`. Root `alloc-per-op.mjs` sha256-8 4c16982b -> 176bbcef. Tier: deterministic (the
  rule, on recorded and planted windows). LEDGER #269.
- ic-diff: a garbage collection during the run no longer turns every function into NO-VERDICT. When V8 moves code that
  it is still creating, the log names the move first and the code a few lines later; ic-diff gave up at the move
  (`code-move from an unknown start`). Now it marks the new address as unknown code and refuses only when an IC line
  points into it before the log names it. The unknown code ends at the next start a later log line gives, else at the
  end of its memory chunk, else nowhere. The refusal reads `IC pc in moved code the log had not announced (code-move
  from an unknown start)`. So a run that was NO-VERDICT for this reason can now be SAME or DIFF; a run that had a
  verdict keeps it, unless its log moves code of size 0 (in none of our recorded logs): NO-VERDICT now. On 10 recorded
  node 26 logs with this refusal, all 10 are now read, with the same records as before for the functions asked for.
  Node 22 and 24 stay NO-VERDICT, as `-h` says. Root `ic-diff.sh` sha256-8 2c1bea27 -> fc8259c5; `--self-test` 95 ->
  103 checks. Tier: deterministic. LEDGER #271.

### Documentation

- README and llms.txt, Known limits: the bullet on names in inlining-budget-diff now names only what is left.
- README and llms.txt: ir-diff (its section, the driver shape, Known limits); tool counts eleven / twelve.
- allocation-diff `-h`: on node 22 a run with `--v8-flags --minor-ms` is always NO-VERDICT, because the GC profiler of
  node 22 does not name a Minor Mark-Sweep. The behaviour is not new; only the help text is. No code line changes.
  Root `allocation-diff.sh` sha256-8 404f2728 -> b56ed024.

### Documented limits

- ir-diff (LEDGER #233): two functions of one name of which TurboFan compiles only one; what an OSR compile holds; a
  driver that forges both the trace and the code log; what Turbolev would emit; two callees whose names differ only in
  bytes outside `[A-Za-z0-9_$.]`. `-h` has the full text.
- ic-diff: when V8 moves code from an address where no code in the log starts, and that address lies inside dead code of
  the asked function, an IC line read there before the move counts for that function. That can give a wrong `SAME`; seen
  only on a hand-made log (0 of 17 such moves in 14 recorded logs). 1.8.0 refused every such log. A later release will
  refuse it (LEDGER #271).

### Tests

- ir-diff: `--self-test` has 242 checks. New `test/ir-diff-cli.test.mjs` (242 tests), `test/ir-diff-key.test.mjs` (31),
  `test/ir-diff-live.test.mjs` (17; 18 on node 22) and `test/ir-diff-docs.test.mjs` (20), with recorded compiler logs of
  six node versions under `test/fixtures/ir-diff/`. The shared signal, exit-path, input-file, environment, build and
  pack tests cover the new tool as well.
- `mocks/`: 16 ir-diff cases (modes diff and report; 289 -> 305). Not part of `npm test`.
- New `test/ibd-token.test.mjs`: 54 look-alike rows (53 on five node versions, one with a fake node), exit 2 now and
  exit 0 on 1.8.0's tool, with controls. `test/ibd-names.test.mjs` +10, `test/inlining-budget-diff.test.mjs` +14,
  `test/ibd-scope.test.mjs` +6.
- New `test/ibd-blank.test.mjs` (65): names with a blank, TAB or CR at an end on node 26.8.2 and the node 27 alpha (54
  live rows, skipped by name where that node is absent) and 11 rows with a fake node; 29 of the 65 fail on the tool as
  it was before. `test/inlining-budget-diff.test.mjs` +25 mutants.
- The nightly workflow ends with a job `verdict` (`.github/nightly-verdict.mjs`, not shipped) that says in words whether a
  test failed or GitHub had no machine for a leg. New `test/nightly-verdict.test.mjs` (73); `test/pack.test.mjs` +3.
- allocation-diff: rows for 20 one-line mutants that no row caught (355 -> 399 tests), and six new cases in `mocks/`
  (283 -> 289). These rows change no line of the tool.
- CI and the nightly run the test files on macOS in two halves, one job each (`node --test-shard`; a whole job took up to
  224 of its 240 minutes). ubuntu is unchanged. New `test/ci-parts.test.mjs` (8) fails when a part has no job;
  `test/nightly-verdict.test.mjs` +1. LEDGER #267.
- A process number that macOS gave to another program no longer reads "still alive" (two false alarms in full local runs
  on 2026-12-26). The checks ask for the start time too: new `test/pid-identity.mjs`, `test/pid-identity.test.mjs` (35);
  ten existing test files changed, their test counts did not. LEDGER #268.
- alloc-per-op: 17 new tests: the rule on recorded and hand-computed windows, one and two high windows on the
  real command line, and the self-check and self-test with a planted step. 3 rows of the 60,000-byte control now expect
  NO VERDICT where only one window is high. In a test that plants a heap step, the planting code must run from the first
  read: V8 compiles code that first runs inside the measured window there, and that alone added up to 0.35 B/op.
- ic-diff: 8 self-test rows (MV1-MV8) and one changed row for moved code, 19 new one-line mutants, and a recorded node
  26.8.2 log cut to the lines that matter (`test/fixtures/ic-diff/node-26.8.2-move/`): NO-VERDICT on 1.8.0's tool,
  SAME or DIFF now, and still NO-VERDICT when an IC line points into the unknown code.
- One local full `npm test` at d29aa93 + the seven 1.9.0 commits as they stood before the README count paragraph, this
  bullet and the move of the release date (the release gate, 2026-12-27 20:43-21:54 UTC,
  node v26.8.2, macOS arm64, bash 3.2.57, 4276 s, load1 2.33 at start): 9326 tests, 9227 pass / 0 fail / 99 skip.
  From the 8560 of the 1.8.0 gate to 9326 is +766. A measurement, not a guarantee.

## [1.8.0] - 2026-12-25

Minor: heap-count-diff, a new tool (live objects per constructor at exit), and `allocation-diff --ablate` (one driver
without and with one V8 flag). ic-diff and code-size-diff no longer read a function named `get /users` as `get`. These
two, shape-diff and inlining-budget-diff now refuse a run in which a function name could pass as V8's own lines, with
the limits below. Some runs of these four read differently from 1.7.0. No exit-code meaning changed.

ic-diff and code-size-diff could judge the wrong function. Every release up to 1.7.0 read any function whose name starts
with the asked name, a space and a slash as the asked function. An ordinary route table has such names:

```js
const store = { get(p) { return p.a; } };
const routes = { 'get /users': (p) => p.b };   // V8 names this arrow "get /users"
```

`--fn get` also counted the route handler. If you compared code like this with a release up to 1.7.0, run the comparison
again:

| Tool | Up to 1.7.0 | Now | When |
|------|-------|-----|------|
| ic-diff | DIFF | SAME | only `get /users` changed, `get` did not |
| ic-diff | SAME | DIFF | `get` and `get /users` changed in ways that cancel out (they swap their keys) |
| ic-diff | SAME or DIFF | NO-VERDICT | there is no function `get`, only `get /users` |
| code-size-diff | OK or SAME | NO-VERDICT | there is no function `hot`, only `hot /x` |
| code-size-diff | NO-VERDICT | SAME or DIFF | both `hot` and `hot /x` exist |
| both | SAME or DIFF | NO-VERDICT | a function name holds line breaks and text in V8's own log form (crafted names only) |

### Added

- heap-count-diff (`heap-count-diff.sh`, `bin: heap-count-diff`, the tenth tool and the tenth bash root): live object
  counts per constructor name at driver exit, `DRIVER_BEFORE` vs `DRIVER_AFTER`, on one node binary (LEDGER #232).
  `heap-count-diff.sh [opts] --ctor LIST DRIVER_BEFORE DRIVER_AFTER`; `--self-test` takes no other argument; flags
  `--ctor` (required), `--runs N` (2..20, default 2; run 1 vs runs 2..N is the null control), `--node BIN`,
  `--v8-flags STR` (the allowlist) and `--out DIR`. Exits: 0 `SAME`, 1 `DIFF`, 2 `NO-VERDICT` (a refusal or a bad
  state). Counts are by the constructor name V8 recorded, never bytes: a live direct subclass of Foo adds 1 to Foo's
  count (its prototype object), so a new subclass reads `DIFF` and a Foo with no instance can read >= 1. Cost, nominal
  (r-hcd, node 26.8.2): ~70 ms fixed per run and ~1.4 KiB peak RSS per live heap node. Tier: the script logic is
  DETERMINISTIC; a verdict on a user driver is STATISTICAL and REPORTED only. `suite-run` does not run it.
- allocation-diff `--ablate FLAG DRIVER` (L3 G1). One driver, run without and with one V8 flag. Each side is judged like
  `--zero`; the verdict compares the zero / non-zero class only: `SAME` exit 0, `DIFF` exit 1, `NO-VERDICT` exit 2 when
  a side flips between runs. The counts are printed and are not judged. FLAG is `--no-<bool>` with a default of on, or
  `--<integer flag>=N` in range and not the default. The tool then reads the flag list again with FLAG and exits 2
  before any measured run when the node did not take the value ("--ablate FLAG has no effect on this node"). Cost at
  `--runs` 5: 13 node starts (14 with `--v8-flags`); diff mode stays at 12, `--zero` at 7. `SAME` is not proof that the
  flag does nothing: a flag that another flag makes void (`--jitless`) is not seen. Exit-code meanings of the other
  modes are unchanged. Self-test 106 -> 112 checks. LEDGER #260. Root `allocation-diff.sh` sha256-8 65bb1549 ->
  404f2728.

### Changed

- ic-diff, code-size-diff: every trace run also gets `--log-source-code`. The logs do not grow: on the five node
  versions tried, `--log-ic` and `--log-code` already turn it on.
- code-size-diff: a code row with no line and column after the script path reads `the script text of a code-creation is
  not its script's url` instead of `no line:col after the script path`. Still exit 2; V8 was never seen to write such a
  row for a function in a file.

### Fixed

- shape-diff: a user-chosen name can no longer stand in for V8's own trace text (in releases up to 1.7.0; LEDGER #258).
  V8 prints a property key, a function name and a script name raw on stdout, and a function name raw in its log file. A
  crafted name could so add a shape change to another function (a false `DIFF`), hide a real one or invent the evidence
  that a function ran (a false `SAME`), on node 22, 24, 26 and 27; no line break was needed for some of them, for
  example a function named `target+5 at /a:3 z`. Such a run now reads `NO-VERDICT` "unreadable shape trace in run <k>:
  ..." for every function; exit codes are unchanged. `-h` has the list ("Names:") and what is still not detected.
  - Also `NO-VERDICT` now: a driver that prints without a final line break, so that a trace line is glued behind its
    text, whose line break falls inside a trace line, or whose own line ends as a V8 line does; and a script path that
    holds such text, for example a directory named `c+11 at home`.
  - A function name that holds ` at ` is now read whole in the unattributed lines (`user:look at me`, before
    `other:~look`).
- inlining-budget-diff: a function name that holds V8 text no longer forges a verdict (wrong SAME or DIFF in releases up
  to 1.7.0). V8 prints names raw, line breaks included, so a name could stand in for a compile record or an inlining
  decision. Without `--concurrent` such a run now reads NO-VERDICT (exit 2) with `a function name can stand in for V8's
  own lines`, the line number and the cause. An ordinary function name with a line break in it is refused too; `ul > li`
  or `a {b}` is not. `-h` names what is not excluded: a name whose first line ends as V8 ends every line it prints that
  name in, and any run with `--concurrent`. Exit codes, the other refusals and the output of runs that are not refused
  are unchanged. Root `inlining-budget-diff.sh` sha256-8 085e4f6b -> fdf4b40c; `--self-test` 113 -> 125 checks. Tier:
  DETERMINISTIC (`--self-test`, `test/ibd-names.test.mjs`). LEDGER #259.
- ic-diff, code-size-diff: a function is the asked one only when V8's log text is exactly the asked name, a space and
  the script's own url. The url comes from V8's log (`--log-source-code`), so names with a slash, code from `eval` /
  `new Function` / `vm`, and folders whose name ends in a space are read right. ic-diff was wrong on node 26 and the
  node 27 alpha (on node 22 and 24 it never gives a verdict), code-size-diff on node 22 to 27.
- ic-diff, code-size-diff: rows that a function name writes into V8's log can no longer change a verdict. A source row
  must follow its own code row (same start address, only whole script-source and heap rows between), and a code row that
  may be the asked function must have one; anything else reads NO-VERDICT, and so does a log with no source rows at all.

### Tests

- heap-count-diff: `test/heap-count-diff-cli.test.mjs` (166), `test/heap-count-diff-counter.test.mjs` (28) and
  `test/heap-count-diff-docs.test.mjs` (15); `--self-test` runs 18 checks.
- Shared test files gained heap-count-diff rows: `test/alloc-per-op-qa.test.mjs`, `test/audit-g0.test.mjs`,
  `test/audit-sig.test.mjs`, `test/build.test.mjs`, `test/death-signature.test.mjs`, `test/env-strip.test.mjs`,
  `test/final-trap.test.mjs`, `test/mocks-runner.test.mjs` and `test/pack.test.mjs`.
  `test/import-audit-docs.test.mjs` also refuses the stale nine-tool phrasing. CI and the nightly run
  `bash heap-count-diff.sh --self-test`.
- 9 heap-count-diff mocks cases under `mocks/heap-count-diff/`; mocks are not in `npm test`
  (the maintainer's release run).
- shape-diff `--self-test`: 314 -> 319 rows. New `test/shape-diff-names.test.mjs` (154) and
  `test/shape-diff-names-live.test.mjs` (124): names in V8's own trace form, as canned rows and on real nodes.
- inlining-budget-diff `--self-test`: 113 -> 125 checks. New `test/ibd-names.test.mjs` (187): canned lines, mutants of
  the check and live rows.
- bytecode-budget: rows for `--diff --context` stdout and the two NoCell capability stops, a line-break method name
  through `--max` and `--diff`, and a tool run whose time cap leaves no child behind. code-size-diff: new
  `test/code-size-diff-wasm.test.mjs` (4) for the documented Wasm limit; the live rows also find the Linux node folders.
- ic-diff `--self-test`: 85 -> 95 rows, code-size-diff: 104 -> 119. New `test/ic-diff-names.test.mjs` (115),
  `test/code-size-diff-names.test.mjs` (133) and `test/icsd-names-live.test.mjs` (180). The recorded node 26.8.2 logs
  are made again and keep their source rows.
- allocation-diff: `test/allocation-diff.test.mjs` 309 -> 355 tests and two rows in `test/build.test.mjs` for
  `--ablate`. 5 mocks cases `mocks/allocation-diff/ablate-*`; mocks are not in `npm test` (the maintainer's release
  run).
- One local full `npm test` at cbfc0e8 + the `--ablate` docs + the 1.8.0 release-step files as they stood before the
  README count paragraph, this bullet, LEDGER #263, the move of the release date to 2026-12-25, the Known limits bullets
  of inlining-budget-diff (Documentation, below) and the 600 s limit of the next bullet (the release gate,
  2026-12-24 22:04:10Z-22:55:28Z, node v26.8.2, macOS arm64, bash 3.2.57, 3078 s, load1 2.10 at start): 8560 tests,
  8461 pass / 0 fail / 99 skip. It is the second run on these files: the first had one failure, in a test of an old
  import-audit prototype that is not shipped (LEDGER #263). The 7352 of the 1.7.0 gate to 8560 is +1208; the ten
  new test files are 1106 of them, the other 102 are rows in older test files. A measurement, not a guarantee.
- `test/icsd-names-live.test.mjs`: one tool run may take 600 s, not 150 s. Five rows ran into the old limit on GitHub's
  macOS runners (node 24 and 26, CI run 51629599988); such rows take 18 s to 55 s on an M4 Pro. No verdict was wrong.

### Documentation

- `-h` of ic-diff and code-size-diff: a comma or a line break (code-size-diff: a TAB too) in ANY function name of the
  program makes the tool refuse, for every `--fn` (V8 writes names raw).
- README.md and llms.txt describe `allocation-diff --ablate FLAG DRIVER`: what it answers, the flag forms it takes and
  what `SAME` does not prove; README.md also has an example with its output. Both add the refused `--ablate` FLAG to
  their list of refusals that come after a node start: it can cost up to four short node starts.
- README and llms.txt, Known limits: inlining-budget-diff can read a function named `a>b`, `a@b` or `a (sfi` as `a`. The
  code that compares the names is the same in 1.7.0.

## [1.7.0] - 2026-12-24

Minor: deopt-diff counts the dependent-code invalidations of a function in its verdict (L9), and deopt-diff and
bytecode-budget now refuse a function name that looks like V8's own lines, with the limits below. No option was added
and no exit-code meaning changed, but some runs now read differently from 1.6.0. No other shipped script changed.

| Tool | 1.6.0 | Now | When |
|------|-------|-----|------|
| deopt-diff | SAME | DIFF | the two sides differ only in invalidations |
| deopt-diff | SAME or DIFF | NO-VERDICT | the invalidations differ between the runs of one side |
| deopt-diff | SAME or DIFF | NO-VERDICT | a function V8 optimizes, in `--fn` or not, has a line feed in the name V8 prints (not a computed key) |
| deopt-diff | SAME or DIFF | NO-VERDICT | a function name forged a compile or a deopt record |
| deopt-diff | SAME or DIFF | NO-VERDICT | another thread wrote into a compile line, or wrote a line starting with `[` into a bailout record |
| deopt-diff | SAME or DIFF | NO-VERDICT | a function has a deopt and an invalidation but no optimized compile in run 1 |
| bytecode-budget | a length, WITHIN, OVER, SAME or DIFF | NO-VERDICT | the body of a named function directly holds a function with a line feed in the name V8 prints (not a computed key) |
| bytecode-budget | a length, WITHIN, OVER, SAME or DIFF | NO-VERDICT | another thread wrote to stdout while V8 printed (accepted cost, below) |
| bytecode-budget | a length, WITHIN, OVER, SAME or DIFF | NO-VERDICT | the driver itself prints a `Handler Table (size = N)` line |
| bytecode-budget `--context` | NO-VERDICT | the columns | the driver prints text that looks like an instruction after the dump |
| bytecode-budget `--context` | NO-VERDICT | the columns | the function uses one of six context opcodes 1.6.0 did not list |

A `--max` gate that passed in 1.6.0 can therefore exit 2 now, for each bytecode-budget reason in the table that
ends in NO-VERDICT.

### Changed

- deopt-diff: a dependent-code invalidation now counts in the verdict (L9; commits b798610, 9d411a3). V8 prints
  `[marking dependent code ... for deoptimization, reason: R]` when a change elsewhere (a prototype, a field) makes
  optimized code invalid, also when that code is not on the stack and no bailout follows. In 1.6.0 such a pair read
  SAME. Now an invalidation on one side only, or one that differs in count, code kind or reason, reads DIFF (exit 1)
  with the line `    before=<n> after=<m>  [<fn>@<KIND>] dep-invalidate (<reason>)`.
  - Invalidations are part of the null control: one that differs between the runs of one side reads NO-VERDICT.
  - New reason, exit 2: `invalidation of '<fn>' without an optimized compile in run 1`.
  - A MAGLEV invalidation is dropped only when the same event (one unbroken group of `[marking dependent code` lines)
    also marks TURBOFAN_JS (node 22: TURBOFAN) code of the same function (same sfi address), for the same reason, with a
    higher opt id: that newer code had replaced it, and a full GC can remove its line (LEDGER #243, #252).
  - An invalidation of code on the stack gives both this record and its `deopt-lazy ((unknown))` deopt.
  - Output: every counts line now ends `<d> deopt(s), <i> invalidation(s)`, and every SAME / DIFF line ends
    `(before <d> deopt(s), <i> invalidation(s) | after <d> deopt(s), <i> invalidation(s))`. A script that matches the
    old `(before <d> | after <d>)` needs an update, and a stored suite-run baseline of deopt-diff reads `baseline moved`
    once.
  - Limits, in `-h`: a full GC between tier-up and the invalidation can remove every marking line of a function the
    driver does not use after it (seen on Node 22, 24, 26 and 27), so a pair where only one side collects can read DIFF,
    and one where both collect can read SAME. (The `-h` text of b798610 and 9d411a3 named Node 22 and the DIFF
    only; it is corrected here, no code line changed.) Two closures of one source function, one on MAGLEV and one on
    TURBOFAN_JS code, invalidated by one event, can read SAME: the trace does not tell them apart.
  - Tier: DETERMINISTIC for the parser and judge rows (`--self-test`); STATISTICAL on a user driver, as before.

### Fixed

- deopt-diff: a function name could forge a trace line (in 1.6.0; LEDGER #253). V8 prints names raw, line breaks
  included, so a crafted name can hold text that reads as V8's own. In 1.6.0 such a name could add a compile record (a
  function that was never optimized read SAME) or a deopt (a false DIFF), also when the function with the crafted name
  was only passed as a value and never ran. The run now reads NO-VERDICT for every `--fn`, exit 2:
  - a `[marking`, `[manually marking`, `[compiling method`, `[completed compiling` or `[disabled optimization for` line
    that is not whole, or that holds ` (sfi = ` twice: `compile: torn trace line`, `compile: a second (sfi = in the
    line`;
  - a line starting with `[` between a `[bailout (kind: ..` line and its `[bailout end.` line: `bailout: trace line
    inside a bailout record`;
  - a `[bailout end.` line with no open record: `bailout: end line without a begin line`.

  An ordinary function name that V8 prints with a line feed in it was read by 1.6.0 when that function was optimized but
  did not deopt, and now reads NO-VERDICT too. Not excluded, and said so in `-h`: a name that forges a complete,
  balanced begin / end pair, or one that brings the whole end of the only kind of line V8 prints it in.
- deopt-diff `-h`: a `worker_threads` Worker's records count as the main thread's; on V8 15.6 (node 27 alpha) `--opt` is
  refused, use `--turbofan`.
- bytecode-budget: text in a function name could stand in for V8's own lines (in released versions up to 1.6.0; fixed in
  9d411a3, LEDGER #251). A crafted name could hold a fake header, a fake length or fake instruction lines.
  Without `--context` it added lengths that do not exist (`38,9` or `38,9,9` for a function of 38 bytes); with
  `--context` on node 26 and later it could change the context numbers, hide NoCell stores or hide a `with` context.
  Three more shapes now count as a header not followed by its length, so the function reads `NO-VERDICT`: a function
  name that does not close on its own line, a header before the `Handler Table` line of the listing above it, and a
  `Handler Table` line with no listing open.
  - New refusal: a function whose body directly holds a function with a line feed in the name V8 prints (a quoted
    method or property name, or the name V8 infers for a function with none, as in `o['a\nb'].f = function ..`) reads
    `NO-VERDICT`; in 1.6.0 its length was read. Rename that function or property.
  - Accepted cost: an ordinary function can read `NO-VERDICT` when another thread writes to stdout while V8 prints its
    listing, because such a write can tear a line that holds a function name. REPORTED (2026-12-14, node v26.8.2, one
    capture per Worker text, 600 functions with one closure each): of the listings 1.6.0 reads, 26 of 199 and 35 of 166
    are now refused. A driver with no such writer pays nothing.
  - Known limit, in `-h`: V8 prints some names in the constant pool only (on node 22 and 24 every name; on node 26 and
    later one in code V8 drops as unreachable). Such a name is not refused when its first line ends in `>`; if its
    lines then keep V8's order, a `Handler Table` line, a header and its length, it adds a match that does not exist. It
    cannot hide or change the real one.
- bytecode-budget `--context`: a record ends at its listing's `Handler Table` line. Text a driver prints after the dump
  (for example a line that looks like an instruction) is no longer read; it used to end as `NO-VERDICT`. A header, a
  `Bytecode length:` line and a `Handler Table` line still count.
- bytecode-budget `--context`: six context opcodes V8 has were missing from the lists, so a function that used one was
  refused: on V8 12.4 `StaScriptContextSlot`; on 13.6 that one, `LdaScriptContextSlot`, `LdaLookupScriptContextSlot` and
  its `InsideTypeof` form; on 14.6 and 15.6 `LdaLookupContextSlot` and its `InsideTypeof` form. They appear in code run
  by `vm` scripts and in functions with a sloppy direct eval that read a script-scope `let`. None of them is a NoCell
  store and none creates a function context, so no printed column counts them.
- bytecode-budget `-h` and README: a function that calls eval directly is counted, not refused (V8 makes the eval's
  context in the eval'd script); `distinct` counts depth from the context current at each instruction, so two contexts
  can share one label.
- Correction of the 1.6.0 notes below: "A malformed line that names one function reads so for every other `--fn`" is too
  wide. When only the reason or the function name of a `[marking dependent code` line is at fault, the line is still
  whole and another `--fn` gets no refusal. 1.6.0 behaves so; only the sentence was wrong.

### Tests

- deopt-diff `--self-test`: 114 -> 140 checks (131 -> 157 with `--fixtures`). bytecode-budget `--self-test`: 123 -> 134
  (147 -> 158).
- New `test/deopt-diff-names.test.mjs` and `test/deopt-diff-names-live.test.mjs`: forged names and same-name
  invalidations, as canned traces and on real nodes. New `test/bytecode-budget-names.test.mjs`: real drivers with forged
  names on the running node, the same drivers on the 1.6.0 script as a must-fail control, and ten one-edit mutants of
  the shipped script.
- deopt-diff invalidation records, gated end to end: recorded v26.8.2 traces (reason, tier and count, each with its own
  mutant), damaged and orphan marking lines, the report before L9 kept byte for byte, apart from the new count wording,
  on traces without an invalidation, and a live driver pair on the node that runs the tests.
- Known-answer corpus `mocks/` (repo-only, not part of `npm test`): deopt-diff 20 -> 25 cases, 264 -> 269 in all.
  `off-stack-invalidation` turns from a SAME limit into a DIFF; six more cases are re-pinned to the new lines. New:
  - `invalidation-same-name`: two methods with one name lose one invalidation: DIFF (node 22, no Maglev: SAME).
  - `guard-forged-name`: a name that forges a deopt: NO-VERDICT.
  - `gc-superseded-maglev`: a full GC on one side only, the function still in use after it: SAME.
  - `gc-unused-function`: the same with a function nothing uses after the GC: the documented false DIFF.
  - `dep-invalidate-proto`: a prototype property written after tier-up invalidates off-stack code: DIFF.
- One local full `npm test` at d4901e7 + the 1.7.0 release-step files as they stood before the README count paragraph,
  the Known limits bullets (Documentation, below) and this bullet (the release gate, 2026-12-24, 09:45:12Z-10:29:21Z,
  node v26.8.2, macOS arm64, bash 3.2.57, 2648 s, load1 2.20 at start): 7352 tests, 7305 pass / 0 fail / 47 skip. The
  6963 of the 1.6.0 gate to 7352 is +389; the eight new test files are 359 of them (99 + 111 + 11 + 16 + 18 +
  10 + 5 + 89), the other 30 are rows in older test files. A measurement, not a guarantee.

### Documentation

- RECIPES.md (repository only, not in the package): recipes from one line per tool to a measuring program for a whole
  module, with the real output of every command, how to read tier-up, and 17 common mistakes with their messages.
- README and llms.txt, Known limits: ic-diff and code-size-diff read a function named `get /users` as `get`. Every
  earlier release that has the tool does this too.

## [1.6.0] - 2026-12-13

Minor: bytecode-budget `--context` and `--slots` (L12). Two tools refuse more: deopt-diff reads NO-VERDICT on a run with
a `[marking dependent code` line it cannot trust (L9 G1), and shape-diff refuses `--disallow-developer-only-features` in
`--v8-flags` (F-DEVFLAG). No exit-code meaning changed, and no other shipped script changed.

### Added

- bytecode-budget `--context` and `--slots` (L12; commits 90e69dc, 584f6bd, e66cf61). `--context` works in report mode
  and in every `--diff` form (driver pair, ref, file) and adds one line per matched function: `len`, `ctx` (slots of
  the function context its body creates), `nocell` (its NoCell context stores, with the distinct targets), `reg`
  (Register count), `frame` (Frame size) and `star16` (its Star rN instructions with N >= 16). `--slots` adds the
  store targets. In a diff the verdict compares (len, ctx, nocell, reg), not the length alone; `SAME` and `DIFF` read
  as `-h` and the README say, and a `DIFF` names the columns that moved in a `changed:` list (or `changed: pairing`).
  `nocell` reads `-`, never 0, on a node with no NoCell opcodes or a V8 version outside the census, with one NOTE line
  in the head. Refused, exit 2 before any spawn: `--context` with `--max`, `--context` with `--self-test`, `--slots`
  without `--context`. `--context` costs one more spawn, `<node> -p process.versions.v8`; exit codes are unchanged.
  Root `bytecode-budget.sh` sha256-8 deeee04c -> 31cd9591. Tier: DETERMINISTIC (`--self-test`, the fake-node rows and
  the recorded real code); on a live driver a run-to-run change of any printed column is `NO-VERDICT`.
  - What it does not show is in the `-h` text, README and llms.txt (Limits of `--context`). The one most easily read too
    far, quoted: "Its len can change when a slot number needs a wide operand on one side, a context between the two
    appears or goes away, or a variable it uses turns from var to let / const or back (reg can move then too)."
  - Position markers (e66cf61): V8 can print a source position marker before a bytecode line. The `--context` reader
    takes the four that the V8 binaries hold: `S>`, `E>`, and on node 26 / 27 also `s>` (for example at the `next()`
    call of a for...of loop) and `e>` (no dump has shown one yet). A line with any other marker is not read, and the
    function reads `NO-VERDICT`.
  - Without `--context` the output is held equal to the frozen v1.5.1 root (commit 81cc8f6, sha256-8 deeee04c) only as
    far as `test/bytecode-budget-parity.test.mjs` goes: the refusals, both self-tests and the live cases. The
    `--self-test` output is held by a prefix rule: the frozen output without its last two lines (a blank line and the
    count line) is a byte prefix of the new one, followed by the new `ctx:` rows, a blank line and the new count line.

### Changed

- deopt-diff: a run whose trace holds a `[marking dependent code` line the parser cannot trust now reads NO-VERDICT
  (exit 2); up to 1.5.x such a line was ignored (L9 G1, commit 71bdc2a). The reason is `unparseable trace line naming
  '<fn>' in run <k>: <why>`, with `<why>` one of:
  - `marking: torn trace line`, for every `--fn`: the line is cut short, holds a second head, or is such a head after
    other output on the same line (another thread or the driver wrote into it). A malformed line that names one function
    reads so for every other `--fn`;
  - `trace text not at line start`: a whole marking line naming fn after other output on the same line;
  - for a line at line start that names fn: `marking: no space after the prefix`, `marking: no code object`,
    `marking: code kind`, `marking: malformed function`, `marking: function name`, `marking: opt id`,
    `marking: no for-deoptimization text`, `marking: text after the reason`, `marking: empty reason or a tab`,
    `marking: CR or bracket in the reason`.

  A driver that itself prints such text is read as V8 trace output, as before for `[bailout` and `[completed compiling
  `. A run that was already NO-VERDICT can name another `<why>` (a bailout line of fn with a torn marking head glued
  on: "bailout: after code tier" -> "marking: torn trace line"). A run with none of these lines prints the same report
  and exits with the same code as before. Self-test 107 -> 114 checks (124 -> 131 with `--fixtures`). Tier:
  DETERMINISTIC (`--self-test`).

### Fixed

- shape-diff (F-DEVFLAG): `--v8-flags --disallow-developer-only-features` could give a wrong SAME. On a V8 that has the
  flag it turns off `--trace-elements-transitions` and `--trace-generalization`, so the tool read two empty streams: a
  PACKED_SMI -> PACKED_DOUBLE elements change, DIFF without the flag, read SAME with it. Seen on node
  v27.0.0-alpha.0.1.0 (V8 15.6); node 22.23.5, 24.22.3 and 26.13.1 do not have the flag. Now the flag, in the dash or
  the underscore form, is refused on every node, exit 2, before any node spawn: `shape-diff: --v8-flags must not set
  <flag>: it turns off the V8 trace flags this tool reads`. The `-h` text, README and llms.txt name it. Root
  `shape-diff.sh` sha256-8 31d6ac87 -> 7d8db05d; `--self-test` stays 314 checks. Two new tests in
  `test/shape-diff-live.test.mjs` (repo-only): the refusal, and the wrong SAME on a root copy without it (only a node
  that has the flag, else a named skip).

### Tests

- bytecode-budget `--context` (L12; repo-only, in `npm test`; DETERMINISTIC): `bytecode-budget.sh --self-test` 69 ->
  123 checks (50 `ctx:` rows in L12 G1, 69 -> 119; 4 more with the position-marker fix, 119 -> 123) and `--fixtures`
  93 -> 147. The count pins in the test files that read them moved with it.
  - NEW `test/bytecode-budget-context.test.mjs`: 170 fake-node tests (report mode). NEW
    `test/bytecode-budget-context-diff.test.mjs`: 35 (`--diff`). NEW `test/bytecode-budget-realcode.test.mjs`: 22
    tests on 41 recorded traces of 5 pairs (one pair is a patch that never landed); 20 pass / 2 skip on a host with no
    gawk and no mawk.
  - NEW 47 mutants of the `--context` code (51 kill runs: 34 killed by `--self-test`, 17 by fake-node rows; the 4 column
    mutants run in both), each of which must read KILLED: `test/bytecode-budget-ctxmut-meta.test.mjs` (15),
    `-offline-a` (15), `-offline-b` (15), `-offline-c` (13) and `-e2e` (34), 92 tests, with the shared
    `test/bytecode-budget-ctxmut-lib.mjs`.
  - `test/bytecode-budget-parity.test.mjs`: 129 -> 146 tests (must-fail controls M1-M7, M9 and C1-C3, the four compare
    branch controls, and two rows on git's auto-maintenance, LEDGER #246). Helpers:
    `test/bytecode-budget-context-rows.mjs`, `test/bytecode-budget-parity-m7.mjs`.
  - NEW `test/bytecode-context-docs.test.mjs`: 12 tests, doc truth of the `--context` text.
- CI (ci.yml, repo-only): the ubuntu legs on node other than 22 are configured to run `bash bytecode-budget.sh
  --self-test` with a fail-closed mawk first on PATH (step `bytecode-budget --self-test (mawk first)`, commit
  15771f8); the count is derived from the PATH-awk run and may not fall below 119.
- Mock corpus (repo-only, not in `npm test`; run `mocks/run.mjs` on real V8): 256 -> 264 cases, bytecode-budget 21 -> 29
  (commit 65f1726). Seven of the eight new cases run `--context`; the eighth, `context-length-blind-ctx-grew`, is the
  control without it (length alone reads SAME). The cases see which columns moved, not their direction or values.
- Other test changes since 1.5.2: `test/import-audit-b7stall.test.mjs` 17 -> 20, `test/import-audit-namekill.test.mjs`
  6 -> 7, `test/import-audit-qa.test.mjs` 16 -> 17 and `test/import-audit-b2.test.mjs` 27 -> 28 (commit 5ee05db); two
  tests in `test/shape-diff-live.test.mjs` (the Fixed entry above).
- One local full `npm test` at 22c9bea + the 1.6.0 release-step files as they stood before the README count paragraph,
  the README "counted in the total above" line of the bytecode context mode and this bullet (the release gate,
  2026-12-13, 20:09:19Z-20:49:49Z, node v26.8.2, macOS arm64, bash 3.2.57, 2430 s, load1 2.33 at start): 6963 tests,
  6938 pass / 0 fail / 25 skip. The 6607 of the 1.5.2 gate to 6963 is +356: 170 + 35 + 22 + 92 + 12
  (bytecode-context-docs) + 17 (parity) + 6 (import-audit, above) + 2 (shape-diff-live). A measurement, not a guarantee.

## [1.5.2] - 2026-12-11

Patch: allocation-diff no longer reads a GC that lands between the guard's last profiler stop and the exit fence as a
lost trace line (S1-DELTA, LEDGER #138 H2). allocation-diff gains one REPORTED line and two NO-VERDICT texts, its
guard's fd-3 line is now `<count> <delta>`, and its `-h` text changed. No flag and no exit-code meaning changed, and no
other tool's flag, exit-code meaning, verdict or reason string changed.

### Fixed

- allocation-diff (S1-DELTA, commit 51185b6; LEDGER #138 H2): a GC that lands between the guard's last profiler stop
  and the exit fence no longer reads as a lost trace line (the false NO-VERDICT "trace lost 1 GC line"). The guard
  preload writes "<count> <delta>" to fd 3 (delta = a DISTINCT window match against a third GCProfiler started right
  before the exit fence; NV on a tie or a malformed record; 0 when process.exit() skips the 2nd profiler); count =
  trace + d is accepted when d <= delta and d <= the GC lines after the fence, with one REPORTED line per such run. NV
  and any other excess still refuse; the refusal now names the window and the lines after the fence. An old one-field
  fd-3 line reads "no guard count". A fork()ed (IPC) child's preload writes no count while its channel is open (its fd
  3 is the IPC channel; Q-S1-FORK (a)), so a driver that forks still reads "gcn given twice". Self-test 90 -> 106
  checks. Root `allocation-diff.sh` sha256-8 1f143332 -> 65bb1549. Tier: the judge and the preload are DETERMINISTIC
  (`--self-test` and the `test/allocation-diff-s1.test.mjs` rows); a verdict on a user driver stays STATISTICAL.
  - New NO-VERDICT texts (a refusal of a count above the trace):
    `trace lost <d> GC line(s) in run <k> (guard count <c>, trace <g>, window <delta>, after the fence <a>)` (delta
    >= 1 and d > delta or d > a) and
    `trace lost <d> GC line(s) in run <k> (guard count <c>, trace <g>, window match a tie)` (delta NV). The plain
    `(guard count <c>, trace <g>)` form stays for delta 0.
  - New REPORTED line, one per accepted run:
    `  <side>: run <k> guard count <c> = trace <g> + <d> GC line(s) after the exit fence (window <delta>)`. It can
    stand above a NO-VERDICT that a later run or a later check gives.

### Documented limits

- allocation-diff window match (S1-DELTA; stated in the `src/allocation-diff.sh` header, README and llms.txt; LEDGER
  #138 (j)). Residuals of the count = g + d accept:
  - R1: a GC between the 3rd profiler's start and the gcn write (its line before gcn) plus a lost line plus any line
    after gcn reads as an accepted window GC; so does such a GC plus one the guard counts twice (its 1st and 2nd
    profiler) plus any line after gcn.
  - R2: an R-only record whose key equals Q's last pre-window records exactly, those keys unique in both lists, reads
    as a window GC (an accept also needs a count fault).
  - R3: a real window GC whose key differs between Q and R reads delta 0 and is refused.
  - R4: a window GC whose fence printed no other GC line before gcn still reads the p = 0 NO-VERDICT.
  - R5: a window GC whose key equals a fence GC's reads NV and is refused.
  - R6: after process.exit() before 'beforeExit' delta reads 0, so a window GC is refused as before the match.
  - Tier: design (R1-R6 are limits, not gated; no test compares the README / llms.txt copies with the header).

### Tests

- allocation-diff S1-DELTA (repo-only, in `npm test`; DETERMINISTIC). `test/allocation-diff.test.mjs`: 278 -> 309
  tests (309 pass; linux lu-ci-arm64: 309 tests, 307 pass / 2 skip). `test/allocation-diff-fixtures.test.mjs`: 13 ->
  15 (15 pass). NEW `test/allocation-diff-s1.test.mjs`: 13 tests, 13 pass (a node:vm harness over the shipped gcn.cjs
  bytes: event order, tie controls S-a..S-f, a 44,044-pair brute force against a reference DISTINCT, zero young GCs
  over 2,000,000 matches with a must-fail control, retention, the IPC guard). S1-DELTA adds 46 tests in total.
  Re-pinned, counts unchanged: audit-g3 (20), audit-g0 (88), env-strip (27), ext-audit-alloc (55), nonpath-cr-refuse
  (466; its [AD] self-test count 90 -> 106).
- NEW `test/bytecode-budget-parity.test.mjs` (L12 G4, commit f304ee4; test-only, repo-only, ships nothing): 129 tests
  (2 harness, 113 refusal rows, 2 self-test, 8 live, M8a-c, 1 teardown). Parity of bytecode-budget's mode-off output
  (the refusals, both self-tests, the 8 live cases) against the frozen v1.5.1 root (commit 81cc8f6,
  `bytecode-budget.sh` sha256-8 deeee04c). DETERMINISTIC.
- CI (ci.yml, repo-only): the ubuntu `shellcheck (report only)` step is now the gate `shellcheck (baseline gate)`
  (8e33977, Q-E2-GATE): `.github/shellcheck-baseline.txt` holds one line per shipped bash root and code (shellcheck
  0.11.0); the step is red when a count rises above its line, a pair is new, shellcheck is missing on an ubuntu leg or
  exits with rc > 1, the baseline file is missing or empty, or package.json bin names no `.sh` root; a fall prints a
  notice. 5942994 raises the `allocation-diff.sh` SC2004 line 5 -> 6 for the S1-DELTA root (Q-SC2004). macOS legs stay
  skipped.
- One local full `npm test` at 5942994 + the 1.5.2 release-step files as they stood before the README count paragraph,
  the CI bullet above, this bullet and the ROADMAP 1.5.2 lines (the release gate, 2026-12-11 17:10:19Z-17:48:09Z, node
  v26.8.2, darwin arm64, load1 1.43 at start, QUIET): 6607 tests, 6585 pass / 0 fail / 22 skip. A measurement, not a
  guarantee.

## [1.5.1] - 2026-12-11

Patch: the import-audit CLI refusals and run-loop count (IA-B1), the import-audit driver holes and the end-marker
EAGAIN cause (IA-B2) with their documented limits, and a narrower `--timeout` race in the suite-run `--self-test`.
import-audit gains refusals and NO-VERDICT reasons, and its `-h` text changed (IA-B2). No other tool's flag,
exit-code meaning, verdict or reason string changed.

### Fixed

- import-audit CLI (IA-B1, commit d630dbe; rulings A23, A24, A31). B1 changed no `-h` byte; of these changes only the
  run-loop count is in the 1.5.1 `-h` (a NO-VERDICT cause added by IA-B2). Root `import-audit.sh` sha256-8 ae5b37e7 ->
  6e36baa4.
  - `--runs` and `--timeout` take decimal digits only, at most 2 (`--runs`) / 3 (`--timeout`) digits, and are read with
    `10#`. Before, `--runs 024` ran 24 audits (octal in the test, decimal in `seq`) and a 20-digit `--timeout` wrapped
    in 64 bits. A refused value is echoed as typed (`--runs must be 2..20, got '024'`); a value inside the digit cap
    but out of range is echoed normalised (`'01'` -> `'1'`).
  - `--v8-flags` refuses `--stress-concurrent-inlining` and `--predictable-gc-schedule` (they move tool-owned flags):
    `--v8-flags must not set <flag>: conflicts with tool-owned trace flags`.
  - A resolved node path that holds `=` is refused (`env` would read it as a NAME=value operand, not as the program):
    `node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the
    program): <path>`.
  - `GREP_OPTIONS` is unset (BSD grep obeys it; `-q` / `-v` could flip a verdict).
  - The run loop counts its audits. When `seq` ran 0, too few or too many audits the tool dies with
    `the run loop ran <N> of <R> audits (is seq missing or failing?)`; when `seq` printed R words whose last is not R
    (e.g. `1 1 1` for `--runs 3`) the verdict reads NO-VERDICT with `NO-VERDICT -- the run loop ended at run <k> of
    <R>`.
- import-audit driver (IA-B2; rulings A27-A30, A33, A34, A38-A43). Root `import-audit.sh` sha256-8 6e36baa4 ->
  bb3b528b. `-h` now carries the new text.
  - I1: an assignment to `Buffer` or `process` during import is seen, by identity (each getter runs once before the
    baseline and once after import).
  - I2: microtasks and `process.nextTick` callbacks queued at import are drained inside the window.
  - I4: a global lexical binding made by a classic script (vm.runInThisContext or vm.Script) that shadows an existing
    own global with a plain-identifier name reads `G changed <key> [lexical]`;
    `--v8-flags --disallow-code-generation-from-strings` now reads NO-VERDICT through the protector liveness canary
    (`protector liveness canary failed (driver exited 1)`).
  - I5: a stdout write the module left unwritten at window end reads NO-VERDICT (`the module left <n> bytes unwritten
    on stdout at window end (a write larger than the pipe buffer (8192 bytes on macOS))`).
  - I9: the key formatter (fmtKey) no longer uses RegExp.
  - End-marker EAGAIN (A38 / A39): the driver retries the end-marker write (bounded) only to land the marker; any
    EAGAIN there now reads `fd 1 pipe full at the end marker (EAGAIN): trace lines may be lost` instead of `driver
    exited 1`. Both are NO-VERDICT; never CLEAN, because V8 trace lines on the full pipe may be lost.
  - Tier: DETERMINISTIC (the `test/import-audit-b2.test.mjs` rows; the I5 and end-marker EAGAIN rows run on darwin
    only and skip elsewhere with a stated reason).
- suite-run `--self-test` (sr-j04; ruling Q-SRJ04-FIX). Rows P01-P03 and S12 ran their fake under `--timeout 1`:
  on a stalled host the watchdog's TERM could land before the fake had logged its pids and set its trap, and the
  row read FAIL (seen once in a local gate, 1 of 138 checks). The fakes now take their pgid, set the trap, start
  the grandchild and log both pids first, and the four rows use `--timeout 3` (wall bounds 8 / 12 / 8 s). This
  narrows the race; it does not close it. 138 checks. Root `suite-run.sh` sha256-8 1f36d5d0 -> 93c44aa0.

### Documented limits

- import-audit (IA-B2; stated in `-h`, README and llms.txt; LEDGER #182). Not detected (the `-h` texts):
  - I3: work a module starts at import whose callback needs a later event-loop turn (crypto, zlib; on node 26 / 27
    also fs callbacks and fs/promises) is not seen: node lists no active resource for it; the same fs.readFile
    module reads DIRTY (`H FSReqCallback`) on node 24 and CLEAN on 26 / 27.
  - I12: a module that makes a write larger than the pipe buffer (8192 bytes on macOS) to stdout at import reads
    NO-VERDICT.
  - I1 residual (A34): an assignment to performance (on node 26 / 27 also localStorage, sessionStorage) is not seen:
    node's setter for these accessor globals keeps the descriptor.
  - I4 residual (A27): global lexical bindings made by a classic script (vm.runInThisContext or vm.Script: const /
    let / class at its top level) are not globalThis keys and are not seen when the name is new.
  - A40 (1): a protector invalidation or GC line V8 drops while a stdout write MODULE made at import keeps the fd-1
    pipe full mid-window, when the pipe drains before the end marker (a pipe still full at the end marker reads
    NO-VERDICT).
  - Tier: design (no gate; the docs test checks the README / llms.txt copies), except I12, DETERMINISTIC on darwin
    (row `b2:A3:print-8193`) and REPORTED only on Linux (`b2:A3:linux-report` asserts nothing), and the I4 residual,
    DETERMINISTIC (limit row `b2:A5:ctl-new-name`). The I3 per-major fs.readFile reading is REPORTED (not gated).

### Tests

- IA-B1 and the L13 gates (repo-only, in `npm test`). `test/import-audit-cli.test.mjs`: 129 -> 152 tests (+23 net; 5
  `[T4]` / `[T5]` rows renamed by widening their text), 152 pass (node v26.8.2, private copy with .git, quiet lock,
  2026-12-10, tree d630dbe). At the release: 154 tests, 154 pass (+ [T5 why] in 1f3c5b6 and [T5 why-cap] in 16e7f32;
  node v26.8.2, 2026-12-11, tree 16e7f32), so 129 -> 154 for 1.5.1.
- `test/code-size-diff-replay.test.mjs` (helper `test/csd-replay-lib.mjs`, no tests): 9 tests, 8 pass / 1 skip (the
  opt-in SHOW row). Replays the 12 TF / SP v26.8.2 fixture logs through the built root with the replay node (0 real
  node spawns): 8 base pairs and 62 seeded corruption cells (mulberry32 seed 23). DETERMINISTIC; the exit pin and the
  cell-digest are regression pins.
- `test/cw-portpin.test.mjs`: 56 tests, 56 pass. Pins the shipped shape-diff class-window engine to the research
  prototype on the 46 committed canned logs of `research/class-window/cases` (fake node, no live node).
- `test/cw-fuzz.test.mjs` (helper `test/cw-fuzz-lib.mjs`, no tests): 80 tests, 80 pass, 48 pinned seeds. A seeded
  grammar fuzz of the class-window classifier on real node against the prototype; live rows run on V8 12.4 / 13.6 /
  14.6 / 15.6 and skip on any other V8; 8 seeds also run the shipped `shape-diff.sh`.
- `test/import-audit-b2.test.mjs` (NEW, IA-B2): 27 tests, 26 pass / 0 fail / 1 skip (the linux-only REPORTED probe
  row); rows marked "darwin only" in their titles skip elsewhere with a stated reason. Measured on darwin node
  v26.8.2 in private copies (root bb3b528b).
- `test/import-audit-awk-units.test.mjs`: 5 -> 10 tests. `test/ia-mutants-meta.test.mjs`: re-anchored to the new
  root (no new test), 37 tests, 37 pass (root bb3b528b).
- census [H7] keys each planted pid by pid + start time, so a recycled pid is no plant (new row
  [H7-identity]; the PLANTED floor is 10, 7 on a refusal leg). The cli T4 / T5 / VS failing sets keep each
  failing row's full assertion text (new row [T5 why]).
- census [NBW-retention] reads the row's own pid ledger through a new watchdogRow `ledgerTo` copy, so a fast
  audit that kills the watchdog before its sleep execs no longer reads as vacuous; plantAlive allows 2 s of lstart
  slack (Linux procps); new census row [H7-closed] pins plantRows' fail-closed ps branches and new cli row
  [T5 why-cap] pins rowWhy's 80-line cap and its cut marker.
- `test/suite-run-selftest.test.mjs`: 4 -> 5 tests. ST1, ST2 and SR-CI1 put every FAIL + want line first in their
  messages (a gate red now names its row); SR-CI2 holds the fake's pgid `ps` 1.5 s: red on 7219bde (P01-P03,
  S12), green on the new root.
- `test/import-audit-qa.test.mjs` (NEW, IA-QA): 16 tests, 16 pass (node 26.8.2, darwin). The 1.5.1 qa boundary
  rows, written from the rulings apart from the coders' rows: the `--runs` echo and digit-cap edges (`00` echoed
  `0`; `020` and 2^64 + 2 refused as typed, 0 node calls), the ruled `-h` texts (the Not-detected residuals, the
  W, disallow-codegen, run-loop and EAGAIN NO-VERDICT causes with the A40 placements, the identity sentences) and
  the README / llms.txt copies of the run-loop and EAGAIN causes and the identity sentences. 15 rows are red on
  the pre-fix build (root ae5b37e7, docs at 278f34f); a real-node temp-dir retention control passes on both.
  `test/import-audit-docs.test.mjs`: the Testing RED (history) pin names the new file.
- CI (ci.yml, repo-only): the provenance step also prints `ps --version` and the procps dpkg version (E1,
  Q-E1-PSPROV); a new report-only `shellcheck (report only)` step on the ubuntu legs runs `shellcheck -s bash -f gcc`
  over the shipped bash roots and never fails the job (E2, Q-E2-STEP). Neither gates anything.
- One local full `npm test` at d630dbe (IA-B1; the maintainer's gate, 2026-12-10 08:29:59Z-09:06:31Z, load 2.26, QUIET):
  6379 tests, 6358 pass / 0 fail / 21 skip. A measurement, not a guarantee.
- One local full `npm test` at ff0b30c (the maintainer's gate, 2026-12-11 03:06:19Z-03:42:11Z, node v26.8.2, darwin
  arm64, load 2.08 at start): 6432 tests, 6410 pass / 0 fail / 22 skip. A measurement, not a guarantee.
- Repo-only (no shipped script). 12 new real-V8 mocks (`mocks/`, not in `npm test`; the maintainer's release
  run): `ic-diff` `poly-to-mega-diff-offset` and `homomorphic-to-mega`, `inlining-budget-diff` `maglev-turbo-split`,
  `import-audit` `nv-t2-01` .. `nv-t2-07` (7), `bytecode-budget` `array-destructure-grew` and
  `using-vs-try-finally-grew` (Node 22 cannot parse `using`: its `expect_by_major` 22 is the documented driver-exit
  NO-VERDICT, ruling A21). Corpus 244 -> 256 cases (ic-diff 20, inlining-budget-diff 17, bytecode-budget 21,
  import-audit 93). 8 cases are held until the tools document their per-major / per-flag variance in `-h`
  (rulings A16, A22).
- `test/ic-diff-fixtures.test.mjs` (13 tests) and `test/allocation-diff-fixtures.test.mjs` (13 tests): the S-9
  real-trace fixtures, replaying v26.8.2 captures through the built roots with a fake node (`replay-node.sh`).
- `test/live-premises.test.mjs` (3 tests): the ArrayBufferDetaching DIRTY row on node 24 / 26, the turbolev
  implication premise, one real-node suite-run round trip.
- `test/mocks-runner.test.mjs`: the import-audit pins now count 93 cases.

## [1.5.0] - 2026-12-09

Minor: suite-run, a tenth command, with the fixes of its 2026-12-08 audit. It is a runner over the seven
driver-pair tools, not a tool. No other shipped script changed; no flag, exit-code meaning, verdict or reason string
of the nine tools changed.

### Added

- suite-run (`suite-run.sh`, `bin: suite-run`, in `files[]`): a new, tenth command. It is the runner, not a tool: it
  decides nothing itself and never judges a baseline move. `suite-run.sh [--tools DIR] [--baseline DIR] [--timeout SEC]
  [--node BIN] [--only NAME[,NAME]] [--before-ref REF --after-ref REF | --before FILE --after FILE] PKG_DIR` runs the
  seven driver-pair tools (allocation-diff, bytecode-budget, code-size-diff, deopt-diff, ic-diff,
  inlining-budget-diff, shape-diff) over every pair under `PKG_DIR/bench/lite/<name>/`, keeps each tool's report body
  as a baseline, prints what moved and exits with the highest per-run status (2 > 1 > 0); the last stdout line is
  `VERDICT SAME|DIFF|NO-VERDICT`. A pair has a `lite.conf` (`tools=`, `fn=`, `<tool>.fn=`, `v8-flags=`, `runs=`,
  `module=`, per-tool extras; a duplicate or unknown key is refused) and one of two forms: two-driver (`before.mjs` +
  `after.mjs`) or staged (`driver.mjs` + `module=REL`, run against two versions of the module from
  `--before-ref` / `--after-ref` or `--before` / `--after`; a conforming DIFF on two byte-identical staged modules is
  demoted to NO-VERDICT). Baselines live in `PKG_DIR/bench/lite-baseline` (`--baseline`): `<tool>.txt` is the report
  body, with the notes `new baseline`, `baseline moved` (old body kept as `<tool>.prev.txt`) and `baseline kept (no
  verdict)`; a move never changes the exit. `--timeout SEC` (1..99999, default 600) kills the tool's whole process
  group on expiry and names that run NO-VERDICT. `--tools DIR` defaults to the directory of the script with its own
  symlinks followed, so `./node_modules/.bin/suite-run PKG_DIR` and `npx suite-run PKG_DIR` need no `--tools`. Every
  tool run gets stdin `/dev/null` and a private `TMPDIR`. There is no `--node-version`; a baseline is keyed on nothing.
  A pair whose `tools=` names ic-diff ends NO-VERDICT on node 22 and 24 (ic-diff's own limit), so the whole run exits 2
  there. Locking is the caller's: hold ONE lock around the whole run. It does not run import-audit or alloc-per-op.
  `--self-test` runs canned checks on fake tools (exit 0 / 1), `-h` exits 2. Tier: the runner's logic is
  DETERMINISTIC; a verdict on a real pair is STATISTICAL (REPORTED only). bash >= 3.2.
  The 2026-12-08 audit fixes are part of this entry (first released in 1.5.0). New refusals, exit 2 with nothing
  spawned: on a run without `--only`, a hidden (dot-named) directory that holds a `lite.conf` or cannot be searched
  (a name that starts with '.' is never a pair; a hidden directory without a `lite.conf` and a hidden dangling link are
  ignored), and a dangling link under a plain name; a `PKG_DIR` or `--tools` path with a symlink before `..` that names
  another directory than the one checked; a link at `BASE/<name>` (`BASE` itself may be a link) or at any of the six
  baseline files of a tool, and a baseline file that exists and is no regular file; `--baseline` inside
  `PKG_DIR/bench/lite` by any spelling, also through a pair's own baseline directory; and three `is not readable`
  refusals (`lite.conf`, `before.mjs` / `after.mjs`, `<tool>.sh`). The runner handles SIGINT, SIGTERM, SIGHUP, SIGQUIT,
  SIGUSR1, SIGUSR2 and SIGALRM (each kills the tool's process group, removes the private TMPDIR and ends
  `suite-run: interrupted (SIG<NAME>)` + `VERDICT NO-VERDICT`, exit 2). It unsets `GREP_OPTIONS` and turns noglob,
  noclobber, dotglob, nullglob and failglob off for itself; a tool it starts no longer inherits those five options from
  an exported SHELLOPTS / BASHOPTS. A bare `--node` name found through a relative, empty or `.` PATH entry is joined to
  the cwd once and handed on as one absolute path. `--only` compares whole names. `-h` says a bad flag in `v8-flags=`
  is a value only a tool can judge, lists `GREP_OPTIONS` among the unset variables and states the hidden-name rule.
- CI (ci.yml / nightly.yml): a new `suite-run --self-test` step in each workflow. package.json's description now reads
  "nine bash scripts, one node tool".

### Fixed

- Docs: README and llms.txt said the shape-diff `--self-test` has 58 rows. It has printed 314 `ok` lines since 1.3.1
  (rows 59-314 are the class-window rows; test/shape-diff.test.mjs pins the count). Both now say 314 and name the
  row ranges. No script changed.

### Tests

- The runner's test files, 317 tests in six files. `test/suite-run-audit.test.mjs` (183): the 2026-12-08 audit rows
  (the teeth rows also run on the 925c893 root read from history).
  `test/suite-run.test.mjs` (66): staged pairs and the P0 rows (the
  five defects of the frozen research draft, each non-null on the draft (P0-a only under bash < 4.4)).
  `test/suite-run-g1.test.mjs` (44): the runner core (refusals, conformance cases, worst-exit rule, baseline moves, the
  timeout census, the exact argv order for all seven tools). `test/suite-run-selftest.test.mjs` (4): the gate of
  `suite-run.sh --self-test`, which prints 138 `ok` lines, and row SR-CI1: a PATH `ps` shim makes the self-test's
  cleanup race certain (red on the fd5e719 root). `test/suite-run-stage.test.mjs` (9): the seventh refusal and
  the two-pair stage probe. `test/suite-run-mutants.test.mjs` (11): the mutants, each making exactly its pinned checks
  non-null. `test/suite-run-rows.mjs` and `test/suite-run-g1-rows.mjs` are helpers with no tests of their own.
- `test/pack.test.mjs`: new rows for the packaging (the `suite-run` bin / `files[]` / description pins, one
  `suite-run --self-test` step per workflow, and the installed `node_modules/.bin/suite-run` default `--tools` row
  with its must-fail twin on the 5434177 root); test count 47 -> 53.

## [1.4.3] - 2026-12-06

Patch for the two flake families of the 1.4.2 push CI (run 47614117063): the import-audit self-test re-runs a check
once when a drain cat is killed at the 60s bound, and one alloc-per-op test row gets a wider margin. No CLI flag,
exit-code meaning, verdict or reason string changed; one self-test stderr note is new.

### Fixed

- `import-audit --self-test`: a stub-run check whose drain cat is killed at the 60s bound is re-run once; a second
  hit is that check's FAIL. The cause is a host stall of one drain cat, seen on macOS CI only (LEDGER #183 / #184 /
  #214: 3 hits in 8 macOS leg-runs of 1.4.2, 0 in 8 ubuntu leg-runs; not reproduced locally). The re-run writes one
  stderr note, `self-test: drain cat killed at the 60s bound; re-running the check once`; the stdout format is
  unchanged. A real audit never re-runs: it still reads NO-VERDICT and names the kill (Q-LR3C-F1 (a)). No CLI flag,
  exit-code meaning, verdict or reason string changed. All 26 `--timeout 60` stub sites of the self-test go through
  the re-run, among them the nullctl check that the 1.4.2 tag run (47614119213) hit.

### Tests

- `test/import-audit-b7stall.test.mjs`, 5 -> 11 tests. The 6 new rows: R-census (the recognizer line once, the 26
  stub sites through `st_run`), R-ctl (no stall: 0 notes), R-once (1 stall: the check reads ok, 1 note), R-twice (2
  stalls: the check FAILs), R-reset (three sites stalled once each: 81 ok, 3 notes) and R-revert (the 6830830 root,
  which has no re-run, FAILs the once-stalled check). The stall rows run copies of the root with a 10 s bound.
- `test/alloc-per-op-fixb.test.mjs` (22 tests, count unchanged): the A-B7 gate row ran its NO-VERDICT case at
  `--n 1000000`, where one window of noise (+0.293 B/op on ubuntu node 24, push run 47614117063) crossed the band
  edge and the row read exit 1. It now runs at `--n 100000` (hiFixed 10.48576, band edge about box + 10.26 B/op),
  asserts the band and the in-band arithmetic from the run's own JSON, and floors the box size (a one-off only adds
  bytes). The mutant M7a still fails the row (LEDGER #215). Test only: `alloc-per-op.mjs` is unchanged.
- `npm test`: 5892 tests, 5872 pass / 0 fail / 20 skip in one local run (2026-12-06, node v26.8.2, macOS arm64,
  /bin/bash 3.2.57, 2158 s, host PRELIMINARY at start (load1 2.48 vs baseline 1.34); the 1.4.3 release gate, tree
  46e60c9 + the release-step files; 1.4.2: 5839). The delta is +6 rows of `test/import-audit-b7stall.test.mjs` and +47
  repo-only rows for a runner that is not shipped in 1.4.3 (not in `files[]` or `bin`): 44 in
  `test/suite-run-g1.test.mjs` and 3 `-h` rows in `test/audit-g0.test.mjs`. The 18 import-audit test files: 761 tests,
  all pass (per-file counts in README Testing). Mocks: 244/244 as expected (not in `npm test`).

## [1.4.2] - 2026-12-06

Patch: import-audit names a drain kill at the run watchdog bound, plus test rows. No CLI, exit code or verdict
changed; one NO-VERDICT reason gains a suffix.

### Fixed

- `import-audit`: a drain cat killed by the run watchdog is now named. When the fd 1 / fd 3 drain does not end
  before `--timeout`, the NO-VERDICT reason keeps its text and adds who ended the cat:
  `(drain cat exit 137/0, killed at the 60s bound)`, or `..., killed outside the watchdog` when a cat died by a
  signal and the watchdog never fired. Before, the tool tested its timeout flag once, before the drain waits, so a
  kill at the bound read only as `fd 1/3 held open by a descendant (drain cat exit 137/0)`. The verdict is unchanged
  (NO-VERDICT, never CLEAN). LEDGER #184: the 1.4.1 CI red on `C1/TRUST` was this mechanism at the 60 s bound (the
  check took 60.3 s); what stalled the drain cat on that runner is a host fact this release does not remove.
- CHANGELOG correction: the [1.4.1] entry says the C1/TRUST check failed "after about 4.8 s, far under its 60 s
  bound"; that was a misread of the CI job log. The check took 60.3 s, its `--timeout 60` bound (LEDGER #184).

### Tests

- `test/import-audit-namekill.test.mjs` (6 tests): a stalled canary drain cat reads `killed at the 2s bound`, a
  self-killed one `killed outside the watchdog`, the run-1 chain names the bound, a control reads CLEAN, and the
  1.4.1 root (c315b02) reads the old text (revert check). Pins moved: import-audit-b7stall :37 DRAIN (+ ", killed at
  the 15s bound"), import-audit-rows.mjs :671 run-1 regex (+ the bound suffix), import-audit-docs :397-405 history
  row (README lacks namekill too).
- Test-only FILLERS rows (lanes round 1, 11 tests): `test/code-size-diff-fixtures.test.mjs` +5 (an env-override
  diagnostic; replay rows for `--version`, the three exit-8 arms, `--v8-options` under NODE_V8_COVERAGE and the
  empty-`from` refusal), `test/code-size-diff-live.test.mjs` +1 and `test/code-size-diff-qa.test.mjs` +2 (the
  env-override diagnostic; L1 pins Maglev on / off per major), `test/shape-diff.test.mjs` +1 (in-memory H-CW
  controls), `test/shape-diff-cw-live.test.mjs` +1 (an in-memory V8AUDIT control), `test/ibd-fv1.test.mjs` +1 (a
  maglev2 variant that turns the one-line count check red); `test/shape-diff-cw-mutants.test.mjs` no longer counts a
  kill whose output says `syntax error`. `test/fixtures/code-size-diff/replay-node.sh` answers only a bare
  `--version` and its capdir-rewrite awk refuses an empty `from` (exit 9), so a lost shell guard fails fast instead of
  spinning (LEDGER #209).
- `npm test`: 5839 tests, 5819 pass / 0 fail / 20 skip in one local run (2026-12-06, node v26.8.2, macOS arm64,
  /bin/bash 3.2.57, 2176 s, host QUIET at start (load1 2.07 vs baseline 1.34); the 1.4.2 release gate, tree 409e509 +
  the release-step files; 1.4.1: 5822). The 18 import-audit test files: 755 tests, all pass (per-file counts in README
  Testing). Mocks: 244/244 as expected (not in `npm test`).

## [1.4.1] - 2026-12-06

Patch: an import-audit `--self-test` fix and test rows. No CLI, exit code, verdict or reason string changed.

### Fixed

- import-audit `--self-test`: the 27 stub checks that reach a run (26 call sites; one loop site runs the Node 26 and 27
  checks) now pass `--timeout 60` (was the default 15 s), so in those checks a host stall reaches the run watchdog's
  bound only when the stall plus the run's own time passes 60 s (LEDGER #183; Q-S25-B7FIX (a) "Headroom only"). The
  1.4.0 symptom: on one macOS CI leg the check B7-canary-markers read the drain reason (`fd 1/3 held open by a
  descendant (drain cat exit 0/137)`) instead of the markers reason; the verdict failed closed. A6, the RS-wdog
  watchdog checks and the refusal sites keep their own bound; the audit path, the CLI, the exit codes and every reason
  string are unchanged; still 81 checks.
  This fixes the #183 mechanism only, not every drain-reason NO-VERDICT: on the fixed code (95dad83) one macOS CI leg
  failed the check C1/TRUST with the drain reason (`drain cat exit 137/0`) after about 4.8 s, far under its 60 s bound;
  cause UNCONFIRMED, test-only, the verdict failed closed (LEDGER #184, OPEN).

### Tests

- `test/import-audit-b7stall.test.mjs` (5 tests): a census of the self-test slice; one `--self-test` of a private
  copy of the root with a PATH `cat` shim stalling only the B7 run's fd-3 drain cat 20 s (every check ok); and a twin
  without that check's ` --timeout 60`, the must-fail control (exactly that check reads the drain reason).
- import-audit qa gap rows (C-QAGAPS), each with a must-fail control: `test/import-audit-cli.test.mjs` VS-24 / VS-26 /
  VS-27 (the root through a stub node pins the exact call list: `--version`, the canary, 2 runs);
  `test/audit-sig.test.mjs` A2-ia-20 (20 cycles x 3 signals with a detached fd holder in its own process group);
  `test/import-audit-probes-merged.test.mjs` (one refused or verdict-leg diagnostic per tool row);
  `test/ia-mutants-meta.test.mjs` G4A5 (an `--import` preload ledger: exactly `bash -n`, `node --check` and `bash` per
  mutant); `test/mocks-runner.test.mjs` (`--list` = 86 import-audit cases == the catalogue == the case dirs; teeth
  rows for n-s-ps1, n-p-e1 and n-v-g5); `test/pack.test.mjs` A9 (the ci.yml / nightly.yml `timeout-minutes`
  expression) and A8 (research-capture.yml: no `ia-` / `import-audit` / `Q-IA-` token on a non-comment line; one pinned
  comment line may name import-audit); `test/import-audit-docs.test.mjs` (the README Testing list == the import-audit
  / ia test files on disk).
- `npm test`: 5822 tests, 5802 pass / 0 fail / 20 skip in one local run (2026-12-05, node v26.8.2, macOS arm64,
  /bin/bash 3.2.57, 2170 s, host PRELIMINARY at start (load1 4.51 vs baseline 1.34); the 1.4.1 release gate, tree
  04c8a98 + the release-step files; 1.4.0: 5789). The 17 import-audit test files: 749 tests, all pass (per-file counts
  in README Testing). Mocks: 244/244 as expected (not in `npm test`).

## [1.4.0] - 2026-12-05

Minor: a new tool, import-audit. No other shipped tool changed since 1.3.2; their CLIs and exit codes are unchanged.

### Added

- import-audit (`import-audit.sh`, `bin: import-audit`, the ninth tool and the eighth bash root): what importing ONE
  module does to the process that `sideEffects: false` forbids; it audits one module and compares no two builds.
  `import-audit.sh [opts] MODULE`; `--self-test` runs canned, stub-node and CLI-refusal checks and takes no other
  argument; `-h` prints to stdout and exits 2. Exits: 0 `CLEAN`, 1 `DIRTY`, 2 `NO-VERDICT` (a refusal or a bad state;
  every run that reaches a verdict ends in a `VERDICT <v>` line). `CLEAN` is a non-empty baseline snapshot and no `G`
  / `H` / `E` / `L` / `M` / `P` record, identical across all runs; `DIRTY` prints each finding as `  <record> x<n>`.
  Record kinds: `G` (globals, watched prototypes, `Error` constructor keys, global statics), `H` (handles, e.g. `H
  Timeout(unref)`), `E` (`process.env` keys, never a value), `L` (process listeners), `M` (exports of `node:fs`,
  `node:url`, `node:async_hooks`), `P` (V8 protector cells). Flags: `--node BIN`, `--runs N` (2..20, default 2; run 1
  vs runs 2..N is the null control), `--timeout SEC` (1..300, default 15; a timeout kills the process group,
  NO-VERDICT), `--v8-flags STR` (the allowlist), `--out DIR` (keeps `DIR/report.txt` and
  `DIR/raw/run.<k>.{out,err,fd3}`). Accepted node majors: 24, 26 and 27. Any other major is refused exit 2 right after
  `node --version`, before any audit, `NO-VERDICT` with one of two exact strings: `Node 22: trackPromises unsupported,
  the PromiseHook guard cannot hold` or `Node <N>: not a measured major for import-audit (24, 26, 27)`. `NO-VERDICT`
  also covers a driver throw or exit, a timeout, a watchdog failure (a failing watchdog `sleep` reads NO-VERDICT,
  never `CLEAN`, even if a detached child holds fd 1 / 3; C-ROOTSLEEP), a failed protector liveness canary, a protector
  cell spent before the window, null-control drift, missing or malformed markers or baseline, and fd 1 / 3 held open
  past `--timeout`. The ESM namespace bindings of `node:fs`, `node:url` and `node:async_hooks` are read as well as
  their CommonJS exports (C-FSVIEW; an ESM-only change reads `[changed]`). Tiers: the verdict is DETERMINISTIC; young
  GCs are REPORTED only and never change the verdict. Threat model: accidental side effects only. See README Known
  limits (LEDGER #182) for what it does not detect.

### Changed

- CI (ci.yml / nightly.yml): a new `import-audit --self-test` step on every leg, node 22 included (the self-test spawns
  no real node); a new ubuntu step "import-audit rows (mawk first)" (ci.yml: the node 24 / 26 / 26.8.2
  legs; nightly.yml: the node latest leg) runs five import-audit row files and `test/import-audit-awk-units.test.mjs`
  with mawk first on PATH, then `import-audit.sh --self-test` under the same mawk (no mawk, or an awk whose `-W
  version` does not say mawk, turns the step red); `timeout-minutes` is now
  `${{ matrix.os == 'macos-latest' && 240 || 180 }}` (macOS 240, ubuntu 180; was 180 on both).
  research-capture.yml (dispatch-only) retired its five import-audit lanes, the two -mawk lanes included, and the
  `drop: import-audit` choice.

### Tests

- import-audit: 16 test files (730 tests, all pass, one `node --test` run per file on node v26.8.2, macOS arm64,
  2026-12-05; listed with per-file counts in README Testing): the verdict and record assertions, the CLI refusals, the
  probe rows of `test/fixtures/import-audit/PROBE-ROWS.tsv` (the `A6-hang-tla` row runs `--timeout 5`; its token is
  the whole run-1 timeout line `  NO-VERDICT -- timed out after 5s in run 1`), the ESM view, the watchdog, doc truth,
  awk-unit rows for the END blocks of the root's TRACE_AWK and FD3_CHECK_AWK, and 103 mutants (80 of the root, 23 of
  the test-side row runner and premise checkers) that must each read KILLED. `npm test`: 5789 tests, 5769 pass / 0
  fail / 20 skip in one local run (2026-12-05, node v26.8.2, macOS arm64, /bin/bash 3.2.57, 2081 s, host QUIET at
  start (load1 1.84 vs baseline 1.34); the 1.4.0 release gate, tree ad98226 + the release-step files; 1.3.2: 5016).
- Shared test files gained import-audit rows: `test/pack.test.mjs` (packed paths, bin, files[], description, the CI
  steps), `test/mocks-runner.test.mjs` (the tool row and audit mode), `test/audit-sig.test.mjs`,
  `test/final-trap.test.mjs`, `test/build.test.mjs`, `test/audit-g0.test.mjs`, `test/out-input-refuse.test.mjs`
  (the eighth bash root) and `test/env-strip.test.mjs` (rows E3ia / E5ia); `test/alloc-per-op-qa.test.mjs` QA1 now
  pins 8 .sh build outputs (was 7). `test/spawn-cap.mjs` capSync accepts ENOTCONN like EPIPE from a child that exits
  before reading its stdin (Q-306-ENOTCONN (a); the 1.3.2 release gate read it once), with rows in
  `test/spawn-cap.test.mjs` and `test/v8flags.test.mjs`.
- 86 import-audit mocks cases under `mocks/import-audit/` (14 of them `nv-t1-*`, fail-open killers from an outside
  verify); mocks are not in `npm test`.

## [1.3.2] - 2026-12-03

Patch: the maglev tier of inlining-budget-diff no longer reads SAME while blind (F-V1). The CLI and the meaning of the
exit codes are unchanged.

### Changed

- inlining-budget-diff: `-h` is rewritten for the Maglev probe; `--self-test` runs 113 checks (was 92); with `maglev`
  in `--tiers` the tool spawns one more node run per invocation (the probe; a `--tiers turbo` run spawns none more).
- Consequence on node 24: the DEFAULT tiers (`turbo,maglev`) now end exit 2 `NO-VERDICT` there (the maglev
  `NO-VERDICT` outranks the turbo verdict); 1.3.1 read `SAME` / `DIFF` on node 24 while the maglev tier was blind
  (a fail-open). Use `--tiers turbo` on node 22, 24 and 27.0.0-alpha.

### Fixed

- inlining-budget-diff: the maglev tier read `SAME` while blind. On node 24 (V8 13.6) and node 27.0.0-alpha (V8 15.6)
  `--trace-maglev-inlining` prints no line for a non-small eager inline, so a 2 -> 1 site change was invisible. Before
  its driver runs, the maglev tier now runs one fixed probe on the same node and `--v8-flags` (a 52 B host calling an
  84 B callee at 2 sites; Q-FV1-HOW (a)), never concurrent (Q-FV1-PROBECONC (a)). The tier gives a verdict only when
  the probe's Maglev trace names the callee exactly twice, else it is `NO-VERDICT` and its driver runs are skipped:
  "the Maglev probe did not tier up" (node 22) or "this V8's Maglev trace does not print non-small eager inlines"
  (node 24, node 27.0.0-alpha); node 26 (V8 14.6) passes and prints a `maglev probe ok` line. REPORTED (live probe
  cuts 2026-12-02, macOS arm64, 5 runs per node, host PRELIMINARY).
- inlining-budget-diff: the anonymous callee column on V8 15.6. The name was read after the spaces collapsed, so the
  reason's first word could pass the `--fn` guard (Q-FV1-ANON (a)). The name is now read from its fixed column; an
  unframed INLINE / SKIP line, or a name longer than the 30-column field, dies exit 2 (Q-FV1-LONGNAME (a)); such a line
  used to count as a decision.

### Tests

- `test/ibd-fv1.test.mjs` (gate rows from the plan assertions, 22 tests, including the qa rows) and fixtures in
  `test/fixtures/inlining-budget-diff/fv1/`; mocks: `by_major` 24 / 27 added for 6 inlining-budget-diff cases.

## [1.3.1] - 2026-12-02

Patch release: shape-diff `--fn <Class>` on a class with fields can now read as one target (class-window T-1), and
code-size-diff's REPORTED lists no longer start with a comma under mawk. The CLI and the meaning of the exit codes are
unchanged.

### Changed

- shape-diff: every `ambiguous target function` line (a plain function's too, e.g. two same-name `mk`) now ends with
  a suffix, `(class-window: <reason class>: <reason text>)`; the reason classes are the ones the suffix prints (escape,
  tokenizer, header, tripwire among them). On a V8 the class-window was not audited for (it is audited for 12.4, 13.6,
  14.6, 15.6 only) the ambiguous line ends with `(class-window: unaudited: class-window not audited for V8 <x.y>)`.
  The CLI and the exit codes are unchanged. The related limit (a NON-target class with fields reads `NO-VERDICT`)
  stays a known limit.
  REPORTED (one local run, K=7 ABBA, Darwin arm64, BSD awk, 2026-12-02, `.handoff/cw-131/qa/LATENCY-run1.log`, local,
  untracked): the log-reading awk stage alone (not a whole run) took about 1.6x - 2x as long on the two class targets
  measured and the same time (1.000x) on one target with a single location.
- README badges: the bundlephobia bundle-size badge is replaced by npm unpacked size (bundlephobia refuses to build
  a CLI-only package, so the old badge could only show an error); added a node badge (read from `engines.node`) and
  a dependencies-0 badge.

### Fixed

- shape-diff `--fn <Class>` on a class with instance or static fields (private fields and `static {}` included) no
  longer always reads `NO-VERDICT` `ambiguous target function`: V8 logs each field initializer under the class name at
  the field line, and a class whose other locations are only its own field initializers now reads as one target,
  decided from the V8 source spans in the log. It fails closed (the ambiguous line stays, with a class-window suffix)
  on any shape it cannot prove, and on a V8 outside the audited majors (see Changed).
- code-size-diff's REPORTED lists (report mode `REPORTED all tiers:` and diff mode `REPORTED before:` /
  `REPORTED after:`) no longer start with a comma under mawk, the default awk on Debian and Ubuntu (1.3.0 printed
  e.g. `ignition=,39B  turbo=,240B`): the statement `list[t] = (t in list) ? ... : sz` tested `(t in list)` while
  assigning `list[t]`, and mawk creates `list[t]` before it evaluates the right-hand side, so the test was always
  true. No verdict, exit code or other line changes; a static test now bans that shape in every shipped script, src/
  and lib/.

## [1.3.0] - 2026-11-30

Minor release: code-size-diff (`code-size-diff.sh`, `bin: code-size-diff`), the eighth tool. The known-answer corpus
grows to 157 cases (22 for code-size-diff). No other tool's behavior changes.

### Added

- code-size-diff (`code-size-diff.sh`, `bin: code-size-diff`, the eighth tool and the seventh bash root): the compiled
  native CODE SIZE of NAMED functions per V8 tier, from `--log-code` records, on one node binary. Diff mode (default):
  `code-size-diff.sh [opts] --fn LIST DRIVER_BEFORE DRIVER_AFTER` compares the multiset of (function, tier, size) of two
  drivers; report mode: `--report --fn LIST DRIVER` prints the per-tier sizes of one driver; `--self-test` runs canned,
  stub-node and CLI-refusal checks and takes no other argument. Flags: `--fn LIST` (required; `name` or
  `name@path-suffix`, matched at a path component boundary against the script path relative to the driver's directory;
  a bad suffix, an empty entry, an exact duplicate, or a name both bare and with a suffix exits 2 before any spawn),
  `--tiers LIST` (subset of turbo, maglev, sparkplug, ignition; default `turbo,maglev` where Maglev is on by default,
  else `turbo`; OSR keys ride with their base tier; a listed tier reached on neither side is NO-VERDICT), `--runs N`
  (1-2 decimal digits read base 10, 2..20, default 3; `08` is 8 runs, `024` is refused; run 1 vs the later runs is the
  null control), `--node`, `--v8-flags` (the allowlist; the tool's pinned trace flags, `--turbolev`,
  `--turbolev-future`, `--interpreted-frames-native-stack` and every `*concurrent-recompilation*`,
  `*concurrent-sparkplug*` or `*stress-concurrent-inlining*` flag are refused), `--out DIR`.
  Exit codes: diff 0 SAME / 1 DIFF / 2 NO-VERDICT; report 0 OK / 2 NO-VERDICT. `-h` prints to stdout and exits 2.
  NO-VERDICT covers a refusal, an unreadable or unknown log record, an ambiguous target, null-control drift, missing
  compile evidence, a moved target (its script differs between sides) and default-on Turbolev. Script paths are decoded
  as V8 logs them (`\x2C`, `\\`, `%XX` of a `file:///` URL); any other escape or control byte is NO-VERDICT naming the
  target. Output: verdict line, `reached on BEFORE only` / `AFTER only` and `not reached on either side` sub-lines, one
  `note:` line for a differing non-selected tier, `REPORTED script:` and the REPORTED sizes (`<n>B`, `<n>B(ctx)` for a
  context-specialized code object). A driver that calls `%NeverOptimizeFunction` reads NO-VERDICT; a driver that runs
  WebAssembly can read NO-VERDICT
  (a .ts driver, or one that calls fetch(), runs Wasm too); both are stated in `-h`.
  The report-mode OK line is `  <entry>: OK -- measured in [<judged>]`; it replaces the research prototype's
  `OK -- max(<tiers>)=<n>B` text (C-39; the prototype is research-only, so this is not a change to a shipped
  behavior).
- Packaging and CI: `bin: code-size-diff` and `code-size-diff.sh` in `files[]` (package.json), a `code-size-diff.sh
  --self-test` step in ci.yml and nightly.yml, and a `code-size-diff.sh` entry (`modes: ['diff', 'report']`) in
  `mocks/run.mjs` WANT_TOOLS.
- Docs: README.md and llms.txt gain a code-size-diff section and the counts move to eight tools (seven bash, one node);
  mocks/README.md and ROADMAP S-8 / S-9 status lines follow.
- Tests (repo-only): `test/code-size-diff-fixtures.test.mjs` with `test/fixtures/code-size-diff/replay-node.sh` replays
  real node v26.8.2 `--log-code` traces through the built root with a fake node (ROADMAP S-9; 18 tests: the 16 rows plus
  2 M3 rows, no new CLI);
  `test/code-size-diff-live.test.mjs` runs the S-8 live lanes TF / MG / SP on real node spawns, EXACT on the node
  versions with a `test/fixtures/code-size-diff/live/repro.txt` row and exit-code-only elsewhere (C-4; the v22 / v24 lanes
  SKIP without `.handoff/nodes`); `test/code-size-diff-qa.test.mjs` holds the qa gap rows. The tool joins the existing
  roster tests (pack, tracked, build, alloc-per-op-qa, audit-g0, audit-sig, audit-x6, out-input-refuse,
  nonpath-cr-refuse, final-trap).
- Known-answer corpus (repo-only, not in `files[]`, not in `npm test`): `mocks/code-size-diff/` holds 22 cases (18
  diff-mode, 4 report-mode) and its catalog README. The runner gains mode `report` (OK exit 0 / NO-VERDICT exit 2; an
  exit 1 is fatal `RC1`) and self-test rows S15-S17 (DETERMINISTIC: they run in `npm test` via
  `test/mocks-runner.test.mjs`). REPORTED (the 18 cases before nm-1 added 3): `--tool code-size-diff --repeat 2` read
  `18/18 as expected (OK=14 LIMIT=2
  TEETH-OK=2 KNOWN=0 KNOWN-MATCH=0 fail=0)` on node v26.8.2, v22.23.5 and v24.22.3 (2026-11-29 16:41-16:43Z, host
  QUIET (quiet-lock, baseline 2.34), load1 1.51-2.00, runner node v26.8.2); the corpus runs by hand and once per
  /release.

### Fixed

Audit wave csd-130o on code-size-diff 1.3.0, fixed in csd-130q (pre-release; no published version had them):

- code-size-diff `--runs` (M1): octal `024`, `08` and a 2^64 wrap were mis-parsed. It now takes the sibling tools'
  form: 1-2 decimal digits read base 10, 2..20; `08` is 8 runs (the `mode` line prints `runs 8`), `024`, `00`, `21`,
  `1` and a 20-digit value are refused exit 2 with 0 spawns, the value as typed (LEDGER F9 port).
- code-size-diff Turbolev default (M2): a `--v8-options` stanza for `--turbolev` or `--turbolev-future` with no readable
  default line now exits 2 (`cannot read the --turbolev default`); only a node that does not list the flag reads
  Turbolev absent. This is a CLASS-3 fail-closed hardening on a shim-only shape, NOT a wrong-verdict fix.
- code-size-diff Wasm limit (M3, documented, no code change): a driver that runs WebAssembly can read NO-VERDICT
  (a .ts driver, or one that calls fetch(), runs Wasm too); stated in `-h`. qa csd-130q found it is "can", not
  "always" (Q-CSD130Q-WASMDOC (a)): a never-called WebAssembly.Module and a `--no-liftoff` run with no JS at TurboFan
  read a correct OK, while a Wasm-loop driver, a .ts driver and a `fetch()` driver read NO-VERDICT (REPORTED: qa
  csd-130q and the reviewer, v22.23.5 / v24.22.3 / v26.8.2; the W and TS-AA NO-VERDICT is live-gated by the new rows).
- code-size-diff `--self-test` (M4): seven guards gained self-test rows; `--self-test` reads `104 check(s) ok` (was 99),
  DETERMINISTIC. Repo-only tests: `test/code-size-diff-live.test.mjs` 28 tests (was 22; the new W and TS-AA rows on node
  v22.23.5, v24.22.3 and v26.8.2 assert the NO-VERDICT; the v22 / v24 legs SKIP without CSDL_NODES_DIR) and
  `test/code-size-diff-fixtures.test.mjs` 18 tests (was 16; two M3 rows: an oracle on the captured location-less Wasm /
  .ts records and a replay that appends them). 28 / 28 and 18 / 18 passed with CSDL_NODES_DIR set (darwin-arm64; coder
  QUIET, load1 1.79-2.15 vs baseline 1.34).

### Tests

- Known-answer corpus (repo-only): grew from 115 to 156 cases in commit 3db740b (41 new cases, tighter matchers and
  forbid lists across eight tools; unit nm-1).

## [1.2.1] - 2026-11-28

Patch release: two engine-drift fixes found by the known-answer corpus (b122). Only `ic-diff` and `allocation-diff`
change; the other tools are byte-identical. Zero runtime dependencies; node >= 22, bash >= 3.2.
npm test (the 1.2.1 release gate): 4741 tests, 4724 pass, 0 fail, 17 skip (2026-11-27 23:14-23:44Z, node v26.8.2,
/bin/bash 3.2.57, macOS arm64, host QUIET at start: load1 1.55 vs baseline 2.34; 1782 s; private copy with .git,
quiet-lock; one run; tree 7dabf05 + the 1.2.1 release-step files (sha-pinned in the run log), before this count line
and the README Testing line were edited). The first gate run, before the repo-only mocks runner fix (self-test row S8
now waits up to 2000 ms for its grandchild, Q-REL121-S8 (a)), read 4723 pass / 1 fail: S8 under host load.

### Fixed

- ic-diff: IC state `H` (HOMOMORPHIC) is accepted as a state of its own. V8 15.6 (node v27.0.0-alpha.0.1.0, V8
  15.6.75.50) logs it for a LoadIC that has seen more than 4 maps sharing one field handler (`--homomorphic-ic`, on by
  default there; src/ic/ic.cc `TransitionMarkFromState`, src/common/globals.h `InlineCacheState`). Such a site used to
  read NO-VERDICT (`IC state outside X01P^NDG`). `H` is compared as printed, never folded into `N`: on node 27 a
  same-handler site that reads P -> N on node <= 26 reads P -> H. The allowlist is now X01P^HNDG and the refusal reads
  `IC state outside X01P^HNDG` (Q-B123-H (a)).
- allocation-diff: a `--trace-gc` line `Scavenge (interleaved)` or `Minor Mark-Sweep (interleaved)` counts as that
  young kind. V8 12.4 / 13.6 (node 22 / 24; `Scavenge (interleaved)` seen on v22.23.5, V8 12.4.254.21;
  `Minor Mark-Sweep (interleaved)` from the source alone) print ` (interleaved)` for a young GC that ran while a full
  GC cycle was running (src/heap/gc-tracer.cc). Such a window used to read NO-VERDICT
  (`unknown GC kind 'Scavenge (interleaved)'`). At most one suffix is dropped; `(interleaved)` after any other
  kind or not at the end, `Incremental Minor Mark-Sweep` and ` (reduce)` still read X (Q-B123-GCSET (a)).

### Tests

- Self-test rows: ic-diff 83 -> 85, allocation-diff 85 -> 90. HEAD-twin gates that fail on the 1.2.0 roots, parity
  rows against them, and one mutant per new behavior. Corpus re-pins (R9): `mocks/ic-diff/poly-to-mega` reads DIFF
  P -> H on node 27; `mocks/allocation-diff/guard-old-gc` drops its node 22 override.

## [1.2.0] - 2026-11-27

Minor release. Adds a seventh tool, `shape-diff` (a bash root, `bin: shape-diff`); the five other bash tools and
`alloc-per-op` are unchanged. Zero runtime dependencies; node >= 22, bash >= 3.2.
npm test (the b121 release gate): 4699 tests, 4682 pass, 0 fail, 17 skip (2026-11-27, node v26.8.2, /bin/bash 3.2.57,
macOS arm64, host QUIET: load1 2.91 at start vs baseline 2.34, no other node >= 10% CPU at start or end; 1899 s; private
copy with .git, quiet-lock; one run; tree d07f1d1 + the 1.2.0 release-step files (sha-pinned in the run log), before
this count line and the README Testing line were edited).

### Added

- shape-diff (`shape-diff.sh`, `bin: shape-diff`, the seventh tool and the sixth bash root): did the shape instability
  of NAMED functions change (object shapes / maps, elements kinds, field generalizations, as multisets)? Driver mode
  only: `shape-diff.sh [opts] --fn LIST DRIVER_BEFORE DRIVER_AFTER` and `shape-diff.sh --self-test`; no `--stable`
  mode (Q-SD-KEEP (a); LEDGER #145). Flags: `--fn` (required, also `--fn=LIST`), `--include-transitions` (normal
  monomorphic Transition / InitialMap counts join the verdict; REPORTED only by default, Q-SD-TRANS (a)), `--runs N`
  (2..20, default 3), `--node`, `--v8-flags` (allowlist; a flag naming `sparkplug`, `concurrent-recompilation` or
  `stress-concurrent-inlining` is refused), `--out DIR` (keeps `DIR/report.txt` and `DIR/raw/<side>/run.<k>.{log,out}`).
  Verdicts: exit 0 SAME, 1 DIFF (the attributed shape-instability multiset differs for >= 1 target function), 2
  NO-VERDICT (a refusal, a parse error, a failed null control, missing execution evidence, a Transition whose map has no
  map-details line, or unattributed instability that changed while the attributed sites looked SAME; that delta
  is never DIFF and the line names its owner `user:<fn>`, `node:<fn>`, `Builtin:*`, `other:<fn>` or `NONE`;
  Q-SD-OWNER / Q-SD-UNATTR (a)). A function with no optimizing compile and no attributed map / shape event reads
  NO-VERDICT until warmed (Q-SD-GUARD (b)).
- shape-diff blind spot: a single cold `Array.prototype.push(1.5)` call emits 0 trace lines (darwin arm64, node
  v22.23.5 / v24.22.3 / v26.8.2 / v27.0.0-alpha.0.1.0; REPORTED, f9f671a), so two drivers that differ only by that call
  read SAME. Documented, not fixed (LEDGER #146). Other limits: LEDGER #146 / #147.
- shape-diff needs node >= 22: an unparsable `--version` or a major below 22 exits 2 after the one `--version` spawn,
  before `--v8-options` and before any write (Q-B103-SD-VERGATE (a)). It traces with `--no-sparkplug` and
  `--no-node-snapshot` (not node's default tier config). Q-SD-NODE (a): TASK 0a (the research prototype, not the shipped root) read `TASK0A DECISION: SAME -- node >=
  22 stands` (run 20261124T234614Z-full, QUIET host, 1019 s, darwin arm64, node 24.22.3 / 26.8.2; REPORTED, one run).
  Recorded limit (A8): the A/B shows default-tier Sparkplug, as it behaves for the run-probes drivers on 24.22.3 /
  26.8.2 darwin-arm64, changes no verdict; no user function ran in a Sparkplug frame in arm B, so verdicts with user
  code in baseline frames are not covered.
- shape-diff `--self-test` is 58 rows (DETERMINISTIC: an embedded fake node, no real node; takes no other argument).
  Rows 41-44 replay real captures of node 22 (v22.23.5) / 24 (v24.22.3) / 26 (v26.8.2) / 27 (v27.0.0-alpha.0.1.0): the MAP
  and SHAPE records equal the golden, and the excerpt against the excerpt minus its `map,Normalize` line gives exit 1
  DIFF, work DIFF naming the removed MAP_NORMALIZE record, Point SAME. Rows 45-53 are the audit-fix rows (M1 MAP_REPLACE,
  M2a, M2b RECONF, M3, M4 fold and tier-up, M7, M8, M12), row 54 the interpreted key set, rows 55-58 the MapCreate
  single-hit rule and `map-move`.
- shape-diff engine audit fixes, part of the first release (shipped behaviour; SPEC-1.2.0 C-21 .. C-24, C-27; cfccd11,
  508b85a). A `ReplaceDescriptors` map line is `MAP_REPLACE` for every reason, so an added or removed non-target class
  with fields reads NO-VERDICT (M1, C-21). A `(+N maps)` generalization with equal representations is not a no-op
  (M2a); a target `[reconfiguring]` line is a RECONF verdict record, so a changed one reads DIFF, a non-target one is
  unattributed (M2b, C-22). A `--fn` name defined at more than one location refuses `ambiguous target function ...
  defined at >1 location` (M3). Optimized-frame hits fold into the first interpreted site, and a would-be SAME whose
  optimized-frame or interpreted key set differs reads NO-VERDICT `tier-up differs (optimized-frame key set)` /
  `tier-up differs (interpreted key set)` (M4, C-23, Q-B111-FOLDSAME). The elements line and `[generalizing]` frames
  take the rightmost matching bracket; a directory name such as `a) [x+1 at y/` stays a known limit (M7, C-24).
  `code-disable-optimization` is a known event and an empty code-creation marker needs a hex 8th field (M8). A DIFF
  report also prints a differing unattributed delta, REPORTED, verdict unchanged (M12). The default-tier A/B
  (research prototype, not the shipped root) is labelled so in the README and llms.txt (M14).
- shape-diff CLI (C-25, C-26, 2893b00): an empty value for any value option is refused at its argv position;
  `--runs` takes 1-2 decimal digits (`09` is 9, `024` is refused in the user's spelling); an unknown option gets a
  did-you-mean hint; `--out` strips a trailing `/` and `/.` before the symlink check (a deeper `lnk/sub/..` is not
  checked: not a security boundary); a driver under a directory named `-` resolves as `./-` and runs no `cd -`;
  `-h` lists the trace flags, the `--v8-flags` allowlist, RECONF, the tier-up reasons and the MapCreate rule.
- shape-diff MapCreate single-hit rule (Q-B113-F1, C-21, d1f2959): a reason-MapCreate `ReplaceDescriptors` map line (the
  literal-map cache fill) is dropped when its (owner, source site) has exactly 1 hit in a run, target and non-target;
  >= 2 hits count as before; execution evidence is kept. `map-move,<time>,<from>,<to>` lines (GC compaction) move a
  map's elements kind to its new address; a move from an unknown map clears any stale kind there; a malformed line is
  NO-VERDICT `map-move does not parse`. `--stress-compaction` runs are readable (Q-B113-F2, C-30).
- shape-diff real-code limits (LEDGER #146, #153; a 5-package pass, node v26.8.2 / v26.3.1, REPORTED; all fail
  closed): `--fn <Class>` on a class with fields reads NO-VERDICT `ambiguous target function`, and an added or removed
  non-target class with fields reads NO-VERDICT (T-1, T-2; deferred past 1.2.0, Q-B119-T1 (a)); two same-name
  functions and an arrow named `read.set` are ambiguous or unattributed; node v26.8.2 sometimes drops
  elements-transition lines; a constructor field add or a `push` that moves the elements kind needs
  `--include-transitions`; a deopt loop with no shape event reads SAME; a changed `(+N maps)` count alone reads DIFF.
- shape-diff assigns OUT_NAMES="" at init (as bytecode-budget / deopt-diff / ic-diff do), so an OUT_NAMES inherited
  from the environment never joins the --out input refusal; a driver inside --out D is refused only when it is
  D/report.txt (Q-B107-SDOUTNAMES (a), b107 G-E B4).
- shape-diff refuses a CR or LF in an option name with the label `option name` (the other bash tools say `unknown
  option`; Q-B107-SDULABEL (a)).
- Packaging and CI: `package.json` gains `bin: shape-diff` and `shape-diff.sh` in `files[]` (12 packed paths);
  `ci.yml` and `nightly.yml` run `bash shape-diff.sh --self-test` on every leg (Q-B103-CI22). A dispatch-only research
  workflow, `.github/workflows/shape-probe.yml` (not part of CI), ran run-probes.sh's 27 assertions against the research prototype on ubuntu node 22 / 24 / 26 x
  default GNU Awk 5.3.2 / gawk / mawk 1.3.4 and macOS node 26 x BSD awk / gawk: 11 / 11 runs, 27 / 27 ok each (run
  45521613713 on b07e739; REPORTED, one dispatch).

### Tests

- test/shape-diff.test.mjs (new, 9770f78; 96 tests by 853c134; now 58 rows, see below): the C pin (`--self-test` prints 58 ok in label order, 0
  TMPDIR entries), golden parity of the e2e reports with the frozen prototype, the static TRACE_FLAGS row and the canned
  argv row (`--no-sparkplug` exactly once), each with an M6 teeth row; an identity row (src and the built root hold
  exactly 8 SD_CAP heredocs, each byte-equal to its fixture); a mutant table, one revert row each (35 at 853c134; 60 after the lines below); the OUT_NAMES rows
  with an old-root twin and mutant (853c134).
- test/shape-diff.test.mjs, engine audit fixes (508b85a): the C pin = 54, rows 45-54, 11 E mutants (census 46 = 35 + 11);
  118 tests. d1f2959: the C pin = 58, rows 45 and 55-58, 9 E-B5 mutants (census 55 = 35 + 11 + 9; the C / ROW pins fail
  on the 2893b00 root); touched set (13 files) 1506 tests, 1499 pass, 0 fail, 7 skipped. 4b9de94 (C-B2): CL1-CL6 gate
  rows for the CLI refusals (empty value per option, refusal order, `--runs` 024 / 09, did-you-mean, `--out` trailing
  `/` and `/.`, drivers under `-/`), each run against a logging node stub, plus 5 C mutants (M-EMPTY, M-RUNS10, M-HINT,
  M-OUTDOT, M-DASH); mutant census per C-29: 35 + 11 + 9 + 5 = 60. Against the 1aafd17 root every CL row fails except the
  8 controls.
- test/nonpath-cr-refuse.test.mjs and test/shape-diff.test.mjs (2893b00): the A4 control "G1 unknown --nod x sd" expects
  the did-you-mean hint on the live root (the old text asserted exactly once); A2 parity reads the 7 golden-proto
  reports through goldenReport(), which swaps the old "see RESEARCH.md." NOTE pointer for "see README, Known limits.".
- test/shape-diff-live.test.mjs, 4b9de94 (C-B3, M13 + F71): `assertVerdict` requires exactly one `VERDICT <want>` line;
  `noVerdictCode` rejects a die or usage text; a must-differ exit 2 whose only detail is the UE `varied between run 1 and
  run N` note is rejected as noise; 23 new spawn-free C1 rows (the CM13 start-anchor row among them).
- test/shape-diff-audit-live.test.mjs (new, 4b9de94; 17 tests, E-B4): real-node A2 pairs on the shipped root (M1 class
  per call, M2b RECONF, M3 ambiguous swap, M4 tier-up, M8 `.ts` A/A), a path-length A/A control, and the F1 / F2 live
  fixtures (S1 and X1 SAME, X2cls DIFF, `--stress-compaction` A/A SAME); controls against `git show 1aafd17:shape-diff.sh`
  and `git show 2893b00:shape-diff.sh`. Rows run on node 24 / 26 (27 for A2) and skip with a reason elsewhere.
- test/audit-sig.test.mjs (7c6768e): A1o-sd accepts an OVERRUN after the exact interrupted entry (CI 45696658560, macOS
  node 26.8.2: the SIGINT did not cut the wait short); p[0] stays exact.
- test/env-strip.test.mjs (30b20ff, Q-B117-NL (a)): the E5sd compile-cache check is gated on a same-run probe (a node
  that makes no `NODE_COMPILE_CACHE` dir, nightly 45833685584 on node v27.0.0-alpha.0.2.0, no longer fails the row);
  new no-spawn row E5cc. Full `npm test` at 4b9de94 (private copy, bash 3.2.57, node v26.8.2): 4698 tests, 4682 pass,
  0 fail, 16 skipped, 1790 s (REPORTED, one run).
- test/shape-diff-live.test.mjs (new, 734748b; 17 tests: S1-S9, L1-L7, C1): real-node rows on node 22 / 24 / 26 / 27
  (exact lines and strict codes on the captured versions, the codes-only tier elsewhere). S1-S9 are the run-probes
  assertions; L1 / L2 pin the 7 TRACE_FLAGS; L3 (N1 at 20000 calls -> DIFF), L4 (an EventEmitter `setMaxListeners`
  generalization -> NO-VERDICT naming the UNATTR line), L5 (a crafted key -> DIFF), L6 / L7 (the M6 / M7 mutants turn
  S1 / L1 and the `*sparkplug*` refusal red). C1 is the spawn-free checker row for the codes-only tier: on a version
  that is not an exact-line capture, a must-differ row accepts exit 1 or 2, and exit 2 passes only with >= 1
  `<fn>: NO-VERDICT -- ` line whose reason is the UE-diff reason or the warm-up guard; a die, usage text and every
  other reason are rejected (Q-B107-DIFF2 / DIFF3).
- test fixtures test/fixtures/shape-diff/ (a5d3aac, f9f671a): canned unit / e2e inputs, a fake node, golden output of the
  frozen prototype, and trimmed real-node excerpts with PROVENANCE for node 22 / 24 / 26 / 27.
- cross-tool joins (shape-diff added to the existing matrices): packaging and roster tests (pack, audit-g0 G-T4 six
  roots, build, tracked, alloc-per-op-qa; 897e3f3); final-trap, env-strip (E4sd, E5sd) and death-signature (f24ece4);
  audit-x6, nonpath-cr-refuse and out-input-refuse (853c134); audit-sig (A1 / A2 / MKSIG / T / TR, 14 rows; the three
  MKSIG rows are regression pins and the re-delivery drop is the window witness) and audit-g0 B1 (+2 rows) (d0e38d6).
- env-strip: the sd real runs (E3 sd, E5sd) have their own cap, SD_REAL_CAP 600 s, after nightly 45633599155 timed out at
  120 s on macOS node 27 alpha (E3 sd 120 s+, REPORTED); the N1 gate row checks the call site (51add49; LEDGER #151).
- LEDGER #145-#155 record the shape-diff designs, limits and the test-process lessons of this cycle.

## [1.1.2] - 2026-11-24

Patch release: one behaviour change, one fix and tests, no new surface. Touches allocation-diff (the `--zero` null
control; user-visible exit change, Changed) and deopt-diff (Fixed); alloc-per-op changes in tests only;
bytecode-budget, ic-diff and inlining-budget-diff are unchanged. Zero runtime dependencies; node >= 22, bash >= 3.2.
npm test (the b102 release gate): 4344 tests, 4329 pass, 0 fail, 15 skip (2026-11-24, node v26.8.2, /bin/bash 3.2.57,
macOS arm64, host QUIET: load1 1.38 at start vs baseline 2.21, no other node >= 10% CPU at the end; 1687 s; private
copy with .git, quiet-lock; one run; tree 52f3f2b + the 1.1.2 docs and release-step files (sha-pinned in the run
log), before this count line and the README Testing line were edited). The same tree before the release step:
4344 / 4329 / 0 / 15 (1670 s, host QUIET at start).

### Changed

- allocation-diff `--zero`: the null control is applied per question. The question is "young 0 or young >= 1", so
  `judge()` now compares, per run k, young 0 vs young >= 1 against run 1 (it no longer requires every run's young
  multiset to equal run 1's). Young in every run with differing counts or kinds (for example 311, 312, 312) is now
  `NONZERO`, exit 1 (it was `NO-VERDICT`, exit 2), with the new line `NONZERO -- young GC(s) in the window in every run
  (young per run <y1>,<y2>,..)`; runs whose multisets are all equal keep the old `NONZERO -- <n> young GC(s) in the
  window (every run equal to run 1)`. A run with young 0 against a run 1 with young >= 1 (or the reverse) is still
  `NO-VERDICT`, exit 2, with the new reason `null control: run <k> differs from run 1 (--zero: run 1 young <a> | run
  <k> young <b>)` (the first such run is named; every earlier check, an O record included, still outranks it). Diff
  mode is unchanged. `-h` and the self-test follow: the allocation-diff self-test is 85 checks (was 83; rows 84 and
  85). User-visible: a `--zero` gate that read exit 2 on a young-in-every-run driver whose counts moved now reads exit
  1 (Q-ADZ-NC (a); 1.1.2 G-A).

### Fixed

- deopt-diff: the two `<(printf ...)` producers that feed TIER_AWK in the tier report now drop their stderr
  (`2>/dev/null`), so a producer that gets EPIPE no longer prints `printf: write error: Broken pipe` when awk exits
  without reading its input (SIGPIPE ignored by the caller, a large trace). The `--self-test` row T11 gains a leg 2
  that runs under SIGPIPE ignored with 16384 padding lines per trace. This is consistent with the T11 flake seen in CI
  (the tag-push run of 6643647), not proven: the confirming run (P2) was not made; the measured fact is that the OLD
  root printed the write error 10/10 with SIGPIPE ignored and 256 KiB of padding, 0/10 at the default disposition
  (b101, macOS, local; REPORTED). Only the "$4" producer redirect is gated by a test (mutant TW8); the "$rec" redirect has no gate of its own, and
  tier_fn's `printf | awk "$DEOPT_AWK"` producer (:556 at 6643647) is left unchanged (Q-B100-T11-556 (a)): it has the
  same EPIPE exposure, and no gate can fail on the old code there (RISK).

### Tests

- alloc-per-op: fixa A3 + 4 live rows (fixa A1(c), `--lane -x`, cli A3 x2) accept a sole selfCheck VOID NO VERDICT
  (Q-B99-FIXA3 (a)); a sole lane VOID stays red, and the strict rows are listed in LEDGER #139. The cli TASK 3
  re-spawn row stays strict: its child exits at preload, so no VOID can reach it (Q-B101-T3RESPAWN (a)).
- allocation-diff: test C = 85, ROW 84 / 85, 8 new mutants (M-znc-ms, M-znc-off, M-znc-run2, M-znc-last, M-zline-old,
  M-zline-new, M-order, M-jeq-noreset), a precedence e2e row with M-orderO, and a parity row against
  `git show 6643647:allocation-diff.sh`. The live L2 row and audit-g3 A2 print one `D-F64 baseline (<node>
  <plat>/<arch>): run k a/b/c/d count C; ...` diagnostic line per invocation, with a segment per run k (a/b/c/d = GC lines before the start mark, in the
  window, end..gcn, after gcn; C is printed only where judge checked the guard count, else `?`); audit-g3 pins the
  self-test at 85; audit-g0 G-T4 real gains the Q-B97-L2ROW acceptance with a canned pin (Q-B100-BASEDIAG (a)).
  nonpath-cr-refuse A3 pins the live allocation-diff self-test at 85 (861f3d3 side 83).
- deopt-diff: self-test T11 leg 2; an e2e row (SIGPIPE ignored, 256 KiB after the trace), its revert twin (the
  producers' `2>/dev/null` put back: the row fails with a producer write error) and a control (the same twin at the
  default SIGPIPE disposition passes); tier mutant TW8 (the same revert) turns T11 red. Write-error lines with the
  revert, measured in b101 review (REPORTED, not asserted): self-test 2 (one per side), e2e twin 1.

## [1.1.1] - 2026-11-23

Patch release: fixes and tests, no new surface. Touches allocation-diff, deopt-diff, ic-diff, inlining-budget-diff
and alloc-per-op; bytecode-budget is unchanged. One user-visible tightening: inlining-budget-diff refuses a
non-regular or non-writable entry at an `--out` file name (Fixed). Zero runtime dependencies; node >= 22,
bash >= 3.2.
npm test (the b99 release gate): 4312 tests, 4297 pass, 0 fail, 15 skip (2026-11-23, node v26.8.2, /bin/bash 3.2.57,
host PRELIMINARY: load1 3.76 at start vs baseline 2.21, another node at 91.3%; 1765 s; private copy with .git,
quiet-lock; one run; tree 5173e8e + the 1.1.1 release-step files (sha-pinned in the run log), before this count
line, the README Testing line, the touched-tools sentence above and the ROADMAP Next line were edited).

### Fixed

- allocation-diff, deopt-diff, ic-diff: the chained EXIT traps (the self-test temp dir; allocation-diff's run dir,
  deopt-diff's run temp file, ic-diff's private log dir) now turn `set -e` off before removing, so a failing `rm` no
  longer turns a SAME or NO-VERDICT run into exit 1 (DIFF); the run keeps its own exit code (Q-B71-TRAPS; 727e315).
- inlining-budget-diff: a FIFO, a directory or another non-regular or non-writable entry at an `--out` file name
  (`budget.<tier>.tsv`, `all.<tier>.diff.txt`, `<fn>.<tier>.diff.txt`) is refused before any spawn, exit 2
  `--out: cannot write <path>`; a FIFO there used to hang the run (b95-F1; 727e315). User-visible: a 0444 file at an
  OUT name that would never be written is now refused (was rc 0 SAME); a read-only input file or a 0444 hard link at
  an OUT name now gets "cannot write" before "is an input file" / "hard link" (all rc 2, 0 spawns).
- ic-diff: `-h` now says V8 15.6 (node 27 alpha) uses the same code-kind numbering as V8 14.x (README and llms.txt
  already did; 727e315).
- alloc-per-op: the after-run fence reads `v8.GCProfiler` once and uses that one class for both the forced-GC fence and
  the identity check. A getter could hand the fence a fake and the identity check the real class (PASS exit 0); that
  is now NO VERDICT exit 2 (b95-F1 alloc; ccd531f).
- alloc-per-op: a `lanes` read that throws an error whose `message` getter changes per read is reported with its first
  message (it was read twice and the second message printed; b95-E1; ccd531f).

### Tests

- audit-g1: the BB-opus-1 old-root twin is now DETERMINISTIC on every leg (Q-B95-G1TWIN): a FAKE_PIPEDROP fake prints
  the second `f` record only when stdout is not a pipe; the control pins both modes; the tool is OVER exit 1; the
  ff6108b root is WITHIN exit 0. The real scheduler-race twin is REPORTED tier, skipped unless `BB_G1_REAL_TWIN=1`.
  Q-B72-G1FLAKE is closed: the pipe end is made by the shell `pipe(2)`, never by node socketpair stdio (9acc7d4).
- audit-g4: every ic-diff spawn is capped under SIGKILL; row K1 (a fake hung in a foreground `sleep 30` fails by name
  in < 10 s under cap 2000; red on the SIGTERM `run()`: 30 s, killed by SIGPIPE). judge-drain: `capSync` named caps
  (60000 'judge-drain run', 30000 'git show') plus a cap-teeth row. env-strip / ext-audit-inl: the cap comments cite
  the 7200 s per-file limit; the ext-audit-inl all-hang bound is 1575 s (it counts the two hangOk cwd000 rows).
- pack.test: `package.json` `files[]` is pinned (10 entries) with A2 controls (dropping ic-diff.sh / README.md is
  flagged; npm packs the bin targets, README and LICENSE anyway); `npm()` asserts npm-cli.js before spawning (a named
  failure, not `Cannot find module .../null`); npm children run with `NODE_DISABLE_COMPILE_CACHE=1` and a private
  TMPDIR; row A1 pins the compile cache at 0 entries (526 without, node 26.8.2 / npm 11.19.1; trivially green on
  npm <= 10).
- deopt-diff-boundary: the trap-without-rm mutant is re-anchored on the reordered self-test trap; the A4 parity pin is
  now inlining-budget-diff.sh d7386f35 (fillers-final rotated). ic-diff: the `-h` row pins the V8 15.6 line once.
- audit-sig: ROW TR (3 rows: a synthetic trap, the 5 live roots plus lib/*.sh read from the directory, and a 65e500c
  twin from `git ls-tree`) pins that no EXIT trap removes before `set +e`; ROW RMFAIL2 (allocation-diff, ic-diff,
  deopt-diff live, plus 65e500c twins) plants a 0500 subdirectory so the trap's `rm -rf` fails and the run's own exit
  code must survive (Q-B71-TRAPS closed). inlining-budget-diff: OUT_NAMES rows (FIFO, directory, 0444 file, plus a
  writable control; capSync 20 s). Per-file counts from the helper's runs: audit-sig 143 -> 152, inlining-budget-diff
  98 -> 102.
- alloc-per-op: fixb rows b95-E1, b95-F1 and b95-F1 v2; the A-B6 one-off check reads `band.hiFixed` first, then takes
  its expected verdict from its own peak (FAIL exit 1 iff peak - (10.48576 + 0.001 x peak) > 0.05, else NO VERDICT
  exit 2; Q-B95-AB6F (a)). qa-b93 QA-S2 matches the bench path literally (it passes with a space in TMPDIR).
- alloc-per-op fixb A-B6: the stand-in heap step is counted deterministically (a transient 60000 B on every measured
  bracket of window 1, so a rejected sandwich attempt can no longer absorb it; CI run 45091044522), with a no-spawn
  pin against the old knob. A VOID row expects NO VERDICT whatever its peak, and `row.voids` must be an integer
  >= 0 (null is not zero; Q-B96-AB6VOID (a), Q-B97-AB6M2 (a)).
- allocation-diff: the L2 control (D-F64 `--zero --runs 3`) passes on exit 0 ZERO, or on exit 2 whose only NO-VERDICT
  reason is exactly `trace lost 1 GC line in run k (guard count c, trace c-1)` with the counts line young 0,0,0 /
  old 0 (the head pin line and A3 kept); each accepted sighting is a `t.diagnostic` (Q-B97-L2ROW (a)). Every live
  real-node row now runs with `--out <private dir>` and, on a guard NO-VERDICT, prints the run's raw GC lines from 3
  before `@@LITE-MARK end` to EOF, the per-segment GC-line counts and the guard count (the D-WORKER rows, whose guard
  reason is expected, do not). No-spawn pins: the CI output verbatim passes; 18 other outputs fail ("trace lost 2 GC
  lines", young 1 in any run, old 1, "the guard did not count", trace != count - 1, a wrong status or verdict, the
  pin line missing, A3); the old strict body fails the CI output (parity). A live D-WORKER row pins the dump path.
  Context: CI run 45091044522 (ubuntu, node v26.13.1) read the D-F64 control as NO-VERDICT "trace lost 1 GC line in run
  1 (guard count 13, trace 12)" with young 0,0,0 / old 0 (the tool failed closed on its guard, not on the window).
- audit-g3: the A2 D-F64 control (the L2 twin) gets the same acceptance and a canned pin (Q-B98-L2TWINS (a)); it
  checks no mode-line pin (A1 does; 1.1.0's A2 never did), so it still passes on the frozen b63-g3 build
  (Q-B98-A2PIN (a)). audit-g0 G-T4 real and env-strip alloc stay strict (known exposure; 1.1.2, with the guard fix).
- Per-file runs (private copy, untimed, one run each): allocation-diff 243 / 243, audit-g3 19 / 19, spawn-cap 18 / 18.
  npm test: 4312 tests, 4297 pass, 0 fail, 15 skip, rc 0 (2026-11-23, node v26.8.2, /bin/bash 3.2.57, macOS arm64,
  1739 s; host QUIET at start, load1 1.61 vs baseline 2.21, another node at 99.2% CPU at the end, so PRELIMINARY; one
  run; tree 4dc6a53 + U8c + U8d, before the U10 docs).

### Known issues

- allocation-diff: a GC that the V8 stack guard runs at the guard's hand-over (gcn.cjs, between its two GC profilers,
  or between the gcn write and the count) can read `trace lost 1 GC line in run k (guard count c, trace c-1)`: fail
  closed, NO-VERDICT exit 2, the window itself unaffected. Proven by injection; 0 natural hits in 800 local
  runs. One CI run (45091044522, ubuntu node v26.13.1) read this exact message; which cause fired there (this
  hand-over, or a real lost GC line) is not known yet. The tool is unchanged in 1.1.1 for this, and the fix waits for
  evidence (Q-B97-L2FIX (a); LEDGER #138).

## [1.1.0] - 2026-11-22

Minor release. Adds a sixth tool, `alloc-per-op` (a node CLI, `bin: alloc-per-op`), with the b93 audit fixes to it;
the five bash tools are unchanged. Zero runtime dependencies; node >= 22, bash >= 3.2.
npm test (the b94 release gate): 4281 tests, 4267 pass, 0 fail, 14 skip (2026-11-22, node v26.8.2, /bin/bash 3.2.57,
host PRELIMINARY: load1 7.83 at start vs baseline 2.21, another node at 104.9%; 1655 s; private copy with .git,
quiet-lock; one run; tree 385a843 + the 1.1.0 version bump, docs before this count line and the README Testing
line were filled). The b93 closing run on the pre-release tree gave the same counts.

### Added

- `alloc-per-op`, a node CLI (`alloc-per-op.mjs`, `bin: alloc-per-op`): steady-state ON-HEAP BYTES per op of a
  synchronous lane, main isolate only (ROADMAP "Post-1.0 minors" item 1). Modes: a table, a gate (`--max B`: PASS /
  FAIL / NO VERDICT), an A/B of two bench files (`--tol B`, required: SAME / DIFF / NO VERDICT), `--self-test [--json]`.
  A bench is an ES module exporting `lanes` (plain object of `lane(i)`) and an optional `setup()`. Options `--n`,
  `--windows`, `--warm`, `--sub`, `--lane`, `--json`; every option check runs before any spawn. Exit 0 PASS / SAME /
  table, 1 FAIL / DIFF / ONLY-A / ONLY-B, 2 NO VERDICT or refused.
  - Engine (add1189, audit fix 72e76b3): paired space-used brackets over the four heap spaces, folded with
    code_space, trusted_space and their large-object spaces (read per slot; a missing name never reads 0; a shrink in
    any slot rejects the attempt and re-runs it, at most 3 times); a twin-sandwich acceptance; PEAK = max of windows
    1..K-1; the refusal band lo = 32 / S, hi = hiFixed + 0.001 x peak, hiFixed = 524288 / N (doubled below --n
    1000000, b93, PRELIMINARY); the floor (empty lane) is printed and never subtracted. Fail closed: a non-finite
    peak, a VOID window, a fence miss or a selfCheck miss is NO VERDICT. The numeric constants are FROZEN by S-A36 (CI
    run 43691163080, at --n 1e6 / 1e7 x --sub 1e3 / 1e4; the --n 1e5 / 1e8 corners rest on local PRELIMINARY data
    only); the new read set and driver are re-frozen by S-A51 (CI run 44945969102, 8/8 legs, ci-report VERDICT PASS);
    both REPORTED tier (hosted CI, one run each).
  - CLI (3641eba, 4ea66ce): the allowlist parser, the preflight (the eight heap spaces, the v8 API, the bench file),
    one respawn with `--expose-gc`, `-h` (exit 2) stating scope, the store rule and the exit codes.
  - A lane that returns a value is refused (only lane(0) is checked); a lane must STORE what it allocates (a dropped
    allocation may be elided by V8 and then reads 0 B/op).
  - Tier: the `--self-test` rows (clean / box / C1 / C2 / refusal / old / nlo) are DETERMINISTIC and run untimed in CI;
    a verdict on a user lane is STATISTICAL.
- `build.sh` copies the allowlisted `src/alloc-per-op.mjs` byte for byte to the package root (9417eea): no
  expansion, no substitution; before any write it refuses (exit 2, `build.sh: <file>: <why>`) an unlisted
  `src/*.mjs`, a missing, non-regular or symlinked source, a NUL byte, no final newline, a line 1 other than
  `#!/usr/bin/env node`, or an unresolved node; the copy is `cmp`-checked, `node --check`ed and moved with the .sh
  outputs, all or nothing.
- `package.json`: `bin` and `files[]` gain `alloc-per-op` / `alloc-per-op.mjs` (the root copy ships, `src/` does not).
- `test/pack.test.mjs`: A1 11 shipped paths against 12 decoys, A2 / A3 six bins (each `-h` exits 2, line 1 starts with
  its target and ` -- `), new A6b (every shipped .mjs root: node shebang, ASCII, `node:`-only module specifiers, no
  `createRequire`) and A7 (ci.yml and nightly.yml each hold exactly one `<interp> <target> --self-test` step per bin).
  Tier: DETERMINISTIC. Test count: 31 (every `test/pack.test.mjs` row in the final npm test run).
- `.github/workflows/ci.yml` and `nightly.yml`: an untimed `alloc-per-op --self-test` step (`node alloc-per-op.mjs
  --self-test`) after the ibd step.
- `test/alloc-per-op-lb.test.mjs` and `test/fixtures/alloc-per-op-lb/lb-bench.mjs`: pin the contract LiteBisect's
  `test/gates/lu.mjs` consumes (the `--json` shape, the argument order, the `--max 1` FAIL exit and line). Tier:
  DETERMINISTIC (shape and exit codes, no timing threshold).
- `test/alloc-per-op-qa.test.mjs`: b92 qa boundary row QA1 (build.sh outputs mode 0755 under umask 022; G3 A1). Tier:
  DETERMINISTIC.
- README.md and llms.txt: an `alloc-per-op` section, six commands, and the scope, store, period, Worker and Profiler
  limits.
- Never-released code, fixed in this cycle:
  - Engine audit fixes (72e76b3): the driver loads its base from a module `Int32Array`, so the first peeled iteration
    cannot constant-fold an index-derived allocation; a lane returning a value is refused; selfCheck judges each
    control on its own and reports `misses` per control (a CI flake on node 22); a Profiler that is not the live
    `v8.GCProfiler` is a fence miss; `bandOf` refuses a non-integer or < 1 `n` / `sub`.
  - Test fixes (eb66f8a, 1c4a11c): engine E11 settles before it counts; E9 X5c retries a VOIDed selfCheck and its
    stand-in pads every read, so a one-off positive reading in the old / code space cannot fail a DETERMINISTIC row
    (LEDGER law 6).

### Changed

- `package.json` `description` no longer says bash-only: "Standalone V8-diagnostic CLIs (five bash scripts, one node
  tool) with fail-closed verdicts".
- README.md, llms.txt: "five tools" wording is now "six" where it counts the commands, the `-h` exit 2 and the CI job;
  the five bash tools keep their `VERDICT <v>` line, `alloc-per-op` prints a `gate --max` / `A/B --tol` line and is
  read by exit code or `--json`.
- U6: below `--n 1000000` the band's fixed part is doubled (`hiFixed = 2 x 524288 / N`, a non-exported
  `BAND_HI_N_MIN`; the `:CONSTANTS` block is unchanged), PRELIMINARY until the 8-leg corner tally. The corner `--tol`
  floor at `--n 100000 --sub 10000` is 10.48896 (was 5.24608). Every `--n >= 1e6` pin is unchanged.
- `-h` text: the setup, `lane(i)`, VOID, hang and signal, `--json` and band lines (the band behaviour is U6
  above; the rest is under Fixed).

### Fixed

b93 audit-fix burst on the never-released `alloc-per-op` (RULINGS-cli-audit.md; src 610bbfa8, root copy equal):

- U1: `setup()` is awaited BEFORE `lanes` is read (a setup that builds or replaces lanes is honoured); the refusal order
  moves, exit 2 either way.
- U2: a generator / async-generator `setup` is refused (exit 2); a plain or async `setup` is awaited.
- U3: fence liveness: the post-run fence also requires `v8.GCProfiler` to be the verified export
  (`fence (after): v8.GCProfiler was replaced during the run`), and every lane verdict is NO VERDICT on a fence miss
  (exit 2). Text output: only a non-VOID gate lane line ends ` (fence)`; A/B text lane lines carry no label (Q-B93-C14
  (a)); every lane verdict in `--json` is NO VERDICT. A prototype patch of `v8.GCProfiler` / `v8.getHeapSpaceStatistics`,
  or a swap restored before the run ends, is not detected (documented). A table run has no verdict field; its NO VERDICT
  is exit 2 plus the stderr line.
- U4: error printing is total (a Symbol or null-prototype throw no longer escapes `die()` as exit 7; a getter-backed
  `e.message` is read once); the exit code stays 0 / 1 / 2.
- U5: the floor is null after a selfCheck miss (it printed a number).
- U8: a bench that imports the tool file again inside its run is refused (exit 2).
- Docs (U14 and rulings): `lane(i)` index, VOID above ~100 B/op per sub-window, the event-loop exit rule and the orphan
  child on a signal, `--json` is the last stdout line, `--lane NAME` checked after setup (dash-led NAME is a name),
  A/B same path after realpath (hard link / case variant = a copy).
- Tests (b93): new `test/alloc-per-op-fixa.test.mjs` (18 rows) and `test/alloc-per-op-fixb.test.mjs` (16 rows);
  the engine A1 row is re-pinned for the doubled band below `--n 1e6`. Tier: DETERMINISTIC.
- `test/audit-g4.test.mjs` real-node caps 120000 -> 480000 ms (CI-F1: run 44963451684, macOS node 22 leg, "A1 real node
  OLD twin" 136325 ms against the 120000 ms cap). `package.json` "test": `--test-timeout` 3600000 -> 7200000 (node 22
  applies it per file; the slow leg of that run took allocation-diff ~1983 s and inlining-budget-diff ~2100 s per file;
  Q-B93-TT (a)). The bound is honest only in part: node 22 applies `--test-timeout` per test FILE, so with the 180-minute CI
  job (ci.yml:41, nightly.yml:35) a hung file fails by name only if it starts within about the first 60 min of the job
  (minus the steps before `npm test`); at 3600000 every file qualified.

## [1.0.0] - 2026-11-12

First release. Five generated bash tools (allocation-diff, bytecode-budget, deopt-diff, ic-diff,
inlining-budget-diff), each running one driver under V8 trace flags and ending in a VERDICT line: SAME / DIFF,
WITHIN / OVER or ZERO / NONZERO (exit 0 / 1), REPORTED (exit 0), or NO-VERDICT (exit 2). Zero runtime dependencies;
node >= 22, bash >= 3.2. npm test: 4057 tests, 4043 pass, 0 fail, 14 skip (2026-11-12, node v26.8.2, /bin/bash 3.2.57).

### Added

- b76 Phase 6 (ROADMAP "Phase 6 -- docs", D-1): the package is publish-shaped and documented. `package.json` drops
  `"private": true` (Q-P6-PRIVATE; the version stays 0.0.0 until 1.0.0, D-3) and gains `files` (the five generated
  root scripts + README.md, LICENSE, CHANGELOG.md, llms.txt; not src/, lib/, test/, build.sh, LEDGER.md, ROADMAP.md),
  `bin` (allocation-diff, bytecode-budget, deopt-diff, ic-diff, inlining-budget-diff -> the matching root .sh;
  Q-P6-BIN), `repository` / `homepage` / `bugs` (Q-P6-REPO) and `keywords` (Q-P6-KEYWORDS). New README.md (the
  LiteSepforge spine: install three ways, a quick-start, one section per tool with usage, modes, verdict and exit
  codes and tier, CLI reference, a CI recipe, design notes, Known limits incl. LEDGER #124 and #126) and
  llms.txt. New gate `test/pack.test.mjs` (13 tests): `npm pack --dry-run --json` lists exactly the 10 shipped
  paths in a decoy copy (A1), the ruled package.json fields and `npm pkg fix` leaves it byte-identical (A2), an
  offline tarball install gives five `node_modules/.bin` commands whose `-h` exits 2 (A3), the shipped docs are
  ASCII with no tool-call tag (A4), README.md and llms.txt hold the #124 sentence exactly once (A5), and no shipped
  root sources lib/ (A6); each with a must-fail control, and A1 / A2 / A3 red on the 861f3d3 package.json (history
  rows: SKIP locally, FAIL under CI when the commit is unreachable). npm runs as `process.execPath` + npm-cli.js
  with a dead registry, never via PATH. Tier: DETERMINISTIC. The README flag claims are a review check this burst
  (Q-P6-DOCGATE); README numbers come from this burst (`.handoff/evidence/b76-p6/quickstart.txt`, the closing
  npm test) (local, untracked).

- G5c inlining-budget-diff (reading-list finding Q-RL-TURBO; Q-B62-TL). A Turbolev run is no longer mislabelled as
  a Maglev one: V8 14.6 with Turbolev on prints TurboFan-tier (@TF) units under --trace-maglev-inlining, so the old
  build compared them and could say SAME or DIFF about a different tier (MEASURED on real node v26.8.2: `--tiers
  maglev --v8-flags=--turbolev` null pair, old and before builds exit 0 SAME with 11 @TF lines in
  dec/maglev.before.1.tsv). Now: (1) `--v8-flags` with --turbolev or --turbolev-future (exact names,
  `--turbolev_future` and every `=value` form too) is refused after v8fl_check and before any run, exit 2, named
  reason; --no-turbolev, --no-turbolev-future and --max-turbolev-inline-depth=N pass. (2) When the captured
  --v8-options shows Turbolev on by default (a V8 default flip; the check also holds under `--concurrent`, where
  units carry no tag), or its default cannot be read (a row other than exactly on / off, e.g. `--turbolev-future`
  under the --turbolev header), every tier is NO-VERDICT, exit 2, before any driver spawn (0 extra spawns; ref /
  file mode leaves staged files, stated in -h). A V8 that lists neither flag reads as off (Q-B62-TL). (3) In tag
  mode, any @TF / @TF-OSR unit in a maglev-tier dec file makes that tier NO-VERDICT with the count ("N decision
  line(s) in TurboFan-tier (@TF) units (Turbolev?)"), never a DIFF; a unit merely named `TF` does not count. (4)
  Doc truth: the lowercase V8 14.6 line `generated N nodes. regular_budget += B ~~> T` (printed for non-eager
  Maglev inlining) is now read as a budget event (the regex took only capital G), so no "no budget counters" NOTE;
  -h and the Known limits say so. `--self-test` 85 -> 89 checks (tl node default, @TF count 6 not 4, lowercase
  budget, --v8-flags refusal). Gates: audit-g5 73 -> 98 tests (25 new 5c rows; all 11 gate rows red on the old
  build 7c91d1c, 8 controls green, a real-node old-build twin opt-in via LITEUTILS_REAL_HOLD=1),
  test/inlining-budget-diff.test.mjs CHECKS 85 -> 89 with 4 new MUTANTS (tl-no-cmdline-arm, tl-no-default-on,
  tl-no-tf-unit-check, budget-capital-g-only), v8fl-check-after-mkdir re-anchored, a new -h phrase row, PARITY pin
  e297d240. Tier: DETERMINISTIC (fake-node rows) plus MEASURED on real node v26.8.2 only: of 509 default-off bool
  flags only --turbolev and --turbolev-future can turn Turbolev on (--future does not), and a Turbolev-off real
  maglev + turbo run is SAME with 0 @TF lines. Limits: LEDGER #109. Other roots unchanged (bb f1070535, dd
  2ce1d32e, alloc 195242d9, ic 50a6fc34); lib/ unchanged. Review r1 APPROVED. mawk / gawk / bash 5 / Linux:
  UNPROVEN until CI.
- G4 ic-diff (audit R13 = ICD-fable-1 / ICD-opus-1, R14 = ICD-fable-2 / ICD-opus-2, R26 = ICD-opus-3, R6 name guard;
  Q-B57-MINOR, Q-B57-FLAG, Q-B64-REPRO). R13 (Q-B57-MINOR, Opus form): V8 expands `%p` (pid), `%t` and `%%` in
  --logfile, so a `%` in the run dir (`--out DIR` or TMPDIR holding one) made the trace write elsewhere and the run
  ended `no IC log` (NO-VERDICT, never a wrong verdict); run_side now doubles every `%` in the trace subshell's own copy
  of the run dir (`rd=${rd//%/%%}`, bash builtin, no fork; the parent's `$rd` stays raw for the glob, mv and awk), so V8
  expands it back to the one `%`. R14: a relative TMPDIR made the private log dir relative while the trace runs from
  the driver's directory; the private dir is now resolved once to an absolute path (`cd -- DIR && pwd`) before any
  run, so every `--logfile=` starts with `/` (with a trailing-slash TMPDIR the // before ic-diff.XXXXXX becomes one /
  in argv (read: the report is unchanged)). R26 (one line per tool): an `=` in the resolved node path is refused, exit
  2, 0 spawns, with the dd / bb text (`node binary: an = is not allowed in the resolved path (env would read it as a
  NAME=value operand, not as the program): PATH`), on both routes (`--node` and a bare node found via PATH); the check
  is on the resolved path, before any node spawn. R6 name guard (Q-B57-FLAG): a `--v8-flags` token holding
  `*stress-concurrent-inlining*` (every spelling, `_` or `-`, the `--no-` form and the `--v8-flags=` form included) is
  refused, exit 2, 0 spawns (V8 implies --concurrent-recompilation from it, which overrides the script's
  --no-concurrent-recompilation; before the fix it ran (A4 OLD twin, fake node: rc 0 SAME, 7 spawns at --runs 2; a
  wrong ic verdict under the flag is argued from R6, measured only for deopt-diff)). -h: the node-binary line names the
  `=` refusal, three whole lines name the flag refusal, and one line says each `%` in the run dir is passed doubled
  (%%); the newline-refusal -h line is split into three to name the = refusal (no other existing line changes). On
  normal input the records are byte-identical to the before build 7c91d1c / sha256/8 11279540: golden parity on the B1
  root 5142d62a (byte-identical: report.txt, rc, stdout and the argv log with and without --out; the self-test keeps
  rows 1-76 and adds 77-81; -h differs by that split line and the inserted lines; evidence/golden/PROVENANCE.txt, node
  26.8.2, load1 2.27). Final roots: ic-diff.sh sha256/8 50a6fc34, src/ic-diff.sh f1568ac8, test/ic-diff.test.mjs
  c2b321b8, test/audit-g4.test.mjs 23f84cf9. Spawns: unchanged (7 at --runs 2, 9 at the default --runs 3, one mktemp);
  a refusal makes 0 spawns and 0 mktemp. Tests: `--self-test` 76 -> 81 checks (rows 77-81: R13a `--out DIR` holding
  `o%pz%%q`, R13b TMPDIR `t%p`, R14, R26 on both routes, R6 on three spellings; rows 1-76 keep their numbers; the
  self-test's fake node now expands `%%` / `%p` in --logfile as V8 does); test/ic-diff.test.mjs C 76 -> 81, 9 new
  mutants (M-pct, M-pct-parent, M-pct-first, M-pct-p, M-abs, M-eq, M-eq-bin, M-sci, M-sci-exact); the test requires each
  mutant to fail its listed rows (M-pct and M-pct-parent 77, 78; M-pct-first and M-pct-p 77; M-abs 79; M-eq and M-eq-bin
  80; M-sci and M-sci-exact 81), at-least rows; "each red on its own rows only" was measured by hand: the 7 mutants by
  mut-b1 on the B1 root 5142d62a (row 77 then `o%pz`), M-pct-first and M-pct-p on the final root 50a6fc34 (red on
  exactly [77]). The before build 7c91d1c fails exactly rows 77-81 (mut-b1-OLD.txt, B1 root 5142d62a; r1 revert-all on
  the r1 root 09fb5c15). test/audit-g4.test.mjs added (35 tests, black-box, its own fake node with V8's `%` expansion,
  each A1-A4 row with an OLD twin on `git show 7c91d1c:ic-diff.sh`; A5 parity runs OLD vs fix; retention has a
  must-fail control; rows: A1 R13 at `o%pz%t%%q` / TMPDIR `t%p%t%%` plus real node, A2 R14, A3 R26, A4 R6, A5 parity,
  zero-write refusals and 12-cycle TMPDIR retention). Review: r1 REJECTED (1 LITERAL: the -h promise "each %" had no
  must-fail mutant, the one-`%` vectors let `rd=${rd/\%/%%}` and `rd=${rd//%p/%%p}` through); one fix round
  (multi-`%` vectors, M-pct-first, M-pct-p); r2 APPROVED. Audit repro rows (Q-B64-REPRO: the two ic-diff reproduction
  scripts as unmodified copies, REPORTED demonstrations): before build RED ICD-fable-1, ICD-fable-2, ICD-opus-1,
  ICD-opus-2, ICD-opus-3 (ICD-fable-3 GREEN); the B1 root 5142d62a all six GREEN (REPRO-b64-before.txt,
  REPRO-b64-after-b1.txt; the later roots changed only one -h line and the test vectors; the repro was not re-run on
  the final root). `npm test` pre-review (lane copy with .git, quiet lock, host PRELIMINARY, load1 5.43 -> 14.63,
  baseline 2.21, on the r1 root 09fb5c15 / audit-g4 a9f67f70): 2720 tests, 2712 pass, 0 fail, 8 skip, 1401 s
  (NPMTEST-b64-g4-prereview.txt). `npm test` (final tree, roots 50a6fc34 / f1568ac8; lane copy with .git, quiet lock,
  host QUIET at start, load1 1.33 -> 6.33, 1007 s): 2724 tests, 2716 pass, 0 fail, 8 skip (run 2 per Q-B64-A8; run 1 at
  load1 ~21 had 1 fail, the audit-g2 A8 real-node cap kill, outside lane g4; NPMTEST-b64-g4-final-run2.txt, -run1.txt).
  Local proof is bash 3.2.57 / macOS / node 26.8.2 only. Known limits: LEDGER #104.
- G3 allocation-diff (reading-list finding Q-RL-PRETEN; audit R6 = DD-fable-2 / cross-opus R2 sibling, R8, R20, R26 =
  ICD-opus-3 sibling; Q-RL-PRETEN, Q-B57-FLAG, Q-B57-C1, Q-B57-MINOR). Q-RL-PRETEN: TRACE_FLAGS now holds
  `--no-allocation-site-pretenuring` (head line and spawn argv: `--trace-gc --min-semi-space-size=1
  --max-semi-space-size=1 --no-concurrent-recompilation --no-allocation-site-pretenuring`), and a `--v8-flags` holding
  `*allocation-site-pretenuring*` (every spelling, `--no-` included) is refused by name, exit 2, 0 spawns (a pretenured
  literal site allocates straight into old space: no young GC, a wrong ZERO). Before, on node v26.8.2, a
  literal-factory driver read `VERDICT ZERO`, exit 0, young 0,0,0 in 3 of 3 invocations (golden-before.txt, frozen
  root, every "Old:" column); after, `VERDICT NONZERO`, exit 1, young 19,19,19 (b1-gate.txt). R6 sibling: a
  `--v8-flags` holding `*stress-concurrent-inlining*` is refused by name, exit 2, 0 spawns (the reviewer swept all 754
  V8 bool flags on v26.8.2: only `--stress-concurrent-inlining` and `--stress-concurrent-inlining-attach-code` flip a
  pin, and no bool flag turns pretenuring back on: on v26.8.2 the two refusal arms cover every bool flag that undoes
  a pin). R8: ycount and the old-GC count
  use awk, not `grep -c ... || true`; a failing grep (a PATH shim, or darwin `GREP_OPTIONS=-P`) gave empty counts and a
  wrong ZERO; no grep is left in the run path (under `GREP_OPTIONS=-P` only `--self-test` fails closed: its own
  greps). R20: the guard preload (`gcn.cjs`) returns at once off the main thread (worker_threads isMainThread); a
  Worker that triggers a GC now reads NO-VERDICT `<d> GC line(s) in run <k> the guard did not count` (before:
  `@@LITE-MARK gcn before @@LITE-MARK end`, the Worker writing its own fence); a Worker that triggers no GC is not
  detected, nor is a lost line cancelled by an extra one (e.g. a worker isolate's), which -h still lists (a Worker GC
  can be cancelled out that way); a `child_process.fork()` child still reads `@@LITE-MARK gcn given twice`. The guard
  grows 1989 B (sha256/8 279a5f87) -> 2042 B (2089e91f); the A14 row is re-pinned. R26: an `=` in the resolved node
  path is refused, exit 2, 0 spawns (after the newline check, the G2 template). `-h` names the pin, the refusals and
  the Worker / fork limits. Roots (sha256/8): allocation-diff.sh 195242d9 (before e0b55101 at 7c91d1c), src 056870fc
  -> cde0ad19; deopt-diff, bytecode-budget, ic-diff and inlining-budget-diff roots are byte-identical to HEAD
  (b1-gate.txt gate 2); `exit 0` census 12 -> 12. `--self-test` 79 -> 83 checks (80 R6, 81 PRETEN, 82 R26, 83 R8; rows
  1-79 are byte-identical to the before build except A14's label), 5 of 5 runs green (b1-gate.txt). Tests:
  test/audit-g3.test.mjs added (13 `test(` calls, 18 rows with the 6-case A4 loop, review r2: A1 pretenuring, A2
  control, A3 retention, A4 x6 refusals, A5 / A5b R26, A6 / A7 R8, A8 Worker, A9 fork control, A10 heredoc / -h /
  self-test; on the frozen before root A1, A4 x6, A5, A6, A7, A8 and A10 x3 are red and A2, A3, A9 green (reviewer r1;
  A5b red on it at r2)); test/allocation-diff.test.mjs re-pinned to 83 (+7 mutant rows M-preten-pin,
  M-preten-arm, M-r6-arm, M-r26, M-r8, M-r8o, M-worker, each with a revert check, and 8 live rows on real node:
  L1 / L1 teeth, L2 control, R20 + revert, R20 fork control, R8 + revert). Tier: the new live rows are DETERMINISTIC
  (GC counts, no clock); the pretenuring row's teeth (the mutant that drops the pin reads ZERO) are measured on node
  v26.8.2 only; the teeth twin gates on node major 26 (any 26.x, e.g. CI's floating 26 leg, unmeasured there) and
  skips on other majors; node 22 / 24 are CI-only (unverified here). Known limits:
  LEDGER #101. Review: r1 REJECTED (1 LITERAL, test-only: a 170000 ms cap on the 83-row self-test timed out at load
  32-35 on both builds), r2 APPROVED. `npm test` (lane copy with .git, quiet lock, host PRELIMINARY, pre-review run of
  this lane, before the r2 test fix): 2710 tests, 2702 pass, 0 fail, 8 skip; the integrated final-tree run is not
  recorded here. Proven locally on bash 3.2.57 / macOS / node v26.8.2 only; bash 5 / Linux / node 22 / 24 are CI-only.
- G5 inlining-budget-diff (audit R2 = BB-opus-1 reach, R4 sibling, R9 = IBD-opus-1, R10 = IBD-opus-2, R11 = IBD-opus-3,
  R12 = IBD-opus-5, R15 = IBD-fable-1 / IBD-opus-6, R16 = IBD-fable-3 / IBD-opus-7, R18 = IBD-fable-2, R26 = ICD-opus-3;
  Q-B57-C1, Q-B57-COMPILE, Q-B57-TIERS, Q-B57-MINOR, Q-B57-BB3, Q-B57-PIPE, Q-B60-TMPFULL, Q-B62-REPRO, Q-B62-FLAG,
  Q-B62-WAIVE, Q-B62-TEAR, Q-B62-TEAR2, Q-B62-ADDR, Q-B62-TEAR3, Q-B62-WAIVE2). Batch 5a, refusals before any trace run
  (exit 2, NO-VERDICT; 0 spawns, except R10 and R11, which refuse after node's two setup spawns `-p` and
  `--v8-options`): R10 a set GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, GIT_OBJECT_DIRECTORY, GIT_COMMON_DIR or
  GIT_CEILING_DIRECTORIES is refused in ref / file mode (driver mode is unchanged), and `--self-test` unsets the six in
  a subshell around its own git init / add (before: under GIT_DIR the self-test failed 7 checks and wrote 2 entries into
  that repo). R12: `-h|--help`, `--self-test`, `--only-fn`, `--concurrent` and `--no-bytecode` given a value
  (`--only-fn=0`) die `<flag> takes no value` (before: `--fn g --only-fn=0` ran and exited 0 SAME). R11: two `-ef` lines
  refuse a driver whose directory cannot be resolved (`DRIVER_AFTER:` / `DRIVER_BEFORE: cannot resolve the directory
  of`; a symlink before `..`; before: a wrong DIFF for identical named files, a wrong SAME for different ones). R16 a
  backslash in `--out`, or in the current directory when `--out` is relative; R18 an empty `--tiers` (`--tiers " "`);
  R26 an `=` in the resolved node path. R4 sibling (Q-B57-BB3): the driver check in lib/modes.sh strips `//` and block
  comments, and needs `import`, `from` or `require` before the quoted `./Signal.js` (a plain string no longer passes);
  the wrong SAME was reproduced on real node 26.8.2 first (a driver whose only `./Signal.js` is a comment and which
  imports --before by absolute path: exit 0 SAME, control exit 1 DIFF). Q-B62-FLAG: `--v8-flags` holding
  `*stress-concurrent-inlining*` is refused by name, and without `--concurrent` a `[compiling method ` line with
  `ConcurrencyMode::kConcurrent` in any run is NO-VERDICT (compile lines only; `[marking ... kConcurrent` is on every
  run; the flag brought back 8-10 such lines per direct real-node run and 7-9 per tool run). Batch 5b, reading the
  trace: R9 (Q-B62-ADDR) addr() collapses a `0x<hex>` only after line start, a space, `{` or `(`, so a name such as
  `h0x1` is kept (before: `h0x1` vs `h0x2` read SAME). R15 (Q-B57-COMPILE) a `D` event is emitted only when a
  `[completed compiling` line carries the open unit's key (text from `<JSFunction ` through `(target X)`, plus ` OSR`);
  a --fn with no decision line but a completed compile at THIS tier is SAME evidence, a compile that only aborted or was
  completed by another tier or function is NO-VERDICT `no completed <tier> compile of it` (budget.*.tsv byte-identical;
  bud/ gains a D row per completed unit). R2 (Q-B57-PIPE, Q-B60-TMPFULL) the REPORTED bytecode probe writes to one
  `mktemp "${TMPDIR:-/tmp}/inlining-budget-diff.XXXXXX"` regular file, never a pipe, then appends 64 KiB of spaces with
  the builtin and removes it; a mktemp or append failure prints `(<step> exited N)` in that side's slot and moves no
  verdict, a node / tr / awk failure dies `bytecode probe of <fn>: <step> exited <rc>` (exit 2). Shared lib/v8probe.sh
  (Q-B62-TEAR, Q-B62-TEAR2): BYTECODE_AWK reads a strict record shape and reports `?` when a header line is not whole
  (`[generated bytecode for function: <name> (0x<hex> <SharedFunctionInfo...>)]`, an anonymous name allowed), a
  `Bytecode length:` line is not exactly `Bytecode length: <digits>` (a trailing CR allowed), a header has no length
  before the next header or EOF, or a length has no header (before: a Worker's output interleaved with --print-bytecode
  in 28 of 180 parallel file-mode runs and 26 of them read as `3` with no `?`; after, 180 runs: 170 `3,50`, 10 `?`, 0
  short lists; REPORTED only, no verdict moves). bytecode-budget.sh uses BYTECODE_AWK in its self-test only, so its root
  moves (bb f1070535, before e0cfec2a) with no behaviour change. Roots (sha256/8): inlining-budget-diff.sh 74c2fcb5
  (before dc5927cc at 7c91d1c), src 520b96e3, lib/modes.sh 6b384de8, lib/v8probe.sh 41a3ec9b; deopt-diff,
  allocation-diff and ic-diff roots are unchanged. `--self-test` 54 -> 85 checks. Audit repro rows (REPRO-b62-before.txt
  vs REPRO-b62-final.txt, unmodified copies of the three audit scripts, Q-B62-REPRO): before the unit 22 rows RED (fable
  3, opus 6, cross 13); on the final root every row GREEN. Tests: test/audit-g5.test.mjs added (43 `test(` calls,
  old-root twins on 7c91d1c, mutants included); the ibd, deopt-diff-boundary, ext-audit-inl and bytecode-budget tests
  move with the new text and roots. Known limits (tear residual per Q-B62-TEAR3 -- a driver write that starts with a
  newline, or with digits then a newline, inside or right after a length's digits is not detected -- and the rest):
  LEDGER #98. Q-B57-TIERS: the CI-only row (audit-g5 "A5 Q-B57-TIERS", bash >= 4.4 on the ubuntu legs, FAILs rather than
  skips there) has not run on CI; local bash 3.2 skips it, and class 1 of the `--tiers " "` finding stays UNPROVEN until
  the first CI run. Proven locally on bash 3.2.57 / macOS / node 26.8.2 only; bash 5 / Linux / node 22 / 24 are CI-only.
  Full-suite `npm test` before review (private copy with .git, quiet lock, host PRELIMINARY): 5a tree 2743 tests, 2733
  pass, 1 fail (a parity pin, re-pinned), 9 skip; 5b tree 2826 tests, 2813 pass, 2 fail (the A5 held-pipe row and its
  7c91d1c twin, 180000 ms attempt cap under suite parallelism), 11 skip. Q-B62-A5 / Q-B62-A8: that real-node race row
  and its twin, and G2's audit-g2 A8 held-pipe row (it ran over its 150 s cap in 2 of 3 full runs on the G5 tree; cause
  UNEXPLAINED, not cleared by the opt-in), are opt-in (`LITEUTILS_REAL_HOLD=1`, run the file alone), never part of `npm
  test`. Final tree: 2823 tests, 2811 pass, 0 fail, 12 skip (private copy with .git, quiet lock, host QUIET); alone with
  the opt-in, audit-g2 37 pass and audit-g5 72 pass, 1 skip (the CI-only TIERS row).
- G2 deopt-diff (audit R2 = BB-opus-1 reach, R6 = DD-fable-2 / cross-opus R2, R7 = DD-opus-1 / cross-opus R1, R26 =
  ICD-opus-3, R24 = DD-fable-1, R25 = DD-opus-3; Q-B57-PIPE, Q-B57-FLAG, Q-B57-C1, Q-B57-MINOR, Q-B57-DOC,
  Q-B60-TMPFULL, Q-B61-DD-TRAP, Q-B61-DD-GLUE, Q-B61-DD-TORN2). R2: each driver run's stdout and stderr go to one
  regular file, `mktemp "${TMPDIR:-/tmp}/deopt-diff.XXXXXX"`, never a pipe (a full pipe dropped V8's own writes while
  the run still ended cleanly, so a deopt could vanish and read as SAME); the file is read through `tee | tr | awk`
  (the `@ n t r a` status line is kept), then removed. A failing mktemp is NO-VERDICT `cannot read driver output in
  run k (mktemp exited N)` and that run's driver never starts. Q-B60-TMPFULL: after the read, 64 KiB of spaces are
  appended to the file with the bash builtin (no spawn, raw/ unchanged); a failure is NO-VERDICT `append exited N`;
  precedence awk > tr > tee > append > driver exit. Q-B61-DD-TRAP: one EXIT trap in the main shell removes the temp
  file on every exit path (residual: LEDGER #95 b) and chains the script's fail-closed EXIT trap, so an unexpected
  error still prints its VERDICT line; on SIGTERM the report now says `unexpected error (exit 143)` (bash 3.2; bash 5
  prints `(exit 0)`, see LEDGER #106; superseded b70: `interrupted (SIGTERM)`, LEDGER #117) where the before build said `(exit 0)`. R7 (Q-B57-C1): a line starting `[bailout (kind: ` that names no function and is not a whole
  bailout line, or holds a second `[bailout (kind: ` after its own, is X "bailout: torn trace line" for every fn
  (another thread wrote into the line). Q-B61-DD-GLUE + Q-B61-DD-TORN2: the same refusal for a torn `[bailout (kind: `
  glued after other text on a line (a `[bailout end. ..` prefix included), and for a second head after it; a glued
  WHOLE bailout with no second head keeps its old path. R6 (Q-B57-FLAG): a `[compiling method ` line with `, mode:
  ConcurrencyMode::kConcurrent` is X "background compile (--no-concurrent-recompilation overridden by a V8 flag
  implication)" for every fn (the compile line only: `[marking ... kConcurrent` is on every normal run); `--v8-flags`
  holding `*stress-concurrent-inlining*` (every spelling, `_` read as `-`, the `--no-` form included) is refused, exit
  2, 0 spawns. R26: an `=` in the resolved node path is refused, exit 2, 0 spawns. R24 / R25 (Q-B57-DOC): -h only: the
  staged copies take the `type` of the nearest package.json above DIR (DD-fable-1 stays RED by design: a documented
  behaviour); a driver that closes fd 1 is Not detected (DD-opus-3 GREEN). On normal trace text the records are
  byte-identical to the before build ff6108b / sha256/8 050e01e1: golden parity at the first coder stage (root
  8eb49219: self-test and fixtures output, SAME / DIFF / NO-VERDICT reports and raw/ files; the other four roots
  unchanged) and again on the final root 2ce1d32e (REPRO-b61-final.txt: gold.sh byte-identical to GOLDEN-b61-g2/after,
  which equals before/), plus reviewer r2's corpus check (node 26.8.2 traces, 8 files x 8 fn names = 64 pairs, record
  output byte-identical to the before build, 0 X; REVIEW-b61-g2-r2.md). Spawns: node spawns unchanged (8 at --runs 3);
  mktemp +1 per run; temp files left after a run: 0. Measured on macOS, bash 3.2.57, node 26.8.2, host PRELIMINARY
  (load1 2.2-2.8, sibling sessions, not under the quiet lock; demonstrations, not gates): the b57-rpipe held-full-pipe
  driver pair, 8 rounds each: before build ff6108b / sha256/8 050e01e1 gave 4 wrong SAME, 4 NO-VERDICT, 0 DIFF; the G2
  r1 root 114324af gave DIFF 7, NO-VERDICT 1 (`bailout: torn trace line`), 0 wrong SAME; the final root 2ce1d32e gave
  DIFF 6, NO-VERDICT 2 (`bailout: torn trace line` and `bailout: after code tier`), 0 wrong SAME
  (REPRO-b61-final.txt). The audit repro rows are GREEN on the r1 root 114324af and on the final root 2ce1d32e
  (REPRO-b61-final.txt): cross-opus R1 R2 R3, DD-fable-2, DD-opus-1 / -2 / -3 (DD-opus-2 is G0's); DD-fable-1 RED by
  design (before build: R1 R2 DD-fable-1 DD-fable-2 DD-opus-1 DD-opus-3 RED). The r2 fix touched the torn rules and
  the `--no-` die text. Tests: test/audit-g2.test.mjs added (37 rows, mutants included; A1 is the R2 row run on the
  before build, A8 the real-node "never the wrong verdict" row with no old-code tooth of its own); `--self-test` 99 ->
  107 checks, `--fixtures` 116 -> 124; the pins in deopt-diff / -boundary / -stage / -stage-boundary tests move with
  the run_side text, and final-trap's deopt-diff raw `exit 0` census 18 -> 19. `npm test` (final tree): 2671 tests,
  2663 pass, 0 fail, 8 skip (one run on the final tree in a private copy with .git, quiet lock, host PRELIMINARY,
  load1 1.73 -> 6.14). Local proof is bash 3.2.57 / macOS / node 26.8.2 only. Known limits: LEDGER #95.
- G1 bytecode-budget (audit R2 = BB-opus-1, R5 = BB-fable-1, R3 = BB-opus-2, R22 = BB-opus-5, R23 = BB-opus-6, R26 =
  ICD-opus-3, R24 = DD-fable-1; Q-B57-PIPE, Q-B57-C1, Q-B57-BB2, Q-B57-MINOR, Q-B57-DOC, Q-B60-TMPFULL). R2: the
  driver's stdout and stderr go to a per-probe mktemp regular file, never a pipe (a full pipe dropped V8's own writes
  while the run still ended cleanly); the file is read, then removed. R5: `--no-flush-bytecode` comes after every
  --v8-flags token and before --print-bytecode, on every probe and on the baseline, and is in the mode line (a
  function V8 flushed and recompiled no longer counts as two same-name functions). R3: one baseline spawn per run (`-e
  "console.log('')"`, filter `*`) lists the functions node compiles itself; a --fn in that list is NO-VERDICT, and any
  baseline failure (mktemp, node exit, tr, awk, append, an unreadable status, zero names) makes every fn NO-VERDICT.
  Q-B60-TMPFULL: after each temp file is read, 64 KiB of spaces are appended to it with the bash builtin (no spawn,
  raw/ unchanged); a failure is NO-VERDICT `append exited N` (a TMPDIR still full when the probe ends). R22: a newline
  in a DRIVER, in --out or in the cwd they resolve against is refused, exit 2, 0 spawns. R23: with --out, --fn names
  equal up to ASCII case are refused. R26: an `=` in the resolved node path is refused (env would read it as a
  NAME=value operand). R24: the -h sentence on staged copies inheriting `type` (the nearest package.json above DIR).
  Spawns: +1 (the baseline) past the limits, none on a version mismatch or a refusal; mktemp +1 per probe and +1 per
  run; temp files left after a run: 0. Tests: test/audit-g1.test.mjs added (64 rows); pins moved in 9 test files. `npm
  test` (private copy with .git, 2026-11-10, ONE run, node 26.8.2, bash 3.2.57, macOS, host PRELIMINARY, load 3.12):
  2634 tests, 2626 pass, 0 fail, 8 skip. Local proof is bash 3.2.57 / macOS / node 26.8.2 only; node 22 / 24 accepting
  `--no-flush-bytecode` is a Lead only CI proves (by reading: a node without it fails closed as `driver exited`).
  Known limits: LEDGER #92.
- G0 shared lib, all five tools (audit R1 = BB-opus-4 / DD-opus-2 / IBD-opus-4, R17 = IBD-fable-4 / ICD-fable-3, R21 =
  AD-opus-3, R19 = AD-fable-1, R4 = BB-opus-3; Q-B58-STDERR, Q-B58-ALIAS, Q-B59-POSIX-COND). `is_tracked`
  (lib/tracked.sh): the ls-files pathspec is `:(literal)` and `--icase-pathspecs` (ASCII case folding), the list is
  NUL-separated, and git's stderr stays out of the name stream (a core.fsmonitor hook printing on a successful call
  cannot make a tracked file read untracked, parity with 57b93d1). A match counts only as the exact name or the same
  inode; a tracked `Thing.js` given as `thing.js` on a case-folding file system is now refused (R1). Every name git
  did not match gets one more `ls-files -z` of its directory: an entry with the same inode counts as tracked, so a
  tracked hard link or symlink to `--before` in `--before`'s directory or below is refused as "git-tracked" (the text
  says so although that name itself is not tracked), and so are Unicode case aliases (U+212A, sharp s) and NFC / NFD
  spellings; a tracked hard link elsewhere in the repository stays undetected. A git error still dies exit 2, an
  inherited GIT_LITERAL_PATHSPECS=1 included. Git spawns per call: 3 for a name ls-files did not match, 2 when it
  matched, 1 outside a work tree. `die`: the die line and `VERDICT NO-VERDICT` also go to report.txt, only from the
  main shell and only once the report has its head, so a run that dies after its head and before its verdict ends with
  exactly one VERDICT line (ic-diff's INT / TERM window after the verdict can add a second: LEDGER #88 d) and a die
  before the head leaves a 0-byte report (R17). `REPORT=""` is set in the prologue, after the fail-closed trap: an
  inherited `$REPORT` is never a report file (bytecode-budget and inlining-budget-diff assign it late). `sha8`: a
  backslash in the file name no longer corrupts the head `sha256/8` (R21, `tr -d '\\'`). Prologue: an inherited posix
  mode (POSIXLY_CORRECT, SHELLOPTS=posix) is turned off, only when it is set (R19); an unconditional `set +o posix`
  also turns bash 3.2's alias expansion off, which would kill the `node` alias refusal of allocation-diff and ic-diff.
  bytecode-budget and deopt-diff: the `--driver` import check reads the driver with awk instead of grep (R4): `//` and
  `/* */` comments are stripped, and `import`, `from` or `require` must lead the quoted `./NAME` on its line, so a
  commented-out import and a plain mention are refused; known limits (a plain string holding the text passes; only the
  first quoted occurrence per quote style is tested) are in -h. -h of bytecode-budget and deopt-diff: the "Not
  detected" paragraph states the new reach of the inode sweep; ic-diff -h: die lines also go to report.txt once it has
  its head. The R4 sibling in lib/modes.sh is not part of this entry. Tests: test/audit-g0.test.mjs added (die /
  report, sha8, posix, import-check rows and the mutants); G-T1 rows in test/tracked.test.mjs; the spawn-count pins,
  the M7 mutant, the X1d fixture and the A5 rows are re-targeted. Known limits: LEDGER #89.
- FILLERS (bb audit B4b / N1 / B4a; ibd inherits the limits read). `bytecode-budget.sh`: a failure of the
  driver-output pipeline (awk, tr or tee, not the driver) is NO-VERDICT, exit 2, naming the stage: `cannot read driver
  output in run <k> (<tee|tr|awk> exited <rc>)`; precedence as deopt-diff (awk > tr > tee > driver rc). The --version
  and the --v8-options limits reads strip NODE_COMPILE_CACHE. A failed limits read is a named die, exit 2, `cannot run
  <bin> --v8-options` (bytecode-budget and inlining-budget-diff), no longer "unexpected error". bytecode-budget no
  longer lists the 3 limits it does not use (cumulative inlined size, reserve-inline-budget scale factor, maglev
  cumulative) as ASSUMED; inlining-budget-diff keeps all nine. Tests: test/bytecode-budget-fillers.test.mjs added; the
  no-exit-trap self-test mutant is retired (the final-trap rows cover ibd's trap); the A4 parity row is re-pinned to
  the post-FILLERS ibd root.
- `inlining-budget-diff.sh` U1 (MD-54; audit F1, F2, F3, F4, F4b, F11, F12, F15, N1 tr, N2). U1 lifts MD-3 for ibd (MD-54). Refused exit 2 with a named
  die, before any measured run: a `--node` that is a builtin, directory or non-executable file, resolved once to an
  absolute path (F1, F11); a newline in `--fn` / `--tiers` / `--v8-flags` / `--out` / `--node` / `--driver` /
  `--before` / `--after` / `--repo` / a driver path (F3); a `--v8-flags` token that is not `--` plus a letter, and a
  `max*inlined*bytecode*` / `reserve*inline*budget*` flag without a numeric `=N` (F12); a `--v8-flags` flag outside the
  `--v8-options` allowlist (lib/v8flags.sh, now included; one `--v8-options` read, after the --out preflight, before
  the first write) (F2, F15); a symlinked, non-writable or non-empty raw/ dec/ bud/ ms/ stage/, an uncreatable --out
  and an unwritable report.txt (F4 preflight, 0 spawns); a `'./Watch.js'` single-quoted re-export with no Watch.js
  beside a file-mode input (F4b, lib/modes.sh grep). After the traced run: driver output glued to a V8 compile line is
  refused exit 2 (N2, not under `--concurrent`). judge() always writes the diff file, so a SAME run leaves a 0-byte `all.<tier>.diff.txt`. `NUL` reads as
  `?` in the trace and the bytecode probe (N1 tr). A `=09` limit reads base 10. A refusal in ref / file mode can
  leave staged files in stage/ and a rerun needs a fresh --out; modes.sh refusals take 2 node spawns (Q-IBD-7). Known
  limits: LEDGER #76.
- `inlining-budget-diff.sh --self-test`: 43 -> 54 checks; test/ext-audit-inl.test.mjs added (T-U1); the A4 parity row is
  re-pinned to the U1 root (the bd1f283 history row retired, Q-IBD-4 (a)); test/build.test.mjs V8FL roster now
  includes inlining-budget-diff (MD-54); test/shlib.test.mjs `IBD_PRE = 2` (ibd modes.sh refusals spawn 2).
  Follow-up (LiteSignal): its vendored bench copy needs the new root, and its test/94 CHECKS moves 43 -> 54.
- `inlining-budget-diff.sh` U2 (audit F5, F7, F8, F9, F10a, F13, F14, F16, F17, L2; Q-IBD-1 (a)). Refused exit 2 with a
  named die, before any measured run: `--fn ""`, `--v8-flags ""` and an empty `--opt=` on any of the 12 value options
  ("<opt> needs a non-empty value"; `--out=` no longer takes the next argument) (F8); an fn or a tier given twice ("fn 'f' is given twice",
  "tier 'turbo' is given twice") (F14, F17); `--before` and `--after` the same file, by hard link or symlink
  (F13); `--after` not found, now named instead of read as a `--before` git failure (L2); a report.txt in OUT that is
  a symlink, or has another hard link (F5, 0 spawns). `--runs` takes at most 2 digits and reads base 10 (`--runs 09`
  runs 9; 3 or more digits are refused) (F9). A dash-led `--before` / `--after` / `--driver` / `--repo` / `--out`
  or positional path gets a `./` prefix, and the `basename` of a dash-led driver too (F7, F16). The `-p` version
  probe runs without NODE_OPTIONS and a failed probe is a named die, `cannot run <bin> -p` (F10a). lib/common.sh
  is in all 5 roots, so all 5 are rebuilt: `stat -L`, `dirname` and `basename` take `--` on the `refuse_live` path
  (called by bb, dd and ibd; alloc and ic carry the text only), and an unreadable symlink in a chain dies "cannot
  read the symlink" (class 3, race only). lib/modes.sh is ibd only: `cp` and `dirname` take `--` on its `--before` /
  `--after` staging lines. Known limits: LEDGER #79. Tests: test/ibd-u2.test.mjs added; the A4 parity row is re-pinned.
- `inlining-budget-diff.sh` U3 (audit N1; Q-IBD-ENV). F10b landed in FILLERS. lib/v8probe.sh BYTECODE_AWK prints `?` for a function whose
  bytecode header is glued to preceding text, or whose `Bytecode length:` line has no header since the previous length
  line (an orphan), instead of a partial or misattributed number, or nothing; the number is REPORTED only, `?` takes the say-only
  branch, no VERDICT moves. bytecode-budget.sh shares the lib and is rebuilt. ibd now unsets NODE_OPTIONS,
  NODE_V8_COVERAGE, NODE_COMPILE_CACHE and NODE_REDIRECT_WARNINGS at the top of the script (Q-ENV, as the other four
  tools), so no node spawn sees one. `-h` gains a Known limits paragraph (what a refusal leaves in OUT and whether a
  rerun is accepted; a glued V8 compile line is a real case, refused outside --concurrent; the U2 refusals). The A4 parity row is re-pinned to the U3
  ibd root. Known limits: LEDGER #80, #81. Follow-up (LiteSignal): its vendored bench copy
  (LiteSignal/bench/inlining-budget-diff.sh) needs the new root, and test/94-inlining-budget-diff.test.mjs:14 holds
  CHECKS = 43 (U1 moved the self-test to 54); LEDGER #82.
- `allocation-diff.sh` G-ALLOC-CLOSE (audit A1, A4; Q-A1). The GC line grammar accepts one or more spaces before
  `(average mu` and before the `(+ ...)` group, which makes the node 22 `--trace-gc` line (v22.23.4, audit A1)
  parse; it was NO-VERDICT on every node 22 run. Single-space lines parse as before. `-h` Driver contract gains the
  scalar-replacement paragraph (A4): an allocation TurboFan removes reads young 0, ZERO, which is correct for
  optimized code; keep the objects reachable to measure it. Real node 22 proof comes from CI (none on the host).
  LEDGER #85.
- `ic-diff.sh` (audit I1; Q-I1). `-h` says that on node 22 this tool ends NO-VERDICT (the code-kind numbering table
  is V8 14.x only). Documented, no code change; LEDGER #83.
- Package scaffold: private, `node:test` only, no dependencies.
- `build.sh` + `lib/` + `src/`: shipped scripts are generated from `src/` + `lib/` fragments;
  `test/build.test.mjs` fails on drift (fresh build vs committed root script), on a stray root
  script, and when a malformed input (bad or missing marker, nested include, no final newline, a NUL byte,
  `src/build.sh`, an OUTDIR of `src/` or `lib/`, a `bash -n` failure, a later script failing) does not
  abort closed (exit 2, file named on stderr, no output changed, no temp leftovers). The drift check
  also compares the exec bits.
- `test/inlining-budget-diff.test.mjs`: `--self-test` exact count (43; 54 after U1), an unmodified-copy
  baseline, and 12 mutant rows that must each turn the self-test red.
- `bytecode-budget.sh`: V8 bytecode length of named functions on one node binary. Report mode
  (`--fn A,B`, exit 0 REPORTED) or gate mode (`--max fn=N[,fn=N]` plus a required
  `--node-version vX.Y.Z`; exit 0 WITHIN, 1 OVER, 2 NO-VERDICT). Names match exactly and every
  same-name function is gated. Fails closed (NO-VERDICT, never OVER) on a node version mismatch
  (checked before any probe), a never-compiled function, an unknown header format, a driver failure,
  and when run k differs from run 1 (null control, `--runs` 2..20). Each length is REPORTED against
  this binary's inlining limits. Refuses before any node spawn (exit 2): a repeated value option
  (`--max a=1 --max b=2`, `--fn a --fn b`; give one comma list), a newline in `--fn` / `--max` /
  `--v8-flags`, a stray comma (`--max add=6,`, `--fn ,add`, `--fn add,,mid`), a `--v8-flags`
  `max*inlined*bytecode*` flag without an `=N` of 1..9 digits, a `reserve*inline*budget*` flag without
  an `=X` of N or N.M, N and M of 1..9 digits (`=1.5` runs; `=abc`, `=.5` refused), the negated forms of those two
  budget flags
  (V8 spells them `no` + optional `-` / `_`: `--no-max-inlined-bytecode-size=5`, `--no_...`, `--nomax-...`,
  `--no-reserve-inline-budget-scale-factor=1.5`, `--noreserve-...`), `--self-test` combined with anything but
  `--fixtures DIR`, an empty separate value for any value option (`--fixtures ''`, `--out ''`), an
  empty `--opt=` value (`--fn=`, `--runs=`), `--self-test` / `--help` with `=value`, and a `--v8-flags`
  of only blanks (`' '`, a tab). The node version must match exactly (v26.8.2-pre is not v26.8.2).
  `--self-test` (54 canned checks, 57 after MD-46, 60 after G-STAGE, 61 after G-ENV, 63 after G-TRACKED, 64 after
  G-FIFO; the 9 staged ref / file rows need git: with no git on PATH they are one FAIL line and `--self-test`
  exits 1) and `--self-test --fixtures DIR` (+24 checks on node v26.8.2
  captures in `test/fixtures/bytecode-budget/node-26.8.2/`).
  DETERMINISTIC (gated in `npm test` via `test/bytecode-budget.test.mjs`, 152 tests; 161 after MD-46, 162 after
  Q-H1, 163 after G-ENV, 166 after G-FIFO): the exact self-test counts (54 and 54+24; 57 and 81 after MD-46; 60 and
  84 after G-STAGE; 61 and 85 after G-ENV; 63 and 87 after G-TRACKED; 64 and 88 after G-FIFO), 24 self-test mutant
  rows, 25 after G-FIFO (17 report/gate, 18 after G-FIFO with M-fifo-off, 3 of them on the length cap and 5 on the
  B-four refusals, + 7 diff: the 6 DIFF_MUTANTS plus the --diff / --max exclusion mutant) plus a NODE_OPTIONS-leak
  and a version-prefix mutant that must each be caught, gate rows on a fake node, 48 refusal rows with 0 node spawns
  (41 report/gate + 7 diff), the driver cwd, spawn and retention counts (8 spawns for 3 fns x 2 runs; 9 after
  MD-46), and a live pair on node v26.8.2 (`mid=211` exit 0, `mid=210` exit 1; on any other node the pair must exit
  2 with a version-mismatch NO-VERDICT). REPORTED (not gated): 20/20 runs per side of `--max add=6,mid=211,dup=19`
  / `mid=210`, one distinct output with 0x stripped (2026-11-02, Darwin arm64, node v26.8.2, script sha256 a26e9f15,
  load1 2.31 before / 2.49 after, 4 other node processes before / 8 after, none >= 10% CPU before,
  one after (another package's `node --test`)).
- `bytecode-budget.sh --diff`: the same named functions in two drivers on one node binary, their
  length multisets compared. `--diff --fn LIST DRIVER_BEFORE DRIVER_AFTER` (`--node-version`,
  `--runs`, `--node`, `--v8-flags`, `--out` as in report mode; `--max` is refused). Per fn: SAME
  (identical multiset), DIFF (the multisets differ; each length whose count differs is listed as
  `before=<n> after=<m>  <len>`) or NO-VERDICT. The compare is order-free and counts duplicates
  (6,19 equals 19,6; 6 differs from 6,6). The node version is checked once, before any probe (one
  binary for both sides; a mismatch is NO-VERDICT for every fn). Each side is judged on its own with the
  null control (run 1 vs runs 2..N) and every other report-mode guard (never-compiled, unknown format,
  driver failure); a NO-VERDICT on either side is NO-VERDICT, never DIFF. The verdict is the worst over
  fns (NO-VERDICT > DIFF > SAME): exit 0 SAME, 1 DIFF, 2 NO-VERDICT. The head names
  `before` and `after` with each driver's `sha256/8`. `--out DIR` keeps `report.txt` plus
  `raw/before/<fn>.<k>.txt` and `raw/after/<fn>.<k>.txt` (gate and report mode still write
  directly under `raw/`). Spawns: 1 `--version`, 1 `--v8-options` (2 after MD-46), then fn x runs x 2 probes
  (3 fns x 2 runs = 14; 15 after MD-46). Refuses with exit 2 and 0 spawns: `--diff` with `--max`, a count of
  DRIVERs other than two, `--diff` twice, `--diff=x`, `--self-test` with `--diff`, and two
  DRIVERs without `--diff` (unchanged). Tier: DETERMINISTIC (both drivers on the same node binary;
  any run-to-run change on either side is NO-VERDICT). Gated in `test/bytecode-budget.test.mjs`:
  9 diff rows on a fake node, each also run on the pre-diff build a26e9f15 (`git show
  b376a5a:bytecode-budget.sh`, skipped when git history is absent), where it must exit 2
  "unknown option --diff"; mutants M1-M6, a
  missing-FINAL control, a deleted `--diff`/`--max` exclusion check, and a raw-name mutant
  in each of report and diff mode, each of which must turn its row red; 7 of the 19
  self-test mutant rows cover diff; and a live pair on node v26.8.2 (a driver against itself ->
  SAME, against a copy with one function made longer -> DIFF; on any other node exit 2).
  Also gated in `test/bytecode-budget-diff-boundary.test.mjs` (36 tests: 12 rows, each with a
  "teeth" twin that must be red on the a26e9f15 base, 24 tests; 1 parity test; 2 parity mutants;
  1 header-sha mutant; M-two-loops, M-sort-text, M-runs-wide, M-ver-skip-diff, M-prefix-match
  and M-no-cap;
  2 A4 retention mutants). It covers: A1 parity of report, gate and refusal cases (10 cases
  including a gate `--out` tree) against the pre-diff build a26e9f15 (stdout, stderr, rc, spawn count,
  `--out` tree), with two parity mutants that must differ from the base; the header `sha256/8` of
  each side (own file, not the other's); the probe order `b a b a b a` for `--runs 3` (and 2 and 20);
  numeric, not text, ascending order of the count lines (9 20 100 3000); the `--runs` refusal matrix
  (1, 21, 0, -1, -0, NaN, null, undefined, 020, 1.5, 2e1 and the 2^30 .. 2^53 values up to
  9007199254740992, plus `--fn mid,mid` and an empty `--runs=`: exit 2, 0 spawns) and `--runs` 2 / 20 /
  02 running 6 / 42 / 6 spawns (7 / 43 / 7 after MD-46); the length matrix (L | L -> SAME and L | L+1 -> DIFF at L =
  0, 1, 99999999, 100000000, 999999998; 999999999 | 1000000000 -> NO-VERDICT on the after side only; a
  length of 10+ digits (1000000000, 2^30, 2^31-1, 2^32, 2^53, 2^53+1, 20 digits) on both sides ->
  NO-VERDICT unknown format, never SAME or DIFF, which M-no-cap (the 686de5bf length scan) turns
  red); the diff-mode `--node-version` check
  (a match runs 6 spawns, 7 after MD-46; a mismatch exits 2 after exactly 1 spawn, 2 after MD-46, one NO-VERDICT
  line per fn); exact function names (`read` never matches `read.set`, `readAll`, `Store.read`); driver stderr
  (plain stderr keeps the verdict; a header-shaped stderr line is NO-VERDICT, unknown format); the same
  basename for both drivers (each side runs with cwd = its own dir); `--out` into an existing
  directory (other files kept, `raw/before` and `raw/after` created; a `raw/` holding an empty
  `before/` is refused with 0 spawns); an adversarial driver (BEFORE rewrites the AFTER capture
  between runs, or deletes the AFTER driver: NO-VERDICT, never SAME or DIFF); and A4 retention
  controls (a diff run without `--out` leaves nothing in TMPDIR or the cwd; two mutants that keep
  the report in a temp file or in the cwd must leave an entry). The a26e9f15 rows (parity, parity
  mutants, teeth twins) are skipped when `git show b376a5a:bytecode-budget.sh` fails (no git
  history); the other rows still run.
  REPORTED (not gated): 20 runs per pair of the diff mode on build 686de5bf (HEAD 41720de, before
  the F1 length cap), untimed (output determinism, no quiet lock): 2026-11-02T05:49Z, Darwin arm64, node
  v26.8.2, script sha256/8 686de5bf, driver 01d34da8 against itself and against an edited copy
  32c8f433 (`mid` made longer). 4 pairs: self `add,mid,dup` -> SAME, exit 0 in 20 of 20; self `mid`
  -> SAME, exit 0 in 20 of 20; edit `mid` -> DIFF (211 -> 220), exit 1 in 20 of 20; edit
  `add,mid,dup` -> DIFF, exit 1 in 20 of 20; one distinct set of per-fn verdict lines per pair.
  load1 4.61 before / 4.21 after; 2 other node processes at >= 10% CPU before and 2 after, all from
  LiteSignal (before: two `bench/soak/main.mjs`; after: `bench/soak/calibration/calibrate.mjs` and a
  `node --test test/43-soak-model.test.mjs` child). An earlier 20/20 run on the B1 build 06cb4911
  (load1 4.16 before / 3.95 after, 2 node processes before / 0 after, none >= 10% CPU) gave the same
  verdicts. The shipped 9173830d (F1) was not rerun 20/20; its live diff pair runs once per `npm test`.
- `bytecode-budget.sh --diff`, ref and file mode, and `lib/stage.sh` (new fragment, built into the
  script): the same diff, but each side is one module file staged by the script instead of two
  DRIVER paths. Ref mode: `--diff --fn LIST --before-ref R1 --after-ref R2 --module REL --driver D
  --out DIR` (each side is `git cat-file blob <sha>:REL`: plumbing, no textconv, frozen by
  construction). File mode: `--diff --fn LIST --before FROZEN --after LIVE --driver D --out DIR`
  (each side is a `cp`, so an edit after staging cannot leak in). `--out DIR` is required and
  `DIR/stage` must be absent or empty; `DIR/stage/before` and `DIR/stage/after` each get the module
  as NAME plus a copy of `--driver`, and each driver runs there (cwd = its own stage dir; the driver
  must import `./NAME`). One module file per side: a module with relative imports of its own fails
  closed (its driver exits non-zero: NO-VERDICT). Verdicts, exit codes (0 SAME, 1 DIFF, 2
  NO-VERDICT), the null control and the spawn count are those of diff mode; `DIR` holds
  `report.txt`, `raw/` and `stage/`. The head reads `before  REF @ <sha12>  REL  sha256/8 x` (ref)
  or `before  <abs FILE>  sha256/8 x` (file), the same for `after`, then `driver  <abs>  sha256/8
  x`, where x is the staged copy's; when the two staged modules are byte-identical a NOTE line says
  the run is a null control (expect SAME). The mode line reads `diff (ref)` or `diff (file)`. Both
  modes refuse with exit 2, 0 spawns and nothing written to `--out`: the two kinds mixed or
  half-given, DRIVER paths, a missing `--out` / `--driver`, a non-empty `DIR/stage`, a newline in a
  path option, no git on PATH, any of the six `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE`,
  `GIT_OBJECT_DIRECTORY`, `GIT_COMMON_DIR`, `GIT_CEILING_DIRECTORIES` set (each can make a tracked
  `--before` read as untracked: every repo is found from its path), a driver with the module's file
  name or without `'./NAME'` or `"./NAME"`, and a ref that is not a commit, starts with `-`, or
  lacks `REL` (`REL` relative, no empty, `.` or `..` segment). File mode also refuses `--module`,
  and a `--before` that is not a frozen copy: it, or the end of its symlink chain, is git-tracked;
  it is the same device:inode as a tracked `<top>/Signal.js` or `<top>/<same name>` (`<top>` = the
  repo around the cwd, `--after`, `--before` and its link target, and `--repo`); or it is the same
  file as `--after` (a hard link or symlink anywhere). NOT detected (also in `-h`): a driver that
  reaches the live module by another path (an absolute path or a package self-reference) instead of
  `./NAME`; a hard link of `--before` to a tracked file that is not `--after`, `<top>/Signal.js` or
  `<top>/<same name>`; a git error while checking (e.g. safe.directory "dubious ownership") reads as
  untracked, so a tracked `--before` behind it is not refused (closed by G-TRACKED, b45: exit 2 NO-VERDICT, 0
  spawns, naming git's first line; a .git git does not recognise as a repository still reads as no repository).
  Tier: DETERMINISTIC (one node binary; each staged side keeps its null control). Gated in `npm test` by
  `test/bytecode-budget-stage.test.mjs` (119 tests, 123 after MD-46; they need git and skip without it): verdict
  rows on a fake node whose length is the staged module's bytes (r1 = 211, r2 = 212, hand-derived),
  refusal rows (exit 2, 0 spawns, the OUT dir is not created, except the stage-not-empty row, which
  starts from an existing OUT holding stage/junk and a 4-byte report.txt and leaves it as it was:
  report.txt still 4 bytes, no raw/), each row also run on the pre-staging build 9173830d (`git show
  6835177:bytecode-budget.sh`, skipped without git history), where it must exit 2 "unknown option"
  naming its first staged option (--before-ref or --before; --after-ref, --driver, --repo or --module
  on the 4 rows that start with one); mutants
  M7-M13, M-stage-order, M-git-env (x4), M-relimport-sibling-staged (ref + file), G2 x3, U1-U3 and
  STAGE_SAME-forced-1, each of which must turn its row red; retention (20 ref runs, each into a new
  `--out`: 0 entries left in TMPDIR and the cwd, the repo untouched, exactly 17 files per `--out`)
  with a mutant that stages under TMPDIR; and the `--self-test` count rows (54 ok, 57 after MD-46, with the 4 staged
  checks present once each, absent from the 9173830d build; self-test mutants M7 and M10; a PATH
  without git -> exit 1 with one FAIL line; the six GIT_* vars set -> still 54 ok (57 after MD-46); the 9173830d
  build stays at 45). No REPORTED (timed or measured) numbers exist for this entry.
- `bytecode-budget.sh --diff` ref / file staging, QA boundary rows. Tier: DETERMINISTIC. Gated in `npm test`
  by `test/bytecode-budget-stage-boundary.test.mjs` (63 tests, 64 after CI on Linux; they need git and skip without
  it): 24 boundary rows, each with a teeth twin on the pre-staging build 9173830d (`git show
  6835177:bytecode-budget.sh`) where it must exit 2 "unknown option" and its own check must go red; 5
  `--self-test` rows (a real git < 2.32, skipped here; an emulated git < 2.32 and its 9173830d twin; a
  SIGINT run on this build and on 9173830d); and 10 one-edit mutant tests (8 distinct exact-once edits of a
  copy of the script; each must turn its row red). Row groups: ref names (odd bytes, a rev expression, an
  annotated tag, a tag that is also a branch), a leading-dash `--before` / `--after` / `--out` (`--before` / `--after`
  now run as ./<name>, G-STAGE b44), driver and module file names that contain or start with the module name, `--out`
  with spaces (exactly 17 files), an existing but empty `OUT/stage` (allowed) versus one holding a file (refused), and
  a `--self-test` run with a git older than 2.32. A real git < 2.32 row is skipped on git 2.54.0. KNOWN GAPS, pinned
  as
  current
  behaviour (not features; each is a later code fix): a git-tracked symlink as `--module` stages the link and ends
  NO-VERDICT (driver exits non-zero) after 6 spawns (7 after MD-46) (closed by G-STAGE, b44: exit 2, 0 spawns); `git
  replace` of the module's blob changes the staged bytes (the script does not pass `--no-replace-objects`);
  `OUT/stage` as a regular file is refused with the reason "--out: <OUT>/stage is not empty (give a new or empty
  DIR)"; an emulated
  git < 2.32 with `tag.gpgSign=true` makes `--self-test` exit 1
  (its tag helper lacks `-c tag.gpgSign=false`); SIGINT during `--self-test` leaves its temp dir (no INT /
  TERM trap; pre-existing, not new in group 2b). `npm test`: 401 tests, 400 pass, 1 skip, 0 fail (node
  v26.8.2, bash 3.2.57, git 2.54.0).
  REPORTED (not gated, untimed, a maintainer-side evidence script, not shipped): ref mode with real node
  v26.8.2 on the bundled driver split into a driver and a module: commits that differ only outside the
  probed add / mid -> SAME in 20 of 20 runs; a longer `mid` (211 -> 223) -> DIFF in 20 of 20 runs
  (2026-11-02T14:54Z, Darwin arm64, script sha256/8 99790884, load1 1.85 before / 1.61 after, quiet-lock
  QUIET, no other node process; about 19 s).
- `deopt-diff.sh`: the deoptimizations of named functions, DRIVER_BEFORE vs DRIVER_AFTER, on one
  node binary: per fn, the multiset of its deopt records (code tier, kind, reason) compared across
  the two drivers. Usage: `deopt-diff.sh [opts] --fn LIST DRIVER_BEFORE DRIVER_AFTER`. Flags: `--fn`
  (required, comma list of short V8 names, `add` or `get value`, never `Store.add`, no repeat, no
  stray comma; matching is exact on the name between `<JSFunction ` and ` (sfi = `), `--runs N`
  (2..20, default 3; run 1 vs runs 2..N is the null control), `--node BIN` (default `$NODE`, else
  `node`), `--v8-flags STR` (flags only, split on spaces; refused, `_` read as `-`: any
  `*trace-deopt*`, `*trace-opt*` or `*concurrent-recompilation*` flag, which the script sets, and
  any `*trace-file-names*` flag, which changes the text the records are read from), `--out DIR`
  (keeps `report.txt` and `raw/{before,after}/run.<k>.txt`, addresses and NUL kept; `DIR/raw` must
  be absent or an empty, readable and writable directory and `DIR/report.txt` must not be a symlink;
  without `--out` nothing is written to disk), `--self-test`, `-h` (exit 2).
  Each driver runs as `node [v8 flags] --trace-deopt-verbose --trace-opt
  --no-concurrent-recompilation DRIVER` with cwd = its directory, NODE_OPTIONS stripped
  (b45 G-ENV: all four), stderr merged, through `tee | tr | awk`; one run per side per k serves every fn, sides
  alternate.
  Records, from trace lines that start with `[` only: `E <fn>@<tier>[-OSR]` (a `[completed
  compiling` line), `D <fn>@<tier><TAB><kind> (<reason>)` (a `[bailout` line; reason cut at the
  first `): begin. deoptimizing `), `X <why>` (a line naming fn that cannot be read, or trace text
  glued after other output; a NUL byte counts as output). Never part of a record: addresses, sfi,
  opt id, bytecode offset, deopt exit, deltas, pc, timings, paths. Verdict per fn on the run-1 D
  multisets (never `sort -u`), worst over fns (NO-VERDICT > DIFF > SAME): exit 0 SAME, 1 DIFF (with
  `before=<n> after=<m>` per differing record), 2 NO-VERDICT. NO-VERDICT, per side: `cannot read
  driver output in run <k> (<tee|tr|awk> exited <rc>)` (first failure in the order awk > tr > tee >
  driver exit), `driver exited <rc> in run <k>`, an X record (unparseable line, or a NUL / glued
  `[bailout` that BSD awk would have cut), a null-control difference in E or D records, and no E and
  no D record in run 1. Every refused argument exits 2 before any spawn and before anything is
  written; spawns are one `node --version` plus 2 x runs (after MD-46 also one `node --v8-options`). Maintainer
  decisions: the bytecode offset is not in the key; the null control covers E and D; a deopt counts only for the
  JSFunction on the bailout line (an inlinee's deopt counts for its caller); a dependency invalidation of code not
  on the stack (no bailout line) and a driver that itself prints `[bailout` / `[completed compiling `
  at line start (read as V8 trace output) are Not detected; `--runs` default 3. Tier: `--self-test`
  is DETERMINISTIC (canned trace text and a fake node that counts spawns); a verdict on a user
  driver is STATISTICAL (deopts follow tier-up timing; run it under the host quiet lock). Gated in
  `npm test` by `test/deopt-diff.test.mjs` (137 tests; 141 after MD-46, 145 after CI on Linux, 146 after the b38 cap
  row, 150 after b39 NUL-LEAK, 152 after b40 TIMEOUT-ATTRIB):
  the exact self-test count (89; 92 after MD-46), an unmodified copy outside the repo,
  36 mutants of the script, each of which must turn its own self-test row red (and each with a revert row: the kill
  assertion fails on the unmutated run), 5 more (OUT_MUTANTS M36, M37, M40, M42, M44, the B-four refusals: each
  kills exactly one of checks 85-89, plus a revert row), a 16-row tier mutant table (G1-G6, V1-V3, TW1-TW7: each
  must turn its designed T row(s) red, each with a revert row), 2 controls that must survive (an awk crash the old
  records helper swallowed), `-h`, and 3 end-to-end rows on a fake node with their revert rows (a glued `[completed
  compiling` line, `abc<CR>[bailout`, a CRLF bailout line: each NO-VERDICT with its own reason).
  `test/deopt-diff-boundary.test.mjs` (111 tests) adds outside rows, each with a mutant row that must turn
  it red: retention over 3 cycles of SAME / DIFF / NO-VERDICT without `--out` (cwd, TMPDIR and a
  logging mktemp shim stay empty; 7 spawns each, 8 after MD-46), the self-test leaving 0 dirs (also when killed by
  SIGTERM mid-run), `--runs` 2 / 20 / 08 / 09 (5 / 41 / 17 / 19 spawns, 6 / 42 / 18 / 20 after MD-46, before / after
  alternating, exact argv), 26 refused `--runs` values,
  11 further refusals and 7 `--out` refusals (exit 2, 0 spawns, OUT unchanged), and A4 parity of
  inlining-budget-diff.sh 740da13b. REPORTED (not gated; one
  PRELIMINARY run under the quiet lock, 2026-11-02 20:43 EET, Darwin arm64, node v26.8.2,
  deopt-diff.sh 221ff2ec, load1 3.63 before / 3.50 after vs baseline 2.21, no other node >= 10% CPU,
  5 invocations per pair with the default `--runs 3`, `--v8-flags --allow-natives-syntax --fn add`
  and an `--out` dir, on the maintainer-side probe drivers): deopt | mono DIFF 5/5
  (`before=1 after=0  [add@TURBOFAN_JS] deopt-eager (not a Smi)`), mono | mono SAME 5/5,
  deopt | deopt SAME 5/5.
- `deopt-diff.sh` ref and file mode (Phase 3 group 2): the same verdict, but each side is ONE module
  file staged by the script beside a copy of ONE driver, instead of two DRIVER paths, with the
  option names of `bytecode-budget.sh --diff` and the same `lib/stage.sh`. Ref mode: `--fn LIST
  --out DIR --driver FILE --before-ref REF --after-ref REF --module REL [--repo DIR]` (each side is
  `git cat-file blob <sha>:REL`: plumbing, no textconv, frozen by construction). File mode: `--fn
  LIST --out DIR --driver FILE --before FROZEN --after FILE` (each side is a `cp`, so an edit of the
  live file after staging cannot leak in; the before file must be a frozen copy, not git-tracked and
  not the same file as `--after`). `--out DIR` is required and `DIR/stage` must be absent or an
  empty directory (a regular file, a symlink to a file or a dangling symlink at `DIR/stage` is
  refused: `--out: DIR/stage exists and is not a directory`, exit 2, 0 spawns, nothing written);
  after the `node --version` spawn (and, after MD-46, the `--v8-options` read), `DIR/stage/before` and
  `DIR/stage/after` each get the module as NAME plus a copy of the driver, and each side runs from there (the driver
  must import `./NAME`; a module with relative imports of its own fails closed: NO-VERDICT). Nothing is
  written before `node --version` succeeds. The head gains a `driver  <abs>  sha256/8 x` line (x =
  the staged copy's) and the mode line reads `diff (ref)` or `diff (file)`. When the two staged
  modules are byte-identical a NOTE line says the run is a null control (expect SAME), and a DIFF
  then becomes NO-VERDICT (exit 2, "the DIFF is run-to-run noise"; SAME and NO-VERDICT stay as they
  are; maintainer decision MD-16). New refusals, each exit 2 with 0 spawns and nothing written:
  `--driver / --module / --repo go only with --before-ref/--after-ref or --before/--after` (MD-17
  covers the `DIR/stage` one above), a mixed or half-given pair, and the further stage / git checks
  of `bytecode-budget.sh --diff`. Group 2 leaves driver-mode output unchanged (group 3 below adds only
  `tier    ` lines): 43 golden-vector files (10 cases, 7 runs and 3 refusals: exit code, stdout, stderr
  and spawn log each = 40 files, plus the `--out` report and file list and `leftovers.count`) of the
  pre-group build 221ff2ec equal those of the group 2 build. `-h` documents both modes and the known
  gaps as Not detected (a tracked symlink `--module` stages the link text, `refs/replace` swaps the staged blob, a
  leading-dash path value exits 2 only through the EXIT trap, an unreadable `DIR/stage` or one that is a symlink to an
  empty directory; all but `refs/replace` closed by G-STAGE, b44). Tier: a verdict on a user driver is STATISTICAL, as
  in driver mode (run it under the host quiet lock); the staging, the refusals and the byte-identical NO-VERDICT are
  DETERMINISTIC.
  `--self-test` gains 18 ref / file rows on a temp git repo with a fake node (S1-S4: ref r1 | r2
  DIFF, r1 | r1 SAME with the NOTE, file mode frozen | live with the live file rewritten mid-run,
  byte-identical DIFF -> NO-VERDICT; R1-R14: refusals, each with its own die line), 53 -> 71 checks (21 rows, R1-R17,
  95 checks after G-STAGE, b44); with no git on PATH, or a failed repo set-up, the 18 rows are ONE FAIL line. Its git
  calls are isolated (no editor, global or system config, hooks or signing; the six `GIT_*` variables unset).
  Gated in `npm test` by `test/deopt-diff.test.mjs` (the pin now 89; 92 after MD-46; 95 after G-STAGE, b44) and
  `test/deopt-diff-stage.test.mjs` (65 tests: 22 verdict / refusal rows, each with a twin that must
  exit 2 `unknown option` and go red on the pre-group build; 11 exact-once mutants; 2 retention
  rows, 20 staged runs = 140 spawns (160 after MD-46) and 11 files per OUT; 8 self-test rows: env, no git, two
  control mutants, the pre-group count) and `test/deopt-diff-stage-boundary.test.mjs` (95 tests: 40
  boundary rows of the ref / file modes -- 35 new behaviour, 2 pre-existing --runs refusals, 3
  KNOWN GAP pins -- each with a twin on the pre-group build; 1 parity row + twin; retention over 3
  cycles of SAME / DIFF / NO-VERDICT / refusal and a SIGTERM mid-run, each row + twin + mutant; 7
  row mutants, 9 mutant tests from 7 distinct edits).
- `deopt-diff.sh` tier section (Phase 3 group 3): every report that reaches VERDICT now prints a
  REPORTED section after the fn lines and before `VERDICT`, read from run 1 of each side. It opens
  with `tier    REPORTED: run 1 of each side, never part of the verdict`; then, per `--fn` in order,
  the before lines and then the after lines: the compile counts per unit (MAGLEV, MAGLEV-OSR,
  TURBOFAN_JS, TURBOFAN_JS-OSR, other units after them), `cycles <c>: <seq>` (run 1's E / D records
  in order, cut after 16; c = D records with a later E), one `deopt <i>/<d>` line per D record with
  its bytecode offset and `;;; deoptimize at` source position (base file name, inlined chain; `no
  source position` or `source position unreadable` when there is none or it does not parse; a single
  `deopts unreadable (<a> bailout line(s), <d> D record(s))` line instead when the line-start
  `[bailout` lines naming fn, those whose offset reads and the D records are not one count), and
  `ops until TURBOFAN_JS: after op <a>, before op <b>`. The record awk is unchanged; the keep filter
  also keeps `;;; deoptimize at` and `@@LITE-MARK` lines (the kept text of a run is held in memory,
  so dense markers grow it). Fail closed (MD-20): when the section awk (`TIER_AWK`) exits non-zero,
  prints nothing, or prints a line not starting `tier    `, that fn / side prints exactly one
  `unreadable (awk exited <rc>)` line (rc 0 for a clean exit) and the verdict stands; a side whose
  run 1 did not exit 0 prints `not reported (run 1: <rc>)`. Marker protocol: the driver writes
  `@@LITE-MARK op <n>` at line start (n = ops done so far, strictly increasing), recommended with
  `fs.writeSync(1, ...)`; a malformed op line, a non-increasing n, or a marker after column 1 reads
  `markers unreadable (<why>)`. Limits (listed under Not detected in `-h`): an asynchronous marker
  writer (`console.log`, `process.stdout.write`) is not proven to keep its order against the trace
  under a full pipe, and ops are only as fine as the marker spacing. Tier: REPORTED, gates nothing;
  it never moves the exit code or a verdict line, and every non-`tier` line stays byte-identical.
  `--self-test` gains 13 tier rows (T1-T13), 71 -> 84 checks (89 after the B-four refusals; 92 after MD-46), gated
  by a 16-row tier mutant table in `test/deopt-diff.test.mjs`.

- `deopt-diff.sh --self-test --fixtures DIR` (Phase 3 group 4): 17 more rows, F1-F17 ("ok fixture ..."), read
  from the real node v26.8.2 traces in DIR (`test/fixtures/deopt-diff/node-26.8.2`; each `<driver>.txt`
  through the record awk and the tier section, `deopt.txt` and `mono.txt` end to end through the fake node;
  0 real-node spawns), so a clean run is 89 -> 106 checks (92 -> 109 after MD-46); plain `--self-test` stays 89 (92
  after MD-46). A missing or unreadable `<driver>.txt` is one more "FAIL fixture <driver>.txt: missing or not a
  readable file" line (exit 1) and the rows reading it get empty text. New refusals, each exit 2 before any spawn:
  "--self-test takes only --fixtures DIR", "--fixtures goes with --self-test", "--fixtures: a newline is not
  allowed", "--fixtures: not a readable directory: DIR". The hot body is unchanged. Tier: the `--fixtures`
  self-test and the natives pair below are DETERMINISTIC. Gated in `test/deopt-diff.test.mjs` (+12 tests: the
  C + 17 row, an unmodified-copy baseline, a FIX copy without `deopt.txt`, an `if false` mutant on the fixture
  block and the G1 M1 / M3 and S1 mutants run with `--fixtures`, each failing its designed fixture rows, with
  revert rows) and `test/deopt-diff-boundary.test.mjs` (+27: 9 rows over the four refusals, each with a teeth
  mutant and a revert row, 0 spawns).
- `test/deopt-diff-live.test.mjs` (5 tests): `deopt-diff.sh` driver mode on REAL node (the S-8 natives pair),
  7 node spawns each (8 after MD-46), no `--out`. L1: `--fn add --v8-flags --allow-natives-syntax deopt.mjs
  mono.mjs` exits 1 with `VERDICT DIFF` and `before=1 after=0  [add@TURBOFAN_JS] deopt-eager (not a Smi)`; L2:
  `deopt.mjs` against a byte-identical copy exits 0 with SAME. Exit codes are asserted on every node, the exact
  lines on node v26.8.2 only (MD-21 (a)). Mutants Z1 (the D print removed: L1 exits 0) and Z2 (the D record is
  the whole trace line: L1 and L2 exit 2) must go red. Tier: DETERMINISTIC.
- `test/fixtures/deopt-diff/node-26.8.2/`: real node v26.8.2 traces (S-9), captured verbatim with
  `--allow-natives-syntax --trace-deopt-verbose --trace-opt --no-concurrent-recompilation` (NODE_OPTIONS
  stripped, Darwin arm64, 2026-11-03), one `.txt` per driver: `deopt.mjs` / `mono.mjs` (`add` forced to
  TURBOFAN_JS, then `add('x', 'y')` deopts it or `add(7, 8)` does not; `@@LITE-MARK op 2/3/4` markers through
  `fs.writeSync(1, ...)`) and the six p3-probe shapes copied verbatim: lazy deopt (`lazyFn`), dependency
  invalidation off the stack (`offFn`, no bailout), inlined callee (`outer` deopts, `inner` has no compile), OSR
  (`loopFn` MAGLEV OSR), getter (`get value`, out of bounds), and 100 ops with markers every 10 (`f-marks`).
  The fixture README lists the capture commands and a grep census per file. Each trace, masked (0x addresses,
  `took ... ms`), was byte-identical over 3 further captures in the same dir.

- `ic-diff.sh` (Phase 5 group 1, driver mode only): the inline-cache states of named functions,
  DRIVER_BEFORE vs DRIVER_AFTER, on one node binary. Usage: `ic-diff.sh [opts] --fn LIST DRIVER_BEFORE
  DRIVER_AFTER`. Flags: `--fn` (required; a short V8 name, at most one space part, e.g. `get`, `get
  value`), `--runs` 2..20 (default 3), `--node`, `--v8-flags`, `--out DIR`, `--self-test`, `-h`. Per fn,
  one record per IC site (kind, key, final state) from `--log-ic`, taken from the last IC line at that
  site; the key is `[]` at the keyed kinds (a per-run Symbol hash never reaches the verdict). The
  verdict compares the run-1 multisets of `fn kind key final[ mod]` (line:col is a label, never
  compared): exit 0 SAME, 1 DIFF (one `before=<a> after=<b>` line per differing entry), 2 NO-VERDICT.
  Null control: runs 2..N of each side must give run 1's records. Fails closed (NO-VERDICT, never SAME
  or DIFF) on an unresolved pc, a pc in Maglev / Turbofan code, a code-move from an unknown start, a log
  line that does not parse (wrong field count, bad hex or decimal, an IC state outside `X01P^NDG`, an
  unknown IC kind or event, a code kind outside the allowlist), a driver exit != 0, a missing log, a
  log-file count != 1 (expected from a Worker or a forked child; only the 2-file count is gated), a
  v8-version line count != 1, a NUL byte, no final newline, and when fn has no IC site or only X sites
  in run 1 (hint `--v8-flags=--no-lazy-feedback-allocation`). Every spawn runs under `env -u
  NODE_OPTIONS -u NODE_COMPILE_CACHE` (b43 G-ENV: all four, unset once at script start): one `--version`, one
  `--v8-options`, then 2 x runs trace runs
  (runs 3: 8 spawns; 9 after MD-46, which adds the allowlist `--v8-options` read first); a failing probe exits 2
  before anything is written. Refuses before any spawn or disk write (exit 2): a repeated or empty value option, a
  newline in `--fn` / `--v8-flags` / `--out` / `--node`, a stray comma in `--fn`, a repeated fn, an unknown option
  (a did-you-mean hint when it shares a prefix with a known option), a `--v8-flags` flag matching `*log*`, `*prof*`,
  `*concurrent-recompilation*`, `*interpreted-frames-native-stack*` or `*snapshot*`, a node binary that
  does not exist, and a non-empty `DIR/raw`. An IC pc, code-creation start or code-move from / to wider
  than `0x` + 13 hex digits is an X line (awk sums those in a double, exact to 2^53); a driver file name
  starting with `-` runs as `./<name>`; without `--out` the logs go to one private `mktemp -d` dir
  removed on every exit (INT / TERM: exit 2 `interrupted`), with `--out` no mktemp and exactly 4 x runs
  + 1 files. The header carries `v8-opts sha256/8 <x>` (the hash of the `--v8-options` byte stream),
  REPORTED, never part of the verdict. Tier: on a user driver the verdict is STATISTICAL (IC states
  follow warm-up, GC and tier-up timing; run it under the host quiet lock) and gated nowhere;
  `--self-test` is DETERMINISTIC. `--self-test` (72 checks, 75 after MD-46; no real node): canned node v26.8.2
  `--log-ic` text through the record awk, judge and diff_fn (records, every X reason, the
  basename-collision and keyed-Symbol rows), then the script end to end on a fake node that counts
  spawns and mktemp calls (spawn budget, exact probe argvs, env stripped on every spawn, 13 files under
  `--out`, no entry left after SAME / DIFF / NO-VERDICT cycles and a SIGTERM, 10 refusals with 0
  spawns). `-h` documents every option, X and NO-VERDICT reason, the report lines and the Tier, and
  lists what is not detected: two sites of fn that swap states, fn inlined into optimized code, eval /
  vm / `data:` scripts, computed method names, a detached child that outlives the driver. Known gap (in
  `-h`): after a run with != 1 isolate file, those files stay in the run dir and later runs of that side
  count them too (still NO-VERDICT). Not yet in this group: ref / file modes, per-kind IC totals and
  `--deterministic`, the map section (G3), the natives control pair and node fixtures (G4).
- `test/ic-diff.test.mjs` (171 tests; 177 after MD-46, 181 after b39 ICN): `--self-test` exact count (72; 75 after
  MD-46), an unmodified-copy baseline, a row table that names each printed check, 80 self-test mutant rows (each
  an exact-once edit of a temp copy that must turn the self-test red on its designed rows, each with a revert
  check on the unmutated copy; the one mutant that survives on bash 3.2, an INT / TERM landing while mktemp runs,
  is host-semantics and not in the table), the exit wiring (a flipped expectation gives exit 1 and one FAIL), the
  `-h` text with its revert checks, and 7 rows on the file's own fake node, each with revert checks (spawn and
  mktemp counts, 13 files under `--out`, retention, a `-x.js` driver, the verdict fold over fns, `mod` in the
  verdict key, `--node <relative>` + a failed allowlist read). DETERMINISTIC; no real V8 run.
- `allocation-diff.sh` (Phase 4 group 1): young-generation GC EVENT COUNTS inside a marked window of a
  driver, never bytes, on one node binary. `allocation-diff.sh [opts] DRIVER_BEFORE DRIVER_AFTER` (diff
  mode: exit 0 SAME, 1 DIFF) or `allocation-diff.sh [opts] --zero DRIVER` (gate mode: exit 0 ZERO, 1
  NONZERO); exit 2 NO-VERDICT. Options: `--zero`, `--runs` 2..20 (default 5), `--node`, `--v8-flags`,
  `--out DIR`, `--self-test`, `-h` / `--help` (exit 2). ZERO means less than one semi-space (1 MB) of
  young allocation in the window, not zero bytes. Each run is `node [v8 flags] --trace-gc
  --min-semi-space-size=1 --max-semi-space-size=1 --no-concurrent-recompilation
  --no-allocation-site-pretenuring --require <tmp>/gcn.cjs
  ./<driver>` with cwd = the driver's directory and NODE_OPTIONS stripped (b43 G-ENV: all four);
  the driver marks the window
  with the whole lines `@@LITE-MARK start` and `@@LITE-MARK end`. The tool's own guard preload counts
  the run's GCs and the count must equal the trace's GC-line count. Fails closed (NO-VERDICT) on an
  unparseable trace, a missing guard count, an old-generation GC in the window, a driver failure and a
  failed null control (runs 2..N must give run 1's multiset). The `-h` text holds the driver contract,
  every record and NO-VERDICT reason, and the Not detected list. Tier: the script logic is
  DETERMINISTIC (`--self-test`, 76 checks, 78 after MD-46, 79 after b43, 83 after G3, no real node); a verdict
  on a user driver is STATISTICAL, REPORTED only (no statistical host in this repo).
- `test/allocation-diff.test.mjs`: `--self-test` exact count (76; 78 after MD-46; 79 after b43; 83 after G3) on the
  in-repo script and a copy outside the repo, one row per printed check, self-test mutant rows (each an exact-once edit of a temp
  copy that must turn the self-test red at its designed rows, with a revert check on the unmutated
  copy), the exit wiring, `-h` / `--help` exit 2, and refusal rows on the file's own fake node and
  mktemp shim. 200 tests (206 after MD-46, 208 after CI on Linux, 239 at G3 on darwin / node v26.8.2).
  DETERMINISTIC; real node since G-ALLOC-CLOSE (2 Q-A1 live rows), 8 more live rows since G3.
- `deopt-diff.sh` / `bytecode-budget.sh` / `ic-diff.sh` / `allocation-diff.sh`: `--v8-flags` is a runtime allowlist
  (`lib/v8flags.sh`, MD-46 G1-G5, MD-50..58; one shared entry, per-tool deltas below). Right after its `--version`
  probe each tool makes one `node --v8-options` read (even with no `--v8-flags`), then every token must be a V8
  tuning flag that this node lists. Accepted: a bool as `--flag` / `--no-flag`, a numeric flag as `--flag=N` (N
  non-empty). Refused (exit 2, `VERDICT NO-VERDICT`, 0 runs): node options (`--experimental-require-module`,
  `--openssl-config`), `--snapshot-blob` / `--build-snapshot`, string-valued V8 flags, the log / trace / print /
  prof / perf / dump / snapshot / file families, the tool's own flags, a bool with `=value`, a numeric flag without
  `=value`, and `--no-` on a non-bool. A failing or empty `--v8-options` read also refuses (fail closed). Every
  refusal that spawned nothing before still spawns nothing (MD-55). `deopt-diff`: the read is before the `--out`
  mkdir; 2 + 2R spawns (8 at R=3); self-test 92 checks (+17 with `--fixtures`). `bytecode-budget`: the read sits
  after `raw/` and the empty `report.txt` but before `raw/before`, `raw/after` and `stage/` (MD-57, amended by Q-BB3,
  b45), so a refusal leaves `OUT/raw` empty and `report.txt` 0 bytes; +1 spawn
  overall; self-test 57 (81 with `--fixtures`). `ic-diff`: 3 + 2R spawns (9 at R=3); a refusal comes before any disk
  write or trace run; self-test 75. `allocation-diff`: a refusal is before the trap / mktemp; 8 spawns at `--runs 3`
  (5 with `--zero`); self-test 78. Hot bodies are byte-identical. DETERMINISTIC (`test/v8flags.test.mjs`, every
  tool's test file, `test/ext-audit*.test.mjs`, `test/build.test.mjs` include roster); the `-h` of each tool carries
  the shared text.
- Known limit of the allowlist (maintainer ruling, burst 37, "Record as known"): a numeric value is checked for its
  FORM only (MD-58: non-empty after `=`). `--max-inlined-bytecode-size=NaN` (or `=/etc/passwd`, `=*`, `=2^53+1`)
  passes the allowlist; real node then exits 9 on every run and the tool fails closed later as NO-VERDICT.
- `.github/workflows/ci.yml` + `nightly.yml` (commit b692aa0): GitHub Actions push CI (node 22 / 24 / 26 x
  ubuntu-latest / macos-latest, plus node 26.8.2 on both = 8 legs; fail-fast off, full clone) running `npm test`,
  every tool's `--self-test`, and `--self-test --fixtures` for bytecode-budget and deopt-diff; nightly (daily cron +
  manual) on node latest + 22 x both OSes. Deterministic gates only. The history-pinned test rows were re-pinned to
  reachable commits and, under `CI=true`, now fail instead of skipping. Neither workflow had run on GitHub when it
  was committed.
- CI on Linux (burst 37): CI runs 41975539068 and 41987982156 failed the same 6 test rows on every ubuntu-latest
  leg; the tools are correct on Linux, the rows assumed BSD userland; ubuntu-latest ships uutils coreutils and a
  NUL-clean awk. `bytecode-budget-stage-boundary` rows 4 accept the uutils `dirname` / `basename` / `stat` option
  error; `deopt-diff-boundary` A5 probes whether `mktemp` honours `TMPDIR`; the NUL-defense mutants (deopt-diff
  T1-tr-replaced-by-cat, Rf-tr-after-awk; allocation-diff M10) probe the host awk and, when it is NUL-clean, run
  under `test/nul-awk.mjs`, a PATH shim awk that cuts each record at its first NUL as BSD awk does (maintainer
  ruling Q-CI-5), with new rows pinning the probe and the shim. Workflow `timeout-minutes` 60 -> 120 and the
  provenance step prints the awk version, a NUL probe and the tr / mktemp flavour. Linux was emulated on macOS (PATH
  shims); not yet confirmed on a real Linux runner when written. npm test (macOS, untimed): 1572 tests, 1570 pass, 0
  fail, 2 skip.
- Q-H1 (burst 37): the shared `--v8-flags` `-h` sentence of the four tools (and `lib/v8flags.sh`'s header text) now
  reads "Refused, exit 2 at the latest after one --v8-options read": in deopt-diff, bytecode-budget and
  allocation-diff a node option is refused after the --version probe and that read (2 spawns); ic-diff refuses
  `--cpu-prof` and `--snapshot-blob` by its own checks at 0 spawns, its other node options after 2.
- CI-TIMEOUT (burst 38, test side only; confirmed by CI run 42130164758 on aecb40f, all 8 legs green): on CI run
  42056284029 (218bb48) the `deopt-diff.test.mjs` NUL-shim control run was killed at its 180 s cap on the macOS node
  22 and node 26.8.2 legs, and the plain self-test row used about 90% of its 120 s cap. Per-run caps in
  `test/deopt-diff.test.mjs`: plain self-test 360 s, the NUL-shim control run 900 s, mutant runs stay 180 s (b39
  CI-FIX: 540 s, the 5 --fixtures runs 780 s); a run its cap kills now fails as "timed
  out after <cap> ms" (one gate row: a 5 s fake self-test at a 300 ms cap must time out, at 60000 ms it must exit 0,
  which is the +1 test) and the NUL control row logs its elapsed ms. Per-spawn caps raised where one spawn used 50%
  or more of its cap on that run: `deopt-diff-boundary` fxRow and selfTestRun 240 s, `ext-audit-alloc` B2 480 s,
  `v8flags` run() 420 s. The rule was a new cap of at least 3x the longest CI row, rounded up to a multiple of 60 s,
  at most 900 s. `package.json` "test" now runs `node --test --test-timeout=1800000` (maintainer ruling Q-TT1,
  2026-11-05: 30 min per test; b39 Q-TT2: `--test-timeout=3600000`, 60 min, which node 22 applies per test file), so
  a hung async test fails by name instead of using up the 120-minute CI job (at 60 min only in a file that starts
  early enough, see CI-FIX). No script, lib or hot path changed.
- SIGINT-FLAKE (burst 38, test side only): `bytecode-budget-stage-boundary` row 9 (`--self-test` SIGINT after its
  first ok line -> killed by SIGINT, its temp dir left behind) failed once on CI (b692aa0, node 22) with code=0
  because the signal could land after the self-test had finished. The row now puts an awk PATH shim first and sends
  SIGINT to the process group only once the self-test is provably blocked after its first ok line (the shim catches
  the self-test's awk call on its `names` file, which is written after that line, then writes `ready` and sleeps);
  no `ready` within the bound means SIGKILL and a failed row, never a SIGINT. All assertions kept; the 9173830d base
  row uses the same shim. The file stays at 64 tests. Linux not yet verified (no local bash 5 / uutils); the next CI
  push is the check.
- EA-NITS (burst 38, test side only): the `ext-audit.test.mjs` ic and bb `--v8-flags` allowlist refusal rows also
  pin `VERDICT NO-VERDICT` exactly once and 0 stdout bytes; a dead ic `acceptedRow` helper was removed. The file
  stays at 224 tests.
- NUL-LEAK (burst 39, test side only): the NUL awk shim dir of the dd / ad test files (`dd-nul-*` in
  `test/deopt-diff.test.mjs`, `ad-nul-*` in `test/allocation-diff.test.mjs`) was removed on 'exit' only, which
  never fires on a default-action signal, so a SIGINT / SIGTERM-killed test process leaked it. Both files now take
  it from the new `nulTmpDir(prefix)` in `test/nul-awk.mjs`, which also removes it on SIGINT / SIGTERM (its own
  listeners come off first, then the dir is removed, then the same signal is re-raised, so the process still dies by
  that signal). Four new rows in `test/deopt-diff.test.mjs` pin it (146 -> 150 tests). Not covered: SIGKILL is never
  cleaned, and the handler runs only when the process next yields to the event loop (after every spawnSync in the
  current synchronous turn; under `node --test` the runner may exit first and the file runs on until then). Another
  SIGINT listener in the same process would see the signal twice; none exists today.
- V8-TIMEOUT (burst 39, test side only; confirmed by CI run 42130164758 on aecb40f, all 8 legs green):
  `test/v8flags.test.mjs` `run()` results now go through one check, so A5 M5 no longer passes on a driver that hung
  until its spawnSync timeout (status null): a timeout fails as "<what> timed out after <cap> ms (killed by SIGTERM)",
  any other spawn error as "<what> spawn error <code>" (except an EPIPE with a numeric exit status, b40 CI-EPIPE), and
  a per-call cap must be a positive integer. The live `node --v8-options` spawn uses it too (cap 120000 ms). A4's 40
  sequential spawns now carry a 60000 ms cap each (worst case 40 min per row, was 280 min, over the 120-minute job
  cap). The cap is sized from the 2 logged macOS legs of CI run 42056284029 only (the whole A4 row took at most 7.7 s
  there, jobs 127345428176 and 127345428628); the other 6 legs' logs were not kept. One new row "run() cap" (50 -> 51
  tests; 52 after b40 V8N).
- STAGE-NITS (burst 39, test side only): `deopt-diff-stage.test.mjs` F_LIVE now asserts the fake node's `./calls` is
  `6` (2R at the default RUNS=3; the probes exit before the counter), which kills the arm-after-counter fake-node
  mutants the old row let pass. The fake-node header comments of `deopt-diff-boundary`, `deopt-diff-stage` and
  `deopt-diff-stage-boundary` now describe the `--v8-options` arm as coded; `bytecode-budget-stage-boundary` row 9
  names in its failure message whether the 60 s wait ran out or the self-test exited before the SIGINT
  (reworded in burst 40, STN);
  `bytecode-budget-diff-boundary` has a comment on the A1 parity term. Test titles and counts are unchanged in all
  five files.
- EA3-NITS (burst 39, comments only): the `ext-audit.test.mjs` MD-51 comment now says the MOD / EVAL refusal rows
  run for every tool in TOOLS (it said "v8fl tools"), and the `ext-audit-alloc.test.mjs` b27 FROZEN EXPECTATION
  comment names its controls as they were then (MOD-ok / EVAL-ok, flipped to MOD-node / EVAL-node at G5). No code
  line changed; `ext-audit.test.mjs` stays at 224 tests.
- CI-FIX (burst 39, test side only; confirmed by CI run 42130164758 on aecb40f, all 8 legs green): CI run 42087141421
  (9b18f5d) was red on 3 of 8 legs. (a) macOS node 22: node 22 applies `--test-timeout` per test FILE, and
  `allocation-diff.test.mjs` took 28.7-36.8 min on the 7 CI legs that finished the file (the macOS node 22 leg was
  killed at 30.0 min), so the 30-minute Q-TT1 bound killed it; maintainer ruling Q-TT2 (2026-11-05): `package.json`
  "test" runs `--test-timeout=3600000` (60 min). The bound is honest only in part: a hung file fails by name only if
  it starts early enough for its 60 min to end inside the 120-minute job (the macOS `npm test` takes about an hour).
  (b) ubuntu node 24 / 26: the `deopt-diff.test.mjs` --fixtures mutant rows failed with "timed out after 180000 ms"
  after their runs had already finished, because two spawnSync rows blocked the event loop past the async timer. Caps
  now: the 5 --fixtures runs 780 s, the mutant runs 540 s (3x the CI-modelled worst case, the cap rule); each of the 5
  runs' rows logs its loop-timed run ms. The real durations: CI run 42130164758 (aecb40f) printed them on all 8 legs,
  every run under 50% of its cap (REPORTED, hosted CI, one run). Known limit: the timer can still mark such a run
  timed out (a false red only, never a false pass) (fixed in burst 40, TIMEOUT-ATTRIB).
- BBA4 (burst 39, test side only): the `bytecode-budget.test.mjs` A4 `--v8-flags` refusal row with `--out` checked
  only `raw/` and `report.txt`; both runs now assert the exact sorted recursive listing of OUT, derived from the
  script's `--out` block: report mode `raw`, `report.txt`; diff mode `raw`, `raw/after`, `raw/before`, `report.txt`
  (amended by Q-BB3, b45: diff mode now `raw`, `report.txt`, raw/ empty)
  (the refusal comes before any other write, so an extra or a missing entry is red). Mutants on private copies: an
  extra file in report mode, an extra file or a `stage/` dir in diff mode, a skipped `report.txt` each turn it red
  (HEAD's row passed the first three). The comment of the 25-token row now says its regex takes every `  --name (`
  line of the excerpt (any type; 14 today, floor >= 13) and checks no type. Titles unchanged: 162 tests.
- ICN (burst 39, test side only): `ic-diff.test.mjs` gains the A4 row relNodeDie (+ revert row): `--node ../fk/node`
  from a sibling cwd, the fake's `--v8-options` read exits 1 -> exit 2, empty stdout, stderr exactly the die +
  `VERDICT NO-VERDICT`, argv `--version`, `--v8-options`, 0 mktemp, and the die names the ABSOLUTE resolved path.
  The mutant M-v8fl-bin (`v8fl_check "$NODE_RES"` -> `"$NODE_BIN"`) turns it red. New mutant M-v8fl-afterhash
  (`v8fl_check` moved after the hashed `--v8-options` probe): the self-test fails exactly its designed rows 73 and
  74 (+ revert row). Rig: the fake node exits early on `--v8-options` when `fk/opts_rc` exists; `run()` takes an
  optional node and returns stderr. `ic-diff.sh` unchanged. `ic-diff.test.mjs`: 177 -> 181 tests.
- TIMEOUT-ATTRIB (burst 40, test side only; confirmed by CI run 42130164758 on aecb40f, all 8 legs green):
  `deopt-diff.test.mjs` `runOne` no longer marks a run as timed out when it exited before its cap timer ran (a run
  that exits only after the first poll phase past its cap is still killed and marked, with its real exit status). The
  cap timer now waits one `setImmediate` and kills / marks `timedOut` only if the child's 'exit' has not arrived by
  then (a flag on 'close' did not work: 'exit' is delivered in the poll phase and 'close' later). That closes the b39
  CI-FIX known limit (a run that exited while the loop was blocked could be marked timed out). `timeoutMsg` names its
  run ("self-test" or "e2e run") and prints "exit status <n>, no signal" when the signal is null. Each mutant MUST
  FAIL row logs "<name> mutant run: <ms> ms of its <cap> ms cap". New rows: a blocked-loop row (red on HEAD's
  `runOne`) and a `timeoutMsg` row; the e2e E-row revert checks call `noTimeout` outside `assert.throws`, so a timeout
  there is red and not a pass; the e2e cap is one const, `E2E_CAP` (60000 ms). `deopt-diff.test.mjs`: 150 -> 152
  tests. Known limits: the libuv phase order was run on macOS only (node 26.3.1 and 26.8.2); on Linux (where the b39
  rows failed) and on node 22 / 24 only the blocked-loop row exercises it, and that row (its Linux `ps` path included)
  passed on all 8 legs of CI run 42130164758; the row's 1.0 s sleep is fixed, not derived from the cap.
- V8N (burst 40, test side only; confirmed by CI run 42130164758 on aecb40f, all 8 legs green):
  `test/v8flags.test.mjs` runs the live `node --v8-options` spawn through `liveV8Options(node, cap = LIVE_CAP)`, which
  refuses a cap that is not a positive integer before any spawn (cap 0 is spawnSync's "no timeout", an unbounded hang
  that `--test-timeout` cannot interrupt). A hang already failed by name since b39 ("live node --v8-options timed out
  after <cap> ms (killed by SIGTERM)"); the new "live cap" row pins that message on `liveV8Options`, the helper the
  live spawn calls.
  The `run()` ENOENT check now matches the exact WORK path, so a TMPDIR containing a space no longer reads red.
  `v8flags.test.mjs`: 51 -> 52 tests. Not run: the whole file under a spaced TMPDIR.
- STN (burst 40, test side only): `deopt-diff-stage.test.mjs` F_LIVE title, comment and message now name driver call
  3 (node spawn 5; spawns 1-2 are `--version` and `--v8-options`). `bytecode-budget-stage-boundary` row 9 `sigCheck`
  checks `killed` first and names the no-SIGINT cause: the ~60 s wait ran out; exited after the awk shim blocked on
  "names"; or exited with no ready file (the self-test ended before that call, or the shim guard did not match it).
  The two exit messages carry the exit code and signal. This replaces the b39 STAGE-NITS wording (which named only
  the 60 s wait or an early exit before the SIGINT). Pass / fail is unchanged in every state (112 synthetic states
  compared). One `deopt-diff-stage` title text changed (the row and its teeth twin); counts unchanged
  (`deopt-diff-stage` 65, `bytecode-budget-stage-boundary` 64). The outside-SIGKILL path to the after-ready arm is
  coder-run only (6 trials), not reviewer-reproduced.
- ADV2 (burst 40, test side only): the `allocation-diff.test.mjs` tier mutant V2 now lists its designed rows as
  36, 71, 77, 78 (was 36, 78), re-derived on a V2 mutant self-test where exactly those 4 rows FAIL (each breaks a
  spawn count or the spawn log; row 77's log reads `--v8-options` alone). V1 was checked and is unchanged (16, 71,
  77, 78). Test count unchanged. V2 ran on the 4 ubuntu legs of CI run 42130164758 (its MUST FAIL row and revert row
  passed).
- TIMEOUT-NAMED (bursts 40 and 41, test side only): a child run that a cap killed now fails "<what> timed out after
  <cap> ms (killed by <signal>)" instead of a bare `null !== 0`, a missing ok row, or a green mutant row.
  - B0 (b40, 3ca5e79): new `test/spawn-cap.mjs` (`capSync` / `armCap` / `noTimeout` / `timeoutMsg`; ruling Q-TN1 =
    A; no tests of its own). It refuses before spawning a cap of 0, a non-integer cap, and an `opts.timeout` key;
    the async cap of a `spawn()` child sets its flag on the exit event and kills after one `setImmediate`, only if
    'exit' has not arrived. New rows S1-S4 in `test/spawn-cap.test.mjs`.
  - CI-EPIPE (b40; capSync + row SE 3ca5e79, v8flags 97c2122; ruling Q-EP1): `capSync` treats a stdin EPIPE as
    non-fatal ONLY when the child exited with a numeric status and did not time out; rows SE and v8flags "EPIPE".
    `v8flags.test.mjs` 53 tests.
  - B1-B3 (b40, 768cc24, 6a3e2ee, 2e17670): build / bytecode-budget / bb-stage / bb-diff-boundary / ibd / dd-live /
    death-signature; dd-boundary / dd-stage-boundary (row 12's SIGKILL escalation fails by name); ic-diff /
    ext-audit-alloc (a timed-out mutant run no longer reads as "survived").
  - b41 ext-audit (B4): the run helper and the two N34 chmod-000 spawns go through `capSync`; the N34 cwd is
    unlocked in a `finally` before the throw; the ic block FAKE NODE comment names rig() in `ic-diff.test.mjs` by
    text, not by its old line range :530-538.
  - b41 dds: `deopt-diff-stage.test.mjs` withCase / A5 / selfRun via capSync / armCap. The old code let M-nocheck
    and M-goonly PASS on a timed-out run.
  - b41 bbsb, bbsb-esc: `bytecode-budget-stage-boundary` runOn / stRun via `capSync` (the old code let MUTANT
    M-stage-chk-off PASS on a timeout); sigintRun's 30000 ms group SIGKILL escalation fails by name (row 9, its
    9173830d-build twin, M-int-trap).
  - b41 alloc, alloc-nit: `allocation-diff` self-test via `armCap`, rig via `capSync`, with a capErr guard (the old
    code let the -h revert row and 15 of 16 refusal revert rows PASS on a timeout). A spawn 'error' now fails by
    name (it was a 10 minute hang), a cleanup throw no longer masks the named timeout, and release() always runs.
  - b41 dd: `deopt-diff.test.mjs` local helpers replaced by spawn-cap (ruling Q-TN2 = A; one wording; the local "N
    ok row(s) printed" timeoutMsg is gone). `base()` caches a baseline error (BASE_ERR), so one timeout fails 59
    rows by name instead of re-running a 360 s baseline 59 times.
  - b41 v8f: the `v8flags.test.mjs` local capped / spawnOk (and its assumed-SIGTERM fallback) / benignEpipe are
    removed; the EPIPE / timeout / ENOBUFS rows are real runs; one title edited under ruling Q-TN3 = A. 53 tests.
  - b41 nul-awk: `nul-awk.mjs` whichOn / probeAwk via `capSync` (a racing timed-out probe no longer passes).
  - b41 B5: `spawn-cap.test.mjs` census row S5 and the "S5 teeth" history row (no raw `timeout` key or kill timer is
    left in `test/*.mjs` outside spawn-cap; escalation timers are allowed only with `escalated`); S1 checks the fake
    is gone unconditionally; the `ci.yml` history-row comment list is updated. `spawn-cap.test.mjs`: 11 tests.
  Confirmed: CI run 42140187169 (0e7f198, all legs green; evidence/b43-ci/SUMMARY.md), the second fully green run
  in a row after 42130164758.
- G-ENV (Q-ENV), allocation-diff + ic-diff (burst 43): `allocation-diff.sh` and `ic-diff.sh` now unset NODE_OPTIONS,
  NODE_V8_COVERAGE, NODE_COMPILE_CACHE and NODE_REDIRECT_WARNINGS once at script start, so no spawn sees them (the
  `--version` / `--v8-options` allowlist reads included); the head line and `-h` name all four. Each tool's fake node
  trips (exit 7) on any of the four. New self-test rows: allocation-diff 79 (79 checks), ic-diff 76 (76 checks).
  Mutants M-env-off per tool; the census mutants are converted (allocation-diff E5; ic-diff M22, M-v8fl-env,
  trace-env) -- they now also delete the top line. Closes audit findings allocation-diff A2 / A6 and ic-diff I2 / I6;
  bytecode-budget and deopt-diff follow in a later rung (behind G-STAGE and G-ORDER (PLAN-b42-genv A1)) (both
  landed in b45: see the two G-ENV entries below). Tier:
  DETERMINISTIC. Reviews: .handoff/evidence/b43-env-alloc/REVIEW-r1.md and .handoff/evidence/b43-env-ic/REVIEW-r1.md
  (local, untracked), both APPROVED r1 (3 NITS each: host-env strip list, fake-node comment, one doc line).
  Reviewer runs (r1), one run each, untimed (allocation-diff run load 18-32; the ic-diff run's load is not recorded):
  `ic-diff.test.mjs` 183/183, `allocation-diff.test.mjs` 210/210, `ext-audit-alloc.test.mjs` 55/55. NIT round
  (.handoff/evidence/b43-env-nit/, re-review .handoff/evidence/b43-env-nit/REVIEW-r2.md, APPROVED): the three test
  files' host-env strip lists (`test/ic-diff.test.mjs`, `test/allocation-diff.test.mjs`,
  `test/ext-audit-alloc.test.mjs`) now delete all four names AND pin `NODE_V8_COVERAGE = undefined`, because node's
  child_process re-inserts NODE_V8_COVERAGE into a spawn env that lacks the key (reproduced by the re-review on host
  node v26.8.2 and v26.3.1, REVIEW-r2.md; node 22 / 24 not run): with NODE_V8_COVERAGE set on the host, M-env-off
  went from 26 (ic-diff) / 45 (allocation-diff) FAILs to exactly 1 (row 76 / row 79); the fake-node comments name
  all four; the ic-diff `-h` "Report:" line is rewrapped (<= 120 cols). Re-run counts: `ic-diff.test.mjs` 183/183,
  `ext-audit-alloc.test.mjs` 55/55, `allocation-diff.test.mjs` 210/210 (one run each, untimed; load averages
  158 / 71 / 50 at the start, .handoff/evidence/b43-env-nit/provenance.txt).
- G-STAGE (burst 44), bytecode-budget + deopt-diff ref / file mode (`lib/stage.sh`, shared; 49d22705 -> 6895301f):
  stage_check / stage_write now refuse, each exit 2 with its die line once, 0 node spawns, 0 mktemp, OUT not created
  or left as it was (unless stated): G1 a dash-led `--before` / `--after` / `--driver` is read as ./<name> (it now
  runs; it was an "unexpected error" through the EXIT trap), `--module` gets `--`; C-22 `--` on every basename /
  dirname / cd / grep / mkdir / cp path argument; G2 `OUT/stage` as a symlink; G3 an `OUT/stage` that is not readable
  / searchable or not writable, refused as "is not empty" like a non-empty one (an unsearchable or unwritable one was
  refused only after raw/ + report.txt were written, in deopt-diff after 2 spawns); D1 a `--driver` whose directory
  bash's `cd` resolves to another file than the one read (`-ef`; a symlink before '..': a decoy driver would be
  staged); D6 a module and driver with the same name up to ASCII case; Q-DD6a a module or `--driver` file name with a
  byte outside printable ASCII (APFS folds Unicode case and NFC / NFD, so E-acute.js / e-acute.js were one file and
  the driver overwrote the staged module -> fail-open SAME), plus a stage_write `-ef` belt (a staged module and driver
  that are one file; it fires after OUT, raw/, report.txt and stage/before are written, and after the
  --version and --v8-options spawns (deopt-diff; bytecode-budget too since Q-BB3, b45, with raw/before and raw/after
  made first)); B4 `--module` must be a regular file in git at each ref (ls-tree mode 100644 /
  100755, `--literal-pathspecs`; a tracked symlink, mode 120000, is refused). Still not detected: `refs/replace`.
  Self-tests: bytecode-budget 57 -> 60 ok (D7: D1 decoy, D6 case clash, Q-DD6a NFC / NFD; `--fixtures` 81 -> 84; no
  git 53 + one FAIL); deopt-diff 92 -> 95 check(s) ok (R15 D1, R16 D6, R17 Q-DD6a; 21 staged rows S1-S4, R1-R17). `-h`
  of both names the new refusals. Roots bb f48d745e -> 44e94b60, dd f3f2ab7e -> 4273f48d (src bb 71cec9b3 -> 5c73bd26,
  src dd 39abdbaa -> 9e9f0319); ic / alloc / ibd roots byte-unchanged (6665d231 / 6f95901d / 740da13b). Tests:
  `bytecode-budget*.test.mjs` (count pins, -stage, -stage-boundary) gain rows for D1, D6, B4, G1, G2, G3 and Q-DD6a
  U1-U4 (+ a LANG / LC_ALL=en_US.UTF-8 row and an ASCII control), the -ef belt on a carrier root and the `:x.js`
  literal-pathspec row, with exact-once mutant twins (M-ef-off, M-nocase, M-lstree-off, M-dash-revert, M-trap-off
  re-carried, M-stage-link-off, M-stage-readable, M-ascii-off, M-ef-belt-off, M-literal-off); `deopt-diff*.test.mjs`
  gain rows for G1, G2, G3, B4 (+ `:x.js`), Q-DD6a U1-U3 (+ the UTF-8 row and an ASCII control) and the belt carrier,
  with twins M-lstree-off, M-literal-off, M-dash-revert, M-stage-link-off and M-ef-belt-off; its D1 / D6 / Q-DD6a
  refusals are pinned through the self-test count (R15-R17, 95). Not yet pinned (FILLERS): the G3 `-x` half in both
  tools, the `-w` half in deopt-diff (its M-stage-readable anchor matches 0 times: an abort, not a caught mutant), and
  deopt-diff's Q-DD6a (i) rows have a mutant (the M-ascii-off carrier) only where the file system folds. The belt rows
  SKIP "not checked, never passed" where the file system does not fold the names. 32 new rows are red on the 943bed4
  roots, the 3 controls green. Tier: DETERMINISTIC. Reviews: B1 r1 REJECTED (DESIGN, ruled Q-DD6a), then
  .handoff/evidence/b44-gstage-b1/REVIEW-r2.md APPROVED; .handoff/evidence/b44-gstage-b2/REVIEW-r1.md APPROVED;
  .handoff/evidence/b44-gstage-b3b4/REVIEW-r1.md APPROVED (6 test files: 743 tests, 742 pass, 1 known skip) (local,
  untracked). `npm test` (private copy with .git, node v26.8.2, untimed, host PRELIMINARY, load1 4.73 at start ->
  17.60 at end; .handoff/evidence/b44-npmtest/gstage/PROVENANCE.txt): 1684 tests, 1682 pass, 0 fail, 2 known skips,
  stderr empty.

- G-ENV (Q-ENV), deopt-diff (b45): `deopt-diff.sh` now unsets NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE and
  NODE_REDIRECT_WARNINGS once at script start, so no spawn sees them (the `--version` / `--v8-options` reads included;
  the per-spawn `env -u` belts stay); the head line and `-h` name all four, and its fake node trips (exit 7) on any of
  the four. New self-test row 96 (Q-ENV e2e: all four set in the environment reach no spawn, mono vs mono SAME, 8
  spawns). D5: the tier line "ops until TURBOFAN_JS" also reads node 22's `(target TURBOFAN)` and `(target TURBOFAN)
  OSR` compile lines (REPORTED tier only); new row 97 (T14, synthetic node 22 lines per the D5 ruling, with a `(target
  TURBOFANX)` control). Self-test 95 -> 97 checks; ok 1..95 are byte-identical to 0220d94. Roots: src/deopt-diff.sh
  9e9f0319 -> f19c57c5, deopt-diff.sh 4273f48d -> 6742fd3d. Tests: `test/deopt-diff.test.mjs` 152 -> 156 (its host-env
  strip deletes all four names and pins `NODE_V8_COVERAGE = undefined`), `test/deopt-diff-stage.test.mjs` 68 (A3 count
  pin 95 -> 97); mutants M-env-off (fails row 96 only) and M-d5-off (fails row 97 only); the reviewer also ran
  M-d5-wide (fails row 97 only; not a test twin). (bytecode-budget's G-ENV lane landed in b45: next entry.) Tier:
  DETERMINISTIC. Review: .handoff/evidence/b45-genv-dd/REVIEW-r1.md APPROVED; report
  .handoff/evidence/b45-genv-dd/REPORT.md (local, untracked).
- G-ENV (Q-ENV), bytecode-budget (b45): `bytecode-budget.sh` now unsets NODE_OPTIONS, NODE_V8_COVERAGE,
  NODE_COMPILE_CACHE and NODE_REDIRECT_WARNINGS once at script start, so no spawn sees them (every spawn:
  `--version`, both `--v8-options` reads, the probes; the per-spawn `env -u` belts stay); the head line and `-h`
  name all four, and its fake node trips (exit 7) on any of the four. Before this change the limits `--v8-options`
  read (`lib/v8limits.sh`, `LIMITS=...`) had no `env -u`, so all four variables reached it, NODE_OPTIONS included;
  that is why M-keep-NODE_OPTIONS is caught in bytecode-budget (it ends `2|NO-VERDICT|3|1`), unlike deopt-diff,
  allocation-diff and ic-diff. New self-test row 61 (Q-ENV e2e): 61 checks, 85 with `--fixtures`; ok 1..60 are
  byte-identical to the G-ORDER build d59a09de. Roots: src/bytecode-budget.sh 5fe1b678 -> e167367f,
  bytecode-budget.sh d59a09de -> 85e4f92a; the other four roots are byte-unchanged (deopt-diff 6742fd3d, ic-diff
  6665d231, allocation-diff 6f95901d, ibd 740da13b). Tests: `test/bytecode-budget.test.mjs` count pins 60 -> 61 and
  84 -> 85 (163 tests, including the G-ENV teeth test), `test/bytecode-budget-stage.test.mjs` 60 -> 61 / 53 -> 54,
  `test/bytecode-budget-stage-boundary.test.mjs` 53 -> 54; leak-node-options is converted (it now fails at the
  `--version` spawn) and its regex narrowed to that `--version` leak path, because the old regex also accepted an
  unrelated `-u` command failure (variantAll rewrote the allowlist `--v8-options` read's (v8fl_read) `env -u` belt
  into a command named `-u`); `test/bytecode-budget-order.test.mjs` A2 (b) head-line pin re-pinned to the four-name
  line. Mutant M-env-off is a test twin (bb.test); M-keep-V8 / CC / RW (each `2|NO-VERDICT|1|0`),
  M-keep-NODE_OPTIONS and M-say-old are reviewer-run; not test twins (each exactly 1 FAIL); M-top-late (the unset
  moved just above the `--version` read) survives and is equivalent (every spawn follows it). 10 new pins are red on
  the d59a09de root. Tier: DETERMINISTIC. Review: .handoff/evidence/b45-genv-bb/REVIEW-r1.md APPROVED; report
  .handoff/evidence/b45-genv-bb/REPORT.md (local, untracked).
- Q-BB3 (b45), bytecode-budget order of effects (G-ORDER; amends MD-57): the spawn-free refusals still come first;
  then `raw/` is made and `report.txt` truncated, then `--version`, the `--v8-options` allowlist read and the
  version-mismatch exit run BEFORE `raw/before`, `raw/after` and `stage_write`. So a `--node-version` mismatch, a
  failing `--version` or an allowlist refusal with `--out` leaves DIR holding `raw/` (empty) and `report.txt` only: no
  `raw/before`, `raw/after` or `stage/`. In ref / file mode a mismatch prints the head, mode and out lines, one `<fn>:
  NO-VERDICT -- node version mismatch: ...` line per fn and `VERDICT NO-VERDICT` (no before / after / driver / NOTE
  line: nothing is staged yet) and stages nothing; the run head is printed by `bb_head`, once after staging on an
  accepted run. deopt-diff is unchanged (already in this order). Pins unchanged: self-test 60 (84 with `--fixtures`),
  `-h` and the header text updated. Roots: src/bytecode-budget.sh 5c73bd26 -> 5fe1b678, bytecode-budget.sh 44e94b60 ->
  d59a09de. Tests: new `test/bytecode-budget-order.test.mjs`, 67 tests = 1 pipeline control + 30 rows + 36 mutant
  twins. Rows: A1 (mismatch with `--out` in diff / ref / file mode -> exit 2 after `--version` + `--v8-options`, DIR =
  empty `raw/` + `report.txt` equal to stdout; a matching rerun into the same DIR -> exit 1 DIFF, 7 spawns); A2 (a
  `--v8-flags` refusal and a failing `--version`, each in diff / ref / file mode, 6 rows: exit 2, die line on stderr,
  empty stdout, DIR = empty `raw/` + 0-byte `report.txt`) and A2 (b) (the staged-mismatch head: exactly the 5-line
  stdout, empty stderr, 2 rows); A4 (16 REGRESSION PIN rows: 14 spawn-free `--out` / `stage/` refusals with a mismatch
  still exit 2 with 0 spawns and the case dir byte-unchanged; 2 gate / report mismatch rows leave DIR = empty `raw/` +
  `report.txt` equal to stdout); A5 (20 cycles of mismatch + accepted rerun per mode: 2 + 7 spawns per cycle, 0
  mktemp, TMPDIR / cwd delta 0). Existing rows rewritten to the new order: `test/bytecode-budget.test.mjs`,
  `test/bytecode-budget-stage.test.mjs`, `test/bytecode-budget-stage-boundary.test.mjs` (row 12 belt now asserts the
  spawns `--version`, `--v8-options`); `test/death-signature.test.mjs` SYNC_FILES gains the new file. Mutants:
  M-raw-early, M-stage-early, M-head-staged, M-head-guard-off, M-hoist-above-out, M-hoist-above-stage,
  M-raw-all-modes. The A1 / A2 / A2 (b) / A5 rows and the pipeline control are red on the 44e94b60 root; the A4 rows
  are regression pins (green on both). Tier: DETERMINISTIC. Reviews: .handoff/evidence/b44-gorder-b1/REVIEW-r1.md and
  .handoff/evidence/b44-gorder-b2/REVIEW-r1.md (code), both APPROVED; tests:
  .handoff/evidence/b45-gorder-b3/REVIEW-A-r1.md REJECTED (1 LITERAL: a capped-run timeout counted as a mutant kill),
  then REVIEW-A-r2.md APPROVED; REVIEW-B-r1.md APPROVED (local, untracked).

- G-TRACKED (Q-BB2; B18 / B21 / B22), bytecode-budget + deopt-diff file mode (b45): a git error while checking whether
  `--before` is tracked (dubious ownership, a broken .git file, a gitfile to a missing dir, a bad config, a corrupt
  index) now exits 2 NO-VERDICT with 0 spawns, naming git's first line. Before, such a `--before` read as untracked:
  the old `is_tracked` passed git's 128 (127 with no git, which still reads as untracked) through as "not
  tracked". Not detected: a .git git does not recognise as
  a repository (unreadable, corrupt HEAD, no objects/) reads as no repository. The `ls-files` call now also runs with
  `--literal-pathspecs` (is_tracked now reads a tracked `:x.js` as tracked and an untracked `*` as untracked;
  pinned by the tracked.test.mjs `A1 literal-pathspecs` rows and mutant M7). New fragment
  `lib/tracked.sh` (`is_tracked`) is included in bb, dd, ic and alloc (ic / alloc: definition only, no caller; their
  self-test and `-h` are byte-identical); inlining-budget-diff is unchanged (its `is_tracked` keeps the known gap,
  D-4a). Self-test GT1 / GT2: bytecode-budget 61 -> 63 (`--fixtures` 85 -> 87; with no git, 54), deopt-diff 97 -> 99
  (23 staged rows); the `-h` text of both names the refusal. Tests: new `test/tracked.test.mjs` (68 tests from the
  plan's ASSERTIONS: A1 per tool, ibd known-gap rows, A5 git-spawn counts / retention, mutants M1-M7 with exact kill
  sets); `test/build.test.mjs` roster rows (+4); the bb-sb M-literal-off anchor narrowed;
  `test/death-signature.test.mjs` SYNC_FILES gains the new file. Tier: DETERMINISTIC.
  Reviews: .handoff/evidence/b45-gtracked-b1/REVIEW-r1.md REJECTED (2 LITERAL), then REVIEW-r2.md APPROVED;
  .handoff/evidence/b45-gtracked-t/REVIEW-r1.md REJECTED (2 LITERAL), then REVIEW-r2.md APPROVED;
  .handoff/evidence/b45-gtracked-b2/REVIEW-r1.md APPROVED (B2 + B3); reports REPORT.md in each
  (local, untracked). This does not make every unexpected git error exit 2 elsewhere (G-FINAL has not landed).

- G-FIFO (Q-FIFO), bytecode-budget (b47): `--out DIR` now refuses a `DIR/report.txt` that is not a writable regular
  file before any write. Before, a FIFO `report.txt` passed every `--out` check and the empty-report write
  `: >"$REPORT"` blocked for ever with no reader: a hang, no verdict. The deopt-diff / ic-diff / allocation-diff
  pre-write clause is ported (byte-identical), after the report.txt symlink check and before `mkdir -p raw`:
  report.txt must be a writable regular file, or absent with DIR absent or writable; else exit 2 NO-VERDICT, 0 node
  spawns, nothing written, one line `--out: cannot write DIR/report.txt`. Two refusal changes (all still exit 2, 0
  spawns): an existing unwritable DIR with no report.txt and no raw/ now says "cannot write DIR/report.txt" (was
  "cannot create DIR/raw"); a directory or mode-444 report.txt no longer leaves a raw/ behind. The `: >"$REPORT" ||
  die` line is now a race backstop only. `-h` (--out): report.txt must be absent (then DIR absent or writable) or a
  writable regular file (never a FIFO, a device or a directory). Self-test MD-FIFO (fd 3 holds the FIFO open
  read-write, so a build without the clause fails the row instead of hanging; needs no git): 63 -> 64 (`--fixtures`
  87 -> 88; with no git 54 -> 55). Roots: bytecode-budget.sh 6fde4a26 -> 03f88d58 (src e7aa77fc -> 91cd961a); every
  other root, src and lib file is unchanged. allocation-diff already refused a FIFO report.txt (exit 2, 0 spawns).
  Tests: `test/bytecode-budget.test.mjs` C 63 -> 64, mutant M-fifo-off (killed exactly by MD-FIFO), a direct G-FIFO
  row (FIFO report.txt -> exit 2, the die line once, 0 spawns, no raw/, FIFO kept; 30 s cap) and its teeth twin (the
  M-fifo-off code path blocks and is killed by its own 5 s cap); 166 tests in the file (was 163);
  `test/bytecode-budget-stage.test.mjs` pins 63 -> 64 and no-git 54 -> 55 (mkfifo added to the no-git PATH shim);
  `test/bytecode-budget-stage-boundary.test.mjs` emulation pin 54 -> 55; `test/ext-audit.test.mjs` N10 (OUT mode
  555, no raw/) and N12 (report.txt mode 444, no raw/) now run for bb as well as dd (and assert the exact refusal
  line once, 0 spawns, no raw/), so the clause's `-w "$OUT"` and `-w "$OUT/report.txt"` arms are gated for bb
  (mutants: drop `&& -w "$OUT/report.txt"` is killed by bb N12, `( ! -e "$OUT" || -w "$OUT" )` -> `true` by bb N10;
  both survived before); 224 -> 226 tests in the file. Revert check on the 6fde4a26 root: the G-FIFO row is red by
  its 30 s SIGKILL cap, the self-test counts C / C+F are red (63 / 87), M-fifo-off and the twin are red (anchor 0),
  bb N10 (wrong message) and bb N12 (raw/ left behind) are red. Tier: DETERMINISTIC. Review:
  .handoff/evidence/b47-fifo/REVIEW-r1.md APPROVED (no blockers; three NITs: the bb gates for the two clause arms,
  the two refusal changes above, and a stale `checks 50-54` comment at test/bytecode-budget.test.mjs:149 (fixed in
  b49)) (local, untracked).

### Changed

- Release 1.0.0 (D-3 lifted, Q-B78-VERSION): package.json version 0.0.0 -> 1.0.0; the README install note and the
  llms.txt Status no longer say unpublished; pack.test pins version 1.0.0; the README Testing line carries the b78
  npm test counts.
- b78 nightly triage (LEDGER #128; rulings Q-B78-ICV8, Q-B78-PACK, Q-B78-LATEST): tests and CI only, no tool change.
  The audit-g4 real-node rows expect SAME on V8 >= 14 (V8 15.6, node 27 alpha, shares the 14.x code-kind numbering)
  and the refusal below 14, with canned version rows. test/pack.test.mjs reads both `npm pack --dry-run --json`
  shapes, an array (npm <= 11) and an object keyed by package name (npm 12), with canned shape rows including the
  must-fail shapes. The nightly job timeout goes 120 -> 180 min; `latest` is kept (alpha included).
- `bytecode-budget.sh` report and gate mode: an unreadable DRIVER (chmod 000) is now refused before any
  node spawn ("DRIVER not found (or not a readable file): X", exit 2). It used to be probed and ended
  "driver exited 1" NO-VERDICT, also exit 2.
- `inlining-budget-diff.sh` is now generated from `src/` + `lib/`; the output is byte-identical to
  7f0ba7b (sha256 740da13b...).
- `lib/v8probe.sh` (LIMITS_AWK, BYTECODE_AWK) and `lib/v8limits.sh` (the limits read and `lim`)
  are cut verbatim from `src/inlining-budget-diff.sh` and shared with `bytecode-budget.sh`; the
  generated `inlining-budget-diff.sh` stays byte-identical (sha256 740da13b...).
- `bytecode-budget.sh` / `deopt-diff.sh` header `node` field: the resolved absolute path.
  `-h` for `--node`: resolved once from the caller's cwd, must be an executable file; for
  `--v8-flags`: each flag is `--` and a letter.
- `test/deopt-diff-boundary.test.mjs`: the A4 parity row no longer pins `bytecode-budget.sh` (it leaves the
  Phase 2 freeze, MD-32 (a)); the `inlining-budget-diff.sh` pin (740da13b) stays.
- `npm test` runs `test/death-reporter.mjs` on stderr next to spec on stdout. A test-file child that dies prints
  `FILE DIED <file> exitCode=<x> signal=<y> after=<ms>ms`; a file that dies after a failed subtest (node then hides
  its exit status) prints `exitCode=unknown signal=unknown` on node >= 24 only (node 22 stamps no data.entryFile:
  there such a death prints no FILE DIED line, the run still fails, and the gate's hidden-status row skips with that
  reason). Ordinary passing or failing tests print nothing. The await-free spawnSync files (`ext-audit`, `build`,
  `bytecode-budget`, `bytecode-budget-stage`, `bytecode-budget-diff-boundary`, `inlining-budget-diff`) yield in a
  `beforeEach` so a death names the last test that passed; their test counts are unchanged. Gated in `npm test` by
  `test/death-signature.test.mjs` (7 tests, DETERMINISTIC).

### Fixed

- b77 F-G: allocation-diff (ad), bytecode-budget (bb), deopt-diff (dd), ic-diff and inlining-budget-diff (ibd) refuse a
  newline or a CR in the raw `--fn`, `--runs`, `--v8-flags` and `--node` values (bb also `--max`, `--node-version` and
  `--fixtures`; dd `--fixtures`; ibd `--tiers`) and in an unknown option NAME, before any refusal prints them (LEDGER
  #126; rulings Q-B75-NONPATH, Q-B76-FGPATH (a), Q-B76-FGV8R (a); commit 747d995). Before, these refusals echoed the
  raw value, so a CR reached stderr (exit 2, no verdict change; 0 spawns except the lib/v8flags.sh allowlist refusal,
  which ran after the `--version` / `--v8-options` spawns). Now it is `<tool>: <option>: a newline or a CR is not
  allowed (it would forge report lines)`, then `VERDICT NO-VERDICT`, exit 2, 0 spawns; the label names the option, never
  the value. Also closed: a CR in an int-typed `--v8-flags` value (e.g. `--stack-size=100<CR>x`) passed the shape check,
  the deny arms and the allowlist and was written into the report head `v8 flags` line (a report-line forge, G-X6 class)
  before node refused it; it is now refused before that line is printed and before the `--version` / `--v8-options`
  spawns (probe P5, all five tools; Q-B76-FGV8R (a)). The existing newline refusal texts are unchanged. CHANGED text: a
  CR in a raw `--node` path (or `$NODE`) now says `--node:` (was `--node (resolved):`), and so does a newline on bb (was
  `node binary: a newline is not allowed in the resolved path`, or a raw echo); the other tools' newline texts are
  unchanged. A newline in `--runs` says `--runs:`; `--node (resolved)` stays for a name a PATH lookup found. A CR in a
  PATH directory name still reaches the `not an executable file` refusal (a resolved name, documented under LEDGER #122,
  no code change; Q-B76-FGPATH (a)). `-h` sentences updated. Tier: DETERMINISTIC. Gated in
  `test/nonpath-cr-refuse.test.mjs` (395 tests = 93 refusal rows + 93 old twins on 861f3d3 (each fails there; all but
  the 5 V6 twins also show the raw CR / LF echo) + 83 controls + 5 budget rows + 54 mutants and 54 revert checks + 10
  self-test count rows (5 tools x live / 861f3d3) + 3 census / retention rows) and the new rows `audit-x6` ROW 5p and
  `ext-audit` N28p; the N5, N11, N28, MD38n and A3 rows carry the new texts. Roots: ad cd026337 -> cfcaa43a, bb 409a1543
  -> deeee04c, dd a6c13350 -> 95e12a28, ic d85d8b0e -> 15316298, ibd fe8919f5 -> 7a5cf99b (the A4 pin); lib unchanged.
  npm test: 4034 tests, 4020 pass, 0 fail, 14 skip, rc 0, 1687 s (private copy with .git, /bin/bash 3.2.57, node
  v26.8.2, quiet lock).
- b75 F-F: allocation-diff (ad), bytecode-budget (bb), deopt-diff (dd) and ic-diff refuse a newline or a CR in a raw
  DRIVER positional, and ad, bb, dd, ic-diff and inlining-budget-diff (ibd) in the raw `--out` value, before any refusal
  prints them (finding fe-rev-1, LEDGER #125; rulings Q-B74-FERAW, Q-B75-FFSCOPE, Q-B75-FFBBSTAGE; commit 145c4bf).
  Before, the G-X6 check ran on the RESOLVED name while earlier refusals echoed the RAW value, so a CR reached stderr
  (exit 2, 0 node spawns, no verdict change): `DRIVER (before|after|driver) not found ...` (bb measure: `DRIVER not
  found ...`), `cannot resolve the directory of ...` and (dd / ic) rep_refuse for a DRIVER such as
  `d<CR>/../o/report.txt`; the --out refusals of ad, dd, ic and ibd (`--out: f^M exists and is not a directory`); bb
  ref / file mode's stage_check (`--out: o^M/stage is a symlink`). Now a CR (and a newline in an ad / dd / ic DRIVER)
  gets `<tool>: DRIVER: a newline or a CR is not allowed (it would forge report lines)` (or `--out: ...`), then
  `VERDICT NO-VERDICT`, exit 2, in every mode; the value is never echoed. A newline in --out (all five) or in a bb
  DRIVER still meets the earlier newline-only refusal, its text unchanged. It replaces ad / dd / ic's newline-only
  `DRIVER: a newline is not allowed in a path`. Inputs with no newline or CR behave as before. -h (ad, bb, dd, ic):
  --out and the DRIVER paths take "no newline or CR"; ibd -h unchanged; self-tests unchanged. Tier: DETERMINISTIC.
  Gated in test/ref-cr-refuse.test.mjs (96 -> 223 tests: ROW 12 per tool and mode with old twins on 4dadb5d and no-CR
  controls; ROW 13, 29 mutants). A4 ibd pin ae0544f9 -> fe8919f5. Roots: allocation-diff 953026e3 -> cd026337,
  bytecode-budget 5c24c28b -> 409a1543, deopt-diff e841a841 -> a6c13350, ic-diff 3a866749 -> d85d8b0e,
  inlining-budget-diff ae0544f9 -> fe8919f5; lib unchanged. Review: r1 REJECTED (1 LITERAL: no after-positional row),
  r2 APPROVED. npm test (private copy, /bin/bash 3.2, quiet lock, host PRELIMINARY: one other node at 12.9% CPU): 3614
  tests, 3600 pass, 0 fail, 14 skip, rc 0, 1664 s.
- b74 F-E: deopt-diff (dd), ic-diff and inlining-budget-diff (ibd): F-C's input-file refusal (rep_refuse, which prints the
  input value) now runs after the G-X6 newline / CR refusals, still before any node / git / mktemp spawn or write
  (finding fd-rev-1, the F-D r1 reviewer; rulings Q-B74-FCSEAM, Q-B74-FESCOPE). Before, an input with a CR that was
  also `-ef` OUT/report.txt (or an ibd OUT_NAMES file) was refused with the rep_refuse text and put a CR on stderr
  (exit 2, 0 spawns, no verdict change). bb already had this order; 2 rows now pin it. Inputs with no CR are all
  still refused, but when one is `-ef` an OUT file and another refusal also applies (a symlink / unwritable /
  hard-linked report.txt; (dd / ic) an --out raw/ that cannot be created, a node path or a driver dir refusal; a
  newline / CR in the cwd, `--node`, a resolved DRIVER / --before / --after name or `--out`), that refusal now prints
  its own message first. -h and self-tests unchanged. Tier: DETERMINISTIC. Gated in test/ref-cr-refuse.test.mjs (77 ->
  96 tests: 6 rows ibd DRIVER -> report.txt / budget.turbo.tsv, ibd --before, ibd --after, dd DRIVER, ic DRIVER, with
  old twins on 768c388; 2 bb-clean pins (live + 768c388); 3 move-back mutants). A4 ibd pin 476d640a -> ae0544f9.
  Roots: deopt-diff 3e405c1a -> e841a841, ic-diff 4d5d3214 -> 3a866749, inlining-budget-diff 476d640a ->
  ae0544f9. Review: r1 APPROVED.
- b74 F-D: bytecode-budget (bb), deopt-diff (dd) and inlining-budget-diff (ibd) refuse a newline or a CR in a ref /
  file value, exit 2 before any spawn or write (ruling Q-XF-CR (a); findings IBD-opus-b-2, DD-opus-a-2,
  lib-cross-fable-1). The text is the G-X6 line `<label>: a newline or a CR is not allowed (it would forge report
  lines)`; the value is never echoed. bb / dd (lib/stage.sh) check `--before-ref`, `--after-ref`, `--before`,
  `--after`, `--module`, `--driver` and `--repo`. Before, only a newline was refused: a CR in a resolvable ref or a
  committed `--module` dir reached node and `--out`, and a CR in `--repo` / a missing `--driver` / `--before` /
  `--after` was echoed to stderr. ibd (G-X6 preflight, placed before F-C's rep_refuse) checks `--before-ref`,
  `--after-ref`, `--driver` and `--repo`; before, a ref with a newline or a CR reached node and `--out`. -h: bb says
  "the seven ref / file values take no newline or CR", dd "ref / file values take no newline or CR"; ibd -h
  unchanged; self-tests unchanged. Tier: DETERMINISTIC. Gated in the new test/ref-cr-refuse.test.mjs (77 tests: gated
  rows with rc 2, 0 node spawns, 0 stdout bytes, stderr exactly the G-X6 line + `VERDICT NO-VERDICT`, no CR on
  stderr, tree unchanged; old twins on `git show 035e939:<root>`; controls; mutant rows incl. fixC (a) / (b) / (c) and
  drop-one-value x 7 bb / 7 dd / 4 ibd). Review: r1 REJECTED (1 LITERAL: ibd's F-C rep_refuse printed a `--driver`
  with a CR before the new refusal ran; the line moved above it, row 4b), r2 APPROVED. A4 ibd pin 6bb459f3 ->
  476d640a. Roots: bytecode-budget e399e975 -> 5c24c28b, deopt-diff 7030e57e -> 3e405c1a, inlining-budget-diff
  6bb459f3 -> 476d640a; lib/stage.sh 2f1525c9 -> 928e62cf. Commit 768c388. npm test (private copy, /bin/bash 3.2, quiet
  lock, host PRELIMINARY at start, load1 4.13 vs baseline 2.21): 3468 tests, 3454 pass, 0 fail, 14 skip, rc 0, 1674 s.
- b74 F-C: bytecode-budget (bb), deopt-diff (dd), ic-diff and inlining-budget-diff (ibd) refuse an input file that is
  OUT/report.txt (findings dd-fable-1, DD-opus-a-1, ibd-cross-opus-1; commit 035e939). Before, an input (a DRIVER,
  `--driver`, `--before` or `--after`, any name, same file by `-ef`) that IS OUT/report.txt was truncated by the report;
  ibd also wrote OUT/budget.<tier>.tsv and OUT/<all | fn>.<tier>.diff.txt in place, through a symlink, a hard link or
  over an input file: exit 0 SAME with the victim destroyed. Now lib/common.sh rep_refuse (pure builtins, no fork) dies
  `--out: OUT/<name> is an input file of this run (<x>): the run would overwrite it`, exit 2, before any spawn or
  write, with `VERDICT NO-VERDICT`; ibd fills OUT_NAMES per tier and also refuses a symlink (`is a symlink`) or an
  extra hard link (`has another hard link`) at those names. bb / dd / ic assign OUT_NAMES="" on their defaults line, so
  an inherited value is ignored. allocation-diff is unchanged (its own check and wording; it only gains the unused
  shared rep_refuse). -h: one new refusal per tool (bb / dd / ic in the --out DIR text, ibd in "Also refused"); every
  other line byte-identical; self-tests unchanged (ad 83, bb 69, dd 107, ic 83, ibd 92). Tier: DETERMINISTIC. Gated
  in the new test/out-input-refuse.test.mjs (60 tests: 25 live rows with rc 2, 0 node spawns, 0 stdout bytes, input
  sha256 and the --out tree unchanged; 25 old twins on `git show c1618a5:<root>`, SKIP locally / FAIL under CI=true
  if the commit is unreachable; 4 controls; 6 env OUT_NAMES rows). Review: r1 REJECTED (3 LITERAL: inherited
  OUT_NAMES; no --before / --after row; bb write ordering ungated), r2 APPROVED. Sibling rows moved: shlib I6f, ibd-u2
  F5 (anchor narrowed), audit-sig PSUB ic anchor (ends at `REPORT=/dev/null`), deopt-diff-boundary A4 ibd pin
  706adc81 -> 6bb459f3. npm test (private copy with .git + frozen fillers-final, private TMPDIR, /bin/bash 3.2, quiet
  lock, host PRELIMINARY at start, load1 3.65 vs baseline 2.21): 3391 tests, 3376 pass, 1 fail, 14 skip, rc 1, 1590 s;
  the fail was audit-sig PSUB ic (its anchor pinned the defaults line the fix extended), fixed, file re-ran 143 / 143
  (quiet lock, QUIET).
- b73 F-B: inlining-budget-diff: the default scope is every decision line of the compile units that involve a named
  `--fn` (a unit that compiles it, or has a decision line naming it); node's own functions (normalizeString, node:path;
  they reach Maglev or not with the driver's path length, which differs between the two sides) no longer turn
  byte-identical programs into a DIFF (finding ibd-fable-1; ruling Q-X-IBD-SCOPE (a); commit c1618a5). Under
  `--concurrent` every line is unit "*" (no attribution), so a DIFF in which no differing line names a `--fn` is
  NO-VERDICT, exit 2 (the block can only turn DIFF into NO-VERDICT; an awk failure gives NO-VERDICT). Cost: a real
  change seen only through an unattributed line under `--concurrent` is now NO-VERDICT; `--only-fn` or dropping
  `--concurrent` gives a verdict. -h: the default-scope bullet only; the other four roots' -h / --help byte-identical;
  self-test 92 unchanged. Tier: DETERMINISTIC. Gated in the new test/ibd-scope.test.mjs (fake node, canned maglev
  traces: G1-G7 rows, 9 mutant rows, ef9cf7f history rows where G1 and G4a are red; G5 real node, opt-in
  LITEUTILS_IBD_LIVE=1). Review: r1 REJECTED (2 LITERAL test-only: multi-fn and INLINE / SKIP mutants survived), r2
  APPROVED. deopt-diff-boundary A4 ibd pin 76c31db5 -> 706adc81. npm test (private copy with .git + frozen
  fillers-final, private TMPDIR, /bin/bash 3.2, quiet lock, host QUIET at start, load1 1.91): 3331 tests, 3317 pass,
  0 fail, 14 skip (b72's 12 + the 2 opt-in G5 rows), rc 0, 1597 s.
- b73 F-A: two class-1 findings (commit ffff1f7; rulings Q-B73-CITIME, Q-B73-FACOMMIT). ic-fable-1, all five tools: an
  inherited BASHOPTS=nocasematch (bash >= 4.1) no longer makes `[[ == ]]` ignore letter case. ic-diff read two IC
  multisets that differ only in a key's case (`value` vs `Value`) as SAME, exit 0; it now says DIFF, exit 1.
  lib/prologue.sh runs `shopt -u nocasematch` right after `set -euo pipefail`, before any string compare (bash 3.2 was
  never affected). IBD-opus-b-1: inlining-budget-diff ref mode stages each side by its FULL commit sha (it handed
  `git rev-parse --short` back to git; a tag or branch named like the abbreviation staged the wrong commit: a wrong
  SAME). Heads print `<ref> @ <sha 12>` (was <sha 7>), the form bb and dd already print (lib/modes.sh). -h / --help of
  all five roots byte-identical; self-tests unchanged. Tier: DETERMINISTIC. Gated in test/ic-diff.test.mjs NOCASE
  (bash >= 4.1; counted SKIP without one, FAIL under CI_STRICT on linux; ef9cf7f twin reads SAME exit 0) and
  test/ibd-u2.test.mjs FULLSHA (tags named like every prefix 4..40 of the before sha; ef9cf7f twin stages the after
  commit and reads SAME). Review: r1 APPROVED. deopt-diff-boundary A4 ibd pin 5b9f3c26 -> 76c31db5. npm test (private
  copy with .git + frozen fillers-final, private TMPDIR, /bin/bash 3.2, quiet lock, host PRELIMINARY at start, load1
  2.69, one other node at 107%): 3300 tests, 3286 pass, 2 fail, 12 skip, 1648 s; the 2 fails were the A4 pin and its
  teeth row (root moved on purpose); after the re-pin test/deopt-diff-boundary.test.mjs: 110 tests, 110 pass, 0 fail
  (140 s, host QUIET, load1 2.02).
- b73 CI time (Q-B73-CITIME; commit ffff1f7): workflow job timeout 120 -> 180 min (`ci.yml` timeout-minutes; three of
  the four macOS legs ran 108-118 min wall (node 26: 63 min) against 120 in run 43049200147,
  8 / 8 legs green, 3288 tests, 0 fail each).
- b72 CI-HANG: every ubuntu leg hung on 085c54d (run 42965376108); macOS (bash 3.2) was green (findings lib-opus-c-1,
  ic-fable-2; rulings Q-B72-REPRO, Q-B72-G1FLAKE; commit ef9cf7f). `_sig` (lib/prologue.sh) ran a bare `wait` after
  `trap '' INT TERM HUP`; on bash 5 that also waits for a live `< <( )` writer (not a job, never killed), so the tool
  hung and ignored every later signal. `_sig` now SIGKILLs each pid of `$SIG_PID $(jobs -pr)` once (deduped), then
  waits by pid; no operand-less wait is left, and a signal between the `&` and drv_wait's `SIG_PID=$!` is covered.
  Residual: bash's SIGCHLD handler may reap a listed job between the listing and its kill. -h, --help and --self-test
  of every root byte-identical; self-tests unchanged. Harness: test/spawn-cap.mjs gains psGroup / armGroup /
  capSync opts.group, so a hung signal row ends as a NAMED timeout with a ps dump of its group instead of a 3600 s
  file kill. Tier: DETERMINISTIC. Gated in test/spawn-cap.test.mjs (G1-G4, S6), test/audit-sig.test.mjs (T, PSUB
  bash >= 5 CI_STRICT on linux, W; aed6684 twins time out) and audit-g2 A3. Review: r1 REJECTED (2 LITERAL: kill after
  reap of a duplicate pid; G3 had no teeth), r2 APPROVED. deopt-diff-boundary A4 ibd pin 06927a13 -> 5b9f3c26. npm
  test (private copy with .git + frozen fillers-final, private TMPDIR, /bin/bash 3.2, quiet lock, host QUIET at
  start, load1 1.77): 3288 tests, 3276 pass, 0 fail, 12 skip, rc 0, 1669 s (run 1, PRELIMINARY, had 1 fail: the
  host-dependent audit-g1 BB-opus-1 twin, Q-B72-G1FLAKE). CI proof of the fix: run 43049200147 (push of ef9cf7f), 8 / 8
  legs green; ubuntu bash 5.3.9, uutils env 0.10.0 execs (that lead is closed).
- b71 test-leak (Q-B71-TMPLEAK; commit aed6684): test/inlining-budget-diff.test.mjs ran each mutant's `--self-test`
  with the caller's TMPDIR, so the probe-no-rm mutant left 7 inlining-budget-diff.XXXXXX files in the shared TMPDIR
  per `npm test` (245 found, 35 runs since b62); the tools themselves did not leak. Every mutant run there now goes
  through mutSelfTest with a private TMPDIR, and a row fails if the leak lands outside the mutant's own dir. Tier:
  DETERMINISTIC.
- b71 G-SIG-2: allocation-diff (ad) run_side, bytecode-budget's per-fn probe runs and inlining-budget-diff's bytecode
  probes no longer run the driver inside `$( )` (commit aed6684; rulings Q-B70-ADPIPE, Q-B71-TRAPS). Before, a SIGINT /
  SIGTERM / SIGHUP waited for the in-flight run and a killed probe could leave one bytecode-budget.XXXXXX /
  inlining-budget-diff.XXXXXX. All three are now main-shell jobs `( cd .. && exec env .. ) >FILE 2>&1 <&0 & drv_wait`;
  the tee | tr | awk parse reads FILE in a `$( )` that runs no driver. bb / ibd hand back PROBE_OUT (byte-equal to the
  old `$( )` value); bb reuses BB_TMP and its chained EXIT trap, ibd gains IBD_TMP + a chained EXIT trap, both turning
  `set -e` off first (r1: a failing rm in the trap exited rc 1, a DIFF code). The die-in-`$( )` census guards go 6 ->
  1 (lib/common.sh refuse_live). ad's driver stdout is now the regular file $T/run.out (Q-B70-ADPIPE: bb / dd / ibd /
  ad all write driver output to a regular file), with dd's 64 KiB append check: a full TMPDIR is NO-VERDICT `(append
  exited N)`, order awk > tr > tee > append > driver. -h: bb, ibd and ad say a signal now SIGKILLs the run and the temp
  goes with the EXIT trap; ad's pipe text becomes the regular-file text, its console.log drop is labelled a pipe-era
  measurement. Residual: a signal inside `$(mktemp)`, or a SIGKILL of the tool. Unchanged: stdin rule (`<&0`), spawn
  and mktemp counts, self-tests (ad 83, bb 69 (--fixtures 93), dd 107 (124), ic 83, ibd 92); golden vs 085c54d: 106 /
  112 files byte-identical, only ad / bb / ibd -h and --help differ. REPORTED, not gated (coder probes, bash 3.2,
  PRELIMINARY host): ad / bb / ibd exit 2 8-13 ms after the signal in the run / probe phase; 085c54d waits ~30 s. Tier:
  DETERMINISTIC. Gated in test/audit-sig.test.mjs (90 -> 119 tests; second old twin `git show 085c54d:<root>`,
  CI_STRICT; A1 kill rows <= 10 s, A2 retention with trap-rm mutant teeth, STDIN per-site mutants, A4 ad append
  fail-closed under ulimit -f 32, RMFAIL). Sibling rows moved: allocation-diff E1 / E4 / E5 / R1, audit-g1 redir-in-cd
  / noapp-probe, bytecode-budget-awk TEE / TR_PLAIN, bytecode-budget-diff-boundary A1-gate-raw-name / M-two-loops,
  ext-audit-inl probe tr / MUT_PROBE, inlining-budget-diff probe mutants + -h pin; deopt-diff-boundary A4 ibd pin
  5875cc34 -> 06927a13. Review: r1 REJECTED (2 LITERAL: the trap order; the TMPLEAK row bypassed the runner it
  guards), r2 APPROVED. npm test (private copy with .git + frozen fillers-final, /bin/bash 3.2, quiet lock, host
  PRELIMINARY load1 1.93): 3256 tests, 3244 pass, 0 fail, 12 skip, rc 0, 1754 s.
- b70 G-SIG-1: a SIGINT / SIGTERM / SIGHUP while a tool waits for its driver now ends at once (cross-script audit L1 /
  L5; Q-B66-SIG, Q-B67-STDIN; LEDGER #117). Before, bytecode-budget (bb), deopt-diff (dd) and inlining-budget-diff (ibd)
  died by the signal inside `$( )` or printed `unexpected error (exit 143)` (bash 3.2; `(exit 0)` on bash 5, LEDGER
  #106) and ic-diff printed `interrupted` without the signal; the driver could outlive the tool. Now bb (base_list), dd,
  ic-diff and ibd (run_trace) exit 2 at once (gated bound 10 s, audit-sig A1) with `<tool>: interrupted (SIG<X>)` and
  exactly one `VERDICT NO-VERDICT` line (stderr, and the last two lines of `--out DIR/report.txt`), the driver run is
  killed (SIGKILL on its recorded pid), and the temp files are removed. allocation-diff, bb's per-fn probe runs and
  ibd's bytecode probes run the driver inside `$( )`, so a signal there waits for the in-flight run first and then
  prints the same lines (G-SIG-2 keeps that residual) (closed b71, G-SIG-2). ic-diff's message gains the signal
  name (`ic-diff: interrupted (SIGTERM)`, was `ic-diff: interrupted`). L1: an abort that exits 2 without a `die` (for
  example `sh -c "exit 2"` after the prologue) used to stay silent because the EXIT trap tested `rc -eq 2`; it now
  prints `<tool>: unexpected error
  (exit 2)` and `VERDICT NO-VERDICT`, because `die` sets a DIED flag and the trap tests that flag instead (6 die-in-`$(
  )` sites in the census: common.sh refuse_live; bb RB / RA / RL probe lines; ibd b= / a= probe lines, each `|| {
  DIED=1; exit 2; }`). A signal after FINAL=1 changes nothing. Unchanged by design: bb's base_list keeps `</dev/null`,
  and every other driver run keeps the caller's stdin (`<&0`, Q-B67-STDIN). -h: bb, dd, ic-diff and ibd gain a signal
  paragraph; -h stderr and rc are byte-identical. The paragraph says a signal before the verdict line gives
  `interrupted`; the first draft said "after the verdict line a signal changes nothing", which was false (the `say
  "VERDICT .."` line runs one command before FINAL=1: a signal there gives a second `VERDICT NO-VERDICT`, rc 2), so the
  claim names the FINAL=1 step. Residuals (NITs, not fixed): see LEDGER #117 (e). REPORTED, not gated (coder probes, one
  run per tool x signal x mode): dd / ic / bb / ibd exit 1-8 ms after the signal on bash 3.2, driver pid dead, 1 VERDICT
  line. Golden vs 465881b: --self-test outputs and counts unchanged (ad 83, bb 68, dd 107, ic 81, ibd 89; --fixtures bb
  92, dd 124) except one ic self-test label; fake-node SAME / DIFF / NO-VERDICT runs byte-identical. Tier:
  DETERMINISTIC. Gated in test/audit-sig.test.mjs (90 tests, old twins `git show 465881b:<root>`, CI_STRICT). Sibling
  rows moved: audit-g1 MUT A6 anchor `>>"$base"`, bytecode-budget-stage-boundary row 9 (the bb --self-test temp dir is
  still left behind on SIGINT; the row is pinned to that), and the ic / dd / bb / ibd signal text in the existing rows.
  npm test (private copy with .git, quiet lock): run 1 3212 tests, 3195 pass, 3 fail, 14 skip (the three sibling reds:
  audit-g1 MUT A6 anchor `>>"$base"`, bytecode-budget-stage-boundary row 9, and the spawn-cap S5 raw-cap census on
  test/audit-sig.test.mjs; also moved: the h-exit0 -> h-nodied mutant in allocation-diff.test and ic-diff.test, and the
  final-trap G-SIG A4 / A5 rows); run 2 on the final tree 3213 tests, 3199 pass, 0 fail, 14 skip, rc 0, 1470 s.
- b70 NULLCTL: every tool's own null-control comparison now has a self-test row and a node:test mutant that go red
  when it is turned off, in whole or in part (maintainer report; Q-B70-NULLCTL-WHEN, Q-B70-NULLCTL-SCOPE; LEDGER
  #118). Before, forcing inlining-budget-diff's (ibd) comparison in lib/nullctl.sh false (`if [[ -z "$v" ]] && ! cmp
  -s` -> `if false && ! cmp -s`) left its --self-test at 89 / 89 on 465881b and no test named it, so a build that
  never compared its null runs would still pass. A census of all five tools (disable-mutant on the comparison) found
  the full disable caught for allocation-diff (ad), bytecode-budget (bb), deopt-diff (dd) and ic-diff and SURVIVING
  for ibd, and partial disables surviving: run-2-only on bb, ic and ibd, one side off on ibd; review r1 added more
  survivors (ibd last-run-only, maglev-tier-off, --only-fn-off; bb last-run-only; ic before-side-off), all closed in
  r2. No tool behaviour changes: only --self-test rows are added, so a null-control gap is now a failing self-test.
  --self-test counts now ad 83, bb 69 (--fixtures 93), dd 107 (124), ic 83, ibd 92 (were bb 68 / 92, ic 81, ibd 89).
  node:test MUTANTS: ibd nullctl-off, -before-side-off, -after-side-off, -run2-only, -last-only, -maglev-off,
  -only-fn-off; bb null-control-run2-only and null-control-last-only; ic M-nc-k3 (self-test row 82 NC3) and M-nc-bef
  (row 83 NC4); each red on exactly its rows, and every new row fails on the pre-NULLCTL roots. The mutant "compare
  run k to run k-1" is EQUIVALENT (same verdict for every input), named and not counted as a gap. Golden: only the bb
  / ic / ibd self-test outputs changed; -h byte-identical. Count pins moved in audit-g5, audit-xs,
  bytecode-budget-stage and bytecode-budget-stage-boundary (bb 59 -> 60 without git). The ibd rows use a POSIX-sh fake
  node only. Tier: DETERMINISTIC. npm test (final G-SIG-1 + NULLCTL tree, private copy with .git, quiet lock): 3226
  tests, 3212 pass, 0 fail, 14 skip, rc 0, 1795 s; the 2 skips above b69's 12 are again the audit-g1 BB-opus-1 pair
  (its memoized plain-node truth precondition, no tool involved, read short once; this run was host QUIET, load1 1.57
  -> 1.54, so the cause is not load alone and is unmeasured; LEDGER #117 (c)).
- b69 G-X6: all five roots refuse a newline or a CR in any path the report prints (cross-script audit X6 / L2; Q-B66-X6
  "Fix all five", Q-B68-IBDCR, Q-B68-STAGECWD; LEDGER #116). A path holding an LF or a CR was printed into the report,
  so a directory named `q<LF>VERDICT SAME<LF>z` forged a column-1 `VERDICT SAME` line. Now bytecode-budget (bb),
  deopt-diff (dd), ic-diff, allocation-diff and inlining-budget-diff (ibd) refuse, exit 2, 0 spawns, 0 stdout bytes,
  with `<tool>: <label>: a newline or a CR is not allowed (it would forge report lines)` (the value is never printed)
  and then `VERDICT NO-VERDICT`. Labels: `the cwd`, `--node (resolved)`, `DRIVER (resolved)` (the drivers, and the
  directory they resolve through), `--before / --after / --driver (resolved)` (file mode, and ref mode on the driver;
  lib/stage.sh stage_check; ibd file mode too, Q-B68-IBDCR) and `--out (resolved)` (the name --out resolves to,
  replayed read-only by nl_dir before `mkdir -p`, so a clean-looking `--out slsub/../p` through a symlink is caught).
  The check runs before any spawn or write; in ref mode bb and dd check the cwd BEFORE stage_check, which prints $REPO
  (Q-B68-STAGECWD). Backstops after the mkdir (`--out (resolved)`; ibd also `DRIVER (resolved)` on the resolved driver
  names) catch a name the pre-spawn replay could not foresee (e.g. a path changed between the check and the mkdir: rc
  2, no forge, but spawns already ran; `--out new/../sl/x` prints the clean logical name and is not refused, addendum
  A1). Unchanged: --help and --self-test are byte-identical to 43c4ac5 (12 / 12 golden cases, 36 / 36 files: stdout,
  stderr, rc; bb / dd `--self-test --fixtures` too), and the existing LF literal-check texts stay, except bb's, now
  `DRIVER / --out: a newline is not allowed (it would forge report lines)` (`/ the cwd` dropped: an LF cwd now dies
  with the `the cwd` label). A symlinked cwd or --out with a clean logical name is not refused. Tier: DETERMINISTIC.
  Gated in test/audit-x6.test.mjs (121 tests, 0 todo; rows with old twins on dc4a10c; the review measured every r2 row
  red on the 43c4ac5 roots as well). The test/bytecode-budget-order.test.mjs STCHK mutant anchor is re-anchored to the
  `if` line alone, test/shlib.test.mjs I6f builds its old ibd with the bd0192f lib/common.sh plus the live nl_refuse /
  nl_dir (the whole-file swap lacked them: `nl_refuse: command not found`, exit 2, "unexpected error (exit 127)";
  existing assertions unchanged, plus one that each function is found exactly once), and the
  test/deopt-diff-boundary.test.mjs ibd parity pin moves cf9d27de -> f13f33c2 (LEDGER #114).
- b67 G-XS: the shared option and self-test rules reach inlining-budget-diff (ibd), bytecode-budget (bb) and ic-diff
  (ic) (cross-script audit X1-X5, X7, X8, X15; Q-B66-XS; LEDGER #112-#114). ibd's option loop now takes the shared
  rules: X1 a value option given twice is refused, exit 2, 0 spawns (`inlining-budget-diff: --fn given twice (give one
  comma list)`); this closes L6 (class 1 by consequence): `--fn a --fn b --only-fn` used to judge only b (READ), so a
  change in a alone could end exit 0 SAME, and `--tiers` given twice dropped a tier. X2 an unknown option gets a
  did-you-mean hint (`--run` -> `did you mean --runs?`); the single-dash `-*)` part stays post-1.0. X3 `--self-test` is
  acted on after the loop and refuses any other argument (`--self-test takes no other argument`; it used to run and
  ignore them, rc 0). X5 a blank `--v8-flags` is refused at 0 spawns. X4 the bb and ibd self-tests pass only with oks >
  0 (a self-test whose every check is skipped now fails); the last line is now `self-test: N check(s) ok` (was
  `self-test: all checks passed`). X7 an ibd named `--out` that cannot be created, resolved or written dies with a named
  reason (`--out: cannot create ...`); the 2 spawns of LEDGER #76 stay. X8 bb's `--node-version` refusal text no longer
  says "as `node --version` prints it" (false for a prerelease node): it names a release version and -h says so. X15 the
  bb and ic option banners now say what runs before and after the first spawn (comments only). X11 (Q-B66-X11, DOCUMENT)
  bb -h states that a driver writing bare number lines can move the gate (driver output is trusted), with the census (0
  of 4008 lengths torn inside their digits; 63 of 63 clean lengths followed by `Parameter count`); a rule on that line
  is DECLINED (LEDGER #112). Self-test counts unchanged: bb 68, bb --fixtures 92, ibd 89, ic 81. Judge and measure paths
  are untouched. Tier: DETERMINISTIC. Gated in test/audit-xs.test.mjs (rows with old-root twins at dc4a10c). The
  self-test last line is re-anchored in test/inlining-budget-diff.test.mjs, test/bytecode-budget.test.mjs and
  test/bytecode-budget-stage-boundary.test.mjs; test/ibd-u2.test.mjs F8 / F14 give --fn once (twice is refused first);
  the test/deopt-diff-boundary.test.mjs ibd parity pin moves e297d240 -> cf9d27de (LEDGER #114). Roots:
  bytecode-budget.sh f1070535 -> 00605bfa, src 79073826 -> 3f1502c8; inlining-budget-diff.sh e297d240 -> cf9d27de, src
  61a570cb -> 1cd51eed; ic-diff.sh ea9f4f70 -> bc1349ab, src f8ef611a -> ac8b8de8 (comment only); other 2 roots
  unchanged.
- b66 IC24 ic-diff on node 22 and 24 (Q-B66-IC24, Q-B66-G4REAL, Q-B66-G4TWIN). CI G4 run 42850759205 (f23b6c6): on
  node 22 (v22.23.4) and 24 (v24.22.2), macOS + ubuntu (4 legs), audit-g4 A1 real (:204) and A2 real (:243) ended rc 2
  `code kind outside the allowlist: Builtin,2` (node 26.8.2 green). The tool fails closed as designed (NO-VERDICT,
  never a wrong verdict; LEDGER #83); the defect was the test oracle (V8 14.x only) and node 24 was unnamed. -h: the
  known-limit line now names node 22 and 24 (header text only, src/ic-diff.sh:139; no verdict change). Roots:
  ic-diff.sh 50a6fc34 -> ea9f4f70, src/ic-diff.sh f1568ac8 -> f8ef611a; other 4 roots unchanged; `--self-test` 81.
  Tests: test/ic-diff.test.mjs c2b321b8 -> bbfc17ef (KNOWN_LIMIT_22_24 row; a test row is red on the old root;
  a duplicated or appended old line also fails its once-only asserts); test/audit-g4.test.mjs 23f84cf9 -> 318d3f25: A1 / A2 real fix rows assert rc 0 SAME on
  V8 14.x, else rc 2 NO-VERDICT 'code kind outside the allowlist'; their OLD twins run on every V8 and assert rc 2
  NO-VERDICT 'no IC log'. Teeth MEASURED on node 26.8.2 (V8 14.6): V8_14=false -> A1 / A2 real red; off-14 emulation
  -> 4/4 real rows pass; twins at the cut fix root -> red. audit-g4 35/35 on node 26.8.2. Review r1 REJECTED (a false
  skip reason, Q-B66-G4TWIN), r2 APPROVED. UNPROVEN until the next CI run on the node 22 / 24 legs: the off-14
  branches. Limits and lessons: LEDGER #83, #110, #111.
- CI triage (burst 65, test-only, no tool changed; LEDGER #105, #106): four red rows (three causes) fixed. (a) `bb-fillers A1
  precedence` failed on ubuntu node 26.8.2 (cause READ from the uutils tee source, race not reproduced: its 1 MiB F_SETPIPE_SZ holds the 400 KB pad): the pad now exceeds 2x the pipe max
  and the new row `bb-fillers A1 pad` pins it (fillers 25 -> 26). (b) Q-B65-NODEPRE: audit-g1 rows that pass
  process.version as --node-version skip on a prerelease node (v27.0.0-alpha.0.0.0); a new A4 row pins bb's exit-2
  refusal (audit-g1 64 -> 65). (c) Q-B65-SIGTERM: audit-g2 A3 keeps `(exit 143)` on bash 3.2 and asserts an
  `unexpected error (exit N)` line, one VERDICT and an empty TMPDIR on bash >= 4 (bash 5 prints `(exit 0)`, open limit
  #106, superseded b70 by LEDGER #117; audit-g2 37 tests, 36 pass, 1 skip, unchanged). The bash 5 and uutils branches are UNPROVEN until the next
  ubuntu CI run.
- CI-CAP (burst 68, test-only; LEDGER #115): every cap on one whole `--self-test` spawn is now >= 3x the slowest CI
  spawn (run 42885917245 killed an ibd mutant row at 60187 ms vs 60000): ibd 60000 -> 210000, bb / audit-g5 / audit-xs
  self-test runs 180000 / 210000 / 210000, deopt-diff-boundary 330000, deopt-diff-stage 330000, audit-g2 360000, allocation-diff 630000.

- `bytecode-budget.sh` read any digit run after `Bytecode length:` as a length. awk doubles lose
  precision past 2^53 and bash `(( ))` wraps past 2^63, so diff mode read 2^53 | 2^53+1 as SAME and
  gate mode passed 2^63 and 2^64+1 against `--max mid=6` as WITHIN (exit 0). A length must now have
  1..9 digits (< 10^9: exact in awk doubles and bash `(( ))`; real V8 bytecode lengths are far
  smaller); a longer one is NO-VERDICT (unknown format) in report, gate and diff mode. `--self-test`
  gains a length-cap check (999999999 is a length; 1000000000, 2^53+1 and 0000000006 are not) and a
  diff null-control check per side (run 2 changes on the before or the after side -> NO-VERDICT
  naming that side); `-h` documents that a node version mismatch in diff mode prints
  `<fn>: NO-VERDICT -- node version mismatch: ...` with no before / after prefix (help text, not
  gated; the printed line is pinned by the boundary `--node-version` row and a `--self-test`
  check). Tier: DETERMINISTIC. Gated in `test/bytecode-budget.test.mjs` by 3 length-cap rows (report, gate,
  diff), each with a teeth twin that must be red on 686de5bf (`git show 41720de:bytecode-budget.sh`, skipped
  when git history is absent) and with cap-8 and cap-10 mutants (999999999 must still be a length,
  1000000000 must not), by cap-off / cap-8 / cap-10 rows that must turn `--self-test --fixtures` red, by
  st-M5 and st-M6 self-test mutant rows, and in `test/bytecode-budget-diff-boundary.test.mjs` by the length
  matrix (valid lengths up to 999999999; 10+ digits NO-VERDICT) with an M-no-cap mutant.

- `bytecode-budget.sh` and `deopt-diff.sh`, external-audit group (exit 2 refusals, all before any node
  spawn unless a bullet says otherwise; the scripts are generated from `src/`, root scripts rebuilt):
  - node is resolved ONCE, from the caller's cwd, to one absolute path used for every spawn. A relative
    PATH entry used to be looked up again after the `cd` into each driver's directory, so before and
    after could run different binaries (fail-open). The header `node` field prints that path.
  - `--node` naming a shell builtin or function, a directory or a non-executable file is refused (exit 2):
    "node binary is not a file on PATH (...)" / "node binary is not an executable file".
  - `CDPATH` is unset at the top of both scripts, so no `cd X && pwd` join resolves X through a CDPATH entry.
  - A dash-led path is a name, never an option or OLDPWD: `--node -/node`, a DRIVER `./-driver.mjs` (it
    reaches node as `./-driver.mjs`), `--out -`, `--out -x`. A dash-led `--out` used to end exit 2
    "--out: cannot create" (mkdir read it as options; `deopt-diff.sh` after the `--version` spawn); in
    ref / file mode the stage/ emptiness refusal now sees it (`ls` used to read `-x/stage` as options;
    both tools).
  - `--v8-flags` a `---` flag, `--=1` and `--1x` are refused (each flag must be `--` and a letter).
  - An unwritable `report.txt` (a directory, a read-only file) is refused with "--out: cannot write
    <DIR>/report.txt" before any node spawn. Both tools now refuse each of these with 0 spawns (F2
    closed; `deopt-diff.sh` used to exit 2 only after the `--version` spawn, and `bytecode-budget.sh`
    did not refuse an unwritable empty raw/ in report / gate mode): an absent OUT under an unwritable
    parent, a dangling-symlink OUT, a `report.txt` that is a dangling symlink into a missing
    directory, an existing OUT that is not writable but has a writable `report.txt` and no raw/, an
    empty raw/ that is not writable or not searchable (0000, 0600, 0500, or a symlink to one). An
    unreadable raw/ (0300, or a symlink to one) used to pass the emptiness test: both tools ran it in
    every mode and exited 0, and `bytecode-budget.sh` report / gate mode overwrote a `<fn>.<k>.txt`
    already in it; it is now refused with 0 spawns too. `bytecode-budget.sh`: "--out: <OUT>/raw is
    not readable" / "is not writable". `deopt-diff.sh`: the same readable check, and a walk from
    `raw/before` up to the first existing path (or a symlink, or `.`) that must be a writable,
    searchable directory, else "--out: cannot create <OUT>/raw/before and <OUT>/raw/after (<X> is not
    a writable directory)"; the walk stops at `.`, so a relative `--out` in an unsearchable cwd is
    refused with 0 spawns.
  - A `report.txt` that is a symlink (even one pointing inside DIR; the target stays untouched) is
    refused, both tools: "--out: <DIR>/report.txt is a symlink (refused: the write would follow it)".
  - A `--node` (`bytecode-budget.sh`) or PATH (both tools) directory whose name ends in a newline now
    exits 2 with 0 spawns and no raw `cd:` line, as "node binary: cannot resolve the directory of ..."
    (or "node binary is not an executable file" when the name without its trailing newline is also a
    directory; `deopt-diff.sh` refuses a `--node` with a newline earlier, as "a newline is not
    allowed").
  - Printed joins no longer contain `//`.
  - A `--node` path (every mode) or a DRIVER (driver mode) whose `..` follows a symlink, so that its
    logical and physical paths name different files, is refused with 0 spawns;
    `--out` with such a `..` writes into the directory that was checked and the header prints its
    physical path.
  Tier: DETERMINISTIC. Gated in `test/ext-audit.test.mjs` (205 tests in the file: 65 in the
  `ic-diff.sh` block, 140 in the bb / dd block; 224 after MD-46, 226 after G-FIFO; fake nodes, no V8 run; the first 72 rows (bb 35 /
  dd 37) are red on 8070907's scripts (bb 99790884 / dd db89aba0) except 8 that pin behavior 8070907
  already had: the controls B4B x2, N18 x2 and dd N15, plus N8 x2 and dd N11; the bb N19a control is
  red there). In `npm test`.

- `ic-diff.sh`, external-audit group (exit 2 refusals, all before any node spawn unless a bullet says
  otherwise; the same classes as the bullet above, plus the node / DRIVER resolution rules). F2 is
  closed here too (the F2 bullet below); the "F2 closed" wording above was written for `bytecode-budget.sh`
  and `deopt-diff.sh`.
  - `CDPATH` is unset at the top of the script, so no `cd X && pwd` join resolves X through a CDPATH
    entry.
  - `--v8-flags`: each flag must be `--` and a letter; `---x` and `--=1` are refused ("--v8-flags takes
    flags only (each starts with -- and a letter), got '---x'").
  - A dash-led `--out` is a name: `--out -x` writes `<cwd>/-x` (it used to be read as options by mkdir).
  - DIR/raw must be absent, or an empty directory that is readable (and searchable): an unreadable raw/
    (0300) used to pass the emptiness test; it is now refused, "--out: <DIR>/raw is not readable".
  - A `report.txt` that is a symlink is refused (maintainer decision MD-34), with the same message as
    `bytecode-budget.sh` / `deopt-diff.sh`: "--out: <DIR>/report.txt is a symlink (refused: the write
    would follow it)". An unwritable `report.txt` (a directory) is refused before any spawn: "--out:
    cannot write <DIR>/report.txt"; the write at the point of use is now checked too (same message; it
    used to end "unexpected error (exit 1)" after the two probes), a backstop for a write that races
    the check.
  - node resolution: a bare name is looked up on PATH; a name with a slash is a path and is never looked
    up on PATH (`--node ./node` with node only on PATH: "node binary is not an executable file:
    ./node"); it must pass `-f` and `-x`, else exit 2 ("node binary not found: <name>" for a bare name
    not on PATH). A `-` dirname (`--node -/node`) resolves as `./-`. The resolved directory + name must
    be the same file as the given path (`-ef`): `--node <link>/../node`, where `..` follows a symlink,
    is refused. The header prints the absolute path.
  - DRIVER: a dash-led file name reaches node as `./<name>` (unchanged; the header prints
    `<dir>/-x.js`); `--` is not an end-of-options marker (unchanged; unknown option, exit 2). A DRIVER
    whose `..` follows a symlink is refused, "DRIVER (before): cannot resolve the directory of <path>
    (a symlink before '..'?)".
  - `OUT_L`: raw/, report.txt and the printed `out` line name one directory: the logical path when it
    is the same directory as the given `--out`, else the physical one. `--out <link>/../outd`, where
    `..` follows a symlink and an `outd` also exists at the logical path, used to put raw/ in the
    physical directory and report.txt in the logical one, and printed the logical one.
  - The header `node`, `before` and `after` paths are joined with `${X%/}`, so a node or DRIVER directly
    under `/` prints `/<name>`, not `//<name>`; refusal messages still print `--out` as given (`--out
    DIR/` prints "DIR//raw ...").
  - F2 closed (151985d): `deopt-diff.sh`'s `--out` walk, verbatim, now refuses an OUT whose raw/before and
    raw/after cannot be created (an absent DIR under an unwritable parent, a dangling-symlink DIR, an existing
    unwritable DIR with a writable `report.txt` and no raw/, an empty raw/ that is readable but not writable;
    a raw/ symlink to one is refused earlier by MD-36, "is a symlink"), exit 2 with 0 spawns, nothing written,
    "--out: cannot create DIR/raw/before and DIR/raw/after (<first existing ancestor> is not a writable
    directory)" (before: raw/ 0500 made the 2 probe spawns, `--version` and `--v8-options`, and only then
    exited 2 "--out: cannot create DIR/raw/before and DIR/raw/after").
  Tier: DETERMINISTIC. Gated in `test/ext-audit.test.mjs` (the ic block: fake nodes, no V8 run; the
  F2 pin of the 12fa753 era became N29 "F2 closed", with walk rows N30-N36, N33 a control) and
  `test/ic-diff.test.mjs` (`--self-test` prints "self-test: 72 check(s) ok", 75 after MD-46; checks 64 and 65 are
  the node refusals "node binary is not an executable file: ./nonode" and "node binary not found: nonode", and
  checks 66-72 are the --out walk and the B-four refusals, see the F2 and B-four bullets). In `npm test`.

- `deopt-diff.sh`, `bytecode-budget.sh`, `ic-diff.sh`, external-audit group B-four (exit 2 refusals, all before
  any node spawn, nothing written; the same arms as the `allocation-diff.sh` bullet below):
  - `--v8-flags` refuses, with `_` read as `-` and as prefix matches, every `--require*`, `--import*`,
    `--loader*` and `--experimental-loader*` flag (MD-42); every `--env-file*`,
    `--experimental-config-file*` and `--experimental-default-config-file*` flag (MD-39 / MD-40); and every
    `--eval*` and `--print*` flag (MD-44, MD-47 text: `--eval` / `--print` run code of yours instead of the
    driver; V8's `--print-*` flags print V8 internals into the measured run). `-r` / `-e` / `-p` stay
    refused by the letter gate. In `bytecode-budget.sh` its own `*print-bytecode*` refusal still fires first;
    in `ic-diff.sh` the arms are byte-identical to `deopt-diff.sh`'s and none overlaps the earlier `*log*` /
    `*prof*` arm (census on node v26.8.2: 46 flags hit a new arm, 0 hit both).
  - `--out`: a `raw/` symlink is refused before the `ls -A` check (MD-36; a dangling `raw/` now reads "is a
    symlink", it read "is not empty"); a `report.txt` with another hard link is refused (MD-37;
    `bytecode-budget.sh` guards it with `! -f`, MD-48, so a directory `report.txt` keeps "cannot write");
    a newline in the resolved node path is refused (MD-38).
  - Self-test: `deopt-diff.sh` 84 -> 89 checks, `bytecode-budget.sh` 49 -> 54 (73 -> 78 with `--fixtures`),
    `ic-diff.sh` 65 -> 72 (the walk, MD-36 / 37 / 38 / 40 / 42 / 44).
  Tier: DETERMINISTIC. Gated in `test/deopt-diff.test.mjs` (5 OUT_MUTANTS, one each for MD-36 / 37 / 39-40 /
  42 / 44), `test/deopt-diff-boundary.test.mjs` (the `raw/` symlink rows expect "is a symlink"),
  `test/bytecode-budget.test.mjs` (5 MUTANTS rows, each killing exactly one of checks 50-54),
  `test/ic-diff.test.mjs` (11 mutants M-walk, M-walkL, M-walkd, M36, M37, M38, M40, M42, M42x, M44, M44x, each
  with a revert row) and `test/ext-audit.test.mjs` (205 tests, was 154:
  14 rows per tool for deopt-diff / bytecode-budget, MD36a / b / n, MD37a / c, MD38, ENV, MOD, MOD-r,
  MOD-ok, EVAL, EVAL-ep, EVAL-ok, RET, plus MD38n for both; the ic block 44 -> 65 tests: F2 re-pinned as
  N29, walk rows N30-N36, the same class rows and an ic RET row). In `npm test`.

- `allocation-diff.sh`, external-audit group (exit 2 refusals, all before any node spawn, 0 mktemp, nothing
  written; the same classes as the `ic-diff.sh` bullet above, plus MD-36 to MD-45). The hot body
  (`run_side` and the run loop) is unchanged.
  - `CDPATH` is unset at the top of the script, so no `cd X && pwd` join resolves X through a CDPATH
    entry.
  - `--v8-flags`: each flag must be `--` and a letter; `---x` and `--=1` are refused ("--v8-flags takes
    flags only (each starts with -- and a letter), got '---x'"; was: any `--*`).
  - MD-39 / MD-40: every `--env-file*`, `--experimental-config-file*` and
    `--experimental-default-config-file*` flag is refused, a prefix match with `_` read as `-` ("--v8-flags
    must not set --env-file=x: it loads environment variables or node options from a file (e.g. a
    NODE_OPTIONS preload) into the measured process"; was: accepted; node read the file into the measured
    process).
  - MD-42 / MD-43: every `--require*`, `--import*`, `--loader*` and `--experimental-loader*` flag is
    refused, a prefix match (`--loader=F`, `--experimental_loader=F`, `--require-module`; one arm). Was:
    only bare / `=FILE` `--require` and `--import`. A module of yours, preload or loader, is part of the
    measured process, and a `--require` one runs ahead of the guard's own. `-r` was already refused (as a
    non-flag, by the old `--*` gate) and is not new.
  - MD-44 / MD-45: every `--eval*` and `--print*` flag is refused, a prefix match with `_` read as `-`,
    before any spawn ("--v8-flags must not set --eval=F: it runs code of yours in the measured
    process instead of the driver (node evaluates it; the driver becomes argv and never runs)"). With one,
    node ran that code in the measured process and the driver only became argv, while the head named the
    driver (was: accepted). V8's `--print-*` flags (e.g. `--print-bytecode`) are refused with it; `-e` /
    `-p` were already refused as non-flags.
  - A dash-led `--out` is a name: `--out -x` writes `<cwd>/-x` (it used to be read as options by mkdir).
  - MD-36: a DIR/raw that is a symlink is refused, "--out: <DIR>/raw is a symlink (refused: the writes
    would follow it)". The check comes right after the readable check, so a dangling raw/ now reads "is a
    symlink" (it used to read "is not empty (give a new or empty DIR)", also before any spawn) and a
    symlink to a 0300 directory still reads "is not readable".
  - MD-37 and the `report.txt` rules: a `report.txt` that is a symlink is refused ("--out: <DIR>/report.txt
    is a symlink (refused: the write would follow it)"), an unwritable one before any spawn ("--out: cannot
    write <DIR>/report.txt"), and one with another hard link ("--out: <DIR>/report.txt has another hard link
    (refused: the write would change that file too)"; the DRIVER `-ef` refusal still covers a hard link to a
    DRIVER). The write at the point of use is now checked too (same message; it used to end "unexpected
    error (exit 1)" after the `--version` probe), a backstop for a write that races the checks.
  - The `--out` walk: from DIR/raw/before (DIR/raw/driver with `--zero`) up to the first path that exists,
    which must be a writable, searchable directory, else "--out: cannot create <DIR>/raw/before and
    <DIR>/raw/after (<path> is not a writable directory)" (`--zero`: "... cannot create <DIR>/raw/driver
    (...)"), before any spawn. It used to be refused only after the `--version` probe. The walk stops at
    `.`, so a relative DIR with no existing parent is judged in the current directory.
  - node resolution (`--node`, default `$NODE`, else `node`): a bare name is looked up with `command -v --`;
    a name with a slash is a path and is never looked up on PATH ("node binary not found: <name>" for a bare
    name not on PATH). It must pass `-f` and `-x`, else exit 2 ("node binary is not an executable file:
    <path>"). The resolved path is
    absolute and the head prints it; a `-` dirname (`--node -/node`) resolves as `./-`; the resolved
    directory + name must be the same file as the given path (`-ef`), so `--node <link>/../node`, where `..`
    follows a symlink, is refused. MD-38: a newline in the resolved path is refused ("node binary: a newline
    is not allowed in the resolved path").
  - DRIVER: the directory is resolved with `cd --` and the result must be the same file as the given path
    (`-ef`); a DRIVER whose `..` follows a symlink is refused, "DRIVER (after): cannot resolve the directory
    of <path> (a symlink before '..'?)".
  - `OUT_L`: raw/, report.txt and the printed `out` line name one directory: the logical path when it is the
    same directory as the given `--out`, else the physical one. The header `node`, `before` and `after`
    paths are joined with `${X%/}`, so a node or DRIVER directly under `/` prints `/<name>`, not `//<name>`.
  - `--self-test` 73 -> 76 checks: the new last three are MD-39 (env-file / config-file), MD-42 (module
    loaders) and MD-44 (eval / print).
  Tier: DETERMINISTIC. Gated in `test/ext-audit-alloc.test.mjs` (50 tests, 55 after MD-46; fake nodes, no V8 run;
  each refusal row asserts exit 2, the exact die line once, 0 spawns, 0 mktemp and 0 new entries; on
  73508a2's `allocation-diff.sh` 42 are red and 8 are controls that pin behavior it already had; on the
  fixed script all 50 are green) and `test/allocation-diff.test.mjs` (200 tests, 206 after MD-46, 208 after CI on
  Linux; `--self-test` prints "self-test: 76 check(s) ok", 78 after MD-46). `test/death-signature.test.mjs` lists
  the new file among the await-free spawnSync files. In `npm test`.
- All 5 tools (`allocation-diff.sh`, `bytecode-budget.sh`, `deopt-diff.sh`, `ic-diff.sh`,
  `inlining-budget-diff.sh`), Q-F2a (G-FINAL): on macOS `/bin/bash` 3.2 most `set -u` aborts (not inside
  `$( )`; an unbound variable) reached the EXIT trap as rc 0, so every tool exited 0 (fail-open).
  The trap (`lib/prologue.sh`) now maps any exit without `FINAL=1`, rc 0 included, to 2 NO-VERDICT, and runs
  `set +e` first so a closed stderr cannot turn it into exit 1 (the old trap gave 1 = a DIFF
  verdict). Planned exits are unchanged.
  All 5 roots differ only in the prologue hunk (prologue 7a186909 -> 722e01f6; roots allocation-diff
  27366cf9, bytecode-budget 6fde4a26, deopt-diff ea79be87, ic-diff d111a75a, inlining-budget-diff
  b5c4990c). Tier: DETERMINISTIC. Tests: new `test/final-trap.test.mjs` (63 rows: trap anchor, A1 per root
  with old-trap twins, A2 bash 3.2 lane + host row, stderr-closed rows, A3 exit-0 lint with must-fail
  rows, A5), re-anchored bb-sb M-trap-off and ibd trap-ignores-final, the dd-boundary ibd parity row now
  hunk-scoped, `test/death-signature.test.mjs` SYNC_FILES gains the new file. Bash 5 (Linux CI): the
  stderr-closed twin was observed green on CI run 42301178926 (4 ubuntu-latest legs, bash 5.3.9). Reviews: B1
  .handoff/evidence/b45-gfinal/REVIEW-r1.md REJECTED (1 LITERAL test-comment blocker, folded into B2; the
  code hunks clean), then .handoff/evidence/b45-gfinal-b2/REVIEW-r1.md APPROVED;
  report .handoff/evidence/b45-gfinal/REPORT.md
  (local, untracked).

- G-SHLIB (Q-SHLIB-A2 "Copied classifier"; dd audit argon 2026-11-07, A1a / A1b / A2; CLASS 1 = FIX under
  Q-AUDIT-RUBRIC), bytecode-budget + deopt-diff file mode (b48): three shared-lib fail-opens closed. A1a: a
  `--before` reached through a symlink before `..` (`ext/L/../trace.txt`) read as untracked because `is_tracked`
  took its directory logically; it now uses `cd -P` + `pwd -P` (lib/tracked.sh). `STAGE_ABS_B` and `STAGE_ABS_A`
  must now also be `-ef` the given file; else exit 2 "--before: cannot resolve the directory of FILE (a symlink
  before '..'?)" (same for `--after`; the header would name a decoy path). A1b: a relative link inside a symlinked
  directory (argon: `frz -> a/b`, `a/b/F -> ../m/F`) escaped the repo; `resolve_links` now joins it onto the
  physical directory (lib/common.sh). A2: `live_tops` ran each `git rev-parse --show-toplevel` as `2>/dev/null ||
  true`, so a git error read as "no top" (a broken repo around cwd / --after passed, exit 0 SAME). New `top_of`
  (lib/common.sh) copies `is_tracked`'s classifier word for word (outside a repo = rc != 0 with a "(or any " first
  line, or "false"; only "true" goes on to `--show-toplevel`); any other git answer dies in the MAIN shell: exit 2
  "--before: git failed while checking whether FILE is tracked (<git's first line>)". New refusals, all exit 2
  before any node spawn or write (bb / dd): the two "cannot resolve the directory of" lines, and that git line for
  the work tree around the current directory, `--after` or `--before`. Behaviour change: a broken repo
  (safe.directory "dubious ownership", a bad config, a corrupt index) around cwd, `--after` or `--before` now
  refuses EVERY bb / dd file-mode run; a `--repo` git cannot read still exits 2 earlier with "--repo is not a git
  work tree: DIR". Spawn budget: refuse_live 6 git spawns when cwd, `--before` and `--after` are all outside a repo,
  +1 per in-repo dir; top_of 1 git outside a work tree, 2 inside (ref mode and the hot path unchanged; 14 golden
  vectors byte-identical before / after). Coverage: bb and dd fixed; inlining-budget-diff gets A1b and A2 through
  `lib/modes.sh` `refuse_live` (its `resolve_links` and `live_tops`), its A1a stays OPEN (its own logical
  `is_tracked`; D-4a lead); ic / alloc never call `refuse_live`. `-h` of bb and dd: the git-error clause names the
  work tree around cwd / `--after` / `--before` and the `--repo` exception; the Refused list gains the
  symlink-before-`..` line. Roots: deopt-diff ea79be87 -> 08281215, bytecode-budget 03f88d58 -> c24c851b; ic-diff
  d111a75a -> e921bfb1, allocation-diff 27366cf9 -> e7ae2068 and inlining-budget-diff (b5c4990c -> a9bf15d3) differ
  only in lib text; inlining-budget-diff.sh keeps its parity pin 740da13b (hunk-scoped putBack, no re-pin). Tests:
  `test/deopt-diff-stage.test.mjs` +22, `test/bytecode-budget-stage.test.mjs` +22 (rows R1-R6 on both tools, each
  red with exit 0 SAME on the 5e570f0 root, and controls (a) / (b) that pass on both roots; mutants drop-P, drop-P +
  resolve_links, drop `--before` / `--after` -ef, top_of die -> return 1, live_tops wrapped in a subshell), new
  `test/shlib.test.mjs` (14 tests: drift gate for the copied classifier, ibd A1b + A2 rows, a resolve_links mutant,
  spawn count and retention), `test/deopt-diff-boundary.test.mjs` +1 G-SHLIB putBack teeth row (A4 parity rows now
  put back the 6 G-SHLIB hunks too), `test/inlining-budget-diff.test.mjs` 2 mutant anchors retargeted (no-after-top,
  rel-link-unresolved; same check names). Argon (audit/2026-11-07-deopt-diff): "3 RED / 3 GREEN" on the new dd (A1a,
  A1b, A2 green; A3, A4, A5 remain, out of scope); 6 RED on the 5e570f0 dd. `npm test`: 1980 tests, 1978 pass, 0
  fail, 2 skipped, stderr empty (final tree, private copy with .git, node v26.8.2). Proven on macOS bash 3.2.57 /
  git 2.54 locally; Linux CI: observed green on CI run 42332588363 (ubuntu, bash 5). Tier: DETERMINISTIC. Reviews:
  .handoff/evidence/b48-shlib/REVIEW-X-r1.md REJECTED (1 LITERAL: the new `-h` clause was false for `--repo`), r2
  (appended in REVIEW-X-r1.md) APPROVED; REVIEW-Y-r1.md (tests) APPROVED (local, untracked).

- G-M3HOST (tests), `test/tracked.test.mjs`: M3's expected kills are measured from the host git's first line.
  CI run 42301178926 (on 5e570f0) was red on all 8 legs from one row, "A3 mutant M3": "M3 killed rows: none": the
  `missing` fixture (a .git file `gitdir: /nonexistent/...`) prints "fatal: not a git repository: (null)" on
  local git 2.54 but another first line on CI's git, so M3 (drops "(or any " from the no-repo match) killed
  nothing there. The live roots still died on `missing` (fail-closed): a host-text test bug, not a code bug. New
  ERR case `gitdir` (GIT_DIR=/nonexistent/trk-gt-nowhere -> "fatal: not a git repository: '<path>'"), in
  ERR_CASES, so every A1 row of the 4 roots and the ibd known-gap rows cover it; `firstLine(c)` measures each ERR
  case's rev-parse rc + first line with the harness env, M3's expected kills are computed from those lines, every
  line is a `t.diagnostic`, and the teeth floor requires gitdir in M3's target set. Every A3 row: killed-rows
  diagnostic, then the unmutated-root loop, then the deepEqual. A PATH-first git wrapper that rewrites the
  `missing` line reproduces CI locally (old test red "killed rows: none"; new test 73 / 73). Tier:
  DETERMINISTIC. Reviews: b48-m3 r1 REJECTED (1 LITERAL stale count), r2 APPROVED. Local `npm test` 1921 tests,
  1919 pass, 0 fail, 2 skip; observed green on CI run 42332588363 (8 / 8); CI git 2.56 prints
  'fatal: gitfile does not point to a valid repository: <path>' for `missing`.

- G-DDAWK (dd audit argon 2026-11-07, A3 / A4 / A5; Opus + Fable reviewers; A3 CLASS 1, A4 / A5 CLASS 2: FIX),
  deopt-diff + ic-diff (b50): three awk defects closed. A3 (DEOPT_AWK): the tails of a trace record were read
  greedily, so text glued after a record's `]`, or a CR, `[` or `]` inside a bailout reason, could pass as a
  clean record. The bailout tail after the code tier must now hold exactly one `]`, at the end, and no `[` or CR
  (else X "bailout: after code tier"); the completed-compiling tail after `(target ...)` must hold exactly one
  `]`, at the end, and no `[` or CR (else X "completed compiling: after target"); a bailout reason with a CR, `[`
  or `]` is X "bailout: CR or bracket in the reason". Each X record makes the function NO-VERDICT. The `-h`
  D-record line now names "no tab, CR, `[` or `]`". A5 (TIER_AWK): a `@@LITE-MARK` line is never taken for the
  `;;; deoptimize at` position line of a pending deopt (a marker line glued to `;;; deoptimize at` text used to
  be swallowed as the position). A4 (`judge()`, deopt-diff AND ic-diff): the awk that picks the first X record
  ended with `exit`; under `pipefail` a record well past 64 KiB (pipe buffer + awk read buffer) made `printf` die of
  SIGPIPE, so the run ended "unexpected error" and lost the reason (in deopt-diff, also the tier section). The
  awk now drains its input (`/^X / && !n++ { print substr($0, 3) }`). This is consistent with the Q-NIGHTLY
  flake; it is NOT proven to be its cause (the race was not reproduced on macOS, 0 / 3000; the deterministic
  big-input form was). Self-test counts unchanged (dd 99, 116 with fixtures; ic 76). Tests:
  `test/deopt-diff.test.mjs` +28 end-to-end rows (13 A3 rows and 9 per-clause revert variants, the A4 row and
  its revert, 2 A5 rows and 2 reverts); new `test/judge-drain.test.mjs` (10 tests, 5 per root: a line-level
  harness that runs each root's judge() extraction line under `set -euo pipefail`: a small-record control, a 2-X
  control (the first X record wins), a 200000-line record for 20 cycles, a keep-last mutant that must fail the
  2-X row, and the `git show bd0192f:` build that must fail the big record, which skips when bd0192f is
  unreachable and is fatal under CI=true); `test/death-signature.test.mjs` SYNC_FILES += judge-drain. Measured:
  review r2, `node --test test/deopt-diff.test.mjs` in the head-r2 overlay, 184 / 184 pass, 441 s (load ~34; a
  deterministic, untimed run, one run). Tier: DETERMINISTIC. Reviews: .handoff/evidence/b50-ddawk/REVIEW-r1.md
  REJECTED (2 LITERAL doc-truth items, the `-h` line), REVIEW-r2.md APPROVED (local, untracked).

- G-SHL3 (bb / dd audit B2b / B2c / B3 / N1; B2a documented), bytecode-budget, deopt-diff,
  inlining-budget-diff (b50-b52): four refusal gaps closed on the cold path, before any spawn. B2b: `refuse_live`
  followed only the directory of `--after`, so a SYMLINKED `--after` whose target sat in the live repo
  (a hard link of a tracked file, reached through the link) went unseen. `live_tops` now resolves the chain of a
  symlinked `--after` in `$( )`, its status checked in the current shell, and adds the toplevel around its END's
  directory; an unresolvable chain (a race: the kernel followed it, the walk cannot finish; a loop, a dangling
  link or an unenterable directory is "not found" first, "--after not found" / "--before not found") is exit 2
  "--after: cannot resolve its symlink chain: FILE", and on `--before` the same race is exit 2 "cannot resolve
  the directory of P (a link in the symlink chain of ARG)" (0 spawns). resolve_links' `readlink` now takes `--`.
  B2c (widened): `--after`'s own name joins the hard-link candidate names, so a hard link of a tracked file
  under `--after`'s name is refused. Residual: a hard link under another name or in a subdirectory stays
  undetected (accepted, documented). B3: an unwritable (or unsearchable) existing OUT is refused before any
  spawn or write, exit 2 "--out: cannot create DIR/stage (DIR is not writable)"; before, report.txt was
  truncated and raw/before + raw/after created, then the run died in stage_write. N1: the fallback `is_tracked`
  (lib/common.sh) is physical (`cd -P`, `pwd -P`, `--` on dirname / basename) like lib/tracked.sh, and
  inlining-budget-diff now includes lib/tracked.sh, so ibd gets the A1a / A1b classification too. ibd also gains
  `unset CDPATH` before its prologue (blocker fix, review r1), as the other four tools have. A `-`-led dirname
  gets a `./` prefix at the three `cd` joins on the refuse_live path (resolve_links, both `is_tracked` defs),
  because bash reads `cd -- -` as OLDPWD even after `--`. Not changed here (ruled, moved to ibd U2; done there, see U2):
  devino's `stat` `--`, resolve_links' `readlink || die`, `dirname` `--` in refuse_live, ibd's `cp "$f"` `--`. B2a (an
  intermediate hop of the symlink chain is not checked) is a documented class-3 limit. No hot body changed.
  Tier: DETERMINISTIC. Tests: new rows in test/shlib.test.mjs, test/tracked.test.mjs, test/build.test.mjs,
  test/bytecode-budget-stage.test.mjs, test/deopt-diff-stage.test.mjs; test/deopt-diff-boundary.test.mjs ibd
  parity gains the G-SHL3 hunks.
  Measured: b52 local `npm test` 2079 tests, 2077 pass, 0 fail, 2 skip (node v26.8.2, macOS bash 3.2, one run,
  before the test-only D1t fix and the docs-only `-h` edit). Real-Linux behaviour is UNVERIFIED locally
  (emulated with BASH_ENV + PATH shims for bash >= 4.4 and GNU / uutils tools); CI will show it. Reviews:
  .handoff/evidence/b50-shl3/ REVIEW-r1.md REJECTED (DESIGN), REVIEW-r2.md REJECTED (DESIGN: a devino `--`
  voided 3 existing mutants; maintainer ruled Q-SHL3-R3 "Revert A4"), REVIEW-r3.md APPROVED after one test-only
  literal fix (local, untracked).

- G-BBAWK (bb audit B1a / B1c / B4a; B1b documented), bytecode-budget, inlining-budget-diff (b50-b52): three
  parser gaps closed, one trust limit documented. B1a (COUNT_AWK, two rules): a `[generated bytecode for
  function: ` header found after column 1 of a line counts bad (the rule runs first, in `substr($0, 2)` form, so a
  second header glued onto a column-1 header line counts bad too), and a `Bytecode length:` line with no header
  line right above it counts bad. Either shape used to hide a length from the gate. Both count under the existing
  "not followed by 'Bytecode length: N'" reason. They only ever add bad counts, so a verdict can only move toward
  NO-VERDICT: fail-closed by construction (reviewer measurement, one run, not a gate: 1500 seeded adversarial traces, 0
  violations). B1c: both probe branches pipe the driver output through `tr '\000' '?'` before the awk (tee comes
  before tr, so raw/ keeps the NUL), so a NUL glued into a header or a length line no longer cuts the record at
  the NUL on a NUL-truncating (BSD) awk, which hid the text after it (a NUL-clean awk never cut it). B4a
  (LIMITS_AWK, lib/v8probe.sh; bb and ibd REPORTED limits): a `/^  --/` reset ends a limit
  header that had no default, so an unrelated flag's header cannot lend its `default:` to a limit. B1b
  (documented): driver output is trusted; a driver that prints V8 header text can forge a result (-h line).
  Tests: self-test rows R-a..R-d (4 new, 68 ok, 92 with --fixtures); new test/bytecode-budget-awk.test.mjs (25
  rows); 5 new mutants in test/bytecode-budget.test.mjs; test/deopt-diff-boundary.test.mjs ibd parity gains one
  more put-back hunk (A4 pin 740da13b stays); self-test count pins and the M-prefix-match anchor updated.
  Tier: DETERMINISTIC. Measured: b52 local `npm test` 2110 tests, 2108 pass, 0 fail, 2 skip (node v26.8.2,
  macOS bash 3.2, one run, before the T1 test-only fix). Real-Linux awk / uutils behaviour is UNVERIFIED locally
  (emulated NUL-clean awk; CI will show it). Reviews: .handoff/evidence/b52-bbawk/REVIEW-r1.md REJECTED (2
  test-only LITERAL), re-review APPROVED; engine clean (local, untracked).

- CI (env-strip cap), test/env-strip.test.mjs (b53): the ic real rows of `runTool` get `IC_REAL_CAP` 600000 (the other 14
  tool runs keep `TOOL_CAP` 120000), and every tool run is capped with `killSignal: 'SIGKILL'`. Run 42458559718 failed `E5 ic
  real node` at the old cap on hosted macOS node 22 and 24; the row is slow there, not hung (finished ic real rows 27-93 s on
  those legs, REPORTED, four CI runs; the cause of that slowness is not known). The message's "killed by SIGPIPE" is
  explained: bash defers ic-diff's TERM trap until its foreground step ends, and the trap then writes to the stderr pipe
  `spawnSync` has already closed, so SIGTERM could not bound a hung step (LEDGER #73). Test-only, no script changed.

- G-FILL-DD (dd audit argon 2026-11-07, A6 / Fable N2 / dd TIER_AWK; b54), deopt-diff: the REPORTED tier
  section now reads a `[completed compiling` line as a compile only under the same tail rule as the verdict
  records (one closing `]` at the end, no second `[`, no CR); a line with trailing text ending in `]` no
  longer moves the "ops until TURBOFAN_JS" line. Tier section only: verdict and exit code are unchanged.
  `dirname` / `basename` of the staged drivers take `--` (inert in shipped use: staged mode makes OUT
  absolute, so the gate is lexical); one `-h` wording fix ("; and a hard link" -> "; a hard link"). Root
  script rebuilt from `src/`.

- Tests (b53, test-only): five mutants that reviews of G-BBAWK and G-SHL3 recorded as surviving are now killed.
  test/bytecode-budget-awk.test.mjs (25 -> 40 rows): a glued header without `want = 0` (scenario G0), orphan `Bytecode
  length:` lines with no digits (O1 / O2 / O3), and a behaviour row for the probe's `tr '\000' '?'` on a NUL-truncating awk
  (E5), which only source anchors caught before. test/shlib.test.mjs (+2): the `-e` of the B2b guard, on a dangling
  --after. test/bytecode-budget-stage.test.mjs (+4): the `-x` of the stage preflight. Tier: DETERMINISTIC. Real Linux
  bash 5 / uutils unverified locally (NUL-clean awk emulated). Review: approved (local, untracked).
- Tests (b54, test-only): test/bytecode-budget-awk.test.mjs (40 -> 44 rows) gains scenarios C1 and O4 (a
  10-digit length, 0000000006, as a header's length and as an orphan), each with a live row and a mutant row,
  for the good rule's `length($3) <= 9` cap and for the orphan rule having no cap; the shlib I7em and
  stage R10 / R11 mutant rows now pin the die each mutant ends in. Tier: DETERMINISTIC.
- Tests (b54, test-only): test/deopt-diff-fillers.test.mjs (19 tests): TIER_AWK compile-tail guards (a
  second `[`, a CR, a mid `]`, T6 row 2 closed with `]`) on the shipped root against `git show 96e7712:`,
  with one mutant per guard in src and root, and a lexical row for `--` on the staged-driver dirname /
  basename lines, with its must-fail control. test/deopt-diff-stage and -live strip the NODE_* env as
  test/deopt-diff does (harness only, no gate). The M-cwd mutant anchor followed the `--` edit. Tier:
  DETERMINISTIC.
