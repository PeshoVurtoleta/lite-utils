export class C {
  y = 1;
  m() { return /x/.test("x") ? 1 : 0; }
  constructor(v) { this.v = v + this.m(); }
}
