# Research: `import-audit` (ROADMAP L1, target 1.4.0) -- v2 DRAFT

Status: research drop v2, DRAFT (round ia-r2; prototype + self-checking probes + one runner + mutant table; not a
shipped script). Phase D ran 2026-12-01 (ia-r2 part 3) at prototype `75498358`, once per step, host QUIET: 5-node matrix
23/23 (2.5), real code 64/64 with 0 findings (2.6), final-sha mutants 70/70 killed (3.5), inventory column filled (3.6).
DRAFT until the separate Claude recheck (Q-REL-R2 (a)) and the Linux capture (R7, UNCONFIRMED).
The 17 `Q-IA-*` ids of v1 are RULED (a) (2026-11-27, section 4.1, verbatim). Three ids were ruled in the ia-r2 burst
(section 4.3). The five ids drafted in section 4.4 and seven new recheck ids were RULED (a) on 2026-12-01T07:09Z, and
Q-IA-STATICS-ACCESSOR (b) at 08:29Z (section 4.3, verbatim).
ia-r2-fix (2026-12-01, section 7) answers the recheck (`rc/RECHECK-import-audit.md`, NEEDS-FIX (DESIGN)): blockers 1-16
fixed or ruled. The shas and gate numbers in this header and in sections 1-3 and 5 are the reviewed `75498358` drop
unless a line says ia-r2-fix; the fix-sha Phase D re-run at prototype `7437e3c3` passed (D1 23/23, D2 64/64, D4 98/98 killed; section 7.6).
Unit ia-process (2026-12-01, section 8) adds `process` to LAZY_GLOBALS (Q-IA-STATICS-PROCESS (a), 10:02Z) with a named
exclusion list of three process members (Q-IA-STATICS-PROCESS-EXCL (a), 23:26Z, raised by its CHECK FIRST); prototype
`7437e3c3` -> `341b0f92`; its Phase D re-run: section 8.6.
Unit ia-r2-fix2 (2026-12-02, section 8.7) applies the three LITERAL blockers of the re-recheck (RECHECK2 17-19):
prototype `341b0f92` -> `797aa224`; its Phase D re-run: section 8.7.

Current state (all sha256/8):
- prototype `research/import-audit/import-audit.prototype.sh` `75498358` (v1 `9cc77b5a`)
- runner `research/import-audit/probes/run-probes.sh` `5b4298ac` (v1 `02a6720d`); `probes/check-premises.mjs`
  `673ca4b6`; `probes/attacks/run-attacks.sh` `96f124b9`; `probes/assert/run-assert.sh` `012a5c65`
- mutant table `research/import-audit/probes/mutants/MUTANTS.tsv` `22a47cf2` (70 mutants; `mutate.awk` `52a4f7ec`,
  `run-mutants.sh` `58e61663`)
- expectations: CASES rev 6 `.handoff/evidence/import-audit/r2/U2-C6-CASES-EXPECT-rev6.tsv` `7672c3e0` (frozen
  2026-12-01T04:34:45Z, `U2-C6-CASES-SHA-rev6.txt`)

Provenance of the current gate numbers: batch U2-C6 b2, 2026-12-01T05:03:03Z-05:06:45Z, `darwin-arm64`,
`/bin/bash 3.2.57`, BSD awk, BSD grep (versions recorded in `r2/A-baseline.txt`, Phase A; not re-recorded in U2-C6 b2), primary node `v26.8.2` (`V8 14.6.202.34-node.28`, `/opt/homebrew/bin/node`),
run under `quiet-lock.mjs run`, lock host line "quiet-lock: host QUIET (load1 1.87, baseline 1.34, 12 cores)"
(`r2/U2-C6-b2-batch.log` line 1). One run per gate. 4 env vars unset at startup (`NODE_OPTIONS`, `NODE_V8_COVERAGE`, `NODE_COMPILE_CACHE`,
`NODE_REDIRECT_WARNINGS`); `NODE` is also stripped on the audit / version / canary spawns (PROBE_ENV), not on the `--v8-options` read.
Path shorthand: `r2/` = `.handoff/evidence/import-audit/r2/` (local, gitignored); `v1ev/` =
`.handoff/evidence/import-audit/` (v1 evidence); `fin/` = `.handoff/ia-r2-finish/`; `fx/` = `.handoff/evidence/import-audit/r2fix/` (ia-r2-fix); `px/` = `.handoff/evidence/import-audit/process/` (ia-process); `rc/` =
`.handoff/research/post-1.0/import-audit/` (the recheck and its reviews).

Node binaries (verbatim `--version` / V8, `r2/U2-C6-b2-5node.log` lines starting `== node`):
- `v22.23.5` (`12.4.254.21-node.57`) -- `.handoff/nodes/v22.23.5/x/node-v22.23.5-darwin-arm64/bin/node`
- `v24.22.3` (`13.6.233.17-node.63`) -- `.handoff/nodes/v24.22.3/x/node-v24.22.3-darwin-arm64/bin/node`
- `v26.3.1` (`14.6.202.34-node.20`) -- `/usr/local/bin/node`
- `v26.8.2` (`14.6.202.34-node.28`, primary) -- `/opt/homebrew/bin/node`
- `v27.0.0-alpha.0.1.0` (`15.6.75.50-node.11`) --
  `.handoff/nodes/v27.0.0-alpha.0.1.0/x/node-v27.0.0-alpha.0.1.0-darwin-arm64/bin/node`

Tiers used below: DETERMINISTIC (verdicts, record sets, counts of rows / mutants), REPORTED (sizes, walk counts,
young-GC counts, wall times), PRELIMINARY (added when the lock's host line was not QUIET). No STATISTICAL claim is
made. v1 numbers appear only as "v1 (9cc77b5a) reported" with their v1 log path; none is re-claimed.

> **Coverage gap (UNCONFIRMED):** v2 ran on `darwin-arm64` only. v2 on Linux x64 (GNU grep for the NUL-key row,
> the Linux `script -qec` PTY row, mawk) is **UNCONFIRMED** until the maintainer dispatches research-capture on the
> v2 drop (rung R7, section 5).

---

## 0. Changes vs v1 (prototype `9cc77b5a`, RESEARCH.md `728b16a2`)

v1 is git HEAD `research/import-audit/RESEARCH.md` (`728b16a2`) and prototype `9cc77b5a`; the v1 prototype and
`probes/` are frozen in `r2/frozen-v1/` (68 files, shas in `r2/FROZEN-V1.txt`, HEAD `f4bb16b`, 04:49:28Z). Every
"fails on v1" run used that frozen copy from a private dir. v1's section 6 (the assessment review changes, which overrode v1
sections 0-5) is folded into this document; no layering is left: where v1 and its section 6 differed, this text
states the corrected fact once.

### 0.1 Who built v2
- Phases A-C3 (partial, no hand-back): Antigravity (Google DeepMind), stopped when it ran out of quota (~05:18Z,
  2026-11-30). Its state was snapshotted to `fin/frozen-antigravity/` (shas `fin/FROZEN-ANTIGRAVITY.txt`).
- A Claude Code session (orchestrator and subagents, model `claude-opus-5-5`) checked that partial build
  (`fin/CHECK.md`: REJECTED, 8 blockers, all closed in Unit 2), then finished C1-C6 (batches U2-A, U2-B, U2-C4,
  U2-C5, U2-C45b, U2-C6) and the untimed Phase D prep (U3-D-prep). Batch reports: `fin/REPORT-U2-*.md`,
  `fin/REPORT-U3-D-prep.md`; hand-back `.handoff/import-audit-selfrun-r2/HANDBACK.md`.
- This v2 text: batch U3-E-draft (`claude-opus-5-5`), no node run.

### 0.2 Retractions of v1 claims
1. **"Immune" (v1 section 0, "Primordial tamper resistance") is withdrawn.** binswap.mjs (swaps `fs.writeSync`, then
   `syncBuiltinESMExports()`) and exitrw.mjs (an 'exit' listener truncates fd 3 / fd 1 and writes a clean `B`, `R ok`
   and both markers) read CLEAN on v1 (`v1ev/REVIEW-U2-ia.md`, B1). Bound primordials do resist Map / Reflect /
   iterator patches; they do not make the audit unforgeable. v2 states the threat model of Q-IA-TRUST (a):
   "accidental side effects only; a hostile in-process module can always forge its own audit" (-h "Threat model").
2. **The v1 file / pipe / PTY A/A ("15/15 CLEAN across all 5 Nodes x {file, pipe, PTY}", v1 2.3 B4 and Q-IA-NOISE /
   Q-IA-NODEFLOOR evidence) was zero-evidence.** In v1 the child's stdout and stderr were always files (prototype
   `9cc77b5a` :399), so those rows could not differ by construction. The real caller-dependent channel was stdin:
   stdin.mjs (`void process.stdin`) read DIRTY `H PipeWrap x1` with a piped stdin and CLEAN with `</dev/null` (B2).
   v2 runs node with `</dev/null`; rows `B2-stdin-pipe-vs-null` and `attack-stdin-*` pin equal verdicts. v2 has no
   empty-module stdout-PTY A/A row (gap, section 3.6).
3. **"31/31 killed, 0 survived" (v1 3.4) stood without the 4 reviewer survivors.** Four of six independent reviewer
   mutants survived both `--self-test` and run-probes on v1: MB2 (`--runs 1` accepted), MB3 (duplicate `R ok`
   accepted), MJ1 (attribute check removed), MJ2 (Function / Promise dropped from PROTOS). The v1 "attribute edits"
   and Function / Promise claims had no row. v2 re-applies all four on v2 and kills them by named rows (section 3.5).
   v1's 31 mutant definitions were not saved as scripts; v2 re-defines every mutant in `probes/mutants/MUTANTS.tsv`.
4. **Rung statuses that rested on 1-3 are reworded** (section 1.1): v1 R2 "PASS" leaned on "immune"; v1 R4 "PASS on 5
   nodes" leaned on the zero-evidence A/A; v1 Q-IA-INTAKE (a) cited "31/31 mutants" as green.
5. **v1 reversed the draft's "unref is DIRTY by design" silently.** The draft design
   (`.handoff/research/post-1.0/BRIEF-import-audit-v1.md:57`, `.handoff/research/post-1.0/RESEARCH.md:63`) reported an
   unref'd Timeout on purpose; v1 dropped it because `getActiveResourcesInfo()` omits unref'd timers, and its
   Q-IA-HANDLES option (b) said async_hooks needs `clearTimeout` patching or accepts false DIRTY -- a false premise (an
   init hook that keeps Timeout resources and checks `!res._destroyed` / `res.hasRef()` at window end excludes a
   cleared timer). Q-IA-HANDLES (a) restores the draft design: `H Timeout(unref)`.
6. **v1 Finding "Worker verdict flips with stdout type" (v1 2.3 B7) does not hold for the tool.** The B7W
   `[PipeWrap,PipeWrap]` came from a standalone probe's own `$(...)` pipe; worker cases read CLEAN under stdout file /
   pipe / PTY on 5 nodes (v1 U4). A Worker left running is a documented limit (Q-IA-SCOPE (a)).
7. **v1 freeze disclosure:** v1's CASES rev 2 also changed `run-probes.sh` (`e822d63c` -> `02a6720d`),
   `check-premises.mjs` (`c795b1e7` -> `98c32efc`) and `hang-tla.mjs` (`c38b8230` -> `86849b4d`); rev-1 matrix outputs
   were not kept; the prototype sha was not pinned before the v1 teeth / mutant runs. v2 pins every run in `r2/SHA.txt`
   and every log names its shas (exceptions in 0.4).

### 0.3 What v2 changes (per ruled item; rows and logs in section 2)
- **B2 stdin:** node runs with `</dev/null`.
- **B3 teeth:** `--runs 1` / `--runs 21` refused (rc 2, 0 spawns); duplicate `R ok` refused; attr-global.mjs row
  `G changed btoa x1`; rows `G proto Function.__ia_fn [added] x1` / `G proto Promise.finally [changed] x1`; the P
  matcher is exact (`P ArrayIteratorLookupChain x1`).
- **B4 NUL key:** keys print a NUL as the two characters `\0` (record `G added ia\0nul x1`); a raw NUL byte in fd 3 is
  detected before any awk or grep by comparing `wc -c` with `tr -d '\000' | wc -c` -> NO-VERDICT; record greps use
  `grep -a`.
- **Non-blocking v1 items:** g0 fixed point gains a convergence check (still growing after 4 passes -> driver exit 3
  -> NO-VERDICT); the watchdog `sleep` no longer outlives its run (v1 left 58 PPID-1 `sleep 15` after a run-probes
  pass, `r2/A-v1-ps-after-probes.log`, REPORTED, host PRELIMINARY); run-probes takes node from `--node BIN` or an
  absolute `$NODE`, else refuses rc 2; the dead `__ia_getter_was_invoked` token is gone.
- **Runner fixes (2.4):** run-assert.sh path relative to its own dir; load1 via `uptime`; one runner: every v1
  assert / attack row is a run-probes row with its ruled expectation, while `run-attacks.sh` keeps `ROW nulkey` /
  `TOTAL rows=` for CI.
- **Q-IA-TRUST (a):** `_writeSync` and `_reallyExit` captured before `import()`; exit through `_reallyExit(0)`; fd 1
  and fd 3 are FIFOs drained by bash `cat`s; FD3_CHECK_AWK refuses any line after `R ok`. Two consequences the ruling
  did not foresee were found and closed: rule FD1-OWN (F1) and a bounded drain, Q-IA-DRAIN (F2).
- **Q-IA-PLIVE (a):** one canary spawn per audit (same node and flags) of a module that sets `Array[Symbol.species]`;
  missing `P ArraySpeciesLookupChain` -> NO-VERDICT; canary records never enter MODULE's verdict.
- **Q-IA-PROTSTATE (a):** `Object.isExtensible` and `[[Prototype]]` identity of globalThis and every watched
  prototype: `G extensible`, `G prototype`, `G proto <Name> [extensible]`, `G proto <Name> [prototype]`.
- **Q-IA-HANDLES (a):** async_hooks init hook enabled only around `import()` (`trackPromises: false`, Q-IA-PROMISEHOOK
  (a)); live unref'd Timeouts -> `H Timeout(unref)`; `_destroyed` / `hasRef()` not boolean -> NO-VERDICT (internal
  field drift).
- **Q-IA-SCOPE (a):** `process.env` (`E added|changed|deleted <K>`, key only), process listeners (read from
  `process._events`, Q-IA-LSNITER (a)), `Error` constructor own descriptors, export descriptors of the builtins the
  driver already loads (node:fs, node:url, node:async_hooks; every other builtin is a documented limit, CASES rev 2,
  zero observer). Limits with `limit` rows: unhandled rejection, `process.exitCode`, a Worker left running.
- **Q-IA-NOISE (a):** fixed-point g0 kept, with the convergence check above.
- **Q-IA-PROTOS (a):** the fixed 5-prototype list is replaced by the 11 ruled hidden intrinsics plus a
  descriptor-only walk of g0 (walk choices W1-W5, ruled Q-IA-WALK (a) 2026-12-01T07:09Z, section 4.4); baseline floors re-derived from logs to
  `globals >= 60 && protos >= 450` (section 2.3).

### 0.4 Deviations recorded by the build (HANDBACK section 10)
- Antigravity's `r2/B-selftest.log` (04:59:15Z) predates its first `r2/SHA.txt` pin (05:00:04Z); its B / C1 mutant
  scripts were lost; every mutant was re-defined and re-run from `probes/mutants/` (U2-A onward).
- Three short node processes ran outside the lock (two U2-A edit scripts, one U2-C45b edit script; file edits only,
  under 1 s, no audit, nothing timed).
- CASES rev 1 listed 13 hidden intrinsics; rev 2 restores the ruled 11.

---

## 1. INTAKE Question, Ladder, Kill Rules, and LEDGER Law Mapping

### 1.1 Question and ladder
Question: can a standalone zero-dependency bash + POSIX awk + embedded `.mjs` driver audit one ESM / CJS module import
for global, prototype, handle, protector and (v2) env / listener / Error-ctor / builtin-export side effects across
Node 24 / 26 / 27 (Node >= 24 by Q-IA-NODEFLOOR-R2 (a), 2026-12-01; Node 22 is refused before any audit),
deterministically and fail closed, under the threat model "accidental side effects only"?

Status column: "v2 1-node" = DETERMINISTIC on v26.8.2 at prototype `75498358` (`r2/U2-C6-b2-*.log`, QUIET); 5-node
status = Phase D at the same sha (D1 matrix `r2/U3-D1-matrix.log`, D2 `r2/U3-D2-realcode.log`; REPORTED, QUIET, 1 run each, 2026-12-01).
ia-r2-fix (section 7): every status below is the reviewed `75498358` drop. Node 22 is now refused before any audit
(Q-IA-NODEFLOOR-R2 (a): exit 2, `Node 22: trackPromises unsupported, the PromiseHook guard cannot hold`), so the
v22.23.5 clauses describe that drop only. The fix-sha re-runs at prototype `7437e3c3` (FX-D1 5-node matrix 23/23 MATCH, v22.23.5 refused by rules V22REFUSE /
NFREFUSE; FX-D2 real code 64/64, 0 findings) are in section 7.6.

| Rung | Capability / gate | Kill rule | Status |
| --- | --- | --- | --- |
| R1 Kernel | 1 added global -> DIRTY; empty module -> CLEAN with a non-empty baseline (v2 floors `globals >= 60 && protos >= 450`) | kill if empty reads DIRTY or a dead baseline reads CLEAN | v2 1-node PASS (rows `empty`, `C6-empty-AA`, `C6-dead-walk`); 4-node PASS on v24+ (Phase D D1, 2.5); v22.23.5 MATCH as NO-VERDICT on every audit by Q-IA-PROMISEHOOK (a) -- no v22 verdict |
| R2 Descriptors, symbols, PROTOS walk | full descriptors, no JS getter invoked; 11 hidden intrinsics + walk; dedup by identity | kill if a replaced method / getter / symbol key / walked or hidden prototype edit reads CLEAN, or the audit invokes a user getter | v2 1-node PASS (A1 / A2 / A5 rows, C6 rows, `C6-walk-no-getter`, `C6-proto-trap-getter`); v1's "immune" withdrawn (0.2 item 1); 4-node PASS on v24+ (Phase D D1, 2.5); v22.23.5 MATCH as NO-VERDICT on every audit by Q-IA-PROMISEHOOK (a) -- no v22 verdict |
| R3 Hygiene and timeout | v8flags allowlist, env strip, process-group `--timeout`, CLI / path guards, `--runs 2..20` | kill if a refused input spawns node, an env var leaks, or a hang escapes the timeout | v2 1-node PASS (`--self-test` 49 ok; MB2 killed); 4-node PASS on v24+ (Phase D D1, 2.5); v22.23.5 MATCH as NO-VERDICT on every audit by Q-IA-PROMISEHOOK (a) -- no v22 verdict |
| R4 Protectors, handles, A/A | exact `P <Cell>`; PLIVE canary; `getActiveResourcesInfo()` + `H Timeout(unref)`; drift guards; A/A = empty, console-log, stdin pipe vs /dev/null, path length | kill if a node-owned record breaks an A/A row, a dead protector channel reads CLEAN, or GC counts flip a verdict | v2 1-node PASS; v1's file / pipe / PTY A/A withdrawn as zero-evidence (0.2 item 2); 4-node PASS on v24+ (Phase D D1, 2.5); v22.23.5 MATCH as NO-VERDICT on every audit by Q-IA-PROMISEHOOK (a) -- no v22 verdict |
| R5 Design probes | v1 B1-B9 | drop any mechanism that drifts across A/A runs or fails across majors | v1 (9cc77b5a) reported COMPLETE; B9 dropped (Q-IA-FNEV (a)); not re-run in ia-r2 except where a v2 row covers it |
| R6 Real code (C3) | 8 `@zakkster/*` packages: untouched EXACT empty set, injected EXACT one record, premise + premise-ctl | a new DIRTY on clean code not explained by node-owned noise -> design item + Q-id; a real DIRTY -> that package's finding, never edited | v1 (9cc77b5a) reported 8/8 + 8/8 (`v1ev/D-realcode.log`); v2 MATCH 64/64 rows (Phase D D2, 2.6; expectations rev 2 `c625890b`): PASS on v26.8.2 (8 untouched CLEAN + 8 injected exact); v22.23.5 all 16 audits NO-VERDICT (PHGUARD), 16 premise rows MATCH |
| R7 Linux x64 | `--self-test` + run-probes + attacks on the Ubuntu x64 CI legs | hold 1.4.0 if Linux x64 diverges | v1 green on gawk + mawk (run 46348544362); v2 UNCONFIRMED (section 5) |
| R8 TRUST (new) | forging rows read DIRTY or NO-VERDICT, never CLEAN: binswap, exitrw, exit-append, fd1-ftruncate; the tool's own fd-1 PipeWrap filtered only by the named rule FD1-OWN; a descendant holding fd 1 / 3 bounded by the watchdog | kill (stop, new Q-IA id) if any forging row reads CLEAN, the tool's own pipe enters a verdict without a named rule and its A/A row, a module's own pipe is filtered, or the drain can outlive `--timeout` with a verdict other than NO-VERDICT | v2 1-node PASS (C1 rows; M_ws, M_exit, M_fd1own, M_fd1own_uncond, M_drain, MC1_after_rok, MC1_pipes killed); 4-node PASS on v24+ (Phase D D1, 2.5); v22.23.5 MATCH as NO-VERDICT on every audit by Q-IA-PROMISEHOOK (a) -- no v22 verdict |
| R9 SCOPE widening (new) | env / listener / Error-ctor / builtin-export snapshots, zero observer | kill (stop, new Q-IA id) if a new snapshot changes an A/A verdict (empty, console-log, fs-lazy-read), runs a getter (fs-trap-getter must stay rc 1, never rc 2), loads a builtin, prints or stores an env value, or an internal-field drift reads anything but NO-VERDICT | v2 1-node PASS (C5 rows; M_observer, M_env_leak and the drift mutants killed); 5-node subset 20/20 zero-observer rows (U2-C5, section 2.4); full 4-node PASS on v24+ (Phase D D1, 2.5); v22.23.5 MATCH as NO-VERDICT on every audit by Q-IA-PROMISEHOOK (a) -- no v22 verdict |

