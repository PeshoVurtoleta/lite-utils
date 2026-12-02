# Research: `shape-diff` 1.3.1 Class Identity & Class-Fields Window (`T-1` / `T-2`)

> CW-R3 STATUS (2026-11-30): the cw-r2 Claude review returned NEEDS-FIX (DESIGN): a `/` the tokenizer reads
> differently from V8 can hide a `class C {` header and move element groups onto another class
> (`.handoff/research/post-1.0/class-window/RECHECK-cw-r2.md`). cw-r3 / r3b implement the ruled `/` fast path and
> agreement check, pin a reason class on every refusal row and add the r3 corpus. **Section 12 ("cw-r3 changes") is
> binding over Sections 1-11**; the claims it falsifies are struck in place below and point to it.

> CW-R2 STATUS (2026-11-30): Round 1 (`c6a5cd42`, 2026-11-27) was REJECTED (DESIGN) in U2 Opus review
> (1 DESIGN + 6 LITERAL; 25 WRONG-VERDICT `ONE` cells on U2A attacks). Maintainer ruled all six `Q-CW-*`
> questions `(a)` (Section 10.5) and `Q-CW2-NONASCII (a)` (2026-11-30). **Section 11 ("cw-r2 changes")
> is binding over Sections 1-10**; falsified claims in Sections 1-9 are also struck in place per Blocker 7.
> Program ships as `1.3.1` (`1.3.0` shipped `2026-11-30`, tag `v1.3.0`, `HEAD f4bb16b`).

Status (round 1 historical header; see Section 11 for cw-r2): research drop (standalone prototype + frozen 65-case 5-Node corpus + 26-mutant kill table + real-code suite probe; NOT a shipped patch to `src/shape-diff.sh`).
Baseline repo HEAD (round 1): `68b012bc8ae3955d6a5acd66c82f799b369dfba7` (`shape-diff.sh` `2478f409`, `src/shape-diff.sh` `105112ac`).
Baseline repo HEAD (cw-r2): `f4bb16bf86bc8e3c9dd868b2bbde10fa5e9f1631` (`shape-diff.sh` `2478f409`, `src/shape-diff.sh` `105112ac`; evidence `.handoff/evidence/class-window/r2/A-baseline.txt`).
Provenance (round 1): `2026-11-27T08:33Z-08:52Z`, `darwin-arm64`, `/bin/bash 3.2.57(1)-release`, BSD `/usr/bin/awk` (`awk version 20200816`), load1 `2.89-3.82` (host QUIET/PRELIMINARY; all classification results **REPORTED**, untimed; awk wall times on largest real-code logs **REPORTED** with log size and load1). All 5 Node runs executed inside private `mktemp -d` under `quiet-lock.mjs run`, with `NODE_OPTIONS`, `NODE_V8_COVERAGE`, `NODE_COMPILE_CACHE`, `NODE_REDIRECT_WARNINGS`, and `NODE` stripped.

Node binaries probed on this host (evidence: `.handoff/evidence/class-window/A-baseline.txt` and `.handoff/evidence/class-window/r2/A-baseline.txt`):
- `v22.23.5` (`V8 12.4.254.21-node.57`)
- `v24.22.3` (`V8 13.6.233.17-node.63`)
- `v26.3.1` (`V8 14.6.202.34-node.20`)
- `v26.8.2` (`V8 14.6.202.34-node.28`, primary = CI)
- `v27.0.0-alpha.0.1.0` (`V8 15.6.75.50-node.11`)

Standalone prototype (cw-r2): `research/class-window/class-window.prototype.sh` (`83274a68`, `bash -n` OK, ASCII OK, `--self-test` `42 ok`; replaces round-1 `c6a5cd42`).
Case corpus (cw-r2): `research/class-window/cases/` (`93` cases = `65` round-1 + `6` cw-u3 + `7` U2A [U2A5 dropped] + `15` new cw-r2, frozen pre-run in `.handoff/evidence/class-window/r2/CASES-SHA-r2.txt`, `adf0dbd6`).

> **Coverage gap (UNVERIFIED):** Only `darwin-arm64` (`/usr/bin/awk` BSD awk `awk version 20200816`) was executed here.
> **Linux x64** (GNU `gawk` / `mawk` / Ubuntu `uutils` coreutils, LEDGER law 7) is **UNVERIFIED** and must run via `.github/workflows/research-capture.yml` in the 1.3.1 burst.

---

## 1. Research Question, INTAKE Ladder, and LEDGER Law Mapping

### 1.1 Question
Can a standalone bash 3.2 + POSIX awk classifier eliminate both `shape-diff` 1.2.0 documented class limits (`LEDGER.md #146`, `SPEC-1.2.0.md C-31 [A44]`, `Q-B119-T1 (a)`) using ONLY records V8 already emits under `--log-maps` (zero new flags):
- **T-1 (`identity` mode):** distinguish a single class's constructor + field/static initializer spans from any same-named second function or class via `script-source` + `code-source-info` + an O(N) fail-closed JS tokenizer + positive allowlist (`Q-CW-V24INIT (a)`), rejecting every `b118`/`b119` reviewer attack (`x1sym`, `x2stat`, `x6h5w`, `h1`, `h1s`, `h1sv22`, `h2`, `h2s`, `h5`, `n1`-`n4`), every in-body attack (`A19`-`A27`), every U2A attack (`U2A1`-`U2A4`, `U2A6`, `U2A8`), and every cw-r2 allowlist boundary attack (`R2A1`-`R2A6`);
- **T-2 (`fields` mode):** distinguish V8's internal class-fields `ReplaceDescriptors` write from user symbol / static-property writes via the unforgeable conjunction of bare `symbol(hash <H>)`, to-map `<Symbol: (class_fields_symbol)>`, and an `init class constructor` from-map without that symbol, strictly scoped to the target class constructor map chain?

### 1.2 INTAKE Ladder (Smallest Kernel First)

| Rung | Capability / Gate | Kill rule | Round-1 Status (struck per Blocker 7; see Section 11 for cw-r2) |
| --- | --- | --- | --- |
| Rung 1: T-2 `fields` unforgeability | Classify `ReplaceDescriptors` via bare `symbol(hash <H>)` + to-map `<Symbol: (class_fields_symbol)>` + from-map ICC without it (tracked across `map-move`) | Kill if any JS expression (`Symbol()`, `Symbol('(class_fields_symbol)')`, later symbol write, static prop) reads `CLASS_FIELDS` | ~~PASS~~ **FALSIFIED in U2 (Blocker 5: `:124-132` fallback allowed non-target class write to print `CLASS_FIELDS` for target D; `MF3` had 0 live kills). Closed in cw-r2 Section 11.** |
| Rung 2: R1/R2 CSV unescape & UTF-16 alignment | Exact sequential `csvparser.mjs` unescape (`\n`, `\r`, `\t`, `\\`, `\xHH`, `\uHHHH`) mapping 1 escape = 1 UTF-16 unit, plus raw UTF-8 decode on `code-creation` `$7` | Kill if CRLF, `\x2C`, tabs, backslashes, `U+00D7`/`U+00B5`, astral emojis, or non-ASCII class name shifts offsets | **PASS** (`35/35` cells across 5 Nodes: `R1a-R1d` + `NA01-NA03` all `ONE`; re-verified full-line in cw-r2 Section 11 with ASCII-escaped runtime decode `Q-CW2-NONASCII (a)`) |
| Rung 3: O(N) POSIX awk JS tokenizer | Fail-closed lexer over UTF-16 unit array (`#!`, `//`, `/* */`, `.cjs`-only `<!--`/`-->`, `'...'`/`"..."`, nested `` `...${}...` ``, regex vs `/`, brace stack, `class <name>`, top-level class elements) | Kill if any decoy token causes wrong `ncls`, or if any tokenizer state mutant survives | ~~PASS~~ **PARTIALLY FALSIFIED in U2 (Blocker 6: `<!--`/`-->` allowed outside `.cjs`; Nits 2-3: Unicode Zs / dead `\f`/`\v`). Closed in cw-r2 Section 11.** |
| Rung 4: T-1 4-shape span classifier & adversarial attacks | Classify every target location against `DEF_CTOR`, `EXP_CTOR`, `V22_INIT`, `V24_INIT` (`n_ctor == 1`, positive allowlist, R5 missing-CSI refusal, CSI tied to `code-creation`) | Kill if ANY attack reads `ONE` or ANY legit class form cannot pass without aliasing an attack | ~~PASS~~ **FALSIFIED in U2 (Blockers 1, 2, 3, 4: denylist `V24_INIT` leaked 25 WRONG-VERDICT `ONE` cells on `U2A1`-`U2A4`/`U2A6`; `n_ctor == 0` accepted; CSI address reuse; duplicate `script-source`).** ~~Closed in cw-r2 Section 11 (`475/475` full-line, `0` WRONG).~~ **STRUCK (cw-r3): the cw-r2 tokenizer can be steered by a `/` (RECHECK-cw-r2 blocker 1; live r2 wrong ONE BUILT in cw-r3, R3B3); see Section 12.1, 12.5 and 12.9 R3.** |
| Rung 5: Real suite classes & latency | Run on real commits of `LiteYggdrasil`, `LiteFastBit32`, `LiteSignal`, `LiteArena` via read-only `git show`; check wall time on 12-16 MB logs | Kill if any real suite class fails or awk takes > 2s on ~15 MB log | **RE-RUN** (round-1 ran stale `55d00958`, U1-F1; re-run in U4 on `c6a5cd42` and in cw-r2 Section 11 on `83274a68`: `18/18` exact full-line MATCH, `0.29s-0.51s` BSD awk, PRELIMINARY: load1 `8.08`, `C-realcode-timing.log`; re-run on r3b `d0eafe00` in Section 12.7: `18/18` MATCH, untimed) |
| Rung 6: Linux x64 CI (gawk / mawk / uutils) | Run `research/class-window/class-window.prototype.sh --self-test` + `probes/run-probes.sh` on Ubuntu x64 (gawk + mawk shim) | Hold 1.3.1 release if Linux awk disagrees on any assertion | **OPEN** (UNVERIFIED on this macOS host; tracked drop ready for `.github/workflows/research-capture.yml` in 1.3.1 burst) |

