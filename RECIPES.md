# RECIPES: @zakkster/lite-utils, from one question to a CI gate

`lite-utils` is a set of small command-line tools. Each one asks V8 one question about your JavaScript: how long is
this function, did V8 throw away its fast code,
does a call allocate memory, and so on. V8 is the JavaScript engine inside Node.js.
This document shows commands with their real output, from the smallest to the largest, and says how to read each one.

Most tools end with a verdict: one word that answers the question, for example `SAME` or `DIFF`. A tool that cannot
answer says so. It does not guess.

Install the kit in your project (shape only, not run here):

```sh
npm i -D @zakkster/lite-utils
```

The commands are then in `./node_modules/.bin/`. The package needs Node 22 or newer, and the bash tools need
bash 3.2 or newer.

## How to read any verdict

Eight of the tools are bash scripts that end in a line `VERDICT <word>`. The runner `suite-run` ends the same way.

| Exit code | Words | Meaning |
|-----------|-------|---------|
| 0 | SAME, WITHIN, REPORTED, ZERO, OK, CLEAN | the answer is "no difference", "inside the limit" or "here it is" |
| 1 | DIFF, OVER, NONZERO, DIRTY | something changed, or a limit or rule is broken |
| 2 | NO-VERDICT | the tool could not answer, or it refused an argument |

- `DIFF` does not mean "bad". It means something changed. The lines above the verdict say what.
- `SAME` means nothing that this tool looks at changed. It does not mean "equally fast".
- `NO-VERDICT` is not a pass. Never treat it as one.
- Each bash tool measures two or more times. If these runs do not give the same answer, it says `NO-VERDICT`.
- A "multiset" is a list where the order does not matter and duplicates count. `before=0 after=1  X` means: X was seen
  0 times on the before side and once on the after side.
- `alloc-per-op` is different. It writes `NO VERDICT` (with a space) and has no `VERDICT` line. With `--max` it prints
  `PASS` or `FAIL`, with `--tol` it prints `SAME` or `DIFF`, on a `gate --max ...` or `A/B --tol ...` line. A plain
  table has no verdict word: exit 0 means every lane was read.
- The eight bash tools remove `NODE_OPTIONS` and similar settings from the measured process. The first output line says
  so. `alloc-per-op` does not remove them: unset `NODE_OPTIONS` yourself before you run it.

**Where the outputs come from.** All outputs are from one run of each command on 2026-12-23 and 2026-12-24, with node
v26.8.2 (v22.23.5 and v24.22.3 where named), on macOS arm64, with lite-utils at commit 9d411a3 (1.6.0 plus later
changes: in 1.6.0 itself the `deopt-diff` lines have no `invalidation(s)` count). The numbers are examples, not
constants: another node version prints others. Some also move from run to run: the small numbers of `alloc-per-op`,
all timing, the `sparkplug=` entry of `code-size-diff`, and the count of unread log lines in m6. In the outputs, the
folder where we ran is written as `/work`. A line `[...]` marks lines that were cut.

## Contents

