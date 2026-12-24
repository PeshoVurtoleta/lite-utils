# deopt-diff real-trace fixtures (node v26.8.2)

Verbatim captures (S-9). Nothing in the `.txt` files was edited or truncated. There are 17: the eight of 2026-11-03
(deopt, mono, a-lazy, b-invalidate, c-inlined, d-osr, e-getter, f-marks), which the sections up to "Stability"
describe, and the nine `l9-*` ones of 2026-12-23, which have their own section at the end.

- Node: v26.8.2 (`node --version`), the node on PATH (Homebrew, `/opt/homebrew/bin/node`)
- Host: Darwin arm64 (`uname -sm`)
- Date: 2026-11-03
- Capture dir: `/private/tmp/dd-fx/node-26.8.2/`, a neutral copy of the eight `.mjs` files, so no
  home path enters a trace. The verbose `;;; deoptimize at <file:///private/tmp/dd-fx/node-26.8.2/X.mjs:L:C>`
  lines carry that path; a capture from any other dir differs there (and in nothing a record reads).
- Drivers (ESM; `.mjs` so the module type is unambiguous):
  - `deopt.mjs` / `mono.mjs`: `.handoff/evidence/p3-probe/drv-deopt.js` plus MD-18 markers written with
    `fs.writeSync(1, ...)`: `@@LITE-MARK op 2` after the 2 warm calls, `op 3` after `add(5, 6)`, `op 4` at the
    end. `mono.mjs` differs in one line: `add(7, 8)` instead of `add('x', 'y')`. The added
    `import { writeSync } from 'node:fs';` line moves `add` to line 2 (deopt at `deopt.mjs:2:31`).
  - `a-lazy.mjs`, `b-invalidate.mjs`, `c-inlined.mjs`, `d-osr.mjs`, `e-getter.mjs`, `f-marks.mjs`: the p3-probe
    `drv-<name>.js` copied verbatim (cmp-equal). No change was needed: the package is `"type": "module"`, so the
    `.js` originals already ran as ESM; `f-marks` is the only one with an `import`.

## Capture commands (run with cwd = the capture dir)

    env -u NODE_OPTIONS node --allow-natives-syntax --trace-deopt-verbose --trace-opt --no-concurrent-recompilation X.mjs > X.txt 2>&1

for X = deopt, mono, a-lazy, b-invalidate, c-inlined, d-osr, e-getter; `f-marks.mjs sync` (argv `sync`: the
markers go through `fs.writeSync(1, ...)`). Every run exited 0.

## Census (grep only)

Counted with `grep -c` on line-start patterns: MAGLEV = `^\[completed compiling .*(target MAGLEV) - took`,
TURBOFAN_JS = `^\[completed compiling .*(target TURBOFAN_JS) - took`, OSR = `^\[completed compiling .*) OSR - took`,
bailout = `^\[bailout (` (the `[bailout end.` lines are not counted), deopt-at = `;;; deoptimize at` (indented),
marks = `^@@LITE-MARK op`, dep = `^\[marking dependent code`.

| file | bytes | lines | MAGLEV | TURBOFAN_JS | OSR | bailout | deopt-at | marks | dep |
|---|---|---|---|---|---|---|---|---|---|
| deopt.txt | 3112 | 34 | 1 | 1 | 0 | 1 | 1 | 3 | 0 |
| mono.txt | 895 | 9 | 1 | 1 | 0 | 0 | 0 | 3 | 0 |
| a-lazy.txt | 3495 | 37 | 1 | 1 | 0 | 1 | 0 | 0 | 1 |
| b-invalidate.txt | 1026 | 7 | 1 | 1 | 0 | 0 | 0 | 0 | 1 |
| c-inlined.txt | 5012 | 55 | 1 | 1 | 0 | 1 | 1 | 0 | 0 |
| d-osr.txt | 709 | 5 | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| e-getter.txt | 2969 | 30 | 1 | 1 | 0 | 1 | 1 | 0 | 0 |
| f-marks.txt | 1022 | 16 | 1 | 1 | 0 | 0 | 0 | 10 | 0 |

