// R0 opcode census fixture: exercises function contexts (<=2 slots and >2 slots),
// block contexts, PushContext, and all context-slot load/store/immutable/depth forms.
// Pure ASCII, deterministic, zero external deps.

export function zeroCtx(a, b) {
  return (a + b) | 0;
}

// Small function context (2 slots <= function_context_cells_max_size=2 on V8 14.6+/15.6)
export function smallCellCtx(init) {
  let x = init;
  let y = init + 1;
  function readCell() {
    return x + y;
  }
  function writeCell(v) {
    x = v;
    y = v + 0.5;
    return x + y;
  }
  return { readCell, writeCell };
}

// Large function context (4 slots > function_context_cells_max_size=2 -> NoCell on V8 14.6+)
export function largeNoCellCtx(init) {
  const c0 = init | 0;
  let a = init;
  let b = init + 1;
  let c = init + 2;
  function readOuter() {
    return c0 + a + b + c;
  }
  function writeOuter(v) {
    a = v;
    b = v + 0.5;
    c = v * 1.25;
    return c0 + a + b + c;
  }
  // Nested block context + depth > 0 outer context access
  function withBlock(k) {
    let acc = 0;
    {
      let blk = k + 1;
      const blkConst = k + 2;
      const fn = () => {
        blk = blk + 1;
        a = a + 1;
        return blk + blkConst + c0 + a;
      };
      acc += fn();
    }
    return acc;
  }
  return { readOuter, writeOuter, withBlock };
}

// Invoke every function so V8 compiles and prints its bytecode under --print-bytecode
const z = zeroCtx(1, 2);
const sc = smallCellCtx(10);
const s1 = sc.readCell() + sc.writeCell(11.5);
const lc = largeNoCellCtx(20);
const s2 = lc.readOuter() + lc.writeOuter(21.5) + lc.withBlock(3);
if (z + s1 + s2 === -999999999) console.log("unreachable");
