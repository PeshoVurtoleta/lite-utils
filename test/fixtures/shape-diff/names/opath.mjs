// a function named target /a/b (H6)
const O = { "target /a/b"(a) { const o = { x: a }; delete o.x; return o; } };
const h = O[Object.keys(O)[0]];
function target() { return 1; }
for (let i = 0; i < 5; i++) h(i);
