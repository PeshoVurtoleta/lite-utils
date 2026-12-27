#!/bin/bash
# node-wrap.sh -- the --node of ir-diff-live.test.mjs: one ledger line per start (tab separated: pwd -P, the last
# argument, its readlink or empty, all arguments), then exec the real node ($IRDL_NODE).
last=${!#}
link=$(readlink -- "$last" 2>/dev/null || true)
printf '%s\t%s\t%s\t%s\n' "$(pwd -P)" "${last//[$'\t\n']/ }" "$link" "${*//[$'\t\n']/ }" >>"${IRDL_LEDGER:?}"
exec "${IRDL_NODE:?}" "$@"
