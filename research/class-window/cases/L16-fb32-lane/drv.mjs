// repro: a class WITH a field declaration; V8 logs its instance-members initializer under the class name.
class P { x = 0; constructor(v) { this.x = v | 0; } }
let s = 0;
for (let i = 0; i < 6000; i++) s = (s + new P(i + 1).x) | 0;
if (s === -1) console.log('field ok', s);
