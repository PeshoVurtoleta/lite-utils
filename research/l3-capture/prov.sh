#!/bin/bash
# prov.sh -- L3 U3 provenance block on stdout (REPORTED, untimed; env var NAMES only, never values). Reads CAP_NODE when set.
export LC_ALL=C
echo "== provenance (research-capture-l3; REPORTED, untimed)"
echo "date_utc=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "github run=${GITHUB_RUN_ID:-local} attempt=${GITHUB_RUN_ATTEMPT:-local} sha=${GITHUB_SHA:-local} runner=${RUNNER_OS:-local}/${RUNNER_ARCH:-local} image=${ImageOS:-local}/${ImageVersion:-local}"
echo "uname: $(uname -a 2>&1)"
echo "load: $(cat /proc/loadavg 2>/dev/null || uptime 2>&1)"
echo "bash: $BASH_VERSION; /bin/bash: $(/bin/bash -c 'echo "$BASH_VERSION"')"
for t in awk sort tar gzip find mktemp perl env tee tr; do echo "$t: $(command -v "$t" || echo absent)"; done
a="$(awk --version </dev/null 2>&1 | head -n 1)"; case "$a" in "GNU Awk "*|"mawk "*|"awk version "*) ;; *) a="$(awk -W version </dev/null 2>&1 | head -n 1)" ;; esac
echo "awk is: $a"
n="${CAP_NODE:-}"
[ -n "$n" ] && echo "node: $n $("$n" -p 'process.version + " v8=" + process.versions.v8 + " " + process.platform + "-" + process.arch' </dev/null 2>&1)"
for v in NODE NODE_OPTIONS NODE_V8_COVERAGE NODE_COMPILE_CACHE NODE_REDIRECT_WARNINGS CDPATH AWK TMPDIR; do
  if [ -n "${!v+x}" ]; then echo "env $v: set"; else echo "env $v: unset"; fi
done
exit 0
