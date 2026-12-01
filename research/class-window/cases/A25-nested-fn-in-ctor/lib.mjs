export class C {
  x = 1;
  constructor(v) {
    function C(w) { return (w + 1) | 0; }
    this.y = C(v);
  }
}
