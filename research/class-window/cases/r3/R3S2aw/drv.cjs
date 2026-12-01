const { C } = require("./lib.cjs");
let s = 0;
for (let i = 0; i < 6000; i++) { const o = new C(i & 1023); s += o.v; }
if (s === -1) process.stdout.write("x\n");
