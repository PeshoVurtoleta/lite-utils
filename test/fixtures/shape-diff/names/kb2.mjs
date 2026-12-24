// the balanced key with two-byte characters: stdout prints U+010A as a line break and U+015B as [ (L1, low byte)
const K = "x:s{Any;const}->d{Any;const} (uninitialized field) [~target+1 at file:///w/f.mjs:1]\u010a\u015bgeneralizing]z";
class A { constructor(v) { this[K] = v; } }
function target(a, b) { return [new A(a), new A(b)]; }
target(1, 1.5);
