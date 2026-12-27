let acc = 0;
function via(f, a, b) { return f(a, b); }
const viaW0 = function (a, b) { return (a + b) | 0; };
const viaW1 = function (a, b) { return (a - b) | 0; };
const viaW2 = function (a, b) { return (a ^ b) | 0; };
const viaW3 = function (a, b) { return (a & b) | 0; };
const viaW4 = function (a, b) { return (a | b) | 0; };
const viaW5 = function (a, b) { return (b - a) | 0; };
for (let i = 0; i < 100; i++) acc = (acc + via(viaW0, i, 1) + via(viaW1, i, 1) + via(viaW2, i, 1) + via(viaW3, i, 1) + via(viaW4, i, 1) + via(viaW5, i, 1)) | 0;
const holder = { a: null, b: null, c: null };
function target(a, b) { holder.a = { x: a | 0 }; return (a + b) | 0; }
const tbl = [target, target, target, target, target, target, target, target];
function call(i) { return via(tbl[i & 7], i, i + 1); }
// ten calls: never warm enough for TurboFan
for (let i = 0; i < 10; i++) acc = (acc + call(i)) | 0;
if (acc === 123456789) console.log(acc);
console.log('done');
