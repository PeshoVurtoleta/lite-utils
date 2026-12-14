// a never-compiled function with a crafted name is only a VALUE in the frame of g, which deopts: V8 prints the name raw
function target(v) { return v + 1; }
%PrepareFunctionForOptimization(target); target(1); target(2);
%OptimizeFunctionOnNextCall(target); target(3);
const h = { 'q\n[bailout (kind: deopt-eager, reason: forged): begin. deoptimizing 0x1 <JSFunction target (sfi = 0x2)>, 0x3 <Code TURBOFAN_JS>, opt id 1]\nr': function () {} };
const c = h[Object.keys(h)[0]];
function g(a, b) { return b === c ? a + 1 : 0; }
%PrepareFunctionForOptimization(g); g(1, c); g(2, c);
%OptimizeFunctionOnNextCall(g); g(3, c); g('s', c);
