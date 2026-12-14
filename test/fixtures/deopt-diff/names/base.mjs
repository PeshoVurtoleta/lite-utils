// names fixtures: the shared "before" side of every forge row (target is optimized once, nothing invalidates it)
function target(v) { return v + 1; }
%PrepareFunctionForOptimization(target); target(1); target(2);
%OptimizeFunctionOnNextCall(target); target(3);
