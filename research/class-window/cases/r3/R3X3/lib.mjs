const o = { default: 4 };
export class C {
  x = o?.default / 2;
  constructor(v) { this.v = v; }
}
