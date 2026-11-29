// Target natFn at TurboFan, small body. Run with --allow-natives-syntax.
function natFn(x) { return (x * 3 + 1) | 0; }
%PrepareFunctionForOptimization(natFn);
natFn(1);
natFn(2);
%OptimizeFunctionOnNextCall(natFn);
const r = natFn(3);
if (r === -1) console.log(r);
console.log('done');
