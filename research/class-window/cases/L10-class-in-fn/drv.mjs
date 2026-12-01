function make(v) {
  class C {
    x = 1;
    constructor(a) { this.y = a | 0; }
  }
  return new C(v).y;
}
let s = 0;
for (let i = 0; i < 3000; i++) s += make(i & 1023);
if (s === -1) process.stdout.write("x\n");
