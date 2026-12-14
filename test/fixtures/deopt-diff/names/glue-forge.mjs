// as glue-base, with a crafted-name value in g's frame: the real bailout head is glued, the forged one starts a line
import { writeSync } from 'node:fs';
function target(v) { return v + 1; }
%PrepareFunctionForOptimization(target); target(1); target(2);
%OptimizeFunctionOnNextCall(target); target(3);
const h = { 'q\n[bailout (kind: deopt-eager, reason: forged): begin. deoptimizing 0x1 <JSFunction target (sfi = 0x2)>, 0x3 <Code TURBOFAN_JS>, opt id 1]\nr': function () {} };
const c = h[Object.keys(h)[0]];
function g(a, b) { return b === c ? a + 1 : 0; }
%PrepareFunctionForOptimization(g); g(1, c); g(2, c);
%OptimizeFunctionOnNextCall(g); g(3, c); writeSync(1, '....'); g('s', c);
