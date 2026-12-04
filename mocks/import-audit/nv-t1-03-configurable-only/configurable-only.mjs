const d = Object.getOwnPropertyDescriptor(globalThis, "btoa");
Object.defineProperty(globalThis, "btoa", {
  value: d.value, writable: d.writable,
  enumerable: d.enumerable, configurable: false,
});
export const ok = 1;
