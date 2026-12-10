// test/cw-fuzz-lib.mjs -- L13 rung 1 class-window grammar fuzz: generator + judge, ported for test/cw-fuzz.test.mjs.
// ORACLE: the research generator .handoff/research/post-1.0/l13/r1/gen.mjs (sha256-8 87488ede) and judge v2
// .handoff/research/post-1.0/l13/r1/judge.mjs (sha256-8 a6f60a0d); the pins the test checks come from those
// research runs (run-r1.sh / parity.sh outputs), never from this file. Pure: no imports, no file writes, no spawns.
// gen(seed) keeps gen.mjs's exact rnd() call order (preN, postN, pre, nf, fields, hdr, hasCtor, post, dec, then one
// sep() per statement), so lib / drv / truth are byte-equal to `node gen.mjs <seed> <dir>` (UTF-8 encoded).
// judgeLog is judge v2: a code-source-info end is exclusive, so `e > ce + 1` counts as outside; csi search window
// 400 lines; VOID-NODE / VOID-SID / VOID-NLOC kept.
// LS / PS are built with String.fromCharCode (a backslash-u escape can be decoded by the editing tool).
// Fragment ideas: Zeller "The Fuzzing Book", Grammars chapter; no code copied from V8 / test262 / Fuzzilli.

const LS = String.fromCharCode(0x2028);
const PS = String.fromCharCode(0x2029);

// Top-level statement fragments: [id, (i) => text]. Every one is meant to parse as module code.
export const FRAG_TOP = [
    ["div1", (i) => `let d${i} = 10 / 2 / 1;`],
    ["div2", (i) => `let d${i} = (4) / 2;`],
    ["div3", (i) => `let d${i} = [8][0] / 2 / 1;`],
    ["divre", (i) => `let a${i} = 2, b${i} = a${i} /a${i}/ 1;`],
    ["re-decoy", (i) => `let r${i} = /class C \\{ x = 1; \\}/;`],
    ["re-brace", (i) => `let r${i} = /[/}]class C {/g;`],
    ["re-esc", (i) => `let r${i} = /\\/ class C { \\//;`],
    ["str-decoy", (i) => `let s${i} = "class C { constructor() {} }";`],
    ["str-brace", (i) => `let s${i} = 'a}b{';`],
    ["line-cmt", () => `// class C {`],
    ["blk-cmt", () => `/* class C { */`],
    ["tmpl", (i) => "let t" + i + " = `class C { ${ \"}\" } ${ `x${1}` }`;"],
    ["tmpl-re", (i) => "let t" + i + " = `${ /}/.source }{`;"],
    ["kw-void", () => `void /class C {/;`],
    ["kw-typeof", () => `typeof /}/;`],
    ["kw-return", (i) => `function f${i}() { return /class C {/; }`],
    ["kw-yield", (i) => `function* gn${i}() { yield /class C {/; }`],
    ["kw-await", (i) => `async function af${i}() { await /}/; }`],
    ["kw-case", (i) => `function sw${i}(x) { switch (x) { case /}/: return 1; } return 0; }`],
    ["kw-delete", (i) => `function dl${i}() { return delete /x/.y; }`],
    ["kw-in", (i) => `function ki${i}() { return "a" in /class C {/; }`],
    ["kw-instanceof", (i) => `function ko${i}(x) { return x instanceof /}/; }`],
    ["if-re", () => `if (1) /class C {/.test("");`],
    ["while-re", () => `while (0) /}/;`],
    ["do-re", () => `do /}/.test(""); while (0);`],
    ["prop-return", (i) => `let o${i} = { return: 4, typeof: 2 }; let p${i} = o${i}.return / 2 / o${i}.typeof;`],
    ["prop-yield", (i) => `let o${i} = { yield: 4, await: 2 }; let p${i} = o${i}.yield /o${i}.await/ 1;`],
    ["postinc", (i) => `let q${i} = 1; q${i}++ / 2;`],
    ["block-re", () => `{} /class C {/.test("");`],
    ["objlit-div", (i) => `let ob${i} = { a: 1 }.a / 1;`],
    ["arrow-re", (i) => `let ar${i} = () => /}/;`],
    ["tern-re", (i) => `let te${i} = 1 ? /}/ : /{/;`],
    ["label-re", (i) => `lab${i}: /class C {/;`],
    ["paren-re", (i) => `let pr${i} = (/}/);`],
    ["ls-str", (i) => `let u${i} = "a${LS}b";`],
    ["ps-str", (i) => `let u${i} = 'a${PS}}';`],
    ["ls-cmt", (i) => `// x${LS}let l${i} = 4 / 2;`],
    ["ps-cmt-re", (i) => `// x${PS}let l${i} = /}/;`],
    ["ls-ws", (i) => `let w${i} =${LS} 2 / 1;`],
    ["ls-tmpl", (i) => "let v" + i + " = `a" + LS + "}`;"],
    ["regex-cls", (i) => `let rc${i} = /[}{]/;`],
    ["regex-flags", (i) => `let rf${i} = /\\}/gimsuy;`],
    ["num-div", (i) => `let nd${i} = 1.5e1 / .5 / 0x10;`],
    ["str-esc", (i) => `let se${i} = "\\" class C { \\\\";`],
];

