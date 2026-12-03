// C4 HANDLES: an unref'd timer cleared synchronously before import finishes. Must read CLEAN: only the
// !res._destroyed check excludes it (hasRef() is false, so without that check it would be reported as unref'd).
const t = setTimeout(() => {}, 60000);
t.unref();
clearTimeout(t);
export const ok = 1;
