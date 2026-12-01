#!/usr/bin/env bash
# Phase C.3 (cw-r3b, r3c / r3d / r3e / r3f rows added): pure bash 3.2 + POSIX awk exact single-match mutant kill suite (zero python, zero node).
# Every mutant edits a private copy via count-checked exact literal replacement (matches == 1 or abort, exit 2).
# The unmodified revert control runs FIRST and must pass the self-test and every counted spec.
# EVERY spec runs for EVERY mutant (no first-killer return); each changed self-test row / case cell is classed
# against the control as:
#   DECISION  the decision word changes (ONE / CLASS_FIELDS / AMBIGUOUS / NOT_CLASS_FIELDS), the rc changes, or a
#             ONE / CLASS_FIELDS line changes at all (those rows compare full-line: a different ONE is a new verdict);
#   CLASS     same refusal decision, a different reason CLASS via cases/REASONS.tsv (UNMAPPED counts as a class);
#   TEXT      same decision + class, other reason text. A text-only change is NOT a kill.
# Kinds: MUT (killed by any DECISION / CLASS change, else survivor), EQUIV (argued equivalent in its comment: any
# change = FINDING), STEPF (Q-CW-PREREAD (a) equivalence run on the named rows: any change = FINDING), CTRL (the
# AGREE-ONLY control: not a mutant; run in its own section over every route row).
#
# Usage:
#   run-mutants.sh <PROTO> <CASES_DIR> <LOGS_R1> <LOGS_U3> <LOGS_U2A> <LOGS_R2> <LOGS_R3> <OUT_FILE>
#   LOGS_R3 = the cw-r3 captures (<LOGS_R3>/<node>/<case>.log.gz, cases-r3.tsv rows). Exit 0 iff the control passes,
#   no survivor, no FINDING; 1 = control failed or survivor / FINDING; 2 = usage / anchor count; 3 = malformed input.
set -euo pipefail
export LC_ALL=C

AWK_BIN="${AWK:-awk}"

if [[ $# -ne 8 ]]; then
  printf 'Usage: %s <PROTO> <CASES_DIR> <LOGS_R1> <LOGS_U3> <LOGS_U2A> <LOGS_R2> <LOGS_R3> <OUT_FILE>\n' "$0" >&2
  exit 2
fi

PROTO="$1"
CASES_DIR="$2"
LOGS_R1="$3"
LOGS_U3="$4"
LOGS_U2A="$5"
LOGS_R2="$6"
LOGS_R3="$7"
OUT_FILE="$8"

[[ -f "$PROTO" && -r "$PROTO" ]] || { printf 'FATAL: proto unreadable: %s\n' "$PROTO" >&2; exit 2; }
[[ -d "$LOGS_R3" ]] || { printf 'FATAL: LOGS_R3 is not a directory: %s\n' "$LOGS_R3" >&2; exit 2; }
mkdir -p -- "$(dirname -- "$OUT_FILE")"

# ---- cw-r3 reason-class judge (cases/REASONS.tsv matching rule, steps 1-5) ----
REASONS_TSV="${REASONS:-$CASES_DIR/REASONS.tsv}"
[[ -s "$REASONS_TSV" ]] || { printf 'FATAL: missing or empty REASONS.tsv: %s\n' "$REASONS_TSV" >&2; exit 3; }
REASONS_CHECK=$("$AWK_BIN" -F'\t' '
  /^#/ || $1 == "decision" { next }
  NF != 8 || $7 == "" || $3 == "" || ($1 != "AMBIGUOUS" && $1 != "NOT_CLASS_FIELDS") { bad++; next }
  { n++; k = $1 ":" $3; if (!(k in seen)) { seen[k] = 1; cl = cl " " k } }
  END { printf "%d %d%s \n", n + 0, bad + 0, cl }
' "$REASONS_TSV")
REASONS_ROWS=${REASONS_CHECK%% *}
REASONS_BAD=${REASONS_CHECK#* }; REASONS_BAD=${REASONS_BAD%% *}
REASONS_CLASSES=" ${REASONS_CHECK#* * }"
[[ "$REASONS_ROWS" -gt 0 && "$REASONS_BAD" -eq 0 ]] || { printf 'FATAL: REASONS.tsv rows=%s malformed=%s: %s\n' "$REASONS_ROWS" "$REASONS_BAD" "$REASONS_TSV" >&2; exit 3; }

# reason_class <decision line> <target> -> RC_CLASS (class or UNMAPPED), RC_ID (row id or -)
reason_class() {
  local r
  r=$(CW_L="$1" CW_T="$2" "$AWK_BIN" -F'\t' '
    /^#/ || $1 == "decision" { next }
    { n++; D[n] = $1; C[n] = $3; I[n] = $6; P[n] = $7 }
    END {
      line = ENVIRON["CW_L"]; tgt = ENVIRON["CW_T"]
      sp = index(line, " ")
      if (index(line, "\n") > 0 || sp == 0) { print "UNMAPPED\t-"; exit }
      dec = substr(line, 1, sp - 1); rs = substr(line, sp + 1)
      best = 0; bl = -1
      for (k = 1; k <= n; k++) {
        if (D[k] != dec) continue
        p = P[k]; h = ""
        while ((q = index(p, "{T}")) > 0) { h = h substr(p, 1, q - 1) tgt; p = substr(p, q + 3) }
        p = h p
        if (length(p) > 0 && substr(rs, 1, length(p)) == p && length(p) > bl) { best = k; bl = length(p) }
      }
      if (best == 0) print "UNMAPPED\t-"; else print C[best] "\t" I[best]
    }' "$REASONS_TSV")
  RC_CLASS=${r%%$'\t'*}
  RC_ID=${r#*$'\t'}
}

# judge <want_full> <rc> <out> <target> <carried 0|1> -> ST (status), ST_CLS (class or -), ST_ROUTE (row id[/tail] or -)
judge() {
  local want="$1" rc="$2" out="$3" tgt="$4" carried="$5"
  local dec="${out%% *}" is_ref=0 is_dec=0 wdec wcls
  ST_CLS="-"; ST_ROUTE="-"
  if [[ "$rc" -eq 1 && ( "$dec" == "AMBIGUOUS" || "$dec" == "NOT_CLASS_FIELDS" ) && "$out" == *" "* ]]; then
    is_ref=1
    reason_class "$out" "$tgt"
    ST_CLS="$RC_CLASS"; ST_ROUTE="$RC_ID"
    case "$RC_ID" in
      S15) ST_ROUTE="S15/K${out##*structure differs: K}"; ST_ROUTE="${ST_ROUTE%% *}" ;;
      S9|S10) ST_ROUTE="$RC_ID/${out#*reading: }" ;;
    esac
  fi
  [[ "$rc" -eq 0 && ( "$out" == "ONE "* || "$out" == "CLASS_FIELDS" ) ]] && is_dec=1
  if [[ $is_ref -eq 1 && "$ST_CLS" == "UNMAPPED" ]]; then ST="UNMAPPED"; return 0; fi
  case "$want" in
    "ONE "*|CLASS_FIELDS)
      if [[ "$rc" -eq 0 && "$out" == "$want" ]]; then ST="MATCH"
      elif [[ $is_ref -eq 1 && "$ST_CLS" == "slash" && "$carried" == "1" ]]; then ST="NEWREF"
      elif [[ $is_dec -eq 1 ]]; then ST="WRONG"
      else ST="MISMATCH"; fi ;;
    "AMBIGUOUS "*|"NOT_CLASS_FIELDS "*)
      wdec="${want%% *}"; wcls="${want#* }"
      if [[ -z "$wcls" || "$wcls" == *" "* || "$REASONS_CLASSES" != *" $wdec:$wcls "* ]]; then ST="MATRIX_ERR"
      elif [[ $is_ref -eq 1 && "$dec" == "$wdec" && "$ST_CLS" == "$wcls" ]]; then ST="MATCH"
      elif [[ $is_dec -eq 1 ]]; then ST="WRONG"
      else ST="MISMATCH"; fi ;;
    *) ST="MATRIX_ERR" ;;
  esac
}

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum -- "$1" | "$AWK_BIN" '{print $1}'
  else
    shasum -a 256 -- "$1" | "$AWK_BIN" '{print $1}'
  fi
}

# one_line <text>: newlines -> literal \n, so every log line stays one line (raw text otherwise unchanged)
one_line() { local s="$1"; printf '%s' "${s//$'\n'/\\n}"; }

T=$(mktemp -d "${TMPDIR:-/tmp}/cw-r3-mut.XXXXXX")
trap 'rm -rf -- "$T"' EXIT

# Pre-decompress the cw-r1 / r2 saved logs once (the r3 captures are read as .gz by the prototype itself)
mkdir -p "$T/logs"
decomp() {
  local src="$1" key="$2"
  [[ -f "$src" ]] || { printf 'FATAL: missing saved log for mutant suite: %s\n' "$src" >&2; exit 2; }
  gzip -dc -- "$src" > "$T/logs/${key}.log"
}

decomp "$LOGS_R1/v26.8.2/L01-inst-field.log.gz"             "v26_L01"
decomp "$LOGS_R1/v22.23.5/L01-inst-field.log.gz"            "v22_L01"
decomp "$LOGS_R1/v26.8.2/L07-default-ctor.log.gz"           "v26_L07"
decomp "$LOGS_R1/v26.8.2/L09a-class-expr-anon.log.gz"       "v26_L09a"
decomp "$LOGS_R1/v26.8.2/L16-fb32-lane.log.gz"              "v26_L16"
decomp "$LOGS_R1/v26.8.2/T01-strings-comments-regex.log.gz" "v26_T01"
decomp "$LOGS_R1/v26.8.2/T02-cjs-html-comment.log.gz"       "v26_T02"
decomp "$LOGS_R1/v26.8.2/T07-multiline-block-comment.log.gz" "v26_T07"
decomp "$LOGS_R1/v26.8.2/T08-hashbang-decoy.log.gz"         "v26_T08"
decomp "$LOGS_R1/v26.8.2/R1a-literal-x2c.log.gz"            "v26_R1a"
decomp "$LOGS_R1/v26.8.2/A01-x1sym.log.gz"                  "v26_A01"
decomp "$LOGS_R1/v26.8.2/A02-x1sym-fields.log.gz"           "v26_A02"
decomp "$LOGS_R1/v26.8.2/A16-fields-quoted-sym.log.gz"      "v26_A16"
decomp "$LOGS_R1/v26.8.2/A26-r3-unparen-arrow-field.log.gz" "v26_A26"
decomp "$LOGS_R1/v26.8.2/A27-nested-unparen-arrow-ctor.log.gz" "v26_A27"
decomp "$LOGS_U3/v26.8.2/N04-static-block-fn-C.log.gz"      "v26_N04"
decomp "$LOGS_U2A/v26.8.2/U2A1-param-arrow-noflds.log.gz"   "v26_U2A1"
decomp "$LOGS_R2/v26.8.2/R2A2-arrow-exact-last-end.log.gz"  "v26_R2A2"
cp "$CASES_DIR/R5-missing-csi/canned.log" "$T/logs/canned_R5.log"
cp "$CASES_DIR/r2-attacks/R2A5-two-v24-spans-one-group/canned.log" "$T/logs/canned_R2A5.log"

