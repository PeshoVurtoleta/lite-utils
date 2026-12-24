# `mocks/deopt-diff/` -- deopt-diff.sh (25 cases)

V8 deoptimization multiset diff (natives-forced determinism).

```bash
node mocks/run.mjs --node /opt/homebrew/bin/node --tool deopt-diff
```

| Case | Kind | Class | Claim | Expect |
|---|---|---|---|---|
| `aa-deopt` | `aa` | A/A identical deopting driver with non-zero deopt evidence (DD-S1) | deopt-diff -h: identical deopting drivers read SAME with matching non-zero deopt count | `SAME` |
| `aa-mono` | `same` | clean monomorphic optimized pair reads SAME | deopt-diff -h: optimized target with 0 deopts and 0 invalidations on both sides -> SAME | `SAME` |
| `aa-pathlen` | `aa` | A/A identical deopting driver in short vs long directory (b125 U0) | deopt-diff -h: byte-identical drivers read SAME with matching non-zero deopt count; the driver's path length is not part of a record | `SAME` |
| `deopt-detached-buffer` | `change` | eager deopt loading from a detached ArrayBuffer TypedArray view (V8 15.6 reports it as wrong map) | deopt-diff -h: reading a TypedArray backed by a detached ArrayBuffer triggers eager deopt -> DIFF; the reason reads 'array buffer was detached' on V8 12.4-14.6 and 'wrong map' on V8 15.6 (Q-NM1-DETACHED) | `DIFF (v27:DIFF)` |
| `deopt-holey-nan` | `change` | eager deopt reading hole NaN from HOLEY_DOUBLE_ELEMENTS array | deopt-diff -h: reading an elided hole from a warmed holey double array triggers eager hole deopt -> DIFF | `DIFF` |
| `deopt-int32-overflow` | `change` | eager deopt on Int32 addition overflow | deopt-diff -h: Int32-specialized add overflowing 32-bit signed range triggers eager deopt -> DIFF | `DIFF` |
| `deopt-minus-zero` | `change` | eager deopt on negative zero multiplication result | deopt-diff -h: Smi-specialized multiply producing -0 triggers eager deopt -> DIFF | `DIFF` |
| `deopt-removed` | `change` | existing eager deopt removed (DD-C2) | deopt-diff -h: removing a deopt record in after -> DIFF naming reason | `DIFF` |
| `deopt-soft-unexecuted` | `change` | insufficient type feedback deopt entering unexecuted cold branch | deopt-diff -h: entering an unexecuted branch lacking type feedback triggers Insufficient type feedback deopt (deopt-eager across Node 22-27) -> DIFF | `DIFF` |
| `dep-invalidate-proto` | `change` | a prototype property written after tier-up invalidates off-stack code (DD-C8) | deopt-diff -h: one I record per '[marking dependent code .. for deoptimization, reason: R]' line -> DIFF; the driver without the write has none | `DIFF` |
| `file-mode-deopt` | `change` | frozen-file mode (--before/--after --driver) new deopt (11.A A8) | deopt-diff -h: file mode stages frozen --before and --after modules beside --driver -> DIFF | `DIFF` |
| `gc-superseded-maglev` | `same` | one side runs a full GC between tier-up and the invalidation; the function stays in use (DD-S4) | deopt-diff -h: a MAGLEV I record is dropped only when the same event also holds a TURBOFAN_JS (or TURBOFAN) line with the same sfi address, the same reason and a higher opt id: that newer code had replaced it, and a full GC can remove its line -> SAME (Node 22: one TURBOFAN line on both sides) | `SAME (v22:SAME)` |
| `gc-unused-function` | `limit` | one side runs a full GC between tier-up and the invalidation; nothing uses the function after it (DD-L1) | deopt-diff -h: 'a full GC between tier-up and the invalidation can remove every marking line of a function the driver does not use after it (seen on Node 22, 24, 26 and 27), so a pair where only one side collects can read DIFF, and one where both collect can read SAME' -> DIFF | `DIFF` |
| `getter-deopt` | `change` | two-word getter name (--fn "get value") deopt detected | deopt-diff -h: supports two-word accessor names like "get value" -> DIFF | `DIFF` |
| `guard-forged-name` | `guard` | a function name with a line break holds text that looks like a trace line (DD-G2) | deopt-diff -h: V8 prints a function name raw, line breaks included; a compile line cut by a line break is X 'compile: torn trace line' for every fn -> NO-VERDICT | `NO-VERDICT` |
| `guard-missing-import` | `guard` | after side cannot load its module graph (sibling ./dep.mjs not staged) (b125 U0) | deopt-diff -h: a driver that exits non-zero is NO-VERDICT (driver exited <rc> in run <k>), never a 0-deopt side | `NO-VERDICT` |
| `guard-never-optimized` | `guard` | target never optimized triggers guard (DD-G1) | deopt-diff -h: function never compiled by Maglev or TurboFan -> NO-VERDICT | `NO-VERDICT` |
| `inlined-callee-deopt` | `change` | deopt inside inlined callee charged to caller (DD-C5) | deopt-diff -h: a deopt of an inlined callee counts for the caller named on the bailout line -> DIFF | `DIFF` |
| `invalidation-same-name` | `change` | two methods named read, one MAGLEV and one TURBOFAN_JS, both invalidated before, only the second after (DD-C9) | deopt-diff -h: a MAGLEV I record is dropped only when the same event also holds a TURBOFAN_JS (or TURBOFAN) line with the same sfi address; a line of another method with the same name has another address and drops nothing -> DIFF; Node 22 has no Maglev code by default, so the first method has no optimized code to invalidate there -> SAME | `DIFF (v22:SAME)` |
| `lazy-deopt` | `change` | lazy deopt triggered while optimized caller is on stack (DD-C6) | deopt-diff -h: an on-stack invalidation gives an I record and a D 'deopt-lazy ((unknown))' record, both kept -> DIFF naming both | `DIFF` |
| `new-deopt` | `change` | new eager deopt introduced (DD-C1) | deopt-diff -h: a new deopt record in after only -> DIFF naming reason | `DIFF` |
| `off-stack-invalidation` | `change` | dependency invalidation while the function is off-stack: no bailout line, one invalidation record (DD-C7) | deopt-diff -h: one I record per '[marking dependent code .. for deoptimization, reason: R]' line; the run-1 D and I multisets are compared -> DIFF with a dep-invalidate line | `DIFF` |
| `reason-changed` | `change` | deopt reason changes from Smi check to out-of-bounds (DD-C3) | deopt-diff -h: deopt reason is part of the multiset key -> DIFF | `DIFF` |
| `teeth-wrong-expect` | `teeth` | runner teeth: deliberately wrong expectation must trip DIFF | PROPOSAL section 5: runner teeth control verifies a real DIFF is caught when SAME is expected | `SAME (teeth_got=DIFF)` |
| `tier-section-markers-only` | `same` | REPORTED tier-section op marker spacing differs -> SAME (DD-S2) | deopt-diff -h: tier section is REPORTED only and never moves the verdict -> SAME | `SAME` |
