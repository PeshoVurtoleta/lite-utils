// Object keeps property a as a plain data property.
function mk(i) {
  const o = { a: 1 };
  return o.a + i;
}
let s = 0;
for (let i = 0; i < 20000; i++) s += mk(i);
if (s === -1) console.log(s);
