# forge-count.awk -- L8 G0 (Q-L8-FORGE (a), PROPOSAL F10): TurboFan code-creation records of `target` in a --log-code v8.log.
# Field 7 is "<name> <script>:<line>:<col>"; the last field is the tier marker: `*` (node 22) or `*'` (24+) = TurboFan.
# Maglev (`+`, `+'`), Sparkplug (`^`) and bytecode (`~`) never count. Both TurboFan markers count on every major.
# Prints one integer. A missing log is awk's own error (rc 2), never a 0.
BEGIN { FS = ","; n = 0 }
{ sub(/\r$/, "") }
$1 == "code-creation" && $7 ~ /^target / && ($NF == "*" || $NF == "*\047") { n++ }
END { print n }
