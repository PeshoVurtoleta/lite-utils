export class C {
  x = 3;
  static { C.k = 1; }
  static s = 2;
  constructor(v) { this.y = (v + this.x + C.s + C.k) | 0; }
}
