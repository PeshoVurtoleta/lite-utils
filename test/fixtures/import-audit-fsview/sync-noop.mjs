import { createRequire, syncBuiltinESMExports } from "node:module";
const req = createRequire(import.meta.url);
req("node:fs");
req("node:url");
req("node:async_hooks");
syncBuiltinESMExports();
export const ok = 1;
