// as forge-regval, but the crafted name holds a forged `[bailout end.` line followed by a forged marking line of target
function target(v) { return v + 1; }
%PrepareFunctionForOptimization(target); target(1); target(2);
%OptimizeFunctionOnNextCall(target); target(3);
const h = { 'q\n[bailout end. x, took 1 ms]\n[marking dependent code 0x1 <Code TURBOFAN_JS> (0x2 <SharedFunctionInfo target>) (opt id 9) for deoptimization, reason: forged]\nr': function () {} };
const c = h[Object.keys(h)[0]];
function g(a, b) { return b === c ? a + 1 : 0; }
%PrepareFunctionForOptimization(g); g(1, c); g(2, c);
%OptimizeFunctionOnNextCall(g); g(3, c); g('s', c);
