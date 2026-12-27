# `mocks/alloc-per-op/` -- alloc-per-op.mjs (14 cases)

Steady-state on-heap bytes per op gate (--max) and A/B (--tol).

```bash
node mocks/run.mjs --node /opt/homebrew/bin/node --tool alloc-per-op
```

| Case | Kind | Class | Claim | Expect |
|---|---|---|---|---|
| `aa-box` | `aa` | A/A identical boxing lanes with non-zero peak B/op (11.A A7) | PROPOSAL 11.A A7: A/A twin compares two identical non-zero boxing lanes in differing path lengths -> SAME | `SAME` |
| `ab-box-vs-f64` | `change` | A/B diff between boxing lane and zero-alloc lane (AP-C3) | alloc-per-op -h: A/B --tol when peak delta exceeds tolerance -> DIFF | `DIFF` |
| `ab-closure-vs-zero` | `change` | A/B diff between escaping arrow-closure lane and zero-alloc lane | alloc-per-op -h: A/B --tol when peak delta exceeds tolerance -> DIFF | `DIFF` |
| `ab-identical-f64` | `same` | A/B identical zero-alloc benches read SAME (AP-C4) | alloc-per-op -h: identical benches within --tol -> SAME | `SAME` |
| `ab-only-a` | `change` | A/B lane present only in bench A (AP-C5 / RISK-3) | alloc-per-op -h: lane present only in A prints ONLY-A row and exits 1 (top-level A/B summary DIFF) | `DIFF` |
| `bigint-over-max` | `change` | heap BigInt addition exceeds --max gate (test262 BigInt) | alloc-per-op -h: two judged windows above --max + hi (or one above --max + 4 x hiFixed + 0.001 x its reading) -> FAIL | `FAIL` |
| `box-over-max` | `change` | boxing lane exceeds --max gate (AP-C1) | alloc-per-op -h: two judged windows above --max + hi (or one above --max + 4 x hiFixed + 0.001 x its reading) -> FAIL | `FAIL` |
| `f64-within-max` | `change` | zero-alloc Float64Array lane passes --max gate (AP-C2) | alloc-per-op -h: peak B/op + lo <= --max -> PASS | `PASS` |
| `guard-async-lane` | `guard` | async lane function is refused (AP-G2) | alloc-per-op -h: an async lane is refused because lanes must be plain synchronous functions -> NO-VERDICT | `NO-VERDICT` |
| `guard-lane-throws` | `guard` | sync lane throwing an error is caught as NO-VERDICT exit 2 | alloc-per-op.mjs: a lane that throws during measurement exits 2 with alloc-per-op: NO VERDICT on stderr | `NO-VERDICT` |
| `guard-return-value` | `guard` | lane returning a value is refused (AP-G1) | alloc-per-op -h: a lane that returns a value is refused -> NO-VERDICT | `NO-VERDICT` |
| `limit-elided-alloc` | `limit` | dropped non-escaping allocation elided by V8 reads PASS (AP-L1) | alloc-per-op -h: known limit -- a dropped allocation may be elided by V8 and read 0 B/op -> PASS | `PASS` |
| `limit-void-newspace` | `limit` | lane exceeding new space per sub-window triggers VOID NO-VERDICT (AP-L2) | alloc-per-op -h: a GC inside a sub-window VOIDs it -> NO VERDICT, never FAIL | `NO-VERDICT` |
| `teeth-wrong-expect` | `teeth` | runner teeth: deliberately wrong PASS expectation must trip FAIL | mocks/README.md: runner teeth control verifies a real FAIL is caught when PASS is expected | `PASS (teeth_got=FAIL)` |
