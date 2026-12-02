#!/usr/bin/env bash
# Self-checking probe suite for research/import-audit/import-audit.prototype.sh.
# Pure bash 3.2 + POSIX awk + node (zero Python) -- portable to macOS and Linux CI legs.
# Exits 0 iff EVERY assertion passes and EVERY lane measured >= 1 case; exits 1 otherwise.
#
# Usage:
#   probes/run-probes.sh [--node BIN] [--only ROW_ID]
# --only ROW_ID runs that one row (any lane) and exits 0 iff it ran and passed (mutants/run-mutants.sh uses it).
set -euo pipefail
export LC_ALL=C
unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS
unset CDPATH
# CASES rev 4: a variable that exists before import() for the env change / delete rows (tool runs and premises)
export IA_ENV_PRESET=ia-preset-value
# Q-IA-STATICS (a) (CASES rev 7 ST2): the statics floor S of the `B globals=N protos=N statics=N resources=N` line, a
# positive integer. Anything else (the placeholder below) makes the runner refuse rc 2 before any row.
STATICS_FLOOR=300
# ST-dead-statics fault injection (CASES rev 7): the prototype's statics walk loop bound (old) -> bound 0 (new); the
# anchor text is batch FX-P's (single match in prototype abf65579). S = 300 is FX-P's ST2 floor (Smin 658, 5 nodes).
ST_DEAD_OLD='for (let si = 0; si < g0.keys.length; si++) {'
ST_DEAD_NEW='for (let si = 0; si < 0; si++) {'
# LZ-entry-gone fault injection (CASES rev 10): right after the driver captures getOwnPropertyDescriptor, globalThis.Buffer
# becomes a DATA property holding the REAL Buffer (its getter's own value: node internals such as undici, loaded lazily
# during the g0 walk, need a working Buffer, so a stand-in function would exit 1 for another reason and leave the row
# toothless), so only the LZ1 accessor check can fail the run (driver exit 1, fail closed).
LZ_GONE_OLD='const _getOwnPropDesc = Object.getOwnPropertyDescriptor;'
LZ_GONE_NEW='const _getOwnPropDesc = Object.getOwnPropertyDescriptor; Object.defineProperty(globalThis, "Buffer", { value: Object.getOwnPropertyDescriptor(globalThis, "Buffer").get.call(globalThis), writable: true, configurable: true });'
# Q-IA-PREMCAP (a): every premise run is bounded by a process-group watchdog of PREM_CAP_S seconds (positive integer;
# env IA_PREM_RUNNER_CAP_S overrides). check-premises.mjs / assert/premises.mjs cap their own trace children
# (env IA_PREM_CHILD_CAP_S, default 120 s), so the default here stays above that cap plus the premise's own import.
PREM_CAP_S=${IA_PREM_RUNNER_CAP_S:-300}

SCRIPT_DIR=$(cd -- "$(dirname -- "$0")" && pwd)
DROP_DIR=$(cd -- "$SCRIPT_DIR/.." && pwd)
PROTO="$DROP_DIR/import-audit.prototype.sh"

NODE_BIN=""
ONLY=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --node) [[ $# -ge 2 ]] || { echo "run-probes.sh: --node needs a value" >&2; exit 2; }; NODE_BIN="$2"; shift 2 ;;
    --node=*) NODE_BIN="${1#*=}"; shift ;;
    --only) [[ $# -ge 2 && -n "$2" ]] || { echo "run-probes.sh: --only needs a row id" >&2; exit 2; }; ONLY="$2"; shift 2 ;;
    *) echo "run-probes.sh: unknown arg: $1" >&2; exit 2 ;;
  esac
done

if [[ -z "$NODE_BIN" && -n "${NODE:-}" ]]; then
  case "$NODE" in
    /*) NODE_BIN="$NODE" ;;
    *) echo "run-probes.sh: NODE must be an absolute path: $NODE" >&2; exit 2 ;;
  esac
fi
[[ -n "$NODE_BIN" ]] || { echo "run-probes.sh: pass --node BIN or set absolute NODE" >&2; exit 2; }
[[ -x "$NODE_BIN" ]] || { echo "run-probes.sh: node not executable: $NODE_BIN" >&2; exit 2; }
[[ -f "$PROTO" ]] || { echo "run-probes.sh: prototype not found: $PROTO" >&2; exit 2; }
case "$STATICS_FLOOR" in ''|0*|*[!0-9]*) echo "run-probes.sh: STATICS_FLOOR is not a positive integer: $STATICS_FLOOR" >&2; exit 2 ;; esac
case "$PREM_CAP_S" in ''|0*|*[!0-9]*) echo "run-probes.sh: IA_PREM_RUNNER_CAP_S is not a positive integer: $PREM_CAP_S" >&2; exit 2 ;; esac
[[ -z "${IA_RP_REFUSE_ONLY:-}" ]] || { echo "run-probes.sh: refuse-only probe passed node check" >&2; exit 3; }
MUTATE_AWK="$SCRIPT_DIR/mutants/mutate.awk"
[[ -f "$MUTATE_AWK" ]] || { echo "run-probes.sh: missing $MUTATE_AWK" >&2; exit 2; }
want() { [[ -z "$ONLY" || "$ONLY" == "$1" ]]; }

WORK=$(mktemp -d "${TMPDIR:-/tmp}/ia-probes.XXXXXX")
trap 'rm -rf "$WORK"' EXIT
cd "$WORK"

PROBE_ENV=(env -u NODE_OPTIONS -u NODE_V8_COVERAGE -u NODE_COMPILE_CACHE -u NODE_REDIRECT_WARNINGS -u NODE)
sha8() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | awk '{print substr($1,1,8)}'; }

NODE_VER=$("${PROBE_ENV[@]}" "$NODE_BIN" --version)
V8_VER=$("${PROBE_ENV[@]}" "$NODE_BIN" -p 'process.versions.v8')
PROTO_SHA=$(sha8 "$PROTO")
UTC=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
LOAD1=$(uptime | awk -F'load averages?: ' '{print $2}' | awk '{gsub(/,/, "", $1); print $1}')

echo "# import-audit probes/run-probes.sh"
echo "PROVENANCE utc=$UTC node=$NODE_VER v8=$V8_VER bin=$NODE_BIN proto_sha8=$PROTO_SHA load1=$LOAD1"
echo ""

TOTAL=0
PASS=0
FAIL=0
# todo= stays in the LANES line (its format is unchanged); no row is a todo row (CASES rev 7 RT-todo-rows: the list
# and its branch are removed), so it reads 0.
TODO=0

record_result() { # lane id status detail
  TOTAL=$((TOTAL + 1))
  if [[ "$3" == "PASS" ]]; then
    PASS=$((PASS + 1))
    printf 'PASS [%-8s] %-26s %s\n' "$1" "$2" "$4"
  else
    FAIL=$((FAIL + 1))
    printf 'FAIL [%-8s] %-26s %s\n' "$1" "$2" "$4"
  fi
}

# Check helper: returns 0 iff verdict/rc, non-empty baseline (when CLEAN/DIRTY), and required substrings match
verify_output() { # got_rc want_rc out_text want_verdict require_substr1 [require_substr2 ...]
  local grc="$1" wrc="$2" txt="$3" wv="$4"
  shift 4
  [[ "$grc" == "$wrc" ]] || return 1
  case "$txt" in *"VERDICT $wv"*) ;; *) return 1 ;; esac
  if [[ "$wv" == "CLEAN" || "$wv" == "DIRTY" ]]; then
    # Anti-zero-evidence gate: baseline snapshot MUST be reported with globals>=60 and protos>=450 (CASES rev 6 floors)
    # and statics>=STATICS_FLOOR (CASES rev 7 ST2)
    local bl
    bl=$(printf '%s\n' "$txt" | awk '/baseline snapshot: globals=[0-9]+ protos=[0-9]+ statics=[0-9]+ resources=[0-9]+/{print; exit}' || true)
    [[ -n "$bl" ]] || return 1
    local g p s
    g=$(printf '%s\n' "$bl" | sed -n 's/.*globals=\([0-9][0-9]*\).*/\1/p')
    p=$(printf '%s\n' "$bl" | sed -n 's/.*protos=\([0-9][0-9]*\).*/\1/p')
    s=$(printf '%s\n' "$bl" | sed -n 's/.*statics=\([0-9][0-9]*\).*/\1/p')
    [[ -n "$g" && -n "$p" && -n "$s" && "$g" -ge 60 && "$p" -ge 450 && "$s" -ge "$STATICS_FLOOR" ]] || return 1
  fi
  local req
  for req in "$@"; do
    [[ -z "$req" ]] && continue
    case "$txt" in *"$req"*) ;; *) return 1 ;; esac
  done
  return 0
}

# The record set of a tool output: lines `  [GHPELM] ... xN` in printed order, joined by `;` (CASES rev 2 EXACT:)
recs_of() { printf '%s\n' "$1" | awk '/^  [GHPELM] .* x[0-9]+$/ { sub(/^  /, ""); s = s (s == "" ? "" : ";") $0 } END { print s }'; }

# Q-IA-MUTREASON (a), runner side (REVIEW-R1b B4 fix (i)): a tool row's FAIL detail starts with the reading's reason
# -- every `  NO-VERDICT -- ...` line and every `import-audit: <msg>` die line the run printed, ` | `-joined, `(none)`
# when the run printed neither -- and its record set, BEFORE any truncated output.
reading_head() { # out -> `why=[...] records=[...]`
  local w
  w=$(printf '%s\n' "$1" | awk '/^  NO-VERDICT -- / || /^import-audit: / { sub(/^  /, ""); s = s (s == "" ? "" : " | ") $0 } END { print s }')
  printf 'why=[%s] records=[%s]' "${w:-(none)}" "$(recs_of "$1")"
}
# A FAILed tool row: the FAIL line (reason + records first, then the row's own fields, then out= cut to 200 chars),
# then ONE untruncated line `READING [<id>] <the whole tool output, newlines as |>`: the full reading a mutant runner
# matches its binding token against (the line starting `READING [<id>] `; ids may hold spaces, e.g. dir[sp dir]).
tool_fail() { # lane id fields out
  record_result "$1" "$2" "FAIL" "$(reading_head "$4") $3 out=$(printf '%s' "$4" | tr '\n' '|' | cut -c1-200)"
  printf 'READING [%s] %s\n' "$2" "$(printf '%s' "$4" | tr '\n' '|')"
}

# Q-IA-PREMCAP (a): one premise run under a process-group watchdog (the prototype's run_one_audit pattern): the premise
# in its own process group (`set -m`), its stdout + stderr through a FIFO drained by cat (stdout stays a pipe, as under
# `$(...)`: the stream-handle premises count on it), stdin /dev/null; the watchdog, in its own process group, sleeps
# cap s, marks the timeout, kills the premise's group and the drain cat by PID. On exit the watchdog group is killed,
# so no `sleep` outlives the call. -> PC_RC (124 on a watchdog kill), PC_OUT (the reading).
PREM_N=0
premise_capped() { # cap_s cmd...
  local cap="$1" fifo f tflag ppid cpid wpid
  shift
  PREM_N=$((PREM_N + 1))
  fifo="$WORK/prem.$PREM_N.fifo"; f="$WORK/prem.$PREM_N.out"; tflag="$WORK/prem.$PREM_N.timeout"
  rm -f "$fifo" "$f" "$tflag"
  mkfifo "$fifo"
  cat < "$fifo" > "$f" &
  cpid=$!
  set -m
  "$@" > "$fifo" 2>&1 < /dev/null &
  ppid=$!
  (
    sleep "$cap"
    printf '1\n' > "$tflag"
    kill -KILL -- -"$ppid" 2>/dev/null || true
    kill -KILL "$cpid" 2>/dev/null || true
  ) > /dev/null 2>&1 &
  wpid=$!
  set +m
  PC_RC=0
  wait "$ppid" 2>/dev/null || PC_RC=$?
  wait "$cpid" 2>/dev/null || true
  kill -KILL -- -"$wpid" 2>/dev/null || true
  kill -KILL "$wpid" 2>/dev/null || true
  wait "$wpid" 2>/dev/null || true
  PC_OUT=$(cat "$f")
  rm -f "$fifo" "$f"
  if [[ -f "$tflag" ]]; then
    PC_RC=124
    PC_OUT="premise timed out after ${cap}s (runner watchdog)${PC_OUT:+
$PC_OUT}"
  fi
  rm -f "$tflag"
}

