export class C {
  #m() { return 1; }
  constructor(v) { this.y = (v + this.#m()) | 0; }
}
