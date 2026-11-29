// Outer target outer(x) has identical source on both sides; medium helper(x) inlines into outer.
// Run with --allow-natives-syntax.
function helper(x) {
  let a = (x + 1) | 0;
  a = (a * 3 + 2) | 0;
  a = (a ^ (x >> 1)) | 0;
  a = (a + 5) | 0;
  a = (a ^ (x << 1)) | 0;
  a = (a + 7) | 0;
  a = (a * 5 + 3) | 0;
  a = (a ^ (x >>> 2)) | 0;
  a = (a + 11) | 0;
  a = (a ^ 0x5a) | 0;
  a = (a + 13) | 0;
  a = (a * 7 + 1) | 0;
  a = (a ^ (x >> 2)) | 0;
  a = (a + 17) | 0;
  return (a ^ 0x33) | 0;
}
function outer(x) { return (helper(x) ^ (x * 3 + 1)) | 0; }
%PrepareFunctionForOptimization(helper);
%PrepareFunctionForOptimization(outer);
outer(1);
outer(2);
%OptimizeFunctionOnNextCall(outer);
const r = outer(3);
if (r === -1) console.log(r);
console.log('done');
