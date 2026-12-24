# ir-key-ruled.awk -- L8 G0 reference key (the G1 contract). Derived from the frozen ir-extract.awk by derive-key-awk.py.
# Run under LC_ALL=C (K2 replaces every BYTE outside [A-Za-z0-9_$.]). Changes against ir-extract.awk:
#   norm_meta = N1-N3 only (the FeedbackSource rewrite is gone, Q-L8-NORM (a)); new record
#   KEY   <unit> <fn> <key> <def>            ruled key K1-K5; <def> is informative, NOT part of the key
# ----- header of ir-extract.awk -----
# ir-extract.awk -- r-l8 probe extractor (POSIX awk, written from scratch; idea from csd-v4 run-phase-E.sh, our code)
# Input: node stdout with --trace-turbo-graph --trace-turbo-filter=<fn>.
# A unit = `Begin compiling method <fn> using TurboFan...` .. `Finished compiling method ...`.
# Kept section = the LAST section with Turboshaft body grammar (BLOCK / MERGE / LOOP B<n>) before `Instruction sequence`.
# Records (tab-separated after the tag):
#   BEGIN <unit> <raw Begin line>            every unit's Begin line verbatim (OSR / suffix shapes)
#   S     <unit> <idx> <is_ts> <banner>      every section before codegen, in order
#   U     <unit> <fn> <banner> <lines>       the kept section
#   BH    <unit> <raw block header>          block headers of the kept section
#   OP    <unit> <fn> <op> <normmeta> <def>  counted ops, normalized meta, def = 1 inside a deferred-marked block
#   RAW   <unit> <op> <rawmeta>              the same ops, meta NOT normalized (R2 normalizer teeth)
#   ALLOP <unit> <op>                        every op name of the kept section (census)
#   X     <reason>                           fail-closed diagnostics
function reset_unit() {
  in_unit = 0; cur_fn = ""; reached_cg = 0; in_cg = 0
  in_sec = 0; sec_banner = ""; sec_is_ts = 0; sec_n = 0; sec_idx = 0
  last_ts_banner = ""; last_ts_n = 0
  split("", sec_lines); split("", last_ts_lines)
}
function flush_sec(   i) {
  if (in_sec && !in_cg) {
    sec_idx++
    printf "S\t%d\t%d\t%d\t%s\n", units + 1, sec_idx, sec_is_ts, sec_banner
    if (sec_is_ts) {
      last_ts_banner = sec_banner; last_ts_n = sec_n
      split("", last_ts_lines)
      for (i = 1; i <= sec_n; i++) last_ts_lines[i] = sec_lines[i]
    }
  }
  in_sec = 0; sec_banner = ""; sec_is_ts = 0; sec_n = 0; split("", sec_lines)
}
function norm_meta(s) {
  gsub(/0x[0-9a-fA-F]+/, "0xADDR", s)
  gsub(/#[0-9]+/, "#ID", s)
  gsub(/[[:space:]]+/, " ", s)
  sub(/^ /, "", s); sub(/ $/, "", s)
  return s
}
function emit_unit(   i, ln, op, rest, meta, raw, p, def) {
  flush_sec()
  units++
  if (last_ts_n == 0) { printf "X\tunit=%d fn=%s no Turboshaft section\n", units, cur_fn; return }
  if (!reached_cg) { printf "X\tunit=%d fn=%s no Instruction sequence (codegen)\n", units, cur_fn; return }
  printf "U\t%d\t%s\t%s\t%d\n", units, cur_fn, last_ts_banner, last_ts_n
  # A1: id -> Constant meta map of the kept section (operand resolution)
  split("", cmeta)
  for (i = 1; i <= last_ts_n; i++) {
    ln = last_ts_lines[i]
    if (ln ~ /^[[:space:]]*[0-9]+:[[:space:]]+Constant\(\)\[/) {
      rest = ln; sub(/^[[:space:]]*/, "", rest); id = rest; sub(/:.*$/, "", id)
      p = index(rest, "["); cmeta[id] = substr(rest, p + 1)
    }
    if (ln ~ /[^ -~]/) nonascii++
  }
  def = 0
  for (i = 1; i <= last_ts_n; i++) {
    ln = last_ts_lines[i]
    if (ln ~ /^[[:space:]]*(MERGE|BLOCK|LOOP) B[0-9]+/) {
      printf "BH\t%d\t%s\n", units, ln
      def = (ln ~ /[Dd]eferred/) ? 1 : 0
      continue
    }
    if (ln ~ /^[[:space:]]*$/) continue
    if (ln ~ /^[[:space:]]*[0-9]+:[[:space:]]+[A-Za-z_][A-Za-z0-9_]*/) {
      rest = ln
      sub(/^[[:space:]]*[0-9]+:[[:space:]]+/, "", rest)
      op = rest
      sub(/[^A-Za-z0-9_].*$/, "", op)
      printf "ALLOP\t%d\t%s\n", units, op
      meta = ""; raw = ""
      p = index(rest, "[")
      if (p > 0) { raw = substr(rest, p); meta = norm_meta(raw) }
      if (op ~ /^Allocate/ || op == "DeoptimizeIf" || op == "Deoptimize" || op == "Call" || op == "FastApiCall" || op == "TailCall" || (op == "Store" && raw ~ /WriteBarrier/ && raw !~ /NoWriteBarrier/)) {
        if (op == "Store") op = "StoreWB"
        printf "OP\t%d\t%s\t%s\t%s\t%d\n", units, cur_fn, op, meta, def
        printf "RAW\t%d\t%s\t%s\n", units, op, raw
        printf "OPR\t%d\t%s\t%s\t%s\t%d\n", units, cur_fn, resolved_op(op, rest), resolved_meta(op, rest, meta), def
        nk = ruled_key(op, rest, raw, meta)
        if (op == "Call" && rest ~ /\)\[Code:/ && rest !~ /\)\[Code:Allocate/) { nc = operand(rest, 1); nb = "dyn"; if (nc ~ /<Code BUILTIN [A-Za-z0-9_]+>/) { nb = nc; sub(/^.*<Code BUILTIN /, "", nb); sub(/>.*$/, "", nb) }; nk = nk " stub=" nb }
        printf "KEY\t%d\t%s\t%s\t%d\n", units, cur_fn, nk, def
      }
    }
  }
}
# A1 operand resolution: operand k (1-based) of `Op(#a, #b, ...)` -> its Constant meta, or "" if not a constant
function operand(rest, k,   s, n, arr) {
  s = rest; sub(/^[A-Za-z0-9_]*\(/, "", s); sub(/\).*$/, "", s)
  n = split(s, arr, /, */)
  if (k > n) return ""
  s = arr[k]; sub(/^#/, "", s)
  return (s in cmeta) ? cmeta[s] : ""
}
function sanitize(s) { gsub(/[^A-Za-z0-9_$.]/, "?", s); return s }
function resolved_op(op, rest) {
  if (op == "Call" && rest ~ /\)\[Code:Allocate/) return "AllocCall"
  if (op == "Call" && rest ~ /\)\[JS:/) return "JSCall"
  return op
}
function resolved_meta(op, rest, meta,   c, s, b) {
  if (op == "Call" && rest ~ /\)\[Code:Allocate/) {
    c = operand(rest, 1); b = "dyn"
    if (c ~ /<Code BUILTIN [A-Za-z0-9_]+>/) { b = c; sub(/^.*<Code BUILTIN /, "", b); sub(/>.*$/, "", b) }
    c = operand(rest, 2); s = "dyn"
    if (c ~ /^word(32|64): [0-9]+\]/) { s = c; sub(/^word(32|64): /, "", s); sub(/\].*$/, "", s) }
    return b " size=" s
  }
  if (op == "Call" && rest ~ /\)\[JS:/) {
    c = operand(rest, 1); s = "dyn"
    if (c ~ /<JSFunction .+ \(sfi = /) { s = c; sub(/^[^<]*<JSFunction /, "", s); sub(/ \(sfi = .*$/, "", s); s = sanitize(s) }
    return meta " target=" s
  }
  return meta
}
# K1-K5. op is StoreWB for a Store with a write barrier; meta is raw after N1-N3.
function ruled_key(op, rest, raw, meta,   n, i, a, o) {
  if (op == "StoreWB") {                                  # K4: drop raw / tagged base / offset: N, keep the rest
    sub(/^\[/, "", meta); sub(/\]$/, "", meta)
    n = split(meta, a, /, /); o = ""
    for (i = 1; i <= n; i++) {
      if (a[i] == "raw" || a[i] == "tagged base" || a[i] ~ /^offset: -?[0-9]+$/) continue
      o = (o == "") ? a[i] : o ", " a[i]
    }
    return "StoreWB " o
  }
  if (op == "DeoptimizeIf" && raw ~ /^\[1[],]/) return "DeoptimizeIf [negated]"    # K5, node 22 print only
  if (op == "DeoptimizeIf" && raw ~ /^\[0[],]/) return "DeoptimizeIf [plain]"
  return resolved_op(op, rest) " " resolved_meta(op, rest, meta)                   # K1, K2, K3, K5 on v24+
}
BEGIN { units = 0; nonascii = 0; reset_unit() }
{ sub(/\r$/, "") }
/^Begin compiling method .* using TurboFan/ {
  if (in_unit) { printf "X\tnested Begin without Finished\n"; reset_unit() }
  in_unit = 1
  printf "BEGIN\t%d\t%s\n", units + 1, $0
  cur_fn = $0
  sub(/^Begin compiling method /, "", cur_fn)
  sub(/ using TurboFan.*$/, "", cur_fn)
  next
}
/^Finished compiling method / { if (in_unit) { emit_unit(); reset_unit() } ; next }
!in_unit { next }
/^---------------------------------------------------$/ { next }
/^----- / || /^--- / {
  flush_sec()
  b = $0
  gsub(/^-+ */, "", b); gsub(/ *-+$/, "", b)
  if (b ~ /^Instruction sequence/) { reached_cg = 1; in_cg = 1; next }
  if (!in_cg) { in_sec = 1; sec_banner = b; sec_is_ts = 0; sec_n = 0 }
  next
}
in_sec && !in_cg {
  if ($0 ~ /^[[:space:]]*(MERGE|BLOCK|LOOP) B[0-9]+/) sec_is_ts = 1
  sec_n++
  sec_lines[sec_n] = $0
}
END {
  printf "NONASCII\t%d\n", nonascii
  if (in_unit) printf "X\tunterminated unit fn=%s\n", cur_fn
  if (units == 0) printf "X\tzero TurboFan units\n"
}
