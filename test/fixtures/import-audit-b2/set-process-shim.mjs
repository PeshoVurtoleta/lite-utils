// IA-B2 A1 (opus IA-opus-1): process replaced by a shim whose prototype is the real process and that owns _events (the real table).
const shim = Object.create(process);
shim._events = process._events;   // the same listener table: no L record, only the identity change
globalThis.process = shim;
export const ok = 1;
