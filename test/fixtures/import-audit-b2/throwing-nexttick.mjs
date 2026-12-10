// IA-B2 A2: a process.nextTick callback that throws during the drain; the driver cannot finish (NO-VERDICT).
process.nextTick(() => { throw new Error("ia throwing nextTick"); });
export const ok = 1;
