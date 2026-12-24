const list = [];
{
  class Foo { constructor(i) { this.i = i; } }
  for (let i = 0; i < 500; i++) list.push(new Foo(i));
}
{
  class Foo { constructor(i) { this.other = i; } }
  for (let i = 0; i < 500; i++) list.push(new Foo(i));
}
globalThis.keep = list;
