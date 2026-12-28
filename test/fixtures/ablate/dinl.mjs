// K-DINL: inner() is inlined into outer() by default; a new map then reaches inner(o)
function inner(o) { return o.x + 1; }
function outer(o) { return inner(o) * 2; }
const A = { x: 1 };
let s = 0;
for (let i = 0; i < 200000; i++) s = (s + outer(A)) | 0;
const B = { y: 0, x: 2 };
for (let i = 0; i < 10; i++) s = (s + outer(B)) | 0;
if (s === 7) console.error("");
