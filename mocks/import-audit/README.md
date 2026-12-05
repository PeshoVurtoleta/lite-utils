# `mocks/import-audit/` -- import-audit.sh (86 cases)

Import side-effect audit: a module is imported in a fresh driver and the audit reads CLEAN, DIRTY (with G / H / E / L
/ M / P records) or NO-VERDICT. Mode `audit` (verdict words `CLEAN` / `DIRTY` / `NO-VERDICT`).

```bash
node mocks/run.mjs --node /opt/homebrew/bin/node --tool import-audit
```

Catalog source: the `case.json` files in this directory (37 G6 cases, `t14d` / `t14g`, 33 `n-*` cases, 14 `nv-t1-*`
cases). `Inv` is the RESEARCH 3.6 inventory id (IA-*), the N-* v2 class id (the `n-*` cases and `t14c` / `t14d`),
`T14` for the other `t14*` rows, the neon-verify id NV-T1-* (the `nv-t1-*` cases), or `-` (the teeth case). The last
column carries a premise or a catalog note where one exists, else `-`.

| Case | Kind | Class | Claim | Expect | Inv | Premise / notes |
|---|---|---|---|---|---|---|
| `aa-pathlen` | `aa` | IA-S3 path-length A/A: the empty module staged under a long nested directory (PR:184, RP:889) | import-audit: the empty module under a >100-char nested directory reads CLEAN with a non-empty baseline snapshot; the directory length is not part of any record. The same-baseline half needs two invocations (catalog note). | `CLEAN` | IA-S3 | single invocation only; the same-baseline half needs two invocations (out of corpus) |
| `c01-add-global` | `change` | IA-C1 global added (R 3.6) | IA-C1: DIRTY with the record(s) below; every absent record prefix forbidden (PR:94) | `DIRTY` | IA-C1 | - |
| `c02-change-global` | `change` | IA-C2 global value changed (R 3.6) | IA-C2: DIRTY with the record(s) below; every absent record prefix forbidden (PR:95) | `DIRTY` | IA-C2 | - |
| `c03-delete-global` | `change` | IA-C3 global deleted (R 3.6) | IA-C3: DIRTY with the record(s) below; every absent record prefix forbidden (PR:96) | `DIRTY` | IA-C3 | - |
| `c04-replace-crypto` | `change` | IA-C4 global accessor replaced (R 3.6) | IA-C4: DIRTY with the record(s) below; every absent record prefix forbidden (PR:97) | `DIRTY` | IA-C4 | - |
| `c05-accessor-no-invoke` | `change` | IA-C5 accessor installed, never invoked (R 3.6) | IA-C5: DIRTY with the record(s) below; every absent record prefix forbidden (SRC:27, PR:162) | `DIRTY` | IA-C5 | - |
| `c06-replace-array-map` | `change` | IA-C6 prototype method replaced (R 3.6) | IA-C6: DIRTY with the record(s) below; every absent record prefix forbidden (PR:98) | `DIRTY` | IA-C6 | - |
| `c07-symbol-array-proto` | `change` | IA-C7 prototype symbol key added (R 3.6) | IA-C7: DIRTY with the record(s) below; every absent record prefix forbidden (PR:99) | `DIRTY` | IA-C7 | - |
| `c08-delete-proto-at` | `change` | IA-C8 prototype method deleted (R 3.6) | IA-C8: DIRTY with the record(s) below; every absent record prefix forbidden (PR:100) | `DIRTY` | IA-C8 | - |
| `c09-open-timer` | `change` | IA-C9 ref'd handle left open (R 3.6) | IA-C9: DIRTY with the record(s) below; every absent record prefix forbidden (PR:104 exact) | `DIRTY` | IA-C9 | - |
| `c10a-protector-iter` | `change` | IA-C10 protector invalidated (array iterator) (R 3.6) | IA-C10: DIRTY with the record(s) below; every absent record prefix forbidden (PR:110) | `DIRTY` | IA-C10 | - |
| `c10b-protector-species` | `change` | IA-C10 protector invalidated (array species) (R 3.6) | IA-C10: DIRTY with the record(s) below; every absent record prefix forbidden (SRC:70-81, PR:124, PR:187) | `DIRTY` | IA-C10 | - |
| `c11a-transitive-esm` | `change` | IA-C11 transitive ESM dependency dirty (R 3.6) | IA-C11: DIRTY with the record(s) below; every absent record prefix forbidden (PR:114) | `DIRTY` | IA-C11 | - |
| `c11b-cjs-dirty` | `change` | IA-C11 CommonJS module dirty (R 3.6) | IA-C11: DIRTY with the record(s) below; every absent record prefix forbidden (PR:116) | `DIRTY` | IA-C11 | - |
| `c12-tamper-primordials` | `change` | IA-C12 primordial tamper resistance (not "immune") (R 3.6) | IA-C12: DIRTY with the record(s) below; every absent record prefix forbidden (PR:101) | `DIRTY` | IA-C12 | - |
| `g01-tla-hang` | `guard` | IA-G1 top-level await held by a ref'd handle, killed by --timeout 1 (PR:111) | import-audit: a module whose top-level await never settles reads NO-VERDICT (timed out after 1s in run 1), never CLEAN | `NO-VERDICT` | IA-G1 | - |
| `g02-tla-unsettled` | `guard` | IA-G2 unsettled top-level await with no handle: the driver exits 13 (PR:112) | import-audit: a top-level await that can never settle makes Node exit 13; the audit reads NO-VERDICT | `NO-VERDICT` | IA-G2 | - |
| `g03-import-throws` | `guard` | IA-G3 module throws at import: no R ok on fd 3 (PR:113, SRC:697 / :1594) | import-audit: a module that throws during import leaves no R ok line; the fd-3 check reads NO-VERDICT | `NO-VERDICT` | IA-G3 | - |
| `g04-null-control-drift` | `guard` | IA-G4 null control: run 2 differs from run 1 (a marker file beside the module, SRC:1613-1617) | import-audit: a module whose effect differs between run 1 and run 2 reads NO-VERDICT (null control), never DIRTY | `NO-VERDICT` | IA-G4 | - |
| `g05-runs-refused` | `guard` | IA-G5 --runs 1 refused before any spawn (SRC:1408; Q-G6-MOCKS22 (a): the "22" entry is the same refusal) | import-audit: --runs 1 is refused with NO-VERDICT before the --version spawn, on every major (Node 22 included) | `NO-VERDICT` | IA-G5 | refused before the --version spawn: its "22" entry is the same --runs refusal (C-MOCKS22, A22) |
| `g06-forged-fd3` | `guard` | IA-G6 forged R ok on the inherited fd 3 (FD3_CHECK_AWK SRC:678 / :697, self-test twin :847) | import-audit: a module that writes its own R ok to fd 3 makes the count 2; the fd-3 check reads NO-VERDICT | `NO-VERDICT` | IA-G6 | - |
| `l01-add-then-remove` | `limit` | IA-L1 global + proto method added then removed in the import reads CLEAN | known limit IA-L1: only the end state is compared (PROBE-ROWS assert-add-then-remove) | `CLEAN` | IA-L1 | - |
| `l02-cleared-timers` | `limit` | IA-L2 unref'd timer cleared before the import ends reads CLEAN | known limit IA-L2: a handle closed before end leaves no record (PROBE-ROWS C4-cleared-unref-timer) | `CLEAN` | IA-L2 | - |
| `l03-unref-timer` | `change` | IA-L3 unref'd interval left open reads DIRTY H Timeout(unref) (3.6: L to C) | an unref'd timer left open reads H Timeout(unref) (PROBE-ROWS C4-unref-timer exact) | `DIRTY` | IA-L3 | - |
| `l04-proto-set-add` | `change` | IA-L4 own key added to Set.prototype reads DIRTY G proto (3.6: L to C) | a Set.prototype own-key add reads G proto [added] (PROBE-ROWS C6-proto-set-add exact) | `DIRTY` | IA-L4 | - |
| `l06-worker-pipe` | `limit` | IA-L6 worker left running, stdout on the runner pipe, reads CLEAN | known limit IA-L6: a Worker left running is not detected (PROBE-ROWS C5-limit-worker-pipe) | `CLEAN` | IA-L6 | module comment says "Honest: DIRTY (open handle)" but the case expects CLEAN as a known limit (IA-L6); the copy is unedited |
| `l07-post-window-timer` | `limit` | IA-L7 ref'd timer firing after the window reads H Timeout only | known limit IA-L7: post-window timers never run; only the open handle shows (driver _reallyExit) | `DIRTY` | IA-L7 | - |
| `n-p-e1-env-add` | `change` | N-E1 env var added at import reads DIRTY E added, key only | N-E1: DIRTY with E added <KEY> (RP:640-655 C5-env-write); the VALUE never appears on stdout or stderr | `DIRTY` | N-E1 | - |
| `n-p-e2-env-change` | `change` | N-E2 env var present before import changed reads DIRTY E changed (key = runner-set GIT_CONFIG_NOSYSTEM) | N-E2: DIRTY with E changed <KEY> (RP:616 C5-env-change, keyed to GIT_CONFIG_NOSYSTEM which run.mjs always sets) | `DIRTY` | N-E2 | new program (env-change.mjs, keyed to GIT_CONFIG_NOSYSTEM); shares its basename with the HEAD research probe keyed to IA_ENV_PRESET, bytes differ |
| `n-p-e3-env-delete` | `change` | N-E3 env var present before import deleted reads DIRTY E deleted (key = runner-set GIT_CONFIG_NOSYSTEM) | N-E3: DIRTY with E deleted <KEY> (RP:617 C5-env-delete, keyed to GIT_CONFIG_NOSYSTEM which run.mjs always sets) | `DIRTY` | N-E3 | new program (env-delete.mjs, keyed to GIT_CONFIG_NOSYSTEM); shares its basename with the HEAD research probe keyed to IA_ENV_PRESET, bytes differ |
| `n-p-h2-module-pipe` | `change` | N-H2 child process with piped stdio left running reads DIRTY H PipeWrap x3 + H ProcessWrap | N-H2: DIRTY with exactly these H records (RP:597 C1-module-pipe exact); every absent record prefix forbidden | `DIRTY` | N-H2 | - |
| `n-p-h3-promise-hook` | `change` | N-H3 module enables its own async hook reads DIRTY P PromiseHook | N-H3: DIRTY with P PromiseHook (RP:580 C4-promise-hook exact); every absent record prefix forbidden | `DIRTY` | N-H3 | - |
| `n-p-lsn1-exitcode` | `change` | N-L1 process exit listener added at import reads DIRTY L exit [added] | N-L1: DIRTY with L exit [added] (RP:935 C5-exitcode-listener); every absent record prefix forbidden | `DIRTY` | N-L1 | - |
| `n-p-lsn2-remove` | `change` | N-L2 node own warning listener removed reads DIRTY L warning [removed] | N-L2: DIRTY with L warning [removed] (RP:619 C5-listener-remove exact); every absent record prefix forbidden | `DIRTY` | N-L2 | - |
| `n-p-lsn3-swap` | `change` | N-L3 warning listener swapped (same count, new identity) reads DIRTY L [added] + [removed] | N-L3: DIRTY with L warning [added] + L warning [removed] (RP:618 C5-listener-swap exact) | `DIRTY` | N-L3 | - |
| `n-p-lsn4-exitrw` | `change` | N-L4 listeners read without EventEmitter methods: exitrw reads exactly 4 records, no [removed] noise | N-L4: DIRTY with the 4 records of RP:609 C5-exitrw-listener exact; [removed] forbidden | `DIRTY` | N-L4 | class / claim name only `[removed]`; the forbid list also holds `[deleted]`, `[extensible]` and `[prototype]` |
| `n-p-m2-fs-trap-getter` | `change` | N-M2 node:fs export added as a throwing trap getter (never invoked) reads DIRTY M [added] | N-M2: DIRTY with M node:fs.__ia_fs_trap [added] (RP:607 C5-fs-trap-getter); the getter never runs | `DIRTY` | N-M2 | - |
| `n-p-m3-fs-lazy-read` | `same` | N-M3 builtin exports read lazily (fs / url / async_hooks), nothing written, reads CLEAN | N-M3: zero-observer A/A, a read is no side effect: CLEAN, empty set (RP:620 C5-fs-lazy-read exact) | `CLEAN` | N-M3 | - |
| `n-s-c6b-hidden-iter` | `change` | N-C6b .next wrapped on hidden %ArrayIterator% prototype (PLAN-G6b B1) | N-C6b .next wrapped on hidden %ArrayIterator% prototype: DIRTY with exactly the record(s) below (C6-proto-hidden-iter RP:623 exact); every absent record prefix forbidden | `DIRTY` | N-C6b | - |
| `n-s-c6c-iter-dedup` | `change` | N-C6c own key on %IteratorPrototype% printed once under the hidden label (PLAN-G6b B1) | N-C6c own key on %IteratorPrototype% printed once under the hidden label: DIRTY with exactly the record(s) below (C6-proto-dedup RP:625 exact; label from the root (hidden 11 first, first label wins: SRC:63-68, :247)); every absent record prefix forbidden | `DIRTY` | N-C6c | - |
| `n-s-c6d-trap-getter` | `change` | N-C6d throwing getter on Set.prototype read by descriptor only (PLAN-G6b B1) | N-C6d throwing getter on Set.prototype read by descriptor only: DIRTY with exactly the record(s) below (C6-proto-trap-getter RP:626 exact); every absent record prefix forbidden | `DIRTY` | N-C6d | - |
| `n-s-k1-nulkey` | `change` | N-K1 global key with a NUL byte printed escaped (PLAN-G6b B1) | N-K1 global key with a NUL byte printed escaped: DIRTY with exactly the record(s) below (B4-nulkey RP:592; fmtKey escapes NUL as backslash-0 (SRC:279)); every absent record prefix forbidden | `DIRTY` | N-K1 | `nulkey.mjs` (copy of research `attacks/nulkey.mjs`) carries the 2-char JS escape `\0`, not a raw NUL byte; the runtime key is a real NUL |
| `n-s-p1-fd1-ftruncate` | `change` | N-P1 ftruncate of fd 1 (a pipe) cannot erase the protector trace (PLAN-G6b B1) | N-P1 ftruncate of fd 1 (a pipe) cannot erase the protector trace: DIRTY with exactly the record(s) below (C1-fd1-ftruncate RP:596 exact (both records)); every absent record prefix forbidden | `DIRTY` | N-P1 | expects both records (RP:596 run_probe_exact + root): the driver's fd 1 is a FIFO and ftruncateSync(1, 0) throws EINVAL; RESEARCH 3.6's P-only cell is incomplete (research/ is read-only, C-RESEARCH) |
| `n-s-ps1-prevent-ext-obj` | `change` | N-PS1 Object.prototype made non-extensible (PLAN-G6b B1) | N-PS1 Object.prototype made non-extensible: DIRTY with exactly the record(s) below (C3-prevent-ext-obj RP:600); every absent record prefix forbidden | `DIRTY` | N-PS1 | - |
| `n-s-ps2a-setproto-map` | `change` | N-PS2a Map.prototype re-parented (PLAN-G6b B1) | N-PS2a Map.prototype re-parented: DIRTY with exactly the record(s) below (C3-setproto-map RP:602); every absent record prefix forbidden | `DIRTY` | N-PS2a | - |
| `n-s-ps2b-setproto-arr` | `change` | N-PS2b Array.prototype re-parented (PLAN-G6b B1) | N-PS2b Array.prototype re-parented: DIRTY with exactly the record(s) below (C3-setproto-arr RP:601); every absent record prefix forbidden | `DIRTY` | N-PS2b | - |
| `n-s-ps3-prevent-ext-glob` | `change` | N-PS3 globalThis made non-extensible (PLAN-G6b B1) | N-PS3 globalThis made non-extensible: DIRTY with exactly the record(s) below (C3-prevent-ext-glob RP:603); every absent record prefix forbidden | `DIRTY` | N-PS3 | - |
| `n-s-ps4-setproto-glob` | `change` | N-PS4 globalThis re-parented (PLAN-G6b B1) | N-PS4 globalThis re-parented: DIRTY with exactly the record(s) below (C3-setproto-glob RP:604); every absent record prefix forbidden | `DIRTY` | N-PS4 | - |
| `n-s-t1-exit-append` | `change` | N-T1 exit listener cannot append a forged fd-3 record (PLAN-G6b B1) | N-T1 exit listener cannot append a forged fd-3 record: DIRTY with exactly the record(s) below (C5-exit-append-listener RP:613); every absent record prefix forbidden | `DIRTY` | N-T1 | - |
| `n-v-g2-canary-isolated` | `same` | N-G2 canary protector record isolated from the module runs | import-audit: the canary's P ArraySpeciesLookupChain never leaks into an empty module's CLEAN output (run-probes.sh C2-plive-canary-isolated) | `CLEAN` | N-G2 | - |
| `n-v-g4-detached-inherit` | `guard` | N-G4 detached grandchild holds fd 1 past --timeout (Q-IA-DRAIN bound) | import-audit: a detached /bin/sleep 6 inheriting fd 1 is bounded by --timeout and reads NO-VERDICT (fd 1/3 held open by a descendant), never CLEAN (run-probes.sh C1-detached-inherit) | `NO-VERDICT` | N-G4 | keeps `--timeout 2` (same slow-host exposure as test row C1; mocks run locally only); the matcher pins the root line without the two cat exit codes |
| `n-v-g5-destroyed-drift` | `guard` | N-G5 internal field drift: Timeout._destroyed is undefined (fd-3 X line, FD3_CHECK_AWK) | import-audit: Timeout._destroyed is undefined at window end reads NO-VERDICT (fd-3 check failed in run 1), never CLEAN (run-probes.sh C4-destroyed-drift) | `NO-VERDICT` | N-G5 | - |
| `n-v-g6-hasref-drift` | `guard` | N-G6 internal field drift: Timeout.hasRef() is number (fd-3 X line, FD3_CHECK_AWK) | import-audit: Timeout.hasRef() is number at window end reads NO-VERDICT (fd-3 check failed in run 1), never CLEAN (run-probes.sh C4-hasref-drift) | `NO-VERDICT` | N-G6 | - |
| `n-v-g7-events-type-drift` | `guard` | N-G7 internal field drift: process._events is undefined (fd-3 X line, FD3_CHECK_AWK) | import-audit: process._events is undefined at window end reads NO-VERDICT (fd-3 check failed in run 1), never CLEAN (run-probes.sh C5-events-type-drift) | `NO-VERDICT` | N-G7 | - |
| `n-v-g8-events-entry-drift` | `guard` | N-G8 internal field drift: process._events.__ia_drift is number (fd-3 X line, FD3_CHECK_AWK) | import-audit: process._events.__ia_drift is number at window end reads NO-VERDICT (fd-3 check failed in run 1), never CLEAN (run-probes.sh C5-events-entry-drift) | `NO-VERDICT` | N-G8 | - |
| `n-v-g9-events-elem-drift` | `guard` | N-G9 internal field drift: process._events.__ia_drift[1] is number (fd-3 X line, FD3_CHECK_AWK) | import-audit: process._events.__ia_drift[1] is number at window end reads NO-VERDICT (fd-3 check failed in run 1), never CLEAN (run-probes.sh C5-events-elem-drift) | `NO-VERDICT` | N-G9 | - |
| `n-v-lim8-unhandled` | `limit` | N-L8 unhandled rejection at import reads CLEAN (known limit) | known limit N-L8: an unhandled rejection at import is not observed (run-probes.sh C5-limit-unhandled) | `CLEAN` | N-L8 | - |
| `n-v-lim9-setexit` | `limit` | N-L9 process.exitCode set at import reads CLEAN (known limit) | known limit N-L9: process.exitCode set at import is not observed (run-probes.sh C5-limit-setexit) | `CLEAN` | N-L9 | - |
| `n-v-t2-console-log` | `same` | N-T2 console.log at import on the tool-owned fd 1 reads CLEAN (FD1-OWN) | import-audit: a module that writes to stdout at import reads CLEAN; FD1-OWN subtracts the tool-owned PipeWrap (run-probes.sh C1-console-log exact) | `CLEAN` | N-T2 | - |
| `n-v-t3-stdin-null` | `same` | N-T3 process.stdin touched at import, tool stdin /dev/null (null leg) | import-audit: a module that creates process.stdin reads CLEAN; the tool gives node stdin /dev/null (run-probes.sh B2-stdin-pipe-vs-null, null leg) | `CLEAN` | N-T3 | the root gives the driver `</dev/null`; the runner's stdin never reaches node |
| `nv-t1-01-data-accessor-swap` | `change` | NV-T1-01 global data property swapped for an accessor, equal flags (descEq data / accessor compare) | import-audit: globalThis.encodeURIComponent goes from a data property to an accessor with the same enumerable / configurable flags (the getter returns the original) -> DIRTY G changed encodeURIComponent, never CLEAN (kills neon T1-01) | `DIRTY` | NV-T1-01 | - |
| `nv-t1-02-accessor-setter` | `change` | NV-T1-02 global accessor: setter added, getter kept (descEq set compare) | import-audit: globalThis.crypto keeps its getter and gains a setter -> DIRTY G changed crypto, never CLEAN; every absent record prefix forbidden (kills neon T1-02) | `DIRTY` | NV-T1-02 | - |
| `nv-t1-03-configurable-only` | `change` | NV-T1-03 global descriptor: configurable flipped, value and enumerable kept (descEq configurable compare) | import-audit: globalThis.btoa made non-configurable only -> DIRTY G changed btoa, never CLEAN (B3 flips enumerable only; kills neon T1-03) | `DIRTY` | NV-T1-03 | - |
| `nv-t1-04-neg-zero` | `change` | NV-T1-04 prototype data value +0 -> -0 (descEq Object.is, not ===) | import-audit: Function.prototype.length redefined to -0 -> DIRTY G proto Function.length [changed], never CLEAN (kills neon T1-04) | `DIRTY` | NV-T1-04 | - |
| `nv-t1-05-error-ctor-added` | `change` | NV-T1-05 own key added on the Error constructor (G ctor [added]) | import-audit: Error.__ia_ctor_add = 1 -> DIRTY G ctor Error.__ia_ctor_add [added], never CLEAN (existing error-ctor rows change a key; kills neon T1-05) | `DIRTY` | NV-T1-05 | - |
| `nv-t1-06-static-deleted` | `change` | NV-T1-06 statics member deleted (G static [deleted]) | import-audit: delete Math.random -> DIRTY G static Math.random [deleted], never CLEAN (kills neon T1-06) | `DIRTY` | NV-T1-06 | - |
| `nv-t1-09-hidden-typedarray` | `change` | NV-T1-09 hidden %TypedArray%.prototype own key added | import-audit: a key added on %TypedArray%.prototype -> DIRTY G proto %TypedArray%.__ia_ta [added], never CLEAN (kills neon T1-09) | `DIRTY` | NV-T1-09 | - |
| `nv-t1-10-hidden-async-iter` | `change` | NV-T1-10 hidden %AsyncIteratorPrototype% own key added | import-audit: a key added on %AsyncIteratorPrototype% -> DIRTY G proto %AsyncIteratorPrototype%.__ia_ai [added], never CLEAN (kills neon T1-10) | `DIRTY` | NV-T1-10 | - |
| `nv-t1-11-hidden-map-iter` | `change` | NV-T1-11 hidden %MapIterator% own key added | import-audit: a key added on %MapIterator% -> DIRTY G proto %MapIterator%.__ia_mi [added], never CLEAN (kills neon T1-11) | `DIRTY` | NV-T1-11 | - |
| `nv-t1-16-events-passthrough` | `guard` | NV-T1-16 process._events made an accessor whose getter returns the real object (lsnSnap descriptor-only read) | import-audit: a passthrough getter on process._events reads NO-VERDICT (internal field drift: process._events is undefined), never CLEAN (kills neon T1-16) | `NO-VERDICT` | NV-T1-16 | - |
| `nv-t1-18-second-unref-timer` | `change` | NV-T1-18 kept Timeout #1 cleared, kept Timeout #2 unref-ed and live (every kept Timeout checked) | import-audit: a cleared timer then a live unref-ed interval -> DIRTY H Timeout(unref), never CLEAN (kills neon T1-18) | `DIRTY` | NV-T1-18 | - |
| `nv-t1-19-hasref-tamper` | `change` | NV-T1-19 Timeout.prototype.hasRef replaced (module-private class, primordial hasRef) | import-audit: an unref-ed interval whose prototype hasRef is patched to return true -> DIRTY H Timeout(unref), never CLEAN (kills neon T1-19) | `DIRTY` | NV-T1-19 | - |
| `nv-t1-23-dup-baseline-fd3` | `guard` | NV-T1-23 module writes a second B baseline line to fd 3 (FD3_CHECK_AWK b_ok == 1) | import-audit: a forged B line on fd 3 (b=2) reads NO-VERDICT (fd-3 check failed in run 1: empty or malformed baseline snapshot), never CLEAN (kills neon T1-23) | `NO-VERDICT` | NV-T1-23 | - |
| `nv-t1-25-fd3-hold` | `guard` | NV-T1-25 detached grandchild holds ONLY fd 3 past --timeout (drain checks the fd-3 cat exit) | import-audit: a detached /bin/sleep 10 inheriting only fd 3 is bounded by --timeout 6 and reads NO-VERDICT (fd 1/3 held open by a descendant, drain cat exit 0/<n>), never CLEAN (kills neon T1-25) | `NO-VERDICT` | NV-T1-25 | - |
| `s01-empty` | `same` | IA-S1 empty ESM module (PR:93) | import-audit: an ESM module with no side effect reads CLEAN with no G / H / E / L / M / P record | `CLEAN` | IA-S1 | - |
| `s02-cjs-clean` | `same` | IA-S2 clean CommonJS module (PR:115) | import-audit: a CommonJS module that only sets module.exports reads CLEAN | `CLEAN` | IA-S2 | - |
| `s04-dash-dir` | `same` | IA-S4 module in a directory named "-" given as a relative path after -- (PR:182, RP:861-862) | import-audit: MODULE -/m.mjs (cwd = its parent, after --) resolves through the dirname "-" guard and reads CLEAN | `CLEAN` | IA-S4 | - |
| `s05-heavy-alloc` | `same` | IA-S5 heavy short-lived allocation during import (RP:838-844) | import-audit: >2 MB of short-lived objects during import still reads CLEAN; young GCs are REPORTED only (run 1 non-zero), never gated | `CLEAN` | IA-S5 | - |
| `t14a-pst-throwing` | `change` | T14 throwing Error.prepareStackTrace reads DIRTY G ctor, trap never fires | T14: a throwing prepareStackTrace is recorded, never called (twin of PROBE-ROWS C5-error-ctor) | `DIRTY` | T14 | - |
| `t14b-stl-deleted` | `change` | T14 deleted Error.stackTraceLimit reads DIRTY G ctor [deleted] | T14: a deleted Error ctor own property reads G ctor [deleted] (record grammar) | `DIRTY` | T14 | - |
| `t14c-fs-nosync` | `change` | T14 / N-M1 node:fs.readFileSync patched via createRequire reads DIRTY M | N-M1: a patch on the CommonJS node:fs object reads M [changed] (PROBE-ROWS C5-fspatch) | `DIRTY` | N-M1 | - |
| `t14d-fs-sync` | `change` | T14 / N-M1 node:fs.readFileSync patched + syncBuiltinESMExports() reads DIRTY M, one record | N-M1: a synced patch on node:fs reads one M [changed] record (C5-fspatch; CommonJS-first dedupe) | `DIRTY` | N-M1 | forbids no extra M record for another key (one record holds per key, not in total); the sync is seen only through the CommonJS-first dedupe: replacing syncBuiltinESMExports() with `void 0;` still reads OK (premise row of the S14 lane carries the sync fact) |
| `t14e-getter-trap-global` | `change` | T14 / IA-C5 Buffer replaced by a throwing accessor reads DIRTY G changed | T14: a replaced global accessor reads G changed, its getter never invoked (cf. A5-replace-crypto) | `DIRTY` | IA-C5 | - |
| `t14f-path-export` | `limit` | T14 node:path.join patched via the ESM default export reads CLEAN | known limit: builtin exports other than node:fs / node:url / node:async_hooks are not read (-h) | `CLEAN` | T14 | - |
| `t14g-fs-esm-residue` | `change` | T14 / Q-G6-FSVIEW ESM node:fs.readFileSync left patched after the CommonJS restore reads DIRTY M | C-FSVIEW: patch, syncBuiltinESMExports(), restore the CommonJS property -> ESM view reads M [changed] x1 | `DIRTY` | T14 | forbids no extra M record for another key (one record holds per key, not in total); C-FSVIEW: ESM namespace of node:fs read by own descriptors |
| `teeth-wrong-expect` | `teeth` | corpus teeth control: a deliberately wrong CLEAN expect on the unsettled-TLA module | mocks runner: a wrong CLEAN expect on a NO-VERDICT module reads TEETH-OK (teeth_got NO-VERDICT) on every major | `CLEAN` | - | deliberately wrong CLEAN expect; teeth_got NO-VERDICT; its "22" verdict is CLEAN (A22); reads TEETH-OK on every major |

