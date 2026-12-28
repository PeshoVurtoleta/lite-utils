// variant 2 (warm-up = 3000 short calls, so run() gets a regular optimizing compile, not OSR): K-INL: the object is built in make(); EA can remove it only once make() is inlined into hot()
import fs from "node:fs";
function make(i) { return { a: i, b: i + 1 }; }
function hot(i) { const p = make(i); return (p.a + p.b) | 0; }
function run(n) { let acc = 0; for (let i = 0; i < n; i++) acc = (acc + hot(i)) | 0; return acc; }
let s = 0; for (let j = 0; j < 3000; j++) s = (s + run(100)) | 0;
fs.writeSync(1, "@@LITE-MARK start\n");
s = (s + run(300000)) | 0;
fs.writeSync(1, "@@LITE-MARK end\n");
if (s === 7) fs.writeSync(2, "");
