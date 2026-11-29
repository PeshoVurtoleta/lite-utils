// Target mk freezes an array, triggering an elements transition (PACKED_SMI -> PACKED_ELEMENTS).
function mk(i) {
  const a = [i, 2, 3];
  if (i === 100) Object.freeze(a);
  return a[0] + a[1];
}
let s = 0;
for (let i = 0; i < 5000; i++) s += mk(i);
if (s === -1) console.log(s);