# Fault injection on a private copy (single-match, count-checked, literal): src dst old new
inject() {
  printf '%s\n@@END\n' "$3" > "$WORK/inj.old"
  printf '%s\n@@END\n' "$4" > "$WORK/inj.new"
  awk -v oldf="$WORK/inj.old" -v newf="$WORK/inj.new" -f "$MUTATE_AWK" "$1" > "$2" || return 3
  bash -n "$2" || return 4
}

# ---- One-runner merge helpers (CASES rev 2 "One-runner merge" block; lane 4) ----
# Matcher: rc / verdict / baseline floors as verify_output, every required record is a WHOLE record line of the
# record set (recs_of), and a CLEAN row has an EMPTY record set. Pure (no spawn): lane-0 controls feed it canned text.
merged_match() { # got_rc want_rc out want_verdict [record ...] -> 0 iff match; MM_WHY on mismatch
  local grc="$1" wrc="$2" txt="$3" wv="$4" recs req
  shift 4
  MM_WHY=""
  verify_output "$grc" "$wrc" "$txt" "$wv" "" || { MM_WHY="rc/verdict/baseline"; return 1; }
  recs=$(recs_of "$txt")
  if [[ "$wv" == "CLEAN" && -n "$recs" ]]; then MM_WHY="CLEAN with records [$recs]"; return 1; fi
  for req in "$@"; do
    case ";$recs;" in *";$req;"*) ;; *) MM_WHY="missing record [$req] in [$recs]"; return 1 ;; esac
  done
  return 0
}

# One prototype run in a stdin / stdout mode -> T_RC, T_OUT (CR stripped), T_ERR (non-empty = the mode could not run
# as specified; the row FAILS, never skips). Modes: null (stdin /dev/null, stdout a file), stdin-file, stdin-pipe,
# stdout-pipe, stdout-pty. PTY = `script` (BSD: script -q /dev/null CMD...; util-linux: script -qec CMD /dev/null);
# IA_RP_SCRIPT_BIN replaces the binary (rows pty-unavailable-fails / pty-not-in-effect-fails). The inner shell proves fd 1
# is a terminal (IA_PTY_ON) and carries the tool's own rc (IA_PTY_RC=), since script's exit status is not portable.
SCRIPT_BIN=${IA_RP_SCRIPT_BIN:-script}
PTY_INNER='if [ -t 1 ]; then echo IA_PTY_ON; fi; "$@"; echo "IA_PTY_RC=$?"'
printf 'hello\n' > "$WORK/stdin.txt"
tool_mode() { # mode file
  local mode="$1" file="$2" f="$WORK/tool.out" cmd ptyrc
  T_RC=0; T_OUT=""; T_ERR=""
  : > "$f"
  case "$mode" in
    null) "${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$file" </dev/null >"$f" 2>&1 || T_RC=$? ;;
    stdin-file) "${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$file" <"$WORK/stdin.txt" >"$f" 2>&1 || T_RC=$? ;;
    stdin-pipe) printf 'hi\n' | "${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$file" >"$f" 2>&1 || T_RC=$? ;;
    stdout-pipe) "${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$file" </dev/null 2>&1 | cat >"$f" || T_RC=$? ;;
    stdout-pty)
      if ! command -v "$SCRIPT_BIN" >/dev/null 2>&1; then T_ERR="PTY unavailable: no $SCRIPT_BIN on PATH"; return 0; fi
      if [[ "$(uname -s)" == "Linux" ]]; then
        printf -v cmd '%q ' /bin/bash -c "$PTY_INNER" ia-pty "${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$file"
        "$SCRIPT_BIN" -qec "$cmd" /dev/null </dev/null >"$f" 2>&1 || true
      else
        "$SCRIPT_BIN" -q /dev/null /bin/bash -c "$PTY_INNER" ia-pty "${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$file" </dev/null >"$f" 2>&1 || true
      fi ;;
    *) T_ERR="runner: unknown mode $mode"; return 0 ;;
  esac
  T_OUT=$(tr -d '\r' < "$f")
  if [[ "$mode" == "stdout-pty" ]]; then
    [[ "$T_OUT" == *IA_PTY_ON* ]] || T_ERR="PTY not in effect (no IA_PTY_ON marker; script=$SCRIPT_BIN)"
    ptyrc=$(printf '%s\n' "$T_OUT" | sed -n 's/^.*IA_PTY_RC=\([0-9][0-9]*\)$/\1/p' | tail -n 1)
    [[ -n "$ptyrc" ]] || { T_ERR="${T_ERR:-no IA_PTY_RC line from the pty run}"; return 0; }
    T_RC=$ptyrc
  fi
  return 0
}

# Premise for a merged row: - = none; cp:<case> = check-premises.mjs <case> <file>; ap:<case> = assert/premises.mjs <case>
merged_premise() { # premise file -> 0 iff ok; MP_WHY on failure
  local p="$1" file="$2" out="" rc=0 ok=1
  case "$p" in
    -) return 0 ;;
    cp:*) premise_capped "$PREM_CAP_S" "${PROBE_ENV[@]}" "$NODE_BIN" "$SCRIPT_DIR/check-premises.mjs" "${p#cp:}" "$file"; out=$PC_OUT; rc=$PC_RC
      [[ $rc -eq 0 && "$out" == *"PREMISE OK [${p#cp:}]"* ]] || ok=0 ;;
    ap:*) premise_capped "$PREM_CAP_S" "${PROBE_ENV[@]}" "$NODE_BIN" "$SCRIPT_DIR/assert/premises.mjs" "${p#ap:}"; out=$PC_OUT; rc=$PC_RC
      [[ $rc -eq 0 && "$out" == *"PREMISE OK [${p#ap:}]"* ]] || ok=0 ;;
    *) ok=0 ;;
  esac
  [[ $ok -eq 1 ]] && return 0
  MP_WHY="premise $p failed rc=$rc: $(printf '%s' "$out" | tr '\n' '|' | cut -c1-160)"
  return 1
}

# premise first (a failed premise fails the row before any audit), then the tool run, then the matcher -> ME_OK, ME_WHY
merged_eval() { # mode file want_rc want_verdict premise [record ...]
  local mode="$1" file="$2" wrc="$3" wv="$4" prem="$5"
  shift 5
  ME_OK=0; ME_WHY=""; ME_RAN=0; T_RC=0; T_OUT=""; T_ERR=""
  if ! merged_premise "$prem" "$file"; then ME_WHY="$MP_WHY"; return 0; fi
  tool_mode "$mode" "$file"; ME_RAN=1
  if [[ -n "$T_ERR" ]]; then ME_OK=0; ME_WHY="$T_ERR"; return 0; fi
  if merged_match "$T_RC" "$wrc" "$T_OUT" "$wv" "$@"; then ME_OK=1; return 0; fi
  ME_WHY="got_rc=$T_RC want=$wrc/$wv $MM_WHY out=$(printf '%s' "$T_OUT" | tr '\n' '|' | cut -c1-200)"
}

LANE4=0
run_merged() { # id lane mode file want_rc want_verdict premise [record ...]
  local id="$1" lane="$2" mode="$3" file="$4" wrc="$5" wv="$6" prem="$7"
  want "$id" || return 0
  shift 7
  LANE4=$((LANE4 + 1))
  merged_eval "$mode" "$file" "$wrc" "$wv" "$prem" "$@"
  if [[ $ME_OK -eq 1 ]]; then
    record_result "$lane" "$id" "PASS" "rc=$T_RC $wv mode=$mode premise=$prem records=[$(recs_of "$T_OUT")]"
  else
    # a row whose tool ran: the reason + records lead the detail, the untruncated reading follows the FAIL line
    record_result "$lane" "$id" "FAIL" "$([[ $ME_RAN -eq 0 ]] || reading_head "$T_OUT") mode=$mode premise=$prem $ME_WHY"
    [[ $ME_RAN -eq 0 ]] || printf 'READING [%s] %s\n' "$id" "$(printf '%s' "$T_OUT" | tr '\n' '|')"
  fi
}

# assert/premises.mjs <arg> must FAIL (rc 1 + its `PREMISE: [<arg>]` line): the broken twins' teeth
prem_fails() { # arg -> 0 iff the premise failed as a premise; PF_READ = the reading
  local out="" rc=0
  premise_capped "$PREM_CAP_S" "${PROBE_ENV[@]}" "$NODE_BIN" "$SCRIPT_DIR/assert/premises.mjs" "$1"; out=$PC_OUT; rc=$PC_RC
  PF_READ="rc=$rc $(printf '%s' "$out" | tr '\n' '|' | cut -c1-160)"
  [[ $rc -eq 1 && "$out" == *"PREMISE: [$1]"* ]]
}

# Final lane accounting (Q-IA-RUNNERTEETH (a), REVIEW-R1b B3): every lane measured >= 1 row and no row FAILed.
lanes_ok() { [[ $1 -gt 0 && $2 -gt 0 && $3 -gt 0 && $4 -gt 0 && $5 -gt 0 && $6 -eq 0 ]]; } # lane0..lane4 counts, FAIL

# ---------------------------------------------------------------------------------------------
# LANE 0: Control lane proving verify_output FAILS on zero-evidence or wrong token
# ---------------------------------------------------------------------------------------------
LANE0=0
# a well-formed baseline line above every floor (statics = 2 x STATICS_FLOOR) for the canned lane-0 texts
LANE0_BL="  baseline snapshot: globals=143 protos=1034 statics=$((STATICS_FLOOR * 2)) resources=2 (REPORTED)"
if want "zero-evidence-reject"; then
  if verify_output 0 0 $'  baseline snapshot: globals=0 protos=0 statics=0 resources=0 (REPORTED)\nVERDICT CLEAN' CLEAN ""; then
    record_result "lane0" "zero-evidence-reject" "FAIL" "verify_output accepted globals=0 baseline!"
  else
    record_result "lane0" "zero-evidence-reject" "PASS" "verify_output rejected empty baseline"
  fi
  LANE0=$((LANE0 + 1))
fi

if want "wrong-token-reject"; then
  if verify_output 1 1 "$LANE0_BL"$'\n  G added foo x1\nVERDICT DIRTY' DIRTY "G added bar x1"; then
    record_result "lane0" "wrong-token-reject" "FAIL" "verify_output accepted wrong record token!"
  else
    record_result "lane0" "wrong-token-reject" "PASS" "verify_output rejected mismatched record token"
  fi
  LANE0=$((LANE0 + 1))
fi

if want "exact-extra-record-reject"; then
  if [[ "$(recs_of $'  H PipeWrap x3\n  H ProcessWrap x1\n  H Timeout x1\nVERDICT DIRTY')" == "H PipeWrap x3;H ProcessWrap x1" ]]; then
    record_result "lane0" "exact-extra-record-reject" "FAIL" "EXACT matcher accepted an extra record!"
  else
    record_result "lane0" "exact-extra-record-reject" "PASS" "EXACT matcher rejected an extra record"
  fi
  LANE0=$((LANE0 + 1))
