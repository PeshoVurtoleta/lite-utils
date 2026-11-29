class Box {
  constructor(x) { this.x = x; }
  get v() { return (this.x * 3 + 1) | 0; }
}
function m0(o) { return (o.v + 1) | 0; }
const box = new Box(0);
let s = 0;
for (let i = 0; i < 300000; i++) {
  box.x = i;
  s = (s + m0(box)) | 0;
}
if (s === -1) console.log(s);
