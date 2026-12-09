'use strict';
// one receiver shape: the LoadIC site of get sees one map
function get(o) { return o.x; }
const a = { x: 1 };
let s = 0;
for (let i = 0; i < 100; i++) s += get(a);
if (s !== 100) throw new Error('mono: ' + s);
