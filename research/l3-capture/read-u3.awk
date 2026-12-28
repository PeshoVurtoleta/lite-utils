# read-u3.awk -- L3 U3: judges one leg from the tagged stream of read-u3.sh. The rules are INTAKE-u3.md sections 4 and 5 (frozen before any hosted run).
# Prints: Y0 (identity, completeness), one ROW line per row (KEEP / REOPEN / NOT READABLE with the reason), REPORT lines (judge nothing), the U3 LEG line.
# rc 0 = the leg is KEEP or REOPEN, 1 = NOT READABLE. BSD awk, gawk and mawk must print the same bytes: no interval expression, no function of one awk only.
BEGIN { FS = "\t"; K = 20; KM = 3; y0 = ""; nkeys = split("kind want version v8 platform arch uname_s uname_m probes", KEYS, " ") }
function note(t) { y0 = y0 (y0 == "" ? "" : "; ") t }
function rest(k,   i, s) { s = $0; for (i = 1; i <= k; i++) s = substr(s, index(s, "\t") + 1); return s }
$1 == "ROWS" { id[++nid] = $2; tool[$2] = $3; drv[$2] = $4; args[$2] = $5; cand[$2] = $6; nst[$2] = $7; for (i = 8; i <= 10; i++) cells[$2, 22 + 2 * (i - 8)] = $i; next }
$1 == "SHA" { sha[$2] = substr($3, 1, 8); next }
$1 == "NODE" { node[$2] = $3; next }
$1 == "RUN" { nrun++; if ($2 in rkind) { ndup++; dup = $2; next }
  rkind[$2] = $3; rid[$2] = $4; rk[$2] = $5; rlen[$2] = $6; rrc[$2] = $7; rst[$2] = $8; rleft[$2] = $9; ralive[$2] = $10; rms[$2] = $11; rnf[$2] = NF; order[nrun - ndup] = $2; next }
$1 == "MUT" { nmut++; mutn[$2] = $3; next }
$1 == "HELD" { held[$2] = $3; next }
$1 == "END" { fin[$2] = $3; next }
$1 == "RC" { caprc = $2; next }
$1 == "TMP" { tmpleft = $2; next }
$1 == "MAN" { manok = $2; manbad = $3; mansame = $4; man = 1; next }
$1 == "FILE" { nfile++; has[$2] = 1; next }
$1 == "T" { X[$2, ++N[$2]] = rest(2); next }
$1 == "MISSING" { nmiss++; miss = miss " " $2; next }
$1 == "STARTED" { started = 1; next }
$1 == "EOF_OK" { eof = 1; next }
{ nodd++ }

