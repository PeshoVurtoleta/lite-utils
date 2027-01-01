#!/usr/bin/env bash
# allocation-diff.sh -- young-generation GC EVENT COUNTS inside a marked window of a driver, DRIVER_BEFORE vs
# DRIVER_AFTER (diff mode), one DRIVER against none (--zero), or one DRIVER without and with one V8 flag (--ablate), on
# one node binary, or (diff mode and --zero) on one pointer-compressed d8 (--d8). Counts, never bytes. A part marked
# "node mode" below does not hold with --d8; the --d8 entry says what holds instead.
#
#   allocation-diff.sh [opts] DRIVER_BEFORE DRIVER_AFTER     diff mode: SAME / DIFF
#   allocation-diff.sh [opts] --zero DRIVER                  gate mode: ZERO / NONZERO
#   allocation-diff.sh [opts] --d8 PATH [--zero] DRIVER ..   diff or gate mode on one d8, not on node
#   allocation-diff.sh [opts] --ablate FLAG DRIVER           ablate mode: SAME / DIFF
#   allocation-diff.sh --self-test                           canned checks, a fake node and a fake d8 (no real one)
#   allocation-diff.sh -h | --help                           this text
#
# Options
#   --zero             gate mode: exactly one DRIVER. No young GC in the window in any run -> ZERO, exit 0; a young
#                      GC in the window in every run -> NONZERO, exit 1 (the counts may differ from run to run); in
#                      some runs only -> NO-VERDICT (null control), exit 2. Takes no value. ZERO means less than one
#                      semi-space (1 MB) of young allocation in the window, not zero bytes.
#   --ablate FLAG      ablate mode: exactly one DRIVER, run as two legs: `base` (the script's own flags and --v8-flags)
#                      and `ablated` (the same, then FLAG as the last V8 flag). FLAG is one V8 flag that changes this
#                      node's default: `--no-<bool>` for a bool flag that is on by default, or `--<integer flag>=N`
#                      with N a canonical decimal (a minus sign is allowed) in the range of the flag's type (uint64 and
#                      size_t: 0 to 2^63 - 1, the most V8 accepts) and not the default. Each leg is judged as --zero
#                      judges its driver: no young GC in the window in any run -> class ZERO, a young GC in every run
#                      -> class NONZERO, in some runs only -> NO-VERDICT. Then only the two classes are compared: equal
#                      -> SAME, different -> DIFF; the counts are REPORTED. SAME means FLAG changed nothing this tool
#                      measures in this window on this node. It is not proof the optimization is unused: the window may
#                      run a tier the flag does not govern (e.g. Maglev code under --no-turbo-escape). An ablation can
#                      move the result either way (switching inlining off can remove allocation). Refused before any
#                      spawn: --ablate with --zero; no DRIVER or more than one; a FLAG that is not one token (`--`, a
#                      letter, no blank); a FLAG on the list that --v8-flags refuses before any spawn (below:
#                      *trace-gc* to --print*, the same texts); and a FLAG whose name --v8-flags already sets (`_` read
#                      as `-`, a leading no- and =value dropped). Refused after the --version and --v8-options spawns:
#                      a FLAG outside the --v8-flags allowlist below; a flag this node lists with no default; a no-op
#                      (FLAG states the node's default); and any other form (a bool that is off by default switched on,
#                      a float or maybe_bool flag, a non-canonical N or one outside the range of the flag's type).
#                      Refused last: a FLAG this node takes but does not apply (it can do so in silence). The node is
#                      asked: one more --v8-options read with --v8-flags and then FLAG and, when --v8-flags is given,
#                      one with --v8-flags alone. The first must list the value FLAG asks for, the second another one,
#                      else exit 2 before any measured run: "--ablate FLAG has no effect on this node: --v8-options
#                      shows <value> with it" (or "with and without it": e.g. --v8-flags holds an alias of FLAG, as
#                      --no-opt is of --no-turbofan). A FLAG that another flag makes void without changing its listed
#                      value (e.g. --no-turbofan under --v8-flags --jitless) is not seen, and can read SAME.
#                      Node mode only: with --d8 it is refused before any spawn.
#   --runs N           node runs per side, 2..20 (default 5). Run 1 vs runs 2..N is the null control (with --zero /
#                      --ablate: young 0 vs young >= 1 per run).
#   --node BIN         node binary (default: $NODE, else node). Resolved ONCE, from the caller's directory, to an
#                      absolute path: a bare name through PATH (`command -v`; a function, alias or builtin is
#                      refused); a name with a slash is a path, never looked up on PATH. It must be an executable
#                      file, else exit 2 before any spawn ("node binary not found", "node binary is not a file on
#                      PATH (...)", "node binary is not an executable file", "node binary: cannot resolve the
#                      directory of ...", "node binary: a newline is not allowed in the resolved path", "node
#                      binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand,
#                      not as the program): PATH"). The --version probe and every run (each in its driver's
#                      directory) run that one file, and the head names it. Node mode only: refused with --d8.
#   --d8 PATH          d8 mode: diff mode or --zero on one pointer-compressed d8 shell instead of node. No node is
#                      resolved or run, and $NODE is ignored; --runs counts d8 runs. PATH takes no newline or CR. It is
#                      resolved, refused and named in the head as --node's BIN is (the six refusal texts quoted there,
#                      with `d8` for `node`); it has no default.
#                      Refused before any spawn: --node ("--node and --d8 are exclusive (--d8 runs no node)"); --ablate
#                      ("--ablate and --d8 are exclusive (--ablate is node-only)"); each flag that --v8-flags refuses
#                      before any spawn (below, the same texts), any *minor-ms* flag ("--v8-flags must not set <flag>
#                      with --d8: the guard's counter (ScavengeMain) counts scavenges only") and any *dump-counters*
#                      flag ("--v8-flags must not set <flag> with --d8: the script sets --dump-counters itself"). So is
#                      a d8 without a good v8_build_config.json in the directory of the resolved path (a symlinked d8
#                      is not followed to its own directory): none there, or one that is not a readable regular file or
#                      is a symlink ("d8 binary: no readable v8_build_config.json beside it (a regular, non-symlink
#                      file proves pointer compression): <file>"), one with a NUL byte ("d8 binary: <file> holds a NUL
#                      byte (the token check reads plain text)"), one that does not hold the text
#                      `"pointer_compression": true` exactly once ("d8 binary: <file> holds <n> "pointer_compression":
#                      true token(s) (want exactly 1)").
#                      Then two d8 spawns that can still refuse, before anything is written. The identity check, `d8
#                      --allow-natives-syntax -e <source>`, must end with rc 0 ("cannot run the d8 identity check:
#                      <d8>"), and its whole stdout must be the one line `PCID <version> 1 0 1 0 0 CTL 0 1` ("d8 binary
#                      failed the pointer-compression identity check (want <version> 1 0 1 0 0 CTL 0 1): <d8>"): %IsSmi
#                      of 2^30 - 1, 2^30, -2^30, -2^30 - 1 and 2^31 - 1 (31-bit Smis; without pointer compression all
#                      five are 1), then of the controls 0.5 and 1. `d8 --help` must end with rc 0 ("cannot run <d8>
#                      --help") and print the line `Options:` once ("<d8> --help prints 'Options:' <n> times (want
#                      1)"). The V8 flags it lists after that line ("<d8> --help lists no V8 flag after Options:" if
#                      there is none) are the --v8-flags allowlist, in the forms and without the flag families named
#                      there; any other flag: "--v8-flags must not set <flag>: only V8 tuning flags of this d8 binary
#                      are accepted (d8's shell options, and V8 flags that log, trace, print, profile, dump or take a
#                      file or path, are refused)".
#                      Each run is `d8 [v8 flags] <the script's five flags, see DRIVER> --dump-counters ./<driver file
#                      name> <tmp>/fence.js` with fd 3 closed; cwd, stripped variables, stdin, stdout and stderr are as
#                      in node mode. fence.js is the exit fence: it allocates past two semi-spaces (>= 1 young GC after
#                      your `end`), then prints `@@LITE-MARK gcn`. Spawns, all of d8: 2 + 2 x runs (2 + runs with
#                      --zero): runs 5 -> 12 (7).
#                      Driver: a classic script or an .mjs module that writes each marker with print('@@LITE-MARK
#                      start') (and end); d8 has no require and no fs. Never call quit() (the fence does not run:
#                      NO-VERDICT) and never print `@@LITE-MARK gcn` yourself: a driver that does both can pass
#                      uncaught.
#                      Guard: no preload and no window match. Record C, the guard count, is the value of V8's own
#                      counter c:V8.GCScavenger.ScavengeMain in the table that --dump-counters prints at exit; record W
#                      is the number of young GC lines of the whole run, before and after gcn. In a count reason
#                      (NO-VERDICT reasons, below) "guard count" is C and "trace" is W, not the GC lines before the
#                      fence that the counts line shows. Only C = W passes; no difference is accepted. C counts the
#                      main isolate, W every isolate. More X lines: "a @@LITE-MARK start or end line after @@LITE-MARK
#                      gcn", "c:V8.GCScavenger.ScavengeMain given twice after @@LITE-MARK gcn" (two lines after gcn
#                      hold the counter's name); a run without a readable W is refused as "unparseable --trace-gc
#                      output in run <k>: no W record".
#                      Report: the head line starts "allocation-diff  d8 <d8> (pointer-compressed, V8 <version>)", the
#                      mode line ends " --dump-counters", the ZERO and the SAME line end " on a pointer-compressed V8
#                      <version>"; the other lines are as in node mode.
#                      Limits of --d8:
#                      - d8 is not a browser: a verdict is about this V8 build, not about Chrome.
#                      - It counts young GCs, never bytes; less than one semi-space (1 MB) of young allocation in the
#                        window can read ZERO.
#                      - Only young GCs are cross-checked (V8's ScavengeMain counter): a lost line of an old GC is not
#                        noticed.
#                      - V8 prints no counter when it is 0, so an absent counter reads NO-VERDICT, never 0.
#                      - --minor-ms is refused: ScavengeMain does not count a Minor Mark-Sweep.
#                      - A classic (non-module) d8 driver must write its end marker synchronously: with end in a timer
#                        callback, or in a promise callback that waits for one, the fence runs first -> NO-VERDICT
#                        "unparseable --trace-gc output in run <k>: @@LITE-MARK gcn before @@LITE-MARK end". A driver
#                        with an async window must be a module that awaits it (top-level await). A second window that
#                        starts after the fence is refused too.
#                      - Not tested: a Worker in a d8 driver.
#                      - A d8 whose version is not only digits and dots is refused.
#   --v8-flags STR     extra V8 flags for every run, split on spaces (flags only, each `--` and a letter). Refused,
#                      with `_` read as `-`: any *trace-gc*, *semi-space* or *concurrent-recompilation* flag (the
#                      script sets the trace and a fixed 1 MB semi-space), any *predictable-gc-schedule* flag (it
#                      forces both semi-spaces to 4 MB), any *stress-concurrent-inlining* flag (every spelling:
#                      --stress-concurrent-inlining implies --concurrent-recompilation in V8, which overrides the
#                      script's --no-concurrent-recompilation), any *allocation-site-pretenuring* flag (every
#                      spelling: the script pins --no-allocation-site-pretenuring), every --require* / --import* /
#                      --loader* / --experimental-loader* flag, a prefix match (a module of yours, preload or loader,
#                      is part of the measured process, and a --require one runs ahead of the guard's own; -r is
#                      refused as a non-flag), every --env-file* / --experimental-config-file* /
#                      --experimental-default-config-file* flag, a prefix match (it loads environment variables or
#                      node options from a file into the measured process), and every --eval* / --print* flag, a
#                      prefix match (node runs that code in the measured process instead of the driver, which
#                      becomes argv; V8's --print-* flags, e.g. --print-bytecode, go with it; -e / -p are refused as
#                      non-flags). Accepted: V8 flags this node lists in --v8-options -- bool as --flag or --no-flag
#                      (never --noflag), numeric as --flag=N -- except log / trace / print / prof / perf / dump /
#                      snapshot / file flags. Refused, exit 2 at the latest after one --v8-options read and before any
#                      measured run: every node option (--run, --test, --watch, --check, --inspect, --cpu-prof,
#                      --snapshot-blob, ...), every string-valued V8 flag, and the tool's own flags above.
#                      On node 22 a run with --minor-ms is always NO-VERDICT: its GC profiler does not name a Minor
#                      Mark-Sweep, so the guard cannot count it.
#                      Node mode: the --v8-options allowlist and the node 22 sentence (with --d8: `d8 --help`, and no
#                      *minor-ms* flag at all). The refusals from *trace-gc* to --print* hold in both.
#   --out DIR          keep DIR/report.txt, DIR/raw/<side>/run.<k>.txt (the raw stdout of run k) and
#                      DIR/raw/<side>/run.<k>.err (its stderr); <side> = before / after, driver with
#                      --zero, base / ablated with --ablate.
#                      DIR/raw must be absent, or an empty, readable (and searchable) directory that is not a symlink;
#                      DIR/report.txt must not be a DRIVER, a symlink or a file with another hard link, and must be
#                      writable. With or without
#                      --out, the guard preload and its counts (with --d8 fence.js instead), each run's stdout
#                      (run.out, removed right after it is read) and, without --out, each run's stderr live in a private
#                      temp dir under $TMPDIR (else /tmp), removed by the EXIT trap (also
#                      on a refusal, an error, SIGINT, SIGTERM or SIGHUP); SIGKILL, or a signal inside $(mktemp -d)
#                      before the script has the dir's name, can leave one allocation-diff.XXXXXX behind; without
#                      --out nothing else is written.
#                      SIGINT / SIGTERM / SIGHUP during a driver run SIGKILLs that run at once (its output is never
#                      read), then "allocation-diff: interrupted (SIG<NAME>)" + VERDICT NO-VERDICT on stderr (and as
#                      the last two lines of DIR/report.txt once it has its head), exit 2; a signal after FINAL is
#                      set (the step right after the verdict line) changes nothing; one that lands while the verdict
#                      line is still being written ends exit 2 with a second VERDICT NO-VERDICT line. A signal during
#                      the --version / --v8-options probes (with --d8: the identity check and --help) takes effect
#                      when that step ends. A driver run reads the caller's stdin.
#   --self-test        canned checks (--trace-gc text through the record awk, the sha256 of the guard preload, of
#                      fence.js and of the identity source, then this script end to end on a fake node and a fake
#                      d8, spawns and mktemp calls counted): one "ok <label>" or "FAIL <label>: <got>" line per check,
#                      then "self-test: <C> check(s) ok" (exit 0) or "self-test: <n> check(s) FAILED" (exit 1)
#   -h, --help         this text (exit 2)
#   Each value option is given at most once and never empty; --v8-flags / --node take no newline, --out and DRIVER
#   paths no newline or CR. --self-test takes no other argument. --zero / --self-test / --help take no =value. An
#   unknown option exits 2 with a did-you-mean hint.
#   --runs / --v8-flags / --node / --ablate and an option name take no newline or CR either.
#
# DRIVER: an existing readable file (two in diff mode, one with --zero or --ablate), each run (node mode) as
#   `node [v8 flags] --trace-gc --min-semi-space-size=1 --max-semi-space-size=1 --no-concurrent-recompilation
#   --no-allocation-site-pretenuring [FLAG] --require <tmp>/gcn.cjs ./<driver file name> 3><tmp>/gcn.<side>.<k>`
#   ([FLAG]: the ablated leg of --ablate only) with cwd = its directory (`./` keeps a file name starting with `-` a
#   path), NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped (unset at start, for
#   every spawn), stderr to its own file (never merged into stdout), stdout to a regular file in the temp dir (never a
#   pipe), read after the run through tee (to the --out raw file, else /dev/null), tr (every NUL byte becomes `?`; the
#   raw file keeps the NUL) and the record awk, then 64 KiB is appended to it (a TMPDIR still full when the run ends
#   fails that append) and it is removed. Only records are held in memory, never trace text. Runs alternate before /
#   after (base / ablated with --ablate), k = 1..N.
# Driver contract: node mode, up to the fd 3 sentence (a d8 driver: see --d8). Write each marker with
#   fs.writeSync(1, '@@LITE-MARK start\n') (and end); never use console.log or process.stdout in the driver, and never
#   make stdout non-blocking. A pipe-era measurement (when stdout was still a pipe; not re-measured on the regular file,
#   where that pipe-only drop does not apply): on node v26.8.2 (p4-probe, 5 of 5 runs) a console.log driver (pipe
#   stdout touched) with a slow reader lost 268 of 666 in-window trace lines, and no glued or partial line marked the
#   loss. Write `end` before exit, never in an
#   'exit' listener (-> NO-VERDICT). fd 3 is the guard's; writing to it or closing it reads no guard count.
#   An allocation TurboFan scalar-replaces is not an allocation: a loop that builds `{a: i, b: i + 1}` in the window
#   and reads one field can read young 0, ZERO, once it is optimized (escape analysis removed the object). ZERO is the
#   correct measurement there: the optimized code does not allocate. To measure the allocation, fix the driver and keep
#   the objects reachable: `keep[i & 1023] = hot(i)`.
# Guard: gcn.cjs (node mode; the tool's own preload, an absolute path) counts the run's GCs with v8.GCProfiler, on
#   the main thread only (in a Worker it returns at once: no profiler, no listener, no fence). Its 'exit' listener,
#   registered before any driver listener, allocates past two semi-spaces (>= 1 young GC after your `end`: the
#   exit fence), writes `@@LITE-MARK gcn` to fd 1, then one line `<count> <delta>` to fd 3. delta is the window
#   match: a 3rd profiler R starts right before the gcn write and stops after the guard's 2nd profiler Q; Q's last
#   records are matched against R's first by the key [gcType, used / total heap before / after] (DISTINCT: exactly
#   one overlap length k and no key of Q's last k repeated earlier in Q or later in R -> delta = the counted records
#   among those k; no overlap -> 0). A tie, a repeated key or a malformed record reads NV; process.exit() before
#   'beforeExit' (Q never started) reads 0. The count must equal g (below), or exceed it by d <= min(delta, a): a
#   GC the guard counted after the gcn write, whose line lands after gcn, is accepted and REPORTED (one line per
#   run, Report below). Else the side reads NO-VERDICT: it catches a GC line lost from the trace (or glued after
#   other text outside the window). GCs in your own 'exit' listeners land after gcn and are not counted (a line
#   of theirs can raise a); an allocating one can read "the guard did not count". The guard is proven for
#   drivers that write markers with fs.writeSync(1); a console.log driver's counts may shift under the preload.
#   Its preload is part of the measured process: a GC at either edge of the window (`start` or `end`) can land
#   before or after that marker from run to run. A flip within one side reads NO-VERDICT; a flip in every run of
#   one side and in no run of the other reads DIFF by 1 on identical drivers. With --zero / --ablate only a flip
#   between young 0 and young >= 1 counts.
# Markers: whole lines on stdout, each exactly once, in this order: `@@LITE-MARK start`, `@@LITE-MARK end`, then
#   `@@LITE-MARK gcn` (reserved: the guard's exit fence). Any other `@@LITE-MARK` line (e.g. `@@LITE-MARK op 7`) is
#   ignored. The output after gcn is read to EOF: a line that matches the GC line grammar is counted (a, below), a
#   second gcn line is X, any other line is ignored (no X). With --d8 two more kinds of line are read there (see --d8).
# GC line: a line starting `[<digits>:0x` must match the whole --trace-gc line grammar (tail-anchored). Its kind =
#   the text between ` ms: ` and the first numeric token, at most ONE suffix dropped: one trailing ` (during sweeping)`
#   (V8 14.6 / 15.6), else one trailing ` (interleaved)` only when the rest is exactly Scavenge or Minor Mark-Sweep
#   (V8 12.4 / 13.6 src/heap/gc-tracer.cc Print: a young GC that ran while a full GC cycle was running; node 22 / 24).
#   A kind with both suffixes, and Mark-Compact (interleaved) / Incremental Mark-Compact (interleaved), stay unknown
#   kinds. Young = exactly Scavenge, Minor Mark-Sweep, whose lines end `; ` (no collector text); old = exactly
#   Mark-Compact, Incremental Mark-Compact, whose lines end `; GC in old space requested`. These kind and collector
#   texts are the ones recorded on node v26.8.2 and v22.23.5 (`Minor Mark-Sweep (interleaved)`: from the V8 12.4 /
#   13.6 gc-tracer.cc source alone), not every text node can print: a GC line with any other reads X (NO-VERDICT), as
#   does a line of one class with the other class's text. Any other kind inside the window reads X; outside it, it is
#   only counted. Known-refused (printable per the gc-tracer.cc source, shown by no node log): the kind
#   `Incremental Minor Mark-Sweep` (V8 14.x+) and the ` (reduce)` suffix (every V8) read X.
# Records (pid, address, ms, MB, pause and reason never reach a record):
#   Y <kind> / O <kind>   one per young / old GC line strictly inside the window (between start and end)
#   X <why>               the output cannot be read: a GC line that fails the grammar or the kind / collector
#                         pairing (gc-tail-kind); an unknown kind in the window; `[<digits>:0x` after other text on
#                         a line in the window (a NUL byte counts as text); a marker missing, given twice or out of
#                         order; a line holding `@@LITE-MARK start`, `@@LITE-MARK end` or `@@LITE-MARK gcn` that is
#                         not exactly that line (a trailing CR included)
#   C <n> / W <n>         with --d8 only, before G: the guard count (no C: none was read) and the young GC lines of the
#                         whole run (see --d8)
#   G <g> <p> <a>         last: g = GC lines before gcn, p = those between end and gcn, a = the lines after gcn that
#                         match the GC line grammar (counted only, never a record); a G of 2 fields is no G record
# NO-VERDICT reasons (per side, first that applies; each checked over runs k = 1..N before the next):
#   cannot read driver output in run <k> (<tee|tr|awk|append> exited <rc>)   (in one run the first failure in the
#                                    order awk > tr > tee > append > driver exit is named)
#   driver exited <rc> in run <k>
#   unparseable --trace-gc output in run <k>: <why>          (<why> = the run's first X record, or "no G record")
#   no GC line between @@LITE-MARK end and the tool's exit fence in run <k>   (tracing not shown to be on)
#   no guard count in run <k>        (the fd-3 file is missing, empty or not one line `<count> <delta>` (count a
#                                    canonical decimal: no sign, no leading zero, <= 9 digits; delta the same or
#                                    NV), the old one-field `<count>` line included; never read as 0. With
#                                    --d8: no line after gcn holds the counter's name, or the one that does is not
#                                    that name, blanks and a canonical decimal of <= 9 digits)
#   trace lost <d> GC line(s) in run <k> (guard count <c>, trace <g>)               (g < count, delta 0)
#   trace lost <d> GC line(s) in run <k> (guard count <c>, trace <g>, window <delta>, after the fence <a>)
#                                    (g < count, delta >= 1, and d > delta or d > a: not accepted)
#   trace lost <d> GC line(s) in run <k> (guard count <c>, trace <g>, window match a tie)   (g < count, delta NV)
#   <d> GC line(s) in run <k> the guard did not count (guard count <c>, trace <g>)   (g > count)
#                                    (these four with --d8: <g> is W, delta is 0, so the two `window` forms never
#                                    occur)
#   old-generation GC in the window in run <k> (<kind>)     (a full GC empties the young generation)
#   null control: run <k> differs from run 1 (<n> kind(s) differ, first: run 1 x<a> | run <k> x<b>  <kind>)
#   null control: run <k> differs from run 1 (--zero: run 1 young <a> | run <k> young <b>)   (--zero and each
#                                    --ablate leg: the first run with young 0 where run 1 has young >= 1, or the
#                                    reverse; the line above is diff mode only)
# Report: a head (node or d8, drivers with sha256/8, mode, flags; with --ablate also "ablate  FLAG  (node
#   default: <default>)"), per side whose run 1 exited 0 its counts line
#   "  <side>: run 1 young <y> [<kind> x<n>, ..], old <o> in the window; <g> GC line(s) before the fence, <p> after
#   end; young per run <y1>,<y2>,.." (REPORTED), right after it one line per run of that side accepted with count
#   > g, "  <side>: run <k> guard count <c> = trace <g> + <d> GC line(s) after the exit fence (window <delta>)"
#   (REPORTED; such a line can stand above a NO-VERDICT that a later run or a later check gives), the verdict
#   line(s), a blank line and "VERDICT <v>". Diff mode:
#   "  SAME -- identical young-GC multiset in the window (before <y> | after <y>)" or "  DIFF -- ..." then per kind
#   whose count differs "    before=<n> after=<m>  <kind>"; --zero: "  ZERO -- ..." or "  NONZERO -- ..." ("  NONZERO
#   -- young GC(s) in the window in every run (young per run <y1>,<y2>,..)" when the runs' young multisets differ);
#   --ablate: "  SAME -- ablation did not change the zero / non-zero class (base <y> | ablated <y>, counts REPORTED)"
#   (run 1's counts) or "  DIFF -- ablation changed the window: base <class> -> ablated <class>", <class> = ZERO or
#   NONZERO;
#   "  NO-VERDICT -- <side>: <reason>". Exit 0 SAME / ZERO, 1 DIFF / NONZERO, 2 NO-VERDICT. Every refused argument
#   exits 2 before any node is spawned and before anything is written, except a --v8-flags flag outside the allowlist
#   or an --ablate FLAG refused against the listing (both after the --version and --v8-options spawns), or an --ablate
#   FLAG without effect (after 1 spawn more, 2 with --v8-flags). Spawns: one `node --version` (a failing one exits 2
#   before anything is written), one `node --v8-options` (also with no --v8-flags; a failing one exits 2 the same way),
#   with --ablate one more with FLAG (and one without it when --v8-flags is given; a failing one exits 2 the same way),
#   then 2 x runs driver runs, --ablate included (1 x runs with --zero): runs 5 -> 12 spawns (7 with --zero, 13 with
#   --ablate, 14 with --ablate and --v8-flags), runs 3 -> 8 (5, 9, 10). The spawns, and what is refused after one,
#   are node mode: for --d8 see there.
# Not detected: young allocation under one semi-space (1 MB) in the window; large-object and old-space allocation
#   (no young GC); a Worker that triggers no GC; markers written asynchronously (a marker that lands late moves
#   the window); a GC line moved across a marker; a lost line cancelled by an extra one (e.g. a worker isolate's);
#   GCs after the count read (your 'exit' listeners). A cold window over-reports (S-7): start the window after
#   warm-up, or tier-up and lazy compilation allocate in it. In node mode a Worker's GC lines are in the trace but
#   not in the guard count: NO-VERDICT "<d> GC line(s) in run <k> the guard did not count". And in node mode a
#   child_process.fork() child runs the guard preload on its own main thread and writes its own fence to the shared
#   stdout: NO-VERDICT "@@LITE-MARK gcn given twice". The script pins --no-allocation-site-pretenuring: a pretenured
#   literal site allocates straight into old space (no young GC), which would read a young-allocating window as ZERO.
#   The window match (node mode; count = g + d) has its own residuals: a GC between R's start and the gcn write
#   (its line before gcn) plus a lost line plus any line after gcn reads as an accepted window GC, and so does such a GC
#   plus one the guard counts twice (its 1st and 2nd profiler) plus any line after gcn (R1); an R-only record
#   whose key equals Q's last pre-window records exactly, those keys unique in both lists, reads as a window GC
#   (an accept also needs a count fault) (R2); a real window GC whose key differs between Q and R reads delta 0
#   and is refused (R3); a window GC whose fence printed no other GC line before gcn still reads the p = 0
#   NO-VERDICT (R4); a window GC whose key equals a fence GC's reads NV and is refused (R5); after process.exit()
#   before 'beforeExit' delta reads 0, so a window GC is refused as before the match (R6).
# Tier: the script logic is DETERMINISTIC (--self-test); a verdict on a user driver is STATISTICAL, and REPORTED
#   only (this repo has no statistical host).
# Any unexpected failure (a command that fails outside the checks above) exits 2 NO-VERDICT, never 1.

unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS   # Q-ENV: no node spawn sees one
unset CDPATH   # before the prologue: SELF, every cd and every "cd X && pwd" join resolve X itself, never a CDPATH entry
set -euo pipefail
shopt -u nocasematch   # an inherited BASHOPTS=nocasematch (bash >= 4.1) makes every [[ == ]] / case compare ignore letter case: ic-diff read a key that differs only in case as SAME (ic-fable-1); before any [[ == ]] or case
[[ ! -o posix ]] || set +o posix   # inherited posix mode (POSIXLY_CORRECT, SHELLOPTS=posix, sh): no <( ) on bash 3.2, other -e rules; drops the var for children; only when set: an unconditional call turns bash 3.2's expand_aliases off
# Fail closed: an exit without FINAL=1 (a planned verdict) becomes 2 NO-VERDICT, rc 0 included (a bash 3.2
# set -u abort exits 0); only an exit with DIED set (die, the -h exit) stays silent, any other prints its rc; set +e
# keeps 2 with stderr closed. Subshells do not inherit this trap (a die in $( ) sets DIED only there: the one such
# site, refuse_live in lib/common.sh, sets DIED in the main shell when its $( ) fails; no driver run is in a $( )).
# The INT / TERM / HUP trap is armed before REPORT, SELF and LC_ALL are set.
FINAL=""
DIED=""; SIG_PID=""
trap 'rc=$?; if [[ -z $FINAL ]]; then set +e; [[ -n $DIED ]] || printf "allocation-diff: unexpected error (exit %s)\nVERDICT NO-VERDICT\n" "$rc" >&2; exit 2; fi' EXIT
# _sig NAME: a trapped SIGINT / SIGTERM / SIGHUP. After FINAL=1 it does nothing (the planned exit stands). Else it
# ignores further signals and lists the recorded driver and every running job of this shell ($SIG_PID $(jobs -pr): a
# signal between the `&` and drv_wait's assignment leaves SIG_PID empty, jobs -pr still lists that run). It SIGKILLs
# each listed pid ONCE (a bounded exit; an interrupted run's output is never read; during drv_wait both name the same
# pid, and bash's SIGCHLD handler reaps a killed job at once, so a second kill would hit a freed pid) before it reaps
# any, then waits for each by pid. Residual: that handler may also reap a listed job between the listing and its kill.
# No operand-less wait: on bash >= 5 it also waits for a live `< <( )` writer, which is not a job (never killed) and
# which nobody drains inside the trap: a hang (lib-opus-c-1). Then it dies "interrupted (SIG<NAME>)" (stderr, and the
# report once it has its head). Before lib/common.sh is loaded there is no die: the same two lines go to stderr. bash
# runs the trap only between commands: a foreground command or a $( ) that is running when the signal lands (the
# --version / -p / --v8-options probes and other short steps; every driver run is a drv_wait job, never a $( )) ends
# first
_sig() {
  [[ -z $FINAL ]] || return 0
  trap '' INT TERM HUP
  local p k=" " l="$SIG_PID $(jobs -pr)"
  for p in $l; do [[ $k == *" $p "* ]] || { k="$k$p "; kill -KILL "$p" 2>/dev/null || true; }; done
  for p in $k; do wait "$p" 2>/dev/null || true; done
  if declare -F die >/dev/null; then die "interrupted (SIG$1)"; fi
  DIED=1; printf 'allocation-diff: interrupted (SIG%s)\nVERDICT NO-VERDICT\n' "$1" >&2; exit 2
}
sig_arm() { trap '_sig INT' INT; trap '_sig TERM' TERM; trap '_sig HUP' HUP; }
drv_wait() { SIG_PID=$!; DRV_RC=0; wait "$SIG_PID" || DRV_RC=$?; SIG_PID=""; }   # the job just started with &
DRV_RC=0
sig_arm
REPORT=""   # die reads it: an inherited $REPORT is never a report file
SELF="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
export LC_ALL=C   # byte-wise sort / awk: stable multisets, emoji stripped as bytes

