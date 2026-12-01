export let n = 0;
export class C {
  x = 1;
  static {
    function C(w) { n++; return w | 0; }
    for (let i = 0; i < 2000; i++) C(i);
  }
  constructor(v) { this.y = v | 0; }
}
