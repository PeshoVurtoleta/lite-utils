export class C {
  static s = 2;
  static { C.k = 1; }
  x = 3;
  constructor(v) { this.y = (v + this.x + C.s + C.k) | 0; }
}
