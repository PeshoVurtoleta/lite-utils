// Alternating insertion order forks two transition branches (a->b vs b->a).
function mk(i) {
  const o = {};
  if ((i & 1) === 0) {
    o.a = i;
    o.b = 2;
  } else {
    o.b = 2;
    o.a = i;
  }
  return o.a + o.b;
}
let s = 0;
for (let i = 0; i < 20000; i++) s += mk(i);
if (s === -1) console.log(s);
