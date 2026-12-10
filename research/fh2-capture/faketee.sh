#!/bin/bash
# r-fh2c must-fire reader control (INTAKE 4.2 TEEFAKE): a corrupting stand-in for `tee FILE`. It copies stdin to FILE
# and stdout like tee, but drops the LAST GC line before the first "@@LITE-MARK gcn" and inserts a copy of the GC line
# before it right after the marker: the CI b100 shape (7th fence line lost, 6th replayed after gcn). With fewer than two
# GC lines before the marker (or no marker) it copies unchanged. coarse.py's _fake() is its independent python twin.
set -u
f=${1:?usage: faketee.sh FILE}
exec awk -v f="$f" '
{ L[NR] = $0 }
END {
  m = 0
  for (i = 1; i <= NR; i++) if (L[i] == "@@LITE-MARK gcn") { m = i; break }
  j = 0; p = 0
  if (m) for (i = m - 1; i >= 1; i--) if (L[i] ~ /^\[[0-9]+:0x/) { if (!j) j = i; else { p = i; break } }
  for (i = 1; i <= NR; i++) {
    if (p && i == j) continue
    print L[i] > f; print L[i]
    if (p && i == m) { print L[p] > f; print L[p] }
  }
}'