The functions those lines name:

| file | MAGLEV | TURBOFAN_JS / OSR | bailout (fn@code kind (reason)) | deopt-at / dep | marks (line) |
|---|---|---|---|---|---|
| deopt.txt | isPosixPathSeparator | add | add@TURBOFAN_JS deopt-eager (not a Smi) | deopt.mjs:2:31 | op 2 (4), op 3 (8), op 4 (34) |
| mono.txt | isPosixPathSeparator | add | - | - | op 2 (4), op 3 (8), op 4 (9) |
| a-lazy.txt | isPosixPathSeparator | lazyFn | lazyFn@TURBOFAN_JS deopt-lazy ((unknown)) | dep: SFI lazyFn, dependent prototype chain changed | - |
| b-invalidate.txt | isPosixPathSeparator | offFn | - | dep: SFI offFn, dependent prototype chain changed | - |
| c-inlined.txt | isPosixPathSeparator | outer | outer@TURBOFAN_JS deopt-eager (not a Smi) | c-inlined.mjs:2:33 inlined at c-inlined.mjs:3:31 | - |
| d-osr.txt | isPosixPathSeparator | loopFn (target MAGLEV) OSR | - | - | - |
| e-getter.txt | isPosixPathSeparator | get value | get value@TURBOFAN_JS deopt-eager (out of bounds) | e-getter.mjs:2:86 | - |
| f-marks.txt | isPosixPathSeparator | add | - | - | op 10..50 (4-8), op 60..100 (12-16) |

Placement: in deopt.txt / mono.txt the `add` TURBOFAN_JS triple (marking, compiling, completed) sits between
`op 2` and `op 3`, and deopt.txt's bailout block between `op 3` and `op 4`. In f-marks.txt the `add` triple is
lines 9-11, between `op 50` and `op 60`. The only MAGLEV compile of each of these eight is node's internal
`isPosixPathSeparator` (the p3-probe captures, from a longer path, also compiled `normalizeString`): the
node-internal set is not fixed, so a reader selects by the named function, never by counting lines.

## Stability

3 further captures per driver in the same capture dir, whole output masked with
`sed -E 's/0x[0-9a-fA-F]+/A/g; s/took [0-9.]+(, [0-9.]+)* ms/took T ms/'` (p3-probe README), sha256/8: every
capture equals the masked fixture (3/3 each). Masked sha256/8: deopt becee554, mono 0d9f9623, a-lazy 34370ea8,
b-invalidate 8e24dfd6, c-inlined f42f14e7, d-osr 3caaef62, e-getter 7a40e430, f-marks b38b64da.
Log: `.handoff/evidence/p3g4/` (run.sh, run.log, PROVENANCE.txt).

## L9 captures (`l9-*`, 2026-12-23): code invalidated because something it depends on changed

- Node v26.8.2, `/opt/homebrew/bin/node`; host Darwin arm64, load average 2.2. The nine drivers were written for this
  fixture set. In each one the measured function is `target`; the first line of the file says what the driver is for.
- Capture dir: `/private/tmp/dd-fx-l9/node-26.8.2/`, a neutral copy of the nine drivers.
- Commands (cwd = the capture dir; the env is stripped of `NODE`, `NODE_OPTIONS`, `NODE_V8_COVERAGE`,
  `NODE_COMPILE_CACHE`, `NODE_REDIRECT_WARNINGS` and the editor variables). Every run exited 0.

      node --allow-natives-syntax --trace-deopt-verbose --trace-opt --no-concurrent-recompilation X.mjs > X.txt 2>&1
      node --expose-gc            --trace-deopt-verbose --trace-opt --no-concurrent-recompilation X.mjs > X.txt 2>&1

  The first for l9-p5-proto, l9-p5-nomut, l9-r1-holderconst, l9-k-maglev and l9-dm2, the second for l9-gc0, l9-gc1,
  l9-g03h-before and l9-g03h-after.

