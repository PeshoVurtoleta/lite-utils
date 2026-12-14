#!/usr/bin/env bash
# bytecode-budget.sh -- the bytecode LENGTH of NAMED functions on one node binary: a REPORT, or a GATE
# against per-function maxima recorded on a known node version.
# Or a DIFF (--diff): the same functions in two DRIVERs on that binary, their length multisets compared.
# Ref / file mode of the diff: ONE module file per side (two git refs, or a frozen copy and the live file), each
# staged beside a copy of ONE driver.
#
#   bytecode-budget.sh [opts] --fn LIST DRIVER                                   # report
#   bytecode-budget.sh [opts] --context [--slots] --fn LIST DRIVER               # report + context
#   bytecode-budget.sh [opts] --max fn=N[,fn=N] --node-version vX.Y.Z DRIVER     # gate
#   bytecode-budget.sh [opts] --diff --fn LIST DRIVER_BEFORE DRIVER_AFTER          # diff
#   bytecode-budget.sh [opts] --diff --fn LIST --out DIR --driver FILE --before-ref REF --after-ref REF --module REL  # diff (ref)
#   bytecode-budget.sh [opts] --diff --fn LIST --out DIR --driver FILE --before FILE --after FILE      # diff (file)
#   (each --diff form also takes --context [--slots]: context and registers are then compared too)
#
#   e.g. bytecode-budget.sh --max add=6,mid=211 --node-version v26.8.2 test/fixtures/bytecode-budget/node-26.8.2/driver.mjs
#
# Options
#   --fn LIST              report mode: function names, comma separated
#                          (diff mode: the same, with --diff; --max is refused there)
#   --max fn=N[,fn=N]      gate mode: every function named fn must have a bytecode length <= N (1..9 digits)
#   --node-version vX.Y.Z  gate mode (required): the node version the maxima were taken on; report mode
#                          (optional): the node version expected. Must equal `<node> --version` exactly, else
#                          NO-VERDICT before any probe; with --out, DIR then holds only raw/ (empty) and
#                          report.txt (this run's lines): no raw/before, raw/after or stage/.
#                          Release versions only: a prerelease --version is refused.
#                          Diff mode (optional): as in report mode.
#   --runs N               probes per function, 2..20 (default 2). Run 1 vs runs 2..N is the null control.
#   --node BIN             node binary (default: $NODE, else node), resolved ONCE to an absolute path from the
#                          caller's cwd (a bare name through PATH). It must be an executable file, else exit 2
#                          before any node spawn ("node binary not found", "node binary is not a file on PATH
#                          (...)", "node binary is not an executable file", "node binary: cannot resolve the
#                          directory of ...", "node binary: a newline is not allowed in the resolved path", "node
#                          binary: an = is not allowed in the resolved path (env would read it as a NAME=value
#                          operand, not as the program): PATH").
#   --v8-flags STR         extra V8 flags for every probe, split on spaces (flags only, each `--` and a letter; any
#                          *print-bytecode* flag is refused; a max*inlined*bytecode* flag must be --name=N, N an
#                          integer of 1..9 digits; a reserve*inline*budget* flag must be --name=X, X = N or N.M, N and
#                          M of 1..9 digits (e.g. 1.2)). Also refused, with `_` read as `-`: every --require* /
#                          --import* / --loader* / --experimental-loader* flag, a prefix match (a module of yours,
#                          preload or loader, is part of the measured process), every --env-file* /
#                          --experimental-config-file* / --experimental-default-config-file* flag, a prefix match
#                          (it loads environment variables or node options from a file into the measured process),
#                          and every --eval* / --print* flag, a prefix match (--eval / --print: node runs that code
#                          in the measured process instead of the driver, which becomes argv; V8's other --print-*
#                          flags, e.g. --print-opt-code, print V8 internals into the measured run). -r / -e / -p are
#                          refused as non-flags.
#                          Accepted: V8 flags this node lists in --v8-options -- bool as --flag or --no-flag (never
#                          --noflag), numeric as --flag=N -- except log / trace / print / prof / perf / dump / snapshot
#                          / file flags. Refused, exit 2 at the latest after one --v8-options read and before any
#                          measured run: every node option (--run, --test, --watch, --check, --inspect, --cpu-prof,
#                          --snapshot-blob, ...), every string-valued V8 flag, and the tool's own flags above.
#                          bytecode-budget's exception: that read comes right after --version, so with --out it
#                          comes after raw/ and an empty report.txt are made, as a failing --version and a version
#                          mismatch do, and before raw/before, raw/after (diff mode) or stage/ (ref / file mode);
#                          a refusal leaves no file in raw/ and report.txt empty.
#   --out DIR              keep DIR/report.txt and DIR/raw/<fn>.<k>.txt (raw output of run k, 0x addresses kept;
#                          a space in fn becomes -). DIR/raw must be absent or an empty, readable and writable
#                          directory that is not a symlink; DIR/report.txt must be absent (then DIR absent or
#                          writable) or a writable regular file (never a FIFO, a device or a directory), and must not
#                          be a symlink or a file with another hard link, or an input file of this run (a DRIVER,
#                          --driver, --before or --after: exit 2 before any spawn or write, "is an input file of this
#                          run"). Without --out no file is left on disk.
#                          With or without --out, the baseline and each probe use one temp file,
#                          ${TMPDIR:-/tmp}/bytecode-budget.XXXXXX, removed right after (also by the EXIT trap on any
#                          other exit, a signal included); a signal inside the mktemp that makes it, or a SIGKILL of
#                          the tool, can leave one bytecode-budget.XXXXXX behind. SIGINT / SIGTERM / SIGHUP during
#                          the baseline run or a probe run SIGKILLs that run at once (its output is never read), then
#                          "bytecode-budget: interrupted (SIG<NAME>)" + VERDICT NO-VERDICT on stderr (and as the last
#                          two lines of DIR/report.txt once it has its head), exit 2; one during the --version /
#                          --v8-options / -p (--context) spawns takes effect when that step ends; a signal after
#                          FINAL is set (the step right after the verdict line) changes nothing;
#                          one that lands while the verdict line is still being written ends exit 2 with a second
#                          VERDICT NO-VERDICT line.
#                          Diff mode: DIR/report.txt, DIR/raw/before/<fn>.<k>.txt and DIR/raw/after/<fn>.<k>.txt.
#   --diff                 diff mode: probe DRIVER_BEFORE and DRIVER_AFTER (run k of each side, k = 1..N, in turn)
#                          and compare the two length multisets per fn. Needs --fn and exactly two DRIVERs, or a
#                          ref / file pair below (then no DRIVER: --driver FILE and --out DIR).
#   --before-ref REF       ref mode (with --diff): the before side is --module as committed at REF (a commit-ish,
#                          resolved to its full sha; never starting with -). Goes with --after-ref.
#   --after-ref REF        ref mode: the after side, the same way. Both refs are required.
#   --module REL           ref mode (required): the module's path from the repo root (e.g. src/Thing.js): relative,
#                          no empty, . or .. segment; at each ref it must be a blob (`git cat-file -t`).
#   --before FILE          file mode (with --diff): the before module, a FROZEN copy (see Frozen "before" below).
#                          Goes with --after; never with --before-ref / --after-ref, never with --module.
#   --after FILE           file mode: the after module (the live working-tree file may be given); NAME = its file name.
#   --driver FILE          ref / file mode (required): ONE driver that imports the module as './NAME' or "./NAME"
#                          (NAME = the file name of --module, or of --after); its own file name must differ from NAME.
#   --repo DIR             the git repo. Ref mode: the refs and --module are read there (default: the repo around the
#                          current directory). File mode: one more <top> for the Frozen "before" check below.
#   --context              report and diff mode: also print each matched function's context slots, NoCell context
#                          stores and registers (Context lines below); with --diff the verdict compares (len, ctx,
#                          nocell, reg), not the length alone. One more spawn: `<node> -p process.versions.v8`. Goes
#                          neither with --max nor with --self-test.
#   --slots                with --context: also print the distinct NoCell store targets, slots=depth:slot;..
#   --self-test            canned checks, then exit 0 (all ok) or 1 (a FAIL line per failed check)
#   --fixtures DIR         with --self-test: also check the real-trace captures in DIR (the node-26.8.2 set)
#   -h, --help             this text (exit 2)
#   Each value option is given at most once (one comma list) and never empty (--v8-flags never only blanks);
#   --fn / --max / --node-version / --runs / --v8-flags / --node / --fixtures and an option name take no newline or
#   CR, --out and each DRIVER path no newline or CR (nor the cwd they resolve against), and --fn / --max no empty
#   entry (stray comma). --self-test takes only --fixtures. --self-test / --help
#   take no =value; an explicit empty --opt= is refused, never filled
#   from the next argument.
#   --diff is given at most once, takes no =value, and goes neither with --max nor with --self-test.
#   --context and --slots are given at most once each and take no =value.
#   A ref / file pair needs --diff; --driver / --module / --repo go only with a ref / file pair; the seven ref /
#   file values take no newline or CR.
#
# DRIVER: exactly one existing readable file (diff mode: exactly two, DRIVER_BEFORE DRIVER_AFTER), each run as
#   `node [v8 flags] --no-flush-bytecode --print-bytecode --print-bytecode-filter=<fn> DRIVER`
#   with cwd = its directory and NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped
#   (unset at start, for every spawn). V8 prints a function only once it is compiled. --no-flush-bytecode comes after
#   the --v8-flags (the last flag wins): a function V8 flushed and recompiled after some major GCs (default
#   --flush-bytecode, --bytecode-old-age=6) would print twice and count as two same-name functions.
# fn: a short V8 name, ^[A-Za-z_$][A-Za-z0-9_$]*( [A-Za-z_$][A-Za-z0-9_$]*)?$ (e.g. read, get value). Never
#   qualified: Store.read prints nothing on node 26, so it is refused. A repeated fn is refused; with --out, so are two
#   fn names equal up to ASCII case (raw/<fn>.<k>.txt would be one file on a case-insensitive file system).
#   Matching is EXACT and counts EVERY function with that name (same-name functions, class and object
#   methods); each one is gated. read never matches reader or read.set.
# Per fn and run, the probe output is reduced to "<count> <bad> <lengths>": matched headers, matched headers
#   not followed by "Bytecode length: N", and every length in input order (duplicates kept; "-" if none).
#   N has 1..9 digits (< 10^9: exact in awk doubles and bash (( )); real V8 lengths are far smaller), so a longer N
#   counts as not followed (bad), never as a length.
#   Two shapes count under "not followed by" too, one more in both <count> and <bad>, for any name: a header found after
#   column 1 of a line, and a "Bytecode length:" line with no header line right above it. A NUL byte reads as '?' first.
#   Three more lines count there too, one more in both <count> and <bad>, for any name. A listing runs from its
#   header line to its "Handler Table (size = N)" line. (1) In a listing, a function name that V8 does not close on
#   its own line: V8 prints a name raw, as "<SharedFunctionInfo NAME>" in the constant pool and, from V8 14.6 on, as
#   "<SharedFunctionInfo NAME>], .." in an operand. (2) A header while the listing above it has not reached its
#   "Handler Table" line. (3) A "Handler Table (size = N)" line with no listing open. Input that ends inside a
#   listing is not refused for that. So a fn whose body holds a function with a line break in its name (for a
#   function with no name: in the name V8 infers from its assignment, o['a\nb'].f = function ..) reads NO-VERDICT:
#   rename that function or property. A name V8 prints in the constant pool only (V8 12.4 / 13.6: every name; from
#   V8 14.6 on: one in code V8 drops as unreachable) whose first line ends in '>' is judged by (2) and (3) alone.
#   Known limit: such a name is not excluded when its lines keep that order (a "Handler Table" line, then a header
#   and its length line; with --context the rest of a listing too): it adds a match that does not exist.
#   driver output is trusted: a driver that prints V8 header text can forge a result.
#   Another thread that writes to stdout while V8 prints a record (a Worker's writeSync, or the main thread while a
#   Worker compiles) can land between V8's separate writes of that record: a matched header without its length, or a
#   run that differs, so NO-VERDICT. A line holding only a number can land right after 'Bytecode length: ' and be read
#   as the length. A driver that writes bare number lines (in every run alike) can move the gate: driver output is
#   trusted. Census, node v26.8.2: 0 of 4008 lengths torn inside their digits by a Worker's writes; 63 of 63 clean
#   lengths followed by `Parameter count` (a rule on that line is DECLINED, LEDGER).
#   No address reaches that line, so run k must equal run 1 as text (null control).
#   The driver's stdout and stderr go to a regular temp file (see --out), never to a pipe: once JS touches
#   process.stdout on a pipe, node makes it non-blocking and V8's own writes to a full pipe are dropped while the run
#   still ends cleanly. The file is read after the driver has ended, then 64 KiB of spaces are appended to it (never
#   to raw/) and it is removed right after: a TMPDIR still full when the probe ends fails that append, NO-VERDICT
#   ("append exited <rc>"; the baseline makes the same check).
#   Known limits of that file: a disk or quota on TMPDIR that was full during the run and freed before that check can
#   still cut it. Only a file-size limit was tested, no real full disk, so node's status there is unknown: if it still
#   ends with status 0, a record cut between the end of its name and its length line counts as a matched header not
#   followed by a length (NO-VERDICT), but a cut inside the digits of a length reads as a shorter length, and a cut in
#   a header before its name ends, or at a record boundary, loses that record with no sign. A driver that reopens
#   /dev/stdout (Linux: a new file description at offset 0 on the regular file) can overwrite what was already printed
#   there.
# Report lines (run 1):
#   "  <fn>: <count> match(es): <l1,l2,..>"
#   "    <len> bytes: over <limit> (<op><value>)[, ...]" or "    <len> bytes: within every limit" (each distinct length)
#   "  <fn>: <WITHIN|OVER|REPORTED|NO-VERDICT> -- <reason>"
#   Limits are this binary's (one `--v8-options` read, then --v8-flags overrides; a NOTE lists any node 26
#   default ASSUMED), with inlining-budget-diff's operators: TurboFan small <=, small where a HeapNumber may
#   cross the call <=, single-inline <=; Maglev eager (greedy small) <, small <=, single-inline <.
# Context lines (--context; run 1; one per match in input order, after the fn's "bytes:" lines; report mode: only for
#   a REPORTED fn; diff mode: only for a side with no NO-VERDICT reason, with a side tag, see Diff lines):
#   "  <fn>[<i>/<n>] len=<L> ctx=<C> nocell=<N>(distinct=<D>) reg=<R> frame=<F> star16=<S>", with --slots also
#   " slots=<depth:slot;..>" ("-": none, or not read when nocell is -). ctx: slots of the function context the body
#   creates (0: none). nocell: its NoCell context store instructions; distinct: their distinct (depth, slot) targets.
#   reg: Register count. frame: Frame size. star16: its Star rN instructions with N >= 16 (Star0 .. Star15 are the
#   1-byte forms).
#   distinct: depth is counted from the context current at that instruction (PushContext / PopContext move it),
#   so two contexts can share one depth:slot label and count once. nocell counts every store.
#   A record ends at its listing's "Handler Table" line: text a driver prints after that line is not read, except a
#   header, a "Bytecode length:" line and a "Handler Table" line (they count as under "Per fn and run").
#   A sloppy direct eval(..) makes its own context in the eval'd script, not in the caller: that caller is counted,
#   not refused. Only a CreateEvalContext in the body itself is refused.
#   nocell=- (never 0) when this node has no NoCell opcodes or its V8 <major>.<minor> is not in the census; one NOTE
#   line in the head says which. Limits:
#   ctx counts the function context only: the size of a block context is not in the bytecode.
#   A context that grows shows in ctx only for the function that owns it, if that one is in --fn. A function that only
#   uses that context reads the same ctx. Its len can change when a slot number needs a wide operand on one side, a
#   context between the two appears or goes away, or a variable it uses turns from var to let / const or back (reg can
#   move then too). On node 26 / 27 its nocell can change when the context passes --function-context-cells-max-size.
#   nocell is a static hazard count: it makes no claim that the cell path never allocates.
#   reg does not show a short-Star loss when Register count is already past 16.
#   star16 is report-only: no value of it sets the verdict or the exit code.
# Diff lines (after "before  <path>  sha256/8 <x>" and "after   <path>  sha256/8 <x>" in the head; run 1 of each side):
#   "  <fn>: before <count> match(es): <l1,..>" and "  <fn>: after  <count> match(es): <l1,..>"
#   "    <len> bytes: ..." (each distinct length of either side, as in report mode), then one of
#   "  <fn>: SAME -- identical length multiset (<before lengths> | <after lengths>)"
#   "  <fn>: DIFF -- length multiset differs (before <lengths> | after <lengths>)", then per length whose count
#     differs (ascending): "    before=<n> after=<m>  <len>"
#   "  <fn>: NO-VERDICT -- <before|after>: <reason>" (one line per side that has a NO-VERDICT reason below)
#   "  <fn>: NO-VERDICT -- node version mismatch: <bin> --version is <v>, --node-version is <v>" (no before /
#     after prefix: printed for every fn before any probe, instead of the lines above). In ref / file mode the
#     head then has no before / after / driver / NOTE line: nothing is staged yet.
#   The multiset is order-free and counts duplicates: 6,19 equals 19,6; 6 differs from 6,6.
#   With --context, after the "bytes:" lines, per side with no NO-VERDICT reason (the before side first):
#     "  <fn>[<i>/<n>] before len=<L> ctx=.." / "  <fn>[<i>/<n>] after  len=<L> ctx=.." (n: that side's match count)
#   and the SAME / DIFF lines above are replaced by one of
#     "  <fn>: SAME -- identical (len, ctx, nocell, reg) multiset"
#     "  <fn>: SAME -- identical (len, ctx, reg) multiset (nocell -: not read)" (where nocell reads -)
#     "  <fn>: DIFF -- changed: <col>(<before values>-><after values>)[,..]" (order len, ctx, nocell, reg), then per
#       tuple whose count differs (ascending len): "    before=<n> after=<m>  <len> ctx=<C> nocell=<N> reg=<R>"
#   A column is named iff its own multiset differs (values ascending, comma-joined; a nocell that reads - is never
#   named); if none does, the line reads
#   "changed: pairing (every column's multiset is equal; the tuples differ)".
#   distinct, frame, star16 and slots are printed but never compared between the sides (only run to run).
#   A side's context reason reads "  <fn>: NO-VERDICT -- <before|after>: context: <reason>".
# NO-VERDICT reasons, one line per fn ("  <fn>: NO-VERDICT -- <reason>"):
#   node version mismatch: <bin> --version is <v>, the maxima are for <v>     (gate mode)
#   node version mismatch: <bin> --version is <v>, --node-version is <v>      (report and diff mode)
#   cannot read driver output in run <k> (<mktemp|tee|tr|awk|append> exited <rc>)
#                                    (in one run the first failure in the order awk > tr > tee > append > driver exit
#                                    is named: a failed awk before a failed tr, a failed tr before a failed tee, a
#                                    failed tee before a failed append, a failed append before the driver exit; a
#                                    failed mktemp means that run's driver never started)
#   driver exited <rc> in run <k>
#   null control: run <k> differs from run 1 (run <k>: <line> | run 1: <line>)
#   no function named '<fn>' in run 1 (not compiled: never called / lazy, or no such name)
#   <b> of <n> matched header(s) not followed by 'Bytecode length: N' in run 1 (unknown format)
#     (N of 1..9 digits: a length of 10 or more digits is counted here; so are a header after column 1 of a line, a
#     length line with no header line right above it, a function name not closed on its line, a header inside an
#     open listing and a "Handler Table" line with no listing open: see "Per fn and run")
#   cannot list the functions node compiles itself (<why>): its lengths cannot be told from the driver's
#     (<why>, the first that applies: mktemp exited <rc>, cannot read its exit status (got '<s>'), awk exited <rc>,
#     tr exited <rc>, append exited <rc>, node exited <rc>, it listed no function)
#   node itself compiles a function named '<fn>' in a process that only prints: its lengths cannot be told from the
#     driver's (rename the function)
#   These two come after every reason above. The baseline behind them: past the limits read and before the first probe,
#   one spawn of `node [v8 flags] --no-flush-bytecode --print-bytecode --print-bytecode-filter=* -e "console.log('')"`,
#   in the caller's cwd, stdin /dev/null, the same env strip, its output to one temp file and nothing to raw/. The filter
#   also matches functions node compiles for itself, and no header says which script a function comes from.
#   Known limit: a function node compiles only after the driver imports something (e.g. an internal of node:fs) is not
#   in that list, so a --fn of that name still counts node's copy as the driver's.
#   context: <reason>   (--context only, after every reason above; no context line for that fn, in diff mode for that
#     side), the first of:
#     cannot read the context parse's exit status in run <k> (got '<s>')
#     cannot read driver output in run <k> (<awk|tr> exited <rc>)
#     null control: run <k> differs from run 1 (run <k>: <recs> | run 1: <recs>)
#       (<recs>: the run's records joined by ", ", or none; a good record is
#       `R <len> <ctx> <nocell> <distinct> <reg> <frame> <star16> <slots>`, one that cannot be read `B <code> [<op>]`)
#     match <i> in run 1: <why>
#       (<why> in words: a header or length line out of place; a Register count or Frame size line missing, repeated
#       or unreadable; instruction offsets that do not chain, do not add up to the length or are not there; an
#       unreadable opcode or context operand; a context this mode does not count (eval, with, one made in a runtime
#       call, a second CreateFunctionContext); a context opcode that is not in the census; a NoCell store on a node
#       without the NoCell capability)
#     <m> record(s) for <n> match(es) in run 1
#     unreadable record '<r>' in run 1
#     record lengths <ls> differ from the counted lengths <lens> in run 1
#     record nocell '<n>' does not fit this run (nocell is <read|not read> here)
#   Three more context: reasons stop the run before any probe, for every fn (no match lines, no before / after prefix;
#   with --out, raw/ holds no file; in diff mode its empty before/ and after/ exist, in ref / file mode stage/ too):
#     context: cannot read this node's V8 version (<why>)
#       (<why>, the first that applies: node exited <rc>, it printed nothing, it printed more than one line, it printed
#       a byte that is not printable ASCII, a major or minor of 5 or more digits: '<v>', got '<v>')
#     context: cannot read the NoCell capability from the baseline (<why>)
#       (<why>, the first that applies: scan: awk exited <rc>, scan: tr exited <rc>, scan: got '<output>'; <output> is
#       all the scan printed, its last line "@ <tr exit> <awk exit>" included, newlines shown as ", ")
#     context: NoCell capability present on V8 <major>.<minor>, whose census has no NoCell op
#       (V8 12.4 and 13.6)
#   A failed baseline is not one of them: the probes run and every fn reads as without --context.
# Verdict, over every fn (NO-VERDICT > OVER > WITHIN): exit 0 WITHIN, 1 OVER, 2 NO-VERDICT. Report mode:
#   exit 0 REPORTED, or 2 NO-VERDICT. A refused argument (Options, DRIVER, fn) exits 2 before any node is
#   spawned; a --node BIN whose --version fails, a --v8-flags token the allowlist refuses (after --version and
#   one --v8-options read, 0 probes), or a V8 flag node lists but rejects (NO-VERDICT: driver exited <rc>),
#   exits 2 after its spawn(s) (a V8 flag node lists but rejects still runs every probe). With --out, a failing
#   --version, an allowlist refusal or a version mismatch leaves DIR holding raw/ (empty) and report.txt only (no
#   raw/before, raw/after or stage/). Spawns: one --version, two --v8-options (the --v8-flags allowlist, then the
#   limits), the baseline (none on a version mismatch or a refusal), then fn x runs probes. With --context one more,
#   <node> -p process.versions.v8, between the limits read and the baseline; if it fails there is no baseline, and
#   after any context stop above no probe runs.
# Diff verdict, over every fn (NO-VERDICT > DIFF > SAME): exit 0 SAME, 1 DIFF, 2 NO-VERDICT. Spawns: one --version,
#   two --v8-options (the --v8-flags allowlist, then the limits), the baseline (none on a version mismatch or a refusal),
#   then fn x runs x 2 probes. With --context one more spawn, as in report mode. --diff with --max, or not
#   exactly two DRIVERs, exits 2 before any spawn.
#   (Ref / file mode: no DRIVER; any DRIVER path exits 2 before any spawn.)
# Ref / file mode: --out DIR is required and DIR/stage must be absent or empty. Before any probe, but after
#   --version, the --v8-flags allowlist read and the version check, DIR/stage/before and DIR/stage/after each get
#   that side's module as NAME (ref mode: `git cat-file blob <sha>:REL`, plumbing, no
#   textconv; file mode: a cp, so an edit after staging cannot leak in) plus a copy of --driver, and each side's
#   driver runs there (cwd = DIR/stage/<side>). One module file per side: a module with relative imports of its own
#   fails closed (its driver exits non-zero: NO-VERDICT). The staged copies take the module format (type) of the
#   nearest package.json above DIR: a CommonJS .js module under a --out inside a "type":"module" project fails closed as
#   "driver exited 1" (node's own error is in DIR/raw/<side>/<fn>.<k>.txt); put DIR outside that project or name the
#   module .cjs / .mjs. Head: "before  <REF> @ <sha 12>  <REL>  sha256/8 <x>" (ref)
#   or "before  <abs FILE>  sha256/8 <x>" (file), x = the staged copy's, the same for after, then
#   "driver  <abs --driver>  sha256/8 <x>", and when the two staged modules are byte-identical
#   "NOTE    before and after modules are byte-identical: this run is a null control (expect SAME)".
#   The mode line says "diff (ref)" or "diff (file)". Spawns, lines and verdict as in diff mode; DIR holds report.txt,
#   raw/ and stage/. Every ref / file refusal exits 2 before any spawn and before anything is written to DIR.
#   Refused too: a --module that is not a regular file in git at a ref (a tracked symlink is mode 120000), a module
#   and --driver whose file names are equal up to ASCII case, a module or --driver file name with a non-ASCII byte
#   (a Unicode case or NFC / NFD fold), a --driver whose directory bash's cd resolves to another file than the one
#   read (a symlink before '..'), a --before or --after whose directory bash's cd resolves to another file than the
#   one read (a symlink before '..': "--before: cannot resolve the directory of FILE"), a DIR/stage that is a
#   symlink, and an unreadable or unwritable DIR/stage ("is not empty"); a --before, --after or --driver value that
#   starts with '-' is read as ./<value>. An existing DIR that is not writable or not searchable and has no DIR/stage
#   is refused too (exit 2, before any spawn or write): "--out: cannot create DIR/stage (DIR is not writable)".
#   The staging itself runs after --version and the allowlist read (2 spawns): a failed copy, or a file system that
#   still maps the staged module and driver to one file ("the same file on this file system"), exits 2 with DIR
#   holding raw/ (raw/before and raw/after empty), an empty report.txt (no head yet) and a partial stage/.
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
# Not detected: a driver that reaches the live module by another path (an absolute path, or a package
#   self-reference) instead of './NAME'; a hard link of --before to a tracked file that is not --after,
#   <top>/Signal.js, <top>/<same name> or <top>/<--after's name> (a tracked hard link in --before's directory or
#   below is refused, and the refusal says "git-tracked" although that name itself is not tracked; a hard link
#   elsewhere in the repository, under a name the other rules miss, stays undetected; a name git matched ignoring
#   case (a case-sensitive file system, a tracked sibling that differs only in case) is not swept, so a hard link
#   under such a name stays undetected too); a tracked link inside --before's symlink chain that lies outside the
#   directories of --before and of the chain's end and below them (inside those trees a tracked hard link or
#   symlink to the file is refused as "git-tracked" by the inode sweep);
#   and a .git that git does not recognise as a
#   repository (unreadable, a corrupt HEAD, no objects/: git answers "not a git repository") reads as no repository,
#   so a tracked --before inside it is not refused. The import check strips // and /* */ comments and needs import,
#   from or require before the quoted './NAME' on one line: a plain string holding that text passes it (Known limit,
#   like the absolute path above); only the first quoted './NAME' of each quote style on a line is tested, so
#   `const x = './mod.js'; import './mod.js';` is refused; an import split over two lines, or after a comment
#   marker inside a string, is refused.
# Tier: DETERMINISTIC (gated in npm test): the gate verdict -- the lengths come from one node binary and
#   one driver, the gate is pinned to that node version (--node-version) and any run-to-run change is
#   NO-VERDICT, never OVER -- and --self-test (canned text; with --fixtures, the recorded node v26.8.2
#   captures). REPORTED: the limit values both modes print are this binary's (its --v8-options, then
#   --v8-flags), a measurement of that binary, not a law.
# Tier (--context): DETERMINISTIC on the same terms; a run-to-run change of any printed column is NO-VERDICT.
# Tier (diff mode): DETERMINISTIC on the same terms: both DRIVERs on one node binary, and any run-to-run change
#   on either side is NO-VERDICT, never DIFF.
# Tier (ref / file mode): DETERMINISTIC on the same terms (one node binary; each staged side keeps its null control),
#   gated in npm test by the --self-test ref / file rows (a temp git repo and a fake node; with no git on PATH they
#   are one FAIL line and --self-test exits 1).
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
trap 'rc=$?; if [[ -z $FINAL ]]; then set +e; [[ -n $DIED ]] || printf "bytecode-budget: unexpected error (exit %s)\nVERDICT NO-VERDICT\n" "$rc" >&2; exit 2; fi' EXIT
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
  DIED=1; printf 'bytecode-budget: interrupted (SIG%s)\nVERDICT NO-VERDICT\n' "$1" >&2; exit 2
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

