let acc = 0;
function target(a) { return a + 1; }
acc = (acc + target(1)) | 0;
process.stdout.write([
  "Begin compiling method target using TurboFan",
  "----- V8.TFTurboshaftSpecialRPOScheduling -----",
  "BLOCK B0",
  "    1: Call()[Code:Allocate Descriptor:r1s0i2f0]",
  "    2: Return()",
  "----- Instruction sequence before register allocation -----",
  "Finished compiling method target using TurboFan", ""].join("\n"));
if (acc === 123456789) console.log(acc);
console.log('done');
