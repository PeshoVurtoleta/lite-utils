// two closures of ONE source function (one Maglev, one TurboFan) invalidated by ONE event
const p = { x: 1 };
function mk() { const o = Object.create(p); return function target() { return o.x + 1; }; }
const c1 = mk(), c2 = mk();
let acc = 0;
%PrepareFunctionForOptimization(c1); acc += c1(); acc += c1();
%OptimizeMaglevOnNextCall(c1); acc += c1();
%PrepareFunctionForOptimization(c2); acc += c2(); acc += c2();
%OptimizeFunctionOnNextCall(c2); acc += c2();
p.k = 1;
if (acc === -1) console.log(acc);
