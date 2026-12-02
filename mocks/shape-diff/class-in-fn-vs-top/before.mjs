// Class defined once at module top level (1 MapCreate hit, dropped by C-21).
class C { constructor(v) { this.v = v; } }
function h(i) { return new C(i); }
function mk(i) { return h(i).v + 1; }
let s = 0;
for (let i = 0; i < 20000; i++) s += mk(i);
if (s === -1) console.log(s);
