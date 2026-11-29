const box = {
  x: 3,
  get val() { return this.x + 1; },
};
if (box.val === -1) console.log(0);
