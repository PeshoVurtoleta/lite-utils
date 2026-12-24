#!/bin/bash
# prov.sh -- L8 G4 provenance block on stdout (REPORTED, untimed; env var NAMES only, never values). Reads CAP_NODE, GAWK, MAWK when set.
export LC_ALL=C
here="$(cd "$(dirname "$0")" && pwd -P)"
echo "== provenance (research-capture-l8 probes; REPORTED, untimed)"
echo "date_utc=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "github run=${GITHUB_RUN_ID:-local} attempt=${GITHUB_RUN_ATTEMPT:-local} sha=${GITHUB_SHA:-local} runner=${RUNNER_OS:-local}/${RUNNER_ARCH:-local} image=${ImageOS:-local}/${ImageVersion:-local}"
echo "uname: $(uname -a 2>&1)"
echo "load: $(cat /proc/loadavg 2>/dev/null || uptime 2>&1)"
echo "bash: $BASH_VERSION"
for t in sort tar gzip find mktemp perl; do echo "$t: $(command -v "$t" || echo absent)"; done
for b in "${GAWK:-}" "${MAWK:-}"; do [ -n "$b" ] && echo "awk lane binary: $b: $(bash "$here/awk-id.sh" "$b")"; done
n="${CAP_NODE:-}"
[ -n "$n" ] && echo "node: $n $("$n" -p 'process.version + " v8=" + process.versions.v8 + " " + process.platform + "-" + process.arch' </dev/null 2>&1)"
for v in NODE NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS CDPATH AWK TMPDIR; do
  if [ -n "${!v+x}" ]; then echo "env $v: set"; else echo "env $v: unset"; fi
done
exit 0
