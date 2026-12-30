# LiteUtils ROADMAP

> Plain bash scripts that answer one V8 question about a hot path, BEFORE vs AFTER, with a fail-closed verdict.
> For a client who wants to run one script and read the answer, without wiring lite-leak / lite-gc-profiler /
> lite-perf-gate into a test suite.

Status: adopted 2026-11-02 (maintainer accepted every item below; the Phase 7 shape was adopted 2026-11-04 as D-4).
1.0.0 RELEASED 2026-11-12: commit 0894b0b, tag v1.0.0, npm `@zakkster/lite-utils` 1.0.0 (D-3).
1.1.0 RELEASED 2026-11-22: commit 65e500c, tag v1.1.0, npm `@zakkster/lite-utils` 1.1.0 (alloc-per-op, minor 1).
1.1.1 RELEASED 2026-11-23: commit 6643647, tag v1.1.1, npm `@zakkster/lite-utils` 1.1.1 (the maintenance patch, post-1.0
minors item 2).
1.1.2 RELEASED 2026-11-24 (17:09Z): commit 37efd97, tag v1.1.2, npm latest 1.1.2
(b102; the 1.1.2 patch: G-A the allocation-diff --zero null control, Q-ADZ-NC (a); G-B alloc-per-op test rows;
G-C the deopt-diff T11 SIGPIPE fix).
1.2.0 RELEASED 2026-11-27: commit 8ae0c6c, tag v1.2.0, npm latest 1.2.0 (shape-diff, minor 2; b103 spec + plans,
b104-b120 code / docs, b117 real-code pass, b121 release; T-1 / T-2 deferred to the class-window patch by Q-B119-T1 (a), now 1.3.1 by Q-REL-ORDER (a)).
1.2.1 RELEASED 2026-11-28: commit 4ba780b, tag v1.2.1, npm latest 1.2.1 (the drift patch, Q-REL-ORDER (a); b123 code
7dabf05: ic-diff IC state `H`, allocation-diff `(interleaved)` young GCs).
1.3.0 RELEASED 2026-11-30: commit 7bbc65d, tag v1.3.0, npm latest 1.3.0 (code-size-diff, the csd-130 program,
Q-REL-ORDER (a)).
1.3.1 RELEASED 2026-12-02: commit ef7e500, tag v1.3.1, npm latest 1.3.1 (shape-diff class-window T-1, the cw-131
program, Q-REL-ORDER (a)).
1.3.2 RELEASED 2026-12-03: commit f2d04b7, tag v1.3.2, npm latest 1.3.2 (inlining-budget-diff F-V1, the fv1-132
program).
1.4.0 RELEASED 2026-12-05: commit 5732c51, tag v1.4.0, npm latest 1.4.0 (import-audit, the ia-140 program).
1.4.1 RELEASED 2026-12-06 (release step prepared by S27; the maintainer tags v1.4.1 on the commit that carries this
line and publishes npm 1.4.1): the post-1.4.0 patch: the B7-canary-markers reason flake, mechanism CONFIRMED and fixed
(95dad83, C-B7RACE / LEDGER #183), and the qa gap rows (C-QAGAPS). LEDGER #184, a drain-reason NO-VERDICT on the
self-test check C1/TRUST on the fixed code (one macOS CI leg, test-only, fail-closed), shipped OPEN (Q-S27-C1TRUST (a)).
1.4.2 RELEASED 2026-12-06 (release step prepared by lanes round 2 lane R; the maintainer tags v1.4.2 on the commit
that carries this line and publishes npm 1.4.2): the lanes round 1 patch: LEDGER #184 fixed by naming the kill
(19523bd, Q-LRB-FIX (a)): the check took 60.3 s, its --timeout 60 bound, so it was the #183 mechanism at the bound;
the drain reason now adds `, killed at the <T>s bound` or `, killed outside the watchdog`; the host stall cause stays
a host fact. Plus test-only FILLERS rows (3b3fccb).
1.4.3 RELEASED 2026-12-06 (release step prepared by lanes round 4 lane R; the maintainer tags v1.4.3 on the commit
that carries this line and publishes npm 1.4.3): the lanes round 3 patch for the two flake families of the 1.4.2
push CI (run 47614117063). The import-audit self-test re-runs a stub check once when a drain cat is killed at the
60s bound (7da3c45, Q-LR3C-F1 (a), LEDGER #214; a real audit still reads NO-VERDICT naming the kill), and the
alloc-per-op-fixb A-B7 gate row runs inside the --n 100000 band (test only, LEDGER #215). The stall cause stays a
host fact (not reproduced locally).
1.5.0 RELEASED 2026-12-09 (release step prepared by rel-150; the maintainer tags v1.5.0 on the commit that carries
this line and publishes npm 1.5.0): suite-run, the tenth command (post-1.0 item 6, L6), a runner over the seven
driver-pair tools, with the fixes of its 2026-12-08 audit (19189d7, 02f5d92, aa213aa, 5ad23bd, fd5e719) and of its
two hosted-CI reds on aa213aa (c5222eb: the A17vi control row, the self-test reap). QM-2 (a): the import-audit
audit fixes ship as 1.5.1.
1.5.1 RELEASED 2026-12-11 (release step prepared by rel-151; the maintainer tags v1.5.1 on the commit that carries
this line and publishes npm 1.5.1): the import-audit audit fixes (QM-2 (a)): the CLI refusals and run-loop count
(IA-B1, d630dbe), the driver holes and the end-marker EAGAIN cause (IA-B2, 8d1d20c) with their documented limits
(IA-B3, 88fcde6), and a narrower `--timeout` race in the suite-run `--self-test` (sr-j04, 950fcda).
1.5.2 RELEASED 2026-12-11 (release step prepared by rel-152; the maintainer tags v1.5.2 on the commit that carries this
line and publishes npm 1.5.2): the allocation-diff fh2 S1-DELTA patch (51185b6; Q-S1-VER (a): it fixes a false
NO-VERDICT, no new flag): a GC that lands between the guard's last profiler stop and the exit fence can be accepted with
one REPORTED line (LEDGER #138 H2, (j)); a fork()ed child's guard writes no fd-3 count while its IPC channel is open
(Q-S1-FORK (a)).
1.6.0 RELEASED 2026-12-13 (release step prepared by rel-160; the maintainer tags v1.6.0 on the commit that carries this
line and publishes npm 1.6.0): the L12 bytecode-context minor: `bytecode-budget --context` / `--slots`, report mode
(90e69dc) and `--diff` (584f6bd), with the `s>` position-marker fix (e66cf61); plus L9 G1 (71bdc2a: deopt-diff reads
the marking-dependent-code lines, parser only, and is NO-VERDICT on one it cannot trust) and the shape-diff refusal of
`--disallow-developer-only-features` (98c368a, F-DEVFLAG).
1.7.0 RELEASED 2026-12-24 (release step prepared by lu-main-2; the maintainer tags v1.7.0 on the commit that carries
this line and publishes npm 1.7.0): the L9 deopt-dependent minor: deopt-diff counts dependent-code invalidations in its
verdict (b798610; gates 512d977, docs 173dd85), and deopt-diff and bytecode-budget refuse forged function names
(9d411a3; LEDGER #251, #253).
1.8.0 RELEASED 2026-12-25 (release step prepared by lu-main-2; the maintainer tags v1.8.0 on the commit that carries
this line and publishes npm 1.8.0): the heap-count-diff minor (LEDGER #232), with the function-name fixes of shape-diff,
inlining-budget-diff, ic-diff and code-size-diff (LEDGER #258, #259, #261) and `allocation-diff --ablate` (L3 G1,
LEDGER #260). The order "L12, then L9", then heap-count-diff is the maintainer's (2026-12-10; it amended
Q-HCD-SLOT (a)).
1.9.0 RELEASED 2026-12-28 (release step prepared by lu-main-2; the maintainer tags v1.9.0 on the commit that carries
this line and publishes npm 1.9.0): the ir-diff minor (L8, LEDGER #233), with the name fixes of inlining-budget-diff
(LEDGER #265, #270), the lone-window rule of alloc-per-op (#269) and the moved-code fix of ic-diff (#271).
L3 G2, `deopt-diff --ablate`, is in [Unreleased] after 1.9.0 (LEDGER #276). Next, in the maintainer's order: L11 --d8
(.handoff/w1227/d8-g1), then L10 feedback-diff. The guard fix F-H1
is CLOSED per Q-FH1-VERDICT (a) (2026-12-10): pure H1 (count = g + 1, no line after gcn) has no natural sighting in 4332
CI tuples; the 4 count = g + 1 sightings read H2 or H1 + an uncounted after-copy GC, not separated (the fh2-sandwich
research, Q-FH1-H2 (b), is DONE; its S1-DELTA fix shipped in 1.5.2); H3d open (Q-FH1-B100 (b)). See LEDGER #138 (h).
Baseline: `7f0ba7b initial commit` (one file, `inlining-budget-diff.sh`).

## 0. Scope

- This repo holds shell scripts plus their tests, and one node CLI (alloc-per-op, since 1.1.0). No lite-leak, lite-gc-profiler or lite-perf-gate
  integration. Tests are `node:test` suites in the style of LiteSignal `test/94-inlining-budget-diff.test.mjs`.
- Each shipped script is ONE self-contained file a client can copy and run (`bash`, POSIX awk, `node`,
  optional `git`). Shared code exists only at authoring time (see S-2).
- The suite library packages stay the rigorous route; these scripts are the quick route and say so in
  their usage text.

## 1. Why this works (the template every script follows)

`inlining-budget-diff.sh` was adopted because of its skeleton, not because of inlining:

1. BEFORE vs AFTER on ONE node binary (driver mode, git-ref mode, frozen-file mode).
2. Normalize the trace (addresses, node ids, frequencies, timings), then compare as a MULTISET
   (`sort | uniq -c`, never `sort -u`): one site -> two sites is a DIFF.
3. Null control: runs 2..N of each side must match run 1, else NO-VERDICT. Applied per question: in allocation-diff
   `--zero` it compares young 0 vs young >= 1 per run (1.1.2, Q-ADZ-NC (a)); young in every run with differing
   counts or kinds is NONZERO, exit 1.
4. Guard: a run with no evidence about the named function is NO-VERDICT, never "identical".
5. Fail closed: exit 0 SAME, 1 DIFF, 2 NO-VERDICT; any unplanned failure (rc 0 included) is 2, never 1.
6. A `--self-test` on canned trace text through the SAME awk programs, plus a node:test wrapper whose
   mutants (one exact edit of a copy) must turn the self-test red.
7. Verdict vs report: the verdict is gated; budget / tier / count tables are REPORTED and never move it.

A candidate script that cannot follow 1-5 (e.g. anything timed in ms) is a different product and does not
belong here.

## 2. Settled decisions (binding for every agent)

- S-1 Four new scripts, not nine. Ranking (build order): bytecode-budget, deopt-diff, allocation-diff,
  ic-diff. tiering-diff folds into deopt-diff; map/hidden-class diff folds into ic-diff; warmup-cost is
  dropped as a timing script; escape-analysis and ArrayBuffer-count are deferred (section 5).
  2026-11-25, Q-B103-S1AMEND (a): map / hidden-class diff: shape-diff's since 1.2.0 (Q-SD-ICDIFF (a), Q-SD-KEEP (a));
  ic-diff never shipped a map section.
- S-2 Shared code: authored once in `lib/*.sh` fragments (D-2, 2026-11-02: split into as many
  fragments as byte-identity needs -- six in Phase 1 (prologue, msdiff, common, args, modes,
  nullctl), plus v8limits, v8probe and stage in Phase 2; the count is not fixed -- so generated
  scripts stay byte-identical; a consuming package may either COPY a generated script or take
  LiteUtils as a devDependency);
  each shipped script is GENERATED by `build.sh`
  (expands `# @include lib/<file>.sh` marker lines in `src/<name>.sh` into `<name>.sh` at the repo root).
  The generated file is committed. A test fails when any shipped script differs from a fresh build.
  Shipped scripts never `source` anything at run time.
  Node tool (Q-AP-LAYOUT (a), since 1.1.0): the node CLI is authored in `src/alloc-per-op.mjs` and copied BYTE FOR
  BYTE to the root `alloc-per-op.mjs` by `build.sh` (an allowlist of one file; no `@include` expansion; the refusals
  are listed in `build.sh`'s header and the 9417eea commit message); the root is committed, a test fails on drift, and it
  imports `node:` modules only. A client may copy that one file.
- S-3 What goes in lib: arg parsing helpers, `die` / `say` / `usage`, the fail-closed EXIT trap,
  `worst()`, `multiset()` + `MSDIFF_AWK`, the frozen-"before" refusal (`refuse_live` and helpers),
  `sha8`, `devino`, driver / ref / file mode plumbing, the null-control loop. Each script keeps its own
  normalizer awk, guard awk and report.
- S-4 Order of work: lock current behavior with tests BEFORE refactoring (Phase 0), then extract the lib
  (Phase 1) with the Phase 0 tests as the oracle; the regenerated `inlining-budget-diff.sh` must pass the
  same self-test and mutants unchanged.
- S-5 Tiers (suite verification tiers):
  - DETERMINISTIC (in `npm test`): every `--self-test` (alloc-per-op's included: its verdict rows clean / box / C1 / C2 /
    refusal / old / nlo, Q-AP-TIER (a); numeric constants FROZEN by S-A36, read set and driver re-frozen by S-A51 (CI run 44945969102): REPORTED tier, not a gate here), every mutant row, the build-drift test, the
    bytecode-budget live check (S-6), and the `--allow-natives-syntax` control pairs (S-8).
  - STATISTICAL: real before/after comparisons of inlining / deopt / IC / allocation on a user driver
    (tier-up timing dependent). Never in `npm test`. Run under
    `node ~/.claude/hooks/quiet-lock.mjs run "LiteUtils <what>" -- <script> ...`.
  - REPORTED: every budget / tier / count table a script prints.
  - Statistical host: none. Statistical claims in this repo are REPORTED only.
- S-6 bytecode-budget is DETERMINISTIC: bytecode length does not depend on tier-up timing. It may gate
  (`--max fn=N`). Expectations record the node version; a run on a different node version is NO-VERDICT,
  never FAIL. A function never compiled (lazy) is NO-VERDICT.
- S-7 allocation-diff claims GC EVENT COUNTS only (young-generation collections inside a marked
  steady-state window), never bytes. Window must start after warm-up.
- S-8 Live controls: each script gets one must-DIFF and one must-SAME driver pair that use
  `--allow-natives-syntax` (`%PrepareFunctionForOptimization`, `%OptimizeFunctionOnNextCall`,
  `%NeverOptimizeFunction`) to force tier-up at a fixed point, so the pair is deterministic and runs in
  `npm test`. A control that is not reproducible over 20 local runs is moved out of `npm test` and
  recorded as STATISTICAL.
  Status (code-size-diff, csd-130, 1.3.0): `test/code-size-diff-live.test.mjs` runs the TF / MG / SP lanes
  (A/A + ctrl-vs-diff each) on node 22.23.5 / 24.22.3 / the running node. EXACT where `live/repro.txt` has same=20 and
  marker=20; elsewhere codes only (C-4). The native list above is illustrative (C-9): the MG lane forces Maglev with
  `%OptimizeMaglevOnNextCall`, not `%OptimizeFunctionOnNextCall`; MG on node 22 (Maglev off) is the expected NO-VERDICT
  naming maglev (repro.txt same=20, marker=0: not EXACT by the frozen rule; the lane asserts that NO-VERDICT form).
  The lanes use no `%NeverOptimizeFunction` (C-6): a driver that calls it reads NO-VERDICT.
- S-9 Real-trace fixtures: alongside hand-written canned text, each self-test also runs on traces captured
  from node v26.8.2 (`test/fixtures/<script>/node-26.8.2/`), with the node version and capture command in a
  README beside them.
  Status (code-size-diff, csd-130, 1.3.0): no `--fixtures` flag (`--self-test` takes no other argument).
  `test/code-size-diff-fixtures.test.mjs` replays 18 v26.8.2 `--log-code` traces (`test/fixtures/code-size-diff/node-26.8.2/`,
  node version and capture command in its PROVENANCE.txt) through the built root with `replay-node.sh`, a fake node.
  Status (ic-diff + allocation-diff, neon-1209): no `--fixtures` flag. `test/ic-diff-fixtures.test.mjs` (15 tests) replays
  6 v26.8.2 traces (`test/fixtures/ic-diff/node-26.8.2/`) and `test/allocation-diff-fixtures.test.mjs` (13 tests) replays
  6 v26.8.2 runs (`test/fixtures/allocation-diff/node-26.8.2/`), each through the built root with its own `replay-node.sh`,
  a fake node; node version and capture command in each PROVENANCE.txt.
- S-10 ASCII-only sources and docs (U+00D7 and U+00B5 excepted). MIT (c) Zahary Shinikchiev.
- S-11 LiteSignal keeps a vendored copy of `inlining-budget-diff.sh`; LiteUtils is the source of truth.
  LiteSignal pins it by sha256 in a test (the maintainer coordinates the LiteSignal side).
- S-12 (maintainer 2026-11-02) LiteUtils is exempt from the torture.mjs law; gates = each script's
  --self-test (+ --fixtures), npm test, cmp frozen 7f0ba7b. alloc-per-op.mjs is covered by this exemption too
  (Q-AP-TORTURE (a)); its gate is `node alloc-per-op.mjs --self-test` (CI, untimed) plus the engine, CLI and LiteBisect-shape
  tests.

## 3. Phases

Each phase = planner pass -> coder batch(es) + helper tests -> reviewer -> qa, per the suite pipeline.

### Phase 0 -- scaffold + lock current behavior (cheap win)
- `package.json` (no dependencies; `scripts.test` (2026-11-04, b27 u2: spec on stdout, the death reporter on stderr; 2026-11-05, b38 Q-TT1 -> b39 Q-TT2: 60 min per test -> b93 Q-B93-TT (a): 120 min per test, which node 22 applies per test file) =
  `node --test --test-timeout=7200000 --test-reporter=spec --test-reporter-destination=stdout --test-reporter=./test/death-reporter.mjs --test-reporter-destination=stderr 'test/*.test.mjs'`;
  `engines.node` >= 22), `LICENSE`, `CHANGELOG.md` ([Unreleased]), `.gitignore` (`/.handoff/`,
  `node_modules/`, `/audit/` (D-4)).
- Port LiteSignal `test/94-inlining-budget-diff.test.mjs` to `test/inlining-budget-diff.test.mjs`, pointed at
  `../inlining-budget-diff.sh`: self-test passes with the exact CHECKS count, unmodified copy outside the
  repo passes, every mutant row turns it red.
- Stop gate: `npm test` green; every mutant row red against its mutant; revert check (each mutant row FAILS
  if its anchor edit is removed).

### Phase 1 -- lib/common.sh + build.sh + drift test
- Move the S-3 helpers into `lib/common.sh`; `src/inlining-budget-diff.sh` includes it; `build.sh`
  regenerates `inlining-budget-diff.sh`.
- `test/build.test.mjs`: build into a temp dir, every shipped script byte-equal to the committed one;
  a mutant (edit lib without rebuilding) must fail it.
- Stop gate: Phase 0 tests pass unchanged on the regenerated script (same CHECKS count, same mutants);
  `bash -n` on every generated file; shellcheck if installed (REPORTED when absent).

### Phase 2 -- bytecode-budget.sh (first new script) -- DONE 2026-11-02 (group 2b qa APPROVED)
- Extract `BYTECODE_AWK` + the `--print-bytecode` probe from inlining-budget-diff.
- Modes: report (lengths + every V8 limit crossed: 30 small, 75 heapnum, 460 TF single-inline,
  100 Maglev max, Maglev eager cutoff) and gate (`--max fn=N[,fn=N]`; exit 0 within, 1 over,
  2 NO-VERDICT). Also BEFORE/AFTER mode on the same driver/ref/file plumbing.
- Uses `--print-bytecode-filter=<fn>` to keep output small; limits read from `node --v8-options`
  (same `LIMITS_AWK`), node-26 defaults with a NOTE when absent.
- Guard: fn never compiled -> NO-VERDICT; fn name matched exactly (`read` never matches `read.set`).
- Tests: self-test on canned + real fixtures (S-9), mutants, and a live deterministic gate on a bundled
  tiny driver (S-6).

### Phase 3 -- deopt-diff.sh -- shipped in 1.0.0 (the group status lines below are history)
- Status 2026-11-03: G1 + G2 DONE 2026-11-02 (verdict core; ref + file modes; qa APPROVED); G3 DONE 2026-11-03
  (REPORTED tier section per --fn; B1-B4 APPROVED, no qa; commits dc02285 + d22a330); G4 open (B0 fixtures
  done, commit 5ecd79a; B1-B4 open). Status 2026-11-04: unchanged; external-audit fixes to this script
  landed in 12fa753 (ext-audit group A; not a phase group).
- `--trace-deopt-verbose` + `--trace-opt` (+ `--no-concurrent-recompilation` by default, as inline diff).
- Verdict lines: function + deopt reason + deopt kind (eager / lazy / soft) + compile unit; addresses,
  bytecode offsets and pc offsets normalized. Multiset compare; null control; guard.
- REPORTED section (absorbs tiering-diff): compiles per function per tier (Maglev / TurboFan / OSR),
  optimize -> deopt -> re-optimize cycles per function, "ops until TurboFan" when the driver prints
  markers (absorbs the useful part of warmup-cost, counted in ops, not ms).
- Controls (S-8): a driver that deopts on a type change after `%OptimizeFunctionOnNextCall` (must DIFF
  against the monomorphic driver) and an identical pair (must SAME).

### Phase 4 -- allocation-diff.sh -- shipped in 1.0.0 (the group status lines below are history)
- Status 2026-11-04: G1 B1-B3 DONE and committed, no qa: B1 (records + judge + run_side; 2ed1c33), B1g
  (guard counter; a5fe5d5), B2 (self-test 72 checks, full -h, default --runs 5 per MD-31; 8d0001e), B2h
  (unreadable --out DIR/raw refused before any spawn; 8070907), B3 (test file, self-test pinned at 73;
  93906aa). B4 (CHANGELOG entry) open; G2 (ref / file modes) and G3 (live controls + fixtures) open.
- `--trace-gc` with fixed `--max-semi-space-size` (and `--min-semi-space-size`), driver prints
  `@@LITE-MARK start` / `@@LITE-MARK end` on stdout around the steady-state window (same stream as the GC
  trace, so order holds). Count Scavenge / Mark-Compact lines inside the window.
- Verdict: BEFORE count vs AFTER count (SAME / DIFF), and a gate mode `--zero` (any young-gen collection
  in the window in every run -> 1; young in some runs only -> NO-VERDICT, 1.1.2). Missing markers -> NO-VERDICT.
- Docs state S-7 plainly: counts, not bytes; a cold window over-reports.
- Controls: an allocating loop (must be > 0) and a zero-alloc loop (must be 0) at fixed N.

### Phase 5 -- ic-diff.sh -- shipped in 1.0.0 (the group status lines below are history)
- Status 2026-11-04: G1 B1-B4 DONE and committed, no qa: B1 (records + judge + run_side; ea8ef48), B2
  (self-test 64 checks + full -h; 127d991), B3 (test file, self-test pinned at 64; 6a58644), B4
  (CHANGELOG entries; 1fc4128). G2 (ref / file modes), G3 (REPORTED sections), G4 (natives control
  pair + fixtures) open.
- TASK 0 (coder, before any plan): probe node v26.8.2 for `--log-ic` output lines and format; record a
  sample as a fixture. If V8 no longer logs IC transitions in a parseable form, the phase stops and the
  maintainer decides (record in NEXT.md).
- Verdict: per function + call site, the final IC state (0 / 1 / P / N / megamorphic) as a multiset.

### Phase 6 -- docs (after the Phase 7 audit fixes; D-4) -- shipped in 1.0.0
- README per the suite blueprint (LiteSepforge spine, adapted: one section per script with usage, verdict,
  tier, controls), `llms.txt`, CHANGELOG entries. Each claim tagged with its tier (S-5).
- Publish shape (D-1): package.json `files[]` / `bin` / `repository`, drop `"private"`; a test pins
  `npm pack --dry-run --json` to the exact shipped file list. README written for a senior developer
  who has never seen the suite: requirements (bash >= 3.2, POSIX awk, node), the three run modes,
  exit codes, and how to copy one script vs install the package.

### Phase 7 -- rolling audit, per script, BEFORE Phase 6 (D-4, maintainer 2026-11-04; was "After Phase 6") -- DONE
- Done for 1.0.0: the per-script audits (2026-11-04, 2026-11-07, 2026-11-09) and their fixes; the cross-script
  review (2026-11-10); the two-model final review with its cross-check (2026-11-11; fix groups F-A..F-E, plus
  F-F / F-G found while landing them); Phase 6; the confirmation pass; then the release.
- Order: each script is audited as soon as it is AUDIT-READY, while the others are still being coded.
  Code only until 1.0.0: no adoption anywhere (consumers such as lite-signal audit the scripts; they do
  not gate on them). Then audit fixes -> Phase 6 docs -> a confirmation pass (every reproduction.mjs
  re-run on the release candidate) -> 1.0.0.
- AUDIT-READY <script> = every planned group for it DONE (engine review APPROVED; qa where its plan has
  one), no DEFERRED or LEAD fix for it without a DONE group (D-4a, D-4b), every RULED fix for it landed,
  no FAIL-OPEN for it open in NEXT.md "Open blockers / leads" or a PLAN CURRENT LEAD, npm test green,
  and committed by the maintainer. The burst that gets there writes `AUDIT-READY <script> <commit>
  <sha256/8 of the root script>` in NEXT.md; the orchestrator then pings the maintainer,
  who starts that script's audit.
- Auditors: the maintainer, lite-signal (the scripts it chose), the maintainer's reviewers, the
  orchestrator (triage), and one fresh agent reviewer per script with NO plan or review history (only
  the script, its tests, -h and real node runs). Once all five are through, one cross-script reviewer:
  flags, exit codes, refusal wording, header lines, the shared lib/ use.
- Format (the maintainer's practice): gitignored `audit/<YYYY-MM-DD>-<script>/FINDINGS.md` +
  `reproduction.mjs`, pinned in its header to the commit + sha256/8 audited. A chain, append-only:
  the first reviewer audits; each next one reads everything before it, CONFIRMS or REJECTS every
  finding (a rejection carries its own reproduction), and adds new findings. Every reviewer proposes a
  fix per finding or endorses an existing proposal. A proposal a reviewer denies STAYS in the file with
  the denial; nothing is deleted.
- Validation: every proposal is measured, not argued -- built as a candidate, then reproduction.mjs
  (the finding must show on the audited build and be gone on the candidate) + full npm test. The
  maintainer rules between the surviving proposals (Q-ids); the winner goes through the normal
  pipeline (coder -> reviewer), and its reproduction becomes a test row that fails on the audited
  build. Re-audit only what changed.
- Q-AUDIT-RUBRIC (maintainer 2026-11-07, addendum): "Rubric by consequence". Decide by what happens when it
  triggers, not how rare it is. (1) A finding that gives a
  wrong verdict is FIXED, unless the fix costs a new design: then refuse cheaply and document. (2) A finding
  that fails closed but is awkward is DOCUMENTED as a known limit. (3) A finding that needs a hostile setup
  is DOCUMENTED under "not a security boundary", and fixed only if a one-line refusal does it. Documented
  findings go to LEDGER section F and the README "Known limits" with their reproduction.
  The reviewer argues each finding's class; the maintainer rules the disputed ones.

### Post-1.0 minors (RULED 2026-11-12, D-5; was "Post-1.0 research leads", maintainer 2026-11-03)
- One small script per minor, each from focused bursts (maintainer 2026-11-10). Order (Q-M-ORDER (a)):
  1. 1.1.0 alloc-per-op: its own tool with `bin: alloc-per-op` (Q-M-SHAPE (a); LiteBisect's
     `test/gates/lu.mjs` resolves it by that stem). Input: the maintainer's untracked prototype
     `alloc-per-op.mjs` (sha256/8 d4386d85). A research burst comes first (new public surface).
     STATUS: SHIPPED 2026-11-22 as 1.1.0 (commit 65e500c, tag v1.1.0, npm 1.1.0). Engine, CLI, root copy,
     package.json bin / files[], CI self-test step, LiteBisect-shape test and docs committed; A4 closed (S-A51,
     CI run 44945969102, 8/8 legs PASS); the Q-M-AUDIT audit (two models + cross-checks) fixed in b93
     (RULINGS-cli-audit.md).
  2. 1.1.1 maintenance patch: after 1.1.0, before 1.2.0 (Q-M-PATCH (a); versioned 1.1.1 by Q-PATCH-NAME (a),
     maintainer 2026-11-22). No new surface.
     STATUS: RELEASED 2026-11-23 (commit 6643647, tag v1.1.1, npm 1.1.1): fixes 727e315 / ccd531f, tests 9acc7d4 /
     feb9210, docs 5173e8e.
     Items 3-7 follow Q-M-ORDER2 (a) (maintainer 2026-11-23); the 2026-11-12 order (import-audit first, shape-diff last)
     is history.
  3. 1.2.0 shape-diff (L2 below): research gate MET, Q-SD-* 9/9 RULED 2026-11-23;
     RELEASED 2026-11-27 (commit 8ae0c6c, tag v1.2.0, npm 1.2.0).
     Release order after 1.2.0 (Q-REL-ORDER (a), maintainer 2026-11-27): 1.2.1 drift patch, then 1.3.0
     code-size-diff, then 1.3.1 class-window, then 1.4.0 import-audit.
     1.2.1 drift patch (b123; no new surface): ic-diff accepts IC state `H` (HOMOMORPHIC, V8 15.6 / node 27;
     Q-B123-H (a)); allocation-diff counts `Scavenge (interleaved)` / `Minor Mark-Sweep (interleaved)` as young
     (V8 12.4 / 13.6; Q-B123-GCSET (a)). Found by the known-answer corpus (b122 F-B122-1 / F-B122-2; LEDGER #156,
     #157). RELEASED 2026-11-28 (commit 4ba780b, tag v1.2.1, npm 1.2.1; gate 4741 tests, 4724 pass, 0 fail,
     17 skip).
     1.3.0 code-size-diff (csd-130 program, Q-REL-ORDER (a)): RELEASED 2026-11-30 (commit 7bbc65d, tag v1.3.0, npm
     1.3.0; gate 4924 tests, 4906 pass, 0 fail, 18 skip; mocks corpus 157/157).
     1.3.1 class-window (was "1.2.1": class identity for T-1 / T-2 from V8 source spans; intake
     .handoff/research/post-1.0/class-window/INTAKE-1.2.1.md): research drop + recheck before any planner; after
     1.3.0 (Q-CW-SLOT (a), renumbered by Q-REL-ORDER (a)).
     1.3.1 RELEASED 2026-12-02 (commit ef7e500, tag v1.3.1, npm 1.3.1; gate 4991 tests, 4973 pass, 0 fail, 18 skip;
     mocks corpus 158/158).
     Status (cw-131): T-1 only. The 1.3.1 engine ports prototype 35402176 (R3 re-closed after the cw-r3f fix round,
     LEDGER #172; the shipped paragraph is in README / llms.txt / CHANGELOG [1.3.1]). T-2 (the forged
     location, a NON-target class with fields) is declined for 1.3.1 (LEDGER #171) and goes to research cw-r4.
     Research drop research/class-window/ (RESEARCH.md section 12 is binding; LEDGER #170).
     1.3.2 F-V1 patch (fv1-132; inlining-budget-diff maglev probe + anon callee column, LEDGER #173): code committed
     (B1 75320f3, B2 2ec09a1; qa + docs 9d63869).
     1.3.2 RELEASED 2026-12-03 (commit f2d04b7, tag v1.3.2, npm 1.3.2; gate 5016 tests, 4995 pass, 1 fail, 20 skip:
     the fail is the test/spawn-cap.test.mjs SE row (the test helper's own test), ENOTCONN for EPIPE, test-only,
     ruled Q-REL132-ENOTCONN (a); mocks corpus 158/158).
     1.4.0 import-audit (ia-140, bursts S1-S23): RELEASED 2026-12-05 (commit 5732c51, tag v1.4.0, npm 1.4.0; gate =
     tree ad98226 + the 6 release-step files: 5789 tests, 5769 pass, 0 fail, 20 skip, 2081 s, host QUIET at start;
     mocks corpus 244/244).
     1.4.1 patch (bursts S25-S27; LEDGER #183 fix 95dad83, C-QAGAPS rows 8d53ab2 + 04c8a98): release step prepared
     2026-12-06 by S27 (gate = tree 04c8a98 + the 7 release-step files: 5822 tests, 5802 pass, 0 fail, 20 skip,
     2170 s, host PRELIMINARY at start; mocks corpus 244/244); tag / push / publish by the maintainer. LEDGER #184
     (C1/TRUST drain-reason NO-VERDICT, one macOS CI leg on 95dad83) shipped OPEN (Q-S27-C1TRUST (a)).
     1.4.2 patch (lanes round 1, 2026-12-06): LEDGER #184 fixed by naming the kill (19523bd, Q-LRB-FIX (a); lane B
     P0: the check took 60.3 s = its bound, not about 4.8 s); test-only FILLERS rows (3b3fccb, lane E); LEDGER
     #185-#213 and the "How to add an entry" section (docs fold); release step prepared 2026-12-06 by lanes round 2
     lane R (gate = tree 409e509 + the 7 release-step files: 5839 tests, 5819 pass, 0 fail, 20 skip, 2176 s, host
     QUIET at start; mocks corpus 244/244); tag / push / publish by the maintainer.
     1.4.3 patch (lanes round 3 lane C, 2026-12-06): the two flake families of the 1.4.2 push CI (run 47614117063):
     import-audit --self-test re-runs a stub check once on a drain cat killed at the 60s bound (7da3c45, Q-LR3C-F1 (a),
     LEDGER #214) and the alloc-per-op-fixb A-B7 row margin (test only, LEDGER #215); docs fold and release step
     prepared 2026-12-06 by lanes round 4 lane R (gate = tree 46e60c9 + the 10 pre-gate release-step files: 5892 tests,
     5872 pass, 0 fail, 20 skip, 2158 s, host PRELIMINARY at start; 47 of the tests are repo-only rows of the unshipped
     1.5.0 suite-run B1 core, 44 in test/suite-run-g1.test.mjs and 3 in test/audit-g0.test.mjs; mocks corpus 244/244);
     tag / push / publish by the maintainer.
     Standing check (Q-CW-D1LIST (a), 2026-12-01; per version by Q-LR2R-F5 (a), 2026-12-06): every new V8
     version (major.minor) not in V8AUD, and each ECMAScript edition it ships, re-audits the class-window
     REGEX_KW / HEAD_KW lists against the grammar before the class-window path is
     trusted on it (RESEARCH.md 12.9 R8): a missed operand-taking keyword is a silent wrong division settle.
     Enforced by the audited-V8 list: V8AUD in shape-diff.sh (read by `cw_ident`,
     shape-diff.sh:1431); a V8 version (major.minor) not in it reads NO-VERDICT "class-window not audited for V8
     <x.y>". To add a version: (1) re-audit REGEX_KW / HEAD_KW against the grammar of that V8 and its ECMAScript
     edition; (2) capture the span cells and run the class-window self-test on a node of that version; (3) add it to
     V8AUD in src with a self-test row that fails without it.
     Research capture (Q-REL-CI (a)): one workflow_dispatch-only GitHub workflow runs the research drops'
     self-tests + probes on ubuntu-latest, node 22 / 24 / 26; `npm test` does not change. Written in b124:
     `.github/workflows/research-capture.yml` (code-size-diff + import-audit, plus bytecode-context by Q-L12-CI
     (a); class-window is an input `drop` choice, with the tracked `research/class-window/` self-test and probes
     (cw-131 G1; run 46762529671 on b788916, success)); the maintainer triggered it on 2026-11-28 (run 46087278472)
     and 2026-11-29 (run 46214935427), both success.
     Retired 2026-12-05 (ia-140): the import-audit lanes (all five, incl. the two -mawk lanes) and the `drop:
     import-audit` choice left the workflow after the first green 8-leg ci.yml run with G2-G4 (47401302988); the
     root's --self-test under mawk moved into ci.yml / nightly.yml.
     Release blockers added 2026-11-26 (maintainer: "Yes, add to roadmap"), from the real-project pass on
     LiteSignal (b112, evidence .handoff/b112/real-signal/HANDBACK.md), fixed before 1.2.0 ships:
     - F1 (wrong verdict): it reports instability when one side builds an object literal with a property count
       V8's cache has not seen yet and the other side does not (`ReplaceDescriptors MapCreate`). Growing a
       literal triggers it, and so can unchanged code, depending on what ran first. The createScope and
       snapshot pairs read wrong for this reason.
     - F2 (no verdict): a garbage-collection `map-move` event makes the whole run give no verdict
       (4 of 70 runs).
     - Path-length control (LiteSignal session): one driver copied to two directories with different path
       lengths must read SAME; every A/A so far used one path on both sides.
     Process: Opus cross-check (b113 X-SIG), F1 ruling, engine fix + self-test rows, then the LiteSignal pairs
     P3 / P4d / S1 re-run on the final engine before /release.
     Pre-release real-code test (maintainer 2026-11-26: "Plan one prerelease test on real code, as signal proved
     there can be problems"; plan .handoff/PLAN-RP-1.2.0.md): its own burst after the F1 / F2 fix and the test
     batches, before the docs batch. shape-diff on real commits of LiteSignal, LiteArena, LiteFastBit32, LiteLogLogN
     and LiteYggdrasil (the b70 set): known-DIFF and known-SAME pairs with expectations written before any run, A/A
     (same path and different path lengths) and an injected must-fail per package. Gate: every A/A SAME, every
     must-fail DIFF, 0 open wrong-verdict findings; a wrong verdict means fix + full re-run before /release.
  4. 1.3.0 code-size-diff (L4 below): RELEASED 2026-11-30 (commit 7bbc65d, tag v1.3.0, npm 1.3.0).
  Scope note (maintainer 2026-11-27): its research also covers L8 ir-diff (the final-IR multiset) and decides whether
  the two are one tool with modes or two; brief .handoff/research/post-1.0/BRIEF-code-size-diff-v4.md section E.
  5. 1.4.0 import-audit (L1 below): RELEASED 2026-12-05 (commit 5732c51, tag v1.4.0, npm 1.4.0).
  6. 1.5.0 suite-run (L6 below). Research DONE (lanes round 1, lane D): the suite-run PROPOSAL is RULED (12 / 12
     Q-SR (a), 2026-12-06; addenda A1-A10 bind), with PLAN-G1 / PLAN-G2 in .handoff/research/post-1.0/suite-run/;
     LEAD-5 (the matrix on one ref pair) ships with 1.5.0, LEAD-1 (ref / file modes inside the other tools) stays
     separate.
     Audit before the release (Q-150-AUDIT, maintainer 2026-12-07): a triple audit by three independent auditors
     (Opus, Fable, and neon = Antigravity, the outside agent), in the shape of the earlier audit waves, of both
     import-audit (shipped, 1.4.x: findings go to the next patch) and suite-run (findings are fixed before 1.5.0
     is released).
     State (2026-12-09): the suite-run findings are fixed in commits 19189d7, 02f5d92, aa213aa and 5ad23bd (their
     docs land in the sr-150-fix SR-B4 burst); the import-audit findings follow as 1.5.1 (QM-2 (a), maintainer:
     "shipping 1.5.0 first and the import-audit fixes as 1.5.1").
  7. heap-count-diff (L5 below): KEPT (Q-HCD (a), maintainer 2026-11-22), after 1.5.0 suite-run.
     STATUS: research DONE 2026-12-10 (r-hcd); PROPOSAL-heap-count-diff.md RULED 6 / 6 (a) (Q-HCD-COUNTER / -OSTATS /
     -QO / -COST / -BUILD / -SLOT); claims review APPROVED r3; slot after L12 and L9 (Q-HCD-SLOT amended 2026-12-10);
     plans APPROVED (review r4, .handoff/hcd/plans/PLAN-*-v4.md) and the G3 measure units B-U1a + B-COSTa APPROVED r2
     (2026-12-11); planned in plan-hcd, shipped in 1.8.0;
     count A/B run 2026-12-12, re-ruled Q-HCD-COUNTER (a) "Keep in-process";
     LEDGER #232.
     Its research burst lands the bash 3.2 port (R2-L5-1), a streaming count past the ~512 MiB string-length
     ceiling (readFileSync + JSON.parse, R2-L5-2) and a stated per-run cost before any planner pass.
  ablation-run (L3 below) is not a minor: if ever wanted, a mode of deopt-diff / allocation-diff.
  (L3 status: research DONE, RULED 6 / 6 (a), G0 + G1 plans APPROVED 2026-12-11; see the L3 entry
  below, LEDGER #235.)
  Known-answer corpus (maintainer 2026-11-26, after 1.2.0: "different mock tests - different shape changes, detection,
  same for all scripts. Easily can detect bugs and anyone can run to see"): a set of small runnable programs, each
  with a known answer, covering every tool (bytecode-budget, inlining-budget-diff, deopt-diff, allocation-diff, ic-diff,
  alloc-per-op, shape-diff): per tool, before / after pairs for each change class the tool claims to catch (for
  shape-diff: field add / delete / reorder, elements-kind transitions, Smi -> Double, dictionary mode, literal-size
  cache, map-move under compaction), pairs that must read SAME, A/A controls, and limit cases with their documented
  verdict. One command runs it and prints expected vs got per case, so a user can see what each tool detects and a
  wrong verdict shows up as a failing case. Origin: the b70 / b112 real-project passes found tool bugs the canned
  suite missed. Maintainer 2026-11-26 ("repo only, in package json command, no need to run in test, mocks/ maybe as a
  folder name; small units, easy to be understand by anyone, all kinds of shapes, inlining, etc"): repo-only (NOT in
  files[]); run by its own package.json script, NOT part of `npm test`; folder `mocks/` (name provisional); each case
  a small unit anyone can read; covers every change class of every tool (shapes, inlining, deopts, allocations, ICs,
  bytecode size). Research burst DONE 2026-11-26 (.handoff/PROPOSAL-mocks.md, evidence .handoff/research/mocks/);
  Q-MK-* 15/15 RULED (a) 2026-11-26: built RIGHT AFTER 1.2.0, before 1.3.0 code-size-diff; folder `mocks/`, script
  `npm run mocks`; case.json per case (hand-written; one expected verdict + reason, per-node overrides only where a tool
  documents the variance); `mocks/run.mjs` runner (node, zero deps); limits and guards included; one node per run;
  run by hand and once per /release (a MISMATCH stops the release); each later minor ships its own mocks/<tool>/ cases.
  Path-length A/A control for every tool (b125, LEDGER #158): a byte-identical driver in a short and a long directory
  must read SAME. Corpus cases: shape-diff and inlining-budget-diff `aa-pathlen` (b122), deopt-diff and ic-diff
  `aa-pathlen` + `guard-missing-import` (b125). bytecode-budget, allocation-diff and alloc-per-op read SAME at 37 vs
  136 chars in b125 (REPORTED, one tool call each, v26.8.2) but have no corpus case yet (NEXT.md FILLER); code-size-diff
  ships `aa-pathlen` in its first mocks/code-size-diff/ set (csd-130l), and every later tool ships one with its first
  mocks/<tool>/ set.
- Audit before each minor ships (Q-M-AUDIT (a)): alloc-per-op gets the full two-model audit (Opus +
  Fable, reproduced-only, then a cross-check), because another package's releases gate on it; every
  other minor gets one reviewer + a cross-check. 1.5.0 is audited wider, by Q-150-AUDIT (post-1.0 item 6).
- The L1-L6 notes below (2026-11-03) are leads, the input to each tool's research burst, not plans. Each
  tool starts with a TASK 0 probe on the node of that day (a flag listed by `--v8-options` is not proof
  it works). No timing-based tool here (that is lite-perf-gate's job).
- REPORTED probe facts (node v26.8.2, 2026-11-03, local darwin host, untimed,
  `env -u NODE_OPTIONS`, one run each):
  `--trace-protector-invalidation` works (patching `Array.prototype[Symbol.iterator]` printed
  `Invalidating protector cell ArrayIteratorLookupChain`); `--trace-elements-transitions` works (no
  source position, node-internal arrays mixed in); `--trace-generalization` works (node-internal
  objects mixed in); `--trace-maglev-escape` and `--maglev-escape` are refused (`bad option`)
  because they are not flag names: `--v8-options` lists `--trace-maglev-escape-analysis` and
  `--maglev-escape-analysis`, both accepted (exit 0, output not probed). `--turbo-escape`,
  `--log-code`, `--log-maps`, `--log-maps-details` and `--trace-gc-object-stats` are listed; output
  not probed.
- L1 import-audit.sh (top pick on 2026-11-03; 1.4.0 per Q-M-ORDER2 (a)): what importing a module does to everyone
  else -- globals changed, open timers / handles, import-time allocation, V8 protector cells invalidated. Checks the
  `sideEffects: false` law; the verdict is DETERMINISTIC; young GCs are REPORTED only and never change the verdict
  (GCTIER); light on V8 internals.
- L2 shape-diff.sh: per-site elements-kind and field-representation stability, dictionary-mode
  objects (three sources: `--trace-elements-transitions`, `--trace-generalization`, `--log-maps`; shape-diff owns
  --log-maps (Q-SD-ICDIFF (a); ic-diff never parsed it)). Hard part is attribution (`<unknown>:<unknown>`,
  node-internal noise; likely the ic-diff pc -> code-creation join).
  Lead D-F (UNVERIFIED): a `(+N maps)` line with identical representations (an attribute-only reconfigure) is
  filtered as a no-op; a Deprecate map event probably still catches it. Stated limit D-E: the owner key is
  path-stripped, so two same-named helpers in different files share one key and instability moving between them
  reads SAME (not probed; G-E's twins row backs it).
  Node floor: node >= 22, gated by the TASK 0a A/B (falls back to >= 24 if it reads DIFFER).
- L3 optimization-ablation mode for deopt-diff / allocation-diff (not a new script): run with one
  optimization off (`--no-turbo-escape`, inlining off); indirect answer to the deferred
  escape-analysis item. Probe that the `--no-` forms are accepted.
  STATUS: research DONE 2026-12-10 (r-l3); PROPOSAL-l3-ablation.md RULED 6 / 6 (a) (Q-L3-SHAPE / -VERDICT /
  -INLONLY / -FLAGS / -LIVENESS / -SLOT); claims review APPROVED r3; Q-L3-SLOT's condition (L8 ruled) is met (L8 RULED
  2026-12-10); G0 + G1 plans APPROVED 2026-12-11 (.handoff/plan-l8-l3-l11/plans/PLAN-l3-v3.md); LEDGER #235.
  DONE, shipped in 1.8.0: G1 `allocation-diff --ablate` (#260) and its half of G4 (README, llms.txt, 5 mocks cases).
  DONE, [Unreleased] after 1.9.0: G2 `deopt-diff --ablate` (#276), G3a (`test/ablate-cli.test.mjs`, a fake node)
  and G3b (`test/ablate-live.test.mjs`, live rows; on linux-x64 all ten rows read as expected, #277).
  NEXT: the deopt-diff half of G4. The mocks cases run `--ablate` for allocation-diff only, outside `npm test`.
- L4 optimized-code size diff: machine-code size per function per tier from `--log-code` records;
  reuses ic-diff's code-creation parser.
  C6 real-code rung input (LiteSignal, research/signal/README.md, UNVERIFIED claim of a 2026-11-26 audit):
  `refreshComputed` TurboFan code 2,700 B with one registry vs 3,832 B once a second `createRegistry()` runs, same
  commit: a 1-vs-2-registries driver pair, expectation written before the run.
  Status (c6, 2026-11-28): C6 real-code rung DONE on the frozen prototype (8f6d0b4 / 45375555; 5 packages, 37 frozen
  rows: 29 MATCH, 3 MISMATCH = expectation errors, 5 NO-VERDICT = F-C6-1 Maglev size drift; 0 wrong SAME / DIFF; R6
  not hit; LEDGER #159, #160). The registries pair is 2 vs 3 as briefed (module-level `defaultRegistry`); the true
  1 vs 2 moves `refreshComputed` TurboFan 2828 -> 3752 B (REPORTED, v26.8.2, --runs 5, darwin-arm64, 2026-11-28
  01:27Z; .handoff/research/post-1.0/csd-c6/LiteSignal/SCORE.tsv). The 4 new Q-ids of
  .handoff/PROPOSAL-code-size-diff.md (Q-C6-TIERMISS, Q-C6-OFFTIER, Q-C6-PIN, Q-C6-DRIFT) are ruled (a) (maintainer,
  2026-11-28); planned in csd-130, shipped in 1.3.0. Research item (Q-C6-DRIFT (a)): the F-C6-1 cause (ASLR /
  heap layout; `--no-maglev-build-code-on-background` not yet probed).
- L5 heap object counts by constructor, before vs after: the bytes / retention gap allocation-diff
  leaves (S-7: counts, not bytes). Check overlap with lite-leak first.
  Research input (2026-11-27, untimed probe on v26.8.2, `--expose-gc` + one gc()): `--trace-gc-object-stats` prints
  per-GC JSON on stdout (277 KB for a tiny script; per instance type, e.g. `"key": "live"`, `"type": "field_data"`),
  the input of V8's Heap Stats tool. It counts V8 instance types, not JS constructors: the research burst decides
  whether it can replace or back the constructor count. Reference: .handoff/research/post-1.0/REF-v8-tools.md.
  Note (2026-11-28, LiteSignal Law 7 / #27): `--trace-gc-nvp` prints per-GC records with `promoted`,
  `new_space_survived` and `promotion_ratio` (LiteSignal's report, v26.8.2; not re-run here), which separate die-young
  allocation from survival / promotion. GC-timing dependent: REPORTED only, never a verdict (S-5).
  STATUS: research DONE 2026-12-10 (r-hcd); PROPOSAL-heap-count-diff.md RULED 6 / 6 (a) (Q-HCD-COUNTER / -OSTATS /
  -QO / -COST / -BUILD / -SLOT); claims review APPROVED r3; slot after L12 and L9 (Q-HCD-SLOT amended 2026-12-10);
  plans APPROVED (review r4, .handoff/hcd/plans/PLAN-*-v4.md) and the G3 measure units B-U1a + B-COSTa APPROVED r2
  (2026-12-11); planned in plan-hcd, shipped in 1.8.0;
  count A/B run 2026-12-12, re-ruled Q-HCD-COUNTER (a) "Keep in-process";
  LEDGER #232.
- L6 suite-wide runner: run the shipped bash tools over every package's drivers; store the
  REPORTED tables as a per-package baseline.
- L7 Turbolev default-on readiness (maintainer 2026-11-27: "Yes, add"; a watch item, not a minor). Turbolev = the
  Maglev graph builder feeding the Turboshaft backend in place of TurboFan's frontend. REPORTED (2026-11-27, untimed,
  `--v8-options` only): `--turbolev` / `--turbolev-future` default off and `--turboshaft` default on in v26.8.2 and
  v27.0.0-alpha.0.1.0, so today's "turbo" tier results already come through the Turboshaft backend; Turboshaft phase
  defaults move between nodes (e.g. `--turboshaft-trusted-load-elimination` off in v26.8.2, on in v27-alpha).
  Exposure when a node turns Turbolev on by default: inlining-budget-diff refuses every tier (NO-VERDICT by design,
  Q-RL-TURBO / Q-B62-TL: `--trace-maglev-inlining` would describe TurboFan-tier units); code-size-diff's draft refuses
  the same way (Q-CSD-TL). Other tools: UNVERIFIED (deopt-diff tier markers, ic-diff, shape-diff, bytecode-budget).
  Research input when it is picked up: run each tool with `--turbolev` on today's nodes in a private dir (which inlining
  trace describes a Turbolev compile, what code-kind / tier marker its code objects carry, whether deopt reasons and
  `--log-code` records change), and state per tool what a Turbolev mode would need. First signal: the CI node-latest leg
  (a default flip there turns ibd's live rows NO-VERDICT).
  Validated 2026-12-01 (an outside research note checked by the main session: repo + V8-source agents and one probe
  run under the quiet lock on v22.23.5 / v24.22.3 / v26.8.2 / v26.13.1 / v27.0.0-alpha.0.1.0, REPORTED, host
  PRELIMINARY; .handoff/research/post-1.0/l7-l9-l10-validate/VALIDATION.md): `--turbolev` still default off on v24 /
  v26 / v27a (v22 has no such flag); under `--turbolev` the TurboFan inliner lines vanish and inlining prints as
  Maglev-style `greedy inlining` inside the `(target TURBOFAN_JS)` compile (the code-kind label is shared);
  `--max-turbolev-*` flags exist on v26 / v27a. Not probed: whether `--log-code` tags Turbolev code differently.
  F-V1 (FIXED in 1.3.2, fv1-132: B1 75320f3 anon callee column, B2 2ec09a1 per-binary Maglev probe; Q-FV1-HOW /
  -ANON / -PROBECONC / -LONGNAME; LEDGER #173): on v27a `--trace-maglev-inlining` prints ANSI colour escapes and a
  non-ASCII glyph even to a file, with `[ML:<id>]` / `[TLV:<id>]` prefixes, without `--turbolev`. On v24 (V8 13.6) and
  v27a (V8 15.6) it prints no line for a non-small eager inline, so the maglev tier read SAME while blind; now the
  probe makes it NO-VERDICT (use `--tiers turbo`).
  STATUS: "Researched 2026-12-10 (r-l7, PROPOSAL-l7-turbolev.md): no WRONG verdict with Turbolev visible outside
  deopt-diff's documented 'Not detected' limit (v27a detached-buffer, F-5); ibd / csd refuse (NO-VERDICT), six tools
  RIGHT, alloc-per-op corpus shifts; Turbolev code is indistinguishable by record; csd reads it as [turbo] if
  `--v8-options` ever hides it. First signal: nightly latest leg." Lead F-6 (Q-L7-APVOID (a): lead only, no probe
  now): on v27a alloc-per-op ab-closure-vs-zero DIFF -> NO-VERDICT, 3/3 (lane B VOID every window); mechanism
  unprobed (0 scavenges + incremental Mark-Compacts under Turbolev; pretenured closures?); fail-closed, never WRONG.
  RULED (PROPOSAL section 6): Q-L7-STANCE / -CSDBLIND / -TRIPWIRE / -CORPUS / -L9LINK / -APVOID, all (a); claims
  review r1 + r2 REJECTED, DESIGN items ruled in chat, last fixes applied without an r3 (maintainer's choice).
  Units U-1 (nightly-only Q-L7-TRIPWIRE row + must-fail control) and U-2 (csd "Not detected" docs line) wait for
  the maintainer's word. Still a watch item, not a minor. LEDGER #238.
- L8 ir-diff (folded into the 1.3.0 code-size-diff research, maintainer 2026-11-27): the final Turboshaft IR of a target
  fn (`--trace-turbo-graph --trace-turbo-filter=<fn>`, stdout, works on stock node 22 and 26) as a multiset of
  AllocCall (operand-resolved size key, Q-L8-ALLOCKEY (a)), DeoptimizeIf[reason], Call[target] and write barriers,
  BEFORE vs AFTER. REPORTED (2026-11-27, untimed,
  v26.8.2, one run): in the final phase (`V8.TFTurboshaftSpecialRPOScheduling`) a non-escaping temporary has 0
  Allocate, an escaping one 2 (the whole trace has 20 / 69 hits: cut the final phase only); guards print as
  `DeoptimizeIf(#41, #29)[negated, WrongMap, ...]`. Reopens the deferred escape-analysis item (section 5). The open
  points of that day (banner per V8 version, node-id normalization, A/A, Call / write-barrier shapes) are closed by G0
  and G1; x64: REPORTED, one hosted capture (LEDGER #233). Routes (REF-v8-tools.md Part 2): `--log-code-disassemble`
  works on release node (size / safepoint data in v8.log); `--trace-turbo` JSON gives source positions per IR node
  (which expression). `stack slots = N` from `--print-opt-code --code-comments` is CPU-specific (register file): a
  `--platform-arch` pin, as code-size-diff D1. The research decides one tool with modes or two.
  csd-v4 (research/code-size-diff/RESEARCH.md G1): the final IR carries 0 `Allocate` ops on every node tried; an
  allocation is a `Call [Code:Allocate]`, so ir-diff counts that call form, never a bare Allocate op. First customer:
  LiteSignal (research/signal/README.md section 5): a per-function allocation count to back or replace its
  heap-bracket allocation gates (flake classes 13, 14, 17), e.g. the `watch` effect body before / after WATCH-F.
  STATUS: research DONE 2026-12-10 (r-l8); PROPOSAL-l8-ir-diff.md RULED 8 / 8 (a) (Q-L8-BANNER / -ALLOCKEY /
  -CALLKEY / -WBKEY / -V22 / -WARMUP / -FORGE / -X64); claims review APPROVED r3. Allocation key (Q-L8-ALLOCKEY (a)):
  the operand-resolved `AllocCall <builtin> size=<N|dyn>`, "folded allocation groups and their bytes, never
  objects" (the printed `Call [Code:Allocate]` is blind to folded additions); the L8 text above now
  says AllocCall (it said "multiset of Allocate" before 2026-12-10). Banner (Q-L8-BANNER (a)): the structural
  anchor plus a per-major allowlist (v22
  `V8.TFTurboshaftRecreateSchedule`; v24 / v26 / v27 `V8.TFTurboshaftSpecialRPOScheduling`); an unknown banner is
  NO-VERDICT naming the banner; a major with no row is refused, exit 2, after the version read (Q-L8P-MAJOR (a)). G0 +
  G1 plans APPROVED 2026-12-11 (.handoff/plan-l8-l3-l11/plans/PLAN-l8-v3.md); its TASK 0 = Q-L8-WARMUP natives-free
  dispatch check (fold note: natives-free dispatch and --no-concurrent-recompilation, 6 nodes, K=10; reopens WARMUP if
  it drifts or reads 0 units); optional real-code rung first (r-l8 NEXT (1)); LEDGER #233.
  STATUS: built and tested 2026-12-26, shipped in 1.9.0.
- L9 deopt-diff dependent-code invalidation: `[marking dependent code ...]` (no bailout line) was a documented "Not
  detected" of deopt-diff. A deopt-diff minor / patch item after 1.2.1: probe its grammar on 22-27, attribute it to the
  target, A/A, must-fail.
  Validated 2026-12-01 (VALIDATION.md, as L7; 5 runs per node): the line prints on all 5 nodes as `[marking dependent
  code 0x.. <Code KIND> (0x.. <SharedFunctionInfo name>) (opt id N) for deoptimization, reason: <phrase>]`, 0 bailout
  lines between markers on v24+. The reason is a spaced phrase (v24+ `dependent prototype chain changed`, `dependent
  field type constness changed`; v22 only `code dependencies`); KIND is v22 `TURBOFAN`, v24+ `MAGLEV` / `TURBOFAN_JS`
  (one line per code object); the opt id differs between builds (strip it). Printed to stdout by
  Deoptimizer::TraceMarkForDeoptimization under `--trace-deopt` (glue / tear risk as `[bailout`, LEDGER #93(d)). A code
  object is marked once, so one mutation per process per dependency group; group names move between V8 versions
  (kContextCellChangedGroup, kEmptyContextExtensionGroup): probe them per node.
  STATUS: research 2026-12-02 (.handoff/PROPOSAL-deopt-dependent.md), 13 Q-L9-* RULED (a); plans APPROVED 2026-12-10
  (plan-l9, then the plan-l9b DELTA, r3; .handoff/l9-deopt-dependent/). G1 (71bdc2a, the parser only: NO-VERDICT on a
  marking line it cannot trust) shipped in 1.6.0; G2 to G4 (b798610, 9d411a3, 512d977, 173dd85) shipped in 1.7.0.
- L10 feedback-diff (lead) and tier-diff (lead). feedback-diff: the FeedbackVector V8 prints at Maglev compile
  (`--print-maglev-code`, node >= 24; prints nothing on 22): BinaryOp / CompareOp / Call feedback, `is in object`,
  `is double`, Map[N] instance size -- blind spots of ic-diff and shape-diff. `--print-opt-code-filter` does NOT filter
  it (v26.8.2 printed four functions, 281 KB): own name selection (the T-1 / N8 identity problem). Better input:
  `--log-feedback-vector` (v8.log records with the SFI name, node 22 and 26; format trap: 6 fields where V8's reader
  expects 9 -- REF-v8-tools.md Part 2). tier-diff: tier path, OSR and `[delaying optimization ...]` counts are
  warm-up / concurrency dependent: STATISTICAL until research shows a
  deterministic setup. Threshold flags (`--invocation-count-for-maglev=N`, `--no-turbofan`) are tuning flags every tool
  already accepts in `--v8-flags`: a docs recipe, never a verdict on raw counts.
  Validated 2026-12-01 (VALIDATION.md, as L7): `--log-feedback-vector` records DO carry per-slot feedback on release
  nodes (`slot #0 BinaryOp BinaryOp:SignedSmall` at invocation 402, `BinaryOp:Number` at 802, v26.8.2): snapshots when
  logged, not the final state. The invocation count runs into the printed address (no separator), and v22's layout
  differs from v24+. `--logfile` needs `--no-logfile-per-isolate` (else isolate-<addr>-<pid>-<name>.log);
  `--trace-opt-filter` does not exist (rc 9 on every node; real filters: `--maglev-print-filter` v24+,
  `--maglev-filter`, `--print-opt-code-filter`, `--turbo-filter`); `--print-maglev-code` printed `slot #` lines on v24 /
  v26 but none on v27a (UNVERIFIED why): probe per node. `[delaying optimization of <fn>, IC changed]` prints on v24+
  only, mostly for Node internals (name selection needed).
  STATUS: research DONE 2026-12-10 (r-l10); PROPOSAL-l10-feedback-tier.md RULED (a): Q-L10-SHAPE / -ABSENT /
  -TIERCLASS / -TIER / -ORDER / -REALCODE; claims review (in-session reviewer) r1 6 LITERAL + r2 1 LITERAL, fixed.
  SUPERSEDED above (r-l10 FILLER (a), PROPOSAL sections 1-2): the "first creation" wording of the L10 VALIDATION
  (`--log-feedback-vector` is a per-optimizing-compile snapshot; the code address joins it to --log-code) and the
  `--print-maglev-code` route. tier-diff: no tool, a "Reading tier-up" docs recipe (Q-L10-TIER (a));
  --no-concurrent-recompilation is the deterministic A/A setup (target --trace-opt / --trace-deopt / --trace-osr
  sequence, addresses / times / opt ids normalized, identical 8 / 8 on every node, T-2; 3-6 distinct of 20 with
  concurrent recompilation ON, the node default, T-1); T-1..T-7 in LEDGER #234 (e).
  Next: one real-code rung before the planner pass (Q-L10-REALCODE (a)); LEDGER #234.
- L11 pointer-compressed lane (lead, b125 from LiteSignal research/signal/README.md section 2): stock node runs
  without pointer compression (32-bit Smi payloads; a pointer-compressed build has 31-bit Smis), so a cost that exists
  only on Chrome / Electron (e.g. LiteSignal LEDGER #34: 12 B per int32 counter write outside the 31-bit Smi range) is
  invisible to allocation-diff, alloc-per-op and ir-diff. Lead: a `--d8 <path>` runner mode (a
  jsvu-built d8 with pointer compression), its own A/A and must-fail rows. Maintainer 2026-11-28 (relayed by the
  LiteSignal session): "Add L11, research later" -- a lead after 1.3.0 code-size-diff; a research burst comes first;
  every jsvu download needs the maintainer's OK each time, none is pre-approved. No current verdict is wrong.
  STATUS: researched 2026-12-10 (r-l11), RULED 5 / 5 (a) (PROPOSAL-l11-ptr-compr.md: Q-L11-D8RUN / -SCOPE /
  -IDENTITY / -GUARD / -CI); allocation-diff --d8 G0 + G1 plans APPROVED 2026-12-11
  (.handoff/plan-l8-l3-l11/plans/PLAN-l11-v2.md); claims review r3 REJECTED 1 LITERAL, fix applied verbatim, closed by
  text (not re-reviewed); LEDGER #236 / #237.
  DONE, [Unreleased] after 1.9.0: G1a, the front part of `--d8` (it checks the d8 binary, then always NO-VERDICT; in no
  help text yet). NEXT: G1b (the measured run), then G2 and G3.
- L12 bytecode context report (lead, 2026-11-28, from LiteSignal LEDGER #70 / #81 / #34; maintainer "yes, record";
  triage .handoff/research/post-1.0/REVIEW-signal-inputs-2.md): a `bytecode-budget.sh` mode reporting, per function,
  the context size (`CreateFunctionContext`), the count of `*ContextSlotNoCell` stores (a context slot without a cell;
  a double write there may box) and `Register count`, from the `--print-bytecode` stream the tool already reads.
  DETERMINISTIC (S-6). It sees #70 (a cold closure grew a function context by 2 slots and shifted slot indices in 63
  functions, byte lengths unchanged), which the length verdict cannot. Counts, not slot operands (one added context
  variable shifts every index). The `NoCell` opcode family is present on V8 14.6 / 15.6 (node v26.3.1, v26.8.2, v27)
  and absent on V8 12.4 / 13.6 (node v22, v24): REPORTED, the research drop's runs on 5 nodes
  (.handoff/PROPOSAL-bytecode-context.md section 4, R0). CI capture run 46214935427 (section 10) shows the same on
  Linux x64 for V8 12.4, 13.6 and 14.6 (node v22.23.5, v24.22.3, v26.13.1); it had no V8 15.6 leg. Where a node lacks
  the family the column reads `-` plus one NOTE line, never 0. On 12.4 / 13.6 a capability that reads present is
  NO-VERDICT, and so is a function whose body holds a NoCell store without it. A minor; its slot and rulings are in
  .handoff/PROPOSAL-bytecode-context.md section 9.
  STATUS: planned + ruled 2026-12-02 (.handoff/l12-plan/, SPEC.md; Q-L12P-* (a)); DELTA plans APPROVED 2026-12-10
  (plan-l12); Q-L12R-* ruled (SPEC A3); shipped in 1.6.0. Commits:
  f304ee4 (mode-off parity vs frozen v1.5.1), eaad668 (must-fail controls for the parity file), 4e8198b (G1: context
  parse core, self-test only), 15771f8 (ci: --self-test with mawk first), b78834c (test: no git auto-maintenance in the
  parity fixture), 90e69dc (G2a: `--context` / `--slots`, report mode), 584f6bd (G2b: `--context --diff`), d3e1564 (G3:
  47 mutants), ccfcd36 (G5: recorded real code), 65f1726 (G6: eight mock cases), e66cf61 (fix: the `s>` position
  marker), 22c9bea (G7: docs).
- L13 grammar fuzzing + metamorphic oracles (research lead, maintainer "Add it to the ROADMAP" 2026-12-01, from the
  LiteAbGate research reading list: Zeller et al. "The Fuzzing Book" (Grammars, Mutation Analysis); Hughes "How to
  Specify It!"; McKeeman "Differential Testing for Software"; cargo-mutants DESIGN.md; Petrovic et al. "Practical
  Mutation Testing at Scale"). Test-side only: no new runtime or dev dependency (no fast-check / Stryker / Jazzer:
  they target JS, the tools are bash + awk), `node:test` with a hand-written seeded PRNG. Three rungs, in order:
  1. class-window grammar fuzz: a test-only generator of near-valid ESM around `class` headers (regex vs division
     contexts, operand-taking keywords before `/`, LS / PS, templates); V8's own logged class span is the
     differential oracle; every case reads the right span or refuses, never a wrong one (0 WRONG, as C.2).
  2. metamorphic laws for shape-diff / code-size-diff: identity (A vs A -> SAME), A / B swap symmetry, and
     "corruption never helps" (CRLF, a stray or duplicated `v8-version` row, a truncated row, an injected line never
     turns NO-VERDICT into SAME).
  3. V8 trace-row fuzz: field mutation / duplication / U+2028 / number perturbation of `map-create`,
     `code-source-info`, `script-source` rows; property: no SAME on a corrupted log (fail closed).
  Side items: record the cargo-mutants outcome taxonomy (caught / missed / timeout / unviable) in mutant runners
  (a "timeout" class would have named the capSync orphan-awk hang); an offline awk operator-swap generator in a
  scratch copy to find survivors to hand-author (research tooling, never shipped).
  Tiers: fixed seeds in `npm test` are DETERMINISTIC (a flake there is a bug); fresh seeds run only in research.
  After 1.3.1 ships; never folded into a 1.3.1 burst (memory last-round-no-scope-creep). A research burst first
  (intake + ladder + kill rules); never copy V8 / test262 / Fuzzilli code.
  STATUS: research burst done 2026-12-09, PROPOSAL-l13-fuzzing.md ruled 7 / 7 (a); G2 (00bc0f8), PORTPIN (978f8c4)
  and G1 (11fbdf1) landed (l13-tests). Lead (Q-L13-LSPS (a)): the LS / PS-in-string refusal is a known limit and a
  class-window usefulness lead for a later minor. LEDGER #239-#241.

## 4. Known drift to fix

- LiteSignal `bench/inlining-budget-diff.sh` lacks two fixes that this repo has:
  line 149 `cn = ""` reset on `Budget used:`; line 719 `eval "$1=\$v"` -> `printf -v "$1" '%s' "$v"`.
  FIXED 2026-11-02 by the maintainer: LiteSignal `bench/inlining-budget-diff.sh` is byte-identical to this
  repo's copy (checked with `diff -q`). The sha256 pin test (S-11) is still LiteSignal's to add.

## 5. Deferred / dropped

- warmup-cost as ms timing: dropped (STATISTICAL, noisy for one-shot use; lite-perf-gate's job). Its
  useful part is "ops until TurboFan" in deopt-diff.
- escape-analysis / virtual objects: deferred; no stable user-land trace on release node builds.
- ArrayBuffer / memory-layout count: deferred; secondary for signal paths.

## 6. Open maintainer decisions

- D-1 ANSWERED 2026-11-02: BOTH. Published to npm as `@zakkster/lite-utils` AND usable straight from a
  public git repo (copy a script, or `npm i -D` the git URL). Audience: senior developers outside the
  suite, so the README must stand alone. Consequences (Phase 6): drop `"private": true`; `files[]` =
  the generated root scripts + README.md + LICENSE + CHANGELOG.md + llms.txt (not src/, lib/, test/,
  build.sh); a `bin` entry per script; `repository` / `homepage` / `keywords`; `npm pack --dry-run`
  lists exactly that set. Publishing and making the repo public stay the maintainer's.
- D-2 ANSWERED 2026-11-02: keep the lib split into fragments (six at Phase 1; see S-2).
- D-3 ANSWERED 2026-11-02: no early release. 1.0.0 ships only after Phases 3-7
  (was 0.1.0; maintainer 2026-11-03; Phase 7 audit added 2026-11-03); every consuming module needs
  all five scripts (inlining-budget-diff + the four S-1 ones). RELEASED 2026-11-12 as 1.0.0 (0894b0b, tag
  v1.0.0) once Phases 3-7 were done; the maintainer ruled HOLD-RELEASE D-3 removed in b78 (Q-B78-HOLD).
- D-4 ANSWERED 2026-11-04: rolling audit. Phase 7 moves BEFORE Phase 6: each script is audited as soon
  as it is AUDIT-READY (orchestrator pings the maintainer), in the maintainer's chained FINDINGS.md +
  reproduction.mjs format; every fix proposal is kept and measured by reproduction. Code only until
  1.0.0, no adoption anywhere. Shape: Phase 7 above.
- D-4a ANSWERED 2026-11-04: bytecode-budget and inlining-budget-diff go to audit "After their fixes land",
  not now. inlining-budget-diff: its ext-audit hardening is DEFERRED (MD-32) with no group planned, so it
  cannot become AUDIT-READY until a planner pass scopes an inlining-budget-diff hardening group (B1-class
  node lookup, CDPATH, `./-driver`, report.txt), scheduled after B-four (same idioms).
- D-4b ANSWERED 2026-11-04 ("Wait for B-stage"; "Yes, wait for MD-46 too"): bytecode-budget is
  AUDIT-READY only after the ext-audit B-four batch (MD-36..38, MD-40, MD-42/43, MD-44/45), B-stage (the
  lib/stage.sh STAGE_DRIVER decoy, a recorded FAIL-OPEN; it also gates deopt-diff) and a group for the
  MD-46 --v8-flags denylist LEAD are all APPROVED and committed. Any open LEAD for a script blocks it.
  MD-46 DONE 2026-11-05 (commit 2016586, with b403d05): the --v8-flags runtime allowlist is in all four tools.
  Known limit (maintainer ruling, burst 37, "Record as known"): the allowlist checks a numeric value's FORM only
  (MD-58), so `--max-inlined-bytecode-size=NaN` passes and real node exits 9 on every run; the tool fails closed
  later as NO-VERDICT. Burst 37 also settled Q-H1 (the -h refusal sentence now says "at the latest after one
  --v8-options read") and CI-LINUX (the 6 ubuntu CI rows were BSD-userland oracle assumptions; fixed, and
  confirmed by the first fully green CI run, 42130164758 on aecb40f: all 8 legs, macOS + ubuntu x node 26.8.2 /
  26 / 22 / 24).
- D-5 ANSWERED 2026-11-12: the post-1.0 minors plan, in the maintainer's words: "The order above,
  alloc-per-op as its own command, a full two-model audit for alloc-per-op only and lighter checks for the
  rest, the 1.0.x patch after 1.1.0, before it" -> Q-M-ORDER (a), Q-M-SHAPE (a), Q-M-AUDIT (a), Q-M-PATCH (a)
  (read as "after 1.1.0, before 1.2.0"; confirmed by Q-B79-PATCH, b79). Shape: section 3, "Post-1.0 minors".
- D-6 ANSWERED 2026-11-22 (after the 1.1.0 release): Q-PATCH-NAME (a), in the maintainer's words "Yes, 1.1.1": the
  post-1.1.0 maintenance patch is versioned 1.1.1. Q-HCD (a) (b95, chosen option "Keep at slot 6"): heap-count-diff
  stays a minor, after 1.4.0 suite-run and before shape-diff (superseded by Q-M-ORDER2 (a), maintainer 2026-11-23: now
  item 7, after 1.5.0 suite-run; shape-diff is 1.2.0); its research burst lands R2-L5-1, R2-L5-2 and a stated
  per-run cost first. Shape: section 3, "Post-1.0 minors", items 2 and 7.
