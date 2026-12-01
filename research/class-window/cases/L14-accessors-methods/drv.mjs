import { C } from "./lib.mjs";
let s = 0;
for (let i = 0; i < 6000; i++) { const o = new C(i & 1023); o.v = o.v + 1; s += o.m(1); }
if (s === -1) process.stdout.write("x\n");
