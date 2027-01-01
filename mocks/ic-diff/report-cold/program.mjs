// read is warm (one receiver shape: monomorphic); clear exists and is never called, so V8 logs no IC line for it.
// clear is named first in --fn: its NO-VERDICT must not hide the sites of read.
function clear(o) { o.x = 0; }
function read(o) { return o.x; }
const a = { x: 1 };
let s = 0;
for (let i = 0; i < 20; i++) s += read(a);
if (s === -1) clear(a);
