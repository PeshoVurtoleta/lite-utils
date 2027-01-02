# lite-utils -- the consolidated ledger

*Every design refused, every defect found and fixed, every CI / platform / test-gate / process lesson, and the rule
each one produced. This is the evidence base the tools' current behaviour rests on: it is why a refusal happens
before any spawn, why a timeout must fail by name, and why a matcher must reject more than one failure form. Nothing
here is re-litigated without a **new mechanism**.*

Provenance: built in burst 42 from seven sweep tables (history, changelog, plans, audit, ci, memory; local,
untracked, under `.handoff/evidence/b42-ledger/`) plus the primary files they cite. Evidence labels: a bare sha is a
commit verified present in this repo; `CHANGELOG "<label>"` is a section label in `CHANGELOG.md`; `HISTORY b<n>` is
the burst entry in `.handoff/HISTORY.md` or `.handoff/archive/` (local, untracked); `PLAN-*` files live in
`.handoff/` (local, untracked). A cause the sources do not record is written "cause not recorded" or OPEN. Timings
carry their tier: all CI timings below are REPORTED (hosted CI, one run each, as the cited text gives them).

---

## The laws that fell out (read this first)

1. **A timeout is a named failure before any other check.** A capped child that is killed must throw "timed out after
   <cap> ms" first; an `assert.throws`, a bare `null !== 0`, or a mutant row that only expects "some failure" passes
   on a hung run and turns a gate into a rubber stamp. *(#43, #46-#50)*
2. **A matcher must reject every failure form, not one.** A cap-kill AND a spawn error both fail by name; EPIPE or
   ENOTCONN is benign only with a numeric exit and no timeout. *(#45, #49, #50, #51)*
3. **Refuse before the first spawn or write.** Every unverified input (node binary, `--out`, symlinks, hard links)
   is refused exit 2 with 0 spawns; accepting it and failing later is a fail-open. A `--v8-flags` refusal comes at
   the latest after one `--v8-options` read (#10, #33; gap #66); import-audit's node-major refusal comes right
   after its one `node --version` read, with no other spawn and no write (#179). *(#2, #3, #21, #22,
   #24, #26, #27, #29, #31, #93, #99, #107; gap #109 d)*
4. **Allowlist, never denylist.** A denylist of dangerous flags missed one (`--run`, `--prof`, `--report-*`,
   `--require-module`); the runtime V8 allowlist is the winner, and its one known gap is recorded, not hidden.
   *(#6, #8, #9, #22, #66)*
5. **Resolve once, to one absolute path.** Node is resolved once; a dash-led argument is a name, not an
   option; a logical `..` after a symlink is refused. *(#4, #21, #26, #27, #28)*
6. **Test the tests: every new gate must fail on the old code.** A row that passes on a timeout, a mutant that
   survives, or a control that is not reproducible is a defect in the test, never "re-run it". *(#36, #47-#53, #56, #94, #99, #100, #105, #108, #110, #117-#119, #121, #126, #129)*
7. **Oracles must be portable across userlands.** BSD vs uutils coreutils, macOS awk (cuts at NUL) vs NUL-clean awk:
   accept every form or probe the host. *(#32, #39, #54, #99, #105)*
8. **`spawnSync` blocks the event loop, so a timer cannot fire.** Never judge a child timed out by a timer that
   could not have run; check the exit first. Size caps to the slowest CI leg, and `--test-timeout` to the slowest
   FILE. *(#40, #42, #43, #100, #120)*
9. **A history pin must be reachable from a ref, and a CI view must include `.git`.** Otherwise it passes locally
   and dies (or silently skips) in CI. *(#11, #38, #55, #94)*
10. **Never kill by pattern, never share a scratch dir, never run a test on the live tree.** Lanes work in private
    `mktemp -d` dirs, kill only their own PIDs, and test in an overlay. *(#57-#61, #93, #119)*
11. **A literal REJECT gets one in-burst fix round; a design REJECT stops the unit.** Rejected diffs are parked
    against the overlay base, never reset to HEAD. *(#25, #62, #63, #100)*
12. **A drain killed by the run watchdog must say so.** A reason picked from one timeout-flag read taken before the
    drain waits misattributes a kill at the bound to the fd holder; test the flag again after the waits and name the
    kill (Q-LR2R-F4 (a), maintainer 2026-12-06). *(#183, #184)*

---

## How to add an entry

Entries share one number run across the whole file; a section letter is a place, not a sequence. The next entry is
the next free `#<n>` (grep `^\*\*#` for the highest), appended at the END of its section: A designs refused /
rejected, B defects found and fixed, C CI / platform lessons, D test-gate lessons, E process lessons, F open / known
limits. The shape the recent entries use (#170, #171, #175, #178, #183, #184):

1. Lead: `**#<n> <tool or unit>: <one-line title> (<status>).**` in bold; the status goes in the closing bracket
   when the entry is not simply fixed (#178 "(OPEN cause)", #183 "(mechanism CONFIRMED, trigger a host fact; fixed in
   1.4.1, s25)", #184 "(tool mechanism CONFIRMED = #183 at the 60 s bound; stall cause a host fact; fixed in 1.4.2
   by naming the kill, Q-LRB-FIX (a))", #175 "(Q-RS-WDKILL (a))").
2. Mechanism: what failed, where (file:line), on which host, and what is CONFIRMED vs UNCONFIRMED. A cause the
   sources do not record is written "cause not recorded" or OPEN, and a candidate is labelled UNVERIFIED (#178).
3. Rule: the one sentence the entry produces ("Rule: ..."; #178, #183), and the numbered law it bears on, if any
   (#170 "(law 4)", #181 "(law 6)").
4. Ruling: the question id, the option taken, who and when ("Ruled Q-S22-B7RED (a) ... (maintainer, 2026-12-05,
   ia-140-s22)"; #171, #175, #178, #183, #184). With no ruling, leave the sentence out and never invent an id.
5. Tier: DETERMINISTIC, STATISTICAL or REPORTED for each claim ("Tier: DETERMINISTIC row; the occurrence count is
   REPORTED"; #178, #183, #184; #175 "Tier: design (no gate, not probed)").
6. Line numbers cite the commit or file sha they were read at ("Line numbers at 5c3efa4" #178; "Line numbers at
   b30be32 (import-audit.sh unchanged since 922875a)" #183; "Line numbers at c315b02 (import-audit.sh unchanged
   since 95dad83)" #184).
7. Evidence at the end (only a short unit / root note may follow it: #171, #178, #182): "Evidence (local,
   untracked): `<path>`, ..." with repo-relative paths, run / job ids, and a commit + sha for anything outside the repo
   (#171, #175, #178, #183, #184). Wrap at 120 columns, ASCII only.

A REPORTED number carries its run count and provenance. An entry is not re-opened without a new mechanism (the
opening note of this file).

---

## A. Designs refused / rejected

**#1 MD-32: keep MD-3 and record a READY "ibd hardening" unit.** Options (b) lift MD-3 and fix four lib files plus ibd
(all five shas move) and (c) lift MD-3 for only the B1 fail-open plus a validator both needed a maintainer lift of
MD-3 at that time; (c) was not chosen, no reason recorded. Winner: (a) keep MD-3. Evidence: PLAN-ext-audit.md:229-231
(local, untracked).

**#2 dd refuses M1 before any spawn (0 spawns), contract unchanged.** Option (b), moving the dd M1 check after the
spawn, would weaken a documented claim and was a maintainer-only call. Rule: refuse first. Evidence:
PLAN-ext-audit.md:313-314 (local, untracked).

**#3 Refuse, do not `cd -P` everywhere.** `cd -P` for all header paths moves every header path under a symlinked
dir, so goldens and anchors move. Winner: refuse before any spawn or write. Evidence: PLAN-ext-audit.md:384 (A4 Q1;
local, untracked).

**#4 B2R `mkdir -p --` rejected; B2S `[[ "$OUT" != -* ]] || OUT="./$OUT"` wins.** With `mkdir -p --`, `--out -o`
reached `ls`, which read `-o` as an option and skipped the emptiness refusals (FAIL-OPEN, engine REJECT x2, burst
19). Rule: a dash-led argument becomes `./name`. Evidence: PLAN-ext-audit.md:441-442; CHANGELOG "external-audit
group" (line 699); HISTORY b19 (local, untracked).

**#5 Hard-linked report.txt and DRIVER report.txt refused, not left "not planned".** The orchestrator's option (d)
(no ID written) left both unrefused though they still truncate, a real gap; MD-37 (A12) refuses a hard-linked
report.txt. The bb port went through MD-48: guard MD-37 with `-f` (option (b), port alloc :782 read-only check
first, was a larger change that alters C-10 for bb; option (c), copying the `-e` text verbatim, is false for a
directory). Evidence: PLAN-ext-audit.md:475; PLAN-ext-audit-gB-four-bb.md:97-98 (local, untracked); CHANGELOG
"B-four" (line 796).

**#6 Denylist of entry-replacing / driver-writing flags rejected; runtime V8 allowlist (MD-50) wins.** The denylist
(A18 "Q-ids: denylist vs allowlist", MD-46 LEAD) still accepted `--run`, `--prof`, `--report-*` and flags that
replace the entry point (FAIL-OPEN). Rule: allowlist. Evidence: PLAN-ext-audit.md:614 (A22, Q-1..Q-7, MD-50..56);
PLAN-ext-audit-gB-alloc.md:297-299 (local, untracked).

**#7 MD-34: any symlink is refused, even one whose target is inside DIR.** Keeping an inside-DIR symlink working was
flagged as a maintainer-only narrowing; no reason is recorded for refusing it. Winner: any symlink refused, exit 2.
Evidence: PLAN-ext-audit-gA2.md:79-81 (local, untracked); CHANGELOG "external-audit group (MD-34)" (line 720).

**#8 Preload / print flag arms: prefix globs win over exact forms.** MD-43 rejected the exact `--require` pin
(`--require-module` bypassed it, fail-open) for the literal `--require*` arm; MD-45 rejected exact `--eval` /
`--print` (V8 `--print-*` prints internals into the measured run) for `--eval*|--print*`; MD-44 declined extra `-e`
/ `-p` arms because the letter gate already refuses them; MD-47 chose the die text "or prints V8 internals"
because "never runs" stays false for `--print-*`; bb's MD-44 probe inputs use `--print-opt-code` because bb's own
`*print-bytecode*` refusal fires first with `--print-bytecode`. D2-3 rejected a second backstop arm (check 71 greps
only the prefix) for one widened preload arm. Evidence: PLAN-ext-audit-gB-alloc.md:211,217,223,302,160;
PLAN-ext-audit-gB-four-dd.md:23-24,105-106 (local, untracked); CHANGELOG "B-four" (line 787);
"allocation-diff.sh, external-audit group" (line 827).

**#9 MD-39 / MD-40: exact default-config-file arm, same arm in all four tools.** A broad `*config-file*` glob lost
(reason not recorded; over-refusal risk implied); leaving `--experimental-default-config-file` unrefused lost because
node >= 24 reads `./node.config.json` from the driver's dir; an allocation-diff-only env-file/config refusal lost
because the preload risk applies to all four tools. The alloc test block went to a new `test/ext-audit-alloc.test.mjs`
(it would serialize with B-four, which owns `test/ext-audit.test.mjs`). Evidence: PLAN-ext-audit-gB-alloc.md:81-88
(local, untracked); CHANGELOG "B-four" (line 789).

**#10 MD-56 / MD-57: where the `--v8-options` read goes.** Hoisting bb's read above its `--out` writes puts four
spawn-free refusals behind two spawns; instead it reads right after `--version`, after the writes (MD-57). For ic,
dropping its hashed probe for a single read lost to the MD-56 literal: ic keeps its hashed probe (2 spawns) and gets
a new read right after `--version`. MD-57 amended (Q-BB3, b42): the read still sits right after `--version`, but bb's
`raw/before`, `raw/after` and `stage_write` now come after it and after the version-mismatch exit (only `raw/` and an
empty `report.txt` precede it). Evidence: PLAN-md46.md:236-237,247; PLAN-md46.md "A-b42"; RULINGS-b42-audit.md Q-BB3
(local, untracked).

**#11 History-dependent test rows FAIL when `CI=true`, they do not skip.** Silent skips hide missing pins; the
ruling chose failure. Evidence: PLAN-ci.md:46 (A1 pin check, B2; local, untracked); see #38.

**#12 Q-TN1 / Q-TN2: one shared `test/spawn-cap.mjs` (`capSync`), not per-file copies.** Option (B), local copies of
the v8flags helpers, duplicated 14 hang rows and the census; option (C), shared guard and format only with the async
exit-flag local in 5 files, was not picked (no reason recorded); leaving deopt-diff / v8flags helpers on an allowlist
permanently was refused because the ruling requires one wording across files. Evidence: PLAN-timeout-named.md:65-68
(local, untracked); CHANGELOG "TIMEOUT-NAMED" lines 559-592.

**#13 deopt-diff verdict design (MD-9..14).** Rejected: an opt-in `--by-offset` key (an unrelated edit above a site
would DIFF); a null control over D records only (misses tier-up noise; winner E+D records, tier-up noise gives
NO-VERDICT); counting inlined frames (needs TASK 0c); an `invalidate` D record (needs TASK 0b; listed under "Not
detected"); plain `--trace-deopt` (no frame dump, G3 needs `;;; deoptimize at`; winner `--trace-deopt-verbose`);
default `--runs 2` or a `--concurrent` hatch (no reason written; winner `--runs` 3, no `--concurrent`). Evidence:
PLAN-phase3-g1.md:110-119 (local, untracked).

**#14 Staged mode and report shape (MD-15..17, MD-19, MD-20).** A mktemp stage removed on exit needs a lib edit and
TMPDIR retention, so `--out` is required in staged mode; a NOTE-only bytecode-budget parity line lost because
identical modules read as DIFF (winner NOTE plus DIFF becomes NO-VERDICT); inheriting the lib wording lost to
deopt-diff's own non-directory-OUT refusal; a section only in `OUT/raw/<side>/run.1.txt` is missing without `--out`
(winner: in-memory KEEP clause); exit 2 under -h was refused (no reason written). Evidence: PLAN-phase3-g2.md:92-96;
PLAN-phase3-g3.md:98-100 (local, untracked).

**#15 Numbered markers `@@LITE-MARK op <n>` (MD-18 A).** A bare `@@LITE-MARK op` per op keeps a line per op and
needs a cap; an own prefix `@@DEOPT-DIFF op <n>` means two marker protocols. Evidence: PLAN-phase3-g3.md:93-95
(local, untracked).

**#16 Live rows run on every node (MD-21).** Skipping live rows off node v26.8.2 was refused: exit codes 1 / 0 on
every node, exact lines on v26.8.2. Evidence: PLAN-phase3-g4.md:75 (local, untracked).

**#17 allocation-diff design (MD-22, 23, 24, 29, 31).** REPORTED-only young-count verdicts lost (a leak-driven DIFF
would never get a verdict; winner NO-VERDICT on old-gen GC in window); a `--semi-space N` option lost (no reason
written; fixed 1 MB, min = max); fencing GCs around the window lost to (A) trace on/off (no reason written); a driver
opt-in counter lost to the tool preloading its own counter into every spawn (no reason written); default `--runs 3`
lost to `--runs 5` because of an expected binomial false-DIFF rate on A/A of 0.8-2.4 percent at R=3 vs 0.02-0.12 at
R=5 (INFERRED, not an observed DIFF; PLAN-phase4-g1.md:424-425). Also: the B0 evidence review was REJECTED (DESIGN)
because a G=0 guard made `--zero` always NO-VERDICT (a zero-alloc driver prints 0 GC lines by design). Evidence:
PLAN-phase4-g1.md:232-296,423 (local, untracked).

**#18 ic-diff design (MD-25..28, A7).** `--logfile=-` lost (mixes with driver output; forge/glue risk; winner a
per-run file in a private mktemp dir); an opt-in `--by-site` key lost (line:col shifts on edits); "any X site gives
NO-VERDICT" lost (no reason written; X as a final-state value); limiting attribution to non-`node:` scripts lost (no
reason written; MD-28 later NOT reopened, A3); a combined `--v8-options` probe folded into `--version` lost
(no argv prints both texts, cannot say which failed; own cold spawn, count 7 to 8). Evidence: PLAN-phase5-g1.md:264-
271,369 (local, untracked).

**#19 Scope: four scripts, statistical claims REPORTED only.** S-1: nine separate scripts lost (tiering folds into
deopt-diff, map diff into ic-diff); S-5: statistical claims in `npm test` or on a stat host lost (tier-up timing is
noisy); S-8: a control not reproducible in `npm test` (nondeterministic over 20 local runs) moves to STATISTICAL.
Dropped: warmup-cost as an ms script ("ops until TurboFan" kept in deopt-diff). Deferred: escape-analysis (no stable
user-land trace on release builds) and ArrayBuffer / memory-layout count. Evidence: ROADMAP.md:38,64,73,233-236.

**#20 Sec 6 ruling: no NaN rejection in the allowlist.** Fixing the allowlist to reject NaN numeric
values was out of scope; the maintainer ruled "Record as known". See #66. Evidence: ROADMAP.md:264.

**#112 Parameter-count rule DECLINED (Q-B66-X11; bb; cross-script audit X11).** A rule that accepts a `Bytecode length:`
number only when it is followed by `Parameter count` was considered to close the bare-number-line forgery (#92 (b), #98
(a)) and declined: MEASURED on node v26.8.2 (census of 4008 correct lengths under Worker tears), the rule refuses 591 of
the 4008 correct lengths, and 430 more had `Parameter count ` split from its number (refused only by a whole-line
match). The clean side: 63 of 63 clean lengths were followed by `Parameter count`, and 0 of 4008 lengths were torn
inside their digits. Node 22 / 24: unverified. Ruled DOCUMENT: no code change; bb -h states the trusted-driver limit
with the census (b67). What would re-open it: a new mechanism (a form that does not refuse correct lengths under tears).
Evidence: `.handoff/RULINGS-b66-cross.md` Q-B66-X11, audit/2026-11-10-cross-script/FINDINGS.md, CROSSCHECK.md (local,
untracked).

**#129 alloc-per-op research (b80): STEADY = min, a total_allocated_bytes-only counter, an unpaired offset and an
N-scaled refusal band DECLINED.** Research burst for the 1.1.0 tool (maintainer's prototype d4386d85, untracked). All
numbers PRELIMINARY (one darwin-arm64 host) except one `quiet-lock run --strict` re-run (REPORTED, host QUIET). (a)
STEADY = min of windows 1..K-1 fails open on BOTH known shapes: d4386d85 PASSED `--max 10` on a Map churn (true 45.3
B/op amortized; windows `11.54 91.33 7.61 76.02 76.02`) and `--max 1` on a lane that boxes from window 3 (LiteBisect
LEDGER D2 shape, its run A flags and --warm 5e6), 6 of 6 runs each; in the prototype's default shape (--expose-gc only,
--warm 2e5) the late-box lane was NOT a reproducible control (S1 floor 1.01 / 1.90 in windows 1-2; JIT allocation
likely, not probed), so the control rows use LiteBisect's run A shape (law 6). (b)
`v8.getHeapStatistics().total_allocated_bytes` is undefined on node 22.23.5 and 24.22.3 (engines >= 22), charges a ~256
KiB buffer per read, and its empty-lane floor reached 1.87 B/op; MAX over it false-FAILed a clean lane at --max 1. (c)
Summed `getHeapSpaceStatistics()` space_used_size with a ONE-TIME offset failed open by drift inside a process; with an
adjacent M = 0 twin per GC-fenced sub-window (v8.GCProfiler) it read within 0.0135 B/op of the oracle on node 22-27. It
was not byte-identical across processes, and one tier-transition window read 15.7952 against a true 16. (d) A refusal
band of 50,000 / N B/op was REJECTED in review (DESIGN): the measured bias is per sub-window (measured at --sub 1e4
only), so the band would fail open from --n ~3.1e7 (ARGUED from the box's -0.0016 B/op) and, extrapolated, at small
--sub. Ruled (PROPOSAL-alloc-probe.md section 6, Q-AP-*): paired S2 only, PEAK = max of windows 1..K-1, MEAN printed,
MIN removed, JSON `steady` / `net` removed; the band and the LiteBisect sequencing (its C-late3 control asserts the old
STEADY PASS, and its gates:local reads the LiteUtils root file) go to research rung R4. Leads for other packages (ruled
Q-AP-LEADS (a), no change from LiteUtils): lite-gc-profiler 1.16.0 measureAllocs `maxBytesPerCall: 0` PASSED an
unbounded Map growth (min over batches = 0), 3 of 3; lite-perf-gate's "only reliable detector of transient allocation"
wording predates this measurement. What would re-open: a new mechanism, e.g. a fence that keeps one S1 window exact, or
a measured bias that does not grow with the sub-window count (the N-scaled band); the band itself stays OPEN in R4
(Q-AP-BAND). Evidence: `.handoff/research/alloc-probe/` INTAKE.md, PROGRESS.md, r0-out/, r1-out/, r2-out/ and strict/
(the REPORTED re-run); `.handoff/PROPOSAL-alloc-probe.md` sections 1, 5, 6 (all local, untracked).

**#130 alloc-per-op research R4 (b81): a window-level twin refusal DECLINED; an outlier report blind at N / sub = 1
(TRAP).** Research rung R4 for the 1.1.0 tool; one darwin-arm64 host, node 22.23.5 / 24.22.3 / 26.3.1 / 26.8.2 /
27-alpha; grid PRELIMINARY (225 procs), deciding cells in one `quiet-lock run --strict` hold (150 procs, REPORTED). (a)
The paired-S2 error is three terms, not one per sub-window: a lane-SHAPE term (a 16 B box whose value comes from the
driver's index reads -16 B per sub-window as the mode, at every probed --sub and --n (some windows' mode is 0); the same box from a counter reads 0),
a positive size term (~0.04 % of the bytes), and rare per-WINDOW old-space events: in the measured bracket they read
high (max +241,520 B), in the M = 0 twin low (-260,368 B strict, -443,312 B grid), and N does not shrink them per window.
(b) DECLINED: refusing a window whenever a twin is off its mode -- it voids 21 % of windows (230 / 1,080 at --sub 1e4, PRELIMINARY grid,
--n >= 1e6), because the twin's fixed cost alternates inside a window. Candidate instead (not ruled): a SANDWICH (twin,
measured, twin; accept only equal twins, else re-run, else VOID) -- strict: 0 of 1,260 windows more than 8 KB below the
mode, 232 retries; a retry calls the lane again, so a call-count-keyed lane (LiteBisect's late3) shifts. (c) TRAP: the
R4 report flagged an outlier as "window error minus the per-sub-window mode error", which is identically 0 when the
window has ONE sub-window (N / sub = 1), so it never saw the largest clean-twin window: -2.038 B/op (PRELIMINARY, grid only), a 203,816 B old-space
DECREASE in the measured bracket with a clean twin (--sub 1e5 --n 1e5, 26.3.1); the sandwich cannot refuse that class.
Found by the b81 reviewer reading the raw JSON, not by the report. Lesson: an outlier test that subtracts a statistic of
the same sample is blind where the sample has one element; check the raw extremes too. Q-AP-BAND stays OPEN: the
maintainer deferred it to rung b81b (band3 at --sub 1e5 / --n 1e5 / --n 1e8, plus a retry on any negative per-space
delta). Ruled b81 (PROPOSAL-alloc-probe.md section 7 "Rulings b81"): Q-AP-LB (a) field-keyed C-late3, Q-AP-ABORDER
(a) interleaved per lane, Q-AP-PCBUILD (a) record only, Q-AP-PCCI (a) not in 1.1.0; rung 2b (Orinoco) runs as its own
burst b81b. What would re-open (b): a twin whose fixed cost is constant inside a window (measured). Evidence:
`.handoff/research/alloc-probe/` INTAKE.md (R4 addendum), PROGRESS.md (R4, S4), r4-band.mjs, r4-report.mjs, r4-out/grid
and r4-out/strict; `.handoff/PROPOSAL-alloc-probe.md` section 7 (all local, untracked).

**#131 alloc-per-op research b81b: the plain sandwich DECLINED as the band rule; three measurement traps (TRAP).**
Research rung b81b for the 1.1.0 tool; one darwin-arm64 host, node 22.23.5 / 24.22.3 / 26.3.1 / 26.8.2 / 27-alpha;
corners grid 225 procs + rung 2b 45 procs, `quiet-lock run` NOT strict, host noisy: every number PRELIMINARY. (a)
DECLINED: the sandwich of #130 (accept a sub-window only when its two twins are equal) as the refusal rule -- at --sub
1e3 --n 1e5 on 27-alpha one box window read 6,160 B below its mode from a 7,760 B old-space DECREASE in the measured
bracket with equal twins. Ruled instead (Q-AP-BAND (a)): also re-run any triple in which ANY per-space used delta is
negative (used size cannot shrink without GC work); 0 windows below the lane's modal bias at every probed cell, band lo =
32 / sub, hi = 524288 / N + 0.001 x peak, --sub 1000..10000, --n 1e5..1e8, N / sub <= 1e4. (b) TRAP: a retried
sub-window calls the lane again, so a lane whose cost depends on its own call count changes cost under retries (the
`late` lane read +16,000 B and +3,201,632 B in a window where its truth was 0); the bytes are real, the oracle's truth
model was wrong. (c) TRAP: at --sub 1, 22.23.5's 16 B box lane read 9.84..10.32 B/op in judged windows (fail-open); at
--sub >= 1000 it is exact -- the --sub lower bound guards correctness, not just runtime. (d) TRAP: a fixed 64 MB GC-fence must-fail control recorded 0
GCs on 24.22.3 after 1e8-op lanes and after ~300 KB-per-op lanes; a fixed-size fence is not a universal control once
the heap has grown. Also found (no trap): constructor, class-field and literal objects read the same 32 B/op steady
and the default warm-up covers them; S2 counts new_large_object_space (300,056 B/op for a flattened 300,001-char
string; 22.23.5 VOIDs every such window). Lesson: a refusal rule keyed on twin agreement cannot see an event in the
measured bracket; also refuse on a per-space check (no used-size shrink in any bracket -- a shrink is GC work the
fence does not record) and let the band's hi absorb one-time increases (E21). What would re-open (a): a
measured-bracket decrease with equal twins shown impossible on every CI node. Ruled b81b (PROPOSAL-alloc-probe.md
section 11 "Rulings b81b"): Q-AP-BAND (a); rung 2b scope 2b-6 / 2b-6c / OR-5, OR-1..OR-4 deferred. Evidence:
`.handoff/research/alloc-probe/` INTAKE.md (b81b addendum), PROGRESS.md (b81b), r5-band.mjs, r5-shape.mjs,
r5-report.mjs, r5-out/corners and r5-out/shape; `.handoff/PROPOSAL-alloc-probe.md` section 11 (all local, untracked).

**#145 shape-diff (1.2.0): `--stable`, the ic-diff map section and an inspector re-architecture refused; K + @@LITE-MARK deferred (b103 / b104).**
(a) Refused (SPEC-1.2.0 section 2 rulings): a `--stable` mode (Q-SD-KEEP (a): shape-diff is a standalone bash
diff-only tool, so the one-call `push(1.5)` blind spot, #146, is documented prominently instead of covered); the
ic-diff `--log-maps` map section (Q-SD-ICDIFF (a): shape-diff owns `--log-maps`; src/ic-diff.sh has 0 log-maps hits,
ROADMAP 994431a R3); an inspector-based re-architecture of the trace reader. (b) Deferred, not refused: K +
@@LITE-MARK, an in-driver marked window. Q-SD-GUARD (b) took the guard as "an optimizing compile or an attributed
map / shape event", so a clean array / arithmetic function reads NO-VERDICT unless warmed; a later minor may add K +
@@LITE-MARK. Rule: a diff-only trace tool says what its verdict needs as evidence and answers NO-VERDICT without it,
not a guess; none of the three is re-opened without a new mechanism. Tier: design (no gate). Evidence (local,
untracked): `.handoff/b103/SPEC-1.2.0.md` sections 2 / 7 / 9.

**#171 class-window T-2 (the forged location) is declined for 1.3.1, and F-CW1 is falsified (Q-CW131-T2FORGE (a)).**
The T-2 limit (a NON-target class with fields reads NO-VERDICT) stays a known limit in README / llms.txt; the work moves
to research cw-r4. F-CW1, the claim that the conjunction is unforgeable from JS (RESEARCH :86-:87, Rung 1 :46), was
FALSIFIED by REVIEW-G2-B5 blocker 1: a getter named `<Symbol: (class_fields_symbol)>` passes a whole-line substring
test over V8-printed details, and the prototype 9648ef9e :73 shares it. Law candidate: a substring test over text V8
prints from user-chosen names (function names, keys) is never a proof of origin. Evidence (local, untracked):
`.handoff/cw-131/PLAN.md` (A-9, C-12), `.handoff/NEXT.md` FILLER 263;
`.handoff/cw-131/REVIEW-G2-B5.md`. Unit cw-131.

**#179 import-audit accepts only the D1-measured node majors 24, 26, 27; the version read is its one spawn before
the refusal (Q-IA-MAJORS (a), Q-IA-NF1SPAWN (a); ia-140 C-MAJORS).**
The prototype accepted every major >= 24 (P:1424-:1425), so a never-run major (25, 28 and later) could give a verdict,
CLEAN included: the runtime guards name specific internal fields, and a major that changes an unguarded one (e.g. what
`getActiveResourcesInfo()` lists) could read a false CLEAN (INFERRED, not measured). Ruled (a) "D1-measured majors
only": the root accepts 24, 26, 27 (the majors whose D1 matrix passed at the shipped sha); right after the one
`node --version` read (no other spawn, no write) exit 2, `Node 22: trackPromises unsupported, the PromiseHook guard
cannot hold` for 22 and `Node <N>: not a measured major for import-audit (24, 26, 27)` for any other major (each
printed as `import-audit: <msg>` then `VERDICT NO-VERDICT` on stderr); a new major joins once D1 passes on it. This
narrows Q-IA-NODEFLOOR-R2 (a) (Node >= 24). Q-IA-NF1SPAWN (a) amended the ruling text "before any spawn": the major
cannot be known for an arbitrary `--node` binary without running it, and the read writes nothing, so it joins law 3's
named read-before-refusal exceptions (law 3 above; llms.txt "Rules for a caller"). `-h` and `--self-test` dispatch
before the version read (C-HELP). Gates that fail on the accept-every->=24 prototype: G1 self-test (v25 / v28), G2 V-25
/ V-28 + M-MAJ (SPEC C-MAJORS). Tier: DETERMINISTIC. Evidence (local, untracked): `.handoff/ia-140/SPEC.md` (C-MAJORS,
C-HELP, section 3 Q-IA-MAJORS / Q-IA-NF1SPAWN). Root 2152dacf at b7115c3.

**#216 suite-run: three designs declined in the 1.5.0 audit-fix stack (Q-SR150-HIDDEN (a), Q-SR150-NODEPATH (a),
Q-AUD-LIBENV (a)).** (1) Dot-named pairs run by `shopt -s dotglob` (Q-SR150-HIDDEN option (b), "a dot-named directory is
a pair like any other"): declined; the ruled (a) is that a name starting with '.' is never a pair, a hidden directory
holding a lite.conf is refused, and `shopt -u dotglob` makes that the same on every host (src/suite-run.sh:115). The
triage's measured cost of (b): a stray `.cache/` under bench/lite would refuse every run; (b) was not run against any
test file. (2) Keep refusing a bare `--node` name found through a relative, empty or '.' PATH entry, with a true text
(Q-SR150-NODEPATH option (b)): declined; (a) is ruled: the name is joined to the caller's cwd once and handed to every
tool as one absolute path, as the seven tools already accept it, and `--node true` keeps its refusal (M14; the old text
was false for that input). (3) One lib/prologue.sh scrub in this release (Q-AUD-LIBENV option (b)): declined; it would
rebuild all nine bash roots, move every root sha pin and need a GREP_OPTIONS row per root, and nobody had probed the
siblings. Ruled (a): suite-run keeps its own `unset GREP_OPTIONS` and `set +f +C` (src/suite-run.sh:113-115); a later
unit probes each sibling's verdict path under GREP_OPTIONS / SHELLOPTS and then moves the lines into lib/prologue.sh.
Rule: a scrub that rebuilds every root waits for a probe of every root. Ruled "All (a) as recommended" (maintainer,
2026-12-08, lu-main-2 hand-over; RULINGS items 2, 3, 6). Tier: design (the dotglob cost is a triage measurement,
REPORTED, one run). Line numbers at 5ad23bd (src 44acb726). Evidence (local, untracked):
`.handoff/RULINGS-audit-fix-150-144.md` items 2, 3, 6; `audit/2026-12-08-suite-run/orchestrator/TRIAGE.md` section 4.

**#232 heap-count-diff (L5 research, r-hcd): a whole-snapshot JSON.parse cannot count a heap past the string limit
(measurement trap; design declined; PROPOSAL RULED 6 / 6 (a); shipped in 1.8.0, the heap-count-diff minor).**
(a) The research preload read the whole heap snapshot with readFileSync + JSON.parse, which throws past
MAX_STRING_LENGTH (536,870,888 chars on node 26): a 655 MB snapshot gave NO-VERDICT (no `R ok`, string too long), so
the tool could not serve the heaps where retention matters (R2-L5-2, reproduced r-hcd R2; the streaming counter read
Foo 1000 x3 on the same snapshot). (b) Fix in research: a one-pass streaming counter, parity-tested against JSON.parse
on 16 snapshots (4 drivers x 4 nodes: v22.23.5 / v24.22.3 / v26.8.2 / v26.13.1) with full-histogram parity at chunk
sizes 64 B / 4 KiB / 1 MiB (1 B / 7 B on 2 snapshots, node 26.8.2); stride / no-type mutants break parity; a truncated
file gives rc 1, never a partial count (r-hcd R1). R1 reached only the truncated-file path (3 cuts, all `truncated
snapshot`): the other four fail-closed throw paths (an unexpected byte, a node count that differs from the header's
node_count, a nodes array ending mid-tuple, a name index with no string) exist in probes/stream-count.js:40-43,84 but no
run reached them, so each needs its own planner test row; the planner's parity oracle is the JSON.parse histogram on
small snapshots. (c) Declined: `--trace-gc-object-stats` as the count (R4: it needs a forced GC and --expose-gc, which
the driver can see; A/A-stable and +200 exact, but a Foo / Bar swap reads SAME because it has no constructor identity;
Q-HCD-OSTATS (a), named in -h "Not detected" and kept as a lead for a later by-instance-type mode) and
`v8.queryObjects` (R5: it needs the class object, counts subclasses and prototype objects (1011), experimental;
Q-HCD-QO (a)). (d) Trap noted: the type filter is load-bearing (four non-object snapshot nodes share a class's name),
and a driver must hold FLAT strings to grow the strings section (cons strings are named "(concatenated string)";
reasoned from the snapshot format, not probed: r-hcd ran only the flattened driver). A Foo dropped before exit is not
counted (R6: N Foo 1, 4 nodes x 2). Cost (nominal): ~60-70 ms per run fixed; ~1.1 us + ~0.35 us and ~1.4 KiB peak RSS
per live heap node (R3). Rule: a count that parses the whole snapshot as one string is bounded by MAX_STRING_LENGTH
and fails closed there; a counter must stream and fail closed on any parse surprise, with the JSON.parse histogram as
its oracle. Ruled Q-HCD-COUNTER (a) "In-process stream" (maintainer, 2026-12-10, r-hcd): the preload writes the
snapshot at exit and counts it in one 1 MiB-chunk forward pass, failing closed on any parse surprise. The (a)-over-(c)
basis is REASONED, not measured: the claim that an out-of-process count "buys nothing measurable" was never measured
(claims review cr-tools, REVIEW-hcd-r1 B10); the maintainer (cr-tools, 2026-12-10) answered "Keep (a), reasoned": (a)
stands on one process and a smaller fixed cost on small heaps, and the in- vs out-of-process count A/B (REVIEW-hcd-r1
U1) is a planner TASK 0 row with a reopen rule. The hint in the question that ruled this, "~150 ms faster at 1e6", is
~115 ms with the spawn counted (REVIEW-hcd-r2 N1); the maintainer was told in the r2 question (cr-tools, 2026-12-10)
and kept (a) ("Apply + one shared r3"). Also ruled (maintainer, 2026-12-10, r-hcd): Q-HCD-COST (a) "-h + per-run
line" (-h and README state the nominal cost; each run's snapshot size is printed as a REPORTED line; no memory
guard); Q-HCD-BUILD (a) "lib/ rebuild" (the r1 port, port/heap-count-diff.r1.sh sha8 889da121, is the behaviour
reference and its self-test rows carry over). Q-HCD-SLOT (a) "Next minor after 1.5.1" (MINORS-PLAN slot 6) was AMENDED
2026-12-10 by the maintainer (main session lu-main-2; answer verbatim "L12, then L9"): the order after 1.5.1 is L12
bytecode-context, then L9 deopt-dependent, then heap-count-diff. Not built: the planner pass needs the maintainer's
word (Q-140-CHAIN). Tier: the counts (R1 parity, R2, R4-R6) are DETERMINISTIC candidates, not yet gated; every timing
and cost number is REPORTED on a PRELIMINARY host, bash 3.2.57, lock per batch; the in- vs out-of-process A/B is
unmeasured. Evidence (local, untracked): `.handoff/PROPOSAL-heap-count-diff.md` (sections 5-7),
`.handoff/research/post-1.0/hcd/` (INTAKE.md, PROGRESS.md, probes/, port/, evidence/r0 r1 r2 r3 r4a r4b r6 .log).
Update (2026-12-23; it supersedes "Not built" and "unmeasured" above): the tool shipped in 1.8.0. Plan rulings
(maintainer, 2026-12-11; all (a); .handoff/hcd/RULINGS.md, 10 rulings over 11 Q-ids): a tie at bare reopens the count
A/B; the counter is tested cut out between markers; the mocks-runner gate row; empty / duplicate --ctor names are
refused, the preload counts on the main thread only and fd 3 is parsed strictly; the A/B runs before the slot; the
stale-count sweep and the Known-limits doc test are added; suite-run does not run the tool; roster rows and the env
join. Q-HCD-PROTO (a) (2026-12-13): counting by name stays and the prototype-object count is documented. Count A/B,
REPORTED (2026-12-12 local, Darwin 27.2.0, Apple silicon, host QUIET, 9 rounds, medians, in-process minus separate
process): node v26.13.1 bare -18 ms, 1e5 objects +48 ms, 1e6 objects +120 ms (REOPEN by the rule); node v22.23.5
-19 / -20 / -17 ms (KEEP); re-ruled 2026-12-12 Q-HCD-COUNTER (a) "Keep in-process".
Evidence (local, untracked): `.handoff/hcd/g3/snap-u1b/U1-ab-*.log`.

**#233 ir-diff (L8 research, r-l8): printed `Call [Code:Allocate]` is blind to folded additions; the operand-resolved
size key wins; `--redirect-code-traces-to` is no forge-free route (research; PROPOSAL RULED 8 / 8 (a); built: the
ir-diff minor, shipped in 1.9.0).**
Nodes: v22.23.5, v24.22.3, v26.3.1, v26.8.2, v26.13.1, v27.0.0-alpha.0.1.0 arm64, plus Rosetta x64. Every number is a
COUNT from untimed runs, REPORTED. (a) Allocation (F5): 0 bare Allocate ops in the final IR (G1 re-confirmed, 108
units); the fast path is inline and `Call [Code:Allocate]` is the slow-path call, ONE per folded group (1, 2 or 3
escaping objects in one block = 1 call; a non-inlined call between them = 2). As printed, the key is BLIND to a folded
addition: fold-1 (one object) == fold-arr (array + elements) and nest-1 == nest-2 (a nested object added) on 6/6
nodes. Resolving the operands (callee `<Code BUILTIN AllocateInYoungGeneration>`, size `Constant()[word64: N]`) bites:
sizes 32 / 64 / 40 / 72, DIFF 6/6. Ruled Q-L8-ALLOCKEY (a): key `AllocCall <builtin> size=<N|dyn>`, documented as
"folded allocation groups and their bytes, never objects". (b) Calls (F6): a JS call prints `[JS:js-call:r1s2i6f1]`
with NO target (the callee is operand 1, `<JSFunction NAME (sfi = ...)>`); resolved `target=ha` vs `target=hb` is DIFF
6/6 where the printed meta reads SAME. Ruled Q-L8-CALLKEY (a): `JSCall [JS:...] target=<name|dyn>`, name sanitized to
`[A-Za-z0-9_$.]`. (c) Write barriers (F7): StoreWB base / offset is version and architecture lowering (arm64 v24+
`[raw, <rep>, <kind>]`; v22 arm64 and Rosetta x64 v26 `[tagged base, <rep>, <kind>, offset: N]`); Q-L8-WBKEY (a) keys
`StoreWB <rep>, <barrier kind>`. (d) Forgery (F10): a driver whose target never reaches TurboFan can print a fake unit
on stdout and the stdout route takes it (1 unit, forged multiset, 6/6). `--redirect-code-traces-to` does not capture
--trace-turbo-graph (no file on 6/6), so it was rejected as a forge-free route. Pairing the SAME run with `--log-code
--logfile=<private> --no-logfile-per-isolate` and requiring (TurboFan code-creation records for the name) == (stdout
units) catches the forge 6/6 and leaves the multiset unchanged 6/6; Q-L8-FORGE (a), residual (a driver writing into
the log path it can read from execArgv) documented. Other findings that decided rulings: the kept banner is
`V8.TFTurboshaftRecreateSchedule` on v22 (18/18) and `V8.TFTurboshaftSpecialRPOScheduling` on v24 / v26.x / v27a (90/90)
and Rosetta x64 (36/36) (Q-L8-BANNER (a): per-major allowlist, unknown banner = NO-VERDICT naming it); 9/9 must-fail
pairs DIFF on 6/6 nodes; A/A natives 132/132 cells 1 distinct multiset; v22 prints no deopt reasons (Q-L8-V22 (a): key
`DeoptimizeIf [negated|plain]` plus a header note); no deferred / hot mark exists in the kept section (F9).
OSR (F14, CLOSED: Q-L8P-OSR (a), an OSR compile is NO-VERDICT): a 3e6-iteration loop gave 0 TurboFan units for the
target on v24 / v26.x / v27a and Rosetta x64 (fail closed), and 1 unit on v22.23.5 (5 `OsrValue` ops; its Begin line is
byte-identical to a non-OSR compile, so on v22 the stdout route would count an OSR unit). Every OSR run used natural
mode (--concurrent-recompilation); under the tool's --no-concurrent-recompilation G0 A5 read the same (2026-12-13, 130
of 130 runs as expected: 0 units on v24 / v26.x / v27a, 1 unit with 5 `OsrValue` on v22). x64
(F13): no x64 host; the Rosetta evidence is PRELIMINARY and UNVERIFIED (Q-L8-X64 (a): "x64: UNVERIFIED (no
x64 host)" until a hosted-CI ubuntu x64 capture; it ran on 2026-12-24 and Q-L8G4-X64LINE (a) replaced the text, see
below). Rule: a verdict key must be built from resolved operands, not from the printed meta, wherever the printed form
folds or hides what changed; and a trace read from stdout needs a second channel (the --log-code pairing) before it can
be trusted against a forging driver. Ruled Q-L8-BANNER, -ALLOCKEY, -CALLKEY, -WBKEY, -V22, -WARMUP, -FORGE, -X64 all (a)
(maintainer, 2026-12-10 ~04:50Z, r-l8, two sittings). Q-L8-WARMUP (a) ("the tool forces nothing; the driver is
responsible"; 0 units -> NO-VERDICT with a hint; always `--no-concurrent-recompilation`): claims review (cr-tools,
REVIEW-l8-r1 B4) found the "non-inlinable dispatch" evidence used `%NeverOptimizeFunction` (still
--allow-natives-syntax) with concurrent recompilation ON; the natives-free dispatch was measured later (G0 below).
The maintainer (cr-tools, 2026-12-10) answered "Keep (a), close by TASK 0": WARMUP (a) stands on the corrected basis,
REVIEW-l8-r1 U1 (natives-free dispatch, --no-concurrent-recompilation, 6 nodes, K=10) is the planner's TASK 0, and if it
drifts or reads 0 units WARMUP reopens before any coder batch. Probe defect recorded: the pre-registered R7 guard
matcher read 0 TurboFan records on every run as run (ea-esc-prop NO-VERDICT 6/6, a false refusal); H10 holds only under
the offline recount (R7b-offline.log), a matcher refit made after the result without the addendum INTAKE section 5
requires; the claims reviewer re-derived the R7b counts with an independent parser: 18/18 equal. Tier: every verdict
proposed is DETERMINISTIC (A/A 132/132 natives and 24/24 dispatch cells measured); every number here is a REPORTED
count, no timing claim. Closed by G0 (l8-g0, 2026-12-13, 2723 untimed node starts, 6 nodes, macOS arm64, REPORTED): the
two planned natives-free driver forms failed WARMUP (only 26 of 30 and 5 of 30 cells passed), so WARMUP was reopened and
a third form (T: a helper warmed by six other functions, the target read from a table) was written down and reviewed
before any run (Q-L8P-WARMUP2 (a)): 300 of 300 good runs, 30 of 30 cells with one key set, 5 pairs DIFF on 6 of 6 nodes,
code records == units in 600 of 600 runs, a real-code rung 7 of 7 on v26.8.2. x64: the hosted capture
(research-capture-l8, run 51520960316 @ d4901e70, 2026-12-24, 8 node versions, REPORTED) reads KEEP on 8 of 8 legs;
there node 22 prints another graph banner (`before instruction selection`) than on arm64 (Q-L8G4-X64LINE (a): `-h` names
the capture). Rule: a warm-up form is evidence only for the nodes it was run on; `0 units` stays NO-VERDICT with the
driver shape in the message. Evidence (local, untracked): `.handoff/PROPOSAL-l8-ir-diff.md` (sections 2, 5, 7),
`.handoff/research/post-1.0/l8/` (INTAKE.md, PROGRESS.md, probes/, evidence/R0-R7.log, evidence/R7b-offline.log).

**#234 feedback-diff / tier-diff (L10 research, r-l10): `--log-feedback-vector` is a per-optimizing-compile snapshot and
a vector-only compare reads a FALSE SAME on node 27; tier-diff declined as a tool (research; all six Q-ids RULED; tool
not built).**
Nodes 22.23.5 / 24.22.3 / 26.8.2 / 26.13.1 / 27.0.0-alpha.0.1.0, untimed, one host; every number is REPORTED and no
timing claim is made. (a) `--log-feedback-vector` is a per-optimizing-compile snapshot (Maglev and TurboFan each), not
the "first creation" its help says (F-1). A function never optimized, or only inlined, has no record -> NO-VERDICT,
never SAME. Identity does not trust printed names: record field 5 is the new code's start address, which joins to the
`code-creation` record (`--log-code`) carrying `name file:line:col` (F-1, F-9), so two same-named functions in two
files stay apart. (b) The content is version-dependent and can produce a FALSE SAME (F-3, F-5): V8 14.6 (node 26)
moved CompareOp feedback into the bytecode (`TestLessThan a0, EmbeddedFeedback[0x0]`), V8 15.6 (node 27) moved BinaryOp
too (`Add a0, EmbeddedFeedback[None]`); on node 27 the Smi-vs-double pair reads identical. Visible slot kinds: node 22
and 24 BinaryOp + CompareOp + loads / stores / keyed / calls / literals; 26 BinaryOp + the rest; 27 the rest only. Ruled
Q-L10-ABSENT (a): a per-V8 table of slot kinds kept in bytecode; one --print-bytecode read per side finds those ops;
the verdict covers vector slots only, the report prints `not observable on V8 <x>: CompareOp[, BinaryOp]`; a 0-slot
vector is NO-VERDICT. (c) A naive backslash-n split of the record is forged by a property key; slot text must be
unescaped left to right (F-12, with its must-fail driver). Format: 9 fields on v22, 6 on v24+; the glued count equals
the printed count on all 1912 records that print one (F-2). (d) A/A: 10 / 10 identical after address normalization on
every node; unrelated driver changes, a file rename, --gc-interval and --single-threaded changed nothing (F-4, F-7).
But --stress-compaction moved the compile point on v24.22.3 (invocation 502 -> 662 / 663) (F-8): the snapshot point
follows tier-up timing, which follows GC. Natives (`%PrepareFunctionForOptimization` + `%OptimizeMaglevOnNextCall` /
`%OptimizeFunctionOnNextCall`) pin the snapshot at invocation 2, identical in 3 / 3 (nat) and 2 / 2 (natd) runs (F-11):
a CANDIDATE S-8 control pair, not yet shown over S-8's 20 runs (Smi / double DIFF on 24 / 26; on 22 only the Smi side
ran, via %OptimizeFunctionOnNextCall; a Load / Store / Call slot class is needed for 27). (e) tier-diff: under the
flag every trace tool here already owns, `--no-concurrent-recompilation`, the targets' --trace-opt / --trace-deopt /
--trace-osr sequence (addresses, times, opt ids normalized) was identical 8 / 8 on every node (T-2), unchanged by an
unrelated hot allocating function (T-3) and by --stress-compaction / --gc-interval (T-6); --single-threaded,
--predictable and --no-concurrent-osr / --no-concurrent-sparkplug added nothing beyond it (T-2). The must-fail control
has teeth: with concurrent recompilation ON (node default) the same A/A gave 3-6 distinct sequences of 20 per node
(T-1); must-DIFF pairs (300 vs 30000 calls; a late deopt) differed on every node (T-3). Limits: the trace carries no
invocation counts, so a compile point that moves is invisible to a sequence key (F-8 moved one under compaction on
v24); tier labels are per node (v22 TURBOFAN only; v24+ MAGLEV + TURBOFAN_JS, T-4); `[delaying optimization ...]` was
not exercised (T-5); OSR entry lines were untested for A/A (T-2); no real-code rung (T-7, #159 / #160). Overlap: tier
reach per function is already read by code-size-diff (its --tiers keys, per its -h; which verdict a tier reached on one
side only gets was NOT checked here) and deopts by deopt-diff; what only a tier-diff would add is the ORDER of events
and OSR entries. Rule: a vector-only feedback compare must name what it cannot see (hidden slot kinds, per V8 major)
and fail closed on an empty vector, and a snapshot taken at a compile point is only as stable as the tier-up timing
that picks the point. Ruled (maintainer, 2026-12-10, r-l10, AskUserQuestion): Q-L10-SHAPE (a) a new root
`feedback-diff.sh` on ic-diff's frame (driver mode, --fn, --runs null control, shared lib fragments), own -h / README
section / self-test, its verdict = the feedback the optimizer compiled against; Q-L10-ABSENT (a) as above;
Q-L10-TIERCLASS (a) STATISTICAL on user drivers, guarded by the run-1-vs-N null control, DETERMINISTIC only for
--self-test and the natives control pairs (S-8), in npm test only where EXACT over 20 runs; Q-L10-TIER (a) no tier-diff
tool now, a README / llms.txt "Reading tier-up" docs recipe (code-size-diff --tiers keys for reach + OSR, deopt-diff
for deopts, threshold flags as --v8-flags tuning, never a verdict on raw counts), ROADMAP L10 records T-1..T-7 and that
--no-concurrent-recompilation is the deterministic A/A setup; Q-L10-ORDER (a) a post-1.5.x minor after the current
queue, the planner input being the PROPOSAL + its rulings; Q-L10-REALCODE (a) before feedback-diff's planner pass, ONE
real-code research rung on two suite packages (e.g. LiteSignal, LiteLogLogN): A/A + an unrelated-change pair on real
commits. Next (needs the maintainer's word): that rung, then a planner pass. Tier: all findings REPORTED counts from
untimed runs; feedback-diff on user drivers is STATISTICAL (Q-L10-TIERCLASS (a)); tier-diff's A/A under
--no-concurrent-recompilation holds on tiny drivers, the same standing deopt-diff and inlining-budget-diff have, and a
user-driver before / after of tier-up stays STATISTICAL under S-5 with the null control as the guard. Evidence (local,
untracked): `.handoff/PROPOSAL-l10-feedback-tier.md` (sections 1-6), `.handoff/research/post-1.0/l10/` (INTAKE.md,
PROGRESS.md F-1..F-12 and T-1..T-7, REVIEW-claims-r1.md, out/).

---

## B. Defects found and fixed

**#21 Node binary re-looked-up after each `cd` (FAIL-OPEN; inlining F1).** Before and after could run different
binaries. Fix: node is resolved once to an absolute path; `--node` naming a builtin, directory or non-executable
file is refused exit 2 before any spawn (inlining F11 is the same class). Evidence: CHANGELOG "external-audit group
(bb, dd)" lines 693, 696; audit FINDINGS F1, F11 (local, untracked). ibd: was "open until the D-4a group lands"; closed by U1 (F1 / F11), which ran first (CHANGELOG "U1").

**#22 `--v8-flags` unchecked passthrough (FAIL-OPEN; F2, F15, A3, A5, B19, D4).** Flags that load code (`--require*`,
`--import*`, `--loader*`, `--snapshot-blob`), read files (`--env-file*`, `--experimental-config-file*`), run code
(`--eval*`, `--print*`) or write files ran inside the measured process. Fix: prefix-matched refusal before any spawn
(MD-39, 40, 42, 43, 44, 45), later the runtime allowlist (MD-50, see #6). Evidence: CHANGELOG "B-four" lines 787,
788; "allocation-diff.sh, external-audit group" line 827; audit FINDINGS (local, untracked). ibd: was "open until the D-4a group lands"; closed by U1 (F2 / F15) (CHANGELOG "U1").

**#23 Malformed `--v8-flags` entries accepted.** `---x` and `--=1` passed (ic-diff); each flag must now be `--` plus a
letter. Related: a non-numeric inlining limit in `--v8-flags` died only after spawns (F12). Evidence: CHANGELOG
"ic-diff external-audit" line 744.

**#24 Unwritable / unreadable output paths passed (F2 of the external audit; MD-34, MD-37, MD-36).** An unwritable
report.txt / raw or an unreadable raw/ (0300) passed checks, the run executed, exit 0, files overwritten; a
report.txt symlink was followed (write changed the target); a report.txt with another hard link was written through;
a dangling raw/ symlink was misreported "not empty" (and macOS `ls -A` lists the dangling entry, so plan premise P36
was wrong - HISTORY b31). Fix: refused with 0 spawns ("would follow it", "would change that file too", "is a
symlink"). Evidence: 151985d (F2 closed); CHANGELOG "external-audit group" lines 705, 720; "B-four" lines 795, 796;
HISTORY b31, b27 (local, untracked).

**#25 Dangling raw/ read as "not empty": engine REJECT (DESIGN), burst 27.** MD-36 was placed after the `ls -A` line,
so the dangling case never reached it; unit parked, MD-42 added. Evidence: HISTORY b27 (local, untracked); CHANGELOG
"B-four" line 795.

**#26 `..` after a symlink put outputs in different directories.** raw/ and report.txt named different directories
(OUT_L); the out was written to a checked dir. Fix: one directory (logical or physical) for all outputs; refused with
0 spawns; the header prints the physical path. Evidence: CHANGELOG "external-audit group" lines 728, 765.

**#27 Dash-led `--out` read as `mkdir` options (exit 2 only after the `--version` spawn); `cd -- -` = OLDPWD.**
Engine REJECT x2 (FAIL-OPEN) in burst 18: a dash-leading arg resolved to OLDPWD, and `--node -/node` ran. Fix: a
dash-led path is a name. Evidence: CHANGELOG "external-audit group (bb, dd)" line 699; HISTORY b18 (local,
untracked); inlining F7 / F16 (dash-led `--before/--after/--driver`, local, untracked).

**#28 Logical `cd` resolves `..` lexically: `link/../d.mjs` ran a decoy (FAIL-OPEN, burst 19).** Engine REJECT x2;
unit parked, planner DELTA A4. Evidence: HISTORY b19 (local, untracked); PLAN-ext-audit.md A4.

**#29 Empty-value arguments exited 0 (burst 4 qa FAIL-OPEN).** `--fixtures ''`, `--out ''`, `--node-version ''`,
`--v8-flags ''` were not rejected; fix is a one-line die on empty value (a blank `' '` was still fail-open and got an
engine REJECT). Evidence: HISTORY b4 (local, untracked).

**#30 Parser and matcher fail-opens in the first bursts.** Burst 2: repeated `--max` / newline dropped gate entries
(fixes C1-C8). Burst 3: `--nomax-...` prefix form accepted and no-form rows missing (engine REJECT, hard stop,
R1-R9). Burst 9: a deopt line glued after driver output was dropped (A3 addendum). Burst 13: TF taken from a loose
substring match (4 LITERAL rejects). Also, bytecode-budget 2^53 / 2^63 lengths read as SAME and passed
WITHIN exit 0 - fix: length capped at 1..9 digits, longer is NO-VERDICT. Evidence: HISTORY b2, b3, b9, b13 (local,
untracked); CHANGELOG "bytecode-budget" line 674.

**#31 Walk hang on relative OUT in an unsearchable cwd (burst 23).** Fix: guard `&& "$OUT_UP" != .`. An unreadable
DRIVER (chmod 000) was probed and ended NO-VERDICT after a spawn; now refused exit 2 before any spawn. Evidence:
HISTORY b23 (local, untracked); CHANGELOG "Changed (bytecode-budget)" line 650.

**#32 macOS awk cuts a line at NUL (FAIL-OPEN, burst 10).** The deopt read was the same. Fix: `tr '\000' '?'` between
`tee` and `awk`. See #54. Evidence: HISTORY b10 (local, untracked); PLAN-phase3-g1 A4.

**#33 Wrong premises that reached a ruling.** Q-H1 (burst 37) was written on a false premise: dd / bb / alloc refuse
node options after one read (wording corrected; true for all 48 probes). Burst 32: B1b r2 "one more FAIL line"
understated 2-6 rows (A5 premise wrong for 4 drivers; hard stop; literal
REJECT). Burst 31: plan and dd A3 premise wrong
(MD-36 row added). Rule: premises are checked against the code before they become a ruling. Evidence: HISTORY b37,
b32, b31 (local, untracked).

**#34 --watch hangs all five tools; `--run=x` ran a package.json script (burst 33).** The tools accepted node-only /
non-V8 options unguarded. Fix: MD-50..56 refuse them. Evidence: HISTORY b33 (local, untracked).

**#35 Later fail-opens in test machinery (burst 38-40).** `runOne` marked a run timed out though it had already
exited (false red): timedOut only if `'exit'` is absent after one `setImmediate` (TIMEOUT-ATTRIB, burst 40).
`liveV8Options` had no cap; cap 0 meant an unbounded hang; the ENOENT check broke under a spaced TMPDIR (V8N). The
allocation-diff V2 mutant's designed-row list was wrong (36, 78 vs 36, 71, 77, 78; ADV2). Evidence: CHANGELOG
"TIMEOUT-ATTRIB" 524, "V8N" 537, "ADV2" 554.

**#36 STAGE-NITS / BBA4 / ICN (burst 39): surviving mutants closed.** F_LIVE fake-node call count was not asserted
(now `./calls` is 6); the A4 `--v8-flags` refusal checked only raw/ and report.txt, so three mutants passed (now an
exact sorted recursive OUT listing); `--node` relative-path refusal was unpinned and M-v8fl-bin not caught (relNodeDie
row and mutant). Evidence: CHANGELOG "STAGE-NITS" 486, "BBA4" 510, "ICN" 517.

**#37 NUL-LEAK (burst 39).** A SIGINT / SIGTERM-killed test process leaked its NUL awk shim dir. Fix: `nulTmpDir`
removes the dir on SIGINT / SIGTERM, then re-raises. Evidence: CHANGELOG "NUL-LEAK" line 468.

**#86 G0 shared lib (b58-b59): four mechanisms, each caught by a review round or the first full `npm test`.** (a)
is_tracked T0.1, ruled and cross-checked in b57, still regressed: its `2>&1` put git's stderr into the NUL name
stream, so a tracked file read untracked when a core.fsmonitor hook printed on a successful ls-files (r1 blocker 1;
fix Q-B58-STDERR: `exec 3>&1; x=$(git ... 2>&1 >&3)`). (b) A fragment that starts reading a global must check that
every root assigns it first: die now writes into `$REPORT`, but bytecode-budget and inlining-budget-diff assign REPORT
late, so an inherited REPORT took writes outside `--out` (r2 blocker 1); `REPORT=""` in the prologue. (c) An
assignment ahead of the fail-closed trap is a fail-open window: that line sat above the trap, and `readonly
REPORT=...` through BASH_ENV made bytecode-budget exit 1 with no VERDICT (measured, r3 blocker 2; 57b93d1 exits 2);
the line now sits directly below the trap. `FINAL=""` has the same window on the base (measured in r3b with `readonly
FINAL=1` through BASH_ENV: #89 b). (d) An unconditional `set +o posix` turns expand_aliases off on bash 3.2, which
killed the `node` alias refusal of allocation-diff and ic-diff (five BASH_ENV alias rows red), caught only by the
first full `npm test` on the G0 diff; fix Q-B59-POSIX-COND: `[[ ! -o posix ]] || set +o posix`. Evidence:
`.handoff/RULINGS-b58-g0.md`, `.handoff/evidence/REVIEW-b58-g0-r1.md`, `REVIEW-b58-g0-r2.md`, `REVIEW-b59-g0-r3.md`,
`REVIEW-b59-g0-r3b.md` (local, untracked).

---

**#90 G1 bytecode-budget (b60): six mechanisms and what proves each.** (a) R2 regular file (Q-B57-PIPE): proved by the
A1 rows of test/audit-g1.test.mjs (a fake logging `[ -p /dev/stdout ]`: 0 pipe lines, with and without --out; relative
TMPDIR; TMPDIR a regular file) and the real BB-opus-1 row (each of 3 attempts exit 1 OVER or a torn-record NO-VERDICT,
never WITHIN; the old root is red on that row; its ff6108b twin, local only, pins the old WITHIN). (b) R5 no-flush
(Q-B57-C1): A2 rows (fake argv: baseline and both probes carry the token after every --v8-flags token and before
--print-bytecode; exact mode line), the real `mid` row under `--expose-gc --stress-flush-code`, mutants M-len and
token-before-flags. (c) R3 baseline (Q-B57-BB2): A3 rows (fake `*` printing `get`; five shim rows: exit 3, zero
headers, tr, awk, mktemp failing on the baseline call only; spawn counts 10 for a 3-fn report, 8 for a 1-fn diff, 2 on
a mismatch). (d) Q-B60-TMPFULL append: A6 rows under `ulimit -f` with SIGXFSZ ignored (`append exited N`, 0 `driver
exited`, raw/ bytes equal the fake's output) and a drop-append must-fail control. (e) R22 / R23 / R26 refusals
(Q-B57-MINOR), R24 text (Q-B57-DOC): A4 rows, 0 spawns each. (f) Precedence and anchoring contracts: five MUT rows
(see #91). The repro rows BB-opus-1 .. BB-opus-6 are GREEN on the index-only copies (orchestrator-reported). The
reviewer (r1b, APPROVED) built the five mutants with its own edits: each turns exactly its own pin row red. Evidence:
`.handoff/RULINGS-b60-g1.md`, `.handoff/PLAN-b60-g1.md`, `.handoff/evidence/REVIEW-b60-g1-r1.md`,
`REVIEW-b60-g1-r1b.md`, `NPMTEST-b60-g1-r1b.txt`, `.handoff/evidence/GATE-b60-g1.txt` (local, untracked).

---

**#93 G2 deopt-diff (b61): six mechanisms and what proves each.** Hex labels in #93-#94 are sha256/8 of the named file, not commits: before build = commit ff6108b / sha256/8 050e01e1 (frozen); 8eb49219 = the B1 root; 114324af = the r1 root (src ea07f9d5); 2ce1d32e / 95364e21 = the final roots after r2. (a) R2 regular file (Q-B57-PIPE): run_side writes
the driver's output to one `mktemp "${TMPDIR:-/tmp}/deopt-diff.XXXXXX"` file per run, read through tee | tr | awk with
the `@ n t r a` status line kept; a `mktemp N` token reads "cannot read driver output in run k (mktemp exited N)".
Proved by audit-g2 A1 (a fake logging `[ -p /dev/stdout ]`: 6 file, 0 pipe, 8 spawns, with and without --out; relative
TMPDIR; TMPDIR a regular file) -- A1 is the R2 row run on the before build (r1 review and the B1 proof rows, before build: 6 pipe, TMPDIR-file row exit 0 SAME) --
A2 (retention: 6 mktemp calls per invocation, 54 logged over 9, 0 left; a no-`rm` mutant leaves 54) and A8 (real node,
the b57-rpipe pair, 3 attempts: never exit 0 / SAME; no old-code tooth of its own, its drivers are inlined strings).
MEASURED demonstration, not a gate (macOS, bash 3.2.57, node 26.8.2, host PRELIMINARY, load1 2.45 -> 2.54 before and
2.42 -> 2.79 after (r1 root) and 2.77 -> 2.18 final, not under the quiet lock, 8 rounds each): before build ff6108b / 050e01e1 gave 4 wrong SAME, 4 NO-VERDICT, 0
DIFF; the r1 root 114324af gave DIFF 7, NO-VERDICT 1 ("bailout: torn trace line"), 0 wrong SAME; the final root 2ce1d32e gave DIFF 6, NO-VERDICT 2 ("bailout: torn trace line" and "bailout: after code tier"), 0 wrong SAME (`RPIPE-b61-before.txt`,
`REPRO-b61-after.txt`, `REPRO-b61-final.txt`). (b) T2.6 Q-B60-TMPFULL: 64 KiB appended after the read; precedence awk > tr > tee > append >
driver exit; proved by A7 under `ulimit -f 32` with SIGXFSZ ignored (`append exited N`, 0 `driver exited`, raw/ bytes
equal the fake's output; a driver rc 3 still reads `append exited N` (append before driver exit) and a tr exit 6 keeps `tr exited 6` (tr before append)) and three mutants (drop the append, drop the
`!= *' '*` guard, append before the precedence line). (c) Q-B61-DD-TRAP: one chained EXIT trap removes the temp file on
every exit path (residual: #95 b) and runs the script's fail-closed trap after it; proved by A3 (SIGTERM during the 3rd driver run:
TMPDIR empty, stderr `unexpected error (exit 143)` on bash 3.2 (bash 5 prints `(exit 0)`, see #106; superseded b70, #117: `interrupted (SIGTERM)`), exactly one
VERDICT NO-VERDICT), the a3-noold mutant (drop `$old`),
the no-rm mutant (leaves exactly 1 file) and deopt-diff-stage-boundary row 12; SIGTERM / SIGINT / SIGHUP to the process
group during run 3 MEASURED by reviewer r1 (macOS bash 3.2) on the r1 root 114324af and base 050e01e1 (TMPDIR empty, one VERDICT line; the r1 root reported (exit 143 / 130 / 129), base reported (exit 0)). (d) R7 / Q-B61-DD-GLUE / Q-B61-DD-TORN2: a torn `[bailout (kind: ` line is X "bailout: torn trace
line" for every fn: at line start when it is not a whole bailout line or holds a second head after column 16; glued
after other text (a `[bailout end. ..` prefix included, no line-start exclusion) when the text from the head is not a
whole bailout line or holds a second head; a glued WHOLE bailout keeps its old path. Proved by self-test rows (the plan's labels (a) (f)
(g) (h)) and audit-g2 A4 (+ controls and the guard mutant), A11, A12, A12-glued, A13, each with a mutant that turns its
own row red (drop the T2.2 second-head term: row (g) + A12; drop the glue second-head term: row (g) + A12-glued;
restore the r1 `substr($0, 1, 8) != "[bailout"` conjunct: row (h) + A13). Argued, not run, by reviewer r2: in any
interleaving of two or more writers the earliest head is followed by a second head or by text that fails the full
shape, so at least one line is refused for every fn. (e) R6 kConcurrent: a `[compiling method ` line with `, mode:
ConcurrencyMode::kConcurrent` is X "background compile (...)" for every fn, and any `*stress-concurrent-inlining*`
flag (every spelling, `--no-` included) is refused before any spawn. Proved by audit-g2 A5 (R2 fake exit 2; a compile
line naming `other` still blocks add; R3 kSynchronous plus `[marking .. kConcurrent` stays SAME; the name refusal rows
0 spawns) and the whole-condition mutant (widened to index($0, "ConcurrencyMode::kConcurrent")): R3 turns NO-VERDICT
and the canned self-test rows go red; repro rows cross-opus R1 R2 R3 and DD-fable-2 GREEN on the r1 root 114324af and on the final root 2ce1d32e (`REPRO-b61-final.txt`). (f) R26 `=` in the resolved
node path refused, 0 spawns (A6); R24 / R25 are -h sentences (A9: `closes fd 1`, `nearest package.json above DIR`;
DD-opus-3 GREEN on 114324af and on 2ce1d32e, DD-fable-1 RED by design). Parity: golden vectors from the frozen before build 050e01e1 (B1 stage,
root 8eb49219 / src d5d76e75): self-test and fixtures output (99 / 116 ok), and the SAME, DIFF and NO-VERDICT reports
and raw/ trees, byte-identical; the other four roots unchanged (`.handoff/evidence/GOLDEN-b61-g2/`); on the final root 2ce1d32e gold.sh is byte-identical to GOLDEN-b61-g2/after, which equals before/ (`REPRO-b61-final.txt`). Counts: self-test
99 -> 107 checks, fixtures 116 -> 124 (exact pins), audit-g2 37 rows, the deopt-diff / -boundary / -stage /
-stage-boundary pins re-pinned, final-trap's deopt-diff raw `exit 0` census 18 -> 19. `npm test` (final tree): 2671 tests, 2663 pass, 0 fail, 8 skip (one run on the final tree in a private copy with .git, quiet lock, host PRELIMINARY, load1 1.73 -> 6.14) (`NPMTEST-b61-g2.txt`).
Roots after r2: deopt-diff.sh 2ce1d32e, src 95364e21; build.sh regenerates every root byte-identical (reviewer r2).
Evidence: `.handoff/PLAN-b61-g2.md`, `.handoff/RULINGS-b61-g2.md`, `.handoff/evidence/REVIEW-b61-g2-r1.md`,
`REVIEW-b61-g2-r2.md`, `REPRO-b61-before.txt`, `REPRO-b61-after.txt`, `REPRO-b61-final.txt`, `RPIPE-b61-before.txt`,
`NPMTEST-b61-g2.txt`, `NPMTEST-b61-g2-prereview.txt` (local, untracked).

**#96 G5 inlining-budget-diff (b62): mechanisms and what proves each.** Hex labels in #96-#98 are sha256/8 of the named
file, not commits: before build = commit 7c91d1c / ibd root dc5927cc (frozen in `.handoff/frozen/b62-g5/`); 2e94e012 /
d195e254 / 0d8929b7 = the 5a roots reviewed by r1 / r2 / r3 (0d8929b7 = after the r2 fixture fix); 74c2fcb5 = the final
ibd root (src 520b96e3); lib/modes.sh 6b384de8; lib/v8probe.sh 41a3ec9b; bytecode-budget.sh f1070535 (before e0cfec2a).
(a) R12 (Q-B57-C1): five `takes no value` guards (-h|--help, --self-test, --only-fn, --concurrent, --no-bytecode);
proved by audit-g5 A1 (exit 2, 0 spawns; old root: `--fn g --only-fn=0` exits 0 SAME, `--help=x` prints usage) and a
mutant per guard. (b) R10 (Q-B57-C1): the six-name GIT_* block in lib/modes.sh (ref / file mode only) and a subshell
unset around the self-test's git init / add / refusal spawn; proved by A2 (each of the six names, ref twin, driver-mode
control still prints a verdict, self-test under GIT_DIR exits 0 with the target repo's ls-files count unchanged; old
root: 5 rows exit 0 SAME, self-test FAILs) and the mutants (drop `${GIT_CEILING_DIRECTORIES+x}`, unconditional block,
drop the self-test unset); TASK 0d MEASURED the old self-test under GIT_DIR: 7 FAIL, 47 ok, ls-files 1 -> 3. (c) R11:
two `-ef` lines, proved by A3 (old root: 3a exit 1 DIFF, 3b exit 0 SAME). (d) R16 / R18 / R26 (Q-B57-MINOR): `--out`
backslash incl. the relative-cwd clause, empty `--tiers`, `=` in the node path, proved by A4 (0 spawns, OUT absent,
absolute-OUT control) and A6 retention (20 cycles leave raw dec bud ms stage and a 0-byte report.txt; 20 cycles of each
A4 refusal add 0 entries). (e) Q-B57-TIERS: audit-g5 "A5 Q-B57-TIERS" removes the tiers line from a root copy (one-match
anchor) and asserts exit 0 SAME with zero measured runs; on CI linux it FAILs unless /bin/bash is >= 4.4; local bash 3.2
skips with the reason; the class 1 claim waits for the first CI run (#98 d). (f) R4 sibling (Q-B57-BB3): the
lib/modes.sh driver check is the lib/stage.sh comment-aware awk (STAGE_IMP=./Signal.js, stdin); TASK 0b reproduced the
wrong SAME on real node first (`.handoff/evidence/b62-g5a/VERDICT.txt`); proved by the self-test's `cdrv.mjs` fixture
(`//` line, a 4-line JSDoc block naming the import, a plain string, an absolute-path import; expected `2|1/2|0`) and six
reviewer mutants (r1 m1 m2 m5, alt1, alt2, alt5; each red on the comment row only, r3) plus the MUTANTS row
driver-import-block-ends-at-eol. (g) Q-B62-FLAG: name refusal for `*stress-concurrent-inlining*` (every spelling,
`--no-` included) and the NO-VERDICT on a kConcurrent compile line without `--concurrent`; proved by A7 (old root runs
both flag forms; the same canned trace gives a verdict without the check and with --concurrent; a trace whose only
kConcurrent text is `[marking` stays a verdict, which a whole-line mutant turns red). MEASURED (TASK 0c, real node
26.8.2): compile-line kConcurrent 0 without the flag (3 direct runs); with `--stress-concurrent-inlining` 8-10 in 3
direct runs and 7-9 in 8 tool runs; `--concurrent-recompilation` is harmless (the trailing --no- wins). A wrong verdict
from the flag was ARGUED, not shown (10 of 10 tool runs still refused on the glue check; one direct run had no glued
line). (h) R9 (Q-B62-ADDR): addr() collapses a `0x<hex>` only after line start, a space, `{` or `(` (the only contexts
in all 22 census logs: space 563, `{` 57, reviewer r2); proved by A1 R9 (`h0x1` vs `h0x2` DIFF, `h0x1` self-pair SAME,
the exact line `a_0x1$0x2.0x3h0x4k90x5`, a Maglev pair) and a non-ASCII row (self-test, src:596: `<e-acute>0x1` vs
`<e-acute>0x2`, U+00E9 as UTF-8 bytes, a DIFF, the 0x kept) and the mutants addr-class-rule, addr-always-collapse,
addr-no-space, addr-no-brace. (i) R15 (Q-B57-COMPILE): the `D` event, ukey() = `<JSFunction ` through `(target X)` plus
` OSR` (checked against the first cut rule on the 14 concurrency-off logs of b62-g5b/0b/raw: 76 compile and completion
lines, 39 + 37, 0 key mismatches; the 22 logs hold 154 such lines, and the 8 concurrency-on logs are not part of that
check); proved by A2 (a) .. (d) (HEAD exit 2 "no trace of m0"; a MAGLEV-only compile, an `[aborted optimizing` unit and
another function's completion each exit 2; budget.turbo.tsv byte-identical to HEAD) and the mutants done-any-tier,
accept-`[aborted`, drop the key compare. CENSUS (real node 26.8.2, `.handoff/evidence/b62-g5b/CENSUS.md`): Maglev prints
`[completed compiling ... (target MAGLEV)`, the OSR suffix follows `(target X)` on both lines, an aborted unit carries
the compile's key and prints no completion, and with concurrency off no unit has another `[` line inside it. (j) R2
(Q-B57-PIPE, Q-B60-TMPFULL): the probe is a mktemp regular file plus 64 KiB append, precedence awk > tr > append > node;
proved by A3 (2 file / 0 pipe per --fn, old root 2 pipe; 9 runs log 18 mktemp calls and leave 0 files, a no-rm mutant
leaves 18) and A4 (relative TMPDIR, TMPDIR a regular file, `ulimit -f 32` with SIGXFSZ ignored -> `(append exited N)`,
an awk shim -> `awk exited` with one VERDICT line). (k) Q-B62-TEAR / TEAR2: BYTECODE_AWK strict record shape (header
whole, length exactly `Bytecode length: <digits>`, no header without a length, no length without a header), proved
against bb's 23 real fixture pairs (must equal COUNT_AWK; an anonymous header `function: (0x...` stays whole), TR1-TR5 /
R4d rows and must-fail mutants; A5 real held pipe accepts `3,50`, a `?` on a side, or a glue-check / kConcurrent
NO-VERDICT with exactly one VERDICT line, never a short list without `?`. MEASURED: before, 28 of 180 file-mode probe
runs damaged, 26 read `3` with no `?`; after, 180 runs 170 `3,50`, 10 `?`, 0 short (`b62-g5b/a5-probe-matrix.out.txt`,
`b2b/`). Parity: golden vectors from the frozen before build (`b62-g5a/goldens-dc5927cc`, `b62-g5b/goldens-0d8929b7`;
deltas explained by the new refusals / D rows); reviewers rebuilt all five roots byte-identical with build.sh. Audit
repros (Q-B62-REPRO, unmodified copies): REPRO-b62-before.txt had 22 RED rows (fable 1-3, opus 1-3 5-7, cross 1a 1b 2 x5
3a 3b 5 x4); REPRO-b62-after5a.txt left fable-1, opus-1, opus-6, cross 1a 1b RED (the 5b rows); REPRO-b62-final.txt: all
GREEN on 74c2fcb5. Counts: self-test 54 -> 85, audit-g5 43 `test(` calls. Evidence: `.handoff/PLAN-b62-g5a.md`,
`PLAN-b62-g5b.md`, `RULINGS-b62-g5.md`, `evidence/REVIEW-b62-g5a-r1.md` .. `-r3.md`, `REVIEW-b62-g5b-r1.md`, `-r2.md`,
`REPRO-b62-before.txt`, `REPRO-b62-after5a.txt`, `REPRO-b62-final.txt`, `NPMTEST-b62-g5a-prereview.txt`,
`NPMTEST-b62-g5b-prereview.txt` (local, untracked).

**#99 G3 allocation-diff (b63): five mechanisms and what proves each.** Hex labels in #99 .. #101 are sha256/8 of
the named file, not commits: before build = commit 7c91d1c / allocation-diff.sh e0b55101 (frozen in
`.handoff/frozen/b63-g3/`); final root 195242d9 (src cde0ad19, was 056870fc); gcn.cjs heredoc 279a5f87 -> 2089e91f.
(a) Q-RL-PRETEN pin + refusal: TRACE_FLAGS gains `--no-allocation-site-pretenuring` (head line, spawn argv, A14(e));
`*allocation-site-pretenuring*` in `--v8-flags` is refused before any spawn. Proved by self-test row 81 (3 spellings
run: `--`, `_`, `--no-`; the glob covers every spelling, 0 spawns, 0 mktemp, the die line once), the live row L1 of
test/allocation-diff.test.mjs (a pretenurable literal driver, `--zero --runs 3`, 3 invocations: each exit 1 or 2,
never ZERO, run 1 young >= 1) and its teeth twin (the root minus the pin reads exit 0 VERDICT ZERO, and L1 fails on
it), the control L2 (no allocation in the window: ZERO, young 0,0,0), and mutants M-preten-pin (row 33) and
M-preten-arm (row 81). MEASURED on v26.8.2: before the unit young 0,0,0 exit 0 in 3 of 3 (golden-before.txt); after
young 19,19,19 exit 1 (b1-gate.txt). (b) R6: the `*stress-concurrent-inlining*` refusal, proved by row 80 and
M-r6-arm; a reviewer sweep of all 754 V8 bool flags on v26.8.2 (each + the pins + --print-flag-values) found only the
two stress-concurrent-inlining flags flipping a pin (concurrent-recompilation true despite its `--no-` pin) and none
re-enabling pretenuring. (c) R8: ycount / the old count in awk, no grep in the run path; proved by row 83, the live
row A7 (`GREP_OPTIONS=-P`, grep -c exits 2: D-YOUNG still exit 1 NONZERO, old 0) with revert check, mutants M-r8 /
M-r8o (M-r8o is verdict-equivalent: the judge reads O records with awk; row 83 catches it through the counts line,
'old 0' read as 'old '), and audit-g3 A6 / A7 (red on the frozen root; A2 kills mutant MB, #101 d). (d) R20:
`if (!require('worker_threads').isMainThread) return;` in the guard preload; proved by row 15 (A14 byte pin) and
M-worker, the live row A8 (D-WORKER, a Worker allocating in the window, `--zero --runs 2`: exit 2, "the guard did not
count", never `@@LITE-MARK gcn`) with revert check (M-worker reads `@@LITE-MARK gcn before @@LITE-MARK end`, as the
before build did), and the control A9 (D-FORK: exit 2 "@@LITE-MARK gcn given twice" on the root and on M-worker). (e)
R26: `*=*` on the resolved node path refused after the newline check (the G2 template, deopt-diff.sh G2 line pair);
proved by row 82, M-r26 and audit-g3 A5 / A5b (relative `--node` in an `a=b` cwd; the A5b mutant on NODE_RES and the
frozen root go red). Tier: the new live rows are DETERMINISTIC (GC counts, no clock); PLAN-b63-g3 ADDENDUM A2.
Parity: build.sh regenerates the root byte-identical; the other four roots equal HEAD; `--self-test` rows 1-79 equal
selftest-before.txt (only A14's label differs); `exit 0` census 12 -> 12; 83 ok x 5 runs. Counts: self-test 79 -> 83,
audit-g3 13 `test(` calls (18 rows at r2 incl. the controls A2 / A3 / A9, per REVIEW-b63-g3-r1.md), `npm test` lane copy
(PRELIMINARY host, pre-review run, before the r2 test fix; the integrated run belongs to the integration step) 2710
tests, 2702 pass, 0 fail, 8 skip. Evidence: `.handoff/lanes/g3/PLAN-b63-g3.md`, `.handoff/RULINGS-reading-2026-11-10.md`
(Q-RL-PRETEN), `.handoff/RULINGS-b57-audit.md` (R6, R8, R20, R26), `.handoff/lanes/g3/evidence/golden-before.txt`,
`b1-gate.txt`, `b2-gate.txt`, `NPMTEST-b63-g3-prereview.txt`, `REVIEW-b63-g3-r1.md` (local, untracked).

**#102 G4 ic-diff (b64): four mechanisms and what proves each.** Before build = commit 7c91d1c / sha256/8 11279540
(frozen, .handoff/frozen/b64-g4/; src b49e1374); 5142d62a = the B1 root (before B2's -h line, src :64); 09fb5c15 (src
020cecb0) = the r1 root; 50a6fc34 (src f1568ac8) = the final root after r2. (a) R13 `%` in the run dir
(Q-B57-MINOR, Opus form): V8 expands `%p`, `%t` and `%%` in --logfile, so a run dir holding a `%` (`--out DIR` or
TMPDIR) wrote the trace to a different path and the run read `no IC log` (NO-VERDICT, fail closed). run_side now does
`( cd "$2" && rd=${rd//%/%%} && exec ... "--logfile=$rd/run.log" ...)`: the doubling lives in the trace subshell's
copy, so the parent's `$rd` stays raw for the glob, mv and awk, and it costs no fork on the hot path (a bash builtin
substitution). Proved by self-test rows 77 (`--out $d/o%pz%%q`, argv anchor `--logfile=${d//%/%%}/o%%pz%%%%q/raw/`,
run.1.log kept, 6 argvs) and 78 (TMPDIR `t%p`, 0 entries left), whose fake node expands `%%` / `%p` as V8 does, so the
before build fails both; and by audit-g4 A1 (`o%pz%t%%q`, TMPDIR `t%p%t%%`, argv 4 of 4 doubled, with the real node).
Mutants: M-pct and M-pct-parent (77, 78), M-pct-first `rd=${rd/\%/%%}` and M-pct-p `rd=${rd//%p/%%p}` (77 only: measured
by hand on the final root 50a6fc34, red on exactly [77], row 77 `2|VERDICT NO-VERDICT|9|0|0|0` against the head's
`0|VERDICT SAME|9|0|1|6`; the test gates at-least rows). (b) R14 relative TMPDIR: the private log dir is resolved
once after the -d check, `IC_ABS=$(cd -- "$IC_TMP" && pwd) || die ...; IC_TMP=$IC_ABS`, so every `--logfile=` is
absolute; no new leak window (the main shell never cds, the EXIT trap's rm -rf is valid either side). Proved by row 79
(TMPDIR `../tmp` from a cwd: 6 argvs `--logfile=/`, 0 entries left) and audit-g4 A2; mutant M-abs (79). (c) R26 `=` in
the resolved node path: one die line after the NODE_RES resolve, text byte-identical to dd / bb, before any node spawn;
exit 2, 0 spawns, 0 mktemp, on `--node DIR/a=b/node` and on a bare node found via PATH. Proved by row 80 (both routes)
and audit-g4 A3; mutants M-eq (line -> `true`) and M-eq-bin (tests NODE_BIN instead of NODE_RES; the PATH route kills
it) (80). (d) R6 name guard (Q-B57-FLAG): a first case arm `*stress-concurrent-inlining*)` in the --v8-flags
allowlist refuses every spelling (`_` / `-`, `--no-`, `--v8-flags=`), exit 2, 0 spawns. Proved by row 81 (three
spellings; the before build refuses with the allowlist text after 2 spawns) and audit-g4 A4 (the before build ran
`--stress-concurrent-inlining` to rc 0 SAME, 7 spawns at --runs 2, on audit-g4's fake node: a wrong ic verdict under
the flag is argued from R6, measured only for deopt-diff); mutants M-sci (delete the arm) and M-sci-exact (arm -> the
one spelling) (81). Arm order is not pinned: no other arm matches any spelling, an order mutant is EQUIVALENT
(reviewer r1: "scilast" survived, confirmed). -h names the `=` refusal, the flag refusal and the `%%` rule; the
newline-refusal -h line is split into three to name the = refusal (no other existing line changes). Parity: golden
G1-G4 from the frozen root against the B1 root 5142d62a, on real node: byte-identical: report.txt, rc, stdout and the
argv log with and without --out; the self-test keeps rows 1-76 and adds 77-81; -h differs by that split line and the
inserted lines (evidence/golden/PROVENANCE.txt, node 26.8.2, load1 2.27). Self-test 76 -> 81; the before build fails
exactly rows 77-81 (mut-b1-OLD.txt, B1 root 5142d62a; r1 revert-all on the r1 root 09fb5c15); the fake's `%` expansion
causes only rows 77-78 to fail on the before build, not 79-81. test/ic-diff.test.mjs C 76 -> 81 with 9 new mutants; its
assertKilled requires the listed rows to fail (at-least rows); "each red on its own rows only" was measured by hand:
7 mutants by mut-b1 on the B1 root 5142d62a (mut-b1-a.txt, mut-b1-b.txt), M-pct-first and M-pct-p on the final root
50a6fc34. audit-g4 35 tests, each A1-A4 row with an OLD twin on `git show 7c91d1c:ic-diff.sh`; A5 parity runs OLD vs
fix; retention (12 cycles) has a must-fail control (EXIT trap's rm -rf deleted leaves >= 1 entry per cycle). Audit
repro (Q-B64-REPRO, REPORTED): before RED ICD-fable-1, -2, ICD-opus-1, -2, -3; the B1 root 5142d62a all six GREEN
(ICD-fable-3 GREEN throughout).

**#113 G-XS (b67): ibd option rules, self-test floor, named --out die (cross-script audit X1-X5, X7, X8, X15;
Q-B66-XS).** CLOSED, all DETERMINISTIC. X1: a value option given twice is refused (exit 2, 0 spawns) in ibd; L6 CLOSED
by consequence (class 1; old behaviour READ, PLAN-b67-gxs L6; the old twin gates only > 0 spawns): `--fn a --fn b
--only-fn` judged only b (a never judged), so a change in a alone could end exit 0 SAME; without --only-fn a dropped fn
lost its guard (NO-VERDICT -> SAME), and `--tiers turbo --tiers maglev` dropped a tier the same way. X2: did-you-mean
hint (single-dash `-*)` stays post-1.0). X3: `--self-test` acts after the loop and refuses any other argument. X5: a
blank --v8-flags refused at 0 spawns. X4: bb and ibd self-tests pass only with oks > 0 (a self-test whose every check is
skipped fails; last line `self-test: N check(s) ok`); counts unchanged (bb 68, bb --fixtures 92, ibd 89, ic 81). X7: ibd
named --out dies by name (#76). X8: bb prerelease text (#106 (b)). X15: bb / ic option banners true. Gate:
test/audit-xs.test.mjs, rows with old-root twins (dc4a10c). Mutants proven by the round-2 reviewer, each killed: m1 drop
the POS clause of the --self-test refusal, m2 drop the 001 clause, m3 a spawn before the loop. Review: r1 REJECTED (2
LITERAL), r2 APPROVED, r3 a 5-line test-only round (ibd-u2 F8 / F14, the parity pin, 2 audit-xs nits). Evidence:
`.handoff/PLAN-b67-gxs.md`, `.handoff/overlay/b67-gxs/` (local, untracked).

---

**#116 G-X6 (b67 / b69): newline and CR refusal for every printed path (cross-script audit X6 / L2; Q-B66-X6,
Q-B68-IBDCR, Q-B68-STAGECWD, Q-B69-R2TEST).** (a) Defect class: the report prints the cwd, --node, the drivers and the
resolved --out, and an LF or CR in any of them forges a column-1 line (`VERDICT SAME`). The old roots failed the cwd /
--out rows on all five tools (bb's LF cwd by die text only), forged through a driver reached via a symlinked `..` on all
five (T7) and in file mode on bb and dd (T8) (census on the 43c4ac5 roots, .handoff/evidence/b68-x6/CENSUS.md; the
dc4a10c old twins fail the same rows); fixed by nl_refuse / nl_dir (lib/common.sh, cold path, before any spawn or write)
plus post-mkdir backstops (#91 (c) covered the given arguments and `$PWD` for LF only; superseded here). (b) r1 DESIGN
catch (B3, ruled Q-B68-STAGECWD): in ref mode bb and dd ran stage_check, which prints `$REPO` (the cwd's toplevel),
BEFORE the cwd check; a refusal placed after a call that prints the same path is no refusal (for an LF a bb regression
vs 43c4ac5, whose old cwd check refused first; a CR already forged bb there, and dd forged with either). Rule (law 3):
put the refusal before the first call that prints the value, not only before the first spawn. The same r1 found B1 (ibd
checked each driver's dirname only, so a CR in a driver BASENAME reached the backstop after 2 spawns and a mkdir) and B2
(ROW 5 skipped as "not testable portably", false). (c) r2 gate-teeth catch (REJECTED, test-only, Q-B69-R2TEST): the fix
covered the driver basename, the rows covered only the directory, so removing the B1 fix survived all 24 ibd rows. Rule
(law 6): a row must put the bad byte where the FIX looks, and a mutant that removes the fix must go red; ROW 11 (a CR in
an ibd driver basename, CR only because an LF dies earlier with another message) was added with an old twin. Law 6
again: the rows derive from the plan ASSERTIONS and the rulings, never from what a root printed, and each has an
old-root twin. (d) Sibling anchor fallout (applies #114): the new early-cwd line made the
test/bytecode-budget-order.test.mjs STCHK mutant anchor match 0 times; it is re-anchored to the `if` line alone, and the
ibd parity pin in test/deopt-diff-boundary.test.mjs moves cf9d27de -> f13f33c2. A test that swaps a WHOLE old lib file
into a fresh build breaks when a unit adds a lib function the roots call (test/shlib.test.mjs I6f: bd0192f lib/common.sh
has no nl_refuse, `command not found`, exit 2, "unexpected error (exit 127)"); the targeted list missed it because that
file does not import the changed root, and only the full suite caught it (#114). Reviews: r1 REJECTED (3 blockers), r2
REJECTED (1 test-only LITERAL), r3 APPROVED. Golden: --help and --self-test (bb / dd `--self-test --fixtures` too)
byte-identical to 43c4ac5, 12 / 12 cases (36 / 36 files). Gate: test/audit-x6.test.mjs, 121 tests, 0 todo,
DETERMINISTIC. Evidence: `.handoff/PLAN-b67-gx6.md`, `.handoff/RULINGS-b68.md`, `.handoff/RULINGS-b69.md`,
`.handoff/evidence/b69-gx6/`, `.handoff/evidence/b68-x6/` (local, untracked).

---

**#117 G-SIG-1 (b70): a signal while a tool waits for its driver (cross-script audit L1 / L5; Q-B66-SIG, Q-B67-STDIN;
supersedes #106 (a)).** (a) Defect class and mechanism: the EXIT trap decided "a die already printed" with `rc -eq 2`,
so any abort that exits 2 without a die was silent (L1), and a signal during the run died by the signal inside `$( )` or
ran the trap with `$?` 0 / 143 (bash-dependent text, #106). Now `die` sets DIED first and the trap tests DIED
(lib/prologue.sh); the driver run is a main-shell background job (`( cd DIR && exec env .. NODE .. ) >FILE 2>&1 <&0 &`
then `drv_wait`, DRV_RC its exit); `_sig` (L5, armed by sig_arm for INT / TERM / HUP) ignores further signals, KILLs the
recorded pid, reaps it and goes through die: `<tool>: interrupted (SIG<X>)`, one VERDICT NO-VERDICT, exit 2, same text
on every bash, bash 5 UNPROVEN until the next ubuntu CI run of audit-sig. A die inside `$( )` exits only that subshell,
so the 6 census sites (lib/common.sh refuse_live; bb RB / RA / RL probe lines; ibd b= / a= probe lines) each carry `|| {
DIED=1; exit 2; }`. Measured (coder, bash 3.2): dd / ic / bb (base_list) / ibd (run_trace) exit 1-8 ms after SIGTERM /
SIGINT / SIGHUP, driver pid dead, 1 VERDICT line; ad, bb's probe runs and ibd's bytecode probes wait for the in-flight
driver (inside `$( )`, G-SIG-2; closed b71, #119). Q-B67-STDIN: `<&0` keeps the caller's stdin at every run site except bb's base_list,
which stays `</dev/null` (its stdin today). (b) r1 doc-truth catch (REJECTED, 1 LITERAL): the -h claim "after the
verdict line a signal changes nothing" was false: `say "VERDICT .."` runs one command before FINAL=1, so a signal there
gives a second VERDICT NO-VERDICT, rc 2. Rule (law 6 spirit): a contract sentence about "after X" must name the exact
flag or step (FINAL=1) and be derived from the code order, never from the intent. r2 APPROVED. (c) Sibling fallout (#114
again): the first full npm test (private copy with .git, frozen fillers, quiet lock) was 3212 tests, 3195 pass, 3 fail,
14 skip: audit-g1 MUT A6 (its anchor `>>"$base"` moved with the base_list rewrite), bytecode-budget-stage-boundary row 9
(the bb --self-test temp dir is left behind on SIGINT; re-pinned to that), and spawn-cap S5 (the raw-cap census flagged
the NEW audit-sig file). Rules: a NEW test file must pass the spawn-cap S5 raw-cap census (helpers use capSync / armCap
only, no raw timeout key), and a lib change runs the FULL suite before review, not the targeted list. Final tree (run
2): 3213 tests, 3199 pass, 0 fail, 14 skip, rc 0, 1470 s. The 2 skips above b69's 12 were the audit-g1 `A1 real
BB-opus-1` pair, whose plain-node truth precondition (no tool involved) read "3," once (run 2: load1 2.36 ->
3.43, load15 10.50 -> 15.39; the NULLCTL run skipped them again at load1 ~1.5, so the cause is
unmeasured); re-run on the same tree: truth 5 / 5 `3,50`, the 2 rows 2 / 2 pass. (d) Equivalent-mutant
catch: with DIED, the `exit 2 -> exit 0` mutant on the -h line (`usage; DIED=1; exit 2`) is equivalent (rc 0 runs the
EXIT trap path: a silent 2), so it was replaced by the h-nodied mutant (drop `DIED=1`) in allocation-diff.test /
ic-diff.test (audit-sig ROW H is the separate -h drop-DIED row: `unexpected error` printed). Gate:
test/audit-sig.test.mjs, 90 tests, DETERMINISTIC, old twins `git show 465881b:<root>` (CI_STRICT). Golden vs 465881b:
--self-test outputs and counts unchanged on all 5 (ad 83, bb 68, dd 107, ic 81, ibd 89; --fixtures bb 92, dd 124) except
one ic self-test label; fake-node SAME / DIFF / NO-VERDICT runs byte-identical; -h changed only by the new signal
paragraphs (bb, dd, ic, ibd), -h stderr and rc byte-identical. Reviews: code r1 REJECTED (b), r2 APPROVED. (e) Residuals
named by review (NITs, not fixed): a signal during die or the EXIT trap gives two NO-VERDICT lines and can skip the
chained temp rm (microsecond window, rc 2); the census guard maps any non-zero status of that `$( )` to a silent 2 (only
0 / 2 reachable today); `_sig`'s bare `wait` has no deterministic tooth on bb / dd / ic; on bash >= 5.1 `wait` may also
wait for a `< <( )` producer (UNVERIFIED, no bash 5 here); a signal between `&` and `SIG_PID=$!` waits the run out
(accepted by the spec); the bb --self-test temp dir is still left behind on SIGINT. b72 (#120) closed two of these: `_sig`'s bare `wait` is gone (audit-sig T / PSUB / W give it teeth) and the bash >= 5.1 `< <( )` wait was REAL on bash 5.3.9 (CI run 43049200147) and is fixed; the rest stay open. (f) Evidence:
`.handoff/PLAN-b67-gsig.md`, `.handoff/evidence/b70-gsig/`, `.handoff/evidence/b70-npm/` (local, untracked).

---

**#118 NULLCTL (b70): a gate with no teeth on the tool's own null control (maintainer report; Q-B70-NULLCTL-WHEN,
Q-B70-NULLCTL-SCOPE; section B, next to #116 (c), the gate-teeth lesson).** (a) Defect: turning off a tool's
null-control comparison (the check that run k of the same build equals run 1) was caught by nothing for
inlining-budget-diff: at 465881b lib/nullctl.sh `if [[ -z "$v" ]] && ! cmp -s` -> `if false && ! cmp -s` gave
--self-test 89 / 89, rc 0, and no test file named ibd's null control. A tool without that check can call SAME or DIFF
on a noisy driver (fail-open). (b) Census method (TASK 0, read-only, untimed, bash 3.2, node v26.8.2): per mutant a full
private copy of the tree, one count-checked single-match replacement of the comparison, the self-test (and --fixtures
for bb / dd) run on each. Result, full disable: ad, bb, dd and ic CAUGHT (ad 2 rows, bb 4, dd 6, ic 3), ibd SURVIVED
(89 / 89). Partial disables: run-2-only SURVIVED on bb, ic and ibd and was caught on ad and dd; one side off SURVIVED
on ibd (before-side and after-side each). Sites: ad, dd, ic one `nk != first` loop each; bb one `line != first` loop;
ibd the shared macro in lib/nullctl.sh. (c) r1 catch (REJECTED, 3 LITERAL, gate teeth): the first census and fix
covered the full disable and run-2-only but not every partial disable; r1 found survivors ibd last-run-only, ibd
maglev-tier-off, ibd --only-fn-off, bb last-run-only and ic before-side-off. Rule (law 6): "turned off" includes every
partial disable, meaning one side, one tier, one mode, a subset of the runs (first, last, all but one); a census must
try each, and an equivalent mutant is NAMED, not counted ("compare run k to run k-1" gives the same verdict for every
input, so it is no gap). Now: self-tests ad 83, bb 69 (--fixtures 93), dd 107 (124), ic 83, ibd 92; node:test MUTANTS
ibd nullctl-off, -before-side-off, -after-side-off, -run2-only, -last-only, -maglev-off, -only-fn-off; bb
null-control-run2-only, -last-only; ic M-nc-k3 (row 82) and M-nc-bef (row 83); each red on exactly its rows and every
new row red on the pre-NULLCTL roots. r2 APPROVED. Count pins moved in audit-g5, audit-xs, bytecode-budget-stage and
bytecode-budget-stage-boundary (bb 59 -> 60 without git; #114 again). The ibd rows use a POSIX-sh fake node (law 7).
Tier DETERMINISTIC. (d) Evidence: `.handoff/RULINGS-b70.md`, `.handoff/PLAN-b70-nullctl.md`,
`.handoff/evidence/b70-nullctl/CENSUS.md` (local, untracked).

---

**#119 G-SIG-2 (b71): the last driver runs inside `$( )` (Q-B66-SIG, Q-B70-ADPIPE, Q-B71-TMPLEAK, Q-B71-TRAPS; closes
#92 (e), #117's residual; commit aed6684).** (a) Defect class and mechanism: allocation-diff's run_side,
bytecode-budget's per-fn probe runs and inlining-budget-diff's bytecode probes still ran the driver inside `$( )`, so a
SIGTERM / SIGINT / SIGHUP waited for the in-flight run (085c54d: ~30 s, coder probe) and a killed probe could leave one
`bytecode-budget.XXXXXX` / `inlining-budget-diff.XXXXXX`. All three are now main-shell jobs `( cd .. && exec env ..
) >FILE 2>&1 <&0 & drv_wait`; the `tee | tr | awk` parse reads FILE in a `$( )` that runs no driver. bb / ibd hand back
PROBE_OUT (byte-equal to the old `$( )` value); bb reuses BB_TMP and its chained EXIT trap, ibd gains IBD_TMP and a
chained EXIT trap. The die-in-`$( )` census guards go 6 -> 1 (lib/common.sh refuse_live). Q-B70-ADPIPE: ad's driver
stdout is now the regular file `$T/run.out` (bb / dd / ibd / ad all write driver output to a regular file), with dd's
64 KiB append check: a full TMPDIR is NO-VERDICT `(append exited N)`, order awk > tr > tee > append > driver; the
pipe-era console.log drop no longer applies to ad (-h keeps the old measurement, labelled pipe-era). -h of bb, ibd and
ad say a signal now SIGKILLs the run and the temp goes with the EXIT trap. Residuals (-h): a signal inside
`$(mktemp)`, a SIGKILL of the tool. Coder probes (bash 3.2, PRELIMINARY host, REPORTED): ad / bb / ibd exit 2 8-13 ms
after the signal in the run / probe phase. Golden vs 085c54d: 106 / 112 files byte-identical, only ad / bb / ibd -h and
--help stdout differ; self-tests unchanged (ad 83, bb 69 (--fixtures 93), dd 107 (124), ic 83, ibd 92); spawn and
mktemp counts unchanged. Roots: allocation-diff.sh 129a90bb -> 29d6e484, bytecode-budget.sh eff64188 -> 0b9c9157,
deopt-diff.sh 03f90d3d -> fc04657d, ic-diff.sh a7334599 -> f4a6f429, inlining-budget-diff.sh 5875cc34 -> 06927a13 (dd /
ic by the prologue comment only); lib/prologue.sh 6a5ea148 -> 29b5811f. (b) Review r1 REJECTED (2 LITERAL), r2
APPROVED: (1) bb's / ibd's chained EXIT trap ran `rm -f` before `set +e`, so a failing rm under set -e exited the trap
rc 1 (a DIFF code, fail-open) instead of 2; both traps now turn set -e off FIRST (audit-sig RMFAIL rows, red on the
pre-fix roots). The same rm-before-`set +e` shape in 6 PRE-EXISTING traps (allocation-diff :348 / :920, deopt-diff :577
/ :1408, ic-diff :332 / :881) was ruled its own unit, not this round (Q-B71-TRAPS).
(2) The TMPLEAK row bypassed the
runner it guards (see (c)). (c) TMPLEAK lesson (law 10 applied to tests; Q-B71-TMPLEAK): test/inlining-budget-diff.test.mjs
ran each mutant's `--self-test` with the caller's TMPDIR (cleanEnv() never sets it), so the `probe-no-rm` mutant left 7
`inlining-budget-diff.XXXXXX` files in the shared TMPDIR per npm test: 245 found (35 runs since b62, 7 per run, sizes
32768 / 65536 / 65583 / 67120 / 67125), removed with the maintainer's OK (Q-B71-TMPDEL). The tools themselves did not
leak (TERM / HUP / KILL mid-probe on 085c54d left 0 files). Rule: a mutant runner whose mutant drops a temp `rm` gives
the child a PRIVATE TMPDIR, or the suite leaks into the shared one; the leak was found by a residue census of the
shared TMPDIR, not by any gate. Now every mutant run there goes through mutSelfTest with a private TMPDIR, and a row
fails if the leak lands outside the mutant's own dir. (d) Gate: test/audit-sig.test.mjs, 90 -> 119 tests, DETERMINISTIC,
second old twin `git show 085c54d:<root>` (CI_STRICT): A1 kill rows (ad run, bb probe diff + file mode, ibd probe, x 3
signals, exit <= 10 s, twin overrun row), A2 retention with bb / ibd trap-rm mutant teeth, STDIN per-site ` <&0 &`
mutants (ad, bb / ibd probe sites), A4 ad append fail-closed under `ulimit -f 32` with a no-append mutant, RMFAIL.
Sibling rows moved (#114): allocation-diff E1 / E4 / E5 / R1, audit-g1 redir-in-cd / noapp-probe, bytecode-budget-awk
TEE / TR_PLAIN, bytecode-budget-diff-boundary A1-gate-raw-name / M-two-loops, ext-audit-inl probe tr / MUT_PROBE,
inlining-budget-diff probe mutants and the -h pin, deopt-diff-boundary A4 ibd parity pin 5875cc34 -> 06927a13. npm test
(private copy with .git + frozen fillers-final, /bin/bash 3.2, quiet lock, host PRELIMINARY load1 1.93): 3256 tests,
3244 pass, 0 fail, 12 skip, rc 0, 1754 s. Evidence: `.handoff/PLAN-b70-gsig2.md`, `.handoff/RULINGS-b71.md`,
`.handoff/evidence/b71-tmpdir/FINDINGS.md`, `.handoff/evidence/b71-gsig2/`, `.handoff/evidence/b71-npm/` (local,
untracked). CLOSED (b96, 727e315): the 6 traps now turn set -e off before the rm (and ibd gets the OUT_NAMES type
check, b95-F1); gate rows audit-sig TR / RMFAIL2, red on the old roots.

---

**#121 final review fixes (b73 / b74): F-A, F-B, F-C, F-D, F-E (audit 2026-11-11-final; rulings Q-B73-FACOMMIT,
Q-X-IBD-SCOPE, Q-XF-CR, Q-B74-FCSEAM, Q-B74-FESCOPE).** (a) F-A (ffff1f7; findings ic-fable-1, IBD-opus-b-1; both class 1). ic-fable-1: an inherited
`BASHOPTS=nocasematch` (bash >= 4.1) made `[[ == ]]` ignore letter case, so ic-diff read two IC multisets that differ
only in a key's case (`value` vs `Value`) as SAME, exit 0. lib/prologue.sh now runs `shopt -u nocasematch` right after
`set -euo pipefail`, before any string compare, in all five roots; bash 3.2 was never affected (it ignores BASHOPTS).
IBD-opus-b-1: ibd ref mode kept `git rev-parse --short` and handed it back to git; a tag or branch named like that
abbreviation wins over an abbreviated object name, so the wrong commit was staged and the run read a wrong SAME.
lib/modes.sh resolves the full sha and stages from it; the head now prints `<ref> @ <sha 12>` (was <sha 7>), the form
bb and dd already print. Gate: ic-diff.test NOCASE (bash >= 4.1; counted SKIP without one, FAIL under CI_STRICT on
linux; the ef9cf7f twin reads SAME) and ibd-u2.test FULLSHA (tags named like every prefix 4..40 of the before sha;
12-hex heads; the `--short` and re-abbreviate-before-show mutants red). Review claude-opus-5-5 APPROVED r1; mutants
nocaseglob, shopt after the compare, `shopt -s`, `${sha:0:7}` in show, head `${sha:0:7}` and full, `--short=12` all
caught. npm test (private copy, /bin/bash 3.2, host PRELIMINARY, load1 2.69): 3300 tests, 3286 pass, 2 fail, 12 skip,
1648 s; the 2 fails were the A4 parity pin and its teeth row (root moved on purpose); re-pin 5b9f3c26 -> 76c31db5, then
test/deopt-diff-boundary.test.mjs 110 / 110 (host QUIET, load1 2.02). Q-B73-FACOMMIT: F-A landed alone (its approved ibd
root staged from the overlay copy) because F-B had already rebuilt the same live root. CI proof of b72 (run 43049200147,
ef9cf7f): 8 / 8 legs green (see #120). (b) F-B (c1618a5; finding ibd-fable-1, class 1; Q-X-IBD-SCOPE (a)). The default
scope was the whole trace, so node's own functions entered it or not with the driver's path length, which differs
between the two sides (`stage/before/` vs `stage/after/`): `normalizeString` (node:path) reaches Maglev once node
resolves a path of >= 45 characters, and byte-identical programs read DIFF. Now the default scope is every decision
line of the compile units that involve a named `--fn` (a unit that compiles it, or has a decision line naming it):
SCOPE_AWK gains hit() and a marking pass (`pass=1 FILE pass=2 FILE`). Under `--concurrent` every line is unit `*` (no
attribution), so a DIFF in which no differing line names a `--fn` is NO-VERDICT, exit 2. Cost (stated in -h): a real
change seen only through an unattributed line under `--concurrent` is NO-VERDICT; `--only-fn` or dropping
`--concurrent` gives a verdict. Gate: test/ibd-scope.test.mjs (fake node, canned traces; G1-G4b, G6 / G6c, G7 / G7s, 9
mutant rows, ef9cf7f history rows, G5 real node opt-in `LITEUTILS_IBD_LIVE=1`). Review r1 REJECTED (2 LITERAL,
test-only, GATE TEETH: multi-fn and INLINE / SKIP fail-open mutants survived); fix round G6 / G6c / G7 / G7s + 4 mutant
rows; r2 APPROVED. npm test (host QUIET, load1 1.91): 3331 tests, 3317 pass, 0 fail, 14 skip (b72's 12 + the 2 opt-in
G5 rows), rc 0, 1597 s. A4 pin 76c31db5 -> 706adc81. (c) F-C (035e939; findings dd-fable-1, DD-opus-a-1,
ibd-cross-opus-1; class 3). bb, dd, ic and ibd truncated an input file (a driver, `--driver`, `--before`, `--after`)
that IS `OUT/report.txt` (ad already refused); ibd also wrote `OUT/budget.<tier>.tsv` and `OUT/<all | fn>.<tier>.diff.txt`
in place, through a symlink, a hard link or over an input file: exit 0 SAME with the victim destroyed. Fix: lib/common.sh
`rep_refuse` (pure builtins, `-ef` over `report.txt ${OUT_NAMES-}` x every input value), dies `--out: OUT/<name> is an
input file of this run (<x>): the run would overwrite it`, exit 2 before any spawn or write; ibd fills OUT_NAMES per
tier and refuses a symlink / an extra hard link at each name first. Review r1 REJECTED (3 LITERAL), r2 APPROVED: (1) an
inherited-env read: `env OUT_NAMES='*'` refused a valid run, so bb / dd / ic now assign `OUT_NAMES=""` on their
defaults line; (2) no `--before` / `--after` row, so mutant M12 survived; (3) bb's write ordering was ungated, so mutant
M11 survived. M11, M12, M13 / M14 (the OUT_NAMES reverts) each turn rows red. Gate: test/out-input-refuse.test.mjs, 60
tests (25 live rows, 25 old twins on `git show c1618a5:<root>`, 4 controls, 6 ROW 8 rows). npm test (host PRELIMINARY,
load1 3.65 vs baseline 2.21): 3391 tests, 3376 pass, 1 fail, 14 skip, rc 1, 1590 s; the fail was audit-sig PSUB ic (see
#114: the stop-gate suite caught a sibling anchor). A4 pin 706adc81 -> 6bb459f3. Roots after F-C: allocation-diff
953026e3, bytecode-budget e399e975, deopt-diff 7030e57e, ic-diff 4d5d3214, inlining-budget-diff 6bb459f3; lib/common.sh
9573fe7a -> 3237d5b1. Tier DETERMINISTIC. (d) F-D (768c388, APPROVED r2; findings
IBD-opus-b-2, DD-opus-a-2, lib-cross-fable-1; Q-XF-CR (a) "Refuse in all values"). Before: a CR in a resolvable ref or
a committed `--module` dir reached node and `--out`; a CR in `--repo`, a missing `--driver` / `--before` / `--after`
was echoed to stderr; an ibd ref with a newline or CR reached node and `--out`. Fix: lib/stage.sh's newline-only loop
became one `nl_refuse` over the seven bb / dd values (`--before-ref`, `--after-ref`, `--before`, `--after`, `--module`,
`--driver`, `--repo`); ibd: one `nl_refuse` over `--before-ref`, `--after-ref`, `--driver`, `--repo` in the G-X6
preflight; bb / dd -h say "no newline or CR". Review (claude-opus-5-5) r1 REJECTED, LITERAL, FAIL-OPEN class "a refusal
that echoes the value fires before the value's own CR refusal": the fix spec (fixC) predates F-C's rep_refuse, so in
ibd a `--driver` with a CR that is `-ef OUT/report.txt` was printed by rep_refuse first; the CR line moved above it
(row 4b); r2 APPROVED. Rule: a fix spec written against an older snapshot can be ordered wrong against a fix that landed
after the snapshot; re-derive refusal ORDER on the live tree (fixC vs F-C). The same seam for ibd POS /
`--before` / `--after`, dd POS and ic POS is closed by (e), unit F-E (Q-B74-FCSEAM, Q-B74-FESCOPE, `.handoff/RULINGS-b74.md`). Gate:
test/ref-cr-refuse.test.mjs, 77 tests, old twins on 035e939, mutant rows. (e) F-E (working tree, APPROVED r1, not yet
committed; finding fd-rev-1 from the F-D r1 reviewer; Q-B74-FCSEAM, Q-B74-FESCOPE). In ibd, dd and ic, F-C's
rep_refuse (it prints the input value) ran before the G-X6 newline / CR refusals, so an input with a CR that was `-ef
OUT/report.txt` (or an ibd OUT_NAMES file) put a CR on stderr. The call moved below G-X6 (dd / ic: out of the `--out`
block as `[[ -z "$OUT" ]] || rep_refuse ...`), still before any node / git / mktemp spawn or write (review decided: in
this suite "spawn" = node, git, mktemp; bb already ran sha8 before rep_refuse). The refusal ORDER changed for non-CR
inputs (all still refused). bb already had the right order (pinned by 2 bb-clean pins, live + 768c388). Gate: ref-cr-refuse 96 tests (6 rows +
768c388 twins, 2 bb pins, 3 move-back mutants). Evidence: the three commit messages, `.handoff/RULINGS-b73.md`,
`.handoff/RULINGS-final-review.md`, `.handoff/evidence/b73-npm/`, `.handoff/evidence/b74-npm/` (local, untracked).

**#140 allocation-diff b101 GA-B2: a diagnostic that printed counts judge never checked (fail-open; review catch).**
The first BASEDIAG form of the L2 / audit-g3 A2 line printed counts that judge never checked; a reader would take them
as a measured baseline. Review r1 REJECTED
LITERAL (fail-open: a number on the page that no check backs); fix in 7 steps -> r2 APPROVED. Final form (Q-B100-BASEDIAG
(a)): `D-F64 baseline (<node> <plat>/<arch>): run k a/b/c/d count C`, a/b/c/d = GC lines before the start mark / in the
window / end..gcn / after gcn; C is printed only where judge checked it (the runs before the guard NO-VERDICT's own run,
or every run of a ZERO / NONZERO verdict: count == a+b+c; the guard NO-VERDICT's own run prints its guard count, or
`none`); `?` elsewhere; a missing raw file or mark prints no number. Rule: a diagnostic that prints a number must be
able to say which check backed it; else print `?`. Tier: DETERMINISTIC (canned pins, no spawn). Evidence (local,
untracked): `.handoff/archive/1.1.2/b101/GA-T-review/`, `GA-T-review-r2/`.

**#173 F-V1 inlining-budget-diff maglev tier: SAME while blind (neon-fv1 + neon-fv1-verify, 2026-12-02;
fixed in 1.3.2, fv1-132).** On V8 13.6 (node 24.22.3) and V8 15.6 (node 27.0.0-alpha.0.1.0)
`--trace-maglev-inlining` prints no line for a non-small
(30-99 B) eager Maglev inline under the shared default --no-maglev-non-eager-inlining; V8 14.6 (node 26) prints
`== Inlining` for each. The 1.3.1 guard passed through the completed host compile, so --tiers maglev and the default
both exited 0 SAME on a 2 -> 1 site change (fail-open). Separately, on V8 15.6 an anonymous callee's 30-space name
column collapsed in NORMALIZE_AWK, so the reason's first word passed GUARD_AWK as `--fn` (fn=Small on an A/A pair: SAME
where v26 is NO-VERDICT). Rulings: Q-FV1-HOW (a) (a per-binary probe), Q-FV1-PROBECONC (a), Q-FV1-ANON (a),
Q-FV1-LONGNAME (a). Fix: B1 75320f3 reads the name from its fixed column (an unframed line or a name over 30 cols dies
exit 2); B2 2ec09a1 runs one canned probe (a 52 B host calling an 84 B callee at 2 sites) before the maglev drivers:
no verdict unless its Maglev trace names the callee exactly twice (node 22 notier, node 24 / 27.0.0-alpha blind, node
26 ok; REPORTED, live probe cuts 2026-12-02). Lessons from the VERIFY: (1) a "known limit" for a newer format is not a
fail-closed state -- the tool must refuse, not disclose; (2) a multiplicity driver must keep the host's own size class
fixed (the verify's own pair crossed the 30 B eager line and read DIFF for the wrong reason); (3) a format signal fed by
node's own startup units (normalizeString) detects the binary, not the driver. B1 lesson: review r1 REJECTED 1 LITERAL
(the kind-width clause had no teeth); one fix round, r2 APPROVED. Program lessons: (i) the plan's pin census missed
foreign count pins again (audit-g5 / nonpath-cr-refuse self-test counts) and the mocks per-tool README Expect column;
(ii) run_trace passes a basename, so the probe argv's last word is `ibd-probe.mjs`, not `*/ibd-probe.mjs` (fakes
match both); (iii) probe v1's host was exactly 30 B, the eager edge, so v2 pads it to 52 B (PLAN ADDENDA A3).
Rule: a guard that passes on "the compile finished" proves the tier ran, not that its trace can see the decision --
probe the binary's trace with a known answer before trusting a verdict. Tier: DETERMINISTIC (self-test 113 checks,
test/ibd-fv1.test.mjs); the node results are REPORTED. Evidence (local, untracked): `.handoff/fv1-132/` (PLAN.md,
PLAN-G2.md, STATE.md, REVIEW-*.md, evidence/), `.handoff/research/post-1.0/neon-fv1-verify/VERIFY-neon-fv1.md`,
`.handoff/fv1-patch/RULINGS.md`.

**#174 import-audit: a failing watchdog sleep read CLEAN (FAIL-OPEN; ia-140 C-ROOTSLEEP).** In run_one_audit the
watchdog subshell runs under errexit; a `sleep "$TIMEOUT"` that fails (exit 1, ENOENT 127, a signal 143) exited the
watchdog before it wrote tflag and killed the node pgroup and the two drain cats, so the fd 1/3 drain bound was lost
and a descendant holding fd 1/3 (detached-inherit) let the run read `VERDICT CLEAN` rc 0. Fix: the sleep records its
rc (`|| printf rc > wfail || true`) and the tflag write is `|| true`, so the bound still fires; the run reads
NO-VERDICT with the new named reason `watchdog failed (sleep exit <rc>)` (`?` when the rc file is empty, unreadable
or not a number), FIRST in the canary and run reason chains (before `timed out`, Q-RS-REASON (a)); the -h
NO-VERDICT list gains "watchdog failure". Gate: 6 self-test checks
(RS-selftest-wdog-1 / -127 / -143 / -run / -canary / -plant), self-test 74 -> 80;
test/import-audit-rootsleep.test.mjs (live 6 ok, RS-2-reverted twin 6 FAIL, ledger-scoped retention). Review history:
r1 REJECTED DESIGN (the reason's precedence over `timed out` and the run chain untested: mutants M1 / M2 / M9
survived), r2 closed it (M1 / M2 / M9 / M5 / M6 / M10 red by label; M4 / M7 recorded equivalent / unreachable). Rule:
a watchdog's every step before its kills must be unable to exit it (no errexit exit path before the bound fires); a
precedence ruling needs a check that reaches both reasons at once. Tier: DETERMINISTIC (`--self-test` + the rootsleep
test in npm test). Evidence (local, untracked): `.handoff/ia-140/g3/ledger2/EVIDENCE-T0.md` (SURPRISES 1),
`.handoff/ia-140/rootsleep/` (DELTA-ROOTSLEEP.md + DELTA-ROOTSLEEP-A1.md, REVIEW-RS-R1.md, REVIEW-RS-R2.md,
CODER-R2.md). Root sha d9842768 -> 6f63700b (src 5a11de3d -> e21c611b). Units ia-140-s9 (found), s11 (r1), s12 (r2).

**#177 import-audit: an ESM named import of node:fs / node:url / node:async_hooks left patched by
syncBuiltinESMExports() after the CommonJS property was restored read CLEAN (FAIL-OPEN; ia-140 C-FSVIEW).** The
driver snapshotted only the CommonJS export objects of node:fs / node:url / node:async_hooks. A module that patched an
export, called module.syncBuiltinESMExports(), then restored the CommonJS property left later ESM named imports
patched (until the next syncBuiltinESMExports()) while the audit read `VERDICT CLEAN` rc 0 (reproduced on the frozen
root 6f63700b for all 3 builtins on v24.22.3 / v26.3.1 / v26.8.2 / v27-alpha, REVIEW-B1-R1). Fix: an
own-descriptor snapshot of each ESM namespace beside the CommonJS one, diffed after the window as one merged
`M <builtin>.<key> [kind]` record per key, CommonJS kind first (a key both views change prints once; an ESM-only change
reads [changed]). The @@LITE-MARK window has 0 changed bytes; 28 golden pairs are byte-equal; self-test 80 -> 81
(FSVIEW-selftest-wiring). Known limit, stated: the view covers these 3 builtins only; the -h "Not detected" list keeps
"exports (CommonJS or ESM) of any builtin other than node:fs, node:url, node:async_hooks". Rule: snapshot every view a
later importer reads (the CommonJS object is not the only view of a builtin). Tier: DETERMINISTIC
(test/import-audit-fsview.test.mjs, 18 tests incl. mutants FV-M1..M6, on every npm test; the mocks cases t14d / t14g
run under mocks/run.mjs, not npm test). REPORTED (untimed A/A census, TASK 0b, one run per node, darwin-arm64,
2026-12-04, v24.22.3 / v26.3.1 / v26.8.2 / v27.0.0-alpha.0.1.0): 0 non-identical bindings after require x2 +
syncBuiltinESMExports(); a later createRequire("node:fs") does not re-sync. Evidence (local, untracked):
`.handoff/ia-140/fsview/` (PLAN-FSVIEW.md, CODER-B1.md, REVIEW-B1-R1.md, CODER-B2.md, LANE-B3.md). Root sha 6f63700b ->
2152dacf (src e21c611b -> 86127529). Unit ia-140-s14.

**#185 mawk creates the target before it evaluates the right-hand side in `reported_summary` (caught by CI's mawk lane,
not by `npm test`; csd-131a; FILLER 251(a)).** The defect (FILLER 246, text not in D1-input.md) was in
`reported_summary` and was caught by the CI mawk lane: no shipped-tool test runs under mawk, so `npm test` did not catch
it. Gates added: the W1 static gate and the M-mawk emulation (the create-before-RHS order emulated on a host with no
mawk). Rule: no shipped-tool test runs under mawk, so an awk idiom mawk evaluates differently is covered by the W1
static gate plus the M-mawk emulation. Tier: DETERMINISTIC (W1, M-mawk); the CI catch is REPORTED. Evidence (local,
untracked): `.handoff/archive/NEXT-csd131a-start.md` (FILLER 246), `.handoff/csd-131a/PLAN-unit-a.md` :34, :80.
Note 2026-12-13 (l12-g7), nothing above rewritten: the clause "no shipped-tool test runs under mawk" no longer holds for
two roots. `.github/workflows/ci.yml` (e66cf61) configures two steps on Linux, node != 22: "import-audit rows (mawk
first)" at :143-164 (six import-audit test files and `import-audit.sh --self-test`, mawk first on PATH) and
"bytecode-budget --self-test (mawk first)" at :170-191 (its self-test under mawk must end on the same
`self-test: <n> check(s) ok` line as under the PATH awk, with n >= 119). Also, test/bytecode-budget-realcode.test.mjs
has a mawk twin row (and a gawk one) inside `npm test`: it runs only where mawk is on PATH, skips elsewhere with the
reason, and fails on a Linux leg with CI=true. The steps are configured; this note makes no claim about a CI result.
The old clause still holds for every other root.

**#186 a test shim that stalls can starve a timer-killed child before it logs (Q-S9-C1GATE; FILLER 359, B part).** A
shim that stalls can leave a child, which the run's timer kills, no time to write its log line, so the check reads a
missing line. Rule: order the shims instead of widening the timeout (TASK 0 of the unit). Ruled Q-S9-C1GATE (the option
letter is not in the FILLER). Tier: DETERMINISTIC. Evidence: Q-S9-C1GATE (ruling file not located); evidence path not
found.

**#213 A runner that trusts the exit code alone passes three malformed runs (suite-run draft, 1.5.0 research,
2026-12-06; the ruled 1.5.0 contract Q-SR-EXIT (a) closes it, not yet built).** The 2026-11-05 research draft
`suite-run.sh` (sha256 d631e9af) took the verdict word from the merged stdout+stderr log and the status from the exit
code, separately. On fake tools under bash 3.2 (lane D P0): a tool that exits 0 and prints no VERDICT line, a tool that
prints `VERDICT DIFF` and exits 0, and a tool that prints its VERDICT only on stderr each left the runner at exit 0. It
also called bytecode-budget without `--diff` and inlining-budget-diff without `--fn` (the tool then diffs `$ME` / `m0`).
Rule: a caller checks CONFORMANCE -- exit 0 / 1 / 2 must match exactly one stdout `VERDICT` word; a refusal is exit 2
with no stdout VERDICT and exactly one stderr `VERDICT NO-VERDICT`; anything else is that run's NO-VERDICT, named (the
rule LiteLogLogN's lu-pair.mjs already used). The ruled 1.5.0 contract is Q-SR-EXIT (a). Laws: 2 (a matcher rejects
every failure form), 6 (every new gate fails on the old code: the P0 rows are the must-fail set). Evidence:
.handoff/research/post-1.0/suite-run/evidence/P0.log, P2.log (C1-C11).

**#214 import-audit --self-test: one drain cat hangs past the 60 s bound on macOS CI after the #184 fix (third sighting;
stall cause a host fact, not reproduced locally; fixed in 1.4.3 by one self-test re-run, Q-LR3C-F1 (a)).** Push run
47614117063 (d8907b0 = 1.4.2) went red on 2 macOS legs with the #184 mechanism: macos-latest node 26, step `import-audit
--self-test`: `FAIL A1: replaced prototype method record -> DIRTY (rc 1): got [2:0] want [1:1]`, message `NO-VERDICT --
protector liveness canary failed (fd 1/3 held open by a descendant (drain cat exit 0/137, killed at the 60s bound))`;
macos-latest node 24, npm test, test/import-audit-rootsleep.test.mjs:108 A4' live, `self-test: 1 check(s) FAILED (80
ok)` with the same ` the 60s bound))` tail (the check just before B7-canary-nul in the output order; its head is outside
the 2000-char assertion slice). 1.4.2 named the kill as designed (law 12). Mechanism (CI log, main + lane C read): the
A1 check took 60.21 s (07:53:31.468Z -> 07:54:31.678Z) while the check before took < 0.01 s and the one after 0.33 s;
the fd-1 cat of the same canary exited 0 (it saw EOF when the stub exited), so the fd-3 cat was not waiting on a writer:
one process hung after its FIFO open, on an otherwise fast host. CONFIRMED: the hang is per process, not host load.
UNCONFIRMED candidate: a FIFO-open lost wakeup for a reader asleep in open(2) when the writer opens, writes and closes
within microseconds (the stub's whole run); probe P5 ran the exact drain shape 6000 times on Darwin 27.2 / bash 3.2.57
(load1 4.30 at its end; 2.63 at the 300-run smoke): 0 hangs (lane B P1 / P1b: 0 / 230). Side observation (REPORTED, 5 /
6000): bash 3.2 printed `child setpgid (<pid> to <pid>): Operation not permitted` for the `set -m` producer subshell; no
hang followed. Ruled Q-LR3C-F1 (a) "Self-test retry once" (maintainer, 2026-12-06, lanes-r3 C); declined: a stub that
holds fd 1 / 3 briefly (mechanism unconfirmed), record only, a tool redesign without FIFOs. Fix (1.4.3, 7da3c45):
self_test() runs each --timeout 60 stub check through st_run, which re-runs the check ONCE when its tool message carries
a drain reason ending `, killed at the 60s bound`; a second hit is the check's reading; one note on stderr, stdout
unchanged; the main audit flow never re-runs and still reads NO-VERDICT. Gate: test/import-audit-b7stall.test.mjs rows
R-census (exact recognizer line), R-ctl, R-once, R-twice, R-reset (NF-v26 run 1, C1 --out run 2, nullctl canary fd-1)
and R-revert (6830830 root: the once-stall row FAILs); review mutants M2 / M7 / M8 / M10 each fail a row. Rule: a
self-test check that pins a verdict must not pin a host stall the tool already names; it may re-run once on that exact
named reading, never on any other. Tier: DETERMINISTIC rows; the occurrence count is REPORTED: 3 hits in 8 macOS
leg-runs of d8907b0 (push run 47614117063: node 24 A4' live, node 26 A1; tag run 47614119213: node 26 nullctl, `drain
cat exit 137/0` = the canary fd-1 cat, so either cat can hang), 0 in 8 ubuntu leg-runs; 0 on the previous push run
47591156021 (409e509, 8 / 8). Line numbers at d8907b0 (the tree of the red runs). Evidence (local, untracked):
`.handoff/lanes-r3/C/ci-47614117063-failed.log`, `.handoff/lanes-r3/C/ci-47614119213-failed.log`,
`.handoff/lanes-r3/C/probes/p5-drain-hang.sh`, `.handoff/lanes-r3/C/evidence/p5-big/`,
`.handoff/lanes-r3/C/evidence/p5-big.log`, `.handoff/lanes-r3/C/RULINGS.md`, `.handoff/lanes-r3/C/f1/`.
Note (2026-12-14, ci-160-tests): the same stall at the 15 s bound, in the CLI rows. Push run 49139077600 (e66cf61) went
red on 2 macOS legs with one extra row each in a mutant leg of test/import-audit-cli.test.mjs: node 26.8.2, [T5 M-EF] +
G-2; node 26, [T5 M-ORD] + G-1. The messages read `NO-VERDICT -- fd 1/3 held open by a descendant (drain cat exit 137/0,
killed at the 15s bound) in run 2` (26.8.2) and the same `in run 1` (26), so a module run stalled, not the canary: the
tool's default --timeout 15, where st_run's re-run (60 s self-test checks only) does not reach. Candidate cause for the
extra SQ-2 of [T5 M-ORD] in run 48512601121: same row family; that log kept only the first line of the row's message, so
SQ-2 itself is NOT proven. Ruled Q-CI160-DRAINRERUN (a) "Re-run once" (maintainer, 2026-12-13, ci-160-tests,
AskUserQuestion); declined: leave it red. Fix (test only; import-audit.sh unchanged): runRow() of that file re-runs a
row ONCE when a stdout line is exactly the canary or run-k NO-VERDICT line of a drain cat that exited 137 `, killed at
the 15s bound`; a second hit is the reading; one note on stderr. Rows: [DR once] (one stall passes, its first reading
alone is red), [DR twice] (the second stall is the reading, no third run), [DR-sig] (killed outside the watchdog) and
[DR-16s] (another bound): never re-run; [DR text] (near misses). The rule above holds: only that exact named reading.
[T4] of this file (the prototype's drain line names no killer) and other test files that run the tool at 15 s can read
the same stall and have no re-run (list: `.handoff/ci-160-tests/OTHER-15S-READERS.md`). Tier: DETERMINISTIC rows; the
occurrence count is REPORTED: 2 hits in the 4 macOS legs of that run, 0 in its 4 ubuntu legs. Evidence (local,
untracked): `.handoff/rel-160/ci-49139077600/CI-FINDING.md`, `.handoff/ci-160-tests/RULINGS.md`.

**#217 suite-run: an entry the `*/` glob does not take is silently not run (class 1; fixed in 1.5.0, Q-SR150-HIDDEN (a),
Q-SR150-HIDDEN-ONLY (a)).** A dot-named pair directory (M1) and a dangling pair link (M2) under PKG_DIR/bench/lite were
skipped: exit 0, `VERDICT SAME`, `over 1 pair(s)` beside a DIFF pair (src:1272 `"$LITE"/*/` at 925c893, src 76ff2cde;
fake tools, bash 3.2, macOS; CONFIRMED by two auditors and two cross-checkers; `--only .b` answered `no pair named`).
Fixed in 19189d7: a pass-1 scan after the pair list refuses, exit 2 with 0 spawns, a dangling link under a plain name
("a dangling symlink under PKG_DIR/bench/lite is not a pair") and a dot-named directory that holds a lite.conf ("a
hidden directory with a lite.conf is never run"); every other dot-named entry (a searchable directory without a
lite.conf, `.#name`, a plain file) is ignored (src/suite-run.sh:1666-1690). Q-SR150-HIDDEN-ONLY (a) narrows it: both
refusals apply on a run without --only; under `--only a` an unselected hidden or dangling entry is not looked at, and
`--only .c` stays `no pair named '.c'` (the planners had found -h saying only selected pairs are validated). A hidden
LINK to a directory with a lite.conf is refused too (Q-B1-HIDDENLINK (a), docs only); a hidden link whose target cannot
be stat-ed stays ignored (Q-B3A-HIDDENLINK-UNSTAT (a), maintainer's words "Leave it ignored", 2026-12-09; one control
row). Rule: every entry under bench/lite is run, refused by name, or ignored by a rule the docs state (law 3). Ruled
Q-SR150-HIDDEN (a) (maintainer, 2026-12-08, "All (a) as recommended"); Q-SR150-HIDDEN-ONLY (a) (maintainer, 2026-12-08,
session sr-150-fix, AskUserQuestion). Tier: DETERMINISTIC rows (self-test U01-U09; test/suite-run-audit.test.mjs; U01,
U02, U04, U05 fail on the old root 5589a996). Line numbers at 925c893 for the cause, at 5ad23bd (src 44acb726) for the
fix. Evidence (local, untracked): `audit/2026-12-08-suite-run/` (opus, fable, crosscheck, orchestrator/TRIAGE.md),
`.handoff/sr-150-fix/REVIEW-b1-r1.md`, `.handoff/sr-150-fix/COMMIT_MSG-sr150-b1.txt`; commit 19189d7.

**#218 suite-run: abs_dir joined a symlink before `..` logically and ran a same-named sibling (class 1; fixed in 1.5.0,
Q-SR150-SCOPE (a)).** `l/../pkg` with `l -> real/sub` ran `pkg` beside `l`, not `real/pkg`: `VERDICT SAME`, exit 0
(src:1105-1112 `cd -- "$p" && pwd` at 925c893; the same for `--tools`; M7, CONFIRMED by two cross-checkers). The `[[ -d
]]` test asks the kernel, which follows the link and then takes `..`; bash's cd cancels `<link>/..` as text, so the
directory checked was not the directory named. Fixed in 19189d7: abs_dir refuses unless the directory entered is the
directory given, by `-ef` ("cannot resolve the directory (a symlink before '..'?)", src/suite-run.sh:1459-1469;
lib/stage.sh does the same). Rule: a directory argument is one directory by -ef or it is refused (law 5). Ruled
Q-SR150-SCOPE (a) (maintainer, 2026-12-08, "All (a) as recommended"). Tier: DETERMINISTIC. Line numbers at 925c893 (src
76ff2cde) for the cause, at 5ad23bd (src 44acb726) for the fix. Evidence (local, untracked):
`audit/2026-12-08-suite-run/orchestrator/TRIAGE.md` section 1, M7; `.handoff/sr-150-fix/COMMIT_MSG-sr150-b1.txt`; commit
19189d7.

**#219 suite-run: a hidden directory that cannot be searched read as "no lite.conf" and was ignored (class 1; fixed in
1.5.0, Q-B1-HIDDEN000 (a)).** A reviewer nit of SR-B1: under bench/lite a dot-named directory of mode 000 cannot be
searched, so its lite.conf cannot be seen and the scan above treated it as no pair (same as 5589a996). Fixed in aa213aa:
on a run without --only a dot-named directory (or a dot-named link to one) without the search bit is refused, exit 2, 0
spawns ("a hidden directory that cannot be searched is never run (fix its mode, or move it out of bench/lite)",
src/suite-run.sh:1678-1681); uid 0 searches any directory, so there the lite.conf test decides (the rows print `(not
run: uid 0)`, UNVERIFIED under uid 0: read and simulated only). The refusal text is the option's own "e.g." text, used
unchanged. Rule: a state that cannot be verified is refused, never guessed (law 5, "null is not zero"). Ruled
Q-B1-HIDDEN000 (a) "Refuse it" (maintainer, 2026-12-08, session sr-150-fix-2, AskUserQuestion; declined: "Keep,
document"). Tier: DETERMINISTIC (self-test U10-U14, node rows). Line numbers at 5ad23bd (src 44acb726). Evidence (local,
untracked): `.handoff/RULINGS-audit-fix-150-144.md` section E A3, `.handoff/sr-150-fix/PLAN-B3a-DELTA.md`,
`.handoff/sr-150-fix/COMMIT_MSG-sr150-b3a.txt`; commit aa213aa.

**#220 suite-run: the class 2 / 3 audit rows M3-M5 and M8-M14, one grouped entry (fixed in 1.5.0 across 02f5d92,
aa213aa, 5ad23bd; Q-SR150-CLASS3 (a), Q-SR150-BASELINK (a), Q-SR150-NODEPATH (a)).** All in src/suite-run.sh (lib/
untouched, the other nine roots byte-equal); causes at 925c893 (src 76ff2cde) unless stated, each CONFIRMED by the
cross-checkers in the triage. M3: `--baseline PKG_DIR/bench` with a pair named `lite` wrote into bench/lite; now every
selected pair's baseline directory is checked against bench/lite ("... is PKG_DIR/bench/lite or inside it (give another
--baseline)"). M4: the --baseline test compared path text, so on a case-folding file system `PKG_DIR/bench/LITE/x`
passed and the baselines landed among the pairs; lite_in now also tests the path and every ancestor by `-ef` (the triage
showed a stack's text compare was bypassed by the letter-case spelling). M5: QUIT, USR1, USR2 and ALRM were untrapped,
so each ended the runner at once and left the tool running (up to 600 s after Ctrl-\; bash >= 5 ignored QUIT); they now
go through `_sig` (src/suite-run.sh:142-171: exit 2, `interrupted (SIG<NAME>)`, the tool's group and the watchdog
killed, the work directory removed; the handler ignores all seven signals while it runs). M6: -h called a bad --v8-flags
"the ONE refusal" after a spawn; it is one of several values only a tool can judge (a bad tiers=, an fn the tool does
not take), and -h now says so (5ad23bd; the -h sentences H1-H3 are binding texts, Q-SR150-HTEXT (a), 2026-12-08). M8:
both --only loops now compare whole names; the 0x1f-joined string selected a pair whose own name holds that byte between
two given names. M9: `unset GREP_OPTIONS` first (an inherited -o emptied the head split under BSD grep and moved every
baseline; src/suite-run.sh:113). M10: `set +f +C` and `shopt -u dotglob nullglob failglob` before the prologue
(src:114-115; an inherited noglob found no pair, noclobber refused an existing baseline file, dotglob took a hidden
entry as a pair, failglob broke the hidden scan); accepted side effect (Q-B3A-SHELLOPTS-TOOLS, option 1): through an
exported SHELLOPTS / BASHOPTS a tool no longer inherits those five options either (row B3t; one ruled sentence in README
/ llms.txt). M11: a symlink at BASE/<name> is refused in pass 1 with the words of lib/stage.sh ("is a symlink (refused:
the writes would follow it)"); the run used to write behind it and delete the target's <tool>.out; BASE itself may stay
a link (Q-SR150-BASELINK (a)). M12: for every tool of a pair the six names .txt, .txt.new, .head.txt, .prev.txt, .log
and .err are checked (a link gets the symlink text, anything else not a regular file "exists and is not a regular
file"). M13: three refusals before the first spawn, each after its regular-file test: "lite.conf is not readable",
"before.mjs or after.mjs is not readable", "<tool>.sh under <TOOLS> is not readable" (src/suite-run.sh:1609, 1700, 1742;
the last was a late exit 126). M14: see #216 (2). A BASE/<name> that cannot be entered keeps the existing text
"--baseline: cannot resolve <path>" (Q-SR150-B2-A17VI (a)). Rule: a pass-1 check that guards a write or a delete tests
the kind of the thing (regular file, not a link, not inside bench/lite), by -ef where two spellings can name one
directory, before the first spawn. Ruled Q-SR150-SCOPE / Q-SR150-CLASS3 (a) (maintainer, 2026-12-08, "All (a) as
recommended"); BASH_ENV stays a documented limit (#228). Tier: DETERMINISTIC (self-test 105 -> 138 ok lines;
test/suite-run-audit.test.mjs 32 -> 181 tests, the file new in 19189d7; every row runs on the new root and on 925c893's
root read from history, or is a named control). Line numbers at 5ad23bd (src 44acb726). Evidence (local, untracked):
`audit/2026-12-08-suite-run/orchestrator/TRIAGE.md` sections 1 and 4, `.handoff/sr-150-fix/COMMIT_MSG-sr150-b2.txt`,
`-b3a.txt`, `-b3b.txt`, `.handoff/sr-150-fix/REVIEW-b2-r1.md`, `REVIEW-b3a-r1.md`, `REVIEW-b3b-r1.md`; commits 02f5d92,
aa213aa, 5ad23bd.

**#244 suite-run --self-test J04: a SIGKILLed runner's orphans were reaped one by one, so the watchdog ran on into a
`sleep 3` of its own (fixed in 1.5.0, Q-SR150CI-J04 option 1).** CI 48209155884 (aa213aa) macOS node 22, the step
`suite-run --self-test`: `FAIL J04 ... orphans ended by ledger pid: some, left 1` (want `left 0`); macOS 24 / 26.8.2
failed one unnamed check on the same run. The runner part of J04 held (exit 137, EOF within 2 s, 0 stderr bytes);
only the self-test's own reap of what the killed runner left counted a survivor. Race 1 (CONFIRMED by the SR-CI1 teeth
leg on fd5e719): st_reap SIGKILLed the ledger pids in ledger order, the watchdog's `sleep 8` before the watchdog
subshell W, so W (alive, orphaned) ran on: TERM to the tool group, then a `sleep 3` that no ledger line named and that
outlived st_dead's ~3 s wait. Race 2 (UNVERIFIED, no deterministic gate): `kill -0` answers for a zombie, so a killed
orphan that a loaded host reaps late counted as alive. Fix (src/suite-run.sh st_live / st_reap at c5222eb): pass 1
STOPs every verified ledger pid, pass 2 KILLs them; alive = kill -0 and ps stat not Z, an empty ps answer is live
while kill -0 answers (fail closed, REVIEW-b-r1 DESIGN reject, Q-SR150CI-BREJ option 1); a FAIL names the survivors'
commands. Not reproduced locally before the fix (2 slowed runs green). Rule: a reap of sibling processes stops them
all before it kills any, so no process can act on a sibling's death. Ruled Q-SR150CI-J04 option 1 "Close both races"
and Q-SR150CI-BREJ option 1 (maintainer, 2026-12-09, sr-150-ci). Tier: race 1 DETERMINISTIC (SR-CI1, a PATH ps shim
that holds st_reap's ps calls on W until an event: red on fd5e719, green on c5222eb); race 2 REPORTED (CI only). Open: a
SIGKILL of the self-test between st_reap's two passes leaves STOPped orphans (not gated). Line numbers at c5222eb.
Evidence (local, untracked): `.handoff/sr-150-ci/` (SPEC-j04.md, REVIEW-b-r1.md, REVIEW-b-r2.md, RULED-in-burst.md),
`.handoff/rel-150/ci/aa213aa-48209155884.txt`.

**#251 bytecode-budget: a function name that holds a line break could stand in for V8's own lines (Q-N1214-NAMES (a);
fixed, in releases up to 1.6.0).** V8 prints a name raw as `<SharedFunctionInfo NAME>`: in the constant pool on every
node, and from V8 14.6 on also in the CreateClosure operand. A crafted method name could so add a header with a length
(all five nodes: `38,9` / `38,9,9` for a function of 38 bytes, without `--context`), or instruction lines that keep the
offset chain whole and change ctx, hide NoCell stores or hide a `with` context (node 26 and later; on node 22 / 24 those
ended NO-VERDICT). Found by an outside audit (BB-1, BB-2, BB-5), re-derived and widened (N4) on 2026-12-14. Fix, in
COUNT_AWK and CTX_AWK: a listing runs from its column-1 header to its `Handler Table (size = N)` line, and three shapes
count one more bad: a name not closed on its line, a header inside an open listing, a `Handler Table` line with none
open. "Closed" is two forms on purpose: a pool line ends `>`, an operand ends `>]` or `>], <token>, #<flags>`; no text
satisfies both, so on V8 14.6 and later a name printed in both places is refused even if its first line looks closed
(`a>`). #112 is NOT reopened: the Parameter-count rule it declined judged a bare number line a driver can print next to
a real header; these rules judge the text V8 prints between a header and the end of its listing. They share the cost
#112 was declined for: a length can be refused when a Worker writes to stdout while V8 prints (2026-12-14, node 26.8.2,
one capture per Worker text, 600 functions with one closure each: of the listings 1.6.0 reads, 26 of 199 and 35 of 166
are now refused; #112: 591 of 4008). It fails closed, and the maintainer accepted that cost for these rules on
2026-12-14 (Q-BBU2-TEAR); #112 stays declined. #72 stands: driver output is trusted, and a driver that prints V8 header
text can still forge a result. Declined inside the unit: (a) stop reading the context record at the body's last byte
(the research prototype). It made self-test rows S-2, S-3 and S-4 fail, and S-3 was a real regression: a length shorter
than its body read as good. The record is read to the `Handler Table` line instead; all three rows pass unchanged, and
text a driver prints after the dump is still not read (BB-6). (b) An operand form that names `FBV[..]`: V8 versions
between the censused ones may print another token there, and every function that creates a closure would be refused.
Known limits (in -h): a name V8 prints in the constant pool only (V8 12.4 / 13.6: every name; V8 14.6 and later: one in
code V8 drops as unreachable, found by the engine review) is not excluded when its first line ends in `>` and its lines
keep the order `Handler Table` line, header, length line: it adds a match that does not exist (`39,9` for a function of
39 bytes, all five nodes). It cannot hide or change the real match. A line break in a name, or in the name V8 infers for
a function with none, makes the enclosing function NO-VERDICT. Input that ends inside a listing is not refused. Not in
-h: a string constant, or a function name on one line, that holds the whole operand prefix `[1:0x2 <SharedFunctionInfo
a` is refused although no line break is involved (fails closed; an anchor on the first quote would close the string form
only, not taken here). Rule: a parser of a tool's dump must know where the text it does not control starts and ends, and
a rule that shortens what is read needs the existing "too short" rows green unchanged. Tier: DETERMINISTIC
(`--self-test`, test/bytecode-budget-names.test.mjs). Evidence (local, untracked): `.handoff/bb-u2/`,
`.handoff/neon-1214/verify/`.

**#252 deopt-diff: the one-side drop matched a name and a reason, so it dropped another function's invalidation (false
SAME; unreleased; fixed before L9 shipped, Q-N1214-ONESIDE (a)).** Found by an outside audit (DD-1, DD-2) and re-derived
by an Opus verify session. Three shapes read SAME on root c8729e69 on every Maglev node (v24.22.3, v26.8.2, v26.13.1,
v27 alpha): two classes with a same-named method; one function whose Maglev code died in one event and whose TurboFan
code died in the next; a driver that varies from run to run (the drop hid the difference from the null control).
Matching the sfi address as well, the first fix idea, repairs only the first and third: one function has one address in
both events. Rule now: drop a MAGLEV record only if the same unbroken group of marking lines holds a TURBOFAN(_JS) line
with the same sfi, the same reason and a higher opt id. "Superseded" is a statement about one moment, so the test has to
be made inside that moment; addresses are compared only there, so a GC between events cannot break it. Open by nature:
two closures of one source function in one event (same sfi, the trace has nothing else), said in -h. Lesson: a rule that
removes records is judged by what else it can remove. Review r1 found three fail-open mutants that 139 green rows had
missed, all of them state kept from one group to the next (the group table not cleared, a stale flag on a queued X line,
last instead of highest id). Rule: when a filter gets state, every state variable needs a row where the value left by
the previous group would change the answer. The must-fail proof is live (two same-named methods, two events, the flaky
run: SAME on c8729e69, DIFF / NO-VERDICT now, on four Maglev nodes) plus self-test O5 / O6; the canned awk rows in
test/deopt-diff-names.test.mjs are not, the old drop ran in a second awk program they do not see. Evidence:
`.handoff/neon-1214/verify/PROPOSAL.md` section 2, `.handoff/l9-u1/review/REVIEW-r1.md`, `.handoff/l9-u1/parity/`.

**#253 deopt-diff: V8 prints names raw, so a name can forge a trace line (wrong verdicts in released 1.6.0; fixed,
Q-N1214-NAMES (a)).** "Driver output is trusted" (#72) covers what the driver prints, not what V8 prints about it. Three
print sites matter: the compile lines, the frame dump inside a bailout (a function that never runs, only passed as a
value, forged four deopts), and the script name after `;;; deoptimize at <`. The two literal rules of the proposal (a
whole compile line, no `[` line inside a bailout record) left one wrong DIFF on five nodes: a name that closes the
record early with its own `[bailout end.` line. V8's real end line is then left without a begin, and refusing that
closes it. A fifth line kind, `[disabled optimization for`, was missing from the proposal's list too: V8 prints it for a
function it may never compile. A whole-line pattern needs EVERY ending V8 has: `--always-turbofan` on V8 12.4 / 13.6
ends the marking line as `for optimized recompilation because --always-turbofan`, and the first version refused each
such run (found by one run per allowed boolean flag, not by 313 recorded traces, none of which used it). Rule: a
false-refusal census covers the traces someone recorded; add one run per allowed flag. Not excluded by proof: a balanced
forged pair, and a name that brings the whole end of the only line V8 prints it in (-h). inlining-budget-diff and
shape-diff had the same class open (Q-N1214-SIBLINGS (a); closed by #259 and #258). Also: a computed key (`{ [k]: function
() {} }`) does not put the name into V8's trace, a literal key does; a forge test written with a computed key passes on
every build and proves nothing. Same trap, second form: a forging function that also deopts itself prints a torn head of
its own, which every build refuses. Four live drivers were red on c8729e69 only by reason text until that deopt was
removed. Rule: a must-fail case is checked by the old VERDICT, not by `the old build is red`. Evidence:
`.handoff/l9-u1/probe/run1.txt`, `.handoff/l9-u1/review/`, `.handoff/neon-1214/verify/logs/run5.txt`.

---

**#258 shape-diff: a name could forge or hide a record in BOTH streams it reads (wrong verdicts in releases up to 1.7.0;
fixed, Q-N1214-SIBLINGS (a)).** Same class as #251 / #253. The outside audit had one shape (a property key with a line
break, false DIFF). Reading each print site gave more, each a wrong verdict of 9d411a3 / 7d8db05d on v22.23.5, v24.22.3,
v26.8.2, v26.13.1 and v27.0.0-alpha.0.1.0: false SAME by a key that hides the real change behind a no-op, by a function
named `<fn> /a/b` (the log writes name and path in one field), and by a function name that adds whole log rows; false
DIFF in ONE line, by a function named `<fn>+5 at /a:3 z`, `f) [~<fn>` or `'<fn>`. What was believed and is wrong: "V8
escapes names in its log file" (neon-1214 PROPOSAL, "ic-diff is safe"). It escapes map keys, script names, sources and
regexp patterns; the FUNCTION NAME of a `code-creation,JS,..` row is written raw, line breaks and commas included.
Second trap: stdout prints a two-byte key by its low bytes, so U+010A is a line break there and `\u010a` in the log; a
test for "\n" alone misses it. Fix, the two ideas: (1) V8's own text around a name is a fixed form that occurs once: a
second copy of it in one line is refused (S1), the frame starts right after V8's reason text and not at the rightmost
bracket (S1a; the rule first planned, "two offsets", let `f) [~<fn>` pass), and an ending without its head is refused
(S3, S4). (2) What one stream shows raw the other shows escaped, or cannot be guessed: a key with a line break and a
trace head after it is refused from the log (L1, L1m: the key of a prototype method stands only in map-details), and
each code-source-info row must directly follow its own JS / Eval / Script code-creation row, with only script-source
rows between (L5): a name cannot know the address of the row it stands in. L5 needed one correction before it landed: V8
can write a heap row (`new,MemoryChunk,0x..,262144`) between the two. A scan of 50 of our own logs had 0 exceptions in
29,724 rows; l8-g1 and the main session found 15 genuine ones, repeated here in 841 logs with 568,616 rows. Whole heap
rows are carried over; that is safe, because the last piece of a forged name always ends in V8's own `
<script>:<L>:<C>,0x<sfi>,<marker>`. Rule: "never seen in N runs" of one's own small drivers is no proof for an order
rule; scan every stored log first. False-refusal census: an honest driver with odd names, one boolean V8 flag flipped
per run, five versions, 2,222 non-empty logs and 2,222 stdout texts: no refusal (its two line-break keys joined first;
both builds refuse those). Trap in the probe: V8 lists five flags twice in `--v8-options`, so two runs wrote one file
and tore it; sort -u the flag list. Unproven: a garbage collection in exactly that place could write map-move / sfi-move
rows there; never seen; such a run would read NO-VERDICT. Not excluded (-h): names inside a WebAssembly module (not
tested); a name that completes V8's lines on both sides of its line break and that the log does not show (none found).
Same class elsewhere: ic-diff and code-size-diff parse the same raw code-creation rows (closed by #261). Two old
self-test rows (CWN7, CWN8) feed the row order L5 forbids: NO-VERDICT before and after, their expected text gained the
second reason (Q-SDN-OLDROWS, yes). Tier: DETERMINISTIC (`--self-test` 315-319, test/shape-diff-names.test.mjs); the
live file test/shape-diff-names-live.test.mjs holds the old exit codes. Evidence (local, untracked):
`.handoff/w1223/sd-names/`.

**#259 inlining-budget-diff: a function name could forge a compile record or an inlining decision (wrong verdicts in
releases up to 1.7.0; fixed, Q-N1214-SIBLINGS (a), Q-N1214-NAMES (a)).** Same class as #251 and #253: V8 prints names
raw, line breaks included. Old build, live on 5 nodes (22.23.5, 24.22.3, 26.8.2, 26.13.1, 27.0.0-alpha.0.1.0): a forged
compile record of a function that never compiled passed the guard and read SAME, a forged decision read DIFF, and a torn
record hid a real difference. Fix: one awk pass over the raw trace after the glue check; without `--concurrent` a run is
NO-VERDICT when a line starts as a V8 line that holds a name but does not end as one, ends as one but does not start as
one, holds one name too many, or is a decision outside every compile record. Refusal census: 0 of 4883 stored honest
traces (fixtures, ordinary drivers, 4490 runs with one boolean V8 flag each). Three things the plan did not have. (1)
The new check must read each line exactly as the parser after it does: a copy that cut the line at a glued `[`, or kept
double blanks, let two forged decisions through. (2) Review found two holes, both exemptions that were true in one place
only: `INLINE` / `SKIP` / `TRY` / `PUSH` lines are Maglev's, so a name ending in `TRY ..` passed in the turbo tier; and
`(sfi = 0x` belongs to `[..` lines, so one name could pass both in `[marking` and in `cannot inline`. Rule: an exemption
names its tier and its line kind, and has a row for the place where it must not hold. (3) A must-fail row was red on the
old build for the wrong reason: its forged line was TurboFan's, the run was Maglev, and the old SAME was the right
answer. Rule: next to `the old build does not refuse`, state which wrong answer it gives. Not excluded (-h): a name
whose first line ends as V8 ends every line it prints that name in; it needs a function V8 prints in few forms of line,
for example an oversized callee that is only rejected. Measured on the 5 nodes: still a wrong DIFF. Accepted by the
maintainer (Q-IBDN-LIMIT (a), as in #253). Not checked under `--concurrent`, where V8's own threads cut lines (turbo: 50
of 50 runs). An ordinary name with a line break is refused too. Tier: DETERMINISTIC (`--self-test`,
`test/ibd-names.test.mjs`). Evidence (local, untracked): `.handoff/w1223/ibd-names/` (`reviews/`,
`evidence/verdicts-new.tsv`, `evidence/fix1-hold.log`, `evidence/residual-turbo/`).

**#260 allocation-diff --ablate (L3 G1): node accepts a V8 flag and keeps the old value (CONFIRMED by listing and run;
closed by asking the node, Q-L3-HELD (a)).** A rule that reads `--v8-options` once and accepts a flag because its text
differs from the default is fail-open in four ways, each measured on arm64 macOS. (1) int: an out-of-range value wraps
in silence (`--max-inlined-bytecode-size=4294967756` runs as 460, the default; 5 nodes). (2) uint64 / size_t: every
value from 2^63 is refused on stderr with the text "out of bounds [0-18446744073709551615]", the default stays, exit 0
(5 nodes). (3) 9 to 11 default-on bools per node (`--allocation-site-tracking`, `--enable-allocation-folding`,
`--string-slices`, ..) take `--no-X` with no message and stay on; that they are compiled-in read-only flags is
UNVERIFIED. (4) `--opt` is an alias of `--turbofan`, so a name compare misses `--no-opt` with `--no-turbofan` (4 nodes).
The decision-table oracle read the same listing as the code and agreed with (2) and (3) on 23,125 decisions; the
reviewer found them by asking the node. Fix: a range check per type for (1) and (2), then the list is read again WITH
the flag (and with `--v8-flags` alone when given): the flag's row must show the asked value and must differ, else exit 2
before any measured run. Checked in review on 5 nodes (5807 real spawns, 0 exceptions). Still open, accepted by the
maintainer: a flag that another flag makes void by implication (`--v8-flags --jitless --ablate --no-turbofan`) lists as
changed and reads SAME. Rule: "accepted" needs an oracle that asks the node whether the value is held; an oracle with
the same input as the code proves the code, not the claim. Evidence (local, untracked):
`.handoff/w1223/l3-g1/evidence/A6-range/`, `evidence/A10-alias/`, `evidence/REVIEW-B1a/`, `evidence/REVIEW-B1a-r2/`,
`reviews/`.

**#261 ic-diff and code-size-diff judged a function by the START of V8's log text (wrong verdicts in releases up to
1.7.0 on ordinary code; fixed, Q-NR-SLASH2 (a), Q-NR-ROWS (a)).** Same class as #251 / #253, but no crafted name is
needed: `{ 'get /users': (p) => p.b }` was read as `get`, because a code-creation row holds `<name>
<script>:<line>:<col>` with no mark between name and script. False DIFF, false SAME, a size for a function that does not
exist. Splitting at the LAST separator was ruled first and withdrawn: it still read `get /users` from `new Function` as
`get`, and made a new false SAME for a CommonJS script in a folder whose name ends in a space. Rule now: the script's
url is KNOWN, from the `script-source` row whose id the `code-source-info` row names; a row is a target only if its text
is exactly `<fn> <url>:<line>:<col>`. Trust in that url comes from order: a source row must directly follow its own code
row (same start address), only whole `script-source` and whole heap rows (`new` / `delete`) between. A name can write
rows, but it cannot know the address of the row it stands in. Trap found by the prototype: letting ANY row that starts
with `script-source,` stand between is open; the name `get <own url>:9:1,0x1,~<line break>script-source,7,z` then makes
its own row read as the target (measured: DIFF, exit 1). The row must have 4 fields and a decimal id, which V8's own
tail behind the name always breaks. No source row for a possible target, or none in the log: NO-VERDICT, never "no
forgery". What was believed and is wrong: "with the tools' own flags V8 writes no source rows". --log-ic and --log-code
imply --log-source-code on v22.23.5, v24.22.3, v26.8.2, v26.13.1 and v27.0.0-alpha.0.1.0; the fixture logs had been
excerpted. Rule: before you say what V8 does not write, look at a raw log, not at a fixture. Census: 847 stored logs,
530,676 code rows, 0 source rows out of order (1,361 code rows, Wasm code and its wrappers, have none), 0 duplicate
script ids, 0 texts that do not end in their url. Not covered: a garbage collection exactly between the two rows could
write a move row there (never seen; NO-VERDICT). Two functions with the SAME name are still one target in ic-diff. Tier:
DETERMINISTIC. Evidence (local, untracked): `.handoff/w1224/icsd-names/`.

**#265 inlining-budget-diff: `--fn a` matched part of a printed name (FIX, verdict-affecting).**
2026-12-25, one darwin-arm64 host, exit codes and text only. (a) Mechanism: V8 prints a function name raw, and the
tool ended it at the FIRST byte that looks like an ending (`>`, `@`, ` (sfi`, a TAB, a blank in the V8 15.6 name
column), so `a>b`, `a@b` or `a (sfi` counted for `--fn a`. Measured on fdf4b40c (1.8.0): a never-compiled `a` read
`guard ok` and SAME on v26.8.2 and v26.13.1 with default tiers (6 of 16 cells each) and on v22.23.5, v24.22.3 and
v27.0.0-alpha.0.1.0 with `--tiers turbo` (8 of 16 each); with `a` equal on both sides and only `a>b` or `a@b` changed,
DIFF (v26.8.2). The match is in the code of every release since 1.0.0. (b) Rule: a name ends at the LAST ending V8
prints for it in that line, a unit tag is cut from the END, and a name in a column goes to a side file whose line
count is checked against the decision lines; guard, scope and budget rows share one function. (c) TRAP, found in
review: an extra cut made for ONE line form (`Cannot consider NAME .. for inlining with <FeedbackVector[N]>}`) ran on
every line and let a written name through; a rule for one line form is anchored to that form. (d) TRAP: a side file
that belongs to the wrong side (before / after) passed every row; each reader has a row and a mutant now (ibd-scope
G8, G9, G10). (e) LIMIT, own unit (Q-IBDN-BLANK, maintainer 2026-12-25: fix it separately): Maglev lines have their
blanks folded before the name is read, so ` a` still reads as `a`: SAME with `--tiers maglev`, DIFF with default
tiers, on v26.8.2 and v26.13.1. The other `--fn` tools answered right for these names (one probe, v22.23.5 and
v26.8.2; ic-diff only on v26.8.2). Tier: DETERMINISTIC (`--self-test`, `test/ibd-token.test.mjs`,
`test/ibd-scope.test.mjs`). Evidence (local, untracked): `.handoff/w1225/fixes-1224/{ibd-token,blank-names}/`.

**#269 alloc-per-op: a clean lane read FAIL from a block V8 had reserved, not allocated (FIX, verdict-affecting;
Q-APO-LONE (a), Q-APO-SELFCHECK (a), maintainer 2026-12-26).** CI job 159836963086 (8ae775b, macOS, node v24.24.0):
self-test row `refusal` (truth 0) read peak 0.704144 B/op, above hiFixed 0.524288: FAIL, want NO VERDICT. 1 in 3,453 CI
self-test runs since 2026-11-18. (a) Mechanism, from 24.22.3 and 26.8.2; the data fit this reading: when a concurrent
compile finishes inside a bracket, V8 takes whole free blocks of code, trusted and old space, and used_size counts all
of a block; one more minor GC gives most of it back (median 197 KB to 3.9 KB, 355 KB to 1.3 KB). That the CI event is
the same is inferred: its windows were not printed and the FAIL was not reproduced. (b) Rule: a judged window is high
when it FAILs on its own; exactly one high window, no more than 4 x hiFixed + 0.001 x its reading above --max, is NO
VERDICT; two, or a bigger one, are FAIL. selfCheck judges its empty lane the same way. The band, the bracket and A/B are
unchanged; the 4 is the maintainer's ruling, not a measured constant (largest jump seen: 1,760,240 B in a window 0). (c)
LOST, on purpose: a real burst of 0.5 to 2 MB (1 to 4 MB below --n 1000000) that hits only one window, a lane that
allocates in only one judged window (up to about 42 B/op at --n 100000), and a lane just above --max that failed only by
a jump on top. NO VERDICT, never PASS. (d) TRAP: "one high window alone is no FAIL" sounds harmless, but at --windows 3
it takes the FAIL from the tool's own C1 lane (3,009 of 3,216 recorded rows); the size limit keeps it in all 3,216.
Judge a softer rule at the smallest setting too. (e) TRAP: the November cross-check behind #136 (c) said window 0
absorbs these steps at --n 1000000. False, and #215 had already recorded one in window 1 (+0.293 B/op). (f) The step was
in exactly one judged window in 57 of 57 rows of clean lanes; 4 rows of allocating lanes had a small step in two. (g)
DECLINED: a wider band for everybody, a forced --no-concurrent-recompilation, a softer test only. NOT DONE: a third heap
read after one more minor GC would remove most of the cause, but changes the frozen bracket (own research, 8-leg
capture, new freeze). The pin hand(10.54872) === 'FAIL' of #137 (b) is NO VERDICT now (one lone high window); its place
at the size limit is held by 42.03 and 42.04. Lesson: a harness that is compiled while it measures shows up in its own
signal; used_size is not allocated size. Tier: DETERMINISTIC for the rule (engine, fixb and cli rows); the rates are
REPORTED (one host, plus CI logs). Evidence (local, untracked): `.handoff/w1226/apo-false-fail/`,
`.handoff/w1227/apo-lone/`.

**#270 inlining-budget-diff: a name that starts or ends with a blank is its own name (FIX, verdict-affecting;
Q-IBDN-BLANK (a), maintainer 2026-12-25: fix it separately).** 2026-12-27, one darwin-arm64 host plus one Linux VM, exit
codes and text only. Closes limit (e) of #265. (a) Mechanism: the awk that normalizes a trace folded the blanks of every
Maglev line before the name was read, and trimmed V8 15.6's name column at both ends. So ` a`, a TAB before `a` and, on
15.6, blanks, TABs or a CR at either end counted for `--fn a`. Measured on dcf14ce3 (and on 1.8.0's fdf4b40c for ` a`),
v26.8.2: `a` never compiled, SAME with `--tiers maglev` (right: NO-VERDICT); `a` unchanged, DIFF with both tier sets
(right: SAME). On v27.0.0-alpha.0.1.0 with --maglev-non-eager-inlining all 8 forms were wrong in both cases. (b) Rule:
only the text around a name is folded; the bytes of the name are kept, a TAB as a space. In the 15.6 column only the
blanks at the end are padding. (c) `a ` against `a` in that column cannot be told apart. The run is refused (exit 2)
when the column prints a --fn name and a marking, compiling, completed or disabled-optimization line of the same run
holds that name whole with blanks at its end. Chosen over a stated limit because it costs ordinary names nothing: over
5,247 recorded traces, each asked for every name in its own column, it never fires. (The census of #259 cannot show
that: it runs only the whole-name check, which did not change.) (d) LIMITS, in `-h`: `a ` when no such line exists; `b`
and `b ` when --fn asks for neither; a name of blanks only against an anonymous one; a name over 30 bytes whose 31st
byte is a blank, which reads as its first 30 bytes without the blanks at their end (Q-IBD-30GO (a), maintainer
2026-12-27: fix it in its own unit; done in #282). (e) TRAP: the first `-h` text said "a name of 30 bytes" for that last limit. It was
measured with one 30-byte name only; `a`, 30 blanks, `x` reads as `a` too. A limit found with one example is a class:
vary the length before writing it down. (f) TRAP: a condition can be held by live rows alone. "All the rest is blank"
survived the whole offline self-test as "exactly one blank"; the live rows that caught it skip on a host without node
27. Judge a mutant on the rows every host runs. (g) Looked at in passing: bytecode-budget `--context` is right for these
names (48 of 48 cells, v22.23.5 and v26.8.2). Tier: DETERMINISTIC (`--self-test`, `test/ibd-blank.test.mjs`, 25 mutants
in `test/inlining-budget-diff.test.mjs`). Evidence (local, untracked): `.handoff/w1227/ibd-blank/`.

**#271 ic-diff: one code-move from an unknown start refused every function (FIX, verdict-affecting; Q-M1-ICMOVE (a),
maintainer).** (a) Mechanism, from 14 raw logs (10 of node 26, 4 of node 24), 17 unknown moves: the moved object is code
V8 was still creating when the GC ran. In 17 of 17 a code-creation at exactly the new address follows 5 to 15 lines
later. (b) Rule: the new address becomes unknown code (kind "?"); an IC pc in it before it is named is X, `IC pc in
moved code the log had not announced (code-move from an unknown start)`. (c) Where it ends: "end of the address space"
alone would have kept 7 of the 14 logs refused, because bytecode lies above it; V8 logs the chunk
(`new,MemoryChunk,<start>,<size>`) that holds the new address in 17 of 17, so the end is the next start a LATER row
gives, else the end of the newest such chunk row, else 2^53. (d) Stricter than the ruling's words "next known object":
an OLDER known entry does not end the range, because V8 logs nothing when code dies, so that entry may be gone. Also: an
unreadable chunk row, or one of size 0, drops every chunk known so far; an entry of size 0 names nothing and no move
finds it; and code that covers the unknown start from below does not name it. (e) TRAP, found on paper by the planner:
"a later entry that covers the unknown start clears it" is fail-open when that entry is itself unknown (its end is only
an upper bound). (f) TRAP: skipping an unreadable chunk row is not neutral: an older, shorter chunk row can then hold
the address and end the range too early. (g) Result: the 10 node 26 logs give the same 70 records as before and no X
line; the 4 node 24 logs stay X, `code kind outside the allowlist` (node 22 / 24 are refused by design, -h). Live, node
v26.8.2, a driver that makes V8 collect while it compiles, the same file on both sides: 1.8.0 refused 5 of 10 runs for
this reason, the new root gave SAME in 10 of 10, 6 of them with unknown moves. (h) LIMIT: if V8 puts the object in a
chunk it did not log and an older chunk row holds that address, the range can end too early; not seen in 17 cases, not
checked in V8's source. (i) TRAP, found by the review on hand-made logs: "an entry of size 0 names nothing" was true for
naming but not for the move lookup, and a chunk row of size 0 counted as readable; both gave a verdict where the old
tool refused. A rule about an odd row has to hold at every place that reads such rows. (j) LIMIT: an IC line BEFORE an
unknown move, at the old place of the moved object, where a dead entry of the judged function still stands, counts for
that function (SAME on a hand-made log, refused before). In all 17 recorded cases the object was named only after its
move. Ruled Q-ICM-OLDPLACE (a) (maintainer 2026-12-27): refuse it when the old address lies inside code the log has
named; a follow-up after 1.9.0. NOT DONE: shape-diff has the same refusal (src/shape-diff.sh:1399). Tier: DETERMINISTIC
(self-test rows MV1-MV8, mutants, the cut log); the counts are REPORTED (14 logs and 20 live runs, one darwin-arm64
host, 2026-12-27). Evidence (local, untracked): `.handoff/w1227/icd-move/`.

**#274 ic-diff: a move from an unknown start inside named code is refused (FIX, verdict-affecting; Q-ICM-OLDPLACE (a),
maintainer; closes #271 (j)).** (a) Mechanism: #271 looks only at the NEW address of such a move. When the OLD address
lies inside a live known entry, that entry is dead (V8 logs nothing when code dies, and two objects never share an
address), and an IC line read there before the move may have been the moved code's. It was counted for the known
function: SAME on a hand-made log, refused by 1.8.0. (b) Rule: X, `code-move from an unknown start inside code the log
has named`, for every live known entry that holds the old address, older or newer than unknown code at that start. For
an OLDER entry this is stricter than needed (the unknown code was moved onto it, so the entry was dead before); taken
literally from the ruling, it fails closed and costs a run only when unknown code moves twice. (c) Cost: 0 of the 17
moves in 14 recorded logs; all 21 recorded and cut logs read as before. (d) LIMIT left: a dead entry that starts just
ABOVE the old address is not seen, because the code-move line has no size (a later code-creation at the new address
gives it, in 17 of 17 recorded moves; ic-diff does not use it). A dead entry that starts exactly AT the old address is
read as that entry moving, as in 1.8.0. Each gives a wrong SAME on a hand-made log. Tier: DETERMINISTIC (self-test rows
MV9 and MV10, 10 mutants); the counts are REPORTED (one darwin-arm64 host, 2026-12-27). Evidence (local, untracked):
`.handoff/w1227/icd-move/evidence/oldplace/`.

**#276 deopt-diff --ablate (L3 G2): one driver, two legs that differ by one V8 flag; "not compiled" on one leg is a
compared state (FEATURE, verdict-affecting in the new mode only).** What: `--ablate FLAG DRIVER` runs one driver as
`base` and `ablated`, judges each leg as driver mode judges a side, and compares the run-1 D and I records per fn. The
FLAG rules and the "does the node hold the value" read are `lib/ablate.sh`, built for `allocation-diff --ablate` (#260),
now in two roots. Why: an ablation asks whether an optimization changes the result, and its ordinary answer can be that
a function is compiled on one leg only (inlined only on the other), which every older mode reads as NO-VERDICT. So in
ablate mode, and only there, "no optimized compile in run 1" on ONE leg with no reason on the other leg is a record,
`[not compiled: inlined only or never optimized]`, and the fn is DIFF. Self-test 140 -> 157
(`evidence/b1/selftest-T1.log`, `evidence/b4/selftest-N.log`: Y10 and DA1-DA13). Old modes: 44 golden vectors (stdout,
stderr, rc, argv), 0 lines differ from the frozen root 6f6e7b4c (`evidence/b4/golden-N.diff`, empty; a one-word mutant
reddened v03, v16, v18, `evidence/B1.md`). `test/deopt-diff-ablate.test.mjs`: 33 of 33
(`evidence/b4/tests/ablate-N.tap`), 30 mutants run on a self-test cut to the DA rows, each red on its declared rows
(`evidence/B4.md`). The frozen root reddens all 13 DA rows (`evidence/b2/teeth/F1-frozen-root.log`). Laws. (1) Fail
closed: the state exists on one leg only, beside no other reason; on both legs, or beside any other NO-VERDICT, it stays
NO-VERDICT. (2) A reason that becomes a verdict must be set at exactly one place: every other reason in judge() needs a
row with that leg unreadable and the other leg fine. (3) A new mode's mutant table must also mutate the gate that keeps
the new behaviour out of the old modes. Traps found. (a) A mutant table that tests only the new mode misses the state
leaking into the old modes: with `if [[ -n "$ABLATE" ]]` made `if true`, the whole self-test stayed at 154 ok and only a
golden vector outside the repository caught it, so driver / ref / file mode could turn NO-VERDICT into DIFF unseen. Row
DA6 now holds it (`reviews/REVIEW-B3.md` N1; `evidence/b4/mut-N/M-old-state.log`). The same class at the "unparseable
trace line" and "cannot read driver output" reasons survived too (`reviews/REVIEW-B2.md` N1, `REVIEW-B3.md` N2; row
DA7). (b) A planned refusal row can be red by text only: the old build refuses `--ablate` with the same rc 2 and 0
spawns ("unknown option"), so a refusal row proves nothing unless the whole die line is compared and each guard has its
own mutant (`evidence/B2.md`, rows DA12 and teeth F1). (c) A planned "expected mutant text" was wrong twice. abl_held
switched off was planned to read `0|`; the row's driver directory holds different traces per leg, so the accepted FLAG
reads `1|VERDICT DIFF` (`evidence/B3.md`, M-held-off). The "other leg OK" test dropped was planned to read `0|VERDICT
SAME` on DA6; the two arms are if / elif, so it gives rc 2 with one guard line missing, and SAME needs both legs set OK
(`reviews/REVIEW-B2.md` N3). Rule: a predicted mutant text is a guess until it is run. Still open. A FLAG that the node
lists as asked and that still changes nothing is not refused, with or without `--v8-flags` (seen on v26.8.2 with
`--no-trim-descriptor-arrays-in-gc` and on v24.22.3 with `--no-predictable-and-random-seed-is-0`, `reviews/REVIEW-B1.md`
N3). By reading only: a leg that loses its E records to a full TMPDIR reaches the guard, so ablate mode can read DIFF
where the other modes read NO-VERDICT (`reviews/REVIEW-B4-stepN.md` N1). No test compares `--ablate` with a real node
(single hand runs only, `evidence/b3/s1.log`, `reviews/REVIEW-B4-stepN.md`). Tier: DETERMINISTIC (self-test, fake node);
a verdict on a user driver is STATISTICAL. Evidence (local, untracked): `.handoff/w1226/dd-ablate/evidence/`,
`reviews/`. Also in this entry: the Wasm lines. A whole Wasm bailout head is skipped; any other line with V8's Wasm head
start or Wasm head end is X. These are 3 of the 17 new self-test rows (WA1 to WA3). One crafted name form is accepted
(Q-L3G2-WASMPAIR (a)). Trap: a rule anchored with `^` does not see text a driver can print in front of it. The planned
head rule was anchored; with output without a line end glued before the deopt, a name whose first piece completes a JS
bailout head of ANOTHER function got a forged D of add counted, a second accepted form the ruling did not cover
(Q-DDA-WASMGLUE; `evidence/B4.md`, `evidence/b4/glued-form.log`, `evidence/b4/forms.log`: 588,210 names from a small
alphabet; found before any edit). Without the `^`, only the ruled form is accepted on that alphabet
(`wasm-probe/run.log`); names outside it are not proven. Q-DDA-WASMGLUE was ruled (a) by the maintainer (2026-12-27).
1.8.0 itself was open here, against the text of Q-L3G2-WASMPAIR ("it refuses every Wasm deopt"): a Wasm name whose first
piece completes a JS bailout head of another function, then an end line, a whole forged record and a plain last piece,
gave a false DIFF on node v26.8.2 (`reviews/REVIEW-B4-T8.md` N2, real node, --runs 2). The new rules refuse it.
Real-node table of eight names: `evidence/b4/real.log`. A second generator (207,856 cases, the T8 review) found no other
accepted Wasm name.

## C. CI / platform lessons

**#38 History pins reachable only via the local reflog (burst 35).** Review of `ci.yml` found 4 of 5 history-test
pins (b376a5a, 6835177, cb9fa65, 41720de, 6ed93ed loop) unreachable from any ref (`cat-file` exit 128): green
locally, red on every leg in CI. Fix: re-pin to rebased commits; history rows FAIL (not skip) when `CI=true`;
CI-strict in 7 test files. Rule: pins must be proven reachable. Evidence: HISTORY b35; `.handoff/evidence/b35-ci/
REVIEW.md` (local, untracked); memory `history-pins-must-be-reachable`.

**#39 First CI runs red for platform reasons (burst 37).** All 4 ubuntu legs failed the same 6 rows, which assumed BSD
userland (BSD clap-style errors, TMPDIR behaviour) and macOS NUL-keeping awk; macOS 22 / 26.8.2 were cancelled at
`timeout-minutes` 60 (npm test 57.7 min; HISTORY :106, local, untracked). Fix: uutils-aware option checks accepting
GNU, uutils and BSD forms; a NUL-clean-aware awk PATH shim; workflow `timeout-minutes` 60 -> 120. Evidence: CI runs
41975539068 (b692aa0), 41987982156 (2016586); CHANGELOG "CI on Linux" line 430.

**#40 macOS node 22 / 26.8.2 SIGTERM at the 180 s cap on the dd NUL-shim control (burst 37-38).** The plain dd
self-test took 102-108 s against a 120 s cap on the hosted macOS runner (REPORTED, run 42056284029). Fix: per-run
caps raised (360 s, 900 s) and the timeout named (CI-TIMEOUT). Rule: generous CI cap headroom; treat a bare
`null !== 0` as a timeout first. Evidence: CI run 42056284029 (218bb48); CHANGELOG "CI-TIMEOUT" line 444.

**#41 SIGINT race (burst 38).** `bb-stage-boundary` row 9 read code=0 on node 22: the signal landed after the
self-test finished. Fix: an awk PATH shim blocks the self-test after the first ok line and SIGINT is sent only after
a provable block (ready file). Evidence: CI run 41975539068 (b692aa0); CHANGELOG "SIGINT-FLAKE" line 457.

**#42 node 22 applies `--test-timeout` per FILE (burst 39).** The macOS node 22 leg killed
`allocation-diff.test.mjs` at 30.0 min ("test timed out after 1800000ms"); the 7 legs that finished the file took
28.7-36.8 min (REPORTED, hosted CI, run 42087141421). Fix: Q-TT2
`--test-timeout=3600000`. Rule: size the timeout to the slowest CI file. Evidence: CI run 42087141421 (9b18f5d);
CHANGELOG "CI-FIX (a)" line 499; memory `node22-test-timeout-per-file` (local, untracked).

**#43 `spawnSync` blocks the event loop; a timer cannot fire (burst 39).** On ubuntu node 24 / 26 the `--fixtures MUST
FAIL on mutant` rows (ifalse, M1, M3, S1) were reported "timed out after 180000 ms" though the children had finished,
so the rows went red on finished runs (a false red, never a false pass). Fix: FIX_CAP 780 s, RUN_CAP 540 s. Rule: a
timeout mark is trusted only after the exit status is checked. Evidence: CI run 42087141421 (9b18f5d); CHANGELOG
"CI-FIX (b)" line 504.

**#44 V8-TIMEOUT (burst 39).** A5 M5 passed on a hung driver, and A4 could run 280 min against the 120 min job cap
(a worst-case bound, 40 x the old 420 s cap; INFERRED, not measured). Fix: timeout fails by name;
60 s cap per spawn. Evidence: CHANGELOG "V8-TIMEOUT" line 477. b73 (#120 (e)): the 120 min job cap was raised to 180 min (Q-B73-CITIME, ffff1f7; three of the four macOS legs ran 108-118 min in run 43049200147).

**#45 CI-EPIPE (burst 40).** ubuntu node 24 + 26 went RED on `v8flags.test.mjs:356` "A5 M5": spawn error EPIPE. A
`spawnSync` stdin write races the child's exit, and `spawnOk` failed on any `r.error`. Ruling Q-EP1: EPIPE is benign
only with a numeric exit and no timeout. Fix: row SE (3ca5e79) and v8flags (97c2122). Run 42118030748 (b0465b8) was
the red run; run 42130164758 (aecb40f) is the first fully green run, 8 of 8 legs
(`.handoff/evidence/b42-d4b/REVIEW.md:11`, local, untracked). Evidence: those runs; CHANGELOG "CI-EPIPE" line 565;
`.handoff/evidence/b40-ci/` (local, untracked).

**#73 macOS node 22 / 24: `env-strip ic real old` past its 120 s cap; "killed by SIGPIPE" is a trapped TERM (burst 53).**
Run 42458559718 (96baf24) failed E5 ic at the cap on two legs, in 128.1 s and 131.6 s. Not a hang: across runs
42408769500, 42429510147, 42458559718 and nightly 42475104571, the ic real rows (E3 + E5) that finished took 27-93 s on
hosted macOS node 22 / 24 and 2-26 s on every other leg (REPORTED). Why node 22 / 24 are that much slower on that runner
is NOT explained (no local node 22 / 24 to profile). Fix in `test/env-strip.test.mjs` (law 8): `IC_REAL_CAP` 600000 for
the ic real rows only, the other 14 tool runs keep `TOOL_CAP` 120000 (all-hang bound 48 min), and `killSignal: 'SIGKILL'`.
The signal: `spawnSync` sends SIGTERM to bash only, then closes the stdio pipes. ic-diff has a `trap ... INT TERM`, so
bash holds the trap until its foreground step ends, and the trap's `printf` to the closed stderr dies by SIGPIPE. That is
consistent with the 8-12 s past the cap (row wall time, which includes setup). Reproduced on local node 26.8.2 + bash 3.2
(the failed legs were node 22 / 24): a trapped `sleep 4` under a 1000 ms cap reads SIGPIPE at 4006 ms, the no-trap
control SIGTERM at 1002 ms, the 0560272 ic root SIGPIPE under a 1200 ms cap; with its node step hung 9 s under a 2000 ms
cap, SIGTERM returns at 10407 ms and SIGKILL at 2004 ms. Rule: a capped child with a TERM trap can outlive the cap without
limit and name another signal; cap such a child with SIGKILL, and read the cap line, not the signal, as the verdict.
SIGKILL's cost: it kills bash only, so the step bash was running (the hung ic-diff node step) is not signalled and runs
on as an orphan; it can leave one stray `es-*` entry in the tmpdir on a row that is already red (the cap line names it),
so the separate E7 row at the end of the file can go red as a second failure of that run.
Evidence: those CI runs; `.handoff/evidence/b53-sigpipe/` (local, untracked).

**#105 CI triage (b65): four red rows, three causes.** Local darwin, bash 3.2.57, node 26.8.2. Fixes are test-only; no
tool changed. (a) Push run 42747170672 (G1 2704e41, ubuntu node 26.8.2 only): `bb-fillers A1 precedence` mutant half
named tr (tee exited 0 before the tr shim did). Cause READ from source, race not reproduced: uutils coreutils 0.10.0 tee
(Linux splice path) calls fcntl(F_SETPIPE_SZ, 1 MiB) on its stdout pipe, so the 400 KB pad (`'x\n'.repeat(200000)`) fits
and tee can finish first; the 4 ubuntu legs of run 42839354306 passed the same row. TEST DEFECT (law 6). Fix: pad
> 2x the pipe-max-size an unprivileged writer can set; new row `bb-fillers A1 pad` (fillers 25 -> 26). Gate lesson (r1
LITERAL REJECT): the row first pinned only the PAD_BYTES constant, so a mutant putting the old 400 KB pad back in
fakeNode survived; it now also reads the fakeNode trace.txt and asserts >= PAD_BYTES. Red with PAD_BYTES = 400000 and
red with the old pad in fakeNode (MEASURED). The uutils race itself is UNPROVEN until the next ubuntu run. (b) Nightly
42817727624 (G1 tree, both `node latest` legs): setup-node resolved `latest` to v27.0.0-alpha.0.0.0; audit-g1 A2 and A3
pass process.version as --node-version and bb refuses it (src/bytecode-budget.sh:852, `^v[0-9]+\.[0-9]+\.[0-9]+$`)
before any spawn: exit 2. Cause READ from the CI log and the source. Q-B65-NODEPRE (maintainer, "Skip rows, keep
refusal"): 4 rows skip with a named reason when process.version is not vX.Y.Z (A1 real BB-opus-1, its twin, A2 real flush, A3
gate half); the tool keeps refusing (fail closed). New A4 refusal row pins it: `--node-version v27.0.0-alpha.0.0.0`
-> exit 2, 0 spawns (audit-g1 64 -> 65); red on a bb copy whose version regex drops `$`, on a refusal-line delete, and
on a --version spawn before the refusal (MEASURED). (c) Push run 42839354306 (G5 c563ec0, all 4 ubuntu legs; macOS
green): audit-g2 A3 expects `unexpected error (exit 143)`. Cause READ from the CI log plus ARGUED: bash 5 runs the
fail-closed EXIT trap (lib/prologue.sh:9) with $? = 0 when SIGTERM ends it while it waits for the driver, then
re-raises SIGTERM (rc null, sig SIGTERM); stderr has `unexpected error (exit 0)`, exactly one VERDICT NO-VERDICT,
TMPDIR empty. bash 3.2 prints (exit 143) and also ends by SIGTERM (MEASURED locally, b65), so the signal check does not separate the bashes.
Q-B65-SIGTERM ("Test oracle per bash"; superseded b70 by #117, text now `interrupted (SIG<X>)`): A3 keeps (exit 143) on bash 3.2; on bash >= 4 it asserts an `unexpected
error (exit N)` line, one VERDICT NO-VERDICT, TMPDIR empty, SIGTERM end; the widened mutant row (no `unexpected error
(exit N)` line, any bash) is red on the live tool (MEASURED). The bash 5 branch is UNPROVEN locally (no bash 5 /
Linux); open limit #106. Rule: oracles that name a shell- or userland-specific text probe the host or accept every
form (law 7; memory `ci-ubuntu-uutils-userland`). Counts: fillers 26/26, audit-g1 65/65, audit-g2 37 tests, 36 pass,
1 skip (opt-in A8), unchanged. Evidence: those CI runs; `.handoff/RULINGS-b65-ci.md`, `.handoff/evidence/b65-ci/`
(local, untracked).

**#107 G5c inlining-budget-diff (b65, Q-RL-TURBO / Q-B62-TL): four mechanisms and what proves each.** Before build
= commit f23b6c6 / root sha256/8 74c2fcb5 (src 520b96e3); after = root e297d240 (src 61a570cb); old for the gates =
7c91d1c / dc5927cc. Other roots unchanged; lib/ unchanged (lib/v8flags.sh stays as is: deopt-diff is stable under
Turbolev). Local darwin, bash 3.2.57, BSD awk, node v26.8.2 (V8 14.6.202.34). (a) Command line (ruling 1):
--turbolev and --turbolev-future, with `-` or `_` and any `=value`, are refused by exact name after v8fl_check and
before mkdir (exit 2, 0 spawns beyond node's two setup spawns, OUT absent). A glob `*turbolev*` was rejected: it
refuses --no-turbolev and --max-turbolev-inline-depth. MEASURED by the reviewer on real node: of 509 default-off
bool flags only these two turn Turbolev on (--future does not), so the exact-name arm leaves no gap on that node.
Proof: self-test row, audit-g5 gate rows red on 7c91d1c, mutants tl-no-cmdline-arm, `glob`, `before v8fl_check` (B1
mutants, spawns 0). (b) Default (ruling 2): tl_* awk rules read the --v8-options row of each flag from the same
capture (0 extra spawns); a default token counts only for its own flag, a header line containing `default:` is not
its default line, `--turbolev-future` under the --turbolev header reads `?`, CR is stripped, `true` / `false` count
as on / off. on -> die "Turbolev is on by default in this V8", any row but exactly on / off -> die "cannot read the
--turbolev default", both exit 2 before any driver spawn, every tier NO-VERDICT; neither flag listed -> off. Proof:
audit-g5 A3 rows (on, on-with-future, :738 deleted; controls unmodified and header absent); the CR strip and the
`true` / `false` arms by a BSD awk hand check only (no committed row, #109 c), mutants tl-no-default-on and `?`
read as off. (c) Tag mode (ruling 3): in the maglev tier, count dec lines whose unit matches
`/@TF(-OSR)?(#[0-9]+)?$/`; any count != "0" -> `=== maglev: NO-VERDICT -- N decision line(s) in TurboFan-tier (@TF)
units (Turbolev?)`, no "all decision lines:" list; an awk failure dies. The row proves the exact count (2 @TF lines
per before run + 1 @TF-OSR line per after run, x 2 runs = 6 lines, where `/@TF$/` would read 4). Proof:
tl-no-tf-unit-check and B1 mutants /@TF$/ (OSR variant DIFF rc 1) and unanchored /TF/ (control fn named TF
NO-VERDICT). MEASURED on the old twin (B0, real node): --turbolev null pair gave SAME with 11 @TF lines; new build
exit 2. (d) Doc truth (ruling 4): the budget regex accepts `^[Gg]enerated`; the V8 14.6 lowercase line gives `B
m0@ML regular 54 54` and `small 67 67`, no NOTE (old: 0 B rows plus the NOTE). -h and the Known limits were
reworded (the `Newer V8` sentence stays: the capital-G format is canned-sample only). Proof: budget-capital-g-only,
B1 mutants ^Generated and ^generated (self-test "newer-V8 regular_budget event" fails), a new -h phrase row. Rules
sit in FRONT of the shared LIMITS_AWK (#108 c). Counts: --self-test 85 -> 89 (the 4 new rows: v8-flags refusal, tl
default, @TF count, lowercase budget); audit-g5 73 -> 98 tests (25 new: 11 gate rows red on 7c91d1c, 8 controls
green, 6 old twins, one of them the real-node twin opt-in via LITEUTILS_REAL_HOLD=1, Q-B62-A5). Normal-run spawns
unchanged (9, cmp-equal to the 74c2fcb5 golden); census [2,5,{1,2,0,2}] unchanged. Evidence:
.handoff/evidence/b65-g5c/ (local, untracked); .handoff/PLAN-b62-g5c.md.

**#115 CI-CAP: self-test caps sized to the slowest CI leg (burst 68).** Run 42885917245 (dc4a10c), macOS node 24,
failed one row: inlining-budget-diff.test.mjs "--self-test MUST FAIL on mutant no-newline-refusal" at 60187 ms against
its 60000 ms cap; run 42865876509 (5fcffb5), macOS node 26, failed "mutant trap-ignores-final" the same way at 61322 ms.
Both mutants were going red as designed (FAIL lines in stdout): the cap was sized below the slowest leg; the rows pass
their assertion when not capped (law 8). The label "killed by SIGPIPE" is not the cap's signal: it names the signal
that ended bash after the trapped TERM (#73: spawnSync sends SIGTERM to bash only and closes the pipes; the EXIT trap's
printf to the closed stderr dies by SIGPIPE; re-probed this burst). test/spawn-cap.mjs unchanged (FROZEN).
Policy (orchestrator): a cap that bounds ONE whole --self-test spawn is >= 3x the slowest CI observation of any row it
bounds, rounded UP to 30000 ms; never lowered; non-self-test caps, killSignal and --test-timeout unchanged. Data: every
top-level row of all 16 leg-runs of the two runs (11 of the 16 legs (all 8 of run 42865876509, 3 of run 42885917245) log the step as "UNKNOWN STEP", so the first
SLOW-ROWS.txt, built from "npm test" lines only, saw 5 legs and missed 11). A pooled (async) row's time includes its queue wait, so
the per-spawn time is read from the run's own ms diagnostic (deopt-diff) or the pool's wave timing (a 6-row window).
Changed (old -> new, slowest bounded spawn, ratio): inlining-budget-diff.test.mjs selfTest and the --self-test=x row
60000 -> 210000 (61.3 s, 3.4x); bytecode-budget.test.mjs run() 120000 -> 180000 for a --self-test argv only (59.0 s
M-fifo-off, 3.1x; the 93.9 s G-ENV teeth row is 2 equal self-tests, ~47 s each); deopt-diff-boundary.test.mjs fxRow
240000 -> 330000 for a --self-test argv only (102.2 s K2-gotopt-substring, 3.2x); deopt-diff-stage.test.mjs selfRun
240000 -> 330000 (87.4 s ST.base, the one directly observed spawn of the 3-wide pool; 330000 covers 110 s; the 105.2 s
"A3 teeth" row is mostly queue wait); allocation-diff.test.mjs:192 runSelfTest armCap 600000 -> 630000 (<= 200.4 s
M10b, macOS node 26, run 42865876509, 6-row window bound: the first wave is nbase + M1..M5, so M10b starts at >=
C(M1) = 246.1 s and ends at 446.5 s; 3.1x); audit-g2.test.mjs 3 dd self-test calls 170000 -> 360000 (99.3 s in this
file, 103.3 s the slowest dd spawn anywhere, 3.5x); audit-g5.test.mjs run() 90000 -> 210000 for a --self-test argv
(59.4 s, 3.5x); audit-xs.test.mjs run() / runN() default 120000 -> 210000 for a --self-test argv (no CI data: the file
is new at 43c4ac5; ibd 61.3 s / bb 59.0 s). Already >= 3x (unchanged): deopt-diff.test.mjs SELF_CAP 360000 (103.3 s),
RUN_CAP 540000 (164.8 s run ms), NBASE 900000 (196.7 s), FIX_CAP 780000 (218.4 s); ic-diff.test.mjs 300000 / 300000 (55.6 s sync, ~95.7 s pooled); ext-audit.test.mjs
run() 300000 (dd B2 75.4 s); ext-audit-alloc 480000 (B2 137.4 s); ext-audit-inl SELFCAP 600000 (46.3 s); audit-g3
600000 (142.8 s); bytecode-budget-stage 240000 (54.1 s); bytecode-budget-stage-boundary 240000 (51.8 s);
deopt-diff-boundary selfTestRun 240000 (66.4 s). The allocation-diff R8 row (932.6 / 981.3 s) waits for every other
self-test of its file to settle before it launches; its armCap starts at its own spawn, so the cap never saw the wait.
File timeout (node 22 bounds each WHOLE file; package.json --test-timeout=3600000): (a) observed CI wall, as the sum
of the file's top-level row times on its slowest leg: ibd 2200.8 s (macOS node 26), bb 1592.3, dd-boundary 691.3,
audit-g2 332.5, audit-g5 296.4, dd-stage 259.9; audit-xs none (new). All under 3600 s (ibd 61%), so the timeout stays
the all-hang backstop and package.json is unchanged. (b) worst-case sum of the self-test caps, before -> after: ibd 82
spawns 4.92M -> 17.22M ms; bb 41 spawns 4.92M -> 7.38M; dd-boundary 21 spawns 5.04M -> 6.93M; dd-stage 3 waves
0.72M -> 0.99M; audit-g2 0.51M -> 1.08M; audit-g5 4 spawns 0.36M -> 0.84M; audit-xs 20 spawns 2.40M -> 4.20M (the
other caps are unchanged and not summed). ibd, bb and dd-boundary were already past 3600000 before: a fully hung file
dies by the file timeout, not row by row. Not covered by the policy: test/bytecode-budget-stage-boundary.test.mjs
~:665 waits at most 60 s (3000 x 20 ms) for a checkpoint inside a --self-test before its SIGINT; same risk class on a
slow leg (FILLERS). Measured numbers are REPORTED (hosted CI, 2 runs, 16 leg-runs). Evidence:
.handoff/evidence/b68-ci/ (SLOW-ROWS-16.txt, perfile.mjs, gh-run-*.log; local, untracked).

---

**#120 CI-HANG (b72): an operand-less `wait` in `_sig` hung every ubuntu leg (Q-B72-REPRO, Q-B72-G1FLAKE; findings
lib-opus-c-1, ic-fable-2; commit ef9cf7f).** (a) Symptom: CI run 42965376108 (085c54d) was RED on every ubuntu leg
(node 22 FAILED at the 3600 s per-file bound; node 24 / 26 / 26.8.2 CANCELLED at the job timeout); macOS (bash 3.2) was
green. Mechanism, reproduced by two independent final-review lanes (lib-opus-c-1, claude-opus-5-5; ic-fable-2, Fable
5.2): `_sig` (lib/prologue.sh) ran a bare `wait` after `trap '' INT TERM HUP`. On bash 5 a bare wait also waits for a
live `< <( )` writer, which is not a job, is never killed and is never drained inside the trap: the tool hangs, ignores
every later INT / TERM / HUP, and only SIGKILL ends it. bash 3.2's bare wait ignores process substitutions. The
reviewer's reproduction (deopt-diff file mode, a 30000-file repo, SIGTERM during is_tracked's `git ls-files -z`) is RED
on aed6684 and GREEN on the fix under bash 5.3.20 (exit 2 `interrupted (SIGTERM)` after 100 ms). (b) Fix: `_sig`
SIGKILLs each pid of `$SIG_PID $(jobs -pr)` once, before any reap (deduped: during drv_wait both name the driver and
bash's SIGCHLD handler reaps it inside the kill pass, so a second kill would hit a freed pid; review r1), then waits by
pid on that list. No operand-less wait is left; `jobs -pr` also covers a signal between the `&` and drv_wait's
`SIG_PID=$!` (the old `_sig` skipped its kill there and waited the run out). Residual: bash's SIGCHLD handler may reap
a listed job between the listing and its kill. -h, --help and --self-test of every root byte-identical (15 vectors);
self-tests ad 83, bb 69, dd 107, ic 83, ibd 92. (c) Harness (Q-B72-REPRO "CI only + ps dump": no local ubuntu, no
container): test/spawn-cap.mjs gains psGroup, armGroup (detached child, at cap a `ps` dump of the pgid, group signal,
SIGKILL after a grace; law 8 re-check after a blocked loop) and capSync `opts.group`, so a hung signal row ends as a
NAMED timeout with a ps dump instead of a 3600 s file kill (audit-g2 sigtermRun, the deopt-diff- / bytecode-budget-
stage-boundary escalations, ic-diff.test, ext-audit). Rows: spawn-cap.test G1-G4 + law-8 control, S6 runner census;
audit-sig T (no operand-less wait; 6 on aed6684), PSUB (lib-opus-c-1's gate; bash >= 5, CI_STRICT on linux; aed6684
twins = named timeout), W (SIGTERM between `&` and drv_wait, 5 roots; aed6684 twins time out on bash 3.2 and 5.3.20);
audit-g2 A3 tooth. (d) Review r1 REJECTED (2 LITERAL: a kill after the reap of a duplicate pid; G3 had no teeth on the
group kill), r2 APPROVED. Q-B72-G1FLAKE: the b72 run 1 (r1 tree, PRELIMINARY host) failed only the pre-existing,
host-dependent audit-g1 "A1 real BB-opus-1 twin" (statuses 2,2,1 under load; passed alone at load1 1.94); ruled re-run
the full suite once as the stop gate (FILLER 1: make the twin load-proof). npm test (private copy with .git, private
TMPDIR, /bin/bash 3.2, quiet lock, host QUIET at start, load1 1.77): 3288 tests, 3276 pass, 0 fail, 12 skip, rc 0,
1669 s. CLOSED (b96, 9acc7d4): the twin is now deterministic on every leg (a FAKE_PIPEDROP fake; the pipe end is made by
the shell pipe(2), never node socketpair stdio); the real scheduler-race twin is REPORTED tier, skipped unless
BB_G1_REAL_TWIN=1 (Q-B95-G1TWIN). (e) CI proof (b73, run 43049200147, ef9cf7f): 8 / 8 legs green, 3288 tests, 0 fail
on each; ubuntu runs bash 5.3.9 with uutils env 0.10.0, the env exec probe reads `comm=sleep children=[]` (env execs:
the uutils-env lead is closed), the PSUB rows ran and the aed6684 twins reach their named timeout, so the old `_sig`
hung on bash 5.3.9 too. Three of the four macOS legs ran 108-118 min wall (node 26: 63 min) against the 120 min job
timeout: raised to 180 min (Q-B73-CITIME, ffff1f7). Roots: allocation-diff 29d6e484 -> fbed0e8b, bytecode-budget
0b9c9157 -> c01fce6b, deopt-diff fc04657d -> 178bb508, ic-diff f4a6f429 -> 850606e0, inlining-budget-diff 06927a13 ->
5b9f3c26; lib/prologue.sh 29b5811f -> 24527638. Closes #117 (e)'s bare-`wait` and bash >= 5.1 residuals. Tier
DETERMINISTIC. Evidence: `.handoff/PLAN-b72-cihang.md`, `.handoff/RULINGS-b72.md`, `.handoff/evidence/b72-cihang/`,
`.handoff/evidence/b72-npm/`, `.handoff/evidence/b73-ci/CI-READ.md` (local, untracked).

**#128 Nightly on node 27 alpha (b78): two test oracles keyed on the wrong input (Q-B78-ICV8, Q-B78-PACK,
Q-B78-LATEST).** Class: none -- test-oracle defects, no wrong verdict, no tool change, no A4 re-pin. Scheduled nightly
43220611758 (df7dcb2, 2026-11-12): node `latest` = v27.0.0-alpha.0.0.0 (V8 15.6.75.25, npm 12.1.0) failed 4 rows on
ubuntu (audit-g4 A1 / A2 real node; pack.test A1 and its history twin); macOS `latest` was cancelled at the 120 min
job timeout. Earlier reds on the same `latest`: 42817727624 (bb prerelease rows, fixed by Q-B65-NODEPRE in 5fcffb5,
#105) and 43015590140 (the same audit-g4 rows on macOS latest, plus the ubuntu node 22 SIGTERM-row hang fixed by b72
CI-HANG ef9cf7f, #120). (a) audit-g4 A1 / A2: the rows keyed the expected verdict on V8 major 14 exactly (`/^14\./` of
process.versions.v8), but ic-diff gates on the code-kind allowlist, not on a V8 version. V8 src/objects/code-kind.h
CODE_KIND_LIST is identical at 14.6.202.34 and 15.6.75.25 (READ from source: 0 BYTECODE_HANDLER .. 3 BUILTIN, 4
REGEXP, 10 INTERPRETED_FUNCTION, 11 BASELINE, 12 MAGLEV, 13 TURBOFAN_JS, 14 WASM_STACK_ENTRY), so SAME on V8 15.6 is
correct. A shifted numbering would still end NO-VERDICT: every run log carries thousands of `Builtin,3` and ~140
`Eval,10` code-creation lines (MEASURED b78, --runs 2 mono vs poly with --out: node v26.8.2 3322 Builtin,3 / 140
Eval,10; node v27.0.0-alpha.0.1.0 (V8 15.6.75.50) 3836 / 140; kinds seen on both: Builtin,3 BytecodeHandler,0 RegExp,4
JS,10 JS,11 JS,12 Eval,10), so a shift of BUILTIN or of the JS range leaves the allowlist. Both nodes printed the same
VERDICT DIFF (get LoadIC x 1 -> P) on that mono vs poly pair. Q-B78-ICV8 (a) "Test fix + document": the real-node rows
expect SAME on V8 >= 14 and the refusal below 14, plus canned version rows; docs say V8 15.6 has the same numbering;
src/ic-diff.sh and its -h known-limit line are NOT changed. (b) pack.test A1: npm 12 (npm/cli PR 9247, merged
2026-04-16, BREAKING CHANGE) prints `pack --dry-run --json` as an object keyed by package name, not an array.
Q-B78-PACK (a): the test accepts an array of exactly one package (npm <= 11) or an object with exactly one key equal
to the package name (npm 12), each holding a files array; canned rows cover both good shapes and the must-fail shapes
(two packages, the wrong key, no files). (c) Q-B78-LATEST (a): `latest` (the first entry of
nodejs.org/dist/index.json, alpha included) is kept on purpose, the nightly is an early-warning signal and never a
required check; only the job timeout goes 120 -> 180 min (as ci.yml, Q-B73-CITIME). Reproduced locally on
v27.0.0-alpha.0.1.0 (V8 15.6.75.50, npm 12.2.2; downloaded with the maintainer's OK, Q-B78-DL): the same 4 red at HEAD
3e2aa5f, all green after the fix. Rule: key a test's expectation on the range the tool's real gate accepts (the
code-kind numbering: V8 >= 14, checked in source at 14.6 and 15.6), never on one exact version; a later V8 that shifts
the numbering turns the nightly red, the early warning; parse a tool's JSON by its documented shapes, each with a
must-fail row. Fixed in the b78 triage commit. Tier DETERMINISTIC. Evidence: `.handoff/evidence/b78-repro/`,
`.handoff/RULINGS-b78.md` (local, untracked).

**#151 b108 (d): the env-strip sd real nightly went red on the 120 s cap (nightly 45633599155 on 853c134); SD_REAL_CAP 600 s (a #73 sibling).**
Nightly 45633599155 (853c134, macos-latest node v27.0.0-alpha.0.1.1) killed "E3 sd real node (live root)" at TOOL_CAP
120000 ms. Slowest observations (REPORTED, one nightly): E3 sd 15.6 / 5.8 / 71.6 / > 120 s and E5sd 14.2 / 3.8 / 83.8 /
120.1 s on ubuntu node 22 / ubuntu 27a / macOS node 22 / macOS 27a. Local darwin arm64 single runs (PRELIMINARY): not a
hang; sd real is 8 spawns, 6 of them `--log-maps` runs that each write a 12-16 MB map log the root NUL-checks and parses
with MAP_AWK (about 60% of wall time, linear in log size). Ruled Q-B108-NIGHTLY (measure first, then a cap of its own,
as ic real has): SD_REAL_CAP = 600000 for E3 sd and E5sd through a pure capOf(tool, mode) that runTool uses as its one
cap door (N1, 51add49). N1 r1 REJECTED (LITERAL: the gate row checked capOf, not the call site); r2 APPROVED with a row
red by name on the old inline call site. Rule (as #73): size a real-node cap from the slowest hosted leg, and gate the
CALL SITE, not only the helper. Evidence (local, untracked): `.handoff/b108/RULINGS-b108.md`,
`.handoff/evidence/b107-ci/45633599155-nightly-macos-latest-nodelatest-failure.log`, 51add49.

**#163 csd-130d G2-B1 review r1 B1 (REJECTED, fixed before landing): macOS awk returns 1 for `index(s, "")`, so a hex lookup past the end of a string reads digit 0.** /usr/bin/awk on macOS (BWK 20200816) returns 1 for `index(s, "")`; mawk / gawk / uutils were not probed (none installed; the reviewer's static read gives 0 there). code-size-diff's pctdec looked up each hex digit as `index(HX, tolower(substr(s, i + 1, 1)))`; at the end of a file:/// path `substr` is empty, so on macOS a truncated `%X` decoded to a guessed byte (`file:///w/drv.mj%4` -> npath `drv.mj@`, `file:///w/a%2` -> `a `) instead of NO-VERDICT, and a bare trailing `%` (decoded 0x00) was refused with the wrong reason (control byte) -- a fail-open seen on macOS /usr/bin/awk. The fix tests the position (`i + 2 > n`) before it trusts either looked-up digit, with a case per truncation form (`%2` and `%` at the end) added to the bad-percent row. Rule: bound-check the position before trusting any index()-as-lookup result, and give every truncation form its own case; law 7 is written for oracles; the same userland split reaches the tool's own awk, where the fix is a guard that does not depend on a builtin's edge-case answer. Evidence (local, untracked): `.handoff/csd-130/REVIEW-g2b1-r1.md` B1, `.handoff/csd-130/REVIEW-g2b1-r2.md` (B1-REV caught; B1 on mawk / gawk / uutils UNVERIFIED); landed in b88606f.

**#180 import-audit on node 22 and on every unmeasured major: every live row expects the exact refusal
(Q-IA-CI22SHIP (a); ia-140 C-REFUSELEG).**
The shipped CI has node-22 legs. Ruled (a) "Refusal rows on 22": `--self-test` runs on every leg; on a node-22 leg every
live row expects the exact refusal (exit 2, the named stderr line, `VERDICT NO-VERDICT`, one node spawn), while the
verdict rows run on the measured majors. C-REFUSELEG widened it: EVERY major outside {24, 26, 27} (node 22, a nightly
'latest' not yet measured) is a refusal leg: live rows expect that major's exact refusal, mutant rows SKIP with a named
reason, `--self-test` runs; the mutant-gate majorGate treats 22 or any unmeasured major as skip, never
fail (Q-IA-GATETIER (a): mutant rows run on 24+ legs only). Tier: DETERMINISTIC.
Evidence (local, untracked): `.handoff/ia-140/SPEC.md` (C-REFUSELEG, section 3 Q-IA-CI22SHIP, Q-IA-GATETIER).
Root 2152dacf at b7115c3.

**#187 macOS /var -> /private/var: an output mask built from `pwd -P` missed the logical path that `mktemp -d -t`
returns (measurement trap, csd-130i; FILLER 201).** The G4 cross-check (xcheck) read "whole-output equal=no" on 7 of 7
pairs for both roots, because the masked workdir was the physical `pwd -P` form while the output carried the logical
`/var/folders/...` form. Rule: mask both forms, or resolve the workdir with `pwd -P` before use. Tier: REPORTED (one
macOS host). Evidence (local, untracked): `.handoff/csd-130/evidence/g4-gate/xcheck-built-r0-unmasked.log`,
`.handoff/csd-130/evidence/g4-gate/xcheck-proto-r0-unmasked.log`. Unit csd-130i.

**#188 uutils multicall picks its utility from basename(argv[0]), so `exec -a <anything-but-the-utility>` makes
coreutils exit on ubuntu-latest (B2b-r2 B1; law 7; FILLER 348, C part).** A shim that runs a coreutils binary under a
different argv[0] works with BSD coreutils on macOS and exits on the uutils build of ubuntu-latest. Rule: never `exec
-a` a coreutils binary to a name other than its own utility name. Tier: DETERMINISTIC row; the Linux outcome is REPORTED
(CI). Related: law 7 (#32, #39, #54, #99, #105). Evidence (local, untracked):
`.handoff/ia-140/g4/s7/REVIEW-B2b-r2-R1.md` :9-14.

**#235 allocation-diff / deopt-diff ablation (L3 research, r-l3): an accepted flag is not proof it changes the measured
window; an ablation verdict is the ZERO / NONZERO class, never a count delta (research; ruled; tool not built).** L3
ablation research (r-l3, 2026-12-10): a flag listed by --v8-options and accepted is not proof it changes the measured
window -- --no-maglev-escape-analysis changed nothing on 5 nodes, and --no-turbo-escape was a placebo on v24+ when the
window ran Maglev OSR code; an ablation can move the result either way (--no-maglev-inlining 11 -> 0). Rule: an ablation
verdict is the ZERO / NONZERO class (0 class flips in 945 raw runs), never a count delta (+-1 edge flips: a full
count-multiset verdict would read DIFF by 1 on the v26 edge flips, RESEARCH R2); a no-op ablation (FLAG equal to the
node's `default:`) is refused, not run. Ruled (maintainer, 2026-12-10, r-l3, AskUserQuestion): Q-L3-SHAPE (a) `--ablate
FLAG` in allocation-diff and deopt-diff, ONE driver, legs base / ablated; Q-L3-VERDICT (a) allocation-diff ZERO /
NONZERO class per leg decides SAME / DIFF, counts REPORTED; Q-L3-INLONLY (a) "no optimized compile in run 1" on ONE leg
is a compared record state, on both NO-VERDICT; Q-L3-FLAGS (a) any v8fl_ok flag in its ablating form, a no-op vs this
node's `default:` refused, refused when --v8-flags names it; Q-L3-LIVENESS (a) the SAME-is-not-proof limit as -h text
only, no new spawn; Q-L3-SLOT (a) ruled and feasible, the planner pass after L8 ir-diff's PROPOSAL is ruled, on the
maintainer's word. Q-L3-VERDICT amended by the claims review (cr-tools, 2026-12-10, REVIEW-l3-r1 B1): "null control" was
ambiguous (allocation-diff has the diff-mode exact-multiset control and the --zero class control); the maintainer
(AskUserQuestion, session cr-tools) answered "The --zero class control": each leg passes the --zero null control
(Q-ADZ-NC: run k young 0 vs >= 1 against run 1), never the diff-mode multiset control, and the DETERMINISTIC tier of the
MF / AA rows rests on this reading. Q-L3-SLOT note (2026-12-10, lu-main-2, cr-tools FILLER (f)): the precondition is met
(L8's PROPOSAL is RULED and its claims review is APPROVED (r3), see #233); the planner pass still waits for the
maintainer's word (release order L12 -> L9 -> hcd, see #232). Overlap with L8 ir-diff (recorded only): ir-diff is
direct, per-function, TurboFan-only (final Turboshaft IR `Call [Code:Allocate]`); L3 is indirect, whole-window,
tier-agnostic; R1 on v24+ shows a window allocation from MAGLEV OSR code that ir-diff cannot see, while ir-diff names
the allocating function, which L3 never can. Losers: per-side `--before-v8-flags` / `--after-v8-flags` with two drivers
(confounds a code change with a flag change in one verdict); a docs-only recipe (no single verdict, no contradiction /
no-op guard, and deopt-diff's "inlined only" NO-VERDICT blocks the inlining case); a curated flag list (drifts per V8
version). Tier: REPORTED: the 945 raw runs are untimed, darwin-arm64, quiet-lock, 3 runs per cell, nodes 22.23.5 /
24.22.3 / 26.13.1 / 26.8.2 / 27.0.0-alpha.0.1.0, 2026-12-10 04:02-04:53Z, load1 1.31-2.60; the verdict class is
DETERMINISTIC once rows MF-A1 / MF-A2 gate it. Evidence (local, untracked):
`.handoff/PROPOSAL-l3-ablation.md` (LEDGER entry draft, Rulings), `.handoff/research/post-1.0/l3/`.

**#236 allocation-diff --d8 (L11 research, r-l11): a width oracle built in ONE array literal reads 0 0 0 0 0 on a
31-bit-Smi build, and %IsSmi on arithmetic is path-dependent (TRAP; research; identity ruled Q-L11-IDENTITY (a); tool
not built).** On the on-disk pointer-compressed d8 (V8 15.7.37; run under Q-L11-D8RUN (a), maintainer, 2026-12-10) the
literal Smi oracle (separate literals) reads `1 0 1 0 0` (31-bit), matching its v8_build_config.json
(pointer_compression true); 7 of 7 node binaries (v22.23.5, v24.22.3, v26.13.1 arm64 + x64, v27.0.0-alpha.0.1.0,
v26.8.2, v26.3.1) read `1 1 1 1 1` (32-bit) with process.config v8_enable_pointer_compression 0 (F1, F2). Two oracle
traps (F8): (a) five values in one array literal read `0 0 0 0 0` on d8: 2^30 made the literal double-elements, so every
read boxed; the separate-literal controls passed and did not catch it. (b) `%IsSmi` on arithmetic results read `0 0 0 0
0` on d8: a HeapNumber intermediate (1 << 30) keeps later results HeapNumbers even where they fit; only literals measure
width. Rule: a width oracle uses one literal per call, and the vector must match one of the two known vectors exactly
(`1 1 1 1 1` or `1 0 1 0 0`, with controls `0 1`); the ARRAY-form vector `0 0 0 0 0` must be refused, never read as
31-bit (planner row R-PC5). Ruled Q-L11-IDENTITY (a) "Config + literal vector" (2026-12-10, r-l11; the PROPOSAL's
Rulings section names the maintainer only for Q-L11-D8RUN and Q-L11-SCOPE): the config token (0 spawns) AND the literal
vector `1 0 1 0 0` from one identity spawn, either failing = exit 2 before any measured run; (b) identity-spawn only and
(c) config-only (as LiteO1 does) were not taken, the config file being advisory text beside the binary that a renamed or
swapped binary keeps. Also ruled in the same pass (2026-12-10, r-l11): Q-L11-SCOPE (a) "allocation-diff only"
(maintainer, in chat; `--d8 PATH` only, alloc-per-op stays node-only and its docs name the 31-bit Smi blind spot),
Q-L11-GUARD (a) "Counter + fence", Q-L11-CI (a) "Local live, CI fake". Why the lane matters (F3, K = 5 per cell, young
GCs strictly inside a 1e6-store window, 1 MB semi-space): OFF 2^30 d8 12 x5 vs node 26.8.2 0 x5 (a box only on the
31-bit build: the node blind spot); OFF 2^31 d8 12 x5, node 16 x5 (12 B vs 16 B box inferred from the counts, bytes not
measured). Tier: every count is REPORTED (one darwin-arm64 host, 2026-12-10, quiet-lock `run` not strict; the box-window
counts were identical in every run); the planner rows R-PC1..R-PC4 are DETERMINISTIC verdicts gated locally on a
verified PC d8 (`D8 SKIP <reason>` elsewhere), R-PC5..R-PC7 on a fake d8 in CI. Limits stated by the PROPOSAL: the lane
is not a browser measurement (it says "a pointer-compressed V8 <ver> allocates here") and it counts, never bytes (#17).
Evidence (local, untracked): `.handoff/PROPOSAL-l11-ptr-compr.md` (sections 1, 3, 6, Rulings),
`.handoff/research/post-1.0/l11/` (PROGRESS.md, probe-smi.js, probe-smi2.js, evidence/run2/, evidence/run3/).

**#246 bytecode-budget parity test: git's auto-maintenance child may have held `maintenance.lock` into the BEFORE
listing (child CONFIRMED by trace, the lock INFERRED; fixed in the test, b78834c, L12 G2a).** CI runs #197, #199 and
#201 failed rows c061-c071 of test/bytecode-budget-parity.test.mjs 17 times with "the run changed P/w (a write before
the refusal)". The tool wrote nothing: `.git/objects/maintenance.lock` was in the listing taken before the run and gone
after it. CONFIRMED (GIT_TRACE2_EVENT, git 2.54.0 on the Mac and 2.56.1 on the lu-ci-arm64 VM): each fixture commit in
`G()` starts a child `git maintenance run --auto --quiet --detach` (a `child_start` event, run-command.c; the child's
own trace has cmd_name `maintenance` and a `detach` region at builtin/gc.c, so it can outlive the commit call).
INFERRED, not observed: that this child held the lock into the next row's BEFORE listing; the CI listings fit it and
nothing else was found. NOT reproduced locally: the VM run of the old file (144 tests) was green, and the race did not
show. The tool under test only reads (rev-parse, ls-files, cat-file), so it starts no maintenance. Fix: every `G()` call
passes `-c maintenance.auto=false -c gc.auto=0` (`GIT_NOMAINT`); the listing is unchanged, with no filter and no wait.
Two tests read the trace instead of the clock (parity 144 -> 146): no maintenance child with the new options, and a
must-fail control that makes the same commit with the old options and asserts the child is there. A mutant that reverts
the `G()` options is red on the first test and green on the control (ci-maint-r2/mut.log). Rule: a test that lists a
tree holding a git repo built by commits turns auto-maintenance off, and never filters the lock out of the listing or
waits for it. No ruling. Tier: the two trace tests DETERMINISTIC; the argv and the git versions are REPORTED (one Mac
and one VM, 2026-12-12); that the lock caused the CI red is INFERRED. A grep sweep of other test files that commit in a
fixture repo found no other listing that includes `.git` (the sweep did not read every file; the import-audit files were
left out; the reviewer read test/deopt-diff-stage.test.mjs: not exposed). Line numbers at b78834c. Evidence (local,
untracked): `.handoff/l12-g2a/evidence/ci-maint/` (mac-new.log has the trace lines; vm-old/, vm-new/, vm-summary.txt,
run.sh, vm.sh), `.handoff/l12-g2a/evidence/ci-maint-r2/` (mac.log, mut.log, vm/, vm.log, sha.txt, run.sh),
`.handoff/l12-g2a/reviews/HANDBACK-CI-MAINT-helper.md`.

**#250 macOS: stat(2) of `/dev/fd/<n>` can be wrong while another process stats the same number, so a one-shot `[ -p
/dev/fd/0 ]` can call a FIFO "not a pipe" (mechanism CONFIRMED by probe; that it caused the CI red is LIKELY, not
proven).** Push run 49229389997 (b798610), macos-latest node 26.8.2: import-audit-namekill R7 read 5 fd-1 names, want 6,
while the tool's own reading was right (rc 0, CLEAN). The PATH `cat` shim acted only if one `[[ -p /dev/fd/0 ]]` was
true; a first probe saw that test false in 12 of 7813 rounds of two shims at once, stdin always a FIFO (output not kept;
script `.handoff/l9-g2/ci-49229389997/probe/run2.sh`). Beside a process that stats /dev/fd/0 in a loop the old shim
turns R7 or R4 red in 4 of 4 runs (the new one: 4 of 4 green): R7 reads too few names (2 of 6 in the one log kept), R4
has the empty ledger of the 2026-12-11 red. That shows the mechanism can make such reds, not that it made those two.
Probes (C, stat beside fstat; macOS 27.2.1 arm64; REPORTED): one reader alone, whether the writer was open, closed or
anonymous: 0 wrong. Two processes on the same fd number, in a loop: EBADF on an open fd (longest run 57), or a mode that
holds BOTH processes' type bits OR'd together: a FIFO (01) beside a regular file (10) reads 11, neither `-p` nor `-f`,
in 20 % of 1.5 M readings. /dev/stdin and /dev/stdout (links to /dev/fd/0 and 1) and fd 3 behave alike; readers of
different fd numbers do not disturb each other. It is not about FIFOs, and the two processes need no relation. open(2)
and access(2) of the same path were never wrong (860 K opens, 4.7 M access calls), nor were 1200 process substitutions.
Why the kernel does it was not looked up (UNKNOWN). In every reading that gave a type, the own type bits were in it, so
`-p`, `-c`, `-d` and `-f` (one bit each) can be believed when true, and a "no" only when another of them is true. Fix
(test only): test/fd-kind.mjs `fdKindSh` reads again until one of these is true, at most 1000 times, and says `unread`
else; used by the five cat shims (namekill, b7stall x3, cli), where a shim without an answer makes the row fail
`FD0-UNREAD: ...`, and by the fake nodes of audit-g1 / g2 / g5, where the false "not a pipe" could have hidden a pipe.
Gate: namekill R8 and FD1-FD3 (a bash function named `[` gives the wrong answers, so no race is needed), b7stall `FD0
gate`, import-audit-cli `[DR fd0]`, audit-g1 `A1 FD1-KIND control`. Closed for allocation-diff --self-test (3 places) and
the fake node of test/ext-audit-alloc.test.mjs (d8-fd3, 2027-01-01; Q-CI1214-SELFTEST-FD): they ask with a dup,
`{ true >&3; } 2>/dev/null`, which looks up no path. Gate: allocation-diff.test.mjs `asks "is fd 3 open"`, and mutant
M-FD3 for the fake d8. The old check made 3 of 61 self-tests red in one macOS run of the d8 mutants (2027-01-01). Beside 4
processes that stat the number, 20000 readings each: 1562 (bash 3.2) and 1370 (bash 5.3) wrong before, 0 and 0 now. Use
`true`, not `:`: a bash 5 in posix mode ends at a failed redirection of `:`, and a self-test started by a bash 5 named
sh runs its fakes in that mode. Still open: the one-shot test in import-audit --self-test, and `[ -e /dev/fd/3 ]` in
the fake node of test/env-strip.test.mjs (a wrong reading there drops the fake's guard count, a false red; the old
B4B-ok flake of ext-audit-alloc, `no guard count in run 2`, has that shape: UNVERIFIED). Rule: on macOS never take one
false `-p` / `-f` / `-e` of a /dev/fd path as an answer; a probe or shim that gives up must say so by name. Tier:
DETERMINISTIC rows; every count above is REPORTED. Line numbers: none cited. Evidence (local, untracked):
`.handoff/ci-1214/probe/`, `.handoff/w1231/d8-fd3/evidence/`,
`.handoff/ci-1214/evidence/t2/`, `.handoff/ci-1214/review/r2-rlog/`, `.handoff/ci-1214/PROPOSAL-SELFTEST-FD.md`,
`.handoff/l9-g2/ci-49229389997/`, `.handoff/ia-census/evidence/FINDING-namekill-R4.md`.

**#256 macOS CI: the wall time of `npm test` follows how many files node runs at once, not the tests (REPORTED).**
Summed test time divided by wall time is 1.99 to 2.00 on 50 macOS legs (136.8 to 213.9 min), 3.78 on 3 macOS legs (81.4
to 86.1 min) and 2.94 to 2.98 on 60 ubuntu legs (59.2 to 115.0 min): 113 legs, 9 ci runs and 12 nightlies, 2026-12-10 to
12-23. node --test runs cores - 1 files at once, so the legs drew machines with 3 or 5 cores; the core counts are
INFERRED, no log prints them. Rule: before a macOS time is called a regression, divide the summed test time by the wall
time. research-ci-time.yml (started by hand) prints the core count and measures 3 files at once on 3 cores; its reading
is fixed in its header (Q-N1214-CITIME (a)). Result: #267. Tier: REPORTED. Evidence (local, untracked):
`.handoff/w1223/ci-1223/evidence/nightly/parallel.tsv`.

**#264 nightly: a cancelled leg can mean "GitHub had no machine"; the job `verdict` says which (Q-W1223-NORUNNER (a)).**
Census of the 17 nightly runs 2026-12-08 .. 12-24 (jobs API, read 2026-12-24): 8 runs had one or two macOS legs without
a runner (48094377944, 48367569056, 49682893080, 49832179004, 50036897093, 51047756165, 51321132606, 51575548720), 3 had
a failed test (48873641538, 49151017096, 50611581467), 6 were green. Signature: conclusion `cancelled` AND 0 steps AND
an empty runner_name, all three. The time is NO signature: seven of these runs gave up after 15 min 01 s to 15 min 04 s,
48367569056 after 2 h 58 min. A leg cancelled by hand before it got a machine has the same signature. (b)
`needs.test.result` is one word for the whole matrix and can not tell the legs apart. (c) All legs without a runner =
exit 1: nothing was tested (not part of the ruling; fail closed). Not seen yet: the job on GitHub itself. Tier:
DETERMINISTIC (`test/nightly-verdict.test.mjs`, replayed job lists); the census is REPORTED. Evidence (local,
untracked): `.handoff/w1225/fixes-1224/verdict/evidence/api/`.

**#267 CI: 3 test files at a time on macOS DECLINED; the macOS legs run in two halves instead.** At 8ae775b (8560 tests)
a whole macOS job took 185 to 224 min of its 240 min limit (runs 51705534381, 51705543028, 51778378187; 5 jobs). The
experiment of research-ci-time.yml (run 51888960243, 3 cores, node 26, 3 files at a time instead of node's default 2) was
green with all three slots full (factor 2.96) and still took 209.6 min for `npm test`: the sum of the file times rose to
619.4 min, against about twice the wall time (360 to 440 min) of the 2-slot jobs. The tests compete for the cores. One
sample on a shared host. Instead: `matrix.part` with node's --test-shard (every second file of the sorted list), two jobs
per macOS leg, ubuntu whole. What a split must not do is lose files in silence: `test/ci-parts.test.mjs` fails when a part
has no job. Cost: 8 macOS jobs per push instead of 4, so more jobs that can find no machine (#264). The halves are not
balanced by time and shift when a file is added; simulated with the file times above the longer one is about 105 to 130
min (an estimate). What would re-open: a runner with more cores, or halves past 192 min. Tier: the gate DETERMINISTIC, the
times REPORTED. Evidence (local, untracked): `.handoff/w1225/ci-time-51888960243/`.

**#275 CI: the ubuntu legs run in two halves too (#267 had left them whole).** The 1.9.0 commit (a3caee3, 9326 tests)
ran twice, as the push of main and of the tag (runs 52181835639 and 52181844067). Wall minutes of a whole ubuntu job:
node 22 171 and 109, node 24 137 and 100, node 26 126 and 114, node 26.8.2 96 and 155, with a limit of 180 and a watch
line of 144. The same commit moved by up to 62 min between the two runs, so one green run says little about the margin.
Now `matrix.part` is 1/2 and 2/2 on both systems: 16 jobs per push instead of 12, 8 per night instead of 6, and no more
macOS jobs than before (the ones that wait for a machine, #264). The steps beside `npm test` (self-tests, the mawk rows,
ShellCheck) run in both halves, as on macOS. Rule: a leg past its watch line is split before the next push that adds
tests, not after the first cancelled job. The halves are uneven (macOS at a3caee3: part 1/2 84 to 92 min where read,
part 2/2 127 to 179 of 240) and are not measured on ubuntu yet. What would re-open: a half past its watch line. Tier:
the gate (`test/ci-parts.test.mjs`) DETERMINISTIC, the times REPORTED.

**#281 ic-diff --report: one driver, one line per logged IC site (FEATURE; Q-ICM-REPORT (a), maintainer).** (a) Rule:
`OK` only when every fn has at least one site with a state other than X and all runs agree; else `NO-VERDICT`; never
exit 1. No threshold and no "bad state" verdict: a megamorphic site is a result. (b) Fail closed: a state letter without
a word, a place that does not split into file, line and column, or a failing awk / sort / cut ends the run with exit 2
before the fn's OK line is printed; the list is made by a plain assignment, because `local rows=$(...)` hides the exit
code (control: that form printed OK with an empty list). (c) TRAP: a new global name in a bash tool can change what the
measured program sees. bash keeps the export flag of a name it assigns, so with `MODE=production` exported the first
build passed `MODE=diff` to every driver run, also without `--report`, while all output stayed byte-identical: the
parity rows could not see it. The new names are IC_*, and an outer test exports the four plain names. Other tools assign
plain names too: MODE in deopt-diff, code-size-diff, ir-diff and bytecode-budget, OUT, RUNS and REPORT in nearly every
tool; read in their source, not measured (OPEN; ruled 2026-12-31: every such name in every tool, in a unit of its own).
(d) LIMITS, all in -h: only logged sites are listed; two reads of one name on one variable in one function can share one
feedback slot (one FBV index in --print-bytecode, v26.8.2) and only the read that missed logs, so 400 reads of 40 names
gave 40 lines and a line can show an older state than its slot has (seen on v26.8.2 by qa); all functions of one name
share one list, so a cold twin is not named; two files of one base name look alike. (e) Declined: a guard for a raw TAB
in a script name (it would shift the record's fields); V8 writes `\x09` (seen on v26.8.2 and v27 alpha), so only a
hand-written log holds one. Tier: DETERMINISTIC (RP1-RP15, 22 mutants, 9 outer tests). The 3 mock cases run real nodes,
outside npm test. A verdict on a user driver is STATISTICAL. Evidence (local, untracked):
`.handoff/w1230/icd-report/evidence/`.

**#282 inlining-budget-diff: a name over 30 bytes whose 31st byte is a blank is read whole (FIX, verdict-affecting;
Q-IBD-30GO (a), maintainer 2026-12-27: in its own unit).** 2026-12-31, one darwin-arm64 host plus one Linux VM (Ubuntu
arm64, gawk 5.3.2 and mawk 1.3.4), exit codes and text only. Closes part of limit (d) of #270. (a) Mechanism: V8 15.6
prints the callee of a Maglev INLINE / SKIP line in a column 30 bytes wide; a longer name runs on. With a blank as its
31st byte the line looked like a short name and a reason. Measured on 2b41164a (1.9.0) with v27.0.0-alpha.0.1.0 and
--maglev-non-eager-inlining, for --fn names of 1, 29 and 30 bytes: only the look-alike runs, exit 0 (right: 2); only the
look-alike changes, exit 1 (right: 0). (b) Measured first: V8 writes `ESC[0m` `ESC[96m` NAME `ESC[0m`, a blank, REASON,
`ESC[0m`. The padding goes up to 30 bytes, not characters; a longer name gets none. 5,614 stored lines and all live
lines of names without an ESC or a line break have that form, also in a pipe, a file, a terminal, with NO_COLOR,
FORCE_COLOR and TERM=dumb. Stored V8 15.6 lines without it: a line break in the name (49), cut by a worker thread (27),
taken with --no-log-colour (42), Turbolev (61), no [ML:n] in front (14, read the same). (c) Rule: the name is read up to
its closing code only when the raw line is exactly that form; every other line is read as before. (d) Left open here, a
wrong verdict: a line without the codes (a driver that calls v8.setFlagsFromString("--no-log-colour"); the tool refuses
that flag in --v8-flags), with more of them (an ESC in the name) or cut by another thread's output still reads as its
first 30 bytes. In the review, 33 to 81 of about 3,000 such lines per run (5 workers, --concurrent) were cut that way;
each of those runs ended in exit 2 because of other cut lines. `-h` names all three, and the line break in a name that
--concurrent does not check. The ruling says NO-VERDICT there; done in #283. (e) Not changed: a 31st byte that is not a
blank is still exit 2 (Q-FV1-LONGNAME); they are read since #283. (f) A name over 30 bytes that is a --fn name and
blanks is now told apart; with both names in the column the run is still refused (exit 2), on purpose. (g) TRAP: a name
can hold `ESC[0m` and a blank itself, so the first closing code is not always the end of the name. The rule compares the
whole rest of the line. (h) TRAP: the self-test's `cl` column rows have no colour codes at all. They passed while the
codes were never looked at; rows about V8's bytes need V8's bytes. Tier: DETERMINISTIC (`--self-test`,
`test/ibd-30go.test.mjs`, 11 mutants in `test/inlining-budget-diff.test.mjs`). Evidence (local, untracked):
`.handoff/w1230/ibd-30go/`.

**#283 inlining-budget-diff: every callee name over 30 bytes is read whole, and an INLINE / SKIP line that is not
exactly V8's own is NO-VERDICT (FIX, verdict-affecting; Q-IBD-LONGNAME-READ (a), maintainer 2026-12-31; replaces
Q-FV1-LONGNAME).** 2026-12-31, one darwin-arm64 host plus one Linux VM (Ubuntu arm64, gawk 5.3.2 and mawk 1.3.4), exit
codes and text only. Closes (d) and (e) of #282. (a) Rule: the raw line must be V8's whole frame (kind, `ESC[0m`,
`ESC[96m`, a field of 30 bytes or more, `ESC[0m`, a blank, the reason, `ESC[0m`); any other line that starts INLINE /
SKIP is exit 3 of the normalizer = exit 2. (b) Measured before it was built, because a refusal can hit ordinary runs:
156,169 stored text files were searched with the tool's own column test (not by a colour code), and the old and the new
normalizer ran on all 1,731 files with such a line or from a live node 27 run. 48 of 48 ordinary live runs: same. v22,
v24 and v26 print no such line. 36 files go from 0 to 3: colours off (9), an ESC in the name (7), a line break in the
name (18), a terminal recording with CR line ends (2). 84 go from 3 to 0. Runs with worker threads that tear lines were
exit 3 before (24 of 24). (c) TRAP, found by the planner: WHOLE_AWK, the check for names that stand in for V8's own
lines, had its own column test (byte 38 a blank). With long names readable, a forged frame with a long name outside
every compile record would have passed as clean; the exit 3 behind it had hidden that. A prototype that swaps only one
of two readers of a line does not show it. (d) Kept on purpose: `X ` (31 bytes) whole and X in the column is exit 4,
also for a long --fn name. (e) Not detected: text without a line break that another thread writes into the name or the
reason (`-h`). (f) A colour-code filter is a biased sample: the earlier "5,614 of 5,614" lines had been picked by a
colour code. Tier: DETERMINISTIC (`--self-test`, `test/ibd-longname.test.mjs`, 28 mutants of both units in
`test/inlining-budget-diff.test.mjs`). Evidence (local, untracked): `.handoff/w1230/ibd-longname/`.

**#284 allocation-diff --d8: d8 runs timers after the last script, so a second window can run after the tool's fence
(CLOSED by a refusal).** fence.js is the last script on d8's command line, but a setTimeout callback runs after it. A
driver with a first window at once and a second one in a timer was read only up to the first. d8's own counter and the
trace both hold the late GCs, so comparing them does not see it: ZERO, exit 0, with 8 young GCs in the second window (d8
15.7.37). Rule: a count check proves that no line was lost, not that every window was read; a marker after the fence is
a refusal. Ruled by the maintainer 2026-12-31. Tier: DETERMINISTIC. Evidence (local, untracked):
.handoff/w1230/d8-g1b/reviews/REVIEW-B1a.md (B1), REVIEW-B1a-fix.md (ten ways round the rule, all refused).

**#285 allocation-diff --d8: the counter covers the main isolate, the trace covers all of them (OPEN limit,
documented).** c:V8.GCScavenger.ScavengeMain does not count a Worker's scavenges, --trace-gc prints them. A Worker that
allocates gives C < W and is refused. But when lines of the main isolate are lost and a Worker adds exactly as many, C =
W and the run passes; seen once with a driver built for it, no false ZERO found. Kept as limit 7 ("Not tested: a
Worker"). Tier: REPORTED. Evidence (local, untracked): .handoff/w1230/d8-g1b/reviews/REVIEW-B1a.md N1.

---

## D. Test-gate lessons

**#46 TIMEOUT-NAMED B0 (burst 40).** A cap-killed child failed as a bare `null !== 0` or passed as a green mutant
row. Fix: shared `capSync` / `armCap` / `noTimeout` in `test/spawn-cap.mjs`; "timed out after <cap> ms". Evidence:
3ca5e79; CHANGELOG "TIMEOUT-NAMED B0" line 561.

**#47 dd base() re-ran 59 x 360 s on a timeout (burst 41, r1 REJECT FAIL-OPEN).** The timeout was not surfaced by
name; fix `BASE_ERR` on timeout, r2 APPROVED. Merged in dd-stage: M-nocheck and M-goonly PASSED on a timed-out run in
the old code; closed via `capSync` / `armCap` in withCase, A5, selfRun. Evidence: CHANGELOG "TIMEOUT-NAMED b41 dds"
line 574; HISTORY b41 (local, untracked).

**#48 bbsb M-stage-chk-off PASSED on a timeout.** Fix: `runOn` / `stRun` via `capSync`. Evidence: CHANGELOG
"TIMEOUT-NAMED b41 bbsb" line 576.

**#49 allocation-diff: `-h` revert row and 15 of 16 refusal revert rows PASSED on a timeout; a spawn error hung 10
min.** Fix: `capErr` guard; a spawn `'error'` fails by name. Evidence: CHANGELOG "TIMEOUT-NAMED b41 alloc" line 579.

**#50 v8flags and nul-awk (burst 41).** An assumed-SIGTERM fallback could pass a hung run (fallback and local
capped / spawnOk helpers removed; Q-TN2 = A), and a racing timed-out awk probe could pass (`whichOn` / `probeAwk`
via `capSync`). Evidence: CHANGELOG "TIMEOUT-NAMED b41 v8f" 585, "b41 nul-awk" 587.

**#51 Matcher accepted one capSync failure form only (bursts 40-41, three lanes).** Three reviewers independently
found the same fail-open: the matcher must reject timeout AND spawn error. The census (S5) first came back REJECT:
the sleep exemption was FAIL-OPEN and the `ps` re-probe flaked; r2 APPROVED with S5 census and teeth. Evidence:
HISTORY b40 and b41 (local, untracked).

**#52 Row-12 SIGKILL escalation passed (burst 40, B2).** Pre-existing FAIL-OPEN on escalation plus a ROOT leak in r1;
r2 APPROVED. Evidence: HISTORY b40 (local, untracked).

**#53 Gate teeth must survive every mutant (burst 14, G3 B1r2).** The second engine REJECT (DESIGN): gate teeth were
missing for 6 mutants; hard stop, parked. Also the burst 29 reviewer-run overlay test (pids 11656 / 11934) could not
be killed (kill refused by the classifier); it ended on its own, no rule recorded. Evidence: HISTORY b14, b29 (local,
untracked).

**#54 NUL-defense mutants need a host-probed shim.** The mutants (deopt-diff T1-tr-replaced-by-cat, Rf-tr-after-awk;
allocation-diff M10) probe the host awk and, when NUL-clean, run under `test/nul-awk.mjs`, a PATH shim awk that cuts
each record at its first NUL as BSD awk does (maintainer ruling Q-CI-5). Evidence: CHANGELOG "CI on Linux" line 430-
436; `test/nul-awk.mjs`.

**#55 `npm test` copies need `.git` (burst 38).** The first CI-view copy lacked `.git`: about 170 history rows
skipped (1574 tests run). Rule: private copies include `.git`, excluding only `.handoff` and `.DS_Store`. Evidence:
HISTORY b38 (local, untracked); memory `npmtest-copy-needs-git`.

**#56 Deterministic-tier test that "died" at 193 s with no failing subtest (burst 19).** `ic-diff.test` died; not
reproduced in 4 runs; cause not recorded. Rule: in the DETERMINISTIC tier this is a test bug, never "re-run it".
Related, burst 27: a test file died silently (OOM and timeouts ruled out; cause OPEN); the spec reporter hides the
signal and sync files buffer events, so a death-reporter plus death-signature gate (7 tests) was added. Evidence:
HISTORY b19, b27; `.handoff/evidence/b27/u2-file-death-investigation.md` (local, untracked); CHANGELOG lines 663-670.

**#78 npm exports NODE into test children; a PATH-resolved fake node passes under `node --test` (b55).** The roots
default `--node` to `$NODE`, which npm sets for its scripts, so a row that puts a fake `node` first on PATH ran the
real node under `npm test` and failed only there (test/ext-audit-inl.test.mjs:285, T-U1, `PATH=bin:`). Rule: a test's cleanEnv for a root
drops `NODE` (its cleanEnv is at test/ext-audit-inl.test.mjs:57); run each new row under both `node --test` and
`npm test`.

**#87 G0: two test-gate lessons.** (a) A lib change that adds a fallback path can make old mutants verdict-equivalent:
after the inode sweep, `--icase-pathspecs` and `:(literal)` both read the old fixtures the same (the sweep finds the
file by inode), and the X1d hard link was refused as "git-tracked" before the check it pinned. Retarget each row to
what still differs (the git spawn count for `--icase-pathspecs`; a glob-named file that is a hard link of a tracked
file for `:(literal)`; the hard link in a subdirectory with the tracked file above --before's directory, outside the
sweep, for X1d) rather than delete it, and say in the row which part is now only a parity control. (b) A unit that
touches lib/ runs the FULL suite before its first review: G0 went two review rounds without one, and the posix line's
alias regression (#86 d) showed only at the first full `npm test`. Evidence: `.handoff/evidence/REVIEW-b59-g0-r3.md`
(local, untracked).

---

**#91 G1: defects and gate lessons the unit caught.** (a) A deterministic row asserting "3 of 3 OVER" on a driver that
holds a pipe went red once under full-suite load: a torn record gives NO-VERDICT, which is correct, so the row now
asserts the run is never WITHIN (measured once; the old root is red on the loosened row). (b) Reviewer r1 blocker 2:
five mutants of precedence and anchoring contracts survived every file (append hiding the driver exit, append hiding a
tool failure, append / node order swapped in base_list, the baseline checks moved above `n == 0`, `*"$fn"*`
unanchored); each got a pin row and a MUT control asserting the specific wrong text and the absence of the right one.
(c) r1 blocker 3: the newline refusal checked the given arguments only; a relative DRIVER or --out from a cwd with a
newline in its name forged a column-1 `VERDICT SAME` (T1.4 missed that route); the refusal now also covers
`$PWD` (see #116). (d) bash 3.2 counts `ulimit -f` in 1024-byte blocks outside posix mode (a limit is not in
bytes). (e) A redirect-open
failure leaks past a `2>/dev/null` written after it on the same command (redirects apply left to right); the code
wraps the append in a brace group, `{ ...; } 2>/dev/null`. (f) `set -e` is cleared inside `$( )`, so every probe step
is guarded by hand with `||`. (g) r1 blocker 1: a row titled "local only" must skip itself under CI=true; its skip
clause tests CI_STRICT, or it runs on all legs. Evidence: `.handoff/evidence/REVIEW-b60-g1-r1.md`,
`REVIEW-b60-g1-r1b.md`; for (a) also `.handoff/evidence/NPMTEST-b60-g1.txt` (the pre-review run, rc 1, the one red
row) (local, untracked).

---

**#94 G2: defects and gate lessons the unit caught.** (a) Review r1 REJECTED (1 DESIGN + 2 LITERAL), one fix round
under the maintainer's waiver (Q-B61-WAIVE of the design-REJECT stop rule; a second REJECT would have parked the
unit); r2 APPROVED. (b) Two torn forms gave a wrong SAME on 114324af: a torn head followed on the same line by a whole
bailout of another function (the greedy `.*` matched it), and a torn head glued after a real `[bailout end. ..` prefix
(the glue rule's line-start exclusion skipped it); fixed by Q-B61-DD-TORN2 with the reviewer's text. The orchestrator's
by-reading assumption "only the main thread prints bailouts" was challenged by the reviewer's argument (not reproduced): V8 flags are process-wide
and a Worker isolate prints its own bailouts to the shared fd 1 in several PrintF calls; ARGUED from V8's printing,
NOT reproduced on real node. (c) The planner's widened-index A5 mutant was verdict-equivalent (the `[compiling method ` guard still keeps the
`[marking` line out, so widening the index alone changes nothing); only the whole-condition mutant is a tooth, and the
guard-only mutant is equivalent too (the `[marking` line has no `, mode: `): a mutant needs a row that can tell it apart before it counts. (d) audit-g2 A8
copied its drivers from the gitignored `audit/` tree: it passed locally and would die ENOENT on CI; a test never reads
an untracked path, the drivers are now string constants. (e) The drop-`$old` trap mutant survived r1: chaining the
fail-closed trap needs its own must-fail row (A3's stderr / single-VERDICT assertions and a3-noold). (f) The first full
`npm test` caught final-trap's deopt-diff raw `exit 0` census (18 -> 19): any new `exit 0` text in a root moves it;
that run (pre-review, private copy with .git, root 114324af, host PRELIMINARY, load1 6.44 -> 5.91): 2664 tests, 2655
pass, 1 fail, 8 skip, the one fail that census. (g) A SIGTERM during a run now ends `unexpected error (exit 143)`
(bash 3.2; bash 5 prints `(exit 0)`, see #106; superseded b70, #117: `interrupted (SIGTERM)`) where the before build printed `(exit 0)`; on bash 3.2 the trap's
`(exit $st_rc)` subshell also prints a cosmetic
`Terminated: 15 ( exit $st_rc )` (or `Hangup: 1`) line to stderr (reviewer r1: exit code and the single VERDICT line
are right). (h) Leads checked, no change: `grep -c ... || true` at the count sites feeds printed counts only; the
verdict is the d_ms comparison, so a grep exit 2 can blank a printed count and never move a verdict (by reading).
Evidence: `.handoff/evidence/REVIEW-b61-g2-r1.md`, `REVIEW-b61-g2-r2.md`, `NPMTEST-b61-g2-prereview.txt` (local,
untracked).

**#97 G5: defects and gate lessons the unit caught.** (a) 5a review r1 REJECTED (1 LITERAL): the comment-stripping
import check had branches with no row; three reviewer mutants survived the full self-test (block comments not stripped,
the `import|from|require` prefix test dropped, a block comment that never spans lines). Fix: fixture lines for each. (b)
Re-review r2 REJECTED (1 LITERAL): the 3-line block-comment fixture let alt5 (a block comment ends after its first inner
line) survive, so a JSDoc example naming the import would have passed. The maintainer waived the second-REJECT stop once
(Q-B62-WAIVE); the fixture became a 4-line JSDoc block plus the MUTANTS row driver-import-block-ends-at-eol; r3 APPROVED
with six reviewer mutants each red on the comment row only. Lesson: a multi-line construct needs a fixture longer than
the shortest mutant that ends it early. (c) 5b: the first TEAR rule ("an empty header name is torn") turned 10 of bb's
23 real fixture pairs into `?`, because V8 prints an anonymous function's header as `function: (0x...`; found by B2b
against the real fixtures, amended by Q-B62-TEAR2 (strict record shape, anonymous allowed) and pinned by an
anonymous-header control row; 1 of 18 real attempts under the first fix still read `3,50 -> 3`. (d) 5b review r1
REJECTED (2 DESIGN): addr() erased a `0x` after a non-ASCII identifier byte under LC_ALL=C (a wrong SAME for names
differing only there), fixed by Q-B62-ADDR; and the tear residual was wider than Q-B62-TEAR2 said (Q-B62-TEAR3 reworded
it, #98 a). One fix round under Q-B62-WAIVE2 (plus the NITs: DONE_AWK anchored on the function and tier, "no completed
<tier> compile of it", a stale TODO comment); r2 APPROVED. (e) Lesson: a ruling's stated residual is a claim to measure
-- the reviewer's BSD awk repro found cases the ruling text missed. (f) The 5a pre-review `npm test` caught one fail,
the deopt-diff-boundary teeth-parity pin on the ibd root (moved by G5), re-pinned with the frozen copy. (g) The 5b
pre-review `npm test` had 2 fails: the A5 real held-pipe row and its 7c91d1c twin hit the 180000 ms attempt cap (191 s
and 291 s rows) under full-suite parallelism; both failed by the cap, not by an assertion (reviewer r2 saw 26 spawn-cap
fails at load1 ~30, no assertion failures). The final tree run (after Q-B62-A5 made the A5 pair opt-in,
`LITEUTILS_REAL_HOLD=1`, never in `npm test`, and Q-B62-A8 did the same for G2's audit-g2 A8, which ran over its 150 s
cap in 2 of 3 full runs on this tree; its cause is UNEXPLAINED (run 3 began on a quiet host, load1 1.41; dd root
2ce1d32e is unchanged by G5; alone it passes in 20 s): the opt-in takes it out of `npm test`, it does not clear it):
2823 tests, 2811 pass, 0 fail, 12 skip (private copy with .git, quiet lock, host QUIET); alone with the opt-in, audit-g2
37 pass and audit-g5 72 pass, 1 skip (the CI-only TIERS row). Lesson (the A5 pair, whose rows were over the cap inside
the full suite but pass alone): a real-node race row inside `npm test` is a timing gate in the DETERMINISTIC tier. (h)
The ext-audit-inl N1 `probe tr->cat` mutant became verdict-equivalent for a NUL in a header (the cut header is no longer
whole, `?` either way); a second fixture with a NUL inside a length line (`Bytecode length: 7\0 77`; tr gives `?`, cat
gives 7) restores the tooth. (i) Mutants confirmed equivalent by reviewer r2 (rc 0, no tooth: drop the line-start
context, drop `(`, revert DONE_AWK). (j) A shared lib change moves two roots at once: lib/v8probe.sh moved bb and ibd,
so the parity pins and mutant anchors of both were re-swept (the shared-fragment lesson). Evidence:
`.handoff/evidence/REVIEW-b62-g5a-r1.md` .. `-r3.md`, `REVIEW-b62-g5b-r1.md`, `-r2.md`, `NPMTEST-b62-g5a-prereview.txt`,
`NPMTEST-b62-g5b-prereview.txt` (local, untracked).

**#100 G3: defects and gate lessons the unit caught.** (a) Review r1 REJECTED (1 LITERAL, test-only): the audit-g3
A10 row capped the 83-row self-test (~60 script spawns) at 170000 ms; at load 32-35 it timed out on BOTH builds (head
170457 ms, frozen 171193 ms), so it flaked on the head and on the old root went red from the timeout, not from 79 vs 83
(law 8). Fix: cap 600000 (as test/allocation-diff.test.mjs); A3 `--runs 2` -> 3 (the assertion says 3 x A1); new A5b.
r2 APPROVED (full file 18/18 at load 13-24, A10 self-test 36.3 s against the 600 s cap). (b) R26 "resolved path"
had no row that fails when it breaks: mutant MA (`[[ "$NODE_RES" != *=* ]]`) passed self-test 82 and audit-g3 A5 (both
absolute paths); A5b closes it (relative `--node` in an `a=b` cwd; MA red). MA is verdict-equivalent (both give exit 2,
different text). (c) A literal pretenuring teeth row is a fact about V8 14.6 (node v26.8.2): the mutant twin gates on
node major 26 (any 26.x, e.g. CI's floating 26 leg, unmeasured there; measured on v26.8.2 only) and skips on other
majors, so a green skip elsewhere proves nothing about the pin; CI has to carry it (law 6). (d) Rows 1-79 stayed
byte-identical except A14's label (row 15), so a row-count move (79 -> 83) is checked by parity against the frozen
vectors, not by the count.

**#103 G4: defects and gate lessons the unit caught.** (a) Review r1 REJECTED (1 LITERAL, gate teeth), one fix round;
r2 APPROVED. The -h line promises every `%` is doubled, but every R13 vector held one `%p`; `rd=${rd/\%/%%}` (first
only) and `rd=${rd//%p/%%p}` survived (self-test 81 ok, audit-g4 A1 6/6 on fake and real node) and gave NO-VERDICT on
the real node with a relative TMPDIR `../t%p%t%%` from a symlinked cwd. Lesson: a gate for an all-occurrences contract
needs a vector with several `%` and a mutant per partial slip; fixed by `o%pz%%q` at four sites in row 77,
M-pct-first and M-pct-p, and audit-g4 A1 `o%pz%t%%q` / `t%p%t%%`. Reviewer r2's extra mutants (the pairs
`${rd//%%/%%%%}` and the triple `${rd//%/%%%}`) were caught by the new rows (77, 78). (b) The helper's first audit-g4
`verdict()` read stdout only; a refusal prints VERDICT on stderr, so 6 rows failed falsely. The orchestrator's run on
the new root caught it before review: a verdict helper reads both streams (a refusal is the common case in a refusal
gate). (c) Equivalent mutants the reviewer found: the R6 arm moved last (no other arm matches), and `cd -P` / `pwd -P`
for IC_ABS (both name the same dir; no row or contract pins logical vs physical spelling); a mutant counts only when a
row can tell it apart. (d) Review NIT (fixed): the M-pct-parent description said "cd then reads the doubled dir"; it
is the parent glob that reads it. (e) FILLERS #4 "two ic mutants survive": no source found by a scout or the planner;
the nearest lead (M-walk-dot / M-walk-x) is already killed by ext-audit N34 / N35. Recorded, no row planned. (f) A5's
retention runs 12 cycles, not the planned 20 (r2 ruling): a leak on these fake-node, signal-free paths shows in cycle
0 or never, and the must-fail control keeps its own 3. Open test-label NITs for FILLERS (r2, test-only): audit-g4 :173
label says `o%pz` but its body checks no argv; :204 still says `--out o%pz` (fix the label or add
`cnt(c.lfs(), (p) => p.includes('o%pz%t%%q')) === 4` to the OLD twin); :171 `/^o\d+z$/` can never fire (drop it or
the "no <d>/o<digits>z" in the :165 label); :35 a timing comment with no provenance (mark PRELIMINARY or remove);
test/ic-diff.test.mjs:462 comment credits mut-b1 for all 9 mutants. Evidence: .handoff/lanes/g4/evidence/
REVIEW-b64-g4-r1.md, REVIEW-b64-g4-r2.md (local, untracked).

**#108 G5c: defects and gate lessons the unit caught.** (a) The MUTANT `v8fl-check-after-mkdir` matched 0 times
(before B2 re-anchored it) once the task-1 --v8-flags block sat between `v8fl_check` and `mkdir`: a mutant whose
anchor matches nothing went red as a stale anchor (B1: 1 of its 3 red tests, a test-owned fix by the next batch).
Fix: anchor on v8fl_check + the task-1 block (sliced from the root text) + mkdir, moved as one adjacent run; red
evidence got 2|1|present (want absent). Lesson: a new block between two anchored lines breaks every mutant anchored
across them; run the mutant table after each source hunk. (b) The dropped-`$` mutant of `/@TF(-OSR)?(#[0-9]+)?$/`
SURVIVES every committed row: it can only misread a function named like `x@TF`, giving a false NO-VERDICT (fails
closed); not fixed, FILLER (#109 b). Lesson: a survivor is recorded with its direction (here fail closed), never
silently accepted. (c) Decision (coder, plan silent): the tl_* rules are PREPENDED to LIMITS_AWK, not appended: the
limit rules `next` past their own header lines, so appended rules never see the max-* header that must close a
Turbolev section (a default token would bleed into the next flag). Related: a default token counts only for its own
flag, and a header line containing `default:` is not its default line. (d) Fake node lists --turbolev and
--turbolev-future default off, so every older row still reads Turbolev off; the on case uses a sed copy with
`default: --turbolev`. (e) The PARITY pin (deopt-diff-boundary.test.mjs:603 and the fillers-final copy) moved
74c2fcb5 -> e297d240 (one line of that file; the fillers-final copy was red too, B1 557 / 558). (f) Reviewer r1
APPROVED, no blockers; every plan mutant is killed by a committed test except the `$` drop. Review shas: src
61a570cb, root e297d240, ibd test 08cbf657, deopt-diff-boundary 1fc4ee68, audit-g5 4be52244 (then a comment-only
fix). Test of the gate, per law 6: every one of the 11 gate rows fails on 7c91d1c.

**#110 b66 IC24: test-gate lessons (ic-diff on node 22 / 24; Q-B66-IC24, Q-B66-G4REAL, Q-B66-G4TWIN).** (a) A
real-node oracle written on one V8 (14.x) went red on the supported 22 / 24 (CI run 42850759205: audit-g4 A1 real
:204 and A2 real :243 rc 2 `code kind outside the allowlist: Builtin,2`, 4 legs; node 26 green). Rule: a real-node row
states the V8 it holds for and asserts the known-limit verdict elsewhere (A1 / A2 real now: rc 0 SAME on V8 14.x, else
rc 2 NO-VERDICT). (b) FOUND by the Fable 5.2 cross-check: test/env-strip.test.mjs:270 (E3) and :305 (E5) hand ic-diff a
real trace on every leg but assert only the env strip, so the 22 / 24 NO-VERDICT passed through them silently; a row
that runs a tool on a real node and asserts nothing about the verdict hides a platform limit. (c) A skip justified by an
unmeasured premise ("passes for the wrong reason") was false: the r1 review measured the old twin's reason (`no IC
log`, before any code-kind check) and the skip became an assertion with teeth (Q-B66-G4TWIN: twins run on every V8,
assert rc 2 NO-VERDICT and 'no IC log'). Lesson: measure a reason before writing it into a skip. (d) Tripwire, by
design: `V8_14 = /^14\./`; a node whose V8 major is not 14 but whose code-kind numbering still matches 14.x would make the fix rows red,
the signal to re-measure the table. Measured (node 26.8.2, V8 14.6): V8_14=false -> A1 / A2 real red; off-14
emulation -> 4/4 real rows pass; twins at the cut fix root -> red on 'no IC log'. Roots: ic-diff.sh 50a6fc34 ->
ea9f4f70, src f1568ac8 -> f8ef611a. Evidence: `.handoff/RULINGS-b66-ic.md`, `.handoff/evidence/b66-ic/` (local,
untracked).

**#114 b67 G-XS: a rule change breaks the sibling rows that relied on the old rule.** Last-wins became given-twice in
ibd, and test/ibd-u2.test.mjs F8 / F14 and the ibd self-test refusal() helper had relied on the old rule and went red.
Rule: a targeted test list must include every file that runs the changed root (test/ibd-u2.test.mjs, and the
test/deopt-diff-boundary.test.mjs parity pin of the ibd root), not only the new gate. The old self-test last line (`all
checks passed`) was also re-anchored in test/inlining-budget-diff.test.mjs, test/bytecode-budget.test.mjs and
test/bytecode-budget-stage-boundary.test.mjs. See #113. Instance b74 (#121 (c), F-C): a fix that extends a shared source line breaks the sibling test whose injection anchor pinned the whole line: test/audit-sig.test.mjs PSUB_ANCHOR (ic-diff) matched the whole ic defaults line that the OUT_NAMES fix extended; only the stop-gate full npm test caught it (audit-sig PSUB ic red). The anchor now ends at `REPORT=/dev/null` (unique at a line start in the live, aed6684 and c1618a5 roots); likewise ibd-u2 F5's anchor matched 3 lines until narrowed. Rule: an anchor pins the shortest unique prefix, never a whole line that a later fix may extend.

**#132 alloc-per-op TASK 0 probes (b83): two must-fail-control traps, and spec rows masked by an earlier refusal
(TRAP).** TASK 0 (G0) for the 1.1.0 tool; one darwin-arm64 host, node 22.23.5 / 24.22.3 / 26.3.1 / 26.8.2 / 27-alpha
(the three downloaded builds sha256-checked against nodejs.org SHASUMS256.txt, pointer compression 0 on all five);
T0a 15 + T0b 60 + T0c 105 + T0d 45 procs, `quiet-lock run` NOT strict, host noisy (per-job load1 up to 14.53 vs
baseline 2.21): every number PRELIMINARY. Band, retries and fence held (A1 0 flagged windows of 1,260, worst hi ratio 0.28;
A3 retries in windows 0-2 max 5 of 6, 100/100; A4 F1 / F2 / Fnull 45/45). (a) TRAP: a must-fail control that
depends on the data loses its teeth where the data is benign. The A1 mutant "lo x 0.25 must flag a box window",
checked per leg and per cell, flagged 0 windows on 27-alpha at --n 1e6 --sub 1e4, whose box bias read -1.92 B per
sub-window instead of the usual -16 (in band, closer to the truth), so that leg's lo constant read NO VERDICT. Ruled
Q-B83-LOTEETH (a): pool the control per cell across legs; each leg keeps its own lo PASS / FAIL; a synthetic
-0.0040 row stays the data-independent must-fail. (b) TRAP: a fixed self-check limit stricter than the band it
guards. A probe's "empty lane < 8 B/op" check voided a fence record at N 200 / sub 1, where one E21 one-time
old-space write (2,712 B, equal twins) read 13.56 B/op against a band hi of 2,621 B/op. Ruled Q-B83-SELFN (a): the
limit is max(8, 524288 / N + 0.001 x peak), box >= 8 kept. (c) Caught by SPEC review before any code (re-review r2
/ r3): refusal rows masked by an earlier check -- A/B rows refused by the new required --tol before the same-path
check they target; threshold rows exiting at a missing bench path; --tol value rows doubled into the duplicate-flag
refusal; an in-process needEnv listing row masked by needEnv's own gc check; and a NaN fence count passing
`recorded < forced` (fixed: `!(recorded >= forced)`). (d) Found and fixed (fail-open): the CI report's row guard did
not check `truth`, so a missing field gave a NaN error that counted in band (a mutant deleting `truth` read PASS);
now a full row-shape guard, NO VERDICT on a malformed row. Also REPORTED (no trap): the main-thread S2 never sees
Worker allocation (W-alloc main <= 0.0036 B/op while the Worker's own S2 read 16 B/op); W-post reads about 0 B/op on
22.23.5 and 27-alpha; the 'worker' event, diagnostics_channel 'worker_threads' and report.workers detect a live
Worker on 5/5 nodes; ruled Q-B82-WDETECT (c), document only. Lesson: a must-fail control that reads the sample it
guards has no teeth where that sample is benign: keep a data-independent synthetic must-fail, and pool the data
control (per cell across legs) so one benign leg cannot void it; and a self-check must never be stricter than the
band it guards; a refusal row must be reachable with every other input valid and must name its own check. What
would re-open (a) / (b): a CI run in which the pooled control flags 0 box windows in some cell, or an empty-lane
reading above the band hi. Evidence: `.handoff/research/alloc-probe/` PROGRESS.md ("b83 G0"), r6-band.mjs, r6-report.mjs,
r6-workers.mjs, r6-out/ (band, lb, fence, workers, smoke, a6-local-report-r2.txt), ci-draft/; `.handoff/b83/`
review-r2.md, review-r3.md, review-g0.md, RULINGS-b83.md (all local, untracked); research/alloc-probe/ and
.github/workflows/alloc-probe.yml (the dispatch probe, Q-B82-LINUX (a)).

**#133 alloc-per-op engine audit (b88): four measurement traps, and a control row gated behind an earlier control
(TRAP).** Two-model audit (opus claude-opus-5-5, fable claude-fable-5-2, each cross-checked by the other) of the G1
engine at add1189 (Q-M-SPEED); every finding CONFIRMED across models; fix unit S-A38..S-A45. (a) Return-value elision:
a lane that returns what it allocates can be optimized so the allocation never happens and reads 0 B/op PASS. Rule
(Q-XO-RET (a)): refuse a lane whose fn(0) !== undefined, on the cold path; only fn(0) is checked, so a value dropped in
the body (`(i) => { add(A, B); }`) still reads 0 B/op, which is documented. (b) Peeled-iteration constant folding: the
driver's first iteration has a constant index, so index-derived allocation folds away. Rule (Q-APO-DRIVER (a)): the
base is loaded from a module Int32Array inside the driver (`z = B[0]`). Gate E5b: an 8-box index-fed lane reads 127.9872
B/op on the old build against the 128 B/op budget (plan-A1.md E5 (b)). (c) Unread spaces: code_space / trusted_space
(and their large-object spaces) were not in the read set, so allocation there was invisible. Rule (Q-XO-SPACES (a),
Q-APO-XSPACES): count them per slot into the old / large slots; a shrink in any slot re-runs the attempt, never netted.
Reviewer r1 found the cross-slot no-netting guard (`&& D[t] >= 0`) unpinned (mutant `fold-no-target-check` survived all
67 rows); E2f now pins it (review-A.md). (d) Refuse-and-re-run selection bias: refusing a shrinking bracket and
re-running reads a periodic lane as 0 B/op PASS (the snapshot read 160.07 B/op FAIL; the refuse variant read 0
PASS, opus/cross CROSSCHECK.md), which is why "refuse" lost to "count". (e) A must-fail control row gated behind an
earlier control: CI run 44252735142 (add1189, node 22, ubuntu + macos) VOIDed the positive control's window, and
selfCheck judged positive first, so the negative / fence rows never reached their check (#132 family). Rule: each
control is judged on its own, `misses {positive, negative, fence}`; a row keys on its own control's miss and asserts
nothing about the others (E7). Run 44272150406 (3641eba) was 8/8 green. (f) b87 lesson: an oracle token that also
appears elsewhere in the output checks nothing: the G2 usage A1 token '1000' occurs five more times outside its
claimed line, so deleting that line left the row green (b87 review-g2b3.md); pick a token unique to the claimed line.
Lesson: a driver, a read set and a control order are measurement basis, so each change is a re-pin (C-5) and each
control must be reachable alone. What would re-open: a lane read 0 B/op whose truth is above the band, or a control
row green with its claimed check deleted. Evidence (local): `.handoff/RULINGS-engine-audit.md`,
`.handoff/b88/plan-A1.md`, `.handoff/b88/review-A.md`, `audit/2026-11-18-alloc-per-op-engine/` (opus, fable, cross).

**#134 alloc-per-op A4 prep + A2-G2 rung (b89): a fix removed the bias a control fed on; a retry-counted lane;
an optimizer behaviour written as a contract (TRAP).** (a) TRAP (#132 re-open): the S-A39 driver fix removed the old
-16 B per sub-window box bias, so in the A4 dry run (local, node v26.8.2, PRELIMINARY) the box lanes read exactly
16.000 and the pooled "lo x 0.25 must flag a box window" control flagged 0 windows in all 4 cells: lo read NO VERDICT.
Ruled Q-B89-LOTEETH (a) (S-A47): a planted lane `boxskip` (one box skipped per measured bracket, truth 16, reads 16 -
16/SUB) is the pooled data control; it flagged 8 / 9 / 9 / 8 windows per cell and stayed in band at lo; the synthetic
-0.0040 must-fail stays. (b) TRAP (review-U1, DESIGN): the report judged late3's last pre-switch window against truth
0, but its counter counts retried calls, so R re-runs in windows 0..2 move the switch earlier and that window holds 16
x sub x R / n real bytes; 3 re-runs at n1e7 s1e4 would read a false Q-B82-BANDRE. Ruled Q-B89-LATE3W2 (a) (S-A49): judge
that window with the S-A20 allowance hi + 16 x sub x R / n (integer-guarded). (c) Defect caught by review (LITERAL):
the new -h line said a dropped allocation "reads 0 B/op"; a dropped `JSON.parse('[1]')` read 56.0032 B/op, the same as
the storing lane; only escape-analysed drops read 0. Fixed: "may be elided by V8 and then reads 0 B/op". (d) E11's
CI-only [1, 0, 0] (run 44346982861, macos node 24) did not reproduce in 990 local runs; the row now settles (<= 20 rounds
of gc + 5 ms) and still catches LAST = fn; a hold that releases itself inside the settle window is out of its reach.
Lesson: a fix to the measurement basis can silently disarm a control that read the old bias -- re-run every data
control after a basis change and keep a planted, data-independent source of the effect it guards; an oracle for a lane
whose cost depends on its own call count must model the harness's re-run calls; usage text states contracts, never
what the optimizer happens to do. What would re-open (a): a CI leg where boxskip flags 0 windows in a cell. Evidence
(local): `.handoff/b89/` (u1/, review-U1.md, u0/, review-U0.md, u2/, review-U2.md), `.handoff/rejected/b89-U1/`.

**#135 alloc-per-op b90: a stand-in sized below the noise it must beat; controls that test only the fail-closed side
(TRAP).** (a) TRAP (law 6): E9 X5c's negative stand-in subtracted 1024 B per measured bracket (-1.024 B/op per window);
CI run 44436795470 (eb66f8a, ubuntu node v26.13.1) read +0.73376. Measured locally (.handoff/b90/u0/MECH.md,
darwin-arm64, PRELIMINARY): an accepted sandwich can carry a one-off positive r - z1 of up to 253024 B, all in D[1] (old
+ code + trusted) of the measured bracket, new_space unchanged; 0 such events in --no-maglev runs; the CI shape
reproduced on node 27-alpha (3/120). The stand-in could not simply grow: the measured bracket's new_space delta
(~1.8-4.2 KB) must stay >= 0 or sandwich rejects the attempt. Fix: the hook pads every listing (new Array(8192), equal in
z1 / r / z2) and subtracts 16384 B -> -16.384 B/op, a 1635200 B per-window noise margin (6.46x the largest event);
X5C_PAD 0 / pad-on-closing-read mutants turn the row red at its voids assert, never vacuous. (b) Defect caught by review
(LITERAL, twice): the S-A49 controls had no teeth on three sub-clauses (allowance leaking to windows after sw-1; R
summed past sw-1; the integer guard skipping window sw-1 so a NaN limit read PASS); the next round's new
`calls === n + sub x reruns` tie was again tested only on the fail-closed side (calls above the count) and not on
window sw-1. Lesson: a planted stand-in must dominate the largest one-off the harness can accept, by construction,
and its size is bounded by what the engine's own guards let through -- find that bound before choosing a magnitude;
every guard gets a control on its fail-OPEN side and on each boundary window it names. What would re-open (a): a CI
leg where X5c's worst window rises above -lo again. Evidence (local): `.handoff/b90/` (u0/, review-U0.md, u1/,
review-U1.md, review-U1-r2.md).

**#136 alloc-per-op CLI delta audit (b93): a post-run fence that checked a count but not the profiler; per-lane verdicts
outliving a fence miss; a band sized from 1e6 evidence applied at 1e5 (TRAP).** Three-model audit (opus
claude-opus-5-5, fable claude-fable-5-2, neon); every finding confirmed by another model (RULINGS-cli-audit.md). (a) A
lane that replaced `v8.GCProfiler` after selfCheck read PASS exit 0. Rule: `fenceOk` also requires the export to be
the verified one, and every lane verdict is NO VERDICT on a fence miss (text: only a non-VOID gate lane line ends
` (fence)`, A/B text lines carry no label, Q-B93-C14 (a)). A prototype patch, or a swap that is restored, stays
undetectable and is documented (class 3). (b) isFinite was kept only because a prototype-patched `stop()` returning
length Infinity reaches it (law 6). (c) At `--n 100000`, Maglev concurrent-compile finalization landed 330-584 KB
one-off steps in judged windows: clean lanes read up to 5.84 B/op against hi 5.2489, and 2 FAIL verdicts in 150
Maglev-only runs. Rule (Q-CA-BAND (a)): hiFixed doubled below N = 1e6, PRELIMINARY until an 8-leg tally freezes 2 or 4;
the corner `--tol` floor goes from 5.24608 to 10.48896. (d) After a selfCheck miss the floor printed a number; it is
now null. (e) Defect caught by the A1 review (LITERAL): errText read a getter-backed `e.message` twice (TOCTOU: the
second read returned a non-string and `m.startsWith` threw outside the try) -> read once. Known class-3 survivor
M11: main's reject arm is reachable only by a bench that patches `process.stderr.write` (exit 2 either way; probe
`.handoff/b93/a1fix/probes/m11.mjs`). Lesson: a constant frozen on CI evidence binds only the cells that evidence
covered. Re-check every corner before calling it frozen, and a fail-closed exit does not excuse a per-item verdict that
says otherwise. What would re-open (c): a clean judged reading above 2 x 524288 / N on any leg. Evidence (local):
`audit/2026-11-22-alloc-per-op-cli/`, `.handoff/b93/`.

**#137 alloc-per-op: a fixed stand-in against a band edge nearer than the background (TRAP) (b95 / b96 / b97).** (a)
TRAP (law 6): fixb A-B6 oneoff planted a 600000 B step (6 B/op at --n 100000) and expected NO VERDICT with 5.9 < peak
< 10. CI run 45005171470 (macOS, node 26.8.2, n1e5 w3 warm0) read a clean background of 131712 / 454872 / 0 B per
window after the step was removed. A literal re-size cannot work: at --max 0.05 a step kills M-BAND only above 5.30
B/op and stays NO VERDICT only while step + background <= 10.5463, a 5.24 B/op window, narrower than the worst
one-off seen (5.84 B/op, #136 (c)). The #135 lesson applies: "a planted stand-in must dominate the largest one-off the
harness can accept, by construction, and its size is bounded by what the engine's own guards let through -- find that
bound before choosing a magnitude [...]". (b) Fix (Q-B95-AB6F (a)): keep the step; assert hiFixed first; knob peak >
5.9, no upper bound; the expected verdict comes from the row's own peak with hand constants; pin hand(10.54872) ===
'FAIL'. Note (b96 U8): the row passes on 65e500c (the doubled band shipped in 1.1.0); its teeth are b93 SNAP 3fe6d649,
M-BAND, M-HALF and ONEOFF 0-step. (c) Second layer (b97, CI run 45091044522): a rejected sandwich attempt could absorb
the one-off, so the step was not counted every run. U8b made the knob transient and branch-free (60000 B on every
measured bracket of window 1 whose read moved since the previous read), with a no-spawn pin against the old knob;
a VOID row expects NO VERDICT whatever its peak (Q-B96-AB6VOID (a), Q-B97-AB6M2 (a)), and `row.voids` must be an
integer >= 0, never null (review r1, LITERAL). Re-open if the knob misses on a CI leg, or a clean judged reading
exceeds 2 x 524288 / N. Tier DETERMINISTIC (the pins and the spawn row, all in npm test); the CI readings are
REPORTED. Evidence (local, untracked): `.handoff/b96/U8/`, `.handoff/b97/handbacks.md`.

**#139 alloc-per-op: a DETERMINISTIC row resting on a live measurement (TRAP) (b99 / b100 / b101).** (a) TRAP (law 6):
a row that sits in `npm test` as DETERMINISTIC but whose pass needs a clean live reading goes red when the host gives a
selfCheck VOID (NO VERDICT, exit 2) -- a host fact, not a defect. Q-B99-FIXA3 (a) ruled the fixa A3 predicate: accept
a sole selfCheck VOID. (b) Fix (Q-B100-GBSWEEP (a), Q-B100-GBLANE (a); b101 GB-B1): the same predicate on the 4 live
rows whose mutant survives the VOID branch (fixa A1(c), `--lane -x`, cli A3 x2); a sole lane VOID stays red. Pinned by
a pin row per file (PASS and FAIL vectors; must-fail M-PRED). Under FORCE-V (a tool copy whose selfCheck row is forced
to VOID) the measured count of accepted-row VOID diagnostics is 5 (fixa A3 + the 4 rows), not the plan's 6: the plan
counted the cli TASK 3 re-spawn row, which is NOT live (Q-B101-T3RESPAWN (a): its child exits at preload, so no VOID
can reach it; reverted to strict). (c) Residual strict rows (still red on a selfCheck VOID or resting on a measured
point; a later patch may widen them): fixa A1(e), A1(a) / (b) / (d); cli A6 x3, A9 x2, A5, A7 x3, A8 x4 + the SIGKILL
lane, N4, B2 R2, the C-14 fence, C-23; fixb A-B7, boxSize, :302, :315, :333; LB 1-4 (LB 3 / 4 would be vacuous on a
VOID line: floor null, rows []). The cli b87 miss row's `/^positive: /` check (:530) also matches a natural positive
VOID: if the knob silently stopped working, that row could still pass on a VOID host (noted, out of scope). Rule: a
row's tier is its weakest input; list every row that needs a clean live reading; a row stays strict until a later
patch shows its mutant survives the VOID branch (the criterion (b) used to widen the 4 rows). Tier:
DETERMINISTIC (the pins and predicates in npm test). Evidence (local, untracked): `.handoff/b100/PLAN-GB.md`,
`.handoff/archive/1.1.2/b101/GB-B1-review*/`, HISTORY b101.
Note (2026-12-24, ci-1223): the residual strict rows of (c) that spawn the tool in alloc-per-op-cli, -fixa, -fixb, -lb
and -qa-b93 now re-run once on a sole selfCheck VOID (#255). They stay strict: a second VOID is red. Unchanged: cli B2
R2.

**#149 b107 FILLER 74 (b): a one-line mutant that kills under the self-test fake can have no real-node side effect (E5sd, A11).**
The A11 mutant of shape-diff (one line dropped) is killed by the self-test fake, but on a real node it leaks only on
`--v8-options`, which writes nothing: the per-spawn PROBE_ENV `-u` list strips the four names from every trace spawn.
Q-B107-E5SD (a): the env-strip E5sd row drops the Q-ENV `unset NODE_*` line AND the PROBE_ENV `-u` list (two exact-once
edits) on a private root copy, which then leaks (covN >= 1, a compile cache, a warn file) and makes E3's check throw "a
node spawn saw one of the 4 names" (f24ece4). Rule: check a mutant's reach under EACH harness that uses it (fake node
and real node); a mutant that dies in one and is silent in the other proves nothing in the second. Evidence (local,
untracked): f24ece4, `.handoff/b107/RULINGS-b107.md`.

**#152 b108 (e): a twin that a later re-arm shadows is vacuous, and a mktemp signal hold can have no observable tooth (A1o-sd, MKSIG).**
(a) The X2 plan's A1o twin for shape-diff dropped the prologue `sig_arm`; shape-diff re-arms after its own mktemp, so
the twin changed nothing (vacuous); the shipped A1o-sd drops the no-`--out` branch's re-arm instead (the tool then
prints "interrupted (SIG<X>)" 0 times with the driver alive at exit). (b) The MKSIG rows (a PATH mktemp shim signals
the tool during its mktemp) cannot show the hold's tooth: bash runs the trap only after `TMP_DIR=$(mktemp ...)` has
assigned (bash 3.2.57 and 5.3.20), so a hold-drop mutant stays green. Ruled Q-B108-MKSIG-TOOTH (a): the three MKSIG
rows stay as regression pins and the re-delivery drop (interrupted 0 times, 6 driver runs) is the window witness; SPEC
CURRENT records the hold as defense-in-depth with no gate of its own (A19). Rule: run a twin on the real root before
planning on it, and do not claim a tooth for a hold whose only observable effect bash removes. Evidence (local,
untracked): d0e38d6, `.handoff/b108/RULINGS-b108.md`.

**#162 csd-130b G1-B1 review r1 (REJECTED, not landed): narrowing an option check opened a fail-open path, and new fail-closed code shipped with no gate.** Promoting code-size-diff (G1 TASK 2) limited the prelude's empty-`=value` check to the six value options; `--=` (and `--=x`) then fell through to the `--)` end-of-options arm and reached the version probe (`2:1:... cannot probe`), where the frozen prototype and shape-diff refuse `--=` with 0 spawns. Separately, the new chained EXIT trap (hand-off to the prologue trap, signal re-arm after mktemp) passed --self-test 45 / 45 under two reviewer mutants: `CSD_OLD=${3:-}` -> `CSD_OLD=` (an unplanned error then exits 1 = DIFF) and `sig_arm` -> `:` (a SIGTERM is noted, then the run goes on to a verdict); test/audit-sig.test.mjs SIG_NAMES lists the six roots only and no plan task added the seventh. Rule: a refusal that is narrowed keeps a row for every token it stops refusing (`--=` joins P1); a new trap / signal path lands with the batch that owns its must-fail rows, named in the plan, never "the existing gate" when that gate does not list the root. Evidence (local, untracked): `.handoff/csd-130/REVIEW-g1b1-r1.md`, `.handoff/rejected/csd130b-g1b1/`.

**#164 csd-130c G1-B2 r1 and csd-130d G2-B1 r1 (both REJECTED LITERAL, fixed before landing): fail-closed code was added with no row of its own, and the existing rows passed with the arm deleted.** G1-B2 r1: the --fn suffix refusals for `\` and TAB and the suffixed-then-bare duplicate (Q-CSD130-SUFFIX / FNDUP (a)) had no P8 case (mutants RBS / RTAB / RSB survived, B1); the version-probe parser had no garbage control (RPV8 survived, B2); and a `--maglev (` stanza with no default line must read `?` but no case tested it (RNOD survived: it read absent, tiers silently turbo, B3). G2-B1 r1: the `\\` decode and "pctdec never runs on a raw CJS path" had no row (R-BS, R-PCJS survived, B2); the CSD_DBASE `.` / `..`, CSD_DDIR `..` and DEL 0x7F arms had none (R-DBDOT, R-DDOT, R-DEL, B3); and side_check had no fail-closed arm for an unreadable identity result: it took ANY identity-awk output, empty included, as OK (B4, a missing arm, hidden only by a stopgap the next rung deletes). Rule (with #162): every refusal arm, decode arm and fail-closed default lands with its OWN row, proven by a delete-the-arm mutant that turns only that row red; a reviewer hunts for arms with no row, and for inputs with no arm, before judging the rows that exist. Evidence (local, untracked): `.handoff/csd-130/REVIEW-g1b2-r1.md`, `.handoff/csd-130/REVIEW-g2b1-r1.md`; landed in b15ef19 and b88606f.

**#176 A root-change pin sweep that looks only for sha / blob / line-count pins reads "none found" while test TEXT
anchors still pin the root.** ia-140-s11: the C-ROOTSLEEP sweep found no sha or line-count pin, yet census
`[NBW-delay]` (test/import-audit-census.test.mjs) anchored the root's bare watchdog line `    sleep "$TIMEOUT"\n`
through rootCopy, and went red (`anchor matched 0 times, want 1`) when RS-2 rewrote that line; fixed in-unit
(WDOG_LINE constant). Rule: a root change sweeps every test literal that must equal a substring of a CHANGED root line
(rootCopy / mutant old texts / root.tsv), not only sha / blob / count pins; s12 ran it as RS-0e (pattern list +
counts). Tier: process / DETERMINISTIC gate. Evidence (local, untracked): `.handoff/ia-140/rootsleep/CODER-R1.md`,
`.handoff/ia-140/rootsleep/evidence/logs/rs-a1-pins.txt`.

**#181 import-audit mutant runner: a `driver exited 1` kill token a JS syntax break also gives (Q-IA-FM2 (a);
RECHECK2 R1 NIT 1, F-M2).**
Five mutants (M_walk_gget, M_walk_pget, M_walk_g1obs, M_observer, M_events_type) died with a token that a syntax error
in the mutated DRIVER_JS also produces, so the kill could be a broken driver, not the mutant's effect (a toothless
kill). Ruled (a) "Check the driver in the mutant runner": before a mutant's killing row runs, the runner extracts the
mutated copy's DRIVER_JS and runs `node --check` on it; a syntax error is an ERROR that fails the run, so `driver
exited 1` can only be the mutant's effect. The tool's output does not change; the gap is closed in the test, where it
is. Rule: a kill token must be unable to come from a broken mutant (law 6). Tier: DETERMINISTIC (test gate). Evidence
(local, untracked): `.handoff/ia-140/SPEC.md` section 3 Q-IA-FM2. Root 2152dacf at b7115c3.

**#189 csd-130e G2-B2 r1 B1: a canned row through a helper that re-implements the call wiring cannot catch a wiring
mutant (FILLER 185).** Rule: every wiring the verdict depends on needs one end-to-end row (real call path, real
arguments), with a control that goes red on a planted wiring defect (law 6). Tier: DETERMINISTIC. Evidence (local,
untracked): `.handoff/csd-130/REVIEW-g2b2-r1.md` B1 :6-7.

**#190 csd-130h G4-B2 r1-r3: a fake / replay node must pin the WHOLE argv the root sends, and a spec row written without
the engine's own control in mind can be impossible (FILLER 198).** Round 1 pinned the tail; round 2 found the lane-flags
PREFIX open (mutants m11 / m12): the pin covers prefix, tail and order, not the part a first mutant exposed. A spec row
(A19-1) written without the engine's own control in mind could not hold: a replay planner checks each row against the
judge first. Tier: DETERMINISTIC. Evidence (local, untracked): `.handoff/csd-130/REVIEW-g4b-r1.md`,
`.handoff/csd-130/REVIEW-g4b-r2.md`, `.handoff/csd-130/PLAN.md` (A19; not opened).

**#191 csd-130j U3 r1: a retention row that scans the SHARED os.tmpdir() for "new" tool dirs is toothless and racy
(FILLER 205).** No mutant moves it, and a sibling test file or session can create the same prefix. Rule: retention is
proven per run in a private TMPDIR with a must-fail twin (U3 R1; laws 6 and 10). Tier: DETERMINISTIC. Evidence (local,
untracked): `.handoff/csd-130/REVIEW-u3-docs.md`.

**#192 csd-130l G-C B3: a mutant target chosen by static trace can be the wrong filter (FILLER 213).** "Drop both v_ms
filters -> DIFF" survived D3, because an earlier parse-time filter (:528) already drops non-target names (m10 / m11);
the real tooth (m12) reads NO-VERDICT (ambiguous), not DIFF. Rule: run every named control; a survivor is a finding
about the control, not the case. Tier: DETERMINISTIC. Evidence (local, untracked):
`.handoff/csd-130/evidence/mocks-csd/mutants/`.

**#193 csd-130m G-C B4 F-2: a mutant loop that copies the tree BEFORE applying the edit runs the remaining rows on an
UNMUTATED copy when an apply fails (FILLER 214).** The rows read the unmutated verdict, which looks like a survivor; the
csd-130l B3 `mutants.sh` has the same latent shape. Rule: an apply failure removes the mutant copy (or aborts the
mutant), and every mutant log records the mutated root's sha next to the control root's. Process note: an expected-count
line in a brief is summed before it is sent (csd-130m F-1). Tier: DETERMINISTIC. Evidence (local, untracked):
`.handoff/csd-130/evidence/mocks-csd-b4/mutants/*.INVALID-unmutated-apply-failed.log` (for example
`r2-listed-off.teeth-report.v22.INVALID-unmutated-apply-failed.log`).

**#194 review-caught fail-opens in test helpers and in S3 / S4 of the ia-140 burst (FILLERS 318, 325, 331; the FILLERS
say "fold into G7 T5": one entry).** G7 T5 has not landed them (`grep -n G7 LEDGER.md` at c315b02 finds no such entry).
(a) G2-B1: `String(undefined)` as stderr, an uncounted empty-args spawn, a major-pinned twin set. (b) G3-B1: an unknown
`IA_ROW` read as ok, oracle matchers without must-fail rows, the C-PREMCAP default text unpinned. (c) G2-B2: an
UNREACHABLE claim false for 3 die sites (also S3, G2-B2 r1). (d) S3: `node --test` skips a missing file beside existing
ones with rc 0 (G5-B1b r1), a presence-only check on an order-dependent line (r2), a `[lanes]` delegation unasserted
plus a second test import (C8 r1), a static-only review approval (G3 r1, run by the orchestrator). (e) a plan's helper
contract must be census-checked against EVERY killing kind before B1: PLAN-G4 T5 assumed `runRow` covers all 59 row
kills; the T0 dry run found 11 bespoke (no ERROR path planned). (f) S4 teeth gaps: no must-fail for a 'fail' result
(G3-BR r1), a D-4 fail-closed mapping without a control (G4-B1 r1). Proposed rule (lane E synthesis of (a)-(f); no
FILLER states it): law 6 for each of (a)-(f): a claim of UNREACHABLE is checked against every site, a gate maps every
result it can return and has a must-fail row for each. Tier: DETERMINISTIC. Evidence: the named reviews of the ia-140
burst (not located one by one); evidence path not found.

**#195 an "only oracle X catches mutant Y" claim, and a host-wide census inside a concurrently run test file (FILLER
334; G7 T5 with 318 / 325 / 331).** (i) Such a claim enters a brief only after a run shows Y survives everywhere else
AND X kills it (S4's MG claim was false; B2b r1). (ii) A host-wide process census inside an npm test file that runs
concurrently with others is cross-file nondeterminism in a DETERMINISTIC gate: scope a process census to the file's own
processes. Tier: DETERMINISTIC. Evidence: the B2b r1 review (not located); memory `host-wide-census-concurrent-npmtest`;
evidence path not found.

**#196 a `skip:` keyed on a future tree state is a gate that can pass without measuring (FILLER 339; G4-B3 R2 r1 DESIGN;
Q-S6-R2TEETH (b)).** A `skip: R1_LANDED` control stops measuring on the trees it should guard. Rule: a control measures
on every tree (a stub module stands in while the state is absent) and turns into a pin, never a skip, when the state
arrives (law 6). Tier: DETERMINISTIC. Evidence: the G4-B3 R2 r1 review (not located); memory
`skip-on-future-state-fail-open`; evidence path not found.

**#197 a cleanup path (`killMine`) needs a must-fail control too (Q-S7-KILLMINE (a); law 6; FILLER 348, D part).** M5
(`killMine` dropped) survived every G3 row. Rule: a cleanup path has its own must-fail control. Tier: DETERMINISTIC.
Evidence (local, untracked): `.handoff/ia-140/g4/s7/REVIEW-G3SCOPE-R1.md` :12-15.

**#198 a SUBSTRING output check accepted a different failing phase (Q-S9-C1CANARY; law 2 family; FILLER 359, D part).**
C1's expected text `fd 1/3 held open by a descendant` also matched the canary failure; only the vacuity count caught it.
Rule: anchor the expected line to its phase. Tier: DETERMINISTIC. Evidence: Q-S9-C1CANARY (file not located); evidence
path not found.

**#199 a give-up path that `exit 0`s reads exactly like the real `sleep 0` (law 2 family; FILLER 365).** Both give rc 0,
one ledger line and >= 300 ms. Rule: a control for "still execs" observes the exec'd binary's own effect (`cat` passing
stdin through), not only status and timing. Tier: DETERMINISTIC. Evidence (local, untracked):
`.handoff/ia-140/g3/ledger2/REVIEW-B2a-B3-R1.md` (blocker).

**#200 PLAN A4 put a live, STATISTICAL row ("A4 live", default-on) into npm test; only the docs doc-truth review caught
it (Q-FV1-A4LIVE (a); FILLER 305).** The planner, the B4 helper and two reviews passed it; the README / llms.txt / -h
claim "no real comparison in npm test" caught it. Ruled Q-FV1-A4LIVE (a). Rule: a plan ASSERTION that runs a real node
by default names its tier, and the reviewer checks it against the docs' tier claims. Tier: STATISTICAL, so it belongs
outside npm test (opt-in after A6). Evidence (local, untracked): `.handoff/fv1-132/REVIEW-DOCS-R1.md`,
`.handoff/fv1-132/PLAN.md` ADDENDA A6. The FILLER asked for this entry to follow an l9-rung entry; none exists at
c315b02 (`grep -ci l9 LEDGER.md` = 0).

**#201 csd-131a D2: a probe driver sat on a tier-up race, and a must-fail control may be unreproducible locally (FILLER
251(b)).** The tool's null control was right. Rule: a driver for a live probe needs loop-free, non-inlinable targets far
from tier thresholds; a control unreproducible locally (0 / 84) is said so in the entry and the CI dispatch decides.
Tier: REPORTED (0 / 84, local). Evidence: csd-131a D2 (not located); evidence path not found.

**#215 alloc-per-op-fixb A-B7 gate row: the --max (box - 0.25) margin was narrower than one window's noise (fixed in
1.4.3, test only).** Push run 47614117063, ubuntu-latest node 24: test/alloc-per-op-fixb.test.mjs:302 got exit 1 (gate
FAIL) instead of 2: windows 16.0065 / 16.2930 / 16.0000, peak 16.2930, --max 15.75, hi = 0.524288 + 0.001 x peak =
0.5406, so peak - hi = 15.7524 > 15.75. At --n 1000000 the row's NO-VERDICT window was peak in (box - 0.2532, box +
~0.29]; one window ran +0.293 (293 KB over 1e6 ops). Fix (7da3c45): the gate runs at --n 100000 (CELL5), where hiFixed
is 2 x 524288 / 1e5 = 10.48576, so the window is (box - 0.2532, box + ~10.26]; the row asserts the band and the in-band
arithmetic from the run's own JSON. M7a (the within-band lane not counted) still kills the row (exit 0, want 2; coder
and reviewer runs); boxSize floors the CELL6 peak (review r1: Math.round let a >= 0.5 B/op one-off lift --max above the
box -> PASS). Rule: a row that wants NO VERDICT must put --max inside the band with margin larger than the measured
window noise on every leg, and assert the arithmetic it relies on. Tier: DETERMINISTIC row; the CI windows are REPORTED
(one run). Line numbers at d8907b0 (the tree of the red run). Evidence (local, untracked):
`.handoff/lanes-r3/C/ci-47614117063-failed.log`, `.handoff/lanes-r3/C/f2/`.

**#221 suite-run SR-B3a r1 B1: a retention check placed after the helper's own cleanup can never fail (B14; fixed in the
test, 1.5.0).** test/suite-run-audit.test.mjs:636 asserted "0 logged pids are alive" AFTER sigRun's own `finally` had
SIGKILLed the logged pids, so the line could not fail: mutants SU1 / SU2 / SA (the USR1 / USR2 / ALRM trap dropped) left
B14 GREEN and only `B1 <SIG> NEW` was red (B14 was red for QUIT alone, through its TMPDIR clause). Fixed in the round:
B14 asserts `r.gone`, measured before the helper's cleanup; SU1 / SU2 / SA then turn `B1 <SIG>` and B14 red. Rule: a
"still alive" or "still there" check is read before the helper's own cleanup runs; a check read after it is vacuous, so
the review plants the mutant that leaves the thing alive. Ruled: in-burst LITERAL fix (law 11; no question id). Tier:
DETERMINISTIC. Line numbers as the review read them (the SR-B3a head, before aa213aa). Evidence (local, untracked):
`.handoff/sr-150-fix/REVIEW-b3a-r1.md` B1, mutant table.

**#222 suite-run SR-B3a r1 B2: an exact-compare fix needs a substring, a prefix, a swapped-operand and an order mutant,
each with a row (M8).** After the M8 fix, six mutants passed every gate (82 / 82 node, 122 / 122 self-test): O1S, O1P
(the given-twice loop with a substring / prefix compare), O1R (operands swapped), O1US (that loop back on the
0x1f-joined string, so only one of the two loops was exact), O3R (the SEL loop, swapped-operand substring) and OORD (SEL
built in --only order); the existing B6 only pinned the SEL loop against a<0x1f>b. Fixed in the round: rows B6b-e pin
both loops (engine src/suite-run.sh:1478 and :1485-1487 at aa213aa, the lines the review read) and the bench/lite order;
B6b-d are controls the old build already answers. Rule: a fix that turns a loose compare into an exact one is gated by
one row per way of being loose (substring, prefix, swapped operands, the old joined string, and the order of the
result), in each loop that compares. Ruled: in-burst LITERAL fix (law 11). Tier: DETERMINISTIC. Evidence (local,
untracked): `.handoff/sr-150-fix/REVIEW-b3a-r1.md` B2, mutant table.

**#223 suite-run SR-B3a: a fake tool must survive errexit / nounset / pipefail when a row exports SHELLOPTS
(Q-B3A-ERREXIT-LEAK, option 1).** Rows B-3 / B-4 (SHELLOPTS=noclobber / noglob) were red on the new build for a reason
unrelated to the fix: when the caller EXPORTS SHELLOPTS, the runner's own `set -euo pipefail` (and `monitor`) is written
into it, so every tool starts with errexit / nounset / pipefail / monitor on; the shared test fake died under errexit
(`read -t 2` at EOF). The same on 925c893. The orchestrator's note also corrects Q-B3A-OLDLEGS point (5): the old run
failed at run 1 because the shared fake inherited errexit, not noclobber. Rule: a row that exports SHELLOPTS gets its
own fake tool that survives errexit, nounset and pipefail; the shared fake is not used there. Ruled Q-B3A-ERREXIT-LEAK
option 1 "Rows use an errexit-safe fake" (maintainer, 2026-12-09, session sr-150-fix-3, AskUserQuestion; declined: "Also
plan an engine fix", "Stop B-3 / B-4"). The leak itself is #229. Tier: DETERMINISTIC rows. Evidence (local, untracked):
`.handoff/RULINGS-audit-fix-150-144.md` section E A9; `.handoff/sr-150-fix/b3a/RULED-in-burst.md`.

**#224 suite-run SR-B2 r1: a non-regular-file test needs a non-directory kind, and a new line needs an order row against
its neighbour (mutants NOTD, ORD0).** The SR-B2 review's two TEST-ONLY LITERAL blockers: (1) the engine line `[[ ! -e
"$bf" || -f "$bf" ]] || die ... exists and is not a regular file` (src/suite-run.sh:1539 at 02f5d92, root :1846) was
only ever fed a DIRECTORY; the mutant NOTD (`[[ ! -d "$bf" ]]`) passed 122 / 122 self-test and 82 / 82 node, and on NOTD
a FIFO at base/a/deopt-diff.head.txt blocked the runner after the tool spawn (pid alive at 6 s; head refuses it with 0
spawns). Fixed: row A17viii plants a FIFO at the `.log` cell (the old build only renames over that name, so the OLD leg
cannot hang). (2) Nothing pinned the new T5a line (src:1497) against the existing XD line (src:1495): the mutant ORD0
(T5a moved above XD) passed everything, yet a link to a regular file answers XL there and XD on head; row A17iv now
plants the link. Both fixes validated in a private copy: head 84 / 84; NOTD -> only A17viii NEW red; ORD0 -> only A17iv
[NEW] red; the pre-B2 root 23 red. Rule: a predicate-narrowing mutant of an added line is planted for every kind the
predicate must refuse (directory, FIFO, link), and two refusals that can both fire on one input get a row for which
fires first; a blocking kind (FIFO) goes on a cell the OLD build cannot open. Ruled: in-burst LITERAL fix (law 11).
Tier: DETERMINISTIC. Line numbers at 02f5d92 (src :1495, :1497, :1539; root :1846). Evidence (local, untracked):
`.handoff/sr-150-fix/REVIEW-b2-r1.md` B1, B2, mutant table; `REVIEW-b2-r2.md`.

**#225 suite-run SR-B3b r1 B1: a GREP_OPTIONS row that plants only -o cannot see a late unset; add a -v leg (Y01).**
With `unset GREP_OPTIONS` (src/suite-run.sh:113) moved after the classifier's first `grep -c '^VERDICT '` (g-late) or to
just before the head-split grep (g-late2), every gate stayed green: self-test 138 ok on bash 3.2 and 5.3,
suite-run-audit 181 / 181, suite-run 66 / 66, suite-run-g1 44 / 44. `-o` does not change a `grep -c` count, and both Y01
and node row B2 used only `-o`; the mutants are not equivalent: under `GREP_OPTIONS=-v` that build ends `a deopt-diff:
VERDICT NO-VERDICT (exit 0), nonconforming: 4 stdout VERDICT lines`, exit 2. Fixed in the round (self-test row only, no
count change: 138): Y01 gains a third run under `GREP_OPTIONS=-v` (src/suite-run.sh:1350-1352); with the fix g-late,
g-late2 and m9 each fail Y01 on both bashes. The Y01 GNU-grep behaviour is plausible but UNVERIFIED (not run; BSD grep
only). Rule: a row for an inherited-option scrub plants one option per way grep's output can change (-o changes lines,
-v changes counts), so the unset's position is bitten by each use after it. Ruled: in-burst LITERAL fix (law 11). Tier:
DETERMINISTIC. Line numbers at 5ad23bd (src 44acb726); the review read Y01 at src :1347-1350 (root :1654-1657 by
rebuild), before the -v leg. Evidence (local, untracked): `.handoff/sr-150-fix/REVIEW-b3b-r1.md` B1.

**#226 suite-run SR-B3b r1 B2: a teeth claim in a row comment is a claim; name the exact line the mutant edits, and say
an equivalent neighbour survives (A6b).** The A6b comment (test/suite-run-audit.test.mjs:1007-1008) said the hidden
scan's `[[ -d "$d" ...` weakened to `-e` would be treated as a hidden directory "(refused as unsearchable, or its
missing lite.conf read)", naming two lines. Only the XU line is killed (A6b NEW red, U06 red); on the lite.conf line the
same change survives everything (A6b green, 138 ok) because it is equivalent, so the comment claimed a kill that
survives. Fixed in the round, comment only (helper; present at test/suite-run-audit.test.mjs:1006-1009 at 5ad23bd): the
comment names the XU line and says the lite.conf-line neighbour is equivalent and survives. Rule: every "Kills:" comment
names the one line the mutant edits and the row that goes red; a neighbour the mutant leaves equivalent is said to
survive. Ruled: in-burst LITERAL fix (law 11). Tier: DETERMINISTIC (the comment is a doc claim about the gate). Evidence
(local, untracked): `.handoff/sr-150-fix/REVIEW-b3b-r1.md` B2, mutant table (h-e).

**#239 L13 grammar-fuzz research (2026-12-09): 0 WRONG / 0 LAW-FAIL / 0 VIOLATION, and the only defect found was the
judge's own: code-source-info ends are EXCLUSIVE (harness defect fixed in-burst; the gates landed in l13-tests,
2026-12-10).** The L13 research burst (base 278f34f) fuzzed three rungs with real V8 logs as the oracle. Rung 1
(class-window grammar fuzz; the oracle is V8's own logged locations: truth is ONE iff every V8 `code-creation`
location named C has its code-source-info span inside the planted class, else MUST-REFUSE): 0 WRONG on v26.8.2 (N
400: OK_ONE 28, REFUSED 118, REFUSED-OK 247, VOID 7) and on v22.23.5 / v24.22.3 / v27.0.0-alpha.0.1.0 (N 100 each:
OK_ONE 7, REFUSED 30, REFUSED-OK 63, VOID 0 on each); controls caught 693 / 693; shipped-root decision parity
40 / 40. Rungs 2 + 3 (metamorphic laws
L-ID / L-SWAP, corruption, row fuzz on real replayed logs: code-size-diff 300 cells, shape-diff 100 cells): 0
LAW-FAIL, 0 VIOLATION (no DIFF or NO-VERDICT base turned SAME); all 33 SAME-on-a-corrupted-log cells had a SAME base,
were triaged BENIGN and carry a source cite, and every probe's must-fail control was caught. No tool finding. Three
HARNESS defects were found and fixed in-burst: the judge's csi off-by-one, zsh not word-splitting `$SEEDS` (the first
parity run got ONE argument; re-run through bash; same fact as #242), and a format string. The judge defect
(CONFIRMED): v22.23.5 first showed 7 "WRONG" cells with every cell judged MUST-REFUSE. The cause was the judge, not a
tool: code-source-info ends are EXCLUSIVE, and on V8 12.4 the instance-members initializer spans the whole class body
(`{` .. one past `}`; seed 1021: 118..196 for `}` at 195), so the check `e > ce` called it outside the class. The
prototype printed exactly the planted span (`ONE 88:110-195`). Fix: `e > ce + 1` (judge v2; v1 kept). v1 could only
turn a truth-ONE cell into MUST-REFUSE, never the reverse, so v1's 0 WRONG on 26.8.2 / 24 / 27a stands; all cells
were re-run with v2. Other findings (none a wrong verdict): refusals of valid code (#241), a missing timeout class in
two mutant runners (Q-L13-TAXONOMY (a) "When next touched (Recommended)": record the four classes caught / missed /
timeout / unviable when a mutant runner is next touched, starting with `research/class-window/probes/run-mutants.sh`,
which has no timeout class), and that npm test had no pin tying the shipped class-window engine to the prototype the
C.2 matrix measures. Rule: a span oracle must read a V8 code-source-info end as exclusive (the 12.4 instance-members
initializer reaches one past the class `}`). Rulings (maintainer, AskUserQuestion, 2026-12-09, PROPOSAL section 7):
Q-L13-R1GATE (a) "Live gate + parity (Recommended)"; Q-L13-PORTPIN (a) "Add a parity pin (Recommended)";
Q-L13-R23GATE (a) "code-size-diff only (Recommended)" (shape-diff rungs 2 / 3 stay research-only); Q-L13-NEXT (a)
"Planner for G1+G2 (Recommended)"; Q-L13-PORTPIN-CORPUS (a) "Canned 46 now (Recommended)" (maintainer, 2026-12-10:
the pin runs on the 46 committed canned logs, not the gitignored C.2 saved logs). Landed (test-only; no source, mocks
or version change): 00bc0f8 (G2: code-size-diff replay gate, 9 tests, 1 an opt-in SHOW, over the 12 committed v26.8.2
fixture logs), 978f8c4 (PORTPIN: shipped class-window pinned to the research prototype, 56 tests), 11fbdf1 (G1:
class-window grammar fuzz on real node, 48 pinned seeds, 80 tests, with a prototype twin and the shipped-root parity
subset). Tier: the rung 1 / 2 / 3 counts above are REPORTED (research runs on a shared host, load1 1.1-2.9 vs
baseline 1.34, PRELIMINARY; every seed logged with the generator sha); the landed gates are DETERMINISTIC (fixed
seeds, must-fail controls shipped with each; G1 revert checks R1-R7 each red on its named rows). The per-file test
results from the l13-tests burst are REPORTED and PRELIMINARY (private copies, quiet-lock): G2 9 tests 8 pass 1 skip,
28-31 s on node 26.3.1; PORTPIN 56 / 56, 20-27 s on 26.8.2; cw-fuzz 80 / 80 on 22.23.5 / 24.22.3 / 26.8.2 /
27.0.0-alpha, 66-85 s; the full-suite gate total was not run by that burst. Linux CI awk and bash 5 were never
measured for the prototype on fuzz seeds: the first CI run is the cross-userland proof. Evidence (local, untracked):
`.handoff/PROPOSAL-l13-fuzzing.md` (sections 0, 6, 7), `.handoff/research/post-1.0/l13/INTAKE.md`,
`.handoff/research/post-1.0/l13/PROGRESS.md`, `.handoff/research/post-1.0/l13/r1/judge.mjs`,
`.handoff/research/post-1.0/l13/r1/evidence/judge-v1-offbyone.mjs`, `.handoff/l13-tests/evidence/g1/revert.tsv`,
`.handoff/NEXT.md` (l13-research and l13-tests blocks); commits 00bc0f8, 978f8c4, 11fbdf1.

**#243 l9-rung (ROADMAP L9, 2026-12-02): a dependent-code marking line that a full GC removes; the superseded-tier drop
rule is proven on v24+, and Node 22 has no tier to fall back on (TRAP).** Research rung after the 13 Q-L9-* rulings
(PROPOSAL-deopt-dependent.md section 9), one darwin-arm64 host, nodes v22.23.5 / v24.22.3 / v26.8.2 / v26.13.1 /
v27-alpha, deopt-diff's own trace flags, K = 3, untimed, 255 runs (REPORTED). (a) TRAP: a full GC between tier-up and
the invalidation removes the `[marking dependent code ...]` line of the superseded `<Code MAGLEV>` and keeps the `<Code
TURBOFAN_JS>` line, on every run (V8 13.6 / 14.6 / 15.6); deterministic per driver, so the null control passes it, and a
BEFORE / AFTER pair where only one side collects reads DIFF. Q-L9-ONESIDE-GC (a) drops every MAGLEV I record with the
same fn and reason as a TURBOFAN_JS / TURBOFAN I record of the same run: gc0 vs gc1 SAME and g03-field-rep-hot DIFF on
all 4 v24+ nodes; without the rule gc0 vs gc1 reads DIFF (must-fail); dropping every MAGLEV (mutant Mr) makes g03 SAME
(rule teeth). (b) On Node 22 (V8 12.4) the same GC removes the only (TURBOFAN) marking line: the rule cannot apply, and
a one-side-GC pair reads DIFF there (Q-L9-V22GC (a): I stays on for Node 22, and the header documents that false DIFF).
(c) The r5 corpus was presence-only (M1 / M2 / M7 survived, VERIFY-neon-l9.md section 4); the rung's must-DIFF controls
(reason, KIND, count 1 vs 2) are each red under exactly their own mutant on 4 v24+ nodes; on Node 22 the reason and KIND
controls cannot be built (`code dependencies`, no Maglev). Rule: a trace record that GC placement can remove gets a
GC-placement A/A on EVERY node line before it joins a verdict multiset, and a field the verdict keys on gets a must-DIFF
control per field before the planner (law 6). (d) TRAP (method): an A/A stdout normalizer for `--trace-deopt-verbose
--trace-opt` must also blank the one-number `[bailout end. ... took <n> ms]` timing, not only trace-opt's `took a, b, c
ms`; missing it read 16 / 65 Part 1-2 cells NO (and 11 / 20 Part 3 cells) with 0 other differing lines (Q-L9RUNG-AANORM
(a)). Ruled Q-L9-ONESIDE-GC (a) (maintainer, 2026-12-02T04:46Z-04:50Z, PROPOSAL section 9) and Q-L9-V22GC (a) /
Q-L9RUNG-AANORM (a) (maintainer, 2026-12-02T23:12Z, l9-rung STATE "Rulings"). Tier: the GC-removal mechanism, the 4-node
SAME / DIFF cells and the normalizer miss are REPORTED (255 untimed runs, one host); the drop rule's gate in the L9
minor is DETERMINISTIC (canned rows with mutant Mr). Evidence (local, untracked): `.handoff/research/post-1.0/l9-rung/`
(INTAKE.md, PROGRESS.md, STATE.md, evidence/part1..3-judge.tsv, evidence/aa-identity.tsv, evidence/oracle.txt,
evidence/SHA256-drivers.txt, evidence/SHA256-probe.txt),
`.handoff/research/post-1.0/neon-l9-verify/evidence/R3-gc-probe.tsv`,
`.handoff/research/post-1.0/neon-l9-verify/VERIFY-neon-l9.md`, `.handoff/PROPOSAL-deopt-dependent.md`. Unit l9-rung.
(2026-12-14, l9-u1) Q-L9-ONESIDE-GC (a) is REPLACED by Q-N1214-ONESIDE (a), the same-event rule: see #252. The GC
mechanism above stands.
Corrected 2026-12-23 (#254): (a) and (b) are too narrow. A full GC can remove EVERY marking line of a function the
driver does not use after it, the TurboFan one too (TURBOFAN on Node 22, TURBOFAN_JS on 24 and newer), on Node 22, 24,
26 and 27.

**#245 suite-run --self-test: the `--timeout 1` rows (P01-P03, S12) die when the host stalls the fake ~1 s, and a
gate lost the failing line (narrowed in 1.5.1, Q-SRJ04-FIX option 1).** Gate ia152f (88fcde6 content, darwin, node
26.8.2, bash 3.2.57, 2026-12-10 22:20:52Z-22:58:31Z, load rose to ~35): test/suite-run-selftest.test.mjs SR-CI1 red,
`self-test: 1 check(s) FAILED (137 ok)`, SRCI_LOG reap-wait / child-stopped x3 (= every green run). The failing row is
NOT recorded: the assertion message kept the last 4000 chars of stdout, and the FAIL line sat earlier. It was filed as
J04 (#244) by its test's name. sr-j04 repro on 7219bde (root 1f36d5d0), SR-CI1's shim: 148 / 148 green under `yes`
load up to ~40 and under a concurrent suite-run test storm (36 s each, load did not slow the self-test); 4 / 4 red at
`nice -n 20` against 36 `yes` (~1680 s per self-test, ~47x): every run FAIL P01, P02, P03, one also S12, in two shapes
-- `ledger pids 0` (+ exit 143 where P02 / P03 want 137 / 0: the watchdog's TERM after 1 s landed before the fake,
which first calls `ps -o pgid=` through the shim, had logged its pids and set its trap) and `over 6 s` / `over 10 s`
(st_to's $SECONDS bound). J04 failed 0 / 4 there. Host sleep ruled out for the gate window (pmset log, on AC). The
gate's row is therefore MOST LIKELY one of P01-P03 / S12 (UNCONFIRMED: line lost). Fix (950fcda): the fake sets its trap
and logs its pids first; the four rows use `--timeout 3`, bounds 8 / 12 / 8 s; the self-test gate rows print every FAIL
+ want line at the top of their message; SR-CI2 holds the fake's pgid `ps` 1.5 s (red on 7219bde, green on 950fcda).
This narrows the race (3x budget, fewer forks before readiness); it does not close it. Rule: a self-test row whose
verdict needs a fake to be ready before a fixed timer fires is a timing race; and a gate message keeps every FAIL
line, never only a tail. Ruled Q-SRJ04-FIX option 1 "Report + widen" (maintainer, 2026-12-11, sr-j04); declined
"Readiness-gated retry" (close by design: an unready attempt is UNMEASURED and re-runs with the timeout doubled).
Tier: SR-CI2 DETERMINISTIC (an event-free hold of 1.5 s against a 3 s budget: a margin, REPORTED as such); the
starvation ranking REPORTED (4 runs, PRELIMINARY host, batch stopped early). Line numbers at 7219bde. Evidence
(local, untracked): `.handoff/sr-j04/evidence/` (b1-b3 summaries, b4-PARTIAL.md), `.handoff/ia-144-fix/
gate-evidence-ia152f/NPMTEST.log`.

**#247 bytecode-budget --context: a verdict over several columns needs one row per column moving ALONE, and a
drop-column mutant for each (F-L12-3; fixed in the shipped tests, L12 G3).** In the research prototype of L12 (drop
21b1e287, rechecked 2026-11-29), removing any one column (ctx, reg, len or nocell) from the tuple the diff compares
survived its 27-check offline self-test (recheck D-1), and 12 of its 16 offline mutants survived (recheck D-9: noreg,
noframe, noctxseen, noregdup, noregbad, noctxcol, noregcol, nolencol, nonocellcol, nostreamcap, noflagcap, nodenyre). By
reading, the R3 and R5 lanes would have killed the len and nocell drops but not ctx or reg; live mutants were not run.
Every logged `changed:` line that moved ctx or reg also moved another column, so neither had a witness of its own. Both
counts are REPORTED, of a research prototype and not of the shipped tool. Rule: a verdict over several columns gets one
row per column that differs in that column alone, and for each column a mutant that drops it (law 6). The shipped
tests follow it: test/bytecode-budget-ctxmut-lib.mjs holds 47 mutants (34 offline, 17 e2e; COL-LEN, COL-CTX, COL-NOCELL
and COL-REG are in both lanes), run as 51 kill runs by the ctxmut-offline-a / -b / -c and -e2e files; the e2e mutant of
each column is judged on the run d1-146, which has one fn per column moving alone (`len(40->100)`, `ctx(3->4)`,
`nocell(2->3)`, `reg(5->6)`). No ruling: PROPOSAL-bytecode-context.md section 3 R-1 and R-7 are binding
requirements without a Q-id.
Tier: the 47 mutants and their kills DETERMINISTIC (gated in `npm test`); the research counts REPORTED. Line numbers at
e66cf61. Evidence (local, untracked): `.handoff/research/post-1.0/RECHECK-bytecode-context.md` (D-1, D-9),
`.handoff/PROPOSAL-bytecode-context.md` (section 3), `.handoff/research/bytecode-context/STATE.md` (F-L12-3).

**#249 audit-g1 "A1 real BB-opus-1": the row parsed a driver output with no bound, and one attempt passed its own 120 s
cap on a macOS runner (no wrong verdict; input bounded; the size of the 2026-12-11 jump in its time is UNEXPLAINED).**
Push run 49139077600 (e66cf61), macos-latest node 26: one of 3 attempts was killed at the cap. The driver keeps its own
stdout full so that a tool that reads it through a pipe loses V8's second `f` record. The fixed tool hands the driver a
regular file, where nothing can fill up: main still wrote its whole 4 MiB of newlines, the worker thread had no limit
but main's progress, and the tool parses every byte (64 MB of newlines: 36 s locally). Not a tool regression:
interleaved A/B of v1.5.2 and e66cf61, 3 rounds, equal (rel-160 CI-FINDING.md). Time of the row (3 attempts, REPORTED):
macOS 13-40 s up to 8e33977, 44-286 s from 15771f8 on; ubuntu 12-17 s throughout. What is known of the jump: on macOS
legs audit-g1 runs beside allocation-diff.test.mjs, which runs its mutant self-tests 6 at once. Row start against the
start of that batch (estimated from file order and row durations, a few s of error): 33-43 s BEFORE it on the legs read
up to 8e33977, so the row ran beside one self-test at a time; 5 s before to 15 s after it from 51185b6 on, so beside
six. 51185b6 gave each self-test 16 more checks and put a new file, allocation-diff-s1.test.mjs, ahead of audit-g1 in
the queue. That move is a candidate cause (UNVERIFIED); against it: 5942994 (node 26.8.2, 5 s before) has it too and
took 16 s. On the eight node 26.8.2 legs read, the row's time rises with the length of the neighbour's first batch: 132
s -> 16 s, 144 -> 22, 150 -> 22, 151 -> 44, 157 -> 76, 171 -> 87, 176 -> 89, 201 -> 141. That is a correlation; a slow
runner would give it too. Host load can grow the input, but little here: under 48 busy loops on 12 cores 2 of 16 runs
wrote 6.5 and 6.8 MB, the other 14 the usual 4.2 MB; a first probe (5 runs) none. Nothing local comes near the 7x of the
runners: UNEXPLAINED. Ruled out: the runner image (20261130.0538.1 and 20261207.0551.1 both ran fast before and the
first ran slow after), the row (file unchanged) and the tool (the A/B above). Fix (test only): on a regular file the
driver writes at most 272 blocks of 4 KiB; on a pipe it stays unbounded (the isFIFO test audit-g5's A5 driver already
had). The truth run waits for the worker's last block: before, its newlines could tear the second length (`3,`) and the
row was then SKIPPED on that leg (5942994 node 26, e66cf61 ubuntu node 26). Gate: the four `A1 HOLD` rows, with the
host's scheduling taken out (main waits for a named event): the file bound, the pipe still full at V8's second print
(length 3 only), and controls that read `unbounded`, `not refilled` or, for a planted syntax error, `driver exited`. The
ff6108b root still reads WITHIN (BB_G1_REAL_TWIN=1, 3 of 3 runs). Rule: a test input whose size depends on the host's
scheduling needs a bound on the bytes, not a larger time cap; and keep the part that has to be unbounded behind a check
of the case that needs it. Tier: DETERMINISTIC rows; every time and count above is REPORTED (CI logs; local runs on node
v26.8.2, 12 cores, PRELIMINARY host). Line numbers: none cited. Evidence (local, untracked):
`.handoff/ci-160-tests/evidence/ci-history/`, `.handoff/ci-160-tests/evidence/offset.out`,
`.handoff/ci-160-tests/evidence/lane2.out`, `.handoff/ci-160-tests/evidence/u1/`, `.handoff/rel-160/ci-49139077600/`.
Note (2026-12-14, ci-1214): the bound itself made an ordering race. Push run 49229389997 (b798610), macos-latest node 26
(v26.15.0): attempt 1 read `f: NO-VERDICT -- driver exited 13 in run 2`. A bounded worker can end before a late main
thread has read `online`; node then emits `online` and `exit` in one go, main made its `exit` listener only after the
work, and its top-level await never settled (exit 13). CONFIRMED by a probe with main held 1.5 s before that await: 5 of
5 runs exit 13, the plain driver 5 of 5 exit 0 (v26.8.2; output not kept, the control rows below are the lasting proof).
Fix (test only): the `exit` promise is made right after `new Worker`, in this driver and in audit-g5's HOLD_DRIVER5
(same order, also bounded on a file). The other drivers that start a Worker (audit-g2 RPIPE, audit-g3, allocation-diff)
listen in time or have a worker that cannot end first. The real row still does not accept exit 13. Gate: the rows `A1
HOLD order` and `A5 HOLD order` (main held until every worker block is in the file, then 2 s more) and their controls:
the old order with the same hold (2 s, then 8 and 20 s if that shows no red) reads `driver exited 13` with node's
`unsettled top-level await` text, a planted syntax error `driver exited 1`. Rule: when a bound lets a helper thread or
process end by itself, every listener for its end must exist before the first wait. Tier: DETERMINISTIC rows; the probe
counts are REPORTED. Evidence (local, untracked): `.handoff/l9-g2/ci-49229389997/`, `.handoff/ci-1214/evidence/t1/`,
`.handoff/ci-1214/review/`.

**#255 alloc-per-op: a strict row went red on the tool's own unreadable self-check, on CI (the class of #139 (c);
mechanism seen locally, cause of the CI event UNCONFIRMED; fixed in the tests by one re-run).** Nightly 50611581467
(ubuntu-latest, node latest = v26.15.1) failed one row, boxSize (test/alloc-per-op-fixb.test.mjs:294): `NO VERDICT:
selfCheck: positive: VOID in window 0`, exit 2. CONFIRMED locally in 2 processes: four attempts in a row were rejected
with no GC, most of them because code_space / trusted_space grew inside the bracket (V8 installing freshly compiled
code). UNCONFIRMED for the CI event: its log has the text only, and a GC gives the same text. Not new in 26.15.1: VOID
in 1 / 0 / 1 of 3599 / 3599 / 3598 processes on v26.8.2 / v26.13.1 / v26.15.1 (darwin and Linux arm64, busy host),
rejected attempts per process within 0.97 to 1.04 of v26.13.1 in all nine lanes; one-sided 95 % bound for v26.15.1 0.13
%. LEAD, found after the fact: the text is in 2 of 11 CI legs on v26.15.1 and 0 of 102 others. Fix (test only;
src/alloc-per-op.mjs unchanged): test/alloc-per-op-rerun.mjs spawns the tool ONCE more on that exact reading (exit 2, no
signal, exactly one NO VERDICT line, selfCheck's VOID text), with a note on stderr; the second result counts, whatever
it is. The five files that spawn the tool go through it. Rows in alloc-per-op-fixb: [G-R once], [G-R twice], [G-R exact]
(3 hits, 12 near misses), [G-R census]. Must-fail by exit code: with a tool that voids once per folder the 9d411a3 file
is red and the new one green; with a tool that voids every time the new one is red. Price: a tool fault that shows as
this reading with rate p now turns a strict row red at about p squared; the stderr note is its only trace, so a note
that shows up often is a finding. Not covered: the cli row "B2 R2 exit guard" (its hook prints a second NO VERDICT
line), the live probes of alloc-per-op-engine.test.mjs, the CI step `alloc-per-op --self-test`, a lane VOID. Rule:
#214's, second use: re-run once on the exact named reading, never on any other. Ruled Q-W1223-APOVOID (a), the tool
itself does not repeat its self-check (maintainer, 2026-12-24, main session). Tier: DETERMINISTIC rows; every rate is
REPORTED. Line numbers at 9d411a3. Evidence (local, untracked): `.handoff/w1223/ci-1223/FINDING.md`,
`.handoff/w1223/ci-1223/evidence/probe/`, `.handoff/w1223/ci-1223/evidence/touched/teeth.out`.

**#257 l8-g4: a lost input must not read as a count of zero (measurement TRAP).** Where: the x64 capture for ir-diff (L8
G4), caught in review before any hosted run. What happened: to shrink an artifact, a log was cut with `grep target LOG |
gzip > OUT`. The pipeline's exit code is gzip's, so a failed grep left a valid, empty archive. The reader counted 0
records in it. A must-fail control that EXPECTS 0 (a forged trace with no log record) then "fired" on no data, and the
leg read KEEP. Law: a control whose expected reading is 0 proves nothing unless the input it read is shown to be
non-empty. Store or read the input only when a line that is always there was found in it; else the run is unreadable,
never 0. Proof: tools/fake-cap.sh replays stored runs through the real script: 3 of 7 rows red on the old line, 7 of 7
green on the fixed one (REVIEW-l8-g4-r2.md). Same unit, same shape: an overall rule that read a leg WITHOUT output as
"not run" said KEEP over a lost finding (REVIEW-l8-g4-r1.md, B1). Absence needs its own evidence (a job record), or it
is PENDING. Evidence (local, untracked): `.handoff/w1223/l8-g4/`.

**#262 allocation-diff --ablate: an example driver that shows no effect (measurement trap; expectation WRONG twice;
cause narrowed by a flag sweep).** The first README example for `--ablate --no-turbo-escape` was expected to read DIFF
and read SAME (0 | 0) on node v26.8.2. The driver builds `{ a: i, b: i + 1 }` with i masked to 0..1023 and returns the
sum of both fields. The next guess, "the window runs Maglev code", was wrong too: `hot` and `run` reached TURBOFAN_JS
before `start`, and the window stayed at 0 young GCs also with `--no-maglev`. So TurboFan code can be free of this
allocation with escape analysis off. A flag sweep on the same node (one run each for 49 default-on flags picked by name,
such as inlining, elimination, escape and Maglev; young bytes in the window) brings it back (4160 B -> 12,004,536 B)
only when `--no-turbo-inlining`, `--no-turbo-load-elimination` or `--no-turboshaft` is added to `--no-turbo-escape`: so
probably load elimination on the inlined code removes it as well. Why it does not do so in the shipped example is
UNKNOWN. The example now shipped (the research kernel ea2 with other variable names: no mask, `| 0` on the sum, 3000
short warm-up calls) reads 0 -> 11 on the same node and DIFF on node 22, 24, 26 and 27. Rule: a new driver for an
ablation needs a run on each node before a doc or a mock states its verdict; SAME says nothing about why. Tier: REPORTED
(one run per flag, one node). Evidence (local, untracked):
`.handoff/w1225/ablate-docs/evidence/{PREREG-mocks.txt,mocks1.log,mocks2.log,retired-driver.mjs,r1-mutants/run.log}`.

**#263 import-audit-cli [T4]: one red in the 1.8.0 release gate, in the self-test of the old prototype (cause LIKELY,
not proven).** The first full `npm test` on the 1.8.0 release files (2026-12-24, 8560 tests, 8460 pass / 1 fail / 99
skip) had one extra row in the failing set of [T4], the prototype twin: S-1, the `--self-test` of
`import-audit.prototype.sh` at 0d66b3c, with 1 of its 66 checks FAILED. The shipped import-audit passed all its rows in
the same run. No file of the release step is read by [T4]; import-audit.sh, the test and the prototype are byte-equal to
cbfc0e8, and the full run before it (d4901e7 + the changes that became cbfc0e8) had [T4] green. Likely cause: the drain
stall at the 15 s bound, which [T4] can read without a re-run (#214, note of 2026-12-14); [T4] took 63.2 s, against 48.4
s in the run before and 48.5 s in the one after; load on the host can explain that too. NOT proven: rowWhy() of the test
cuts a line over 1000 characters in its middle, and the name of the failed check was in the cut part. The second run on
the same bytes, on the maintainer's word (2026-12-24), had 0 failures and is the release gate. Not built: a rowWhy()
that keeps every FAILED line of a self-test, and a named re-run for [T4]. Rule: a bounded failure text must keep the
line that names the failure, or the red cannot be explained. Tier: REPORTED (1 red in 2 runs). Evidence (local,
untracked): `.handoff/w1225/rel180/FINDING-run1.md`, `.handoff/w1225/rel180/gate-evidence-run1/`.

**#266 allocation-diff outside mutant pass (neon p2 s1): the surviving one-line mutants get rows (TEST
only).** (a) Mechanism, verified 2026-12-08 at e9617bc: 15 of 22 one-line mutants survived the gate set, 5 more died
only on text / sha pins; marker given twice, guard count missing in run k >= 2, the --concurrent-recompilation arm,
`read -r`, the report.txt -f test, `10#`, four grammar fields, the GC kind in the null control and the DIFF multiset,
the guard's MinorMarkSweep and process.exit() counts, and five report / reason lines had no behavioural row. (b) The
shipped tool gives the right verdict on every one of these inputs, so no engine line moves. (c) Measurement trap: a
comment-line pin calibration finds no anchor pins; "fail-open" by VERDICT line counts die() refusals. (d) Node 22:
--minor-ms reads NO-VERDICT, the guard counts 0 (v8.GCProfiler reports a Minor Mark-Sweep as gcType "Unknown" there),
Q-P2S1-MMS22 (a). (e) Five twins (the report / reason lines) cannot flip an exit code; their rows compare the changed
line and the byte equality of the rest instead. Evidence (local, untracked):
`.handoff/research/post-1.0/neon-p2s1-verify/`, `.handoff/w1225/fixes-1224/p2s1/`.

**#268 Test gates: "the pid is gone" was asked of a number, not of a process (fixed, test only).** 2026-12-27. Two full
runs of 2026-12-26 on one macOS host were red by one row each: `test/import-audit-b7stall.test.mjs` "A4 twin" (ledger
pid 37485) and the cleanup row of `test/spawn-cap.test.mjs` (pid 16905). In both the process had been collected before
the check (CONFIRMED: the tool's wait, node's exit event); that another program held the number is INFERRED, its owner
was not recorded. `kill(pid, 0)` says only that a number is in use; macOS wraps at 99999 and one full run moved about
42,000 numbers in about 9 s. Fix: `test/pid-identity.mjs`, a record { number, time at which our process existed }; the
present owner is a stranger only when it started > 2 s after that time (the slack of [H7-identity] in
`test/import-audit-census.test.mjs`); an unreadable start reads alive. TRAP: the time must be early. A pid from a ledger
takes the ledger's mtime; "now, after the run" keeps the false alarm, because the number can be taken again during the
run. TRAP: a group is the other way round: its record is its END, since members are born after the leader. TRAP: `ps -o
lstart=` prints in the locale and zone of the caller; pin LC_ALL=C and TZ=UTC0. Left: a number taken again before the
last line of a ledger with several lines; an owner born within the 2 s; SIGKILLs that ask nothing first (list in
SITES.md). Rule: a number in use proves nothing about whose process it is; ask for the start time. Tier: DETERMINISTIC.
Evidence (local, untracked): `.handoff/w1227/pid-gone/` (SITES.md, evidence/PLANTS-FINAL.txt: 16 sites, a real leftover
red on both files, a stranger red on the old file only).

**#272 ir-diff tests: three TRAPS met while the fixtures and rows were written.** 2026-12-24 / 25, one darwin-arm64
host, codes and text only. (a) V8 prints non-ASCII glyphs of its own: the `DidntThrow(...)[...]` line of a Turboshaft
graph carries domino characters (136 such lines in the recorded corpus), so a check "the fixture is ASCII" goes red on
correct data; the check now names that one line shape and counts everything else. (b) A root with a self-test quotes its
own tool text, so a mutant anchor can match twice in the file: cut self_test() out first, then count the anchor in the
rest and demand exactly one match. (c) A run whose log folder did not exist reported exit 0 and left no log: the inner
script ended on an `echo`, not on the tests' exit code. A gate is read from its logs, and a missing log is a failed
gate. Evidence: `.handoff/w1225/ird-g2a/evidence/{b0,b1,b2}/`.

**#273 ir-diff mock cases: two expects written before the first run were wrong or weak (test-design trap; no tool
defect).** 2026-12-26, one darwin-arm64 host, codes and text only. The 16 cases were frozen by checksum before any run.
(a) limit-same-name expected the reason "2 units of 'target'", a later check in the script; the tool prints "the trace
holds 2 Begin and 2 Finished line(s)", the text its own self-test pins. The verdict was right on five nodes. (b)
wb-smi-vs-wb-obj expected only `StoreWB`: a tool copy that dropped the barrier kind, and one that counted stores without
a barrier, still passed; the review found it. Rule: for each expect name the check that runs FIRST for that input, and
run one mutant per word of the claim, not one per case. Evidence:
`.handoff/w1226/ird-rest/evidence/g3a/INTAKE-AMENDMENT.md`, `reviews/REVIEW-b5-g3a-r1.md`.

**#277 A broken copy of the tool that cannot be read is no proof that a row bites (test-gate lesson; fixed before
landing).** 2026-12-27, tests and the x64 capture of `allocation-diff --ablate` / `deopt-diff --ablate`. Two readers
written by two coders had the same hole. A row is trusted because a copy of the tool that drops the flag must read
otherwise. Both readers took "otherwise" from any report that was not the expected one, so a copy whose run lost the GC
line that mattered (the race of #138), in a leg that must read 0,0, counted as "the copy fails, as it should". In the
capture's reader two lost lines and a missing guard count counted too, and the row read KEEP. Rule: the control's own
reading is held to its own expected classes and to the same "can this be read" conditions as the row; anything else is
NOT READABLE. (The suite law "null is not zero".) Traps found on the way. (a) A status line with a blank in one value
("no version") shifted the fields of the program that read it, so one leg whose setup step failed would have kept all
ten rows undecided; it had been tested only with the version present. Test the reader of a line with the writer's own
output for an EMPTY input. (b) A byte-for-byte parity with the old root does not see which side ran first when both
sides start node with the same argv: the fake node must log where it ran. Open for allocation-diff's diff mode. (c) A
list of allowed differences must count its matches in the ORIGINAL text: two entries that undo each other both counted
as used. (d) A ruling that lets a known race pass (LOST1) dropped a condition of the older ruling for the same race
(`old 0 in the window`) and set no limit on how often it may happen; a tool that loses a line in every ablated leg
stayed green, 16 of 16. Ruling: Q-DDAG-LOST1 (a), 2026-12-27: `old 0 in the window` in both counts lines (they show run
1 only) and at most one LOST1 per run of the test file; the same broken tool is now red in 4 tests. In the capture more
than one LOST1 among the 20 runs of a row on one leg stops and asks. The number one is a choice, not a measurement. (e)
macOS `tar` adds `._*` entries that a reader of the archive refuses as unplanned. Tier: DETERMINISTIC for the tests; the
capture is REPORTED. Evidence (local, untracked): `.handoff/w1227/dda-gates/reviews/REVIEW-G3b-B3.md` (B1, B2),
`REVIEW-G3b-B2.md` (B1, RULING), `REVIEW-G3a-B2b.md` (N1, answer 5). linux-x64 (2026-12-29, REPORTED): run 52394008475
of research-capture-l3.yml at e553958, ubuntu-latest, seven node versions (22.23.5, 22.24.0, 24.22.3, 24.24.0, 26.8.2,
26.13.1, 26.15.0), 20 calls per row and version (AA-3 is read from those of MF-D1): ten of ten rows read as expected, no
lost GC line. `.handoff/w1227/dda-gates/u3/VERDICT-u3.md`.

**#278 allocation-diff: two GC line counts of a live v22 run are not stable, so a live golden cannot pin them (mechanism
OPEN; not a tool defect).** On v22.23.5 the same command on the same root printed "GC line(s) before the fence / after
end" as 20 / 7 in one run and 19 / 6 in the next. CONFIRMED: the old root b56ed024 shows the same variance, and argv,
env, cwd and open files of the node child are identical on the old and the new root; so a change of the tool does not
cause it. The verdict was the same in every run. Why one GC less falls outside the window in some runs is not recorded:
OPEN. On linux-x64 (run 52394008475) the two counts also moved between identical calls on v22.24.0 (MF-A1), v26.8.2 and
v26.13.1 (AA-1); on v24.22.3 (MF-A3) the count after end of the ablated leg followed the length of the driver path, 8 at
36 characters and 7 at 120, 10 of 10 each (base leg: 7 at both). Rule: compare a live golden by verdict and exit code;
before blaming a diff for a changed count, repeat the capture on the OLD root. Tier: REPORTED. Evidence:
.handoff/w1227/d8-g1/reviews/REVIEW-g1a-b1.md (point 4) and evidence/rev-g1a-b1/.

**#279 test/allocation-diff.test.mjs: one selected mutant row starts the whole mutant pool (OPEN limit; worked
around).** kills() launches every mutant when any "MUST FAIL", Y6 or Y7 row is selected (the "revert check" row of one
mutant starts only the unmutated copy). A name filter therefore does not make such a run short: three runs with caps of
110, 130 and 95 s ended rc 142 with no verdict. Work-around used here: a scratch clone of the test file whose kills()
launches only a named set, with the diff to the real file kept as evidence and one emptied mutant as the control. Since
G1a the --d8 mutants (36, since G1b 61) are in test/allocation-diff-d8.test.mjs, where a selected row starts its own mutant and the next
two, never the whole pool; the old file still has the limit, and since G1b the file split off from it,
test/allocation-diff-t2.test.mjs, has it too. A cap that ends a run is no verdict: the pool stays "not
run", never "green". Tier: REPORTED (run logs). Evidence: .handoff/w1227/d8-g1/evidence/g1a-b2/clone.diff and
ctl-empty.tap, evidence/p22/hold4.out and hold5.out.

**#280 a mutant's reason text proven on bash 3.2 only would have been red on every ubuntu job (caught in review, before
landing).** MD8-IDNUL replaced `tr '\000' '?'` with `cat`, so a NUL byte reached a command substitution. bash 5 then
prints "warning: command substitution: ignored null byte in input" on stderr; bash 3.2 prints nothing. The row was red
as declared, but the reason regex did not match. Rule: a mutant table is proven on both bashes, not only the tool. Tier:
DETERMINISTIC for the table (its file runs in CI on macOS and ubuntu). Evidence:
.handoff/w1227/d8-g1/evidence/rev-g1a-b2/{real-b5.tap,idnul-bash5.out}.

**#286 a self-test whose runs are all alike cannot see that a per-run check reads run 1 only (CLOSED).** A mutant that
took run 1's record for every run survived 145 rows; with it a run 2 that lost a line read ZERO. A check "in every run"
needs a row in which only a later run is bad (RE14). Tier: DETERMINISTIC. Evidence (local, untracked):
.handoff/w1230/d8-g1b/reviews/REVIEW-B1b.md N1.

**#287 a list that says which test file runs which mutant must also be checked against the file (CLOSED).** When the
mutant table was split over two files, a test proved that every mutant is in exactly one list and that the named file
exists. A mutant moved to the list of a file that does not run that list still ran nowhere, with every test green (found
in review, before landing). The test now reads each named file and wants its three lines: the pool with its list, the
registration, the check of what was registered. Tier: DETERMINISTIC. Evidence (local, untracked):
.handoff/w1231/d8-g1c/reviews/REVIEW-U1-U2.md B1.

**#288 LEDGER #250 in a shipped self-test, seen for the first time in a whole run (CLOSED for allocation-diff, #250).**
The d8 mutant file run whole on macOS: 3 of 61 self-tests had one extra red row (43 or 53), `ok no x1` where fd 3 was
open. Only mutants that demand exact rows show it; a mutant that accepts extra red rows hides a false red. A run of the
same file in pieces (118 of 118 on both bashes) did not see it. Rule: run a test file whole, as it is committed, before
it lands. Tier: REPORTED. Evidence (local, untracked): .handoff/w1231/d8-g1c/evidence/timed/after-d8.tap.

**#289 a hang limit taken from a run of one file alone is too short in a full run (test-gate TRAP; fixed for
alloc-per-op).** 2027-01-01, darwin arm64, node v26.8.2. Row C-23 of test/alloc-per-op-cli.test.mjs had a limit of 31 s,
ten times its 3.1 s in a run of its own. In the 14 local full runs before push B it took 6.0 to 7.4 s (one on
2026-12-03: 13.0 s; CI legs: up to 15.6 s). The first full run with test/allocation-diff-d8.test.mjs (3 self-tests at
once) beside it took 11.9 s; the next one, with test/allocation-diff-t2.test.mjs (6 more) too, ended it at 31 s: 1 red
of 9775, no wrong result. LIKELY cause: the load of the new neighbours; other early rows were about 3 times slower too;
not reproduced. Rule: take a hang limit from the slowest full run, and after adding a file that starts many processes
compare the row times of its neighbours in the sorted list with the run before. Tier: REPORTED. Evidence (local,
untracked): `.handoff/w1231/pushC/evidence/run1/`.

**#290 a self-test that gains rows also needs more time in its slowest variant, and that variant runs in CI
(test-gate TRAP; limit raised).** CI run 53093554980 (bdb67aa), 2027-01-01: 12 jobs green, the four macOS "part 2/2"
jobs red, one test each: the allocation-diff self-test under the NUL shim (every awk call goes through a perl pump, the
slowest variant), ended at its 630 s limit. The rows printed last were all ok; the last one was row 71 of 146 on node
26, 108 on node 22, 110 on 26.8.2, 119 on node 24. Local, both variants side by side (darwin arm64, one run, host
PRELIMINARY): plain 55.2 s, shim 96.9 s, 146 of 146 ok in both. Scaled by the time those four rows had there, a whole
run on the four legs needs 1372, 848, 811 and 703 s (estimates). The limit, set from a 200.4 s run, is now 3600 s,
2.6 times the slowest estimate. TRAP: the first estimate (850 s) came from one leg; read all of them. Rule: when a
self-test gains rows, compare its slowest variant on the slowest CI leg with its limit before the push. Tier:
REPORTED. Evidence (local, untracked): `.handoff/w0102/ci-nul/`.

---

## E. Process lessons

**#57 Nested `.git` under `audit/` breaks WebStorm (2026-11-05).** A reviewer's repro left broken nested git repos
(bytecode-budget B21); the git panel errored. Rule: build repros under `mktemp -d` and delete, or rename `.git`
after use. Evidence: memory `audit-nested-git-webstorm` (local, untracked).

**#58 Cross-lane `pkill -f` by pattern (burst 39).** A lane's `pkill -f` killed the sibling lane's first deopt-diff
run (redone). Rule: never pkill by pattern; kill only self-started PIDs; stated in every later brief. Evidence:
HISTORY b39 (local, untracked); memory `lanes-no-pkill-pattern`.

**#59 `GIT_EDITOR` leaks into tests (burst 9).** An emulated git < 2.32 test row passed only because the agent shell
had `GIT_EDITOR=true`. Rule: git-spawning tests pin or strip editor env; run with and without. Evidence: memory
`agent-harness-git-editor-leak` (local, untracked).

**#60 Private `mktemp -d` per lane (burst 18, 2026-11-03).** Two parallel coders shared scratchpad dirs; MANIFESTs
interleaved and `rm -rf` deleted peer files. Rule: every coder / reviewer brief names a private `mktemp -d`.
Evidence: memory `parallel-coders-private-tmp` (local, untracked).

**#61 Coder edited the live root during its own test run (burst 26).** The edit landed 9 s into the run; the run was
discarded and the reviewer's clean run was 149/149. Rule: test on an overlay or frozen copy, never the live tree.
Evidence: HISTORY b26 (local, untracked).

**#62 Park rejected diffs against the overlay base, not HEAD (burst 6, 2026-11-02).** A first-cut reset to HEAD would
have wiped the approved uncommitted B1 (same file as rejected B2). Rule: park with `--base <overlay>/base`. Evidence:
`~/.claude/LESSONS.md` (outside the repo).

**#63 A literal REJECT gets one in-burst fix round (burst 7, 2026-11-02).** Burst 7 stopped at ~150K tokens on a
literal engine REJECT with a one-line fix; a design REJECT still stops. Evidence: `~/.claude/LESSONS.md` (outside
the repo).

**#64 The git guard scans heredoc text; sweepers are one-criterion and cannot Write.** Writing a file whose content
merely mentions a history-changing verb via heredoc/echo is denied as a whole: use the Write tool, then `cp`. Two
3-4-criterion sweeps returned only SPLIT (burst 17); one criterion per sweeper, orchestrator saves tables. The
maintainer strips `Co-Authored-By` from `.handoff/COMMIT_MSG*.txt` (burst 29). Evidence: `CLAUDE.md` (Git section);
memory `haiku-sweeper-one-criterion`, `commit-msg-no-coauthor` (local, untracked).

**#75 ibd U1 reject lessons (b52-b55).** (a) Exit-status overload: a tool error was read as "no glue" (the glue scan's
failure and its "clean" answer shared one status); the scan now prints `clean` / `glued` and a scan failure dies exit 2.
(b) Base-8 arithmetic on a user digit string: `=09` in `(( ))` is an error; the bytecode report now reads the limit
as `10#$3`. (c) A ruling whose premise was false (Q-IBD-3 (a), "a rerun works", REVIEW-b1-r1 blocker 3) and a ruling
option that misstated its model (Q-IBD-6 as first worded misstated bb's order; corrected by the maintainer the same
sitting): read the cited script before writing "as X does" into option text. (d) Hoist past an unvetted write: moving a
spawn above a write must carry the write's failure modes into the preflight; addendum A1's "Nothing else moves" missed
it (REVIEW-b1r-r2 blocker 1). Evidence: `.handoff/evidence/u1/REVIEW-b1-r1.md`, `REVIEW-b1r-r2.md`,
`REVIEW-b1r2-r1.md` (local, untracked).

**#88 G0: rulings and process.** (a) Q-B58-ALIAS: after round 2's REJECT the maintainer ruled that every name ls-files
does not match gets the inode sweep (not only non-ASCII names), because an ASCII-typed `--before` can open a tracked
non-ASCII file on APFS (U+212A, sharp s, U+FB01 aliases; rc 1 on old and new) and the audit rubric makes a wrong
verdict a fix however rare. Cost: +1 git spawn on every untracked `--before` (3 / 2 / 1). Real reach: the sweep lists
`--before`'s directory and below, so a tracked hard link elsewhere in the repository stays undetected; -h says that,
not "everywhere". (b) The b57 cross-check found that the first-pass fixes of seven audit findings (five fix forms)
would have regressed; the shared lib took the cross-checked forms. (c) R2 (full stdout pipe drops V8 records) reaches
deopt-diff too, not only bytecode-budget; it is ruled to G1, G2 and G5, not G0. (d) (superseded b70, #117: the trap is now `interrupted (SIG<X>)` in lib/prologue.sh) ic-diff's INT / TERM trap (`die
"interrupted"`, src/ic-diff.sh:815 and :833) can now give `VERDICT X` and then `VERDICT NO-VERDICT` in the report,
exit 2: accepted, the last line matches the exit status. Evidence: `.handoff/RULINGS-b58-g0.md`,
`.handoff/RULINGS-b57-audit.md`, `.handoff/PLAN-b58-g0.md`, `.handoff/evidence/REVIEW-b58-g0-r1.md` (local,
untracked).

**#141 b101: FACTS listed a non-live row as live (the cli TASK 3 re-spawn).** The b100 FACTS table for the G-B sweep
counted the cli TASK 3 re-spawn row among the rows that run a live measurement; its child exits at preload, so no
selfCheck VOID can reach it, and the coder's FORCE-V run showed 5 VOID diagnostics, not 6. Ruled Q-B101-T3RESPAWN (a):
revert it to strict. Rule: a FACTS "live" label is a claim to run, not read: the brief for a predicate widening names
the probe that proves each row reaches the branch (FORCE-V here), and the plan's count is checked against the probe's.
Evidence (local, untracked): HISTORY b101, `.handoff/archive/1.1.2/b101/GB-B1-review/`.

**#142 b101: two coder / reviewer runs started while quiet-lock was held by another package.** The GB-B1 r1 reviewer ran
one ~15 s cli test file while LiteABGate held the lock, and the GC-B1 coder ran ~40 s of bash-5 self-test spawns while
bench-audit held it. Both runs were untimed and no timing was claimed from them; the cost fell on the holders, whose
timing windows may be perturbed (recorded in the b101 shared notes). Rule (the suite quiet-host rule exempts only tests
that spawn no processes): a brief that runs spawning tests checks `quiet-lock.mjs status` first and starts only when
the lock is free. Evidence (local, untracked): HISTORY b101.

**#143 b101: a count sweep must also grep the bare number near the tool's key.** The GA self-test bump 83 -> 85 was swept
by grepping the rendered text `83 check`; it missed the table literal `{ [AD]: 83 }` in test/nonpath-cr-refuse.test.mjs
A3 (the live allocation-diff self-test pin), which only the closing npm test caught (runs 2 and 3: 1 fail; fixed: live 85,
the 861f3d3 side stays 83 via OLD_COUNT; review APPROVED r1; file re-run 395 / 395 on both states). Rule: a sweep for a
changed count greps the rendered phrase AND the bare number beside the tool's key (`[AD]: 83`, `ad.*83`), in tests as
well as docs. Evidence (local, untracked): HISTORY b101, `.handoff/archive/1.1.2/b101/A3PIN-review/`.

**#144 b102: a docs brief's line list is not the stale-site list.** The b102 docs r1 review REJECTED a Sonnet helper's
draft with 4 LITERAL doc-truth blockers: (1) a producer site named by the wrong call (the CHANGELOG RISK site said "the
DEOPT_AWK call"; the producer is tier_fn's printf | awk, :556 at 6643647); (2) counts measured in the b101 review stated
as asserted (now "measured in b101 review (REPORTED, not asserted)"); (3) an invented claim and a weakened rule (the
#142 entry); (4) ROADMAP section 3 carried a stale release order (and 1.1.1 STATUS), OUTSIDE the brief's line list. One
fix round; r2 APPROVED (3 NITs also raised in r1; their text is not recorded here). The orchestrator's stale-phrasing
grep before r1 found no leftovers (HISTORY b102). Rule: a docs brief's line list is not the stale-site list -- sweep the
whole file for the changed fact (here: the release order), not only the lines the brief names. Tier: process (no gate).
Evidence (local, untracked): HISTORY b102; NEXT.md b102 FILLERS 51 (the line-list fact; the brief was not saved);
`.handoff/archive/1.1.2/b102/DOCS-review/` vs `DOCS-review-r2/` (r2's ROADMAP :230 fix lies outside every r1 helper
hunk).

**#148 b107 FILLER 74 (a): a ruling that listed only some fail-open forms left the crash form open (Q-B107-DIFF2 -> DIFF3).**
Q-B107-DIFF2 (a) made the codes-only exit 2 of a must-differ shape-diff-live row reject a `shape-diff: ` die line and
usage text; the G-L B2 r1 review found the per-function reasons still passed (REVIEW-GL-B2-r1, DESIGN): "driver exited
...", "unreadable shape trace", "elements kind unknown", "null control", "no execution evidence" are all exit-2
NO-VERDICTs that are not a measurement (shape-diff.sh:805 JWHY is a per-function reason, not a die), and a crashed
child reads as one. Ruled Q-B107-DIFF3 (a): the exit 2 passes only with >= 1 `<fn>: NO-VERDICT -- ` line and every such
line the UE-diff reason or the warm-up guard (an allowlist); one throw row per rejected form (C1, eb419a9). Rule: the
option text of a tier gate lists EVERY non-measurement exit (die, usage, crash, each per-function reason) and accepts by
allowlist, never by the forms someone thought of. Evidence (local, untracked): `.handoff/b107/RULINGS-b107.md`, eb419a9.

**#150 b107 FILLER 74 (c): PLAN-SD-X planned on a prototype twin that an earlier refusal shadows.** PLAN-SD-X assumed
the prototype's raw `unknown option` echo at proto:1017 was reachable for a CR / LF option name; an earlier refusal at
proto:1006 answers first, so a twin keyed on 1017 would never run (G-X B2 brief). The shipped shape-diff labels that
refusal `option name` (Q-B107-SDULABEL (a)); the other bash tools say `unknown option`. Rule: a plan that names a twin
or a mutant site censuses the site first (which refusal answers a given input), then plans on it. Evidence (local,
untracked): `.handoff/b107/BRIEF-GX-B2.md`, `.handoff/b107/RULINGS-b107.md`.

**#165 csd-130c sweep (unreleased; the gap landed in b15ef19, fixed in b88606f): a new root joins many hard-coded per-root test rosters, and no plan task named four of them.** Adding code-size-diff as the seventh root, a Haiku sweep for lists that name shape-diff but not code-size-diff found pack.test (planned) and four that no G3 task named: out-input-refuse, nonpath-cr-refuse, audit-x6 and final-trap. Writing PLAN A14-1 (the out-input-refuse rows; the rows themselves are unit G3-B3) then found an ENGINE gap: the new root never reset OUT_NAMES, so an inherited env value joined rep_refuse unquoted (`*` globbed the cwd), where ic-diff and shape-diff reset it (Q-B107-SDOUTNAMES (a)); it was fixed in the next engine batch (PLAN A14-6). Rule: before planning a new root, sweep every test roster and census that lists roots, and plan a task per gap; a roster gap can hide an engine gap, so read what each roster checks. Evidence (local, untracked): `.handoff/csd-130/SWEEP-rosters-csd130c.md`, `.handoff/csd-130/PLAN.md` A14; A14-6 landed in b88606f.

**#172 class-window cw-r3f (2026-12-01): a tokenizer-premise closure is re-attacked by an outside model first.**
cw-r3f (2026-12-01): two outside-model attacks on the class-window prototype (neon 101 cases, Fable 238; 6 root
families T1-T5 + FOREIGN; 27 merges / 89 cells (neon 22 / 69, Fable 5 / 20) of fail-open wrong ONE on 9648ef9e,
plus 31 span-only cases (neon 24, Fable 7)) falsified three premises of the R3 closure (exact member flags, escaped
names never keywords, every `class <T>` pair a declaration). Fix round FIX-1..6 (exact NumericLiteral, `...`
token, escape refusal, header / heritage checks, raw-text tripwire): re-attack 0 WRONG over 1356 cells; 140
mutants, 0 survivors; costs counted (12 attack cases + u3 N03, 0 real-code cells). Law: a closure argued from
tokenizer premises is re-attacked by an outside model before it ships.
Evidence (local, untracked): `.handoff/class-window-selfrun-r3/HANDBACK.md` :1039-:1045; `.handoff/cw-131/FACTS-r3f.md`.
Unit cw-131.

**#202 csd-130f G3-B3 r1: a parenthetical enumeration inside a rule was read as exhaustive (FILLER 187).** A spec that
says "every X" lists X by a sweep of the code. The same class: csd-130j docs r1 B1, a CHANGELOG roster list. Tier:
process rule. Evidence (local, untracked): `.handoff/csd-130/REVIEW-g3b3-r1.md`; csd-130j docs r1 B1 (file not located).

**#203 csd-130f G3-B4 r1: a history claim in a spec carries the command that proves it (FILLER 188).** A16-4 said "not
in git history" without `git log -- <path>`; the review found research/code-size-diff/ code-size-diff.prototype.sh on
main at 21675f0 (sha8 45375555; earlier 4dc6a53, f572f08). Class DESIGN, ruled Q-CSD130F-A0TWIN (a): add the PROTO-form
twin (PLAN.md A18). Tier: process rule. Evidence (local, untracked): `.handoff/csd-130/REVIEW-g3b4-r1.md` B1.

**#204 csd-130j docs r1 B2 / B3: a docs helper used "EXACT" as a tier and called an in-npm-test lane STATISTICAL (FILLER
206).** Every claim names one of the three tiers (a sub-class is written "EXACT (DETERMINISTIC)"), and a lane's tier is
read from where it is gated, not from its repro statistic. Tier: process rule. Evidence (local, untracked):
`.handoff/csd-130/REVIEW-u3-docs.md`.

**#205 csd-130k K-5: a committed test that anchors an exact source line binds every batch that edits that line (FILLER
207).** G-R's planner cut B1 (run.mjs WANT_TOOLS :24) apart from B2 (the qa M1 twin re-anchor,
test/code-size-diff-qa.test.mjs :176), so B1 alone would be a red commit (an exact-once `editOnce` mutant literal).
Rule: before cutting batches, sweep every test for literal anchors of the lines a batch edits, and keep each anchor fix
in the same commit. Confirmed in csd-130l: the B1 coder's anchor sweep found exactly that one. Tier: process rule.
Evidence (local, untracked): `.handoff/csd-130/PLAN-mocks.md` K-5.

**#206 csd-130l G-C B2 r1: a planner case row credited the README with a guarantee it does not give (FILLER 212).** D3
"an added function reads SAME" vs README :350-352 "an edit outside its body ... can move it" (#159); the static teeth
review caught it before any run. Rule: case claims cite the sentence they rest on, and a SAME claim checks the tool's
own Limits first. Tier: process rule. Evidence (local, untracked): `.handoff/csd-130/PLAN-mocks.md` K-15.

**#207 csd-130n f204 r1: a brief's "NeverOptimize: 0 hits in LEDGER.md" came from a grep piped through `| head` (FILLER
219).** The pipe cut the #161 hit; the helper built a bullet on it and the review rejected it. Rule: a "0 hits" / "N
hits" fact in a brief comes from `grep -c` (or an untruncated grep), never from a `| head` view. Tier: process rule.
Evidence (local, untracked): `.handoff/csd-130/evidence/docs-csd130n/REVIEW-docs-f204-r1.md`.

**#208 csd-130o audit M1 / M2: a new root re-implemented shared-shape code and lost two properties its siblings had
(FILLER 220).** Lost: the audit-fix F9 `--runs` form (`{1,2}` + 10#, all six older roots) and the "stanza with no
default line reads ?" rule (MAGLEV_AWK :318 in the same file; inlining-budget-diff :342; M2 is #166). Rule: a new root
runs a port checklist of every sibling audit fix (LEDGER B / F) before AUDIT-READY. Tier: process rule. Evidence (local,
untracked): `audit/2026-11-29-code-size-diff/orchestrator/TRIAGE.md`.

**#209 ORPHAN HANG: five awk processes pinned five cores (main session, 2026-11-29 ~10:57Z; measurement trap; FILLER
208).** Five /usr/bin/awk processes (PPID 1, ~100% CPU, 1.0-1.3 GB RSS) pinned five cores (csd-130i / j PRELIMINARY).
Source test/fixtures/code-size-diff/replay-node.sh :97-100: macOS awk 20200816 returns `index(s, "")` = 1, so an EMPTY
RN_OLD loops forever (same awk behaviour as #163); the G4-B4 mutant m7 (`.handoff/csd-130/evidence/g4-gate/mkmut.mjs`
:16) and the csd-130h reviewer probe delete the `[ -n "$old" ]` guard; capSync's 60 s cap killed bash, not the awk
grandchild. Fixes (test code, own batch + review): (a) the awk guards `lo > 0` itself; (b) the spawn cap (capSync /
armCap) kills the process group; (c) after every mutant / revert batch, check `ps` for PPID-1 leftovers. (a) fixed in
3b3fccb (lane E T1: the capdir-rewrite awk refuses an empty `from` itself, exit 9); (b) open for capSync's other callers
(3b3fccb runs the replay spawns in their own process group under a 20 s cap; capSync has the opt-in `opts.group`, b72,
test/spawn-cap.mjs :23-30); (c) done every burst since csd-130l. Memory `capsync-orphan-awk`. Tier: process rule; the
process count and RSS are REPORTED (one session). Evidence (local, untracked): the mkmut.mjs path above.

**#227 audit 2026-12-08 (suite-run): a verified fix stack is verified only for the findings its author saw (K-1).** The
cross-checker's stack (b850ac12) closed 11 findings and three test files passed on it; it never saw the opus auditor's
SR-opus-1, and its per-pair baseline check (a text compare) is bypassed by that finding's letter-case spelling
(`--baseline PKG/BENCH` with a pair named `lite`: exit 0, files in bench/lite; measured by the triage session). The
sr-150-fix unit therefore started from the stack but took M3 through `lite_in` (by -ef) instead of its text compare
(#220 M3, M4). Rule: before a fix unit starts from a cross-checker's stack, run every OTHER auditor's reproduction on
it. Tier: DETERMINISTIC (fake tools). Evidence (local, untracked): `audit/2026-12-08-suite-run/orchestrator/TRIAGE.md`
sections 2 and 7.

**#237 test runner (L11 research, r-l11): a `( sleep N; kill ) &` watchdog inside `$( )` holds the substitution's pipe
open for N s (process trap; the runner was fixed in research; run1 aborted).** In r-l11's own probe runner (not a
shipped file), a watchdog written as `( sleep N; kill ) &` inside a `$( )` command substitution kept the substitution's
pipe open for the whole N s, so each capped call took the full 120 s (the watchdog's `sleep 120`); the runner (pid
55320) and an orphan `sleep` (pid 62745) were killed by PID, and run1 was ABORTED and moved to
evidence/run1-aborted-watchdog/. Its R0 lines equal run2's (run2: 2026-12-10T06:11:04Z..06:11:06Z, load1 3.02 -> 2.86,
no busy node process >= 10%). Fix: `perl -e 'alarm N; exec @ARGV'`, with no watchdog process. Rule: a watchdog for a
command captured in `$( )` is `perl -e 'alarm N; exec @ARGV'` (no watchdog process), never a backgrounded `( sleep N;
kill )` subshell. Tier: process lesson; the 120 s per capped call is REPORTED (one session, the research runner). No
ruling. Evidence (local, untracked): `.handoff/research/post-1.0/l11/PROGRESS.md` (run1),
`.handoff/research/post-1.0/l11/evidence/`, `.handoff/PROPOSAL-l11-ptr-compr.md` section 6.

**#242 process: a quiet-lock wait loop written as `until $QL status` spun 3.5 h under zsh on a free lock (cause
CONFIRMED: zsh does not word-split an unquoted variable; l13-tests G1-B1, 2026-12-10).** The G1-B1 coder's background
wait loop, `QL="node .../quiet-lock.mjs"; until $QL status; do sleep 20; done`, ran 3.5 h (REPORTED, one incident)
before the maintainer flagged it; the lock was free (the maintainer: "I occupied it myself a few times - so its
doable"). The Bash tool runs zsh, and zsh does not word-split an unquoted `$QL`: the shell looked up the whole string
"node /.../quiet-lock.mjs" as one command word and failed on every poll with rc 127, whatever the lock state. It was
never lock contention. The first diagnosis blamed lock starvation and was wrong, and the orchestrator's replacement
loop had the same bug. Same family as the L13 harness slip in #239 (zsh `$SEEDS` not split in a parity run, re-run
through bash) and as the S5 census note. A variable holding a command line works inside a `bash script.sh`, not in a
Bash-tool one-liner. Rule: in a Bash-tool loop write the command literally (`node ~/.claude/hooks/quiet-lock.mjs
status`), or use a shell function, or put the loop in a .sh file run with `bash`; when a loop seems stuck, run its
status command by hand and compare rc before blaming contention; an agent never ends its turn on a pending background
run. Related rule (the lock itself): on BUSY, one background shell wait loop, then one run; no model polling. No
ruling. Tier: process lesson, no gate; the 3.5 h and rc 127 are REPORTED (one incident, as the l13-tests block of
NEXT.md and the memory note give them; not re-measured). Evidence (local, untracked): `.handoff/NEXT.md` (l13-tests
block, LOCK INCIDENT), `.handoff/research/post-1.0/l13/PROGRESS.md` (the `$SEEDS` slip); memory note
`lock-wait-loop-starvation.md` (maintainer memory, outside the repo; l13t G1-B1, 2026-12-10).

**#248 A research runner hashed its frozen expectations file and never read it, so "23/23 vs frozen" hid two missed
details (F-L12-2; the shipped real-code test reads the file, L12 G5).** The L12 research drop (rechecked 2026-11-29)
said "23/23 PASS" and "exact match vs frozen expectation" for its real-code lane. Its frozen TSV (sha256/8 6e1277d5,
written 00:15:18Z) says R5.1c "reg stays 15" and R5.2 "reg(15->16)"; the measured values are 18 -> 18 and 18 -> 19.
The runner was last edited at 00:38:56Z, after two measured R5 runs (00:36:30Z and 00:37:33Z), and it asserts
`reg(18->19)`; it hashed the TSV and never read it. What held: every expected verdict (8 of 8 cases). What did not: 2
frozen details (the R5.1c and R5.2 Register count), and the R5.1c nocell 9 -> 10 was not predicted; the R5.2 assertions
were written after the measurement (recheck L-1, D-10). The numbers are REPORTED, of a research prototype. Rule: a
runner READS the frozen expectations file and compares every value against it, and it keeps the log of a failing run;
a pinned hash alone proves the file did not move, not that the runner used it. test/bytecode-budget-realcode.test.mjs
now does both: it builds each expected line from `EXPECT.tsv` at run time (the sha256 is pinned too), states the
`changed:` lists a second time as literals (CHANGED) so a wrong EXPECT edit and a wrong builder cannot cancel out, and
a failed comparison keeps its `fail-*` directory. No ruling. Tier: DETERMINISTIC for the shipped test; REPORTED for the
research timeline. Line numbers at e66cf61. Evidence (local, untracked):
`.handoff/research/post-1.0/RECHECK-bytecode-context.md` (L-1, D-10), `.handoff/research/bytecode-context/STATE.md`
(F-L12-2), `test/fixtures/bytecode-budget/r5-node-26.8.2/EXPECT.tsv`.

---

## F. Open / known limits

**#65 O-2: bash 3.2 `set -u` exit 0.** Post-1.0, MAINTAINER DECISION; decided in b45
(RULINGS-b45-finding2.md Q-F2a / Q-F2b: fixed now, superseding the post-1.0 deferral). Evidence: `.handoff/NEXT.md`
lines 33, 74; mechanism (EXIT trap sees `$? = 0` on 3.2.57): `.handoff/research/post-1.0/RESEARCH.md:285-287`
(local, untracked). Closed by Q-F2a (b45) for the `set -u` fail-open: the EXIT trap now maps
rc 0 without FINAL=1 to 2 (CHANGELOG "Q-F2a (G-FINAL)").

**#66 MD-58: the `--v8-flags` allowlist checks a numeric value's FORM only.** `--max-inlined-bytecode-size=NaN`
(also `=/etc/passwd`, `=*`, `=2^53+1`) passes; real node exits 9 on every run and the tool fails closed later as
NO-VERDICT. Maintainer ruling: "Record as known". Evidence: CHANGELOG lines 421-423; ROADMAP.md:264.

**#67 The nul-awk shim cuts stdin only.** A file operand reaches the real awk as is; every NUL path the mutant rows
exercise is a stdin pipe. Evidence: `test/nul-awk.mjs` lines 10-17.

**#68 The 3.8 h allocation-diff "M18" local hang: cause not recorded (LEAD).** The Q-H1 `npm test` hung about 3.8 h in
the alloc M18 mutant row and the maintainer killed it; a rerun on a fresh copy took 862 s with M18 at 51 s (local
timings, REPORTED, one run). Evidence: `.handoff/evidence/b37-npmtest/qh1-killed-hang/` (local, untracked); HISTORY
b37.

**#69 The 2026-11-04 audits -- per-id status NOT mapped here (UNVERIFIED).** The five audits' findings are Phase 7
work; their per-id status lives in the audit chain and the b42 triage / rulings (`.handoff/RULINGS-b42-audit.md`
(local, untracked)), not in this ledger. Ids already closed by a ledger entry are named in entries #21, #22, #24;
`.handoff/RULINGS-b42-audit.md` rules on the bb and dd findings, plus alloc / ic under Q-ENV (alloc A2 / A6, ic I2 /
I6) and Q-DD4a (alloc A3 / A5).

**#70 G-SHLIB (b48), G-DDAWK (b50): dd audit argon 2026-11-07 -- A1a / A1b / A2 / A3 / A4 / A5 CLOSED, A6 OPEN.**
Closed by G-SHLIB (Q-SHLIB-A2, CHANGELOG "G-SHLIB"): A1a (logical `is_tracked` dir; STAGE_ABS_B / _A decoy, a
symlink before `..`) and A1b (`resolve_links`: a relative link in a symlinked dir) on bb and dd, A2 (`live_tops`
swallowing git errors, `2>/dev/null || true`) on bb and dd. Closed by G-DDAWK (b50, CHANGELOG "G-DDAWK"): A3
(DEOPT_AWK greedy tails, CR / `[` / `]`), A4 (`judge()` early awk `exit` under pipefail, in deopt-diff and
ic-diff; "consistent with" the Q-NIGHTLY flake, not proven its cause), A5 (TIER_AWK: a `@@LITE-MARK` line taken
for a position line). OPEN: A6 = hygiene (LOW), routed to FILLERS by orchestrator/SPOT-CHECK.md:35.
Leads for the D-4a inlining-budget-diff group:
(1) ibd A1a: its own logical `is_tracked` is closed by G-SHL3 N1 (#71); (2) ibd's "--after not found" now reads as the `--before` git
failure (closed by U2 L2, #79) when `--after`'s directory is missing (`refuse_live` runs first; fail-closed,
wording only); (3) ibd runs
`mkdir -p "$OUT"` (inlining-budget-diff.sh:652) before `refuse_live` (:706), so a refusal leaves OUT behind
(documented by U3 B3 in the -h Known limits; the finding is #80).
Evidence: `.handoff/PLAN-b48-shlib.md`, `.handoff/evidence/b48-shlib/`, `.handoff/PLAN-b50-ddawk.md`,
`.handoff/evidence/b50-ddawk/` (local, untracked).

**#71 G-SHL3 (b50-b52): bb / dd audit B2a / B2b / B2c / B3 / N1 CLOSED or documented; ibd residuals: #79.**
CLOSED by G-SHL3 (CHANGELOG "G-SHL3"): B2b (a symlinked `--after`: the repo around the END of its chain is now a
live toplevel; an unresolvable chain dies exit 2), B2c (widened: `--after`'s name joins the hard-link candidates),
B3 (an unwritable OUT is refused before any spawn or write; no truncated report), N1 (the fallback `is_tracked`
is physical; ibd includes lib/tracked.sh). DOCUMENTED (Class 3): B2a = `refuse_live` checks `--before` and the END
of its symlink chain, not the intermediate hops; B2c residual = a hard link under another name or in a
subdirectory stays undetected. [Superseded in part by #88 a (G0, Q-B58-ALIAS): a tracked hard link or symlink to `--before`
in its directory or below is now refused as git-tracked.] The ibd items ruled to U2 (Q-SHL3-R3) are CLOSED by U2 (#79): devino `--` (a clean
`-`-led `--before` on ibd died in devino's stat as "unexpected error (exit 1)": fail closed, wrong text),
resolve_links' `readlink || die` (class 3, reachable only by a race), `refuse_live` `dirname "$f"` / `"$p"`
`--`, ibd `cp "$f"` `--`, F16 entry `./` prefix; U2 also retargeted M-dash-revert and retired M-trap-off
(test/bytecode-budget-stage-boundary.test.mjs, test/deopt-diff-stage-boundary.test.mjs).
Test-gate lessons: (a) r2: a maintainer-ruled code change (A4's devino `--`) voided 3 existing mutants whose
oracle was the old stat failure, measured only after the fact because the "105+1 SKIP / 120" gate was run before
the change. (b) r3: a portable oracle validated against a build carrying a later-reverted change (A4) went red under
bash >= 4.4 emulation (shlib D1t), so a test oracle must be re-validated on the state that ships. Reviews: r1
REJECTED (DESIGN), r2 REJECTED (DESIGN), r3 APPROVED after one test-only fix. Real-Linux behaviour UNVERIFIED
locally (emulated; CI will show it).
Evidence: `.handoff/PLAN-b50-shl3.md` (A2, A3, A5), `.handoff/evidence/b50-shl3/` (local, untracked).

**#72 G-BBAWK (b50-b52): bb audit B1a / B1c / B4a CLOSED; B1b documented.**
CLOSED by G-BBAWK (CHANGELOG "G-BBAWK"): B1a (COUNT_AWK: a header after column 1 and a `Bytecode length:` line
with no header above it count bad), B1c (`tr '\000' '?'` on both probe branches, tee before tr), B4a (LIMITS_AWK
`/^  --/` reset; bb + ibd REPORTED limits). DOCUMENTED: B1b = driver output is trusted; a driver that prints V8
header text can forge a result. Opus N1 (ibd bytecode probe; rulings Q-IBD-2) was routed to ibd triage and
is CLOSED by ibd U1 (tr) and U3 (awk rule) (#81). Test-gate lesson: a plan's "anchors stay" claim checked only one substring; the stop gate caught a
sibling anchor (M-prefix-match) displaced by the spec's own text.
Evidence: `.handoff/PLAN-b50-bbawk.md` (A1, A2), `.handoff/evidence/b52-bbawk/` (local, untracked).

**#74 G-FILL-DD (b54): dd audit argon 2026-11-07 A6.2-A6.6 dispositions (A6.4 closed by FILLERS B2).**
A6.2 lib/common.sh:82,85 NOT edited: no reach in dd or bb (lib/stage.sh:28 normalizes a dash-led path to
./NAME; refuse_live is reached in dd only via lib/stage.sh:62, after that line), and an edit would move all 5
roots. ibd's unnormalized path (lib/modes.sh:54, `refuse_live "$BEFORE_FILE"`) is open for ibd triage. A6.3
lib/v8flags.sh:25 unchanged (its `env -u` strips only NODE_OPTIONS and NODE_COMPILE_CACHE): the top unsets at
src/bytecode-budget.sh:194 and src/deopt-diff.sh:229 cover bb and dd, the other two b54 includers also
unset at the top (src/allocation-diff.sh:125, src/ic-diff.sh:137); ibd, a later includer, has no such unset; standalone sourcing is test-only. A6.5 /
A6.6 CLOSED as NOT REPRODUCED: the text argon cites never existed. At the audited 5e570f0,
test/deopt-diff-stage-boundary.test.mjs:551 is a `mutant(` row, test/deopt-diff.test.mjs:16 is an import and
CHECKS is the constant 99 at :20, not a 95-row array; `git log --all -S` finds no `33 checks` / `27 teeth`,
and no version of test/deopt-diff.test.mjs has a trailing `// N` ordinal. A6.4
was closed in two steps: the env strip for test/deopt-diff-stage.test.mjs and test/deopt-diff-live.test.mjs (harness
only, no gate), then FILLERS B2 (ADDENDUM A6) for test/deopt-diff-boundary.test.mjs and
test/deopt-diff-stage-boundary.test.mjs (the latter found by the b54 review).
Evidence: `.handoff/PLAN-b54-audit-fillers.md` (local, untracked).

**#76 ibd U1 (b52-b55): known limits; the F7 / F5 shapes of (3) were closed by U2 (#79).**
(1) Q-IBD-3 RESTATED (maintainer, 2026-11-08): "a refusal in ref / file mode can leave staged files in stage/, and a
rerun needs a fresh --out". Class 2 (awkward but closed): the lib/modes.sh refusal exits 2 after the staging copies, a
rerun on the same --out is refused ("stage ... is not empty", exit 2). Also in the -h text of `--out`.
(2) Q-IBD-7 carve-out from law 3: every lib/modes.sh refusal of ibd now exits 2 after 2 node spawns (`-p` and one
`--v8-options`; neither carries the driver), was 0. The node version read and `v8fl_check` sit after the read-only
--out preflight and before the first write (Q-IBD-6 CORRECTED).
(3) Law-3 exceptions still live after U1 (REVIEW-b1r2-r1 NITs), all exit 2, neither spawn carries the driver: `--out -foo`
and `--out -` (F7; mkdir exit 64; CLOSED by U2 with its `./` rewrite); report.txt dangling-symlink shapes (F5; CLOSED by
U2, the `! -L` check stays above the hoist, PLAN A13). ENAMETOOLONG (a 300-char basename) is not predictable by a
preflight, like ENOSPC, takes 2 spawns, no planned fix. U2 reworded the source comment above the node version read: the
preflight refuses a bad --out with 0 spawns, and a path only mkdir can see through (ENAMETOOLONG) still
takes the 2 spawns.
b67 (G-XS, X7): that mkdir failure now dies by name (`--out: cannot create ...`), no longer `unexpected error (exit 1)`; the
2 spawns stay. The `cannot resolve` and `cannot write` dies are backstops no test reaches (the preflight refuses first).
Evidence: `.handoff/PLAN-b52-ibd-u1.md` (A5, A8), `.handoff/evidence/b5x-ibd-triage.md`,
`.handoff/evidence/u1/` (local, untracked).

**#77 FILLERS docs (b54-b55): bb / dd audit dispositions (B5a, B5b, B2a; A6.2, A6.3, A6.5 / A6.6 see #74).**
B5a: not a defect; the gate is test/bytecode-budget-stage.test.mjs, `--self-test` never claimed lib coverage.
B5b: the resolve_links-only mutant is RETIRED as equivalent (test/shlib.test.mjs); argon's 2-hop row is not adopted
(a row that cannot fail breaks law 6). A6.2: not edited, no reach in bb / dd (lib/stage.sh normalizes a dash-led
path), an edit would move all 5 roots. A6.3: lib/v8flags.sh unchanged, the top unsets cover bb and dd; ibd has no such unset.
A6.5 / A6.6: NOT REPRODUCED, not "gone" (PLAN-b54 A8): the text argon cited never existed; A6.4: closed by FILLERS B2 (A6). B2a: the
symlink hop walk is left out (not trivial); see #71. Evidence: `.handoff/PLAN-b54-audit-fillers.md` (CLOSED,
task 8, A5, A8), `.handoff/evidence/fillers/REVIEW-b1-r1.md` (local, untracked).

**#79 ibd U2 (b56): audit F5 / F7 / F8 / F9 / F10a / F13 / F14 / F16 / F17 / L2 and #71's ibd residuals CLOSED.**
CLOSED by U2 (CHANGELOG "U2"): F5 (a report.txt symlink or extra hard link in OUT is refused, 0 spawns), F7 / F16 (a
dash-led path option, positional or driver basename gets `./`), F8 (empty `--opt=` on a value option refused), F9 (`--runs 09` is 9, a
third digit refused), F10a (the `-p` probe runs under `env -u NODE_OPTIONS`), F13 (`--before` and `--after` the
same file refused), F14 / F17 (a fn or tier given twice refused), L2 (`--after` not found named). #71: devino `--`,
`readlink || die` and `refuse_live`'s `dirname` / `basename` `--` are in lib/common.sh, built into all 5 roots (called
by bb, dd, ibd; alloc and ic never call `refuse_live`); `cp` `--` is in lib/modes.sh, ibd only. Not closed here (known deferred
residuals, they would move a root): the `-h` text omitted U2's refusals; CLOSED by U3 B3's Known limits paragraph,
which lists a report.txt that is a symlink, not regular writable or hard-linked, an fn or tier given twice, `--before`
and `--after` the same file, an empty value on a value option, `--runs` of more than 2 digits and a failed `-p` probe.
What remains unlisted in `-h`: the dash-led `./` rewrite (F7 / F16, behaviour, not a refusal); lib/modes.sh:26 `cp "$DRIVER"`, :56 `dirname "$BEFORE_FILE"` and :75-76 `dirname` / `basename` of POS have no `--`
(unreachable while F16 rewrites the path first); `TMPDIR=-tmp` (the default OUT is built after the F16 loop: mkdir
exits 64 on BSD (GNU: 1 expected, unverified), "unexpected error", exit 2, 2 spawns). Real GNU / uutils `stat`, `cp`, `dirname`,
`basename`, `readlink` and `mkdir` with `--`, bash 5 and node 22 / 24 UNVERIFIED locally (BSD only; CI will show it).
Evidence: `.handoff/PLAN-b52-ibd-u2.md` (A1), `.handoff/evidence/b5x-ibd-triage.md`,
`.handoff/evidence/u1/REVIEW-u2-b1-r1.md`, `REVIEW-u2-tests-r1.md`, `REVIEW-u2-tests-r2.md` (APPROVED) (local,
untracked).

**#80 ibd L3 (U3 B3): a refusal after `mkdir -p "$OUT"` leaves OUT behind; whether a rerun is accepted depends on what was written.**
Raised by PLAN task 6, which asked to check it; the first B3 review (REVIEW-u3-b3-r1) added the rerun-refused half: the ruled wording "empty subdirs" was
short, a refusal after the mkdir leaves empty raw/ dec/ bud/ ms/ stage/ AND a 0-byte report.txt, and a rerun on that
OUT is accepted. A refusal after files were staged (ref / file mode: an unknown `--after-ref`, a bad `--driver`) and a
run that fails later (raw/ and report.txt partly written) leave a non-empty subdir, and a rerun on that OUT is
refused. Not fixed (class 2: awkward but closed, exit 2); documented in the -h Known limits (src/inlining-budget-diff.sh
:86-95; the same refusal-after-mkdir shapes as #70 (3) and #76 (1)). The first -h text overreached twice (r1: "a driver
not found" and "an unknown git ref" listed under rerun-accepted, "the option checks" leaving OUT as it was; r2: "a bad
option value" likewise, since the mode-combination checks of lib/modes.sh run after the mkdir); round 3 ruled by the maintainer
(Q-B3-R3, one more literal round) and corrected the text. No row pins rerun accepted / refused (hand-run only, REVIEW
NIT carried). Real GNU / uutils behaviour UNVERIFIED.
Evidence: `.handoff/evidence/u1/REVIEW-u3-b3-r1.md`, `REVIEW-u3-b3-r2.md` (local, untracked).

**#81 ibd N1 / N2 (U3): N1 closed for the BYTECODE_AWK read; the N2 real-V8 note.**
Fable N1 / audit F10b (the `--v8-options` limits read without the env strip) is CLOSED for this read only: lib/v8limits.sh:4
strips NODE_OPTIONS and NODE_COMPILE_CACHE (landed by FILLERS; U3 adds ibd's top-of-script unset, Q-IBD-ENV, and a
row that a leaked var reaches no spawn). The Opus N1 (ibd bytecode probe) is CLOSED by ibd U1 (tr) and U3 (awk rule): lib/v8probe.sh BYTECODE_AWK
printing `?` on a glued header or an orphan length; REPORTED only, no verdict byte moves (REVIEW-u3-b1-r1 Q3). N2
real-V8 note (in the -h Known limits): driver output glued to a V8 compile line was observed on node v26.8.2 in
front of a Maglev OSR compile; a glued TurboFan header is UNVERIFIED (never observed on a real node). Real gawk /
mawk / uutils awk and node 22 / 24 UNVERIFIED.
Evidence: `.handoff/evidence/u1/REVIEW-u3-b1-r1.md`, `REVIEW-u3-b2-r1.md`, `.handoff/evidence/b5x-ibd-triage.md`
(local, untracked).

**#82 Follow-up (LiteSignal): the vendored ibd bench copy and its CHECKS literal.**
/Users/zakkster/Work/Portfolio/LiteLibrariesSuite/LiteSignal/bench/inlining-budget-diff.sh needs the new ibd root,
and /Users/zakkster/Work/Portfolio/LiteLibrariesSuite/LiteSignal/test/94-inlining-budget-diff.test.mjs:14 holds
`const CHECKS = 43;` (this tool's `--self-test` has moved to 54 since U1, CHANGELOG "U1"). Not edited from here
(another package). Open until the maintainer syncs it. b74 clause: the vendored copy now lags further: F-A changed the heads to `<ref> @ <sha 12>` and F-B / F-C / F-D / F-E changed the root (root sha8 ae0544f9 after F-E, uncommitted; self-test still 92); still the maintainer's sync.

**#83 Q-I1: ic-diff on node 22 and 24 ends NO-VERDICT (known limit, class 2; audit I1; b66 IC24).** Ruled DOCUMENT
(RULINGS-b56-audit-closure Q-I1): the code-kind numbering table (src/ic-diff.sh:193, 195, 215-216) is V8 14.x only, so
every node 22 run is NO-VERDICT, never a wrong verdict (usability only; package.json engines.node is >= 22). The audit's
candidate fix did NOT land: I4 and I5 are candidate-only and not present (landing the candidate would revive both: I4
needs its guard, I5 a decision). Text: one -h line (src/ic-diff.sh:139; names node 22 and 24 since b66, Q-B66-IC24).
Repro (audit reproduction.mjs on a copy): I1 RED; a canned node 22 log gives exit 2 NO-VERDICT. Node 24 MEASURED b66 (CI
run 42850759205, f23b6c6, v24.22.2, macOS + ubuntu): the same NO-VERDICT, `code kind outside the allowlist: Builtin,2`
(Q-B66-IC24). REPORTED, not measured (V8 branch heads 12.4 / 13.6 / 14.6 read via a fetch summarizer): node 22 and 24
share one numbering; V8 14 inserted FOR_TESTING_JS at 2, moving every later kind up one (Builtin 2 -> 3, Interpreted 9
-> 10, Baseline 10 -> 11, Maglev 11 -> 12, Turbofan 12 -> 13). Gate: a mutant widening the allowlist to node 22 numbers
survives --self-test but is caught by the Q-I1 row of test/ic-diff.test.mjs (canned `Builtin,2` and `JS,9` logs;
M-c7-node22, M-c9-node22); that widening is the fail-open the audit warned of (Maglev read as baseline). Evidence:
`.handoff/evidence/b56-ic-audit-closure.md`, audit 2026-11-04-ic-diff FINDINGS (local, untracked). Other I-ids: I2 / I3
/ I6 FIXED per that closure check, not mapped further here (#69).
b78 (#128): V8 15.6 (node 27 alpha) uses the V8 14.x numbering (code-kind.h CODE_KIND_LIST identical at 14.6.202.34
and 15.6.75.25, read from source), so ic-diff gives verdicts there; node 22 / 24 are unchanged.

**#84 Q-NO-WARNINGS: NODE_NO_WARNINGS stays unstripped in allocation-diff (known limit; audit A6 residual).**
Ruled DOCUMENT, no code change (this ruling moves no root). Q-ENV lists four names; NODE_NO_WARNINGS is
not one. Measurement (b56 closure check, REPORTED, one reviewer run): on a warning-heavy driver the GC count moved
16 -> 11; across 5 smaller sizes it was never ZERO, and one size read NONZERO -> NO-VERDICT (cause not examined).
No wrong verdict shown. Evidence: `.handoff/evidence/b56-alloc-audit-closure.md` (local, untracked).

**#85 G-ALLOC-CLOSE: allocation-diff audit A1 and A4 CLOSED; A8 recorded.**
A1 (Q-A1): GC_AWK allows one or more spaces before `(average` / `(+ ...)`, so the node 22 `--trace-gc` line
(audit R1, v22.23.4) parses; fixture row from that line plus a must-fail mutant; single-space lines unchanged. No node
22 on the host: real-node proof is the CI legs (a fixture proves the grammar, the live row runs on 22 only in CI).
A4: the -h Driver contract gains the scalar-replacement paragraph (text only; ZERO is correct for optimized code).
A8 (audit-side oracle file reproduction.mjs:77, 83; not a gate; cosmetic): record only, no action. Review
(REVIEW-gac-r1): APPROVED, 3 NITs, 2 applied; open for FILLERS: two grammar mutants (`[^()]*` -> `.*`, group `?` -> `*`)
survive the A1 rows and cannot change a kind, count or verdict. Evidence: `.handoff/evidence/REVIEW-gac-r1.md`,
`.handoff/evidence/b56-alloc-audit-closure.md` (local, untracked).


**#89 G0 open limits.** (a) when ls-files exits 0 with hit 0 (git matched the name ignoring case, but it is neither
the exact name nor the same inode), is_tracked returns 1 (untracked) with no sweep, so on a case-sensitive file system
a hard link under a case-only sibling name of a tracked file stays undetected; documented in the bytecode-budget and
deopt-diff -h; by reading, no regression against 57b93d1. (b) `readonly FINAL=1` through BASH_ENV makes
bytecode-budget exit 1 with no VERDICT; pre-existing, measured identical on 57b93d1. Evidence:
`.handoff/evidence/REVIEW-b59-g0-r3b.md` (local, untracked).

**#92 G1 open limits.** Measured or read is stated per item. (a) A TMPDIR full during the run and freed before the
append check: not caught; no real full disk was run, so node's exit status there is unproven (READ; -h). (b) Torn
records from another thread (a Worker's writeSync while V8 prints): MEASURED by reviewer r1 on node 26.8.2 with a
Worker writing `\n` during a print, regular file, 2941 length lines: 1924 clean, 1017 torn at `Bytecode length: ` |
digits, 0 partial digit strings (pipe, 250: 58 clean, 192 torn the same way); a torn record gives a matched header
without a length or a null-control mismatch, so NO-VERDICT (fails closed, not new against the pipe). A line holding
only a number can forge a length (3 workers spamming `7\n` over 250 compiles read 7 on 91 records); that is a hostile
driver, covered by "driver output is trusted" (-h). b67 (Q-B66-X11): bb -h now states it: a driver writing bare number
lines in every run alike can move bb's gate. Census (MEASURED, node v26.8.2): 0 of 4008 lengths torn inside their
digits. The Parameter-count rule is DECLINED (#112). (c) A driver that reopens /dev/stdout on Linux gets a new file
description at offset 0 and can overwrite earlier output: READ, not run (-h). (d) The baseline lists node's own
functions at startup only: an internal compiled after the driver imports something (e.g. node:fs) is missed (by
reading; -h). The list on node 26.8.2 has 24 names; of about 40 common names only `get` and `set` collide (MEASURED,
reviewer r1). (e) A killed run can leave one `bytecode-budget.XXXXXX` (no EXIT trap inside the `$( )` subshell; by
reading; -h). b70 (#117, G-SIG-1): base_list's temp is now removed on a signal; the probe `$( )` runs stay a G-SIG-2 residual. CLOSED b71 (#119): the probe runs are main-shell jobs; residual: a signal inside `$(mktemp)` or a SIGKILL of the tool. (f) With the default SIGXFSZ a file-size limit kills the shell: base_list's append ends the run with rc
153 and one temp file left, exit outside -h's 0 / 1 / 2 (MEASURED; fails closed, hostile setup). (g) Open FILLERS from
the r1b NITs (the PWD case MEASURED by reviewer r1b; the two wording items READ, not measured): a deleted cwd with no
PWD in the environment gives "PWD: unbound variable", generic `unexpected error`, exit 2 (fix `"${PWD-}"`); src line
82 "(nor the cwd they resolve against)" understates the code, suggested "(nor the cwd, even for absolute paths)"; the
torn-record sentences at src lines 108-111 sit before "No address reaches that line" so "that line" reads wrongly
(move them after the null-control sentence). Also a broken `tr` with --out ends `unexpected error (exit 1)`, exit 2, 0
spawns, fails closed (r1 NIT, measured). UNVERIFIED: Linux, bash 5, node 22 / 24, uutils `mktemp`. Evidence:
`.handoff/evidence/REVIEW-b60-g1-r1.md`, `REVIEW-b60-g1-r1b.md` (local, untracked).

**#95 G2 open limits.** Measured, read or argued is stated per item. (a) TMPFULL: a TMPDIR full during a run and freed
before the append check is not caught, and a real full disk was not run: only `ulimit -f` with SIGXFSZ ignored was
tested, so node's exit status on a real full disk is unproven (READ; -h). (b) A signal inside `$(mktemp)` before the
script has the file's name can leak one `deopt-diff.XXXXXX`; SIGKILL leaks the file in flight (by reading; -h; the
Q-B61-DD-TRAP residual). (c) Tearing by a Worker isolate (V8 printing a bailout in several PrintF calls to a shared fd
1) is ARGUED by the reviewer, not reproduced on real node; the Q-B61-DD-TORN2 second-head terms and the `[bailout end. ..` glue case are built on that argument (a line-start torn head is reproduced on real node: R7 / DD-opus-1, cross-opus R1, rpipe round 5). (d) R24
(staged copies inherit `type` from the nearest package.json above DIR; DD-fable-1 stays RED by design) and R25 (a driver
that closes fd 1 and 2 loses V8's trace with exit 0; DD-opus-3) are documented in -h only (Q-B57-DOC). (e) bash 5,
Linux, uutils `mktemp`, mawk / gawk, and node 22 / 24 are proved only by CI; local proof is bash 3.2.57, macOS, node
26.8.2 (the A3 stderr text on bash 5 is UNVERIFIED). (f) A driver that itself prints trace-like text stays "Not
detected" (a plain line a hostile or careless driver writes can read as a record). (g) Open FILLERS from the r2 NIT
(READ, no wrong verdict): the -h X list says a glued WHOLE bailout naming fn gives X "trace text not at line start";
after a `[bailout end. ..` prefix it gives "bailout: no (kind: prefix", after a `[completed compiling ` prefix
"completed compiling: function name" (still refusals; wording predates r2, deopt-diff.sh:124-127). Evidence:
`.handoff/evidence/REVIEW-b61-g2-r1.md`, `REVIEW-b61-g2-r2.md` (local, untracked).

**#98 G5 open limits.** Measured, read or argued is stated per item. (a) Tear residual (Q-B62-TEAR3, REPORTED probe
only, no verdict moves): a driver write that starts with a newline, or with digits then a newline, inside or right after
a length's digits is not detected; the length reads short or as other digits. MEASURED by reviewer r1 (BSD awk): header
+ `Bytecode length: 3` + header, then `Bytecode length: 5` / `worker line` / `0` reads `3,5`; `Bytecode length: 512` /
`0` reads `3,512`; `Bytecode length: 12` / `50` reads `3,12`, no `?`. ARGUED by reviewer r2 (BSD awk), not in the ruled
sentence: a write landing just before the digits (`Bytecode length: ` + `12\n` + `50`) reads 12. The tearing itself is
MEASURED (28 of 180 runs before the fix, 10 `?` of 180 after). b67 (Q-B66-X11): bb -h states the trusted-driver
limit with the census (node v26.8.2, MEASURED): 0 of 4008 lengths torn inside their digits; a driver writing bare number
lines in every run alike can move bb's gate. A rule on the `Parameter count` line is DECLINED (#112). (b) A Maglev abort was not reproduced (`mlabort.js`:
Maglev ignores `--max-optimized-bytecode-size` and completes); only `[completed compiling` counts, so an unseen abort
shape cannot count as evidence (argued from the rule). (c) Completion lines were censused on node 26.8.2 only; node 22 /
24 completion lines are UNPROVEN, and a node that prints none leaves no D row, which fails closed (NO-VERDICT where a
compile is the only evidence; by reading). (d) Q-B57-TIERS: the CI-only row has not run; class 1 of the `--tiers " "`
finding is UNPROVEN until the first CI run on the ubuntu legs (bash >= 4.4), and this ledger records PROVEN or KILLED
from that run. (e) The kConcurrent compile-line check may refuse a run whose Worker isolate compiles concurrently
(ARGUED, not run; fail closed). The flag-driven wrong verdict itself was argued, not shown (#96 g). (f) TMPFULL: a
TMPDIR full during the probe and freed before the append check is not caught; a real full disk was not run, only `ulimit
-f 32` with SIGXFSZ ignored, so node's status on a real full disk is unproven (READ; -h). (g) The probe has no trap: a
signal mid-probe leaves one `inlining-budget-diff.XXXXXX` file (READ from the design); SIGKILL likewise. (h) With
`--concurrent` units interleave (MEASURED on the 8 concurrent-on census logs: 0-3 compiles inside an open unit, up to 3
key mismatches, an orphan completion in every log) and a completion whose key differs from the open unit emits no D, so
no evidence row is added; there are no D rows for it by design (fail closed, not widened). (i) The comment-stripping
import check refuses a real import that follows `'http://x';` on the same line, and an `import(` whose path is on the
next line (READ, reviewer r1; fail closed). (j) bash 5, Linux, uutils `mktemp`, mawk / gawk and node 22 / 24 are proved
only by CI; local proof is bash 3.2.57, macOS, node 26.8.2. Evidence: `.handoff/evidence/REVIEW-b62-g5b-r1.md`,
`REVIEW-b62-g5b-r2.md`, `b62-g5b/CENSUS.md`, `b62-g5b/a5-probe-matrix.out.txt` (local, untracked).

**#101 G3 open limits.** Measured, read or argued is stated per item. (a) A Worker that triggers no GC is not detected
(named in -h; the guard cannot count a Worker's isolate; MEASURED: a Worker's bootstrap alone causes young GCs on v26,
so a Worker that does anything usually reads NO-VERDICT). (b) Worker / main isolate line interleaving in the trace
(the grammar NO-VERDICT instead of "did not count"): theoretical, not seen in 7+ runs (reviewer r1). (c) The
pretenuring row's teeth are measured on node v26.8.2 only; node 22 / 24 live rows are UNVERIFIED here (CI proves
them). (d) ycount `+0` / an empty Y: the verdict `[[ $Y -eq 0 ]]` reads an empty Y as 0, guarded only by set -e /
pipefail; `[[ $Y =~ ^[0-9]+$ ]] || die` would close it (reviewer NIT, a FILLER, not fixed in G3; mutant MB, `+0`
dropped, passes the self-test and is caught by audit-g3 A2 and L2). (e) Under `GREP_OPTIONS=-P` on darwin only
`--self-test` fails closed (rc 1, 60 checks FAILED, MEASURED in b1-gate.txt): its own greps, not the run path. (f) The
reviewer did not run the full test/allocation-diff.test.mjs: estimated +15-20% wall time (~1.8 ks at the coder's load,
under the 3600 s cap; estimate, CI baseline unknown). (g) audit-g3.test.mjs:6 header lists "(A1 A4 A5 A6 A7 A8 A10)":
add A5b (FILLER).

**#104 G4 open limits.** Measured, read or argued is stated per item. (a) UNPROVEN, ubuntu bash 5 / uutils / GNU
mktemp leg: `${rd//%/%%}` was verified on bash 3.2.57 only; rows 77-81 prove it there on the first CI run (not run;
nothing local). (b) READ, not measured: with a trailing-slash TMPDIR the // before ic-diff.XXXXXX becomes one / in
argv after IC_ABS; the report is unchanged. (c) EMULATED (doc review, GNU-like mktemp shim on macOS, root 50a6fc34): a
% TMPDIR puts a % in the self-test's own d and all 81 rows pass (the row-77 anchor doubles $d since the r1 fix; r1 NIT
2 closed); an = TMPDIR fails 30 of 81 rows, exit 1 (the fake node path holds the =, R26 refuses it): fail closed. Not
run on ubuntu. (d) A5 retention is 12 cycles, not 20 (r2 ruling; PLAN addendum A2). (e) READ: cross-tool lead, not in
this lane: dd :1651 and bb :1235 (at 7c91d1c; bb is :1240 in the live tree from another lane) test `=` on NODE_BIN, so
the PATH route reaches env there and dies later with `cannot run`, still exit 2 (no wrong verdict; reviewer r1 NIT 3
and cross-fable placement). (f) The audit repro was run on the before build and the B1 root 5142d62a only (REPORTED);
the final root's gates are the self-test and audit-g4. (g) The reviewers did not re-run the golden G1-G4, and r2 did
not re-run M-pct / M-pct-parent or the audit-g4 OLD twins A1 / A2 and A5 parity (r1 ran audit-g4 35/35 with OLD twins,
PRELIMINARY); they ran on the B1 / r1 roots; on the final root npm test run 2 (h) runs the mutants, OLD twins and A5
parity (at-least rows); golden G1-G4 is in no npm test file and was not re-run there. (h)
Pre-review `npm test` (lane copy, quiet lock, host PRELIMINARY, load1 5.43, baseline 2.21; on the r1 root 09fb5c15 /
audit-g4 a9f67f70): 2720 tests, 2712 pass, 0 fail, 8 skip; final (roots 50a6fc34 / f1568ac8, quiet lock, host QUIET at
start, load1 1.33 -> 6.33, 1007 s): 2724 tests, 2716 pass, 0 fail, 8 skip, run 2 per Q-B64-A8 (run 1 at load1 ~21: 1
fail, the audit-g2 A8 real-node row killed at its 150 s cap; alone at load1 1.5 it passed in 20 s; outside lane g4;
NPMTEST-b64-g4-final-run1.txt, -run2.txt, DIAG-b64-a8-selftest.txt). (i) ARGUED: the IC_ABS `|| die` is
unreachable and not gated (under set -e it still exits 2). Evidence: .handoff/lanes/g4/evidence/ (local, untracked).

**#106 b65 open limits.** (a) MEASURED on CI logs for deopt-diff only (audit-g2 A3, ubuntu bash 5.3.9; bash 4.x not
run), mechanism ARGUED: a SIGTERM while a tool waits for the driver prints `unexpected error (exit 0)` (EXIT trap $? =
0, then SIGTERM re-raised); the verdict stays NO-VERDICT (fail closed). allocation-diff, bytecode-budget and
inlining-budget-diff carry the same lib/prologue.sh:9 trap and no INT/TERM trap, so ARGUED to print it too; ic-diff
traps INT TERM (`die "interrupted"`, src/ic-diff.sh:851, :869) and prints `ic-diff: interrupted` instead (READ). A
prologue signal-trap fix is for the cross-script reviewer (Phase 7), Q-B65-SIGTERM. SUPERSEDED b70 (#117, G-SIG-1): a
SIGTERM now prints `<tool>: interrupted (SIG<X>)`, rc 2, one VERDICT NO-VERDICT, on every bash, bash 5 UNPROVEN until the next
ubuntu CI run of audit-sig (bb, dd, ic, ibd measured on bash 3.2; ad after its in-flight driver run, G-SIG-2; closed b71 (#119)); the SIGTERM
`(exit 0)` text is gone. (b) CLOSED b67 (G-XS, X8): bb's
refusal text "(as `node --version` prints it)" was false for prerelease nodes (v27.0.0-alpha.0.0.0 is refused); the text
now names a release version and -h says "Release versions only" (Q-B65-NODEPRE). (c) PROVEN on ubuntu (b67, CI run
42865876509 of 5fcffb5, node 22 and 24, GNU bash 5.3.9; node 26 legs success): the bash >= 4 branch of audit-g2 A3 and
its mutant GREEN, and the 45 fillers / pad rows (the pad fix of #105 (a)) GREEN; the only reds were audit-g4 A1 / A2
real (the oracle defect IC24 addresses in dc4a10c; its CI proof is open, #111). bash 4.x and the macOS legs were not
read. SUPERSEDED b70 (#117, G-SIG-1): audit-g2 A3's bash >= 4 branch is removed (one oracle on every bash).

**#109 G5c open limits.** Measured, read or argued is stated per item. (a) ARGUED: a V8 that drops --turbolev from
--v8-options (or lists it under a name this build does not read) while `--concurrent` is on gives units with no tag, so
neither the default check nor the @TF count fires; -h says the maglev tier is NO-VERDICT only through its check for
decision lines in TurboFan-tier (@TF) units, which --concurrent turns off. The turbo tier under an always-on Turbolev is
unverified. Not reproduced (no such V8). (b) MEASURED survivor: the `$` of `/@TF(-OSR)?(#[0-9]+)?$/` dropped survives;
the direction is a false NO-VERDICT for a function named like `x@TF` (fail closed). FILLER: a self-test row for a
function named `x@TF`. (c) No committed row for the CR strip or the `true` / `false` arms of the turbolev awk
(hand-checked on BSD awk only, B1 A3 "by awk alone"); dropping one dies "cannot read", fails closed. (d) READ: in ref /
file mode the default-on refusal leaves staged files in stage/ (modes.sh runs before the limits read); a rerun needs a
fresh --out, stated in -h. (e) UNPROVEN until the dc4a10c CI run reads green: the G5c rows on Linux, GNU bash 5 and gawk
(ubuntu legs: GNU bash 5.3.9, GNU Awk 5.3.2). mawk is in no CI leg and stays UNPROVEN. Everything above ran on BSD awk,
bash 3.2.57, macOS. The b67 read of run 42865876509 is of 5fcffb5, which predates G5c (6aa2cf3, whose run was
cancelled), so it proves no G5c row. The real-node old twin is opt-in only (LITEUTILS_REAL_HOLD=1). (f) MEASURED only on
node v26.8.2: a Turbolev-off real maglev + turbo run is SAME with 0 @TF lines (no false NO-VERDICT there); node 22 / 24
are not run (UNPROVEN).

**#111 b66 open limits.** UNPROVEN until the next CI run on the node 22 / 24 legs: the off-14 branches of audit-g4
A1 / A2 real (rc 2 NO-VERDICT 'code kind outside the allowlist') and of their old twins ('no IC log'); only V8 14.6
(node 26.8.2) ran them. See #83, #110.

**#122 lib-cross-fable-2: a refusal prints a name that git or readlink RESOLVED (class 3, known limit; Q-XF-LINK (a)
"Document now": no code change before 1.0.0).** A refusal line may print a name that git or readlink resolved (the
repository root, a symlink's target). A newline or a CR in such a name, behind a symlink with a clean name, reaches
stderr inside that one refusal (exit 2; the last line is still VERDICT NO-VERDICT; no report line is written). G-X6
(#116) covers the names the REPORT prints and the values as typed. Mechanism (RUN by the audit lane on all of ibd / bb /
dd; unchanged on its three fix variants): every argument and `$PWD` are clean, so `nl_refuse "the cwd" "$PWD"` and every
value check pass; the printed names are resolved later, by `git rev-parse --show-toplevel` (lib/stage.sh, lib/modes.sh)
and `resolve_links` (lib/common.sh), and `die` prints its text raw. Shapes: `--repo link` (a clean-named symlink to a
directory whose name holds a CR) with an unknown `--before-ref`: `... is not a commit in <top>/q<CR>VERDICT SAME<CR>z...`
(bb, dd; ibd from `cd link`); file mode `--before` a tracked symlink: `is a git-tracked working-tree file (<top>/q<CR>
VERDICT SAME<CR>z.../Signal.js)`. A reader or tool that splits stderr on CR sees a `VERDICT SAME` line. A newline in the
directory name works the same way (ARGUED, same lines). The report is not written in these rows (bb, dd: refused in
`stage_check`) or is 0 bytes (ibd: ARGUED from lib/common.sh `die`). Optional post-1.0 code fix, UNVERIFIED beyond the
12 refusal rows: `die` replaces a newline or CR in its text with `?` (two lines in lib/common.sh; all five roots
change); no self-test or test file was run on that copy, and any test pinning a multi-line refusal would need a look.
Same class, b77 (Q-B76-FGPATH (a)): the --node refusals print `$NODE_RES`; when it came from a PATH lookup (`command -v`),
a CR in a PATH directory name reaches `node binary is not an executable file: <dir>/node` (MEASURED by probe P6 on all
five roots at 861f3d3, `.handoff/evidence/b76-fg/P6.txt`; an executable node in such a directory is already refused by
`--node (resolved)`). Not changed by F-G (#126): a resolved name, not a raw argv value.
Evidence: `audit/2026-11-11-final/fable/cross/CROSSCHECK.md` "lib-cross-fable-2" (local), `.handoff/RULINGS-final-review.md`.

**#123 ibd-fable-2 = IBD-opus-b-3: the null-control NOTE ignores a differing Watch.js (class 2, triaged DOCUMENT).**
In ibd file mode the NOTE `before and after are byte-identical: this run is a null control (expect SAME)` is decided on
Signal.js alone, but the stage dir also holds Watch.js (staged beside each side, lib/modes.sh), so two sides with the
same Signal.js and a different Watch.js (a one-line helper vs a 120-statement helper, re-exported by an identical
Signal.js) print the NOTE and then `VERDICT DIFF`, exit 1. RUN (opus cross lane, snap, file mode; header: both sides
`sha256/8 8a298b04`). The verdict is right; the one NOTE line is false (the header also prints only Signal.js's
sha256/8). Reach: ibd file mode RUN; ibd ref mode ARGUED (lib/modes.sh stages the ref's Watch.js, same NOTE line,
src/inlining-budget-diff.sh); deopt-diff and bytecode-budget ARGUED out of reach (their NOTE comes from STAGE_SAME over
the one staged module). A NOTE-text limit, not a verdict change: DIFF is still reported. Not fixed (triaged DOCUMENT, final-review triage, no Q-id; the
audit lane's candidate fix kept DIFF and dropped the NOTE, and optionally would print the Watch.js sha256/8).
Evidence: `audit/2026-11-11-final/opus/cross/CROSSCHECK.md` "ibd-fable-2" (local).

**#124 SHELLOPTS=noexec: an inherited `SHELLOPTS=noexec` makes every root run nothing and exit 0 (class 2, known limit;
Q-B74-NOEXEC; source b73 F-A reviewer, claude-opus-5-5).** MEASURED on bash 3.2 and bash 5.3.20: `SHELLOPTS=noexec bash
./ic-diff.sh --no-such-flag` -> rc 0, no output. With `noexec` set no line of the script runs, so the exit 0 reads as
SAME by exit code with no VERDICT line, and it cannot be fixed inside the script (not even the prologue runs). Callers
must require the VERDICT line, not only the exit code. The README /
llms.txt Known-limits line landed in b76 Phase 6 (README.md and llms.txt "Known limits").
Evidence: `.handoff/RULINGS-b74.md`.

**#125 fe-rev-1: a CR in a path component that `..` removes reaches stderr in driver mode (class 3; FIXED b75 F-F, ruled b74
Q-B74-FERAW: fix next burst; source F-E reviewer).** In driver mode dd, ic and bb run G-X6 on the RESOLVED driver name
(DESC_B / DESC_A; bb DRV_DIR / DRV_BASE), but some refusals print the RAW positional (rep_refuse; also the older
`DRIVER (before) not found ...: ${POS[0]}` raw-echo refusals), so a CR in a component that `..` removes is printed.
Repro: `ic-diff.sh --fn m0 --out o b.js $'d\r/../o/report.txt'` (`d<CR>/` a directory) -> rc 2, stderr
`(d^M/../o/report.txt)` with 1 CR; same on deopt-diff and `bytecode-budget --diff`. ibd and staged mode are safe (they
nl_refuse the raw values). Not caused by F-E (768c388 behaves the same); exit 2, no verdict change. Any fix changes a
message (print the resolved name) or adds a refusal (nl_refuse the raw POS). Mirror case: #122 (lib-cross-fable-2).
Ruled 2026-11-12 (Q-B74-FERAW): unit F-F, next burst -- dd, ic and bb (driver mode) nl_refuse the RAW positional
values before any refusal can print them (as ibd and staged mode already do), + rows per tool.
FIXED 2026-11-12 (b75 F-F, commit 145c4bf): the b75 orchestrator's probes (Q-B75-FFSCOPE) found the same seam
wider: bb measure mode and ad's raw DRIVER, and the raw --out value in the --out refusals of ad, dd, ic, ibd; the F-F
coder (Q-B75-FFBBSTAGE) added bb ref / file mode's stage_check. Each root now nl_refuses the raw DRIVER positionals
(ad, bb, dd, ic) and the raw --out (all five) before the first refusal that echoes them; gate
test/ref-cr-refuse.test.mjs ROW 12 / 13. Lesson: the r1 reviewer's `${POS[0]}`-only mutant survived because every
DRIVER row put the CR in the BEFORE positional -- a check over a list needs a row per list position. Non-path raw
echoes were closed by #126 (b77 F-G).
Evidence: #121 (e), `.handoff/RULINGS-b74.md`, `.handoff/RULINGS-b75.md`.

**#126 Non-path refusals echo a raw argv value with its CR (class 3; FIXED b77 F-G, ruled b75 Q-B75-NONPATH: unit F-G; source b75
F-F coder's sweep, claude-opus-5-5).** After F-F the raw DRIVER and --out values are refused before they are printed, but some
refusals still print a raw argv value that is not a path: `unknown option $a` (all five roots), a --fn entry that fails FN_RE
(`got '$t'`: bb, dd, ic, ibd), `--v8-flags ... got '$f'` (all five), `--runs ... got '$RUNS'`, bb `--max` (`'$e'` /
`'$n'`) and `--node-version` (`'$WANT_VER'`), and `node binary not found: $NODE_BIN`. A CR in such a value reaches stderr:
exit 2, 0 spawns, no verdict change (UNVERIFIED per site beyond the sweep's reading). Ruled 2026-11-12 (Q-B75-NONPATH):
one LEDGER finding, unit F-G after F-F nl_refuses / stops echoing them. Also echoed raw (b75 docs reviewer,
claude-opus-5-5; not in the sweep): lib/v8flags.sh `--v8-flags must not set $f` (after the --version / --v8-options
spawns, so not 0 spawns), the --node path echoes `node binary is not an executable file: $NODE_RES`, `... not a file
on PATH ...: $NODE_BIN -> $NODE_RES` and `node binary: cannot resolve the directory of $NODE_RES`, and dd `--fixtures:
not a readable directory: $FIXTURES`; ibd's --fn check is an inline regex, not FN_RE. Mirror: #122
(lib-cross-fable-2), #125.
FIXED 2026-11-12 (b77 F-G, commit 747d995; rulings Q-B75-NONPATH, Q-B76-FGPATH (a), Q-B76-FGV8R (a)): the planner's
site table found ten sites, all cold and, except S5, before the first spawn: S1 `unknown option $a` (all five roots); S2
a --fn entry that fails FN_RE (bb, dd, ic; ibd's inline regex); S3 `--runs ... got '$RUNS'`; S4 `--v8-flags ... got
'$f'`, the deny arms and, not in #126, bb / ibd `$f needs =N` / `needs =X`; S5 lib/v8flags.sh `must not set $f`, which
ran after the --version / --v8-options spawns and is now covered by the S4 line before them; S6 bb `--max` (`'$e'` /
`'$n'`); S7 bb `--node-version`; S8 the --node echoes (`node binary not found`, `not an executable file`, `cannot
resolve the directory of`; the value also comes from `$NODE`); S9 `--fixtures: not a readable directory` (dd, bb); S10
ibd `unknown tier` (`--tiers`; not in #126). Mechanism: each root gets one block of fork-free `nl_refuse "<option>"
"$VALUE"` calls, one line per raw value, right after its existing newline line (so every existing newline refusal keeps
its text), plus one new parse-loop case arm that refuses an option name holding a newline or a CR (`-*` on ad, bb, dd,
ic; `--*` on ibd, which reads a single-dash argument as a DRIVER, refused by its G-X6 `DRIVER (resolved)` line,
ref-cr-refuse ROW 10). Text: `<tool>: <option>: a newline or a CR is not allowed (it would forge report lines)`,
`VERDICT NO-VERDICT`, exit 2, 0 spawns; the label names the option, never the value. No new spawn, subshell or write;
self-test counts unchanged. Gate: test/nonpath-cr-refuse.test.mjs, 395 tests = 93 refusal rows + 93 old twins on 861f3d3
(each fails there; all but the 5 V6 twins also show the raw CR / LF echo) + 83 controls + 5 budget rows + 54 mutants and
54 revert checks + 10 self-test count rows (5 tools x live / 861f3d3) + 3 census / retention rows (M1 arm dropped 5, M2
each line dropped 24, M3 block moved above NODE_RES 5, M4 first entry only 11, M5 arm newline-only 5, M6 arm narrowed to
`--*` 4), each mutant with a revert check; also audit-x6 ROW 5 / 5p and ext-audit N11 / N28 / N28p / MD38n. Lesson of
#125 applied: a check over a list needs a row per list position, and the first-entry-only mutants (M4) are the teeth
(--fn `add,x<CR>`, --v8-flags position 2, --max `add=1,b<CR>=1`, --tiers `turbo,<CR>maglev`). Review: B2 + B3 r1
REJECTED (test-only: no row put a CR in a SINGLE-dash option name, so a mutant narrowing the arm to `--*` survived;
fixed by row U4 and mutants M6), r2 APPROVED. Also closed: a report-head forge (Q-B76-FGV8R (a)): probe P5
(.handoff/evidence/b76-fg/P5.txt, real node v26.8.2) showed that `--v8-flags $'--stack-size=100\rx'` passed the shape
check, the deny arms and the allowlist on 861f3d3 and was written with the raw CR into the report head `v8 flags` line
of all five tools (node then refused it, rc 2); the new `--v8-flags` line refuses it first. Q-B76-FGPATH (a): a CR in a
PATH DIRECTORY name still reaches the `node binary is not an executable file: <dir>/node` refusal (P6,
.handoff/evidence/b76-fg/P6.txt: all five tools, a non-executable node in `p<CR>/` on PATH; an executable one is already
refused by `--node (resolved)`), because that name is resolved by a PATH lookup, not typed: no code change, documented
under #122 (README / llms.txt Known limits: "a name that git, readlink or a PATH lookup resolved"). CHANGED text: a CR
in a raw `--node` path (or `$NODE`) now says `--node:` (was `--node (resolved):`), and so does a newline on bb (was
`node binary: a newline is not allowed in the resolved path`, or a raw echo); the other tools' newline texts are
unchanged; `--node (resolved)` stays for a PATH-lookup name (audit-x6 ROW 5p, ext-audit N28p); a newline in --runs says
`--runs:`. B2 finding F1: bb's N11 `-ef` check (a PATH directory ending in a newline plus the same name without it) is
now reachable only that way, since a raw --node or $NODE is refused first; ext-audit N9 keeps the check statically (a
comment records it). Roots: ad cd026337 -> cfcaa43a, bb 409a1543 -> deeee04c, dd a6c13350 -> 95e12a28, ic d85d8b0e ->
15316298, ibd fe8919f5 -> 7a5cf99b; lib unchanged. npm test: 4034 tests, 4020 pass, 0 fail, 14 skip, rc 0, 1687 s
(.handoff/evidence/b77-npm/NPMTEST-fg.*). Tier: DETERMINISTIC. The README / llms.txt Known-limits bullet for #126 is
deleted.
Evidence: `.handoff/RULINGS-b75.md`, `.handoff/RULINGS-b76.md`, `.handoff/evidence/b76-fg/`.

**#127 X10 (audit 2026-11-10-cross-script): bb and ibd parse the --print-bytecode stream with two rule sets (class 3;
documented (Q-B77-X10 (a)); source b77 confirmation pass part B, claude-opus-5-5).** bytecode-budget's COUNT_AWK
(src/bytecode-budget.sh:279-288 now; :265-274 at 6aa2cf3, the finding cites 265-275) counts `<count> <bad> <lengths>`
for the function name; lib/v8probe.sh BYTECODE_AWK (:23-32, the finding cites 23-33; the same lines at 6aa2cf3) prints
the lengths, or `?` on a torn stream. MEASURED by the audit (BSD awk, fixtures in X10;
audit/2026-11-10-cross-script/FINDINGS.md:182-188, :233): the two tear forms of the b62 evidence, a header split by
newlines and `Bytecode length: ` / `50`, are caught by both (bb: bad > 0, judge NO-VERDICT; ibd: `?`); a blank line
between a whole header and its length is NO-VERDICT in bb (`3 2 3`) and read cleanly by ibd (`3,50`); bb needs the
length on the very next line and refuses a trailing CR, ibd accepts both; ibd checks that the header is whole, bb does
not (bb's adjacency rule catches the same tears). A tear inside the digits (`Bytecode length: 5` / `0`) is the separate
finding X11 (#112, DECLINED, Q-B66-X11 "Document"): both parsers read 5 with no bad count and no `?` (bb `2 0 3,5`, ibd
`3,5`). No wrong verdict was measured for X10 (class 3: bb is stricter; both fail closed on the two measured tear
forms). Confirmation pass, part B (.handoff/evidence/b77-confirm/B/CONFIRM-B.md, xs.rc.out, xs.control.out): the X10 row
is RED on the RC (b77, F-G B1 + B2 tree) and RED on the control 6aa2cf3, with identical output. The finding's own fix
text: "none required; note the two rule sets in LEDGER, or move both to one lib/ parser (DESIGN)". No triage record
existed: RULINGS-b66-cross.md routes X10 to no question and does not list it OUT. Ruled (Q-B77-X10 (a), maintainer
2026-11-12, RULINGS-b77.md): "Document; no code change before 1.0.0" -- a documented known difference (class 3: both
parsers fail closed on every measured tear form; bb is stricter); no README / llms.txt bullet; one shared lib/ parser
stays a post-1.0 candidate.
Evidence: `audit/2026-11-10-cross-script/FINDINGS.md`, `.handoff/evidence/b77-confirm/B/`.

**#138 allocation-diff guard hand-over: a stack-guard GC inside the gcn.cjs P/Q overlap (H1) or after the gcn write
(H2) reads "trace lost 1 GC line" (b97; H2 accepted in 1.5.2 by S1-DELTA, (j); F-H1 CLOSED, (h); H3d OPEN).** (a)
Sighting: CI run 45091044522 (job 137420421262, ubuntu-latest, node v26.13.1, V8 14.6.202.34-node.40) read the L2
control (D-F64 `--zero --runs 3`) as NO-VERDICT "trace lost 1 GC line in run 1 (guard count 13, trace 12)", exit 2 (want
0 ZERO), with young 0,0,0 / old 0 (12 GC lines before the fence, 6 after end). The window read clean; only the guard
cross-check failed, so the tool failed closed. The first sighting in any saved CI log; the 7 other legs were green. (b)
Mechanism: node's GCProfiler `Stop()` copies the record before it allocates and never removes its GC callbacks; the
gcn.cjs preload starts profiler Q before it stops P, so one GC in that window is counted by both (H1); a GC serviced at
the `stop()` entry after the gcn write is counted while its trace line lands after gcn (H2). Both give count = g + 1,
the exact message. A natural trigger is a GC requested through the stack guard (V8 finalizes incremental marking that
way) and serviced at the next JS entry. (c) Proof: injection with `%ScheduleGCInStackCheck`, 5/5 runs per window (H1
between Q.start and P.stop, H2 between the gcn write and Q.stop), the unchanged gcn.cjs 5/5 clean and the control before
Q.start 5/5 clean. Natural trigger seen (an mc2 driver, 6 of 200 runs with an Incremental Mark-Compact line right after
gcn); a natural hit 0 of 800 locally (300 + 300 under load + 200 mc2). Every number is a COUNT, REPORTED, macOS arm64
node v26.8.2. H3 (a real line missing from the trace) is NOT excluded: it needs one ubuntu node 26.13 D-F64 baseline (g,
p, count): 13 / 7 / 13 means a line went missing (H3), 12 / 6 / 12 means one GC was counted extra (H1 or H2). (d)
Consequence: a false NO-VERDICT (fail closed), never a wrong verdict by itself; but an H1 double count can cancel one
genuinely lost line ("a lost line cancelled by an extra one" is already a Not-detected case). Every live allocation-diff
row has the same exposure. (e) Rulings: Q-B97-L2FIX (a) (diagnose first; the F-H1 fix, GCs seen by both profilers
counted once, gets a planner after the evidence, in 1.1.2 or 1.2.0; gcn.cjs sha pinned by self-test A14), Q-B97-L2ROW
(a) and Q-B98-L2TWINS (a) (tests accept exactly this NO-VERDICT on the L2 control and audit-g3 A2, with a dump on any
guard NO-VERDICT in the live rows; audit-g0 G-T4 real and env-strip alloc stay strict), Q-B98-A2PIN (a). Law: a guard
cross-check has its own race windows: every hand-over between two counters is a window a GC can land in. What would
close it: the ubuntu baseline plus the next CI sighting's dump (H1 / H2 / H3). Evidence (local, untracked):
`.handoff/FINDING-b97-L2TRACE.md`, `.handoff/b97/L2/probes/`.

(f) Addendum (b102, 1.1.2 G-A): the one CI dump (run 45133611956, ubuntu-latest, node v26.13.1) names neither H1 nor H2:
GC lines 6 / 0 / 6 / 1 (before start / start..end / end..gcn / after gcn), guard count 13, trace 12, and the line after
gcn is BYTE-IDENTICAL to the last line before gcn (an allocation-failure Scavenge): a lost 7th fence line plus a
duplicated line, "H3d". UNVERIFIED (the ubuntu baseline was not captured); F-H1 stays after 1.1.2. 1.1.2 prints the
baseline on every run: the live L2 row and audit-g3 A2 emit one `D-F64 baseline (<node> <plat>/<arch>): run k a/b/c/d
count C` diagnostic (Q-B100-BASEDIAG (a); C only where judge checked it, else `?`; #140), so the next CI legs record
it; the first ubuntu / node 26.13 sighting is the CI run of the 1.1.2 commits. Evidence (local,
untracked): `.handoff/FINDING-b97-L2TRACE.md` section 8, `.handoff/b100/FACTS.md`.

(g) Addendum (b103, FILLERS 52): the baseline (f) asked for is in. CI run 45430316847 (push of 52f3f2b, the 1.1.2 G-A /
G-B / G-C commits; 8/8 success); each leg printed the `D-F64 baseline` line twice (live L2 row and audit-g3 A2), same
values, 3 runs per leg, all identical within each leg: `run k a/b/c/d count C`, a/b/c/d as (f) defines. ubuntu node
v26.13.1 (job 138573487437): `D-F64 baseline (v26.13.1 linux/x64): run 1 6/0/7/0 count 13; run 2 6/0/7/0 count 13; run 3
6/0/7/0 count 13`. macOS node v26.13.1 (job 138573486949, darwin/arm64): 6/0/7/0 count 13 (x3). Node v26.8.2 (ubuntu
138573487114, macOS 138573488274): 6/0/7/0 count 13 (x3). Node v24.22.3 (ubuntu 138573486943, macOS 138573486944):
5/0/7/0 count 12 (x3). Node v22.23.5 (ubuntu 138573486344, macOS 138573487488): 5/0/6/1 count 11 (x3). Reading, by (c)'s
own predicate (as (g, p, count)): the ubuntu node 26.13 baseline is g = 13 lines before gcn, p = 7 (end..gcn), count 13,
which is the H3 side ("13 / 7 / 13 means a line went missing"), not the H1 / H2 side (12 / 6 / 12). The one dump ((f):
6/0/6/1, guard count 13, trace 12) had the baseline's guard count (no extra count, so not H1 / H2 alone, if the dump run
had the baseline's 13 GCs) and one of the 7 end..gcn lines missing before gcn, plus one line after gcn: consistent with
"H3d" (a lost fence line plus a duplicated line). The baseline does not show WHY a line is lost or duplicated: the H3d
mechanism stays UNVERIFIED. On node 22 a line after gcn (d = 1) is the normal baseline, so "a line after gcn" alone is
not anomalous there. Consequence: the planned F-H1 fix (count once the GCs seen by both profilers) targets H1, which
this baseline does not support as the sightings' cause (H1 stays an injection-proven window, (c), whose double count can
cancel a lost line, (d)); F-H1's premise goes back to the maintainer before any planner (to be re-ruled). REPORTED
(hosted CI, one run, 3 runs per leg). Evidence (local, untracked): `.handoff/evidence/b103-ci/` (per-job logs
`<job>-<leg>.log`, job list `jobs-45430316847.txt`).

(h) Addendum (r-fh1, 2026-12-10): research pass .handoff/PROPOSAL-fh1-h3d.md. CI census of 136 runs since 2026-11-24
(133 logs read): 4332 D-F64 tuples. Count = g + 1 in 1 (macos 26.14.0); 'last fence GC after gcn, uncounted' is common
on 26.x and the node 22 modal shape (ubuntu 26.13.1 26/516, ubuntu 26.8.2 34/528, macos 26.14.0 108/264, node 22
1162/1176; node 24 0/1044). 3 new trace-lost dumps: 2 with a DISTINCT post-gcn line (ubuntu 26.8.2), 1 with a same-ms
twin (macos 26.14.0); each reads H2 or H1 + an uncounted after-copy GC (not separated). Local (darwin, 7 nodes): 2700
census + 3100 brink-sweep runs, every run count = g. 0 H1, 0 H2, 0 lost-line replays (45 R5 count = g runs carry a
byte-identical after-gcn twin). V8 prints the trace line synchronously (source + 8000 forced-GC slots on 26.13.1 arm64 /
x64 and 26.8.2). Same-ms GCs print byte-identical lines routinely, so byte identity alone is no replay. F-H1 CLOSED
(Q-FH1-VERDICT (a); pure H1 0 of 4332). The sightings read H2 or H1 + an after-copy GC: research S1 sandwich with a P/Q
overlap record (Q-FH1-H2 (b)). b100 replay open: ubuntu capture (Q-FH1-B100 (b)). Correction to (d): an H1 double count
and a lost line both raise count - g and never cancel. A lost line is cancelled only by a replayed trace line or a
missed count. The overlap is test acceptance (Q-B97-L2ROW (a)) (Q-FH1-LEDGERD (a)). Law: byte identity alone is no
replay: distinct GCs printed in one ms are routinely byte-identical (R2: 19-565 identical consecutive pairs per 300
runs; R5: 45 of 493 runs with a line after gcn copy the last pre-gcn line with count = g, 2 of them after a 3-4 ms gap);
judge a replay by counts (count vs g and the window delta), never by the text or a ms gap alone. REPORTED, counts.
Evidence (local, untracked): .handoff/PROPOSAL-fh1-h3d.md, .handoff/research/post-1.0/fh1/.

(i) Addendum (r-fh2 + r-fh2b, 2026-12-10): research passes .handoff/PROPOSAL-fh2-sandwich.md (sections 1-9, 10). A
probe-only preload (gcn-led: P, Q and a third profiler R from right before the gcn write) classifies each run by
matching GCProfiler record keys (gcType + before / after used + before / after total heap) across profilers: ovPQ (H1),
wQR (the S1 window) and rOnly (AC). Controls 160/160 on node 26.8.2 / 26.13.1 darwin: H1-inj ovPQ 1, H2-inj wQR 1,
AC-inj rOnly >= 1, H0-inj no false overlap. Natural local census: 920 gcn-led runs, ovPQ 0, wQR 0. Matching records to
trace lines by heap size is VOID: the first GC after a profiler start sits 0.44-0.74 MB above its line in 12 of 900
runs. Of the S1 shapes, only the key-matched window (S1-DELTA) accepts the injected H2 and refuses every simulated lost
/ replayed / phantom line on the 900 natural runs; its cheaper variants each mask a fault in 183 of 900. Both ubuntu
L1-area dumps are the teeth spawn (D-LIT, no pretenuring pin; AC 102/300 locally). The key is not an identity: Q's last
two records are byte-equal in every non-H2 fh2 run (1040/1080), so the longest suffix / prefix match (today's overlap())
can over-count (claims review r1 B4). r-fh2b: an R-only record that repeats Q's last key and a window GC with that key
give the same key lists, so no key-only rule tells them apart. The tie rule is DISTINCT (Q-FH2B-TIE (a)): wQR = k only
when exactly one k matches and no matched key occurs elsewhere in Q or R; no match -> 0; otherwise NO-VERDICT. On six
synthetic tie cases the naive longest match goes fail-open on 3 and DISTINCT on 0. In the 1080 fh2 runs |C| >= 2 never
occurred and every rule agreed. A real-node tie control (240 runs, 210 with perf_hooks truth, 50 of them in the 4
variants past the pre-registered 10% VOID kill line; 160 without them) did not fire: no record after R.start repeated a
key from before it (0/210; the window GC sits +32.8 KB above the fence key in after-used (one run +48 B), and R-only
records settle +488 / +7336 B above it; not attributed per call). Rulings Q-FH2B-TIE / -CTL / -RESID / -OVPQ (a)
(maintainer, 2026-12-10, PROPOSAL 10.7): DISTINCT for the S1 window, synthetic tie rows as the must-fire control, the
unique-key cross-boundary coincidence a documented S1 residual, ovPQ keeps the longest match (it never under-counts an
H1). Law: match GCs across profilers by record key with an explicit tie rule that fails closed when a matched key
repeats elsewhere in either list (a unique-key coincidence across the boundary is not detectable by keys: a documented
S1 residual); never pair a record to a trace line by its printed size. REPORTED, counts. Evidence (local, untracked):
.handoff/PROPOSAL-fh2-sandwich.md, .handoff/research/post-1.0/fh2/, .handoff/research/post-1.0/fh2b/.

(j) Addendum (s1-delta, 2026-12-11): S1-DELTA shipped in 1.5.2 (commit 51185b6; root `allocation-diff.sh` sha256-8
65bb1549; self-test 106 checks): the key-matched window (DISTINCT tie rule) accepts an H2 guard-window GC with one
REPORTED line; NV and any other excess refuse. Law: the fd-3 body format is also read by a fork() child's IPC parent,
so a guard output change must be probed with a fork driver. That was the defect both rung reviews missed, caught by the
test-only batch's live D-FORK row: "N 0\n" is not JSON, the parent threw SyntaxError, and D-FORK read "driver exited 1"
instead of "gcn given twice". Q-S1-FORK RULED (a) (maintainer, 2026-12-11, s1-delta): the preload skips the fd-3 write
when process.channel is set. Residuals R1-R6 are documented (src/allocation-diff.sh header, README, llms.txt,
CHANGELOG). Tier: DETERMINISTIC (`--self-test` S1-1..S1-16, the test/allocation-diff-s1.test.mjs rows, the live D-FORK
row); R1-R6 design (not gated). Evidence (local, untracked): .handoff/s1-delta/ (RULED-in-burst.md, evidence/B4/).

**#146 shape-diff known limits (1.2.0, b103 - b120).** Each is stated in the README and llms.txt; the CHANGELOG states (1), (3), (5), (6), (8) - (10), (12), (14) and (15) and
points here.
(1) Blind spot: a single cold `Array.prototype.push(1.5)` call emits 0 trace lines (darwin arm64, node v22.23.5,
v24.22.3, v26.8.2, v27.0.0-alpha.0.1.0: "push 0:2 on all four", f9f671a), so two drivers that differ only by that
call read SAME; the live row S8 pins 1 cold call = 0 lines against 200 calls = 2 lines (REPORTED). Not covered by a
`--stable` mode (#145). (2) D-E: the owner key is path-stripped, so two `del` helpers in different files share one
UM key; instability moving between them reads SAME; not probed. (3) Guard / warm-up: a function with no optimizing
compile and no attributed map / shape event in a run reads NO-VERDICT (compiled-but-uncalled, a clean array
function); warm up before the traced calls. Warm-up number: e.g. 20000 calls (nominal; one research run on v26.8.2,
not reproduced; Q-B103-WARMNUM (a)). No live row shows the guard cleared by warm-up: S5 / L3 are the Q-SD-OWNER N1
rows (at 200 calls the non-target helper del owns the event, NO-VERDICT by the UE-diff reason; at 20000 it inlines
into mk, DIFF). The call count at which a helper inlines can differ from a default-tier run (D-C). (4) N7: V8 log-format drift (a renamed or suppressed prefix) can blind the tool; RECHECK2 N7, disclosed, not
probed on a future V8. (5) D-C and the A8 limit: the tool traces with `--no-sparkplug --no-node-snapshot` (not node's
default tier config); a default-tier A/B on node 24.22.3 / 26.8.2 (TASK 0a, run 20261124T234614Z-full, QUIET host,
1019 s, darwin arm64) read `TASK0A DECISION: SAME -- node >= 22 stands` (Q-SD-NODE (a), SPEC A8; REPORTED, one run),
and the recorded limit: the A/B shows default-tier Sparkplug, as it behaves for the run-probes drivers on 24.22.3 /
26.8.2 darwin-arm64, changes no verdict; no user function ran in a Sparkplug frame in arm B, so verdicts with user
code in baseline frames are not covered. Rule: a limit is stated where the verdict is read, with its provenance.
Evidence (local, untracked): `.handoff/research/post-1.0/RECHECK2-shape-diff.md` section 5, `.handoff/b103/SPEC-1.2.0.md`
A8, `.handoff/evidence/b109-facts/`.
Added b120 (b112 real-project pass, b117 RP pass #153; all fail closed; REPORTED): (6) F3: two same-name functions (e.g. a
registry method plus a module wrapper) read "ambiguous target function" once both compile; an arrow assigned as
`read.set = (value) => ...` gets the inferred name `read.set`, which `--fn` refuses, so such code is only ever
unattributed. (7) F4 (display): UNATTR GEN counts are trace lines (one event = 2 lines); attributed sites dedupe; verdicts
unaffected (`.handoff/b112/real-signal/HANDBACK.md`). (8) L-1: node v26.8.2 sometimes drops elements-transition lines
(LiteSignal P1 null control NO-VERDICT in 3 of 10 runs). (9) L-2: a constructor field add, or a push that moves the elements
kind, reads SAME / NO-VERDICT in default mode; check a field-added commit with `--include-transitions`. (10) L-3: a deopt
loop with no shape event reads SAME (shape-diff sees shapes, not deopts: use deopt-diff). (11) L-4: a back-pointer-less
attribute reconfigure normalizes (MAP_NORMALIZE, NO-VERDICT, fail-closed); the #147 path is UNVERIFIED. (12) O-2: the GEN key
includes the `(+N maps)` count, so a changed count alone reads DIFF (defensible). (13) D-1: the verdict precedence is
NO-VERDICT > DIFF > SAME over every function; the README states it, `-h` does not (Q-B120-D1 (a): no engine edit in 1.2.0).
(14) T-1: `--fn <Class>` on a class with instance or static fields (incl. private fields and `static {}`) reads NO-VERDICT
"ambiguous target function": V8 logs each field initializer under the class name at the field line; a class expression
escapes (unnamed initializer); target the methods, not the class. (15) T-2: an added or removed NON-target class with
fields reads NO-VERDICT (each field declaration adds a 1-hit top-level CopyAddDescriptor MAP_REPLACE line per run, counted
as non-target instability); a field-less class reads SAME (C-21 MapCreate single-hit rule). T-1 / T-2: see #153 and
Q-B119-T1 (a); no fix version is promised.
Erratum (b120, M14): the default-tier A/B in (5) ran against the research prototype, not the shipped root.
Amended 1.3.1: (14) fixed within the stated limit (#170, #172); (15) stands.

**#147 shape-diff LEAD D-F: an attribute-only reconfigure may be filtered as a no-op (UNVERIFIED, b103).** A `(+N maps)`
generalization line whose from / to representations are identical is filtered as a no-op by the shape reader; a
Deprecate map event probably still catches such a change, but no probe was run. LEAD only: no README / llms claim
beyond "not probed". What would close it: a driver that reconfigures a property's attributes only, A/B-ed on node
22 / 24 / 26 / 27. Evidence (local, untracked): `.handoff/research/post-1.0/RECHECK2-shape-diff.md` section 5 (D-F).
Follow-up (b120, 1.2.0 docs; the text above is history and stays): the filter half of this LEAD is closed by M2a (C-22, cfccd11): a `(+N maps)` generalization is no longer a no-op, and a target `[reconfiguring]` line is a RECONF verdict record (M2b). A back-pointer-less attribute reconfigure still normalizes (MAP_NORMALIZE, NO-VERDICT, fail-closed; see #146 (11)); that path is UNVERIFIED.

**#153 shape-diff RP 1.2.0 real-code pass (b117): canned tests and tiny drivers missed a refusal that every field-declared class hits.**
The pre-release pass ran the frozen engine (4b9de94 / 2478f409) on 86 N1 rows over LiteSignal, LiteArena, LiteFastBit32, LiteLogLogN and
LiteYggdrasil (expectations frozen from the diffs before any run; --runs 5; N1 v26.8.2, N2 v26.3.1): 68 MATCH, 10 MISMATCH, 8 unexpected
NO-VERDICT; no wrong SAME / DIFF on any row. F1 (MapCreate cache fill) and F2 (map-move) held on real code (Signal P3 SAME, snapshot
A/A x10 SAME with map-move in 6 of 10 invocations, --stress-compaction SAME). Caught: T-1 -- V8 logs a class-field initializer
(instance, private, static, `static {}`) under the CLASS NAME at the field line, so `--fn <Class>` refuses as "ambiguous target
function" (MAP_AWK FDEF / AMBIG); fails closed only, but it made two A/A rows NO-VERDICT and hid real ctor DIFFs; class expressions
escape (unnamed initializer). T-2 -- any field declaration adds one top-level `CopyAddDescriptor` MAP_REPLACE per run (a private brand two
prototype lines more), counted as non-target instability (SAME -> NO-VERDICT only). Rulings Q-B117-T1 (a) engine fix before docs, Q-B117-T2 (b) extend the single-hit exemption in that unit; both fixes were rejected in review twice (b118, b119) and deferred past 1.2.0 (Q-B119-T1 (a)): T-1 / T-2 ship as #146 known limits. Limits measured, not fixed: a ctor field add or a push elements move reads
SAME / NO-VERDICT in default mode (use --include-transitions); a deopt loop with no shape event reads SAME; a back-pointer-less attribute
reconfigure normalizes (MAP_NORMALIZE, fail-closed; #147 path still UNVERIFIED); v26.8.2 sometimes drops elements-transition lines
(Signal P1 null control, 3 of 10 runs). Rule: a real-code pass picks at least one target per language construct the package uses
(class with fields, static fields, class expression, closure) and an A/A row on each; a construct with no A/A row is untested, however
green the suite. Evidence (local, untracked): `.handoff/evidence/realproj-1.2.0/SUMMARY.md`, per-package CASES / SCORE / TRIAGE, xcheck/.

**#154 shape-diff b118: a planner RISK line "never a false SAME" was disproved in review.** R-CI (alias every class-field initializer location into the class) also aliased a genuinely different same-name function (a nested or parenthesized `function C` beside a class; reviewer drivers h1 / h2 / h5) and gave a false SAME; engine review r1 (DESIGN) caught it and the diff was parked as b118-U2. Rule: a planner's "never X" claim is a hypothesis until an adversarial driver tries X. Evidence (local, untracked): `.handoff/b118/handbacks/REVIEW-U2-r1.md`.

**#155 shape-diff b119: evidence ties built from map lines any code can emit are fakeable.** The re-plan tied the alias to a static-member line (SL) and a class-fields line (IL) (ruling Q-B119-H1S (a), "Narrow, fail closed"). A parenthesized `function C` writing `K.t = 1` onto the class faked SL (x2stat, x6h5w), and a top-level `C[Symbol()] = 0` faked IL (x1sym): rc 0 SAME against rc 2 on HEAD (4b9de94 / 2478f409), on node v26.8.2 and v22.23.5, 12 / 12 cells (REPORTED). Engine review r1 REJECTED (second engine REJECT on U2; parked b119-U2). Rule: an evidence tie must come from something only the construct itself produces (position or window), never "a line on its map chain". Evidence (local, untracked): `.handoff/b119/handbacks/REVIEW-U2-r1.md`, `.handoff/evidence/b119-review/`.

**#156 ic-diff on V8 15.6: a new IC state char read NO-VERDICT (b122 corpus F-B122-1; fixed b123).** node v27.0.0-alpha.0.1.0 (V8 15.6.75.50) logs IC state `H` = HOMOMORPHIC ("Many receiver types have been seen with the same handler."; src/ic/ic.cc `TransitionMarkFromState`, src/common/globals.h `InlineCacheState`), and ic-diff refused it fail-closed. The b122 corpus pinned it; the maintainer chose to fix it first, as 1.2.1 (Q-REL-ORDER (a)). U0 read the print table at the exact V8 tag of each node (12.4.254.21 / 13.6.233.17 / 14.6.202.34 print X01P^NDG; 15.6.75.50 adds H). The probe pinned the meaning: 6 maps sharing one field handler read P -> H on 27, while different handlers, or `--no-homomorphic-ic`, read P -> N (REPORTED, one run per cell). `H` is accepted as its own state, never folded into `N` (Q-B123-H (a)). Rule: accept an engine-drift token only from the engine's own print table at the node's exact V8 tag, plus a live probe that pins its meaning. A new state is never aliased to an old one by its name or position in the table. Evidence (local, untracked): `.handoff/b123/Q-B123.md`, `.handoff/b123/u0/probe-u0.log`.

**#157 allocation-diff on V8 12.4: `Scavenge (interleaved)` read NO-VERDICT (b122 corpus F-B122-2; fixed b123).** V8 12.4 / 13.6 print ` (interleaved)` after a young GC that ran while a full GC cycle was running (src/heap/gc-tracer.cc), and allocation-diff refused it as an unknown kind. On v22.23.5 the guard-old-gc driver gave 10 young GCs in the window in all 6 runs, but the interleaved share varied (8, 5, 6, 6, 4, 4; REPORTED). A suffix that marks timing, not kind, must fold into its base kind: kept as a kind of its own, it would make the null control fail run by run. Fixed by dropping one trailing ` (interleaved)` after Scavenge / Minor Mark-Sweep only (Q-B123-GCSET (a)). Engine review r1 caught a -h overclaim: `Minor Mark-Sweep (interleaved)` comes from the source alone and no node has printed it. Rule: in -h, keep a text accepted from the source alone apart from the texts a node has printed. Evidence (local, untracked): `.handoff/b123/Q-B123.md`, the r1 / r2 overlays `.handoff/review/b123/` (the r1 finding: `.handoff/b123/REVIEW-r1.md`).

**#158 b125: the LiteSignal "path-length deopt" was a module graph that did not load, not a path effect (no tool defect).** LiteSignal's report (`research/signal/README.md` section 3 as first written, REPORTED, v26.8.2, 3 runs; the LiteSignal session WITHDREW it on 2026-11-28 after this finding): byte-identical `Signal.js` from its live path fired the `markDownstream` / `read.set` TurboFan `out of bounds` deopt 2 per run, a scratch copy 0. `Signal.js` (LiteSignal 683e278) ends `export {watch, when, whenAsync} from "./Watch.js"`, so a copy without its sibling throws ERR_MODULE_NOT_FOUND before any user code runs, and `grep -c 'out of bounds'` counts 0 on the error text. b125 U0 (REPORTED: untimed, quiet-lock, `--single-threaded --trace-deopt`, 5 runs per cell (v26.3.1: 3; the no-Watch.js controls: 1-2), 2026-11-28 00:22-00:24Z, load1 1.66-2.17): the lone copy gave 0 bailout lines and no `done` line in 10 / 10 runs (two lengths); with `Watch.js` staged beside it, copies at 36, 44, 45, 46, 69, 80 and 120 chars, a 76-char path 11 dirs deep, a symlinked dir and file-URL / relative specifiers all gave 2 `out of bounds` lines and 9 bailouts per run, the same per-function reason multiset as the live path; without `--single-threaded`, 1 / 11 at both 36 and 120. node v22.23.5 (`out of bounds` / bailout lines per run: 2 / 7), v24.22.3 (2 / 10), v26.3.1 (2 / 9) and v27.0.0-alpha.0.1.0 (2 / 10) are identical at 36 vs 120 chars. U1: deopt-diff (driver mode, natives on and off, both side orders; v26.8.2 and v24.22.3) and ic-diff (v26.8.2 and v27-alpha) read SAME on the Signal pair at 37 vs 136 chars with `--fn markDownstream,flushEffects,executeEffect`; an after side without `Watch.js` reads NO-VERDICT "driver exited 1 in run 1" in both; deopt-diff file mode on `Signal.js` is NO-VERDICT by design (one module file per side, -h); bytecode-budget, allocation-diff and alloc-per-op A/A at 37 vs 136 chars read SAME. Unlike #121 F-B (node's own `normalizeString` reached Maglev only on paths >= 45 chars), the target functions here show no path effect on any node tried. Rule: a probe that counts trace lines first proves the program ran to its end (a `done` line and exit 0) and fails when it saw 0 trace lines; a count from a run that failed is not 0. The tools already hold this (a non-zero driver exit is NO-VERDICT); the corpus pins it: `mocks/deopt-diff/` and `mocks/ic-diff/` `aa-pathlen` (SAME) and `guard-missing-import` (NO-VERDICT). Evidence (local, untracked): `.handoff/research/post-1.0/pathlen/RESEARCH.md`, `evidence/r0-r5`, `evidence/u2-run.log`, raw traces and tool outputs in `evidence/raw/`.

**#159 code-size-diff C6 real-code rung (burst c6): no wrong verdict on 37 real rows, but the real code broke two premises the canned drivers held (tier reach; run-to-run size, #160).** The frozen prototype (8f6d0b4 / 45375555) ran 37 frozen rows over LiteSignal 683e278, LiteArena 4c7777d, LiteFastBit32 bdb8562, LiteYggdrasil 97a544c and LiteLogLogN 4839b33 (2 known-DIFF, 2 known-SAME, A/A same path, A/A straddling 45 chars, 1 must-fail per package; LiteSignal + R1 / R1b, the registries rows). Expectations were sha-frozen from the diffs before any run, and calibrated only from the A/A trace before any pair row (REPORTED: untimed, quiet-lock, --runs 5, 2026-11-28 01:26-01:47Z, load1 1.01-2.39, N1 v26.8.2, re-runs on N2 v26.3.1, darwin-arm64). Result: 29 MATCH, 3 MISMATCH (all expectation errors, identical on N2), 5 NO-VERDICT (#160), 0 VOID (every run printed its done line), 0 wrong SAME / DIFF, R6 not hit; 7 calibration rows 7 / 7 MATCH; every must-fail read DIFF except LogLogN's frozen MF (NO-VERDICT, #160), whose successor-only companion MFs read DIFF and carries the teeth. What only real code showed: (1) with natural warmup, LiteArena `joinN` (on all 7 rows; `despawn` on 5) and LiteSignal `executeEffect` / `boxSet` never reached TurboFan, so Q-CSD-TIERMISS (a) as written, read per target, would turn all 7 LiteArena rows and 3 LiteSignal rows NO-VERDICT, a measured Maglev DIFF included (Q-C6-TIERMISS); (2) a byte-identical body can change size when code outside it changes (LiteYggdrasil `getMeasure` turbo 2180 -> 2196 B in a commit that adds module-scope consts, a class and a constructor field; cause UNVERIFIED); (3) a commit can move only off-default tiers (LiteFastBit32 `clz32(v | 0)`: ignition +3 B, Sparkplug +16 B, default tiers SAME); (4) LiteSignal's "1 vs 2 registries" is 2 vs 3 because Signal.js builds a module-level `defaultRegistry` at import; the true 1 vs 2 moves `refreshComputed` turbo 2828 -> 3752 B and `markDownstream` 2220 -> 2752 B, with the context-specialization `'` on the before side only (the audit's UNVERIFIED 2,700 -> 3,832 / 1,716 -> 2,216 agree in direction, not in bytes). Rule: a known-SAME target needs the code around it unchanged, not just its body; and a size tool's tier rule is ruled on real drivers, never on canned ones alone. Evidence (local, untracked): `.handoff/research/post-1.0/csd-c6/` (INTAKE.md, SUMMARY.md, `<pkg>/` CASES / FROZEN / SCORE / TRIAGE / raw); the 4 new Q-ids in `.handoff/PROPOSAL-code-size-diff.md`.

**#160 F-C6-1 (burst c6): Maglev code size is not repeatable run to run on one build for some real functions.** LiteLogLogN `predecessor`'s context-specialized Maglev code read 3212 or 3228 B across runs of one staged build on v26.8.2 and v26.3.1 (REPORTED: untimed, quiet-lock, --runs 5 per side, diagnostic --runs 10 on the AA1 dirs, 2026-11-28 01:41-01:47Z, load1 1.26-1.80, darwin-arm64) (14 / 6 of 20 runs in the diagnostic, 7 / 3 per side), while its TurboFan size repeated within every side in all 100 runs (1328 or 1428 B by build); the non-target RoaringSet `add` flipped 5960 | 5968 B. `--v8-flags --single-threaded` (accepted and applied) gave exactly the same split, so background-thread timing is unlikely; the cause is UNVERIFIED. The prototype's null control (run 1 vs runs 2..N) read NO-VERDICT on all 5 rows that select `predecessor`, fail closed as -h documents; successor-only companion rows on the same builds read as expected. RESEARCH.md R2 ("kill if size varies across runs on one binary") held on the canned probes only. Rule: a repeatability premise proven on canned drivers is re-proven on real code before a design leans on it; the null control stays the guard (Q-C6-DRIFT). Evidence (local, untracked): `.handoff/research/post-1.0/csd-c6/LiteLogLogN/` (TRIAGE.md, DIAG-maglev-drift.md, raw/).

**#161 csd-130 G4-B1: %NeverOptimizeFunction changes the --log-code shape, and is a V8 fatal next to %Prepare / %OptimizeFunctionOnNextCall on v22 / v24.** Any driver that calls %NeverOptimizeFunction (the planned tf-never, sp-ctrl, sp-diff) logs a `code-disable-optimization,<fn>,Optimization is always disabled` event and a bytecode code-creation record with an EMPTY $9 marker (`natFn::12`, `medFn::69`), not `~`; the frozen code-size-diff prototype reads both as X (NO-VERDICT on the unknown event). With %PrepareFunctionForOptimization / %OptimizeFunctionOnNextCall in either order it aborts with `Check failed: v8_flags.fuzzing`, exit 133, on v22.23.5 and v24.22.3 (REPORTED: untimed, quiet-lock, darwin-arm64, 2026-11-28, G4-B1 TASK 0 probes). Ruled Q-CSD130-NEVEROPT (a): the engine stays strict (both shapes X), the live lanes drop %NeverOptimizeFunction (SP = the natural-warmup SPNAT pair, 20 / 20 on 22 / 24 / 26; the TF-NEVER lane dropped, its one-sided reason pinned by canned rows), and -h / README state the limit. Rule: a natives-syntax control is re-probed for the log shape it adds and for fatals on every node of the matrix before a lane leans on it. Evidence (local, untracked): `.handoff/csd-130/REPORT-g4b1.md` C2 / C3, `.handoff/csd-130/evidence/g4-t0/neveropt-shape.log`, `tf-never-order.log`.

**#166 csd-130o M2 (fixed in csd-130q): an unreadable Turbolev default was read as "absent".** A node whose `--v8-options` stanza for `--turbolev` / `--turbolev-future` had no readable default line was treated as having no Turbolev. Class 3 (shim-only shape: no shipped node was found to print such a stanza), so a fail-closed hardening, NOT a wrong-verdict fix: the tool now exits 2 (`cannot read the --turbolev default`) after the -p probe and the two --v8-options reads, before any trace run; only a node that does not list the flag reads Turbolev absent. Gated by self-test group TL (stub CSD_STUB_TL), DETERMINISTIC. Evidence (local, untracked): `.handoff/csd-130p/REVIEW-engine-r1.md`, `audit/2026-11-29-code-size-diff/orchestrator/TRIAGE.md`. Units csd-130o / csd-130q.

**#167 csd-130p M3 + the Fable catch: a skip that admits a new domain measured a JS caller of a Wasm export, and its turbo size does not repeat.** Ruled Q-CSD130P-WASM (a): document only. The csd-130p skip for location-less Wasm records let a JS caller of a Wasm export be measured; its turbo size did not repeat (REPORTED: 352 B / 360 B on N26, 1 VERDICT DIFF in 32 identical-driver runs, reviewer csd-130p r1, host PRELIMINARY; the skip was dropped, no root measures it). The M3 gate pinned `--tiers ignition` and hid it. Rule: a skip that admits a domain is tried at the optimized tiers on real drivers before it lands (FILLER 227); the post-1.0 probe is FILLER 228. Evidence (local, untracked): `.handoff/csd-130p/REVIEW-fable-r1.md`. Units csd-130p / csd-130q.

**#168 csd-130o L1 checked: MISS (Q-CSD130O-L1 (a)).** Probed on N22 / N24 / N26 (REPORTED: TASK 0, one probe, 2026-11-29T22:48Z, host QUIET, 45 raw logs): a function too big to optimize (it stays at ignition bytecode) is skipped silently by V8, so the tool reads the "no compile" NO-VERDICT, not "unknown event". Evidence (local, untracked): `.handoff/csd-130p/REPORT-task0.md`. Unit csd-130o / csd-130p.

**#169 csd-130q qa: the first document-only Limits sentence was a universal that boundary drivers broke.** The sentence "a driver that compiles WebAssembly reads NO-VERDICT" was contradicted on boundary shapes: a never-called WebAssembly.Module and a `--no-liftoff` run read a correct OK (REPORTED: qa csd-130q on v22 / v24 / v26), and a `fetch()` driver reads NO-VERDICT with no Wasm in its text (undici's llhttp is Wasm). Ruled Q-CSD130Q-WASMDOC (a); `-h` now reads "a driver that runs WebAssembly can read NO-VERDICT (a .ts driver, or one that calls fetch(), runs Wasm too)". Rule: a Limits sentence is probed on boundary shapes before it ships, and a fail-closed limit is worded "can read NO-VERDICT" unless every shape was measured. Evidence (local, untracked): `.handoff/csd-130q/REPORT-qa.md`. Units csd-130p / csd-130q.

**#170 class-window research (1.3.1; cw-r2 -> cw-r3e, 2026-11-27 - 2026-12-01): a tokenizer that settles `/` from the previous token alone let valid ESM hide a `class C {` header, and the fix had to be a property (both readings agree), not a route list.** The cw-r2 prototype (83274a68) read each `/` as division or regex from the previous significant token; RECHECK-cw-r2 showed that a `/` V8 reads the other way hides `class C {` and moves element groups onto another class (a wrong `ONE`: live on 4 nodes in round 1, on canned logs on 83274a68). Each refused route (Q-CW-SLASH, Q-CW-SLASH2 `of`, Q-CW-SLASH3 ASI) was followed by a new route in the next prompt review, so a per-route table was a denylist (law 4). Q-CW-SLASHCLOSE (a) "Both readings agree" keeps the table as a fast path and lexes every other `/` both ways to the resync point (bounded to its line), refusing when the structure tokens differ; R3 closes on that property, so a new route must break agreement, not dodge a list. Rulings ladder (RECHECK-cw-r2 section 5, RECHECK-cw-r3 section 9; 2026-11-30 / 2026-12-01): SLASH (a), REASONPIN (a), SLASH2 (a), SLASH3 (a), SLASHCLOSE (a), SLASHBRACKET (a) (a computed key ends at its first `]`: K10), PREREAD (a), RCNEWREF (a), FB1 (b), PREREAD2 (a), PREREAD3 (a), LSPS (a) (U+2028 / U+2029 in code are LineTerminators: a5904f6f read a live wrong `ONE` on v24+ through `<LS>-->`), D1LIST (a), ORACLEFREEZE (a), LSSTR (a). Every later review found the next hole in the closure ARGUMENT, not in a measured cell: the agreement argument must place every parser read (structure events, STATE, same-result bins), or a literal builder cannot close it. Status: R3 CLOSED on 9648ef9e WITHIN THE STATED R3 LIMIT, for the code (RECHECK-cw-r3e section 4; limit text re-reviewed in .handoff/cw-proposal/REVIEW-docfix.md). Known fail-closed limits: a raw U+2028 / U+2029 inside a string literal refuses (Q-CW-LSSTR (a)); D1 / D7 rest on the REGEX_KW / HEAD_KW enumerations, re-audited for every V8 version (major.minor) added to V8AUD (ROADMAP, Q-CW-D1LIST (a)). Evidence (REPORTED, untimed, darwin-arm64, BSD awk): self-test 181 ok; C.2 682 saved cells (real code 18 / 18) with 0 NEWREF / WRONG / MOVED / MISMATCH / UNMAPPED; live LS / PS rows 20 / 20 on 5 nodes; C.3 127 mutants, 0 survivors. Linux gawk / mawk / uutils UNVERIFIED; latency on 9648ef9e UNMEASURED. Files: `research/class-window/` (the drop: RESEARCH.md section 12 is binding); local, untracked: `.handoff/research/post-1.0/class-window/RECHECK-cw-r2.md`, `RECHECK-cw-r3.md`, `RECHECK-cw-r3e.md`, `.handoff/evidence/class-window/r3/`, `.handoff/PROPOSAL-class-window.md`.
Shipped 1.3.1 (T-1 only; prototype 35402176): R3 re-closed on 8428dfb1 / 35402176 after the cw-r3f fix round (#172);
REASONS 0cafa608, 99 rows, 25 classes. T-2 is declined for 1.3.1 (#171). ENGREPLAY (REPORTED; awk only, 0 node
invocations; Darwin arm64, BSD awk; host QUIET; 2026-12-02; local, untracked: `.handoff/cw-131/qa/ENGREPLAY-run1.log`
55fb0d2d): on the APPROVED root 31d6ac87, 1368 rows = 1340 MATCH (OK_ONE 702, REFUSED 606, TRUTH_FOREIGN 8, ONE_1LOC 12,
CONTROL 12) + 28 NOPROTO; DIFFER / UNMAPPED / NOLOG 0; comparator controls 4 / 4; on the control root 4c598750, DIFFER
488 (285 decision + 203 text). Latency (REPORTED, one local run, K=7 ABBA, untracked:
`.handoff/cw-131/qa/LATENCY-run1.log` 1961bfbf; `quiet-lock run --strict` rc 0, host QUIET, load1 1.34 vs baseline 1.34,
busy node at start: pid 9146 10.6% (the quiet-lock runner; 0.0% at the end), 2026-12-02T06:12Z, Darwin arm64, BSD awk
20200816, bash 3.2.57, node v26.8.2; the MAP_AWK log-reading stage alone, old bddbaa9 root vs new c028237 root; logs
12-16 MB): v22.23.5 LiteSignal `--fn ReactiveNode` (not ambiguous on either build; output byte-identical) median 0.2532
s -> 0.2533 s (1.000x); v26.8.2 LiteYggdrasil `--fn SumSequence` (old ambiguous, new one target) 0.2091 s -> 0.4153 s
(1.986x); v26.8.2 LiteFastBit32 `--fn FastBit1024` (same) 0.2062 s -> 0.3345 s (1.622x). Full numbers:
`.handoff/cw-131/evidence/g4r-ql-HANDBACK.md`.

**#175 import-audit: an outside SIGKILL of the watchdog shell itself is not detected (Q-RS-WDKILL (a)).** The
C-ROOTSLEEP fix (#174) covers a failing sleep inside the watchdog; if something outside kills the watchdog subshell
with SIGKILL, no step of it runs, so the drain bound is lost as before. A parent-side alive check was declined: its
zombie / reap semantics differ between bash 3.2 and bash 5 (Q-RS-WDKILL (b)). Ruled (a) "Known limit, LEDGER F"
(2026-12-04, ia-140-s11). Re-open only with a new mechanism (law: nothing re-litigated without one). Tier: design
(no gate, not probed). Evidence (local, untracked): `.handoff/ia-140/rootsleep/DELTA-ROOTSLEEP.md` Q-IDS,
SPEC A18.

**#178 deopt-diff: a crash of the root shell itself can leave one deopt-diff.XXXXXX file (OPEN cause).**
One macOS CI leg (job 144559077213, node 26.8.2, 5c3efa4) ended the A3 SIGTERM row (test/audit-g2.test.mjs:316) with
rc=null sig=SIGSEGV: the spawned /bin/bash 3.2.57 (measured: the provenance step of all 4 macOS legs of run 47401302988
reads GNU bash 3.2.57(1)-release, arm64-apple-darwin25) running deopt-diff.sh died after die printed `deopt-diff:
interrupted (SIGTERM)` + `VERDICT NO-VERDICT` on stderr (deopt-diff.sh:508) and before the EXIT-trap rm of RUN_TMP
(:1816), so no trap removed the run-3 temp file (`deopt-diff.QuSYpe` left in TMPDIR). Not node: the row's node is a
/bin/sh fake. Cause of the SEGV UNCONFIRMED (not recorded; hypothesis only: bash 3.2 runs a trap inside the signal
handler during wait, with SIGCHLD re-entry while _sig forks, kills and waits). Local repro 0/403 cycles (quiet and under
12 busy loops; REPORTED, one session, bash 3.2.57 arm64). Rule: an interpreter crash is a FAIL of the row, never widened
or retried; the header's residual list (:51-52) covers SIGKILL and $(mktemp) only. Tier: DETERMINISTIC row; the
occurrence count (1 occurrence, in the 11 read logs of the 12 failed macOS jobs, window 7448e37 .. 6de1531) is REPORTED.
Ruled Q-S18-LEDGER178 (a) "Adopt #178 with the cause OPEN" (maintainer delegated to main, 2026-12-04, ia-140-s19);
the fix rung is open (FILLER 398). Line numbers at 5c3efa4 (deopt-diff.sh and test/audit-g2.test.mjs unchanged at
922875a). Evidence (local, untracked): `.handoff/evidence/ci-red-2026-12-04.md` "Class B",
`.handoff/ia-140/cired/evidence/B/`, `.handoff/ia-140/cired/RESEARCH-B.md`. The name `deopt-diff.QuSYpe` is the
triage reading of the non-durable job log; the line that printed it is not located (checkA3 throws on the signal
end at test/audit-g2.test.mjs:308, before its TMPDIR check at :314; FILLER 398 item 1).

**#182 import-audit known limits (ia-140; the -h "Not detected (known limits)" list, copied into README and
llms.txt).**
Each is stated in the README and llms.txt (the one Known limits bullet carries the whole -h list); none is probed
here. Not detected: (1) a global added then restored during import; global lexical bindings made by a classic script
(vm.runInThisContext or vm.Script: const / let / class at its top level), which are not globalThis keys and are not seen
when the name is new (one that shadows an existing own global reads `G changed <key> [lexical]`); a handle closed before
end; (2) prototypes outside the watched set (an accessor global or one created during import, constructors inside
namespace objects such as Intl.* or WebAssembly.*, %GeneratorPrototype% / %AsyncGeneratorPrototype% and other hidden
objects not in the 11, the global object's own [[Prototype]] included, module-private classes), and the inner
constructors' prototypes of namespace objects (not descended); (3) statics of any accessor global other than Buffer and
process (only their statics are read, through their getters; e.g. a member of navigator is not seen); an assignment to
performance (on node 26 / 27 also localStorage, sessionStorage), which is not seen because node's setter for these
accessor globals keeps the descriptor; statics of a global created during import, members below the first level of a
statics object, and the extensible flag or [[Prototype]] of a statics object; (4) a direct write by MODULE to
process._events, process._eventsCount or process.allowedNodeEnvironmentFlags (excluded by name); (5) a reorder of
existing process listeners (compared as a multiset by identity); (6) worker threads, a Worker left running; work that
needs a later event-loop turn (timers, I/O callbacks); work a module starts at import whose callback needs a later
event-loop turn (crypto, zlib; on node 26 / 27 also fs callbacks and fs/promises), not seen because node lists no
active resource for it (the same fs.readFile module reads DIRTY (`H FSReqCallback`) on node 24 and CLEAN on 26 / 27);
(7) an unref'd Immediate or any other unref'd non-Timeout resource, and a timer made before import() and unref'd during
it; (8) an unhandled rejection at import; process.exitCode set during import; (9) a module that makes a write larger
than the pipe buffer (8192 bytes on macOS) to stdout at import reads NO-VERDICT; a protector invalidation or GC line V8
drops while a stdout write MODULE made at import keeps the fd-1 pipe full mid-window, when the pipe drains before the
end marker (a pipe still full at the end marker reads NO-VERDICT); (10) exports (CommonJS or ESM) of any builtin other
than node:fs, node:url, node:async_hooks (#177 covers these three).
Related: #175 (an outside SIGKILL of the watchdog shell is not detected, Q-RS-WDKILL (a)); #179 (only majors 24, 26, 27
give a verdict); #174 (a failing watchdog sleep is NO-VERDICT). Threat model (stated beside the list, not inside it):
accidental side effects only; a hostile in-process module can always forge its own audit. Tier: design (no gate; the
doc test checks that README and llms.txt carry the -h list, whitespace-collapsed, whole). Evidence (local, untracked):
`.handoff/ia-140/SPEC.md` (C-HELP, C-DOCS: Known limits text = the approved root's -h),
`.handoff/ia-140/G7/s17/CONTRACT.md`.
Root 2152dacf at b7115c3.

**#183 import-audit --self-test: B7-canary-markers once read the drain reason instead of the marker reason (mechanism
CONFIRMED, trigger a host fact; fixed in 1.4.1, s25).** One macOS CI leg (run 47428097542, job 145413085529, node 26,
922875a; npm test 5784 tests, 1 fail) failed the control row "the unmutated copy's --self-test reads ok for label
B7-canary-markers" (test/ia-mutants-selftest.test.mjs:75): the check's stub canary (IA_STUB_CANARY_NOEND=1,
import-audit.sh:1470) read rc 2, 0 module runs and VERDICT NO-VERDICT, but with the reason `protector liveness canary
failed (fd 1/3 held open by a descendant (drain cat exit 0/137))` instead of `(markers: no @@LITE-MARK end)`. Mechanism
CONFIRMED (s25): the fd-3 drain cat opened its FIFO and then stalled past --timeout 15 s; the run watchdog SIGKILLed it
(exit 137, import-audit.sh:994-998) while tflag was absent when the node wait returned (:1003-1004), which gives that
reason. Reproduced 8 / 8 by S25 probe P2 (a stalled drain cat gives exactly `(drain cat exit 0/137)`); a stub canary
ending at the bound reads `timed out` instead, 0 / 180 runs drain. What stalled the cat on the runner is a host fact,
unobservable. The stub spawns nothing for this check (:1171-1193). The whole --self-test took 25.5 s on that leg vs
16.4-18.1 s on the ubuntu node 24 / 26 / 26.8.2 legs of the same run (node 22 skips it). The verdict failed closed; only
the pinned reason differed. Ruled Q-S22-B7RED (a) "Record, fix after 1.4.0" (maintainer, 2026-12-05, ia-140-s22):
import-audit.sh stays frozen for 1.4.0; the same check failing with that same drain reason again counts as this entry;
any other red is a new finding (stops the burst, C-B7RACE). Fix (1.4.1, 95dad83; Q-S25-B7FIX (a) "Headroom only"): the
27 --self-test stub checks that reach a run (26 call sites; the NF v26 / v27 loop is one site) pass --timeout 60; A6,
the RS-wdog checks and the refusal sites keep their bound; declined: a reworded drain reason, loosened B7 pins. Gate:
test/import-audit-b7stall.test.mjs (5 tests; a PATH cat shim stalls only the B7 drain cat 20 s, every check reads ok; a
twin without the B7 check's --timeout 60 must read the drain reason; revert check: on 5732c51 4 of 5 rows fail). Rule: a
reason pin whose run can reach the watchdog bound on a slow host pins the race, not the reason. The fix adds headroom
only: the same mechanism on the fixed code, in another check, with a stall past the new 60 s bound (first logged as far
under it), is #184 (fixed in 1.4.2: the kill is named; the stall cause stays a host fact). Tier: DETERMINISTIC row;
the occurrence count is REPORTED: 1 failing leg of 8 on 922875a (the other 7 legs green: ubuntu node 24 / 26 / 26.8.2
and macOS node 24 / 26.8.2 passed the row, the two macOS legs read after the run (HISTORY ia-140-s23, FILLER 435); the
node 22 legs skip it); 0 recurrences since (CI 47459872833 on b30be32 and 47464643758 on e9617bc, 8 / 8 green each, no
B7-canary-markers drain line; the s23 gate and the 1.4.0 release gate on macOS, 0 fail). Line numbers at b30be32
(import-audit.sh unchanged since 922875a). Evidence (local, untracked): `.handoff/ia-140/evidence/s22-ci/UNIT0.md`,
`.handoff/ia-140/evidence/s22-ci/job-145413085529.log`, `.handoff/ia-140/evidence/s21-ci/ubuntu-latest-node*.log`,
`.handoff/ia-140/evidence/s23-ci/UNIT0.md`, `.handoff/ia-140/evidence/s23-gate/summary.txt`,
`.handoff/rel-140/evidence/summary.txt`, `.handoff/ia-140/SPEC.md` C-B7RACE / A33, `.handoff/s25/probe/FINDINGS-U1.md`,
`.handoff/s25/evidence/b7stall-revert.log`.

**#184 import-audit --self-test: C1/TRUST read the protector-canary drain reason on the fixed code (tool mechanism
CONFIRMED = #183 at the 60 s bound; stall cause a host fact; fixed in 1.4.2 by naming the kill, Q-LRB-FIX (a)).** One
macOS CI leg (run 47499062492, job 145625167701, macos-latest node 26, 95dad83 = the #183 fix) failed the step
`import-audit --self-test` (that leg's npm test step passed with 0 fail; it ran 2 h 15 m vs about 1 h 10 m on 5732c51):
`FAIL C1/TRUST: fd 1 and fd 3 are pipes (not regular files): got [2:0] want [0:1]`, message `NO-VERDICT -- protector
liveness canary failed (fd 1/3 held open by a descendant (drain cat exit 137/0))`. The check (import-audit.sh:1407-1411,
`IA_STUB_CHECK_PIPES=1 ... --timeout 60 --runs 2`) expects CLEAN. Timing correction (lane B P0, the job log read once):
the check took 60.3 s (B4 ok 12:37:54.366Z -> FAIL 12:38:54.664Z), i.e. its --timeout 60 bound, not "about 4.8 s" as
first logged. Mechanism CONFIRMED (lane B probe P2, 3 / 3; fd-3 variant 1 / 1 = #183's string): the canary's fd-1 drain
cat opened its FIFO and then did not finish; node had exited; the run watchdog fired at the bound, wrote tflag and
SIGKILLed the cat (137); tflag was tested once, when the node wait returned (:1003-1004), before the drain waits, so the
kill read as the drain reason with RUN_TIMED_OUT=0 -- the text a detached descendant holding fd 1/3 also gives. No-hit
candidates (PROBES.md): a watchdog sleep killed by a signal (always writes $wfail -> `watchdog failed (sleep exit N)`),
the node pgroup kill reaching the cats (cats sit in the caller's pgroup), an XNU FIFO lost wakeup (200 / 200 and 30 / 30
forced-order readers returned the data), an outside kill (the kill came at the run's own bound). What stalled the cat
for >= 60 s on the runner (its output-file open, the exec of /bin/cat, a read or write) is a host fact; the stub spawns
nothing for the check. 1.4.1's --timeout 60 headroom does not bound it. Ruled Q-S27-C1TRUST (a) "Release, log as OPEN"
(maintainer, 2026-12-05, S27): 1.4.1 shipped with this entry OPEN. Fix (1.4.2, 19523bd; Q-LRB-FIX (a) "Name the kill",
maintainer 2026-12-06; declined: a drainer phase marker, record only): run_one_audit tests tflag again after the drain
waits (C-NAMEKILL); the drain reason keeps its prefix and gains `, killed at the <T>s bound` (tflag set and a cat exited
137) or `, killed outside the watchdog` (a cat died by a signal, no tflag). Still NO-VERDICT, never CLEAN; the self-test
still reds on such a stall, now naming it. Residual: an unwritable tflag (TMP_DIR gone) makes a watchdog kill read
"outside the watchdog". Gate: test/import-audit-namekill.test.mjs (6 tests: bound, outside kill, run chain, control,
parity + revert, forged tflag + SIGTERM against c315b02's root); revert check: on c315b02 R1, R2, R3, R5 and R6 fail, R4
(control) passes. Pins moved: import-audit-b7stall :37 DRAIN (+ ", killed at the 15s bound"), import-audit-rows.mjs :671
run-1 regex (+ the bound suffix), import-audit-docs :397-405 history row (README lacks namekill too). Rule (law 12): a
drain killed by the run watchdog must say so; a reason picked from one flag read before the drain waits
misattributes a bound kill to the fd holder. Tier: DETERMINISTIC rows; the occurrence count is REPORTED: 1 failing leg
of 8 on the 95dad83 push run; the same import-audit.sh passed the step on every leg of the 95dad83 nightly (47524576911,
4 / 4) and of the 8d53ab2 push run (47544308838, 8 / 8); the push run of the fix (47591156021: 3b3fccb + 19523bd +
409e509, head 409e509) passed on 8 / 8 legs (macos + ubuntu x node 22 / 24 / 26 / 26.8.2), each 5839 tests / 0 fail;
import-audit-namekill R1-R6 passed on all 8 legs, none skipped; no C1/TRUST or B7 self-test row failed on any leg and
no log line outside the namekill rows carries `killed at the 60s bound` (0 recurrences of the #184 stall; main session
read, 2026-12-06). Line numbers at c315b02 (import-audit.sh unchanged since 95dad83). Evidence (local, untracked):
`.handoff/lanes-r1/B/PROBES.md`, `.handoff/lanes-r1/B/evidence/job-145625167701.log`,
`.handoff/lanes-r1/B/evidence/p2p4/`, `.handoff/lanes-r1/B/RULINGS.md`, `.handoff/NEXT.md` MAIN SESSION "CI FINDING"
(2026-12-05 ~19:15Z), `.handoff/s27/evidence/run-47499062492-jobs.txt`, `.handoff/lanes-r2/R/CI-READ-47591156021.md`,
`.handoff/lanes-r2/R/evidence/ci-47591156021-run.log`.

**#210 csd-130o leads L3 / L4: checked-open leads, no wrong verdict found (FILLER 222).** (L3, fable) awk numeric-string
compares (`$5 == np`, `sp == suf`) on numeric-looking script names (`1` vs `1.0` compare equal; SIDE_AWK refuses two
matches, the cross-side compare is a bash string compare). (L4, opus) a computed function name holding ` /path:1:1`
(passes the `hot ` prefix + `/` test, attributed to an odd npath; hostile, likely a refusal) and two module instances
that decode to the same npath (`./a%2Cb.mjs` vs `./a,b.mjs`; `lib.mjs?v=1` vs a `?v=1` query), whose records merge. Both
reviewers' probes found no wrong verdict; the leads are unreproduced. Tier: design (no gate). Evidence (local,
untracked): `audit/2026-11-29-code-size-diff/fable/REVIEW.md` "Leads" (:156),
`audit/2026-11-29-code-size-diff/opus/REVIEW.md` "Leads" (:38), `audit/2026-11-29-code-size-diff/orchestrator/TRIAGE.md`
:48-49. Unit csd-130o.

**#211 killModule runs killers in-process via `import()`: a mutant that hangs pure JS has no capSync cap (FILLER 338;
REVIEW-R2-R1, UNVERIFIED).** Only the file-level test timeout stops it, so the law-1 TIMEOUT verdict is unreachable for
that case. None of the 23 MAP edits adds a loop. Known limit; the alternative the FILLER names is a Q-id at R3. Tier:
design (UNVERIFIED, not probed). Evidence (local, untracked): `.handoff/ia-140/g4/s6/REVIEW-R2-R1.md` :61-62.

**#212 no row observes which awk the C1 child used under the shim PATH (REVIEW-G3SCOPE-R1 M8; mawk-leg coverage gap;
FILLER 344).** M8 (the shim PATH without the mawk prefix) survives every G3 row; the reviewer's fake-mawk probe saw 3
awk calls through `IA_TEST_AWK_DIR` on head and 0 under M8, so C-MAWK holds in head. Known limit (the other option in
the FILLER is a G3 control). Tier: design; the 3 vs 0 probe is REPORTED (one probe). Evidence (local, untracked):
`.handoff/ia-140/g4/s7/REVIEW-G3SCOPE-R1.md` :12-15, :31-33.

**#228 suite-run: an inherited BASH_ENV file stays a documented limit (class 3, known limit; Q-SR150-CLASS3 (a),
Q-SR150-SCOPE (a); family #89 (b), #101 (e), #124).** A file named by BASH_ENV is sourced by every non-interactive bash
the runner starts, before any line of the script runs, so the runner's scrub (src/suite-run.sh:113-115) comes after it:
it undoes a dotglob a BASH_ENV file sets (one of the self-test rows Y01-Y11 plants that), but nothing in the script can
undo what such a file does before the script's first line, as #89 (b) and #124 show for sibling roots. The same family:
#89 (b) `readonly FINAL=1` through BASH_ENV made bytecode-budget exit 1 with no VERDICT; #101 (e) GREP_OPTIONS=-P makes
`--self-test` fail closed; #124 SHELLOPTS=noexec makes a root run nothing and exit 0. Ruled with the class 3 fixes:
"BASH_ENV: one llms.txt limit line" (maintainer, 2026-12-08, "All (a) as recommended"); the llms.txt line is the SR-B4
docs batch's. Tier: design (known limit; the BASH_ENV mechanism is READ, not run in this entry's sources). Evidence
(local, untracked): `.handoff/RULINGS-audit-fix-150-144.md` items 1, 4;
`audit/2026-12-08-suite-run/orchestrator/TRIAGE.md` section 1 (M10).

**#229 suite-run: a tool started under an exported SHELLOPTS inherits the runner's errexit / nounset / pipefail /
monitor (known limit, a LEAD; Q-B3A-ERREXIT-LEAK option 1).** MEASURED in SR-B3a on bash 3.2.57 and 5.3.20: when the
caller exports SHELLOPTS, the runner's own `set -euo pipefail` (and `monitor`) is written into it, so every tool starts
with those four on; the same on 925c893, not an audit row. The eight real tools set -euo pipefail themselves
(lib/prologue.sh:8), so for them only `monitor` is new; the shared test fake died under errexit (#223). The fix `export
-n SHELLOPTS` before the spawn was measured to work on both bashes (the child then sees
braceexpand:hashall:interactive-comments only) and DECLINED for now. Docs rule (binding on SR-B4): the ruled sentence
speaks of noglob, noclobber, dotglob, nullglob and failglob only; no shipped text says a tool inherits no shell option.
Ruled Q-B3A-ERREXIT-LEAK option 1 (maintainer, 2026-12-09, session sr-150-fix-3, AskUserQuestion; declined: "Also plan
an engine fix"). Tier: REPORTED measurement (two bashes, one run each). Evidence (local, untracked):
`.handoff/RULINGS-audit-fix-150-144.md` section E A9; `.handoff/sr-150-fix/b3a/RULED-in-burst.md`.

**#230 suite-run: bash >= 5 ignores an untrapped SIGQUIT and runs another signal's trap inside a handler; bash 3.2 does
neither (platform fact; Q-B3A-OLDLEGS option 1).** Measured in SR-B3a on the old build 925c893: bash 5.3 ignores an
untrapped SIGQUIT, so the old runner did not die there (bash 3.2: exit 131); the old runner left a TMPDIR entry after
QUIT only, not after USR1 / USR2 / ALRM. On bash 5.3.20 a second signal arriving inside a handler ran its own trap (a
nested trap; the `rm` inside the handler is the deterministic hook), and `_sig` ignores all seven signals while it runs
(`trap '' INT TERM HUP QUIT USR1 USR2 ALRM`, src/suite-run.sh:145; row B1n has teeth on bash >= 5 only). The OLD legs of
the signal rows therefore assert only what was measured: QUIT = killed by the signal OR still alive with no
`interrupted` line (a probe picks the branch), never a skip; the TMPDIR leftover is asserted on the NEW leg only. Rule:
a signal row's OLD leg is derived from a probe of the host bash, with a must-fail branch for each outcome. Ruled
Q-B3A-OLDLEGS option 1 "Rows follow the measured facts" (maintainer, 2026-12-09, session sr-150-fix-3, AskUserQuestion).
Tier: DETERMINISTIC rows; the bash facts are REPORTED (bash 3.2.57 and 5.3.20, one run each; Linux not run). Line
numbers at 5ad23bd (src 44acb726). Evidence (local, untracked): `.handoff/RULINGS-audit-fix-150-144.md` section E A8;
`.handoff/sr-150-fix/b3a/RULED-in-burst.md`, `.handoff/sr-150-fix/REVIEW-b3a-r1.md` (MC1, MC3).

**#231 suite-run: the `nullglob` token of `shopt -u dotglob nullglob failglob` is kept with no gate (Q-B3A-OLDLEGS
option 1, item 4 of the ruling).** Measured in SR-B3a: nullglob changes nothing on any build, so no row can bite it (of
the 57 mutants of the SR-B3a r1 review, this token is the one survivor left ungated, by ruling: M5A and the six
--only-loop mutants survived too and were gated in the round (#222, #230), and H_SWAP is an equivalent reordering). It
stays in src/suite-run.sh:115 as defence by the ruling; failglob has a NEW-only row (B5f) whose teeth are shown by a
reverted-hunk build, because failglob breaks the unpushed 02f5d92 build (`no match`, exit 2) but not 925c893. Known
limit: a mutant that drops the token survives, by ruling. Rule: a defence token with no observable effect is recorded as
defence in the ledger, not given a row that cannot fail. Ruled Q-B3A-OLDLEGS option 1 (maintainer, 2026-12-09, session
sr-150-fix-3). Tier: design (no gate). Line numbers at 5ad23bd (src 44acb726). Evidence (local, untracked):
`.handoff/RULINGS-audit-fix-150-144.md` section E A8; `.handoff/sr-150-fix/REVIEW-b3a-r1.md`.

**#238 Turbolev default-on readiness (L7 watch item, r-l7): `--v8-options` prints the CURRENT flag value; with the
listing hidden csd would label Turbolev code [turbo] (open / known limit; RULED 2026-12-10; no tool change yet).** L7 /
r-l7 (2026-12-10): `--v8-options` prints the current flag value, so `default: --turbolev` appears whenever Turbolev is
effective (command-line flag or wrapper; NODE_OPTIONS untested), on v24 / v26 / v27a; v22 rejects the flag (rc 9) (F-1).
Turbolev code carries the TurboFan compile target, CodeKind (12 on v24, 13 on v26 / v27a) and log-code `*'` marker
(F-2). With the listing hidden (#109(a) simulated) ibd stays NO-VERDICT (turbo: "no inlining decisions at all"; maglev:
@TF guard on v26, F-V1 probe on v27a) and csd computes on Turbolev code labelled [turbo] (mocks try-catch-handler DIFF
-> SAME on v26 and v27a; 21 of 22 cases same): by the INTAKE class a WRONG verdict for the [turbo] tier (the BLIND mode
was added after the INTAKE) (F-7). Reach today: none found, since every Turbolev-capable V8 on disk reports Turbolev
when it is set by flag or wrapper (NODE_OPTIONS untested). Other findings: under Turbolev ibd 17/17 and csd 22/22 read
NO-VERDICT by design (v24 / v26 / v27a); deopt-diff, ic-diff, shape-diff, bytecode-budget, allocation-diff and
import-audit read RIGHT on the 256-case corpus; alloc-per-op AP-L1 goes PASS -> FAIL on v24 / v26 (32.0016 B/op v26,
32.0096 v24); on v27a only, deopt-diff detached-buffer DIFF -> SAME because Turbolev turns the detach's eager bailout
into a `[marking dependent code ... for deoptimization]` invalidation (a documented "Not detected",
deopt-diff.sh:202-203; reclassified post hoc as LIMIT), holey-nan DIFF -> SAME is engine truth by a direct trace (F-5),
and alloc-per-op ab-closure-vs-zero reads NO-VERDICT 3/3 (lane B VOID every window; mechanism unprobed, fail-closed,
F-6). First signal (F-8): nightly.yml:42 `node: ['latest', '22']` (latest = first nodejs.org index entry, prerelease
included, Q-B78-LATEST); ci.yml pins 22 / 24 / 26 / 26.8.2 and would not see a flip until a pin moves. Rule: the ibd /
csd default-on check is an EFFECTIVE-Turbolev check, not only a default-flip check, and a V8 that runs Turbolev without
listing it stays UNVERIFIED (#109(a)); the one blind path (csd) is to be documented (Q-L7-CSDBLIND (a)), not
guarded. Ruled (maintainer,
in chat, 2026-12-10, one sitting, r-l7): Q-L7-STANCE (a) keep the ibd / csd refusal, a Turbolev-mode research pass opens
only when a node on the nightly latest leg reports `default: --turbolev` without the flag; note (2026-12-10, cr-other
claims review r1 B3; maintainer in chat): (a) stands on the narrower basis, no node on disk (v22.23.5 / v24.22.3 /
v26.8.2 / v26.13.1 / v27.0.0-alpha.0.1.0) defaults Turbolev on; v23, v25 and newer 24.x / 26.x were not measured, and
the nightly-latest tripwire still guards the outcome. Q-L7-CSDBLIND (a) document only (csd header + README "Not
detected" line + this entry), no guard; notes (2026-12-10, cr-other claims review r1 B2 and r2 B3; maintainer in chat):
(a) re-confirmed with F-7 worded as a WRONG verdict for the [turbo] tier by the INTAKE class, and (a) stands on the
narrower basis, F-1 covers a Turbolev-capable V8 with Turbolev set by flag or wrapper, NODE_OPTIONS untested.
Q-L7-TRIPWIRE (a) one nightly-only row on the latest leg that reads `--v8-options` and fails naming L7. Q-L7-CORPUS (a)
no corpus change now, expect_by_major moves with the flip unit. Q-L7-L9LINK (a) F-5's detach fact goes into
PROPOSAL-deopt-dependent.md as an input. Q-L7-APVOID (a) F-6 recorded as a lead in the L7 watch item, no probe now. Open
work units (none done; both wait for the maintainer's word): U-1 the Q-L7-TRIPWIRE nightly row (test + nightly.yml
wiring) with a must-fail control (a fake `--v8-options` listing `default: --turbolev`); U-2 the Q-L7-CSDBLIND "Not
detected" text in the code-size-diff.sh header and README limits. Until U-2 lands, csd's blind path is undocumented in
its -h. Tier: every number is REPORTED (untimed, host PRELIMINARY; nothing downloaded); the tripwire row, once built, is
DETERMINISTIC (must-fail control). Evidence (local, untracked): `.handoff/PROPOSAL-l7-turbolev.md` (sections 2, 4, 6),
`.handoff/research/post-1.0/l7/` (RESULTS.md, PROGRESS.md, INTAKE.md, probes/, evidence/).

**#240 code-size-diff: a duplicated or inserted log row that the tool does not judge reads SAME (known limit,
Q-L13-DUPROW (a) "Known limit (Recommended)"; widened by Q-L13T-G2-DUPX (a)).** The L13 rung 2 / 3 research (see
#239) recorded this limit instead of making it a refusal. The CODESIZE_AWK of src/code-size-diff.sh reads only the
target function's JS code-creation records. A row the tool does not judge may therefore be duplicated, or inserted,
without changing the verdict (VERDICT SAME on an A/A pair). Accepted as-is, and not judged: a duplicate of a row the
tool does not judge, and a non-JS (Builtin / BytecodeHandler / RegExp / Stub / Handler / Wasm) code-creation row,
replaced or inserted, that passes the format checks (NF 7, $3 / $6 digits, $5 hex; src :221-226). This is NOT "an
exact duplicate row is idempotent": exact duplicates of a judged row are not ignored. Exact duplicates of the medFn
rows of the tiers selected in each run give NO-VERDICT (census cell 7: "run 3 differs from run 1 ... run 1 x1 | run 3
x2"), and the census's dupx cells on a target row read NO-VERDICT; a duplicate v8-version row is refused (built
:842). The wording "an exact duplicate row is idempotent; a conflicting one is refused", which the PROPOSAL carries
in the option text, is superseded by the reviewer's correction (REVIEW-G2-r1 / r2, cell 7). Census (l13-tests G2, 62
corruption cells, at 278f34f, root 8539ac0f): allowlist A1 was hit by cells 6, 8, 10; the widened A2 by cell 16 (an
inserted `BytecodeHandler` row with a changed `$3`, VERDICT SAME). An inserted non-exact R2 (JS) row is NOT
allowlisted: a SAME there fails the gate. A2 widening note: A2 was widened from "an R3 row replaced" to "an R3 row
replaced OR inserted that passes src :221-226" by Q-L13T-G2-DUPX (a) "Widen A2 to inserts (Recommended)" (maintainer,
2026-12-10), after census cell 16 (dupx on an R3 row, TF-BB) read SAME. A5 and A6 were dropped as never hit
(Q-L13T-G2-HIT (a) "Census + C2 count (Recommended)", maintainer, 2026-12-10); A6 cannot occur on these logs, which
hold only v8-version and code-creation rows. Rule: a row the tool does not judge may be duplicated or reformatted
without changing the verdict; anything that changes a judged record must change it; the gate fails on any
SAME-on-corrupt outside the allowlist, with no growth without a ruling. Ruled Q-L13-DUPROW (a) (maintainer,
AskUserQuestion, 2026-12-09); the declined option (b) was to make an exact duplicate of a target row a refusal in
both tools. Tier: DETERMINISTIC (the gate `test/code-size-diff-replay.test.mjs`, 00bc0f8: the BENIGN allowlist A1-A4
with its teeth, matcher teeth and an always-SAME stand-in must-fail control); the census cell numbers are from one
run. Line numbers at 278f34f (root 8539ac0f). Evidence (local, untracked): `.handoff/PROPOSAL-l13-fuzzing.md`
(sections 5, 7), `.handoff/l13-tests/evidence/HANDBACK-G2-B2.md`, `.handoff/l13-tests/evidence/REVIEW-G2-r1.md`,
`.handoff/l13-tests/evidence/REVIEW-G2-r2.md`, `.handoff/l13-tests/evidence/g2-census.tsv`,
`.handoff/l13-tests/evidence/g2-census-a4.tsv`, `.handoff/l13-tests/evidence/g2-cell16.txt`,
`.handoff/l13-tests/evidence/g2-revert.tsv`, `.handoff/l13-tests/plans/ADDENDA.md` (A4, A5).

**#241 class-window: a raw U+2028 / U+2029 inside a string literal refuses valid code (known limit and usefulness
lead, Q-L13-LSPS (a) "Known limit + lead (Recommended)").** Found by L13 rung 1 (see #239). A raw LS / PS inside a
string literal is valid since ES2019, and the shipped class-window engine always refuses it (the fragments ls-str,
ps-str and f-ls, refused as `unterminated string literal`; 0 OK on every legit cell they appear in). The refusal
fails closed: it is no wrong verdict, and rung 1 found 0 WRONG. Relation to #170: #170 already records, as a
fail-closed limit, that a raw U+2028 / U+2029 inside a string literal refuses (Q-CW-LSSTR (a)) and the earlier
Q-CW-LSPS (a) (LS / PS in code are LineTerminators). The L13 sources name the same input class but do not cite that
id; the L13 ruling adds only the lead, and this entry does not restate or revise #170. Usefulness context (REPORTED,
v26.8.2, truth-ONE cells only): OK_ONE 28 / 146 = 19%, about 1 legit case in 5 reads ONE. The fragments with 0 OK on
every legit cell they appear in include: keyword-before-regex, statement-head `)`, `++` (`x++ / 2`), `o.return / 2`,
`1.5e1 /
.5`, a `static` field holding a regex with `class C {` text, and the raw LS / PS in a string literal. Ruled
Q-L13-LSPS (a) (maintainer, AskUserQuestion, 2026-12-09): "record the LS / PS-in-string refusal as a known limit and
a class-window usefulness lead for a later minor"; the declined option was (b) "no record". No fix, no gate and no
version is scheduled by this ruling. Rule: a refusal of valid code is a fail-closed usefulness limit, recorded and
leading to a later minor, not a wrong verdict. Tier: REPORTED (one node, PRELIMINARY shared host, N = 400 generated
cases with fixed seeds; not a timing claim); the refusal itself is the shipped behaviour recorded in #170. Evidence
(local, untracked): `.handoff/PROPOSAL-l13-fuzzing.md` (sections 1, 7), `.handoff/research/post-1.0/l13/PROGRESS.md`
(rung 1 usefulness), `.handoff/NEXT.md` (l13-research block, FILLERS L1 / L2).

**#254 deopt-diff: a full GC can hide an invalidation on every Node, and a pair where both sides collect then reads SAME
(LIMIT, documented; plus two test TRAPS).** 2026-12-23, one darwin-arm64 host, busy, codes and text only. (a) LIMIT: a
hot-loop driver, `gc()` once on both sides, then a prototype change on the before side only: `SAME (0 | 0)`, exit 0, on
v22.23.5, v24.22.3, v26.8.2, v26.13.1 and v27.0.0-alpha.0.1.0; without the `gc()` all five read DIFF (1 | 0); with the
same change on BOTH sides and the `gc()` on the after side only, DIFF (1 | 0), a false DIFF. With two `gc()` the line
survives on v26 / v27 and is lost on v22 / v24. The null control cannot see it: every run of a side loses the same line.
A driver that keeps the function and its object reachable after the GC keeps the TurboFan line on the four nodes tried
(l9-docs, gc-variants.txt, case d). -h named Node 22 and only the DIFF; it now names 22 / 24 / 26 / 27 and both wrong
readings (comment text only, no code line moved). (b) TRAP: `syntax error here;` is a VALID awk statement (three empty
variables), so it is no planted "broken build" control for an awk program; `if then` is. (c) TRAP: gawk prints an awk
syntax error on two lines, the source line first and `^ syntax error` on the next; a matcher that keeps only the first
matching line is red on Linux and green on macOS. Join all matching lines. (d) The live pair l9-p5-proto / l9-p5-nomut
is admitted to `npm test` (S-8): 20 of 20 exit 1 and 20 of 20 exit 0 on v26.8.2, one distinct stdout each, 40 of 40
codes on the other four nodes. Evidence: `.handoff/w1223/l9-g3/evidence/{s8,gctext,b1,b2,g3b}/`,
`.handoff/w1223/l9-docs/evidence/gc-variants.txt`, reviews in `.handoff/w1223/l9-g3/review/`.
