#!/usr/bin/env bash
# r5-run-realcode.sh -- R5 real-code verification runner for ROADMAP Lead L12
# Reads sibling repos ONLY via `git -C <pkg> show <sha>:<file>` into a private KEPT mktemp -d
# outside the repo. Never copies third-party code into LiteUtils.
# IMPORTANT: Invoke under:
#   node ~/.claude/hooks/quiet-lock.mjs run "lite-utils l12 r5" -- ./research/bytecode-context/probes/r5-run-realcode.sh --node /opt/homebrew/bin/node

set -euo pipefail
unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS NODE
unset CDPATH
export LC_ALL=C

PROBES_DIR=$(cd "$(dirname "$0")" && pwd)
BC_DIR=$(cd "$PROBES_DIR/.." && pwd)
REPO_DIR=$(cd "$BC_DIR/../.." && pwd)
SUITE_DIR=$(cd "$REPO_DIR/.." && pwd)
PROTO="$BC_DIR/bytecode-context.prototype.sh"
SHIPPED="$REPO_DIR/bytecode-budget.sh"

die() { printf 'error: %s\n' "$*" >&2; exit 2; }
say() { printf '%s\n' "$*"; }

NODE_BIN="/opt/homebrew/bin/node"
WORKDIR=""
AWK_BIN="/usr/bin/awk"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --node) [[ $# -ge 2 ]] || die "--node requires a value"; NODE_BIN="$2"; shift 2 ;;
    --workdir) [[ $# -ge 2 ]] || die "--workdir requires a value"; WORKDIR="$2"; shift 2 ;;
    --awk) [[ $# -ge 2 ]] || die "--awk requires a value"; AWK_BIN="$2"; shift 2 ;;
    *) die "unknown argument: $1" ;;
  esac
done

[[ -x "$NODE_BIN" ]] || die "--node '$NODE_BIN' is not executable"

if [[ -z "$WORKDIR" ]]; then
  WORKDIR=$(mktemp -d "/tmp/lite-utils-l12-r5.XXXXXX")
else
  mkdir -p "$WORKDIR"
fi
case "$WORKDIR" in
  "$REPO_DIR"|"$REPO_DIR"/*) die "--workdir must be OUTSIDE the repo" ;;
esac
export TMPDIR="$WORKDIR"

PASS=0
FAIL=0
assert_eq() {
  local label="$1" got="$2" exp="$3"
  if [[ "$got" == "$exp" ]]; then say "PASS  $label (got=$got)"; PASS=$((PASS + 1))
  else say "FAIL  $label (got=$got expected=$exp)"; FAIL=$((FAIL + 1)); fi
}
assert_contains() {
  local label="$1" hay="$2" needle="$3"
  if [[ "$hay" == *"$needle"* ]]; then say "PASS  $label (contains '$needle')"; PASS=$((PASS + 1))
  else say "FAIL  $label (missing '$needle')"; FAIL=$((FAIL + 1)); fi
}

utc=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
host=$(uname -sm)
load1=$(sysctl -n vm.loadavg 2>/dev/null | "$AWK_BIN" '{print $2}' || echo "?")
nver=$("$NODE_BIN" -p "process.versions.node")
v8ver=$("$NODE_BIN" -p "process.versions.v8")
expect_sha=$(shasum -a 256 "$BC_DIR/logs/R5-realcode-expect.tsv" | "$AWK_BIN" '{print $1}')

say "=== R5 PROVENANCE ==="
say "UTC        $utc"
say "HOST       $host"
say "LOAD1      $load1"
say "WORKDIR    $WORKDIR (KEPT)"
say "NODE       $NODE_BIN (node v$nver, V8 $v8ver)"
say "EXPECT_SHA $expect_sha (research/bytecode-context/logs/R5-realcode-expect.tsv)"
say "====================="

# ---------------------------------------------------------------------------------------------
# Extract read-only blobs via git -C <pkg> show <sha>:<file> into private WORKDIR
# ---------------------------------------------------------------------------------------------
mkdir -p "$WORKDIR/sig-before" "$WORKDIR/sig-after" "$WORKDIR/sig-r0a" \
         "$WORKDIR/lln-before" "$WORKDIR/lln-after" \
         "$WORKDIR/arena-before" "$WORKDIR/arena-after"

printf '{"type":"module"}\n' >"$WORKDIR/package.json"

git -C "$SUITE_DIR/LiteSignal" show 645f4b6:Signal.js >"$WORKDIR/sig-before/Signal.js"
git -C "$SUITE_DIR/LiteSignal" show 645f4b6:Watch.js >"$WORKDIR/sig-before/Watch.js"
git -C "$SUITE_DIR/LiteSignal" show fa1bae4:Signal.js >"$WORKDIR/sig-after/Signal.js"
git -C "$SUITE_DIR/LiteSignal" show fa1bae4:Watch.js >"$WORKDIR/sig-after/Watch.js"
cp "$WORKDIR/sig-before/Signal.js" "$WORKDIR/sig-r0a/Signal.js"
cp "$WORKDIR/sig-before/Watch.js" "$WORKDIR/sig-r0a/Watch.js"

# Apply minimal #81(e) R0a edit in private copy of 645f4b6:Signal.js ONLY
"$NODE_BIN" -e '
import fs from "node:fs";
const p = process.argv[1];
let s = fs.readFileSync(p, "utf8");
const target = "                    const node = currentQueue[i];\n                    try {";
const repl   = "                    const node = currentQueue[i];\n                    const g = node.gen;\n                    try {";
const cTarget = "if (node.evalVersion !== 0) node.flags &= ~FLAG_QUEUED;";
const cRepl   = "if (node.gen === g && node.evalVersion !== 0) node.flags &= ~FLAG_QUEUED;";
if (!s.includes(target) || !s.includes(cTarget)) {
  console.error("R0a patch target not found"); process.exit(2);
}
s = s.replace(target, repl).replace(cTarget, cRepl);
fs.writeFileSync(p, s, "utf8");
' "$WORKDIR/sig-r0a/Signal.js"

# LiteSignal driver exercising createRegistry, executeEffect, pullComputed, peekComputed, flushEffects, effectTail
for d in "$WORKDIR/sig-before" "$WORKDIR/sig-after" "$WORKDIR/sig-r0a"; do
  cat >"$d/driver.mjs" <<'EOF'
import { createRegistry } from "./Signal.js";
const reg = createRegistry();
const a = reg.signal(1);
const c = reg.computed(() => a() + 1);
const cb = reg.computedBox(() => a() + 2);
let out = 0;
const stop = reg.effect(() => { out += c(); });
a.set(2);
out += cb.get() + c.peek();
stop();
if (out === -999999999) console.log("unreachable");
EOF
done

# LiteLogLogN (B2: 0a690bac -> 52dae445)
git -C "$SUITE_DIR/LiteLogLogN" show 0a690bac871e108f9387ad0f69d9ed25fe29938c:LogLogN.js >"$WORKDIR/lln-before/LogLogN.js"
git -C "$SUITE_DIR/LiteLogLogN" show 52dae4459a853b8a743e635c5e54855b53c673fc:LogLogN.js >"$WORKDIR/lln-after/LogLogN.js"
for d in "$WORKDIR/lln-before" "$WORKDIR/lln-after"; do
  cat >"$d/driver.mjs" <<'EOF'
import { RoaringSet } from "./LogLogN.js";
const s = new RoaringSet(1 << 20);
for (let i = 0; i < 6000; i++) s.add(i * 3);
let acc = 0;
acc += s.has(9) ? 1 : 0;
acc += s.min() + s.max();
acc += s.successor(10) + s.predecessor(500);
s.delete(9);
if (acc === -999999999) console.log("unreachable");
EOF
done

# LiteArena (B3: fe8d7d53 -> 84fa705f)
git -C "$SUITE_DIR/LiteArena" show fe8d7d534bc731991f8d9fb4829752fbfa576608:Arena.js >"$WORKDIR/arena-before/Arena.js"
git -C "$SUITE_DIR/LiteArena" show 84fa705f8251750fa246b5bf2059587a075cbbb5:Arena.js >"$WORKDIR/arena-after/Arena.js"
for d in "$WORKDIR/arena-before" "$WORKDIR/arena-after"; do
  cat >"$d/driver.mjs" <<'EOF'
import { Arena } from "./Arena.js";
const a = new Arena(64);
a.registerFlags();
const c1 = a.registerComponent({});
const c2 = a.registerComponent({});
const e1 = a.spawn();
const e2 = a.spawn();
c1.add(e1); c2.add(e1);
c1.add(e2); c2.add(e2);
a.setFlags(e1, 3);
const hf = a.hasFlags(e1, 1);
a.clearFlags(e1, 1);
const al = a.isAlive(e1);
const j = a.joinN([c1, c2]);
a.despawn(e2);
if (hf && al && j.count === -999) console.log("unreachable");
EOF
done

# ---------------------------------------------------------------------------------------------
# R5.1 LiteSignal F-b224-1 (645f4b6 vs fa1bae4)
# ---------------------------------------------------------------------------------------------
say ""
say "--- R5.1a: LiteSignal F-b224-1 createRegistry (expect DIFF ctx 118->123) ---"
rc=0; out=$( ( cd "$WORKDIR" && "$PROTO" --awk "$AWK_BIN" --node "$NODE_BIN" --runs 2 \
  --fn "createRegistry" --diff "$WORKDIR/sig-before/driver.mjs" "$WORKDIR/sig-after/driver.mjs" ) 2>&1 ) || rc=$?
say "$out"
assert_eq "R5.1a/exit1" "$rc" "1"
assert_contains "R5.1a/ctx-118-to-123" "$out" "ctx(118->123)"

say ""
say "--- R5.1b: LiteSignal F-b224-1 untouched hot fns (expect SAME) ---"
rc=0; out=$( ( cd "$WORKDIR" && "$PROTO" --awk "$AWK_BIN" --node "$NODE_BIN" --runs 2 \
  --fn "executeEffect,pullComputed,peekComputed" --diff "$WORKDIR/sig-before/driver.mjs" "$WORKDIR/sig-after/driver.mjs" ) 2>&1 ) || rc=$?
say "$out"
assert_eq "R5.1b/exit0" "$rc" "0"
assert_contains "R5.1b/SAME" "$out" "VERDICT SAME"

say ""
say "--- R5.1c: LiteSignal F-b224-1 flushEffects,effectTail (expect DIFF len, reg stays 15) ---"
rc=0; out=$( ( cd "$WORKDIR" && "$PROTO" --awk "$AWK_BIN" --node "$NODE_BIN" --runs 2 \
  --fn "flushEffects,effectTail" --diff "$WORKDIR/sig-before/driver.mjs" "$WORKDIR/sig-after/driver.mjs" ) 2>&1 ) || rc=$?
say "$out"
assert_eq "R5.1c/exit1" "$rc" "1"
assert_contains "R5.1c/flushEffects-len-442-to-456" "$out" "len(442->456)"
assert_contains "R5.1c/effectTail-len-25-to-46" "$out" "len(25->46)"

# Cross-check against LiteSignal's bcdiff2.mjs in private WORKDIR (invoking private copy, no code copied to LiteUtils)
say ""
say "--- R5.1d: Cross-check against private copy of LiteSignal bcdiff2.mjs ---"
mkdir -p "$WORKDIR/bcdiff-xcheck"
cp "$SUITE_DIR/LiteSignal/.handoff/research/createScope/bc-driver.mjs" "$WORKDIR/bcdiff-xcheck/bc-driver.mjs"
sed "s|/Users/zakkster/Work/Portfolio/LiteLibrariesSuite/LiteSignal/Signal.js|$WORKDIR/sig-before/Signal.js|" \
  "$SUITE_DIR/LiteSignal/.handoff/research/createScope/bcdiff2.mjs" >"$WORKDIR/bcdiff-xcheck/bcdiff2.mjs"
rc=0; out=$( ( cd "$WORKDIR" && "$NODE_BIN" "$WORKDIR/bcdiff-xcheck/bcdiff2.mjs" "$WORKDIR/sig-after/Signal.js" ) 2>&1 ) || rc=$?
say "bcdiff2 (rc=$rc): $out"
assert_eq "R5.1d/bcdiff2-exit0" "$rc" "0"
assert_contains "R5.1d/bcdiff2-sees-createRegistry" "$out" "createRegistry"
assert_contains "R5.1d/bcdiff2-sees-unpinOwn" "$out" "unpinOwn"

# ---------------------------------------------------------------------------------------------
# R5.2 LiteSignal #81(e) Register count bump (named local r15->r16 inside 18->19 frame, +28 B)
# ---------------------------------------------------------------------------------------------
say ""
say "--- R5.2: LiteSignal #81(e) flushEffects R0a reg(18->19) + named-local r15->r16 (+28 B) ---"
rc=0; out=$( ( cd "$WORKDIR" && "$PROTO" --awk "$AWK_BIN" --node "$NODE_BIN" --runs 2 \
  --out "$WORKDIR/r5-2-out" \
  --fn "flushEffects" --diff "$WORKDIR/sig-before/driver.mjs" "$WORKDIR/sig-r0a/driver.mjs" ) 2>&1 ) || rc=$?
say "$out"
# Count wide 2-byte Star r16+ instructions before vs after R0a to prove the #81(e) short-star cliff
star_b=$(grep -c ' Star r1[6-9]' "$WORKDIR/r5-2-out/raw/before/flushEffects.1.txt" || true)
star_a=$(grep -c ' Star r1[6-9]' "$WORKDIR/r5-2-out/raw/after/flushEffects.1.txt" || true)
say "  #81(e) wide Star r16+ count in flushEffects: before=$star_b after=$star_a"
assert_eq "R5.2/exit1" "$rc" "1"
assert_contains "R5.2/reg-18-to-19" "$out" "reg(18->19)"
assert_contains "R5.2/len-442-to-470" "$out" "len(442->470)"
if (( star_a > star_b )); then
  say "PASS  R5.2/wide-star-r16-rises (before=$star_b after=$star_a)"
  PASS=$((PASS + 1))
else
  say "FAIL  R5.2/wide-star-r16-rises (before=$star_b after=$star_a)"
  FAIL=$((FAIL + 1))
fi

# ---------------------------------------------------------------------------------------------
# R5.3 b70 known-SAME pair 1: LiteLogLogN (CASES.tsv B2)
# ---------------------------------------------------------------------------------------------
say ""
say "--- R5.3a: LiteLogLogN B2 untouched hot fns (expect SAME) ---"
rc=0; out=$( ( cd "$WORKDIR" && "$PROTO" --awk "$AWK_BIN" --node "$NODE_BIN" --runs 2 \
  --fn "has,add,delete,min,max" --diff "$WORKDIR/lln-before/driver.mjs" "$WORKDIR/lln-after/driver.mjs" ) 2>&1 ) || rc=$?
say "$out"
assert_eq "R5.3a/exit0" "$rc" "0"
assert_contains "R5.3a/SAME" "$out" "VERDICT SAME"

say ""
say "--- R5.3b: LiteLogLogN B2 logic-only edits outside context (_bmpNextGEQ,_bmpPrevLEQ) ---"
rc=0; out=$( ( cd "$WORKDIR" && "$PROTO" --awk "$AWK_BIN" --node "$NODE_BIN" --runs 2 \
  --fn "_bmpNextGEQ,_bmpPrevLEQ" --diff "$WORKDIR/lln-before/driver.mjs" "$WORKDIR/lln-after/driver.mjs" ) 2>&1 ) || rc=$?
say "$out"
assert_eq "R5.3b/exit1" "$rc" "1"
assert_contains "R5.3b/bmpNextGEQ-len" "$out" "len(411->363)"
assert_contains "R5.3b/bmpPrevLEQ-len" "$out" "len(373->332)"

# ---------------------------------------------------------------------------------------------
# R5.4 b70 known-SAME pair 2: LiteArena (CASES.tsv B3)
# ---------------------------------------------------------------------------------------------
say ""
say "--- R5.4a: LiteArena B3 untouched plain hot fns (expect SAME) ---"
rc=0; out=$( ( cd "$WORKDIR" && "$PROTO" --awk "$AWK_BIN" --node "$NODE_BIN" --runs 2 \
  --fn "despawn,isAlive,spawn,setFlags,hasFlags,clearFlags" --diff "$WORKDIR/arena-before/driver.mjs" "$WORKDIR/arena-after/driver.mjs" ) 2>&1 ) || rc=$?
say "$out"
assert_eq "R5.4a/exit0" "$rc" "0"
assert_contains "R5.4a/SAME" "$out" "VERDICT SAME"

say ""
say "--- R5.4b: LiteArena B3 joinN edit outside context (expect DIFF len only) ---"
rc=0; out=$( ( cd "$WORKDIR" && "$PROTO" --awk "$AWK_BIN" --node "$NODE_BIN" --runs 2 \
  --fn "joinN" --diff "$WORKDIR/arena-before/driver.mjs" "$WORKDIR/arena-after/driver.mjs" ) 2>&1 ) || rc=$?
say "$out"
assert_eq "R5.4b/exit1" "$rc" "1"
assert_contains "R5.4b/joinN-len" "$out" "len(420->435)"

say ""
say "R5 SUMMARY: pass=$PASS fail=$FAIL"
[[ $FAIL -eq 0 ]]
