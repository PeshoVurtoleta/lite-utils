// get sees six receiver shapes that hold x at different field offsets, so its LoadIC ends megamorphic
// (never homomorphic); read sees one shape, so its LoadIC stays monomorphic.
function get(o) { return o.x; }
function read(o) { return o.x; }
const shapes = [
  { x: 1 }, { a: 2, x: 1 }, { a: 2, b: 2, x: 1 },
  { a: 2, b: 2, c: 2, x: 1 }, { a: 2, b: 2, c: 2, d: 2, x: 1 },
  { a: 2, b: 2, c: 2, d: 2, e: 2, x: 1 },
];
let s = 0;
for (let i = 0; i < 24; i++) s += get(shapes[i % shapes.length]) + read(shapes[0]);
if (s === -1) console.log(s);