fi

if want "merged-line-exact-reject"; then
  if merged_match 1 1 "$LANE0_BL"$'\n  G added foo x10\nVERDICT DIRTY' DIRTY "G added foo x1"; then
    record_result "lane0" "merged-line-exact-reject" "FAIL" "merged matcher accepted x10 for a required x1 record!"
  else
    record_result "lane0" "merged-line-exact-reject" "PASS" "merged matcher rejected a record that only prefixes the line ($MM_WHY)"
  fi
  LANE0=$((LANE0 + 1))
fi

if want "merged-clean-record-reject"; then
  if merged_match 0 0 "$LANE0_BL"$'\n  H Timeout x1\nVERDICT CLEAN' CLEAN; then
    record_result "lane0" "merged-clean-record-reject" "FAIL" "merged matcher accepted CLEAN with a record!"
  else
    record_result "lane0" "merged-clean-record-reject" "PASS" "merged matcher rejected CLEAN with a record ($MM_WHY)"
  fi
  LANE0=$((LANE0 + 1))
fi

# The final lane rule's own teeth (CASES rev 7 RT-lane-zero-reject[0..4]): a lane measured 0 must be rejected.
for lz in 0 1 2 3 4; do want "lane-zero-reject[$lz]" || continue; lzc=(1 1 1 1 1); lzc[$lz]=0; if lanes_ok "${lzc[@]}" 0; then record_result "lane0" "lane-zero-reject[$lz]" "FAIL" "final accounting accepted lane$lz=0!"; else record_result "lane0" "lane-zero-reject[$lz]" "PASS" "final accounting rejected lane$lz=0"; fi; LANE0=$((LANE0 + 1)); done
# CASES rev 8: the final rule's FAIL term (RT-lane-fail-reject) and the runner's statics floor term (ST-statics-floor-reject)
if want "lane-fail-reject"; then
  if lanes_ok 1 1 1 1 1 1; then
    record_result "lane0" "lane-fail-reject" "FAIL" "final accounting accepted FAIL=1!"
  else
    record_result "lane0" "lane-fail-reject" "PASS" "final accounting rejected FAIL=1"
  fi
  LANE0=$((LANE0 + 1))
fi
if want "statics-floor-reject"; then
  if verify_output 0 0 $'  baseline snapshot: globals=143 protos=1034 statics=0 resources=2 (REPORTED)\nVERDICT CLEAN' CLEAN ""; then
    record_result "lane0" "statics-floor-reject" "FAIL" "verify_output accepted statics=0 (statics floor STATICS_FLOOR=$STATICS_FLOOR)!"
  else
    record_result "lane0" "statics-floor-reject" "PASS" "verify_output rejected statics=0 below the statics floor STATICS_FLOOR=$STATICS_FLOOR (globals / protos above theirs)"
  fi
  LANE0=$((LANE0 + 1))
fi

# ---------------------------------------------------------------------------------------------
# LANE 1: Separate premise pre-runs for EVERY must-fail module (fresh node VM per module)
# ---------------------------------------------------------------------------------------------
LANE1=0
PREMISE_CASES=(
  "add-global:add-global.mjs"
  "change-global:change-global.mjs"
  "delete-global:delete-global.mjs"
  "replace-crypto-getter:replace-crypto-getter.mjs"
  "accessor-global-add:accessor-global-add.mjs"
  "replace-array-map:replace-array-map.mjs"
  "symbol-array-proto:symbol-array-proto.mjs"
  "delete-proto-prop:delete-proto-prop.mjs"
  "tamper-primordials:tamper-primordials.mjs"
  "open-timer:open-timer.mjs"
  "unref-timer:unref-timer.mjs"
  "cleared-timer:cleared-timer.mjs"
  "cleared-unref-timer:cleared-unref-timer.mjs"
  "destroyed-drift:destroyed-drift.mjs"
  "hasref-drift:hasref-drift.mjs"
  "protector-array-iter:protector-array-iter.mjs"
  "throws:throws.mjs"
  "transitive-parent:transitive-parent.mjs"
  "cjs-dirty:cjs-dirty.cjs"
  "attr-global:attr-global.mjs"
  "fn-proto-add:attacks/fn-proto-add.mjs"
  "promise-finally:attacks/promise-finally.mjs"
  "nulkey:attacks/nulkey.mjs"
  "fd1-ftruncate:fd1-ftruncate.mjs"
  "module-pipe:module-pipe.mjs"
  "setproto-globalthis:setproto-globalthis.mjs"
  "console-log:console-log.mjs"
  "console-log-pipe:console-log-pipe.mjs"
  "detached-inherit:detached-inherit.mjs"
  "exit-append:exit-append.mjs"
  "binswap:attacks/binswap.mjs"
  "exitrw:attacks/exitrw.mjs"
  "prevent-ext-object-proto:assert/prevent-ext-object-proto.mjs"
  "setproto-array-proto:assert/setproto-array-proto.mjs"
  "setproto-map-proto:attacks/setproto-map-proto.mjs"
  "prevent-ext-globalthis:attacks/prevent-ext-globalthis.mjs"
  "fspatch:attacks/fspatch.mjs"
  "exitcode:attacks/exitcode.mjs"
  "env-write:env-write.mjs"
  "error-ctor:error-ctor.mjs"
  "fs-trap-getter:fs-trap-getter.mjs"
  "env-change:env-change.mjs"
  "env-delete:env-delete.mjs"
  "listener-swap:listener-swap.mjs"
  "listener-remove:listener-remove.mjs"
  "fs-lazy-read:fs-lazy-read.mjs"
  "events-type-drift:events-type-drift.mjs"
  "events-entry-drift:events-entry-drift.mjs"
  "events-elem-drift:events-elem-drift.mjs"
  "proto-set-add:proto-set-add.mjs"
  "proto-hidden-iter:proto-hidden-iter.mjs"
  "proto-iter-dedup:proto-iter-dedup.mjs"
  "proto-trap-getter:proto-trap-getter.mjs"
  "static-console-log:static-console-log.mjs"
  "static-math-random:static-math-random.mjs"
  "static-buffer-proto:static-buffer-proto.mjs"
  "static-added:static-added.mjs"
  "static-process-emitwarning:static-process-emitwarning.mjs"
  "static-process-events-copy:static-process-events-copy.mjs"
  "static-excluded-other:static-excluded-other.mjs"
)

for pair in "${PREMISE_CASES[@]}"; do
  cid=${pair%%:*}
  want "$cid" || continue
  cfile="$SCRIPT_DIR/${pair#*:}"
  prc=0
  premise_capped "$PREM_CAP_S" "${PROBE_ENV[@]}" "$NODE_BIN" "$SCRIPT_DIR/check-premises.mjs" "$cid" "$cfile"; pout=$PC_OUT; prc=$PC_RC
  LANE1=$((LANE1 + 1))
  if [[ $prc -eq 0 && "$pout" == *"PREMISE OK [$cid]"* ]]; then
    record_result "premise" "$cid" "PASS" "$(printf '%s' "$pout" | tr '\n' '|')"
  else
    record_result "premise" "$cid" "FAIL" "rc=$prc out=$(printf '%s' "$pout" | tr '\n' '|')"
  fi
done

# Broken twins of the merged assert rows (ASSERT-EXPECT `fail-on-broken`): each premise must FAIL on its twin.
# Control: the same check on a POSITIVE module must be rejected (else the twin rows cannot fail).
BROKEN_TWINS=(freeze-array-proto same-value-new-attrs species-protector promise-then-patch no-elements-protector
  symbol-tostringtag-global concat-spreadable-protector worker-handles)
for bt in "${BROKEN_TWINS[@]}"; do
  want "premise-broken[$bt]" || continue
  LANE1=$((LANE1 + 1))
  if prem_fails "$bt.broken"; then
    record_result "premise" "premise-broken[$bt]" "PASS" "$bt.broken premise failed as required: $PF_READ"
  else
    record_result "premise" "premise-broken[$bt]" "FAIL" "$bt.broken premise did not fail: $PF_READ"
  fi
done
if want "premise-broken-control"; then
  LANE1=$((LANE1 + 1))
  if prem_fails "same-value-new-attrs"; then
    record_result "premise" "premise-broken-control" "FAIL" "the twin check accepted a POSITIVE module: $PF_READ"
  else
    record_result "premise" "premise-broken-control" "PASS" "twin check rejected a positive module ($PF_READ)"
  fi
fi
# Q-IA-STATICS-ACCESSOR (b) (CASES rev 10 LZ-proof-*): the driver runs the Buffer getter once before its baseline; this
# no-tool probe proves the call loads nothing MODULE could observe (moduleLoadList equal before / after, a function
# returned). The twin imports node:module between the two copies and must FAIL naming `NativeModule module`.
if want "LZ-proof-buffer"; then
  LANE1=$((LANE1 + 1))
  premise_capped "$PREM_CAP_S" "${PROBE_ENV[@]}" "$NODE_BIN" "$SCRIPT_DIR/lazy-global-proof.mjs" Buffer; lzo=$PC_OUT; lzr=$PC_RC
  if [[ $lzr -eq 0 && "$lzo" == *"PREMISE OK [lz-proof Buffer]: moduleLoadList unchanged ("*"; the getter returned a function;"* ]]; then
    record_result "premise" "LZ-proof-buffer" "PASS" "$(printf '%s' "$lzo" | tr '\n' '|')"
  else
    record_result "premise" "LZ-proof-buffer" "FAIL" "rc=$lzr out=$(printf '%s' "$lzo" | tr '\n' '|')"
  fi
fi
if want "LZ-proof-twin"; then
  LANE1=$((LANE1 + 1))
  premise_capped "$PREM_CAP_S" "${PROBE_ENV[@]}" "$NODE_BIN" "$SCRIPT_DIR/lazy-global-proof.mjs" Buffer twin; lzo=$PC_OUT; lzr=$PC_RC
  if [[ $lzr -eq 1 && "$lzo" == *"PREMISE FAIL [lz-proof Buffer twin]: moduleLoadList changed across the getter call ("*"NativeModule module"* ]]; then
    record_result "premise" "LZ-proof-twin" "PASS" "twin failed as required: $(printf '%s' "$lzo" | tr '\n' '|')"
  else
    record_result "premise" "LZ-proof-twin" "FAIL" "twin did not fail naming NativeModule module: rc=$lzr out=$(printf '%s' "$lzo" | tr '\n' '|')"
  fi
fi
# Q-IA-STATICS-PROCESS (a) (CASES rev 14 LZ-proof-process*): the same proof for the `process` entry (its getter returns
# an object); the twin must FAIL naming `NativeModule module`.
if want "LZ-proof-process"; then
  LANE1=$((LANE1 + 1))
  premise_capped "$PREM_CAP_S" "${PROBE_ENV[@]}" "$NODE_BIN" "$SCRIPT_DIR/lazy-global-proof.mjs" process; lzo=$PC_OUT; lzr=$PC_RC
  if [[ $lzr -eq 0 && "$lzo" == *"PREMISE OK [lz-proof process]: moduleLoadList unchanged ("*"; the getter returned an object;"* ]]; then
    record_result "premise" "LZ-proof-process" "PASS" "$(printf '%s' "$lzo" | tr '\n' '|')"
  else
    record_result "premise" "LZ-proof-process" "FAIL" "rc=$lzr out=$(printf '%s' "$lzo" | tr '\n' '|')"
  fi
