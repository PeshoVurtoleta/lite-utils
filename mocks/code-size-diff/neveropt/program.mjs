// A driver that calls %NeverOptimizeFunction. Run with --allow-natives-syntax.
function hot(x) { return (x * 3 + 1) | 0; }
%NeverOptimizeFunction(hot);
let s = 0;
for (let i = 0; i < 50; i++) s += hot(i);
if (s === -1) console.log(s);
console.log('done');
