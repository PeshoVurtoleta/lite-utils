// IA-B2 A2 (opus IA-opus-2): a 64-deep .then chain whose last step adds a global (microtasks queued during import).
let p = Promise.resolve();
for (let i = 0; i < 64; i++) p = p.then(() => {});
p.then(() => { globalThis.__ia_chain = 1; });
export const ok = 1;
