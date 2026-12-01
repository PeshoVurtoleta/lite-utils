const s = "\\x2C,a,b,\\x2C";
export class C {
  x = 1;
  constructor(v) { this.y = (v + s.length) | 0; }
}
