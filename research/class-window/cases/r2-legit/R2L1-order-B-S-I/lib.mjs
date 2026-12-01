export class C {
  static { C.k = 1; }
  static s = 2;
  x = 3;
  constructor(v) { this.y = (v + this.x + C.s + C.k) | 0; }
}
