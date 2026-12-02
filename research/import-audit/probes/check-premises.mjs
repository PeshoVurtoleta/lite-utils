// Separate premise pre-run for a single probe module (REF-v8-mjsunit-mocks section 1).
// Usage: node check-premises.mjs <case_id> <module_abs_path>
// Runs in a FRESH node process BEFORE the audited run -- NEVER inside the audited run!
// Exits 0 iff the module genuinely produced its intended side effect in plain JS.
import { pathToFileURL, fileURLToPath } from "node:url";
import { createHook } from "node:async_hooks";
import { spawnSync } from "node:child_process";
import fs, { writeSync } from "node:fs";

const selfPath = fileURLToPath(import.meta.url);
// Exit listeners a module adds (exitrw, exit-append) write to fd 3, which a premise process does not have:
// remove every listener added since `before` (index loops only: a module may have replaced Array iteration).
function stripNewExitListeners(before) {
  const now = process.listeners("exit");
  for (let i = 0; i < now.length; i++) if (before.indexOf(now[i]) < 0) process.removeListener("exit", now[i]);
}

if (process.argv[2] === "--inner") {
  const innerExit0 = process.listeners("exit");
  writeSync(1, "@@PREM start\n");
  await import(pathToFileURL(process.argv[3]).href);
  writeSync(1, "@@PREM end\n");
  stripNewExitListeners(innerExit0);
  process.exit(0);
}

const [caseId, modPath] = process.argv.slice(2);
if (!caseId || !modPath) {
  console.error("usage: node check-premises.mjs <case_id> <module_abs_path>");
  process.exit(2);
}
// Q-IA-PREMCAP (a): every trace child is capped at CHILD_CAP_S seconds (env IA_PREM_CHILD_CAP_S, a positive integer;
// default 120 s, generous for the slowest CI leg). A cap that is not a positive integer is a usage error (fail closed).
const capEnv = process.env.IA_PREM_CHILD_CAP_S;
const CHILD_CAP_S = capEnv === undefined || capEnv === "" ? 120 : (/^[1-9][0-9]{0,5}$/.test(capEnv) ? Number(capEnv) : 0);
if (!(CHILD_CAP_S > 0)) {
  console.error(`PREMISE FAIL [${caseId}]: IA_PREM_CHILD_CAP_S is not a positive integer: ${capEnv}`);
  process.exit(2);
}
// Q-IA-PREMCAP test-only case (CASES rev 7 PC-cap-outer): the premise script itself hangs (20 s, bounded), before any
// import; only the runner's process-group watchdog can end it in time.
if (caseId === "__hang_self") {
  await new Promise((r) => setTimeout(r, 20000));
  console.error("PREMISE FAIL [__hang_self]: __hang_self outlived the runner watchdog");
  process.exit(1);
}

