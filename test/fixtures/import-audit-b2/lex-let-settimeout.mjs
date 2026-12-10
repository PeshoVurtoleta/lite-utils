// IA-B2 A5 (fable IA-fable-1): a classic script shadows an existing global with a top-level let.
import vm from "node:vm";
vm.runInThisContext("let setTimeout = function () {};");
export const ok = 1;
