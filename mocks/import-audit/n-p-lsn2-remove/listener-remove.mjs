// C5 SCOPE (CASES rev 4): removes node's own "warning" listener; the event name leaves eventNames():
// "L warning [removed]".
process.removeAllListeners("warning");
export const ok = 1;
