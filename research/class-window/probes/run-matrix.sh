#!/usr/bin/env bash
# Parameterized saved-log matrix runner for research/class-window/ (cw-r2; reason-class matcher cw-r3).
# Zero node spawns, zero hardcoded repo/.handoff paths, POSIX bash 3.2 + awk (PATH `awk` or `AWK=`).
#
# Usage:
#   run-matrix.sh <PROTO> <CASES_TSV> <LOGS_DIR> <OUT_FILE>
# Optional env:
#   PROTO=<path>       overrides argument 1 (Law-6 runs point the matrix at a private prototype copy)
#   BASE_PROTO=<path>  a "before" prototype run on the same cells; enables status MOVED (see below)
#   REASONS=<path>     reason-class table (default: <CASES_TSV dir>/REASONS.tsv)
#   NODES_LIST="..."   node tags (default: v22.23.5 v24.22.3 v26.3.1 v26.8.2 v27-alpha)
#
# Matching (cw-r3 C.1, Q-CW-REASONPIN (a)):
# - ONE {sid}... / CLASS_FIELDS expectations: EXACT full decision line, rc 0. <sid> is extracted independently from
#   the log's unique script-source row whose URL ends in /<src_file> (0 or >= 2 matches -> MATRIX_ERR).
# - AMBIGUOUS <class> / NOT_CLASS_FIELDS <class> expectations: rc 1, the same decision token, and the reason CLASS
#   (REASONS.tsv matching rule: longest byte-prefix pattern of that decision, {T} = target) equal to <class>.
#   An unpinned expectation (bare decision) or an unknown class is MATRIX_ERR. A reason no row maps is UNMAPPED.
# Status per cell:
#   MATCH      as above.
#   WRONG      a wrong decision: ONE / CLASS_FIELDS where a refusal is expected, or a ONE with other offsets.
#   NEWREF     a CARRIED (category not r3-*) ONE / CLASS_FIELDS cell that now reads `AMBIGUOUS slash`. Never re-pinned.
#              On an r3-* row the same output is a MISMATCH (a legitimate r3 form must not refuse).
#   MOVED      (BASE_PROTO, carried rows only) the base prototype MATCHES the cell, this prototype does not, and its output is
#              neither a `slash` refusal nor a paren-stack (P1-P4) refusal: an output an exact settle changed.
#              Column move = decision | class | line. A MOVED decision is a section-5 stop item.
#   UNMAPPED   a refusal whose reason maps to no REASONS.tsv row.
#   MISMATCH   any other non-match (e.g. a refusal of another class, rc 2, a carried ONE refusing as non-slash).
#   MISSING / MATRIX_ERR  missing log / sid or expectation error.
#   REPORTED   category r3-teeth-v24 on a v22 node: printed as-is, never counted.
# Guards: missing / empty table, missing / empty / malformed REASONS.tsv, missing expect.txt, expect.txt drift and
# 0 evaluated rows -> exit 3. Canned cases (entry == canned.log) run ONCE (1 cell). Exit 0 iff every counted cell
# is MATCH and rows > 0; else 1.
set -euo pipefail
export LC_ALL=C

AWK_BIN="${AWK:-awk}"

