// a function name holds line breaks and whole forged lines
class A { constructor(v) { this.x = v; } }
const O = { "q+1 at /x:1]\n[generalizing]x:s{Any;const}->d{Any;const} (uninitialized field) [~target+1 at file:///w/f.mjs:1]\n[generalizing]y:s{Any;const}->s{Any;const} (uninitialized field) [~q"(a, b) { const o = { x: a }; o.y = a; const p = { x: a }; p.y = b; const e = [1, 2, 3]; for (let i = 0; i < 3; i++) e[i] = b; return [o, p, e]; } };
const h = O[Object.keys(O)[0]];
function target(v) { return new A(v); }
target(1); target(2);
for (let i = 0; i < 300; i++) h(1, 1.5);
