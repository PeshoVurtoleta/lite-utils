#!/usr/bin/env bash
# bytecode-context.prototype.sh -- standalone L12 research prototype (NOT shipped src/)
# Parses V8 --print-bytecode output (pinned with --no-flush-bytecode) to report and diff,
# per function, four deterministic properties:
#   1. Bytecode length (reusing src/bytecode-budget.sh:279-289 framing verbatim)
#   2. Function-context slot count (CreateFunctionContext / CreateFunctionContextWithCells [n])
#   3. *ContextSlotNoCell store count (StaCurrentContextSlotNoCell / StaContextSlotNoCell)
#      -- static boxing HAZARD indicator, never an allocation count; '-' when absent on Node
#   4. Register count (and Frame size diagnostic)
#
# Citations:
#   - Framing, header, length, glued, orphan rules: src/bytecode-budget.sh:279-289
#   - judge() / multiset diff / base_list() / probe(): src/bytecode-budget.sh:298-380, 1027-1104
#   - --v8-flags runtime allowlist: lib/v8flags.sh:1-54
#   - V8 opcodes: v8/v8 src/interpreter/bytecodes.h:98-160, 391-403; commit cd4911e5a4
#   - V8 CreateFunctionContextWithCells: v8/v8 src/interpreter/bytecode-array-builder.cc:1138-1147
#   - V8 CallRuntime [NewFunctionContext] fallback: v8/v8 src/interpreter/bytecode-generator.cc:9070-9096

set -euo pipefail
unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS NODE
unset CDPATH
export LC_ALL=C

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
SELF="$SCRIPT_DIR/$(basename "$0")"
ORACLE_DIR="$SCRIPT_DIR/probes/r1-oracles"

die() { printf 'error: %s\n' "$*" >&2; exit 2; }
say() { printf '%s\n' "$*"; }

usage() {
  cat <<'EOF'
Usage:
  bytecode-context.prototype.sh --fn LIST [options] DRIVER.mjs
  bytecode-context.prototype.sh --fn LIST --diff [options] BEFORE.mjs AFTER.mjs
  bytecode-context.prototype.sh --parse-only FILE --fn NAME [--nocell-cap 0|1]
  bytecode-context.prototype.sh --self-test [--awk BIN]

Options:
  --fn LIST          Comma-separated function names (exact match; no regex).
  --diff             Compare BEFORE.mjs and AFTER.mjs on the same node binary.
  --node BIN         Node binary (resolved once; default: node on PATH).
  --runs N           Runs per side (default: 2; >=2 enables deterministic null control).
  --v8-flags STR     Space-separated V8 tuning flags (allowlisted via --v8-options).
  --out DIR          Save raw --print-bytecode captures under DIR/raw/.
  --slots            Also display distinct NoCell (depth:slot) store keys in report/diff.
  --awk BIN          AWK binary to use (default: awk; e.g. /usr/bin/awk, mawk, gawk).
  --parse-only FILE  Parse an existing --print-bytecode capture (0 node spawns).
  --nocell-cap 0|1   Override NoCell capability for --parse-only (default: 1).
  --self-test        Run R1 hand-counted oracles + pre-spawn refusals + fake-node e2e.
  -h, --help         Show this help.

Exit codes:
  0  REPORTED (report mode) or SAME (diff mode) or self-test PASS
  1  DIFF (diff mode) or self-test FAIL
  2  NO-VERDICT (parse failure, unknown context opcode, missing fn, refusal, null-control drift)
EOF
}

# ---------------------------------------------------------------------------------------------
# POSIX awk programs (tested on BSD awk; strictly POSIX for mawk / gawk portability)
# ---------------------------------------------------------------------------------------------

# Reuses src/bytecode-budget.sh:279-289 framing verbatim (glued header, col-1 exact name,
# immediate Bytecode length <=9 digits, orphan Bytecode length) and extends matched function
# bodies with Register count, Frame size, CreateFunctionContext[WithCells] [n], and
# Sta[Current]ContextSlotNoCell store counts + fail-closed allowlist for unknown *Context* ops.
# Output line: "<n> <bad> <records> <slots>"
#   records: comma-separated "len:ctx:nocell:distinct:reg:frame" per good match (or "-")
#   slots:   comma-separated ";"-joined "depth:slot" keys per good match (or "-")
# shellcheck disable=SC2016
CTX_AWK='
BEGIN {
  # Explicit V8 context opcode allowlist (v8/v8 src/interpreter/bytecodes.h + pre-cd4911e5a4):
  # Function context allocation (extracts [n])
  known_create["CreateFunctionContext"] = 1
  known_create["CreateFunctionContextWithCells"] = 1

  # NoCell store hazards (counted)
  known_nocell_cur["StaCurrentContextSlotNoCell"] = 1
  known_nocell_out["StaContextSlotNoCell"] = 1

  # Other known context opcodes (recognized; neither function-context size nor NoCell store)
  known_other["CreateBlockContext"] = 1
  known_other["CreateCatchContext"] = 1
  known_other["CreateEvalContext"] = 1
  known_other["CreateWithContext"] = 1
  known_other["PushContext"] = 1
  known_other["PopContext"] = 1
  known_other["StaCurrentContextSlot"] = 1
  known_other["StaContextSlot"] = 1
  known_other["StaCurrentScriptContextSlot"] = 1
  known_other["StaScriptContextSlot"] = 1
  known_other["LdaCurrentContextSlotNoCell"] = 1
  known_other["LdaContextSlotNoCell"] = 1
  known_other["LdaCurrentContextSlot"] = 1
  known_other["LdaContextSlot"] = 1
  known_other["LdaImmutableCurrentContextSlot"] = 1
  known_other["LdaImmutableContextSlot"] = 1
  known_other["LdaLookupContextSlotNoCell"] = 1
  known_other["LdaLookupContextSlot"] = 1
  known_other["LdaLookupContextSlotNoCellInsideTypeof"] = 1
  known_other["LdaLookupContextSlotInsideTypeof"] = 1
  known_other["LdaCurrentScriptContextSlot"] = 1
  known_other["LdaScriptContextSlot"] = 1
  known_other["LdaLookupScriptContextSlot"] = 1
  known_other["LdaLookupScriptContextSlotInsideTypeof"] = 1

  n = 0; good = 0; out = ""; slot_out = ""
  want = 0; hdr = 0; in_fn = 0; in_body = 0; rec_idx = 0
}

function flush_rec(   rec, sk) {
  if (!in_fn) return
  if (has_len && has_reg && has_frame && !bad_rec) {
    good++
    rec = len_v ":" ctx_v ":" nocell_v ":" distinct_v ":" reg_v ":" frame_v
    out = out (out == "" ? "" : ",") rec
    sk = (cur_slots == "" ? "-" : cur_slots)
    slot_out = slot_out (slot_out == "" ? "" : ",") sk
  }
  in_fn = 0
  in_body = 0
}

