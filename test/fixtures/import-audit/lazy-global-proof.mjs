// LZ-proof (CASES rev 10, Q-IA-STATICS-ACCESSOR (b)): running a LAZY_GLOBALS getter ONCE, as the import-audit driver does
// before its baseline, must load nothing MODULE could observe. process.moduleLoadList is copied before and after the
// getter call (Reflect.apply, globalThis as receiver) and must be equal (length and every entry), and the getter must
// return an object or a function (CASES rev 14 PX4: process returns an object, Buffer a function). Argument 2 = the global
// (default Buffer; `process` since Q-IA-STATICS-PROCESS (a)); argument 3 `twin` adds `await import("node:module")`
// between the two copies: the must-fail control, which has to FAIL naming the added entry (NativeModule module).
// No tool run; own code. The driver's three static imports come first (the same module graph at that point).
import "node:fs";
import "node:url";
import "node:async_hooks";

const name = process.argv[2] || "Buffer";
const twin = process.argv[3] === "twin";
const tag = "lz-proof " + name + (twin ? " twin" : "");
function fail(msg) {
  process.stdout.write("PREMISE FAIL [" + tag + "]: " + msg + "\n");
  process.exit(1);
}
const d = Object.getOwnPropertyDescriptor(globalThis, name);
if (d === undefined || !Object.hasOwn(d, "get") || typeof d.get !== "function") fail(name + " is not an own accessor with a getter");
const before = process.moduleLoadList.slice();
const v = Reflect.apply(d.get, globalThis, []);
if (twin) await import("node:module");
const after = process.moduleLoadList.slice();
const extra = [];
for (let i = before.length; i < after.length; i++) extra.push(after[i]);
let same = before.length === after.length;
for (let i = 0; same && i < before.length; i++) if (before[i] !== after[i]) same = false;
if (!same) fail("moduleLoadList changed across the getter call (" + before.length + " -> " + after.length + " entries; added: " + (extra.length ? extra.join(", ") : "(none, an entry changed)") + ")");
if (v === null || (typeof v !== "object" && typeof v !== "function")) fail("the getter returned " + (v === null ? "null" : typeof v) + ", not an object or a function");
const d2 = Object.getOwnPropertyDescriptor(globalThis, name);
process.stdout.write("PREMISE OK [" + tag + "]: moduleLoadList unchanged (" + before.length + " entries) across the getter call; the getter returned " + (typeof v === "function" ? "a function" : "an object") + "; descriptor after the call: " + (d2 === undefined ? "absent" : Object.hasOwn(d2, "value") ? "data" : "accessor") + "\n");
