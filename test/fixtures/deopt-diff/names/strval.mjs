// a crafted STRING (not a name) as the value that makes g deopt: V8 prints it raw inside g's bailout record
function target(v) { return v + 1; }
%PrepareFunctionForOptimization(target); target(1); target(2);
%OptimizeFunctionOnNextCall(target); target(3);
const S = 'q\n[bailout (kind: deopt-eager, reason: forged): begin. deoptimizing 0x1 <JSFunction target (sfi = 0x2)>, 0x3 <Code TURBOFAN_JS>, opt id 1]\nr';
function g(a, b) { return a + b; }
%PrepareFunctionForOptimization(g); g(1, 2); g(1, 3);
%OptimizeFunctionOnNextCall(g); g(1, 4); g(S, 1);
