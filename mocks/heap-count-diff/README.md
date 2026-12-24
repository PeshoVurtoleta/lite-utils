# `mocks/heap-count-diff/` -- heap-count-diff.sh (9 cases)

Live object count per constructor name at driver exit, before vs after.

```bash
node mocks/run.mjs --node /opt/homebrew/bin/node --tool heap-count-diff
```

The counts in `expect` (1000, 1200, 500 + 500, ...) are the literals each driver writes in its own loop, not observed numbers.
Snapshot sizes and Node's own objects never appear in `expect`.

| Case | Kind | Class | Claim | Expect |
|---|---|---|---|---|
| `aa-pathlen` | `aa` | A/A: byte-identical drivers in a short and a long directory | heap-count-diff -h: a count is the live objects under the constructor name V8 recorded, never bytes; byte-identical drivers in two directories -> SAME | `SAME` |
| `aa-same` | `aa` | A/A: one driver file given as both DRIVER_BEFORE and DRIVER_AFTER | heap-count-diff -h: live objects per constructor name at driver exit; one driver holds what it holds on either side -> SAME | `SAME` |
| `drop-before-exit` | `limit` | 1000 Foo made and dropped before exit are not in the count | heap-count-diff -h: Not detected: objects freed before exit (this is what is held at exit, not what was allocated) -> SAME | `SAME` |
| `foo-1000-vs-1200` | `change` | 200 more Foo held at exit, the same number of Bar | heap-count-diff -h: unequal counts of a constructor -> its DIFF line with the before= and after= counts; an equal constructor in the same run stays SAME; any DIFF -> VERDICT DIFF | `DIFF` |
| `guard-driver-exits` | `guard` | the after driver holds the same Foo but ends with exit code 3 | heap-count-diff -h: a non-zero driver exit is the first NO-VERDICT reason of a run, per constructor and side -> NO-VERDICT, whatever the counts say | `NO-VERDICT` |
| `guard-no-such-ctor` | `guard` | --ctor names a class neither driver has | heap-count-diff -h: 0 and 0 -> NO-VERDICT, no object of that name on either side: no such constructor, or none alive at exit | `NO-VERDICT` |
| `guard-null-control` | `guard` | the after driver holds one more Foo from its second run on | heap-count-diff -h: run 1 vs runs 2..N of one side is the null control; a count that moves between runs -> NO-VERDICT naming side, run and both counts | `NO-VERDICT` |
| `limit-same-name-ctors` | `limit` | one class Foo vs two different classes both named Foo | heap-count-diff -h: counts go by NAME: two classes with one name are one count -> SAME | `SAME` |
| `teeth-wrong-expect` | `teeth` | runner teeth: deliberately wrong SAME expectation must trip DIFF | mocks/README.md: runner teeth control verifies a real DIFF is caught when SAME is expected | `SAME (teeth_got=DIFF)` |
