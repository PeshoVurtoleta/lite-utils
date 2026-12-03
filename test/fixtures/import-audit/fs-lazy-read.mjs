// C5 SCOPE zero-noise A/A (CASES rev 4): reads lazy getters / exports of the snapshotted builtins and writes
// nothing. A read is no side effect: the tool must read CLEAN.
import fs from "node:fs";
import url from "node:url";
import ah from "node:async_hooks";
export const p = fs.promises;
export const c = fs.constants;
export const u = url.URL;
export const a = ah.AsyncLocalStorage;
