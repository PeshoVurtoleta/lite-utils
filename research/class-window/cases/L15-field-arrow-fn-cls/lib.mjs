export class C {
  f = () => 1;
  g = function(a) { return a + 1; };
  k = class Inner { z = 2; };
  constructor(v) { this.y = v | 0; }
}
