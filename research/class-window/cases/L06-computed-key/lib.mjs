const k = "foo";
export class C {
  [k] = 1;
  constructor(v) { this.y = v | 0; }
}
