import { createRequire } from "node:module";
const fs = createRequire(import.meta.url)("node:fs");
const r = fs.readFileSync;
fs.readFileSync = function (...a) { return r.apply(this, a); };
export const ok = 1;
