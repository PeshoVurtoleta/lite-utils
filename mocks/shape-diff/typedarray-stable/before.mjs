// Float64Array element writes stay stable on Smis; constant carrier object provides execution evidence.
const buf = new Float64Array(4);
function mk(i) {
  const carrier = { tag: 1 };
  buf[i & 3] = i | 0;
  return buf[i & 3] + carrier.tag;
}
let s = 0;
for (let i = 0; i < 20000; i++) s += mk(i);
if (s === -1) console.log(s);
