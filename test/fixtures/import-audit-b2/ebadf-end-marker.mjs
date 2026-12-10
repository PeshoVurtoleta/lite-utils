// IA-B2 r2-nit row fixture (burst ia-152): the last nextTick of import closes fd 1, so the driver end-marker write
// throws EBADF, which the end-marker writer must not retry: the driver exits 1 at once (`driver exited 1 in run 1`).
// A worker, released by that nextTick, waits REOPEN_AFTER_MS, opens /dev/null, which returns fd 1 (asserted: any
// other fd writes a line to fd 2), and then stays alive HOLD_MS (without the hold, 6 of 14 probe audits of the mutant
// below still met EBADF up to the bound after the worker had logged its fd-1 open). A driver that retries every error
// (not only EAGAIN) is still retrying then, so its marker lands in /dev/null and the run reads a different NO-VERDICT
// line (the A39 X line when the widened retry sets the EAGAIN flag, else `markers: no @@LITE-MARK end`), with no
// timing threshold on the correct driver. Measured (ia-152, darwin, node 26.8.2, --runs 2, host load1 2.2-3.5): the
// A39 build 12 of 12 audits `driver exited 1 in run 1`; the 6ca69495 root (no retry) 10 of 10 the same; the A39
// build with the EAGAIN check removed (retry every error) 10 of 10 the A39 X line.
import { closeSync, writeSync } from "node:fs";
import { Worker } from "node:worker_threads";

const REOPEN_AFTER_MS = 300;
const HOLD_MS = 5000;
const SRC = "const { openSync, writeSync } = require(\"node:fs\");\n" +
  "const { workerData } = require(\"node:worker_threads\");\n" +
  "const st = new Int32Array(workerData.sab);\n" +
  "Atomics.store(st, 1, 1); Atomics.notify(st, 1);\n" +
  "Atomics.wait(st, 0, 0);\n" +
  "Atomics.wait(st, 2, 0, workerData.after);\n" +
  "const fd = openSync(\"/dev/null\", \"w\");\n" +
  "if (fd !== 1) writeSync(2, \"ebadf-end-marker fixture: /dev/null opened as fd \" + fd + \", not 1\\n\");\n" +
  "Atomics.wait(st, 2, 0, workerData.hold);\n";
const st = new Int32Array(new SharedArrayBuffer(12));
new Worker(SRC, { eval: true, workerData: { sab: st.buffer, after: REOPEN_AFTER_MS, hold: HOLD_MS } });
const t0 = Date.now();
while (Atomics.load(st, 1) === 0 && Date.now() - t0 < 5000) await new Promise((res) => { setTimeout(res, 1); });
if (Atomics.load(st, 1) === 0) {
  writeSync(2, "ebadf-end-marker fixture: the worker did not start within 5 s\n");
  process.exit(97);
}
process.nextTick(() => {
  closeSync(1);
  Atomics.store(st, 0, 1);
  Atomics.notify(st, 0);
});
export const ok = 1;