### 1.3 LEDGER Law Mapping
- **LEDGER law 3 (refuse before first spawn or write; fail closed):** Prototype validates arg count, readable log path, non-empty target, and mode (`identity|fields`) exit `2` before invoking awk. Every tokenizer syntax anomaly (unclosed comment/string/template/regex/brace, `<!--` outside `.cjs`, Unicode `Zs` in code), malformed log row (`LOG_ERR`), unknown CSV escape, missing or mismatched `code-source-info`, conflicting `script-source`, multi-script target, or non-allowlisted span fails closed (`AMBIGUOUS` / `NOT_CLASS_FIELDS`, exit `1`).
- **LEDGER law 4 (allowlists, not denylists):** T-2 `fields` uses a strict 3-part allowlist conjunction scoped strictly to the target's constructor map chain. In cw-r2, T-1 `identity` replaces round 1's rejected denylist with the ruled `Q-CW-V24INIT (a)` **positive allowlist** (`DEF_CTOR`, `EXP_CTOR`, `V22_INIT` on field-bearing classes only, and exact `[first_elem_start, last_elem_end]` per instance/static group, at most one span per group).
- **LEDGER law 6 (test the tests -- every gate fails on broken code):** Every allowlist condition, every literal fix (Blockers 2-6 + Nits 1-5), every decision branch, and every lexical tokenizer state has a single-match count-checked mutant (`41/41` killed, `0` survived in cw-r2, unmodified revert control green; see Section 11.3). Both the r2 matrix and `probes/run-probes.sh` are proven to fail on a private copy of the rejected round-1 prototype `c6a5cd42` (`25/35` U2A + `1/71` R2 wrong-verdict cells in matrix; `7/26` failures incl. all 5 U2A attacks in `run-probes.sh`).
- **LEDGER law 7 (portable oracles):** Prototype uses pure `/bin/bash 3.2` + POSIX `awk` invoked by PATH name (`AWK_BIN="${AWK:-awk}"`, removing round 1's hardcoded `/usr/bin/awk`): zero `gensub`, zero `asort`, zero `length(array)`, zero `\y`, zero `RS` regex, zero `--re-interval`, zero 3-arg `match`, zero `strtonum`, zero gawk `\x` regex escapes, zero python anywhere in `research/class-window/`. Target is passed via `ENVIRON["CW_TARGET"]`. Non-ASCII/CR test files are stored ASCII-escaped under `cases/nonascii/` with a pure bash+awk decoder under `LC_ALL=C` (`Q-CW2-NONASCII (a)`).

---

## 2. Empirical Findings (Verbatim Saved-Log Evidence)

### 2.1 Finding F-CW1 (T-2 `map-details` vs `$10` key): Why BOTH Condition 1 and Condition 2 Are Mandatory
`INTAKE-1.2.1.md:13` stated that `C[Symbol('(class_fields_symbol)')] = 0` prints a quoted description inside `map-details`.
Live `v26.8.2` traces (`.handoff/evidence/class-window/logs/v26.8.2/{L19-fields-pub,A15-fields-bare-sym,A16-fields-quoted-sym,A17-fields-later-sym}.log.gz`, extracted in `.handoff/evidence/class-window/E-spans-evidence.log`, plus U4 `U2A7-fields-empty-desc-sym` in `.handoff/evidence/class-window/r2/matrix-u2a.tsv`) show:

```text
L19-fields-pub (legit `class C { x = 1; }`):
  RD $10:      symbol(hash 18e5b02f)
  map-details: [4]: 0x03de85fc8931 <Symbol: (class_fields_symbol)> (const data field 1:h\x2C p: 0\x2C attrs: [W_C]) @ Any

A15-fields-bare-sym (attack `C[Symbol()] = 0`):
  RD $10:      symbol(hash 2752fcf5)
  map-details: [4]: 0x2f97bfb19e99 <Symbol: (UNKNOWN)> (const data field 1:s\x2C p: 0\x2C attrs: [WEC]) @ Any

A16-fields-quoted-sym (attack `C[Symbol('(class_fields_symbol)')] = 0`):
  RD $10:      symbol("(class_fields_symbol)" hash 1ac2fcd0)
  map-details: [4]: 0x17e76075c5c1 <Symbol: (class_fields_symbol)> (const data field 1:s\x2C p: 0\x2C attrs: [WEC]) @ Any

U2A7-fields-empty-desc-sym (attack `C[Symbol("")] = 0`, 5/5 Nodes):
  RD $10:      symbol("" hash 330aeb28)   [quoted empty string -- NOT bare symbol(hash <H>)!]
```

- In `map-details`, V8 prints `<Symbol: (class_fields_symbol)>` **WITHOUT quotes** for user `Symbol('(class_fields_symbol)')`.
- In `$10`, V8 prints `symbol("..." hash ...)` **WITH quotes** for any JS symbol carrying a description (including empty string `""`), and bare `symbol(hash <H>)` ONLY for description-less symbols (either JS `Symbol()` -> `<Symbol: (UNKNOWN)>` in `map-details`, or V8's internal `class_fields_symbol` -> `<Symbol: (class_fields_symbol)>` in `map-details`).
- Therefore, **neither Condition 1 (`bare symbol(hash <H>)`) nor Condition 2 (`<Symbol: (class_fields_symbol)>` in `map-details`) is unforgeable alone, but their conjunction IS unforgeable from JS**, and Condition 3 (`from-map` is an `init class constructor` map on the target's constructor chain without `<Symbol: (class_fields_symbol)>`) blocks any later symbol write (`A17-fields-later-sym`) and any unrelated class's write (Blocker 5, S6b).

### 2.2 Finding F-CW2 (R2 Non-ASCII class name encoding asymmetry across V8 12.4 - 15.6)
Live traces of `NA03-nonascii-classname` (`class \u00c4`, all 5 Nodes, e.g. `.handoff/evidence/class-window/logs/v26.8.2/NA03-nonascii-classname.log.gz` and `v22.23.5/NA03-nonascii-classname.log.gz`) revealed an undocumented V8 logging asymmetry:
- `script-source` escapes non-ASCII via `csvparser.mjs` (`export class \xc4 {`), pure ASCII;
- `code-creation` `$7` writes **raw UTF-8 bytes** (`0xC3 0x84` = `U+00C4`) before `file:///.../lib.mjs:2:3`.
Decoding raw UTF-8 bytes (`0x80..0xFF` via an `LC_ALL=C` `ORD[sprintf("%c", i)]` table) alongside `\xHH`/`\uHHHH` in `norm_esc_str()` aligns both streams to canonical `\u00c4`, giving `ONE <sid>:7-63` on all 5 Nodes (`v22.23.5` `88:7-63`, `v24.22.3` `89:7-63`, `v26.3.1` `88:7-63`, `v26.8.2` `83:7-63`, `v27-alpha` `83:7-63`). Per `Q-CW-OFFSETS (a)`, `src/shape-diff.sh` `--fn` stays ASCII-only unless separately requested.

### 2.3 Finding F-CW3 (R3 `V24_INIT` spans across V8 12.4 - 15.6 and why the denylist failed)
Observed `code-source-info` spans on `v22.23.5`..`v27-alpha` (`.handoff/evidence/class-window/E-spans-evidence.log` and cw-r2 captures `.handoff/evidence/class-window/r2/logs/`):
- `L01-inst-field`: v22 emits `V22_INIT` `15..64` (`{ .. }` inclusive) + `EXP_CTOR` `39..62`; v24/v26/v27 emit `V24_INIT` `19..24` (`x = 1`, excluding trailing `;`) + `EXP_CTOR` `39..62`.
- `L03-both-fields`: v22 emits 1 unified `V22_INIT` `15..80` + `EXP_CTOR` `55..78`; v24/v26/v27 emit 2 `V24_INIT` spans (`19..31` static `static s = 1`, `35..40` instance `x = 2`) + `EXP_CTOR` `55..78`.
- `L07-default-ctor`: all 5 Nodes emit 0-length `DEF_CTOR` `7..7` at the `class` keyword (`n_ctor == 1`).
- `L09a-class-expr-anon` (`export const C = class { x = 1; constructor(v) ... }`) and `N06-private-methods-only`: all 5 Nodes log ONLY 1 location for `C` (`n_locs == 1`), so per `Q-CW-SCOPE (a)` and Nit 1 cw-r2 prints `ONE <sid>` with no unchecked span.
- `R2L1`-`R2L8` (all 6 permutations of static block / static field / instance field plus interleaved `I-S-I` and `I-B-I`): on v24/v26/v27, V8 ALWAYS sets the instance group span to `[start of first instance field, end of last instance field]` (even when a static field or static block sits between two instance fields, `R2L7`/`R2L8`) and the static group span to `[start of first static field/block, end of last static field/block]` (even when an instance field sits between them, `R2L2`/`R2L4`).
- Round 1's denylist (`U[s] != "("`, not in field RHS, at `cls_depth`) failed U2 review because parens and brackets added no brace depth, allowing default-parameter arrows (`U2A1`, `U2A2`, `U2A4`, `U2A6`) and computed-key arrows (`U2A3`) to print `ONE` (25 WRONG-VERDICT cells across 5 Nodes). Replaced in cw-r2 by the exact `Q-CW-V24INIT (a)` positive allowlist (Section 11.1).

### 2.4 Finding F-CW4 (Corpus revision audit trail: `CASES-SHA.v1` -> `v2` -> `v3` -> `r2`)
Per Section 3 (expectations frozen before runs; any revision keeps old sha, new sha, and reason):
- `CASES-SHA.v1.txt` (`dd3ceadb`, 61 cases, 178 files): initial pre-run freeze before round-1 Phase A. `T06-asi-computed-field/lib.mjs` (`x = 1\n[Symbol.toStringTag] = "C"`) exited `rc=1` because JS ASI does not insert `;` before `[`.
- `CASES-SHA.v2.txt` (`546cf6ea`, 61 cases, 178 files): fixed `T06-asi-computed-field/lib.mjs` to valid JS testing ASI after a computed field (`CASES-SHA-REVISION.txt`); expectation unchanged.
- `CASES-SHA.txt` (`9a9772fe`, 65 cases, 189 files): added `A26`, `A27`, `T07`, `T08` pre-run.
- `CASES-SHA-r2.txt` (`adf0dbd6`, 93 cases, 277 files under `research/class-window/cases/`): froze all 65 round-1 cases (with `NA01`-`NA03` and `R1c-crlf` ASCII-escaped in `cases/nonascii/` + raw-byte `SHA256.txt`), 6 `cw-u3` cases (`N01`-`N06`), 7 `U2A` cases (`U2A5` dropped as a V8 module SyntaxError case bug), and 15 new cw-r2 cases (`R2A1`-`R2A6`, `R2L1`-`R2L8`) with independent source-derived span pins BEFORE any cw-r2 capture (`capture-r2.log`).

---

## 3. Round-1 5-Node Matrix (Historical; Superseded by Section 11.2)

> **Blocker 7 correction:** Round 1's `.handoff/evidence/class-window/B-matrix.txt` (`f6571b04`, `proto_sha=c6a5cd42`)
> compared **only the first token** (U1-F2), counted `R5-missing-csi` as 5 cells despite being **1 canned log** (`ea941506`),
> and missed 25 WRONG-VERDICT `ONE` cells on the U2A attack corpus (U2 DESIGN rejection). The corrected full-line cw-r2
> matrix (`475/475` across all 93 cases + 9 real-code rows, R5 = 1 cell, R2A5 = 1 cell) is in **Section 11.2**.

| Group | Case IDs | Count | Mode | Expected | Round-1 cells (first-token only, `c6a5cd42`) |
| --- | --- | --- | --- | --- | --- |
| Legit T-1 | `L01`-`L18` (`L09a`, `L09b`) | 19 | `identity` | `ONE` | 95/95 (first-token only; no span pin) |
| Legit T-2 | `L19`-`L21` | 3 | `fields` | `CLASS_FIELDS` | 15/15 |
| Tokenizer decoys | `T01`-`T08` | 8 | `identity` | `ONE` | 40/40 (first-token only) |
| Attacks T-1 (`b119`+`R3`) | `A01`, `A03`-`A14`, `A19`-`A27` | 22 | `identity` | `AMBIGUOUS` | 110/110 (missed U2A1-4, U2A6 = 25 WRONG) |
| Attacks T-2 (forged sym/prop) | `A02`, `A15`-`A18` | 5 | `fields` | `NOT_CLASS_FIELDS` | 25/25 |
| R1 Unescape (`\x2C`, `\t`, CRLF, `\u`) | `R1a`-`R1d` | 4 | `identity` | `ONE` | 20/20 (first-token only) |
| R2 Non-ASCII (`cases/nonascii/`) | `NA01`-`NA03` | 3 | `identity` | `ONE` | 15/15 (first-token only) |
| R5 Missing `code-source-info` | `R5-missing-csi` | 1 | `identity` | `AMBIGUOUS` | ~~5/5~~ **1/1 cell (ONE canned log `ea941506`, not 5)** |
| **Round-1 subtotal** | **65 cases** | **65** | -- | -- | **321/321 honest cells (`64x5 + 1`; superseded by Section 11.2)** |

---

## 4. Round-1 Mutant Kill Table (Historical; Superseded by Section 11.3)

> **Blocker 7 correction:** Round 1's `.handoff/evidence/class-window/C-mutants.log` (`73dce7cd`, `proto_sha=c6a5cd42`)
> had: `MF3-from-icc` killed only by a reason-only mismatch (row 4) or the deleted `:124-132` fallback (row 18), with 0 live
> kills; `MI3-ncls` had 0 live kills (self-test row 21 only); and reviewer mutant `MX-ncls0` (accept `n_ctor == 0`) SURVIVED
> on all 5 Nodes (Blocker 2). Replaced by the 41-mutant pure bash+awk cw-r2 kill table in **Section 11.3**.

| Mutant (round 1) | Area | Single-match edit | Round-1 killer (Blocker 7 audit notes) | Round-1 Result |
| --- | --- | --- | --- | --- |
| `MF1-key-sym` | fields | skip bare `symbol(hash <H>)` check | `v26.8.2/A16-fields-quoted-sym` | KILLED |
| `MF2-tomap-cfs` | fields | skip to-map `<Symbol: (class_fields_symbol)>` check | `v26.8.2/A02-x1sym-fields` | KILLED |
| `MF3-from-icc` | fields | skip from-map ICC check | **Blocker 7:** self-test row 4 (reason-only) + row 18 (deleted `:124-132` fallback); 0 live kills. Fixed via chain-path row 8 in Section 11.3. | ~~KILLED~~ **WEAK (fixed in cw-r2)** |
| `MF4-from-nocfs` | fields | skip from-map lacks `class_fields_symbol` check | `self-test` row 19 | KILLED |
| `MF5-mapmove` | fields | disable `map-move` ICC tracking | `self-test` row 6 (0 live kills; 0 `map-move` in corpus) | KILLED (synthetic) |
| `MI1-nscrs` | identity | skip `n_scrs == 1` check | `self-test` row 20 (reason-only) | KILLED (synthetic) |
| `MI2-missing-csi` | identity | skip R5 missing `code-source-info` refusal | `R5-missing-csi` (1 canned log) | KILLED |
| `MI3-ncls` | identity | weaken `ncls != 1` to `ncls < 1` | `self-test` row 21 (0 live kills) | KILLED (synthetic) |
| `MI4`-`MI6` | identity | disable `DEF_CTOR`, `EXP_CTOR`, `V22_INIT` | `v26.8.2/L07`, `v26.8.2/L01`, `v22.23.5/L01` | KILLED |
| `MI7`-`MI10` | identity | round-1 denylist guards | Replaced by positive allowlist mutants `MA1`-`MA7` in Section 11.3 | SUPERSEDED |
| `MT1`-`MT11` | tokenizer/unescape | lexical states + `\xHH` | Re-pointed at cw-r2 in Section 11.3 | KILLED |
| `MX-ncls0` (U2 reviewer) | identity | accept `n_ctor == 0` | **SURVIVED all 5 Nodes in round 1 (Blocker 2); KILLED in cw-r2 Section 11.3.** | **SURVIVED (fixed in cw-r2)** |

### Linux awk / NUL-clean Portability Note (LEDGER law 7 -- UNVERIFIED on Linux)
- Verified on macOS BSD `/usr/bin/awk` (`awk version 20200816`).
- On Linux (GNU `gawk`, Debian/Ubuntu `mawk`, `uutils` coreutils):
  1. `ORD[sprintf("%c", i)]` for `i = 128..255` and `decode.sh` `printf "%c", v` MUST run under `LC_ALL=C` (single-byte C locale semantics across BSD awk, mawk, and gawk).
  2. Never pass `\uHHHH` via `awk -v`: use `ENVIRON["CW_TARGET"]` (POSIX standard across BSD awk, gawk, mawk).
  3. Zero NUL bytes ever created inside awk strings (`\x00` / `\u0000` stays `"\u0000"` 6-char ASCII; `decode.sh` refuses `\x00` fail-closed).
  4. `class-window.prototype.sh` invokes `${AWK:-awk}` (never `/usr/bin/awk`), so CI's `mawk` PATH shim works without modification.

---

## 5. Real-Code Suite Classes (Round-1 / U4 Historical; Re-Run on cw-r2 `83274a68` in Section 11.2)

> **U1-F1 audit note:** Round 1's `D-realcode.log` (`9a7e78c3`) ran stale prototype `55d00958` with unsaved logs.
> U4 re-ran on `c6a5cd42` saving logs under `.handoff/evidence/class-window/u4/realcode-logs/` (`u4/D-realcode-final.log`,
> `18/18` MATCH). cw-r2 re-evaluated all 18 saved real-code cells on final prototype `83274a68` with exact full-line
> expectations (`ONE <sid>` for 1-location targets, `ONE <sid>:<start>-<end>` for `>= 2`-location targets): see **Section 11.2**
> (`.handoff/evidence/class-window/r2/matrix-realcode.tsv` and `C-realcode-timing.log`).

| Package | Commit | File | Target | Mode | cw-r2 Expect (pinned) | `v26.8.2` (`83274a68`) | `v22.23.5` (`83274a68`) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `LiteYggdrasil` | `97a544c5` | `Yggdrasil.js` | `SumSequence` | `identity` | `ONE {sid}:41230-65080` | MATCH (`ONE 84:41230-65080`) | MATCH (`ONE 89:41230-65080`) |
| `LiteFastBit32` | `bdb8562a` | `FastBit32.js` | `FastBit32` | `identity` | `ONE {sid}` (1 loc) | MATCH (`ONE 84`) | MATCH (`ONE 89`) |
| `LiteFastBit32` | `bdb8562a` | `FastBit32.js` | `FastBit1024` | `identity` | `ONE {sid}:20200-37451` | MATCH (`ONE 84:20200-37451`) | MATCH (`ONE 89:20200-37451`) |
| `LiteFastBit32` | `bdb8562a` | `FastBit32.js` | `FastBit1024` | `fields` | `CLASS_FIELDS` | MATCH (`CLASS_FIELDS`) | MATCH (`CLASS_FIELDS`) |
| `LiteFastBit32` | `bdb8562a` | `FastBit32.js` | `FastBit64` | `identity` | `ONE {sid}:41638-52659` | MATCH (`ONE 84:41638-52659`) | MATCH (`ONE 89:41638-52659`) |
| `LiteFastBit32` | `bdb8562a` | `FastBit32.js` | `FastBit64` | `fields` | `CLASS_FIELDS` | MATCH (`CLASS_FIELDS`) | MATCH (`CLASS_FIELDS`) |
| `LiteSignal` | `683e2786` | `Signal.js` | `ReactiveNode` | `identity` | `ONE {sid}` (1 loc) | MATCH (`ONE 84`) | MATCH (`ONE 89`) |
| `LiteArena` | `4c7777df` | `Arena.js` | `Arena` | `identity` | `ONE {sid}` (1 loc) | MATCH (`ONE 84`) | MATCH (`ONE 89`) |
| `LiteArena` | `4c7777df` | `Arena.js` | `SparseSet` | `identity` | `ONE {sid}` (1 loc) | MATCH (`ONE 84`) | MATCH (`ONE 89`) |

---

## 6. Risk Disposition (`INTAKE-1.2.1.md` R1 - R7 -- Updated in Section 11.4)

| Risk | Round-1 Status (Blocker 7 strikes) | Final cw-r2 Status (see Section 11.4) |
| --- | --- | --- |
| **R1** unescape (`\x2C`, `\\`, CRLF, `\t`, `\u`) | CLOSED | **CLOSED** (`R1a`-`R1d` `20/20` full-line MATCH across 5 Nodes; `MT11` killed live) |
| **R2** non-ASCII (`U+00D7`, `U+00B5`, astral emoji, non-ASCII class name) | CLOSED -> `Q-CW-OFFSETS` | **CLOSED** (`Q-CW-OFFSETS (a)` + `Q-CW2-NONASCII (a)`; `NA01`-`NA03` `15/15` full-line MATCH + fresh-clone runtime decode & SHA-256 verification) |
| **R3** `V24_INIT` exclusion list (`async`, `class`, `function`, generators, arrows, `#!`, `<!--`, ASI) | ~~CLOSED~~ **FALSIFIED in U2 (Blocker 1 DESIGN)** | ~~**CLOSED** (`Q-CW-V24INIT (a)` positive allowlist: `475/475` full-line MATCH, `0` WRONG on `U2A1`-`U2A4`/`U2A6`/`U2A8`, `R2A1`-`R2A6`, `R2L1`-`R2L8`; `MA1`-`MA7` `8/8` killed)~~ **STRUCK (cw-r3): the allowlist trusts tokenizer group boundaries that a `/` can move (RECHECK-cw-r2 blocker 1). Status: Section 12.9 R3.** |
| **R4** POSIX awk tokenizer surface | CLOSED (macOS) / OPEN (Linux CI) | **CLOSED on macOS / OPEN on Linux CI** (`41/41` mutants killed, BSD awk `0.29s-0.51s` PRELIMINARY load1 `8.08`; Linux gawk / mawk / uutils **UNVERIFIED** -> `research-capture.yml` in 1.3.1 burst) |
| **R5** missing `code-source-info` span | ~~CLOSED (partial)~~ **Needed Blocker 3 CSI binding** | **CLOSED** (`R5-missing-csi` 1 canned cell `ea941506` + Blocker 3 per-`code-creation` CSI binding + self-test rows ~~24-26, 30~~ 26-28, 32 (N5, Section 12.8); `MB3`/`MB3b`/`MI2` killed) |
| **R6** V8 span convention drift | CLOSED (mitigated) | **CLOSED (mitigated)** (verified across V8 12.4, 13.6, 14.6, 15.6 on all 93 cases incl. 8 element orderings; any future V8 span shift fails closed `AMBIGUOUS`) |
| **R7** evidence durability | CLOSED | **CLOSED** (tracked drop in `research/class-window/` with 0 logs; all evidence + logs + freeze SHAs in `.handoff/evidence/class-window/r2/`) |

---

## 7. Exact Plug-in Points in `src/shape-diff.sh` (`105112ac`, Re-Checked in cw-r2)

Read-only inspection of `src/shape-diff.sh` (sha `105112ac`, shipped in 1.2.0 and unchanged in 1.3.0). ~~incorporates C-6 and Blockers 3-6 / Nits 1-5~~ **Corrected (cw-r2 U1 doc nit): `105112ac` incorporates none of them; C-6 (line numbers) and Blockers 3-6 / Nits 1-5 are the PLUG-IN PLAN below, not shipped code.** Re-check on cw-r3 and the new tokenizer plug-in points: Section 12.10.

1. **T-2 `fields` (`map-create`, `map-details`, `map-move`, `map` `InitialMap` + `ReplaceDescriptors`) inside `MAP_AWK`:**
   - `src/shape-diff.sh:154` (`EV` skip set): remove `script-source`, `code-source-info`, AND `map-create` from `EV`.
   - `src/shape-diff.sh` (new `$1 == "map-create"` rule): validate `NF == 3 && $3 ~ /^0x[0-9a-fA-F]+$/ && length($3) <= 15` (else `failx`), then clear `map_ek[$3]`, `map_md_seen[$3]`, `map_cfs[$3]`, `icc[$3]` (Nit 4 address-reuse hygiene).
   - `src/shape-diff.sh:173-180` (`$1 == "map-details"`): alongside `map_ek[$3]`, record `map_md_seen[$3] = 1` and `map_cfs[$3] = (index($0, "<Symbol: (class_fields_symbol)>") > 0)`.
   - `src/shape-diff.sh:222-229` (`$1 == "map-move"`): propagate `map_md_seen`, `map_cfs`, and `icc` across `$3 -> $4` (matching `map_ek` move at `:226-227`, guarding `$3 != $4`).
   - `src/shape-diff.sh:230-313` (`$1 == "map"` -- full block runs to `:313`, per C-6):
     - On `mtype == "InitialMap" && reason == "init class constructor"`: record `icc[$5] = 1`.
     - On `mtype == "ReplaceDescriptors" && reason != "MapCreate"`, **BEFORE `:274` (non-target `UM`) AND BEFORE `EXEC[fn] = 1` at `:290` (C-6)**: test the 3-condition T-2 allowlist (`$10 ~ /^symbol\(hash [0-9a-fA-F]+\)$/` AND `($5 in map_md_seen) && map_cfs[$5] == 1` AND `($4 in icc)` AND `($4 in map_md_seen) && map_cfs[$4] == 0`): if ALL hold, `next` (exempt the benign class-fields setup write so neither `UM MAP_REPLACE` nor target `M ... MAP_REPLACE` fires, and `EXEC[fn]` is untouched). Private brand `NormalizeAsPrototype`/`OptimizeAsPrototype` lines stay fail-closed (`Q-CW-T2-PRIVBRAND (a)`).
2. **T-1 `identity` (target ambiguity resolution) inside `MAP_AWK`:**
   - `$1 == "script-source"` (new rule): validate `NF == 4 && $2 ~ /^[0-9]+$/` (else `failx`), detect conflicting duplicate rows for `$2` (`failx`, Blocker 4), and store `ss_url[$2]`, `ss_raw[$2]` only for non-`node:` URLs to bound memory.
   - `src/shape-diff.sh:181-208` (`$1 == "code-creation"`): set `last_cc = 0` at rule entry (Blocker 3); inside `:199-205` (target match `f != ""`), instead of setting `AMBIG[f] = 1` immediately when `FDEF[f] != floc`, record distinct locations `LN[f]`, `LOCS[f, li]`, per-cc `cc_addr`, `cc_li`, and set `last_cc = n_cc`.
   - `src/shape-diff.sh:209-218` (`$1 == "code-move"`): set `last_cc = 0` (Blocker 3 S4).
   - `$1 == "code-source-info"` (new rule): accept ONLY when `last_cc > 0 && $2 == cc_addr[last_cc]`; validate fields and detect conflicting 2nd row (`failx`, Blocker 3).
   - `src/shape-diff.sh:316-324` (`END` block, right before `if (f in AMBIG) print "A " f` at `:323`): **cold path ONLY when `LN[f] >= 2`** (`Q-CW-SCOPE (a)`): run `class_window_one(f)` (`unescape_units` + `tokenize` + `parse_class_body` + positive allowlist, `n_ctor == 1`, `R5` missing-CSI refusal). Only if it returns `0`, set `AMBIG[f] = 1` -> emits `"A " f`. Single-location targets (`LN[f] == 1`) skip the tokenizer completely and keep the 1.2.0 path.

---

## 8. Expected Changes to `mocks/shape-diff/` and Parked `b122` Cases After 1.3.1

1. **`mocks/shape-diff/class-instance-fields/`** (`program.mjs`: `class Box { x = 0; constructor(v) { this.x = v; } }`, `--fn Box`, A/A):
   - **1.2.0 / 1.3.0:** `kind: "limit"`, expects `NO-VERDICT` (`ambiguous target function`).
   - **1.3.1:** flips to `kind: "same"`, expecting **`VERDICT SAME` (exit `0`)** with non-zero `Box` execution evidence and zero `ambiguous target function` lines (verified by `L18-mocks-box` `5/5` `ONE {sid}:98-152` in `matrix-r1-65.tsv`).
2. **`mocks/shape-diff/added-class-with-fields/`** (`before.mjs` vs `after.mjs` adding non-target `class Extra { x = 1; }`, `--fn mk`):
   - **1.2.0 / 1.3.0:** `kind: "limit"`, expects `NO-VERDICT` (`UNATTR MAP_REPLACE CopyAddDescriptor`).
   - **1.3.1:** flips to `kind: "same"`, expecting **`VERDICT SAME` (exit `0`)** with zero `UNATTR MAP_REPLACE` lines (verified by `L21-fields-mocks-added` `5/5` `CLASS_FIELDS` in `matrix-r1-65.tsv`).
   - Per `Q-CW-T2-PRIVBRAND (a)`, adding a private-brand class `#brand;` keeps `NormalizeAsPrototype`/`OptimizeAsPrototype` fail-closed.
3. **Parked `.handoff/rejected/b122-cases/shape-diff/class-in-fn-vs-top/`** (`before.mjs` top-level `class C` vs `after.mjs` per-call `class C` inside `h(i)`, `--fn mk`):
   - **Independent of T-1/T-2** (`--fn mk`, field-less `class C`): its 1.2.0 Node 22 failure was warm-up (`0 optimizing compiles for 'mk'`), not class identity. Re-authoring with a warmed driver that compiles `mk` on Node 22 expects **`VERDICT DIFF` (exit `1`, `MAP_REPLACE`)** across all 4 majors with no Node 22 override. If extended to a per-call class WITH fields targeting `--fn C`, `L10-class-in-fn` (`5/5` `ONE {sid}:21-83`) proves 1.3.1 classifies the single `class C` inside a function without ambiguity.

---

## 9. Round-1 Q-CW Drafts (Historical; Superseded by Section 10.4-10.5)

> All six `Q-CW-*` questions were revised in Section 10.4 and **ruled `(a)` by the maintainer on 2026-11-27** (Section 10.5).
> `Q-CW2-NONASCII (a)` was ruled on 2026-11-30. None of these are re-opened in cw-r2.

---

## 10. cw-1.2.1 review changes (orchestrator claude-opus-5-5, 2026-11-27 09:00-09:30Z; binding over sections 1-9)

Units: U1 evidence check PASS (2 findings) -> U2 Opus review REJECTED (DESIGN; unit stopped, no coder round) -> U3
premise layer + 6 mjsunit-seeded cases -> U4 runs (QUIET, lock free, every node run under `quiet-lock.mjs run`) ->
U5 RECHECK NOT RUN (an unchanged DESIGN-rejected drop; maintainer weekly usage 95%) -> U6 close + Q-CW sitting.
Files: `.handoff/research/post-1.0/class-window/U1-EVIDENCE-CHECK.md`, `REVIEW-U2-cw.md`, `cw-u3/` (`CASES-SHA-U3.txt`
`d903a8a5`), `review-u2/attacks/` (`CASES-SHA-U2A.txt` `99237677`), evidence: `.handoff/evidence/class-window/u3-premise/`
and `u4/`.

### 10.1 Review changes (what in sections 1-9 no longer stands)
- C-1 Sections 3 / 9 "325/325 proven": the 65-case matrix reproduced first-token-only; U2 added 5 attack forms that printed `ONE` wrongly (25 cells). Rung 1 / Rung 4 PASS claims falsified by blockers 1, 2, 5, 6.
- C-2 Section 3 R5 "5/5": one canned log (sha `ea941506`) copied to 5 node dirs = 1 cell.
- C-3 Section 4: `MF3` had 0 live kills (row 4 reason-only, row 18 deleted fallback); `MI3` had 0 live kills; reviewer mutant `MX-ncls0` survived all 5 nodes (blocker 2).
- C-4 Section 5 real code: round-1 D log ran stale `55d00958` with unsaved logs (U1-F1); re-run on `c6a5cd42` in U4 (`u4/D-realcode-final.log`, `18/18` MATCH).
- C-5 Section 6 R3 not closed (DESIGN blocker -> `Q-CW-V24INIT (a)`). R5 needed blocker 3. R1/R2 stood.
- C-6 Section 7 plug-in points: map block runs to `:313`; T-2 exemption sits before `:274` (non-target UM) and before `EXEC[fn]=1` at `:290`.
- C-7 F-CW1 strengthened by `U2A7` (`Symbol("")` prints quoted `symbol("" hash H)` on 5/5 nodes).
- C-8 LITERAL fixes 2-7 and nits owed by cw-r2 (all closed in Section 11).

### 10.2 Premise results (REF-v8-mjsunit-mocks.md sections 1-2; no logging, saved logs untouched)
- 65-case corpus + 6 U3 cases: `350/350` `PREMISE_OK` on 5 Nodes (`u3-premise/premise-r2.tsv` `b767552b`).
- Must-fail control: `15/15` `PREMISE_FAIL` (`premise-mustfail.tsv`).
- Reviewer attacks: `35/40` OK; `U2A5` `5/5` FAIL = CASE BUG (`SyntaxError: HTML comments are not allowed in modules`), dropped.

### 10.3 U4 Runs (round-1 `c6a5cd42`, historical)
- 65-case: `325/325` first-token; U3 (`N01`-`N06`): `30/30`; U2A (`7` cases, `U2A5` dropped): `10/35` match + **`25` WRONG-VERDICT `ONE`**; real code: `18/18`.

### 10.4-10.5 Maintainer Rulings (2026-11-27, all `(a)`, binding)
- `Q-CW-V24INIT (a)`: positive allowlist -- accept a `V24_INIT` span only if its start equals the start offset of the FIRST top-level field element of its group (instance fields, or static fields / static blocks) as parsed by the tokenizer, and its end equals the end of that group's LAST element; at most one span per group; anything else -> `AMBIGUOUS`.
- `Q-CW-OFFSETS (a)`: count each V8 escape (`\n`, `\\`, `\xHH`, `\uHHHH`, `\x2C`) as one UTF-16 unit; `--fn` stays ASCII-only unless separately requested.
- `Q-CW-TOKENIZER (a)`: pure POSIX awk inside `MAP_AWK`; Linux gawk / mawk / uutils UNVERIFIED -> CI capture / TASK 0.
- `Q-CW-SCOPE (a)`: cold path only when target has `>= 2` compiled locations; 1-location targets keep 1.2.0 path (print no unchecked span).
- `Q-CW-T2-PRIVBRAND (a)`: exempt ONLY the 3-condition `class_fields_symbol` `ReplaceDescriptors` write; private brand `NormalizeAsPrototype`/`OptimizeAsPrototype` lines stay fail-closed.
- `Q-CW-SLOT (a)`: `1.3.0` `code-size-diff` shipped first (`2026-11-30`), followed by this cw-r2 research round for `1.3.1`.
- `Q-CW2-NONASCII (a)` (2026-11-30): non-ASCII / CR test cases (`NA01`-`NA03`, `R1c-crlf`) stored ASCII-escaped under `cases/nonascii/` with a shared bash+awk decoder under `LC_ALL=C` and raw-byte `SHA256.txt` verified at run time.

---

## 11. cw-r2 Changes (2026-11-30; Binding Over Sections 1-10)

**Provenance (REPORTED, untimed classification; awk wall times REPORTED separately):**
- Repo `HEAD`: `f4bb16bf86bc8e3c9dd868b2bbde10fa5e9f1631` (`shape-diff.sh` `2478f409`, `src/shape-diff.sh` `105112ac`; baseline log `.handoff/evidence/class-window/r2/A-baseline.txt`, `2026-11-30T04:13:03Z`, `load1=2.22`, host QUIET).
- Host: `Darwin Mac 27.2.0 arm64`, `/bin/bash 3.2.57(1)-release`, `/usr/bin/awk` (`awk version 20200816`; only awk binary installed on this host).
- Final tracked prototype: `research/class-window/class-window.prototype.sh` (sha256 `83274a68`, `bash -n` OK, pure ASCII, `--self-test` `42 ok` in `.handoff/evidence/class-window/r2/B-selftest.log` and `D-selftest-bsd-awk.log`).
- Frozen corpus: `research/class-window/cases/` (`93` cases, `277` files, pure ASCII, `CASES-SHA-r2.txt` `adf0dbd6`, `COPY-MAP.txt` `151` entries, `NONASCII-RAW-SHA-r2.txt` identical to `cases/nonascii/SHA256.txt`). **cw-r2 U1 doc nits (noted in cw-r3):** `COPY-MAP.txt` omits the rewritten `expect.txt` / `cases*.tsv` files (it maps only copied files); the raw non-ASCII / CR shas were NOT rows of `CASES-SHA-r2.txt` (only `NONASCII-RAW-SHA-r2.txt` + `SHA256.txt`); since cw-r3 they are rows of `.handoff/evidence/class-window/r3/CASES-SHA-r3.txt` (`ce3d865a`, 5 raw rows equal to `cases/nonascii/SHA256.txt`, Section 12.4). All 5 Node runs ran inside private `mktemp -d` under `quiet-lock.mjs run`, env-stripped (`NODE_OPTIONS`, `NODE_V8_COVERAGE`, `NODE_COMPILE_CACHE`, `NODE_REDIRECT_WARNINGS`, `NODE` unset), `0` PID-1 orphan leftovers.

### 11.1 Blocker & Nit Disposition (Exact Lines in `research/class-window/class-window.prototype.sh` `83274a68`)

| Item | Resolution in cw-r2 | Exact prototype lines | Verification |
| --- | --- | --- | --- |
| **Blocker 1 (DESIGN)** `Q-CW-V24INIT (a)` positive allowlist | Replaced round-1 denylist with top-level class element parser `parse_class_body()` + `record_field_elem()`, computing exact `[inst_first_s, inst_last_e]` (instance fields) and `[stat_first_s, stat_last_e]` (static fields & `static { ... }` blocks). `V24_INIT` accepts ONLY exact `(s == inst_first_s && e == inst_last_e)` (`n_inst <= 1`) or `(s == stat_first_s && e == stat_last_e)` (`n_stat <= 1`). `V22_INIT` requires `inst_n > 0 \|\| stat_n > 0` (`n_v22 <= 1`, no mixing with `V24_INIT`). | `:554-723`, `:900`, `:913-936` | `475/475` full-line MATCH (`0` WRONG on all 35 U2A + 71 new r2 cells); `MA1`-`MA7` `8/8` killed |
| **Blocker 2 (LITERAL)** `n_ctor != 1` | Changed `if (n_ctor > 1)` to `if (n_ctor != 1) fail_ambig("want exactly 1 constructor location, got " n_ctor)`. | `:934` | `L07-default-ctor` `5/5` `ONE {sid}:7-35`; `MX-ncls0(B2)` killed (self-test row ~~23~~ 25, N5) |
| **Blocker 3 (LITERAL)** CSI tied to `code-creation` | Reset `last_cc = 0` on `script-source` (`:748`), every `code-creation` (`:767`), and `code-move` (`:795`). Target JS `code-creation` sets `last_cc = n_cc` (`:791`). `code-source-info` accepted only if `last_cc > 0 && $2 == cc_addr[last_cc]`, stored per-cc (`cc_has_csi/sid/s/e`), conflicting 2nd row -> `LOG_ERR`. `END` reads per-cc values. | `:743-846` | Self-test rows ~~24-26~~ 26-28 (N5) (`S3`, `S4`, conflict); `MB3-csi-tie` & `MB3b-csi-conflict` killed |
| **Blocker 4 (LITERAL)** conflicting `script-source` | Added duplicate check comparing `ss_raw[$2]` and `norm_esc_str($3)` -> `LOG_ERR = "conflicting script-source rows for sid " $2`. | `:754-759` | Self-test row ~~27~~ 29 (N5) (`S5a`); `MB4-ss-dup` killed |
| **Blocker 5 (LITERAL)** delete fields fallback + chain-path row 18 | Deleted round-1 `:124-132` (`any_rd_ok`/`any_rd_bad` fallback); evaluate `ReplaceDescriptors` ONLY when `fm in chain` (`:110-123`); `!have_icc_target` fails closed (`:135-138`). Rewrote self-test row 8 through `Transition 0x100->0x200` chain path. | `:110-138`, `:1029-1037` | Self-test rows 7 (`S6b`), 8 (`MF3` decision flip `NOT_CLASS_FIELDS` -> `CLASS_FIELDS`); `MB5-chain-scope` & `MF3-from-icc` killed |
| **Blocker 6 (LITERAL)** HTML comments outside `.cjs` | Set `SCR_CJS = (ss_url[the_sid] ~ /\.cjs$/) ? 1 : 0`; `<!--` and `-->` raise `TOK_ERR "HTML-like comment outside .cjs"` when `!SCR_CJS`. | `:397-408`, `:864` | `T02-cjs-html-comment` `5/5` `ONE {sid}:67-129`; self-test rows ~~31-32~~ 33-34 (N5); `MB6-html-esm` killed |
| **Blocker 7 (LITERAL)** doc truth | R5 = 1 canned cell (`ea941506`) in every table; Rung 1/4 falsified round-1 claims struck in place; `MF3`/`MI3`/`MX-ncls0` corrected honestly. | `RESEARCH.md` s1-11 | Verified across all matrices and tables |
| **Nit 1** `n_locs == 1` unchecked span | `if (n_locs == 1)` prints exact `ONE <sid>` (no span), matching `Q-CW-SCOPE (a)`. | `:858-861` | `L09a`, `N06`, `FastBit32`, `ReactiveNode`, `Arena`, `SparseSet` all match `ONE <sid>`; `MN1-one-loc-span` killed live by `v26_L09a` |
| **Nit 2** Unicode `Zs` separators | Added `UNI_ZS` (`\u1680`, `\u2000`-`\u200a`, `\u202f`, `\u205f`, `\u3000`); excluded from `is_id_start`/`is_id_part` and refused in code via `TOK_ERR`. | `:183-184`, `:299`, `:303`, `:373-376` | Self-test row 35 (`\u3000`); `MN2-uni-zs` killed (decision flip) |
| **Nit 3** dead `\f`/`\v` in `is_ws` | Replaced unreachable `"\f"`/`"\v"` with reachable `"\\u000b"`/`"\\u000c"` (what `unescape_units` emits). | `:295` | Self-test row 36 (`\x0b` VT hidden 2nd class); `MN3-vt-ws` killed (decision flip) |
| **Nit 4** `map-create` clear | `$1 == "map-create"` validates arity/hex and clears `md_seen`, `md_cfs`, `icc`, `icc_name`, `chain` for `$3`. | `:59-68` | Self-test row 10; `MN4-map-create` killed |
| **Nit 5** malformed rows -> `LOG_ERR` | Malformed `map-create`, `map-move`, `map`, `code-creation`, `code-move`, `code-source-info` set `LOG_ERR` and fail closed. | `:60-62`, `:78-81`, `:94-97`, `:770-773`, `:797-800`, `:807-810` | Self-test rows 11, ~~28, 29~~ 30, 31 (N5); `MN5-malformed-cc` killed |
| **Portability** PATH `awk` + zero python | Replaced `/usr/bin/awk` with `AWK_BIN="${AWK:-awk}"`; rewrote matrix & mutant runners in pure bash 3.2 + POSIX awk; `Q-CW2-NONASCII (a)` runtime decoder `cases/nonascii/decode.sh`. | `:21`, `:944-949` | `bash -n`, pure ASCII, `AWK=/usr/bin/awk`, fresh-copy `run-probes.sh` |

~~**Why group boundaries `[first_elem_start, last_elem_end]` cannot be forged:**~~ **STRUCK (cw-r3; RECHECK-cw-r2 blocker 1): the five arguments below hold only while the tokenizer and V8 read every `/` the same way. Valid ESM can make them differ and hide a `class C {` header, so another class's initializer lands in the target's groups (live r2 wrong ONE on v24+: R3B3, Section 12.4). What replaced it: the `/` fast path and the agreement check (Section 12.5) and the agreement-property argument (Section 12.6).**
1. ~~**Default parameter (`m(C = w => ...)`, `constructor(v, C = ...)`, `static m(C = ...)`):** Parameter lists sit inside `(...)` of a method/constructor skipped atomically by `skip_balanced()` (`:600-666`) and never enter `inst_*` or `stat_*`. Their span starts inside `(...)`, which can never coincide with any top-level field element's start offset (`U2A1`, `U2A2`, `U2A4`, `U2A6`, `U2A8`, `R2A6`).~~
2. ~~**Computed property key (`[((C = () => 0) => ...)()] = 1`):** A computed field's element start `es` is the offset of `[` (`:550`, `:579`). Any function/arrow inside `[...]` starts strictly after `[` (`s >= es + 1 > inst_first_s`) and ends strictly before `]` and any `= rhs` (`e < inst_last_e`). Neither boundary can match (`U2A3`, `R2A4`).~~
3. ~~**Field RHS arrow or function (`C = w => ...`, `f = function C() {}`):** A field's element start `es` is its property name token (`C` or `f`), followed by `=`, so the RHS starts at `s >= es + 2 > inst_first_s` (`R2A1` probes the nearest reachable offset `inst_first_s + 2`). Even when the RHS arrow is the last field and ends at `e == inst_last_e` (`R2A2`), `s != inst_first_s` rejects it.~~
4. ~~**Nested class in field RHS (`k = class C { ... }`, `C = class { ... }`):** A named nested `class C` fails `ncls != 1` (`:897`, `R2A3a`). An anonymous nested class assigned to field `C` (`R2A3b`) gets inferred name `C` via `SetFunctionName`, but its constructor and inner initializer spans lie strictly inside the outer field RHS (`s > inst_first_s`), rejected by the allowlist (`:930`).~~
5. ~~**Duplicate spans in one group (`R2A5`):** Even if two distinct log locations claim identical `[inst_first_s, inst_last_e]` or `[stat_first_s, stat_last_e]`, `n_inst > 1` (`:922`) and `n_stat > 1` (`:927`) reject the second span as `AMBIGUOUS`.~~

### 11.2 Full cw-r2 Verification Matrix (`475 / 475` Exact Full-Line Match, `0` Wrong-Verdict)

All matrices executed with `proto=83274a68` (`research/class-window/probes/run-matrix.sh` and `run-realcode-matrix.sh`, 0 node spawns, BSD `awk version 20200816`, 1 run per `(case, node)`, exact full-line comparison with independent `<sid>` extraction from `script-source`):

| Corpus | Cases | Nodes / Scope | Total Cells | Match | Mismatch | Wrong-Verdict | Evidence Log (UTC, load1) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Round-1 saved corpus (`cases.tsv`) | 65 (`64` live + `R5` canned) | 5 Nodes (`v22.23.5`, `v24.22.3`, `v26.3.1`, `v26.8.2`, `v27-alpha`) + `R5` = 1 cell | **321** | **321** | **0** | **0** | `.handoff/evidence/class-window/r2/matrix-r1-65.tsv` (`2026-11-30T04:32:28Z`, `load1=5.41`) |
| `cw-u3` mjsunit corpus (`cases-u3.tsv`) | 6 (`N01`-`N06`) | 5 Nodes | **30** | **30** | **0** | **0** | `.handoff/evidence/class-window/r2/matrix-u3.tsv` (`2026-11-30T04:34:25Z`, `load1=5.37`) |
| U2A attack corpus (`cases-u2a.tsv`; `U2A5` dropped) | 7 (`U2A1`-`U2A4`, `U2A6`-`U2A8`) | 5 Nodes | **35** | **35** | **0** | **0** | `.handoff/evidence/class-window/r2/matrix-u2a.tsv` (`2026-11-30T04:34:36Z`, `load1=5.82`) |
| New cw-r2 corpus (`cases-r2.tsv`: `R2A1`-`R2A6` + `R2L1`-`R2L8`) | 15 (`14` live + `R2A5` canned) | 5 Nodes (`capture-r2.log`, `70/70` captured `2026-11-30T04:25:52Z`, `load1=4.54`) + `R2A5` = 1 cell | **71** | **71** | **0** | **0** | `.handoff/evidence/class-window/r2/matrix-r2-new.tsv` (`2026-11-30T04:34:47Z`, `load1=6.18`) |
| Real-code suite (`matrix-realcode.tsv`) | 9 rows (`4` packages) | 2 Nodes (`v26.8.2`, `v22.23.5`, saved `u4/realcode-logs/`) | **18** | **18** | **0** | **0** | `.handoff/evidence/class-window/r2/matrix-realcode.tsv` (`2026-11-30T04:35:13Z`, `load1=7.48`) |
| **TOTAL** | **93 cases + 9 real-code rows** | -- | **475** | **475** | **0** | **0** | All logs share `proto=83274a68` |

**Real-code BSD awk wall times on `83274a68` (REPORTED, PRELIMINARY: host loaded, load1 `8.08` at the timing run and `~7.7` across the cw-r2 real-code steps (cw-r2 U1 doc nit); 1 run each; not re-timed on cw-r3, `.handoff/evidence/class-window/r2/C-realcode-timing.log`, `2026-11-30T04:35:44Z`, `load1=8.08`, decompressed logs in `mktemp -d`, `/usr/bin/time -p`):**
- `v22.23.5/LiteSignal` (`ReactiveNode`, 1 loc, `15,913,795` B): **`0.29s`** (`ONE 89`)
- `v26.8.2/LiteYggdrasil` (`SumSequence`, 2 locs, `12,508,575` B): **`0.51s`** (`ONE 84:41230-65080`)
- `v26.8.2/LiteFastBit32` (`FastBit1024`, 2 locs, `12,403,586` B): **`0.40s`** (`ONE 84:20200-37451`)

**Law-6 controls & 0-row guards (evidence: `C-law6-and-guards.log`, `law6-u2a-on-r1.tsv`, `law6-r2-on-r1.tsv`, `D-law6-probes-on-r1.log`):**
- `run-matrix.sh` on private copy of rejected round-1 prototype `c6a5cd42`:
  - `cases-u2a.tsv`: **exit `1`**, `rows=35 match=10 mismatch=25 wrong_verdict=25` (names all 25 U2A WRONG `ONE` cells of `u4/matrix-u2a.tsv`).
  - `cases-r2.tsv`: **exit `1`**, `rows=71 match=70 mismatch=1 wrong_verdict=1` (names `R2A5-two-v24-spans-one-group` wrongly reading `ONE`).
- `run-probes.sh` with `PROTO=<private copy of c6a5cd42>` on `v26.8.2`: **exit `1`**, **7 assertions FAILED (`19 ok`)** -- fails all 5 U2A attack rows (`U2A1`, `U2A2`, `U2A3`, `U2A4`, `U2A6` printing `ONE`), `R2A5-two-v24-one-group` (printing `ONE`), and `L09a-class-expr-anon` (unchecked span `ONE 83:47-70` vs `ONE 83`).
- `run-matrix.sh` 0-row guards: missing table -> **exit `3`**, empty table -> **exit `3`**, header-only (0-row) table -> **exit `3`**.

**Fresh-clone CI probe suite (`research/class-window/probes/run-probes.sh`, copied standalone to `mktemp -d` outside repo, under `quiet-lock.mjs run`):**
- `v26.8.2` (`V8 14.6.202.34-node.28`, `load1=7.13`, `2026-11-30T04:36:24Z`, `.handoff/evidence/class-window/r2/D-probes-v26.8.2.log`): **exit `0`**, `class-window probes (v26.8.2): 26 assertion(s) ok`.
- `v22.23.5` (`V8 12.4.254.21-node.57`, `load1=6.71`, `2026-11-30T04:36:44Z`, `.handoff/evidence/class-window/r2/D-probes-v22.23.5.log`): **exit `0`**, `class-window probes (v22.23.5): 26 assertion(s) ok`.
- `AWK=/usr/bin/awk --self-test` (`D-selftest-bsd-awk.log`): **exit `0`**, `class-window self-test: 42 ok`.
- Linux `gawk` / `mawk` / `uutils`: **UNVERIFIED** on this macOS host; ready to wire into `.github/workflows/research-capture.yml` in the 1.3.1 burst (matching `^class-window self-test: 42 ok$` and `^class-window probes \(v<major>\.[0-9]+\.[0-9]+\): 26 assertion\(s\) ok$`).

### 11.3 cw-r2 Mutant Kill Table (`41 / 41` KILLED: `38` decision flips + `3` reason-only (`MI1`, `MN4`, `MT9`); allowlist mutants `MA1`-`MA6` killed by synthetic self-test rows only; `0` SURVIVED, Revert Control Green)

Evidence log: `.handoff/evidence/class-window/r2/C-mutants.log` (`proto_sha=83274a68`, `2026-11-30T04:32:21Z`, `load1=5.69`, BSD `awk version 20200816`, pure bash+awk `research/class-window/probes/run-mutants.sh`, 0 node spawns, every edit count-checked `matches == 1`). Unmodified revert control passed `--self-test` (`42 ok`) + all 20 pinned saved/canned probes.

| Mutant | Area | Single-match edit | Killing probe / row | Result |
| --- | --- | --- | --- | --- |
| `MA1-inst-start(MI8)` | allowlist | relax inst `s == inst_first_s` to `>=` | `self-test` row 18 (`AMBIGUOUS` -> `ONE 10:0-52`) | **KILLED** |
| `MA2-inst-end` | allowlist | relax inst `e == inst_last_e` to `<=` | `self-test` row 19 (`AMBIGUOUS` -> `ONE 10:0-52`) | **KILLED** |
| `MA3-inst-dup` | allowlist | disable `n_inst > 1` guard | `canned_R2A5` (`AMBIGUOUS` -> `ONE 42:7-63`) | **KILLED** |
| `MA4a-stat-start` | allowlist | relax static `s == stat_first_s` to `>=` | `self-test` row 20 (`AMBIGUOUS` -> `ONE 10:0-59`) | **KILLED** |
| `MA4b-stat-end` | allowlist | relax static `e == stat_last_e` to `<=` | `self-test` row 21 (`AMBIGUOUS` -> `ONE 10:0-59`) | **KILLED** |
| `MA5-stat-dup` | allowlist | disable `n_stat > 1` guard | `self-test` row 23 (`AMBIGUOUS` -> `ONE 10:0-59`) | **KILLED** |
| `MA6-v22-noflds` | allowlist | allow `V22_INIT` on field-less class | `self-test` row 17 (`AMBIGUOUS` -> `ONE 11:0-41`) | **KILLED** |
| `MA7-fallback(MI9)` | allowlist | replace allowlist `fail_ambig` with `n_inst++` | `v26_U2A1` (`AMBIGUOUS` -> `ONE 83:7-102`) | **KILLED** |
| `MX-ncls0(B2)` | literal-B2 | weaken `n_ctor != 1` to `> 1` | `self-test` row 25 (`AMBIGUOUS` -> `ONE 10:0-35`) | **KILLED** |
| `MB3-csi-tie` | literal-B3 | disable `last_cc = 0` on `code-creation` | `self-test` row 26 (`S3`: `AMBIGUOUS` -> `ONE 10:0-52`) | **KILLED** |
| `MB3b-csi-conflict` | literal-B3 | disable conflicting 2nd CSI check | `self-test` row 28 (`AMBIGUOUS` -> `ONE 10:0-52`) | **KILLED** |
| `MB4-ss-dup` | literal-B4 | disable conflicting duplicate `script-source` check | `self-test` row 29 (`S5a`: `AMBIGUOUS` -> `ONE 10:0-17`) | **KILLED** |
| `MB5-chain-scope` | literal-B5 | evaluate RD outside chain + force `have_icc_target=1` | `self-test` row 7 (`S6b`: `NOT_CLASS_FIELDS` -> `CLASS_FIELDS`) | **KILLED** |
| `MB6-html-esm` | literal-B6 | allow `<!--` outside `.cjs` | `self-test` row 34 (`AMBIGUOUS` -> `ONE 12:16-33`) | **KILLED** |
| `MN1-one-loc-span` | nit-1 | print unchecked span on `n_locs == 1` | `v26_L09a` (`ONE 83` -> `ONE 83:47-70`) | **KILLED** |
| `MN2-uni-zs` | nit-2 | disable `UNI_ZS` `TOK_ERR` check | `self-test` row 35 (`\u3000`: `AMBIGUOUS` -> `ONE 12:0-17`) | **KILLED** |
| `MN3-vt-ws` | nit-3 | drop `\u000b` VT from `is_ws` | `self-test` row 36 (`\x0b`: `AMBIGUOUS` -> `ONE 12:0-17`) | **KILLED** |
| `MN4-map-create` | nit-4 | disable `map-create` ICC/chain clear | `self-test` row 10 (reason flip on stale state) | **KILLED** |
| `MN5-malformed-cc` | nit-5 | ignore malformed JS `code-creation` | `self-test` row 30 (`AMBIGUOUS` -> `ONE 10`) | **KILLED** |
| `MF1-key-sym` | fields | skip bare `symbol(hash <H>)` check | `v26_A16` (`NOT_CLASS_FIELDS` -> `CLASS_FIELDS`) | **KILLED** |
| `MF2-tomap-cfs` | fields | skip to-map `<Symbol: (class_fields_symbol)>` check | `v26_A02` (`NOT_CLASS_FIELDS` -> `CLASS_FIELDS`) | **KILLED** |
| `MF3-from-icc` | fields | skip from-map ICC check | `self-test` row 8 chain path (`NOT_CLASS_FIELDS` -> `CLASS_FIELDS`; 0 live kills) | **KILLED** |
| `MF4-from-nocfs` | fields | skip from-map lacks CFS check | `self-test` row 9 (`NOT_CLASS_FIELDS` -> `CLASS_FIELDS`) | **KILLED** |
| `MF5-mapmove` | fields | disable `map-move` ICC tracking | `self-test` row 6 (`CLASS_FIELDS` -> `NOT_CLASS_FIELDS`) | **KILLED** |
| `MI1-nscrs` | identity | skip `n_scrs != 1` check | `self-test` row 40 (reason flip; url mismatch defense-in-depth) | **KILLED** |
| `MI2-missing-csi` | identity | forge missing CSI with `10, 12, 17` | `self-test` row 26 (`AMBIGUOUS` -> `ONE 10:0-52`) | **KILLED** |
| `MI3-ncls` | identity | weaken `ncls != 1` to `ncls < 1` | `self-test` row 41 (`AMBIGUOUS` -> `ONE 21:21-38`; 0 live kills) | **KILLED** |
| `MI4-def-ctor` | identity | disable `DEF_CTOR` 0-length span match | `v26_L07` (`ONE 83:7-35` -> `AMBIGUOUS`) | **KILLED** |
| `MI5-exp-ctor` | identity | disable `EXP_CTOR` match | `v26_L01` (`ONE 83:7-63` -> `AMBIGUOUS`) | **KILLED** |
| `MI6-v22-init` | identity | disable `V22_INIT` match | `v22_L01` (`ONE 88:7-63` -> `AMBIGUOUS`) | **KILLED** |
| `MT1-hashbang` | tokenizer | disable `#!` skipper | `v26_T08` (`ONE 82:33-89` -> `AMBIGUOUS`) | **KILLED** |
| `MT2-line-comment` | tokenizer | disable `//` skipper | `v26_L16` (`ONE 82:107-159` -> `AMBIGUOUS`) | **KILLED** |
| `MT3-block-comment` | tokenizer | disable `/* */` skipper | `v26_T07` (`ONE 83:39-95` -> `AMBIGUOUS`) | **KILLED** |
| `MT4-html-comment` | tokenizer | disable CJS `<!--` skipper | `v26_T02` (`ONE 73:67-129` -> `AMBIGUOUS`) | **KILLED** |
| `MT5-string` | tokenizer | disable string skipper | `v26_T01` (`ONE 83:235-345` -> `AMBIGUOUS`) | **KILLED** |
| `MT6-template` | tokenizer | disable template skipper | `v26_T01` (`ONE 83:235-345` -> `AMBIGUOUS`) | **KILLED** |
| `MT7-regex` | tokenizer | disable regex skipper | `v26_T01` (`ONE 83:235-345` -> `AMBIGUOUS`) | **KILLED** |
| `MT8-brace-depth` | tokenizer | disable `{` depth increment | `v26_L01` (`ONE 83:7-63` -> `AMBIGUOUS`) | **KILLED** |
| `MT9-class-kw` | tokenizer | match `function` as `class` | `self-test` row 42 (allowlist defense-in-depth; reason flip) | **KILLED** |
| `MT10-ctor-kw` | tokenizer | disable `constructor(` check in `parse_class_body` | `v26_L01` (`ONE 83:7-63` -> `AMBIGUOUS`) | **KILLED** |
| `MT11-unesc-x2c` | unescape | disable `\xHH` unescape branch | `v26_L16` (`ONE 82:107-159` -> `AMBIGUOUS`) | **KILLED** |

### 11.4 Final Risk Disposition (R1 - R7)
- **R1 (unescape): CLOSED** -- `R1a`-`R1d` `20/20` full-line MATCH across 5 Nodes (`matrix-r1-65.tsv`), `R1c-crlf` decoded and SHA-256 verified at runtime (`D-probes-v26.8.2.log`, `D-probes-v22.23.5.log`), `MT11` killed live (`C-mutants.log`).
- **R2 (non-ASCII): CLOSED** -- `NA01`-`NA03` `15/15` full-line MATCH across 5 Nodes (`matrix-r1-65.tsv`), ASCII-escaped per `Q-CW2-NONASCII (a)` with byte-identical `decode.sh` round-trip (`NONASCII-RAW-SHA-r2.txt`; since cw-r3 also 5 raw rows of `CASES-SHA-r3.txt`) and live fresh-clone runs on `v26.8.2` & `v22.23.5`.
- **R3 (`V24_INIT` soundness): ~~CLOSED~~ STRUCK (cw-r3; RECHECK-cw-r2 blocker 1: a `/` desync moves the tokenizer's groups; status in Section 12.9)** -- `Q-CW-V24INIT (a)` positive allowlist passes `475/475` full-line cells (`0` WRONG-VERDICT), closes all 25 round-1 U2A failures (`35/35` MATCH in `matrix-u2a.tsv`), rejects all 7 new allowlist attacks (`31/31` in `matrix-r2-new.tsv`), accepts all 8 static/instance ordering permutations (`40/40` in `matrix-r2-new.tsv`), and kills all 8 allowlist mutants (`MA1`-`MA7` in `C-mutants.log`). On the 411 saved/canned identity cells, MA2/MA4a/MA4b/MA5 change no output and MA1 changes reasons only (the duplicate guard catches A19-A21/A24/A26/R2A2); no live case flips an allowlist verdict (U2 differential, 2026-11-30).
- **R4 (POSIX awk tokenizer surface & portability): OPEN (Linux CI UNVERIFIED) / CLOSED (macOS BSD awk)** -- `41/41` mutants killed, `0` false aliases, `0.29s-0.51s` (PRELIMINARY, load1 `8.08`, Section 11.2) on 12.4-15.9 MB real-code logs under macOS BSD `/usr/bin/awk`. Linux `gawk` / `mawk` / `uutils` remain **UNVERIFIED** on this host; `research/class-window/` is path-relative, zero-python, and ready to join `.github/workflows/research-capture.yml` in the 1.3.1 burst.
- **R5 (missing / forged `code-source-info`): CLOSED** -- `R5-missing-csi` (1 canned cell `ea941506`) + Blocker 3 per-`code-creation` CSI binding (`last_cc`) + self-test rows 26-28, 32 (`S3`, `S4`, conflict, missing CSI) + `MB3`/`MB3b`/`MI2` killed (`C-mutants.log`).
- **R6 (V8 span drift): CLOSED (mitigated)** -- identical span behaviour confirmed across V8 12.4 (`v22`), 13.6 (`v24`), 14.6 (`v26.3`/`v26.8`), and 15.6 (`v27-alpha`), including all 8 element orderings; any future V8 drift fails closed (`AMBIGUOUS`) and trips `mocks/shape-diff/class-instance-fields/` on CI.
- **R7 (evidence durability): CLOSED** -- tracked drop under `research/class-window/` (0 V8 logs, pure ASCII, fresh-clone verified); all saved matrices, new 5-Node logs, mutant logs, Law-6 logs, copy map, and pre-run SHA freeze stored under `.handoff/evidence/class-window/r2/`.

### 11.5 New Q-ids Forced by cw-r2 Probes
- **None.** Every legitimate class form (including all 6 permutations of static block / static field / instance field plus interleaved `I-S-I` and `I-B-I`) matched `Q-CW-V24INIT (a)` on all 5 Nodes with zero exceptions, and every attack failed closed with `0` wrong-verdict cells. None of the six ruled `Q-CW-*` questions or `Q-CW2-NONASCII (a)` are re-opened.

---

## 12. cw-r3 changes (2026-11-30; binding over Sections 1-11)

Where Section 12 and Sections 1-11 differ, Section 12 wins. The claims it falsifies are struck in place above (12.1).
All paths below are relative to the repo root; `E3` = `.handoff/evidence/class-window/r3/`, `E3B` = `E3/r3b/`,
`E3C` = `E3/r3c/`, `E3D` = `E3/r3d/`.

**cw-r3d (2026-11-30 22:33Z-, claude-opus-5-5, Q-CW-PREREAD3 (a) "Refuse digit-first").** Prototype `db98af95` ->
**`a5904f6f`** (pinned copy `E3D/protos/proto-r3d-a5904f6f.sh`; before-build `E3D/protos/proto-r3c-db98af95.sh`).
Change: `re_scan` returns -2 with TOK_ERR `digit-first regex flag <unit>` when the FIRST flag unit is an ASCII digit
(db98af95 :425-428 new); every caller refuses (step a, the RE route, the RE reading), so a NUM can no longer start
right after a regex close in the DIV reading while the RE reading holds flags. A digit after a first flag that is a
letter, `$` or `_` stays a flag (row 173). Self-test `173 ok` (`E3D/logs/LOG-selftest-r3d-run1.txt`, run 1); rows
172 (F-R3C-1) and 173 (near-miss) new, row 109's want changed (its source has digit-first flags `2a`; decision
unchanged, class `slash` -> `tokenizer`), all frozen first (`E3D/EXPECT-r3d-rows.tsv`, `E3D/CASES-SHA-r3d.txt`).
REASONS.tsv `9fbea496` -> `6dafe15b` (row F2, class `tokenizer`). Line map db98af95 -> a5904f6f: `:1-424` same,
`:425-428` new, `:425-693` +4, `:694` -> `:698-699`, `:695-1826` +5, `:1827` -> `:1832-1833`, `:1828-1979` +6,
`:1986-1996` new rows; line cites below stay d0eafe00 / db98af95 lines. F-R3C-1 is CLOSED (12.6); MA-st-mem is now
proven equivalent (12.7.4). Results 12.7 are the r3d re-runs.

**cw-r3c (2026-11-30 22:00Z-, claude-opus-5-5, Q-CW-PREREAD2 (a) "Flags = IdentifierPart").** Prototype `d0eafe00`
-> **`db98af95`** (pinned copy `E3C/protos/proto-r3c-db98af95.sh`; before-build `E3C/protos/proto-r3b-d0eafe00.sh`).
Changes: `re_scan` takes the flags with `is_id_part` (the identifier scan's predicate); a non-ASCII flag unit (a
logged backslash-u unit `is_id_part` accepts, or a raw high byte) cannot be classified exactly by this tokenizer, so
`re_scan` returns -2 with TOK_ERR `non-ASCII regex flag ...` and every caller refuses (step a no longer turns that
case into a division reading); F-C3-1 (dead `LT_T != "of"` conjunct dropped) and F-C3-2 (comment reworded:
"redundant; keeps the ruled condition visible"). A `\` after the flags ends them, as in the identifier scan (both
readings then lex it alike; V8 rejects it either way); the 12.11 option-(a) draft's `\` TOK_ERR is NOT built (the
ruling record and the r3c task text say "as the tokenizer treats IdentifierPart elsewhere"). Self-test `171 ok`
(`E3C/logs/LOG-selftest-r3c-run2.txt`); rows 167-171 new (`E3C/EXPECT-r3c-rows.tsv`, frozen first in
`E3C/CASES-SHA-r3c.txt`), row 109 rebuilt (amendment 1). REASONS.tsv `0be020c0` -> `9fbea496` (row F1, class
`tokenizer`). Line cites below stay d0eafe00 lines; on db98af95: `:1-404` same, `:405-419` +4, `:420` -> `:424-428`,
`:421-683` +8, `:684` -> `:692-695`, `:685-` +11. F-E1 is CLOSED (12.6); a narrower residual, F-R3C-1, keeps R3 OPEN
(12.6, 12.9, 12.11). Results 12.7 are the r3c re-runs.

**Provenance.**
- Builders: cw-r3 = a claude-opus-5-5 session with 4 claude-opus-5-5 coder subagents (A1, A2, B, C1), 18:54Z-19:50Z;
  cw-r3b continuation = claude-opus-5-5 orchestrator + coders, 20:46Z-23:19Z. Hand-back
  `.handoff/class-window-selfrun-r3/HANDBACK.md`; task text `.handoff/PROMPT-class-window-cw-r3-selfrun.md`
  (`639f74bb`). Main checkout, HEAD `052ea34` throughout; nothing committed.
- Prototype: `83274a68` (cw-r2) -> `3eec7af1` (r3, Phase B) -> **`d0eafe00`** (r3b, after Q-CW-RCNEWREF (a) /
  Q-CW-FB1 (b); `E3B/protos/proto-r3b-d0eafe00.sh` is the pinned copy). `bash -n` clean;
  `--self-test` prints `class-window self-test: 166 ok`, rc 0 (`E3B/logs/LOG-selftest-r3b-run3.txt`, `a0e8f985`,
  2026-11-30T21:06:29Z). Rows 1..166 are numbered once each (row map `E3B/SELFTEST-ROWS-r3b.tsv`, `84697547`).
- Reason classes: `research/class-window/cases/REASONS.tsv` (`0be020c0`). Cases: `cases/cases-r3.tsv`
  `b2c8205f` (r3) -> `16e2c1a6` (r3b amendment 3), `cases/r3/` (incl. `LAW6-PREDICT.tsv` `6fd5522d` -> `e5d930ca`).
- Freezes (expectations written before the first run of the prototype on them): `E3/CASES-SHA-r3.txt` (`ce3d865a`,
  386 entries = 381 on-disk case files + 5 raw non-ASCII / CR rows) and `E3B/CASES-SHA-r3b.txt` (`13279020`, the r3b
  self-test rows and amendments 1-3, each timestamped before the run it governs).
- Host: darwin-arm64, `/bin/bash 3.2.57(1)-release`, `/usr/bin/awk` (`awk version 20200816`). Linux gawk / mawk /
  uutils: **UNVERIFIED** (R4). Every classification number below is REPORTED and untimed; no timing is claimed by cw-r3.

**Rulings this section implements** (record: `RECHECK-cw-r2.md` section 5; text of the first seven also in the
task text section 2): Q-CW-SLASH (a), Q-CW-REASONPIN (a), Q-CW-SLASH2 (a), Q-CW-SLASH3 (a), Q-CW-SLASHCLOSE (a),
Q-CW-SLASHBRACKET (a), Q-CW-PREREAD (a), Q-CW3-BUILDER; then (2026-11-30 20:46Z, after the r3 stop)
Q-CW-RCNEWREF (a) "Division settles" and Q-CW-FB1 (b) "Regex settles", with the condition that each settle gets a
self-test row, a mutant and its own grammar argument here, and that FB1 (b)'s "operator punctuators" is a closed
list (12.5.3); then (2026-11-30 21:52Z, after r3b) Q-CW-PREREAD2 (a) "Flags = IdentifierPart" (cw-r3c, above);
then (2026-11-30 22:32Z, after r3c) Q-CW-PREREAD3 (a) "Refuse digit-first" (cw-r3d, above).
Still binding, not re-opened: Q-CW-V24INIT (a), Q-CW-OFFSETS (a), Q-CW-TOKENIZER (a), Q-CW-SCOPE (a),
Q-CW-T2-PRIVBRAND (a), Q-CW-SLOT (a), Q-CW2-NONASCII (a).

### 12.1 What in Sections 1-11 no longer stands (struck in place)
- Section 11.1 "Why group boundaries `[first_elem_start, last_elem_end]` cannot be forged": struck. The five
  arguments assume the tokenizer reads every `/` as V8 does. Replaced by 12.5 (the `/` decision) and 12.6 (the
  agreement-property argument).
- Section 11.4 R3 "CLOSED": struck; status in 12.9. The U2 differential sentence (N1) is appended there verbatim.
- Section 1 Rung 4 cell "Closed in cw-r2 Section 11": struck.
- Section 6 R3 row (cw-r2 status "CLOSED"): struck.
- Doc fixes in place: N1 (11.3 heading + 11.4 R3 sentence, verbatim from `REVIEW-U2-cw-r2.md`), N5 (row numbers,
  12.8), and the U1 doc nits (Section 7 "incorporates" claim, PRELIMINARY wall times, COPY-MAP omission, raw
  non-ASCII shas; 12.8).

### 12.2 Reason classes (Q-CW-REASONPIN (a); closed list, `cases/REASONS.tsv` `0be020c0` -> `9fbea496` -> `6dafe15b`)
Forward pointer: the list shipped in 1.3.1 is `cases/REASONS.tsv` `0cafa608` (cw-r3f fix round, line 1413 of this file).
REASONS.tsv holds 90 rows: R01-R71 (every reason 83274a68 can print, in check order, with the 83274a68 line that
prints it), P1-P4 (`tokenizer`, the r3 paren stack) and S1-S15 (`slash`). cw-r3c adds row F1 (`tokenizer`,
`js tokenizer failed: non-ASCII regex flag `, var; 91 rows, `9fbea496`); inside a reading the same text is wrapped by
S13 / S14 (`slash`). No 83274a68 / c6a5cd42 text starts with it (grep over the repo, r3c). cw-r3d adds row F2
(`tokenizer`, `js tokenizer failed: digit-first regex flag `, var; 92 rows, `6dafe15b`), wrapped the same way inside
a reading; no other pattern prefixes it and 83274a68 / c6a5cd42 hold no `digit-first` text (grep 0 / 0, r3d). A matcher classes a refusal by the
LONGEST REASONS.tsv pattern of the same decision that prefixes the reason (`{T}` = the case's target); no match =
UNMAPPED = a matrix error. Every TOK_ERR prints under `js tokenizer failed: ` (83274a68 :866 = d0eafe00 :1134), so
REASONS.tsv maps the full prefix `js tokenizer failed: <TOK_ERR text>`, one row per TOK_ERR text, and has no bare
`js tokenizer failed: ` row. A pin is the class of the FIRST check the case's source fails. Draft text:
`E3/A1/RESEARCH-classes-draft.txt` (`4dea0534`).

22 classes = 15 identity (decision `AMBIGUOUS`) + 7 fields (decision `NOT_CLASS_FIELDS`), in check order
(83274a68 lines):

| class | check line | prints | rows |
| --- | --- | --- | --- |
| `log` | :829 | LOG_ERR, first in log-line order (:750 :756 :771 :798 :808 :817) | R01-R06 |
| `no-location` | :830 | `no compiled location for target ` | R07 |
| `script-count` | :831 | `target <T> compiled across ` | R08 |
| `csi` | :845 :849 | `conflicting code-source-info spans for location ` / `missing code-source-info span for location ` | R09-R10 |
| `sid` | :853-:855 | `target locations span ` / `missing script-source for script id ` / `script-source url mismatch for sid ` | R11-R13 |
| `unescape` | :865 | `script-source unescape failed: ` + 6 texts (:266-:287) | R14-R19 |
| `tokenizer` | :866 | `js tokenizer failed: ` + 13 cw-r2 texts (:331-:513) and the r3 paren stack P1-P4 (`unmatched closing paren )`, `closer ) does not match the open frame`, `closer } does not match the open frame`, `unclosed paren at EOF`) | R20-R32, P1-P4 |
| `slash` | :866 | `js tokenizer failed: slash: ` + S1-S15 (12.5) | S1-S15 |
| `header` | :883 :888 | `malformed class header for ` / `unclosed class body for ` | R33-R34 |
| `class-count` | :897 | `found <n> class declarations named <T> (want 1)` | R35 |
| `body` | :900 | `class body parse failed: ` + 21 texts (:591-:720) | R36-R56 |
| `duplicate` | :922 :927 | `duplicate V24_INIT span for instance field group (` / `... static element group (` | R57-R58 |
| `allowlist` | :930 | `location <loc> span <s>..<e> not in class <T> allowlist (...)` | R59 |
| `ctor-count` | :934 | `want exactly 1 constructor location, got ` | R60 |
| `init-mix` | :935 :936 | `too many V22_INIT spans (` / `mixed V22_INIT and V24_INIT spans` | R61-R62 |
| `fields-log` | :132 | malformed `map-create` / `map-move` / `map` row | R63-R65 |
| `fields-no-icc` | :136 | `no init class constructor for target ` | R66 |
| `fields-key` | :140 / :113 | `key is not bare symbol(hash <H>): ` | R67 |
| `fields-to-map` | :140 / :115 | `to-map lacks <Symbol: (class_fields_symbol)> in map-details` | R68 |
| `fields-from-icc` | :140 / :117 | `from-map is not an init class constructor map` | R69 |
| `fields-from-cfs` | :140 / :119 | `from-map already carries class_fields_symbol or lacks map-details` | R70 |
| `fields-no-write` | :147 | `no ReplaceDescriptors write on target class constructor map chain` | R71 |

The 15 `slash` texts (S1-S15, each class `slash`; no other refusal maps to `slash`): S1 `LineTerminator between a
division token and /`; S2 `after }`; S3 `after statement-head )`; S4 `after ++`; S5 `after --`; S6 `after of`;
S7 `after .cjs await`; S8 `after .cjs yield`; S9 / S10 `in the DIV reading: ` / `in the RE reading: ` (a row-3
refusal met inside a reading); S11 `no resync on the line`; S12 `nested / in a window`; S13 / S14 `scan error in
the DIV reading: ` / `... RE reading: `; S15 `structure differs: K<n> at <offset>`.

### 12.3 Pins (A.3)
- 43 carried refusal rows pinned from SOURCE (cases.tsv 28, cases-u3.tsv 1, cases-u2a.tsv 7, cases-r2.tsv 7, and
  the same 43 `expect.txt` files): `allowlist` 30, `class-count` 4, `fields-key` 3, `fields-to-map` 2,
  `fields-from-icc` 1, `script-count` 1, `csi` 1, `duplicate` 1. Derivation `E3/A1/DERIVED-PINS.tsv` (`6f6a0998`).
- 0 findings: every pin equals the r2 saved-log class on all 207 r2 refusal cells. No decision token changed.
- Pin table `E3/PIN-TABLE.tsv` (`0e6a7b76`): A1's 86 old -> new rows plus the `decode.sh` row (N2).
- r3b re-pin (recorded deviation, 12.7.3): R3N1-R3N5 `AMBIGUOUS slash` -> source-derived `ONE {sid}:<s>-<e>`,
  `E3B/PIN-TABLE-r3b.tsv` (`626f6818`), frozen in `CASES-SHA-r3b.txt` amendment 3 before the final run.

### 12.4 New cases (A.4) and teeth
35 rows in `cases/cases-r3.tsv` under `cases/r3/` (31 live + 4 canned), captured on all 5 nodes under the lock with
the N3 flags (`E3/A2/capture-r3.sh` `a10d07cb`, 19:25:22Z-19:27:25Z, host QUIET load1 1.30 -> 1.25, one foreign
node at 9.4% CPU; 41 ok / 0 fail per node; every command verbatim in `E3/A2/capture-r3.log` `d40d7248`).

| rows | what | expect (r3b) | route (S id) |
| --- | --- | --- | --- |
| R3B1 | blocker-1 file, byte copy of `cw-r2-review/evidence/u3/b1-case` | `AMBIGUOUS slash` | S2 `after }` |
| R3B1c | canned `u2/canned.log` (1 cell; 83274a68 `ONE 42:14-157`) | `AMBIGUOUS slash` | S2 |
| R3B2, R3B2w, R3B2f, R3B2fa | `if (0) /=/` (and `while`, `for (;0;)`, `for await`) hides m's `}` and the D header | `AMBIGUOUS slash` | S3 |
| R3B3 | R3B1 minus the hidden instance field `x2` (resync by method m2) | `AMBIGUOUS slash` | S2 |
| R3S1c | canned `prompt-review/of.log` (83274a68 `ONE 42:14-157`) | `AMBIGUOUS slash` | S6 `after of` |
| R3S2pp, R3S2mm | `++/=/.lastIndex` / `--` route | `AMBIGUOUS slash` | S4 / S5 |
| R3S2of | `var of`; of.log source minus `x2` | `AMBIGUOUS slash` | S6 |
| R3S2aw, R3S2yd | .cjs `await / 1` / `yield / 1` (yield outside every class body hides the TARGET header) | `AMBIGUOUS slash` | S7 / S8 |
| R3S3c | canned `prompt-review/asi2.log` (83274a68 `ONE 42:14-151`) | `AMBIGUOUS slash` | S1 |
| R3S3 | `let z` + LF + `/[/*]/` in a method | `AMBIGUOUS slash` | S1 |
| R3K10c | canned `cw-r3-prompt/evidence/pp-moved.log` (83274a68 `ONE 42:14-66`) | `AMBIGUOUS slash` | S4; AGREE-ONLY: S15 K10 |
| R3X1-R3X4 | exact settles: `this.#n / 2`, `o.return / 1`, `o?.default / 2`, `class D extends /=/.constructor {}` | source `ONE` (83274a68 refuses `tokenizer`) | row 2 |
| R3L1-R3L7 | legit forms: `(a + b) / 2`; regex after `(`, `,`, `=`, `return`; `//` and `/*` after `}` / `)`; regex field initializer | source `ONE` | row 2 / step a / agreement |
| R3N1-R3N5 | forecast NEWREF forms: `k / 2; // c`, `(a / b) * (c / d)`, `f(x / 2) + g(y / 2)`, `f(/(a)/)`, `/'/.source` | r3: `AMBIGUOUS slash`; r3b: source `ONE` (re-pin, 12.3) | r3b: row 2 settles |
| R3T2, R3T4a, R3T4b | allowlist teeth (below) | `AMBIGUOUS allowlist` | -- |

`with` has no class-file route (sloppy only, and every class body is strict): covered by self-test row 56 only.

**Live r2 wrong verdict: BUILT (F-A2-3).** 83274a68 prints a WRONG `ONE` on live V8 logs, on v24.22.3, v26.3.1,
v26.8.2 and v27.0.0-alpha.0.1.0, for R3B3 (`ONE <sid>:14-168`, e.g. `B3 node_rc=0 err= | 83274a68 rc=0 ONE
89:14-168` on v24.22.3) and for 9 more rows: R3B2 / R3B2w / R3B2f / R3B2fa (`14-167`, `14-176`, `14-176`,
`14-236`), R3S2pp / R3S2mm (`14-182`), R3S2of (`14-168`), R3S2aw (`15-182`), R3S3 (`14-139`). v22.23.5 refuses them
(`allowlist`: V8 12.4 logs the whole-body V22_INIT span). Evidence: `E3/A2/explore/explore-1.log`,
`explore-1b.log`, `explore-2.log`. So the RECHECK-cw-r2 design finding is a live wrong verdict on 4 of 5 nodes, not
only a canned one. r3b reads `AMBIGUOUS slash` on all of them (12.7.1).

**Allowlist teeth (REVIEW-U2-cw-r2 differential).** Raw: `E3/A2/explore/mutants-explore.log` (0 node; the
run-mutants.sh MA2 / MA4a / MA4b / MA5 edits, count-checked).
- MA2 (inst end `==` -> `<=`): live killer **R3T2** (`x = this.of` + LF + a method; the tokenizer keeps the field
  open, `of` is in NO_EXPR_END, V8 inserts ASI). Decision flip on v24+: CTRL `AMBIGUOUS location lib.mjs:2:3 span
  19..30 not in class C allowlist (kw=7 body=15..83)` -> MA2 `ONE 83:7-83` (v26.8.2).
- MA4b (static end): live killer **R3T4b** (`static a = this.of` + LF + method). Decision flip on v24+:
  `... span 19..37 ...` -> `ONE 83:7-90` (v26.8.2).
- MA4a (static start): live killer **R3T4a** (`static C = () => 0` ending at `stat_last_e`): REASON-CLASS flip only,
  `allowlist` -> `duplicate` on v24+ and -> `init-mix` on v22 (no decision flip found).
- MA5 (`n_stat > 1` guard): **synthetic only: no live killer found.** Argument: MA5 changes a verdict only when two
  DISTINCT compiled locations of the target both equal `[stat_first_s, stat_last_e]`. A location is keyed by the
  code-creation name `<T> <url>:<line>:<col>` (d0eafe00 :1042-1050), and V8 derives `<line>:<col>` from the
  function's start position, which is also the code-source-info start. Two locations with the same start in one
  script therefore carry the same key and merge into ONE location (its two csi rows must then agree, or the csi
  conflict check :1112-1113 refuses `csi`); in two scripts, `script-count` refuses first. Only a hand-made log with
  two keys and one start reaches the guard: canned R2A5 (`ONE 42:7-63` under MA3) and self-test row 23. A finite
  set of saved logs proves no universal claim; this is an argument, not a proof.
- F-A2-1: the allowlist's group checks run only on V24_INIT logs (v24+); on v22 V8 logs the whole-body V22_INIT
  span, so R3T2 / R3T4b read `ONE` there. Settled (orchestrator, deviation 1): category `r3-teeth-v24`, compared on
  the 4 v24+ nodes; the v22 cells are captured and REPORTED (`ONE 88:7-83`, `ONE 88:7-90`), not counted.
- F-A2-2: the teeth rows print the same line on 83274a68 and r3 / r3b, so a Law-6 run cannot "name" them; they
  are must-MATCH rows in Law-6 (deviation 2). The task text's "every new teeth case named by Law-6" is NOT met.
- F-A2-4 (observation, fail-closed cost, not a wrong verdict): 83274a68's ASI heuristic refuses some valid
  programs, e.g. `x = this.of` + LF + a method, `x = function` + LF + `C() {}` (allowlist span 19..50 on v26.8.2;
  `E3/A2/explore/`). r3b keeps that heuristic unchanged.

**N3 re-capture.** Rule written before the capture (`E3/A2/N3-RULE.txt` `c8f29354`: multi-location ONE cases and
live attacks first) picked R2A1, R2L1, U2A1, N01, N04, L01, A01, T01, R2A2, R1a; captured on 5 nodes with the N3
flags (50 cells). 83274a68 old-flag vs new-flag: 0 decision changes, 0 class changes (`E3/A2/n3-compare.tsv`
`95ecd5d0`). r3b on the N3 logs: 50/50 MATCH (12.7.1).

### 12.5 The `/` decision as built (prototype d0eafe00)
Every token that starts with `/` other than `//` / `/*` (so `/` and `/=`) goes through `slash_route()` (:432-459),
called from the lexer's `/` branch (:678-701); `""` (undecided) goes to step a and then the agreement check
(`agree` / `ag_run`, :543-574). The previous significant token is `LT_K` / `LT_T` (kind, text), kept by `push_tok`
(:318-350) with comments and whitespace skipped; `NL_WS` / `NL_CM` record a LineTerminator in whitespace / inside a
`/* */` comment since that token. String, template and regex contents are never tokens; a template-closing `}` is a
`TPL_TAIL` token. One lexer `lex()` (:598-783) serves the main stream and both readings.

#### 12.5.1 Paren-keyword stack (Q-CW-SLASH (a))
One stack (`BSTACK` / `BHEAD`, `BTOP`) holds `(` (`P`), `{` (`B`) and `${` (`T`) frames: braces :725-748, parens
:750-766, `${` in `scan_tpl` :377-402. A `(` frame records the previous significant token when it is the unescaped,
non-member ID `if` / `while` / `for` / `with` (`HEAD_KW`, :190-192), or `await` directly after `for` (`for await`,
the `LT_FA` flag set in `push_tok`). `)` pops it and sets `LT_SH` (the popped frame carried a statement-head record).
`)` with no open frame (P1), `)` or `}` whose innermost frame is the other kind (P2 / P3), and a `(` still open at
EOF (P4, :592) -> TOK_ERR class `tokenizer`. Self-test rows 78-81; mutants MP-push, MP-pop, MP-record,
MP-kind-paren, MP-kind-brace, MP-eof and MK-if / MK-while / MK-for / MK-forawait / MK-with (rows 47, 51, 53-56,
79-81).

#### 12.5.2 FAST PATH (first matching row decides)
1. **Row 1, Q-CW-SLASH3 (a) "LineTerminator rule"** (:434): the previous token settles division (a PrivateIdentifier,
   a member name, or any token with cw-r2 `PREV_REGEX = 0`: an ID not in REGEX_KW, NUM, STR, TPL, REGEX, `)`, `]`,
   `++`, `--`) and a LineTerminator (is_nl: LF, CR, U+2028, U+2029) lies between it and the `/`, in whitespace or
   inside a `/* */` comment -> S1. With no LineTerminator ASI cannot apply. Rows 74-77 (accept 77 `x /* */ / 2`);
   mutants MS-r1-ws (row 75), MS-r1-cm (row 76). Deviation (HANDBACK 4(2)): row 1 applies the literal PREV_REGEX = 0
   rule, so `extends` + LF + `/x/` also refuses (stricter). ~~Deviation 4(4): U+2028 / U+2029 in code stay PUNC tokens
   as in 83274a68 (is_ws does not hold them), so a `/` after one is not row 1 and goes to the agreement check.~~
   Reversed by Q-CW-LSPS (a) (cw-r3e, 12.12): they are whitespace LineTerminators, so a `/` after one is row 1 (row 180).
2. **Row 2, exact settles (no refusal).** Each settle rests on one shared premise and a per-kind argument (12.5.3).
   In order: `#n` -> DIV; member name -> DIV; `extends` -> RE (Q-CW-SLASH2 (a)); then the division settles D1-D7
   (Q-CW-RCNEWREF (a)), written under `if (!NL_WS && !NL_CM)` (:442), the ruling's no-LineTerminator condition; the
   guard is redundant in every mode because row 1 returns first (F-C3-2, 12.7.4); then the regex settles R1-R10 after a PUNC in `RE_OPS` (Q-CW-FB1 (b), :449).
