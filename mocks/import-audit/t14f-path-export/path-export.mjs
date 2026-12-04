import path from "node:path";
const j = path.join;
path.join = function (...a) { return j.apply(this, a); };
export const ok = 1;
