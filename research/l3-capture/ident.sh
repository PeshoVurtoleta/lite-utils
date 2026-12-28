#!/bin/bash
# ident.sh <exact|latest> <version or major> -- writes $OUT/node.tsv (key TAB value) and fails unless this host is linux / x64 / x86_64,
# the node is the one the leg asked for, and every file of SHA256SUMS (repo-relative: this directory, the two root scripts, the fixtures) has its sha.
# Reads CAP_NODE. The reader checks node.tsv again (Y0).
set -u
export LC_ALL=C
: "${OUT:?OUT unset}" "${CAP_NODE:?CAP_NODE unset}"
P="$(cd "$(dirname "$0")" && pwd -P)"; R="$(cd "$P/../.." && pwd -P)"; kind="$1"; want="$2"; bad=0
info="$("$CAP_NODE" -p '[process.version, process.versions.v8, process.platform, process.arch].join("\t")' </dev/null)" || info=""
IFS="$(printf '\t')" read -r v v8 plat arch <<X2
$info
X2
if command -v sha256sum >/dev/null 2>&1; then sum="sha256sum"; else sum="shasum -a 256"; fi
probes=ok; ( cd "$R" && $sum -c "$P/SHA256SUMS" ) > "$OUT/probes-sha.txt" 2>&1 || probes=BAD
{ printf 'kind\t%s\nwant\t%s\n' "$kind" "$want"
  printf 'version\t%s\nv8\t%s\nplatform\t%s\narch\t%s\n' "${v:-}" "${v8:-}" "${plat:-}" "${arch:-}"
  printf 'uname_s\t%s\nuname_m\t%s\nprobes\t%s\n' "$(uname -s)" "$(uname -m)" "$probes"; } > "$OUT/node.tsv"
cat "$OUT/node.tsv"
case "$kind" in
  exact)  [ "${v:-}" = "v$want" ] || { echo "FAIL: setup-node resolved ${v:-nothing}, want v$want"; bad=1; } ;;
  latest) case "${v:-}" in "v$want."*) ;; *) echo "FAIL: setup-node resolved ${v:-nothing}, want v$want.x"; bad=1 ;; esac ;;
  *) echo "FAIL: kind $kind"; bad=1 ;;
esac
[ "${plat:-}/${arch:-}/$(uname -m)" = linux/x64/x86_64 ] || { echo "FAIL: ${plat:-}/${arch:-}/$(uname -m), want linux/x64/x86_64"; bad=1; }
[ "$probes" = ok ] || { echo "FAIL: a file differs from SHA256SUMS (probes-sha.txt)"; bad=1; }
exit "$bad"
