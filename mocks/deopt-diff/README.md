# `mocks/deopt-diff/` -- deopt-diff.sh (20 cases)

V8 deoptimization multiset diff (natives-forced determinism).

```bash
node mocks/run.mjs --node /opt/homebrew/bin/node --tool deopt-diff
```

| Case | Kind | Class | Claim | Expect |
|---|---|---|---|---|
| `aa-deopt` | `aa` | A/A identical deopting driver with non-zero deopt evidence (DD-S1) | deopt-diff -h: identical deopting drivers read SAME with matching non-zero deopt count | `SAME` |
| `aa-mono` | `same` | clean monomorphic optimized pair reads SAME | deopt-diff -h: optimized target with 0 deopts on both sides -> SAME | `SAME` |
| `aa-pathlen` | `aa` | A/A identical deopting driver in short vs long directory (b125 U0) | deopt-diff -h: byte-identical drivers read SAME with matching non-zero deopt count; the driver's path length is not part of a record | `SAME` |
| `deopt-detached-buffer` | `change` | eager deopt loading from a detached ArrayBuffer TypedArray view (V8 15.6 reports it as wrong map) | deopt-diff -h: reading a TypedArray backed by a detached ArrayBuffer triggers eager deopt -> DIFF; the reason reads 'array buffer was detached' on V8 12.4-14.6 and 'wrong map' on V8 15.6 (Q-NM1-DETACHED) | `DIFF (v27:DIFF)` |
| `deopt-holey-nan` | `change` | eager deopt reading hole NaN from HOLEY_DOUBLE_ELEMENTS array | deopt-diff -h: reading an elided hole from a warmed holey double array triggers eager hole deopt -> DIFF | `DIFF` |
| `deopt-int32-overflow` | `change` | eager deopt on Int32 addition overflow | deopt-diff -h: Int32-specialized add overflowing 32-bit signed range triggers eager deopt -> DIFF | `DIFF` |
| `deopt-minus-zero` | `change` | eager deopt on negative zero multiplication result | deopt-diff -h: Smi-specialized multiply producing -0 triggers eager deopt -> DIFF | `DIFF` |
| `deopt-removed` | `change` | existing eager deopt removed (DD-C2) | deopt-diff -h: removing a deopt record in after -> DIFF naming reason | `DIFF` |
| `deopt-soft-unexecuted` | `change` | insufficient type feedback deopt entering unexecuted cold branch | deopt-diff -h: entering an unexecuted branch lacking type feedback triggers Insufficient type feedback deopt (deopt-eager across Node 22-27) -> DIFF | `DIFF` |
| `file-mode-deopt` | `change` | frozen-file mode (--before/--after --driver) new deopt (11.A A8) | deopt-diff -h: file mode stages frozen --before and --after modules beside --driver -> DIFF | `DIFF` |
| `getter-deopt` | `change` | two-word getter name (--fn "get value") deopt detected | deopt-diff -h: supports two-word accessor names like "get value" -> DIFF | `DIFF` |
| `guard-missing-import` | `guard` | after side cannot load its module graph (sibling ./dep.mjs not staged) (b125 U0) | deopt-diff -h: a driver that exits non-zero is NO-VERDICT (driver exited <rc> in run <k>), never a 0-deopt side | `NO-VERDICT` |
| `guard-never-optimized` | `guard` | target never optimized triggers guard (DD-G1) | deopt-diff -h: function never compiled by Maglev or TurboFan -> NO-VERDICT | `NO-VERDICT` |
| `inlined-callee-deopt` | `change` | deopt inside inlined callee charged to caller (DD-C5) | deopt-diff -h: a deopt of an inlined callee counts for the caller named on the bailout line -> DIFF | `DIFF` |
| `lazy-deopt` | `change` | lazy deopt triggered while optimized caller is on stack (DD-C6) | deopt-diff -h: lazy deopt record differs between before and after -> DIFF | `DIFF` |
| `new-deopt` | `change` | new eager deopt introduced (DD-C1) | deopt-diff -h: a new deopt record in after only -> DIFF naming reason | `DIFF` |
| `off-stack-invalidation` | `limit` | dependency invalidation while function is off-stack is not a deopt record (DD-S3) | deopt-diff -h: dependency invalidation off-stack ([marking dependent code], no bailout line) is not a deopt record -> SAME | `SAME` |
| `reason-changed` | `change` | deopt reason changes from Smi check to out-of-bounds (DD-C3) | deopt-diff -h: deopt reason is part of the multiset key -> DIFF | `DIFF` |
| `teeth-wrong-expect` | `teeth` | runner teeth: deliberately wrong expectation must trip DIFF | PROPOSAL section 5: runner teeth control verifies a real DIFF is caught when SAME is expected | `SAME (teeth_got=DIFF)` |
| `tier-section-markers-only` | `same` | REPORTED tier-section op marker spacing differs -> SAME (DD-S2) | deopt-diff -h: tier section is REPORTED only and never moves the verdict -> SAME | `SAME` |
