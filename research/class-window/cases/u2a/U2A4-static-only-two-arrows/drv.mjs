import { C } from "./lib.mjs";
let s = 0;
for (let i = 0; i < 6000; i++) { s += C.m() + C.k(); }
if (s === -1) process.stdout.write("x\n");
