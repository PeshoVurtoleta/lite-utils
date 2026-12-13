// two captured lets per iteration
function blockLoop() {
  const out = [];
  for (var i = 0; i < 2; i++) {
    let a = i;
    let b = i;
    out.push(() => a + b);
  }
  return out;
}
if (blockLoop() === -1) console.log(0);
