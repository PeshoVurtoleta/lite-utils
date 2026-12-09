# `mocks/inlining-budget-diff/` -- inlining-budget-diff.sh (17 cases)

TurboFan and Maglev inlining decision diff.

```bash
node mocks/run.mjs --node /opt/homebrew/bin/node --tool inlining-budget-diff
```

| Case | Kind | Class | Claim | Expect |
|---|---|---|---|---|
| `aa-pathlen` | `aa` | A/A identical driver in short vs long directory (IB-S1) | inlining-budget-diff -h: byte-identical drivers across different path lengths read SAME with guard evidence | `SAME (v22:NO-VERDICT, v24:NO-VERDICT, v27:NO-VERDICT)` |
| `accessor-getter-inlined` | `change` | accessor getter inlined when small vs skipped when bloated past budget (test262 getter) | inlining-budget-diff -h: getter 'get v' inlines into m0 when small and drops when exceeding bytecode budget -> DIFF | `DIFF` |
| `callee-grew-not-inlined` | `change` | callee grew past max-inlined bytecode limit (IB-C1) | inlining-budget-diff -h: callee no longer inlined when it crosses max-inlined-bytecode-size -> DIFF | `DIFF (v22:NO-VERDICT, v24:NO-VERDICT, v27:NO-VERDICT)` |
| `callee-shrank-inlined` | `change` | callee shrank under max-inlined bytecode limit (IB-C2) | inlining-budget-diff -h: callee newly inlined after shrinking below limit -> DIFF | `DIFF (v22:NO-VERDICT, v24:NO-VERDICT, v27:NO-VERDICT)` |
| `file-mode-grew` | `change` | frozen-file mode (--before/--after --driver importing ./Signal.js), callee g grows (11.A A8) | inlining-budget-diff -h: file mode stages frozen --before/--after beside --driver importing ./Signal.js; growing callee g crosses inlining limit -> DIFF | `DIFF` |
| `guard-missing-import` | `guard` | missing relative import causes driver non-zero exit (IB-G2) | inlining-budget-diff -h: a driver that exits non-zero reads NO-VERDICT with exit 2 | `NO-VERDICT` |
| `guard-never-called` | `guard` | target function never called (no trace evidence) (IB-G1) | inlining-budget-diff -h: a run with no decision line naming fn and no completed compile of fn reads NO-VERDICT | `NO-VERDICT` |
| `guard-turbolev-refused` | `guard` | --v8-flags --turbolev refused before driver spawn (IB-G3) | inlining-budget-diff -h: --turbolev in --v8-flags is refused with exit 2 before any driver spawn | `NO-VERDICT` |
| `limit-node22-maglev` | `limit` | Node 22 default tiers lack Maglev inlining trace (IB-L1) | inlining-budget-diff README: default tiers on node 22 read NO-VERDICT for maglev; use --tiers turbo on 22 | `SAME (v22:NO-VERDICT, v24:NO-VERDICT, v27:NO-VERDICT)` |
| `lowered-budget-flag` | `change` | --v8-flags lowered max-inlined-bytecode-size separates tiny vs medium callee (IB-C4) | inlining-budget-diff -h: --v8-flags tuning applies to both sides and gates inlining decisions -> DIFF | `DIFF` |
| `maglev-turbo-split` | `change` | callee between the Maglev max-size and the TurboFan bytecode limit: tiers split (B 2.4.1) | inlining-budget-diff -h: each tier is judged on its own trace; a callee that grows past Maglev's max-size but stays under TurboFan's max-inlined-bytecode-size reads TurboFan SAME and Maglev DIFF (cannot inline: big function) -> DIFF | `DIFF (v22:NO-VERDICT, v24:NO-VERDICT, v27:NO-VERDICT)` |
| `only-fn-ignores-sibling` | `same` | --only-fn narrows verdict to target compile unit | inlining-budget-diff -h: --only-fn narrows verdict to lines naming --fn or made while compiling --fn -> SAME | `SAME` |
| `poly-call-blocks-inline` | `change` | megamorphic callback blocks TurboFan inlining vs monomorphic call (V8 polymorphic call site) | inlining-budget-diff -h: monomorphic callback inlines into m0 while megamorphic 5-target callback does not -> DIFF | `DIFF` |
| `teeth-wrong-expect` | `teeth` | runner teeth: deliberately wrong expectation must trip DIFF | PROPOSAL section 5: runner teeth control verifies a real DIFF is caught when SAME is expected | `SAME (teeth_got=DIFF)` |
| `turbo-only-tier` | `change` | --tiers turbo compares TurboFan inlining across Node 22-27 | inlining-budget-diff -h: --tiers turbo diffs TurboFan inlining decisions on node >= 22 -> DIFF | `DIFF` |
| `two-sites-to-one` | `change` | callee inlined at 2 sites -> 1 site multiset diff (IB-C3) | inlining-budget-diff -h: compared as a multiset, inlined at 2 sites -> 1 site is DIFF | `DIFF (v22:NO-VERDICT, v24:NO-VERDICT, v27:NO-VERDICT)` |
| `unrelated-fn-edit` | `same` | comment and unrelated helper (unused compiled on after only) change ignored (IB-S2) | inlining-budget-diff -h: compile units involving no named --fn (unused compiled on after only) never enter the verdict -> SAME | `SAME (v22:NO-VERDICT, v24:NO-VERDICT, v27:NO-VERDICT)` |
