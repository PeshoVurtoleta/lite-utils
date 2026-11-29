// Target run(x) wraps work(x) in try { ... } catch (e) { return -1; } -> larger native code size.
// Run with --allow-natives-syntax.
function work(x) {
  if (x < 0) throw new RangeError('neg');
  return (x * 3 + 1) | 0;
}
function run(x) {
  try {
    return (work(x) + 1) | 0;
  } catch (e) {
    return -1;
  }
}
%PrepareFunctionForOptimization(work);
try { work(-1); } catch {}
%PrepareFunctionForOptimization(run);
run(1);
run(2);
%OptimizeFunctionOnNextCall(run);
const r = run(3);
if (r === -1) console.log(r);
console.log('done');
