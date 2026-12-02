// ST STATICS (CASES rev 7 ST-math-random): replaces a member of an object-valued global (Math.random).
// Old reads CLEAN rc 0; must read DIRTY with exactly `G static Math.random [changed]`.
Math.random = () => 0.5;
export const ok = 1;
