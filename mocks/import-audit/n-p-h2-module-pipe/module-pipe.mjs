// C1 TRUST: spawns a child process with piped stdio and leaves it running at window end.
// Proves any tool-side pipe plumbing never masks a module's own PipeWrap handles.
import { spawn } from "node:child_process";
export const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 3000);"], {
  stdio: ["pipe", "pipe", "pipe"],
});
