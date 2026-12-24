// As l9-p5-proto.mjs, then `target` is optimized again and a nearer `tax` appears: two events, the same tier and reason.
const far = { tax: 3 };
const middle = Object.create(far);
const near = Object.create(middle);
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
middle.tax = 7;

%PrepareFunctionForOptimization(target);
for (let i = 0; i < 4; i++) sum += target(item);
%OptimizeFunctionOnNextCall(target);
sum += target(item);
near.tax = 9;
globalThis.keep = sum;
