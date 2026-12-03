// ST PROCESS exclusion witness (CASES rev 14 ST-process-events-copy, Q-IA-STATICS-PROCESS-EXCL (a)): process._events is
// replaced by a null-prototype copy holding the same entries (every listener identical), so no listener changes and the
// tool must read CLEAN with an empty record set (`_events` is excluded by name from the process statics). With the
// `_events` entry dropped from the exclusion list it reads DIRTY `G static process._events [changed]` (mutant M_px_events).
const ev = process._events;
const copy = Object.create(null);
const keys = Reflect.ownKeys(ev);
for (let i = 0; i < keys.length; i++) copy[keys[i]] = ev[keys[i]];
process._events = copy;
export const ok = 1;
