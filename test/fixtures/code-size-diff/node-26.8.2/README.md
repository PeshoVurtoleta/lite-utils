# code-size-diff real-trace fixtures (node v26.8.2)

S-9 captures: real V8 `--log-code` traces of the six S-8 live drivers, replayed by the node:test file through
the BUILT root (a replay node stands in for `node`). Every `.log` here is an EXCERPT of a real capture: four kinds
of row are kept, and in two of them fields the tool does not read are emptied (rule below).

- Node: v26.8.2 (`node --version`), V8 14.6.202.34-node.28, `/opt/homebrew/bin/node` (Homebrew)
- Host: Darwin arm64 (`uname -sm`), platform-arch `darwin-arm64`
- Date: 2026-12-24 (recorded again: the tool now also reads the rows that name each script)
- Capture dir (a private `mktemp -d`, characters `[A-Za-z0-9/._-]` only, so no home path enters a trace):
  `/private/tmp/csd-fx-node-26.8.2.ZoJmhZ9u/` for all 18 logs; `PROVENANCE.txt` names it on every file line. Each
  driver was staged ALONE as `./drv.mjs`, the name the tool runs, so every target record reads
  `natFn file:///<capture dir>/drv.mjs:L:C` (or `medFn ...`). A replay rewrites that capture dir to the side dir it
  runs in.
- Drivers: `../live/<drv>.mjs` (see `../live/README.md`), for drv = tf-ctrl, tf-diff, mg-ctrl, mg-diff, sp-ctrl,
  sp-diff; 3 runs each, files `<drv>.run1.log` .. `<drv>.run3.log` (18 logs).

## Capture command (cwd = the capture dir)

    env -u NODE -u NODE_OPTIONS -u NODE_COMPILE_CACHE -u NODE_REDIRECT_WARNINGS -u GIT_EDITOR \
      -u GIT_SEQUENCE_EDITOR -u EDITOR -u VISUAL -u NODE_V8_COVERAGE \
      /opt/homebrew/bin/node <lane flags> --log-code --log-source-code --no-concurrent-recompilation \
      --no-concurrent-sparkplug --no-node-snapshot --logfile=<capture dir>/run.log ./drv.mjs

Lane flags: tf-* and mg-* `--allow-natives-syntax`; sp-* `--allow-natives-syntax --no-baseline-batch-compilation`.
The argv order is the tool's (V8 extra flags, then the trace flags, then `--logfile`, then the driver). Every
run exited 0, printed `done` as its last stdout line, printed 0 `PREMISE:` lines, and wrote exactly one
`isolate-0x*-*-run.log`.

## Excerpt rule

Each full log was 2176555 .. 2182847 bytes, over the 512 KB limit for a verbatim log. Each committed file keeps these
rows of its full log, in log order, and no other row:

| row | kept |
|---|---|
| `v8-version` | every byte |
| `code-creation` | every byte |
| `script-source` | field 4, the source text of the script, is emptied |
| `code-source-info` | fields 6 to 8, the position tables, are emptied |

The emptied fields hold mostly node's own source and are most of the size. The tool counts the fields of these rows but
does not read the emptied ones. Result: 3805 .. 3845 lines, 274985 .. 279001 bytes per file.

Checked at recording time: ten runs (tf, mg and sp: A/A, ctrl against diff, and `--report`; tf also diff against diff)
through `code-size-diff.sh` gave the same exit code and byte-equal output from the excerpts and from the full logs (the
staging dir masked).

## Target records (identical in all 3 runs of each driver)

| drv | target | records (name:$9:$6) |
|---|---|---|
| tf-ctrl | natFn | `natFn:~:12 natFn:*':220` |
| tf-diff | natFn | `natFn:~:63 natFn:*':244` |
| mg-ctrl | natFn | `natFn:~:12 natFn:+':392` |
| mg-diff | natFn | `natFn:~:63 natFn:+':456` |
| sp-ctrl | medFn | `medFn:~:69 medFn:^:576 medFn:+':900 medFn:*':720` |
| sp-diff | medFn | `medFn:~:88 medFn:^:664 medFn:+':976 medFn:*':476` |

Per-file lines and sha256: `PROVENANCE.txt`.
