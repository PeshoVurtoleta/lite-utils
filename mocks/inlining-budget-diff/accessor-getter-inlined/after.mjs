class Box {
  constructor(x) { this.x = x; }
  get v() {
    let r = this.x | 0;
    if ((r & 1) === 0) r = (r + 4) | 0; else r = (r ^ 7) | 0;
    if ((r & 2) === 0) r = (r + 7) | 0; else r = (r ^ 12) | 0;
    if ((r & 3) === 0) r = (r + 10) | 0; else r = (r ^ 17) | 0;
    if ((r & 4) === 0) r = (r + 13) | 0; else r = (r ^ 22) | 0;
    if ((r & 5) === 0) r = (r + 16) | 0; else r = (r ^ 27) | 0;
    if ((r & 6) === 0) r = (r + 19) | 0; else r = (r ^ 32) | 0;
    if ((r & 7) === 0) r = (r + 22) | 0; else r = (r ^ 37) | 0;
    if ((r & 8) === 0) r = (r + 25) | 0; else r = (r ^ 42) | 0;
    if ((r & 9) === 0) r = (r + 28) | 0; else r = (r ^ 47) | 0;
    if ((r & 10) === 0) r = (r + 31) | 0; else r = (r ^ 52) | 0;
    if ((r & 11) === 0) r = (r + 34) | 0; else r = (r ^ 57) | 0;
    if ((r & 12) === 0) r = (r + 37) | 0; else r = (r ^ 62) | 0;
    if ((r & 13) === 0) r = (r + 40) | 0; else r = (r ^ 67) | 0;
    if ((r & 14) === 0) r = (r + 43) | 0; else r = (r ^ 72) | 0;
    if ((r & 15) === 0) r = (r + 46) | 0; else r = (r ^ 77) | 0;
    if ((r & 16) === 0) r = (r + 49) | 0; else r = (r ^ 82) | 0;
    if ((r & 17) === 0) r = (r + 52) | 0; else r = (r ^ 87) | 0;
    if ((r & 18) === 0) r = (r + 55) | 0; else r = (r ^ 92) | 0;
    if ((r & 19) === 0) r = (r + 58) | 0; else r = (r ^ 97) | 0;
    if ((r & 20) === 0) r = (r + 61) | 0; else r = (r ^ 102) | 0;
    if ((r & 21) === 0) r = (r + 64) | 0; else r = (r ^ 107) | 0;
    if ((r & 22) === 0) r = (r + 67) | 0; else r = (r ^ 112) | 0;
    if ((r & 23) === 0) r = (r + 70) | 0; else r = (r ^ 117) | 0;
    if ((r & 24) === 0) r = (r + 73) | 0; else r = (r ^ 122) | 0;
    if ((r & 25) === 0) r = (r + 76) | 0; else r = (r ^ 127) | 0;
    if ((r & 26) === 0) r = (r + 79) | 0; else r = (r ^ 132) | 0;
    if ((r & 27) === 0) r = (r + 82) | 0; else r = (r ^ 137) | 0;
    if ((r & 28) === 0) r = (r + 85) | 0; else r = (r ^ 142) | 0;
    if ((r & 29) === 0) r = (r + 88) | 0; else r = (r ^ 147) | 0;
    if ((r & 30) === 0) r = (r + 91) | 0; else r = (r ^ 152) | 0;
    if ((r & 31) === 0) r = (r + 94) | 0; else r = (r ^ 157) | 0;
    if ((r & 32) === 0) r = (r + 97) | 0; else r = (r ^ 162) | 0;
    if ((r & 33) === 0) r = (r + 100) | 0; else r = (r ^ 167) | 0;
    if ((r & 34) === 0) r = (r + 103) | 0; else r = (r ^ 172) | 0;
    if ((r & 35) === 0) r = (r + 106) | 0; else r = (r ^ 177) | 0;
    if ((r & 36) === 0) r = (r + 109) | 0; else r = (r ^ 182) | 0;
    if ((r & 37) === 0) r = (r + 112) | 0; else r = (r ^ 187) | 0;
    if ((r & 38) === 0) r = (r + 115) | 0; else r = (r ^ 192) | 0;
    if ((r & 39) === 0) r = (r + 118) | 0; else r = (r ^ 197) | 0;
    if ((r & 40) === 0) r = (r + 121) | 0; else r = (r ^ 202) | 0;
    if ((r & 41) === 0) r = (r + 124) | 0; else r = (r ^ 207) | 0;
    if ((r & 42) === 0) r = (r + 127) | 0; else r = (r ^ 212) | 0;
    if ((r & 43) === 0) r = (r + 130) | 0; else r = (r ^ 217) | 0;
    if ((r & 44) === 0) r = (r + 133) | 0; else r = (r ^ 222) | 0;
    if ((r & 45) === 0) r = (r + 136) | 0; else r = (r ^ 227) | 0;
    return r;
  }
}
function m0(o) { return (o.v + 1) | 0; }
const box = new Box(0);
let s = 0;
for (let i = 0; i < 300000; i++) {
  box.x = i;
  s = (s + m0(box)) | 0;
}
if (s === -1) console.log(s);
