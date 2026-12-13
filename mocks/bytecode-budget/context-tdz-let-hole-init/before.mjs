// captured var bindings
function tdzOwner() {
  var x = 1;
  var y = 2;
  var z = 3;
  function readThree() { return x + y + z; }
  return readThree;
}
if (tdzOwner()() === -1) console.log(0);
