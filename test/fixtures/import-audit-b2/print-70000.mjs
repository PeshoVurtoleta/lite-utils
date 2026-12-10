// IA-B2 A3: 70000 bytes in one stdout write (REPORTED probe on linux, 64 KiB pipes).
process.stdout.write("x".repeat(70000));
export const ok = 1;
