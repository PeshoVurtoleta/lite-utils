// test/cw-portpin.test.mjs -- shape-diff 1.3.1 class-window (T-1) PORT PIN: the shipped root (../shape-diff.sh) through
// its CLI and a fake node, against the research prototype (research/class-window/class-window.prototype.sh, 35402176),
// on the 46 committed canned logs of research/class-window/cases (Q-L13-PORTPIN (a); corpus = l13-tests ADDENDA A1).
// TIER: DETERMINISTIC (no live node: test/fixtures/shape-diff/canned/fake-node.sh replays each log; every CI leg).
// ORACLE: the hand-authored expect columns of research/class-window/cases/cases-r3f.tsv / cases-r3.tsv / cases-r2.tsv /
// cases.tsv (E, cut into CASES below), Q-L13-PORTPIN (a) and PLAN-PORTPIN (l13-tests) with ADDENDA A1 / A6 / A7; never
// output read back from a run. The P reason class is the research/class-window/cases/REASONS.tsv MATCHING RULE 1-5
// (longest byte-prefix pattern of the decision, {T} = target; ADDENDA A7); the S class is the `(class-window: <cls>:` token.
// Rows, per log (P = prototype `<log> <target> identity`, S = the shipped CLI `--node <fake> --runs 2 --fn <T> B/drv.mjs
// A/drv.mjs`, B / A each holding map.log = the log bytes, an empty out.txt and a stub drv.mjs):
//   42 rows with a v8-version line 1: P ~ E, S ~ E, P ~ S. ONE offsets are pinned on P only (`ONE <sid>:7-63`).
//   4 cases-r3 rows (no v8-version row at all): P ~ E only; S is pinned as its exact early NO-VERDICT (ADDENDA A6).
// Controls (must-fail): K1 / K2 prototype copies, K3a / K3b root copies, K4 the bddbaa9 twin (sha256-8 2478f409, a
// history pin: locally a missing commit SKIPs, CI=true FAILS); census + pin drift controls; the CWA heredoc identity row
// and its 1-byte control. Spawns: capSync only (60000 ms per tool run, 30000 ms per git call). cwd and TMPDIR are
// private mkdtemp dirs per run, removed after; TMPDIR must hold 0 entries at the end of every run.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { capSync } from './spawn-cap.mjs';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, chmodSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

beforeEach(() => new Promise((r) => setImmediate(r)));

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = join(HERE, '..');
const ROOT = join(PKG, 'shape-diff.sh');
const PROTO = join(PKG, 'research', 'class-window', 'class-window.prototype.sh');
const CASES_DIR = join(PKG, 'research', 'class-window', 'cases');
const REASONS = join(CASES_DIR, 'REASONS.tsv');
const FAKE = join(HERE, 'fixtures', 'shape-diff', 'canned', 'fake-node.sh');
const BASH = '/bin/bash';
const BASE_PATH = '/usr/bin:/bin';
const TOOL_CAP = 60000;   // one prototype run, or one CLI run (6 fake spawns); the shape-diff.test.mjs E2E_CAP precedent
const GIT_CAP = 30000;
const skip = process.platform === 'win32' ? 'bash script: POSIX hosts only' : false;
const CI_STRICT = process.env.CI === 'true';

// the host environment never reaches a child (the test/shape-diff.test.mjs:73-78 list): NODE_* would make the fake node exit
// 7, NODE would pick another node, FAKE_* would steer the fake, editor vars are git's; AWK would steer the prototype's awk
const ENV = { ...process.env };
for (const k of ['NODE_OPTIONS', 'NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_REDIRECT_WARNINGS', 'NODE', 'GIT_EDITOR',
    'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL', 'FAKE_LOG', 'FAKE_VER', 'FAKE_VER_RC', 'BASH_ENV', 'CDPATH', 'BASHOPTS', 'SHELLOPTS',
    'POSIXLY_CORRECT', 'ENV', 'AWK']) delete ENV[k];
// node re-adds NODE_V8_COVERAGE to a spawn env that lacks the KEY; an own key holding undefined is never passed on
ENV.NODE_V8_COVERAGE = undefined;
const GIT_ENV = Object.fromEntries(Object.entries(ENV).filter(([k]) => !k.startsWith('GIT_')));
GIT_ENV.GIT_CONFIG_GLOBAL = '/dev/null'; GIT_ENV.GIT_CONFIG_NOSYSTEM = '1';

// ---- pins (sha256 at HEAD 278f34f; PORTPIN-B0 census) ----
const PROTO_SHA = '354021761e2612abe379a870c4ecabcc6f56995403f6b7d1962025c0370bb99b';
const FAKE_SHA = '00d9c97bc11b16cf0c530421218d85f4487a45592c52521d7628144cdbb0003a';
const REASONS_SHA = '0cafa60871c5699311959cfdf7a69f2461a1182d71fe43948240ff94de05bbde';
const OLD_SHA = 'bddbaa9'; const OLD_SHA8 = '2478f409';   // the pre-class-window root (test/shape-diff-cw-live.test.mjs twin)