- [Which tool answers which question](#1-which-tool-answers-which-question)
- [The small project all recipes use](#2-the-small-project-all-recipes-use)
- [Tier 1: one question, one command](#3-tier-1-one-question-one-command)
- [Tier 2: one change on two git refs](#4-tier-2-one-change-on-two-git-refs)
- [Tier 3: CI gates](#5-tier-3-ci-gates)
- [Tier 4: measure a whole module](#6-tier-4-measure-a-whole-module)
- [Tier 5: timing two builds](#7-tier-5-timing-two-builds)
- [Reading tier-up](#8-reading-tier-up)
- [Common mistakes and the message you will see](#9-common-mistakes-and-the-message-you-will-see)

## 1. Which tool answers which question

A "gate" is a CI step that fails the build. "Report" means: run it, keep the output, read it yourself.

| Your question | Tool | Recipe | Can it gate CI? |
|---------------|------|--------|-----------------|
| How long is the bytecode of my function? | `bytecode-budget` | a1, b1, c1 | yes, with `--max` |
| Does importing my module change the process? | `import-audit` | a2, a3 | report (the kit advises no gate) |
| How many bytes does one call allocate? | `alloc-per-op` | a4, b5 | `--max` exists; see below |
| Did V8 throw away optimized code? | `deopt-diff` | a5, b2 | report |
| Did a property read start to see more object layouts? | `ic-diff` | a6 | report |
| Did my objects change their layout? | `shape-diff` | a7 | report |
| Does V8 still copy my small function into its caller? | `inlining-budget-diff` | a8 | report |
| Did the size of the machine code change? | `code-size-diff` | a9, t1 | report |
| Did the number of young garbage collections change? | `allocation-diff` | a10 | report |
| What moved across all my before / after pairs? | `suite-run` | a11, b4 | report |

About `alloc-per-op`: its verdict on your own code depends on timing inside V8 (when code is optimized and when
garbage is collected). Use `--max` as a gate only on a quiet machine. In shared CI, treat it as a report.

## 2. The small project all recipes use

Some words first.

- **Bytecode**: the compact instructions V8 makes from your source. Its length in bytes is what V8's size limits
  look at.
- **Tiers**: V8 starts a function in an interpreter (Ignition). Then it may compile it with Sparkplug (fast and
  plain). A function that is used a lot gets Maglev and then TurboFan. These two are the optimizing compilers, and
  TurboFan is the strongest. "Optimized" means compiled by Maglev or TurboFan.
- **Driver**: a small program that calls your functions often enough, so that V8 does its work on them.

The module is a ring that keeps the last numbers you gave it.

Save this as `src/ring.mjs`:

```js
// A ring that keeps the last `size` numbers.
export function makeRing(size) {
  return { buf: new Float64Array(size), size, pos: 0, count: 0 };
}
export function addSample(ring, x) {
  ring.buf[ring.pos] = x;
  ring.pos = ring.pos + 1 === ring.size ? 0 : ring.pos + 1;
  if (ring.count < ring.size) ring.count++;
}
export function meanOf(ring) {
  if (ring.count === 0) return 0;
  let sum = 0;
  for (let i = 0; i < ring.count; i++) sum += ring.buf[i];
  return sum / ring.count;
}
export function maxOf(ring) {
  let max = -Infinity;
  for (let i = 0; i < ring.count; i++) if (ring.buf[i] > max) max = ring.buf[i];
  return max;
}
export function clearRing(ring) {
  ring.pos = 0;
  ring.count = 0;
}
```

The driver.

Save this as `bench/ring.mjs`:

```js
// Calls every function of src/ring.mjs often enough for V8 to optimize it.
import { makeRing, addSample, meanOf, maxOf, clearRing } from '../src/ring.mjs';

let sink = 0;
for (let round = 0; round < 20000; round++) {
  const ring = makeRing(16);
  for (let i = 0; i < 20; i++) addSample(ring, i + 0.5);
  sink += meanOf(ring) + maxOf(ring);
  clearRing(ring);
  sink += meanOf(ring);
}
if (sink === -1) console.log(sink); // uses the result; never prints
```

## 3. Tier 1: one question, one command

Run all commands from the project root.

### a1. How long is the bytecode of these functions?

<!-- run: a1 -->
```bash
./node_modules/.bin/bytecode-budget --fn addSample,meanOf bench/ring.mjs
```

<!-- out: a1 -->
```text
[...]
limits  TurboFan small<=30 (<=75 if a HeapNumber may cross) single<=460 | Maglev eager (greedy small)<30 small<=27 single<100
[...]
  addSample: 1 match(es): 78
    78 bytes: over TurboFan small (<=30), TurboFan small where a HeapNumber may cross the call (<=75), Maglev eager (greedy small) (<30), Maglev small (<=27)
  addSample: REPORTED -- 1 match(es), not gated
  meanOf: 1 match(es): 62
    62 bytes: over TurboFan small (<=30), Maglev eager (greedy small) (<30), Maglev small (<=27)
  meanOf: REPORTED -- 1 match(es), not gated

VERDICT REPORTED
```

How to read it:

- `--fn` names the functions. `addSample` is 78 bytes and `meanOf` is 62.
- Inlining means that V8 copies a small function into its caller, so there is no call.
- The list after "over" names the V8 size limits that the function passes. "over TurboFan small (<=30)" means it is
  too long for the group that TurboFan inlines most freely. This is information, not an error.
- `meanOf` (62) is not over the `<=75` limit, so that name is missing from its list. (`HeapNumber` is explained in b1.)
- `REPORTED` means you did not ask for a gate. Exit 0.

### a2. Does importing my module change the process?

<!-- run: a2 -->
```bash
./node_modules/.bin/import-audit src/ring.mjs
```

<!-- out: a2 -->
```text
[...]
  baseline snapshot: globals=143 protos=1034 statics=803 resources=0 (REPORTED)
  young GCs during import per run: 0,0 (REPORTED only, not gated)
  CLEAN -- no G / H / E / L / M / P record (every run equal to run 1)

VERDICT CLEAN
```

How to read it:

- `CLEAN`, exit 0: the import left nothing behind that this tool watches.
- The "young GCs" line is only information. A young GC is a short cleanup of new objects (more in a10).

### a3. The same question for a module that does leave things behind

Save this as `src/dirty.mjs`:

```js
globalThis.ringDebug = true;
setInterval(() => {}, 1000);
export const version = 1;
```

<!-- run: a3 -->
```bash
./node_modules/.bin/import-audit src/dirty.mjs
```

<!-- out: a3 -->
```text
[...]
  baseline snapshot: globals=143 protos=1034 statics=803 resources=0 (REPORTED)
  young GCs during import per run: 0,0 (REPORTED only, not gated)
  DIRTY -- the import leaves behind (every run equal to run 1):
  G added ringDebug x1
  H Timeout x1

VERDICT DIRTY
```

How to read it:

- `DIRTY`, exit 1.
- `G` means a new global (`ringDebug`). `H` means a handle that can keep the process alive (a `Timeout`).
- Fix: do not do these things at import time. Do them in a function that the user calls.

### a4. How many bytes does one call allocate?

A "lane" is one small function that the tool calls again and again with a counter.

Save this as `bench/ring-alloc.mjs`:

```js
import { makeRing, addSample, meanOf, maxOf, clearRing } from '../src/ring.mjs';

const ring = makeRing(16);
const out = new Float64Array(2);
const keep = [null, null];
export const lanes = {
  addSample: (i) => { addSample(ring, i + 0.5); },
  meanOf: (i) => { out[i & 1] = meanOf(ring); },
  maxOf: (i) => { out[i & 1] = maxOf(ring); },
  clearRing: () => { clearRing(ring); },
  snapshot: (i) => { keep[i & 1] = { mean: i, max: i }; },
};
```

<!-- run: a4 -->
```bash
./node_modules/.bin/alloc-per-op bench/ring-alloc.mjs
```

<!-- out: a4 -->
```text
[...]
  lane                            peak        mean  voids  retries   windows 0..4 (B/op; VOID = null)
  addSample                     0.0000      0.0000      0        0   0.0000 0.0000 0.0000 0.0000 0.0000
  meanOf                        0.0000      0.0000      0        0   0.0051 0.0000 0.0000 0.0000 0.0000
  maxOf                         0.0000      0.0000      0        0   0.0051 0.0000 0.0000 0.0000 0.0000
  clearRing                     0.0000      0.0000      0        0   0.0000 0.0000 0.0000 0.0000 0.0000
  snapshot                     40.0024     40.0024      0        1   40.0058 40.0024 40.0024 40.0024 40.0024
```

How to read it:

- `snapshot` makes one object with 2 fields on each call. That is 40 bytes per call here. The other lanes print a
  peak of 0.0000: no allocation per call.
- A "window" is one block of calls. `peak` is the largest window after the first one. Window 0 may hold a small start
  cost (0.0051), so it is not part of the peak.
- **Important:** a lane must store what it makes (`keep[i & 1] = ...`). If it does not, V8 may remove the allocation
  and the lane reads 0.
- `meanOf` returns a number with a fraction. Its lane writes it into a `Float64Array`, because storing it in a
  variable outside the lane can allocate by itself: V8 may store such a number as an object.
- A table has no verdict word. Exit 0 means every lane was read.

### a5. Did my change cause a deopt?

A **deopt** happens when optimized code meets a value it was not made for. V8 throws that code away and goes back to a
slower tier.

Save this as `bench/one/deopt-before.mjs`:

```js
function total(a, b) { return a + b; }
function run(n) {
  let s = 0;
  for (let i = 0; i < n; i++) s = total(s & 1023, i & 1023);
  return s;
}
run(200000);
```

Save this as `bench/one/deopt-after.mjs`:

```js
function total(a, b) { return a + b; }
function run(n) {
  let s = 0;
  for (let i = 0; i < n; i++) s = total(s & 1023, i & 1023);
  return s;
}
run(200000);
total("7", 1); // a string arrives after V8 optimized total for small integers
```

<!-- run: a5 -->
```bash
./node_modules/.bin/deopt-diff --fn total bench/one/deopt-before.mjs bench/one/deopt-after.mjs
```

<!-- out: a5 -->
```text
[...]
  total: before 1 optimized compile(s) [total@MAGLEV x1], 0 deopt(s), 0 invalidation(s)
  total: after  1 optimized compile(s) [total@MAGLEV x1], 1 deopt(s), 0 invalidation(s)
  total: DIFF -- deopt multiset differs (before 0 deopt(s), 0 invalidation(s) | after 1 deopt(s), 0 invalidation(s))
    before=0 after=1  [total@MAGLEV] deopt-eager (not a Smi)
tier    REPORTED: run 1 of each side, never part of the verdict
tier    total  before  compiles MAGLEV 1, MAGLEV-OSR 0, TURBOFAN_JS 0, TURBOFAN_JS-OSR 0
tier    total  before  cycles 0: MAGLEV
tier    total  before  ops until TURBOFAN_JS: no @@LITE-MARK op lines
tier    total  after  compiles MAGLEV 1, MAGLEV-OSR 0, TURBOFAN_JS 0, TURBOFAN_JS-OSR 0
tier    total  after  cycles 0: MAGLEV > deopt
tier    total  after  deopt 1/1: MAGLEV deopt-eager (not a Smi), bytecode offset 2, at deopt-after.mjs:1:33
tier    total  after  ops until TURBOFAN_JS: no @@LITE-MARK op lines

VERDICT DIFF
```

How to read it:

- `before=0 after=1 [total@MAGLEV] deopt-eager (not a Smi)`: "Smi" is V8's word for a small integer. Maglev optimized
  `total` for small integers, then a string came.
- The `tier` lines are only information. They never change the verdict.
- `invalidation(s)` counts optimized code that V8 threw away because something it relied on was changed, for example a
  prototype. Here it is 0.
- `bytecode offset 2, at deopt-after.mjs:1:33` gives the file, line and column of the `a + b`.
- "no @@LITE-MARK op lines" only means that the driver prints no progress marks. Ignore it.
- `DIFF`, exit 1. Fix the call that passes the other type.

### a6. Does a property read now see more kinds of objects?

A **shape** (V8 says "map" or "hidden class") is the list of properties of an object, in order. Objects made the same
way share one shape. An **inline cache** (IC) is the note V8 keeps at one place in the code, such as `o.x`, about which
shapes it has seen there. State `1` means one shape (monomorphic), `P` means a few (polymorphic), and `N` means too
many (megamorphic): V8 stops keeping a list for that place.

Save this as `bench/one/ic-before.mjs`:

```js
function getX(o) { return o.x; }
const points = [{ x: 1 }, { x: 2 }];
let s = 0;
for (let i = 0; i < 2000; i++) s += getX(points[i % points.length]);
if (s === -1) console.log(s);
```

Save this as `bench/one/ic-after.mjs`:

```js
function getX(o) { return o.x; }
const points = [
  { x: 1 }, { a: 0, x: 1 }, { a: 0, b: 0, x: 1 },
  { a: 0, b: 0, c: 0, x: 1 }, { a: 0, b: 0, c: 0, d: 0, x: 1 },
];
let s = 0;
for (let i = 0; i < 2000; i++) s += getX(points[i % points.length]);
if (s === -1) console.log(s);
```

<!-- run: a6 -->
```bash
./node_modules/.bin/ic-diff --fn getX bench/one/ic-before.mjs bench/one/ic-after.mjs
```

<!-- out: a6 -->
```text
[...]
  getX: DIFF -- IC multiset differs (before 1 | after 1 site(s))
  before=1 after=0  getX	LoadIC	x	1
  before=0 after=1  getX	LoadIC	x	N

VERDICT DIFF
```

How to read it:

- Each row shows the function, the kind of place (`LoadIC` = a property read), the property name and the state.
- `LoadIC x 1` became `LoadIC x N`: the read `o.x` saw one shape before and five shapes after.
- `DIFF`, exit 1. Give the objects at this place the same properties in the same order.
- This tool works on node 26. On 22 and 24 it ends `NO-VERDICT` (see mistake m6).

### a7. Did my objects change their layout?

Save this as `bench/one/shape-before.mjs`:

```js
function makePoint(i) {
  const o = { x: i, y: 2 };
  o.x = 0;
  return o.y;
}
let s = 0;
for (let i = 0; i < 20000; i++) s += makePoint(i);
if (s === -1) console.log(s);
```

Save this as `bench/one/shape-after.mjs`:

```js
function makePoint(i) {
  const o = { x: i, y: 2 };
  delete o.x;
  return o.y;
}
let s = 0;
for (let i = 0; i < 20000; i++) s += makePoint(i);
if (s === -1) console.log(s);
```

<!-- run: a7 -->
```bash
./node_modules/.bin/shape-diff --fn makePoint bench/one/shape-before.mjs bench/one/shape-after.mjs
```

<!-- out: a7 -->
```text
[...]
  makePoint: DIFF -- shape-instability multiset differs (before 1 | after 1 site(s))
  before=1 after=0  makePoint  GEN  x:s{Any;const}->s{Any;mutable}
  before=0 after=1  makePoint  MAP_NORMALIZE  DeletingProperty
    REPORTED normal-transitions: before=2 after=2  boilerplate-noop-inits: before=1 after=1

NOTE: a single cold call to Array.prototype.push(1.5) emits 0 trace lines on Node 22/24/26/27 (200 calls emit unattributed push+0); see README, Known limits.

VERDICT DIFF
```

How to read it:

- `MAP_NORMALIZE DeletingProperty`: `delete o.x` made the object lose its shared shape. It became a slow
  "dictionary" object.
- The `GEN x:...{const}->...{mutable}` line is from the before file. It writes `x` a second time, so V8 no longer
  treats the field as constant. That is harmless, but it is a difference, so the tool lists it.
- The `NOTE` line is always printed.
- `DIFF`, exit 1. Avoid `delete` on objects that hot code uses.

### a8. Does TurboFan still inline my small function?

Save this as `bench/one/inline-before.mjs`:

```js
const add1 = (x) => (x + 1) | 0;
const steps = [add1];
function apply(fn, x) { return fn(x); }
let s = 0;
for (let i = 0; i < 300000; i++) s = (s + apply(steps[i % steps.length], i)) | 0;
if (s === -1) console.log(s);
```

Save this as `bench/one/inline-after.mjs`:

```js
const add1 = (x) => (x + 1) | 0;
const add2 = (x) => (x + 2) | 0;
const add3 = (x) => (x + 3) | 0;
const add4 = (x) => (x + 4) | 0;
const add5 = (x) => (x + 5) | 0;
const steps = [add1, add2, add3, add4, add5];
function apply(fn, x) { return fn(x); }
let s = 0;
for (let i = 0; i < 300000; i++) s = (s + apply(steps[i % steps.length], i)) | 0;
if (s === -1) console.log(s);
```

<!-- run: a8 -->
```bash
./node_modules/.bin/inlining-budget-diff --tiers turbo --fn apply bench/one/inline-before.mjs bench/one/inline-after.mjs
```

<!-- out: a8 -->
```text
[...]
=== turbo
  guard ok: apply
  all decision lines: DIFF -- 1 line(s) differ  (lines before/after run 1: 1/0)
  before=1 after=0  [apply@TF] Inlining 0x {0x <SharedFunctionInfo add1>} into 0x {0x <SharedFunctionInfo apply>}
  --- budget, run 1 (REPORTED, not gated)
  apply: units that compile apply or decide about it   (inl N [small], used = bytes charged, rej = rejected)
    apply@TF                 before: inl 1 [1]  used 0/920 (last printed -)  rej 0  model -
                             after:  inl 0 [0]  used 0/920 (last printed -)  rej 0  model -

=== bytecode length (REPORTED: --print-bytecode, exact name; several values = several functions with that name)
  apply: 5 -> 5 bytes (+0)

VERDICT DIFF
```

How to read it:

- Before, one step function exists and it is inlined (`Inlining ... add1 into ... apply`). After, five different
  functions arrive at the same call place, and none is inlined.
- The bytecode length of `apply` is the same (5 -> 5). The source of `apply` did not change. Its caller did.
- `--tiers turbo`, because the Maglev part gives an answer only on some node versions (see mistake m15).
- `DIFF`, exit 1.

### a9. Did the machine code size change?

Save this as `bench/one/size-before.mjs`:

```js
function clamp(x) { return x > 255 ? 255 : x; }
let s = 0;
for (let i = 0; i < 300000; i++) s = (s + clamp(i & 511)) | 0;
if (s === -1) console.log(s);
```

Save this as `bench/one/size-after.mjs`:

```js
function clamp(x) { return x > 255 ? 255 : x < 0 ? 0 : x; }
let s = 0;
for (let i = 0; i < 300000; i++) s = (s + clamp(i & 511)) | 0;
if (s === -1) console.log(s);
```

<!-- run: a9 -->
```bash
./node_modules/.bin/code-size-diff --fn clamp bench/one/size-before.mjs bench/one/size-after.mjs
```

<!-- out: a9 -->
```text
[...]
  clamp: DIFF -- code-size multiset differs in [turbo,maglev]
  before=1 after=0  clamp  maglev  272B
  before=0 after=1  clamp  maglev  288B
  before=1 after=0  clamp  turbo  208B
  before=0 after=1  clamp  turbo  216B
    note: ignition,sparkplug differs (not selected; verdict unchanged)
    REPORTED script: <driver>
    REPORTED before: ignition=19B  sparkplug=104B  maglev=272B(ctx)  turbo=208B(ctx)
    REPORTED after:  ignition=29B  sparkplug=152B  maglev=288B(ctx)  turbo=216B(ctx)

VERDICT DIFF
```

How to read it:

- `clamp` got one more test (`x < 0`). Maglev code went from 272 to 288 bytes, TurboFan code from 208 to 216.
- More machine code is not automatically slower.
- `(ctx)` marks a "context-specialized" code object: V8 made it for one single function object and the outer variables
  that this object can see.
- The `sparkplug=` entries, and `sparkplug` in the `note:` line, can be missing in your run. That tier is not selected
  here, so the verdict does not change.
- `DIFF`, exit 1.

### a10. Did the number of young garbage collections change?

A **young-generation GC** (also "Scavenge") is the short, frequent cleanup of new objects. If your code makes no new
objects, it causes no such GC.

The driver prints a start mark and an end mark. The tool counts young GCs between them.

Save this as `bench/one/gc-before.mjs`:

```js
import fs from 'node:fs';
const box = { lo: 0, hi: 0 };
const keep = new Array(1024);
function range(i) { box.lo = i; box.hi = i + 1; return box; }
for (let i = 0; i < 20000; i++) keep[i & 1023] = range(i); // warm-up
fs.writeSync(1, '@@LITE-MARK start\n');
for (let i = 0; i < 300000; i++) keep[i & 1023] = range(i);
fs.writeSync(1, '@@LITE-MARK end\n');
```

Save this as `bench/one/gc-after.mjs`:

```js
import fs from 'node:fs';
const keep = new Array(1024);
function range(i) { return { lo: i, hi: i + 1 }; }
for (let i = 0; i < 20000; i++) keep[i & 1023] = range(i); // warm-up
fs.writeSync(1, '@@LITE-MARK start\n');
for (let i = 0; i < 300000; i++) keep[i & 1023] = range(i);
fs.writeSync(1, '@@LITE-MARK end\n');
```

<!-- run: a10 -->
```bash
./node_modules/.bin/allocation-diff bench/one/gc-before.mjs bench/one/gc-after.mjs
```

<!-- out: a10 -->
```text
[...]
  before: run 1 young 0, old 0 in the window; 8 GC line(s) before the fence, 8 after end; young per run 0,0,0,0,0
  after: run 1 young 12 [Scavenge x12], old 0 in the window; 21 GC line(s) before the fence, 8 after end; young per run 12,12,12,12,12
  DIFF -- young-GC multiset in the window differs (before 0 | after 12)
    before=0 after=12  Scavenge

VERDICT DIFF
```

How to read it:

- 0 -> 12 Scavenges: the after version makes a new object on each call.
- The marks are plain text lines written with `fs.writeSync`. Do not use `console.log` in such a driver.
- 0 does not mean "no allocation". A young GC runs only when the space for new objects (1 MB here) is full, so a window
  that makes less than 1 MB can read 0. For bytes per call use `alloc-per-op` (a4).
- The counts depend on the loop count. Compare the two sides; do not read them as absolute numbers.
- `DIFF`, exit 1.

### a11. Run all my before / after pairs at once

`suite-run` reads each folder `bench/lite/<name>/`, with `before.mjs`, `after.mjs` and `lite.conf`. The `lite.conf`
file lists the tools and the function names.

The pair is the same as in a5, so copy those two files (shape only, not run here):

```sh
mkdir -p bench/lite/total
cp bench/one/deopt-before.mjs bench/lite/total/before.mjs
cp bench/one/deopt-after.mjs  bench/lite/total/after.mjs
```

Save this as `bench/lite/total/lite.conf`:

```text
tools=bytecode-budget,deopt-diff
fn=total
```

<!-- run: a11 -->
```bash
./node_modules/.bin/suite-run .
```

<!-- out: a11 -->
```text
total bytecode-budget: VERDICT SAME (exit 0), new baseline
total deopt-diff: VERDICT DIFF (exit 1), new baseline
suite-run: 2 run(s) over 1 pair(s): 1 SAME, 1 DIFF, 0 NO-VERDICT
VERDICT DIFF
```

How to read it:

- "new baseline" means this is the first run: nothing was stored to compare with. The tool keeps the reports under
  `bench/lite-baseline/`.
- The last word is the worst of all runs. Here one is `SAME` and one is `DIFF`, so the result is `DIFF`, exit 1.

## 4. Tier 2: one change on two git refs

These recipes use real history from the package LiteLogLogN. In your project, use your own repository, module and refs.

The driver does not import the real path. It imports `./LogLogN.js`. For each git ref, the tool puts that version of
the module beside a copy of the driver and runs it. `--module` is the path of the module inside the repository. Your
source files are not touched. This module has no imports of its own.

`--out` names a folder for the report and the raw files. A single tool needs it with `--before-ref` / `--after-ref` and
with `--before` / `--after`. It must be new or empty, so give another name (or empty the folder) before you run the same
command again (see mistake m12).

Save this as `bench/lite/roaring/driver.mjs`:

```js
// The tool puts one version of LogLogN.js beside a copy of this file, then runs it.
import { RoaringSet } from './LogLogN.js';

const set = new RoaringSet(1 << 20);
for (let i = 0; i < 1000; i++) set.add(i * 977 % 1048576);
let hits = 0;
for (let i = 0; i < 400000; i++) if (set.has(i & 0xfffff)) hits++;
if (hits === -1) console.log(hits); // uses the result; never prints
```

Commit 4954cc0 made the helper `_lb16` longer. `4954cc0~1` is its parent.

### b1. Did a function get longer between two commits?

<!-- run: b1 -->
```bash
./node_modules/.bin/bytecode-budget --diff --fn _lb16,has --out artifacts/budget --driver bench/lite/roaring/driver.mjs --before-ref 4954cc0~1 --after-ref 4954cc0 --module LogLogN.js
```

<!-- out: b1 -->
```text
[...]
before  4954cc0~1 @ 9d169bcd97d3  LogLogN.js  sha256/8 baa2818d
after   4954cc0 @ 4954cc0714bf  LogLogN.js  sha256/8 013f97a9
[...]
  _lb16: before 1 match(es): 61
  _lb16: after  1 match(es): 91
    61 bytes: over TurboFan small (<=30), Maglev eager (greedy small) (<30), Maglev small (<=27)
    91 bytes: over TurboFan small (<=30), TurboFan small where a HeapNumber may cross the call (<=75), Maglev eager (greedy small) (<30), Maglev small (<=27)
  _lb16: DIFF -- length multiset differs (before 61 | after 91)
    before=1 after=0  61
    before=0 after=1  91
  has: before 1 match(es): 452
  has: after  1 match(es): 452
    452 bytes: over TurboFan small (<=30), TurboFan small where a HeapNumber may cross the call (<=75), Maglev eager (greedy small) (<30), Maglev small (<=27), Maglev single-inline (<100)
  has: SAME -- identical length multiset (452 | 452)

VERDICT DIFF
```

How to read it:

- `_lb16` went from 61 to 91 bytes. One new limit name appears: "over TurboFan small where a HeapNumber may cross the
  call (<=75)". A `HeapNumber` is a number that V8 stores as an object, because it is not a small integer.
- `has` is 452 on both sides: `SAME`.
- One `DIFF` is enough to make the final verdict `DIFF`. Exit 1.

### b2. Did the change add a deopt?

<!-- run: b2 -->
```bash
./node_modules/.bin/deopt-diff --fn _lb16,has --out artifacts/deopt --driver bench/lite/roaring/driver.mjs --before-ref 4954cc0~1 --after-ref 4954cc0 --module LogLogN.js
```

<!-- out: b2 -->
```text
[...]
  _lb16: before 1 optimized compile(s) [_lb16@MAGLEV x1], 0 deopt(s), 0 invalidation(s)
  _lb16: after  1 optimized compile(s) [_lb16@MAGLEV x1], 0 deopt(s), 0 invalidation(s)
  _lb16: SAME -- identical deopt multiset (before 0 deopt(s), 0 invalidation(s) | after 0 deopt(s), 0 invalidation(s))
  has: before 2 optimized compile(s) [has@MAGLEV x1, has@TURBOFAN_JS x1], 0 deopt(s), 0 invalidation(s)
  has: after  2 optimized compile(s) [has@MAGLEV x1, has@TURBOFAN_JS x1], 0 deopt(s), 0 invalidation(s)
  has: SAME -- identical deopt multiset (before 0 deopt(s), 0 invalidation(s) | after 0 deopt(s), 0 invalidation(s))
[...]
tier    has  before  cycles 0: MAGLEV > TURBOFAN_JS
[...]
tier    has  after  cycles 0: MAGLEV > TURBOFAN_JS
[...]
VERDICT SAME
```

How to read it:

- Both versions were optimized and neither was deoptimized.
- `SAME`, exit 0. So the function is longer, but there is no new deopt.

### b3. Compare your working file with a commit

One side is a frozen copy, the other is the live file. This lets you compare uncommitted work with a commit.

<!-- run: b3 -->
```bash
mkdir -p frozen
git show 4954cc0:LogLogN.js > frozen/LogLogN.js
./node_modules/.bin/bytecode-budget --diff --fn _lb16,has --out artifacts/budget-live --driver bench/lite/roaring/driver.mjs --before frozen/LogLogN.js --after LogLogN.js
```

<!-- out: b3 -->
```text
[...]
  _lb16: before 1 match(es): 91
  _lb16: after  1 match(es): 91
    91 bytes: over TurboFan small (<=30), TurboFan small where a HeapNumber may cross the call (<=75), Maglev eager (greedy small) (<30), Maglev small (<=27)
  _lb16: SAME -- identical length multiset (91 | 91)
  has: before 1 match(es): 452
  has: after  1 match(es): 445
    452 bytes: over TurboFan small (<=30), TurboFan small where a HeapNumber may cross the call (<=75), Maglev eager (greedy small) (<30), Maglev small (<=27), Maglev single-inline (<100)
    445 bytes: over TurboFan small (<=30), TurboFan small where a HeapNumber may cross the call (<=75), Maglev eager (greedy small) (<30), Maglev small (<=27), Maglev single-inline (<100)
  has: DIFF -- length multiset differs (before 452 | after 445)
    before=0 after=1  445
    before=1 after=0  452

VERDICT DIFF
```

How to read it:

- `git show REF:file > frozen/file` makes the frozen copy.
- The `frozen` folder must not be tracked by git (see mistake m17).
- `_lb16` is the same. `has` went from 452 to 445, because a later commit changed it. `DIFF`, exit 1.

### b4. Ask several tools at once on two refs

A staged pair has one `driver.mjs` (saved above) and a `lite.conf` with a `module=` line.

Save this as `bench/lite/roaring/lite.conf`:

```text
module=LogLogN.js
tools=bytecode-budget,deopt-diff,code-size-diff
fn=_lb16
```

<!-- run: b4 -->
```bash
./node_modules/.bin/suite-run --before-ref 4954cc0~1 --after-ref 4954cc0 .
```

<!-- out: b4 -->
```text
[...]
roaring bytecode-budget: VERDICT DIFF (exit 1), new baseline
roaring deopt-diff: VERDICT SAME (exit 0), new baseline
roaring code-size-diff: VERDICT DIFF (exit 1), new baseline
suite-run: 3 run(s) over 1 pair(s): 1 SAME, 2 DIFF, 0 NO-VERDICT
VERDICT DIFF
```

How to read it:

- Three tools, one line each. `bytecode-budget` and `code-size-diff` say `DIFF`, `deopt-diff` says `SAME`.
- The final verdict is the worst: `DIFF`, exit 1.

### b5. Does the change allocate more per call?

`alloc-per-op` has no ref mode, so make two folders, one per version.

Save this as `bench/roaring-alloc.mjs`:

```js
import { RoaringSet } from './LogLogN.js';

const set = new RoaringSet(1 << 20);
for (let i = 0; i < 1000; i++) set.add(i * 977 % 1048576);
const out = new Int32Array(2);
export const lanes = {
  has: (i) => { out[i & 1] = set.has(i) ? 1 : 0; },
};
```

<!-- run: b5 -->
```bash
mkdir -p ab/before ab/after
git show 4954cc0~1:LogLogN.js > ab/before/LogLogN.js
git show 4954cc0:LogLogN.js > ab/after/LogLogN.js
cp bench/roaring-alloc.mjs ab/before/
cp bench/roaring-alloc.mjs ab/after/
./node_modules/.bin/alloc-per-op --tol 1 ab/before/roaring-alloc.mjs ab/after/roaring-alloc.mjs
```

<!-- out: b5 -->
```text
[...]
/work/loglogn/ab/before/roaring-alloc.mjs
  lane                            peak        mean  voids  retries   windows 0..4 (B/op; VOID = null)
  has                           0.0000      0.0000      0        0   0.1880 0.0000 0.0000 0.0000 0.0000

/work/loglogn/ab/after/roaring-alloc.mjs
  lane                            peak        mean  voids  retries   windows 0..4 (B/op; VOID = null)
  has                           0.0936      0.0234      0        0   0.0085 0.0936 0.0000 0.0000 0.0000

A/B --tol 1 (peak B/op): SAME
  lane                               A           B       delta           E
  has                           0.0000      0.0936      0.0936      0.5276  SAME
```

How to read it:

- `--tol 1` means: a difference of up to 1 byte per call counts as `SAME`.
- `delta` is B minus A. `E` is the tool's own uncertainty. The result is `SAME` when the size of delta plus `E`
  fits inside the tolerance, `DIFF` when the size of delta minus `E` is above it, and `NO VERDICT` in between.
- B reads 0.0936. That is far below one object per call, so it is noise, not an allocation in every call.
- `SAME`, exit 0. There is no `VERDICT` line: read the line that starts with `A/B --tol 1`.

Read the four answers together. The function grew, nothing deoptimized, and there are no new bytes per call. None of
these says "faster" or "slower". For that, see tier 5.

## 5. Tier 3: CI gates

The script below gates one thing and reports two others.

Save this as `bench/gate.sh`:

```bash
#!/usr/bin/env bash
# bench/gate.sh -- exit 0 = every gate passed and every report has a verdict line; 1 = anything else.
set -u
B=./node_modules/.bin
MAXIMA_NODE=${MAXIMA_NODE:-v26.8.2}   # the node version the maxima were read on
MAXIMA=${MAXIMA:-addSample=78,meanOf=62,maxOf=60,clearRing=12}
mkdir -p artifacts
bad=0

# gate NAME PASS_LINE COMMAND... : green only for exit 0 AND the pass line in the output
gate() {
  name=$1 pass=$2; shift 2
  rc=0
  "$@" > "artifacts/$name.txt" 2>&1 || rc=$?
  if [ "$rc" = 0 ] && grep -qx "$pass" "artifacts/$name.txt"; then echo "gate    $name: ok"
  elif [ "$rc" = 1 ]; then echo "gate    $name: FAILED (exit 1)"; bad=1
  else echo "gate    $name: NO ANSWER (exit $rc), so not a pass"; bad=1
  fi
}

# report NAME VERDICT_PATTERN COMMAND... : any answer is fine, no answer line at all is not
report() {
  name=$1 pattern=$2; shift 2
  rc=0
  "$@" > "artifacts/$name.txt" 2>&1 || rc=$?
  line=$(grep "$pattern" "artifacts/$name.txt" | tail -n 1)
  if [ -n "$line" ]; then echo "report  $name: $line (exit $rc)"
  else echo "report  $name: no verdict line (exit $rc)"; bad=1
  fi
}

gate bytecode 'VERDICT WITHIN' \
  "$B/bytecode-budget" --max "$MAXIMA" --node-version "$MAXIMA_NODE" bench/ring.mjs
report alloc '^gate --max' \
  "$B/alloc-per-op" --max 1 --lane addSample --lane meanOf --lane maxOf --lane clearRing bench/ring-alloc.mjs
report import '^VERDICT ' \
  "$B/import-audit" src/ring.mjs
exit "$bad"
```

- `gate` is green only when the exit code is 0 **and** the pass line is in the output. So it uses two checks. A script
  can end with exit 0 and print nothing, and that must not pass.
- `report` accepts every answer, `NO-VERDICT` too, because a report does not gate: read it. A missing answer
  line is red.
- Only `bytecode-budget` gates, because its number does not depend on timing.
- Take the maxima from recipe a1 or from the inventory (tier 4), on exactly the node version you name.

### c1. The gate passes

<!-- run: c1 -->
```bash
bash bench/gate.sh; echo "gate exit $?"
```

<!-- out: c1 -->
```text
gate    bytecode: ok
report  alloc: gate --max 1 (peak B/op): PASS (exit 0)
report  import: VERDICT CLEAN (exit 0)
gate exit 0
```

How to read it: all good, gate exit 0.

### c2. See the gate fail

`addSample` is 78 bytes. Lower its maximum to 70.

<!-- run: c2 -->
```bash
MAXIMA=addSample=70 bash bench/gate.sh; echo "gate exit $?"
```

<!-- out: c2 -->
```text
gate    bytecode: FAILED (exit 1)
report  alloc: gate --max 1 (peak B/op): PASS (exit 0)
report  import: VERDICT CLEAN (exit 0)
gate exit 1
```

How to read it:

- `FAILED`, gate exit 1.
- Do this once for every new gate. A gate that never failed is not proven.
- `MAXIMA=addSample=70` replaces the whole list, so only `addSample` is checked in this run.

### c3. Maxima recorded for another node version

<!-- run: c3 -->
```bash
MAXIMA_NODE=v26.8.1 bash bench/gate.sh; echo "gate exit $?"; tail -n 4 artifacts/bytecode.txt
```

<!-- out: c3 -->
```text
gate    bytecode: NO ANSWER (exit 2), so not a pass
report  alloc: gate --max 1 (peak B/op): PASS (exit 0)
report  import: VERDICT CLEAN (exit 0)
gate exit 1
  meanOf: NO-VERDICT -- node version mismatch: /opt/homebrew/bin/node --version is v26.8.2, the maxima are for v26.8.1
  maxOf: NO-VERDICT -- node version mismatch: /opt/homebrew/bin/node --version is v26.8.2, the maxima are for v26.8.1
  clearRing: NO-VERDICT -- node version mismatch: /opt/homebrew/bin/node --version is v26.8.2, the maxima are for v26.8.1
VERDICT NO-VERDICT
```

How to read it:

- `NO ANSWER`, gate exit 1. The `tail` shows why: the maxima are for another node version.
- When you update node, record the maxima again and look at the change. Then change `MAXIMA_NODE` and `MAXIMA` in
  one commit.

## 6. Tier 4: measure a whole module

Before you decide what to gate, take an inventory: ask the tools about every function, on every node you support. The
driver must reach every function. `bench/ring.mjs` does. After the run, check that each function has a row.

Save this as `bench/inventory.sh`:

```bash
#!/usr/bin/env bash
# bench/inventory.sh NODE_BINARY... -- the same questions on every node; reports only, gates nothing.
set -u
B=./node_modules/.bin
FNS=makeRing,addSample,meanOf,maxOf,clearRing
for node in "$@"; do
  v=$("$node" --version) || { echo "== $node: cannot run it"; continue; }
  dir=artifacts/inventory/$v
  mkdir -p "$dir"
  echo "== $v"
  "$B/bytecode-budget" --node "$node" --fn "$FNS" bench/ring.mjs > "$dir/bytecode.txt" 2>&1
  echo "bytecode   exit $?"
  "$B/code-size-diff" --node "$node" --report --fn "$FNS" bench/ring.mjs > "$dir/code-size.txt" 2>&1
  echo "code size  exit $?"
  "$node" --expose-gc node_modules/@zakkster/lite-utils/alloc-per-op.mjs bench/ring-alloc.mjs > "$dir/alloc.txt" 2>&1
  echo "alloc      exit $?"
  "$B/import-audit" --node "$node" src/ring.mjs > "$dir/import.txt" 2>&1
  echo "import     exit $?"
done
```

`$NODE22`, `$NODE24` and `$NODE26` are shell variables. Set each to the full path of a node binary of that major
version (shape only, not run here):

```sh
NODE22=/path/to/node22/bin/node
NODE24=/path/to/node24/bin/node
NODE26=/path/to/node26/bin/node
```

### d1. Run the inventory

<!-- run: d1 -->
```bash
bash bench/inventory.sh "$NODE22" "$NODE24" "$NODE26"
```

<!-- out: d1 -->
```text
== v22.23.5
bytecode   exit 0
code size  exit 2
alloc      exit 0
import     exit 2
== v24.22.3
bytecode   exit 0
code size  exit 0
alloc      exit 0
import     exit 0
== v26.8.2
bytecode   exit 0
code size  exit 0
alloc      exit 0
import     exit 0
```

How to read it:

- One block per node version, with the exit code of each tool.
- On node 22, `code size` and `import` end with exit 2. Exit 2 is a fact about the question, not a failure of your
  code. The reasons are in d3 and mistake m11.

### d2. Bytecode lengths on every node

<!-- run: d2 -->
```bash
grep 'match(es): ' artifacts/inventory/*/bytecode.txt
```

<!-- out: d2 -->
```text
artifacts/inventory/v22.23.5/bytecode.txt:  makeRing: 1 match(es): 29
artifacts/inventory/v22.23.5/bytecode.txt:  addSample: 1 match(es): 76
artifacts/inventory/v22.23.5/bytecode.txt:  meanOf: 1 match(es): 60
artifacts/inventory/v22.23.5/bytecode.txt:  maxOf: 1 match(es): 58
artifacts/inventory/v22.23.5/bytecode.txt:  clearRing: 1 match(es): 12
artifacts/inventory/v24.22.3/bytecode.txt:  makeRing: 1 match(es): 29
artifacts/inventory/v24.22.3/bytecode.txt:  addSample: 1 match(es): 76
artifacts/inventory/v24.22.3/bytecode.txt:  meanOf: 1 match(es): 60
artifacts/inventory/v24.22.3/bytecode.txt:  maxOf: 1 match(es): 58
artifacts/inventory/v24.22.3/bytecode.txt:  clearRing: 1 match(es): 12
artifacts/inventory/v26.8.2/bytecode.txt:  makeRing: 1 match(es): 29
artifacts/inventory/v26.8.2/bytecode.txt:  addSample: 1 match(es): 78
artifacts/inventory/v26.8.2/bytecode.txt:  meanOf: 1 match(es): 62
artifacts/inventory/v26.8.2/bytecode.txt:  maxOf: 1 match(es): 60
artifacts/inventory/v26.8.2/bytecode.txt:  clearRing: 1 match(es): 12
```

How to read it:

- Node 22 and 24 agree. Node 26 is 2 bytes longer for `addSample`, `meanOf` and `maxOf`.
- So one set of maxima cannot serve all node versions. Gate on one version.

### d3. Machine code sizes on every node

<!-- run: d3 -->
```bash
grep -E 'measured in|NO-VERDICT --|all tiers' artifacts/inventory/*/code-size.txt
```

<!-- out: d3 -->
```text
artifacts/inventory/v22.23.5/code-size.txt:  makeRing: NO-VERDICT -- no compile of 'makeRing' in selected tiers (turbo) in run 1 (saw ignition bytecode x1: warm up more, or include --tiers ignition)
artifacts/inventory/v22.23.5/code-size.txt:  addSample: OK -- measured in [turbo]
artifacts/inventory/v22.23.5/code-size.txt:    REPORTED all tiers: ignition=76B  sparkplug=512B  turbo=464B
artifacts/inventory/v22.23.5/code-size.txt:  meanOf: OK -- measured in [turbo]
artifacts/inventory/v22.23.5/code-size.txt:    REPORTED all tiers: ignition=60B  sparkplug=592B  turbo=736B
artifacts/inventory/v22.23.5/code-size.txt:  maxOf: OK -- measured in [turbo]
artifacts/inventory/v22.23.5/code-size.txt:    REPORTED all tiers: ignition=58B  sparkplug=568B  turbo=736B
artifacts/inventory/v22.23.5/code-size.txt:  clearRing: NO-VERDICT -- no compile of 'clearRing' in selected tiers (turbo) in run 1 (saw ignition bytecode x1: warm up more, or include --tiers ignition)
artifacts/inventory/v24.22.3/code-size.txt:  makeRing: OK -- measured in [maglev]
artifacts/inventory/v24.22.3/code-size.txt:    REPORTED all tiers: ignition=29B  sparkplug=232B  maglev=552B
artifacts/inventory/v24.22.3/code-size.txt:  addSample: OK -- measured in [turbo,maglev]
artifacts/inventory/v24.22.3/code-size.txt:    REPORTED all tiers: ignition=76B  sparkplug=512B  maglev=572B  turbo=404B
artifacts/inventory/v24.22.3/code-size.txt:  meanOf: OK -- measured in [turbo,maglev]
artifacts/inventory/v24.22.3/code-size.txt:    REPORTED all tiers: ignition=60B  sparkplug=600B  maglev=1104B  turbo=776B
artifacts/inventory/v24.22.3/code-size.txt:  maxOf: OK -- measured in [turbo,maglev]
artifacts/inventory/v24.22.3/code-size.txt:    REPORTED all tiers: ignition=58B  sparkplug=568B  maglev=1432B  turbo=824B
artifacts/inventory/v24.22.3/code-size.txt:  clearRing: OK -- measured in [maglev]
artifacts/inventory/v24.22.3/code-size.txt:    REPORTED all tiers: ignition=12B  sparkplug=128B  maglev=272B
artifacts/inventory/v26.8.2/code-size.txt:  makeRing: OK -- measured in [maglev]
artifacts/inventory/v26.8.2/code-size.txt:    REPORTED all tiers: ignition=29B  sparkplug=232B  maglev=520B
artifacts/inventory/v26.8.2/code-size.txt:  addSample: OK -- measured in [turbo,maglev]
artifacts/inventory/v26.8.2/code-size.txt:    REPORTED all tiers: ignition=78B  sparkplug=512B  maglev=568B  turbo=412B
artifacts/inventory/v26.8.2/code-size.txt:  meanOf: OK -- measured in [turbo,maglev]
artifacts/inventory/v26.8.2/code-size.txt:    REPORTED all tiers: ignition=62B  sparkplug=600B  maglev=1100B  turbo=776B
artifacts/inventory/v26.8.2/code-size.txt:  maxOf: OK -- measured in [turbo,maglev]
artifacts/inventory/v26.8.2/code-size.txt:    REPORTED all tiers: ignition=60B  sparkplug=568B  maglev=1116B  turbo=824B
artifacts/inventory/v26.8.2/code-size.txt:  clearRing: OK -- measured in [maglev]
artifacts/inventory/v26.8.2/code-size.txt:    REPORTED all tiers: ignition=12B  sparkplug=128B  maglev=272B
```

How to read it:

- `ignition` is the bytecode size, the same numbers as in d2.
- On 24 and 26, `makeRing` and `clearRing` show no `turbo` size: with this driver they stop at Maglev.
- On node 22, Maglev is not in the tier list, and these two were not compiled by TurboFan. So the tool says
  `NO-VERDICT` for them.
- Sizes differ between node versions.

### d4. Allocation and import on every node

<!-- run: d4 -->
```bash
grep -E '^  (addSample|meanOf|maxOf|clearRing|snapshot) ' artifacts/inventory/*/alloc.txt; grep VERDICT artifacts/inventory/*/import.txt
```

<!-- out: d4 -->
```text
artifacts/inventory/v22.23.5/alloc.txt:  addSample                     0.0010      0.0003      0        0   0.0021 0.0010 0.0000 0.0000 0.0000
artifacts/inventory/v22.23.5/alloc.txt:  meanOf                        0.0000      0.0000      0        0   0.0052 0.0000 0.0000 0.0000 0.0000
artifacts/inventory/v22.23.5/alloc.txt:  maxOf                         0.0000      0.0000      0        0   0.0000 0.0000 0.0000 0.0000 0.0000
artifacts/inventory/v22.23.5/alloc.txt:  clearRing                     0.0000      0.0000      0        3   0.0000 0.0000 0.0000 0.0000 0.0000
artifacts/inventory/v22.23.5/alloc.txt:  snapshot                     40.0024     40.0020      0        2   40.0008 40.0008 40.0023 40.0024 40.0024
artifacts/inventory/v24.22.3/alloc.txt:  addSample                     0.0000      0.0000      0        0   9.9227 0.0000 0.0000 0.0000 0.0000
artifacts/inventory/v24.22.3/alloc.txt:  meanOf                        0.0000      0.0000      0        0   0.0028 0.0000 0.0000 0.0000 0.0000
artifacts/inventory/v24.22.3/alloc.txt:  maxOf                         0.0000      0.0000      0        0   7.6892 0.0000 0.0000 0.0000 0.0000
artifacts/inventory/v24.22.3/alloc.txt:  clearRing                     0.0000      0.0000      0        0   0.0000 0.0000 0.0000 0.0000 0.0000
artifacts/inventory/v24.22.3/alloc.txt:  snapshot                     40.0024     40.0024      0        0   40.0048 40.0024 40.0024 40.0024 40.0024
artifacts/inventory/v26.8.2/alloc.txt:  addSample                     0.0000      0.0000      0        0   0.0021 0.0000 0.0000 0.0000 0.0000
artifacts/inventory/v26.8.2/alloc.txt:  meanOf                        0.0000      0.0000      0        0   0.0103 0.0000 0.0000 0.0000 0.0000
artifacts/inventory/v26.8.2/alloc.txt:  maxOf                         0.0000      0.0000      0        0   0.0102 0.0000 0.0000 0.0000 0.0000
artifacts/inventory/v26.8.2/alloc.txt:  clearRing                     0.0000      0.0000      0        0   0.0000 0.0000 0.0000 0.0000 0.0000
artifacts/inventory/v26.8.2/alloc.txt:  snapshot                     40.0024     40.0024      0        1   40.0036 40.0024 40.0024 40.0024 40.0024
artifacts/inventory/v22.23.5/import.txt:VERDICT NO-VERDICT
artifacts/inventory/v24.22.3/import.txt:VERDICT CLEAN
artifacts/inventory/v26.8.2/import.txt:VERDICT CLEAN
```

How to read it:

- Look at the first number of each row (`peak`). 0.0000 or 0.0010 means nothing per call. `snapshot` shows 40.
- On node 24, window 0 shows 9.9 and 7.7. That is start cost, which is why the peak skips window 0.
- `retries` counts small parts that were measured again.
- The import check is `CLEAN` on 24 and 26, and `NO-VERDICT` on 22 (see mistake m11).

### From inventory to gate

1. Write a driver that reaches all functions.
2. Run the inventory on all node versions you support.
3. Pick **one** node version for the gate.
4. Write its bytecode lengths as the maxima.
5. Lower one maximum and see the gate fail.
6. Keep all other tools as reports.
7. Keep `artifacts/` as a CI build artifact.

## 7. Tier 5: timing two builds

Time is noisy. So a timing needs two controls.

- A **twin** is a byte-for-byte copy of build A. If the twin looks different from A, the machine is too noisy.
- A **slow** build is one you know is slower. If the run does not catch it, the run could also miss a real change.

The twin is called the **null control** (there is nothing to find). The slow build is the **must-fail control** (there
is something to find).

There is no verdict unless both controls behave. Each lane runs in a fresh process, the order changes every round, and
the result is the median of the ratios to A.

`ab.mjs` is an example program for this document. It is not a tool of the kit. It writes the twin copy next to A.

Save this as `bench/time/ab.mjs`:

```js
// node bench/time/ab.mjs A.mjs B.mjs SLOW.mjs [rounds]
// Is B faster or slower than A? Answers only if both controls behave:
//   twin  a byte-for-byte copy of A; it must read "no difference"
//   slow  a build known to be slower; it must read "slower"
// rounds: a whole number, 15 or more; 15 if you leave it out.
// Exit 0 = no difference found, 1 = B is faster or slower, 2 = no verdict.
import { execFileSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.on('uncaughtException', (e) => { console.error(e); console.log('NO VERDICT: a lane or the script failed'); process.exit(2); });

const [a, b, slow, roundsArg = '15'] = process.argv.slice(2);
const rounds = Number(roundsArg);
if (!a || !b || !slow || !Number.isInteger(rounds) || rounds < 15) {
  console.error('usage: ab.mjs A B SLOW [rounds, a whole number >= 15]');
  process.exit(2);
}
const MARGIN = 0.05;  // smaller changes are called "no difference"
const AGREE = 0.8;    // share of rounds that must point the same way

const twin = a.replace(/\.mjs$/, '.twin.mjs');
copyFileSync(a, twin);
const files = { a, twin, b, slow };
const names = Object.keys(files);
const lane = fileURLToPath(new URL('./lane.mjs', import.meta.url));
const ratios = { twin: [], b: [], slow: [] };

for (let r = 0; r < rounds; r++) {
  const ns = {};
  // every round runs all four lanes, and starts with a different one
  for (let k = 0; k < names.length; k++) {
    const name = names[(r + k) % names.length];
    const out = execFileSync(process.execPath, [lane, files[name]], { encoding: 'utf8' });
    ns[name] = Number(/^\n([0-9.]+) \S+\n$/.exec(out)?.[1]); // only the one line that lane.mjs prints
    if (!(ns[name] > 0)) { console.log(`NO VERDICT: lane ${name} printed no time`); process.exit(2); }
  }
  for (const name of Object.keys(ratios)) ratios[name].push(ns[name] / ns.a);
}

function read(list) {
  const sorted = [...list].sort((x, y) => x - y);
  const median = sorted[sorted.length >> 1];
  const up = list.filter((x) => x > 1).length / list.length;
  let word = 'no difference';
  if (median > 1 + MARGIN && up >= AGREE) word = 'slower';
  if (median < 1 - MARGIN && 1 - up >= AGREE) word = 'faster';
  return { word, text: `median ${median.toFixed(3)} x A, range ${sorted[0].toFixed(3)} .. ${sorted.at(-1).toFixed(3)}: ${word}` };
}
const got = { twin: read(ratios.twin), b: read(ratios.b), slow: read(ratios.slow) };
console.log(`node ${process.version}, ${rounds} rounds, margin ${MARGIN * 100}%`);
for (const [name, v] of Object.entries(got)) console.log(`  ${name.padEnd(4)} ${v.text}`);

if (got.twin.word !== 'no difference') { console.log('NO VERDICT: the twin of A differs from A, so the host is too noisy'); process.exit(2); }
if (got.slow.word !== 'slower') { console.log('NO VERDICT: the known-slower build was not caught, so this run could miss a real change'); process.exit(2); }
console.log(`VERDICT: B is ${got.b.word === 'no difference' ? 'not measurably different from A' : got.b.word + ' than A'}`);
process.exit(got.b.word === 'no difference' ? 0 : 1);
```

Save this as `bench/time/lane.mjs`:

```js
// One lane in one fresh process: load ONE build of the module, warm it up, print ns per op.
import { pathToFileURL } from 'node:url';
const { makeRing, addSample, meanOf } = await import(pathToFileURL(process.argv[2]).href);

const data = new Float64Array(4096);
for (let i = 0; i < data.length; i++) data[i] = (i * 2654435761 % 1000) / 8;
const ring = makeRing(100);
function work(n) {
  for (let i = 0; i < n; i++) addSample(ring, data[i & 4095]);
  return meanOf(ring);
}
work(2e6); work(2e6); // warm-up, not timed
const OPS = 3e7;
const t0 = process.hrtime.bigint();
const answer = work(OPS);
const ns = Number(process.hrtime.bigint() - t0);
process.stdout.write(`\n${ns / OPS} ${answer}\n`); // printing the answer keeps the work alive
```

Save this as `bench/time/ring-slow.mjs`:

```js
// The must-fail control: src/ring.mjs with extra work in addSample.
export { makeRing, meanOf } from '../../src/ring.mjs';
export function addSample(ring, x) {
  ring.buf[ring.pos] = Math.sqrt(x * x);
  ring.pos = (ring.pos + 1) % ring.size;
  if (ring.count < ring.size) ring.count++;
}
```

Build B is a copy of `src/ring.mjs`, saved as `src/ring-mod.mjs`, with one changed line in `addSample`. It uses `%`
instead of a compare: `ring.pos = (ring.pos + 1) % ring.size;`

### e1. Is B slower than A?

<!-- run: e1 -->
```bash
node bench/time/ab.mjs src/ring.mjs src/ring-mod.mjs bench/time/ring-slow.mjs; echo "exit $?"
```

The timing ratios below are PRELIMINARY (the host was busy with other work).

<!-- out: e1 -->
```text
node v26.8.2, 15 rounds, margin 5%
  twin median 1.000 x A, range 0.720 .. 1.287: no difference
  b    median 3.176 x A, range 2.581 .. 3.696: slower
  slow median 3.118 x A, range 2.594 .. 3.724: slower
VERDICT: B is slower than A
exit 1
```

How to read it:

- PRELIMINARY (the host was busy with other work): b has a median of 3.176 x A, twin 1.000, slow 3.118.
- "B is slower than A", exit 1.
- The script measures time only. It does not check that B gives the right answer: a build that does nothing reads
  "faster". Run your tests first.
- PRELIMINARY: the twin ranges from 0.720 to 1.287. Single rounds were off by up to 29%. That is why one round proves
  nothing, and why the script uses the median and asks 80% of the rounds to agree.

### e2. See the script refuse

Here A itself is given as the "slow" build. It is not slow, so the must-fail control should not be caught.

<!-- run: e2 -->
```bash
node bench/time/ab.mjs src/ring.mjs src/ring-mod.mjs src/ring.mjs; echo "exit $?"
```

The timing ratios below are PRELIMINARY (a short job of other work ran at the same time).

<!-- out: e2 -->
```text
node v26.8.2, 15 rounds, margin 5%
  twin median 1.009 x A, range 0.857 .. 1.408: no difference
  b    median 3.430 x A, range 3.037 .. 4.004: slower
  slow median 1.018 x A, range 0.783 .. 1.237: no difference
NO VERDICT: the known-slower build was not caught, so this run could miss a real change
exit 2
```

How to read it:

- `NO VERDICT`, exit 2, although b reads 3.430 x A (PRELIMINARY).
- The "slow" build is A itself. Its median is 1.018 x A (PRELIMINARY). That is inside the 5% margin, so it does not read
  "slower".
- This is our first run of this command, not a chosen one. An equal build can read "faster" or "slower" by chance, so
  your output may differ. If the equal build reads "slower" here, the script gives a verdict that it should not give.
- With few rounds such a chance result is likely, so the script refuses fewer than 15. Take each round as a coin
  flip. With 5 rounds, at least 4 of 5 point the same way in 37.5% of the runs. With 15 rounds, at least 12 of 15 do so
  in about 3.5%. The 5% margin makes both numbers smaller.

## 8. Reading tier-up

"Tier-up" means the moves of a function from one tier to the next. There are three questions:

- Which tiers did it reach? Use `code-size-diff --report --tiers`.
- Did it fall back? Use `deopt-diff`.
- What changes if I move the thresholds? Use `--v8-flags`.

A raw count (how many compiles, how many calls until a tier) is never a verdict. It changes with the node version, the
driver and the settings.

OSR (on-stack replacement) means V8 swaps the code of a loop while the loop is running. The `tier` lines of
`deopt-diff` count it as `MAGLEV-OSR` and `TURBOFAN_JS-OSR`. In `code-size-diff`, the OSR keys `maglev-osr` and
`turbo-osr` go with their base tier.

Both tools set `--no-concurrent-recompilation` themselves (see the `mode` lines). V8 then compiles on the main thread,
so the moment of tier-up does not depend on a second thread. Do not pass the flag again (mistake m8 shows the refusal
for a flag the tool sets).

### t1. Which tiers did these functions reach?

<!-- run: t1 -->
```bash
./node_modules/.bin/code-size-diff --report --tiers ignition,sparkplug,maglev,turbo --fn addSample,clearRing bench/ring.mjs
```

<!-- out: t1 -->
```text
[...]
  addSample: OK -- measured in [ignition,sparkplug,maglev,turbo]
    REPORTED script: ../src/ring.mjs
    REPORTED all tiers: ignition=78B  sparkplug=512B  maglev=568B  turbo=412B
  clearRing: NO-VERDICT -- turbo (listed in --tiers) not reached in run 1 (warm up more, or drop it from --tiers)

VERDICT NO-VERDICT
```

How to read it:

- `addSample` reached all four tiers.
- `clearRing` did not reach `turbo`, and `turbo` was in `--tiers`. A listed tier is a demand, not a wish.
- `NO-VERDICT`, exit 2. Drop `turbo` from the list, or warm the function up more.

### t2. What if the function stops at Maglev?

<!-- run: t2 -->
```bash
./node_modules/.bin/code-size-diff --report --tiers maglev --v8-flags --no-turbofan --fn addSample bench/ring.mjs
```

<!-- out: t2 -->
```text
[...]
mode    report  runs 3  tiers maglev  v8 flags --no-turbofan --log-code --no-concurrent-recompilation --no-concurrent-sparkplug --no-node-snapshot
[...]
  addSample: OK -- measured in [maglev]
    REPORTED script: ../src/ring.mjs
    REPORTED all tiers: ignition=78B  sparkplug=512B  maglev=480B

VERDICT OK
```

How to read it:

- `--no-turbofan` turns TurboFan off. `OK`, exit 0.
- Maglev code is 480B here. With TurboFan allowed it was 568B in t1: a tuning flag changes the code itself.
- So use such flags for learning, not for a baseline.

### t3. Prove that a threshold flag works

<!-- run: t3 -->
```bash
./node_modules/.bin/code-size-diff --report --tiers maglev --v8-flags '--no-turbofan --invocation-count-for-maglev=1000000' --fn clearRing bench/ring.mjs
```

<!-- out: t3 -->
```text
[...]
mode    report  runs 3  tiers maglev  v8 flags --no-turbofan --invocation-count-for-maglev=1000000 --log-code --no-concurrent-recompilation --no-concurrent-sparkplug --no-node-snapshot
[...]
  clearRing: NO-VERDICT -- maglev (listed in --tiers) not reached in run 1 (warm up more, or drop it from --tiers)

VERDICT NO-VERDICT
```

How to read it:

- The default count for Maglev is 400 (see t5). With 1000000, `clearRing` no longer reaches Maglev.
- `NO-VERDICT`, exit 2, says exactly that.
- This is a must-fail control: a run that is made to fail, to show that the flag has an effect.

### t4. Compare a driver with itself, without TurboFan

<!-- run: t4 -->
```bash
./node_modules/.bin/deopt-diff --fn addSample --v8-flags --no-turbofan bench/ring.mjs bench/ring.mjs
```

<!-- out: t4 -->
```text
[...]
mode    diff  runs 3  v8 flags --no-turbofan --trace-deopt-verbose --trace-opt --no-concurrent-recompilation
[...]
  addSample: before 1 optimized compile(s) [addSample@MAGLEV x1], 0 deopt(s), 0 invalidation(s)
  addSample: after  1 optimized compile(s) [addSample@MAGLEV x1], 0 deopt(s), 0 invalidation(s)
  addSample: SAME -- identical deopt multiset (before 0 deopt(s), 0 invalidation(s) | after 0 deopt(s), 0 invalidation(s))
tier    REPORTED: run 1 of each side, never part of the verdict
tier    addSample  before  compiles MAGLEV 1, MAGLEV-OSR 0, TURBOFAN_JS 0, TURBOFAN_JS-OSR 0
tier    addSample  before  cycles 0: MAGLEV
tier    addSample  before  ops until TURBOFAN_JS: no @@LITE-MARK op lines
tier    addSample  after  compiles MAGLEV 1, MAGLEV-OSR 0, TURBOFAN_JS 0, TURBOFAN_JS-OSR 0
tier    addSample  after  cycles 0: MAGLEV
tier    addSample  after  ops until TURBOFAN_JS: no @@LITE-MARK op lines

VERDICT SAME
```

How to read it:

- The same driver is on both sides. `SAME`, exit 0.
- `cycles 0: MAGLEV` means the function reached Maglev and did not fall back.

### t5. Which threshold flags does my node have?

<!-- run: t5 -->
```bash
node --v8-options | grep -A1 -E -- '--(invocation-count-for-(maglev|turbofan|feedback-allocation|osr|maglev-osr)|turbofan|maglev|sparkplug|always-sparkplug|minimum-invocations-after-ic-update) '
```

<!-- out: t5 -->
```text
  --maglev (enable the maglev optimizing compiler)
        type: bool  default: --maglev
--
  --invocation-count-for-feedback-allocation (invocation count required for allocating feedback vectors)
        type: int  default: --invocation-count-for-feedback-allocation=8
  --invocation-count-for-maglev (invocation count required for optimizing with Maglev)
        type: int  default: --invocation-count-for-maglev=400
  --invocation-count-for-maglev-osr (invocation count required for maglev OSR)
        type: int  default: --invocation-count-for-maglev-osr=100
--
  --invocation-count-for-turbofan (invocation count required for optimizing with TurboFan)
        type: int  default: --invocation-count-for-turbofan=3000
  --invocation-count-for-osr (invocation count required for OSR)
        type: int  default: --invocation-count-for-osr=500
--
  --minimum-invocations-after-ic-update (How long to minimally wait after IC update before tier up)
        type: int  default: --minimum-invocations-after-ic-update=500
--
  --sparkplug (enable Sparkplug baseline compiler)
        type: bool  default: --sparkplug
  --always-sparkplug (directly tier up to Sparkplug code)
        type: bool  default: --no-always-sparkplug
--
  --turbofan (use the Turbofan optimizing compiler for JavaScript code (Wasm uses separate flags))
        type: bool  default: --turbofan
```

How to read it:

- These are the flags and their defaults on node 26.8.2.
- They are V8 internals. They change between versions.

## 9. Common mistakes and the message you will see

### Wrong arguments

**m1. No `--fn`.**

<!-- run: m1 -->
```bash
./node_modules/.bin/deopt-diff bench/one/deopt-before.mjs bench/one/deopt-after.mjs
```

<!-- out: m1 -->
```text
deopt-diff: need --fn LIST (see --help)
VERDICT NO-VERDICT
```

Why: the tool does not know which functions to judge. Fix: add `--fn name1,name2`. Exit 2.

**m2. A typo in the function name.**

<!-- run: m2 -->
```bash
./node_modules/.bin/bytecode-budget --fn addSampel bench/ring.mjs
```

<!-- out: m2 -->
```text
[...]
  addSampel: 0 match(es): -
  addSampel: NO-VERDICT -- no function named 'addSampel' in run 1 (not compiled: never called / lazy, or no such name)

VERDICT NO-VERDICT
```

Why: no function has that name. "0 match(es)" is `NO-VERDICT`, not "0 bytes". Fix: correct the name. Exit 2.

**m3. A file that does not exist.**

<!-- run: m3 -->
```bash
./node_modules/.bin/deopt-diff --fn total bench/one/deopt-before.mjs bench/one/deopt-afterr.mjs
```

<!-- out: m3 -->
```text
deopt-diff: DRIVER (after) not found (or not a readable file): bench/one/deopt-afterr.mjs
VERDICT NO-VERDICT
```

Why: the path is wrong. Fix: correct it. Exit 2.

**m8. A flag that the tool sets itself.**

<!-- run: m8 -->
```bash
./node_modules/.bin/deopt-diff --v8-flags --trace-opt --fn total bench/one/deopt-before.mjs bench/one/deopt-after.mjs
```

<!-- out: m8 -->
```text
deopt-diff: --v8-flags must not set --trace-opt: the script sets --trace-deopt-verbose --trace-opt --no-concurrent-recompilation itself
VERDICT NO-VERDICT
```

Why: `deopt-diff` already sets this flag. Fix: remove it from `--v8-flags`. Exit 2.

**m12. The same `--out` folder used twice.** The first command below fills the folder. Its output is thrown away.
The message is from the second one.

<!-- run: m12 -->
```bash
./node_modules/.bin/deopt-diff --out artifacts/twice --fn total bench/one/deopt-before.mjs bench/one/deopt-after.mjs > /dev/null; ./node_modules/.bin/deopt-diff --out artifacts/twice --fn total bench/one/deopt-before.mjs bench/one/deopt-after.mjs
```

<!-- out: m12 -->
```text
deopt-diff: --out: artifacts/twice/raw is not empty (give a new or empty DIR)
VERDICT NO-VERDICT
```

Why: the folder is not empty. Fix: give a new or empty folder. Exit 2.

**m13. The same bench file on both sides of `alloc-per-op`.**

<!-- run: m13 -->
```bash
./node_modules/.bin/alloc-per-op --tol 1 bench/ring-alloc.mjs bench/ring-alloc.mjs
```

<!-- out: m13 -->
```text
alloc-per-op: both BENCH resolve to one file (/work/demo/bench/ring-alloc.mjs); an A/A check needs a copied bench
```

Why: comparing a file with itself (an A/A check) needs a copy. Fix: copy the file and name both. Exit 2.

**m14. No `--tol` in A/B mode.**

<!-- run: m14 -->
```bash
./node_modules/.bin/alloc-per-op bench/ring-alloc.mjs bench/ring-alloc.mjs
```

<!-- out: m14 -->
```text
alloc-per-op: --tol is required in A/B mode
```

Why: `--tol` has no default. Fix: say how many bytes per call still count as `SAME`. Exit 2.

**m16. `-h` in a chain.** `-h` prints the help and exits 2, so `tool -h && next` stops after the help.

<!-- run: m16 -->
```bash
./node_modules/.bin/deopt-diff -h > /dev/null; echo "exit $?"
```

<!-- out: m16 -->
```text
exit 2
```

Fix: do not chain on `-h`.

**m17. `--before` is the live, tracked file.**

<!-- run: m17 -->
```bash
./node_modules/.bin/bytecode-budget --diff --fn _lb16 --out artifacts/self --driver bench/lite/roaring/driver.mjs --before LogLogN.js --after LogLogN.js
```

<!-- out: m17 -->
```text
bytecode-budget: --before is a git-tracked working-tree file (LogLogN.js): use a FROZEN copy (untracked) or --before-ref
VERDICT NO-VERDICT
```

Why: before and after could then be the same build, and that `SAME` would mean nothing. Fix: freeze a copy (b3) or use
`--before-ref` (b1). Exit 2.

### The driver is not good enough

A "cold" driver calls a function only once, so V8 never optimizes it.

Save this as `bench/one/cold.mjs`:

```js
import { makeRing, addSample } from '../../src/ring.mjs';
addSample(makeRing(4), 1);
```

**m5. A cold driver with `code-size-diff`.**

<!-- run: m5 -->
```bash
./node_modules/.bin/code-size-diff --fn addSample bench/one/cold.mjs bench/one/cold.mjs
```

<!-- out: m5 -->
```text
[...]
  addSample: NO-VERDICT -- no compile of 'addSample' in selected tiers (turbo,maglev) on either side in run 1 (saw ignition bytecode x1 before, x1 after: warm up more, or include --tiers ignition)

VERDICT NO-VERDICT
```

Why: V8 never optimized the function, so there is no Maglev or TurboFan code to measure. Fix: call the function many
times. Exit 2.

**m4. A cold driver with `shape-diff`. This one may not warn you.**

<!-- run: m4 -->
```bash
./node_modules/.bin/shape-diff --fn addSample bench/one/cold.mjs bench/one/cold.mjs
```

<!-- out: m4 -->
```text
[...]
  addSample: SAME -- identical shape-instability multiset (before 2 | after 2 site(s))
    REPORTED normal-transitions: before=0 after=0  boilerplate-noop-inits: before=0 after=0

NOTE: a single cold call to Array.prototype.push(1.5) emits 0 trace lines on Node 22/24/26/27 (200 calls emit unattributed push+0); see README, Known limits.

VERDICT SAME
```

Why: it says `SAME`, exit 0, but it compared almost nothing: the few shape events of one call. (A cold function with no
shape event at all ends `NO-VERDICT`.) A `SAME` from a cold driver is worth nothing. Fix: check with `code-size-diff`
that the function was compiled.

**m9. A lane that returns its object.**

Save this as `bench/one/returns.mjs`:

```js
export const lanes = { pair: (i) => [i, i] };
```

<!-- run: m9 -->
```bash
./node_modules/.bin/alloc-per-op bench/one/returns.mjs
```

<!-- out: m9 -->
```text
alloc-per-op: NO VERDICT: BENCH /work/demo/bench/one/returns.mjs: lane pair failed: the lane returned a value (object); refused: the driver discards what a lane returns, so V8 may elide that allocation. Store the result in a sink and return undefined
```

Why: the tool throws the result away, so V8 may remove the allocation. Fix: store the result and return nothing.
Exit 2.

**m10. A driver without the two marks (`allocation-diff`).**

<!-- run: m10 -->
```bash
./node_modules/.bin/allocation-diff bench/one/deopt-before.mjs bench/one/deopt-after.mjs
```

<!-- out: m10 -->
```text
[...]
  NO-VERDICT -- before: unparseable --trace-gc output in run 1: @@LITE-MARK gcn before @@LITE-MARK end
  NO-VERDICT -- after: unparseable --trace-gc output in run 1: @@LITE-MARK gcn before @@LITE-MARK end

VERDICT NO-VERDICT
```

Why: the tool cannot find the window to count in. Fix: print the start and end marks, as in a10. Exit 2.

### This node version cannot answer

In m6 and m11 the tool cannot work with this node version. In m15 only its Maglev part cannot. In m7 the maxima belong
to another node version. Each time the answer is `NO-VERDICT`.

**m6. `ic-diff` on node 24.**

<!-- run: m6 -->
```bash
./node_modules/.bin/ic-diff --node "$NODE24" --fn getX bench/one/ic-before.mjs bench/one/ic-after.mjs
```

<!-- out: m6 -->
```text
[...]
  getX: NO-VERDICT -- before: unreadable IC log in run 1: code kind outside the allowlist: Builtin,2 at log line 14 (+4786 more X line(s))
  getX: NO-VERDICT -- after: unreadable IC log in run 1: code kind outside the allowlist: Builtin,2 at log line 14 (+4790 more X line(s))

VERDICT NO-VERDICT
```

Fix: use node 26. Exit 2.

**m11. `import-audit` on node 22.**

<!-- run: m11 -->
```bash
./node_modules/.bin/import-audit --node "$NODE22" src/ring.mjs
```

<!-- out: m11 -->
```text
import-audit: Node 22: trackPromises unsupported, the PromiseHook guard cannot hold
VERDICT NO-VERDICT
```

Fix: use node 24, 26 or 27. Exit 2.

**m15. `inlining-budget-diff` on node 24 without `--tiers turbo`.**

<!-- run: m15 -->
```bash
./node_modules/.bin/inlining-budget-diff --fn apply bench/one/inline-before.mjs bench/one/inline-after.mjs --node "$NODE24"
```

<!-- out: m15 -->
```text
[...]
fn apply  runs 3  tiers turbo maglev  scope all decision lines of the compile units that involve fn (guarded on fn)
[...]
=== maglev: NO-VERDICT -- this V8's Maglev trace does not print non-small eager inlines (probe: 0 of 2 lines); use --tiers turbo
[...]
VERDICT NO-VERDICT
```

Fix: add `--tiers turbo`, or use node 26. Exit 2.

**m7. Maxima of one node version used on another.**

<!-- run: m7 -->
```bash
./node_modules/.bin/bytecode-budget --max addSample=78 --node-version v24.22.3 bench/ring.mjs
```

<!-- out: m7 -->
```text
[...]
mode    gate (maxima for node v24.22.3)  runs 2  v8 flags --no-flush-bytecode --print-bytecode --print-bytecode-filter=<fn>
  addSample: NO-VERDICT -- node version mismatch: /opt/homebrew/bin/node --version is v26.8.2, the maxima are for v24.22.3
VERDICT NO-VERDICT
```

Fix: record the maxima on the node you run, or run the node you recorded them on. Exit 2.

### A gate that looks only at the exit code

There is no output for this one. bash can end with exit 0 and print nothing. So a gate must also require the verdict
line. `bench/gate.sh` in tier 3 does this.
