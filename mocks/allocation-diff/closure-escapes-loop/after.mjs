import fs from "node:fs";
const keep = new Array(16);
function run(n) {
  for (let i = 0; i < n; i++) {
    let x = (i + 1) | 0;
    keep[i & 15] = () => x;
  }
}
for (let w = 0; w < 100; w++) run(1000);
fs.writeSync(1, "@@LITE-MARK start\n");
for (let w = 0; w < 80; w++) run(1000);
fs.writeSync(1, "@@LITE-MARK end\n");
if (keep[0]() === -1) fs.writeSync(2, "");
