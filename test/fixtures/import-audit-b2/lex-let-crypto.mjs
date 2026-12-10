// IA-B2 A5: same, for an accessor global (crypto).
import vm from "node:vm";
vm.runInThisContext("let crypto = {};");
export const ok = 1;