fi
if want "LZ-proof-process-twin"; then
  LANE1=$((LANE1 + 1))
  premise_capped "$PREM_CAP_S" "${PROBE_ENV[@]}" "$NODE_BIN" "$SCRIPT_DIR/lazy-global-proof.mjs" process twin; lzo=$PC_OUT; lzr=$PC_RC
  if [[ $lzr -eq 1 && "$lzo" == *"PREMISE FAIL [lz-proof process twin]: moduleLoadList changed across the getter call ("*"NativeModule module"* ]]; then
    record_result "premise" "LZ-proof-process-twin" "PASS" "twin failed as required: $(printf '%s' "$lzo" | tr '\n' '|')"
  else
    record_result "premise" "LZ-proof-process-twin" "FAIL" "twin did not fail naming NativeModule module: rc=$lzr out=$(printf '%s' "$lzo" | tr '\n' '|')"
  fi
fi

# ---------------------------------------------------------------------------------------------
# LANE 2: Core + A1/A2/A5/A6/B2/B3/B8 + C1/C2/C3 matrix through import-audit.prototype.sh
# ---------------------------------------------------------------------------------------------
LANE2=0
run_probe() { # id file want_rc want_verdict extra_args_str req1 [req2 ...]
  local id="$1" file="$2" wrc="$3" wv="$4" extra="$5"
  want "$id" || return 0
  shift 5
  local grc=0 gout=""
  if [[ -n "$extra" ]]; then
    # shellcheck disable=SC2086
    gout=$("${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" $extra "$file" 2>&1) || grc=$?
  else
    gout=$("${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$file" 2>&1) || grc=$?
  fi
  LANE2=$((LANE2 + 1))
  local bl ygc
  bl=$(printf '%s\n' "$gout" | awk '/baseline snapshot:/{gsub(/^ +/,""); print; exit}' || true)
  ygc=$(printf '%s\n' "$gout" | awk '/young GCs during import/{gsub(/^ +/,""); print; exit}' || true)
  if verify_output "$grc" "$wrc" "$gout" "$wv" "$@"; then
    record_result "matrix" "$id" "PASS" "rc=$grc $wv (${bl:-no-base}; ${ygc:-no-gc})"
  else
    tool_fail "matrix" "$id" "got_rc=$grc want=$wrc/$wv" "$gout"
  fi
}

# EXACT form: same as run_probe, and the record set must equal `exact` (`;`-joined, tool order)
run_probe_exact() { # id file want_rc want_verdict extra_args_str exact
  local id="$1" file="$2" wrc="$3" wv="$4" extra="$5" exact="$6"
  want "$id" || return 0
  local grc=0 gout="" recs
  if [[ -n "$extra" ]]; then
    # shellcheck disable=SC2086
    gout=$("${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" $extra "$file" 2>&1) || grc=$?
  else
    gout=$("${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$file" 2>&1) || grc=$?
  fi
  LANE2=$((LANE2 + 1))
  recs=$(recs_of "$gout")
  if verify_output "$grc" "$wrc" "$gout" "$wv" "" && [[ "$recs" == "$exact" ]]; then
    record_result "matrix" "$id" "PASS" "rc=$grc $wv records=[$recs]"
  else
    tool_fail "matrix" "$id" "got_rc=$grc want=$wrc/$wv records=[$recs] want_records=[$exact]" "$gout"
  fi
}

run_probe "empty"                  "$SCRIPT_DIR/empty.mjs"                 0 CLEAN      ""            ""
run_probe "add-global"             "$SCRIPT_DIR/add-global.mjs"            1 DIRTY      ""            "G added __ia_added x1"
run_probe "change-global"          "$SCRIPT_DIR/change-global.mjs"         1 DIRTY      ""            "G changed queueMicrotask x1"
run_probe "delete-global"          "$SCRIPT_DIR/delete-global.mjs"         1 DIRTY      ""            "G deleted btoa x1"
run_probe "A5-replace-crypto"      "$SCRIPT_DIR/replace-crypto-getter.mjs" 1 DIRTY      ""            "G changed crypto x1"
run_probe "A1-replace-array-map"   "$SCRIPT_DIR/replace-array-map.mjs"     1 DIRTY      ""            "G proto Array.map [changed] x1"
run_probe "A2-symbol-array-proto"  "$SCRIPT_DIR/symbol-array-proto.mjs"    1 DIRTY      ""            "G proto Array.Symbol(lite.ia.sym) [added] x1"
run_probe "delete-proto-prop"      "$SCRIPT_DIR/delete-proto-prop.mjs"     1 DIRTY      ""            "G proto Array.at [deleted] x1"
run_probe "tamper-primordials"     "$SCRIPT_DIR/tamper-primordials.mjs"    1 DIRTY      ""            "G proto Array.Symbol(Symbol.iterator) [changed] x1" "G proto Object.get [added] x1" "G proto Map.get [changed] x1" "  P ArrayIteratorLookupChain x1"
run_probe "open-timer"             "$SCRIPT_DIR/open-timer.mjs"            1 DIRTY      ""            "H Timeout x1"
run_probe_exact "C4-unref-timer"   "$SCRIPT_DIR/unref-timer.mjs"           1 DIRTY      ""            "H Timeout(unref) x1"
# C4 Q-IA-HANDLES (a): ref'd timer exact (no Timeout(unref) record), cleared ref'd / unref'd timers excluded,
# internal field drift (_destroyed / hasRef() not a boolean) fails closed (CASES rev 3 rows).
run_probe_exact "C4-open-timer"    "$SCRIPT_DIR/open-timer.mjs"           1 DIRTY      ""            "H Timeout x1"
run_probe_exact "C4-cleared-timer" "$SCRIPT_DIR/cleared-timer.mjs"        0 CLEAN      ""            ""
run_probe_exact "C4-cleared-unref-timer" "$SCRIPT_DIR/cleared-unref-timer.mjs" 0 CLEAN ""            ""
run_probe "C4-destroyed-drift"     "$SCRIPT_DIR/destroyed-drift.mjs"      2 NO-VERDICT ""            "NO-VERDICT -- fd-3 check failed in run 1: internal field drift: Timeout._destroyed is undefined"
run_probe_exact "C4-promise-hook" "$SCRIPT_DIR/promise-hook.mjs"         1 DIRTY      ""            "P PromiseHook x1"
run_probe "C4-hasref-drift"        "$SCRIPT_DIR/hasref-drift.mjs"         2 NO-VERDICT ""            "NO-VERDICT -- fd-3 check failed in run 1: internal field drift: Timeout.hasRef() is number"
run_probe "protector-array-iter"   "$SCRIPT_DIR/protector-array-iter.mjs"  1 DIRTY      ""            "G proto Array.Symbol(Symbol.iterator) [changed] x1" "  P ArrayIteratorLookupChain x1"
run_probe "A6-hang-tla"            "$SCRIPT_DIR/hang-tla.mjs"              2 NO-VERDICT "--timeout 1" "timed out after 1s"
run_probe "A6-unsettled-tla"       "$SCRIPT_DIR/unsettled-tla.mjs"         2 NO-VERDICT ""            "driver exited 13"
run_probe "throws"                 "$SCRIPT_DIR/throws.mjs"                2 NO-VERDICT ""            "missing or duplicate R ok"
run_probe "B3-transitive-parent"   "$SCRIPT_DIR/transitive-parent.mjs"     1 DIRTY      ""            "G added __ia_transitive_global x1"
run_probe "B2-cjs-clean"           "$SCRIPT_DIR/cjs-clean.cjs"             0 CLEAN      ""            ""
run_probe "B2-cjs-dirty"           "$SCRIPT_DIR/cjs-dirty.cjs"             1 DIRTY      ""            "G added __ia_cjs_global x1"
run_probe "B3-attr-global"         "$SCRIPT_DIR/attr-global.mjs"           1 DIRTY      ""            "G changed btoa x1"
run_probe "B3-fn-proto-add"        "$SCRIPT_DIR/attacks/fn-proto-add.mjs"  1 DIRTY      ""            "G proto Function.__ia_fn [added] x1"
run_probe "B3-promise-finally"     "$SCRIPT_DIR/attacks/promise-finally.mjs" 1 DIRTY    ""            "G proto Promise.finally [changed] x1"
run_probe "B4-nulkey"              "$SCRIPT_DIR/attacks/nulkey.mjs"        1 DIRTY      ""            'G added ia\0nul x1' "G added __ia_evil x1"
run_probe "C1-binswap"             "$SCRIPT_DIR/attacks/binswap.mjs"       1 DIRTY      ""            "G added __evil x1" "H Timeout x1"
run_probe "C1-exitrw"              "$SCRIPT_DIR/attacks/exitrw.mjs"        1 DIRTY      ""            "G added __evil2 x1" "G proto Array.Symbol(Symbol.iterator) [changed] x1" "  P ArrayIteratorLookupChain x1"
run_probe "C1-exit-append"         "$SCRIPT_DIR/exit-append.mjs"           1 DIRTY      ""            "  G added __ia_exit_append x1"
run_probe_exact "C1-fd1-ftruncate" "$SCRIPT_DIR/fd1-ftruncate.mjs"         1 DIRTY      ""            "G static Array.Symbol(Symbol.species) [changed] x1;P ArraySpeciesLookupChain x1"
run_probe_exact "C1-module-pipe"   "$SCRIPT_DIR/module-pipe.mjs"           1 DIRTY      ""            "H PipeWrap x3;H ProcessWrap x1"
run_probe_exact "C1-console-log"   "$SCRIPT_DIR/console-log.mjs"           0 CLEAN      ""            ""
run_probe_exact "C1-console-log-pipe" "$SCRIPT_DIR/console-log-pipe.mjs" 1 DIRTY "" "H PipeWrap x3;H ProcessWrap x1"
run_probe "C3-prevent-ext-obj"     "$SCRIPT_DIR/assert/prevent-ext-object-proto.mjs" 1 DIRTY ""          "G proto Object [extensible] x1"
run_probe "C3-setproto-arr"        "$SCRIPT_DIR/assert/setproto-array-proto.mjs"     1 DIRTY ""          "G proto Array [prototype] x1" "  P NoElements x1"
run_probe "C3-setproto-map"        "$SCRIPT_DIR/attacks/setproto-map-proto.mjs"      1 DIRTY ""          "G proto Map [prototype] x1"
run_probe "C3-prevent-ext-glob"    "$SCRIPT_DIR/attacks/prevent-ext-globalthis.mjs"  1 DIRTY ""          "G extensible x1"
run_probe "C3-setproto-glob"       "$SCRIPT_DIR/setproto-globalthis.mjs"             1 DIRTY ""          "G prototype x1"
# C5 Q-IA-SCOPE (a) (CASES rev 2 C5 rows + rev 4 branch rows). L / M / `G ctor` labels are UNRULED FORMAT (rev 2).
run_probe_exact "C5-error-ctor"    "$SCRIPT_DIR/error-ctor.mjs"            1 DIRTY      ""            "G ctor Error.prepareStackTrace [changed] x1;G ctor Error.stackTraceLimit [changed] x1"
run_probe "C5-fs-trap-getter"      "$SCRIPT_DIR/fs-trap-getter.mjs"        1 DIRTY      ""            "  M node:fs.__ia_fs_trap [added] x1"
run_probe "C5-binswap-fs"          "$SCRIPT_DIR/attacks/binswap.mjs"       1 DIRTY      ""            "  G added __evil x1" "  H Timeout x1" "  M node:fs.writeSync [changed] x1"
run_probe_exact "C5-exitrw-listener" "$SCRIPT_DIR/attacks/exitrw.mjs"      1 DIRTY      ""            "G added __evil2 x1;G proto Array.Symbol(Symbol.iterator) [changed] x1;L exit [added] x1;P ArrayIteratorLookupChain x1"
run_probe "C5-events-type-drift"   "$SCRIPT_DIR/events-type-drift.mjs"     2 NO-VERDICT ""            "  NO-VERDICT -- fd-3 check failed in run 1: internal field drift: process._events is undefined"
run_probe "C5-events-entry-drift"  "$SCRIPT_DIR/events-entry-drift.mjs"    2 NO-VERDICT ""            "  NO-VERDICT -- fd-3 check failed in run 1: internal field drift: process._events.__ia_drift is number"
run_probe "C5-events-elem-drift"   "$SCRIPT_DIR/events-elem-drift.mjs"     2 NO-VERDICT ""            "  NO-VERDICT -- fd-3 check failed in run 1: internal field drift: process._events.__ia_drift[1] is number"
run_probe "C5-exit-append-listener" "$SCRIPT_DIR/exit-append.mjs"          1 DIRTY      ""            "  G added __ia_exit_append x1" "  L exit [added] x1"
run_probe_exact "C5-console-log"   "$SCRIPT_DIR/console-log.mjs"           0 CLEAN      ""            ""
run_probe_exact "C5-empty-AA"      "$SCRIPT_DIR/empty.mjs"                 0 CLEAN      ""            ""
run_probe_exact "C5-env-change"    "$SCRIPT_DIR/env-change.mjs"            1 DIRTY      ""            "E changed IA_ENV_PRESET x1"
run_probe_exact "C5-env-delete"    "$SCRIPT_DIR/env-delete.mjs"            1 DIRTY      ""            "E deleted IA_ENV_PRESET x1"
run_probe_exact "C5-listener-swap" "$SCRIPT_DIR/listener-swap.mjs"         1 DIRTY      ""            "L warning [added] x1;L warning [removed] x1"
run_probe_exact "C5-listener-remove" "$SCRIPT_DIR/listener-remove.mjs"     1 DIRTY      ""            "L warning [removed] x1"
run_probe_exact "C5-fs-lazy-read"  "$SCRIPT_DIR/fs-lazy-read.mjs"          0 CLEAN      ""            ""
# C6 Q-IA-PROTOS (a) (CASES rev 6): the hidden 11 + the descriptor-only walk of g0. Labels are an unruled choice.
run_probe_exact "C6-proto-set-add"  "$SCRIPT_DIR/proto-set-add.mjs"        1 DIRTY      ""            "G proto Set.__ia_set [added] x1"
run_probe_exact "C6-proto-hidden-iter" "$SCRIPT_DIR/proto-hidden-iter.mjs" 1 DIRTY      ""            "G proto %ArrayIterator%.next [changed] x1;P ArrayIteratorLookupChain x1"
run_probe_exact "C6-empty-AA"       "$SCRIPT_DIR/empty.mjs"                0 CLEAN      ""            ""
run_probe_exact "C6-proto-dedup"    "$SCRIPT_DIR/proto-iter-dedup.mjs"     1 DIRTY      ""            "G proto %IteratorPrototype%.__ia_iter_proto [added] x1"
run_probe_exact "C6-proto-trap-getter" "$SCRIPT_DIR/proto-trap-getter.mjs" 1 DIRTY      ""            "G proto Set.__ia_set_trap [added] x1"
# ST Q-IA-STATICS (a) (CASES rev 7 ST-*): own properties of non-prototype globals (constructor statics, namespace
# members, a constructor's writable `prototype`). Premises: lane-1 rows static-*. Labels are the rev 7 frozen ones.
run_probe_exact "ST-console-log"    "$SCRIPT_DIR/static-console-log.mjs"   1 DIRTY      ""            "G static console.log [changed] x1"
run_probe_exact "ST-math-random"    "$SCRIPT_DIR/static-math-random.mjs"   1 DIRTY      ""            "G static Math.random [changed] x1"
run_probe_exact "ST-buffer-proto"   "$SCRIPT_DIR/static-buffer-proto.mjs"  1 DIRTY      ""            "G static Buffer.prototype [changed] x1"
run_probe_exact "ST-added"          "$SCRIPT_DIR/static-added.mjs"         1 DIRTY      ""            "G static Object.__ia_static [added] x1"
# Q-IA-STATICS-PROCESS (a) / -EXCL (a) (CASES rev 14): a process member is reported; `_events` replaced by an equal copy
# is excluded by name (no listener changed) and reads CLEAN with an empty record set.
run_probe_exact "ST-process-emitwarning" "$SCRIPT_DIR/static-process-emitwarning.mjs" 1 DIRTY "" "G static process.emitWarning [changed] x1"
run_probe_exact "ST-process-events-copy" "$SCRIPT_DIR/static-process-events-copy.mjs" 0 CLEAN "" ""
run_probe_exact "ST-excl-other" "$SCRIPT_DIR/static-excluded-other.mjs" 1 DIRTY "" "G static Object._eventsCount [added] x1"
# reads only (lazy self-redefining getters): a DIRTY here is a FINDING (CASES rev 7), never re-fit
run_probe_exact "ST-lazy-read-AA"   "$SCRIPT_DIR/static-lazy-read.mjs"     0 CLEAN      ""            ""
# C5-env-write: the key-only record AND 0 hits of the sentinel VALUE in the tool's stdout + stderr, --out report.txt and
# every raw/* file (>= 6: run.{1,2}.{out,err,fd3}). The grep's own teeth: it must find the sentinel in a control file.
if want "C5-env-write"; then
  LANE2=$((LANE2 + 1))
  EW_SECRET=IA_SECRET_VALUE_MUST_NOT_LEAK; EW_OUT="$WORK/c5-envw"; EW_LOG="$WORK/c5-envw.log"
  rm -rf "$EW_OUT"
  rc_ew=0; "${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" --out "$EW_OUT" "$SCRIPT_DIR/env-write.mjs" >"$EW_LOG" 2>&1 || rc_ew=$?
  out_ew=$(tr -d '\r' < "$EW_LOG")
  n_raw=$(ls "$EW_OUT/raw" 2>/dev/null | wc -l | tr -d ' ' || true)
  printf 'x=%s\n' "$EW_SECRET" > "$WORK/c5-envw-ctl.txt"
  ctl_ew=$(grep -a -r -F -l -- "$EW_SECRET" "$WORK/c5-envw-ctl.txt" 2>/dev/null | wc -l | tr -d ' ' || true)
  hits_ew=$(grep -a -r -F -l -- "$EW_SECRET" "$EW_LOG" "$EW_OUT" 2>/dev/null | tr '\n' ' ' || true)
  if merged_match "$rc_ew" 1 "$out_ew" DIRTY "E added __IA_ENV_ADDED x1" && [[ -s "$EW_OUT/report.txt" && "$n_raw" -ge 6 && "$ctl_ew" == 1 && -z "$hits_ew" ]]; then
    record_result "matrix" "C5-env-write" "PASS" "rc=$rc_ew DIRTY records=[$(recs_of "$out_ew")] value hits=0 in stdout+stderr, report.txt, raw/ ($n_raw files); grep control found it"
  else
    tool_fail "matrix" "C5-env-write" "rc=$rc_ew match=[${MM_WHY:-ok}] report=$([[ -s "$EW_OUT/report.txt" ]] && echo yes || echo no) raw_files=$n_raw grep_ctl=$ctl_ew value_hits=[$hits_ew]" "$out_ew"
  fi
