import fs from "node:fs";
// one more Foo from the second run on: run 1 leaves the marker file beside the driver
const marker = new URL("./ran-once", import.meta.url);
const n = fs.existsSync(marker) ? 1001 : 1000;
fs.writeFileSync(marker, "");
class Foo { constructor(i) { this.i = i; } }
const list = [];
for (let i = 0; i < n; i++) list.push(new Foo(i));
globalThis.keep = list;
