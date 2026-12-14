// the TurboFan half of events-two only (one event)
const p = { x: 1 }, o = Object.create(p);
function target(v) { return v.x + 1; }
let acc = 0;
%PrepareFunctionForOptimization(target); acc += target(o); acc += target(o);
%OptimizeFunctionOnNextCall(target); acc += target(o);
p.k = 1;
if (acc === -1) console.log(acc);
