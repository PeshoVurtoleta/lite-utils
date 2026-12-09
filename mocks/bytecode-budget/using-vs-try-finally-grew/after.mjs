function useRes(r) { using h = r; return h.v; }
const res = { v: 1, [Symbol.dispose]() {} };
if (useRes(res) === -1) console.log(0);
