const s = "\\u0041\\n\\\\";
export class C {
  x = 1;
  constructor(v) { this.y = (v + s.length) | 0; }
}
