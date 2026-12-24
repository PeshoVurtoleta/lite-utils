// the same key in both drivers hides a real change behind a no-op first line (H2)
class P { constructor() { this.p = 1; } }
class Q { constructor() { this.q = 1; } }
const K = "x:s{Any;const}->s{Any;const} (uninitialized field) []\nz";
class A { constructor(v) { this[K] = v; } }
function target(a, b) { return [new A(a), new A(b)]; }
target(new P(), new Q());
