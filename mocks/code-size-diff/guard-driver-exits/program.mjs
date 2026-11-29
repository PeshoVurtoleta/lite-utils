// Imports ./dep.mjs; the case stages dep.mjs on the before side only. Run with --allow-natives-syntax.
import { K } from './dep.mjs';
function hot(x) { return (x * K + 1) | 0; }
%PrepareFunctionForOptimization(hot);
hot(1);
hot(2);
%OptimizeFunctionOnNextCall(hot);
const r = hot(3);
if (r === -1) console.log(r);
console.log('done');
