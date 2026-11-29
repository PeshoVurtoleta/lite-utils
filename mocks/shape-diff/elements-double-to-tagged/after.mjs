// Writing an object transitions the array from PACKED_DOUBLE_ELEMENTS to PACKED_ELEMENTS.
const obj = { v: 1 };
function mk(i) {
  const a = [1.5, 2.5];
  a[0] = obj;
  return a[0].v + i;
}
let s = 0;
for (let i = 0; i < 20000; i++) s += mk(i);
if (s === -1) console.log(s);
