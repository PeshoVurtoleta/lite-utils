# `mocks/ir-diff/` -- ir-diff.sh (16 cases)

The operations that cost (allocations, calls, deopt checks, write barriers) in the TurboFan graph of one function, before vs after.

```bash
node mocks/run.mjs --node /opt/homebrew/bin/node --tool ir-diff
```

Most drivers are byte-identical copies of `test/fixtures/ir-diff/drivers/` (their sums: `test/fixtures/ir-diff/MANIFEST.sha256`).
Written only for this folder: the drivers of `limit-same-name`, `limit-zero-units` (after), `report-no-unit`, `guard-null-control` (after) and `guard-driver-exits` (after).
The `expect` of a `change` case names an operation and, except in `guard-a-vs-guard-b`, the side it is missing on; no `expect` holds a size, a builtin or an address.
Every case except `callee-ha-vs-hb` runs without `--allow-natives-syntax`.

Nodes: 22 (arm64 and x64), 24, 26 and 27; the tool refuses any other major, and then every case here is red.
Node 22 has its own expected text in `limit-osr` (it prints the OSR compile under the function's name) and in `limit-forge-stdout` (the forged banner is not its own); the verdict is the same.
Platforms (from -h): arm64; x64: REPORTED (linux-x64 hosted-CI capture of the L8 probe set, not a run of this tool: research-capture-l8 run 51520960316 @ d4901e70, 2026-12-24: node 22.23.5 22.24.0 24.22.3 24.24.0 26.3.1 26.8.2 26.13.1 26.15.0); other x64 nodes UNVERIFIED; not gated.

| Case | Kind | Class | Claim | Expect |
|---|---|---|---|---|
| `aa-pathlen` | `aa` | A/A: byte-identical drivers in two directories, 84 characters apart | ir-diff -h: each run is made in the driver's own directory and the keys hold no path; byte-identical drivers in two directories -> SAME | `SAME` |
| `aa-same` | `aa` | A/A: one driver file given as both BEFORE and AFTER | ir-diff -h: SAME is an identical key multiset on both sides; one driver has one multiset -> SAME | `SAME` |
| `callee-ha-vs-hb` | `change` | the same call of two different never-inlined helpers (helper-natives: the % line is only for the helpers) | ir-diff -h: JSCall [..] target=F names the called JS function; another callee is another key -> DIFF; a driver with %-natives needs --allow-natives-syntax in --v8-flags | `DIFF` |
| `ea-esc-vs-noesc` | `change` | an object that is stored in a holder vs the same object used only inside the function | ir-diff -h: the keys are read from the last graph before instruction selection; an allocation that escape analysis removed is not in it -> DIFF | `DIFF` |
| `fold-1-vs-fold-arr` | `change` | one object literal vs one array literal stored in the same holder | ir-diff -h: AllocCall B size=N is a call of the allocation builtin with its folded bytes; another size is another key -> DIFF | `DIFF` |
| `guard-a-vs-guard-b` | `change` | integer arguments vs a property read from an object argument | ir-diff -h: DeoptimizeIf [..] is a deopt check; another set of checks -> DIFF | `DIFF` |
| `guard-driver-exits` | `guard` | the after driver ends with exit code 1 after the same work | ir-diff -h: a failed run -> NO-VERDICT, whatever the trace says | `NO-VERDICT` |
| `guard-null-control` | `guard` | the after driver has another body from its second run on | ir-diff -h: run 1 vs runs 2..N of a side is the null control; a key multiset that moves between runs -> NO-VERDICT | `NO-VERDICT` |
| `limit-forge-stdout` | `limit` | the driver prints a whole trace of a function V8 never optimized | ir-diff -h: a number of TurboFan code records in the log other than the number of units, or an unknown section banner -> NO-VERDICT; the printed banner is not the one of node 22 | `NO-VERDICT` (22: `NO-VERDICT`, other text) |
| `limit-osr` | `limit` | a function with one long loop, called once: only an OSR compile | ir-diff -h: an OSR compile, like 0 units, reads NO-VERDICT. V8 premise of the case (not -h text): node 22 prints the OSR compile under the name, later majors do not | `NO-VERDICT` (22: `NO-VERDICT`, other text) |
| `limit-same-name` | `limit` | two functions named target, both compiled by TurboFan | ir-diff -h: more than 1 unit of NAME -> NO-VERDICT; the tool does not choose between two functions of one name | `NO-VERDICT` |
| `limit-zero-units` | `limit` | a hot function vs the same function called ten times | ir-diff -h: 0 units (NAME was never compiled by TurboFan) -> NO-VERDICT for that side, not DIFF | `NO-VERDICT` |
| `report-no-unit` | `guard` | report mode: a function that is called ten times | ir-diff -h: 0 units (NAME was never compiled by TurboFan) -> NO-VERDICT; the line says how to warm it up | `NO-VERDICT` |
| `report-ok` | `same` | report mode: one hot function with one object literal | ir-diff -h: --report prints the key multiset of one DRIVER; one readable unit per run -> OK | `OK` |
| `teeth-wrong-expect` | `teeth` | runner teeth: deliberately wrong SAME expectation must trip DIFF | mocks/README.md: runner teeth control verifies a real DIFF is caught when SAME is expected | `SAME (teeth_got=DIFF)` |
| `wb-smi-vs-wb-obj` | `change` | a small integer vs an object stored in the same field | ir-diff -h: StoreWB R, K is a store with a write barrier; a small integer needs none, an object does -> DIFF | `DIFF` |
