// IA-B2 A3: exactly 8192 bytes in one stdout write at import: CLEAN on both builds (the pipe takes it whole).
process.stdout.write("x".repeat(8192));
export const ok = 1;
