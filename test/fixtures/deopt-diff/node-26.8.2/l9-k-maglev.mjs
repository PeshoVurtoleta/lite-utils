// As l9-p5-proto.mjs, but `target` is Maglev code: another tier, the same reason and count.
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
%OptimizeMaglevOnNextCall(target);
sum += target(item);
near.tax = 7;
globalThis.keep = sum;