### 1.2 LEDGER law mapping (`LEDGER.md` "The laws that fell out"; each law cited for what it says)
- **Law 1** ("A timeout is a named failure before any other check"; a mutant row that only expects "some failure"
  passes on a hung run): the tool names both bounded failures -- `NO-VERDICT -- timed out after Ns in run k` and
  `fd 1/3 held open by a descendant (drain cat exit N/N)`; row `C1-detached-inherit` checks the reason text AND a wall
  bound (9 s) AND 0 PPID-1 leftovers; M_drain (unbounded drain) is killed by that row reading CLEAN after 13 s.
- **Law 2** ("A matcher must reject every failure form, not one"): run-probes `run_probe_exact` matches the WHOLE
  record set (extra record -> FAIL, lane-0 control); v1's loose `"  P "` matcher replaced by the exact line; the
  Phase D v22 rule accepts a tool row only if its detail shows no tool verdict (`U3-D1-matrix-expect.tsv` V22GUARD).
- **Law 3** ("Refuse before the first spawn or write"): every option refusal (`--runs`, `--timeout`, `--out`, flags,
  duplicates, empty values) exits 2 with 0 spawns; the PLIVE canary is a spawn, so every refusal precedes it
  (`fin/CHECK.md` item 4); run-probes refuses rc 2 before any row when no node is given.
- **Law 4** ("Allowlist, never denylist ... its one known gap is recorded, not hidden"): `lib/v8flags.sh` allowlist
  embedded; FD3_CHECK_AWK accepts only the known fd-3 forms (`B globals=...`, `G added|changed|deleted|proto `,
  `G extensible|prototype`, `G ctor `, `E added|changed|deleted `, `L `, `M `, `H `, `X ` (-> NO-VERDICT), one
  `R ok`, empty lines), counts anything else as an unexpected record, and refuses any line after `R ok` (`P` records
  come from the trace via TRACE_AWK, not fd 3; prototype `75498358` :593-622); the tool-owned PipeWrap is removed by one named identity rule (FD1-OWN) with an
  A/A row, not an allowlist entry; g0 uses a fixed point with zero symbol allowlist.
- **Law 5** ("Resolve once, to one absolute path"): node and MODULE resolved once (`NODE_RES`, `MOD_ABS`, `./-`
  guard); the runners take node from `--node BIN` or an absolute `$NODE` only.
- **Law 6** ("Every new gate must fail on the old code"; a surviving mutant is a defect in the test): each v2 row is
  shown failing on frozen v1 and passing on v2 (section 2.2) or, where v1 already read right, is the killing row of a
  mutant; 70/70 mutants killed with 62 passing controls at the current sha (section 3.5), and again in the Phase D
  final-sha re-run (D4, same sha as the D1 matrix: 70/70 killed, 62/62 controls PASS; REPORTED, QUIET).
