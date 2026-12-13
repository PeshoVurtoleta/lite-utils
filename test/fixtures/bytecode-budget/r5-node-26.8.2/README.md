# bytecode-budget real-code fixtures, L12 R5 (node v26.8.2)

Recorded `--print-bytecode` traces of real library code: 41 fn-sides on 7 sides, the 8 R5 cases. Every
`<side>/<fn>.txt` is a verbatim capture: nothing in it was edited or truncated. `EXPECT.tsv` holds the expected
values. It was frozen at 2026-12-13T09:16:11Z, before the first `--context` run on these traces.

- Node: v26.8.2, V8 14.6.202.34-node.28 (`versions.txt`: `node --version`, then `node -p process.versions.v8`)
- Host: Darwin arm64 (`uname -sm`)
- Date: 2026-12-13. UTC: base-star.txt 08:48:26Z, captures 08:56:17Z, live-prel12 09:15:30Z
- Load during the captures: load1 4.50. No timing is read from these files.

## Sources

| side | repository, commit | file | sha256 |
|---|---|---|---|
| sig-before | LiteSignal 645f4b6 | Signal.js | b5289277215cb2cc3f8956e71307791d9b9ff230388a3ca03990ffedfa790775 |
| sig-before | LiteSignal 645f4b6 | Watch.js | e0cf8a8d6166debd685500cb7de0489fe0aebfaa22263bf240787f795a991509 |
| sig-after | LiteSignal fa1bae4 | Signal.js | 29731ff9103a70c5bf91d7eb52f02ce7ac2330bfc8290bb6576526c9f35fb5d3 |
| sig-after | LiteSignal fa1bae4 | Watch.js | e0cf8a8d6166debd685500cb7de0489fe0aebfaa22263bf240787f795a991509 |
| lln-before | LiteLogLogN 0a690ba | LogLogN.js | 73293e415c202373e2c67da787575c2ff889eb2c4ea1b6db9a04debde615b726 |
| lln-after | LiteLogLogN 52dae44 | LogLogN.js | 0bc05f40b52041e020e2ee0a4a197684ff37fe6de23eac26fccca4a44af795d4 |
| arena-before | LiteArena fe8d7d5 | Arena.js | 08e04babdc1abb5054273e807983c6bcb960b0b4469a0a90cb3756fac2028cae |
| arena-after | LiteArena 84fa705 | Arena.js | 180d12688f15c6543b0bac34dd7a841378eec73944c02f52299bf176148a101f |
| sig-r0a | LiteSignal 645f4b6 + patch | Signal.js | 263b19340883e7ddfe789b59680d5ae08687e1fa5ab8d86a4a75b2ece001e071 |
| sig-r0a | LiteSignal 645f4b6 + patch | Watch.js | e0cf8a8d6166debd685500cb7de0489fe0aebfaa22263bf240787f795a991509 |

The sources are not stored here. On the capture date each commit was on a remote branch of its repository.
sig-r0a is in no git history: `sig-r0a.patch` (`patch -p1` on the 645f4b6 Signal.js) rebuilds its Signal.js byte for
byte, and its Watch.js is the 645f4b6 one.

| sides | sha256 of driver.mjs |
|---|---|
| sig-before, sig-after, sig-r0a | 43d9da75f9bfddeca0746185d85c4ffd377251990d201c71433b366d14a8d93c |
| lln-before, lln-after | d61c0338b8e9a5ff1731b617853cde26725b415db5e1375cd8795c27f4be6383 |
| arena-before, arena-after | 133aefc4e853ecb54e80e596cde1e97817bd382773cc3b3732dadee0f956992f |

The sig and arena drivers hold no loop. The lln driver holds one, in its top-level function, not in a captured
function: it adds 6000 keys because `_bmpNextGEQ` and `_bmpPrevLEQ` need a bitmap container (> 4096 keys).

## Capture commands

Each side ran in a private copy of its driver dir (driver + sources), one level below a package.json that holds
`{"type":"module"}`. With cwd = the side's dir, stdin `/dev/null`, stdout a regular file:

    env -u NODE_OPTIONS node --no-flush-bytecode --print-bytecode --print-bytecode-filter=<fn> ./driver.mjs \
      > <side>/<fn>.txt 2>&1

This is the argv of a bytecode-budget probe; a probe also runs without NODE_V8_COVERAGE, NODE_COMPILE_CACHE and
NODE_REDIRECT_WARNINGS. Each fn-side ran twice; run 1 is kept. After
`sed -E 's/0x[0-9a-f]+/0x/g'` run 1 == run 2 for 41 of 41. The 14 lln fn-sides ran a third time with `--no-sparkplug
--no-maglev --no-turbofan` in front: 14 of 14 equal run 1 the same way. Every run exited 0.

