#!/usr/bin/env bash
# RESEARCH PROTOTYPE -- NOT A SHIPPED SCRIPT.
# Standalone shape-diff 1.3.1 class-identity (T-1) & class-fields (T-2) classifier (cw-r2).
# Bash 3.2 + POSIX awk (PATH `awk`, overridable by `AWK=`), zero node, zero gawk-only extensions, pure ASCII.
#
# Usage:
#   class-window.prototype.sh <v8.log[.gz]> <target> <identity|fields>
#   class-window.prototype.sh --self-test
#   class-window.prototype.sh -h | --help
#
# Output (exactly ONE decision line on stdout):
#   identity mode (>= 2 locs): ONE <sid>:<start>-<end>  (exit 0)  |  AMBIGUOUS <reason>        (exit 1)
#   identity mode (1 loc):     ONE <sid>                (exit 0)
#   fields mode:               CLASS_FIELDS             (exit 0)  |  NOT_CLASS_FIELDS <reason> (exit 1)
#   CLI / IO error:            stderr diagnostic        (exit 2)
set -euo pipefail
shopt -u nocasematch 2>/dev/null || true
[[ ! -o posix ]] || set +o posix
export LC_ALL=C

AWK_BIN="${AWK:-awk}"

usage() {
  cat >&2 <<'EOF'
class-window.prototype.sh -- standalone 1.3.1 T-1 (identity) & T-2 (fields) prototype (cw-r2)

Usage:
  class-window.prototype.sh <v8.log[.gz]> <target> <identity|fields>
  class-window.prototype.sh --self-test
  class-window.prototype.sh -h | --help

Modes:
  identity   Classify target function compiled locations via script-source + code-source-info
             and an O(N) fail-closed JS tokenizer + Q-CW-V24INIT (a) positive allowlist in POSIX awk.
             Prints ONE <sid>:<start>-<end> (>= 2 locs) or ONE <sid> (1 loc) (exit 0),
             or AMBIGUOUS <reason> (exit 1).
  fields     Classify ReplaceDescriptors writes on target class constructor map chain via
             bare symbol(hash <H>), to-map <Symbol: (class_fields_symbol)>, and from-map
             init class constructor without that symbol.
             Prints CLASS_FIELDS (exit 0) or NOT_CLASS_FIELDS <reason> (exit 1).
EOF
  exit 2
}

die() { printf 'class-window: %s\n' "$*" >&2; exit 2; }

# =============================================================================================
# MODE 1: FIELDS_AWK (T-2 class-fields ReplaceDescriptors classifier)
# =============================================================================================
# shellcheck disable=SC2016
FIELDS_AWK='
BEGIN {
  FS = ","
  target = ENVIRON["CW_TARGET"]
  have_icc_target = 0
  cf_ok = 0; cf_bad = 0; bad_why = ""
  LOG_ERR = ""
}
$1 == "map-create" {
  if (NF != 3 || $3 !~ /^0x[0-9a-fA-F]+$/ || length($3) > 15) {
    if (LOG_ERR == "") LOG_ERR = "malformed map-create at line " NR
    next
  }
  # Nit 4: clear stale state on address reuse
  delete md_seen[$3]; delete md_cfs[$3]
  delete icc[$3]; delete icc_name[$3]
  delete chain[$3]
  next
}
$1 == "map-details" {
  if (NF >= 4 && $3 ~ /^0x[0-9a-fA-F]+$/ && length($3) <= 15) {
    md_seen[$3] = 1
    md_cfs[$3] = (index($0, "<Symbol: (class_fields_symbol)>") > 0) ? 1 : 0
  }
  next
}
$1 == "map-move" {
  if (NF != 4 || $3 !~ /^0x[0-9a-fA-F]+$/ || $4 !~ /^0x[0-9a-fA-F]+$/ || length($3) > 15 || length($4) > 15) {
    if (LOG_ERR == "") LOG_ERR = "malformed map-move at line " NR
    next
  }
  f = $3; t = $4
  if (f != t) {
    if (f in md_seen) { md_seen[t] = md_seen[f]; md_cfs[t] = md_cfs[f]; delete md_seen[f]; delete md_cfs[f] }
    else { delete md_seen[t]; delete md_cfs[t] }
    if (f in icc) { icc[t] = icc[f]; icc_name[t] = icc_name[f]; delete icc[f]; delete icc_name[f] }
    else { delete icc[t]; delete icc_name[t] }
    if (f in chain) { chain[t] = chain[f]; delete chain[f] }
    else { delete chain[t] }
  }
  next
}
$1 == "map" {
  if (NF != 10) {
    if (LOG_ERR == "") LOG_ERR = "malformed map line at line " NR
    next
  }
  mtype = $2; fm = $4; tm = $5; reason = $9; key = $10
  if (mtype == "InitialMap" && reason == "init class constructor") {
    icc[tm] = 1
    icc_name[tm] = key
    if (key == target) {
      have_icc_target = 1
      chain[tm] = 1
    }
    next
  }
  if (mtype == "ReplaceDescriptors" && reason != "MapCreate") {
    # Evaluate the 3 unforgeable T-2 conditions on (fm, tm, key) ONLY on target class chain (Blocker 5):
    if (fm in chain) {
      ok = 1; why = ""
      if (key !~ /^symbol\(hash [0-9a-fA-F]+\)$/) {
        ok = 0; why = "key is not bare symbol(hash <H>): " key
      } else if (!(tm in md_seen) || md_cfs[tm] != 1) {
        ok = 0; why = "to-map lacks <Symbol: (class_fields_symbol)> in map-details"
      } else if (!(fm in icc)) {
        ok = 0; why = "from-map is not an init class constructor map"
      } else if (!(fm in md_seen) || md_cfs[fm] != 0) {
        ok = 0; why = "from-map already carries class_fields_symbol or lacks map-details"
      }
      if (ok) { cf_ok++; chain[tm] = 1 }
      else { cf_bad++; if (bad_why == "") bad_why = why; chain[tm] = 1 }
    }
    next
  }
  # Propagate target constructor map chain across non-ReplaceDescriptors transitions (e.g. Transition/Normalize)
  if (fm in chain) chain[tm] = 1
  next
}
END {
  if (LOG_ERR != "") {
    printf "NOT_CLASS_FIELDS %s\n", LOG_ERR
    exit 1
  }
  if (!have_icc_target) {
    printf "NOT_CLASS_FIELDS no init class constructor for target %s\n", target
    exit 1
  }
  if (cf_bad > 0) {
    printf "NOT_CLASS_FIELDS %s\n", bad_why
    exit 1
  }
  if (cf_ok > 0) {
    printf "CLASS_FIELDS\n"
    exit 0
  }
  printf "NOT_CLASS_FIELDS no ReplaceDescriptors write on target class constructor map chain\n"
  exit 1
}
'

# =============================================================================================
# MODE 2: IDENTITY_AWK (T-1 source-span + O(N) fail-closed JS tokenizer + Q-CW-V24INIT allowlist)
# =============================================================================================
# shellcheck disable=SC2016
IDENTITY_AWK='
function init_tables(   i, h, kw, ne, zs, hk, kc) {
  h = "0123456789abcdef"
  for (i = 0; i < 16; i++) {
    HEX[substr(h, i + 1, 1)] = i
    HEX[toupper(substr(h, i + 1, 1))] = i
  }
  # Printable ASCII table (32..126) for decoding \xHH / \u00HH portably
  ASCII_PRINT = " !\"#$%&'\''()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~"
  for (i = 0; i < length(ASCII_PRINT); i++) {
    CHR[32 + i] = substr(ASCII_PRINT, i + 1, 1)
  }
  CHR[9] = "\t"; CHR[10] = "\n"; CHR[13] = "\r"
  # Raw high-byte lookup (0x80..0xFF) in LC_ALL=C for decoding V8 raw UTF-8 in code-creation $7
  for (i = 128; i <= 255; i++) {
    ORD[sprintf("%c", i)] = i
  }

  # Keywords after which "/" starts a regex literal (not division)
  split("return throw case in of typeof void delete new yield await instanceof else do export default", kw, " ")
  for (i in kw) REGEX_KW[kw[i]] = 1
  # Q-CW-FB1 (b): the CLOSED list of PUNC tokens after which a / settles regex (= ( , + operator punctuators, as
  # this tokenizer splits them: only => ++ -- == != <= >= are 2-char). NOT in it: ) ] } ++ -- . ; { [ / @ # \
  split("= ( , => == != <= >= < > + - * % & | ^ ! ~ ? :", ro, " ")
  for (i in ro) RE_OPS[ro[i]] = 1

  # Tokens that cannot end a field initializer expression before ASI newline (cw-r3f FIX-2: `...` is one token now;
  # it is listed so the ASI check reads it as 9648ef9e read its last `.`)
  split("+ - * / % & | ^ = == != <= >= < > ? : , . ... => ! ~ ( [ { typeof void delete new await yield in instanceof return throw case of", ne, " ")
  # cw-r3f FIX-5 (Q-CW-HERITAGE (a)): ID tokens the target heritage allowlist refuses
  split("class function new async await yield", hn, " ")
  for (i in hn) HER_NO[hn[i]] = 1
  for (i in ne) NO_EXPR_END[ne[i]] = 1

  # Unicode Zs space separators beyond ASCII / U+00A0 / U+FEFF (Nit 2: refused in code via TOK_ERR)
  split("\\u1680 \\u2000 \\u2001 \\u2002 \\u2003 \\u2004 \\u2005 \\u2006 \\u2007 \\u2008 \\u2009 \\u200a \\u202f \\u205f \\u3000", zs, " ")
  for (i in zs) UNI_ZS[zs[i]] = 1

  # Q-CW-SLASH (a): a ( frame directly after one of these IDs carries a statement-head record (plus for await)
  split("if while for with", hk, " ")
  for (i in hk) HEAD_KW[hk[i]] = 1
  # Q-CW-SLASHCLOSE (a) step e: the STRUCTURE EVENT kinds K1-K10 that the AGREE compare reads
  split("1 2 3 4 5 6 7 8 9 10", kc, " ")
  for (i in kc) KCMP[kc[i]] = 1
  RNAME[1] = "DIV"; RNAME[2] = "RE"
}

function hex2(s,   a, b) {
  a = substr(s, 1, 1); b = substr(s, 2, 1)
  if (!(a in HEX) || !(b in HEX)) return -1
  return HEX[a] * 16 + HEX[b]
}
function hex4(s,   hi, lo) {
  hi = hex2(substr(s, 1, 2)); lo = hex2(substr(s, 3, 2))
  if (hi < 0 || lo < 0) return -1
  return hi * 256 + lo
}
function hex4_str(n,   d0, d1, d2, d3, h) {
  h = "0123456789abcdef"
  d3 = n % 16; n = int(n / 16)
  d2 = n % 16; n = int(n / 16)
  d1 = n % 16; n = int(n / 16)
  d0 = n % 16
  return substr(h, d0 + 1, 1) substr(h, d1 + 1, 1) substr(h, d2 + 1, 1) substr(h, d3 + 1, 1)
}

# Normalize an escaped V8 CSV field OR raw UTF-8 string (V8 writes raw UTF-8 in code-creation $7
# while escaping non-ASCII as \xHH/\uHHHH in script-source!) into canonical ASCII \uHHHH form.
function norm_esc_str(raw,   i, n, ch, nx, v, b0, b1, b2, b3, cp, hi, lo, out) {
  out = ""; n = length(raw); i = 1
  while (i <= n) {
    ch = substr(raw, i, 1)
    if (ch in ORD) {
      b0 = ORD[ch]
      if (b0 >= 192 && b0 <= 223 && i + 1 <= n && (substr(raw, i + 1, 1) in ORD)) {
        b1 = ORD[substr(raw, i + 1, 1)]
        cp = (b0 - 192) * 64 + (b1 - 128)
        out = out "\\u" hex4_str(cp); i += 2; continue
      } else if (b0 >= 224 && b0 <= 239 && i + 2 <= n && (substr(raw, i + 1, 1) in ORD) && (substr(raw, i + 2, 1) in ORD)) {
        b1 = ORD[substr(raw, i + 1, 1)]; b2 = ORD[substr(raw, i + 2, 1)]
        cp = (b0 - 224) * 4096 + (b1 - 128) * 64 + (b2 - 128)
        out = out "\\u" hex4_str(cp); i += 3; continue
      } else if (b0 >= 240 && b0 <= 247 && i + 3 <= n && (substr(raw, i + 1, 1) in ORD) && (substr(raw, i + 2, 1) in ORD) && (substr(raw, i + 3, 1) in ORD)) {
        b1 = ORD[substr(raw, i + 1, 1)]; b2 = ORD[substr(raw, i + 2, 1)]; b3 = ORD[substr(raw, i + 3, 1)]
        cp = (b0 - 240) * 262144 + (b1 - 128) * 4096 + (b2 - 128) * 64 + (b3 - 128) - 65536
        hi = 55296 + int(cp / 1024); lo = 56320 + (cp % 1024)
        out = out "\\u" hex4_str(hi) "\\u" hex4_str(lo); i += 4; continue
      }
      out = out "\\u" hex4_str(b0); i++; continue
    }
    if (ch != "\\") { out = out ch; i++; continue }
    if (i == n) { out = out "\\"; i++; continue }
    nx = substr(raw, i + 1, 1)
    if (nx == "n") { out = out "\n"; i += 2 }
    else if (nx == "r") { out = out "\r"; i += 2 }
    else if (nx == "t") { out = out "\t"; i += 2 }
    else if (nx == "\\") { out = out "\\"; i += 2 }
    else if (nx == "\"") { out = out "\""; i += 2 }
    else if (nx == "\047") { out = out "\047"; i += 2 }
    else if (nx == "x" && i + 3 <= n) {
      v = hex2(substr(raw, i + 2, 2))
      if (v < 0) { out = out ch; i++ }
      else if (v in CHR) { out = out CHR[v]; i += 4 }
      else { out = out "\\u" hex4_str(v); i += 4 }
    } else if (nx == "u" && i + 5 <= n) {
      v = hex4(substr(raw, i + 2, 4))
      if (v < 0) { out = out ch; i++ }
      else if (v in CHR) { out = out CHR[v]; i += 6 }
      else { out = out "\\u" hex4_str(v); i += 6 }
    } else {
      out = out ch; i++
    }
  }
  return out
}

# Sequential unescape of script-source per V8 csvparser.mjs rules (Q-CW-OFFSETS (a)):
# Populates U[0..ULEN-1] with EXACTLY one entry per UTF-16 code unit (matches code-source-info offsets!).
function unescape_units(raw,   i, n, ch, nx, v) {
  ULEN = 0; UNESC_ERR = ""
  n = length(raw); i = 1
  while (i <= n) {
    ch = substr(raw, i, 1)
    if (ch != "\\") {
      U[ULEN++] = ch; i++; continue
    }
    if (i == n) { UNESC_ERR = "dangling backslash at end of script-source"; return 0 }
    nx = substr(raw, i + 1, 1)
    if (nx == "n") { U[ULEN++] = "\n"; i += 2 }
    else if (nx == "r") { U[ULEN++] = "\r"; i += 2 }
    else if (nx == "t") { U[ULEN++] = "\t"; i += 2 }
    else if (nx == "\\") { U[ULEN++] = "\\"; i += 2 }
    else if (nx == "\"") { U[ULEN++] = "\""; i += 2 }
    else if (nx == "\047") { U[ULEN++] = "\047"; i += 2 }
    else if (nx == "x") {
      if (i + 3 > n) { UNESC_ERR = "truncated \\x escape"; return 0 }
      v = hex2(substr(raw, i + 2, 2))
      if (v < 0) { UNESC_ERR = "invalid \\x hex escape"; return 0 }
      U[ULEN++] = (v in CHR) ? CHR[v] : ("\\u" hex4_str(v))
      i += 4
    } else if (nx == "u") {
      if (i + 5 > n) { UNESC_ERR = "truncated \\u escape"; return 0 }
      v = hex4(substr(raw, i + 2, 4))
      if (v < 0) { UNESC_ERR = "invalid \\u hex escape"; return 0 }
      U[ULEN++] = (v in CHR) ? CHR[v] : ("\\u" hex4_str(v))
      i += 6
    } else {
      UNESC_ERR = "unknown csv escape \\" nx
      return 0
    }
  }
  return 1
}

# Nit 3: \u000b (VT) and \u000c (FF) match what unescape_units actually emits (dead "\f"/"\v" removed).
# Q-CW-LSPS (a) (cw-r3e): U+2028 / U+2029 are LineTerminators (is_nl) AND whitespace here, so lex sets bol and
# NL_WS on them, as V8 does (a following --> is an HTML close comment in .cjs; row 1 and ASI see the line break).
function is_ws(c) { return (c == " " || c == "\t" || c == "\r" || c == "\n" || c == "\\u000b" || c == "\\u000c" || c == "\\u00a0" || c == "\\ufeff" || c == "\\u2028" || c == "\\u2029") }
function is_nl(c) { return (c == "\n" || c == "\r" || c == "\\u2028" || c == "\\u2029") }
function is_id_start(c) {
  if (length(c) == 1) return (c ~ /^[A-Za-z_$]$/)
  return (substr(c, 1, 2) == "\\u" && !is_ws(c) && !is_nl(c) && !(c in UNI_ZS))
}
function is_id_part(c) {
  if (length(c) == 1) return (c ~ /^[A-Za-z0-9_$]$/)
  return (substr(c, 1, 2) == "\\u" && !is_ws(c) && !is_nl(c) && !(c in UNI_ZS))
}

function push_tok(kind, txt, s, e, dp,   mem, fa) {
  mem = 0; fa = 0
  if (kind == "ID") {
    # Row 2 member-name flag: an IdentifierName right after a . or ?. (cw-r3f FIX-2: `...` is ONE PUNC token, so the
    # flag is the token test alone, with no character look-behind)
    mem = (LT_K == "PUNC" && LT_T == ".") ? 1 : 0
    # for await ( record: the ID await directly after the ID for
    fa = (txt == "await" && LT_K == "ID" && LT_T == "for" && !LT_MEM) ? 1 : 0
  }
  if (RD) {
    rd_push(kind, txt, s, e, dp)
  } else {
    NTOK++
    TK_K[NTOK] = kind
    TK_T[NTOK] = txt
    TK_S[NTOK] = s
    TK_E[NTOK] = e
    TK_D[NTOK] = dp
  }
  if (kind == "ID") {
    PREV_REGEX = (txt in REGEX_KW) ? 1 : 0
  } else if (kind == "NUM" || kind == "STR" || kind == "TPL" || kind == "REGEX") {
    PREV_REGEX = 0
  } else if (txt == ")" || txt == "]" || txt == "++" || txt == "--") {
    PREV_REGEX = 0
  } else {
    PREV_REGEX = 1
  }
  # Last significant token (STATE); the gap flags restart after every token
  LT_K = kind; LT_T = txt; LT_S = s; LT_E = e
  LT_MEM = mem; LT_FA = fa; LT_SH = 0
  NL_WS = 0; NL_CM = 0
  NSTEP++
}

