// l9-g03h-before.mjs without its last write.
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
globalThis.keep = sum;
