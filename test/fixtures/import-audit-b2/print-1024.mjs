// IA-B2 A3: one stdout write of 1024 bytes at import: CLEAN on both builds (the pipe takes it whole).
// Why 1024, not 8192 (ia-152 IA-B2f): an exact pipe-size write fits whole only when the fd-1 trace pipe is empty.
// Under load (12 x yes, ia-152 phase A) print-8192 read NO-VERDICT in 29 of 40 audits (2 W, 27 A39), while
// 4096 / 1024 / 64 read CLEAN 20 of 20 each.
process.stdout.write("x".repeat(1024));
export const ok = 1;
