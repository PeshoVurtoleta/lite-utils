// IA-B2 A2 (opus IA-opus-2): work queued with process.nextTick during import must run inside the window.
process.nextTick(() => { globalThis.__ia_tick = 1; });
export const ok = 1;