# ---------------------------------------------------------------------------------------------
# awk programs (POSIX awk: mawk, gawk, BSD awk)
# ---------------------------------------------------------------------------------------------

# two `uniq -c` files -> lines whose counts differ: "before=N after=M  [unit] line"
# shellcheck disable=SC2016
MSDIFF_AWK='
function key(s) { sub(/^ *[0-9]+ /, "", s); return s }
function show(k,   u, l) { u = k; sub(/\t.*/, "", u); l = k; sub(/^[^\t]*\t/, "", l); return (u == "*") ? l : "[" u "] " l }
FILENAME == ARGV[1] { k = key($0); b[k] = $1 + 0; all[k] = 1; next }   # not FNR == NR: an empty first file breaks it
{ k = key($0); a[k] = $1 + 0; all[k] = 1 }
END { for (k in all) if (b[k] + 0 != a[k] + 0) printf "  before=%d after=%d  %s\n", b[k], a[k], show(k) }
'

# --trace-gc stdout (NUL already `?`) -> Y / O / X records, with -v d8=1 a C and a W record, then one G line. Records only: no
# trace text is printed.
# st: 0 before start, 1 in the window, 2 after end, 3 after gcn (read to EOF, never exit early: tee would take a
# SIGPIPE; after gcn only a second gcn line (X) and the lines that match the GC line grammar (a, PLAN-s1-delta D3)
# are read, any other line is ignored with no X). The GC line grammar is one whole-line tail-anchored ERE
# (PLAN-phase4-g1 A9 ERE', K expanded; the one copy, for every st); the kind lists below are the only place young /
# old are defined.
# Only with d8=1 (d8 mode, see fence_js): `W <n>` = the young GC lines of the whole run and of every isolate (C has the main isolate only), before and after gcn (after gcn a line
# whose collector text does not fit its kind is not in W, with no X); `C <n>` = the guard count, d8's own ScavengeMain counter
# from the table --dump-counters prints at exit: one line after gcn holds its name and ends in a canonical decimal of at most
# 9 digits. One line of another form -> no C; two or more (the driver printed one) -> X. Before gcn such a line is driver text.
# After gcn a line that holds a start or an end marker is an X too: a second window that ran after fence.js.
# shellcheck disable=SC2016
GC_AWK='
function x(why) { print "X " why }
BEGIN { st = 0; ss = 0; se = 0; g = 0; p = 0; a = 0 }
d8 && st == 3 && index($0, "c:V8.GCScavenger.ScavengeMain") > 0 { cn++; cv = ""; if ($0 ~ /^c:V8\.GCScavenger\.ScavengeMain +(0|[1-9][0-9]*)$/ && length($2) <= 9) cv = $2 }
d8 && st == 3 && (index($0, "@@LITE-MARK start") > 0 || index($0, "@@LITE-MARK end") > 0) { x("a @@LITE-MARK start or end line after @@LITE-MARK gcn") }
st == 3 && !/^\[[0-9]+:0x/ { if ($0 == "@@LITE-MARK gcn") x("@@LITE-MARK gcn given twice"); next }
$0 == "@@LITE-MARK gcn" { if (st != 2) x("@@LITE-MARK gcn before @@LITE-MARK end"); st = 3; next }
/^\[[0-9]+:0x/ {
  if ($0 !~ /^\[[0-9]+:0x[0-9a-f]+\] +[0-9]+ ms: [A-Z][A-Za-z() -]* [0-9.]+ \([0-9.]+\) -> [0-9.]+ \([0-9.]+\) MB, pooled: [0-9.]+ MB, [0-9.]+ \/ [0-9.]+ ms +(\(\+ [^()]*\) +)?\(average mu = [0-9.]+, current mu = [0-9.]+\) [A-Za-z][A-Za-z ]*; (GC in old space requested)?$/) {
    if (st != 3) x("GC line does not match the --trace-gc grammar"); next
  }
  if (st == 3 && d8) a++; else if (st == 3) { a++; next }   # a = grammar lines after gcn (D3): counted only, never a record, never in g or p
  k = $0; sub(/^\[[0-9]+:0x[0-9a-f]+\] +[0-9]+ ms: /, "", k); sub(/ [0-9].*$/, "", k); k0 = k; sub(/ \(during sweeping\)$/, "", k)
  if (k == k0) { kb = k; if (sub(/ \(interleaved\)$/, "", kb) && (kb == "Scavenge" || kb == "Minor Mark-Sweep")) k = kb }
  yg = (k == "Scavenge" || k == "Minor Mark-Sweep"); od = (k == "Mark-Compact" || k == "Incremental Mark-Compact")
  if ((yg && $0 !~ /; $/) || (od && $0 !~ /; GC in old space requested$/)) { if (st != 3) x("gc-tail-kind: a " k " line with a collector text that kind is not seen with"); next }
  w += yg; if (st == 3) next   # st 3 comes here with d8=1 only
  g++
  if (st == 2) p++
  if (st == 1) {
    if (yg) print "Y " k
    else if (od) print "O " k
    else x("unknown GC kind \047" k "\047 in the window")
  }
  next
}
st == 1 && /\[[0-9]+:0x/ { x("GC line text not at line start in the window"); next }
$0 == "@@LITE-MARK start" { if (st != 0) x("@@LITE-MARK start given twice or after @@LITE-MARK end"); else { st = 1; ss = 1 }; next }
$0 == "@@LITE-MARK end" { if (st == 0) x("@@LITE-MARK end before @@LITE-MARK start"); else if (st == 2) x("@@LITE-MARK end given twice"); else { st = 2; se = 1 }; next }
index($0, "@@LITE-MARK start") > 0 || index($0, "@@LITE-MARK end") > 0 || index($0, "@@LITE-MARK gcn") > 0 {
  x("a line holding @@LITE-MARK start, end or gcn that is not exactly that marker line"); next
}
END {
  if (st < 3) {
    if (!ss) x("no @@LITE-MARK start"); else if (!se) x("no @@LITE-MARK end")
    x("no @@LITE-MARK gcn (the tool\047s exit fence)")
  }
  if (cn > 1) x("c:V8.GCScavenger.ScavengeMain given twice after @@LITE-MARK gcn"); else if (cv != "") print "C " cv
  if (d8) print "W " (w + 0)
  print "G " g " " p " " a
}
'

# ---------------------------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------------------------
die() { # the report gets the line only from the main shell and only once it has its head (a 0-byte report stays 0 bytes);
  # DIED first: the EXIT trap stays silent (lib/prologue.sh)
  DIED=1
  printf 'allocation-diff: %s\nVERDICT NO-VERDICT\n' "$*" >&2
  if [[ $BASH_SUBSHELL -eq 0 && -s "${REPORT:-/dev/null}" ]]; then { printf 'allocation-diff: %s\nVERDICT NO-VERDICT\n' "$*" >>"$REPORT"; } 2>/dev/null || true; fi
  exit 2
}
say() { printf '%s\n' "$*" | tee -a "$REPORT"; }
sha8() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | tr -d '\\' | cut -c1-8; }
usage() { sed -n '2,/^$/{s/^# \{0,1\}//;p;}' "$0"; }
multiset() { sort | uniq -c; }   # the ONE multiset: judge() and --self-test both use it (never sort -u)
devino() { # device:inode, following symlinks (GNU stat, else BSD / macOS stat)
  if stat -L -c '%d:%i' -- "$1" >/dev/null 2>&1; then stat -L -c '%d:%i' -- "$1"; else stat -L -f '%d:%i' -- "$1"; fi
}
top_of() { # dir file: 0 and TOP_OF = the toplevel of the work tree around dir; 1 outside a work tree (or no git); dies
  # on any other git answer, naming file. The classifier is is_tracked's (lib/tracked.sh), copied word for word.
  local d="$1" out rc=0 l
  TOP_OF=""
  command -v git >/dev/null 2>&1 || return 1
  out=$(LC_ALL=C git -C "$d" rev-parse --is-inside-work-tree 2>&1) || rc=$?
  l=${out%%$'\n'*}
  if [[ $rc -ne 0 ]]; then
    case "$l" in "fatal: not a git repository (or any "*) return 1 ;; esac
  elif [[ "$out" == false ]]; then
    return 1
  elif [[ "$out" == true ]]; then
    rc=0
    out=$(LC_ALL=C git -C "$d" rev-parse --show-toplevel 2>&1) || rc=$?
    l=${out%%$'\n'*}
    [[ $rc -ne 0 ]] || { TOP_OF="$out"; return 0; }
  fi
  die "${what:-top_of}: git failed while checking whether $2 is tracked (${l:-no output, exit $rc}): fix it (e.g. git config --global --add safe.directory DIR) or use --before-ref"
}
live_tops() { # file dirs...: LIVE_TOPS = the repo toplevels around cwd, --after, --repo and each given dir (sort -u, one
  # per line); a git error dies naming file (top_of). CURRENT shell only: never in $( ), <( ) or a pipe
  local f="$1" x r t="" TOP_OF=""
  shift
  LIVE_TOPS=""
  if top_of . "$f"; then t="$t$TOP_OF"$'\n'; fi
  if [[ -n "$AFTER_FILE" ]] && top_of "$(dirname -- "$AFTER_FILE")" "$f"; then t="$t$TOP_OF"$'\n'; fi
  if [[ -L "$AFTER_FILE" && -e "$AFTER_FILE" ]]; then
    r=$(resolve_links "$AFTER_FILE" 2>/dev/null) || die "--after: cannot resolve its symlink chain: $AFTER_FILE"
    if top_of "$(dirname -- "$r")" "$f"; then t="$t$TOP_OF"$'\n'; fi
  fi
  if [[ -n "$REPO" ]] && top_of "$REPO" "$f"; then t="$t$TOP_OF"$'\n'; fi
  for x in "$@"; do if top_of "$x" "$f"; then t="$t$TOP_OF"$'\n'; fi; done
  [[ -z "$t" ]] || LIVE_TOPS=$(printf '%s' "$t" | sort -u)
}
resolve_links() { # path: follow a symlink chain (at most 40 hops) and print its end. A relative link joins onto the
  # PHYSICAL directory of the link (a logical join collapses a symlinked dir's '..' onto the wrong parent); dies if
  # that directory cannot be entered
  local p="$1" l n=0 d
  while [[ -L "$p" ]]; do
    n=$((n + 1)); [[ $n -le 40 ]] || die "symlink chain too long (or a loop) at $1"
    l=$(readlink -- "$p") || die "cannot read the symlink $p (in the chain of $1)"
    case "$l" in /*) p="$l" ;; *) d=$(dirname -- "$p"); [[ $d != -* ]] || d="./$d"
      d=$(CDPATH= cd -P -- "$d" 2>/dev/null && pwd -P) || die "cannot resolve the directory of $p (a link in the symlink chain of $1)"; p="$d/$l" ;; esac
  done
  printf '%s\n' "$p"
}
is_tracked() { # path: 0 iff git tracks it in the work tree around it
  local d b
  d=$(dirname -- "$1"); [[ $d != -* ]] || d="./$d"
  d=$(CDPATH= cd -P -- "$d" 2>/dev/null && pwd -P) || return 1
  b=$(basename -- "$1")
  git -C "$d" rev-parse --is-inside-work-tree >/dev/null 2>&1 && git -C "$d" ls-files --error-unmatch -- "$b" >/dev/null 2>&1
}
refuse_live() { # file label: die unless file is a FROZEN copy (not tracked, not an alias of a tracked file)
  local f="$1" what="$2" p me top t LIVE_TOPS=""
  p=$(resolve_links "$f") || { DIED=1; exit 2; }   # its die ran in the $( ) (DIED unset here)
  for t in "$f" "$p"; do
    if is_tracked "$t"; then die "$what is a git-tracked working-tree file ($t): use a FROZEN copy (untracked) or --before-ref"; fi
  done
  me=$(devino "$f")
  live_tops "$f" "$(dirname -- "$f")" "$(dirname -- "$p")"
  while IFS= read -r top; do
    [[ -n "$top" ]] || continue
    for t in "$top/Signal.js" "$top/$(basename -- "$f")" "$top/$(basename -- "$p")" \
      ${AFTER_FILE:+"$top/$(basename -- "$AFTER_FILE")"}; do
      if [[ -e "$t" ]] && [[ "$(devino "$t")" == "$me" ]] && is_tracked "$t"; then
        die "$what is the same file as the live $t (hard link / symlink): use a FROZEN copy or --before-ref"
      fi
    done
  done < <(printf '%s\n' "$LIVE_TOPS")
}
rep_refuse() { # file...: die if a file this run writes in place in OUT (report.txt, and each name in OUT_NAMES) is one of
  # this run's own input files (-ef: the same file under any name; an empty operand never matches). Cold path, before any spawn or write
  local x n
  for n in report.txt ${OUT_NAMES-}; do
    for x in "$@"; do
      [[ -z "$x" || ! "$OUT/$n" -ef "$x" ]] || die "--out: $OUT/$n is an input file of this run ($x): the run would overwrite it"
    done
  done
}
worst() { # NO-VERDICT > DIFF > SAME
  if [[ $1 == NO-VERDICT || $2 == NO-VERDICT ]]; then echo NO-VERDICT
  elif [[ $1 == DIFF || $2 == DIFF ]]; then echo DIFF
  else echo SAME; fi
}
nl_refuse() { # label str...: die if any str holds a newline or a CR (a path the report prints would forge report lines);
  # the value is never printed
  local l="$1" s
  shift
  for s in "$@"; do
    case "$s" in *$'\n'*|*$'\r'*) die "$l: a newline or a CR is not allowed (it would forge report lines)" ;; esac
  done
}
nl_dir() { # label dir: nl_refuse dir and the name the head prints for dir once `mkdir -p` made it (read-only, no write).
  # P = mkdir -p's physical walk, replayed: the deepest existing ancestor (the OUT_UP walk, its `!= .` guard kept) by
  # cd -P, then the rest one name at a time (an existing name -> cd -P, a new name is a new real dir, `..` pops a new
  # name, else goes to the physical parent). The head prints the logical name (PWD joined, `.` / `..` folded) when it is
  # -ef P (the same walk over it ends at P), else P (pwd -P). An unreplayable walk (a file or a dangling link in the way)
  # checks nothing more: the root's own check or mkdir dies, and its post-resolve backstop stays
  local x e t c cur new p="" lg=""
  nl_refuse "$1" "$2"
  t="$2"; [[ $t == /* ]] || t="$PWD/$t"
  while [[ -n $t ]]; do
    c=${t%%/*}; if [[ $t == */* ]]; then t=${t#*/}; else t=""; fi
    case "$c" in ""|.) ;; ..) lg=${lg%/*} ;; *) lg="$lg/$c" ;; esac
  done
  for x in "$2" "${lg:-/}"; do
    [[ $x != -* ]] || x="./$x"
    e=$x; while [[ ! -e "$e" && ! -L "$e" && "$e" != . ]]; do e=$(dirname -- "$e"); done
    if [[ $e == . ]]; then t=$x; else t=${x#"$e"}; fi
    cur=$(CDPATH= cd -P -- "$e" 2>/dev/null && pwd -P) || break
    new=""
    while [[ -n $t ]]; do
      c=${t%%/*}; if [[ $t == */* ]]; then t=${t#*/}; else t=""; fi
      case "$c" in
        ""|.) ;;
        ..) if [[ -n $new ]]; then new=${new%/*}; else cur=${cur%/*}; fi ;;
        *) if [[ -z $new && ( -e "$cur/$c" || -L "$cur/$c" ) ]]; then cur=$(CDPATH= cd -P -- "$cur/$c" 2>/dev/null && pwd -P) || break 2
           else new="$new/$c"; fi ;;
      esac
    done
    cur="${cur%/}$new"; [[ -n $cur ]] || cur=/
    if [[ -z $p ]]; then p=$cur; elif [[ $cur == "$p" ]]; then p=${lg:-/}; fi
  done
  [[ -z $p ]] || nl_refuse "$1" "$p"
}
is_tracked() { # path: 0 iff git tracks it in the work tree around it; a git error dies
  local d b out rc=0 l
  local e hit
  command -v git >/dev/null 2>&1 || return 1
  d=$(dirname -- "$1"); [[ $d != -* ]] || d="./$d"
  d=$(cd -P -- "$d" 2>/dev/null && pwd -P) || return 1
  b=$(basename -- "$1")
  out=$(LC_ALL=C git -C "$d" rev-parse --is-inside-work-tree 2>&1) || rc=$?
  l=${out%%$'\n'*}
  if [[ $rc -ne 0 ]]; then
    case "$l" in "fatal: not a git repository (or any "*) return 1 ;; esac
  elif [[ "$out" == false ]]; then
    return 1
  elif [[ "$out" == true ]]; then
    hit=0
    while IFS= read -r -d '' e; do
      if [[ "$e" == "$b" || "$d/$e" -ef "$1" ]]; then hit=1; fi
    done < <(exec 3>&1; rc=0; x=$(LC_ALL=C git --icase-pathspecs -C "$d" ls-files -z --error-unmatch -- ":(literal)$b" 2>&1 >&3) || rc=$?; printf '%s\n@rc=%s' "$x" "$rc")
    rc=${e##*@rc=}; out=${e%$'\n@rc='*}; l=${out%%$'\n'*}
    if [[ "$rc" == 0 ]]; then return $((1 - hit)); fi
    if [[ "$rc" == 1 && "$out" == *"did not match"* ]]; then   # icase folds ASCII only (LC_ALL=C): a name that did not match is matched by inode (Unicode case, ASCII aliases, NFC / NFD)
      while IFS= read -r -d '' e; do
        [[ ! "$d/$e" -ef "$1" ]] || return 0
      done < <(exec 3>&1; rc=0; x=$(LC_ALL=C git -C "$d" ls-files -z 2>&1 >&3) || rc=$?; printf '%s\n@rc=%s' "$x" "$rc")
      rc=${e##*@rc=}; out=${e%$'\n@rc='*}; l=${out%%$'\n'*}
      [[ "$rc" != 0 ]] || return 1
      out=""
    fi
    if [[ "$rc" == 1 ]]; then case "$out" in *"did not match"*) return 1 ;; esac; fi
  fi
  die "${what:-is_tracked}: git failed while checking whether $1 is tracked (${l:-no output, exit $rc}): fix it (e.g. git config --global --add safe.directory DIR) or use --before-ref"
}
# `node --v8-options` -> "name type" per flag. A name line is exactly `  --<name> (` (one space before the paren: the
# synopsis lines and uppercase names drop out); the NEXT line must be its `type:` line, else the name is dropped.
# shellcheck disable=SC2016
V8FL_AWK='
p != "" { if (match($0, /^ +type: [a-z0-9_]+/)) { t = substr($0, RSTART, RLENGTH); sub(/^ +type: /, "", t); print p " " t }; p = "" }
/^  --[a-z0-9_-]+ \(/ { p = $1; sub(/^--/, "", p); gsub(/_/, "-", p) }
'
# MD-53 deny families, matched against "-<name>-" (= `(^|-)X(-|$)` on the bare name)
V8FL_RE='-(log|logfile|prof|profile|profiling|profiler|trace|print|perf|redirect|dump|stats|verbose|snapshot|gdbjit|counters|help|abort|fuzzing|file|logger)-'
V8FL_TAB=""
v8fl_read() { # NODE: V8FL_TAB from ONE `NODE --v8-options` capture; fails closed (die) on a spawn error, rc, 0 rows
  local raw rows rc=0
  raw=$(env -u NODE_OPTIONS -u NODE_COMPILE_CACHE "$1" --v8-options 2>/dev/null) || rc=$?
  [[ $rc -eq 0 ]] || die "cannot run $1 --v8-options"
  [[ -n "$raw" ]] || die "$1 --v8-options printed nothing"
  rows=$(printf '%s\n' "$raw" | LC_ALL=C awk "$V8FL_AWK") || rows=""
  [[ -n "$rows" ]] || die "$1 --v8-options lists no V8 flag"
  V8FL_TAB=$'\n'"$rows"$'\n'
}
v8fl_ok() { # TOKEN: 0 iff TOKEN is a V8 tuning flag in V8FL_TAB, in its value form (pure bash, 0 spawns)
  local nl=$'\n' g b t re v=0 neg=0
  g=${1//_/-}
  [[ "$g" == --* ]] || return 1
  b=${g#--}
  if [[ "$b" == *=* ]]; then v=1; [[ -n "${b#*=}" ]] || return 1; b=${b%%=*}; fi
  if [[ "$b" == no-* && "$V8FL_TAB" != *"$nl$b "* ]]; then b=${b#no-}; neg=1; fi
  case "$b" in ''|*[!abcdefghijklmnopqrstuvwxyz0123456789-]*) return 1 ;; esac
  re="$nl$b ([a-z0-9_]+)$nl"
  [[ "$V8FL_TAB" =~ $re ]] || return 1                  # not a V8 flag of this node (every node option)
  t=${BASH_REMATCH[1]}
  [[ "$t" != string ]] || return 1                      # string-typed: a file name, path or filter
  if [[ "-$b-" =~ $V8FL_RE ]]; then return 1; fi        # MD-53 family
  if [[ $neg -eq 1 && "$t" != bool && "$t" != maybe_bool ]]; then return 1; fi   # --no- on a non-bool
  case "$t" in bool|maybe_bool) [[ $v -eq 0 ]] ;; *) [[ $v -eq 1 ]] ;; esac     # value form (MD-58)
}
v8fl_check() { # NODE: one read (MD-56: also with no --v8-flags), then die on the first refused V8_EXTRA token
  local f
  v8fl_read "$1"
  for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
    v8fl_ok "$f" || die "--v8-flags must not set $f: only V8 tuning flags of this node binary are accepted (node's own options, and V8 flags that log, trace, print, profile, dump or take a file or path, are refused)"
  done
}
# `node --v8-options` -> "%name default-text" per flag: the rest of its `type:` line after `default: ` (a string default
# can hold blanks)
# shellcheck disable=SC2016
ABL_AWK='
p != "" && /^ +type: [a-z0-9_]+/ && index($0, "default: ") { print "%" p " " substr($0, index($0, "default: ") + 9) }'
abl_prep() { V8FL_AWK="$ABL_AWK$V8FL_AWK"; }
abl_int() { # N: 0 iff N is a canonical decimal, a minus sign allowed (no leading zero, no -0)
  case "${1#-}" in ''|*[!0123456789]*) return 1 ;; 0) [[ "$1" == 0 ]] ;; 0*) return 1 ;; esac
}
abl_fits() { # TYPE N (canonical): 0 iff N lies in TYPE's range. Outside it V8 wraps an int in silence (4294967756 runs as 460) and
  # keeps the default of an unsigned flag, so such a FLAG could ablate nothing
  local d=${2#-} m
  case "$1:$2" in
    int:-*) m=2147483648 ;; int:*) m=2147483647 ;;
    int64:-*) m=9223372036854775808 ;; int64:*) m=9223372036854775807 ;;
    uint:[0-9]*) m=4294967295 ;; uint64:[0-9]*|size_t:[0-9]*) m=9223372036854775807 ;;   # V8 parses it signed: >= 2^63 is refused, the default stays
    *) return 1 ;;
  esac
  [[ ${#d} -lt ${#m} || ( ${#d} -eq ${#m} && ! "$d" > "$m" ) ]]
}
ABL_KEY=""; ABL_ASK=""; ABL_ROW=""; ABL_ROWD=""
abl_check() { # FLAG: 0 and ABL_DEF, ABL_KEY, ABL_ASK iff FLAG ablates something on this node: --no-<bool> with default on, <integer>=N, N in range and != default
  local nl=$'\n' b t="" d n="" m neg=0 re is=form
  v8fl_ok "$1" || die "--ablate must not set $1: only V8 tuning flags of this node binary are accepted (node's own options, and V8 flags that log, trace, print, profile, dump or take a file or path, are refused)"
  b=${1//_/-}; b=${b#--}; b=${b%%=*}                    # name, no- and type as v8fl_ok reads them
  if [[ "$b" == no-* && "$V8FL_TAB" != *"$nl$b "* ]]; then b=${b#no-}; neg=1; fi
  re="$nl$b ([a-z0-9_]+)$nl"
  if [[ "$V8FL_TAB" =~ $re ]]; then t=${BASH_REMATCH[1]}; fi
  re="$nl%$b ([^$nl]+)$nl"
  [[ "$V8FL_TAB" =~ $re ]] || die "--ablate $1: this node lists no default for --$b in --v8-options"
  ABL_DEF=${BASH_REMATCH[1]}
  d=${ABL_DEF%%=*}; d="${d//_/-}${ABL_DEF:${#d}}"       # `_` read as `-` in the name part only
  case "$t" in
    bool)
      if [[ $neg -eq 1 && "$d" == "--$b" ]]; then is=on
      elif [[ $neg -eq 1 && "$d" == "--no-$b" ]] || [[ $neg -eq 0 && "$d" == "--$b" ]]; then is=noop; fi ;;
    int|uint|int64|uint64|size_t)
      n=${1#*=}; m=${d#"--$b="}
      if [[ $neg -eq 0 && "$1" == *=* && "$d" == "--$b="* && "${m#-}" != '' && "${m#-}" != *[!0123456789]* ]] && abl_int "$n" && abl_fits "$t" "$n"; then
        if [[ "$n" == "$m" ]]; then is=noop; else is=on; fi
      fi ;;
  esac
  case "$is" in
    on) ABL_KEY=$b; ABL_ASK="--no-$b"; if [[ $neg -eq 0 ]]; then ABL_ASK="--$b=$n"; fi; return 0 ;;
    noop) die "--ablate $1 is a no-op on this node (default: $ABL_DEF)" ;;
    *) die "--ablate takes --no-<bool> or --<integer flag>=N (got $1, default $ABL_DEF)" ;;
  esac
}
abl_row() { # NODE ARG...: ABL_ROW = the default text of flag ABL_KEY in ONE `NODE ARG... --v8-options` capture, ABL_ROWD = the same with
  # `_` read as `-` in its name part. Fails closed (die) as v8fl_read does: a spawn error, rc, 0 rows; and on a missing row
  local nl=$'\n' raw rows rc=0 re
  raw=$(env -u NODE_OPTIONS -u NODE_COMPILE_CACHE "$@" --v8-options 2>/dev/null) || rc=$?
  [[ $rc -eq 0 ]] || die "cannot run $* --v8-options"
  [[ -n "$raw" ]] || die "$* --v8-options printed nothing"
  rows=$(printf '%s\n' "$raw" | LC_ALL=C awk "$V8FL_AWK") || rows=""
  [[ -n "$rows" ]] || die "$* --v8-options lists no V8 flag"
  re="$nl%$ABL_KEY ([^$nl]+)$nl"
  [[ "$nl$rows$nl" =~ $re ]] || die "$* --v8-options lists no default for --$ABL_KEY"
  ABL_ROW=${BASH_REMATCH[1]}
  ABL_ROWD=${ABL_ROW%%=*}; ABL_ROWD="${ABL_ROWD//_/-}${ABL_ROW:${#ABL_ROWD}}"
}
abl_held() { # NODE FLAG (accepted by abl_check): 0 iff the node lists the value FLAG asks for once FLAG is set after the V8_EXTRA tokens and,
  # with such tokens, another value without FLAG (an alias of FLAG among them can have set it already). Else die
  local a ad how="with it"
  abl_row "$1" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} "$2"; a=$ABL_ROW; ad=$ABL_ROWD
  if [[ ${#V8_EXTRA[@]} -gt 0 ]]; then
    abl_row "$1" "${V8_EXTRA[@]}"
    if [[ "$ABL_ROWD" == "$ad" ]]; then how="with and without it"; fi
  fi
  if [[ "$ad" == "$ABL_ASK" && "$how" == "with it" ]]; then return 0; fi
  die "--ablate $2 has no effect on this node: --v8-options shows $a $how"
}

TRACE_FLAGS=(--trace-gc --min-semi-space-size=1 --max-semi-space-size=1 --no-concurrent-recompilation --no-allocation-site-pretenuring)
ST_RE='^@ ([0-9]+) ([0-9]+) ([0-9]+) ([0-9]+)$'
G_RE='^G ([0-9]+) ([0-9]+) ([0-9]+)$'   # G g p a (a 2-field G is no G record)
CNT_RE=$'^(0|[1-9][0-9]{0,8}) (0|[1-9][0-9]{0,8}|NV)\n$'   # the guard's fd-3 file: exactly one line "<count> <delta>"
C_RE=$'\nC (0|[1-9][0-9]{0,8})\nW '   # d8 mode: the C record, always right before W (in a newline + the records)
W_RE=$'\nW (0|[1-9][0-9]{0,8})\nG '   # d8 mode: the W record, always right before G (in a newline + the records)

# gcn.cjs, the guard preload: written once per invocation (node mode only) into the private temp dir (text = PLAN-phase4-g1 TASK 0d's
# evidence/p4-guard/0d/gcn.cjs + the R20 main-thread line + PLAN-s1-delta D2: the 3rd profiler R, gcnMatch and the
# "<count> <delta>" fd-3 line). A heredoc, never $( ): no trailing-newline loss.
gcn_cjs() {
cat <<'GCN_CJS'
'use strict';
// allocation-diff.sh guard preload (TASK 0d = 0c's gcn-id.cjs + the A6 exit fence + the S1 window match).
// Counts the run's GCs with v8.GCProfiler; its 'exit' listener is registered here, before any driver
// listener, and on exit: (1) fence: 2^17 {a,b} into a 1024-slot ring (> 2 semi-spaces of 1 MB -> >= 1
// young GC after `end`); (2) starts a 3rd profiler R; (3) writes `@@LITE-MARK gcn` to fd 1; (4) reads the
// count; (5) stops R and matches the 2nd profiler Q's last records against R's first by the 5-field key
// [gcType, used heap before, used heap after, total heap before, total heap after] (DISTINCT: exactly one
// overlap length k, and no key of Q's last k occurs elsewhere in Q or later in R -> delta = the counted
// records among Q's last k; no overlap -> 0; else, a malformed record or a throw -> NV; Q never started,
// i.e. process.exit() before 'beforeExit' -> 0); (6) writes "<count> <delta>\n" to fd 3, except in an IPC
// child (process.channel set: a fork()ed child, whose fd 3 is its channel), which writes no count. GCs caused by
// the read, the match or later 'exit' listeners land after gcn. The first 'beforeExit' starts Q and stops
// the 1st profiler P (its statistics array is the big allocation) with one more loop turn, so the GCs that
// causes are counted. Counted gcTypes: Scavenge, MinorMarkSweep, MarkSweepCompact (IncrementalMarking
// prints no --trace-gc line; an unknown type is not counted, so the count reads low and the judge fails
// closed).
if (!require('worker_threads').isMainThread) return;
const v8 = require('v8');
const fs = require('fs');
const gcnBuf = Buffer.alloc(24);
let gcnP = new v8.GCProfiler();
let gcnQ = null;
let gcnN = 0;
const gcnR = new v8.GCProfiler();
gcnP.start();
function gcnCount(st) {
  let n = 0;
  for (let i = 0; i < st.length; i++) {
    const t = st[i].gcType;
    if (t === 'Scavenge' || t === 'MinorMarkSweep' || t === 'MarkSweepCompact') n++;
  }
  return n;
}
function gcnSame(x, y) {
  if (x.gcType !== y.gcType) return false;
  let a = x.beforeGC.heapStatistics;
  let b = y.beforeGC.heapStatistics;
  if (a.usedHeapSize !== b.usedHeapSize || a.totalHeapSize !== b.totalHeapSize) return false;
  a = x.afterGC.heapStatistics;
  b = y.afterGC.heapStatistics;
  return a.usedHeapSize === b.usedHeapSize && a.totalHeapSize === b.totalHeapSize;
}
function gcnMatch(q, r) {
  if (!Array.isArray(q) || !Array.isArray(r)) return -1;
  const nq = q.length;
  const nr = r.length;
  for (let i = 0; i < nq + nr; i++) {
    const x = i < nq ? q[i] : r[i - nq];
    const b = x.beforeGC.heapStatistics;
    const a = x.afterGC.heapStatistics;
    if (typeof x.gcType !== 'string' || typeof b.usedHeapSize !== 'number' || typeof b.totalHeapSize !== 'number' ||
      typeof a.usedHeapSize !== 'number' || typeof a.totalHeapSize !== 'number') return -1;
  }
  let k = 0;
  for (let c = 1; c <= nq && c <= nr; c++) {
    let j = 0;
    while (j < c && gcnSame(q[nq - c + j], r[j])) j++;
    if (j === c) {
      if (k !== 0) return -1;
      k = c;
    }
  }
  if (k === 0) return 0;
  let n = 0;
  for (let i = nq - k; i < nq; i++) {
    for (let j = 0; j < nq - k; j++) if (gcnSame(q[i], q[j])) return -1;
    for (let j = k; j < nr; j++) if (gcnSame(q[i], r[j])) return -1;
    const t = q[i].gcType;
    if (t === 'Scavenge' || t === 'MinorMarkSweep' || t === 'MarkSweepCompact') n++;
  }
  return n;
}
function gcnNoop() {}
process.on('beforeExit', () => {
  if (gcnQ !== null) return;
  gcnQ = new v8.GCProfiler();
  gcnQ.start();
  gcnN = gcnCount(gcnP.stop().statistics);
  gcnP = null;
  setImmediate(gcnNoop);
});
process.on('exit', () => {
  const ring = new Array(1024).fill(null);
  for (let i = 0; i < 131072; i++) ring[i & 1023] = { a: i, b: i };
  gcnR.start();
  fs.writeSync(1, '@@LITE-MARK gcn\n');
  let n = gcnN;
  let qs = null;
  if (gcnP !== null) n += gcnCount(gcnP.stop().statistics);
  if (gcnQ !== null) { qs = gcnQ.stop().statistics; n += gcnCount(qs); }
  let dl = 0;
  try {
    const rs = gcnR.stop().statistics;
    if (qs !== null) dl = gcnMatch(qs, rs);
  } catch (x) { dl = -1; }
  let e = gcnBuf.length - 1;
  gcnBuf[e] = 10;
  if (dl < 0) { gcnBuf[--e] = 86; gcnBuf[--e] = 78; } else {
    do { gcnBuf[--e] = 48 + (dl % 10); dl = (dl / 10) | 0; } while (dl > 0);
  }
  gcnBuf[--e] = 32;
  do { gcnBuf[--e] = 48 + (n % 10); n = (n / 10) | 0; } while (n > 0);
  if (process.channel !== undefined && process.channel !== null) return;   // an IPC child: fd 3 is its channel
  try { fs.writeSync(3, gcnBuf, e, gcnBuf.length - e); } catch (x) { /* fd 3 absent: no count (fails closed) */ }
});
GCN_CJS
}

