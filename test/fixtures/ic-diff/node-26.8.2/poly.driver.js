'use strict';
// three receiver shapes: the LoadIC site of get sees three maps
function get(o) { return o.x; }
const a = { x: 1 };
const b = { x: 1, y: 2 };
const c = { y: 2, x: 1 };
let s = 0;
for (let i = 0; i < 100; i++) s += get(a) + get(b) + get(c);
if (s !== 300) throw new Error('poly: ' + s);
