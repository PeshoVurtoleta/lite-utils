# overall-g4.awk -- offline: the overall rule of INTAKE-g4.md section 5 over the 8 legs' reader outputs (concatenated, any order).
# OVERALL REOPEN = a leg with X0 KEEP has a REOPEN finding. KEEP = all legs that ran read KEEP, each major 22 / 24 / 26 has a KEEP leg, the old-key
# control fired on >= 1 leg. Everything else = PENDING. A leg whose capture step never
# started (REPORT NOTRUN) is NOT-RUN. A leg without any output is NOT-RUN only when -v norun="<label> ..." names it: the saved job record must
# show 0 steps and no runner. Without that record it makes the overall PENDING, and so does an output cut before its G4 LEG line.
BEGIN { n = split("22.23.5 24.22.3 26.3.1 26.8.2 26.13.1 22 24 26", LEG, " "); for (i = 1; i <= n; i++) known[LEG[i]] = 1; x0 = 0; f = ""; open = 0; k = split(norun, NRL, " "); for (i = 1; i <= k; i++) norec[NRL[i]] = 1 }
function cut() { if (open) { why = why " output-cut"; if (f != "") re = re " output-cut:" f } }
/^X0 / { cut(); open = 1; x0 = ($2 == "KEEP"); f = ""; nrun = 0; op = 0 }
/^REPORT NOTRUN / { nrun = 1 }
/^X[1-5] / { if (x0 && ($2 == "REOPEN" || index($0, "ALSO REOPEN: "))) f = f " " $1 }
/^REPORT OPKEY / { op = index($0, "SAME (control fired)") > 0 }
/^G4 LEG / {
  open = 0; l = $3; if (f != "") { re = re " " l ":" f; gsub(/: /, ":", re) }
  if (!(l in known)) { why = why " unknown-leg:" l; next }
  if (l in got) { why = why " twice:" l; next }
  got[l] = (nrun && $NF == "NO-VERDICT") ? "NOT-RUN" : $NF; ver[l] = ($4 == "(no") ? "-" : $4; sub(/:$/, "", ver[l])
  if (got[l] == "NOT-RUN") nrl++
  else if ($NF == "NO-VERDICT") why = why " no-verdict:" l
  else if ($NF == "KEEP") { m = $4; sub(/^\(v/, "", m); sub(/\..*$/, "", m); keep[m]++ }
  else if ($NF != "REOPEN") why = why " bad-line:" l
  if (op && $NF != "NO-VERDICT") opn++
  x0 = 0; f = ""; op = 0; nrun = 0
}
END {
  cut(); for (i = 1; i <= n; i++) if (!(LEG[i] in got) && !(LEG[i] in norec)) why = why " no-output:" LEG[i]
  for (i = 1; i <= n; i++) printf "LEG %s %s %s\n", LEG[i], (LEG[i] in got) ? ver[LEG[i]] : "-", (LEG[i] in got) ? got[LEG[i]] : "NOT-RUN"
  split("22 24 26", M, " "); for (i = 1; i <= 3; i++) if (!(M[i] in keep)) why = why " no-KEEP-leg:" M[i]
  if (!opn) why = why " old-key-control-never-fired"
  if (re != "") print "OVERALL REOPEN:" re " (STOP, ask the maintainer)"
  else if (why != "") print "OVERALL PENDING:" why
  else print "OVERALL KEEP"
}
