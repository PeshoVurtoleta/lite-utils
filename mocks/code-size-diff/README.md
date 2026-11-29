# `mocks/code-size-diff/` -- code-size-diff.sh (14 cases)

The compiled native code size of named functions per V8 tier, from V8 `--log-code` records: per target, the multiset of (function, tier, size) before vs after (diff mode, the default).

```bash
node mocks/run.mjs --node /opt/homebrew/bin/node --tool code-size-diff
```

| Id | Case | Kind | Class | Claim | Expect |
|---|---|---|---|---|---|
| D1 | `body-change` | `change` | function body grows, natives-forced TurboFan (tier choice via --tiers turbo) | code-size-diff README: a changed function body reads DIFF -- code-size multiset differs in [turbo], with the differing records and a note for a non-selected tier whose sizes differ | `DIFF` |
| D2 | `comment-shift` | `same` | comment lines added above the target move its line, not its code | code-size-diff README: the verdict is the multiset of (function, tier, size); moving the target by comment lines reads SAME. The default tiers are turbo,maglev, or turbo only on node 22 (Maglev off) | `SAME` |
| D3 | `unrelated-fn` | `same` | a non-target function TurboFan-compiled in another script on the after side only | code-size-diff README --fn: the functions to compare are named with --fn, so only the target's records count; a non-target function compiled in a second script (./side.mjs) on one side only leaves natFn SAME | `SAME` |
| D4 | `aa-pathlen` | `aa` | A/A same bytes in short vs long directory (ROADMAP code-size-diff aa-pathlen, #158) | code-size-diff ROADMAP: the identical driver in a short vs a long directory reads SAME with non-zero turbo size evidence; the driver path length is not part of the multiset | `SAME` |
| D5 | `maglev-tier` | `change` | tier choice --tiers maglev, natives-forced Maglev (Maglev is off on node 22) | code-size-diff README: --tiers picks the judged tier; a larger body forced to Maglev reads DIFF in [maglev]; on node 22 (Maglev off) a listed maglev that neither side reaches reads NO-VERDICT naming maglev | `DIFF` (22: `NO-VERDICT`) |
| D6 | `listed-unreached` | `guard` | a listed tier neither side reaches in run 1 | code-size-diff README: a tier you LIST in --tiers that neither side reaches in run 1 is NO-VERDICT (a natives-forced TurboFan target never reaches Maglev) | `NO-VERDICT` |
| D7 | `name-suffix` | `change` | two functions named hot in two modules, picked by name@path-suffix | code-size-diff README --fn: name@path-suffix picks one script when a name is compiled in two; the unchanged hot in lib/a.mjs reads SAME, the grown hot in lib/b.mjs reads DIFF, REPORTED script names the relative path | `DIFF` |
| D8 | `guard-ambiguous-bare` | `guard` | bare --fn name compiled in two scripts (C-2, C-3) | code-size-diff README: a bare name compiled in more than one script reads NO-VERDICT ambiguous function name, naming the scripts (each side) | `NO-VERDICT` |
| D9 | `moved-to-module` | `limit` | same function body moved from the driver into a module (target script differs between sides) | code-size-diff README: NO-VERDICT includes a moved target (its script differs between sides); the same body moved out of the driver is not a SAME | `NO-VERDICT` |
| D10 | `neveropt` | `limit` | driver calls %NeverOptimizeFunction (C-5 documented limit) | code-size-diff -h: a driver that calls %NeverOptimizeFunction reads NO-VERDICT (its log carries a code-disable-optimization event and an unmarked bytecode record) | `NO-VERDICT` |
| D11 | `guard-driver-exits` | `guard` | after side cannot load its module graph (sibling ./dep.mjs not staged) | code-size-diff.sh :692 prints driver exited <rc> in run <k> for a driver that exits non-zero; README Exit: NO-VERDICT is a refusal, an unreadable log, null-control drift or missing compile evidence, never a measured side | `NO-VERDICT` |
| D12 | `guard-fn-bare-suffixed` | `guard` | --fn names a function bare and as name@suffix (C-2) | code-size-diff README: refused with exit 2 before any node spawn: a name given both bare and as name@suffix | `NO-VERDICT` |
| D13 | `teeth-wrong-expect` | `teeth` | runner teeth: deliberately wrong expectation must trip DIFF | PROPOSAL section 5: runner teeth control verifies a real DIFF is caught when SAME is expected | `SAME` (teeth: got `DIFF`) |
| D14 | `guard-fn-duplicate` | `guard` | --fn lists the same name@suffix twice (C-2) | code-size-diff README: refused with exit 2 before any node spawn: an exact duplicate in --fn | `NO-VERDICT` |
