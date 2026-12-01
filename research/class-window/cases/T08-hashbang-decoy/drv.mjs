#!/usr/bin/env node -- class C {
class C {
  x = 1;
  constructor(v) { this.y = v | 0; }
}
let s = 0;
for (let i = 0; i < 6000; i++) s += new C(i & 1023).y;
if (s === -1) process.stdout.write("x\n");
