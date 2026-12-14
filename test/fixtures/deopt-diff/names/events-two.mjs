// one function, two events: Maglev code invalidated, then TurboFan code of the same function invalidated
const p = { x: 1 }, o = Object.create(p);
function target(v) { return v.x + 1; }
let acc = 0;
%PrepareFunctionForOptimization(target); acc += target(o); acc += target(o);
%OptimizeMaglevOnNextCall(target); acc += target(o);
p.j = 1;
acc += target(o); acc += target(o);
%OptimizeFunctionOnNextCall(target); acc += target(o);
p.k = 1;
if (acc === -1) console.log(acc);
