function add(a, b) { return (a << 16) + (b << 16); }
%PrepareFunctionForOptimization(add);
add(1, 2); add(3, 4);
%OptimizeFunctionOnNextCall(add);
add(10, 20);
add(0x4000, 0x4000);
