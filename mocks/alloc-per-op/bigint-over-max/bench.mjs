const sink = new Array(2);
let acc = 1n << 65n;
export const lanes = {
  bigint(i) {
    acc = acc + 1n;
    sink[i & 1] = acc;
  },
};
