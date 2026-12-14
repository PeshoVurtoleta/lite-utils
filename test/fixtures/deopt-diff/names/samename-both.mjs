// two classes, same method name `read`: Box.read is Maglev code, Cell.read is TurboFan code; two events invalidate both
class Box { constructor(p) { this.o = Object.create(p); } read() { return this.o.x + 1; } }
class Cell { constructor(p) { this.o = Object.create(p); } read() { return this.o.x + 2; } }
const p1 = { x: 1 }, p2 = { x: 2 };
const a = new Box(p1), b = new Cell(p2);
let acc = 0;
const ra = a.read, rb = b.read;
%PrepareFunctionForOptimization(ra); acc += a.read(); acc += a.read();
%OptimizeMaglevOnNextCall(ra); acc += a.read();
%PrepareFunctionForOptimization(rb); acc += b.read(); acc += b.read();
%OptimizeFunctionOnNextCall(rb); acc += b.read();
p1.k = 1;
p2.k = 1;
if (acc === -1) console.log(acc);