// CASES: id, rel dir under research/class-window/cases, target, E (the expect column: ONE, else the AMBIGUOUS class), the
// target script-source sid (ONE rows print `ONE <sid>:7-63`), log line 1 (v8-version maj,min; null = no v8-version row:
// the 4 cases-r3 P-only rows, ADDENDA A6), sha256 of canned.log. Order: cases-r3f.tsv, cases-r3.tsv, cases-r2.tsv, cases.tsv.
const CASES = [
    ['N001-min-v26',                  'r3f/N001-min-v26',                        'C',   'tokenizer',  83, '14,6', '5e9f798e3bf67bcac45b8eea8284dbc3b5d7f612e7da0c8bf185b6a7d57fad61'],
    ['N008-min-v26',                  'r3f/N008-min-v26',                        'C',   'tokenizer',  83, '14,6', '4cd451059527ef707507639b21ce71489577f34af5de42c5efec28282cb6a4af'],
    ['N011-min-v26',                  'r3f/N011-min-v26',                        'C',   'escape',     83, '14,6', '1a634912e89e1bbd6b466609955feeda646a63bac2bcd0a5a3f6748f349378db'],
    ['N015-min-v26',                  'r3f/N015-min-v26',                        'C',   'header',     83, '14,6', 'c21cafe5076ca1bd3e51093394e28035613709cc62e66f8ba3a7cd4b9480bd59'],
    ['N016-min-v26',                  'r3f/N016-min-v26',                        'C',   'tokenizer',  83, '14,6', '331a7bf68207372daa8c1eb6c11773ff82d857275b238d3508baef9b30b508eb'],
    ['N017-min-v26',                  'r3f/N017-min-v26',                        'as',  'header',     83, '14,6', '43e2a68939b9e8aba6ced1a4529c35c01b566223681913807a74ed24ffe49289'],
    ['N020-min-v26',                  'r3f/N020-min-v26',                        'C',   'escape',     83, '14,6', '3b6fedcdd5cfc0f8dcef93190843def89cb38455460ce264e0bc83bdeed561a2'],
    ['N021-min-v26',                  'r3f/N021-min-v26',                        'C',   'tokenizer',  83, '14,6', 'd7c427772becb8a280cf0537ef210de9564f23213785426422dd956f4cad1859'],
    ['N024-min-v26',                  'r3f/N024-min-v26',                        'C',   'escape',     83, '14,6', 'e02a939866c52cd02e95ffe50432cf276d7a333d7e7f9405f41b3209dc92a6a8'],
    ['N026-min-v26',                  'r3f/N026-min-v26',                        'C',   'escape',     83, '14,6', '45d72b6ad2e3690611c7b63991e37423b983977a3ddad96dfd66879cc1fbf364'],
    ['N051-min-v26',                  'r3f/N051-min-v26',                        'C',   'escape',     83, '14,6', 'b2775f6464cc223c2c0a7fd750b5bf39b03eb3a933c89c70dda88461b357f2c7'],
    ['N052-min-v26',                  'r3f/N052-min-v26',                        'C',   'escape',     83, '14,6', 'ae1ee59e58ed1a3d2193a37523fed7efb92512595e45f72b36aff4c53d435d6f'],
    ['F230-v26',                      'r3f/F230-v26',                            'C',   'escape',     83, '14,6', '60263e6b3410a0e8b2ac1daaaa9ef65ed3e7b8fbaf615e49b52b65631c441452'],
    ['F233-v26',                      'r3f/F233-v26',                            'C',   'escape',     83, '14,6', 'da894258c114563dd8c283d4b5ed9b778692385de6a880187fd477e1fb7f87c2'],
    ['F235-v26',                      'r3f/F235-v26',                            'C',   'escape',     83, '14,6', '0c314f5addb93506cae7bd60c399bf5f93500ecad3c95351c9e670de10f04a4e'],
    ['F256-v26',                      'r3f/F256-v26',                            'C',   'escape',     83, '14,6', '19ea55954ead41c77f0d1c95927ab63b8705de61e27257c88dccfc0799528ed6'],
    ['F280-v26',                      'r3f/F280-v26',                            'C',   'ONE',        83, '14,6', 'd1cf5e2b4ee609a3aa85147e519eef195d61bf209914c9c9981ac5c47dac6ade'],
    ['F281-v26',                      'r3f/F281-v26',                            'C',   'ONE',        83, '14,6', 'e6f76827e17d6dd0020203b04493548e8200780f864a4a883c1148d4f49fbed2'],
    ['N001-min-v22',                  'r3f/N001-min-v22',                        'C',   'tokenizer',  88, '12,4', 'f6914f5ba7a02ab92a6bef26d1728632ef18e6b7650f818db0b0c457157b2751'],
    ['N008-min-v22',                  'r3f/N008-min-v22',                        'C',   'tokenizer',  88, '12,4', '6cab0234480a3d50702e45da14ad405c93f178374286aedc3445c6328c5aed9f'],
    ['N011-min-v22',                  'r3f/N011-min-v22',                        'C',   'escape',     88, '12,4', 'aded86966a92b52fabd7bf3aaf2e5aedf093775aaf0ccc31e3a7eeb751c5c37c'],
    ['N015-min-v22',                  'r3f/N015-min-v22',                        'C',   'header',     88, '12,4', 'f3a7b5cacdb44355454b20603caf8b1b405ac8bec509678afa8a3b7c0707c339'],
    ['N016-min-v22',                  'r3f/N016-min-v22',                        'C',   'tokenizer',  88, '12,4', '7c10a247922d9c41531032dbce73e921b7024875b02645275d32431bdc7a16f5'],
    ['N017-min-v22',                  'r3f/N017-min-v22',                        'as',  'header',     88, '12,4', '55a46b69f31c6963d4c547a2f6128522ac7ae0ef69e810f74882a37ae30bb5e0'],
    ['N020-min-v22',                  'r3f/N020-min-v22',                        'C',   'escape',     88, '12,4', 'c29551a93bc2ad7906ba3385cc094ce89ee883c4f9133cbc70b2611f337d580e'],
    ['N021-min-v22',                  'r3f/N021-min-v22',                        'C',   'tokenizer',  88, '12,4', 'a5dbb9d287c465756368ccedb7a2c24cf547be0ac386846434657e92151f1fbf'],
    ['N024-min-v22',                  'r3f/N024-min-v22',                        'C',   'escape',     88, '12,4', 'c557baa80bd8f05a4a6609fe044882b172f10db5b6f901285fe18ef2f56d7e03'],
    ['N026-min-v22',                  'r3f/N026-min-v22',                        'C',   'escape',     88, '12,4', 'cbbf7804c1b2b5a63876b19ac1d44d93231dc6b33b7293940ec74ee92ae99d94'],
    ['N051-min-v22',                  'r3f/N051-min-v22',                        'C',   'escape',     88, '12,4', '7dd2426b80d0ea5964decb31eec42f3785f413285b744d9aa65f8c32e19cc262'],
    ['N052-min-v22',                  'r3f/N052-min-v22',                        'C',   'escape',     88, '12,4', 'b4cbcd6efe4788ef619cd5333f03f862e91ae8fab5e067cbda76d73b00046c23'],
    ['F230-v22',                      'r3f/F230-v22',                            'C',   'escape',     88, '12,4', '66e2678ac7e0b954db698e229b85e2ba6f6ecad931f59c9da0daba5955b546e6'],
    ['F233-v22',                      'r3f/F233-v22',                            'C',   'escape',     88, '12,4', 'b687b4d16c2f13f46196031eac9f0b45b735d95f5e27ac445b0acb274a7fa4c3'],
    ['F235-v22',                      'r3f/F235-v22',                            'C',   'escape',     88, '12,4', '52c7e8ee0a97f33ad2b78200f4617276f258029569724cdf04fc7857c6672f8e'],
    ['F256-v22',                      'r3f/F256-v22',                            'C',   'escape',     88, '12,4', 'd91f781120ac44e8c9c0d02f4be9c3ed515592388ac92db9114b6248c8eb2f75'],
    ['F280-v22',                      'r3f/F280-v22',                            'C',   'ONE',        88, '12,4', 'f29ab552bcf53847150673b73b460c3c6c86fcefc6af3985e74587b21cc3f5b5'],
    ['F281-v22',                      'r3f/F281-v22',                            'C',   'ONE',        88, '12,4', 'e84f17cc14bad8fe25295ddcad67f84224984a292c66e871efc3a07a502a0914'],
    ['F280-v26-forge',                'r3f/F280-v26-forge',                      'C',   'csi',        83, '14,6', '69f646948491c6a126b80b25a8ae41c6986994fc1cfcc840e9140ce472606230'],
    ['F280-v22-forge',                'r3f/F280-v22-forge',                      'C',   'csi',        88, '12,4', '3a0b1a6bc9e410d3a5aacce0df84c5f947fecaba68f02de07b7778d694640877'],
    ['F281-v26-forge',                'r3f/F281-v26-forge',                      'C',   'csi',        83, '14,6', '8a235a216b608e70afd357a448f03c6adf4b1ea36adbe8ffe5df5da8aef1e106'],
    ['F281-v22-forge',                'r3f/F281-v22-forge',                      'C',   'sid',        88, '12,4', 'e1421d1c01e8482becf4fe5f41c5d5b7dd7b30b24f88d6533a10409ff7474463'],
    ['R3B1c',                         'r3/R3B1c',                                'C',   'slash',      42, null,   '57ea23765a9067174216676bcff197a49ebeb77b3f5ab58e29cee710c163c6b6'],
    ['R3S1c',                         'r3/R3S1c',                                'C',   'slash',      42, null,   '357013a173549253efd32aa57e3e628e4cd0bca444bdca67dc50870fa8bca68d'],
    ['R3S3c',                         'r3/R3S3c',                                'C',   'slash',      42, null,   'b590a752fc07f586964c388d954764b8ea393596bbe835b618677c21949d5047'],
    ['R3K10c',                        'r3/R3K10c',                               'C',   'slash',      42, null,   '9595caceba6574aa3d318ff95f9a35f0684a4a749cfb7dc2a784cea41bf38a23'],
    ['R2A5-two-v24-spans-one-group',  'r2-attacks/R2A5-two-v24-spans-one-group', 'C',   'duplicate',  42, '14,6', '79a3a2573c970eafe2c577603d6e0cb7fdd4e52a422904c82ab9f7320838d275'],
    ['R5-missing-csi',                'R5-missing-csi',                          'C',   'csi',        42, '14,6', 'ea941506baf21d16b125b207ffbb97f7c39439e9bbccd0c7401fd83554f02785'],
].map(([id, rel, target, E, sid, v8, sha]) => ({ id, rel, target, E, sid, v8, sha }));
const BY_ID = new Map(CASES.map((c) => [c.id, c]));
// FAKE_VER from log line 1 (v8-version maj,min); any other value fails the row (no default)
const FAKE_VERS = { '12,4': 'v22.23.5', '13,6': 'v24.22.3', '14,6': 'v26.8.2' };
// the 4 P-only rows carry no v8-version row; their CLI run uses this fixed --version (the refusal is about the log, not node)
const R3_FAKE_VER = 'v26.8.2';
const R3_REFUSE = (side) => `  C: NO-VERDICT -- ${side}: the map log holds 0 v8-version line(s), want 1 in run 1`;
// one row per AMBIGUOUS class (REP7: every P class; REP6: the S-run classes, slash rows being P-only) and the 4 ONE rows
const REP7 = ['N011-min-v26', 'N001-min-v26', 'N015-min-v26', 'R5-missing-csi', 'R3B1c', 'F281-v22-forge', 'R2A5-two-v24-spans-one-group'];
const REP6 = REP7.filter((id) => BY_ID.get(id).v8 !== null);
const ONES = CASES.filter((c) => c.E === 'ONE').map((c) => c.id);

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
// the pin helper: the bytes at path, or a throw naming the drift
function pinned(path, want, what) {
    const b = readFileSync(path);
    const got = sha256(b);
    if (got !== want) throw new Error(`pin drift: ${what} sha256 ${got} != pin ${want}`);
    return b;
}
const logPath = (c) => join(CASES_DIR, c.rel, 'canned.log');

