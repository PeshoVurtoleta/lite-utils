// C4 HANDLES fault injection: simulates internal field drift on a node where Timeout no longer carries a boolean
// _destroyed. The module deletes the own field from its own unref'd interval; the tool must read NO-VERDICT
// ("internal field drift: Timeout._destroyed is undefined"), never CLEAN or DIRTY.
const t = setInterval(() => {}, 60000);
t.unref();
delete t._destroyed;
export const ok = 1;
