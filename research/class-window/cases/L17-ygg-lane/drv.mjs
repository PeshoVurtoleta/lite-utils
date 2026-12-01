// b117 repro: a class with ONE static field; --fn Pt (the constructor).
class Pt {
  static ORIGIN = 0;
  constructor(x) { this.x = x; this.y = x + 1; }
}
let s = 0;
for (let i = 0; i < 6000; i++) s += new Pt(i).y;
if (s === -1) console.log('unreachable');