// every private dir this file makes; the last row asserts none is left
const MADE = [];
function mkT(prefix) { const t = mkdtempSync(join(tmpdir(), prefix)); MADE.push(t); return t; }
const lines = (s) => s.split('\n').filter((l) => l !== '');

// ---- REASONS.tsv MATCHING RULE 1-5 (ADDENDA A7) ----
let REASON_ROWS = null;
function reasonRows() {
    if (REASON_ROWS) return REASON_ROWS;
    const txt = pinned(REASONS, REASONS_SHA, 'research/class-window/cases/REASONS.tsv').toString('latin1');
    const L = txt.split('\n').filter((l) => l !== '' && !l.startsWith('#'));
    assert.equal(L[0], 'decision\trank\tclass\tcheck_line\tset_line\tid\tpattern\ttail', 'REASONS.tsv header');
    const rows = L.slice(1).map((l) => l.split('\t'));
    for (const r of rows) assert.equal(r.length, 8, `REASONS.tsv row with ${r.length} columns: ${r.join('|')}`);
    REASON_ROWS = rows.map((r) => ({ decision: r[0], cls: r[2], id: r[5], pattern: r[6] }));
    return REASON_ROWS;
}
// a decision line -> its class (the longest pattern that prefixes REASON; {T} = target), or null (UNMAPPED)
function reasonClass(line, target) {
    const sp = line.indexOf(' ');
    if (sp < 0) return null;
    const dec = line.slice(0, sp); const why = line.slice(sp + 1);
    let best = null;
    for (const r of reasonRows()) {
        if (r.decision !== dec) continue;
        const p = r.pattern.split('{T}').join(target);
        if (why.startsWith(p) && (best === null || p.length > best.p.length)) best = { p, cls: r.cls };
    }
    return best === null ? null : best.cls;
}