# A private per-reading token list + its STRUCTURE EVENTS (Q-CW-SLASHCLOSE (a); K10 Q-CW-SLASHBRACKET (a)).
# K7 (comment opens) and K9 (template opens) are recorded where the lexer scans them.
function rd_push(kind, txt, s, e, dp,   n) {
  n = ++RN[RD]
  RK_K[RD, n] = kind; RK_T[RD, n] = txt; RK_S[RD, n] = s; RK_E[RD, n] = e; RK_D[RD, n] = dp
  if (kind == "ID" && txt == "class") ev_add(1, s)
  else if (kind == "PUNC" && txt == "{") ev_add(2, s)
  else if (kind == "TPL_HEAD") ev_add(2, e - 2)
  else if ((kind == "PUNC" || kind == "TPL_TAIL") && txt == "}") ev_add(3, s)
  else if (kind == "PUNC" && txt == "(") ev_add(4, s)
  else if (kind == "PUNC" && txt == ")") ev_add(5, s)
  else if (kind == "PUNC" && txt == ";") ev_add(6, s)
  else if (kind == "STR") ev_add(8, s)
  else if (kind == "PUNC" && txt == "[") BAL++
  else if (kind == "PUNC" && txt == "]") {
    BAL--
    if (BAL < BMIN) { BMIN = BAL; ev_add(10, s) }
  }
}
function ev_add(k, o,   n) {
  n = ++EVN[RD]
  EVK[RD, n] = k; EVS[RD, n] = o
}

# Scan template literal body starting at pos (immediately after ` or template-closing }).
function scan_tpl(pos,   c, st) {
  st = pos
  while (pos < ULEN) {
    c = U[pos]
    if (c == "\\") {
      pos += 2
      if (pos > ULEN) { TOK_ERR = "unclosed escape in template literal"; return -1 }
      continue
    }
    if (c == "`") {
      push_tok("TPL", "`", st, pos + 1, DEPTH)
      return pos + 1
    }
    if (c == "$" && pos + 1 < ULEN && U[pos + 1] == "{") {
      push_tok("TPL_HEAD", "${", st, pos + 2, DEPTH)
      DEPTH++
      BTOP++
      BSTACK[BTOP] = "T"
      BHEAD[BTOP] = ""
      return pos + 2
    }
    pos++
  }
  TOK_ERR = "unclosed template literal"
  return -1
}

# Regex literal scan from the / at pos, bounded by lim; returns the end (after the flags) or -1 (TOK_ERR set).
# Q-CW-PREREAD2 (a): the flags are IdentifierPart units, read by is_id_part (the predicate the identifier scan
# uses), so the identifier of a DIV reading and the flags of an RE reading end at the same unit. A non-ASCII
# flag unit (a \uXXXX unit is_id_part accepts, or a raw high byte) cannot be classified exactly here: -2,
# TOK_ERR set, a refusal at every caller (step a never turns it into a division reading). V8 rejects every
# such flag.
function re_scan(pos, lim,   in_cc, closed) {
  pos++; in_cc = 0; closed = 0
  while (pos < lim) {
    if (U[pos] == "\\") {
      pos += 2
      if (pos > lim) { TOK_ERR = "unclosed escape in regex"; return -1 }
      continue
    }
    if (is_nl(U[pos])) { TOK_ERR = "unterminated regex literal"; return -1 }
    if (U[pos] == "[") { in_cc = 1; pos++; continue }
    if (U[pos] == "]") { in_cc = 0; pos++; continue }
    if (U[pos] == "/" && !in_cc) { pos++; closed = 1; break }
    pos++
  }
  if (!closed) { TOK_ERR = "unclosed regex literal"; return -1 }
  # Q-CW-PREREAD3 (a): a digit as the FIRST flag unit refuses (-2): there the DIV reading scans a NUM
  # ([0-9A-Za-z_.]), which can end at another unit than the flags (F-R3C-1: NUM `1a.` eats the `.`). A digit after
  # a first flag that is a letter, `$` or `_` stays a flag (the ID of the DIV reading ends where the flags end).
  if (pos < lim && U[pos] ~ /^[0-9]$/) { TOK_ERR = "digit-first regex flag " U[pos]; return -2 }
  while (pos < lim && is_id_part(U[pos])) {
    if (length(U[pos]) > 1) { TOK_ERR = "non-ASCII regex flag " U[pos]; return -2 }
    pos++
  }
  if (pos < lim && (U[pos] in ORD)) { TOK_ERR = "non-ASCII regex flag (raw byte)"; return -2 }
  return pos
}

# LINE: from p to the first LineTerminator (is_nl) after p, or to the end of input.
function line_end(p,   i) {
  for (i = p + 1; i < ULEN; i++) if (is_nl(U[i])) return i
  return ULEN
}

# cw-r3f FIX-1 (Q-CW-NUMDOT (a)): an exact ES2025 NumericLiteral from pos (a digit, or a . before a digit).
# Decimal with `_` separators (only between two digits), a . fraction (digits optional after an integer part), an
# exponent with an optional sign, a BigInt n after an integer part; 0x / 0o / 0b (+ separators, + n); legacy octal
# and 08 / 09 (no separators, no n; 08 / 09 may take a fraction / exponent) only in .cjs. Returns the end, or -1
# with TOK_ERR when an IdentifierStart, a digit or a backslash follows the literal (V8 rejects those too).
function is_dig(c) { return (length(c) == 1 && c ~ /^[0-9]$/) }
function rdx_dig(c, k) {
  if (length(c) != 1) return 0
  if (k == "d") return (c ~ /^[0-9]$/)
  if (k == "x") return (c ~ /^[0-9A-Fa-f]$/)
  if (k == "o") return (c ~ /^[0-7]$/)
  return (c == "0" || c == "1")
}
function sep_digits(p, k) {
  while (p < ULEN) {
    if (rdx_dig(U[p], k)) { p++; continue }
    if (U[p] == "_" && p > 0 && rdx_dig(U[p - 1], k) && p + 1 < ULEN && rdx_dig(U[p + 1], k)) { p++; continue }
    break
  }
  return p
}
function exp_part(p,   q) {
  if (p < ULEN && (U[p] == "e" || U[p] == "E")) {
    q = p + 1
    if (q < ULEN && (U[q] == "+" || U[q] == "-")) q++
    if (q < ULEN && is_dig(U[q])) return sep_digits(q, "d")
  }
  return p
}
function frac_exp(p) {
  if (p < ULEN && U[p] == ".") { p++; if (p < ULEN && is_dig(U[p])) p = sep_digits(p, "d") }
  return exp_part(p)
}
function num_end(p) {
  if (p < ULEN && (is_id_start(U[p]) || is_dig(U[p]) || U[p] == "\\")) {
    TOK_ERR = "identifier or digit directly after a number"; return -1
  }
  return p
}
function num_scan(pos,   c, k, p, oct) {
  c = U[pos]
  if (c == ".") return num_end(exp_part(sep_digits(pos + 1, "d")))
  if (c == "0" && pos + 1 < ULEN) {
    k = U[pos + 1]
    if (k == "x" || k == "X") k = "x"; else if (k == "o" || k == "O") k = "o"; else if (k == "b" || k == "B") k = "b"
    if ((k == "x" || k == "o" || k == "b") && pos + 2 < ULEN && rdx_dig(U[pos + 2], k)) {
      p = sep_digits(pos + 2, k)
      if (p < ULEN && U[p] == "n") p++
      return num_end(p)
    }
    if (is_dig(U[pos + 1])) {
      if (!SCR_CJS) return num_end(pos + 1)
      p = pos + 1; oct = 1
      while (p < ULEN && is_dig(U[p])) { if (U[p] == "8" || U[p] == "9") oct = 0; p++ }
      if (oct) return num_end(p)
      return num_end(frac_exp(p))
    }
    p = pos + 1
  } else p = sep_digits(pos, "d")
  if (p < ULEN && U[p] == "n") return num_end(p + 1)
  return num_end(frac_exp(p))
}

# The / FAST PATH (Q-CW-SLASH / SLASH2 / SLASH3 (a)), rows in order; the first row that matches decides.
# Returns "DIV", "RE", "ERR" (TOK_ERR set, class slash) or "" (undecided: step a, then the agreement check).
function slash_route() {
  # Row 1 (Q-CW-SLASH3 (a)): a division-settling previous token, a LineTerminator in whitespace or in a /* */ comment
  if ((LT_K == "PRIV" || (LT_K == "ID" && LT_MEM) || (LT_K != "" && !PREV_REGEX)) && (NL_WS || NL_CM)) return sl_refuse("LineTerminator between a division token and /", 0)
  # Row 2 (Q-CW-SLASH2 (a)): exact settles; the member-name settle precedes every keyword rule
  if (LT_K == "PRIV") return "DIV"
  if (LT_K == "ID" && LT_MEM) return "DIV"
  if (LT_K == "ID" && LT_T == "extends") return "RE"
  # Row 2 (Q-CW-RCNEWREF (a)): division settles, only when no LineTerminator lies between the token and the /.
  # Row 1 refuses that case first and returns in every mode (the C.3 AGREE-ONLY control included), so this guard
  # is redundant; keeps the ruled condition visible.
  if (!NL_WS && !NL_CM) {
    if (LT_K == "ID" && !(LT_T in REGEX_KW)) return "DIV"
    if (LT_K == "NUM" || LT_K == "STR" || LT_K == "TPL" || LT_K == "REGEX") return "DIV"
    if (LT_K == "PUNC" && LT_T == "]") return "DIV"
    if (LT_K == "PUNC" && LT_T == ")" && !LT_SH) return "DIV"
  }
  # Row 2 (Q-CW-FB1 (b)): regex settles after = ( , and the closed operator list RE_OPS
  if (LT_K == "PUNC" && (LT_T in RE_OPS)) return "RE"
  # Row 3 (Q-CW-SLASH / SLASH2 (a)): refuse
  if (LT_K == "PUNC" && LT_T == "}") return sl_refuse("after }", 1)
  if (LT_K == "PUNC" && LT_T == ")" && LT_SH) return sl_refuse("after statement-head )", 1)
  if (LT_K == "PUNC" && LT_T == "++") return sl_refuse("after ++", 1)
  if (LT_K == "PUNC" && LT_T == "--") return sl_refuse("after --", 1)
  if (LT_K == "ID" && LT_T == "of") return sl_refuse("after of", 1)
  if (SCR_CJS && LT_K == "ID" && LT_T == "await") return sl_refuse("after .cjs await", 1)
  if (SCR_CJS && LT_K == "ID" && LT_T == "yield") return sl_refuse("after .cjs yield", 1)
  return ""
}
# A fast-path refusal (rows 1 and 3); a row-3 refusal met inside a reading names that reading.
function sl_refuse(why, r3) {
  TOK_ERR = (RD && r3) ? ("slash: in the " RNAME[RD] " reading: " why) : ("slash: " why)
  return "ERR"
}

# Lexer STATE save / load (slot 1 = reading DIV, slot 2 = reading RE).
function st_save(r,   i, s) {
  RS_POS[r] = LX_POS; RS_BOL[r] = LX_BOL; RS_DEP[r] = DEPTH; RS_PR[r] = PREV_REGEX
  RS_LK[r] = LT_K; RS_LT[r] = LT_T; RS_LS[r] = LT_S; RS_LE[r] = LT_E
  RS_MEM[r] = LT_MEM; RS_SH[r] = LT_SH; RS_FA[r] = LT_FA; RS_NW[r] = NL_WS; RS_NC[r] = NL_CM
  RS_BAL[r] = BAL; RS_BMIN[r] = BMIN
  s = ""
  for (i = 1; i <= BTOP; i++) s = s BSTACK[i] BHEAD[i] "|"
  RS_FST[r] = s; RS_TOP[r] = BTOP
}
function st_load(r,   i, parts) {
  LX_POS = RS_POS[r]; LX_BOL = RS_BOL[r]; DEPTH = RS_DEP[r]; PREV_REGEX = RS_PR[r]
  LT_K = RS_LK[r]; LT_T = RS_LT[r]; LT_S = RS_LS[r]; LT_E = RS_LE[r]
  LT_MEM = RS_MEM[r]; LT_SH = RS_SH[r]; LT_FA = RS_FA[r]; NL_WS = RS_NW[r]; NL_CM = RS_NC[r]
  BAL = RS_BAL[r]; BMIN = RS_BMIN[r]
  BTOP = RS_TOP[r]
  split(RS_FST[r], parts, "|")
  for (i = 1; i <= BTOP; i++) { BSTACK[i] = substr(parts[i], 1, 1); BHEAD[i] = substr(parts[i], 2) }
}

# Step c RESYNC: both readings just emitted the same token (kind, text, start, end) and their STATEs are equal.
function rd_resync() {
  if (RS_POS[1] != RS_POS[2]) return 0
  if (RS_LK[1] != RS_LK[2] || RS_LT[1] != RS_LT[2] || RS_LS[1] != RS_LS[2] || RS_LE[1] != RS_LE[2]) return 0
  if (RS_FST[1] != RS_FST[2]) return 0
  if (RS_BAL[1] != RS_BAL[2]) return 0
  if (RS_MEM[1] != RS_MEM[2]) return 0
  if (RS_SH[1] != RS_SH[2]) return 0
  if (RS_FA[1] != RS_FA[2]) return 0
  return 1
}

# Advance reading r by one token. 1 = a token; 0 = refusal (TOK_ERR names the route).
function rd_step(r,   rc) {
  RD = r; st_load(r)
  rc = lex(1)
  if (rc == 1) { st_save(r); return 1 }
  if (rc == 2) { TOK_ERR = "slash: no resync on the line"; return 0 }
  return rd_err(r)
}
# Step d: a reading error is a nested / or row-3 refusal (already named), the LINE end (the reading runs on a
# LINE-bounded copy of the input, so every "unclosed ..." error is the LINE end or EOF), or a scan error.
function rd_err(r) {
  if (substr(TOK_ERR, 1, 7) == "slash: ") return 0
  if (substr(TOK_ERR, 1, 9) == "unclosed ") { TOK_ERR = "slash: no resync on the line"; return 0 }
  return ag_scanerr(r)
}
function ag_scanerr(r) {
  TOK_ERR = "slash: scan error in the " RNAME[r] " reading: " TOK_ERR; return 0
}

# Step e AGREE: the same STRUCTURE EVENTS (count, and kind + start offset at each index) inside the WINDOW.
function ag_events(   i, n1, n2, k, o) {
  n1 = 0; n2 = 0
  for (i = 1; i <= EVN[1]; i++) if (EVK[1, i] in KCMP) { n1++; F1K[n1] = EVK[1, i]; F1S[n1] = EVS[1, i] }
  for (i = 1; i <= EVN[2]; i++) if (EVK[2, i] in KCMP) { n2++; F2K[n2] = EVK[2, i]; F2S[n2] = EVS[2, i] }
  for (i = 1; i <= n1 || i <= n2; i++) {
    if (i <= n1 && i <= n2 && F1K[i] == F2K[i] && F1S[i] == F2S[i]) continue
    if (i > n2 || (i <= n1 && F1S[i] <= F2S[i])) { k = F1K[i]; o = F1S[i] } else { k = F2K[i]; o = F2S[i] }
    TOK_ERR = "slash: structure differs: K" k " at " o
    return 0
  }
  return 1
}

# Step f: the main token stream takes reading r and resumes at the WINDOW end in the STATE of that reading.
function ag_take(r,   i) {
  st_load(r)
  for (i = 1; i <= RN[r]; i++) {
    NTOK++
    TK_K[NTOK] = RK_K[r, i]; TK_T[NTOK] = RK_T[r, i]; TK_S[NTOK] = RK_S[r, i]; TK_E[NTOK] = RK_E[r, i]; TK_D[NTOK] = RK_D[r, i]
  }
  return 1
}

# The AGREEMENT CHECK (Q-CW-SLASHCLOSE (a)) for a / at p that the FAST PATH does not decide and step a leaves
# with an RE reading. Nonzero = accepted (main state = the STATE of the taken reading at the WINDOW end).
function agree(p,   rc) {
  ULEN_MAIN = ULEN
  rc = ag_run(p)
  RD = 0; ULEN = ULEN_MAIN
  return rc
}
function ag_run(p,   e, a, b, rc) {
  SF_PR = PREV_REGEX
  RD_LIM = line_end(p)
  RN[1] = 0; RN[2] = 0; EVN[1] = 0; EVN[2] = 0
  BAL = 0; BMIN = 0
  st_save(1); st_save(2)
  ULEN = RD_LIM
  # READING DIV lexes p as the punctuator /
  RD = 1; st_load(1)
  push_tok("PUNC", "/", p, p + 1, DEPTH); LX_POS = p + 1; LX_BOL = 0
  st_save(1)
  # READING RE lexes p as a regex literal
  RD = 2; st_load(2)
  e = re_scan(p, ULEN)
  if (e < 0) return rd_err(2)
  push_tok("REGEX", "/", p, e, DEPTH); LX_POS = e; LX_BOL = 0
  st_save(2)
  # Step b: lockstep, always the reading whose last token ends first (both on a tie)
  while (!rd_resync()) {
    a = RS_LE[1]; b = RS_LE[2]
    if (a <= b) { rc = rd_step(1); if (rc != 1) return rc }
    if (b <= a) { rc = rd_step(2); if (rc != 1) return rc }
  }
  if (!ag_events()) return 0
  return ag_take(SF_PR ? 2 : 1)
}

# O(N) fail-closed JS tokenizer over UTF-16 unit array U[0..ULEN-1].
function tokenize(   pos, bol, i) {
  NTOK = 0; TOK_ERR = ""
  DEPTH = 0; BTOP = 0; PREV_REGEX = 1
  RD = 0; LT_K = ""; LT_T = ""; LT_S = -1; LT_E = 0; LT_MEM = 0; LT_SH = 0; LT_FA = 0; NL_WS = 0; NL_CM = 0
  pos = 0; bol = 1

  # Hashbang (#!) at offset 0
  if (ULEN >= 2 && U[0] == "#" && U[1] == "!") {
    pos = 2
    while (pos < ULEN && !is_nl(U[pos])) pos++
  }

  LX_POS = pos; LX_BOL = bol
  if (!lex(0)) return 0
  for (i = 1; i <= BTOP; i++) if (BSTACK[i] != "P") { TOK_ERR = "unclosed brace at EOF"; return 0 }
  if (BTOP != 0) { TOK_ERR = "unclosed paren at EOF"; return 0 }
  return 1
}