3. **Row 3, refuse, Q-CW-SLASH (a) / Q-CW-SLASH2 (a)** (:451-457): after a PUNC `}` (S2); after a `)` whose frame
   carried a statement-head record (S3); after `++` (S4) / `--` (S5); after the ID `of` (S6); in .cjs after the ID
   `await` (S7) / `yield` (S8). These are the contexts where BOTH readings can be grammatical. Refuse rows 46, 51,
   53-62; their allowed neighbours 47-50, 52, 63-64; route rows 115-119; mutants MS-r3-brace, MS-r3-head, MS-r3-pp, MS-r3-mm, MS-r3-of,
   MS-r3-await, MS-r3-yield, MS-cjs-await, MS-cjs-yield (rows 46, 51, 58-64).

#### 12.5.3 Row 2: the grammar argument for each settle (source: `E3B/SETTLE-ARGUMENTS.md`, `d5f45cd0`)
**Enumeration premise (Q-CW-D1LIST (a) "Keep, record and re-audit", ruled 2026-12-01; RECHECK-cw-r3 U2a N1).** D1
(DIV after any ID not in REGEX_KW) and D7 (DIV after a `)` whose `(` did not follow a HEAD_KW) skip the agreement
check on a LIST: their safety rests on the REGEX_KW / HEAD_KW enumerations covering the grammar (every keyword that
takes an operand before a `/`, every statement head before a `(`), NOT on the agreement property (12.6). Both lists
are grammar-closed for ES2025 (U2a found no gap); a future operand-taking contextual keyword would be settled DIV
silently. Every V8 major re-audits both lists (risk R8, 12.9). RE_OPS, the row-3 refusals and the digit-first refusal
are not denylists: anything unlisted goes to the agreement check or refuses.
**Shared premise** (the one step a already uses). The prototype places classes only in a script V8 compiled (a V8
log holds code-creation / code-source-info for the target only when the script parsed). An early SyntaxError
rejects the whole script (V8 parses or pre-parses all of it; a lazy function is pre-parsed for syntax). So at a `/`
where one reading leads to a SyntaxError, the script V8 compiled can only be the other reading: **the other
reading is a SyntaxError there, so it is no reading.** Where BOTH readings are SyntaxErrors the script never
compiled and either answer is moot. Grammar facts used (ECMA-262): a RegularExpressionLiteral is a
PrimaryExpression, which can only start where an expression or a statement may start; division (`/`, `/=`) is a
binary operator and needs a complete left operand directly before it; ASI (12.10.1) inserts a `;` before an
offending token only after a LineTerminator, before `}`, at the end of a do-while `)`, or at EOF -- row 1 refuses
every LineTerminator case, a regex literal is never `}`, and the do-while `)` carries the `while` record (row 3), so
in every settle below no `;` can be inserted before the `/`; grammar terminals cannot be spelled with Unicode
escapes (5.1.5), so an escaped keyword is an IdentifierName (or a reserved-word SyntaxError), never the keyword ~~(the
tokenizer splits `return`-style text into PUNC `\` + ID, so it never sees the keyword either)~~. cw-r3f: the struck
premise is FALSE -- the ID after the split can be exactly a keyword text (a braced escape before `extends` lexes to
the ID `extends` with no member flag; VERIFY-neon T2, 22 merges with T1). Since cw-r3f a backslash in code refuses
(FIX-3, Q-CW-IDESC (a), 12.13), so the tokenizer never meets an escaped word at all.

**r3 exact settles (Q-CW-SLASH2 (a)).**
- `#n` -> DIV: a PrivateIdentifier ends a MemberExpression (`this.#n`), or is a class element name (then `(`, `=`,
  `;`, `}` or a LineTerminator follows: a `/` is a SyntaxError in both readings, moot), or is the left side of
  `#n in o` (then `in` follows). After a complete MemberExpression a regex is a PrimaryExpression with no operator:
  SyntaxError. Accept rows 65, 69 (`this.#n / (a) / 2`); mutant MS-r2-priv (row 69).
