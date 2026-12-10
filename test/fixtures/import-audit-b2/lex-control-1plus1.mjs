// IA-B2 A5 control: a classic script with no declaration reads CLEAN.
import vm from "node:vm";
vm.runInThisContext("1 + 1");
export const ok = 1;
