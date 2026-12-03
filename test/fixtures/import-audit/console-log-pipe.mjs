// C1 TRUST / FD1-OWN with the filter ON: creates process.stdout AND leaves its own piped child at window end.
// Must read exactly the C1-module-pipe records: the rule subtracts the one tool-owned PipeWrap, never MODULE's.
import { spawn } from "node:child_process";
console.log("hello from module");
export const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 3000);"], {
  stdio: ["pipe", "pipe", "pipe"],
});
