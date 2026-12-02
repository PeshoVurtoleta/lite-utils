// C1 TRUST / Q-IA-DRAIN: a DETACHED grandchild (/bin/sleep 6, own session) inherits fd 1 and outlives node.
// The tool must not hang on the fd 1 drain: bounded by --timeout -> NO-VERDICT "fd 1/3 held open by a descendant".
// The sleep is MODULE's grandchild and exits by itself after 6 s (the tool never kills what it did not start).
import { spawn } from "node:child_process";
export const child = spawn("/bin/sleep", ["6"], { detached: true, stdio: ["ignore", "inherit", "ignore"] });
child.unref();
