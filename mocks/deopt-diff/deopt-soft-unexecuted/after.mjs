const obj = { a: 10, b: 20 };
function branch(x, o) {
  if (x > 100) return o.a + o.b;
  return x + 1;
}
%PrepareFunctionForOptimization(branch);
branch(1, obj); branch(2, obj);
%OptimizeFunctionOnNextCall(branch);
branch(3, obj);
branch(200, obj);
