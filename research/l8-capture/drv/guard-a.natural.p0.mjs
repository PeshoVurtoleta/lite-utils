let acc = 0;
function target(a, b) { return ((a | 0) + (b | 0)) | 0; }
function call(i) { return target(i, i + 1); }
for (let i = 0; i < 300000; i++) acc = (acc + call(i)) | 0;
if (acc === 123456789) console.log(acc);
console.log('done');
