#!/bin/bash
# r-fh2c provenance block on stdout (REPORTED, untimed; names of env vars only, never values). Usage: prov.sh
# Reads P (the probes dir), CAP_NODE, TEE_U, TEE_G when set.
echo "== provenance (research-capture-fh2.yml / fh2c probes; REPORTED, untimed)"
echo "date_utc=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "github run=${GITHUB_RUN_ID:-local} attempt=${GITHUB_RUN_ATTEMPT:-local} sha=${GITHUB_SHA:-local} runner=${RUNNER_OS:-local}/${RUNNER_ARCH:-local} image=${ImageOS:-local}/${ImageVersion:-local}"
echo "== uname -a"; uname -a 2>&1 || true
echo "== load"; cat /proc/loadavg 2>/dev/null || uptime 2>&1 || true
echo "== cpus"; nproc 2>/dev/null || sysctl -n hw.ncpu 2>&1 || true
echo "== bash: $BASH_VERSION"
echo "== awk: $(command -v awk) -> $(readlink -f "$(command -v awk)" 2>&1)"
for a in "--version" "-W version" "-V"; do
  l="$(awk $a </dev/null 2>&1 | head -n 1)"
  case "$l" in "mawk "*|"GNU Awk "*|"awk version "*) echo "awk identity: $l"; break ;; esac
done
for t in tr cmp tar sed; do
  echo "== $t: $(command -v "$t" || echo absent): $("$t" --version </dev/null 2>&1 | head -n 1)"
done
for L in U G; do
  v="TEE_$L"; b="${!v:-unset}"
  echo "== tee $L: $b: $( [ -x "$b" ] && "$b" --version </dev/null 2>&1 | head -n 1)"
done
echo "== python3: $(command -v python3 || echo absent): $(python3 --version 2>&1)"
n="${CAP_NODE:-$(command -v node)}"
echo "== node: $n"
"$n" -p 'process.version + " v8=" + process.versions.v8 + " " + process.platform + "-" + process.arch' </dev/null 2>&1 || true
if [ -n "${P:-}" ]; then
  echo "== probe shas (sha256, first 16)"
  for f in "$P"/*; do
    s="$( (sha256sum "$f" 2>/dev/null || shasum -a 256 "$f") | cut -c1-16)"
    echo "  $s $(basename "$f")"
  done
fi
for v in NODE NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS CDPATH AWK TMPDIR; do
  if [ -n "${!v+x}" ]; then echo "env $v: set"; else echo "env $v: unset"; fi
done
