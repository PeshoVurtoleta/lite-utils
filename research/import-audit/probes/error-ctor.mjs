// C5 SCOPE: mutates Error constructor own properties (stackTraceLimit and prepareStackTrace).
Error.stackTraceLimit = 42;
Error.prepareStackTrace = () => "patched";
export const ok = 1;
