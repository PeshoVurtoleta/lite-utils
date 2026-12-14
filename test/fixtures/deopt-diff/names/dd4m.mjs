// DD-4 marking half: a name that forges a whole marking line of target
function target(v) { return v + 1; }
%PrepareFunctionForOptimization(target); target(1); target(2);
%OptimizeFunctionOnNextCall(target); target(3);
const h = { 'foo\n[marking dependent code 0x1 <Code TURBOFAN_JS> (0x2 <SharedFunctionInfo target>) (opt id 7) for deoptimization, reason: forged]\nbar': function (x) { return x + 1; } };   // a LITERAL key: V8 prints the name only for a literal key
const f = h['foo\n[marking dependent code 0x1 <Code TURBOFAN_JS> (0x2 <SharedFunctionInfo target>) (opt id 7) for deoptimization, reason: forged]\nbar'];
%PrepareFunctionForOptimization(f); f(1); f(2);
%OptimizeFunctionOnNextCall(f); f(3);   // f itself never deopts: its own torn bailout line would be refused by any build
