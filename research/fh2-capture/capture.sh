#!/bin/bash
# r-fh2c capture runner (INTAKE fh2c section 2). Usage: capture.sh <arm>   arm = controls | f64 | lit | sweep
# Env (required): OUT (leg output dir), CAP_NODE (absolute node), TEE_U, TEE_G (absolute tee binaries; the workflow's
# locate step names them). Plan (pinned by the INTAKE; coarse.py intake refuses any other plan outside --dry):
#   FH2C_CTL_N 20  FH2C_NAT_N 2100  FH2C_XMAX 30000  FH2C_XSTEP 1000  FH2C_RPX 20
# Spawn = src/allocation-diff.sh:1012-1013 (stdout a regular file opened once by bash `>`, stderr its own file, fd 3 the
# count file, NODE_OPTIONS stripped, TRACE_FLAGS of :220) with probes/gcn-led.cjs as the --require (fd 4 = its ledger).
# Reader = :1019's `tee <raw> | tr '\000' '?' | awk`, once per tee label on the SAME run.out (paired legs; order
# alternates by run parity), then `cmp run.out raw.<label>` (0 same / 1 differs). Arms and cells:
#   controls: H0 H1 H2 AC (gcn-led with that marker -> %ScheduleGCInStackCheck(), --allow-natives-syntax --expose-gc;
#             D-F64, pinned; labels U G) and teefake (plain gcn-led, D-F64, pinned; labels U F, F = faketee.sh)
#   f64:      D-F64 (fh1 driver-f64.js), pinned, NAT_N runs, labels U G
#   lit:      D-LIT teeth spawn (fh2 driver-lit.js), NO --no-allocation-site-pretenuring, NAT_N runs, labels U G
#   sweep:    fh1 driver-f64x.js, pinned, FH1_X = 0..XMAX step XSTEP, RPX runs per X, labels U G
# Per cell dir $OUT/<arm>/<cell>/: plan.txt, prov.txt, gcn.cjs, driver.js, rows.txt
# (<id> <x> <node rc> <label>:<tee rc>:<tr rc>:<awk rc>:<cmp rc> ...), run.<id> (node's file), raw.<label>.<id> (tee's
# copy), cnt.<id>, led.<id>, err.<id>. Exit 0 = every planned row written (node exits are DATA: a run with node rc != 0
# is BAD in coarse.py); 2 = usage; 4 = setup failure.
set -u
ARM=${1:-}
P=$(cd "$(dirname "$0")" && pwd)
: "${OUT:?OUT unset}" "${CAP_NODE:?CAP_NODE unset}" "${TEE_U:?TEE_U unset}" "${TEE_G:?TEE_G unset}"
CTL_N=${FH2C_CTL_N:-20}; NAT_N=${FH2C_NAT_N:-2100}
XMAX=${FH2C_XMAX:-30000}; XSTEP=${FH2C_XSTEP:-1000}; RPX=${FH2C_RPX:-20}
TRACE=(--trace-gc --min-semi-space-size=1 --max-semi-space-size=1 --no-concurrent-recompilation)
PINF=--no-allocation-site-pretenuring
shaf() { { sha256sum "$1" 2>/dev/null || shasum -a 256 "$1"; } | cut -c1-16; }

cell() { # <cell> <driver file> <mode led|H0|H1|H2|AC> <pin 1|0> <labels, e.g. U,G> <n> -> sets C (the cell dir)
  C="$OUT/$ARM/$1"
  mkdir -p "$OUT/$ARM" && mkdir "$C" || { echo "capture.sh: cannot create a fresh $C"; exit 4; }
  cp "$P/$2" "$C/driver.js" || exit 4
  case $3 in
    led) cp "$P/gcn-led.cjs" "$C/gcn.cjs" || exit 4 ;;
    H0) sed 's#/\*@H0\*/#%ScheduleGCInStackCheck(); ledPre();#' "$P/gcn-led.cjs" > "$C/gcn.cjs" || exit 4 ;;
    H1|H2|AC) sed "s#/\\*@$3\\*/#%ScheduleGCInStackCheck();#" "$P/gcn-led.cjs" > "$C/gcn.cjs" || exit 4 ;;
    *) echo "capture.sh: bad mode $3"; exit 2 ;;
  esac
  if [ "$3" != led ] && [ "$(grep -c '^  %ScheduleGCInStackCheck();' "$C/gcn.cjs")" != 1 ]; then echo "capture.sh: marker $3 not replaced"; exit 4; fi
  EXTRA=(); [ "$3" = led ] || EXTRA=(--allow-natives-syntax --expose-gc)
  PIN=(); [ "$4" = 1 ] && PIN=("$PINF")
  LABELS=$5
  {
    echo "arm=$ARM"; echo "cell=$1"; echo "mode=$3"; echo "driver=$2"; echo "pin=$4"; echo "labels=$5"; echo "n=$6"
    echo "xmax=$XMAX"; echo "xstep=$XSTEP"; echo "rpx=$RPX"
  } > "$C/plan.txt"
  {
    echo "date_utc=$(date -u +%FT%TZ) node=$CAP_NODE version=$("$CAP_NODE" --version 2>&1)"
    echo "gcn sha=$(shaf "$C/gcn.cjs") driver sha=$(shaf "$C/driver.js") capture.sh sha=$(shaf "$P/capture.sh")"
    echo "flags=${EXTRA[*]+${EXTRA[*]}} ${TRACE[*]} ${PIN[*]+${PIN[*]}}"
    echo "load_start=$(cat /proc/loadavg 2>/dev/null || uptime)"
  } > "$C/prov.txt"
}

