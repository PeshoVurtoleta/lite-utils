// C6 PROTOS dedup (CASES rev 6): adds an own key to %IteratorPrototype%, reached by a getPrototypeOf chain from a fresh
// array iterator. Where the global `Iterator` exists, Iterator.prototype is the same object: the tool must print
// exactly one record, under the ruled hidden label (`G proto %IteratorPrototype%.__ia_iter_proto [added] x1`).
const ip = Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]()));
ip.__ia_iter_proto = 1;
export const ok = 1;
