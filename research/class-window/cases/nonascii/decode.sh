#!/usr/bin/env bash
# Shared ASCII-escaped -> raw-bytes decoder for research/class-window/cases/nonascii/ (Q-CW2-NONASCII (a)).
# Pure bash 3.2 + POSIX awk under LC_ALL=C (zero python, zero gawk-only extensions, path-relative).
#
# Usage:
#   decode.sh <esc_file> <out_file> [expected_sha256]
#   decode.sh --materialize <case_dir> <dest_dir> [sha256_file]
#
# Escape format:
#   \\    -> literal backslash (0x5c)
#   \xHH  -> single raw byte 0xHH (0x01..0xff; \x00 refused fail-closed)
set -euo pipefail
export LC_ALL=C

DIR=$(cd -- "$(dirname -- "$0")" && pwd)
AWK_BIN="${AWK:-awk}"

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum -- "$1" | "$AWK_BIN" '{print $1}'
  else
    shasum -a 256 -- "$1" | "$AWK_BIN" '{print $1}'
  fi
}

decode_one() {
  local src="$1" dst="$2" want="${3:-}"
  [[ -f "$src" && -r "$src" ]] || { printf 'decode.sh: unreadable source: %s\n' "$src" >&2; exit 2; }
  "$AWK_BIN" '
    BEGIN {
      h = "0123456789abcdef"
      for (i = 0; i < 16; i++) {
        HEX[substr(h, i + 1, 1)] = i
        HEX[toupper(substr(h, i + 1, 1))] = i
      }
    }
    {
      s = $0; n = length(s); i = 1
      while (i <= n) {
        c = substr(s, i, 1)
        if (c != "\\") { printf "%s", c; i++; continue }
        if (i == n) { print "decode.sh: dangling backslash at line " NR > "/dev/stderr"; exit 2 }
        nx = substr(s, i + 1, 1)
        if (nx == "\\") { printf "\\"; i += 2; continue }
        if (nx == "x" && i + 3 <= n) {
          a = substr(s, i + 2, 1); b = substr(s, i + 3, 1)
          if (!(a in HEX) || !(b in HEX)) {
            print "decode.sh: invalid hex escape at line " NR > "/dev/stderr"; exit 2
          }
          v = HEX[a] * 16 + HEX[b]
          if (v == 0) {
            print "decode.sh: NUL byte escape refused at line " NR > "/dev/stderr"; exit 2
          }
          printf "%c", v
          i += 4; continue
        }
        print "decode.sh: unknown escape \\" nx " at line " NR > "/dev/stderr"; exit 2
      }
      printf "\n"
    }
  ' "$src" > "$dst"

  if [[ -n "$want" ]]; then
    local got
    got=$(sha256_of "$dst")
    if [[ "$got" != "$want" ]]; then
      printf 'decode.sh: sha256 mismatch for %s: got %s want %s\n' "$dst" "$got" "$want" >&2
      rm -f -- "$dst"
      exit 1
    fi
  fi
}

lookup_sha() {
  local sha_file="$1" rel_key="$2"
  "$AWK_BIN" -v k="$rel_key" '
    substr($0, 65, 2) == "  " && substr($0, 1, 64) ~ /^[0-9a-fA-F]+$/ {
      p = substr($0, 67)
      if (p == k) { print substr($0, 1, 64); found = 1; exit }
    }
    END { if (!found) exit 1 }
  ' "$sha_file"
}

if [[ $# -ge 1 && "$1" == "--materialize" ]]; then
  [[ $# -eq 3 || $# -eq 4 ]] || { printf 'Usage: decode.sh --materialize <case_dir> <dest_dir> [sha256_file]\n' >&2; exit 2; }
  cdir="$2"
  ddir="$3"
  shaf="${4:-$DIR/SHA256.txt}"
  [[ -d "$cdir" ]] || { printf 'decode.sh: missing case_dir: %s\n' "$cdir" >&2; exit 2; }
  [[ -f "$shaf" ]] || { printf 'decode.sh: missing sha256 file: %s\n' "$shaf" >&2; exit 2; }
  mkdir -p -- "$ddir"
  cname=$(basename -- "$cdir")
  shopt -s nullglob
  for f in "$cdir"/*; do
    [[ -f "$f" ]] || continue
    bn=$(basename -- "$f")
    case "$bn" in
      *.esc)
        raw_bn="${bn%.esc}"
        want_sha=$(lookup_sha "$shaf" "$cname/$raw_bn") || {
          printf 'decode.sh: no SHA256.txt entry for %s/%s\n' "$cname" "$raw_bn" >&2
          exit 1
        }
        decode_one "$f" "$ddir/$raw_bn" "$want_sha"
        ;;
      *)
        cp -- "$f" "$ddir/$bn"
        ;;
    esac
  done
  shopt -u nullglob
  exit 0
fi

[[ $# -eq 2 || $# -eq 3 ]] || { printf 'Usage: decode.sh <esc_file> <out_file> [expected_sha256]\n' >&2; exit 2; }
decode_one "$1" "$2" "${3:-}"
