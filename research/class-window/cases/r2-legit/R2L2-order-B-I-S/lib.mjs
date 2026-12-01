export class C {
  static { C.k = 1; }
  x = 3;
  static s = 2;
  constructor(v) { this.y = (v + this.x + C.s + C.k) | 0; }
}
