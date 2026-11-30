// Probe: both `get` and getter `get value` in the same file (tests --fn 'get,get value' vs 'get value,get').
// DETERMINISM (FILLER 245). CI 46351241745 (node 26.13.1 linux-x64, 2 vCPU): `get` drew a null-control NO-VERDICT;
// CI 46348544362 (same node): D2 rc 0:2, reason never logged. Both targets are built so that their recorded tiers
// depend only on their OWN call counts:
// - neither has a loop, so no OSR can ever run inside `get` or `get value`;
// - each body is ~650 B of straight-line bytecode, above every inlining cap on Node 22..27 (TurboFan
//   --max-inlined-bytecode-size=460, Maglev --max-maglev-inlined-bytecode-size=100 on 26 (460 on 24)), so no caller
//   (OSR'd or not) can inline them and stop their invocation budgets, and `get` never inlines the getter;
// - values stay in 0..127 (Smi), so feedback is fixed after the first call and nothing deopts;
// - 20000 + 20000 calls take each target past maglev (~400 calls) AND turbofan (~3000) with a long tail.
class Box {
  constructor(v) { this._v = v; }
  get value() {
    let s = this._v;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127; s = (s * 3 + 1) & 127;
    return s;
  }
}
function get(b) {
  let s = b.value;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127; s = (s * 5 + 3) & 127;
  return s;
}

const box = new Box(7);
let acc = 0;
for (let i = 0; i < 20000; i++) acc = (acc + box.value) | 0;
for (let i = 0; i < 20000; i++) acc = (acc + get(box)) | 0;
if (acc === -1) console.log(acc);
