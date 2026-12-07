#!/usr/bin/env bash
# suite-run.sh (research lead L6) -- run the LiteUtils scripts over every driver pair of a package and store each
# report as that package's baseline; on the next run, show what moved. A runner, not a tool: it decides nothing.
#
#   suite-run.sh [--tools DIR] [--baseline DIR] PKG_DIR
#   Pairs: PKG_DIR/bench/lite/<name>/before.mjs + after.mjs + lite.conf, where lite.conf holds lines
#     scripts=deopt-diff,ic-diff,...   (file names under --tools, default: the directory of this script's parent)
#     fn=add,get                        (--fn LIST; a script without --fn, e.g. allocation-diff, ignores it)
#     ctor=Foo                          (--ctor LIST for heap-count-diff)
#     flags=--allow-natives-syntax      (--v8-flags STR; may be empty)
#   For each pair and script: `<script> [--fn fn] [--ctor ctor] [--v8-flags flags] --out <baseline>/<name>/<script>.new
#   before.mjs after.mjs`; the report's REPORTED lines (every line but the head's node / paths / out lines) are
#   stored as <baseline>/<name>/<script>.txt; when a previous .txt exists, the diff is printed before it is replaced
#   (the previous copy stays as <script>.prev.txt). One line per run: `<name> <script>: VERDICT <v> (exit <rc>)[, baseline
#   changed]`. Exit: 1 when any run exited 1, 2 when any exited 2 (or no pair was found), else 0.
set -euo pipefail; unset CDPATH; export LC_ALL=C
die() { printf 'suite-run: %s\n' "$*" >&2; exit 2; }
TOOLS=$(cd "$(dirname "$0")/.." && pwd); BASE=""; PKG=""
while [[ $# -gt 0 ]]; do case "$1" in
  --tools) TOOLS="$2"; shift 2 ;; --baseline) BASE="$2"; shift 2 ;;
  -h|--help) sed -n '2,/^set -euo/{/^set -euo/d;s/^# \{0,1\}//;p;}' "$0"; exit 2 ;;
  -*) die "unknown option $1" ;; *) [[ -z "$PKG" ]] || die "one PKG_DIR"; PKG="$1"; shift ;;
esac; done
[[ -n "$PKG" && -d "$PKG" ]] || die "PKG_DIR must be a directory"
PKG=$(cd "$PKG" && pwd); BASE="${BASE:-$PKG/baseline}"; mkdir -p "$BASE"
worst=0; found=0
for pair in "$PKG"/bench/lite/*/; do
  [[ -d "$pair" && -f "$pair/before.mjs" && -f "$pair/after.mjs" && -f "$pair/lite.conf" ]] || continue
  found=1; name=$(basename "$pair"); scripts=""; fn=""; ctor=""; flags=""
  while IFS='=' read -r k v; do case "$k" in scripts) scripts="$v" ;; fn) fn="$v" ;; ctor) ctor="$v" ;; flags) flags="$v" ;; esac; done <"$pair/lite.conf"
  [[ -n "$scripts" ]] || { echo "$name: lite.conf has no scripts= line"; worst=2; continue; }
  IFS=, read -r -a SC <<<"$scripts"
  for sc in "${SC[@]}"; do
    tool="$TOOLS/$sc.sh"; [[ -f "$tool" ]] || tool="$TOOLS/research/$sc.sh"
    [[ -f "$tool" ]] || { echo "$name $sc: no $sc.sh under $TOOLS"; worst=2; continue; }
    out="$BASE/$name/$sc.new"; rm -rf "$out"; mkdir -p "$BASE/$name"
    args=(); case "$sc" in heap-count-diff) [[ -z "$ctor" ]] || args+=(--ctor "$ctor") ;; allocation-diff) ;; *) [[ -z "$fn" ]] || args+=(--fn "$fn") ;; esac
    [[ -z "$flags" ]] || args+=(--v8-flags "$flags")
    rc=0; bash "$tool" "${args[@]}" --out "$out" "$pair/before.mjs" "$pair/after.mjs" >"$BASE/$name/$sc.log" 2>&1 || rc=$?
    v=$(sed -n 's/^VERDICT //p' "$BASE/$name/$sc.log" | tail -1); [[ -n "$v" ]] || v=NO-VERDICT
    grep -v -E '^(inlining-budget-diff|bytecode-budget|deopt-diff|allocation-diff|ic-diff|shape-diff|code-size-diff|heap-count-diff|import-audit)  node |^(before|after|driver|out|module) |^mode ' "$BASE/$name/$sc.log" >"$BASE/$name/$sc.txt.new" || true
    changed=""
    if [[ -f "$BASE/$name/$sc.txt" ]]; then
      if ! cmp -s "$BASE/$name/$sc.txt" "$BASE/$name/$sc.txt.new"; then changed=", baseline changed"; mv -f "$BASE/$name/$sc.txt" "$BASE/$name/$sc.prev.txt"; diff "$BASE/$name/$sc.prev.txt" "$BASE/$name/$sc.txt.new" | sed 's/^/    /' || true; fi
    fi
    mv -f "$BASE/$name/$sc.txt.new" "$BASE/$name/$sc.txt"; rm -rf "$out"
    echo "$name $sc: VERDICT $v (exit $rc)$changed"
    [[ $rc -le $worst ]] || worst=$rc
  done
done
[[ $found == 1 ]] || die "no pair under $PKG/bench/lite/<name>/ (before.mjs, after.mjs, lite.conf)"
exit "$worst"
