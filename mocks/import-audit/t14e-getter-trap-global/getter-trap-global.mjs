Object.defineProperty(globalThis, "Buffer", { configurable: true, enumerable: false, get() { throw new Error("ia-t14e buffer trap"); } });
export const ok = 1;
