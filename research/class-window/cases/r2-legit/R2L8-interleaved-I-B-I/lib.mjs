export class C {
  x = 1;
  static { C.k = 2; }
  y = 3;
  constructor(v) { this.z = (v + this.x + this.y + C.k) | 0; }
}
