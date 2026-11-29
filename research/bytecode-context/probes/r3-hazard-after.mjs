// R3 (NoCell hazard) AFTER: captures a 3rd local `extra` -> 3 context slots, crossing
// --function-context-cells-max-size=2 on V8 14.6+/15.6.
// Now makeCounter drops context cells (CreateFunctionContext instead of CreateFunctionContextWithCells)
// and writePair emits StaContextSlotNoCell for both the double write and the non-Smi write:
// static HAZARD -- a double or non-Smi write here may box a HeapNumber!

export function makeCounter(seed) {
  let dbl = 0.5;
  let big = seed;
  let extra = 1;
  function writePair(x) {
    dbl = x * 0.25;
    big = x + 0x40000001; // non-Smi on 31-bit Smi pointer-compressed V8
    return dbl + big;
  }
  function touchExtra() {
    extra = extra + 1;
    return extra;
  }
  return { writePair, touchExtra };
}

const c = makeCounter(1);
const r = c.writePair(7) + c.touchExtra();
if (r === -999999999) console.log("unreachable");
