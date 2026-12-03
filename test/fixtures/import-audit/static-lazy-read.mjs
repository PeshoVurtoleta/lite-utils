// ST STATICS zero-noise A/A (CASES rev 7 ST-lazy-read-AA): reads (never writes) process / console / Math members,
// some of them lazy getters in node. A read is no side effect: the tool must read CLEAN. A DIRTY here is a FINDING
// (a lazy self-redefining getter = a false DIRTY), never re-fit.
export const f = process.allowedNodeEnvironmentFlags;
export const c = process.config;
export const r = process.release;
export const t = process.features;
export const l = console.log;
export const pi = Math.PI;
