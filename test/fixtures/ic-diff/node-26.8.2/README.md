# ic-diff real-trace fixtures (node v26.8.2)

S-9 captures: real V8 `--log-ic` logs of two small drivers, replayed by `test/ic-diff-fixtures.test.mjs` through the
BUILT root `ic-diff.sh` with `--node test/fixtures/ic-diff/replay-node.sh` (a fake node: no real node spawn in the
test). Every `.log` here is an EXCERPT of a real capture (rule below); nothing in a kept line was edited.

- Node: v26.8.2 (`node --version`), V8 14.6.202.34-node.28, `/opt/homebrew/bin/node` (Homebrew)
- Host: Darwin arm64, platform-arch `darwin-arm64`
- Date: 2026-12-09 (exact time and load in `PROVENANCE.txt`)
- Capture dir: a private `mktemp -d` named `/private/tmp/icd-fx-node-26.8.2.<X>/` (characters `[A-Za-z0-9/._-]`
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

    /opt/homebrew/bin/node --log-ic --no-concurrent-recompilation --no-node-snapshot \
      --logfile=<capture dir>/O/raw/<side>/run.log ./driver.js

That run printed `VERDICT DIFF` (exit 1); the logs are its `O/raw/<side>/run.<k>.log` files.

## Excerpt rule

Each full log was 1838164 .. 1841240 bytes, mostly `script-source` text (node's own bootstrap sources). Each
committed file is the full log minus its `script-source` and `code-source-info` lines
(`LC_ALL=C grep -a -v -E '^(script-source|code-source-info),'`): 4932 .. 4934 lines, 369915 .. 372749 bytes. The
tool's record awk only checks that those two events are known; every code-creation, IC and v8-version line is
kept, in log order. Replayed through the built root, the full logs and the excerpts give the same output (evidence:
`.handoff/neon-1209/U3a/evidence/`, where the full logs are kept gzipped).

## What the logs hold (the test's JS oracle re-derives it)

| driver | IC sites of `get` | final state |
|---|---|---|
| mono | 1 (LoadIC, key `x`) | `1` (monomorphic), all 3 runs |
| poly | 1 (LoadIC, key `x`) | `P` (polymorphic), all 3 runs |

Per-file lines and sha256: `PROVENANCE.txt`.
