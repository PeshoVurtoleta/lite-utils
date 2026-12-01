const a = 100 / 2 / 5;
const b = (a + 4) / 2;
const r = /class C { \/ }/;
export class C {
  x = 1;
  constructor(v) { this.y = (v + b + (r ? 0 : 1)) | 0; }
}