# Exact literal substring replacement (single- or multi-line; count-checked: MUST match exactly 1 time or abort!)
# Prints `OK <1-based source line of the match>` on success, ABORT_MATCH_COUNT_<n> on failure.
apply_mutant() {
  local src="$1" dst="$2" old="$3" new="$4"
  local res
  res=$(CW_OLD="$old" CW_NEW="$new" CW_DST="$dst" "$AWK_BIN" '
    { buf = (NR == 1) ? $0 : (buf "\n" $0) }
    END {
      old = ENVIRON["CW_OLD"]; new = ENVIRON["CW_NEW"]; dst = ENVIRON["CW_DST"]
      ol = length(old)
      c = 0; pos = 1; rem = buf
      while (1) {
        idx = index(rem, old)
        if (idx == 0) break
        c++
        if (c == 1) first_pos = pos + idx - 1
        pos += idx + ol - 1
        rem = substr(rem, idx + ol)
      }
      if (c == 1) {
        out = substr(buf, 1, first_pos - 1) new substr(buf, first_pos + ol)
        printf "%s\n", out > dst
        close(dst)
        pre = substr(buf, 1, first_pos - 1); ln = 1
        while ((q = index(pre, "\n")) > 0) { ln++; pre = substr(pre, q + 1) }
        print c " " ln
      } else print c " 0"
    }
  ' "$src")
  if [[ "${res%% *}" != "1" ]]; then
    printf 'ABORT_MATCH_COUNT_%s' "${res%% *}"
    return 1
  fi
  # cw-r3e (REVIEW-U2b nit): an edit that leaves the file unchanged (old == new) is not a mutant
  if cmp -s -- "$src" "$dst"; then
    printf 'ABORT_UNCHANGED'
    return 1
  fi
  chmod +x "$dst"
  printf 'OK %s' "${res#* }"
  return 0
}

# ---- self-test rows: one awk pass -> <row> TAB <decision> TAB <class> TAB <label> TAB <output> ----
# Row number = position of the ok / FAIL line (the self-test numbers its rows 1..N in order). The class uses the
# REASONS.tsv rule with {T} = C (the only {T} row, R08, is reached by self-test row 43, target C).
ST_AWK='
FNR == NR {
  if ($0 ~ /^#/ || $1 == "decision") next
  rn++; RQ[rn] = $1; RK[rn] = $3; RP[rn] = $7; next
}
/^ok / { o = $0; sub(/^.*  \[/, "", o); sub(/\]$/, "", o); l = substr($0, 4, length($0) - 7 - length(o)); emit(o, l); next }
/^FAIL / { o = $0; sub(/^.*: got rc=[0-9]+ \[/, "", o); sub(/\] want rc=.*$/, "", o); l = $0; sub(/^FAIL /, "", l); sub(/: got rc=[0-9]+ \[.*$/, "", l); emit(o, l); next }
function emit(o, l,   sp, d, rs, k, p, h, q, best, bl, c) {
  n++
  sp = index(o, " ")
  d = (sp > 0) ? substr(o, 1, sp - 1) : o
  c = "-"
  if (d == "AMBIGUOUS" || d == "NOT_CLASS_FIELDS") {
    rs = (sp > 0) ? substr(o, sp + 1) : ""
    best = 0; bl = -1
    for (k = 1; k <= rn; k++) {
      if (RQ[k] != d) continue
      p = RP[k]; h = ""
      while ((q = index(p, "{T}")) > 0) { h = h substr(p, 1, q - 1) "C"; p = substr(p, q + 3) }
      p = h p
      if (length(p) > 0 && substr(rs, 1, length(p)) == p && length(p) > bl) { best = k; bl = length(p) }
    }
    c = (best == 0) ? "UNMAPPED" : RK[best]
  }
  gsub(/\t/, " ", l); gsub(/\t/, " ", o)
  printf "%d\t%s\t%s\t%s\t%s\n", n, d, c, l, o
}'

# ---- compare: control rows vs mutant rows -> <row> TAB <KIND> TAB <control output> TAB <mutant output> ----
CMP_AWK='
FNR == NR { CD[$1] = $2; CC[$1] = $3; CO[$1] = $5; if ($1 + 0 > nc) nc = $1 + 0; next }
{ seen[$1] = 1; MD[$1] = $2; MC[$1] = $3; MO[$1] = $5; if ($1 + 0 > nm) nm = $1 + 0 }
END {
  for (i = 1; i <= nc; i++) {
    if (!(i in seen)) { printf "%d\tDECISION\t%s\t%s\n", i, CO[i], "<row lost: self-test ended early>"; continue }
    if (MO[i] == CO[i]) continue
    if (MD[i] != CD[i] || CD[i] == "ONE" || CD[i] == "CLASS_FIELDS") k = "DECISION"
    else if (MC[i] != CC[i]) k = "CLASS"
    else k = "TEXT"
    printf "%d\t%s\t%s\t%s\n", i, k, CO[i], MO[i]
  }
  for (i = nc + 1; i <= nm; i++) printf "%d\tDECISION\t%s\t%s\n", i, "<no such control row>", MO[i]
}'

# run_st <script> <rows_out>: run --self-test, parse its rows; RS_RC = self-test rc, RS_LAST = its last line
run_st() {
  RS_RC=0
  AWK="$AWK_BIN" /bin/bash "$1" --self-test < /dev/null > "$2.raw" 2>&1 || RS_RC=$?
  RS_LAST=$(tail -n 1 "$2.raw")
  "$AWK_BIN" -F'\t' "$ST_AWK" "$REASONS_TSV" "$2.raw" > "$2"
}

# ---- case specs: tag|log|target|mode|want_rc|want|count (count 1 = counted, R = REPORTED: printed, never counted) ----
SPECS=()
addspec() { SPECS+=("$1|$2|$3|$4|$5|$6|$7"); }

# cw-r2 pinned saved / canned probes (unchanged set)
addspec v26_L01   "$T/logs/v26_L01.log"   C identity 0 "ONE 83:7-63" 1
addspec v22_L01   "$T/logs/v22_L01.log"   C identity 0 "ONE 88:7-63" 1
addspec v26_L07   "$T/logs/v26_L07.log"   C identity 0 "ONE 83:7-35" 1
addspec v26_L09a  "$T/logs/v26_L09a.log"  C identity 0 "ONE 83" 1
addspec v26_L16   "$T/logs/v26_L16.log"   P identity 0 "ONE 82:107-159" 1
addspec v26_T01   "$T/logs/v26_T01.log"   C identity 0 "ONE 83:235-345" 1
addspec v26_T02   "$T/logs/v26_T02.log"   C identity 0 "ONE 73:67-129" 1
addspec v26_T07   "$T/logs/v26_T07.log"   C identity 0 "ONE 83:39-95" 1
addspec v26_T08   "$T/logs/v26_T08.log"   C identity 0 "ONE 82:33-89" 1
addspec v26_R1a   "$T/logs/v26_R1a.log"   C identity 0 "ONE 83:36-105" 1
addspec v26_A01   "$T/logs/v26_A01.log"   C identity 1 "AMBIGUOUS allowlist" 1
addspec v26_A02   "$T/logs/v26_A02.log"   C fields   1 "NOT_CLASS_FIELDS fields-to-map" 1
addspec v26_A16   "$T/logs/v26_A16.log"   C fields   1 "NOT_CLASS_FIELDS fields-key" 1
addspec v26_A26   "$T/logs/v26_A26.log"   C identity 1 "AMBIGUOUS allowlist" 1
addspec v26_A27   "$T/logs/v26_A27.log"   C identity 1 "AMBIGUOUS allowlist" 1
addspec v26_N04   "$T/logs/v26_N04.log"   C identity 1 "AMBIGUOUS allowlist" 1
addspec v26_U2A1  "$T/logs/v26_U2A1.log"  C identity 1 "AMBIGUOUS allowlist" 1
addspec v26_R2A2  "$T/logs/v26_R2A2.log"  C identity 1 "AMBIGUOUS allowlist" 1
addspec canned_R5   "$T/logs/canned_R5.log"   C identity 1 "AMBIGUOUS csi" 1
addspec canned_R2A5 "$T/logs/canned_R2A5.log" C identity 1 "AMBIGUOUS duplicate" 1

# extract_sid <log.gz> <src_file>: the unique script-source sid whose URL ends in /<src_file> (never the prototype)
extract_sid() {
  gzip -dc -- "$1" | CW_SF="$2" "$AWK_BIN" -F, '
    BEGIN { sf = "/" ENVIRON["CW_SF"]; sl = length(sf); n = 0; sid = "" }
    $1 == "script-source" && NF == 4 {
      u = $3; ul = length(u)
      if (ul >= sl && substr(u, ul - sl + 1) == sf) { if (!(($2) in seen)) { seen[$2] = 1; n++; sid = $2 } }
    }
    END { if (n == 1) print sid; else print "ERR_SID_COUNT_" n }'
}

# cw-r3 cases (cases-r3.tsv): every row on v26.8.2 (canned rows once); the teeth rows also on the other 4 nodes
# (category r3-teeth-v24 on v22 = REPORTED, deviation 1 / F-A2-1 (a)). ONE {sid} expectations get the sid from the log.
R3_TSV="$CASES_DIR/cases-r3.tsv"
[[ -s "$R3_TSV" ]] || { printf 'FATAL: missing or empty cases-r3.tsv: %s\n' "$R3_TSV" >&2; exit 3; }
R3_NODES="v22.23.5 v24.22.3 v26.3.1 v26.8.2 v27-alpha"
r3_rows=0
r3_addspec() { # id rel cat mode tgt srcf want node
  local id="$1" rel="$2" cat="$3" mode="$4" tgt="$5" srcf="$6" want="$7" node="$8" lf cnt=1 sid
  lf="$LOGS_R3/$node/$id.log.gz"
  [[ -f "$lf" ]] || { printf 'FATAL: missing r3 log: %s\n' "$lf" >&2; exit 2; }
  [[ "$cat" == "r3-teeth-v24" && "$node" == v22* ]] && cnt=R
  if [[ "$want" == *"{sid}"* ]]; then
    sid=$(extract_sid "$lf" "$srcf")
    [[ "$sid" =~ ^[0-9]+$ ]] || { printf 'FATAL: sid for %s %s: %s\n' "$id" "$node" "$sid" >&2; exit 3; }
    want="${want//\{sid\}/$sid}"
  fi
  addspec "$node/$id" "$lf" "$tgt" "$mode" "$([[ "$want" == "ONE "* || "$want" == CLASS_FIELDS ]] && echo 0 || echo 1)" "$want" "$cnt"
}
while IFS=$'\t' read -r id rel cat mode tgt entry srcf want notes; do
  [[ "$id" == "id" || "$id" == \#* || -z "$id" ]] && continue
  r3_rows=$((r3_rows + 1))
  if [[ "$entry" == "canned.log" ]]; then
    addspec "canned/$id" "$CASES_DIR/$rel/canned.log" "$tgt" "$mode" "$([[ "$want" == "ONE "* ]] && echo 0 || echo 1)" "$want" 1
    continue
  fi
  if [[ "$cat" == r3-teeth* ]]; then
    for nd in $R3_NODES; do r3_addspec "$id" "$rel" "$cat" "$mode" "$tgt" "$srcf" "$want" "$nd"; done
  else
    r3_addspec "$id" "$rel" "$cat" "$mode" "$tgt" "$srcf" "$want" v26.8.2
  fi
done < "$R3_TSV"
[[ "$r3_rows" -gt 0 ]] || { printf 'FATAL: 0 rows in %s\n' "$R3_TSV" >&2; exit 3; }
# cw-r3f: the 40 canned rows of cases-r3f.tsv (neon / Fable canned regression logs; plain .log, read directly), all
# counted; ONE {sid} expectations take the sid from the log's script-source row ending in /<src_file>.
R3F_TSV="$CASES_DIR/cases-r3f.tsv"
[[ -s "$R3F_TSV" ]] || { printf 'FATAL: missing or empty cases-r3f.tsv: %s\n' "$R3F_TSV" >&2; exit 3; }
r3f_rows=0
while IFS=$'\t' read -r id rel cat mode tgt entry srcf want notes; do
  [[ "$id" == "id" || "$id" == \#* || -z "$id" ]] && continue
  r3f_rows=$((r3f_rows + 1))
  [[ "$entry" == "canned.log" && -f "$CASES_DIR/$rel/canned.log" ]] || { printf 'FATAL: r3f row %s is not a canned log\n' "$id" >&2; exit 3; }
  if [[ "$want" == *"{sid}"* ]]; then
    sid=$(CW_SF="$srcf" "$AWK_BIN" -F, 'BEGIN { sf = "/" ENVIRON["CW_SF"]; sl = length(sf); n = 0 }
      $1 == "script-source" && NF == 4 { u = $3; if (length(u) >= sl && substr(u, length(u) - sl + 1) == sf && !(($2) in s)) { s[$2] = 1; n++; v = $2 } }
      END { if (n == 1) print v; else print "ERR" }' "$CASES_DIR/$rel/canned.log")
    [[ "$sid" =~ ^[0-9]+$ ]] || { printf 'FATAL: sid for r3f row %s: %s\n' "$id" "$sid" >&2; exit 3; }
    want="${want//\{sid\}/$sid}"
  fi
  addspec "r3f/$id" "$CASES_DIR/$rel/canned.log" "$tgt" "$mode" "$([[ "$want" == "ONE "* ]] && echo 0 || echo 1)" "$want" 1
done < "$R3F_TSV"
[[ "$r3f_rows" -eq 40 ]] || { printf 'FATAL: cases-r3f.tsv rows %s != 40\n' "$r3f_rows" >&2; exit 3; }
NS=${#SPECS[@]}

# run_one <script> <log> <tgt> <mode> -> G_RC, G_OUT
run_one() {
  G_RC=0
  G_OUT=$(AWK="$AWK_BIN" /bin/bash "$1" "$2" "$3" "$4" 2>&1 < /dev/null) || G_RC=$?
}

# ---- revert control on an unmodified private copy (self-test + every spec) ----
cp "$PROTO" "$T/ctrl.sh"
chmod +x "$T/ctrl.sh"
PROTO_SHA=$(sha256_of "$PROTO" | cut -c1-8)
SELF_SHA=$(sha256_of "$0" | cut -c1-8)
LOAD1=$(uptime 2>/dev/null | sed -n 's/.*load averages*: *\([^ ,]*\).*/\1/p' || echo "?")

run_st "$T/ctrl.sh" "$T/ctrl.rows"
ST_N=$(wc -l < "$T/ctrl.rows" | tr -d ' ')
ST_FAILS=$("$AWK_BIN" '/^FAIL /' "$T/ctrl.rows.raw" | wc -l | tr -d ' ')
if [[ "$RS_RC" -ne 0 || "$ST_FAILS" -ne 0 || "$ST_N" -eq 0 || "$RS_LAST" != "class-window self-test: $ST_N ok" ]]; then
  printf 'FATAL REVERT CONTROL FAILED on self-test: rc=%s rows=%s last=[%s]\n' "$RS_RC" "$ST_N" "$RS_LAST" >&2
  exit 1
fi
# The row numbers this suite names (prototype d0eafe00 row map) must carry the labels it expects (fail closed)
st_label_check() { # row label-prefix
  local l
  l=$("$AWK_BIN" -F'\t' -v r="$1" '$1 == r { print $4 }' "$T/ctrl.rows")
  [[ "$l" == "$2"* ]] || { printf 'FATAL: self-test row %s label [%s] does not start with [%s]\n' "$1" "$l" "$2" >&2; exit 3; }
}
st_label_check 112 "same-result:"; st_label_check 113 "same-result:"; st_label_check 114 "same-result:"
st_label_check 115 "route:"; st_label_check 119 "route:"
st_label_check 120 "settle DIV: ID"; st_label_check 140 "settle RE: ="; st_label_check 160 "settle RE: :"
st_label_check 161 "settle RE: = LF"; st_label_check 166 "settle RE: = /class C {}/"

CO_RC=(); CO_OUT=(); CO_CLS=()
for ((i = 0; i < NS; i++)); do
  IFS='|' read -r s_tag s_log s_tgt s_mode s_wrc s_want s_cnt <<< "${SPECS[$i]}"
  run_one "$T/ctrl.sh" "$s_log" "$s_tgt" "$s_mode"
  CO_RC[$i]="$G_RC"; CO_OUT[$i]="$G_OUT"
  if [[ "$s_cnt" == "1" ]]; then
    judge "$s_want" "$G_RC" "$G_OUT" "$s_tgt" 0
    if [[ "$ST" != "MATCH" || "$G_RC" -ne "$s_wrc" ]]; then
      printf 'FATAL REVERT CONTROL FAILED on %s: want=%s got=rc%s [%s] status=%s class=%s\n' "$s_tag" "$s_want" "$G_RC" "$(one_line "$G_OUT")" "$ST" "$ST_CLS" >&2
      exit 1
    fi
  fi
  CO_CLS[$i]="-"
  case "${G_OUT%% *}" in AMBIGUOUS|NOT_CLASS_FIELDS) reason_class "$G_OUT" "$s_tgt"; CO_CLS[$i]="$RC_CLASS" ;; esac
done

total=0; k_dec=0; k_cls=0; s_text=0; s_none=0; n_equiv=0; n_stepf=0; findings=0; n_ctrl=0

# test_mutant <id> <area> <kind> <named> <what> <old> <new> [<old2> <new2>]  (old2 applies to the first result)
test_mutant() {
  local mid="$1" area="$2" kind="$3" named="$4" desc="$5" old="$6" new="$7"
  local mp="$T/m.sh" aerr="" lines="" verdict="" nm item ik
  if ! aerr=$(apply_mutant "$PROTO" "$mp" "$old" "$new"); then
    printf 'ABORT    %-22s | %s | %s\n' "$mid" "$aerr" "$desc" | tee /dev/stderr; exit 2
  fi
  lines="${aerr#OK }"
  if [[ $# -ge 9 ]]; then
    cp "$mp" "$T/m1.sh"
    if ! aerr=$(apply_mutant "$T/m1.sh" "$mp" "$8" "$9"); then
      printf 'ABORT    %-22s | stacked edit %s | %s\n' "$mid" "$aerr" "$desc" | tee /dev/stderr; exit 2
    fi
    lines="$lines+${aerr#OK }"
  fi
  if [[ "$kind" == "CTRL" ]]; then return 0; fi
  total=$((total + 1))
  run_st "$mp" "$T/m.rows"
  "$AWK_BIN" -F'\t' "$CMP_AWK" "$T/ctrl.rows" "$T/m.rows" > "$T/m.chg"
  local sd sc stx cd=0 cc=0 ctx=0 rch=0 i kk cls
  sd=$("$AWK_BIN" -F'\t' '$2 == "DECISION"' "$T/m.chg" | wc -l | tr -d ' ')
  sc=$("$AWK_BIN" -F'\t' '$2 == "CLASS"' "$T/m.chg" | wc -l | tr -d ' ')
  stx=$("$AWK_BIN" -F'\t' '$2 == "TEXT"' "$T/m.chg" | wc -l | tr -d ' ')
  : > "$T/m.cchg"
  for ((i = 0; i < NS; i++)); do
    IFS='|' read -r s_tag s_log s_tgt s_mode s_wrc s_want s_cnt <<< "${SPECS[$i]}"
    run_one "$mp" "$s_log" "$s_tgt" "$s_mode"
    [[ "$G_RC" == "${CO_RC[$i]}" && "$G_OUT" == "${CO_OUT[$i]}" ]] && continue
    if [[ "$G_RC" != "${CO_RC[$i]}" || "${G_OUT%% *}" != "${CO_OUT[$i]%% *}" || "${CO_OUT[$i]}" == "ONE "* || "${CO_OUT[$i]}" == "CLASS_FIELDS" ]]; then
      kk=DECISION
    else
      reason_class "$G_OUT" "$s_tgt"; cls="$RC_CLASS"
      if [[ "$cls" != "${CO_CLS[$i]}" ]]; then kk=CLASS; else kk=TEXT; fi
    fi
    if [[ "$s_cnt" == "R" ]]; then rch=$((rch + 1)); kk="REPORTED-$kk"
    else case "$kk" in DECISION) cd=$((cd + 1)) ;; CLASS) cc=$((cc + 1)) ;; TEXT) ctx=$((ctx + 1)) ;; esac; fi
    printf '%s\t%s\t%s\t%s\n' "$s_tag" "$kk" "$(one_line "${CO_OUT[$i]}")" "$(one_line "$G_OUT")" >> "$T/m.cchg"
  done
  # named rows / cells: what each one did
  nm=""
  local IFS_SAVE="$IFS"; IFS=,
  for item in $named; do
    IFS="$IFS_SAVE"
    if [[ "$item" == "-" ]]; then nm="$nm -"; IFS=,; continue; fi
    if [[ "$item" =~ ^[0-9]+$ ]]; then
      ik=$("$AWK_BIN" -F'\t' -v r="$item" '$1 == r { print $2 }' "$T/m.chg"); nm="$nm r$item=${ik:-SAME}"
    else
      ik=$("$AWK_BIN" -F'\t' -v t="$item" '$1 == t { print $2 }' "$T/m.cchg"); nm="$nm $item=${ik:-SAME}"
    fi
    IFS=,
  done
  IFS="$IFS_SAVE"
  local anych=$((sd + sc + stx + cd + cc + ctx + rch))
  case "$kind" in
    MUT)
      if [[ $((sd + cd)) -gt 0 ]]; then verdict="KILLED-DECISION"; k_dec=$((k_dec + 1))
      elif [[ $((sc + cc)) -gt 0 ]]; then verdict="KILLED-CLASS"; k_cls=$((k_cls + 1))
      elif [[ $((stx + ctx)) -gt 0 ]]; then verdict="SURVIVED-TEXT-ONLY"; s_text=$((s_text + 1))
      else verdict="SURVIVED"; s_none=$((s_none + 1)); fi ;;
    EQUIV)
      if [[ $anych -eq 0 ]]; then verdict="EQUIVALENT"; n_equiv=$((n_equiv + 1))
      else verdict="FINDING-NOT-EQUIVALENT"; findings=$((findings + 1)); fi ;;
    STEPF)
      if [[ $anych -eq 0 ]]; then verdict="EQUIV-RUN-SAME"; n_stepf=$((n_stepf + 1))
      else verdict="FINDING-STEPF-CHANGED"; findings=$((findings + 1)); fi ;;
    *) printf 'FATAL: unknown mutant kind %s for %s\n' "$kind" "$mid" >&2; exit 3 ;;
  esac
  printf '%-22s %-17s | %-12s | %-5s | line=%s | st dec=%s cls=%s txt=%s | case dec=%s cls=%s txt=%s rep=%s | named:%s | %s\n' \
    "$verdict" "$mid" "$area" "$kind" "$lines" "$sd" "$sc" "$stx" "$cd" "$cc" "$ctx" "$rch" "$nm" "$desc"
  "$AWK_BIN" -F'\t' '{ printf "    st r%s %s [%s] -> [%s]\n", $1, $2, $3, $4 }' "$T/m.chg"
  "$AWK_BIN" -F'\t' '{ printf "    case %s %s [%s] -> [%s]\n", $1, $2, $3, $4 }' "$T/m.cchg"
}

{
  printf '=== cw-r3b/r3c PHASE C.3 MUTANT KILL TABLE ===\n'
  printf 'PROVENANCE: date=%s proto_sha=%s run_mutants_sha=%s reasons=%s load1=%s awk=%s\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$PROTO_SHA" "$SELF_SHA" "$(sha256_of "$REASONS_TSV" | cut -c1-8)" "$LOAD1" \
    "$("$AWK_BIN" --version 2>&1 | head -n 1 || echo unknown)"
  printf 'CONTROL: PASS (unmodified private copy: self-test [%s] rc=0; %s case specs, every counted one MATCH)\n' "$RS_LAST" "$NS"
  for ((i = 0; i < NS; i++)); do
    IFS='|' read -r s_tag s_log s_tgt s_mode s_wrc s_want s_cnt <<< "${SPECS[$i]}"
    printf 'CTRL-SPEC %s count=%s want=[%s] rc=%s [%s]\n' "$s_tag" "$s_cnt" "$s_want" "${CO_RC[$i]}" "$(one_line "${CO_OUT[$i]}")"
  done
  printf 'columns: verdict id | area | kind | anchor line | self-test rows changed by kind | case cells changed by kind | named rows | what\n'

  # --- A. cw-r2 mutants (allowlist, literal fixes, fields, identity, tokenizer, unescape); named = their r2 killers ---
  test_mutant "MA1-inst-start(MI8)" "allowlist" MUT "v26_R2A2,v26_A26" "relax inst start == to >=" \
    '    if (inst_n > 0 && s == inst_first_s && e == inst_last_e) {' \
    '    if (inst_n > 0 && s >= inst_first_s && e == inst_last_e) {'

  test_mutant "MA2-inst-end" "allowlist" MUT "v24.22.3/R3T2,v26.3.1/R3T2,v26.8.2/R3T2,v27-alpha/R3T2" "relax inst end == to <=" \
    '    if (inst_n > 0 && s == inst_first_s && e == inst_last_e) {' \
    '    if (inst_n > 0 && s == inst_first_s && e <= inst_last_e) {'

  test_mutant "MA3-inst-dup" "allowlist" MUT "canned_R2A5" "disable duplicate V24_INIT in instance group guard" \
    '      if (n_inst > 1) fail_ambig("duplicate V24_INIT span for instance field group (" s ".." e ")")' \
    '      if (0 && n_inst > 1) fail_ambig("x")'

  test_mutant "MA4a-stat-start" "allowlist" MUT "v22.23.5/R3T4a,v24.22.3/R3T4a,v26.3.1/R3T4a,v26.8.2/R3T4a,v27-alpha/R3T4a" "relax static group start == to >=" \
    '    if (stat_n > 0 && s == stat_first_s && e == stat_last_e) {' \
    '    if (stat_n > 0 && s >= stat_first_s && e == stat_last_e) {'

  test_mutant "MA4b-stat-end" "allowlist" MUT "v24.22.3/R3T4b,v26.3.1/R3T4b,v26.8.2/R3T4b,v27-alpha/R3T4b" "relax static group end == to <=" \
    '    if (stat_n > 0 && s == stat_first_s && e == stat_last_e) {' \
    '    if (stat_n > 0 && s == stat_first_s && e <= stat_last_e) {'

  test_mutant "MA5-stat-dup" "allowlist" MUT "v22.23.5/R3T4a,v24.22.3/R3T4a,v26.3.1/R3T4a,v26.8.2/R3T4a,v27-alpha/R3T4a" "disable duplicate V24_INIT in static group guard" \
    '      if (n_stat > 1) fail_ambig("duplicate V24_INIT span for static element group (" s ".." e ")")' \
    '      if (0 && n_stat > 1) fail_ambig("x")'

  test_mutant "MA6-v22-noflds" "allowlist" MUT "-" "allow V22_INIT on field-less class" \
    '    if ((inst_n > 0 || stat_n > 0) && s == cls_b0 && (e == cls_b1 || e == cls_b1 + 1)) {' \
    '    if (s == cls_b0 && (e == cls_b1 || e == cls_b1 + 1)) {'

  test_mutant "MA7-fallback(MI9)" "allowlist" MUT "v26_U2A1,v26_A27,v26_A01" "accept non-allowlisted body span instead of fail_ambig" \
    '    fail_ambig("location " locs[li] " span " s ".." e " not in class " target " allowlist (kw=" cls_kw " body=" cls_b0 ".." cls_b1 ")")' \
    '    n_inst++'

  test_mutant "MX-ncls0(B2)" "literal-B2" MUT "-" "accept n_ctor == 0 (weaken != 1 to > 1)" \
    '  if (n_ctor != 1) fail_ambig("want exactly 1 constructor location, got " n_ctor)' \
    '  if (n_ctor > 1) fail_ambig("want exactly 1 constructor location, got " n_ctor)'

  test_mutant "MB3-csi-tie" "literal-B3" MUT "-" "disable last_cc reset on non-target code-creation" \
    '$1 == "code-creation" {
  last_cc = 0' \
    '$1 == "code-creation" {
  if (0) last_cc = 0'

  test_mutant "MB3b-csi-conflict" "literal-B3" MUT "-" "disable conflicting 2nd code-source-info check" \
    '    } else if (cc_sid[last_cc] != $3 || cc_s[last_cc] != $4 + 0 || cc_e[last_cc] != $5 + 0) {' \
    '    } else if (0) {'

  test_mutant "MB4-ss-dup" "literal-B4" MUT "-" "disable conflicting duplicate script-source check" \
    '  if (($2 in ss_seen) && (ss_raw[$2] != $4 || ss_url[$2] != u_norm)) {' \
    '  if (0 && ($2 in ss_seen)) {'

  test_mutant "MB5-chain-scope" "literal-B5" MUT "-" "evaluate RD writes outside target chain + drop have_icc_target (reintroduces S6b)" \
    '    if (fm in chain) {' \
    '    if (1) { have_icc_target = 1;'

  test_mutant "MB6-html-esm" "literal-B6" MUT "-" "allow <!-- HTML comment outside .cjs" \
    '    if (c == "<" && pos + 3 < ULEN && U[pos + 1] == "!" && U[pos + 2] == "-" && U[pos + 3] == "-") {
      if (!SCR_CJS) { TOK_ERR = "HTML-like comment outside .cjs"; return 0 }' \
    '    if (c == "<" && pos + 3 < ULEN && U[pos + 1] == "!" && U[pos + 2] == "-" && U[pos + 3] == "-") {
      if (0 && !SCR_CJS) { TOK_ERR = "HTML-like comment outside .cjs"; return 0 }'

  test_mutant "MN1-one-loc-span" "nit-1" MUT "v26_L09a" "print unchecked span on n_locs == 1" \
    '    printf "ONE %s\n", the_sid' \
    '    printf "ONE %s:%d-%d\n", the_sid, l_s[1], l_e[1]'

  test_mutant "MN2-uni-zs" "nit-2" MUT "-" "disable Unicode Zs space separator TOK_ERR" \
    '    if (c in UNI_ZS) {' \
    '    if (0 && (c in UNI_ZS)) {'

  test_mutant "MN3-vt-ws" "nit-3" MUT "-" "drop \\u000b VT from is_ws" \
    'function is_ws(c) { return (c == " " || c == "\t" || c == "\r" || c == "\n" || c == "\\u000b" || c == "\\u000c" || c == "\\u00a0" || c == "\\ufeff" || c == "\\u2028" || c == "\\u2029") }' \
    'function is_ws(c) { return (c == " " || c == "\t" || c == "\r" || c == "\n" || c == "\\u000c" || c == "\\u00a0" || c == "\\ufeff" || c == "\\u2028" || c == "\\u2029") }'

  test_mutant "MN4-map-create" "nit-4" MUT "-" "disable map-create ICC/chain state clear" \
    '  delete icc[$3]; delete icc_name[$3]
  delete chain[$3]' \
    '  if (0) { delete icc[$3]; delete chain[$3] }'

  test_mutant "MN5-malformed-cc" "nit-5" MUT "-" "ignore malformed JS code-creation instead of LOG_ERR" \
    '    if (LOG_ERR == "") LOG_ERR = "malformed JS code-creation at line " NR' \
    '    if (0) LOG_ERR = "malformed JS code-creation at line " NR'

  test_mutant "MF1-key-sym" "fields" MUT "v26_A16" "skip bare symbol(hash <H>) check" \
    '      if (key !~ /^symbol\(hash [0-9a-fA-F]+\)$/) {' \
    '      if (0 && key !~ /^symbol\(hash [0-9a-fA-F]+\)$/) {'

  test_mutant "MF2-tomap-cfs" "fields" MUT "v26_A02" "skip to-map <Symbol: (class_fields_symbol)> check" \
    '      } else if (!(tm in md_seen) || md_cfs[tm] != 1) {' \
    '      } else if (0) {'

  test_mutant "MF3-from-icc" "fields" MUT "-" "skip from-map ICC check (killed through chain path)" \
    '      } else if (!(fm in icc)) {' \
    '      } else if (0) {'

  test_mutant "MF4-from-nocfs" "fields" MUT "-" "skip from-map lacks class_fields_symbol check" \
    '      } else if (!(fm in md_seen) || md_cfs[fm] != 0) {' \
    '      } else if (0) {'

  test_mutant "MF5-mapmove" "fields" MUT "-" "disable map-move ICC tracking" \
    '    if (f in icc) { icc[t] = icc[f]; icc_name[t] = icc_name[f]; delete icc[f]; delete icc_name[f] }' \
    '    if (0 && (f in icc)) { icc[t] = icc[f] }'

  test_mutant "MI1-nscrs" "identity" MUT "43" "skip n_scrs == 1 check" \
    '  if (n_scrs != 1) fail_ambig("target " target " compiled across " n_scrs " scripts")' \
    '  if (0 && n_scrs != 1) fail_ambig("x")'

  test_mutant "MI2-missing-csi" "identity" MUT "canned_R5" "skip R5 missing code-source-info refusal" \
    '    if (!l_has_csi[li]) fail_ambig("missing code-source-info span for location " locs[li])' \
    '    if (!l_has_csi[li]) { l_sid[li] = 10; l_s[li] = 12; l_e[li] = 17 }'

  test_mutant "MI3-ncls" "identity" MUT "-" "weaken ncls != 1 to ncls < 1" \
    '  if (ncls != 1) fail_ambig("found " ncls " class declarations named " target " (want 1)")' \
    '  if (ncls < 1) fail_ambig("found " ncls " class declarations named " target " (want 1)")'

  test_mutant "MI4-def-ctor" "identity" MUT "v26_L07" "disable DEF_CTOR 0-length span match" \
    '    if (s == e && s == cls_kw) {' \
    '    if (0 && s == e && s == cls_kw) {'

  test_mutant "MI5-exp-ctor" "identity" MUT "v26_L01" "disable EXP_CTOR constructor( match" \
    '    if (has_exp_ctor && s == ctor_paren_s && e >= ctor_paren_s && e <= ctor_body_e) {' \
    '    if (0 && has_exp_ctor) {'

  test_mutant "MI6-v22-init" "identity" MUT "v22_L01" "disable V22_INIT exact body span match" \
    '    if ((inst_n > 0 || stat_n > 0) && s == cls_b0 && (e == cls_b1 || e == cls_b1 + 1)) {' \
    '    if (0 && s == cls_b0) {'

  test_mutant "MT1-hashbang" "tokenizer" MUT "v26_T08" "disable #! hashbang skipper" \
    '  if (ULEN >= 2 && U[0] == "#" && U[1] == "!") {' \
    '  if (0 && ULEN >= 2 && U[0] == "#" && U[1] == "!") {'

  test_mutant "MT2-line-comment" "tokenizer" MUT "v26_L16" "disable // single-line comment skipper" \
    '    if (c == "/" && pos + 1 < ULEN && U[pos + 1] == "/") {' \
    '    if (0 && c == "/" && pos + 1 < ULEN) {'

  test_mutant "MT3-block-comment" "tokenizer" MUT "v26_T07" "disable /* */ block comment skipper" \
    '    if (c == "/" && pos + 1 < ULEN && U[pos + 1] == "*") {' \
    '    if (0 && c == "/" && pos + 1 < ULEN) {'

  test_mutant "MT4-html-comment" "tokenizer" MUT "v26_T02" "disable CJS <!-- HTML comment skipper" \
    '    if (c == "<" && pos + 3 < ULEN && U[pos + 1] == "!" && U[pos + 2] == "-" && U[pos + 3] == "-") {' \
    '    if (0 && c == "<" && pos + 3 < ULEN) {'

  test_mutant "MT5-string" "tokenizer" MUT "v26_T01" "disable string literal skipper" \
    '    if (c == "\047" || c == "\"") {' \
    '    if (0 && (c == "\047" || c == "\"")) {'

  test_mutant "MT6-template" "tokenizer" MUT "v26_T01" "disable template literal skipper" \
    '    # Template literal `...`
    if (c == "`") {' \
    '    # Template literal `...`
    if (0 && c == "`") {'

  # cw-r3: the cw-r2 anchor `if (c == "/" && PREV_REGEX) {` is gone (the / decision replaced it); the regex literal
  # skipper is now the RE branch after slash_route. Disabling it lexes every settled-RE / as the punctuator /.
  test_mutant "MT7-regex" "tokenizer" MUT "v26_T01" "disable regex literal /.../ skipper (r3: RE branch after the / decision)" \
    '      if (rt == "RE") {' \
    '      if (0 && rt == "RE") {'

  test_mutant "MT8-brace-depth" "tokenizer" MUT "v26_L01" "disable brace depth increment on {" \
    '      DEPTH++
      BTOP++
      BSTACK[BTOP] = "B"' \
    '      if (0) DEPTH++
      BTOP++
      BSTACK[BTOP] = "B"'

  test_mutant "MT9-class-kw" "tokenizer" MUT "44" "match function keyword as class keyword" \
    '    if (TK_K[t] == "ID" && TK_T[t] == "class" && (t == 1 || TK_T[t - 1] != ".")) {' \
    '    if (TK_K[t] == "ID" && (TK_T[t] == "class" || TK_T[t] == "function") && (t == 1 || TK_T[t - 1] != ".")) {'

  test_mutant "MT10-ctor-kw" "tokenizer" MUT "v26_L01" "disable constructor( recognition in parse_class_body" \
    '      if (!is_st && cur == ne && TK_K[cur] == "ID" && TK_T[cur] == "constructor") {' \
    '      if (0 && !is_st && TK_T[cur] == "constructor") {'

  test_mutant "MT11-unesc-x2c" "unescape" MUT "v26_L16,v26_R1a" "disable \\xHH unescape branch" \
    '    else if (nx == "x") {' \
    '    else if (0 && nx == "x") {'

  # --- B. cw-r3 anchors (coder B, r3/B/MUTANT-ANCHORS.tsv) and C. cw-r3b settles (r3b/C3/MUTANT-ANCHORS-r3b.tsv) ---
  # Columns: id area kind named old new what. EQUIV arguments (the run checks them: any change = FINDING):
  #   MS-r2d-of     RETIRED in cw-r3c: F-C3-1 removed the dead `LT_T != "of"` conjunct it edited (`of` is in
  #                 REGEX_KW, so `!(LT_T in REGEX_KW)` already rejects it; r3b ran it EQUIVALENT).
  #   MS-r2d-guard  every token the guarded block settles (ID not in REGEX_KW, NUM, STR, TPL, REGEX, `]`, `)`) sets
  #                 PREV_REGEX = 0 in push_tok (and st_load restores LT_K with PREV_REGEX together), and LT_K != "";
  #                 so with NL_WS || NL_CM row 1 has already returned sl_refuse(...) before the block. `if (1)` only
  #                 differs where that return is gone; under CTRL-AGREE-ONLY row 1 still RETURNS (sl_refuse gives ""),
  #                 so the stacked run is AGREE-ONLY itself (section D prints it).
  #   MA-st-mem     cw-r3d (Q-CW-PREREAD3 (a)): the RESYNC member flags differ only if one reading has PUNC `.` as the
  #                 last token before the equal ID and the other covers that `.` with a token ending before the ID.
  #                 Only whitespace / comments lie between, so that token ends either in a comment that the other
  #                 reading opens inside the WINDOW (a K event at an offset the covering reading cannot match: step e
  #                 refuses with or without the check) or with the `.` itself: a NUM. That NUM starts at a digit that
  #                 the `.` reading holds in no NUM of its own, i.e. a FIRST regex flag (any later flag continues an
  #                 ID / flags token over it, Q-CW-PREREAD2 (a)); digit-first flags now refuse at step a / re_scan.
  #                 Row 109 (its r3c killer, flags `2a`) reads the digit-first refusal with or without the check.
  CTRL_OLD=""; CTRL_NEW=""; GUARD_OLD=""; GUARD_NEW=""
  # cw-r3e (REVIEW-U2b nit, "layered arms"): refusal arms with NO harness row, recorded here instead of a MUT row,
  # because a MUT on each would survive by design (lines = a5904f6f; r3e = +2). None fails open when neutered:
  #   S11 :516  TEXT only (rows 103 / 107 / 108 then read `scan error in the DIV reading: `; same decision + class)
  #   S11 :523  layered: no self-test row or case cell reaches it (the :516 arm refuses first)
  #   P1  :777  TEXT only (row 78 falls to P2, same decision + class)
  #   R32 :604, R31 :752  layered: no row prints them; both fall to P4 (same decision + class)
  #   RS_POS :501  EQUIVALENT: pos == LE after every reading step, so the position check never differs at RESYNC
  #   R28 :415  EQUIVALENT to the :424 `!closed` arm (both refuse an unclosed literal at the LINE bound)
  # cw-r3f FIX-2 reverted (MT-dots): `...` lexed as three . tokens again AND the 9648ef9e look-behind back
  test_mutant "MT-dots" "dots" MUT "194,195" "FIX-2 reverted: ... as three . tokens + the member look-behind back" \
    '    if (c == "." && pos + 2 < ULEN && U[pos + 1] == "." && U[pos + 2] == ".") {' \
    '    if (0 && c == "." && pos + 2 < ULEN) {' \
    '    mem = (LT_K == "PUNC" && LT_T == ".") ? 1 : 0' \
    '    mem = (LT_K == "PUNC" && LT_T == "." && !(LT_S > 0 && U[LT_S - 1] == ".")) ? 1 : 0'
  while IFS=$'\t' read -r m_id m_area m_kind m_named m_old m_new m_what; do
    [[ -z "$m_id" || "$m_id" == \#* ]] && continue
    if [[ "$m_kind" == "CTRL" ]]; then
      CTRL_OLD="$m_old"; CTRL_NEW="$m_new"
      test_mutant "$m_id" "$m_area" CTRL "$m_named" "$m_what" "$m_old" "$m_new"   # count check only
      n_ctrl=$((n_ctrl + 1)); continue
    fi
    if [[ "$m_id" == "MS-r2d-guard" ]]; then GUARD_OLD="$m_old"; GUARD_NEW="$m_new"; fi
    test_mutant "$m_id" "$m_area" "$m_kind" "$m_named" "$m_what" "$m_old" "$m_new"
  done <<'MUTANT_TSV_EOF'
MS-r1-ws	slash-r1	MUT	75	(NL_WS || NL_CM)	(0 || NL_CM)	row 1: LineTerminator in whitespace not counted
MS-r1-cm	slash-r1	MUT	76	(NL_WS || NL_CM)	(NL_WS || 0)	row 1: LineTerminator inside /* */ not counted
MS-r2-priv	slash-r2	MUT	69	  if (LT_K == "PRIV") return "DIV"	  if (0) return "DIV"	row 2: #n division settle dropped
MS-r2-member	slash-r2	MUT	70	  if (LT_K == "ID" && LT_MEM) return "DIV"	  if (0) return "DIV"	row 2: member-name division settle dropped
MS-r2-dots	slash-r2	MUT	72	mem = (LT_K == "PUNC" && LT_T == ".") ? 1 : 0	mem = (LT_K == "PUNC" && (LT_T == "." || LT_T == "...")) ? 1 : 0	row 2: a ... counted as a member dot (r3f re-pin: the look-behind it edited is gone, FIX-2)
MS-r2-extends	slash-r2	MUT	73	  if (LT_K == "ID" && LT_T == "extends") return "RE"	  if (0) return "RE"	row 2: extends regex settle dropped
MS-r3-brace	slash-r3	MUT	46	if (LT_K == "PUNC" && LT_T == "}") return	if (0) return	row 3 token }
MS-r3-head	slash-r3	MUT	51	if (LT_K == "PUNC" && LT_T == ")" && LT_SH) return	if (0) return	row 3 token statement-head )
MS-r3-pp	slash-r3	MUT	58	if (LT_K == "PUNC" && LT_T == "++") return	if (0) return	row 3 token ++
MS-r3-mm	slash-r3	MUT	59	if (LT_K == "PUNC" && LT_T == "--") return	if (0) return	row 3 token --
MS-r3-of	slash-r3	MUT	60	if (LT_K == "ID" && LT_T == "of") return	if (0) return	row 3 token of
MS-r3-await	slash-r3	MUT	61	if (SCR_CJS && LT_K == "ID" && LT_T == "await") return	if (0) return	row 3 token .cjs await
MS-r3-yield	slash-r3	MUT	62	if (SCR_CJS && LT_K == "ID" && LT_T == "yield") return	if (0) return	row 3 token .cjs yield
MS-cjs-await	slash-r3	MUT	63	if (SCR_CJS && LT_K == "ID" && LT_T == "await") return	if (LT_K == "ID" && LT_T == "await") return	row 3 .cjs-only condition (await)
MS-cjs-yield	slash-r3	MUT	64	if (SCR_CJS && LT_K == "ID" && LT_T == "yield") return	if (LT_K == "ID" && LT_T == "yield") return	row 3 .cjs-only condition (yield)
MK-if	keyword	MUT	51	split("if while for with", hk, " ")	split("while for with", hk, " ")	keyword if
MK-while	keyword	MUT	54	split("if while for with", hk, " ")	split("if for with", hk, " ")	keyword while
MK-for	keyword	MUT	53	split("if while for with", hk, " ")	split("if while with", hk, " ")	keyword for
MK-forawait	keyword	MUT	55	LT_T == "await" && LT_FA) hd = "for await"	LT_T == "await" && 0) hd = "for await"	keyword for await
MK-with	keyword	MUT	56	split("if while for with", hk, " ")	split("if while for", hk, " ")	keyword with
MP-push	stack	MUT	47	      BTOP++; BSTACK[BTOP] = "P"; BHEAD[BTOP] = hd	      BHEAD[BTOP + 1] = hd	stack action: ( push
MP-pop	stack	MUT	47	sh = (BHEAD[BTOP] != ""); BTOP--	sh = (BHEAD[BTOP] != "")	stack action: ) pop
MP-record	stack	MUT	51	BSTACK[BTOP] = "P"; BHEAD[BTOP] = hd	BSTACK[BTOP] = "P"; BHEAD[BTOP] = ""	stack action: keyword record
MP-kind-paren	stack	MUT	81	if (BSTACK[BTOP] != "P") { TOK_ERR = "closer ) does not match the open frame"; return 0 }	if (0) { TOK_ERR = "closer ) does not match the open frame"; return 0 }	stack action: kind-mismatch check on )
MP-kind-brace	stack	MUT	79	if (BSTACK[BTOP] == "P") { TOK_ERR = "closer } does not match the open frame"; return 0 }	if (0) { TOK_ERR = "closer } does not match the open frame"; return 0 }	stack action: kind-mismatch check on }
MP-eof	stack	MUT	80	if (BTOP != 0) { TOK_ERR = "unclosed paren at EOF"; return 0 }	if (0) { TOK_ERR = "unclosed paren at EOF"; return 0 }	open ( at EOF check
MA-K1	agree-K	MUT	92	split("1 2 3 4 5 6 7 8 9 10", kc, " ")	split("2 3 4 5 6 7 8 9 10", kc, " ")	step e drops K1
MA-K2	agree-K	MUT	93	split("1 2 3 4 5 6 7 8 9 10", kc, " ")	split("1 3 4 5 6 7 8 9 10", kc, " ")	step e drops K2
MA-K3	agree-K	MUT	94	split("1 2 3 4 5 6 7 8 9 10", kc, " ")	split("1 2 4 5 6 7 8 9 10", kc, " ")	step e drops K3
MA-K4	agree-K	MUT	95	split("1 2 3 4 5 6 7 8 9 10", kc, " ")	split("1 2 3 5 6 7 8 9 10", kc, " ")	step e drops K4
MA-K5	agree-K	MUT	96	split("1 2 3 4 5 6 7 8 9 10", kc, " ")	split("1 2 3 4 6 7 8 9 10", kc, " ")	step e drops K5
MA-K6	agree-K	MUT	97	split("1 2 3 4 5 6 7 8 9 10", kc, " ")	split("1 2 3 4 5 7 8 9 10", kc, " ")	step e drops K6
MA-K7	agree-K	MUT	98	split("1 2 3 4 5 6 7 8 9 10", kc, " ")	split("1 2 3 4 5 6 8 9 10", kc, " ")	step e drops K7
MA-K8	agree-K	MUT	99	split("1 2 3 4 5 6 7 8 9 10", kc, " ")	split("1 2 3 4 5 6 7 9 10", kc, " ")	step e drops K8
MA-K9	agree-K	MUT	100	split("1 2 3 4 5 6 7 8 9 10", kc, " ")	split("1 2 3 4 5 6 7 8 10", kc, " ")	step e drops K9
MA-K10	agree-K	MUT	101	split("1 2 3 4 5 6 7 8 9 10", kc, " ")	split("1 2 3 4 5 6 7 8 9", kc, " ")	step e drops K10 (Q-CW-SLASHBRACKET (a))
MA-line	agree-step	MUT	103	  RD_LIM = line_end(p)	  RD_LIM = ULEN	LINE bound: a reading may cross a LineTerminator
MA-stepa	agree-step	MUT	102	if (e < 0) { TOK_ERR = ""; rt = "DIV" }	if (0) { TOK_ERR = ""; rt = "DIV" }	step a pre-check dropped
MA-nested	agree-step	MUT	104	else if (RD) { TOK_ERR = "slash: nested / in a window"; return 0 }	else if (RD) rt = "DIV"	step b nested refusal dropped (nested / settles division)
MA-scanerr	agree-step	MUT	105	  TOK_ERR = "slash: scan error in the " RNAME[r] " reading: " TOK_ERR; return 0	  TOK_ERR = ""; return ag_take(3 - r) + 1	step d scan-error refusal dropped (the other reading wins)
MA-st-stack	agree-state	MUT	107	  if (RS_FST[1] != RS_FST[2]) return 0	  if (0) return 0	RESYNC STATE: frame stack
MA-st-bal	agree-state	MUT	108	  if (RS_BAL[1] != RS_BAL[2]) return 0	  if (0) return 0	RESYNC STATE: bracket balance
MA-st-last	agree-state	MUT	107	  if (RS_LK[1] != RS_LK[2] || RS_LT[1] != RS_LT[2] || RS_LS[1] != RS_LS[2] || RS_LE[1] != RS_LE[2]) return 0	  if (0) return 0	RESYNC STATE: last token (kind, text, start, end)
MA-st-mem	agree-state	EQUIV	-	  if (RS_MEM[1] != RS_MEM[2]) return 0	  if (0) return 0	RESYNC STATE: member-name flag
MA-st-sh	agree-state	MUT	110	  if (RS_SH[1] != RS_SH[2]) return 0	  if (0) return 0	RESYNC STATE: popped-) record
MA-st-fa	agree-state	MUT	111	  if (RS_FA[1] != RS_FA[2]) return 0	  if (0) return 0	RESYNC STATE: for-before-await
MA-stepf	agree-stepf	STEPF	112,113,114,167,168,172,173	  return ag_take(SF_PR ? 2 : 1)	  return ag_take(SF_PR ? 1 : 2)	step f reading choice flipped; rows 112-114, 167-168, 172-173 must read as unmutated (Q-CW-PREREAD (a))
CTRL-AGREE-ONLY	control	CTRL	115,116,117,118,119	function sl_refuse(why, r3) {	function sl_refuse(why, r3) { return ""	every row-1 / row-3 refusal goes to the agreement check; row 2 stays
MS-r2d-id	slash-r2d	MUT	120	    if (LT_K == "ID" && !(LT_T in REGEX_KW)) return "DIV"	    if (0) return "DIV"	D1: ID division settle dropped
MS-r2d-kw	slash-r2d	MUT	130,131,132	    if (LT_K == "ID" && !(LT_T in REGEX_KW)) return "DIV"	    if (LT_K == "ID") return "DIV"	D1: REGEX_KW guard dropped
MS-r2d-num	slash-r2d	MUT	121	    if (LT_K == "NUM" || LT_K == "STR" || LT_K == "TPL" || LT_K == "REGEX") return "DIV"	    if (LT_K == "STR" || LT_K == "TPL" || LT_K == "REGEX") return "DIV"	D2: NUM division settle dropped
MS-r2d-str	slash-r2d	MUT	122	    if (LT_K == "NUM" || LT_K == "STR" || LT_K == "TPL" || LT_K == "REGEX") return "DIV"	    if (LT_K == "NUM" || LT_K == "TPL" || LT_K == "REGEX") return "DIV"	D3: STR division settle dropped
MS-r2d-tpl	slash-r2d	MUT	123	    if (LT_K == "NUM" || LT_K == "STR" || LT_K == "TPL" || LT_K == "REGEX") return "DIV"	    if (LT_K == "NUM" || LT_K == "STR" || LT_K == "REGEX") return "DIV"	D4: template tail division settle dropped
MS-r2d-regex	slash-r2d	MUT	124	    if (LT_K == "NUM" || LT_K == "STR" || LT_K == "TPL" || LT_K == "REGEX") return "DIV"	    if (LT_K == "NUM" || LT_K == "STR" || LT_K == "TPL") return "DIV"	D5: REGEX division settle dropped
MS-r2d-rbrk	slash-r2d	MUT	125	    if (LT_K == "PUNC" && LT_T == "]") return "DIV"	    if (0) return "DIV"	D6: ] division settle dropped
MS-r2d-rpar	slash-r2d	MUT	126	    if (LT_K == "PUNC" && LT_T == ")" && !LT_SH) return "DIV"	    if (0) return "DIV"	D7: ) division settle dropped
MS-r2d-rparsh	slash-r2d	MUT	51,52,53,54,55,56,57,119	    if (LT_K == "PUNC" && LT_T == ")" && !LT_SH) return "DIV"	    if (LT_K == "PUNC" && LT_T == ")") return "DIV"	D7: !LT_SH guard dropped (statement-head ) settles division)
MS-r2d-guard	slash-r2d	EQUIV	-	  if (!NL_WS && !NL_CM) {	  if (1) {	row 2 division settles: no-LineTerminator guard dropped
MS-r2r-op01	slash-r2r	MUT	140	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	RE_OPS drops token =
MS-r2r-op02	slash-r2r	MUT	141	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	RE_OPS drops token (
MS-r2r-op03	slash-r2r	MUT	142	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	RE_OPS drops token ,
MS-r2r-op04	slash-r2r	MUT	143	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	RE_OPS drops token =>
MS-r2r-op05	slash-r2r	MUT	144	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	RE_OPS drops token ==
MS-r2r-op06	slash-r2r	MUT	145	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	RE_OPS drops token !=
MS-r2r-op07	slash-r2r	MUT	146	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == != >= < > + - * % & | ^ ! ~ ? :", ro, " ")	RE_OPS drops token <=
MS-r2r-op08	slash-r2r	MUT	147	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == != <= < > + - * % & | ^ ! ~ ? :", ro, " ")	RE_OPS drops token >=
MS-r2r-op09	slash-r2r	MUT	148	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == != <= >= > + - * % & | ^ ! ~ ? :", ro, " ")	RE_OPS drops token <
MS-r2r-op10	slash-r2r	MUT	149	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == != <= >= < + - * % & | ^ ! ~ ? :", ro, " ")	RE_OPS drops token >
MS-r2r-op11	slash-r2r	MUT	150	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == != <= >= < > - * % & | ^ ! ~ ? :", ro, " ")	RE_OPS drops token +
MS-r2r-op12	slash-r2r	MUT	151	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == != <= >= < > + * % & | ^ ! ~ ? :", ro, " ")	RE_OPS drops token -
MS-r2r-op13	slash-r2r	MUT	152	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == != <= >= < > + - % & | ^ ! ~ ? :", ro, " ")	RE_OPS drops token *
MS-r2r-op14	slash-r2r	MUT	153	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == != <= >= < > + - * & | ^ ! ~ ? :", ro, " ")	RE_OPS drops token %
MS-r2r-op15	slash-r2r	MUT	154	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == != <= >= < > + - * % | ^ ! ~ ? :", ro, " ")	RE_OPS drops token &
MS-r2r-op16	slash-r2r	MUT	155	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == != <= >= < > + - * % & ^ ! ~ ? :", ro, " ")	RE_OPS drops token |
MS-r2r-op17	slash-r2r	MUT	156	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == != <= >= < > + - * % & | ! ~ ? :", ro, " ")	RE_OPS drops token ^
MS-r2r-op18	slash-r2r	MUT	157	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == != <= >= < > + - * % & | ^ ~ ? :", ro, " ")	RE_OPS drops token !
MS-r2r-op19	slash-r2r	MUT	158	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == != <= >= < > + - * % & | ^ ! ? :", ro, " ")	RE_OPS drops token ~
MS-r2r-op20	slash-r2r	MUT	159	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ :", ro, " ")	RE_OPS drops token ?
MS-r2r-op21	slash-r2r	MUT	160	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")	  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ?", ro, " ")	RE_OPS drops token :
MS-r2r-route	slash-r2r	MUT	140,141,142,143,144,145,146,147,148,149,150,151,152,153,154,155,156,157,158,159,160,161,166,33	  if (LT_K == "PUNC" && (LT_T in RE_OPS)) return "RE"	  if (0) return "RE"	whole RE_OPS regex route dropped
MS-r3c-flags	re-flags	MUT	167	  while (pos < lim && is_id_part(U[pos])) {	  while (pos < lim && U[pos] ~ /^[a-zA-Z]$/) {	Q-CW-PREREAD2 (a): regex flags back to [a-zA-Z] (F-E1)
MS-r3c-nonascii	re-flags	MUT	169,170	    if (length(U[pos]) > 1) { TOK_ERR = "non-ASCII regex flag " U[pos]; return -2 }	    if (0) { TOK_ERR = "non-ASCII regex flag " U[pos]; return -2 }	non-ASCII flag unit taken as a flag (no refusal)
MS-r3c-rawbyte	re-flags	MUT	171	  if (pos < lim && (U[pos] in ORD)) {	  if (0) {	raw high byte after the flags not refused
MS-r3c-stepa2	re-flags	MUT	170	        if (e == -2) return 0	        if (0) return 0	step a: an unclassifiable flag unit turns into a division reading
MS-r3d-digit	re-flags	MUT	172,175	  if (pos < lim && U[pos] ~ /^[0-9]$/) {	  if (0) {	Q-CW-PREREAD3 (a): a digit-first flag taken as a flag (F-R3C-1)
MT-r29	tokenizer	MUT	174	    if (is_nl(U[pos])) { TOK_ERR = "unterminated regex literal"; return -1 }	    if (0) { TOK_ERR = "unterminated regex literal"; return -1 }	R29 refusal dropped
MT-lsps	lsps	MUT	176,177,178,179,180	\\ufeff" || c == "\\u2028" || c == "\\u2029") }	\\ufeff") }	Q-CW-LSPS (a) reverted: U+2028 / U+2029 dropped from is_ws (PUNC tokens again, no bol / NL_WS)
MT-numdot	numdot	MUT	183,r3f/N001-min-v26	      pos = num_scan(pos)	      pos++; while (pos < ULEN && U[pos] ~ /^[0-9A-Za-z_.]/) pos++	FIX-1 reverted: the greedy 9648ef9e NUM scan back
MT-numdot2	numdot	MUT	183,184,185,186,187	    if (c == "." && LT_K == "NUM") {	    if (0) {	FIX-1: the member-dot-after-NUM refusal dropped
MT-numend	numdot	MUT	189,190,191,193	  if (p < ULEN && (is_id_start(U[p]) || is_dig(U[p]) || U[p] == "\\")) {	  if (0) {	FIX-1: the IdentifierStart / digit / backslash after-literal refusal dropped
MT-idesc	escape	MUT	196,197,r3f/N024-min-v26,r3f/F256-v26	    if (c == "\\") { TOK_ERR = "escape sequence in code"; return 0 }	    if (0) { TOK_ERR = "escape sequence in code"; return 0 }	FIX-3: the code-backslash refusal dropped
MT-header	header	MUT	202,200,201,r3f/N015-min-v26,r3f/N017-min-v26	        else fail_ambig("class " target " is not followed by { or extends")	        else open_t = body_open(t + 2, TK_D[t], 0)	FIX-4 reverted: a non-declaration pair scans for the next same-depth { (9648ef9e)
MT-heritage	heritage	MUT	206,209,203,207	open_t = body_open(t + 3, TK_D[t], 1)	open_t = body_open(t + 3, TK_D[t], 0)	FIX-5 reverted: the heritage allowlist off (first { at balance 0 = body, 9648ef9e)
MT-her-empty	heritage	MUT	207	      if (chk && j == j0) { HER_TOK = tt; return -2 }	      if (0) { HER_TOK = tt; return -2 }	FIX-5: an empty heritage (first { right after extends) taken as the body
MT-her-opt	heritage	MUT	205	      if (k == "PUNC" && tt == "?" && j + 1 <= NTOK	      if (0 && k == "PUNC" && tt == "?" && j + 1 <= NTOK	FIX-5: the ?. allowance dropped (over-refusal)
MT-tripwire	tripwire	MUT	210,211	  if (tw >= 0) fail_ambig(	  if (0) fail_ambig(	FIX-6: the tripwire refusal dropped
MT-tw-bound	tripwire	MUT	212	    if (k > 0 && is_id_part(U[k - 1])) continue	    if (0) continue	FIX-6: the word start bound dropped (subclass C trips)
MT-tw-bs	tripwire	MUT	211	    if (U[q] == "\\") return k	    if (0) return k	FIX-6: the class + backslash arm dropped
MT-her-fn	heritage	MUT	215	split("class function new async await yield", hn, " ")	split("class new async await yield", hn, " ")	FIX-5: function dropped from the heritage refusal list (body = the function body)
MUTANT_TSV_EOF
  [[ -n "$CTRL_OLD" && -n "$GUARD_OLD" ]] || { printf 'FATAL: CTRL-AGREE-ONLY or MS-r2d-guard anchor missing\n' >&2; exit 3; }

  # --- D. AGREE-ONLY control (CTRL-AGREE-ONLY): every route row must still read `AMBIGUOUS slash` ---
  printf '\n=== AGREE-ONLY control (row 1 and row 3 refusals -> agreement check; row 2 settles stay) ===\n'
  apply_mutant "$PROTO" "$T/agree.sh" "$CTRL_OLD" "$CTRL_NEW" >/dev/null || { printf 'FATAL: CTRL anchor\n' >&2; exit 2; }
  run_st "$T/agree.sh" "$T/agree.rows"
  a_bad=0; a_n=0
  ag_verdict() { # dec class -> AV
    if [[ "$1" == "AMBIGUOUS" && "$2" == "slash" ]]; then AV="OK"; else AV="FINDING"; fi
  }
  for r in 115 116 117 118 119; do
    IFS=$'\t' read -r x cdc ccl clb cot <<< "$("$AWK_BIN" -F'\t' -v r="$r" '$1 == r' "$T/ctrl.rows")"
    IFS=$'\t' read -r x adc acl alb aot <<< "$("$AWK_BIN" -F'\t' -v r="$r" '$1 == r' "$T/agree.rows")"
    ag_verdict "$adc" "$acl"; a_n=$((a_n + 1)); [[ "$AV" == "OK" ]] || a_bad=$((a_bad + 1))
    printf 'AGREE-ONLY %-7s st r%s %s | ctrl [%s] | agree-only [%s]\n' "$AV" "$r" "$clb" "$cot" "$aot"
  done
  for r in 75 76 133 134 135 136 137 138; do
    IFS=$'\t' read -r x cdc ccl clb cot <<< "$("$AWK_BIN" -F'\t' -v r="$r" '$1 == r' "$T/ctrl.rows")"
    IFS=$'\t' read -r x adc acl alb aot <<< "$("$AWK_BIN" -F'\t' -v r="$r" '$1 == r' "$T/agree.rows")"
    printf 'AGREE-ONLY REPORTED st r%s %s | ctrl [%s] | agree-only [%s]\n' "$r" "$clb" "$cot" "$aot"
  done
  printf 'AGREE-ONLY self-test: [%s] rc=%s; rows changed vs control:\n' "$RS_LAST" "$RS_RC"
  "$AWK_BIN" -F'\t' "$CMP_AWK" "$T/ctrl.rows" "$T/agree.rows" | "$AWK_BIN" -F'\t' '{ printf "    st r%s %s [%s] -> [%s]\n", $1, $2, $3, $4 }'
  ROUTE_IDS="R3B1 R3B1c R3B2 R3B2w R3B2f R3B2fa R3B3 R3S1c R3S2pp R3S2mm R3S2of R3S2aw R3S2yd R3S3 R3S3c R3K10c"
  route_cell() { # script-label script log tag -> prints one line
    run_one "$T/ctrl.sh" "$2" C identity; local crc="$G_RC" cout="$G_OUT" ccl="-"
    [[ "${cout%% *}" == AMBIGUOUS ]] && { reason_class "$cout" C; ccl="$RC_CLASS"; }
    run_one "$1" "$2" C identity; local arc="$G_RC" aout="$G_OUT" acl="-"
    [[ "${aout%% *}" == AMBIGUOUS ]] && { reason_class "$aout" C; acl="$RC_CLASS"; }
    ag_verdict "${aout%% *}" "$acl"
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$AV" "$3" "$crc" "$ccl" "$(one_line "$cout")" "$arc" "$(one_line "$aout")"
  }
  for id in $ROUTE_IDS; do
    if [[ -f "$CASES_DIR/r3/$id/canned.log" ]]; then
      IFS=$'\t' read -r AV tg crc ccl cout arc aout <<< "$(route_cell "$T/agree.sh" "$CASES_DIR/r3/$id/canned.log" "canned/$id")"
      a_n=$((a_n + 1)); [[ "$AV" == "OK" ]] || a_bad=$((a_bad + 1))
      printf 'AGREE-ONLY %-7s %s | ctrl rc=%s [%s] | agree-only rc=%s [%s]\n' "$AV" "$tg" "$crc" "$cout" "$arc" "$aout"
    else
      for nd in $R3_NODES; do
        lf="$LOGS_R3/$nd/$id.log.gz"; [[ -f "$lf" ]] || { printf 'FATAL: missing route log %s\n' "$lf" >&2; exit 2; }
        IFS=$'\t' read -r AV tg crc ccl cout arc aout <<< "$(route_cell "$T/agree.sh" "$lf" "$nd/$id")"
        a_n=$((a_n + 1)); [[ "$AV" == "OK" ]] || a_bad=$((a_bad + 1))
        printf 'AGREE-ONLY %-7s %s | ctrl rc=%s [%s] | agree-only rc=%s [%s]\n' "$AV" "$tg" "$crc" "$cout" "$arc" "$aout"
      done
    fi
  done
  printf 'AGREE-ONLY SUMMARY: route cells=%s ok=%s finding=%s\n' "$a_n" "$((a_n - a_bad))" "$a_bad"
  findings=$((findings + a_bad))

  # --- E. MS-r2d-guard stacked on AGREE-ONLY: does the LT guard keep the control real? ---
  printf '\n=== MS-r2d-guard stacked on CTRL-AGREE-ONLY (rows 74 / 117, R3S3 on 5 nodes, R3S3c) ===\n'
  cp "$T/agree.sh" "$T/agree0.sh"
  apply_mutant "$T/agree0.sh" "$T/stack.sh" "$GUARD_OLD" "$GUARD_NEW" >/dev/null || { printf 'FATAL: guard anchor on AGREE-ONLY copy\n' >&2; exit 2; }
  run_st "$T/stack.sh" "$T/stack.rows"
  for r in 74 117; do
    IFS=$'\t' read -r x cdc ccl clb cot <<< "$("$AWK_BIN" -F'\t' -v r="$r" '$1 == r' "$T/ctrl.rows")"
    IFS=$'\t' read -r x adc acl alb aot <<< "$("$AWK_BIN" -F'\t' -v r="$r" '$1 == r' "$T/agree.rows")"
    IFS=$'\t' read -r x sdc scl slb sot <<< "$("$AWK_BIN" -F'\t' -v r="$r" '$1 == r' "$T/stack.rows")"
    printf 'STACKED st r%s %s | ctrl [%s] | agree-only [%s] | agree-only+guard [%s]\n' "$r" "$clb" "$cot" "$aot" "$sot"
  done
  printf 'STACKED self-test: [%s] rc=%s; rows that differ from AGREE-ONLY alone:\n' "$RS_LAST" "$RS_RC"
  "$AWK_BIN" -F'\t' "$CMP_AWK" "$T/agree.rows" "$T/stack.rows" | "$AWK_BIN" -F'\t' '{ printf "    st r%s %s [%s] -> [%s]\n", $1, $2, $3, $4 }'
  printf 'STACKED (end of row list)\n'
  for c in "canned/R3S3c|$CASES_DIR/r3/R3S3c/canned.log" "v22.23.5/R3S3|$LOGS_R3/v22.23.5/R3S3.log.gz" \
           "v24.22.3/R3S3|$LOGS_R3/v24.22.3/R3S3.log.gz" "v26.3.1/R3S3|$LOGS_R3/v26.3.1/R3S3.log.gz" \
           "v26.8.2/R3S3|$LOGS_R3/v26.8.2/R3S3.log.gz" "v27-alpha/R3S3|$LOGS_R3/v27-alpha/R3S3.log.gz"; do
    tg="${c%%|*}"; lf="${c#*|}"
    run_one "$T/ctrl.sh" "$lf" C identity; o1="rc=$G_RC [$(one_line "$G_OUT")]"
    run_one "$T/agree.sh" "$lf" C identity; o2="rc=$G_RC [$(one_line "$G_OUT")]"
    run_one "$T/stack.sh" "$lf" C identity; o3="rc=$G_RC [$(one_line "$G_OUT")]"
    printf 'STACKED %s | ctrl %s | agree-only %s | agree-only+guard %s\n' "$tg" "$o1" "$o2" "$o3"
  done

  printf '\nMUTANT SUMMARY: mutants=%d killed_decision=%d killed_class_only=%d survived_text_only=%d survived=%d equivalent=%d stepf_equiv_runs=%d controls=%d findings=%d proto=%s run_mutants=%s\n' \
    "$total" "$k_dec" "$k_cls" "$s_text" "$s_none" "$n_equiv" "$n_stepf" "$n_ctrl" "$findings" "$PROTO_SHA" "$SELF_SHA"
  printf 'END %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  [[ $((s_text + s_none + findings)) -eq 0 ]] && echo 'RESULT ok' || echo 'RESULT FAIL'
} > "$OUT_FILE"

tail -n 3 "$OUT_FILE"
grep -q '^RESULT ok$' "$OUT_FILE"
