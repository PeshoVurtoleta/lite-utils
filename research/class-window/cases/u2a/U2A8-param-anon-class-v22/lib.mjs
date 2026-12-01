export class C {
  x = 1;
  m(C = class extends Object { z = 2; }) { return new C().z; }
  constructor(v) { this.y = v | 0; }
}
