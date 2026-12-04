import ah from "node:async_hooks";
import { syncBuiltinESMExports } from "node:module";
const r = ah.executionAsyncId;
ah.executionAsyncId = function (...a) { return r.apply(this, a); };
syncBuiltinESMExports();
ah.executionAsyncId = r;
export const ok = 1;
