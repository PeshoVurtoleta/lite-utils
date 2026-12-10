'use strict';
const fs = require('fs');
function make(i) { return { a: i, b: i + 1, c: null }; }
const keep = [];
for (let i = 0; i < 50000; i++) keep.push(make(i));
const ring = new Array(1024).fill(null);
let rk = 0;
function hot(n) {
  for (let i = 0; i < n; i++) {
    const o = make(i);
    if ((i & 1023) === 0) { ring[rk] = o; rk = (rk + 1) & 1023; }
  }
}
hot(20000);
hot(20000);
fs.writeSync(1, '@@LITE-MARK start\n');
hot(400000);
fs.writeSync(1, '@@LITE-MARK end\n');
globalThis.sink = keep.length + ring.length;