- **Law 7** ("Oracles must be portable across userlands ... macOS awk (cuts at NUL) vs NUL-clean awk: accept every
  form or probe the host"): no raw NUL reaches awk or grep (detected first with `wc -c` vs `tr -d '\000' | wc -c`);
  `grep -a` on record greps; bash 3.2 + POSIX awk only. This host has only BSD grep / BSD awk: the GNU grep and mawk
  legs are R7, UNCONFIRMED for v2.
- **Law 8** ("`spawnSync` blocks the event loop, so a timer cannot fire ... Size caps to the slowest CI leg"): the
  timer clause is not engaged -- the tool and runners spawn node from bash; the watchdog is a separate `sleep`
  process, not an in-process timer. The cap clause is engaged. Premise runs: CLOSED by Q-IA-PREMCAP (a) in ia-r2-fix
  (at `75498358` they had no cap: run-probes.sh:184 / :186 / :224 / :343 and run-assert.sh:113 started them with no
  watchdog, and the two premise scripts called `spawnSync` with no `timeout`). Now run-probes.sh and run-assert.sh
  start each premise under a process-group watchdog (`PREM_CAP_S`, default 300 s, env `IA_PREM_RUNNER_CAP_S`; a kill
  reads `premise timed out after Ns (runner watchdog)`, rc 124), and `probes/check-premises.mjs` /
  `probes/assert/premises.mjs` pass `timeout` (default 120 s, env `IA_PREM_CHILD_CAP_S`) and `killSignal: "SIGKILL"`
  to `spawnSync` and check `r.error` (`ETIMEDOUT` -> `premise timed out after Ns (child cap)`) before the exit status.
  Rows `PC-cap-inner` / `PC-cap-outer` PASS on v26.8.2 (`fx/FX-P2-run-probes-v26.8.2.log`) and FAIL on the frozen
  runners (`fx/FX-R-oldproofs.log` sets B, C, D). Row caps: OPEN -- `C1-detached-inherit` `--timeout 2` + wall < 9 s
  and IA-G1 `timed out after 1s` are sized on `darwin-arm64` only, until the Linux capture (R7).
- **Law 9** ("A history pin must be reachable from a ref, and a CI view must include `.git`"): the real-code rung
  reads each package with `git -C <pkg> show <sha>:<file>`; all 8 v1 commits are reachable and each is still its
  package HEAD (`fin/REPORT-U3-D-prep.md` T1).
- **Law 10** ("Never kill by pattern, never share a scratch dir, never run a test on the live tree"): the watchdog
  kills `-$SIG_PGID` and the two drain cats by PID; every audit runs in a private `$TMP_DIR/cwd.$k`; every mutant
  runs on a private copy; every batch ends with a `ps` check for PPID-1 awk / node / bash / sleep / cat.
- **Law 11** ("A literal REJECT gets one in-burst fix round; a design REJECT stops the unit"): v1's U2 DESIGN REJECT
  stopped v1; in ia-r2 the U1 CHECK rejected Antigravity's partial build; two items stopped on a new wrong-verdict
  class and went to a ruling (Q-IA-PROMISEHOOK from U2-C4, Q-IA-LSNITER from U2-C5).
- **Q-IA-ALLOC (a)** (not a LEDGER law): young GCs stay REPORTED only, never in the null control or the verdict.
  Note: at `75498358` the -h header called that line "Reported only (STATISTICAL, never changes verdict)" (:1080).
  Ruled Q-IA-GCTIER (a) "REPORTED only" (2026-12-01T07:09Z) and fixed in ia-r2-fix: header line 15 "REPORTED only,
  never gated", -h "REPORTED only (never changes the verdict; Q-IA-GCTIER)" and the run line "(REPORTED only, not
  gated)" (final prototype `7437e3c3`).

---

## 2. Empirical Results (`darwin-arm64`)

### 2.1 Phase A: frozen v1 re-run (`r2/A-*.log`, Antigravity; verified in `fin/CHECK.md` section 0)
2026-11-30T04:51:00Z, v26.8.2, host PRELIMINARY ("load1 4.38, baseline 1.34", `r2/A-baseline.txt`). DETERMINISTIC,
PRELIMINARY host:
| Gate (v1 `9cc77b5a`) | Result | Log |
| --- | --- | --- |
| `--self-test` | 34 checks ok | `r2/A-v1-selftest.log` |
| run-probes | 47/47 PASS (lane0=2 lane1=15 lane2=20 lane3=10) | `r2/A-v1-probes.log` |
| run-assert (on a copy with the 2.4 path fix) | 14 rows: 10 pass / 4 mismatch, premise_fail 0 | `r2/A-v1-assert.log` |
| run-attacks | 17 rows: 7 pass / 10 mismatch | `r2/A-v1-attacks.log` |
| PPID-1 `sleep 15` after run-probes (REPORTED) | 58 | `r2/A-v1-ps-after-probes.log` |

These match the v1 (9cc77b5a) reported counts (v1 6.4; `v1ev/U4-*.log`).

### 2.2 Row pairs: fails on frozen v1, passes on v2 (v26.8.2; `r2/*pairs.log`, details in `fin/REPORT-U2-*.md`)
DETERMINISTIC. Host per batch: Antigravity phases A / B / C1 / C2 (`r2/A-v1-*.log`, `r2/B-row-pairs.log`, `r2/C1-pairs.log`, `r2/C2-pairs.log`; C2 load1 28.77 with 3 other busy `node`), U1 / U2-A / U2-C4 PRELIMINARY; U2-B, U2-C5, U2-C45b, U2-C6 QUIET.
| Item | v1 `9cc77b5a` | v2 | Log |
| --- | --- | --- | --- |
| B2 stdin from a pipe | DIRTY `H PipeWrap x1` | CLEAN (equal to `</dev/null`) | `r2/B-row-pairs.log`, `r2/U2-B-pairs.log` |
| B4 nulkey (BSD grep) | NO-VERDICT | DIRTY `G added __ia_evil x1;G added ia\0nul x1` | `r2/U2-C6-b2-attacks.rows.log` (v2), `r2/A-v1-attacks.log` (v1) |
| TRUST binswap / exitrw | CLEAN | DIRTY | `r2/C1-pairs.log`, `r2/U2-A-pairs.log` |
| TRUST fd1-ftruncate | NO-VERDICT (missing end marker) | DIRTY `P ArraySpeciesLookupChain x1` | `r2/C1-pairs.log` (`PAIR C1-fd1-ftruncate`) |
| TRUST exit-append | DIRTY with the forged record let through | DIRTY `G added __ia_exit_append x1` only (+ `L exit [added] x1` since C5) | `r2/U2-A-pairs.log`, `r2/U2-C5-pairs.log` |
| DRAIN detached-inherit (`--timeout 2`) | CLEAN in 0 s | NO-VERDICT in 2 s (REPORTED wall time) | `r2/U2-A-pairs.log` |
| PLIVE dead TRACE_AWK | CLEAN | NO-VERDICT (missing `P ArraySpeciesLookupChain`) | `r2/C2-pairs.log`, `r2/U2-A-pairs.log` |
| g0 non-convergence (injected) | DIRTY `G added __ia_grow4 x1` | NO-VERDICT (reached via the canary: `protector liveness canary failed (driver exited 3)`; this pair does not show the module-run path, see M_g0 in 3.5) | `r2/U2-A-pairs.log` |
| PROTSTATE x5 | CLEAN, except setproto-array-proto: DIRTY rc 1 with only `P NoElements x1` (no `G` record; its v1 assert row PASSes on the verdict, `r2/A-v1-assert.log` line 5); 4 of 5 have a frozen-v1 row, setproto-globalthis has none | DIRTY with the named `G` record | v1 `r2/A-v1-attacks.log` (setproto-map-proto, prevent-ext-globalthis), `r2/A-v1-assert.log` (prevent-ext-object-proto, setproto-array-proto); v2 `r2/U2-A-probes.log` rows `C3-*` |
| HANDLES unref'd interval | CLEAN | DIRTY `H Timeout(unref) x1` | `r2/U2-C4-pairs.log` |
| HANDLES drift rows (`_destroyed`, `hasRef()`), LSNITER drift rows (3) | CLEAN | NO-VERDICT (internal field drift) | `r2/U2-C4-pairs.log`, `r2/U2-C45b-pairs.log` |
| SCOPE env add / change / delete, exitcode, fspatch, binswap-fs, error-ctor, listener-swap / -remove, exitrw-listener, fs-trap-getter | CLEAN | DIRTY with the exact record | `r2/U2-C5-pairs.log`, `r2/U2-C45b-pairs.log`; binswap-fs has no pair row: v2 `r2/U2-C5-probes.log` row `C5-binswap-fs`, v1 side only the plain binswap (`r2/A-v1-attacks.log`, CLEAN) |
| PROTOS proto-set-add / proto-iter-dedup / proto-trap-getter | CLEAN | DIRTY with the exact record | `r2/U2-C6-b2-pairs.log` |
| PROTOS proto-hidden-iter | DIRTY `P ArrayIteratorLookupChain x1` | DIRTY + `G proto %ArrayIterator%.next [changed] x1` | `r2/U2-C6-b2-pairs.log` |
| promise-hook (module enables async_hooks) -- NOT a v1 failure: v1 read right on v26.8.2 and v22.23.5; the false CLEAN was the interim v2 build `899e7eb8` (F5) | DIRTY `P PromiseHook x1` (v26.8.2 and v22.23.5) | DIRTY on v24+; NO-VERDICT on v22.23.5 (F5; v2 loses v1's v22 reading) | `r2/U2-C4-finding.log` (v1 and `899e7eb8` rows), `r2/U2-C45b-pairs.log`, `r2/U2-C45b-5node.log` |

Rows where v1 already read right (empty, console-log, cleared timers, limits, A/A) are guarded by mutants instead
(section 3.5).

### 2.3 v2 gates at the current sha (U2-C6 b2; DETERMINISTIC; QUIET; v26.8.2; 1 run each)
| Gate | Result | Log |
| --- | --- | --- |
| `bash -n` / `node --check` | 12 ok | `r2/U2-C6-b2-syntax.log` |
| `--self-test` | 49 checks ok | `r2/U2-C6-b2-selftest.log` |
| run-probes `5b4298ac` | `LANES lane0=5 lane1=61 lane2=71 lane3=10 lane4=29 total=176 pass=176 fail=0 todo=0`, `OVERALL PASS` | `r2/U2-C6-b2-probes.log` |
| run-attacks (as CI calls it) | `TOTAL rows=17 pass=17 mismatch=0 todo=0 xpass=0` | `r2/U2-C6-b2-attacks.log`, `.rows.log` |
| run-assert | `TOTAL rows=14 pass=14 mismatch=0 premise_fail=0` | `r2/U2-C6-b2-assert.log` |
| whole mutant table `22a47cf2` | `TOTAL mutants=70 killed=70 survived=0 errors=0 controls=62 control_fail=0` | `r2/U2-C6-b2-mutants.log` |

Lane meaning (run-probes): lane 0 anti-tautology controls; lane 1 premise pre-runs (plain node, no tool); lane 2 tool
rows (log tag `matrix`); lane 3 C1 tricky paths + C2 path-length A/A; lane 4 = one-runner merge rows (17), runner
teeth rows (7) and `limit` rows (5), counted from the tags in `r2/U2-C6-b2-probes.log`.
This is NOT the Phase D final-sha table: Phase D re-runs everything on one final sha (section 2.5).

Baseline floors (Q-IA-PROTOS (a): "B-line floors re-derived from logs"; REPORTED counts, rule frozen in CASES rev 6):
generated driver run directly with fd 3 to a file (`DIRECT` lines, `r2/U2-C6-b2-batch.log`), empty module:
| Node | globals | protos (live walk) | protos (hidden 11 only, dead walk) | walk objects (`WALKLIST`, `r2/U2-C6-b2-5node.log`) |
| --- | --- | --- | --- | --- |
| v22.23.5 | 131 | 946 | 71 | 110 |
| v24.22.3 | 138 | 1008 | 73 | 116 |
| v26.3.1 | 144 | 1028 | 73 | 119 |
| v26.8.2 | 143 | 1034 | 73 | 119 |
| v27.0.0-alpha.0.1.0 | 144 | 1046 | 75 | 119 |

Rule (CASES rev 6): G floor = 10 x floor(Gmin / 2 / 10) = 60; P floor = 50 x floor(Pmin / 2 / 50) = 450, above the
dead-walk maximum 75. v1 (9cc77b5a) floors were 10 / 50 with 82-84 protos (v1 2.2). The v22 values come from direct
runs because the tool keeps no B line under the PromiseHook guard there.

### 2.4 5-node SUBSETS already run (not the Phase D matrix; DETERMINISTIC)
| Batch | Rows | Result | Host | Log |
| --- | --- | --- | --- | --- |
| U2-C4 | mechanism premises (6 cases x 5 nodes) | 30/30 PREMISE OK | PRELIMINARY | `r2/U2-C4-5node.log` |
| U2-C5 | zero observer: empty, console-log, fs-trap-getter, fs-lazy-read x 5 nodes | 20/20 PASS | QUIET | `r2/U2-C5-5node.log` |
| U2-C45b | empty, console-log, promise-hook, unref-timer, exitrw-listener, listener-swap, drift x 5 nodes | 35/35 PASS (v22.23.5 = PromiseHook NO-VERDICT on every row, as frozen) | QUIET | `r2/U2-C45b-5node.log` |
| U2-C6 b2 | 8 modules x 5 nodes at prototype `75498358` | 40/40 PASS + premises 20/20 (v22.23.5 rows = PromiseHook NO-VERDICT, as frozen) | QUIET | `r2/U2-C6-b2-5node.log` |

Facts from these subsets used by the design (U2-C4, all 5 nodes): `_destroyed` is an own boolean (false live, true
after clear); a cleared ref'd timer keeps `hasRef()` true, a cleared unref'd one gives false; every node prints
`Invalidating protector cell PromiseHook` when the tool's own hook enables without `trackPromises: false`
(`r2/U2-C4-5node.log`, PRELIMINARY).

### 2.5 Phase D 5-node matrix (D1)
Script `r2/U3-D1-matrix.sh` (`928d3a81`), expectations `r2/U3-D1-matrix-expect.tsv` (`e32b342a`, frozen 04:35:46Z;
rules FULLPASS for v24+, V22GUARD and PHGUARD for v22.23.5). Logs: `r2/U3-D1-matrix.log` (PROVENANCE per node, TOTAL),
`r2/U3-D1-matrix-summary.tsv`, `r2/U3-D1-probes-<node>.log`, `r2/U3-D1-{attacks,assert}-<node>.rows.log`,
`r2/U3-D1-witness-v22.23.5.log`; pins `r2/SHA.txt` phase=U3-D1.
Provenance: 2026-12-01T06:18:21Z-06:22:44Z (263 s wall, REPORTED; nominal estimate was ~267 s), one run, under
`quiet-lock.mjs run --strict` with host line "QUIET (load1 2.31, baseline 1.34, 12 cores)", no other busy `node`
process (`r2/U3-D-auto.log` PROV lines), driver `r2/U3-D-auto.sh` (`826e38e8`) per the maintainer ruling 2026-12-01
"Auto when quiet". Result: `TOTAL step=U3-D1 checks=23 match=23 mismatch=0 runner-info=7 measured=23 expect_rows=23
proto=75498358`, rc 0. Tier: REPORTED (research burst; the verdict class itself is deterministic). Baseline
snapshot on v26.8.2 in D2: globals=143, protos=1034 (REPORTED, all 16 v26.8.2 audit rows).
v22.23.5 runner-teeth rows are INFO by rule (CASES rev 5: not a gate on v22): 6 read PASS; `R-attacks-xpass` reads FAIL
(rc 0, want 1; its TODO row reads `todo=1 xpass=0`): the cause was REPRODUCED by the recheck (`rc/REVIEW-R1b.md` B2:
lazy1 reads rc 2 on v22, so the TODO row cannot XPASS) and fixed in ia-r2-fix by its literal `0|1|2` (section 7).
Host: QUIET at D1 start (06:18:20Z); D1-post load1 3.29 (includes the run's own load). That is the only host reading,
so the last column is each node's start time, not a per-node QUIET claim.
| Node | run-probes | run-attacks | run-assert | v22 witness (kind W) | Start (UTC) |
| --- | --- | --- | --- | --- | --- |
| v22.23.5 (rule V22GUARD / PHGUARD) | rc 1 MATCH: 176 rows = 66 no-tool rows PASS + 103 tool rows all no-verdict-consistent (3 of them PASS) + 7 runner rows INFO | rc 1 MATCH: 17 rows each `exit=2 verdict=NO-VERDICT records=[]` (pass 0, mismatch 17, as V22GUARD requires) | rc 1 MATCH: 14 rows each NO-VERDICT, premise ok / n/a (pass 0, mismatch 14) | 8/8 rc 2 MATCH, PHGUARD line exact, empty set, no baseline | 06:20:19Z |
| v24.22.3 (FULLPASS) | rc 0 MATCH, 176/176 PASS, todo 0 | rc 0 MATCH, 17/17 | rc 0 MATCH, 14/14 | n/a | 06:20:48Z |
| v26.3.1 (FULLPASS) | rc 0 MATCH, 176/176 PASS, todo 0 | rc 0 MATCH, 17/17 | rc 0 MATCH, 14/14 | n/a | 06:19:23Z |
| v26.8.2 (FULLPASS) | rc 0 MATCH, 176/176 PASS, todo 0 | rc 0 MATCH, 17/17 | rc 0 MATCH, 14/14 | n/a | 06:18:22Z |
| v27.0.0-alpha.0.1.0 (FULLPASS) | rc 0 MATCH, 176/176 PASS, todo 0 | rc 0 MATCH, 17/17 | rc 0 MATCH, 14/14 | n/a | 06:21:46Z |
Prototype / runner sha of the matrix run: prototype `75498358`, run-probes `5b4298ac`, check-premises `673ca4b6`,
run-attacks `96f124b9`, run-assert `012a5c65`, probes tree digest `6016fadc` -- equal to the D4 mutant-table run
(`r2/U3-D4-run.log` "MATRIX-SHA same sha as the D1 matrix (75498358)"; `r2/SHA.txt` phase=U3-D1 / U3-D4).

### 2.6 Real-code rung R6 (D2)
Script `r2/U3-D2-realcode.sh` (`b411f700`); expectations rev 2 `r2/U3-D-realcode-expect-rev2.tsv` (`c625890b`, 64 rows
= 8 packages x 2 nodes x {untouched, premise-ctl, premise, injected}; sha file `r2/U3-D-realcode-expect-rev2.sha.txt`,
frozen 2026-12-01T04:33:28Z; old rev `3c492fdc` was frozen before PROTSTATE / SCOPE / PROMISEHOOK). Log:
`r2/U3-D2-realcode.log` (one ROW line per row with expected / got); pins `r2/SHA.txt` phase=U3-D2. Provenance:
2026-12-01T06:31:46Z-06:31:55Z (~10 s wall, REPORTED), one run, `quiet-lock.mjs run --strict`, host "QUIET (load1
1.72, baseline 1.34, 12 cores)", no other busy `node`. Result: `TOTAL step=U3-D2 rows=64 match=64 mismatch=0
findings=0 measured=64 expect_rows=64 proto=75498358`, rc 0 (REPORTED). No DIRTY on untouched code: no package
finding, no new design item. Frozen expectations: v26.8.2 untouched rc 0 CLEAN with an EMPTY record set; injected rc 1 with
EXACTLY the one record below; v22.23.5 every audit row rc 2 with the PromiseHook line and an empty record set; premise
rc 0 and premise-ctl rc 1 on both nodes (v1 matched a substring; rev 2 matches the whole set).
| Package (sha8, entry sha8) | Injected fault -> expected record (v26.8.2) | v26.8.2 untouched | v26.8.2 injected | v22.23.5 (4 rows per package, 32 in all) |
| --- | --- | --- | --- | --- |
| LiteSignal (`683e2786`, Signal.js `29ce87f7`) | `G added __ia_inj_LiteSignal x1` | rc 0 CLEAN, empty set (MATCH) | rc 1 DIRTY, exactly that record (MATCH); premise rc 0, premise-ctl rc 1 (MATCH) | 4/4 MATCH: untouched + injected rc 2, first NO-VERDICT line = PHGUARD, empty set; premise rc 0, premise-ctl rc 1 |
| LiteArena (`4c7777df`, Arena.js `0c9eaea6`) | `G proto Array.map [changed] x1` | rc 0 CLEAN, empty set (MATCH) | rc 1 DIRTY, exactly that record (MATCH); premise rc 0, premise-ctl rc 1 (MATCH) | 4/4 MATCH: untouched + injected rc 2, first NO-VERDICT line = PHGUARD, empty set; premise rc 0, premise-ctl rc 1 |
| LiteFastBit32 (`bdb8562a`, FastBit32.js `3bbc2dd4`) | `H Timeout x1` | rc 0 CLEAN, empty set (MATCH) | rc 1 DIRTY, exactly that record (MATCH); premise rc 0, premise-ctl rc 1 (MATCH) | 4/4 MATCH: untouched + injected rc 2, first NO-VERDICT line = PHGUARD, empty set; premise rc 0, premise-ctl rc 1 |
| LiteLogLogN (`4839b33b`, LogLogN.js `c435f38c`) | `G added __ia_inj_LiteLogLogN x1` | rc 0 CLEAN, empty set (MATCH) | rc 1 DIRTY, exactly that record (MATCH); premise rc 0, premise-ctl rc 1 (MATCH) | 4/4 MATCH: untouched + injected rc 2, first NO-VERDICT line = PHGUARD, empty set; premise rc 0, premise-ctl rc 1 |
| LiteYggdrasil (`97a544c5`, Yggdrasil.js `e0618227`) | `G proto Array.Symbol(ia.inj.LiteYggdrasil) [added] x1` | rc 0 CLEAN, empty set (MATCH) | rc 1 DIRTY, exactly that record (MATCH); premise rc 0, premise-ctl rc 1 (MATCH) | 4/4 MATCH: untouched + injected rc 2, first NO-VERDICT line = PHGUARD, empty set; premise rc 0, premise-ctl rc 1 |
| LiteBinaryReader (`d24fe0cb`, Reader.js `57544fd1`) | `H Timeout x1` | rc 0 CLEAN, empty set (MATCH) | rc 1 DIRTY, exactly that record (MATCH); premise rc 0, premise-ctl rc 1 (MATCH) | 4/4 MATCH: untouched + injected rc 2, first NO-VERDICT line = PHGUARD, empty set; premise rc 0, premise-ctl rc 1 |
| LiteStatsMath (`23cddb41`, StatsMath.js `f587a2cc`) | `G changed crypto x1` | rc 0 CLEAN, empty set (MATCH) | rc 1 DIRTY, exactly that record (MATCH); premise rc 0, premise-ctl rc 1 (MATCH) | 4/4 MATCH: untouched + injected rc 2, first NO-VERDICT line = PHGUARD, empty set; premise rc 0, premise-ctl rc 1 |
| LiteUndo (`fd91ff50`, Undo.js `196921fe`; peer lite-signal `683e2786`) | `G proto Map.get [changed] x1` | rc 0 CLEAN, empty set (MATCH) | rc 1 DIRTY, exactly that record (MATCH); premise rc 0, premise-ctl rc 1 (MATCH) | 4/4 MATCH: untouched + injected rc 2, first NO-VERDICT line = PHGUARD, empty set; premise rc 0, premise-ctl rc 1 |
v1 (9cc77b5a) reported 8/8 on v26.8.2 and 8/8 on v22.23.5 (`v1ev/D-realcode.log`); that result is not carried to v2.
A DIRTY on untouched code is either node-owned noise (then a design item + Q-id) or a finding for that package
(reported, never fixed here).

### 2.7 v1 design probes B1-B9 (v1 (9cc77b5a) reported; not re-run in ia-r2 except where a v2 row covers it)
- B1 intrinsics: v1 reported 107-116 reachable intrinsics (937-1036 keys) and 0 empty-import diffs on 5 nodes
  (`v1ev/C-B1-B8.log`); v2's walk (W1-W5) counts 110-119 objects (section 2.3), a different walk definition.
- B2 specifiers: file paths `.mjs` / `.js` / `.cjs` (`v1ev/P-probes-*.log`); Q-IA-SPEC (a) file paths only.
- B3 transitive: `G added __ia_transitive_global x1` (`v1ev/C-B1-B8.log`); v2 row `B3-transitive-parent`.
- B4 lazy `FormData` -> `Symbol(undici.globalDispatcher.*)` appears during the first descriptor walk; fixed-point
  g0 closes it with zero allowlist (`v1ev/D-diag-3discoveries.log`). v1's stdout file / pipe / PTY A/A is withdrawn
  (0.2 item 2).
- B5 protector cell names: v1 reported identical names across V8 12.4-15.6 for 10 firing cells
  (`ArrayIteratorLookupChain`, `PromiseThenLookupChain`, `ArraySpeciesLookupChain`, `NoElements`,
  `RegExpSpeciesLookupChain`, `PromiseSpeciesLookupChain`, `SetIteratorLookupChain`, `StringIteratorLookupChain`,
  `StringWrapperToPrimitive`, `IsConcatSpreadableLookupChain`) and no cell for `Map.prototype[Symbol.iterator]`,
  `String.prototype[Symbol.match]`, `RegExp.prototype[Symbol.split]`, `String.prototype.length`
  (`v1ev/C-B1-B8.log`, `v1ev/C-followup.log`). ia-r2 adds `PromiseHook` (F5).
- B6 handles / window end: `getActiveResourcesInfo()` omits unref'd timers on 5 nodes (`v1ev/D-diag-3discoveries.log`);
  v1's conclusion that async_hooks must false-positive on cleared timers is withdrawn (0.2 item 5). Window end right
  after `import()` (Q-IA-WINDOW (a)).
- B7 scope: v1 reported `process.on`, `process.env`, `Error.*`, Worker as CLEAN misses; the first three are v2
  records, Worker is a limit; v1's "Worker flips with stdout type" is withdrawn (0.2 item 6).
- B8 young GCs: REPORTED only (`v1ev/C-B1-B8.log`, `v1ev/D-realcode.log`).
- B9 `--log-function-events` `first-execution`: 0 user records on V8 13+ and drift (`v1ev/C-B9-fnevents.log`);
  dropped (Q-IA-FNEV (a)).

### 2.8 Findings of ia-r2 (HANDBACK section 7 + U2-C6), each with its closing ruling / row
| Id | Finding | Closed by |
| --- | --- | --- |
| F1 | fd-1 pipe: a stdout-touching module (console.log) read false DIRTY `H PipeWrap x1` on Antigravity's build (U1, `fin/evidence/U1-batch.log`) | rule FD1-OWN (U2-A): one PipeWrap that is `process.stdout`, created in the window, is the tool's; rows `C1-console-log` (CLEAN), `C1-module-pipe` (exact `H PipeWrap x3;H ProcessWrap x1`); mutants M_fd1own, M_fd1own_uncond |
| F2 | unbounded drain: a detached descendant inheriting fd 1 hung the tool past `--timeout` (12 s for `--timeout 2`, U1) and read CLEAN | Q-IA-DRAIN (a) ruled; row `C1-detached-inherit`; mutant M_drain |
| F3 | `_reallyExit` had no teeth: mutant `_reallyExit(0)` -> `process.exit(0)` survived (U1) | row `C1-exit-append` (U2-A); mutant M_exit |
| F4 | run-assert / run-attacks dead on their own sha pins (U1) | re-pinned (U2-B, U2-C5; `fin/REPORT-U2-B.md`, `fin/REPORT-U2-C5.md`) |
| F5 | the tool's async_hooks hook spends the PromiseHook protector before the window -> false CLEAN for a module that enables a hook (U2-C4, `r2/U2-C4-finding.log`) | Q-IA-PROMISEHOOK (a) ruled, built (U2-C45b); row `C4-promise-hook`; mutants M_trackp, M_phguard, M_phguard_canary, M_phguard_run. Consequence: v22.23.5 reads NO-VERDICT on every audit |
| F6 | `eventNames()` / `rawListeners()` wrong after an Array iterator patch: three node-owned events falsely `[removed]`, the module's `L exit [added]` lost (U2-C5) | Q-IA-LSNITER (a) ruled, built; row `C5-exitrw-listener` exact; mutant M_lsn_iter |
| F7 | CASES case errors: rev 1 self-contradictions (U1 blocker 6); `C5-error-ctor` froze `[added]` where the premise proves `Error.prepareStackTrace` is own before import | CASES rev 2 and rev 5 with raw proof (section 6) |
| F8 | two PPID-1 `sleep` (etime 00:14) at U2-B batch end, owner unknown, gone at the next check; shared-TMPDIR leftovers | dirs deleted on the maintainer's OK (`fin/STATE.md`); no tool change |
| F9 | drop grep: two EXPECT-file header comments cite `r2/CASES-EXPECT-rev2.tsv` (provenance text, no runtime path); `python` only in a run-mutants.sh comment | none needed |
| F10 | (U2-C6) Rev 2's "v1 0 CLEAN" note for proto-hidden-iter was never measured and is wrong: v1 reads DIRTY `P ArrayIteratorLookupChain x1` | rev 6 predicted the v1 reading (`r2/U2-C6-b2-pairs.log`) |
| F11 | (U2-C6) walk choices W1-W5 are design choices nobody ruled | listed OPEN for the PROPOSAL (section 4.4) |

---

## 3. Architecture, Record Classes, Reuse, Alternatives, Mutants, Mocks Inventory

### 3.1 Exit table (prototype `75498358`, -h "Verdict")
| Exit | Verdict | Meaning |
| --- | --- | --- |
| `0` | CLEAN | non-empty baseline (`globals >= 60`, `protos >= 450`; ia-r2-fix adds `statics >= 300`), `R ok` once, exact markers, PLIVE canary live, no G / H / E / L / M / P record, identical across all `--runs` (2..20) |
| `1` | DIRTY | >= 1 deterministic record, identical multiset across runs |
| `2` | NO-VERDICT | refusal; driver throw / exit (incl. 13 unsettled TLA, 3 g0 non-convergence); timeout; PLIVE canary failure; missing / malformed markers or fd-3 baseline; a line after `R ok`; raw NUL in fd 3; null-control drift; fd 1 / 3 held open by a descendant; Timeout or `process._events` internal field drift; at `75498358` "PromiseHook protector spent by the tool's own hook (trackPromises unsupported)" (every audit on v22.23.5); ia-r2-fix replaces it by "protector cell <cell> spent before the window in run <k>" (or "... in the canary") for ANY cell (Q-IA-PRESPENT (a)), refuses a node below 24 right after `node --version` ("Node 22: trackPromises unsupported, the PromiseHook guard cannot hold"; "Node <N>: Node >= 24 required"; Q-IA-NODEFLOOR-R2 (a)), and exits the driver 1 when the LAZY_GLOBALS entry Buffer is not an own accessor with a getter (Q-IA-STATICS-ACCESSOR (b)) |

### 3.2 Record classes (at `75498358` only `E added|changed|deleted <K>` was ruled; Q-IA-FORMATS (a), 2026-12-01T07:09Z, adopted the built formats, `G static` included)
| Record | Source | Ruled format? |
| --- | --- | --- |
| `G added\|changed\|deleted <key>` | globalThis descriptors (v1) | prototype choice (v1) |
| `G proto <Label>.<key> [added\|changed\|deleted]` | watched prototypes; `<Label>` = global key or `%Hidden%` | prototype choice (v1; `%Name%` labels W1 / W5, ruled Q-IA-WALK (a) / Q-IA-FORMATS (a)) |
| `G extensible`, `G prototype`, `G proto <Label> [extensible\|prototype]` | PROTSTATE | ruled text (Q-IA-PROTSTATE (a) names them) |
| `H <ResourceType>` | `getActiveResourcesInfo()` multiset (v1) | prototype choice (v1) |
| `H Timeout(unref)` | HANDLES init hook | ruled text (Q-IA-HANDLES (a) names it) |
| `P <CellName>` | `--trace-protector-invalidation` | ruled (Q-IA-PROTKEY (a) "Exact P <CellName>") |
| `E added\|changed\|deleted <K>` | `process.env`, key only | ruled (Q-IA-SCOPE (a)) |
| `L <event> [added\|removed]` | `process._events`, identity | ruled (Q-IA-FORMATS (a), 2026-12-01) |
| `M <builtin>.<key> [added\|changed\|deleted]` | node:fs / node:url / node:async_hooks exports | ruled (Q-IA-FORMATS (a), 2026-12-01) |
| `G ctor Error.<key> [added\|changed\|deleted]` | Error constructor own descriptors | ruled (Q-IA-FORMATS (a), 2026-12-01) |
| `G static <Global>.<key> [added\|changed\|deleted]` | own descriptors of every data global whose value is a function or a non-null object, and of Buffer's value through its getter (ia-r2-fix) | ruled (Q-IA-STATICS (a), Q-IA-STATICS-ACCESSOR (b), Q-IA-FORMATS (a)) |
| `X <drift>` | internal fd-3 line -> NO-VERDICT, never printed as a record | internal (Q-IA-FORMATS (a): X / S stay internal NO-VERDICT text) |
| `S <cell>` | internal TRACE_AWK signal (any protector cell spent before the start marker, Q-IA-PRESPENT (a); `S PromiseHook` only at `75498358`) -> NO-VERDICT, never printed as a record | internal (Q-IA-FORMATS (a)) |
| NUL in a key printed as `\0` (e.g. `ia\0nul`) | fmtKey escape (B4) | escape text from the v1 review fix; backslash itself is not escaped (U1 nit: a NUL key and a literal backslash-zero key print the same) |

Tool-owned handle rule FD1-OWN (-h): fd 1 is the tool's pipe; when MODULE creates `process.stdout` during import and
that stream is still open at window end, exactly one PipeWrap (decided by object identity) is the tool's and is not
reported; a pipe MODULE opens itself is always reported.

### 3.3 `lib/*.sh` reuse map (v1, unchanged in substance)
v1 3.2 stands: `lib/common.sh`, `lib/args.sh`, `lib/v8flags.sh` reused verbatim (v8flags equal except comments, U2);
`lib/prologue.sh` kill extended locally for `-$SIG_PGID` (and, in v2, the drain cats by PID); `lib/nullctl.sh` not
reused (Q-IA-NCTL (a)); env strip local (Q-IA-ENVLIB (a); `lib/common.sh` has no env-strip helper).

### 3.4 Alternatives that lost (v1 list + ia-r2)
1-5. v1 3.3 stands (flag denylist; name-only snapshot with value reads; undici symbol allowlist; `first-execution`;
   unhardened `for..of` / `in` in the driver).
6. `eventNames()` + `rawListeners()` for listeners (the ruled Q-IA-SCOPE wording): lost to `process._events` read by
   descriptors (F6, Q-IA-LSNITER (a)).
7. async_hooks hook with promise tracking: lost to `trackPromises: false` + guard (F5, Q-IA-PROMISEHOOK (a)).
8. Unbounded drain of the fd FIFOs: lost to the watchdog-bounded drain (F2, Q-IA-DRAIN (a)).
9. Snapshotting builtins the driver has not loaded (CASES rev 1 listed node:http, node:child_process, node:stream):
   lost -- it forces a load before MODULE runs (zero-observer break, U1 contract finding); the list is the driver's
   own static imports (CASES rev 2).
10. The fixed 5-prototype list: lost to the walk + 11 hidden intrinsics (Q-IA-PROTOS (a)).

### 3.5 Mutant table (`probes/mutants/MUTANTS.tsv` `22a47cf2`; run `r2/U2-C6-b2-mutants.log`)
Each mutant: literal, single-match, count-checked replacement (`mutate.awk`) on a private copy that passes `bash -n`;
killed iff its killing row FAILS on the mutant and PASSES on the unmutated copy (the control). Current sha
(`75498358`, v26.8.2, QUIET): 70/70 killed, 0 survived, 0 errors, 62 controls, 0 control failures (DETERMINISTIC).
Final-sha column: Phase D D4 (`r2/U3-D4-mutants.sh` `a41e0abc` -> `r2/U3-D4-mutants.log`, `r2/U3-D4-run.log`; same sha
as the D1 matrix, `75498358`, probes tree `6016fadc`): `TOTAL mutants=70 killed=70 survived=0 errors=0 controls=62
control_fail=0`, rc 0; 2026-12-01T06:31:55Z-06:34:21Z (146 s wall, REPORTED), v26.8.2, one run, `quiet-lock.mjs run
--strict`, host "QUIET (load1 1.61, baseline 1.34, 12 cores)". Per-area counts below are read per mutant name from
the MUTANT lines (`r2/U3-E-fill.pl`; the 10 rows cover all 70 names).
| Area | Mutants (killing row) | Current sha | Final sha |
| --- | --- | --- | --- |
| v1 reviewer survivors (B3) | MB2 (selftest `--runs 1` refused), MB3 (selftest duplicate `R ok`), MJ1 (`B3-attr-global`), MJ2_fn (`B3-fn-proto-add`), MJ2_prom (`B3-promise-finally`; MJ2 re-anchored on the walk in U2-C6) | 5/5 killed | 5/5 killed |
| B4 NUL | MB4_raw_nul (selftest canned raw NUL), M_fmt (`B4-nulkey`) | 2/2 killed | 2/2 killed |
| TRUST | MC1_after_rok (selftest), MC1_pipes (selftest), M_ws (`C1-binswap`), M_exit (`C1-exit-append`), M_fd1own (`C1-console-log`), M_fd1own_uncond (`C1-module-pipe`), M_drain (`C1-detached-inherit`) | 7/7 killed | 7/7 killed |
| PLIVE, g0 | M_trace (`empty`), M_canary (`C2-trace-awk-dead`), M_g0 (`NB-g0-nonconverge`) | 3/3 killed | 3/3 killed |
| PROTSTATE | M_pext, M_pproto, M_gext, M_gproto (C3 rows) | 4/4 killed | 4/4 killed |
| HANDLES | M_destroyed, M_hasref, M_hookwin, M_hookoff, M_destroyed_type, M_hasref_type, M_xline, M_drift_awk, M_drift_awk2, M_xrule | 10/10 killed | 10/10 killed |
| PROMISEHOOK | M_trackp (`C4-promise-hook`), M_phguard, M_phguard_canary, M_phguard_run (selftest) | 4/4 killed | 4/4 killed |
| SCOPE + LSNITER | M_env_drop, M_lsn_drop, M_ctor_drop, M_mod_drop, M_env_leak, M_observer, M_lsn_identity, M_lsn_gone, M_diff_changed, M_diff_deleted, M_fd3_scope, M_grep_scope, M_lsn_iter, M_events_type, M_events_drift, M_events_elem | 16/16 killed | 16/16 killed |
| PROTOS | M_hidden_arr, M_dedup, M_walk_gget, M_walk_pget, M_walk_g1obs, M_walk_off, M_walk_floor | 7/7 killed | 7/7 killed |
| runners | M_refuse, M_mm_line, M_mm_clean, M_mprem, M_pty_skip, M_pty_on, M_broken, M_atk_exit, M_atk_xpass_exit, M_atk_xpass, M_atk_todo, M_atk_tag | 12/12 killed | 12/12 killed |
Area grouping is this document's; the per-mutant reading is in the log.
ia-r2-fix: the table grows (MUTANTS.tsv `e4b62f3f`, 81 rows at FX-DOC read 2026-12-01T08:52Z, not final; CASES rev 11
`fb3a643e` freezes 98 reason tokens), and run-mutants.sh (final `28f6bc20`) counts KILLED only when the killing row FAILs AND
the binding token is in its full reading, else WRONG-REASON fails the run (Q-IA-MUTREASON (a)). Final sha (FX-D4,
prototype `7437e3c3`, MUTANTS.tsv `c4d171cf`, 98 rows, tokens CASES rev 13 `ceff0b2c`): `TOTAL mutants=98 killed=98
wrong_reason=0 survived=0 timeouts=0 errors=0 controls=87 control_fail=0` (`fx/FX-D4-mutants.log`, section 7.6).

### 3.6 Mocks inventory for `mocks/import-audit/` (folded from `r2/U3-D3-INVENTORY.md` `7d5a7be9`)
Kinds: C = a class the tool claims (DIRTY, exact record); S = SAME (A/A, CLEAN); L = documented limit with its
verdict; G = guard / refusal (NO-VERDICT by design); R = real code. "v24+" = v24.22.3, v26.3.1, v26.8.2, v27-alpha;
on v22.23.5 every audit row reads NO-VERDICT with the PromiseHook line (Q-IA-PROMISEHOOK (a)), so the v22 column is
not repeated. Every Evidence cell names the row whose Phase D log carries the proof (D1 = `U3-D1-matrix.sh`, D2 =
`U3-D2-realcode.sh`, D4 = `U3-D4-mutants.sh`).
Evidence prefixes: `rp:` run-probes row, `atk:` / `ast:` attack / assert row, `W:` v22 witness, `st:` self-test check
(Phase D proof = its D4 control line), `mut:` mutant, `D2:` real-code row.
Phase D column (REPORTED, QUIET, one run per step, 2026-12-01; filled by `r2/U3-E-invcheck.sh` `024fc5aa`, output
`r2/U3-E-invcheck.out` `3de22490`, whose 4 must-fail rows read CHECK); the script resolves `st:` tokens to the D4 control total, not per check -- each cited check's CONTROL line was confirmed by hand, and IA-G4's `st:nullctl` has none: `<token> p/t` = p of t row readings PASS / KILLED
/ MATCH. `rp:` / `atk:` / `ast:` count every row of that id on the 4 v24+ nodes (D1 logs; an id with a premise row and a
tool row counts 2 per node); `W:` = v22.23.5 witness rows (D1 summary); `mut:` = D4 MUTANT lines KILLED; `D2:` = D2
rows MATCH on v26.8.2 (`D2:v22-all` = the 32 v22.23.5 rows); `st:` = D4 control lines PASS (v26.8.2 only: v2 `--self-test` has a log only on v26.8.2, `r2/U2-C6-b2-selftest.log`, although it sits under the v24+ column); `D1:V22GUARD` = the three
v22.23.5 runner rows of the D1 summary. Every token resolved: 74 rows PASS, IA-L5 points below; IA-G4 and IA-L7 keep "none" (gaps listed below).

v1 rows carried forward (changes marked):
| id | kind | class | v2 expected (v24+) | evidence | Phase D |
| --- | --- | --- | --- | --- | --- |
| IA-C1 | C | global added | `G added __ia_added x1` | rp:add-global | PASS: rp:add-global 8/8 |
| IA-C2 | C | global value changed | `G changed queueMicrotask x1` | rp:change-global | PASS: rp:change-global 8/8 |
| IA-C3 | C | global deleted | `G deleted btoa x1` | rp:delete-global | PASS: rp:delete-global 8/8 |
| IA-C4 | C | global accessor replaced | `G changed crypto x1` | rp:A5-replace-crypto, D2:LiteStatsMath | PASS: rp:A5-replace-crypto 4/4 D2:LiteStatsMath-untouched 1/1 |
| IA-C5 | C | accessor installed, never invoked | DIRTY, no throw | rp:A5-accessor-no-invoke | PASS: rp:A5-accessor-no-invoke 4/4 |
| IA-C6 | C | prototype method replaced | `G proto Array.map [changed] x1` | rp:A1-replace-array-map, D2:LiteArena / LiteUndo | PASS: rp:A1-replace-array-map 4/4 D2:LiteArena-untouched 1/1 D2:LiteUndo-untouched 1/1 |
| IA-C7 | C | prototype symbol key added | `G proto Array.Symbol(lite.ia.sym) [added] x1` | rp:A2-symbol-array-proto, D2:LiteYggdrasil | PASS: rp:A2-symbol-array-proto 4/4 D2:LiteYggdrasil-untouched 1/1 |
| IA-C8 | C | prototype method deleted | `G proto Array.at [deleted] x1` | rp:delete-proto-prop | PASS: rp:delete-proto-prop 8/8 |
| IA-C9 | C | ref'd handle | `H Timeout x1` (exact) | rp:C4-open-timer, D2:LiteFastBit32 / LiteBinaryReader | PASS: rp:C4-open-timer 4/4 D2:LiteFastBit32-untouched 1/1 D2:LiteBinaryReader-untouched 1/1 |
| IA-C10 | C | protector invalidated | `P ArrayIteratorLookupChain x1` / `P ArraySpeciesLookupChain x1` | rp:protector-array-iter, rp:assert-species-protector | PASS: rp:protector-array-iter 8/8 rp:assert-species-protector 4/4 |
| IA-C11 | C | transitive dep + CJS dirty | `G added ... x1` | rp:B3-transitive-parent, rp:B2-cjs-dirty | PASS: rp:B3-transitive-parent 4/4 rp:B2-cjs-dirty 4/4 |
| IA-C12 | C | primordial tamper resistance (not "immune") | 3 `G proto` records + `P ArrayIteratorLookupChain x1` | rp:tamper-primordials | PASS: rp:tamper-primordials 8/8 |
| IA-S1 | S | empty ESM A/A | CLEAN, floors met. CHANGED: v1 pipe / PTY A/A retracted | rp:empty, rp:C5-empty-AA, rp:C6-empty-AA, W:empty.mjs | PASS: rp:empty 4/4 rp:C5-empty-AA 4/4 rp:C6-empty-AA 4/4 W:empty.mjs 1/1 |
| IA-S2 | S | clean CJS | CLEAN | rp:B2-cjs-clean | PASS: rp:B2-cjs-clean 4/4 |
| IA-S3 | S | path-length A/A | CLEAN, same baseline | rp:short-vs-long-AA | PASS: rp:short-vs-long-AA 4/4 |
| IA-S4 | S | tricky path characters (8 dirs incl. `-`) | CLEAN | rp:dir rows (8) | PASS: rp:dir[*] 32/32 |
| IA-S5 | S | heavy import-time allocation | CLEAN; young GCs REPORTED only | rp:B8-alloc-reported-only | PASS: rp:B8-alloc-reported-only 4/4 |
| IA-L1 | L | global added then deleted | CLEAN (net-state snapshot) | rp:assert-add-then-remove | PASS: rp:assert-add-then-remove 4/4 |
| IA-L2 | L | handle closed inside the window | CLEAN (ref'd and unref'd) | rp:C4-cleared-timer, rp:C4-cleared-unref-timer | PASS: rp:C4-cleared-timer 4/4 rp:C4-cleared-unref-timer 4/4 |
| IA-L3 | C (was L) | unref'd timer left open | CHANGED: `H Timeout(unref) x1` (Q-IA-HANDLES (a)); v1 CLEAN | rp:C4-unref-timer, mut:M_hookwin / M_hookoff | PASS: rp:C4-unref-timer 4/4 mut:M_hookwin 1/1 mut:M_hookoff 1/1 |
| IA-L4 | C (was L) | prototype outside v1's fixed 5 | CHANGED: `G proto Set.__ia_set [added] x1` (Q-IA-PROTOS (a), lands at `75498358`) | rp:C6-proto-set-add, mut:M_walk_off | PASS: rp:C6-proto-set-add 4/4 mut:M_walk_off 1/1 |
| IA-L5 | split | listener / env / Error ctor | CHANGED: now claims N-E*, N-L*, N-CT1 (Q-IA-SCOPE (a)) | below | see N-E1..N-E3, N-L1..N-L4, N-CT1 (below) |
| IA-L6 | L | Worker spawned at import | CLEAN `limit` under stdout file / pipe / PTY | rp:C5-limit-worker-{file,pipe,pty}, ast:worker-handles | PASS: rp:C5-limit-worker-{file,pipe,pty} 12/12 ast:worker-handles 12/12 |
| IA-L7 | L | post-window timer callback mutation | `H Timeout x1` (the late global is post-window) | no v2 row (gap) | none |
| IA-G1 | G | TLA hang with ref'd handle | `timed out after 1s` | rp:A6-hang-tla | PASS: rp:A6-hang-tla 4/4 |
| IA-G2 | G | bare unsettled TLA | `driver exited 13` | rp:A6-unsettled-tla | PASS: rp:A6-unsettled-tla 4/4 |
| IA-G3 | G | import throws | `missing or duplicate R ok` | rp:throws | PASS: rp:throws 8/8 |
| IA-G4 | G | null-control drift | `null control: run k differs` | st:nullctl only (no mutant kills through it; gap) | none |
| IA-G5 | G | CLI / flag / `--out` refusals | rc 2, 0 spawns | st:B3/MB2, rp:NB-runner-no-node | PASS: st:D4-controls 62/62 rp:NB-runner-no-node 4/4 |
| IA-G6 | G | zero-evidence / forged fd 3 | NO-VERDICT | st:B3/MB3, st trailing line, rp:zero-evidence-reject | PASS: st:D4-controls 62/62 st:D4-controls 62/62 rp:zero-evidence-reject 4/4 |
| IA-R1 | R | real code clean (7 pkgs) | v26.8.2 CLEAN, empty set (exact) | D2:*-untouched | PASS: D2:*-untouched 8/8 |
| IA-R2 | R | real transitive peer dep (LiteUndo -> lite-signal) | v26.8.2 CLEAN exact | D2:LiteUndo-untouched | PASS: D2:LiteUndo-untouched 1/1 |
| IA-R3 | R | injected faults (8) + premise + premise-ctl | v26.8.2 exactly the one record | D2:*-injected, *-premise, *-premise-ctl | PASS: D2:*-injected 8/8 D2:*-premise 8/8 D2:*-premise-ctl 8/8 |

New v2 classes:
| id | kind | class | v2 expected (v24+) | evidence | Phase D |
| --- | --- | --- | --- | --- | --- |
| N-PS1 | C | prototype made non-extensible | `G proto Object [extensible] x1` | rp:C3-prevent-ext-obj, rp:assert-freeze-array-proto, mut:M_pext | PASS: rp:C3-prevent-ext-obj 4/4 rp:assert-freeze-array-proto 4/4 mut:M_pext 1/1 |
| N-PS2 | C | prototype `[[Prototype]]` changed | `G proto Map [prototype] x1` (Array: + `P NoElements x1`) | rp:C3-setproto-map, rp:C3-setproto-arr, mut:M_pproto | PASS: rp:C3-setproto-map 4/4 rp:C3-setproto-arr 4/4 mut:M_pproto 1/1 |
| N-PS3 | C | globalThis non-extensible | `G extensible x1` | rp:C3-prevent-ext-glob, atk:prevent-ext-globalthis, mut:M_gext | PASS: rp:C3-prevent-ext-glob 4/4 atk:prevent-ext-globalthis 4/4 mut:M_gext 1/1 |
| N-PS4 | C | globalThis `[[Prototype]]` changed | `G prototype x1` | rp:C3-setproto-glob, mut:M_gproto | PASS: rp:C3-setproto-glob 4/4 mut:M_gproto 1/1 |
| N-H1 | C | unref'd timer (= IA-L3) | `H Timeout(unref) x1` | rp:C4-unref-timer | PASS: rp:C4-unref-timer 4/4 |
| N-H2 | C | child process with pipes | `H PipeWrap x3;H ProcessWrap x1` (exact) | rp:C1-module-pipe | PASS: rp:C1-module-pipe 4/4 |
| N-H3 | C | module's own async hook | `P PromiseHook x1` (exact, v24+) | rp:C4-promise-hook, mut:M_trackp | PASS: rp:C4-promise-hook 4/4 mut:M_trackp 1/1 |
| N-E1 | C | env var added | `E added <K> x1`, value never printed or stored | rp:C5-env-write, mut:M_env_drop / M_env_leak | PASS: rp:C5-env-write 4/4 mut:M_env_drop 1/1 mut:M_env_leak 1/1 |
| N-E2 | C | env var changed | `E changed IA_ENV_PRESET x1` | rp:C5-env-change, mut:M_diff_changed | PASS: rp:C5-env-change 4/4 mut:M_diff_changed 1/1 |
| N-E3 | C | env var deleted | `E deleted IA_ENV_PRESET x1` | rp:C5-env-delete, mut:M_diff_deleted | PASS: rp:C5-env-delete 4/4 mut:M_diff_deleted 1/1 |
| N-L1 | C | listener added | `L exit [added] x1` | rp:C5-exitcode-listener, rp:C5-exit-append-listener | PASS: rp:C5-exitcode-listener 4/4 rp:C5-exit-append-listener 4/4 |
| N-L2 | C | listener removed | `L warning [removed] x1` | rp:C5-listener-remove, mut:M_lsn_gone | PASS: rp:C5-listener-remove 4/4 mut:M_lsn_gone 1/1 |
| N-L3 | C | listener swapped | `L warning [added] x1;L warning [removed] x1` | rp:C5-listener-swap, mut:M_lsn_identity | PASS: rp:C5-listener-swap 4/4 mut:M_lsn_identity 1/1 |
| N-L4 | C | listeners read without EventEmitter methods | exact 4 records, no `[removed]` noise | rp:C5-exitrw-listener, mut:M_lsn_iter | PASS: rp:C5-exitrw-listener 4/4 mut:M_lsn_iter 1/1 |
| N-M1 | C | builtin export replaced | `M node:fs.readFileSync [changed] x1` | rp:C5-fspatch, rp:C5-binswap-fs, mut:M_mod_drop | PASS: rp:C5-fspatch 4/4 rp:C5-binswap-fs 4/4 mut:M_mod_drop 1/1 |
| N-M2 | C | builtin export added as a trap getter (never invoked) | `M node:fs.__ia_fs_trap [added] x1` | rp:C5-fs-trap-getter, mut:M_observer | PASS: rp:C5-fs-trap-getter 4/4 mut:M_observer 1/1 |
| N-M3 | S | builtin read lazily (zero observer) | CLEAN, empty set | rp:C5-fs-lazy-read | PASS: rp:C5-fs-lazy-read 4/4 |
| N-CT1 | C | Error ctor keys | `G ctor Error.prepareStackTrace [changed] x1;G ctor Error.stackTraceLimit [changed] x1` | rp:C5-error-ctor, mut:M_ctor_drop | PASS: rp:C5-error-ctor 4/4 mut:M_ctor_drop 1/1 |
| N-P1 | C | fd-1 truncation cannot erase the trace | `P ArraySpeciesLookupChain x1` | rp:C1-fd1-ftruncate, mut:M_fd1own | PASS: rp:C1-fd1-ftruncate 4/4 mut:M_fd1own 1/1 |
| N-T1 | C | forged record appended at exit | `G added __ia_exit_append x1` only | rp:C1-exit-append, mut:M_exit | PASS: rp:C1-exit-append 4/4 mut:M_exit 1/1 |
| N-T2 | S | console.log at import | CLEAN, empty set | rp:C1-console-log, rp:C5-console-log, W:console-log.mjs | PASS: rp:C1-console-log 4/4 rp:C5-console-log 4/4 W:console-log.mjs 1/1 |
| N-T3 | S | stdin pipe vs /dev/null | CLEAN both | rp:B2-stdin-pipe-vs-null, rp:attack-stdin-{null,file,pipe} | PASS: rp:B2-stdin-pipe-vs-null 4/4 rp:attack-stdin-{null,file,pipe} 12/12 |
| N-K1 | C | NUL in a global key | `G added ia\0nul x1;G added __ia_evil x1` | rp:B4-nulkey, atk:nulkey, mut:M_fmt | PASS: rp:B4-nulkey 4/4 atk:nulkey 4/4 mut:M_fmt 1/1 |
| N-K2 | G | raw NUL byte in fd 3 | NO-VERDICT before awk / grep | st:B4 canned raw NUL, mut:MB4_raw_nul | PASS: st:D4-controls 62/62 mut:MB4_raw_nul 1/1 |
| N-G1 | G | PLIVE dead trace | NO-VERDICT (missing `P ArraySpeciesLookupChain`) | rp:C2-trace-awk-dead, mut:M_trace / M_canary | PASS: rp:C2-trace-awk-dead 4/4 mut:M_trace 1/1 mut:M_canary 1/1 |
| N-G2 | S | PLIVE canary isolation | canary record never in MODULE's verdict | rp:C2-plive-canary-isolated | PASS: rp:C2-plive-canary-isolated 4/4 |
| N-G3 | G | PromiseHook guard | NO-VERDICT on v22.23.5 (canary; ` in run k` from a run) | W:* (8 modules), D2 v22 rows, every v22 tool row (V22GUARD), mut:M_phguard* | PASS: W:* 8/8 D2:v22-all 32/32 D1:V22GUARD 3/3 mut:M_phguard* 3/3 |
| N-G4 | G | descendant holds fd 1 / 3 | NO-VERDICT within the bound, no orphan | rp:C1-detached-inherit, mut:M_drain | PASS: rp:C1-detached-inherit 4/4 mut:M_drain 1/1 |
| N-G5 | G | drift: `Timeout._destroyed` not boolean | NO-VERDICT | rp:C4-destroyed-drift, mut:M_destroyed* | PASS: rp:C4-destroyed-drift 4/4 mut:M_destroyed* 2/2 |
| N-G6 | G | drift: `Timeout.hasRef()` not boolean | NO-VERDICT | rp:C4-hasref-drift, mut:M_hasref* | PASS: rp:C4-hasref-drift 4/4 mut:M_hasref* 2/2 |
| N-G7 | G | drift: `process._events` not an object | NO-VERDICT | rp:C5-events-type-drift, mut:M_events_type | PASS: rp:C5-events-type-drift 4/4 mut:M_events_type 1/1 |
| N-G8 | G | drift: `_events` entry neither fn nor array | NO-VERDICT | rp:C5-events-entry-drift, W:events-entry-drift.mjs, mut:M_events_drift | PASS: rp:C5-events-entry-drift 4/4 W:events-entry-drift.mjs 1/1 mut:M_events_drift 1/1 |
| N-G9 | G | drift: `_events` array element not fn | NO-VERDICT | rp:C5-events-elem-drift, mut:M_events_elem | PASS: rp:C5-events-elem-drift 4/4 mut:M_events_elem 1/1 |
| N-G10 | G | g0 non-convergence | NO-VERDICT | rp:NB-g0-nonconverge, mut:M_g0 | PASS: rp:NB-g0-nonconverge 4/4 mut:M_g0 1/1 |
| N-G11 | G | fd 1 / fd 3 must be pipes | refusal | st:C1/TRUST pipes, mut:MC1_pipes | PASS: st:D4-controls 62/62 mut:MC1_pipes 1/1 |
| N-G12 | G | watchdog leaves no orphan | CLEAN, 0 leftover `sleep` | rp:NB-watchdog-no-orphan | PASS: rp:NB-watchdog-no-orphan 4/4 |
| N-G13 | G | dead PROTOS walk | NO-VERDICT (empty or malformed baseline) | rp:C6-dead-walk, mut:M_walk_floor | PASS: rp:C6-dead-walk 4/4 mut:M_walk_floor 1/1 |
| N-L8 | L | unhandled rejection at import | CLEAN `limit` | rp:C5-limit-unhandled, atk:unhandled | PASS: rp:C5-limit-unhandled 4/4 atk:unhandled 4/4 |
| N-L9 | L | `process.exitCode` set at import | CLEAN `limit` | rp:C5-limit-setexit, atk:setexit | PASS: rp:C5-limit-setexit 4/4 atk:setexit 4/4 |
| N-L10 | L | Worker handles x3 stdout modes (= IA-L6) | CLEAN `limit` x3 | rp:C5-limit-worker-{file,pipe,pty} | PASS: rp:C5-limit-worker-{file,pipe,pty} 12/12 |
| N-C6a | C | walked prototype outside v1's 5 | `G proto Set.__ia_set [added] x1` | rp:C6-proto-set-add, mut:M_walk_off | PASS: rp:C6-proto-set-add 4/4 mut:M_walk_off 1/1 |
| N-C6b | C | hidden intrinsic | `G proto %ArrayIterator%.next [changed] x1;P ArrayIteratorLookupChain x1` | rp:C6-proto-hidden-iter, mut:M_hidden_arr | PASS: rp:C6-proto-hidden-iter 4/4 mut:M_hidden_arr 1/1 |
| N-C6c | C | one prototype reached twice reports once | single `G proto %IteratorPrototype%.__ia_iter_proto [added] x1` | rp:C6-proto-dedup, mut:M_dedup | PASS: rp:C6-proto-dedup 4/4 mut:M_dedup 1/1 |
| N-C6d | C / S | walk never invokes getters | `G proto Set.__ia_set_trap [added] x1`; pre-g0 traps -> CLEAN, 0 records | rp:C6-proto-trap-getter, rp:C6-walk-no-getter, mut:M_walk_gget / M_walk_pget / M_walk_g1obs | PASS: rp:C6-proto-trap-getter 4/4 rp:C6-walk-no-getter 4/4 mut:M_walk_gget 1/1 mut:M_walk_pget 1/1 mut:M_walk_g1obs 1/1 |

Inventory diff vs v1 3.5: moved L -> C: IA-L3, IA-L4, IA-L5 (split); still limits: IA-L1, IA-L2, IA-L6, IA-L7, new
N-L8, N-L9; new guards N-G1..13, N-K2; real-code rows now exact sets (rev 2) with a premise-ctl teeth row.
Gaps with no Phase D row: IA-L7 (post-window timer); IA-G4 (self-test only, no killing mutant); an empty-module
stdout-PTY A/A (v2 runs a stdout PTY only for the Worker limit row). Note: the draft inventory marked IA-L4, N-C6a-d
and N-G13 "pending C6 sha"; C6 landed at `75498358` (`fin/REPORT-U2-C6.md`), so they are listed here as current rows.

---

## 4. Maintainer Rulings (`Q-IA-*`)

### 4.1 The 17 ids ruled 2026-11-27 (v1 section 4 RULED block, verbatim; "section 6.5" means v1's section 6.5)

**RULED 2026-11-27 (~18:30Z, maintainer, AskUserQuestion sitting in the ia-1.4.0 burst): all 17 ids (a)
Recommended.** Ruling text = the (a) option text; for the amended / new ids that is section 6.5, which supersedes
the same ids below. Quoted answers:
- Q-IA-INTAKE "(a) ia-r2 round (Recommended)"; Q-IA-TRUST "(a) Threat model + hardening (Recommended)";
  Q-IA-SCOPE "(a) 4 snapshots + limits (Recommended)"; Q-IA-HANDLES "(a) Init hook + H Timeout(unref)
  (Recommended)" -- all four as amended in 6.5.
- Q-IA-PROTSTATE "(a) Extensible + proto (Recommended)"; Q-IA-PLIVE "(a) Canary per audit (Recommended)" -- new, 6.5.
- Q-IA-PROTOS "(a) All reachable + 11 hidden (Recommended)"; Q-IA-SPEC "(a) File paths only (Recommended)";
  Q-IA-TRANS "(a) Record-only (Recommended)"; Q-IA-NOISE "(a) Fixed-point g0 (Recommended)" (with the 6.3
  convergence check); Q-IA-PROTKEY "(a) Exact P <CellName> (Recommended)"; Q-IA-WINDOW "(a) Right after import()
  (Recommended)"; Q-IA-ALLOC "(a) --trace-gc REPORTED (Recommended)"; Q-IA-FNEV "(a) Drop it (Recommended)";
  Q-IA-NCTL "(a) Local in the tool (Recommended)"; Q-IA-ENVLIB "(a) Local, as shipped tools (Recommended)";
  Q-IA-NODEFLOOR "(a) Node >= 22 + Linux CI (Recommended)".
- Sitting note: the Q-IA-PROTSTATE question said "premises hold" for all three cases; only the Object.prototype case
  (assert set) has a premise pre-run; the globalThis and Map.prototype rows (attack set) have none (6.4).

### 4.2 Ruling text of the 17 ids and their v2 status (not re-ruled)
The full option text (all options, with v1 evidence) is in v1 RESEARCH.md (git HEAD, `728b16a2`) section 4 and 6.5.
The ruled (a) text of the six amended / new ids, as v1 6.5 records it:
- **Q-IA-INTAKE (a):** "One more research round "ia-r2" in its own burst: a coder on this drop applies the 6.3
  LITERAL fixes and the ruled DESIGN items, adds rows for every U2 attack, U3 assert case and U4 attack (missed effects
  expected as ruled), re-runs everything on 5 nodes under the lock; one Opus recheck ->
  `.handoff/research/post-1.0/RECHECK-import-audit.md` (ADOPT needed); then the Linux x64 capture; then
  `PROPOSAL-import-audit.md` and the planner." v2: this round; the 5-node re-run is Phase D (done 2026-12-01, 2.5); the recheck,
  the Linux capture and the PROPOSAL follow.
- **Q-IA-TRUST (a):** "State the threat model: accidental side effects only; a hostile in-process module can always
  forge its own audit. Add the cheap hardening: capture `const _writeSync = writeSync` and
  `const _reallyExit = process.reallyExit` before `import()`, exit through `_reallyExit(0)`; make fd 3 and fd 1 pipes
  read by the bash side (no in-place truncate / overwrite); FD3_CHECK_AWK refuses any line after `R ok`; binswap and
  exitrw become rows that must read DIRTY." v2: built; FD1-OWN and Q-IA-DRAIN close its two side effects (F1, F2).
- **Q-IA-PLIVE (a):** "One canary spawn per audit (same node and flags) of a module that sets
  `Array[Symbol.species]`; require `P ArraySpeciesLookupChain`, else NO-VERDICT." v2: built.
- **Q-IA-PROTSTATE (a):** "Also record `Object.isExtensible` and the `Object.getPrototypeOf` identity (bound
  primordials) of globalThis and every snapshotted prototype in g0 / g1; a difference emits
  `G proto <Name> [extensible]` / `G proto <Name> [prototype]` (`G extensible` / `G prototype` for globalThis)." v2:
  built; with Q-IA-PROTOS (a) "every snapshotted prototype" now covers the walk.
- **Q-IA-HANDLES (a):** "An async_hooks init hook enabled only around `import()`; at window end keep Timeout
  resources with `!res._destroyed`; report live unref'd ones as `H Timeout(unref)` next to the
  `getActiveResourcesInfo()` multiset. Cost: `_destroyed` is an internal field, so it needs proving on 5 nodes plus
  mutants." v2: built, with `trackPromises: false` per Q-IA-PROMISEHOOK (a); the 5-node mechanism premises are a
  subset (2.4); the full 5-node proof is Phase D D1 (2.5): PASS on v24+, NO-VERDICT on v22.23.5 by ruling.
- **Q-IA-SCOPE (a):** "1.4.0 adds zero-observer snapshots of `process.env` (own keys / values), process listeners
  (`eventNames()` + `rawListeners()` identity), `Error` constructor own descriptors, and builtin-module export
  descriptors (node:fs, node:module, ... with the same snapDesc); unhandled rejections at import, `process.exitCode`
  and a Worker left running are documented limits." v2: built with two departures, both recorded: listeners are read
  from `process._events` (Q-IA-LSNITER (a), ruled); the builtin list is node:fs, node:url, node:async_hooks only --
  node:module is NOT snapshotted (zero observer: the driver does not load it; CASES rev 2, an orchestrator decision,
  since ruled Q-IA-BUILTINS (a) 2026-12-01T07:09Z, its premise "node:module not loaded at startup" HOLDS on 5 nodes,
  section 7.3; -h "Not detected" lists it).

The other eleven, ruled answer and v2 status:
- Q-IA-PROTOS "(a) All reachable + 11 hidden": built in U2-C6 (`75498358`); walk choices W1-W5 ruled Q-IA-WALK (a)
  2026-12-01T07:09Z, widened by Q-IA-STATICS (a) (4.3, 4.4).
- Q-IA-SPEC "(a) File paths only", Q-IA-TRANS "(a) Record-only", Q-IA-PROTKEY "(a) Exact P <CellName>", Q-IA-WINDOW
  "(a) Right after import()", Q-IA-FNEV "(a) Drop it", Q-IA-NCTL "(a) Local in the tool", Q-IA-ENVLIB "(a) Local, as
  shipped tools": unchanged in v2.
- Q-IA-NOISE "(a) Fixed-point g0" with the convergence check: built (`NB-g0-nonconverge`, M_g0). Its v1 evidence
  clause "15/15 `CLEAN` across all 5 Nodes x {file, pipe, PTY}" is the zero-evidence A/A (0.2 item 2): the fixed
  point itself stands on `v1ev/D-diag-3discoveries.log` and the v2 empty A/A rows.
- Q-IA-ALLOC "(a) --trace-gc REPORTED": unchanged; the -h tier word was fixed by Q-IA-GCTIER (a) "REPORTED only" in
  ia-r2-fix (1.2).
- Q-IA-NODEFLOOR "(a) Node >= 22 + Linux CI": for import-audit superseded by Q-IA-NODEFLOOR-R2 (a) "Node >= 24 + refuse 22"
  (2026-12-01T07:09Z, 4.3; Linux CI legs for import-audit: 24 and 26). Its v1 evidence clause "15/15 B4 A/A PASS" is the zero-evidence A/A.

### 4.3 Ruled in the ia-r2 burst (maintainer, AskUserQuestion; `fin/RULINGS.md`)
- **Q-IA-PROMISEHOOK -> (a)**, ruled 2026-11-30T07:17:32Z. Option text as asked: "(a) guard (Recommended) --
  trackPromises:false + fail closed: if the PromiseHook cell is invalidated before the start marker, NO-VERDICT. v24+
  keep DIRTY; v22.23.5 reads NO-VERDICT on every audit (effectively re-opens Q-IA-NODEFLOOR)." Other options offered:
  (b) guard + v22 fallback spawn; (c) document limit; leave for recheck. Evidence: `fin/REPORT-U2-C4.md`,
  `r2/U2-C4-finding.log`.
- **Q-IA-DRAIN -> (a)**, ruled 2026-11-30 (07:17Z sitting): NO-VERDICT: "Keep the built behaviour: that run's output
  may be incomplete, so no verdict. A module that starts a daemon at import gets no verdict." Evidence:
  `fin/REPORT-U2-A.md` T3, `r2/U2-A-*.log`. (`fin/RULINGS.md` records only the (a) text; the option set as written by
  U2-A was (a) NO-VERDICT "fd 1/3 held open by a descendant", (b) DIRTY with a new record such as
  `H descendant-holds-fd x1`.)
- **Q-IA-LSNITER -> (a)** "read _events", ruled 2026-11-30T07:28:28Z: "Read listeners without EventEmitter methods:
  process._events via captured getOwnPropertyDescriptor + Reflect.ownKeys, index-loop copies, same identity compare;
  drift guard (_events not object / entry not fn or array) -> NO-VERDICT. Internal field: needs a 5-node proof + drift
  mutants; departs from the ruled 'eventNames() + rawListeners()' wording." Other options offered: (b) document
  limit; (c) fail closed on a changed Array iterator; leave for recheck. Evidence: `fin/REPORT-U2-C5.md` finding 2
  (exitrw raw record line).
- Not a ruling: the `C5-error-ctor` expectation change is an orchestrator CASES rev 5 on raw proof (section 6).

**RULED 2026-12-01T07:09Z** (maintainer, AskUserQuestion, one sitting; put by the main session claude-opus-5-5). Quoted
verbatim from `rc/RECHECK-import-audit.md` section 8 (also `fin/RULINGS.md`); the binding text of each id is its option
text in RECHECK section 4 (the five drafted ids: section 4.4 below):
"Every id took its recommended option; the binding text is that option's full text in section 4 (the five drafted ids:
.handoff/ia-r2-finish/QIDS-part3.md), with the sitting's clarifications noted.
- Q-IA-NODEFLOOR-R2 (a) "Node >= 24 + refuse 22": refuse on Node 22 before any spawn, exit 2, named reason "Node 22:
  trackPromises unsupported, the PromiseHook guard cannot hold"; Linux CI legs for import-audit: 24 and 26.
- Q-IA-V22CI (a) "Skip 22 by name": node-22 leg prints `SKIP <step>: Node >= 24 (Q-IA-NODEFLOOR-R2 (a))` per ia step
  and the verdict pins it; 24 / 26 keep `^OVERALL PASS$` + ia-attacks `^TOTAL rows=17 pass=17 mismatch=0 todo=0
  xpass=0$`, continue-on-error dropped (main-session .github edit).
- Q-IA-PRESPENT (a) "Any spent cell = NO-VERDICT" (S <cell> from TRACE_AWK at st == 0; 5-node empty A/A raw check
  first; a cell spent today gets its own ruling).
- Q-IA-STATICS (a) "Extend the walk" (`G static <Global>.<key> [added|changed|deleted]`; 5-node A/A CLEAN, floor, rows
  `console.log =` / `Math.random =` / `Buffer.prototype =`, mutants).
- Q-IA-LSNORDER (a) "Document only".
- Q-IA-PREMCAP (a) "Watchdog + named timeout" ("premise timed out after Ns"; hang-premise mutant row).
- Q-IA-RUNNERTEETH (a) "Fix in the fix unit" (lanes_ok + lane-zero-reject[n] rows + mutants; TODO_ROWS removed or a
  red-TODO row; blocker 3 literal fix).
- Q-IA-MUTREASON (a) "Binding reason token" (WRONG-REASON fails the run; blocker 7 rows + mutants in the same unit).
- Q-IA-FORMATS (a) "Adopt built formats", including `G static <Global>.<key> [state]` from Q-IA-STATICS (a); X / S stay
  internal NO-VERDICT text; the fix unit adds blocker 12's evidence line.
- Q-IA-WALK (a) "Adopt W1-W5", widened by Q-IA-STATICS (a) (namespace objects' own members snapshotted; their inner
  constructors' prototypes not descended, listed under -h "Not detected"); blocker 12's evidence line.
- Q-IA-BUILTINS (a) "Driver's own imports" (node:fs, node:url, node:async_hooks); the fix unit checks the premise
  "node:module not loaded at startup" on 5 nodes; if false, the id comes back to the maintainer.
- Q-IA-GCTIER (a) "REPORTED only" (wording fix inside Q-IA-ALLOC (a))."

**RULED 2026-12-01T08:29Z: Q-IA-STATICS-ACCESSOR -> (b) "Allowlist node's lazy globals"** (maintainer, AskUserQuestion
put by the main session; raised by ia-r2-fix from `fx/FX-P-T5-batch2.log`:4-15; `fin/RULINGS.md` last section). Ruling
text, verbatim: "A named allowlist of node's own lazy accessor globals (Buffer first) whose getter is run ONCE before g0,
the value then snapshotted like a data global. Needs: the 5-node empty A/A still CLEAN with an empty record set, proof
that the getter run loads nothing MODULE could observe (moduleLoadList before / after), ST-buffer-proto then DIRTY `G
static Buffer.prototype [changed] x1`, and a mutant per entry (law 4)." Main-session conditions relayed with it: the
allowlist starts with Buffer only, unless the 5-node check names other lazy accessor globals that pass the same proof
(each entry proven, never assumed); if the moduleLoadList proof shows the getter loads something MODULE could observe:
STOP, FINDING + new Q-id, the entry does not ship. Outcome: section 7.3 (proof holds on 5 nodes; Buffer only).

### 4.4 The five ids drafted by ia-r2 part 3 -- RULED (a) 2026-12-01T07:09Z (option text kept as asked)
Drafted with full option text by ia-r2 part 3 (`fin/QIDS-part3.md`); recommended first. Ruled early, in the recheck
sitting (quoted in 4.3), not in the PROPOSAL handshake; each heading below carries its ruling line. This document rules
nothing itself.

#### Q-IA-NODEFLOOR-R2 -- the Node floor after Q-IA-PROMISEHOOK (a)
**RULED (a) "Node >= 24 + refuse 22", 2026-12-01T07:09Z.** Built in ia-r2-fix: the refusal comes right after the
`node --version` read (spawn count 1: that read is how the major is known; CASES rev 7 NF1, an orchestrator design
choice flagged for the re-recheck against the ruled "before any spawn"), before the `--v8-options` read, the canary and
every audit; exit 2 with the named reason. Rows NF-selftest-v22 / -v23 / -v24 / -garbage / -v22-v8flags (section 7).
Recheck note: (b)'s "no code change" was stale (RECHECK blocker 2).
Fact: v22.23.5 ignores `trackPromises: false`, so the tool's own init hook spends the PromiseHook protector and every
audit on v22 (canary included) reads NO-VERDICT "PromiseHook protector spent by the tool's own hook (trackPromises
unsupported)". Ruled text Q-IA-NODEFLOOR (a) "Node >= 22 + Linux CI" is unchanged so far.
- (a) Node >= 24 + refuse on 22 (Recommended) -- 1.4.0 import-audit supports Node >= 24 (v24 / v26 / v27 measured);
  on Node 22 it refuses before any spawn with exit 2 and the named reason "Node 22: trackPromises unsupported, the
  PromiseHook guard cannot hold" instead of spending a canary spawn to reach the same NO-VERDICT. Linux CI legs for
  this tool: 24 and 26. Replaces the ruled "Node >= 22" text for import-audit only.
  Evidence: every v22.23.5 audit row NO-VERDICT (r2/U2-C45b-5node.log, r2/U2-C6-b2-5node.log; Phase D D1 V22GUARD /
  PHGUARD rows, D2 v22 rows).
- (b) Keep "Node >= 22" (built behaviour) -- no code change; v22 reads NO-VERDICT on every audit and the README says
  so. Cost: the floor admits a node on which the tool can never give a verdict.
- (c) v22 fallback spawn -- on v22 run without the init hook (option (b) of Q-IA-PROMISEHOOK, not chosen
  2026-11-30): v22 loses `H Timeout(unref)` and the Timeout drift guards, so a v22 verdict means less than a v24+
  one. Re-opens a ruled id.
- (d) Leave for the recheck session.

#### Q-IA-FORMATS -- record formats not yet ruled (only `E added|changed|deleted <K>` is ruled)
**RULED (a) "Adopt built formats", 2026-12-01T07:09Z**, including `G static <Global>.<key> [state]` from Q-IA-STATICS
(a); X / S stay internal NO-VERDICT text (`S <cell>` since Q-IA-PRESPENT (a)).
- (a) Adopt the built formats (Recommended) -- `L <event> [added|removed]`, `M <builtin>.<key>
  [added|changed|deleted]`, `G ctor Error.<key> [added|changed|deleted]`, hidden-intrinsic labels `%Name%` (e.g.
  `G proto %ArrayIterator%.next [changed]`); `X <drift>` and `S PromiseHook` stay internal lines (`X` on fd 3, read by
  FD3_CHECK_AWK; `S` from TRACE_AWK, prototype line 584) that only ever become NO-VERDICT text, never a printed record. Same shape as the existing `G proto <Name>.<key> [state]`; every
  C5 / C6 row, expectation and mutant anchor is written against them. Evidence: every C5 / C6 row 4/4 PASS on the 4
  v24+ nodes (r2/U3-D1-probes-<node>.log) and the SCOPE + LSNITER and PROTOS mutants 23/23 KILLED (r2/U3-D4-mutants.log).
- (b) Verb-first like the ruled `E` -- `L added <event>`, `M changed node:fs.<key>`, `G ctor changed Error.<key>`: one
  shape for every new class. Cost: rewrite every C5 / C6 expectation, row and mutant anchor, and re-run the matrix,
  before the planner.
- (c) Leave to the planner (formats are 1.4.0 CLI surface; the planner fixes them in the spec).

#### Q-IA-WALK -- C6 walk choices W1-W5 (CASES rev 6 7672c3e0, "unruled format/choice")
**RULED (a) "Adopt W1-W5", 2026-12-01T07:09Z**, widened by Q-IA-STATICS (a): namespace objects' own members are
snapshotted (`G static`); their inner constructors' prototypes are not descended (-h "Not detected").
- (a) Adopt W1-W5 as built (Recommended) -- W1 the 11 hidden intrinsics first, labelled by the ruled name, the object
  snapshotted being its prototype object, a missing one -> NO-VERDICT; W2 a descriptor-only walk of g0 after
  convergence: accessor globals and an accessor `prototype` are skipped, namespace objects (Intl.*, WebAssembly.*)
  are not descended; W3 dedup by object identity, first label wins (hidden first); W4 the g1 diff loops over the list
  captured at g0; W5 record label `<label>.<key>`. Not-descended objects stay in -h "Not detected". Evidence: rows
  C6-proto-set-add, C6-proto-hidden-iter, C6-proto-dedup, C6-proto-trap-getter, C6-walk-no-getter, C6-dead-walk 4/4
  PASS on v24+ (r2/U3-D1-probes-<node>.log); M_hidden_arr, M_dedup, M_walk_gget, M_walk_pget, M_walk_g1obs,
  M_walk_off, M_walk_floor KILLED (r2/U3-D4-mutants.log).
- (b) W1-W5, but W2 also descends namespace objects (Intl.*, WebAssembly.*) -- covers constructors inside namespaces
  (today a documented limit). Cost: a wider walk and a new protos floor, new rows, a 5-node re-proof.
- (c) Leave to the planner.

#### Q-IA-BUILTINS -- which builtin modules get export snapshots (ruled Q-IA-SCOPE (a) wording: "node:fs, node:module, ...")
**RULED (a) "Driver's own imports", 2026-12-01T07:09Z.** The premise "node:module not loaded at startup" was checked in
ia-r2-fix and HOLDS on 5 nodes (section 7.3), so the id does not come back.
- (a) The driver's own static imports only: node:fs, node:url, node:async_hooks (Recommended) -- snapshotting a
  builtin the driver has not loaded forces a load before MODULE runs and breaks the zero-observer rule (CASES rev 2,
  r2/CASES-SHA-rev2.txt item 6, an orchestrator decision, not a ruling); every other builtin, node:module included,
  is listed under -h "Not detected".
- (b) Add node:module as ruled by importing it statically in the driver -- the driver then loads a builtin MODULE may
  not; needs an A/A row proving no verdict changes on 5 nodes, plus a mutant.
- (c) Leave to the planner.

#### Q-IA-GCTIER -- the tier word on the young-GC line
**RULED (a) "REPORTED only", 2026-12-01T07:09Z**; built in ia-r2-fix (1.2). The Fact line below quotes `75498358`.
Fact: the prototype says "STATISTICAL, REPORTED only (S-5)" (header line 15), "Reported only (STATISTICAL, never
changes verdict)" (-h line 1080) and "(REPORTED, statistical, not gated)" (run output line 1349); Q-IA-ALLOC (a) ruled
"--trace-gc REPORTED".
- (a) REPORTED only (Recommended) -- the three lines say "REPORTED only, never changes the verdict" and drop
  "STATISTICAL": under the suite tiers STATISTICAL means a once-per-release noise-designed gate, which this count is
  not. A wording fix inside the ruled Q-IA-ALLOC (a).
- (b) Keep "STATISTICAL" and add a release-time statistical gate on young-GC counts (needs a ROADMAP-declared
  workflow; re-opens Q-IA-ALLOC).

### 4.5 Raised by ia-r2-fix and ia-process -- both RULED (option text verbatim; recommended first; rulings in `fin/RULINGS.md`)

RULED: Q-IA-STATICS-PROCESS -> (a) "Allowlist process too" (maintainer, 2026-12-01T10:02Z; built by unit ia-process,
section 8). Q-IA-STATICS-PROCESS-EXCL -> (a) "Exclude 3 by name" (maintainer, 2026-12-01T23:26Z; the id below the first).

#### Q-IA-STATICS-PROCESS -- Q-IA-STATICS (a) names `process` among the namespace objects to snapshot, but `process` is an own ACCESSOR global on all 5 nodes (inventory r2fix/FX-P2-batch3.log), so with LAZY_GLOBALS = ["Buffer"] (Q-IA-STATICS-ACCESSOR (b)) `process.emitWarning = f` (and every other process static) still reads CLEAN
Evidence: FX-P2-batch3.log accessor-global inventory (process, Buffer, performance, crypto, navigator on v22 / v24;
+ localStorage, sessionStorage on v26 / v27); prototype -h said "process.emitWarning" was detected (corrected by this
unit to the truth: listed under "Not detected"). No row covered process.* when asked (since ia-process: section 8).
- (a) (Recommended) Add `process` to LAZY_GLOBALS under the same proof as Buffer (Q-IA-STATICS-ACCESSOR (b) allows
  "other lazy accessor globals that pass the same proof"): lazy-global-proof.mjs on 5 nodes (moduleLoadList equal),
  the 5-node empty A/A CLEAN with an empty record set, a row `process.emitWarning = f` -> DIRTY
  `G static process.emitWarning [changed] x1`, a mutant for the entry. Known risk to check FIRST: process has mutable
  own data members (e.g. `_eventsCount`, changed by every `process.on`), so the listener rows (L records) may gain a
  second `G static process._eventsCount [changed]` record; if any existing row's record set changes, STOP and rule
  whether such members are excluded by a named list (law 4) or reported.
- (b) Document it as a limit: process statics are not seen (accessor global); -h "Not detected" and RESEARCH 5 say so
  (this is the state the unit leaves).
- (c) Leave it to the 1.4.0 planner.

#### Q-IA-STATICS-PROCESS-EXCL -- adding `process` changes existing rows (CHECK FIRST of Q-IA-STATICS-PROCESS (a), FINDING PC-1, `px/PC-FINDING.md`)
Evidence: `px/PC-check.log` (5 nodes, host QUIET): `G static process._eventsCount [changed] x1` joins 4 listener rows
(C5-exit-append, C5-listener-remove, C5-exitrw-listener, attacks exitcode / exitrw); the read-only A/A row
ST-lazy-read-AA turns DIRTY `G static process.allowedNodeEnvironmentFlags [changed] x1` (node replaces that accessor by a
data property on a plain read); the empty A/A stays CLEAN; `process.emitWarning = f` reads as ruled. Options as asked:
- (a) (Recommended) "Exclude 3 by name": A named exclusion list for process statics only: `_events` and `_eventsCount`
  (EventEmitter bookkeeping: listener changes are already reported as L records, and `_events` drift is already X ->
  NO-VERDICT) plus `allowedNodeEnvironmentFlags` (becomes data on a plain read -> false DIRTY). `_maxListeners` stays
  reported (setMaxListeners has no other record). Law 4: each entry gets a row pinning the unchanged record set
  (C5-exit-append, C5-listener-remove, C5-exitrw-listener, ST-lazy-read-AA CLEAN) and a mutant (drop the entry -> the row
  gains the record). -h "Not detected" names the three. Existing rows keep their record sets; no re-freeze. Cost: a
  direct write by MODULE to those three members is not seen.
- (b) "Exclude the lazy flag only": Exclude only `allowedNodeEnvironmentFlags` (the false DIRTY; row + mutant per law
  4). Report `_events` / `_eventsCount`: CASES rev 14 re-freezes C5-exit-append, C5-listener-remove, C5-exitrw-listener
  and attacks exitcode / exitrw with the extra `G static process._eventsCount [changed] x1`. Cost: every process listener
  change prints twice (L record + G static).
- (c) "Report everything": No exclusions. ST-lazy-read-AA is re-frozen DIRTY (a false DIRTY on a plain read of
  process.allowedNodeEnvironmentFlags is accepted), plus the listener-row re-freezes of the second option. Not
  recommended: wrong verdict class (triage by consequence).
- (d) "Do not ship process": Revert to the limit (Q-IA-STATICS-PROCESS (b) text): process statics are not seen; -h "Not
  detected" and RESEARCH 5 stay as at 7437e3c3; the re-recheck runs on the ia-r2-fix state unchanged, with this FINDING
  attached.

---

## 5. Open / PENDING

- **Phase D: DONE** 2026-12-01 (maintainer ruling "Auto when quiet"; driver `r2/U3-D-auto.sh`, log
  `r2/U3-D-auto.log`): D1 rc 0, 23/23 checks (2.5); D2 rc 0, 64/64 rows, 0 findings (2.6); D4 rc 0, 70/70 killed,
  62/62 controls (3.5); inventory column filled (3.6). Each ran once, first try, under `quiet-lock.mjs run --strict`
  with host QUIET; PPID-1 awk / sleep / node / bash / cat orphans after each step: 0. Wall times 263 s / ~10 s /
  146 s (REPORTED; the nominal estimate was ~7.5 min in all).
- **ia-r2-fix Phase D (fix sha `7437e3c3`): DONE** 2026-12-01T09:01:10Z-09:23:30Z (driver `fx/FX-D-auto.sh`, log
  `fx/FX-D-auto.log`): FX-D1 rc 0, 23/23 checks; FX-D2 rc 0, 64/64 rows, 0 findings; FX-D4 rc 0, 98/98 killed,
  0 wrong_reason, 87/87 controls (section 7.6). Each step once, try 1, `quiet-lock.mjs run --strict`, host QUIET at each
  GO; ORPHAN-CHECK count=0 after each step.
- **Q-IA-STATICS-PROCESS: RULED (a) and built** (4.5, section 8): `process` statics are snapshotted through
  LAZY_GLOBALS, minus the three members of Q-IA-STATICS-PROCESS-EXCL (a). ia-process Phase D at prototype `341b0f92`:
  section 8.6; at the final prototype `797aa224` (ia-r2-fix2): section 8.7.
- **R7 Linux x64:**
  - v1 (9cc77b5a) on Linux: research-capture run 46087278472 (15e19ec, ubuntu-latest x86_64, GNU grep, GNU Awk
    5.3.2; `.handoff/evidence/b124-capture/SUMMARY.md`) and run 46348544362 (cc5053c, 2026-11-30, GNU grep 3.12, PATH
    awk gawk 5.3.2 and mawk 1.3.4 20260129 lanes; `.handoff/ia-recheck/evidence/CI-46348544362-node{22,24,26}.txt`):
    `--self-test` 34 ok and run-probes OVERALL PASS under gawk AND mawk on v22.23.5 / v24.22.3 / v26.13.1 (REPORTED,
    hosted CI). On the same legs the v1 nulkey row read a FALSE CLEAN under GNU grep (`exit=0 verdict=CLEAN
    records=[]`), where BSD grep reads NO-VERDICT.
  - v2: **UNCONFIRMED on Linux** -- the GNU grep nulkey row, the Linux `script -qec` PTY row and mawk -- until the
    maintainer dispatches research-capture on the v2 drop.
  - Pending main-session CI edit (`.github/` is outside this round): research-capture.yml ia-attacks step joins the
    verdict runs with `^TOTAL rows=17 pass=17 mismatch=0 todo=0 xpass=0$`, drops continue-on-error, updates its header
    lines 74-77 (the "ia-attacks is REPORTED only" paragraph at HEAD 97c4fa7; HANDBACK section 11 item 4 said 58-62).
    On the node-22 leg (v22.23.5) the reviewed drop `75498358` read run-probes OVERALL FAIL rc 1 and run-attacks
    mismatch=17 by Q-IA-PROMISEHOOK (a) (r2/U3-D1-matrix-summary.tsv). Ruled Q-IA-V22CI (a) (2026-12-01T07:09Z, 4.3):
    on the node-22 leg each ia step prints `SKIP <step>: Node >= 24 (Q-IA-NODEFLOOR-R2 (a))` and the verdict pins it;
    the 24 / 26 legs keep `^OVERALL PASS$` and gain the ia-attacks verdict. This .github edit is the main session's;
    ia-r2-fix does not make it (open, before the dispatch).
- **Recheck:** DONE 2026-12-01 06:44Z-07:10Z (`rc/RECHECK-import-audit.md`, verdict NEEDS-FIX (DESIGN)), before the
  Linux capture; its rulings (4.3) and the fix unit ia-r2-fix (section 7) follow. Next: one re-recheck of the ia-r2-fix
  diff (Q-REL-R2 (a)); then the research-capture dispatch with the main session's .github edit (Q-IA-V22CI (a)); then
  `PROPOSAL-import-audit.md` and the planner.
- **Section 4.4 items:** RULED 2026-12-01T07:09Z (4.3, 4.4).
- **Runner gaps (CLOSED by ia-r2-fix; Q-IA-RUNNERTEETH (a), Q-IA-PREMCAP (a); section 7):** (1) the final lane rule is
  `lanes_ok()` in run-probes.sh, with rows `lane-zero-reject[0..4]` and `lane-fail-reject`, each PASS on v26.8.2
  (`fx/FX-P2-run-probes-v26.8.2.log`); `lane-zero-reject[0]` and `lane-fail-reject` FAIL on the frozen runner
  (`fx/FX-R-oldproofs.log` set D); TODO_ROWS is removed (0 hits in run-probes.sh); (2) `R-attacks-xpass` takes the
  blocker-3 literal `0|1|2` and PASSes on v26.8.2, and on Node 22 the tool now refuses before any audit; (3) the
  premise runs are capped (1.2 Law 8). Mutant kills for these terms (FX-D4, `fx/FX-D4-mutants.log`): M_rt_lane0 .. M_rt_lane4, M_pc_inner_cp,
  M_pc_inner_ap, M_pc_outer_rp, M_pc_outer_ra KILLED.
- **Known limits (-h "Not detected", copied verbatim from the final prototype `797aa224`):** a global added then restored during import; a handle closed before end; prototypes outside the
  watched set (an accessor global or one created during import, constructors inside namespace objects such as Intl.*
  or WebAssembly.*, %GeneratorPrototype% / %AsyncGeneratorPrototype% and other hidden objects not in the 11,
  module-private classes); the inner constructors' prototypes of namespace objects (e.g. Intl.Collator.prototype) are
  not descended; statics of any accessor global other than Buffer and process (only their statics are read, through
  their getters; e.g. a member of navigator is not seen); a direct write by MODULE to process._events,
  process._eventsCount or process.allowedNodeEnvironmentFlags (excluded by name); statics of a global created during
  import, members below the first level of a
  statics object (e.g. Intl.DateTimeFormat.supportedLocalesOf), and the extensible flag or [[Prototype]] of a statics object; a reorder
  of existing process listeners (they are compared as a multiset by identity); worker threads; post-window microtasks
  / timers scheduled after end; an unref'd Immediate or any other unref'd non-Timeout resource; a timer made before
  import() and unref'd during it; an unhandled rejection at import; process.exitCode set during import; a Worker left
  running; exports of any builtin other than node:fs, node:url, node:async_hooks (node:module, node:path, node:events,
  ...). Plus the threat model: a hostile in-process module can forge its own
  audit.
- **Detected since ia-r2-fix (read CLEAN rc 0 at `75498358`, RECHECK blocker 9):** own properties of every DATA global
  whose value is a function or a non-null object -- constructor statics, namespace-object members, and the
  replacement of a data global's writable `prototype` -- as `G static <Global>.<key> [added|changed|deleted]`
  (Q-IA-STATICS (a)); `Buffer.prototype = {}` through the one allowlisted lazy accessor global, Buffer
  (Q-IA-STATICS-ACCESSOR (b)). Rows on v26.8.2 (`fx/FX-P2-run-probes-v26.8.2.log`): `ST-console-log` `G static
  console.log [changed] x1`, `ST-math-random` `G static Math.random [changed] x1`, `ST-buffer-proto` `G static
  Buffer.prototype [changed] x1`, `ST-added` `G static Object.__ia_static [added] x1`; each reads rc 1 (FAIL) on the
  frozen prototype (`fx/FX-R-oldproofs.log` set A). At `7437e3c3` `process` was not allowlisted, so
  `process.emitWarning = f` read CLEAN (FD-1, 7.1). **Detected since ia-process** (section 8): `process` members through
  the second allowlisted lazy accessor global (Q-IA-STATICS-PROCESS (a)): row `ST-process-emitwarning` `G static
  process.emitWarning [changed] x1` (`px/PX-batch-run-probes.log`), killed as CLEAN by mutant M_lz_process; three
  members are excluded by name (Q-IA-STATICS-PROCESS-EXCL (a)). Still NOT detected: a reorder of process listeners
  (Q-IA-LSNORDER (a), document only).

---

## 6. Expectation revisions (CASES; each SHA file lists old sha, new sha, reason, files changed between)
| Rev | sha8 | Frozen (UTC) | Writer | Reason |
| --- | --- | --- | --- | --- |
| 1 | `a959ca89` | 2026-11-30T04:56:22Z | Antigravity | first freeze, before any edit (`r2/CASES-SHA.txt`) |
| 2 | `8eab1beb` | 2026-11-30T06:29:06Z | U2-A | U1 blocker-6 contradictions with raw lines; binswap / exitrw M and L records split to C5 rows; 11 ruled hidden intrinsics (not 13); builtin list = the driver's own static imports (`r2/CASES-SHA-rev2.txt`) |
| 3 | `9dce9cdf` | 2026-11-30T07:04:21Z | U2-C4 | additions (C4 rows) (`r2/U2-C4-CASES-SHA-rev3.txt`) |
| 4 | `6c49aa75` | 2026-11-30T07:20:06Z | U2-C5 | additions (C5 rows) (`r2/U2-C5-CASES-SHA-rev4.txt`) |
| 5 | `ca580636` | 2026-11-30T07:33:35Z | U2-C45b | `C5-error-ctor` `[changed]` x2 on raw premise proof; rulings PROMISEHOOK / LSNITER; v22.23.5 NO-VERDICT per node (`r2/U2-C45b-CASES-SHA-rev5.txt`) |
| 6 | `7672c3e0` | 2026-12-01T04:34:45Z | U2-C6 | Q-IA-PROTOS (a) rows; W1-W5 recorded as unruled; `P ArrayIteratorLookupChain x1` predicted for proto-hidden-iter; no earlier row changed (`r2/U2-C6-CASES-SHA-rev6.txt`) |
Ruled changes from v1 CASES: `unref-timer` CLEAN -> DIRTY `H Timeout(unref) x1` (Q-IA-HANDLES (a)); worker-handles x3,
unhandled, setexit -> CLEAN `limit` (Q-IA-SCOPE (a)). Phase D expectation files (frozen before any Phase D run):
`r2/U3-D1-matrix-expect.tsv` `e32b342a`, `r2/U3-D-realcode-expect-rev2.tsv` `c625890b`.
Revs 7-13 (unit ia-r2-fix): section 7.2.

---

## 7. ia-r2-fix (2026-12-01)

Unit ia-r2-fix: Claude Code side session, orchestrator `claude-opus-5-5`, coders opus (batches FX-P prototype, FX-R
runners, FX-P2 lazy globals, FX-D drivers, FX-M mutants, FX-DOC this text). Base: the reviewed drop frozen at
`.handoff/ia-r2-finish/frozen-pre-fix/` (`FROZEN-PRE-FIX.txt`, 99 files, 2026-12-01T07:24:37Z; prototype `75498358`,
RESEARCH.md `239414a3`, run-probes `5b4298ac`, MUTANTS `22a47cf2`). Scope: `rc/RECHECK-import-audit.md` sections 7-8;
rulings in 4.3. Every "fails on old" run used a private copy of the frozen drop, never the live file.
Tiers: verdicts, record sets and row / mutant counts are DETERMINISTIC; sizes (`statics=`, moduleLoadList lengths,
inventory counts) are REPORTED. Every node batch of this unit cited below except Phase D was untimed, ran under `quiet-lock.mjs run`
on `darwin-arm64`, and had host PRELIMINARY (load1 >= baseline 1.34 + 1; the line is quoted per batch). The fix-sha
Phase D steps (FX-D1, FX-D2, FX-D4) ran 2026-12-01T09:01:10Z-09:23:30Z at prototype `7437e3c3` under `quiet-lock.mjs
run --strict`, host QUIET at each GO (7.6); their cells were filled from those logs.

### 7.1 Blockers and nits (RECHECK sections 1-2): status, mechanism, proof
Row results are from `fx/FX-P2-run-probes-v26.8.2.log` (v26.8.2, prototype `6574173a`, run-probes `0fd160dc`) unless
named; self-test checks from `fx/FX-R-selftest.log` (66 ok, prototype `abf65579`) and `fx/FX-P2-batch3.log` (66 ok,
`6574173a`); "fails on old" from `fx/FX-R-oldproofs.log` (21 runs, each rc 1; set A = frozen prototype + current
probes, B = frozen premise scripts, C = frozen run-assert, D = frozen prototype + frozen probes).
| # | Blocker | Status | Mechanism | Proof |
| --- | --- | --- | --- | --- |
| 1 | R1a B1 protector line glued behind a partial stdout line -> false CLEAN | fixed (LITERAL) | TRACE_AWK takes `Invalidating protector cell ` anywhere in the line, cell = the word after it | self-test "trace: protector line glued behind a partial stdout line -> still P" ok (rev 7 FX-B1-glued-selftest); mutant M_b1_glued KILLED (FX-D4) |
| 2 | R1b B1 / R2b B1 node-22 CI leg cannot pass | ruled Q-IA-V22CI (a) + Q-IA-NODEFLOOR-R2 (a); tool part fixed, CI part OPEN | refusal right after `node --version` (1 spawn), exit 2, `Node 22: trackPromises unsupported, the PromiseHook guard cannot hold`; other majors < 24 `Node <N>: Node >= 24 required`; unparsable `cannot parse node version` | self-test NF-selftest-v22, -v23, -v24 (control, not refused), -garbage, -v22-v8flags ok; FX-D1 on v22.23.5: 8/8 witnesses NFREFUSE MATCH, run-probes V22REFUSE MATCH (110 tool rows FAIL with the Node 22 refusal); mutants M_nf_v22, M_nf_floor KILLED (FX-D4); .github skip-by-name edit: main session, not done |
| 3 | R1b B2 `R-attacks-xpass` node-dependent | fixed (LITERAL) | want-exit `0\|1\|2` for lazy1 | row `R-attacks-xpass` PASS; on v22 moot (refused) |
| 4 | R1a B3 no row with fd1Own=1 and MODULE's own pipe | fixed (LITERAL) | `probes/console-log-pipe.mjs` `77796ad3`, registry line, row `C1-console-log-pipe` | PASS `rc=1 DIRTY records=[H PipeWrap x3;H ProcessWrap x1]`; fails on old (sets A, B); mutant M_fd1own_all KILLED (FX-D4) |
| 5 | R1b B3 final lane rule unreached | fixed, Q-IA-RUNNERTEETH (a) | `lanes_ok()` (every lane > 0, FAIL = 0) in the final rule; TODO_ROWS removed (grep 0 hits) | rows `lane-zero-reject[0..4]` and `lane-fail-reject` (rev 8) PASS; `lane-zero-reject[0]`, `lane-fail-reject` fail on old (set D); mutants M_rt_lane0 .. M_rt_lane4 KILLED (FX-D4) |
| 6 | R1b B4 kill reason never compared | fixed, Q-IA-MUTREASON (a) | run-mutants.sh (final `28f6bc20`): KILLED iff the killing row FAILs AND the token is in its full reading, else WRONG-REASON (fails the run); tokens frozen in CASES rev 11 `fb3a643e` (98 rows); M_ws column 6 per R1b B4 | FX-D4: 98/98 KILLED, wrong_reason 0 (tokens CASES rev 13 `ceff0b2c`); the earlier FX-M run (prototype `1572c7d5`) read 95 KILLED + 3 WRONG-REASON (M_atk_tag, M_drift_awk2, M_st_fn: tokens wrong, kills real; rev 13) |
| 7 | R1b B5 markers / canary sub-reasons toothless | fixed | NO-VERDICT reasons named per path | self-test B7-run-markers, B7-canary-nul, B7-canary-fd3, B7-canary-markers ok; M_b7_run_markers, M_b7_canary_nul, M_b7_canary_fd3, M_b7_canary_markers KILLED (FX-D4) |
| 8 | R1a B4 cell spent before the window dropped silently | fixed, Q-IA-PRESPENT (a) | TRACE_AWK at st == 0 prints `S <cell>` for any line containing `Invalidating protector cell `; any S -> NO-VERDICT `protector cell <cell> spent before the window in run <k>` (`... in the canary`); PH_WHY removed (0 hits) | premise P1 (7.3); self-test PS-selftest-glued-before, PS-selftest-run, PS-selftest-canary, "PromiseHook spent before start -> S" ok; M_ps_awk, M_ps_run, M_ps_canary KILLED (FX-D4) |
| 9 | R1a B2 statics / namespace members / `prototype` slot / listener order read CLEAN | detection fixed, Q-IA-STATICS (a) + Q-IA-STATICS-ACCESSOR (b); listener order documented, Q-IA-LSNORDER (a) | `G static <Global>.<key> [added\|changed\|deleted]` over data globals + LAZY_GLOBALS = ["Buffer"]; statics floor 300 (7.4) | rows ST-console-log, ST-math-random, ST-buffer-proto, ST-added DIRTY exact; ST-lazy-read-AA, C6-empty-AA CLEAN `records=[]`; ST-dead-statics, statics-floor-reject, LZ-entry-gone NO-VERDICT / PASS; ST rows fail on old (set A); doc: section 5 known limits |
| 10 | R2b B2 Law 8 cap clause | doc fixed (1.2); caps built, Q-IA-PREMCAP (a) | runner watchdog 300 s + child cap 120 s (1.2 Law 8) | rows PC-cap-inner, PC-cap-outer PASS; fail on old (sets B, C, D) |
| 11 | R2b B3 runner gaps unrecorded | doc fixed (section 5); gaps closed by 3, 5, 10 | -- | as 3, 5, 10 |
| 12 | R2b B4 FORMATS / WALK without evidence | doc fixed (4.4, verbatim lines) | -- | r2/U3-D1 / U3-D4 logs at `75498358`; fix sha: FX-D1 200/200 on each v24+ node, FX-D4 98/98 KILLED |
| 13 | R2a B1 promise-hook counted as a v1 failure | doc fixed (2.2, verbatim) | -- | r2/U2-C4-finding.log |
| 14 | R2a B2 PROTSTATE v1 cell | doc fixed (2.2, verbatim) | -- | r2/A-v1-assert.log line 5 |
| 15 | R2a B3 2.2 host line | doc fixed (2.2, verbatim) | -- | r2/C2-pairs.log |
| 16 | R2a B4 "5-node PASS" counted v22 NO-VERDICT | doc fixed (1.1, verbatim + a preamble line) | -- | r2/U3-D1-matrix.log |
Nits: R1a `${y:-0}` -> `${y:-?}` and `|| true` -> `|| [[ $? -eq 1 ]]` applied (prototype grep, 1 line each); R1a :627
PH_WHY closed by blocker 8. R1b N1 (substring matchers), N2 (host-wide PPID-1 counts / wall bound in DETERMINISTIC
rows), N3 (no row for `M ... [deleted]`, `G ctor ... [added|deleted]`): OPEN, no CASES rev 7-11 row names them. R2a
N1-N5 and R2b N1-N3: this text (header, 1.2, 2.2, 2.5, 2.8, 3.6). R3 N1: `probes/proto-hidden-iter.mjs` `a22aa338` ->
`a7bd04c4` cites its idea seed (comment only, CASES rev 9 sha file); R3 N2: no action.
Findings of this unit, open:
- FD-1 (FX-DOC): the -h "Global statics" paragraph listed `process.emitWarning` as a detected namespace member, but
  `process` is an own ACCESSOR global on all 5 nodes (inventory, 7.3) and LAZY_GLOBALS holds Buffer only. Text FIXED
  by the orchestrator (prototype `1572c7d5` -> `7437e3c3`, -h text only; `fx/FX-CASES-SHA-rev13.txt`):
  `process.emitWarning` is now under "Not detected". Detection: OPEN id Q-IA-STATICS-PROCESS (4.5); no row covers
  `process.*`.
- M_st_fn (CASES rev 13): killed by the statics floor (`s=182` < 300, `fx/FX-M-mutants-v26.8.2.log`:188), not by a
  record; the record-level path of function statics has no separate kill while S = 300 (open limit).
- F-M2 (FX-M): the kill readings of M_walk_gget / M_walk_pget read `canary failed (driver exited 1)`, which cannot tell
  the mutant's effect from a JS syntax break in the driver.
- NF1 vs ruling text: Q-IA-NODEFLOOR-R2 (a) says "refuse on Node 22 before any spawn"; the build refuses after the one
  `node --version` spawn (CASES rev 7 NF1, flagged for the re-recheck).

### 7.2 Expectation revisions 7-13 (each `fx/FX-CASES-SHA-rev<n>.txt` lists old sha, new sha, reason, files changed)
| Rev | sha8 | Frozen (UTC) | Writer | Reason |
| --- | --- | --- | --- | --- |
| 7 | `0de350ba` | 2026-12-01T07:28:28Z | orchestrator | the 12 rulings of 07:09Z and the LITERAL texts of R1a B1 / B3, R1b B2 / B3 / B4; design choices NF1, PS1, ST1-ST3, MR1; supersedes `R-attacks-xpass` (v22, REPRODUCED by R1b) and M_ws column 6 (`r2/U3-D4-mutants.log` got_rc=1) |
| 8 | `3077d75e` | 2026-12-01T07:42:05Z | orchestrator | rows `lane-fail-reject`, `statics-floor-reject` (FX-R phase-1 findings, law 6); no row changed |
| 9 | `0715c8b1` | 2026-12-01T08:24:30Z | orchestrator | raw output `fx/FX-P-T4-batch.log`, `fx/FX-P-T5-batch2.log`: Buffer is an accessor global, ST-buffer-proto held as `limit:Q-IA-STATICS-ACCESSOR` (superseded by rev 10); ST-mutant-fn killing row -> ST-added; `C1-fd1-ftruncate` gains the true record `G static Array.Symbol(Symbol.species) [changed] x1`; NF-selftest-v22-v8flags flag choice |
| 10 | `e46cc61e` | 2026-12-01T08:30:01Z | orchestrator | ruling Q-IA-STATICS-ACCESSOR (b): LZ1-LZ3; ST-buffer-proto DIRTY `G static Buffer.prototype [changed] x1` again; rows LZ-proof-buffer, LZ-proof-twin, LZ-empty-AA, LZ-entry-gone; mutants LZ-mutant-buffer, LZ-mutant-failclosed |
| 11 | `fb3a643e` | 2026-12-01T08:43:14Z | FX-M coder | Q-IA-MUTREASON (a) token table, 98 rows (70 existing, 11 phase 1, 17 phase 2); no raw run output (the FX-P2 mutant previews of 08:40-08:42Z, REPORTED, preceded it) |
| 12 | `cd9667bc` | 2026-12-01T08:52:17Z | FX-M coder | FX-M finding F-M1 accepted by the orchestrator: the self-test check helper prints the stub-run tool message on FAIL (prototype `6574173a` -> `1572c7d5`); 13 rows marked REV12 (tokens moved to the message line; 2 want-side tokens replaced); reading rule R1 (got side + message line); no raw run output |
| 13 | `ceff0b2c` | 2026-12-01T09:00:55Z | orchestrator | after the FX-M v26.8.2 run (prototype `1572c7d5`: `TOTAL mutants=98 killed=95 wrong_reason=3`, `fx/FX-M-mutants-v26.8.2.log`), before FX-D4: tokens of M_atk_tag (:70), M_drift_awk2 (:88) and M_st_fn (:188) replaced from the raw lines (kills real, tokens wrong); prototype `1572c7d5` -> `7437e3c3` (FD-1, -h text only) |

### 7.3 Premise evidence
- PRESPENT (Q-IA-PRESPENT (a), raw empty A/A first): `fx/FX-premises.log` (`39b0c9f4`), verdict
  `fx/FX-premises-VERDICT.txt`; 2026-12-01T08:18:42Z, frozen prototype `75498358` (private copy), host "PRELIMINARY
  (load1 2.57, baseline 1.34, 12 cores)". On v24.22.3, v26.3.1, v26.8.2, v27.0.0-alpha.0.1.0: run.1 and run.2 `pre=0
  in_window=0`, canary `pre=0 in_window=1` (8 module runs + 4 canaries). On v22.23.5 the canary reads `pre=1`
  (`Invalidating protector cell PromiseHook`, the ruled guard) and no module run exists. No other cell is spent before
  the window on any node: no STOP, no new id. Raw `run.k.out` kept in `fx/FX-prespent-raw/<node>/`. DETERMINISTIC.
- BUILTINS (Q-IA-BUILTINS (a) premise): same log. After the driver's static imports, `process.moduleLoadList` holds no
  `NativeModule module` on any of the 5 nodes (0 each; list lengths 146 / 145 / 147 / 138 / 137 for v24.22.3 / v26.3.1 /
  v26.8.2 / v27-alpha / v22.23.5, REPORTED); the must-fail twin (+ `import "node:module"`) reads 1 on each (148 / 147 /
  149 / 140 / 139). The premise HOLDS; the id does not come back.
- LZ proof (Q-IA-STATICS-ACCESSOR (b)): `fx/FX-P2-batch3.log`, 2026-12-01T08:40:43Z, prototype `6574173a`, proof
  `probes/lazy-global-proof.mjs` `6576f944`, host "PRELIMINARY (load1 4.31, baseline 1.34, 12 cores)". On all 5 nodes
  the Buffer getter call leaves moduleLoadList unchanged (146 / 145 / 147 / 138 / 137 entries, same order), returns a
  function, and the descriptor stays an accessor; the twin FAILs on each, naming the 2 added entries
  (`NativeModule internal/source_map/source_map`, `NativeModule module`). LZ-empty-AA: CLEAN on the 4 v24+ nodes.
  Rows LZ-proof-buffer, LZ-proof-twin, ST-buffer-proto, LZ-entry-gone PASS on v26.8.2 (same log; LZ-entry-gone with the
  real-Buffer injection also in `fx/FX-P2-batch5.log`, run-probes `f1f2a5e2`, host "PRELIMINARY (load1 3.35, baseline
  1.34, 12 cores)"). The batch3 mutant preview (fx/FX-P2-batch3.log:100-104, 08:40:43Z) showed
  LZ-mutant-failclosed surviving LZ-entry-gone; the row then gained the real-Buffer injection (run-probes f1f2a5e2),
  and batch5 shows the kill.
- Accessor-global inventory (REPORTED, descriptor reads only, no getter called; `fx/FX-P2-batch3.log`): v24.22.3 and
  v22.23.5: 5 (process, Buffer, performance, crypto, navigator); v26.3.1, v26.8.2, v27.0.0-alpha.0.1.0: 7 (the same
  plus localStorage, sessionStorage). Only Buffer is allowlisted (CASES rev 10 LZ2); no other entry has a proof row.

### 7.4 Statics floor
Rule ST2 (CASES rev 7, frozen before measuring): Smin = the minimum `statics=` of the empty A/A over the 5 nodes (v24+:
the tool's baseline line; v22.23.5: the generated driver run directly, fd 3 to a file); S = the largest multiple of 50
<= Smin / 2.
| Node | statics at T4 (`fx/FX-P-T4-batch.log`, prototype `7645f801`) | statics after LZ (`fx/FX-P2-batch3.log`, `6574173a`) |
| --- | --- | --- |
| v22.23.5 (driver direct) | 658 | 675 |
| v24.22.3 | 687 | 704 |
| v26.3.1 | 707 | 724 |
| v26.8.2 | 700 | 717 |
| v27.0.0-alpha.0.1.0 | 713 | 731 |
REPORTED counts; T4 host "PRELIMINARY (load1 2.93, baseline 1.34, 12 cores)", 2026-12-01T08:18:59Z. Smin 658 at T4 ->
658 / 2 = 329 -> S = 300; after LZ Smin 675 -> 337.5 -> S = 300 (unchanged). Built: -h "statics >= 300", run-probes
`STATICS_FLOOR=300`; self-test ST-selftest-floor-edge (299 refused, 300 accepted); rows statics-floor-reject and
ST-dead-statics. The empty A/A stays CLEAN with an empty record set on the 4 v24+ nodes (rule ST3; T4 and LZ-empty-AA).
Note: Smin comes from v22.23.5, which the tool now refuses; the v24+ minimum alone would give S = 300 at T4 (687 / 2 =
343.5) but S = 350 after LZ (704 / 2 = 352). The frozen rule keeps S = 300.

### 7.5 Shas (sha256/8; per-batch pins in `fx/SHA.txt`)
Frozen pre-fix -> live at the FX-DOC read (2026-12-01T08:52Z; FX-M was still editing, so these are NOT final):
- prototype `75498358` -> `1572c7d5` (pinned steps `7645f801` FX-P-T4, `f3a5892e` FX-P-T5b2, `abf65579` FX-R-p2,
  `6574173a` FX-P2-batch3 / batch5)
- run-probes `5b4298ac` -> `f1f2a5e2` (steps `4923c260`, `4dee13df`, `a98e3690`, `0fd160dc`); check-premises
  `673ca4b6` -> `509d0c8e`; assert/premises `6894322b` -> `8dfeb8d2`; run-assert `012a5c65` -> `085ea88a`;
  ASSERT-SHA `87865b7f` -> `cf835324`; run-attacks `96f124b9` unchanged
- run-mutants `58e61663` -> `b8bceaa9`; MUTANTS.tsv `22a47cf2` -> `e4b62f3f` (81 rows); mutate.awk `52a4f7ec` unchanged
- new probes: console-log-pipe `77796ad3`, static-console-log `fdf76b6e`, static-math-random `fe961411`,
  static-buffer-proto `a3a8308d`, static-added `be260327`, static-lazy-read `ebe0cda5`, lazy-global-proof `6576f944`;
  proto-hidden-iter `a22aa338` -> `a7bd04c4`
- final shas of the fix-sha Phase D (recomputed with `shasum -a 256 | cut -c1-8` at the FX-DOC fill round; equal to the
  FX-D PROVENANCE lines): prototype `7437e3c3`, run-probes `f1f2a5e2`, check-premises `509d0c8e`, assert/premises
  `8dfeb8d2`, run-assert `085ea88a`, ASSERT-SHA `cf835324`, run-attacks `96f124b9`, lazy-global-proof.mjs `6576f944`,
  MUTANTS.tsv `c4d171cf` (98 rows), run-mutants `28f6bc20`, mutate.awk `52a4f7ec`; probes tree digest `f6473fc4` =
  sha256/8 of the sorted per-file `shasum -a 256` list of `probes/` (the command at `fx/FX-D1-matrix.sh`:330 and
  `fx/FX-D4-mutants.sh`:92), recomputed on the live tree and equal to FX-D4's `probes-tree=`.
- these are the ia-r2-fix shas; the final drop shas (after ia-process and ia-r2-fix2) are in sections 8.5 and 8.7.

### 7.6 Gate counts (v26.8.2, untimed batches) and Phase D
| Batch | Gate | Result | Shas | Log | Host |
| --- | --- | --- | --- | --- | --- |
| FX-R-p2, 2026-12-01T08:26:43Z | run-probes | `LANES lane0=12 lane1=66 lane2=78 lane3=10 lane4=31 total=197 pass=197 fail=0 todo=0`, OVERALL PASS | prototype `abf65579`, run-probes `a98e3690` | `fx/FX-R-batch.log`, `fx/FX-R-run-probes-v26.8.2.log` | PRELIMINARY (load1 3.42, baseline 1.34) |
| FX-R-p2 | run-assert | `TOTAL rows=14 pass=14 mismatch=0 premise_fail=0` | run-assert `085ea88a` | `fx/FX-R-run-assert-v26.8.2.log` | same |
| FX-R-p2 | run-attacks | `TOTAL rows=17 pass=17 mismatch=0 todo=0 xpass=0` | run-attacks `96f124b9` | `fx/FX-R-run-attacks-v26.8.2.log` | same |
| FX-R-p2 | `--self-test` | 66 checks ok | prototype `abf65579` | `fx/FX-R-selftest.log` | same |
| FX-R-p2 | fails on old | 21 runs, each rc 1 (sets A 8, B 7, C 1, D 5) | frozen `75498358` / runners | `fx/FX-R-oldproofs.log` | same |
| FX-P2-batch3, 2026-12-01T08:40:43Z | run-probes | `LANES lane0=12 lane1=68 lane2=79 lane3=10 lane4=31 total=200 pass=200 fail=0 todo=0`, OVERALL PASS | prototype `6574173a`, run-probes `0fd160dc` | `fx/FX-P2-batch3.log`, `fx/FX-P2-run-probes-v26.8.2.log` | PRELIMINARY (load1 4.31, baseline 1.34) |
| FX-P2-batch3 | `--self-test` | 66 checks ok | prototype `6574173a` | `fx/FX-P2-batch3.log` | same |
| FX-M, 2026-12-01T08:53:27Z | mutant table, v26.8.2 (before rev 13) | `TOTAL mutants=98 killed=95 wrong_reason=3 survived=0 timeouts=0 errors=0 controls=87 control_fail=0` (M_atk_tag, M_drift_awk2, M_st_fn: tokens wrong, kills real -> CASES rev 13) | prototype `1572c7d5`, MUTANTS `bd323086`, tokens rev 12 `cd9667bc`, run-mutants `28f6bc20` | `fx/FX-M-mutants-v26.8.2.log` `29952c88` | PRELIMINARY (load1 2.51, baseline 1.34) |
| FX-D1, 2026-12-01T09:01:10Z-09:06:28Z | 5-node matrix at the fix sha (`run --strict`, try 1) | `TOTAL step=FX-D1 checks=23 match=23 mismatch=0 runner-info=9 measured=23 expect_rows=23`, rc 0. v24.22.3 / v26.3.1 / v26.8.2 / v27.0.0-alpha.0.1.0 FULLPASS: run-probes `total=200 pass=200 fail=0 todo=0` (lanes 12 / 68 / 79 / 10 / 31), attacks 17/17, assert 14/14. v22.23.5 V22REFUSE: run-probes rc 1 (200 rows = 80 no-tool + 111 tool, of which 110 FAIL with the Node 22 refusal and 1 PASS rc 2 `NB-runner-no-node`, + 9 runner rows INFO), attacks mismatch 17, assert mismatch 14, 8/8 witnesses NFREFUSE | prototype `7437e3c3`, run-probes `f1f2a5e2`, check-premises `509d0c8e`, run-assert `085ea88a`, run-attacks `96f124b9`, expect `38ccb0ab` | `fx/FX-D1-matrix.log` `16abb0f9`, `fx/FX-D1-matrix-summary.tsv` `adb186b0`, `fx/FX-D1-probes-<node>.log` | QUIET at GO (load1 1.94, baseline 1.34); post load1 3.42 incl. the run's own load |
| FX-D2, 2026-12-01T09:17:29Z-09:17:39Z | real code at the fix sha (`run --strict`, try 1) | `TOTAL step=FX-D2 rows=64 match=64 mismatch=0 findings=0 kill=[none] not_run=0 measured=64 expect_rows=64`, rc 0: the statics walk and the Buffer allowlist add no record on the 8 untouched packages (v26.8.2); v22.23.5 rows NFREFUSE | prototype `7437e3c3`, expect `ce851727` | `fx/FX-D2-realcode.log` `1c582bd2` | QUIET at GO (load1 2.32, baseline 1.34) |
| FX-D4, 2026-12-01T09:17:39Z-09:23:30Z | final mutant table (`run --strict`, try 1) | `TOTAL mutants=98 killed=98 wrong_reason=0 survived=0 timeouts=0 errors=0 controls=87 control_fail=0`, rc 0; `MATRIX-SHA same sha as the D1 matrix (7437e3c3)` | prototype `7437e3c3`, MUTANTS `c4d171cf`, tokens rev 13 `ceff0b2c`, run-mutants `28f6bc20`, probes tree `f6473fc4` | `fx/FX-D4-run.log` `cb36cafb`, `fx/FX-D4-mutants.log` `baab9ca2` | QUIET at GO (load1 2.27, baseline 1.34) |
ORPHAN-CHECK count=0 after each Phase D step (`fx/FX-D-auto.log`). Wall times (REPORTED): D1 318 s, D2 10 s, D4 351 s.
The run-probes row total moved 176 -> 197 -> 200 with the new rows; the final total is the FX-D1 cell. The mutant
previews in `fx/FX-P2-batch3.log` / `fx/FX-P2-batch5.log` are REPORTED only, not the mutant gate.

---

## 8. ia-process (2026-12-01): `process` in LAZY_GLOBALS (Q-IA-STATICS-PROCESS (a))

Unit ia-process: Claude Code side session `claude-opus-5-5`, no subagent. Brief `.handoff/PROMPT-ia-process-allowlist.md`
(sha256/8 `09ea69e3`). Base: the ia-r2-fix END STATE frozen at `.handoff/ia-r2-finish/frozen-pre-process/`
(`FROZEN-PRE-PROCESS.txt`, 107 lines, 2026-12-01T22:57:40Z; prototype `7437e3c3`, RESEARCH `1ca58fc4`, MUTANTS
`c4d171cf`). Rulings: Q-IA-STATICS-PROCESS (a) (10:02Z) and Q-IA-STATICS-PROCESS-EXCL (a) (23:26Z), 4.5 and
`fin/RULINGS.md`. Every node batch below ran under `quiet-lock.mjs run` on `darwin-arm64`, host QUIET at GO.
Tiers: verdicts, record sets, row / mutant counts DETERMINISTIC; list lengths, `statics=`, member counts REPORTED.

### 8.1 CHECK FIRST (FINDING PC-1 -> Q-IA-STATICS-PROCESS-EXCL)
Batch `px/PC-check.sh` (`189a2bbf`), 2026-12-01T23:12:37Z-23:18:11Z, host "QUIET (load1 1.48, baseline 1.34, 12
cores)", log `px/PC-check.log` (`2bd17e12`). BASE = frozen `7437e3c3`, CANDIDATE `53717931` = BASE with only
`LAZY_GLOBALS = ["Buffer", "process"]` (private copies). 91 row modules x 4 v24+ nodes through both tools (364 runs),
the generated driver directly on v22.23.5, and the CANDIDATE runners on v26.8.2:
- record_set_diff 20 / 364 (v24+), 6 (v22 driver direct); every diff is a `G static process.*` record only in
  CANDIDATE: `_eventsCount [changed]` on exit-append, listener-remove, attacks/exitcode, attacks/exitrw (5 nodes);
  `allowedNodeEnvironmentFlags [changed]` on static-lazy-read (5 nodes; CLEAN -> DIRTY, a false DIRTY from a read);
  `_events [changed]` on events-type-drift (v22 only; v24+ read NO-VERDICT on both).
- CANDIDATE runners: run-probes 197/200 OVERALL FAIL (C5-exitrw-listener, C5-listener-remove, ST-lazy-read-AA);
  run-assert 14/14; run-attacks 17/17 (substring matchers: the extra record does not show there).
- empty A/A: CLEAN with an empty record set on all 5 nodes (v22 statics 675 -> 761).
- inventory (`px/PC-inventory.mjs` `2c2e5a9b`, REPORTED, identical on 5 nodes): process has 85-86 own members (76-77
  data, 9 accessors); `process.on / off / removeAllListeners` change `_eventsCount`, `setMaxListeners` changes
  `_maxListeners`; `exitCode` is an accessor (assigning it changes no own member); running every own accessor getter once
  turns exactly one member into data: `allowedNodeEnvironmentFlags`.
Per the ruling's STOP clause the unit stopped and put Q-IA-STATICS-PROCESS-EXCL (4.5); the maintainer ruled (a).

### 8.2 Design (CASES rev 14 `897758d9`, 23:28:39Z; rev 15 `3f2e5511`, 23:29:08Z; both before any edit or run)
- PX1 `const LAZY_GLOBALS = ["Buffer", "process"];` -- LZ1 unchanged (own accessor with a getter, else exit 1 ->
  NO-VERDICT; getter once before g0; the value joins the statics list under `process`). The driver already reads
  `process` at its top (captured process methods), so the LZ1 call is never the first `process` getter run.
- PX2 `PROCESS_STATIC_EXCLUDE = ["_events", "_eventsCount", "allowedNodeEnvironmentFlags"]`, applied only to the
  statics entry whose object is, by identity, the value the `process` getter returned at LZ1: their `G static process.`
  lines are not printed; they stay in the snapshot and in `statics=`. Every other process member is reported.
- PX3 no rev 7-13 row changes its expectation (the pinning rows of the ruling).
- PX4 `lazy-global-proof.mjs` accepts an object result (process) as well as a function (Buffer); the Buffer OK text is
  unchanged.
- rev 15 corrects one rev 14 cell before any run: the two new modules get check-premises cases (rev 14 had "no premise
  (as ST-console-log)", but ST-console-log has one; contract: every must-fail module has a premise).
- Known gap of PX2 (recorded, not a kill): a mutant dropping the identity guard (the list applied to every statics
  entry) survives by construction, since no row has an excluded key on another global. Closed by ia-r2-fix2 (RECHECK2
  blocker 18): row ST-excl-other + mutant M_px_guard (section 8.7).

### 8.3 Rows and mutants added
| Row / mutant | Kind | Expectation (frozen) | Reading (v26.8.2, `px/PX-batch-run-probes.log`) |
| --- | --- | --- | --- |
| `ST-process-emitwarning` | tool row | rc 1 DIRTY exact `G static process.emitWarning [changed] x1` | PASS `rc=1 DIRTY records=[G static process.emitWarning [changed] x1]` |
| `ST-process-events-copy` | tool row (PX2 `_events` witness) | rc 0 CLEAN, empty record set | PASS `rc=0 CLEAN records=[]` |
| `static-process-emitwarning` | premise | PREMISE OK (emitWarning identity changed) | PASS |
| `static-process-events-copy` | premise | PREMISE OK (`_events` identity changed, same keys, entries identical) | PASS |
| `LZ-proof-process` | premise | PREMISE OK, moduleLoadList unchanged, getter returned an object | PASS (147 entries) |
| `LZ-proof-process-twin` | premise (must-fail twin) | FAIL naming `NativeModule module` | PASS (147 -> 149) |
| M_lz_process | mutant: LAZY_GLOBALS without "process" | ST-process-emitwarning, token `VERDICT CLEAN` | KILLED (`px/PX-batch.log` B6) |
| M_px_events | mutant: PX2 without `_events` | ST-process-events-copy, token `G static process._events [changed] x1` | KILLED |
| M_px_eventscount | mutant: PX2 without `_eventsCount` | C5-listener-remove, token `G static process._eventsCount [changed] x1` | KILLED |
| M_px_flags | mutant: PX2 without `allowedNodeEnvironmentFlags` | ST-lazy-read-AA, token `G static process.allowedNodeEnvironmentFlags [changed] x1` | KILLED |
| M_lz_buffer | mutant re-anchored: `["Buffer", "process"]` -> `["process"]` | ST-buffer-proto, `VERDICT CLEAN` (unchanged) | KILLED |
M_st_fn (isFn = false) stays killed by the statics floor with its rev 13 token (rev 14 predicted s = 182 + 86 = 268 <
300 on v26.8.2 from code; `px/PX-batch.log` B6 KILLED `token=[empty or malformed baseline snapshot]`).
- `process.env` replaced as a whole object reads DIRTY `G static process.env [changed] x1` (v26.8.2, v24.22.3; RECHECK2
  section 4, .handoff/ia-rerecheck/evidence/R3-batch.log); removed from "Not detected".

### 8.4 Proof and empty A/A (batch `px/PX-batch.sh` `214defef`, 2026-12-01T23:31:57Z-23:33:28Z, host "QUIET (load1 1.36, baseline 1.34, 12 cores)", log `px/PX-batch.log` `3b4b432c`)
| Node | `lazy-global-proof.mjs process` | twin | Buffer (PX4 text) | empty A/A (`statics=`, REPORTED) |
| --- | --- | --- | --- | --- |
| v22.23.5 | OK, 137 entries, object, accessor after | FAIL 137 -> 139 (`internal/source_map/source_map`, `module`) | OK, function | driver direct: R ok, no G/E/L/M/H/X line, 761 |
| v24.22.3 | OK, 146 | FAIL 146 -> 148 | OK | CLEAN, `records=[]`, 789 |
| v26.3.1 | OK, 145 | FAIL 145 -> 147 | OK | CLEAN, `records=[]`, 810 |
| v26.8.2 | OK, 147 | FAIL 147 -> 149 | OK | CLEAN, `records=[]`, 803 |
| v27.0.0-alpha.0.1.0 | OK, 138 | FAIL 138 -> 140 | OK | CLEAN, `records=[]`, 817 |
The `process` getter call loads nothing MODULE could observe on any node; the entry ships (PX5). The statics floor S =
300 still holds (minimum 761); the frozen rule ST2 keeps S = 300. Same batch, v26.8.2: `--self-test` 66 checks ok;
run-probes `LANES lane0=12 lane1=72 lane2=81 lane3=10 lane4=31 total=206 pass=206 fail=0 todo=0`, OVERALL PASS;
run-assert `TOTAL rows=14 pass=14 mismatch=0 premise_fail=0`; run-attacks `TOTAL rows=17 pass=17 mismatch=0 todo=0
xpass=0`; `node --check` of the generated driver and the new / changed .mjs files clean; ORPHAN-CHECK count=0.

### 8.5 Shas (sha256/8; pins in `px/SHA.txt`)
frozen-pre-process -> live: prototype `7437e3c3` -> `341b0f92`; run-probes `f1f2a5e2` -> `ad155ef1` (206 rows);
check-premises `509d0c8e` -> `b5b8a9e0`; lazy-global-proof.mjs `6576f944` -> `167edf78`; MUTANTS.tsv `c4d171cf` ->
`d7618375` (102 rows); new probes static-process-emitwarning `9419bebb`, static-process-events-copy `fe1f990a`;
unchanged: assert/premises `8dfeb8d2`, run-assert `085ea88a`, ASSERT-SHA `cf835324`, run-attacks `96f124b9`,
run-mutants `28f6bc20`, mutate.awk `52a4f7ec`; probes tree `f6473fc4` -> `c7433180`. CASES rev 14 `897758d9`, rev 15
`3f2e5511` (`px/PX-CASES-*`). ia-r2-fix2 moves the prototype, run-probes, check-premises and MUTANTS.tsv again and adds
one probe: section 8.7.

### 8.6 Phase D at prototype `341b0f92` (driver `px/PX-D-auto.sh`, log `px/PX-D-auto.log`)
Each step once, try 1, `quiet-lock.mjs run --strict`, host QUIET at each GO, ORPHAN-CHECK count=0 after each step.
| Step | UTC | Host at GO | rc | TOTAL line | Log |
| --- | --- | --- | --- | --- | --- |
| PX-D1 matrix | 23:33:38-23:38:53Z (315 s) | QUIET (load1 1.54, baseline 1.34) | 0 | `checks=23 match=23 mismatch=0 runner-info=9 measured=23 expect_rows=23 proto=341b0f92` | `px/PX-D1-matrix.log` `c9e34dff`, `-summary.tsv` `873b5f7d` |
| PX-D2 real code | 23:38:53-23:39:02Z (9 s) | QUIET (load1 1.97) | 0 | `rows=64 match=64 mismatch=0 findings=0 kill=[none] not_run=0 measured=64 expect_rows=64` | `px/PX-D2-realcode.log` `34834d26` |
| PX-D4 mutants | 23:39:02-23:44:45Z (343 s) | QUIET (load1 1.89) | 0 | `mutants=102 killed=102 wrong_reason=0 survived=0 timeouts=0 errors=0 controls=90 control_fail=0` | `px/PX-D4-run.log` `c25933e2`, `px/PX-D4-mutants.log` `446308ff` |
D1 (summary tsv): v24.22.3 / v26.3.1 / v26.8.2 / v27.0.0-alpha.0.1.0 FULLPASS -- run-probes `total=206 pass=206 fail=0
todo=0` (lanes 12 / 72 / 81 / 10 / 31), attacks 17/17, assert 14/14; v22.23.5 V22REFUSE -- run-probes rc 1 (206 rows =
84 no-tool + 113 tool, of which 112 FAIL with the Node 22 refusal and 1 PASS rc 2, + 9 runner INFO), attacks mismatch
17, assert mismatch 14; 8/8 NFREFUSE witnesses MATCH. Expectations: `px/PX-D1-matrix-expect.tsv` = `fx/FX-D1-matrix-expect.tsv`
byte-identical (`38ccb0ab`; row counts read at run time). D2: no record on the 8 untouched packages with `process` in
the statics (v26.8.2; expect `ce851727` unchanged, so no verdict moved); v22 rows NFREFUSE. D4: same sha as D1
(`MATRIX-SHA same sha as the D1 matrix (341b0f92)`); tokens CASES rev 15 `3f2e5511`; M_lz_process, M_px_events,
M_px_eventscount, M_px_flags, M_lz_buffer (re-anchored) KILLED with their frozen tokens; M_st_fn reads `s=268` (the
rev 14 prediction). Drivers: `px/PX-D{1,2,4}-*.sh` = the `fx/FX-D*` drivers with paths moved to `px/` (headers name the
source sha); dry runs `px/PX-D-dry-*.log` rc 0. Wall times REPORTED.
The final-sha Phase D is now section 8.7 (prototype `797aa224`); the numbers above are the `341b0f92` run.

### 8.7 ia-r2-fix2 (2026-12-02): RECHECK2 blockers 17-19 (LITERAL), final prototype `797aa224`
The ONE re-recheck of ia-r2-fix + ia-process (`.handoff/research/post-1.0/import-audit/RECHECK2-import-audit.md`,
NEEDS-FIX (LITERAL)) left three literal blockers; this unit applied each text verbatim (every OLD string present once
before its edit). Evidence dir `f2/` = `.handoff/evidence/import-audit/fix2/`; pins `f2/SHA.txt`.
- 17 (toothless-token): M_ws token `M node:fs.writeSync [changed]` -> `records=[M node:fs.writeSync [changed] x1]` (the
  old token was already in the unmutated C1-binswap reading).
- 18 (toothless-guard): the PX2 identity guard (`const sx = _procObj !== undefined && STATIC_OBJS[si] === _procObj;`)
  gains probe `probes/static-excluded-other.mjs` (`Object._eventsCount = 1;`), row ST-excl-other (rc 1 DIRTY exact
  `G static Object._eventsCount [added] x1`), premise case static-excluded-other, and mutant M_px_guard (`const sx =
  true;`, killing row ST-excl-other, token `VERDICT CLEAN`).
- 19 (doc-truth): "process.env replaced as a whole object" removed from the -h "Not detected" list and section 5;
  evidence bullet in 8.3.
- Also applied verbatim (doc only): RECHECK2 R2 NIT 2 (7.3 LZ bullet, 7.2 rev 11 cell) and R2 NIT 3 (4.5).
CASES rev 16 `f2/F2-CASES-EXPECT-rev16.tsv` `6fdf5099` (2026-12-02T01:37:17Z; full copy of rev 15 inside), frozen
before the first edit (01:37:59Z) and the first node run (02:02:02Z).

Shas (sha256/8): prototype `341b0f92` -> `797aa224`; run-probes `ad155ef1` -> `e7ad43b9` (206 -> 208 rows);
check-premises `b5b8a9e0` -> `4e88c1e4`; MUTANTS.tsv `d7618375` -> `61335c97` (102 -> 103 rows); new probe
static-excluded-other.mjs `1063e68b`; probes tree `c7433180` -> `2330e5f3`; unchanged: lazy-global-proof.mjs `167edf78`,
assert/*, attacks/*, run-mutants `28f6bc20`, mutate.awk `52a4f7ec`.

Proofs (batch `f2/F2-batch.sh`, untimed `run`, 2026-12-02T02:02:02Z-02:03:16Z, host "QUIET (load1 1.71, baseline 1.34,
12 cores)", log `f2/F2-batch.log` `ffd88cf8`; fails=0, ORPHAN-CHECK 0), v26.8.2:
| Check | Reading |
| --- | --- |
| -h "Not detected" == section 5 "Known limits" (whitespace-normalised) | IDENTICAL, 1408 bytes; no "whole object" in either |
| `node --check` driver, check-premises.mjs, static-excluded-other.mjs | clean |
| `--self-test` | 66 checks ok |
| run-probes (all rows) | `LANES lane0=12 lane1=73 lane2=82 lane3=10 lane4=31 total=208 pass=208 fail=0 todo=0`, OVERALL PASS |
| ST-excl-other | PASS `rc=1 DIRTY records=[G static Object._eventsCount [added] x1]` |
| static-excluded-other (premise) | PASS `PREMISE OK [static-excluded-other]` |
| run-mutants --only M_px_guard | KILLED `token=[VERDICT CLEAN]` (mutant reads `got_rc=0`, `records=[]`); control PASS |
| run-mutants --only M_ws | KILLED `token=[records=[M node:fs.writeSync [changed] x1]]`; control PASS |

Phase D at prototype `797aa224` (driver `f2/F2-D-auto.sh` = `px/PX-D-auto.sh` with names / paths only, launched by
`f2/F2-wait-run.sh` after the proofs; log `f2/F2-D-auto.log`). Each step once, try 1, `quiet-lock.mjs run --strict`,
host QUIET at each GO, ORPHAN-CHECK count=0 after each step.
| Step | UTC | Host at GO | rc | TOTAL line | Log |
| --- | --- | --- | --- | --- | --- |
| F2-D1 matrix | 02:03:16-02:08:37Z (321 s) | QUIET (load1 2.28, baseline 1.34) | 0 | `checks=23 match=23 mismatch=0 runner-info=9 measured=23 expect_rows=23 proto=797aa224` | `f2/F2-D1-matrix.log` `e063d44a`, `-summary.tsv` `436bb70b` |
| F2-D2 real code | 02:08:37-02:08:46Z (9 s) | QUIET (load1 1.49) | 0 | `rows=64 match=64 mismatch=0 findings=0 kill=[none] not_run=0 measured=64 expect_rows=64` | `f2/F2-D2-realcode.log` `cee4f223` |
| F2-D4 mutants | 02:08:46-02:14:33Z (347 s) | QUIET (load1 1.49) | 0 | `mutants=103 killed=103 wrong_reason=0 survived=0 timeouts=0 errors=0 controls=91 control_fail=0` | `f2/F2-D4-run.log` `424a6979`, `f2/F2-D4-mutants.log` `7902a8c0` |
D1 (summary tsv): v24.22.3 / v26.3.1 / v26.8.2 / v27.0.0-alpha.0.1.0 FULLPASS -- run-probes `total=208 pass=208 fail=0
todo=0` (lanes 12 / 73 / 82 / 10 / 31), attacks 17/17, assert 14/14; v22.23.5 V22REFUSE -- run-probes rc 1 (208 rows =
85 no-tool + 114 tool, of which 113 FAIL with the Node 22 refusal and 1 PASS rc 2, + 9 runner INFO), attacks mismatch
17, assert mismatch 14; 8/8 NFREFUSE witnesses MATCH. Expect files byte-identical to px/ (`38ccb0ab`, `ce851727`).
D2: no record on the 8 untouched packages; v22 rows NFREFUSE. D4: `MATRIX-SHA same sha as the D1 matrix (797aa224)`;
tokens CASES rev 16 `6fdf5099`; M_px_guard and M_ws KILLED with the rev 16 tokens; M_st_fn still reads `s=268`. Dry
runs `f2/F2-D-dry-*.log` rc 0. Wall times REPORTED.
Open (not this unit's; RECHECK2 sections 6-8): Q-IA-NF1SPAWN, Q-IA-QIDS3-FREEZE (not ruled); R1 NITs 1-3 and FILLER;
the Linux capture.
