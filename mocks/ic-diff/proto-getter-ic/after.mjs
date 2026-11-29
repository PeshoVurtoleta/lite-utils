function readX(o) { return o.x; }
const a = { x: 1 };
const proto = { get x() { return 2; } };
const b = Object.create(proto);
let s = 0;
for (let i = 0; i < 20; i++) s += readX(i & 1 ? b : a);
if (s === -1) console.log(s);
