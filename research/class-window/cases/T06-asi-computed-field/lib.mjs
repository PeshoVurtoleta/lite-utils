export class C {
  x = 1;
  [Symbol.toStringTag] = "C"
  y = 2
  constructor(v) { this.x = v | 0 }
}
