// the balanced key is a class prototype method: no map row names it, only map-details does (L1m)
class A { constructor(v) { this.p = v; } "x:s{Any;const}->d{Any;const} (uninitialized field) [~target+1 at file:///w/f.mjs:1]\n[generalizing]z"() {} }
const K = Object.getOwnPropertyNames(A.prototype).pop();
function target(v) { A.prototype[K] = v; return new A(1); }
target(1); target(1.5); target("s");
