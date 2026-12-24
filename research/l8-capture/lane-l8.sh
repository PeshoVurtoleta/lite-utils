#!/bin/bash
# lane-l8.sh <lane name> <awkbin> -- L8 G4: reads every stored run of plan.tsv with ONE awk binary (passed as an argument, no PATH shim).
# Env: OUT. Writes $OUT/lane-<name>.id (the awk's identity line) and $OUT/lane-<name>.tsv (records of lane-rec.awk, sorted per run).
# A run that cannot be read gives an ERR record, never a missing row. rc 0 = every run was read, 1 = an ERR record exists, 3 = refused.
set -u
export LC_ALL=C
: "${OUT:?OUT unset}"
P="$(cd "$(dirname "$0")" && pwd -P)"; name="$1"; A="$2"
out="$OUT/lane-$name.tsv"
[ -x "$A" ] || { echo "refused: no awk at $A"; echo ABSENT > "$OUT/lane-$name.id"; exit 3; }
bash "$P/awk-id.sh" "$A" > "$OUT/lane-$name.id" || true
W="$(mktemp -d "${TMPDIR:-/tmp}/lane.XXXXXX")" || exit 3
: > "$out"; n=0; err=0
while IFS="$(printf '\t')" read -r id group cell drv len <&3; do
  rm -f "$W"/*; bad=""
  gzip -dc "$OUT/raw/$id.stdout.gz" > "$W/s" 2>/dev/null || bad="$bad stdout"
  gzip -dc "$OUT/raw/$id.log.gz" > "$W/l" 2>/dev/null || bad="$bad log"
  if [ -z "$bad" ]; then
    "$A" -f "$P/ir-key-ruled.awk" "$W/s" > "$W/k" 2>/dev/null || bad="$bad key"
    "$A" -f "$P/ir-key-stub.awk" "$W/s" > "$W/t" 2>/dev/null || bad="$bad stubkey"
    "$A" -f "$P/ir-extract.awk" "$W/s" > "$W/e" 2>/dev/null || bad="$bad oldkey"
    "$A" -f "$P/forge-count.awk" "$W/l" > "$W/f" 2>/dev/null || bad="$bad forge"
  fi
  if [ -z "$bad" ]; then
    "$A" -v id="$id" -f "$P/lane-rec.awk" sect=s "$W/s" sect=k "$W/k" sect=t "$W/t" sect=e "$W/e" sect=f "$W/f" > "$W/r" 2>/dev/null || bad="$bad records"
  fi
  if [ -z "$bad" ]; then sort "$W/r" >> "$out"; else printf 'ERR\t%s\t%s\n' "$id" "${bad# }" >> "$out"; err=$((err + 1)); fi
  n=$((n + 1))
done 3< "$P/plan.tsv"
rm -rf "$W"
echo "lane $name ($(cat "$OUT/lane-$name.id")): $n run(s) read, $err unreadable"
[ "$err" = 0 ]
