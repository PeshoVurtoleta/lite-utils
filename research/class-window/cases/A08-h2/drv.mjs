import { C, g } from "./lib.mjs";
let s = 0;
for (let i = 0; i < 6000; i++) { const o = new C(i & 1023); s += o.y; }
for (let i = 0; i < 1000; i++) { const o = new g(i & 1023); s += o.z; }
if (s === -1) process.stdout.write("x\n");