# ---- the HELD probe, derived again from the two stored listings ----
function def(p, want,   i, s, q, a) {   # the default of flag <want> in listing <p>, as the node prints it
  q = ""
  for (i = 1; i <= N[p]; i++) {
    s = X[p, i]
    if (q != "" && s ~ /^ +type: / && index(s, "default: ")) { gsub(/_/, "-", q); if (q == want) return substr(s, index(s, "default: ") + 9) }
    q = ""; if (s ~ /^  --[a-z0-9_-]+ \(/) { split(s, a, " "); q = substr(a[1], 3) }
  }
  return ""
}
function dash(s) { gsub(/_/, "-", s); return s }
function probe(list,   n, i, c, f, a, b) {   # -> HF, HD, or HE = why the probe itself is unreadable
  HF = "-"; HD = "-"; HE = ""
  if (held["plain_rc"] != "0" || held["flags_rc"] != "0") { HE = "a listing of the HELD probe ended with exit code " held["plain_rc"] " / " held["flags_rc"]; return }
  a = def("held/plain.txt", "turbo-escape"); b = def("held/flags.txt", "turbo-escape")
  if (dash(a) != "--turbo-escape" || dash(b) != "--no-turbo-escape") { HE = "turbo-escape reads [" a "] / [" b "] in the listings of the HELD probe: it did not move"; return }
  n = split(list, c, " ")
  for (i = 1; i <= n; i++) {
    f = substr(c[i], 6); a = def("held/plain.txt", f); b = def("held/flags.txt", f)
    if (dash(a) == "--" f && b == a) { HF = c[i]; HD = a; return }
  }
}

# ---- one call: read() takes its report apart, judge() holds it against a cell ----
function cls(s,   n, i, a, z, p) {
  n = split(s, a, ","); z = p = 0
  for (i = 1; i <= n; i++) { if (a[i] == "0") z++; else if (a[i] ~ /^[1-9][0-9]*$/) p++ }
  return n != 2 ? "UNKNOWN" : (z == n ? "ZERO" : (p == n ? "NONZERO" : "MIXED"))
}
function setcell(s,   n, a, i, k) {   # "1 DIFF base=ZERO .." -> crc, cvd, cw[], ncf (functions of --fn)
  split("", cw); ncf = 0; cfns = ""; n = split(s, a, " "); crc = a[1]; cvd = a[2]
  for (i = 3; i <= n; i++) { k = a[i]; sub(/=.*/, "", k); cw[k] = substr(a[i], length(k) + 2); if (k != "deopts" && k != "body" && k != "none" && k != "base" && k != "ablated") { ncf++; cfn[ncf] = k } }
}
function add(t) { why = why (why == "" ? "" : ", ") t }
function read(nm, tl, flag, ismut,   p, e, i, n, s, a, m, g, leg, f, withf, without) {
  # sets U (why the call cannot be read, else ""), nv vd nn nother ndead n138 other1 dead1 g1 per[] ncnt[] old0[] ncl cv cb ca fv[] nfv nd[] dc[] body obs
  p = "raw/" nm "/out"; e = "raw/" nm "/err"; U = ""; nv = nn = nother = ndead = n138 = ncl = nfv = ndc = 0; vd = cv = cb = ca = body = obs = other1 = dead1 = g1 = ""
  split("", per); split("", ncnt); split("", old0); split("", fv); split("", nd); split("", dc); ad = (tl == "allocation-diff.sh"); n = N[p] + 0
  if (rrc[nm] !~ /^[0-9]+$/) { U = "no exit code [" rrc[nm] "]"; return }
  if (rrc[nm] == 142) { U = "cap hit (120 s)"; return }
  if (rrc[nm] >= 126) { U = "exit code " rrc[nm] ": not started, or killed"; return }
  g = 0; m = 0
  for (i = 1; i <= n; i++) {
    s = X[p, i]
    if (g) body = body s "\n"; else if (s == "") g = 1
    if (s ~ /^VERDICT /) { nv++; vd = substr(s, 9); m = i }
    if (s ~ /^  ([A-Za-z]+: )?NO-VERDICT -- /) {
      nn++
      if (s ~ /-- (base|ablated): trace lost [0-9]+ GC lines? in run / || s ~ /-- (base|ablated): [0-9]+ GC lines? in run [0-9]+ the guard did not count/ || s ~ /-- (base|ablated): no guard count in run /) { n138++; g1 = s }
      else if (s ~ /-- (base|ablated): (driver exited|cannot read driver output) /) { ndead++; dead1 = s }
      else { nother++; if (other1 == "") other1 = s; if (s !~ /-- (base|ablated): no optimized compile of /) nodd1 = s }
    }
    if (ad) {
      if (s ~ /^  (base|ablated): run 1 young /) {
        split(s, a, " "); leg = a[1]; sub(/:$/, "", leg); ncnt[leg]++; old0[leg] = old0[leg] (index(s, ", old 0 in the window; ") ? "y" : "n")
        if (s ~ /; young per run [-0-9,]+$/) { sub(/^.*; young per run /, "", s); per[leg] = s } else per[leg] = "?"
      } else if (s ~ /^  SAME -- ablation did not change the zero \/ non-zero class \(base [0-9]+ \| ablated [0-9]+, counts REPORTED\)$/) {
        ncl++; cv = "SAME"; split(s, a, /\(base | \| ablated |, counts/); cb = a[2] + 0 == 0 ? "ZERO" : "NONZERO"; ca = a[3] + 0 == 0 ? "ZERO" : "NONZERO"
      } else if (s ~ /^  DIFF -- ablation changed the window: base (ZERO|NONZERO) -> ablated (ZERO|NONZERO)$/) { ncl++; cv = "DIFF"; split(s, a, " "); cb = a[8]; ca = a[11] }
    } else if (s ~ /^  [A-Za-z]+: (base|ablated) +[0-9]+ optimized compile\(s\)/) {
      split(s, a, " "); f = a[1]; sub(/:$/, "", f); leg = a[2]; nd[f, leg]++; ndc++
      if (match(s, /[0-9]+ deopt\(s\), /)) dc[ndc] = substr(s, RSTART, RLENGTH) + 0; else dc[ndc] = "?"
      obs = obs " " f "/" leg "=" dc[ndc] "d"; if (match(s, /[0-9]+ invalidation\(s\)$/)) obs = obs (substr(s, RSTART, RLENGTH) + 0) "i"
    } else if (s ~ /^  [A-Za-z]+: (SAME|DIFF|NO-VERDICT) -- /) {
      split(s, a, " "); f = a[1]; sub(/:$/, "", f); if (!(f in fv)) { nfv++; fv[f] = a[2] } else if (a[2] != "NO-VERDICT" || fv[f] != a[2]) fv[f] = fv[f] "+" a[2]
    }
  }
  if (ad) obs = " base=" per["base"] " ablated=" per["ablated"]
  if (nv != 1 || m != n) { U = "no complete report: " nv " VERDICT line(s) in " n " line(s), stderr [" X[e, 1] "]"; return }
  s = tl; sub(/\.sh$/, "", s)
  if (index(X[p, 1], s "  node " node["version"] "  ") != 1) { U = "the report's first line is not of " s " on " node["version"]; return }
  split(X[p, 2], a, " "); if (a[1] != "driver" || length(a[2]) != rlen[nm] || a[4] != sha[drv[rid[nm]]]) { U = "the report names another driver: [" X[p, 2] "]"; return }
  withf = without = 0; e = "raw/" nm "/starts"; f = " ./" drv[rid[nm]]
  for (i = 1; i <= N[e]; i++) { s = X[e, i]; if (length(s) > length(f) && substr(s, length(s) - length(f) + 1) == f) { if (index(" " s " ", " " flag " ")) withf++; else without++ } }
  if (N[e] + 0 != nst[rid[nm]] || withf != (ismut ? 0 : 2) || withf + without != 4) { U = N[e] + 0 " node starts, " withf " of " withf + without " driver runs with " flag; return }
}
function classes(   i, leg, t) {   # allocation-diff: which legs do not read the class of the cell, in every run
  t = ""; for (i = 1; i <= 2; i++) { leg = i == 1 ? "base" : "ablated"; if (ncnt[leg] != 1 || cls(per[leg]) != cw[leg]) t = t (t == "" ? "" : ", ") leg " reads " (ncnt[leg] == 1 ? cls(per[leg]) : ncnt[leg] + 0 " counts lines") }
  return t
}
function lost1(   a, leg, t) {   # Q-L3G3-138 (a) and Q-DDAG-LOST1 (a): the conditions a NO-VERDICT breaks, "" = LOST1
  t = ""
  if (rrc[nm0] != 2 || nn != 1) t = t " 1"
  if (g1 !~ /^  NO-VERDICT -- (base|ablated): trace lost 1 GC line in run [12] \(guard count [0-9]+, trace [0-9]+(, window [1-9][0-9]*, after the fence [0-9]+|, window match a tie)?\)$/) t = t " 2"
  if (classes() != "") t = t " 3"
  split(g1, a, " "); leg = a[3]; sub(/:$/, "", leg); if (cw[leg] != "NONZERO") t = t " 4"
  if ((old0["base"] "/" old0["ablated"]) != "y/y") t = t " 5"   # both counts lines; they show run 1 only
  return t
}
function complete(   i, t) {   # a SAME / DIFF report holds every line it must hold
  if (nn) return nn " NO-VERDICT line(s) beside VERDICT " vd
  if (ad) return (ncnt["base"] == 1 && ncnt["ablated"] == 1 && ncl == 1) ? "" : ncnt["base"] + 0 "/" ncnt["ablated"] + 0 " counts lines, " ncl " class line(s)"
  if (nfv != ncf || ndc != 2 * ncf) return nfv " verdict and " ndc " counts line(s) for " ncf " function(s)"
  for (i = 1; i <= ncf; i++) if (nd[cfn[i], "base"] != 1 || nd[cfn[i], "ablated"] != 1 || !(cfn[i] in fv)) return "not one base line, one ablated line and a verdict of " cfn[i]
  return ""
}
function judge(nm, i0, cell,   i, t, f, tl) {   # -> ST = PASS LOST1 REOPEN UNREAD, why
  why = ""; nm0 = nm; nodd1 = ""; setcell(cell); tl = tool[i0]; f = args[i0]; sub(/^.*--ablate /, "", f)
  read(nm, tl, f, 0); t = tl; sub(/\.sh$/, "", t); i = "raw/" nm "/err"
  if (U != "" && N["raw/" nm "/out"] + 0 == 0 && rrc[nm] == 2 && index(X[i, 1], t ": --ablate ") == 1) { why = "the tool refuses the flag: " X[i, 1]; ST = "REOPEN"; return }
  if (U != "") { why = U; ST = "UNREAD"; return }
  if (rrc[nm] != (vd == "SAME" ? 0 : (vd == "DIFF" ? 1 : 2))) { why = "exit code " rrc[nm] " with VERDICT " vd; ST = "REOPEN"; return }
  if (vd != "SAME" && vd != "DIFF") {
    if (vd != "NO-VERDICT") { why = "VERDICT " vd; ST = "UNREAD" }
    else if (nother) { why = "exit code 2:" other1; ST = "REOPEN" }
    else if (ndead) { why = "dead driver:" dead1; ST = "UNREAD" }
    else if (n138) { t = lost1(); if (ad && t == "") { why = substr(g1, 3); ST = "LOST1" } else { why = "a #138 shape that is not LOST1 (condition" t "):" g1; ST = "UNREAD" } }
    else { why = "NO-VERDICT without a reason line"; ST = "UNREAD" }
    return
  }
  if ((t = complete()) != "") { why = "no complete report: " t; ST = "UNREAD"; return }
  if (rrc[nm] != crc || vd != cvd) add("exit code " rrc[nm] " " vd ", want " crc " " cvd)
  if (ad) { t = classes(); if (t != "") add(t); if (cv != cvd || cb != cw["base"] || ca != cw["ablated"]) add("class line " cv " " cb " -> " ca) }
  else {
    for (i = 1; i <= ncf; i++) if (fv[cfn[i]] != cw[cfn[i]]) add(cfn[i] " reads " fv[cfn[i]])
    if ("deopts" in cw) for (i = 1; i <= ndc; i++) if (dc[i] "" != cw["deopts"]) add("a leg has " dc[i] " deopt(s)")
  }
  ST = why == "" ? "PASS" : "REOPEN"
}
function judgeheld(nm, i0,   t, e, p, s, i) {
  why = ""; obs = " " HF; t = tool[i0]; sub(/\.sh$/, "", t); e = "raw/" nm "/err"; p = "raw/" nm "/out"; s = "raw/" nm "/starts"; ST = "REOPEN"
  if (HE != "") { why = HE; ST = "UNREAD"; return }
  if (HF == "-") { why = "no candidate is left on this node: derive the candidates again"; return }
  if (rrc[nm] !~ /^[0-9]+$/ || rrc[nm] >= 126) { why = rrc[nm] == 142 ? "cap hit (120 s)" : "exit code [" rrc[nm] "]"; ST = "UNREAD"; return }
  for (i = 1; i <= N[p]; i++) if (X[p, i] ~ /^VERDICT /) { why = "the tool does not refuse " HF ": " X[p, i]; return }
  if (N[p] + 0 == 0 && index(X[e, 1], t ": --ablate ") == 1) {
    if (N[e] != 2 || X[e, 1] != t ": --ablate " HF " has no effect on this node: --v8-options shows " HD " with it" || X[e, 2] != "VERDICT NO-VERDICT") { why = "another text: " X[e, 1]; return }
    if (rrc[nm] != 2) { why = "exit code " rrc[nm] ", want 2"; return }
    if (tree[nm]) { why = "an --out tree"; return }
    if (N[s] == nst[i0] && X[s, 1] == "--version" && X[s, 2] == "--v8-options" && X[s, 3] == HF " --v8-options") { ST = "PASS"; return }
    why = N[s] + 0 " node starts, last [" X[s, N[s]] "]"; ST = "UNREAD"; return
  }
  why = "no refusal of " HF " and no report, stderr [" X[e, 1] "]"; ST = "UNREAD"
}
function judgemut(nm, i0, cell,   t, f, i, a) {   # -> ST = FAILS (the row check goes red on a reading of the mutant's own), PASSES, UNREAD
  why = ""; nm0 = nm; setcell(cell); f = args[i0]; sub(/^.*--ablate /, "", f); nodd1 = ""
  read(nm, tool[i0], f, 1); ST = "UNREAD"
  if (U != "") { why = U; return }
  if (rrc[nm] != (vd == "SAME" ? 0 : (vd == "DIFF" ? 1 : 2))) { why = "exit code " rrc[nm] " with VERDICT " vd; return }
  if (vd == "NO-VERDICT") {
    if (ndead) { why = "dead driver:" dead1; return }
    if (nodd1 != "") { why = nodd1; return }   # only "no optimized compile" is a reading of its own
    if (ad) { if (n138 != nn || !nn) { why = "NO-VERDICT:" other1 g1; return }
      t = lost1(); split(g1, a, " "); f = a[3]; sub(/:$/, "", f); why = g1 (t ~ / 5$/ ? " (condition 5: not `old 0 in the window` in both counts lines)" : "")   # 1, 2 and 5 as in a row; the leg it names must read NONZERO in the mutant's own lists
      if (t == "") ST = "PASSES"; else if ((t == " 3" || t == " 3 4") && cls(per[f]) == "NONZERO") ST = "FAILS"; return }
    if (!nother) { why = "NO-VERDICT without a reason line"; return }
  } else if ((t = complete()) != "") { why = "no complete report: " t; return }
  if (ad) t = classes(); else { t = ""; for (i = 1; i <= ncf; i++) if (fv[cfn[i]] != cw[cfn[i]]) t = t " " cfn[i] "=" fv[cfn[i]] }
  ST = t == "" ? "PASSES" : "FAILS"; if (t == "") why = "VERDICT " vd " with the row's own reading"
}
function two(k) { return k < 10 ? "0" k : "" k }
function seen(i0, s) { if (!((i0, s) in sc)) { so[i0, ++ns[i0]] = s } sc[i0, s]++ }

END {
  # ---- Y0: identity and completeness ----
  if (!eof) note("the input stream was cut")
  if (nodd) note(nodd " line(s) without a known tag")
  if (nmiss) note("missing:" miss)
  t = ""; for (i = 1; i <= nkeys; i++) if (node[KEYS[i]] == "") t = t " " KEYS[i]
  if (t != "") note("node.tsv lacks" t)
  t = node["platform"] "/" node["arch"] "/" node["uname_s"] "/" node["uname_m"]; if (t != "linux/x64/Linux/x86_64") note("host " t ", want linux/x64/Linux/x86_64")
  v = node["version"]; if (v !~ /^v[0-9]+\.[0-9]+\.[0-9]+$/) note("version [" v "]")
  major = v; sub(/^v/, "", major); sub(/\..*$/, "", major); if (major != 22 && major != 24 && major != 26) note("no expectation for major [" major "]")
  if (label != node["want"]) note("read as leg " label ", its node.tsv says " node["want"])
  if (label == "22.23.5" || label == "24.22.3" || label == "26.8.2" || label == "26.13.1") { if (node["kind"] != "exact" || v != "v" label) note("leg " label " got " node["kind"] " " v) }
  else if (label == "22" || label == "24" || label == "26") { if (node["kind"] != "latest" || major != label) note("leg " label " got " node["kind"] " " v) }
  else note("unknown leg label " label)
  if (node["probes"] != "ok") note("probe files, roots or fixtures differ from SHA256SUMS")
  if (caprc != "0") note("capture step exit [" caprc "]")
  if (tmpleft != "0") note("the capture step left [" tmpleft "] entries in its TMPDIR / cwd")
  if (fin["alive_control"] != "1") note("the alive check did not see its control [" fin["alive_control"] "]")
  if (nmut != 2 || mutn["allocation-diff.sh"] != "1" || mutn["deopt-diff.sh"] != "1") note("mutant anchors: [" mutn["allocation-diff.sh"] "] / [" mutn["deopt-diff.sh"] "] matches, want 1 / 1")
  if (!man || manbad != 0 || manok != nfile || mansame != "same") note("MANIFEST: " manok + 0 " of " nfile + 0 " files OK, " manbad + 0 " problem line(s), file list " (man ? mansame : "not read"))
  if (nid != 10) note(nid + 0 " rows in rows.tsv, want 10")
  # the plan: every row but AA-3, K times, and each MF row's mutant, KM times
  for (i = 1; i <= nid; i++) {
    d = id[i]; cell[d] = cells[d, major]; if (cell[d] ~ / body=/) { twin[d] = cell[d]; sub(/^.* body=/, "", twin[d]); sub(/ .*$/, "", twin[d]); continue }
    for (k = 1; k <= K; k++) { q = d "." two(k); plan[q] = "row " d " " k; np++; pl[np] = q }
    if (d ~ /^MF-/) for (k = 1; k <= KM; k++) { q = "mut." d "." two(k); plan[q] = "mut " d " " k; np++; pl[np] = q }
  }
  for (i = 1; i <= np; i++) {
    q = pl[i]; split(plan[q], a, " "); len = a[3] % 2 ? 36 : 120
    if (!(q in rkind)) { if (!nabs++) abs1 = q; continue }
    if (rnf[q] != 11 || rkind[q] != a[1] || rid[q] != a[2] || rk[q] != a[3] || rlen[q] != len || rst[q] != N["raw/" q "/starts"] + 0) { if (!nbadrow++) badrow = q }
    if (!(("raw/" q "/out") in has) || !(("raw/" q "/err") in has) || !(("raw/" q "/starts") in has) || !(("raw/" q "/left") in has)) { if (!nnof++) nof = q }
    if (rleft[q] != "0" || N["raw/" q "/left"] + 0 != 0) { if (!nleft++) left1 = q " " X["raw/" q "/left", 1] }
    if (ralive[q] != "0") { if (!nliv++) liv = q }
    if (rms[q] + 0 > slow) { slow = rms[q] + 0; slowq = q } sum += rms[q]
  }
  for (i = 1; i <= nrun - ndup; i++) if (!(order[i] in plan)) { if (!nxt++) xt = order[i] }
  for (f in has) if (f ~ /^raw\//) { q = substr(f, 5); sub(/\/.*$/, "", q); if (!(q in plan)) stray[q] = 1; if (f ~ /^raw\/[^\/]+\/tree\//) tree[q] = 1 }
  for (q in stray) nstray++
  if (nabs) note(nabs " planned run(s) not recorded, first " abs1)
  if (nxt || ndup) note(nxt + ndup " run row(s) too many, first " (nxt ? xt : dup))
  if (nstray) note(nstray " raw director" (nstray == 1 ? "y" : "ies") " without a planned run")
  if (nbadrow) note(nbadrow " run row(s) differ from the plan, first " badrow)
  if (nnof) note(nnof " run(s) without a raw file, first " nof)
  if (nleft) note(nleft " run(s) left files, first " left1)
  if (nliv) note(nliv " run(s) left a process alive, first " liv)
  if (fin["calls"] != np) note("capture.end says " (fin["calls"] == "" ? "no" : fin["calls"]) " calls, the plan has " np)
  probe(cand["HELD-A"]); if (HE == "" && (held["flag"] != HF || held["default"] != HD)) note("the capture took " held["flag"] ", the listings say " HF)
  if (y0 == "") printf "Y0 KEEP linux x64, node %s (V8 %s), %d of %d calls stored, nothing left over\n", v, node["v8"], np, np; else printf "Y0 NOT READABLE %s\n", y0

  # ---- the rows ----
  for (i = 1; i <= nid; i++) {
    d = id[i]; c = cell[d]; src = (d in twin) ? twin[d] : d; good = lost = nre = nun = mf = mp = mu = 0; re1 = un1 = mu1 = mobs = ""; nb = 0; split("", bodies); held1 = c ~ / HELD /
    for (k = 1; k <= K; k++) {
      q = src "." two(k); if (!(q in rkind)) { if (!nun++) un1 = q " is not recorded"; continue }
      if (held1) judgeheld(q, d); else judge(q, src, c)
      if (d in twin && (ST == "PASS" || ST == "REOPEN")) { if (!(body in bodies)) { bodies[body] = 1; if (++nb > 1) { if (!nre++) re1 = q " differs below the head from an earlier report"; else if (ST == "REOPEN") nre++; continue } } }
      if (ST == "PASS") good++; else if (ST == "LOST1") { lost++; nl++; lostt[nl] = q " " why } else if (ST == "REOPEN") { if (!nre++) re1 = q " " why } else if (!nun++) un1 = q " " why
      if (ST != "UNREAD" && !(d in twin)) seen(d, "rc " rrc[q] obs)
    }
    na = !(d ~ /^MF-/) || c ~ /^0 /   # no mutant, or the row reads the same without the flag (MF-A3 on 22)
    if (d ~ /^MF-/) for (k = 1; k <= KM; k++) {
      q = "mut." d "." two(k); if (!(q in rkind)) { mu++; if (mu1 == "") mu1 = q " is not recorded"; continue }
      judgemut(q, d, c); if (ST == "FAILS") mf++; else if (ST == "PASSES") { mp++; if (mu1 == "") mu1 = q " passes the row: " why } else { mu++; if (mu1 == "") mu1 = q " " why }
      s = "rc " rrc[q] " " vd obs; if (mobs == "") mobs = s; else if (mobs != s) mobs = mobs " / " s
    }
    if (c == "") { nre = 0; nun = K; un1 = "no expectation for major [" major "]" }
    un = nun + (na ? 0 : KM - mf); many = lost > 1; st = (nre || many) ? "REOPEN" : ((un || good + lost != K) ? "NOT READABLE" : "KEEP")
    s = "ROW " d " " st " " good + lost " of " K (lost ? " (LOST1 " lost ")" : "")
    if (d in twin) s = s ", " nb " distinct report(s) below the head over both path lengths"
    if (d ~ /^MF-/) s = s "; mutant " (na ? "N/A" : "fails " mf " of " KM)
    if (nre) s = s "; " nre " run(s) differ, first " re1
    if (many) s = s "; " lost " runs lost one GC line each (LOST1), at most 1 of " K " may: STOP, ask the maintainer"
    if (un && (nre || many)) s = s "; ALSO NOT READABLE"
    if (nun) s = s "; " nun " run(s) unreadable, first " un1
    if (!na && mf != KM) s = s "; the mutant proves nothing: " mu1
    if (y0 != "") s = s " [alone; the leg is NOT READABLE]"
    print s
    if (nre || many) rr = rr " " d; if (un || st == "NOT READABLE") ur = ur " " d
    if (d ~ /^MF-/) mrep[d] = mobs
  }
  # ---- reported, judges nothing ----
  for (i = 1; i <= nl; i++) print "REPORT LOST1 " lostt[i]
  for (i = 1; i <= nid; i++) { d = id[i]; for (k = 1; k <= ns[d]; k++) printf "REPORT SEEN %s %dx %s\n", d, sc[d, so[d, k]], so[d, k]; if (d in mrep) print "REPORT MUTANT " d " " mrep[d] }
  printf "REPORT TIME sum %d s, slowest call %d ms (%s)\n", sum / 1000, slow, slowq
  if (eof && !started && !nrun) print "REPORT NOTRUN no call was started"
  leg = (y0 != "" || ur != "") ? "NOT READABLE" : (rr != "" ? "REOPEN" : "KEEP")
  s = "U3 LEG " label " (" (v == "" ? "no-version" : v) "): " leg
  if (y0 != "") s = s "; Y0"; if (ur != "") s = s "; unreadable rows" ur; if (rr != "") s = s "; REOPEN rows" rr
  print s; exit (leg == "NOT READABLE" ? 1 : 0)
}
