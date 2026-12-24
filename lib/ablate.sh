#: lib/ablate.sh -- the --ablate default reader: ABL_AWK, abl_prep, abl_check FLAG (abl_int N, abl_fits TYPE N: its
#: helpers), abl_held NODE FLAG (abl_row NODE ARG...: its reader).
#: Goes after lib/common.sh (die) and lib/v8flags.sh (V8FL_AWK, V8FL_TAB, v8fl_ok), in ablate mode only:
#:   abl_prep; v8fl_check NODE; abl_check FLAG; abl_held NODE FLAG
#: abl_prep puts ABL_AWK in front of V8FL_AWK, so the ONE --v8-options read (v8fl_read, 0 more spawns) also yields one
#: "%name default-text" row per V8 flag with a default. ABL_AWK reads that awk's variable p (the name line before) and
#: must run before its first rule resets p; it prints only on a line that rule also prints for, so a listing with no
#: type line still yields 0 rows. No v8fl_ok decision moves: `%` is outside its name class.
#: abl_check sets ABL_DEF (the default text, as the node prints it), ABL_KEY (FLAG's bare name) and ABL_ASK (the default
#: text FLAG asks for) and returns only for an accepted FLAG; every other path dies (exit 2). Pure bash, 0 spawns.
#: abl_held then asks the node, which can take a FLAG in silence and keep the old value: 1 more --v8-options read (2 when
#: V8_EXTRA[@] holds a token), each checked as v8fl_read checks its own. V8FL_TAB and ABL_DEF stay those of the first read.
#: Cold path, no disk write. bash 3.2 safe; values are compared as text, never by arithmetic (a uint64 default does not
#: fit bash's integers).
# `node --v8-options` -> "%name default-text" per flag: the rest of its `type:` line after `default: ` (a string default
# can hold blanks)
# shellcheck disable=SC2016
ABL_AWK='
p != "" && /^ +type: [a-z0-9_]+/ && index($0, "default: ") { print "%" p " " substr($0, index($0, "default: ") + 9) }'
abl_prep() { V8FL_AWK="$ABL_AWK$V8FL_AWK"; }
abl_int() { # N: 0 iff N is a canonical decimal, a minus sign allowed (no leading zero, no -0)
  case "${1#-}" in ''|*[!0123456789]*) return 1 ;; 0) [[ "$1" == 0 ]] ;; 0*) return 1 ;; esac
}
abl_fits() { # TYPE N (canonical): 0 iff N lies in TYPE's range. Outside it V8 wraps an int in silence (4294967756 runs as 460) and
  # keeps the default of an unsigned flag, so such a FLAG could ablate nothing
  local d=${2#-} m
  case "$1:$2" in
    int:-*) m=2147483648 ;; int:*) m=2147483647 ;;
    int64:-*) m=9223372036854775808 ;; int64:*) m=9223372036854775807 ;;
    uint:[0-9]*) m=4294967295 ;; uint64:[0-9]*|size_t:[0-9]*) m=9223372036854775807 ;;   # V8 parses it signed: >= 2^63 is refused, the default stays
    *) return 1 ;;
  esac
  [[ ${#d} -lt ${#m} || ( ${#d} -eq ${#m} && ! "$d" > "$m" ) ]]
}
ABL_KEY=""; ABL_ASK=""; ABL_ROW=""; ABL_ROWD=""
abl_check() { # FLAG: 0 and ABL_DEF, ABL_KEY, ABL_ASK iff FLAG ablates something on this node: --no-<bool> with default on, <integer>=N, N in range and != default
  local nl=$'\n' b t="" d n="" m neg=0 re is=form
  v8fl_ok "$1" || die "--ablate must not set $1: only V8 tuning flags of this node binary are accepted (node's own options, and V8 flags that log, trace, print, profile, dump or take a file or path, are refused)"
  b=${1//_/-}; b=${b#--}; b=${b%%=*}                    # name, no- and type as v8fl_ok reads them
  if [[ "$b" == no-* && "$V8FL_TAB" != *"$nl$b "* ]]; then b=${b#no-}; neg=1; fi
  re="$nl$b ([a-z0-9_]+)$nl"
  if [[ "$V8FL_TAB" =~ $re ]]; then t=${BASH_REMATCH[1]}; fi
  re="$nl%$b ([^$nl]+)$nl"
  [[ "$V8FL_TAB" =~ $re ]] || die "--ablate $1: this node lists no default for --$b in --v8-options"
  ABL_DEF=${BASH_REMATCH[1]}
  d=${ABL_DEF%%=*}; d="${d//_/-}${ABL_DEF:${#d}}"       # `_` read as `-` in the name part only
  case "$t" in
    bool)
      if [[ $neg -eq 1 && "$d" == "--$b" ]]; then is=on
      elif [[ $neg -eq 1 && "$d" == "--no-$b" ]] || [[ $neg -eq 0 && "$d" == "--$b" ]]; then is=noop; fi ;;
    int|uint|int64|uint64|size_t)
      n=${1#*=}; m=${d#"--$b="}
      if [[ $neg -eq 0 && "$1" == *=* && "$d" == "--$b="* && "${m#-}" != '' && "${m#-}" != *[!0123456789]* ]] && abl_int "$n" && abl_fits "$t" "$n"; then
        if [[ "$n" == "$m" ]]; then is=noop; else is=on; fi
      fi ;;
  esac
  case "$is" in
    on) ABL_KEY=$b; ABL_ASK="--no-$b"; if [[ $neg -eq 0 ]]; then ABL_ASK="--$b=$n"; fi; return 0 ;;
    noop) die "--ablate $1 is a no-op on this node (default: $ABL_DEF)" ;;
    *) die "--ablate takes --no-<bool> or --<integer flag>=N (got $1, default $ABL_DEF)" ;;
  esac
}
abl_row() { # NODE ARG...: ABL_ROW = the default text of flag ABL_KEY in ONE `NODE ARG... --v8-options` capture, ABL_ROWD = the same with
  # `_` read as `-` in its name part. Fails closed (die) as v8fl_read does: a spawn error, rc, 0 rows; and on a missing row
  local nl=$'\n' raw rows rc=0 re
  raw=$(env -u NODE_OPTIONS -u NODE_COMPILE_CACHE "$@" --v8-options 2>/dev/null) || rc=$?
  [[ $rc -eq 0 ]] || die "cannot run $* --v8-options"
  [[ -n "$raw" ]] || die "$* --v8-options printed nothing"
  rows=$(printf '%s\n' "$raw" | LC_ALL=C awk "$V8FL_AWK") || rows=""
  [[ -n "$rows" ]] || die "$* --v8-options lists no V8 flag"
  re="$nl%$ABL_KEY ([^$nl]+)$nl"
  [[ "$nl$rows$nl" =~ $re ]] || die "$* --v8-options lists no default for --$ABL_KEY"
  ABL_ROW=${BASH_REMATCH[1]}
  ABL_ROWD=${ABL_ROW%%=*}; ABL_ROWD="${ABL_ROWD//_/-}${ABL_ROW:${#ABL_ROWD}}"
}
abl_held() { # NODE FLAG (accepted by abl_check): 0 iff the node lists the value FLAG asks for once FLAG is set after the V8_EXTRA tokens and,
  # with such tokens, another value without FLAG (an alias of FLAG among them can have set it already). Else die
  local a ad how="with it"
  abl_row "$1" ${V8_EXTRA[@]+"${V8_EXTRA[@]}"} "$2"; a=$ABL_ROW; ad=$ABL_ROWD
  if [[ ${#V8_EXTRA[@]} -gt 0 ]]; then
    abl_row "$1" "${V8_EXTRA[@]}"
    if [[ "$ABL_ROWD" == "$ad" ]]; then how="with and without it"; fi
  fi
  if [[ "$ad" == "$ABL_ASK" && "$how" == "with it" ]]; then return 0; fi
  die "--ablate $2 has no effect on this node: --v8-options shows $a $how"
}
