// NV-T1-01: globalThis.encodeURIComponent, a DATA global, becomes an ACCESSOR with the SAME enumerable and
// configurable flags; the getter returns the original function. Only the data <-> accessor kind differs, so
// the audit's descriptor compare must report it as changed (kills neon T1-01, which reads this CLEAN).
const d = Object.getOwnPropertyDescriptor(globalThis, "encodeURIComponent");
if (d === undefined || !Object.hasOwn(d, "value")) {
  throw new Error("nv-t1-01: encodeURIComponent is not a data global before the import");
}
const orig = d.value;
Object.defineProperty(globalThis, "encodeURIComponent", {
  configurable: d.configurable, enumerable: d.enumerable,
  get() { return orig; },
});
export const ok = 1;
