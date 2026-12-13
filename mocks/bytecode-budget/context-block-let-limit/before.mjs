// one captured let per iteration
function blockLoop() {
  const out = [];
  for (var i = 0; i < 2; i++) {
    let a = i;
    out.push(() => a);
  }
  return out;
}
if (blockLoop() === -1) console.log(0);
