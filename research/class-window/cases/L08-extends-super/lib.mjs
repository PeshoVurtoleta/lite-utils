class B {
  constructor() { this.w = 1; }
}
export class D extends B {
  z = 1;
  constructor(v) { super(); this.y = v | 0; }
}