rdr() { # <label> <tee bin> <id> -> prints <label>:<tee rc>:<tr rc>:<awk rc>:<cmp rc>
  "$2" "$C/raw.$1.$3" <"$C/run.$3" | tr '\000' '?' | awk 'END { print NR }' >/dev/null
  local ps=("${PIPESTATUS[@]}") c=0
  cmp -s "$C/run.$3" "$C/raw.$1.$3" || c=$?
  printf '%s:%s:%s:%s:%s' "$1" "${ps[0]}" "${ps[1]}" "${ps[2]}" "$c"
}

one() { # <id> <x or -> : one node run + one reader per label; appends a rows.txt line
  local id=$1 x=$2 nrc=0 a b row
  if [ "$x" = - ]; then
    ( cd "$C" && exec env -u NODE_OPTIONS "$CAP_NODE" ${EXTRA[@]+"${EXTRA[@]}"} "${TRACE[@]}" ${PIN[@]+"${PIN[@]}"} \
        --require "$C/gcn.cjs" ./driver.js 2>"$C/err.$id" 3>"$C/cnt.$id" 4>"$C/led.$id" ) >"$C/run.$id" </dev/null || nrc=$?
  else
    ( cd "$C" && exec env -u NODE_OPTIONS FH1_X="$x" "$CAP_NODE" ${EXTRA[@]+"${EXTRA[@]}"} "${TRACE[@]}" ${PIN[@]+"${PIN[@]}"} \
        --require "$C/gcn.cjs" ./driver.js 2>"$C/err.$id" 3>"$C/cnt.$id" 4>"$C/led.$id" ) >"$C/run.$id" </dev/null || nrc=$?
  fi
  case $LABELS in
    U,G) if [ $((${id##*.} % 2)) -eq 1 ]; then a=$(rdr U "$TEE_U" "$id"); b=$(rdr G "$TEE_G" "$id"); row="$a $b U"
         else b=$(rdr G "$TEE_G" "$id"); a=$(rdr U "$TEE_U" "$id"); row="$a $b G"; fi ;;
    U,F) a=$(rdr U "$TEE_U" "$id"); b=$(rdr F "$P/faketee.sh" "$id"); row="$a $b U" ;;
    *) echo "capture.sh: bad labels $LABELS"; exit 2 ;;
  esac
  echo "$id $x $nrc $row" >> "$C/rows.txt"
}

runs() { local i=1; while [ "$i" -le "$1" ]; do one "$i" -; i=$((i + 1)); done; }

endcell() { echo "load_end=$(cat /proc/loadavg 2>/dev/null || uptime) date_end=$(date -u +%FT%TZ)" >> "$C/prov.txt"; }

case $ARM in
  controls)
    for m in H0 H1 H2 AC; do cell "$m" driver-f64.js "$m" 1 U,G "$CTL_N"; runs "$CTL_N"; endcell; done
    cell teefake driver-f64.js led 1 U,F "$CTL_N"; runs "$CTL_N"; endcell ;;
  f64) cell f64 driver-f64.js led 1 U,G "$NAT_N"; runs "$NAT_N"; endcell ;;
  lit) cell lit driver-lit.js led 0 U,G "$NAT_N"; runs "$NAT_N"; endcell ;;
  sweep)
    cell sweep driver-f64x.js led 1 U,G -
    X=0
    while [ "$X" -le "$XMAX" ]; do
      k=1; while [ "$k" -le "$RPX" ]; do one "$X.$k" "$X"; k=$((k + 1)); done
      X=$((X + XSTEP))
    done
    endcell ;;
  *) echo "usage: capture.sh controls | f64 | lit | sweep"; exit 2 ;;
esac
python3 -I "$P/coarse.py" arm "$OUT/$ARM" > "$OUT/$ARM/summary.txt" 2>&1 || echo "coarse.py arm: exit $? (summary only; the intake read decides)"
cat "$OUT/$ARM/summary.txt"
echo "capture.sh $ARM: done"