# --- d8 mode (--d8) ---
# pcid_js: the identity source, handed to d8 as `-e SRC` (never a file). It prints one line, "PCID <version> <five %IsSmi
# bits> CTL <two control bits>": with pointer compression a Smi has 31 bits (1 0 1 0 0), without it 32 (1 1 1 1 1).
pcid_js() {
cat <<'PCID_JS'
// Smi width: one literal per %IsSmi call (values in one array literal would share its elements kind).
(function () {
  var d8 = typeof print === 'function' && typeof version === 'function' && typeof process === 'undefined';
  var out = d8 ? print : console.log;
  function b(x) { return x ? '1' : '0'; }
  out('PCID ' + (d8 ? version() : process.versions.v8) + ' ' + b(%IsSmi(1073741823)) + ' ' + b(%IsSmi(1073741824)) +
    ' ' + b(%IsSmi(-1073741824)) + ' ' + b(%IsSmi(-1073741825)) + ' ' + b(%IsSmi(2147483647)) +
    ' CTL ' + b(%IsSmi(0.5)) + ' ' + b(%IsSmi(1)));
})();
PCID_JS
}
# fence_js: the exit fence of d8 mode, written to $T/fence.js, the last script on d8's command line (gcn.cjs has no counterpart: d8
# has no preload, no fd 3 and no profiler; the guard count is the C record). Text = l11-g0/g0/fence.js, a heredoc like gcn_cjs.
fence_js() {
cat <<'FENCE_JS'
// allocation-diff.sh --d8 exit fence (the last script on the d8 command line): 2^17 {a, b} into a 1024-slot
// ring (more than two 1 MB semi-spaces, so >= 1 young GC after `end`), then the gcn marker. Smi ints < 2^17 only.
(function () {
  var ring = new Array(1024).fill(null);
  for (var i = 0; i < 131072; i++) ring[i & 1023] = { a: i, b: i };
  print('@@LITE-MARK gcn');
})();
FENCE_JS
}
# the whole stdout of the identity run: one line, its newline included. BASH_REMATCH[1] = the d8 version
ID_RE=$'^PCID ([0-9.]+) 1 0 1 0 0 CTL 0 1\n$'
PC_TOK='"pointer_compression": true'   # the config file beside d8 must hold this text exactly once
# d8fl_read D8: V8FL_TAB (lib/v8flags.sh) from ONE `D8 --help` capture. Only the text after the one whole line `Options:`
# is read (d8's own shell options stand above it); fails closed (die) on a spawn error, rc, no or a second `Options:`, 0 rows
d8fl_read() {
  local raw n rows rc=0
  raw=$(env -u NODE_OPTIONS "$1" --help 2>/dev/null) || rc=$?
  [[ $rc -eq 0 ]] || die "cannot run $1 --help"
  n=$(printf '%s\n' "$raw" | awk '$0 == "Options:" { n++ } END { print n + 0 }') || n="?"
  [[ "$n" == 1 ]] || die "$1 --help prints 'Options:' $n times (want 1)"
  rows=$(printf '%s\n' "$raw" | awk 'f { print } $0 == "Options:" { f = 1 }' | LC_ALL=C awk "$V8FL_AWK") || rows=""
  [[ -n "$rows" ]] || die "$1 --help lists no V8 flag after Options:"
  V8FL_TAB=$'\n'"$rows"$'\n'
}

