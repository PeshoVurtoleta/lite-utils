// for-of loop, x captured
function pickEach(items) {
  const out = [];
  for (const x of items) {
    out.push(() => x);
  }
  return out;
}
if (pickEach([0, 1]) === -1) console.log(0);
