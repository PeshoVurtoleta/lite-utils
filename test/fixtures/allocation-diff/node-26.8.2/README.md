# allocation-diff real-run fixtures (node v26.8.2)

S-9 captures: the real output of node v26.8.2 `--trace-gc` driver runs, replayed by
`test/allocation-diff-fixtures.test.mjs` through the BUILT root `allocation-diff.sh` with
`--node test/fixtures/allocation-diff/replay-node.sh` (a fake node: no real node spawn in the test). Every file here
is whole and unedited.

- Node: v26.8.2 (`node --version`), V8 14.6.202.34-node.28, `/opt/homebrew/bin/node` (Homebrew)
- Host: Darwin arm64, platform-arch `darwin-arm64`
- Date: 2026-12-09 (exact time and load in `PROVENANCE.txt`)
- Capture dir: a private `mktemp -d` named `/private/tmp/adf-fx-node-26.8.2.<X>/`. The drivers ran there as
  `zero/driver.js` and `alloc/driver.js`.
- Drivers: `zero.driver.js` (integer arithmetic only in the marked window) and `alloc.driver.js` (200000 small
  objects in the window, kept reachable so escape analysis cannot remove them).
- Files, per driver and run k = 1..3: `<drv>.run<k>.out` (the run's stdout: markers and `--trace-gc` lines),
  `<drv>.run<k>.fd3` (what the tool's guard preload wrote to fd 3: its GC count) and `<drv>.run<k>.rc` (the exit
  code). Every run's stderr was empty, so there is no `.err` file.

## Capture command (cwd = the capture dir)

    env -u NODE -u NODE_OPTIONS -u NODE_COMPILE_CACHE -u NODE_REDIRECT_WARNINGS -u GIT_EDITOR \
      -u GIT_SEQUENCE_EDITOR -u EDITOR -u VISUAL -u NODE_V8_COVERAGE TMPDIR=<capture dir> \
      /bin/bash <repo>/allocation-diff.sh --node <capture dir>/rec-node --runs 3 --out <capture dir>/O \
      ./zero/driver.js ./alloc/driver.js

`rec-node` is a bash wrapper that records the cwd and argv of each spawn, runs `/opt/homebrew/bin/node` with the
same argv (stdout, stderr and fd 3 to files), then plays the three files back to the tool. So each driver run was
the tool's own argv, cwd = the driver's directory:

    /opt/homebrew/bin/node --trace-gc --min-semi-space-size=1 --max-semi-space-size=1 \
      --no-concurrent-recompilation --no-allocation-site-pretenuring \
      --require <capture dir>/allocation-diff.<X>/gcn.cjs ./driver.js 3><count file>

That run printed `VERDICT DIFF` (exit 1). The replay node never computes a trace line or a count: it plays these
files back.

## What the files hold (the test's JS oracle re-derives it)

| driver | young GC lines in the window | GC lines before the guard fence | fd 3 count | exit |
|---|---|---|---|---|
| zero | 0, all 3 runs | 7 | 7 | 0 |
| alloc | 8 (all Scavenge), all 3 runs | 15 | 15 | 0 |

Per-file lines and sha256: `PROVENANCE.txt`.
