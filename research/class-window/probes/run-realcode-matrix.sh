#!/usr/bin/env bash
# Saved-log matrix runner for the 9 real-code suite rows (2 nodes = 18 cells, 0 node spawns).
# Usage: run-realcode-matrix.sh <PROTO> <LOGS_DIR> <OUT_FILE>
# Optional env: PROTO=<path> (overrides argument 1, Law-6), BASE_PROTO=<path> (enables MOVED),
#   REASONS=<path> (default: <this dir>/../cases/REASONS.tsv).
# Every row is a CARRIED ONE / CLASS_FIELDS row compared full-line (cw-r3 C.1). Status per cell: MATCH, WRONG (a ONE /
# CLASS_FIELDS with another line), NEWREF (now `AMBIGUOUS slash`; never re-pinned), MOVED (BASE_PROTO matched, this
# prototype does not, and not a slash / P1-P4 refusal), UNMAPPED (reason maps to no REASONS.tsv row), MISMATCH (any
# other), MISSING, MATRIX_ERR. Same judge as run-matrix.sh. Exit 0 iff every cell is MATCH; 3 on 0 rows / bad REASONS.
set -euo pipefail
export LC_ALL=C

AWK_BIN="${AWK:-awk}"

if [[ $# -ne 3 ]]; then
  printf 'Usage: %s <PROTO> <LOGS_DIR> <OUT_FILE>\n' "$0" >&2
  exit 2
fi

PROTO="${PROTO:-$1}"
LOGS_DIR="$2"
OUT_FILE="$3"
BASE_PROTO="${BASE_PROTO:-}"
CASES_DIR=$(cd -- "$(dirname -- "$0")/../cases" && pwd)

[[ -f "$PROTO" && -r "$PROTO" ]] || { printf 'FATAL: prototype unreadable: %s\n' "$PROTO" >&2; exit 2; }
[[ -z "$BASE_PROTO" || ( -f "$BASE_PROTO" && -r "$BASE_PROTO" ) ]] || { printf 'FATAL: base prototype unreadable: %s\n' "$BASE_PROTO" >&2; exit 2; }
[[ -d "$LOGS_DIR" ]] || { printf 'FATAL: logs dir missing: %s\n' "$LOGS_DIR" >&2; exit 2; }
mkdir -p -- "$(dirname -- "$OUT_FILE")"

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum -- "$1" | "$AWK_BIN" '{print $1}'
  else
    shasum -a 256 -- "$1" | "$AWK_BIN" '{print $1}'
  fi
}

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

extract_sid() {
  local lf="$1" sfile="$2"
  gzip -dc -- "$lf" | CW_SF="$sfile" "$AWK_BIN" -F, '
    BEGIN { sf = "/" ENVIRON["CW_SF"]; sl = length(sf); n = 0; sid = "" }
    $1 == "script-source" && NF == 4 {
      u = $3; ul = length(u)
      if (ul >= sl && substr(u, ul - sl + 1) == sf) {
        if (!(($2) in seen)) { seen[$2] = 1; n++; sid = $2 }
      }
    }
    END { if (n == 1) print sid; else print "ERR_SID_COUNT_" n }
  '
}

PROTO_SHA=$(sha256_of "$PROTO" | cut -c1-8)
BASE_SHA="-"; [[ -n "$BASE_PROTO" ]] && BASE_SHA=$(sha256_of "$BASE_PROTO" | cut -c1-8)
REASONS_SHA=$(sha256_of "$REASONS_TSV" | cut -c1-8)
LOAD1=$(uptime 2>/dev/null | sed -n 's/.*load averages*: *\([^ ,]*\).*/\1/p' || echo "?")

# 9 real-code rows with source-pinned expectations (1-loc -> ONE {sid}; >=2-loc -> ONE {sid}:start-end)
ROWS=(
  "LiteYggdrasil|Yggdrasil.js|SumSequence|identity|ONE {sid}:41230-65080"
  "LiteFastBit32|FastBit32.js|FastBit32|identity|ONE {sid}"
  "LiteFastBit32|FastBit32.js|FastBit1024|identity|ONE {sid}:20200-37451"
  "LiteFastBit32|FastBit32.js|FastBit1024|fields|CLASS_FIELDS"
  "LiteFastBit32|FastBit32.js|FastBit64|identity|ONE {sid}:41638-52659"
  "LiteFastBit32|FastBit32.js|FastBit64|fields|CLASS_FIELDS"
  "LiteSignal|Signal.js|ReactiveNode|identity|ONE {sid}"
  "LiteArena|Arena.js|Arena|identity|ONE {sid}"
  "LiteArena|Arena.js|SparseSet|identity|ONE {sid}"
)

rows=0; match=0; mismatch=0; wrong=0; newref=0; moved=0; moved_dec=0; unmapped=0; missing=0; mxerr=0
{
  printf '# cw-r3 real-code matrix: proto=%s base=%s reasons=%s date=%s load1=%s awk=%s\n' \
    "$PROTO_SHA" "$BASE_SHA" "$REASONS_SHA" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$LOAD1" "$("$AWK_BIN" --version 2>&1 | head -n 1 || echo unknown)"
  printf 'pkg\ttarget\tnode\tmode\texpect_full\tstatus\trc\tclass\troute\tmove\tbase_status\tbase_rc\tbase_output\toutput\n'
  for ntag in v26.8.2 v22.23.5; do
    for spec in "${ROWS[@]}"; do
      IFS='|' read -r pkg sfile tgt mode exp <<< "$spec"
      lf="$LOGS_DIR/${ntag}-${pkg}.log.gz"
      rows=$((rows + 1))
      if [[ ! -f "$lf" ]]; then
        missing=$((missing + 1))
        printf '%s\t%s\t%s\t%s\t%s\tMISSING\t-\t-\t-\t-\t-\t-\t-\tmissing log\n' "$pkg" "$tgt" "$ntag" "$mode" "$exp"
        continue
      fi
      want_full="$exp"
      if [[ "$exp" == "ONE {sid}"* ]]; then
        sid=$(extract_sid "$lf" "$sfile")
        if [[ "$sid" == ERR_SID_COUNT_* || -z "$sid" ]]; then
          mxerr=$((mxerr + 1))
          printf '%s\t%s\t%s\t%s\t%s\tMATRIX_ERR\t-\t-\t-\t-\t-\t-\t-\t%s\n' "$pkg" "$tgt" "$ntag" "$mode" "$exp" "$sid"
          continue
        fi
        want_full="${exp//\{sid\}/$sid}"
      fi
      rc=0; out=$(AWK="$AWK_BIN" /bin/bash "$PROTO" "$lf" "$tgt" "$mode" 2>&1) || rc=$?
      judge "$want_full" "$rc" "$out" "$tgt" 1
      r_st="$ST"; r_cls="$ST_CLS"; r_route="$ST_ROUTE"; mv="-"; bst="-"; brc="-"; bout="-"
      if [[ -n "$BASE_PROTO" ]]; then
        brc=0; bout=$(AWK="$AWK_BIN" /bin/bash "$BASE_PROTO" "$lf" "$tgt" "$mode" 2>&1) || brc=$?
        judge "$want_full" "$brc" "$bout" "$tgt" 1
        bst="$ST"
        if [[ "$bst" == "MATCH" && "$r_st" != "MATCH" && "$r_st" != "NEWREF" && "$r_st" != "UNMAPPED" \
              && "$r_cls" != "slash" && "$r_route" != P[1-4] ]]; then
          if [[ "${bout%% *}" != "${out%% *}" || "$brc" != "$rc" ]]; then mv="decision"; moved_dec=$((moved_dec + 1))
          elif [[ "$r_cls" != "-" ]]; then mv="class"
          else mv="line"; fi
          r_st="MOVED"
        fi
      fi
      case "$r_st" in
        MATCH) match=$((match + 1)) ;;
        WRONG) wrong=$((wrong + 1)) ;;
        NEWREF) newref=$((newref + 1)) ;;
        MOVED) moved=$((moved + 1)) ;;
        UNMAPPED) unmapped=$((unmapped + 1)) ;;
        MATRIX_ERR) mxerr=$((mxerr + 1)) ;;
        *) mismatch=$((mismatch + 1)) ;;
      esac
      printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$pkg" "$tgt" "$ntag" "$mode" "$want_full" "$r_st" "$rc" "$r_cls" "$r_route" "$mv" "$bst" "$brc" "$bout" "$out"
    done
  done
  printf 'SUMMARY\trows=%d\tmatch=%d\tfail=%d\tmismatch=%d\twrong=%d\tnewref=%d\tmoved=%d\tmoved_decision=%d\tunmapped=%d\tmissing=%d\tmatrix_err=%d\tproto=%s\tbase=%s\n' \
    "$rows" "$match" "$((rows - match))" "$mismatch" "$wrong" "$newref" "$moved" "$moved_dec" "$unmapped" "$missing" "$mxerr" "$PROTO_SHA" "$BASE_SHA"
} > "$OUT_FILE"

tail -n 1 "$OUT_FILE"
if [[ "$rows" -eq 0 ]]; then
  printf 'FATAL: 0 rows evaluated\n' >&2
  exit 3
fi
[[ "$match" -eq "$rows" ]]
