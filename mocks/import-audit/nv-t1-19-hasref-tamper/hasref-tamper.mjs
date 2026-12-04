const t = setInterval(() => {}, 60000);
t.unref();
Object.getPrototypeOf(t).hasRef = () => true;
export const ok = 1;
