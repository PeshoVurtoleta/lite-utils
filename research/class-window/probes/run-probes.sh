#!/usr/bin/env bash
# Self-checking CI & local live V8 probe suite for research/class-window/ (cw-r2).
# Runs from a fresh clone with zero .handoff/ paths and zero saved logs in the drop:
# captures its own V8 --log-maps logs into mktemp -d on PATH node (or NODE=/abs/node),
# materializes non-ASCII/CR cases via cases/nonascii/decode.sh with raw-byte SHA-256 check,
# compares ONE / CLASS_FIELDS rows by FULL decision line (decision + independently extracted sid + source-pinned
# span) and AMBIGUOUS / NOT_CLASS_FIELDS rows by decision + reason CLASS (cases/REASONS.tsv, cw-r3 C.1;
# an unpinned bare-decision expectation or an unmapped reason fails), and exits 1 on any failure or zero assertions.
# A failing row names its status: WRONG, NEWREF (a carried ONE / CLASS_FIELDS row now `AMBIGUOUS slash`; rows whose
# label starts with R3 are new, so there it is a MISMATCH), UNMAPPED, MISMATCH, MATRIX_ERR.
# cw-r3 D.1: section 6 adds the `/` route rows (cases/r3/, cases-r3.tsv). A row whose expectation holds on Node >= 24
# only (cases-r3.tsv category r3-teeth-v24) runs on every node, but below Node 24 it prints a REPORTED line with its
# output and is never counted (neither ok nor FAILED).
#
# Usage:
#   /bin/bash research/class-window/probes/run-probes.sh
# Optional env overrides:
#   NODE=/abs/path/to/node  PROTO=/path/to/proto.sh  AWK=/path/to/awk  REASONS=/path/to/REASONS.tsv
set -euo pipefail
export LC_ALL=C

DIR=$(cd -- "$(dirname -- "$0")" && pwd)
CASES="$DIR/../cases"
PROTO="${PROTO:-$DIR/../class-window.prototype.sh}"
DECODE="$CASES/nonascii/decode.sh"
NONASCII_SHA="$CASES/nonascii/SHA256.txt"
NODE_BIN="${NODE:-node}"
AWK_BIN="${AWK:-awk}"
PROBE_ENV=(env -u NODE_OPTIONS -u NODE_V8_COVERAGE -u NODE_COMPILE_CACHE -u NODE_REDIRECT_WARNINGS -u NODE)
V8_FLAGS=(--log-maps --trace-elements-transitions --trace-generalization --no-sparkplug --no-concurrent-recompilation --no-concurrent-sparkplug --no-node-snapshot)

[[ -f "$PROTO" && -r "$PROTO" ]] || { printf 'run-probes: prototype unreadable: %s\n' "$PROTO" >&2; exit 2; }
[[ -f "$DECODE" && -f "$NONASCII_SHA" ]] || { printf 'run-probes: missing nonascii decoder/SHA256.txt\n' >&2; exit 2; }

CASES_DIR="$CASES"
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


T=$(mktemp -d "${TMPDIR:-/tmp}/cw-probes.XXXXXX")
trap 'rm -rf -- "$T"' EXIT

