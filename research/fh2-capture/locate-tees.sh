#!/bin/bash
# r-fh2c: name the two reader tees for the capture (INTAKE 2.3). Usage: locate-tees.sh <out file>
# Writes TEE_U=<abs path|ABSENT>, TEE_U_ID=<first line of --version>, TEE_G=..., TEE_G_ID=... to <out file> (and
# appends TEE_U / TEE_G to $GITHUB_ENV when set). Identity is by the --version text only: U needs "uutils coreutils",
# G needs "GNU coreutils" (coreutils.py intake re-checks both). Candidates first; one apt install attempt per missing
# flavor (the runner's own package manager; recorded verbatim). Never fails the step: ABSENT is read by the intake as
# NO-VERDICT for that label.
set -u
o=${1:?usage: locate-tees.sh <out file>}
idof() { [ -x "$1" ] && "$1" --version </dev/null 2>&1 | head -n 1; }
pick() { # <needle> <candidate>... -> first candidate whose identity contains needle
  local n=$1 c; shift
  for c in "$@"; do
    [ -n "$c" ] && [ -x "$c" ] || continue
    case "$(idof "$c")" in *"$n"*) echo "$c"; return 0 ;; esac
  done
  return 1
}
cu() { pick "uutils coreutils" "$(command -v tee)" /usr/lib/cargo/bin/coreutils/tee /usr/lib/cargo/bin/tee \
  "$(command -v uutee || true)"; }
cg() { pick "GNU coreutils" "$(command -v gnutee || true)" /usr/bin/gnutee /usr/lib/gnu-coreutils/bin/tee \
  /usr/libexec/gnu-coreutils/tee "$(command -v gtee || true)" "$(command -v tee)" \
  $(dpkg -L gnu-coreutils coreutils-from-gnu coreutils 2>/dev/null | grep -E '/(gnu)?tee$' || true); }
echo "== PATH tee: $(command -v tee) -> $(readlink -f "$(command -v tee)" 2>&1): $(idof "$(command -v tee)")"
U=$(cu) || U=''
G=$(cg) || G=''
if [ -z "$G" ] && command -v apt-get >/dev/null 2>&1; then
  echo "== GNU tee not found: sudo apt-get install -y gnu-coreutils"
  sudo apt-get update -q >/dev/null 2>&1; sudo apt-get install -y gnu-coreutils 2>&1 | tail -n 5 || true
  G=$(cg) || G=''
fi
if [ -z "$U" ] && command -v apt-get >/dev/null 2>&1; then
  echo "== uutils tee not found: sudo apt-get install -y rust-coreutils"
  sudo apt-get update -q >/dev/null 2>&1; sudo apt-get install -y rust-coreutils 2>&1 | tail -n 5 || true
  U=$(cu) || U=''
fi
{
  echo "TEE_U=${U:-ABSENT}"; echo "TEE_U_ID=$( [ -n "$U" ] && idof "$U")"
  echo "TEE_G=${G:-ABSENT}"; echo "TEE_G_ID=$( [ -n "$G" ] && idof "$G")"
} > "$o"
cat "$o"
if [ -n "${GITHUB_ENV:-}" ]; then
  echo "TEE_U=${U:-ABSENT}" >> "$GITHUB_ENV"; echo "TEE_G=${G:-ABSENT}" >> "$GITHUB_ENV"
fi
exit 0
