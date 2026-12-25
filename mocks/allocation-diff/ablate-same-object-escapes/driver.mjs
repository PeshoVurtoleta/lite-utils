import fs from "node:fs";
const keep = new Array(1024).fill(null);
function hot(i) { const p = { a: i, b: i + 1 }; keep[i & 1023] = p; return (p.a + p.b) | 0; }
function run(n) { let acc = 0; for (let i = 0; i < n; i++) acc = (acc + hot(i)) | 0; return acc; }
let sum = 0;
for (let k = 0; k < 3000; k++) sum = (sum + run(100)) | 0;
fs.writeSync(1, "@@LITE-MARK start\n");
sum = (sum + run(300000)) | 0;
fs.writeSync(1, "@@LITE-MARK end\n");
if (sum === 7) fs.writeSync(2, "");
