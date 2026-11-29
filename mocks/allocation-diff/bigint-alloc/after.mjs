import fs from "node:fs";
const keep = new Array(16);
let acc = 1n << 65n;
function step(n) {
  for (let i = 0; i < n; i++) {
    acc = acc + 1n;
    keep[i & 15] = acc;
  }
}
for (let w = 0; w < 100; w++) step(1000);
fs.writeSync(1, "@@LITE-MARK start\n");
for (let w = 0; w < 160; w++) step(1000);
fs.writeSync(1, "@@LITE-MARK end\n");
if (keep[0] === -1n) fs.writeSync(2, "");