# One lexer for the main stream and both readings of the agreement check. step 0: lex to the end (main);
# step 1: stop after one token (a reading). Returns 1 (a token, step mode), 2 (end of input), 0 (TOK_ERR).
function lex(step,   pos, bol, c, nx, st, txt, q, rt, hd, sh, e) {
  pos = LX_POS; bol = LX_BOL; NSTEP = 0
  while (pos < ULEN) {
    if (step && NSTEP) break
    c = U[pos]

    # Whitespace & newlines
    if (is_ws(c)) {
      if (is_nl(c)) { bol = 1; NL_WS = 1 }
      pos++; continue
    }

    # Nit 2: refuse Unicode Zs space separators in code (cannot smuggle a hidden class keyword)
    if (c in UNI_ZS) {
      TOK_ERR = "unsupported Unicode space separator " c
      return 0
    }

    # Single-line // comment
    if (c == "/" && pos + 1 < ULEN && U[pos + 1] == "/") {
      if (RD) ev_add(7, pos)
      pos += 2
      while (pos < ULEN && !is_nl(U[pos])) pos++
      continue
    }

    # Block /* ... */ comment
    if (c == "/" && pos + 1 < ULEN && U[pos + 1] == "*") {
      if (RD) ev_add(7, pos)
      pos += 2
      while (pos + 1 < ULEN && !(U[pos] == "*" && U[pos + 1] == "/")) {
        if (is_nl(U[pos])) { bol = 1; NL_CM = 1 }
        pos++
      }
      if (pos + 1 >= ULEN) { TOK_ERR = "unclosed block comment"; return 0 }
      pos += 2; continue
    }

    # Blocker 6: HTML-like comments allowed ONLY in .cjs; refused fail-closed outside .cjs
    if (c == "<" && pos + 3 < ULEN && U[pos + 1] == "!" && U[pos + 2] == "-" && U[pos + 3] == "-") {
      if (!SCR_CJS) { TOK_ERR = "HTML-like comment outside .cjs"; return 0 }
      if (RD) ev_add(7, pos)
      pos += 4
      while (pos < ULEN && !is_nl(U[pos])) pos++
      continue
    }
    if (bol && c == "-" && pos + 2 < ULEN && U[pos + 1] == "-" && U[pos + 2] == ">") {
      if (!SCR_CJS) { TOK_ERR = "HTML-like comment outside .cjs"; return 0 }
      if (RD) ev_add(7, pos)
      pos += 3
      while (pos < ULEN && !is_nl(U[pos])) pos++
      continue
    }
    bol = 0

    # Strings '\''...'\'' and "..."
    if (c == "\047" || c == "\"") {
      q = c; st = pos; pos++
      while (pos < ULEN && U[pos] != q) {
        if (U[pos] == "\\") {
          pos += 2
          if (pos > ULEN) { TOK_ERR = "unclosed escape in string"; return 0 }
          continue
        }
        if (is_nl(U[pos])) { TOK_ERR = "unterminated string literal"; return 0 }
        pos++
      }
      if (pos >= ULEN) { TOK_ERR = "unclosed string literal"; return 0 }
      push_tok("STR", q, st, pos + 1, DEPTH)
      pos++; continue
    }

    # Template literal `...`
    if (c == "`") {
      if (RD) ev_add(9, pos)
      pos = scan_tpl(pos + 1)
      if (pos < 0) return 0
      continue
    }

    # The / decision: Q-CW-SLASH / SLASH2 / SLASH3 (a) FAST PATH, else the Q-CW-SLASHCLOSE (a) AGREEMENT CHECK
    if (c == "/") {
      rt = slash_route()
      if (rt == "ERR") return 0
      if (rt == "") {
        # Step a: no RE reading when the regex scan does not close before the end of the LINE -> division
        e = re_scan(pos, line_end(pos))
        # Q-CW-PREREAD2 / PREREAD3 (a): an unclassifiable or digit-first flag refuses (-2); only a scan that does not
        # close is division
        if (e == -2) return 0
        if (e < 0) { TOK_ERR = ""; rt = "DIV" }
        # Step b: inside a reading a further / is decided by the FAST PATH and step a only
        else if (RD) { TOK_ERR = "slash: nested / in a window"; return 0 }
        else {
          LX_POS = pos; LX_BOL = bol
          if (!agree(pos)) return 0
          pos = LX_POS; bol = LX_BOL
          continue
        }
      }
      if (rt == "RE") {
        e = re_scan(pos, ULEN)
        if (e < 0) return 0
        push_tok("REGEX", "/", pos, e, DEPTH)
        pos = e
        continue
      }
    }

    # cw-r3f FIX-3 (Q-CW-IDESC (a)): a backslash in code refuses. Strings, templates, regex literals and comments
    # consume their own backslashes in their scanners, so one that reaches this point is in code (an identifier
    # escape, or a stray one). Inside an agreement reading it is a scan error (S13 / S14).
    if (c == "\\") { TOK_ERR = "escape sequence in code"; return 0 }

    # Identifiers & private identifiers (#name)
    if (c == "#" && pos + 1 < ULEN && is_id_start(U[pos + 1])) {
      st = pos; txt = "#"; pos++
      while (pos < ULEN && is_id_part(U[pos])) { txt = txt U[pos]; pos++ }
      push_tok("PRIV", txt, st, pos, DEPTH)
      continue
    }
    if (is_id_start(c)) {
      st = pos; txt = ""
      while (pos < ULEN && is_id_part(U[pos])) { txt = txt U[pos]; pos++ }
      push_tok("ID", txt, st, pos, DEPTH)
      continue
    }

    # Numbers (cw-r3f FIX-1, Q-CW-NUMDOT (a)): an exact ES2025 NumericLiteral (num_scan); an IdentifierStart, digit
    # or backslash right after it refuses
    if (c ~ /^[0-9]$/ || (c == "." && pos + 1 < ULEN && U[pos + 1] ~ /^[0-9]$/)) {
      st = pos
      pos = num_scan(pos)
      if (pos < 0) return 0
      push_tok("NUM", "0", st, pos, DEPTH)
      continue
    }

    # Braces (tracking regular vs template ${...} frames)
    if (c == "{") {
      push_tok("PUNC", "{", pos, pos + 1, DEPTH)
      DEPTH++
      BTOP++
      BSTACK[BTOP] = "B"
      BHEAD[BTOP] = ""
      pos++; continue
    }
    if (c == "}") {
      if (BTOP <= 0) { TOK_ERR = "unmatched closing brace }"; return 0 }
      if (BSTACK[BTOP] == "P") { TOK_ERR = "closer } does not match the open frame"; return 0 }
      DEPTH--
      if (BSTACK[BTOP] == "T") {
        BTOP--
        push_tok("TPL_TAIL", "}", pos, pos + 1, DEPTH)
        pos = scan_tpl(pos + 1)
        if (pos < 0) return 0
        continue
      }
      BTOP--
      push_tok("PUNC", "}", pos, pos + 1, DEPTH)
      pos++; continue
    }

    # Parens (Q-CW-SLASH (a) paren-keyword stack): a ( frame records an if / while / for / with / for await head
    if (c == "(") {
      hd = ""
      if (LT_K == "ID" && !LT_MEM && (LT_T in HEAD_KW)) hd = LT_T
      if (LT_K == "ID" && !LT_MEM && LT_T == "await" && LT_FA) hd = "for await"
      push_tok("PUNC", "(", pos, pos + 1, DEPTH)
      BTOP++; BSTACK[BTOP] = "P"; BHEAD[BTOP] = hd
      pos++; continue
    }
    if (c == ")") {
      if (BTOP <= 0) { TOK_ERR = "unmatched closing paren )"; return 0 }
      if (BSTACK[BTOP] != "P") { TOK_ERR = "closer ) does not match the open frame"; return 0 }
      sh = (BHEAD[BTOP] != ""); BTOP--
      push_tok("PUNC", ")", pos, pos + 1, DEPTH)
      LT_SH = sh
      pos++; continue
    }

    # cw-r3f FIX-2 (Q-CW-NUMDOT / HEADER (a)): `...` is ONE PUNC token (a spread or rest, never a member dot)
    if (c == "." && pos + 2 < ULEN && U[pos + 1] == "." && U[pos + 2] == ".") {
      push_tok("PUNC", "...", pos, pos + 3, DEPTH)
      pos += 3; continue
    }
    # cw-r3f FIX-1 (Q-CW-NUMDOT (a)): a PUNC . right after a NUM token (whitespace / comments between included) refuses
    if (c == "." && LT_K == "NUM") { TOK_ERR = "member access on a numeric literal"; return 0 }

    # Two-char punctuators relevant to JS grammar
    if (pos + 1 < ULEN) {
      nx = c U[pos + 1]
      if (nx == "=>" || nx == "++" || nx == "--" || nx == "==" || nx == "!=" || nx == "<=" || nx == ">=") {
        push_tok("PUNC", nx, pos, pos + 2, DEPTH)
        pos += 2; continue
      }
    }

    push_tok("PUNC", c, pos, pos + 1, DEPTH)
    pos++
  }
  LX_POS = pos; LX_BOL = bol
  if (step && NSTEP) return 1
  return 2
}

# Helpers for Q-CW-V24INIT (a) positive class-body element parser
function has_nl_between(t1, t2,   p) {
  for (p = TK_E[t1]; p < TK_S[t2]; p++) {
    if (is_nl(U[p])) return 1
  }
  return 0
}

function skip_balanced(idx, op, cl, limit,   d, j) {
  if (idx >= limit || TK_T[idx] != op) return -1
  d = 0
  for (j = idx; j < limit; j++) {
    if (TK_T[j] == op) d++
    else if (TK_T[j] == cl) {
      d--
      if (d == 0) return j
    }
  }
  return -1
}

function skip_brace(idx, limit,   j, wd) {
  if (idx >= limit || TK_T[idx] != "{") return -1
  wd = TK_D[idx]
  for (j = idx + 1; j < limit; j++) {
    if (TK_T[j] == "}" && TK_D[j] == wd) return j
  }
  return -1
}

function parse_prop_name(idx, limit) {
  if (idx >= limit) return -1
  if (TK_T[idx] == "[") return skip_balanced(idx, "[", "]", limit)
  if (TK_K[idx] == "ID" || TK_K[idx] == "PRIV" || TK_K[idx] == "STR" || TK_K[idx] == "NUM") return idx
  return -1
}

function record_field_elem(is_st, es, ee) {
  if (is_st) {
    if (stat_n == 0) stat_first_s = es
    stat_last_e = ee
    stat_n++
  } else {
    if (inst_n == 0) inst_first_s = es
    inst_last_e = ee
    inst_n++
  }
}

# Parse top-level class body elements inside (cls_b0_tok, cls_b1_tok) per Q-CW-V24INIT (a).
# Populates: has_exp_ctor, ctor_paren_s, ctor_body_e,
#            inst_n, inst_first_s, inst_last_e,
#            stat_n, stat_first_s, stat_last_e.
# Returns 1 on valid class body, 0 on fail-closed error (sets BODY_ERR).
function parse_class_body(   t, cur, nxt, ne, cp, cb, p, pd, bd, is_st, es, ee, pt, ck, ct, closed) {
  BODY_ERR = ""
  has_exp_ctor = 0; ctor_paren_s = -1; ctor_body_e = -1
  inst_n = 0; inst_first_s = -1; inst_last_e = -1
  stat_n = 0; stat_first_s = -1; stat_last_e = -1

  t = cls_b0_tok + 1
  while (t < cls_b1_tok) {
    if (TK_T[t] == ";") { t++; continue }

    is_st = 0; es = TK_S[t]; cur = t
    # Optional `static` modifier (not followed by =, ;, (, or })
    if (TK_K[cur] == "ID" && TK_T[cur] == "static") {
      nxt = cur + 1
      if (nxt < cls_b1_tok && TK_T[nxt] != "=" && TK_T[nxt] != ";" && TK_T[nxt] != "(" && TK_T[nxt] != "}") {
        is_st = 1
        cur = nxt
        # Static initialization block: `static { ... }`
        if (TK_T[cur] == "{") {
          cb = skip_brace(cur, cls_b1_tok)
          if (cb < 0) { BODY_ERR = "unclosed static block"; return 0 }
          record_field_elem(1, es, TK_E[cb])
          t = cb + 1
          continue
        }
      }
    }

    # Generator method: `*name(...) { ... }`
    if (TK_T[cur] == "*") {
      ne = parse_prop_name(cur + 1, cls_b1_tok)
      if (ne < 0 || ne + 1 >= cls_b1_tok || TK_T[ne + 1] != "(") { BODY_ERR = "malformed generator method"; return 0 }
      cp = skip_balanced(ne + 1, "(", ")", cls_b1_tok)
      if (cp < 0 || cp + 1 >= cls_b1_tok || TK_T[cp + 1] != "{") { BODY_ERR = "malformed generator method body"; return 0 }
      cb = skip_brace(cp + 1, cls_b1_tok)
      if (cb < 0) { BODY_ERR = "unclosed generator method body"; return 0 }
      t = cb + 1
      continue
    }

    # Async method or async generator: `async [*] name(...) { ... }` (no newline after async)
    if (TK_K[cur] == "ID" && TK_T[cur] == "async" && cur + 1 < cls_b1_tok && !has_nl_between(cur, cur + 1)) {
      if (TK_T[cur + 1] == "*") {
        ne = parse_prop_name(cur + 2, cls_b1_tok)
        if (ne < 0 || ne + 1 >= cls_b1_tok || TK_T[ne + 1] != "(") { BODY_ERR = "malformed async generator method"; return 0 }
        cp = skip_balanced(ne + 1, "(", ")", cls_b1_tok)
        if (cp < 0 || cp + 1 >= cls_b1_tok || TK_T[cp + 1] != "{") { BODY_ERR = "malformed async generator body"; return 0 }
        cb = skip_brace(cp + 1, cls_b1_tok)
        if (cb < 0) { BODY_ERR = "unclosed async generator body"; return 0 }
        t = cb + 1
        continue
      } else if (TK_T[cur + 1] != "(" && TK_T[cur + 1] != "=" && TK_T[cur + 1] != ";" && TK_T[cur + 1] != "}") {
        ne = parse_prop_name(cur + 1, cls_b1_tok)
        if (ne > 0 && ne + 1 < cls_b1_tok && TK_T[ne + 1] == "(") {
          cp = skip_balanced(ne + 1, "(", ")", cls_b1_tok)
          if (cp < 0 || cp + 1 >= cls_b1_tok || TK_T[cp + 1] != "{") { BODY_ERR = "malformed async method body"; return 0 }
          cb = skip_brace(cp + 1, cls_b1_tok)
          if (cb < 0) { BODY_ERR = "unclosed async method body"; return 0 }
          t = cb + 1
          continue
        }
      }
    }

    # Getter / setter accessor: `get|set name(...) { ... }`
    if (TK_K[cur] == "ID" && (TK_T[cur] == "get" || TK_T[cur] == "set") && cur + 1 < cls_b1_tok) {
      if (TK_T[cur + 1] != "(" && TK_T[cur + 1] != "=" && TK_T[cur + 1] != ";" && TK_T[cur + 1] != "}") {
        ne = parse_prop_name(cur + 1, cls_b1_tok)
        if (ne > 0 && ne + 1 < cls_b1_tok && TK_T[ne + 1] == "(") {
          cp = skip_balanced(ne + 1, "(", ")", cls_b1_tok)
          if (cp < 0 || cp + 1 >= cls_b1_tok || TK_T[cp + 1] != "{") { BODY_ERR = "malformed accessor body"; return 0 }
          cb = skip_brace(cp + 1, cls_b1_tok)
          if (cb < 0) { BODY_ERR = "unclosed accessor body"; return 0 }
          t = cb + 1
          continue
        }
      }
    }

    # Regular method, constructor, or field definition
    ne = parse_prop_name(cur, cls_b1_tok)
    if (ne < 0) { BODY_ERR = "unexpected class element token " TK_T[cur]; return 0 }
    nxt = ne + 1

    # Method or explicit constructor
    if (nxt < cls_b1_tok && TK_T[nxt] == "(") {
      cp = skip_balanced(nxt, "(", ")", cls_b1_tok)
      if (cp < 0 || cp + 1 >= cls_b1_tok || TK_T[cp + 1] != "{") { BODY_ERR = "malformed method body"; return 0 }
      cb = skip_brace(cp + 1, cls_b1_tok)
      if (cb < 0) { BODY_ERR = "unclosed method body"; return 0 }
      if (!is_st && cur == ne && TK_K[cur] == "ID" && TK_T[cur] == "constructor") {
        if (has_exp_ctor) { BODY_ERR = "duplicate explicit constructor"; return 0 }
        has_exp_ctor = 1
        ctor_paren_s = TK_S[nxt]
        ctor_body_e = TK_E[cb]
      }
      t = cb + 1
      continue
    }

    # Field definition with initializer: `<name> = <expr>`
    if (nxt < cls_b1_tok && TK_T[nxt] == "=") {
      p = nxt + 1
      if (p >= cls_b1_tok) { BODY_ERR = "missing field initializer"; return 0 }
      pd = 0; bd = 0; closed = 0
      while (p < cls_b1_tok) {
        if (TK_D[p] > cls_depth) { p++; continue }
        # Check ASI boundary at top level of class body
        if (pd == 0 && bd == 0 && p > nxt + 1 && has_nl_between(p - 1, p)) {
          pt = TK_T[p - 1]; ck = TK_K[p]; ct = TK_T[p]
          if (!(pt in NO_EXPR_END) && (ck == "PRIV" || ck == "STR" || ck == "NUM" || (ck == "ID" && ct != "in" && ct != "instanceof"))) {
            ee = TK_E[p - 1]
            record_field_elem(is_st, es, ee)
            t = p
            closed = 1
            break
          }
        }
        if (TK_T[p] == ";" && pd == 0 && bd == 0) {
          if (p == nxt + 1) { BODY_ERR = "empty field initializer"; return 0 }
          ee = TK_E[p - 1]
          record_field_elem(is_st, es, ee)
          t = p + 1
          closed = 1
          break
        }
        if (TK_T[p] == "(") pd++
        else if (TK_T[p] == ")") { if (pd <= 0) { BODY_ERR = "unmatched ) in field initializer"; return 0 }; pd-- }
        else if (TK_T[p] == "[") bd++
        else if (TK_T[p] == "]") { if (bd <= 0) { BODY_ERR = "unmatched ] in field initializer"; return 0 }; bd-- }
        p++
      }
      if (!closed) {
        if (pd != 0 || bd != 0) { BODY_ERR = "unclosed paren/bracket in field initializer"; return 0 }
        ee = TK_E[p - 1]
        record_field_elem(is_st, es, ee)
        t = cls_b1_tok
      }
      continue
    }

    # Uninitialized field definition: `<name>;` or `<name>\n...` or `<name> }`
    ee = TK_E[ne]
    record_field_elem(is_st, es, ee)
    if (nxt < cls_b1_tok && TK_T[nxt] == ";") {
      t = nxt + 1
    } else if (nxt == cls_b1_tok || has_nl_between(ne, nxt)) {
      t = nxt
    } else {
      BODY_ERR = "unexpected token after field name " TK_T[nxt]
      return 0
    }
  }
  return 1
}

