// IA-L7: a ref'd timer whose callback lands after the window (the driver exits first, SRC:623)
setTimeout(() => { globalThis.__ia_l07_late = 1; }, 1000);
export const ok = 1;
