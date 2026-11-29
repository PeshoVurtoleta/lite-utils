// Target mk keeps a plain extensible array.
function mk(i) {
  const a = [i, 2, 3];
  return a[0] + a[1];
}
let s = 0;
for (let i = 0; i < 5000; i++) s += mk(i);
if (s === -1) console.log(s);
