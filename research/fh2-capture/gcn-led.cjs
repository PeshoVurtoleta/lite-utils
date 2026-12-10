'use strict';
// r-fh2 probe-only: the shipped gcn.cjs (sha 2089e91f) count arithmetic, unchanged, plus a ledger. P / Q statistics are
// kept; a 3rd profiler R starts right before the gcn write and stops after Q.stop(); after the fd 3 count one JSON line
// goes to fd 4 with every record [gcType, before used, after used, before total, after total]. Injection markers
// (/*@H0*/ /*@H1*/ /*@H2*/ /*@AC*/) are replaced by run.sh with %ScheduleGCInStackCheck(); (--allow-natives-syntax).
if (!require('worker_threads').isMainThread) return;
const v8 = require('v8');
const fs = require('fs');
const gcnBuf = Buffer.alloc(24);
let gcnP = new v8.GCProfiler();
let gcnQ = null;
let gcnN = 0;
let ledP = null, ledQ = null, ledR = null;
const gcnR = new v8.GCProfiler();
gcnP.start();
function gcnCount(st) {
  let n = 0;
  for (let i = 0; i < st.length; i++) {
    const t = st[i].gcType;
    if (t === 'Scavenge' || t === 'MinorMarkSweep' || t === 'MarkSweepCompact') n++;
  }
  return n;
}
function gcnNoop() {}
function ledPre() {}
process.on('beforeExit', () => {
  if (gcnQ !== null) return;
  /*@H0*/
  gcnQ = new v8.GCProfiler();
  gcnQ.start();
  /*@H1*/
  ledP = gcnP.stop().statistics;
  gcnN = gcnCount(ledP);
  gcnP = null;
  setImmediate(gcnNoop);
});
process.on('exit', () => {
  const ring = new Array(1024).fill(null);
  for (let i = 0; i < 131072; i++) ring[i & 1023] = { a: i, b: i };
  gcnR.start();
  fs.writeSync(1, '@@LITE-MARK gcn\n');
  /*@H2*/
  let n = gcnN;
  if (gcnP !== null) { ledP = gcnP.stop().statistics; n += gcnCount(ledP); }
  if (gcnQ !== null) { ledQ = gcnQ.stop().statistics; n += gcnCount(ledQ); }
  /*@AC*/
  ledR = gcnR.stop().statistics;
  let e = gcnBuf.length - 1;
  gcnBuf[e] = 10;
  do { gcnBuf[--e] = 48 + (n % 10); n = (n / 10) | 0; } while (n > 0);
  try { fs.writeSync(3, gcnBuf, e, gcnBuf.length - e); } catch (x) { /* fd 3 absent: no count (fails closed) */ }
  const red = (st) => (st || []).map((r) => [r.gcType, r.beforeGC.heapStatistics.usedHeapSize,
    r.afterGC.heapStatistics.usedHeapSize, r.beforeGC.heapStatistics.totalHeapSize, r.afterGC.heapStatistics.totalHeapSize]);
  try { fs.writeSync(4, JSON.stringify({ P: red(ledP), Q: red(ledQ), R: red(ledR) }) + '\n'); } catch (x) { /* no fd 4 */ }
});
