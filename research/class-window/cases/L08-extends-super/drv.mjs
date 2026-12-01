import { D } from "./lib.mjs";
let s = 0;
for (let i = 0; i < 6000; i++) { const o = new D(i & 1023); s += o.y; }
if (s === -1) process.stdout.write("x\n");
