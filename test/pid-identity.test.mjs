// test/pid-identity.test.mjs -- rows A1-A13, mutants M1-M10 and the retention row of test/pid-identity.mjs (unit pid-gone,
// .handoff/w1227/pid-gone/DESIGN.md C-5, against the API of C-1).
// What it proves: a recorded pid counts as ours unless its present owner started later than by + 2 s; everything unreadable
// reads alive; groups and the polling forms follow the same rule.
// ORACLE: the DESIGN assertions, not the helper's code. A child's start second is read here by this file's own ps call and
// own parser; the epoch literals of A10 are day counts from 2026-01-01 = 1767225600, worked by hand in the row.
// Each row is a function of the helper module, so a mutant (a copy of the helper beside spawn-cap.mjs in a temp dir) is
// judged by the very same assertion. Every process started here is recorded and must be gone by the last row (Z).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, chmodSync, readFileSync, copyFileSync, utimesSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { capSync, armCap } from './spawn-cap.mjs';
import * as REAL from './pid-identity.mjs';

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const HELPER = join(TEST_DIR, 'pid-identity.mjs');
const CHILD_CAP = 30000;
const DIRS = [];     // every pidid- dir this file made
const PIDS = [];     // { pid, by ms } of every process this file started
const GROUPS = [];   // { pgid, end ms } of every detached group this file started: end = its leader's exit

function tmp() { const d = mkdtempSync(join(tmpdir(), 'pidid-')); DIRS.push(d); return d; }
function rmDir(d) { rmSync(d, { recursive: true, force: true }); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const inUse = (pid) => {
    try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; }
};

// ---- this file's own ps (independent of the helper): absolute path, so a PATH shim never sees these calls
const PS = existsSync('/bin/ps') ? '/bin/ps' : '/usr/bin/ps';
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
function ownPs(field, pid) {
    const r = capSync(PS, ['-o', `${field}=`, '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C', TZ: 'UTC0' } }, CHILD_CAP, `own ps ${field}`);
    return r.stdout.trim();
}
function startSecond(pid) {
    const text = ownPs('lstart', pid);
    const [, mon, day, clock, year] = text.split(/\s+/);
    const [h, m, s] = clock.split(':').map(Number);
    const at = Date.UTC(Number(year), MONTHS.indexOf(mon), Number(day), h, m, s) / 1000;
    assert.ok(Number.isInteger(at) && MONTHS.includes(mon), `own ps parse of "${text}"`);
    return at;
}

// ---- children: spawn + armCap; every one is recorded at spawn and killed by pid in the caller's finally
function start(cmd, args, opts = { stdio: 'ignore' }) {
    const c = spawn(cmd, args, opts);
    const h = armCap(c, CHILD_CAP, 'SIGKILL');
    const exited = new Promise((res) => {
        c.once('exit', () => res());
        c.once('error', () => res());
    });
    assert.ok(Number.isInteger(c.pid) && c.pid > 1, `spawn ${cmd} gave no pid`);
    PIDS.push({ pid: c.pid, by: Date.now() });
    if (opts.detached) {
        const g = { pgid: c.pid, end: Number.MAX_SAFE_INTEGER };   // no end yet: every live owner reads as ours
        c.once('exit', () => { g.end = Date.now(); });
        GROUPS.push(g);
    }
    return { c, h, exited, pid: c.pid };
}
async function stop(k) {
    if (k.c.exitCode === null && k.c.signalCode === null) k.c.kill('SIGKILL');
    await k.exited;
    k.h.clear();
}
async function withSleeper(fn) {
    const k = start('sleep', ['30']);
    try { return await fn(k, startSecond(k.pid)); } finally { await stop(k); }
}
function firstLine(stream) {
    return new Promise((res) => {
        let text = '';
        stream.setEncoding('utf8');
        stream.on('data', (d) => {
            text += d;
            if (text.includes('\n')) res(text.slice(0, text.indexOf('\n')).trim());
        });
        stream.on('close', () => res(text.trim()));
    });
}
function killPid(pid) {
    try { process.kill(pid, 'SIGKILL'); } catch (e) { if (e.code !== 'ESRCH') throw e; }
}
function killGroup(pgid) {
    try { process.kill(-pgid, 'SIGKILL'); } catch (e) { if (e.code !== 'ESRCH' && e.code !== 'EPERM') throw e; }
}