# Parse target name match in code-creation $7 (`<name> <url>:<line>:<col>`)
function match_target_cc(name_loc,   pfx, pl, norm_nl, rest) {
  norm_nl = norm_esc_str(name_loc)
  pfx = TARGET_NORM " "
  pl = length(pfx)
  if (substr(norm_nl, 1, pl) != pfx) return ""
  rest = substr(norm_nl, pl + 1)
  if (substr(rest, 1, 1) == "/" || substr(rest, 1, 8) == "file:///") return rest
  return ""
}

BEGIN {
  FS = ","
  init_tables()
  target = ENVIRON["CW_TARGET"]
  TARGET_NORM = norm_esc_str(target)
  n_locs = 0; n_scrs = 0; n_cc = 0; last_cc = 0
  LOG_ERR = ""
}

$1 == "script-source" {
  last_cc = 0
  if (NF != 4 || $2 !~ /^[0-9]+$/) {
    if (LOG_ERR == "") LOG_ERR = "malformed script-source at line " NR
    next
  }
  u_norm = norm_esc_str($3)
  # Blocker 4: conflicting duplicate script-source rows for one sid -> LOG_ERR
  if (($2 in ss_seen) && (ss_raw[$2] != $4 || ss_url[$2] != u_norm)) {
    if (LOG_ERR == "") LOG_ERR = "conflicting script-source rows for sid " $2
    next
  }
  ss_url[$2] = u_norm
  ss_raw[$2] = $4
  ss_seen[$2] = 1
  next
}

# Blocker 3: reset last_cc on EVERY code-creation; target JS rule sets last_cc = n_cc
$1 == "code-creation" {
  last_cc = 0
  if ($2 != "JS") next
  # Nit 5: malformed JS code-creation -> LOG_ERR
  if (NF != 9 || $5 !~ /^0x[0-9a-fA-F]+$/ || length($5) > 15 || $6 !~ /^[0-9]+$/) {
    if (LOG_ERR == "") LOG_ERR = "malformed JS code-creation at line " NR
    next
  }
  floc = match_target_cc($7)
  if (floc == "") next
  addr = $5
  scr = floc; sub(/:[0-9]+:[0-9]+$/, "", scr)
  if (!(floc in loc_idx)) {
    n_locs++
    loc_idx[floc] = n_locs
    locs[n_locs] = floc
    loc_scr[n_locs] = scr
  }
  li = loc_idx[floc]
  if (!(scr in seen_scr)) { seen_scr[scr] = 1; n_scrs++; the_scr = scr }
  n_cc++
  cc_addr[n_cc] = addr
  cc_li[n_cc] = li
  cc_has_csi[n_cc] = 0
  last_cc = n_cc
  next
}

$1 == "code-move" {
  last_cc = 0
  # Nit 5: malformed code-move -> LOG_ERR
  if (NF != 3 || $2 !~ /^0x[0-9a-fA-F]+$/ || $3 !~ /^0x[0-9a-fA-F]+$/ || length($2) > 15 || length($3) > 15) {
    if (LOG_ERR == "") LOG_ERR = "malformed code-move at line " NR
    next
  }
  next
}

# Blocker 3: accept code-source-info ONLY when directly tied to last_cc with matching address
$1 == "code-source-info" {
  if (last_cc > 0 && $2 == cc_addr[last_cc]) {
    if (NF < 5 || $3 !~ /^[0-9]+$/ || $4 !~ /^[0-9]+$/ || $5 !~ /^[0-9]+$/) {
      if (LOG_ERR == "") LOG_ERR = "malformed code-source-info at line " NR
      next
    }
    if (!cc_has_csi[last_cc]) {
      cc_has_csi[last_cc] = 1
      cc_sid[last_cc] = $3
      cc_s[last_cc] = $4 + 0
      cc_e[last_cc] = $5 + 0
    } else if (cc_sid[last_cc] != $3 || cc_s[last_cc] != $4 + 0 || cc_e[last_cc] != $5 + 0) {
      if (LOG_ERR == "") LOG_ERR = "conflicting code-source-info rows for " $2 " at line " NR
    }
  }
  next
}

# The body { of a class header, scanned from token j0 at header depth d. chk 0 = the 9648ef9e scan (the first { at
# paren / bracket balance 0 and depth d). chk 1 = cw-r3f FIX-5 (Q-CW-HERITAGE (a)), the heritage allowlist: at
# balance 0 only an ID other than class / function / new / async / await / yield, a PUNC `.`, `?` + `.`, or a ( / [
# that opens a balanced group with free contents; the { must not be the first heritage token (an empty heritage
# is an object literal, never the body). Returns the { token, -1 at EOF, or -2 with HER_TOK = the refused token.
# Groups are free, but the header loop still visits every token, so a same-name class inside one is counted
# (VERIFY-fable D-5).
function body_open(j0, d, chk,   j, pd, bd, tt, k) {
  pd = 0; bd = 0
  for (j = j0; j <= NTOK; j++) {
    tt = TK_T[j]; k = TK_K[j]
    if (k == "PUNC" && tt == "{" && pd == 0 && bd == 0 && TK_D[j] == d) {
      if (chk && j == j0) { HER_TOK = tt; return -2 }
      return j
    }
    if (tt == "(") pd++
    else if (tt == ")") pd--
    else if (tt == "[") bd++
    else if (tt == "]") bd--
    else if (chk && pd == 0 && bd == 0) {
      if (k == "ID" && !(tt in HER_NO)) continue
      if (k == "PUNC" && tt == ".") continue
      if (k == "PUNC" && tt == "?" && j + 1 <= NTOK && TK_K[j + 1] == "PUNC" && TK_T[j + 1] == ".") { j++; continue }
      HER_TOK = tt; return -2
    }
    if (chk && (pd < 0 || bd < 0)) { HER_TOK = tt; return -2 }
  }
  return -1
}

# cw-r3f FIX-6 (Q-CW-TRIPWIRE (a)): a raw-text merge tripwire, independent of the tokenizer. Inside the unescaped
# units [a, b], the word `class` (no IdentifierPart unit before or after it), optional whitespace, then a
# backslash, or <TARGET_NORM> with no IdentifierPart unit after it. Returns the offset of that `class`, or -1.
function tripwire(a, b,   k, q, acc) {
  for (k = a; k + 4 <= b; k++) {
    if (U[k] != "c" || U[k + 1] != "l" || U[k + 2] != "a" || U[k + 3] != "s" || U[k + 4] != "s") continue
    if (k > 0 && is_id_part(U[k - 1])) continue
    q = k + 5
    if (q <= b && is_id_part(U[q])) continue
    while (q <= b && is_ws(U[q])) q++
    if (q > b) continue
    if (U[q] == "\\") return k
    acc = ""
    while (q <= b && length(acc) < length(TARGET_NORM)) acc = acc U[q++]
    if (acc == TARGET_NORM && (q > b || !is_id_part(U[q]))) return k
  }
  return -1
}

function fail_ambig(why) {
  printf "AMBIGUOUS %s\n", why
  exit 1
}

END {
  if (LOG_ERR != "") fail_ambig(LOG_ERR)
  if (n_locs == 0) fail_ambig("no compiled location for target " target)
  if (n_scrs != 1) fail_ambig("target " target " compiled across " n_scrs " scripts")

  # Attach per-cc code-source-info spans to each distinct compiled location (R5: missing CSI fails closed!)
  n_sids = 0; the_sid = ""
  for (li = 1; li <= n_locs; li++) {
    l_has_csi[li] = 0
  }
  for (k = 1; k <= n_cc; k++) {
    if (!cc_has_csi[k]) continue
    li = cc_li[k]
    sid = cc_sid[k]; s = cc_s[k]; e = cc_e[k]
    if (!l_has_csi[li]) {
      l_has_csi[li] = 1; l_sid[li] = sid; l_s[li] = s; l_e[li] = e
    } else if (l_sid[li] != sid || l_s[li] != s || l_e[li] != e) {
      fail_ambig("conflicting code-source-info spans for location " locs[li])
    }
  }
  for (li = 1; li <= n_locs; li++) {
    if (!l_has_csi[li]) fail_ambig("missing code-source-info span for location " locs[li])
    sid = l_sid[li]
    if (!(sid in seen_sid)) { seen_sid[sid] = 1; n_sids++; the_sid = sid }
  }
  if (n_sids != 1) fail_ambig("target locations span " n_sids " distinct script ids")
  if (!(the_sid in ss_seen)) fail_ambig("missing script-source for script id " the_sid)
  if (ss_url[the_sid] != the_scr) fail_ambig("script-source url mismatch for sid " the_sid)

  # Nit 1 / Q-CW-SCOPE (a): 1-location targets keep 1.2.0 path and print NO unchecked span
  if (n_locs == 1) {
    printf "ONE %s\n", the_sid
    exit 0
  }

  # Cold path (n_locs >= 2): unescape script-source + O(N) fail-closed JS tokenizer
  SCR_CJS = (ss_url[the_sid] ~ /\.cjs$/) ? 1 : 0
  if (!unescape_units(ss_raw[the_sid])) fail_ambig("script-source unescape failed: " UNESC_ERR)
  if (!tokenize()) fail_ambig("js tokenizer failed: " TOK_ERR)

  # Find every `class <TARGET_NORM>` in token stream (require ncls == 1)
  ncls = 0
  cls_kw = -1; cls_b0_tok = -1; cls_b1_tok = -1; cls_b0 = -1; cls_b1 = -1; cls_depth = -1
  for (t = 1; t <= NTOK; t++) {
    if (TK_K[t] == "ID" && TK_T[t] == "class" && (t == 1 || TK_T[t - 1] != ".")) {
      if (t + 1 <= NTOK && TK_K[t + 1] == "ID" && TK_T[t + 1] == TARGET_NORM) {
        # cw-r3f FIX-4 (Q-CW-HEADER (a)): the pair must be a declaration header, `{` or ID `extends` next, else refuse.
        # FIX-5 (Q-CW-HERITAGE (a), VERIFY-fable D-3): only the TARGET header runs the heritage allowlist.
        j = t + 2; open_t = -1
        if (j <= NTOK && TK_K[j] == "PUNC" && TK_T[j] == "{") open_t = j
        else if (j <= NTOK && TK_K[j] == "ID" && TK_T[j] == "extends") open_t = body_open(t + 3, TK_D[t], 1)
        else fail_ambig("class " target " is not followed by { or extends")
        if (open_t == -2) fail_ambig("unsupported class heritage " HER_TOK)
        if (open_t < 0) fail_ambig("malformed class header for " target)
        close_t = -1
        for (j = open_t + 1; j <= NTOK; j++) {
          if (TK_T[j] == "}" && TK_D[j] == TK_D[open_t]) { close_t = j; break }
        }
        if (close_t < 0) fail_ambig("unclosed class body for " target)
        ncls++
        cls_kw = TK_S[t]
        cls_b0_tok = open_t; cls_b1_tok = close_t
        cls_b0 = TK_S[open_t]; cls_b1 = TK_S[close_t]
        cls_depth = TK_D[open_t] + 1
      }
    }
  }
  if (ncls != 1) fail_ambig("found " ncls " class declarations named " target " (want 1)")

  # Parse top-level class body elements into explicit ctor + instance/static field-group boundaries
  if (!parse_class_body()) fail_ambig("class body parse failed: " BODY_ERR)

  # Classify EVERY compiled location against the 4 positive allowlist shapes (Q-CW-V24INIT (a))
  n_ctor = 0; n_v22 = 0; n_inst = 0; n_stat = 0
  for (li = 1; li <= n_locs; li++) {
    s = l_s[li]; e = l_e[li]
    # Shape 1: DEF_CTOR (0-length span at `class` keyword)
    if (s == e && s == cls_kw) {
      n_ctor++; continue
    }
    # Shape 2: EXP_CTOR (at top-level `constructor(`)
    if (has_exp_ctor && s == ctor_paren_s && e >= ctor_paren_s && e <= ctor_body_e) {
      n_ctor++; continue
    }
    # Shape 3: V22_INIT (exact class body span { .. }, only if class has >= 1 field or static block)
    if ((inst_n > 0 || stat_n > 0) && s == cls_b0 && (e == cls_b1 || e == cls_b1 + 1)) {
      n_v22++; continue
    }
    # Shape 4: V24_INIT positive allowlist (Q-CW-V24INIT (a))
    # Accept ONLY exact [first_start, last_end] of instance group or static group; at most 1 per group.
    if (inst_n > 0 && s == inst_first_s && e == inst_last_e) {
      n_inst++
      if (n_inst > 1) fail_ambig("duplicate V24_INIT span for instance field group (" s ".." e ")")
      continue
    }
    if (stat_n > 0 && s == stat_first_s && e == stat_last_e) {
      n_stat++
      if (n_stat > 1) fail_ambig("duplicate V24_INIT span for static element group (" s ".." e ")")
      continue
    }
    fail_ambig("location " locs[li] " span " s ".." e " not in class " target " allowlist (kw=" cls_kw " body=" cls_b0 ".." cls_b1 ")")
  }

  # Blocker 2: require exactly 1 constructor location
  if (n_ctor != 1) fail_ambig("want exactly 1 constructor location, got " n_ctor)
  if (n_v22 > 1) fail_ambig("too many V22_INIT spans (" n_v22 " > 1)")
  if (n_v22 > 0 && (n_inst > 0 || n_stat > 0)) fail_ambig("mixed V22_INIT and V24_INIT spans")
  # cw-r3f FIX-6 (Q-CW-TRIPWIRE (a)): after every allowlist / count check accepts, the raw-text tripwire over
  # [cls_kw + 1, cls_b1] (a hidden same-name class boundary inside the accepted span refuses)
  tw = tripwire(cls_kw + 1, cls_b1)
  if (tw >= 0) fail_ambig("merge tripwire: raw text class at " tw " inside class " target " span " cls_kw ".." cls_b1)
  printf "ONE %s:%d-%d\n", the_sid, cls_kw, cls_b1
  exit 0
}
'

run_awk() { # log target mode
  local log="$1" tgt="$2" mode="$3"
  local prog="$IDENTITY_AWK"
  [[ "$mode" == "fields" ]] && prog="$FIELDS_AWK"
  if [[ "$log" == *.gz ]]; then
    local gz arc=0; gz=$(mktemp "${TMPDIR:-/tmp}/cw-gz.XXXXXX") || die "mktemp failed"
    if ! gzip -dc -- "$log" > "$gz"; then rm -f -- "$gz"; die "gzip -dc failed: $log"; fi
    CW_TARGET="$tgt" "$AWK_BIN" "$prog" "$gz" || arc=$?; rm -f -- "$gz"; return "$arc"
  else
    CW_TARGET="$tgt" "$AWK_BIN" "$prog" "$log"
  fi
}

