function mul(a, b) { return a * b; }
%PrepareFunctionForOptimization(mul);
mul(1, 2); mul(3, 4);
%OptimizeFunctionOnNextCall(mul);
mul(2, 3);
mul(0, -1);
