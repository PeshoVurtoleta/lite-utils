function h(x) { return (x * 3 + 1) | 0; }
function other(x) { return (h(x) + h(x + 1)) | 0; }
export function m0(x) { return (x + 7) | 0; }
let s = 0;
for (let i = 0; i < 300000; i++) s = (s + other(i)) | 0;
if (s === -1) console.log(s);
