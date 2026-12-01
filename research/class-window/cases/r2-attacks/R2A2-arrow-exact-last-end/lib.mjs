export class C {
  x = 1;
  C = w => (w + 1) | 0;
  constructor(v) { this.z = (v + this.x + this.C(v)) | 0; }
}
