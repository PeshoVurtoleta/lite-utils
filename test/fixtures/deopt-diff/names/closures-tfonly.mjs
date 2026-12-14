// the TurboFan closure of closures-two only, one event
const p = { x: 1 };
function mk() { const o = Object.create(p); return function target() { return o.x + 1; }; }
const c2 = mk();
let acc = 0;
%PrepareFunctionForOptimization(c2); acc += c2(); acc += c2();
%OptimizeFunctionOnNextCall(c2); acc += c2();
p.k = 1;
if (acc === -1) console.log(acc);
