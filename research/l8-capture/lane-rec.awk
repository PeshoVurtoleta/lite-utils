# lane-rec.awk -- one run's records for the reader. Call: awk -v id=<run> -f lane-rec.awk sect=s STDOUT sect=k KEYS sect=t STUBKEYS sect=e OLDKEYS sect=f FORGE
# (KEYS = ir-key-ruled.awk, STUBKEYS = ir-key-stub.awk, OLDKEYS = ir-extract.awk, FORGE = forge-count.awk.) Tab-separated:
#   R <id> <done lines> <units> <forge> <OsrValue per unit> <banner per unit> <most kept lines> <X records> <stub calls without a name>
#   K / S / M / W / O <id> <count> <key>   multisets: K the ruled key K1-K5; S = K + ` stub=<name>` (Q-L8-STUBKEY (a)); M = K with DeoptimizeIf's
#     raw meta kept (the NORM mutant); W = StoreWB with K4 off; O = the old key (ir-extract.awk OP fields 4-6)
BEGIN { FS = "\t"; units = 0; done = 0; forge = "none"; maxl = 0; nx = 0; nodyn = 0; bn = ""; osr = "" }
function add(t, k) { gsub(/\t/, " ", k); c[t "\t" k]++ }
sect == "s" { if ($0 == "done") done++; next }
sect == "f" { if (FNR == 1) forge = $1; next }
sect == "e" { if ($1 == "OP") add("O", $4 " " $5 " " $6); next }
sect == "t" { if ($1 == "KEY") { add("S", $4); if ($4 ~ / stub=dyn$/) nodyn++ } next }
sect == "k" {
  if ($1 == "U") { units++; ix[units] = $2 + 0; u[units] = $4; o[$2 + 0] = 0; if ($5 + 0 > maxl) maxl = $5 + 0 }
  else if ($1 == "ALLOP") { if ($3 == "OsrValue") o[$2 + 0]++ }
  else if ($1 == "X") nx++
  else if ($1 == "OP") { op = $4; meta = $5 }
  else if ($1 == "RAW") { raw = $4 }
  else if ($1 == "KEY") {
    add("K", $4)
    add("M", (op == "DeoptimizeIf") ? op " " raw : $4)
    if (op == "StoreWB") add("W", op " " meta)
  }
}
END {
  for (i = 1; i <= units; i++) { bn = bn (i > 1 ? "," : "") u[i]; osr = osr (i > 1 ? "," : "") o[ix[i]] }
  printf "R\t%s\t%d\t%d\t%s\t%s\t%s\t%d\t%d\t%d\n", id, done, units, forge, (units ? osr : "-"), (units ? bn : "-"), maxl, nx, nodyn
  for (k in c) { i = index(k, "\t"); printf "%s\t%s\t%d\t%s\n", substr(k, 1, i - 1), id, c[k], substr(k, i + 1) }
}
