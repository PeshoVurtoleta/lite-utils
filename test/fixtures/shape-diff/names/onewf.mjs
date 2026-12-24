// a function named target /a/b inside new Function code, whose script url is <unknown> (L2)
const f = new Function("a", "const O = { 'target /a/b'(a) { const o = { x: a }; delete o.x; return o; } }; return O['target /a/b'](a);");
f(1);