# records -> the null-control multiset (Y and O, as "*<TAB><kind>"); records -> the verdict multiset (Y only)
nc_ms() { printf '%s\n' "$1" | awk '/^[YO] /{ print "*\t" substr($0, 3) }' | multiset; }
y_ms() { printf '%s\n' "$1" | awk '/^Y /{ print "*\t" substr($0, 3) }' | multiset; }
ycount() { printf '%s\n' "$1" | awk '/^Y /{n++} END{print n+0}'; }
# records -> "young <y> [<kind> x<n>, ..], old <o> in the window; <g> GC line(s) before the fence, <p> after end"
counts() {
  local y o u gl
  y=$(ycount "$1"); o=$(printf '%s\n' "$1" | awk '/^O /{n++} END{print n+0}')
  u=$(printf '%s\n' "$1" | awk '/^Y /{ print substr($0, 3) }' | multiset | awk '{ n = $1; sub(/^ *[0-9]+ /, ""); printf "%s%s x%d", (NR > 1 ? ", " : ""), $0, n }')
  gl=${1##*$'\n'}
  if [[ "$gl" =~ $G_RE ]]; then gl="${BASH_REMATCH[1]} GC line(s) before the fence, ${BASH_REMATCH[2]} after end"; else gl="no G record"; fi
  printf 'young %s%s, old %s in the window; %s' "$y" "${u:+ [$u]}" "$o" "$gl"
}

# judge: one side. JRC[k-1] = the driver exit of run k (or "<tee|tr|awk|append> <rc>" when that step failed), JREC[k-1] = the
# GC_AWK records of run k, JCNT[k-1] = the guard count of run k ("" = none), JDLT[k-1] = its window match
# delta (a canonical decimal or NV, read only when count c > trace g: d = c - g is accepted when d <= delta and d <= a,
# a = the grammar lines after gcn of the G record; NV refuses, "window match a tie"; PLAN-s1-delta D4). Sets JV (OK
# NO-VERDICT), JWHY and JNOTE (one "run <k> guard count <c> = trace <g> + ..." line per accepted c > g run, each ending
# in a newline; D5). Order,
# each over k = 1..N: driver output / exit, X record (and a readable G line), p = 0, the guard count vs g, an O record,
# the null control (Y+O multiset of run k vs run 1; with --zero: young 0 vs young >= 1 of run k vs run 1, checked
# first, and a multiset difference is no NO-VERDICT, it only sets JEQ = 0; JEQ = 1: every multiset equals run 1's).
# In d8 mode (D8 = 1) the g of the count check is the W record, not the G record: d8's counter and W are both read over the whole run,
# so the young GC lines after gcn (a zero run may have some) belong to it, and delta is 0: only c = W passes. No readable W
# record -> NO-VERDICT in the X step.
judge() {
  local n i x o last first nk dl g c d w t f
  local -a jp=() jg=() ja=()
  JV=NO-VERDICT; JWHY=""; JEQ=1; JNOTE=""
  n=${#JRC[@]}
  for ((i = 0; i < n; i++)); do
    case "${JRC[$i]}" in
      0) ;;
      *' '*) JWHY="cannot read driver output in run $((i + 1)) (${JRC[$i]%% *} exited ${JRC[$i]#* })"; return 0 ;;
      *) JWHY="driver exited ${JRC[$i]} in run $((i + 1))"; return 0 ;;
    esac
  done
  for ((i = 0; i < n; i++)); do
    x=$(printf '%s\n' "${JREC[$i]}" | awk '!f && /^X /{ print substr($0, 3); f = 1 }')
    if [[ -n "$x" ]]; then JWHY="unparseable --trace-gc output in run $((i + 1)): $x"; return 0; fi
    last=${JREC[$i]##*$'\n'}
    if [[ ! "$last" =~ $G_RE ]]; then JWHY="unparseable --trace-gc output in run $((i + 1)): no G record"; return 0; fi
    jg[$i]=${BASH_REMATCH[1]}; jp[$i]=${BASH_REMATCH[2]}; ja[$i]=${BASH_REMATCH[3]}
    if [[ $D8 == 1 ]]; then if [[ $'\n'"${JREC[$i]}" =~ $W_RE ]]; then jg[i]=${BASH_REMATCH[1]}; else JWHY="unparseable --trace-gc output in run $((i + 1)): no W record"; return 0; fi; fi
  done
  for ((i = 0; i < n; i++)); do
    if [[ ${jp[$i]} == 0 ]]; then JWHY="no GC line between @@LITE-MARK end and the tool's exit fence in run $((i + 1))"; return 0; fi
  done
  for ((i = 0; i < n; i++)); do
    c=${JCNT[$i]:-}
    if [[ -z "$c" ]]; then JWHY="no guard count in run $((i + 1))"; return 0; fi
    g=$((10#${jg[$i]})); c=$((10#$c))
    if ((g < c)); then
      d=$((c - g)); w=lines; [[ $d != 1 ]] || w=line
      # D4: delta NV -> a tie, refused; d <= delta and d <= a -> the first d lines after gcn count toward this match only
      # (never Y / O, p or the null control); else delta 0 -> the text as before, delta >= 1 -> it names delta and a
      t=${JDLT[$i]:-}
      if [[ $t == NV ]]; then JWHY="trace lost $d GC $w in run $((i + 1)) (guard count $c, trace $g, window match a tie)"; return 0; fi
      t=$((10#$t)); f=$((10#${ja[$i]}))
      if ((d <= t && d <= f)); then
        JNOTE="${JNOTE}run $((i + 1)) guard count $c = trace $g + $d GC $w after the exit fence (window $t)"$'\n'; continue
      fi
      if ((t == 0)); then JWHY="trace lost $d GC $w in run $((i + 1)) (guard count $c, trace $g)"; return 0; fi
      JWHY="trace lost $d GC $w in run $((i + 1)) (guard count $c, trace $g, window $t, after the fence $f)"; return 0
    fi
    if ((g > c)); then
      d=$((g - c)); w=lines; [[ $d != 1 ]] || w=line
      JWHY="$d GC $w in run $((i + 1)) the guard did not count (guard count $c, trace $g)"; return 0
    fi
  done
  for ((i = 0; i < n; i++)); do
    o=$(printf '%s\n' "${JREC[$i]}" | awk '!f && /^O /{ print substr($0, 3); f = 1 }')
    if [[ -n "$o" ]]; then JWHY="old-generation GC in the window in run $((i + 1)) ($o)"; return 0; fi
  done
  if [[ $ZERO == 1 ]]; then
    local a yk
    a=$(ycount "${JREC[0]}")
    for ((i = 1; i < n; i++)); do
      yk=$(ycount "${JREC[$i]}")
      if (((a == 0) != (yk == 0))); then JWHY="null control: run $((i + 1)) differs from run 1 (--zero: run 1 young $a | run $((i + 1)) young $yk)"; return 0; fi
    done
  fi
  first=$(nc_ms "${JREC[0]}")
  for ((i = 1; i < n; i++)); do
    nk=$(nc_ms "${JREC[$i]}")
    if [[ "$nk" != "$first" ]]; then
      if [[ $ZERO == 1 ]]; then JEQ=0; continue; fi
      dl=$(awk "$MSDIFF_AWK" <(printf '%s\n' "$first") <(printf '%s\n' "$nk") | sort -k3 \
        | awk -v k="$((i + 1))" '{ n++; if (n == 1) { l = $0; sub(/^  before=[0-9]+ after=[0-9]+  /, "", l); a = $1; b = $2
            sub(/^before=/, "", a); sub(/^after=/, "", b); f = "run 1 x" a " | run " k " x" b "  " l } }
          END { printf "%d kind(s) differ, first: %s", n, f }')
      JWHY="null control: run $((i + 1)) differs from run 1 ($dl)"; return 0
    fi
  done
  JV=OK
}
# abl_judge: judge one --ablate leg as --zero judges its driver (the null control is the zero / non-zero class of run k
# vs run 1, never the multiset)
abl_judge() { local ZERO=1; judge; }

# side_line SIDE RC1 REC1 YLIST: the REPORTED counts line of one side (only when its run 1 exited 0)
side_line() { if [[ "$2" == 0 ]]; then say "  $1: run 1 $(counts "$3"); young per run $4"; fi; }
# note_lines SIDE NOTES: one REPORTED line "  <side>: <note>" per newline-ended note of judge's JNOTE (D5), after side_line
note_lines() { local r=$2; while [[ -n "$r" ]]; do say "  $1: ${r%%$'\n'*}"; r=${r#*$'\n'}; done; }

self_test() {
  local d old got x fails=0 oks=0 REPORT=/dev/null TB0 AWKB c i o l
  local LS LDS LMC L2 LMM LMMDS LSX LFOO LIMM LMCR H1 T1 H2 T2 U1 S A1T GRAM TK NO fk mk dr b0 b1 TU
  TB0=${TMPDIR:-/tmp}; [[ "$TB0" == /* ]] || TB0="$PWD/$TB0"
  d=$(mktemp -d "$TB0/allocation-diff-st.XXXXXX") && d=$(cd "$d" && pwd) || { echo "FAIL self-test: mktemp -d"; echo; echo "self-test: 1 check(s) FAILED"; return 1; }
  # the temp dir goes on every exit path: this trap saves $?, turns set -e off FIRST (so neither a failing rm nor restoring
  # a non-zero $? can cut the trap short), removes the dir, then runs the script's own EXIT trap with $? restored
  ST_D=$d
  eval "set -- $(trap -p EXIT)"; old=${3:-}
  # shellcheck disable=SC2064
  trap "st_rc=\$?; set +e; rm -rf \"\$ST_D\"; (exit \$st_rc); $old" EXIT
  check() { if [[ "$2" == "$3" ]]; then oks=$((oks + 1)); echo "ok $1"; else fails=$((fails + 1)); echo "FAIL $1: $2"; echo "  want: $3"; fi; }
  # TEXT -> GC_AWK records (";" per line); a failing GC_AWK adds "!awk exited <rc>" (no row expects it)
  rec() { printf '%s\n' "$1" | { awk "$GC_AWK" || echo "!awk exited $?"; } | tr '\n' ';'; }
  AWKB=$(command -v awk)

  # --- canned node v26.8.2 --trace-gc lines (p4-guard/raw/smoke.i.txt, p4-probe/raw/grammar.default.txt and
  # p4-probe/raw/S1.minorms.pre1.sparse.ws.run*.txt, verbatim) ---
  LS='[30520:0x7966000000]       39 ms: Scavenge 5.0 (6.1) -> 4.3 (6.6) MB, pooled: 0.0 MB, 0.48 / 0.00 ms (average mu = 1.000, current mu = 1.000) allocation failure; '
  LDS='[71888:0x78e8000000]       15 ms: Scavenge (during sweeping) 4.0 (5.6) -> 4.0 (5.6) MB, pooled: 0.0 MB, 0.04 / 0.00 ms (average mu = 0.921, current mu = 0.921) testing; '
  LMC='[71888:0x78e8000000]       15 ms: Mark-Compact 4.5 (5.4) -> 4.0 (5.4) MB, pooled: 0.0 MB, 1.03 / 0.00 ms (average mu = 0.921, current mu = 0.921) testing; GC in old space requested'
  L2='[71888:0x78e8000000]       24 ms: Incremental Mark-Compact 14.8 (16.7) -> 13.1 (15.3) MB, pooled: 0.0 MB, 1.75 / 0.00 ms (+ 0.0 ms in 20 steps since start of marking, biggest step 0.0 ms, walltime since start of marking 3 ms) (average mu = 0.875, current mu = 0.810) finalize incremental marking via stack guard; GC in old space requested'
  LMM='[61150:0x7590000000]       18 ms: Minor Mark-Sweep 4.9 (5.6) -> 4.2 (5.6) MB, pooled: 0.0 MB, 0.27 / 0.00 ms (average mu = 1.000, current mu = 1.000) allocation failure; '
  LMMDS='[71889:0x75a8000000]       15 ms: Minor Mark-Sweep (during sweeping) 4.0 (5.4) -> 4.0 (5.4) MB, pooled: 0.0 MB, 0.05 / 0.00 ms (average mu = 0.900, current mu = 0.900) testing; '
  # every pid, 0x, ms, MB, pause and reason changed
  LSX='[11111:0xabc0000001]     9999 ms: Scavenge 9.9 (8.8) -> 1.1 (2.2) MB, pooled: 3.3 MB, 7.77 / 8.88 ms (average mu = 0.123, current mu = 0.456) testing; '
  LFOO=${LS/ ms: Scavenge / ms: Foo }
  LIMM=${LS/ ms: Scavenge / ms: Incremental Minor Mark-Sweep }
  LMCR=${LMC/ ms: Mark-Compact / ms: Mark-Compact (reduce) }
  H1=${LS%% MB, pooled*}; T1=${LS#* MB, pooled}; H2=${L2%% MB, pooled*}; T2=${L2#* MB, pooled}
  U1="${L2/ ms: Incremental Mark-Compact / ms: Mark-Compact (reduce) }x"
  S=@@LITE-MARK
  win() { printf '%s start\n%s\n%s end\n%s\n%s gcn' "$S" "$1" "$S" "$LS" "$S"; }   # start, LINES, end, fence, gcn
  rep() { "$AWKB" -v n="$2" 'BEGIN { l = ARGV[1]; ARGV[1] = ""; for (i = 0; i < n; i++) print l }' "$1"; }   # LINE N

  # --- GC_AWK: records (PLAN-phase4-g1 A1', A1'', A3, A5', A13) ---
  A1T="$LS"$'\n'"$LS"$'\n'"$S start"$'\n'"$(rep "$LS" 3)"$'\n'"$S op 7"$'\n'"$S end"$'\n'"$LS"$'\n'"$S gcn"$'\n'"$LS"$'\n'"$LS"
  check "A1' records: 2 Scavenge, start, 3 Scavenge, op 7, end, 1 Scavenge, gcn, 2 Scavenge -> 3x 'Y Scavenge' + 'G 6 1 2'" \
    "$(rec "$A1T")" "Y Scavenge;Y Scavenge;Y Scavenge;G 6 1 2;"
  check "A1 records: every pid, 0x, ms, MB, pause and reason changed -> byte-identical records" \
    "$(rec "${A1T//"$LS"/$LSX}")|$(printf '%s\n' "${A1T//"$LS"/$LSX}" | grep -c -F -e "$LS" || true)" "$(rec "$A1T")|0"
  check "A1 / A3 records: Mark-Compact / Incremental Mark-Compact in the window -> O <kind>" \
    "$(rec "$(win "$LMC")")#$(rec "$(win "$L2")")" "O Mark-Compact;G 2 1 0;#O Incremental Mark-Compact;G 2 1 0;"
  check "A3 records: Scavenge (during sweeping), Minor Mark-Sweep, Minor Mark-Sweep (during sweeping) in the window -> Y <kind>" \
    "$(rec "$(win "$LDS")")#$(rec "$(win "$LMM")")#$(rec "$(win "$LMMDS")")" \
    "Y Scavenge;G 2 1 0;#Y Minor Mark-Sweep;G 2 1 0;#Y Minor Mark-Sweep;G 2 1 0;"
  check "A3 / A1' records: Foo, Incremental Minor Mark-Sweep, Mark-Compact (reduce) in the window -> X unknown GC kind" \
    "$(rec "$(win "$LFOO")")#$(rec "$(win "$LIMM")")#$(rec "$(win "$LMCR")")" \
    "X unknown GC kind 'Foo' in the window;G 2 1 0;#X unknown GC kind 'Incremental Minor Mark-Sweep' in the window;G 2 1 0;#X unknown GC kind 'Mark-Compact (reduce)' in the window;G 2 1 0;"
  check "A1 M2 records: '@@LITE-MARK started' -> X (not the start marker); a Mark-Compact outside the window -> counted in g only" \
    "$(rec "$S started"$'\n'"$(win "$LS")")#$(rec "$LMC"$'\n'"$(win "$LS")")" \
    "X a line holding @@LITE-MARK start, end or gcn that is not exactly that marker line;Y Scavenge;G 2 1 0;#Y Scavenge;G 3 1 0;"
  GRAM="X GC line does not match the --trace-gc grammar"; TK="X gc-tail-kind"
  check "A1'' records: N1 L1+x, N2 L1+space, N3 L2+x, N4 L2+' x' in the window -> X grammar" \
    "$(rec "$(win "${LS}x")")#$(rec "$(win "${LS} ")")#$(rec "$(win "${L2}x")")#$(rec "$(win "${L2} x")")" \
    "$GRAM;G 1 1 0;#$GRAM;G 1 1 0;#$GRAM;G 1 1 0;#$GRAM;G 1 1 0;"
  check "A1'' records: N5 H1+T2, N6 H2+T1, N7 L1+'GC in old space requested' in the window -> X gc-tail-kind" \
    "$(rec "$(win "${H1} MB, pooled${T2}")" | cut -d: -f1)#$(rec "$(win "${H2} MB, pooled${T1}")" | cut -d: -f1)#$(rec "$(win "${LS}GC in old space requested")" | cut -d: -f1)" \
    "$TK#$TK#$TK"
  check "A1'' records: U1 (Mark-Compact (reduce) + x) before start -> X grammar, the window still read" \
    "$(rec "$U1"$'\n'"$(win "$LS")")" "$GRAM;Y Scavenge;G 2 1 0;"
  check "A3 records: x + GC line, and a NUL (tr: ?) + GC line, in the window -> X not at line start; GC line + end glued -> X grammar" \
    "$(rec "$(win "x$LS")")#$(rec "$(win "abc?$LS")")#$(rec "$(win "${LS}$S end")" | cut -d';' -f1)" \
    "X GC line text not at line start in the window;G 1 1 0;#X GC line text not at line start in the window;G 1 1 0;#$GRAM"
  check "A3' records: gcn missing / given twice / before end -> X" \
    "$(rec "$S start"$'\n'"$S end"$'\n'"$LS")#$(rec "$(win "$LS")"$'\n'"$S gcn")#$(rec "$S start"$'\n'"$LS"$'\n'"$S gcn"$'\n'"$S end")" \
    "X no @@LITE-MARK gcn (the tool's exit fence);G 1 1 0;#Y Scavenge;X @@LITE-MARK gcn given twice;G 2 1 0;#Y Scavenge;X @@LITE-MARK gcn before @@LITE-MARK end;G 1 0 0;"
  check "A3' records: no marker at all; end before start -> X" \
    "$(rec "$LS")#$(rec "$S end"$'\n'"$(win "$LS")")" \
    "X no @@LITE-MARK start;X no @@LITE-MARK gcn (the tool's exit fence);G 1 0 0;#X @@LITE-MARK end before @@LITE-MARK start;Y Scavenge;G 2 1 0;"
  check "A13 records: a CR on the start / end / gcn marker line -> X 'not exactly that marker line' (and the marker counts as missing)" \
    "$(rec "$S start"$'\r'$'\n'"$LS"$'\n'"$S end"$'\n'"$LS"$'\n'"$S gcn")#$(rec "$S start"$'\n'"$LS"$'\n'"$S end"$'\r'$'\n'"$LS"$'\n'"$S gcn")#$(rec "$(win "$LS")"$'\r')" \
    "X a line holding @@LITE-MARK start, end or gcn that is not exactly that marker line;X @@LITE-MARK end before @@LITE-MARK start;X @@LITE-MARK gcn before @@LITE-MARK end;G 2 0 0;#Y Scavenge;X a line holding @@LITE-MARK start, end or gcn that is not exactly that marker line;Y Scavenge;X @@LITE-MARK gcn before @@LITE-MARK end;G 2 0 0;#Y Scavenge;X a line holding @@LITE-MARK start, end or gcn that is not exactly that marker line;X no @@LITE-MARK gcn (the tool's exit fence);G 2 1 0;"
  check "A5' records: 5,000 GC lines before start + 5,000 between end and gcn -> exactly 1 record line 'G 10000 5000 0'" \
    "$(rec "$(rep "$LS" 5000)"$'\n'"$S start"$'\n'"$S end"$'\n'"$(rep "$LS" 5000)"$'\n'"$S gcn")" "G 10000 5000 0;"

  # --- the guard preload text: gcn_cjs() == PLAN-phase4-g1 TASK 0d's evidence/p4-guard/0d/gcn.cjs + the R20 main-thread
  # line before `const v8` + PLAN-s1-delta D2 (R, gcnSame / gcnMatch, "<count> <delta>" on fd 3) + Q-S1-FORK (a) (no
  # fd-3 write when process.channel is set) (A14) ---
  gcn_cjs >"$d/gcn.ref"
  if command -v sha256sum >/dev/null 2>&1; then x=$(sha256sum <"$d/gcn.ref"); else x=$(shasum -a 256 <"$d/gcn.ref"); fi
  check "A14 gcn_cjs() is p4-guard/0d/gcn.cjs + the R20 main-thread line + S1 D2 + the IPC guard: sha256 92dd437b.., 4623 bytes" \
    "${x%% *}|$(wc -c <"$d/gcn.ref" | tr -d ' ')" "92dd437b10b0b9a6f999a07ca13aa0bad9711f8bc9f0b898bd63de3d91c7b5ce|4623"

  # --- this script end to end on a fake node (bash): it appends its argv to <its dir>/log and "<rq> <fd3> <req>" to
  # <its dir>/req (rq: ok = an absolute --require cmp-equal to gcn_cjs(), else none / rel / bad), exits 7 if
  # NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE or NODE_REDIRECT_WARNINGS reached it, 9 on a driver argument
  # starting with - (as node: "bad option"); --version prints v26.8.2
  # (FAKE_VER_RC: that exit); --v8-options prints 7 name + type line pairs of test/fixtures/v8flags/v8-options.v26.8.2.txt
  # verbatim (expose-gc, lazy-feedback-allocation, max-inlined-bytecode-size, allow-natives-syntax, opt, turbo-filter
  # (string), trace-osr) and exits 0 (FAKE_V8O_RC: that exit); neither is a run. A run (n = its run count in that driver
  # dir) cats ./trace.<n>.txt or ./trace.txt; when rq = ok and no ./nocount it writes ./count.<n>, ./count or "<n> 0" (n = the number
  # of `[<digits>:0x` lines before the first gcn line) to fd 3 (./rmcount: then deletes the tool's gcn.<side>.<k> files);
  # ./err.txt to stderr; exits ./rc.<n>, ./rc or 0. A mktemp shim (first on PATH) logs each call. ---
  fk="$d/fk"; mk="$d/mk"; dr="$d/dr"
  mkdir -p "$fk" "$mk" "$dr" "$d/cwd" "$d/tmp" "$d/sh"
  { printf '#!%s\nAWKB=%q\nREF=%q\n' "$BASH" "$AWKB" "$d/gcn.ref"; cat <<'FAKE_NODE'
d=$(dirname "$0")
printf '%s\n' "$*" >>"$d/log"
if [ -n "${NODE_OPTIONS+x}" ]; then echo "NODE_OPTIONS leaked"; exit 7; fi
if [ -n "${NODE_OPTIONS+x}${NODE_V8_COVERAGE+x}${NODE_COMPILE_CACHE+x}${NODE_REDIRECT_WARNINGS+x}" ]; then echo "a NODE_* env var leaked"; exit 7; fi
case "$1" in --version) if [ -n "${FAKE_VER_RC:-}" ]; then exit "$FAKE_VER_RC"; fi; echo v26.8.2; exit 0 ;; esac
case "$1" in --v8-options) if [ -n "${FAKE_V8O_RC:-}" ]; then exit "$FAKE_V8O_RC"; fi
  printf '%s\n' '  --expose-gc (expose gc extension)' '        type: bool  default: --no-expose-gc' \
    '  --lazy-feedback-allocation (Allocate feedback vectors lazily)' '        type: bool  default: --lazy-feedback-allocation' \
    '  --max-inlined-bytecode-size (maximum size of bytecode for a single inlining)' '        type: int  default: --max-inlined-bytecode-size=460' \
    '  --allow-natives-syntax (allow natives syntax)' '        type: bool  default: --no-allow-natives-syntax' \
    '  --opt (alias for --turbofan)' '        type: bool  default: --opt' \
    '  --turbo-filter (optimization filter for TurboFan compiler)' '        type: string  default: --turbo-filter="*"' \
    '  --trace-osr (trace on-stack replacement)' '        type: bool  default: --no-trace-osr'
  exit 0 ;; esac
c="$d/$(basename "$PWD").n"; n=$(( $(cat "$c" 2>/dev/null || echo 0) + 1 )); echo "$n" >"$c"
req=""; pv=""; drv=""
for a in "$@"; do if [ "$pv" = --require ]; then req=$a; fi; pv=$a; drv=$a; done
case "$drv" in -*) echo "bad option: $drv" >&2; exit 9 ;; esac
if [ -z "$req" ]; then rq=none; elif [ "${req#/}" = "$req" ]; then rq=rel; elif cmp -s "$req" "$REF"; then rq=ok; else rq=bad; fi
if { true >&3; } 2>/dev/null; then f3=yes; else f3=no; fi   # a dup, not [ -e ] on its /dev/fd path: macOS can answer that wrongly (LEDGER #250); `true`, not `:`: a bash 5 named sh ends at a failed `: >&3`
printf '%s %s %s\n' "$rq" "$f3" "$req" >>"$d/req"
if [ -f "./trace.$n.txt" ]; then tf="./trace.$n.txt"; elif [ -f ./trace.txt ]; then tf=./trace.txt; else tf=/dev/null; fi
cat "$tf"
if [ "$rq" = ok ] && [ ! -f ./nocount ]; then
  if [ -f "./count.$n" ]; then cat "./count.$n" >&3; elif [ -f ./count ]; then cat ./count >&3
  else "$AWKB" '$0 == "@@LITE-MARK " "gcn" { exit } /\[[0-9]+:0x/ { c++ } END { printf "%d 0\n", c }' "$tf" >&3; fi
  if [ -f ./rmcount ]; then rm -f "$(dirname "$req")"/gcn.*.*; fi
fi 2>/dev/null
if [ -f ./err.txt ]; then cat ./err.txt >&2; fi
if [ -f "./rc.$n" ]; then exit "$(cat "./rc.$n")"; fi
if [ -f ./rc ]; then exit "$(cat ./rc)"; fi
exit 0
FAKE_NODE
  } >"$fk/node"
  { printf '#!%s\nMKB=%q\nLOG=%q\n' "$BASH" "$(command -v mktemp)" "$d/mk.log"; cat <<'FAKE_MKTEMP'
printf '%s\n' "$*" >>"$LOG"
r=$("$MKB" "$@") || exit 1
printf '%s\n' "$r"
FAKE_MKTEMP
  } >"$mk/mktemp"
  # shims, each first on PATH in its own row: awk (GC_AWK only, recognised by its gcn text) exits 5 / exits 0 with no
  # output / logs whether fd 3 is open in it; tee (the pipeline's, not `tee -a`) and tr (the pipeline's '\000' '?')
  # read their input and exit 4 / 6
  mkdir -p "$d/sh/a5" "$d/sh/a0" "$d/sh/a3" "$d/sh/tt" "$d/sh/tee"
  { printf '#!%s\n' "$BASH"; printf 'case "$1" in *"@@LITE-MARK gcn"*) cat >/dev/null; exit 5 ;; esac\n'; printf 'exec %q "$@"\n' "$AWKB"; } >"$d/sh/a5/awk"
  { printf '#!%s\n' "$BASH"; printf 'case "$1" in *"@@LITE-MARK gcn"*) cat >/dev/null; exit 0 ;; esac\n'; printf 'exec %q "$@"\n' "$AWKB"; } >"$d/sh/a0/awk"
  { printf '#!%s\n' "$BASH"; printf 'if { true >&3; } 2>/dev/null; then echo yes >>%q; else echo no >>%q; fi\n' "$d/awkfd3" "$d/awkfd3"; printf 'exec %q "$@"\n' "$AWKB"; } >"$d/sh/a3/awk"
  { printf '#!%s\n' "$BASH"; printf 'if [ "$1" != -a ]; then cat >/dev/null; exit 4; fi\n'; printf 'exec %q "$@"\n' "$(command -v tee)"; } >"$d/sh/tee/tee"
  cp "$d/sh/tee/tee" "$d/sh/tt/tee"
  { printf '#!%s\n' "$BASH"; printf 'if [ "$1" = %q ]; then cat >/dev/null; exit 6; fi\n' '\000'; printf 'exec %q "$@"\n' "$(command -v tr)"; } >"$d/sh/tt/tr"
  chmod +x "$fk/node" "$mk/mktemp" "$d/sh/a5/awk" "$d/sh/a0/awk" "$d/sh/a3/awk" "$d/sh/tee/tee" "$d/sh/tt/tee" "$d/sh/tt/tr"
  mkd() { mkdir -p "$dr/$1"; : >"$dr/$1/driver.js"; printf '%s\n' "$2" >"$dr/$1/trace.txt"; }   # NAME TRACE
  cnt() { printf -- "$2" >"$dr/$1/count"; }   # NAME FORMAT: the fake count file (\n and \000 escapes)
  NO="--node=$fk/node"
  spawn() { # [VAR=value ...] -- args... -> "rc|VERDICT line(s)|node spawns"; output in $d/sp.out. fd 3 closed; host
    local -a e=()   # NODE_OPTIONS / NODE / editor env never reach the script (rows that need one set it)
    local r
    while [[ "$1" != -- ]]; do e+=("$1"); shift; done; shift
    rm -f "$fk"/*.n; : >"$fk/log"; : >"$fk/req"; : >"$d/mk.log"
    (cd "$d/cwd" && env -u NODE_OPTIONS -u NODE -u GIT_EDITOR -u EDITOR -u VISUAL PATH="$mk:$PATH" TMPDIR="$d/tmp" \
      ${e[@]+"${e[@]}"} "$BASH" "$SELF" "$@") >"$d/sp.out" 2>&1 3>&- && r=0 || r=$?
    printf '%s|%s|%s' "$r" "$(awk '/^VERDICT /{ printf "%s%s", (n++ ? "," : ""), $0 }' "$d/sp.out")" "$(wc -l <"$fk/log" | tr -d ' ')"
  }
  has() { grep -c -F -x -e "$1" "$d/sp.out" || true; }
  reqs() { awk '{ print $1, $2 }' "$fk/req" | sort | uniq -c | awk '{ printf "%s%s %s x%s", (n++ ? "," : ""), $2, $3, $1 }'; }
  mkd y3 "$(win "$(rep "$LS" 3)")"; mkd y3b "$(win "$(rep "$LS" 3)")"; mkd y5 "$(win "$(rep "$LS" 5)")"; mkd y1 "$(win "$LS")"
  mkd z0 "$S start"$'\n'"$S end"$'\n'"$LS"$'\n'"$LS"$'\n'"$S gcn"; mkd z0b "$S start"$'\n'"$S end"$'\n'"$LS"$'\n'"$LS"$'\n'"$S gcn"
  mkd p0 "$S start"$'\n'"$S end"$'\n'"$S gcn"; mkd p0w "$S start"$'\n'"$(rep "$LS" 3)"$'\n'"$S end"$'\n'"$S gcn"
  mkd nc "$(win "$(rep "$LS" 3)")"; printf '%s\n' "$(win "$(rep "$LS" 4)")" >"$dr/nc/trace.2.txt"
  mkd mc "$(win "$LS"$'\n'"$LMC")"; mkd rc3 "$(win "$(rep "$LS" 3)")"; echo 3 >"$dr/rc3/rc"
  mkd nul "$S start"; printf 'abc\000%s\n%s end\n%s\n%s gcn\n' "$LS" "$S" "$LS" "$S" >>"$dr/nul/trace.txt"
  mkd post "$(win "$(rep "$LS" 3)")"$'\n'"$(rep "$LS" 4)"; mkd ngcn "$S start"$'\n'"$LS"$'\n'"$S end"$'\n'"$LS"
  mkd d666 "$(win "$(rep "$LS" 666)")"; mkd d667 "$(win "$(rep "$LS" 667)")"
  mkd e666 "$(win "$(rep "$LS" 666)")"; printf '%s\n' "$(win "$(rep "$LS" 667)")" >"$dr/e666/trace.3.txt"
  mkd err "$(win "$(rep "$LS" 3)")"; printf '%01024d' 0 | tr 0 e >"$dr/err/err.txt"

  # --- verdicts (A2 / A2' / A3 / A3' / A9 / A12(d)); every A3 row passes --runs 3 explicitly (A10) ---
  check "A2 e2e: diff 3 vs 5 (R=3) -> exit 1 DIFF, 8 spawns, '    before=3 after=5  Scavenge'" \
    "$(spawn -- "$NO" --runs 3 "$dr/y3/driver.js" "$dr/y5/driver.js")|$(has '    before=3 after=5  Scavenge')" "1|VERDICT DIFF|8|1"
  check "A2 / A2' e2e: diff 3 vs 3, and 0 vs 0 (start, end, 2 Scavenge, gcn) -> exit 0 SAME" \
    "$(spawn -- "$NO" --runs 3 "$dr/y3/driver.js" "$dr/y3b/driver.js")#$(spawn -- "$NO" --runs 3 "$dr/z0/driver.js" "$dr/z0b/driver.js")" \
    "0|VERDICT SAME|8#0|VERDICT SAME|8"
  check "A2' e2e: --zero on 0 young GC -> exit 0 ZERO, 5 spawns" \
    "$(spawn -- "$NO" --runs 3 --zero "$dr/z0/driver.js")|$(has '  ZERO -- no young GC in the window (every run equal to run 1)')" "0|VERDICT ZERO|5|1"
  check "A2 M9 e2e: --zero on 1 young GC -> exit 1 NONZERO" \
    "$(spawn -- "$NO" --runs 3 --zero "$dr/y1/driver.js")|$(has '  NONZERO -- 1 young GC(s) in the window (every run equal to run 1)')|$(has '  driver: run 1 young 1 [Scavenge x1], old 0 in the window; 2 GC line(s) before the fence, 1 after end; young per run 1,1,1')" \
    "1|VERDICT NONZERO|5|1|1"
  check "A3' e2e: markers + gcn, 0 GC lines -> exit 2 'no GC line between @@LITE-MARK end and the tool's exit fence in run 1'" \
    "$(spawn -- "$NO" --runs 3 --zero "$dr/p0/driver.js")|$(has "  NO-VERDICT -- driver: no GC line between @@LITE-MARK end and the tool's exit fence in run 1")" "2|VERDICT NO-VERDICT|5|1"
  check "A3' M14 e2e: 3 Scavenge in the window, none between end and gcn -> the same p = 0 reason" \
    "$(spawn -- "$NO" --runs 3 "$dr/y3/driver.js" "$dr/p0w/driver.js")|$(has "  NO-VERDICT -- after: no GC line between @@LITE-MARK end and the tool's exit fence in run 1")" "2|VERDICT NO-VERDICT|8|1"
  check "A3 M8 e2e: run 2 differs from run 1 -> exit 2 null control naming run 2" \
    "$(spawn -- "$NO" --runs 3 "$dr/y3/driver.js" "$dr/nc/driver.js")|$(has '  NO-VERDICT -- after: null control: run 2 differs from run 1 (1 kind(s) differ, first: run 1 x3 | run 2 x4  Scavenge)')" "2|VERDICT NO-VERDICT|8|1"
  check "A3 e2e: a Mark-Compact in the window -> exit 2 'old-generation GC in the window in run 1 (Mark-Compact)'" \
    "$(spawn -- "$NO" --runs 3 "$dr/y3/driver.js" "$dr/mc/driver.js")|$(has '  NO-VERDICT -- after: old-generation GC in the window in run 1 (Mark-Compact)')" "2|VERDICT NO-VERDICT|8|1"
  check "A3 e2e: driver exit 3 -> exit 2 'driver exited 3 in run 1'" \
    "$(spawn -- "$NO" --runs 3 "$dr/rc3/driver.js" "$dr/y3/driver.js")|$(has '  NO-VERDICT -- before: driver exited 3 in run 1')" "2|VERDICT NO-VERDICT|8|1"
  check "A3 M10 e2e: a NUL-glued Scavenge line in the window -> exit 2 unparseable (not at line start); --out raw keeps the NUL" \
    "$(spawn -- "$NO" --runs 3 --out "$d/on" "$dr/y3/driver.js" "$dr/nul/driver.js")|$(has '  NO-VERDICT -- after: unparseable --trace-gc output in run 1: GC line text not at line start in the window')|$(tr -d -c '\000' <"$d/on/raw/after/run.1.txt" | wc -c | tr -d ' ')" \
    "2|VERDICT NO-VERDICT|8|1|1"
  check "A3 e2e: an awk shim exiting 5 is named before the driver's exit 3" \
    "$(spawn PATH="$d/sh/a5:$mk:$PATH" -- "$NO" --runs 3 "$dr/rc3/driver.js" "$dr/y3/driver.js")|$(has '  NO-VERDICT -- before: cannot read driver output in run 1 (awk exited 5)')|$(grep -c 'driver exited' "$d/sp.out" || true)" \
    "2|VERDICT NO-VERDICT|8|1|0"
  check "A3' e2e: gcn missing -> exit 2 unparseable 'no @@LITE-MARK gcn'" \
    "$(spawn -- "$NO" --runs 3 --zero "$dr/ngcn/driver.js")|$(has "  NO-VERDICT -- driver: unparseable --trace-gc output in run 1: no @@LITE-MARK gcn (the tool's exit fence)")" "2|VERDICT NO-VERDICT|5|1"
  check "A3' M17 e2e: 4 Scavenge after gcn, count = g -> verdict unchanged (SAME)" \
    "$(spawn -- "$NO" --runs 3 "$dr/y3/driver.js" "$dr/post/driver.js")" "0|VERDICT SAME|8"
  check "A9 M20 e2e: 666 x3 vs 666, 666, 667 -> exit 2 null control naming run 3" \
    "$(spawn -- "$NO" --runs 3 "$dr/d666/driver.js" "$dr/e666/driver.js")|$(has '  NO-VERDICT -- after: null control: run 3 differs from run 1 (1 kind(s) differ, first: run 1 x666 | run 3 x667  Scavenge)')" "2|VERDICT NO-VERDICT|8|1"
  check "A12(d) e2e: 667 x3 vs 666 x3 -> exit 1 DIFF by 1 (the edge-flip sentence)" \
    "$(spawn -- "$NO" --runs 3 "$dr/d667/driver.js" "$dr/d666/driver.js")|$(has '    before=667 after=666  Scavenge')" "1|VERDICT DIFF|8|1"
  check "A3 e2e: a driver writing 1 KB to stderr -> raw/after/run.1.err holds it, records + verdict unchanged; raw layout" \
    "$(spawn -- "$NO" --runs 3 --out "$d/oe" "$dr/y3/driver.js" "$dr/err/driver.js")|$(wc -c <"$d/oe/raw/after/run.1.err" | tr -d ' ')|$(grep -c 'eeee' "$d/oe/report.txt" || true)|$(ls "$d/oe/raw/before" | tr '\n' ' ')" \
    "0|VERDICT SAME|8|1024|0|run.1.err run.1.txt run.2.err run.2.txt run.3.err run.3.txt "
  check "e2e: --zero --out -> raw/driver only; report.txt holds the verdict" \
    "$(spawn -- "$NO" --runs 2 --zero --out "$d/oz" "$dr/z0/driver.js")|$(ls "$d/oz/raw" | tr '\n' ' ')|$(grep -c '^VERDICT ZERO$' "$d/oz/report.txt" || true)" "0|VERDICT ZERO|4|driver |1"
  check "A14(e) e2e: spawn argv = v8 flags first, the trace flags, --require <T>/gcn.cjs, ./<driver>" \
    "$(spawn -- "$NO" --runs 2 --v8-flags '--expose-gc' --zero "$dr/z0/driver.js" | cut -d'|' -f1)|$(sed -n 3p "$fk/log" | sed -E "s#$d/tmp/allocation-diff\\.[A-Za-z0-9]{6}/#<T>/#")" \
    "0|--expose-gc --trace-gc --min-semi-space-size=1 --max-semi-space-size=1 --no-concurrent-recompilation --no-allocation-site-pretenuring --require <T>/gcn.cjs ./driver.js"
  mkdir -p "$dr/dash"; : >"$dr/dash/-p.js"; printf '%s\n' "$(win "$(rep "$LS" 3)")" >"$dr/dash/trace.txt"
  check "A14(e) e2e: a driver named '-p.js' runs as ./-p.js (never read as a node option): 6 argvs end ' ./-p.js', SAME" \
    "$(spawn -- "$NO" --runs 3 "$dr/dash/-p.js" "$dr/dash/-p.js")|$(grep -c -e ' \./-p\.js$' "$fk/log" || true)" "0|VERDICT SAME|8|6"
  check "e2e: NODE_OPTIONS set in the environment never reaches a spawn (SAME, 8 spawns)" \
    "$(spawn NODE_OPTIONS=--st-probe -- "$NO" --runs 3 "$dr/y3/driver.js" "$dr/y3b/driver.js")" "0|VERDICT SAME|8"
  check "e2e: a failing --version (with --out) -> exit 2 after 1 spawn, no OUT dir, no temp dir" \
    "$(spawn FAKE_VER_RC=1 -- "$NO" --out "$d/ov" "$dr/y3/driver.js" "$dr/y3b/driver.js" | cut -d'|' -f1,3)|$([[ -e "$d/ov" ]] && echo exists || echo absent)|$(wc -l <"$d/mk.log" | tr -d ' ')" \
    "2|1|absent|0"
  check "A10 MD-31 e2e: no --runs -> runs 5: diff 12 spawns, --zero 7 spawns; the head says 'runs 5'" \
    "$(spawn -- "$NO" "$dr/y3/driver.js" "$dr/y3b/driver.js")|$(grep -c '^mode    diff  runs 5  ' "$d/sp.out" || true)#$(spawn -- "$NO" --zero "$dr/z0/driver.js")|$(grep -c '^mode    zero  runs 5  ' "$d/sp.out" || true)" \
    "0|VERDICT SAME|12|1#0|VERDICT ZERO|7|1"
  o=""
  for l in N1 N2 N3 N4 N5 N6 N7 U1; do
    case $l in N1) x="${LS}x" ;; N2) x="${LS} " ;; N3) x="${L2}x" ;; N4) x="${L2} x" ;; N5) x="${H1} MB, pooled${T2}" ;;
      N6) x="${H2} MB, pooled${T1}" ;; N7) x="${LS}GC in old space requested" ;; U1) x="" ;; esac
    if [[ $l == U1 ]]; then mkd "a$l" "$U1"$'\n'"$(win "$LS")"; else mkd "a$l" "$(win "$x")"; fi
    o="$o#$(spawn -- "$NO" --runs 3 "$dr/y3/driver.js" "$dr/a$l/driver.js")|$(grep -c '^  NO-VERDICT -- after: unparseable --trace-gc output in run 1: ' "$d/sp.out" || true)"
  done
  check "A1'' e2e: N1-N7 in the window and U1 before start -> each exit 2 unparseable" "$o" "$(printf '#2|VERDICT NO-VERDICT|8|1%.0s' 1 2 3 4 5 6 7 8)"

  # --- A13 rows: run k > 1 only; tee + tr failing together; CR on one marker; awk exit 0 without G ---
  mkd k2 "$(win "$(rep "$LS" 3)")"; echo 3 >"$dr/k2/rc.2"
  mkd k3 "$(win "$(rep "$LS" 3)")"; printf '%s\n' "$S start"$'\n'"$(rep "$LS" 3)"$'\n'"$S end"$'\n'"$S gcn" >"$dr/k3/trace.2.txt"
  mkd k4 "$(win "$(rep "$LS" 3)")"; printf '%s\n' "$(win "$LFOO")" >"$dr/k4/trace.3.txt"
  check "A13 e2e: in run k > 1 only -- driver exit 3 (run 2), p = 0 (run 2), an X (run 3) -> each named with its run" \
    "$(spawn -- "$NO" --runs 3 --zero "$dr/k2/driver.js")|$(has '  NO-VERDICT -- driver: driver exited 3 in run 2')#$(spawn -- "$NO" --runs 3 --zero "$dr/k3/driver.js")|$(has "  NO-VERDICT -- driver: no GC line between @@LITE-MARK end and the tool's exit fence in run 2")#$(spawn -- "$NO" --runs 3 --zero "$dr/k4/driver.js")|$(has "  NO-VERDICT -- driver: unparseable --trace-gc output in run 3: unknown GC kind 'Foo' in the window")" \
    "2|VERDICT NO-VERDICT|5|1#2|VERDICT NO-VERDICT|5|1#2|VERDICT NO-VERDICT|5|1"
  check "A13 e2e: tee (exit 4) and tr (exit 6) failing in one run -> tr named; tee alone is named before the driver's exit 3" \
    "$(spawn PATH="$d/sh/tt:$mk:$PATH" -- "$NO" --runs 3 --zero "$dr/y3/driver.js")|$(has '  NO-VERDICT -- driver: cannot read driver output in run 1 (tr exited 6)')#$(spawn PATH="$d/sh/tee:$mk:$PATH" -- "$NO" --runs 3 --zero "$dr/rc3/driver.js")|$(has '  NO-VERDICT -- driver: cannot read driver output in run 1 (tee exited 4)')" \
    "2|VERDICT NO-VERDICT|5|1#2|VERDICT NO-VERDICT|5|1"
  mkd cr "$S start"$'\n'"$LS"$'\n'"$S end"$'\r'$'\n'"$LS"$'\n'"$S gcn"
  check "A13 e2e: a CR on the end marker line -> exit 2 unparseable 'not exactly that marker line'" \
    "$(spawn -- "$NO" --runs 3 --zero "$dr/cr/driver.js")|$(has '  NO-VERDICT -- driver: unparseable --trace-gc output in run 1: a line holding @@LITE-MARK start, end or gcn that is not exactly that marker line')" \
    "2|VERDICT NO-VERDICT|5|1"
  check "A13 e2e: the record awk exits 0 with no output (no G record) -> exit 2 'no G record', never ZERO" \
    "$(spawn PATH="$d/sh/a0:$mk:$PATH" -- "$NO" --runs 3 --zero "$dr/z0/driver.js")|$(has '  NO-VERDICT -- driver: unparseable --trace-gc output in run 1: no G record')" \
    "2|VERDICT NO-VERDICT|5|1"

  # --- the guard count (TASK 3g: A6, A13) ---
  mkd g6 "$A1T"; mkd g6b "$A1T"
  check "A6 e2e: G 6 / count 6 -> SAME; every spawn got the absolute cmp-equal preload and fd 3" \
    "$(spawn -- "$NO" --runs 3 "$dr/g6/driver.js" "$dr/g6b/driver.js")|$(reqs)" "0|VERDICT SAME|8|ok yes x6"
  mkd g7 "$A1T"; cnt g7 '7 0\n'; mkd g9 "$A1T"; cnt g9 '9 0\n'
  check "A6 e2e: count 7 -> 'trace lost 1 GC line in run 1'; count 9 -> 'trace lost 3 GC lines'" \
    "$(spawn -- "$NO" --runs 3 "$dr/g6/driver.js" "$dr/g7/driver.js")|$(has '  NO-VERDICT -- after: trace lost 1 GC line in run 1 (guard count 7, trace 6)')#$(spawn -- "$NO" --runs 3 "$dr/g9/driver.js" "$dr/g6/driver.js")|$(has '  NO-VERDICT -- before: trace lost 3 GC lines in run 1 (guard count 9, trace 6)')" \
    "2|VERDICT NO-VERDICT|8|1#2|VERDICT NO-VERDICT|8|1"
  mkd g5 "$A1T"; cnt g5 '5 0\n'; mkd g0 "$A1T"; cnt g0 '0 0\n'
  check "A6 e2e: count 5 -> '1 GC line in run 1 the guard did not count'; count 0 is a count -> '6 GC lines ...'" \
    "$(spawn -- "$NO" --runs 3 "$dr/g6/driver.js" "$dr/g5/driver.js")|$(has '  NO-VERDICT -- after: 1 GC line in run 1 the guard did not count (guard count 5, trace 6)')#$(spawn -- "$NO" --runs 3 --zero "$dr/g0/driver.js")|$(has '  NO-VERDICT -- driver: 6 GC lines in run 1 the guard did not count (guard count 0, trace 6)')" \
    "2|VERDICT NO-VERDICT|8|1#2|VERDICT NO-VERDICT|5|1"
  mkd gnone "$A1T"; : >"$dr/gnone/nocount"; mkd grm "$A1T"; : >"$dr/grm/rmcount"
  check "A6 e2e: fd 3 never written, or the count file deleted before the read -> 'no guard count in run 1'" \
    "$(spawn -- "$NO" --runs 3 "$dr/g6/driver.js" "$dr/gnone/driver.js")|$(has '  NO-VERDICT -- after: no guard count in run 1')#$(spawn -- "$NO" --runs 3 --zero "$dr/grm/driver.js")|$(has '  NO-VERDICT -- driver: no guard count in run 1')" \
    "2|VERDICT NO-VERDICT|8|1#2|VERDICT NO-VERDICT|5|1"
  i=0; o=""
  for c in '' '6 0' '7x 0\n' ' 6 0\n' '6 0 \n' '06 0\n' '-6 0\n' '+6 0\n' '6 0\n6 0\n' '6 0\n\n' '6 0\r\n' '6 0\000\n' '\0006 0\n' '1234567890 0\n' '0x6 0\n' '6.0 0\n' \
    '7\n' '7 \n' '7  0\n' '7 -1\n' '7 01\n' '7 nv\n' '7 NV0\n' '7 0 0\n' '7\t0\n' '7 1234567890\n'; do
    i=$((i + 1)); mkd "gb$i" "$A1T"; cnt "gb$i" "$c"
    o="$o#$(spawn -- "$NO" --runs 3 --zero "$dr/gb$i/driver.js")|$(has '  NO-VERDICT -- driver: no guard count in run 1')"
  done
  check "A14(b) e2e: 26 count files that are not one '<count> <delta>' line (empty, no newline, sign, leading zero, 10 digits, NUL, CR, 2 lines, the old one-field 'N', a missing / doubled / signed / padded / lower-case / glued / tab-separated delta, ...) -> each 'no guard count'" \
    "$o" "$(printf '#2|VERDICT NO-VERDICT|5|1%.0s' 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26)"
  mkd gr2 "$A1T"; printf '7 0\n' >"$dr/gr2/count.2"; mkd gr3 "$A1T"; printf '5 0\n' >"$dr/gr3/count.3"
  check "e2e: a count mismatch in run 2 only / run 3 only -> named with its run" \
    "$(spawn -- "$NO" --runs 3 --zero "$dr/gr2/driver.js")|$(has '  NO-VERDICT -- driver: trace lost 1 GC line in run 2 (guard count 7, trace 6)')#$(spawn -- "$NO" --runs 3 --zero "$dr/gr3/driver.js")|$(has '  NO-VERDICT -- driver: 1 GC line in run 3 the guard did not count (guard count 5, trace 6)')" \
    "2|VERDICT NO-VERDICT|5|1#2|VERDICT NO-VERDICT|5|1"
  mkd gt1 "x$LS"$'\n'"$A1T"
  mkd gt2 "$S start"$'\n'"$LS"$'\n'"$S end"$'\n'"$LS"$'\n'"partial-write$LS"$'\n'"$S gcn"
  mkd gt4 "abc"; printf '\000%s\n%s\n' "$LS" "$A1T" >>"$dr/gt4/trace.txt"; printf '7 0\n' >"$dr/gt4/count"
  check "A13 e2e: a torn GC line glued after text before start / between end and gcn / after a NUL before start -> 'trace lost 1'" \
    "$(spawn -- "$NO" --runs 3 "$dr/g6/driver.js" "$dr/gt1/driver.js")|$(has '  NO-VERDICT -- after: trace lost 1 GC line in run 1 (guard count 7, trace 6)')#$(spawn -- "$NO" --runs 3 --zero "$dr/gt2/driver.js")|$(has '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 3, trace 2)')#$(spawn -- "$NO" --runs 3 --zero "$dr/gt4/driver.js")|$(has '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6)')" \
    "2|VERDICT NO-VERDICT|8|1#2|VERDICT NO-VERDICT|5|1#2|VERDICT NO-VERDICT|5|1"
  mkd gdg "$S start"$'\n'"$LS"$'\n'"$S end"$'\n'"$LS"$'\n'"$S gcn"$'\n'"$LS"$'\n'"$S gcn"; printf '3 0\n' >"$dr/gdg/count"
  check "A13 e2e: a driver-written @@LITE-MARK gcn (the tool's follows) -> X 'given twice'" \
    "$(spawn -- "$NO" --runs 3 --zero "$dr/gdg/driver.js")|$(has '  NO-VERDICT -- driver: unparseable --trace-gc output in run 1: @@LITE-MARK gcn given twice')" "2|VERDICT NO-VERDICT|5|1"
  mkd gx "$(win "$LFOO")"; printf '9 0\n' >"$dr/gx/count"; mkd gp0 "$S start"$'\n'"$S end"$'\n'"$S gcn"; : >"$dr/gp0/nocount"
  check "A6 judge order e2e: X + count mismatch -> the X; p = 0 + no count -> the p reason" \
    "$(spawn -- "$NO" --runs 3 --zero "$dr/gx/driver.js")|$(has "  NO-VERDICT -- driver: unparseable --trace-gc output in run 1: unknown GC kind 'Foo' in the window")#$(spawn -- "$NO" --runs 3 --zero "$dr/gp0/driver.js")|$(has "  NO-VERDICT -- driver: no GC line between @@LITE-MARK end and the tool's exit fence in run 1")" \
    "2|VERDICT NO-VERDICT|5|1#2|VERDICT NO-VERDICT|5|1"
  mkd gmc "$(win "$LS"$'\n'"$LMC")"; printf '4 0\n' >"$dr/gmc/count"
  mkd gnc "$(win "$(rep "$LS" 3)")"; cp "$dr/z0/trace.txt" "$dr/gnc/trace.2.txt"; printf '9 0\n' >"$dr/gnc/count.3"   # young 3, 0, 3
  check "A6 judge order e2e: Mark-Compact + count 4 (g 3) -> the count; null control (run 2) + count mismatch (run 3) -> the count" \
    "$(spawn -- "$NO" --runs 3 --zero "$dr/gmc/driver.js")|$(has '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 4, trace 3)')#$(spawn -- "$NO" --runs 3 --zero "$dr/gnc/driver.js")|$(has '  NO-VERDICT -- driver: trace lost 5 GC lines in run 3 (guard count 9, trace 4)')" \
    "2|VERDICT NO-VERDICT|5|1#2|VERDICT NO-VERDICT|5|1"
  check "A6 e2e: R=3 --zero with counts -> 5 spawns, ZERO; driver exit 3 + count missing -> the driver exit named" \
    "$(spawn -- "$NO" --runs 3 --zero "$dr/z0/driver.js")|$(reqs)#$(spawn -- "$NO" --runs 3 "$dr/rc3/driver.js" "$dr/gnone/driver.js")|$(has '  NO-VERDICT -- before: driver exited 3 in run 1')|$(has '  NO-VERDICT -- after: no guard count in run 1')" \
    "0|VERDICT ZERO|5|ok yes x3#2|VERDICT NO-VERDICT|8|1|1"
  : >"$d/awkfd3"
  check "e2e: fd 3 (the guard count) is open in node only, never in the record awk" \
    "$(spawn PATH="$d/sh/a3:$mk:$PATH" -- "$NO" --runs 2 --zero "$dr/z0/driver.js")|$(grep -c yes "$d/awkfd3" || true)|$([[ $(grep -c no "$d/awkfd3" || true) -ge 2 ]] && echo seen || echo unseen)" "0|VERDICT ZERO|4|0|seen"
  spawn -- "$NO" --runs 2 --zero "$dr/z0/driver.js" >/dev/null; x=$(sed -n 1p "$fk/req" | awk '{ print $3 }')
  rm -f "$fk"/*.n; : >"$fk/log"; : >"$fk/req"; mkdir -p "$d/rel/rt"
  (cd "$d/rel" && env -u NODE_OPTIONS -u NODE TMPDIR=rt "$BASH" "$SELF" "$NO" --runs 2 --zero "$dr/z0/driver.js") >"$d/sp.out" 2>&1 3>&- && c=0 || c=$?
  x="$x#$c|$(sed -n 1p "$fk/req" | awk '{ print $3 }')|$(ls -A "$d/rel/rt" | wc -l | tr -d ' ')"
  rm -f "$fk"/*.n; : >"$fk/log"; : >"$fk/req"
  (cd "$d/cwd" && env -u NODE_OPTIONS -u NODE -u TMPDIR "$BASH" "$SELF" "$NO" --runs 2 --zero "$dr/z0/driver.js") >"$d/sp.out" 2>&1 3>&- && c=0 || c=$?
  TU=$(sed -n 1p "$fk/req" | awk '{ print $3 }'); TU=${TU%/gcn.cjs}
  x="$x#$c|$TU|$([[ -e "$TU" ]] && echo left || echo gone)"
  check "A13 e2e: the temp dir is <abs TMPDIR>/allocation-diff.XXXXXX (a relative TMPDIR made absolute; unset -> /tmp), gcn.cjs in it, removed on exit" \
    "$(printf '%s' "$x" | sed -E -e "s#$d/tmp/allocation-diff\\.[A-Za-z0-9]{6}/gcn\\.cjs#<T>#" -e "s#$d/rel/rt/allocation-diff\\.[A-Za-z0-9]{6}/gcn\\.cjs#<R>#" -e "s#/tmp/allocation-diff\\.[A-Za-z0-9]{6}\\|#<U>|#")" \
    "<T>#0|<R>|0#0|<U>|gone"
  # A13 / A14(a): --out DIR whose report.txt is a DRIVER, before or after (the file, a symlink, a hard link, DIR via a symlink)
  mkdir -p "$d/od1" "$d/od2" "$d/od3" "$d/od4"; printf 'DRIVER-BYTES\n' >"$d/od1/report.txt"; ln -s "$d/od1/report.txt" "$d/od2/report.txt"
  ln "$d/od1/report.txt" "$d/od3/report.txt"; ln -s "$d/od1" "$d/od4/link"
  o=""
  for x in "$d/od1" "$d/od2" "$d/od3" "$d/od4/link"; do
    o="$o#$(spawn -- "$NO" --runs 2 --out "$x" "$d/od1/report.txt" "$dr/y3/driver.js" | cut -d'|' -f1,3)|$(grep -c '^allocation-diff: --out: .*report.txt is the DRIVER (before) ' "$d/sp.out" || true)"
    o="$o/$(spawn -- "$NO" --runs 2 --out "$x" "$dr/y3/driver.js" "$d/od1/report.txt" | cut -d'|' -f1,3)|$(grep -c '^allocation-diff: --out: .*report.txt is the DRIVER (after) ' "$d/sp.out" || true)"
  done
  check "A14(a) e2e: --out DIR/report.txt is the BEFORE or the AFTER driver (file, symlink, hard link, DIR symlink) -> refused, 0 spawns, driver intact" \
    "$o|$(cat "$d/od1/report.txt")|$(ls -A "$d/od1" | tr '\n' ' ')" "$(printf '#2|0|1/2|0|1%.0s' 1 2 3 4)|DRIVER-BYTES|report.txt "
  check "e2e: --out ../od1 whose report.txt is the --zero driver given as ../od3/report.txt (relative paths) -> refused" \
    "$(cd "$d/cwd" && env -u NODE_OPTIONS TMPDIR="$d/tmp" "$BASH" "$SELF" "$NO" --runs 2 --zero --out ../od1 ../od3/report.txt >/dev/null 2>&1 3>&-; echo $?)|$(cat "$d/od1/report.txt")" \
    "2|DRIVER-BYTES"
  # relative PATH: node = $d/cwd/nm/node (the caller's cwd) and a rogue nm/node in each driver dir; all 2 + 2R spawns hit ONE
  mkdir -p "$d/cwd/nm" "$dr/rpb/nm" "$dr/rpa/nm"
  for x in "$d/cwd/nm" "$dr/rpb/nm" "$dr/rpa/nm"; do cp "$fk/node" "$x/node"; done
  mkd rpb "$(win "$(rep "$LS" 3)")"; mkd rpa "$(win "$(rep "$LS" 5)")"
  got=$(spawn PATH="nm:$mk:$PATH" -- --runs 3 "$dr/rpb/driver.js" "$dr/rpa/driver.js")
  check "A13 e2e relative PATH (PATH=nm:...): all 2 + 2R spawns run the ONE node resolved from the caller's cwd, named absolute in the head" \
    "${got%|*}|$(wc -l <"$d/cwd/nm/log" | tr -d ' ')|$(cat "$dr/rpb/nm/log" "$dr/rpa/nm/log" 2>/dev/null | wc -l | tr -d ' ')|$(has "allocation-diff  node v26.8.2  $d/cwd/nm/node  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)")" \
    "1|VERDICT DIFF|8|0|1"
  rm -rf "$d/cwd/nm"

  # --- -h, and refusals: each exit 2 before any spawn or disk write (A3 11 + A14(d)), except check 71's --v8-flags
  # sub-case (a token outside the allowlist): exit 2 after the --version and --v8-options spawns, before any disk write ---
  "$BASH" "$SELF" -h >"$d/h.out" 2>&1 3>&- && c=0 || c=$?
  check "-h: exit 2, the usage text from line 2, '--runs N ... (default 5)' once, the fd 3 contract once" \
    "$c|$(sed -n 1p "$d/h.out" | cut -c1-21)|$(grep -c '(default 5)' "$d/h.out" || true)|$(grep -c 'fd 3 is the guard' "$d/h.out" || true)" "2|allocation-diff.sh --|1|1"
  rf() { # LABEL FRAGMENT args...: refused with exit 2, 0 spawns, 0 mktemp, one die line holding FRAGMENT
    local l="$1" f="$2"; shift 2
    check "refused before any spawn: $l -> exit 2, 0 spawns, 0 mktemp, '$f'" \
      "$(spawn -- "$@")|$(wc -l <"$d/mk.log" | tr -d ' ')|$(grep -F -e "$f" "$d/sp.out" | grep -c '^allocation-diff: ' || true)" "2|VERDICT NO-VERDICT|0|0|1"
  }
  rf "--zero with 2 DRIVERs" "--zero takes exactly one DRIVER, got 2" "$NO" --zero "$dr/y3/driver.js" "$dr/y5/driver.js"
  rf "diff with 1 DRIVER" "need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got 1" "$NO" "$dr/y3/driver.js"
  rf "--runs 1" "--runs must be an integer in [2, 20] (null control), got '1'" "$NO" --runs 1 "$dr/y3/driver.js" "$dr/y5/driver.js"
  rf "--runs 21" "--runs must be an integer in [2, 20] (null control), got '21'" "$NO" --runs 21 "$dr/y3/driver.js" "$dr/y5/driver.js"
  rf "--v8-flags --trace_gc_verbose" "--v8-flags must not set --trace_gc_verbose: the script sets" "$NO" --v8-flags --trace_gc_verbose "$dr/y3/driver.js" "$dr/y5/driver.js"
  rf "--v8-flags --max-semi-space-size=4" "--v8-flags must not set --max-semi-space-size=4: the script fixes" "$NO" --v8-flags --max-semi-space-size=4 "$dr/y3/driver.js" "$dr/y5/driver.js"
  rf "--v8-flags --predictable-gc-schedule" "--v8-flags must not set --predictable-gc-schedule: it forces" "$NO" --v8-flags --predictable-gc-schedule "$dr/y3/driver.js" "$dr/y5/driver.js"
  rf "--v8-flags --predictable_gc_schedule" "--v8-flags must not set --predictable_gc_schedule: it forces" "$NO" --v8-flags --predictable_gc_schedule "$dr/y3/driver.js" "$dr/y5/driver.js"
  rf "a non-flag in --v8-flags" "--v8-flags takes flags only (each starts with -- and a letter), got 'foo'" "$NO" --v8-flags foo "$dr/y3/driver.js" "$dr/y5/driver.js"
  rf "unknown option" "unknown option --nod (did you mean --node?)" "$NO" --nod x "$dr/y3/driver.js" "$dr/y5/driver.js"
  rf "a newline in --out" "--v8-flags / --out / --node: a newline is not allowed" "$NO" --out $'a\nb' "$dr/y3/driver.js" "$dr/y5/driver.js"
  o=""
  for x in --require=./p.js --require --import=./p.mjs --import; do
    o="$o#$(spawn -- "$NO" "--v8-flags=--expose-gc $x" "$dr/y3/driver.js" "$dr/y5/driver.js" | cut -d'|' -f1,3)|$(grep -c -F -e "allocation-diff: --v8-flags must not set $x" "$d/sp.out" || true)"
  done
  x="$(spawn -- "$NO" --v8-flags '-r ./p.js' "$dr/y3/driver.js" "$dr/y5/driver.js" | cut -d'|' -f1,3)|$(grep -c -F -e "allocation-diff: --v8-flags takes flags only (each starts with -- and a letter), got '-r'" "$d/sp.out" || true)"
  # FLAG -> the exact MD-50 die line of lib/v8flags.sh's v8fl_check (a --v8-flags token outside the allowlist)
  v8m() { printf 'allocation-diff: --v8-flags must not set %s: only V8 tuning flags of this node binary are accepted (node'"'"'s own options, and V8 flags that log, trace, print, profile, dump or take a file or path, are refused)' "$1"; }
  check "A14(d) refused before any spawn: --v8-flags --require=F / --require / --import=F / --import (a preload ahead of the guard's) and -r F -> exit 2, 0 spawns; --experimental-require-module (not a V8 flag of this node) -> exit 2 after the --version and --v8-options spawns, one MD-50 die line" \
    "$o#$x#$(spawn -- "$NO" --runs 2 --v8-flags '--experimental-require-module' --zero "$dr/z0/driver.js" | cut -d'|' -f1,3)|$(grep -c -F -x -e "$(v8m --experimental-require-module)" "$d/sp.out" || true)" \
    "#2|0|1#2|0|1#2|0|1#2|0|1#2|0|1#2|2|1"

  # --- A5 retention: 3 cycles of SAME / DIFF / NONZERO / NO-VERDICT (x2) without --out -> 1 mktemp each, 0 new entries ---
  ents() { find "$d/tmp" "$d/cwd" "$dr/y3" "$dr/y3b" "$dr/y5" "$dr/y1" "$dr/mc" "$dr/gnone" -mindepth 1 | wc -l | tr -d ' '; }
  rm -rf "$d/tmp" "$d/cwd"; mkdir -p "$d/tmp" "$d/cwd"; b0=$(ents); o=""
  for x in 1 2 3; do
    for l in y3b y5 zero mc gnone; do
      if [[ $l == zero ]]; then got=$(spawn -- "$NO" --runs 3 --zero "$dr/y1/driver.js"); else got=$(spawn -- "$NO" --runs 3 "$dr/y3/driver.js" "$dr/$l/driver.js"); fi
      o="$o/${got%%|*}$(wc -l <"$d/mk.log" | tr -d ' ')"
    done
  done
  b1=$(ents)
  check "A5 retention: 3 x (SAME / DIFF / NONZERO / NO-VERDICT old GC / NO-VERDICT no count), no --out -> 1 logged mktemp each, 0 new entries in TMPDIR, cwd and the driver dirs" \
    "$o|$b0->$b1" "$(printf '/01/11/11/21/21%.0s' 1 2 3)|$b0->$b0"

  # --- MD-33 (A15): an unreadable --out DIR/raw is refused, never read as empty (ls -A on it fails silently) ---
  mkdir -p "$d/ou/raw/driver"; printf 'RUN1-BYTES\n' >"$d/ou/raw/driver/run.1.txt"; chmod 0300 "$d/ou/raw"
  x='is not readable'; [[ $EUID -ne 0 ]] || x='is not empty (give a new or empty DIR)'   # euid 0 reads a 0300 dir: refused as non-empty
  got=$(spawn -- "$NO" --runs 2 --zero --out "$d/ou" "$dr/z0/driver.js"); chmod 0700 "$d/ou/raw"   # mode restored before any read
  check "MD-33 refused before any spawn: --out DIR whose raw/ is mode 0300 (holding driver/run.1.txt) -> exit 2, 0 spawns, 0 mktemp, 'is not readable', run.1.txt unchanged" \
    "$got|$(wc -l <"$d/mk.log" | tr -d ' ')|$(grep -c -F -x -e "allocation-diff: --out: $d/ou/raw $x" "$d/sp.out" || true)|$(cat "$d/ou/raw/driver/run.1.txt")|$(ls -A "$d/ou" | tr '\n' ' ')" \
    "2|VERDICT NO-VERDICT|0|0|1|RUN1-BYTES|raw "

  # --- MD-39 (ext-audit A13): a --v8-flags flag that loads environment variables or node options from a file ---
  o=""
  for x in --env-file=F --env_file=F --env-file-if-exists=F --experimental-config-file=F --experimental-default-config-file=F; do
    o="$o#$(spawn -- "$NO" "--v8-flags=--expose-gc $x" "$dr/y3/driver.js" "$dr/y5/driver.js" | cut -d'|' -f1,3)|$(grep -c -F -e "allocation-diff: --v8-flags must not set $x: it loads environment variables or node options from a file" "$d/sp.out" || true)"
  done
  check "MD-39 refused before any spawn: --v8-flags --env-file=F / --env_file=F / --env-file-if-exists=F / --experimental-config-file=F / --experimental-default-config-file=F (environment or node options loaded from a file) -> exit 2, 0 spawns" \
    "$o" "#2|0|1#2|0|1#2|0|1#2|0|1#2|0|1"

  # --- MD-42 (ext-audit A15): a --v8-flags flag that loads a module of yours (a prefix match) ---
  o=""
  for x in --loader=F --loader --experimental-loader=F --experimental_loader=F --require-module; do
    o="$o#$(spawn -- "$NO" "--v8-flags=--expose-gc $x" "$dr/y3/driver.js" "$dr/y5/driver.js" | cut -d'|' -f1,3)|$(grep -c -F -e "allocation-diff: --v8-flags must not set $x: it loads a module of yours into the measured process" "$d/sp.out" || true)"
  done
  check "MD-42 refused before any spawn: --v8-flags --loader=F / --loader / --experimental-loader=F / --experimental_loader=F / --require-module (a module of yours; a prefix match) -> exit 2, 0 spawns" \
    "$o" "#2|0|1#2|0|1#2|0|1#2|0|1#2|0|1"

  # --- MD-44 (ext-audit A17): a --v8-flags flag that runs code of yours in place of the driver (a prefix match) ---
  o=""
  for x in --eval=F --eval --print=F --print --print-bytecode; do
    o="$o#$(spawn -- "$NO" "--v8-flags=--expose-gc $x" "$dr/y3/driver.js" "$dr/y5/driver.js" | cut -d'|' -f1,3)|$(grep -c -F -e "allocation-diff: --v8-flags must not set $x: it runs code of yours in the measured process" "$d/sp.out" || true)"
  done
  check "MD-44 refused before any spawn: --v8-flags --eval=F / --eval / --print=F / --print / --print-bytecode (code run instead of the driver; a prefix match) -> exit 2, 0 spawns" \
    "$o" "#2|0|1#2|0|1#2|0|1#2|0|1#2|0|1"

  # --- MD-50 (lib/v8flags.sh): the runtime V8 allowlist, read from this node's --v8-options after --version ---
  o=""
  for x in --snapshot-blob=F --build-snapshot --openssl-config=F --experimental-print-required-tla --trace-osr --turbo-filter=x --noopt; do
    o="$o#$(spawn -- "$NO" --runs 2 --v8-flags "$x" --zero "$dr/z0/driver.js")|$(wc -l <"$d/mk.log" | tr -d ' ')|$(grep -c -F -x -e "$(v8m "$x")" "$d/sp.out" || true)|$(tr '\n' ' ' <"$fk/log")"
  done
  x="$(spawn FAKE_V8O_RC=1 -- "$NO" --out "$d/ov8" "$dr/y3/driver.js" "$dr/y3b/driver.js" | cut -d'|' -f1,3)|$([[ -e "$d/ov8" ]] && echo exists || echo absent)|$(wc -l <"$d/mk.log" | tr -d ' ')|$(grep -c -F -x -e "allocation-diff: cannot run $fk/node --v8-options" "$d/sp.out" || true)"
  check "MD-50 refused after the --v8-options read: --v8-flags --snapshot-blob=F / --build-snapshot / --openssl-config=F / --experimental-print-required-tla / --trace-osr / --turbo-filter=x / --noopt -> exit 2, 2 spawns (--version --v8-options), 0 mktemp, one die line; a failing --v8-options (with --out) -> exit 2 after 2 spawns, no OUT dir, no temp dir" \
    "$o#$x" "$(printf '#2|VERDICT NO-VERDICT|2|0|1|--version --v8-options %.0s' 1 2 3 4 5 6 7)#2|2|absent|0|1"
  x='--expose-gc --no-lazy-feedback-allocation --max-inlined-bytecode-size=30 --allow-natives-syntax'
  check "MD-50 accepted: --v8-flags '$x' --runs 2 --zero -> exit 0 ZERO, 4 spawns: --version, --v8-options, then 2 runs carrying the 4 flags first" \
    "$(spawn -- "$NO" --runs 2 --v8-flags "$x" --zero "$dr/z0/driver.js")|$(sed -n 1,2p "$fk/log" | tr '\n' ' ')|$(sed -n 3,4p "$fk/log" | awk -v p="$x --trace-gc --min-semi-space-size=1 " 'index($0, p) == 1 { n++ } END { print n + 0 }')|$(grep -c -F -e "$x" "$fk/log" || true)" \
    "0|VERDICT ZERO|4|--version --v8-options |2|2"
  # --- Q-ENV: the 4 env vars a node reads at start are unset at the top of this script (the fake exits 7 on any) ---
  check "Q-ENV e2e: NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS set in the environment reach no spawn (SAME, 8 spawns); the head names all four" \
    "$(spawn NODE_OPTIONS=--st-probe NODE_V8_COVERAGE="$d/cov" NODE_COMPILE_CACHE="$d/cc" NODE_REDIRECT_WARNINGS="$d/warn.txt" -- "$NO" --runs 3 "$dr/y3/driver.js" "$dr/y3b/driver.js")|$(has "allocation-diff  node v26.8.2  $fk/node  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)")" \
    "0|VERDICT SAME|8|1"

  # --- R6 (Q-B57-FLAG) / Q-RL-PRETEN: every spelling of a flag that undoes a pinned trace flag, refused before any spawn ---
  o=""
  for x in --stress-concurrent-inlining --stress_concurrent_inlining_attach_code --no-stress-concurrent-inlining; do
    o="$o#$(spawn -- "$NO" --v8-flags "$x" "$dr/y3/driver.js" "$dr/y5/driver.js")|$(wc -l <"$d/mk.log" | tr -d ' ')|$(grep -c -F -x -e "allocation-diff: --v8-flags must not set $x: --stress-concurrent-inlining implies --concurrent-recompilation in V8, which overrides the script's --no-concurrent-recompilation (every spelling of the flag is refused)" "$d/sp.out" || true)"
  done
  check "R6 refused before any spawn: --v8-flags --stress-concurrent-inlining / --stress_concurrent_inlining_attach_code / --no-stress-concurrent-inlining -> exit 2, 0 spawns, 0 mktemp, the die line once" \
    "$o" "$(printf '#2|VERDICT NO-VERDICT|0|0|1%.0s' 1 2 3)"
  o=""
  for x in --allocation-site-pretenuring --allocation_site_pretenuring --no-allocation-site-pretenuring; do
    o="$o#$(spawn -- "$NO" --runs 2 --v8-flags "$x" --zero "$dr/z0/driver.js")|$(wc -l <"$d/mk.log" | tr -d ' ')|$(grep -c -F -x -e "allocation-diff: --v8-flags must not set $x: the script pins --no-allocation-site-pretenuring (a pretenured literal site allocates straight into old space: no young GC, a wrong ZERO)" "$d/sp.out" || true)"
  done
  check "PRETEN refused before any spawn: --v8-flags --allocation-site-pretenuring / --allocation_site_pretenuring / --no-allocation-site-pretenuring -> exit 2, 0 spawns, 0 mktemp, the die line once" \
    "$o" "$(printf '#2|VERDICT NO-VERDICT|0|0|1%.0s' 1 2 3)"
  # R26: env reads an argument with an = as NAME=value; a wrapper at $d/a=b/node would exec the fake (its log counts)
  mkdir -p "$d/a=b"; printf '%s\n' "#!$BASH" "exec $(printf '%q' "$fk/node") \"\$@\"" >"$d/a=b/node"; chmod +x "$d/a=b/node"
  check "R26 refused before any spawn: --node <d>/a=b/node (an = in the resolved path) -> exit 2, 0 spawns, 0 mktemp, 'node binary: an = is not allowed in the resolved path'" \
    "$(spawn -- --node "$d/a=b/node" --runs 2 --zero "$dr/z0/driver.js")|$(wc -l <"$d/mk.log" | tr -d ' ')|$(grep -c -F -x -e "allocation-diff: node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): $d/a=b/node" "$d/sp.out" || true)" \
    "2|VERDICT NO-VERDICT|0|0|1"
  # R8 (Q-B57-C1): the young / old counts never come from `grep -c` (a grep that fails left them empty, read as 0: ZERO).
  # A grep shim first on PATH exits 2 on any -c argument, else runs the real grep
  mkdir -p "$d/sh/gc"
  { printf '#!%s\n' "$BASH"; printf 'for a in "$@"; do if [ "$a" = -c ]; then exit 2; fi; done\n'; printf 'exec %q "$@"\n' "$(command -v grep)"; } >"$d/sh/gc/grep"
  chmod +x "$d/sh/gc/grep"
  check "R8 e2e: a grep shim that fails every -c, first on PATH, --zero on 3 Scavenge -> exit 1 NONZERO, 'young 3 [Scavenge x3], old 0'" \
    "$(spawn PATH="$d/sh/gc:$mk:$PATH" -- "$NO" --runs 3 --zero "$dr/y3/driver.js")|$(has '  driver: run 1 young 3 [Scavenge x3], old 0 in the window; 4 GC line(s) before the fence, 1 after end; young per run 3,3,3')|$(has '  NONZERO -- 3 young GC(s) in the window (every run equal to run 1)')" \
    "1|VERDICT NONZERO|5|1|1"
  # --- Q-ADZ-NC (b100): --zero compares young 0 vs young >= 1 per run; differing counts >= 1 in every run are NONZERO ---
  mkd z311 "$(win "$(rep "$LS" 312)")"; printf '%s\n' "$(win "$(rep "$LS" 311)")" >"$dr/z311/trace.1.txt"
  check "Q-ADZ-NC NONZERO e2e: --zero young 311,312,312 (young in every run, multisets differ) -> exit 1 NONZERO, young per run" \
    "$(spawn -- "$NO" --runs 3 --zero "$dr/z311/driver.js")|$(has '  NONZERO -- young GC(s) in the window in every run (young per run 311,312,312)')|$(has '  driver: run 1 young 311 [Scavenge x311], old 0 in the window; 312 GC line(s) before the fence, 1 after end; young per run 311,312,312')" \
    "1|VERDICT NONZERO|5|1|1"
  mkd z001 "$(cat "$dr/z0/trace.txt")"; cp "$dr/y1/trace.txt" "$dr/z001/trace.3.txt"
  mkd z100 "$(cat "$dr/z0/trace.txt")"; cp "$dr/y1/trace.txt" "$dr/z100/trace.1.txt"
  check "Q-ADZ-NC null control e2e: --zero young 0,0,1 -> exit 2 naming run 3; young 1,0,0 -> exit 2 naming run 2 (the first)" \
    "$(spawn -- "$NO" --runs 3 --zero "$dr/z001/driver.js")|$(has '  NO-VERDICT -- driver: null control: run 3 differs from run 1 (--zero: run 1 young 0 | run 3 young 1)')#$(spawn -- "$NO" --runs 3 --zero "$dr/z100/driver.js")|$(has '  NO-VERDICT -- driver: null control: run 2 differs from run 1 (--zero: run 1 young 1 | run 2 young 0)')" \
    "2|VERDICT NO-VERDICT|5|1#2|VERDICT NO-VERDICT|5|1"
  # --- Q-B123-GCSET (a): one trailing ` (interleaved)` dropped only after Scavenge / Minor Mark-Sweep (V8 12.4 / 13.6;
  # LIS = node v22.23.5 --trace-gc, .handoff/b123/u0/gc.v22.run1.out line 4, verbatim) ---
  LIS='[17005:0x7a0980c000]       17 ms: Scavenge (interleaved) 3.8 (6.6) -> 3.8 (6.6) MB, pooled: 0 MB, 0.17 / 0.00 ms  (average mu = 1.000, current mu = 1.000) external memory pressure; '
  LIMS=${LIS/ ms: Scavenge (interleaved) / ms: Minor Mark-Sweep (interleaved) }
  check "IL1 records: v22 Scavenge (interleaved) x3 in the window, one before start -> 3x 'Y Scavenge' (the young base kind), counted in g" \
    "$(rec "$LIS"$'\n'"$(win "$(rep "$LIS" 3)")")" "Y Scavenge;Y Scavenge;Y Scavenge;G 5 1 0;"
  check "IL2 records: Minor Mark-Sweep (interleaved) in the window -> 'Y Minor Mark-Sweep'" \
    "$(rec "$(win "$LIMS")")" "Y Minor Mark-Sweep;G 2 1 0;"
  check "IL3 records: Mark-Compact (interleaved), Incremental Mark-Compact (interleaved) in the window -> X unknown GC kind (old kinds never drop it)" \
    "$(rec "$(win "${LMC/ ms: Mark-Compact / ms: Mark-Compact (interleaved) }")")#$(rec "$(win "${L2/ ms: Incremental Mark-Compact / ms: Incremental Mark-Compact (interleaved) }")")" \
    "X unknown GC kind 'Mark-Compact (interleaved)' in the window;G 2 1 0;#X unknown GC kind 'Incremental Mark-Compact (interleaved)' in the window;G 2 1 0;"
  check "IL4 records: Scavenge (interleaved) (during sweeping), Scavenge (during sweeping) (interleaved) in the window -> X unknown GC kind, named after the one drop (at most one suffix)" \
    "$(rec "$(win "${LIS/ (interleaved) / (interleaved) (during sweeping) }")")#$(rec "$(win "${LIS/ (interleaved) / (during sweeping) (interleaved) }")")" \
    "X unknown GC kind 'Scavenge (interleaved)' in the window;G 2 1 0;#X unknown GC kind 'Scavenge (during sweeping) (interleaved)' in the window;G 2 1 0;"
  check "IL5 records: Minor (interleaved) Mark-Sweep in the window -> X unknown GC kind (only a TRAILING ' (interleaved)' drops)" \
    "$(rec "$(win "${LIS/ ms: Scavenge (interleaved) / ms: Minor (interleaved) Mark-Sweep }")")" \
    "X unknown GC kind 'Minor (interleaved) Mark-Sweep' in the window;G 2 1 0;"

  # --- S1-DELTA (PLAN-s1-delta D3-D5, A1-A3): a = the grammar lines after gcn (G g p a), the fd-3 line "<count> <delta>"
  # and the judge's c > g arm (d = c - g accepted when d <= delta and d <= a; NV a tie). B6: g 6, p 1, young 3, a 0 ---
  local B6 NT
  B6="$LS"$'\n'"$LS"$'\n'"$S start"$'\n'"$(rep "$LS" 3)"$'\n'"$S end"$'\n'"$LS"$'\n'"$S gcn"
  s1d() { local t=$B6; if [[ -n "${3:-}" ]]; then t="$t"$'\n'"$3"; fi; mkd "$1" "$t"; if [[ -n "$2" ]]; then cnt "$1" "$2"; fi; }   # NAME COUNT ('' = the fake's "<n> 0") [LINES AFTER gcn]
  z3() { spawn -- "$NO" --runs 3 --zero "$dr/$1/driver.js"; }
  nt() { grep -c -e ' guard count [0-9]* = trace ' "$d/sp.out" || true; }   # the D5 note lines
  sl() { grep -e '^  \(before\|after\|driver\): ' "$d/sp.out" | sed -e 's/ young 3 \[Scavenge x3\], old 0 in the window; 6 GC line(s) before the fence, 1 after end; young per run 3,3,3$/ <counts>/' | tr '\n' '/'; }
  NT='  driver: run 1 young 3 [Scavenge x3], old 0 in the window; 6 GC line(s) before the fence, 1 after end; young per run 3,3,3'
  check "S1-1 records (D3): after gcn a Scavenge -> a 1; Mark-Compact, Minor Mark-Sweep, Foo and a Scavenge head + Mark-Compact tail (each matches the grammar) -> a 4; never a Y / O / X record, g and p unchanged" \
    "$(rec "$B6"$'\n'"$LS")#$(rec "$B6"$'\n'"$LMC"$'\n'"$LMM"$'\n'"$LFOO"$'\n'"${H1} MB, pooled${T2}")" \
    "Y Scavenge;Y Scavenge;Y Scavenge;G 6 1 1;#Y Scavenge;Y Scavenge;Y Scavenge;G 6 1 4;"
  check "S1-2 records (D3): after gcn '[1:0xzz] junk', a Scavenge line + x, x + a Scavenge line, @@LITE-MARK op 7 / end -> a 0, no X; a 2nd gcn after 1 Scavenge -> X 'given twice', a 2" \
    "$(rec "$B6"$'\n'"[1:0xzz] junk"$'\n'"${LS}x"$'\n'"x$LS"$'\n'"$S op 7"$'\n'"$S end")#$(rec "$B6"$'\n'"$LS"$'\n'"$S gcn"$'\n'"$LS")" \
    "Y Scavenge;Y Scavenge;Y Scavenge;G 6 1 0;#Y Scavenge;Y Scavenge;Y Scavenge;X @@LITE-MARK gcn given twice;G 6 1 2;"
  s1d s1a '' "$LS"; printf '7 1\n' >"$dr/s1a/count.1"
  check "S1-3 A1 e2e (H2-inj): --zero, run 1 count '7 1' (g 6, a 1), runs 2-3 '6 0' -> no NO-VERDICT (exit 1 NONZERO), counts unchanged, one D5 note right after the counts line" \
    "$(z3 s1a)|$(has "$NT")|$(nt)|$(awk 'f { print; exit } /^  driver: run 1 young /{ f = 1 }' "$d/sp.out")|$(grep -c NO-VERDICT "$d/sp.out" || true)" \
    "1|VERDICT NONZERO|5|1|1|  driver: run 1 guard count 7 = trace 6 + 1 GC line after the exit fence (window 1)|0"
  s1d s1b '8 2\n' "$LS"$'\n'"$LS"; s1d s1c '7 1\n' "$LMC"
  check "S1-4 A1 e2e: '8 2' (a 2) in every run -> one note per run (3), plural 'lines'; '7 1' with a Mark-Compact after gcn (a 1) -> accepted (3 notes), no old-generation reason" \
    "$(z3 s1b)|$(grep -e ' guard count ' "$d/sp.out" | tr '\n' '/')#$(z3 s1c)|$(nt)|$(grep -c 'old-generation' "$d/sp.out" || true)" \
    "1|VERDICT NONZERO|5|  driver: run 1 guard count 8 = trace 6 + 2 GC lines after the exit fence (window 2)/  driver: run 2 guard count 8 = trace 6 + 2 GC lines after the exit fence (window 2)/  driver: run 3 guard count 8 = trace 6 + 2 GC lines after the exit fence (window 2)/#1|VERDICT NONZERO|5|3|0"
  s1d s1h '7 0\n' "$LS"
  check "S1-5 A2 e2e (H1-inj; LOSS + replay is the same input): '7 0', a 1 -> the HEAD text 'trace lost 1 GC line in run 1 (guard count 7, trace 6)', no note" \
    "$(z3 s1h)|$(has '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6)')|$(nt)" "2|VERDICT NO-VERDICT|5|1|0"
  s1d s1l '7 1\n'; s1d s1m '8 2\n' "$LS"
  check "S1-6 A2 e2e (LOSS): '7 1', a 0 -> '... (guard count 7, trace 6, window 1, after the fence 0)'; '8 2', a 1 -> '... window 2, after the fence 1)'" \
    "$(z3 s1l)|$(has '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6, window 1, after the fence 0)')#$(z3 s1m)|$(has '  NO-VERDICT -- driver: trace lost 2 GC lines in run 1 (guard count 8, trace 6, window 2, after the fence 1)')" \
    "2|VERDICT NO-VERDICT|5|1#2|VERDICT NO-VERDICT|5|1"
  s1d s1w '8 1\n' "$LS"$'\n'"$LS"
  check "S1-7 A2 e2e: '8 1', a 2 (d 2 > delta 1) -> '... (guard count 8, trace 6, window 1, after the fence 2)'" \
    "$(z3 s1w)|$(has '  NO-VERDICT -- driver: trace lost 2 GC lines in run 1 (guard count 8, trace 6, window 1, after the fence 2)')" "2|VERDICT NO-VERDICT|5|1"
  s1d s1p0 '5 0\n' "$LS"; s1d s1p1 '5 1\n' "$LS"; s1d s1pn '5 NV\n' "$LS"
  o=""; for x in s1p0 s1p1 s1pn; do o="$o#$(z3 "$x")|$(has '  NO-VERDICT -- driver: 1 GC line in run 1 the guard did not count (guard count 5, trace 6)')"; done
  check "S1-8 A2 / A5 e2e (phantom, c < g): '5 0', '5 1', '5 NV' (a 1) -> each the HEAD text '1 GC line in run 1 the guard did not count (guard count 5, trace 6)'" \
    "$o" "$(printf '#2|VERDICT NO-VERDICT|5|1%.0s' 1 2 3)"
  s1d s1c0 '6 0\n' "$LS"$'\n'"$LS"; s1d s1cn '6 NV\n' "$LS"; s1d s1c3 '6 3\n'
  o=""; for x in s1c0 s1cn s1c3; do o="$o#$(z3 "$x")|$(has "$NT")|$(nt)"; done
  check "S1-9 A2 / A3 / A5 e2e (c == g): '6 0' a 2 (AC-inj), '6 NV' a 1, '6 3' a 0 -> each CLEAN (exit 1 NONZERO, counts unchanged, no note)" \
    "$o" "$(printf '#1|VERDICT NONZERO|5|1|0%.0s' 1 2 3)"
  s1d s1n1 '7 NV\n' "$LS"; s1d s1n3 '9 NV\n' "$LS"$'\n'"$LS"$'\n'"$LS"
  check "S1-10 A3 e2e (tie): '7 NV', a 1 -> 'trace lost 1 GC line in run 1 (guard count 7, trace 6, window match a tie)'; '9 NV', a 3 -> '3 GC lines ...'" \
    "$(z3 s1n1)|$(has '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6, window match a tie)')|$(nt)#$(z3 s1n3)|$(has '  NO-VERDICT -- driver: trace lost 3 GC lines in run 1 (guard count 9, trace 6, window match a tie)')" \
    "2|VERDICT NO-VERDICT|5|1|0#2|VERDICT NO-VERDICT|5|1"
  s1d s1o '7\n' "$LS"
  check "S1-11 A3 e2e (old format): a one-field '7' count file, a 1 -> 'no guard count in run 1' (never delta 0)" \
    "$(z3 s1o)|$(has '  NO-VERDICT -- driver: no guard count in run 1')" "2|VERDICT NO-VERDICT|5|1"
  s1d s1j '7 1\n' "[1:0xzz] junk"$'\n'"${LS}x"
  check "S1-12 A3 e2e: '7 1' with '[1:0xzz] junk' and a Scavenge line + x after gcn (a 0) -> refused '... window 1, after the fence 0)', no unparseable reason" \
    "$(z3 s1j)|$(has '  NO-VERDICT -- driver: trace lost 1 GC line in run 1 (guard count 7, trace 6, window 1, after the fence 0)')|$(grep -c unparseable "$d/sp.out" || true)" "2|VERDICT NO-VERDICT|5|1|0"
  mkd s1q "$S start"$'\n'"$(rep "$LS" 3)"$'\n'"$S end"$'\n'"$S gcn"$'\n'"$LS"; cnt s1q '4 1\n'
  check "S1-13 D4 order e2e: p = 0 (g 3) with '4 1' and a 1 -> the p reason, no note" \
    "$(z3 s1q)|$(has "  NO-VERDICT -- driver: no GC line between @@LITE-MARK end and the tool's exit fence in run 1")|$(nt)" "2|VERDICT NO-VERDICT|5|1|0"
  s1d s1k ''; printf '%s\n' "$B6"$'\n'"$LS" >"$dr/s1k/trace.2.txt"; printf '7 1\n' >"$dr/s1k/count.2"
  s1d s1k2 '' "$LS"; printf '%s\n' "$B6" >"$dr/s1k2/trace.2.txt"; printf '7 1\n' >"$dr/s1k2/count.2"
  check "S1-14 e2e run k only: count.2 '7 1' + run 2's trace with 1 line after gcn (runs 1, 3 '6 0', a 0) -> accepted, one note naming run 2; a 1 in runs 1, 3 and a 0 in run 2 -> refused naming run 2" \
    "$(z3 s1k)|$(grep -e ' guard count ' "$d/sp.out" | tr '\n' '/')#$(z3 s1k2)|$(has '  NO-VERDICT -- driver: trace lost 1 GC line in run 2 (guard count 7, trace 6, window 1, after the fence 0)')" \
    "1|VERDICT NONZERO|5|  driver: run 2 guard count 7 = trace 6 + 1 GC line after the exit fence (window 1)/#2|VERDICT NO-VERDICT|5|1"
  s1d s1p ''; s1d s1da '' "$LS"; printf '7 1\n' >"$dr/s1da/count.1"
  check "S1-15 e2e diff mode, the delta on the AFTER side: run 1 '7 1' (a 1) -> SAME, the note after the after counts line; after '7 1' with a 0 -> 'NO-VERDICT -- after: ... window 1, after the fence 0)'" \
    "$(spawn -- "$NO" --runs 3 "$dr/s1p/driver.js" "$dr/s1da/driver.js")|$(sl)#$(spawn -- "$NO" --runs 3 "$dr/s1p/driver.js" "$dr/s1l/driver.js")|$(has '  NO-VERDICT -- after: trace lost 1 GC line in run 1 (guard count 7, trace 6, window 1, after the fence 0)')" \
    "0|VERDICT SAME|8|  before: run 1 <counts>/  after: run 1 <counts>/  after: run 1 guard count 7 = trace 6 + 1 GC line after the exit fence (window 1)/#2|VERDICT NO-VERDICT|8|1"
  check "S1-16 e2e diff mode, the delta on the BEFORE side: run 1 '7 1' (a 1) -> SAME, the note after the before counts line; before '7 1' with a 0 -> 'NO-VERDICT -- before: ... window 1, after the fence 0)'" \
    "$(spawn -- "$NO" --runs 3 "$dr/s1da/driver.js" "$dr/s1p/driver.js")|$(sl)#$(spawn -- "$NO" --runs 3 "$dr/s1l/driver.js" "$dr/s1p/driver.js")|$(has '  NO-VERDICT -- before: trace lost 1 GC line in run 1 (guard count 7, trace 6, window 1, after the fence 0)')" \
    "0|VERDICT SAME|8|  before: run 1 <counts>/  before: run 1 guard count 7 = trace 6 + 1 GC line after the exit fence (window 1)/  after: run 1 <counts>/#2|VERDICT NO-VERDICT|8|1"

  # --- AB1-AB6: --ablate (PLAN-l3-v3 G1, ADDENDA A8-A11). $ab/node answers a LAST argument --v8-options from $ab/list with the
  # flags before it applied (--inert: taken, no effect; --opt and --turbofan: one variable), through the filter $AB_DO when its
  # argv is $AB_ON, and logs that read in the fake's log; it execs the fake for all else. Base legs = the odd runs of a driver dir ---
  local ab="$d/ab" ON="" DO="" MI=--max-inlined-bytecode-size LZ=--no-lazy-feedback-allocation Y="$dr/y3/driver.js" r h lb la
  local TR='--trace-gc --min-semi-space-size=1 --max-semi-space-size=1 --no-concurrent-recompilation --no-allocation-site-pretenuring'
  mkdir -p "$ab"
  { printf '  --%s (x)\n        type: %s\n' opt-x 'bool  default: --opt-x' inert 'bool  default: --inert' turbofan 'bool  default: --turbofan' \
      under_flag 'bool  default: --under_flag' ma-be 'maybe_bool  default: --ma-be=unset' nodef int u32 'uint  default: --u32=5' seed 'uint64  default: --seed=0' sz 'size_t  default: --sz=0'
    "$fk/node" --v8-options; } >"$ab/list"
  { printf '#!%s\nL=%q\nF=%q\n' "$BASH" "$ab/list" "$fk"; cat <<'AB_NODE'
case "$*" in *--v8-options) ;; *) exec "$F/node" "$@" ;; esac
printf '%s\n' "$*" >>"$F/log"
awk -v a="$*" '
function key(x) { gsub(/_/, "-", x); return x == "opt" ? "turbofan" : x }
BEGIN { n = split(a, A, " ")
  for (i = 1; i < n; i++) { k = A[i]; v = ""; e = index(k, "="); if (e) { v = substr(k, e); k = substr(k, 1, e - 1) }
    p = "--"; if (sub(/^--no[-_]/, "", k)) p = "--no-"; sub(/^--/, "", k); k = key(k); P[k] = p; V[k] = v }
  delete P["inert"] }
/^  --/ { r = substr($1, 3); k = key(r) }
/ default: / && (k in P) { sub(/default: .*/, "default: " P[k] r V[k]) }
{ print }' "$L" | if [ "$*" = "${AB_ON:-}" ]; then eval "$AB_DO"; else cat; fi
AB_NODE
  } >"$ab/node"
  chmod +x "$ab/node"
  abd() { local n=$1 k=0 y; shift; mkd "$n" ""; for y in "$@"; do k=$((k + 1)); win "$(rep "$LS" "$y")" >"$dr/$n/trace.$k.txt"; echo >>"$dr/$n/trace.$k.txt"; done; }   # NAME YOUNG-OF-RUN-1 2 ..
  left() { ls -A "$d/tmp" | wc -l | tr -d ' '; }
  aba() { # DIR args...: an accepted run -> "<spawn's line>|<entries left in TMPDIR>|<the report from line 3 on, / per newline>"
    local n=$1; shift
    printf '%s|%s|%s' "$(spawn -- --node "$ab/node" "$@" "$dr/$n/driver.js")" "$(left)" "$(sed -e 1,2d -e "s/$TR/T/" "$d/sp.out" | tr '\n' '/')"
  }
  argvs() { sed -E -e "s#$d/tmp/allocation-diff\\.[A-Za-z0-9]{6}/gcn\\.cjs#G#" -e "s/$TR/T/" "$fk/log" | tr '\n' '/'; }
  cl() { printf '  %s: run 1 young %s, old 0 in the window; %s GC line(s) before the fence, 1 after end; young per run %s/' "$@"; }
  abr() { # SPAWNS TEXT args...: refused = exit 2, SPAWNS spawns, 0 mktemp, no --out tree, TMPDIR empty, all output = the die line TEXT (a pattern)
    local s=$1 t=$2 g y; shift 2; c=$((c + 1))   # + the verdict line; a miss is added to o
    g="$(spawn AB_ON="$ON" AB_DO="$DO" -- --node "$ab/node" --runs 2 --out "$d/abo" "$@")|$(wc -l <"$d/mk.log" | tr -d ' ')|$(left)|$([[ ! -e "$d/abo" ]] || echo tree)"
    y=$(cat "$d/sp.out"); y=${y//"$ab"/AB}; rm -rf "$d/abo"
    [[ "$g" == "2|VERDICT NO-VERDICT|$s|0|0|" && "$y" == "allocation-diff: "$t$'\n'"VERDICT NO-VERDICT" ]] || o="$o [$*: $g $y]"
  }
  abd abzn 0 3 0 3; abd abnz 3 0 3 0 3 0; abd abs 3 4 3 5; abd abzz 0 0 0 0; abd abfa 3 0 3 3; abd abfb 0 3 3 3; abd abf2 0 0 3 3; abd abrc 3 3 3 3
  printf '%s\n' "$LS" >>"$dr/abs/trace.2.txt"; echo 6 1 >"$dr/abs/count.2"; printf '%s\n' "$LS" >>"$dr/abzz/trace.1.txt"; echo 2 1 >"$dr/abzz/count.1"
  echo 3 >"$dr/abrc/rc.1"; echo 4 >"$dr/abrc/rc.4"
  h='mode    ablate  runs 2  v8 flags T/ablate  --no-opt  (node default: --opt)//'
  lb='T --require G ./driver.js/'; la='T --no-opt --require G ./driver.js/'; r='--version/--v8-options/--no-opt --v8-options/'
  check "AB1 DIFF e2e: --ablate --no-opt, base 0,0 / ablated 3,3 -> exit 1, 7 spawns, the head names FLAG and its default; NONZERO -> ZERO at --runs 3 (9 spawns); FLAG on the ablated legs only, right before --require" \
    "$(aba abzn --runs 2 --ablate --no-opt)|$(argvs)#$(aba abnz --runs 3 --ablate=--no-opt)|$(argvs)" \
    "1|VERDICT DIFF|7|0|$h$(cl base 0 1 0,0)$(cl ablated '3 [Scavenge x3]' 4 3,3)  DIFF -- ablation changed the window: base ZERO -> ablated NONZERO//VERDICT DIFF/|$r$lb$la$lb$la#1|VERDICT DIFF|9|0|${h/runs 2/runs 3}$(cl base '3 [Scavenge x3]' 4 3,3,3)$(cl ablated 0 1 0,0,0)  DIFF -- ablation changed the window: base NONZERO -> ablated ZERO//VERDICT DIFF/|$r$lb$la$lb$la$lb$la"
  x='  SAME -- ablation did not change the zero / non-zero class (base'
  check "AB2 SAME e2e: base 3,3 / ablated 4,5 (another multiset; ablated run 1 '6 1' over 5 trace lines: its own note) and 0,0 / 0,0 (base run 1 '2 1' over 1: its own note) -> rc 0, the counts REPORTED" \
    "$(aba abs --runs 2 --ablate --no-opt)#$(aba abzz --runs 2 --ablate --no-opt)" \
    "0|VERDICT SAME|7|0|$h$(cl base '3 [Scavenge x3]' 4 3,3)$(cl ablated '4 [Scavenge x4]' 5 4,5)  ablated: run 1 guard count 6 = trace 5 + 1 GC line after the exit fence (window 1)/$x 3 | ablated 4, counts REPORTED)//VERDICT SAME/#0|VERDICT SAME|7|0|$h$(cl base 0 1 0,0)  base: run 1 guard count 2 = trace 1 + 1 GC line after the exit fence (window 1)/$(cl ablated 0 1 0,0)$x 0 | ablated 0, counts REPORTED)//VERDICT SAME/"
  x='null control: run 2 differs from run 1 (--zero: run 1 young 0 | run 2 young 3)/'; o=""; r='2|VERDICT NO-VERDICT|7|0|'
  for l in abfa abfb abf2 abrc; do o="$o#$(aba "$l" --runs 2 --ablate --no-opt | sed 's#//.*per run [0-9],[-0-9]/#//#')"; done
  check "AB3 NO-VERDICT e2e: young 0 then 3 on the ablated leg, on the base leg, on both -> exit 2, one null-control line per failing leg, naming it; driver exits 3 (base run 1) and 4 (ablated run 2): each leg names its own" \
    "$o" "#$r$h  NO-VERDICT -- ablated: $x/VERDICT NO-VERDICT/#$r$h  NO-VERDICT -- base: $x/VERDICT NO-VERDICT/#$r$h  NO-VERDICT -- base: $x  NO-VERDICT -- ablated: $x/VERDICT NO-VERDICT/#$r$h  NO-VERDICT -- base: driver exited 3 in run 1/  NO-VERDICT -- ablated: driver exited 4 in run 2//VERDICT NO-VERDICT/"

  c=0; o=""; x='--ablate takes exactly one DRIVER, got'
  abr 0 '--ablate and --zero cannot be combined (see --help)' --zero --ablate --no-opt "$Y"
  abr 0 "$x 0 (see --help)" --ablate --no-opt; abr 0 "$x 2 (see --help)" --ablate --no-opt "$Y" "$Y"; abr 0 "DRIVER not found (or not a readable file): $dr/none" --ablate --no-opt "$dr/none"
  abr 0 '--ablate given twice' --ablate --no-opt --ablate=--no-opt "$Y"; abr 0 '--ablate needs a non-empty value' --ablate= "$Y"
  for x in no-opt -r --1 '--no-opt --no-x'; do abr 0 "--ablate takes one flag (-- and a letter, no blank), got '$x'" --ablate "$x" "$Y"; done
  for x in $'--no-opt\nVERDICT SAME' $'--no-opt\r'; do abr 0 '--ablate: a newline or a CR is not allowed (it would forge report lines)' --ablate "$x" "$Y"; done
  for x in '--no-trace_gc|the script sets' '--stress-concurrent-inlining|--stress-concurrent-inlining implies' '--max-semi-space-size=4|the script fixes' \
    '--no-allocation-site-pretenuring|the script pins' '--predictable-gc-schedule|it forces' '--require=F|it loads a module' '--env-file=F|it loads environment' '--print-bytecode|it runs code'; do
    abr 0 "--ablate must not set ${x%%|*}: ${x#*|} *" --ablate "${x%%|*}" "$Y"
  done
  for x in '--no-opt|--opt' '--opt|--no-opt' "$LZ|--lazy_feedback_allocation" "--no_lazy-feedback-allocation|$LZ" "$MI=0|$MI=460" "--no-opt|--expose-gc --opt"; do
    abr 0 "--ablate ${x%%|*}: --v8-flags already sets ${x##*[| ]} (one flag cannot be both pinned and ablated)" --v8-flags "${x#*|}" --ablate "${x%%|*}" "$Y"
  done
  check "AB4 --ablate refused before any spawn, each with its text: with --zero, 0 / 2 DRIVERs, a missing one, twice, empty, no --, a blank, a newline, a CR (FLAG never echoed), each refused kind, a name --v8-flags sets (either polarity, _, =N, 2nd token)" \
    "$c$o" 26

  c=0; o=""; x='--ablate takes --no-<bool> or --<integer flag>=N (got'
  for l in 4294967756 2147483648 -2147483649 0460 z; do abr 2 "$x $MI=$l, default $MI=460)" --ablate "$MI=$l" "$Y"; done   # 2^32 + 460 wraps to the default
  for l in --u32=4294967296,--u32=5 --u32=-1,--u32=5 --seed=9223372036854775808,--seed=0 --expose-gc,--no-expose-gc --no-ma-be,--ma-be=unset; do
    abr 2 "$x ${l%,*}, default ${l#*,})" --ablate "${l%,*}" "$Y"
  done
  for l in --no-expose-gc,--no-expose-gc --opt,--opt "$MI=460,$MI=460" --under-flag,--under_flag; do abr 2 "--ablate ${l%,*} is a no-op on this node (default: ${l#*,})" --ablate "${l%,*}" "$Y"; done
  abr 2 '--ablate --nodef=3: this node lists no default for --nodef in --v8-options' --ablate --nodef=3 "$Y"
  for l in --turbo-filter=f --no-trace-osr --no-nope "--no-${MI#--}"; do x=$(v8m "$l"); x=${x#*: }; abr 2 "${x/--v8-flags/--ablate}" --ablate "$l" "$Y"; done
  x='has no effect on this node: --v8-options shows'
  abr 3 "--ablate --no-inert $x --inert with it" --ablate --no-inert "$Y"
  abr 4 "--ablate --no-inert $x --inert with and without it" --v8-flags "$LZ" --ablate --no-inert "$Y"
  abr 4 "--ablate --no-turbofan $x --no-turbofan with and without it" --v8-flags --no-opt --ablate --no-turbofan "$Y"
  ON="$MI=100 --v8-options"; DO='sed s/=100/=50/'; abr 3 "--ablate $MI=100 $x $MI=50 with it" --ablate "$MI=100" "$Y"
  ON="$LZ --v8-options"; DO='sed s/default:.*r_f/default:\ --no-under-f/'; abr 4 "--ablate --no-under-flag $x --no-under_flag with and without it" --v8-flags "$LZ" --ablate --no-under-flag "$Y"
  for l in 'cat; exit 9|cannot run @' 'cat >/dev/null|@ printed nothing' 'echo x|@ lists no V8 flag' "grep -v -e '-opt\$'|@ lists no default for --opt"; do
    DO=${l%|*}; x=${l##*|}
    ON='--no-opt --v8-options'; abr 3 "${x/@/AB/node $ON}" --ablate --no-opt "$Y"
    ON="$LZ --v8-options"; abr 4 "${x/@/AB/node $ON}" --v8-flags "$LZ" --ablate --no-opt "$Y"
  done
  for l in "$MI=2147483647,$MI=460" "$MI=-2147483648,$MI=460" --sz=9223372036854775807,--sz=0 --u32=4294967295,--u32=5 --seed=9223372036854775807,--seed=0 --no_under-flag,--under_flag; do
    o="$o#$(spawn -- --node "$ab/node" --runs 2 --ablate "${l%,*}" "$Y")|$(wc -l <"$d/mk.log" | tr -d ' ')|$(left)|$(has "ablate  ${l%,*}  (node default: ${l#*,})")"
  done
  check "AB5 --ablate judged on this node's --v8-options, 0 mktemp: 2 spawns: N out of the type's range, not canonical, another form, a no-op, no default, not allowed; 3 (4 with --v8-flags): the read with FLAG shows no effect, an alias, or fails; N at the bound runs" \
    "$c$o" "32$(printf '#0|VERDICT SAME|7|1|0|1%.0s' 1 2 3 4 5 6)"

  c=0; o=""; abr 2 "$(v8m --trace-osr | sed 's/^allocation-diff: //')" --v8-flags --trace-osr --ablate --no-nope "$Y"
  x="--expose-gc $LZ"
  check "AB6 --ablate $MI=0 with 2 --v8-flags tokens and --out -> 8 spawns, the tokens then FLAG in the read and on the ablated legs; raw/base, raw/ablated; a refused --v8-flags token keeps its text" \
    "$c$o#$(aba abzn --runs 2 --v8-flags "$x" --out "$d/abk" --ablate "$MI=0")|$(argvs)|$(cd "$d/abk" && find . -name '*.txt' | sort | tr '\n' ' ')|$(cmp "$d/abk/raw/base/run.2.txt" "$dr/abzn/trace.3.txt" && cmp "$d/abk/raw/ablated/run.1.txt" "$dr/abzn/trace.2.txt" && cmp "$d/abk/report.txt" "$d/sp.out" && echo same)" \
    "1#1|VERDICT DIFF|8|0|mode    ablate  runs 2  v8 flags $x T/ablate  $MI=0  (node default: $MI=460)/out     $d/abk//$(cl base 0 1 0,0)$(cl ablated '3 [Scavenge x3]' 4 3,3)  DIFF -- ablation changed the window: base ZERO -> ablated NONZERO//VERDICT DIFF/|--version/--v8-options/$x $MI=0 --v8-options/$x --v8-options/$x $lb$x T $MI=0 --require G ./driver.js/$x $lb$x T $MI=0 --require G ./driver.js/|./raw/ablated/run.1.txt ./raw/ablated/run.2.txt ./raw/base/run.1.txt ./raw/base/run.2.txt ./report.txt |same"

  # --- D8-*: --d8 (PLAN-l11-g1a-v2). $dd/<v>/d8 is a fake d8 (bash) beside a v8_build_config.json. It logs "d8 <argv>" (a
  # newline as a space) in the fake node's log: spawn()'s last field counts every engine spawn, `grep -c '^d8 '` the d8 ones.
  # `--allow-natives-syntax -e SRC` prints the identity line of d8 15.7.37 when SRC + a newline is cmp-equal to pcid_js()
  # (FAKE_REF: to that file), else bad-src; FAKE_ID gives a wrong answer. `--help` prints an --isolate row above `Options:`
  # and 7 rows of d8 15.7.37 below it, verbatim; FAKE_HELP gives a broken listing. `.. ./<driver> <T>/fence.js` is a run: it
  # appends "<fq> <fd3> <fence>" to the fake node's req (fq: ok = the fence is cmp-equal to fence_js() and no gcn.cjs is beside
  # it, else bad / gcn.cjs and exit 97), exits 7 before that if a NODE_* variable reached it, prints d8's 88-byte developer-only line on
  # stderr and cats ./trace.<n>.txt or ./trace.txt (n = its run count in that driver dir); then, as --dump-counters does, the
  # ScavengeMain c: and t: lines and the ScavengeRoots c: line, with ./count or the number of Scavenge lines of that trace (0 or ./nocount: no line);
  # then ./tail.txt; exits ./rc or 0. Any other argv exits 98 ---
  local dd="$d/d8" PC='{"is_debug": false, "pointer_compression": true, "pointer_compression_shared_cage": true}' LF=$'\n' CR=$'\r' D8K C1
  local -a w=()
  pcid_js >"$d/pcid.ref"; fence_js >"$d/fence.ref"; mkdir -p "$dd/fake" "$dd/ok/sub" "$dd/dir/v8_build_config.json" "$d/cwd/-"
  { printf '#!%s\nL=%q\nREF=%q\nFREF=%q\n' "$BASH" "$fk/log" "$d/pcid.ref" "$d/fence.ref"; cat <<'FAKE_D8'
a="$*"; a=${a//$'\n'/ }; printf 'd8 %s\n' "$a" >>"$L"
echo 'VERDICT SAME' >&2   # stderr is never printed
I='PCID 15.7.37 1 0 1 0 0 CTL 0 1'
case "$#,$1,${2:-}" in
  3,--allow-natives-syntax,-e)
    if ! printf '%s\n' "$3" | cmp -s - "${FAKE_REF:-$REF}"; then echo bad-src; exit; fi
    case "${FAKE_ID:-}" in
      32) echo 'PCID 15.7.37 1 1 1 1 1 CTL 0 1' ;; arr) echo 'PCID 15.7.37 0 0 0 0 0 CTL 0 1' ;;
      ctl) echo 'PCID 15.7.37 1 0 1 0 0 CTL 1 1' ;; ver) echo 'PCID 15.7.37-rc 1 0 1 0 0 CTL 0 1' ;;
      two) echo "$I"; echo "$I" ;; empty2) echo "$I"; echo ;; open) printf %s "$I" ;;
      nul) printf 'PCID 15.7.37\000 1 0 1 0 0 CTL 0 1\n' ;; rc) echo "$I"; exit 1 ;; *) echo "$I" ;;
    esac ;;
  1,--help,)
    printf '%s\n' '  --isolate (x)' '        type: bool'
    if [ "${FAKE_HELP:-}" != none ]; then echo Options:; fi
    if [ "${FAKE_HELP:-}" = empty ]; then exit; fi
    printf '%s\n' '  --turbo-filter (optimization filter for TurboFan compiler)' '        type: string  default: --turbo-filter="*"' \
      '  --max-inlined-bytecode-size (maximum size of bytecode for a single inlining)' '        type: int  default: --max-inlined-bytecode-size=460' \
      '  --trace-osr (trace on-stack replacement (developer-only))' '        type: bool  default: --no-trace-osr' \
      '  --trace-gc (print one trace line following each garbage collection (developer-only))' '        type: bool  default: --no-trace-gc' \
      '  --expose-gc (expose gc extension)' '        type: bool  default: --no-expose-gc' \
      '  --allow-natives-syntax (allow natives syntax)' '        type: bool  default: --no-allow-natives-syntax' \
      '  --minor-ms (perform young generation mark sweep GCs (experimental))' '        type: bool  default: --no-minor-ms'
    if [ "${FAKE_HELP:-}" = two ]; then echo Options:; fi
    if [ "${FAKE_HELP:-}" = rc ]; then exit 1; fi ;;
  *)
    f=""; for x in "$@"; do p=$f; f=$x; done
    case "$p $f" in ./*' /'*/fence.js) ;; *) exit 98 ;; esac
    if [ -n "${NODE_OPTIONS+x}${NODE_V8_COVERAGE+x}${NODE_COMPILE_CACHE+x}${NODE_REDIRECT_WARNINGS+x}" ]; then exit 7; fi
    k="${L%/*}/$(basename "$PWD").n"; n=$(( $(cat "$k" 2>/dev/null || echo 0) + 1 )); echo "$n" >"$k"
    if [ -e "${f%/*}/gcn.cjs" ]; then fq=gcn.cjs; elif cmp -s "$f" "$FREF"; then fq=ok; else fq=bad; fi
    if { true >&3; } 2>/dev/null; then f3=yes; else f3=no; fi
    printf '%s %s %s\n' "$fq" "$f3" "$f" >>"${L%/*}/req"
    if [ "$fq" != ok ]; then exit 97; fi
    echo 'V8 is running with developer-only features enabled. Stability and security will suffer.' >&2
    if [ -f "./trace.$n.txt" ]; then tf="./trace.$n.txt"; else tf=./trace.txt; fi
    cat "$tf"
    if [ -f ./nocount ]; then c=0; elif [ -f ./count ]; then c=$(cat ./count); else c=$(grep -c ' ms: Scavenge ' "$tf"); fi
    if [ "$c" != 0 ]; then printf 'c:V8.GCScavenger.ScavengeMain%48s\n' "$c"; printf 't:V8.GCScavenger.ScavengeMain%48s\n' 0; printf 'c:V8.GCScavenger.ScavengeRoots%47s\n' "$c"; fi
    if [ -f ./tail.txt ]; then cat ./tail.txt; fi
    if [ -f ./rc ]; then exit "$(cat ./rc)"; fi ;;
