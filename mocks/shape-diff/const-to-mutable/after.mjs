// Mutating o.x with another Smi generalizes const -> mutable without changing Smi representation.
function mk(i) {
  const o = { x: i | 0, y: 1 };
  o.x = (i + 1) | 0;
  return o.x + o.y;
}
let s = 0;
for (let i = 0; i < 20000; i++) s += mk(i);
if (s === -1) console.log(s);
