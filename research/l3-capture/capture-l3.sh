#!/bin/bash
# capture-l3.sh -- L3 U3: every row of test/fixtures/ablate/rows.tsv that has calls of its own, K = 20 times (odd k: driver path of 36 characters, even k: 120),
# then the drop-FLAG mutant of each MF row, KM = 3 times. Real node, no replay: the --node wrapper only logs the argv and execs $CAP_NODE.
# Env: OUT (output dir), CAP_NODE (absolute node path), TMPDIR (private; cap.sh sets it). Only runs and stores; nothing is judged here:
#   held/plain.txt, held/flags.txt   the two --v8-options listings of the HELD probe; held/held.tsv: their exit codes, the FLAG taken (or -), its default
#   mutants.tsv      per tool: matches of the anchor (must be 1), sha256 of the root, sha256 of the mutant (or -)
#   raw/<name>/      out, err, starts (argv of each node start), left (files the call left behind), tree/ (the tool's --out); <name> = <row>.<kk> or mut.<row>.<kk>
#   runs.tsv         name, row|mut, id, k, path length, rc, starts, left, alive, ms
#   MANIFEST         sha256 of every file above
#   capture.end      written last: the number of calls, and the reading of the alive check on a call that does leave a process behind (must be 1)
# rc 0 = every planned call was started and stored, 3 = refused.
# Each call: bounded at 120 s (rc 142), an environment of 4 variables, its own empty cwd, TMPDIR and HOME, listed again when it has ended.
set -uf
export LC_ALL=C
K=20 KM=3
refuse() { echo "refused: $*"; exit 3; }
: "${OUT:?OUT unset}" "${CAP_NODE:?CAP_NODE unset}" "${TMPDIR:?TMPDIR unset}"
P="$(cd "$(dirname "$0")" && pwd -P)"; R="$(cd "$P/../.." && pwd -P)"; FX="$R/test/fixtures/ablate"; TAB="$(printf '\t')"
[ -x "$CAP_NODE" ] || refuse "no node at $CAP_NODE"
[ ! -e "$OUT/raw" ] || refuse "$OUT/raw exists"
W="$(mktemp -d "$TMPDIR/w.XXXXXX")" && W="$(cd "$W" && pwd -P)" || refuse "no work dir"
BASE="$(mktemp -d /tmp/l3.XXXXXX)" && BASE="$(cd "$BASE" && pwd -P)" || refuse "no driver dir"
trap 'rm -rf "${W:?}" "${BASE:?}"' EXIT
mkdir -p "$OUT/raw" "$OUT/held" "$W/mut" || refuse "cannot write $OUT"
: > "$OUT/runs.tsv"; : > "$OUT/mutants.tsv"
printf '%s\n' '#!/bin/bash' "printf '%s\\n' \"\$*\" >>'$W/starts'" "exec '$CAP_NODE' \"\$@\"" > "$W/node" && chmod 755 "$W/node" || refuse "no node wrapper"
if command -v sha256sum >/dev/null 2>&1; then sum="sha256sum"; else sum="shasum -a 256"; fi

# One bounded call in its own process group. Every process of the call inherits the write end of a pipe as fd 19; the read end sees end-of-file only when all of
# them are gone. So "something is still alive" is asked of the kernel, not of a process number that another program may have by now.
CALL='use POSIX (); use Time::HiRes qw(time); my $f = shift; my $t = time; pipe(my $r, my $w) or exit 126; my $p = fork; defined $p or exit 126;
if (!$p) { setpgrp(0, 0); defined POSIX::dup2(fileno($w), 19) or POSIX::_exit(126); exec { $ARGV[0] } @ARGV; POSIX::_exit(127) }
close $w; my $cap = 0; $SIG{ALRM} = sub { $cap = 1; kill "TERM", -$p; select(undef, undef, undef, 2); kill "KILL", -$p }; alarm 120;
waitpid($p, 0); my $s = $?; alarm 0;
my $v = ""; vec($v, fileno($r), 1) = 1; my $n = select($v, undef, undef, 5); my $b; my $g = $n > 0 ? sysread($r, $b, 1) : 1;
open(F, ">", $f) or exit 126; printf F "%d\t%d\n", (defined $g && $g == 0) ? 0 : 1, (time - $t) * 1000; close F;
exit($cap ? 142 : $s & 127 ? 128 + ($s & 127) : $s >> 8)'
clean_env() { exec perl -e "$CALL" "$W/alive" /usr/bin/env -i PATH="$PATH" HOME="$W/home" TMPDIR="$W/tmp" LC_ALL=C "$@"; }   # call it in a subshell

