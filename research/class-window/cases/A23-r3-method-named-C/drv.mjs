import { C } from "./lib.mjs";
let s = 0;
for (let i = 0; i < 6000; i++) { const o = new C(i & 1023); s += o.y + o.C(i); }
if (s === -1) process.stdout.write("x\n");
