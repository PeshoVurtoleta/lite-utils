function f1(x) { return (x + 1) | 0; }
function f2(x) { return (x + 2) | 0; }
function f3(x) { return (x + 3) | 0; }
function f4(x) { return (x + 4) | 0; }
function f5(x) { return (x + 5) | 0; }
const fns = [f1, f2, f3, f4, f5];
function m0(fn, x) { return fn(x); }
let s = 0;
for (let i = 0; i < 300000; i++) s = (s + m0(fns[(i + (s & 1)) % 5], i)) | 0;
if (s === -1) console.log(s);
