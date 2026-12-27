// test/pid-identity.mjs -- "is OUR process still alive", not "is this number in use" (unit pid-gone, 2026-12-27).
// kill(pid, 0) answers for a NUMBER. Numbers wrap at 99999 and move fast under load (about 42,000 in 9 s were seen), so
// a full run went red on processes collected long before: another process held their number. Holds no tests; its rows
// are test/pid-identity.test.mjs.
//
// RULE   a record is { pid, by }: `by` = a moment (epoch seconds, floored) at which OUR process was known to exist
//        already. The present owner of the number is not ours only when it started LATER than by + SLACK_S. Everything
//        else, and everything unreadable (no ps, a failed ps, a text that is no date), is ours: it reads alive.
//        SLACK_S = 2: Linux procps may print a start up to 1 s late (plantAlive in test/import-audit-census.test.mjs).
// TRAP   `by` must be EARLY. A pid read from a file: fileBy(file), the write of its last line. A child of this process:
//        Date.now() right after spawn(). Never "now, after the run": a number taken again during the run would then
//        still read as ours.
//
// rec(pid, byMs) -> frozen { pid, by }. TypeError unless pid is an integer > 1 and byMs a finite number > 0.
// fileBy(path) -> the file's mtimeMs (a missing file throws).
// parseStart(text) -> epoch seconds of a C-locale UTC `ps -o lstart=` text; NaN for anything else (never Date.parse).
// alive(r) -> boolean, sync, one ps at most: false = the number is free, or its owner started after by + SLACK_S.
// groupAlive(g) -> the same for a process group, g = rec(pgid, endMs), endMs = the END of our record: the leader's exit
//        or close event, or the return of the sync call. The end, not the birth, because a member may be born long
//        after its leader. A number is not given out while a group of that id has members (POSIX), so a member that
//        started before our end proves that the group is ours.
// gone(r, ms) / groupGone(g, ms) / allGone(rs, ms) -> Promise<boolean>: polled every 20 ms by kill alone; the identity
//        is asked on the first look, then at most every 500 ms, and once more at the deadline, whose answer stands.
//        allGone: every record, one shared deadline. None of them kills anything.
// io = { kill(pid, sig), ps(args) -> a capSync-shaped result } is the seam of the rows; IO is the real one.
//        It is the 2nd / 3rd parameter: write rs.map((r) => alive(r)), never rs.map(alive) (the index would be the io).
//
// STILL A FALSE ALARM
//  - an owner born within by .. by + 2 s: that needs a whole wrap of the numbers in about 3 s (a group, whose record is its END: in its leader's life + 2 s, about 12 s at most in these files).
//  - one file with several lines: `by` is the LAST line's time, so a number freed and taken again before that line was
//    written still reads alive (import-audit-rootsleep: 4 lines; import-audit-b7stall F1: up to 3).
// STILL BLIND (a leftover that reads gone)
//  - a group whose old members have all exited and handed over to children born > 2 s after the record's end.
//  - Linux: a system clock stepped forward by > 2 s after `by` (ps prints boot time + ticks, so the start moves too).
import { statSync } from 'node:fs';
import { capSync } from './spawn-cap.mjs';

export const SLACK_S = 2;
const PS_CAP = 30000;
const POLL_MS = 20;
const LOOK_MS = 500;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const START = /^(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat) ([A-Z][a-z]{2}) ([ 0-3]?[0-9]) ([0-9]{2}):([0-9]{2}):([0-9]{2}) ([0-9]{4})$/;

export const IO = Object.freeze({
    kill: (pid, sig) => process.kill(pid, sig),
    ps: (args) => capSync('ps', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 24,
        env: { ...process.env, LC_ALL: 'C', TZ: 'UTC0' } }, PS_CAP, `ps ${args.join(' ')}`),
});

export function rec(pid, byMs) {
    if (!(Number.isInteger(pid) && pid > 1)) {
        throw new TypeError(`pid-identity: pid must be an integer > 1, got ${typeof pid} ${String(pid)}`);
    }
    if (!(Number.isFinite(byMs) && byMs > 0)) {
        throw new TypeError(`pid-identity: byMs must be a finite number > 0, got ${typeof byMs} ${String(byMs)}`);
    }
    return Object.freeze({ pid, by: Math.floor(byMs / 1000) });
}

export const fileBy = (path) => statSync(path).mtimeMs;

export function parseStart(text) {
    const m = typeof text === 'string' ? START.exec(text.trim()) : null;
    if (m === null) return NaN;
    const want = [Number(m[6]), MONTHS.indexOf(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])];
    const t = Date.UTC(...want);
    const d = new Date(t);
    const got = [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()];
    return want.every((v, i) => v === got[i]) ? t / 1000 : NaN;
}

// is the number (a group: -pgid) free? Only ESRCH says so; EPERM and any other error = in use
function free(n, io) {
    try { io.kill(n, 0); return false; } catch (e) { return !!e && e.code === 'ESRCH'; }
}

// ps's result, or null when it could not be asked (capSync threw: its cap, a spawn error)
function psOf(args, io) {
    try { return io.ps(args); } catch { return null; }
}

export function alive(r, io = IO) {
    if (free(r.pid, io)) return false;
    const p = psOf(['-o', 'lstart=', '-p', String(r.pid)], io);
    if (p === null) return true;
    if (p.status === 1 && p.stdout === '' && p.stderr === '') return !free(r.pid, io);   // freed since the first look
    if (p.status !== 0) return true;
    const s = parseStart(p.stdout);
    if (Number.isNaN(s)) return true;
    return !(s > r.by + SLACK_S);
}

export function groupAlive(g, io = IO) {
    if (free(-g.pid, io)) return false;
    const p = psOf(['-A', '-o', 'pgid=,lstart='], io);
    if (p === null || p.status !== 0) return true;
    const starts = [];
    for (const l of String(p.stdout).split('\n')) {
        const m = /^\s*([0-9]+)(?:\s+(.*))?$/.exec(l);
        if (m !== null && Number(m[1]) === g.pid) starts.push(parseStart(m[2]));
    }
    if (starts.length === 0) return !free(-g.pid, io);   // the last member ended since the first look
    return starts.some((s) => !(s > g.by + SLACK_S));   // NaN > x is false: an unreadable start is ours
}

const now = () => performance.now();
// true as soon as isFree() or !isOurs(); at `end` the answer of isOurs() stands
async function until(isFree, isOurs, end) {
    let look = -Infinity;
    for (;;) {
        const t = now();
        if (!(t < end)) return !isOurs();   // a NaN bound ends at once
        if (isFree()) return true;
        if (t >= look) {
            if (!isOurs()) return true;
            look = now() + LOOK_MS;
        }
        await new Promise((res) => setTimeout(res, Math.max(1, Math.min(POLL_MS, end - now()))));
    }
}

export const gone = (r, ms = 5000, io = IO) => until(() => free(r.pid, io), () => alive(r, io), now() + ms);
export const groupGone = (g, ms = 5000, io = IO) => until(() => free(-g.pid, io), () => groupAlive(g, io), now() + ms);
export async function allGone(rs, ms = 5000, io = IO) {
    const end = now() + ms;
    for (const r of rs) if (!(await until(() => free(r.pid, io), () => alive(r, io), end))) return false;
    return true;
}
