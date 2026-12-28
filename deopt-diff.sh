#!/usr/bin/env bash
# deopt-diff.sh -- the DEOPTIMIZATIONS of NAMED functions, DRIVER_BEFORE vs DRIVER_AFTER, on one node binary:
# per fn, the multiset of its deopt and dependent-code invalidation records (code tier, kind, reason) compared across
# the two drivers.
# Ref / file mode: ONE module file per side (two git refs, or a frozen copy and the live file), each staged beside a
# copy of ONE driver.
# Ablate mode: ONE driver, run as two legs that differ by ONE V8 flag (--ablate).
#
#   deopt-diff.sh [opts] --fn LIST DRIVER_BEFORE DRIVER_AFTER     driver mode: two drivers, one verdict
#   deopt-diff.sh [opts] --fn LIST --out DIR --driver FILE --before-ref REF --after-ref REF --module REL   ref mode
#   deopt-diff.sh [opts] --fn LIST --out DIR --driver FILE --before FILE --after FILE                     file mode
#   deopt-diff.sh [opts] --fn LIST --ablate FLAG DRIVER           ablate mode: one driver, without and with FLAG
#   deopt-diff.sh --self-test [--fixtures DIR]                      canned checks, no real node
#   deopt-diff.sh -h | --help                                       this text
#
#   e.g. deopt-diff.sh --fn add,get\ value --v8-flags --allow-natives-syntax before/driver.js after/driver.js
#
# Options
#   --fn LIST          function names, comma separated (required)
#   --runs N           node runs per side, 2..20 (default 3). Run 1 vs runs 2..N is the null control.
#   --ablate FLAG      ablate mode: exactly one DRIVER, run as two legs: `base` (the script's own flags and --v8-flags)
#                      and `ablated` (the same, then FLAG as the last V8 flag). FLAG is one V8 flag that changes this
#                      node's default: `--no-<bool>` for a bool flag that is on by default, or `--<integer flag>=N`
#                      with N a canonical decimal (a minus sign is allowed) in the range of the flag's type (uint64 and
#                      size_t: 0 to 2^63 - 1, the most V8 accepts) and not the default. Each leg is judged as driver
#                      mode judges a side (the NO-VERDICT reasons below). Then, per fn, the run-1 D and I records of
#                      the two legs are compared: equal -> SAME, different -> DIFF; its compiles (E) are not compared.
#                      One of the reasons is also a compared state: when a fn has "no optimized compile" in run 1 of
#                      ONE leg and the other leg has no NO-VERDICT reason, the uncompiled leg counts as one record,
#                      "[not compiled: inlined only or never optimized]", and the fn is DIFF (e.g. a function that is
#                      only ever inlined on base and gets its own code under --no-turbo-inlining). On both legs, or
#                      beside another reason, it stays NO-VERDICT. SAME means FLAG changed nothing this tool measures
#                      in this window on this node. It is not proof the optimization is unused: the window may run a
#                      tier the flag does not govern (e.g. Maglev code under --no-turbo-escape). An ablation can move
#                      the result either way (switching inlining off can remove allocation). A FLAG that moves full
#                      GCs (e.g. --max-semi-space-size=1) can change the I records although no invalidation changed: a
#                      full GC can remove marking lines (Not detected, below). Refused before any spawn: --ablate with
#                      a ref / file pair; no DRIVER or more than one; a FLAG that is not one token (`--`, a letter, no
#                      blank); a FLAG on the list that --v8-flags refuses before any spawn (below: *trace-deopt* to
#                      --print*, the same texts); and a FLAG whose name --v8-flags already sets (`_` read as `-`, a
#                      leading no- and =value dropped). Refused after the --version and --v8-options spawns: a FLAG
#                      outside the --v8-flags allowlist below; a flag this node lists with no default; a no-op (FLAG
#                      states the node's default); and any other form (a bool that is off by default switched on, a
#                      float or maybe_bool flag, a non-canonical N or one outside the range of the flag's type).
#                      Refused last: a FLAG this node takes but does not apply (it can do so in silence). The node is
#                      asked: one more --v8-options read with --v8-flags and then FLAG and, when --v8-flags is given,
#                      one with --v8-flags alone. The first must list the value FLAG asks for, the second another one,
#                      else exit 2 before any measured run: "--ablate FLAG has no effect on this node: --v8-options
#                      shows <value> with it" (or "with and without it": e.g. --v8-flags holds an alias of FLAG, as
#                      --no-opt is of --no-turbofan). Only the listed value is checked: a FLAG that is listed as asked
#                      and still changes nothing is not refused, with or without --v8-flags. It can read SAME, or
#                      NO-VERDICT where nothing is optimized at all (e.g. --no-turbofan under --v8-flags --jitless).
#   --node BIN         node binary (default: $NODE, else node), resolved ONCE to an absolute path from the caller's
#                      cwd (a bare name through PATH). It must be an executable file, else exit 2 before any node
#                      spawn ("node binary not found", "node binary is not a file on PATH (...)", "node binary is
#                      not an executable file", "node binary: cannot resolve the directory of ...", "node binary: a
#                      newline is not allowed in the resolved path", "node binary: an = is not allowed in the
#                      resolved path (env would read it as a NAME=value operand, not as the program): PATH").
#   --v8-flags STR     extra V8 flags for every run, split on spaces (flags only, each `--` and a letter). Refused,
#                      with `_` read as `-`: any *trace-deopt*, *trace-opt* or *concurrent-recompilation* flag (the
#                      script sets them), any *stress-concurrent-inlining* flag (every spelling:
#                      --stress-concurrent-inlining implies --concurrent-recompilation in V8, which overrides the
#                      script's --no-concurrent-recompilation; any other route to a background compile is
#                      NO-VERDICT: see X "background compile" below), any *trace-file-names*
#                      flag (it changes the <JSFunction NAME (sfi = ...)> text the records are read from), every
#                      --require* / --import* / --loader* / --experimental-loader* flag, a prefix match (a module of
#                      yours, preload or loader, is part of the measured process), every --env-file* /
#                      --experimental-config-file* /
#                      --experimental-default-config-file* flag, a prefix match (it loads environment variables or
#                      node options from a file into the measured process), and every --eval* / --print* flag, a
#                      prefix match (--eval / --print: node runs that code in the measured process instead of the
#                      driver, which becomes argv; V8's --print-* flags, e.g. --print-bytecode, print V8 internals
#                      into the measured run). -r / -e / -p are refused as non-flags. Accepted: V8 flags this node
#                      lists in --v8-options -- bool as --flag or --no-flag (never --noflag), numeric as --flag=N --
#                      except log / trace / print / prof / perf / dump / snapshot / file flags. Refused, exit 2 at
#                      the latest after one --v8-options read and before any measured run: every node option (--run,
#                      --test, --watch, --check, --inspect, --cpu-prof, --snapshot-blob, ...), every string-valued V8
#                      flag, and the tool's own flags above. On V8 15.6 (node 27 alpha) --opt is refused (not in
#                      that list): use --turbofan.
#   --out DIR          keep DIR/report.txt and DIR/raw/before/run.<k>.txt, DIR/raw/after/run.<k>.txt (the raw
#                      output of run k, addresses kept; with --ablate DIR/raw/base/ and DIR/raw/ablated/).
#                      DIR/raw must be absent or an empty, readable and writable
#                      directory that is not a symlink; DIR/report.txt must not be a symlink or a file with another
#                      hard link, or an input file of this run (a DRIVER, --driver, --before or --after: exit 2
#                      before any spawn or write, "is an input file of this run"). Without --out no file is left
#                      on disk. With or without --out, each driver run
#                      uses one temp file, ${TMPDIR:-/tmp}/deopt-diff.XXXXXX, removed right after (and by the EXIT
#                      trap on any other exit: a refusal, an error, SIGINT, SIGTERM or SIGHUP); SIGKILL, or a signal
#                      inside $(mktemp) before the script has the file's name, can leave one deopt-diff.XXXXXX behind.
#                      SIGINT / SIGTERM / SIGHUP during a driver run SIGKILLs that run at once (its output is never
#                      read), then "deopt-diff: interrupted (SIG<NAME>)" + VERDICT NO-VERDICT on stderr (and as the
#                      last two lines of DIR/report.txt once it has its head), exit 2; a signal after FINAL is set
#                      (the step right after the verdict line) changes nothing; one that lands while the verdict line
#                      is still being written ends exit 2 with a second VERDICT NO-VERDICT line. A signal during the
#                      --version / --v8-options probes or ref / file staging takes effect when that step ends. A driver
#                      run reads the caller's stdin.
#                      Ref / file mode (required): also DIR/stage, absent or an empty directory (see Ref / file mode).
#   --before-ref REF   ref mode: the before side is --module as committed at REF (a commit-ish, resolved to its full
#                      sha; never starting with -). Goes with --after-ref.
#   --after-ref REF    ref mode: the after side, the same way. Both refs are required.
#   --module REL       ref mode (required): the module's path from the repo root (e.g. src/Thing.js): relative, no
#                      empty, . or .. segment; at each ref it must be a blob (`git cat-file -t`).
#   --before FILE      file mode: the before module, a FROZEN copy (see Frozen "before" below). Goes with --after;
#                      never with --before-ref / --after-ref, never with --module.
#   --after FILE       file mode: the after module (the live working-tree file may be given); NAME = its file name.
#   --driver FILE      ref / file mode (required): ONE driver that imports the module as './NAME' or "./NAME" (NAME =
#                      the file name of --module, or of --after); its own file name must differ from NAME.
#   --repo DIR         the git repo. Ref mode: the refs and --module are read there (default: the repo around the
#                      current directory). File mode: one more <top> for the Frozen "before" check below.
#   --self-test        canned checks (trace text through the record awk, judge and diff_fn, then this script end to
#                      end with a fake node that counts spawns, then the ref / file modes on a temp git repo): one
#                      "ok <label>" or "FAIL <label>: <got>" line per check, then "self-test: <C> check(s) ok" (exit 0)
#                      or "self-test: <n> check(s) FAILED" (exit 1)
#   --fixtures DIR     with --self-test only: also the 17 fixture rows F1-F17 ("ok fixture ..."), read from the real
#                      node v26.8.2 traces in DIR (test/fixtures/deopt-diff/node-26.8.2; each <driver>.txt through the
#                      record awk and the tier section, deopt.txt and mono.txt end to end through the fake node: no
#                      real node spawn), so a clean run counts 17 more checks. A missing or unreadable <driver>.txt
#                      is one more "FAIL fixture <driver>.txt: missing or not a readable file" line (exit 1), and
#                      the rows reading it get empty text, so some of them fail too.
#   -h, --help         this text (exit 2)
#   Each value option is given at most once and never empty; --fn / --runs / --v8-flags / --node / --ablate / --fixtures
#   and an option name take no newline or CR, --out and the DRIVER paths no newline or CR, and --fn no empty entry (stray
#   comma). --self-test with any other
#   value option or a positional argument exits "--self-test takes only --fixtures DIR"; --fixtures without
#   --self-test exits "--fixtures goes
#   with --self-test"; DIR with a newline exits "--fixtures: a newline is not allowed", and DIR that is not a
#   readable, searchable directory "--fixtures: not a readable directory: DIR". --self-test / --help take no =value.
#   A ref pair and a file pair are exclusive, and --ablate goes with neither;
#   --driver / --module / --repo go only with a ref / file pair; the seven
#   ref / file values take no newline or CR.
#
# DRIVER (driver mode): exactly two existing readable files (ref / file mode: no DRIVER path; each side runs its
#   staged copy of --driver; ablate mode: exactly one, run on both legs), each run as
#   `node [v8 flags] --trace-deopt-verbose --trace-opt --no-concurrent-recompilation [FLAG] DRIVER`
#   ([FLAG]: the ablated leg of --ablate only)
#   with cwd = its directory, NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped
#   (unset at start, for every spawn), stderr merged into stdout, written to one temp file (see --out), which is
#   then read through tee (to the --out raw file, else /dev/null), tr (every NUL byte becomes `?`; the raw file keeps
#   the NUL) and awk (keeps the trace lines, every line holding `, function index ` (the last piece of a Wasm
#   function name with a line break), and for the tier section every line holding `;;; deoptimize at ` or
#   `@@LITE-MARK` anywhere). The kept text of every run is held in memory: dense markers grow it. One run per side per
#   k serves every fn; runs alternate before / after (ablate mode: base / ablated) for k = 1..N.
#   The driver's stdout and stderr go to a regular temp file, never to a pipe: once JS touches process.stdout on a
#   pipe, node makes it non-blocking and V8's own writes to a full pipe are dropped while the run still ends cleanly.
#   The file is read after the driver has ended, then 64 KiB of spaces are appended to it (never to raw/) and it is
#   removed right after: a TMPDIR still full when the run ends fails that append, NO-VERDICT ("append exited <rc>").
#   Known limits of that file: a disk or quota on TMPDIR that was full during the run and freed before that check can
#   still cut it. Only a file-size limit was tested, no real full disk, so node's status there is unknown: if it still
#   ends with status 0, a bailout line cut after its `[bailout (kind: ` or a marking line cut after its
#   `[marking dependent code` reads as X (NO-VERDICT), but a cut at a line boundary, inside a bailout line's first 16
#   bytes or a marking line's first 23 bytes, or in a `[completed compiling ` line's first 23 bytes loses that record
#   and every one after it with no sign (a lost E record can only reach the guard or the null control, a lost D or I
#   record can turn a DIFF into SAME; in ablate mode a leg that so reaches the guard can read DIFF). A driver that
#   reopens /dev/stdout (Linux: a new file description at offset 0 on
#   the regular file) can overwrite what was already printed there.
# fn: a short V8 name, ^[A-Za-z_$][A-Za-z0-9_$]*( [A-Za-z_$][A-Za-z0-9_$]*)?$ (e.g. add, get value). Never
#   qualified (Store.add). A repeated fn is refused. Matching is EXACT on the name between `<JSFunction ` and ` (sfi = `
#   (a marking line: between `<SharedFunctionInfo ` and `>) (opt id `): add never matches addX, ad or Store.add, get
#   never matches get value; node internals of other names are never counted.
# Records (E / D / I only from trace lines that start with `[`; addresses, sfi, opt id, bytecode offset, deopt exit,
#   deltas, pc, timings and paths are never part of a record):
#   E <fn>@<tier>[-OSR]              one per `[completed compiling ... <JSFunction fn ...> (target T)[ OSR] - took`
#   D <fn>@<tier><TAB><kind> (<reason>)   one per `[bailout (kind: K, reason: R): begin. deoptimizing ...
#                                    <JSFunction fn ...>, ... <Code T>, ...]`, K ~ ^deopt-[a-z]+$, T ~ ^[A-Z_]+$,
#                                    R non-empty, no tab, CR, `[` or `]`, cut at the first `): begin. deoptimizing `
#   I <fn>@<KIND><TAB><reason>       one per `[marking dependent code 0x.. <Code KIND> (0x.. <SharedFunctionInfo
#                                    fn>) (opt id N) for deoptimization, reason: R]`, KIND ~ ^[A-Z_]+$, R = the text
#                                    after `, reason: ` up to the final `]`, non-empty, no tab, CR, `[` or `]`; an
#                                    on-stack invalidation gives this I and a D `deopt-lazy ((unknown))`, both kept
#                                    (MEASURED on V8 12.4 / 13.6 / 14.6 / 15.6)
#   X <why>                          a line naming fn that cannot be read: a `[bailout` or `[completed compiling `
#                                    line that does not parse (e.g. "bailout: empty reason or a tab"); a line
#                                    starting `[completed compiling` with no space after it ("completed compiling:
#                                    no space after the prefix"); `[bailout` / `[completed compiling` text after
#                                    other output on the same line ("trace text not at line start"; a NUL byte
#                                    counts as other output: `abc<NUL>[bailout` and `<NUL>[bailout` are X too).
#                                    A line starting `[marking dependent code` that names fn and is not a whole
#                                    I line ("marking: <why>", <why> = no space after the prefix, no code object,
#                                    code kind, malformed function, function name, opt id, no for-deoptimization
#                                    text, text after the reason, empty reason or a tab, CR or bracket in the
#                                    reason); a whole marking line naming fn after other output ("trace text not
#                                    at line start").
#                                    For EVERY fn (the line does not say whose it is): a line starting `[bailout
#                                    (kind: ` that names no fn and is not a whole bailout line (`[bailout (kind: ..):
#                                    begin. deoptimizing 0x.. <JSFunction .. (sfi = 0x..)>, 0x.. <Code T>, ..]`)
#                                    nor a whole head of a Wasm deopt (below), or
#                                    holds a second `[bailout (kind: ` after its own, and such a torn `[bailout (kind: `
#                                    text after other output on the same line (a `[bailout end. ..` prefix counts)
#                                    ("bailout: torn trace line": another thread wrote into the line; a glued WHOLE
#                                    bailout line with no second head
#                                    is X "trace text not at line start" when it names fn, else ignored); a
#                                    `[compiling method ` line with `, mode: ConcurrencyMode::kConcurrent` ("background
#                                    compile (--no-concurrent-recompilation overridden by a V8 flag implication)": a
#                                    compile off the main thread makes the deopt trace a race)
#                                    For EVERY fn: a line starting `[marking dependent code` that holds a
#                                    second such head or names no fn and is not whole, and such a head after
#                                    other output whose tail is not whole ("marking: torn trace line").
#                                    A malformed line that names one fn reads "marking: torn trace line" for every other
#                                    fn, unless only its reason or its function name is at fault. A line torn by these
#                                    rules stays X for every fn when a glued WHOLE bailout line (above) is part of it.
#                                    For EVERY fn (V8 prints a function name raw, line breaks included, so a name can
#                                    hold text that looks like trace lines): a line starting `[marking 0x`,
#                                    `[manually marking 0x`, `[compiling method 0x`, `[completed compiling 0x` or
#                                    `[disabled optimization for 0x` that holds ` (sfi = ` more than once
#                                    ("compile: a second (sfi = in the line") or is not whole: cut by a line break, or
#                                    not ending as V8 ends that kind of line ("compile: torn trace line"; a
#                                    `[completed compiling ` line naming fn keeps its own <why>). A name ending
#                                    ` (sfi =` shares its last blank with V8's own ` (sfi = ` and is not seen as a
#                                    second one: the line reads as whole, and is X ("malformed function") only for
#                                    the fn named before that text. One bailout record
#                                    runs from its `[bailout (kind: ` text, at line start or glued after other output,
#                                    to the next line starting `[bailout end.`: any other line starting with `[` in
#                                    between is X ("bailout: trace line inside a bailout record"), and so is a
#                                    `[bailout end.` line with no open record
#                                    ("bailout: end line without a begin line").
#                                    A Wasm deopt has its own head: `[bailout (kind: .., reason: .., type: Wasm):
#                                    begin. deoptimizing <name>, function index N, bytecode offset N, deopt exit N, FP
#                                    to SP delta N, pc 0x..]`. A whole one at line start is skipped and not counted,
#                                    and its record runs to its end line as above. V8 prints this name raw too, so for
#                                    EVERY fn two more lines are X ("bailout: torn trace line"): any other line that
#                                    holds such a head's text up to `begin. deoptimizing ` (glued after other output,
#                                    cut by a line break in the name, or with a `[` or `]` in the name), and any other
#                                    line that ends as such a head does from `, function index ` on (the last piece of
#                                    a name with a line break). `wasm-function[N]`, V8's text for a function without a
#                                    name, is read; a real name with a bracket (C++ `operator[]`, Rust `<[T]>`) is not,
#                                    so a program that deopts such a function reads NO-VERDICT.
# Report lines (after "before  <abs path>  sha256/8 <x>" and "after   <abs path>  sha256/8 <x>"; ref / file mode: the
#   head in Ref / file mode below; ablate mode: "driver  <abs path>  sha256/8 <x>", and after the mode line
#   "ablate  <FLAG>  (node default: <value>)"; run 1). In ablate mode every line below says base for before and
#   ablated for after:
#   "  <fn>: before <e> optimized compile(s) [<unit> x<n>, ..], <d> deopt(s), <i> invalidation(s)" (the same for after;
#   no [..] when e is 0; not printed for a side whose run 1 did not finish cleanly)
#   "  <fn>: SAME -- identical deopt multiset (before <d> deopt(s), <i> invalidation(s) | after <d> deopt(s), <i>
#   invalidation(s))"
#   "  <fn>: DIFF -- deopt multiset differs (before <d> deopt(s), <i> invalidation(s) | after <d> deopt(s), <i>
#   invalidation(s))", then per record whose count differs:
#     "    before=<n> after=<m>  [<fn>@<tier>] <kind> (<reason>)"
#     "    before=<n> after=<m>  [<fn>@<KIND>] dep-invalidate (<reason>)"   for an I record
#     "    base=<n> ablated=<m>  [not compiled: inlined only or never optimized]"   ablate mode only, for that state
#   "  <fn>: NO-VERDICT -- <before|after|base|ablated>: <reason>" (one line per side that has a reason below)
# NO-VERDICT reasons (per side, first that applies; the first two are checked run by run, k = 1..N):
#   cannot read driver output in run <k> (<mktemp|tee|tr|awk|append> exited <rc>)
#                                    (in one run the first failure in the order awk > tr > tee > append > driver exit
#                                    is named: a failed awk before a failed tr, a failed tr before a failed tee, a
#                                    failed tee before a failed append, a failed append before the driver exit; a
#                                    failed mktemp means that run's driver never started)
#   driver exited <rc> in run <k>
#   unparseable trace line naming '<fn>' in run <k>: <why>      (<why> = the first X record)
#   null control: run <k> differs from run 1 (<n> record(s) differ, first: run 1 x<a> | run <k> x<b>  [<unit>] <line>)
#                                    (E, D and I records of runs 2..N each compared with run 1)
#   invalidation of '<fn>' without an optimized compile in run 1
#                                    (an I record and no E record: V8 marked code whose compile was not seen; run 1
#                                    only, the null control has made runs 2..N equal)
#   no optimized compile of '<fn>' in run 1 (no E and no D record: never optimized, inlined only, or no such name)
#                                    (ablate mode, on one leg with no reason on the other: not a reason but the
#                                    compared state above, DIFF)
# NO-VERDICT over every fn (ref / file mode; one line after the fn lines):
#   "  NO-VERDICT -- before and after modules are byte-identical: the DIFF is run-to-run noise"
#                                    (the NOTE case below with a DIFF verdict: both sides are the same program, so
#                                    the DIFF becomes NO-VERDICT, exit 2; SAME and NO-VERDICT stay as they are)
# Then the tier section (below), a blank line and "VERDICT <SAME|DIFF|NO-VERDICT>".
# Verdict, over every fn (NO-VERDICT > DIFF > SAME): exit 0 SAME, 1 DIFF, 2 NO-VERDICT. If both sides pass, the run-1
#   D and I multisets are compared. A MAGLEV I record is dropped only when the same event (one unbroken group of
#   `[marking dependent code` lines, no other line starting with `[` between them) also holds a TURBOFAN_JS (or
#   TURBOFAN) line with the same sfi address, the same reason and a higher opt id: that newer code had replaced it,
#   and a full GC can remove its line. Addresses are compared only inside one group. Every refused argument exits 2
#   before any node is spawned and before anything is written to disk, except a --v8-flags allowlist refusal
#   (lib/v8flags.sh) and an --ablate FLAG refused against the listing: they exit 2 after the --version and --v8-options
#   spawns, an --ablate FLAG without effect after 1 spawn more (2 with --v8-flags), before anything is written.
#   Spawns: one
#   `node --version` (a failing one exits 2 before anything is written), one `node --v8-options` (NODE_OPTIONS,
#   NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped; a failing one, or one that lists no V8
#   flag, exits 2 before anything is written), then 2 x runs driver runs: 2 + 2 x runs in all (8 at --runs 3).
#   With --ablate one more `node .. --v8-options` with FLAG, 3 + 2 x runs in all (9 at --runs 3), and with --ablate
#   and --v8-flags another one without FLAG, 4 + 2 x runs in all (10 at --runs 3); a failing one
#   exits 2 before anything is written.
# Ref / file mode: --out DIR is required; DIR/stage must be absent or an empty directory (a DIR/stage that is not a
#   directory exits 2 "--out: DIR/stage exists and is not a directory"). After the --version and --v8-options spawns,
#   DIR/stage/before and DIR/stage/after each get that side's module as NAME (ref mode: `git cat-file blob <sha>:REL`,
#   plumbing, no textconv; file mode: a cp, so an edit after staging cannot leak in) plus a copy of --driver, and each
#   side's driver runs there (cwd = DIR/stage/<side>). One module file per side: a module with relative imports of its
#   own fails closed (its driver exits non-zero: NO-VERDICT). The staged copies take the module format (type) of the
#   nearest package.json above DIR: a CommonJS .js module under a --out inside a "type":"module" project fails closed as
#   "driver exited 1" (node's own error is in DIR/raw/<side>/run.1.txt); put DIR outside that project or name the
#   module .cjs / .mjs. Head: "before  <REF> @ <sha 12>  <REL>  sha256/8 <x>" (ref)
#   or "before  <abs FILE>  sha256/8 <x>" (file), x = the staged copy's, the same for after, then
#   "driver  <abs --driver>  sha256/8 <x>", and when the two staged modules are byte-identical
#   "NOTE    before and after modules are byte-identical: this run is a null control (expect SAME)".
#   The mode line says "diff (ref)" or "diff (file)". Spawns, lines and verdict as in driver mode, plus the
#   byte-identical NO-VERDICT above; DIR holds report.txt, raw/ and stage/ (2 x runs + 5 files). Every ref / file
#   refusal exits 2 before any spawn and before anything is written to DIR.
# Frozen "before" (file mode): --before must be a FROZEN copy. It is refused with NO-VERDICT when it, or the end of
#   its symlink chain, is git-tracked, or when it is the same file (device:inode) as a tracked <top>/Signal.js,
#   <top>/<same name> or <top>/<--after's name>, <top> = the repo around the current directory, around --after
#   and its link target, around --before and its link target, and --repo; or when it is the same file as --after
#   (-ef: a hard link or symlink, anywhere). Ref and file
#   modes need git (file mode for this check). Both refuse a set GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE,
#   GIT_OBJECT_DIRECTORY, GIT_COMMON_DIR or GIT_CEILING_DIRECTORIES (each can make a tracked --before read as
#   untracked): each repo is found from its path. Ref mode is frozen by construction (both sides from git objects).
#   A git error while checking whether --before is tracked, or while finding the work tree around the current
#   directory, --after or --before (safe.directory "dubious ownership", a broken .git file, a bad config, a corrupt
#   index) exits 2: "--before: git failed while checking whether FILE is tracked (<git's first line>)"; a --repo git
#   cannot read exits 2 before this check: "--repo is not a git work tree: DIR". A chain the kernel followed but the
#   walk cannot finish (a race) exits 2 too: "--after: cannot resolve its symlink chain: FILE" (--after is a symlink)
#   and "cannot resolve the directory of P (a link in the symlink chain of ARG)" (ARG = the --before value).
# Not detected: a deopt or a dependent-code invalidation of an inlined function counts only for the compiled function
#   named on the trace line (its caller); on Node 22 every dependency group prints the same reason
#   (`code dependencies`), so switching between two groups on the same code reads SAME; a full GC between tier-up and
#   the invalidation can remove every marking line of a function the driver does not use after it (seen on Node 22,
#   24, 26 and 27), so a pair where only one side collects can read DIFF, and one where both collect can read SAME;
#   a marking line cut inside its first 23 bytes, or with its head lost, leaves no sign; a driver that itself prints
#   trace-like text (`[bailout` / `[completed compiling ` / `[marking dependent code`) at line start is read as V8
#   trace output, and one that prints `[marking dependent code` anywhere in a line can read NO-VERDICT for every fn; a
#   driver that closes fd 1 and fd 2 (or re-points them) before it deopts or invalidates: V8's trace after that is
#   lost and the run still exits 0; two closures of one source function, one on MAGLEV and one on TURBOFAN_JS code,
#   invalidated by one event: the trace does not tell them apart, the MAGLEV record is dropped and the pair can read
#   SAME; a worker_threads Worker: its records count as the main thread's (the trace has no thread id), and a Worker's
#   line inside another thread's bailout record is refused; a name that completes V8's own text: a function name, or a
#   script name (V8 prints a `vm` filename raw after `;;; deoptimize at <`), that forges a complete, balanced begin /
#   end pair inside a bailout record, or a function name that brings the whole end of the only kind of line V8 prints
#   it in (a function marked but never compiled, or `[disabled optimization for`), or a Wasm function name that
#   completes its own head, closes that record, writes whole trace lines (each deopt record complete) and opens a new
#   whole Wasm head (any other Wasm function name that holds a line break is refused), is not excluded and can forge a
#   record.
# Not an invalidation (MEASURED on V8 12.4 / 13.6 / 14.6 / 15.6, no marking line): a changed top-level `let` of an ES
#   module read by optimized code; `sample[0] = 1.5` on an array literal the function returned; a second invalidation of
#   code already marked (code optimized again is marked again, so one run can hold two). A field representation change
#   of another instance is caught at the next call as `deopt-eager (wrong map)`, a D record.
# Not detected (ref / file mode): a driver that reaches the live module by another path (an absolute path, or a
#   package self-reference) instead of './NAME'; a hard link of --before to a tracked file that is not --after,
#   <top>/Signal.js, <top>/<same name> or <top>/<--after's name> (a tracked hard link in --before's directory or
#   below is refused, and the refusal says "git-tracked" although that name itself is not tracked; a hard link
#   elsewhere in the repository, under a name the other rules miss, stays undetected; a name git matched ignoring
#   case (a case-sensitive file system, a tracked sibling that differs only in case) is not swept, so a hard link
#   under such a name stays undetected too); a tracked link inside --before's symlink chain that lies outside the
#   directories of --before and of the chain's end and below them (inside those trees a tracked hard link or
#   symlink to the file is refused as "git-tracked" by the inode sweep);
#   and a .git that git does not recognise as a
#   repository (unreadable, a corrupt HEAD, no objects/: git answers "not a git repository") reads as no repository,
#   so a tracked --before inside it is not refused. Known gap, as in bytecode-budget: refs/replace
#   swaps the staged blob (a `git replace` of a ref's blob stages the replacement, and the head's sha256/8 is the
#   replacement's). The import check strips // and /* */ comments and needs import, from or require before the quoted
#   './NAME' on one line: a plain string holding that text passes it (Known limit, like the absolute path above);
#   only the first quoted './NAME' of each quote style on a line is tested, so
#   `const x = './mod.js'; import './mod.js';` is refused; an import split over two lines, or after a comment
#   marker inside a string, is refused.
# Refused (ref / file mode, lib/stage.sh; exit 2 before any spawn or write, as in bytecode-budget): a --module that
#   is not a regular file in git at a ref (a TRACKED SYMLINK is mode 120000: "is not a regular file in git (mode
#   120000)"); a module and --driver whose file names are equal up to ASCII case (one file on a case-insensitive
#   file system); a module or --driver file name with a non-ASCII byte (a Unicode case or NFC / NFD fold); a
#   --driver whose directory bash's cd resolves to another file than the one read (a symlink before '..': a decoy
#   driver would be staged); a --before or --after whose directory bash's cd resolves to another file than the one
#   read (a symlink before '..': "--before: cannot resolve the directory of FILE", the header would name a decoy
#   path); a DIR/stage that is a symlink ("is a symlink"; a dangling one is "exists and is not a
#   directory"); and an unreadable, unsearchable or unwritable DIR/stage, refused as "is not empty" even when it is
#   empty. A --before, --after or --driver value that starts with '-' is read as the file ./<value>, never as an
#   option. An existing DIR that is not writable or not searchable and has no DIR/stage is refused too (exit 2, before
#   any spawn or write): "--out: cannot create DIR/stage (DIR is not writable)".
# Tier section: read from run 1 of each side, printed after the fn lines (and the byte-identical NO-VERDICT line)
#   in every report that reaches VERDICT. Every line starts "tier    " and none holds " -- " (a " -- " in a reason
#   or file name prints as " - - "): "tier    REPORTED: run 1 of each side, never part of the verdict", then per
#   fn in --fn order its before lines, then its after lines (<side> = before / after; ablate mode: its base lines,
#   then its ablated lines, <side> = base / ablated); one side's lines, in this order:
#   "tier    <fn>  <side>  compiles MAGLEV a, MAGLEV-OSR b, TURBOFAN_JS c, TURBOFAN_JS-OSR d[, <unit> n, ..]"
#   "tier    <fn>  <side>  cycles <c>: <seq>"   seq = run 1's E (as its unit) and D (as deopt) records in order,
#                                    joined " > ", cut after 16 with " > .."; none when empty; c = D records with a
#                                    later E
#   "tier    <fn>  <side>  deopt <i>/<d>: <unit> <kind> (<reason>), bytecode offset <o>, at <file>:<l>:<c>[ inlined
#                                    at <file>:<l>:<c>]"   one per D record; <file> = the base name; the position
#                                    is the first line holding `;;; deoptimize at ` (anywhere in the line) after the
#                                    bailout line and before the next line-start `[` line: ", no source position"
#                                    when there is none, ", source position unreadable" when it does not parse
#   "tier    <fn>  <side>  deopts unreadable (<a> bailout line(s), <d> D record(s))"   instead of the deopt lines
#                                    when the line-start `[bailout` lines naming fn, the <a> of them whose bytecode
#                                    offset reads and the <d> D records are not one count
#   "tier    <fn>  <side>  ops until TURBOFAN_JS: after op <a>, before op <b>"   a = the last marker before fn's
#                                    first `[completed compiling` line of fn with `(target TURBOFAN_JS)` or node
#                                    22's `(target TURBOFAN)`, OSR or not; b = the first marker after it; or
#                                    "after op <a>", "before op <b>", "not compiled in run 1 (last marker op <n>)",
#                                    "no @@LITE-MARK op lines", "markers unreadable (<why>)"
#   "tier    <fn>  <side>  not reported (run 1: <rc>)"     instead of the side's lines when its run 1 did not
#                                    exit 0 (<rc> = the driver exit, or "<mktemp|tee|tr|awk|append> <rc>")
#   "tier    <fn>  <side>  unreadable (awk exited <rc>)"   instead of the side's lines when the section's awk
#                                    exits non-zero, prints nothing, or prints a line not starting "tier    " (rc 0
#                                    for a clean exit); the verdict and exit stand
# Marker protocol (tier section): the driver writes `@@LITE-MARK op <n>` at line start (n = ops done so far, 1-15
#   digits, strictly increasing), recommended with fs.writeSync(1, ...). A line starting `@@LITE-MARK op` and then
#   end of line or a byte that is not a letter, digit, `_` or `-` is an op line: one that is not exactly
#   `@@LITE-MARK op <n>`, or whose n is not above the last n, reads "markers unreadable (<why>)", as does
#   `@@LITE-MARK` after column 1 of any kept line. Any other line starting `@@LITE-MARK` is ignored (e.g.
#   `@@LITE-MARK start`, `@@LITE-MARK opx 5`, `@@LITE-MARKop 7`, `@@LITE-MARK  op 6`).
# Not detected (tier section): an asynchronous marker writer (console.log, process.stdout.write) is not proven to
#   keep its order against the trace under a full pipe (a 20/20 in-order probe per writer at 1454 bytes per run
#   does not separate the writers); ops are only as fine as the marker spacing.
# Tier (tier section): REPORTED, gates nothing; it never moves the exit code or a verdict line.
# Tier: on a user driver the verdict is STATISTICAL (deopts follow tier-up timing; run it under the host quiet
#   lock); --self-test is DETERMINISTIC (canned text and a fake node), and so is --self-test --fixtures DIR (recorded
#   traces and the fake node). The natives pair is DETERMINISTIC too: DIR's deopt.mjs and mono.mjs on a real node,
#   `--fn add --v8-flags --allow-natives-syntax deopt.mjs mono.mjs` exits 1 DIFF and deopt.mjs against a
#   byte-identical copy exits 0 SAME (npm test asserts the exit codes on every node, the exact lines on
#   node v26.8.2 only).
#   The invalidation pair is DETERMINISTIC on the same terms: DIR's l9-p5-proto.mjs and l9-p5-nomut.mjs,
#   `--fn target --v8-flags --allow-natives-syntax l9-p5-proto.mjs l9-p5-nomut.mjs` exits 1 DIFF (a dependent-code
#   invalidation only before) and l9-p5-proto.mjs against a byte-identical copy exits 0 SAME.
# Tier (ref / file mode): STATISTICAL on the same terms (each staged side is a user driver; its null control stays),
#   while the staging, the refusals and the byte-identical NO-VERDICT are DETERMINISTIC, gated in npm test by the
#   --self-test ref / file rows (a temp git repo and a fake node; with no git on PATH they are one FAIL line and
#   --self-test exits 1).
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
trap 'rc=$?; if [[ -z $FINAL ]]; then set +e; [[ -n $DIED ]] || printf "deopt-diff: unexpected error (exit %s)\nVERDICT NO-VERDICT\n" "$rc" >&2; exit 2; fi' EXIT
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
  DIED=1; printf 'deopt-diff: interrupted (SIG%s)\nVERDICT NO-VERDICT\n' "$1" >&2; exit 2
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

