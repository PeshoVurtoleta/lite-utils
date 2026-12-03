// C4 HANDLES: creates a timer and clears it synchronously before import finishes.
// Must read CLEAN (proves !res._destroyed excludes cleared timers).
const t = setTimeout(() => {}, 60000);
clearTimeout(t);
export const ok = 1;
