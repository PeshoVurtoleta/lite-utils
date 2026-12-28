# overall-u3.awk -- offline: INTAKE-u3.md section 6 over the 7 legs' reader outputs (concatenated, any order). One OVERALL line per row, then the summary.
# Row REOPEN = a leg with Y0 KEEP says REOPEN. Row KEEP = every leg that ran says KEEP and majors 22, 24 and 26 each have one. Else PENDING.
# A leg whose capture never started (REPORT NOTRUN) is NOT-RUN. A leg without any output is NOT-RUN only when -v norun="<label> ..." names it: the saved job
# record must show 0 steps and no runner. Without that record, or with an output cut before its U3 LEG line, no row can be KEEP.
BEGIN {
  n = split("22.23.5 24.22.3 26.8.2 26.13.1 22 24 26", LEG, " "); for (i = 1; i <= n; i++) known[LEG[i]] = 1
  m = split("MF-A1 MF-A2 MF-A3 MF-D1 MF-D2 AA-1 AA-2 AA-3 HELD-A HELD-D", ROW, " "); for (i = 1; i <= m; i++) isrow[ROW[i]] = 1
  k = split(norun, a, " "); for (i = 1; i <= k; i++) { if (a[i] in known) norec[a[i]] = 1; else why = why " norun-unknown:" a[i] }
}
function flush(l,   i, r) {   # the rows of the leg that ends here, under the name l
  for (i = 1; i <= m; i++) {
    r = ROW[i]
    if (st[r] == "REOPEN") { if (y0) re[r] = re[r] " " l; else alone[r] = alone[r] " " l }
    if (l in got && got[l] == "NOT-RUN") continue
    if (y0 && st[r] == "KEEP" && nr[r] == 1) { if (l in got) { keep[r, major] = 1; nk[r]++ } } else if (st[r] != "REOPEN" || !y0) not[r] = not[r] " " l
  }
}
function start() { split("", st); split("", nr); y0 = 0; notrun = 0 }
function cut() { if (open) { why = why " output-cut"; flush("output-cut") } }
/^Y0 / { cut(); start(); open = 1; y0 = ($2 == "KEEP"); next }
/^REPORT NOTRUN / { notrun = 1; next }
/^ROW / { if (!open) { why = why " row-outside-a-leg"; next } if (!($2 in isrow)) { why = why " unknown-row:" $2; next } nr[$2]++; if (st[$2] != "REOPEN") st[$2] = ($3 == "KEEP" || $3 == "REOPEN") ? $3 : "NOT"; next }
/^U3 LEG / {
  if (!open) { why = why " leg-line-without-Y0"; next }
  open = 0; l = $3; ver = $4; gsub(/[():]/, "", ver); major = ver; sub(/^v/, "", major); sub(/\..*$/, "", major); w = $5 == "NOT" ? "NOT READABLE" : $5; sub(/;$/, "", w)
  if (w != "KEEP" && w != "REOPEN" && w != "NOT READABLE") why = why " bad-line:" l
  if (!(l in known)) { why = why " unknown-leg:" l; flush("unknown-leg:" l); next }
  if (l in got) { why = why " twice:" l; flush("twice:" l); next }
  got[l] = (notrun && !y0) ? "NOT-RUN" : w; vers[l] = ver; flush(l); next
}
END {
  cut()
  for (i = 1; i <= n; i++) if (!(LEG[i] in got) && !(LEG[i] in norec)) why = why " no-output:" LEG[i]
  for (i = 1; i <= n; i++) { l = LEG[i]; if (l in got && l in norec) why = why " output-of-a-leg-named-norun:" l; print "LEG " l " " ((l in got) ? vers[l] " " got[l] : ((l in norec) ? "- NOT-RUN (no runner)" : "- no output")) }
  for (i = 1; i <= m; i++) {
    r = ROW[i]; t = ""
    if (not[r] != "") t = t " not-KEEP:" not[r]
    for (j = 22; j <= 26; j += 2) if (!((r, j) in keep)) t = t " no-KEEP-leg:" j
    v = re[r] != "" ? "REOPEN" : ((t != "" || why != "") ? "PENDING" : "KEEP"); c[v]++
    printf "OVERALL %s %s", r, v
    if (v == "REOPEN") printf ":%s (STOP, ask the maintainer)", re[r]
    if (v == "PENDING") printf ":%s%s", t, why
    if (v == "KEEP") printf " on %d leg(s)", nk[r]
    if (alone[r] != "") printf " | a leg that is NOT READABLE read REOPEN:%s", alone[r]
    printf "\n"
  }
  printf "OVERALL %d KEEP, %d REOPEN, %d PENDING of %d rows%s\n", c["KEEP"], c["REOPEN"], c["PENDING"], m, (why == "" ? "" : " | whole capture:" why)
}
