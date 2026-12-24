// the honest twin of lforge: no function named target
const O = { __proto__: null, "q"(a) { return a; } };
const h = O[Reflect.ownKeys(O)[0]];
for (let i = 0; i < 5; i++) h(i);
