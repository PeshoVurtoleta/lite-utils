// test/ia-live.mjs -- the ONE refusal-leg helper of the import-audit test files (ia-140 G2 T1; SPEC C-HELPERS,
// C-MAJORS, C-REFUSELEG). Holds no tests; its teeth are rows HT-* of test/import-audit-cli.test.mjs. G3 / G4 import it
// and never re-implement the refusal check (a change goes back to G2). No spawn, no timer: it writes one bash wrapper
// file and reads one log file, nothing else.
//
// IA_MEASURED      the majors import-audit accepts: 24, 26, 27 (Q-IA-MAJORS (a)). Any other major is a refusal leg
//                  (Q-IA-CI22SHIP (a), widened by Q-IA140-NIGHTLY (a)).
// IA_MAJOR         this process's node major (the node every live row runs the root on).
// iaRefusal(major) -> the exact stderr of the root's refusal on that major, or null for a measured major:
//                  22 -> `import-audit: Node 22: trackPromises unsupported, the PromiseHook guard cannot hold\n
//                  VERDICT NO-VERDICT\n`; any other unmeasured N -> `import-audit: Node N: not a measured major for
//                  import-audit (24, 26, 27)\nVERDICT NO-VERDICT\n`. A major that is not an integer in [0, 9999] (the
//                  root's RE_VER takes 1-4 digits) throws a TypeError: fail closed, never a silent null.
// iaShim(dir, real = process.execPath) -> { bin, log, spawns() }: writes <dir>/node, a bash wrapper that appends one
//                  line per call to <dir>/ia-shim.log (its arguments joined by one space, each NL / CR shown as `?`),
//                  then `exec "$real" "$@"`. spawns() -> the logged lines (an array; [] before the first call).
//                  `real` must be an absolute path with no NL / CR (else it throws before writing).
// iaLive(r, shim, verdict, { major = IA_MAJOR, out } = {}) -> 'refused' | 'verdict'. r = one root run (capSync's r,
//                  or the armCap form). Checks in this order, each throwing an AssertionError:
//                  1. r.timedOut -> `<what> timed out after <cap> ms (...)` (law 1, spawn-cap.mjs timeoutMsg),
//                     BEFORE any other check, argument checks included;
//                  2. r.error -> `<what> spawn error <code>` (law 2, spawn-cap.mjs noTimeout);
//                  3. iaRefusal(major) is a string (a refusal leg): r.status 2, 0 stdout bytes, stderr byte-equal to
//                     it, shim.spawns() exactly ['--version'] (the one version read, Q-IA-NF1SPAWN (a)), and `out`
//                     (when given) does not exist -> 'refused';
//                  4. else: stderr holds neither refusal text, then verdict(r) (the caller's own oracle) -> 'verdict'.
import assert from 'node:assert/strict';
import { writeFileSync, chmodSync, readFileSync, existsSync } from 'node:fs';
import { join, isAbsolute } from 'node:path';
import { noTimeout } from './spawn-cap.mjs';

export const IA_MEASURED = Object.freeze([24, 26, 27]);
export const IA_MAJOR = Number(process.versions.node.split('.')[0]);

const IA_T22 = 'Node 22: trackPromises unsupported, the PromiseHook guard cannot hold';
const IA_TN = 'not a measured major for import-audit (24, 26, 27)';

export function iaRefusal(major) {
    if (!Number.isInteger(major) || major < 0 || major > 9999) {
        throw new TypeError(`iaRefusal: major must be an integer in [0, 9999], got ${String(major)}`);
    }
    if (IA_MEASURED.includes(major)) return null;
    const m = major === 22 ? IA_T22 : `Node ${major}: ${IA_TN}`;
    return `import-audit: ${m}\nVERDICT NO-VERDICT\n`;
}

const shq = (s) => `'${s.split("'").join("'\\''")}'`;

export function iaShim(dir, real = process.execPath) {
    if (typeof dir !== 'string' || !isAbsolute(dir)) throw new TypeError('iaShim: dir must be an absolute path');
    if (typeof real !== 'string' || !isAbsolute(real) || /[\n\r]/.test(real)) {
        throw new TypeError('iaShim: real must be an absolute path with no NL / CR');
    }
    const bin = join(dir, 'node');
    const log = join(dir, 'ia-shim.log');
    writeFileSync(bin, ['#!/bin/bash', 'l="$*"; l=${l//$\'\\n\'/?}; l=${l//$\'\\r\'/?}',
        `printf '%s\\n' "$l" >> ${shq(log)}`, `exec ${shq(real)} "$@"`, ''].join('\n'));
    chmodSync(bin, 0o755);
    const spawns = () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').slice(0, -1) : []);
    return { bin, log, spawns };
}

export function iaLive(r, shim, verdict, { major = IA_MAJOR, out } = {}) {
    if (r === null || typeof r !== 'object') throw new TypeError('iaLive: r must be a spawn result object');
    noTimeout(r, r.what || 'import-audit');
    const want = iaRefusal(major);
    if (shim === null || typeof shim !== 'object' || typeof shim.spawns !== 'function') {
        throw new TypeError('iaLive: shim must be { spawns() } (iaShim or a stub of the same log form)');
    }
    const why = `major ${major}: rc=${r.status}\n--- stdout\n${JSON.stringify(r.stdout)}\n`
        + `--- stderr\n${JSON.stringify(r.stderr)}`;
    if (want !== null) {
        assert.equal(r.status, 2, `refusal leg, ${why}`);
        assert.equal(String(r.stdout), '', `refusal leg: 0 stdout bytes, ${why}`);
        assert.equal(String(r.stderr), want, `refusal leg: exact stderr, ${why}`);
        assert.deepEqual(shim.spawns(), ['--version'], `refusal leg: exactly the one --version read, ${why}`);
        if (out !== undefined) assert.ok(!existsSync(out), `refusal leg: --out ${out} must not exist, ${why}`);
        return 'refused';
    }
    if (typeof verdict !== 'function') throw new TypeError('iaLive: verdict must be a function on a measured major');
    if (typeof r.stderr !== 'string' && !Buffer.isBuffer(r.stderr)) {
        throw new TypeError('iaLive: r.stderr was not captured (a string or a Buffer)');
    }
    const err = String(r.stderr);
    assert.ok(!err.includes(IA_T22) && !err.includes(IA_TN), `verdict leg: a refusal text on a measured major, ${why}`);
    verdict(r);
    return 'verdict';
}