What each driver is for:

| driver | what it does | read against |
|---|---|---|
| l9-p5-proto | `target` is optimized, then the near prototype gains the property it reads from the far one | l9-p5-nomut |
| l9-p5-nomut | the same without that write | l9-p5-proto |
| l9-r1-holderconst | the value on the far prototype changes instead: another reason | l9-p5-proto |
| l9-k-maglev | `target` is MAGLEV code: another tier | l9-p5-proto |
| l9-dm2 | optimized and invalidated twice: another count | l9-p5-proto |
| l9-gc0 | `target` gets hot by itself; its old MAGLEV code still exists when the prototype changes | l9-gc1 |
| l9-gc1 | the same, but two full collections drop the MAGLEV code first | l9-gc0 |
| l9-g03h-before | only the MAGLEV code of `target` depends on what changes | l9-g03h-after |
| l9-g03h-after | the same without that write | l9-g03h-before |

Census (grep only). The three `target` columns count lines that name `target`: compiles = `^\[completed compiling`,
invalidations = `^\[marking dependent code`, split by code kind and reason ("prototype" = `dependent prototype chain
changed`, "constness" = `dependent field type constness changed`), bailouts = `^\[bailout (`. `bailout` and `dep`
count every line of that shape, whatever it names.

| file | target compiles | target invalidations | target bailouts | bytes | lines | bailout | dep | masked sha256/8 |
|---|---|---|---|---|---|---|---|---|
| l9-p5-proto.txt | TURBOFAN_JS 1 | TURBOFAN_JS prototype 1 | 0 | 1030 | 7 | 0 | 1 | 2a9442a1 |
| l9-p5-nomut.txt | TURBOFAN_JS 1 | none | 0 | 850 | 6 | 0 | 0 | d8f7668e |
| l9-r1-holderconst.txt | TURBOFAN_JS 1 | TURBOFAN_JS constness 1 | 0 | 1190 | 8 | 0 | 1 | 0aae2737 |
| l9-k-maglev.txt | MAGLEV 1 | MAGLEV prototype 1 | 0 | 1007 | 7 | 0 | 1 | 5835782d |
| l9-dm2.txt | TURBOFAN_JS 2 | TURBOFAN_JS prototype 2 | 0 | 1607 | 11 | 0 | 2 | b3b3cd5f |
| l9-gc0.txt | MAGLEV 1, TURBOFAN_JS 1 | TURBOFAN_JS prototype 1, MAGLEV prototype 1 | 0 | 5397 | 55 | 1 | 3 | 082ebf01 |
| l9-gc1.txt | MAGLEV 1, TURBOFAN_JS 1 | TURBOFAN_JS prototype 1 | 0 | 1591 | 11 | 0 | 1 | 59cd53df |
| l9-g03h-before.txt | MAGLEV 1, TURBOFAN_JS 1 | MAGLEV prototype 1 | 0 | 5322 | 56 | 1 | 2 | 350cd779 |
| l9-g03h-after.txt | MAGLEV 1, TURBOFAN_JS 1 | none | 0 | 4938 | 54 | 1 | 0 | 6b1b1e57 |

The one bailout of l9-gc0, l9-g03h-before and l9-g03h-after is an eager one of the module's own top-level function, whose
loop is optimized too; its MAGLEV code is the extra `dep` line of l9-gc0 and l9-g03h-before. In l9-gc0.txt the two
lines of `target` are adjacent, name the same function and reason, and the TURBOFAN_JS one has the higher `opt id`: the
older MAGLEV code was already replaced when both were marked. This reading of l9-gc0 and l9-gc1 holds for these v26.8.2
captures only: on v24.22.3 the full collections of l9-gc1 leave no invalidation of `target` at all.

Stability: 3 further captures per driver, masked with the sed of "Stability" above: 4 of 4 equal for all nine.
Log: `.handoff/w1223/l9-g3/evidence/b1/capture.log`.
