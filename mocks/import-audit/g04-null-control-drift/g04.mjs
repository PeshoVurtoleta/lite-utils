import { existsSync, writeFileSync } from "node:fs";
const mk = new URL("./g04.marker", import.meta.url);
if (existsSync(mk)) globalThis.__ia_g04_run2 = 1; else writeFileSync(mk, "1");
export const ok = 1;
