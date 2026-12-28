// inner() reads a property of the far prototype and is inlined into outer(); then the near prototype gains its own `tax`.
// Nothing calls outer or inner after that: the change invalidates optimized code, and no frame deopts.
function inner(it) { return it.tax; }
function outer(it) { return it.price + inner(it); }
const far = { tax: 3 };
const near = Object.create(far);
const item = Object.create(near);
item.price = 10;
let s = 0;
for (let i = 0; i < 300000; i++) s = (s + outer(item)) | 0;
near.tax = 7;
if (s === 7) console.error('');
