// a name that breaks the line and only carries the tail of a compile line
function target(v) { return v + 1; }
%PrepareFunctionForOptimization(target); target(1); target(2);
%OptimizeFunctionOnNextCall(target); target(3);
const h = { 'zz\n (sfi = 0x2)> (target TURBOFAN_JS) - took 1 ms]': function (x) { return x + 1; } };   // a LITERAL key: V8 prints the name only for a literal key
const f = h['zz\n (sfi = 0x2)> (target TURBOFAN_JS) - took 1 ms]'];
%PrepareFunctionForOptimization(f); f(1); f(2);
%OptimizeFunctionOnNextCall(f); f(3);   // f itself never deopts: its own torn bailout line would be refused by any build
