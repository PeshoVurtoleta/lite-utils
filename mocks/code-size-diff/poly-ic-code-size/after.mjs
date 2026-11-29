// Target readSum(o) has identical source on both sides; warmed polymorphically on 4 shapes before TurboFan.
// Run with --allow-natives-syntax.
function readSum(o) { return o.a + o.b; }
const s0 = { a: 1, b: 2 };
const s1 = { x: 0, a: 1, b: 2 };
const s2 = { x: 0, y: 0, a: 1, b: 2 };
const s3 = { b: 2, a: 1 };
%PrepareFunctionForOptimization(readSum);
readSum(s0);
readSum(s1);
readSum(s2);
readSum(s3);
readSum(s0);
readSum(s1);
readSum(s2);
readSum(s3);
%OptimizeFunctionOnNextCall(readSum);
const r = readSum(s0);
if (r === -1) console.log(r);
console.log('done');
