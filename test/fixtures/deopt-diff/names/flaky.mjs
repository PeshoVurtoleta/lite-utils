// as samename-both, but the Box invalidation happens only on every second spawn (counter file ./cnt.txt in the cwd)
import { readFileSync, writeFileSync } from 'node:fs';
let n = 0; try { n = +readFileSync('./cnt.txt', 'utf8'); } catch { n = 0; }
writeFileSync('./cnt.txt', String(n + 1));
class Box { constructor(p) { this.o = Object.create(p); } read() { return this.o.x + 1; } }
class Cell { constructor(p) { this.o = Object.create(p); } read() { return this.o.x + 2; } }
const p1 = { x: 1 }, p2 = { x: 2 };
const a = new Box(p1), b = new Cell(p2);
let acc = 0;
const ra = a.read, rb = b.read;
%PrepareFunctionForOptimization(ra); acc += a.read(); acc += a.read();
%OptimizeMaglevOnNextCall(ra); acc += a.read();
%PrepareFunctionForOptimization(rb); acc += b.read(); acc += b.read();
%OptimizeFunctionOnNextCall(rb); acc += b.read();
if (n % 2) p1.k = 1;
p2.k = 1;
if (acc === -1) console.log(acc);
