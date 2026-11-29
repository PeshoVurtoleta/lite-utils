function readX(o) { return o.x; }
const fast = { x: 1, y: 2 };
const dict = Object.create(null);
dict.x = 1;
dict.y = 2;
delete dict.y;
let s = 0;
for (let i = 0; i < 20; i++) s += readX(i & 1 ? dict : fast);
if (s === -1) console.log(s);