if [[ $# -ne 4 ]]; then
  printf 'Usage: %s <PROTO> <CASES_TSV> <LOGS_DIR> <OUT_FILE>\n' "$0" >&2
  exit 2
fi

PROTO="${PROTO:-$1}"
CASES_TSV="$2"
LOGS_DIR="$3"
OUT_FILE="$4"
BASE_PROTO="${BASE_PROTO:-}"

[[ -f "$PROTO" && -r "$PROTO" ]] || { printf 'FATAL: prototype unreadable: %s\n' "$PROTO" >&2; exit 2; }
[[ -z "$BASE_PROTO" || ( -f "$BASE_PROTO" && -r "$BASE_PROTO" ) ]] || { printf 'FATAL: base prototype unreadable: %s\n' "$BASE_PROTO" >&2; exit 2; }
[[ -s "$CASES_TSV" ]] || { printf 'FATAL: missing or empty cases table: %s\n' "$CASES_TSV" >&2; exit 3; }

CASES_DIR=$(cd -- "$(dirname -- "$CASES_TSV")" && pwd)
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

# Independently extract the unique script-source sid whose URL ends in /<src_file> (never uses prototype!)
extract_sid() {
  local lf="$1" sfile="$2"
  local res
  if [[ "$lf" == *.gz ]]; then
    res=$(gzip -dc -- "$lf" | CW_SF="$sfile" "$AWK_BIN" -F, '
      BEGIN { sf = "/" ENVIRON["CW_SF"]; sl = length(sf); n = 0; sid = "" }
      $1 == "script-source" && NF == 4 {
        u = $3; ul = length(u)
        if (ul >= sl && substr(u, ul - sl + 1) == sf) {
          if (!(($2) in seen)) { seen[$2] = 1; n++; sid = $2 }
        }
      }
      END {
        if (n == 1) print sid
        else print "ERR_SID_COUNT_" n
      }
    ')
  else
    res=$(CW_SF="$sfile" "$AWK_BIN" -F, '
      BEGIN { sf = "/" ENVIRON["CW_SF"]; sl = length(sf); n = 0; sid = "" }
      $1 == "script-source" && NF == 4 {
        u = $3; ul = length(u)
        if (ul >= sl && substr(u, ul - sl + 1) == sf) {
          if (!(($2) in seen)) { seen[$2] = 1; n++; sid = $2 }
        }
      }
      END {
        if (n == 1) print sid
        else print "ERR_SID_COUNT_" n
      }
    ' "$lf")
  fi
  printf '%s' "$res"
}

if [[ -n "${NODES_LIST:-}" ]]; then
  read -r -a NODES <<< "$NODES_LIST"
else
  NODES=(v22.23.5 v24.22.3 v26.3.1 v26.8.2 v27-alpha)
fi

PROTO_SHA=$(sha256_of "$PROTO" | cut -c1-8)
BASE_SHA="-"; [[ -n "$BASE_PROTO" ]] && BASE_SHA=$(sha256_of "$BASE_PROTO" | cut -c1-8)
TSV_SHA=$(sha256_of "$CASES_TSV" | cut -c1-8)
REASONS_SHA=$(sha256_of "$REASONS_TSV" | cut -c1-8)
AWK_VER=$("$AWK_BIN" --version 2>&1 | head -n 1 || "$AWK_BIN" -W version 2>&1 | head -n 1 || echo "unknown")
LOAD1=$(uptime 2>/dev/null | sed -n 's/.*load averages*: *\([^ ,]*\).*/\1/p' || echo "?")

rows=0; match=0; mismatch=0; wrong=0; newref=0; moved=0; moved_dec=0; unmapped=0; missing=0; mxerr=0; reported=0

# emit_cell <cid> <ntag> <mode> <want_full> <rc> <out> <tgt> <carried> <lf> <cat>
emit_cell() {
  local cid="$1" ntag="$2" mode="$3" want="$4" rc="$5" out="$6" tgt="$7" carried="$8" lf="$9" cat="${10}"
  local brc="-" bout="-" mv="-" bst="-" r_st r_cls r_route bdec
  judge "$want" "$rc" "$out" "$tgt" "$carried"
  r_st="$ST"; r_cls="$ST_CLS"; r_route="$ST_ROUTE"
  if [[ -n "$BASE_PROTO" ]]; then
    brc=0; bout=$(AWK="$AWK_BIN" /bin/bash "$BASE_PROTO" "$lf" "$tgt" "$mode" 2>&1) || brc=$?
    judge "$want" "$brc" "$bout" "$tgt" "$carried"
    bst="$ST"
    if [[ "$carried" == "1" && "$bst" == "MATCH" && "$r_st" != "MATCH" && "$r_st" != "NEWREF" && "$r_st" != "UNMAPPED" \
          && "$r_cls" != "slash" && "$r_route" != P[1-4] ]]; then
      bdec="${bout%% *}"
      if [[ "$bdec" != "${out%% *}" || "$brc" != "$rc" ]]; then mv="decision"; moved_dec=$((moved_dec + 1))
      elif [[ "$r_cls" != "-" ]]; then mv="class"
      else mv="line"; fi
      r_st="MOVED"
    fi
  fi
  if [[ "$cat" == "r3-teeth-v24" && "$ntag" == v22* ]]; then
    printf '%s\t%s\t%s\t%s\tREPORTED\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$cid" "$ntag" "$mode" "$want" "$rc" "$r_cls" "$r_route" "$mv" "$bst" "$brc" "$bout" "$out"
    reported=$((reported + 1))
    return 0
  fi
  rows=$((rows + 1))
  case "$r_st" in
    MATCH) match=$((match + 1)) ;;
    WRONG) wrong=$((wrong + 1)) ;;
    NEWREF) newref=$((newref + 1)) ;;
    MOVED) moved=$((moved + 1)) ;;
    UNMAPPED) unmapped=$((unmapped + 1)) ;;
    MATRIX_ERR) mxerr=$((mxerr + 1)) ;;
    *) mismatch=$((mismatch + 1)) ;;
  esac
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$cid" "$ntag" "$mode" "$want" "$r_st" "$rc" "$r_cls" "$r_route" "$mv" "$bst" "$brc" "$bout" "$out"
}

