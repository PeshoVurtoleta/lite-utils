let acc = 0;
const holder = { a: null, b: null, c: null };
function target(a, b) { holder.a = [a | 0, b | 0]; return (a + b) | 0; }
function call(i) { return target(i, i + 1); }
for (let i = 0; i < 300000; i++) acc = (acc + call(i)) | 0;
if (acc === 123456789) console.log(acc);
console.log('done');
