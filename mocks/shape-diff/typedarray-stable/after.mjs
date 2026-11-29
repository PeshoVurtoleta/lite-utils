// Float64Array element writes stay stable on doubles (no PACKED_SMI -> PACKED_DOUBLE transition).
const buf = new Float64Array(4);
function mk(i) {
  const carrier = { tag: 1 };
  buf[i & 3] = i + 0.5;
  return buf[i & 3] + carrier.tag;
}
let s = 0;
for (let i = 0; i < 20000; i++) s += mk(i);
if (s === -1) console.log(s);