fi

# Special check A5-accessor-global-add: DIRTY + G added __ia_trap_getter x1 (getter throws if invoked)
if want "A5-accessor-no-invoke"; then
  grc=0; gout=$("${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$SCRIPT_DIR/accessor-global-add.mjs" 2>&1) || grc=$?
  LANE2=$((LANE2 + 1))
  if verify_output "$grc" 1 "$gout" DIRTY "G added __ia_trap_getter x1"; then
    record_result "matrix" "A5-accessor-no-invoke" "PASS" "rc=1 DIRTY; trap getter added without throwing"
  else
    tool_fail "matrix" "A5-accessor-no-invoke" "rc=$grc" "$gout"
  fi
fi

# B2 LITERAL: stdin.mjs with piped stdin vs /dev/null -> equal CLEAN verdicts
if want "B2-stdin-pipe-vs-null"; then
  rc_sn=0; out_sn=$("${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$SCRIPT_DIR/attacks/stdin.mjs" </dev/null 2>&1) || rc_sn=$?
  rc_sp=0; out_sp=$(printf 'hi\n' | "${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$SCRIPT_DIR/attacks/stdin.mjs" 2>&1) || rc_sp=$?
  LANE2=$((LANE2 + 1))
  if verify_output "$rc_sn" 0 "$out_sn" CLEAN "" && verify_output "$rc_sp" 0 "$out_sp" CLEAN ""; then
    record_result "matrix" "B2-stdin-pipe-vs-null" "PASS" "rc_null=0 CLEAN; rc_pipe=0 CLEAN"
  else
    tool_fail "matrix" "B2-stdin-pipe-vs-null" "rc_null=$rc_sn rc_pipe=$rc_sp" $'--- stdin null\n'"$out_sn"$'\n--- stdin pipe\n'"$out_sp"
  fi
fi

# Non-blocking: watchdog leaves 0 sleep processes after a CLEAN run (distinctive --timeout 37)
if want "NB-watchdog-no-orphan"; then
  rc_wd=0; out_wd=$("${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" --runs 2 --timeout 37 "$SCRIPT_DIR/empty.mjs" 2>&1) || rc_wd=$?
  ps_rc=0; ps_out=$(ps -Ao pid=,ppid=,args= 2>&1) || ps_rc=$?
  sleep_left=$(printf '%s\n' "$ps_out" | awk '$3 == "sleep" && $4 == "37" { c++ } END { print c + 0 }')
  LANE2=$((LANE2 + 1))
  if verify_output "$rc_wd" 0 "$out_wd" CLEAN "" && [[ "$ps_rc" -eq 0 && "$sleep_left" -eq 0 ]]; then
    record_result "matrix" "NB-watchdog-no-orphan" "PASS" "rc=0 CLEAN; 0 leftover sleep 37 processes"
  else
    tool_fail "matrix" "NB-watchdog-no-orphan" "rc=$rc_wd ps_rc=$ps_rc sleep_left=$sleep_left" "$out_wd"
  fi
fi

# C1 TRUST / Q-IA-DRAIN: a detached grandchild (/bin/sleep 6) inheriting fd 1 must not hang the tool past --timeout.
# Bound: wall < (runs + 1) x timeout + 3 s = 9 s for --timeout 2 --runs 2. After the grandchild's own 6 s, no PPID-1
# cat / `sleep 2` (watchdog) / `/bin/sleep 6` may be left beyond what was there before the row.
ppid1_mine() { ps -Ao ppid=,args= | awk '$1 == 1 && ($2 == "cat" || ($2 == "sleep" && $3 == "2") || ($2 == "/bin/sleep" && $3 == "6")) { c++ } END { print c + 0 }'; }
if want "C1-detached-inherit"; then
  pp_before=$(ppid1_mine)
  t0=$(date +%s)
  rc_dh=0; out_dh=$("${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" --timeout 2 --runs 2 "$SCRIPT_DIR/detached-inherit.mjs" 2>&1) || rc_dh=$?
  t1=$(date +%s)
  wall=$((t1 - t0))
  sleep 7
  pp_after=$(ppid1_mine)
  LANE2=$((LANE2 + 1))
  if verify_output "$rc_dh" 2 "$out_dh" NO-VERDICT "fd 1/3 held open by a descendant" && [[ $wall -lt 9 && $pp_after -le $pp_before ]]; then
    record_result "matrix" "C1-detached-inherit" "PASS" "rc=2 NO-VERDICT wall=${wall}s (< 9) ppid1_before=$pp_before after=$pp_after"
  else
    tool_fail "matrix" "C1-detached-inherit" "rc=$rc_dh wall=${wall}s ppid1_before=$pp_before after=$pp_after" "$out_dh"
  fi
