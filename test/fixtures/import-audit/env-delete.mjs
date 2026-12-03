// C5 SCOPE (CASES rev 4): deletes a variable that exists before import (run-probes.sh exports
// IA_ENV_PRESET=ia-preset-value). Tool: key-only "E deleted IA_ENV_PRESET".
delete process.env.IA_ENV_PRESET;
export const ok = 1;
