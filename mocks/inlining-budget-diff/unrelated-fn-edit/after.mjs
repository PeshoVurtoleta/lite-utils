// comment shift
function unusedHelper(x) { return (x * 7 + 13) | 0; }
function unused(x) { return (unusedHelper(x) + 1) | 0; }
function runUnused() {
  let u = 0;
  for (let i = 0; i < 200000; i++) u = (u + unused(i)) | 0;
  if (u === -1) console.log(u);
}
runUnused();
function g(x) { return (x * 3 + 1) | 0; }
function m0(x) { return (g(x) + g(x + 1)) | 0; }
let s = 0;
for (let i = 0; i < 300000; i++) s = (s + m0(i)) | 0;
if (s === -1) console.log(s);
