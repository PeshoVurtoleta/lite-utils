export class C {
  x = 1;
  C = class { z = 2; constructor(a) { this.w = a | 0; } };
  constructor(v) { this.y = (v + this.x + new this.C(v).w) | 0; }
}