// ---- the seam: a fake io. kill answers from a list (the last entry repeats); 'ok' or an error code
function fakeIo(kills, ps) {
    const io = {
        killed: [],
        asked: 0,
        kill(pid, sig) {
            const a = kills[Math.min(io.killed.length, kills.length - 1)];
            io.killed.push([pid, sig]);
            if (a === 'ok') return true;
            const e = new Error(`fake kill ${a}`);
            e.code = a;
            throw e;
        },
        ps() {
            io.asked++;
            if (ps instanceof Error) throw ps;
            return ps;
        },
    };
    return io;
}
const psOut = (stdout, status = 0, stderr = '', signal = null) => ({ status, signal, stdout, stderr });
// a start and its epoch second: day 361 of 2026 -> 1767225600 + 360 * 86400 + 52 * 60 + 2
const LSTART = 'Sun Dec 27 00:52:02 2026';
const LSTART_S = 1798332722;
const at = (H, bySecond, pid = 4242) => H.rec(pid, bySecond * 1000);

// ---- the assertions
async function a1(H) {
    await withSleeper((k) => {
        assert.equal(H.alive(H.rec(k.pid, Date.now())), true, 'A1 our own live child must read alive');
    });
}
async function a2(H) {
    await withSleeper(async (k, s) => {
        const old = at(H, s - 3600, k.pid);
        assert.equal(H.alive(old), false, 'A2 a recycled number (by 1 h before the start) must read not ours');
        const t0 = Date.now();
        assert.equal(await H.gone(old, 5000), true, 'A2 gone() on a recycled number must return true');
        const ms = Date.now() - t0;
        assert.ok(ms < 2000, `A2 gone() on a recycled number took ${ms} ms (< 2000 wanted, bound 5000)`);
        assert.equal(inUse(k.pid), true, 'A2 the stranger is still running: the helper must not kill it');
        assert.equal(k.c.signalCode, null, 'A2 the stranger got no signal');
    });
}
// margins only: Linux procps may print the same start 1 s apart on two calls; the exact boundary is the seam row's
async function a3(H) {
    await withSleeper((k, s) => {
        assert.equal(H.alive(at(H, s + 100, k.pid)), true, 'A3 by = s + 100 must read alive');
        assert.equal(H.alive(at(H, s + 1, k.pid)), true, 'A3 by = s + 1 must read alive');
        assert.equal(H.alive(at(H, s - 10, k.pid)), false, 'A3 by = s - 10 must read not ours');
    });
}
async function a3seam(H) {
    assert.equal(H.SLACK_S, 2, 'A3 SLACK_S is 2');
    for (const [by, want] of [[LSTART_S, true], [LSTART_S - 2, true], [LSTART_S - 3, false], [LSTART_S + 100, true]]) {
        const io = fakeIo(['ok'], psOut(`${LSTART}\n`));
        assert.equal(H.alive(at(H, by), io), want, `A3 seam by = s${by - LSTART_S >= 0 ? '+' : ''}${by - LSTART_S} must read ${want}`);
    }
}
async function a4(H) {
    const late = `${LSTART}\n`;   // would read NOT ours with this by, if it were wrongly trusted
    const cases = [
        ['stdout empty, rc 0', psOut('')],
        ['not a date', psOut('not a date\n')],
        ['a localised date', psOut('So 27 Dez 00:52:02 2026\n')],
        ['rc 2, empty', psOut('', 2)],
        ['rc 2 with a late date', psOut(late, 2)],
        ['rc 1 with stderr text', psOut('', 1, 'ps: broken\n')],
        ['rc 1 with stdout text', psOut(late, 1)],
        ['ps throwing', new Error('fake ps failed')],
        ['ps killed by a signal', psOut('', null, '', 'SIGKILL')],
    ];
    for (const [name, ps] of cases) {
        // the second kill answers ESRCH: only the unreadable rule keeps these alive
        const io = fakeIo(['ok', 'ESRCH'], ps);
        assert.equal(H.alive(at(H, LSTART_S - 3600), io), true, `A4 ${name}: unreadable must read alive`);
        assert.equal(io.asked, 1, `A4 ${name}: ps is asked once`);
    }
}
async function a5(H) {
    const freed = fakeIo(['ok', 'ESRCH'], psOut('', 1));
    assert.equal(H.alive(at(H, LSTART_S), freed), false, 'A5 rc 1 + empty, then ESRCH must read free');
    assert.equal(freed.killed.length, 2, 'A5 kill is asked twice');
    assert.deepEqual(freed.killed.map((c) => c[0]), [4242, 4242], 'A5 both kills name the pid');
    assert.deepEqual(freed.killed.map((c) => c[1]), [0, 0], 'A5 both kills are signal 0');
    const held = fakeIo(['ok', 'ok'], psOut('', 1));
    assert.equal(H.alive(at(H, LSTART_S), held), true, 'A5 rc 1 + empty, then kill success must read alive');
}
async function a6(H) {
    const ps = psOut(`${LSTART}\n`);
    assert.equal(H.alive(at(H, LSTART_S + 10), fakeIo(['EPERM'], ps)), true, 'A6 EPERM with an old start must read alive');
    assert.equal(H.alive(at(H, LSTART_S - 3), fakeIo(['EPERM'], ps)), false, 'A6 EPERM with a start after by + 2 must read not ours');
    assert.equal(H.alive(at(H, LSTART_S), fakeIo(['EINVAL'], ps)), true, 'A6 another kill error reads in use');
    const free = fakeIo(['ESRCH'], ps);
    assert.equal(H.alive(at(H, LSTART_S), free), false, 'A6 ESRCH must read free');
    assert.equal(free.asked, 0, 'A6 ESRCH asks no ps');
}
async function a7(H) {
    // bash starts a short child, then execs a sleep that never reaps: the child stays a zombie
    const k = start('bash', ['-c', 'sleep 0.5 & echo $!; exec sleep 30'], { stdio: ['ignore', 'pipe', 'ignore'] });
    let z = 0;
    let by = 0;
    try {
        z = Number(await firstLine(k.c.stdout));
        assert.ok(Number.isInteger(z) && z > 1, `A7 the zombie pid was not printed, got ${z}`);
        by = Date.now();
        PIDS.push({ pid: z, by });
        const r = H.rec(z, by);
        let stat = '';
        for (let i = 0; i < 200 && !stat.startsWith('Z'); i++) {
            await sleep(25);
            stat = ownPs('stat', z);
        }
        assert.ok(stat.startsWith('Z'), `A7 pid ${z} never became a zombie, stat "${stat}"`);
        assert.equal(H.alive(r), true, 'A7 a zombie of ours must read alive');
        assert.ok(ownPs('stat', z).startsWith('Z'), 'A7 still a zombie after the look');
        await stop(k);
        assert.equal(await H.gone(r, 5000), true, 'A7 the zombie is gone after its parent is killed');
    } finally {
        await stop(k);
        if (by > 0 && REAL.alive(REAL.rec(z, by))) killPid(z);   // never a stranger with the same number
    }
}
async function a8(H) {
    const k = start('sleep', ['30']);
    const r = H.rec(k.pid, Date.now());
    try {
        await stop(k);   // 'exit' = node has reaped it
        assert.equal(H.alive(r), false, 'A8 a killed and reaped child must read not alive');
        assert.equal(await H.gone(r, 5000), true, 'A8 gone() on a reaped child must return true');
        assert.equal(await H.allGone([r, r], 5000), true, 'A8 allGone() on reaped children must return true');
        await withSleeper(async (live) => {
            assert.equal(await H.allGone([r, H.rec(live.pid, Date.now())], 300), false, 'A8 allGone() with one live child must return false');
            assert.equal(await H.allGone([H.rec(live.pid, Date.now()), r], 300), false, 'A8 allGone() with the live child first must return false');
        });
        await withSleeper(async (stranger, s) => {
            assert.equal(await H.allGone([r, at(H, s - 3600, stranger.pid)], 300), true, 'A8 allGone() on a recycled number must return true');
        });
    } finally {
        await stop(k);
    }
}
async function a9live(H) {
    const k = start('sleep', ['30'], { detached: true, stdio: 'ignore' });
    try {
        const s = startSecond(k.pid);
        assert.equal(H.groupAlive(H.rec(k.pid, Date.now())), true, 'A9 a live detached group must read alive');
        assert.equal(H.groupAlive(at(H, s - 3600, k.pid)), false, 'A9 an end 1 h before the members started must read not ours');
        assert.equal(await H.groupGone(H.rec(k.pid, Date.now()), 300), false, 'A9 groupGone() on a live group returns false at its bound');
        assert.equal(await H.groupGone(at(H, s - 3600, k.pid), 300), true, 'A9 groupGone() on a recycled group must return true');
        assert.equal(inUse(k.pid), true, 'A9 groupGone() did not kill the group');
    } finally {
        await stop(k);
    }
}
async function a9leader(H) {
    const k = start('bash', ['-c', 'sleep 30 >/dev/null 2>&1 & echo $!; exit 0'], { detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let bg = 0;
    let by = 0;
    try {
        bg = Number(await firstLine(k.c.stdout));
        assert.ok(Number.isInteger(bg) && bg > 1, `A9 the background pid was not printed, got ${bg}`);
        by = Date.now();
        PIDS.push({ pid: bg, by });
        await k.exited;
        const g = H.rec(k.pid, Date.now());
        assert.equal(H.groupAlive(g), true, 'A9 a leader gone, its sleep born before the end: the group must read alive');
        assert.equal(await H.groupGone(g, 300), false, 'A9 groupGone() with the leader gone and its sleep alive must return false');
        killGroup(k.pid);
        assert.equal(await H.groupGone(g, 5000), true, 'A9 groupGone() after SIGKILL must return true');
    } finally {
        await stop(k);
        if (by > 0 && REAL.alive(REAL.rec(bg, by))) killPid(bg);
    }
}
async function a9seam(H) {
    const OLD = 'Sun Dec 27 00:00:00 2026';
    const NEW = 'Sun Dec 27 02:00:00 2026';
    const g = () => at(H, LSTART_S);
    const rows = (...r) => psOut(r.map(([pg, t]) => `${String(pg).padStart(7)} ${t}`).join('\n') + '\n');
    const io = fakeIo(['ok'], rows([4242, NEW], [4242, OLD]));
    assert.equal(H.groupAlive(g(), io), true, 'A9 mixed members (one old, one new) must read alive');
    assert.equal(io.killed[0][0], -4242, 'A9 the group is asked as kill(-pgid, 0)');
    assert.equal(H.groupAlive(g(), fakeIo(['ok'], rows([4242, OLD], [4242, NEW]))), true, 'A9 mixed members (old first) must read alive');
    assert.equal(H.groupAlive(g(), fakeIo(['ok'], rows([4242, NEW], [4242, NEW], [999, OLD]))), false, 'A9 only new members (another group is old) must read not ours');
    assert.equal(H.groupAlive(g(), fakeIo(['ok'], rows([4242, NEW], [4242, 'not a date']))), true, 'A9 one unreadable member must read alive');
    assert.equal(H.groupAlive(g(), fakeIo(['ok', 'ESRCH'], rows([999, OLD]))), false, 'A9 no member row, then ESRCH must read free');
    assert.equal(H.groupAlive(g(), fakeIo(['ok', 'ok'], rows([999, NEW]))), true, 'A9 no member row, then kill success must read alive');
    assert.equal(H.groupAlive(g(), fakeIo(['ok', 'ESRCH'], psOut('', 1, 'ps: broken\n'))), true, 'A9 ps failed (rc 1) must read alive');
    assert.equal(H.groupAlive(g(), fakeIo(['ok', 'ESRCH'], new Error('fake ps failed'))), true, 'A9 ps throwing must read alive');
    assert.equal(H.groupAlive(g(), fakeIo(['ESRCH'], rows([4242, OLD]))), false, 'A9 kill(-pgid) ESRCH must read free');
    // the slack of a group: LSTART + 2 s is still ours, + 3 s is not
    assert.equal(H.groupAlive(g(), fakeIo(['ok'], rows([4242, 'Sun Dec 27 00:52:04 2026']))), true, 'A9 a member born 2 s after the end must read alive');
    assert.equal(H.groupAlive(g(), fakeIo(['ok'], rows([4242, 'Sun Dec 27 00:52:05 2026']))), false, 'A9 a member born 3 s after the end must read not ours');
}
async function a10(H) {
    // day 361: 1767225600 + 360 * 86400 + 52 * 60 + 2; day 339 (Dec 5): 1767225600 + 338 * 86400 + 9 * 3600 + 8 * 60 + 7
    assert.equal(H.parseStart(LSTART), 1798332722, 'A10 a two-digit day');
    assert.equal(H.parseStart('Sat Dec  5 09:08:07 2026'), 1796461687, 'A10 a space-padded day');
    assert.equal(H.parseStart(`  ${LSTART}  \n`), 1798332722, 'A10 outer blanks are ignored');
    for (const bad of ['', 'So Dez 27 00:52:02 2026', 'Tue Feb 31 00:00:00 2026', `${LSTART} x`, null, undefined]) {
        assert.ok(Number.isNaN(H.parseStart(bad)), `A10 parseStart(${JSON.stringify(bad)}) must be NaN`);
    }
}
async function a11(H) {
    const d = tmp();
    const saved = {};
    for (const key of ['PATH', 'LC_ALL', 'LANG', 'TZ']) saved[key] = process.env[key];
    try {
        const log = join(d, 'env.log');
        const shim = join(d, 'ps');
        writeFileSync(shim, `#!/bin/sh\nprintf 'LC_ALL=%s TZ=%s\\n' "\${LC_ALL-unset}" "\${TZ-unset}" >>'${log}'\nexec ${PS} "$@"\n`);
        chmodSync(shim, 0o755);
        process.env.PATH = `${d}:${saved.PATH}`;
        process.env.LC_ALL = 'de_DE.UTF-8';
        process.env.LANG = 'de_DE.UTF-8';
        process.env.TZ = 'Asia/Tokyo';
        await withSleeper((k) => { H.alive(H.rec(k.pid, Date.now())); });
        const lines = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : [];
        assert.ok(lines.length >= 1, 'A11 the PATH shim of ps saw no call');
        assert.deepEqual([...new Set(lines)], ['LC_ALL=C TZ=UTC0'], 'A11 the env handed to ps must be LC_ALL=C TZ=UTC0');
        await a1(H);
        await a2(H);
    } finally {
        for (const [key, v] of Object.entries(saved)) {
            if (v === undefined) delete process.env[key]; else process.env[key] = v;
        }
        rmDir(d);
    }
}
async function a12(H) {
    const r = H.rec(4242, 5999);
    assert.deepEqual({ ...r }, { pid: 4242, by: 5 }, 'A12 rec floors the ms to seconds');
    assert.ok(Object.isFrozen(r), 'A12 the record is frozen');
    for (const pid of [0, 1, -5, 1.5, '12', NaN]) {
        assert.throws(() => H.rec(pid, 1000), TypeError, `A12 rec(pid ${JSON.stringify(pid)} ${String(pid)}) must be refused`);
    }
    for (const byMs of [NaN, 0, undefined]) {
        assert.throws(() => H.rec(4242, byMs), TypeError, `A12 rec(byMs ${String(byMs)}) must be refused`);
    }
    const d = tmp();
    try {
        const f = join(d, 'ledger');
        writeFileSync(f, 'x\n');
        utimesSync(f, 1000000, 1000000);
        assert.equal(H.fileBy(f), 1000000000, 'A12 fileBy is the mtime in ms');
        assert.throws(() => H.fileBy(join(d, 'missing')), 'A12 fileBy of a missing file must throw');
    } finally {
        rmDir(d);
    }
}
async function a13(H) {
    await withSleeper(async (k) => {
        const r = H.rec(k.pid, Date.now());
        const t0 = Date.now();
        const got = await H.gone(r, 300);
        const ms = Date.now() - t0;
        assert.equal(got, false, 'A13 gone() on a live process of ours must return false');
        assert.ok(ms >= 299 && ms <= 3000, `A13 gone() returned after ${ms} ms (bound 300)`);   // 299: ms clock granularity
        assert.equal(inUse(k.pid), true, 'A13 gone() must not kill it');
        assert.equal(k.c.signalCode, null, 'A13 no signal reached it');
    });
    // identity: on the first look, then at most every 500 ms, and at the deadline -> 1200 ms allows 0, 500, 1000, 1200
    const io = fakeIo(['ok'], psOut(`${LSTART}\n`));
    assert.equal(await H.gone(at(H, LSTART_S), 1200, io), false, 'A13 seam: ours stays ours to the deadline');
    assert.ok(io.asked >= 2 && io.asked <= 4, `A13 seam: ps asked ${io.asked} times in 1200 ms (2 to 4)`);
}

const ROWS = [
    ['A1 our own live child reads alive', a1],
    ['A2 a recycled number (by 1 h before the start) reads not ours; gone() returns true well inside its bound', a2],
    ['A3 a real child: by = s + 100, s + 1 alive; s - 10 not ours', a3],
    ['A3 boundary through the seam, exact seconds', a3seam],
    ['A4 an unreadable start reads alive, one case each', a4],
    ['A5 rc 1 with both streams empty asks kill again', a5],
    ['A6 EPERM reads "in use"', a6],
    ['A7 a zombie of ours reads alive, and is gone after its parent is killed', a7],
    ['A8 a killed and reaped child: alive false, gone true', a8],
    ['A9 a live group, and the same group with an old end', a9live],
    ['A9 a leader that exited while its background sleep lives', a9leader],
    ['A9 group members through the seam', a9seam],
    ['A10 parseStart: exact values and NaN', a10],
    ['A11 a foreign locale and zone: A1 and A2 hold and ps gets LC_ALL=C TZ=UTC0', a11],
    ['A12 rec and fileBy refuse bad input', a12],
    ['A13 gone() on a live process of ours returns false at its bound and does not kill it', a13],
];
for (const [name, row] of ROWS) test(name, () => row(REAL));

// ---- mutants
async function load(edit) {
    const d = tmp();
    copyFileSync(join(TEST_DIR, 'spawn-cap.mjs'), join(d, 'spawn-cap.mjs'));
    const file = join(d, 'pid-identity.mjs');
    writeFileSync(file, edit(readFileSync(HELPER, 'utf8')));
    return import(pathToFileURL(file).href);
}
// BROKEN = the copy does not load; KILLED = the row's own assertion failed; CRASH = anything else threw
async function judge(edit, row) {
    let H;
    try { H = await load(edit); } catch (e) { return { verdict: 'BROKEN', text: String(e && e.message) }; }
    try { await row(H); } catch (e) {
        return { verdict: e instanceof assert.AssertionError ? 'KILLED' : 'CRASH', text: String(e && e.message) };
    }
    return { verdict: 'SURVIVED', text: '' };
}
const swap = (anchor, to) => (src) => {
    const parts = src.split(anchor);
    assert.equal(parts.length - 1, 1, `anchor must be counted once: ${anchor}`);
    return parts.join(to);
};
function mutant(id, what, edit, row, reason) {
    test(`${id} mutant killed: ${what}`, async (t) => {
        const v = await judge(edit, row);
        t.diagnostic(`${id} ${v.verdict}: ${v.text.split('\n')[0]}`);
        assert.equal(v.verdict, 'KILLED', `${id} verdict ${v.verdict}: ${v.text}`);
        assert.match(v.text, reason, `${id} killed for another reason: ${v.text}`);
    });
}
test('M0 control: an unchanged copy passes the judge (A3 seam, A4)', async () => {
    for (const row of [a3seam, a4]) assert.deepEqual(await judge((s) => s, row), { verdict: 'SURVIVED', text: '' });
});
test('M0 control: a planted syntax error reads BROKEN, not killed', async () => {
    const v = await judge((s) => `${s}\nsyntax error here;\n`, a1);
    assert.equal(v.verdict, 'BROKEN', `planted syntax error judged ${v.verdict}: ${v.text}`);
});

mutant('M0b', 'control of A1: alive() always says false', swap('export function alive(r, io = IO) {', 'export function alive(r, io = IO) {\n    return false;'), a1,
    /A1 our own live child must read alive/);
mutant('M1', '> by + SLACK_S becomes >= by', swap('!(s > r.by + SLACK_S)', '!(s >= r.by)'), a3seam, /A3 seam by = s\+0 must read true/);
mutant('M2', 'an unreadable start reads not ours', swap('if (Number.isNaN(s)) return true;', 'if (Number.isNaN(s)) return false;'), a4,
    /A4 stdout empty, rc 0/);
mutant('M3', 'a ps with a non-zero status reads not ours', swap('if (p.status !== 0) return true;', 'if (p.status !== 0) return false;'), a4, /A4 rc 2, empty/);
mutant('M3b', 'a ps that could not be asked reads not ours', swap('if (p === null) return true;', 'if (p === null) return false;'), a4, /A4 ps throwing/);
mutant('M3c', 'group: a failed ps reads not ours', swap('if (p === null || p.status !== 0) return true;', 'if (p === null || p.status !== 0) return false;'), a9seam,
    /A9 ps failed \(rc 1\)/);
mutant('M4', 'EPERM reads free', swap("e.code === 'ESRCH'", "(e.code === 'ESRCH' || e.code === 'EPERM')"), a6, /A6 EPERM with an old start/);
mutant('M5', 'rc 1 + empty reads alive without the second kill', swap('return !free(r.pid, io);', 'return true;'), a5, /A5 rc 1 \+ empty, then ESRCH/);
mutant('M6', 'group: some becomes every', swap('return starts.some(', 'return starts.every('), a9seam, /A9 mixed members \(one old, one new\)/);
mutant('M7', 'group: no member row reads free without the second kill', swap('return !free(-g.pid, io);', 'return false;'), a9seam,
    /A9 no member row, then kill success/);
mutant('M8', 'LC_ALL dropped from the env of ps', swap("LC_ALL: 'C', ", ''), a11, /A11 the env handed to ps/);
mutant('M9', 'TZ dropped from the env of ps', swap(", TZ: 'UTC0'", ''), a11, /A11 the env handed to ps/);
mutant('M10', 'the deadline look of gone() becomes return true', swap('if (!(t < end)) return !isOurs();', 'if (!(t < end)) return true;'), a13,
    /A13 gone\(\) on a live process of ours must return false/);
mutant('M11', 'groupGone asks for the leader pid, not for the group', swap('() => groupAlive(g, io), now() + ms)', '() => alive(g, io), now() + ms)'), a9leader,
    /A9 groupGone\(\) with the leader gone/);
mutant('M12', 'groupGone takes a free leader pid for a free group', swap('until(() => free(-g.pid, io), () => groupAlive', 'until(() => free(g.pid, io), () => groupAlive'), a9leader,
    /A9 groupGone\(\) with the leader gone/);
mutant('M13', 'allGone asks only the last record', swap('for (const r of rs) if', 'for (const r of rs.slice(-1)) if'), a8, /A8 allGone\(\) with the live child first/);

// ---- retention: the last row
test('Z no process of this file is left (checked with the helper)', async () => {
    assert.ok(PIDS.length >= 10, `only ${PIDS.length} processes recorded`);
    for (const p of PIDS) assert.equal(await REAL.gone(REAL.rec(p.pid, p.by), 5000), true, `pid ${p.pid} is left`);
    for (const g of GROUPS) assert.equal(await REAL.groupGone(REAL.rec(g.pgid, g.end), 5000), true, `group ${g.pgid} is left`);
    for (const d of DIRS) rmDir(d);
    assert.deepEqual(DIRS.filter((d) => existsSync(d)), [], 'a pidid- dir is left');
});
