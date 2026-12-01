export class C {
  #x = 0;
  #y;
  constructor(v) { this.#x = v | 0; }
  get() { return this.#x; }
}
