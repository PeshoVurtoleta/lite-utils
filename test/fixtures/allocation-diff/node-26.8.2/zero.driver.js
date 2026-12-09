'use strict';
// no young allocation in the window: integer arithmetic only
const fs = require('fs');
function step(n) { let s = 0; for (let i = 0; i < n; i++) s += i & 7; return s; }
step(1000);
fs.writeSync(1, '@@LITE-MARK start\n');
const s = step(100000);
fs.writeSync(1, '@@LITE-MARK end\n');
if (s !== 350000) throw new Error('zero: ' + s);
