// V8 prints `[disabled optimization for 0x.. <SharedFunctionInfo NAME>, reason: ..]` with the name raw: a line break in it
function target(v) { return v + 1; }
%PrepareFunctionForOptimization(target); target(1); target(2);
%OptimizeFunctionOnNextCall(target); target(3);
const h = { 'dis\nabled': function () { return 1; } };
const f = h['dis\nabled'];
%NeverOptimizeFunction(f); f();