// ---- runs ----
// P: the prototype (or a copy) on one log
function runP(c, proto, what) {
    const t = mkT('cwpp-p-');
    try {
        mkdirSync(join(t, 'cwd')); mkdirSync(join(t, 'tmp'));
        const r = capSync(BASH, [proto, logPath(c), c.target, 'identity'], { cwd: join(t, 'cwd'), encoding: 'utf8', group: true,
            env: { ...ENV, PATH: BASE_PATH, TMPDIR: join(t, 'tmp') } }, TOOL_CAP, what);
        return { status: r.status, signal: r.signal, stdout: r.stdout, stderr: r.stderr, left: readdirSync(join(t, 'tmp')).length };
    } finally { rmSync(t, { recursive: true, force: true }); }
}
// S: the root (or a copy / the twin) through the fake node, --runs 2, A/A on the same log
function runS(c, root, what) {
    const t = mkT('cwpp-s-');
    try {
        for (const d of ['fk', 'B', 'A', 'cwd', 'tmp']) mkdirSync(join(t, d));
        writeFileSync(join(t, 'fk', 'node'), pinned(FAKE, FAKE_SHA, 'test/fixtures/shape-diff/canned/fake-node.sh'));
        chmodSync(join(t, 'fk', 'node'), 0o755);
        writeFileSync(join(t, 'fk.log'), '');
        const log = readFileSync(logPath(c));
        for (const s of ['B', 'A']) {
            writeFileSync(join(t, s, 'map.log'), log);
            writeFileSync(join(t, s, 'out.txt'), '');
            writeFileSync(join(t, s, 'drv.mjs'), '// stub driver: never executed, fake-node.sh replays ./map.log and ./out.txt\n');
        }
        let fv;
        if (c.v8 === null) fv = R3_FAKE_VER;
        else {
            const m = /^v8-version,([0-9]+),([0-9]+),/.exec(log.toString('latin1').split('\n')[0]);
            fv = m ? FAKE_VERS[`${m[1]},${m[2]}`] : undefined;
            if (fv === undefined) assert.fail(`${c.id}: log line 1 has no audited v8-version (no FAKE_VER default)`);
        }
        const r = capSync(BASH, [root, '--node', join(t, 'fk', 'node'), '--runs', '2', '--fn', c.target,
            join(t, 'B', 'drv.mjs'), join(t, 'A', 'drv.mjs')], { cwd: join(t, 'cwd'), encoding: 'utf8', group: true,
            env: { ...ENV, PATH: BASE_PATH, TMPDIR: join(t, 'tmp'), FAKE_LOG: join(t, 'fk.log'), FAKE_VER: fv } }, TOOL_CAP, what);
        const argv = lines(readFileSync(join(t, 'fk.log'), 'utf8'));
        const out = lines(r.stdout).concat(lines(r.stderr));
        return { status: r.status, signal: r.signal, stdout: r.stdout, stderr: r.stderr,
            amb: out.filter((l) => l.includes('defined at >1 location')),
            cw: out.filter((l) => l.includes('(class-window: ')),
            traceB: argv.filter((a) => a.includes('--logfile=') && a.includes('/before/')).length,
            traceA: argv.filter((a) => a.includes('--logfile=') && a.includes('/after/')).length,
            left: readdirSync(join(t, 'tmp')).length };
    } finally { rmSync(t, { recursive: true, force: true }); }
}

