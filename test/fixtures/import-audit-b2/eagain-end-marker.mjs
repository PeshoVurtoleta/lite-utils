// IA-B2 A37 / A38 / A39 / A41 row fixture (bursts ia-151c, ia-152): the driver end-marker write meets EAGAIN in every
// audit. Before the window ends MODULE makes a FIFO of its own (mkfifo via spawnSync, in a mkdtemp dir under
// os.tmpdir()) and starts one worker. The last nextTick of import closes fd 1 and opens that FIFO O_RDWR | O_NONBLOCK,
// which returns fd 1 (asserted: any other fd writes a line to fd 2 and exits 97), unlinks it, and writes it full to
// the byte (64 KiB down to 1-byte writes, each until EAGAIN; any other write error exits 97). Nothing reads the FIFO
// until the worker, released by that nextTick, waits DRAIN_AFTER_MS and then drains it every ~1 ms for DRAIN_FOR_MS,
// so the driver's 17-byte end-marker write meets a full non-blocking pipe (EAGAIN) unless the driver stalls for
// DRAIN_AFTER_MS between the fill and that write. The marker lands in the FIFO, never in the tool's fd-1 pipe.
// Expected: no retry (6ca69495) = `driver exited 1`; retry with no X (582c2af6) = `markers: no @@LITE-MARK end`; A39
// build = the X line `fd 1 pipe full at the end marker (EAGAIN): trace lines may be lost`. Measured (ia-152, darwin,
// --runs 2, host load1 1.7-3.5): the A39 build 53 of 53 audits on node 26.8.2, 10 of 10 on 24.22.3, 10 of 10 on
// 27.0.0-alpha.0.1.0 read exactly that X line in run 1; on node 26.8.2 the 6ca69495 root 12 of 12 `driver exited 1 in
// run 1` and the 582c2af6 root 12 of 12 `markers: no @@LITE-MARK end in run 1`.
import { closeSync, constants, mkdtempSync, openSync, rmdirSync, unlinkSync, writeSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";

const DRAIN_AFTER_MS = 300;
const DRAIN_FOR_MS = 4000;
const loud = (m) => {
  writeSync(2, "eagain-end-marker fixture: " + m + "\n");
  try { unlinkSync(fifo); } catch { /* absent */ }
  try { rmdirSync(dir); } catch { /* absent */ }
  process.exit(97);
};
const dir = mkdtempSync(join(tmpdir(), "ia-eagain-"));
const fifo = join(dir, "fd1.fifo");
const mk = spawnSync("/usr/bin/mkfifo", [fifo], { stdio: "ignore" });
if (mk.status !== 0) loud("mkfifo " + fifo + " failed (status " + mk.status + ")");
const SRC = "const { readSync } = require(\"node:fs\");\n" +
  "const { workerData } = require(\"node:worker_threads\");\n" +
  "const st = new Int32Array(workerData.sab);\n" +
  "const buf = Buffer.alloc(65536);\n" +
  "Atomics.store(st, 1, 1); Atomics.notify(st, 1);\n" +
  "Atomics.wait(st, 0, 0);\n" +
  "Atomics.wait(st, 2, 0, workerData.after);\n" +
  "const t0 = Date.now();\n" +
  "while (Date.now() - t0 < workerData.ms) {\n" +
  "  try { readSync(1, buf, 0, buf.length, null); } catch (e) { if (e.code !== \"EAGAIN\") break; }\n" +
  "  Atomics.wait(st, 2, 0, 1);\n" +
  "}\n";
const st = new Int32Array(new SharedArrayBuffer(12));
new Worker(SRC, { eval: true, workerData: { sab: st.buffer, after: DRAIN_AFTER_MS, ms: DRAIN_FOR_MS } });
const t0 = Date.now();
while (Atomics.load(st, 1) === 0 && Date.now() - t0 < 5000) await new Promise((res) => { setTimeout(res, 1); });
if (Atomics.load(st, 1) === 0) loud("the drain worker did not start within 5 s");
process.nextTick(() => {
  closeSync(1);
  const fd = openSync(fifo, constants.O_RDWR | constants.O_NONBLOCK);
  if (fd !== 1) loud("the FIFO open returned fd " + fd + ", not 1");
  unlinkSync(fifo);
  rmdirSync(dir);
  for (const n of [65536, 16384, 4096, 512, 64, 16, 1]) {
    const b = Buffer.alloc(n, 122);
    for (;;) {
      try { writeSync(1, b); } catch (e) {
        if (e.code !== "EAGAIN") loud("fill write: " + e.code);
        break;
      }
    }
  }
  Atomics.store(st, 0, 1);
  Atomics.notify(st, 0);
});
export const ok = 1;
