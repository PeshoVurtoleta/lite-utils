export class C {
  #x = 1;
  #m() { return this.#x; }
  static #s = 2;
  static #sm() { return C.#s; }
  constructor(v) { this.y = (v + this.#m() + C.#sm()) | 0; }
  has(o) { return #x in o; }
}