esac
FAKE_D8
  } >"$dd/fake/d8"
  chmod +x "$dd/fake/d8"
  for x in ok nocfg lnk dir unr nul false two noexec a=b "c$CR" "n${LF}l" "t$LF"; do mkdir -p "$dd/$x"; cp "$dd/fake/d8" "$dd/$x/d8"; done
  chmod 0644 "$dd/noexec/d8"; cp "$dd/fake/d8" "$d/cwd/-/d8"; ln -s "$dd/ok/sub" "$dd/sl"
  for x in ok noexec a=b; do printf '%s\n' "$PC" >"$dd/$x/v8_build_config.json"; done
  ln -s "$dd/ok/v8_build_config.json" "$dd/lnk/v8_build_config.json"; printf '{"x": 1}\n' >"$dd/unr/v8_build_config.json"; chmod 0200 "$dd/unr/v8_build_config.json"
  printf '{"pointer_compression": t\000rue}\n' >"$dd/nul/v8_build_config.json"; printf '{"pointer_compression": false}\n' >"$dd/false/v8_build_config.json"
  printf '{"pointer_compression": true, "x": {"pointer_compression": true}}\n' >"$dd/two/v8_build_config.json"
  D8K="--d8=$dd/ok/d8"
  d8r() { # SPAWNS TEXT [VAR=value ...] -- args...: refused = exit 2, SPAWNS engine spawns, all of them d8's, 0 mktemp, TMPDIR empty, no --out tree,
    local s=$1 t=$2 g y; shift 2; c=$((c + 1))   # all output = the die line TEXT (D = the self-test dir) + the verdict line; a miss is added to o
    g="$(spawn "$@")|$(grep -c '^d8 ' "$fk/log" || true)|$(wc -l <"$d/mk.log" | tr -d ' ')|$(left)|$([[ ! -e "$d/d8o" ]] || echo tree)"
    y=$(cat "$d/sp.out"); y=${y//"$d"/D}; rm -rf "$d/d8o"
    [[ "$g" == "2|VERDICT NO-VERDICT|$s|$s|0|0|" && "$y" == "allocation-diff: $t"$'\n'"VERDICT NO-VERDICT" ]] || o="$o [$*: $g $y]"
  }

  c=0; o=""; x='--node and --d8 are exclusive (--d8 runs no node)'
  d8r 0 "$x" -- "$NO" "$D8K" --zero "$Y"; d8r 0 "$x" -- "$D8K" "$NO" --zero "$Y"
  x='--ablate and --d8 are exclusive (--ablate is node-only)'
  d8r 0 "$x" -- --ablate --no-opt "$D8K" "$Y"; d8r 0 "$x" -- "$D8K" --ablate --no-opt "$Y"
  d8r 0 '--d8 given twice' -- "$D8K" --d8 "$dd/ok/d8" --zero "$Y"; d8r 0 '--d8 needs a non-empty value' -- --d8= --zero "$Y"
  check "D8-X --d8 refused before any spawn, each with its text: with --node and with --ablate (either order), given twice, empty" "$c$o" 6

  c=0; o=""
  for x in --d --d8x; do d8r 0 "unknown option $x (did you mean --d8?) (see --help)" -- "$x" --zero "$Y"; done
  check "D8-OPT --d / --d8x: an unknown option, the hint names --d8" "$c$o" 2

  c=0; o=""; C1='d8 binary: no readable v8_build_config.json beside it (a regular, non-symlink file proves pointer compression): D'
  d8r 0 'd8 binary not found: d8-absent' -- --d8 d8-absent --zero "$Y"
  d8r 0 'd8 binary is not a file on PATH (a function, alias or builtin?): cd -> cd' -- --d8 cd --zero "$Y"
  for x in none ok noexec/d8; do d8r 0 "d8 binary is not an executable file: D/d8/$x" -- "--d8=$dd/$x" --zero "$Y"; done
  d8r 0 'd8 binary is not an executable file: D/d8/sl/../d8' -- "--d8=$dd/sl/../d8" --zero "$Y"
  d8r 0 "d8 binary: cannot resolve the directory of D/d8/t$LF/d8" "PATH=$dd/t$LF:$mk:$PATH" -- --d8 d8 --zero "$Y"
  d8r 0 'd8 binary: a newline is not allowed in the resolved path' "PATH=$dd/n${LF}l:$mk:$PATH" -- --d8 d8 --zero "$Y"
  x='a newline or a CR is not allowed (it would forge report lines)'
  d8r 0 "--d8 (resolved): $x" "PATH=$dd/c$CR:$mk:$PATH" -- --d8 d8 --zero "$Y"
  d8r 0 'd8 binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): D/d8/a=b/d8' -- "--d8=$dd/a=b/d8" --zero "$Y"
  d8r 0 "--d8: $x" -- "--d8=$dd/ok/d8${LF}VERDICT SAME" --zero "$Y"; d8r 0 "--d8: $x" -- "--d8=$dd/ok/d8$CR" --zero "$Y"
  d8r 0 "$C1/d8/nocfg/v8_build_config.json" "PATH=$dd/nocfg:$mk:$PATH" -- --d8 d8 --zero "$Y"
  d8r 0 "$C1/cwd/-/v8_build_config.json" -- --d8=-/d8 --zero "$Y"
  check "D8-RES --d8 resolved as --node is, 0 spawns: absent, a builtin, missing, a directory, mode 0644, a symlink before '..', a dir that ends in a newline, a newline / CR / = in the resolved path, a newline / CR in the value; a bare name through PATH and -/d8 are found" \
    "$c$o" 14

  c=0; o=""
  for x in nocfg lnk dir; do d8r 0 "$C1/d8/$x/v8_build_config.json" -- "--d8=$dd/$x/d8" --zero "$Y"; done
  l="$C1/d8/unr/v8_build_config.json"; [[ $EUID -ne 0 ]] || l='d8 binary: D/d8/unr/v8_build_config.json holds 0 "pointer_compression": true token(s) (want exactly 1)'   # euid 0 reads a 0200 file
  d8r 0 "$l" -- "--d8=$dd/unr/d8" --zero "$Y"
  d8r 0 'd8 binary: D/d8/nul/v8_build_config.json holds a NUL byte (the token check reads plain text)' -- "--d8=$dd/nul/d8" --zero "$Y"
  for x in false,0 two,2; do d8r 0 "d8 binary: D/d8/${x%,*}/v8_build_config.json holds ${x#*,} \"pointer_compression\": true token(s) (want exactly 1)" -- "--d8=$dd/${x%,*}/d8" --zero "$Y"; done
  check "D8-CFG v8_build_config.json beside d8, 0 spawns: missing, a symlink, a directory, mode 0200, a NUL byte, pointer_compression false, the token twice on one line -> refused" "$c$o" 7

  c=0; o=""; x='d8 binary failed the pointer-compression identity check (want <version> 1 0 1 0 0 CTL 0 1): D/d8/ok/d8'
  for l in 32 arr ctl ver two empty2 open nul; do d8r 1 "$x" "FAKE_ID=$l" -- "$D8K" --zero "$Y"; done
  d8r 1 "$x" FAKE_REF=/dev/null -- "$D8K" --zero "$Y"; d8r 1 "$x" FAKE_ID=32 -- "$D8K" --out "$d/d8o" --zero "$Y"
  d8r 1 'cannot run the d8 identity check: D/d8/ok/d8' FAKE_ID=rc -- "$D8K" --zero "$Y"
  check "D8-ID the identity run, 1 d8 spawn, 0 mktemp, TMPDIR empty: 32-bit Smis, all 0, a wrong control, a version with -rc, two lines, a second empty line, no newline, a NUL byte, another source, with --out (no DIR made), a failing exit -> refused, the output never printed" \
    "$c$o" 11

  c=0; o=""; x='D/d8/ok/d8 --help'
  d8r 2 "cannot run $x" FAKE_HELP=rc -- "$D8K" --zero "$Y"; d8r 2 "$x lists no V8 flag after Options:" FAKE_HELP=empty -- "$D8K" --zero "$Y"
  for l in none,0 two,2; do d8r 2 "$x prints 'Options:' ${l#*,} times (want 1)" "FAKE_HELP=${l%,*}" -- "$D8K" --zero "$Y"; done
  for l in --isolate --turbo-filter=x --trace-osr; do
    d8r 2 "--v8-flags must not set $l: only V8 tuning flags of this d8 binary are accepted (d8's shell options, and V8 flags that log, trace, print, profile, dump or take a file or path, are refused)" \
      -- "$D8K" "--v8-flags=--expose-gc $l" --zero "$Y"
  done
  check "D8-HELP the --v8-flags allowlist from one d8 --help, 2 d8 spawns, 0 mktemp, TMPDIR empty: a failing exit, no flag, no Options: line, two; a shell option above Options:, a string flag, a trace flag as the second token -> refused" "$c$o" 7

  c=0; o=""
  for x in --minor-ms --minor_ms --no-minor-ms; do d8r 0 "--v8-flags must not set $x with --d8: the guard's counter (ScavengeMain) counts scavenges only" -- "$D8K" "--v8-flags=--expose-gc $x" --zero "$Y"; done
  for x in --dump-counters --dump_counters_nvp; do d8r 0 "--v8-flags must not set $x with --d8: the script sets --dump-counters itself" -- "$D8K" "--v8-flags=$x" --zero "$Y"; done
  check "D8-ARM --v8-flags *minor-ms* / *dump-counters* (_ as -) refused with --d8 before any spawn; without --d8, --minor-ms goes to node's allowlist (2 node spawns)" \
    "$c$o#$(spawn -- "$NO" --v8-flags --minor-ms --zero "$Y")|$(grep -c '^d8 ' "$fk/log" || true)|$(has "$(v8m --minor-ms)")" "5#2|VERDICT NO-VERDICT|2|0|1"

  # 2 + 2 x runs d8 spawns (2 + runs with --zero, the last case), every run with the fence and fd 3 closed; 1 mktemp, removed
  o=""; : >"$d/n1.out"
  l="allocation-diff  d8 $dd/ok/d8 (pointer-compressed, V8 15.7.37)  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)"
  for x in - /no/such "a${LF}b" "$fk/node"; do
    w=(); [[ "$x" == - ]] || w=("NODE=$x")
    o="$o#$(spawn ${w[@]+"${w[@]}"} -- "$D8K" --runs 2 --v8-flags --expose-gc "$Y" "$dr/y3b/driver.js")|$(sed -E "s/ -e .*/ -e SRC/; s# $d/tmp/allocation-diff\\.[A-Za-z0-9]{6}/# <T>/#" "$fk/log" | tr '\n' '/')"
    [[ "$x" != - ]] || cp "$d/sp.out" "$d/n1.out"
    o="$o|$(reqs)|$(wc -l <"$d/mk.log" | tr -d ' ')|$(left)|$(has "$l")|$(cmp -s "$d/n1.out" "$d/sp.out" && echo same)"
  done
  o="$o#$(spawn -- "$D8K" --runs 2 --zero "$Y")"
  x="d8 --expose-gc ${TRACE_FLAGS[*]} --dump-counters ./driver.js <T>/fence.js/"
  x="0|VERDICT SAME|6|d8 --allow-natives-syntax -e SRC/d8 --help/$x$x$x$x|ok no x4|1|0|1|same"
  check "D8-NODE --d8 never resolves or runs a node: NODE unset, a missing file, with a newline, a working node -> the same exit, output and spawns (the identity run, --help), 0 node spawns" \
    "$o" "#$x#$x#$x#$x#1|VERDICT NONZERO|4"

  if command -v sha256sum >/dev/null 2>&1; then x=$(sha256sum <"$d/pcid.ref"); else x=$(shasum -a 256 <"$d/pcid.ref"); fi
  check "D8-PCID pcid_js() is l11-g0/g0/pcid.js: sha256 dd25dbe4.., 576 bytes" \
    "${x%% *}|$(wc -c <"$d/pcid.ref" | tr -d ' ')" "dd25dbe456e47f80532983c4597cec41f10d3b816bf857b00e46fc9856c3dd3d|576"

  if command -v sha256sum >/dev/null 2>&1; then x=$(sha256sum <"$d/fence.ref"); else x=$(shasum -a 256 <"$d/fence.ref"); fi
  check "F14 fence_js() is l11-g0/g0/fence.js: sha256 c6ac7aff.., 382 bytes" \
    "${x%% *}|$(wc -c <"$d/fence.ref" | tr -d ' ')" "c6ac7aff99d8198cc7fc5713e71d57d5b4aabc365de1c356b0e416565f3de7a5|382"

  # --- RD*: the records GC_AWK adds with d8=1 (C, W). ctr N = the counter line of d8 15.7.37's table with the value N ---
  recd() { printf '%s\n' "$1" | { awk -v d8=1 "$GC_AWK" || echo "!awk exited $?"; } | tr '\n' ';'; }   # rec() with d8=1
  ctr() { printf 'c:V8.GCScavenger.ScavengeMain%48s' "$1"; }
  local Y3='Y Scavenge;Y Scavenge;Y Scavenge;' LSO="${LS}GC in old space requested"
  check "RD1 records (d8=1): the A1' trace + the counter 8 and its t: line -> its records, C 8, W 8 (young lines before and after gcn), G last" \
    "$(recd "$A1T$LF$(ctr 8)${LF}t:V8.GCScavenger.ScavengeMain 0")" "${Y3}C 8;W 8;G 6 1 2;"
  check "RD2 records (node mode, no d8): two counter lines and a Scavenge line with the old-space collector text after gcn -> only a moves (3): no C, no W, no X" \
    "$(rec "$A1T$LF$(ctr 8)$LF$(ctr 8)$LF$LSO")" "${Y3}G 6 1 3;"
  check "RD3 records (d8=1): W counts young GC lines only: a Mark-Compact before start or after gcn, and a Scavenge line with the old-space collector text after gcn, are not in it (no X)" \
    "$(recd "$LMC$LF$S start$LF$S end$LF$LS$LF$S gcn$LF$LS$LF$LS$LF$(ctr 3)")#$(recd "$A1T$LF$LSO$LF$LMC$LF$(ctr 9)")" "C 3;W 3;G 2 1 2;#${Y3}C 9;W 8;G 6 1 4;"
  x="${Y3}X c:V8.GCScavenger.ScavengeMain given twice after @@LITE-MARK gcn;W 8;G 6 1 2;"
  check "RD4 records (d8=1): two lines after gcn that hold the counter's name (equal; a forged one first; text glued before the second) -> X given twice, no C" \
    "$(recd "$A1T$LF$(ctr 8)$LF$(ctr 8)")#$(recd "$A1T$LF$(ctr 6)$LF$(ctr 8)")#$(recd "$A1T$LF$(ctr 8)${LF}x$(ctr 8)")" "$x#$x#$x"
  o=""; for l in 016 -1 8x '8 ' '' 1234567890; do o="$o#$(recd "$A1T$LF$(ctr "$l")")"; done
  x="#${Y3}W 8;G 6 1 2;"
  check "RD5 records (d8=1): a counter value that is no canonical decimal of at most 9 digits (016, -1, 8x, a blank after it, none, 10 digits), or text glued before the name -> no C, no X; 0 and 999999999 -> C" \
    "$o#$(recd "$A1T${LF}x$(ctr 8)")#$(recd "$A1T$LF$(ctr 0)")#$(recd "$A1T$LF$(ctr 999999999)")" "$x$x$x$x$x$x$x#${Y3}C 0;W 8;G 6 1 2;#${Y3}C 999999999;W 8;G 6 1 2;"
  check "RD6 records (d8=1): no counter line, or one cut inside its name -> no C, W 8" \
    "$(recd "$A1T")#$(recd "$A1T${LF}c:V8.GCScavenger.Scaveng")" "${Y3}W 8;G 6 1 2;#${Y3}W 8;G 6 1 2;"
  x="$(ctr 6)$LF$S end$LF$(ctr 7)"; l="$(ctr 5)$LF${A1T/"$S end"/$x}"
  check "RD7 records (d8=1): counter lines before start, in the window and before gcn are driver text -> no C, no X; with the real one after gcn -> its value" \
    "$(recd "$l")#$(recd "$l$LF$(ctr 8)")" "${Y3}W 8;G 6 1 2;#${Y3}C 8;W 8;G 6 1 2;"
  x="X a @@LITE-MARK start or end line after @@LITE-MARK gcn;"; l="$A1T$LF$S start$LF$LS$LF$S end"
  check "RD8 records (d8=1): a start or an end marker after gcn (a second window in a timer: fence.js has run already) -> an X per line; without d8 no X" \
    "$(recd "$l$LF$(ctr 9)")#$(rec "$l")" "${Y3}$x${x}C 9;W 9;G 6 1 3;#${Y3}G 6 1 3;"
  check "RD9 records (d8=1): no GC line at all -> W 0, G 0 0 0; one Minor Mark-Sweep line, after gcn -> W 1, a 1" \
    "$(recd "$S start$LF$S end$LF$S gcn")#$(recd "$S start$LF$S end$LF$S gcn$LF$LMM")" "W 0;G 0 0 0;#W 1;G 0 0 1;"
  check "RD10 records (d8=1): text glued before or after a start or an end marker after gcn -> an X per line" \
    "$(recd "$A1T${LF}x$S start$LF$S end 2$LF$(ctr 8)")" "${Y3}$x${x}C 8;W 8;G 6 1 2;"

  # --- RE*: --d8 end to end on the fake d8: C against W, the d8 texts. e0 has the shape of one real zero run (zc.js) on d8 15.7.37:
  # one of its three young lines comes after gcn, so C 3, W 3, G 2 2 1 ---
  local E0="$S start$LF$S end$LF$LS$LF$LS$LF$S gcn$LF$LS" ON8=' on a pointer-compressed V8 15.7.37' NV='2|VERDICT NO-VERDICT|4|  NO-VERDICT -- driver: '
  local H8="allocation-diff  d8 $dd/ok/d8 (pointer-compressed, V8 15.7.37)  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)/"
  mkd e0 "$E0"; mkd e0b "$E0"; mkd enc "$E0"; : >"$dr/enc/nocount"; mkd elt "$E0"; echo 2 >"$dr/elt/count"; mkd efg "$E0$LF$(ctr 3)"
  mkd egt "$S start$LF$S end$LF$LS$LF$S gcn$LF$LS"; echo 3 >"$dr/egt/count"; mkd emc "$LMC$LF$S start$LF$S end$LF$LS$LF$S gcn$LF$LS$LF$LS"
  mkd ety "$S start$LF$S end$LF$LS$LF$LS$LF$S gcn"; printf '%s\n' "$LS" >"$dr/ety/tail.txt"   # its counter line says 2, the third young line follows the table
  re() { # NAME [VAR=value ...]: --runs 2 --zero on NAME -> "exit|VERDICT line(s)|engine spawns|the '  <VERDICT> -- ..' line(s)"
    local n=$1; shift
    printf '%s|%s' "$(spawn "$@" -- "$D8K" --runs 2 --zero "$dr/$n/driver.js")" "$(grep -e ' -- ' "$d/sp.out" || true)"
  }
  dlog() { sed -E "s/ -e .*/ -e SRC/; s# $d/tmp/allocation-diff\\.[A-Za-z0-9]{6}/# <T>/#" "$fk/log" | tr '\n' '/'; }   # the d8 argvs, T = the temp dir

  o="$(spawn -- "$D8K" --runs 3 "$dr/e0/driver.js" "$Y")|$(dlog)|$(reqs)|$(has '  DIFF -- young-GC multiset in the window differs (before 0 | after 3)')"
  o="$o#$(spawn -- "$D8K" --runs 2 --zero "$Y")|$(dlog)|$(reqs)|$(has '  NONZERO -- 3 young GC(s) in the window (every run equal to run 1)')"
  x="d8 ${TRACE_FLAGS[*]} --dump-counters ./driver.js <T>/fence.js/"; l="d8 --allow-natives-syntax -e SRC/d8 --help/"
  check "RE1 --d8 e2e: 2 + 2 x runs d8 spawns (2 + runs with --zero), the exact argvs: no --require, no gcn.cjs beside fence.js, fd 3 closed; the DIFF and NONZERO lines are node's" \
    "$o" "1|VERDICT DIFF|8|$l$x$x$x$x$x$x|ok no x6|1#1|VERDICT NONZERO|4|$l$x$x|ok no x2|1"
  check "RE2 --d8 e2e: --zero on the real zero shape (C 3, W 3, 2 GC lines before the fence) -> ZERO; the head, the mode line with --dump-counters and the ZERO line name the d8" \
    "$(spawn -- "$D8K" --runs 2 --zero "$dr/e0/driver.js")|$(sed 2d "$d/sp.out" | tr '\n' '/')" \
    "0|VERDICT ZERO|4|${H8}mode    zero  runs 2  v8 flags ${TRACE_FLAGS[*]} --dump-counters//  driver: run 1 young 0, old 0 in the window; 2 GC line(s) before the fence, 2 after end; young per run 0,0/  ZERO -- no young GC in the window (every run equal to run 1)$ON8//VERDICT ZERO/"
  x='run 1 young 0, old 0 in the window; 2 GC line(s) before the fence, 2 after end; young per run 0,0/'
  check "RE3 --d8 e2e: diff mode, the zero shape on both sides -> SAME; the mode line with --v8-flags and --dump-counters, the SAME line names the d8" \
    "$(spawn -- "$D8K" --runs 2 --v8-flags --expose-gc "$dr/e0/driver.js" "$dr/e0b/driver.js")|$(sed 2,3d "$d/sp.out" | tr '\n' '/')" \
    "0|VERDICT SAME|6|${H8}mode    diff  runs 2  v8 flags --expose-gc ${TRACE_FLAGS[*]} --dump-counters//  before: $x  after: $x  SAME -- identical young-GC multiset in the window (before 0 | after 0)$ON8//VERDICT SAME/"
  check "RE4 --d8 e2e: no counter line -> 'no guard count in run 1'" "$(re enc)" "${NV}no guard count in run 1"
  check "RE5 --d8 e2e: C 2, W 3 (C equals the GC lines before the fence) -> 'the guard did not count'" \
    "$(re elt)" "${NV}1 GC line in run 1 the guard did not count (guard count 2, trace 3)"
  check "RE6 --d8 e2e: C 3, W 2 with a GC line after gcn -> 'trace lost' (d8 mode has no window match)" "$(re egt)" "${NV}trace lost 1 GC line in run 1 (guard count 3, trace 2)"
  check "RE7 --d8 e2e: the driver prints a counter line after gcn, d8's own follows -> 'given twice'" \
    "$(re efg)" "${NV}unparseable --trace-gc output in run 1: c:V8.GCScavenger.ScavengeMain given twice after @@LITE-MARK gcn"
  check "RE8 --d8 e2e: a young GC line after the counter table (C 2, W 3) -> 'the guard did not count'" \
    "$(re ety)" "${NV}1 GC line in run 1 the guard did not count (guard count 2, trace 3)"
  check "RE9 --d8 e2e: a Mark-Compact before start, two young GC lines after gcn (C 3, W 3, 2 GC lines before the fence) -> ZERO" \
    "$(re emc)" "0|VERDICT ZERO|4|  ZERO -- no young GC in the window (every run equal to run 1)$ON8"
  c=0; o=""
  rt() { o="$o $(spawn "$@" | cut -d'|' -f1)"; c=$((c + $(wc -l <"$d/mk.log"))); }
  for x in e0 emc y3 enc efg; do rt -- "$D8K" --runs 2 --zero "$dr/$x/driver.js"; done
  for x in FAKE_ID=32 FAKE_ID=arr FAKE_HELP=rc; do rt "$x" -- "$D8K" --zero "$Y"; done
  rt -- "$D8K" --v8-flags=--trace-osr --zero "$Y"; rt -- "--d8=$dd/false/d8" --zero "$Y"
  check "RE10 --d8 retention: 5 measured d8 runs (ZERO twice, NONZERO, NO-VERDICT twice; 5 mktemp) and 5 refusals (32-bit Smis, all 0, a failing --help, a flag outside the allowlist, pointer_compression false; 0 mktemp) leave nothing in TMPDIR" \
    "$o|$c|$(left)" " 0 0 1 2 2 2 2 2 2 2|5|0"
  check "RE11 --d8 --out: refused after the last d8 check (TMPDIR is no directory, so mktemp fails) -> exit 2, no --out DIR made" \
    "$(spawn TMPDIR="$d/absent" -- "$D8K" --runs 2 --out "$d/d8e" --zero "$dr/e0/driver.js")|$(has "allocation-diff: cannot create a temp dir in $d/absent")|$([[ -e "$d/d8e" ]] && echo made || echo absent)" \
    "2|VERDICT NO-VERDICT|2|1|absent"
  x="$d/d8r/raw/driver"; l='V8 is running with developer-only features enabled. Stability and security will suffer.'
  check "RE12 --d8 --out: raw/driver/run.<k>.err holds d8's stderr line, run.<k>.txt (stdout, the trace first) does not" \
    "$(spawn -- "$D8K" --runs 2 --out "$d/d8r" --zero "$dr/e0/driver.js")|$(cd "$x" && printf '%s ' *)|$(grep -c -x -F -e "$l" "$x/run.1.err" 2>/dev/null || true)|$(grep -c -F -e "$l" "$x/run.1.txt" || true)|$(head -6 "$x/run.1.txt" | cmp -s - "$dr/e0/trace.txt" && echo same)" \
    "0|VERDICT ZERO|4|run.1.err run.1.txt run.2.err run.2.txt |1|0|same"
  # an awk that changes the W record of a d8 run (FAKE_W; empty: drops it)
  mkdir -p "$d/sh/w"
  { printf '#!%s\nAWKB=%q\n' "$BASH" "$AWKB"; cat <<'FAKE_AWK'
if [ "$1 ${2:-}" != "-v d8=1" ]; then exec "$AWKB" "$@"; fi
"$AWKB" "$@" | sed -e "s/^W .*/$FAKE_W/" -e '/^$/d'
FAKE_AWK
  } >"$d/sh/w/awk"
  chmod +x "$d/sh/w/awk"; o=""
  for x in '' 'W 03' 'W 3x' 'W 1234567890'; do o="$o#$(re e0 "FAKE_W=$x" "PATH=$d/sh/w:$mk:$PATH")"; done
  x="#${NV}unparseable --trace-gc output in run 1: no W record"
  check "RE13 --d8 e2e: no W record, or one that is no canonical decimal of at most 9 digits (03, 3x, 10 digits) -> 'no W record', never the G record in its place" "$o" "$x$x$x$x"
  mkd er2 "$E0"; echo 3 >"$dr/er2/count"; printf '%s\n' "$S start$LF$S end$LF$LS$LF$LS$LF$S gcn" >"$dr/er2/trace.2.txt"
  check "RE14 --d8 e2e: run 1 good (C 3, W 3), run 2 one GC line short (C 3, W 2) -> 'trace lost', it names run 2" "$(re er2)" "${NV}trace lost 1 GC line in run 2 (guard count 3, trace 2)"

  if [[ $fails -eq 0 && $oks -gt 0 ]]; then echo "self-test: $oks check(s) ok"; return 0; fi
  echo "self-test: $((fails > 0 ? fails : 1)) check(s) FAILED"; return 1
}

