// pairOwner owns a third captured binding; storePair is unchanged
function pairOwner() {
  let lo = 0;
  let hi = 0;
  let extra = 0;
  function storePair(v) {
    lo = v * 0.5;
    hi = v + 2147483648;
    return lo + hi;
  }
  function readExtra() { return extra; }
  return { storePair, readExtra };
}
if (pairOwner().storePair(3) === -1) console.log(0);
