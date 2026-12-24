// test/alloc-per-op-rerun.mjs -- one re-run of an alloc-per-op spawn on ONE exact named host reading (LEDGER #139 (c), #214).
// The tool's selfCheck measures a 16 B box lane and an empty lane before the caller's lanes. A sub-window that cannot be
// read (a GC inside a bracket, or 4 rejected attempts in a row) is VOID, and one VOID ends the run exit 2, NO VERDICT, with
// no lane measured. That is the tool's designed answer to a host fact, so a row about something else must not read it as
// its own result. selfCheckVoid(r) is true only for that reading: exit 2, no signal, exactly one stderr line with
// `NO VERDICT`, and that line is selfCheck's VOID text (run mode, or --self-test mode without the suffix).
// rerunOnce(spawnIt, reset) spawns; on that reading alone it calls reset(), says so on stderr and spawns ONCE more. The
// second result is returned whatever it is, so a tool that VOIDs every time still turns every strict row red (a row that
// accepts a sole selfCheck VOID, or expects a selfCheck miss, stays green, as before). A lane VOID (`VOID: lane k, ...`),
// a box-peak / band / fence miss, any other exit, a signal: never re-run.
// Gate: the G-R rows of test/alloc-per-op-fixb.test.mjs.
export const SELFCHECK_VOID_RE = /^alloc-per-op: NO VERDICT: selfCheck: (?:positive|negative): VOID in window \d+ \([1-9]\d* VOID window\(s\); C-11: a VOID anywhere is a miss\)(?: \(no lane measured\))?$/;

export function selfCheckVoid(r) {
    if (r.signal !== null || r.status !== 2) return false;
    const nv = String(r.stderr).split('\n').filter((l) => l.includes('NO VERDICT'));
    return nv.length === 1 && SELFCHECK_VOID_RE.test(nv[0]);
}

export function rerunOnce(spawnIt, reset = () => {}, note = (s) => process.stderr.write(s)) {
    const first = spawnIt();
    if (!selfCheckVoid(first)) return first;
    reset();
    note('alloc-per-op rows: re-run once after a host reading: ' + String(first.stderr).split('\n').find((l) => l.includes('NO VERDICT')) + '\n');
    return spawnIt();
}
