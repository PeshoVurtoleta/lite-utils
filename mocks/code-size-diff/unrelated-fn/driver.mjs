// Small natives-forced TurboFan target natFn (same shape as the S-8 TF control driver).
// Run with --allow-natives-syntax. Identical bytes on both sides; ./side.mjs differs.
import './side.mjs';
function natFn(x) { return (x * 3 + 1) | 0; }
%PrepareFunctionForOptimization(natFn);
natFn(1);
natFn(2);
%OptimizeFunctionOnNextCall(natFn);
const r = natFn(3);
if (r === -1) console.log(r);
console.log('done');