# Rule 1 (src/bytecode-budget.sh:280): glued header anywhere after col 1
index(substr($0, 2), "[generated bytecode for function: ") {
  flush_rec()
  n++; want = 0; hdr = 1; next
}

# Rule 2 (src/bytecode-budget.sh:281-284): column-1 header
/^\[generated bytecode for function: / {
  flush_rec()
  s = $0
  sub(/^\[generated bytecode for function: /, "", s)
  sub(/ \(0x.*$/, "", s)
  want = (s == fn)
  n += want
  hdr = 1
  if (want) {
    rec_idx++
    in_fn = 1; in_body = 0; seen_ins = 0
    has_len = 0; has_reg = 0; has_frame = 0
    len_v = -1; reg_v = -1; frame_v = -1
    ctx_v = 0; ctx_seen = 0; nocell_v = 0; distinct_v = 0
    bad_rec = 0; cur_slots = ""
  }
  next
}

# Rule 3 (src/bytecode-budget.sh:285): immediate Bytecode length after matched header
hdr && want && /^Bytecode length: [0-9]+$/ && length($3) <= 9 {
  has_len = 1; len_v = $3 + 0; in_body = 1
  want = 0; hdr = 0
  next
}

# Rule 4 (src/bytecode-budget.sh:286): orphan Bytecode length without header directly above
!hdr && /^Bytecode length:/ {
  n++
  want = 0; hdr = 0
  next
}

# Any other line clears the 1-line hdr/want window (src/bytecode-budget.sh:287)
hdr {
  want = 0; hdr = 0
}

# Ignore everything outside a valid matched function body
!in_body { next }

# Stop reading instructions at Constant pool / Handler Table / Source Position Table
/^Constant pool \(/ || /^Handler Table \(/ || /^Source Position Table \(/ {
  in_body = 0
  next
}

# Header metadata lines before the first instruction
!seen_ins && /^Parameter count [0-9]+$/ { next }
!seen_ins && /^Register count [0-9]+$/ && length($3) <= 9 {
  if (has_reg) { bad_rec = 1 } else { has_reg = 1; reg_v = $3 + 0 }
  next
}
!seen_ins && /^Register count/ { bad_rec = 1; next }
!seen_ins && /^Frame size [0-9]+$/ && length($3) <= 9 {
  if (has_frame) { bad_rec = 1 } else { has_frame = 1; frame_v = $3 + 0 }
  next
}
!seen_ins && /^Frame size/ { bad_rec = 1; next }

# Instruction lines: "[pos S>] 0x<hex> @ <off> : <hex bytes> <Opcode>[.Wide|.ExtraWide][ <operands>]"
/0x[0-9a-fA-F]+ +@ +[0-9]+ : / {
  seen_ins = 1
  rest = $0
  sub(/^.*0x[0-9a-fA-F]+ +@ +[0-9]+ : +/, "", rest)
  sub(/^([0-9a-f][0-9a-f] +)+/, "", rest)
  sub(/^ +/, "", rest)

  sp = index(rest, " ")
  if (sp > 0) {
    op = substr(rest, 1, sp - 1)
    ops = substr(rest, sp + 1)
    sub(/^ +/, "", ops)
  } else {
    op = rest
    ops = ""
  }

  if (op !~ /^[A-Z][A-Za-z0-9_]*(\.(Wide|ExtraWide))?$/) {
    bad_rec = 1
    next
  }

  base_op = op
  sub(/\.(Wide|ExtraWide)$/, "", base_op)

  if (base_op in known_create) {
    ctx_seen++
    if (ctx_seen > 1) { bad_rec = 1; next }
    if (ops !~ /^\[[0-9]+(:[^]]*)?\], \[[0-9]+\]$/) { bad_rec = 1; next }
    val = ops
    sub(/^.*, \[/, "", val)
    sub(/\]$/, "", val)
    if (val !~ /^[0-9]+$/ || length(val) > 9) { bad_rec = 1; next }
    ctx_v = val + 0
    next
  }

  if (base_op == "CallRuntime" && ops ~ /^\[NewFunctionContext\]/) {
    # Runtime fallback for >MaximumFunctionContextSlots(): slot count is not in bytecode
    bad_rec = 1
    next
  }

  if (base_op in known_nocell_cur) {
    if (ops !~ /^\[[0-9]+\]$/) { bad_rec = 1; next }
    sl = ops; sub(/^\[/, "", sl); sub(/\]$/, "", sl)
    if (length(sl) > 9) { bad_rec = 1; next }
    nocell_v++
    k = "0:" (sl + 0)
    if (!seen_slot[rec_idx SUBSEP k]++) {
      distinct_v++
      cur_slots = cur_slots (cur_slots == "" ? "" : ";") k
    }
    next
  }

  if (base_op in known_nocell_out) {
    if (ops !~ /^[^,]+, \[[0-9]+\], \[[0-9]+\]$/) { bad_rec = 1; next }
    tmp = ops
    sub(/^[^,]+, \[/, "", tmp)
    sl = tmp; sub(/\], \[[0-9]+\]$/, "", sl)
    dep = tmp; sub(/^[0-9]+\], \[/, "", dep); sub(/\]$/, "", dep)
    if (sl !~ /^[0-9]+$/ || dep !~ /^[0-9]+$/ || length(sl) > 9 || length(dep) > 9) {
      bad_rec = 1; next
    }
    nocell_v++
    k = (dep + 0) ":" (sl + 0)
    if (!seen_slot[rec_idx SUBSEP k]++) {
      distinct_v++
      cur_slots = cur_slots (cur_slots == "" ? "" : ";") k
    }
    next
  }

  if (base_op in known_other) { next }

  # Fail-closed catch-all: any unrecognized opcode mentioning "context" -> NO-VERDICT (never 0)
  if (index(tolower(base_op), "context") > 0) {
    bad_rec = 1
    next
  }
  next
}

END {
  flush_rec()
  bad = n - good
  print n + 0, bad + 0, (out == "" ? "-" : out), (slot_out == "" ? "-" : slot_out)
}
'

# Base function names + bootstrap NoCell opcode presence detection (extends src/bytecode-budget.sh:1069-1074)
# Prints "NOCELL_SEEN 0|1" on line 1, then each distinct function name compiled by node itself.
# shellcheck disable=SC2016
BASE_AWK='
BEGIN { nocell_seen = 0 }
index($0, "[generated bytecode for function: ") == 1 {
  s = substr($0, 35); cut = index(s, " (0x"); if (cut) s = substr(s, 1, cut - 1)
  if (s != "" && !seen[s]++) names[++k] = s
  next
}
/0x[0-9a-fA-F]+ +@ +[0-9]+ : .*ContextSlotNoCell/ { nocell_seen = 1 }
END {
  print "NOCELL_SEEN " nocell_seen
  for (i = 1; i <= k; i++) print names[i]
}
'

# Multiset diff (verbatim from lib/msdiff.sh:5-11)
# shellcheck disable=SC2016
MSDIFF_AWK='
function key(s) { sub(/^ *[0-9]+ /, "", s); return s }
function show(k,   u, l) { u = k; sub(/\t.*/, "", u); l = k; sub(/^[^\t]*\t/, "", l); return (u == "*") ? l : "[" u "] " l }
FILENAME == ARGV[1] { k = key($0); b[k] = $1 + 0; all[k] = 1; next }
{ k = key($0); a[k] = $1 + 0; all[k] = 1 }
END { for (k in all) if (b[k] + 0 != a[k] + 0) printf "  before=%d after=%d  %s\n", b[k], a[k], show(k) }
'

# V8 --v8-options allowlist (verbatim from lib/v8flags.sh:16-54)
# shellcheck disable=SC2016
V8FL_AWK='
p != "" { if (match($0, /^ +type: [a-z0-9_]+/)) { t = substr($0, RSTART, RLENGTH); sub(/^ +type: /, "", t); print p " " t }; p = "" }
/^  --[a-z0-9_-]+ \(/ { p = $1; sub(/^--/, "", p); gsub(/_/, "-", p) }
'
V8FL_RE='-(log|logfile|prof|profile|profiling|profiler|trace|print|perf|redirect|dump|stats|verbose|snapshot|gdbjit|counters|help|abort|fuzzing|file|logger)-'
V8FL_TAB=""

v8fl_read() {
  local raw rows rc=0
  raw=$(env -u NODE_OPTIONS -u NODE_COMPILE_CACHE -u NODE "$1" --v8-options 2>/dev/null) || rc=$?
  [[ $rc -eq 0 ]] || die "cannot run $1 --v8-options"
  [[ -n "$raw" ]] || die "$1 --v8-options printed nothing"
  rows=$(printf '%s\n' "$raw" | "$AWK_BIN" "$V8FL_AWK") || rows=""
  [[ -n "$rows" ]] || die "$1 --v8-options lists no V8 flag"
  V8FL_TAB=$'\n'"$rows"$'\n'
}

v8fl_ok() {
  local nl=$'\n' g b t re v=0 neg=0
  g=${1//_/-}
  [[ "$g" == --* ]] || return 1
  b=${g#--}
  if [[ "$b" == *=* ]]; then v=1; [[ -n "${b#*=}" ]] || return 1; b=${b%%=*}; fi
  if [[ "$b" == no-* && "$V8FL_TAB" != *"$nl$b "* ]]; then b=${b#no-}; neg=1; fi
  case "$b" in ''|*[!abcdefghijklmnopqrstuvwxyz0123456789-]*) return 1 ;; esac
  re="$nl$b ([a-z0-9_]+)$nl"
  [[ "$V8FL_TAB" =~ $re ]] || return 1
  t=${BASH_REMATCH[1]}
  [[ "$t" != string ]] || return 1
  if [[ "-$b-" =~ $V8FL_RE ]]; then return 1; fi
  if [[ $neg -eq 1 && "$t" != bool && "$t" != maybe_bool ]]; then return 1; fi
  case "$t" in bool|maybe_bool) [[ $v -eq 0 ]] ;; *) [[ $v -eq 1 ]] ;; esac
}

v8fl_check() {
  local f
  v8fl_read "$1"
  for f in ${V8_EXTRA[@]+"${V8_EXTRA[@]}"}; do
    v8fl_ok "$f" || die "--v8-flags must not set $f: only V8 tuning flags of this node binary are accepted"
  done
}

# ---------------------------------------------------------------------------------------------
# Helpers: validation, resolution, judging, multiset diff
# ---------------------------------------------------------------------------------------------

FN_RE='^[A-Za-z_$][A-Za-z0-9_$]*( [A-Za-z_$][A-Za-z0-9_$]*)?$'
REC_RE='[0-9]+:[0-9]+:[0-9]+:[0-9]+:[0-9]+:[0-9]+'
LINE_RE="^0 [0-9]+ [0-9]+ (-|${REC_RE}(,${REC_RE})*) (-|[0-9:;-]+(,[0-9:;-]+)*)$"
ST_RE='^@ ([0-9]+)( [0-9]+)? ([0-9]+) ([0-9]+)$'

AWK_BIN="awk"
NODE_ARG="node"
NODE_BIN=""
FNLIST=""
DIFFMODE=0
RUNS=2
V8_FLAGS_STR=""
V8_EXTRA=()
OUT=""
SHOW_SLOTS=0
PARSE_ONLY=""
NOCELL_CAP_OVERRIDE=""
SELFTEST=0

BASE_NAMES=""
BASE_BAD=""
NOCELL_CAP=1
BB_TMP=""

cleanup() {
  local rc=$?
  set +e
  [[ -z "$BB_TMP" ]] || rm -f -- "$BB_TMP"
  exit "$rc"
}
trap cleanup EXIT

resolve_node() {
  local b="$1" d f
  if [[ "$b" == */* ]]; then
    [[ -f "$b" && -x "$b" ]] || die "--node '$b' is not an executable file"
    d=$(cd "$(dirname "$b")" 2>/dev/null && pwd) || die "cannot resolve --node '$b'"
    f=$(basename "$b")
    NODE_BIN="$d/$f"
  else
    NODE_BIN=$(command -v "$b" 2>/dev/null) || die "--node '$b' not found on PATH"
    [[ -f "$NODE_BIN" && -x "$NODE_BIN" ]] || die "--node '$NODE_BIN' is not executable"
  fi
}

resolve_driver() {
  local p="$1" d f
  [[ -f "$p" ]] || die "driver not found: $p"
  d=$(cd "$(dirname "$p")" 2>/dev/null && pwd) || die "cannot resolve driver dir: $p"
  f=$(basename "$p")
  RES_DIR="$d"
  RES_BASE="$f"
}

worst_verdict() {
  local a
  for a in NO-VERDICT DIFF; do
    if [[ "$1" == "$a" || "$2" == "$a" ]]; then echo "$a"; return 0; fi
  done
  echo "$1"
}

multiset() { sort | uniq -c; }

# Format one tuple "len:ctx:nocell:distinct:reg:frame" for human display
fmt_tuple() {
  local t="$1" cap="$2" sl="${3:-}" len ctx nc dist reg frm nc_str
  IFS=: read -r len ctx nc dist reg frm <<<"$t"
  if [[ "$cap" == 0 ]]; then
    nc_str="-"
  else
    nc_str="$nc"
  fi
  if [[ "$SHOW_SLOTS" == 1 && "$cap" == 1 && -n "$sl" && "$sl" != "-" ]]; then
    printf 'len=%s ctx=%s nocell=%s(distinct=%s slots=%s) reg=%s frame=%s' "$len" "$ctx" "$nc_str" "$dist" "$sl" "$reg" "$frm"
  elif [[ "$cap" == 1 ]]; then
    printf 'len=%s ctx=%s nocell=%s(distinct=%s) reg=%s frame=%s' "$len" "$ctx" "$nc_str" "$dist" "$reg" "$frm"
  else
    printf 'len=%s ctx=%s nocell=- reg=%s frame=%s' "$len" "$ctx" "$reg" "$frm"
  fi
}

# Project tuples for multiset comparison (masking nocell/distinct to '-' when NOCELL_CAP==0)
# Format: "*<TAB>len=<L> ctx=<C> nocell=<N> reg=<R>"
recs_ms() {
  local recs="$1" cap="$2"
  printf '%s\n' "$recs" | tr ',' '\n' | "$AWK_BIN" -F: -v cap="$cap" '
    {
      nc = (cap == 0 ? "-" : $3)
      printf "*\tlen=%s ctx=%s nocell=%s reg=%s\n", $1, $2, nc, $5
    }
  ' | multiset
}

# Check if any record has nocell > 0 while cap == 0 (contradicts capability detection -> fail closed)
check_cap_consistency() {
  local recs="$1" cap="$2" t len ctx nc dist reg frm
  [[ "$cap" == 0 ]] || return 0
  IFS=, read -r -a arr <<<"$recs"
  for t in "${arr[@]}"; do
    IFS=: read -r len ctx nc dist reg frm <<<"$t"
    if (( nc > 0 )); then return 1; fi
  done
  return 0
}

# judge FN LINE1 .. LINER: sets JV (REPORTED | NO-VERDICT) and JWHY
judge() {
  local fn="$1" first="$2" line k rc n bad recs slots
  shift 1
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
    if [[ "$line" != "$first" ]]; then
      JWHY="null control: run $k differs from run 1 (run $k: ${line#* } | run 1: ${first#* })"
      return 0
    fi
  done
  if ! [[ "$first" =~ $LINE_RE ]]; then JWHY="unreadable probe result '$first' in run 1"; return 0; fi
  read -r rc n bad recs slots <<<"$first"
  if [[ "$n" == 0 ]]; then JWHY="no function named '$fn' in run 1 (not compiled: never called / lazy, or no such name)"; return 0; fi
  if [[ "$bad" != 0 ]]; then JWHY="$bad of $n matched record(s) invalid (missing header/register/frame, glued/orphan, or unknown context opcode)"; return 0; fi
  if [[ "$recs" == "-" ]]; then JWHY="parsed 0 valid records for '$fn' in run 1"; return 0; fi
  if ! check_cap_consistency "$recs" "$NOCELL_CAP"; then
    JWHY="NoCell capability contradiction: node reported NoCell absent but bytecode emitted Sta*ContextSlotNoCell"
    return 0
  fi
  if [[ -n "$BASE_BAD" ]]; then JWHY="cannot list the functions node compiles itself ($BASE_BAD)"; return 0; fi
  if [[ "$BASE_NAMES" == *$'\n'"$fn"$'\n'* ]]; then
    JWHY="node itself compiles a function named '$fn': rename the function"
    return 0
  fi
  JV=REPORTED; JWHY="$n match(es)"
}

# diff_fn FN: compares RB[@] vs RA[@]; sets FV (SAME | DIFF | NO-VERDICT) and folds into VERDICT
diff_fn() {
  local fn="$1" VB VA WB WA RB_RECS RA_RECS RB_SL RA_SL nb na MSB MSA l
  local -a rb_a ra_a rbs_a ras_a
  local i
  judge "$fn" "${RB[@]}"; VB=$JV; WB=$JWHY
  judge "$fn" "${RA[@]}"; VA=$JV; WA=$JWHY
  RB_RECS=-; RA_RECS=-; RB_SL=-; RA_SL=-; nb=0; na=0

  if [[ "${RB[0]}" =~ $LINE_RE ]]; then
    read -r _ nb _ RB_RECS RB_SL <<<"${RB[0]}"
    if [[ "$RB_RECS" != "-" ]]; then
      IFS=, read -r -a rb_a <<<"$RB_RECS"
      IFS=, read -r -a rbs_a <<<"$RB_SL"
      for ((i = 0; i < ${#rb_a[@]}; i++)); do
        say "  $fn: before[$((i + 1))/$nb] $(fmt_tuple "${rb_a[$i]}" "$NOCELL_CAP" "${rbs_a[$i]:-}")"
      done
    else
      say "  $fn: before $nb match(es): -"
    fi
  fi

  if [[ "${RA[0]}" =~ $LINE_RE ]]; then
    read -r _ na _ RA_RECS RA_SL <<<"${RA[0]}"
    if [[ "$RA_RECS" != "-" ]]; then
      IFS=, read -r -a ra_a <<<"$RA_RECS"
      IFS=, read -r -a ras_a <<<"$RA_SL"
      for ((i = 0; i < ${#ra_a[@]}; i++)); do
        say "  $fn: after [$((i + 1))/$na] $(fmt_tuple "${ra_a[$i]}" "$NOCELL_CAP" "${ras_a[$i]:-}")"
      done
    else
      say "  $fn: after  $na match(es): -"
    fi
  fi

  if [[ "$VB" == NO-VERDICT || "$VA" == NO-VERDICT ]]; then
    FV=NO-VERDICT
    if [[ "$VB" == NO-VERDICT ]]; then say "  $fn: NO-VERDICT -- before: $WB"; fi
    if [[ "$VA" == NO-VERDICT ]]; then say "  $fn: NO-VERDICT -- after: $WA"; fi
  else
    MSB=$(recs_ms "$RB_RECS" "$NOCELL_CAP")
    MSA=$(recs_ms "$RA_RECS" "$NOCELL_CAP")
    if [[ "$MSB" == "$MSA" ]]; then
      FV=SAME
      say "  $fn: SAME -- identical (len, ctx, nocell, reg) multiset"
    else
      FV=DIFF
      # Summarize single-match deltas cleanly
      if [[ "$nb" == 1 && "$na" == 1 ]]; then
        local bl bc bn bd br bf al ac an ad ar af chg=""
        IFS=: read -r bl bc bn bd br bf <<<"$RB_RECS"
        IFS=: read -r al ac an ad ar af <<<"$RA_RECS"
        [[ "$bl" == "$al" ]] || chg="${chg:+$chg,}len($bl->$al)"
        [[ "$bc" == "$ac" ]] || chg="${chg:+$chg,}ctx($bc->$ac)"
        if [[ "$NOCELL_CAP" == 1 && "$bn" != "$an" ]]; then chg="${chg:+$chg,}nocell($bn->$an)"; fi
        [[ "$br" == "$ar" ]] || chg="${chg:+$chg,}reg($br->$ar)"
        say "  $fn: DIFF -- changed: $chg"
      else
        say "  $fn: DIFF -- multiset differs"
      fi
      while IFS= read -r l; do say "  $l"; done < <("$AWK_BIN" "$MSDIFF_AWK" <(printf '%s\n' "$MSB") <(printf '%s\n' "$MSA") | sort)
    fi
  fi
  VERDICT=$(worst_verdict "$VERDICT" "$FV")
}

# ---------------------------------------------------------------------------------------------
# Live node probes (reusing src/bytecode-budget.sh:1027-1104 regular-file + append guard)
# ---------------------------------------------------------------------------------------------

base_list() {
  local brc=0 ar=0 raw st re='^@ ([0-9]+) ([0-9]+)$' first_line rest
  BB_TMP=$(mktemp "${TMPDIR:-/tmp}/bytecode-context.XXXXXX") || { BASE_BAD="mktemp exited $?"; BB_TMP=""; return 0; }
  env -u NODE_OPTIONS -u NODE_V8_COVERAGE -u NODE_COMPILE_CACHE -u NODE_REDIRECT_WARNINGS -u NODE \
    "$NODE_BIN" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} --no-flush-bytecode --print-bytecode --print-bytecode-filter='*' \
    -e "console.log('')" >"$BB_TMP" 2>&1 </dev/null || brc=$?
  raw=$(tr '\000' '?' <"$BB_TMP" | "$AWK_BIN" "$BASE_AWK"; printf '@ %s\n' "${PIPESTATUS[*]}") || true
  { printf '%65536s' '' >>"$BB_TMP"; } 2>/dev/null || ar=$?
  rm -f -- "$BB_TMP" || true; BB_TMP=""
  st=${raw##*$'\n'}
  if [[ "$raw" == *$'\n'* ]]; then raw=${raw%$'\n'*}; else raw=""; fi
  if ! [[ "$st" =~ $re ]]; then BASE_BAD="cannot read exit status (got '$st')"
  elif [[ ${BASH_REMATCH[2]} != 0 ]]; then BASE_BAD="awk exited ${BASH_REMATCH[2]}"
  elif [[ ${BASH_REMATCH[1]} != 0 ]]; then BASE_BAD="tr exited ${BASH_REMATCH[1]}"
  elif [[ $ar != 0 ]]; then BASE_BAD="append exited $ar"
  elif [[ $brc != 0 ]]; then BASE_BAD="node exited $brc"
  elif [[ -z "$raw" ]]; then BASE_BAD="it listed no output"
  else
    first_line=${raw%%$'\n'*}
    if [[ "$raw" == *$'\n'* ]]; then rest=${raw#*$'\n'}; else rest=""; fi
    if [[ "$first_line" == "NOCELL_SEEN 1" ]]; then
      NOCELL_CAP=1
    elif [[ "$V8FL_TAB" == *$'\n'"function-context-cells "* ]]; then
      NOCELL_CAP=1
    else
      NOCELL_CAP=0
    fi
    if [[ -z "$rest" ]]; then
      BASE_BAD="it listed no function"
    else
      BASE_NAMES=$'\n'"$rest"$'\n'
    fi
  fi
  return 0
}

probe() { # fn k dir base rawrel -> sets PROBE_OUT
  local fn="$1" k="$2" dir="$3" base="$4" rawrel="$5"
  local nrc=0 ar=0 line st n t r a rc
  BB_TMP=$(mktemp "${TMPDIR:-/tmp}/bytecode-context.XXXXXX") || { PROBE_OUT="mktemp:$? "; BB_TMP=""; return 0; }
  ( cd "$dir" && env -u NODE_OPTIONS -u NODE_V8_COVERAGE -u NODE_COMPILE_CACHE -u NODE_REDIRECT_WARNINGS -u NODE \
      "$NODE_BIN" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} --no-flush-bytecode --print-bytecode \
      --print-bytecode-filter="$fn" "./$base" ) >"$BB_TMP" 2>&1 </dev/null || nrc=$?
  if [[ -n "$OUT" ]]; then
    mkdir -p "$(dirname "$OUT/raw/$rawrel")"
    line=$(tee "$OUT/raw/$rawrel" <"$BB_TMP" | tr '\000' '?' | "$AWK_BIN" -v fn="$fn" "$CTX_AWK"; printf '@ %s %s\n' "$nrc" "${PIPESTATUS[*]}") || true
  else
    line=$(tr '\000' '?' <"$BB_TMP" | "$AWK_BIN" -v fn="$fn" "$CTX_AWK"; printf '@ %s %s\n' "$nrc" "${PIPESTATUS[*]}") || true
  fi
  { printf '%65536s' '' >>"$BB_TMP"; } 2>/dev/null || ar=$?
  rm -f -- "$BB_TMP" || true; BB_TMP=""
  st=${line##*$'\n'}
  if [[ "$line" == *$'\n'* ]]; then line=${line%$'\n'*}; else line=""; fi
  [[ "$st" =~ $ST_RE ]] || die "cannot read exit status of run $k of $dir/$base (got '$st')"
  n=${BASH_REMATCH[1]}; t=${BASH_REMATCH[2]# }; r=${BASH_REMATCH[3]}; a=${BASH_REMATCH[4]}
  if [[ $a != 0 ]]; then rc="awk:$a"; elif [[ $r != 0 ]]; then rc="tr:$r"; elif [[ -n $t && $t != 0 ]]; then rc="tee:$t"; else rc=$n; fi
  if [[ $ar != 0 && $rc != *:* ]]; then rc="append:$ar"; fi
  PROBE_OUT="$rc $line"
  while [[ "$PROBE_OUT" == *$'\n' ]]; do PROBE_OUT=${PROBE_OUT%$'\n'}; done
  return 0
}
PROBE_OUT=""

# ---------------------------------------------------------------------------------------------
# --self-test: 0 real node spawns; tests all R1 hand-counted oracles, NUL byte, dup-order-free
# diff, NOCELL_CAP=0 '-', pre-spawn Law 3 refusals, and fake-node end-to-end execution.
# ---------------------------------------------------------------------------------------------
self_test() {
  local pass=0 fail=0 id file fn exp_n exp_bad exp_recs exp_j raw got_n got_bad got_recs got_sl
  local tmpd fnode rc out_s

  check() {
    local label="$1" ok="$2" detail="$3"
    if [[ "$ok" == 1 ]]; then
      say "PASS  $label"
      pass=$((pass + 1))
    else
      say "FAIL  $label -- $detail"
      fail=$((fail + 1))
    fi
  }

  say "# bytecode-context.prototype.sh --self-test (awk: $AWK_BIN)"
  [[ -f "$ORACLE_DIR/r1-oracle-expect.tsv" ]] || die "missing $ORACLE_DIR/r1-oracle-expect.tsv"

  BASE_NAMES=$'\n__node_builtin__\n'
  BASE_BAD=""
  NOCELL_CAP=1

  # 1. Hand-counted R1 oracle fixtures
  while IFS=$'\t' read -r id file fn exp_n exp_bad exp_recs exp_j; do
    [[ -n "$id" && "$id" != \#* ]] || continue
    [[ -f "$ORACLE_DIR/$file" ]] || die "missing oracle file $ORACLE_DIR/$file"
    raw=$(tr '\000' '?' <"$ORACLE_DIR/$file" | "$AWK_BIN" -v fn="$fn" "$CTX_AWK")
    read -r got_n got_bad got_recs got_sl <<<"$raw"
    judge "$fn" "0 $raw" "0 $raw"
    if [[ "$got_n" == "$exp_n" && "$got_bad" == "$exp_bad" && "$got_recs" == "$exp_recs" && "$JV" == "$exp_j" ]]; then
      check "R1/$id" 1 ""
    else
      check "R1/$id" 0 "got (n=$got_n bad=$got_bad recs=$got_recs j=$JV) expected (n=$exp_n bad=$exp_bad recs=$exp_recs j=$exp_j)"
    fi
  done <"$ORACLE_DIR/r1-oracle-expect.tsv"

  # 2. Literal NUL byte fixture (generated in-memory so checked-in files stay pure ASCII)
  raw=$(printf 'noise\000here\n[generated bytecode for function: nulFn (0x1 <SharedFunctionInfo nulFn>)]\nBytecode length: 18\nParameter count 1\nRegister count 4\nFrame size 32\n   0 E> 0x100 @ 0 : 8e 00 03 CreateFunctionContext [0:0x2 <ScopeInfo>], [3]\n        0x103 @ 3 : 27 02    StaCurrentContextSlotNoCell [2]\n        0x105 @ 5 : b7       Return\nConstant pool (size = 1)\n  0: "a\000b"\n' | tr '\000' '?' | "$AWK_BIN" -v fn="nulFn" "$CTX_AWK")
  read -r got_n got_bad got_recs got_sl <<<"$raw"
  judge "nulFn" "0 $raw" "0 $raw"
  if [[ "$got_n" == 1 && "$got_bad" == 0 && "$got_recs" == "18:3:1:1:4:32" && "$JV" == REPORTED ]]; then
    check "R1/05-nul-byte" 1 ""
  else
    check "R1/05-nul-byte" 0 "got (n=$got_n bad=$got_bad recs=$got_recs j=$JV)"
  fi

  # 3. Duplicate function names order-free multiset diff -> SAME
  raw=$(tr '\000' '?' <"$ORACLE_DIR/04-dup-names.txt" | "$AWK_BIN" -v fn="dupFn" "$CTX_AWK")
  RB=("0 $raw" "0 $raw")
  raw=$(tr '\000' '?' <"$ORACLE_DIR/04-dup-names-rev.txt" | "$AWK_BIN" -v fn="dupFn" "$CTX_AWK")
  RA=("0 $raw" "0 $raw")
  VERDICT=SAME
  out_s=$(diff_fn "dupFn")
  diff_fn "dupFn" >/dev/null
  if [[ "$FV" == SAME && "$VERDICT" == SAME ]]; then
    check "R1/dup-names-order-free-SAME" 1 ""
  else
    check "R1/dup-names-order-free-SAME" 0 "got FV=$FV VERDICT=$VERDICT"
  fi

  # 4. #70-class mimic in canned judge: identical length, ctx +2 -> DIFF
  RB=("0 1 0 320:105:105:105:12:96 0:2" "0 1 0 320:105:105:105:12:96 0:2")
  RA=("0 1 0 320:107:107:107:12:96 0:2" "0 1 0 320:107:107:107:12:96 0:2")
  VERDICT=SAME
  out_s=$(diff_fn "bigCtx")
  diff_fn "bigCtx" >/dev/null
  if [[ "$FV" == DIFF && "$out_s" == *"ctx(105->107)"* ]]; then
    check "R1/canned-ctx-shift-DIFF" 1 ""
  else
    check "R1/canned-ctx-shift-DIFF" 0 "got FV=$FV out=$out_s"
  fi

  # 5. Null control drift (run 1 != run 2) -> NO-VERDICT (never DIFF)
  judge "driftFn" "0 1 0 20:0:0:0:2:16 -" "0 1 0 20:1:0:0:2:16 -"
  if [[ "$JV" == NO-VERDICT && "$JWHY" == *"null control"* ]]; then
    check "R1/null-control-drift-NO-VERDICT" 1 ""
  else
    check "R1/null-control-drift-NO-VERDICT" 0 "got JV=$JV JWHY=$JWHY"
  fi

  # 6. NOCELL_CAP=0 formats '-' (never 0), and contradicts if nocell>0
  NOCELL_CAP=0
  out_s=$(fmt_tuple "20:4:0:0:5:40" 0 "-")
  if [[ "$out_s" == *"nocell=-"* && "$out_s" != *"nocell=0"* ]]; then
    check "R1/nocell-absent-dash-not-zero" 1 ""
  else
    check "R1/nocell-absent-dash-not-zero" 0 "got '$out_s'"
  fi
  judge "contradictFn" "0 1 0 20:4:1:1:5:40 0:2" "0 1 0 20:4:1:1:5:40 0:2"
  if [[ "$JV" == NO-VERDICT ]]; then
    check "R1/nocell-cap-contradiction-NO-VERDICT" 1 ""
  else
    check "R1/nocell-cap-contradiction-NO-VERDICT" 0 "got JV=$JV"
  fi
  NOCELL_CAP=1

  # 7. Builtin name collision -> NO-VERDICT
  judge "__node_builtin__" "0 1 0 14:0:0:0:3:24 -" "0 1 0 14:0:0:0:3:24 -"
  if [[ "$JV" == NO-VERDICT ]]; then
    check "R1/builtin-name-collision-NO-VERDICT" 1 ""
  else
    check "R1/builtin-name-collision-NO-VERDICT" 0 "got JV=$JV"
  fi

  # 8. Law 3 pre-spawn refusals + fake-node e2e (0 real node spawns)
  tmpd=$(mktemp -d "${TMPDIR:-/tmp}/bc-ctx-st.XXXXXX")
  fnode="$tmpd/fake-node"
  cat >"$fnode" <<'FAKENODE'
#!/usr/bin/env bash
for a in "$@"; do
  case "$a" in
    --v8-options)
      printf '  --function-context-cells (use context cells)\n        type: bool  default: --function-context-cells\n'
      printf '  --no-lazy-feedback-allocation (disable lazy feedback)\n        type: bool  default: --lazy-feedback-allocation\n'
      exit 0
      ;;
    --version)
      printf 'v26.8.2-fake\n'
      exit 0
      ;;
  esac
done
if [[ "$*" == *"console.log('')"* ]]; then
  printf '[generated bytecode for function: internalBoot (0x1 <SharedFunctionInfo internalBoot>)]\n'
  printf 'Bytecode length: 5\nParameter count 1\nRegister count 0\nFrame size 0\n'
  printf '   0 S> 0x100 @ 0 : 27 02 StaCurrentContextSlotNoCell [2]\n'
  exit 0
fi
case "$*" in
  *before.mjs*)
    printf '[generated bytecode for function: targetFn (0x1 <SharedFunctionInfo targetFn>)]\n'
    printf 'Bytecode length: 40\nParameter count 1\nRegister count 4\nFrame size 32\n'
    printf '   0 E> 0x100 @ 0 : 8e 00 0a CreateFunctionContext [0:0x2 <ScopeInfo FUNCTION_SCOPE>], [10]\n'
    printf '        0x103 @ 3 : 27 02    StaCurrentContextSlotNoCell [2]\n'
    printf '        0x105 @ 5 : b7       Return\n'
    printf 'Constant pool (size = 1)\n'
    ;;
  *after.mjs*)
    printf '[generated bytecode for function: targetFn (0x1 <SharedFunctionInfo targetFn>)]\n'
    printf 'Bytecode length: 40\nParameter count 1\nRegister count 4\nFrame size 32\n'
    printf '   0 E> 0x100 @ 0 : 8e 00 0c CreateFunctionContext [0:0x2 <ScopeInfo FUNCTION_SCOPE>], [12]\n'
    printf '        0x103 @ 3 : 27 02    StaCurrentContextSlotNoCell [2]\n'
    printf '        0x105 @ 5 : 27 03    StaCurrentContextSlotNoCell [3]\n'
    printf '        0x107 @ 7 : b7       Return\n'
    printf 'Constant pool (size = 1)\n'
    ;;
  *)
    exit 0
    ;;
esac
FAKENODE
  chmod +x "$fnode"
  printf '// fake before\n' >"$tmpd/before.mjs"
  printf '// fake after\n' >"$tmpd/after.mjs"

  # 8a. Pre-spawn refusal: bad --fn name -> exit 2
  rc=0; "$SELF" --awk "$AWK_BIN" --node "$fnode" --fn "bad;name" "$tmpd/before.mjs" >/dev/null 2>&1 || rc=$?
  if [[ $rc -eq 2 ]]; then check "R1/law3-bad-fn-exit2" 1 ""; else check "R1/law3-bad-fn-exit2" 0 "rc=$rc"; fi

  # 8b. Pre-spawn refusal: forbidden --v8-flags (--trace-opt) -> exit 2
  rc=0; "$SELF" --awk "$AWK_BIN" --node "$fnode" --v8-flags "--trace-opt" --fn "targetFn" "$tmpd/before.mjs" >/dev/null 2>&1 || rc=$?
  if [[ $rc -eq 2 ]]; then check "R1/law4-v8flags-deny-exit2" 1 ""; else check "R1/law4-v8flags-deny-exit2" 0 "rc=$rc"; fi

  # 8c. Fake-node e2e: A/A twin -> exit 0 SAME
  rc=0; out_s=$("$SELF" --awk "$AWK_BIN" --node "$fnode" --fn "targetFn" --diff "$tmpd/before.mjs" "$tmpd/before.mjs" 2>&1) || rc=$?
  if [[ $rc -eq 0 && "$out_s" == *"VERDICT SAME"* ]]; then
    check "R1/fakenode-AA-SAME-exit0" 1 ""
  else
    check "R1/fakenode-AA-SAME-exit0" 0 "rc=$rc out=$out_s"
  fi

  # 8d. Fake-node e2e: must-fail before vs after -> exit 1 DIFF with ctx(10->12)
  rc=0; out_s=$("$SELF" --awk "$AWK_BIN" --node "$fnode" --fn "targetFn" --diff "$tmpd/before.mjs" "$tmpd/after.mjs" 2>&1) || rc=$?
  if [[ $rc -eq 1 && "$out_s" == *"VERDICT DIFF"* && "$out_s" == *"ctx(10->12)"* ]]; then
    check "R1/fakenode-mustfail-DIFF-exit1" 1 ""
  else
    check "R1/fakenode-mustfail-DIFF-exit1" 0 "rc=$rc out=$out_s"
  fi

  # 8e. Fake-node e2e: empty parse (missing function) -> exit 2 NO-VERDICT (never 0, never SAME)
  rc=0; out_s=$("$SELF" --awk "$AWK_BIN" --node "$fnode" --fn "doesNotExist" --diff "$tmpd/before.mjs" "$tmpd/before.mjs" 2>&1) || rc=$?
  if [[ $rc -eq 2 && "$out_s" == *"VERDICT NO-VERDICT"* ]]; then
    check "R1/fakenode-empty-parse-NO-VERDICT-exit2" 1 ""
  else
    check "R1/fakenode-empty-parse-NO-VERDICT-exit2" 0 "rc=$rc out=$out_s"
  fi

  rm -rf -- "$tmpd"

  say ""
  say "SELF-TEST SUMMARY: pass=$pass fail=$fail"
  [[ $fail -eq 0 ]]
}

# ---------------------------------------------------------------------------------------------
# CLI argument parsing (Law 3: refuse invalid args before first spawn or write)
# ---------------------------------------------------------------------------------------------
POS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --self-test) SELFTEST=1; shift ;;
    --diff) DIFFMODE=1; shift ;;
    --slots) SHOW_SLOTS=1; shift ;;
    --fn) [[ $# -ge 2 ]] || die "--fn requires an argument"; FNLIST="$2"; shift 2 ;;
    --node) [[ $# -ge 2 ]] || die "--node requires an argument"; NODE_ARG="$2"; shift 2 ;;
    --runs) [[ $# -ge 2 ]] || die "--runs requires an argument"; RUNS="$2"; shift 2 ;;
    --v8-flags) [[ $# -ge 2 ]] || die "--v8-flags requires an argument"; V8_FLAGS_STR="$2"; shift 2 ;;
    --out) [[ $# -ge 2 ]] || die "--out requires an argument"; OUT="$2"; shift 2 ;;
    --awk) [[ $# -ge 2 ]] || die "--awk requires an argument"; AWK_BIN="$2"; shift 2 ;;
    --parse-only) [[ $# -ge 2 ]] || die "--parse-only requires an argument"; PARSE_ONLY="$2"; shift 2 ;;
    --nocell-cap) [[ $# -ge 2 ]] || die "--nocell-cap requires an argument"; NOCELL_CAP_OVERRIDE="$2"; shift 2 ;;
    --) shift; while [[ $# -gt 0 ]]; do POS+=("$1"); shift; done ;;
    -*) die "unknown option: $1" ;;
    *) POS+=("$1"); shift ;;
  esac
done

command -v "$AWK_BIN" >/dev/null 2>&1 || die "--awk '$AWK_BIN' not found"

if [[ $SELFTEST -eq 1 ]]; then
  self_test
  exit $?
fi

if [[ -n "$PARSE_ONLY" ]]; then
  [[ -f "$PARSE_ONLY" ]] || die "--parse-only file not found: $PARSE_ONLY"
  [[ -n "$FNLIST" ]] || die "--parse-only requires --fn NAME"
  [[ "$FNLIST" =~ $FN_RE ]] || die "invalid --fn name '$FNLIST'"
  NOCELL_CAP="${NOCELL_CAP_OVERRIDE:-1}"
  [[ "$NOCELL_CAP" == 0 || "$NOCELL_CAP" == 1 ]] || die "--nocell-cap must be 0 or 1"
  BASE_NAMES=$'\n__none__\n'; BASE_BAD=""
  raw=$(tr '\000' '?' <"$PARSE_ONLY" | "$AWK_BIN" -v fn="$FNLIST" "$CTX_AWK")
  judge "$FNLIST" "0 $raw" "0 $raw"
  say "PARSE-ONLY $FNLIST: $raw"
  if [[ "$JV" == REPORTED ]]; then
    read -r _ n _ recs sls <<<"0 $raw"
    IFS=, read -r -a rec_a <<<"$recs"
    IFS=, read -r -a sl_a <<<"$sls"
    for ((i = 0; i < ${#rec_a[@]}; i++)); do
      say "  $FNLIST[$((i + 1))/$n] $(fmt_tuple "${rec_a[$i]}" "$NOCELL_CAP" "${sl_a[$i]:-}")"
    done
    say "VERDICT REPORTED"
    exit 0
  else
    say "  $FNLIST: NO-VERDICT -- $JWHY"
    say "VERDICT NO-VERDICT"
    exit 2
  fi
fi

[[ -n "$FNLIST" ]] || die "--fn LIST is required"
[[ "$RUNS" =~ ^[1-9][0-9]*$ ]] || die "--runs must be a positive integer (got '$RUNS')"
(( RUNS <= 100 )) || die "--runs must be <= 100"

TARGETS=()
IFS=, read -r -a TARGETS <<<"$FNLIST"
[[ ${#TARGETS[@]} -gt 0 ]] || die "--fn LIST is empty"
for fn in "${TARGETS[@]}"; do
  [[ "$fn" =~ $FN_RE ]] || die "invalid function name in --fn: '$fn'"
done

if [[ -n "$V8_FLAGS_STR" ]]; then
  read -r -a V8_EXTRA <<<"$V8_FLAGS_STR"
fi

if [[ $DIFFMODE -eq 1 ]]; then
  [[ ${#POS[@]} -eq 2 ]] || die "--diff requires exactly 2 drivers: BEFORE.mjs AFTER.mjs"
  resolve_driver "${POS[0]}"; DRV_B_DIR="$RES_DIR"; DRV_B_BASE="$RES_BASE"
  resolve_driver "${POS[1]}"; DRV_A_DIR="$RES_DIR"; DRV_A_BASE="$RES_BASE"
else
  [[ ${#POS[@]} -eq 1 ]] || die "report mode requires exactly 1 driver: DRIVER.mjs"
  resolve_driver "${POS[0]}"; DRV_DIR="$RES_DIR"; DRV_BASE="$RES_BASE"
fi

# Law 5: resolve node once
resolve_node "$NODE_ARG"
NODE_VER=$(env -u NODE_OPTIONS -u NODE_COMPILE_CACHE -u NODE "$NODE_BIN" --version 2>/dev/null) || die "cannot run $NODE_BIN --version"

# Law 4: --v8-flags allowlist (also loads V8FL_TAB once before any probe)
v8fl_check "$NODE_BIN"

# Baseline: functions node compiles itself + NoCell capability detection
base_list

say "bytecode-context.prototype (L12 research drop)"
say "NODE    $NODE_BIN ($NODE_VER)"
say "FLAGS   --no-flush-bytecode${V8_FLAGS_STR:+ $V8_FLAGS_STR}"
say "RUNS    $RUNS"
if [[ "$NOCELL_CAP" == 0 ]]; then
  say "NOTE    NoCell opcode family absent on this Node/V8; nocell column is '-' (not 0)"
else
  say "NOCELL  present (static boxing HAZARD count, never an allocation count)"
fi
say ""

if [[ $DIFFMODE -eq 1 ]]; then
  VERDICT=SAME
  for fn in "${TARGETS[@]}"; do
    r="${fn// /-}"
    RB=(); RA=()
    for ((k = 1; k <= RUNS; k++)); do
      probe "$fn" "$k" "$DRV_B_DIR" "$DRV_B_BASE" "before/$r.$k.txt"; RB+=("$PROBE_OUT")
      probe "$fn" "$k" "$DRV_A_DIR" "$DRV_A_BASE" "after/$r.$k.txt"; RA+=("$PROBE_OUT")
    done
    diff_fn "$fn"
  done
  say ""
  say "VERDICT $VERDICT"
  case "$VERDICT" in SAME) exit 0 ;; DIFF) exit 1 ;; *) exit 2 ;; esac
else
  VERDICT=REPORTED
  for fn in "${TARGETS[@]}"; do
    r="${fn// /-}"
    RL=()
    for ((k = 1; k <= RUNS; k++)); do
      probe "$fn" "$k" "$DRV_DIR" "$DRV_BASE" "$r.$k.txt"; RL+=("$PROBE_OUT")
    done
    judge "$fn" "${RL[@]}"
    if [[ "${RL[0]}" =~ $LINE_RE ]]; then
      read -r _ n _ recs sls <<<"${RL[0]}"
      if [[ "$recs" != "-" ]]; then
        IFS=, read -r -a rec_a <<<"$recs"
        IFS=, read -r -a sl_a <<<"$sls"
        for ((i = 0; i < ${#rec_a[@]}; i++)); do
          say "  $fn[$((i + 1))/$n] $(fmt_tuple "${rec_a[$i]}" "$NOCELL_CAP" "${sl_a[$i]:-}")"
        done
      fi
    fi
    say "  $fn: $JV -- $JWHY"
    VERDICT=$(worst_verdict "$VERDICT" "$JV")
  done
  say ""
  say "VERDICT $VERDICT"
  case "$VERDICT" in REPORTED) exit 0 ;; *) exit 2 ;; esac
fi
