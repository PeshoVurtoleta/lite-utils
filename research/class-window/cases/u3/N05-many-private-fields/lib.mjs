export class C {
  #a0 = 0; #a1 = 1; #a2 = 2; #a3 = 3; #a4 = 4; #a5 = 5; #a6 = 6; #a7 = 7; #a8 = 8; #a9 = 9;
  #b0 = 10; #b1 = 11; #b2 = 12; #b3 = 13; #b4 = 14; #b5 = 15; #b6 = 16; #b7 = 17; #b8 = 18; #b9 = 19;
  a = 1;
  b = 2;
  #m() { return this.#a0 + this.#b9; }
  constructor(v) { this.y = (v + this.#m() - 19) | 0; }
}
