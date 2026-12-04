// A detached grandchild inherits ONLY fd 3 (stdout ignored) and outlives --timeout: the fd-3 drain cat is
// killed by the watchdog (c3rc != 0) while the fd-1 cat exits 0. Must read NO-VERDICT, never CLEAN.
import { spawn } from "node:child_process";
export const child = spawn("/bin/sleep", ["10"], {
  detached: true, stdio: ["ignore", "ignore", "ignore", "inherit"],
});
child.unref();
