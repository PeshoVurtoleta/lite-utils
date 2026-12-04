import url from "node:url";
import { syncBuiltinESMExports } from "node:module";
const r = url.fileURLToPath;
url.fileURLToPath = function (...a) { return r.apply(this, a); };
syncBuiltinESMExports();
url.fileURLToPath = r;
export const ok = 1;