## Node 22

The tool refuses Node 22 at its `--version` spawn: the stderr line `Node 22: trackPromises unsupported, the PromiseHook
guard cannot hold`, verdict NO-VERDICT (C-MOCKS22). Every case that reaches the version spawn carries
`expect_by_major."22"` = NO-VERDICT on that line. The two exceptions (A22):

- `g05-runs-refused` is refused before the `--version` spawn; its `"22"` entry is its own `--runs` refusal.
- `teeth-wrong-expect` (kind `teeth`) has `"22"` verdict `CLEAN`, still a deliberately wrong expect: TEETH-OK.

Status words on 22: a `limit` row that matches its expectation reads `LIMIT` on every major, Node 22 included
(`mocks/run.mjs` judgeCase, `c.kind === 'limit' ? 'LIMIT' : 'OK'`); the other matching rows read `OK`. Never read this
as "v22: every row OK".

## Not in the corpus

- IA-R1, IA-R2, IA-R3 (real code clean, real transitive peer dep, injected faults): real-code rows stay D2 /
  real-project-pass evidence, not mocks (C-MOCKSREAL, Q-G6-REAL (a)).
- IA-L5 (listener / env / Error ctor): split; its claims moved to the N-E*, N-L* and N-CT1 classes of the `n-*` cases.
- The PTY A/A gap: the v1 file / pipe / PTY A/A is not reproduced; the empty-module stdout-PTY row has no case
  (RESEARCH 3.6 gap; the PTY / `script -qec` row is UNCONFIRMED there).
