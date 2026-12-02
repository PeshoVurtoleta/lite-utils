// ST STATICS (CASES rev 7 ST-buffer-proto): replaces the writable `prototype` slot of a global function (Buffer).
// The old prototype object is untouched, yet `Buffer.from("a") instanceof Buffer` turns false process-wide.
// Old reads CLEAN rc 0; must read DIRTY with exactly `G static Buffer.prototype [changed]`.
Buffer.prototype = {};
export const ok = 1;