- Member name (an IdentifierName right after `.` or `?.`) -> DIV: it completes a MemberExpression / OptionalChain,
  and a keyword there is only a name (`o.return / 1`, `o.of / 2`, `o.if(a) / 2`; no paren-keyword record: the
  head-keyword test needs `!LT_MEM`, :753). ~~A `.` that is part of `...` is not a member dot
  (push_tok checks the character before it, :321-322)~~ (cw-r3f: the look-behind also rejected the member `.` of
  `1..x`, VERIFY-neon T1). Since cw-r3f `...` is ONE PUNC token and the member flag is the token test "the previous
  token is PUNC `.`" (FIX-2, 12.13); a PUNC `.` right after a NUM refuses (FIX-1). In `[...typeof /x/]` the `/`
  follows `typeof` and goes to the agreement check. `?.` is lexed `?` `.`, so the `.` sets the flag; `a?.5:b`
  lexes `.5` as NUM, no member dot.
  Accept rows 66, 67, 70; near-miss rows 71-72; mutants MS-r2-member (row 70), MS-r2-dots (row 72).
- `extends` -> RE: ClassHeritage is `extends LeftHandSideExpression`; a `/` as division has no left operand:
  SyntaxError. (A member `.extends` is settled DIV first; an escaped `extends` is no keyword.) Accept rows 68, 73;
  mutant MS-r2-extends (row 73).

