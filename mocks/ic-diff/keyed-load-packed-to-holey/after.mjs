function getAt(arr, i) { return arr[i]; }
const packed = [1, 2, 3, 4];
const holey = [1, , 3, 4];
let s = 0;
for (let i = 0; i < 20; i++) s += getAt(i & 1 ? holey : packed, i & 3) || 0;
if (s === -1) console.log(s);