# ---------------------------------------------------------------------------------------------
# options (every check below runs before any node or d8 is spawned and before any disk write, except: in node mode a
# --v8-flags or --ablate flag outside the allowlist and an --ablate FLAG that ablates nothing on this node (v8fl_check /
# abl_check / abl_held refuse them after the --version and --v8-options spawns); in d8 mode the identity check, the --help
# read and a --v8-flags flag outside this d8's allowlist (refused after the identity spawn, the last two after the --help
# spawn too); all of them before any disk write)
# ---------------------------------------------------------------------------------------------
ZERO=0; RUNS=5; NODE_BIN="${NODE:-node}"; V8FLAGS=""; OUT=""; SELFTEST=0; POS=(); GOTOPT=" "; REPORT=/dev/null; T=""
ABLATE=""; ABL_DEF=""   # --ablate FLAG (ablate mode = ABLATE is not empty), its default on this node (abl_check)
OPTS="--zero --runs --node --v8-flags --out --self-test --help --ablate --d8"
D8=0; D8_BIN=""; D8_DIR=""; D8_VER=""   # --d8 PATH (d8 mode = D8 is 1), its directory, the version its identity run prints
D8_FL=""; D8_ON=""   # what d8 mode adds to the mode line and to the end of the ZERO and SAME lines (set beside the head line)
hint() { local o; for o in $OPTS; do if [[ "$o" == "$1"* || "$1" == "$o"* ]]; then printf ' (did you mean %s?)' "$o"; return 0; fi; done; }
need() { # value from --opt=value (returns 0) or from the next argument (returns 1: caller shifts)
  if [[ -n "$v" ]]; then return 0; fi
  [[ $# -ge 2 ]] || die "$a needs a value"
  v="$2"; return 1
}
while [[ $# -gt 0 ]]; do
  a="$1"; v=""; EQ=0
  case "$a" in --*=*) v="${a#*=}"; a="${a%%=*}"; EQ=1 ;; esac
  case "$a" in
    -h|--help) [[ $EQ -eq 0 ]] || die "$a takes no value"; usage; DIED=1; exit 2 ;;
    --self-test) [[ $EQ -eq 0 ]] || die "$a takes no value"; SELFTEST=1 ;;
    --zero) [[ $EQ -eq 0 ]] || die "$a takes no value"; ZERO=1 ;;
    --runs|--node|--v8-flags|--out|--ablate|--d8)
      [[ "$GOTOPT" != *" $a "* ]] || die "$a given twice"
      GOTOPT="$GOTOPT $a "
      if [[ $EQ -eq 0 ]] && ! need "$@"; then shift; fi
      [[ -n "$v" ]] || die "$a needs a non-empty value"
      case "$a" in
        --runs) RUNS="$v" ;; --node) NODE_BIN="$v" ;; --v8-flags) V8FLAGS="$v" ;; --out) OUT="$v" ;;
        --ablate) ABLATE="$v" ;;
        --d8) D8=1; D8_BIN="$v" ;;
      esac ;;
    -*$'\n'*|-*$'\r'*) nl_refuse "unknown option" "$a" ;;   # G-X6 (ruling Q-B75-NONPATH): never echo the option name
    -*) die "unknown option $a$(hint "$a") (see --help)" ;;
    *) POS+=("$a") ;;
  esac
  shift
