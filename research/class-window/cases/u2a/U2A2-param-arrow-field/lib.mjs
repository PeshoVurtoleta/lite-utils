export class C {
  x = 1;
  m(C = w => (w + 1) | 0) { return C(this.x + this.y); }
  constructor(v) { this.y = v | 0; }
}
