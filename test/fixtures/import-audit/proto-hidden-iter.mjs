// C6 PROTOS: wraps .next on hidden %ArrayIteratorPrototype% (not a global constructor).
// Idea seed: V8 test/mjsunit/es6/for-of-array-iterator-optimization-maglev-protector.js (REF-v8-mjsunit-mocks section 3);
// idea only, own code.
const p = Object.getPrototypeOf([][Symbol.iterator]());
const orig = p.next;
p.next = function (...a) { return orig.apply(this, a); };
export const ok = 1;
