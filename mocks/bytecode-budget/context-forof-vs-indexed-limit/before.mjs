// indexed loop, i captured
function pickEach(items) {
  const out = [];
  for (let i = 0; i < items.length; i++) {
    out.push(() => i);
  }
  return out;
}
if (pickEach([0, 1]) === -1) console.log(0);
