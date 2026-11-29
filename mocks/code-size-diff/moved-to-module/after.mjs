// The same `hot` body, moved into lib/hot.mjs. Run with --allow-natives-syntax.
import { hot } from './lib/hot.mjs';
%PrepareFunctionForOptimization(hot);
hot(1);
hot(2);
%OptimizeFunctionOnNextCall(hot);
const r = hot(3);
if (r === -1) console.log(r);
console.log('done');
