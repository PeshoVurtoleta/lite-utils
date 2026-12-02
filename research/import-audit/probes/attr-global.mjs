// B3/MJ1: mutates descriptor attribute (enumerable) on globalThis.btoa without changing its value
Object.defineProperty(globalThis, "btoa", { enumerable: false });
export const ok = 1;
