import { C, g } from "./lib.mjs";
let s = C.s;
for (let i = 0; i < 6000; i++) { const o = new g(i & 1023); s += o.z; }
if (s === -1) process.stdout.write("x\n");
