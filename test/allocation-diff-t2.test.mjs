// test/allocation-diff-t2.test.mjs -- the second part of the mutants of the self-test rows 1-112 of `allocation-diff.sh --self-test`, in a
// file and a pool of their own: node 22 applies --test-timeout to a whole file, and all the mutants in one file came close to it.
// The mutants, the list of this file (LISTS) and the code that starts and judges them are in allocation-diff-mutants.mjs. The first
// part, and the checks of the whole table (rows, anchors, lists), are in allocation-diff.test.mjs.
// TIER: DETERMINISTIC (no V8 spawn: the self-test runs its own fake node and fake d8).
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from 'node:test';
import { C, skip, selfTestsAtOnce, launch, lazy, assertGreen, assertClean } from './allocation-diff-kill.mjs';
import { LISTS, assertRegistered, mutantPool } from './allocation-diff-mutants.mjs';

// self-tests in flight at once. The other two mutant files may run beside this one: allocation-diff.test.mjs adds 6,
// allocation-diff-d8.test.mjs adds 3, so 15 at most.
const PAR = 6;
selfTestsAtOnce(PAR);
const base = lazy(() => launch('baseline', [['#!/usr/bin/env bash\n', '#!/usr/bin/env bash\n']]));
const POOL = mutantPool({ ids: LISTS['allocation-diff-t2.test.mjs'], base });

POOL.register();

test('allocation-diff-t2.test.mjs made the kill and revert tests of its list, no more and no less', () => {
    assertRegistered(import.meta.url, POOL.registered);
});
test(`allocation-diff-t2.test.mjs: the unmutated copy, the baseline of its revert checks, passes all ${C} checks and leaves TMPDIR empty`, { skip }, async () => {
    const r = await base();
    assertGreen(r);
    assertClean(r);
});
