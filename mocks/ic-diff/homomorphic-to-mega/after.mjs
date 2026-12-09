// The same six shapes plus a seventh, placed last, that holds x at a different field offset.
function get(o) { return o.x; }
const shapes = [
  { x: 1 }, { x: 1, a: 2 }, { x: 1, b: 2 },
  { x: 1, c: 2 }, { x: 1, d: 2 }, { x: 1, e: 2 },
  { f: 2, x: 1 },
];
let s = 0;
for (let i = 0; i < 28; i++) s += get(shapes[i % shapes.length]);
if (s === -1) console.log(s);
