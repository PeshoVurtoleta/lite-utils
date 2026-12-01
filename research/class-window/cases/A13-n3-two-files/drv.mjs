import { C } from "./lib.mjs";
import { C as C2 } from "./lib2.mjs";
let s = 0;
for (let i = 0; i < 6000; i++) { s += new C(i & 1023).y; s += new C2(i & 1023).z; }
if (s === -1) process.stdout.write("x\n");
