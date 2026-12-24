// `target` becomes hot in a plain loop: Maglev code first, TurboFan code after it (Node 22: TurboFan only).
// Then a prototype between `box` and `depth` gets its own `depth`, which invalidates all code of `target` that is left.
class Shelf {}
Shelf.prototype.depth = 4;
class Rack extends Shelf {}
class Box extends Rack {}
const box = new Box();
function target(b) { return b.depth + 2; }
let total = 0;
for (let i = 0; i < 80000; i++) total += target(box);
Rack.prototype.depth = 5;
globalThis.keep = [total, box, target];
