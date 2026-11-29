// Report-mode driver: cold is called exactly once (ignition bytecode only, never compiled by a
// higher tier); ghost is defined and never called (no compile at all).
function cold(x) { return x + 1; }
function ghost(x) { return x * 2; }
const r = cold(1);
if (r === -1) console.log(ghost(1));
console.log('done');