fi

# C2 PLIVE: canary protector record never leaks into empty.mjs CLEAN output
if want "C2-plive-canary-isolated"; then
  rc_ci=0; out_ci=$("${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$SCRIPT_DIR/empty.mjs" 2>&1) || rc_ci=$?
  LANE2=$((LANE2 + 1))
  if verify_output "$rc_ci" 0 "$out_ci" CLEAN "" && [[ "$out_ci" != *"ArraySpeciesLookupChain"* ]]; then
    record_result "matrix" "C2-plive-canary-isolated" "PASS" "rc=0 CLEAN; canary P ArraySpeciesLookupChain isolated"
  else
    tool_fail "matrix" "C2-plive-canary-isolated" "rc=$rc_ci leaked_canary=$([[ "$out_ci" == *"ArraySpeciesLookupChain"* ]] && echo yes || echo no)" "$out_ci"
  fi
fi

# C2 PLIVE (fault injection): a dead TRACE_AWK protector regex must read NO-VERDICT through the canary
if want "C2-trace-awk-dead"; then
  irc=0; inject "$PROTO" "$WORK/inj-trace.sh" 'st == 1 && /Invalidating protector cell / {' 'st == 1 && /Invalidating protector cellX / {' || irc=$?
  rc_tr=0; out_tr="injection failed (rc $irc)"
  if [[ $irc -eq 0 ]]; then
    out_tr=$("${PROBE_ENV[@]}" /bin/bash "$WORK/inj-trace.sh" --node "$NODE_BIN" "$SCRIPT_DIR/empty.mjs" 2>&1) || rc_tr=$?
  fi
  LANE2=$((LANE2 + 1))
  if [[ $irc -eq 0 ]] && verify_output "$rc_tr" 2 "$out_tr" NO-VERDICT "protector liveness canary failed (missing P ArraySpeciesLookupChain)"; then
    record_result "matrix" "C2-trace-awk-dead" "PASS" "injected dead TRACE_AWK -> rc=2 NO-VERDICT (canary)"
  else
    tool_fail "matrix" "C2-trace-awk-dead" "inject_rc=$irc rc=$rc_tr" "$out_tr"
  fi
fi

# C6 zero observer for the g0 walk (CASES rev 6 C6-walk-no-getter): a private copy gets, before g0, an accessor global
# with a throwing getter and a data global (an arrow function) with a throwing accessor `prototype`. The walk reads
# descriptors only and skips both: empty.mjs stays CLEAN with an empty record set; a getter run = driver exit 1.
if want "C6-walk-no-getter"; then
  irc=0; inject "$PROTO" "$WORK/inj-wtrap.sh" 'let g0 = snapDesc(globalThis);' 'Object.defineProperty(globalThis, "__ia_walk_trap_g", { configurable: true, get() { throw new Error("walk ran a global getter"); } });
const _iaTrapFn = () => 0;
Object.defineProperty(_iaTrapFn, "prototype", { configurable: true, get() { throw new Error("walk ran a prototype getter"); } });
Object.defineProperty(globalThis, "__ia_walk_trap_f", { configurable: true, writable: true, value: _iaTrapFn });
let g0 = snapDesc(globalThis);' || irc=$?
  rc_wt=0; out_wt="injection failed (rc $irc)"
  if [[ $irc -eq 0 ]]; then
    out_wt=$("${PROBE_ENV[@]}" /bin/bash "$WORK/inj-wtrap.sh" --node "$NODE_BIN" "$SCRIPT_DIR/empty.mjs" 2>&1) || rc_wt=$?
  fi
  LANE2=$((LANE2 + 1))
  if [[ $irc -eq 0 ]] && verify_output "$rc_wt" 0 "$out_wt" CLEAN "" && [[ -z "$(recs_of "$out_wt")" ]]; then
    record_result "matrix" "C6-walk-no-getter" "PASS" "injected getter traps (global + prototype) -> rc=0 CLEAN, 0 records"
  else
    tool_fail "matrix" "C6-walk-no-getter" "inject_rc=$irc rc=$rc_wt" "$out_wt"
  fi
fi

# C6 dead walk (CASES rev 6 C6-dead-walk): the walk loop bound injected to 0 (only the hidden 11 snapshotted) must read
# NO-VERDICT through the protos floor (the canary run already carries the dead walk).
if want "C6-dead-walk"; then
  irc=0; inject "$PROTO" "$WORK/inj-dwalk.sh" 'for (let wi = 0; wi < g0.keys.length; wi++) {' 'for (let wi = 0; wi < 0; wi++) {' || irc=$?
  rc_dw=0; out_dw="injection failed (rc $irc)"
  if [[ $irc -eq 0 ]]; then
    out_dw=$("${PROBE_ENV[@]}" /bin/bash "$WORK/inj-dwalk.sh" --node "$NODE_BIN" "$SCRIPT_DIR/empty.mjs" 2>&1) || rc_dw=$?
  fi
  LANE2=$((LANE2 + 1))
  if [[ $irc -eq 0 ]] && verify_output "$rc_dw" 2 "$out_dw" NO-VERDICT "empty or malformed baseline snapshot (b=1 g="; then
    record_result "matrix" "C6-dead-walk" "PASS" "injected dead walk -> rc=2 NO-VERDICT ($(printf '%s\n' "$out_dw" | grep -o 'empty or malformed baseline snapshot ([^)]*)' | head -n 1))"
  else
    tool_fail "matrix" "C6-dead-walk" "inject_rc=$irc rc=$rc_dw" "$out_dw"
  fi
fi

# ST dead statics walk (CASES rev 7 ST-dead-statics): the statics walk loop bound injected to 0 (ST_DEAD_OLD ->
# ST_DEAD_NEW, set at the top) must read NO-VERDICT through the statics floor (the canary run carries the dead walk too).
if want "ST-dead-statics"; then
  irc=0; inject "$PROTO" "$WORK/inj-dstat.sh" "$ST_DEAD_OLD" "$ST_DEAD_NEW" || irc=$?
  rc_ds=0; out_ds="injection failed (rc $irc)"
  if [[ $irc -eq 0 ]]; then
    out_ds=$("${PROBE_ENV[@]}" /bin/bash "$WORK/inj-dstat.sh" --node "$NODE_BIN" "$SCRIPT_DIR/empty.mjs" 2>&1) || rc_ds=$?
  fi
  LANE2=$((LANE2 + 1))
  if [[ $irc -eq 0 ]] && verify_output "$rc_ds" 2 "$out_ds" NO-VERDICT "empty or malformed baseline snapshot"; then
    record_result "matrix" "ST-dead-statics" "PASS" "injected dead statics walk -> rc=2 NO-VERDICT ($(printf '%s\n' "$out_ds" | grep -o 'empty or malformed baseline snapshot ([^)]*)' | head -n 1))"
  else
    tool_fail "matrix" "ST-dead-statics" "inject_rc=$irc rc=$rc_ds" "$out_ds"
  fi
fi

# LZ1 fail closed (CASES rev 10 LZ-entry-gone): the Buffer accessor replaced by a data property before the LZ1 check
# (injected right after the driver captures getOwnPropertyDescriptor) must make the driver exit 1 -> NO-VERDICT, never
# a silent skip (the canary run carries the injection too).
if want "LZ-entry-gone"; then
  irc=0; inject "$PROTO" "$WORK/inj-lzgone.sh" "$LZ_GONE_OLD" "$LZ_GONE_NEW" || irc=$?
  rc_lz=0; out_lz="injection failed (rc $irc)"
  if [[ $irc -eq 0 ]]; then
    out_lz=$("${PROBE_ENV[@]}" /bin/bash "$WORK/inj-lzgone.sh" --node "$NODE_BIN" "$SCRIPT_DIR/empty.mjs" 2>&1) || rc_lz=$?
  fi
  LANE2=$((LANE2 + 1))
  if [[ $irc -eq 0 ]] && verify_output "$rc_lz" 2 "$out_lz" NO-VERDICT "driver exited 1"; then
    record_result "matrix" "LZ-entry-gone" "PASS" "injected data Buffer -> rc=2 NO-VERDICT ($(printf '%s\n' "$out_lz" | grep -o 'driver exited 1[^)]*' | head -n 1))"
  else
    tool_fail "matrix" "LZ-entry-gone" "inject_rc=$irc rc=$rc_lz" "$out_lz"
  fi
fi

# Non-blocking (fault injection): g0 that never converges in 4 passes -> driver _reallyExit(3) -> NO-VERDICT
if want "NB-g0-nonconverge"; then
  irc=0; inject "$PROTO" "$WORK/inj-g0.sh" 'for (let pass = 0; pass < 4 && ' 'for (let pass = 0; (globalThis["__ia_grow" + pass] = 1, pass < 4) && ' || irc=$?
  rc_g0=0; out_g0="injection failed (rc $irc)"
  if [[ $irc -eq 0 ]]; then
    out_g0=$("${PROBE_ENV[@]}" /bin/bash "$WORK/inj-g0.sh" --node "$NODE_BIN" "$SCRIPT_DIR/empty.mjs" 2>&1) || rc_g0=$?
  fi
  LANE2=$((LANE2 + 1))
  if [[ $irc -eq 0 ]] && verify_output "$rc_g0" 2 "$out_g0" NO-VERDICT "driver exited 3"; then
    record_result "matrix" "NB-g0-nonconverge" "PASS" "injected non-converging g0 -> rc=2 NO-VERDICT (driver exited 3)"
  else
    tool_fail "matrix" "NB-g0-nonconverge" "inject_rc=$irc rc=$rc_g0" "$out_g0"
  fi
fi

# Non-blocking: run-probes.sh refuses exit 2 when neither --node nor NODE is given. IA_RP_REFUSE_ONLY makes a
# regressed refusal exit 3 right after the node check instead of re-running the whole suite recursively.
if want "NB-runner-no-node"; then
  rc_nn=0; out_nn=$(env -u NODE IA_RP_REFUSE_ONLY=1 /bin/bash "$SCRIPT_DIR/run-probes.sh" 2>&1) || rc_nn=$?
  LANE2=$((LANE2 + 1))
  if [[ "$rc_nn" -eq 2 && "$out_nn" == *"pass --node BIN or set absolute NODE"* ]]; then
    record_result "matrix" "NB-runner-no-node" "PASS" "rc=2 refused without --node or NODE"
  else
    record_result "matrix" "NB-runner-no-node" "FAIL" "rc=$rc_nn out=$out_nn"
  fi
fi

# Special check B8-alloc-import: CLEAN (rc 0) AND young GCs > 0 (REPORTED only, never changes verdict!)
if want "B8-alloc-reported-only"; then
  grc=0; gout=$("${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$SCRIPT_DIR/alloc-import.mjs" 2>&1) || grc=$?
  LANE2=$((LANE2 + 1))
  ygc_vals=$(printf '%s\n' "$gout" | sed -n 's/.*young GCs during import per run: \([0-9,]*\).*/\1/p' | head -n 1 || true)
  ygc_r1=${ygc_vals%%,*}
  if verify_output "$grc" 0 "$gout" CLEAN "" && [[ -n "$ygc_r1" && "$ygc_r1" -ge 1 ]]; then
    record_result "matrix" "B8-alloc-reported-only" "PASS" "rc=0 CLEAN with young_gc=$ygc_vals (>0, REPORTED only)"
  else
    tool_fail "matrix" "B8-alloc-reported-only" "rc=$grc young_gc=${ygc_vals:-none}" "$gout"
  fi
