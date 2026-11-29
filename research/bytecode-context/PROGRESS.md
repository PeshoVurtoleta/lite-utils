# PROGRESS -- ROADMAP Lead L12: `bytecode-context` research drop

## INTAKE

### Research Question
Can a deterministic mode of `bytecode-budget.sh` parse V8's existing `--print-bytecode` stream (pinned with `--no-flush-bytecode`, reusing `src/bytecode-budget.sh:279-289` header/length framing) across Node 22 / 24 / 26 / 27 to report and diff, per function:
1. function-context slot count (`CreateFunctionContext` / `CreateFunctionContextWithCells` `[n]` operand);
2. count of `*ContextSlotNoCell` store instructions (`StaCurrentContextSlotNoCell`, `StaContextSlotNoCell`);
3. `Register count` (and `Frame size` diagnostic);

so that it deterministically catches the LiteSignal LEDGER #70 / #81(a) class (a cold closure growing a function context and shifting context slot indices while every bytecode length stays equal), the `#81(e)` register-16 short-star cliff, and static `#34` / `watch()` NoCell closure-boxing hazards, while obeying LiteUtils's fail-closed template?

### Ladder & Kill Rules
| Rung | Capability | Kill Rule |
| --- | --- | --- |
| R0 Opcode census | Catalog all context-slot & context-creation opcodes, `Register count` / `Frame size` / `CreateFunctionContext` textual shapes, `0x...` address positions, and `--function-context-cells*` flags across all 5 local Nodes (`v22.23.5`, `v24.22.3`, `v26.3.1`, `v26.8.2`, `v27.0.0-alpha.0.1.0`). | If the `NoCell` family is absent on every node except `v26.x`, report it explicitly and continue with context size + `Register count` only. "Absent" is never `0`. |
| R1 Counts kernel | Build `bytecode-context.prototype.sh` POSIX awk parser + judge reusing `src/bytecode-budget.sh:279-289` framing; verify against hand-counted canned oracle fixtures (zero ctx, nested block ctx, loads-only NoCell, duplicate names, NUL byte, glued header, unknown context opcode -> NO-VERDICT) and test across available awks (`BSD awk`, `mawk`, `gawk`). | Kill if parser disagrees with any hand-counted oracle fixture, or treats an unknown context opcode / empty parse as `0` or `SAME`. |
| R2 #70 mimic | Function context of 100+ slots; `after` adds one cold closure capturing one more local; plus comment-only pair and A/A twin. | Kill if hot-function lengths differ unexpectedly or the context-size column reads `SAME`. |
| R3 NoCell hazard | Must-fail fixture: closure-captured `let` receiving a double + non-Smi write, where NoCell store count rises when crossing `--function-context-cells-max-size`. Cite exact V8 source/commits explaining what a NoCell store means on each node; word strictly as a static HAZARD ("a double write here may box"), never an allocation count. | Kill if no fixture on any node produces a NoCell store. |
| R4 Determinism | 10 runs x 5 nodes on one driver; varied warm-up tier-up order (cold vs hot Maglev/TurboFan); one-side lazy/uncompiled function -> `NO-VERDICT`; probe `--no-lazy-feedback-allocation` effect. | Kill if any column differs between two identical runs or moves with tier-up order. |
| R5 Real-code rung | Frozen expectations BEFORE run: LiteSignal `F-b224-1` (`645f4b6` vs `fa1bae4`, LEDGER #70 amendment: `CreateFunctionContext 118 -> 123`), cross-checked against `bcdiff2.mjs` in a private copy; LiteSignal `#81(e)` register cliff (`+10 B`); 2 known-SAME real pairs from the b70 set (logic-only edits outside any context). | Kill on any wrong verdict on a known pair. |
| R6 Surface sketch | Draft CLI surface, verdict line, exit codes, `-h` text, and `"-"` vs `NO-VERDICT` semantics in `RESEARCH.md` (no edits to `src/`); prove shipped `bytecode-budget.sh` output is byte-identical (`cmp`) on S-6 fixtures. | Kill if shipped `bytecode-budget.sh` output drifts or surface violates LEDGER laws. |

### Applicable LEDGER Laws
- **Law 3 (refuse before first spawn or write):** CLI/option/path/flag refusals exit 2 with 0 node spawns and 0 disk writes.
- **Law 4 (allowlist):** `--v8-flags` checked via `lib/v8flags.sh`; context opcode parser uses an explicit allowlist of known `*ContextSlot*` / `Create*Context*` opcodes and fails closed (`NO-VERDICT`) on unknown spellings.
- **Law 5 (resolve once):** `--node` resolved once to an absolute path; `-`-led paths normalized.
- **Law 6 (every gate fails on the old code):** prove shipped `bytecode-budget.sh --diff` reads `SAME` on the R2 `#70` mimic where `bytecode-context.prototype.sh` catches `ctx(105->107)`.
- **Law 7 (portable oracles):** strict POSIX awk (no gawk-only extensions, NUL bytes mapped via `tr '\000' '?'` before awk, `LC_ALL=C`). BSD awk verified; `mawk`/`gawk`/`uutils` remain UNVERIFIED until Linux x64 CI capture.
- **Law 10 (private scratch, no pkill by pattern):** every Node run uses `cwd` and `TMPDIR` inside a private `mktemp -d` outside the repo (kept and listed in `RESEARCH.md`); sibling repos read only via `git -C <pkg> show <sha>:<file>`.
- **Null is not zero:** absent `NoCell` opcode family on older V8 reports `"-"`, never `0`; zero parsed functions or unknown opcode spelling reads `NO-VERDICT`, never `SAME` or `0`.
- **S-6 (bytecode is DETERMINISTIC):** counts depend solely on Ignition bytecode generation (`--no-flush-bytecode`), independent of tier-up timing or warm-up iteration count.

### Baseline Snapshot
- Repo `HEAD`: `b15ef19f6b2e265455034e5fcf8fa417355f0ef5`
- Host: `Darwin arm64`, `/bin/bash 3.2.57(1)-release`, `/usr/bin/awk` (`awk version 20200816`, BSD awk). `gawk` and `mawk` are not installed on this host.
- `quiet-lock`: initially BUSY (exit 75, checks 1-5 in `logs/quiet-lock-busy.log`), then FREE at `2026-11-29T00:32:26Z` (`load1 4.06`, host PRELIMINARY). Every live Node run went through `node ~/.claude/hooks/quiet-lock.mjs run "lite-utils l12 ..." -- ...`.

---

## R0 -- Opcode census (`PASS` across all 5 local Nodes)
- **Kill rule:** Passed (NoCell family is present on `v26.3.1`, `v26.8.2`, AND `v27.0.0-alpha.0.1.0`, and cleanly absent / `"-"` on `v22.23.5` and `v24.22.3`).
- **REPORTED logs (2026-11-29T00:35:32Z..00:36:14Z, Darwin arm64, PRELIMINARY load1 3.66..4.09, 2 null-control runs per prototype check):**
  - `v22.23.5` (`V8 12.4.254.21-node.57`): `logs/R0-R4-v22.23.5.log` (`WORKDIR /tmp/lite-utils-l12-all.PMqOVZ`)
  - `v24.22.3` (`V8 13.6.233.17-node.63`): `logs/R0-R4-v24.22.3.log` (`WORKDIR /tmp/lite-utils-l12-all.m7LzkE`)
  - `v26.3.1` (`V8 14.6.202.34-node.20`): `logs/R0-R4-v26.3.1.log` (`WORKDIR /tmp/lite-utils-l12-all.6sqfeE`)
  - `v26.8.2` (`V8 14.6.202.34-node.28`): `logs/R0-R4-v26.8.2.log` (`WORKDIR /tmp/lite-utils-l12-all.ox8qsJ`)
  - `v27.0.0-alpha.0.1.0` (`V8 15.6.75.50-node.11`): `logs/R0-R4-v27.0.0-alpha.0.1.0.log` (`WORKDIR /tmp/lite-utils-l12-all.uDt48H`)
- **Key empirical findings:**
  - `v22.23.5` and `v24.22.3` have NO `--function-context-cells*` / `--script-context-cells` flags, NO `CreateFunctionContextWithCells`, and NO `*ContextSlotNoCell` opcodes; they print `CreateFunctionContext [0], [2]` (bare `[0]`, no `:0x... <ScopeInfo>` brief). Prototype reports `nocell=-` (never `0`) with `NOTE`.
  - `v26.3.1`, `v26.8.2`, and `v27.0.0-alpha.0.1.0` ALL have `--script-context-cells` (default true), `--function-context-cells` (default true), and `--function-context-cells-max-size=2` (default `2` on all three!); they emit `CreateFunctionContextWithCells [0:0x... <ScopeInfo FUNCTION_SCOPE>], [2]` for 2-slot `smallCellCtx` (`nocell=0`) and `CreateFunctionContext [0:0x... <ScopeInfo FUNCTION_SCOPE>], [4]` + `StaCurrentContextSlotNoCell` (`nocell=8`) for 4-slot `largeNoCellCtx`.
  - All 5 Nodes passed `R0/proto-parse-exit0` on `zeroCtx,smallCellCtx,largeNoCellCtx,withBlock,readOuter` (`ctx=0,2,4,0,0`, `reg=0,4,5,4,1`, `frame=0,32,40,32,8`).

---

## R1 -- Counts kernel (`PASS` on BSD awk + 22/22 S-6 fixtures; `mawk`/`gawk` UNVERIFIED)
- **Kill rule:** Passed (0 disagreements with hand-counted oracles; glued/orphan/empty/unknown-opcode/`CallRuntime [NewFunctionContext]` all fail closed to `NO-VERDICT`).
- **REPORTED logs:**
  - `logs/R1-selftest-bsd-awk.log` (`2026-11-29T00:09:31Z`, Darwin arm64, 0 real Node spawns, 1 run): `27/27 PASS` under `/usr/bin/awk` (`20200816`), also re-run inside all 5 `logs/R0-R4-*.log` (`27/27 PASS` each).
  - `logs/R1-s6-parity.log` & `logs/R1-real-fixture-parse.log` (`2026-11-29T00:13:29Z`, Darwin arm64, 0 real Node spawns, 1 run): `22/22 PASS` exact length parity with shipped `COUNT_AWK` on recorded Node `v26.8.2` S-6 fixtures + `Store.read` `FN_RE` exit 2 refusal.
- **Portability:** Strict POSIX awk verified on BSD awk; `mawk`, `gawk`, and `uutils` are not installed on this macOS host (`UNVERIFIED` until Linux x64 CI capture).

---

## R2 -- #70 mimic (`PASS` across all 5 local Nodes)
- **Kill rule:** Passed on all 5 local Nodes (`v22.23.5`, `v24.22.3`, `v26.3.1`, `v26.8.2`, `v27.0.0-alpha.0.1.0`).
- **Design refinement caught by first live run:** Initial `r2-before.mjs` used `let coldLocalA/B`, which added +6 B of TDZ `LdaTheHole` prologue stores when promoted to context slots (`954 -> 960` in earlier `logs/R0-R4-v26.8.2.log` run 1). Switching `coldLocalA/B` to `var` eliminated the TDZ prologue stores so `Star r16/r17` (2 B) became `StaCurrentContextSlotNoCell [slot]` (2 B), yielding **0-byte length delta on ALL THREE functions**.
- **REPORTED results (all 5 Nodes, `logs/R0-R4-*.log`, plus isolated `logs/R2-check-v26.8.2.log`):**
  - Shipped `bytecode-budget.sh --diff` on `createBigRegistry,touchAll,hotRead`: `createBigRegistry 954|954`, `touchAll 829|829`, `hotRead 18|18` -> **`VERDICT SAME` (exit 0)** on ALL 5 Nodes (Law 6 proved: old length gate is completely blind).
  - `bytecode-context.prototype.sh --diff`: **`VERDICT DIFF` (exit 1)** with `createBigRegistry: DIFF -- changed: ctx(105->107),...` on ALL 5 Nodes (`nocell(210->212)` on v26/v27; `nocell=-` on v22/v24; `reg(24->22)`), while `touchAll` (`829`) and `hotRead` (`18`) read `SAME`.
  - A/A twin: `VERDICT SAME` (exit 0) on all 5 Nodes.
  - Comment-only edit (`r2-after-comment.mjs`): `VERDICT SAME` (exit 0) on all 5 Nodes.
  - Empty parse (`nonExistentL12Fn`): `VERDICT NO-VERDICT` (exit 2) on all 5 Nodes.

---

## R3 -- NoCell hazard (`PASS` across all 5 local Nodes)
- **Kill rule:** Passed on all 5 local Nodes (`logs/R0-R4-*.log`).
- **REPORTED results (2 runs per side, Darwin arm64):**
  - On `v26.3.1` (`len=44|44`), `v26.8.2` (`len=44|44`), and `v27.0.0-alpha.0.1.0` (`len=41|41`): crossing `--function-context-cells-max-size=2` (`makeCounter` `ctx 2 -> 3`) causes `writePair` (which writes a double `x * 0.25` and non-Smi `x + 0x40000001`) to keep the **exact same bytecode length** (`44|44` on v26, `41|41` on v27) while jumping **`nocell(0->2)` (`distinct=2 slots=0:2;0:3`)** -> **`VERDICT DIFF` (exit 1)**.
  - On `v22.23.5` and `v24.22.3`: `nocell` reads **`"-"`** (with `NOTE`, never `0`), `makeCounter` still catches `ctx(2->3)` (`VERDICT DIFF`, exit 1), and `writePair` reads `SAME` (`nocell=-`).
  - A/A twin: `VERDICT SAME` (exit 0) on all 5 Nodes.
- **V8 citations & wording:** `src/objects/contexts.tq:24-44`, `src/ast/scopes.cc:2897-2903`, `src/interpreter/bytecode-array-builder.cc:857-875, 1138-1147`, commits `cd4911e5a4`, `b592a780a0` (CL `6508809`), `ff8e29918d` (CL `6563614`), `d6094333ab` (CL `6580319`), `974c6b14a4` (CL `7510870`). Worded strictly as a static boxing **HAZARD ("a double or non-Smi write here may box a HeapNumber")**, never an allocation count.

---

## R4 -- Determinism (`PASS` across all 5 local Nodes)
- **Kill rule:** Passed on all 5 local Nodes (`logs/R0-R4-*.log`).
- **REPORTED results (all 5 Nodes: 10 runs x 5 Nodes = 50 runs):**
  - `--runs 10` on `r4-det.mjs` (`detFactory,hotStep,maybeLazy`): **0 drift** across all 10 runs on every Node (`detFactory len=70 ctx=4 reg=4`, `hotStep len=52 ctx=0 reg=1`, `maybeLazy len=18 ctx=0 reg=1`; `nocell=8,2,1` on v26/v27, `nocell=-` on v22/v24).
  - Varied warm-up tier-up (`r4-det.mjs` 5 iters Ignition vs `r4-hot.mjs` 200,000 iters Maglev/TurboFan): **`VERDICT SAME` (exit 0)** on all 5 Nodes.
  - One-side lazy (`r4-det.mjs` vs `r4-skiplazy.mjs` on `maybeLazy`): **`VERDICT NO-VERDICT` (exit 2)** on all 5 Nodes.
  - `--v8-flags "--no-lazy-feedback-allocation"`: **identical counts on every column** across all 5 Nodes (proving counts come strictly from Ignition bytecode generation).

---

## R5 -- Real-code rung (`PASS 23/23` on Node `v26.8.2`, with honest c6 note on R5.2)
- **Frozen pre-run expectations:** `logs/R5-realcode-expect.tsv` (SHA-256 `6e1277d5bb81a7964d73f7a0c97f278133c29b86c2108ba4bf72c0df43328f47`, untouched since freeze).
- **REPORTED log:** `logs/R5-realcode-v26.8.2.log` (`2026-11-29T00:39:32Z`, Darwin arm64, PRELIMINARY `load1 4.44`, Node `v26.8.2` / V8 `14.6.202.34-node.28`, `WORKDIR /tmp/lite-utils-l12-r5.BH3UcG`, 2 runs/side): **`R5 SUMMARY: pass=23 fail=0`**.
  - `R5.1a` (`LiteSignal` `F-b224-1`, `645f4b6` vs `fa1bae4`): `createRegistry` `DIFF` **`ctx(118->123)`** (`len 2181->2211`, `nocell 174->182`, `reg 47->47`), matching `LiteSignal/LEDGER.md:674` (`118 -> 123`, context length `120 -> 125`).
  - `R5.1b`: untouched hot functions `executeEffect` (`450`, `reg=16`), `pullComputed` (`79`, `reg=4`), `peekComputed` (`82`, `reg=4`) -> **`VERDICT SAME` (exit 0)**.
  - `R5.1c`: `flushEffects` `len(442->456), nocell(9->10)` with `reg` unchanged (`18->18`); `effectTail` `len(25->46)`.
  - `R5.1d`: private cross-check via `LiteSignal/.handoff/research/createScope/bcdiff2.mjs` reports exact 15 changed functions + 2 added (`unpinScope`, `unpinOwn`), matching `LiteSignal/LEDGER.md:682`. (`LiteSignal/.handoff/b228/bcdiff/summary.txt` is absent on disk.)
  - `R5.2` (`LiteSignal` `#81(e)` `flushEffects` R0a): **`len(442->470)` (+28 B exact match), `reg(18->19)` (+1 register), wide `Star r16+` count `5 -> 11`** (captured in `/tmp/lite-utils-l12-r5.BH3UcG/r5-2-out/raw/`). **Honest c6 discrepancy:** frozen `R5-realcode-expect.tsv` predicted `reg(15->16)` from LEDGER `#81(e)`'s `r15 -> r16` note; live bytecode showed `flushEffects` has 16 named locals + 2 temp registers (`Register count 18`), so adding `const g` spilled a named local from `r15 -> r16` (doubling wide `Star r16+` from `5` to `11`) while total `Register count` rose `18 -> 19` (whereas R0c `flushCur` kept `Register count 18 -> 18`).
  - `R5.3` (`LiteLogLogN` B2, `0a690bac..52dae445`): untouched `has,add,delete,min,max` (`452,838,899,56,56`, `ctx=0, nocell=0`) -> **`VERDICT SAME`**; edited `_bmpNextGEQ` (`411->363`, `reg=16`) and `_bmpPrevLEQ` (`373->332`, `reg=15`) -> **`VERDICT DIFF` len only (`ctx=0, nocell=0`)**.
  - `R5.4` (`LiteArena` B3, `fe8d7d53..84fa705f`): untouched `despawn,isAlive,spawn,setFlags,hasFlags,clearFlags` (`215,40,93,48,68,50`, `ctx=0, nocell=0`) -> **`VERDICT SAME`**; edited `joinN` (`420->435`, `reg=23`) -> **`VERDICT DIFF` len only (`ctx=0, nocell=0`)**.

---

## R6 -- Surface sketch & shipped compatibility (`PASS` offline + live `cmp`)
- **Kill rule:** Passed (shipped `bytecode-budget.sh` is untouched and byte-identical on both offline and live S-6 runs).
- **REPORTED logs:**
  - Offline `--self-test --fixtures`: `logs/R6-s6-selftest-cmp.log` (`2026-11-29T00:13:22Z`, Darwin arm64, 0 real Node spawns, 2 runs `cmp -s`): **`CMP_IDENTICAL=PASS` (`self-test: 93 check(s) ok`)**.
  - Live `driver.mjs` gate: `logs/R6-s6-live-cmp.log` (`2026-11-29T00:36:32Z`, Darwin arm64, PRELIMINARY `load1 3.51`, Node `v26.8.2` / V8 `14.6.202.34-node.28`, `WORKDIR /tmp/lite-utils-l12-r6-live.GBOjMz`, 2 runs `cmp -s`): **`CMP_IDENTICAL=PASS` (`VERDICT WITHIN`, `add=6`, `mid=211`)**.
- **Surface sketch:** Full CLI, verdict line, exit codes, `-h` text, `"-"` vs `NO-VERDICT`, and `Q-L12-*` open questions documented in `RESEARCH.md`.
