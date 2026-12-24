// As before.mjs, but a full collection drops the replaced Maglev code before the write.
class Shelf {}
Shelf.prototype.depth = 4;
class Rack extends Shelf {}
class Box extends Rack {}
const box = new Box();
function target(b) { return b.depth + 2; }
let total = 0;
for (let i = 0; i < 80000; i++) total += target(box);
gc();
Rack.prototype.depth = 5;
globalThis.keep = [total, box, target];
