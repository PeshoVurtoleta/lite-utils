// Class evaluated on every call inside h (inlined into mk) -> repeated MapCreate MAP_REPLACE.
function h(i) { class C { constructor(v) { this.v = v; } } return new C(i); }
function mk(i) { return h(i).v + 1; }
let s = 0;
for (let i = 0; i < 20000; i++) s += mk(i);
if (s === -1) console.log(s);