// ---- relations: each returns the failed expectations (empty = holds) ----
function pProblems(c, p) {
    const bad = [];
    if (p.left !== 0) bad.push(`P TMPDIR holds ${p.left} entries`);
    const out = lines(p.stdout);
    if (out.length !== 1 || !p.stdout.endsWith('\n')) { bad.push(`P printed ${out.length} stdout lines, want exactly 1`); return bad; }
    if (c.E === 'ONE') {
        if (p.status !== 0) bad.push(`P rc ${p.status} != 0`);
        if (out[0] !== `ONE ${c.sid}:7-63`) bad.push(`P '${out[0]}' != 'ONE ${c.sid}:7-63'`);
    } else {
        if (p.status !== 1) bad.push(`P rc ${p.status} != 1`);
        if (!out[0].startsWith('AMBIGUOUS ')) bad.push(`P '${out[0]}' is not AMBIGUOUS`);
        const cls = reasonClass(out[0], c.target);
        if (cls !== c.E) bad.push(`P class ${cls === null ? 'UNMAPPED' : cls} != E ${c.E} ('${out[0]}')`);
    }
    return bad;
}
const sClass = (l) => { const m = /\(class-window: ([^:]+): /.exec(l); return m ? m[1] : null; };
function sProblems(c, s) {
    const bad = [];
    if (s.left !== 0) bad.push(`S TMPDIR holds ${s.left} entries`);
    if (c.v8 === null) {   // ADDENDA A6: the exact early refusal, before the class-window stage
        if (s.status !== 2) bad.push(`S rc ${s.status} != 2`);
        for (const side of ['before', 'after']) {
            const n = lines(s.stdout).filter((l) => l === R3_REFUSE(side)).length;
            if (n !== 1) bad.push(`S has ${n} '${R3_REFUSE(side)}' lines, want 1`);
        }
        if (s.amb.length !== 0 || s.cw.length !== 0) bad.push(`S has ${s.amb.length} ambiguous / ${s.cw.length} class-window lines, want 0`);
        return bad;
    }
    if (s.traceB < 1 || s.traceA < 1) bad.push(`S --logfile= trace calls before ${s.traceB} / after ${s.traceA}, want >= 1 each`);
    if (c.E === 'ONE') {
        if (s.status !== 0) bad.push(`S rc ${s.status} != 0 (A/A on one log)`);
        if (s.amb.length !== 0) bad.push(`S has ${s.amb.length} 'defined at >1 location' lines, want 0: ${s.amb.join(' / ')}`);
        if (s.cw.length !== 0) bad.push(`S has ${s.cw.length} '(class-window: ' lines, want 0`);
    } else {
        if (s.status !== 2) bad.push(`S rc ${s.status} != 2`);
        for (const side of ['before', 'after']) {
            const want = `${side}: ambiguous target function '${c.target}' defined at >1 location in run 1 (class-window: ${c.E}: `;
            const n = s.amb.filter((l) => l.includes(want)).length;
            if (n !== 1) bad.push(`S has ${n} '${want}' lines, want 1`);
        }
        if (s.amb.length !== 2) bad.push(`S has ${s.amb.length} 'defined at >1 location' lines, want 2`);
        const other = s.cw.filter((l) => sClass(l) !== c.E);
        if (s.cw.length !== 2 || other.length !== 0) bad.push(`S '(class-window: ' lines ${s.cw.length} (other class ${other.length}), want 2 of class ${c.E}`);
    }
    return bad;
}
// P ~ S: P is ONE exactly when S has no ambiguous line, and the P class equals the S class
function psProblems(c, p, s) {
    const bad = [];
    const pl = lines(p.stdout)[0] || '';
    const pOne = pl.startsWith('ONE ');
    if (pOne !== (s.amb.length === 0)) bad.push(`P ${pOne ? 'ONE' : 'AMBIGUOUS'} but S has ${s.amb.length} ambiguous lines`);
    if (!pOne) {
        const pc = reasonClass(pl, c.target);
        const sc = [...new Set(s.amb.map(sClass))];
        if (sc.length !== 1 || sc[0] !== pc) bad.push(`P class ${pc} != S class(es) ${sc.join(',') || 'none'}`);
    }
    return bad;
}
const show = (x) => `rc=${x.status} signal=${x.signal}\n--- stdout\n${x.stdout}--- stderr\n${x.stderr}`;

// ---- mutant copies (exact-once, count-checked; split / join, never String.replace) ----
function mutate(src, from, to, what) {
    const txt = readFileSync(src, 'latin1');
    const n = txt.split(from).length - 1;
    assert.equal(n, 1, `${what}: anchor count ${n}, want exactly 1`);
    const t = mkT('cwpp-m-');
    const p = join(t, 'm.sh');
    writeFileSync(p, txt.split(from).join(to), 'latin1');
    return { t, p };
}
const K1_FROM = '  printf "AMBIGUOUS %s\\n", why\n';
const K1_TO = '  printf "ONE %s\\n", why\n';
const K2_FROM = '  printf "ONE %s:%d-%d\\n", the_sid, cls_kw, cls_b1\n';
const K2_TO = '  printf "ONE %s:%d-%d\\n", the_sid, cls_kw + 1, cls_b1\n';
const K3A_FROM = ' inside class " f " span " cls_kw ".." cls_b1)\n  return ""\n}\n';
const K3A_TO = ' inside class " f " span " cls_kw ".." cls_b1)\n  return cw_why("k3a", "mutant: the accept refuses")\n}\n';
const K3B_FROM = 'cw_why("escape", TOK_ERR)';
const K3B_TO = 'cw_why("escapf", TOK_ERR)';

// ---- A4 census and pins ----
function walkLogs(dir, rel = '') {
    const out = [];
    for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) out.push(...walkLogs(dir, r));
        else if (e.name === 'canned.log') out.push(rel);
    }
    return out;
}
test('A4 census: a walk of research/class-window/cases finds exactly the 46 CASES logs, each at its sha256 pin; prototype (35402176), fake-node.sh and REASONS.tsv at their pins', { skip }, () => {
    assert.equal(CASES.length, 46);
    assert.equal(new Set(CASES.map((c) => c.id)).size, 46, 'duplicate case id');
    const found = walkLogs(CASES_DIR).sort();
    assert.deepEqual(found, CASES.map((c) => c.rel).sort(), 'canned.log set on disk != CASES');
    for (const c of CASES) pinned(logPath(c), c.sha, `${c.rel}/canned.log`);
    assert.ok(PROTO_SHA.startsWith('35402176'));
    pinned(PROTO, PROTO_SHA, 'class-window.prototype.sh');
    pinned(FAKE, FAKE_SHA, 'fake-node.sh');
    pinned(REASONS, REASONS_SHA, 'REASONS.tsv');
    // CASES is a hand cut of the registry: the canned.log rows of every cases*.tsv, read here, must equal it
    const reg = [];
    for (const f of readdirSync(CASES_DIR).filter((n) => /^cases.*\.tsv$/.test(n))) {
        for (const l of readFileSync(join(CASES_DIR, f), 'latin1').split('\n')) {
            const r = l.split('\t');
            if (r[5] === 'canned.log') reg.push([r[0], r[1], r[3], r[4], r[7]].join(' | '));
        }
    }
    assert.deepEqual(reg.sort(), CASES.map((c) => [c.id, c.rel, 'identity', c.target,
        c.E === 'ONE' ? 'ONE {sid}:7-63' : `AMBIGUOUS ${c.E}`].join(' | ')).sort(), 'CASES != the canned.log rows of cases*.tsv');
    const tally = {};
    for (const c of CASES) tally[c.E] = (tally[c.E] || 0) + 1;
    assert.deepEqual(tally, { tokenizer: 8, escape: 20, header: 4, ONE: 4, csi: 4, sid: 1, slash: 4, duplicate: 1 });
    assert.equal(CASES.filter((c) => c.v8 === null).map((c) => c.id).join(' '), 'R3B1c R3S1c R3S3c R3K10c');
});
test('A4 drift controls: a log copy with 1 byte appended and a prototype copy with 1 byte changed each make the pin helper throw', { skip }, () => {
    const t = mkT('cwpp-d-');
    try {
        const c = BY_ID.get('N011-min-v26');
        const lp = join(t, 'canned.log');
        writeFileSync(lp, Buffer.concat([readFileSync(logPath(c)), Buffer.from('\n')]));
        assert.throws(() => pinned(lp, c.sha, 'log copy'), /pin drift: log copy sha256/);
        const pb = Buffer.from(readFileSync(PROTO));
        const at = pb.indexOf('AMBIGUOUS %s');
        assert.ok(at > 0);
        pb[at] = 0x61;   // 'A' -> 'a'
        const pp = join(t, 'proto.sh');
        writeFileSync(pp, pb);
        assert.throws(() => pinned(pp, PROTO_SHA, 'prototype copy'), /pin drift: prototype copy sha256/);
    } finally { rmSync(t, { recursive: true, force: true }); }
});

