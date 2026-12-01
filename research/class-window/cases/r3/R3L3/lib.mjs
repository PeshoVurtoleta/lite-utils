const g = (n, r) => n + r.source.length;
export class C {
  x = g(1, /x/);
  constructor(v) { this.v = v; }
}
