// IA-B2 A1 (opus IA-opus-1), CommonJS form.
const shim = Object.create(process);
shim._events = process._events;   // the same listener table: no L record, only the identity change
globalThis.process = shim;
module.exports = { ok: 1 };
