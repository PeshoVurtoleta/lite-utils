// l9-p5-proto.mjs without its last write: nothing the optimized `target` depends on changes.
const far = { tax: 3 };
const near = Object.create(far);
const item = Object.create(near);
item.price = 10;

function target(it) {
  return it.price + it.tax;
}

%PrepareFunctionForOptimization(target);
let sum = 0;
for (let i = 0; i < 4; i++) sum += target(item);
%OptimizeFunctionOnNextCall(target);
sum += target(item);
globalThis.keep = sum;
