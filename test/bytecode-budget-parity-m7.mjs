// test/bytecode-budget-parity-m7.mjs -- the M7 mutant of the G4 parity file (C-M7, Q-L12R-M7STUB (a)). Not a test
// file (npm test runs test/*.test.mjs only); test/bytecode-budget-parity.test.mjs imports it statically, so a missing
// module fails that file instead of skipping a row (LEDGER #196).
// landed true: the root's OPTS line holds --context (L12 G2a). old / new turn the mode on by default (CONTEXT=0 occurs
// exactly once in the root); the M7 row asserts that this mutant reddens the report case.
// (landed false was the stub of the rungs before --context: the row then pins that OPTS holds none.)
export const MUTANT_M7 = { landed: true, old: 'CONTEXT=0', new: 'CONTEXT=1' };
