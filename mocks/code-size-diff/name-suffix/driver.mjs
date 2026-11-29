// Two modules each define hot; both are forced to TurboFan (run with --allow-natives-syntax).
import { hot as hotA } from './lib/a.mjs';
import { hot as hotB } from './lib/b.mjs';
%PrepareFunctionForOptimization(hotA);
hotA(1);
hotA(2);
%OptimizeFunctionOnNextCall(hotA);
hotA(3);
%PrepareFunctionForOptimization(hotB);
hotB(1);
hotB(2);
%OptimizeFunctionOnNextCall(hotB);
hotB(3);
console.log('done');