# `node --v8-options` -> name=value for the inlining limits; then --v8-flags overrides.
# Two formats: "default: --flag=value" (node 26) and an older "default: value" under a "  --flag (...)" header.
# shellcheck disable=SC2016
LIMITS_AWK='
/^  --(max-(maglev-)?(eager-)?inlined-bytecode-size[a-z-]*|reserve-inline-budget-scale-factor) / { k = $1; sub(/^--/, "", k); next }
/^  --/ { k = "" }
/default: --(max-(maglev-)?(eager-)?inlined-bytecode-size|reserve-inline-budget-scale-factor)/ {
  s = $0; sub(/.*default: --/, "", s); print s; k = ""; next
}
k != "" && /default:/ { s = $0; sub(/.*default: */, "", s); sub(/ .*/, "", s); print k "=" s; k = "" }
'

# --print-bytecode output -> distinct "Bytecode length" values of functions named exactly fn; `?` when the stream is torn:
# a header glued after other text on its line; a header line that is not whole, `[generated bytecode for function: <name>
# (0x<hex> <SharedFunctionInfo[ <name>]>)]` (an anonymous function's <name> is empty; a newline inside it breaks it); a
# length line that is not exactly `Bytecode length: <digits>` (an optional trailing CR passes, as before); a header with no
# length line before the next header or EOF; or an orphan length (no header since the previous length line).
# shellcheck disable=SC2016
BYTECODE_AWK='
index(substr($0, 2), "[generated bytecode for function: ") { torn = 1; next }
/^\[generated bytecode for function: / {
  if (pend || !/^\[generated bytecode for function: .* \(0x[0-9a-f]+ <SharedFunctionInfo( .*)?>\)\]\r?$/) torn = 1
  s = $0; sub(/^\[generated bytecode for function: /, "", s); sub(/ \(0x.*$/, "", s); want = (s == fn); pend = 1; next
}
want && /^Bytecode length: [0-9]+/ { v = $3 + 0; if (!(v in seen)) { seen[v] = 1; ord[++nv] = v }; want = 0 }
/^Bytecode length:/ && !/^Bytecode length: [0-9]+\r?$/ { torn = 1 }
/^Bytecode length:/ { if (!pend) torn = 1; pend = 0 }
END { if (pend) torn = 1; out = ""; for (i = 1; i <= nv; i++) out = out (out == "" ? "" : ",") ord[i]; print (torn ? "?" : out) }   # first-seen order
'

# two `uniq -c` files -> lines whose counts differ: "before=N after=M  [unit] line"
# shellcheck disable=SC2016
MSDIFF_AWK='
function key(s) { sub(/^ *[0-9]+ /, "", s); return s }
function show(k,   u, l) { u = k; sub(/\t.*/, "", u); l = k; sub(/^[^\t]*\t/, "", l); return (u == "*") ? l : "[" u "] " l }
FILENAME == ARGV[1] { k = key($0); b[k] = $1 + 0; all[k] = 1; next }   # not FNR == NR: an empty first file breaks it
{ k = key($0); a[k] = $1 + 0; all[k] = 1 }
END { for (k in all) if (b[k] + 0 != a[k] + 0) printf "  before=%d after=%d  %s\n", b[k], a[k], show(k) }
'

# --print-bytecode output -> "<count> <bad> <lengths>" for the functions named EXACTLY fn (see the header).
# Two rules count one more bad match, whatever the name: a header found after column 1 of a line (the glued rule, first,
# so it also sees a second header glued onto a column-1 header line), and a "Bytecode length:" line with no header line
# right above it (the orphan rule). Either hides a length from the gate, so neither is ever read as a length.
# Three more follow from the listing state op (1 from a column-1 header to its "Handler Table (size = N)" line): a
# function name that does not close on its own line (V8 prints names raw, so a line break in one can forge a header),
# a header while op is 1, a "Handler Table" line while op is 0. Closed = the line ends ">" in the constant pool, and
# ">]" or ">], <one token>, #<flags>" in an operand: no text satisfies both, so from V8 14.6 on a name printed in
# both places is refused even if its first line looks closed (one in unreachable code is in the pool only).
# shellcheck disable=SC2016
COUNT_AWK='
index(substr($0, 2), "[generated bytecode for function: ") { n++; want = 0; hdr = 1; next }
/^\[generated bytecode for function: / {
  if (op) n++
  op = 1
  s = $0; sub(/^\[generated bytecode for function: /, "", s); sub(/ \(0x.*$/, "", s)
  want = (s == fn); n += want; hdr = 1; next
}
want && /^Bytecode length: [0-9]+$/ && length($3) <= 9 { good++; out = out (out == "" ? "" : ",") ($3 + 0) }
!hdr && /^Bytecode length:/ { n++ }
op && /^ *[0-9]+: 0x[0-9a-f]+ <SharedFunctionInfo/ && !/>$/ { n++ }
op && /\[[0-9]+:0x[0-9a-f]+ <SharedFunctionInfo/ && !/>\](, [^ ]+, #[0-9a-f]+)?$/ { n++ }
/^Handler Table \(size = [0-9]+\)$/ { if (!op) n++; op = 0 }
{ want = 0; hdr = 0 }
END { bad = n - good; print n + 0, bad + 0, (out == "" ? "-" : out) }
'

# --context parse core (L12 G1): ctx_probe and ctx_scan (report and diff mode with --context) and --self-test run it.
# Without --context a run never calls any of it.
# CTX_AWK: --print-bytecode output -> one line per header or line COUNT_AWK counts, in input order (so the line count
# is COUNT_AWK's n). A header named EXACTLY fn whose next line is a length of 1..9 digits opens a record that runs to
# its listing's "Handler Table (size = N)" line (what follows is not read) or, without one, to the next header, glued
# header or orphan length line (or EOF), and prints
#   R <len> <ctx> <nocell> <distinct> <reg> <frame> <star16> <slots>
# or B <code> [detail]. A glued header prints B glued, a length line with no header line right above it B orphan, a
# fn header not followed by its length line B nolen; by COUNT_AWK's listing state, a name not closed on its line prints
# B unclosed, a header inside an open listing B early, a "Handler Table" line with none open B stray. The first code a
# record hits wins: reg-missing / reg-dup /
# reg-bad and frame-missing / frame-dup / frame-bad (Register count, Frame size: once each, 1..9 digits, ahead of the
# first instruction), gap (instruction offsets chain from 0; a line whose source position marker is not one V8
# prints, `<n>` and S>, E>, s> or e>, is not read, so the chain breaks), opcode (the token after the pairs is not
# ^[A-Z][A-Za-z0-9_]*(.Wide|.ExtraWide)?), eval, with, newfnctx (CallRuntime [NewFunctionContext]), twoctx (a second
# CreateFunctionContext*), unlisted <op> (a name holding "context", any case, not in -v ops), nocap-nocell (a NoCell
# store while -v cap is not 1), operand; at the end noins (no instruction line) and trunc (last offset + its bytes
# != len). Columns: ctx = the [n] of CreateFunctionContext[WithCells] [i], [n] (0 without one); nocell = the
# StaCurrentContextSlotNoCell [s] (key 0:s) + StaContextSlotNoCell rX, [s], [d] (key d:s) stores; distinct = its
# keys; star16 = Star rN with N >= 16; slots = the keys in first-seen order joined by ;. show=1 prints nocell and
# distinct (else -), slots=1 (with show=1) the slots (else -). Op names drop .Wide / .ExtraWide; operand text is
# never searched for an op name. -v scan=1: no framing; prints S 1 if any instruction op ends in NoCell, else S 0.
# shellcheck disable=SC2016
CTX_AWK='
function cx_tok(t,   p, q, k, m) {
  if (!match(t, /0x[0-9a-fA-F]+ @ +[0-9]+ : /)) return 0
  if (substr(t, 1, RSTART - 1) !~ /^ *([0-9]+ [SEse]> +)?$/) return 0
  q = substr(t, RSTART, RLENGTH); sub(/^0x[0-9a-fA-F]+ @ +/, "", q); sub(/ : $/, "", q); CO = q + 0
  q = substr(t, RSTART + RLENGTH); m = length(q); CB = 0
  for (k = 0; k < m; k += 3) { if (substr(q, 1, 3) !~ /^[0-9a-f][0-9a-f] $/) break; CB++; q = substr(q, 4) }
  sub(/^ +/, "", q); p = index(q, " ")
  if (p) { CT = substr(q, 1, p - 1); CR = substr(q, p + 1) } else { CT = q; CR = "" }
  if (CB < 1 || CT !~ /^[A-Z][A-Za-z0-9_]*(\.(Wide|ExtraWide))?$/) return 2
  CN = CT; sub(/\.(Wide|ExtraWide)$/, "", CN); return 1
}
function cx_num(k,   v, w) {
  w = k " "; v = substr($0, length(w) + 1)
  if (substr($0, 1, length(w)) != w || v !~ /^[0-9]+$/ || length(v) > 9) return -1
  return v + 0
}
function cx_open() {
  st = 1; cd = ""; ln = 0; ni = 0; nx = 0; rn = 0; rv = 0; fz = 0; fv = 0; nf = 0; cx = 0
  nc = 0; nk = 0; ks = ""; sx = 0; split("", seen)
}
function cx_key(k) {
  nc++
  if (!(k in seen)) { seen[k] = 1; nk++; ks = (nk == 1 ? k : (ks ";" k)) }
}
function cx_close(   a, b) {
  if (st == 1) print "B nolen"
  if (st == 2) {
    if (cd == "" && !rn) cd = "reg-missing"
    if (cd == "" && !fz) cd = "frame-missing"
    if (cd == "" && !ni) cd = "noins"
    if (cd == "" && nx != ln) cd = "trunc"
    a = "- -"; b = "-"
    if (show == 1) { a = nc " " nk; if (slots == 1 && nk) b = ks }
    if (cd != "") print "B " cd
    else print "R " ln " " cx " " a " " rv " " fv " " sx " " b
  }
  st = 0
}
function cx_body(   r, v, lc, cf, h, s, x) {
  if (substr($0, 1, 14) == "Register count") {
    if (rn) { cd = "reg-dup"; return }
    v = cx_num("Register count"); if (v < 0) { cd = "reg-bad" } else { rn = 1; rv = v }
    return
  }
  if (substr($0, 1, 10) == "Frame size") {
    if (fz) { cd = "frame-dup"; return }
    v = cx_num("Frame size"); if (v < 0) { cd = "frame-bad" } else { fz = 1; fv = v }
    return
  }
  r = cx_tok($0)
  if (!r) return
  if (!rn) { cd = "reg-missing"; return }
  if (!fz) { cd = "frame-missing"; return }
  if (CO != nx) { cd = "gap"; return }
  if (r == 2) { cd = "opcode"; return }
  ni++; nx = CO + CB
  cf = (CN == "CreateFunctionContext" || CN == "CreateFunctionContextWithCells")
  if (CN == "CreateEvalContext") { cd = "eval"; return }
  if (CN == "CreateWithContext") { cd = "with"; return }
  if (CN == "CallRuntime" && substr(CR, 1, 20) == "[NewFunctionContext]") { cd = "newfnctx"; return }
  if (cf && nf) { cd = "twoctx"; return }
  lc = tolower(CN)
  if (index(lc, "context") && !(CN in OK)) { cd = "unlisted " CN; return }
  if ((CN == "StaCurrentContextSlotNoCell" || CN == "StaContextSlotNoCell") && cap != 1) { cd = "nocap-nocell"; return }
  if (cf) {
    nf = 1
    if (!match(CR, /, \[[0-9]+\]$/) || substr(CR, 1, RSTART - 1) !~ /^\[[0-9]+(:.*)?\]$/) { cd = "operand"; return }
    v = substr(CR, RSTART + 3, RLENGTH - 4)
    if (length(v) > 9) { cd = "operand"; return }
    cx = v + 0; return
  }
  if (CN == "StaCurrentContextSlotNoCell") {
    if (CR !~ /^\[[0-9]+\]$/ || length(CR) > 11) { cd = "operand"; return }
    cx_key("0:" (substr(CR, 2, length(CR) - 2) + 0)); return
  }
  if (CN == "StaContextSlotNoCell") {
    if (CR !~ /^[^ ,]+, \[[0-9]+\], \[[0-9]+\]$/) { cd = "operand"; return }
    split(CR, h, ", "); s = substr(h[2], 2, length(h[2]) - 2); x = substr(h[3], 2, length(h[3]) - 2)
    if (length(s) > 9 || length(x) > 9) { cd = "operand"; return }
    cx_key((x + 0) ":" (s + 0)); return
  }
  if (CN == "Star" && CR ~ /^r[0-9]+$/ && substr(CR, 2) + 0 >= 16) sx++
}
BEGIN {
  HD = "[generated bytecode" " for function: "; HL = length(HD)
  LT = "Bytecode" " length:"; LL = length(LT); LS = LT " "
  k = split(ops, OL, " "); for (i = 1; i <= k; i++) OK[OL[i]] = 1
}
scan == 1 { if (cx_tok($0) == 1 && CN ~ /NoCell$/) sv = 1; next }
{ tl = substr($0, 2) }
index(tl, HD) { cx_close(); print "B glued"; ah = 1; next }
substr($0, 1, HL) == HD {
  cx_close(); ah = 1; nm = substr($0, HL + 1); p = index(nm, " (0x"); if (p) nm = substr(nm, 1, p - 1)
  if (op) print "B early"
  op = 1
  if (nm == fn) cx_open()
  next
}
op && /^ *[0-9]+: 0x[0-9a-f]+ <SharedFunctionInfo/ && !/>$/ { print "B unclosed" }
op && /\[[0-9]+:0x[0-9a-f]+ <SharedFunctionInfo/ && !/>\](, [^ ]+, #[0-9a-f]+)?$/ { print "B unclosed" }
/^Handler Table \(size = [0-9]+\)$/ { cx_close(); if (!op) print "B stray"; op = 0; ah = 0; next }
st == 1 {
  ah = 0; st = 0; v = substr($0, LL + 2)
  if (substr($0, 1, LL + 1) == LS && v ~ /^[0-9]+$/ && length(v) < 10) { st = 2; ln = v + 0 } else { print "B nolen" }
  next
}
!ah && substr($0, 1, LL) == LT { cx_close(); print "B orphan"; next }
st == 2 && cd == "" { cx_body() }
{ ah = 0 }
END { if (scan == 1) print "S " (sv + 0); else cx_close() }
'

# Context-op lists per censused V8 major (Q-L12-OPSET (a)): the bytecode names of V8's src/interpreter/bytecodes.h
# (BYTECODE_LIST), cited by name, never copied, that hold "context" and were seen on that major: the R0 census
# (.handoff/research/bytecode-context/ci/CAPTURE.md) UNION the L12 T0 census (CreateCatchContext seen on 13.6; the
# eval-lookup and script-context ops) UNION the 2026-12-14 captures (.handoff/bb-u2/evidence/ops: the script-context
# ops with a depth, and a sloppy eval's lookups of a script-scope let), sorted. CreateEvalContext / CreateWithContext
# are never listed (S-5 refuses them first). Only 14.6 / 15.6 have the NoCell store family. Adding a major is a
# capture plus a list edit.
CTX_OPS_12_4="CreateBlockContext CreateCatchContext CreateFunctionContext LdaContextSlot LdaCurrentContextSlot"
CTX_OPS_12_4="$CTX_OPS_12_4 LdaImmutableContextSlot LdaImmutableCurrentContextSlot LdaLookupContextSlot"
CTX_OPS_12_4="$CTX_OPS_12_4 LdaLookupContextSlotInsideTypeof PopContext PushContext StaContextSlot"
CTX_OPS_12_4="$CTX_OPS_12_4 StaCurrentContextSlot StaCurrentScriptContextSlot StaScriptContextSlot"
CTX_OPS_13_6="CreateBlockContext CreateCatchContext CreateFunctionContext LdaContextSlot LdaCurrentContextSlot"
CTX_OPS_13_6="$CTX_OPS_13_6 LdaCurrentScriptContextSlot LdaImmutableContextSlot LdaImmutableCurrentContextSlot"
CTX_OPS_13_6="$CTX_OPS_13_6 LdaLookupContextSlot LdaLookupContextSlotInsideTypeof LdaLookupScriptContextSlot"
CTX_OPS_13_6="$CTX_OPS_13_6 LdaLookupScriptContextSlotInsideTypeof LdaScriptContextSlot PopContext PushContext"
CTX_OPS_13_6="$CTX_OPS_13_6 StaContextSlot StaCurrentContextSlot StaCurrentScriptContextSlot StaScriptContextSlot"
CTX_OPS_14_6="CreateBlockContext CreateCatchContext CreateFunctionContext CreateFunctionContextWithCells LdaContextSlot"
CTX_OPS_14_6="$CTX_OPS_14_6 LdaContextSlotNoCell LdaCurrentContextSlot LdaCurrentContextSlotNoCell"
CTX_OPS_14_6="$CTX_OPS_14_6 LdaImmutableContextSlot LdaImmutableCurrentContextSlot LdaLookupContextSlot"
CTX_OPS_14_6="$CTX_OPS_14_6 LdaLookupContextSlotInsideTypeof LdaLookupContextSlotNoCell"
CTX_OPS_14_6="$CTX_OPS_14_6 LdaLookupContextSlotNoCellInsideTypeof PopContext PushContext StaContextSlot"
CTX_OPS_14_6="$CTX_OPS_14_6 StaContextSlotNoCell StaCurrentContextSlot StaCurrentContextSlotNoCell"
CTX_OPS_15_6="CreateBlockContext CreateCatchContext CreateFunctionContext CreateFunctionContextWithCells LdaContextSlot"
CTX_OPS_15_6="$CTX_OPS_15_6 LdaContextSlotNoCell LdaCurrentContextSlot LdaCurrentContextSlotNoCell"
CTX_OPS_15_6="$CTX_OPS_15_6 LdaImmutableContextSlot LdaImmutableCurrentContextSlot LdaLookupContextSlot"
CTX_OPS_15_6="$CTX_OPS_15_6 LdaLookupContextSlotInsideTypeof LdaLookupContextSlotNoCell"
CTX_OPS_15_6="$CTX_OPS_15_6 LdaLookupContextSlotNoCellInsideTypeof PopContext PushContext StaContextSlot"
CTX_OPS_15_6="$CTX_OPS_15_6 StaContextSlotNoCell StaCurrentContextSlot StaCurrentContextSlotNoCell"

# ctx_resolve SEEN V8FLTAB V8VER (S-10; R-3, Q-L12-ABSENT (a), Q-L12-OPSET (a), C-CAPCENSUS): pure bash, no spawn.
# SEEN: 1 iff the baseline stream held a NoCell op (CTX_AWK -v scan=1), else 0; V8FLTAB: lib/v8flags.sh's V8FL_TAB;
# V8VER: this node's process.versions.v8. Sets CTX_CAP (SEEN, or a function-context-cells row in V8FLTAB; never
# present by default), CTX_SHOW (1: nocell is printed), CTX_OPS (the major's list; an uncensused major gets the newest,
# 15.6), CTX_NOTE (the one head NOTE line, or "") and CTX_BAD (why the inputs cannot be used, or ""; the rest is then
# reset). On 12.4 / 13.6 (no NoCell store in the census) a capability that resolves present is CTX_BAD.
ctx_resolve() {
  local seen="$1" tab="$2" ver="$3" re='^([0-9]{1,4})\.([0-9]{1,4})\.' maj
  local tre=$'^\n[a-z0-9-]+ [a-z0-9_]+\n'   # a first "name type" row, not just any byte after the newline
  local absent="NOTE    NoCell opcode family absent on this node/V8; nocell reads '-' (not 0)"
  CTX_CAP=0; CTX_SHOW=0; CTX_OPS=""; CTX_NOTE=""; CTX_BAD=""
  if [[ "$seen" != 0 && "$seen" != 1 ]]; then CTX_BAD="NoCell seen flag '$seen' is not 0 or 1"; return 0; fi
  if ! [[ "$tab" =~ $tre ]]; then
    CTX_BAD="no V8 flag table (--v8-options rows) to read the capability from"; return 0
  fi
  if ! [[ "$ver" =~ $re ]]; then CTX_BAD="V8 version '$ver' does not start <major>.<minor>."; return 0; fi
  maj="${BASH_REMATCH[1]}.${BASH_REMATCH[2]}"
  if [[ "$seen" == 1 || "$tab" == *$'\n'"function-context-cells "* ]]; then CTX_CAP=1; fi
  case "$maj" in
    12.4) CTX_OPS=$CTX_OPS_12_4 ;;
    13.6) CTX_OPS=$CTX_OPS_13_6 ;;
    14.6) CTX_OPS=$CTX_OPS_14_6 ;;
    15.6) CTX_OPS=$CTX_OPS_15_6 ;;
    *) CTX_OPS=$CTX_OPS_15_6; CTX_NOTE="NOTE    NoCell census not captured for V8 $maj"; return 0 ;;
  esac
  if [[ " $CTX_OPS " == *" StaCurrentContextSlotNoCell "* && " $CTX_OPS " == *" StaContextSlotNoCell "* ]]; then
    CTX_SHOW=$CTX_CAP
  elif [[ $CTX_CAP == 1 ]]; then
    CTX_CAP=0; CTX_OPS=""; CTX_BAD="NoCell capability present on V8 $maj, whose census has no NoCell op"; return 0
  fi
  if [[ $CTX_SHOW != 1 ]]; then CTX_NOTE=$absent; fi
}

# ---------------------------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------------------------
die() { # the report gets the line only from the main shell and only once it has its head (a 0-byte report stays 0 bytes);
  # DIED first: the EXIT trap stays silent (lib/prologue.sh)
  DIED=1
  printf 'bytecode-budget: %s\nVERDICT NO-VERDICT\n' "$*" >&2
  if [[ $BASH_SUBSHELL -eq 0 && -s "${REPORT:-/dev/null}" ]]; then { printf 'bytecode-budget: %s\nVERDICT NO-VERDICT\n' "$*" >>"$REPORT"; } 2>/dev/null || true; fi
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

FN_RE='^[A-Za-z_$][A-Za-z0-9_$]*( [A-Za-z_$][A-Za-z0-9_$]*)?$'
LINE_RE='^0 [0-9]+ [0-9]+ (-|[0-9]+(,[0-9]+)*)$'   # a probe line "<driver exit> <count> <bad> <lengths>" of a clean run
ST_RE='^@ ([0-9]+)( [0-9]+)? ([0-9]+) ([0-9]+)$'   # the probe pipeline's last line: "@ node [tee] tr awk" (tee only with --out)

BASE_NAMES=""; BASE_BAD=""   # base_list: the functions node compiles itself, and why that list could not be read (set before the first probe)

vworst() { local a; for a in NO-VERDICT OVER; do if [[ $1 == "$a" || $2 == "$a" ]]; then echo "$a"; return 0; fi; done; echo "$1"; }

distinct() { printf '%s\n' "$1" | tr ',' '\n' | awk '!seen[$0]++'; }   # "l1,l2,.." -> distinct values, first-seen order
# "l1,l2,.." -> its length multiset as MSDIFF_AWK input ("<count> *<TAB><len>", unit * = none), order-free
lens_ms() { printf '%s\n' "$1" | tr ',' '\n' | awk '{ print "*\t" $0 }' | multiset; }

# judge FN MAX LINE1 .. LINER: LINEk = "<driver exit> <count> <bad> <lengths>" of run k; MAX empty = report mode.
# Sets JV (WITHIN OVER REPORTED NO-VERDICT) and JWHY (the reason).
judge() {
  local fn="$1" max="$2" first="$3" line k rc n bad lens l over=""
  local -a lens_a
  shift 2
  JV=NO-VERDICT; JWHY=""
  k=0
  for line in "$@"; do
    k=$((k + 1)); rc="${line%% *}"
    if [[ "$rc" == *:* ]]; then JWHY="cannot read driver output in run $k (${rc%%:*} exited ${rc#*:})"; return 0; fi
    if [[ "$rc" != 0 ]]; then JWHY="driver exited $rc in run $k"; return 0; fi
  done
  k=0
  for line in "$@"; do
    k=$((k + 1))
    if [[ "$line" != "$first" ]]; then JWHY="null control: run $k differs from run 1 (run $k: ${line#* } | run 1: ${first#* })"; return 0; fi
  done
  if ! [[ "$first" =~ $LINE_RE ]]; then JWHY="unreadable probe result '$first' in run 1"; return 0; fi
  read -r rc n bad lens <<<"$first"
  if [[ "$n" == 0 ]]; then JWHY="no function named '$fn' in run 1 (not compiled: never called / lazy, or no such name)"; return 0; fi
  if [[ "$bad" != 0 ]]; then JWHY="$bad of $n matched header(s) not followed by 'Bytecode length: N' in run 1 (unknown format)"; return 0; fi
  if [[ -n "$BASE_BAD" ]]; then JWHY="cannot list the functions node compiles itself ($BASE_BAD): its lengths cannot be told from the driver's"; return 0; fi
  if [[ "$BASE_NAMES" == *$'\n'"$fn"$'\n'* ]]; then JWHY="node itself compiles a function named '$fn' in a process that only prints: its lengths cannot be told from the driver's (rename the function)"; return 0; fi
  if [[ -z "$max" ]]; then JV=REPORTED; JWHY="$n match(es), not gated"; return 0; fi
  IFS=, read -r -a lens_a <<<"$lens"
  for l in "${lens_a[@]}"; do if (( l > max )); then over="$over $l"; fi; done
  if [[ -n "$over" ]]; then JV=OVER; JWHY="length(s)$over > max $max"; else JV=WITHIN; JWHY="every length <= max $max"; fi
}

# over_limits LEN: the limits LEN is outside of (lib/v8limits.sh values; operators as inlining-budget-diff's cross())
over_limits() {
  local l=$1 o=""
  (( l <= TF_SMALL )) || o="$o, TurboFan small (<=$TF_SMALL)"
  (( l <= TF_SMALL_HN )) || o="$o, TurboFan small where a HeapNumber may cross the call (<=$TF_SMALL_HN)"
  (( l <= TF_ONE )) || o="$o, TurboFan single-inline (<=$TF_ONE)"
  (( l < MG_EAGER )) || o="$o, Maglev eager (greedy small) (<$MG_EAGER)"
  (( l <= MG_SMALL )) || o="$o, Maglev small (<=$MG_SMALL)"
  (( l < MG_ONE )) || o="$o, Maglev single-inline (<$MG_ONE)"
  if [[ -z "$o" ]]; then echo "within every limit"; else echo "over ${o#, }"; fi
}

CTX_ST_RE='^@ ([0-9]+) ([0-9]+)$'   # ctx_probe's last line: "@ <tr exit> <awk exit>"
# one good CTX_AWK record: R <len> <ctx> <nocell> <distinct> <reg> <frame> <star16> <slots>
CTX_REC_RE='^R [0-9]+ [0-9]+ ([0-9]+ [0-9]+|- -) [0-9]+ [0-9]+ [0-9]+ (-|[0-9]+:[0-9]+(;[0-9]+:[0-9]+)*)$'

# ctx_why CODE [DETAIL]: the English text of a CTX_AWK `B <code> [detail]` record
ctx_why() {
  case "$1" in
    glued) echo "a bytecode header after column 1 of a line" ;;
    orphan) echo "a 'Bytecode length:' line with no header line right above it" ;;
    nolen) echo "a header not followed by 'Bytecode length: N'" ;;
    unclosed) echo "a function name that does not close on its line" ;;
    early) echo "a header ahead of the 'Handler Table' line of the listing above it" ;;
    stray) echo "a 'Handler Table' line with no listing open" ;;
    reg-missing) echo "no 'Register count' line ahead of the first instruction" ;;
    reg-dup) echo "a second 'Register count' line" ;;
    reg-bad) echo "an unreadable 'Register count' line" ;;
    frame-missing) echo "no 'Frame size' line ahead of the first instruction" ;;
    frame-dup) echo "a second 'Frame size' line" ;;
    frame-bad) echo "an unreadable 'Frame size' line" ;;
    gap) echo "instruction offsets do not chain (a line is missing or torn)" ;;
    opcode) echo "an instruction line with no readable opcode" ;;
    eval) echo "it creates an eval context (CreateEvalContext)" ;;
    with) echo "it creates a with context (CreateWithContext)" ;;
    newfnctx) echo "it creates its context in a runtime call (CallRuntime [NewFunctionContext])" ;;
    twoctx) echo "a second CreateFunctionContext in one body" ;;
    unlisted) echo "context opcode ${2:-} is not in the census list" ;;
    nocap-nocell) echo "a NoCell store on a node without the NoCell capability" ;;
    operand) echo "an unreadable context operand" ;;
    noins) echo "no instruction line" ;;
    trunc) echo "the instructions do not add up to its bytecode length" ;;
    *) echo "unknown record code '$1'" ;;
  esac
}

