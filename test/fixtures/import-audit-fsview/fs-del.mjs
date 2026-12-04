import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const r = fs.readFileSync;
fs.readFileSync = function (...a) { return r.apply(this, a); };
syncBuiltinESMExports();
delete fs.readFileSync;
export const ok = 1;
