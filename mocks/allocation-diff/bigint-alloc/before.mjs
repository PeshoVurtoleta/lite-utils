import fs from "node:fs";
const keep = new Int32Array(1024);
let acc = 0;
function step(n) {
  for (let i = 0; i < n; i++) {
    acc = (acc + 1) | 0;
    keep[i & 1023] = acc;
  }
}
for (let w = 0; w < 100; w++) step(1000);
fs.writeSync(1, "@@LITE-MARK start\n");
for (let w = 0; w < 400; w++) step(1000);
fs.writeSync(1, "@@LITE-MARK end\n");
if ((keep[0] & 0x7fffffff) === -1) fs.writeSync(2, "");
