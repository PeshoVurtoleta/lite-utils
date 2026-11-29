// Object.defineProperty reconfigures data property a to an accessor -> target MAP_NORMALIZE AccessorsOverwritingNonAccessors.
function mk(i) {
  const o = { a: 1 };
  if (i === 0) Object.defineProperty(o, "a", { get() { return 1; }, configurable: true });
  return o.a + i;
}
let s = 0;
for (let i = 0; i < 20000; i++) s += mk(i);
if (s === -1) console.log(s);
