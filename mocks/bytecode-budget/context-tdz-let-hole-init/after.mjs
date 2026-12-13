// captured let bindings
function tdzOwner() {
  let x = 1;
  let y = 2;
  let z = 3;
  function readThree() { return x + y + z; }
  return readThree;
}
if (tdzOwner()() === -1) console.log(0);
