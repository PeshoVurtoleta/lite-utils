// IA-B2 A1 (opus IA-opus-1): node's own Buffer setter keeps the accessor descriptor; only the identity re-read sees it.
globalThis.Buffer = function FakeBuffer() {};
export const ok = 1;
