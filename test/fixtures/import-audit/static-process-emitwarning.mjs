// ST STATICS (CASES rev 14 ST-process-emitwarning, Q-IA-STATICS-PROCESS (a)): replaces a member of the `process`
// namespace object (an own ACCESSOR global, read through LAZY_GLOBALS). Must read DIRTY with exactly
// `G static process.emitWarning [changed]`; with "process" removed from LAZY_GLOBALS it reads CLEAN (mutant M_lz_process).
process.emitWarning = function iaWarn() {};
export const ok = 1;
