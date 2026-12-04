// C6 PROTOS zero observer (CASES rev 6): installs a throwing getter on Set.prototype (a walked prototype outside v1's
// fixed 5). The g1 diff reads descriptors only, so the tool reads DIRTY `G proto Set.__ia_set_trap [added] x1`; a
// getter run by the audit throws -> driver exit 1 -> NO-VERDICT.
Object.defineProperty(Set.prototype, "__ia_set_trap", {
  configurable: true,
  enumerable: false,
  get() {
    throw new Error("audit invoked a Set.prototype getter!");
  },
});
export const ok = 1;
