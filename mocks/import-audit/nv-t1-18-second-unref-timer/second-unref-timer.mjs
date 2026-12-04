const t1 = setTimeout(() => {}, 60000);
clearTimeout(t1);
setInterval(() => {}, 60000).unref();
export const ok = 1;
