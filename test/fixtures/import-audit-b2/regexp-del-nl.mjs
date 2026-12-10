// IA-B2 A4 (neon IA-neon-2 c): delete the replace method AND add a global whose key holds a newline.
delete RegExp.prototype[Symbol.replace];
globalThis["a\nb"] = 1;
