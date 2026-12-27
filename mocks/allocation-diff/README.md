# `mocks/allocation-diff/` -- allocation-diff.sh (26 cases)

Young-generation GC event count diff, --zero gate and --ablate
(one driver without and with one V8 flag; case mode `diff`).

```bash
node mocks/run.mjs --node /opt/homebrew/bin/node --tool allocation-diff
```

| Case | Kind | Class | Claim | Expect |
|---|---|---|---|---|
| `aa-alloc` | `aa` | A/A identical allocating driver in short vs long dir with non-zero Scavenges (AD-S1 + A7) | allocation-diff -h: byte-identical allocating drivers read SAME with matching non-zero young GCs; driver path length is not part of a record | `SAME` |
| `ablate-diff-escape-analysis` | `change` | --ablate: a short-lived object that only escape analysis removes | allocation-diff -h: --ablate compares the zero / non-zero class of the two legs; different -> DIFF (an allocation TurboFan scalar-replaces is not an allocation) | `DIFF` |
| `ablate-guard-no-effect` | `guard` | --ablate: the node takes FLAG in silence and keeps the old value | allocation-diff -h: a FLAG this node takes but does not apply exits 2 before any measured run (has no effect on this node) | `NO-VERDICT` |
| `ablate-limit-jitless` | `limit` | --ablate: --jitless makes FLAG void and the flag list does not show it | allocation-diff -h: a FLAG that another flag makes void without changing its listed value is not seen, and can read SAME | `SAME` |
| `ablate-same-object-escapes` | `same` | --ablate: the object is kept, so escape analysis has nothing to remove | allocation-diff -h: --ablate with a young GC in every run of both legs -> SAME | `SAME` |
| `ablate-teeth-wrong-expect` | `teeth` | runner teeth: a deliberately wrong SAME expectation on --ablate must trip DIFF | mocks/README.md: runner teeth control verifies a real DIFF is caught when SAME is expected | `SAME (teeth_got=DIFF)` |
| `bigint-alloc` | `change` | heap BigInt allocation in loop vs Smi Int32 (test262 BigInt) | allocation-diff -h: young-GC multiset in the marked window differs -> DIFF | `DIFF` |
| `closure-escapes-loop` | `change` | per-iteration let closure in loop allocates vs Smi accumulator (test262 block-scope) | allocation-diff -h: young-GC multiset in the marked window differs -> DIFF | `DIFF` |
| `guard-diff-driver-exits` | `guard` | diff-mode after driver fails to load and exits non-zero | allocation-diff -h: driver exiting non-zero in diff mode -> NO-VERDICT naming side and exit status | `NO-VERDICT` |
| `guard-dup-end-marker` | `guard` | a second @@LITE-MARK end line triggers the guard | allocation-diff -h: a marker given twice -> NO-VERDICT | `NO-VERDICT` |
| `guard-dup-start-marker` | `guard` | a second @@LITE-MARK start line triggers the guard | allocation-diff -h: a marker given twice -> NO-VERDICT | `NO-VERDICT` |
| `guard-marker-order` | `guard` | end marker written before start marker refused | allocation-diff -h: @@LITE-MARK end before @@LITE-MARK start -> NO-VERDICT | `NO-VERDICT` |
| `guard-missing-end-marker` | `guard` | missing @@LITE-MARK end marker triggers guard (AD-G1) | allocation-diff -h: missing @@LITE-MARK end marker -> NO-VERDICT | `NO-VERDICT` |
| `guard-old-gc` | `guard` | old-generation GC inside window fails closed (AD-G3) | allocation-diff -h: old-generation GC in the window empties young space -> NO-VERDICT | `NO-VERDICT` |
| `guard-v8flags-backslash` | `guard` | --v8-flags keeps a backslash in a flag token and refuses the token | allocation-diff -h: --v8-flags accepts only V8 tuning flags of this node -> NO-VERDICT | `NO-VERDICT` |
| `guard-v8flags-concurrent-recomp` | `guard` | --v8-flags refuses a flag the script itself sets (concurrent recompilation) | allocation-diff -h: --v8-flags must not set a flag the script pins -> NO-VERDICT | `NO-VERDICT` |
| `guard-worker-alloc` | `guard` | Worker thread GC lines missed by main-thread guard (AD-G2) | allocation-diff -h: Worker GC lines appear in trace but not guard count -> NO-VERDICT the guard did not count | `NO-VERDICT` |
| `limit-sub-megabyte` | `limit` | allocations below 1 MB semi-space stay invisible (AD-S2) | allocation-diff -h: ZERO / 0 young GC means < 1 semi-space (1 MB), not zero bytes -> SAME | `SAME` |
| `object-escapes` | `change` | escaping object allocation added in window (AD-C1) | allocation-diff -h: young-GC multiset in the marked window differs -> DIFF | `DIFF` |
| `rest-args-alloc` | `change` | rest parameter ...args JSArray allocation vs fixed-arity Smi (test262 rest-parameters) | allocation-diff -h: young-GC multiset in the marked window differs -> DIFF | `DIFF` |
| `teeth-wrong-expect` | `teeth` | runner teeth: deliberately wrong SAME expectation must trip DIFF | mocks/README.md: runner teeth control verifies a real DIFF is caught when SAME is expected | `SAME (teeth_got=DIFF)` |
| `volume-doubled` | `change` | young allocation volume doubled inside window (AD-C4) | allocation-diff -h: differing young-GC counts between before and after -> DIFF | `DIFF` |
| `zero-clean` | `change` | --zero gate passes clean Smi-only Int32Array window as ZERO (AD-C3) | allocation-diff -h: --zero with no young GC in the window in any run -> ZERO | `ZERO` |
| `zero-minor-ms` | `change` | --zero with --v8-flags --minor-ms counts Minor Mark-Sweep young GCs as NONZERO | allocation-diff -h: --zero with young GC in the window in every run -> NONZERO; on node 22 a run with --minor-ms is always NO-VERDICT (the guard cannot count a Minor Mark-Sweep) | `NONZERO` (22: `NO-VERDICT`) |
| `zero-nonzero` | `change` | --zero gate flags allocating window as NONZERO (AD-C2) | allocation-diff -h: --zero with young GC in the window in every run -> NONZERO | `NONZERO` |
| `zero-process-exit` | `change` | a driver ending in process.exit(0) still has its guard count read at exit | allocation-diff: a driver that ends with process.exit(0) still gets the guard count at exit, so a clean window -> ZERO | `ZERO` |
