export class C {
  [((C = w => "k" + w) => C(1))()] = 1;
  constructor(v) { this.y = v | 0; }
}
