// Array stays PACKED_DOUBLE_ELEMENTS across 20000 calls.
function mk(i) {
  const a = [1.5, 2.5];
  a[0] = i + 0.5;
  return a[0];
}
let s = 0;
for (let i = 0; i < 20000; i++) s += mk(i);
if (s === -1) console.log(s);
