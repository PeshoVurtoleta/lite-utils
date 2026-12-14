// a name with a second (sfi = and a bailout tail, naming a helper (not target)
function target(v) { return v + 1; }
%PrepareFunctionForOptimization(target); target(1); target(2);
%OptimizeFunctionOnNextCall(target); target(3);
const h = { 'helper (sfi = 0x1)>, 0x2 <Code TURBOFAN_JS>, opt id 1': function (x) { return x + 1; } };   // a LITERAL key: V8 prints the name only for a literal key
const f = h['helper (sfi = 0x1)>, 0x2 <Code TURBOFAN_JS>, opt id 1'];
%PrepareFunctionForOptimization(f); f(1); f(2);
%OptimizeFunctionOnNextCall(f); f(3); f('s');
