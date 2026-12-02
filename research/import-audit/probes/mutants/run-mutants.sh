#!/usr/bin/env bash
# Mutant runner for research/import-audit (bash 3.2 + POSIX awk; no perl / python).
# Usage: probes/mutants/run-mutants.sh --node ABS_NODE [--only MUTANT_ID]
#        probes/mutants/run-mutants.sh --dry   (replacements + bash -n only; 0 node spawns, 0 rows run)
# For every MUTANTS.tsv row: a private copy of the drop (prototype + probes/), one literal single-match count-checked
# replacement (mutate.awk), `bash -n` on a .sh target (`node --check` on a .mjs target, not in --dry), then ONLY the
# killing row against the copy, under a per-run wall cap (IA_MUT_CAP_S, default 300 s; a hit reads `mutant timed out
# after <N>s`, never a silent hang). Q-IA-MUTREASON (a): column 6 is a binding TOKEN. A mutant is
#   KILLED       iff the killing row FAILs AND the token is a literal substring of the row's FULL reading;
#   WRONG-REASON iff the row FAILs and the token is absent (fails the run);
#   SURVIVED     iff the row passes; TIMEOUT iff the cap fired; ERROR = setup / replacement / check failure.
# The reading (CASES rev 11 header):
#   - a run-probes.sh row id: `run-probes.sh --node N --only ID` on the copy; the row FAILs iff the runner exits
#     non-zero; the reading = the row's `FAIL [<lane>] <id> ...` line, `|`, its untruncated `READING [<id>] ...` line
#     (tool rows only). No FAIL line for the id -> reading `row line absent (runner rc N)` (never the token).
#   - selftest:<label>: `--self-test` on the copy; exactly one of `ok <label>` / `FAIL <label>: got [` must appear (else
#     ERROR); the reading = the `FAIL <label>: got [<got>]` text (cut before its LAST `] want [`: the frozen want is never
#     part of it), `|`, then the check's `  msg [<tool message, newlines as |>]` continuation line when the prototype prints
#     one (stub-run checks, CASES rev 12). No line for the label -> reading `check line absent (self-test rc N)`.
# Control: the unmutated copy must PASS every killing row used. Exit 0 iff every mutant is KILLED, no row errors and
# every control passes; 1 otherwise; 2 = usage / setup failure.
set -u
export LC_ALL=C
unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS
unset CDPATH

HERE=$(cd -- "$(dirname -- "$0")" && pwd)
DROP=$(cd -- "$HERE/../.." && pwd)
TABLE="$HERE/MUTANTS.tsv"
MUT_AWK="$HERE/mutate.awk"
PENV=(env -u NODE_OPTIONS -u NODE_V8_COVERAGE -u NODE_COMPILE_CACHE -u NODE_REDIRECT_WARNINGS -u NODE)
CAP_S=${IA_MUT_CAP_S:-300}

NODE_BIN=""; ONLY=""; DRY=0
while [ $# -gt 0 ]; do
  case "$1" in
    --node) [ $# -ge 2 ] || { echo "run-mutants.sh: --node needs a value" >&2; exit 2; }; NODE_BIN=$2; shift 2 ;;
    --only) [ $# -ge 2 ] || { echo "run-mutants.sh: --only needs a value" >&2; exit 2; }; ONLY=$2; shift 2 ;;
    --dry) DRY=1; shift ;;
    *) echo "run-mutants.sh: unknown arg: $1" >&2; exit 2 ;;
  esac
