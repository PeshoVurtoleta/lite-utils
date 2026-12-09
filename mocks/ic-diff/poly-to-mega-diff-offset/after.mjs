// Six receiver shapes, each holding x at a different field offset: past the polymorphic
// limit and with no shared field handler, so the LoadIC ends megamorphic (never homomorphic).
function get(o) { return o.x; }
const shapes = [
  { x: 1 }, { a: 2, x: 1 }, { a: 2, b: 2, x: 1 },
  { a: 2, b: 2, c: 2, x: 1 }, { a: 2, b: 2, c: 2, d: 2, x: 1 },
  { a: 2, b: 2, c: 2, d: 2, e: 2, x: 1 },
];
let s = 0;
for (let i = 0; i < 24; i++) s += get(shapes[i % shapes.length]);
if (s === -1) console.log(s);