**Division settles D1-D7 (Q-CW-RCNEWREF (a); all written under the no-LineTerminator guard :442, which row 1 makes redundant, F-C3-2).** Each previous token
ENDS a complete expression (or is a construct a `/` cannot follow in either reading), so the RE reading puts a
PrimaryExpression right after an expression with no operator and no possible ASI: SyntaxError.
- **D1** an ID not in REGEX_KW (`extends` and member names are settled earlier; `of` is in REGEX_KW, so the
  code's extra conjunct `LT_T != "of"` at :443 is dead code, F-C3-1). REGEX_KW (:175-176) =
  `return throw case in of typeof void delete new yield await instanceof else do export default`: every keyword
  after which an expression operand or a statement may start. The rest: an IdentifierReference, `this`, `super`,
  `null`, `true`, `false` is a complete expression. `let`, `async`, `get`, `set`, `static`, `using`, `from`, `as`
  are IdentifierReferences in sloppy code (complete); as keywords they need a binding, `function` / `(` / an
  identifier, a property name / `{` / `*`, a string, or an identifier -- never a `/`, so the RE reading is a
  SyntaxError either way. `if while for with switch catch function class try finally var const break continue
  debugger import enum`: the next token is `(`, `{`, `*`, an identifier, `;`, `.`, a string or a pattern -- never a
  regex literal: both readings are SyntaxErrors (moot). An escaped word is an IdentifierName or a SyntaxError, so
  division is the only reading. `of` gets no division settle because REGEX_KW holds it (not by a test of its own), and row 3 then refuses it
  (`for (x of /re/)` is legal); `yield` / `await` are in
  REGEX_KW (operators in a generator / async function / module; their .cjs identifier forms are row 3). .cjs vs ESM
  changes no D1 case. Accept row 120 (+ 127 .cjs `let`, 128 `async`, 129 .cjs `static`); near-miss rows 130
  (`typeof`), 131 (ESM `await`), 132 (`yield` in a generator) reach the agreement check and refuse; 60 / 116 (`of`,
  row 3); 74 / 75 (row 1). Mutants MS-r2d-id (row 120), MS-r2d-kw (rows 130-132), MS-r2d-of (proven EQUIVALENT,
  KILL-TABLE E1: `of` is in REGEX_KW, so dropping the `LT_T != "of"` conjunct changes no input; F-C3-1).
- **D2** NUM: a NumericLiteral is complete; an IdentifierStart or digit may not follow it directly~~, and the
  tokenizer's greedy `[0-9A-Za-z_.]` NUM scan (:717-724) ends only at a character that is no part of it~~ (cw-r3f:
  FALSE -- the greedy scan swallowed the member `.` of `1..x`, `1.0.x`, `.5.x`, `1n.x`, `1e0.x` and the `0.` of
  `1e+0.x`, VERIFY-neon T1). Since cw-r3f the NUM token is an exact ES2025 NumericLiteral; an IdentifierStart, digit
  or backslash right after it refuses, and so does a PUNC `.` right after a NUM (FIX-1, Q-CW-NUMDOT (a), 12.13).
  Accept 121, near-miss 133 (LF -> row 1); mutant MS-r2d-num (row 121).
- **D3** STR: a StringLiteral is complete (a directive-prologue string with no `;` and no LineTerminator is no
  exception). Accept 122, near-miss 134; MS-r2d-str (row 122).
- **D4** template tail (token kind `TPL`: the closing backquote of a NoSubstitutionTemplate or a TemplateTail; the
  `${` head is `TPL_HEAD` and is NOT settled): a complete TemplateLiteral / tagged template. Accept 123, near-miss
  135, and 139 (`${ /` reaches the check); MS-r2d-tpl (row 123).
- **D5** REGEX: a RegularExpressionLiteral is complete (`/a/ /b/` is a SyntaxError; `/a/ / 2` is division). Accept
  124, near-miss 136; MS-r2d-regex (row 124).
- **D6** `]`: ends a MemberExpression, an ArrayLiteral or a computed class / object key. After the first two the
  left operand is complete; after a computed key the next token must be `(`, `=`, `;`, `}` or a LineTerminator, so
  both readings are SyntaxErrors (moot). Accept 125, near-miss 137; MS-r2d-rbrk (row 125).
- **D7** `)` whose frame has NO statement-head record: the `(` followed something other than `if` / `while` / `for`
  / `with` / `for await` (unescaped, not a member name). The `)` then ends a ParenthesizedExpression, an Arguments
  list, or a parameter list / `catch (e)` / `switch (e)` head. The first two are complete expressions; after the
  last the next token is `=>` or `{`, never `/` in either reading (moot). The only constructs whose `)` may be
  followed by a Statement that starts with a regex are the statement heads, which carry the record (row 3); the
  do-while `)` carries the `while` record too. Accept 126, near-miss 138 (LF -> row 1), 51-57 / 119
  (statement-head `)`, row 3); mutants MS-r2d-rpar (row 126), MS-r2d-rparsh (rows 51-57, 119).
- The no-LineTerminator guard itself: mutant MS-r2d-guard is proven EQUIVALENT (KILL-TABLE E2: every token it guards
  has PREV_REGEX = 0, so row 1 has already returned whenever a LineTerminator is present). It keeps the ruled
  condition visible on the settle and does nothing else. **F-C3-2:** the prototype comment at d0eafe00:439-441
  (and `CASES-SHA-r3b.txt` amendment 2) says the guard stops the AGREE-ONLY control from turning a row-1 route into
  a division settle. That is wrong: under CTRL-AGREE-ONLY row 1 still `return`s (`sl_refuse` gives `""`), so row 2
  is never reached; guard-off stacked on AGREE-ONLY is identical to AGREE-ONLY alone (0 of 166 rows differ;
  `E3B/C3/AGREE-ONLY.md` section 3). Comment only, no wrong verdict; left for the review, d0eafe00 unchanged.
- Excluded on purpose (both readings can be grammatical): `}` (an object-literal end takes a division, a block end
  starts a statement that may be a regex: row 3); `++` / `--` (postfix takes a division, prefix a regex with a
  member tail, `++/re/.lastIndex`: row 3); `of` (`for (x of /re/)`: row 3); member name / `#n` (already DIV);
  `extends` (already RE).

**Regex settles R1-R10 (Q-CW-FB1 (b)).** The previous token is a PUNC in `RE_OPS`, the CLOSED list (`init_tables`, called from BEGIN,
:177-180):

`=`  `(`  `,`  `=>`  `==`  `!=`  `<=`  `>=`  `<`  `>`  `+`  `-`  `*`  `%`  `&`  `|`  `^`  `!`  `~`  `?`  `:`

(21 tokens.) The tokenizer emits only `=> ++ -- == != <= >=` as 2-character PUNC tokens; every longer operator
arrives as its pieces (`===` = `==` `=`; `>>>=` = `>` `>` `>=`; `&&` = `&` `&`; `??` = `?` `?`; `**` = `*` `*`; `+=`
= `+` `=`). Each listed token is the LAST piece of an operator (or the whole punctuator), so the token before the `/`
is an operator that still needs its right operand, or an opening punctuator that starts an expression list. No
token in RE_OPS can END an expression, so the DIV reading (`/` or `/=` as a binary operator) has no left operand:
SyntaxError. A LineTerminator in between changes nothing (ASI only inserts before an offending token; the regex is
not offending), so row 1 does not apply (all have PREV_REGEX = 1) and row 161 (`x =` + LF + `/(c)/`) accepts.
- **R1** `=` (assignment, initializer, default value, field initializer; also the last piece of `==` `===` `!==`
  `+=` ... `>>>=` `&&=` `??=`): an AssignmentExpression follows. Row 140; mutant MS-r2r-op01.
- **R2** `(`: a call's Arguments, a ParenthesizedExpression, a statement head's expression, or a parameter list (a
  `/` there is a SyntaxError in both readings: moot). Row 141; MS-r2r-op02.
- **R3** `,`: the next list element / argument / declaration / sequence operand (or an elision). Row 142; op03.
- **R4** `=>`: the ConciseBody (an AssignmentExpression or `{`). Row 143; op04.
- **R5** `==` `!=` `<=` `>=` `<` `>`: relational / equality operators (also the last pieces of `===` `!==` `<<` `>>`
  `>>>`). `<!--` and a line-start `-->` are comments (.cjs) or refused (ESM) before a PUNC token exists; a mid-line
  `-->` is `--` `>` (row 3 keeps `--`; `>` then needs an operand). Rows 144-149; op05-op10.
- **R6** `+` `-` `*` `%`: binary or unary operators (`**`, `*=`), or `yield*`'s `*`, or a generator `*` (then a
  name or `(` follows: moot). `++` / `--` are separate tokens and NOT in RE_OPS. Rows 150-153; op11-op14.
- **R7** `&` `|` `^`: bitwise / logical (`&&` `||`) / compound-assignment pieces. Rows 154-156; op15-op17.
- **R8** `!` `~`: unary operators. Rows 157-158; op18-op19.
- **R9** `?`: the conditional operator or the last piece of `??`; `?.` is split into `?` `.`, so a `/` after it
  follows `.` (member settle), not `?`. Row 159; op20.
- **R10** `:`: conditional alternative, property value, label, `case` / `default` clause: an expression or a
  Statement follows; nothing ends with `:`. Row 160; op21.
- Whole route: mutant MS-r2r-route (rows 140-161, 166, 33). Row 166 = the F-B1 shape `const r=/class C {}/;` in
  ESM; carried row 33 (.cjs decoy) reads ONE again with no re-pin (12.7.2).
