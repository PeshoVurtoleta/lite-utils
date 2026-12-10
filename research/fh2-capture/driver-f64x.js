'use strict';
// r-fh1 R5: G3_F64 + X throw-away {a, b} objects after `end` (X from env FH1_X; shifts the exit-fence phase).
const fs = require('fs');
function make(i) { return { a: i, b: i + 1, c: null }; }
const keep = [];
for (let i = 0; i < 50000; i++) keep.push(make(i));
const f64 = new Float64Array(1024);
function fill(n) {
  for (let i = 0; i < n; i++) f64[i & 1023] = i * 0.5;
}
for (let k = 0; k < 10; k++) fill(100000);
fs.writeSync(1, '@@LITE-MARK start\n');
fill(4000000);
fs.writeSync(1, '@@LITE-MARK end\n');
const X = Number(process.env.FH1_X || 0);
for (let i = 0; i < X; i++) globalThis.fh1o = { a: i, b: i };
globalThis.sink = keep.length + f64[7];
