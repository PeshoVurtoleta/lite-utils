// C5 SCOPE (CASES rev 4): swaps node's own single "warning" listener for a new one. Same listener count, new
// identity: "L warning [added]" + "L warning [removed]" (a count-only compare reads CLEAN).
process.removeAllListeners("warning");
process.on("warning", function iaWarning() {});
export const ok = 1;
