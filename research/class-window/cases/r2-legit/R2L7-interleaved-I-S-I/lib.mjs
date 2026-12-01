export class C {
  x = 1;
  static s = 2;
  y = 3;
  constructor(v) { this.z = (v + this.x + this.y + C.s) | 0; }
}
