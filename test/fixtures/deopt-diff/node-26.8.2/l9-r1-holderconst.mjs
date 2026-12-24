// As l9-p5-proto.mjs, but the value of the far `tax` changes: another reason, the same tier and count.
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
far.tax = 8;
globalThis.keep = sum;
