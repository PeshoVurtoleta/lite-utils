// R4 wrapper: runs r4-det.mjs with 200000 warm-up iterations (Maglev/TurboFan tier-up)
process.argv[2] = "200000";
await import("./r4-det.mjs");
