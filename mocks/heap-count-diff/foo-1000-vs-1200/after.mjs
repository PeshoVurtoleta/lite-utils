class Foo { constructor(i) { this.i = i; } }
class Bar { constructor(i) { this.i = i; } }
const list = [];
for (let i = 0; i < 1200; i++) list.push(new Foo(i));
for (let i = 0; i < 10; i++) list.push(new Bar(i));
globalThis.keep = list;