done

if [[ $SELFTEST == 1 ]]; then
  [[ -z "${GOTOPT// /}" && ${#POS[@]} -eq 0 && $ZERO == 0 ]] || die "--self-test takes no other argument"
  if self_test; then FINAL=1; exit 0; else FINAL=1; exit 1; fi
fi
if [[ $D8 == 1 ]]; then
  [[ "$GOTOPT" != *" --node "* ]] || die "--node and --d8 are exclusive (--d8 runs no node)"
  [[ "$GOTOPT" != *" --ablate "* ]] || die "--ablate and --d8 are exclusive (--ablate is node-only)"
  NODE_BIN=""   # no node is resolved or run: $NODE is ignored, whatever it holds (so this stands above the newline check)
fi
[[ "$V8FLAGS$OUT$NODE_BIN" != *$'\n'* ]] || die "--v8-flags / --out / --node: a newline is not allowed"
# G-X6 (ruling Q-B75-NONPATH): the raw non-path values, before any refusal prints them (a CR in each; a newline in --runs)
nl_refuse "--runs" "$RUNS"
nl_refuse "--v8-flags" "$V8FLAGS"
nl_refuse "--node" "$NODE_BIN"
nl_refuse "--ablate" "$ABLATE"
nl_refuse "--d8" "$D8_BIN"
[[ "$RUNS" =~ ^[0-9]{1,2}$ ]] && RUNS=$((10#$RUNS)) && [[ $RUNS -ge 2 && $RUNS -le 20 ]] \
  || die "--runs must be an integer in [2, 20] (null control), got '$RUNS'"
read -r -a V8_EXTRA <<<"$V8FLAGS" || true
[[ -z "$V8FLAGS" || ${#V8_EXTRA[@]} -gt 0 ]] || die "--v8-flags needs at least one flag, got only blanks"
# own_refuse OPTION TOKEN: die if TOKEN (a --v8-flags token, or --ablate's FLAG) sets something the script pins or loads code
own_refuse() {
  local f="$2" g
  g="${f//_/-}"
  case "$g" in
    *trace-gc*|*concurrent-recompilation*)
      die "$1 must not set $f: the script sets ${TRACE_FLAGS[*]} itself" ;;
    *stress-concurrent-inlining*)
      die "$1 must not set $f: --stress-concurrent-inlining implies --concurrent-recompilation in V8, which overrides the script's --no-concurrent-recompilation (every spelling of the flag is refused)" ;;
    *semi-space*)
      die "$1 must not set $f: the script fixes both semi-spaces at 1 MB (--min-semi-space-size=1 --max-semi-space-size=1)" ;;
    *allocation-site-pretenuring*)
      die "$1 must not set $f: the script pins --no-allocation-site-pretenuring (a pretenured literal site allocates straight into old space: no young GC, a wrong ZERO)" ;;
    *predictable-gc-schedule*)
      die "$1 must not set $f: it forces both semi-spaces to 4 MB (the script fixes them at 1 MB)" ;;
    --require*|--import*|--loader*|--experimental-loader*)
      die "$1 must not set $f: it loads a module of yours into the measured process (a preload or a module loader; a --require one runs ahead of the guard's own --require <tmp>/gcn.cjs)" ;;
    --env-file*|--experimental-config-file*|--experimental-default-config-file*)
      die "$1 must not set $f: it loads environment variables or node options from a file (e.g. a NODE_OPTIONS preload) into the measured process" ;;
    --eval*|--print*)
      die "$1 must not set $f: it runs code of yours in the measured process instead of the driver (node evaluates it; the driver becomes argv and never runs)" ;;
  esac
}
# flag_name TOKEN: FLAG_NAME = its bare name (`_` read as `-`, `=value` dropped, one leading `no-` dropped)
flag_name() { FLAG_NAME=${1//_/-}; FLAG_NAME=${FLAG_NAME#--}; FLAG_NAME=${FLAG_NAME%%=*}; FLAG_NAME=${FLAG_NAME#no-}; }
for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
  [[ "$f" == --[A-Za-z]* ]] || die "--v8-flags takes flags only (each starts with -- and a letter), got '$f'"
  own_refuse "--v8-flags" "$f"
done
if [[ $D8 == 1 ]]; then   # two more families --d8 refuses (own_refuse serves node mode and --ablate too)
  for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
    case "${f//_/-}" in
      *minor-ms*) die "--v8-flags must not set $f with --d8: the guard's counter (ScavengeMain) counts scavenges only" ;;
      *dump-counters*) die "--v8-flags must not set $f with --d8: the script sets --dump-counters itself" ;;
    esac
  done