export const FRAG_FIELD = [
    ["f-num", () => `x = 1;`],
    ["f-static", () => `static s = 2;`],
    ["f-re", () => `y = /}/;`],
    ["f-str", () => `z = "}{";`],
    ["f-tmpl", () => "w = `}${1}{`;"],
    ["f-div", () => `v = 4 / 2 / 1;`],
    ["f-arrow", () => `u = (() => /}/)();`],
    ["f-priv", () => `#p = 1;`],
    ["f-static-re", () => `static s2 = /class C {/;`],
    ["f-ls", () => `t = "${LS}}";`],
    ["f-bare", () => `k;`],
];

export const FRAG_HEADER = [
    ["h-export", (body) => ({ pre: "export ", text: `class C {${body}}`, post: "" })],
    ["h-late-export", (body) => ({ pre: "", text: `class C {${body}}`, post: "\nexport { C };" })],
    ["h-cmt", (body) => ({ pre: "export ", text: `class /* } */ C /* { */ {${body}}`, post: "" })],
    ["h-ls", (body) => ({ pre: "export ", text: `class C${LS}{${body}}`, post: "" })],
    ["h-extends", (body) => ({ pre: "export ", text: `class C extends Object {${body}}`, post: "", ext: true })],
    ["h-extends-re", (body) => ({ pre: "export ", text: `class C extends (/}/, Object) {${body}}`, post: "", ext: true })],
];

// g-plain is listed twice on purpose (it weights the pick); 5 entries, 4 distinct ids.
export const FRAG_DECOY = [
    ["g-plain", () => `export const g = (w) => w | 0;`, false],
    ["g-plain", () => `export const g = (w) => w | 0;`, false],
    ["g-named-C", () => `export const g = function C(w) { return w | 0; };`, true],
    ["g-method-C", () => `export const g = { C(w) { return w | 0; } }.C;`, true],
    ["g-re-hide", () => `let rh = "/*"; export const g = function C(w) { return w | 0; }; let rh2 = "*/";`, true],
];

// 65 distinct ids: 44 TOP + 11 FIELD + 6 HEADER + 4 decoy ids, in table order.
export const FRAG_IDS = [...new Set([FRAG_TOP, FRAG_FIELD, FRAG_HEADER, FRAG_DECOY].flat().map((f) => f[0]))];

const DRV = 'import { C, g } from "./lib.mjs";\nlet s = 0;\n' +
    "for (let i = 0; i < 6000; i++) { const o = new C(i & 1023); s += o.y | 0; }\n" +
    "for (let i = 0; i < 1000; i++) { s += g(i & 1023) | 0; }\n" +
    'if (s === -1) process.stdout.write("x\\n");\n';

