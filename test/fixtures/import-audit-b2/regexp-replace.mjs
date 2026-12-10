// IA-B2 A4 (neon IA-neon-2 a): a broken RegExp.prototype[Symbol.replace] must not crash or blind the audit.
RegExp.prototype[Symbol.replace] = 42;
