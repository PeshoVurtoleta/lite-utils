# mutate.awk -- single-match, count-checked literal replacement (no regex: index() only, so no metachar issue).
# Usage: awk -v oldf=OLD_FILE -v newf=NEW_FILE -f mutate.awk TARGET > OUT
# OLD_FILE / NEW_FILE hold the text followed by one line `@@END` (written as printf '%s\n@@END\n' "$text"), so a
# trailing newline in the text and an empty text are both exact. TARGET must end with a newline.
# Exit 0 = exactly one match replaced; exit 3 = match count != 1 (count on stderr); exit 4 = unreadable input.
function slurp(f,    s, l, n, r, have) {
  s = ""; n = 0; have = 0
  while ((r = (getline l < f)) > 0) {
    if (l == "@@END") { have = 1; break }
    s = (n == 0) ? l : (s "\n" l)
    n++
  }
  close(f)
  if (r < 0 || !have) { printf "mutate.awk: cannot read %s (or no @@END line)\n", f > "/dev/stderr"; exit 4 }
  return s
}
BEGIN { old = slurp(oldf); new = slurp(newf); t = "" }
{ t = t $0 "\n" }
END {
  if (old == "") { print "mutate.awk: empty old text" > "/dev/stderr"; exit 3 }
  c = 0; rest = t; pos = 0; at = 0
  while ((i = index(rest, old)) > 0) {
    c++
    if (c == 1) at = pos + i
    pos = pos + i + length(old) - 1
    rest = substr(rest, i + length(old))
  }
  if (c != 1) { printf "MATCHES=%d\n", c > "/dev/stderr"; exit 3 }
  printf "%s%s%s", substr(t, 1, at - 1), new, substr(t, at + length(old))
}
