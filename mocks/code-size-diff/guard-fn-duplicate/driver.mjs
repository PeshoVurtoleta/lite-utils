// Two modules each define `hot`; both are forced to TurboFan. Run with --allow-natives-syntax.
import { hot as ha } from './lib/a.mjs';
import { hot as hb } from './lib/b.mjs';
%PrepareFunctionForOptimization(ha);
%PrepareFunctionForOptimization(hb);
ha(1);
ha(2);
hb(1);
hb(2);
%OptimizeFunctionOnNextCall(ha);
%OptimizeFunctionOnNextCall(hb);
const r = ha(3) + hb(3);
if (r === -1) console.log(r);
console.log('done');