fi
if [[ -n "$ABLATE" ]]; then
  [[ "$ABLATE" == --[A-Za-z]* && "$ABLATE" != *[[:space:]]* ]] || die "--ablate takes one flag (-- and a letter, no blank), got '$ABLATE'"
  own_refuse "--ablate" "$ABLATE"
  flag_name "$ABLATE"; ABL_NAME=$FLAG_NAME
  for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
    flag_name "$f"
    [[ "$FLAG_NAME" != "$ABL_NAME" ]] || die "--ablate $ABLATE: --v8-flags already sets $f (one flag cannot be both pinned and ablated)"
  done
  [[ $ZERO == 0 ]] || die "--ablate and --zero cannot be combined (see --help)"
  [[ ${#POS[@]} -eq 1 ]] || die "--ablate takes exactly one DRIVER, got ${#POS[@]} (see --help)"
  SIDES=(base ablated)
elif [[ $ZERO == 1 ]]; then
  [[ ${#POS[@]} -eq 1 ]] || die "--zero takes exactly one DRIVER, got ${#POS[@]} (see --help)"
  SIDES=(driver)
else
  [[ ${#POS[@]} -eq 2 ]] || die "need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got ${#POS[@]}; one DRIVER needs --zero (see --help)"
  SIDES=(before after)
fi
nl_refuse "DRIVER" ${POS[@]+"${POS[@]}"}   # the raw DRIVER values, before any refusal prints them (G-X6, ruling Q-B75-FFSCOPE)
if [[ -n "$ABLATE" ]]; then   # the one DRIVER is both legs: no side to name
  [[ -f "${POS[0]}" && -r "${POS[0]}" ]] || die "DRIVER not found (or not a readable file): ${POS[0]}"
fi
for ((i = 0; i < ${#POS[@]}; i++)); do
  [[ -f "${POS[$i]}" && -r "${POS[$i]}" ]] || die "DRIVER (${SIDES[$i]}) not found (or not a readable file): ${POS[$i]}"
done
[[ "$OUT" != -* ]] || OUT="./$OUT"
[[ -z "$OUT" ]] || nl_refuse "--out" "$OUT"   # the raw --out value, before any refusal prints it (G-X6, ruling Q-B75-FFSCOPE)
if [[ -n "$OUT" ]]; then
  [[ ! -e "$OUT" || -d "$OUT" ]] || die "--out: $OUT exists and is not a directory"
  [[ ! -e "$OUT/raw" || -d "$OUT/raw" ]] || die "--out: $OUT/raw exists and is not a directory"
  [[ ! -e "$OUT/raw" || ( -r "$OUT/raw" && -x "$OUT/raw" ) ]] || die "--out: $OUT/raw is not readable"
  [[ ! -L "$OUT/raw" ]] || die "--out: $OUT/raw is a symlink (refused: the writes would follow it)"
  [[ -z "$(ls -A "$OUT/raw" 2>/dev/null)" ]] || die "--out: $OUT/raw is not empty (give a new or empty DIR)"
  for ((i = 0; i < ${#POS[@]}; i++)); do   # -ef follows symlinks and sees hard links: refused before any truncation
    [[ ! "$OUT/report.txt" -ef "${POS[$i]}" ]] || die "--out: $OUT/report.txt is the DRIVER (${SIDES[$i]}) ${POS[$i]}"
  done
  [[ ! -L "$OUT/report.txt" ]] || die "--out: $OUT/report.txt is a symlink (refused: the write would follow it)"
  [[ ( -f "$OUT/report.txt" && -w "$OUT/report.txt" ) || ( ! -e "$OUT/report.txt" && ( ! -e "$OUT" || -w "$OUT" ) ) ]] || die "--out: cannot write $OUT/report.txt"
  [[ ! -e "$OUT/report.txt" ]] || { RL=$(find "$OUT/report.txt" -links +1 2>/dev/null) && [[ -z "$RL" ]]; } || die "--out: $OUT/report.txt has another hard link (refused: the write would change that file too)"
  OUT_UP="$OUT/raw/${SIDES[0]}"; while [[ ! -e "$OUT_UP" && ! -L "$OUT_UP" && "$OUT_UP" != . ]]; do OUT_UP=$(dirname -- "$OUT_UP"); done
  [[ -d "$OUT_UP" && -w "$OUT_UP" && -x "$OUT_UP" ]] || die "--out: cannot create $OUT/raw/${SIDES[0]}${SIDES[1]:+ and $OUT/raw/${SIDES[1]}} ($OUT_UP is not a writable directory)"
fi
if [[ $D8 == 1 ]]; then   # node's chain below, check by check, on the d8 binary; then the config file beside it
D8_RES=$D8_BIN
if [[ "$D8_BIN" != */* ]]; then D8_RES=$(command -v -- "$D8_BIN" 2>/dev/null) || die "d8 binary not found: $D8_BIN"; fi
[[ "$D8_RES" == */* ]] || die "d8 binary is not a file on PATH (a function, alias or builtin?): $D8_BIN -> $D8_RES"
[[ -f "$D8_RES" && -x "$D8_RES" ]] || die "d8 binary is not an executable file: $D8_RES"
D8_DIR=$(dirname -- "$D8_RES"); [[ "$D8_DIR" != - ]] || D8_DIR=./-
D8_DIR=$(cd -- "$D8_DIR" 2>/dev/null && pwd) || die "d8 binary: cannot resolve the directory of $D8_RES"
D8_BIN="${D8_DIR%/}/$(basename -- "$D8_RES")"
[[ "$D8_BIN" -ef "$D8_RES" ]] || die "d8 binary is not an executable file: $D8_RES"
[[ "$D8_BIN" != *$'\n'* ]] || die "d8 binary: a newline is not allowed in the resolved path"
nl_refuse "--d8 (resolved)" "$D8_BIN"   # here, not beside --node's below: the refusals from here on print this path
[[ "$D8_BIN" != *=* ]] || die "d8 binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): $D8_BIN"
# the build config: a file that cannot be read whole is refused like a missing one. Read with a sentinel and compared with
# the file size: bash drops a NUL byte from $( ) (bash >= 4.4 also warns: the 2>/dev/null around the read)
D8_CFG="${D8_DIR%/}/v8_build_config.json"
D8_WHY="d8 binary: no readable v8_build_config.json beside it (a regular, non-symlink file proves pointer compression): $D8_CFG"
[[ -f "$D8_CFG" && ! -L "$D8_CFG" && -r "$D8_CFG" ]] || die "$D8_WHY"
{ c=$(cat -- "$D8_CFG" && printf x); } 2>/dev/null || die "$D8_WHY"
{ sz=$(wc -c <"$D8_CFG" | tr -d ' '); } 2>/dev/null || die "$D8_WHY"
c=${c%x}
[[ "${#c}" == "$sz" ]] || die "d8 binary: $D8_CFG holds a NUL byte (the token check reads plain text)"
n=0; while [[ "$c" == *"$PC_TOK"* ]]; do n=$((n + 1)); c=${c#*"$PC_TOK"}; done
[[ $n -eq 1 ]] || die "d8 binary: $D8_CFG holds $n $PC_TOK token(s) (want exactly 1)"
else
NODE_RES=$NODE_BIN
if [[ "$NODE_BIN" != */* ]]; then NODE_RES=$(command -v -- "$NODE_BIN" 2>/dev/null) || die "node binary not found: $NODE_BIN"; fi
[[ "$NODE_RES" == */* ]] || die "node binary is not a file on PATH (a function, alias or builtin?): $NODE_BIN -> $NODE_RES"
[[ -f "$NODE_RES" && -x "$NODE_RES" ]] || die "node binary is not an executable file: $NODE_RES"
NODE_DIR=$(dirname -- "$NODE_RES"); [[ "$NODE_DIR" != - ]] || NODE_DIR=./-
NODE_DIR=$(cd -- "$NODE_DIR" 2>/dev/null && pwd) || die "node binary: cannot resolve the directory of $NODE_RES"
NODE_BIN="${NODE_DIR%/}/$(basename -- "$NODE_RES")"
[[ "$NODE_BIN" -ef "$NODE_RES" ]] || die "node binary is not an executable file: $NODE_RES"
[[ "$NODE_BIN" != *$'\n'* ]] || die "node binary: a newline is not allowed in the resolved path"
[[ "$NODE_BIN" != *=* ]] || die "node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): $NODE_BIN"
fi
DRV_DIR=(); DRV_BASE=(); DESC=()
for ((i = 0; i < ${#POS[@]}; i++)); do
  DRV_DIR[$i]=$(cd -- "$(dirname -- "${POS[$i]}")" && pwd); DRV_BASE[$i]=$(basename -- "${POS[$i]}")
  [[ "${DRV_DIR[$i]}/${DRV_BASE[$i]}" -ef "${POS[$i]}" ]] || die "DRIVER (${SIDES[$i]}): cannot resolve the directory of ${POS[$i]} (a symlink before '..'?)"
  DESC[$i]="${DRV_DIR[$i]%/}/${DRV_BASE[$i]}  sha256/8 $(sha8 "${DRV_DIR[$i]}/${DRV_BASE[$i]}")"
done
if [[ -n "$ABLATE" ]]; then DRV_DIR[1]=${DRV_DIR[0]}; DRV_BASE[1]=${DRV_BASE[0]}; fi   # both legs run the one DRIVER
# G-X6 (ruling Q-B66-X6): every path the report prints, refused before the first spawn or write if it holds a newline or a
# CR (it would forge report lines): the cwd, --node, the drivers and the name --out resolves to (nl_refuse, nl_dir)
nl_refuse "the cwd" "$PWD"
nl_refuse "--node (resolved)" "$NODE_BIN"
nl_refuse "DRIVER (resolved)" "${DESC[@]}"
[[ -z "$OUT" ]] || nl_dir "--out (resolved)" "$OUT"

if [[ -n "$ABLATE" ]]; then abl_prep; fi
# --- every refusal that spawns nothing is above this line; spawns start here: --version and the --v8-options read(s), or
# with --d8 the identity run and --help (v8fl_check, abl_check, abl_held and the d8 checks refuse here, before any disk
# write or run), then disk writes, then the runs ---
if [[ $D8 == 1 ]]; then
  # the identity run stands in for --version. Its whole stdout is judged and never printed: tr makes a NUL byte a `?` ($( )
  # would drop it), the x keeps every trailing newline ($( ) would strip a second, empty line)
  c=$(env -u NODE_OPTIONS "$D8_BIN" --allow-natives-syntax -e "$(pcid_js)" 2>/dev/null | tr '\000' '?' && printf x) || die "cannot run the d8 identity check: $D8_BIN"
  [[ "${c%x}" =~ $ID_RE ]] || die "d8 binary failed the pointer-compression identity check (want <version> 1 0 1 0 0 CTL 0 1): $D8_BIN"
  D8_VER=${BASH_REMATCH[1]}   # the head prints it
  d8fl_read "$D8_BIN"
  for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
    v8fl_ok "$f" || die "--v8-flags must not set $f: only V8 tuning flags of this d8 binary are accepted (d8's shell options, and V8 flags that log, trace, print, profile, dump or take a file or path, are refused)"
  done
else
GOT_VER=$(env -u NODE_OPTIONS "$NODE_BIN" --version 2>/dev/null) || die "cannot run $NODE_BIN --version"
v8fl_check "$NODE_BIN"
if [[ -n "$ABLATE" ]]; then abl_check "$ABLATE"; abl_held "$NODE_BIN" "$ABLATE"; fi   # no `||` list: set -e stays live inside
fi
# the temp dir (gcn.cjs and the guard counts, or fence.js in d8 mode; each run's stdout; driver stderr without --out) goes on
# every exit path: this trap saves $?, turns
# set -e off FIRST (so neither a failing rm nor restoring a non-zero $? can cut the trap short), removes the dir, then runs
# the prologue's EXIT trap with $? restored. It is set before mktemp, and T is absolute from the start (a relative TMPDIR
# is taken from the caller's cwd).
eval "set -- $(trap -p EXIT)"; OLD_TRAP=${3:-}
# shellcheck disable=SC2064
trap "t_rc=\$?; set +e; if [[ -n \"\$T\" ]]; then rm -rf \"\$T\"; fi; (exit \$t_rc); $OLD_TRAP" EXIT
TB=${TMPDIR:-/tmp}; [[ "$TB" == /* ]] || TB="$PWD/$TB"
T=$(mktemp -d "$TB/allocation-diff.XXXXXX") || die "cannot create a temp dir in $TB"
if [[ $D8 == 1 ]]; then
  fence_js >"$T/fence.js" || die "cannot write $T/fence.js"
else
gcn_cjs >"$T/gcn.cjs" || die "cannot write $T/gcn.cjs"
fi
if [[ -n "$OUT" ]]; then
  for s in "${SIDES[@]}"; do mkdir -p -- "$OUT/raw/$s" 2>/dev/null || die "--out: cannot create $OUT/raw/$s"; done
  OUT_L=$(cd -- "$OUT" && pwd); [[ "$OUT_L" -ef "$OUT" ]] || OUT_L=$(cd -P -- "$OUT" && pwd -P); OUT=$OUT_L
  nl_refuse "--out (resolved)" "$OUT"   # backstop (G-X6): a name the pre-spawn replay could not foresee
  REPORT="$OUT/report.txt"; { : >"$REPORT"; } 2>/dev/null || die "--out: cannot write $REPORT"   # backstop: a write that races the check
fi
if [[ $D8 == 1 ]]; then
  D8_FL=" --dump-counters"; D8_ON=" on a pointer-compressed V8 $D8_VER"
  say "allocation-diff  d8 $D8_BIN (pointer-compressed, V8 $D8_VER)  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)"
else
say "allocation-diff  node $GOT_VER  $NODE_BIN  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)"
fi
if [[ -n "$ABLATE" ]]; then
  say "driver  ${DESC[0]}"
  say "mode    ablate  runs $RUNS  v8 flags ${V8FLAGS:+$V8FLAGS }${TRACE_FLAGS[*]}"
  say "ablate  $ABLATE  (node default: $ABL_DEF)"
elif [[ $ZERO == 1 ]]; then
  say "driver  ${DESC[0]}"
  say "mode    zero  runs $RUNS  v8 flags ${V8FLAGS:+$V8FLAGS }${TRACE_FLAGS[*]}$D8_FL"
else
  say "before  ${DESC[0]}"
  say "after   ${DESC[1]}"
  say "mode    diff  runs $RUNS  v8 flags ${V8FLAGS:+$V8FLAGS }${TRACE_FLAGS[*]}$D8_FL"
fi
if [[ -n "$OUT" ]]; then say "out     $OUT"; fi
say ""

# ---------------------------------------------------------------------------------------------
# runs: k = 1..R, before then after (or the one driver, or base then ablated); each keeps its driver exit and its GC_AWK records
# ---------------------------------------------------------------------------------------------
RUN_RC=0; RUN_TX=""; RUN_CNT=""; RUN_DLT=""
LEGX=()   # the extra node argument of this run: FLAG on the ablated leg, else none
D8V=(); if [[ $D8 == 1 ]]; then D8V=(-v d8=1); fi   # GC_AWK's d8 mode; no argument at all in node mode
run_side() { # dir base rawfile errfile cntfile: one node (or d8) run of ./base in dir; sets RUN_RC (the driver exit, or
  # "<tee|tr|awk|append> <rc>"), RUN_TX, RUN_CNT (the guard count, "" when the count file is missing, empty or malformed),
  # RUN_DLT (its window match delta: a canonical decimal or NV; "" exactly when RUN_CNT is ""). In d8 mode there is no count
  # file: RUN_CNT = the C record ("" when there is none) and RUN_DLT = 0 (d8 mode has no window match)
  local tx st n t r a sz c nrc=0 ar=0
  # stdout is a regular file, never a pipe (Q-B70-ADPIPE): $T/run.out (T is under its EXIT trap; no mktemp per run). The
  # run is a background job the main shell waits for (drv_wait, lib/prologue.sh), so a SIGINT / SIGTERM / SIGHUP kills
  # it at once (exec: $! is node, or d8, itself); `<&0` keeps the caller's stdin (a job without job control would get /dev/null).
  # stderr goes to its own file; fd 3 (the guard count file, truncated per run) is opened for node only, never for tee /
  # tr / awk. run_side runs in the main shell (set -e live): every step that can fail carries its own guard.
  # d8 mode: fence.js is the last script, --dump-counters prints the counter table at exit, fd 3 is closed
  if [[ $D8 == 1 ]]; then
    ( cd "$1" && exec env -u NODE_OPTIONS "$D8_BIN" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} "${TRACE_FLAGS[@]}" --dump-counters \
      "./$2" "$T/fence.js" 2>"$4" 3>&- ) <&0 >"$T/run.out" &
  else
  ( cd "$1" && exec env -u NODE_OPTIONS "$NODE_BIN" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} "${TRACE_FLAGS[@]}" \
    ${LEGX[@]+"${LEGX[@]}"} --require "$T/gcn.cjs" "./$2" 2>"$4" 3>"$5" ) >"$T/run.out" <&0 &
  fi
  drv_wait; nrc=$DRV_RC
  # the file is read through tee, tr and awk; the exits (node or d8, tee, tr, awk) ride on a last "@ n t r a" line, so a tee /
  # tr / awk failure is never reported as the driver's exit. tr turns each NUL into `?` before awk (BSD awk cuts a line
  # at a NUL, which would hide a GC line glued after it); GC_AWK then reads the glue as X. $( ) holds GC_AWK's records
  # only, never trace text. || true: set -e never cuts the parse short (its exits ride on the "@" line)
  tx=$(<"$T/run.out" tee "${3:-/dev/null}" | tr '\000' '?' | awk ${D8V[@]+"${D8V[@]}"} "$GC_AWK"; printf '@ %s %s\n' "$nrc" "${PIPESTATUS[*]}") || true
  # the file has been read (tee has already run, so raw/ never sees this): 64 KiB more fails if TMPDIR is still full now.
  # The brace silences a redirect-open failure too; an inline 2>/dev/null comes after the >> and would not. rm, not a
  # truncate: the next run's redirect makes a new file, so a run whose redirect fails reads no earlier run's output
  { printf '%65536s' '' >>"$T/run.out"; } 2>/dev/null || ar=$?
  rm -f -- "$T/run.out" || true
  st=${tx##*$'\n'}
  if [[ "$tx" == *$'\n'* ]]; then tx=${tx%$'\n'*}; else tx=""; fi
  [[ "$st" =~ $ST_RE ]] || die "cannot read the exit status of the run of $1/$2 (got '$st')"
  n=${BASH_REMATCH[1]}; t=${BASH_REMATCH[2]}; r=${BASH_REMATCH[3]}; a=${BASH_REMATCH[4]}
  if [[ $a != 0 ]]; then RUN_RC="awk $a"; elif [[ $r != 0 ]]; then RUN_RC="tr $r"; elif [[ $t != 0 ]]; then RUN_RC="tee $t"; else RUN_RC=$n; fi
  # a full TMPDIR is named after a tee / tr / awk failure and before the driver exit (awk > tr > tee > append > driver)
  if [[ $ar != 0 && $RUN_RC != *' '* ]]; then RUN_RC="append $ar"; fi
  RUN_TX="$tx"
  # the count: one line "<count> <delta>" (count: a canonical decimal; delta: one, or NV; the old one-field line is
  # malformed: no guard count, fails closed). Read with a sentinel (no trailing-newline loss) and length-checked against
  # the file size (bash drops a NUL byte from $( ), which would otherwise pass "1<NUL>2").
  RUN_CNT=""; RUN_DLT=""
  if [[ $D8 == 1 ]]; then
    if [[ $'\n'"$tx" =~ $C_RE ]]; then RUN_CNT=${BASH_REMATCH[1]}; RUN_DLT=0; fi
  elif [[ -f "$5" ]]; then
    sz=$(wc -c <"$5" | tr -d ' '); c=$(cat "$5"; printf x); c=${c%x}
    if [[ "${#c}" == "$sz" && "$c" =~ $CNT_RE ]]; then RUN_CNT=${BASH_REMATCH[1]}; RUN_DLT=${BASH_REMATCH[2]}; fi
  fi
}
RC0=(); RC1=(); REC0=(); REC1=(); CN0=(); CN1=(); DL0=(); DL1=(); YL0=""; YL1=""
for k in $(seq 1 "$RUNS"); do
  for ((i = 0; i < ${#SIDES[@]}; i++)); do
    s=${SIDES[$i]}
    if [[ -n "$OUT" ]]; then raw="$OUT/raw/$s/run.$k.txt"; err="$OUT/raw/$s/run.$k.err"; else raw=""; err="$T/$s.run.$k.err"; fi
    if [[ -n "$ABLATE" && $i == 1 ]]; then LEGX=("$ABLATE"); else LEGX=(); fi
    run_side "${DRV_DIR[$i]}" "${DRV_BASE[$i]}" "$raw" "$err" "$T/gcn.$s.$k"
    if [[ "$RUN_RC" == 0 ]]; then y=$(ycount "$RUN_TX"); else y=-; fi
    if [[ $i == 0 ]]; then RC0+=("$RUN_RC"); REC0+=("$RUN_TX"); CN0+=("$RUN_CNT"); DL0+=("$RUN_DLT"); YL0="${YL0:+$YL0,}$y"
    else RC1+=("$RUN_RC"); REC1+=("$RUN_TX"); CN1+=("$RUN_CNT"); DL1+=("$RUN_DLT"); YL1="${YL1:+$YL1,}$y"; fi
  done
done

if [[ -n "$ABLATE" ]]; then
  # each leg passes the guards and the --zero null control on its own (else NO-VERDICT); then its class, read from run 1
  # (abl_judge has shown every run in it), is the only thing compared: the counts are REPORTED
  JCNT=("${CN0[@]}"); JRC=("${RC0[@]}"); JREC=("${REC0[@]}"); JDLT=("${DL0[@]}"); abl_judge; VB=$JV; WB=$JWHY; NB=$JNOTE
  JCNT=("${CN1[@]}"); JRC=("${RC1[@]}"); JREC=("${REC1[@]}"); JDLT=("${DL1[@]}"); abl_judge; VA=$JV; WA=$JWHY; NA=$JNOTE
  side_line base "${RC0[0]}" "${REC0[0]}" "$YL0"; note_lines base "$NB"
  side_line ablated "${RC1[0]}" "${REC1[0]}" "$YL1"; note_lines ablated "$NA"
  if [[ $VB == OK && $VA == OK ]]; then
    YB=$(ycount "${REC0[0]}"); CB=NONZERO; if [[ $YB -eq 0 ]]; then CB=ZERO; fi
    YA=$(ycount "${REC1[0]}"); CA=NONZERO; if [[ $YA -eq 0 ]]; then CA=ZERO; fi
    if [[ $CB == "$CA" ]]; then
      VERDICT=SAME; say "  SAME -- ablation did not change the zero / non-zero class (base $YB | ablated $YA, counts REPORTED)"
    else
      VERDICT=DIFF; say "  DIFF -- ablation changed the window: base $CB -> ablated $CA"
    fi
  else
    VERDICT=NO-VERDICT
    if [[ $VB != OK ]]; then say "  NO-VERDICT -- base: $WB"; fi
    if [[ $VA != OK ]]; then say "  NO-VERDICT -- ablated: $WA"; fi
  fi
elif [[ $ZERO == 1 ]]; then
  JRC=("${RC0[@]}"); JREC=("${REC0[@]}"); JCNT=("${CN0[@]}"); JDLT=("${DL0[@]}"); judge
  side_line driver "${RC0[0]}" "${REC0[0]}" "$YL0"; note_lines driver "$JNOTE"
  if [[ $JV == NO-VERDICT ]]; then
    VERDICT=NO-VERDICT; say "  NO-VERDICT -- driver: $JWHY"
  else
    Y=$(ycount "${REC0[0]}")
    if [[ $Y -eq 0 ]]; then
      VERDICT=ZERO; say "  ZERO -- no young GC in the window (every run equal to run 1)$D8_ON"
    else
      if [[ $JEQ == 1 ]]; then
        VERDICT=NONZERO; say "  NONZERO -- $Y young GC(s) in the window (every run equal to run 1)"
      else
        VERDICT=NONZERO; say "  NONZERO -- young GC(s) in the window in every run (young per run $YL0)"
      fi
    fi
  fi
else
  JRC=("${RC0[@]}"); JREC=("${REC0[@]}"); JCNT=("${CN0[@]}"); JDLT=("${DL0[@]}"); judge; VB=$JV; WB=$JWHY; NB=$JNOTE
  JRC=("${RC1[@]}"); JREC=("${REC1[@]}"); JCNT=("${CN1[@]}"); JDLT=("${DL1[@]}"); judge; VA=$JV; WA=$JWHY; NA=$JNOTE
  side_line before "${RC0[0]}" "${REC0[0]}" "$YL0"; note_lines before "$NB"
  side_line after "${RC1[0]}" "${REC1[0]}" "$YL1"; note_lines after "$NA"
  if [[ $VB == NO-VERDICT || $VA == NO-VERDICT ]]; then
    VERDICT=NO-VERDICT
    if [[ $VB == NO-VERDICT ]]; then say "  NO-VERDICT -- before: $WB"; fi
    if [[ $VA == NO-VERDICT ]]; then say "  NO-VERDICT -- after: $WA"; fi
  else
    MSB=$(y_ms "${REC0[0]}"); MSA=$(y_ms "${REC1[0]}"); YB=$(ycount "${REC0[0]}"); YA=$(ycount "${REC1[0]}")
    if [[ "$MSB" == "$MSA" ]]; then
      VERDICT=SAME; say "  SAME -- identical young-GC multiset in the window (before $YB | after $YA)$D8_ON"
    else
      VERDICT=DIFF; say "  DIFF -- young-GC multiset in the window differs (before $YB | after $YA)"
      while IFS= read -r l; do say "  $l"; done < <(awk "$MSDIFF_AWK" <(printf '%s\n' "$MSB") <(printf '%s\n' "$MSA") | sort -k3)
    fi
  fi
fi
say ""
say "VERDICT $VERDICT"
FINAL=1; case "$VERDICT" in SAME|ZERO) exit 0 ;; DIFF|NONZERO) exit 1 ;; *) exit 2 ;; esac