# =============================================================================================
# --self-test: canned log snippets (0 node spawns), exact FULL-LINE comparison on every row
# =============================================================================================
self_test() {
  local oks=0 fails=0
  local T; T=$(mktemp -d "${TMPDIR:-/tmp}/cw-st.XXXXXX")
  trap 'rm -rf -- "$T"' EXIT

  check_case() { # label target mode want_rc want_full_line log_content
    local lbl="$1" tgt="$2" mode="$3" wrc="$4" want="$5" content="$6"
    local lf="$T/case.log" rc=0 out=""
    printf '%s\n' "$content" > "$lf"
    out=$(run_awk "$lf" "$tgt" "$mode" 2>&1) || rc=$?
    if [[ "$rc" == "$wrc" && "$out" == "$want" ]]; then
      oks=$((oks + 1)); printf 'ok %s  [%s]\n' "$lbl" "$out"
    else
      fails=$((fails + 1)); printf 'FAIL %s: got rc=%s [%s] want rc=%s [%s]\n' "$lbl" "$rc" "$out" "$wrc" "$want"
    fi
  }

  # --- T-2 fields rows (1..11) ---

  # 1. fields: legit CLASS_FIELDS
  check_case "fields: legit CLASS_FIELDS" "C" "fields" 0 "CLASS_FIELDS" \
'map-details,100,0x100,0x100: [Map]\n - constructor: C\n
map,InitialMap,101,0x0,0x100,0x2000,1,1,init class constructor,C
map-details,102,0x101,0x101: [Map]\n  [0]: <Symbol: (class_fields_symbol)>\n
map,ReplaceDescriptors,103,0x100,0x101,0x2000,1,1,CopyAddDescriptor,symbol(hash 18e5b02f)'

  # 2. fields: bare Symbol() -> to-map <Symbol: (UNKNOWN)> -> NOT_CLASS_FIELDS
  check_case "fields: C[Symbol()]=0 lacks class_fields_symbol" "C" "fields" 1 \
    "NOT_CLASS_FIELDS to-map lacks <Symbol: (class_fields_symbol)> in map-details" \
'map-details,100,0x100,0x100: [Map]\n
map,InitialMap,101,0x0,0x100,0x2000,1,1,init class constructor,C
map-details,102,0x101,0x101: [Map]\n  [0]: <Symbol: (UNKNOWN)>\n
map,ReplaceDescriptors,103,0x100,0x101,0x2000,4,1,CopyAddDescriptor,symbol(hash deadbeef)'

  # 3. fields: quoted user Symbol("(class_fields_symbol)") refused by key regex
  check_case "fields: quoted user Symbol description refused" "C" "fields" 1 \
    'NOT_CLASS_FIELDS key is not bare symbol(hash <H>): symbol("(class_fields_symbol)" hash aabbccdd)' \
'map-details,100,0x100,0x100: [Map]\n
map,InitialMap,101,0x0,0x100,0x2000,1,1,init class constructor,C
map-details,102,0x101,0x101: [Map]\n  [0]: <Symbol: (class_fields_symbol)>\n
map,ReplaceDescriptors,103,0x100,0x101,0x2000,4,1,CopyAddDescriptor,symbol("(class_fields_symbol)" hash aabbccdd)'

  # 4. fields: later symbol write after class init (from-map not ICC)
  check_case "fields: later symbol write on class map refused" "C" "fields" 1 \
    "NOT_CLASS_FIELDS from-map is not an init class constructor map" \
'map-details,100,0x100,0x100: [Map]\n
map,InitialMap,101,0x0,0x100,0x2000,1,1,init class constructor,C
map-details,102,0x101,0x101: [Map]\n  [0]: <Symbol: (class_fields_symbol)>\n
map,ReplaceDescriptors,103,0x100,0x101,0x2000,1,1,CopyAddDescriptor,symbol(hash 18e5b02f)
map-details,104,0x102,0x102: [Map]\n  [0]: <Symbol: (class_fields_symbol)>\n  [1]: <Symbol: (UNKNOWN)>\n
map,ReplaceDescriptors,105,0x101,0x102,0x2000,4,1,CopyAddDescriptor,symbol(hash 11223344)'

  # 5. fields: non-symbol key (static field s)
  check_case "fields: non-symbol CopyAddDescriptor key refused" "C" "fields" 1 \
    "NOT_CLASS_FIELDS key is not bare symbol(hash <H>): s" \
'map-details,100,0x100,0x100: [Map]\n
map,InitialMap,101,0x0,0x100,0x2000,1,1,init class constructor,C
map-details,102,0x101,0x101: [Map]\n  [0]: <Symbol: (class_fields_symbol)>\n
map,ReplaceDescriptors,103,0x100,0x101,0x2000,2,3,CopyAddDescriptor,s'

  # 6. fields: map-move preserves ICC & map-details across GC compaction
  check_case "fields: map-move preserves ICC and map-details" "C" "fields" 0 "CLASS_FIELDS" \
'map-details,100,0x100,0x100: [Map]\n
map,InitialMap,101,0x0,0x100,0x2000,1,1,init class constructor,C
map-move,102,0x100,0x500
map-details,103,0x501,0x501: [Map]\n  [0]: <Symbol: (class_fields_symbol)>\n
map,ReplaceDescriptors,104,0x500,0x501,0x2000,1,1,CopyAddDescriptor,symbol(hash 18e5b02f)'

  # 7. fields (Blocker 5 S6b): target D with no ICC refused even when class C has valid CFS write
  check_case "fields: target D with no ICC refused (Blocker 5 S6b)" "D" "fields" 1 \
    "NOT_CLASS_FIELDS no init class constructor for target D" \
'map-details,100,0x100,0x100: [Map]\n
map,InitialMap,101,0x0,0x100,0x2000,1,1,init class constructor,C
map-details,102,0x101,0x101: [Map]\n  [0]: <Symbol: (class_fields_symbol)>\n
map,ReplaceDescriptors,103,0x100,0x101,0x2000,1,1,CopyAddDescriptor,symbol(hash 18e5b02f)'

  # 8. fields (Blocker 5 rewritten row 18 / MF3): chain path Transition 0x100->0x200 without CFS -> RD 0x200->0x201 with CFS
  check_case "fields: Transition chain non-ICC from-map refused (Blocker 5 / MF3)" "C" "fields" 1 \
    "NOT_CLASS_FIELDS from-map is not an init class constructor map" \
'map-details,100,0x100,0x100: [Map]\n
map,InitialMap,101,0x0,0x100,0x2000,1,1,init class constructor,C
map,Transition,102,0x100,0x200,0x2000,1,1,,x
map-details,103,0x200,0x200: [Map]\n
map-details,104,0x201,0x201: [Map]\n  [0]: <Symbol: (class_fields_symbol)>\n
map,ReplaceDescriptors,105,0x200,0x201,0x2000,1,1,CopyAddDescriptor,symbol(hash 18e5b02f)'

  # 9. fields (MF4): ICC from-map that already carries CFS refused
  check_case "fields: ICC from-map already carrying CFS refused (MF4)" "C" "fields" 1 \
    "NOT_CLASS_FIELDS from-map already carries class_fields_symbol or lacks map-details" \
'map-details,100,0x300,0x300: [Map]\n  [0]: <Symbol: (class_fields_symbol)>\n
map,InitialMap,101,0x0,0x300,0x2000,1,1,init class constructor,C
map-details,102,0x301,0x301: [Map]\n  [0]: <Symbol: (class_fields_symbol)>\n
map,ReplaceDescriptors,103,0x300,0x301,0x2000,1,1,CopyAddDescriptor,symbol(hash 18e5b02f)'

  # 10. fields (Nit 4): map-create clears stale ICC/chain/details on address reuse
  check_case "fields: map-create clears stale ICC state on reuse (Nit 4)" "C" "fields" 1 \
    "NOT_CLASS_FIELDS no ReplaceDescriptors write on target class constructor map chain" \
'map-details,100,0x100,0x100: [Map]\n
map,InitialMap,101,0x0,0x100,0x2000,1,1,init class constructor,C
map-create,102,0x100
map-details,103,0x101,0x101: [Map]\n  [0]: <Symbol: (class_fields_symbol)>\n
map,ReplaceDescriptors,104,0x100,0x101,0x2000,1,1,CopyAddDescriptor,symbol(hash 18e5b02f)'

  # 11. fields (Nit 5): malformed map-move raises LOG_ERR
  check_case "fields: malformed map-move raises LOG_ERR (Nit 5)" "C" "fields" 1 \
    "NOT_CLASS_FIELDS malformed map-move at line 3" \
'map-details,100,0x100,0x100: [Map]\n
map,InitialMap,101,0x0,0x100,0x2000,1,1,init class constructor,C
map-move,102,nothex
map-details,103,0x101,0x101: [Map]\n  [0]: <Symbol: (class_fields_symbol)>\n
map,ReplaceDescriptors,104,0x100,0x101,0x2000,1,1,CopyAddDescriptor,symbol(hash 18e5b02f)'

  # --- T-1 identity rows (12..42) ---

  # 12. identity (Nit 1 / Q-CW-SCOPE): 1-location target prints exact `ONE <sid>` (no unchecked span)
  check_case "identity: 1-location target prints ONE <sid> without span (Nit 1)" "C" "identity" 0 "ONE 10" \
'script-source,10,file:///w/one.mjs,class C { constructor(v) { this.y = v; } }
code-creation,JS,10,100,0x1000,40,C file:///w/one.mjs:1:22,0x9001,~
code-source-info,0x1000,10,21,40,C0O21'

  # 13. identity: V24_INIT instance group + EXP_CTOR -> ONE
  # "class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}"
  # class=0, '{'=8, 'x'=12..'1'=17, 'constructor'=21, '('=32..'}'=50(end=51), '}'=52
  check_case "identity: V24_INIT instance group + EXP_CTOR -> ONE" "C" "identity" 0 "ONE 10:0-52" \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,17,C0O12
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9002,~
code-source-info,0x2000,10,32,51,C0O32'

  # 14. identity: V24_INIT static + instance groups + EXP_CTOR -> ONE
  # "class C {\n  static s = 1;\n  x = 2;\n  constructor(v) { this.y = v; }\n}"
  # class=0, static s = 1: 12..24, x = 2: 28..33, '('=48..67, '}'=68
  check_case "identity: V24_INIT static + instance groups + EXP_CTOR -> ONE" "C" "identity" 0 "ONE 10:0-68" \
'script-source,10,file:///w/both.mjs,class C {\n  static s = 1;\n  x = 2;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/both.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,24,C0O12
code-creation,JS,10,105,0x1500,30,C file:///w/both.mjs:3:3,0x9002,~
code-source-info,0x1500,10,28,33,C0O28
code-creation,JS,10,110,0x2000,40,C file:///w/both.mjs:4:14,0x9003,~
code-source-info,0x2000,10,48,67,C0O48'

  # 15. identity: V24_INIT static block + static field interleaved around instance field -> ONE
  # "class C {\n  static { C.k = 1; }\n  x = 2;\n  static s = 3;\n  constructor(v) { this.y = v; }\n}"
  # static block=12..31, x=2: 34..39, static s=3: 43..55 -> static group=12..55, inst group=34..39
  # '('=70..89, '}'=90
  check_case "identity: V24_INIT static block+field interleaved around inst -> ONE" "C" "identity" 0 "ONE 10:0-90" \
'script-source,10,file:///w/mix.mjs,class C {\n  static { C.k = 1; }\n  x = 2;\n  static s = 3;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/mix.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,55,C0O12
code-creation,JS,10,105,0x1500,30,C file:///w/mix.mjs:3:3,0x9002,~
code-source-info,0x1500,10,34,39,C0O34
code-creation,JS,10,110,0x2000,40,C file:///w/mix.mjs:5:14,0x9003,~
code-source-info,0x2000,10,70,89,C0O70'

  # 16. identity: DEF_CTOR (0-len at class kw) + V22_INIT (body {..}) -> ONE
  check_case "identity: DEF_CTOR + V22_INIT -> ONE" "C" "identity" 0 "ONE 11:0-17" \
'script-source,11,file:///w/b.mjs,class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/b.mjs:1:1,0x9001,~
code-source-info,0x1000,11,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/b.mjs:1:9,0x9002,~
code-source-info,0x2000,11,8,18,C0O8'

  # 17. identity: V22_INIT on field-less class refused -> AMBIGUOUS
  # "class C { constructor(v) { this.y = v; } }" -> kw=0, '{'=8, '('=21..40, '}'=41
  check_case "identity: V22_INIT on field-less class refused" "C" "identity" 1 \
    "AMBIGUOUS location file:///w/nf.mjs:1:9 span 8..42 not in class C allowlist (kw=0 body=8..41)" \
'script-source,11,file:///w/nf.mjs,class C { constructor(v) { this.y = v; } }
code-creation,JS,10,100,0x1000,30,C file:///w/nf.mjs:1:9,0x9001,~
code-source-info,0x1000,11,8,42,C0O8
code-creation,JS,10,110,0x2000,40,C file:///w/nf.mjs:1:22,0x9002,~
code-source-info,0x2000,11,21,40,C0O21'

  # 18. identity (allowlist): V24_INIT group start mismatch refused (e matches, s off by +1)
  check_case "identity: allowlist rejects V24_INIT start mismatch" "C" "identity" 1 \
    "AMBIGUOUS location file:///w/a.mjs:2:4 span 13..17 not in class C allowlist (kw=0 body=8..52)" \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:4,0x9001,~
code-source-info,0x1000,10,13,17,C0O13
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9002,~
code-source-info,0x2000,10,32,51,C0O32'

  # 19. identity (allowlist): V24_INIT group end mismatch refused (s matches, e off by -1)
  check_case "identity: allowlist rejects V24_INIT end mismatch" "C" "identity" 1 \
    "AMBIGUOUS location file:///w/a.mjs:2:3 span 12..16 not in class C allowlist (kw=0 body=8..52)" \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,16,C0O12
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9002,~
code-source-info,0x2000,10,32,51,C0O32'

  # 20. identity (allowlist): V24_INIT static group start mismatch refused (e matches, s off by +1)
  check_case "identity: allowlist rejects V24_INIT static start mismatch" "C" "identity" 1 \
    "AMBIGUOUS location file:///w/st.mjs:2:4 span 13..24 not in class C allowlist (kw=0 body=8..59)" \
'script-source,10,file:///w/st.mjs,class C {\n  static s = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/st.mjs:2:4,0x9001,~
code-source-info,0x1000,10,13,24,C0O13
code-creation,JS,10,110,0x2000,40,C file:///w/st.mjs:3:14,0x9002,~
code-source-info,0x2000,10,39,58,C0O39'

  # 21. identity (allowlist): V24_INIT static group end mismatch refused (s matches, e off by -1)
  check_case "identity: allowlist rejects V24_INIT static end mismatch" "C" "identity" 1 \
    "AMBIGUOUS location file:///w/st.mjs:2:3 span 12..23 not in class C allowlist (kw=0 body=8..59)" \
'script-source,10,file:///w/st.mjs,class C {\n  static s = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/st.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,23,C0O12
code-creation,JS,10,110,0x2000,40,C file:///w/st.mjs:3:14,0x9002,~
code-source-info,0x2000,10,39,58,C0O39'

  # 22. identity (allowlist): two V24_INIT spans in same instance group refused
  check_case "identity: allowlist rejects duplicate V24_INIT in instance group" "C" "identity" 1 \
    "AMBIGUOUS duplicate V24_INIT span for instance field group (12..17)" \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,17,C0O12
code-creation,JS,10,105,0x1500,30,C file:///w/a.mjs:2:4,0x9002,~
code-source-info,0x1500,10,12,17,C0O12
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9003,~
code-source-info,0x2000,10,32,51,C0O32'

  # 23. identity (allowlist): two V24_INIT spans in same static group refused
  check_case "identity: allowlist rejects duplicate V24_INIT in static group" "C" "identity" 1 \
    "AMBIGUOUS duplicate V24_INIT span for static element group (12..24)" \
'script-source,10,file:///w/st.mjs,class C {\n  static s = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/st.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,24,C0O12
code-creation,JS,10,105,0x1500,30,C file:///w/st.mjs:2:4,0x9002,~
code-source-info,0x1500,10,12,24,C0O12
code-creation,JS,10,110,0x2000,40,C file:///w/st.mjs:3:14,0x9003,~
code-source-info,0x2000,10,39,58,C0O39'

  # 24. identity (allowlist / Blocker 1 U2A1): default-param arrow named C rejected (span in neither group)
  # "class C { m(C = w => w) { return C(1); } constructor(v) { this.y = v; } }"
  # kw=0, '{'=8, 'w'=16..'w'=22, 'constructor'=41, '('=52..71, '}'=72
  check_case "identity: default-param arrow C rejected (Blocker 1 U2A1)" "C" "identity" 1 \
    "AMBIGUOUS location file:///w/u2a1.mjs:1:17 span 16..22 not in class C allowlist (kw=0 body=8..72)" \
'script-source,10,file:///w/u2a1.mjs,class C { m(C = w => w) { return C(1); } constructor(v) { this.y = v; } }
code-creation,JS,10,100,0x1000,30,C file:///w/u2a1.mjs:1:17,0x9001,~
code-source-info,0x1000,10,16,22,C0O16
code-creation,JS,10,110,0x2000,40,C file:///w/u2a1.mjs:1:53,0x9002,~
code-source-info,0x2000,10,52,71,C0O52'

  # 25. identity (Blocker 2 / MX-ncls0): n_ctor == 0 with 2 valid V24_INIT spans refused
  check_case "identity: n_ctor == 0 refused (Blocker 2 / MX-ncls0)" "C" "identity" 1 \
    "AMBIGUOUS want exactly 1 constructor location, got 0" \
'script-source,10,file:///w/noctor.mjs,class C {\n  static s = 1;\n  x = 2;\n}
code-creation,JS,10,100,0x1000,30,C file:///w/noctor.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,24,C0O12
code-creation,JS,10,105,0x1500,30,C file:///w/noctor.mjs:3:3,0x9002,~
code-source-info,0x1500,10,28,33,C0O28'

  # 26. identity (Blocker 3 S3): address reuse by another code-creation does not attach its CSI to target
  check_case "identity: CSI address reuse refused (Blocker 3 S3)" "C" "identity" 1 \
    "AMBIGUOUS missing code-source-info span for location file:///w/a.mjs:2:3" \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:3,0x9001,~
code-creation,JS,10,105,0x1000,30,other file:///w/a.mjs:2:3,0x9009,~
code-source-info,0x1000,10,12,17,C0O12
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9002,~
code-source-info,0x2000,10,32,51,C0O32'

  # 27. identity (Blocker 3 S4): code-move onto stale address does not steal CSI
  check_case "identity: code-move onto stale address refused (Blocker 3 S4)" "C" "identity" 1 \
    "AMBIGUOUS missing code-source-info span for location file:///w/a.mjs:2:3" \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,90,0x3000,30,other file:///w/a.mjs:2:3,0x9009,~
code-source-info,0x3000,10,12,17,C0O12
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:3,0x9001,~
code-move,0x1000,0x3000
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9002,~
code-source-info,0x2000,10,32,51,C0O32'

  # 28. identity (Blocker 3): conflicting 2nd code-source-info row for same cc -> LOG_ERR
  check_case "identity: conflicting 2nd code-source-info row refused (Blocker 3)" "C" "identity" 1 \
    "AMBIGUOUS conflicting code-source-info rows for 0x1000 at line 4" \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:3,0x9001,~
code-source-info,0x1000,10,12,17,C0O12
code-source-info,0x1000,10,12,18,C0O12
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9002,~
code-source-info,0x2000,10,32,51,C0O32'

  # 29. identity (Blocker 4 S5a): conflicting duplicate script-source rows -> LOG_ERR
  check_case "identity: conflicting duplicate script-source refused (Blocker 4 S5a)" "C" "identity" 1 \
    "AMBIGUOUS conflicting script-source rows for sid 10" \
'script-source,10,file:///w/a.mjs,class C { x = 1; }
script-source,10,file:///w/a.mjs,class C { y = 2; }
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:1:1,0x9001,~
code-source-info,0x1000,10,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:1:11,0x9002,~
code-source-info,0x2000,10,10,15,C0O10'

  # 30. identity (Nit 5): malformed JS code-creation raises LOG_ERR
  check_case "identity: malformed JS code-creation raises LOG_ERR (Nit 5)" "C" "identity" 1 \
    "AMBIGUOUS malformed JS code-creation at line 2" \
'script-source,10,file:///w/a.mjs,class C { x = 1; }
code-creation,JS,10,100,badaddr,30
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:1:11,0x9002,~
code-source-info,0x2000,10,10,15,C0O10'

  # 31. identity (Nit 5): malformed code-move raises LOG_ERR
  check_case "identity: malformed code-move raises LOG_ERR (Nit 5)" "C" "identity" 1 \
    "AMBIGUOUS malformed code-move at line 4" \
'script-source,10,file:///w/a.mjs,class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:1:1,0x9001,~
code-source-info,0x1000,10,0,0,C0O0
code-move,bad,0x2000
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:1:11,0x9002,~
code-source-info,0x2000,10,10,15,C0O10'

  # 32. identity: R5 missing code-source-info -> AMBIGUOUS
  check_case "identity: R5 missing code-source-info -> AMBIGUOUS" "C" "identity" 1 \
    "AMBIGUOUS missing code-source-info span for location file:///w/a.mjs:2:3" \
'script-source,10,file:///w/a.mjs,class C {\n  x = 1;\n  constructor(v) { this.y = v; }\n}
code-creation,JS,10,100,0x1000,30,C file:///w/a.mjs:2:3,0x9001,~
code-creation,JS,10,110,0x2000,40,C file:///w/a.mjs:3:14,0x9002,~
code-source-info,0x2000,10,32,51,C0O32'

  # 33. identity: tokenizer skips decoys in all lexical states (.cjs allows <!--)
  check_case "identity: tokenizer skips decoys in all lexical states (.cjs) -> ONE" "C" "identity" 0 "ONE 12:130-147" \
'script-source,12,file:///w/tok.cjs,#!/bin/node\n// class C {}\n/* class C {} */\n<!-- class C {}\nconst s="class C {}";\nconst t=`${1} class C {}`;\nconst r=/class C {}/;\nclass C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/tok.cjs:8:1,0x9001,~
code-source-info,0x1000,12,130,130,C0O130
code-creation,JS,10,110,0x2000,40,C file:///w/tok.cjs:8:11,0x9002,~
code-source-info,0x2000,12,140,145,C0O140'

  # 34. identity (Blocker 6): HTML comment <!-- outside .cjs fails closed
  check_case "identity: HTML comment <!-- outside .cjs refused (Blocker 6)" "C" "identity" 1 \
    "AMBIGUOUS js tokenizer failed: HTML-like comment outside .cjs" \
'script-source,12,file:///w/esm.mjs,<!-- class C {}\nclass C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/esm.mjs:2:1,0x9001,~
code-source-info,0x1000,12,16,16,C0O16
code-creation,JS,10,110,0x2000,40,C file:///w/esm.mjs:2:11,0x9002,~
code-source-info,0x2000,12,26,31,C0O26'

  # 35. identity (Nit 2): Unicode space separator U+3000 in code refused via TOK_ERR (blocks hidden 2nd class)
  check_case "identity: Unicode Zs U+3000 in code refused (Nit 2)" "C" "identity" 1 \
    'AMBIGUOUS js tokenizer failed: unsupported Unicode space separator \u3000' \
'script-source,12,file:///w/zs.mjs,class C { x = 1; }\n{ class\u3000C { y = 2; } }
code-creation,JS,10,100,0x1000,30,C file:///w/zs.mjs:1:1,0x9001,~
code-source-info,0x1000,12,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/zs.mjs:1:11,0x9002,~
code-source-info,0x2000,12,10,15,C0O10'

  # 36. identity (Nit 3): VT whitespace \x0b separates `class` and `C` -> catches hidden 2nd class
  check_case "identity: VT \\x0b whitespace separates class tokens (Nit 3)" "C" "identity" 1 \
    "AMBIGUOUS found 2 class declarations named C (want 1)" \
'script-source,12,file:///w/vt.mjs,class C { x = 1; }\n{ class\x0bC { y = 2; } }
code-creation,JS,10,100,0x1000,30,C file:///w/vt.mjs:1:1,0x9001,~
code-source-info,0x1000,12,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/vt.mjs:1:11,0x9002,~
code-source-info,0x2000,12,10,15,C0O10'

  # 37. identity: R1/R2 UTF-16 escape units (\xd7, \xb5, \ud83d\ude00, \x2C) align offsets exactly
  check_case "identity: R1/R2 UTF-16 unit offsets with emoji + \\x2C -> ONE" "C" "identity" 0 "ONE 16:18-35" \
'script-source,16,file:///w/u.mjs,const s="2\xd7\xb5\ud83d\ude00\x2C";\nclass C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/u.mjs:2:1,0x9001,~
code-source-info,0x1000,16,18,18,C0O18
code-creation,JS,10,110,0x2000,40,C file:///w/u.mjs:2:11,0x9002,~
code-source-info,0x2000,16,28,33,C0O28'

  # 38. identity: R2 non-ASCII class name (\xc4) -> ONE
  check_case "identity: R2 non-ASCII class name \\u00c4 -> ONE" '\u00c4' "identity" 0 "ONE 18:0-17" \
'script-source,18,file:///w/na.mjs,class \xc4 { x = 1; }
code-creation,JS,10,100,0x1000,30,\xc4 file:///w/na.mjs:1:1,0x9001,~
code-source-info,0x1000,18,0,0,C0O0
code-creation,JS,10,110,0x2000,40,\xc4 file:///w/na.mjs:1:11,0x9002,~
code-source-info,0x2000,18,10,15,C0O10'

  # 39. identity: unclosed block comment fails closed
  check_case "identity: unclosed block comment fails closed" "C" "identity" 1 \
    "AMBIGUOUS js tokenizer failed: unclosed block comment" \
'script-source,19,file:///w/bad.mjs,/* unclosed comment class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/bad.mjs:1:1,0x9001,~
code-source-info,0x1000,19,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/bad.mjs:1:5,0x9002,~
code-source-info,0x2000,19,5,10,C0O5'

  # 40. identity (MI1): target compiled across 2 scripts -> AMBIGUOUS
  check_case "identity: target compiled across 2 scripts -> AMBIGUOUS (MI1)" "C" "identity" 1 \
    "AMBIGUOUS target C compiled across 2 scripts" \
'script-source,20,file:///w/s1.mjs,class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/s1.mjs:1:11,0x9001,~
code-source-info,0x1000,20,10,15,C0O10
code-creation,JS,10,110,0x2000,40,C file:///w/s2.mjs:1:11,0x9002,~
code-source-info,0x2000,20,10,15,C0O10'

  # 41. identity (MI3): two class C with only 2nd compiled -> AMBIGUOUS
  check_case "identity: two class C with only 2nd compiled -> AMBIGUOUS (MI3)" "C" "identity" 1 \
    "AMBIGUOUS found 2 class declarations named C (want 1)" \
'script-source,21,file:///w/two2.mjs,class C { a = 1; }\n{ class C { x = 1; } }
code-creation,JS,10,100,0x1000,30,C file:///w/two2.mjs:2:3,0x9001,~
code-source-info,0x1000,21,21,21,C0O21
code-creation,JS,10,110,0x2000,40,C file:///w/two2.mjs:2:13,0x9002,~
code-source-info,0x2000,21,31,36,C0O31'

  # 42. identity (MT9): function C with 2 inner spans -> AMBIGUOUS found 0 class
  check_case "identity: function C with 2 inner spans -> AMBIGUOUS (MT9)" "C" "identity" 1 \
    "AMBIGUOUS found 0 class declarations named C (want 1)" \
'script-source,22,file:///w/fn0.mjs,function C() { x = 1; y = 2; }
code-creation,JS,10,100,0x1000,30,C file:///w/fn0.mjs:1:16,0x9001,~
code-source-info,0x1000,22,15,20,C0O15
code-creation,JS,10,110,0x2000,40,C file:///w/fn0.mjs:1:23,0x9002,~
code-source-info,0x2000,22,22,27,C0O22'


  # --- cw-r3 rows (43..119). Rows 46..111 use probe_case: one probe line after a fixed class C, so every row has
  # 2 compiled locations (DEF_CTOR 0..0 + V24_INIT 10..15) and reaches the tokenizer; ONE is `ONE 30:0-17`.
  # The probe line starts at offset 19. A row naming one fast-path row or one agreement step reaches it first.
  probe_case() { # label want_rc want_full_line probe_source [url]
    local url="${5:-file:///w/p.mjs}"
    check_case "$1" "C" "identity" "$2" "$3" \
"script-source,30,${url},class C { x = 1; }\\n$4
code-creation,JS,10,100,0x1000,30,C ${url}:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C ${url}:1:11,0x9002,~
code-source-info,0x2000,30,10,15,C0O10"
  }
  local P1="ONE 30:0-17" PS="AMBIGUOUS js tokenizer failed: slash: " PT="AMBIGUOUS js tokenizer failed: "

  # --- N6 decision-flip rows (43..45) ---

  # 43. identity (N6 / MI1): locations in 2 scripts, every csi names the 2nd script sid (skipping n_scrs -> ONE)
  check_case "identity: 2 scripts, csi on one sid -> AMBIGUOUS (N6 MI1 flip)" "C" "identity" 1 \
    "AMBIGUOUS target C compiled across 2 scripts" \
'script-source,20,file:///w/s2.mjs,class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/s1.mjs:1:1,0x9001,~
code-source-info,0x1000,20,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/s2.mjs:1:11,0x9002,~
code-source-info,0x2000,20,10,15,C0O10'

  # 44. identity (N6 / MT9): function C with allowlist-shaped spans (function kw as class kw -> ONE 22:0-29)
  check_case "identity: function C with kw + group spans -> AMBIGUOUS (N6 MT9 flip)" "C" "identity" 1 \
    "AMBIGUOUS found 0 class declarations named C (want 1)" \
'script-source,22,file:///w/fn1.mjs,function C() { x = 1; y = 2; }
code-creation,JS,10,100,0x1000,30,C file:///w/fn1.mjs:1:1,0x9001,~
code-source-info,0x1000,22,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/fn1.mjs:1:16,0x9002,~
code-source-info,0x2000,22,15,27,C0O15'

  # 45. fields (N6 / MN4): map-create reuse then fresh map-details (no clear -> stale chain gives CLASS_FIELDS)
  check_case "fields: map-create reuse with fresh map-details refused (N6 MN4 flip)" "C" "fields" 1 \
    "NOT_CLASS_FIELDS no ReplaceDescriptors write on target class constructor map chain" \
'map-details,100,0x100,0x100: [Map]\n
map,InitialMap,101,0x0,0x100,0x2000,1,1,init class constructor,C
map-create,102,0x100
map-details,103,0x100,0x100: [Map]\n
map-details,104,0x101,0x101: [Map]\n  [0]: <Symbol: (class_fields_symbol)>\n
map,ReplaceDescriptors,105,0x100,0x101,0x2000,1,1,CopyAddDescriptor,symbol(hash 18e5b02f)'

  # --- / FAST PATH rows (46..81): Q-CW-SLASH / SLASH2 / SLASH3 (a) + the paren-keyword stack ---
  # 46. row 3: after } refused (a regex both readings agree on, so only row 3 refuses it)
  probe_case "slash row 3: after } refused" 1 "${PS}after }" '{} /x/i;'
  # 47. after an expression ) allowed (r3b: row 2 division settle after a ) with no statement-head record, Q-CW-RCNEWREF (a))
  probe_case "slash: after expression ) allowed" 0 "$P1" '(a + b) / 2;'
  # 48. // after } allowed (a comment, not a / token)
  probe_case "slash: // after } allowed" 0 "$P1" '{} // c'
  # 49. /* after } allowed
  probe_case "slash: /* after } allowed" 0 "$P1" '{} /* c */ x;'
  # 50. /* and // after ) allowed
  probe_case "slash: /* and // after ) allowed" 0 "$P1" '(a) /* c */ // d'
  # 51. if ((a)) /x/ refused: the outer ( carries the if record
  probe_case "slash row 3: if ((a)) /x/ refused" 1 "${PS}after statement-head )" 'if ((a)) /x/i;'
  # 52. if ((a) / 2) x; allowed: the inner ) has no record
  probe_case "slash: if ((a) / 2) allowed" 0 "$P1" 'if ((a) / 2) x;'
  # 53. for (... of [a]) /x/ refused (for record; [a] keeps the of-row away from the /)
  probe_case "slash row 3: for (const r of [a]) /x/ refused" 1 "${PS}after statement-head )" 'for (const r of [a]) /x/i;'
  # 54. do ; while (0) /x/ refused
  probe_case "slash row 3: do ; while (0) /x/ refused" 1 "${PS}after statement-head )" 'do ; while (0) /x/i;'
  # 55. for await (...) /x/ refused
  probe_case "slash row 3: for await (...) /x/ refused" 1 "${PS}after statement-head )" 'for await (const x of y) /x/i;'
  # 56. .cjs with (o) /x/ refused
  probe_case "slash row 3: .cjs with (o) /x/ refused" 1 "${PS}after statement-head )" 'with (o) /x/i;' "file:///w/p.cjs"
  # 57. inside a template ${...}: if (a) /x/ refused
  probe_case "slash row 3: if (a) /x/ inside a template refused" 1 "${PS}after statement-head )" 'x = `${(() => { if (a) /x/i })()}`;'
  # 58. after ++ refused
  probe_case "slash row 3: after ++ refused" 1 "${PS}after ++" 'a++ /x/i;'
  # 59. after -- refused
  probe_case "slash row 3: after -- refused" 1 "${PS}after --" 'a-- /x/i;'
  # 60. after of refused
  probe_case "slash row 3: after of refused" 1 "${PS}after of" 'of / 1;'
  # 61. .cjs await / 1 refused
  probe_case "slash row 3: .cjs await / refused" 1 "${PS}after .cjs await" 'await / 1;' "file:///w/p.cjs"
  # 62. .cjs yield / 1 refused
  probe_case "slash row 3: .cjs yield / refused" 1 "${PS}after .cjs yield" 'yield / 1;' "file:///w/p.cjs"
  # 63. ESM await /x/ allowed (regex; agreement check)
  probe_case "slash: ESM await /x/ allowed" 0 "$P1" 'await /x/i;'
  # 64. ESM yield /x/ in a generator allowed
  probe_case "slash: ESM yield /x/ in a generator allowed" 0 "$P1" 'function* g() { yield /x/i; }'
  # 65. row 2: this.#n / 2 allowed (division)
  probe_case "slash row 2: this.#n / 2 allowed" 0 "$P1" 'this.#n / 2;'
  # 66. row 2: o.return / 1 allowed (division)
  probe_case "slash row 2: o.return / 1 allowed" 0 "$P1" 'o.return / 1;'
  # 67. row 2: o?.default / 2 allowed (division)
  probe_case "slash row 2: o?.default / 2 allowed" 0 "$P1" 'o?.default / 2;'
  # 68. row 2: extends /=/.constructor allowed (regex)
  probe_case "slash row 2: extends /=/ allowed" 0 "$P1" 'class D extends /=/.constructor {}'
  # 69. row 2 #n settle with a tail the agreement check would refuse
  probe_case "slash row 2: this.#n / (a) / 2 allowed" 0 "$P1" 'this.#n / (a) / 2;'
  # 70. row 2 member settle with a tail the agreement check would refuse
  probe_case "slash row 2: o.return / (a) / 1 allowed" 0 "$P1" 'o.return / (a) / 1;'
  # 71. a . of ... is no member dot: typeof /x/ goes to the agreement check (agrees)
  probe_case "slash: [...typeof /x/] agreement accept" 0 "$P1" 'x = [...typeof /x/];'
  # 72. ... typeof /(a)/: the agreement check refuses (no member settle after ...)
  probe_case "slash: [...typeof /(a)/ 2] agreement refuse" 1 "${PS}structure differs: K4 at 35" 'x = [...typeof /(a)/ 2];'
  # 73. row 2 extends settle with a regex the agreement check would refuse
  probe_case "slash row 2: extends /[(]/ allowed" 0 "$P1" 'class D extends /[(]/.constructor {}'
  # 74. row 1 (Q-CW-SLASH3): let z LF /x/ refused
  probe_case "slash row 1: let z LF /x/ refused" 1 "${PS}LineTerminator between a division token and /" 'let z\n/x/'
  # 75. row 1: x LF / 2 refused (LineTerminator in whitespace)
  probe_case "slash row 1: x LF / 2 refused" 1 "${PS}LineTerminator between a division token and /" 'x\n/ 2'
  # 76. row 1: x /* LF */ / 2 refused (LineTerminator in a comment)
  probe_case "slash row 1: x /* LF */ / 2 refused" 1 "${PS}LineTerminator between a division token and /" 'x /*\n*/ / 2'
  # 77. x /* */ / 2 allowed (no LineTerminator; r3b: row 2 division settle after an ID)
  probe_case "slash: x /* */ / 2 allowed" 0 "$P1" 'x /* */ / 2'
  # 78. unbalanced ) refused (tokenizer)
  probe_case "paren: unbalanced ) refused" 1 "${PT}unmatched closing paren )" 'x = a);'
  # 79. ( } interleave refused (tokenizer)
  probe_case "paren: ( } interleave refused" 1 "${PT}closer } does not match the open frame" 'x = ( };'
  # 80. open ( at EOF refused (tokenizer)
  probe_case "paren: open ( at EOF refused" 1 "${PT}unclosed paren at EOF" 'x = (a;'
  # 81. { ) interleave refused (tokenizer)
  probe_case "paren: { ) interleave refused" 1 "${PT}closer ) does not match the open frame" '{ );'

  # --- AGREEMENT CHECK rows (82..111): Q-CW-SLASHCLOSE (a) + Q-CW-SLASHBRACKET (a) ---
  # r3b: in rows 82-114 the / at p follows the ID in (REGEX_KW: no settle, so it reaches the check; same offsets
  # as the r3 a / form, which Q-CW-RCNEWREF (a) now settles); the taken reading (step f) is RE.
  # 82-91 AGREE-ACCEPT: both readings hold the kind at the same offset (rows 82-90, 91: as the RESYNC token,
  # 87 K7: a comment open before the RESYNC token, after a member-settled /)
  # 82. agree K1 accept (RESYNC at class)
  probe_case "agree K1 accept (RESYNC at class)" 0 "$P1" 'x = in/ b /i class;'
  # 83. agree K2 accept (RESYNC at {)
  probe_case "agree K2 accept (RESYNC at {)" 0 "$P1" 'x = in/ b /i {}'
  # 84. agree K3 accept (RESYNC at })
  probe_case "agree K3 accept (RESYNC at })" 0 "$P1" '{ in/ b /i }'
  # 85. agree K4 accept (RESYNC at ()
  probe_case "agree K4 accept (RESYNC at ()" 0 "$P1" 'x = in/ b /i (c);'
  # 86. agree K5 accept (RESYNC at ))
  probe_case "agree K5 accept (RESYNC at ))" 0 "$P1" '( in/ b /i );'
  # 87. agree K6 accept (RESYNC at ;)
  probe_case "agree K6 accept (RESYNC at ;)" 0 "$P1" 'x = in/ b /i;'
  # 88. agree K7 accept (comment open in both)
  probe_case "agree K7 accept (comment open in both)" 0 "$P1" 'x = in/ o.b/i /* c */ d;'
  # 89. agree K8 accept (RESYNC at a string)
  probe_case "agree K8 accept (RESYNC at a string)" 0 "$P1" 'x = in/ b /i "s";'
  # 90. agree K9 accept (RESYNC at a template)
  probe_case "agree K9 accept (RESYNC at a template)" 0 "$P1" 'x = in/ b /i `t`;'
  # 91. agree K10 accept (RESYNC at the outer ])
  probe_case "agree K10 accept (RESYNC at the outer ])" 0 "$P1" 'x = o[in/ b /i];'
  # 92-101 DISAGREE-REFUSE: only that kind differs (RESYNC with equal STATE)
  # 92. disagree K1 refuse
  probe_case "disagree K1 refuse" 1 "${PS}structure differs: K1 at 29" 'x = in/ b class/ c;'
  # 93. disagree K2 refuse
  probe_case "disagree K2 refuse" 1 "${PS}structure differs: K2 at 28" 'x = in/ b{ extends/ {/ c }'
  # 94. disagree K3 refuse
  probe_case "disagree K3 refuse" 1 "${PS}structure differs: K3 at 26" '{ in/ b} extends/ }c/ d'
  # 95. disagree K4 refuse
  probe_case "disagree K4 refuse" 1 "${PS}structure differs: K4 at 28" 'x = in/ b( extends/ (c/ d )'
  # 96. disagree K5 refuse
  probe_case "disagree K5 refuse" 1 "${PS}structure differs: K5 at 26" '( in/ b) extends/ )/ c'
  # 97. disagree K6 refuse
  probe_case "disagree K6 refuse" 1 "${PS}structure differs: K6 at 28" 'x = in/ b;/ c;'
  # 98. disagree K7 refuse (cw-r3f: the code backslash now refuses first in the DIV reading, S13; K7 = row 213)
  probe_case "disagree K7 refuse" 1 "${PS}scan error in the DIV reading: escape sequence in code" 'x = in/ b\\/* c */ d;'
  # 99. disagree K8 refuse
  probe_case "disagree K8 refuse" 1 "${PS}structure differs: K8 at 28" 'x = in/ b"c"/ d;'
  # 100. disagree K9 refuse
  probe_case "disagree K9 refuse" 1 "${PS}structure differs: K9 at 28" 'x = in/ b`c`/ d;'
  # 101. K10 (Q-CW-SLASHBRACKET (a)): only DIV closes the key [ at the first ]; RESYNC at 3, equal STATE
  check_case "disagree K10 refuse ([in/2]=[[1]/ 3]; in a class body)" "C" "identity" 1 \
    "${PS}structure differs: K10 at 17" \
'script-source,31,file:///w/k10.mjs,class C {\n  [in/2]=[[1]/ 3];\n}
code-creation,JS,10,100,0x1000,30,C file:///w/k10.mjs:1:1,0x9001,~
code-source-info,0x1000,31,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/k10.mjs:2:3,0x9002,~
code-source-info,0x2000,31,12,27,C0O12'
  # 102. step a: no RE reading (no second / on the line): no window, ONE
  probe_case "agree step a: x = in/ 2 no window" 0 "$P1" 'x = in/ 2;'
  # 103. step d: no RESYNC before the LINE end
  probe_case "agree step d: no resync on the line" 1 "${PS}no resync on the line" 'x = in/ b /i\n;'
  # 104. step b: a nested / that needs its own check
  probe_case "agree step b: nested / refused" 1 "${PS}nested / in a window" 'x = in/ b in/ d /;'
  # 105. step d: scan error in the DIV reading
  probe_case "agree step d: scan error in DIV" 1 "${PS}scan error in the DIV reading: HTML-like comment outside .cjs" 'x = in/<!--/;'
  # 106. step d: scan error in the RE reading
  probe_case "agree step d: scan error in RE" 1 "${PS}scan error in the RE reading: HTML-like comment outside .cjs" 'x = in/ b\x27/<!--\x27;'
  # 107. STATE: frame stack (and last token) differ at an otherwise equal token: ( with vs without an if record
  probe_case "agree STATE: frame-stack difference refused" 1 "${PS}no resync on the line" 'x in/ b/if(c\n);'
  # 108. STATE: bracket balance differs at an otherwise equal token (cw-r3f: the code backslash now refuses first,
  # S13; the BAL check = row 214)
  probe_case "agree STATE: bracket-balance difference refused" 1 "${PS}scan error in the DIV reading: escape sequence in code" 'x = in/ b\\[/ d;'
  # 109. STATE: member-name flag differs at return (DIV a2 . return vs RE flag a, NUM 2.; r3b: an ID after a non-member ID now settles division, so the differing flag sits on a REGEX_KW ID)
  # r3d: Q-CW-PREREAD3 (a) refuses the digit-first flags `2a` at step a, before the agreement check; MA-st-mem is EQUIV (run-mutants.sh)
  probe_case "agree STATE: member-flag source refused at step a (digit-first)" 1 "${PT}digit-first regex flag 2" 'x in/ o.b/2a. return /x/;'
  # 110. STATE: popped-) record differs at an equal )
  probe_case "agree STATE: popped-) record difference refused" 1 "${PS}in the DIV reading: after statement-head )" 'x in/ o.b/if(c) /x/i;'
  # 111. STATE: for-before-await differs at an equal await
  probe_case "agree STATE: for-await difference refused" 1 "${PS}in the DIV reading: after statement-head )" 'x in/ o.b/for await(c) /x/i;'

  # --- Q-CW-PREREAD (a) same-result rows (112..114); also step f (the accepted window gives the 83274a68 groups) ---
  # 112. group end: the field ends at TK_E before ; = end of DIV i = end of RE REGEX (24)
  check_case "same-result: group end x = in/ b /i; (step f)" "C" "identity" 0 "ONE 32:0-26" \
'script-source,32,file:///w/sr1.mjs,class C {\n  x = in/ b /i;\n}
code-creation,JS,10,100,0x1000,30,C file:///w/sr1.mjs:1:1,0x9001,~
code-source-info,0x1000,32,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/sr1.mjs:2:3,0x9002,~
code-source-info,0x2000,32,12,24,C0O12'
  # 113. element start: /a/i; after ; is read as TK_T / in both readings
  check_case "same-result: /a/i; as a class element (step f)" "C" "identity" 1 \
    "AMBIGUOUS class body parse failed: unexpected class element token /" \
'script-source,33,file:///w/sr2.mjs,class C {\n  x = 1; /a/i;\n}
code-creation,JS,10,100,0x1000,30,C file:///w/sr2.mjs:1:1,0x9001,~
code-source-info,0x1000,33,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/sr2.mjs:2:3,0x9002,~
code-source-info,0x2000,33,12,17,C0O12'
  # 114. token before a K1 that is the first common token: TK_T / in both readings, so the header is found
  check_case "same-result: in/ b/ class C {...} (step f)" "C" "identity" 0 "ONE 34:7-24" \
'script-source,34,file:///w/sr3.mjs,in/ b/ class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/sr3.mjs:1:8,0x9001,~
code-source-info,0x1000,34,7,7,C0O7
code-creation,JS,10,110,0x2000,40,C file:///w/sr3.mjs:1:18,0x9002,~
code-source-info,0x2000,34,17,22,C0O17'

  # --- must-AMBIGUOUS route rows (115..119): the canned attack sources (rows copied from the saved logs) ---
  # 115. u2/canned.log (83274a68: ONE 42:14-157): return {} / 1 -> row 3 after }
  check_case "route: u2 canned source -> after }" "C" "identity" 1 "${PS}after }" \
'script-source,42,file:///w/lib.mjs,let q;\nexport class C {\n  constructor(v) { this.v = v; }\n  m() { return {} / 1 }/*/ */\n}\nq = {} / 1; { class C {/*/ */ ;\n  static s = 1; x2 = {} / 1 }/*/ */ }\n
code-creation,JS,10,1000,0x1000,20,C file:///w/lib.mjs:3:14,0x2000,~
code-source-info,0x1000,42,37,55,C0O1,,
code-creation,JS,10,1001,0x1100,20,C file:///w/lib.mjs:7:3,0x2100,~
code-source-info,0x1100,42,123,135,C0O1,,
code-creation,JS,12,1002,0x1200,40,C file:///w/lib.mjs:3:14,0x2000,*
code-source-info,0x1200,42,37,55,C0O1,,'
  # 116. of.log (83274a68: ONE 42:14-157): return of / 1 -> row 3 after of
  check_case "route: of canned source -> after of" "C" "identity" 1 "${PS}after of" \
'script-source,42,file:///w/lib.mjs,var of\nexport class C {\n  constructor(v) { this.v = v; }\n  m() { return of / 1 }/*/ */\n}\nof= of / 1; { class C {/*/ */ ;\n  static s = 1; x2 = of / 1 }/*/ */ }\n
code-creation,JS,10,1000,0x1000,20,C file:///w/lib.mjs:3:14,0x2000,~
code-source-info,0x1000,42,37,55,C0O1,,
code-creation,JS,10,1001,0x1100,20,C file:///w/lib.mjs:7:3,0x2100,~
code-source-info,0x1100,42,123,135,C0O1,,
code-creation,JS,12,1002,0x1200,40,C file:///w/lib.mjs:3:14,0x2000,*
code-source-info,0x1200,42,37,55,C0O1,,'
  # 117. asi2.log (83274a68: ONE 42:14-151): let z LF /[/*]/ -> row 1
  check_case "route: asi2 canned source -> LineTerminator" "C" "identity" 1 "${PS}LineTerminator between a division token and /" \
'script-source,42,file:///w/lib.mjs,let q;\nexport class C {\n  constructor(v) { this.v = v; }\n  m() { let z\n/[/*]/ } } // */\nlet w\n/[/*]/; q = class C { // */ }\n  static s = 1; x2 = q / 1 }\n
code-creation,JS,10,1000,0x1000,20,C file:///w/lib.mjs:3:14,0x2000,~
code-source-info,0x1000,42,37,55,C0O1,,
code-creation,JS,10,1001,0x1100,20,C file:///w/lib.mjs:8:3,0x2100,~
code-source-info,0x1100,42,126,138,C0O1,,
code-creation,JS,12,1002,0x1200,40,C file:///w/lib.mjs:3:14,0x2000,*
code-source-info,0x1200,42,37,55,C0O1,,'
  # 118. pp-moved.log (83274a68: ONE 42:14-66; Q-CW-SLASHBRACKET (a)): [++/2] -> row 3 after ++
  check_case "route: pp-moved canned source -> after ++" "C" "identity" 1 "${PS}after ++" \
'script-source,42,file:///w/lib.mjs,let q;\nexport class C {\n  [++/2]=[[1]/.lastIndex](b) {};\n  x = 1;\n}\n
code-creation,JS,10,1000,0x1000,20,C file:///w/lib.mjs:2:8,0x2000,~
code-source-info,0x1000,42,14,14,C0O1,,
code-creation,JS,10,1001,0x1100,20,C file:///w/lib.mjs:3:3,0x2100,~
code-source-info,0x1100,42,26,64,C0O1,,'
  # 119. the if (0) /=/ form hiding a class C header from a division reading -> row 3 statement-head )
  check_case "route: if (0) /=/ source -> after statement-head )" "C" "identity" 1 "${PS}after statement-head )" \
'script-source,42,file:///w/lib.mjs,let q;\nexport class C {\n  constructor(v) { this.v = v; }\n}\nif (0) /=/; { class C {/*/ */ ;\n  static s = 1 } }\n
code-creation,JS,10,1000,0x1000,20,C file:///w/lib.mjs:3:14,0x2000,~
code-source-info,0x1000,42,37,55,C0O1,,
code-creation,JS,10,1001,0x1100,20,C file:///w/lib.mjs:6:3,0x2100,~
code-source-info,0x1100,42,99,111,C0O1,,'

  # --- r3b settle rows (120..166): Q-CW-RCNEWREF (a) division settles, Q-CW-FB1 (b) regex settles (row 2) ---
  # Accept rows carry a tail the agreement check refuses (K4 / K5 only in the DIV reading), so dropping that settle
  # (its C.3 mutant) flips the row. Near-miss rows: the same shape where the settle must NOT apply.
  # 120-126 division settle per kind (mutant killers)
  probe_case "settle DIV: ID / (b) / 2" 0 "$P1" 'x = a / (b) / 2;'
  probe_case "settle DIV: NUM / (b) / 2" 0 "$P1" 'x = 1 / (b) / 2;'
  probe_case "settle DIV: STR / (b) / 2" 0 "$P1" 'x = "s" / (b) / 2;'
  probe_case "settle DIV: template tail / (b) / 2" 0 "$P1" 'x = `t` / (b) / 2;'
  probe_case "settle DIV: REGEX / (b) / 2" 0 "$P1" 'x = /r/ / (b) / 2;'
  probe_case "settle DIV: ] / (b) / 2" 0 "$P1" 'x = o[0] / (b) / 2;'
  probe_case "settle DIV: expression ) / (b) / 2" 0 "$P1" 'x = (a) / (b) / 2;'
  # 127-129 contextual words that are no REGEX_KW: division (let / static only as sloppy identifiers: .cjs)
  probe_case "settle DIV: .cjs let / (b) / 2" 0 "$P1" 'let / (b) / 2;' "file:///w/p.cjs"
  probe_case "settle DIV: async / (b) / 2" 0 "$P1" 'async / (b) / 2;'
  probe_case "settle DIV: .cjs static / (b) / 2" 0 "$P1" 'static / (b) / 2;' "file:///w/p.cjs"
  # 130-132 near-miss: a REGEX_KW ID is no division settle (agreement check refuses the tail)
  probe_case "near-miss DIV: typeof / (b) / 2 -> check" 1 "${PS}structure differs: K4 at 32" 'x = typeof / (b) / 2;'
  probe_case "near-miss DIV: ESM await / (b) / 2 -> check" 1 "${PS}structure differs: K4 at 27" 'await / (b) / 2;'
  probe_case "near-miss DIV: yield / (b) / 2 in a generator -> check" 1 "${PS}structure differs: K4 at 43" 'function* g() { yield / (b) / 2; }'
  # 133-138 near-miss: the same kinds with a LineTerminator before the / (row 1 refuses first)
  probe_case "near-miss DIV: NUM LF / -> row 1" 1 "${PS}LineTerminator between a division token and /" 'x = 1\n/ (b) / 2;'
  probe_case "near-miss DIV: STR LF / -> row 1" 1 "${PS}LineTerminator between a division token and /" 'x = "s"\n/ (b) / 2;'
  probe_case "near-miss DIV: template tail LF / -> row 1" 1 "${PS}LineTerminator between a division token and /" 'x = `t`\n/ (b) / 2;'
  probe_case "near-miss DIV: REGEX LF / -> row 1" 1 "${PS}LineTerminator between a division token and /" 'x = /r/\n/ (b) / 2;'
  probe_case "near-miss DIV: ] LF / -> row 1" 1 "${PS}LineTerminator between a division token and /" 'x = o[0]\n/ (b) / 2;'
  probe_case "near-miss DIV: ) LF / -> row 1" 1 "${PS}LineTerminator between a division token and /" 'x = (a)\n/ (b) / 2;'
  # 139 near-miss: after a template ${ (TPL_HEAD, no template tail) -> check
  probe_case "near-miss DIV: template \${ / (b) / 2 -> check" 1 "${PS}structure differs: K4 at 29" 'x = `${ / (b) / 2}`;'
  # 140-160 regex settle per RE_OPS token (mutant killers): /(c)/ reads K4 / K5 only in the DIV reading
  probe_case "settle RE: = /(c)/" 0 "$P1" 'x = /(c)/;'
  probe_case "settle RE: ( /(c)/" 0 "$P1" 'f(/(c)/);'
  probe_case "settle RE: , /(c)/" 0 "$P1" 'f(a\x2c /(c)/);'
  probe_case "settle RE: => /(c)/" 0 "$P1" 'f = () => /(c)/;'
  probe_case "settle RE: == /(c)/" 0 "$P1" 'x = a == /(c)/;'
  probe_case "settle RE: != /(c)/" 0 "$P1" 'x = a != /(c)/;'
  probe_case "settle RE: <= /(c)/" 0 "$P1" 'x = a <= /(c)/;'
  probe_case "settle RE: >= /(c)/" 0 "$P1" 'x = a >= /(c)/;'
  probe_case "settle RE: < /(c)/" 0 "$P1" 'x = a < /(c)/;'
  probe_case "settle RE: > /(c)/" 0 "$P1" 'x = a > /(c)/;'
  probe_case "settle RE: + /(c)/" 0 "$P1" 'x = a + /(c)/;'
  probe_case "settle RE: - /(c)/" 0 "$P1" 'x = a - /(c)/;'
  probe_case "settle RE: * /(c)/" 0 "$P1" 'x = a * /(c)/;'
  probe_case "settle RE: % /(c)/" 0 "$P1" 'x = a % /(c)/;'
  probe_case "settle RE: & /(c)/" 0 "$P1" 'x = a & /(c)/;'
  probe_case "settle RE: | /(c)/" 0 "$P1" 'x = a | /(c)/;'
  probe_case "settle RE: ^ /(c)/" 0 "$P1" 'x = a ^ /(c)/;'
  probe_case "settle RE: ! /(c)/" 0 "$P1" 'x = !/(c)/;'
  probe_case "settle RE: ~ /(c)/" 0 "$P1" 'x = ~/(c)/;'
  probe_case "settle RE: ? /(c)/" 0 "$P1" 'x = a ? /(c)/ : b;'
  probe_case "settle RE: : /(c)/" 0 "$P1" 'x = a ? b : /(c)/;'
  # 161 a LineTerminator after an operator does not refuse (row 1 needs a division token): regex settle
  probe_case "settle RE: = LF /(c)/" 0 "$P1" 'x =\n/(c)/;'
  # 162-165 near-miss: punctuators NOT in RE_OPS go to the agreement check, which refuses /(c)/
  probe_case "near-miss RE: [ /(c)/ -> check" 1 "${PS}structure differs: K4 at 25" 'x = [/(c)/];'
  probe_case "near-miss RE: ; /(c)/ -> check" 1 "${PS}structure differs: K4 at 21" ';/(c)/;'
  probe_case "near-miss RE: / /(c)/ -> check" 1 "${PS}structure differs: K4 at 28" 'x = a / /(c)/;'
  probe_case "near-miss RE: { /(c)/ -> check" 1 "${PS}structure differs: K4 at 22" '{ /(c)/ }'
  # 166 the row-33 shape in ESM: a regex after = holding } and a later / (F-B1; the .cjs row 33 itself is carried)
  probe_case "settle RE: = /class C {}/ (F-B1 shape)" 0 "$P1" 'const r=/class C {}/;'
  # --- cw-r3c rows (167..171), Q-CW-PREREAD2 (a): regex flags = IdentifierPart (is_id_part) ---
  # 167 F-E1 (r3b): flags a1 end where the DIV reading's ID a1 ends, so both readings meet `.class` as a member
  check_case "flags: F-E1 in/x/a1. -> both readings agree (Q-CW-PREREAD2 (a))" "C" "identity" 1 \
    "AMBIGUOUS found 0 class declarations named C (want 1)" \
'script-source,34,file:///w/b3.mjs,in/x/a1. class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/b3.mjs:1:10,0x9001,~
code-source-info,0x1000,34,9,9,C0O9
code-creation,JS,10,110,0x2000,40,C file:///w/b3.mjs:1:20,0x9002,~
code-source-info,0x2000,34,19,24,C0O19'
  # 168 $ and _ are IdentifierPart flags
  check_case "flags: in/x/\$_. -> both readings agree (\$ _ flags)" "C" "identity" 1 \
    "AMBIGUOUS found 0 class declarations named C (want 1)" \
'script-source,34,file:///w/b3.mjs,in/x/$_. class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/b3.mjs:1:10,0x9001,~
code-source-info,0x1000,34,9,9,C0O9
code-creation,JS,10,110,0x2000,40,C file:///w/b3.mjs:1:20,0x9002,~
code-source-info,0x2000,34,19,24,C0O19'
  # 169-171 a non-ASCII flag unit refuses (fail closed), on the RE settle and at step a
  probe_case "flags: non-ASCII \\u flag after = refused" 1 "${PT}non-ASCII regex flag \\u00e9" 'x = /c/\u00e9;'
  probe_case "flags: non-ASCII \\u flag at step a refused" 1 "${PT}non-ASCII regex flag \\u00e9" 'x = a in/c/\u00e9;'
  probe_case "flags: raw high byte after a regex refused" 1 "${PT}non-ASCII regex flag (raw byte)" 'x = /c/'$'\xe9'';'
  # --- cw-r3d rows (172..173), Q-CW-PREREAD3 (a): a digit-first regex flag refuses ---
  # 172 F-R3C-1 (r3c): flags 1a; the DIV reading's NUM 1a. would eat the `.` -> refused at step a (also under MA-stepf)
  check_case "flags: F-R3C-1 in/x/1a. -> digit-first flag refused (Q-CW-PREREAD3 (a))" "C" "identity" 1 \
    "AMBIGUOUS js tokenizer failed: digit-first regex flag 1" \
'script-source,34,file:///w/b3.mjs,in/x/1a. class C { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/b3.mjs:1:10,0x9001,~
code-source-info,0x1000,34,9,9,C0O9
code-creation,JS,10,110,0x2000,40,C file:///w/b3.mjs:1:20,0x9002,~
code-source-info,0x2000,34,19,24,C0O19'
  # 173 near-miss: a digit AFTER a letter first flag stays a flag (only the first unit is checked) -> agree -> ONE
  probe_case "flags: near-miss in/c/a1 (digit after a letter flag) accepted" 0 "$P1" 'x = a in/c/a1;'

  # --- cw-r3e rows (174..181): RECHECK-cw-r3 B2 / B3, the U2b digit DECISION-flip nit, Q-CW-LSPS (a) ---
  # 174. B2 (REVIEW-U2b blocker 1): a LineTerminator inside an RE-settled regex body refuses (R29); MT-r29 kills by DECISION
  probe_case "regex: LineTerminator inside an RE-settled regex body refused (R29)" 1 "${PT}unterminated regex literal" 'x = /a\nclass C {}\n/;'
  # 175. U2b nit: MS-r3d-digit DECISION killer (the mutant reads ONE 30:0-17: the second class C is swallowed)
  probe_case "flags: digit-first flag before a second class C refused (decision flip)" 1 "${PT}digit-first regex flag 1" 'a in/x/1a. class C { y = 2; }'
  # 176-179. Q-CW-LSPS (a): U+2028 / U+2029 are LineTerminators: bol is set, so a following --> is an HTML close comment
  # in .cjs (V8 skips it to the line end; the class ends at the second line, 0-36 = the LF twin) and refused elsewhere.
  check_case "lsps: U+2028 then --> in .cjs is a comment (class 0-36)" "C" "identity" 0 "ONE 30:0-36" \
'script-source,30,file:///w/l1.cjs,class C { x = 1; m() { a\u2028--> }} {{\n}}
code-creation,JS,10,100,0x1000,30,C file:///w/l1.cjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/l1.cjs:1:11,0x9002,~
code-source-info,0x2000,30,10,15,C0O10'
  check_case "lsps: U+2029 then --> in .cjs is a comment (class 0-36)" "C" "identity" 0 "ONE 30:0-36" \
'script-source,30,file:///w/p1.cjs,class C { x = 1; m() { a\u2029--> }} {{\n}}
code-creation,JS,10,100,0x1000,30,C file:///w/p1.cjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/p1.cjs:1:11,0x9002,~
code-source-info,0x2000,30,10,15,C0O10'
  check_case "lsps: U+2028 then --> in .js refused" "C" "identity" 1 "${PT}HTML-like comment outside .cjs" \
'script-source,30,file:///w/l1.js,class C { x = 1; m() { a\u2028--> }} {{\n}}
code-creation,JS,10,100,0x1000,30,C file:///w/l1.js:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/l1.js:1:11,0x9002,~
code-source-info,0x2000,30,10,15,C0O10'
  check_case "lsps: U+2029 then --> in .mjs refused" "C" "identity" 1 "${PT}HTML-like comment outside .cjs" \
'script-source,30,file:///w/p1.mjs,class C { x = 1; m() { a\u2029--> }} {{\n}}
code-creation,JS,10,100,0x1000,30,C file:///w/p1.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/p1.mjs:1:11,0x9002,~
code-source-info,0x2000,30,10,15,C0O10'
  # 180. Q-CW-LSPS (a): row 1 sees a U+2028 between a division token and / (the row-75 LF twin)
  probe_case "lsps: x U+2028 / 2 refused by row 1" 1 "${PS}LineTerminator between a division token and /" 'x\u2028/ 2'
  # 181. B3 (REVIEW-U2b blocker 2): a corrupt .gz (CRC32 zeroed) is an IO error: rc 2, empty stdout (a5904f6f printed a verdict)
  printf '%s\n' 'script-source,30,file:///w/gz.mjs,class C { x = 1; }' 'code-creation,JS,10,100,0x1000,30,C file:///w/gz.mjs:1:1,0x9001,~' \
    'code-source-info,0x1000,30,0,0,C0O0' 'code-creation,JS,10,110,0x2000,40,C file:///w/gz.mjs:1:11,0x9002,~' \
    'code-source-info,0x2000,30,10,15,C0O10' > "$T/gz.log"
  gzip -c -- "$T/gz.log" > "$T/bad.log.gz"
  local gsz grc=0 gout="" glbl="gz: corrupt .gz (CRC32 zeroed) -> IO error rc 2, empty stdout (B3)"
  gsz=$(wc -c < "$T/bad.log.gz" | tr -d ' ')
  printf '\000\000\000\000' | dd of="$T/bad.log.gz" bs=1 seek=$((gsz - 8)) conv=notrunc 2>/dev/null
  gout=$( (run_awk "$T/bad.log.gz" C identity) 2>/dev/null ) || grc=$?
  if [[ "$grc" == 2 && -z "$gout" ]]; then
    oks=$((oks + 1)); printf 'ok %s  [rc=2, stdout empty]\n' "$glbl"
  else
    fails=$((fails + 1)); printf 'FAIL %s: got rc=%s [%s] want rc=2 []\n' "$glbl" "$grc" "$gout"
  fi

  # --- cw-r3f rows (182..212): FIX-1..FIX-6 (VERIFY-neon s9 + VERIFY-fable s8 D-1..D-5; rulings Q-CW-NUMDOT, IDESC,
  # HEADER, HERITAGE, TRIPWIRE, HERITAGE-TPL (a)). Rows 200-212 use their own canned logs (offsets in the source line).
  local PN="${PT}member access on a numeric literal" PD="${PT}identifier or digit directly after a number"
  local PE="${PT}escape sequence in code" PH="AMBIGUOUS unsupported class heritage "
  # 182. FIX-1: the exponent sign belongs to the literal (1e+0), then .5 is a NUM: no PUNC dot after a NUM
  probe_case "numdot: 1e+0.5 is two literals, no member dot" 0 "$P1" 'x = 1e+0.5;'
  # 183-187. FIX-1: a PUNC . right after a NUM token refuses (T1; F057 / F163 shapes)
  probe_case "numdot: 1..toString refused" 1 "$PN" 'x = 1..toString();'
  probe_case "numdot: 5.0.toFixed refused" 1 "$PN" 'x = 5.0.toFixed(2);'
  probe_case "numdot: 1 .toString refused (token rule, whitespace between)" 1 "$PN" 'x = 1 .toString();'
  probe_case "numdot: .5.x refused" 1 "$PN" 'x = .5.x;'
  probe_case "numdot: 1n.x refused" 1 "$PN" 'x = 1n.x;'
  # 188. FIX-1: exact ES2025 NumericLiteral forms are accepted
  probe_case "numdot: exact literal forms accepted" 0 "$P1" 'x = 0x1F_2n + 1_000 + .5e-3 + 0b1_0n + 0o7_7 + 1E5 + 0.5 + 1. + 0n + 2e+1_0;'
  # 189-191. FIX-1: an IdentifierStart or digit right after a literal refuses
  probe_case "numdot: identifier after a number refused" 1 "$PD" 'x = 1in a;'
  probe_case "numdot: 1__0 refused (separator not between digits)" 1 "$PD" 'x = 1__0;'
  probe_case "numdot: legacy octal 017 outside .cjs refused" 1 "$PD" 'x = 017;'
  # 192. FIX-1: legacy octal / 08 / 09 in .cjs
  probe_case "numdot: .cjs legacy 017 + 08.5 + 09 accepted" 0 "$P1" 'x = 017 + 08.5 + 09;' "file:///w/p.cjs"
  # 193. FIX-1: a backslash right after a literal refuses (the literal check meets it before FIX-3)
  probe_case "numdot: backslash after a number refused" 1 "$PD" 'x = 1\\u0030;'
  # 194. FIX-2: ... is one token, so ...class C is a declaration (N039 shape; 9648ef9e: found 0); MT-dots killer
  check_case "dots: [...class C {}] is a declaration" "C" "identity" 0 "ONE 30:8-25" \
'script-source,30,file:///w/s.mjs,x = [...class C { x = 1; }];
code-creation,JS,10,100,0x1000,30,C file:///w/s.mjs:1:9,0x9001,~
code-source-info,0x1000,30,8,8,C0O8
code-creation,JS,10,110,0x2000,40,C file:///w/s.mjs:1:19,0x9002,~
code-source-info,0x2000,30,18,23,C0O18'
  # 195. FIX-2: a spread class C is a second declaration (N085 shape; 9648ef9e ONE 30:0-17)
  probe_case "dots: {...class C} is a 2nd class C" 1 "AMBIGUOUS found 2 class declarations named C (want 1)" 'x = { ...class C { y = 2; } };'
  # 196-197. FIX-3: a backslash in code refuses (main stream); 197 = 9648ef9e ONE 30:0-17 (MT-idesc killer)
  probe_case "escape: identifier escape in code refused" 1 "$PE" 'x = a\\u0062;'
  probe_case "escape: escaped class name refused" 1 "$PE" 'x = class \\u0043 { y = 2; };'
  # 198. FIX-3 scope (VERIFY-fable s8 must-stay): backslashes inside a string / regex / template stay legal
  probe_case "escape: backslash in string / regex / template accepted" 0 "$P1" 'x = "\\u0043" + /\\u0043/i.source + `\\u0043`;'
  # 199. FIX-3 inside an agreement reading: a scan error (S13, class slash)
  probe_case "escape: backslash inside the DIV reading refused (S13)" 1 "${PS}scan error in the DIV reading: escape sequence in code" 'x = in/ b /i \\u0061;'
  # 200. FIX-4 (VERIFY-neon s9): a field named class, LF, then C is not a declaration (9648ef9e: found 2, the fake
  # pair binds to the constructor body {; erratum to the frozen comment, C4/selftest-rows-on-9648ef9e-awk.log)
  check_case "header: class H { class LF C } before a real class C refused" "C" "identity" 1 \
    "AMBIGUOUS class C is not followed by { or extends" \
'script-source,30,file:///w/h.mjs,class H { class\nC }\nclass C { x = 1; constructor() {} }
code-creation,JS,10,100,0x1000,30,C file:///w/h.mjs:3:29,0x9001,~
code-source-info,0x1000,30,48,53,C0O48
code-creation,JS,10,110,0x2000,40,C file:///w/h.mjs:3:11,0x9002,~
code-source-info,0x2000,30,30,35,C0O30'
  # 201. FIX-4 (VERIFY-neon s9): import {class as _} with a class named as (target as)
  check_case "header: import {class as _} before a class as refused" "as" "identity" 1 \
    "AMBIGUOUS class as is not followed by { or extends" \
'script-source,30,file:///w/i.mjs,import {class as _} from "./d.mjs";\nclass as { x = 1; constructor() {} }
code-creation,JS,10,100,0x1000,30,as file:///w/i.mjs:2:30,0x9001,~
code-source-info,0x1000,30,65,70,C0O65
code-creation,JS,10,110,0x2000,40,as file:///w/i.mjs:2:12,0x9002,~
code-source-info,0x2000,30,47,52,C0O47'
  # 202. FIX-4 DECISION row (SYNTHETIC locations, no live V8 shape found): with FIX-4 off the fake pair binds to the
  # next same-depth { (an anonymous class) and reads ONE 30:10-65; MT-header killer
  check_case "header: fake class LF C bound to a later anonymous class body refused" "C" "identity" 1 \
    "AMBIGUOUS class C is not followed by { or extends" \
'script-source,30,file:///w/g.mjs,class H { class\nC }\nlet D = { a: class { x = 1; constructor() {} } };
code-creation,JS,10,100,0x1000,30,C file:///w/g.mjs:3:40,0x9001,~
code-source-info,0x1000,30,59,64,C0O59
code-creation,JS,10,110,0x2000,40,C file:///w/g.mjs:3:22,0x9002,~
code-source-info,0x2000,30,41,46,C0O41'
  # 203. FIX-5 (VERIFY-neon s9): a class in the target's heritage refuses (T5; 9648ef9e: allowlist)
  check_case "heritage: extends class D {...} refused" "C" "identity" 1 "${PH}class" \
'script-source,30,file:///w/e.mjs,class C extends class D { static s = 1 } { x = 1; constructor() { super(); } }
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:62,0x9001,~
code-source-info,0x1000,30,61,76,C0O61
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:44,0x9002,~
code-source-info,0x2000,30,43,48,C0O43'
  # 204. FIX-5: a parenthesized class expression is a free group (neon N082 stays ONE)
  check_case "heritage: extends (class {}) accepted" "C" "identity" 0 "ONE 30:0-36" \
'script-source,30,file:///w/e.mjs,class C extends (class {}) { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:30,0x9002,~
code-source-info,0x2000,30,29,34,C0O29'
  # 205. FIX-5: IDs, . , ?. and balanced ( ) / [ ] groups are allowed
  check_case "heritage: extends mixin(Base).x?.y[k] accepted" "C" "identity" 0 "ONE 30:0-45" \
'script-source,30,file:///w/e.mjs,class C extends mixin(Base).x?.y[k] { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:39,0x9002,~
code-source-info,0x2000,30,38,43,C0O38'
  # 206. FIX-5 / Q-CW-HERITAGE-TPL (a): a tagged template in the heritage refuses (F016 shape, a ruled cost)
  check_case "heritage: extends pick\`a\` refused (tagged template)" "C" "identity" 1 "${PH}\`" \
'script-source,30,file:///w/e.mjs,class C extends pick`a` { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:27,0x9002,~
code-source-info,0x2000,30,26,31,C0O26'
  # 207. FIX-5: an empty heritage (an object literal) refuses: the first { is never the body
  check_case "heritage: extends {} {...} refused" "C" "identity" 1 "${PH}{" \
'script-source,30,file:///w/e.mjs,class C extends {} { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:22,0x9002,~
code-source-info,0x2000,30,21,26,C0O21'
  # 208. D-5: a free ( ) group never hides a same-name class from ncls
  check_case "heritage: extends (class C {...}).b counts 2 classes" "C" "identity" 1 \
    "AMBIGUOUS found 2 class declarations named C (want 1)" \
'script-source,30,file:///w/e.mjs,export class C extends (class C { static b = Object }).b {}
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:8,0x9001,~
code-source-info,0x1000,30,7,7,C0O7
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:33,0x9002,~
code-source-info,0x2000,30,32,52,C0O32'
  # 209. FIX-5: new in the heritage refuses (a ruled cost; MT-heritage DECISION row)
  check_case "heritage: extends new B() refused" "C" "identity" 1 "${PH}new" \
'script-source,30,file:///w/e.mjs,class C extends new B() { x = 1; }
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:27,0x9002,~
code-source-info,0x2000,30,26,31,C0O26'
  # 210. FIX-6: raw text class C inside the accepted span refuses (a string; the ruled cost); MT-tripwire killer
  check_case "tripwire: class C text in a field string refused" "C" "identity" 1 \
    "AMBIGUOUS merge tripwire: raw text class at 22 inside class C span 0..32" \
'script-source,30,file:///w/t.mjs,class C { x = 1; s = "class C"; }
code-creation,JS,10,100,0x1000,30,C file:///w/t.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/t.mjs:1:11,0x9002,~
code-source-info,0x2000,30,10,30,C0O10'
  # 211. FIX-6: raw text class + backslash (in a comment) refuses
  check_case "tripwire: class + backslash in a comment refused" "C" "identity" 1 \
    "AMBIGUOUS merge tripwire: raw text class at 20 inside class C span 0..36" \
'script-source,30,file:///w/t.mjs,class C { x = 1; /* class \\u0043 */ }
code-creation,JS,10,100,0x1000,30,C file:///w/t.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/t.mjs:1:11,0x9002,~
code-source-info,0x2000,30,10,15,C0O10'
  # 212. FIX-6 word bounds: subclass C / classy C / class Cx do not trip
  check_case "tripwire: word-bounded near misses accepted" "C" "identity" 0 "ONE 30:0-53" \
'script-source,30,file:///w/t.mjs,class C { x = 1; s = "subclass C classy C class Cx"; }
code-creation,JS,10,100,0x1000,30,C file:///w/t.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/t.mjs:1:11,0x9002,~
code-source-info,0x2000,30,10,51,C0O10'
  # 213-214. cw-r3f amendment 1: rows 98 / 108 put a backslash in code inside the DIV reading, which FIX-3 now refuses
  # first (S13, same class); these backslash-free twins reach K7 and the bracket-balance STATE check again
  # 213. disagree K7 refuse: the DIV reading opens /* inside what the RE reading holds as a regex class
  probe_case "disagree K7 refuse (r3f: no backslash)" 1 "${PS}structure differs: K7 at 29" 'x = in/ b[/* c */]/ d;'
  # 214. STATE: bracket balance differs at an otherwise equal token (DIV holds [ [ ], RE a regex class)
  probe_case "agree STATE: bracket-balance difference refused (r3f: no backslash)" 1 "${PS}no resync on the line" 'x = in/ b[[]/ d;'
  # 215. FIX-5 HER_NO `function` (cw-r3f review R1): a function expression in the target heritage refuses; with the
  # arm off its body is taken as the class body (SYNTHETIC locations, as row 202); MT-her-fn killer
  check_case "heritage: extends function () {...} refused" "C" "identity" 1 "${PH}function" \
'script-source,30,file:///w/e.mjs,class C extends function () { x = 1; } {}
code-creation,JS,10,100,0x1000,30,C file:///w/e.mjs:1:1,0x9001,~
code-source-info,0x1000,30,0,0,C0O0
code-creation,JS,10,110,0x2000,40,C file:///w/e.mjs:1:31,0x9002,~
code-source-info,0x2000,30,30,35,C0O30'

  echo ""
  if [[ $fails -eq 0 ]]; then
    echo "class-window self-test: $oks ok"
    exit 0
  else
    echo "class-window self-test: $fails FAILED ($oks ok)"
    exit 1
  fi
}

# =============================================================================================
# CLI ENTRY
# =============================================================================================
[[ $# -ge 1 ]] || usage
case "$1" in
  -h|--help) usage ;;
  --self-test) [[ $# -eq 1 ]] || die "--self-test takes no extra argument"; self_test ;;
esac

[[ $# -eq 3 ]] || die "expected 3 arguments (<v8.log> <target> <identity|fields>), got $#"
LOG="$1"; TGT="$2"; MODE="$3"
[[ -n "$LOG" && -f "$LOG" && -r "$LOG" ]] || die "log file not readable: $LOG"
[[ -n "$TGT" ]] || die "target name must not be empty"
[[ "$MODE" == "identity" || "$MODE" == "fields" ]] || die "mode must be identity or fields, got '$MODE'"

run_awk "$LOG" "$TGT" "$MODE"
