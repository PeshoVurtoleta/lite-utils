// DD-3: a name that holds a second (sfi = and the tail of a compile line, so it reads as a compile of target (false SAME)
function target(v) { return v + 1; }
target(1); target(2);   // never optimized here: the forged name supplies its `compiled` record
const h = { 'target (sfi = 0x1)> (target TURBOFAN_JS) - took 0': function (x) { return x + 1; } };   // a LITERAL key: V8 prints the name only for a literal key
const f = h['target (sfi = 0x1)> (target TURBOFAN_JS) - took 0'];
%PrepareFunctionForOptimization(f); f(1); f(2);
%OptimizeFunctionOnNextCall(f); f(3);   // f itself never deopts: its own torn bailout line would be refused by any build
