import { C, mk2 } from "./lib.mjs";
let s = 0;
for (let i = 0; i < 1000; i++) { s += mk2(i & 1023); }
if (s === -1 || C === null) process.stdout.write("x\n");