- **NOT in RE_OPS** (closed list, so they stay with rows 1 / 3 or go to the agreement check): `)` `]` (D6 / D7),
  `}` and `++` / `--` (row 3), `.` (and `...`, `?.`), `;`, `{`, `[`, `/`, `@`, `#`, `\`, ~~a PUNC U+2028 / U+2029~~ (cw-r3e: no longer tokens, Q-CW-LSPS (a)), and
  `${` (TPL_HEAD). Near-miss rows 162 (`[`), 163 (`;`), 164 (`/`), 165 (`{`) reach the agreement check, which
  refuses `/(c)/` there.
- **Observation (not a Q-id; no probe forces one):** `;` `{` `[` `...` `${` and the REGEX_KW IDs are also
  regex-only contexts in the grammar, but they are outside the ruled list ("= ( , and operator punctuators"); `/`
  is an operator kept out so the DIV reading's own `/` and step b keep their r3 behaviour. After them the
  agreement check still runs (its NEWREF cost on these forms is 0 in every corpus, 12.7.1; the near-miss rows show
  a regex holding `(` refuses there).

#### 12.5.4 AGREEMENT CHECK (Q-CW-SLASHCLOSE (a), with K10 from Q-CW-SLASHBRACKET (a)) for every other `/`
Terms. `p` = the offset of the `/`. LINE = from p to the first LineTerminator (is_nl) after p, or EOF (`line_end`,
:425-428). READING = a copy of the tokenizer state at p, advanced token by token by `lex(1)` into a private token
list (`rd_push`, :354-370); nothing reaches TK_* before the check ends. Reading DIV lexes p as PUNC `/`; reading
RE lexes p as a regex literal (`re_scan`, :405-422, plus flags). Both run on a LINE-bounded copy of the input
(`ULEN = RD_LIM`).

STRUCTURE EVENTS (kind + start offset; `ev_add` :371-374): K1 the ID `class`; K2 `{` and `${` (at the `$`); K3 a
PUNC `}` and a template-closing `}`; K4 `(`; K5 `)`; K6 `;`; K7 a comment open (`//`, `/*`, and in .cjs `<!--` and
a line-start `-->`; recorded where `lex` scans it, :616-650); K8 a string open; K9 a template open (a backquote,
:670-675); K10 a `]` after which the reading's bracket balance since p is below 0 and below every earlier value (it
closes a `[` opened before p). K6 and K10 are beyond the ruled structure-token list (scope notes, task text
section 2: stricter than the ruling, never looser).

STATE of a reading (`st_save` / `st_load`, :467-484): position; the whole frame stack (kinds and `(` head records);
bracket balance since p (BAL, may go negative; BMIN for K10); last significant token (kind, text, start, end); its
member-name flag; for a `)`, the popped-frame statement-head record; for `await`, the `for`-before-it flag; the
gap flags. The main lexer resumes with all of it.

Steps (in `lex`'s `/` branch :678-701 and `ag_run` :549-574):
- **a. RE pre-check** (:684): if the regex scan from p does not close before the end of the LINE, there is no RE
  reading (a regex literal cannot hold a LineTerminator, so V8 rejects that reading): settle division; no window,
  no refusal. Row 102; mutant MA-stepa.
- **b. Lockstep** (:567-571): always advance the reading whose last token ends at the smaller offset (both on a
  tie). Inside a reading, a further `/` is decided by the FAST PATH and step a only; one that would need its own
  check -> S12 (:686). Windows never nest. Row 104; mutant MA-nested.
- **c. RESYNC** (`rd_resync`, :487-496): both readings just emitted a token with the same kind, text, start and
  end, and their STATEs are equal (position, frame stack, bracket balance, last token, member flag, popped-`)`
  record, `for`-before-`await` flag; depth and PREV_REGEX follow from the frame stack and the last token; the gap
  flags are 0 right after a token). The WINDOW is [p, end of that token). Mutants MA-st-stack, MA-st-bal,
  MA-st-last, MA-st-mem, MA-st-sh, MA-st-fa (rows 107-111).
- **d. Refuse (S11 / S12 / S13 / S14 / S9 / S10)** when, before RESYNC, either reading reaches the end of the LINE
  (in code, or inside a comment, string, template or regex) or EOF (S11), meets a scan error (S13 / S14: "scan error
  in the <DIV|RE> reading: <TOK_ERR text>"), a nested `/` (S12), or a row-3 refusal (S9 / S10, prefixed `in the
  <DIV|RE> reading:`). Rows 103, 105, 106, 110, 111; mutants MA-line (row 103), MA-scanerr (row 105).
- **e. AGREE** (`ag_events`, :518-529): compare the two readings' STRUCTURE EVENTS K1-K10 inside the WINDOW: the
  same count, and the same kind and start offset at each index. Equal -> accept; else S15 `structure differs:
  K<n> at <offset>` (the smaller of the two offsets at the first differing index). AGREE-ACCEPT rows 82-91 (K1-K10;
  K1-K6, K8-K10 use the RESYNC token as the event and say so), DISAGREE-REFUSE rows 92-101; mutants MA-K1 ... MA-K10
  (rows 92-101; MA-K10's killer is row 101, `[in/2]=[[1]/ 3];` in a class body).
- **f. Take** (`ag_take`, :532-540): the main stream takes the reading cw-r2 would have chosen at p (PREV_REGEX 1 ->
  RE, 0 -> DIV), so the `/` at p tokenizes as on 83274a68, and resumes at the WINDOW end in that reading's STATE.
  After r3b every agreement entry has PREV_REGEX = 1 (`SETTLE-ARGUMENTS.md` section 3: every PREV_REGEX = 0 token is
  settled by D1-D7 or refused by rows 1 / 3), so step f always takes RE, and mutant MA-stepf flips every accepted
  window to DIV. Step f's reading choice is argued equivalent by 12.6 (iii) instead of killed; rows 112-114 (and,
  since r3c, 167-168) are its run evidence (12.6). F-E1 (12.6) was a canned window where the flip changed the result;
  on db98af95 it does not (row 167), but F-R3C-1 (12.6, digit-first flags) still does. On a5904f6f (cw-r3d) the
  F-R3C-1 source refuses at step a before any window opens (row 172), so the flip cannot reach it.

Since r3b, the agreement check runs only after a REGEX_KW ID, `;` `{` `[` `.` `/` `@` `#` `\`, `${`, and at the start of input
(cw-r3e, Q-CW-LSPS (a): U+2028 / U+2029 are whitespace LineTerminators; before, a PUNC U+2028 / U+2029 was in this list).

### 12.6 The agreement property (why a `/` can no longer move a class or a group boundary)
This argues the PROPERTY, not per-kind settles; the per-kind settles of 12.5.3 enter only through (i).
- **(i) At an undecided `/`, V8 reads exactly DIV or RE.** A `/` that is not `//` / `/*` is either the punctuator
  `/` / `/=` or the start of a RegularExpressionLiteral; the literal's extent is lexical (it ends at the first
  unescaped `/` outside a class, `[` ... first `]`; the body never holds a LineTerminator; flags are checked
  after), which is what `re_scan` implements (:405-422; a `\` before a LineTerminator is an unclosed escape at the
  LINE bound). ~~One lexical difference: `re_scan` takes the flags as `[a-zA-Z]*`, V8 as IdentifierPartChar*~~
  (d0eafe00; F-E1). Since r3c (Q-CW-PREREAD2 (a)) `re_scan` takes the flags as `is_id_part` units, as V8 does for
  ASCII; a non-ASCII flag unit is refused (-2, TOK_ERR), because this tokenizer cannot decide ID_Continue exactly.
  Every flag outside `dgimsuyv` is an early SyntaxError in V8 (RegularExpressionFlags), so V8's RE reading equals
  the tokenizer's whenever V8's is valid. Step a is exact: no RE reading exists when the literal cannot close on the LINE. Every further `/` in
  a reading is decided by an exact fast-path row (rows 1 and 3 refuse; row 2's settles are exact by 12.5.3) or by
  step a, and one that would need its own check refuses (S12). So each reading is fully determined, and V8's
  reading is one of the two.
- **(ii) After RESYNC the two readings are identical.** At RESYNC the position, the last token and every STATE part
  that the lexer reads are equal (12.5.4 c), so both readings lex every later character the same way; the main
  lexer resumes from that common STATE.
- **(iii) Every read that places a class, an element or group boundary, or a depth change is covered.** Lemma: from
  the first token both readings emit with the same kind, text, start and end (the first COMMON token), the readings
  emit the same tokens until RESYNC or a refusal. Reason: the next token depends only on the position (equal), the
  last token's kind / text (equal; so PREV_REGEX is equal), the frame KINDS (equal at every common token of an
  accepted window: every frame push / pop is a K2-K5 event, compared in step e; one offset gives one frame kind, because K2 places `${` at the `$` offset and `{` at the `{`
  offset, U2a N3), the gap flags (0 after a token),
  and parts that can differ -- the member flag (only at a `/`: one reading settles DIV, the other settles DIV by D1,
  or reaches step a (DIV) or a nested check (S12)), the popped-`)` record and the head records (only at a `/` right after the
  `)`: row 3 refuses in one reading, D7 settles DIV in the other), and the `for`-before-`await` flag (it changes only the record of the next `(`,
  then the same row-3 case). Tokens BEFORE the first common token ("private" tokens) hold no K1-K9 event token (a `;`
  `(` `)` `{` `}` or `class` at the same offset in both readings IS a common token, and a string / template /
  comment open must match), so they are IDs, NUMs, REGEXes and PUNCs other than those, `[` / `]` included. With that, each 83274a68 read (d0eafe00
  line = 83274a68 line + 268 in the class-body parser and the header scan) falls in one bin:
  - STRUCTURE EVENTS: the `class` keyword of the header scan (:872 / :1140) is K1; `{` / `}` in the header scan
    (:872-896) and in `skip_brace` (:806-813) are K2 / K3, and their TK_D depth follows from the frame kinds (equal
    at each event); `;` at :689 / :957 and :579 / :847 is K6; `(` / `)` at :697-698 / :965-966 and in
    `skip_balanced` (:525-536 / :793-804) are K4 / K5; a comment / string / template open that would hide or
    reveal any of these is K7 / K8 / K9.
  - STATE: `[` / `]` at :699-700 / :967-968, the computed-key end (`skip_balanced` via `parse_prop_name` :549 /
    :817) and the header scan's `bd`: a private `[` or `]` lies before the first common token, so its net count there is the
    BAL difference at the first common token, which the lemma keeps constant until RESYNC, where it must be 0; a private
    `]` that closes a `[` opened before p is K10. TK_D (block depth) follows from the frame stack.
  - At or after the first common token (the two token lists are equal there, Q-CW-SLASHBRACKET (a)): the
    header's `TK_T[t + 1] == <T>` and the token after `class`, every element start after a common `;` / `}`
    (parse_prop_name :549 / :817, the `static` / `async` / `get` / `set` / `*` tests :579-650 / :847-918), the
    method / field split (`(` / `=` at :656 / :924, :672 / :940), and the uninitialized-field tail :715-720 /
    :983-988.
  - The ASI check :679-688 / :947-956 reads `has_nl_between(p - 1, p)`. A WINDOW holds no LineTerminator, so it can
    fire only at the token at p (a LineTerminator before p lies outside the WINDOW; :680-681 then read the token at
    p, which is the same-result bin below: kind never ID / PRIV / STR / NUM, so the test is false in both readings)
    or after the RESYNC token.
  - **Same-result bin (Q-CW-PREREAD (a)): reads that give one result in both readings of every accepted WINDOW.**
    1. The group end `TK_E[p - 1]` before a common `;` / `}` (:691 / :959, :705 / :973): one past the last code
       character before that `;` / `}` in both readings (DIV's last token ends there, and RE's regex token ends at
       its close, which is the same character when the `;` is common). Self-test row 112 `x = in/ b /i;` in a class
       body (RESYNC at the `;`; the field ends at the end of DIV's ID `i` = the end of RE's REGEX): `ONE 32:0-26` in
       both.
    2. The token at p read as an element start, after a name, or in an initializer (:579-652 / :847-920, :656 /
       :924, :672 / :940, :689-700 / :957-968, :715-720 / :983-988): TK_T is `/` in both readings (PUNC `/` in DIV;
       `push_tok("REGEX", "/", ...)`, :452 / :697 and :564, in RE), and its kind is never ID / PRIV / STR / NUM, so
       every test above gives the same branch. Row 113 `/a/i;` as a class element: both refuse `class body parse
       failed: unexpected class element token /` (:651-652 / :919-920).
    3. The token before a K1 that is the first common token (:872 / :1140, `TK_T[t - 1] != "."`): the ruled
       reason is that it "ends at the RE literal's close in both readings and so is never `.`". Row 114
       `in/ b/ class C {...}` (RESYNC at `class`): `ONE 34:7-24` in both. **This reason does not hold in general:
       finding F-E1 below.** r3c reason (Q-CW-PREREAD2 (a)): the RE literal now ends at the first unit after the
       close that is not IdentifierPart; in the DIV reading the token that starts after the close `/` is an ID
       read with the same `is_id_part` predicate (an IdentifierStart flag) and ends at that same unit, or the two
       readings meet at that unit (empty flags). So the token before a first-common K1 is the same token in both
       readings -- EXCEPT when the first flag unit is a digit: the DIV reading then scans a NUM over
       `[0-9A-Za-z_.]`, which also covers a `.` after the flags (F-R3C-1 below). Rows 167 (`in/x/a1.`) and 168
       (`in/x/$_.`) read one result under MA-stepf (12.7.4).
       r3d reason (Q-CW-PREREAD3 (a)): a digit as the FIRST flag unit now refuses in `re_scan` (-2, TOK_ERR
       `digit-first regex flag <unit>`, REASONS F2) at every caller, so no accepted window has one. The remaining
       first-flag classes give equal ends: a letter, `$` or `_` starts an ID in the DIV reading read with the same
       `is_id_part` predicate (a digit AFTER such a first flag stays inside both tokens: row 173, `x = a in/c/a1;`
       -> `ONE 30:0-17`); a backslash-u unit or a raw high byte refuses (r3c); any other unit is no flag, so the RE
       literal ends at its close `/` exactly where the DIV reading's `/` punctuator ends, and both readings lex the
       next unit from the same offset. Rows 172 (`in/x/1a.`, the F-R3C-1 source) and 173 are named on MA-stepf
       (12.7.4). Scratch probe (0 node; `E3D/probe-flags/run-probe.sh`, logs `probe-db98af95.log`,
       `probe-a5904f6f.log`): 14 tails after `in/x/` on the row-167 log rows (`1a.` `a1.` `$1.` `_1.` `$_.` `a.1`
       `#a.` `.5 ` ` .a` backslash-`a.` `//.` `/*.` `Ab.` `z9z`), each run on the build and on the build + MA-stepf:
       on db98af95 only `1a.` differs between the two (`AMBIGUOUS found 0 ...` vs `ONE 34:9-26`); on a5904f6f all
       14 read SAME (`1a.` -> `AMBIGUOUS js tokenizer failed: digit-first regex flag 1` on both); `//.` / `/*.` (no
       flag: the DIV reading opens a comment at the close `/`) refuse on both builds (`slash: no resync on the
       line`).
    Evidence: under mutant MA-stepf (step f flipped; after r3b every accepted window then runs in DIV, unmutated
    in RE) rows 112-114 read exactly as unmutated, and no other row changed (r3: `E3/B/LOG-B-stepf-agreeonly.txt`;
    r3b C.3 on d0eafe00: rows 112 / 113 / 114 read `ONE 32:0-26`, `AMBIGUOUS class body parse failed: unexpected
    class element token /`, `ONE 34:7-24` as unmutated, and 0 of 166 self-test rows and 0 of 67 case cells change,
    `E3B/C3/KILL-TABLE.md` "MA-stepf", `E3B/C3/logs/C3-mutants.log` line 920). That spec set holds no F-E1 shape,
    so its 0 changes do not refute F-E1.
  - **FINDING F-E1 (Phase E, 2026-11-30T21:31Z): CLOSED by Q-CW-PREREAD2 (a) in r3c.** On db98af95 the canned case
    below reads `AMBIGUOUS found 0 class declarations named C (want 1)` on the unmutated build AND under MA-stepf
    (`E3C/F-R3C-1/repro.log` `01549726`; self-test row 167, MA-stepf named; mutant MS-r3c-flags, flags back to
    `[a-zA-Z]`, is KILLED-DECISION by row 167, 12.7.4). Original text: Read 3 gives DIFFERENT results in the two
    readings of an accepted window. Source `in/x/a1. class C { x = 1; }`: RE reading = REGEX `/x/a` (re_scan stops
    the flags at the digit), NUM `1.` (text `0`), `class`; DIV reading = `/`, `x`, `/` (D1 division), ID `a1`, `.`,
    `class` (member flag 1). `class` is the first common token (K1 at 9 in both); the member flags differ, so RESYNC
    is at `C`; K1 is the only event in both: accepted. Step f takes RE, whose token before `class` is not `.`, so
    the header is found; in DIV it is `.` and no header exists. Canned case (0 node; prototype d0eafe00 and a
    private copy with the MA-stepf edit `return ag_take(SF_PR ? 2 : 1)` -> `... ? 1 : 2`, 1 match; host load1
    2.44; scratch copy, not saved in the drop):
    ```text
    script-source,34,file:///w/b3.mjs,in/x/a1. class C { x = 1; }
    code-creation,JS,10,100,0x1000,30,C file:///w/b3.mjs:1:10,0x9001,~
    code-source-info,0x1000,34,9,9,C0O9
    code-creation,JS,10,110,0x2000,40,C file:///w/b3.mjs:1:20,0x9002,~
    code-source-info,0x2000,34,19,24,C0O19
    ```
    d0eafe00: `ONE 34:9-26`, rc 0. MA-stepf: `AMBIGUOUS found 0 class declarations named C (want 1)`, rc 1. Control
    `in/x/ b. class C { x = 1; }` (same log rows, url `b3c.mjs`): `AMBIGUOUS found 0 class declarations named C
    (want 1)` on both builds. Under Q-CW-PREREAD (a) this row is a same-result row that changes under the step-f
    flip, so its read is not same-result.
    Why it is no wrong verdict here (argument, UNVERIFIED on node): only a REGEX whose flags `re_scan` stops before
    an IdentifierPart character (a digit, `_`, `$`) can make a NUM end at the `.` in one reading while the other has a
    PUNC `.` (a token ending with `.` is a PUNC `.` or a NUM; any other covering token is an event or breaks the
    NUM scan); V8 reads those characters as flags and rejects them (early SyntaxError), and the DIV side here,
    `.class C`, is a SyntaxError too (an identifier after a member expression on one line). So the script never
    compiles and the verdict is moot. The ruled reason for read 3 is still false as written, so the read is not
    placed by Q-CW-PREREAD (a): proposed Q-CW-PREREAD2 (12.11).
  - **FINDING F-R3C-1 (cw-r3c, 2026-11-30T22:04Z): CLOSED by Q-CW-PREREAD3 (a) in cw-r3d.** On a5904f6f the source
    below reads `AMBIGUOUS js tokenizer failed: digit-first regex flag 1` (rc 1) on the unmutated build AND under
    MA-stepf (self-test row 172, MA-stepf named; `E3D/probe-flags/probe-a5904f6f.log` v1); step a refuses before any
    window opens. Mutant MS-r3d-digit (the check dropped) is killed by row 172 (12.7.4). Original text:
    Q-CW-PREREAD2 (a) closes F-E1's source but
    not read 3 in general: a DIGIT-first flag still splits the readings. Source `in/x/1a. class C { x = 1; }` (the
    F-E1 log rows, `E3C/F-R3C-1/d1.log`): RE reading = REGEX `/x/1a` (flags `1a`), PUNC `.`, `class` (member flag 1);
    DIV reading = `/`, `x`, `/` (D1 division), NUM `1a.` (the NUM scan covers `[0-9A-Za-z_.]`), `class` (member
    flag 0). RESYNC at `C`, K1 at 9 in both: accepted. db98af95: `AMBIGUOUS found 0 class declarations named C
    (want 1)` (step f takes RE); MA-stepf: `ONE 34:9-26` (`E3C/F-R3C-1/repro.log`, 0 node; d0eafe00 reads
    `ONE 34:9-26`). The digit-first case is the only remaining split: after an IdentifierStart flag the DIV ID ends
    where the flags end (same predicate); after a digit, the NUM ends at the flags' end or, if the flags are
    followed by `.`, past it. Moot under V8 for the same reasons as F-E1 (a digit is never a valid flag; the DIV
    side `1a.class C` does not compile); argued, not run on node. Proposed Q-CW-PREREAD3 (12.11).
  No read of the class-header scan or the class-body parser was found outside these bins (F-E1 and F-R3C-1 are
  CLOSED; the r3d scratch probe above found no other first-flag class that splits the readings).
- **(iv) Hence** a `/` that hides a `class C {` header, reveals one, or moves an element or group boundary must
  change a STRUCTURE EVENT (a K1-K10 kind or offset) or a STATE part inside its WINDOW, and the check refuses that.
  A parser read this argument cannot place keeps R3 OPEN and is a FINDING with a canned case: F-E1 (read 3)
  was one until Q-CW-PREREAD2 (a) (CLOSED in r3c); F-R3C-1 (read 3, digit-first flags) was one until
  Q-CW-PREREAD3 (a) (CLOSED in r3d).
- Scope of the argument: it covers the `/` decision only; the R3 limit (what is argued, what is probed) is stated
  in 12.9 R3. ~~U+2028 / U+2029 in code are PUNC tokens (83274a68
  behaviour, deviation 4(4)); `has_nl_between` (:786-791) does not see a line break there because the character is
  a token, not a gap. Whether that can move a field boundary to a WRONG verdict is NOT probed (observation O-1,
  UNVERIFIED; the agreement check itself is sound after such a token because it lexes both readings).~~
  O-1 RESOLVED in cw-r3e (Q-CW-LSPS (a), 12.12): it could (RECHECK-cw-r3 B1: `a` U+2028 `--> }}` hid a `}` from the
  tokenizer, live wrong ONE on v24+ on a5904f6f). U+2028 / U+2029 are now in is_ws and is_nl, so lex sets bol and
  NL_WS on them, as V8 treats them (LineTerminator); rows 176-180 and live NA04-NA07 read the V8 class end / refuse.

### 12.7 Results
#### 12.7.1 C.2 matrix, r3d (a5904f6f), r3c (db98af95) and r3b final (d0eafe00), saved logs, 0 node spawns
**r3d (a5904f6f):** the table below holds unchanged. Every data row of all 7 matrices is byte-identical to r3c's
once the proto sha is masked (`E3D/C2-MATRIX-r3d.md`; runner `E3D/run-c2-r3d.sh`, log `E3D/logs/run-c2-r3d.log`
2026-11-30T22:42:27Z-22:48:29Z, load1 2.50-3.27, untimed; tables `E3D/logs/final/`): r1-65 321/321, u3 30/30, U2A
35/35, r2-new 71/71, real code 18/18, r3 157/157 (+2 REPORTED), N3 50/50 MATCH; 0 NEWREF / WRONG / MOVED / MISMATCH
/ UNMAPPED on every corpus and route; REASONS.tsv `6dafe15b` (row F2 is the reason of no cell).
**r3c (db98af95):** the table below holds unchanged. Every data row of all 7 matrices is byte-identical to r3b's once
the proto sha is masked (`E3C/C2-MATRIX-r3c.md`; logs `E3C/logs/run-c2-saved-r3c.log` 22:02:57Z-22:07:56Z, load1
2.95, and `E3C/logs/run-c2-live-r3c.log` 22:07:56Z-22:09:06Z, load1 4.80, untimed; tables `E3C/logs/final/`):
r1-65 321/321, u3 30/30, U2A 35/35, r2-new 71/71, real code 18/18, r3 157/157 (+2 REPORTED), N3 50/50 MATCH;
0 NEWREF / WRONG / MOVED / MISMATCH / UNMAPPED on every corpus and route; REASONS.tsv `9fbea496` (row F1 unused by
any cell). The r3b record follows.
Source: `E3B/C2-MATRIX-r3b.md` (`6e69db0b`); logs `E3B/logs/run-c2-saved-r3b-final.log` (`3e2a0b99`,
21:12:26Z-21:17:31Z, load1 2.39) and `E3B/logs/run-c2-live-r3b-final.log` (`e7ae76d2`, 21:17:31Z-21:18:44Z, load1
9.77, untimed); tables `E3B/logs/final/matrix-*.tsv`. Matchers `probes/run-matrix.sh` `996ba930`,
`probes/run-realcode-matrix.sh` `23d112b7`, REASONS.tsv `0be020c0`; ONE / CLASS_FIELDS rows full-line, refusals by
decision + reason class. BASE_PROTO = 83274a68 matches every carried cell under the class matcher.

| corpus | cells | MATCH | NEWREF | WRONG | MOVED | MISMATCH | UNMAPPED | rc |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| r1-65 (5 nodes + canned) | 321 | 321 | 0 | 0 | 0 | 0 | 0 | 0 |
| u3 | 30 | 30 | 0 | 0 | 0 | 0 | 0 | 0 |
| U2A | 35 | 35 | 0 | 0 | 0 | 0 | 0 | 0 |
| r2-new (+ canned) | 71 | 71 | 0 | 0 | 0 | 0 | 0 | 0 |
| real code (v26.8.2, v22.23.5; 9 rows) | 18 | 18 | 0 | 0 | 0 | 0 | 0 | 0 |
| r3 new (5 nodes + 4 canned; R3N re-pinned) | 157 (+2 REPORTED) | 157 | - | 0 | - | 0 | 0 | 0 |
| N3 carried re-capture | 50 | 50 | 0 | 0 | 0 | 0 | 0 | 0 |

NEWREF by route (each fast-path row, each agreement step): **0 on every route, every corpus, real code included.**
The worst cell is 0 of every bad status. The 2 REPORTED cells are R3T2 / R3T4b on v22.23.5 (12.4, F-A2-1). Every
r3 route row reads `AMBIGUOUS slash` on every node: S1 R3S3, R3S3c; S2 R3B1, R3B1c, R3B3; S3 R3B2, R3B2w, R3B2f,
R3B2fa; S4 R3S2pp, R3K10c; S5 R3S2mm; S6 R3S2of, R3S1c; S7 R3S2aw; S8 R3S2yd. R3X1-R3X4 and R3L1-R3L7 read their
source ONE.

#### 12.7.2 r3's NEWREF list and how r3b cleared it
r3 (prototype `3eec7af1`, `E3/C1/C2-MATRIX.md` `4638c00f`; same matchers) had 0 WRONG / MISMATCH / MOVED /
UNMAPPED, and 17 NEWREF cells: S12 (nested `/` in a window) 15 = T01 x 10 (r1-65 + N3) and T04 x 5; S11 (no resync
on the line) 2 = real code. All other routes 0. The legitimate forms refused (source lines):
- REAL CODE (F-RC1, the section-5 stop): LiteYggdrasil `Yggdrasil.js@97a544c5` line 1955 col 42 (p = 67991,
  outside the target class span 41230-65080): `    return v._cv ? this._off[d >>> 0] : 0 / 0; // 0 / 0, not the
  global NaN: no box (pass 2 F3)` -> `AMBIGUOUS js tokenizer failed: slash: no resync on the line`, v26.8.2 and
  v22.23.5 (`E3/C1/logs/matrix-realcode.tsv`, locator `E3/C1/logs/locate-saved.tsv`). Any undecided `/` anywhere in
  the file refused the whole script.
- T01 `lib.mjs:6` `const re = /class C \{[\/}]\}/g;` -> S12; T04 `lib.mjs:3` `const r = /class C { \/ }/;` -> S12.
- F-B1: self-test row 33 (the .cjs decoy `const r=/class C {}/;`) refused `slash: in the DIV reading: after }`
  (`E3/B/LOG-B-FINDING-row33.txt`).
Cleared by r3b: the Yggdrasil `0 / 0` is settled by D2 (NUM), T01 / T04 / row 33 by R1 (`=`), so the S11 / S12 /
S9 cells are gone (12.7.1: 0 NEWREF). Row 33 reads ONE again without a re-pin
(`E3B/logs/LOG-selftest-r3b-run2.txt`).

#### 12.7.3 Recorded deviation: the R3N re-pin
R3N1-R3N5 were r3 NEWREF example rows pinned `AMBIGUOUS slash` ("refused by design"). On the intermediate r3b
prototype `af74502b` (= d0eafe00 minus the guard of amendment 2) they read their source ONE (25 cells, e.g.
`R3N1 v26.8.2 ... WRONG ... ONE 83:20-81`, `E3B/logs/matrix-r3.tsv`), because the ruled settles clear them: R3N1-R3N3 by Q-CW-RCNEWREF (a) (its option text names
`x / 2; // c`, `(a / b) * (c / d)`, `f(x / 2) + g(y / 2)`), R3N4 / R3N5 by Q-CW-FB1 (b)'s RE settle after `(` / `=` (covered by its rule, not named in its text). They were re-pinned to the source-derived ONE (span = `class C` offset ..
closing `}` offset, the R3X1 convention; `E3B/PIN-TABLE-r3b.tsv`; pre-repin copies in `E3B/pre-repin/`), and
LAW6-PREDICT's 25 R3N rows moved `yes` -> `match`, all frozen in `CASES-SHA-r3b.txt` amendment 3 BEFORE the final
run. A freeze re-verify of CASES-SHA-r3 shows exactly those 7 files differ, all equal to amendment 3
(`E3B/logs/freeze-verify-live.log`). This changes the expectation of NEW r3 rows only; no carried decision moved.
Self-test rows 82-114 were rebuilt in r3b (`a /` -> `in/`, `x = /` -> `x in/`, same offsets and want lines; 109 now
uses a REGEX_KW member `return`; rows 95 / 142 fixed after run 1): amendments 1-2, run logs
`E3B/logs/LOG-selftest-r3b-run1.txt` (2 row-construction failures), `-run2.txt`, `-run3.txt` (166 ok).

#### 12.7.4 C.3 mutant kill table (two kill columns: DECISION flip, REASON-CLASS flip)
**r3d (a5904f6f; `E3D/C3/KILL-TABLE-r3d.md`, log `E3D/C3/logs/C3-mutants.log` `f5c90ac2`, 1212 lines,
22:42:27Z-23:07:59Z, 0 node spawns, untimed; harness `probes/run-mutants.sh` `d7acdf90` -> `36a8298c`):**

| mutants | DECISION-flip kills | REASON-CLASS-only kills | text-only | survivors | proven equivalent | step-f equivalence run | controls |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 125 | 121 | 1 (MS-r3d-digit) | 0 | 0 | 2 (MS-r2d-guard, MA-st-mem) | 1 (MA-stepf: 0 changes; rows 112-114, 167, 168, 172, 173 SAME) | 1 (CTRL-AGREE-ONLY) |

Revert control: `class-window self-test: 173 ok` + all 67 case specs MATCH. r3c -> r3d: every per-mutant verdict is
unchanged except two. New MS-r3d-digit (the digit-first check -> `if (0)`): KILLED-CLASS by row 172 (`tokenizer` ->
`class-count`, `AMBIGUOUS found 0 class declarations named C (want 1)`) and row 109 (`tokenizer` -> `slash`, S12);
no row flips its decision (that needs a window whose RE reading yields ONE, e.g. a second `class C` before it; not
built: outside the ruled text). MA-st-mem: MUT -> EQUIV. Its only killer was row 109, whose digit-first flags `2a`
now refuse at step a with or without the check. Argument (run-mutants.sh comment): the RESYNC member flags of two
readings that emitted the same ID differ only if one has PUNC `.` as the last token before it and the other covers
that `.` with a token that ends before the ID. Only whitespace / comments lie between them. So that token ends
either inside a comment the `.` reading opens in the WINDOW (a K event at an offset the covering reading cannot
match: step e refuses either way) or at the `.` itself (a NUM). That NUM starts at a digit the `.` reading holds in
no NUM of its own, i.e. the FIRST unit after a regex close (a later flag continues an ID / flags token over it,
Q-CW-PREREAD2 (a)). Digit-first flags now refuse. Run evidence: 0 of 173 rows and 0 of 67 cells change. AGREE-ONLY:
69 / 69 route cells `AMBIGUOUS slash`; AGREE-ONLY self-test `28 FAILED (145 ok)` (rows 109, 172, 173 unchanged under
it); MS-r2d-guard stacked: 0 rows differ. The r3c record follows.
**r3c (db98af95; `E3C/C3/KILL-TABLE-r3c.md`, log `E3C/C3/logs/C3-mutants.log` `92a767f7`, 1208 lines,
22:02:57Z-22:28:37Z, 0 node spawns, untimed; harness `probes/run-mutants.sh` `2f315437` -> `d7acdf90`):**

| mutants | DECISION-flip kills | REASON-CLASS-only kills | text-only | survivors | proven equivalent | step-f equivalence run | controls |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 124 | 122 | 0 | 0 | 0 | 1 (MS-r2d-guard) | 1 (MA-stepf: 0 changes; rows 112-114, 167, 168 SAME) | 1 (CTRL-AGREE-ONLY) |

Revert control: `class-window self-test: 171 ok` + all 67 case specs MATCH. r3b -> r3c: MS-r2d-of RETIRED (F-C3-1
removed the code it mutated), MS-r2d-id / -kw / MA-stepa re-cut onto the r3c lines (same killers), 4 new:
MS-r3c-flags (flags back to `[a-zA-Z]`; killer row 167, also flips 109 / 169 / 170), MS-r3c-nonascii (169, 170),
MS-r3c-rawbyte (171), MS-r3c-stepa2 (170) -- all KILLED-DECISION. MA-st-mem still KILLED-DECISION by rebuilt row 109.
AGREE-ONLY: 69 / 69 route cells `AMBIGUOUS slash`; AGREE-ONLY self-test `28 FAILED (143 ok)` (rows 167-171 unchanged);
MS-r2d-guard stacked on it: 0 rows differ (F-C3-2: redundant in every mode). MA-stepf's spec set now holds the F-E1
shape (row 167) but not F-R3C-1's (a digit-first row would make MA-stepf a FINDING: `E3C/F-R3C-1/repro.log`).
The r3b record follows.
Source: `E3B/C3/KILL-TABLE.md` (`4f55a471`, per-mutant table, equivalence arguments E1 / E2), `E3B/C3/AGREE-ONLY.md`
(`6c565ff9`), anchors `E3B/C3/MUTANT-ANCHORS-r3b.tsv`, run log `E3B/C3/logs/C3-mutants.log` (`e5b7b70c`, 1190 lines;
2026-11-30T21:21:42Z-21:46:15Z, load1 3.96 at start, 0 node spawns, untimed). Harness `probes/run-mutants.sh`
`2384a852` -> `2f315437` (new argument order, LOGS_R3 before OUT_FILE). Prototype under test d0eafe00. Revert control
first: the unmodified copy prints `class-window self-test: 166 ok` and MATCHes all 65 counted case specs (2 v22
teeth cells REPORTED). Every mutant runs EVERY spec: 166 self-test rows + 67 case specs (20 cw-r2 pinned probes, the
35 cases-r3.tsv rows on v26.8.2, R3T2 / R3T4a / R3T4b on the other 4 nodes); every anchor matched exactly once.
A changed row is DECISION (decision word / rc, or any change of a ONE / CLASS_FIELDS line), CLASS (same refusal
decision, other REASONS.tsv class) or TEXT (never a kill).

| mutants | DECISION-flip kills | REASON-CLASS-only kills | text-only | survivors | proven equivalent | step-f equivalence run | controls |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 121 | 118 | 0 | 0 | 0 | 2 (MS-r2d-of, MS-r2d-guard) | 1 (MA-stepf: 0 changes) | 1 (CTRL-AGREE-ONLY) |

By origin: cw-r2 41 (MT7-regex re-anchored onto the RE branch after the `/` decision, :694), r3 coder B 46 +
MA-stepf (+ the control), r3b 33 (11 division-settle incl. the 2 equivalent, 21 RE_OPS tokens, 1 whole RE route).
Worst cells: the 2 EQUIVALENT mutants (0 changes, proven by argument E1 / E2 and checked by the run) and MA5 (killed
by synthetic row 23 only). Every named killing row reads DECISION, except MS-r2d-rparsh row 52 (SAME: an accept row
whose inner `)` has no head record) and row 119 (CLASS); that mutant is still killed by DECISION on rows 51, 53-57,
110, 111 and live R3B2 / R3B2w / R3B2f / R3B2fa (wrong ONE). Per mutant, the DECISION column (self-test + case
cells) is in KILL-TABLE.md; every K1-K10 mutant (MA-K1 ... MA-K10, killing rows 92-101), MA-line (row 103), every
agreement step and STATE part, every row-2 settle (D1-D7: MS-r2d-id / num / str / tpl / regex / rbrk / rpar /
rparsh / kw; R1-R10: MS-r2r-op01 ... op21, MS-r2r-route) and every row-1 / row-3 / keyword / stack mutant is
KILLED-DECISION.

**Teeth** (C3-mutants.log lines 76-100, control 56-70): MA2 -> R3T2 DECISION on all 4 v24+ nodes (v26.8.2
`AMBIGUOUS location ... span 19..30 not in class C allowlist (kw=7 body=15..83)` -> `ONE 83:7-83`); MA4b -> R3T4b
DECISION on all 4 v24+ nodes (`... span 19..37 ...` -> `ONE 83:7-90`); MA4a -> R3T4a CLASS only on all 5 nodes
(`allowlist` -> `duplicate` on v24+, -> `init-mix` on v22; self-test row 20 flips its decision); MA5: 0 of 67 case
cells change, killed only by synthetic row 23 (`duplicate V24_INIT span for static element group (12..24)` ->
`ONE 10:0-59`): "synthetic only: no live killer found" stands (12.4; a finite spec set proves no universal claim).

**AGREE-ONLY control** (B's anchor, d0eafe00:461: `sl_refuse` returns `""`, so every row-1 / row-3 refusal goes
to step a / the agreement check; row 2's settles stay): **69 / 69 route cells read `AMBIGUOUS slash`**, 0 FINDING
(5 self-test route rows 115-119, 12 live route cases x 5 nodes, 4 canned; AGREE-ONLY.md section 1, log line 1174).
Reasons: `no resync on the line` on all but R3S2yd x5 (`nested / in a window`) and R3K10c + row 118 (`structure
differs: K10 at 31`, step e, as required). REPORTED, no verdict: rows 75 / 76 (`x LF / 2`, `x /* LF */ / 2`) read
`ONE 30:0-17` under AGREE-ONLY (the check accepts the division reading); rows 133-138 read `structure differs: K4`.
The whole AGREE-ONLY self-test is `28 FAILED (138 ok)`: DECISION on 14 refusal rows over legal sources the check
accepts (46, 51, 53-62, 75, 76), TEXT on 14 (still class `slash`), as the control intends.

**Findings (no wrong verdict; both left as literal nits for the review, d0eafe00 not changed so every log keeps one
sha):** F-C3-1, the D1 conjunct `LT_T != "of"` (d0eafe00:443) is dead code (`of` is in REGEX_KW; MS-r2d-of
EQUIVALENT); F-C3-2, the comment at d0eafe00:439-441 is wrong and the `!NL_WS && !NL_CM` guard is redundant in every
mode (MS-r2d-guard EQUIVALENT) -- both written into 12.5.2 / 12.5.3. r3 reference: B's own harness on `3eec7af1`
killed 48 of 48 by DECISION (`E3/B/LOG-B-mutants.txt`).

#### 12.7.5 C.4 Law-6 table
Source: `E3B/C4/LAW6-TABLE.md` (`c77c30e7`), `E3B/C4/law6-compare.log` (`41fcc587`), `E3B/C4/run-law6-saved.log`
(`56f70167`), per-cell `E3B/C4/law6-compare-83274a68-r3.tsv`. Predictions `cases/r3/LAW6-PREDICT.tsv` `e5d930ca`
(amendment 3); case files re-verified first (`E3B/D/freeze-verify-2.log`, 381/381 OK). Private proto copies
83274a68 and c6a5cd42 (sha re-checked after every run); matchers run-matrix.sh `996ba930`, run-realcode-matrix.sh
`23d112b7`, run-probes.sh `905c4f48`, REASONS.tsv `0be020c0`. Saved-log runs spawn no node.

| run | proto | rc | cells | named | predicted named | DIFF vs prediction | carried PASS | UNMAPPED |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| run-matrix cases-r3.tsv | 83274a68 | 1 | 157 (+2 REPORTED) | 84 | 84 | 0 (159/159 prediction cells OK) | - | 0 |
| run-matrix r1-65 | 83274a68 | 0 | 321 | 0 | 0 | 0 | 321/321 | 0 |
| run-matrix u3 | 83274a68 | 0 | 30 | 0 | 0 | 0 | 30/30 | 0 |
| run-matrix U2A | 83274a68 | 0 | 35 | 0 | 0 | 0 | 35/35 | 0 |
| run-matrix r2-new | 83274a68 | 0 | 71 | 0 | 0 | 0 | 71/71 | 0 |
| run-matrix N3 carried | 83274a68 | 0 | 50 | 0 | 0 | 0 | 50/50 | 0 |
| run-realcode-matrix | 83274a68 | 0 | 18 | 0 | 0 | 0 | 18/18 | 0 |
| run-probes.sh v26.8.2 (live, lock) | 83274a68 | 1 | 36 | 9 (`9 FAILED`, 27 ok) | 9 | 0 | 26/26 | 0 |
| run-probes.sh v22.23.5 (live, lock) | 83274a68 | 1 | 35 (+1 REPORTED, R3T2) | 9 (`9 FAILED`, 26 ok) | 9 | 0 | 26/26 | 0 |
| run-matrix R3B1, old-flag `u3/b1-logs` | c6a5cd42 | 1 | 5 | 5 (4 WRONG + 1 UNMAPPED) | >= 4 | 0 | - | 1 (v22) |
| run-matrix R3B1, N3-flag `A2/logs-r3` (as-is) | c6a5cd42 | 1 | 5 | 5 (4 WRONG + 1 UNMAPPED) | - | - | - | 1 (v22) |

- 83274a68 names exactly the frozen list: R3B1c and R3S1c `ONE 42:14-157`, R3S3c `ONE 42:14-151`, R3K10c `ONE
  42:14-66`; R3B1 `AMBIGUOUS allowlist` on all 5 nodes; R3B2 (`ONE 83:14-167` on v26.8.2), R3B2w / R3B2f
  (`14-176`), R3B2fa (`14-236`), R3S2pp / R3S2mm (`14-182`), R3S2of (`14-168`), R3S2aw (`15-182`), R3S3 (`14-139`)
  as live WRONG ONE on the 4 v24+ nodes and `allowlist` on v22; R3S2yd `class-count` on 5 nodes; R3X1-R3X4
  `tokenizer`. All 20 probe cells equal their predictions.
- **R3B3 is named** on 83274a68 as a live WRONG `ONE <sid>:14-168` on v24.22.3 / v26.3.1 / v26.8.2 / v27-alpha, and
  `allowlist` on v22 (= prediction): the live r2 wrong verdict of 12.4 is now a Law-6 row.
- The compare has teeth (law6-compare.log): 3 mutated predictions gave 3 DIFF; 1 dropped prediction was flagged
  UNPREDICTED-NAMED.
- c6a5cd42: R3B1 WRONG on v24.22.3 (`ONE 89:14-157`), v26.3.1 (`ONE 88:14-157`), v26.8.2 and v27-alpha (`ONE
  83:14-157`); v22.23.5 prints the round-1 reason `AMBIGUOUS span 111..150 sits in field RHS (expression, not
  initializer)`, which REASONS.tsv does not map (UNMAPPED, a 83274a68-era table; named as a non-MATCH). The N3-flag
  capture gives the same 5 cells.
- Deviation 2 stands: the teeth rows (R3T2, R3T4a, R3T4b) are must-MATCH, not named; they MATCH (and R3T4b on v22
  is `scope`, `ONE 88:7-90`).

#### 12.7.6 Phase D CI probes
`probes/run-probes.sh` `12654347` -> `905c4f48` adds 10 rows, compared by decision + reason class: live R3B1, R3B2,
R3S3, R3S2pp (refused context `++`), R3X1 (exact settle `this.#n / 2`), R3T2 (teeth; v24+, REPORTED below Node 24);
canned R3B1c, R3S1c, R3S3c, R3K10c. Run from a fresh `cp -R` of the drop under the lock, 2026-11-30T21:12:48Z-21:14:39Z,
load1 2.29-2.32, no other node >= 10% CPU (QUIET; untimed), env-stripped (`E3B/D/run-d2.log` `106b030f`):
- v26.8.2: rc 0, last line `class-window probes (v26.8.2): 36 assertion(s) ok` (`E3B/D/probes-d2-v26.8.2.log`
  `7c9bdda4`);
- v22.23.5: rc 0, `class-window probes (v22.23.5): 35 assertion(s) ok` + `REPORTED: 1 row(s) not counted on
  v22.23.5 (Node >= 24 expectation)` (R3T2 `ONE 88:7-83`; `E3B/D/probes-d2-v22.23.5.log` `85029f00`).
The same script with PROTO = 83274a68 fails on both nodes (12.7.5). Linux gawk / mawk / uutils stay UNVERIFIED (R4).
**r3c re-run (db98af95; `re_scan` runs on every probe regex):** fresh `cp -R` copies under one quiet-lock `run`,
2026-11-30T22:06:52Z-22:07:47Z, lock free after a 3-min BUSY wait, host PRELIMINARY (load1 5.67-5.31, baseline
1.34; no other node >= 10% CPU; untimed, so no timing claim), env-stripped (`E3C/D/run-d2.log` `03af6cd5`,
`E3C/D/run-d2.lockrun.txt`): v26.8.2 rc 0 `class-window probes (v26.8.2): 36 assertion(s) ok`
(`E3C/D/probes-d2-v26.8.2.log` `ea109872`); v22.23.5 rc 0 `... (v22.23.5): 35 assertion(s) ok` + R3T2 REPORTED
(`E3C/D/probes-d2-v22.23.5.log` `74df070b`). C.4 (Law-6) is NOT re-run in r3c: it runs only 83274a68 / c6a5cd42,
no case / prediction / expect file changed, and REASONS.tsv only gained F1, whose pattern no old build's text
starts with (12.2), so no Law-6 cell's class or verdict can move.
**r3d re-run (a5904f6f; `re_scan` runs on every probe regex):** fresh `cp -R` copies (copy shas run-probes
`905c4f48`, prototype `a5904f6f`) under one quiet-lock `run` ("lite-utils cw-r3d D.2 probes", lock free at the
status check), 2026-11-30T22:42:42Z-22:43:39Z, host PRELIMINARY (load1 2.69-3.81, baseline 1.34; one other node at
10.9% CPU at start, none at each pass start; untimed, so no timing claim), env-stripped (`E3D/D/run-d2.log`
`cc6c0500`, `E3D/D/run-d2.lockrun.txt`): v26.8.2 rc 0 `class-window probes (v26.8.2): 36 assertion(s) ok`
(`E3D/D/probes-d2-v26.8.2.log` `ff14beed`); v22.23.5 rc 0 `... (v22.23.5): 35 assertion(s) ok` + R3T2 REPORTED
(`E3D/D/probes-d2-v22.23.5.log` `5f8c3644`). C.4 is NOT re-run in r3d for the r3c reason: no case / prediction /
expect file changed, and REASONS.tsv only gained F2, whose pattern no old build's text starts with (12.2).
The CI last-line pattern changes from cw-r2's `26 assertion(s) ok` to the per-node counts above.

### 12.8 Literal fixes and doc nits (REVIEW-U2-cw-r2 N1-N6, cw-r2 U1)
- N1 (doc truth): applied verbatim to the 11.3 heading and the 11.4 R3 bullet.
- N2 (Law 7): `cases/nonascii/decode.sh:77` interval `{64}` -> the substr form; `decode.sh` `1d91c3e8` ->
  `0308209c`; the rebuilt trees are identical and the missing-entry control gives rc 1 (`E3/B/LOG-N2-decode.txt`).
- N3: `probes/run-probes.sh` V8_FLAGS = `--log-maps --trace-elements-transitions --trace-generalization
  --no-sparkplug --no-concurrent-recompilation --no-concurrent-sparkplug --no-node-snapshot` (= the shape-diff
  trace set); re-capture in 12.4 (0 decision / class changes).
- N5 (row numbers): the prototype numbers its self-test rows 1..166 once each (the two `# 21.` comments are gone).
  The cw-r2 RESEARCH.md citations are corrected in place to that order: 11.1 Blocker 2 row 23 -> 25, Blocker 3
  rows 24-26 -> 26-28, Blocker 4 row 27 -> 29, Blocker 6 rows 31-32 -> 33-34, Nit 5 rows 28, 29 -> 30, 31; Section 6
  R5 rows 24-26, 30 -> 26-28, 32. 11.3 and 11.4 already used this order (they follow `C-mutants.log`).
- N6: decision-flip self-test rows 43 (MI1: locations in 2 scripts, every csi naming the second sid), 44 (MT9) and
  45 (MN4).
- U1 doc nits: Section 7 no longer says `105112ac` "incorporates C-6 and Blockers 3-6 / Nits 1-5" (struck; those are
  the plug-in plan); the real-code wall times (0.29 s / 0.51 s / 0.40 s) are labelled PRELIMINARY with load1 8.08
  (Section 1 Rung 5, 11.2, 11.4 R4); Section 11 notes that COPY-MAP omitted the rewritten expect / tsv files; the
  raw non-ASCII / CR shas are now 5 rows of `CASES-SHA-r3.txt` (equal to `cases/nonascii/SHA256.txt`,
  `E3/A2/freeze.log` RAW-EQUAL).

### 12.9 Risk disposition R1-R7 (cw-r3)
- **R1 (unescape): CLOSED.** R1a-R1d full-line MATCH on 5 nodes on d0eafe00 (r1-65 matrix, 12.7.1; `R1a` also in
  the N3 re-capture, 50/50); MT11 killed by DECISION on d0eafe00 too (`v26_L16`, `v26_R1a`; `E3B/C3/KILL-TABLE.md`).
- **R2 (non-ASCII): CLOSED.** NA01-NA03 15/15 full-line MATCH on d0eafe00 (12.7.1); raw shas are
  `CASES-SHA-r3.txt` rows; `decode.sh` N2 fix rebuilds identical trees (`E3/B/LOG-N2-decode.txt`).
- **R3 (`V24_INIT` soundness / tokenizer agreement): RE-OPENED by the outside-model attacks (VERIFY-neon s8: 22
  merges / 69 cells give a fail-open wrong ONE on 9648ef9e; three premises of this closure were false: exact member
  flags, escaped names never keywords, every `class <T>` pair a declaration), then CLOSED AGAIN on 8428dfb1 WITHIN
  THE STATED R3 LIMIT below (cw-r3f, 12.13: re-attack 0 WRONG over 1356 cells; the builder's status, for the separate
  review).** The 9648ef9e status was: ~~CLOSED on 9648ef9e WITHIN THE STATED R3 LIMIT below, for the code
  (RECHECK-cw-r3e section 4, the separate review; the limit text took R2-B1 / R2-B2 in r3e-fix, re-review
  .handoff/cw-proposal/REVIEW-docfix.md APPROVED).~~ Since cw-r3f the R3 LIMIT also holds: a backslash in code,
  a numeric literal followed by `.` / an identifier / a digit, a `class <T>` pair not followed by `{` / `extends`, a
  target heritage outside the FIX-5 allowlist and a raw-text `class <T>` inside the accepted span all REFUSE (12.13).
  The FIX-6 tripwire matches `class` + whitespace + the name only: a comment gap (`class/**/C`) does not trip it
  (RECHECK-cw-r3f R1 N2). A class-element `class C extends ...` text is a stated limit (Q-CW-HDREXT (a), 12.13).
  O-1 RESOLVED (Q-CW-LSPS (a), 12.12); conditions 1-4 re-met on
  9648ef9e (12.12). R3 LIMIT (12.6 scope): ARGUED -- the `/` decision (rows 1-3, settles D1-D7 / R1-R10 with D1 / D7
  resting on the REGEX_KW / HEAD_KW enumerations, risk R8 (12.9); agreement check K1-K10 + STATE + same-result bins,
  12.5-12.6) and the LineTerminator set LF / CR / U+2028 / U+2029 for bol and `-->`, row 1, ASI (`has_nl_between`) and
  the ends of comments, regex bodies and the hashbang, and of strings for LF / CR only (a raw U+2028 / U+2029 in a
  string refuses: OUTSIDE below) (12.12 consumer sweep). PROBED live on 5 nodes -- the `/` routes and settles (cases-r3
  R3B* / R3S* / R3X* / R3L* / R3N*, N3), LS / PS before `-->` (NA04-NA07), LS / PS + whitespace / block comment / `//`
  before `-->` (RECHECK-cw-r3e section 3), CRLF (R1c), .cjs HTML comments (T02), hashbang (T03), strings / comments /
  regex (T01, T04), ASI (T05, T06). OUTSIDE R3 (fail-closed or not claimed): Unicode ID_Start / ID_Continue beyond
  is_id_start / is_id_part (non-ASCII regex flags refuse), Zs spaces in code (refused, UNI_ZS), a raw U+2028 / U+2029
  inside a string literal (refused; ES2019 allows it: F-R3E-1, a KNOWN FAIL-CLOSED LIMIT by Q-CW-LSSTR (a), 12.12),
  template internals beyond `${` / `}`, and any grammar newer than ES2025 (R8).
  History: on a5904f6f, per RECHECK-cw-r3 B6: OPEN (RECHECK-cw-r3: the / decision meets conditions 1-4, but O-1 (LS / PS in
  code) gives a live wrong ONE on v24+; closes only with the Q-CW-LSPS fix). The builder's cw-r3d text was:
  ~~CLOSED on a5904f6f (cw-r3d; the builder's status, to be rechecked by the separate Claude review -> RECHECK-cw-r3).~~
  The builder's cw-r3e text was: ~~CLOSED on 9648ef9e WITHIN THE R3 LIMIT below (cw-r3e; the builder's status, for the
  separate review -> RECHECK-cw-r3e).~~
  Status on a5904f6f: condition 1 MET (C.2 0 WRONG /
  MISMATCH / MOVED / UNMAPPED / NEWREF on every corpus and real code, 12.7.1; the Law-6 result stands, 12.7.6: C.4
  cannot move, F2 is no old build's text); 2 MET (AGREE-ONLY 69 / 69, 12.7.4); 3 MET (F-E1 CLOSED by Q-CW-PREREAD2
  (a), F-R3C-1 CLOSED by Q-CW-PREREAD3 (a): row 172 reads the digit-first refusal on the build and under MA-stepf;
  MA-stepf reads 0 changes over 173 rows incl. 112-114, 167, 168, 172, 173 and 67 cells; the r3d scratch probe found
  no other first-flag class that splits the readings, 12.6 (iii) 3); 4 MET (every settle mutant KILLED-DECISION; the
  two proven-equivalent guards F-C3-1 / F-C3-2 and MA-st-mem are argued, 12.7.4). The r3c text below is the
  db98af95 record.
  r3c status on db98af95 (F-E1 CLOSED by Q-CW-PREREAD2 (a); F-R3C-1 then open, proposed Q-CW-PREREAD3, 12.11): condition 1 MET (C.2 0 WRONG / MISMATCH /
  MOVED / UNMAPPED / NEWREF on every corpus and real code, 12.7.1; the Law-6 result stands, 12.7.6), 2 MET
  (AGREE-ONLY 69 / 69, 12.7.4), 3 **NOT MET** (F-R3C-1: read 3 still gives different results for digit-first flags
  on an accepted window; F-E1 itself is CLOSED), 4 MET (every settle mutant KILLED-DECISION; F-C3-1 / F-C3-2 fixed,
  1 proven-equivalent guard left, 12.7.4). R3 stays OPEN on condition 3 only. The r3b text below is the d0eafe00
  record. R3 may be CLOSED only if ALL of these hold:
  1. Phase C shows 0 wrong verdicts on every corpus with the reason-class matrix -- MET (12.7.1: 0 WRONG / MISMATCH
     / MOVED / UNMAPPED in 682 counted cells, NEWREF 0) -- and the Law-6 controls fail as required -- MET (12.7.5:
     83274a68 rc 1 naming exactly the 84 predicted cells incl. R3B3, 0 DIFF, carried 525/525 PASS with 0 UNMAPPED;
     run-probes rc 1 on both nodes; c6a5cd42 rc 1 naming R3B1 WRONG on the 4 v24+ nodes);
  2. the AGREE-ONLY control (C.3) reads `AMBIGUOUS slash` on every route row -- MET (69 / 69 cells, 12.7.4);
  3. Section 12 argues the agreement property, not per-kind settles, with the same-result bin and rows 112-114
     -- written (12.6), but **NOT MET: F-E1** (read 3 of the same-result bin gives different results on an accepted
     window; R3 stays OPEN until Q-CW-PREREAD2 is ruled and, for option (a), built and re-run); the MA-stepf
     equivalence run on d0eafe00 itself is MET (0 changes, 12.7.4), but its spec set holds no F-E1 shape;
  4. the fast-path rows are listed with their rulings, and row 2's settles are argued from the grammar, each with
     a self-test row (12.5.2-12.5.3) -- MET: every settle mutant is KILLED-DECISION on its row, except the two
     proven-equivalent guards of F-C3-1 / F-C3-2 (12.7.4).
  Net: conditions 1, 2 and 4 are MET; condition 3 (the agreement property, E.5 (iii)) is NOT MET because of F-E1.
- **R4 (POSIX awk tokenizer surface & portability): CLOSED on macOS BSD awk / OPEN on Linux CI.** Self-test 166 ok (r3c: 171 ok; r3d: 173 ok)
  under `/usr/bin/awk` (`E3B/logs/LOG-selftest-r3b-run3.txt`); C.2 on BSD awk (12.7.1). Linux gawk / mawk / uutils
  stay UNVERIFIED: the 1.3.1 burst adds the drop to `research-capture.yml` (a `.github` edit). The cw-r2 wall times
  are PRELIMINARY (load1 8.08); r3 / r3b add tokenizer work on every `/` and were NOT re-timed: real-code latency
  on d0eafe00 is UNMEASURED.
- **R5 (missing / forged `code-source-info`): CLOSED.** R5-missing-csi (1 canned cell) MATCH on d0eafe00 (12.7.1);
  self-test rows 26-28, 32 (N5 numbering); MB3 / MB3b / MI2 killed by DECISION on d0eafe00 too (`E3B/C3/KILL-TABLE.md`).
- **R6 (V8 span drift): CLOSED (mitigated).** Same spans across V8 12.4 / 13.6 / 14.6 / 15.6 on all carried cases
  and the 31 live r3 cases (12.7.1); a future drift fails closed. F-A2-1 is a known V8 12.4 vs 13.6+ difference
  (V22_INIT whole-body span), handled by category `r3-teeth-v24`.
- **R7 (evidence durability): CLOSED.** Every r3 / r3b log, matrix, freeze, pin table and pinned prototype copy is
  under `.handoff/evidence/class-window/r3/` (r3/A2 is 261 MB); the drop holds 0 V8 logs.

- **R8 (grammar enumerations behind D1 / D7): OPEN BY DESIGN, re-audit every V8 major (Q-CW-D1LIST (a), cw-r3e).**
  D1 / D7 rest on REGEX_KW / HEAD_KW (12.5.3 enumeration premise), complete for ES2025 as far as RECHECK-cw-r3 U2a
  found. Each new V8 major (and each new ECMAScript edition it ships) re-audits both lists against the grammar before
  the class-window shape-diff path is trusted on it; a missed operand-taking keyword is a silent wrong DIV settle. The
  ROADMAP / LEDGER line for this re-audit is the main session's to add (the drop may not edit them).

### 12.10 Plug-in points (re-checked)
`src/shape-diff.sh` read-only at sha `105112ac`, unmodified in the working tree; its last commit is `d1f2959`
(2026-11-26; `git log -1 --format=%h -- src/shape-diff.sh`), which is the sha the cw-r2 review checked, so the
points hold unchanged: `:154` EV skip set (`script-source`, `code-source-info`, `map-create` listed), `:173-180`
`map-details`, `:181-208` `code-creation` (target match `:199-205`), `:209-218` `code-move`, `:222-229` `map-move`
(`map_ek` move `:226-227`), `:230-313` `map` block, `:274` `if (!h || cf[h] == "")`, `:290` `EXEC[fn] = 1`,
`:316-324` END with `if (f in AMBIG) print "A " f` at `:323`.
New, for the tokenizer (all inside MAP_AWK, which runs `:109`-`:341`; helper functions sit at `:110-148` before
`BEGIN` at `:149`):
- Tables: after `:148`, add the prototype's table setup to MAP_AWK's `BEGIN` (`:149`): `REGEX_KW`, `RE_OPS` (the
  closed list, 12.5.3), `NO_EXPR_END`, `UNI_ZS`, `HEAD_KW`, `KCMP` (d0eafe00 `init_tables` :157-197).
- Functions, as new MAP_AWK helpers between `:148` and `:149`: `push_tok` (:318-350, the paren-keyword stack's
  record flags and the STATE's last-token fields), `rd_push` / `ev_add` (:354-374), `scan_tpl` (:377-402),
  `re_scan` (:405-422), `line_end` (:425-428), `slash_route` = the FAST PATH (:432-459) + `sl_refuse` (:461-464),
  `st_save` / `st_load` / `rd_resync` / `rd_step` / `rd_err` / `ag_scanerr` / `ag_events` / `ag_take` / `agree` /
  `ag_run` = the AGREEMENT CHECK (:467-574), `tokenize` + `lex` (:577-783; the `/` branch :678-701, braces
  :725-748, the paren-keyword stack :750-766), then the class-body parser (:786-993).
- Call site: the `:316-324` END block, before `if (f in AMBIG) print "A " f` (`:323`), on the cold path only when
  `LN[f] >= 2` (Q-CW-SCOPE (a), Section 7 item 2); `SCR_CJS` is set from the script-source url there (d0eafe00
  :1132), and a TOK_ERR (`tokenizer` / `slash`) sets `AMBIG[f] = 1`.

### 12.11 New Q-ids forced by cw-r3 / r3b probes
- Q-CW-RCNEWREF and Q-CW-FB1 (forced by the r3 stop) are ruled (a) / (b) and implemented (12.5.3).
- **Q-CW-PREREAD2** (forced by F-E1, 12.6: the canned `in/x/a1. class C { x = 1; }` row reads `ONE 34:9-26` on
  d0eafe00 and `AMBIGUOUS ... found 0 class declarations` under the step-f flip). **Ruled (a) "Flags =
  IdentifierPart"** (2026-11-30 21:52Z; record `RECHECK-cw-r2.md` section 5) and built in cw-r3c (12 head) without
  the `\` TOK_ERR of the draft text below (not in the ruling record; see 12 head). The draft's claim "a token ending
  at the `.` before `class` is the same `.` in both readings" is false for digit-first flags: F-R3C-1.
  - **(a) recommended, "Flags as V8 lexes them":** `re_scan` (:420) takes the regex flags as IdentifierPart
    characters (`is_id_part`), not `[a-zA-Z]`, and a `\` right after the flags is a TOK_ERR (a scan error inside a
    reading, class `slash`; class `tokenizer` in the main stream). Then a regex token ends where V8's lexer ends it,
    no NUM can start inside V8's flags, and read 3's reason holds (a token ending at the `.` before `class` is the
    same `.` in both readings). Add the F-E1 source as a same-result self-test row that reads one result under
    MA-stepf, and a mutant that restores `[a-zA-Z]` (killed by that row). Cost: no valid program has such flags (an
    early SyntaxError), so expected NEWREF 0; re-run C.2 on every corpus + real code, the self-test and C.3.
  - (b) "Argument only": no code change. RESEARCH.md 12 states the F-E1 grammar argument (the read differs only
    after flags V8 rejects, and the DIV side `.class C` is a SyntaxError) as the placement of read 3 for every script
    V8 compiled; the cw-r3 review accepts or rejects it.
  - (c) "R3 stays OPEN": record F-E1 as the reason.
- **Q-CW-PREREAD3** (forced by F-R3C-1, 12.6: `in/x/1a. class C { x = 1; }` reads `AMBIGUOUS found 0 class
  declarations` on db98af95 and `ONE 34:9-26` under the step-f flip). Proposed by the r3c builder. **Ruled (a)
  "Refuse digit-first"** (2026-11-30 22:32Z; record `RECHECK-cw-r2.md` section 5; the main session had recommended
  (b)): "re_scan refuses a digit-first flag (-2, new REASONS row) + the F-R3C-1 row on MA-stepf + a mutant". Built
  in cw-r3d (12 head): TOK_ERR `digit-first regex flag <unit>` (REASONS F2), rows 172 / 173, mutant MS-r3d-digit.
  The draft text below is kept as proposed.
  - **(a) recommended, "Digit-first flags refuse":** `re_scan` returns -2 with a TOK_ERR (e.g. `regex flag starts
    with a digit`, a new REASONS row, class `tokenizer`; `slash` inside a reading) when the first flag unit is a
    digit, so no NUM can start right after a regex close in the DIV reading while the RE reading holds flags. Plus
    the F-R3C-1 source as a same-result self-test row named on MA-stepf, and a mutant dropping the refusal (killed
    by that row). Cost: a digit is never a valid flag (early SyntaxError), so expected NEWREF 0; re-run the
    self-test, C.2 and C.3.
  - (b) "V8 flag set": `re_scan` refuses every flag unit outside `dgimsuyv` (V8's own validity check, one step
    stricter than (a)); same rows, a mutant per refusal; expected NEWREF 0.
  - (c) "Argument only": record the "moot under V8" argument (12.6 F-R3C-1) as the placement of read 3 for every
    script V8 compiled; the review accepts or rejects it.
  - (d) "R3 stays OPEN": record F-R3C-1 as the reason.
- Observations, not Q-ids (no probe shows a wrong verdict or a NEWREF from them): the `;` `{` `[` `...` `${` /
  REGEX_KW regex-only contexts outside RE_OPS (12.5.3) and O-1 (U+2028 / U+2029 PUNC tokens, 12.6; RESOLVED in cw-r3e by Q-CW-LSPS (a), 12.12).
- C.3, C.4 and D forced no further Q-id: their findings F-C3-1 / F-C3-2 are comment / dead-code nits with no wrong
  verdict, left for the review as literal fixes (12.7.4); both FIXED in cw-r3c (12 head).

### 12.12 cw-r3e (2026-12-01): fix round after RECHECK-cw-r3 (Q-CW-LSPS (a), Q-CW-D1LIST (a), Q-CW-ORACLEFREEZE (a))
`E3E` = `E3/r3e/`. Prototype a5904f6f -> 9648ef9e (`E3E/protos/`). Expectations frozen first: `E3E/CASES-SHA-r3e.txt`
(00:28:07Z, before any r3e run; amendment 1 = comment lines dropped from cases-r3e.tsv, no want line) over
`E3E/EXPECT-r3e.txt`. Every prediction held.
- **Q-CW-LSPS (a)**: U+2028 / U+2029 joined is_ws (is_nl already held them): lex sets bol / NL_WS on them. Rows 176-179
  (ls1 / ps1 canned: .cjs `ONE 30:0-36` = the V8 class end; .js / .mjs `HTML-like comment outside .cjs`), 180 (row 1
  over U+2028, the row-75 twin). Mutant MT-lsps (revert) KILLED-DECISION. Live NA04-NA07 (cases-r3e.tsv; raw separators
  materialized from .esc, raw shas in nonascii/SHA256.txt): 20 / 20 MATCH on 5 nodes (.cjs `ONE <sid>:0-36`, CommonJS .js
  `AMBIGUOUS tokenizer` R24); Law-6: a5904f6f and 83274a68 each fail 20 / 20 (16 WRONG `ONE <sid>:0-30` on v24+, 4
  MISMATCH allowlist on v22) (`E3E/C4/matrix-lsps-*.tsv`).
- **Consumer sweep** (a5904f6f lines): is_ws :307 FIXED; :618-619 whitespace branch and :657 `-->` bol now reached for
  U+2028 / U+2029; :447 / :455 row 1 and its guard see them via NL_WS (and NL_CM, :642, already); is_nl users already
  held them and match V8: :308, :311 / :315 (ID tests exclude them), :418 regex body (R29), :437-439 LINE end, :599
  hashbang end, :633 / :654 / :661 comment ends, :803-805 `has_nl_between` (ASI; a separator is now a gap, not a token).
  One asymmetry left, not covered by Q-CW-LSPS: :675 refuses a raw U+2028 / U+2029 inside a string literal
  (`unterminated string literal`); ES2019 allows it. Fail-closed cost only, 0 saved user scripts hold one: F-R3E-1.
  KNOWN FAIL-CLOSED LIMIT, ruled Q-CW-LSSTR (a) "Keep refusing" (maintainer, 2026-12-01T01:03Z): a raw U+2028 / U+2029
  inside a string literal keeps refusing (0 cells). The 0-script count:
  `.handoff/cw-r3e-review/evidence/R2/scan-673-lsps.log` (`TOTAL files=673 hits=0`; RECHECK-cw-r3e R2 N3).
- **Q-CW-ORACLEFREEZE (a)**: `E3E/oracle/derive.awk` (an independent awk lexer + two-reading lockstep written from
  12.5.4, never running the prototype) re-derived every offset-carrying want text of rows 46-119 (the P1 span, 72,
  82-104, 109, 112, 114): 28 / 28 SAME, no row changed. Teeth: a max-offset control gives 4 DIFF (93-96), a perturbed
  want DIFF. Known limit (U2a N2): a probe_case accept row sits after an already-closed class, so it proves "not
  refused", not "read right"; settle direction rests on error-on-flip and the live C.2 pins.
- **B2**: row 174 + MT-r29 (texts from REVIEW-U2b). **B3**: run_awk decompresses to a temp file and dies (rc 2) on a
  gzip error; row 181 (CRC zeroed: rc 2, empty stdout) FAILS on the a5904f6f pipe (`E3E/logs/B3-gate-teeth.log`).
  **U2b nits**: row 175 (`a in/x/1a. class C { y = 2; }`) makes MS-r3d-digit a DECISION kill; layered arms recorded in
  run-mutants.sh; apply_mutant aborts an unchanged file (`cmp -s`).
- Results: self-test `181 ok`; C.2 PROTO 9648ef9e BASE 83274a68 every table body = r3d's (0 NEWREF / WRONG / MISMATCH /
  MOVED / UNMAPPED; `E3E/logs/run-c2-r3e.log`); C.3 see `E3E/C3/KILL-TABLE-r3e.md` (127 mutants, result (= the frozen
  prediction) 124 DECISION / 0 CLASS-only / 2 EQUIVALENT / 1 STEPF 0 changes, 0 survivors; AGREE-ONLY 69 / 69, self-test
  29 FAILED (152 ok) = r3d's 28 + row 180); D v26.8.2 `40 assertion(s) ok`, v22.23.5 `39 assertion(s) ok` + R3T2
  REPORTED (`E3E/D/`). C.4: no carried case moves; the only Law-6 table that can move is the NA04-NA07 one above.

### 12.13 cw-r3f (2026-12-01): fix round after the outside-model attacks (VERIFY-neon s9 FIX-1..6, VERIFY-fable s8)
`E3F` = `.handoff/evidence/class-window/r3/r3f/`. Builder claude-opus-5-5. Prototype 9648ef9e -> b24f6578 (self-test
run 1, not saved) -> 85538108 (C.2 / C.3 build) -> 8428dfb1 (row-200 comment erratum only; `E3F/protos/`) ->
35402176 (cw-r3f-fix: self-test row 215 only; `E3F/r3f-fix/protos/`). Base = HEAD 14502d0's committed drop, frozen
to `E3F/frozen-base/` (deviation 1, approved by the main session). Expectations frozen first: `E3F/CASES-SHA-r3f.txt`
(16:46:55Z; amendment 1 at 16:49:06Z = rows 213-214, before their first run, and the row 98 / 108 re-pins, made
after self-test run 1 FAILED them at 16:48:22Z), the re-attack predictions `E3F/PREDICT-reattack-r3f.tsv` (60
former-WRONG cases, rules R1-R8); amendment 2 at 18:11:33Z (cw-r3f-fix) = row 215, before its first run.
Rulings built: Q-CW-NUMDOT (a), Q-CW-IDESC (a), Q-CW-HEADER (a), Q-CW-HERITAGE (a), Q-CW-TRIPWIRE (a), Q-CW-FOREIGN
(a), Q-CW-HERITAGE-TPL (a); ruled during the round: Q-CW-N03TRIP (a) and Q-CW-DIVREAD (a) (costs below).
- **FIX-1 (T1)**: NUM is an exact ES2025 NumericLiteral (num_scan: separators, legacy octal / 08 / 09 only in .cjs,
  bigint, exponent); an IdentifierStart / digit / backslash right after it refuses (`identifier or digit directly
  after a number`, REASONS N2), and a PUNC `.` after a NUM refuses (`member access on a numeric literal`, N1).
- **FIX-2 (T3)**: `...` is ONE PUNC token; the member flag is the token test "previous token is PUNC `.`".
- **FIX-3 (T2)**: a backslash in code refuses (`escape sequence in code`, class `escape`, rank 10), in the main
  stream and in both agreement readings (a scan error there, S13 / S14).
- **FIX-4 (T4)**: the target's `class <T>` pair must be followed by `{` or ID `extends`, else `class <T> is not
  followed by { or extends` (class `header`, H1).
- **FIX-5 (T5)**: target-header heritage allowlist (body_open chk 1): at balance 0 only an ID outside `class function
  new async await yield`, PUNC `.`, `?.`, and free `( ... )` / `[ ... ]` groups; an empty heritage or anything else
  refuses `unsupported class heritage <tok>` (H2). Scope: the target header only (VERIFY-fable D-3).
- **FIX-6 (tripwire)**: after every allowlist / count check accepts, a raw-text scan of [kw + 1, body end] for a
  word-bounded `class` + optional whitespace + (`\` or the target name not followed by an id part) refuses
  `merge tripwire: ...` (class `tripwire`, rank 21).
- **Rows**: self-test 181 -> 214 -> 215 (`215 ok` on 35402176, `E3F/r3f-fix/logs/LOG-selftest-r3f-fix-head.txt`;
  `214 ok` on 8428dfb1, `E3F/logs/LOG-selftest-r3f-run2.txt`): 182-212 fix rows, 213-214 (amendment 1: K7 and
  no-resync twins of rows 98 / 108, whose code backslash now refuses first in the DIV reading, same class), 215
  (amendment 2, cw-r3f-fix, RECHECK-cw-r3f R1-B1: `class C extends function () { x = 1; } {}` refuses `unsupported
  class heritage function`; SYNTHETIC locations, as row 202; the MT-her-fn killer: 1 FAILED, row 215 -> `ONE
  30:0-37`, `E3F/r3f-fix/logs/LOG-selftest-MT-her-fn.txt`). New canned corpus `cases/cases-r3f.tsv` (40 rows: the
  12 neon min cases x v26 / v22, F230 F233 F235 F256, F280 / F281 stay-ONE 7-63, 4 forge must-refuse rows).
  REASONS.tsv aeb9c18b -> 0cafa608 (N1 N2 E1 H1 H2 W1). run-probes.sh section 7: 9 R3F rows. run-mutants.sh
  b239ef77 -> c99c8529 (11 MT rows, MT-dots, the r3f spec loop) -> 691851bd (cw-r3f-fix: + MT-her-fn, named row 215;
  no hard-coded self-test row count, the control's N is read).
- **C.2** (PROTO 85538108, BASE 9648ef9e, saved logs, `E3F/logs/run-c2-r3f1.log`): r1-65 321 / 321, u2a 35 / 35,
  r2-new 71 / 71, realcode 18 / 18, r3 157 / 157 (2 REPORTED), n3 50 / 50, r3e-lsps 20 / 20, r3f 40 / 40 MATCH;
  u3 25 MATCH + 5 MOVED (N03, the tripwire) -> 30 / 30 after the Q-CW-N03TRIP (a) re-pin. 0 WRONG / NEWREF / MISMATCH
  / UNMAPPED anywhere; freeze re-verify 0 not-ok.
- **C.3** (FULL re-run on 35402176, `E3F/r3f-fix/C3/KILL-TABLE-r3f-fix.md`, 18:12:16Z-18:43:02Z): 140 mutants =
  134 KILLED-DECISION, 3 KILLED-CLASS (MT9-class-kw and MS-r3d-digit, layered under FIX-4 / FIX-1; MT-her-empty), 2
  EQUIVALENT (MS-r2d-guard, MA-st-mem), 1 STEPF 0 changes, 0 survivors; AGREE-ONLY 69 / 69; stacked self-test 29
  FAILED (186 ok). MT-her-fn (cw-r3f-fix) KILLED-DECISION on row 215; every other verdict equals the 8428dfb1-era run
  (`E3F/C3/KILL-TABLE-r3f.md` on 85538108: 139 = 133 / 3 / 2 / 1, stacked 29 FAILED (185 ok)).
  Stacked sets (`E3F/C3/run-stack.sh`): with FIX-1 + FIX-3 off, N001-min / N011-min v26 still refuse by the
  tripwire; N024-min refuses by the heritage allowlist (by the tripwire once FIX-5 is off too); F256 / F230 read ONE
  only with FIX-3 + FIX-5 + FIX-6 off (D-1); ALL off reproduces every 9648ef9e WRONG span.
- **C.4 Law-6**: 9648ef9e on cases-r3f: 30 WRONG ONE + 2 MISMATCH (N001 / N011 v22 allowlist) + 8 MATCH (stay rows),
  rc 1; the r3f self-test rows spliced onto 9648ef9e's IDENTITY_AWK: 25 FAILED = 23 new fix rows + the 2 re-pinned
  carried rows 98 / 108.
- **C.5 re-attack** (harness = cw-attack run-batch.sh with PROTO / PROTO_SHA / WORK changed, d6085e8d; 339 cases x 4
  nodes; `E3F/reattack/REATTACK-SUMMARY-r3f.md`): **0 WRONG over 1356 cells**; OK_ONE 702, REFUSED 606, TRUTH_FOREIGN
  8 (F280 / F281, ONE 7-63), ONE_1LOC 12 and ERROR 28 unchanged. Every former WRONG -> its predicted class (escape
  112, tokenizer 73, header 28 cells). FIX-2 newly accepts F019 / F020 / N039 with the truth span; against frozen
  rule R2 (JUDGE-r3f.txt VIOLATIONS 12; accepted by ruling Q-CW-R2NEWOK (a), maintainer 2026-12-01T18:07Z, below),
  also with the truth span: N034 / N064 (exponent field names, FIX-1) and N084 (`[...class C {}]`, FIX-2).
- **Counted fail-closed costs** (OK_ONE -> refusal, 4 nodes each): FIX-3 F018 F082 F169 F170 F238 F241 (escape);
  FIX-1 F057 F163 (tokenizer N1); FIX-5 F016 (H2, Q-CW-HERITAGE-TPL (a)); FIX-6 u3 N03 (multi-line template field,
  `AMBIGUOUS tripwire`, Q-CW-N03TRIP (a)); FIX-1 / FIX-3 in the DIV reading F130 F205 F261 (slash: a regex literal at
  an ambiguous `/` whose body holds `\` or a digit followed by an identifier character; Q-CW-DIVREAD (a)), and the
  reason text of F127 F202 F214 F260 moves to `scan error in the DIV reading: escape sequence in code` (still
  refused). Real code: 0 cells moved (C.2 realcode 18 / 18).
- **FOREIGN scope note (Q-CW-FOREIGN (a))**: cw_ident counts only `/` and `file:///` scripts, the same scope as every
  shape-diff attribution path since 1.2.0. Functions compiled in eval, data: or other non-path scripts are not part
  of any target: a same-name class there is ignored (F280 / F281 read the file class, ONE 7-63, which is its true
  span); a log that forges such a location into the target refuses (the 4 forge rows).
- **D** (`E3F/D/`, quiet lock, host QUIET load1 1.57, fresh cp -R copy in a private mktemp dir, env-stripped,
  2026-12-01T17:40:58Z-17:41:55Z): v26.8.2 `49 assertion(s) ok`, v22.23.5 `48 assertion(s) ok` + 1 REPORTED (the
  Node >= 24 row, as r3e); the 9 R3F rows pass on both.
- **R3**: re-opened by VERIFY-neon s8, closed again on 8428dfb1 within the R3 LIMIT (12.9), for the separate review.
- **Rulings after the separate review** (RECHECK-cw-r3f s9; maintainer, AskUserQuestion, one sitting,
  2026-12-01T18:07Z; recorded by cw-r3f-fix):
  - Q-CW-R2NEWOK (a) "Accept as FIX-1 / FIX-2 gains": N034 / N064 (exponent field names, FIX-1) and N084
    (`[...class C {}]`, FIX-2) are R2 misses accepted by ruling. 9648ef9e refused them; r3f reads OK_ONE with the
    truth span on all 4 nodes (12 cells, the 12 `VIOLATION ... R2 refusal-lost` rows of JUDGE-r3f.txt). The forms
    are legal ES, and N084 is the ruled N039 form. Frozen rule R2 stands as frozen; these 12 cells are its only
    accepted exceptions.
  - Q-CW-HDREXT (a) "Stated limit": STATED LIMIT (FIX-4 residual). A class-element text `class C extends ...` (a
    `class <T>` pair inside a class body whose next class element is named `extends`) passes FIX-4 + FIX-5 when a
    log gives it SYNTHETIC locations. V8 logs no code named C for such text (RECHECK-cw-r3f s3, live on v22.23.5,
    v26.8.2, v26.3.1, v27.0.0-alpha.0.1.0), so no real log reaches a window, and there is no cost. A3 / A19 are
    pinned as REPORTED rows (they gate nothing): canned logs rebuilt from REVIEW-R1's sources and locations,
    `E3F/r3f-fix/hdrext/` (REPORTED-hdrext.txt), outputs equal to REVIEW-R1's.

    | row | source (LF = a line feed) | locations | 35402176 = 8428dfb1 = 9648ef9e |
    |---|---|---|---|
    | A3 | `class H { class` LF `C` LF `extends` LF `static { x = 1; } }` | 10..10, 35..40 | `ONE 30:10-42` |
    | A19 | `class H { class` LF `C` LF `extends() { x = 1; } }` | 10..10, 30..35 | `ONE 30:10-37` |
