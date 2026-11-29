// Field o.x stays const Smi across 20000 calls.
function mk(i) {
  const o = { x: i | 0, y: 1 };
  return o.x + o.y;
}
let s = 0;
for (let i = 0; i < 20000; i++) s += mk(i);
if (s === -1) console.log(s);