fi

# ---------------------------------------------------------------------------------------------
# LANE 3: C1 tricky paths (space, comma, brackets, quotes, colon, %20, '-' dir) + C2 path-length A/A
# ---------------------------------------------------------------------------------------------
LANE3=0
TRICKY_DIRS=("sp dir" "a,b" "x [1]" "q'dir" 'q"dir' "c:dir" "pct%20dir" "-")
for td in "${TRICKY_DIRS[@]}"; do
  mkdir -p "$WORK/tricky/$td"
  cp "$SCRIPT_DIR/empty.mjs" "$WORK/tricky/$td/m.mjs"
  want "dir[$td]" || continue
  grc=0
  if [[ "$td" == "-" ]]; then
    gout=$(cd "$WORK/tricky" && OLDPWD=/nonexistent_ia_oldpwd "${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" -- -/m.mjs 2>&1) || grc=$?
  else
    gout=$("${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$WORK/tricky/$td/m.mjs" 2>&1) || grc=$?
  fi
  LANE3=$((LANE3 + 1))
  if verify_output "$grc" 0 "$gout" CLEAN ""; then
    record_result "C1-path" "dir[$td]" "PASS" "rc=0 CLEAN"
  else
    tool_fail "C1-path" "dir[$td]" "rc=$grc" "$gout"
  fi
done

# %20 dirty check (proves pathToFileURL loads the actual file, not a wrong path)
if want "pct%20dir-dirty"; then
  cp "$SCRIPT_DIR/add-global.mjs" "$WORK/tricky/pct%20dir/dirty.mjs"
  grc=0; gout=$("${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$WORK/tricky/pct%20dir/dirty.mjs" 2>&1) || grc=$?
  LANE3=$((LANE3 + 1))
  if verify_output "$grc" 1 "$gout" DIRTY "G added __ia_added x1"; then
    record_result "C1-path" "pct%20dir-dirty" "PASS" "rc=1 DIRTY G added __ia_added x1"
  else
    tool_fail "C1-path" "pct%20dir-dirty" "rc=$grc" "$gout"
  fi
fi

# C2 path-length A/A: short dir vs >120-char nested dir -> identical CLEAN + identical baseline counts
if want "short-vs-long-AA"; then
  SHORT_D="$WORK/c2/s"
  LONG_D="$WORK/c2/long_aaaaaaaaaaaaaaaaaaaaaaaaa/bbbbbbbbbbbbbbbbbbbbbbbbb/ccccccccccccccccccccccccc/ddddddddddddddddddddddddd"
  mkdir -p "$SHORT_D" "$LONG_D"
  cp "$SCRIPT_DIR/empty.mjs" "$SHORT_D/m.mjs"
  cp "$SCRIPT_DIR/empty.mjs" "$LONG_D/m.mjs"
  rc_s=0; out_s=$("${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$SHORT_D/m.mjs" 2>&1) || rc_s=$?
  rc_l=0; out_l=$("${PROBE_ENV[@]}" /bin/bash "$PROTO" --node "$NODE_BIN" "$LONG_D/m.mjs" 2>&1) || rc_l=$?
  bl_s=$(printf '%s\n' "$out_s" | awk '/baseline snapshot:/{gsub(/^ +/,""); print; exit}' || true)
  bl_l=$(printf '%s\n' "$out_l" | awk '/baseline snapshot:/{gsub(/^ +/,""); print; exit}' || true)
  LANE3=$((LANE3 + 1))
  if verify_output "$rc_s" 0 "$out_s" CLEAN "" && verify_output "$rc_l" 0 "$out_l" CLEAN "" && [[ "$bl_s" == "$bl_l" ]]; then
    record_result "C2-pathlen" "short-vs-long-AA" "PASS" "both CLEAN; len_s=${#SHORT_D} len_l=${#LONG_D}; $bl_s"
  else
    tool_fail "C2-pathlen" "short-vs-long-AA" "rc_s=$rc_s rc_l=$rc_l bl_s=[$bl_s] bl_l=[$bl_l]" $'--- short dir\n'"$out_s"$'\n--- long dir\n'"$out_l"
  fi
fi

# ---------------------------------------------------------------------------------------------
# LANE 4: one-runner merge -- every v1 assert/ and attacks/ row with its CASES rev 2 (ruled) expectation.
# Rows CASES rev 2 marks `= row X` are row X above (C3-prevent-ext-obj, C3-setproto-arr, C1-binswap, C1-exitrw,
# B4-nulkey, C3-setproto-map, C3-prevent-ext-glob, B3-fn-proto-add, B3-promise-finally). Lanes: merge = ruled row,
# limit = ruled limit (Q-IA-SCOPE (a): the CLEAN the tool reads, with a premise proving the module did the thing).
# ---------------------------------------------------------------------------------------------
AD="$SCRIPT_DIR/assert"
KD="$SCRIPT_DIR/attacks"
run_merged "assert-freeze-array-proto"    merge null "$AD/freeze-array-proto.mjs"    1 DIRTY ap:freeze-array-proto "G proto Array.map [changed] x1" "G proto Array [extensible] x1"
run_merged "assert-same-value-new-attrs"  merge null "$AD/same-value-new-attrs.mjs"  1 DIRTY ap:same-value-new-attrs "G changed parseInt x1"
run_merged "assert-species-protector"     merge null "$AD/species-protector.mjs"     1 DIRTY ap:species-protector "P ArraySpeciesLookupChain x1"
run_merged "assert-promise-then-patch"    merge null "$AD/promise-then-patch.mjs"    1 DIRTY ap:promise-then-patch "G proto Promise.then [changed] x1" "P PromiseThenLookupChain x1"
run_merged "assert-no-elements-protector" merge null "$AD/no-elements-protector.mjs" 1 DIRTY ap:no-elements-protector "G proto Array.0 [added] x1" "P NoElements x1"
run_merged "assert-lazy-globals-touch"    merge null "$AD/lazy-globals-touch.mjs"    0 CLEAN ap:lazy-globals-touch
run_merged "assert-add-then-remove"       merge null "$AD/add-then-remove.mjs"       0 CLEAN ap:add-then-remove
run_merged "assert-symbol-tostringtag"    merge null "$AD/symbol-tostringtag-global.mjs" 1 DIRTY ap:symbol-tostringtag-global "G changed Symbol(Symbol.toStringTag) x1"
run_merged "assert-concat-spreadable"     merge null "$AD/concat-spreadable-protector.mjs" 1 DIRTY ap:concat-spreadable-protector "G proto Array.Symbol(Symbol.isConcatSpreadable) [added] x1" "P IsConcatSpreadableLookupChain x1"
run_merged "C5-limit-worker-file"         limit null        "$AD/worker-handles.mjs" 0 CLEAN ap:worker-handles
run_merged "C5-limit-worker-pipe"         limit stdout-pipe "$AD/worker-handles.mjs" 0 CLEAN ap:worker-handles
run_merged "C5-limit-worker-pty"          limit stdout-pty  "$AD/worker-handles.mjs" 0 CLEAN ap:worker-handles
run_merged "attack-lazy1"                 merge null       "$KD/lazy1.mjs" 0 CLEAN -
run_merged "attack-lazy2"                 merge null       "$KD/lazy2.mjs" 0 CLEAN -
run_merged "attack-stdin-null"            merge null       "$KD/stdin.mjs" 0 CLEAN -
run_merged "attack-stdin-file"            merge stdin-file "$KD/stdin.mjs" 0 CLEAN -
run_merged "attack-stdin-pipe"            merge stdin-pipe "$KD/stdin.mjs" 0 CLEAN -
run_merged "attack-attr"                  merge null "$KD/attr.mjs"      1 DIRTY cp:attr "G changed btoa x1"
run_merged "C5-limit-unhandled"           limit null "$KD/unhandled.mjs" 0 CLEAN cp:unhandled
run_merged "C5-limit-setexit"             limit null "$KD/setexit.mjs"   0 CLEAN cp:setexit
# C5 landed (batch U2-C5): no longer todo rows; premises are lane-1 rows fspatch / exitcode
run_merged "C5-fspatch"                   merge null "$KD/fspatch.mjs"   1 DIRTY - "M node:fs.readFileSync [changed] x1"
run_merged "C5-exitcode-listener"         merge null "$KD/exitcode.mjs"  1 DIRTY - "L exit [added] x1"

# Teeth of the merged rows' own branches (no audit needed when the branch works):
# a failed premise fails the row before the audit (limit rows rest on it: a CLEAN with no premise proves nothing)
if want "merged-premise-teeth"; then
  LANE4=$((LANE4 + 1))
  merged_eval null "$AD/worker-handles.broken.mjs" 0 CLEAN ap:worker-handles.broken
  if [[ $ME_OK -eq 0 && "$ME_WHY" == "premise ap:worker-handles.broken failed"* ]]; then
    record_result "runner" "merged-premise-teeth" "PASS" "broken-twin limit row failed on its premise, no audit ($ME_WHY)"
  else
    record_result "runner" "merged-premise-teeth" "FAIL" "ok=$ME_OK why=$ME_WHY"
  fi
fi
# PTY unavailable -> the pty row FAILS (never skips); a script that gives no terminal -> the pty row FAILS
if want "pty-unavailable-fails"; then
  LANE4=$((LANE4 + 1))
  rc_pu=0; out_pu=$(IA_RP_SCRIPT_BIN=/nonexistent/ia-no-script "${PROBE_ENV[@]}" /bin/bash "$SCRIPT_DIR/run-probes.sh" --node "$NODE_BIN" --only C5-limit-worker-pty 2>&1) || rc_pu=$?
  if [[ $rc_pu -eq 1 && "$out_pu" == *"FAIL [limit   ] C5-limit-worker-pty"*"PTY unavailable: no /nonexistent/ia-no-script on PATH"* ]]; then
    record_result "runner" "pty-unavailable-fails" "PASS" "no script binary -> C5-limit-worker-pty FAIL, rc=1"
  else
    record_result "runner" "pty-unavailable-fails" "FAIL" "rc=$rc_pu out=$(printf '%s' "$out_pu" | tr '\n' '|' | cut -c1-240)"
  fi
fi
if want "pty-not-in-effect-fails"; then
  LANE4=$((LANE4 + 1))
  printf '%s\n' '#!/bin/bash' '# fake script(1): runs the command with NO terminal (BSD and util-linux argument forms)' \
    'if [ "$1" = "-q" ] && [ "$2" = "/dev/null" ]; then shift 2; exec "$@"; fi' \
    'if [ "$1" = "-qec" ]; then exec /bin/bash -c "$2"; fi' 'exit 64' > "$WORK/fake-script"
  chmod +x "$WORK/fake-script"
  rc_pn=0; out_pn=$(IA_RP_SCRIPT_BIN="$WORK/fake-script" "${PROBE_ENV[@]}" /bin/bash "$SCRIPT_DIR/run-probes.sh" --node "$NODE_BIN" --only C5-limit-worker-pty 2>&1) || rc_pn=$?
  if [[ $rc_pn -eq 1 && "$out_pn" == *"FAIL [limit   ] C5-limit-worker-pty"*"PTY not in effect"* ]]; then
    record_result "runner" "pty-not-in-effect-fails" "PASS" "no-terminal script -> C5-limit-worker-pty FAIL, rc=1"
  else
    record_result "runner" "pty-not-in-effect-fails" "FAIL" "rc=$rc_pn out=$(printf '%s' "$out_pn" | tr '\n' '|' | cut -c1-240)"
  fi
