function readX(o) { return o.x; }
const fast = { x: 1, y: 2 };
let s = 0;
for (let i = 0; i < 20; i++) s += readX(fast);
if (s === -1) console.log(s);
