// test/import-audit-probes-premise.test.mjs -- the import-audit premise rows of lane 1 (ia-140 G3 B2 T4; PLAN-G3 T4,
// A2, A3, A5; SPEC C-ROWIDS, C-S5, C-REFUSELEG, C-PREMCAP, C-HELPERS). 73 rows declared for FILES.premise:
//   60 cp      PREMISE_CASES: check-premises.mjs <case> <file> -> rc 0 + `PREMISE OK [<case>]` (H.runRow);
//    8 twins   BROKEN_TWINS premise-broken[<twin>]: assert/premises.mjs <twin>.broken -> rc 1 + `PREMISE: [...]`;
//    1 control premise-broken-control: the twin check on a POSITIVE module must be rejected (run-probes.sh :465);
//    4 LZ      LZ-proof-buffer / -twin / -process / -process-twin: lazy-global-proof.mjs (run-probes.sh :475-514).
// Ids are the research ids verbatim; a DUP_IDS id runs its lane-1 row here. Every premise run goes through
// H.premiseRun (capSync group:true, C-PREMCAP). Refusal legs: the premise scripts never run the root: these rows run on
// every major and fail closed on an unmeasured non-22 major (nightly 'latest'). Every row first asserts the built
// root exists (fail closed: no root -> every row is red, never skipped). The file ends with the lanes test
// (H.lanesVerdict: executed == declared, 0 FAIL; under IA_ROW exactly 1 row ran and passed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as H from './import-audit-rows.mjs';

H.iaRowCheck();
const PKG = dirname(dirname(fileURLToPath(import.meta.url)));
const ROOT = join(PKG, 'import-audit.sh');
const FILE = H.FILES.premise;
const fx = (p) => join(H.FIX, p);
const flat = (s) => s.split('\n').join('|');

const ran = [];
const failed = [];
function rootGuard() {
    let ok = false;
    try { ok = statSync(ROOT).isFile(); } catch { ok = false; }
    assert.ok(ok, `built root missing: ${ROOT}`);
}
function row(id, what, body) {
    if (!H.iaWant(id)) return;
    test(`[${id}] ${what}`, async () => {
        ran.push(id);
        try {
            rootGuard();
            await body();
        } catch (e) {
            failed.push(id);
            throw e;
        }
    });
}
// bash `[[ $out == *"a"*"b"* ]]`: every part occurs, in order
function globIn(out, parts) {
    let at = 0;
    for (const p of parts) {
        const i = out.indexOf(p, at);
        if (i < 0) return false;
        at = i + p.length;
    }
    return true;
}
// run-probes.sh prem_fails: assert/premises.mjs <arg> FAILED as a premise (rc 1 + its `PREMISE: [<arg>]` line)
function premFails(arg, id) {
    const p = H.premiseRun(fx('assert/premises.mjs'), [arg], { what: `premise ${id}` });
    return { failedAsPremise: p.rc === 1 && p.out.includes(`PREMISE: [${arg}]`), read: `rc=${p.rc} ${flat(p.out)}` };
}
const LZ = {
    'LZ-proof-buffer': [['Buffer'], 0, ['PREMISE OK [lz-proof Buffer]: moduleLoadList unchanged (',
        '; the getter returned a function;']],
    'LZ-proof-twin': [['Buffer', 'twin'], 1, ['PREMISE FAIL [lz-proof Buffer twin]: moduleLoadList changed across the '
        + 'getter call (', 'NativeModule module']],
    'LZ-proof-process': [['process'], 0, ['PREMISE OK [lz-proof process]: moduleLoadList unchanged (',
        '; the getter returned an object;']],
    'LZ-proof-process-twin': [['process', 'twin'], 1, ['PREMISE FAIL [lz-proof process twin]: moduleLoadList changed '
        + 'across the getter call (', 'NativeModule module']],
};

for (const r of H.PROBE_ROWS) {
    if (r.lane !== 1) continue;
    if (r.kind === 'premise' || r.kind === 'twin') {
        const what = r.kind === 'premise' ? `check-premises.mjs ${r.arg} ${r.file} -> PREMISE OK`
            : `assert/premises.mjs ${r.arg}.broken must FAIL as a premise`;
        row(r.id, what, () => {
            const res = H.runRow(ROOT, r.id, { lane: 1 });
            assert.equal(res.res, 'pass', `[${r.id}] ${res.reading}`);
        });
    } else if (r.id === 'premise-broken-control') {
        row(r.id, 'the twin check on the POSITIVE module same-value-new-attrs is rejected', () => {
            const p = premFails('same-value-new-attrs', r.id);
            assert.ok(!p.failedAsPremise, `[${r.id}] the twin check accepted a POSITIVE module: ${p.read}`);
        });
    } else {
        const lz = LZ[r.id];
        row(r.id, lz ? `lazy-global-proof.mjs ${lz[0].join(' ')} -> rc ${lz[1]}` : 'bespoke row', () => {
            assert.ok(lz, `[${r.id}] bespoke row has no implementation in ${FILE}`);
            const [args, rc, parts] = lz;
            const p = H.premiseRun(fx('lazy-global-proof.mjs'), args, { what: `premise ${r.id}` });
            assert.ok(p.rc === rc && globIn(p.out, parts), `[${r.id}] rc=${p.rc} want ${rc} [${parts.join(' ... ')}] `
                + `out=${flat(p.out)}`);
        });
    }
}

test(`[lanes] ${FILE}: executed == declared (${H.declaredFor(FILE).length}), 0 FAIL`, () => {
    const v = H.lanesVerdict(FILE, ran, failed);
    assert.ok(v.ok, v.why);
});
