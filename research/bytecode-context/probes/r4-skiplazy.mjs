// R4 wrapper: runs r4-det.mjs with skip-lazy so maybeLazy is never compiled
process.argv[2] = "5";
process.argv[3] = "skip-lazy";
await import("./r4-det.mjs");
