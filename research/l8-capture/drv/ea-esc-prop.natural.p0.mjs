let acc = 0;
const holder = { s: null };
function target(a, b) { const t = { x: a | 0, y: b | 0 }; holder.s = t; return (t.x + t.y) | 0; }
function call(i) { return target(i, i + 1) + (holder.s === null ? 0 : 1); }
for (let i = 0; i < 300000; i++) acc = (acc + call(i)) | 0;
if (acc === 123456789) console.log(acc);
console.log('done');
