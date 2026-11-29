// R3 (NoCell hazard) BEFORE: closure-captured `let` inside a 2-slot function context
// (<= --function-context-cells-max-size=2 on V8 14.6+/15.6).
// On V8 with function_context_cells, writePair emits StaContextSlot (cell-backed, 0 NoCell stores).

export function makeCounter(seed) {
  let dbl = 0.5;
  let big = seed;
  function writePair(x) {
    dbl = x * 0.25;
    big = x + 0x40000001; // non-Smi on 31-bit Smi pointer-compressed V8
    return dbl + big;
  }
  return { writePair };
}

const c = makeCounter(1);
const r = c.writePair(7);
if (r === -999999999) console.log("unreachable");
