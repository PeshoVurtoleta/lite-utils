const sink = new Array(2);
let v = 0;
export const lanes = { hot(i) { v = i; sink[i & 1] = () => v; } };
