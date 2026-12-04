import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const r = fs.readFileSync;
fs.readFileSync = function (...a) { return r.apply(this, a); };
syncBuiltinESMExports();
fs.readFileSync = r;
export const ok = 1;
