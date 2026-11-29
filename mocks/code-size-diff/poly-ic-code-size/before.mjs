// Target readSum(o) has identical source on both sides; warmed monomorphically before TurboFan.
// Run with --allow-natives-syntax.
function readSum(o) { return o.a + o.b; }
const s0 = { a: 1, b: 2 };
%PrepareFunctionForOptimization(readSum);
readSum(s0);
readSum(s0);
readSum(s0);
readSum(s0);
%OptimizeFunctionOnNextCall(readSum);
const r = readSum(s0);
if (r === -1) console.log(r);
console.log('done');
