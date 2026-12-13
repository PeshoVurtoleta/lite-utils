import { RoaringSet } from "./LogLogN.js";
const s = new RoaringSet(1 << 20);
for (let i = 0; i < 6000; i++) s.add(i * 3);
let acc = 0;
acc += s.has(9) ? 1 : 0;
acc += s.min() + s.max();
acc += s.successor(10) + s.predecessor(500);
s.delete(9);
if (acc === -999999999) console.log("unreachable");
