const K = Symbol("k");
function readSym(o) { return o[K]; }
const a = { [K]: 1 };
const b = { a: 1, [K]: 2 };
let s = 0;
for (let i = 0; i < 20; i++) s += readSym(i & 1 ? b : a);
if (s === -1) console.log(s);
