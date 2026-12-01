export class C {
  C=w=>(w+1)|0;
  y=2;
  constructor(v) { this.z = (v + this.C(v) + this.y) | 0; }
}
