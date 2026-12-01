export class C {
  static s = 2;
  x = 3;
  static { C.k = 1; }
  constructor(v) { this.y = (v + this.x + C.s + C.k) | 0; }
}
