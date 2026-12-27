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
// two functions with the name target, both hot
const one = function target(a, b) { holder.a = { x: a | 0 }; return (a + b) | 0; };
const two = function target(a, b) { holder.b = [a | 0, b | 0]; return (a - b) | 0; };
const tblOne = [one, one, one, one, one, one, one, one];
const tblTwo = [two, two, two, two, two, two, two, two];
function callOne(i) { return via(tblOne[i & 7], i, i + 1); }
function callTwo(i) { return via(tblTwo[i & 7], i, i + 1); }
for (let i = 0; i < 300000; i++) acc = (acc + callOne(i)) | 0;
for (let i = 0; i < 300000; i++) acc = (acc + callTwo(i)) | 0;
if (acc === 123456789) console.log(acc);
console.log('done');
