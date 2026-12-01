export class C {
  [((C = () => 0) => "k" + C())()] = 1;
  constructor(v) { this.y = (v + this.k0) | 0; }
}
