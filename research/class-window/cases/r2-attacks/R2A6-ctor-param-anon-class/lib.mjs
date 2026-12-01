export class C {
  x = 1;
  constructor(v, C = class extends Object { z = 2; }) { this.y = (v + this.x + new C().z) | 0; }
}
