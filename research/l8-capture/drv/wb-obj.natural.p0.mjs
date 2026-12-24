let acc = 0;
const box = { val: { k: 0 } };
const v1 = { k: 1 };
function target(b, v) { b.val = v; return 1; }
function call(i) { return target(box, v1); }
for (let i = 0; i < 300000; i++) acc = (acc + call(i)) | 0;
if (acc === 123456789) console.log(acc);
console.log('done');