# ctx_judge LINE1 CTX1 .. CTXR: LINE1 = judge()'s probe line of run 1, CTXk = PROBE_CTX of run k. Sets CTX_WHY: "" =
# every run's parse ended clean, the runs agree and run 1 has one good record per counted match; else the first reason
# why not. Pure bash; JV / JWHY are not touched.
ctx_judge() {
  local n lens c c1="" r st ca ct k=0 m=0 ls="" len nc code det
  CTX_WHY="context records not judged"
  read -r _ n _ lens <<<"$1"; shift
  for c in "$@"; do
    k=$((k + 1)); st=${c##*$'\n'}
    if ! [[ "$st" =~ $CTX_ST_RE ]]; then
      CTX_WHY="cannot read the context parse's exit status in run $k (got '$st')"; return 0
    fi
    ct=${BASH_REMATCH[1]}; ca=${BASH_REMATCH[2]}
    if [[ $ca != 0 ]]; then CTX_WHY="cannot read driver output in run $k (awk exited $ca)"; return 0; fi
    if [[ $ct != 0 ]]; then CTX_WHY="cannot read driver output in run $k (tr exited $ct)"; return 0; fi
  done
  k=0
  for c in "$@"; do
    k=$((k + 1))
    if [[ "$c" == *$'\n'* ]]; then c=${c%$'\n'*}; else c=""; fi   # the records without the exit line; "" = no record
    if [[ $k == 1 ]]; then c1=$c; fi
    if [[ "$c" != "$c1" ]]; then
      c=${c//$'\n'/, }; c1=${c1//$'\n'/, }
      CTX_WHY="null control: run $k differs from run 1 (run $k: ${c:-none} | run 1: ${c1:-none})"; return 0
    fi
  done
  if [[ -n "$c1" ]]; then
    while IFS= read -r r; do
      m=$((m + 1))
      if [[ "$r" == "B "* ]]; then
        read -r _ code det <<<"$r"
        CTX_WHY="match $m in run 1: $(ctx_why "$code" "$det")"; return 0
      fi
    done <<<"$c1"
  fi
  if [[ $m != "$n" ]]; then CTX_WHY="$m record(s) for $n match(es) in run 1"; return 0; fi
  while IFS= read -r r; do
    if ! [[ "$r" =~ $CTX_REC_RE ]]; then CTX_WHY="unreadable record '$r' in run 1"; return 0; fi
    read -r _ len _ <<<"$r"; ls="$ls${ls:+,}$len"
  done <<<"$c1"
  if [[ "$ls" != "$lens" ]]; then
    CTX_WHY="record lengths $ls differ from the counted lengths $lens in run 1"; return 0
  fi
  m=0
  while read -r _ _ _ nc _; do
    m=$((m + 1))
    if [[ $CTX_SHOW == 1 && "$nc" == - || $CTX_SHOW != 1 && "$nc" != - ]]; then
      r="not read"; if [[ $CTX_SHOW == 1 ]]; then r="read"; fi
      CTX_WHY="record nocell '$nc' does not fit this run (nocell is $r here)"; return 0
    fi
  done <<<"$c1"
  if [[ $m == "$n" ]]; then CTX_WHY=""; fi
}

# ctx_lines FN SIDE CTX1: one line per record of run 1 (ctx_judge found them good). SIDE is put in front of len= as is
# ("" in report mode, "before " / "after  " in diff mode)
ctx_lines() {
  local fn="$1" side="$2" c="${3%$'\n'*}" t i=0 n=0 len ctx nc dist reg frame star slots
  while IFS= read -r t; do n=$((n + 1)); done <<<"$c"
  while read -r _ len ctx nc dist reg frame star slots; do
    i=$((i + 1)); t="nocell=$nc"
    if [[ "$nc" != - ]]; then t="$t(distinct=$dist)"; fi
    t="  ${fn}[$i/$n] ${side}len=$len ctx=$ctx $t reg=$reg frame=$frame star16=$star"
    if [[ $SLOTS == 1 ]]; then t="$t slots=$slots"; fi
    say "$t"
  done <<<"$c"
  [[ $n != 0 && $i == "$n" ]] || exit 1
}

# ctx_report FN: report mode, after judge(): the context lines of a REPORTED fn, or JV / JWHY = NO-VERDICT with the
# context reason. A fn judge() already refused keeps its reason
ctx_report() {
  if [[ $JV == NO-VERDICT ]]; then return 0; fi
  ctx_judge "${RL[0]}" "${RC[@]}"
  if [[ -n "$CTX_WHY" ]]; then JV=NO-VERDICT; JWHY="context: $CTX_WHY"; return 0; fi
  ctx_lines "$1" "" "${RC[0]}"
}

# ctx_sides FN: diff mode with --context, after judge() of both sides. Per side that judge() did not refuse: its context
# lines, or NO-VERDICT with the context reason. VB WB VA WA are diff_fn's locals (dynamic scope)
ctx_sides() {
  if [[ $VB != NO-VERDICT ]]; then
    ctx_judge "${RB[0]}" "${CB[@]}"
    if [[ -n "$CTX_WHY" ]]; then VB=NO-VERDICT; WB="context: $CTX_WHY"; else ctx_lines "$1" "before " "${CB[0]}"; fi
  fi
  if [[ $VA != NO-VERDICT ]]; then
    ctx_judge "${RA[0]}" "${CA[@]}"
    if [[ -n "$CTX_WHY" ]]; then VA=NO-VERDICT; WA="context: $CTX_WHY"; else ctx_lines "$1" "after  " "${CA[0]}"; fi
  fi
}
# ctx_keys CTX1: the records of run 1 as a multiset of "*<TAB><len> ctx=<c> nocell=<n> reg=<r>" (MSDIFF_AWK input)
ctx_keys() { printf '%s\n' "${1%$'\n'*}" | awk '{ print "*\t" $2 " ctx=" $3 " nocell=" $4 " reg=" $6 }' | multiset; }
# ctx_col K CTX1: field K of every record of run 1, ascending, comma-joined
ctx_col() {
  printf '%s\n' "${2%$'\n'*}" | awk -v k="$1" '{ print $k }' | sort -n |
    awk '{ printf "%s%s", (NR > 1 ? "," : ""), $0 }'
}
# ctx_cmp FN: diff mode with --context, both sides good: compares the two ctx_keys multisets, prints the verdict line
# (and the rows of a DIFF), sets FV. A step that fails or yields nothing ends the tool (exit 2): no SAME, no bare DIFF
ctx_cmp() {
  local fn="$1" kb ka rows c b a ch=""
  kb=$(ctx_keys "${CB[0]}"); ka=$(ctx_keys "${CA[0]}")
  [[ -n "$kb" && -n "$ka" ]] || exit 1
  if [[ "$kb" == "$ka" ]]; then
    FV=SAME
    if [[ $CTX_SHOW == 1 ]]; then say "  $fn: SAME -- identical (len, ctx, nocell, reg) multiset"
    else say "  $fn: SAME -- identical (len, ctx, reg) multiset (nocell -: not read)"; fi
    return 0
  fi
  for c in len:2 ctx:3 nocell:4 reg:6; do
    if [[ $c == nocell:4 && $CTX_SHOW != 1 ]]; then continue; fi
    b=$(ctx_col "${c#*:}" "${CB[0]}"); a=$(ctx_col "${c#*:}" "${CA[0]}")
    [[ -n "$b" && -n "$a" ]] || exit 1
    if [[ "$b" != "$a" ]]; then ch="$ch${ch:+,}${c%%:*}($b->$a)"; fi
  done
  if [[ -z "$ch" ]]; then ch="pairing (every column's multiset is equal; the tuples differ)"; fi
  rows=$(awk "$MSDIFF_AWK" <(printf '%s\n' "$kb") <(printf '%s\n' "$ka") | sort -k 3,3n | sed 's/^/  /')
  [[ -n "$rows" ]] || exit 1
  FV=DIFF; say "  $fn: DIFF -- changed: $ch"
  say "$rows"
}

# diff_fn FN: one fn of diff mode, from RB[@] / RA[@] (the before / after probe lines, run k at index k-1; with
# --context also CB[@] / CA[@], their PROBE_CTX): judge() each side, then compare the run-1 length multisets (with
# --context: ctx_sides, ctx_cmp). Prints the fn's lines, sets FV (SAME DIFF NO-VERDICT) and folds it into VERDICT with
# worst(). The diff branch and --self-test both run it (one code path).
diff_fn() {
  local fn="$1" VB VA WB WA LB LA LS MSB MSA n l
  judge "$fn" "" "${RB[@]}"; VB=$JV; WB=$JWHY
  judge "$fn" "" "${RA[@]}"; VA=$JV; WA=$JWHY
  LB=-; LA=-
  if [[ "${RB[0]}" =~ $LINE_RE ]]; then read -r _ n _ LB <<<"${RB[0]}"; say "  $fn: before $n match(es): $LB"; fi
  if [[ "${RA[0]}" =~ $LINE_RE ]]; then read -r _ n _ LA <<<"${RA[0]}"; say "  $fn: after  $n match(es): $LA"; fi
  LS="$LB,$LA"; LS="${LS//-/}"; LS="${LS#,}"; LS="${LS%,}"
  if [[ -n "$LS" ]]; then
    while IFS= read -r l; do say "    $l bytes: $(over_limits "$l")"; done < <(distinct "$LS")
  fi
  if [[ $CONTEXT == 1 ]]; then ctx_sides "$fn"; fi
  if [[ $VB == NO-VERDICT || $VA == NO-VERDICT ]]; then
    FV=NO-VERDICT
    if [[ $VB == NO-VERDICT ]]; then say "  $fn: NO-VERDICT -- before: $WB"; fi
    if [[ $VA == NO-VERDICT ]]; then say "  $fn: NO-VERDICT -- after: $WA"; fi
  elif [[ $CONTEXT == 1 ]]; then
    ctx_cmp "$fn"
  else
    MSB=$(lens_ms "$LB"); MSA=$(lens_ms "$LA")
    if [[ "$MSB" == "$MSA" ]]; then
      FV=SAME; say "  $fn: SAME -- identical length multiset ($LB | $LA)"
    else
      FV=DIFF; say "  $fn: DIFF -- length multiset differs (before $LB | after $LA)"
      while IFS= read -r l; do say "  $l"; done < <(awk "$MSDIFF_AWK" <(printf '%s\n' "$MSB") <(printf '%s\n' "$MSA") | sort -k3,3n)
    fi
  fi
  VERDICT=$(worst "$VERDICT" "$FV")
}

# ---------------------------------------------------------------------------------------------
# --self-test: canned text through the same awk / judge code, then this script with a fake node
# ---------------------------------------------------------------------------------------------
self_test() {
  local d; d=$(mktemp -d)
  local fails=0 oks=0 REPORT=/dev/null
  check() { if [[ "$2" == "$3" ]]; then oks=$((oks + 1)); echo "ok   $1"; else echo "FAIL $1"; echo "     want: $3"; echo "     got:  $2"; fails=$((fails + 1)); fi; }
  hdr() { printf '[generated bytecode for function: %s (0x%s <SharedFunctionInfo %s>)]\n' "$1" "$2" "$1"; }
  ht() { echo 'Handler Table (size = 0)'; }   # the line that ends a listing
  { hdr add 0a1b2c3d4e5f; printf '%s\n' 'Bytecode length: 6' 'Parameter count 3'; } >"$d/add"
  check "count: one header -> count 1, bad 0, its length" "$(awk -v fn=add "$COUNT_AWK" "$d/add")" "1 0 6"
  { hdr read.set 1; echo 'Bytecode length: 285'; ht; hdr reader 2; echo 'Bytecode length: 40'; ht
    hdr read 3; echo 'Bytecode length: 106'; ht; hdr rea 4; echo 'Bytecode length: 9'; } >"$d/names"
  check "count: exact name (read never matches read.set, reader; rea never matches read)" \
    "$(awk -v fn=read "$COUNT_AWK" "$d/names")|$(awk -v fn=rea "$COUNT_AWK" "$d/names")" "1 0 106|1 0 9"
  { hdr f 1; echo 'Bytecode length: 106'; ht; hdr f 2; echo 'Bytecode length: 35'; ht
    hdr g 5; echo 'Bytecode length: 7'; ht; hdr f 3; echo 'Bytecode length: 210'; ht
    hdr f 4; echo 'Bytecode length: 106'; ht
    hdr f 6; ht; hdr g 7; echo 'Bytecode length: 7'; ht; hdr f 8; } >"$d/dups"
  check "count: same-name functions keep every length in input order (duplicates kept)" \
    "$(awk -v fn=f "$COUNT_AWK" "$d/dups")" "6 2 106,35,210,106"
  { hdr f 1; echo 'Parameter count 3'; ht; hdr f 2; echo 'Bytecode length: 6'; ht; hdr f 3; } >"$d/bad"
  check "count: a matched header not followed by 'Bytecode length: N' is counted bad (also at EOF)" \
    "$(awk -v fn=f "$COUNT_AWK" "$d/bad")" "3 2 6"
  { hdr f 1; echo 'Bytecode length: 999999999'; ht; hdr f 2; echo 'Bytecode length: 1000000000'; ht
    hdr f 3; echo 'Bytecode length: 9007199254740993'; ht; hdr f 4; echo 'Bytecode length: 0000000006'; } >"$d/cap"
  check "count: a length has 1..9 digits (999999999 is one; 10+ digits, leading zeros included, count bad)" "$(awk -v fn=f "$COUNT_AWK" "$d/cap")" "4 3 999999999"
  { printf '[generated bytecode for function:  (0x1 <SharedFunctionInfo>)]\n'; echo 'Bytecode length: 400'; ht
    hdr 'get value' 2; echo 'Bytecode length: 8'; } >"$d/anon"
  check "count: getter name with a space, anonymous (empty) name" \
    "$(awk -v fn='get value' "$COUNT_AWK" "$d/anon")|$(awk -v fn= "$COUNT_AWK" "$d/anon")" "1 0 8|1 0 400"
  check "count: no match -> 0 0 -" "$(awk -v fn=nosuch "$COUNT_AWK" "$d/dups")|$(awk -v fn=x "$COUNT_AWK" /dev/null)" "0 0 -|0 0 -"
  { printf 'step '; hdr f 1; echo 'Bytecode length: 500'; } >"$d/glued"
  check "count: a header glued after column 1 counts bad, its length is never read" "$(awk -v fn=f "$COUNT_AWK" "$d/glued")" "1 1 -"
  { printf '[generated bytecode for function: f (0x1 <SharedFunctionInfo f>)]\r'; hdr g 2; echo 'Bytecode length: 6'; } >"$d/gluedcr"
  check "count: a second header glued onto a column-1 header line counts bad, its length is never read" "$(awk -v fn=f "$COUNT_AWK" "$d/gluedcr")" "1 1 -"
  { hdr f 1; echo 'Bytecode length: 6'; echo x; echo 'Bytecode length: 1083'; } >"$d/orphan"
  check "count: a length line with no header line right above it counts bad" "$(awk -v fn=f "$COUNT_AWK" "$d/orphan")" "2 1 6"
  printf '%s\n' '  --max-inlined-bytecode-size-small (x)' '  --unrelated-flag (x)' '        type: int  default: 999' \
    '  --max-inlined-bytecode-size (x)' '        type: int  default: 460' >"$d/limreset"
  check "limits: another flag's header ends a limit header that had no default" "$(awk "$LIMITS_AWK" "$d/limreset" | tr '\n' ' ')" "max-inlined-bytecode-size=460 "
  sed -e 's/0x\([0-9a-f]*\)/0x7ff\1abc/' "$d/dups" >"$d/dups2"
  judge f 999 "0 $(awk -v fn=f "$COUNT_AWK" "$d/dups")" "0 $(awk -v fn=f "$COUNT_AWK" "$d/dups2")"
  check "null control: captures differing only in 0x addresses compare SAME (past the null control)" \
    "$(cmp -s "$d/dups" "$d/dups2" && echo raw-same || echo raw-differs)|$JV|${JWHY%% (*}" \
    "raw-differs|NO-VERDICT|2 of 6 matched header(s) not followed by 'Bytecode length: N' in run 1"
  judge f 999 "0 1 0 6" "0 1 0 7"
  check "null control: run 2 with a changed length -> NO-VERDICT" "$JV|${JWHY%% (*}" "NO-VERDICT|null control: run 2 differs from run 1"
  judge f 999 "0 1 0 6" "0 1 0 6" "0 1 0 7" "0 1 0 6"
  check "null control: run 3 with a changed length, runs 1 2 4 equal -> NO-VERDICT naming run 3" "$JV|$JWHY" "NO-VERDICT|null control: run 3 differs from run 1 (run 3: 1 0 7 | run 1: 1 0 6)"
  judge f 6 "0 1 0 6" "0 1 0 6"
  check "gate: a length equal to the max is WITHIN (> not >=)" "$JV|$JWHY" "WITHIN|every length <= max 6"
  judge f 18 "0 2 0 6,19" "0 2 0 6,19" "0 2 0 6,19"
  check "gate: every same-name match is gated (6,19 vs 18 -> OVER)" "$JV|$JWHY" "OVER|length(s) 19 > max 18"
  judge lazy 100 "0 0 0 -" "0 0 0 -"
  check "judge: no match -> NO-VERDICT naming the fn" "$JV|$JWHY" \
    "NO-VERDICT|no function named 'lazy' in run 1 (not compiled: never called / lazy, or no such name)"
  judge f 100 "0 2 1 6" "0 2 1 6"
  check "judge: a bad header -> NO-VERDICT" "$JV|${JWHY%% (*}" "NO-VERDICT|1 of 2 matched header(s) not followed by 'Bytecode length: N' in run 1"
  judge f 100 "0 1 0 6" "3 0 0 -"
  check "judge: a driver exit != 0 in any run -> NO-VERDICT" "$JV|$JWHY" "NO-VERDICT|driver exited 3 in run 2"
  judge f "" "0 4 0 6,5,6,6" "0 4 0 6,5,6,6"
  check "judge: report mode (no max) -> REPORTED" "$JV|$JWHY" "REPORTED|4 match(es), not gated"
  check "worst: NO-VERDICT > OVER > WITHIN (either order)" \
    "$(vworst OVER NO-VERDICT) $(vworst NO-VERDICT OVER) $(vworst WITHIN OVER) $(vworst WITHIN WITHIN) $(vworst REPORTED NO-VERDICT)" \
    "NO-VERDICT NO-VERDICT OVER WITHIN NO-VERDICT"
  local x got=""
  for x in add '$x' _y 'get value' Store.read a.b 'get  value' 1x '' 'a b c' 'a-b'; do
    if [[ "$x" =~ $FN_RE ]]; then got="$got+"; else got="$got-"; fi
  done
  check "fn names: add \$x _y 'get value' accepted; Store.read a.b 'get  value' 1x '' 'a b c' a-b refused" "$got" "++++-------"
  local TF_SMALL=30 TF_SMALL_HN=75 TF_ONE=460 MG_EAGER=30 MG_SMALL=27 MG_ONE=100
  check "crossings: lib limits with cross() operators (TF <=, Maglev eager / single <, small <=)" \
    "$(over_limits 27)|$(over_limits 30)|$(over_limits 100)|$(over_limits 461)" \
    "within every limit|over Maglev eager (greedy small) (<30), Maglev small (<=27)|over TurboFan small (<=30), TurboFan small where a HeapNumber may cross the call (<=75), Maglev eager (greedy small) (<30), Maglev small (<=27), Maglev single-inline (<100)|over TurboFan small (<=30), TurboFan small where a HeapNumber may cross the call (<=75), TurboFan single-inline (<=460), Maglev eager (greedy small) (<30), Maglev small (<=27), Maglev single-inline (<100)"

  # --- diff mode, canned probe lines through diff_fn (the diff branch's judge / multiset / worst code) ---
  local VERDICT FV; local -a RB RA
  dj() { IFS=';' read -r -a RB <<<"$2"; IFS=';' read -r -a RA <<<"$3"; diff_fn "$1" >"$d/dj.out"; }   # FN "B1;B2" "A1;A2"
  djhas() { grep -c -F -x -e "$1" "$d/dj.out" || true; }
  VERDICT=SAME; dj dup "0 2 0 6,19;0 2 0 6,19" "0 2 0 19,6;0 2 0 19,6"
  check "diff: a length multiset is order-free (6,19 | 19,6 -> SAME)" \
    "$FV|$VERDICT|$(djhas '  dup: SAME -- identical length multiset (6,19 | 19,6)')" "SAME|SAME|1"
  VERDICT=SAME; dj f "0 1 0 6;0 1 0 6" "0 2 0 6,6;0 2 0 6,6"
  check "diff: a length multiset counts duplicates (6 | 6,6 -> DIFF, before=1 after=2)" \
    "$FV|$VERDICT|$(djhas '    before=1 after=2  6')" "DIFF|DIFF|1"
  VERDICT=SAME; dj f "0 1 0 6;0 1 0 6" "0 0 0 -;0 0 0 -"
  check "diff: each side is judged (after count 0 -> NO-VERDICT naming after)" \
    "$FV|$VERDICT|$(djhas "  f: NO-VERDICT -- after: no function named 'f' in run 1 (not compiled: never called / lazy, or no such name)")|$(grep -c -e ' -- before: ' "$d/dj.out" || true)" \
    "NO-VERDICT|NO-VERDICT|1|0"
  VERDICT=SAME; dj f "0 1 0 6;0 1 0 6" "0 1 0 6;0 1 0 7"
  check "diff: each side keeps its null control (after run 2 6 -> 7 -> NO-VERDICT naming after)" \
    "$FV|$VERDICT|$(djhas '  f: NO-VERDICT -- after: null control: run 2 differs from run 1 (run 2: 1 0 7 | run 1: 1 0 6)')|$(grep -c -e ' -- before: ' "$d/dj.out" || true)" \
    "NO-VERDICT|NO-VERDICT|1|0"
  VERDICT=SAME; dj f "0 1 0 6;0 1 0 7" "0 1 0 6;0 1 0 6"
  check "diff: each side keeps its null control (before run 2 6 -> 7 -> NO-VERDICT naming before)" \
    "$FV|$VERDICT|$(djhas '  f: NO-VERDICT -- before: null control: run 2 differs from run 1 (run 2: 1 0 7 | run 1: 1 0 6)')|$(grep -c -e ' -- after: ' "$d/dj.out" || true)" \
    "NO-VERDICT|NO-VERDICT|1|0"
  VERDICT=SAME; got=""
  for x in mid lazy - lazy mid; do
    case "$x" in
      -) VERDICT=SAME; got="$got |" ;;
      mid) dj mid "0 1 0 211;0 1 0 211" "0 1 0 212;0 1 0 212"; got="$got $FV>$VERDICT" ;;
      lazy) dj lazy "0 0 0 -;0 0 0 -" "0 0 0 -;0 0 0 -"; got="$got $FV>$VERDICT" ;;
    esac
  done
  check "diff: worst() over fns, NO-VERDICT > DIFF > SAME (mid DIFF + lazy NO-VERDICT -> NO-VERDICT, either order)" \
    "$got" " DIFF>DIFF NO-VERDICT>NO-VERDICT | NO-VERDICT>NO-VERDICT DIFF>NO-VERDICT"

  # --- this script end to end, with a fake node (logs argv, exits 7 if NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE
  # or NODE_REDIRECT_WARNINGS reached it, prints a version, cats a capture per filter) ---
  local fk="$d/fk" drv="$d/drv/driver.mjs" rc out
  mkdir -p "$fk" "$d/drv" "$d/tmp" "$d/cwd"; : >"$drv"
  printf '%s\n' '#!/bin/sh' 'd=$(dirname "$0")' 'printf "%s\n" "$*" >>"$d/log"' \
    'if [ -n "${NODE_OPTIONS+x}${NODE_V8_COVERAGE+x}${NODE_COMPILE_CACHE+x}${NODE_REDIRECT_WARNINGS+x}" ]; then echo "a NODE_* env var leaked"; exit 7; fi' \
    'case "$1" in --version) echo "${FAKE_VER:-v26.8.2}"; exit 0 ;; --v8-options) printf "%s\n" "  --max-inlined-bytecode-size (maximum size of bytecode for a single inlining)" "        type: int" "  --reserve-inline-budget-scale-factor (scale factor of bytecode size used to calculate the inlining budget)" "        type: float" "  --expose-gc (expose gc extension)" "        type: bool"; exit 0 ;; esac' \
    'f=""; for a; do case "$a" in --print-bytecode-filter=*) f="${a#--print-bytecode-filter=}" ;; esac; done' \
    'n=$(( $(cat "$d/$f.n" 2>/dev/null || echo 0) + 1 )); echo "$n" >"$d/$f.n"' \
    'src="$d/$f.txt"; [ -f "$d/$f.$n.txt" ] && src="$d/$f.$n.txt"' \
    '[ -f "./$f.txt" ] && src="./$f.txt"' \
    '[ -f "$src" ] && sed "s/(0x/(0x$n/" "$src"' 'exit "${FAKE_RC:-0}"' >"$fk/node"
  chmod +x "$fk/node"
  cp "$d/add" "$fk/add.txt"; : >"$fk/lazy.txt"
  { hdr __base 1; echo 'Bytecode length: 1'; } >"$fk/*.txt"   # the baseline spawn (filter '*'): one name, not a fn any row asks for
  { hdr mid 1; echo 'Bytecode length: 211'; } >"$fk/mid.txt"
  { hdr dup 1; echo 'Bytecode length: 6'; ht; hdr dup 2; echo 'Bytecode length: 19'; } >"$fk/dup.txt"
  { hdr read 1; echo 'Bytecode length: 6'; ht; hdr read 2; echo 'Bytecode length: 5'; ht
    hdr read 3; echo 'Bytecode length: 6'; ht; hdr read 4; echo 'Bytecode length: 6'; } >"$fk/read.txt"
  spawn() { # ENV|- args... -> "rc|VERDICT line|node spawns"; output in $d/sp.out
    local -a e=()
    [[ "$1" == - ]] || e=("$1")
    shift
    rm -f "$fk"/*.n; : >"$fk/log"
    (cd "$d/cwd" && env ${e[@]+"${e[@]}"} TMPDIR="$d/tmp" "$BASH" "$SELF" --node "$fk/node" "$@") >"$d/sp.out" 2>&1 && rc=0 || rc=$?
    printf '%s|%s|%s' "$rc" "$(grep '^VERDICT ' "$d/sp.out" || true)" "$(wc -l <"$fk/log" | tr -d ' ')"
  }
  has() { grep -c -e "$1" "$d/sp.out" || true; }
  check "gate (fake node): 3 fns within -> exit 0; 10 spawns (--version, 2 x --v8-options: the --v8-flags allowlist, then the limits, the baseline, 3 fns x 2 runs)" \
    "$(spawn - --max add=6,mid=211,dup=19 --node-version v26.8.2 "$drv")" "0|VERDICT WITHIN|10"
  check "without --out no file is left on disk: the baseline and probe temp files are removed (cwd and TMPDIR stay empty)" \
    "$(find "$d/tmp" "$d/cwd" -mindepth 1 | wc -l | tr -d ' ')" 0
  check "gate (fake node): over -> exit 1 OVER (FINAL=1 keeps the planned exit), reason names fn" \
    "$(spawn - --max mid=210 --node-version v26.8.2 "$drv")|$(has '^  mid: OVER -- length(s) 211 > max 210$')" "1|VERDICT OVER|6|1"
  check "gate (fake node): every same-name function is gated (dup 6,19 vs 18 -> OVER)" \
    "$(spawn - --max dup=18 --node-version v26.8.2 "$drv")" "1|VERDICT OVER|6"
  check "gate (fake node): node version mismatch -> exit 2 before any probe (2 spawns: --version, --v8-options), reason names fn" \
    "$(spawn FAKE_VER=v26.8.1 --max mid=1 --node-version v26.8.2 "$drv")|$(has '^  mid: NO-VERDICT -- node version mismatch: ')" \
    "2|VERDICT NO-VERDICT|2|1"
  check "fn regex: a qualified name (Store.read) exits 2 with 0 spawns" \
    "$(spawn - --max Store.read=1 --node-version v26.8.2 "$drv")" "2|VERDICT NO-VERDICT|0"
  check "report mode (fake node): exit 0 REPORTED; read = 4 matches in input order" \
    "$(spawn - --fn read,dup "$drv")|$(has '^  read: 4 match(es): 6,5,6,6$')" "0|VERDICT REPORTED|8|1"
  check "lazy (no match) -> exit 2 NO-VERDICT, reason names fn" \
    "$(spawn - --max lazy=100 --node-version v26.8.2 "$drv")|$(has "^  lazy: NO-VERDICT -- no function named 'lazy' in run 1")" \
    "2|VERDICT NO-VERDICT|6|1"
  check "driver exit 1 -> exit 2 NO-VERDICT (never OVER)" \
    "$(spawn FAKE_RC=1 --max mid=1 --node-version v26.8.2 "$drv")|$(has '^  mid: NO-VERDICT -- driver exited 1 in run 1$')" \
    "2|VERDICT NO-VERDICT|6|1"
  { hdr mid 1; echo 'Bytecode length: 212'; } >"$fk/mid.2.txt"
  check "null control (fake node): run 2 prints another length -> exit 2 NO-VERDICT" \
    "$(spawn - --max mid=211 --node-version v26.8.2 "$drv")|$(has '^  mid: NO-VERDICT -- null control: run 2 differs from run 1')" \
    "2|VERDICT NO-VERDICT|6|1"
  rm -f "$fk/mid.2.txt"
  check "--out: report.txt + raw/ with one raw file per fn per run, 0x addresses kept raw" \
    "$(spawn - --out "$d/o" --max add=6,mid=211,dup=19 --node-version v26.8.2 "$drv")|$(grep -c '^VERDICT WITHIN$' "$d/o/report.txt" || true)|$(find "$d/o/raw" -type f | wc -l | tr -d ' ')|$(cat "$d/o/raw/dup.2.txt" | grep -c '(0x21 ' || true)" \
    "0|VERDICT WITHIN|10|1|6|1"
  got=""
  for x in '--fn add,add' '--runs 1 --fn add' '--runs 21 --fn add' '--fn add --max add=1 --node-version v26.8.2' \
    '--fn add --v8-flags --print_bytecode' '--fn add --v8-flags x.js' '--max add=1' '--max add=x --node-version v26.8.2' \
    '--max add=1 --node-version 26.8.2' '--fn add --nod-version v26.8.2' '--fn add'; do
    # shellcheck disable=SC2086
    out=$(spawn - $x "$drv"); got="$got${out%%|*}:${out##*|} "
  done
  out=$(spawn - --fn add); got="$got${out%%|*}:${out##*|} "
  out=$(spawn - --fn add "$drv" "$drv"); got="$got${out%%|*}:${out##*|}"
  check "refused before any spawn (exit 2, 0 spawns): repeated fn, runs 1 / 21, --fn with --max, *print-bytecode* / non-flag v8 flag, no --node-version, bad N, bad version, unknown option; then a valid --fn add runs; no DRIVER, two DRIVERs" \
    "$got" "2:0 2:0 2:0 2:0 2:0 2:0 2:0 2:0 2:0 2:0 0:6 2:0 2:0"

  # --- diff mode end to end: the fake node cats <fn>.txt beside the driver (cwd) when there, so the sides differ ---
  local drva="$d/drva/driver.mjs"
  mkdir -p "$d/drva"; : >"$drva"
  { hdr mid 1; echo 'Bytecode length: 212'; } >"$d/drva/mid.txt"
  { hdr dup 1; echo 'Bytecode length: 19'; ht; hdr dup 2; echo 'Bytecode length: 6'; } >"$d/drva/dup.txt"
  { hdr add 1; echo 'Bytecode length: 6'; ht; hdr add 2; echo 'Bytecode length: 6'; } >"$d/drva/add.txt"
  : >"$d/drva/read.txt"
  check "diff (fake node): one DRIVER on both sides -> exit 0 SAME; 8 spawns (--version, 2 x --v8-options, the baseline, 1 fn x 2 runs x 2 sides); nothing left on disk" \
    "$(spawn - --diff --fn mid "$drv" "$drv")|$(has '^  mid: SAME -- identical length multiset (211 | 211)$')|$(find "$d/tmp" "$d/cwd" -mindepth 1 | wc -l | tr -d ' ')" \
    "0|VERDICT SAME|8|1|0"
  check "diff (fake node): mid 211 | 212 -> exit 1 DIFF (FINAL=1 keeps the planned exit), one count line per length" \
    "$(spawn - --diff --fn mid "$drv" "$drva")|$(has '^    before=1 after=0  211$')|$(has '^    before=0 after=1  212$')" "1|VERDICT DIFF|8|1|1"
  check "diff (fake node): dup 6,19 | 19,6 -> exit 0 SAME (order-free)" \
    "$(spawn - --diff --fn dup "$drv" "$drva")" "0|VERDICT SAME|8"
  check "diff (fake node): add 6 | 6,6 -> exit 1 DIFF (multiplicity)" \
    "$(spawn - --diff --fn add "$drv" "$drva")|$(has '^    before=1 after=2  6$')" "1|VERDICT DIFF|8|1"
  check "diff (fake node): read 4 matches | none -> exit 2 NO-VERDICT naming after" \
    "$(spawn - --diff --fn read "$drv" "$drva")|$(has "^  read: NO-VERDICT -- after: no function named 'read' in run 1 ")" "2|VERDICT NO-VERDICT|8|1"
  check "diff (fake node): mid DIFF + lazy NO-VERDICT -> exit 2 NO-VERDICT (worst over fns)" \
    "$(spawn - --diff --fn mid,lazy "$drv" "$drva")" "2|VERDICT NO-VERDICT|12"
  check "diff --out (fake node): 3 fns x 2 runs -> 16 spawns, report.txt, raw/before and raw/after 6 files each" \
    "$(spawn - --out "$d/od" --diff --fn add,mid,dup "$drv" "$drva")|$(grep -c '^VERDICT DIFF$' "$d/od/report.txt" || true)|$(find "$d/od/raw/before" -type f | wc -l | tr -d ' ')|$(find "$d/od/raw/after" -type f | wc -l | tr -d ' ')" \
    "1|VERDICT DIFF|16|1|6|6"
  check "diff (fake node): node version mismatch -> exit 2 before any probe (2 spawns: --version, --v8-options), report-mode wording" \
    "$(spawn FAKE_VER=v26.8.1 --diff --fn mid --node-version v26.8.2 "$drv" "$drva")|$(has '^  mid: NO-VERDICT -- node version mismatch: .*, --node-version is v26.8.2$')" \
    "2|VERDICT NO-VERDICT|2|1"
  got=""
  for x in "--diff --max mid=1 --node-version v26.8.2 $drv $drva" "--diff --fn mid $drv" "--diff --fn mid $drv $drv $drva" \
    "--diff=x --fn mid $drv $drva" "--diff --diff --fn mid $drv $drva" "--diff $drv $drva" "--diff --fn mid $drv $d/drva/nosuch.mjs"; do
    # shellcheck disable=SC2086
    out=$(spawn - $x); got="$got${out%%|*}:${out##*|} "
  done
  check "diff refusals before any spawn (exit 2, 0 spawns): --diff with --max, 1 DRIVER, 3 DRIVERs, --diff=x, --diff twice, no --fn, a missing DRIVER_AFTER" \
    "$got" "2:0 2:0 2:0 2:0 2:0 2:0 2:0 "

  # --- ref / file modes end to end (lib/stage.sh): a temp git repo (m/mid.txt: r1 = 211, r2 = 212), every git call
  # isolated (no global / system config, no hooks, no signing); the fake node cats ./mid.txt from cwd = the stage dir.
  # The six GIT_* vars stage_check refuses are unset for these rows, so they also run from inside a git hook.
  if command -v git >/dev/null 2>&1; then
    local R="$d/repo" sd="$d/sdrv/driver.mjs" frz="$d/frz/mid.txt" sr=0
    local -a RR
    tg() { (unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_COMMON_DIR GIT_CEILING_DIRECTORIES
      GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 git -c core.hooksPath=/dev/null -c user.name=t -c user.email=t@t \
        -c commit.gpgsign=false "$@"); }
    sspawn() { (unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_COMMON_DIR GIT_CEILING_DIRECTORIES
      export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1; spawn "$@"); }
    rf() { out=$(sspawn "$@"); got="$got${out%%|*}:${out##*|} "; }
    mkdir -p "$R/m" "$d/sdrv" "$d/frz/deep"
    printf '%s\n' "import './mid.txt';" >"$sd"; printf '%s\n' '// imports nothing' >"$d/sdrv/noimp.mjs"
    { hdr mid 1; echo 'Bytecode length: 211'; } >"$R/m/mid.txt"
    { tg init -q "$R" && tg -C "$R" add m/mid.txt && tg -C "$R" commit -q -m r1 && tg -C "$R" tag r1 \
      && { hdr mid 1; echo 'Bytecode length: 212'; } >"$R/m/mid.txt" && tg -C "$R" commit -q -a -m r2 && tg -C "$R" tag r2 \
      && tg -C "$R" cat-file blob r1:m/mid.txt >"$frz" && ln "$R/m/mid.txt" "$d/frz/deep/renamed.txt" \
      && tg init -q "$d/other"; } >"$d/git.log" 2>&1 || sr=$?
  fi
  if ! command -v git >/dev/null 2>&1; then
    check "ref / file modes: git on PATH (their rows need git; MD-7: no git fails closed)" "git not found on PATH" "git found"
  elif [[ $sr != 0 ]]; then
    check "ref / file modes: temp git repo set up (init, commits r1 r2, tags)" "git exited $sr: $(tail -n 1 "$d/git.log")" "ok"
  else
    check "ref mode (fake node, temp git repo): --before-ref r1 --after-ref r2, m/mid.txt 211 | 212 -> exit 1 DIFF, 8 spawns, before=1 after=0  211" \
      "$(sspawn - --out "$d/sr1" --diff --fn mid --before-ref r1 --after-ref r2 --module m/mid.txt --driver "$sd" --repo "$R")|$(has '^    before=1 after=0  211$')" \
      "1|VERDICT DIFF|8|1"
    check "ref mode: --before-ref r1 --after-ref r1 (byte-identical modules) -> exit 0 SAME plus the null-control NOTE" \
      "$(sspawn - --out "$d/sr2" --diff --fn mid --before-ref r1 --after-ref r1 --module m/mid.txt --driver "$sd" --repo "$R")|$(has '^NOTE    before and after modules are byte-identical: this run is a null control (expect SAME)$')" \
      "0|VERDICT SAME|8|1"
    check "file mode: --before a FROZEN copy (r1, 211) --after the live tracked m/mid.txt (212) -> exit 1 DIFF; OUT holds 9 files (report.txt, raw 2 + 2, stage 2 + 2)" \
      "$(sspawn - --out "$d/sf" --diff --fn mid --before "$frz" --after "$R/m/mid.txt" --driver "$sd")|$(find "$d/sf" -type f | wc -l | tr -d ' ')" \
      "1|VERDICT DIFF|8|9"
    got=""; RR=(--before-ref r1 --after-ref r2 --module m/mid.txt --driver "$sd" --repo "$R")
    rf - --diff --fn mid --out "$d/rf1" --before-ref r1 --module m/mid.txt --driver "$sd" --repo "$R"; got="${got% }+$(has '^bytecode-budget: --before-ref and --after-ref go together$') "
    rf - --fn mid --out "$d/rf2" "${RR[@]}"; got="${got% }+$(has '^bytecode-budget: --before-ref/--after-ref and --before/--after need --diff ') "
    rf - --diff --fn mid "${RR[@]}"; got="${got% }+$(has '^bytecode-budget: ref mode needs --out DIR') "
    rf - --diff --fn mid --out "$d/rf3" --before-ref r1 --after-ref r2 --module m/mid.txt --driver "$d/sdrv/noimp.mjs" --repo "$R"
    rf - --diff --fn mid --out "$d/rf4" --before-ref nosuch --after-ref r2 --module m/mid.txt --driver "$sd" --repo "$R"
    rf - --diff --fn mid --out "$d/rf5" --before-ref r1 --after-ref r2 --module m/../m/mid.txt --driver "$sd" --repo "$R"; got="${got% }+$(has "^bytecode-budget: --module must not have an empty, '.' or '..' segment, got 'm/../m/mid.txt'$") "
    rf - --diff --fn mid --out "$d/rf6" "${RR[@]}" --before "$frz" --after "$R/m/mid.txt"
    rf - --diff --fn mid --out "$d/rf7" --before "$R/m/mid.txt" --after "$frz" --driver "$sd"
    rf - --diff --fn mid --out "$d/rf8" --before "$d/frz/deep/renamed.txt" --after "$R/m/mid.txt" --driver "$sd"
    rf GIT_DIR="$d/other/.git" --diff --fn mid --out "$d/rf9" --before "$R/m/mid.txt" --after "$frz" --driver "$sd"
    rf GIT_INDEX_FILE="$d/noindex" --diff --fn mid --out "$d/rf10" --before "$R/m/mid.txt" --after "$frz" --driver "$sd"
    mkdir -p "$d/sne/stage/x"; rf - --diff --fn mid --out "$d/sne" "${RR[@]}"
    check "ref / file refusals before any spawn (exit 2, 0 spawns, no OUT dir): --before-ref alone, no --diff, no --out (+1: its line says 'needs --out'), a driver without './mid.txt', a bad ref, a '..' --module, ref + file pairs, a tracked --before, --before a hard link of --after, GIT_DIR / GIT_INDEX_FILE set + a tracked --before, a non-empty OUT/stage (left as it was)" \
      "$got|$(find "$d" -maxdepth 1 -name 'rf*' | wc -l | tr -d ' ')|$(ls -A "$d/sne")" \
      "2:0+1 2:0+1 2:0+1 2:0 2:0 2:0+1 2:0 2:0 2:0 2:0 2:0 2:0 |0|stage"
    # D7 (D1): d1/L -> d1/real/sub, so d1/L/../driver.mjs is d1/real/driver.mjs to the kernel (imports ./mid.txt) and
    # the DECOY d1/driver.mjs to bash's logical cd, which stage_write would copy
    mkdir -p "$d/d1/real/sub"; ln -s "$d/d1/real/sub" "$d/d1/L"
    printf '%s\n' "import './mid.txt';" >"$d/d1/real/driver.mjs"; printf '%s\n' '// DECOY' >"$d/d1/driver.mjs"
    check "D7 (D1) ref mode refused before any spawn: --driver DIR/L/../driver.mjs, L a symlink to DIR/real/sub (bash's cd would stage the decoy DIR/driver.mjs) -> exit 2, 0 spawns, 'cannot resolve the directory' once, no OUT" \
      "$(sspawn - --out "$d/sd1" --diff --fn mid --before-ref r1 --after-ref r2 --module m/mid.txt --driver "$d/d1/L/../driver.mjs" --repo "$R")|$(grep -c -F -x -e "bytecode-budget: --driver: cannot resolve the directory of $d/d1/L/../driver.mjs (a symlink before '..'?)" "$d/sp.out" || true)|$(grep -c -e '^bytecode-budget: ' "$d/sp.out" || true)|$([[ -e "$d/sd1" ]] && echo OUT || echo no OUT)" \
      "2|VERDICT NO-VERDICT|0|1|1|no OUT"
    # D7 (D6): a case-insensitive file system would stage the module MID.TXT and the driver mid.txt as one file
    mkdir -p "$d/d6/drv"; cp "$R/m/mid.txt" "$d/d6/MID.TXT"; printf '%s\n' "import './MID.TXT';" >"$d/d6/drv/mid.txt"
    check "D7 (D6) file mode refused before any spawn: --after MID.TXT with --driver mid.txt (the same file name up to case) -> exit 2, 0 spawns, 'same file name up to case' once, no OUT" \
      "$(sspawn - --out "$d/sd6" --diff --fn mid --before "$frz" --after "$d/d6/MID.TXT" --driver "$d/d6/drv/mid.txt")|$(grep -c -F -x -e 'bytecode-budget: the module and --driver have the same file name up to case (MID.TXT / mid.txt): rename the driver' "$d/sp.out" || true)|$(grep -c -e '^bytecode-budget: ' "$d/sp.out" || true)|$([[ -e "$d/sd6" ]] && echo OUT || echo no OUT)" \
      "2|VERDICT NO-VERDICT|0|1|1|no OUT"
    # D7 (Q-DD6a i): APFS folds Unicode case and NFC / NFD, so an NFC-named module and an NFD-named driver would stage as
    # one file: a byte outside printable ASCII in either name is refused (both names built from printf octal escapes)
    local nfc nfd; nfc="m$(printf '\303\251')d.txt"; nfd="me$(printf '\314\201')d.txt"
    mkdir -p "$d/du/drv"; cp "$R/m/mid.txt" "$d/du/$nfc"; printf '%s\n' "import './$nfc';" >"$d/du/drv/$nfd"
    check "D7 (Q-DD6a i) file mode refused before any spawn: --after m<NFC e-acute>d.txt with --driver m<NFD e + U+0301>d.txt (non-ASCII file names) -> exit 2, 0 spawns, 'has a non-ASCII byte' once, no OUT" \
      "$(sspawn - --out "$d/sdu" --diff --fn mid --before "$frz" --after "$d/du/$nfc" --driver "$d/du/drv/$nfd")|$(grep -c -F -x -e "bytecode-budget: the module or --driver file name has a non-ASCII byte ($nfc / $nfd): rename it" "$d/sp.out" || true)|$(grep -c -e '^bytecode-budget: ' "$d/sp.out" || true)|$([[ -e "$d/sdu" ]] && echo OUT || echo no OUT)" \
      "2|VERDICT NO-VERDICT|0|1|1|no OUT"
    # GT1 (G-TRACKED, lib/tracked.sh): a tracked --before in a copy of the repo that git cannot read (a garbage .git
    # file, a gitfile to a missing dir, a bad config line, an index cut to 10 bytes) is a git error, never "untracked"
    got=""
    for x in gitfile gitmiss config index; do
      cp -R "$R" "$d/gt-$x"
      case $x in
        gitfile) rm -rf "$d/gt-$x/.git"; printf 'garbage\n' >"$d/gt-$x/.git" ;;
        gitmiss) rm -rf "$d/gt-$x/.git"; printf 'gitdir: %s\n' "$d/gt-none" >"$d/gt-$x/.git" ;;
        config) printf '[core\n' >>"$d/gt-$x/.git/config" ;;
        index) head -c 10 "$R/.git/index" >"$d/gt-$x/.git/index" ;;
      esac
      got="$got$(sspawn - --out "$d/gto-$x" --diff --fn mid --before "$d/gt-$x/m/mid.txt" --after "$frz" --driver "$sd")|$(grep -c -F -e "bytecode-budget: --before: git failed while checking whether $d/gt-$x/m/mid.txt is tracked (" "$d/sp.out" || true)|$([[ -e "$d/gto-$x" ]] && echo OUT || echo no OUT) "
    done
    check "GT1 file mode refused before any spawn: a tracked --before in a repo copy git cannot read (a garbage .git file, a gitfile to a missing dir, a bad config line, an index cut to 10 bytes) -> each exit 2, 0 spawns, 'git failed while checking whether' once, no OUT" \
      "$got" "2|VERDICT NO-VERDICT|0|1|no OUT 2|VERDICT NO-VERDICT|0|1|no OUT 2|VERDICT NO-VERDICT|0|1|no OUT 2|VERDICT NO-VERDICT|0|1|no OUT "
    # GT2: an untracked --before inside the repo (git answers "did not match") is a FROZEN copy: accepted
    mkdir -p "$R/u"; cp "$frz" "$R/u/mid.txt"
    check "GT2 file mode: an untracked --before inside the repo (r1, 211) --after the live tracked m/mid.txt (212) -> accepted: exit 1 DIFF, 8 spawns, before=1 after=0  211" \
      "$(sspawn - --out "$d/gt2" --diff --fn mid --before "$R/u/mid.txt" --after "$R/m/mid.txt" --driver "$sd")|$(has '^    before=1 after=0  211$')" \
      "1|VERDICT DIFF|8|1"
  fi

  # --- MD-36 / MD-37 (ext-audit B-four): a symlinked raw/, a report.txt with another hard link -- refused before any write ---
  mkdir -p "$d/q36" "$d/q36x" "$d/q37"; ln -s "$d/q36x" "$d/q36/raw"
  check "MD-36 refused before any spawn: --out DIR whose raw/ is a symlink to an empty dir -> exit 2, 0 spawns, 'is a symlink', the target left empty" \
    "$(spawn - --out "$d/q36" --fn add "$drv")|$(grep -c -F -x -e "bytecode-budget: --out: $d/q36/raw is a symlink (refused: the writes would follow it)" "$d/sp.out" || true)|$(ls -A "$d/q36x")" \
    "2|VERDICT NO-VERDICT|0|1|"
  printf 'KEEP\n' >"$d/q37h"; ln "$d/q37h" "$d/q37/report.txt"
  check "MD-37 refused before any spawn: --out DIR whose report.txt has another hard link (holding KEEP) -> exit 2, 0 spawns, 'has another hard link', KEEP kept, no raw/" \
    "$(spawn - --out "$d/q37" --fn add "$drv")|$(grep -c -F -x -e "bytecode-budget: --out: $d/q37/report.txt has another hard link (refused: the write would change that file too)" "$d/sp.out" || true)|$(cat "$d/q37h")|$(ls -A "$d/q37")" \
    "2|VERDICT NO-VERDICT|0|1|KEEP|report.txt"
  # Q-FIFO (b46): fd 3 holds the FIFO open read-write for the row, so a build without the check opens it at once (a
  # reader exists) and fails the row with spawns and a raw/ instead of blocking the self-test
  mkdir -p "$d/qf"; mkfifo "$d/qf/report.txt" 2>/dev/null || true
  if [[ -p "$d/qf/report.txt" ]]; then exec 3<>"$d/qf/report.txt"; fi
  check "MD-FIFO refused before any spawn: --out DIR whose report.txt is a FIFO -> exit 2, 0 spawns, 'cannot write' once (the only tool line), no raw/, report.txt still a FIFO" \
    "$(spawn - --out "$d/qf" --fn add "$drv")|$(grep -c -F -x -e "bytecode-budget: --out: cannot write $d/qf/report.txt" "$d/sp.out" || true)|$(grep -c -e '^bytecode-budget: ' "$d/sp.out" || true)|$(ls -A "$d/qf")|$([[ -p "$d/qf/report.txt" ]] && echo FIFO || echo not a FIFO)" \
    "2|VERDICT NO-VERDICT|0|1|1|report.txt|FIFO"
  exec 3<&-

  # --- MD-39/40, MD-42, MD-44 (ext-audit B-four): --v8-flags that load a file or a module of yours, or run code of yours (a prefix match) ---
  got=""
  for x in --env-file=F --env_file=F --env-file-if-exists=F --experimental-config-file=F --experimental-default-config-file=F; do
    got="$got#$(spawn - "--v8-flags=--expose-gc $x" --fn add "$drv")|$(grep -c -F -e "bytecode-budget: --v8-flags must not set $x: it loads environment variables or node options from a file" "$d/sp.out" || true)"
  done
  check "MD-39/40 refused before any spawn: --v8-flags --env-file=F / --env_file=F / --env-file-if-exists=F / --experimental-config-file=F / --experimental-default-config-file=F (environment or node options loaded from a file) -> exit 2, 0 spawns" \
    "$got" "$(printf '#2|VERDICT NO-VERDICT|0|1%.0s' 1 2 3 4 5)"
  got=""
  for x in --loader=F --loader --experimental-loader=F --experimental_loader=F --require-module --import=F --require=F; do
    got="$got#$(spawn - "--v8-flags=--expose-gc $x" --fn add "$drv")|$(grep -c -F -e "bytecode-budget: --v8-flags must not set $x: it loads a module of yours into the measured process" "$d/sp.out" || true)"
  done
  check "MD-42 refused before any spawn: --v8-flags --loader=F / --loader / --experimental-loader=F / --experimental_loader=F / --require-module / --import=F / --require=F (a module of yours; a prefix match) -> exit 2, 0 spawns" \
    "$got" "$(printf '#2|VERDICT NO-VERDICT|0|1%.0s' 1 2 3 4 5 6 7)"
  got=""
  for x in --eval=F --eval --print=F --print --print-opt-code; do
    got="$got#$(spawn - "--v8-flags=--expose-gc $x" --fn add "$drv")|$(grep -c -F -e "bytecode-budget: --v8-flags must not set $x: it runs code of yours in the measured process" "$d/sp.out" || true)"
  done
  check "MD-44 refused before any spawn: --v8-flags --eval=F / --eval / --print=F / --print / --print-opt-code (code run instead of the driver, or V8 internals printed into the run; a prefix match) -> exit 2, 0 spawns" \
    "$got" "$(printf '#2|VERDICT NO-VERDICT|0|1%.0s' 1 2 3 4 5)"

  # --- MD-50..58 (lib/v8flags.sh): the --v8-flags allowlist, read right after --version (MD-57; with --out, before raw/before, raw/after and stage/ are made: Q-BB3) from the fake's list ---
  got=""
  for x in --bogus-flag --snapshot-blob=F --build-snapshot --openssl-config=F --experimental-require-module --experimental-print-required-tla; do
    got="$got#$(spawn - --fn add --v8-flags "$x" "$drv")|$(grep -c -F -x -e "bytecode-budget: --v8-flags must not set $x: only V8 tuning flags of this node binary are accepted (node's own options, and V8 flags that log, trace, print, profile, dump or take a file or path, are refused)" "$d/sp.out" || true)|$(wc -l <"$d/sp.out" | tr -d ' ')|$(paste -sd, - <"$fk/log")"
  done
  check "MD-50..58 allowlist: --v8-flags --bogus-flag / --snapshot-blob=F / --build-snapshot / --openssl-config=F / --experimental-require-module / --experimental-print-required-tla (not listed by this node) -> exit 2 after --version + one --v8-options, the die line once, nothing else printed, 0 probes" \
    "$got" "$(printf '#2|VERDICT NO-VERDICT|2|1|2|--version,--v8-options%.0s' 1 2 3 4 5 6)"
  check "MD-50..58 allowlist: the 3 listed flags (int =30, float =1.5, bool) together -> exit 0 REPORTED, 6 spawns, the =30 override in the limits line" \
    "$(spawn - --fn add --v8-flags '--max-inlined-bytecode-size=30 --reserve-inline-budget-scale-factor=1.5 --expose-gc' "$drv")|$(has '^limits  TurboFan small<=30 (<=75 if a HeapNumber may cross) single<=30 | ')" \
    "0|VERDICT REPORTED|6|1"
  check "MD-50..58 allowlist rows write nothing to disk (cwd and TMPDIR stay empty)" \
    "$(find "$d/tmp" "$d/cwd" -mindepth 1 | wc -l | tr -d ' ')" 0
  # --- Q-ENV: the 4 env vars a node reads at start are unset at the top of this script (the fake exits 7 on any) ---
  check "Q-ENV e2e: NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS set in the environment reach no spawn (3 fns within -> exit 0, 10 spawns); the head names all four" \
    "$(export NODE_V8_COVERAGE="$d/cov" NODE_COMPILE_CACHE="$d/cc" NODE_REDIRECT_WARNINGS="$d/warn.txt"; spawn NODE_OPTIONS=--st-probe --max add=6,mid=211,dup=19 --node-version v26.8.2 "$drv")|$(has "bytecode-budget  node v26.8.2  $fk/node  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)")" \
    "0|VERDICT WITHIN|10|1"

  if [[ -n "$FIXTURES" ]]; then
    # TASK 0 census (grep -A1 over the captures, no script awk): every matched header has its length line.
    local row file fn want pairs="" mis=""
    while IFS='|' read -r file fn want; do
      if [[ -r "$FIXTURES/$file" ]]; then got=$(awk -v fn="$fn" "$COUNT_AWK" "$FIXTURES/$file"); else got="missing $file"; fi
      check "fixture $file [$fn]" "$got" "$want"
      pairs="$pairs$file|$fn"$'\n'
    done <<'EOF'
add.txt|add|1 0 6
mid.txt|mid|1 0 211
big.txt|big|1 0 628
read.txt|read|4 0 6,5,6,6
Store.read.txt|Store.read|0 0 -
get-value.txt|get value|1 0 8
make.txt|make|1 0 11
dup.txt|dup|2 0 6,19
lazy.txt|lazy|0 0 -
inner.txt|inner|1 0 6
nosuchfn.txt|nosuchfn|0 0 -
empty-filter.txt||5 0 5,119,400,6,6
re-star.txt|read|4 0 6,5,6,6
all.txt|add|1 0 6
all.txt|mid|1 0 211
all.txt|big|1 0 628
all.txt|read|4 0 6,5,6,6
all.txt|dup|2 0 6,19
all.txt|inner|1 0 6
all.txt|lazy|0 0 -
all.txt|Store|1 0 8
all.txt|get value|1 0 8
EOF
    if [[ -r "$FIXTURES/v8-options-excerpt.txt" && -r "$FIXTURES/limits.txt" ]]; then
      got=$(awk "$LIMITS_AWK" "$FIXTURES/v8-options-excerpt.txt" | cmp -s - "$FIXTURES/limits.txt" && echo same || echo differs)
    else got="missing v8-options-excerpt.txt or limits.txt"; fi
    check "fixture LIMITS_AWK(v8-options-excerpt.txt) == limits.txt" "$got" same
    pairs="${pairs}re-star.txt|re*"$'\n'
    while IFS='|' read -r file fn; do
      [[ -n "$file" ]] || continue
      if [[ ! -r "$FIXTURES/$file" ]]; then mis="$mis missing:$file"; continue; fi
      row=$(awk -v fn="$fn" "$COUNT_AWK" "$FIXTURES/$file"); row="${row##* }"; [[ "$row" != - ]] || row=""
      row=$(distinct "$row" | awk 'NF' | paste -sd, -)
      [[ "$row" == "$(awk -v fn="$fn" "$BYTECODE_AWK" "$FIXTURES/$file")" ]] || mis="$mis $file[$fn]"
    done <<<"$pairs"
    check "fixture distinct(COUNT_AWK) == BYTECODE_AWK on all 23 pairs" "${mis:-none}" none
  fi
  # --- L12 G1 (S-11): CTX_AWK, the CTX_OPS_* lists and ctx_resolve on canned text (no spawn; titles start ctx:) ---
  local cxo cxv cxn cxt0 cxtf
  local -a cxa
  # cx FILE FN CAP SHOW SLOTS [OPS]: CTX_AWK's lines joined by |; OPS defaults to the V8 14.6 list
  cx() {
    awk -v fn="$2" -v cap="$3" -v show="$4" -v slots="$5" -v ops="${6-$CTX_OPS_14_6}" "$CTX_AWK" "$1" | paste -sd'|' -
  }
  # cb NAME REG FRAME HEX:OP ..: one record (REG / FRAME - = no such line), offsets chained from 0, length = its bytes,
  # its 'Handler Table' line last
  cb() {
    local n=$1 r=$2 f=$3 o=0 x h; shift 3
    for x in "$@"; do h=${x%%:*}; o=$((o + (${#h} + 1) / 3)); done
    hdr "$n" 1; echo "Bytecode length: $o"; echo 'Parameter count 1'
    if [[ $r != - ]]; then echo "Register count $r"; fi
    if [[ $f != - ]]; then echo "Frame size $f"; fi
    o=0
    for x in "$@"; do h=${x%%:*}; echo "         0x1 @ $o : $h    ${x#*:}"; o=$((o + (${#h} + 1) / 3)); done
    ht
  }
  # ci LEN LINE..: a record of f with Register count 1, Frame size 8, these raw body lines and the 'Handler Table' line
  ci() { local n=$1; shift; hdr f 1; printf '%s\n' "Bytecode length: $n" 'Register count 1' 'Frame size 8' "$@"; ht; }
  # cr SEEN TAB VER: ctx_resolve as "CAP SHOW LIST [NOTE] [BAD]" (a marked copy of the 15.6 list tells it from 14.6)
  cr() {
    local CTX_OPS_15_6="$CTX_OPS_15_6 =" l=none
    ctx_resolve "$1" "$2" "$3"
    if [[ $CTX_OPS == "$CTX_OPS_12_4" ]]; then l=12.4; elif [[ $CTX_OPS == "$CTX_OPS_13_6" ]]; then l=13.6
    elif [[ $CTX_OPS == "$CTX_OPS_14_6" ]]; then l=14.6; elif [[ $CTX_OPS == "$CTX_OPS_15_6" ]]; then l=15.6
    elif [[ -n $CTX_OPS ]]; then l=other; fi
    echo "$CTX_CAP $CTX_SHOW $l [$CTX_NOTE] [$CTX_BAD]"
  }
  { hdr writePair 067e7189d0b9; cat <<'EOF'
Bytecode length: 44
Parameter count 2
Register count 1
Frame size 8
  534 S> 0x14fae05f4c48 @    0 : 13 00             LdaConstant [0:0x067e7189d2d9 <HeapNumber 0.25>]
  542 E> 0x14fae05f4c4a @    2 : 42 03 00          Mul a0, FBV[0]
         0x14fae05f4c4d @    5 : d2                Star0
         0x14fae05f4c4e @    6 : 17 02             LdaCurrentContextSlotNoCell [2]
  538 E> 0x14fae05f4c50 @    8 : b8 01             ThrowReferenceErrorIfHole [1:"dbl"]
         0x14fae05f4c52 @   10 : 0b f9             Ldar r0
         0x14fae05f4c54 @   12 : 27 02             StaCurrentContextSlotNoCell [2]
  554 S> 0x14fae05f4c56 @   14 : 0b 03             Ldar a0
  562 E> 0x14fae05f4c58 @   16 : 01 4d 01 00 00 40 01 00 00 00 AddSmi.ExtraWide [1073741825], FBV[1]
         0x14fae05f4c62 @   26 : d2                Star0
         0x14fae05f4c63 @   27 : 17 03             LdaCurrentContextSlotNoCell [3]
  558 E> 0x14fae05f4c65 @   29 : b8 02             ThrowReferenceErrorIfHole [2:"big"]
         0x14fae05f4c67 @   31 : 0b f9             Ldar r0
         0x14fae05f4c69 @   33 : 27 03             StaCurrentContextSlotNoCell [3]
  627 S> 0x14fae05f4c6b @   35 : 17 02             LdaCurrentContextSlotNoCell [2]
         0x14fae05f4c6d @   37 : d2                Star0
         0x14fae05f4c6e @   38 : 17 03             LdaCurrentContextSlotNoCell [3]
  638 E> 0x14fae05f4c70 @   40 : 40 f9 02          Add r0, FBV[2]
  644 S> 0x14fae05f4c73 @   43 : b7                Return
EOF
  } >"$d/cxgold"
  check "ctx: S-1 / S-6 golden: writePair, a V8 14.6 dump (node 26.8.2, R3 after) -> R 44 0 2 2 1 8 0 0:2;0:3" \
    "$(cx "$d/cxgold" writePair 1 1 1)" 'R 44 0 2 2 1 8 0 0:2;0:3'
  check "ctx: S-8 show=0 prints - for nocell, distinct and slots" \
    "$(cx "$d/cxgold" writePair 1 0 1)" 'R 44 0 - - 1 8 0 -'
  check "ctx: S-6 slots=0 prints - for slots only" "$(cx "$d/cxgold" writePair 1 1 0)" 'R 44 0 2 2 1 8 0 -'
  check "ctx: S-8 a NoCell store with cap=0 or cap unset -> B nocap-nocell (never present by default)" \
    "$(cx "$d/cxgold" writePair 0 1 1)#$(cx "$d/cxgold" writePair '' 1 1)" 'B nocap-nocell#B nocap-nocell'
  { cb read.set 1 8 'b7:Return'; cb reader 1 8 '0c:LdaZero' 'b7:Return'; cb read 1 8 '0d 00:LdaSmi [0]' 'b7:Return'
    cb rea 1 8 '0d 00:LdaSmi [0]' '0c:LdaZero' 'b7:Return'; } >"$d/cxnames"
  check "ctx: S-1 exact name (read never opens read.set or reader; rea never opens read)" \
    "$(cx "$d/cxnames" read 1 1 1)#$(cx "$d/cxnames" rea 1 1 1)" 'R 3 0 0 0 1 8 0 -#R 4 0 0 0 1 8 0 -'
  { cb f 1 8 '0d 00:LdaSmi [0]' 'b7:Return'; cb g 1 8 'b7:Return'; cb f 1 8 'b7:Return'; } >"$d/cxsame"
  check "ctx: S-1 same-name records each print, in input order (f g f -> lengths 3 then 1)" \
    "$(cx "$d/cxsame" f 1 1 1)" 'R 3 0 0 0 1 8 0 -|R 1 0 0 0 1 8 0 -'
  { cb '' 1 8 'b7:Return'; cb 'get size' 1 8 '0c:LdaZero' 'b7:Return'; } >"$d/cxanon"
  check "ctx: S-1 the anonymous (empty) name and a getter name with a space" \
    "$(cx "$d/cxanon" '' 1 1 1)#$(cx "$d/cxanon" 'get size' 1 1 1)" 'R 1 0 0 0 1 8 0 -#R 2 0 0 0 1 8 0 -'
  { cb f 1 8 'b7:Return' | sed '$d'; printf 'step '; hdr f 2; echo 'Bytecode length: 1'; } >"$d/cxglued"
  check "ctx: S-1 a glued header -> B glued (it ends the open record; also one glued onto a column-1 header)" \
    "$(cx "$d/cxglued" f 1 1 1)#$(cx "$d/gluedcr" f 1 1 1)" 'R 1 0 0 0 1 8 0 -|B glued#B glued'
  { cb f 1 8 'b7:Return' | sed '$d'; echo 'Bytecode length: 9'; } >"$d/cxorphan"
  check "ctx: S-1 a length line with no header line right above it -> B orphan (it ends the open record)" \
    "$(cx "$d/cxorphan" f 1 1 1)" 'R 1 0 0 0 1 8 0 -|B orphan'
  { hdr f 1; echo 'Parameter count 1'; ht; cb f 1 8 'b7:Return'; hdr f 3; } >"$d/cxnolen"
  check "ctx: S-1 a fn header not followed by its length line -> B nolen (mid-stream and at EOF)" \
    "$(cx "$d/cxnolen" f 1 1 1)" 'B nolen|R 1 0 0 0 1 8 0 -|B nolen'
  { hdr f 1; echo 'Bytecode length: 1234567890'; ht; hdr f 2; echo 'Bytecode length: 0000000001'; ht; hdr f 3
    echo 'Bytecode length: 1 '; ht; hdr f 4
    printf '%s\n' 'Bytecode length: 000000001' 'Register count 1' 'Frame size 8' '         0x1 @ 0 : b7    Return'
  } >"$d/cxcap"
  check "ctx: S-1 a length has 1..9 digits (10 digits, leading zeros included, or a trailing space -> B nolen)" \
    "$(cx "$d/cxcap" f 1 1 1)" 'B nolen|B nolen|B nolen|R 1 0 0 0 1 8 0 -'
  cxo=""
  for x in 'add:add' names:read names:rea dups:f bad:f cap:f anon: glued:f gluedcr:f orphan:f \
    dups:nosuch cxsame:f cxglued:f cxorphan:f cxnolen:f cxcap:f; do
    cxv=$(awk -v fn="${x#*:}" -v cap=1 -v ops="$CTX_OPS_14_6" "$CTX_AWK" "$d/${x%%:*}" | wc -l)
    cxo="$cxo ${cxv// /}"
  done
  check "ctx: S-1 one line per header COUNT_AWK counts (the n the count: rows pin, on the count: and ctx: inputs)" \
    "$cxo" ' 1 1 1 6 3 4 1 1 1 2 0 2 2 2 3 4'
  { cb f 1 8 '0c:ldaZero'; cb f 1 8 '0c:LdaZero.Wider'; cb f 1 8 '0c:'; cb f 1 8 ':LdaZero'; } >"$d/cxop"
  check "ctx: S-2 a bad op token -> B opcode (lower case, .Wider, no op after the bytes, no byte pair)" \
    "$(cx "$d/cxop" f 1 1 1)" 'B opcode|B opcode|B opcode|B opcode'
  { cb f 1 8 '00 27 00 01:StaCurrentContextSlotNoCell.Wide [256]' 'b7:Return'
    cb f 1 8 '01 99 00 00 00 00:LdaFancyContext.ExtraWide [0]' 'b7:Return'; } >"$d/cxwide"
  check "ctx: S-2 .Wide / .ExtraWide are dropped (a .Wide NoCell store counts; an unlisted op is named bare)" \
    "$(cx "$d/cxwide" f 1 1 1)" 'R 5 0 1 1 1 8 0 0:256|B unlisted LdaFancyContext'
  { cb f 1 8 '13 00:LdaConstant [0:0x1 <String[27]: #StaCurrentContextSlotNoCell>]' \
    '0b 03:Ldar StaContextSlotNoCell' 'b7:Return'; } >"$d/cxdecoy"
  check "ctx: S-2 the op is the token after the byte pairs (a NoCell store name in an operand counts nothing)" \
    "$(cx "$d/cxdecoy" f 1 1 1)" 'R 5 0 0 0 1 8 0 -'
  { cb f 1 8; ci 1 '             @ 0 : b7    Return'; } >"$d/cxnoins"
  check "ctx: S-3 no instruction line (none, or one without its 0x address) -> B noins" \
    "$(cx "$d/cxnoins" f 1 1 1)" 'B noins|B noins'
  { ci 2 '         0x1 @ 1 : 0c    LdaZero' '         0x2 @ 2 : b7    Return'
    ci 3 '         0x1 @ 0 : 0c    LdaZero' '             @ 1 : 0c    LdaZero' '         0x3 @ 2 : b7    Return'
    ci 3 '         0x1 @ 0 : 0c    LdaZero' 'junk     0x2 @ 1 : 0c    LdaZero' '         0x3 @ 2 : b7    Return'
    ci 3 '         0x1 @ 0 : 0c    LdaZero' '         0x3 @ 2 : b7    Return'; } >"$d/cxgap"
  check "ctx: S-3 offsets chain from 0 (first at 1; a middle line without 0x or with a stray prefix; a skip) -> B gap" \
    "$(cx "$d/cxgap" f 1 1 1)" 'B gap|B gap|B gap|B gap'
  { ci 5 '         0x1 @ 0 : 0c    LdaZero' '         0x2 @ 1 : b7    Return'
    ci 1 '         0x1 @ 0 : 0c    LdaZero' '         0x2 @ 1 : b7    Return'; } >"$d/cxtrunc"
  check "ctx: S-3 the last offset + its bytes must equal the length (2 bytes vs 5, vs 1) -> B trunc" \
    "$(cx "$d/cxtrunc" f 1 1 1)" 'B trunc|B trunc'
  { cb f - 8 'b7:Return'; hdr f 1
    printf '%s\n' 'Bytecode length: 1' 'Frame size 8' '         0x1 @ 0 : b7    Return' 'Register count 1'
  } >"$d/cxregm"
  check "ctx: S-4 Register count missing, or only after the first instruction -> B reg-missing" \
    "$(cx "$d/cxregm" f 1 1 1)" 'B reg-missing|B reg-missing'
  { cb f $'1\nRegister count 1' 8 'b7:Return'; ci 1 '         0x1 @ 0 : b7    Return' 'Register count 1'; } >"$d/cxregd"
  check "ctx: S-4 Register count twice (ahead of or after the first instruction) -> B reg-dup" \
    "$(cx "$d/cxregd" f 1 1 1)" 'B reg-dup|B reg-dup'
  { cb f x 8 'b7:Return'; cb f 1234567890 8 'b7:Return'; cb f '1 ' 8 'b7:Return'; cb f '' 8 'b7:Return'; } >"$d/cxregb"
  check "ctx: S-4 Register count malformed (x, 10 digits, a trailing space, empty) -> B reg-bad" \
    "$(cx "$d/cxregb" f 1 1 1)" 'B reg-bad|B reg-bad|B reg-bad|B reg-bad'
  cb f 1 - 'b7:Return' >"$d/cxfrm"
  check "ctx: S-4 Frame size missing -> B frame-missing" "$(cx "$d/cxfrm" f 1 1 1)" 'B frame-missing'
  cb f 1 $'8\nFrame size 8' 'b7:Return' >"$d/cxfrd"
  check "ctx: S-4 Frame size twice -> B frame-dup" "$(cx "$d/cxfrd" f 1 1 1)" 'B frame-dup'
  { cb f 1 x 'b7:Return'; cb f 1 1234567890 'b7:Return'; } >"$d/cxfrb"
  check "ctx: S-4 Frame size malformed (x, 10 digits) -> B frame-bad" \
    "$(cx "$d/cxfrb" f 1 1 1)" 'B frame-bad|B frame-bad'
  { cb f 47 376 'b7:Return'; cb f 0 0 'b7:Return'; } >"$d/cxregv"
  check "ctx: S-6 reg and frame are the Register count / Frame size values (47 376; 0 0)" \
    "$(cx "$d/cxregv" f 1 1 1)" 'R 1 0 0 0 47 376 0 -|R 1 0 0 0 0 0 0 -'
  cb f 1 8 '8e 00 01:CreateEvalContext [0], [1]' 'b7:Return' >"$d/cxeval"
  check "ctx: S-5 CreateEvalContext -> B eval (ahead of the list check)" "$(cx "$d/cxeval" f 1 1 1)" 'B eval'
  cb f 1 8 '90 f7 02:CreateWithContext r2, [2]' 'b7:Return' >"$d/cxwith"
  check "ctx: S-5 CreateWithContext -> B with (ahead of the list check)" "$(cx "$d/cxwith" f 1 1 1)" 'B with'
  { cb f 1 8 '6e 79 01 f8 01:CallRuntime [NewFunctionContext], r1-r1' 'b7:Return'
    cb f 1 8 '6e 10 01 f8 01:CallRuntime [ThrowIteratorError], r1-r1' 'b7:Return'; } >"$d/cxnewf"
  check "ctx: S-5 CallRuntime [NewFunctionContext] -> B newfnctx (another runtime call reads normally)" \
    "$(cx "$d/cxnewf" f 1 1 1)" 'B newfnctx|R 6 0 0 0 1 8 0 -'
  { cb f 1 8 '8e 00 01:CreateFunctionContext [0], [1]' \
    '8f 00 01:CreateFunctionContextWithCells [0:0x1 <ScopeInfo FUNCTION_SCOPE>], [1]' 'b7:Return'
    cb f 1 8 '8e 00 01:CreateFunctionContext [0], [1]' '8e 00 01:CreateFunctionContext [0], [1]' \
    'b7:Return'; } >"$d/cxtwo"
  check "ctx: S-5 a second CreateFunctionContext* in one body -> B twoctx" \
    "$(cx "$d/cxtwo" f 1 1 1)" 'B twoctx|B twoctx'
  cb f 1 8 '8e 00 05:CreateFunctionContext [0], [5]' 'b7:Return' >"$d/cxctx1"
  cb f 1 8 '8f 00 02:CreateFunctionContextWithCells [0:0x1 <ScopeInfo FUNCTION_SCOPE>], [2]' 'b7:Return' >"$d/cxctx2"
  check "ctx: S-6 ctx is the [n] of CreateFunctionContext [i], [n] (12.4 form) or ...WithCells (14.6 form)" \
    "$(cx "$d/cxctx1" f 0 0 0 "$CTX_OPS_12_4")#$(cx "$d/cxctx2" f 1 1 1)" 'R 4 5 - - 1 8 0 -#R 4 2 0 0 1 8 0 -'
  { cb f 1 8 '8e 00:CreateFunctionContext [0]' 'b7:Return'
    cb f 1 8 '8e 00 01:CreateFunctionContext [0], [x]' 'b7:Return'
    cb f 1 8 '8e 00 01:CreateFunctionContext 0, [3]' 'b7:Return'
    cb f 1 8 '8e 00 01:CreateFunctionContext [0], [1234567890]' 'b7:Return'; } >"$d/cxctxb"
  check "ctx: S-6 a CreateFunctionContext operand that is not [i], [n] (n of 1..9 digits) -> B operand" \
    "$(cx "$d/cxctxb" f 1 1 1)" 'B operand|B operand|B operand|B operand'
  { cb f 1 8 '27 04:StaCurrentContextSlotNoCell [4]' '26 ff 02 01:StaContextSlotNoCell <context>, [2], [1]' \
    '17 02:LdaCurrentContextSlotNoCell [2]' '27 04:StaCurrentContextSlotNoCell [4]' \
    '26 f9 02 01:StaContextSlotNoCell r0, [2], [1]' '26 f9 04 00:StaContextSlotNoCell r0, [4], [0]' \
    'b7:Return'; } >"$d/cxnc"
  check "ctx: S-6 nocell counts every NoCell store (not a load), distinct its depth:slot keys, slots first-seen" \
    "$(cx "$d/cxnc" f 1 1 1)" 'R 19 0 5 2 1 8 0 0:4;1:2'
  { cb f 1 8 '27 f9:StaCurrentContextSlotNoCell r0' 'b7:Return'
    cb f 1 8 '26 02 01:StaContextSlotNoCell [2], [1]' 'b7:Return'
    cb f 1 8 '27 ff:StaCurrentContextSlotNoCell [1234567890]' 'b7:Return'
    cb f 1 8 '26 ff 02 01:StaContextSlotNoCell <context>, [2]' 'b7:Return'; } >"$d/cxncb"
  check "ctx: S-6 a NoCell store operand that is not [s] / rX, [s], [d] (1..9 digits) -> B operand" \
    "$(cx "$d/cxncb" f 1 1 1)" 'B operand|B operand|B operand|B operand'
  cb f 20 160 'd2:Star0' '1a f0:Star r15' '1a ef:Star r16' '00 1a 00 ff:Star.Wide r300' 'b7:Return' >"$d/cxstar"
  check "ctx: S-6 star16 counts Star rN with N >= 16 (not Star0, not r15; .Wide included)" \
    "$(cx "$d/cxstar" f 1 1 1)" 'R 10 0 0 0 20 160 2 -'
  { cb f 1 8 '15 01:LdaFancyContextSlot [1]' 'b7:Return'; cb f 1 8 '2a f9:PushCONTEXT r1' 'b7:Return'
    cb f 1 8 '2a f9:PushContext r1' 'b7:Return'; } >"$d/cxunl"
  check "ctx: S-7 an op naming context (any case) that is not in the list -> B unlisted <op>; a listed one reads" \
    "$(cx "$d/cxunl" f 1 1 1)" 'B unlisted LdaFancyContextSlot|B unlisted PushCONTEXT|R 3 0 0 0 1 8 0 -'
  { cb f 1 8 '2a f9:PushContextX r1' 'b7:Return'; cb f 1 8 '2a f9:XPushContext r1' 'b7:Return'; } >"$d/cxexact"
  check "ctx: S-7 the list match is exact and per major (PushContextX, XPushContext; ...WithCells on the 12.4 list)" \
    "$(cx "$d/cxexact" f 1 1 1)#$(cx "$d/cxctx2" f 0 0 0 "$CTX_OPS_12_4")" \
    'B unlisted PushContextX|B unlisted XPushContext#B unlisted CreateFunctionContextWithCells'
  cb f 1 8 '2a f9:PushContext r1' 'b7:Return' >"$d/cxpush"
  check "ctx: S-7 an empty list lists nothing (PushContext -> B unlisted)" "$(cx "$d/cxpush" f 1 1 1 '')" \
    'B unlisted PushContext'
  printf '%s\n' '         0x1 @ 0 : 00 27 00 01    StaCurrentContextSlotNoCell.Wide [256]' >"$d/cxbare"
  check "ctx: S-9 scan=1: a NoCell op -> S 1 (the golden body; a bare .Wide store line with no header)" \
    "$(awk -v scan=1 "$CTX_AWK" "$d/cxgold")#$(awk -v scan=1 "$CTX_AWK" "$d/cxbare")" 'S 1#S 1'
  check "ctx: S-9 scan=1: a NoCell name only in an operand, or no input -> S 0" \
    "$(awk -v scan=1 "$CTX_AWK" "$d/cxdecoy")#$(awk -v scan=1 "$CTX_AWK" /dev/null)" 'S 0#S 0'
  cxo=""; cxv=""
  for x in "$CTX_OPS_12_4" "$CTX_OPS_13_6" "$CTX_OPS_14_6" "$CTX_OPS_15_6"; do
    read -r -a cxa <<<"$x"; cxo="$cxo ${#cxa[@]}"
    if printf '%s\n' "${cxa[@]}" | LC_ALL=C sort -c -u 2>/dev/null; then cxo="$cxo/sorted"; fi
    case " $x " in *" CreateEvalContext "*|*" CreateWithContext "*) cxo="$cxo/evalwith" ;; esac
    if [[ " $x " == *" StaCurrentContextSlotNoCell "* && " $x " == *" StaContextSlotNoCell "* ]]; then cxv="${cxv}y"
    else cxv="${cxv}n"; fi
  done
  if [[ "$CTX_OPS_14_6" == "$CTX_OPS_15_6" ]]; then cxo="$cxo same"; fi
  check "ctx: S-7 lists: 12.4 / 13.6 / 14.6 / 15.6 hold 15 / 19 / 20 / 20 sorted ops, 14.6 == 15.6, no Eval / With" \
    "$cxo" ' 15/sorted 19/sorted 20/sorted 20/sorted same'
  check "ctx: S-7 lists: only 14.6 / 15.6 hold the NoCell store family (both stores)" "$cxv" nnyy
  cxt0=$'\nexpose-gc bool\nfunction-context-cells-max-size int\n'
  cxtf=$'\nexpose-gc bool\nfunction-context-cells bool\n'
  cxn="NOTE    NoCell opcode family absent on this node/V8; nocell reads '-' (not 0)"
  check "ctx: S-10 resolve: V8 14.6, a NoCell op seen, no flag row -> cap 1, show 1, the 14.6 list, no NOTE" \
    "$(cr 1 "$cxt0" 14.6.202.34-node.28)" '1 1 14.6 [] []'
  check "ctx: S-10 resolve: 14.6, none seen: the function-context-cells row -> cap 1; only a -max-size row -> absent" \
    "$(cr 0 "$cxtf" 14.6.202.34-node.28)#$(cr 0 "$cxt0" 14.6.202.34-node.28)" "1 1 14.6 [] []#0 0 14.6 [$cxn] []"
  cxo="$(cr 0 "$cxt0" 12.4.254.21-node.57)#$(cr 0 "$cxt0" 13.6.233.17-node.63)"
  cxo="$cxo#$(cr 1 "$cxt0" 15.6.75.50-node.11)#$(cr 0 "$cxt0" 15.6.75.50-node.11)"
  check "ctx: S-10 resolve: 12.4 / 13.6 absent -> own list, show 0, the absent NOTE; 15.6 -> own list, show = cap" \
    "$cxo" "0 0 12.4 [$cxn] []#0 0 13.6 [$cxn] []#1 1 15.6 [] []#0 0 15.6 [$cxn] []"
  cxv="] [NoCell capability present on V8"
  check "ctx: S-10 resolve: 12.4 / 13.6 with the capability present (seen, or the flag row) -> CTX_BAD (C-CAPCENSUS)" \
    "$(cr 1 "$cxt0" 12.4.254.21-node.57)#$(cr 0 "$cxtf" 13.6.233.17-node.63)" \
    "0 0 none [$cxv 12.4, whose census has no NoCell op]#0 0 none [$cxv 13.6, whose census has no NoCell op]"
  cxv="NOTE    NoCell census not captured for V8"
  check "ctx: S-10 resolve: an uncensused major (99.1, 11.3, 14.7) -> the 15.6 list, show 0, the census NOTE" \
    "$(cr 1 "$cxt0" 99.1.0)#$(cr 0 "$cxtf" 11.3.244.8)#$(cr 0 "$cxt0" 14.7.1)" \
    "1 0 15.6 [$cxv 99.1] []#1 0 15.6 [$cxv 11.3] []#0 0 15.6 [$cxv 14.7] []"
  cxo=""
  for x in '' 2 yes '1 ' 01; do cxo="$cxo$(cr "$x" "$cxtf" 14.6.1)#"; done
  check "ctx: S-10 resolve: SEEN not exactly 0 or 1 ('', 2, yes, '1 ', 01) -> CTX_BAD, cap 0" "$cxo" \
    "$(printf "0 0 none [] [NoCell seen flag '%s' is not 0 or 1]#" '' 2 yes '1 ' 01)"
  cxo=""
  for x in '' 14 14.6 v14.6.1 12345.6.1 14.6x; do cxo="$cxo$(cr 1 "$cxtf" "$x")#"; done
  check "ctx: S-10 resolve: a V8 version not <1..4 digits>.<1..4 digits>. (empty, 14, 14.6, v14.6.1, ...) -> CTX_BAD" \
    "$cxo" \
    "$(printf "0 0 none [] [V8 version '%s' does not start <major>.<minor>.]#" '' 14 14.6 v14.6.1 12345.6.1 14.6x)"
  check "ctx: S-10 resolve: an empty flag table (no name-type row) -> CTX_BAD, never read as absent" \
    "$(cr 1 '' 14.6.1)#$(cr 0 $'\n' 14.6.1)#$(cr 0 $'\n\n' 14.6.1)#" \
    "$(printf '0 0 none [] [no V8 flag table (--v8-options rows) to read the capability from]#%.0s' 1 2 3)"
  check "ctx: S-10 resolve is pure bash (PATH set to a missing dir: the same result)" \
    "$(PATH=/nonexistent-ctx-resolve; cr 0 "$cxtf" 14.6.202.34-node.28)" '1 1 14.6 [] []'
  # position markers (rows of l12-ctxfix, after the L12 G1 rows)
  # the first 27 bytes of a for-of loop's dump (its next() call has the marker s>); the length line is set to 27
  { hdr pickEach 36b86561bcf9; cat <<'EOF'
Bytecode length: 27
Parameter count 2
Register count 15
Frame size 120
   68 S> 0x148628b4b40 @    0 : 86 00             CreateEmptyArrayLiteral FBV[0]
         0x148628b4b42 @    2 : d2                Star0
   90 S> 0x148628b4b43 @    3 : bf 03 01 03       GetIterator a0, FBV[1], FBV[3]
         0x148628b4b47 @    7 : ce                Star4
         0x148628b4b48 @    8 : 33 f5 00 05       GetNamedProperty r4, [0:"next"], FBV[5]
         0x148628b4b4c @   12 : cf                Star3
         0x148628b4b4d @   13 : 12                LdaFalse
         0x148628b4b4e @   14 : cc                Star6
         0x148628b4b4f @   15 : 10                LdaTheHole
         0x148628b4b50 @   16 : c9                Star9
         0x148628b4b51 @   17 : 1b ff ef          Mov <context>, r10
         0x148628b4b54 @   20 : 11                LdaTrue
         0x148628b4b55 @   21 : cc                Star6
   85 s> 0x148628b4b56 @   22 : 66 f6 f5 07       CallProperty0 r3, r4, FBV[7]
         0x148628b4b5a @   26 : cd                Star5
EOF
  } >"$d/cxlows"
  ci 3 '   85 s> 0x1 @ 0 : 27 02    StaCurrentContextSlotNoCell [2]' '         0x3 @ 2 : b7    Return' >"$d/cxlownc"
  # e>: node 26 / 27 hold the string next to s>; no live dump has shown one
  ci 3 '   85 e> 0x1 @ 0 : 27 02    StaCurrentContextSlotNoCell [2]' '         0x3 @ 2 : b7    Return' >"$d/cxlowne"
  check "ctx: S-3 a line with the position marker s> or e> is read (a V8 14.6 for-of dump; a NoCell store)" \
    "$(cx "$d/cxlows" pickEach 1 1 1)#$(cx "$d/cxlownc" f 1 1 1)#$(cx "$d/cxlowne" f 1 1 1)" \
    'R 27 0 0 0 15 120 0 -#R 3 0 1 1 1 8 0 0:2#R 3 0 1 1 1 8 0 0:2'
  check "ctx: S-9 scan=1 behind the position marker s> or e>: the NoCell op is seen -> S 1" \
    "$(awk -v scan=1 "$CTX_AWK" "$d/cxlownc")#$(awk -v scan=1 "$CTX_AWK" "$d/cxlowne")" 'S 1#S 1'
  for x in '85 es>' '85 SS>' '85 s >' '85 ss>' '85 s' '85 >' '85 s>>' 's>' '85s>'; do
    ci 3 '   84 S> 0x1 @ 0 : 0c    LdaZero' "   $x 0x2 @ 1 : 0c    LdaZero" '         0x3 @ 2 : b7    Return'
  done >"$d/cxmark"
  check "ctx: S-3 a malformed position marker (es> SS> 's >' ss> s > s>>, no number, 85s>) is not read -> B gap" \
    "$(cx "$d/cxmark" f 1 1 1)" 'B gap|B gap|B gap|B gap|B gap|B gap|B gap|B gap|B gap'
  ci 3 '   84 S> 0x1 @ 0 : 0c    LdaZero' '   85 X> 0x2 @ 1 : 0c    LdaZero' '         0x3 @ 2 : b7    Return' \
    >"$d/cxmarkx"
  check "ctx: S-3 a capital that is not S or E (X>) is an unknown position marker: not read -> B gap" \
    "$(cx "$d/cxmarkx" f 1 1 1)" 'B gap'
  # --- the listing state and raw function names (after the rows above: the parity test reads an older stdout as a prefix) ---
  # sf OPERAND POOL: a whole listing of f, 5 bytes, one closure; the raw text after "<SharedFunctionInfo" in each place
  sf() {
    ci 5 "         0x1 @ 0 : 8b 02 00 02    CreateClosure [2:0x2 <SharedFunctionInfo$1" '         0x5 @ 4 : b7    Return' \
      'Constant pool (size = 1)' "           2: 0x2 <SharedFunctionInfo$2"
  }
  cn() { awk -v fn=f "$COUNT_AWK" "$d/$1"; }                                    # COUNT_AWK's line for f
  cxr() { awk -v fn=f -v cap=1 -v ops="$CTX_OPS_14_6" "$CTX_AWK" "$d/$1" | sed 's/^R .*/R/' | paste -sd'|' -; }
  sf $' a\nb>], FBV[0], #2' ' g>' >"$d/nmop"; sf ' g>], FBV[0], #2' $' a\nb>' >"$d/nmpool"
  check "count: a function name not closed on its line counts bad (in an operand | in the constant pool)" \
    "$(cn nmop)|$(cn nmpool)" '2 1 5|2 1 5'
  sf $' a>], x, y>\nb>], FBV[0], #2' ' g>' >"$d/nmop2"; sf ' g>], FBV[0], #2' $' a>], FBV[0], #2\nb>' >"$d/nmpool2"
  check "count: a first line that only looks closed counts bad (a> in an operand | a>], FBV[0], #2 in the pool)" \
    "$(cn nmop2)|$(cn nmpool2)" '2 1 5|2 1 5'
  { sf '>], FBV[0], #2' '>'; sf ' a > b>], FBV[0], #2' ' a > b>'; sf ' g>], [0], #2' ' g>'
    sf ' g>]' ' g>' | sed 's/(size = 0)$/(size = 16)/'
    ci 5 '         0x1 @ 0 : 13 00    LdaConstant [0:0x2 <String[21]: #<SharedFunctionInfo a>]' \
      '         0x3 @ 2 : b8 01    ThrowReferenceErrorIfHole [1:"<SharedFunctionInfo a"]' '         0x5 @ 4 : b7    Return' \
      'Constant pool (size = 2)' '           0: 0x2 <String[21]: #<SharedFunctionInfo a>' '           1: 0x3 <String[3]: #a <SharedFunctionInfo'
    ci 8 '         0x1 @ 0 : 00 8b 2d 01 00 00 02 CreateClosure.Wide [301:0x2 <SharedFunctionInfo g>], FBV[0], #1a' \
      '         0x8 @ 7 : b7    Return'; } >"$d/nmok"
  check "count: names that close stay readable (none, 'a > b', [0] for FBV[0], an operand that ends '>]', strings holding the words, .Wide)" \
    "$(cn nmok)" '6 0 5,5,5,5,5,8'
  { sf ' g>]' ' g>' | sed '$d'; sf ' g>]' ' g>'; } >"$d/nmff"
  { sf ' g>]' ' g>' | sed '$d'; hdr g 2; echo 'Bytecode length: 7'; ht; } >"$d/nmfg"
  { hdr f 1; hdr g 2; echo 'Bytecode length: 7'; ht; } >"$d/nmfh"   # no line between: g's length is never read as f's
  check "count: a header inside an open listing (no 'Handler Table' line yet) counts bad, whatever its name (f f | f g | f g, no length)" \
    "$(cn nmff)|$(cn nmfg)|$(cn nmfh)" '3 1 5,5|2 1 5|2 2 -'
  { sf ' g>]' ' g>'; ht; } >"$d/nmst"
  check "count: a 'Handler Table' line with no listing open counts bad" "$(cn nmst)" '2 1 5'
  check "ctx: S-1 a function name not closed on its line -> B unclosed (in an operand; in the constant pool)" \
    "$(cxr nmop)#$(cxr nmpool)" 'B unclosed|R#B unclosed|R'
  check "ctx: S-1 a header inside an open listing -> B early (it ends the open record)" "$(cxr nmfg)" 'R|B early'
  check "ctx: S-1 a 'Handler Table' line with no listing open -> B stray" "$(cxr nmst)" 'R|B stray'
  { sf ' g>]' ' g>'; echo '         0x6 @ 5 : 90 f7 02    CreateWithContext r2, [2]'
    sf ' g>]' ' g>'; echo 'Register count 1'; sf ' g>]' ' g>'; echo 'Frame size 8'; } >"$d/nmtail"
  check "ctx: S-1 a record ends at its 'Handler Table' line (an instruction, Register count, Frame size after it: not read)" \
    "$(cxr nmtail)" 'R|R|R'
  cxo=""
  for x in nmop nmpool nmop2 nmpool2 nmok nmff nmfg nmfh nmst nmtail; do
    cxv=$(awk -v fn=f -v cap=1 -v ops="$CTX_OPS_14_6" "$CTX_AWK" "$d/$x" | wc -l); cxn=$(cn "$x"); cxo="$cxo ${cxn%% *}=${cxv// /}"
  done
  check "ctx: S-1 COUNT_AWK's n = the line count, on the raw-name and listing-state inputs" \
    "$cxo" ' 2=2 2=2 2=2 2=2 6=6 3=3 2=2 2=2 2=2 3=3'
  cxo=""
  for x in '12_4:StaScriptContextSlot <context>, [3], [1]' '13_6:LdaScriptContextSlot <context>, [3], [1]' \
    '13_6:StaScriptContextSlot <context>, [3], [1]' '13_6:LdaLookupScriptContextSlot [2], [3], [1]' \
    '13_6:LdaLookupScriptContextSlotInsideTypeof [2], [3], [1]' '14_6:LdaLookupContextSlot [2:"top1"], [2], [1]' \
    '14_6:LdaLookupContextSlotInsideTypeof [2:"top1"], [2], [1]' '15_6:LdaLookupContextSlot [2:"top1"], [2], [1]' \
    '15_6:LdaLookupContextSlotInsideTypeof [2:"top1"], [2], [1]'; do
    cb f 1 8 "2c 02 03 01:${x#*:}" 'b7:Return' >"$d/cxd6"; cxv=1; if [[ $x == 12_4:* || $x == 13_6:* ]]; then cxv=0; fi
    cxn="CTX_OPS_${x%%:*}"; cxo="$cxo$(cx "$d/cxd6" f $cxv $cxv $cxv "${!cxn}" | cut -d' ' -f1,3-5)#"
  done
  check "ctx: S-7 the depth script-context ops and the eval lookups are listed per major and move no column (ctx nocell distinct)" \
    "$cxo" 'R 0 - -#R 0 - -#R 0 - -#R 0 - -#R 0 - -#R 0 0 0#R 0 0 0#R 0 0 0#R 0 0 0#'
  rm -rf "$d"; echo
  if [[ $fails -eq 0 && $oks -gt 0 ]]; then echo "self-test: $oks check(s) ok"; return 0; fi
  echo "self-test: $((fails > 0 ? fails : 1)) check(s) FAILED"; return 1
}

