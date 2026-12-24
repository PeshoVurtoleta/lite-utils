let acc = 0;
function target(n) { let s = 0; for (let i = 0; i < n; i++) { s = (s + (i ^ (s >>> 3))) | 0; } return s; }
acc = (acc + target(3000000)) | 0;
if (acc === 123456789) console.log(acc);
console.log('done');
