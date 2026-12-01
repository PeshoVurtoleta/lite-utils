import { C } from "./lib.mjs";
let s = 0;
for (let i = 0; i < 6000; i++) { const o = new C(i & 1023); s += o.f() + o.g(1) + new o.k().z; }
if (s === -1) process.stdout.write("x\n");
