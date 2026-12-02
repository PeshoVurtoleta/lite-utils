// C4 finding probe: a module that enables an async_hooks hook (promise tracking on, the default) at import.
// Its only side effect visible to v1 is the V8 PromiseHook protector cell (`P PromiseHook`).
import { createHook } from "node:async_hooks";
createHook({ init() {} }).enable();
export const ok = 1;
