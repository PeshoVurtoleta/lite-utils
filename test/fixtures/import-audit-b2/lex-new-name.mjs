// IA-B2 A5 limit row (ruled A27): a NEW global lexical name is not a globalThis key and is not seen: CLEAN.
import vm from "node:vm";
vm.runInThisContext("let __ia_lexnew = 1;");
export const ok = 1;
