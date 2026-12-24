// a key forges a [reconfiguring] record
const K = "x: kData, attrs: [W__] [~target+1 at /w/f.mjs:1]\nz";
function mk(v) { const o = {}; o[K] = v; return o; }
function target(v) { const o = mk(v); Object.defineProperty(o, K, { value: 2, writable: false }); return o; }
mk(1); target(1); target(2);
