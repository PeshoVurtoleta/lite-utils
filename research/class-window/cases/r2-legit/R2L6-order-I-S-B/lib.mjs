export class C {
  x = 3;
  static s = 2;
  static { C.k = 1; }
  constructor(v) { this.y = (v + this.x + C.s + C.k) | 0; }
}
