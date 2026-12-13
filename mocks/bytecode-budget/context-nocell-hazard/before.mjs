// storePair writes two bindings that pairOwner owns
function pairOwner() {
  let lo = 0;
  let hi = 0;
  function storePair(v) {
    lo = v * 0.5;
    hi = v + 2147483648;
    return lo + hi;
  }
  return { storePair };
}
if (pairOwner().storePair(3) === -1) console.log(0);
