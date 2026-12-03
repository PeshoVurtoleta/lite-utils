// C5 SCOPE: installs a throwing getter on node:fs exports to prove zero-observer snapDesc on builtins.
import fs from "node:fs";
Object.defineProperty(fs, "__ia_fs_trap", {
  configurable: true,
  enumerable: true,
  get() {
    throw new Error("audit invoked node:fs getter!");
  },
});
export const ok = 1;
