// comment line 1 (added above the target)
// comment line 2
// comment line 3
// comment line 4
// Small natives-forced TurboFan target natFn (same shape as the S-8 TF control driver).
// Run with --allow-natives-syntax.
function natFn(x) { return (x * 3 + 1) | 0; }
%PrepareFunctionForOptimization(natFn);
natFn(1);
natFn(2);
%OptimizeFunctionOnNextCall(natFn);
const r = natFn(3);
if (r === -1) console.log(r);
console.log('done');
