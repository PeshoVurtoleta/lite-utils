function useRes(r) { try { return r.v; } finally { r[Symbol.dispose](); } }
const res = { v: 1, [Symbol.dispose]() {} };
if (useRes(res) === -1) console.log(0);
