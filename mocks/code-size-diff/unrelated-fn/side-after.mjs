// After side only: a non-target function other, forced to TurboFan (run with --allow-natives-syntax).
function other(y) { return (y ^ 5) + 1; }
%PrepareFunctionForOptimization(other);
other(1);
other(2);
%OptimizeFunctionOnNextCall(other);
other(3);
