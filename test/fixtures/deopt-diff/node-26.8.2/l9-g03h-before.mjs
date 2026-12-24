// Only the Maglev code of `target` depends on the shape of `Cell`; a fractional `v` changes that shape.
class Cell {
  constructor(v) {
    this.v = v;
  }
}
const cells = [new Cell(4), new Cell(9)];
cells[0].v = 6;

function target(c) {
  return c.v + 1;
}

let sum = 0;
for (let i = 0; i < 80000; i++) sum += target(cells[i % 2]);
cells[0].v = 0.5;
globalThis.keep = sum;
