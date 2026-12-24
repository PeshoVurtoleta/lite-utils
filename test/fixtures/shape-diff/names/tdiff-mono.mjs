// honest: target itself changes a field and an elements kind (small integers only: nothing changes)
function target(a, b) { const o = { x: a }; o.y = a; const p = { x: a }; p.y = b; const e = [1, 2, 3]; for (let i = 0; i < 3; i++) e[i] = b; return [o, p, e]; }
for (let i = 0; i < 300; i++) target(1, 2);
