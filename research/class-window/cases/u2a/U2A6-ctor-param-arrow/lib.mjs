export class C {
  x = 1;
  constructor(v, C = w => (w + 1) | 0) { this.y = C(v) | 0; }
}
