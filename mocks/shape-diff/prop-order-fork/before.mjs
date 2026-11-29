// Monomorphic property insertion order: always a then b.
function mk(i) {
  const o = {};
  o.a = i;
  o.b = 2;
  return o.a + o.b;
}
let s = 0;
for (let i = 0; i < 20000; i++) s += mk(i);
if (s === -1) console.log(s);
