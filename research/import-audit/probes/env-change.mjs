// C5 SCOPE (CASES rev 4): changes a variable that exists before import (run-probes.sh exports
// IA_ENV_PRESET=ia-preset-value). Tool: key-only "E changed IA_ENV_PRESET".
process.env.IA_ENV_PRESET = "ia-changed-by-module";
export const ok = 1;
