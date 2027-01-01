# @zakkster/lite-utils

> Twelve standalone CLIs for V8 diagnostics: eight of them bash tools that compare two JS builds through V8's own
> traces -- bytecode length, deopts, inline caches, inlining decisions, young-GC counts, object shapes, compiled code
> size, the costly operations of the optimized graph -- one bash tool that audits what importing a module does to the
> process, one bash tool that compares the live object counts two drivers hold at exit, one node tool that measures
> steady-state on-heap bytes per op, and one bash runner (`suite-run`) that runs the seven driver-pair tools over every
> pair a package declares and keeps each report as a baseline. Every verdict fails closed.

[![npm version](https://img.shields.io/npm/v/@zakkster/lite-utils.svg?style=for-the-badge&color=latest)](https://www.npmjs.com/package/@zakkster/lite-utils)
[![sponsor](https://img.shields.io/badge/sponsor-PeshoVurtoleta-ea4aaa.svg?logo=github)](https://github.com/sponsors/PeshoVurtoleta)
[![npm unpacked size](https://img.shields.io/npm/unpacked-size/@zakkster/lite-utils?style=for-the-badge)](https://www.npmjs.com/package/@zakkster/lite-utils?activeTab=code)
[![npm downloads](https://img.shields.io/npm/dm/@zakkster/lite-utils?style=for-the-badge&color=blue)](https://www.npmjs.com/package/@zakkster/lite-utils)
[![npm total downloads](https://img.shields.io/npm/dt/@zakkster/lite-utils?style=for-the-badge&color=blue)](https://www.npmjs.com/package/@zakkster/lite-utils)
[![node](https://img.shields.io/node/v/@zakkster/lite-utils?style=for-the-badge)](./package.json)
![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)
[![license](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)

## The V8 diff kit the ecosystem was missing

You changed a hot function. Did its bytecode grow? Did it start to deopt? Did an inline cache go megamorphic? Did
TurboFan stop inlining a callee? Did it start to trigger young-generation GCs? Did an object's shape or elements kind start to change? Did its compiled machine code grow?
Did its optimized code gain an allocation, a call or a write barrier?
Does it still hold more objects when it ends? Each of these is a question V8 will
answer in its own trace output (for live objects:
in a heap snapshot), but reading two traces by eye does not scale and a flaky comparison is worse than none.

`lite-utils` is eleven self-contained command-line tools, one per question: ten bash scripts and one node script
(`alloc-per-op`, described in its own section). Eight of the bash tools run your driver file on ONE node binary, under
V8 trace flags, reduce the trace to a normalized multiset, compare it between two builds, and end with a `VERDICT`
line and an exit code. One more bash tool, `import-audit`, audits ONE module instead (CLEAN / DIRTY / NO-VERDICT).
Another, `heap-count-diff`, runs two drivers and compares the live objects per constructor at exit, read from a heap
snapshot (SAME / DIFF / NO-VERDICT).
Anything a tool cannot establish is `NO-VERDICT` (exit 2), never a guess.

A twelfth command, `suite-run`,
is a runner and not a tool (its own section): it decides nothing itself. It runs the seven
driver-pair tools (`heap-count-diff` and `ir-diff` are not among them)
over every before / after pair a package keeps under `bench/lite/`, stores each tool's report body as
that package's baseline, prints what moved, and exits with the worst per-run status.

Install (version 1.9.0), three ways:

```bash
# 1. from the npm registry
npm i -D @zakkster/lite-utils

# 2. straight from the git repository (an instruction; it works once the repository is public)
npm i -D git+https://github.com/PeshoVurtoleta/lite-utils.git

# 3. copy one root script into your project and run it with bash (a root never sources anything at run time)
cp node_modules/@zakkster/lite-utils/bytecode-budget.sh tools/ && bash tools/bytecode-budget.sh -h
```

(Way 3 copies one tool. The runner `suite-run.sh` copied alone finds no tools: it needs the scripts of the tools its
pairs name (at most the seven driver-pair tools) in its own directory, or `--tools DIR`.)

After an npm install the twelve commands are `allocation-diff`, `alloc-per-op`, `bytecode-budget`, `code-size-diff`,
`deopt-diff`, `heap-count-diff`, `ic-diff`, `import-audit`, `inlining-budget-diff`, `ir-diff`, `shape-diff` and
`suite-run`, run as `./node_modules/.bin/<name>` or `npx <name>`.

Quick-start: report the bytecode length of one function. Save this as `driver.mjs`:

```js
function add(a, b) { return a + b; }
let s = 0;
for (let i = 0; i < 1000; i++) s = add(s, i);
```

```bash
./node_modules/.bin/bytecode-budget --fn add driver.mjs
```

Output (one run of the root script on node v26.8.2, bash 3.2.57, macOS arm64, 2026-11-12; the paths are that
host's, and the byte count is a node v26.8.2 value, not a constant):

```text
bytecode-budget  node v26.8.2  /opt/homebrew/bin/node  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)
driver  /tmp/b76p6-coder.ALDGJ6/qs/driver.mjs
mode    report  runs 2  v8 flags --no-flush-bytecode --print-bytecode --print-bytecode-filter=<fn>
limits  TurboFan small<=30 (<=75 if a HeapNumber may cross) single<=460 | Maglev eager (greedy small)<30 small<=27 single<100

  add: 1 match(es): 6
    6 bytes: within every limit
  add: REPORTED -- 1 match(es), not gated

VERDICT REPORTED
```

Report mode ends `VERDICT REPORTED` (exit 0) when it could read the length, `VERDICT NO-VERDICT` (exit 2) otherwise.

Step-by-step recipes, from one line per tool to a measuring program for a whole module:
[RECIPES.md](https://github.com/PeshoVurtoleta/lite-utils/blob/main/RECIPES.md) (in the repository, not in the npm package).

---

## Table of contents

- [Why this exists](#why-this-exists)
- [What you get](#what-you-get)
- [bytecode-budget](#bytecode-budget)
- [deopt-diff](#deopt-diff)
- [ic-diff](#ic-diff)
- [inlining-budget-diff](#inlining-budget-diff)
- [allocation-diff](#allocation-diff)
- [shape-diff](#shape-diff)
- [code-size-diff](#code-size-diff)
- [import-audit](#import-audit)
- [heap-count-diff](#heap-count-diff)
- [ir-diff](#ir-diff)
- [alloc-per-op](#alloc-per-op)
- [suite-run](#suite-run)
- [CLI reference](#cli-reference)
- [Composability](#composability)
- [Design notes (a collapsed block at the end of Composability)](#composability)
- [Design decisions worth knowing](#design-decisions-worth-knowing)
- [Testing](#testing)
- [Known limits](#known-limits)
- [What this is not](#what-this-is-not)
- [Ecosystem](#ecosystem)
- [License](#license)

---

## Why this exists

A performance regression in a hot function rarely shows up as a failing test. It shows up as a function that got a few
bytes of bytecode longer and fell out of the inlining budget, a call site that went polymorphic, an optimization that
now bails out, or a loop that now allocates enough to trigger young-generation GCs. V8 reports every one of these, but
only through trace flags whose output is noisy (addresses, ids, timing) and changes between node versions.

These tools do the unglamorous part: they run the driver under the right flags on one pinned node binary, normalize the
trace, compare the two builds as an order-free multiset, and repeat the runs so that any run-to-run change in the answer is
caught by a null control and reported as `NO-VERDICT` instead of a false `DIFF`. They are plain bash plus POSIX
awk (alloc-per-op: plain node), with no runtime dependency, so a script can be copied into any repository.

---

## What you get

| Tool | Question | Modes | Verdict words | Tier |
|------|----------|-------|---------------|------|
| `bytecode-budget` | How long is the bytecode of these functions? (with `--context`: context slots, NoCell stores, registers) | report, gate (`--max`), `--diff` (driver, ref, file), `--context` on report and diff | REPORTED / WITHIN / OVER; SAME / DIFF; NO-VERDICT | DETERMINISTIC |
| `deopt-diff` | Which deopts and dependent-code invalidations did these functions have, before vs after? | driver, ref, file, `--ablate`, `--self-test` | SAME / DIFF / NO-VERDICT | STATISTICAL on a user driver |
| `ic-diff` | In which state did their inline-cache sites end? | driver, `--report` (one driver) | SAME / DIFF / NO-VERDICT; OK / NO-VERDICT (report) | STATISTICAL on a user driver |
| `inlining-budget-diff` | Which inlining decisions did TurboFan and Maglev make? | driver (ref / file: lite-signal shaped) | SAME / DIFF / NO-VERDICT | STATISTICAL (budget report: REPORTED) |
| `allocation-diff` | How many young-generation GCs in a marked window? | diff, `--zero` gate, `--ablate` | SAME / DIFF; ZERO / NONZERO; NO-VERDICT | script logic DETERMINISTIC; user verdict STATISTICAL |
| `shape-diff` | Did the shapes, elements kinds or field representations of these functions' objects change, before vs after? | driver, `--self-test` | SAME / DIFF / NO-VERDICT | `--self-test` DETERMINISTIC; a verdict on a user driver STATISTICAL, REPORTED only |
| `code-size-diff` | How many bytes of native code did V8 compile for these functions, per tier, before vs after? | diff (default), `--report`, `--self-test` | SAME / DIFF / NO-VERDICT; OK / NO-VERDICT (report) | fixtures and `--self-test` DETERMINISTIC; live lanes EXACT (DETERMINISTIC) on the repro-table nodes; a verdict on a user driver STATISTICAL; sizes REPORTED |
| `import-audit` | What does importing this one module do to the process: globals, prototypes, handles, listeners, env? | one module, `--self-test` | CLEAN / DIRTY / NO-VERDICT | verdict DETERMINISTIC; young GCs REPORTED only |
| `heap-count-diff` | How many live objects per constructor does each driver still hold at exit, before vs after? | two drivers, `--self-test` | SAME / DIFF / NO-VERDICT | script logic DETERMINISTIC; a verdict on a user driver STATISTICAL, REPORTED only |
| `ir-diff` | Which allocations, calls, deopt checks and write barriers does the TurboFan code of this function hold, before vs after? | diff (default), `--report`, `--self-test` | SAME / DIFF / NO-VERDICT; OK / NO-VERDICT (report) | DETERMINISTIC |
| `alloc-per-op` | How many on-heap bytes does one op of this lane allocate, steady state? | table, gate (`--max`), A/B (`--tol`), `--self-test` | PASS / FAIL; SAME / DIFF; NO VERDICT | `--self-test` DETERMINISTIC; a verdict on a user lane STATISTICAL |
| `suite-run` (a runner, not a tool) | What moved across every before / after pair a package declares, per tool, against the stored baseline? | two-driver and staged pairs, `--self-test` | SAME / DIFF / NO-VERDICT (the worst of its runs) | runner logic DETERMINISTIC; a verdict on a real pair STATISTICAL, REPORTED only |

The tiers are the suite's verification tiers. DETERMINISTIC: the result does not depend on timing and is gated in
`npm test`. STATISTICAL: the result follows tier-up and GC timing, so a comparison on your driver is never gated here
and should be run on a quiet host. REPORTED: a table the tool prints, a measurement and not a law.

Every run of the ten bash tools that reaches a verdict ends in a `VERDICT <v>` line on stdout. Exit codes: 0 = SAME /
WITHIN / REPORTED / ZERO / OK (code-size-diff, ic-diff and ir-diff report) / CLEAN (import-audit), 1 = DIFF / OVER / NONZERO /
DIRTY (import-audit), 2 = NO-VERDICT or a refused argument. `alloc-per-op` has its own
verdict words and exit codes (its section below). The runner `suite-run` ends its stdout with `VERDICT SAME`,
`VERDICT DIFF` or `VERDICT NO-VERDICT`, and exits 0 / 1 / 2 with the highest status of its runs; a refusal writes
`VERDICT NO-VERDICT` to stderr and exits 2 (its section below).

---

## bytecode-budget

The bytecode LENGTH of named functions on one node binary: a report, a gate against per-function maxima, or a diff of
two drivers (or of one module at two git refs, or of a frozen copy and the live file). With `--context` it also reads
each function's context slots, NoCell context stores and registers.

```bash
bytecode-budget.sh [opts] --fn LIST DRIVER                                   # report
bytecode-budget.sh [opts] --context [--slots] --fn LIST DRIVER               # report + context
bytecode-budget.sh [opts] --max fn=N[,fn=N] --node-version vX.Y.Z DRIVER     # gate
bytecode-budget.sh [opts] --diff --fn LIST DRIVER_BEFORE DRIVER_AFTER          # diff
bytecode-budget.sh [opts] --diff --fn LIST --out DIR --driver FILE --before-ref REF --after-ref REF --module REL
bytecode-budget.sh [opts] --diff --fn LIST --out DIR --driver FILE --before FILE --after FILE
# each --diff form also takes --context [--slots]: context and registers are then compared too
```

- **Gate.** Every function named in `--max` must have a length `<=` its maximum. The maxima record the node version they
  were taken on (`--node-version`, required); a different `node --version` is `NO-VERDICT` before any probe, never a
  failure. Exit 0 `WITHIN`, 1 `OVER`, 2 `NO-VERDICT`.
- **Report.** Exit 0 `REPORTED`, or 2 `NO-VERDICT`. The limit values it prints are this binary's, a measurement of that
  binary.
- **Diff.** The length multisets of each function in the two builds are compared (more than the length with
  `--context`, below); exit 0 `SAME`, 1 `DIFF`, 2 `NO-VERDICT`. Ref mode reads `--module` at two git refs; file mode
  takes a frozen copy as `--before` and the live file as `--after`.
- **Context** (`--context`, report and diff). Each matched function gets one more line, `len`, `ctx` (slots of the
  function context its body creates), `nocell` (its NoCell context stores, with `distinct` targets), `reg` (Register
  count), `frame` (Frame size) and `star16` (its Star rN instructions with N >= 16); `--slots` adds the store targets
  as `depth:slot`. In a diff the verdict compares (len, ctx, nocell, reg), not the length alone: `SAME -- identical
  (len, ctx, nocell, reg) multiset` (with nocell `-`: `identical (len, ctx, reg) multiset (nocell -: not read)`), or
  `DIFF -- changed: <col>(<before values>-><after values>)` in the order len, ctx, nocell, reg, which names a column
  only when its own multiset differs; when none does the line reads `changed: pairing (every column's multiset is
  equal; the tuples differ)`. `distinct`, `frame`, `star16` and `slots` are printed and never compared between the
  sides. nocell reads `-`, never 0, on a node with no NoCell opcodes or a V8 version outside the census, and one NOTE
  line in the head says which. `--context` is refused with `--max` and with `--self-test`; `--slots` goes only with
  `--context`. It costs one more spawn (`<node> -p process.versions.v8`). Exit codes are unchanged. A function with a
  context this mode does not count (for example `with`) reads `NO-VERDICT`; `-h` lists every reason. A function that
  only calls eval directly is counted.
- **Limits of `--context`.** ctx counts the function context only: the size of a block context is not in the bytecode.
  A context that grows shows in ctx only for the function that owns it, if that one is in --fn. A function that only
  uses that context reads the same ctx. Its len can change when a slot number needs a wide operand on one side, a
  context between the two appears or goes away, or a variable it uses turns from var to let / const or back (reg can
  move then too). On node 26 / 27 its nocell can change when the context passes --function-context-cells-max-size.
  nocell is a static hazard count: it makes no claim that the cell path never allocates. reg does not show a
  short-Star loss when Register count is already past 16. star16 is report-only: no value of it sets the verdict or
  the exit code.
- **Matching** is exact and counts every function with that name (same-name functions, class and object methods); each
  one is gated. `read` never matches `reader`.
- **Function names, and other threads.** V8 prints a function name raw, line breaks included, so a name can hold text
  that looks like V8's own lines. A function whose body directly holds a function with a line feed in the name V8
  prints (a quoted method or property name, not a computed key, or a name V8 infers, as in
  `o['a\nb'].f = function ..`) reads `NO-VERDICT`: rename that function or property. A Worker that writes to stdout
  while V8 prints can tear a listing: the function then reads `NO-VERDICT` too, except that a line holding only a number
  can be read as the length. Known limit: a name V8 prints in the constant pool only (on node 22 and 24 every name) is
  not refused when its first line ends in `>`; if its lines also keep V8's order, it adds a match that does not exist
  (LEDGER #251).
- **Tier: DETERMINISTIC.** Bytecode length does not depend on tier-up timing; any run-to-run change is `NO-VERDICT`;
  with `--context` a run-to-run change of any printed column is `NO-VERDICT`.
  The gate is pinned to one node version, so a stored maximum is only meaningful for the node version it names.

Example: `--context --diff` on LiteSignal `createRegistry`, at two commits (645f4b6 before, fa1bae4 after), two drivers
with the same bytes. The head and the `bytes:` lines are cut here:

```
  createRegistry: before 1 match(es): 2181
  createRegistry: after  1 match(es): 2211
  createRegistry[1/1] before len=2181 ctx=118 nocell=174(distinct=118) reg=47 frame=376 star16=122
  createRegistry[1/1] after  len=2211 ctx=123 nocell=182(distinct=123) reg=47 frame=376 star16=122
  createRegistry: DIFF -- changed: len(2181->2211),ctx(118->123),nocell(174->182)
    before=1 after=0  2181 ctx=118 nocell=174 reg=47
    before=0 after=1  2211 ctx=123 nocell=182 reg=47
VERDICT DIFF
```

REPORTED: 2 identical live runs, 2026-12-13, node v26.8.2, darwin arm64, load1 2.69. `reg` is the same on both sides, so
the `changed:` list does not name it.

---

## deopt-diff

The deoptimizations of named functions, before vs after, on one node binary: per function, the multiset of its deopt
and dependent-code invalidation records (code tier, kind, reason).
With `--ablate`, the two sides are one driver run without and with one V8 flag.

```bash
deopt-diff.sh [opts] --fn LIST DRIVER_BEFORE DRIVER_AFTER     # driver mode: two drivers, one verdict
deopt-diff.sh [opts] --fn LIST --out DIR --driver FILE --before-ref REF --after-ref REF --module REL   # ref mode
deopt-diff.sh [opts] --fn LIST --out DIR --driver FILE --before FILE --after FILE                     # file mode
deopt-diff.sh [opts] --fn LIST --ablate FLAG DRIVER           # ablate mode: one driver, without and with FLAG
deopt-diff.sh --self-test [--fixtures DIR]
```

- **Verdict.** Exit 0 `SAME`, 1 `DIFF`, 2 `NO-VERDICT` (NO-VERDICT > DIFF > SAME over every function).
- **Invalidations.** V8 prints `[marking dependent code ... for deoptimization, reason: R]` when a change elsewhere
  (to a prototype or a field, for example) makes optimized code invalid, also when that code is not on the stack and no
  deopt follows. Each such line of a named function is a record. It counts in the verdict and in the null control and,
  when its count differs, prints as `before=<n> after=<m>  [<fn>@<KIND>] dep-invalidate (<reason>)`.
  - An invalidation of code on the stack gives this record and a `deopt-lazy ((unknown))` deopt.
  - A `MAGLEV` record is dropped only when the same event also marks `TURBOFAN_JS` (node 22: `TURBOFAN`) code of the
    same function, for the same reason, with a higher opt id: that newer code had replaced it, and a full GC can remove
    its line (LEDGER #243, #252).
  - An invalidation with no optimized compile of the function in run 1 reads `NO-VERDICT`.
- **Ablate mode (`--ablate FLAG DRIVER`).** It answers questions like: does switching inlining off change the deopts of
  this function? It runs ONE driver in two legs: `base` (the script's own flags and `--v8-flags`) and `ablated` (the
  same, then `FLAG` as the last V8 flag). Each leg is judged as driver mode judges a side, with the same `NO-VERDICT`
  reasons. Then, per function, the run-1 deopt and invalidation records of the two legs are compared: equal is `SAME`
  (exit 0), different is `DIFF` (exit 1). The compiles are printed and not compared.
  - One reason is also a compared state. A function with no optimized compile in run 1 of ONE leg, when the other leg
    has no `NO-VERDICT` reason, counts on the uncompiled leg as one record,
    `[not compiled: inlined only or never optimized]`, and the function is `DIFF` (e.g. a function that is only ever
    inlined on `base` and gets its own code under `--no-turbo-inlining`). On both legs, or beside another reason, it
    stays `NO-VERDICT`.
- **FLAG (`--ablate`).** It is `--no-<bool>` for a flag this node has on by default, or `--<integer flag>=N`, with N a
  canonical decimal (a minus sign is allowed) in the range of the flag's type and not the default. Everything else exits
  2: a bool that is off by default switched on, a float or maybe_bool flag, a no-op, a flag `--v8-flags` already sets,
  or one that `--v8-flags` would refuse. `--ablate` does not go with a ref or file pair, and takes exactly one DRIVER.
- **The node is asked (`--ablate`).** A node can accept a flag in silence and keep the old value. So before any measured
  run the tool checks that the node took it, and else exits 2 with
  `--ablate FLAG has no effect on this node: --v8-options shows <value> with it` (or `with and without it`, e.g. when
  `--v8-flags` holds an alias of FLAG).
- **What `SAME` means (`--ablate`).** `SAME` is NOT proof that FLAG does nothing, or that the optimization is unused. It
  means FLAG changed nothing this tool measures in this window on this node. The window may run a tier the flag does not
  govern (e.g. Maglev code under `--no-turbo-escape`). A flag that is listed as asked and still changes nothing is not
  refused: it can read `SAME`, or `NO-VERDICT` where nothing is optimized at all (e.g. `--no-turbofan` under
  `--v8-flags --jitless`). A flag that moves full GCs (e.g. `--max-semi-space-size=1`) can change the invalidation
  records although no invalidation changed, because a full GC can remove marking lines.
- **Cost and files (`--ablate`).** At the default `--runs 3` the tool starts node 9 times, or 10 with `--v8-flags`
  (driver mode: 8). With `--out` the raw run files are in `raw/base` and `raw/ablated`.
- **Function names.** V8 prints a function name raw, line breaks included, so a name can hold text that looks like a
  trace line. These read `NO-VERDICT` for every `--fn` (LEDGER #253): a compile line that is cut or holds ` (sfi = `
  twice, a line starting with `[` inside a bailout record, and a `[bailout end.` line with no open record. So a line
  feed in the name V8 prints for any function it optimizes, named in `--fn` or not, reads `NO-VERDICT`: rename that
  function. A name set by a computed key is not in the trace and is not refused.
- **Limits** (`-h`, "Not detected", has the full list).
  - A full GC between tier-up and the invalidation can remove every marking line of a function the driver does not use
    after it (seen on Node 22, 24, 26 and 27), so a pair where only one side collects can read DIFF, and one where both
    collect can read SAME. Keeping the function and the object it reads reachable to the end of the driver
    avoids both (measured on Node 22, 24 and 26).
  - On Node 22 every dependency group prints the same reason (`code dependencies`), so switching between two groups on
    the same code reads SAME.
  - A deopt or an invalidation of an inlined function counts only for the compiled function named on the trace line, its
    caller.
  - Two closures of one source function, one on `MAGLEV` and one on `TURBOFAN_JS` code, invalidated by one event, can
    read SAME: the trace does not tell them apart.
  - A `worker_threads` Worker's records count as the main thread's: the trace has no thread id.
  - A name that forges a complete, balanced begin / end pair inside a bailout record, or that brings the whole end of
    the only kind of line V8 prints it in, is not excluded.
- **Wasm.** A whole bailout head of Wasm code (`type: Wasm`) is skipped and not counted. Any other line that starts
  with V8's Wasm bailout text or ends as a Wasm head ends reads `NO-VERDICT`, also Wasm text glued after other output.
  A Wasm function name is printed raw: one crafted form (the name closes its own head, writes whole forged records and
  opens a new whole Wasm head) is accepted and its records count; a real name that holds `[` or `]` (C++ `operator[]`,
  Rust `<[T]>`; V8's own `wasm-function[N]` is read) is refused, so such a program keeps reading `NO-VERDICT`.
- **Tier.** On a user driver the verdict is STATISTICAL (deopts follow tier-up timing; run it on a quiet host).
  `--self-test` and `--self-test --fixtures DIR` (recorded traces) are DETERMINISTIC. The tier section it prints is
  REPORTED and never moves the exit code.
- **Controls.** The repository carries a must-DIFF and a must-SAME driver pair that force tier-up with
  `--allow-natives-syntax`, so the control runs deterministically in `npm test` (ROADMAP S-8). The repository also
  carries a second pair, `l9-p5-proto.mjs` and `l9-p5-nomut.mjs`, for a dependent-code invalidation that only the before
  side has.

---

## ic-diff

The inline-cache states of named functions, before vs after, on one node binary: per function, the multiset of its IC
sites (kind, key, final state). With `--report`: one driver, one line per logged IC site.

```bash
ic-diff.sh [opts] --fn LIST DRIVER_BEFORE DRIVER_AFTER     # driver mode: two drivers, one verdict
ic-diff.sh [opts] --report --fn LIST DRIVER                # report mode: the state of every logged site of one driver
ic-diff.sh --self-test
```

- **Drivers only.** Two drivers, or one with `--report`. There is no ref or file mode.
- **Verdict.** Exit 0 `SAME`, 1 `DIFF`, 2 `NO-VERDICT`. Report: 0 `OK` (every function has a site with feedback, and all
  runs agree), 2 `NO-VERDICT`; report mode never exits 1. A megamorphic site is a result, not a failure.
- **What a report lists.** `<file>:<line>:<col>  <IC kind>  <key>  <state>`, the last state V8 logged for each site. A site
  without a log line is not in the list: code that never ran, a load that ran only before V8 gave the function its
  feedback, or a read that shares its V8 feedback slot with another read of the same name on the same variable (only the
  read that missed is logged, so the state on a line can be older than the slot's). So `OK -- 5 site(s)` means 5 logged
  sites, not that the function has only 5. All functions of one name share one list (LEDGER #281).
- **Tier.** On a user driver the verdict is STATISTICAL (IC states follow warm-up, GC and tier-up timing);
  `--self-test` is DETERMINISTIC.
- **Node 22 and 24.** The tool always ends `NO-VERDICT` there (a code-kind numbering table that is V8 14.x only), by
  design, never a wrong verdict (LEDGER #83). V8 15.6 (node 27 alpha) shares the V8 14.x code-kind numbering (the
  CODE_KIND_LIST of V8 `src/objects/code-kind.h` is identical at 14.6.202.34 and 15.6.75.25), so the tool gives
  verdicts there; only the nightly exercises prerelease nodes, the CI matrix does not (LEDGER #128).
- **Function names.** A function is the asked one only when its whole name is the `--fn` name and V8 logs a file as its
  script (`/...` or `file:///...`): a route handler named `get /users` is not `get`. In releases up to 1.7.0 it was read
  as `get`, which could give a wrong `SAME` or `DIFF` (LEDGER #261). V8 writes function names into its log as they
  are, so a comma or a line break in the name of ANY function of the program ends in `NO-VERDICT` for every `--fn`:
  rename that function or leave it out of the driver.

---

## inlining-budget-diff

The TurboFan and Maglev inlining DECISIONS for named functions, before vs after, plus a budget report. Decision lines
are normalized, tagged with the compile unit they were made in, and compared per tier as a multiset.

```bash
ME=m0 inlining-budget-diff.sh [opts] DRIVER_BEFORE DRIVER_AFTER      # driver mode (any project)
inlining-budget-diff.sh [opts] --before-ref REF --after-ref REF       # lite-signal: builds from git refs
inlining-budget-diff.sh [opts] --before FILE --after FILE             # lite-signal: two Signal.js files
```

- **Driver mode** works on any project; name the functions with `--fn LIST` (default: `$ME`, else `m0`). The ref and
  file modes are lite-signal shaped: the driver imports `./Signal.js` and the tool stages `Signal.js` and `Watch.js`.
- **Tiers.** `--tiers LIST` takes `turbo,maglev` (default both). With `maglev` in the list, one fixed probe script runs
  first on the same node and `--v8-flags` (+1 node run per invocation; a `--tiers turbo` run costs +0), and the maglev
  tier gives a verdict only when this V8's Maglev trace names the probe's callee exactly twice. Else it is
  `NO-VERDICT` and its driver runs are skipped: on node 22 the probe does not tier up (Maglev is off by default); on
  node 24 (V8 13.6) and node 27.0.0-alpha (V8 15.6) the trace does not print non-small eager inlines; node 26 passes
  (REPORTED: live probe cuts 2026-12-02, macOS arm64, 5 runs per node, host PRELIMINARY). Use `--tiers turbo` on
  node 22, 24 and 27.0.0-alpha. On node 24 the default tiers therefore end exit 2 `NO-VERDICT` (1.3.1 read `SAME` /
  `DIFF` there while blind).
- **Verdict (per tier).** Exit 0 `SAME`, 1 `DIFF`, 2 `NO-VERDICT`. A run with no decision line naming the function and
  no completed compile of it is `NO-VERDICT`, never "identical".
- **Tier.** The verdict is STATISTICAL (inlining follows tier-up timing); the budget report is REPORTED and is never
  part of the verdict. A real comparison is never part of `npm test`; only `--self-test` is gated, and there is no live
  control for this tool.
- **Artifacts.** `--out DIR` is always kept (default `$OUTDIR`, else `$TMPDIR/inl-diff-<timestamp>`); a rerun after a
  refusal needs a fresh `--out` (LEDGER #76, #80).

---

## allocation-diff

Young-generation GC EVENT COUNTS inside a marked window of a driver, one driver against another (diff), one driver
against none (`--zero`), or one driver without and with one V8 flag (`--ablate`), on one node binary.
Counts, never bytes.

```bash
allocation-diff.sh [opts] DRIVER_BEFORE DRIVER_AFTER     # diff mode: SAME / DIFF
allocation-diff.sh [opts] --zero DRIVER                  # gate mode: ZERO / NONZERO
allocation-diff.sh [opts] --ablate FLAG DRIVER           # ablate mode: SAME / DIFF
allocation-diff.sh --self-test
```

- **Exit.** 0 `SAME` / `ZERO`, 1 `DIFF` / `NONZERO`, 2 `NO-VERDICT` (with `--zero`, a young GC in every run is `NONZERO`
  even when the counts or kinds differ from run to run; a young GC in some runs only is `NO-VERDICT`). With `--ablate`,
  0 is `SAME` and 1 is `DIFF`.
  A GC that lands between the guard's last profiler stop and the exit fence `@@LITE-MARK gcn` (count = trace + d,
  d within the guard's window match and within the GC lines after the fence) is accepted and REPORTED with the line
  `  <side>: run <k> guard count <c> = trace <g> + <d> GC line(s) after the exit fence (window <delta>)`
  (it can stand above a `NO-VERDICT` from a later run or check). Any other excess stays `NO-VERDICT` (exit 2, fail
  closed), now with
  `trace lost <d> GC line(s) in run <k> (guard count <c>, trace <g>, window <delta>, after the fence <a>)` or
  `trace lost <d> GC line(s) in run <k> (guard count <c>, trace <g>, window match a tie)`; the plain
  `(guard count <c>, trace <g>)` form stays for delta 0 (LEDGER #138).
- **fd 3.** The guard owns fd 3 and writes one `<count> <delta>` line there; a driver that writes to it or closes it
  reads `no guard count` (so does an old one-field line). A `fork()`ed child's fd 3 is the IPC channel, so its guard
  writes none while that channel is open, and a driver that forks reads `@@LITE-MARK gcn given twice`.
- **ZERO** means less than one semi-space (1 MB) of young allocation in the window, not zero bytes. The tool pins a
  1 MB semi-space for every run. `--zero` prints `NONZERO -- young GC(s) in the window in every run (young per run
  <y1>,<y2>,..)` when every run has a young GC but the runs' young multisets differ (exit 1).
- **Driver contract.** The driver marks the window with `fs.writeSync(1, '@@LITE-MARK start\n')` and the matching `end`
  marker, written after warm-up; never use `console.log` or `process.stdout` in the driver, and never make stdout
  non-blocking. A cold window over-reports.
- **Ablate mode (`--ablate FLAG DRIVER`).** It answers questions like: is it escape analysis that keeps this window free
  of garbage? It runs ONE driver in two legs: `base` (the script's own flags and `--v8-flags`) and `ablated` (the same,
  then `FLAG` as the last V8 flag). Each leg is judged as `--zero` judges its driver: no young GC in any run is `ZERO`,
  a young GC in every run is `NONZERO`, in some runs only is `NO-VERDICT`. Only the two classes are compared: equal is
  `SAME` (exit 0), different is `DIFF` (exit 1). The counts are printed (REPORTED) and not judged: 3 GCs against 300 is
  `SAME`.
- **FLAG.** It is `--no-<bool>` for a flag this node has on by default, or `--<integer flag>=N`, with N a canonical
  decimal (a minus sign is allowed) in the range of the flag's type and not the default. Everything else exits 2: a bool
  that is off by default switched on, a float or maybe_bool flag, a no-op, a flag `--v8-flags` already sets, or one that
  `--v8-flags` would refuse. `--ablate` does not go with `--zero`, and takes exactly one DRIVER.
- **The node is asked.** A node can accept a flag in silence and keep the old value (e.g.
  `--no-enable-allocation-folding`). So before any measured run the tool checks that the node took it, and else exits 2
  with `--ablate FLAG has no effect on this node: --v8-options shows <value> with it` (or `with and without it`, e.g.
  when `--v8-flags` holds an alias of FLAG).
- **What `SAME` means.** `SAME` is NOT proof that FLAG does nothing, or that the optimization is unused. It means FLAG
  did not change the class in this window on this node. The window may run a tier the flag does not govern (e.g. Maglev
  code under `--no-turbo-escape`), or V8 may remove the same allocation in another way. An ablation can move the result
  either way (switching inlining off can remove an allocation). A flag that another flag makes void without changing its
  listed value (e.g. `--no-turbofan` under `--v8-flags --jitless`) is not seen, and can read `SAME`.
- **Cost and files (`--ablate`).** At the default `--runs 5` the tool starts node 13 times, or 14 with `--v8-flags`
  (diff mode: 12; `--zero`: 7). With `--out` the raw run files are in `raw/base` and `raw/ablated`.
- **Example (`--ablate`).** Save this as `window.mjs`. It drops the object on purpose, because the question is whether
  escape analysis removes it.

  ```js
  import fs from "node:fs";
  function hot(i) { const p = { a: i, b: i + 1 }; return (p.a + p.b) | 0; }
  function run(n) { let acc = 0; for (let i = 0; i < n; i++) acc = (acc + hot(i)) | 0; return acc; }
  let sum = 0;
  for (let k = 0; k < 3000; k++) sum = (sum + run(100)) | 0;
  fs.writeSync(1, "@@LITE-MARK start\n");
  sum = (sum + run(300000)) | 0;
  fs.writeSync(1, "@@LITE-MARK end\n");
  if (sum === 7) fs.writeSync(2, "");
  ```

  ```bash
  ./node_modules/.bin/allocation-diff --ablate --no-turbo-escape window.mjs
  ```

  One run on node v26.8.2 (macOS arm64, 2026-12-24) ended with these lines, exit 1. The counts depend on the node
  version:

  ```text
  ablate  --no-turbo-escape  (node default: --turbo-escape)

    base: run 1 young 0, old 0 in the window; 9 GC line(s) before the fence, 7 after end; young per run 0,0,0,0,0
    ablated: run 1 young 11 [Scavenge x11], old 0 in the window; 31 GC line(s) before the fence, 8 after end; young per run 11,11,11,11,11
    DIFF -- ablation changed the window: base ZERO -> ablated NONZERO

  VERDICT DIFF
  ```

  `DIFF` here means: as written, the window has no young GC (`ZERO`). With escape analysis off, the short-lived object
  is allocated and there are young GCs (`NONZERO`).
- **Tier.** The script logic is DETERMINISTIC (`--self-test`, 146 checks); a verdict on a user driver is STATISTICAL,
  and REPORTED only (this repository has no statistical host).
- **Not detected.** Young allocation under one semi-space in the window, large-object and old-space allocation, and an
  allocation TurboFan scalar-replaces (that is correctly not an allocation).
  The window match (Q = the guard's 2nd GCProfiler, R = a 3rd started right before the exit fence) has residuals
  (LEDGER #138 (j)): R1 a GC between R's start and the gcn write (its line before gcn) plus a lost line or a GC the
  guard counts twice (its 1st and 2nd profiler), plus any line after gcn, reads as an accepted window GC; R2 an R-only
  record whose key equals Q's last pre-window keys, unique in both lists, reads as a window GC (an accept also needs a
  count fault); R3 a window GC whose key differs between Q and R reads delta 0 and is refused; R4 a window GC whose
  fence printed no other GC line before gcn still reads the p = 0 `NO-VERDICT`; R5 a window GC whose key equals a
  fence GC's reads NV and is refused; R6 after `process.exit()` before `beforeExit` delta reads 0 and a window GC is
  refused.

---

## shape-diff

The object shapes of named functions, before vs after, on one node binary: per function, the multiset of its
shape-instability events (map deprecation / reconfiguration, elements-kind transitions, field-representation
generalization), each attributed to the function that owns it.

```bash
shape-diff.sh [opts] --fn LIST DRIVER_BEFORE DRIVER_AFTER     # driver mode: two drivers, one verdict
shape-diff.sh --self-test
```

Installed, the same call is `./node_modules/.bin/shape-diff --fn mk before.mjs after.mjs`; each driver defines and calls
the function `mk` (name the functions to compare with `--fn`).

- **Driver mode only, no `--stable` mode.** There is no ref or file mode (Q-SD-KEEP (a)); it is a standalone bash
  tool that diffs two runs of two drivers. `--fn LIST` (comma-separated short names; `--fn=LIST` also works) is
  required. An empty value for any value option (`--fn`, `--runs`, `--node`, `--v8-flags`, `--out`) is refused at its
  argv position (`<opt> must not be empty`). `--runs N` is 1-2 decimal digits, 2..20 (default 3): `09` is 9 and `024`
  is refused in your spelling. Run 1 vs runs 2..N of the same side is the null control, as in the other diff tools. An
  unknown option gets a did-you-mean hint (`--outt` -> `(did you mean --out?)`; `--zz` gets none).
- **A blind spot: a single cold call to `Array.prototype.push(1.5)` emits no trace line.** V8 prints nothing for it, so a
  driver whose only difference is one such call reads `SAME` (REPORTED: 0 trace lines on darwin arm64, node v22.23.5 /
  v24.22.3 / v26.8.2 / v27.0.0-alpha.0.1.0; `-h` states the same limit). Call the function enough times for V8 to
  generalize in a place it does print (see the warm-up bullet) before trusting a `SAME`.
- **Exit.** 0 `SAME`, 1 `DIFF` (the attributed shape-instability multiset differs for at least one `--fn` function),
  2 `NO-VERDICT` (a refusal, a trace parse error, a null-control failure, missing execution evidence, a target
  Transition whose map has no map-details line, `tier-up differs (optimized-frame key set)` or `tier-up differs
  (interpreted key set)` while the interpreted multisets are equal, or unattributed instability that changed while the
  attributed sites looked `SAME`). Precedence over every function: `NO-VERDICT` > `DIFF` > `SAME`. Every run that
  reaches a verdict ends in a `VERDICT <v>` line, like the other bash tools.
- **Owner.** Each event is keyed to an owner: `user:<fn>`, `node:<fn>`, `Builtin:*`, `other:<fn>` or `NONE`. A delta
  that no `--fn` function owns (a node-internal frame, a non-target helper, `Reflect.deleteProperty`, `splice`) never
  produces a `DIFF`: if the attributed sites look `SAME` it turns the verdict into `NO-VERDICT` naming the owner
  (Q-SD-OWNER (a), Q-SD-UNATTR (a)).
- **Classes.** A `ReplaceDescriptors` map line is `MAP_REPLACE` for every reason, target and non-target, except a
  reason-`MapCreate` line whose (owner, source site) has exactly 1 hit in a run: it is not counted (the literal-map
  cache fill; execution evidence is kept); >= 2 hits count (C-21, Q-B113-F1). A target `[reconfiguring]` line is a
  `RECONF` verdict record, so a changed one reads `DIFF`; a non-target one is unattributed (C-22). `map-move` lines (GC
  compaction) are followed, not refused: a map keeps its elements kind at its new address, a malformed one is
  `NO-VERDICT` `map-move does not parse`, and `--stress-compaction` runs are readable (C-30, Q-B113-F2). A `--fn` name
  defined at more than one location in a run (a same-named function at another path) reads `NO-VERDICT` `ambiguous
  target function '<fn>' defined at >1 location in run 1` (M3), except a class whose other locations are its own
  field initializers: that class reads as one target (the class-window; audited V8 12.4, 13.6, 14.6, 15.6 only, any
  other V8 reads `NO-VERDICT` `class-window not audited for V8 <x.y>`; group-boundary checks run on V8 13.6+
  (node 24+) only, on 12.4 the class body is one span). Every ambiguous line (a plain function's too) ends with
  `(class-window: <reason class>: <reason text>)`. Optimized-frame hits fold into the first interpreted
  site of the same function / kind / detail (C-23). A `DIFF` report also prints a differing unattributed delta
  (REPORTED; the verdict stays `DIFF`).
- **Transitions.** Normal monomorphic Transition / InitialMap counts are REPORTED by default; `--include-transitions`
  puts them in the verdict (Q-SD-TRANS (a)). A constructor field add, or a `push` that moves the elements kind, can
  read `SAME` or `NO-VERDICT` in default mode: check a field-added commit with `--include-transitions`.
- **Guard and warm-up.** A function with no evidence (an optimizing compile of it, or an attributed map / shape event)
  reads `NO-VERDICT`, not `SAME`: a clean array or arithmetic function run too few times shows nothing. Warm it up,
  e.g. 20000 calls (nominal; one research run on v26.8.2, not reproduced here).
- **The traced tier.** The tool runs the driver with `--no-sparkplug --no-node-snapshot` added to its trace flags (not
  node's default tier config), and `--v8-flags` refuses any `*sparkplug*` flag. A default-tier A/B of the research prototype (not the shipped root) on node 24.22.3 /
  26.8.2 (darwin arm64, 2026-11-24, QUIET host) gave the same verdicts (REPORTED); no user function ran in a Sparkplug frame in
  that default-tier arm, so verdicts with user code in baseline frames are not covered. The call count at which a helper
  gets inlined can still differ from a default run.
- **Node.** node >= 22 (`engines.node`): a `--version` that does not parse as `v<major>.<minor>.<patch>`, or a major
  below 22, exits 2 after the one `--version` spawn, before `--v8-options` and before any write. The record formats
  were captured on node 22, 24, 26 and 27 (v22.23.5 / v24.22.3 / v26.8.2 / v27.0.0-alpha.0.1.0) and the self-test
  replays them without a real node. A hosted probe of the research prototype (run-probes.sh, 27 assertions; not the shipped
  root) ran 27 / 27 ok on ubuntu node 22 / 24 / 26 x default GNU Awk 5.3.2 / gawk / mawk 1.3.4 and on macOS node 26 x
  BSD awk / gawk (REPORTED, one dispatch, run 45521613713).
- **Tier.** On a user driver the verdict is STATISTICAL (shape events follow warm-up and tier-up timing) and REPORTED
  only, never gated here (S-5); `--self-test` is DETERMINISTIC: 319 rows, no real node. Rows 41-44 replay real
  captures of node 22, 24, 26 and 27 (the golden MAP and SHAPE records, the excerpt vs the excerpt minus its
  `map,Normalize` line -> exit 1 DIFF naming the removed MAP_NORMALIZE record, `Point` SAME). Rows 45-53 are the
  audit-fix rows (M1 MAP_REPLACE, M2a, M2b RECONF, M3, M4 fold and tier-up, M7, M8, M12), row 54 the interpreted key
  set, rows 55-58 the MapCreate single-hit rule and `map-move`. Rows 59-314 (since 1.3.1) are the class-window rows:
  59-226 and 238-271 the `CW<n>` cases (202 rows, mostly class identity and the tokenizer's `/`, line-separator and
  number-dot readings, plus heritage and header cases), 227-237 `CWN1`-`CWN11` (among them audited and unaudited
  V8, two targets, code-source-info pairing; row 237 uses rows of a real node 26.3.1 log), 272-311 the 40 `CWA`
  canned logs with pinned outcomes (36 AMBIGUOUS, 4 ONE), 312-314 `CWB1`-`CWB3` (the heritage tripwire, its
  control, the escape exact match).
  Rows 315-319 hold names in V8's own trace form (refused, or read whole).
- **`--out DIR`** keeps `DIR/report.txt` and `DIR/raw/<side>/run.<k>.{log,out}`. A trailing `/` or `/.` is stripped
  before the symlink check, so `lnk/` and `lnk/.` are refused like `lnk`; a deeper form such as `lnk/sub/..` is not
  checked (`--out` is not a security boundary). A driver under a directory named `-` resolves as `./-/...` and never
  runs `cd -`. Refused with exit 2: a symlink `--out`
  DIR, a symlink or hard-linked `DIR/report.txt`, a non-empty `DIR/raw`, a CR or LF in an option name (the label is
  `option name`; the other bash tools say
  `unknown option`), and a driver inside `--out D` that is `D/report.txt`.
- **Not detected.** A single cold `push(1.5)` (above), a shape change with no trace line, and anything that happens
  only outside the traced tier. See Known limits.

---

## code-size-diff

The compiled native CODE SIZE of named functions per V8 tier, from V8's `--log-code` records, on one node binary: per
target, the multiset of (function, tier, size) of its compiled code, before vs after (diff mode, the default), or the
per-tier sizes of one driver (report mode).

```bash
code-size-diff.sh [opts] --fn LIST DRIVER_BEFORE DRIVER_AFTER     # diff (default): two drivers, one verdict
code-size-diff.sh [opts] --report --fn LIST DRIVER                # report: the per-tier sizes of one driver
code-size-diff.sh --self-test
```

Installed, the same call is `./node_modules/.bin/code-size-diff --fn hot before.mjs after.mjs`; each driver defines and
calls the function `hot` enough times to compile it (name the functions to compare with `--fn`).

- **What it catches.** Code the bytecode length cannot show: a changed Maglev / TurboFan result for the same source.
  A `DIFF` means the machine code changed, not that the function's source did: an edit outside its
  body (module scope, or the class's field layout) can move it; the cause is UNVERIFIED.
- **`--fn LIST` (required).** Comma-separated targets, each a name or `name@path-suffix` (e.g.
  `get,hot@lib/x.mjs`). The suffix is `<driver>` or a relative path of `/`-separated components, none empty, `.` or
  `..`, with no `@`, backslash or TAB; it is matched at a component boundary against each side's normalized script path
  (`<driver>`, or the path relative to that side's driver directory), so it picks one script when a name is compiled in
  two. Refused with exit 2 before any node spawn (C-2, C-3): an empty entry (stray comma), a bad suffix, an exact
  duplicate, and a name given both bare and as `name@suffix`; `name@s1,name@s2` are two targets. A bare name compiled
  in more than one script reads `NO-VERDICT` `ambiguous function name`, naming the scripts.
  The whole name counts, and V8 must log a file as the function's script: a function named `hot /x` is not `hot`. A
  comma, a TAB or a line break in the name of ANY function of the program ends in `NO-VERDICT` for every `--fn` (LEDGER
  #261).
- **`--tiers LIST`.** A subset of `turbo,maglev,sparkplug,ignition`; an empty, duplicate or trailing-comma list is
  refused. The default is `turbo,maglev` when this node's `--v8-options` shows `--maglev` on by default, else `turbo`
  (node 22: Maglev off); an unreadable default exits 2 before any trace run. The OSR keys `maglev-osr` / `turbo-osr`
  ride with their base tier. A tier you LIST that neither side reaches in run 1 is `NO-VERDICT`; a default tier that
  neither side reaches is only a sub-line (below).
- **`--runs N`.** 1-2 decimal digits read base 10, 2..20, default 3: `08` is 8 runs and the `mode` line
  prints `runs 8`; `024` and a 20-digit value are refused with 0 spawns. Run 1 vs runs 2..N of the same side is the null
  control. `--node`, `--out DIR` (keeps `DIR/report.txt` and `DIR/raw/<side>/run.<k>.{log,out}`; refusals exit 2
  before any spawn or write, so a refused run never truncates an older `DIR/report.txt`: it keeps its old `VERDICT`
  line) and `--self-test` (canned, stub-node and CLI-refusal checks; takes no other argument) are as in the other tools.
- **`--v8-flags`.** The same runtime allowlist as the other tools, plus a code-size set of refusals: the tool pins its
  trace flags (`--log-code --log-source-code --no-concurrent-recompilation --no-concurrent-sparkplug
  --no-node-snapshot`), so every
  `*concurrent-recompilation*`, `*concurrent-sparkplug*` or `*stress-concurrent-inlining*` flag is refused, and so are
  `--turbolev`, `--turbolev-future` and `--interpreted-frames-native-stack` (exit 2 before any node spawn). If the node
  has Turbolev on by default the tool exits 2: `--log-code` cannot tell Turbolev code from TurboFan code. If this node's
  `--v8-options` stanza for `--turbolev` or `--turbolev-future` has no readable default line, the tool also exits 2
  (`cannot read the --turbolev default`); only a node that does not list the flag reads Turbolev absent.
- **`-h` goes to stdout** and exits 2 (C-1); the text states the main limits below and `name@path-suffix`.
- **Exit.** Diff: 0 `SAME` (identical code-size multiset for every target), 1 `DIFF` (the multiset differs for at
  least one target), 2 `NO-VERDICT`. Report: 0 `OK` (every target measured), 2 `NO-VERDICT`; report mode never exits 1.
  `NO-VERDICT` is a refusal, an unreadable or unknown log record, an ambiguous target, null-control drift, missing
  compile evidence, a moved target (its script differs between sides) or default-on Turbolev. Precedence over every
  target: `NO-VERDICT` > `DIFF` > `SAME`. Every run that reaches a verdict ends in a `VERDICT <v>` line, like the other
  bash tools (`VERDICT OK` in report mode).
- **Output (diff).** After the head lines (node version, V8 version, platform-arch, the resolved node binary), one block
  per target. The verdict line reads `  <entry>: SAME -- identical code-size multiset in [<judged>]` or `  <entry>: DIFF --
  code-size multiset differs in [<judged>]`; `<judged>` is the selected tiers reached on at least one side in run 1, in
  `--tiers` order (an OSR record counts as its base tier). For `DIFF` the differing records follow; then, under `SAME`
  or `DIFF`, the optional sub-lines `    <t> reached on BEFORE only` / `AFTER only`,
  `    <t> not reached on either side`, one `    note: <t>[,<t>] differs (not selected; verdict unchanged)` for a
  non-selected tier whose sizes differ, then
  `    REPORTED script: <path>`, `    REPORTED before:` and `    REPORTED after:` (sizes as `<n>B`, or `<n>B(ctx)` for a
  context-specialized code object). A `NO-VERDICT` target prints no sub-lines and no `REPORTED` lines: a side check
  prints one line per failing side (`  <entry>: NO-VERDICT -- before: <why>` and / or
  `  <entry>: NO-VERDICT -- after: <why>`, so two lines when both fail); the pair judge prints one
  `  <entry>: NO-VERDICT -- <why>` line.
- **Output (report).** `  <entry>: OK -- measured in [<judged>]`, then `    <t> not reached` lines, `    REPORTED script:
  <path>` and `    REPORTED all tiers: ...` (no `(ctx)` mark in report mode). This replaces the `OK -- max(<tiers>)=<n>B`
  line of the research prototype (C-10, C-39). A listed tier not reached reads `NO-VERDICT -- <t> (listed in --tiers)
  not reached in run 1 (warm up more, or drop it from --tiers)`.
- **Paths.** A script path in the log is decoded the way V8 wrote it: `\x2C` and `\\`, then `%XX` for a `file:///` URL,
  byte-wise. Any other escape, a bad `%` or a control byte is `NO-VERDICT` naming the target (a CommonJS path with
  non-ASCII bytes reads `NO-VERDICT`) (C-7).
- **Null control and drift.** A size that differs between run 1 and a later run of the same side is
  `NO-VERDICT null control: run k differs from run 1 (<tier>: run 1 <a>B | run k <b>B; ...)`, with the tiers that did
  repeat and a `(try --tiers <R>)` hint. Maglev size may not repeat run to run on real code; the reason names the tier.
- **Not detected / refused.** A driver that calls `%NeverOptimizeFunction` reads `NO-VERDICT`: its log carries a
  `code-disable-optimization` event and an unmarked bytecode record (C-5). A target with no compile in the selected tiers
  reads `NO-VERDICT` (`no compile of '<fn>' ...`: a warm-up hint, or `no such name or never called`). A driver that runs
  WebAssembly can read `NO-VERDICT` (a .ts driver, or one that
  calls fetch(), runs Wasm too).
- **Tier.** Verdicts on a recorded log (the fixtures replay and `--self-test`) are DETERMINISTIC. The live lanes
  (TF, MG, SP; below, Testing) are EXACT (DETERMINISTIC) on node versions with a repro-table row and assert exit
  codes only elsewhere (C-4). A verdict on a user driver is STATISTICAL (tier-up timing; Maglev size may not repeat), and
  the printed sizes are REPORTED, never gated here.

---

## import-audit

What importing ONE module does to the process that imports it, which `sideEffects: false` forbids. It audits a single
module (it does not compare two builds): the tool imports MODULE inside a driver on one node binary, snapshots the
process by descriptor before and after, and reports whatever the import left behind.

```bash
import-audit.sh [opts] MODULE
import-audit.sh --self-test
import-audit.sh -h | --help
```

Installed, the same call is `./node_modules/.bin/import-audit ./node_modules/some-lib/index.mjs`.

- **What it catches.** An import that touches the process: a global added, changed or deleted (by descriptor; Buffer /
  process also by identity; plain-identifier globals also by lexical shadow), a
  mutated watched prototype (the 11 hidden intrinsics, and the `.prototype` of every data-property global function
  that has one; not an accessor global such as `Buffer`), a
  changed static member of a global (e.g. `Array.from`, `Math.random`, `console.log`), a handle left open (a timer, a
  pipe), a V8 protector cell invalidated, a changed `process.env` key, an added or removed process listener, a changed
  `Error` constructor key, and a changed export of `node:fs`, `node:url` or `node:async_hooks` (CommonJS and ESM
  views).
- **Verdict words.** `CLEAN` (exit 0): a non-empty baseline snapshot and no finding at all, identical across all runs.
  `DIRTY` (exit 1): at least one finding, identical across runs, printed as `  <record> x<n>`. `NO-VERDICT` (exit 2):
  a refusal, a driver throw or exit, a timeout, a watchdog failure, a failed protector liveness canary, null-control
  drift, or a baseline the tool cannot trust; also:
  `the module left <n> bytes unwritten on stdout at window end (a write larger than the pipe buffer (8192 bytes on
  macOS))`, an EAGAIN at the end-marker write (`fd 1 pipe full at the end
  marker (EAGAIN): trace lines may be lost`), `--v8-flags --disallow-code-generation-from-strings` (the lexical probe
  cannot run, so the protector liveness canary fails), and a run loop that ran a different number of audits than
  `--runs` (e.g. a missing or failing seq). The Buffer and process getters each run once before the baseline and once
  after import (an identity check). Every run that reaches a verdict ends in a `VERDICT <v>` line.
- **Record kinds.** `G` (globals, watched prototypes, `Error` constructor keys, global statics), `H` (handles, e.g. `H
  Timeout(unref)`), `E` (`process.env` keys; never a value), `L` (process listeners), `M` (exports of `node:fs`,
  `node:url`, `node:async_hooks`), `P` (V8 protector cells). `CLEAN` means no `G` / `H` / `E` / `L` / `M` / `P` record
  at all.
- **`--runs N`.** 2..20, default 2. Run 1 vs runs 2..N is the null control: a finding that does not repeat is
  `NO-VERDICT`, never `DIRTY`.
- **`--timeout SEC`.** 1..300, default 15, per run; a timeout kills the process group and ends `NO-VERDICT`.
- **`--node BIN`, `--v8-flags STR`, `--out DIR`.** As in the other tools: the node binary is resolved once to an
  absolute path, the flags are checked against the `node --v8-options` allowlist, and `--out DIR` keeps
  `DIR/report.txt` and `DIR/raw/run.<k>.{out,err,fd3}`; an `--out` refusal exits 2 before any spawn or write.
- **Accepted nodes.** Majors 24, 26 and 27. Any other major is refused exit 2 right after `node --version`, before any
  audit, with `NO-VERDICT`: `Node 22: trackPromises unsupported, the PromiseHook guard cannot hold` for node 22, and
  `Node <N>: not a measured major for import-audit (24, 26, 27)` for every other major.
- **Tier.** The verdict is DETERMINISTIC. The young GCs during import are counted per run, and young GCs are REPORTED
  only and never change the verdict.
- **Threat model:** accidental side effects only; a hostile in-process module can always forge its own audit.
- **Not detected.** A global added then restored during import, a handle closed before the end, prototypes and builtin
  exports outside the watched sets, and more: see Known limits.

---

## heap-count-diff

Live OBJECT COUNTS per constructor name at driver exit, `DRIVER_BEFORE` vs `DRIVER_AFTER`, on one node binary: what each
driver still holds when it ends. Counts, never bytes.

```bash
heap-count-diff.sh [opts] --ctor LIST DRIVER_BEFORE DRIVER_AFTER     # SAME / DIFF
heap-count-diff.sh --self-test
heap-count-diff.sh -h | --help
```

- **Options.** `--ctor LIST` is required: constructor names, comma separated (`Foo` or `Foo,Bar`), each an ASCII
  identifier; an empty name and a name given twice are refused. `--runs N` is node runs per side, 2..20 (default 2); run
  1 vs runs 2..N is the null control. `--node BIN`, `--v8-flags STR` (a runtime allowlist) and `--out DIR` are in
  [CLI reference](#cli-reference); `heap-count-diff.sh -h` has the full text.
- **Exit.** 0 `SAME`, 1 `DIFF`, 2 `NO-VERDICT` (any `NO-VERDICT`, else any `DIFF`, else `SAME`). Every refused argument
  exits 2 before any node is spawned and before anything is written, except a `--v8-flags` flag outside the allowlist
  (after the `--version` and `--v8-options` spawns, still before anything is written).
- **How it counts.** The tool's own preload registers its `exit` listener before any driver listener. At exit it writes
  one heap snapshot with `v8.writeHeapSnapshot` (which collects garbage first), reads it back in 1 MiB chunks, never
  whole, and counts every node of type `object` under its name: the constructor name V8 recorded. It does nothing in a
  Worker and nothing in a child process that inherits it.
- **Counts go by NAME.** Two classes with one name are one count; a plain object is `Object`; an instance of a subclass
  counts under the subclass's name only. Only nodes V8 types `object` count: functions and regular expressions are other
  node types, so `--ctor Function` or `RegExp` never counts them.
- **Prototype objects and node's own objects count too.** A live direct subclass of `Foo` adds 1 to `Foo`'s count (its
  prototype object), so a new subclass reads `DIFF` and a `Foo` with no instance can read >= 1. An empty driver already
  holds `Map`, `EventEmitter` and other objects, so a class of yours with such a name is counted with them.
- **Driver contract.** Keep what you want counted reachable until the process ends (e.g. `globalThis.keep = list`):
  objects are counted at exit, not when they are made. End with exit code 0. fd 3 is the tool's: a driver that writes to
  it or closes it reads `NO-VERDICT`. Drivers are trusted code: one that patches `fs`, or one that removes the preload's
  `exit` listener and writes a complete report to fd 3 itself, can forge the count.
- **NO-VERDICT reasons.** The driver exited non-zero; no `R ok` on fd 3 (the snapshot failed); fd 3 is not the preload's
  output; the null control (a run counts differently from run 1); or no object of the constructor on either side (no
  such constructor, or none alive at exit).
- **`--out DIR`** keeps the report and, per side and run, stdout, stderr, the counts and the heap snapshot. Without it
  every one of these files lives in a private temp dir and each snapshot is deleted as soon as it is counted.
- **Cost (nominal, r-hcd, node 26.8.2).** ~70 ms fixed per run; ~1.1 us (write) + ~0.35 us (count) and ~1.4 KiB peak RSS
  per live heap node; 2 x RUNS driver runs (4 by default) plus one `--version` and one `--v8-options` read; no memory
  guard; with `--out` every run's snapshot is kept. Each run's snapshot size is printed as a REPORTED line, not judged.
- **Tier.** The script logic is DETERMINISTIC (`--self-test`, 18 checks); a verdict on a user driver is STATISTICAL
  (what is alive at exit can follow timers, I/O and GC timing), and REPORTED only (this repository has no statistical
  host). Equal counts are not equal heaps.
- **Not detected.** See [Known limits](#known-limits) (LEDGER #232).

---

## ir-diff

The operations that cost, in the TurboFan code of ONE named function, `BEFORE` vs `AFTER`, on one node binary:
allocations, calls, deopt checks and write barriers, read from the last Turboshaft graph before instruction selection.

```bash
ir-diff.sh [opts] --fn NAME BEFORE AFTER      # diff (default)
ir-diff.sh [opts] --report --fn NAME DRIVER   # report
ir-diff.sh --self-test
ir-diff.sh -h | --help
```

- **Options.** `--fn NAME` is required: one identifier (letters, digits, `_` and `$`; no digit first). `--runs N` is
  runs per side, 2..20 (default 3); run 1 vs runs 2..N is the null control. `--node BIN`, `--v8-flags STR` (a runtime
  allowlist) and `--out DIR` are in [CLI reference](#cli-reference); `ir-diff.sh -h` has the full text.
- **Exit.** 0 `SAME` (or `OK` with `--report`), 1 `DIFF`, 2 `NO-VERDICT`. A refused argument exits 2 before any driver
  run and before anything is written; a node major the tool does not know is refused after the version read, a
  `--v8-flags` flag outside the allowlist after one more read.
- **Node.** 22 (arm64 and x64), 24, 26 and 27; every other major is refused.

What is counted (one key per operation; the verdict compares the two multisets of keys):

| Key | Operation |
|-----|-----------|
| `AllocCall B size=N` | a call of the allocation builtin B: folded allocation groups and their bytes, never objects (one group can hold several) |
| `JSCall [..] target=F` | a call of a JS function, by name; `dyn` when the target is not a constant |
| `Call [..] stub=B` | any other call, by the builtin it calls |
| `StoreWB R, K` | a store with a write barrier: R the representation, K the barrier kind |
| `DeoptimizeIf [..]` | a deopt check with its reason; on node 22 only `[negated]` or `[plain]`: deopt reasons not printed by V8 12.4 |
| `Allocate*`, `Deoptimize`, `FastApiCall`, `TailCall` | as printed |

**The driver must make TurboFan compile the function exactly once.** The tool forces nothing. Copy this shape: warm a
small helper with six other functions first, then call yours through the helper from a table, so that V8 cannot inline
it into the loop. A plain loop at the top level of the driver may never get it compiled.

```js
let acc = 0;
function via(f, a, b) { return f(a, b); }          // the helper: warmed by six other functions first
const warm = [(a, b) => (a + b) | 0, (a, b) => (a - b) | 0, (a, b) => (a ^ b) | 0,
              (a, b) => (a & b) | 0, (a, b) => (a | b) | 0, (a, b) => (b - a) | 0];
for (let i = 0; i < 100; i++) for (const f of warm) acc = (acc + via(f, i, 1)) | 0;

const holder = { a: null };
function target(a, b) { holder.a = { x: a | 0 }; return (a + b) | 0; }

const tbl = [target, target, target, target, target, target, target, target];
function call(i) { return via(tbl[i & 7], i, i + 1); }
for (let i = 0; i < 300000; i++) acc = (acc + call(i)) | 0;
if (acc === 123456789) console.log(acc);
```

- **A second channel.** A driver can print anything, so the tool also has V8 write its code log to a private file: the
  number of TurboFan code records for the function must equal the number of graphs in the trace, else `NO-VERDICT`.
- **NO-VERDICT reasons.** A failed run; the function was never compiled by TurboFan, or more than once (also: two
  functions with that name, both compiled); an OSR compile; a trace or log that is not whole; an unknown graph banner; a
  call whose target has no readable name (`performance.now()` is one: move the call out of the function); the null
  control (a run differs from run 1); Turbolev on by default.
- **What a verdict means.** A `DIFF` says that the optimized graph changed, not that the function's source did (inlined
  callees and type feedback are part of the graph), and not that it got worse. `SAME` is an equal multiset, not an equal
  graph: arithmetic, loads, plain stores, branches and order are not counted.
- **Platforms.** arm64. x64: REPORTED only (one hosted linux-x64 capture of the same trace format, not a run of this
  tool; the node versions are in `-h`); other x64 nodes are UNVERIFIED.
- **Tier.** DETERMINISTIC: keys are compared for equality, nothing is timed, and any run-to-run change is `NO-VERDICT`.
- **Not detected.** See [Known limits](#known-limits) (LEDGER #233).

---

## alloc-per-op

Steady-state ON-HEAP BYTES per op of a synchronous lane, in the main isolate, for one bench file (a table, or a gate)
or for two (an A/B). It is a node script (`alloc-per-op.mjs`), not bash, and needs no driver markers: the bench file
exports the lanes and the tool times nothing.

```bash
alloc-per-op [options] [--max B] BENCH           # table, or a gate: PASS / FAIL / NO VERDICT
alloc-per-op [options] --tol B BENCH_A BENCH_B   # A/B: SAME / DIFF / NO VERDICT
alloc-per-op --self-test [--json]                # the engine controls and the self-test lanes
```

- **Bench file.** An ES module exporting `lanes`, a plain object of synchronous functions `lane(i)`; an optional
  exported `setup()`, a plain or async function (a generator is refused, exit 2), is awaited once, BEFORE `lanes` is
  read, so setup may build or replace lanes. A lane that returns a value is refused, but only `lane(0)`'s return
  value is checked. A bench that imports the tool file again inside its run is refused (exit 2).
- **`lane(i)`.** `i` runs 0 .. S-1 in every sub-window (0 .. W-1 in the warm-up) and then restarts; it is not an op
  index. An allocation keyed on `i` is read for those calls: one that needs i >= S never happens, and one at
  `i = 0` happens once per sub-window. Count calls inside the lane instead.
- **Options.** `--n` (ops per window, 100000..100000000, default 1000000), `--windows K` (3..50, default 5; PEAK is the
  max of windows 1..K-1), `--warm W` (warm-up ops, default 200000), `--sub S` (ops per sub-window, 1000..10000,
  default 10000; `N % S == 0` and `N / S <= 10000`), `--lane NAME` (repeatable), `--max B`, `--tol B` (required in A/B,
  no default), `--json` (one JSON line, the last line the tool writes to stdout; keep bench output off stdout: what a bench
  prints later follows that line, and an unfinished line before it shares it). Option checks run before any spawn,
  except that a `--lane NAME` is checked after the bench loads (so `setup()` has run); a dash-led NAME is a name.
- **Exit.** 0 `PASS` / `SAME` / a table; 1 `FAIL` / `DIFF` / `ONLY-A` / `ONLY-B`; 2 `NO VERDICT` or a refused
  argument. `--self-test`: 0 when every row is ok, 1 when a row misses, 2 when the selfCheck misses. A statistic inside
  the refusal band is `NO VERDICT`, never a guess, and so is one high window alone (below). It prints a `gate --max B (peak B/op): <verdict>` or
  `A/B --tol B (peak B/op): <verdict>` line, not a `VERDICT <v>` line: take the exit code (or `--json`). A table
  run has no verdict field in `--json`; its NO VERDICT (for example a fence miss) is exit 2 plus the stderr line.
  A GC inside a sub-window VOIDs it: a lane that allocates more than new space holds per sub-window (on the order
  of 100 B/op at the default S; it depends on the new-space size) is NO VERDICT, never FAIL; lower `--sub`.
  The tool exits when the event loop drains: a bench that leaves a timer, socket or Worker open keeps it (and the
  re-spawning parent) running after the verdict line; close or unref them. A signal sent to the tool alone does
  not reach the `--expose-gc` child it re-spawns: signal the process group, or run `node --expose-gc
  alloc-per-op.mjs ...` (no re-spawn).
- **Refusal band.** `lo = 32 / S` and `hi = hiFixed + 0.001 x peak` with `hiFixed = 524288 / N`. A `--max` below `lo`,
  or a `--tol` below `lo + hiFixed`, is refused before any spawn and the refusal names the smallest accepted value.
  Below `--n 1000000` `hiFixed` is doubled (`2 x 524288 / N`; PRELIMINARY until the 8-leg corner tally), in `hi` and
  in the `--tol` floor: at `--n 100000 --sub 10000` the corner `--tol` floor is 10.48896 (was 5.24608). The floor (the
  empty-lane reading) is reported and never subtracted, and is null (`null` in text) after a selfCheck miss. A rejected sub-window is retried (at most 3 re-runs); a retried
  sub-window calls the lane again, so a lane with side effects sees extra calls.
- **One high window alone.** With `--max`, a window is high when it is above `--max + hi` on its own (window 0 never
  counts). Two or more high windows are `FAIL`. Exactly one is `FAIL` only when it is above `--max` by more than
  `4 x hiFixed + 0.001 x` its reading, about 2 MB in that window (4 MB below `--n 1000000`); a smaller one is
  `NO VERDICT`, exit 2, and the text names it: `(one high window: w 4)`. The reason: when V8 finishes a background
  compile inside a window, the heap reading can jump by a few hundred KB that no lane allocated. What this loses: a real
  burst of 0.5 to 2 MB (1 to 4 MB below `--n 1000000`) that hits only one window is no longer a `FAIL`, nor is a lane
  that allocates in only one of the judged windows, up to that size, or one that is only just above `--max`. They are
  `NO VERDICT`, never `PASS`. For rare bursts raise `--windows`, so that more than one window sees one. In `--json` the
  reason is not a key: compare the `windows` of the row with `--max`. A/B does not use this rule; the self-check that
  runs before every measurement uses it for its empty lane. As before, one `NO VERDICT` lane makes the whole run exit 2
  even when another lane is `FAIL`; the line of that lane still says `FAIL`.
- **A/B.** The same path twice (after realpath) is refused; a hard link or a case variant counts as a copy; an A/A
  check needs a copied bench.
- **Scope.** On-heap bytes of the main isolate only. The tool reads the four spaces `new_space`, `old_space`,
  `large_object_space` and `new_large_object_space`; `code_space` and `trusted_space` are counted into `old_space`, and
  `code_large_object_space` and `trusted_large_object_space` into `large_object_space`. `read_only_space` and the shared
  spaces are not read. Off-heap `ArrayBuffer` memory and Worker threads are not counted (there is no Worker detector); for
  external memory use lite-perf-gate's `arrayBuffers` signal.
- **Tier.** The `--self-test` verdict rows are DETERMINISTIC (gated in `npm test` and in CI, untimed). A verdict on your
  lane is STATISTICAL: it follows tier-up and GC timing, so run it on a quiet host; `--no-concurrent-recompilation`
  lowers the noise and is not forced. The constants (`32`, `524288`, `0.001`, `RETRY_MAX 3`) are FROZEN by S-A36 (CI run
  43691163080, at --n 1e6 / 1e7 x --sub 1e3 / 1e4; the --n 1e5 / 1e8 corners rest on local PRELIMINARY data only); the
  read set and the driver are re-frozen by S-A51 (CI run 44945969102, 8/8 legs, ci-report VERDICT PASS); both REPORTED
  tier (hosted CI, one run each). A threshold holds only for the build it was measured on (pointer compression, arch,
  node / v8).
- **Not detected.** An allocation the lane does not STORE (see Known limits), an allocation that does not recur
  inside the measured span, off-heap memory.

---

## suite-run

A RUNNER, not a tool: it decides nothing itself and never judges a baseline move. It runs the seven driver-pair tools
(`allocation-diff`, `bytecode-budget`, `code-size-diff`, `deopt-diff`, `ic-diff`, `inlining-budget-diff`,
`shape-diff`) over every pair under `PKG_DIR/bench/lite/<name>/`, keeps each tool's report body as that package's
baseline, prints what moved, and exits with the worst per-run status. Use it when a package keeps several before /
after pairs and you want one command, one exit code and a baseline per tool run instead of a shell loop.

```bash
suite-run.sh [--tools DIR] [--baseline DIR] [--timeout SEC] [--node BIN] [--only NAME[,NAME]]
             [--before-ref REF --after-ref REF | --before FILE --after FILE] PKG_DIR
suite-run.sh --self-test         # canned checks on fake tools (exit 0 / 1); takes no other argument
suite-run.sh -h | --help         # the header text, exit 2
```

A minimal two-driver example. The package keeps one pair, `hot`:

```text
PKG_DIR/bench/lite/hot/before.mjs
PKG_DIR/bench/lite/hot/after.mjs
PKG_DIR/bench/lite/hot/lite.conf
```

`lite.conf` is one `key=value` per line:

```text
tools=deopt-diff,shape-diff
fn=hot
```

```bash
./node_modules/.bin/suite-run PKG_DIR
```

Installed, the runner finds the tool scripts next to itself: `--tools DIR` defaults to the directory of the script with
its own symlinks followed, and each tool runs as `"$BASH" DIR/<tool>.sh`, never through `PATH`. So
`./node_modules/.bin/suite-run PKG_DIR` and `npx suite-run PKG_DIR` need no `--tools`; an explicit `--tools` wins. When
the runner cannot name that directory it refuses with `cannot name it (give --tools DIR)`.

- **Two pair forms.** Pairs are taken in `LC_ALL=C` glob order, each with a `lite.conf` and ONE of two forms. A
  two-driver pair has `before.mjs` + `after.mjs` and no `module=` key: every tool gets those two files. A staged pair
  has `driver.mjs` + `module=<REL>`: ONE driver that imports the module as `./<its file name>`, run against two
  versions of that module. REL is the module's path from the top of the git repository around PKG_DIR. The versions
  come from the command line, the same for every selected staged pair: `--before-ref` / `--after-ref` (two commits) or
  `--before` / `--after` (two files; `--before` must be a FROZEN copy, not git-tracked, not a link to a tracked file).
  A staged pair selected with no staging option, or a staging option with no staged pair selected, is refused before
  the first spawn (`--only` selects).
- **Hidden names, dangling links, `..` after a link.** A name that starts with '.' is never a pair. On a run without
  `--only`, a hidden directory (or a hidden link to one) that holds a lite.conf, or that cannot be searched, is
  refused; a hidden directory without a lite.conf and a hidden dangling link are ignored. The refusals read
  `<name>: a hidden directory with a lite.conf is never run (rename it, or move it out of bench/lite)` and
  `<name>: a hidden directory that cannot be searched is never run (fix its mode, or move it out of bench/lite)`. A
  dangling link under a plain (not hidden) name is refused too, on a run without `--only`:
  `<name>: a dangling symlink under PKG_DIR/bench/lite is not a pair (remove it or repair it)`. Under `--only` an
  unselected entry is not looked at. A directory option (`PKG_DIR`, `--tools`) whose path has a symlink before a `..`
  is checked as the directory the kernel names, not the one a textual `..` would give (the two are compared with
  `-ef`); where they differ it is refused: `<label>: cannot resolve the directory (a symlink before '..'?): <path>`.
- **Staged pairs.** Before its first tool the runner writes `BASE/<name>/stage/before` and `BASE/<name>/stage/after`
  (each that side's module under the file name of `module=`, beside a copy of `driver.mjs`) and prints three stdout
  lines, `<name> stage: before ...  sha256/8 <8 hex>`, `<name> stage: after ...` and
  `<name> stage: driver <path>  sha256/8 <8 hex>`. When the two staged modules are byte-identical it prints a fourth,
  `<name> stage: NOTE before and after modules are byte-identical: this run is a null control (expect SAME)`, and a
  conforming `DIFF` run of that pair is demoted to `VERDICT NO-VERDICT (exit 1), before and after modules are
  byte-identical: the DIFF is run-to-run noise` (status 2, baseline kept); its `SAME` runs stand. A two-driver pair is
  never demoted. The stage is removed after the pair's last tool; a `BASE/<name>/stage` left by an interrupted run is
  refused: remove it first. Ref mode reads each side with `git cat-file` (the work tree is never read); both modes need
  git on `PATH` and PKG_DIR inside a git work tree.
- **`lite.conf` keys.** One `key=value` per line; a `#` at column 0 starts a comment; blank lines are skipped.

  | Key | Meaning |
  |-----|---------|
  | `tools=LIST` | required: a comma list of the seven tools, run in the order the list gives; no duplicate, no empty element |
  | `fn=LIST` | `--fn` for each of the six tools that take it (all but `allocation-diff`), which need it or a `<tool>.fn=`; no empty element; no space for `inlining-budget-diff`; `@` only for `code-size-diff` |
  | `<tool>.fn=LIST` | a per-tool override of `fn=` (same refusals) |
  | `v8-flags=STR` | `--v8-flags` for every tool, as one argument |
  | `runs=N` | `--runs` for every tool, 2..20 (2..50 when `tools=` is `inlining-budget-diff` alone) |
  | `module=REL` | the staged form's key: a relative path with no empty, `.` or `..` segment; refused in a two-driver pair |
  | `<tool>.<opt>[=V]` | extras, passed in line order to a tool named in `tools=`: `inlining-budget-diff.tiers=V`, `.only-fn`, `.concurrent`, `.no-bytecode`; `code-size-diff.tiers=V`; `shape-diff.include-transitions` |

  A CR, a NUL, a 0x1f byte, a duplicate key, an empty value or an unknown key is refused. The runner owns `--node`,
  `--out`, the two positionals and `bytecode-budget`'s `--diff`.
- **Options.** `--tools DIR` (above). `--baseline DIR`: the baseline root (`BASE` in this section), default
  `PKG_DIR/bench/lite-baseline`; refused when it is, or is inside, `PKG_DIR/bench/lite`, by any spelling of that path
  (`--baseline must not be PKG_DIR/bench/lite or inside it: <BASE>`, or, for a pair whose own directory lands there,
  `<name>: its baseline directory <BASE>/<name> is PKG_DIR/bench/lite or inside it (give another --baseline)`).
  `--timeout SEC`: per-run cap,
  1..99999, default 600; on expiry the tool's whole process group gets TERM, then KILL 3 s later, and that run is
  `NO-VERDICT` `timed out after SEC s (tool process group killed)`. `--node BIN`: default `$NODE`, else `node`, resolved
  ONCE to an absolute executable file and passed to every tool as `--node ABS`; the runner itself never starts node.
  `--only LIST`: run only the named pairs, comma separated; applied first, so only the selected pairs are validated and
  run; an unknown, duplicate or empty name is refused. The staging options are `--before-ref` / `--after-ref` and
  `--before` / `--after` (Staged pairs, above; a relative FILE is resolved against the cwd once, and a FILE that starts
  with `-` is a name, never an option). `--opt=value` works for every valued option; a value takes no newline or CR.
- **Each run.** `"$BASH" TOOLS/<tool>.sh --node ABS [--diff] [--fn F] [--v8-flags V] [--runs N] [extras] --out
  BASE/<name>/<tool>.out BEFORE AFTER` (a staged pair gets its two staged drivers). `ME` is unset, `TMPDIR` is a
  private directory removed after the run, stdin is `/dev/null` (no tool ever reads the caller's stdin), and
  `NODE_OPTIONS`, `NODE_V8_COVERAGE`, `NODE_COMPILE_CACHE`, `NODE_REDIRECT_WARNINGS`, `CDPATH` and `GREP_OPTIONS` are
  unset first; every other variable is inherited. The runner turns noglob, noclobber, dotglob, nullglob and failglob off
  for itself; a tool it starts no longer inherits them from an exported SHELLOPTS / BASHOPTS. The `--out` directory is
  emptied before each run and kept after it as the raw evidence.
  The runner uses fd 9 around each spawn: an fd 9 the caller passed in is not handed to any tool.
- **Output.** One stdout line per run: `<name> <tool>: VERDICT <word> (exit <rc>)[, <note>][, <baseline note>]`, where
  `rc` is the tool's raw exit status. The last two stdout lines are a summary, then `VERDICT SAME`, `VERDICT DIFF` or
  `VERDICT NO-VERDICT`. A run conforms when it exits 0 / 1 / 2 with exactly one stdout `VERDICT SAME`, `VERDICT DIFF`
  or `VERDICT NO-VERDICT` line that matches the exit, is the last stdout line, ends in a newline and follows a blank
  line, and no stderr `VERDICT` line; or when it exits 2 with no stdout `VERDICT` and exactly one stderr
  `VERDICT NO-VERDICT` (a refusal by the tool). Exit 2 with that full stdout shape plus exactly one stderr
  `VERDICT NO-VERDICT` is `NO-VERDICT` `interrupted after the verdict line`; anything else is that run's `NO-VERDICT`
  `nonconforming: <why>`.
- **Baseline.** Under `BASE/<name>/`: `<tool>.txt` is the tool's stdout after its first blank line (the head before it
  goes to `<tool>.head.txt` and is never compared); `<tool>.log` and `<tool>.err` are the raw stdout and stderr of
  every run; `<tool>.out/` is the tool's `--out` directory. The baseline note is `new baseline`; `baseline moved` after
  the diff (indented 4 spaces), with the old body kept as `<tool>.prev.txt`; or `baseline kept (no verdict)` for a
  `NO-VERDICT` run, which never replaces the `.txt`. A baseline move never changes the exit. Where a run writes is
  checked before the first spawn: a per-pair directory `BASE/<name>` that exists must be a real directory (`BASE` itself
  may be a link): a link there to a directory, or a dangling one, is refused with
  `<name>: <BASE>/<name> is a symlink (refused: the writes would follow it)`, any other non-directory (a link to a file
  included) with `<name>: <BASE>/<name> exists and is not a directory`; each of the six files of a
  tool under it (`<tool>.txt`, `.txt.new`, `.head.txt`, `.prev.txt`, `.log`, `.err`) that is a link is refused with
  `<name>: <file> is a symlink (refused: the writes would follow it)`, and one that exists and is no regular file with
  `<name>: <file> exists and is not a regular file` (0 spawns). Three more refusals, each after its regular-file test:
  `<name>: lite.conf is not readable`, `<name>: before.mjs or after.mjs is not readable` and
  `<name>: <tool>.sh under <TOOLS> is not readable`.
- **Exit.** The highest per-run status, 2 > 1 > 0: 0 every run `SAME`, 1 a `DIFF` and no `NO-VERDICT`, 2 any
  `NO-VERDICT`. A refusal or an interrupt writes `suite-run: <why>` and `VERDICT NO-VERDICT` to stderr and exits 2.
  The runner handles SIGINT, SIGTERM, SIGHUP, SIGQUIT, SIGUSR1, SIGUSR2 and SIGALRM: each kills the running tool's
  process group, removes the run's private TMPDIR and ends `suite-run: interrupted (SIG<NAME>)` +
  `VERDICT NO-VERDICT` on stderr, exit 2.
  Every selected pair is validated before the first spawn: a refusal there exits 2 with nothing spawned, made or
  written. Two kinds of failure come later: a bad flag in `v8-flags=` is a value only a tool can judge (as a bad
  `tiers=` or an `fn` the tool does not take), so that tool refuses it after its spawn (it exits 2: its run is
  `NO-VERDICT`); and a stage that cannot be made or written when its pair's turn comes exits 2 after the earlier pairs
  ran and stored their baselines.
- **Limits.** `import-audit` and `alloc-per-op` are not run here (one module, or bench modules with no `VERDICT`
  line): run them directly. There is no `--node-version`: `bytecode-budget`'s gate mode and its `--context` report are
  not offered (run it directly), and a baseline is keyed on nothing. A pair whose `tools=` names `ic-diff` ends
  `NO-VERDICT` for that run on node 22 and 24 (the limit of `ic-diff` itself), so the whole `suite-run` exits 2 there,
  by design.
- **Locking is the caller's.** The runner never takes a lock. Hold ONE lock around the whole run (all pairs, all
  tools): `quiet-lock run "<pkg> suite-run" -- ./node_modules/.bin/suite-run PKG_DIR`. `quiet-lock` is this suite's own
  host lock wrapper and is NOT shipped in this package: substitute your own lock wrapper (anything that runs one
  command under one lock).
- **`--self-test` and `-h`.** `--self-test` runs canned checks on fake tools and takes no other argument: its last line
  is `self-test: <N> check(s) ok` (exit 0), or `self-test: <B> check(s) FAILED (<N> ok)` (exit 1; a failed check prints
  a `FAIL` line). `-h` prints the header and exits 2.
- **Tier.** The runner's logic is DETERMINISTIC. A verdict on a real pair is STATISTICAL (it follows tier-up and GC
  timing): run it on a quiet host and report it; do not gate a build on it. It is REPORTED only. Needs bash >= 3.2.

---

## CLI reference

Flags shared by the ten bash tools (each tool's section above shows its own usage lines; `bash <tool>.sh -h`
prints the full text; `alloc-per-op` has its own flags, in its section above and in `alloc-per-op -h`; `suite-run` has
its own options, in its section above and in `suite-run -h`):

| Flag | Meaning |
|------|---------|
| `--node BIN` | node binary (default `$NODE`, else `node`), resolved ONCE to an absolute path; refused before any spawn if it is not an executable file |
| `--v8-flags STR` | extra V8 flags for every run; a runtime allowlist (V8 flags the node lists in `--v8-options`, minus log / trace / print / prof / perf / dump / snapshot / file flags); node options and the tool's own flags are refused |
| `--out DIR` | keep the report and the raw per-run outputs in DIR |
| `--runs N` | runs per side (import-audit: runs per audit, 2..20); run 1 vs runs 2..N is the null control (with `allocation-diff --zero` / `--ablate`: young 0 vs young >= 1 per run) |
| `--self-test` | canned checks (a fake node or canned text); `heap-count-diff` also runs 4 checks on a real node |
| `-h`, `--help` | print the header text and exit 2 |

`-h` exits 2 on all twelve
commands. For `allocation-diff`, `bytecode-budget`, `code-size-diff`, `deopt-diff`, `ic-diff`,
`heap-count-diff`, `import-audit`, `ir-diff` and `shape-diff`, `--self-test`
exits 0 when every check is ok and 1 when a check prints a `FAIL` line; that 1 is a failed check and not a `DIFF`.
`alloc-per-op --self-test` exits 0 when every row is ok, 1 when a row misses and 2 when its selfCheck misses.
`suite-run --self-test` exits 0 when every check is ok and 1 when a check prints a `FAIL` line.

Defaults and limits:

| Tool | `--runs` default | `--runs` range | Other defaults |
|------|------------------|----------------|----------------|
| `allocation-diff` | 5 | 2..20 | semi-space pinned to 1 MB; `--ablate` not with `--zero` |
| `bytecode-budget` | 2 | 2..20 | `--max` value N is 1..9 digits; `--context` not with `--max`; `--slots` only with `--context` |
| `deopt-diff` | 3 | 2..20 | `--ablate` not with a ref / file pair |
| `ic-diff` | 3 | 2..20 | |
| `code-size-diff` | 3 | 2..20 | `--fn LIST` is required; `--tiers` default `turbo,maglev` where Maglev is on by default, else `turbo`; `--v8-flags` also refuses `--turbolev`, `--turbolev-future`, `--interpreted-frames-native-stack` and any `*concurrent-recompilation*`, `*concurrent-sparkplug*` or `*stress-concurrent-inlining*` flag |
| `shape-diff` | 3 | 2..20 | `--fn LIST` is required; transitions REPORTED only unless `--include-transitions`; `--v8-flags` also refuses any `*sparkplug*` flag and `--disallow-developer-only-features` |
| `import-audit` | 2 | 2..20 | `--timeout` is 15 s, range 1..300; majors 24, 26 and 27 only (any other major is refused exit 2 right after `node --version`) |
| `heap-count-diff` | 2 | 2..20 | `--ctor LIST` is required; `--v8-flags` also refuses any `*concurrent-recompilation*`, `*stress-concurrent-inlining*`, `--require*`, `--import*`, `--loader*`, `--eval*` or `--print*` flag, among others (`-h`) |
| `ir-diff` | 3 | 2..20 | `--fn NAME` is required (one name); `--v8-flags` also refuses `--turbolev`, `--turbolev-future`, `--interpreted-frames-native-stack`, `--disallow-developer-only-features` and any `*concurrent-recompilation*`, `*concurrent-sparkplug*` or `*stress-concurrent-inlining*` flag |
| `inlining-budget-diff` | 3 | 2..50 | `--tiers turbo,maglev`; `--fn` `$ME`, else `m0`; `--out` `$OUTDIR`, else `$TMPDIR/inl-diff-<timestamp>` |

`alloc-per-op` has `--windows` (default 5, 3..50), `--n` (default 1000000), `--warm` (default 200000) and `--sub`
(default 10000) instead of `--runs`; see its section.

Every bash-tool spawn (`import-audit` included) runs with `NODE_OPTIONS`, `NODE_V8_COVERAGE`, `NODE_COMPILE_CACHE` and
`NODE_REDIRECT_WARNINGS` stripped.

Requirements:

- bash >= 3.2 for the ten bash tools and the `suite-run` runner (CI exercises macOS `/bin/bash`); `alloc-per-op`
  needs only node.
- A POSIX awk. CI runs the BSD awk of macOS and the awk of `ubuntu-latest`; the workflow is also configured to run the
  `--self-test` of `import-audit` and `bytecode-budget` under mawk (ubuntu, node 22 left out). No other awk is claimed.
- `import-audit` accepts node majors 24, 26 and 27 only. Node 22 is refused by name, exit 2: `Node 22: trackPromises
  unsupported, the PromiseHook guard cannot hold`; any other major is refused exit 2 with
  `Node <N>: not a measured major for import-audit (24, 26, 27)`.
- `ir-diff` accepts node majors 22 (arm64 and x64), 24, 26 and 27 only; any other major is refused exit 2 right after
  the version read.
- node >= 22 (`engines.node`) for the other tools, with the caveats above: `ic-diff` ends `NO-VERDICT` on node 22 and
  24, and the maglev tier of `inlining-budget-diff` is `NO-VERDICT` on node 22, 24 and 27.0.0-alpha (use `--tiers
  turbo`).
- git, for ref and file modes; also for the staged pairs of `suite-run`, in its file mode too.
- `sha256sum` or `shasum`.

---

## Composability

One CI job, all eleven tools (ten bash + one node tool; CI runs `node alloc-per-op.mjs --self-test`, untimed; installed,
the `--max` run below (a report here) is `./node_modules/.bin/alloc-per-op --max B bench.mjs`). Only
`bytecode-budget --max` is a gate here: its exit 1 (OVER) or 2 (NO-VERDICT) fails the job. Seven of the other
bash diff tools are statistical, so they report and do not gate. `ir-diff` is deterministic, but its `DIFF` says that
the graph changed, not that it got worse, so it reports here too; `import-audit` runs the same way (no CI-gating
recommendation): run them with `rc=0; ... || rc=$?`, keep `--out` as a build artifact, and fail the job only when the
`VERDICT` line is missing.

```bash
set -eu
B=./node_modules/.bin
mkdir -p artifacts

# the one gate: a maximum recorded on node v26.8.2; any other node ends NO-VERDICT (exit 2)
"$B/bytecode-budget" --max add=6 --node-version v26.8.2 bench/driver.mjs

# the statistical tools: report, keep the evidence, require a VERDICT line
for tool in code-size-diff deopt-diff ic-diff shape-diff; do
  rc=0
  "$B/$tool" --fn add --out "artifacts/$tool" bench/before.mjs bench/after.mjs \
    > "artifacts/$tool.txt" 2>&1 || rc=$?
  grep -q '^VERDICT ' "artifacts/$tool.txt" || { echo "$tool: no VERDICT line"; exit 1; }
  echo "$tool: exit $rc"
done

rc=0
"$B/allocation-diff" --out artifacts/allocation-diff bench/alloc-before.mjs bench/alloc-after.mjs \
  > artifacts/allocation-diff.txt 2>&1 || rc=$?
grep -q '^VERDICT ' artifacts/allocation-diff.txt || { echo "allocation-diff: no VERDICT line"; exit 1; }

rc=0
"$B/heap-count-diff" --ctor Foo --out artifacts/heap-count-diff bench/heap-before.mjs bench/heap-after.mjs \
  > artifacts/heap-count-diff.txt 2>&1 || rc=$?
grep -q '^VERDICT ' artifacts/heap-count-diff.txt || { echo "heap-count-diff: no VERDICT line"; exit 1; }

rc=0
"$B/ir-diff" --fn target --out artifacts/ir-diff bench/ir-before.mjs bench/ir-after.mjs \
  > artifacts/ir-diff.txt 2>&1 || rc=$?
grep -q '^VERDICT ' artifacts/ir-diff.txt || { echo "ir-diff: no VERDICT line"; exit 1; }

rc=0
ME=add "$B/inlining-budget-diff" --out artifacts/inlining bench/before.mjs bench/after.mjs \
  > artifacts/inlining.txt 2>&1 || rc=$?
grep -q '^VERDICT ' artifacts/inlining.txt || { echo "inlining-budget-diff: no VERDICT line"; exit 1; }
```

`import-audit` takes one module instead of two drivers; run it the same way (`rc=0; "$B/import-audit" --out
artifacts/ia ./dist/index.mjs > artifacts/ia.txt 2>&1 || rc=$?`, then require the `VERDICT` line) and keep `--out` as
an artifact. This kit does not recommend gating a CI job on its exit.

`alloc-per-op` takes a bench file instead of a driver. Save this as `bench/alloc.mjs` (the lane STORES what it
allocates):

```js
const sink = [{}, {}];
export const lanes = {
  'box.frac': (i) => { sink[i & 1] = i + 0.5; },
};
```

```bash
rc=0
"$B/alloc-per-op" --max 1 bench/alloc.mjs > artifacts/alloc-per-op.txt 2>&1 || rc=$?
echo "alloc-per-op: exit $rc"   # 0 PASS, 1 FAIL, 2 NO VERDICT or refused (this lane boxes a number per op, so 1)
```

Replace the `--max` value and the node version with values you recorded on that node version. An `alloc-per-op` threshold
holds only for the build it was measured on.

`suite-run` replaces the per-tool loop when a package keeps its pairs under `bench/lite/<name>/` (see its section). Hold
ONE lock around the whole run (`quiet-lock` is this suite's own wrapper, not shipped here: use your own), keep the
baseline directory (default `bench/lite-baseline`) as a build artifact, and fail the job only when the last line of the
captured output (stdout and stderr: a refusal puts its `VERDICT NO-VERDICT` on stderr) is not a `VERDICT ` line. This is
the same report-not-gate rule as above: a verdict on a real pair is STATISTICAL, and a baseline move never changes the
exit.

```bash
rc=0
quiet-lock run "mypkg suite-run" -- "$B/suite-run" . > artifacts/suite-run.txt 2>&1 || rc=$?
tail -n 1 artifacts/suite-run.txt | grep -q '^VERDICT ' || { echo "suite-run: no VERDICT line"; exit 1; }
echo "suite-run: exit $rc"   # 0 every run SAME, 1 a DIFF, 2 a NO-VERDICT (ic-diff pairs always end 2 on node 22 / 24)
```

<details>
<summary>Design notes</summary>

- **Generated roots.** Each bash root script is generated by `build.sh` from `src/` and `lib/` fragments and committed;
  `alloc-per-op.mjs` is copied byte for byte from `src/alloc-per-op.mjs` (no expansion, no substitution; `build.sh`
  refuses an unlisted `src/*.mjs`, a missing, non-regular or symlinked source, a NUL byte, no final newline, a line 1
  other than `#!/usr/bin/env node`, or a failing `node --check`, exit 2). A test fails when a shipped file differs from a
  fresh build. A root never sources or imports a package file at run time (its `import`s are `node:` only), so copying
  one file is a complete install (ROADMAP S-2); the one exception is the runner `suite-run.sh`, which runs the tool
  scripts beside it (or under `--tools DIR`).
- **What each tool measures.** Bytecode length (`--print-bytecode`), deopt and dependent-code invalidation records
  (`--trace-deopt-verbose --trace-opt`), IC sites (`--log-ic`), inlining decisions
  (V8's TurboFan trace and `--trace-maglev-inlining`), young-GC events (`--trace-gc` inside a marked window),
  object shapes (`--log-maps --trace-elements-transitions --trace-generalization`),
  compiled native code size per tier (`--log-code`), live objects per constructor at exit (`v8.writeHeapSnapshot`),
  the costly operations of the last TurboFan graph (`--trace-turbo-graph`, checked against `--log-code`).
- **Fail closed.** An EXIT trap maps any unplanned exit to exit 2 `NO-VERDICT`, never 1. Signals (SIGINT, SIGTERM,
  SIGHUP) end exit 2 `NO-VERDICT` after killing the running child.
- **Refuse before spawn.** An invalid argument exits 2 before any node is spawned or any file is written. Named
  exceptions: a `--v8-flags` value outside the allowlist is refused after one `--v8-options` read, `import-audit`
  refuses a node major other than 24, 26, 27 after its one `node --version` read (no other spawn, no write), `ir-diff`
  refuses a major it has no graph banner for after its version read (the same), some
  `inlining-budget-diff` ref / file refusals come after node spawns (LEDGER #76), and an `--ablate` FLAG of
  `allocation-diff` or `deopt-diff` refused against the node's flag list is refused after the `--version` and
  `--v8-options` spawns (1 spawn more, 2 with `--v8-flags`, when the node does not hold the value).
- **Allowlist, not denylist.** A V8 flag is accepted only if the node binary lists it, and never if it writes logs,
  traces, profiles or files, or would load code into the measured process.
- **One node binary.** The `--node` file is resolved once; the version probe and every run use that one file.

</details>

---

## Design decisions worth knowing

- **Multiset compare.** Traces are compared as order-free multisets with duplicates kept: inlined at 2 sites then 1
  site is a `DIFF`; `6,19` equals `19,6`.
- **Null control.** Run 1 of each side is compared with runs 2..N of the same side. Any difference is `NO-VERDICT`,
  never `DIFF`: a comparison that does not reproduce itself says nothing. The law is applied per question: in `--zero`
  the question is young 0 vs young >= 1, so only a run with young 0 against a run with young >= 1 is `NO-VERDICT`
  (`null control: run k differs from run 1 (--zero: run 1 young a | run k young b)`); young in every run with differing
  counts or kinds is `NONZERO`. Each `allocation-diff --ablate` leg follows the same rule.
- **Counts, not bytes.** `allocation-diff` counts young-GC events; it cannot tell you how many bytes a window
  allocated. `alloc-per-op` is the bytes tool, for on-heap bytes per op of a synchronous lane.
- **The frozen "before".** Ref and file modes refuse a `--before` that is the live, tracked file: comparing a build with
  itself would be a silent `SAME`. Keep the "before" build in a frozen copy or at a git ref.
- **No timing tool.** Timing is noisy and belongs in a statistical host; these tools compare what V8 decided, not how
  long it took.
- **Driver output is trusted.** The tools read V8's trace from the driver's own stdout, so a driver can forge it (see
  Known limits).

---

## Testing

`npm test` runs 9326 tests (node:test), 9227 pass / 0 fail / 99 skip in one local run (2026-12-27 UTC, node v26.8.2,
macOS arm64, /bin/bash 3.2.57, 4276 s, load1 2.33 at start; the 1.9.0 release gate, tree d29aa93 + the seven 1.9.0
commits as they stood before this count paragraph, the CHANGELOG release-gate bullet and the move of the release date; a
measurement, not a guarantee).

Test files of code-size-diff (new in 1.3.0; counted in the total above):

- `test/code-size-diff-fixtures.test.mjs`: 24 tests (22 + 2 M3) replay excerpts of 18 real node v26.8.2
  `--log-code` traces, plus
  the captured location-less Wasm / .ts records of `wasm-locless/`, through the built root via
  `test/fixtures/code-size-diff/replay-node.sh` (a fake node; no real node spawn). They cover sha256 and line identity
  with a one-byte twin, a JS oracle, SAME / DIFF / null-control / kind-conflict / missing-source-row / report /
  sparkplug verdicts with
  edited-log and mutated-root twins, the spawn budget (9 per diff, 6 per report), the env-leak guard, the replay node's
  own arms (a bare `--version`, the exit-8 arms, `--v8-options` under NODE_V8_COVERAGE, the empty-`from` refusal), an
  env-override diagnostic and tmp retention (ROADMAP S-9). DETERMINISTIC.
- `test/code-size-diff-live.test.mjs`: S-8 live lanes TF / MG / SP, each an A/A pair (exit 0) and a ctrl-vs-diff pair
  (exit 1), 3 runs per side, on node 22.23.5, 24.22.3 and the running node. A lane on a node version is EXACT when
  `test/fixtures/code-size-diff/live/repro.txt` has same=20 and marker=20: the exit code, one `VERDICT` line, the lane
  marker (TF `*`, MG `+`, SP `^`) in all 6 raw logs and 0 PREMISE lines. MG on node 22 asserts the expected NO-VERDICT
  naming maglev (Maglev is off). A version with no repro row asserts codes only (0 / 1, or 2 on an allowlisted
  not-reached or warm-up reason). 4 spawn-free control tests cover the checkers. The v22 / v24 lanes SKIP wherever
  `.handoff/nodes` is absent (CI, a fresh clone, a private copy without `CSDL_NODES_DIR`); only the running node's
  lanes run there, and an off-table node is codes-only. Off macOS arm64 the v22 / v24 lanes are codes-only.
- `test/code-size-diff-wasm.test.mjs` (4; new in 1.8.0): the documented Wasm limit, one replayed log and three live
  rows on the running node (majors 22, 24 and 26; skipped on any other).
- `test/code-size-diff-qa.test.mjs`: the qa gap rows an assertion map found: the hot awk rule's identity with the research prototype's, `--self-test` temp-dir retention, the mocks runner registration, and live-lane tier rows.

Test files of the L13 gates (repo-only; run in `npm test`; counted in the total above). Counts are
from private-copy runs at d630dbe, node v26.8.2, 2026-12-10:

- `test/code-size-diff-replay.test.mjs`: 9 tests, 8 pass / 1 skip (an opt-in SHOW row); the 12 TF / SP v26.8.2
  fixture logs replayed through the built root with the replay node (0 real node spawns): 8 base pairs and 62 seeded
  corruption cells. DETERMINISTIC. Helper (no tests): `test/csd-replay-lib.mjs`.
- `test/cw-portpin.test.mjs`: 56 tests, 56 pass; the shipped shape-diff class-window engine against the research
  prototype on 46 committed canned logs, through a fake node.
- `test/cw-fuzz.test.mjs`: 80 tests, 80 pass, 48 pinned seeds; a seeded grammar fuzz of the class-window classifier on
  real node (live rows on V8 12.4 / 13.6 / 14.6 / 15.6, skipped on any other V8). Helper (no tests):
  `test/cw-fuzz-lib.mjs`.

Test files of allocation-diff S1-DELTA (new in 1.5.2; counted in the total above):

- `test/allocation-diff-s1.test.mjs` (13): a node:vm harness over the shipped `gcn.cjs` bytes: the event order, the tie
  controls S-a..S-f, a 44,044-pair brute force against a reference DISTINCT, zero young GCs over 2,000,000 matches
  with a must-fail control, retention and the IPC (fork) guard. DETERMINISTIC.

Test files of the bytecode context mode (new in 1.6.0; `--context` of `bytecode-budget`; repo-only; counted in the
total above). All DETERMINISTIC:

- `test/bytecode-budget-context.test.mjs` (174): fake-node rows of report-mode `--context` / `--slots`: the refusals,
  the column values of hand-counted fixture bodies, and must-fail controls.
- `test/bytecode-budget-context-diff.test.mjs` (35): fake-node rows of `--diff --context [--slots]` in pair, file and
  ref mode: the verdict over (len, ctx, nocell, reg), the `changed:` list, the `pairing` line, the print order, with
  controls.
- `test/bytecode-budget-realcode.test.mjs` (23; 21 pass / 2 skip in the run above, whose host has no gawk and no mawk):
  `--context` on real code recorded on node v26.8.2, replayed through a fake node: 5 pairs, 41 traces of LiteSignal,
  LiteLogLogN and LiteArena functions; one pair is a patch that never landed.
- `test/bytecode-budget-parity.test.mjs` (147): mode-off parity of the live root against the frozen v1.5.1 build
  (commit 81cc8f6, root sha256-8 deeee04c): the refusals, both self-tests and the live cases, with must-fail controls.
- `test/bytecode-budget-ctxmut-meta.test.mjs` (15), `test/bytecode-budget-ctxmut-offline-a.test.mjs` (15),
  `test/bytecode-budget-ctxmut-offline-b.test.mjs` (15), `test/bytecode-budget-ctxmut-offline-c.test.mjs` (13) and
  `test/bytecode-budget-ctxmut-e2e.test.mjs` (34): the 47 mutants of the `--context` code (51 kill runs: 34 killed by
  `--self-test`, 17 by fake-node rows; the 4 column mutants run in both). Each mutant must read KILLED by its designed
  row; the meta file checks the mutant table and the judge.
- `test/bytecode-context-docs.test.mjs` (12): doc truth of the `--context` text: the `-h` Limits sentences against the
  README and llms.txt copies, the example, the synopsis lines, the suite-run Limits clause and this list against the
  files on disk.
- Helpers (no tests): `test/bytecode-budget-context-rows.mjs` (the fake node and the row runner),
  `test/bytecode-budget-ctxmut-lib.mjs` (the mutant table and its judge) and `test/bytecode-budget-parity-m7.mjs` (the
  parity mutant M7).

Test files of the forged-name and invalidation checks (new in 1.7.0; repo-only; counted in the total above):

- `test/deopt-diff-names.test.mjs` (99) and `test/deopt-diff-names-live.test.mjs` (111; 18 skipped in the run above):
  forged names, same-name and two-event invalidations, as canned traces and on real nodes.
  `test/deopt-diff-names-qa.test.mjs` (11): the qa rows.
- `test/deopt-diff-l9-fixtures.test.mjs` (16), `test/deopt-diff-l9-hazard.test.mjs` (18) and
  `test/deopt-diff-l9-parity.test.mjs` (10): invalidation records in recorded v26.8.2 traces (reason, tier and
  count, one mutant each), damaged and orphan marking lines, and the report on traces without an invalidation against
  the build before L9.
- `test/deopt-diff-l9-live.test.mjs` (5): one driver pair that differs only in an invalidation, on the running node.
- `test/bytecode-budget-names.test.mjs` (91; 4 skipped in the run above): real drivers with forged names on the running
  node, the 1.6.0 script as a must-fail control, ten one-edit mutants.
- Helpers (no tests): `test/deopt-diff-l9-harness.mjs`. Also new, for other test files: `test/fd-kind.mjs` (audit-g1,
  audit-g2, audit-g5 and import-audit) and `test/alloc-per-op-rerun.mjs` (alloc-per-op).

Test files of the function-name fixes (new in 1.8.0; repo-only; counted in the total above):

- `test/code-size-diff-names.test.mjs` (133) and `test/ic-diff-names.test.mjs` (115): canned rows and mutants for
  function names that hold the asked name or V8's own row text. `test/icsd-names-live.test.mjs` (180): the same on real
  nodes.
- `test/shape-diff-names.test.mjs` (154) and `test/shape-diff-names-live.test.mjs` (124): names in V8's own trace form, as
  canned rows and on real nodes. `test/ibd-names.test.mjs` (197; 199 after 1.9.0): canned lines, mutants of the check and live rows.

Test files of heap-count-diff (new in 1.8.0 with the tool; repo-only; counted in the total above):

- `test/heap-count-diff-cli.test.mjs` (166): every refusal of the option section, the `--out` refusals, the
  `--v8-flags` allowlist rows, the accept rows (spawn budget) and one mutant per refusal family, on a fake node.
  DETERMINISTIC.
- `test/heap-count-diff-counter.test.mjs` (28): the streaming snapshot counter against a JSON.parse histogram at several
  chunk sizes, its fail-closed rows, and the tool end to end. DETERMINISTIC.
- `test/heap-count-diff-docs.test.mjs` (15): doc truth: the README and llms.txt Known-limits bullets equal `-h`'s Not
  detected block, compared whole.

Test files of ir-diff (new in 1.9.0 with the tool; repo-only; counted in the total above):

- `test/ir-diff-cli.test.mjs` (242): every refusal of the option section, the `--out` refusals, the `--v8-flags`
  allowlist rows, the accept rows (spawn budget), forged and torn output, on a fake node. DETERMINISTIC.
- `test/ir-diff-key.test.mjs` (31): the key rules against recorded compiler logs of six node versions. DETERMINISTIC.
- `test/ir-diff-live.test.mjs` (17; 18 on node 22): the running node: five pairs that differ, A/A, an OSR compile, a
  forged graph. DETERMINISTIC.
- `test/ir-diff-docs.test.mjs` (20): doc truth: the README and llms.txt Known-limits bullets equal `-h`'s Not detected
  block, compared whole.

Other test files new in 1.9.0 (repo-only; counted in the total above):

- `test/ibd-token.test.mjs` (61) and `test/ibd-blank.test.mjs` (65): inlining-budget-diff and function names that hold V8's
  own endings, or blanks, TABs and CRs at an end: live rows on several node versions and rows on a fake node.
- `test/pid-identity.test.mjs` (35): the helper `test/pid-identity.mjs` (is a process still ours: its number plus its
  start time), which nine test files use in place of the number alone.
- `test/nightly-verdict.test.mjs` (74) and `test/ci-parts.test.mjs` (8): the verdict job of the nightly workflow, and that
  every test file is in exactly one part of the split jobs.

Test files new after 1.9.0 (repo-only; not yet in the total above):

- `test/deopt-diff-ablate.test.mjs` (33): one-line mutants of the `--ablate` code of deopt-diff, each red on exactly its
  self-test rows.
- `test/ablate-cli.test.mjs` (69), with its helper `test/ablate-cli-harness.mjs`: `--ablate` of allocation-diff and
  deopt-diff on a fake node: the FLAG checks of `lib/ablate.sh` against a JS rule over the recorded v26.8.2 listing, one
  text per refusal in both tools, the argv of every node start, and the old modes against the last roots without
  `--ablate` (from the git history). It proves what the tools do with a listing, not that a real node holds the value.
  DETERMINISTIC.
- `test/ablate-live.test.mjs` (16; 61 node starts): `--ablate` of allocation-diff and deopt-diff on the running node: ten
  rows with an expected reading per node major, and five of them again on copies of the tools that drop the flag.
- `test/allocation-diff-d8.test.mjs` (125), with its helper `test/allocation-diff-kill.mjs`: small mutants of the
  self-test rows D8-X to RE14 of allocation-diff.
- `test/allocation-diff-t2.test.mjs` (164): the second part of the mutants of the other self-test rows; the first part
  is in `test/allocation-diff.test.mjs`. Both files take them from the helper `test/allocation-diff-mutants.mjs`.
  162 of the 164 were in that file before, so the total above has them.
- `test/ibd-30go.test.mjs` (49): inlining-budget-diff and function names over 30 bytes whose 31st byte is a blank: live
  rows on node 26.8.2 and the node 27 alpha.
- `test/ibd-longname.test.mjs` (24): the other function names over 30 bytes, and trace lines that are not exactly V8's
  own: live rows on the node 27 alpha.

Test files of import-audit (new in 1.4.0, `test/import-audit-b7stall.test.mjs` new in 1.4.1 and 5 -> 11 tests in 1.4.3,
`test/import-audit-namekill.test.mjs` new in 1.4.2; repo-only; counted in the total above). The count after each
file is that file's own summary in one `node --test` run of the 18 files
(2026-12-06, node v26.8.2, macOS arm64, tree 46e60c9 + the 1.4.3 release-step files, right after the 1.4.3 release
gate: 18 files, 761 tests, 761 pass / 0 fail / 0 skip, 155 s; a measurement, not a guarantee). On node 22, a refusal
leg, the mutant runs skip (v22.23.5, tree b30be32: `test/ia-mutants-runner.test.mjs` 47 tests, 2 pass / 45 skip).

- `test/import-audit-assert.test.mjs` (16), `test/import-audit-cli.test.mjs` (129 in the run above; 154 at 16e7f32
  (node v26.8.2, 2026-12-11)) and `test/import-audit-attacks.test.mjs` (19): the verdict and record assertions, the
  CLI refusals (flags, `--out`, node majors), the stub-node call list and the forgery / attack rows.
- `test/import-audit-probes-core.test.mjs` (98), `test/import-audit-probes-merged.test.mjs` (43) and
  `test/import-audit-probes-premise.test.mjs` (74): the probe rows of the audited surfaces and their premise checks,
  with the shared rows in `test/import-audit-rows.mjs`.
- `test/import-audit-fsview.test.mjs` (18), `test/import-audit-rootsleep.test.mjs` (11) and
  `test/import-audit-census.test.mjs` (40 in the run above; 42 at 16e7f32 (node v26.8.2, 2026-12-11)): the ESM view of
  `node:fs` / `node:url` / `node:async_hooks`, the watchdog, and the census of the row tables.
- `test/import-audit-awk-units.test.mjs` (5 in the run above; 10 at IA-B2, root bb3b528b): the END blocks of the root's
  TRACE_AWK and FD3_CHECK_AWK on fixed input
  (3 rows, each with an in-file must-fail twin), the `A6-hang-tla` probe-row token, and a lanes row; ci.yml's ubuntu
  "import-audit rows (mawk first)" step also runs it under mawk.
- `test/import-audit-b2.test.mjs` (27 at IA-B2: 26 pass, 1 skip, the linux-only REPORTED probe row; node v26.8.2,
  darwin, root bb3b528b; 28 at 5ee05db): the IA-B2 driver rows (Buffer / process identity, the drained microtasks,
  the `[lexical]` shadow and the disallow-codegen canary NO-VERDICT, the unwritten-stdout line, the end-marker EAGAIN
  line). Rows marked "darwin only" in their titles skip elsewhere with a stated reason.
- `test/import-audit-qa.test.mjs` (16 at IA-QA: 16 pass; node v26.8.2, darwin, root bb3b528b; 17 at 5ee05db): the
  1.5.1 qa boundary rows, written from the rulings apart from the coders' rows: the `--runs` echo and digit-cap edges
  (`00`, `020`, 2^64 + 2), the ruled `-h` texts (Not-detected residuals, NO-VERDICT causes, the identity sentences)
  and the README / llms.txt copies of the run-loop and EAGAIN causes and the identity sentences, each red on the
  pre-fix build (root ae5b37e7 = 1.4.3, docs at 278f34f); plus a temp-dir retention control (real node, darwin
  only) that passes on both builds.
- `test/import-audit-docs.test.mjs` (36): doc truth: the README and llms.txt Known-limits bullets equal `-h`'s Not
  detected block, both node-major refusal strings, the young-GC tier phrase, no stale tool-count phrase, and this list
  against the test files on disk.
- `test/ia-mutants-rows.test.mjs` (96), `test/ia-mutants-rows-bespoke.test.mjs` (30) and
  `test/ia-mutants-selftest.test.mjs` (45): the 80 root mutants of `import-audit.sh` (48 killed by a data row, 11 by a
  bespoke row, 21 by `--self-test`), each run on a private copy, with unmutated controls of the killing rows;
  `test/ia-mutants-runner.test.mjs` (47): the 23 runner mutants; `test/ia-mutants-meta.test.mjs` (37): the pins of the
  103-row mutant table (80 + 23) and their must-fail controls. Every mutant must read KILLED by its killing row.
- `test/import-audit-b7stall.test.mjs` (11 in the run above; 20 at 5ee05db): a PATH `cat` shim stalls the
  B7-canary-markers check's fd-3 drain cat 20 s and the live root reads every check ok; a twin without that check's
  `--timeout 60` must fail it with the drain reason (LEDGER #183; #184, the same mechanism at the 60 s bound, is named
  by the 1.4.2 reason suffix, not prevented: since 1.4.3 the self-test re-runs such a check once, and a real audit
  still reads NO-VERDICT naming the kill). F1 rows (LEDGER #214): a stub check whose drain cat is killed at the 60s
  bound is re-run once and a second hit FAILs; copies with a 10 s bound prove once -> ok and twice -> FAIL, that three
  sites stalled once each re-run from a reset state (NF-selftest-v26, C1 `--out`, nullctl), and that the 6830830 root
  (no re-run) FAILs.
- `test/import-audit-namekill.test.mjs` (6 in the run above; 7 at 5ee05db): a drain cat that the run watchdog kills at
  `--timeout` names the bound in the NO-VERDICT reason, a cat killed by any other signal reads
  `killed outside the watchdog`, a control reads CLEAN, and the 1.4.1 root reads the old text (LEDGER #184).
- Helpers (no tests): `test/import-audit-rows.mjs` (the shared rows), `test/ia-mutants-lib.mjs` (the mutant helper)
  and `test/ia-live.mjs` (the node-major refusal check).

Scripts: `npm test`, `npm run build` (regenerate the eleven bash roots from `src/` and `lib/`, and copy
`alloc-per-op.mjs` from `src/`).

The CI workflow is configured for a matrix of ubuntu-latest and macos-latest on node 22, 24 and 26, plus node 26.8.2
on both. LiteUtils is exempt from the suite's `test/torture.mjs` law (ROADMAP S-12; `alloc-per-op.mjs` included); its gates are each
tool's `--self-test` (with `--fixtures` where offered) and `npm test`.

---

## Known limits

- `alloc-per-op`: the lane must STORE what it allocates. A dropped allocation (returned, or discarded in the lane body,
  e.g. `(i) => { add(A, B); }`) may be elided by V8 and then reads 0 B/op. A lane that returns a value is refused, but
  only `lane(0)`'s return value is checked, so a value or a thenable from a later call is not seen.
- `alloc-per-op` reads the four spaces plus code_space, trusted_space and their large-object spaces (folded into
  old_space / large_object_space); `read_only_space` and the shared spaces are not read, and off-heap `ArrayBuffer` memory
  and Worker threads are not counted (no Worker detector; lite-perf-gate's `arrayBuffers` signal covers external memory).
- `alloc-per-op`: an allocation that does not recur inside the measured span ((K-1) x N ops) is seen only if an
  occurrence falls inside it, by every rule. The default `--warm` covers constructor, class-field and literal shapes.
  `--sub` below 1000 under-reads on node v22, hence the floor of 1000. A retried sub-window calls the lane again, so a
  lane with side effects sees extra calls; the floor is reported and never subtracted.
- `alloc-per-op --max`: a burst of 0.5 to 2 MB (1 to 4 MB below `--n 1000000`) that hits only one measured window is
  NO VERDICT, not FAIL: it cannot be told apart from memory V8 reserves when a background compile ends.
- `alloc-per-op`: a bench that replaces `v8.GCProfiler` gets a fence miss, exit 2: replaced at import or in `setup()`,
  selfCheck misses (`selfCheck: fence: ...`, no lane measured, floor null); replaced by a lane during the run, every
  lane verdict is NO VERDICT and stderr says `fence (after): v8.GCProfiler was replaced during the run`. A prototype
  patch of `v8.GCProfiler` / `v8.getHeapSpaceStatistics`, or a swap restored before the run ends, is not detected. On a
  fence miss a non-VOID gate lane line in the text output ends ` (fence)`; A/B text lane lines carry no label, and every
  lane verdict in `--json` is NO VERDICT. (Code that imports alloc-per-op.mjs's exports (unsupported, no contract) and
  replaced `v8.GCProfiler` passes `Profiler: v8.GCProfiler`). `--no-concurrent-recompilation` lowers noise and is not
  forced. The numeric constants are FROZEN by S-A36 (CI run 43691163080, at --n 1e6 / 1e7 x --sub 1e3 / 1e4; the --n 1e5
  / 1e8 corners rest on local PRELIMINARY data only); the read set and the driver are re-frozen by S-A51 (CI run
  44945969102); both REPORTED tier (hosted CI, one run each).
- an inherited SHELLOPTS=noexec runs nothing and exits 0; callers must require the VERDICT line, not only the exit code
  (class 2; LEDGER #124).
- The `--v8-flags` allowlist checks a numeric value's FORM only: `--max-inlined-bytecode-size=NaN` passes, node
  then exits non-zero on every run and the tool ends `NO-VERDICT` (LEDGER #66).
- `bytecode-budget --context`: what the context columns do not show is in the "Limits of `--context`" bullet of its
  section.
- `ic-diff` ends `NO-VERDICT` on node 22 and 24, by design (LEDGER #83).
- A refusal can print a name that git, readlink or a PATH lookup resolved; a newline or CR in such a name, behind a
  symlink with a clean name (or in a PATH directory), reaches stderr inside that one refusal (exit 2; the last line is
  still `VERDICT NO-VERDICT`) (LEDGER #122).
- `allocation-diff --ablate`: `SAME` is not proof that FLAG does nothing or that the optimization is unused (the window
  may run a tier the flag does not govern). A flag that another flag makes void without changing its listed value (e.g.
  `--no-turbofan` under `--v8-flags --jitless`) is not seen, and can read `SAME` (see its section).
- `deopt-diff --ablate`: `SAME` is not proof that FLAG does nothing or that the optimization is unused (see its
  section).
- `NODE_NO_WARNINGS` is not stripped by `allocation-diff`; a warning-heavy driver can shift the GC count (LEDGER #84).
- `inlining-budget-diff` leaves its `--out` directory behind after a refusal, and a rerun on a non-empty one is refused:
  use a fresh `--out` (LEDGER #76, #80).
- In `inlining-budget-diff` file and ref mode the null-control NOTE is decided on `Signal.js` alone; a differing
  `Watch.js` prints the NOTE and then `DIFF`. The verdict is right; the NOTE is wrong (LEDGER #123).
- Driver output is trusted: a driver that prints V8 trace text, or bare number lines, can forge a result. A Worker
  writing while V8 prints can tear a record, which usually ends `NO-VERDICT`. Not always: a line holding only a
  number can be read as a bytecode length, and a `deopt-diff` marking line cut inside its first 23 bytes is lost with no
  sign, so a DIFF can read `SAME` (LEDGER #72, #92, #112).
- V8 prints function names raw, so a name with a line break in it can forge a trace line. `bytecode-budget`,
  `deopt-diff`, `inlining-budget-diff` (not with `--concurrent`) and `shape-diff` refuse such names, with the limits
  `-h` names (LEDGER #251, #253, #258, #259). `ic-diff` and `code-size-diff` refuse such names too, and names that
  hold a comma (`code-size-diff`: a TAB too) (LEDGER #261). `ir-diff` reads `NO-VERDICT` for both kinds of name, in
  any function the process compiles (`-h`).
- `ic-diff`: the line V8 logs for a code move says neither what moved nor how big it is. When V8 moves code the log
  had not named, and dead code of the asked function starts at the old address or just above it, an IC line read there
  before the move can count for that function: a possible wrong `SAME`, seen only on hand-made logs (LEDGER #274).
- `inlining-budget-diff` on V8 15.6 (node 27 alpha): V8 pads the name in a Maglev INLINE / SKIP line with blanks, so a
  function named `a ` (a blank at the end) prints there as `a`. With `--fn a` the run reads `NO-VERDICT` when another
  line of it prints `a ` whole, and as `a` when none does. Rename that function. `-h` lists the other names that cannot
  be told apart.
- `deopt-diff`: what its invalidation records do not show is in the "Limits" bullet of its section.
- a hard link to `--before` elsewhere in the repository (outside `--before`'s directory and below), or under a case-only
  sibling name on a case-sensitive file system, can stay undetected (LEDGER #71, #88, #89)
- `shape-diff` limits (LEDGER #146): a single cold `push(1.5)` emits no trace line and reads `SAME` (REPORTED: darwin arm64, node v22.23.5 /
  v24.22.3 / v26.8.2 / v27.0.0-alpha.0.1.0); the owner key is
  path-stripped, so two `del` helpers in different files share one key and an instability that moves between them reads
  `SAME` (not probed); a node whose log format renames or drops a trace prefix is not covered until captured; a function
  with no warm-up evidence ends `NO-VERDICT`; and the traced tier is not node's default (see the section).
- `shape-diff` names: a property key, function or script name in V8's own trace form reads `NO-VERDICT` for every
  function; not detected: names inside a WebAssembly module, text the driver itself prints in V8's form (`-h`, Names;
  LEDGER #258).
- `shape-diff` real-code limits (LEDGER #146, #153; a pass over LiteSignal, LiteArena, LiteFastBit32, LiteLogLogN and
  LiteYggdrasil on node v26.8.2 and v26.3.1, REPORTED; all fail closed or are named here):
  - `--fn <Class>` on a class with instance or static fields (private fields and `static {}` included):
    fixed in 1.3.1 within the stated limit (the class-window, see Classes; V8 logs each field initializer under the
    class name at the field line, and a
    class whose other locations are only its own field initializers now reads as one target). Still
    `NO-VERDICT` `ambiguous target function` (with the `(class-window: <reason class>: <reason text>)` suffix when the
    window refused): a class that is also defined elsewhere (a second same-name definition at another path), and any
    V8 outside 12.4, 13.6, 14.6, 15.6 (`class-window not audited for V8 <x.y>`). A class expression escapes (its
    initializer is unnamed). Target the methods when a refusal prints.
  - The class-window fails closed on a `/` whose regex and division readings disagree, raw U+2028 / U+2029 in a
    string, Zs spaces in code, and grammar newer than ES2025. It also refuses by the class the suffix prints:
    `escape` (a backslash in code; one inside a reading of an ambiguous `/` is class `slash`), `tokenizer` (a numeric
    literal followed by `.`, an identifier or a digit, e.g. member access on a numeric literal), `header` (a
    `class <T>` that is not a declaration header, or a target heritage outside the allowlist, a tagged template
    included) and `tripwire` (raw `class <T>` text inside the accepted class span, e.g. in a multi-line template
    field). Each of these is a counted fail-closed cost: valid code in these shapes reads ambiguous instead of one
    target. The tripwire matches `class`, whitespace and the name only, so a comment gap (`class/**/C`) does not trip
    it (the tokenizer checks still apply).
  - A class-element text `class C extends ...` passes the header checks only with synthetic locations (REPORTED rows):
    V8 logs no code named C for such text on the four nodes probed, so no real log reaches a window.
  - Functions compiled in eval, `data:` or other non-path scripts are not part of any target (the same scope as every
    shape-diff attribution path since 1.2.0): a same-name class there is ignored, and a log that forges such a
    location into the target refuses.
  - An added or removed NON-target class with fields reads `NO-VERDICT`: each field declaration adds a 1-hit top-level
    `CopyAddDescriptor` `MAP_REPLACE` line per run, counted as non-target instability. A field-less class reads `SAME`
    (the MapCreate single-hit rule).
  - Two same-name functions (e.g. a registry method and a module wrapper) read `ambiguous target function` once both
    compile. An arrow assigned as `read.set = (value) => ...` gets the inferred name `read.set`, which `--fn` refuses,
    so such code is only ever unattributed. The `UNATTR GEN` counts are trace lines (one event is 2 lines); attributed
    sites dedupe; verdicts are unaffected.
  - node v26.8.2 sometimes drops elements-transition lines (a LiteSignal null control read `NO-VERDICT` in 3 of 10
    runs; fail-closed).
  - A constructor field add, or a `push` that moves the elements kind, reads `SAME` / `NO-VERDICT` in default mode:
    use `--include-transitions`. A deopt loop with no shape event reads `SAME` (shape-diff sees shapes, not deopts: use
    `deopt-diff`).
  - The generalization key includes the `(+N maps)` count, so a changed count alone reads `DIFF`.
  - A source directory whose name holds V8's frame text (e.g. `a) [x+1 at y/`) reads `NO-VERDICT` once a trace line
    names it (up to 1.7.0 it could be mis-split; LEDGER #258).
- `code-size-diff` limits (C-5, C-9, C-4): a `DIFF` means the machine code changed, not that the function's source did
  (edits outside its body, in module scope or the class's field layout, can move it; cause UNVERIFIED). Maglev size may
  not repeat run to run on real code: a null-control `NO-VERDICT` names the tier. A driver that calls
  `%NeverOptimizeFunction` reads `NO-VERDICT` (its log carries a `code-disable-optimization` event and an unmarked
  bytecode record). A driver that runs WebAssembly can read `NO-VERDICT` (a .ts driver, or one that calls fetch(), runs
  Wasm too). A node with Turbolev on by default is `NO-VERDICT` (`--log-code` cannot tell Turbolev from TurboFan). On
  node 22 (Maglev off) a `--tiers maglev` target reads `NO-VERDICT` naming maglev; the live MG lane asserts exactly
  that. The live lanes' native list is illustrative: the MG lane forces Maglev with `%OptimizeMaglevOnNextCall`. In
  report mode the `NO-VERDICT` for a listed tier that was not reached says `not reached in run 1`; diff mode says `not
  reached on either side in run 1`.
- `import-audit` does not detect (LEDGER #182): a global added then restored during import; global lexical bindings made
  by a classic script (vm.runInThisContext or vm.Script: const / let / class at its top level) are not globalThis keys
  and are not seen when the name is new (one that shadows an existing own global reads `G changed <key> [lexical]`); a
  handle closed before end; prototypes outside the watched set (an accessor global or one created during import,
  constructors inside namespace objects such as Intl.* or WebAssembly.*, %GeneratorPrototype% /
  %AsyncGeneratorPrototype% and other hidden objects not in the 11, the global object's own [[Prototype]] included,
  module-private classes); the inner constructors' prototypes of namespace objects (e.g. Intl.Collator.prototype) are
  not descended; statics of any accessor global other than Buffer and process (only their statics are read, through
  their getters; e.g. a member of navigator is not seen); an assignment to performance (on node 26 / 27 also
  localStorage, sessionStorage) is not seen: node's setter for these accessor globals keeps the descriptor; a direct
  write by MODULE to process._events, process._eventsCount or process.allowedNodeEnvironmentFlags (excluded by name);
  statics of a global created during import, members below the first level of a statics object (e.g.
  Intl.DateTimeFormat.supportedLocalesOf), and the extensible flag or [[Prototype]] of a statics object; a reorder of
  existing process listeners (they are compared as a multiset by identity); worker threads; work that needs a later
  event-loop turn (timers, I/O callbacks); work a module starts at import whose callback needs a later event-loop turn
  (crypto, zlib; on node 26 / 27 also fs callbacks and fs/promises) is not seen: node lists no active resource for it;
  the same fs.readFile module reads DIRTY (`H FSReqCallback`) on node 24 and CLEAN on 26 / 27; an unref'd Immediate or
  any other unref'd non-Timeout resource; a timer made before import() and unref'd during it; an unhandled rejection at
  import; process.exitCode set during import; a Worker left running; a module that makes a write larger than the pipe
  buffer (8192 bytes on macOS) to stdout at import reads NO-VERDICT; a protector invalidation or GC line V8 drops while
  a stdout write MODULE made at import keeps the fd-1 pipe full mid-window, when the pipe drains before the end marker
  (a pipe still full at the end marker reads NO-VERDICT); exports (CommonJS or ESM) of any builtin other than node:fs,
  node:url, node:async_hooks (node:module, node:path, node:events, ...).
- `heap-count-diff` does not detect (LEDGER #232): objects freed before exit (this is what is held at exit, not what was
  allocated: allocation-diff's job); two constructors with one name (they are counted together); objects held only by a
  Worker or by a child process (only the main thread of the driver process is counted); growth over iterations (one
  point at exit, not a slope); --trace-gc-object-stats is not used: its output names no constructor and it needs
  --expose-gc; v8.queryObjects is not used: it needs the class object, which a name on the command line does not give,
  and it counts instances of subclasses too
- `ir-diff` does not detect (LEDGER #233): two functions named NAME, of which TurboFan compiles only one (which one is
  not checked); what an OSR compile of NAME holds (it reads NO-VERDICT); a trace and a log that agree but are not
  V8's: a driver that writes into the log path, or a function name made up so that it completes V8's own record format
  in both the trace and the log; what Turbolev would emit (it is refused); two callees whose names differ only in
  bytes outside [A-Za-z0-9_$.] (target= prints ? for each)
- `shape-diff` LEAD (LEDGER #147): the filter that dropped a `(+N maps)` generalization with identical representations
  is closed by M2a (such a line is no longer a no-op) and a target `[reconfiguring]` line is a `RECONF` verdict record.
  A back-pointer-less attribute reconfigure normalizes (`MAP_NORMALIZE`, `NO-VERDICT`, fail-closed); that path stays
  UNVERIFIED.
- These tools are not a security boundary: they run the driver you give them.

---

## What this is not

- Not a JavaScript API: the supported surface is the twelve
  commands; `alloc-per-op.mjs`'s ES exports serve its own tests
  and carry no API contract. These are command-line scripts (eleven bash, one node).
- Not a benchmark or a timing tool: no wall-clock claim, no ops per second.
- Not a byte counter in `allocation-diff`: it reports young-GC event counts, never allocated bytes. `alloc-per-op` counts
  on-heap bytes of one synchronous lane in the main isolate, and nothing off-heap.
- Not a Windows tool: eleven of the twelve need bash and a POSIX userland (`alloc-per-op` needs node >= 22 only; CI does
  not run Windows).
- Not a security boundary: the driver runs with your privileges.
- `import-audit` is not a security tool (accidental side effects only), not a bundler `sideEffects` analyzer, and not an
  import-time allocation profiler.

---

## Ecosystem

Part of the `@zakkster` micro-library suite. `inlining-budget-diff` is also vendored by lite-signal, whose
`Signal.js` / `Watch.js` shape its ref and file modes follow.

---

## License

MIT (c) Zahary Shinikchiev
