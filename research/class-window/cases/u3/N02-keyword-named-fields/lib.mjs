export class C {
  static = 1;
  get = 2;
  set = 3;
  async = 4;
  await = 5;
  static static = 6;
  constructor(v) { this.y = (v + this.static + this.await) | 0; }
}
