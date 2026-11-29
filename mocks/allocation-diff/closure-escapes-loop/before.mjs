import fs from "node:fs";
const keep = new Int32Array(1024);
function run(n) {
  let acc = 0;
  for (let i = 0; i < n; i++) {
    let x = (i + 1) | 0;
    acc = (acc + x) | 0;
    keep[i & 1023] = acc;
  }
  return acc;
}
let s = 0;
for (let w = 0; w < 100; w++) s = (s + run(1000)) | 0;
fs.writeSync(1, "@@LITE-MARK start\n");
for (let w = 0; w < 300; w++) s = (s + run(1000)) | 0;
fs.writeSync(1, "@@LITE-MARK end\n");
if ((keep[0] & 0x7fffffff) === -1 || (s & 0x7fffffff) === -1) fs.writeSync(2, "");
