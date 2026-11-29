#!/usr/bin/env bash
# run-all-nodes.sh -- runs R0-R4 across all 5 local Nodes, R5 real-code on v26.8.2, and R6 live cmp.
# Invoke under: node ~/.claude/hooks/quiet-lock.mjs run "lite-utils l12 full-r0-r6" -- .../run-all-nodes.sh

set -uo pipefail
unset NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS NODE
unset CDPATH
export LC_ALL=C

PROBES_DIR=$(cd "$(dirname "$0")" && pwd)
BC_DIR=$(cd "$PROBES_DIR/.." && pwd)
REPO_DIR=$(cd "$BC_DIR/../.." && pwd)
LOGS_DIR="$BC_DIR/logs"
mkdir -p "$LOGS_DIR"

ANY_FAIL=0

NODES=(
  "v22.23.5:$REPO_DIR/.handoff/nodes/v22.23.5/x/node-v22.23.5-darwin-arm64/bin/node"
  "v24.22.3:$REPO_DIR/.handoff/nodes/v24.22.3/x/node-v24.22.3-darwin-arm64/bin/node"
  "v26.3.1:/usr/local/bin/node"
  "v26.8.2:/opt/homebrew/bin/node"
  "v27.0.0-alpha.0.1.0:$REPO_DIR/.handoff/nodes/v27.0.0-alpha.0.1.0/x/node-v27.0.0-alpha.0.1.0-darwin-arm64/bin/node"
)

for entry in "${NODES[@]}"; do
  tag="${entry%%:*}"
  bin="${entry#*:}"
  log="$LOGS_DIR/R0-R4-${tag}.log"
  rc=0
  "$PROBES_DIR/run-probes.sh" --rung all --node "$bin" >"$log" 2>&1 || rc=$?
  summary=$(tail -n 1 "$log")
  printf 'R0-R4 %-22s rc=%d  %s  (%s)\n' "$tag" "$rc" "$summary" "$log"
  [[ $rc -eq 0 ]] || ANY_FAIL=1
done

# R5 real-code on Node v26.8.2
r5log="$LOGS_DIR/R5-realcode-v26.8.2.log"
rc=0
"$PROBES_DIR/r5-run-realcode.sh" --node /opt/homebrew/bin/node >"$r5log" 2>&1 || rc=$?
printf 'R5    %-22s rc=%d  %s  (%s)\n' "v26.8.2" "$rc" "$(tail -n 1 "$r5log")" "$r5log"
[[ $rc -eq 0 ]] || ANY_FAIL=1

# R6 live S-6 shipped bytecode-budget.sh cmp check on driver.mjs (private kept TMPDIR)
r6dir=$(mktemp -d "/tmp/lite-utils-l12-r6-live.XXXXXX")
r6log="$LOGS_DIR/R6-s6-live-cmp.log"
rc1=0; rc2=0; cmp_ok=0
( cd "$r6dir" && TMPDIR="$r6dir" "$REPO_DIR/bytecode-budget.sh" --max add=6,mid=211 --node /opt/homebrew/bin/node --node-version v26.8.2 "$REPO_DIR/test/fixtures/bytecode-budget/node-26.8.2/driver.mjs" ) >"$r6dir/run1.out" 2>&1 || rc1=$?
( cd "$r6dir" && TMPDIR="$r6dir" "$REPO_DIR/bytecode-budget.sh" --max add=6,mid=211 --node /opt/homebrew/bin/node --node-version v26.8.2 "$REPO_DIR/test/fixtures/bytecode-budget/node-26.8.2/driver.mjs" ) >"$r6dir/run2.out" 2>&1 || rc2=$?
if [[ $rc1 -eq 0 && $rc2 -eq 0 ]] && cmp -s "$r6dir/run1.out" "$r6dir/run2.out"; then
  cmp_ok=1
else
  ANY_FAIL=1
fi
{
  echo "# R6 live shipped bytecode-budget.sh S-6 driver.mjs cmp check"
  echo "# UTC: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "# HOST: $(uname -sm)"
  echo "# LOAD1: $(sysctl -n vm.loadavg 2>/dev/null | awk '{print $2}')"
  echo "# NODE: /opt/homebrew/bin/node (node v$(/opt/homebrew/bin/node -p process.versions.node), V8 $(/opt/homebrew/bin/node -p process.versions.v8))"
  echo "# WORKDIR: $r6dir (KEPT)"
  echo "# RUN1_RC: $rc1  RUN2_RC: $rc2  CMP_IDENTICAL: $([[ $cmp_ok -eq 1 ]] && echo PASS || echo FAIL)"
  cat "$r6dir/run1.out"
} >"$r6log"
printf 'R6    %-22s rc1=%d rc2=%d cmp=%s  (%s)\n' "s6-live-cmp" "$rc1" "$rc2" "$([[ $cmp_ok -eq 1 ]] && echo PASS || echo FAIL)" "$r6log"

exit "$ANY_FAIL"
