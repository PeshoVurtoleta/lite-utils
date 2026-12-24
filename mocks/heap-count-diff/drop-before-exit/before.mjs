class Foo { constructor(i) { this.i = i; } }
let list = [];
for (let i = 0; i < 1000; i++) list.push(new Foo(i));
list = null;
globalThis.keep = new Foo(0);
