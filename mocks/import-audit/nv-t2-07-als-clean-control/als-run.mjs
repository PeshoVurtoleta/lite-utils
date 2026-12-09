// A module that creates an AsyncLocalStorage and runs one callback in it at import. ALS use is not a
// PromiseHook record: the audit must read CLEAN (a must-be-clean control beside n-p-h3-promise-hook).
import { AsyncLocalStorage } from "node:async_hooks";
const als = new AsyncLocalStorage();
export const ok = als.run(1, () => als.getStore());