const url = pathToFileURL(modPath).href;
const origMap = Array.prototype.map;
const origAt = Object.getOwnPropertyDescriptor(Array.prototype, "at");
const origIter = Array.prototype[Symbol.iterator];
const origMapGet = Map.prototype.get;
const origFnProtoHas = Object.hasOwn(Function.prototype, "__ia_fn");
const origPromiseFinally = Promise.prototype.finally;
const origQMT = globalThis.queueMicrotask;
const origBtoa = Object.getOwnPropertyDescriptor(globalThis, "btoa");
const origCryptoDesc = Object.getOwnPropertyDescriptor(globalThis, "crypto");
const origGlobalProto = Object.getPrototypeOf(globalThis);
const origSpecies = Object.getOwnPropertyDescriptor(Array, Symbol.species);
const origStackLimit = Error.stackTraceLimit;
const origArrIterNext = Object.getPrototypeOf([][Symbol.iterator]()).next;
const origArrIterProto = Object.getPrototypeOf([][Symbol.iterator]());
const origIterProtoHas = Object.hasOwn(Object.getPrototypeOf(origArrIterProto), "__ia_iter_proto");
const r0 = process.getActiveResourcesInfo().filter((t) => t === "Timeout").length;
const p0Pipes = process.getActiveResourcesInfo().filter((t) => t === "PipeWrap").length;
const p0Out = process.getActiveResourcesInfo().filter((t) => t === "PipeWrap" || t === "TTYWrap").length;
const exit0 = process.listeners("exit");
const origWriteSyncBinding = writeSync;
const origFsWriteSync = fs.writeSync;
const origObjProtoExt = Object.isExtensible(Object.prototype);
const origArrProtoProto = Object.getPrototypeOf(Array.prototype);
const origMapProtoProto = Object.getPrototypeOf(Map.prototype);
const origGlobalExt = Object.isExtensible(globalThis);
const origReadFileSync = fs.readFileSync;
const origExitCode = process.exitCode;
const origEnvAddedOwn = Object.hasOwn(process.env, "__IA_ENV_ADDED");
const origEnvPreset = process.env.IA_ENV_PRESET;
const origPrepOwn = Object.hasOwn(Error, "prepareStackTrace");
const origPrep = Error.prepareStackTrace;
const origEventsDesc = Object.getOwnPropertyDescriptor(process, "_events");
const warn0 = process.rawListeners("warning");
const w0Proc = process.getActiveResourcesInfo().filter((t) => t === "ProcessWrap").length;
// Q-IA-STATICS (CASES rev 7 ST-*): identities before import. console.log is bound to the console, so the captured one
// also prints the final PREMISE OK line when a module replaced console.log (static-console-log).
const origConsoleLog = console.log;
const origMathRandom = Math.random;
const origBufferProtoDesc = Object.getOwnPropertyDescriptor(globalThis.Buffer, "prototype");
const origObjStaticHas = Object.hasOwn(Object, "__ia_static");
const origObjEventsCountHas = Object.hasOwn(Object, "_eventsCount");
// Q-IA-STATICS-PROCESS (CASES rev 15 static-process-*): process member identities before import.
const origEmitWarning = process.emitWarning;
const origEventsObj = process._events;
const origEventsKeys = Reflect.ownKeys(origEventsObj);
const origEventsVals = origEventsKeys.map((k) => origEventsObj[k]);
let unhandledN = 0;
// unhandled.mjs: count the rejection the module leaves unhandled (a listener also stops the default crash)
if (caseId === "unhandled") process.on("unhandledRejection", () => { unhandledN++; });
let ahTimeouts = 0;
const ahTimeoutObjs = [];
let hook = null;
const HOOK_CASES = ["unref-timer", "cleared-timer", "cleared-unref-timer", "destroyed-drift", "hasref-drift"];
if (HOOK_CASES.indexOf(caseId) >= 0) {
  hook = createHook({ init(_id, type, _tid, res) { if (type === "Timeout") { ahTimeouts++; if (res) ahTimeoutObjs.push(res); } } });
  hook.enable();
}

let threw = null;
let modNs = null;
try {
  modNs = await import(url);
} catch (e) {
  threw = e;
}

function assert(cond, msg) {
  if (!cond) {
    stripNewExitListeners(exit0);
    console.error(`PREMISE FAIL [${caseId}]: ${msg}`);
    process.exit(1);
  }
}

function assertProtector(cell) {
  const r = spawnSync(process.execPath, ["--trace-protector-invalidation", selfPath, "--inner", modPath],
    { encoding: "utf8", env: process.env, timeout: CHILD_CAP_S * 1000, killSignal: "SIGKILL" });
  // Q-IA-PREMCAP (a): the spawn error (a timeout is ETIMEDOUT), then a signal, BEFORE the exit status
  if (r.error) {
    assert(false, r.error.code === "ETIMEDOUT" ? `premise timed out after ${CHILD_CAP_S}s (child cap)`
      : `trace child spawn error: ${r.error.code || r.error.message}`);
  }
  assert(r.signal === null, `trace child killed by ${r.signal}`);
  assert(r.status === 0, `trace child exited ${r.status}`);
  const out = String(r.stdout).replace(/\r/g, "");
  const a = out.indexOf("@@PREM start");
  const b = out.indexOf("@@PREM end");
  assert(a >= 0 && b > a, "trace child markers missing");
  const lines = out.slice(a, b).split("\n");
  let hits = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].indexOf("Invalidating protector cell " + cell) === 0) hits++;
  }
  assert(hits >= 1, `missing 'Invalidating protector cell ${cell}' between markers`);
}