{
  printf '# cw-r3 matrix: proto=%s base=%s tsv=%s reasons=%s date=%s load1=%s awk=%s\n' \
    "$PROTO_SHA" "$BASE_SHA" "$TSV_SHA" "$REASONS_SHA" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$LOAD1" "$AWK_VER"
  printf 'case\tnode\tmode\texpect_full\tstatus\trc\tclass\troute\tmove\tbase_status\tbase_rc\tbase_output\toutput\n'

  while IFS=$'\t' read -r cid rel cat mode tgt entry sfile exp notes; do
    [[ "$cid" == "id" || -z "$cid" ]] && continue
    carried=1; [[ "$cat" == r3-* ]] && carried=0

    # Verify expect.txt matches TSV verbatim
    ef="$CASES_DIR/$rel/expect.txt"
    if [[ ! -f "$ef" ]]; then
      printf 'FATAL: missing expect.txt for %s (%s)\n' "$cid" "$ef" >&2
      exit 3
    fi
    ef_val=$(head -n 1 "$ef")
    if [[ "$ef_val" != "$exp" ]]; then
      printf 'FATAL: expect.txt drift for %s: file=[%s] tsv=[%s]\n' "$cid" "$ef_val" "$exp" >&2
      exit 3
    fi

    if [[ "$entry" == "canned.log" ]]; then
      # Canned fixture: count honestly as 1 cell (never duplicated across 5 nodes!)
      cells=("canned|$CASES_DIR/$rel/canned.log")
    else
      cells=()
      for ntag in "${NODES[@]}"; do
        lf="$LOGS_DIR/$ntag/${cid}.log.gz"
        if [[ ! -f "$lf" && -f "$LOGS_DIR/$ntag/${cid}.log" ]]; then
          lf="$LOGS_DIR/$ntag/${cid}.log"
        fi
        cells+=("$ntag|$lf")
      done
    fi

    for cell in "${cells[@]}"; do
      ntag="${cell%%|*}"; lf="${cell#*|}"
      if [[ ! -f "$lf" ]]; then
        rows=$((rows + 1)); missing=$((missing + 1))
        printf '%s\t%s\t%s\t%s\tMISSING\t-\t-\t-\t-\t-\t-\t-\tmissing log\n' "$cid" "$ntag" "$mode" "$exp"
        continue
      fi

      want_full="$exp"
      if [[ "$exp" == "ONE {sid}"* ]]; then
        sid=$(extract_sid "$lf" "$sfile")
        if [[ "$sid" == ERR_SID_COUNT_* || -z "$sid" ]]; then
          rows=$((rows + 1)); mxerr=$((mxerr + 1))
          printf '%s\t%s\t%s\t%s\tMATRIX_ERR\t-\t-\t-\t-\t-\t-\t-\t%s for /%s\n' "$cid" "$ntag" "$mode" "$exp" "$sid" "$sfile"
          continue
        fi
        want_full="${exp//\{sid\}/$sid}"
      fi

      rc=0; out=$(AWK="$AWK_BIN" /bin/bash "$PROTO" "$lf" "$tgt" "$mode" 2>&1) || rc=$?
      emit_cell "$cid" "$ntag" "$mode" "$want_full" "$rc" "$out" "$tgt" "$carried" "$lf" "$cat"
    done
  done < "$CASES_TSV"

  fail=$((rows - match))
  printf 'SUMMARY\trows=%d\tmatch=%d\tfail=%d\tmismatch=%d\twrong=%d\tnewref=%d\tmoved=%d\tmoved_decision=%d\tunmapped=%d\tmissing=%d\tmatrix_err=%d\treported=%d\tproto=%s\tbase=%s\n' \
    "$rows" "$match" "$fail" "$mismatch" "$wrong" "$newref" "$moved" "$moved_dec" "$unmapped" "$missing" "$mxerr" "$reported" "$PROTO_SHA" "$BASE_SHA"
} > "$OUT_FILE"

tail -n 1 "$OUT_FILE"
if [[ "$rows" -eq 0 ]]; then
  printf 'FATAL: 0 rows evaluated from %s\n' "$CASES_TSV" >&2
  exit 3
fi
[[ "$match" -eq "$rows" ]]
