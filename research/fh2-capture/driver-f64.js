'use strict';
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
globalThis.sink = keep.length + f64[7];