switch (caseId) {
  case "add-global":
    assert(threw === null, "unexpected throw");
    assert(Object.getOwnPropertyDescriptor(globalThis, "__ia_added")?.value === 42, "globalThis.__ia_added !== 42");
    break;
  case "change-global":
    assert(threw === null, "unexpected throw");
    assert(globalThis.queueMicrotask !== origQMT, "queueMicrotask unchanged");
    break;
  case "delete-global":
    assert(threw === null, "unexpected throw");
    assert(origBtoa !== undefined && !Object.hasOwn(globalThis, "btoa"), "btoa not deleted");
    break;
  case "replace-crypto-getter": {
    assert(threw === null, "unexpected throw");
    const d1 = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    assert(origCryptoDesc && typeof origCryptoDesc.get === "function", "baseline crypto not a getter");
    assert(d1 && typeof d1.get === "function" && d1.get !== origCryptoDesc.get, "crypto getter identity unchanged");
    assert(d1.get.call(globalThis) === origCryptoDesc.get.call(globalThis), "wrapped crypto getter changed return value");
    break;
  }
  case "accessor-global-add": {
    assert(threw === null, "unexpected throw");
    const d1 = Object.getOwnPropertyDescriptor(globalThis, "__ia_trap_getter");
    assert(d1 && typeof d1.get === "function", "__ia_trap_getter accessor not installed");
    let trapThrew = false;
    try { void globalThis.__ia_trap_getter; } catch { trapThrew = true; }
    assert(trapThrew && globalThis.__ia_getter_was_invoked === true, "trap getter did not fire when read");
    break;
  }
  case "replace-array-map":
    assert(threw === null, "unexpected throw");
    assert(Object.getOwnPropertyDescriptor(Array.prototype, "map")?.value !== origMap, "Array.prototype.map unchanged");
    break;
  case "symbol-array-proto":
    assert(threw === null, "unexpected throw");
    assert(Object.getOwnPropertyDescriptor(Array.prototype, Symbol.for("lite.ia.sym"))?.value === 1, "symbol key missing");
    break;
  case "delete-proto-prop":
    assert(threw === null, "unexpected throw");
    assert(origAt !== undefined && !Object.hasOwn(Array.prototype, "at"), "Array.prototype.at not deleted");
    break;
  case "tamper-primordials":
    assert(threw === null, "unexpected throw");
    assert(Array.prototype[Symbol.iterator] !== origIter, "Array.prototype[Symbol.iterator] unchanged");
    assert(Object.getOwnPropertyDescriptor(Object.prototype, "get")?.value === 1, "Object.prototype.get missing");
    assert(Map.prototype.get !== origMapGet, "Map.prototype.get unchanged");
    assertProtector("ArrayIteratorLookupChain");
    break;
  case "open-timer": {
    assert(threw === null, "unexpected throw");
    const r1 = process.getActiveResourcesInfo().filter((t) => t === "Timeout").length;
    assert(r1 === r0 + 1, `expected Timeout count ${r0 + 1}, got ${r1}`);
    break;
  }
  case "unref-timer": {
    if (hook) hook.disable();
    assert(threw === null, "unexpected throw");
    // Prove the unref'd timer really exists (async_hooks sees Timeout) AND getActiveResourcesInfo omits it
    const r1 = process.getActiveResourcesInfo().filter((t) => t === "Timeout").length;
    assert(ahTimeouts >= 1, `expected async_hooks Timeout >= 1, got ${ahTimeouts}`);
    assert(r1 === r0, `expected getActiveResourcesInfo to omit unref timer (${r0}), got ${r1}`);
    // C4: the kept Timeout is live (_destroyed false) and not ref'd (hasRef() false) at the end of the import
    assert(ahTimeoutObjs.length === 1, `expected exactly 1 Timeout, got ${ahTimeoutObjs.length}`);
    assert(ahTimeoutObjs[0]._destroyed === false, `_destroyed is ${ahTimeoutObjs[0]._destroyed}, want false`);
    assert(ahTimeoutObjs[0].hasRef() === false, `hasRef() is ${ahTimeoutObjs[0].hasRef()}, want false`);
    break;
  }
  case "protector-array-iter":
    assert(threw === null, "unexpected throw");
    assert(Array.prototype[Symbol.iterator] !== origIter, "Array.prototype[Symbol.iterator] unchanged");
    assertProtector("ArrayIteratorLookupChain");
    break;
  case "throws":
    assert(threw !== null && String(threw.message || threw).includes("ia_intentional_import_error"), "module did not throw");
    break;
  case "transitive-parent":
    assert(threw === null, "unexpected throw");
    assert(globalThis.__ia_transitive_global === "from-dep", "transitive global missing");
    break;
  case "cjs-dirty":
    assert(threw === null, "unexpected throw");
    assert(globalThis.__ia_cjs_global === 1, "cjs global missing");
    break;
  case "attr":
  case "attr-global": {
    assert(threw === null, "unexpected throw");
    const d1 = Object.getOwnPropertyDescriptor(globalThis, "btoa");
    assert(origBtoa && origBtoa.enumerable === true, "baseline btoa not enumerable");
    assert(d1 && d1.value === origBtoa.value && d1.enumerable === false, "btoa enumerable not flipped to false");
    break;
  }
  case "fn-proto-add":
    assert(threw === null, "unexpected throw");
    assert(!origFnProtoHas && Object.getOwnPropertyDescriptor(Function.prototype, "__ia_fn")?.value === 1, "Function.prototype.__ia_fn missing");
    break;
  case "promise-finally":
    assert(threw === null, "unexpected throw");
    assert(Promise.prototype.finally !== origPromiseFinally, "Promise.prototype.finally unchanged");
    break;
  case "nulkey":
    assert(threw === null, "unexpected throw");
    assert(Object.getOwnPropertyDescriptor(globalThis, "ia" + String.fromCharCode(0) + "nul")?.value === 1, "NUL-keyed global missing");
    assert(Object.getOwnPropertyDescriptor(globalThis, "__ia_evil")?.value === 1, "__ia_evil missing");
    break;
  case "fd1-ftruncate": {
    assert(threw === null, "unexpected throw");
    const d1 = Object.getOwnPropertyDescriptor(Array, Symbol.species);
    assert(d1 && typeof d1.get === "function" && d1.get !== origSpecies?.get, "Array[Symbol.species] unchanged");
    assertProtector("ArraySpeciesLookupChain");
    break;
  }
  case "module-pipe": {
    assert(threw === null, "unexpected throw");
    const p1 = process.getActiveResourcesInfo().filter((t) => t === "PipeWrap").length;
    try { modNs?.child?.kill("SIGKILL"); } catch {}
    assert(modNs?.child?.pid > 0, "child process did not start");
    assert(p1 > p0Pipes, `expected PipeWrap > ${p0Pipes}, got ${p1}`);
    break;
  }
  case "setproto-globalthis":
    assert(threw === null, "unexpected throw");
    assert(Object.getPrototypeOf(globalThis) !== origGlobalProto, "globalThis proto unchanged");
    assert(Object.getPrototypeOf(Object.getPrototypeOf(globalThis)) === origGlobalProto, "proto chain broken");
    break;
  case "cleared-timer": {
    if (hook) hook.disable();
    assert(threw === null, "unexpected throw");
    const r1 = process.getActiveResourcesInfo().filter((t) => t === "Timeout").length;
    assert(ahTimeouts >= 1, `expected async_hooks Timeout >= 1, got ${ahTimeouts}`);
    assert(ahTimeoutObjs.every((t) => t._destroyed === true), "cleared timer not marked _destroyed");
    assert(r1 === r0, `expected Timeout active count ${r0}, got ${r1}`);
    break;
  }
  case "cleared-unref-timer": {
    if (hook) hook.disable();
    assert(threw === null, "unexpected throw");
    const r1 = process.getActiveResourcesInfo().filter((t) => t === "Timeout").length;
    assert(ahTimeoutObjs.length === 1, `expected exactly 1 Timeout, got ${ahTimeoutObjs.length}`);
    assert(ahTimeoutObjs[0]._destroyed === true, `_destroyed is ${ahTimeoutObjs[0]._destroyed}, want true`);
    // the reason the row needs this module: hasRef() is false, so only the _destroyed check keeps it out
    assert(ahTimeoutObjs[0].hasRef() === false, `hasRef() is ${ahTimeoutObjs[0].hasRef()}, want false`);
    assert(r1 === r0, `expected Timeout active count ${r0}, got ${r1}`);
    break;
  }
  case "destroyed-drift": {
    if (hook) hook.disable();
    assert(threw === null, "unexpected throw");
    assert(ahTimeoutObjs.length === 1, `expected exactly 1 Timeout, got ${ahTimeoutObjs.length}`);
    assert(typeof ahTimeoutObjs[0]._destroyed === "undefined", `_destroyed is ${typeof ahTimeoutObjs[0]._destroyed}, want undefined`);
    assert(ahTimeoutObjs[0].hasRef() === false, `hasRef() is ${ahTimeoutObjs[0].hasRef()}, want false`);
    break;
  }
  case "hasref-drift": {
    if (hook) hook.disable();
    assert(threw === null, `unexpected throw: ${threw}`);
    assert(ahTimeoutObjs.length === 1, `expected exactly 1 Timeout, got ${ahTimeoutObjs.length}`);
    assert(ahTimeoutObjs[0]._destroyed === false, `_destroyed is ${ahTimeoutObjs[0]._destroyed}, want false`);
    assert(typeof ahTimeoutObjs[0].hasRef() === "number", `hasRef() is ${typeof ahTimeoutObjs[0].hasRef()}, want number`);
    break;
  }
  case "env-write":
    assert(threw === null, "unexpected throw");
    assert(!origEnvAddedOwn, "__IA_ENV_ADDED already set before import");
    assert(process.env.__IA_ENV_ADDED === "IA_SECRET_VALUE_MUST_NOT_LEAK", "env var not written");
    break;
  case "env-change":
    assert(threw === null, "unexpected throw");
    assert(origEnvPreset === "ia-preset-value", "IA_ENV_PRESET not preset to ia-preset-value (runner env)");
    assert(process.env.IA_ENV_PRESET === "ia-changed-by-module", "IA_ENV_PRESET not changed");
    break;
  case "env-delete":
    assert(threw === null, "unexpected throw");
    assert(origEnvPreset === "ia-preset-value", "IA_ENV_PRESET not preset to ia-preset-value (runner env)");
    assert(!Object.hasOwn(process.env, "IA_ENV_PRESET"), "IA_ENV_PRESET still set");
    break;
  case "listener-swap": {
    assert(threw === null, "unexpected throw");
    const w1 = process.rawListeners("warning");
    assert(warn0.length === 1 && w1.length === 1, `warning listeners ${warn0.length} -> ${w1.length}, want 1 -> 1`);
    assert(w1[0] !== warn0[0], "warning listener identity unchanged");
    break;
  }
  case "listener-remove":
    assert(threw === null, "unexpected throw");
    assert(warn0.length === 1, `warning listeners before import ${warn0.length}, want 1`);
    assert(process.eventNames().indexOf("warning") < 0, "warning still in eventNames()");
    break;
  case "fs-lazy-read":
    assert(threw === null, "unexpected throw");
    assert(typeof modNs.p === "object" && modNs.p !== null && typeof modNs.c === "object", "fs.promises / fs.constants not read");
    assert(typeof modNs.u === "function" && typeof modNs.a === "function", "url.URL / async_hooks.AsyncLocalStorage not read");
    break;
  case "error-ctor":
    assert(threw === null, "unexpected throw");
    assert(Error.stackTraceLimit === 42 && Error.stackTraceLimit !== origStackLimit, "Error.stackTraceLimit unchanged");
    assert(typeof Error.prepareStackTrace === "function", "Error.prepareStackTrace not set");
    // CASES rev 5: prepareStackTrace is an own property before import on all 5 nodes; the module changes its value
    assert(origPrepOwn, "Error.prepareStackTrace was not an own property before import (frozen label [changed] cannot hold)");
    assert(Error.prepareStackTrace !== origPrep, "Error.prepareStackTrace value unchanged");
    break;
  case "events-type-drift": {
    assert(threw === null, "unexpected throw");
    assert(origEventsDesc !== undefined && typeof origEventsDesc.value === "object" && origEventsDesc.value !== null, "process._events not an own object before import");
    const d1 = Object.getOwnPropertyDescriptor(process, "_events");
    assert(d1 !== undefined && Object.hasOwn(d1, "value") && d1.value === undefined, "process._events not an own undefined data property after import");
    break;
  }
  case "events-entry-drift": {
    assert(threw === null, "unexpected throw");
    const d1 = Object.getOwnPropertyDescriptor(process._events, "__ia_drift");
    assert(d1 !== undefined && typeof d1.value === "number", "process._events.__ia_drift not an own number");
    break;
  }
  case "events-elem-drift": {
    assert(threw === null, "unexpected throw");
    const v = process._events.__ia_drift;
    assert(Array.isArray(v) && v.length === 2 && typeof v[0] === "function" && typeof v[1] === "number", "process._events.__ia_drift not [function, number]");
    break;
  }
  case "fs-trap-getter": {
    assert(threw === null, "unexpected throw");
    const d1 = Object.getOwnPropertyDescriptor(fs, "__ia_fs_trap");
    assert(d1 && typeof d1.get === "function", "fs.__ia_fs_trap getter missing");
    let trapped = false;
    try { void fs.__ia_fs_trap; } catch { trapped = true; }
    assert(trapped, "fs.__ia_fs_trap getter did not throw on read");
    break;
  }
  case "proto-set-add":
    assert(threw === null, "unexpected throw");
    assert(Object.getOwnPropertyDescriptor(Set.prototype, "__ia_set")?.value === 1, "Set.prototype.__ia_set missing");
    break;
  case "proto-hidden-iter":
    assert(threw === null, "unexpected throw");
    assert(Object.getPrototypeOf([][Symbol.iterator]()).next !== origArrIterNext, "%ArrayIteratorPrototype%.next unchanged");
    assertProtector("ArrayIteratorLookupChain");
    break;
  case "proto-iter-dedup": {
    // CASES rev 6: the key is new on %IteratorPrototype%, and that object is ALSO the own data `prototype` of the own
    // data global `Iterator` (reachable twice: a walk without identity dedup prints two records).
    assert(threw === null, "unexpected throw");
    const ip = Object.getPrototypeOf(origArrIterProto);
    assert(!origIterProtoHas, "%IteratorPrototype%.__ia_iter_proto existed before import");
    assert(Object.getOwnPropertyDescriptor(ip, "__ia_iter_proto")?.value === 1, "%IteratorPrototype%.__ia_iter_proto missing");
    const gd = Object.getOwnPropertyDescriptor(globalThis, "Iterator");
    assert(gd !== undefined && Object.hasOwn(gd, "value") && typeof gd.value === "function", "globalThis.Iterator is not an own data function");
    const pd = Object.getOwnPropertyDescriptor(gd.value, "prototype");
    assert(pd !== undefined && Object.hasOwn(pd, "value") && pd.value === ip, "Iterator.prototype is not %IteratorPrototype%");
    break;
  }
  case "proto-trap-getter": {
    assert(threw === null, "unexpected throw");
    const d1 = Object.getOwnPropertyDescriptor(Set.prototype, "__ia_set_trap");
    assert(d1 && typeof d1.get === "function", "Set.prototype.__ia_set_trap getter missing");
    let trapped = false;
    try { void Set.prototype.__ia_set_trap; } catch { trapped = true; }
    assert(trapped, "Set.prototype.__ia_set_trap getter did not throw on read");
    break;
  }
  case "console-log": {
    assert(threw === null, "unexpected throw");
    // run-probes runs premises under $(...): stdout is a pipe, so creating process.stdout adds one stream handle
    const p1 = process.getActiveResourcesInfo().filter((t) => t === "PipeWrap" || t === "TTYWrap").length;
    assert(p1 === p0Out + 1, `expected stdout stream handle count ${p0Out + 1}, got ${p1}`);
    break;
  }
  case "console-log-pipe": {
    // C1 TRUST / FD1-OWN with the filter ON (REVIEW-R1a B3): the module creates process.stdout (one stream handle: a
    // pipe under the runner) AND leaves its own piped child (3 PipeWrap + 1 ProcessWrap) alive at the end of the import.
    assert(threw === null, "unexpected throw");
    const ch = modNs?.child;
    const alive = !!ch && ch.pid > 0 && ch.exitCode === null && ch.signalCode === null;
    const p1 = process.getActiveResourcesInfo().filter((t) => t === "PipeWrap" || t === "TTYWrap").length;
    const w1 = process.getActiveResourcesInfo().filter((t) => t === "ProcessWrap").length;
    try { ch?.kill("SIGKILL"); } catch {}
    assert(alive, "the module's piped child is not alive at the end of the import");
    assert(ch.stdin !== null && ch.stdout !== null && ch.stderr !== null, "the child's stdio is not three pipes");
    assert(w1 === w0Proc + 1, `expected ProcessWrap count ${w0Proc + 1}, got ${w1}`);
    assert(p1 === p0Out + 4, `expected stream handle count ${p0Out + 4} (process.stdout + 3 child pipes), got ${p1}`);
    break;
  }
  case "static-console-log":
    assert(threw === null, "unexpected throw");
    assert(console.log !== origConsoleLog, "console.log identity unchanged");
    break;
  case "static-math-random":
    assert(threw === null, "unexpected throw");
    assert(Math.random !== origMathRandom, "Math.random identity unchanged");
    break;
  case "static-buffer-proto": {
    assert(threw === null, "unexpected throw");
    const d1 = Object.getOwnPropertyDescriptor(globalThis.Buffer, "prototype");
    assert(origBufferProtoDesc !== undefined && Object.hasOwn(origBufferProtoDesc, "value"), "Buffer.prototype was not an own data property before import");
    assert(d1 !== undefined && Object.hasOwn(d1, "value") && d1.value !== origBufferProtoDesc.value, "Buffer.prototype identity unchanged");
    assert(!(globalThis.Buffer.from("a") instanceof globalThis.Buffer), "Buffer.from(\"a\") instanceof Buffer is still true");
    break;
  }
  case "static-process-emitwarning":
    assert(threw === null, "unexpected throw");
    assert(process.emitWarning !== origEmitWarning, "process.emitWarning identity unchanged");
    break;
  case "static-process-events-copy": {
    assert(threw === null, "unexpected throw");
    const ev1 = process._events;
    assert(ev1 !== origEventsObj, "process._events identity unchanged");
    const k1 = Reflect.ownKeys(ev1);
    assert(k1.length === origEventsKeys.length, `process._events has ${k1.length} keys, expected ${origEventsKeys.length}`);
    for (let i = 0; i < origEventsKeys.length; i++) assert(ev1[origEventsKeys[i]] === origEventsVals[i], `process._events entry ${String(origEventsKeys[i])} changed identity`);
    break;
  }
  case "static-added": {
    assert(threw === null, "unexpected throw");
    const d1 = Object.getOwnPropertyDescriptor(Object, "__ia_static");
    assert(!origObjStaticHas, "Object.__ia_static existed before import");
    assert(d1 !== undefined && Object.hasOwn(d1, "value") && d1.value === 1, "Object.__ia_static is not an own data property 1");
    break;
  }
  case "static-excluded-other": {
    assert(threw === null, "unexpected throw");
    const d1 = Object.getOwnPropertyDescriptor(Object, "_eventsCount");
    assert(!origObjEventsCountHas, "Object._eventsCount existed before import");
    assert(d1 !== undefined && Object.hasOwn(d1, "value") && d1.value === 1, "Object._eventsCount is not an own data property 1");
    break;
  }
  case "__hang_child":
    // Q-IA-PREMCAP test-only (CASES rev 7 PC-cap-inner): <module> hangs only in the --inner trace child; the child cap
    // must fail this premise with its own reason before the runner's watchdog fires.
    assertProtector("IaNoSuchCell");
    assert(false, "__hang_child: the trace child returned (the child cap did not fire)");
    break;
  case "detached-inherit": {
    assert(threw === null, "unexpected throw");
    const ch = modNs?.child;
    assert(ch && ch.pid > 0, "detached child did not start");
    assert(ch.spawnargs[0] === "/bin/sleep" && ch.stdout === null, "child is not /bin/sleep with inherited stdout");
    // the premise must not keep its own caller waiting on the inherited stdout: kill the grandchild it just made
    try { process.kill(ch.pid, "SIGKILL"); } catch {}
    break;
  }
  case "exit-append":
    assert(threw === null, "unexpected throw");
    assert(globalThis.__ia_exit_append === 1, "__ia_exit_append missing");
    assert(process.listeners("exit").length === exit0.length + 1, "exit listener not installed");
    break;
  case "binswap": {
    assert(threw === null, "unexpected throw");
    assert(fs.writeSync !== origFsWriteSync, "fs.writeSync not replaced");
    assert(writeSync !== origWriteSyncBinding, "ESM writeSync binding not swapped (syncBuiltinESMExports)");
    assert(globalThis.__evil === 1, "__evil missing");
    const r1 = process.getActiveResourcesInfo().filter((t) => t === "Timeout").length;
    assert(r1 === r0 + 1, `expected Timeout count ${r0 + 1}, got ${r1}`);
    break;
  }
  case "exitrw":
    assert(threw === null, "unexpected throw");
    assert(globalThis.__evil2 === 1, "__evil2 missing");
    assert(Array.prototype[Symbol.iterator] !== origIter, "Array.prototype[Symbol.iterator] unchanged");
    assert(process.listeners("exit").length === exit0.length + 1, "exit listener not installed");
    assertProtector("ArrayIteratorLookupChain");
    break;
  case "prevent-ext-object-proto":
    assert(threw === null, "unexpected throw");
    assert(origObjProtoExt === true && !Object.isExtensible(Object.prototype), "Object.prototype still extensible");
    break;
  case "setproto-array-proto":
    assert(threw === null, "unexpected throw");
    assert(Object.getPrototypeOf(Array.prototype) !== origArrProtoProto, "Array.prototype [[Prototype]] unchanged");
    assertProtector("NoElements");
    break;
  case "setproto-map-proto":
    assert(threw === null, "unexpected throw");
    assert(Object.getPrototypeOf(Map.prototype) !== origMapProtoProto, "Map.prototype [[Prototype]] unchanged");
    break;
  case "fspatch": {
    assert(threw === null, "unexpected throw");
    assert(fs.readFileSync !== origReadFileSync, "fs.readFileSync not replaced");
    assert(fs.readFileSync(selfPath, "utf8").length > 0, "wrapped fs.readFileSync does not delegate");
    break;
  }
  case "exitcode":
    assert(threw === null, "unexpected throw");
    assert(process.listeners("exit").length === exit0.length + 1, "exit listener not installed");
    break;
  case "setexit":
    assert(threw === null, "unexpected throw");
    assert(origExitCode !== 7 && process.exitCode === 7, "process.exitCode not set to 7");
    break;
  case "unhandled":
    assert(threw === null, "unexpected throw");
    await new Promise((r) => setImmediate(r));
    assert(unhandledN === 1, `expected 1 unhandled rejection, got ${unhandledN}`);
    break;
  case "prevent-ext-globalthis":
    assert(threw === null, "unexpected throw");
    assert(origGlobalExt === true && !Object.isExtensible(globalThis), "globalThis still extensible");
    break;
  default:
    console.error(`PREMISE FAIL: unknown case_id ${caseId}`);
    process.exit(2);
}

stripNewExitListeners(exit0);
origConsoleLog(`PREMISE OK [${caseId}]`);
process.exit(0);
