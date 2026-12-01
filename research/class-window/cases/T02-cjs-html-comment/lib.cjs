<!-- class C { fake = 1; }
const a = 1;
--> class C { fake2 = 2; }
class C {
  x = 1;
  constructor(v) { this.y = (v + a) | 0; }
}
module.exports = { C };
