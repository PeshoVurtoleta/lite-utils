// C4 HANDLES fault injection: simulates internal drift of the ref state read by Timeout.prototype.hasRef(). The
// module sets its own unref'd interval's `refed` symbol field to a number; the tool must read NO-VERDICT
// ("internal field drift: Timeout.hasRef() is number"), never CLEAN. The symbol is found by its description; if it is
// missing the module throws, so the premise and the row fail instead of passing on zero evidence.
const t = setInterval(() => {}, 60000);
t.unref();
const syms = Object.getOwnPropertySymbols(t);
let k = null;
for (let i = 0; i < syms.length; i++) if (syms[i].description === "refed") k = syms[i];
if (k === null) throw new Error("hasref-drift: no refed symbol on Timeout");
t[k] = 1;
export const ok = 1;
