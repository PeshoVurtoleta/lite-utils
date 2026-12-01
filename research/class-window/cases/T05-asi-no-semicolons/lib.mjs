const base = 1
export class C {
  x = 1
  y = 2
  constructor(v) { this.x = (v + base) | 0 }
}
