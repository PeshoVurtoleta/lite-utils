// the partner of plain with no generalization
const K = "plain";
class A { constructor(v) { this[K] = v; } }
function target(a, b) { return [new A(a), new A(b)]; }
target(1, 2);
