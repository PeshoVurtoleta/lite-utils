function step({ x } = { x: 0 }, b = 1) {
  return x + b;
}
if (step({ x: 1 }) === -1) console.log(0);