// ---- the 46 parity rows ----
for (const c of CASES) {
    const kind = c.v8 === null ? 'P ~ E only; S = the exact early refusal (no v8-version row, ADDENDA A6)' : 'P ~ E, S ~ E, P ~ S';
    test(`parity ${c.id} (E ${c.E === 'ONE' ? `ONE ${c.sid}:7-63` : `AMBIGUOUS ${c.E}`}): ${kind}`, { skip }, () => {
        pinned(logPath(c), c.sha, `${c.rel}/canned.log`);
        pinned(PROTO, PROTO_SHA, 'class-window.prototype.sh');
        const p = runP(c, PROTO, `prototype ${c.id}`);
        const s = runS(c, ROOT, `shape-diff ${c.id}`);
        const bad = [...pProblems(c, p), ...sProblems(c, s), ...(c.v8 === null ? [] : psProblems(c, p, s))];
        assert.deepEqual(bad, [], `${c.id}\n--- P\n${show(p)}--- S\n${show(s)}`);
    });
}

// ---- K1-K4 must-fail controls ----
test(`K1 prototype copy, AMBIGUOUS printf -> ONE: P ~ E fails on all ${REP7.length} one-per-class rows`, { skip }, () => {
    const m = mutate(PROTO, K1_FROM, K1_TO, 'K1');
    try {
        for (const id of REP7) {
            const c = BY_ID.get(id);
            const bad = pProblems(c, runP(c, m.p, `K1 prototype ${id}`));
            assert.ok(bad.some((b) => b.endsWith(' is not AMBIGUOUS')), `K1 survived on ${id} (or did not run): ${bad.join(' / ')}`);
        }
    } finally { rmSync(m.t, { recursive: true, force: true }); }
});
test('K2 prototype copy, ONE start + 1: P ~ E fails on all 4 ONE rows while P ~ S still holds (why E is pinned)', { skip }, () => {
    const m = mutate(PROTO, K2_FROM, K2_TO, 'K2');
    try {
        for (const id of ONES) {
            const c = BY_ID.get(id);
            const p = runP(c, m.p, `K2 prototype ${id}`);
            assert.ok(pProblems(c, p).length > 0, `K2 survived P ~ E on ${id}`);
            assert.deepEqual(psProblems(c, p, runS(c, ROOT, `shape-diff ${id}`)), [], `K2 ${id}: P ~ S should still hold`);
        }
    } finally { rmSync(m.t, { recursive: true, force: true }); }
});
test('K3a root copy, the class-window accept refuses: S ~ E fails on all 4 ONE rows', { skip }, () => {
    const m = mutate(ROOT, K3A_FROM, K3A_TO, 'K3a');
    try {
        for (const id of ONES) {
            const c = BY_ID.get(id);
            const s = runS(c, m.p, `K3a shape-diff ${id}`);
            assert.ok(sProblems(c, s).length > 0 && s.amb.length === 2 && s.amb.every((l) => sClass(l) === 'k3a'), `K3a survived on ${id} (or did not run): ${show(s)}`);
        }
    } finally { rmSync(m.t, { recursive: true, force: true }); }
});
test('K3b root copy, the escape class literal renamed: S ~ E fails on 2 escape rows (v26, v22)', { skip }, () => {
    const n = readFileSync(ROOT, 'latin1').split('"escape"').length - 1;
    assert.equal(n, 1, `root holds ${n} "escape" literals, want 1 (census pin of the K3b anchor)`);
    const m = mutate(ROOT, K3B_FROM, K3B_TO, 'K3b');
    try {
        for (const id of ['N011-min-v26', 'N011-min-v22']) {
            const c = BY_ID.get(id);
            const s = runS(c, m.p, `K3b shape-diff ${id}`);
            assert.ok(sProblems(c, s).length > 0 && s.amb.length === 2 && s.amb.every((l) => sClass(l) === 'escapf'), `K3b survived on ${id} (or did not run): ${show(s)}`);
        }
    } finally { rmSync(m.t, { recursive: true, force: true }); }
});
const haveOld = skip ? false : (capSync('git', ['cat-file', '-e', `${OLD_SHA}^{commit}`], { cwd: PKG, encoding: 'utf8', env: GIT_ENV },
    GIT_CAP, 'git cat-file').status === 0 ? true : `commit ${OLD_SHA} not available (shallow clone?)`);
