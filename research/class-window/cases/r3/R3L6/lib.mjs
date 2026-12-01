export class C {
  x = 1;
  m() { return 1 }// c1
  n() { return 2 }/* c2 */
  p(a) { if (a)// c3
    return 1; return 0 }
  q(a) { if (a)/* c4 */ return 1; return 0 }
  constructor(v) { this.v = v + this.m() + this.n() + this.p(v) + this.q(v); }
}
