// test/bytecode-budget-parity-m7.mjs -- the M7 mutant of the G4 parity file (C-M7, Q-L12R-M7STUB (a)). Not a test
// file (npm test runs test/*.test.mjs only); test/bytecode-budget-parity.test.mjs imports it statically, so a missing
// module fails that file instead of skipping a row (LEDGER #196).
// The stub: landed false while the root's OPTS line has no --context; the M7 row then pins that OPTS holds none.
// The rung that adds --context to OPTS (G2a B1) replaces this export in the same commit with the real mutant,
// { landed: true, old: <the one-match CONTEXT=0 anchor>, new: <the same text with CONTEXT=1> }; the row then asserts
// the mutant reddens the report case.
export const MUTANT_M7 = { landed: false };
