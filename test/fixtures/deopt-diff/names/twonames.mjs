// three natural names: one with a line break, one with ` > `, one with brackets; each optimized and deoptimized once
function target(v) { return v + 1; }
%PrepareFunctionForOptimization(target); target(1); target(2);
%OptimizeFunctionOnNextCall(target); target(3);
const h = {
  'line one\nline two': function (x) { return x + 1; },
  'ul > li': function (x) { return x + 1; },
  'a [b] c': function (x) { return x + 1; },
};
for (const k in h) {
  const f = h[k];
  %PrepareFunctionForOptimization(f); f(1); f(2);
  %OptimizeFunctionOnNextCall(f); f(3); f('s');
}
