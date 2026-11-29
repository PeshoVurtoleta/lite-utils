// R4 (Determinism) driver: supports varied warm-up iteration count via argv[2]
// (e.g. 5 calls = Ignition only vs 200000 calls = Maglev + TurboFan tier-up)
// and optional lazy skip via argv[3]="skip-lazy".

export function detFactory(seed) {
  let s0 = seed;
  let s1 = seed + 1;
  let s2 = seed + 2;
  let s3 = seed + 3;
  function hotStep(x) {
    s0 = (s0 + x) | 0;
    s1 = s1 + 0.5;
    return s0 + s1 + s2 + s3;
  }
  function maybeLazy(x) {
    s2 = (s2 + x) | 0;
    return s2;
  }
  return { hotStep, maybeLazy };
}

const iters = Number(process.argv[2] || 5);
const skipLazy = process.argv[3] === "skip-lazy";
const f = detFactory(10);
let acc = 0;
for (let i = 0; i < iters; i++) {
  acc += f.hotStep(i & 7);
}
if (!skipLazy) {
  acc += f.maybeLazy(1);
}
if (acc === -999999999) console.log("unreachable");
