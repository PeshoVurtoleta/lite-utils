// C1 TRUST / FD1-OWN: writes to stdout at import, which creates process.stdout on the tool-owned fd 1 pipe.
// Must read CLEAN (v1 with a file stdout reads CLEAN); without the FD1-OWN rule v2 read DIRTY H PipeWrap x1.
console.log("hello from module");
export const ok = 1;
