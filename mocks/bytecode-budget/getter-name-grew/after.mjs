const box = {
  x: 3,
  get val() {
    let v = this.x + 1;
    v = (v * 3 + 7) | 0;
    return v ^ 5;
  },
};
if (box.val === -1) console.log(0);
