// false-refusal control: g deopts amid many lines of driver output (200 lines before, 200 after, plus text with no line break)
import { writeSync } from 'node:fs';
function target(v) { return v + 1; }
%PrepareFunctionForOptimization(target); target(1); target(2);
%OptimizeFunctionOnNextCall(target); target(3);
function g(a) { return a + 1; }
%PrepareFunctionForOptimization(g); g(1); g(2);
%OptimizeFunctionOnNextCall(g); g(3);
for (let i = 0; i < 200; i++) writeSync(1, 'driver line ' + i + '\n');
writeSync(1, 'no break here ');
g('s');
for (let i = 0; i < 200; i++) writeSync(1, 'after line ' + i + '\n');
