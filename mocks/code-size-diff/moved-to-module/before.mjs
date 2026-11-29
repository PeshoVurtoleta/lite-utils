// `hot` is defined in the driver itself. Run with --allow-natives-syntax.
function hot(x) { return (x * 3 + 1) | 0; }
%PrepareFunctionForOptimization(hot);
hot(1);
hot(2);
%OptimizeFunctionOnNextCall(hot);
const r = hot(3);
if (r === -1) console.log(r);
console.log('done');
