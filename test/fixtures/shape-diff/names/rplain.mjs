// the partner of rforge with a plain key
const K = "plain";
function mk(v) { const o = {}; o[K] = v; return o; }
function target(v) { const o = mk(v); Object.defineProperty(o, K, { value: 2, writable: false }); return o; }
mk(1); target(1); target(2);
