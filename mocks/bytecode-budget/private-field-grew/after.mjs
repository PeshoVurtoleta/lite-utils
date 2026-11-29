class Box {
  #v;
  constructor(v) { this.#v = v; }
  step(x) { return this.#v + x; }
}
const b = new Box(3);
if (b.step(1) === -1) console.log(0);
