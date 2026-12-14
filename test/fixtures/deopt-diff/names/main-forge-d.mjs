// a compiled function whose name forges a whole bailout line of target
function target(v) { return v + 1; }
%PrepareFunctionForOptimization(target); target(1); target(2);
%OptimizeFunctionOnNextCall(target); target(3);
const h = { 'foo\n[bailout (kind: deopt-eager, reason: forged): begin. deoptimizing 0x1 <JSFunction target (sfi = 0x2)>, 0x3 <Code TURBOFAN_JS>, opt id 1]\nbar': function (x) { return x + 1; } };   // a LITERAL key: V8 prints the name only for a literal key
const f = h['foo\n[bailout (kind: deopt-eager, reason: forged): begin. deoptimizing 0x1 <JSFunction target (sfi = 0x2)>, 0x3 <Code TURBOFAN_JS>, opt id 1]\nbar'];
%PrepareFunctionForOptimization(f); f(1); f(2);
%OptimizeFunctionOnNextCall(f); f(3);   // f itself never deopts: its own torn bailout line would be refused by any build