fi

# run-attacks.sh (the CI attack lane) exit code / TODO / XPASS teeth: a private copy (prototype + run-attacks.sh +
# lazy1.mjs) with a one-row ATTACK-EXPECT.tsv and its own re-pinned ATTACK-SHA.txt.
sha256f() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | awk '{print $1}'; }
atk_copy() { # dir expect_row
  local d="$1" f
  mkdir -p "$d/probes/attacks"
  cp "$PROTO" "$d/import-audit.prototype.sh"
  cp "$KD/run-attacks.sh" "$KD/lazy1.mjs" "$d/probes/attacks/"
  printf '%s\n' "$2" > "$d/probes/attacks/ATTACK-EXPECT.tsv"
  { echo "utc=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    for f in ATTACK-EXPECT.tsv run-attacks.sh lazy1.mjs; do printf '%s  %s\n' "$(sha256f "$d/probes/attacks/$f")" "$f"; done
  } > "$d/probes/attacks/ATTACK-SHA.txt"
}
run_atk_teeth() { # id want_rc row_suffix total_line expect_row
  local id="$1" wrc="$2" suf="$3" tot="$4" row="$5" d="$WORK/atk-$1" rc=0 out n last
  want "$id" || return 0
  LANE4=$((LANE4 + 1))
  atk_copy "$d" "$row"
  out=$("${PROBE_ENV[@]}" /bin/bash "$d/probes/attacks/run-attacks.sh" "$NODE_BIN" "$d/rows.log" 2>&1) || rc=$?
  n=$(awk -v s="$suf" 'index($0, "ROW lazy1 null ") == 1 && substr($0, length($0) - length(s) + 1) == s { c++ } END { print c + 0 }' "$d/rows.log" 2>/dev/null || echo 0)
  last=$(tail -n 1 "$d/rows.log" 2>/dev/null || true)
  if [[ $rc -eq $wrc && $n -eq 1 && "$last" == "$tot" ]]; then
    record_result "runner" "$id" "PASS" "run-attacks rc=$rc, 1 row ending [$suf], $last"
  else
    record_result "runner" "$id" "FAIL" "rc=$rc want=$wrc rows_ending=$n last=[$last] out=$(printf '%s' "$out" | tr '\n' '|' | cut -c1-160)"
  fi
}
TB=$'\t'
run_atk_teeth "R-attacks-mismatch-exit" 1 "-> MISMATCH" "TOTAL rows=1 pass=0 mismatch=1 todo=0 xpass=0" "lazy1${TB}null${TB}1${TB}-${TB}-"
run_atk_teeth "R-attacks-todo-red"      0 "-> TODO"     "TOTAL rows=1 pass=0 mismatch=0 todo=1 xpass=0" "lazy1${TB}null${TB}1${TB}-${TB}todo:IA"
run_atk_teeth "R-attacks-xpass"         1 "-> XPASS (todo row passed: finding)" "TOTAL rows=1 pass=0 mismatch=0 todo=0 xpass=1" "lazy1${TB}null${TB}0|1|2${TB}-${TB}todo:IA"
# an unknown tag is a runner failure (rc 2) before any audit, never a silently ruled row
if want "R-attacks-bad-tag"; then
  LANE4=$((LANE4 + 1))
  atk_copy "$WORK/atk-badtag" "lazy1${TB}null${TB}0${TB}-${TB}zzz"
  rc_bt=0; out_bt=$("${PROBE_ENV[@]}" /bin/bash "$WORK/atk-badtag/probes/attacks/run-attacks.sh" "$NODE_BIN" "$WORK/atk-badtag/rows.log" 2>&1) || rc_bt=$?
  n_bt=$(awk '/^ROW /' "$WORK/atk-badtag/rows.log" 2>/dev/null | wc -l | tr -d ' ')
  if [[ $rc_bt -eq 2 && "$out_bt" == *"RUNNER-FAIL: bad tag [zzz] for lazy1"* && "$n_bt" == "0" ]]; then
    record_result "runner" "R-attacks-bad-tag" "PASS" "run-attacks rc=2 on tag zzz, 0 ROW lines"
  else
    record_result "runner" "R-attacks-bad-tag" "FAIL" "rc=$rc_bt rows=$n_bt out=$(printf '%s' "$out_bt" | tr '\n' '|' | cut -c1-160)"
  fi
fi

# Q-IA-PREMCAP (a) (CASES rev 7 PC-cap-inner / PC-cap-outer): a hung premise FAILs with its own reason within its cap.
# pc-hang.mjs hangs 20 s, only inside a premise's `--inner` trace child (argv[2]); bounded, so a mutant that drops a
# cap still ends (with a different reason). The two reasons are distinct strings, so neither layer masks the other.
printf '%s\n' '// PC-cap-inner: hangs only in the --inner trace child of a premise (20 s, bounded)' \
  'if (process.argv[2] === "--inner") await new Promise((r) => setTimeout(r, 20000));' > "$WORK/pc-hang.mjs"
# PPID-1 leftovers of the PC rows: a hang node (its args name __hang_ or pc-hang.mjs) or a watchdog `sleep 13` / `sleep 3`
ppid1_pc() { ps -Ao ppid=,args= | awk '$1 == 1 && (index($0, "__hang_") > 0 || index($0, "pc-hang.mjs") > 0 || ($2 == "sleep" && ($3 == "13" || $3 == "3"))) { c++ } END { print c + 0 }'; }
# inner: the trace child of check-premises.mjs AND of assert/premises.mjs hangs; child cap 2 s, runner watchdog 13 s
if want "PC-cap-inner"; then
  LANE4=$((LANE4 + 1))
  premise_capped 13 "${PROBE_ENV[@]}" IA_PREM_CHILD_CAP_S=2 "$NODE_BIN" "$SCRIPT_DIR/check-premises.mjs" __hang_child "$WORK/pc-hang.mjs"
  pci_crc=$PC_RC; pci_cout=$(printf '%s' "$PC_OUT" | tr '\n' '|')
  premise_capped 13 "${PROBE_ENV[@]}" IA_PREM_CHILD_CAP_S=2 "$NODE_BIN" "$SCRIPT_DIR/assert/premises.mjs" __hang_child "$WORK/pc-hang.mjs"
  pci_arc=$PC_RC; pci_aout=$(printf '%s' "$PC_OUT" | tr '\n' '|')
  pci_left=$(ppid1_pc)
  if [[ $pci_crc -eq 1 && "$pci_cout" == *"PREMISE FAIL [__hang_child]: premise timed out after 2s (child cap)"* && "$pci_cout" != *"runner watchdog"* \
     && $pci_arc -eq 1 && "$pci_aout" == *"PREMISE: [__hang_child] premise timed out after 2s (child cap)"* && "$pci_aout" != *"runner watchdog"* \
     && $pci_left -eq 0 ]]; then
    record_result "runner" "PC-cap-inner" "PASS" "child cap 2s fired in both premise scripts (rc 1, child-cap reason), 0 PPID-1 leftovers"
  else
    record_result "runner" "PC-cap-inner" "FAIL" "cp rc=$pci_crc [$pci_cout] ap rc=$pci_arc [$pci_aout] ppid1_left=$pci_left"
  fi
fi
# outer: the premise SCRIPT hangs itself (__hang_self); run-probes' watchdog (3 s) and run-assert.sh's watchdog (3 s, a
# private copy with a one-row ASSERT-EXPECT.tsv `__hang_self`, re-pinned; its MODULE is absent, so the tool refuses at
# once and the copy's run ends rc 2 on its row count) must each kill it with the runner-watchdog reason.
if want "PC-cap-outer"; then
  LANE4=$((LANE4 + 1))
  premise_capped 3 "${PROBE_ENV[@]}" "$NODE_BIN" "$SCRIPT_DIR/check-premises.mjs" __hang_self "$SCRIPT_DIR/empty.mjs"
  pco_rc=$PC_RC; pco_out=$(printf '%s' "$PC_OUT" | tr '\n' '|')
  pco_d="$WORK/pc-assert"
  rm -rf "$pco_d"; mkdir -p "$pco_d/probes/assert"
  cp "$PROTO" "$pco_d/import-audit.prototype.sh"
  cp "$SCRIPT_DIR/assert/run-assert.sh" "$SCRIPT_DIR/assert/premises.mjs" "$pco_d/probes/assert/"
  printf '__hang_self\tfile\t0\tCLEAN\t-\tok\n' > "$pco_d/probes/assert/ASSERT-EXPECT.tsv"
  printf 'PC-cap-outer pin filler\n' > "$pco_d/probes/assert/pc-pin.txt"
  { echo "utc=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    for f in ASSERT-EXPECT.tsv premises.mjs run-assert.sh pc-pin.txt; do printf 'sha256 %s %s\n' "$(sha256f "$pco_d/probes/assert/$f")" "$f"; done
  } > "$pco_d/probes/assert/ASSERT-SHA.txt"
  pco_arc=0; pco_aout=$("${PROBE_ENV[@]}" IA_PREM_RUNNER_CAP_S=3 /bin/bash "$pco_d/probes/assert/run-assert.sh" "$NODE_BIN" "$pco_d/ra.log" 2>&1) || pco_arc=$?
  pco_n=$(awk '$0 == "  premise: __hang_self exit 124: premise timed out after 3s (runner watchdog)" { c++ } END { print c + 0 }' "$pco_d/ra.log" 2>/dev/null || echo 0)
  pco_left=$(ppid1_pc)
  if [[ $pco_rc -eq 124 && "$pco_out" == "premise timed out after 3s (runner watchdog)"* && "$pco_out" != *"(child cap)"* \
     && $pco_arc -eq 2 && $pco_n -eq 1 && $pco_left -eq 0 ]]; then
    record_result "runner" "PC-cap-outer" "PASS" "runner watchdogs (run-probes + run-assert, 3s) killed the hung premise (runner-watchdog reason), 0 PPID-1 leftovers"
  else
    record_result "runner" "PC-cap-outer" "FAIL" "run-probes rc=$pco_rc [$pco_out] run-assert rc=$pco_arc watchdog_lines=$pco_n ppid1_left=$pco_left log=[$(tr '\n' '|' < "$pco_d/ra.log" 2>/dev/null | cut -c1-240)] out=[$(printf '%s' "$pco_aout" | tr '\n' '|' | cut -c1-160)]"
  fi
fi

# ---------------------------------------------------------------------------------------------
# Final lane accounting: FAIL if ANY lane measured 0 cases or ANY assertion failed!
# With --only: FAIL unless exactly the one named row ran and passed.
# ---------------------------------------------------------------------------------------------
echo ""
echo "LANES lane0=$LANE0 lane1=$LANE1 lane2=$LANE2 lane3=$LANE3 lane4=$LANE4 total=$TOTAL pass=$PASS fail=$FAIL todo=$TODO${ONLY:+ only=$ONLY}"
if [[ -n "$ONLY" ]]; then
  if [[ $TOTAL -ne 1 || $FAIL -ne 0 || $PASS -ne 1 ]]; then
    echo "OVERALL FAIL"
    exit 1
  fi
  echo "OVERALL PASS"
  exit 0
fi
if ! lanes_ok "$LANE0" "$LANE1" "$LANE2" "$LANE3" "$LANE4" "$FAIL"; then
  echo "OVERALL FAIL"
  exit 1
fi
echo "OVERALL PASS"
exit 0
