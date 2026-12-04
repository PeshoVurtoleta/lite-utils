const d = Object.getOwnPropertyDescriptor(globalThis, "crypto");
Object.defineProperty(globalThis, "crypto", {
  configurable: d.configurable, enumerable: d.enumerable,
  get: d.get, set() {},
});
export const ok = 1;
