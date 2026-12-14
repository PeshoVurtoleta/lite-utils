// control of glue-forge: g deopts right after the driver wrote text with no line break (V8's bailout head is glued to it)
import { writeSync } from 'node:fs';
function target(v) { return v + 1; }
%PrepareFunctionForOptimization(target); target(1); target(2);
%OptimizeFunctionOnNextCall(target); target(3);
function g(a) { return a + 1; }
%PrepareFunctionForOptimization(g); g(1); g(2);
%OptimizeFunctionOnNextCall(g); g(3); writeSync(1, '....'); g('s');
