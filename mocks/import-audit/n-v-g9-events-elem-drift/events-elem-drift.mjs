// C5 SCOPE fault injection (Q-IA-LSNITER (a) drift guard): an array entry of process._events with an element that is
// not a function. The tool must read NO-VERDICT ("internal field drift: process._events.__ia_drift[1] is number").
process._events.__ia_drift = [function iaDriftListener() {}, 42];
export const ok = 1;
