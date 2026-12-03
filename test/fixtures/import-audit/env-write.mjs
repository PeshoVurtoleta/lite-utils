// C5 SCOPE: writes a new environment variable during import.
// Tool must emit key-only "E added __IA_ENV_ADDED" and never leak the value.
process.env.__IA_ENV_ADDED = "IA_SECRET_VALUE_MUST_NOT_LEAK";
export const ok = 1;
