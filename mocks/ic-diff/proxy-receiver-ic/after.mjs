function readX(o) { return o.x; }
const shapes = [
  { x: 1 },
  { x: 1, a: 1 },
  { x: 1, b: 1 },
  { x: 1, c: 1 },
  new Proxy({ x: 1 }, { get(t, p) { return t[p]; } }),
];
let s = 0;
for (let i = 0; i < 20; i++) s += readX(shapes[i % shapes.length]);
if (s === -1) console.log(s);
