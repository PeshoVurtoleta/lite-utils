#!/bin/bash
# fake-node.sh -- the stub node of test/ir-diff-cli.test.mjs. A case copies it to <case>/bin/node (mode 755) and writes
# <case>/bin/node.cfg beside it (the tool removes NODE_* names only, so a file is used, not the environment):
#   FK_LOG     the spawn ledger: one `SPAWN <args>` line per call (NL / CR shown as ?), a driver run adds ` @ <pwd -P>`
#   FK_MAJOR   22 | 22-x64 | 22-s390x | 23 | 24 | 26 | 27
#   FK_P       ok | junk | exit1          (the -p answer)
#   FK_OPTS    the file printed for --v8-options ('' = print nothing; FK_OPTS_RC the exit code)
#   FK_CORPUS  dir of <fixture>.stdout / <fixture>.log; a driver file holds its fixture name on its first line
# Any other call: exit 97 with a line on stderr. It never sleeps. bash 3.2 safe.
[ -f "$0.cfg" ] || { echo "fake node: no config $0.cfg" >&2; exit 97; }
FK_LOG= FK_MAJOR=26 FK_P=ok FK_OPTS= FK_OPTS_RC=0 FK_CORPUS=
. "$0.cfg"
l="$*"; l=${l//$'\n'/?}; l=${l//$'\r'/?}
log=
for a in "$@"; do case "$a" in --logfile=*) log=${a#--logfile=} ;; esac; done
if [ -n "$log" ]; then
  printf 'SPAWN %s @ %s\n' "$l" "$(pwd -P)" >>"$FK_LOG"
  b=${!#}
  [ -f "$b" ] || { echo "fake node: no driver $b" >&2; exit 97; }
  fx=
  read -r fx <"$b"
  pat='%%'; log=${log//$pat/%}
  cat "$FK_CORPUS/$fx.stdout" || exit 97
  cp "$FK_CORPUS/$fx.log" "$log" || exit 97
  exit 0
fi
printf 'SPAWN %s\n' "$l" >>"$FK_LOG"
case "$1" in
  -p)
    case "$FK_P" in
      junk) echo 'nothing here' ; exit 0 ;;
      exit1) exit 1 ;;
    esac
    case "$FK_MAJOR" in
      22) echo 'v22.23.5 12.4.254.21-node.56 darwin-arm64' ;;
      22-x64) echo 'v22.23.5 12.4.254.21-node.56 linux-x64' ;;
      22-s390x) echo 'v22.23.5 12.4.254.21-node.56 linux-s390x' ;;
      23) echo 'v23.11.1 12.9.202.28-node.14 darwin-arm64' ;;
      24) echo 'v24.22.3 13.6.233.17-node.50 darwin-arm64' ;;
      26) echo 'v26.8.2 14.6.202.34-node.21 darwin-arm64' ;;
      27) echo 'v27.0.0 14.9.1.1-node.1 darwin-arm64' ;;
      *) echo "fake node: unknown FK_MAJOR $FK_MAJOR" >&2; exit 97 ;;
    esac
    exit 0 ;;
  --v8-options)
    [ -z "$FK_OPTS" ] || cat "$FK_OPTS"
    exit "$FK_OPTS_RC" ;;
esac
echo "fake node: unrecognised call: $*" >&2
exit 97
