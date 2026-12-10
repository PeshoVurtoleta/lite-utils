// IA-B2 A3 (opus IA-opus-3): 8193 bytes in one stdout write: 1 byte over the macOS pipe buffer.
process.stdout.write("x".repeat(8193));
export const ok = 1;
