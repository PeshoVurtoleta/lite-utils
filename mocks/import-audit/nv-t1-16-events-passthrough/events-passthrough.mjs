// A passthrough accessor on process._events: the getter returns the real object, so a mutant that reads
// process._events through the getter sees no drift and no listener change. Descriptor-only read -> drift.
const d = Object.getOwnPropertyDescriptor(process, "_events");
const ev = d.value;
Object.defineProperty(process, "_events", {
  configurable: d.configurable, enumerable: d.enumerable,
  get() { return ev; },
});
export const ok = 1;
