// the partner of opath: the same function named other
const O = { "other"(a) { const o = { x: a }; delete o.x; return o; } };
const h = O[Object.keys(O)[0]];
function target() { return 1; }
for (let i = 0; i < 5; i++) h(i);
