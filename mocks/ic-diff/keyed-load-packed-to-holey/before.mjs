function getAt(arr, i) { return arr[i]; }
const packed = [1, 2, 3, 4];
let s = 0;
for (let i = 0; i < 20; i++) s += getAt(packed, i & 3);
if (s === -1) console.log(s);
