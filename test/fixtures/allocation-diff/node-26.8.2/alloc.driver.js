'use strict';
// young allocation in the window: 200000 small objects, kept reachable (no escape analysis)
const fs = require('fs');
const keep = new Array(1024);
function make(i) { return { a: i, b: i + 1 }; }
fs.writeSync(1, '@@LITE-MARK start\n');
for (let i = 0; i < 200000; i++) keep[i & 1023] = make(i);
fs.writeSync(1, '@@LITE-MARK end\n');
if (keep[0].b - keep[0].a !== 1) throw new Error('alloc');
