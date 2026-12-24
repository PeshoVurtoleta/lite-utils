# read-g4.awk -- L8 G4 verdict lines for one leg (INTAKE-g4.md section 4). Input: the tagged stream of read-g4.sh.
# Prints `X0`..`X5 <KEEP|REOPEN|VOID|NO-VERDICT|VACUOUS|N/A> <detail>`, `REPORT ...` lines, and last `G4 LEG <label> (<version>): KEEP|REOPEN|NO-VERDICT`.
# VOID = the leg cannot be judged on that assertion (a run died, a control did not fire, a file is missing) -> leg NO-VERDICT.
# REOPEN = the leg was read and x64 does not do what arm64 did -> leg REOPEN. The exit code is 1 only for NO-VERDICT.
BEGIN {
  FS = "\t"; npl = 0; nr = 0; ng = 0; nm = 0; nmiss = 0; eof = 0
  MAXB = 268435456; MAXL = 20000
  ALLOW["22"] = "before instruction selection"   # x64; arm64 prints V8.TFTurboshaftRecreateSchedule (INTAKE-g4.md section 9)
  ALLOW["24"] = "V8.TFTurboshaftSpecialRPOScheduling"; ALLOW["26"] = "V8.TFTurboshaftSpecialRPOScheduling"
  np = split("ea-esc-prop:ea-noesc-prop fold-1:fold-arr callee-a:callee-b wb-smi:wb-obj guard-a:guard-b", PAIR, " ")
  nf = split("callee-a callee-b ea-esc-prop ea-noesc-prop fold-1 fold-arr guard-a guard-b nest-1 wb-obj wb-smi", FXS, " ")
}
$1 == "MISSING" { miss = miss " " $2; nmiss++; next }
$1 == "PLAN" { npl++; pid[npl] = $2; grp[$2] = $3; cell[$2] = $4; plen[$2] = $6; next }
$1 == "CORPUS" { inc[$2] = 1; ck[$2 "\t" $3 "\t" $4 "\t" $6] = $5; next }     # version, fixture, K|W, count, key
$1 == "NODE" { node[$2] = $3; next }
$1 == "RUN" { nr++; seen[$2]++; rc[$2] = $3; bytes[$2] = $5; len[$2] = $8; if ($7 + 0 > 0) extra++; next }
$1 == "END" { if ($2 == "alive") alive = $3; next }
$1 ~ /^RC_/ { rcf[substr($1, 4)] = $2; next }
$1 ~ /^TMP_/ { tmpl[substr($1, 5)] = $2; next }
$1 == "IDG" { idg = $2; next }
$1 == "IDM" { idm = $2; next }
$1 == "LM" { nm++; lm[nm] = $0; sub(/^LM/, "", lm[nm]); next }
$1 == "LG" {
  ng++; lg[ng] = $0; sub(/^LG/, "", lg[ng]); id = $3
  if ($2 == "ERR") { nerr++; next }
  if ($2 == "R") { nrec[id]++; done[id] = $4; units[id] = $5; forge[id] = $6; osr[id] = $7; ban[id] = $8; lines[id] = $9; if ($10 + 0 > 0) xrec = xrec " " id; nodyn[id] = $11; next }
  set[$2 "\t" id] = set[$2 "\t" id] $4 " x " $5 "\n"
  cnt[$2 "\t" id "\t" $5] = $4
  if ($2 == "K" || $2 == "W") { nk[id]++; kt[id "\t" nk[id]] = $2; kk[id "\t" nk[id]] = $5 }
  next
}
$1 == "EOF_OK" { eof = 1; next }
$1 == "STARTED" { started = 1; next }
function ran(id) { return ((id in rc) && rc[id] == "0" && nrec[id] == 1 && done[id] >= 1) }
function note(s, t) { if (s == "") return t; if (length(s) > 400) return (s ~ / \.\.\.$/) ? s : s " ..."; return s "; " t }
# distinct multisets of type t over the runs of one group and cell; sets nrun, nbad (runs that died), nzero (runs without exactly 1 unit)
function distinct(t, g, c,   i, id, d, s) {
  split("", dseen); d = 0; nrun = 0; nbad = 0; nzero = 0
  for (i = 1; i <= npl; i++) {
    id = pid[i]; if (grp[id] != g || cell[id] != c) continue
    nrun++; if (!ran(id)) { nbad++; continue }
    if (units[id] != 1) nzero++
    s = set[t "\t" id]; if (!(s in dseen)) { dseen[s] = 1; d++ }
  }
  return d
}
function say(x, st, det) {
  verdict[x] = st
  if (x != "X0" && verdict["X0"] != "KEEP") { printf "%s NO-VERDICT X0 is not KEEP (alone it reads %s)%s\n", x, st, (det == "" ? "" : ": " det); return }
  printf "%s %s%s\n", x, st, (det == "" ? "" : " " det)
}
function judge(x, v, r, ok) { if (v != "") say(x, "VOID", (r == "") ? v : v "; ALSO REOPEN: " r); else if (r != "") say(x, "REOPEN", r); else say(x, "KEEP", ok) }
END {
  ver = node["version"]; major = ver; sub(/^v/, "", major); sub(/\..*$/, "", major)
  if (label == "") label = node["want"]
  if (label == "") label = "?"
  # ---- X0 identity and lanes
  v = ""
  if (!eof) v = note(v, "the input stream was cut")
  if (nmiss) v = note(v, "missing or empty:" miss)
  if (npl != 101) v = note(v, "plan rows " npl ", want 101")
  if (node["platform"] != "linux" || node["arch"] != "x64" || node["uname_m"] != "x86_64" || node["uname_s"] != "Linux") v = note(v, "host " node["platform"] "/" node["arch"] "/" node["uname_s"] "/" node["uname_m"] ", want linux/x64/Linux/x86_64")
  if (node["kind"] == "exact") { if (ver != "v" node["want"]) v = note(v, "node " ver ", want v" node["want"]) }
  else if (node["kind"] == "latest") { if (major != node["want"] || ver !~ /^v[0-9]+\.[0-9]+\.[0-9]+$/) v = note(v, "node " ver ", want v" node["want"] ".x") }
  else v = note(v, "leg kind [" node["kind"] "]")
  if (node["want"] != "" && label != node["want"]) v = note(v, "read as leg " label ", its node.tsv says " node["want"])
  if (!(major in ALLOW)) v = note(v, "no banner rule for major [" major "]")
  if (node["probes"] != "ok") v = note(v, "probe shas not ok")
  if (idg !~ /^GNU Awk /) v = note(v, "gawk lane says [" idg "]")
  if (idm !~ /^mawk /) v = note(v, "mawk lane says [" idm "]")
  if (nerr) v = note(v, nerr " unreadable run(s)")
  bad = 0; for (i = 1; i <= npl; i++) if (nrec[pid[i]] != 1) bad++
  if (bad) v = note(v, bad " planned run(s) without one lane record")
  bad = (ng != nm); for (i = 1; i <= ng && !bad; i++) if (lg[i] != lm[i]) bad = i
  if (bad) v = note(v, "gawk and mawk lanes differ (" ng " / " nm " records, first at " bad ")")
  say("X0", (v == "") ? "KEEP" : "VOID", (v == "") ? ver " v8 " node["v8"] " linux-x64; " ng " records, both lanes equal" : v)
  # ---- X1 units, banner, forge, one key set per A1 cell
  v = ""; r = ""; good = 0
  for (i = 1; i <= npl; i++) {
    id = pid[i]; g = grp[id]
    if (g != "A1" && g != "A2" && g != "A4") continue
    if (!ran(id)) { v = note(v, id " died (rc " rc[id] ", done " done[id] + 0 ")"); continue }
    bad = 0
    if (units[id] != 1) { r = note(r, id " WARMUP: " units[id] " units, cell VOID"); bad = 1 }
    if (forge[id] != units[id]) { r = note(r, id " FORGE: log " forge[id] ", units " units[id]); bad = 1 }
    if (units[id] == 1 && ban[id] != ALLOW[major]) { r = note(r, id " BANNER " ban[id]); bad = 1 }
    if (nodyn[id] + 0 > 0) { r = note(r, id " STUBNAME: a stub Call without a builtin name"); bad = 1 }
    if (!bad) good++
  }
  split("ea-esc-prop fold-arr nest-1 wb-obj guard-a", five, " ")
  for (i = 1; i <= 5; i++) { d = distinct("S", "A1", five[i]); if (d > 1 || (!nbad && d != 1)) r = note(r, "A1 " five[i] " KEY: " d " distinct over " nrun) }
  for (i = 1; i <= npl; i++) {
    id = pid[i]; if (grp[id] != "FC") continue
    wu = (cell[id] == "forge-only") ? 1 : 2; wf = wu - 1
    if (!ran(id) || units[id] != wu || forge[id] != wf) v = note(v, id " forge control did not fire (units " units[id] ", log " forge[id] ", want " wu " / " wf ")")
  }
  judge("X1", v, r, good " / 85 runs with 1 unit, forge 1, the major's banner; 5 / 5 A1 cells 1 key set; 6 / 6 forge controls fired")
  # ---- X2 must-fail pairs
  v = ""; r = ""; ok = ""
  for (i = 1; i <= np; i++) {
    split(PAIR[i], ab, ":")
    d1 = distinct("S", "A2", ab[1]); b1 = nbad; z1 = nzero; d2 = distinct("S", "A2", ab[2]); b2 = nbad; z2 = nzero
    if (b1 + b2) v = note(v, PAIR[i] " has " b1 + b2 " dead run(s)")
    if (z1 + z2) { r = note(r, PAIR[i] " VOID: " z1 + z2 " run(s) without 1 unit"); continue }
    if (d1 > 1 || d2 > 1 || (!(b1 + b2) && (d1 != 1 || d2 != 1))) { r = note(r, PAIR[i] " VARIES (" d1 " / " d2 " distinct)"); continue }
    if (ran("A2." ab[1] ".1") && ran("A2." ab[2] ".1") && set["K\tA2." ab[1] ".1"] == set["K\tA2." ab[2] ".1"]) { r = note(r, PAIR[i] " reads SAME"); continue }
    ok = ok " " PAIR[i]
  }
  judge("X2", v, r, "5 / 5 pairs DIFF (callee pair: +helper-natives)")
  # ---- X3 NORM and OSR
  v = ""; r = ""; mut = 0; mt = ""
  split("ea-esc-prop fold-2 wb-any guard-b call-inlined", r2, " ")
  for (i = 1; i <= 5; i++) {
    d = distinct("S", "A4", r2[i])
    if (nbad) v = note(v, "A4 " r2[i] " has " nbad " dead run(s)")
    if (nzero) { r = note(r, "A4 " r2[i] " VOID: " nzero " run(s) without 1 unit"); continue }
    if (d > 1 || (!nbad && d != 1)) r = note(r, "A4 " r2[i] " NORM: " d " distinct over " nrun)
    d = distinct("M", "A4", r2[i]); mt = mt " " r2[i] "=" d; if (d > 1) mut++
  }
  if (major == "22" && !mut) v = note(v, "NORM control toothless: the raw-pointer key reads 1 distinct in every cell")
  osrs = ""; miss5 = 0
  for (i = 1; i <= npl; i++) {
    id = pid[i]; if (grp[id] != "OSR") continue
    if (!ran(id)) { v = note(v, id " died (rc " rc[id] ")"); continue }
    osrs = osrs " " units[id] "/" osr[id] "/" forge[id]
    n = split(osr[id], q, ","); if (units[id] + 0 > 0) for (j = 1; j <= n; j++) if (q[j] == "0") r = note(r, id " OSR: a unit with 0 OsrValue")
    if ((major == "22") ? (units[id] != 1 || osr[id] != "5") : (units[id] != 0)) miss5++
  }
  judge("X3", v, r, "5 / 5 NORM cells 1 key set over 6 runs; no OSR unit without OsrValue")
  # ---- X4 budget and retention
  v = ""; r = ""; bad = 0; maxb = 0; maxk = 0
  for (i = 1; i <= npl; i++) { id = pid[i]; if (seen[id] != 1 || len[id] != plen[id]) bad++; if (bytes[id] + 0 > maxb) maxb = bytes[id] + 0; if (lines[id] + 0 > maxk) maxk = lines[id] + 0 }
  if (nr != 101 || bad) v = note(v, "INCOMPLETE: " nr " run rows, " bad " planned run(s) not stored once at the planned path length")
  split("capture lane-gawk lane-mawk", st, " ")
  for (i = 1; i <= 3; i++) {
    if (rcf[st[i]] != "0") v = note(v, st[i] ".rc reads [" rcf[st[i]] "]")
    if (tmpl[st[i]] != "0") v = note(v, st[i] " left [" tmpl[st[i]] "] TMPDIR entries")
  }
  if (alive != "0") v = note(v, "live node processes after the capture: [" alive "]")
  if (maxb > MAXB) r = note(r, "a stdout of " maxb " bytes")
  if (maxk > MAXL) r = note(r, "a kept section of " maxk " lines")
  judge("X4", v, r, "101 runs; largest stdout " maxb " bytes, largest kept section " maxk " lines; 0 left")
  # ---- X5 x64 StoreWB keys against the arm64 corpus (exact legs)
  if (node["kind"] == "latest") say("X5", "N/A", "latest-of-major leg (G4-A2)")
  else if (!(ver in inc)) say("X5", "VOID", "no arm64 corpus for " ver)
  else {
    r = ""; teeth = 0; v = ""; ncell = 0
    for (f = 1; f <= nf; f++) {
      fx = FXS[f]; split("", want); split("", wantw); split("", uni); has = 0
      for (k in ck) { split(k, q, "\t"); if (q[1] != ver || q[2] != fx) continue; if (q[3] == "K") { want[q[4]] = ck[k]; has = 1 } else wantw[q[4]] = ck[k] }
      if (!has) { v = note(v, "corpus has no " fx); continue }
      ncell++; dw = 0; dk = ""
      for (i = 1; i <= npl; i++) {
        id = pid[i]; if ((grp[id] != "A1" && grp[id] != "A2") || cell[id] != fx) continue
        if (!ran(id)) { v = note(v, id " died"); continue }
        for (k in want) if (cnt["K\t" id "\t" k] + 0 != want[k] + 0) { if (k ~ /^StoreWB/) { if (index(dk, k) == 0) dk = note(dk, k) } else other[fx "\t" k] = want[k] + 0 " -> " cnt["K\t" id "\t" k] + 0 }
        for (j = 1; j <= nk[id]; j++) {
          k = kk[id "\t" j]
          if (kt[id "\t" j] == "K" && !(k in want)) { if (k ~ /^StoreWB/) { if (index(dk, k) == 0) dk = note(dk, k) } else other[fx "\t" k] = "0 -> " cnt["K\t" id "\t" k] }
          if (kt[id "\t" j] == "W" && (!(k in wantw) || wantw[k] + 0 != cnt["W\t" id "\t" k] + 0)) dw = 1
        }
      }
      teeth += dw; if (dk != "") r = note(r, fx " StoreWB differs from arm64: " dk)
    }
    if (v != "" || r != "") judge("X5", v, r, "")
    else if (!teeth) say("X5", "VACUOUS", ncell " cells equal, but with K4 off they are equal too: says nothing about K4 on x64")
    else say("X5", "KEEP", ncell " cells: StoreWB keys equal arm64; with K4 off " teeth " cell(s) differ")
  }
  # ---- reported, judges nothing
  # the capture step never started (no node from setup-node, or the version / host / probe check failed): overall-g4.awk reads the leg as NOT-RUN
  if (eof && !started && nr == 0 && rcf["capture"] == "") print "REPORT NOTRUN no node run was started on this leg"
  printf "REPORT NORM control distinct sets per cell:%s\n", mt
  printf "REPORT OSR runs (units/OsrValue/forge):%s; %d differ from arm64's reading (%s)\n", osrs, miss5, (major == "22") ? "1 unit, 5 OsrValue" : "0 units"
  s = ""; for (i = 1; i <= npl; i++) if (grp[pid[i]] == "NC") s = s " " cell[pid[i]] "=" (ran(pid[i]) ? units[pid[i]] : "dead")
  printf "REPORT natural-loop control units:%s\n", s
  printf "REPORT OPKEY old key on fold-1 / fold-arr: %s\n", (ran("A2.fold-1.1") && ran("A2.fold-arr.1") && units["A2.fold-1.1"] == 1 && units["A2.fold-arr.1"] == 1) ? ((set["O\tA2.fold-1.1"] == set["O\tA2.fold-arr.1"]) ? "SAME (control fired)" : "DIFF (control did not fire)") : "unreadable"
  printf "REPORT runs with an X record:%s; runs that left other files: %d\n", (xrec == "") ? " none" : xrec, extra + 0
  no = 0; for (k in other) { no++; printf "REPORT XARCH %s: %s (arm64 -> x64)\n", k, other[k] }
  if (node["kind"] == "exact") printf "REPORT XARCH differing keys other than StoreWB: %d\n", no
  leg = "KEEP"
  for (i = 0; i <= 5; i++) { s = verdict["X" i]; if (s == "REOPEN" && leg == "KEEP") leg = "REOPEN"; if (s != "KEEP" && s != "REOPEN" && s != "VACUOUS" && s != "N/A") leg = "NO-VERDICT" }
  printf "G4 LEG %s (%s): %s\n", label, (ver == "") ? "no node" : ver, leg
  exit (leg == "NO-VERDICT") ? 1 : 0
}