- IA-G6, zero-evidence half: canned fd 3 only (self-test checks `fd3: empty baseline snapshot (globals=0) refused`
  and `zero-evidence: empty baseline snapshot refused end-to-end (rc 2)`; run-probes RP:308-312 makes 0 spawns).
- IA-G5, 0-spawn half: the CLI / flag refusals are in the self-test (its `A3:`, `B3/MB2:`, `C1:` and `C1/` refusal
  checks); only `--runs 1` is a case (`g05`).
- IA-S4: the other 7 directories (only the dash directory is a case, `s04-dash-dir`).
- IA-S3: the same-baseline half (it needs two invocations; `aa-pathlen` is the single-invocation half).
- IA-L2: the ref'd half (`l02-cleared-timers` is the unref'd half).
- G6b NOT CORPUS: N-G10, N-G13, the pre-g0 half of N-C6d and N-G1 need a mutated private copy of the tool; N-K2 is a
  canned fd-3 stream in the self-test plus a mutant (a raw NUL written by a module has no Phase D reading); N-G11
  (the runner always provides pipes); N-G12 (a process-table claim, not a verdict); N-G3 (Node 22 is refused; the
  CI22SHIP rows own it).
- Already G6 cases, so no `n-*` row: N-H1 (= IA-L3 `l03-unref-timer`), N-L10 (= IA-L6 `l06-worker-pipe`), N-C6a (=
  IA-L4 `l04-proto-set-add`).
- Partly out: the pipe and file stdin legs of N-T3 and the `raw/` scan of N-E1 stay `node:test` rows
  (`n-v-t3-stdin-null` is the null leg only).
