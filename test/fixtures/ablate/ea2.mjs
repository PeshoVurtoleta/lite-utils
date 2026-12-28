// variant 2 (warm-up = 3000 short calls, so run() gets a regular optimizing compile, not OSR): K-EA: a non-escaping {a,b} per call; escape analysis may scalar-replace it (window young 0)
import fs from "node:fs";
function hot(i) { const p = { a: i, b: i + 1 }; return (p.a + p.b) | 0; }
function run(n) { let acc = 0; for (let i = 0; i < n; i++) acc = (acc + hot(i)) | 0; return acc; }
let s = 0; for (let j = 0; j < 3000; j++) s = (s + run(100)) | 0;
fs.writeSync(1, "@@LITE-MARK start\n");
s = (s + run(300000)) | 0;
fs.writeSync(1, "@@LITE-MARK end\n");
if (s === 7) fs.writeSync(2, "");