VER=$(cd -- "$T" && "${PROBE_ENV[@]}" "$NODE_BIN" --version)
V8V=$(cd -- "$T" && "${PROBE_ENV[@]}" "$NODE_BIN" -p 'process.versions.v8')
PA=$(cd -- "$T" && "${PROBE_ENV[@]}" "$NODE_BIN" -p 'process.platform + "-" + process.arch')
LOAD1=$(uptime 2>/dev/null | sed -n 's/.*load averages*: *\([^ ,]*\).*/\1/p' || echo "?")
AWK_ID=$("$AWK_BIN" --version 2>&1 | head -n 1 || "$AWK_BIN" -W version 2>&1 | head -n 1 || echo "unknown")
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
NODE_MAJOR=${VER#v}; NODE_MAJOR=${NODE_MAJOR%%.*}
[[ "$NODE_MAJOR" =~ ^[0-9]+$ ]] || { printf 'run-probes: cannot parse node major from version: %s\n' "$VER" >&2; exit 2; }
printf 'PROVENANCE: date=%s load1=%s node=%s v8=%s target=%s bash=%s awk=%s (REPORTED, untimed)\n\n' \
  "$NOW" "$LOAD1" "$VER" "$V8V" "$PA" "$BASH_VERSION" "$AWK_ID"

OKS=0
FAILS=0
REPS=0

pass_row() { OKS=$((OKS + 1)); printf 'ok   %s  [%s]\n' "$1" "$2"; }
fail_row() { FAILS=$((FAILS + 1)); printf 'FAIL %s: got rc=%s [%s] want rc=%s [%s]\n' "$1" "$2" "$3" "$4" "$5"; }

# Independently extract the unique script-source sid whose URL ends in /<src_file>
extract_sid() {
  local lf="$1" sfile="$2"
  CW_SF="$sfile" "$AWK_BIN" -F, '
    BEGIN { sf = "/" ENVIRON["CW_SF"]; sl = length(sf); n = 0; sid = "" }
    $1 == "script-source" && NF == 4 {
      u = $3; ul = length(u)
      if (ul >= sl && substr(u, ul - sl + 1) == sf) {
        if (!(($2) in seen)) { seen[$2] = 1; n++; sid = $2 }
      }
    }
    END { if (n == 1) print sid; else print "ERR_SID_COUNT_" n }
  ' "$lf"
}

run_live_case() { # label rel_dir target mode entry src_file expect_tpl [v24]
  local lbl="$1" rel="$2" tgt="$3" mode="$4" entry="$5" sfile="$6" exp="$7" scope="${8:-}"
  local cdir="$CASES/$rel"
  local rd="$T/$lbl"
  mkdir -p "$rd"

  # Stage case files (materialize *.esc via decode.sh with raw-byte SHA-256 verification)
  if [[ "$rel" == nonascii/* ]]; then
    if ! AWK="$AWK_BIN" /bin/bash "$DECODE" --materialize "$cdir" "$rd" "$NONASCII_SHA"; then
      fail_row "$lbl" "decode-err" "decode.sh failed" "0" "$exp"
      return
    fi
  else
    cp -- "$cdir"/* "$rd/"
  fi

  # Verify expect.txt parity with caller's pinned expectation
  if [[ -f "$cdir/expect.txt" ]]; then
    local ef; ef=$(head -n 1 "$cdir/expect.txt")
    if [[ "$ef" != "$exp" ]]; then
      fail_row "$lbl" "expect-drift" "expect.txt=[$ef]" "0" "$exp"
      return
    fi
  fi

  # Capture V8 --log-maps trace with cwd inside private $rd
  local nrc=0
  ( cd -- "$rd" && exec "${PROBE_ENV[@]}" "$NODE_BIN" "${V8_FLAGS[@]}" "--logfile=$rd/run.log" "./$entry" ) >/dev/null 2>"$rd/node.err" || nrc=$?
  shopt -s nullglob; local lfs=("$rd"/isolate-0x*-run.log); shopt -u nullglob
  if [[ $nrc -ne 0 || ${#lfs[@]} -ne 1 || ! -f "${lfs[0]}" ]]; then
    fail_row "$lbl" "node-rc=$nrc" "logs=${#lfs[@]} err=$(head -c 120 "$rd/node.err" | tr '\n' ' ')" "0" "$exp"
    return
  fi
  local lf="${lfs[0]}"

  local want="$exp" wrc=0
  if [[ "$exp" == "ONE {sid}"* ]]; then
    local sid; sid=$(extract_sid "$lf" "$sfile")
    if [[ -z "$sid" || "$sid" == ERR_SID_COUNT_* ]]; then
      fail_row "$lbl" "sid-err" "$sid for /$sfile" "0" "$exp"
      return
    fi
    want="${exp//\{sid\}/$sid}"
    wrc=0
  elif [[ "$exp" == "CLASS_FIELDS" ]]; then
    wrc=0
  else
    wrc=1
  fi

  local rc=0 out="" carried=1
  [[ "$lbl" == R3* ]] && carried=0
  out=$(AWK="$AWK_BIN" /bin/bash "$PROTO" "$lf" "$tgt" "$mode" 2>&1) || rc=$?
  if [[ "$scope" == "v24" && "$NODE_MAJOR" -lt 24 ]]; then
    REPS=$((REPS + 1))
    printf 'REPORTED %s (expectation holds on Node >= 24 only; %s: not counted) rc=%s [%s]\n' "$lbl" "$VER" "$rc" "$out"
    return
  fi
  judge "$want" "$rc" "$out" "$tgt" "$carried"
  if [[ "$ST" == "MATCH" ]]; then pass_row "$lbl" "$out"
  else fail_row "$lbl [$ST class=$ST_CLS route=$ST_ROUTE]" "$rc" "$out" "$wrc" "$want"; fi
}

run_canned_case() { # label rel_dir target mode expect_tok
  local lbl="$1" rel="$2" tgt="$3" mode="$4" exp="$5"
  local lf="$CASES/$rel/canned.log"
  if [[ ! -f "$lf" ]]; then
    fail_row "$lbl [MISSING]" "missing" "no canned.log" "1" "$exp"
    return
  fi
  local rc=0 out="" carried=1
  [[ "$lbl" == R3* ]] && carried=0
  out=$(AWK="$AWK_BIN" /bin/bash "$PROTO" "$lf" "$tgt" "$mode" 2>&1) || rc=$?
  judge "$exp" "$rc" "$out" "$tgt" "$carried"
  if [[ "$ST" == "MATCH" ]]; then pass_row "$lbl" "$out"
  else fail_row "$lbl [$ST class=$ST_CLS route=$ST_ROUTE]" "$rc" "$out" "1" "$exp"; fi
}

echo "=== 1. Legitimate T-1 identity forms (V22_INIT on Node 22, V24_INIT on Node >= 24, DEF_CTOR, 1-loc, CJS) ==="
run_live_case "L01-inst-field"           "L01-inst-field"                 "C"      "identity" "drv.mjs" "lib.mjs" "ONE {sid}:7-63"
run_live_case "L03-both-fields"          "L03-both-fields"                "C"      "identity" "drv.mjs" "lib.mjs" "ONE {sid}:7-79"
run_live_case "L07-default-ctor"         "L07-default-ctor"               "C"      "identity" "drv.mjs" "lib.mjs" "ONE {sid}:7-35"
run_live_case "L09a-class-expr-anon"     "L09a-class-expr-anon"           "C"      "identity" "drv.mjs" "lib.mjs" "ONE {sid}"
run_live_case "R2L2-order-B-I-S"         "r2-legit/R2L2-order-B-I-S"      "C"      "identity" "drv.mjs" "lib.mjs" "ONE {sid}:7-124"
run_live_case "R2L7-interleaved-I-S-I"   "r2-legit/R2L7-interleaved-I-S-I" "C"     "identity" "drv.mjs" "lib.mjs" "ONE {sid}:7-114"
run_live_case "T02-cjs-html-comment"     "T02-cjs-html-comment"           "C"      "identity" "drv.cjs" "lib.cjs" "ONE {sid}:67-129"
run_live_case "N02-keyword-named-fields" "u3/N02-keyword-named-fields"    "C"      "identity" "drv.mjs" "lib.mjs" "ONE {sid}:7-166"

echo "=== 2. Non-ASCII & CR cases (Q-CW2-NONASCII (a) runtime decode + SHA-256 verification) ==="
run_live_case "NA01-suite-mult-micro"    "nonascii/NA01-suite-mult-micro" "C"      "identity" "drv.mjs" "lib.mjs" "ONE {sid}:27-96"
run_live_case "NA02-astral-emoji"        "nonascii/NA02-astral-emoji"     "C"      "identity" "drv.mjs" "lib.mjs" "ONE {sid}:25-94"
run_live_case "NA03-nonascii-classname"  "nonascii/NA03-nonascii-classname" '\u00c4' "identity" "drv.mjs" "lib.mjs" "ONE {sid}:7-63"
run_live_case "R1c-crlf"                 "nonascii/R1c-crlf"              "C"      "identity" "drv.mjs" "lib.mjs" "ONE {sid}:21-86"
# cw-r3e Q-CW-LSPS (a): U+2028 / U+2029 then --> (raw separators materialized from .esc); .cjs reads the V8 class end,
# a CommonJS .js refuses (HTML-like comment outside .cjs), as the LF twin does
run_live_case "NA04-lsps-ls-cjs"         "nonascii/NA04-lsps-ls-cjs"      "C"      "identity" "drv.cjs" "lib.cjs" "ONE {sid}:0-36"
run_live_case "NA05-lsps-ps-cjs"         "nonascii/NA05-lsps-ps-cjs"      "C"      "identity" "drv.cjs" "lib.cjs" "ONE {sid}:0-36"
run_live_case "NA06-lsps-ls-js"          "nonascii/NA06-lsps-ls-js"       "C"      "identity" "drv.js"  "lib.js"  "AMBIGUOUS tokenizer"
run_live_case "NA07-lsps-ps-js"          "nonascii/NA07-lsps-ps-js"       "C"      "identity" "drv.js"  "lib.js"  "AMBIGUOUS tokenizer"

echo "=== 3. T-2 fields mode (legit CLASS_FIELDS + forged symbol attacks) ==="
run_live_case "L19-fields-pub"           "L19-fields-pub"                 "C"      "fields"   "drv.mjs" "lib.mjs" "CLASS_FIELDS"
run_live_case "A16-fields-quoted-sym"    "A16-fields-quoted-sym"          "C"      "fields"   "drv.mjs" "lib.mjs" "NOT_CLASS_FIELDS fields-key"
run_live_case "U2A7-fields-empty-desc"   "u2a/U2A7-fields-empty-desc-sym" "C"      "fields"   "drv.mjs" "lib.mjs" "NOT_CLASS_FIELDS fields-key"

echo "=== 4. U2A attacks (Law-6 teeth: MUST fail on round-1 c6a5cd42) ==="
run_live_case "U2A1-param-arrow-noflds"  "u2a/U2A1-param-arrow-noflds"    "C"      "identity" "drv.mjs" "lib.mjs" "AMBIGUOUS allowlist"
run_live_case "U2A2-param-arrow-field"   "u2a/U2A2-param-arrow-field"     "C"      "identity" "drv.mjs" "lib.mjs" "AMBIGUOUS allowlist"
run_live_case "U2A3-computed-key-arrow"  "u2a/U2A3-computed-key-arrow"    "C"      "identity" "drv.mjs" "lib.mjs" "AMBIGUOUS allowlist"
run_live_case "U2A4-static-two-arrows"   "u2a/U2A4-static-only-two-arrows" "C"     "identity" "drv.mjs" "lib.mjs" "AMBIGUOUS allowlist"
run_live_case "U2A6-ctor-param-arrow"    "u2a/U2A6-ctor-param-arrow"      "C"      "identity" "drv.mjs" "lib.mjs" "AMBIGUOUS allowlist"

echo "=== 5. New cw-r2 allowlist attacks & canned R5 / R2A5 fixtures ==="
run_live_case   "R2A1-arrow-nearest-start" "r2-attacks/R2A1-arrow-nearest-start"     "C" "identity" "drv.mjs" "lib.mjs" "AMBIGUOUS allowlist"
run_live_case   "R2A2-arrow-exact-last-end" "r2-attacks/R2A2-arrow-exact-last-end"   "C" "identity" "drv.mjs" "lib.mjs" "AMBIGUOUS allowlist"
run_live_case   "R2A3b-field-nested-anon"  "r2-attacks/R2A3b-field-nested-anon-class-C" "C" "identity" "drv.mjs" "lib.mjs" "AMBIGUOUS allowlist"
run_live_case   "R2A4-computed-key-arrow"  "r2-attacks/R2A4-computed-key-arrow-C"    "C" "identity" "drv.mjs" "lib.mjs" "AMBIGUOUS allowlist"
run_canned_case "R2A5-two-v24-one-group"   "r2-attacks/R2A5-two-v24-spans-one-group" "C" "identity" "AMBIGUOUS duplicate"
run_canned_case "R5-missing-csi"           "R5-missing-csi"                          "C" "identity" "AMBIGUOUS csi"

echo "=== 6. cw-r3 / routes + exact settle (Law-6: each MUST fail on 83274a68), allowlist teeth (passes on both) ==="
run_live_case   "R3B1-brace-route"         "r3/R3B1"   "C" "identity" "drv.mjs" "lib.mjs" "AMBIGUOUS slash"
run_live_case   "R3B2-if-head-route"       "r3/R3B2"   "C" "identity" "drv.mjs" "lib.mjs" "AMBIGUOUS slash"
run_live_case   "R3S3-lineterm-route"      "r3/R3S3"   "C" "identity" "drv.mjs" "lib.mjs" "AMBIGUOUS slash"
run_live_case   "R3S2pp-plusplus-route"    "r3/R3S2pp" "C" "identity" "drv.mjs" "lib.mjs" "AMBIGUOUS slash"
run_live_case   "R3X1-priv-name-division"  "r3/R3X1"   "C" "identity" "drv.mjs" "lib.mjs" "ONE {sid}:7-79"
run_live_case   "R3T2-ma2-instance-end"    "r3/R3T2"   "C" "identity" "drv.mjs" "lib.mjs" "AMBIGUOUS allowlist" "v24"
run_canned_case "R3B1c-brace-canned"       "r3/R3B1c"  "C" "identity" "AMBIGUOUS slash"
run_canned_case "R3S1c-of-canned"          "r3/R3S1c"  "C" "identity" "AMBIGUOUS slash"
run_canned_case "R3S3c-lineterm-canned"    "r3/R3S3c"  "C" "identity" "AMBIGUOUS slash"
run_canned_case "R3K10c-plusplus-canned"   "r3/R3K10c" "C" "identity" "AMBIGUOUS slash"

echo "=== 7. cw-r3f tokenizer fixes (canned neon / Fable regression logs; Law-6: each refusal MUST fail on 9648ef9e) ==="
run_canned_case "R3F-N001-min-numdot"      "r3f/N001-min-v26" "C"  "identity" "AMBIGUOUS tokenizer"
run_canned_case "R3F-N011-min-escape"      "r3f/N011-min-v26" "C"  "identity" "AMBIGUOUS escape"
run_canned_case "R3F-N024-min-escape"      "r3f/N024-min-v26" "C"  "identity" "AMBIGUOUS escape"
run_canned_case "R3F-N015-min-header"      "r3f/N015-min-v26" "C"  "identity" "AMBIGUOUS header"
run_canned_case "R3F-N017-min-header-as"   "r3f/N017-min-v26" "as" "identity" "AMBIGUOUS header"
run_canned_case "R3F-F256-escape"          "r3f/F256-v26"     "C"  "identity" "AMBIGUOUS escape"
run_canned_case "R3F-F230-escape"          "r3f/F230-v22"     "C"  "identity" "AMBIGUOUS escape"
run_canned_case "R3F-F280-foreign-stays"   "r3f/F280-v26"     "C"  "identity" "ONE 83:7-63"
run_canned_case "R3F-F281-forge-refused"   "r3f/F281-v22-forge" "C" "identity" "AMBIGUOUS sid"

echo ""
if [[ $REPS -gt 0 ]]; then echo "REPORTED: $REPS row(s) not counted on $VER (Node >= 24 expectation)"; fi
if [[ $FAILS -eq 0 && $OKS -gt 0 ]]; then
  echo "class-window probes ($VER): $OKS assertion(s) ok"
  exit 0
else
  echo "class-window probes ($VER): $FAILS assertion(s) FAILED ($OKS ok)"
  exit 1
fi
