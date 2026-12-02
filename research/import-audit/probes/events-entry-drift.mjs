// C5 SCOPE fault injection (Q-IA-LSNITER (a) drift guard): an entry of process._events that is neither a function
// nor an array. The tool must read NO-VERDICT ("internal field drift: process._events.__ia_drift is number").
process._events.__ia_drift = 42;
export const ok = 1;