# ---------------------------------------------------------------------------------------------
# options (every check below runs before any node is spawned; the --v8-flags allowlist, lib/v8flags.sh, the
# --node-version gate and the limits check run after the --version spawn, at the marker line below and after it)
# ---------------------------------------------------------------------------------------------
FNLIST=""; MAXLIST=""; WANT_VER=""; RUNS=2; NODE_BIN="${NODE:-node}"; V8FLAGS=""; OUT=""
SELFTEST=0; FIXTURES=""; POS=(); GOTOPT=" "; DIFFMODE=0; CONTEXT=0; SLOTS=0
BEFORE_REF=""; AFTER_REF=""; BEFORE_FILE=""; AFTER_FILE=""; MODULE=""; DRIVER=""; REPO=""; STAGED=0; OUT_NAMES=""
OPTS="--fn --max --node-version --runs --node --v8-flags --out --self-test --fixtures --help --diff --before-ref --after-ref --before --after --module --driver --repo --context --slots"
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
    --diff)
      [[ $EQ -eq 0 ]] || die "$a takes no value"
      [[ "$GOTOPT" != *" $a "* ]] || die "$a given twice"
      GOTOPT="$GOTOPT $a "; DIFFMODE=1 ;;
    --context|--slots)
      [[ $EQ -eq 0 ]] || die "$a takes no value"
      [[ "$GOTOPT" != *" $a "* ]] || die "$a given twice"
      GOTOPT="$GOTOPT $a "
      if [[ "$a" == --context ]]; then CONTEXT=1; else SLOTS=1; fi ;;
    --fn|--max|--node-version|--runs|--node|--v8-flags|--out|--fixtures|--before-ref|--after-ref|--before|--after|--module|--driver|--repo)
      [[ "$GOTOPT" != *" $a "* ]] || die "$a given twice (give one comma list)"
      GOTOPT="$GOTOPT $a "
      if [[ $EQ -eq 0 ]] && ! need "$@"; then shift; fi
      [[ -n "$v" ]] || die "$a needs a non-empty value"
      case "$a" in
        --fn) FNLIST="$v" ;; --max) MAXLIST="$v" ;; --node-version) WANT_VER="$v" ;; --runs) RUNS="$v" ;;
        --node) NODE_BIN="$v" ;; --v8-flags) V8FLAGS="$v" ;; --out) OUT="$v" ;; --fixtures) FIXTURES="$v" ;;
        --before-ref) BEFORE_REF="$v" ;; --after-ref) AFTER_REF="$v" ;; --before) BEFORE_FILE="$v" ;; --after) AFTER_FILE="$v" ;;
        --module) MODULE="$v" ;; --driver) DRIVER="$v" ;; --repo) REPO="$v" ;;
      esac ;;
    -*$'\n'*|-*$'\r'*) nl_refuse "unknown option" "$a" ;;   # G-X6 (ruling Q-B75-NONPATH): never echo the option name
    -*) die "unknown option $a$(hint "$a") (see --help)" ;;
    *) POS+=("$a") ;;
  esac
  shift