const OLDSKIP = skip || (haveOld === true || CI_STRICT ? false : haveOld);
test(`K4 the ${OLD_SHA} twin (sha256-8 ${OLD_SHA8}): S ~ E fails on the ${REP6.length} one-per-class S rows and the 4 ONE rows (git history row)`, { skip: OLDSKIP }, () => {
    if (haveOld !== true) assert.fail(`${haveOld} (CI=true: a history row fails, never skips)`);
    const g = capSync('git', ['show', `${OLD_SHA}:shape-diff.sh`], { cwd: PKG, encoding: 'latin1', env: GIT_ENV, maxBuffer: 1 << 26 }, GIT_CAP, 'git show');
    assert.equal(g.status, 0, g.stderr);
    const t = mkT('cwpp-k4-');
    try {
        const p = join(t, 'twin.sh');
        writeFileSync(p, g.stdout, 'latin1');
        assert.equal(sha256(readFileSync(p)).slice(0, 8), OLD_SHA8, 'twin sha256-8');
        for (const id of [...REP6, ...ONES]) {
            const c = BY_ID.get(id);
            const s = runS(c, p, `K4 twin ${id}`);
            assert.ok(sProblems(c, s).length > 0 && s.amb.length === 2 && s.cw.length === 0, `K4 survived on ${id} (or did not run): ${show(s)}`);
        }
    } finally { rmSync(t, { recursive: true, force: true }); }
});

