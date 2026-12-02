// C3 PROTSTATE: re-parents globalThis onto a fresh object preserving the original prototype chain.
const orig = Object.getPrototypeOf(globalThis);
Object.setPrototypeOf(globalThis, Object.create(orig));
export const ok = 1;
