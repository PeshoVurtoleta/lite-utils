# ic-diff real-trace fixtures (node v26.8.2)

S-9 captures: real V8 `--log-ic --log-source-code` logs of two small drivers, replayed by `test/ic-diff-fixtures.test.mjs` through the
BUILT root `ic-diff.sh` with `--node test/fixtures/ic-diff/replay-node.sh` (a fake node: no real node spawn in the
test). Every `.log` here is an EXCERPT of a real capture: every line is kept, and two kinds of row have fields emptied
(rule below).

- Node: v26.8.2 (`node --version`), V8 14.6.202.34-node.28, `/opt/homebrew/bin/node` (Homebrew)
- Host: Darwin arm64, platform-arch `darwin-arm64`
- Date: 2026-12-24 (exact time and load in `PROVENANCE.txt`)
- Capture dir: a private `mktemp -d` named `/private/tmp/ic-diff-fx-node-26.8.2.<X>/` (characters `[A-Za-z0-9/._-]`
  only, so no home path enters a log). The drivers ran there as `mono/driver.js` and `poly/driver.js`.
- Drivers: `mono.driver.js` (the LoadIC site of `get` sees one receiver map) and `poly.driver.js` (three maps).
- Logs: `mono.run1.log` .. `mono.run3.log` (the BEFORE side) and `poly.run1.log` .. `poly.run3.log` (the AFTER side)
  of one `--runs 3` run of the real tool.

## Capture command (cwd = the capture dir)

    env -u NODE -u NODE_OPTIONS -u NODE_COMPILE_CACHE -u NODE_REDIRECT_WARNINGS -u GIT_EDITOR \
      -u GIT_SEQUENCE_EDITOR -u EDITOR -u VISUAL -u NODE_V8_COVERAGE TMPDIR=<capture dir> \
      /bin/bash <repo>/ic-diff.sh --node <capture dir>/rec-node --runs 3 --out <capture dir>/O \
      --fn get ./mono/driver.js ./poly/driver.js

`rec-node` is a bash wrapper that records the cwd and argv of each spawn and runs `/opt/homebrew/bin/node` with the
same argv. So each trace run was the tool's own argv, cwd = the driver's directory:

    /opt/homebrew/bin/node --log-ic --log-source-code --no-concurrent-recompilation --no-node-snapshot \
      --logfile=<capture dir>/O/raw/<side>/run.log ./driver.js

That run printed `VERDICT DIFF` (exit 1); the logs are its `O/raw/<side>/run.<k>.log` files.

## Excerpt rule

Each full log was 1838543 .. 1841165 bytes, mostly `script-source` text (node's own bootstrap sources). Each committed
file is the full log with every line kept, in log order, and two edits:

- `script-source,<id>,<url>,<source>`: field 4 (the source text) is emptied.
- `code-source-info,<start>,<id>,<from>,<to>,<positions>,<inlined>,<fns>`: fields 6 to 8 are emptied.

    LC_ALL=C awk 'BEGIN { FS = OFS = "," } $1 == "script-source" { $4 = "" }
      $1 == "code-source-info" { $6 = ""; $7 = ""; $8 = "" } { print }' <full log>

The tool reads none of the emptied fields. A committed file is 5559 .. 5563 lines, 399631 .. 402336 bytes. Replayed
through the built root, the full logs and the excerpts give byte-equal output (SAME, DIFF, NO-VERDICT and null-control
cases; evidence: `.handoff/w1224/icsd-names/evidence/fx-ic-diff/`, where the full logs are kept gzipped).

## What the logs hold (the test's JS oracle re-derives it)

| driver | IC sites of `get` | final state |
|---|---|---|
| mono | 1 (LoadIC, key `x`) | `1` (monomorphic), all 3 runs |
| poly | 1 (LoadIC, key `x`) | `P` (polymorphic), all 3 runs |

Per-file lines and sha256: `PROVENANCE.txt`.