# trace lines starting with `[` -> E / D / I / X records of the functions named EXACTLY fn (see the header).
# fn is only ever compared with == or found with index(), never used as a regex.
# shellcheck disable=SC2016
DEOPT_AWK='
function names(s,   t, p, c) {                    # 1 iff s has <JSFunction fn followed by " (sfi = ", ">" or EOL
  t = "<JSFunction " fn
  while ((p = index(s, t)) > 0) {
    s = substr(s, p + length(t)); c = substr(s, 1, 1)
    if (s == "" || c == ">" || substr(s, 1, 8) == " (sfi = ") return 1
  }
  return 0
}
function head(r,   p) {                           # r = text after "<JSFunction ": sets NM and REST; 0 if malformed
  p = index(r, " (sfi = "); if (p < 2) return 0
  NM = substr(r, 1, p - 1); r = substr(r, p)
  if (!match(r, /^ \(sfi = 0x[0-9a-fA-F]+\)>/)) return 0
  REST = substr(r, RLENGTH + 1); return 1
}
# marking lines name fn by its SharedFunctionInfo; the text after the name ends it exactly (fn=foo is not foo>bar)
function snames(s) { return index(s, "<SharedFunctionInfo " fn ">) (opt id ") > 0 }
function whole(s) {                               # 1 iff s is one whole marking line, of any function
  return s ~ /^\[marking dependent code 0x[0-9a-fA-F]+ <Code [A-Z_]+> \(0x[0-9a-fA-F]+ <SharedFunctionInfo.*>\) \(opt id [0-9]+\) for deoptimization, reason: .*\]$/ && index(substr(s, 24), "[marking dependent code") == 0
}
function cwhole(s) {                              # 1 iff s is one whole compile line: the exact end V8 gives its kind
  if (s ~ /^\[(manually )?marking 0x/) return s ~ /^\[(manually )?marking 0x[0-9a-fA-F]+ <JSFunction.* \(sfi = 0x[0-9a-fA-F]+\)> for (optimization to [A-Z_]+, ConcurrencyMode::k[A-Za-z]+(, reason: .*)?|optimized recompilation because --always-turbofan)\]$/
  if (s ~ /^\[compiling/) return s ~ /^\[compiling method 0x[0-9a-fA-F]+ <JSFunction.* \(sfi = 0x[0-9a-fA-F]+\)> \(target [A-Z_]+\)( OSR)?, mode: ConcurrencyMode::k[A-Za-z]+\]$/
  if (s ~ /^\[disabled/) return s ~ /^\[disabled optimization for 0x[0-9a-fA-F]+ <SharedFunctionInfo.*>, reason: .*\]$/
  return s ~ /^\[completed compiling 0x[0-9a-fA-F]+ <JSFunction.* \(sfi = 0x[0-9a-fA-F]+\)> \(target [A-Z_]+\)( OSR)? - took .*\]$/
}
# the I records of one event (an unbroken group of marking lines) are held: H = the record, HM = 1 iff MAGLEV, HO =
# its opt id, HK = its sfi and reason; TOP[HK] = the highest opt id of a TURBOFAN_JS (node 22: TURBOFAN) line of the
# group. An X met while records are held waits with them, so the records keep the order of their lines
function x(why) { if (NH > 0) { H[++NH] = "X " why; HM[NH] = 0 } else print "X " why }
function flush(   i) {                            # the event is over: print it, less each MAGLEV I that newer code replaced
  for (i = 1; i <= NH; i++) {
    if (HM[i] && (HK[i] in TOP) && TOP[HK[i]] > HO[i]) continue
    print H[i]
  }
  NH = 0; split("", TOP)
}
# V8 marks all code that depends on one change in one go, so any other trace line ends the event. Output that does not
# start with `[` (a marker, a `;;;` line, glued text) does not. Two events with no `[` line between them read as one:
# no compile lies between them, so the newer code was already there at the first one and the drop is right
substr($0, 1, 1) == "[" && substr($0, 1, 23) != "[marking dependent code" && NH > 0 { flush() }
# one bailout record: from its head (at line start or glued) to the next line starting `[bailout end.`. V8 prints
# function names raw in between, so a `[` line in there can be the text of a name: refused for every fn
substr($0, 1, 13) == "[bailout end." { if (!OPEN) { x("bailout: end line without a begin line"); next } OPEN = 0 }
OPEN && substr($0, 1, 1) == "[" { x("bailout: trace line inside a bailout record"); next }
/\[bailout \(kind: / { OPEN = 1 }
# a Wasm deopt has its own head, which names no <JSFunction: a whole one gives nothing. V8 prints its prefix in one piece, the
# name raw, then its tail: the first line of a genuine record holds the prefix, the last piece of the name ends in the tail,
# and each is a whole head at line start or X. A name with whole heads at both ends passes (Not detected, in the header)
/^\[bailout \(kind: [a-z-]+, reason: [^][]*, type: Wasm\): begin\. deoptimizing (wasm-function\[[0-9]+\]|[^][]*), function index [0-9]+, bytecode offset [0-9]+, deopt exit [0-9]+, FP to SP delta [0-9]+, pc 0x[0-9a-f]+\]$/ { next }
/\[bailout \(kind: [a-z-]+, reason: [^][]*, type: Wasm\): begin\. deoptimizing / { x("bailout: torn trace line"); next }   # the Wasm prefix V8 prints itself, but not a whole Wasm head
/, function index -?[0-9]+, bytecode offset -?[0-9]+, deopt exit -?[0-9]+, FP to SP delta -?[0-9]+, pc 0x[0-9a-f]+\]$/ { x("bailout: torn trace line"); next }   # the last piece of a Wasm function name that holds a line break
# run evidence, not a flag name (V8 implications can override --no-concurrent-recompilation): a compile job V8 ran off the
# main thread makes the deopt trace a race. Only the compile line: V8 prints `[marking ...` with kConcurrent on every run
substr($0, 1, 18) == "[compiling method " && index($0, ", mode: ConcurrencyMode::kConcurrent") > 0 { x("background compile (--no-concurrent-recompilation overridden by a V8 flag implication)"); next }
# a compile line whose function name holds a line break or a second ` (sfi = ` can have forged lines around it:
# refused for every fn. A cut `[completed compiling ` line naming fn falls through: the rule at the end names what is
# wrong with it
/^\[(marking|manually marking|compiling method|completed compiling|disabled optimization for) 0x/ {
  p = index($0, " (sfi = ")
  if (p > 0 && index(substr($0, p + 8), " (sfi = ") > 0) { x("compile: a second (sfi = in the line"); next }
  if (!cwhole($0) && !(substr($0, 1, 21) == "[completed compiling " && names($0))) { x("compile: torn trace line"); next }
}
# a torn `[bailout (kind: ` head glued after other output (Q-B61-DD-GLUE; a `[bailout end. ..` prefix counts, and a second
# head after it is torn too, Q-B61-DD-TORN2): it names no fn, so it is refused for every fn; a glued WHOLE bailout line
# falls through to the rule below (names fn: "trace text not at line start"; else dropped)
(p = index($0, "[bailout (kind: ")) > 1 && (substr($0, p) !~ /^\[bailout \(kind: .*\): begin\. deoptimizing 0x[0-9a-fA-F]+ <JSFunction.* \(sfi = 0x[0-9a-fA-F]+\)>, 0x[0-9a-fA-F]+ <Code [A-Z_]+>, .*\]$/ || index(substr($0, p + 16), "[bailout (kind: ") > 0) { x("bailout: torn trace line"); next }
# `[marking dependent code` lines -> I records. A torn one (glued after other output, holding a second head, or at line
# start but not whole) may have lost the name: refused for every fn. A glued whole line is X only when it names fn. A
# whole line that does not name fn falls through, so a trace line of fn glued into it is still refused below
(p = index($0, "[marking dependent code")) > 1 && !whole(substr($0, p)) { x("marking: torn trace line"); next }
p > 1 && snames(substr($0, p)) { x("trace text not at line start"); next }
p == 1 && index(substr($0, 24), "[marking dependent code") > 0 { x("marking: torn trace line"); next }
p == 1 && !snames($0) && !whole($0) { x("marking: torn trace line"); next }
p == 1 && snames($0) {
  s = substr($0, 24)
  if (substr(s, 1, 1) != " ") { x("marking: no space after the prefix"); next }
  s = substr(s, 2)
  if (!match(s, /^0x[0-9a-fA-F]+ <Code /)) { x("marking: no code object"); next }
  s = substr(s, RLENGTH + 1); p = index(s, ">"); t = substr(s, 1, p - 1)
  if (p == 0 || t !~ /^[A-Z_]+$/) { x("marking: code kind"); next }
  s = substr(s, p + 1)
  if (!match(s, /^ \(0x[0-9a-fA-F]+ <SharedFunctionInfo /)) { x("marking: malformed function"); next }
  a = substr(s, 3, RLENGTH - 23); s = substr(s, RLENGTH + 1)
  if (index(s, fn ">) (opt id ") != 1) { x("marking: function name"); next }
  s = substr(s, length(fn) + 12)
  if (!match(s, /^[0-9]+\)/)) { x("marking: opt id"); next }
  o = substr(s, 1, RLENGTH - 1) + 0; s = substr(s, RLENGTH + 1)
  if (index(s, " for deoptimization, reason: ") != 1) { x("marking: no for-deoptimization text"); next }
  r = substr(s, 30)
  if (substr(r, length(r)) != "]") { x("marking: text after the reason"); next }
  r = substr(r, 1, length(r) - 1)
  if (r == "" || index(r, "\t") > 0) { x("marking: empty reason or a tab"); next }
  if (index(r, "\r") > 0 || index(r, "[") > 0 || index(r, "]") > 0) { x("marking: CR or bracket in the reason"); next }
  H[++NH] = "I " fn "@" t "\t" r; HM[NH] = (t == "MAGLEV"); HO[NH] = o; HK[NH] = a SUBSEP r
  if ((t == "TURBOFAN_JS" || t == "TURBOFAN") && (!(HK[NH] in TOP) || o > TOP[HK[NH]])) TOP[HK[NH]] = o
  next
}
# a line naming fn that is not a line-start `[completed compiling ` / `[bailout` line: X when it carries such text
substr($0, 1, 21) != "[completed compiling " && substr($0, 1, 8) != "[bailout" {
  if (!names($0)) next
  if (substr($0, 1, 20) == "[completed compiling") x("completed compiling: no space after the prefix")
  else if (index($0, "[bailout") > 0 || index($0, "[completed compiling") > 0) x("trace text not at line start")
  next
}
substr($0, 1, 8) == "[bailout" {
  if (!names($0)) {                               # another thread wrote into the line: the name is gone, refuse it for every fn
    if (substr($0, 1, 16) == "[bailout (kind: " && ($0 !~ /^\[bailout \(kind: .*\): begin\. deoptimizing 0x[0-9a-fA-F]+ <JSFunction.* \(sfi = 0x[0-9a-fA-F]+\)>, 0x[0-9a-fA-F]+ <Code [A-Z_]+>, .*\]$/ || index(substr($0, 17), "[bailout (kind: ") > 0)) x("bailout: torn trace line")
    next
  }
  s = $0
  if (substr(s, 1, 16) != "[bailout (kind: ") { x("bailout: no (kind: prefix"); next }
  s = substr(s, 17); p = index(s, ", reason: ")
  if (p == 0) { x("bailout: no reason"); next }
  k = substr(s, 1, p - 1); s = substr(s, p + 10); p = index(s, "): begin. deoptimizing ")
  if (p == 0) { x("bailout: no begin. deoptimizing"); next }
  r = substr(s, 1, p - 1); s = substr(s, p + 23)
  if (k !~ /^deopt-[a-z]+$/) { x("bailout: kind \047" k "\047"); next }
  if (r == "" || index(r, "\t") > 0) { x("bailout: empty reason or a tab"); next }
  if (index(r, "\r") > 0 || index(r, "[") > 0 || index(r, "]") > 0) { x("bailout: CR or bracket in the reason"); next }
  if (!match(s, /^0x[0-9a-fA-F]+ <JSFunction /) || !head(substr(s, RLENGTH + 1))) { x("bailout: malformed function"); next }
  if (NM != fn) { x("bailout: function name"); next }
  if (!match(REST, /^, 0x[0-9a-fA-F]+ <Code /)) { x("bailout: no code object"); next }
  s = substr(REST, RLENGTH + 1); p = index(s, ">"); t = substr(s, 1, p - 1)
  if (p == 0 || t !~ /^[A-Z_]+$/) { x("bailout: code tier"); next }
  if (substr(s, p, 3) != ">, " || index(s, "]") != length(s) || index(s, "[") > 0 || index(s, "\r") > 0) { x("bailout: after code tier"); next }
  print "D " fn "@" t "\t" k " (" r ")"; next
}
substr($0, 1, 21) == "[completed compiling " {
  if (!names($0)) next
  s = substr($0, 22)
  if (!match(s, /^0x[0-9a-fA-F]+ <JSFunction /) || !head(substr(s, RLENGTH + 1))) { x("completed compiling: malformed function"); next }
  if (NM != fn) { x("completed compiling: function name"); next }
  if (!match(REST, /^ \(target [A-Z_]+\)/)) { x("completed compiling: target"); next }
  t = substr(REST, 10, RLENGTH - 10); r = substr(REST, RLENGTH + 1)
  if (index(r, "]") != length(r) || index(r, "[") > 0 || index(r, "\r") > 0) { x("completed compiling: after target"); next }
  if (r ~ /^ OSR - took .*\]$/) t = t "-OSR"
  else if (r !~ /^ - took .*\]$/) { x("completed compiling: after target"); next }
  print "E " fn "@" t; next
}
END { flush() }
'

# cold path, REPORTED tier (run 1 of one side, after the verdict lines; never part of the verdict): -v fn side,
# ARGV[1] = fn's DEOPT_AWK records of run 1, ARGV[2] = run 1's kept lines. Prints only lines starting "tier    ",
# none holding " -- ". Compiles / cycles from the records; per D record its bailout line's bytecode offset and the
# first `;;; deoptimize at` line before the next line-start `[` line (paired in order, only when every line-start
# `[bailout` line naming fn is read and is one D record); ops from `@@LITE-MARK op <n>` lines around fn's first
# TURBOFAN_JS[-OSR] compile line (node 22 prints the tier as `(target TURBOFAN)`: D5). An unreadable marker /
# position is named, never guessed.
# shellcheck disable=SC2016
TIER_AWK='
function names(s,   t, p, c) {                    # as DEOPT_AWK names() (its test reordered)
  t = "<JSFunction " fn
  while ((p = index(s, t)) > 0) {
    s = substr(s, p + length(t)); c = substr(s, 1, 1)
    if (s == "" || substr(s, 1, 8) == " (sfi = " || c == ">") return 1
  }
  return 0
}
function emit(s) { while (index(s, " -- ") > 0) sub(/ -- /, " - - ", s); print "tier    " fn "  " side "  " s }
function bad(why) { if (MB == "") MB = why }
function posof(s,   r, n, q, g, b) {              # text after ";;; deoptimize at " -> ", at b:l:c[ inlined at b:l:c]"
  r = ""; n = 0
  while (s != "") {
    if (n == 0 && substr(s, 1, 1) == "<") s = substr(s, 2)
    else if (n > 0 && substr(s, 1, 13) == " inlined at <") s = substr(s, 14)
    else return ", source position unreadable"
    q = index(s, ">"); if (q == 0) return ", source position unreadable"
    g = substr(s, 1, q - 1); s = substr(s, q + 1)
    if (!match(g, /:[0-9]+:[0-9]+$/)) return ", source position unreadable"
    b = substr(g, 1, RSTART - 1); sub(/.*\//, "", b)
    if (b == "") return ", source position unreadable"
    r = r (n > 0 ? " inlined at " : ", at ") b substr(g, RSTART); n++
  }
  return (n > 0 ? r : ", source position unreadable")
}
FILENAME == ARGV[1] {                               # records, in trace order (X: the verdict lines name it)
  if (substr($0, 1, 2) == "E ") {
    u = substr($0, length(fn) + 4); EV[++NE] = u
    if (!(u in CN)) { CN[u] = 0; if (u != "MAGLEV" && u != "MAGLEV-OSR" && u != "TURBOFAN_JS" && u != "TURBOFAN_JS-OSR") OT[++NO] = u }
    CN[u]++
  } else if (substr($0, 1, 2) == "D ") {
    s = substr($0, length(fn) + 4); p = index(s, "\t"); EV[++NE] = "deopt"; DR[++ND] = substr(s, 1, p - 1) " " substr(s, p + 1)
  }
  next
}
{
  if (index($0, "@@LITE-MARK") > 1) bad("@@LITE-MARK not at line start")
  if (substr($0, 1, 1) == "[") {
    PD = 0
    if (substr($0, 1, 8) == "[bailout") {
      if (!names($0)) next
      NB++; s = $0; p = index(s, "): begin. deoptimizing "); q = 0; o = ""
      if (p > 0) { s = substr(s, p); q = index(s, ", bytecode offset ") }
      if (q > 0) { o = substr(s, q + 18); q = index(o, ","); o = (q > 1 ? substr(o, 1, q - 1) : "") }
      if (o ~ /^-?[0-9]+$/) { NRD++; OF[NRD] = o; PS[NRD] = ", no source position"; PD = NRD }
    } else if (!TF && match($0, /^\[completed compiling 0x[0-9a-fA-F]+ <JSFunction /) && substr($0, RLENGTH + 1, length(fn)) == fn &&
      (s = substr($0, RLENGTH + 1 + length(fn))) ~ /^ \(sfi = 0x[0-9a-fA-F]+\)> \(target TURBOFAN(_JS)?\)( OSR)? - took .*\]$/ &&
      index(s, "]") == length(s) && index(s, "[") == 0 && index(s, "\r") == 0) { TF = 1; TA = LM }
    next
  }
  if (PD > 0 && substr($0, 1, 11) != "@@LITE-MARK" && (p = index($0, ";;; deoptimize at ")) > 0) { PS[PD] = posof(substr($0, p + 18)); PD = 0; next }
  if (substr($0, 1, 14) == "@@LITE-MARK op" && substr($0, 15, 1) !~ /[A-Za-z0-9_-]/) {
    n = substr($0, 16)
    if (substr($0, 15, 1) != " " || n !~ /^[0-9]+$/ || length(n) > 15) bad("bad op line" (NM > 0 ? " after op " LM : "") ": want @@LITE-MARK op <1-15 digits>")
    else if (NM > 0 && n + 0 <= LM + 0) bad("op " n " after op " LM)
    else { NM++; LM = n; if (TF && TB == "") TB = n }
  }
}
END {
  s = "compiles MAGLEV " (CN["MAGLEV"] + 0) ", MAGLEV-OSR " (CN["MAGLEV-OSR"] + 0) ", TURBOFAN_JS " (CN["TURBOFAN_JS"] + 0) \
    ", TURBOFAN_JS-OSR " (CN["TURBOFAN_JS-OSR"] + 0)
  for (i = 1; i <= NO; i++) s = s ", " OT[i] " " CN[OT[i]]
  emit(s)
  c = 0; p = 0; s = ""
  for (i = 1; i <= NE; i++) {
    if (EV[i] == "deopt") p++; else { c += p; p = 0 }
    if (i <= 16) s = s (i > 1 ? " > " : "") EV[i]
  }
  if (NE > 16) s = s " > .."
  emit("cycles " c ": " (NE > 0 ? s : "none"))
  if (NB != ND || NRD != NB) emit("deopts unreadable (" (NRD + 0) " bailout line(s), " (ND + 0) " D record(s))")
  else for (i = 1; i <= ND; i++) emit("deopt " i "/" ND ": " DR[i] ", bytecode offset " OF[i] PS[i])
  if (MB != "") s = "markers unreadable (" MB ")"
  else if (NM == 0) s = "no @@LITE-MARK op lines"
  else if (!TF) s = "not compiled in run 1 (last marker op " LM ")"
  else if (TA != "" && TB != "") s = "after op " TA ", before op " TB
  else if (TA != "") s = "after op " TA
  else s = "before op " TB
  emit("ops until TURBOFAN_JS: " s)
}
'

# ---------------------------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------------------------
die() { # the report gets the line only from the main shell and only once it has its head (a 0-byte report stays 0 bytes);
  # DIED first: the EXIT trap stays silent (lib/prologue.sh)
  DIED=1
  printf 'deopt-diff: %s\nVERDICT NO-VERDICT\n' "$*" >&2
  if [[ $BASH_SUBSHELL -eq 0 && -s "${REPORT:-/dev/null}" ]]; then { printf 'deopt-diff: %s\nVERDICT NO-VERDICT\n' "$*" >>"$REPORT"; } 2>/dev/null || true; fi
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

# ---------------------------------------------------------------------------------------------
# ref / file staging: a frozen copy of one module per side, beside a copy of the driver
# ---------------------------------------------------------------------------------------------
STAGE_MODE=""; STAGE_NAME=""; STAGE_DRIVER=""; STAGE_ABS_B=""; STAGE_ABS_A=""; STAGE_SHA_B=""; STAGE_SHA_A=""
stage_check() { # refuse a bad ref / file staging (no disk write); set the STAGE_* inputs of stage_write
  local side ref sha x t="" b m
  [[ -z "$BEFORE_REF$AFTER_REF" || -z "$BEFORE_FILE$AFTER_FILE" ]] \
    || die "--before-ref/--after-ref (ref mode) and --before/--after (file mode) are exclusive: give one pair"
  if [[ -n "$BEFORE_REF$AFTER_REF" ]]; then
    STAGE_MODE=ref
    [[ -n "$BEFORE_REF" && -n "$AFTER_REF" ]] || die "--before-ref and --after-ref go together"
  else
    STAGE_MODE=file
    [[ -n "$BEFORE_FILE" && -n "$AFTER_FILE" ]] || die "--before and --after go together"
  fi
  [[ ${#POS[@]} -eq 0 ]] || die "$STAGE_MODE mode takes no DRIVER paths (give --driver FILE), got ${#POS[@]}"
  # the head prints the refs and --module, and the refusals below print every one of the seven: a newline or a CR would forge lines (G-X6)
  nl_refuse "--before-ref / --after-ref / --before / --after / --module / --driver / --repo" "$BEFORE_REF" "$AFTER_REF" "$BEFORE_FILE" "$AFTER_FILE" "$MODULE" "$DRIVER" "$REPO"
  # a path value that starts with '-' is a name, never an option: refuse_live, dirname, basename and cp read ./-NAME
  [[ "$BEFORE_FILE" != -* ]] || BEFORE_FILE="./$BEFORE_FILE"; [[ "$AFTER_FILE" != -* ]] || AFTER_FILE="./$AFTER_FILE"; [[ "$DRIVER" != -* ]] || DRIVER="./$DRIVER"
  [[ -n "$OUT" ]] || die "$STAGE_MODE mode needs --out DIR (the staged copies are written to DIR/stage)"
  [[ -n "$DRIVER" ]] || die "$STAGE_MODE mode needs --driver FILE (a driver that imports the module as './<name>')"
  [[ -f "$DRIVER" && -r "$DRIVER" ]] || die "--driver not found (or not a readable file): $DRIVER"
  [[ -z "${GIT_DIR+x}${GIT_WORK_TREE+x}${GIT_INDEX_FILE+x}${GIT_OBJECT_DIRECTORY+x}${GIT_COMMON_DIR+x}${GIT_CEILING_DIRECTORIES+x}" ]] || die "GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, GIT_OBJECT_DIRECTORY, GIT_COMMON_DIR or GIT_CEILING_DIRECTORIES is set: unset it ($STAGE_MODE mode finds each repo from its path)"
  command -v git >/dev/null 2>&1 || die "$STAGE_MODE mode needs git (ref mode reads the refs; file mode checks that --before is a frozen copy)"
  if [[ -n "$REPO" ]]; then
    t=$(git -C "$REPO" rev-parse --show-toplevel 2>/dev/null) || die "--repo is not a git work tree: $REPO"
  elif [[ $STAGE_MODE == ref ]]; then
    t=$(git rev-parse --show-toplevel 2>/dev/null) || die "ref mode: the cwd is not inside a git work tree (give --repo DIR)"
  fi
  if [[ $STAGE_MODE == ref ]]; then
    [[ -n "$MODULE" ]] || die "ref mode needs --module REL (the module's path from the repo root, e.g. src/Thing.js)"
    [[ "$MODULE" != /* ]] || die "--module must be relative to the repo root, got '$MODULE'"
    case "/$MODULE/" in */./*|*/../*|*//*) die "--module must not have an empty, '.' or '..' segment, got '$MODULE'" ;; esac
    REPO="$t"
    for side in before after; do
      if [[ $side == before ]]; then ref="$BEFORE_REF"; else ref="$AFTER_REF"; fi
      [[ "$ref" != -* ]] || die "--$side-ref must not start with '-', got '$ref'"
      sha=$(git -C "$REPO" rev-parse --verify --quiet "$ref^{commit}") || die "--$side-ref: '$ref' is not a commit in $REPO (git fetch?)"
      [[ "$(git -C "$REPO" cat-file -t "$sha:$MODULE" 2>/dev/null)" == blob ]] || die "--$side-ref: $ref ($sha) has no file $MODULE"
      # the tree mode, not only the type: a tracked symlink (120000) is a blob too, and its staged text is the link target's path
      m=$(git --literal-pathspecs -C "$REPO" ls-tree "$sha" -- "$MODULE" 2>/dev/null) || m=""
      case "$m" in *$'\n'*) ;; "100644 blob "*|"100755 blob "*) m=ok ;; esac
      [[ "$m" == ok ]] || { m=${m%%[[:space:]]*}; die "--$side-ref: $MODULE at $ref is not a regular file in git (mode ${m:-none}): its staged text would not be the module"; }
      if [[ $side == before ]]; then STAGE_SHA_B="$sha"; else STAGE_SHA_A="$sha"; fi
    done
    STAGE_NAME=$(basename -- "$MODULE")
  else
    [[ -z "$MODULE" ]] || die "file mode takes no --module (the module name is --after's file name)"
    for side in before after; do
      if [[ $side == before ]]; then x="$BEFORE_FILE"; else x="$AFTER_FILE"; fi
      [[ -f "$x" && -r "$x" ]] || die "--$side not found (or not a readable file): $x"
    done
    refuse_live "$BEFORE_FILE" --before
    [[ ! "$BEFORE_FILE" -ef "$AFTER_FILE" ]] || die "--before and --after are the same file (hard link / symlink): --before must be a FROZEN copy"
    STAGE_NAME=$(basename -- "$AFTER_FILE")
    STAGE_ABS_B=$(cd -- "$(dirname -- "$BEFORE_FILE")" && pwd)/$(basename -- "$BEFORE_FILE")
    STAGE_ABS_A=$(cd -- "$(dirname -- "$AFTER_FILE")" && pwd)/$(basename -- "$AFTER_FILE")
    [[ "$STAGE_ABS_B" -ef "$BEFORE_FILE" ]] || die "--before: cannot resolve the directory of $BEFORE_FILE (a symlink before '..'?)"
    [[ "$STAGE_ABS_A" -ef "$AFTER_FILE" ]] || die "--after: cannot resolve the directory of $AFTER_FILE (a symlink before '..'?)"
  fi
  b=$(basename -- "$DRIVER")
  [[ "$STAGE_NAME" != "$b" ]] || die "the module and --driver have the same file name ($STAGE_NAME): rename the driver"
  # a case-insensitive file system (macOS, Windows) stages both under one name: refuse a pair equal up to ASCII case, on every host
  [[ "$(printf '%s' "$STAGE_NAME" | LC_ALL=C tr 'A-Z' 'a-z')" != "$(printf '%s' "$b" | LC_ALL=C tr 'A-Z' 'a-z')" ]] || die "the module and --driver have the same file name up to case ($STAGE_NAME / $b): rename the driver"
  # a non-ASCII or control byte (LC_ALL=C: [:print:] is 0x20-0x7E) can fold too (APFS: Unicode case, NFC / NFD): refuse it
  [[ "$STAGE_NAME$b" != *[![:print:]]* ]] || die "the module or --driver file name has a non-ASCII byte ($STAGE_NAME / $b): rename it"
  # a comment or a plain mention of the name must not pass: comments are stripped, then import / from / require must lead the quoted name on its line
  STAGE_IMP="./$STAGE_NAME" awk '
    BEGIN { q[1] = "\047" ENVIRON["STAGE_IMP"] "\047"; q[2] = "\"" ENVIRON["STAGE_IMP"] "\"" }
    { s = $0; o = ""
      while (s != "") {
        if (inb) { i = index(s, "*/"); if (!i) { s = ""; break }; s = substr(s, i + 2); inb = 0; continue }
        i = index(s, "/*"); j = index(s, "//")
        if (j && (!i || j < i)) { o = o substr(s, 1, j - 1); s = ""; break }
        if (!i) { o = o s; s = ""; break }
        o = o substr(s, 1, i - 1); s = substr(s, i + 2); inb = 1
      }
      for (k = 1; k <= 2; k++) { i = index(o, q[k]); if (i && substr(o, 1, i - 1) ~ /(^|[^A-Za-z0-9_$.])(import|from|require)[ \t]*\(?[ \t]*$/) found = 1 }
    }
    END { exit !found }' <"$DRIVER" || die "--driver must import './$STAGE_NAME' (the staged module beside it): $DRIVER"
  STAGE_DRIVER=$(cd -- "$(dirname -- "$DRIVER")" && pwd)/$(basename -- "$DRIVER")
  # the import check above read $DRIVER through the kernel (physical path); the copy below reads STAGE_DRIVER (bash's
  # logical join). A symlink before '..' makes them two files (a decoy driver would be staged): refuse unless they are one
  [[ "$STAGE_DRIVER" -ef "$DRIVER" ]] || die "--driver: cannot resolve the directory of $DRIVER (a symlink before '..'?)"
  # the resolved names the head prints (before / after / driver lines): a newline or a CR would forge report lines (G-X6)
  nl_refuse "--before / --after / --driver (resolved)" "$STAGE_ABS_B" "$STAGE_ABS_A" "$STAGE_DRIVER"
  [[ ! -L "$OUT/stage" ]] || die "--out: $OUT/stage is a symlink (refused: the writes would follow it)"
  # an unreadable or unsearchable DIR/stage reads as empty to ls -A (its error is hidden), and an unwritable one fails only
  # in stage_write, after the first spawns and DIR/raw writes: refuse both here, before any spawn or write
  # (the same for an existing DIR that is not writable or not searchable: its new DIR/stage fails in stage_write)
  { [[ ! -e "$OUT/stage" ]] || { [[ -r "$OUT/stage" && -w "$OUT/stage" && -x "$OUT/stage" ]] && [[ -z "$(ls -A "$OUT/stage" 2>/dev/null)" ]]; }; } || die "--out: $OUT/stage is not empty (give a new or empty DIR)"
  [[ -e "$OUT/stage" || ! -e "$OUT" || ( -w "$OUT" && -x "$OUT" ) ]] \
    || die "--out: cannot create $OUT/stage ($OUT is not writable)"
}
stage_write() { # OUT/stage/<side>: that side's module as STAGE_NAME plus the driver; set DRV_B DRV_A STAGE_SAME DESC_*
  local side dir b x
  b=$(basename -- "$STAGE_DRIVER")
  mkdir -p -- "$OUT/stage" 2>/dev/null && mkdir -- "$OUT/stage/before" "$OUT/stage/after" 2>/dev/null \
    || die "--out: cannot create $OUT/stage/before and $OUT/stage/after"
  for side in before after; do
    dir="$OUT/stage/$side"
    if [[ $STAGE_MODE == ref ]]; then
      if [[ $side == before ]]; then x="$STAGE_SHA_B"; else x="$STAGE_SHA_A"; fi
      git -C "$REPO" cat-file blob "$x:$MODULE" >"$dir/$STAGE_NAME" || die "cannot read $MODULE at $x"   # plumbing: no textconv
    else
      if [[ $side == before ]]; then x="$BEFORE_FILE"; else x="$AFTER_FILE"; fi
      cp -- "$x" "$dir/$STAGE_NAME" || die "cannot copy $x"   # the copy IS the freeze: later edits to $x cannot leak in
    fi
    cp -- "$STAGE_DRIVER" "$dir/$b" || die "cannot copy $STAGE_DRIVER"
    # the belt (stage_check refuses every fold it knows): a file system that still maps the two names to one file
    [[ ! "$dir/$STAGE_NAME" -ef "$dir/$b" ]] || die "the staged module and driver are the same file on this file system (case / Unicode fold: $STAGE_NAME / $b): rename the driver"
  done
  DRV_B="$OUT/stage/before/$b"; DRV_A="$OUT/stage/after/$b"
  if cmp -s "$OUT/stage/before/$STAGE_NAME" "$OUT/stage/after/$STAGE_NAME"; then STAGE_SAME=1; else STAGE_SAME=0; fi
  if [[ $STAGE_MODE == ref ]]; then
    DESC_B="$BEFORE_REF @ ${STAGE_SHA_B:0:12}  $MODULE  sha256/8 $(sha8 "$OUT/stage/before/$STAGE_NAME")"
    DESC_A="$AFTER_REF @ ${STAGE_SHA_A:0:12}  $MODULE  sha256/8 $(sha8 "$OUT/stage/after/$STAGE_NAME")"
  else
    DESC_B="$STAGE_ABS_B  sha256/8 $(sha8 "$OUT/stage/before/$STAGE_NAME")"
    DESC_A="$STAGE_ABS_A  sha256/8 $(sha8 "$OUT/stage/after/$STAGE_NAME")"
  fi
  DESC_D="$STAGE_DRIVER  sha256/8 $(sha8 "$DRV_B")"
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

FN_RE='^[A-Za-z_$][A-Za-z0-9_$]*( [A-Za-z_$][A-Za-z0-9_$]*)?$'
TRACE_FLAGS=(--trace-deopt-verbose --trace-opt --no-concurrent-recompilation)
# run_side keeps a line that starts with `[` or carries trace text anywhere (DEOPT_AWK turns the latter into X)
# shellcheck disable=SC2016
KEEP_AWK='/^\[/ || index($0, "[bailout") > 0 || index($0, "[completed compiling") > 0'
# ... and a marking line glued after other output
# shellcheck disable=SC2016
KEEP_AWK+=' || index($0, "[marking dependent code") > 0'
# ... and, for the REPORTED tier section only (TIER_AWK), a `;;; deoptimize at` line and a @@LITE-MARK line. A line
# kept only by this clause neither starts with `[` nor holds trace text: DEOPT_AWK prints nothing for it, and it
# neither ends an event nor opens or closes a bailout record, so the records of every run are the same as without the
# clause
# shellcheck disable=SC2016
KEEP_AWK+=' || index($0, ";;; deoptimize at ") > 0 || index($0, "@@LITE-MARK") > 0'
# ... and the last piece of a Wasm function name that holds a line break, which need not start with `[`. A line kept only by
# this clause gives no record, ends no event, opens and closes no bailout record: the DEOPT_AWK rule on the tail of a Wasm
# head alone reads it
# shellcheck disable=SC2016
KEEP_AWK+=' || index($0, ", function index ") > 0'
ST_RE='^@ ([0-9]+) ([0-9]+) ([0-9]+) ([0-9]+)$'

# the one I render of nc_ms and d_ms: "<unit><TAB>dep-invalidate (<reason>)"
# shellcheck disable=SC2016
I_AWK='/^I /{ s = substr($0, 3); p = index(s, "\t"); print substr(s, 1, p) "dep-invalidate (" substr(s, p + 1) ")"; next }'
# records -> the null-control multiset (E as "<unit><TAB>compiled", D as "<unit><TAB><kind> (<reason>)", I as I_AWK)
nc_ms() { printf '%s\n' "$1" | awk "$I_AWK"' /^E /{ print substr($0, 3) "\tcompiled"; next } /^D /{ print substr($0, 3) }' | multiset; }
# records -> the verdict multiset (D and I), MSDIFF_AWK input
d_ms() { printf '%s\n' "$1" | awk "$I_AWK"' /^D /{ print substr($0, 3) }' | multiset; }
# one run's records -> "<e> optimized compile(s) [<unit> x<n>, ..], <d> deopt(s), <i> invalidation(s)"
counts() {
  local e d n u
  e=$(printf '%s\n' "$1" | grep -c '^E ' || true); d=$(printf '%s\n' "$1" | grep -c '^D ' || true)
  n=$(printf '%s\n' "$1" | grep -c '^I ' || true)
  u=$(printf '%s\n' "$1" | awk '/^E /{ print substr($0, 3) }' | multiset | awk '{ n = $1; sub(/^ *[0-9]+ /, ""); printf "%s%s x%d", (NR > 1 ? ", " : ""), $0, n }')
  printf '%s optimized compile(s)%s, %s deopt(s), %s invalidation(s)' "$e" "${u:+ [$u]}" "$d" "$n"
}

# judge FN: one side. JRC[k-1] = the driver exit of run k (or "<mktemp|tee|tr|awk|append> <rc>" when that step
# failed), JREC[k-1] = FN's DEOPT_AWK records of run k. Sets JV (OK NO-VERDICT) and JWHY (the reason). Order: driver output / exit run by
# run, X record, null control (E+D+I), orphan (run 1 holds an I and no E), guard. JINL = 1 iff the guard is the reason (diff_fn, ablate mode).
judge() {
  local fn="$1" n i x r first nk dl
  JV=NO-VERDICT; JWHY=""; JINL=0
  n=${#JRC[@]}
  for ((i = 0; i < n; i++)); do
    case "${JRC[$i]}" in
      0) ;;
      *' '*) JWHY="cannot read driver output in run $((i + 1)) (${JRC[$i]%% *} exited ${JRC[$i]#* })"; return 0 ;;
      *) JWHY="driver exited ${JRC[$i]} in run $((i + 1))"; return 0 ;;
    esac
  done
  for ((i = 0; i < n; i++)); do
    x=$(printf '%s\n' "${JREC[$i]}" | awk '/^X / && !n++ { print substr($0, 3) }')
    if [[ -n "$x" ]]; then JWHY="unparseable trace line naming '$fn' in run $((i + 1)): $x"; return 0; fi
  done
  first=$(nc_ms "${JREC[0]}")
  for ((i = 1; i < n; i++)); do
    nk=$(nc_ms "${JREC[$i]}")
    if [[ "$nk" != "$first" ]]; then
      dl=$(awk "$MSDIFF_AWK" <(printf '%s\n' "$first") <(printf '%s\n' "$nk") | sort -k3 \
        | awk -v k="$((i + 1))" '{ n++; if (n == 1) { l = $0; sub(/^  before=[0-9]+ after=[0-9]+  /, "", l); a = $1; b = $2
            sub(/^before=/, "", a); sub(/^after=/, "", b); f = "run 1 x" a " | run " k " x" b "  " l } }
          END { printf "%d record(s) differ, first: %s", n, f }')
      JWHY="null control: run $((i + 1)) differs from run 1 ($dl)"; return 0
    fi
  done
  # orphan, run 1 only: past the null control every run holds the E and I records of run 1
  r=${JREC[0]}
  if [[ "$r" == "I "* || "$r" == *$'\n'"I "* ]] && [[ "$r" != "E "* && "$r" != *$'\n'"E "* ]]; then
    JWHY="invalidation of '$fn' without an optimized compile in run 1"; return 0
  fi
  if [[ -z "$first" ]]; then JWHY="no optimized compile of '$fn' in run 1 (no E and no D record: never optimized, inlined only, or no such name)"; JINL=1; return 0; fi
  JV=OK
}

# diff_fn FN: one fn, from RCB/RCA (driver exits) and TXB/TXA (the kept lines of run k, KEEP_AWK, at index k-1):
# records per run, judge() each side, then compare the run-1 D and I multisets. Prints the fn's lines, sets FV and
# folds it into VERDICT. Ablate mode: "no optimized compile in run 1" on ONE leg, the other leg OK, is a compared state (NCT), so
# the fn is DIFF; on both legs, or beside another NO-VERDICT, it stays a NO-VERDICT.
NCT=$'      1 not compiled: inlined only or never optimized\t'   # that state as a multiset of one line, MSDIFF_AWK input
diff_fn() {
  local fn="$1" VB VA WB WA MSB MSA DB DA l i IB IA NCL=""
  local -a RECB RECA
  for ((i = 0; i < ${#TXB[@]}; i++)); do
    RECB[$i]=$(printf '%s\n' "${TXB[$i]}" | awk -v fn="$fn" "$DEOPT_AWK")
    RECA[$i]=$(printf '%s\n' "${TXA[$i]}" | awk -v fn="$fn" "$DEOPT_AWK")
  done
  JRC=("${RCB[@]}"); JREC=("${RECB[@]}"); judge "$fn"; VB=$JV; WB=$JWHY; IB=$JINL
  JRC=("${RCA[@]}"); JREC=("${RECA[@]}"); judge "$fn"; VA=$JV; WA=$JWHY; IA=$JINL
  if [[ -n "$ABLATE" ]]; then   # NCL = the one leg whose NO-VERDICT becomes the state
    if [[ $VB == NO-VERDICT && $IB == 1 && $VA == OK ]]; then VB=OK; NCL=B
    elif [[ $VA == NO-VERDICT && $IA == 1 && $VB == OK ]]; then VA=OK; NCL=A; fi
  fi
  DB="$(printf '%s\n' "${RECB[0]}" | grep -c '^D ' || true) deopt(s), $(printf '%s\n' "${RECB[0]}" | grep -c '^I ' || true) invalidation(s)"
  DA="$(printf '%s\n' "${RECA[0]}" | grep -c '^D ' || true) deopt(s), $(printf '%s\n' "${RECA[0]}" | grep -c '^I ' || true) invalidation(s)"
  if [[ "${RCB[0]}" == 0 ]]; then say "  $fn: $LAB_B$(counts "${RECB[0]}")"; fi
  if [[ "${RCA[0]}" == 0 ]]; then say "  $fn: $LAB_A$(counts "${RECA[0]}")"; fi
  if [[ $VB == NO-VERDICT || $VA == NO-VERDICT ]]; then
    FV=NO-VERDICT
    if [[ $VB == NO-VERDICT ]]; then say "  $fn: NO-VERDICT -- $LEG_B: $WB"; fi
    if [[ $VA == NO-VERDICT ]]; then say "  $fn: NO-VERDICT -- $LEG_A: $WA"; fi
  else
    MSB=$(d_ms "${RECB[0]}"); MSA=$(d_ms "${RECA[0]}")
    case "$NCL" in B) MSB=$NCT ;; A) MSA=$NCT ;; esac
    if [[ "$MSB" == "$MSA" ]]; then
      FV=SAME; say "  $fn: SAME -- identical deopt multiset ($LEG_B $DB | $LEG_A $DA)"
    else
      FV=DIFF; say "  $fn: DIFF -- deopt multiset differs ($LEG_B $DB | $LEG_A $DA)"
      while IFS= read -r l; do
        if [[ -n "$ABLATE" ]]; then l=${l/before=/$LEG_B=}; l=${l/after=/$LEG_A=}; l=${l% }; fi   # the counts come first in the line; NCT has no text
        say "  $l"
      done < <(awk "$MSDIFF_AWK" <(printf '%s\n' "$MSB") <(printf '%s\n' "$MSA") | sort -k3)
    fi
  fi
  VERDICT=$(worst "$VERDICT" "$FV")
}

# tier_fn FN SIDE RC TEXT: the REPORTED tier lines of FN on one side, from run 1 (RC = its RUN_RC, TEXT = its kept
# lines). Cold path, after every verdict line: never sets VERDICT / FV / JV and never moves the exit code. A run 1
# that did not exit 0 prints "not reported"; a failing awk prints one "unreadable (awk exited <rc>)" line (MD-20).
# awk's own exit is what gets reported; the producer's EPIPE text is noise (2>/dev/null on each <(printf ...) producer).
tier_fn() {
  local rec out= rest l ok=0 rc=0
  if [[ "$3" != 0 ]]; then say "tier    $1  $2  not reported (run 1: $3)"; return 0; fi
  rec=$(printf '%s\n' "$4" | awk -v fn="$1" "$DEOPT_AWK") || rc=$?
  if [[ $rc == 0 ]]; then out=$(awk -v fn="$1" -v side="$2" "$TIER_AWK" <(printf '%s\n' "$rec" 2>/dev/null) <(printf '%s\n' "$4" 2>/dev/null) \
    && printf . || { rc=$?; printf .; exit "$rc"; }) || rc=$?; fi
  # print only if awk exited 0 with output and EVERY line starts `tier    ` (an empty line is foreign; the `.` keeps
  # trailing newlines); else one unreadable line (MD-20, A9 (1))
  out=${out%.}; out=${out%$'\n'}; rest=$out
  if [[ $rc == 0 && -n "$out" ]]; then
    ok=1; while :; do l=${rest%%$'\n'*}; [[ "$l" == "tier    "* ]] || ok=0; [[ "$rest" == *$'\n'* ]] || break; rest=${rest#*$'\n'}; done
  fi
  if [[ $ok == 1 ]]; then say "$out"; else say "tier    $1  $2  unreadable (awk exited $rc)"; fi
}

# ---------------------------------------------------------------------------------------------
# --self-test: canned p3-probe rows through DEOPT_AWK, judge and diff_fn, then this script with a fake node
# ---------------------------------------------------------------------------------------------
self_test() {
  local d old got x rc fails=0 oks=0 REPORT=/dev/null VERDICT FV JV JWHY
  local T_DEOPT T_MONO DUMP E9 D10 P ED BEND DO GE GD OSRC OSR LZM LZ MK22 MKM TM TM2 GM MT MM MR EM
  local -a RCB RCA TXB TXA JRC JREC
  d=$(mktemp -d) || { echo "FAIL self-test: mktemp -d"; echo; echo "self-test: 1 check(s) FAILED"; return 1; }
  # the temp dir goes on every exit path: this trap saves $?, turns set -e off FIRST (so neither a failing rm nor restoring
  # a non-zero $? can cut the trap short), removes the dir, then runs the script's own EXIT trap with $? restored;
  # the script's trap is put back below
  ST_D=$d
  eval "set -- $(trap -p EXIT)"; old=${3:-}
  # shellcheck disable=SC2064
  trap "st_rc=\$?; set +e; rm -rf \"\$ST_D\"; (exit \$st_rc); $old" EXIT
  check() { if [[ "$2" == "$3" ]]; then oks=$((oks + 1)); echo "ok $1"; else fails=$((fails + 1)); echo "FAIL $1: $2"; echo "  want: $3"; fi; }
  # FN TEXT -> records (";" per line, "|" = TAB); a failing DEOPT_AWK adds "!awk exited <rc>" (no row expects it)
  rec() { printf '%s\n' "$2" | { awk -v fn="$1" "$DEOPT_AWK" || echo "!awk exited $?"; } | tr '\t\n' '|;'; }
  # as rec, the run_side way: each NUL to `?` and KEEP_AWK first
  krec() { rec "$1" "$(printf '%s\n' "$2" | tr '\000' '?' | awk "$KEEP_AWK")"; }

  # --- canned node v26.8.2 trace text (p3-probe drv-deopt.js; the ;;; path is shortened, nothing else changed) ---
  IFS= read -r -d '' T_DEOPT <<'EOF' || true
[marking 0x2e180a004711 <JSFunction isPosixPathSeparator (sfi = 0x3bb48931d759)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: hot and stable]
[compiling method 0x2e180a004711 <JSFunction isPosixPathSeparator (sfi = 0x3bb48931d759)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
[completed compiling 0x2e180a004711 <JSFunction isPosixPathSeparator (sfi = 0x3bb48931d759)> (target MAGLEV) - took 0.002, 0.080, 0.001 ms]
[marking 0x2e180a004839 <JSFunction normalizeString (sfi = 0x3bb48931d981)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: hot and stable]
[compiling method 0x2e180a004839 <JSFunction normalizeString (sfi = 0x3bb48931d981)> (target MAGLEV), mode: ConcurrencyMode::kSynchronous]
[completed compiling 0x2e180a004839 <JSFunction normalizeString (sfi = 0x3bb48931d981)> (target MAGLEV) - took 0.000, 0.223, 0.000 ms]
[manually marking 0x060e65bf5b89 <JSFunction add (sfi = 0xf7e008dc999)> for optimization to TURBOFAN_JS, ConcurrencyMode::kSynchronous]
[compiling method 0x060e65bf5b89 <JSFunction add (sfi = 0xf7e008dc999)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]
[completed compiling 0x060e65bf5b89 <JSFunction add (sfi = 0xf7e008dc999)> (target TURBOFAN_JS) - took 0.009, 0.245, 0.003 ms]
[bailout (kind: deopt-eager, reason: not a Smi): begin. deoptimizing 0x060e65bf5b89 <JSFunction add (sfi = 0xf7e008dc999)>, 0x140083075c49 <Code TURBOFAN_JS>, opt id 2, bytecode offset 2, deopt exit 0, FP to SP delta 32, caller SP 0x00016eeed198, pc 0x00011f6425b4]
            ;;; deoptimize at <file:///work/p3-probe/drv-deopt.js:1:31>
  reading input frame add => bytecode_offset=2, args=3, height=0, retval=0(#0); inputs:
      0: 0x060e65bf5b89 ;  [fp -  16]  0x060e65bf5b89 <JSFunction add (sfi = 0xf7e008dc999)>
      1: 0x119675c00011 ;  [fp +  16]  0x119675c00011 <undefined>
      2: 0x119675c05811 ; x2 0x119675c05811 <String[1]: #x>
      3: 0x119675c05829 ;  [fp +  32]  0x119675c05829 <String[1]: #y>
      4: 0x0f7e008dd431 ;  [fp -  32]  0x0f7e008dd431 <ModuleContext[3]>
      5: 0x119675c05829 ;  [fp +  32]  0x119675c05829 <String[1]: #y>
  translating interpreted frame add => bytecode_offset=2, variable_frame_size=16, frame_size=104
    0x00016eeed190: [top +  96] <- 0x119675c05829 <String[1]: #y> ;  stack parameter (input #3)
    0x00016eeed188: [top +  88] <- 0x119675c05811 <String[1]: #x> ;  stack parameter (input #2)
    0x00016eeed180: [top +  80] <- 0x119675c00011 <undefined> ;  stack parameter (input #1)
    -------------------------
    0x00016eeed178: [top +  72] <- 0x0001049dd424 ;  bottommost caller's pc
    0x00016eeed170: [top +  64] <- 0x00016eeed200 ;  caller's fp
    0x00016eeed168: [top +  56] <- 0x0f7e008dd431 <ModuleContext[3]> ;  context (input #4)
    0x00016eeed160: [top +  48] <- 0x060e65bf5b89 <JSFunction add (sfi = 0xf7e008dc999)> ;  function (input #0)
    0x00016eeed158: [top +  40] <- 0x000000000003 ;  actual argument count
    0x00016eeed150: [top +  32] <- 0x140083075a01 <BytecodeArray[6]> ;  bytecode array
    0x00016eeed148: [top +  24] <- 0x004100000000 <Smi 65> ;  bytecode offset
    0x00016eeed140: [top +  16] <- 0x1e9f85eefff9 <arguments_marker> ;  feedback vector    -------------------------
    0x00016eeed138: [top +   8] <- 0x119675c0fff9 <the_hole_value> ;  padding
    0x00016eeed130: [top +   0] <- 0x119675c05829 <String[1]: #y> ;  accumulator (input #5)
[bailout end. code_invalidation: invalidated, took 0.353 ms]
EOF
  T_DEOPT=${T_DEOPT%$'\n'}
  E9=$(printf '%s\n' "$T_DEOPT" | sed -n 9p); D10=$(printf '%s\n' "$T_DEOPT" | sed -n 10p)
  T_MONO=$(printf '%s\n' "$T_DEOPT" | sed -n 1,9p); DUMP=$(printf '%s\n' "$T_DEOPT" | sed -n 11,33p); ED="$E9"$'\n'"$D10"
  BEND="${T_DEOPT##*$'\n'}"; DO="${D10//JSFunction add /JSFunction other }"   # the end line of a bailout record; a bailout of other
  jn() { local IFS=$'\n'; printf '%s' "$*"; }     # LINE.. -> the lines joined
  GE='[completed compiling 0x1d9b12236109 <JSFunction get value (sfi = 0x120d8965ca39)> (target TURBOFAN_JS) - took 0.009, 0.330, 0.004 ms]'
  GD='[bailout (kind: deopt-eager, reason: out of bounds): begin. deoptimizing 0x1d9b12236109 <JSFunction get value (sfi = 0x120d8965ca39)>, 0x129b68535e01 <Code TURBOFAN_JS>, opt id 2, bytecode offset 0, deopt exit 3, FP to SP delta 32, caller SP 0x00016d1ad0b8, pc 0x000117b02608]'
  OSRC='[compiling method 0x173a526b5be1 <JSFunction loopFn (sfi = 0x3a0106c9c9b1)> (target MAGLEV) OSR, mode: ConcurrencyMode::kSynchronous]'
  OSR='[completed compiling 0x173a526b5be1 <JSFunction loopFn (sfi = 0x3a0106c9c9b1)> (target MAGLEV) OSR - took 0.000, 0.066, 0.000 ms]'
  LZM='[marking dependent code 0x08cb37b35d41 <Code TURBOFAN_JS> (0x3e849055ca99 <SharedFunctionInfo lazyFn>) (opt id 2) for deoptimization, reason: dependent prototype chain changed]'
  LZ='[bailout (kind: deopt-lazy, reason: (unknown)): begin. deoptimizing 0x3da5dec35cf1 <JSFunction lazyFn (sfi = 0x3e849055ca99)>, 0x08cb37b35d41 <Code TURBOFAN_JS>, opt id 2, bytecode offset 13, deopt exit 1, FP to SP delta 32, caller SP 0x00016b3b9210, pc 0x000119b825f0]'

  # real marking lines of node v22.23.5 (TURBOFAN) and v24.22.3 (MAGLEV); TM / TM2: torn, alone and before a whole line
  MK22='[marking dependent code 0x01b0c16ca7f1 <Code TURBOFAN> (0x2e6b61031ed1 <SharedFunctionInfo target>) (opt id 0) for deoptimization, reason: code dependencies]'
  MKM='[marking dependent code 0x396764c82e29 <Code MAGLEV> (0x2a3fea7361f1 <SharedFunctionInfo target>) (opt id 2) for deoptimization, reason: dependent prototype chain changed]'
  TM="${LZM%%49055ca99*}"; TM2="[marking dependent code 0x1 <Code TURBOFAN_JS> (0x$LZM"
  # one event of node v26.8.2 (a function on MAGLEV, then on TURBOFAN_JS code; renamed add): MT (opt id 3), then MM
  # (opt id 2). MR: MT with another reason. EM: add's MAGLEV compile line
  MT='[marking dependent code 0x1544922b5f39 <Code TURBOFAN_JS> (0x2e9f7fd5c6c1 <SharedFunctionInfo add>) (opt id 3) for deoptimization, reason: dependent prototype chain changed]'
  MM='[marking dependent code 0x1544922b5d29 <Code MAGLEV> (0x2e9f7fd5c6c1 <SharedFunctionInfo add>) (opt id 2) for deoptimization, reason: dependent prototype chain changed]'
  MR="${MT/dependent prototype chain/field type constness}"; EM="${E9/TURBOFAN_JS)/MAGLEV)}"

  # --- DEOPT_AWK: records ---
  check "records: trace-deopt fn=add -> exactly 'E add@TURBOFAN_JS' and 'D add@TURBOFAN_JS<TAB>deopt-eager (not a Smi)'" \
    "$(rec add "$T_DEOPT")" "E add@TURBOFAN_JS;D add@TURBOFAN_JS|deopt-eager (not a Smi);"
  P=$(printf '%s\n' "$T_DEOPT" | sed -e 's/0x/0x9a/g' -e 's/opt id 2/opt id 7/' -e 's/bytecode offset 2,/bytecode offset 14,/' \
    -e 's/deopt exit 0/deopt exit 5/' -e 's/delta 32/delta 48/' -e 's/took [^m]* ms/took 9.1, 9.2, 9.3 ms/' \
    -e 's|file:///work/p3-probe/drv-deopt.js:1:31|file:///elsewhere/drv.js:9:9|')
  check "records: a copy with every 0x, opt id, offset 2->14, deopt exit, delta, took and path changed (6 lines) -> byte-identical records" \
    "$(printf '%s\n' "$P" | grep -c -e 'opt id 7, bytecode offset 14, deopt exit 5, FP to SP delta 48, caller SP 0x9a' -e 'took 9.1, 9.2, 9.3 ms' -e 'elsewhere/drv.js:9:9' || true)|$(rec add "$P")" \
    "6|E add@TURBOFAN_JS;D add@TURBOFAN_JS|deopt-eager (not a Smi);"
  JRC=(0 0); JREC=("$(printf '%s\n' "$DUMP" | awk -v fn=add "$DEOPT_AWK")" "")
  judge add
  check "records: the frame dump (lines 11-33, naming <JSFunction add twice) alone -> 0 records -> guard NO-VERDICT" \
    "$(printf '%s\n' "$DUMP" | grep -c '<JSFunction add ' || true)|$(rec add "$DUMP")|$JV|$JWHY" \
    "2||NO-VERDICT|no optimized compile of 'add' in run 1 (no E and no D record: never optimized, inlined only, or no such name)"
  check "records: exact names -- fn=ad and fn=addX on trace-deopt -> 0 records each" "$(rec ad "$T_DEOPT")#$(rec addX "$T_DEOPT")" "#"
  check "records: exact names -- fn=add on an addX trace, fn=get / fn=value on a 'get value' trace -> 0 records each" \
    "$(rec add "${E9//JSFunction add /JSFunction addX }"$'\n'"${D10//JSFunction add /JSFunction addX }")#$(rec get "$GE"$'\n'"$GD")#$(rec value "$GE"$'\n'"$GD")" "##"
  check "records: fn='get value' (a name with a space) -> its E and D" \
    "$(rec 'get value' "$GE"$'\n'"$GD")" "E get value@TURBOFAN_JS;D get value@TURBOFAN_JS|deopt-eager (out of bounds);"
  check "records: an OSR compile -> 'E loopFn@MAGLEV-OSR' (the compiling-method line gives none)" "$(rec loopFn "$OSRC"$'\n'"$OSR")" "E loopFn@MAGLEV-OSR;"
  check "records: a lazy deopt keeps a reason with parens; the marking-dependent-code line gives its I (records in line order, both orders)" \
    "$(rec lazyFn "$LZM"$'\n'"$LZ")#$(rec lazyFn "$LZ"$'\n'"$BEND"$'\n'"$LZM")" \
    "I lazyFn@TURBOFAN_JS|dependent prototype chain changed;D lazyFn@TURBOFAN_JS|deopt-lazy ((unknown));#D lazyFn@TURBOFAN_JS|deopt-lazy ((unknown));I lazyFn@TURBOFAN_JS|dependent prototype chain changed;"
  check "records: trace text glued after driver output, naming fn -> X 'trace text not at line start' (not naming fn -> none)" \
    "$(rec add "....$D10"$'\n'"$BEND"$'\n'"[progress]$E9")#$(rec add "....${D10//JSFunction add /JSFunction addX }")" \
    "X trace text not at line start;X trace text not at line start;#"
  check "records: a bailout with an empty reason or a tab in it -> X 'bailout: empty reason or a tab'" \
    "$(rec add "${D10/not a Smi/}"$'\n'"$BEND"$'\n'"${D10/not a Smi/not$'\t'a Smi}")" "X bailout: empty reason or a tab;X bailout: empty reason or a tab;"
  check "records: a line starting '[completed compilingX' (no space) naming fn -> X 'completed compiling: no space after the prefix'" \
    "$(rec add "[completed compilingX${E9#'[completed compiling'}")" "X completed compiling: no space after the prefix;"
  check "records: an unparseable bailout naming fn (kind deopt-Eager) -> X naming the kind" \
    "$(rec add "${D10/deopt-eager/deopt-Eager}")" "X bailout: kind 'deopt-Eager';"
  # a torn bailout (another thread wrote into the line after `deoptimizing `) names no fn: X for every fn. Controls: a
  # whole bailout of another fn, an anonymous whole bailout and `[bailout end.` give none
  check "records: a torn line-start bailout head ('... begin. deoptimizing w') -> X 'bailout: torn trace line'; whole other / anonymous bailouts and '[bailout end. w' -> none" \
    "$(rec add "$E9"$'\n''[bailout (kind: deopt-eager, reason: not a Smi): begin. deoptimizing w')#$(rec add "$DO"$'\n'"$BEND"$'\n''[bailout (kind: deopt-eager, reason: x): begin. deoptimizing 0x1 <JSFunction (sfi = 0x1)>, 0x2 <Code TURBOFAN_JS>, opt id 1]'$'\n''[bailout end. w')" \
    "E add@TURBOFAN_JS;X bailout: torn trace line;#"
  check "records: a torn bailout head glued after driver text ('w[bailout (kind: ... deoptimizing w') -> X 'bailout: torn trace line'; a glued WHOLE bailout of another fn -> none" \
    "$(rec add "$E9"$'\n''w[bailout (kind: deopt-eager, reason: not a Smi): begin. deoptimizing w')#$(rec add "w${D10//JSFunction add /JSFunction other }")" \
    "E add@TURBOFAN_JS;X bailout: torn trace line;#"
  # Q-B61-DD-TORN2: a torn head followed on its line by a WHOLE bailout of another fn passes the full shape (greedy .*):
  # the second head refuses it, at line start and glued; a torn head glued after a real `[bailout end. ` prefix is torn
  # too (a WHOLE other-fn bailout after that prefix -> none)
  TG='[bailout (kind: deopt-eager, reason: not a Smi): begin. deoptimizing [bailout (kind: deopt-soft, reason: Insufficient type feedback for call): begin. deoptimizing 0x7 <JSFunction other (sfi = 0x8)>, 0x9 <Code TURBOFAN_JS>, opt id 3, bytecode offset 0, deopt exit 1, FP to SP delta 32, caller SP 0x1, pc 0x2]'; TT='0x1b92d2fb5b79 <JSFunction add (sfi = 0xf7e008dc999)>, 0x2 <Code TURBOFAN_JS>, opt id 2, bytecode offset 2, deopt exit 1, FP to SP delta 32, caller SP 0x1, pc 0x2]'
  check "records: a torn bailout head followed by a whole bailout of another fn (line start / glued after 'w'), then the fn's tail line -> X 'bailout: torn trace line'" \
    "$(rec add "$E9"$'\n'"$TG"$'\n'"$TT")#$(rec add "$E9"$'\n'"w$TG"$'\n'"$TT")" \
    "E add@TURBOFAN_JS;X bailout: torn trace line;#E add@TURBOFAN_JS;X bailout: torn trace line;"
  check "records: a torn bailout head glued after '[bailout end. code_invalidation: invalid', then the fn's tail line -> X 'bailout: torn trace line'; a glued WHOLE bailout of another fn there -> none" \
    "$(rec add "$E9"$'\n'"$DO"$'\n''[bailout end. code_invalidation: invalid[bailout (kind: deopt-eager, reason: not a Smi): begin. deoptimizing '$'\n'"$TT")#$(rec add "$DO"$'\n'"[bailout end. code_invalidation: invalid$DO")" \
    "E add@TURBOFAN_JS;X bailout: torn trace line;#"

  # --- DEOPT_AWK: `[marking dependent code` lines -> I records ---
  check "N1 marking: a whole line naming fn -> 'I <fn>@<KIND><TAB><reason>' (TURBOFAN_JS; node 22 TURBOFAN; MAGLEV)" \
    "$(rec lazyFn "$LZM")#$(rec target "$MK22"$'\n'"$MKM")" \
    "I lazyFn@TURBOFAN_JS|dependent prototype chain changed;#I target@TURBOFAN|code dependencies;I target@MAGLEV|dependent prototype chain changed;"
  GM="${LZM/lazyFn/get value}"
  check "N2 marking: exact names -- fn=lazy / azyFn / lazyFnX, fn=foo on a 'foo>bar' line, fn=get / value on a 'get value' line -> none; fn='get value' -> its I" \
    "$(rec lazy "$LZM")#$(rec azyFn "$LZM")#$(rec lazyFnX "$LZM")#$(rec foo "${LZM/lazyFn/foo>bar}")#$(rec get "$GM")#$(rec value "$GM")#$(rec 'get value' "$GM")" \
    "######I get value@TURBOFAN_JS|dependent prototype chain changed;"
  check "N3 marking: a '[marking .. for optimization' line naming fn, a nameless SharedFunctionInfo line and a whole line of another fn give none; fn's own line after them -> one I" \
    "$(rec lazyFn '[marking 0x3da5dec35cf1 <JSFunction lazyFn (sfi = 0x3e849055ca99)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: hot and stable]'$'\n'"${LZM/ lazyFn>/>}"$'\n'"${LZM/lazyFn/other}"$'\n'"$LZM")" \
    "I lazyFn@TURBOFAN_JS|dependent prototype chain changed;"
  check "N4a marking: a malformed line naming fn -> X: no space after the prefix, no code object, code kind, malformed function, function name" \
    "$(rec lazyFn "${LZM/code 0x/codeX 0x}"$'\n'"${LZM/0x08cb37b35d41 /}"$'\n'"${LZM/TURBOFAN_JS/turbofan}"$'\n'"${LZM/0x3e849055ca99 /}"$'\n'"${LZM/(0x3e849055ca99 /(0x1 <SharedFunctionInfo other>) (opt id 1) (0x3e849055ca99 }")" \
    "X marking: no space after the prefix;X marking: no code object;X marking: code kind;X marking: malformed function;X marking: function name;"
  check "N4b marking: a malformed line naming fn -> X: opt id, no for-deoptimization text, text after the reason (' x', CR), empty reason or a tab, CR or bracket in the reason (CR, '[', ']')" \
    "$(rec lazyFn "${LZM/opt id 2/opt id x}"$'\n'"${LZM/for deoptimization/for optimization}"$'\n'"$LZM x"$'\n'"$LZM"$'\r')$(rec lazyFn "${LZM/dependent prototype chain changed/}"$'\n'"${LZM/chain changed/chain$'\t'changed}"$'\n'"${LZM/chain changed/chain$'\r'changed}"$'\n'"${LZM/chain changed/chain [changed}"$'\n'"${LZM/chain changed/chain ]changed}")" \
    "X marking: opt id;X marking: no for-deoptimization text;X marking: text after the reason;X marking: text after the reason;X marking: empty reason or a tab;X marking: empty reason or a tab;X marking: CR or bracket in the reason;X marking: CR or bracket in the reason;X marking: CR or bracket in the reason;"
  x="$TM"$'\n'"$TM2"$'\n'"w$TM"$'\n'"${DO/other/third}"$'\n'"[bailout end. code_invalidation: invalid$TM"$'\n'"${LZM%%zyFn>*}"$'\n'"w${LZM%%zyFn>*}${LZM/lazyFn/other}"
  check "N5 marking: a torn line (cut short, before a second head, glued after 'w' and after '[bailout end. ..', cut inside the name, that cut glued before a whole line of other) -> X 'marking: torn trace line' for fn and for any other fn; a malformed line of fn -> the same X for any other fn" \
    "$(rec lazyFn "$x")#$(rec other "$x")#$(rec other "$LZM x")" \
    "X marking: torn trace line;X marking: torn trace line;X marking: torn trace line;X marking: torn trace line;X marking: torn trace line;X marking: torn trace line;#X marking: torn trace line;X marking: torn trace line;X marking: torn trace line;X marking: torn trace line;X marking: torn trace line;X marking: torn trace line;#X marking: torn trace line;"
  check "N6 marking: a whole line glued after driver output (text, CR, NUL), naming fn -> X 'trace text not at line start', also through KEEP_AWK; another fn -> none; a whole line of another fn with a bailout line of fn glued into it -> X" \
    "$(rec lazyFn "....$LZM")#$(rec other "....$LZM")#$(krec lazyFn "....$LZM"$'\n'$'\r'"$LZM")#$({ printf '\000'; printf '%s\n' "$LZM"; } | tr '\000' '?' | awk "$KEEP_AWK" | awk -v fn=lazyFn "$DEOPT_AWK" | tr '\t\n' '|;')#$(rec add "${LZM%]}$D10]")" \
    "X trace text not at line start;##X trace text not at line start;X trace text not at line start;#X trace text not at line start;#X trace text not at line start;"

  # --- DEOPT_AWK: function names that hold line breaks or trace text (V8 prints a name raw) ---
  local A1='0x187fe4ab2b61' N='line one'$'\n''line two (sfi = 0x1f360b4f6469)' Z MC MN CM CC DIS y
  # node v26.8.2 compile lines of a function named "line one<LF>line two"; Z: a plain name; MC marking, MN manually
  # marking, CM compiling, CC completed compiling, DIS disabled optimization, each with the name text N in it
  Z='zed (sfi = 0x1f360b4f6469)'
  MC="[marking $A1 <JSFunction $N> for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: hot and stable]"
  MN="[manually marking $A1 <JSFunction $N> for optimization to TURBOFAN_JS, ConcurrencyMode::kSynchronous]"
  CM="[compiling method $A1 <JSFunction $N> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]"
  CC="[completed compiling $A1 <JSFunction $N> (target TURBOFAN_JS) - took 0.000, 0.083, 0.000 ms]"
  DIS='[disabled optimization for 0x3cf763a5c749 <SharedFunctionInfo poke>, reason: Optimization is always disabled]'
  got=""; for x in "$MC" "$MN" "$CM" "$CC"; do got="$got$(rec add "$x")$(rec zz "$x")#$(rec add "${x/"$N"/$Z}")#"; done
  check "Y1 names: a line break in the name cuts a marking / manually marking / compiling / completed compiling line -> X 'compile: torn trace line' for every fn; the same lines with a plain name -> none" "$got" \
    "X compile: torn trace line;X compile: torn trace line;##X compile: torn trace line;X compile: torn trace line;##X compile: torn trace line;X compile: torn trace line;##X compile: torn trace line;X compile: torn trace line;##"
  got=""; for x in "$MC" "$MN" "$CM" "$CC"; do got="$got$(rec add "${x/"$N"/a (sfi = 0x1)> $Z}")"; done
  check "Y2 names: a second ' (sfi = ' in a whole compile line -> X 'compile: a second (sfi = in the line' (the four kinds; also a completed compiling line naming fn); fn's whole line -> its E" \
    "$got#$(rec add "${E9/add (/add (sfi = 0x1)> b (}")#$(rec add "$E9")" \
    "X compile: a second (sfi = in the line;X compile: a second (sfi = in the line;X compile: a second (sfi = in the line;X compile: a second (sfi = in the line;#X compile: a second (sfi = in the line;#E add@TURBOFAN_JS;"
  # a name that brings the whole end of a compiling line, a line break and a forged line of add
  x="zed (sfi = 0x1)> (target TURBOFAN_JS), mode: ConcurrencyMode::kSynchronous]"$'\n'"$MT"$'\n'"b (sfi = 0x2)"
  check "Y3 names: a name ending as a compiling line ends passes there and is X 'compile: torn trace line' in its completed compiling and marking lines" \
    "$(rec add "${CM/"$N"/$x}")#$(rec add "${CC/"$N"/$x}")#$(rec add "${MN/"$N"/$x}")" \
    "I add@TURBOFAN_JS|dependent prototype chain changed;#X compile: torn trace line;I add@TURBOFAN_JS|dependent prototype chain changed;#X compile: torn trace line;I add@TURBOFAN_JS|dependent prototype chain changed;"
  x="${E9/(target TURBOFAN_JS)/(target turbofan)}"
  check "Y4 names: a completed compiling line that is not whole -> its own X for the fn it names ('completed compiling: target'), 'compile: torn trace line' for any other" \
    "$(rec add "$x")#$(rec zz "$x")" "X completed compiling: target;#X compile: torn trace line;"
  got=""; for x in "$D10" "$MT" "$E9" "[generalizing]x"; do got="$got$(rec add "$(jn "$DO" "$x")")"; done
  got="$got#"; for x in "$D10" "$MT" "$E9" "[generalizing]x"; do got="$got$(rec add "$(jn "$DO" "$BEND" "$x")")"; done
  check "Y5 names: a bailout, marking, completed compiling or other '[' line inside the bailout record of other -> X 'bailout: trace line inside a bailout record'; after its end line -> fn's D, I, E, none" "$got" \
    "X bailout: trace line inside a bailout record;X bailout: trace line inside a bailout record;X bailout: trace line inside a bailout record;X bailout: trace line inside a bailout record;#D add@TURBOFAN_JS|deopt-eager (not a Smi);I add@TURBOFAN_JS|dependent prototype chain changed;E add@TURBOFAN_JS;"
  # the name of a value in the frame dump of other forges an end line and a marking line: the real end line is
  # unpaired
  x=$(jn "$DO" "      2: 0x1 ; x2 0x1 <JSFunction a" "[bailout end. x, took 1 ms]" "$MT" "b (sfi = 0x2)>" "$BEND")
  check "Y6 names: a '[bailout end.' line with no open record -> X 'bailout: end line without a begin line' (alone; a forged end line inside a record); three runs' output in one, driver lines between -> none" \
    "$(rec add "$BEND")#$(rec add "$x")#$(rec other "$(jn "$T_DEOPT" "out 1" "out 2" "$T_DEOPT" "$T_MONO" "$T_DEOPT")")#$(rec add "$(jn "$T_DEOPT" "out 1" "out 2" "$T_MONO" "$T_DEOPT")")" \
    "X bailout: end line without a begin line;#I add@TURBOFAN_JS|dependent prototype chain changed;X bailout: end line without a begin line;##E add@TURBOFAN_JS;D add@TURBOFAN_JS|deopt-eager (not a Smi);E add@TURBOFAN_JS;E add@TURBOFAN_JS;D add@TURBOFAN_JS|deopt-eager (not a Smi);"
  # text before the end line: V8 prints a record in one go, so only another thread can put it there
  check "Y7 names: a whole head glued after driver text, or after an end line, opens a record -> X for fn's line inside it; closed first -> fn's E; text glued before the end line leaves the record open -> X" \
    "$(rec add "$(jn "....$DO" "$MT")")#$(rec add "$(jn "$DO" "$BEND$DO" "$MT")")#$(rec add "$(jn "....$DO" "$DUMP" "$BEND" "$E9")")#$(rec add "$(jn "$DO" "....$BEND" "$E9")")" \
    "X bailout: trace line inside a bailout record;#X bailout: trace line inside a bailout record;#E add@TURBOFAN_JS;#X bailout: trace line inside a bailout record;"
  got=""; for x in 'ul > li ' 'a [b] c ' '[Symbol.iterator] ' ''; do got="$got$(rec add "$(for y in "$MC" "${MC/ for optimization to MAGLEV*/ for optimized recompilation because --always-turbofan]}" "$MN" "$CM" "$CC" "${CM/), mode/) OSR, mode}" "${CC/) - took/) OSR - took}" "${DO/other /$x}" "$BEND"; do printf '%s\n' "${y/"$N"/$x(sfi = 0x1f360b4f6469)}"; done)")"; done
  check "Y8 names: no X for functions named 'ul > li', 'a [b] c', '[Symbol.iterator]' or nothing: their marking, compiling, completed compiling (OSR too), bailout and end lines -> none; fn's E after them" \
    "$got$(rec add "$E9")" "E add@TURBOFAN_JS;"
  # V8 may never compile such a function: no other line shows the line break in its name
  check "Y9 names: a line break in the name of a '[disabled optimization for' line, then a forged compile line of add -> X 'compile: torn trace line' for every fn; a whole line -> none" \
    "$(rec add "${DIS/poke/a$'\n'$E9$'\n'b}")#$(rec zz "${DIS/poke/a$'\n'$E9$'\n'b}")#$(rec add "$DIS")" \
    "X compile: torn trace line;E add@TURBOFAN_JS;#X compile: torn trace line;#"
  x='add (sfi = (sfi = '   # the lines of a function named `add (sfi =`
  check "Y10 names: a name ending ' (sfi =' shares a blank with V8's own ' (sfi = ', not a second one: its completed compiling and bailout lines -> X 'malformed function' for add, none for zz" \
    "$(rec add "${E9/"add (sfi = "/$x}")#$(rec add "${D10/"add (sfi = "/$x}")#$(rec zz "${E9/"add (sfi = "/$x}")#$(rec zz "${D10/"add (sfi = "/$x}")" \
    "X completed compiling: malformed function;#X bailout: malformed function;##"

  # --- DEOPT_AWK: Wasm deopts. WP, WT: what V8 prints before and after a Wasm function name (a line of node v26.8.2 but for its
  # deopt exit); WB: a record's body and end line; WJ: a first piece that completes a whole bailout head of other ---
  local WP='[bailout (kind: deopt-eager, reason: wrong call target, type: Wasm): begin. deoptimizing ' WB WJ
  local WT=', function index 2, bytecode offset 82, deopt exit 1, FP to SP delta 48, pc 0x382761484ccc]' z
  WB=$(jn '  reading input for liftoff frame => bailout_id=82, height=5, function_id=2 ; inputs:' '  Liftoff stack & register state for function index 2, frame size 64, total frame size 80' "$BEND")
  WJ="$WP${DO#*deoptimizing }"
  x=$(jn "$E9" "${WP}wasm-function[2]$WT" "$DUMP" "$BEND" "$D10" "$BEND"); y=${x/"wasm-function[2]"/hot}
  z='E add@TURBOFAN_JS;D add@TURBOFAN_JS|deopt-eager (not a Smi);'
  check "WA1 wasm: a whole Wasm head and its record give nothing for any fn, add's E before and D after them are read (an unnamed and a named Wasm function, also through KEEP_AWK)" \
    "$(rec add "$x")#$(rec zz "$x")#$(rec add "$y")#$(rec zz "$y")#$(krec add "$x")#$(krec add "$y")" \
    "$z##$z##$z#$z"
  check "WA2 wasm: a name cut by a line break -> X 'bailout: torn trace line' for its first and its last piece; a head glued after driver text and a '[' in the name -> X; a name that ends its head, then a D of add in the open record -> X; known limit: a name that ends its head, writes a whole record of add and opens a new whole Wasm head -> its D" \
    "$(krec add "$(jn "${WP}hot" "ZQ$WT" "$WB")")#$(krec add "$(jn "w${WP}hot$WT" "$WB")")#$(krec add "$(jn "${WP}a[b]$WT" "$WB")")#$(krec add "$(jn "${WP}a$WT" "$D10" "b$WT" "$WB")")#$(krec add "$(jn "${WP}a$WT" "$BEND" "$D10" "$BEND" "${WP}b$WT" "$WB")")" \
    "X bailout: torn trace line;X bailout: torn trace line;#X bailout: torn trace line;#X bailout: torn trace line;#X bailout: trace line inside a bailout record;X bailout: torn trace line;#D add@TURBOFAN_JS|deopt-eager (not a Smi);"
  got=""; x=$(jn "${WP}a$WT" "$BEND" "$D10")
  for y in "$x"$'\n'"b$WT" "$x"$'\n'"${WT/offset 82/offset -1}" "$x"$'\n'"$BEND"$'\n'"b$WT" "$x"$'\n'"[bailout end. x$WT" "$(jn "${WP}a$WT" "$BEND" "${D10%%, bytecode offset*}$WT")" \
    "$(jn "$WP${D10#*deoptimizing }" "$BEND" "${WP}b$WT")" "$(jn "w$WJ" "$BEND" "$D10" "$BEND" "${WP}b$WT")" "$(jn "[$WJ" "$BEND" "$D10" "$BEND" "${WP}b$WT")" "$(jn "[completed compiling $WJ" "$BEND" "$D10" "$BEND" "${WP}b$WT")"; do
    got="$got$(krec add "$y"$'\n'"$WB")#"
  done
  x='D add@TURBOFAN_JS|deopt-eager (not a Smi);'; y='X bailout: torn trace line;'
  check "WA3 wasm: a name that forges a deopt of add -> X 'bailout: torn trace line' for its last piece (plain; a negative offset; after an end line; after '[bailout end. x'; a bailout head of add) or for its first piece (a whole bailout head of add; one of other, the line glued after 'w', '[' or '[completed compiling ')" "$got" \
    "$x$y#$x$y#$x${y}X bailout: end line without a begin line;#$x${y}X bailout: end line without a begin line;#$y#$y#$y$x#$y$x#$y$x#"

  # --- judge: one side, from JRC (driver exits) and JREC (records per run) ---
  local R_ED R_E R_X R_E2 R_D2
  R_ED=$(rec add "$ED" | tr '|;' '\t\n'); R_E=$(rec add "$E9" | tr '|;' '\t\n'); R_X=$(rec add "${D10/deopt-eager/deopt-Eager}" | tr '|;' '\t\n')
  R_E2=$(rec add "$ED"$'\n'"$BEND"$'\n'"${E9/TURBOFAN_JS)/MAGLEV)}" | tr '|;' '\t\n'); R_D2=$(rec add "$E9"$'\n'"${D10/not a Smi/wrong map}" | tr '|;' '\t\n')
  JRC=(0 0 0); JREC=("$R_ED" "$R_ED" "$R_ED"); judge add
  check "judge: 3 identical runs with E + D -> OK" "$JV|$JWHY" "OK|"
  JRC=(0 3 0); judge add
  check "judge: driver exit 3 in run 2 -> NO-VERDICT 'driver exited 3 in run 2'" "$JV|$JWHY" "NO-VERDICT|driver exited 3 in run 2"
  JRC=(0 "tee 141" 3); judge add
  check "judge: a tee failure in run 2 -> 'cannot read driver output in run 2 (tee exited 141)', named before a driver exit" \
    "$JV|$JWHY" "NO-VERDICT|cannot read driver output in run 2 (tee exited 141)"
  JRC=(0 0 0); JREC=("$R_ED" "$R_ED" "$R_X"$'\n'"$R_ED"); judge add
  check "judge: an X record in run 3 -> 'unparseable trace line naming 'add' in run 3: <why>'" \
    "$JV|$JWHY" "NO-VERDICT|unparseable trace line naming 'add' in run 3: bailout: kind 'deopt-Eager'"
  JREC=("$R_ED" "$R_ED" "$R_D2"); judge add
  check "judge: run 3 with DIFFERENT D records than run 1 -> null control naming run 3" "$JV|$JWHY" \
    "NO-VERDICT|null control: run 3 differs from run 1 (2 record(s) differ, first: run 1 x1 | run 3 x0  [add@TURBOFAN_JS] deopt-eager (not a Smi))"
  JRC=(0 0); JREC=("$R_ED" "$R_E2"); judge add
  check "judge: run 2 with one more E record (tier-up noise) -> null control (E and D are compared)" "$JV|$JWHY" \
    "NO-VERDICT|null control: run 2 differs from run 1 (1 record(s) differ, first: run 1 x0 | run 2 x1  [add@MAGLEV] compiled)"
  JREC=("" ""); judge add
  check "judge: no E and no D in run 1 -> the guard" "$JV|$JWHY" \
    "NO-VERDICT|no optimized compile of 'add' in run 1 (no E and no D record: never optimized, inlined only, or no such name)"

  # --- I records: the same-event drop, then judge (orphan, null control) ---
  recs() { rec "$1" "$2" | tr '|;' '\t\n'; }
  local R_I R_EI
  R_I=$(recs add "$MT"); R_EI=$(recs add "$E9"$'\n'"$MT")
  # V8 puts the newest code first; the other order is here so that the rule cannot depend on it
  got=$(rec add "$(jn "$MT" "$MM")")$(rec add "$(jn "$MM" "$MT")")$(rec add "$(jn "$MT" "$MM" "${MM/opt id 2/opt id 1}")")
  got="$got#$(rec add "$(jn "${MT/TURBOFAN_JS/TURBOFAN}" "$MM")")$(rec 'get value' "$(jn "${MT/add/get value}" "${MM/add/get value}")")"
  got="$got#$(rec add "$(jn "${MT/chain changed/@ x}" "${MM/chain changed/@ x}")")$(rec add "$(jn "${MT/opt id 3/opt id 10}" "${MM/opt id 2/opt id 9}")")#$(rec add "$(jn "$MT" "${MT/opt id 3/opt id 1}" "$MM")")"
  check "O1 event: a MAGLEV I goes when its marking group holds a TURBOFAN_JS / TURBOFAN line of the same sfi and reason with a higher opt id (both orders, two MAGLEV lines, 'get value', an '@' in the reason, 10 above 9)" "$got" \
    "I add@TURBOFAN_JS|dependent prototype chain changed;I add@TURBOFAN_JS|dependent prototype chain changed;I add@TURBOFAN_JS|dependent prototype chain changed;#I add@TURBOFAN|dependent prototype chain changed;I get value@TURBOFAN_JS|dependent prototype chain changed;#I add@TURBOFAN_JS|dependent prototype @ x;I add@TURBOFAN_JS|dependent prototype chain changed;#I add@TURBOFAN_JS|dependent prototype chain changed;I add@TURBOFAN_JS|dependent prototype chain changed;"
  got=""; for x in "${MT/opt id 3/opt id 2}" "${MT/opt id 3/opt id 1}" "${MT/5c6c1/5c751}" "$MR" "${MT/TURBOFAN_JS/TURBOFAN_X}"; do got="$got#$(rec add "$(jn "$x" "$MM")" | tr ';' '\n' | cut -d'|' -f1 | tr '\n' ';')"; done
  check "O2 event: a MAGLEV I stays beside a TURBOFAN_JS line of an equal or lower opt id, another sfi or another reason, beside TURBOFAN_X, and alone; a MAGLEV_X I stays" \
    "$got#$(rec add "$MM")#$(rec add "$(jn "$MT" "${MM/MAGLEV/MAGLEV_X}")")" \
    "#I add@TURBOFAN_JS;I add@MAGLEV;#I add@TURBOFAN_JS;I add@MAGLEV;#I add@TURBOFAN_JS;I add@MAGLEV;#I add@TURBOFAN_JS;I add@MAGLEV;#I add@TURBOFAN_X;I add@MAGLEV;#I add@MAGLEV|dependent prototype chain changed;#I add@TURBOFAN_JS|dependent prototype chain changed;I add@MAGLEV_X|dependent prototype chain changed;"
  got="$(rec zz "$(jn "${MM/add/zz}" "$(printf '%s\n' "$T_DEOPT" | sed -n 7,9p)" "${MT/add/zz}")")#$(rec zz "$(jn "${MM/add/zz}" "$DO" "$BEND" "${MT/add/zz}")")"
  got="$got#$(rec add "$(jn "$MT" "${MT/add/other}" "$MM")")#$(rec add "$(jn "$MT" "@@LITE-MARK op 1" "            ;;; deoptimize at <file:///a.js:1:1>" "w" "$MM")")#$(rec add "$(jn "$MT" "$DO" "$BEND" "$MM")")"
  check "O3 event: the compile lines of any fn, or a whole bailout, end a marking group (two events: both I stay); another fn's marking line, a marker, a ';;;' line or driver text does not" "$got" \
    "I zz@MAGLEV|dependent prototype chain changed;I zz@TURBOFAN_JS|dependent prototype chain changed;#I zz@MAGLEV|dependent prototype chain changed;I zz@TURBOFAN_JS|dependent prototype chain changed;#I add@TURBOFAN_JS|dependent prototype chain changed;#I add@TURBOFAN_JS|dependent prototype chain changed;#I add@TURBOFAN_JS|dependent prototype chain changed;I add@MAGLEV|dependent prototype chain changed;"
  check "O4 event: the records keep the order of their lines (E, I, an X between two I, I, D, I, E, I at the end of the output)" \
    "$(rec add "$(jn "$EM" "$MM" "$MT x" "w$E9" "$MR" "$D10" "$BEND" "$MM" "$E9" "$MT")" | tr ';' '\n' | cut -d'|' -f1 | tr '\n' ';')#$(rec add "$(jn "$MT" "$MM" "$E9" "$MT" "$MT x")" | tr ';' '\n' | cut -d'|' -f1 | tr '\n' ';')" \
    "E add@MAGLEV;I add@MAGLEV;X marking: text after the reason;X trace text not at line start;I add@TURBOFAN_JS;D add@TURBOFAN_JS;I add@MAGLEV;E add@TURBOFAN_JS;I add@TURBOFAN_JS;#I add@TURBOFAN_JS;E add@TURBOFAN_JS;I add@TURBOFAN_JS;X marking: text after the reason;"
  JRC=(0 0); JREC=("$R_I" "$R_I"); judge add; got="$JV|$JWHY"
  x=$(recs add "${D10/not a Smi/not E add}"$'\n'"$BEND"$'\n'"$MT"); JREC=("$x" "$x"); judge add
  check "I2 judge: an I and no E in run 1 (I alone; D + I) -> NO-VERDICT 'invalidation of 'add' without an optimized compile in run 1'" "$got#$JV|$JWHY" \
    "NO-VERDICT|invalidation of 'add' without an optimized compile in run 1#NO-VERDICT|invalidation of 'add' without an optimized compile in run 1"
  JREC=("$R_I"$'\n'"$R_X" "$R_I"$'\n'"$R_X"); judge add; got="$JV|$JWHY"
  JREC=("$R_I" "$R_EI"); judge add; got="$got#$JV|$JWHY"
  JREC=("$R_EI" "$R_EI"); judge add; got="$got#$JV|$JWHY"
  x=$(recs add "$MT"$'\n'"$E9"); JREC=("$x" "$x"); judge add; got="$got#$JV|$JWHY"
  x=$(recs add "${D10/not a Smi/not I add}"); JREC=("$x" "$x"); judge add
  check "I3 judge: the orphan rule comes after X and the null control; E + I -> OK; a D alone whose reason holds 'I ' is no I record -> OK" "$got#$JV|$JWHY" \
    "NO-VERDICT|unparseable trace line naming 'add' in run 1: bailout: kind 'deopt-Eager'#NO-VERDICT|null control: run 2 differs from run 1 (1 record(s) differ, first: run 1 x0 | run 2 x1  [add@TURBOFAN_JS] compiled)#OK|#OK|#OK|"
  JREC=("$R_EI" "$R_E"); judge add
  check "I4 judge: run 2 without the I record of run 1 -> null control (I is compared)" "$JV|$JWHY" \
    "NO-VERDICT|null control: run 2 differs from run 1 (1 record(s) differ, first: run 1 x1 | run 2 x0  [add@TURBOFAN_JS] dep-invalidate (dependent prototype chain changed))"

  # --- diff_fn: both sides from RCB / RCA and TXB / TXA (the trace lines of run k), verdict folded into VERDICT ---
  djhas() { grep -c -F -x -e "$1" "$d/dj.out" || true; }
  RCB=(0 0 0); RCA=(0 0 0)
  TXB=("$T_DEOPT" "$T_DEOPT" "$T_DEOPT"); TXA=("$T_DEOPT"$'\n'"$D10" "$T_DEOPT"$'\n'"$D10" "$T_DEOPT"$'\n'"$D10")
  VERDICT=SAME; diff_fn add >"$d/dj.out"
  check "diff_fn: 1 deopt vs 2 identical deopts -> DIFF, 'before=1 after=2  [add@TURBOFAN_JS] deopt-eager (not a Smi)'" \
    "$FV|$VERDICT|$(djhas '  add: DIFF -- deopt multiset differs (before 1 deopt(s), 0 invalidation(s) | after 2 deopt(s), 0 invalidation(s))')|$(djhas '    before=1 after=2  [add@TURBOFAN_JS] deopt-eager (not a Smi)')|$(djhas '  add: before 1 optimized compile(s) [add@TURBOFAN_JS x1], 1 deopt(s), 0 invalidation(s)')" \
    "DIFF|DIFF|1|1|1"
  TXB=("$T_MONO" "$T_MONO" "$T_MONO"); TXA=("$T_DEOPT" "$T_DEOPT" "$T_DEOPT")
  VERDICT=SAME; diff_fn add >"$d/dj.out"
  check "diff_fn: mono vs deopt -> DIFF, 'before=0 after=1'" \
    "$FV|$VERDICT|$(djhas '    before=0 after=1  [add@TURBOFAN_JS] deopt-eager (not a Smi)')" "DIFF|DIFF|1"
  TXA=("$T_MONO" "$T_MONO" "$T_MONO")
  VERDICT=SAME; diff_fn add >"$d/dj.out"
  check "diff_fn: mono vs mono -> SAME (empty deopt multisets past the guard)" \
    "$FV|$VERDICT|$(djhas '  add: SAME -- identical deopt multiset (before 0 deopt(s), 0 invalidation(s) | after 0 deopt(s), 0 invalidation(s))')" "SAME|SAME|1"
  TXB=("$T_DEOPT" "$T_DEOPT" "$T_DEOPT"); TXA=("$T_DEOPT" "$T_MONO" "$T_DEOPT")
  VERDICT=SAME; diff_fn add >"$d/dj.out"
  check "diff_fn: after run 2 lost the deopt -> NO-VERDICT naming after (no before line)" \
    "$FV|$VERDICT|$(djhas '  add: NO-VERDICT -- after: null control: run 2 differs from run 1 (1 record(s) differ, first: run 1 x1 | run 2 x0  [add@TURBOFAN_JS] deopt-eager (not a Smi))')|$(grep -c -e ' -- before: ' "$d/dj.out" || true)" \
    "NO-VERDICT|NO-VERDICT|1|0"
  TXB=("$T_DEOPT" "$T_DEOPT" "$T_MONO"); TXA=("$T_DEOPT" "$T_DEOPT" "$T_DEOPT")
  VERDICT=SAME; diff_fn add >"$d/dj.out"
  check "diff_fn: before run 3 lost the deopt -> NO-VERDICT naming before (no after line)" \
    "$FV|$VERDICT|$(grep -c -e '^  add: NO-VERDICT -- before: null control: run 3 differs from run 1 ' "$d/dj.out" || true)|$(grep -c -e ' -- after: ' "$d/dj.out" || true)" \
    "NO-VERDICT|NO-VERDICT|1|0"
  # judge stubbed OK (in a subshell): runs 2 differ from runs 1, so only a verdict read from run 1 says SAME 1 | 1
  RCB=(0 0); RCA=(0 0); TXB=("$ED" "$E9"); TXA=("$ED" "$ED"$'\n'"$BEND"$'\n'"$D10")
  ( judge() { JV=OK; JWHY=""; }
    VERDICT=SAME; diff_fn add >"$d/dj.out"; printf '%s|%s' "$FV" "$VERDICT" >"$d/s2" )
  check "diff_fn: the verdict multisets are read from run 1 (judge stubbed OK; run 2 has 0 | 2 deopts)" \
    "$(cat "$d/s2" 2>/dev/null)|$(djhas '  add: SAME -- identical deopt multiset (before 1 deopt(s), 0 invalidation(s) | after 1 deopt(s), 0 invalidation(s))')" "SAME|SAME|1"
  check "worst: NO-VERDICT > DIFF > SAME, both argument orders" \
    "$(worst NO-VERDICT DIFF) $(worst DIFF NO-VERDICT) $(worst DIFF SAME) $(worst SAME DIFF) $(worst SAME NO-VERDICT) $(worst SAME SAME)" \
    "NO-VERDICT NO-VERDICT DIFF DIFF NO-VERDICT SAME"
  RCB=(0 0); RCA=(0 0); TXB=("$T_MONO" "$T_MONO"); TXA=("$T_DEOPT" "$T_DEOPT"); got=""
  for x in nosuch add - add nosuch - add isPosixPathSeparator - isPosixPathSeparator add; do
    if [[ $x == - ]]; then VERDICT=SAME; got="$got |"; else diff_fn "$x" >"$d/dj.out"; got="$got $FV>$VERDICT"; fi
  done
  check "diff_fn: fns fold with worst() (NO-VERDICT then DIFF, DIFF then NO-VERDICT, DIFF then SAME, SAME then DIFF)" "$got" \
    " NO-VERDICT>NO-VERDICT DIFF>NO-VERDICT | DIFF>DIFF NO-VERDICT>NO-VERDICT | DIFF>DIFF SAME>DIFF | SAME>SAME DIFF>DIFF"

  # --- diff_fn with I records: three equal runs per side; "FV|VERDICT|<n> before= line(s)" and the named lines ---
  RCB=(0 0 0); RCA=(0 0 0)
  dj3() { TXB=("$1" "$1" "$1"); TXA=("$2" "$2" "$2"); VERDICT=SAME; diff_fn add >"$d/dj.out"; got="$FV|$VERDICT|$(grep -c -e '^    before=' "$d/dj.out" || true)"; }
  i5() { got="$got|$(djhas '  add: before 2 optimized compile(s) [add@MAGLEV x1, add@TURBOFAN_JS x1], 0 deopt(s), 1 invalidation(s)')|$(djhas '  add: after  2 optimized compile(s) [add@MAGLEV x1, add@TURBOFAN_JS x1], 0 deopt(s), 1 invalidation(s)')|$(djhas '  add: SAME -- identical deopt multiset (before 0 deopt(s), 1 invalidation(s) | after 0 deopt(s), 1 invalidation(s))')"; }
  dj3 "$EM"$'\n'"$E9"$'\n'"$MM"$'\n'"$MT" "$EM"$'\n'"$E9"$'\n'"$MT"; i5; x=$got
  dj3 "$EM"$'\n'"$E9"$'\n'"$MT" "$EM"$'\n'"$E9"$'\n'"$MT"$'\n'"$MM"; i5
  check "I5 diff_fn: a MAGLEV I beside its TURBOFAN_JS I on one side only (a GC freed the MAGLEV code on the other), both orders -> SAME" "$x#$got" "SAME|SAME|0|1|1|1#SAME|SAME|0|1|1|1"
  dj3 "$EM"$'\n'"$MM" "$EM"
  check "I6 diff_fn: a MAGLEV I with no TURBOFAN_JS I, before only -> DIFF, 'before=1 after=0  [add@MAGLEV] dep-invalidate (..)'" \
    "$got|$(djhas '    before=1 after=0  [add@MAGLEV] dep-invalidate (dependent prototype chain changed)')|$(djhas '  add: DIFF -- deopt multiset differs (before 0 deopt(s), 1 invalidation(s) | after 0 deopt(s), 0 invalidation(s))')" "DIFF|DIFF|1|1|1"
  dj3 "$T_MONO" "$T_MONO"$'\n'"$MT"
  check "I7 diff_fn: an invalidation after only, no deopt on either side -> DIFF, 'before=0 after=1  [add@TURBOFAN_JS] dep-invalidate (..)'" \
    "$got|$(djhas '    before=0 after=1  [add@TURBOFAN_JS] dep-invalidate (dependent prototype chain changed)')|$(djhas '  add: after  1 optimized compile(s) [add@TURBOFAN_JS x1], 0 deopt(s), 1 invalidation(s)')|$(djhas '  add: DIFF -- deopt multiset differs (before 0 deopt(s), 0 invalidation(s) | after 0 deopt(s), 1 invalidation(s))')" "DIFF|DIFF|1|1|1|1"
  dj3 "$T_MONO"$'\n'"$MT" "$T_MONO"$'\n'"$MR"
  check "I8 diff_fn: one invalidation per side, another reason -> DIFF, one line per reason" \
    "$got|$(djhas '    before=1 after=0  [add@TURBOFAN_JS] dep-invalidate (dependent prototype chain changed)')|$(djhas '    before=0 after=1  [add@TURBOFAN_JS] dep-invalidate (field type constness changed)')" "DIFF|DIFF|2|1|1"
  dj3 "$EM"$'\n'"$MM" "$T_MONO"$'\n'"$MT"
  check "I9 diff_fn: one invalidation per side, same reason, another code kind -> DIFF, one line per kind" \
    "$got|$(djhas '    before=1 after=0  [add@MAGLEV] dep-invalidate (dependent prototype chain changed)')|$(djhas '    before=0 after=1  [add@TURBOFAN_JS] dep-invalidate (dependent prototype chain changed)')" "DIFF|DIFF|2|1|1"
  dj3 "$E9"$'\n'"$MT"$'\n'"$E9"$'\n'"$MT" "$T_MONO"$'\n'"$MT"; x=$(djhas '  add: DIFF -- deopt multiset differs (before 0 deopt(s), 2 invalidation(s) | after 0 deopt(s), 1 invalidation(s))')
  dj3 "$T_MONO"$'\n'"$MT" "$E9"$'\n'"$MT"$'\n'"$E9"$'\n'"$MT"
  check "I10 diff_fn: one invalidation vs two identical ones -> DIFF, 'before=1 after=2  [add@TURBOFAN_JS] dep-invalidate (..)'" \
    "$got|$(djhas '    before=1 after=2  [add@TURBOFAN_JS] dep-invalidate (dependent prototype chain changed)')|$(djhas '  add: after  2 optimized compile(s) [add@TURBOFAN_JS x2], 0 deopt(s), 2 invalidation(s)')|$(djhas '  add: DIFF -- deopt multiset differs (before 0 deopt(s), 1 invalidation(s) | after 0 deopt(s), 2 invalidation(s))')|$x" "DIFF|DIFF|1|1|1|1|1"
  dj3 "$MT" "$T_MONO"
  check "I11 diff_fn: an I and no E, before only -> NO-VERDICT naming before (no after line)" \
    "$got|$(djhas "  add: NO-VERDICT -- before: invalidation of 'add' without an optimized compile in run 1")|$(grep -c -e ' -- after: ' "$d/dj.out" || true)|$(djhas '  add: before 0 optimized compile(s), 0 deopt(s), 1 invalidation(s)')" "NO-VERDICT|NO-VERDICT|0|1|0|1"

  # two functions named add, one on MAGLEV and one on TURBOFAN_JS code (two sfi addresses); one function, two events
  x="${MT/5c6c1/5c751}"; dj3 "$(jn "$EM" "$E9" "$x" "$MM")" "$(jn "$EM" "$E9" "$x")"
  got="$got|$(djhas '    before=1 after=0  [add@MAGLEV] dep-invalidate (dependent prototype chain changed)')"; x=$got
  dj3 "$(jn "$EM" "$E9" "$MT")" "$(jn "$EM" "$MM" "$E9" "$MT")"
  check "O5 diff_fn: one side only holds the MAGLEV I of another function of that name, or of an earlier event -> DIFF, one '[add@MAGLEV] dep-invalidate (..)' line" \
    "$x#$got|$(djhas '    before=0 after=1  [add@MAGLEV] dep-invalidate (dependent prototype chain changed)')" "DIFF|DIFF|1|1#DIFF|DIFF|1|1"
  x="${MT/5c6c1/5c751}"; x=$(jn "$EM" "$E9" "$x"); TXB=("$x" "$x"$'\n'"$MM" "$x"); TXA=("$x" "$x" "$x"); VERDICT=SAME; diff_fn add >"$d/dj.out"
  check "O6 diff_fn: the MAGLEV I of another function of that name in run 2 only -> NO-VERDICT, null control" \
    "$FV|$VERDICT|$(djhas '  add: NO-VERDICT -- before: null control: run 2 differs from run 1 (1 record(s) differ, first: run 1 x0 | run 2 x1  [add@MAGLEV] dep-invalidate (dependent prototype chain changed))')" "NO-VERDICT|NO-VERDICT|1"

  # --- TIER_AWK (the REPORTED tier section; PLAN A1 / A2): canned text the run_side way (tr, KEEP_AWK), a fresh
  # DEOPT_AWK pass, then TIER_AWK as tier_fn runs it. tie FN TEXT [LINE] -> line LINE ($ = the last; all when none),
  # "tier    FN  s  " cut, ";" per line ---
  local SEMI INL LZE XB PRE
  SEMI=$(printf '%s\n' "$T_DEOPT" | sed -n 11p); INL='            ;;; deoptimize at <file:///a/inner.js:2:33> inlined at <file:///b/drv.js:3:31>'
  LZE="${E9//JSFunction add /JSFunction lazyFn }"; XB="${D10/deopt-eager/deopt-Eager}"
  PRE=$(printf '%s\n' "$T_DEOPT" | sed -n 1,6p)
  mko() { printf '@@LITE-MARK op %s\n' "$@"; }
  tie() {
    local k r
    k=$(printf '%s\n' "$2" | tr '\000' '?' | awk "$KEEP_AWK"); r=$(printf '%s\n' "$k" | awk -v fn="$1" "$DEOPT_AWK")
    { awk -v fn="$1" -v side=s "$TIER_AWK" <(printf '%s\n' "$r") <(printf '%s\n' "$k") || echo "tier    $1  s  !awk exited $?"; } \
      | sed -n "${3:-1,\$}p" | cut -c "$((14 + ${#1}))"- | tr '\n' ';'
  }
  check "T1 A1 compiles + cycles: fn=add -> TURBOFAN_JS 1, 'cycles 0' (no E after the D); + E9 -> 'cycles 1'; an OSR compile -> MAGLEV-OSR 1" \
    "$(tie add "$T_DEOPT" 1)$(tie add "$T_DEOPT" 2)$(tie add "$T_DEOPT"$'\n'"$E9" 2)$(tie loopFn "$OSRC"$'\n'"$OSR" 1)" \
    "compiles MAGLEV 0, MAGLEV-OSR 0, TURBOFAN_JS 1, TURBOFAN_JS-OSR 0;cycles 0: TURBOFAN_JS > deopt;cycles 1: TURBOFAN_JS > deopt > TURBOFAN_JS;compiles MAGLEV 0, MAGLEV-OSR 1, TURBOFAN_JS 0, TURBOFAN_JS-OSR 0;"
  check "T2 A1 deopt line: bytecode offset and ';;;' position as base names (offset 2; the P copy: offset 14, /elsewhere/drv.js; an inlined chain)" \
    "$(tie add "$T_DEOPT" 3)$(tie add "$P" 3)$(tie add "$ED"$'\n'"$INL" 3)" \
    "deopt 1/1: TURBOFAN_JS deopt-eager (not a Smi), bytecode offset 2, at drv-deopt.js:1:31;deopt 1/1: TURBOFAN_JS deopt-eager (not a Smi), bytecode offset 14, at drv.js:9:9;deopt 1/1: TURBOFAN_JS deopt-eager (not a Smi), bytecode offset 2, at inner.js:2:33 inlined at drv.js:3:31;"
  check "T3 A1 a ';;;' line only after the next line-start '[' line -> 'no source position'; an unread bailout naming fn -> 'deopts unreadable (1 bailout line(s), 0 D record(s))'" \
    "$(tie lazyFn "$LZE"$'\n'"$LZ"$'\n'"$BEND"$'\n'"$SEMI" 3)$(tie add "$T_MONO"$'\n'"$XB" 3)" \
    "deopt 1/1: TURBOFAN_JS deopt-lazy ((unknown)), bytecode offset 13, no source position;deopts unreadable (1 bailout line(s), 0 D record(s));"
  check "T4 A2 ops window: 1 2 TF 3 -> 'after op 2, before op 3'; TF 3 4 -> 'before op 3'; 1 2 TF -> 'after op 2'; none; '@@LITE-MARK start' ignored" \
    "$(tie add "$PRE"$'\n'"$(mko 1 2)"$'\n'"$E9"$'\n'"$(mko 3)" '$')$(tie add "$PRE"$'\n'"$E9"$'\n'"$(mko 3 4)" '$')$(tie add "$PRE"$'\n'"$(mko 1 2)"$'\n'"$E9" '$')$(tie add "$T_MONO" '$')$(tie add "$PRE"$'\n'"$(mko 1)"$'\n'"@@LITE-MARK start"$'\n'"$E9"$'\n'"$(mko 3)" '$')" \
    "ops until TURBOFAN_JS: after op 2, before op 3;ops until TURBOFAN_JS: before op 3;ops until TURBOFAN_JS: after op 2;ops until TURBOFAN_JS: no @@LITE-MARK op lines;ops until TURBOFAN_JS: after op 1, before op 3;"
  check "T5 A2 markers unreadable: op 5 then 4; op 2 then 2 (strictly increasing); '@@LITE-MARK' past column 1; a bad op line" \
    "$(tie add "$PRE"$'\n'"$(mko 5 4)"$'\n'"$E9" '$')$(tie add "$PRE"$'\n'"$(mko 2 2)"$'\n'"$E9" '$')$(tie add "$PRE"$'\n'"$(mko 1)"$'\n'"x@@LITE-MARK op 9"$'\n'"$E9" '$')$(tie add "$PRE"$'\n'"$(mko 1)"$'\n'"@@LITE-MARK op x"$'\n'"$E9" '$')" \
    "ops until TURBOFAN_JS: markers unreadable (op 4 after op 5);ops until TURBOFAN_JS: markers unreadable (op 2 after op 2);ops until TURBOFAN_JS: markers unreadable (@@LITE-MARK not at line start);ops until TURBOFAN_JS: markers unreadable (bad op line after op 1: want @@LITE-MARK op <1-15 digits>);"
  check "T6 A2 'not compiled in run 1': ops 1 2 3, no TURBOFAN_JS compile; ops 1 2 around a TURBOFAN_JS line with a glued tail (DEOPT_AWK: X) -> last marker op 2" \
    "$(tie add "$PRE"$'\n'"$(mko 1 2 3)" '$')$(tie add "$PRE"$'\n'"$(mko 1)"$'\n'"${E9}zz"$'\n'"$(mko 2)" '$')" \
    "ops until TURBOFAN_JS: not compiled in run 1 (last marker op 3);ops until TURBOFAN_JS: not compiled in run 1 (last marker op 2);"

  # --- this script end to end: a fake node (bash) logs argv, prints a version, answers --v8-options with $fk/v8o.txt
  # (ten lines of test/fixtures/v8flags/v8-options.v26.8.2.txt, verbatim: allow-natives-syntax bool,
  # max-inlined-bytecode-size int, lazy-feedback-allocation bool, turbo-filter string, trace-osr bool; exit
  # $FAKE_V8O_RC instead when set) before its run counter, cats ./trace.<n>.txt or ./trace.txt
  # from cwd (n = its run count in that driver dir), in a cwd ending in /after also cats $FAKE_AFTER_EXTRA (when set),
  # exits with ./rc or 0, and exits 7 if NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE or NODE_REDIRECT_WARNINGS
  # reached it ---
  local fk="$d/fk" D1 D2 out
  local SN=""   # the node spawn passes when set (the DA rows: $ab/node), else $fk/node
  mkdir -p "$fk" "$d/cwd" "$d/tmp"
  printf '%s\n' "#!$BASH" 'd=$(dirname "$0")' 'printf "%s\n" "$*" >>"$d/log"' \
    'if [ -n "${NODE_OPTIONS+x}" ]; then echo "NODE_OPTIONS leaked"; exit 7; fi' \
    'if [ -n "${NODE_OPTIONS+x}${NODE_V8_COVERAGE+x}${NODE_COMPILE_CACHE+x}${NODE_REDIRECT_WARNINGS+x}" ]; then echo "a NODE_* env var leaked"; exit 7; fi' \
    'case "$1" in --version) if [ -n "${FAKE_VER_RC:-}" ]; then exit "$FAKE_VER_RC"; fi; echo v26.8.2; exit 0 ;; esac' \
    'case "$1" in --v8-options) if [ -n "${FAKE_V8O_RC:-}" ]; then exit "$FAKE_V8O_RC"; fi; cat "$d/v8o.txt"; exit 0 ;; esac' \
    'c="$d/$(basename "$PWD").n"; n=$(( $(cat "$c" 2>/dev/null || echo 0) + 1 )); echo "$n" >"$c"' \
    'if [ -f "./trace.$n.txt" ]; then cat "./trace.$n.txt"; elif [ -f ./trace.txt ]; then cat ./trace.txt; fi' \
    'case "$PWD" in */after) if [ -n "${FAKE_AFTER_EXTRA:-}" ]; then cat "$FAKE_AFTER_EXTRA"; fi ;; esac' \
    'if [ -f ./rc ]; then exit "$(cat ./rc)"; fi' 'exit 0' >"$fk/node"
  chmod +x "$fk/node"
  printf '%s\n' \
    '  --allow-natives-syntax (allow natives syntax)' \
    '        type: bool  default: --no-allow-natives-syntax' \
    '  --max-inlined-bytecode-size (maximum size of bytecode for a single inlining)' \
    '        type: int  default: --max-inlined-bytecode-size=460' \
    '  --lazy-feedback-allocation (Allocate feedback vectors lazily)' \
    '        type: bool  default: --lazy-feedback-allocation' \
    '  --turbo-filter (optimization filter for TurboFan compiler)' \
    '        type: string  default: --turbo-filter="*"' \
    '  --trace-osr (trace on-stack replacement)' \
    '        type: bool  default: --no-trace-osr' >"$fk/v8o.txt"
  # shim dirs put first on PATH: DIR/tee fails (exit 1) on the files under OUT/raw/ only (say() keeps the real tee);
  # DIR/tr fails (exit 6) on run_side's `tr '\000' '?'` only; DIR/awk fails (exit 5) on run_side's keep filter only
  mktee() { # DIR OUT
    mkdir -p "$1"
    printf '%s\n' "#!$BASH" "for a; do case \"\$a\" in $(printf '%q' "$2/raw/")*) cat >/dev/null; exit 1 ;; esac; done" \
      "exec $(command -v tee) \"\$@\"" >"$1/tee"
    chmod +x "$1/tee"
  }
  mktr() { printf '%s\n' "#!$BASH" 'case "$1" in "\\000") cat >/dev/null; exit 6 ;; esac' "exec $(command -v tr) \"\$@\"" >"$1/tr"; chmod +x "$1/tr"; }
  mkawk() { printf '%s\n' "#!$BASH" 'case "$1" in "/^\\["*) cat >/dev/null; exit 5 ;; esac' "exec $(command -v awk) \"\$@\"" >"$1/awk"; chmod +x "$1/awk"; }
  mktee "$d/shim" "$d/ot"                         # tee fails
  mktee "$d/shim2" "$d/oa"; mktr "$d/shim2"; mkawk "$d/shim2"   # tee, tr and awk fail
  mktee "$d/shim3" "$d/or"; mktr "$d/shim3"       # tee and tr fail
  mkd() { mkdir -p "$d/$1"; : >"$d/$1/driver.js"; printf '%s\n' "$2" >"$d/$1/trace.txt"; }
  mkd deop "$T_DEOPT"; mkd deop2 "$T_DEOPT"; mkd mono "$T_MONO"; mkd twice "$T_DEOPT"$'\n'"$D10"
  mkd nc "$T_DEOPT"; printf '%s\n' "$T_MONO" >"$d/nc/trace.2.txt"
  mkd rc3 "$T_DEOPT"; echo 3 >"$d/rc3/rc"
  mkd xb "$T_MONO"$'\n'"${D10/deopt-eager/deopt-Eager}"
  mkd glue "$T_MONO"$'\n'"....$D10"
  mkd nul "$T_MONO"; printf 'abc\000%s\n' "$D10" >>"$d/nul/trace.txt"     # driver text, a NUL, then a bailout: one line
  mkd nul0 "$T_MONO"; printf '\000%s\n' "$D10" >>"$d/nul0/trace.txt"      # a NUL, then a bailout: one line
  mkd gluee "....[completed compilingX${E9#'[completed compiling'}"$'\n'"$D10"
  D1="$d/mono/driver.js"; D2="$d/deop/driver.js"
  spawn() { # ENV|- args... -> "rc|VERDICT line(s)|node spawns"; output in $d/sp.out. Host NODE_OPTIONS / editor env
    local -a e=()  # never reach the child (rows that need one set it)
    [[ "$1" == - ]] || e=("$1")
    shift
    rm -f "$fk"/*.n; : >"$fk/log"
    (cd "$d/cwd" && env -u NODE_OPTIONS -u GIT_EDITOR -u EDITOR -u VISUAL ${e[@]+"${e[@]}"} TMPDIR="$d/tmp" \
      "$BASH" "$SELF" --node "${SN:-$fk/node}" "$@") >"$d/sp.out" 2>&1 && rc=0 || rc=$?
    printf '%s|%s|%s' "$rc" "$(awk '/^VERDICT /{ printf "%s%s", (n++ ? "," : ""), $0 }' "$d/sp.out")" "$(wc -l <"$fk/log" | tr -d ' ')"
  }
  has() { grep -c -F -x -e "$1" "$d/sp.out" || true; }
  check "e2e: 1 deopt vs 2 identical deopts (R=3) -> exit 1 DIFF, exactly 8 spawns, the before=1 after=2 line" \
    "$(spawn - --fn add "$D2" "$d/twice/driver.js")|$(has '    before=1 after=2  [add@TURBOFAN_JS] deopt-eager (not a Smi)')" "1|VERDICT DIFF|8|1"
  check "e2e: mono vs deopt -> exit 1 DIFF (before=0 after=1)" \
    "$(spawn - --fn add "$D1" "$D2")|$(has '    before=0 after=1  [add@TURBOFAN_JS] deopt-eager (not a Smi)')" "1|VERDICT DIFF|8|1"
  check "e2e: mono vs mono -> exit 0 SAME; without --out nothing is written (cwd and TMPDIR stay empty)" \
    "$(spawn - --fn add "$D1" "$D1")|$(has '  add: SAME -- identical deopt multiset (before 0 deopt(s), 0 invalidation(s) | after 0 deopt(s), 0 invalidation(s))')|$(find "$d/cwd" "$d/tmp" -mindepth 1 | wc -l | tr -d ' ')" \
    "0|VERDICT SAME|8|1|0"
  check "e2e: NODE_OPTIONS set in the environment never reaches node (mono vs mono still SAME)" \
    "$(spawn NODE_OPTIONS=--st-probe --fn add "$D1" "$D1")" "0|VERDICT SAME|8"
  check "e2e: guard -> exit 2, each side says 'no optimized compile of 'nosuch' in run 1'" \
    "$(spawn - --fn nosuch "$D2" "$d/deop2/driver.js")|$(grep -c -E -e "^  nosuch: NO-VERDICT -- (before|after): no optimized compile of 'nosuch' in run 1 \\(" "$d/sp.out" || true)" \
    "2|VERDICT NO-VERDICT|8|2"
  check "e2e: null control -> exit 2 naming after: 'null control: run 2 differs from run 1'" \
    "$(spawn - --fn add "$D2" "$d/nc/driver.js")|$(grep -c -e '^  add: NO-VERDICT -- after: null control: run 2 differs from run 1 (' "$d/sp.out" || true)|$(grep -c -e ' -- before: ' "$d/sp.out" || true)" \
    "2|VERDICT NO-VERDICT|8|1|0"
  check "e2e: driver exit 3 (before) -> exit 2 'before: driver exited 3 in run 1'" \
    "$(spawn - --fn add "$d/rc3/driver.js" "$D2")|$(has '  add: NO-VERDICT -- before: driver exited 3 in run 1')" "2|VERDICT NO-VERDICT|8|1"
  cp "$d/sp.out" "$d/rc3.out"   # read by T8 and T13
  check "e2e: an unparseable bailout naming fn (after) -> exit 2 'unparseable trace line naming 'add' in run 1: ...'" \
    "$(spawn - --fn add "$D2" "$d/xb/driver.js")|$(has "  add: NO-VERDICT -- after: unparseable trace line naming 'add' in run 1: bailout: kind 'deopt-Eager'")" \
    "2|VERDICT NO-VERDICT|8|1"
  check "e2e: a bailout glued after driver output on one line (after) -> exit 2 'trace text not at line start', never DIFF" \
    "$(spawn - --fn add "$D2" "$d/glue/driver.js")|$(has "  add: NO-VERDICT -- after: unparseable trace line naming 'add' in run 1: trace text not at line start")" \
    "2|VERDICT NO-VERDICT|8|1"
  check "e2e --out: driver text, a NUL, then a bailout on one line (after) -> exit 2 'trace text not at line start', never SAME; the raw file keeps the NUL" \
    "$(spawn - --out "$d/on" --fn add "$D1" "$d/nul/driver.js")|$(has "  add: NO-VERDICT -- after: unparseable trace line naming 'add' in run 1: trace text not at line start")|$(tr -d -c '\000' <"$d/on/raw/after/run.1.txt" | wc -c | tr -d ' ')" \
    "2|VERDICT NO-VERDICT|8|1|1"
  check "e2e: a NUL, then a bailout at the start of a line (after) -> exit 2 'trace text not at line start', never SAME" \
    "$(spawn - --fn add "$D1" "$d/nul0/driver.js")|$(has "  add: NO-VERDICT -- after: unparseable trace line naming 'add' in run 1: trace text not at line start")" \
    "2|VERDICT NO-VERDICT|8|1"
  check "e2e: '[completed compilingX' glued after driver output, then a bailout (after) -> exit 2 'trace text not at line start', never SAME" \
    "$(spawn - --fn add "$D2" "$d/gluee/driver.js")|$(has "  add: NO-VERDICT -- after: unparseable trace line naming 'add' in run 1: trace text not at line start")" \
    "2|VERDICT NO-VERDICT|8|1"
  check "e2e --out: exit 1 DIFF; report.txt holds the verdict; raw/before + raw/after hold 3 + 3 files, addresses kept" \
    "$(spawn - --out "$d/o" --fn add "$D1" "$D2")|$(grep -c '^VERDICT DIFF$' "$d/o/report.txt" 2>/dev/null || true)|$(find "$d/o/raw/before" -type f | wc -l | tr -d ' ')+$(find "$d/o/raw/after" -type f | wc -l | tr -d ' ')|$(grep -c -F -x -e "$D10" "$d/o/raw/after/run.2.txt" 2>/dev/null || true)" \
    "1|VERDICT DIFF|8|1|3+3|1"
  check "e2e --out: a tee failure on a driver exiting 3 -> exit 2 'cannot read driver output in run 1 (tee exited 1)', not 'driver exited'" \
    "$(spawn "PATH=$d/shim:$PATH" --out "$d/ot" --fn add "$d/rc3/driver.js" "$D2")|$(has '  add: NO-VERDICT -- before: cannot read driver output in run 1 (tee exited 1)')|$(grep -c -e 'driver exited' "$d/sp.out" || true)" \
    "2|VERDICT NO-VERDICT|8|1|0"
  check "e2e --out: an awk + tr + tee failure on a driver exiting 3 -> 'cannot read driver output in run 1 (awk exited 5)'" \
    "$(spawn "PATH=$d/shim2:$PATH" --out "$d/oa" --fn add "$d/rc3/driver.js" "$D2")|$(has '  add: NO-VERDICT -- before: cannot read driver output in run 1 (awk exited 5)')|$(grep -c -e 'tr exited' -e 'tee exited' -e 'driver exited' "$d/sp.out" || true)" \
    "2|VERDICT NO-VERDICT|8|1|0"
  check "e2e --out: a tr + tee failure on a driver exiting 3 -> 'cannot read driver output in run 1 (tr exited 6)'" \
    "$(spawn "PATH=$d/shim3:$PATH" --out "$d/or" --fn add "$d/rc3/driver.js" "$D2")|$(has '  add: NO-VERDICT -- before: cannot read driver output in run 1 (tr exited 6)')|$(grep -c -e 'tee exited' -e 'driver exited' "$d/sp.out" || true)" \
    "2|VERDICT NO-VERDICT|8|1|0"
  check "e2e --out: a failing node --version -> exit 2 after 1 spawn, nothing written (no OUT dir)" \
    "$(spawn FAKE_VER_RC=1 --out "$d/ov" --fn add "$D1" "$D2")|$(grep -c -e '^deopt-diff: cannot run .*/node --version$' "$d/sp.out" || true)|$([[ -e "$d/ov" ]] && echo exists || echo absent)" \
    "2|VERDICT NO-VERDICT|1|1|absent"
  # --- MD-46 (MD-50..58, lib/v8flags.sh): the --v8-flags allowlist, read from the fake node's canned --v8-options ---
  check "MD-50 accepted: --v8-flags '--allow-natives-syntax --no-lazy-feedback-allocation --max-inlined-bytecode-size=30' -> exit 1 DIFF, 8 spawns, spawn 2 is the --v8-options read" \
    "$(spawn - --fn add --v8-flags '--allow-natives-syntax --no-lazy-feedback-allocation --max-inlined-bytecode-size=30' "$D1" "$D2")|$(sed -n 2p "$fk/log")" \
    "1|VERDICT DIFF|8|--v8-options"
  local f; got=""; x=0
  for f in --snapshot-blob=F --turbo-filter=x --trace-osr --max-inlined-bytecode-size; do
    x=$((x + 1))
    got="$got#$(spawn - --out "$d/oa$x" --fn add --v8-flags "$f" "$D1" "$D2")|$(has "deopt-diff: --v8-flags must not set $f: only V8 tuning flags of this node binary are accepted (node's own options, and V8 flags that log, trace, print, profile, dump or take a file or path, are refused)")|$([[ -e "$d/oa$x" ]] && echo exists || echo absent)"
  done
  check "MD-50 refused after the --v8-options read: --out + --v8-flags --snapshot-blob=F (no V8 flag) / --turbo-filter=x (string) / --trace-osr (trace family) / --max-inlined-bytecode-size (int, no =N) -> exit 2, 2 spawns, the allowlist die line once, no OUT dir" \
    "$got" "#2|VERDICT NO-VERDICT|2|1|absent#2|VERDICT NO-VERDICT|2|1|absent#2|VERDICT NO-VERDICT|2|1|absent#2|VERDICT NO-VERDICT|2|1|absent"
  check "MD-56 a failing node --v8-options (FAKE_V8O_RC=1) -> exit 2 after 2 spawns, 'cannot run .../node --v8-options', nothing written (no OUT dir)" \
    "$(spawn FAKE_V8O_RC=1 --out "$d/ow" --fn add "$D1" "$D2")|$(grep -c -e '^deopt-diff: cannot run .*/node --v8-options$' "$d/sp.out" || true)|$([[ -e "$d/ow" ]] && echo exists || echo absent)" \
    "2|VERDICT NO-VERDICT|2|1|absent"

  # --- the REPORTED tier section end to end (PLAN A3, A5, MD-20, A9): mx / dx are mono / deop driver dirs whose
  # trace.txt put() rewrites between runs; mktaw DIR BODY writes an awk shim (first on PATH) that runs BODY for
  # TIER_AWK only (the one awk with `-v side=` as its 3rd / 4th args) and never reads stdin ---
  local EX N4L PAD='@@LITE-MARK pad'
  EX=$(printf '%s\n' "$SEMI" '@@LITE-MARK op 1' '@@LITE-MARK op 2' '@@LITE-MARK op x' '....@@LITE-MARK op 3')
  for f in 1 2 3 4 5 6 7 8 9 10 11 12 13 14; do PAD=$PAD$'\n'$PAD; done   # 2^14 = 16384 lines (256 KiB > a 64 KiB pipe)
  mkd mx "$T_MONO"; mkd dx "$T_DEOPT"
  put() { printf '%s\n' "$T_MONO$1" >"$d/mx/trace.txt"; printf '%s\n' "$T_DEOPT$1" >"$d/dx/trace.txt"; }
  sm() { [[ "$(grep -v -e '^tier    ' "$d/m0.out" || true)" == "$(grep -v -e '^tier    ' "$d/sp.out" || true)" ]] && echo same || echo differs; }
  uw() { echo "$(has "tier    add  before  unreadable (awk exited $1)")$(has "tier    add  after  unreadable (awk exited $1)")"; }
  mktaw() { mkdir -p "$1"; printf '%s\n' "#!$BASH" "case \"\${3:-} \${4:-}\" in \"-v side=\"*) $2 ;; esac" \
    "exec $(command -v awk) \"\$@\"" >"$1/awk"; chmod +x "$1/awk"; }
  mktaw "$d/ta5" 'exit 5'; mktaw "$d/ta0" 'exit 0'; mktaw "$d/tap" 'echo "tier    add  x  PARTIAL"; exit 5'
  mktaw "$d/taf" 'echo "tier    add  x  OK"; echo FOREIGN; exit 0'
  mktaw "$d/tam" 'echo "tier    add  x  OK"; echo "tier   add  x  3SP"; echo "tier    add  x  OK"; exit 0'
  mktaw "$d/tab" 'echo "tier    add  x  OK"; echo; exit 0'
  put ""; got=$(spawn - --fn add "$d/mx/driver.js" "$d/dx/driver.js"); cp "$d/sp.out" "$d/m0.out"
  got="$got#$(has 'tier    add  after  deopt 1/1: TURBOFAN_JS deopt-eager (not a Smi), bytecode offset 2, at drv-deopt.js:1:31')"
  put $'\n'"$EX"
  check "T7 A3 never moves the verdict: mono|deop without, then with 5 extra lines (';;;', ops 1 2, 'op x', '....@@LITE-MARK op 3') -> same rc, VERDICT, 8 spawns, non-tier lines; tier lines read them" \
    "$got#$(spawn - --fn add "$d/mx/driver.js" "$d/dx/driver.js")#$(sm)#$(has 'tier    add  before  ops until TURBOFAN_JS: markers unreadable (bad op line after op 2: want @@LITE-MARK op <1-15 digits>)')$(has 'tier    add  after  ops until TURBOFAN_JS: markers unreadable (bad op line after op 2: want @@LITE-MARK op <1-15 digits>)')" \
    "1|VERDICT DIFF|8#1#1|VERDICT DIFF|8#same#11"
  put ""
  check "T8 MD-20 / A5: TIER_AWK exits 5, or exits 0 printing nothing -> 'unreadable (awk exited 5|0)' per side; rc, VERDICT, spawns, non-tier lines unchanged; run 1 exit 3 -> 'not reported (run 1: 3)'" \
    "$(spawn "PATH=$d/ta5:$PATH" --fn add "$d/mx/driver.js" "$d/dx/driver.js")|$(uw 5)|$(sm)#$(spawn "PATH=$d/ta0:$PATH" --fn add "$d/mx/driver.js" "$d/dx/driver.js")|$(uw 0)|$(sm)#$(grep -c -F -x -e 'tier    add  before  not reported (run 1: 3)' "$d/rc3.out" || true)" \
    "1|VERDICT DIFF|8|11|same#1|VERDICT DIFF|8|11|same#1"
  IFS= read -r -d '' N4L <<'EOF' || true
tier    REPORTED: run 1 of each side, never part of the verdict
tier    add  before  compiles MAGLEV 0, MAGLEV-OSR 0, TURBOFAN_JS 1, TURBOFAN_JS-OSR 0
tier    add  before  cycles 0: TURBOFAN_JS
tier    add  before  ops until TURBOFAN_JS: no @@LITE-MARK op lines
tier    add  after  compiles MAGLEV 0, MAGLEV-OSR 0, TURBOFAN_JS 1, TURBOFAN_JS-OSR 0
tier    add  after  cycles 0: TURBOFAN_JS > deopt
tier    add  after  deopt 1/1: TURBOFAN_JS deopt-eager (not a Smi), bytecode offset 2, at drv-deopt.js:1:31
tier    add  after  ops until TURBOFAN_JS: no @@LITE-MARK op lines
tier    addX  before  compiles MAGLEV 0, MAGLEV-OSR 0, TURBOFAN_JS 0, TURBOFAN_JS-OSR 0
tier    addX  before  cycles 0: none
tier    addX  before  ops until TURBOFAN_JS: no @@LITE-MARK op lines
tier    addX  after  compiles MAGLEV 0, MAGLEV-OSR 0, TURBOFAN_JS 0, TURBOFAN_JS-OSR 0
tier    addX  after  cycles 0: none
tier    addX  after  ops until TURBOFAN_JS: no @@LITE-MARK op lines
EOF
  check "T9 A9 (2) N4: --fn add,addX mono|deop -> exit 2, 8 spawns; tier lines exactly: header, then per fn in --fn order its before lines, then its after lines" \
    "$(spawn - --fn add,addX "$D1" "$D2")|$(grep -e '^tier    ' "$d/sp.out" || true)" "2|VERDICT NO-VERDICT|8|${N4L%$'\n'}"
  mkdir -p "$d/mixb" "$d/mixa"
  for x in mixb mixa; do
    : >"$d/$x/driver.js"; printf '%s\n' "$T_DEOPT" >"$d/$x/trace.1.txt"; printf '%s\n' "$T_MONO" >"$d/$x/trace.2.txt"; printf '%s\n' "$T_MONO" >"$d/$x/trace.3.txt"
  done
  check "T10 A9 (2) N5: each dir's run 1 deopts, runs 2 3 do not -> exit 2 (null control), 3 + 3 runs, both sides' tier deopt line read from run 1" \
    "$(spawn - --fn add "$d/mixb/driver.js" "$d/mixa/driver.js")|$(cat "$fk/mixb.n" 2>/dev/null)+$(cat "$fk/mixa.n" 2>/dev/null)|$(has 'tier    add  before  deopt 1/1: TURBOFAN_JS deopt-eager (not a Smi), bytecode offset 2, at drv-deopt.js:1:31')$(has 'tier    add  after  deopt 1/1: TURBOFAN_JS deopt-eager (not a Smi), bytecode offset 2, at drv-deopt.js:1:31')" \
    "2|VERDICT NO-VERDICT|8|3+3|11"
  got="$(spawn "PATH=$d/tap:$PATH" --fn add "$d/mx/driver.js" "$d/dx/driver.js")|$(grep -c -e PARTIAL "$d/sp.out" || true)|$(uw 5)|$(sm)"
  put $'\n'"$PAD"
  check "T11 A9 (2) N6: TIER_AWK prints 'tier    add  x  PARTIAL' then exits 5 -> no PARTIAL line, 'unreadable (awk exited 5)' per side; rc, VERDICT, spawns, non-tier lines unchanged; leg 2, SIGPIPE ignored + 16384 pad lines per trace: no producer 'write error' text" \
    "$got#$(trap '' PIPE; spawn "PATH=$d/tap:$PATH" --fn add "$d/mx/driver.js" "$d/dx/driver.js")|$(grep -c -e 'write error' "$d/sp.out" || true)|$(uw 5)|$(sm)" "1|VERDICT DIFF|8|0|11|same#1|VERDICT DIFF|8|0|11|same"
  put ""
  got=""
  for x in taf tam tab; do got="$got#$(spawn "PATH=$d/$x:$PATH" --fn add "$d/mx/driver.js" "$d/dx/driver.js")|$(grep -c -e FOREIGN -e '  x  ' "$d/sp.out" || true)|$(uw 0)"; done
  check "T12 A9 (1) N7: TIER_AWK exits 0 after a tier line + a foreign line, a 3-space 'tier' line between 2 tier lines, or a tier line + an empty line -> no shim line, 'unreadable (awk exited 0)' per side" \
    "$got" "#1|VERDICT DIFF|8|0|11#1|VERDICT DIFF|8|0|11#1|VERDICT DIFF|8|0|11"
  check "T13 A9 (2) gv-cmp sub-check 8: before run 1 exits 3 -> the after side still reads its own run 1: 'tier    add  after  compiles MAGLEV 0, MAGLEV-OSR 0, TURBOFAN_JS 1, TURBOFAN_JS-OSR 0'" \
    "$(grep -c -F -x -e 'tier    add  after  compiles MAGLEV 0, MAGLEV-OSR 0, TURBOFAN_JS 1, TURBOFAN_JS-OSR 0' "$d/rc3.out" || true)" "1"
  rf() { # LABEL FRAGMENT args...: refused with exit 2, 0 spawns, a die line holding FRAGMENT
    local l="$1" f="$2"; shift 2
    check "refused before any spawn: $l -> exit 2, 0 spawns, '$f'" \
      "$(spawn - "$@")|$(grep -F -e "$f" "$d/sp.out" | grep -c '^deopt-diff: ' || true)" "2|VERDICT NO-VERDICT|0|1"
  }
  rf "repeated fn" "fn 'add' is given twice" --fn add,add "$D1" "$D2"
  rf "qualified name" "fn must be a short V8 function name (e.g. add, get value; never Store.add), got 'Store.add'" --fn Store.add "$D1" "$D2"
  rf "--runs 1" "--runs must be an integer in [2, 20] (null control), got '1'" --runs 1 --fn add "$D1" "$D2"
  rf "--runs 21" "--runs must be an integer in [2, 20] (null control), got '21'" --runs 21 --fn add "$D1" "$D2"
  rf "one DRIVER" "need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got 1" --fn add "$D1"
  rf "a trace-deopt flag in --v8-flags" "--v8-flags must not set --trace_deopt: the script sets" --fn add --v8-flags=--trace_deopt "$D1" "$D2"
  rf "a non-flag in --v8-flags" "--v8-flags takes flags only (each starts with -- and a letter), got 'x.js'" --fn add --v8-flags=x.js "$D1" "$D2"
  rf "unknown option" "unknown option --nod (did you mean --node?)" --fn add --nod x "$D1" "$D2"
  rf "a trace-file-names flag in --v8-flags" "--v8-flags must not set --trace_file_names: it changes the <JSFunction NAME" \
    --fn add --v8-flags=--trace_file_names "$D1" "$D2"

  # --- R6 (Q-B57-FLAG): a compile V8 ran in the background (a flag implication overrode --no-concurrent-recompilation)
  # is X "background compile ..." for every fn; the `[marking ...` line says kConcurrent on every normal run (stays SAME).
  # The verbatim lines node v26.8.2 printed (cross-opus R2 / R3) ---
  local KM KC KD
  KM='[marking 0x1b92d2fb5b79 <JSFunction add (sfi = 0x24fc8dde7821)> for optimization to MAGLEV, ConcurrencyMode::kConcurrent, reason: hot and stable]'
  KC='[compiling method 0x1b92d2fb5b79 <JSFunction add (sfi = 0x24fc8dde7821)> (target MAGLEV), mode: ConcurrencyMode::kConcurrent]'
  KD='[completed compiling 0x1b92d2fb5b79 <JSFunction add (sfi = 0x24fc8dde7821)> (target MAGLEV) - took 0.000, 0.036, 0.001 ms]'
  mkd kc "$KM"$'\n'"$KC"$'\n'"$KD"; mkd kco "$KM"$'\n'"${KC//JSFunction add /JSFunction other }"$'\n'"$KD"
  mkd ks "$KM"$'\n'"${KC/kConcurrent]/kSynchronous]}"$'\n'"$KD"
  check "R6 e2e: a kConcurrent compile line naming add (before) / naming other (after) -> exit 2, 8 spawns, each side 'background compile (...)'" \
    "$(spawn - --fn add "$d/kc/driver.js" "$d/kco/driver.js")|$(has "  add: NO-VERDICT -- before: unparseable trace line naming 'add' in run 1: background compile (--no-concurrent-recompilation overridden by a V8 flag implication)")|$(has "  add: NO-VERDICT -- after: unparseable trace line naming 'add' in run 1: background compile (--no-concurrent-recompilation overridden by a V8 flag implication)")" \
    "2|VERDICT NO-VERDICT|8|1|1"
  check "R6 e2e: '[marking .. ConcurrencyMode::kConcurrent' + a kSynchronous compile line, both sides -> exit 0 SAME, 8 spawns (no over-refusal)" \
    "$(spawn - --fn add "$d/ks/driver.js" "$d/ks/driver.js")|$(has '  add: SAME -- identical deopt multiset (before 0 deopt(s), 0 invalidation(s) | after 0 deopt(s), 0 invalidation(s))')" "0|VERDICT SAME|8|1"
  got=""
  for x in --stress-concurrent-inlining --stress_concurrent_inlining_attach_code --no-stress-concurrent-inlining; do
    got="$got#$(spawn - --fn add --v8-flags "$x" "$D1" "$D2")|$(grep -c -F -e "deopt-diff: --v8-flags must not set $x: --stress-concurrent-inlining implies --concurrent-recompilation in V8, which overrides the script's --no-concurrent-recompilation (a background compile makes the deopt trace a race; every spelling of the flag is refused)" "$d/sp.out" || true)"
  done
  check "R6 refused before any spawn: --v8-flags --stress-concurrent-inlining / --stress_concurrent_inlining_attach_code / --no-stress-concurrent-inlining -> exit 2, 0 spawns, the die line once" \
    "$got" "#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1"
  # R26: env reads an argument with an = as NAME=value; a wrapper at $d/a=b/node would exec the fake (its log counts)
  mkdir -p "$d/a=b"; printf '%s\n' "#!$BASH" "exec $(printf '%q' "$fk/node") \"\$@\"" >"$d/a=b/node"; chmod +x "$d/a=b/node"
  rm -f "$fk"/*.n; : >"$fk/log"
  (cd "$d/cwd" && env -u NODE_OPTIONS -u GIT_EDITOR -u EDITOR -u VISUAL TMPDIR="$d/tmp" "$BASH" "$SELF" --node "$d/a=b/node" --fn add "$D1" "$D2") \
    >"$d/sp.out" 2>&1 && rc=0 || rc=$?
  check "R26 refused before any spawn: --node <d>/a=b/node (an = in the resolved path) -> exit 2, 0 spawns, 'node binary: an = is not allowed in the resolved path'" \
    "$rc|$(wc -l <"$fk/log" | tr -d ' ')|$(grep -c -F -e 'deopt-diff: node binary: an = is not allowed in the resolved path (env would read it as a NAME=value operand, not as the program): ' "$d/sp.out" || true)" \
    "2|0|1"

  # --- ref / file modes end to end (lib/stage.sh): a temp git repo $d/st/R (m/trace.txt: r1 = T_MONO, r2 = T_DEOPT; a
  # driver.js importing './trace.txt'); the fake node cats ./trace.txt from cwd = OUT/stage/<side>. tg isolates every
  # git call (no editor, no global / system config, no hooks, no signing, the six GIT_* vars stage_check refuses
  # unset) and sspawn runs this script with those six unset too, so the rows also run from inside a git hook. With no
  # git on PATH, or a failed repo set-up, the 23 rows (S1-S4, R1-R17, GT1-GT2) are ONE FAIL line ---
  local g="$d/st" R="$d/st/R" frz="$d/st/frz/trace.txt" top="" sr=0
  local -a RR
  tg() { env -u GIT_EDITOR -u EDITOR -u VISUAL -u GIT_DIR -u GIT_WORK_TREE -u GIT_INDEX_FILE -u GIT_OBJECT_DIRECTORY \
    -u GIT_COMMON_DIR -u GIT_CEILING_DIRECTORIES GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 \
    git -c core.hooksPath=/dev/null -c core.editor=false -c commit.gpgSign=false -c tag.gpgSign=false \
    -c user.name=self-test -c user.email=self-test@example.invalid "$@"; }
  sspawn() { ( unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_COMMON_DIR GIT_CEILING_DIRECTORIES
    export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1; spawn "$@" ); }
  if command -v git >/dev/null 2>&1; then
    mkdir -p "$R/m" "$g/frz" "$g/hl" "$g/sd" "$g/shim4"
    printf '%s\n' "import './trace.txt';" >"$R/driver.js"; printf '%s\n' '// imports nothing' >"$g/sd/noimp.js"
    printf '%s\n' "$T_MONO" >"$R/m/trace.txt"; cp "$R/m/trace.txt" "$frz"; printf '%s\n' "$D10" >"$g/extra.txt"
    { tg init -q "$R" && tg -C "$R" add driver.js m/trace.txt && tg -C "$R" commit -q -m r1 && tg -C "$R" tag r1 \
      && printf '%s\n' "$T_DEOPT" >"$R/m/trace.txt" && tg -C "$R" commit -q -a -m r2 && tg -C "$R" tag r2 \
      && ln "$R/m/trace.txt" "$g/hl/trace.txt" && top=$(tg -C "$R" rev-parse --show-toplevel); } >"$g/git.log" 2>&1 || sr=$?
  fi
  if ! command -v git >/dev/null 2>&1; then
    check "ref / file modes: git on PATH (the 23 staged rows S1-S4, R1-R17, GT1-GT2 need git; no git fails closed)" "git not found on PATH" "git found"
  elif [[ $sr != 0 ]]; then
    check "ref / file modes: temp git repo set up (init, commits r1 r2, tags r1 r2)" "git exited $sr: $(tail -n 1 "$g/git.log")" "ok"
  else
    RR=(--module m/trace.txt --driver "$R/driver.js" --repo "$R")
    check "S1 ref mode (temp git repo): --before-ref r1 --after-ref r2 -> exit 1 DIFF, 8 spawns, the before=0 after=1 line, 'mode    diff (ref)  runs 3', no NOTE" \
      "$(sspawn - --out "$g/s1" --fn add --before-ref r1 --after-ref r2 "${RR[@]}")|$(has '    before=0 after=1  [add@TURBOFAN_JS] deopt-eager (not a Smi)')|$(has 'mode    diff (ref)  runs 3  v8 flags --trace-deopt-verbose --trace-opt --no-concurrent-recompilation')|$(grep -c -e '^NOTE ' "$d/sp.out" || true)" \
      "1|VERDICT DIFF|8|1|1|0"
    check "S2 ref mode: --before-ref r1 --after-ref r1 (byte-identical modules) -> exit 0 SAME plus the exact null-control NOTE" \
      "$(sspawn - --out "$g/s2" --fn add --before-ref r1 --after-ref r1 "${RR[@]}")|$(has 'NOTE    before and after modules are byte-identical: this run is a null control (expect SAME)')" \
      "0|VERDICT SAME|8|1"
    # a tee shim rewrites the live --after to the r1 text while before run 2 (driver run 3) runs: after runs 2 and 3
    # still read the staged r2 copy, so a stage that aliased the live file would fail the after null control
    printf '%s\n' "#!$BASH" "for a; do case \"\$a\" in */raw/before/run.2.txt) cp $(printf '%q' "$frz") $(printf '%q' "$R/m/trace.txt") || exit 9 ;; esac; done" \
      "exec $(command -v tee) \"\$@\"" >"$g/shim4/tee"
    chmod +x "$g/shim4/tee"
    check "S3 file mode: --before a FROZEN r1 copy, --after the live tracked r2 file (rewritten to r1 at driver run 3) -> exit 1 DIFF; OUT holds exactly 11 files" \
      "$(sspawn "PATH=$g/shim4:$PATH" --out "$g/s3" --fn add --before "$frz" --after "$R/m/trace.txt" --driver "$R/driver.js")|$(find "$g/s3" -type f | wc -l | tr -d ' ')|$(cmp -s "$frz" "$R/m/trace.txt" && echo rewritten || echo kept)" \
      "1|VERDICT DIFF|8|11|rewritten"
    printf '%s\n' "$T_DEOPT" >"$R/m/trace.txt"
    check "S4 ref mode (MD-16): --before-ref r1 --after-ref r1 plus an after-only deopt -> exit 2, the DIFF line, then the byte-identical NO-VERDICT line" \
      "$(sspawn "FAKE_AFTER_EXTRA=$g/extra.txt" --out "$g/s4" --fn add --before-ref r1 --after-ref r1 "${RR[@]}")|$(has '  add: DIFF -- deopt multiset differs (before 0 deopt(s), 0 invalidation(s) | after 1 deopt(s), 0 invalidation(s))')|$(has '  NO-VERDICT -- before and after modules are byte-identical: the DIFF is run-to-run noise')" \
      "2|VERDICT NO-VERDICT|8|1|1"
    srf() { # LABEL DIE-TEXT OUT|- ENV|- args...: exit 2, 0 spawns, 'deopt-diff: DIE-TEXT' once and no other die line;
      # OUT not created (an OUT that exists before the run is left as it was); '-' (no --out): cwd stays empty
      local l="$1" f="$2" o="$3" pre="" s w t; shift 3
      if [[ $o == - ]]; then t="nothing written"; w="cwd 0"
      elif [[ -e $o ]]; then t="OUT left as it was"; w="OUT unchanged"; pre=$(find "$o" | sort; find "$o" -type f -exec cksum {} + | sort)
      else t="no OUT"; w="no OUT"; fi
      s=$(sspawn "$@")
      s="$s|$(has "deopt-diff: $f")|$(grep -c -e '^deopt-diff: ' "$d/sp.out" || true)"
      if [[ $o == - ]]; then s="$s|cwd $(ls -A "$d/cwd" | wc -l | tr -d ' ')"
      elif [[ -n $pre ]]; then s="$s|OUT $([[ "$(find "$o" | sort; find "$o" -type f -exec cksum {} + | sort)" == "$pre" ]] && echo unchanged || echo changed)"
      elif [[ -e $o ]]; then s="$s|OUT created"; else s="$s|no OUT"; fi
      check "staged refusal $l -> exit 2, 0 spawns, its own die line once, $t" "$s" "2|VERDICT NO-VERDICT|0|1|1|$w"
    }
    srf "R1: --before-ref alone" "--before-ref and --after-ref go together" "$g/r1" - --out "$g/r1" --fn add --before-ref r1 "${RR[@]}"
    srf "R2: --before alone" "--before and --after go together" "$g/r2" - --out "$g/r2" --fn add --before "$frz" --driver "$R/driver.js"
    srf "R3: a ref pair and a file pair together" \
      "--before-ref/--after-ref (ref mode) and --before/--after (file mode) are exclusive: give one pair" \
      "$g/r3" - --out "$g/r3" --fn add --before-ref r1 --after-ref r2 "${RR[@]}" --before "$frz" --after "$R/m/trace.txt"
    srf "R4: a positional DRIVER in ref mode" "ref mode takes no DRIVER paths (give --driver FILE), got 1" \
      "$g/r4" - --out "$g/r4" --fn add --before-ref r1 --after-ref r2 "${RR[@]}" "$R/driver.js"
    srf "R5: ref mode without --out" "ref mode needs --out DIR (the staged copies are written to DIR/stage)" \
      - - --fn add --before-ref r1 --after-ref r2 "${RR[@]}"
    srf "R6: --driver in driver mode" "--driver / --module / --repo go only with --before-ref/--after-ref or --before/--after" \
      "$g/r6" - --out "$g/r6" --fn add --driver "$R/driver.js" "$D1" "$D2"
    srf "R7: a driver without the './trace.txt' import" "--driver must import './trace.txt' (the staged module beside it): $g/sd/noimp.js" \
      "$g/r7" - --out "$g/r7" --fn add --before-ref r1 --after-ref r2 --module m/trace.txt --driver "$g/sd/noimp.js" --repo "$R"
    srf "R8: a bad ref" "--before-ref: 'nosuch' is not a commit in $top (git fetch?)" \
      "$g/r8" - --out "$g/r8" --fn add --before-ref nosuch --after-ref r2 "${RR[@]}"
    srf "R9: a '..' --module" "--module must not have an empty, '.' or '..' segment, got 'm/../m/trace.txt'" \
      "$g/r9" - --out "$g/r9" --fn add --before-ref r1 --after-ref r2 --module m/../m/trace.txt --driver "$R/driver.js" --repo "$R"
    srf "R10: a git-tracked --before" \
      "--before is a git-tracked working-tree file ($R/m/trace.txt): use a FROZEN copy (untracked) or --before-ref" \
      "$g/r10" - --out "$g/r10" --fn add --before "$R/m/trace.txt" --after "$frz" --driver "$R/driver.js"
    srf "R11: --before a hard link of --after" \
      "--before and --after are the same file (hard link / symlink): --before must be a FROZEN copy" \
      "$g/r11" - --out "$g/r11" --fn add --before "$g/hl/trace.txt" --after "$R/m/trace.txt" --driver "$R/driver.js"
    srf "R12: GIT_DIR set" \
      "GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, GIT_OBJECT_DIRECTORY, GIT_COMMON_DIR or GIT_CEILING_DIRECTORIES is set: unset it (ref mode finds each repo from its path)" \
      "$g/r12" "GIT_DIR=$g/no-such.git" --out "$g/r12" --fn add --before-ref r1 --after-ref r2 "${RR[@]}"
    mkdir -p "$g/r13/stage/x"
    srf "R13: a non-empty OUT/stage" "--out: $g/r13/stage is not empty (give a new or empty DIR)" \
      "$g/r13" - --out "$g/r13" --fn add --before-ref r1 --after-ref r2 "${RR[@]}"
    mkdir -p "$g/r14"; printf 'x\n' >"$g/r14/stage"
    srf "R14: OUT/stage a regular file" "--out: $g/r14/stage exists and is not a directory" \
      "$g/r14" - --out "$g/r14" --fn add --before-ref r1 --after-ref r2 "${RR[@]}"
    # D1: d1/L -> d1/real/sub, so d1/L/../driver.js is d1/real/driver.js to the kernel (imports ./trace.txt) and the
    # DECOY d1/driver.js to bash's logical cd, which stage_write would copy
    mkdir -p "$g/d1/real/sub"; ln -s "$g/d1/real/sub" "$g/d1/L"
    printf '%s\n' "import './trace.txt';" >"$g/d1/real/driver.js"; printf '%s\n' '// DECOY' >"$g/d1/driver.js"
    srf "R15: a decoy --driver (DIR/L/../driver.js, L a symlink to DIR/real/sub)" \
      "--driver: cannot resolve the directory of $g/d1/L/../driver.js (a symlink before '..'?)" \
      "$g/r15" - --out "$g/r15" --fn add --before-ref r1 --after-ref r2 --module m/trace.txt --driver "$g/d1/L/../driver.js" --repo "$R"
    # D6: a case-insensitive file system would stage the module TRACE.TXT and the driver trace.txt as one file
    mkdir -p "$g/d6/drv"; printf '%s\n' "$T_DEOPT" >"$g/d6/TRACE.TXT"; printf '%s\n' "import './TRACE.TXT';" >"$g/d6/drv/trace.txt"
    srf "R16: --after TRACE.TXT with --driver trace.txt (the same file name up to case)" \
      "the module and --driver have the same file name up to case (TRACE.TXT / trace.txt): rename the driver" \
      "$g/r16" - --out "$g/r16" --fn add --before "$frz" --after "$g/d6/TRACE.TXT" --driver "$g/d6/drv/trace.txt"
    # Q-DD6a (i): APFS folds Unicode case and NFC / NFD, so an NFC-named module and an NFD-named driver would stage as
    # one file: a byte outside printable ASCII in either name is refused (both names built from printf octal escapes)
    local nfc nfd; nfc="tr$(printf '\303\251')ce.txt"; nfd="tre$(printf '\314\201')ce.txt"
    mkdir -p "$g/du/drv"; printf '%s\n' "$T_DEOPT" >"$g/du/$nfc"; printf '%s\n' "import './$nfc';" >"$g/du/drv/$nfd"
    srf "R17: --after an NFC-named module with an NFD-named --driver (non-ASCII file names)" \
      "the module or --driver file name has a non-ASCII byte ($nfc / $nfd): rename it" \
      "$g/r17" - --out "$g/r17" --fn add --before "$frz" --after "$g/du/$nfc" --driver "$g/du/drv/$nfd"
    # GT1 (G-TRACKED, lib/tracked.sh): a tracked --before in a copy of the repo that git cannot read (a garbage .git
    # file, a gitfile to a missing dir, a bad config line, an index cut to 10 bytes) is a git error, never "untracked"
    local gt=""
    for x in gitfile gitmiss config index; do
      cp -R "$R" "$g/gt-$x"
      case $x in
        gitfile) rm -rf "$g/gt-$x/.git"; printf 'garbage\n' >"$g/gt-$x/.git" ;;
        gitmiss) rm -rf "$g/gt-$x/.git"; printf 'gitdir: %s\n' "$g/gt-none" >"$g/gt-$x/.git" ;;
        config) printf '[core\n' >>"$g/gt-$x/.git/config" ;;
        index) head -c 10 "$R/.git/index" >"$g/gt-$x/.git/index" ;;
      esac
      gt="$gt$(sspawn - --out "$g/gto-$x" --fn add --before "$g/gt-$x/m/trace.txt" --after "$frz" --driver "$R/driver.js")|$(grep -c -F -e "deopt-diff: --before: git failed while checking whether $g/gt-$x/m/trace.txt is tracked (" "$d/sp.out" || true)|$([[ -e "$g/gto-$x" ]] && echo OUT || echo no OUT) "
    done
    check "GT1 file mode refused before any spawn: a tracked --before in a repo copy git cannot read (a garbage .git file, a gitfile to a missing dir, a bad config line, an index cut to 10 bytes) -> each exit 2, 0 spawns, 'git failed while checking whether' once, no OUT" \
      "$gt" "2|VERDICT NO-VERDICT|0|1|no OUT 2|VERDICT NO-VERDICT|0|1|no OUT 2|VERDICT NO-VERDICT|0|1|no OUT 2|VERDICT NO-VERDICT|0|1|no OUT "
    # GT2: an untracked --before inside the repo (git answers "did not match") is a FROZEN copy: accepted
    mkdir -p "$R/u"; cp "$frz" "$R/u/trace.txt"
    check "GT2 file mode: an untracked --before inside the repo (r1, T_MONO) --after the live tracked m/trace.txt (r2, T_DEOPT) -> accepted: exit 1 DIFF, 8 spawns, the before=0 after=1 line" \
      "$(sspawn - --out "$g/gt2" --fn add --before "$R/u/trace.txt" --after "$R/m/trace.txt" --driver "$R/driver.js")|$(has '    before=0 after=1  [add@TURBOFAN_JS] deopt-eager (not a Smi)')" \
      "1|VERDICT DIFF|8|1"
  fi

  # --- MD-36 / MD-37 (ext-audit B-four dd): --out DIR whose raw/ is a symlink, or whose report.txt has another hard link ---
  mkdir -p "$d/o36" "$d/e36"; ln -s "$d/e36" "$d/o36/raw"
  rf "MD-36 --out DIR whose raw/ is a symlink to an empty dir" "/o36/raw is a symlink (refused: the writes would follow it)" \
    --fn add --out "$d/o36" "$D1" "$D2"
  mkdir -p "$d/o37"; printf 'KEEP\n' >"$d/o37/report.txt"; ln "$d/o37/report.txt" "$d/h37"
  rf "MD-37 --out DIR whose report.txt has a second hard link" \
    "/o37/report.txt has another hard link (refused: the write would change that file too)" --fn add --out "$d/o37" "$D1" "$D2"

  # --- MD-39 (ext-audit A13): a --v8-flags flag that loads environment variables or node options from a file ---
  local o=""
  for x in --env-file=F --env_file=F --env-file-if-exists=F --experimental-config-file=F --experimental-default-config-file=F; do
    o="$o#$(spawn - --fn add "--v8-flags=--allow-natives-syntax $x" "$D1" "$D2")|$(grep -c -F -e "deopt-diff: --v8-flags must not set $x: it loads environment variables or node options from a file" "$d/sp.out" || true)"
  done
  check "MD-39 refused before any spawn: --v8-flags --env-file=F / --env_file=F / --env-file-if-exists=F / --experimental-config-file=F / --experimental-default-config-file=F (environment or node options loaded from a file) -> exit 2, 0 spawns" \
    "$o" "#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1"

  # --- MD-42 (ext-audit A15): a --v8-flags flag that loads a module of yours (a prefix match) ---
  o=""
  for x in --loader=F --loader --experimental-loader=F --experimental_loader=F --require-module --import=F --require=F; do
    o="$o#$(spawn - --fn add "--v8-flags=--allow-natives-syntax $x" "$D1" "$D2")|$(grep -c -F -e "deopt-diff: --v8-flags must not set $x: it loads a module of yours into the measured process" "$d/sp.out" || true)"
  done
  check "MD-42 refused before any spawn: --v8-flags --loader=F / --loader / --experimental-loader=F / --experimental_loader=F / --require-module / --import=F / --require=F (a module of yours; a prefix match) -> exit 2, 0 spawns" \
    "$o" "#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1"

  # --- MD-44 / MD-47 (ext-audit A17): a --v8-flags flag that runs code of yours in place of the driver, or V8's --print-* ---
  o=""
  for x in --eval=F --eval --print=F --print --print-bytecode; do
    o="$o#$(spawn - --fn add "--v8-flags=--allow-natives-syntax $x" "$D1" "$D2")|$(grep -c -F -e "deopt-diff: --v8-flags must not set $x: it runs code of yours in the measured process" "$d/sp.out" || true)"
  done
  check "MD-44 refused before any spawn: --v8-flags --eval=F / --eval / --print=F / --print / --print-bytecode (code run instead of the driver, or V8 internals printed into the run; a prefix match) -> exit 2, 0 spawns" \
    "$o" "#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1#2|VERDICT NO-VERDICT|0|1"

  # --- Q-ENV: the 4 env vars a node reads at start are unset at the top of this script (the fake exits 7 on any) ---
  check "Q-ENV e2e: NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS set in the environment reach no spawn (mono vs mono SAME, 8 spawns); the head names all four" \
    "$(export NODE_V8_COVERAGE="$d/cov" NODE_COMPILE_CACHE="$d/cc" NODE_REDIRECT_WARNINGS="$d/warn.txt"; spawn NODE_OPTIONS=--st-probe --fn add "$D1" "$D1")|$(has "deopt-diff  node v26.8.2  $fk/node  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)")" \
    "0|VERDICT SAME|8|1"
  # --- T14 (D5): node 22 prints `(target TURBOFAN)` where node 26 prints `(target TURBOFAN_JS)`; the ops window reads both ---
  check "T14 D5 ops window on node 22's '(target TURBOFAN)' and '(target TURBOFAN) OSR': 1 2 TF 3 -> 'after op 2, before op 3'; the control '(target TURBOFANX)' -> 'not compiled in run 1'" \
    "$(tie add "$PRE"$'\n'"$(mko 1 2)"$'\n'"${E9/(target TURBOFAN_JS)/(target TURBOFAN)}"$'\n'"$(mko 3)" '$')$(tie add "$PRE"$'\n'"$(mko 1 2)"$'\n'"${E9/(target TURBOFAN_JS)/(target TURBOFAN) OSR}"$'\n'"$(mko 3)" '$')$(tie add "$PRE"$'\n'"$(mko 1 2)"$'\n'"${E9/(target TURBOFAN_JS)/(target TURBOFANX)}"$'\n'"$(mko 3)" '$')" \
    "ops until TURBOFAN_JS: after op 2, before op 3;ops until TURBOFAN_JS: after op 2, before op 3;ops until TURBOFAN_JS: not compiled in run 1 (last marker op 3);"
  check "T15 a bailout of fn inside the record of other (X, no D) -> 'deopts unreadable (1 bailout line(s), 0 D record(s))'" \
    "$(tie add "$(jn "$E9" "$DO" "$D10" "$BEND")" 3)" "deopts unreadable (1 bailout line(s), 0 D record(s));"

  # --- DA1-DA13: --ablate (L3 G2). $ab/node answers a LAST argument --v8-options from $ab/list with the flags before it applied
  # (--no-inert: taken, no effect), logs that read in the fake's log and exits 9 on the read $AB_FAIL; it execs the fake for all else, but
  # exits 3 after a run whose argv ends in $AB_RC. A driver dir holds trace.<n>.txt: odd n = the base leg, even n = the ablated leg ---
  local ab="$d/ab" TI=--no-turbo-inlining MI=--max-inlined-bytecode-size Y="$d/da1/driver.js" OE="${E9//JSFunction add /JSFunction other }"
  local TR='--trace-deopt-verbose --trace-opt --no-concurrent-recompilation' AE="" AB_RC="" AB_FAIL="" c h l r tb u v w dd nc ns
  mkdir -p "$ab"
  { printf '  --%s (x)\n        type: bool  default: --%s\n' turbo-inlining turbo-inlining inert inert; cat "$fk/v8o.txt"; } >"$ab/list"
  { printf '#!%s\nL=%q\nF=%q\n' "$BASH" "$ab/list" "$fk"; cat <<'AB_NODE'
case "$*" in
  *--v8-options) ;;
  *) if [ -n "${AB_RC:-}" ]; then case "$*" in *"$AB_RC") "$F/node" "$@"; exit 3 ;; esac; fi; exec "$F/node" "$@" ;;
esac
printf '%s\n' "$*" >>"$F/log"
if [ -n "${AB_FAIL:-}" ] && [ "$*" = "$AB_FAIL" ]; then exit 9; fi
exec awk -v a="$*" '
function key(x) { gsub(/_/, "-", x); return x }
BEGIN { n = split(a, A, " ")
  for (i = 1; i < n; i++) { k = A[i]; v = ""; e = index(k, "="); if (e) { v = substr(k, e); k = substr(k, 1, e - 1) }
    p = "--"; if (sub(/^--no[-_]/, "", k)) p = "--no-"; sub(/^--/, "", k); k = key(k); P[k] = p; V[k] = v }
  delete P["inert"] }
/^  --/ { r = substr($1, 3); k = key(r) }
/ default: / && (k in P) { sub(/default: .*/, "default: " P[k] r V[k]) }
{ print }' "$L"
AB_NODE
  } >"$ab/node"
  chmod +x "$ab/node"
  dat() { if [[ -n "$1" ]]; then printf '%s\n' "$1"; fi; }
  dad() { # NAME BASE ABLATED: a driver dir whose runs 1 3 5 print BASE and 2 4 6 ABLATED ("" = an empty trace)
    local k; mkdir -p "$d/$1"; : >"$d/$1/driver.js"
    for k in 1 3 5; do dat "$2" >"$d/$1/trace.$k.txt"; dat "$3" >"$d/$1/trace.$((k + 1)).txt"; done
  }
  left() { ls -A "$d/tmp" | wc -l | tr -d ' '; }
  daa() { # ENV|- NAME RUNS FNS args..: a run -> "<spawn's line>|<entries left in TMPDIR>|<the report from line 3 on, no tier lines, / per newline>"
    local en=$1 n=$2 k=$3 f=$4; shift 4
    printf '%s|%s|%s' "$(spawn "$en" --runs "$k" --ablate "$TI" --fn "$f" "$@" "$d/$n/driver.js")" "$(left)" \
      "$(sed -e 1,2d -e '/^tier /d' -e "s/$TR/T/" "$d/sp.out" | tr '\n' '/')"
  }
  dal() { sed -e "s/$TR/T/" "$fk/log" | tr '\n' '/'; }   # the argv log
  # the lines a report must hold: counts (FN LEG E " [UNITS]" D I), verdict (FN TEXT base D I, ablated D I)
  dac() { printf '  %s: %s %s optimized compile(s)%s, %s deopt(s), %s invalidation(s)/' "$@"; }
  dav() { printf '  %s: %s (base %s deopt(s), %s invalidation(s) | ablated %s deopt(s), %s invalidation(s))/' "$@"; }
  h="mode    ablate  runs 2  v8 flags T/ablate  $TI  (node default: --turbo-inlining)//"; u=' [add@TURBOFAN_JS x1]'; w='base   '
  v='DIFF -- deopt multiset differs'; dd='[add@TURBOFAN_JS] deopt-eager (not a Smi)'; ns='[not compiled: inlined only or never optimized]'
  nc="no optimized compile of 'add' in run 1 (no E and no D record: never optimized, inlined only, or no such name)"
  x=$(jn "$E9" "$D10" "$BEND")
  dad da1 "$x" "$E9"; dad da1r "$E9" "$x"; dad da2 "$(jn "$EM" "$E9" "$MT")" "$(jn "$EM" "$E9" "$MM")"; dad da3 "$(jn "$x" "$MT")" "$(jn "$EM" "$x" "$MT")"
  dad da4 "$x" "$(jn "$E9" "$OE" "$DO" "$BEND")"; dad da5 "$E9" ""; dad da6 "" ""; dad da6b "$E9" "$E9"; dad da7 "" "${D10/deopt-eager/deopt-Eager}"; dad da7b "$E9" "${D10/deopt-eager/deopt-Eager}"
  printf '%s\n' "#!$BASH" "case \"\$*\" in */raw/ablated/*) cat >/dev/null; exit 1 ;; esac" "exec $(command -v tee) \"\$@\"" >"$ab/tee"; chmod +x "$ab/tee"   # fails on the ablated leg's raw files only
  dad da8 "$E9" "$(jn "$OE" "$MT")"; dad da8b "$MT" ""; dad da9 "$x" "$E9"; dat "$E9" >"$d/da9/trace.3.txt"; dad da9b "$E9" "$E9"; : >"$d/da9b/trace.2.txt"
  SN="$ab/node"
  got="$(daa - da1 2 add)"; got="$got|$(sed 2q "$d/sp.out" | tr '\n' '/')|$(dal)|"; tb=$(cat "$d/sp.out")
  got="$got$(printf '%s\n' "${tb//"$d"/}" | grep -c -w -e before -e after || true)"
  tb="--version/--v8-options/$TI --v8-options/"; y="T ./driver.js/T $TI ./driver.js/"
  check "DA1 --ablate DIFF by a deopt: base E D, ablated E -> exit 1, 7 spawns, base=1 ablated=0, one driver line, FLAG and its default in the head, no word before / after; reversed at --runs 3 -> 9 spawns, base=0 ablated=1; FLAG on the even runs only, right before ./driver.js" \
    "$got#$(daa - da1r 3 add)|$(dal)" \
    "1|VERDICT DIFF|7|0|$h$(dac add "$w" 1 "$u" 1 0)$(dac add ablated 1 "$u" 0 0)$(dav add "$v" 1 0 0 0)    base=1 ablated=0  $dd//VERDICT DIFF/|deopt-diff  node v26.8.2  $ab/node  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)/driver  $Y  sha256/8 e3b0c442/|$tb$y$y|0#1|VERDICT DIFF|9|0|${h/runs 2/runs 3}$(dac add "$w" 1 "$u" 0 0)$(dac add ablated 1 "$u" 1 0)$(dav add "$v" 0 0 1 0)    base=0 ablated=1  $dd//VERDICT DIFF/|$tb$y$y$y"
  o=' [add@MAGLEV x1, add@TURBOFAN_JS x1]'
  check "DA2 --ablate DIFF by an invalidation only: base invalidates add's TURBOFAN_JS code, ablated its MAGLEV code, no deopt on either leg -> exit 1, 7 spawns, two dep-invalidate lines" \
    "$(daa - da2 2 add)" \
    "1|VERDICT DIFF|7|0|$h$(dac add "$w" 2 "$o" 0 1)$(dac add ablated 2 "$o" 0 1)$(dav add "$v" 0 1 0 1)    base=0 ablated=1  [add@MAGLEV] dep-invalidate (dependent prototype chain changed)/    base=1 ablated=0  [add@TURBOFAN_JS] dep-invalidate (dependent prototype chain changed)//VERDICT DIFF/"
  check "DA3 --ablate SAME: the same deopt and invalidation, one more MAGLEV compile on the ablated leg -> rc 0, 7 spawns (compiles are not compared)" \
    "$(daa - da3 2 add)" \
    "0|VERDICT SAME|7|0|$h$(dac add "$w" 1 "$u" 1 1)$(dac add ablated 2 "$o" 1 1)$(dav add 'SAME -- identical deopt multiset' 1 1 1 1)/VERDICT SAME/"
  check "DA4 --ablate --fn add,other: other is not compiled on the base leg and deopts on the ablated one -> exit 1, add base=1 ablated=0, other the not-compiled state base=1 ablated=0 and its deopt base=0 ablated=1, no NO-VERDICT line" \
    "$(daa - da4 2 add,other)" \
    "1|VERDICT DIFF|7|0|$h$(dac add "$w" 1 "$u" 1 0)$(dac add ablated 1 "$u" 0 0)$(dav add "$v" 1 0 0 0)    base=1 ablated=0  $dd/$(dac other "$w" 0 "" 0 0)$(dac other ablated 1 "${u/add/other}" 1 0)$(dav other "$v" 0 0 1 0)    base=1 ablated=0  $ns/    base=0 ablated=1  ${dd/add/other}//VERDICT DIFF/"
  check "DA5 --ablate: add compiled on the base leg only, no deopt anywhere -> exit 1, one record line, the not-compiled state base=0 ablated=1" \
    "$(daa - da5 2 add)" \
    "1|VERDICT DIFF|7|0|$h$(dac add "$w" 1 "$u" 0 0)$(dac add ablated 0 "" 0 0)$(dav add "$v" 0 0 0 0)    base=0 ablated=1  $ns//VERDICT DIFF/"
  o="$(dac add ablated 0 "" 0 0)"; r="  add: NO-VERDICT -- "
  check "DA6 --ablate: add not compiled on either leg -> exit 2, 7 spawns, the guard text for base and for ablated; without --ablate, not compiled on one side only -> exit 2, never the state" \
    "$(daa - da6 2 add)#$(spawn - --runs 2 --fn add "$d/da6/driver.js" "$d/da6b/driver.js")|$(has "${r}before: $nc")#$(spawn - --runs 2 --fn add "$d/da6b/driver.js" "$d/da6/driver.js")|$(has "${r}after: $nc")" \
    "2|VERDICT NO-VERDICT|7|0|$h$(dac add "$w" 0 "" 0 0)$o${r}base: $nc/${r}ablated: $nc//VERDICT NO-VERDICT/#2|VERDICT NO-VERDICT|6|1#2|VERDICT NO-VERDICT|6|1"
  check "DA7 --ablate: not compiled on one leg, the other leg unreadable (an X on ablated; driver exit 3 on base) -> exit 2, each reason under its own leg; compiled on base, an X on ablated or its output unreadable (tee exits 1) -> exit 2, never the state" \
    "$(daa - da7 2 add)#$(daa "AB_RC=recompilation ./driver.js" da6 2 add)#$(daa - da7b 2 add)#$(daa "PATH=$ab:$PATH" da1 2 add --out "$d/dax")" \
    "2|VERDICT NO-VERDICT|7|0|$h$(dac add "$w" 0 "" 0 0)$o${r}base: $nc/${r}ablated: unparseable trace line naming 'add' in run 1: bailout: kind 'deopt-Eager'//VERDICT NO-VERDICT/#2|VERDICT NO-VERDICT|7|0|$h$o${r}base: driver exited 3 in run 1/${r}ablated: $nc//VERDICT NO-VERDICT/#2|VERDICT NO-VERDICT|7|0|$h$(dac add "$w" 1 "$u" 0 0)$o${r}ablated: unparseable trace line naming 'add' in run 1: bailout: kind 'deopt-Eager'//VERDICT NO-VERDICT/#2|VERDICT NO-VERDICT|7|0|${h%/}out     $d/dax//$(dac add "$w" 1 "$u" 1 0)${r}ablated: cannot read driver output in run 1 (tee exited 1)//VERDICT NO-VERDICT/"
  check "DA8 --ablate --fn other,add: other DIFF by the not-compiled state, then add with an invalidation and no compile on the ablated leg -> exit 2, never the state; that leg on base beside a not-compiled one -> exit 2, both reasons" \
    "$(daa - da8 2 other,add)#$(daa - da8b 2 add)" \
    "2|VERDICT NO-VERDICT|7|0|$h$(dac other "$w" 0 "" 0 0)$(dac other ablated 1 "${u/add/other}" 0 0)$(dav other "$v" 0 0 0 0)    base=1 ablated=0  $ns/$(dac add "$w" 1 "$u" 0 0)$(dac add ablated 0 "" 0 1)${r}ablated: invalidation of 'add' without an optimized compile in run 1//VERDICT NO-VERDICT/#2|VERDICT NO-VERDICT|7|0|$h$(dac add "$w" 0 "" 0 1)$o${r}base: invalidation of 'add' without an optimized compile in run 1/${r}ablated: $nc//VERDICT NO-VERDICT/"
  check "DA9 --ablate null control: base run 2 lost its deopt; ablated run 1 empty, run 2 compiled -> exit 2, 'null control' under the leg it failed on, never the not-compiled state" \
    "$(daa - da9 2 add)#$(daa - da9b 2 add)" \
    "2|VERDICT NO-VERDICT|7|0|$h$(dac add "$w" 1 "$u" 1 0)$(dac add ablated 1 "$u" 0 0)${r}base: null control: run 2 differs from run 1 (1 record(s) differ, first: run 1 x1 | run 2 x0  $dd)//VERDICT NO-VERDICT/#2|VERDICT NO-VERDICT|7|0|$h$(dac add "$w" 1 "$u" 0 0)$o${r}ablated: null control: run 2 differs from run 1 (1 record(s) differ, first: run 1 x0 | run 2 x1  [add@TURBOFAN_JS] compiled)//VERDICT NO-VERDICT/"
  x="--allow-natives-syntax $MI=30"; got="$(daa - da1 2 add --v8-flags "$x" --out "$d/dao")|$(dal)|$( (cd "$d/dao" && find . | sort) 2>&1 | tr '\n' ' ')|"
  for l in 1 2; do
    cmp -s "$d/dao/raw/base/run.$l.txt" "$d/da1/trace.$((2 * l - 1)).txt" || got="$got base/run.$l differs"
    cmp -s "$d/dao/raw/ablated/run.$l.txt" "$d/da1/trace.$((2 * l)).txt" || got="$got ablated/run.$l differs"
  done
  cmp -s "$d/dao/report.txt" "$d/sp.out" || got="$got report.txt differs"
  y="$x T ./driver.js/$x T $TI ./driver.js/"
  check "DA10 --ablate with 2 --v8-flags tokens and --out -> exit 1, 8 spawns: the tokens then FLAG in the reads and on the ablated runs; raw/base and raw/ablated hold each leg's own runs, report.txt = stdout" "$got" \
    "1|VERDICT DIFF|8|0|mode    ablate  runs 2  v8 flags $x T/ablate  $TI  (node default: --turbo-inlining)/out     $d/dao//$(dac add "$w" 1 "$u" 1 0)$(dac add ablated 1 "$u" 0 0)$(dav add "$v" 1 0 0 0)    base=1 ablated=0  $dd//VERDICT DIFF/|--version/--v8-options/$x $TI --v8-options/$x --v8-options/$y$y|. ./raw ./raw/ablated ./raw/ablated/run.1.txt ./raw/ablated/run.2.txt ./raw/base ./raw/base/run.1.txt ./raw/base/run.2.txt ./report.txt |"
  rm -rf "$d/dao"
  tb='tier    REPORTED: run 1 of each side, never part of the verdict/'; y='compiles MAGLEV 0, MAGLEV-OSR 0, TURBOFAN_JS 1, TURBOFAN_JS-OSR 0/'
  tb="${tb}tier    add  base  ${y}tier    add  base  cycles 0: TURBOFAN_JS > deopt/tier    add  base  deopt 1/1: TURBOFAN_JS deopt-eager (not a Smi), bytecode offset 2, no source position/tier    add  base  ops until TURBOFAN_JS: no @@LITE-MARK op lines/"
  got=""; for l in - "AB_RC=$TI ./driver.js"; do got="$got#$(spawn "$l" --runs 2 --ablate "$TI" --fn add "$Y")|$(left)|$(grep -e '^tier ' "$d/sp.out" | tr '\n' '/')"; done
  check "DA11 --ablate tier lines 'add  base' and 'add  ablated', each from its own leg's run 1; the ablated driver exits 3 -> 'tier    add  ablated  not reported (run 1: 3)'" "$got" \
    "#1|VERDICT DIFF|7|0|${tb}tier    add  ablated  ${y}tier    add  ablated  cycles 0: TURBOFAN_JS/tier    add  ablated  ops until TURBOFAN_JS: no @@LITE-MARK op lines/#2|VERDICT NO-VERDICT|7|0|${tb}tier    add  ablated  not reported (run 1: 3)/"
  dar() { # SPAWNS TEXT args..: refused = exit 2, SPAWNS spawns, TMPDIR empty, no --out tree, the whole output = the die line TEXT + the verdict line
    local s=$1 t=$2 q z; shift 2; c=$((c + 1))   # a miss is added to o
    q="$(spawn "${AE:--}" --runs 2 --fn add --out "$d/dao" "$@")|$(left)|$([[ ! -e "$d/dao" ]] || echo tree)"
    z=$(cat "$d/sp.out"); rm -rf "$d/dao"
    [[ "$q" == "2|VERDICT NO-VERDICT|$s|0|" && "$z" == "deopt-diff: $t"$'\n'"VERDICT NO-VERDICT" ]] || o="$o [$*: $q $z]"
  }
  c=0; o=""; x='--ablate and a ref / file pair (--before-ref / --after-ref / --before / --after) cannot be combined (see --help)'
  dar 0 "$x" --ablate "$TI" --before-ref a --after-ref b "$Y"; dar 0 "$x" --ablate "$TI" --before a --after b
  x='--ablate takes exactly one DRIVER, got'; dar 0 "$x 0 (see --help)" --ablate "$TI"; dar 0 "$x 2 (see --help)" --ablate "$TI" "$Y" "$Y"
  dar 0 "DRIVER not found (or not a readable file): $d/none" --ablate "$TI" "$d/none"
  dar 0 '--ablate given twice' --ablate "$TI" "--ablate=$TI" "$Y"; dar 0 '--ablate needs a non-empty value' --ablate= "$Y"
  for x in turbo-inlining -r --1x "$TI --inert"; do dar 0 "--ablate takes one flag (-- and a letter, no blank), got '$x'" --ablate "$x" "$Y"; done
  for x in "$TI"$'\n''VERDICT SAME' "$TI"$'\r'; do dar 0 '--ablate: a newline or a CR is not allowed (it would forge report lines)' --ablate "$x" "$Y"; done
  for x in "--stress-concurrent-inlining|--stress-concurrent-inlining implies --concurrent-recompilation in V8, which overrides the script's --no-concurrent-recompilation (a background compile makes the deopt trace a race; every spelling of the flag is refused)" \
    "--trace_opt|the script sets $TR itself" "--no-trace-file-names|it changes the <JSFunction NAME (sfi = ...)> text the records are read from" \
    "--import=x|it loads a module of yours into the measured process (a preload or a module loader)" \
    "--env-file=x|it loads environment variables or node options from a file (e.g. a NODE_OPTIONS preload) into the measured process" \
    "--print-code|it runs code of yours in the measured process instead of the driver (--eval / --print: node evaluates it and the driver becomes argv), or prints V8 internals into the measured run (V8's --print-* flags)"; do
    dar 0 "--ablate must not set ${x%%|*}: ${x#*|}" --ablate "${x%%|*}" "$Y"
  done
  for x in "$TI|--turbo-inlining" "--no_turbo_inlining|$TI" "$MI=0|$MI=460" "$TI|--allow-natives-syntax $TI"; do
    dar 0 "--ablate ${x%%|*}: --v8-flags already sets ${x##*[| ]} (one flag cannot be both pinned and ablated)" --v8-flags "${x#*|}" --ablate "${x%%|*}" "$Y"
  done
  check "DA12 --ablate refused before any spawn, each with its whole text: a ref pair, a file pair, 0 / 2 DRIVERs, a missing one, twice, empty, no --, one -, a digit, a blank, a newline, a CR (FLAG never echoed), the six refused kinds, a name --v8-flags sets (other polarity, _, =N, 2nd token)" \
    "$c$o" 23

  c=0; o=""; x='is a no-op on this node (default:'; l="only V8 tuning flags of this node binary are accepted (node's own options, and V8 flags that log, trace, print, profile, dump or take a file or path, are refused)"
  dar 2 "--ablate --no-allow-natives-syntax $x --no-allow-natives-syntax)" --ablate --no-allow-natives-syntax "$Y"; dar 2 "--ablate $MI=460 $x $MI=460)" --ablate "$MI=460" "$Y"
  dar 2 "--ablate takes --no-<bool> or --<integer flag>=N (got $MI=0460, default $MI=460)" --ablate "$MI=0460" "$Y"
  dar 2 "--ablate must not set --turbo-filter=x: $l" --ablate --turbo-filter=x "$Y"; dar 2 "--v8-flags must not set --trace-osr: $l" --v8-flags --trace-osr --ablate "$TI" "$Y"
  x='--ablate --no-inert has no effect on this node: --v8-options shows --inert with'
  dar 3 "$x it" --ablate --no-inert "$Y"; AE="AB_FAIL=$TI --v8-options"; dar 3 "cannot run $ab/node $TI --v8-options" --ablate "$TI" "$Y"; AE=""
  dar 4 "$x and without it" --v8-flags --allow-natives-syntax --ablate --no-inert "$Y"
  check "DA13 --ablate judged on this node's --v8-options, --out never written: 2 spawns for a no-op bool, a no-op integer, =0460, a flag that is not allowed, a refused --v8-flags token (its own text); 3 for a FLAG with no effect and a failing read; 4 with --v8-flags" \
    "$c$o" 8
  SN=""

  # --- S-9 real-trace fixtures (--fixtures DIR, the node v26.8.2 set in test/fixtures/deopt-diff/node-26.8.2): F1-F17.
  # Expected values are that README's grep census; trace lines are picked by fn name (never by counting or indexing
  # MAGLEV or separator lines). Each file is read by redirection only; a missing or unreadable one is one more
  # `FAIL fixture <file>` line, and the rows reading it get empty text (some fail too). F12 / F13 run this script
  # on fixture copies served by the fake node above (0 real-node spawns) ---
  if [[ -n "$FIXTURES" ]]; then
    local FXD FXM FXA FXB FXC FXO FXE FXF nb ndx
    for x in deopt mono a-lazy b-invalidate c-inlined d-osr e-getter f-marks; do
      [[ -f "$FIXTURES/$x.txt" && -r "$FIXTURES/$x.txt" ]] || check "fixture $x.txt" "missing or not a readable file" "a readable file"
    done
    fxt() { if [[ -f "$FIXTURES/$1.txt" && -r "$FIXTURES/$1.txt" ]]; then cat <"$FIXTURES/$1.txt"; fi; }
    fdx() { printf '%s\n' "$2" | awk -v fn="$1" "$DEOPT_AWK" | grep -c -e '^D ' -e '^X ' || true; }
    FXD=$(fxt deopt); FXM=$(fxt mono); FXA=$(fxt a-lazy); FXB=$(fxt b-invalidate)
    FXC=$(fxt c-inlined); FXO=$(fxt d-osr); FXE=$(fxt e-getter); FXF=$(fxt f-marks)
    check "fixture F1 deopt.txt: fn=add -> exactly 'E add@TURBOFAN_JS' and 'D add@TURBOFAN_JS<TAB>deopt-eager (not a Smi)'" \
      "$(rec add "$FXD")" "E add@TURBOFAN_JS;D add@TURBOFAN_JS|deopt-eager (not a Smi);"
    check "fixture F2 mono.txt: fn=add -> exactly 'E add@TURBOFAN_JS' (no bailout)" "$(rec add "$FXM")" "E add@TURBOFAN_JS;"
    check "fixture F3 a-lazy.txt: fn=lazyFn -> its E, the I of its marking-dependent-code line and the lazy D (reason with parens), in line order" \
      "$(rec lazyFn "$FXA")" "E lazyFn@TURBOFAN_JS;I lazyFn@TURBOFAN_JS|dependent prototype chain changed;D lazyFn@TURBOFAN_JS|deopt-lazy ((unknown));"
    check "fixture F4 b-invalidate.txt: fn=offFn -> its E and the I of the one marking-dependent-code line naming offFn" \
      "$(printf '%s\n' "$FXB" | grep -c -F -e '<SharedFunctionInfo offFn>' || true)|$(rec offFn "$FXB")" "1|E offFn@TURBOFAN_JS;I offFn@TURBOFAN_JS|dependent prototype chain changed;"
    check "fixture F5 c-inlined.txt: fn=outer -> its E and D; fn=inner (named on 2 frame-dump lines) -> 0 records" \
      "$(rec outer "$FXC")#$(printf '%s\n' "$FXC" | grep -c -F -e '<JSFunction inner (sfi = ' || true)|$(rec inner "$FXC")" \
      "E outer@TURBOFAN_JS;D outer@TURBOFAN_JS|deopt-eager (not a Smi);#2|"
    check "fixture F6 d-osr.txt: fn=loopFn -> exactly 'E loopFn@MAGLEV-OSR' (the compiling-method OSR line gives none)" \
      "$(rec loopFn "$FXO")" "E loopFn@MAGLEV-OSR;"
    check "fixture F7 e-getter.txt: fn='get value' -> its E and D (out of bounds)" \
      "$(rec 'get value' "$FXE")" "E get value@TURBOFAN_JS;D get value@TURBOFAN_JS|deopt-eager (out of bounds);"
    check "fixture F8 e-getter.txt: exact names -- fn=value and fn=get -> 0 records each" "$(rec value "$FXE")#$(rec get "$FXE")" "#"
    check "fixture F9 f-marks.txt: fn=add -> exactly 'E add@TURBOFAN_JS' (the 10 marker lines give none)" "$(rec add "$FXF")" "E add@TURBOFAN_JS;"
    check "fixture F10 deopt.txt: exact names -- fn=ad and fn=addX -> 0 records each" "$(rec ad "$FXD")#$(rec addX "$FXD")" "#"
    nb=$(printf '%s\n' "$FXD" "$FXM" "$FXA" "$FXB" "$FXC" "$FXO" "$FXE" "$FXF" | grep -c -e '^\[bailout (' || true)
    ndx=$(( $(fdx add "$FXD") + $(fdx add "$FXM") + $(fdx lazyFn "$FXA") + $(fdx offFn "$FXB") + $(fdx outer "$FXC") \
      + $(fdx loopFn "$FXO") + $(fdx 'get value' "$FXE") + $(fdx add "$FXF") ))
    check "fixture F11 all 8 files: line-start '[bailout (' lines == D + X records of each file's fn (add add lazyFn offFn outer loopFn 'get value' add)" \
      "$nb|$ndx" "4|4"
    mkdir -p "$d/fxd" "$d/fxd2" "$d/fxm"
    for x in fxd fxd2 fxm; do : >"$d/$x/driver.js"; done
    fxt deopt >"$d/fxd/trace.txt"; fxt deopt >"$d/fxd2/trace.txt"; fxt mono >"$d/fxm/trace.txt"
    check "fixture F12 e2e (the fake node serving deopt.txt | mono.txt): --fn add -> exit 1 DIFF, 8 spawns, 'before=1 after=0  [add@TURBOFAN_JS] deopt-eager (not a Smi)'" \
      "$(spawn - --fn add "$d/fxd/driver.js" "$d/fxm/driver.js")|$(has '  add: DIFF -- deopt multiset differs (before 1 deopt(s), 0 invalidation(s) | after 0 deopt(s), 0 invalidation(s))')|$(has '    before=1 after=0  [add@TURBOFAN_JS] deopt-eager (not a Smi)')" \
      "1|VERDICT DIFF|8|1|1"
    check "fixture F13 e2e (the fake node serving deopt.txt | a copy): --fn add -> exit 0 SAME (before 1 deopt(s), 0 invalidation(s) | after 1 deopt(s), 0 invalidation(s)), 8 spawns" \
      "$(spawn - --fn add "$d/fxd/driver.js" "$d/fxd2/driver.js")|$(has '  add: SAME -- identical deopt multiset (before 1 deopt(s), 0 invalidation(s) | after 1 deopt(s), 0 invalidation(s))')" "0|VERDICT SAME|8|1"
    check "fixture F14 f-marks.txt tier lines: fn=add -> TURBOFAN_JS 1, 'cycles 0: TURBOFAN_JS', 'ops until TURBOFAN_JS: after op 50, before op 60'" \
      "$(tie add "$FXF")" \
      "compiles MAGLEV 0, MAGLEV-OSR 0, TURBOFAN_JS 1, TURBOFAN_JS-OSR 0;cycles 0: TURBOFAN_JS;ops until TURBOFAN_JS: after op 50, before op 60;"
    check "fixture F15 deopt.txt tier lines: fn=add -> the deopt at offset 2, 'at deopt.mjs:2:31', 'after op 2, before op 3'" \
      "$(tie add "$FXD")" \
      "compiles MAGLEV 0, MAGLEV-OSR 0, TURBOFAN_JS 1, TURBOFAN_JS-OSR 0;cycles 0: TURBOFAN_JS > deopt;deopt 1/1: TURBOFAN_JS deopt-eager (not a Smi), bytecode offset 2, at deopt.mjs:2:31;ops until TURBOFAN_JS: after op 2, before op 3;"
    check "fixture F16 c-inlined.txt tier lines: fn=outer -> 'at c-inlined.mjs:2:33 inlined at c-inlined.mjs:3:31'" \
      "$(tie outer "$FXC")" \
      "compiles MAGLEV 0, MAGLEV-OSR 0, TURBOFAN_JS 1, TURBOFAN_JS-OSR 0;cycles 0: TURBOFAN_JS > deopt;deopt 1/1: TURBOFAN_JS deopt-eager (not a Smi), bytecode offset 2, at c-inlined.mjs:2:33 inlined at c-inlined.mjs:3:31;ops until TURBOFAN_JS: no @@LITE-MARK op lines;"
    check "fixture F17 d-osr.txt tier lines: fn=loopFn -> 'MAGLEV-OSR 1', 'cycles 0: MAGLEV-OSR'" \
      "$(tie loopFn "$FXO")" \
      "compiles MAGLEV 0, MAGLEV-OSR 1, TURBOFAN_JS 0, TURBOFAN_JS-OSR 0;cycles 0: MAGLEV-OSR;ops until TURBOFAN_JS: no @@LITE-MARK op lines;"
  fi

  rm -rf "$d"
  if [[ -n "$old" ]]; then trap -- "$old" EXIT; else trap - EXIT; fi
  echo
  if [[ $fails -eq 0 && $oks -gt 0 ]]; then echo "self-test: $oks check(s) ok"; return 0; fi
  echo "self-test: $((fails > 0 ? fails : 1)) check(s) FAILED"; return 1
}

# ---------------------------------------------------------------------------------------------
# options (every check below runs before any node is spawned and before any disk write; the --v8-flags allowlist,
# lib/v8flags.sh, runs after the --version spawn, at the marker line below; in ablate mode abl_check / abl_held too)
# ---------------------------------------------------------------------------------------------
FNLIST=""; RUNS=3; NODE_BIN="${NODE:-node}"; V8FLAGS=""; OUT=""; SELFTEST=0; FIXTURES=""; POS=(); GOTOPT=" "; REPORT=/dev/null
BEFORE_REF=""; AFTER_REF=""; BEFORE_FILE=""; AFTER_FILE=""; MODULE=""; DRIVER=""; REPO=""; STAGED=0; STAGE_SAME=0; OUT_NAMES=""
OPTS="--fn --runs --node --v8-flags --out --self-test --help --before-ref --after-ref --before --after --module --driver --repo"
OPTS+=" --ablate"
# --ablate FLAG: ablate mode = ABLATE is not empty; ABL_DEF = its default on this node (abl_check). The names of the
# two legs, base / ablated in ablate mode: LEG_B / LEG_A (messages, raw/ dirs, tier lines), LAB_B / LAB_A (counts lines, padded). JINL: see judge
ABLATE=""; ABL_DEF=""; JINL=0; LEG_B=before; LEG_A=after; LAB_B="before "; LAB_A="after  "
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
    --fn|--runs|--node|--v8-flags|--out|--fixtures|--before-ref|--after-ref|--before|--after|--module|--driver|--repo|--ablate)
      [[ "$a" != --ablate || "$GOTOPT" != *" $a "* ]] || die "$a given twice"
      [[ "$GOTOPT" != *" $a "* ]] || die "$a given twice (give one comma list)"
      GOTOPT="$GOTOPT $a "
      if [[ $EQ -eq 0 ]] && ! need "$@"; then shift; fi
      [[ -n "$v" ]] || die "$a needs a non-empty value"
      case "$a" in
        --fn) FNLIST="$v" ;; --runs) RUNS="$v" ;; --node) NODE_BIN="$v" ;; --v8-flags) V8FLAGS="$v" ;; --out) OUT="$v" ;;
        --fixtures) FIXTURES="$v" ;;
        --before-ref) BEFORE_REF="$v" ;; --after-ref) AFTER_REF="$v" ;; --before) BEFORE_FILE="$v" ;; --after) AFTER_FILE="$v" ;;
        --module) MODULE="$v" ;; --driver) DRIVER="$v" ;; --repo) REPO="$v" ;;
        --ablate) ABLATE="$v" ;;
      esac ;;
    -*$'\n'*|-*$'\r'*) nl_refuse "unknown option" "$a" ;;   # G-X6 (ruling Q-B75-NONPATH): never echo the option name
    -*) die "unknown option $a$(hint "$a") (see --help)" ;;
    *) POS+=("$a") ;;
  esac
  shift
done

if [[ $SELFTEST == 1 ]]; then
  [[ ( -z "${GOTOPT// /}" || "$GOTOPT" == "  --fixtures " ) && ${#POS[@]} -eq 0 ]] || die "--self-test takes only --fixtures DIR"
  if [[ -n "$FIXTURES" ]]; then
    [[ "$FIXTURES" != *$'\n'* ]] || die "--fixtures: a newline is not allowed"
    nl_refuse "--fixtures" "$FIXTURES"   # G-X6 (ruling Q-B75-NONPATH): a CR in the raw --fixtures value, before the refusal below prints it
    [[ -d "$FIXTURES" && -r "$FIXTURES" && -x "$FIXTURES" ]] || die "--fixtures: not a readable directory: $FIXTURES"
  fi
  if self_test; then FINAL=1; exit 0; else FINAL=1; exit 1; fi
fi
[[ -z "$FIXTURES" ]] || die "--fixtures goes with --self-test"
if [[ -n "$BEFORE_REF$AFTER_REF$BEFORE_FILE$AFTER_FILE" ]]; then STAGED=1; fi
[[ $STAGED == 1 || -z "$DRIVER$MODULE$REPO" ]] || die "--driver / --module / --repo go only with --before-ref/--after-ref or --before/--after"
[[ "$FNLIST$V8FLAGS$OUT$NODE_BIN" != *$'\n'* ]] || die "--fn / --v8-flags / --out / --node: a newline is not allowed"
# G-X6 (ruling Q-B75-NONPATH): the raw non-path values, before any refusal prints them (a CR in each; a newline in --runs)
nl_refuse "--fn" "$FNLIST"
nl_refuse "--runs" "$RUNS"
nl_refuse "--v8-flags" "$V8FLAGS"
nl_refuse "--node" "$NODE_BIN"
nl_refuse "--ablate" "$ABLATE"
[[ -n "$FNLIST" ]] || die "need --fn LIST (see --help)"
[[ "$FNLIST" != ,* && "$FNLIST" != *, && "$FNLIST" != *,,* ]] || die "--fn: empty entry (stray comma)"
IFS=, read -r -a TARGETS <<<"$FNLIST"
SEEN="|"
for t in "${TARGETS[@]}"; do
  [[ "$t" =~ $FN_RE ]] || die "fn must be a short V8 function name (e.g. add, get value; never Store.add), got '$t'"
  [[ "$SEEN" != *"|$t|"* ]] || die "fn '$t' is given twice"
  SEEN="$SEEN$t|"
done
[[ "$RUNS" =~ ^[0-9]{1,2}$ ]] && RUNS=$((10#$RUNS)) && [[ $RUNS -ge 2 && $RUNS -le 20 ]] \
  || die "--runs must be an integer in [2, 20] (null control), got '$RUNS'"
read -r -a V8_EXTRA <<<"$V8FLAGS" || true
[[ -z "$V8FLAGS" || ${#V8_EXTRA[@]} -gt 0 ]] || die "--v8-flags needs at least one flag, got only blanks"
# own_refuse OPTION TOKEN: die if TOKEN (a --v8-flags token, or --ablate's FLAG) sets something the script sets itself or loads code
own_refuse() {
  local f="$2" g
  g="${f//_/-}"
  case "$g" in
    *stress-concurrent-inlining*)
      die "$1 must not set $f: --stress-concurrent-inlining implies --concurrent-recompilation in V8, which overrides the script's --no-concurrent-recompilation (a background compile makes the deopt trace a race; every spelling of the flag is refused)" ;;
    *trace-deopt*|*trace-opt*|*concurrent-recompilation*)
      die "$1 must not set $f: the script sets --trace-deopt-verbose --trace-opt --no-concurrent-recompilation itself" ;;
    *trace-file-names*)
      die "$1 must not set $f: it changes the <JSFunction NAME (sfi = ...)> text the records are read from" ;;
    --require*|--import*|--loader*|--experimental-loader*)
      die "$1 must not set $f: it loads a module of yours into the measured process (a preload or a module loader)" ;;
    --env-file*|--experimental-config-file*|--experimental-default-config-file*)
      die "$1 must not set $f: it loads environment variables or node options from a file (e.g. a NODE_OPTIONS preload) into the measured process" ;;
    --eval*|--print*)
      die "$1 must not set $f: it runs code of yours in the measured process instead of the driver (--eval / --print: node evaluates it and the driver becomes argv), or prints V8 internals into the measured run (V8's --print-* flags)" ;;
  esac
}
# flag_name TOKEN: FLAG_NAME = its bare name (`_` read as `-`, `=value` dropped, one leading `no-` dropped)
flag_name() { FLAG_NAME=${1//_/-}; FLAG_NAME=${FLAG_NAME#--}; FLAG_NAME=${FLAG_NAME%%=*}; FLAG_NAME=${FLAG_NAME#no-}; }
for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
  [[ "$f" == --[A-Za-z]* ]] || die "--v8-flags takes flags only (each starts with -- and a letter), got '$f'"
  own_refuse "--v8-flags" "$f"
done
if [[ -n "$ABLATE" ]]; then
  [[ "$ABLATE" == --[A-Za-z]* && "$ABLATE" != *[[:space:]]* ]] || die "--ablate takes one flag (-- and a letter, no blank), got '$ABLATE'"
  own_refuse "--ablate" "$ABLATE"
  flag_name "$ABLATE"; ABL_NAME=$FLAG_NAME
  for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
    flag_name "$f"
    [[ "$FLAG_NAME" != "$ABL_NAME" ]] || die "--ablate $ABLATE: --v8-flags already sets $f (one flag cannot be both pinned and ablated)"
  done
  [[ $STAGED == 0 ]] || die "--ablate and a ref / file pair (--before-ref / --after-ref / --before / --after) cannot be combined (see --help)"
  [[ ${#POS[@]} -eq 1 ]] || die "--ablate takes exactly one DRIVER, got ${#POS[@]} (see --help)"
  LEG_B=base; LEG_A=ablated; LAB_B="base    "; LAB_A="ablated "
fi
[[ "$OUT" != -* ]] || OUT="./$OUT"
[[ -z "$OUT" ]] || nl_refuse "--out" "$OUT"   # the raw --out value, before any refusal prints it (G-X6, ruling Q-B75-FFSCOPE)
if [[ $STAGED == 1 ]]; then
  [[ -z $OUT || ( ! -e $OUT/stage && ! -L $OUT/stage ) || -d $OUT/stage ]] || die "--out: $OUT/stage exists and is not a directory"
  nl_refuse "the cwd" "$PWD"   # early cwd check (Q-B68-STAGECWD): stage_check prints $REPO in its refusals
  stage_check   # lib/stage.sh: every ref / file refusal, before any disk write (--out is required)
else
  [[ -n "$ABLATE" || ${#POS[@]} -eq 2 ]] || die "need exactly two DRIVER files (DRIVER_BEFORE DRIVER_AFTER), got ${#POS[@]} (see --help)"
  nl_refuse "DRIVER" ${POS[@]+"${POS[@]}"}   # the raw DRIVER values, before any refusal prints them (G-X6, ruling Q-B75-FFSCOPE)
  if [[ -n "$ABLATE" ]]; then   # the one DRIVER is both legs: no side to name
    [[ -f "${POS[0]}" && -r "${POS[0]}" ]] || die "DRIVER not found (or not a readable file): ${POS[0]}"
    POS[1]=${POS[0]}
  fi
  [[ -f "${POS[0]}" && -r "${POS[0]}" ]] || die "DRIVER (before) not found (or not a readable file): ${POS[0]}"
  [[ -f "${POS[1]}" && -r "${POS[1]}" ]] || die "DRIVER (after) not found (or not a readable file): ${POS[1]}"
fi
if [[ -n "$OUT" ]]; then
  [[ ! -e "$OUT" || -d "$OUT" ]] || die "--out: $OUT exists and is not a directory"
  [[ ! -e "$OUT/raw" || -d "$OUT/raw" ]] || die "--out: $OUT/raw exists and is not a directory"
  [[ ! -e "$OUT/raw" || ( -r "$OUT/raw" && -x "$OUT/raw" ) ]] || die "--out: $OUT/raw is not readable"
  [[ ! -L "$OUT/raw" ]] || die "--out: $OUT/raw is a symlink (refused: the writes would follow it)"
  [[ -z "$(ls -A "$OUT/raw" 2>/dev/null)" ]] || die "--out: $OUT/raw is not empty (give a new or empty DIR)"
  [[ ! -L "$OUT/report.txt" ]] || die "--out: $OUT/report.txt is a symlink (refused: the write would follow it)"
  [[ ( -f "$OUT/report.txt" && -w "$OUT/report.txt" ) || ( ! -e "$OUT/report.txt" && ( ! -e "$OUT" || -w "$OUT" ) ) ]] || die "--out: cannot write $OUT/report.txt"
  [[ ! -e "$OUT/report.txt" ]] || { RL=$(find "$OUT/report.txt" -links +1 2>/dev/null) && [[ -z "$RL" ]]; } || die "--out: $OUT/report.txt has another hard link (refused: the write would change that file too)"
  # the mkdir -p below must succeed: walk up from raw/$LEG_B to the first path that exists (or is a symlink, or `.`: an unsearchable cwd fails -e) and need a writable, searchable dir there
  OUT_UP="$OUT/raw/$LEG_B"; while [[ ! -e "$OUT_UP" && ! -L "$OUT_UP" && "$OUT_UP" != . ]]; do OUT_UP=$(dirname -- "$OUT_UP"); done
  [[ -d "$OUT_UP" && -w "$OUT_UP" && -x "$OUT_UP" ]] || die "--out: cannot create $OUT/raw/$LEG_B and $OUT/raw/$LEG_A ($OUT_UP is not a writable directory)"
fi
# resolve the binary ONCE, from the caller's cwd: every spawn (--version, the --v8-options read, each run in its
# driver dir) runs this absolute path, so a relative PATH entry can never pick a different node per cwd. A name with a
# slash is a path (never looked up on PATH): it goes straight to the -f / -x check, so a directory is named as such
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
if [[ $STAGED == 0 ]]; then
  DRV_B_DIR=$(cd -- "$(dirname -- "${POS[0]}")" && pwd); DRV_B_BASE=$(basename -- "${POS[0]}")
  DRV_A_DIR=$(cd -- "$(dirname -- "${POS[1]}")" && pwd); DRV_A_BASE=$(basename -- "${POS[1]}")
  [[ "$DRV_B_DIR/$DRV_B_BASE" -ef "${POS[0]}" ]] || die "DRIVER ($LEG_B): cannot resolve the directory of ${POS[0]} (a symlink before '..'?)"
  [[ "$DRV_A_DIR/$DRV_A_BASE" -ef "${POS[1]}" ]] || die "DRIVER ($LEG_A): cannot resolve the directory of ${POS[1]} (a symlink before '..'?)"
  DESC_B="${DRV_B_DIR%/}/$DRV_B_BASE  sha256/8 $(sha8 "$DRV_B_DIR/$DRV_B_BASE")"
  DESC_A="${DRV_A_DIR%/}/$DRV_A_BASE  sha256/8 $(sha8 "$DRV_A_DIR/$DRV_A_BASE")"
fi
# G-X6 (ruling Q-B66-X6): every path the report prints, refused before the first spawn or write if it holds a newline or a
# CR (it would forge report lines): the cwd, --node, the drivers and the name --out resolves to (nl_refuse, nl_dir)
nl_refuse "the cwd" "$PWD"
nl_refuse "--node (resolved)" "$NODE_BIN"
[[ $STAGED == 1 ]] || nl_refuse "DRIVER (resolved)" "$DESC_B" "$DESC_A"   # ref / file mode: stage_check
[[ -z "$OUT" ]] || nl_dir "--out (resolved)" "$OUT"
# rep_refuse prints the input value: it runs after the G-X6 newline / CR refusals above, before the first spawn or write (finding fd-rev-1, ruling Q-B74-FCSEAM)
[[ -z "$OUT" ]] || rep_refuse ${POS[@]+"${POS[@]}"} "$DRIVER" "$BEFORE_FILE" "$AFTER_FILE"

if [[ -n "$ABLATE" ]]; then abl_prep; fi
# --- every refusal but the --v8-flags allowlist is above this line; spawns start here: --version, then the --v8-options read (lib/v8flags.sh: an allowlist refusal exits 2 there; ablate mode: abl_check / abl_held refuse there too), then disk writes (--out only), then the runs ---
GOT_VER=$(env -u NODE_OPTIONS "$NODE_BIN" --version 2>/dev/null) || die "cannot run $NODE_BIN --version"
v8fl_check "$NODE_BIN"   # lib/v8flags.sh: ONE --v8-options read, then the --v8-flags allowlist (MD-50..58)
if [[ -n "$ABLATE" ]]; then abl_check "$ABLATE"; abl_held "$NODE_BIN" "$ABLATE"; fi   # lib/ablate.sh; no `||` list: set -e stays live inside
if [[ -n "$OUT" ]]; then
  mkdir -p -- "$OUT/raw/$LEG_B" "$OUT/raw/$LEG_A" 2>/dev/null || die "--out: cannot create $OUT/raw/$LEG_B and $OUT/raw/$LEG_A"
  # keep the logical OUT name when it is the same directory as the given OUT, else print the physical one
  OUT_L=$(cd -- "$OUT" && pwd); [[ "$OUT_L" -ef "$OUT" ]] || OUT_L=$(cd -P -- "$OUT" && pwd -P); OUT=$OUT_L
  REPORT="$OUT/report.txt"; { : >"$REPORT"; } 2>/dev/null || die "--out: cannot write $REPORT"   # backstop: a write that races the check
fi
[[ -z "$OUT" ]] || nl_refuse "--out (resolved)" "$OUT"   # backstop (G-X6): a name the pre-spawn replay could not foresee
MODE=diff
if [[ $STAGED == 1 ]]; then
  stage_write   # lib/stage.sh: OUT/stage/before and OUT/stage/after, each the module + the driver
  DRV_B_DIR=$(dirname -- "$DRV_B"); DRV_B_BASE=$(basename -- "$DRV_B")
  DRV_A_DIR=$(dirname -- "$DRV_A"); DRV_A_BASE=$(basename -- "$DRV_A")
  MODE="diff ($STAGE_MODE)"
fi
say "deopt-diff  node $GOT_VER  $NODE_BIN  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)"
if [[ -n "$ABLATE" ]]; then
  MODE=ablate; say "driver  $DESC_B"
else
  say "before  $DESC_B"
  say "after   $DESC_A"
fi
if [[ $STAGED == 1 ]]; then
  say "driver  $DESC_D"
  if [[ $STAGE_SAME == 1 ]]; then say "NOTE    before and after modules are byte-identical: this run is a null control (expect SAME)"; fi
fi
say "mode    $MODE  runs $RUNS  v8 flags ${V8FLAGS:+$V8FLAGS }${TRACE_FLAGS[*]}"
if [[ -n "$ABLATE" ]]; then say "ablate  $ABLATE  (node default: $ABL_DEF)"; fi
if [[ -n "$OUT" ]]; then say "out     $OUT"; fi
say ""

# ---------------------------------------------------------------------------------------------
# runs: k = 1..R, before then after (ablate mode: base then ablated); each keeps its driver exit and its kept lines (KEEP_AWK) (raw output to --out only)
# ---------------------------------------------------------------------------------------------
# run_side's temp file goes on every exit path (die, set -e, a signal): this trap saves $?, turns set -e off FIRST (so
# neither a failing rm nor restoring a non-zero $? can cut the trap short), removes the file, then runs the script's own
# fail-closed EXIT trap (lib/prologue.sh) with $? restored.
# A signal inside $(mktemp) before the assignment can still leave that one file
RUN_TMP=""
eval "set -- $(trap -p EXIT)"; old=${3:-}
# shellcheck disable=SC2064
trap "st_rc=\$?; set +e; [[ -z \$RUN_TMP ]] || rm -f -- \"\$RUN_TMP\"; (exit \$st_rc); $old" EXIT
RUN_RC=0; RUN_TX=""
run_side() { # dir base rawfile [FLAG]: one node run of dir/base (FLAG = one more V8 flag, the last one); sets RUN_RC (the driver exit, or "<mktemp|tee|tr|awk|append> <rc>") RUN_TX
  local tx st n t r a nrc=0 ar=0
  # stdout is a regular file, never a pipe: once JS touches process.stdout, libuv makes a pipe non-blocking and V8's C++
  # writes to a full pipe are dropped (EAGAIN), so a whole record vanishes while the run still ends cleanly. run_side
  # runs in the main shell (set -e live; only the tx=$( ) body loses it): every step that can fail carries its own guard.
  # The redirect sits on the OUTER subshell, ahead of the cd, so a relative TMPDIR still names the same file. The file
  # is read through tee, tr and awk; the exits (node, tee, tr, awk) ride on a last "@ n t r a" line, so a tee / tr / awk
  # failure is never reported as the driver's exit. tr turns each NUL into `?` before awk (BSD awk cuts a line at a NUL,
  # which would drop a `[bailout` glued after it); DEOPT_AWK then reads the glue as X "trace text not at line start"
  RUN_TMP=$(mktemp "${TMPDIR:-/tmp}/deopt-diff.XXXXXX") || { RUN_RC="mktemp $?"; RUN_TX=""; RUN_TMP=""; return 0; }
  # the run is a background job the main shell waits for (drv_wait, lib/prologue.sh), so a SIGINT / SIGTERM / SIGHUP
  # kills it at once (exec: $! is node itself); `<&0` keeps the caller's stdin (a job without job control would get /dev/null)
  ( cd -- "$1" && exec env -u NODE_OPTIONS "$NODE_BIN" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} "${TRACE_FLAGS[@]}" ${4:+"$4"} "./$2" ) >"$RUN_TMP" 2>&1 <&0 &
  drv_wait; nrc=$DRV_RC
  tx=$(<"$RUN_TMP" tee "${3:-/dev/null}" | tr '\000' '?' | awk "$KEEP_AWK"; printf '@ %s %s\n' "$nrc" "${PIPESTATUS[*]}")
  # the file has been read (tee has already run, so raw/ never sees this): 64 KiB more fails if TMPDIR is still full now.
  # The brace silences a redirect-open failure too; an inline 2>/dev/null comes after the >> and would not
  { printf '%65536s' '' >>"$RUN_TMP"; } 2>/dev/null || ar=$?
  rm -f -- "$RUN_TMP" || true; RUN_TMP=""
  st=${tx##*$'\n'}
  if [[ "$tx" == *$'\n'* ]]; then tx=${tx%$'\n'*}; else tx=""; fi
  [[ "$st" =~ $ST_RE ]] || die "cannot read the exit status of the run of $1/$2 (got '$st')"
  n=${BASH_REMATCH[1]}; t=${BASH_REMATCH[2]}; r=${BASH_REMATCH[3]}; a=${BASH_REMATCH[4]}
  if [[ $a != 0 ]]; then RUN_RC="awk $a"; elif [[ $r != 0 ]]; then RUN_RC="tr $r"; elif [[ $t != 0 ]]; then RUN_RC="tee $t"; else RUN_RC=$n; fi
  # a full TMPDIR is named after a tee / tr / awk failure and before the driver exit (awk > tr > tee > append > driver)
  if [[ $ar != 0 && $RUN_RC != *' '* ]]; then RUN_RC="append $ar"; fi
  RUN_TX="$tx"
}
RCB=(); RCA=(); TXB=(); TXA=()
for k in $(seq 1 "$RUNS"); do
  run_side "$DRV_B_DIR" "$DRV_B_BASE" "${OUT:+$OUT/raw/$LEG_B/run.$k.txt}"; RCB+=("$RUN_RC"); TXB+=("$RUN_TX")
  run_side "$DRV_A_DIR" "$DRV_A_BASE" "${OUT:+$OUT/raw/$LEG_A/run.$k.txt}" "$ABLATE"; RCA+=("$RUN_RC"); TXA+=("$RUN_TX")
done

VERDICT=SAME
for fn in "${TARGETS[@]}"; do diff_fn "$fn"; done
if [[ $STAGED == 1 && $STAGE_SAME == 1 && $VERDICT == DIFF ]]; then   # MD-16: both sides are the same program
  say "  NO-VERDICT -- before and after modules are byte-identical: the DIFF is run-to-run noise"
  VERDICT=NO-VERDICT
fi
say "tier    REPORTED: run 1 of each side, never part of the verdict"   # A5: in every report that reaches VERDICT
for fn in "${TARGETS[@]}"; do
  tier_fn "$fn" "$LEG_B" "${RCB[0]}" "${TXB[0]}"; tier_fn "$fn" "$LEG_A" "${RCA[0]}" "${TXA[0]}"
done
say ""
say "VERDICT $VERDICT"
FINAL=1; case "$VERDICT" in SAME) exit 0 ;; DIFF) exit 1 ;; *) exit 2 ;; esac