done
[ "$DRY" -eq 1 ] || case "$NODE_BIN" in /*) ;; *) echo "run-mutants.sh: --node must be an absolute path" >&2; exit 2 ;; esac
[ "$DRY" -eq 1 ] || [ -x "$NODE_BIN" ] || { echo "run-mutants.sh: node not executable: $NODE_BIN" >&2; exit 2; }
[ -f "$TABLE" ] && [ -f "$MUT_AWK" ] || { echo "run-mutants.sh: missing MUTANTS.tsv or mutate.awk" >&2; exit 2; }
case "$CAP_S" in ''|0*|*[!0-9]*) echo "run-mutants.sh: IA_MUT_CAP_S is not a positive integer: $CAP_S" >&2; exit 2 ;; esac

W=$(mktemp -d "${TMPDIR:-/tmp}/ia-mutants.XXXXXX") || { echo "run-mutants.sh: mktemp failed" >&2; exit 2; }
trap 'rm -rf "$W"' EXIT
cd "$W" || exit 2

sha8() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | awk '{print substr($1,1,8)}'; }
echo "# import-audit probes/mutants/run-mutants.sh"
NV=dry; [ "$DRY" -eq 1 ] || NV=$("${PENV[@]}" "$NODE_BIN" --version)
echo "PROVENANCE utc=$(date -u +%Y-%m-%dT%H:%M:%SZ) node=$NV bin=$NODE_BIN cap_s=$CAP_S proto=$(sha8 "$DROP/import-audit.prototype.sh") run-probes=$(sha8 "$DROP/probes/run-probes.sh") check-premises=$(sha8 "$DROP/probes/check-premises.mjs") assert-premises=$(sha8 "$DROP/probes/assert/premises.mjs") run-assert=$(sha8 "$DROP/probes/assert/run-assert.sh") run-attacks=$(sha8 "$DROP/probes/attacks/run-attacks.sh") table=$(sha8 "$TABLE") mutate.awk=$(sha8 "$MUT_AWK") runner=$(sha8 "$HERE/run-mutants.sh")"

# Decode the table into per-row files: N.id N.target N.old N.new N.row N.tok (old/new end with an @@END line). The token
# is literal (no escapes), non-empty; ids are unique.
mkdir defs
awk -F'\t' -v d="$W/defs" '
function dec(s,    o, i, c, x) {
  o = ""
  for (i = 1; i <= length(s); i++) {
    c = substr(s, i, 1)
    if (c == "\\" && i < length(s)) {
      x = substr(s, i + 1, 1)
      if (x == "n") { o = o "\n"; i++; continue }
      if (x == "t") { o = o "\t"; i++; continue }
      if (x == "\\") { o = o "\\"; i++; continue }
    }
    o = o c
  }
  return o
}
/^#/ || $0 == "" { next }
NF != 6 { printf "BADROW line %d has %d fields\n", NR, NF; bad = 1; next }
$1 == "" || $2 == "" || $5 == "" || $6 == "" { printf "BADROW line %d: empty id / target / row / token\n", NR; bad = 1; next }
# CASES rev 12: a self-test reading never holds the WANT of the check (frozen in the source), so a token naming `] want [`
# cannot bind to the got side and is refused
substr($5, 1, 9) == "selftest:" && index($6, "] want [") > 0 {
  printf "BADROW line %d: self-test token holds `] want [` (the want is not in the reading): [%s]\n", NR, $6; bad = 1; next }
$1 in seen { printf "BADROW line %d: duplicate id %s\n", NR, $1; bad = 1; next }
{
  seen[$1] = 1
  n++
  f = d "/" n
  print $1 > (f ".id"); close(f ".id")
  print $2 > (f ".target"); close(f ".target")
  printf "%s\n@@END\n", dec($3) > (f ".old"); close(f ".old")
  printf "%s\n@@END\n", dec($4) > (f ".new"); close(f ".new")
  print $5 > (f ".row"); close(f ".row")
  print $6 > (f ".tok"); close(f ".tok")
}
END { print n + 0 > (d "/count"); exit bad }' "$TABLE" || { echo "run-mutants.sh: malformed MUTANTS.tsv"; exit 2; }
NROWS=$(cat defs/count)
if [ -n "$ONLY" ] && ! awk -F'\t' -v o="$ONLY" '!/^#/ && $1 == o { f = 1 } END { exit !f }' "$TABLE"; then
  echo "run-mutants.sh: --only $ONLY: no such mutant id"; exit 2
fi

mkcopy() { mkdir -p "$1" && cp "$DROP/import-audit.prototype.sh" "$1/" && cp -R "$DROP/probes" "$1/probes"; }

# run_capped <outfile> <cmd...>: the command in its own process group, stdin /dev/null, stdout + stderr through a FIFO
# drained by cat (stdout stays a pipe, as under `$(...)`), under a watchdog (own process group) that kills the command's
# group and the cat after CAP_S s. -> RC_RC (the command's exit status; 124 on the cap), RC_TO (1 iff the cap fired).
RC_N=0
run_capped() {
  local of="$1" fifo tflag cpid ppid wpid
  shift
  RC_N=$((RC_N + 1)); fifo="$W/cap.$RC_N.fifo"; tflag="$W/cap.$RC_N.timeout"
  rm -f "$fifo" "$tflag" "$of"
  mkfifo "$fifo" || { RC_RC=125; RC_TO=0; : > "$of"; return 0; }
  cat < "$fifo" > "$of" &
  cpid=$!
  set -m
  "$@" > "$fifo" 2>&1 < /dev/null &
  ppid=$!
  (
    sleep "$CAP_S"
    printf '1\n' > "$tflag"
    kill -KILL -- -"$ppid" 2>/dev/null || true
    kill -KILL "$cpid" 2>/dev/null || true
  ) > /dev/null 2>&1 &
  wpid=$!
  set +m
  RC_RC=0
  wait "$ppid" 2>/dev/null || RC_RC=$?
  wait "$cpid" 2>/dev/null || true
  kill -KILL -- -"$wpid" 2>/dev/null || true
  kill -KILL "$wpid" 2>/dev/null || true
  wait "$wpid" 2>/dev/null || true
  rm -f "$fifo"
  RC_TO=0
  if [ -f "$tflag" ]; then RC_TO=1; RC_RC=124; fi
  rm -f "$tflag"
}

# run_row <copy_dir> <row> <what> -> RR_RES (PASS|FAIL|TIMEOUT|ERROR), RR_READ (the full reading, one line), RR_DIAG
run_row() {
  local c="$1" row="$2" what="$3" of="$W/row.out" ev label
  RR_DIAG=""
  case "$row" in
    selftest:*)
      label=${row#selftest:}
      run_capped "$of" "${PENV[@]}" /bin/bash "$c/import-audit.prototype.sh" --self-test
      if [ "$RC_TO" -eq 1 ]; then RR_RES=TIMEOUT; RR_READ="$what timed out after ${CAP_S}s (killing row $row)"; return 0; fi
      ev=$(RM_LABEL="$label" awk '
        BEGIN { l = ENVIRON["RM_LABEL"]; okl = "ok " l; fl = "FAIL " l ": got [" }
        inb && (substr($0, 1, 3) == "ok " || substr($0, 1, 5) == "FAIL " || substr($0, 1, 11) == "self-test: ") { inb = 0 }
        inb && substr($0, 1, 7) == "  msg [" { ms = ms (ms == "" ? "" : "|") $0; inm = 1; next }
        $0 == okl { nok++; next }
        index($0, fl) == 1 { nf++; if (nf == 1) { inb = 1; r = $0 } else inb = 0; next }
        inb && !inm { r = r "|" $0 }
        END {
          # the got side only: cut the check text at its LAST `] want [` (the got may hold any text, the want is frozen)
          p = 0; s = r; while ((q = index(s, "] want [")) > 0) { p = p + q; s = substr(s, q + 1) }
          if (p > 0) r = substr(r, 1, p)
          printf "%d %d\n%s\n", nok, nf, r (ms == "" ? "" : "|" ms)
        }' "$of")
      set -- $(printf '%s\n' "$ev" | head -n 1)
      if [ $(($1 + $2)) -gt 1 ]; then
        RR_RES=ERROR; RR_READ="check label matched $(($1 + $2)) lines (ok=$1 FAIL=$2): ambiguous label"
      elif [ "$1" -eq 1 ]; then
        RR_RES=PASS; RR_READ="ok $label"
      elif [ "$2" -eq 1 ]; then
        RR_RES=FAIL; RR_READ=$(printf '%s\n' "$ev" | sed -n '2p')
      else
        RR_RES=FAIL; RR_READ="check line absent (self-test rc $RC_RC)"
        RR_DIAG=$(tail -n 3 "$of" | tr '\n' '|' | cut -c1-300)
      fi ;;
    *)
      run_capped "$of" "${PENV[@]}" /bin/bash "$c/probes/run-probes.sh" --node "$NODE_BIN" --only "$row"
      if [ "$RC_TO" -eq 1 ]; then RR_RES=TIMEOUT; RR_READ="$what timed out after ${CAP_S}s (killing row $row)"; return 0; fi
      ev=$(RM_ROW="$row" awk '
        BEGIN { id = ENVIRON["RM_ROW"]; rl = "READING [" id "] " }
        function isrow(    p) { p = index($0, "] "); return p > 0 && index(substr($0, p + 2), id " ") == 1 }
        substr($0, 1, 6) == "FAIL [" && isrow() { nf++; if (nf == 1) f = $0; next }
        substr($0, 1, 6) == "PASS [" && isrow() { np++; if (np == 1) pl = $0; next }
        index($0, rl) == 1 { nr++; if (nr == 1) rd = $0; next }
        END { printf "%d %d %d\n%s\n%s\n%s\n", nf, np, nr, f, rd, pl }' "$of")
      set -- $(printf '%s\n' "$ev" | head -n 1)
      if [ "$RC_RC" -eq 0 ]; then
        if [ "$2" -eq 1 ] && [ "$1" -eq 0 ]; then RR_RES=PASS; RR_READ=$(printf '%s\n' "$ev" | sed -n '4p')
        else RR_RES=ERROR; RR_READ="runner rc 0 but PASS lines=$2 FAIL lines=$1 for the row"; fi
      elif [ "$1" -gt 1 ] || [ "$3" -gt 1 ]; then
        RR_RES=ERROR; RR_READ="runner rc $RC_RC with $1 FAIL / $3 READING lines for the row: ambiguous"
      elif [ "$1" -eq 1 ]; then
        RR_RES=FAIL; RR_READ=$(printf '%s\n' "$ev" | sed -n '2p')
        [ "$3" -eq 0 ] || RR_READ="$RR_READ|$(printf '%s\n' "$ev" | sed -n '3p')"
      else
        RR_RES=FAIL; RR_READ="row line absent (runner rc $RC_RC)"
        RR_DIAG=$(tail -n 3 "$of" | tr '\n' '|' | cut -c1-300)
      fi ;;
  esac
}

KILLED=0; WRONG=0; SURV=0; TOUT=0; ERR=0; CTRL=0; CFAIL=0
i=0
while [ $i -lt "$NROWS" ]; do
  i=$((i + 1))
  id=$(cat "defs/$i.id"); tgt=$(cat "defs/$i.target"); row=$(cat "defs/$i.row"); tok=$(cat "defs/$i.tok")
  [ -z "$ONLY" ] || [ "$ONLY" = "$id" ] || continue
  c="$W/m/$id"
  mkcopy "$c" || { echo "MUTANT $id ERROR copy failed"; ERR=$((ERR + 1)); continue; }
  mrc=0
  awk -v oldf="defs/$i.old" -v newf="defs/$i.new" -f "$MUT_AWK" "$c/$tgt" > "$c/$tgt.mut" 2> "$c/mut.err" || mrc=$?
  if [ "$mrc" -ne 0 ]; then
    echo "MUTANT $id ERROR replacement rc=$mrc $(tr '\n' ' ' < "$c/mut.err")"; ERR=$((ERR + 1)); rm -rf "$c"; continue
  fi
  mv "$c/$tgt.mut" "$c/$tgt"
  chk=none
  case "$tgt" in
    *.sh) if ! bash -n "$c/$tgt" 2>/dev/null; then echo "MUTANT $id ERROR bash -n failed"; ERR=$((ERR + 1)); rm -rf "$c"; continue; fi; chk=bash_n=ok ;;
    *.mjs)
      if [ "$DRY" -eq 1 ]; then chk=node_check=skipped-dry
      elif ! "${PENV[@]}" "$NODE_BIN" --check "$c/$tgt" >/dev/null 2>&1; then echo "MUTANT $id ERROR node --check failed"; ERR=$((ERR + 1)); rm -rf "$c"; continue
      else chk=node_check=ok; fi ;;
  esac
  if [ "$DRY" -eq 1 ]; then echo "MUTANT $id target=$tgt matches=1 $chk row=$row token=[$tok] -> DRY"; KILLED=$((KILLED + 1)); rm -rf "$c"; continue; fi
  t0=$(date +%s)
  run_row "$c" "$row" mutant
  t1=$(date +%s)
  case "$RR_RES" in
    FAIL) case "$RR_READ" in *"$tok"*) KILLED=$((KILLED + 1)); v=KILLED ;; *) WRONG=$((WRONG + 1)); v=WRONG-REASON ;; esac ;;
    PASS) SURV=$((SURV + 1)); v=SURVIVED ;;
    TIMEOUT) TOUT=$((TOUT + 1)); v=TIMEOUT ;;
    *) ERR=$((ERR + 1)); v=ERROR ;;
  esac
  echo "MUTANT $id target=$tgt matches=1 $chk row=$row wall=$((t1 - t0))s -> $v token=[$tok]"
  echo "READING-OF $id $RR_READ"
  [ -z "$RR_DIAG" ] || echo "DIAG-OF $id tail=[$RR_DIAG]"
  rm -rf "$c"
done

if [ "$DRY" -eq 1 ]; then echo "TOTAL dry=$KILLED errors=$ERR"; [ "$ERR" -eq 0 ] && [ "$KILLED" -gt 0 ]; exit $?; fi
# Control: the unmutated copy passes every killing row used above
c="$W/control"; mkcopy "$c" || { echo "CONTROL ERROR copy failed"; exit 2; }
# rows may contain spaces (selftest labels): the list comes from the table, never from word-splitting
awk -F'\t' -v only="$ONLY" '/^#/ || $0 == "" { next } only == "" || $1 == only { if (!seen[$5]++) print $5 }' "$TABLE" > "$W/rows"
while IFS= read -r row; do
  [ -n "$row" ] || continue
  CTRL=$((CTRL + 1))
  run_row "$c" "$row" control
  [ "$RR_RES" = PASS ] || CFAIL=$((CFAIL + 1))
  echo "CONTROL $row -> $RR_RES reading=[$RR_READ]${RR_DIAG:+ tail=[$RR_DIAG]}"
done < "$W/rows"

N=$((KILLED + WRONG + SURV + TOUT + ERR))
echo "TOTAL mutants=$N killed=$KILLED wrong_reason=$WRONG survived=$SURV timeouts=$TOUT errors=$ERR controls=$CTRL control_fail=$CFAIL"
if [ "$N" -eq 0 ] || [ "$KILLED" -ne "$N" ] || [ "$CFAIL" -ne 0 ] || [ "$CTRL" -eq 0 ]; then
  echo "MUTANTS FAIL"; exit 1
fi
echo "MUTANTS PASS"; exit 0
