let acc = 0;
function target(a, b) { return { x: a | 0, y: b | 0 }; }
function call(i) { return target(i, i + 1).x; }
for (let i = 0; i < 300000; i++) acc = (acc + call(i)) | 0;
if (acc === 123456789) console.log(acc);
console.log('done');
