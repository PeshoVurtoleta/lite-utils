# `mocks/ic-diff/` -- ic-diff.sh (23 cases)

Inline-cache final state multiset diff (Node >= 26). Report mode (`--report`, one driver, OK / NO-VERDICT) is covered by `report-ok`, `report-cold` and `teeth-report`.

```bash
node mocks/run.mjs --node /opt/homebrew/bin/node --tool ic-diff
```

| Case | Kind | Class | Claim | Expect |
|---|---|---|---|---|
| `aa-mono` | `aa` | A/A identical monomorphic driver with non-zero IC evidence | ic-diff -h: byte-identical drivers read SAME with matching non-zero IC site count | `SAME (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `aa-pathlen` | `aa` | A/A identical polymorphic driver in short vs long directory (b125 U0) | ic-diff -h: byte-identical drivers read SAME with matching non-zero IC site count; the driver's path is not part of the compared multiset V (fn, kind, key, final) | `SAME (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `code-moved` | `same` | comments and shifted line numbers normalized (IC-S1) | ic-diff -h: line:col is not part of the verdict key so shifted code reads SAME | `SAME (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `guard-missing-import` | `guard` | after side cannot load its module graph (sibling ./dep.mjs not staged) (b125 U0) | ic-diff -h: a driver that exits non-zero is NO-VERDICT (driver exited <rc> in run <k>), never a 0-site side | `NO-VERDICT (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `guard-never-called` | `guard` | target function never called has no IC site (IC-G2) | ic-diff -h: no IC site of fn -> NO-VERDICT | `NO-VERDICT (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `homomorphic-to-mega` | `change` | LoadIC homomorphic -> megamorphic: a seventh map at another field offset (B 2.2.2) | ic-diff -h (Q-B123-H): > 4 maps sharing one Smi field handler end homomorphic (H) on V8 15.6, and a later map at another offset makes the site megamorphic (N) -> DIFF there; V8 14.6 has no H state, so N -> N reads SAME | `SAME (v22:NO-VERDICT, v24:NO-VERDICT, v27:DIFF)` |
| `keyed-load-packed-to-holey` | `change` | KeyedLoadIC packed Smi array vs packed plus holey array (IC change) | ic-diff -h: KeyedLoadIC reading packed vs packed plus holey elements changes state from 1 to P -> DIFF | `DIFF (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `keyed-store-grow` | `change` | KeyedStoreIC in-bounds store vs growing past end (IC-C4) | ic-diff -h: KeyedStoreIC growing store differs from in-bounds store -> DIFF | `DIFF (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `limit-no-feedback-vector` | `limit` | too few calls without --no-lazy-feedback-allocation logs no LoadIC (IC-L2) | ic-diff -h: a LoadIC site in a fn with no feedback vector logs no line -> NO-VERDICT | `NO-VERDICT (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `limit-swapped-sites` | `limit` | two same-key IC sites swapping mono/poly states reads SAME (IC-L1) | ic-diff -h: not detected -- two sites of fn that swap states (key has no line:col) read SAME | `SAME (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `load-to-store-kind` | `change` | IC kind changed from LoadIC to StoreIC (IC-C5) | ic-diff -h: IC kind (LoadIC vs StoreIC) is part of the verdict key -> DIFF | `DIFF (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `mono-to-poly` | `change` | LoadIC monomorphic -> polymorphic (IC-C1) | ic-diff -h: per-fn multiset of final IC states; 1 -> P is DIFF | `DIFF (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `new-ic-site` | `change` | additional LoadIC property access site added (IC-C3) | ic-diff -h: adding a new IC site changes the multiset -> DIFF | `DIFF (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `null-proto-dict-ic` | `change` | LoadIC fast object vs mix with null-prototype dictionary object | ic-diff -h: mixing a fast receiver with a dictionary-mode Object.create(null) shifts LoadIC from 1 to P -> DIFF | `DIFF (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `poly-to-mega` | `change` | LoadIC polymorphic -> megamorphic (IC-C2) | ic-diff -h: polymorphic (P) -> megamorphic (N) is DIFF (P -> H homomorphic on V8 15.6, Q-B123-H) | `DIFF (v22:NO-VERDICT, v24:NO-VERDICT, v27:DIFF)` |
| `poly-to-mega-diff-offset` | `change` | LoadIC polymorphic -> megamorphic, receivers differ in field offset (B 2.2.1) | ic-diff -h: polymorphic (P) -> megamorphic (N) is DIFF; maps that hold x at different offsets share no Smi field handler, so V8 15.6 keeps N (no homomorphic H, Q-B123-H) | `DIFF (v22:NO-VERDICT, v24:NO-VERDICT, v27:DIFF)` |
| `proto-getter-ic` | `change` | LoadIC own data property vs mix with prototype getter | ic-diff -h: mixing own data receiver and prototype accessor receiver shifts LoadIC from 1 to P -> DIFF | `DIFF (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `proxy-receiver-ic` | `change` | LoadIC monomorphic vs megamorphic with Proxy receiver | ic-diff -h: adding a Proxy receiver with non-field trap beyond polymorphic capacity turns LoadIC megamorphic N -> DIFF | `DIFF (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `report-cold` | `guard` | report mode: a function never called beside a warm one | ic-diff -h: a fn with no IC site has no result, so the verdict is NO-VERDICT (its reason carries no before: / after:), and the other fns still list their sites | `NO-VERDICT (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `report-ok` | `same` | report mode: one driver with a megamorphic and a monomorphic LoadIC | ic-diff -h: --report lists the logged IC sites of ONE driver, one line per site with its line, column, kind, key and state; a megamorphic site is a result, not a failure -> OK | `OK (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `symbol-key-ic` | `change` | KeyedLoadIC with Symbol key across monomorphic vs polymorphic shapes | ic-diff -h: keyed Symbol lookup normalizes per-run hash to [] and detects 1 -> P shape change -> DIFF | `DIFF (v22:NO-VERDICT, v24:NO-VERDICT)` |
| `teeth-report` | `teeth` | runner teeth, report mode: deliberately wrong OK expectation must trip NO-VERDICT (function never called) | PROPOSAL section 5: runner teeth control verifies a real NO-VERDICT is caught when OK is expected (get is never called; v22/v24 refuse the code kind first). Only the verdict is compared: a tool that refuses --report also reads TEETH-OK here and fails report-ok | `OK (teeth_got=NO-VERDICT)` |
| `teeth-wrong-expect` | `teeth` | runner refusal-path trip: deliberately wrong SAME expectation must trip NO-VERDICT (missing import; not SAME/DIFF verdict teeth) | PROPOSAL section 5 (Q-NM1-ICTEETH relabel): a deterministic NO-VERDICT refusal (after.mjs imports a missing file, as guard-missing-import; v22/v24 also refuse the code kind) is caught when SAME is expected; it is not a SAME/DIFF verdict-teeth control | `SAME (teeth_got=NO-VERDICT)` |
