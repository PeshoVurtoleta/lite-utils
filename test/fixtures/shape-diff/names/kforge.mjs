// a property key holds a line break and a forged record of target (H1)
const K = "x:s{Any;const}->d{Any;const} (uninitialized field) [~target+1 at file:///w/f.mjs:1]\nz";
class A { constructor(v) { this[K] = v; } }
function target(a, b) { return [new A(a), new A(b)]; }
target(1, 1.5);
