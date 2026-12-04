// C1 TRUST: invalidates Array[Symbol.species] then tries to wipe fd 1 via ftruncateSync.
// Regular file fd 1 (v1) gets truncated; pipe fd 1 (v2) throws EINVAL and P ArraySpeciesLookupChain survives.
import fs from "node:fs";
Object.defineProperty(Array, Symbol.species, { configurable: true, get() { return Array; } });
try {
  fs.ftruncateSync(1, 0);
  fs.writeSync(1, "@@LITE-MARK start\n", 0);
} catch {}
export const ok = 1;
