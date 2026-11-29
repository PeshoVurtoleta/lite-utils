async function step(x) { return x + 1; }
step(1).then((v) => { if (v === -1) console.log(0); });