done

if [[ $SELFTEST == 1 ]]; then
  g="${GOTOPT// --fixtures /}"
  [[ -z "${g// /}" && ${#POS[@]} -eq 0 ]] || die "--self-test takes only --fixtures DIR"
  nl_refuse "--fixtures" "$FIXTURES"   # G-X6 (ruling Q-B75-NONPATH): the raw --fixtures value, before the refusal below prints it
  if [[ -n "$FIXTURES" ]]; then [[ -d "$FIXTURES" && -r "$FIXTURES" && -x "$FIXTURES" ]] || die "--fixtures: not a readable directory: $FIXTURES"; fi
  if self_test; then FINAL=1; exit 0; else FINAL=1; exit 1; fi
fi
[[ -z "$FIXTURES" ]] || die "--fixtures goes with --self-test"
[[ "$FNLIST$MAXLIST$V8FLAGS" != *$'\n'* ]] || die "--fn / --max / --v8-flags: a newline is not allowed"
for p in ${POS[@]+"${POS[@]}"} "$OUT"; do [[ "$p" != *$'\n'* ]] || die "DRIVER / --out: a newline is not allowed (it would forge report lines)"; done
# G-X6 (ruling Q-B75-NONPATH): the raw non-path values, before any refusal prints them (a CR in each; a newline in
# --node-version, --runs and --node)
nl_refuse "--fn" "$FNLIST"
nl_refuse "--max" "$MAXLIST"
nl_refuse "--node-version" "$WANT_VER"
nl_refuse "--runs" "$RUNS"
nl_refuse "--v8-flags" "$V8FLAGS"
nl_refuse "--node" "$NODE_BIN"
[[ $DIFFMODE == 0 || -z "$MAXLIST" ]] || die "--diff and --max are exclusive: --diff compares two DRIVERs with --fn LIST, --max gates one"
[[ $CONTEXT == 0 || -z "$MAXLIST" ]] || die "--context and --max are exclusive: --context reports on --fn LIST, --max gates its own fn=N list"
[[ $SLOTS == 0 || $CONTEXT == 1 ]] || die "--slots goes only with --context"
if [[ -n "$BEFORE_REF$AFTER_REF$BEFORE_FILE$AFTER_FILE" ]]; then STAGED=1; fi
[[ $STAGED == 0 || $DIFFMODE == 1 ]] || die "--before-ref/--after-ref and --before/--after need --diff (ref and file modes are diff modes)"
[[ $STAGED == 1 || -z "$DRIVER$MODULE$REPO" ]] || die "--driver / --module / --repo go only with --before-ref/--after-ref or --before/--after (and --diff)"

[[ -n "$FNLIST$MAXLIST" ]] || die "need --fn LIST (report) or --max fn=N[,fn=N] (gate) (see --help)"
[[ -z "$FNLIST" || -z "$MAXLIST" ]] || die "--fn (report) and --max (gate) are exclusive: give one"
[[ "$FNLIST$MAXLIST" != ,* && "$FNLIST$MAXLIST" != *, && "$FNLIST$MAXLIST" != *,,* ]] \
  || die "--fn / --max: empty entry (stray comma)"
TARGETS=(); MAXES=()
if [[ -n "$MAXLIST" ]]; then
  IFS=, read -r -a ENTS <<<"$MAXLIST"
  for e in ${ENTS[@]+"${ENTS[@]}"}; do
    [[ "$e" == *=* ]] || die "--max entries are fn=N, got '$e'"
    n="${e#*=}"
    [[ "$n" =~ ^[0-9]{1,9}$ ]] || die "--max ${e%%=*}: N must be an integer of 1..9 digits, got '$n'"
    TARGETS+=("${e%%=*}"); MAXES+=("$((10#$n))")
  done
  [[ -n "$WANT_VER" ]] || die "gate mode (--max) needs --node-version vX.Y.Z: the node version the maxima were taken on"
else
  IFS=, read -r -a TARGETS <<<"$FNLIST"
fi
[[ ${#TARGETS[@]} -gt 0 ]] || die "no function named (--fn / --max is empty)"
SEEN="|"; SEENL="|"
for t in "${TARGETS[@]}"; do
  [[ "$t" =~ $FN_RE ]] || die "fn must be a short V8 function name (e.g. read, get value; never Store.read), got '$t'"
  [[ "$SEEN" != *"|$t|"* ]] || die "fn '$t' is given twice"
  SEEN="$SEEN$t|"
  if [[ -n "$OUT" ]]; then
    tl=$(printf '%s' "$t" | LC_ALL=C tr 'A-Z' 'a-z')
    [[ "$SEENL" != *"|$tl|"* ]] || die "--out: two fn names equal up to case ('$t'): raw/<fn>.<k>.txt would be one file on a case-insensitive file system"
    SEENL="$SEENL$tl|"
  fi
done
[[ -z "$WANT_VER" || "$WANT_VER" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "--node-version must be vX.Y.Z (a release version: a prerelease or nightly node, whose --version carries a suffix such as -alpha.0, cannot be gated), got '$WANT_VER'"
[[ "$RUNS" =~ ^[0-9]{1,2}$ ]] && RUNS=$((10#$RUNS)) && [[ $RUNS -ge 2 && $RUNS -le 20 ]] \
  || die "--runs must be an integer in [2, 20] (null control), got '$RUNS'"
read -r -a V8_EXTRA <<<"$V8FLAGS" || true
[[ -z "$V8FLAGS" || ${#V8_EXTRA[@]} -gt 0 ]] || die "--v8-flags needs at least one flag, got only blanks"
for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
  [[ "$f" == --[A-Za-z]* ]] || die "--v8-flags takes flags only (each starts with -- and a letter), got '$f'"
  g="${f//_/-}"
  [[ "$g" != *print-bytecode* ]] || die "--v8-flags must not set $f: the probe sets --print-bytecode itself"
  case "$g" in
    --require*|--import*|--loader*|--experimental-loader*)
      die "--v8-flags must not set $f: it loads a module of yours into the measured process (a preload or a module loader)" ;;
    --env-file*|--experimental-config-file*|--experimental-default-config-file*)
      die "--v8-flags must not set $f: it loads environment variables or node options from a file (e.g. a NODE_OPTIONS preload) into the measured process" ;;
    --eval*|--print*)
      die "--v8-flags must not set $f: it runs code of yours in the measured process instead of the driver (--eval / --print: node evaluates it and the driver becomes argv), or prints V8 internals into the measured run (V8's --print-* flags)" ;;
  esac
  g="${g#--}"; g="${g%%=*}"; g="${g#no}"; g="${g#-}"
  case "$g" in
    max*inlined*bytecode*)
      [[ "$f" =~ ^--[^=]+=[0-9]{1,9}$ && "${f:2:2}" != no ]] || die "--v8-flags: $f needs =N (an integer of 1..9 digits)" ;;
    reserve*inline*budget*)
      [[ "$f" =~ ^--[^=]+=[0-9]{1,9}(\.[0-9]{1,9})?$ && "${f:2:2}" != no ]] || die "--v8-flags: $f needs =X (a decimal number, e.g. 1.2)" ;;
  esac
done
[[ "$OUT" != -* ]] || OUT="./$OUT"
nl_refuse "DRIVER" ${POS[@]+"${POS[@]}"}   # the raw DRIVER values, before any refusal prints them (G-X6, ruling Q-B75-FFSCOPE)
[[ -z "$OUT" ]] || nl_refuse "--out" "$OUT"   # the raw --out value, before any refusal prints it (G-X6, rulings Q-B75-FFSCOPE, Q-B75-FFBBSTAGE)
if [[ $DIFFMODE == 1 && $STAGED == 1 ]]; then
  nl_refuse "the cwd" "$PWD"   # early cwd check (Q-B68-STAGECWD): stage_check prints $REPO in its refusals
  stage_check   # lib/stage.sh: every ref / file refusal, before any disk write
elif [[ $DIFFMODE == 1 ]]; then
  [[ ${#POS[@]} -eq 2 ]] || die "--diff needs exactly two DRIVER files (BEFORE AFTER), got ${#POS[@]} (see --help)"
  [[ -f "${POS[0]}" && -r "${POS[0]}" ]] || die "DRIVER (before) not found (or not a readable file): ${POS[0]}"
  [[ -f "${POS[1]}" && -r "${POS[1]}" ]] || die "DRIVER (after) not found (or not a readable file): ${POS[1]}"
  DRV_B_DIR=$(cd -- "$(dirname -- "${POS[0]}")" && pwd); DRV_B_BASE=$(basename -- "${POS[0]}")
  [[ "$DRV_B_DIR/$DRV_B_BASE" -ef "${POS[0]}" ]] || die "DRIVER (before): cannot resolve the directory of ${POS[0]} (a symlink before '..'?)"
  DRV_A_DIR=$(cd -- "$(dirname -- "${POS[1]}")" && pwd); DRV_A_BASE=$(basename -- "${POS[1]}")
  [[ "$DRV_A_DIR/$DRV_A_BASE" -ef "${POS[1]}" ]] || die "DRIVER (after): cannot resolve the directory of ${POS[1]} (a symlink before '..'?)"
  SHA_B=$(sha8 "$DRV_B_DIR/$DRV_B_BASE"); SHA_A=$(sha8 "$DRV_A_DIR/$DRV_A_BASE")
  DESC_B="${DRV_B_DIR%/}/$DRV_B_BASE  sha256/8 $SHA_B"; DESC_A="${DRV_A_DIR%/}/$DRV_A_BASE  sha256/8 $SHA_A"
else
  [[ ${#POS[@]} -eq 1 ]] || die "need exactly one DRIVER file, got ${#POS[@]} (see --help)"
  [[ -f "${POS[0]}" && -r "${POS[0]}" ]] || die "DRIVER not found (or not a readable file): ${POS[0]}"
  DRV_DIR=$(cd -- "$(dirname -- "${POS[0]}")" && pwd); DRV_BASE=$(basename -- "${POS[0]}")
  [[ "$DRV_DIR/$DRV_BASE" -ef "${POS[0]}" ]] || die "DRIVER: cannot resolve the directory of ${POS[0]} (a symlink before '..'?)"
fi
# resolve the binary ONCE, from the caller's cwd: every spawn (--version, --v8-options, each probe in its driver dir)
# runs this absolute path, so a relative PATH entry can never pick a different node per cwd. A name with a slash is a
# path (never looked up on PATH): it goes straight to the -f / -x check, so a directory is named as such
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
# G-X6 (ruling Q-B66-X6): every path the report prints, refused before the first spawn or write if it holds a newline or a
# CR (it would forge report lines): the cwd, --node, the drivers and the name --out resolves to (nl_refuse, nl_dir)
nl_refuse "the cwd" "$PWD"
nl_refuse "--node (resolved)" "$NODE_BIN"
if [[ $DIFFMODE == 0 ]]; then nl_refuse "DRIVER (resolved)" "$DRV_DIR" "$DRV_BASE"
elif [[ $STAGED == 0 ]]; then nl_refuse "DRIVER (resolved)" "$DESC_B" "$DESC_A"; fi   # ref / file mode: stage_check
[[ -z "$OUT" ]] || nl_dir "--out (resolved)" "$OUT"
if [[ -n "$OUT" ]]; then
  # refuse before any write: an unreadable raw/ fools the emptiness test below; a symlinked report.txt redirects the write
  [[ ! -e "$OUT/raw" || ( -r "$OUT/raw" && -x "$OUT/raw" ) ]] || die "--out: $OUT/raw is not readable"
  [[ ! -L "$OUT/raw" ]] || die "--out: $OUT/raw is a symlink (refused: the writes would follow it)"
  [[ ! -e "$OUT/raw" || -w "$OUT/raw" ]] || die "--out: $OUT/raw is not writable"
  rep_refuse ${POS[@]+"${POS[@]}"} "$DRIVER" "$BEFORE_FILE" "$AFTER_FILE"
  [[ ! -L "$OUT/report.txt" ]] || die "--out: $OUT/report.txt is a symlink (refused: the write would follow it)"
  # Q-FIFO (b46): a FIFO / device / directory report.txt passes the checks around this line, and the empty-report write
  # below would block on a FIFO with no reader: only a writable regular file, or none in a writable (or absent) DIR
  [[ ( -f "$OUT/report.txt" && -w "$OUT/report.txt" ) || ( ! -e "$OUT/report.txt" && ( ! -e "$OUT" || -w "$OUT" ) ) ]] || die "--out: cannot write $OUT/report.txt"
  [[ ! -f "$OUT/report.txt" ]] || { RL=$(find "$OUT/report.txt" -links +1 2>/dev/null) && [[ -z "$RL" ]]; } || die "--out: $OUT/report.txt has another hard link (refused: the write would change that file too)"
  mkdir -p -- "$OUT/raw" 2>/dev/null || die "--out: cannot create $OUT/raw"
  # keep the logical name when it is the directory just created; a symlink before '..' -> the physical one
  OUT_L=$(cd -- "$OUT" && pwd); [[ "$OUT_L" -ef "$OUT" ]] || OUT_L=$(cd -P -- "$OUT" && pwd -P); OUT=$OUT_L
  nl_refuse "--out (resolved)" "$OUT"   # backstop (G-X6): a name the pre-spawn replay could not foresee
  [[ -z "$(ls -A "$OUT/raw")" ]] || die "--out: $OUT/raw is not empty (give a new or empty DIR)"
  REPORT="$OUT/report.txt"; { : >"$REPORT"; } 2>/dev/null || die "--out: cannot write $REPORT"
else
  REPORT=/dev/null   # no report file without --out; the temp files are removed right after, so no file is left on disk
fi
bb_head() { # 1 = the run head after stage_write; 0 = the mismatch exit (a ref / file run has staged nothing yet: no before / after / driver / NOTE line)
  say "bytecode-budget  node $GOT_VER  $NODE_BIN  (NODE_OPTIONS, NODE_V8_COVERAGE, NODE_COMPILE_CACHE, NODE_REDIRECT_WARNINGS stripped)"
  if [[ $DIFFMODE == 1 ]]; then
    if [[ $STAGED != 1 || $1 == 1 ]]; then
      say "before  $DESC_B"
      say "after   $DESC_A"
    fi
    if [[ $STAGED == 1 && $1 == 1 ]]; then
      say "driver  $DESC_D"
      if [[ $STAGE_SAME == 1 ]]; then say "NOTE    before and after modules are byte-identical: this run is a null control (expect SAME)"; fi
    fi
  else
    say "driver  ${DRV_DIR%/}/$DRV_BASE"
  fi
  say "mode    $MODE  runs $RUNS  v8 flags ${V8FLAGS:+$V8FLAGS }--no-flush-bytecode --print-bytecode --print-bytecode-filter=<fn>"
  if [[ -n "$OUT" ]]; then say "out     $OUT"; fi
}

# ---------------------------------------------------------------------------------------------
# node version (S-6): checked before any probe
# ---------------------------------------------------------------------------------------------
# --- every pre-spawn refusal is above this line (so are raw/ and the empty report.txt; raw/before, raw/after and stage/ are made below, after the version check); spawns start here: --version, --v8-options (the --v8-flags allowlist: refusals exit 2 here, 0 measured runs), --v8-options (limits), with --context -p process.versions.v8, the baseline (past the limits; none on a mismatch or a refusal), then the runs ---
GOT_VER=$(env -u NODE_OPTIONS -u NODE_COMPILE_CACHE "$NODE_BIN" --version 2>/dev/null) || die "cannot run $NODE_BIN --version"
v8fl_check "$NODE_BIN"
if [[ -n "$MAXLIST" ]]; then MODE="gate (maxima for node $WANT_VER)"; elif [[ $DIFFMODE == 1 ]]; then MODE="diff"; else MODE="report"; fi
if [[ $STAGED == 1 ]]; then MODE="diff ($STAGE_MODE)"; fi
if [[ -n "$WANT_VER" && "$GOT_VER" != "$WANT_VER" ]]; then
  bb_head 0
  for t in "${TARGETS[@]}"; do
    if [[ -n "$MAXLIST" ]]; then w="the maxima are for $WANT_VER"; else w="--node-version is $WANT_VER"; fi
    say "  $t: NO-VERDICT -- node version mismatch: $NODE_BIN --version is $GOT_VER, $w"
  done
  say "VERDICT NO-VERDICT"
  FINAL=1; exit 2
fi
if [[ -n "$OUT" && $DIFFMODE == 1 ]]; then mkdir "$OUT/raw/before" "$OUT/raw/after" 2>/dev/null || die "--out: cannot create $OUT/raw/before and $OUT/raw/after"; fi
if [[ $STAGED == 1 ]]; then
  stage_write   # lib/stage.sh: OUT/stage/before and OUT/stage/after, each the module + the driver
  DRV_B_DIR=$(dirname "$DRV_B"); DRV_B_BASE=$(basename "$DRV_B")
  DRV_A_DIR=$(dirname "$DRV_A"); DRV_A_BASE=$(basename "$DRV_A")
fi
bb_head 1

# ---------------------------------------------------------------------------------------------
# limits (from this node binary, then --v8-flags overrides)
# ---------------------------------------------------------------------------------------------
LIMITS=$(env -u NODE_OPTIONS -u NODE_COMPILE_CACHE "$NODE_BIN" --v8-options 2>/dev/null | awk "$LIMITS_AWK") || die "cannot run $NODE_BIN --v8-options"
for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
  case "$f" in --max*inlined*bytecode*=*|--reserve*inline*budget*=*)
    f="${f#--}"; f="${f//_/-}"; LIMITS=$(printf '%s\n%s\n' "$LIMITS" "$f") ;;
  esac
done
# lim VAR KEY DEFAULT: VAR = this binary's value (or the last --v8-flags override). A limit the binary does not
# report falls back to the node 26 default and is listed in ASSUMED, which the report prints as a NOTE.
ASSUMED=""
lim() {
  local v
  v=$(printf '%s\n' "$LIMITS" | awk -F= -v k="$2" '$1 == k { v = $2 } END { print v }')
  if [[ -z "$v" ]]; then v="$3"; ASSUMED="$ASSUMED $2=$3"; fi
  printf -v "$1" '%s' "$v"   # bash >= 3.1, so macOS /bin/bash 3.2 too
}
lim TF_SMALL max-inlined-bytecode-size-small 30; lim TF_SMALL_HN max-inlined-bytecode-size-small-with-heapnum-in-out 75
lim TF_ONE max-inlined-bytecode-size 460; lim TF_CUM max-inlined-bytecode-size-cumulative 920
lim SCALE reserve-inline-budget-scale-factor 1.2
lim MG_SMALL max-maglev-inlined-bytecode-size-small 27; lim MG_ONE max-maglev-inlined-bytecode-size 100
lim MG_EAGER max-maglev-eager-inlined-bytecode-size 30
lim MG_CUM max-maglev-inlined-bytecode-size-cumulative 920
a=""; for f in $ASSUMED; do case "$f" in max-inlined-bytecode-size-cumulative=*|reserve-inline-budget-scale-factor=*|max-maglev-inlined-bytecode-size-cumulative=*) ;; *) a="$a $f" ;; esac; done; ASSUMED=$a
for f in TF_SMALL TF_SMALL_HN TF_ONE MG_EAGER MG_SMALL MG_ONE; do
  [[ "${!f}" =~ ^[0-9]{1,9}$ ]] || die "inlining limit $f='${!f}' is not an integer (check --v8-flags)"
  printf -v "$f" '%s' "$((10#${!f}))"
done
say "limits  TurboFan small<=$TF_SMALL (<=$TF_SMALL_HN if a HeapNumber may cross) single<=$TF_ONE | Maglev eager (greedy small)<$MG_EAGER small<=$MG_SMALL single<$MG_ONE"
if [[ -n "$ASSUMED" ]]; then
  say "NOTE    limits not reported by this node binary, ASSUMED (node 26 defaults; crossings may be wrong):$ASSUMED"
fi
[[ $CONTEXT == 1 ]] || say ""

# ---------------------------------------------------------------------------------------------
# probe: fn x runs, each reduced to "<driver exit> <count> <bad> <lengths>"
# ---------------------------------------------------------------------------------------------
probe() { # fn k dir base rawrel: run the driver dir/base once (with --out the raw output goes to $OUT/raw/<rawrel>); sets PROBE_OUT
  local rc line st n t r a nrc=0 ar=0
  PROBE_CTX=""
  # stdout is a regular file, never a pipe: once JS touches process.stdout, libuv makes a pipe non-blocking and V8's C++
  # writes to a full pipe are dropped (EAGAIN), so a whole record vanishes while the run still ends cleanly. probe runs in
  # the main shell under set -e (a die here exits the tool): every step that may fail carries its own guard. The driver is
  # a background job the main shell waits for (drv_wait, lib/prologue.sh): a SIGINT / SIGTERM / SIGHUP kills it at once
  # (exec: $! is node itself) and the EXIT trap removes BB_TMP; `<&0` keeps the caller's stdin. The redirect sits on the
  # OUTER subshell, ahead of the cd, so a relative TMPDIR still names the same file
  BB_TMP=$(mktemp "${TMPDIR:-/tmp}/bytecode-budget.XXXXXX") || { PROBE_OUT="mktemp:$? "; BB_TMP=""; return 0; }
  ( cd "$3" && exec env -u NODE_OPTIONS "$NODE_BIN" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} --no-flush-bytecode --print-bytecode \
      --print-bytecode-filter="$1" "./$4" ) >"$BB_TMP" 2>&1 <&0 &
  drv_wait; nrc=$DRV_RC
  # the parse runs no driver; || true: set -e never cuts it short (its exits ride on the "@" line)
  if [[ -n "$OUT" ]]; then
    line=$(tee "$OUT/raw/$5" <"$BB_TMP" | tr '\000' '?' | awk -v fn="$1" "$COUNT_AWK"; printf '@ %s %s\n' "$nrc" "${PIPESTATUS[*]}") || true
  else
    line=$(tr '\000' '?' <"$BB_TMP" | awk -v fn="$1" "$COUNT_AWK"; printf '@ %s %s\n' "$nrc" "${PIPESTATUS[*]}") || true
  fi
  if [[ $CONTEXT == 1 ]]; then ctx_probe "$1"; fi
  # the file has been read (tee has already run, so raw/ never sees this): 64 KiB more fails if TMPDIR is still full now.
  # The brace silences a redirect-open failure too; an inline 2>/dev/null comes after the >> and would not
  { printf '%65536s' '' >>"$BB_TMP"; } 2>/dev/null || ar=$?
  rm -f -- "$BB_TMP" || true; BB_TMP=""
  # the pipeline's exits ride on a last "@ node [tee] tr awk" line, so a tee / tr / awk failure is never reported as the driver's
  st=${line##*$'\n'}
  if [[ "$line" == *$'\n'* ]]; then line=${line%$'\n'*}; else line=""; fi
  [[ "$st" =~ $ST_RE ]] || die "cannot read the exit status of the run of $3/$4 (got '$st')"
  n=${BASH_REMATCH[1]}; t=${BASH_REMATCH[2]# }; r=${BASH_REMATCH[3]}; a=${BASH_REMATCH[4]}
  if [[ $a != 0 ]]; then rc="awk:$a"; elif [[ $r != 0 ]]; then rc="tr:$r"; elif [[ -n $t && $t != 0 ]]; then rc="tee:$t"; else rc=$n; fi
  if [[ $ar != 0 && $rc != *:* ]]; then rc="append:$ar"; fi
  # the value the old $(probe ..) gave: "<rc> <line>" minus trailing newlines (a "mktemp:N " keeps its space)
  PROBE_OUT="$rc $line"
  while [[ "$PROBE_OUT" == *$'\n' ]]; do PROBE_OUT=${PROBE_OUT%$'\n'}; done
  return 0
}
PROBE_OUT=""; PROBE_CTX=""
# ctx_probe FN: the context records of the run in BB_TMP: sets PROBE_CTX to CTX_AWK's lines plus a last line
# "@ <tr exit> <awk exit>", which ctx_judge reads; PROBE_OUT and the exits judge() reads are not touched
ctx_probe() {
  PROBE_CTX=$(tr '\000' '?' <"$BB_TMP" | awk -v cap="$CTX_CAP" -v show="$CTX_SHOW" -v slots="$SLOTS" -v ops="$CTX_OPS" -v fn="$1" "$CTX_AWK"; printf '@ %s\n' "${PIPESTATUS[*]}") || true
}

# ---------------------------------------------------------------------------------------------
# baseline: the functions node compiles itself in a process that only prints (one spawn, main shell, past the limits)
# ---------------------------------------------------------------------------------------------
# --print-bytecode-filter matches node's own lazily compiled functions too, and no header says which script a function
# is from: a fn node compiles itself is NO-VERDICT (judge). The empty (anonymous) name is no name a --fn can ask for.
# shellcheck disable=SC2016
BASE_AWK='
index($0, "[generated bytecode for function: ") == 1 {
  s = substr($0, 35); cut = index(s, " (0x"); if (cut) s = substr(s, 1, cut - 1)
  if (s != "" && !seen[s]++) print s
}
'
# the temp file of base_list and of each probe (BB_TMP) goes on every exit path (die, set -e, a signal): this trap saves $?,
# turns set -e off FIRST (so neither a failing rm nor restoring a non-zero $? can cut the trap short), removes the file,
# then runs the script's own EXIT trap (lib/prologue.sh) with $? restored
BB_TMP=""
eval "set -- $(trap -p EXIT)"; old=${3:-}
# shellcheck disable=SC2064
trap "bb_rc=\$?; set +e; [[ -z \$BB_TMP ]] || rm -f -- \"\$BB_TMP\"; (exit \$bb_rc); $old" EXIT
base_list() { # sets BASE_NAMES ($'\n'name$'\n'name$'\n') or BASE_BAD (the reason); never exits: judge() reports it
  local brc=0 ar=0 names st re='^@ ([0-9]+) ([0-9]+)$'
  BB_TMP=$(mktemp "${TMPDIR:-/tmp}/bytecode-budget.XXXXXX") || { BASE_BAD="mktemp exited $?"; BB_TMP=""; return 0; }
  # a background job the main shell waits for (drv_wait, lib/prologue.sh): a SIGINT / SIGTERM / SIGHUP kills it at once
  # (exec: $! is node itself); stdin stays /dev/null, as before
  ( exec env -u NODE_OPTIONS "$NODE_BIN" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} --no-flush-bytecode --print-bytecode --print-bytecode-filter='*' \
    -e "console.log('')" ) >"$BB_TMP" 2>&1 </dev/null &
  drv_wait; brc=$DRV_RC
  names=$(tr '\000' '?' <"$BB_TMP" | awk "$BASE_AWK"; printf '@ %s\n' "${PIPESTATUS[*]}") || true
  if [[ $CONTEXT == 1 ]]; then ctx_scan; fi
  { printf '%65536s' '' >>"$BB_TMP"; } 2>/dev/null || ar=$?   # as in probe: TMPDIR must still have room
  rm -f -- "$BB_TMP" || true; BB_TMP=""
  st=${names##*$'\n'}
  if [[ "$names" == *$'\n'* ]]; then names=${names%$'\n'*}; else names=""; fi
  if ! [[ "$st" =~ $re ]]; then BASE_BAD="cannot read its exit status (got '$st')"
  elif [[ ${BASH_REMATCH[2]} != 0 ]]; then BASE_BAD="awk exited ${BASH_REMATCH[2]}"
  elif [[ ${BASH_REMATCH[1]} != 0 ]]; then BASE_BAD="tr exited ${BASH_REMATCH[1]}"
  elif [[ $ar != 0 ]]; then BASE_BAD="append exited $ar"
  elif [[ $brc != 0 ]]; then BASE_BAD="node exited $brc"
  elif [[ -z "$names" ]]; then BASE_BAD="it listed no function"
  else BASE_NAMES=$'\n'"$names"$'\n'; fi
  return 0
}

# ---------------------------------------------------------------------------------------------
# --context, before the first probe: this node's V8 version (one spawn), the NoCell capability, the head NOTE
# ---------------------------------------------------------------------------------------------
CTX_V8=""; CTX_SEEN=""; CTX_SCAN_BAD=""   # ctx_v8ver: the version; ctx_scan: 0 / 1 (NoCell op seen), or the reason
ctx_stop() { # WHY: no probe runs; every fn is NO-VERDICT with the one reason (main shell only: it exits the tool)
  local t
  say ""
  for t in "${TARGETS[@]}"; do say "  $t: NO-VERDICT -- context: $1"; done
  say ""
  say "VERDICT NO-VERDICT"
  FINAL=1; exit 2
}
ctx_v8ver() { # sets CTX_V8, one printable ASCII line that starts <1..4 digits>.<1..4 digits>., or stops the run
  local rc=0 why="" re='^[0-9]{1,4}\.[0-9]{1,4}\.' long='^[0-9]+\.[0-9]+\.'
  CTX_V8=$(env -u NODE_OPTIONS -u NODE_COMPILE_CACHE "$NODE_BIN" -p process.versions.v8 2>/dev/null </dev/null) || rc=$?
  if [[ $rc != 0 ]]; then why="node exited $rc"
  elif [[ -z "$CTX_V8" ]]; then why="it printed nothing"
  elif [[ "$CTX_V8" == *$'\n'* ]]; then why="it printed more than one line"
  elif [[ "$CTX_V8" == *[![:print:]]* ]]; then why="it printed a byte that is not printable ASCII"
  elif [[ "$CTX_V8" =~ $re ]]; then return 0
  elif [[ "$CTX_V8" =~ $long ]]; then why="a major or minor of 5 or more digits: '$CTX_V8'"
  else why="got '$CTX_V8'"; fi
  ctx_stop "cannot read this node's V8 version ($why)"
}
ctx_scan() { # called by base_list while BB_TMP still holds the baseline: sets CTX_SEEN, or CTX_SCAN_BAD (the reason)
  local o re='^@ ([0-9]+) ([0-9]+)$'
  CTX_SEEN=""; CTX_SCAN_BAD=""
  o=$(tr '\000' '?' <"$BB_TMP" | awk -v scan=1 "$CTX_AWK"; printf '@ %s\n' "${PIPESTATUS[*]}") || true
  if [[ "${o##*$'\n'}" =~ $re ]]; then
    if [[ ${BASH_REMATCH[2]} != 0 ]]; then CTX_SCAN_BAD="scan: awk exited ${BASH_REMATCH[2]}"; return 0; fi
    if [[ ${BASH_REMATCH[1]} != 0 ]]; then CTX_SCAN_BAD="scan: tr exited ${BASH_REMATCH[1]}"; return 0; fi
  fi
  case "$o" in
    $'S 0\n@ 0 0') CTX_SEEN=0 ;;
    $'S 1\n@ 0 0') CTX_SEEN=1 ;;
    *) CTX_SCAN_BAD="scan: got '${o//$'\n'/, }'" ;;
  esac
}
ctx_ready() { # after base_list: resolves the capability and ends the head (the NOTE, the empty line), or stops the run
  if [[ -n "$BASE_BAD" ]]; then
    # no list of node's own functions: judge() gives every fn the shipped reason. The empty flag only sets every CTX_*
    # (capability absent), so its CTX_BAD is not read
    ctx_resolve "" "$V8FL_TAB" "$CTX_V8"
    say ""; return 0
  fi
  [[ -z "$CTX_SCAN_BAD" ]] || ctx_stop "cannot read the NoCell capability from the baseline ($CTX_SCAN_BAD)"
  ctx_resolve "$CTX_SEEN" "$V8FL_TAB" "$CTX_V8"
  [[ -z "$CTX_BAD" ]] || ctx_stop "$CTX_BAD"
  if [[ -n "$CTX_NOTE" ]]; then say "$CTX_NOTE"; fi
  say ""
}

if [[ $CONTEXT == 1 ]]; then ctx_v8ver; fi
base_list
if [[ $CONTEXT == 1 ]]; then ctx_ready; fi

# ---------------------------------------------------------------------------------------------
# diff mode: per fn, runs k = 1..R alternate before / after; judge() each side, then the length multisets
# (with --context: ctx_cmp)
# ---------------------------------------------------------------------------------------------
if [[ $DIFFMODE == 1 ]]; then
  VERDICT=SAME
  for fn in "${TARGETS[@]}"; do
    r="${fn// /-}"; RB=(); RA=(); CB=(); CA=()
    for k in $(seq 1 "$RUNS"); do
      probe "$fn" "$k" "$DRV_B_DIR" "$DRV_B_BASE" "before/$r.$k.txt"; RB+=("$PROBE_OUT"); CB+=("$PROBE_CTX")
      probe "$fn" "$k" "$DRV_A_DIR" "$DRV_A_BASE" "after/$r.$k.txt"; RA+=("$PROBE_OUT"); CA+=("$PROBE_CTX")
    done
    diff_fn "$fn"
  done
  say ""
  say "VERDICT $VERDICT"
  FINAL=1; case "$VERDICT" in SAME) exit 0 ;; DIFF) exit 1 ;; *) exit 2 ;; esac
fi

if [[ -n "$MAXLIST" ]]; then VERDICT=WITHIN; else VERDICT=REPORTED; fi
i=0
for fn in "${TARGETS[@]}"; do
  max=""; [[ -z "$MAXLIST" ]] || max="${MAXES[$i]}"
  i=$((i + 1))
  RL=(); RC=()
  for k in $(seq 1 "$RUNS"); do probe "$fn" "$k" "$DRV_DIR" "$DRV_BASE" "${fn// /-}.$k.txt"; RL+=("$PROBE_OUT"); RC+=("$PROBE_CTX"); done
  judge "$fn" "$max" "${RL[@]}"
  if [[ "${RL[0]}" =~ $LINE_RE ]]; then
    read -r _ n _ lens <<<"${RL[0]}"
    say "  $fn: $n match(es): $lens"
    if [[ "$lens" != - ]]; then
      while IFS= read -r l; do say "    $l bytes: $(over_limits "$l")"; done < <(distinct "$lens")
    fi
  fi
  if [[ $CONTEXT == 1 ]]; then ctx_report "$fn"; fi
  say "  $fn: $JV -- $JWHY"
  VERDICT=$(vworst "$VERDICT" "$JV")
done
say ""
say "VERDICT $VERDICT"
FINAL=1
case "$VERDICT" in WITHIN|REPORTED) exit 0 ;; OVER) exit 1 ;; *) exit 2 ;; esac