// ---- A6 (plan ASSERTION 6): the 40 CWA heredocs of the root equal their canned.log bytes ----
// (the terminator's newline is a lookahead: adjacent heredocs share it with the next `cwl` line)
const HD_RE = /^ {2}cwl 'CWA ([^:']+): [^'\n]*' '[^'\n]*' '[^'\n]*' <<'SD_CW_R3F'\n([\s\S]*?)\nSD_CW_R3F(?=\n)/gm;
function heredocProblems(rootText) {
    const bad = [];
    const seen = new Map();
    for (const m of rootText.matchAll(HD_RE)) {
        if (seen.has(m[1])) bad.push(`${m[1]}: 2 heredocs`);
        seen.set(m[1], m[2] + '\n');
    }
    const r3f = CASES.filter((c) => c.rel.startsWith('r3f/'));
    if (seen.size !== 40 || r3f.length !== 40) bad.push(`${seen.size} CWA heredocs, ${r3f.length} r3f cases, want 40 / 40`);
    for (const c of r3f) {
        if (!seen.has(c.id)) { bad.push(`${c.id}: no heredoc`); continue; }
        if (seen.get(c.id) !== readFileSync(logPath(c), 'latin1')) bad.push(`${c.id}: heredoc bytes != canned.log`);
    }
    return bad;
}
test('A6 heredoc identity: each of the 40 SD_CW_R3F heredocs in shape-diff.sh equals its committed canned.log byte for byte', { skip }, () => {
    for (const c of CASES) pinned(logPath(c), c.sha, `${c.rel}/canned.log`);
    assert.deepEqual(heredocProblems(readFileSync(ROOT, 'latin1')), []);
});
test('A6 heredoc control: a root text copy with 1 byte changed inside the N011-min-v26 heredoc fails that row only', { skip }, () => {
    const txt = readFileSync(ROOT, 'latin1');
    const head = "  cwl 'CWA N011-min-v26: ";
    assert.equal(txt.split(head).length - 1, 1, 'N011-min-v26 heredoc head count');
    const at = txt.indexOf('script-source,83,', txt.indexOf(head));
    assert.ok(at > 0 && at < txt.indexOf('\nSD_CW_R3F\n', txt.indexOf(head)));
    const mut = txt.slice(0, at) + 'S' + txt.slice(at + 1);
    assert.deepEqual(heredocProblems(mut), ['N011-min-v26: heredoc bytes != canned.log']);
});

// ---- A5 retention: every private dir of this file is gone ----
test('A5 retention: 0 private dirs of this file remain', { skip }, () => {
    assert.ok(MADE.length > 0 || skip, 'no private dir was made');
    const left = MADE.filter((d) => existsSync(d) && statSync(d).isDirectory());
    assert.deepEqual(left, []);
});
