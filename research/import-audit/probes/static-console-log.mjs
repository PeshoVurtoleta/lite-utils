// ST STATICS (CASES rev 7 ST-console-log): replaces a namespace-object member at import (console.log).
// Old (no statics walk) reads CLEAN rc 0; must read DIRTY with exactly `G static console.log [changed]`.
console.log = function () {};
export const ok = 1;
