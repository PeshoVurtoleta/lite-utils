function f1(x) { return (x + 1) | 0; }
function m0(fn, x) { return fn(x); }
let s = 0;
for (let i = 0; i < 300000; i++) s = (s + m0(f1, i)) | 0;
if (s === -1) console.log(s);