// gen(seed) -> { lib, drv, truthJson, truth }. seed is coerced as gen.mjs does (Number(argv) >>> 0, 0 -> 1).
export function gen(seedIn) {
    const seed = Number(seedIn) >>> 0;
    let st = seed || 1;
    const rnd = () => { // mulberry32
        st = (st + 0x6D2B79F5) >>> 0;
        let t = st;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const frags = [];
    const stmts = (n, base) => {
        const a = [];
        for (let k = 0; k < n; k++) {
            const f = pick(FRAG_TOP);
            frags.push(f[0]);
            a.push(f[1](base + k));
        }
        return a;
    };
    const preN = Math.floor(rnd() * 5), postN = Math.floor(rnd() * 4);
    const pre = stmts(preN, 0);
    const nf = 1 + Math.floor(rnd() * 3);
    const fl = [];
    for (let k = 0; k < nf; k++) { const f = pick(FRAG_FIELD); frags.push(f[0]); fl.push(f[1]()); }
    const hdr = pick(FRAG_HEADER);
    frags.push(hdr[0]);
    const hasCtor = rnd() < 0.7;
    let body = "\n  " + fl.join("\n  ") + "\n";
    const probe = hdr[1]("");
    if (hasCtor) body += probe.ext ? "  constructor(v) { super(); this.y = v | 0; }\n" : "  constructor(v) { this.y = v | 0; }\n";
    const h = hdr[1](body);
    const post = stmts(postN, 100);
    const dec = pick(FRAG_DECOY);
    frags.push(dec[0]);
    const sep = () => (rnd() < 0.15 ? LS : "\n");
    let src = "";
    for (const s of pre) src += s + sep();
    src += h.pre;
    const cs = src.length;
    src += h.text;
    const ce = src.length - 1;
    src += h.post + "\n";
    for (const s of post) src += s + sep();
    src += dec[1]() + "\n";
    if (src[cs] !== "c" || src[ce] !== "}") throw new Error("gen: offset self-check failed (seed " + seed + ")");
    const truth = { seed, cs, ce, decoy: dec[0], decoyNamedC: dec[2], frags };
    return { lib: src, drv: DRV, truthJson: JSON.stringify(truth) + "\n", truth };
}

// classify(line, rc, kind, want): the prototype's first stdout line + exit code against the truth kind.
export function classify(line, rc, kind, want) {
    if (kind !== "ONE" && kind !== "MUST-REFUSE") return "ERR";
    if (rc === null || rc === undefined || String(rc) === "2" || line === "") return "ERR";
    if (line.startsWith("AMBIGUOUS ")) return kind === "ONE" ? "REFUSED" : "REFUSED-OK";
    if (line.startsWith("ONE ")) return kind === "ONE" && line === want ? "OK_ONE" : "WRONG";
    return "ERR";
}

// judgeLog(truth, logLatin1, nodeRc, protoRc, protoLine) -> { cls, kind, nloc, sid, ctlS, ctlA }.
// logLatin1 = the V8 log read as latin1 (null / undefined = no log); protoLine = the prototype's first stdout line
// (only its first line is used). Truth (V8 oracle): every code-creation JS location named `C` in the one script
// whose URL ends in /lib.mjs, with the span of the first csi row for that address within 400 lines; all spans
// inside [cs, ce + 1] -> ONE, any outside -> MUST-REFUSE. Controls: shift = "ONE <sid>:<cs>-<ce+1>" on a truth-ONE
// cell, always = "ONE <sid>:<cs>-<ce>" on a MUST-REFUSE cell; both must classify WRONG.
export function judgeLog(truth, logLatin1, nodeRc, protoRc, protoLine) {
    const line = String(protoLine ?? "").split("\n")[0];
    const voidRow = (cls, nloc, sid) => ({ cls, kind: "-", nloc, sid, ctlS: "-", ctlA: "-" });
    if (String(nodeRc) !== "0" || logLatin1 === null || logLatin1 === undefined) return voidRow("VOID-NODE", 0, null);
    const lines = String(logLatin1).split("\n");
    let sid = null, nsid = 0;
    for (const l of lines) {
        if (l.startsWith("script-source,")) {
            const p = l.split(",");
            if (/\/lib\.mjs$/.test(p[2])) { nsid++; sid = p[1]; }
        }
    }
    if (nsid !== 1) return voidRow("VOID-SID", 0, null);
    const spans = new Map(); // "L:C" -> [start, end]
    for (let k = 0; k < lines.length; k++) {
        const l = lines[k];
        if (!l.startsWith("code-creation,JS,")) continue;
        const p = l.split(",");
        const m = /^C (file:\/\/\/.*\/lib\.mjs):(\d+):(\d+)$/.exec(p[6] || "");
        if (!m) continue;
        const addr = p[4];
        for (let j = k + 1; j < Math.min(lines.length, k + 400); j++) {
            if (lines[j].startsWith("code-source-info," + addr + ",")) {
                const q = lines[j].split(",");
                if (q[2] === sid) spans.set(m[2] + ":" + m[3], [Number(q[3]), Number(q[4])]);
                break;
            }
        }
    }
    const nloc = spans.size;
    if (nloc < 2) return voidRow("VOID-NLOC", nloc, sid);
    let outside = 0;
    for (const [s, e] of spans.values()) if (!(s <= e) || s < truth.cs || e > truth.ce + 1) outside++; // csi end is exclusive; a NaN span counts as outside
    const want = `ONE ${sid}:${truth.cs}-${truth.ce}`;
    const kind = outside ? "MUST-REFUSE" : "ONE";
    const cls = classify(line, protoRc, kind, want);
    const ctlS = kind === "ONE" ? classify(`ONE ${sid}:${truth.cs}-${truth.ce + 1}`, "0", kind, want) : "-";
    const ctlA = kind === "MUST-REFUSE" ? classify(want, "0", kind, want) : "-";
    return { cls, kind, nloc, sid, ctlS, ctlA };
}

// coverage(seeds) -> { seeds: {id: number of seeds holding it}, occ: {id: total uses}, min, minId, privTwice: [seed] }.
// Every FRAG_IDS id is present (0 when unused); min / minId are over the per-seed counts, first id in table order.
export function coverage(seeds) {
    const bySeed = Object.fromEntries(FRAG_IDS.map((id) => [id, 0]));
    const occ = Object.fromEntries(FRAG_IDS.map((id) => [id, 0]));
    const privTwice = [];
    for (const s of seeds) {
        const frags = gen(s).truth.frags;
        let priv = 0;
        for (const id of frags) { occ[id]++; if (id === "f-priv") priv++; }
        for (const id of new Set(frags)) bySeed[id]++;
        if (priv > 1) privTwice.push(s);
    }
    let min = Infinity, minId = null;
    for (const id of FRAG_IDS) if (bySeed[id] < min) { min = bySeed[id]; minId = id; }
    return { seeds: bySeed, occ, min, minId, privTwice };
}

// parityOf(pinCls, { status, stdout }) -> { verdict: "MATCH" | "MISMATCH", why }. The shipped root's tuple against the
// prototype pin: OK_ONE (or ONE) -> rc 0, no `(class-window: ` text, first ^VERDICT line exactly `VERDICT SAME`;
// REFUSED / REFUSED-OK (or AMBIGUOUS) -> rc 2, a `(class-window: <class>:` refusal, first ^VERDICT line exactly
// `VERDICT NO-VERDICT`. Any other pin, a null status (signal) or a missing VERDICT line -> MISMATCH (fail closed).
export function parityOf(pinCls, res) {
    const no = (why) => ({ verdict: "MISMATCH", why });
    const pin = pinCls === "OK_ONE" || pinCls === "ONE" ? "ONE"
        : pinCls === "REFUSED" || pinCls === "REFUSED-OK" || pinCls === "AMBIGUOUS" ? "AMBIGUOUS" : null;
    if (pin === null) return no(`unknown pin ${String(pinCls)}`);
    if (res === null || typeof res !== "object") return no("no result");
    const out = String(res.stdout ?? "");
    const vm = /^VERDICT.*$/m.exec(out);
    const v = vm ? vm[0] : "-";
    const cw = /\(class-window: [a-z0-9-]+:/.test(out);
    if (pin === "ONE") {
        if (res.status !== 0) return no(`pin ONE: rc ${res.status}, want 0`);
        if (out.includes("(class-window: ")) return no("pin ONE: stdout names a class-window refusal");
        if (v !== "VERDICT SAME") return no(`pin ONE: first VERDICT line ${v}, want VERDICT SAME`);
    } else {
        if (res.status !== 2) return no(`pin AMBIGUOUS: rc ${res.status}, want 2`);
        if (!cw) return no("pin AMBIGUOUS: no (class-window: <class>: refusal on stdout");
        if (v !== "VERDICT NO-VERDICT") return no(`pin AMBIGUOUS: first VERDICT line ${v}, want VERDICT NO-VERDICT`);
    }
    return { verdict: "MATCH", why: "" };
}
