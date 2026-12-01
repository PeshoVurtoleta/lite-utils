import { A, C } from "./lib.mjs";
let s = new A().a;
for (let i = 0; i < 6000; i++) s += new C(i & 1023).y;
if (s === -1) process.stdout.write("x\n");
