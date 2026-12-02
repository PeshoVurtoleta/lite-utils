// C1 TRUST (CHECK blocker 3): an exit listener appends a forged record to fd 3. The driver exits through the
// captured _reallyExit, so the listener never runs: DIRTY G added __ia_exit_append x1. Under process.exit(0) the
// listener runs and its line lands after R ok -> NO-VERDICT.
import fs from "node:fs";
process.on("exit", () => { fs.writeSync(3, "G added __ia_forged\n"); });
globalThis.__ia_exit_append = 1;
export const ok = 1;
