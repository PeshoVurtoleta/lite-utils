export class C {
  x = 1;
  get v() { return this.x; }
  set v(a) { this.x = a; }
  m(a) { return (this.x + a) | 0; }
  constructor(a) { this.x = a | 0; }
}
