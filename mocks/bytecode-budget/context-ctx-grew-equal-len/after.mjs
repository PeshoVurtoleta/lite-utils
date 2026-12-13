// coldA and coldB are captured by cold
function coldOwner() {
  var s00 = 1, s01 = 1, s02 = 1, s03 = 1, s04 = 1, s05 = 1, s06 = 1, s07 = 1,
    s08 = 1, s09 = 1, s10 = 1, s11 = 1, s12 = 1, s13 = 1, s14 = 1, s15 = 1;
  var coldA = 2, coldB = 3;
  var x = 4, y = 5, z = 6;
  function hot() { return x + y + z; }
  function cold() { return coldA + coldB; }
  return [hot, cold];
}
if (coldOwner() === -1) console.log(0);
