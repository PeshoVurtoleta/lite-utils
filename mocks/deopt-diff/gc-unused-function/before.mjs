// Nothing uses `target` after the hot loop. Then `near` gets its own `tax`, which invalidates the code of `target`.
const far = { tax: 3 };
const near = Object.create(far);
const item = Object.create(near);
item.price = 10;

function target(it) {
  return it.price + it.tax;
}

let sum = 0;
for (let i = 0; i < 80000; i++) sum += target(item);
near.tax = 7;
globalThis.keep = sum + item.price;
