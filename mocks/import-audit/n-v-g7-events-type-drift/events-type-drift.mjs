// C5 SCOPE fault injection (Q-IA-LSNITER (a) drift guard): simulates internal field drift on a node where
// process._events is not an object. The module sets the own field to undefined; the tool must read NO-VERDICT
// ("internal field drift: process._events is undefined"), never CLEAN or DIRTY.
process._events = undefined;
export const ok = 1;
