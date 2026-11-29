new ArrayBuffer(8).transfer();
const ab = new ArrayBuffer(16);
const ta = new Int32Array(ab);
ta[0] = 7;
function load(v) { return v[0] + 1; }
%PrepareFunctionForOptimization(load);
load(ta); load(ta);
%OptimizeFunctionOnNextCall(load);
load(ta);
ab.transfer();
load(ta);
