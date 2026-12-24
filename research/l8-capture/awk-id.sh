#!/bin/bash
# awk-id.sh <awkbin> -- the first identity line that says mawk / GNU Awk / awk version; else "UNKNOWN" and rc 1.
export LC_ALL=C
for a in "--version" "-W version" "-V"; do
  l="$("$1" $a </dev/null 2>&1 | head -n 1)"
  case "$l" in "mawk "*|"GNU Awk "*|"awk version "*) echo "$l"; exit 0 ;; esac
done
echo UNKNOWN; exit 1
