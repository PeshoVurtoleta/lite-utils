import { K } from "./lib.mjs";
let s = 0;
for (let i = 0; i < 6000; i++) s += new K(i & 1023).y;
if (s === -1) process.stdout.write("x\n");
