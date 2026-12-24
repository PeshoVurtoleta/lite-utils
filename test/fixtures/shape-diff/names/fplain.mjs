// the partner of the f* drivers: a function named h
class A { constructor(v) { this.x = v; } }
const O = { "h"(a, b) { const o = { x: a }; o.y = a; const p = { x: a }; p.y = b; const e = [1, 2, 3]; for (let i = 0; i < 3; i++) e[i] = b; return [o, p, e]; } };
const h = O[Object.keys(O)[0]];
function target(v) { return new A(v); }
target(1); target(2);
for (let i = 0; i < 300; i++) h(1, 1.5);