one() { # NAME KIND ID K TOOL-FILE DRIVER ARGS
  local name="$1" kind="$2" id="$3" k="$4" tool="$5" drv="$6" args="$7" c len=36 pad="" n dd d rc left alive="?" ms="?"
  [ $((k % 2)) = 1 ] || len=120
  c="$OUT/raw/$name"; mkdir "$c" "$W/cwd" "$W/tmp" "$W/home" || refuse "$name: dirs"
  n=$((len - ${#BASE} - 2 - ${#drv})); [ "$n" -ge 1 ] || refuse "$name: no room for a path of $len characters under $BASE"
  while [ "${#pad}" -lt "$n" ]; do pad="${pad}p"; done
  dd="$BASE/$pad"; d="$dd/$drv"; [ "${#d}" = "$len" ] || refuse "$name: path length ${#d}, want $len"
  mkdir "$dd" && cp "$FX/$drv" "$d" || refuse "$name: driver"
  : > "$W/starts"; rm -f "${W:?}/alive"
  # shellcheck disable=SC2086
  ( cd "$W/cwd" && clean_env /bin/bash "$tool" --node "$W/node" --out "$c/tree" $args "$d" ) > "$c/out" 2> "$c/err" < /dev/null; rc=$?
  cp "$W/starts" "$c/starts" || refuse "$name: starts"
  { ( cd "$W" && find cwd tmp home -mindepth 1 ); find "$dd" -mindepth 1 ! -path "$d"; } > "$c/left" || refuse "$name: left"
  left="$(awk 'END { print NR }' "$c/left")"
  [ -s "$W/alive" ] && IFS="$TAB" read -r alive ms < "$W/alive"
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$name" "$kind" "$id" "$k" "$len" "$rc" "$(awk 'END { print NR }' "$c/starts")" "$left" "$alive" "$ms" >> "$OUT/runs.tsv"
  rm -rf "${dd:?}" "${W:?}/cwd" "${W:?}/tmp" "${W:?}/home"
  calls=$((calls + 1))
}
skipped() { # NAME KIND ID K: a HELD row without a FLAG has no call; its record says so
  local len=36; [ $(($4 % 2)) = 1 ] || len=120
  mkdir "$OUT/raw/$1" || refuse "$1: dir"; : > "$OUT/raw/$1/out"; : > "$OUT/raw/$1/err"; : > "$OUT/raw/$1/starts"; : > "$OUT/raw/$1/left"
  printf '%s\t%s\t%s\t%s\t%s\t-\t0\t0\t0\t0\n' "$1" "$2" "$3" "$4" "$len" >> "$OUT/runs.tsv"; calls=$((calls + 1))
}
row_of() { # LISTING NAME -> the default of flag NAME as the node prints it (`_` read as `-` in the name)
  awk -v want="$2" '{ if (p != "" && $0 ~ /^ +type: / && index($0, "default: ")) { q = p; gsub(/_/, "-", q); if (q == want) { print substr($0, index($0, "default: ") + 9); exit } }
    p = ""; if ($0 ~ /^  --[a-z0-9_-]+ \(/) { p = $1; sub(/^--/, "", p) } }' "$1"
}
mutant() { # TOOL OLD NEW: an exact one-match edit; 0 or 2 matches = no mutant
  local m="-" n
  n="$(perl -e 'my ($f, $o, $w, $to) = @ARGV; local $/; open(F, "<", $f) or exit 1; my $s = <F>; my $c = () = $s =~ /\Q$o\E/g;
    if ($c == 1) { my $i = index($s, $o); substr($s, $i, length $o) = $w; open(G, ">", $to) or exit 1; print G $s; close G or exit 1 } print $c' "$R/$1" "$2" "$3" "$W/mut/$1")" || n="?"
  [ "$n" != 1 ] || m="$($sum < "$W/mut/$1" | cut -c1-64)"
  printf '%s\t%s\t%s\t%s\n' "$1" "$n" "$($sum < "$R/$1" | cut -c1-64)" "$m" >> "$OUT/mutants.tsv"
}

calls=0; n=0; cands=""
while IFS="$TAB" read -r id tool drv args cand starts m22 rest; do
  case "$id" in '#'*|"") continue ;; esac
  case "$m22" in *' body='*) continue ;; esac   # AA-3 has no call of its own: it is read from the runs of MF-D1
  RID[n]="$id"; RTOOL[n]="$tool"; RDRV[n]="$drv"; RARGS[n]="$args"; n=$((n + 1))
  [ "$cand" = - ] || { [ -z "$cands" ] || [ "$cands" = "$cand" ] || refuse "the HELD rows name different candidates"; cands="$cand"; }
done < "$FX/rows.tsv"
[ "$n" = 9 ] && [ -n "$cands" ] || refuse "rows.tsv: $n rows with calls, want 9"

# the HELD probe: one pair of listings, the first candidate that is on in both
mkdir "$W/cwd" "$W/tmp" "$W/home" || refuse "probe dirs"
( cd "$W/cwd" && clean_env "$CAP_NODE" --v8-options ) > "$OUT/held/plain.txt" 2>/dev/null < /dev/null; r1=$?
# shellcheck disable=SC2086
( cd "$W/cwd" && clean_env "$CAP_NODE" $cands --no-turbo-escape --v8-options ) > "$OUT/held/flags.txt" 2>/dev/null < /dev/null; r2=$?
rm -rf "${W:?}/cwd" "${W:?}/tmp" "${W:?}/home"
HF="-" HD="-"
for f in $cands; do
  a="$(row_of "$OUT/held/plain.txt" "${f#--no-}")"; b="$(row_of "$OUT/held/flags.txt" "${f#--no-}")"
  if [ "$(printf %s "$a" | tr _ -)" = "--${f#--no-}" ] && [ "$b" = "$a" ]; then HF="$f"; HD="$a"; break; fi
done
printf 'plain_rc\t%s\nflags_rc\t%s\nflag\t%s\ndefault\t%s\n' "$r1" "$r2" "$HF" "$HD" > "$OUT/held/held.tsv"

# control of the alive check, on this very host: a call that leaves a process behind (it ends by itself after 8 s) must read 1
mkdir "$W/cwd" "$W/tmp" "$W/home" || refuse "control dirs"
( cd "$W/cwd" && clean_env /bin/bash -c 'sleep 8 & exit 0' ) > /dev/null 2>&1 < /dev/null; ctl="$(cut -f 1 "$W/alive")"
rm -rf "${W:?}/cwd" "${W:?}/tmp" "${W:?}/home"

mutant allocation-diff.sh 'then LEGX=("$ABLATE");' 'then LEGX=();'
mutant deopt-diff.sh '${4:+"$4"} ' ''

for ((k = 1; k <= K; k++)); do
  for ((i = 0; i < n; i++)); do
    name="${RID[i]}.$(printf '%02d' "$k")"; args="${RARGS[i]}"
    case "$args" in
      *@HELD*) if [ "$HF" = - ]; then skipped "$name" row "${RID[i]}" "$k"; continue; fi; args="${args/@HELD/$HF}" ;;
    esac
    one "$name" row "${RID[i]}" "$k" "$R/${RTOOL[i]}" "${RDRV[i]}" "$args"
  done
  echo "pass $k of $K done, $SECONDS s"
done
for ((k = 1; k <= KM; k++)); do
  for ((i = 0; i < n; i++)); do
    case "${RID[i]}" in MF-*) ;; *) continue ;; esac
    [ -f "$W/mut/${RTOOL[i]}" ] || continue   # no mutant: its runs are missing, and the reader says NOT READABLE
    one "mut.${RID[i]}.$(printf '%02d' "$k")" mut "${RID[i]}" "$k" "$W/mut/${RTOOL[i]}" "${RDRV[i]}" "${RARGS[i]}"
  done
done
( cd "$OUT" && find raw held runs.tsv mutants.tsv -type f | sort | xargs $sum ) > "$OUT/MANIFEST" || refuse "MANIFEST"
printf 'calls\t%s\nalive_control\t%s\n' "$calls" "$ctl" > "$OUT/capture.end"
echo "l3-capture ($("$CAP_NODE" --version)): $calls calls stored, $SECONDS s"
