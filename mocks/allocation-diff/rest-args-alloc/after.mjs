import fs from "node:fs";
const keep = new Array(1024);
function collect(...args) {
  return args;
}
for (let i = 0; i < 100000; i++) keep[i & 1023] = collect(i, (i + 1) | 0);
fs.writeSync(1, "@@LITE-MARK start\n");
for (let i = 0; i < 300000; i++) keep[i & 1023] = collect(i, (i + 1) | 0);
fs.writeSync(1, "@@LITE-MARK end\n");
if (keep[0][0] === -1) fs.writeSync(2, "");
