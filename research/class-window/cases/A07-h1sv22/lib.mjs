export class C {
  static s = 1;
  x = 0;
  constructor(v) { this.y = v | 0; }
}
export function mk2(v) {
  function C(w) { this.z = w | 0; }
  return new C(v).z;
}
