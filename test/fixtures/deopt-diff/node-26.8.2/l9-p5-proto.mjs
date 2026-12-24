// `target` is optimized while `tax` comes from the far prototype; then the near prototype gains its own `tax`.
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
near.tax = 7;
globalThis.keep = sum;