| side | fn | bytes | headers | Bytecode length |
|---|---|---|---|---|
| sig-before | `createRegistry` | 84523 | 1 | 2181 |
| sig-before | `executeEffect` | 17257 | 1 | 450 |
| sig-before | `pullComputed` | 3338 | 1 | 79 |
| sig-before | `peekComputed` | 3457 | 1 | 82 |
| sig-before | `flushEffects` | 18536 | 1 | 442 |
| sig-before | `effectTail` | 1397 | 1 | 25 |
| sig-after | `createRegistry` | 85002 | 1 | 2211 |
| sig-after | `executeEffect` | 17029 | 1 | 450 |
| sig-after | `pullComputed` | 3376 | 1 | 79 |
| sig-after | `peekComputed` | 3497 | 1 | 82 |
| sig-after | `flushEffects` | 19093 | 1 | 456 |
| sig-after | `effectTail` | 2109 | 1 | 46 |
| sig-r0a | `flushEffects` | 18934 | 1 | 470 |
| lln-before | `has` | 14363 | 1 | 452 |
| lln-before | `add` | 24572 | 1 | 838 |
| lln-before | `delete` | 27562 | 1 | 899 |
| lln-before | `min` | 2326 | 1 | 56 |
| lln-before | `max` | 2324 | 1 | 56 |
| lln-before | `_bmpNextGEQ` | 13221 | 1 | 411 |
| lln-before | `_bmpPrevLEQ` | 12119 | 1 | 373 |
| lln-after | `has` | 14363 | 1 | 452 |
| lln-after | `add` | 24916 | 1 | 838 |
| lln-after | `delete` | 27562 | 1 | 899 |
| lln-after | `min` | 2301 | 1 | 56 |
| lln-after | `max` | 2324 | 1 | 56 |
| lln-after | `_bmpNextGEQ` | 11831 | 1 | 363 |
| lln-after | `_bmpPrevLEQ` | 10867 | 1 | 332 |
| arena-before | `despawn` | 7432 | 1 | 215 |
| arena-before | `isAlive` | 1933 | 1 | 40 |
| arena-before | `spawn` | 3384 | 1 | 93 |
| arena-before | `setFlags` | 2146 | 1 | 48 |
| arena-before | `hasFlags` | 2780 | 1 | 68 |
| arena-before | `clearFlags` | 2221 | 1 | 50 |
| arena-before | `joinN` | 14681 | 1 | 420 |
| arena-after | `despawn` | 7521 | 1 | 215 |
| arena-after | `isAlive` | 1953 | 1 | 40 |
| arena-after | `spawn` | 3421 | 1 | 93 |
| arena-after | `setFlags` | 2146 | 1 | 48 |
| arena-after | `hasFlags` | 2780 | 1 | 68 |
| arena-after | `clearFlags` | 2221 | 1 | 50 |
| arena-after | `joinN` | 15176 | 1 | 435 |

Position markers: 3029 uppercase (`<n> S> `, `<n> E> `), 0 lowercase (`<n> s> `, `<n> e> `) in the 41 traces.

## Other files

- `base-star.txt`: the functions node itself compiles, an EXCERPT. Full command:
  `env -u NODE_OPTIONS node --no-flush-bytecode --print-bytecode --print-bytecode-filter='*' -e "console.log('')"`.
  The full stream is 674918 bytes (sha256 48a0e3e76768823e84f3d544e7000f96ea1b86cde17a93fa74242a40edac71b4);
  kept are its 80 header lines and its 1066 `ContextSlotNoCell` lines, in order. The excerpt gives the same name set
  (24 distinct names) and the same answer to "was a NoCell op seen" (yes) as the full stream.
  None of the 20 captured function names is in it, so no case is NO-VERDICT for a name node compiles itself.
- `v8-options-excerpt.txt`:
  `node --v8-options | grep -E 'inlined-bytecode-size|inline-budget|function-context-cells'`
- `live-prel12/P1.txt` .. `P5.txt`: stdout plus a last line `rc=<exit>` of the tool as it was before `--context`
  (commit 81cc8f6, root sha256 deeee04c...), run live on this node, cwd = the parent of the side dirs:
  `bytecode-budget.sh --diff --node <node> --fn <fns> <before>/driver.mjs <after>/driver.mjs`, with the pairs and
  fns of the `run` rows of EXPECT.tsv. The head lines hold that run's node path and driver paths.
- `SHA256SUMS`: every file here but itself (`shasum -a 256 -c SHA256SUMS`).

## EXPECT.tsv

Tab separated; a line that starts with `#` is a comment or a column head; the first field names the row kind.

- `side` (41 rows): the values of one header. `ctx` = the slot count of CreateFunctionContext (none = 0), `nocell` =
  Sta[Current]ContextSlotNoCell stores, `star16` = `Star rN` with N >= 16, `distinct` = distinct (depth, slot) targets
  of the nocell stores, `frame` = Frame size. `base` = 1 iff base-star.txt lists the name.
- `src`: `recheck` = the L12 recheck's raw-grep log holds hdr, len, ctx, nocell, reg and star16 of that side (5 sides,
  30 values; sha256 of the log in the file head). `t0-oracle` = read by a separate grep / awk script that shares no
  code with the tool. That script first gave all 30 recheck values, on the recheck's dumps and on these captures.
- `case` (8 rows) and `run` (5 rows): DIFF iff len, ctx, nocell or reg moved. star16, distinct and frame are printed
  details and never count as a change.
