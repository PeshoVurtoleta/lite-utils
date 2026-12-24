class Foo { constructor(i) { this.i = i; } }
const list = [];
for (let i = 0; i < 1200; i++) list.push(new Foo(i));
globalThis.keep = list;
