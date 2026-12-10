#!/usr/bin/env python3
# r-fh2c capture classifier (successor of fh2/probes/coarse.py; INTAKE fh2c sections 3-5). Stdlib only, python3 -I.
# Record-identity counters only; never matches a record to a trace line by its printed size (fh2 INTAKE A4).
#   ovPQ = LONGEST suffix / prefix match of P vs Q (ruled Q-FH2B-OVPQ (a): never under-counts, an H1 is never hidden)
#   wQR  = DISTINCT match of Q vs R (ruled Q-FH2B-TIE (a)): C empty -> 0; C = {k} and no key of Q[-k:] elsewhere in
#          Q[:-k] or R[k:] -> k; anything else -> NV (the run reads TIE when count != g, never CLEAN or H2)
# Usage:
#   coarse.py self-test                 synthetic rows (tie rows S-a..S-f under 4 rules + classifier rows)
#   coarse.py arm <arm dir>             per-cell, per-tee-label summary of one capture arm
#   coarse.py intake [--dry] <out dir>  the INTAKE read of one leg (one node): exit 0 READABLE (both tee labels),
#                                       1 NO-VERDICT, 2 usage. Findings (H1 / H2 / LOSS ...) never set the exit.
import collections, json, os, re, sys

GCTEST = re.compile(r'^\[[0-9]+:0x')  # the tool's GC_AWK line test
TRACED = ('Scavenge', 'MinorMarkSweep', 'MarkSweepCompact')
MARK = '@@LITE-MARK gcn'

# ---- pinned plan of the real capture (INTAKE section 2); any other plan is NO-VERDICT outside --dry
PLAN = {'ctl_n': 20, 'nat_n': 2100, 'nat_floor': 2000, 'xmax': 30000, 'xstep': 1000, 'rpx': 20}
SELFTEST_ROWS = 31  # pinned: the self-test's own row count (INTAKE 5.1); the intake read checks the log line


def read_count(path):
    try:
        s = open(path, 'rb').read().decode('ascii', 'replace')
    except OSError:
        return None
    m = re.fullmatch(r'([0-9]+)\n', s)
    return int(m.group(1)) if m else None


def parse_raw(text):
    # -> (list of GC line texts before the FIRST marker, list after it, marker seen)
    pre, post, seen = [], [], False
    for ln in text.split('\n'):
        if ln == MARK and not seen:
            seen = True
            continue
        if GCTEST.match(ln):
            (post if seen else pre).append(ln)
    return pre, post, seen


def cands(x, y):
    return [k for k in range(1, min(len(x), len(y)) + 1) if x[len(x) - k:] == y[:k]]


def rule(name, x, y):
    c = cands(x, y)
    if name == 'LONGEST':
        return max(c) if c else 0
    if name == 'SMALLEST':
        return min(c) if c else 0
    if not c:
        return 0
    if len(c) >= 2:
        return 'NV'
    k = c[0]
    if name == 'UNIQUE':
        return k
    if name == 'DISTINCT':
        blk = set(x[len(x) - k:])
        if blk & set(x[:len(x) - k]) or blk & set(y[k:]):
            return 'NV'
        return k
    raise ValueError(name)


def tr(xs):
    return sum(1 for x in xs if x[0] in TRACED)


def classify(text, count, led, ref=None):
    # text = the tee copy (what the shipped judge reads); ref = node's own run.out (None: no TEE-DIFF check)
    r = {'teediff': None if ref is None else int(text != ref)}
    pre, post, seen = parse_raw(text)
    if not seen or count is None or led is None:
        r['cls'] = 'BAD'
        return r
    try:
        P, Q, R = ([tuple(x) for x in led[s]] for s in 'PQR')
    except (KeyError, TypeError):
        r['cls'] = 'BAD'
        return r
    g, a = len(pre), len(post)
    r.update(g=g, a=a, count=count, dupa=int(bool(set(post) & set(pre))))
    # tail records (Q-FH2C-INJKEY (a), INTAKE A4): the injected GC is P's last (H0) / R's last (AC) MarkSweepCompact
    r.update(pTail=P[-1][0] if P else None, pTailInQ=int(bool(P) and P[-1] in Q), rTail=R[-1][0] if R else None)
    if count != tr(P) + tr(Q):
        r['cls'] = 'VOID'
        return r
    ov = rule('LONGEST', P, Q)
    wd = rule('DISTINCT', Q, R)
    cqr, cpq = cands(Q, R), cands(P, Q)
    r.update(ovPQ=tr(P[len(P) - ov:]) if ov else 0, cQR=len(cqr), cPQ=len(cpq), xb1=int(len(cqr) == 1),
             wQR='NV' if wd == 'NV' else (tr(Q[len(Q) - wd:]) if wd else 0),
             rOnly=None if wd == 'NV' else tr(R[wd:]))
    k = count - g
    r['k'] = k
    if k == 0:
        c = 'CLEAN'
    elif k < 0:
        c = 'LOW'
    elif r['ovPQ'] >= 1:
        c = 'H1+AC' if a >= 1 else 'H1'
    elif r['wQR'] == 'NV':
        c = 'TIE'
    elif r['wQR'] >= k and a >= k:
        c = 'H2'
    elif r['wQR'] == 0:
        c = 'LOSS+REPLAY' if a >= 1 else 'LOSS'
    else:
        c = 'MIXED'
    r['cls'] = c
    return r


# ------------------------------------------------------------------------------------------------- self-test
def _line(i, t='Scavenge'):
    return f'[1:0x1]   {10 + i} ms: {t} {i}.0 ({i}.5) -> {i}.1 ({i}.5) MB, pooled: 0.0 MB, 0.1 / 0.0 ms ({i})'


def _raw(npre, npost, post_dup=False):
    pre = [_line(i) for i in range(npre)]
    post = [pre[-1]] if post_dup else [_line(100 + i) for i in range(npost)]
    return '\n'.join(['@@LITE-MARK start'] + pre + [MARK] + post) + '\n'


def _fake(text):
    # independent python twin of faketee.sh: drop the last GC line before the marker, insert a copy of the GC line
    # before it right after the marker (the CI b100 shape: 7th fence line lost, 6th replayed after gcn)
    ls = text.split('\n')
    m = ls.index(MARK)
    gi = [i for i in range(m) if GCTEST.match(ls[i])]
    if len(gi) < 2:
        return text
    j, i = gi[-1], gi[-2]
    out = ls[:j] + ls[j + 1:m] + [MARK, ls[i]] + ls[m + 1:]
    return '\n'.join(out)


def selftest():
    S = lambda n: ('Scavenge', n, n + 1, n + 2, n + 3)
    a_, b_, c_, y_, z_ = S(10), S(20), S(30), S(40), S(50)
    X = ('Scavenge', 8327968, 7353144, 10534912, 10534912)       # fh2 r3-led-2682 run 1 fence key
    M = ('MarkSweepCompact', 9000000, 7000000, 10534912, 10534912)  # an H2-inj-like key
    head = [a_, b_, c_]
    rows, bad = 0, 0

    def check(name, got, want):
        nonlocal rows, bad
        rows += 1
        ok = got == want
        bad += not ok
        print(f'{"ok  " if ok else "FAIL"} {name}: got {got}' + ('' if ok else f' want {want}'))

    # T: tie rows S-a..S-f (PROPOSAL-fh2-sandwich 10.1), outcome per rule; LONGEST must be red on S-a, S-b, S-d
    cases = [('S-a', 0, head + [X, X], [X, X, y_]), ('S-b', 1, head + [X, X], [X, X]),
             ('S-c', 2, head + [z_, X, X], [X, X, y_]), ('S-d', 0, head + [X, X], [X, y_]),
             ('S-e', 1, head + [X, X, M], [M, y_]), ('S-f', 1, head + [X, X, X], [X, y_])]
    exp = {'LONGEST': 'OVER OVER OK OVER OK OK', 'SMALLEST': 'OVER OK UNDER OVER OK OK',
           'UNIQUE': 'NV NV NV OVER OK OK', 'DISTINCT': 'NV NV NV NV OK NV'}
    for rn in ('LONGEST', 'SMALLEST', 'UNIQUE', 'DISTINCT'):
        got = []
        for _, w, q, rr in cases:
            k = rule(rn, q, rr)
            got.append('NV' if k == 'NV' else ('OK' if k == w else ('OVER' if k > w else 'UNDER')))
        check(f'T-{rn}', ' '.join(got), exp[rn])

    def led(P, Q, R):
        return {'P': [list(x) for x in P], 'Q': [list(x) for x in Q], 'R': [list(x) for x in R]}

    def cls(name, text, count, L, want, ref=None, **flags):
        r = classify(text, count, L, ref)
        got = (r['cls'],) + tuple(r.get(f) for f in flags)
        check(name, got, (want,) + tuple(flags.values()))
        return r

    # K: classifier rows (INTAKE 3.1 order: BAD, VOID, CLEAN, LOW, H1, TIE, H2, LOSS, MIXED)
    cls('K-BAD-nomark', '\n'.join(_line(i) for i in range(3)) + '\n', 3, led([a_, b_], [c_], []), 'BAD')
    cls('K-BAD-nocount', _raw(3, 0), None, led([a_, b_], [c_], []), 'BAD')
    cls('K-BAD-noledger', _raw(3, 0), 3, None, 'BAD')
    cls('K-BAD-ledger-shape', _raw(3, 0), 3, {'P': []}, 'BAD')
    cls('K-VOID', _raw(3, 0), 4, led([a_, b_], [c_], []), 'VOID')
    cls('K-CLEAN', _raw(3, 0), 3, led([a_, b_], [c_], []), 'CLEAN', k=0)
    cls('K-CLEAN-untraced', _raw(3, 0), 3, led([a_, ('IncrementalMarking', 1, 2, 3, 4), b_], [c_], []), 'CLEAN')
    cls('K-AC-rOnly', _raw(3, 1), 3, led([a_, b_], [c_], [y_]), 'CLEAN', rOnly=1, a=1)
    cls('K-LOW', _raw(4, 0), 3, led([a_, b_], [c_], []), 'LOW', k=-1)
    cls('K-H1', _raw(3, 0), 4, led([a_, b_], [b_, c_], []), 'H1', ovPQ=1, k=1)
    cls('K-H1+AC', _raw(3, 1), 4, led([a_, b_], [b_, c_], [y_]), 'H1+AC', ovPQ=1, a=1)
    # ovPQ keeps LONGEST: a P / Q tie reads the longer overlap (never under), so the H1 is never hidden
    cls('K-H1-tie-longest', _raw(5, 0), 6, led([a_, X, X], [X, X, c_], []), 'H1', ovPQ=2, k=1)
    # H1 is read before TIE (INTAKE 3.1): a Q / R tie in an H1 run stays H1
    cls('K-H1-before-TIE', _raw(4, 0), 5, led([a_, b_], [b_, X, X], [X, X, y_]), 'H1', wQR='NV', k=1)
    cls('K-TIE-Sa', _raw(4, 1), 5, led([], head + [X, X], [X, X, y_]), 'TIE', wQR='NV', cQR=2, k=1)
    cls('K-TIE-Sf', _raw(5, 1), 6, led([], head + [X, X, X], [X, y_]), 'TIE', wQR='NV', xb1=1, k=1)
    cls('K-H2', _raw(3, 1), 4, led([a_, b_], [c_, M], [M, y_]), 'H2', wQR=1, k=1, xb1=1)
    cls('K-H2-needs-a', _raw(3, 0), 4, led([a_, b_], [c_, M], [M, y_]), 'MIXED', wQR=1)
    cls('K-LOSS', _raw(2, 0), 3, led([a_, b_], [c_], []), 'LOSS', wQR=0, k=1)
    cls('K-LOSS+REPLAY', _raw(2, 1, post_dup=True), 3, led([a_, b_], [c_], []), 'LOSS+REPLAY', dupa=1)
    cls('K-MIXED', _raw(2, 1), 4, led([a_, b_], [c_, M], [M, y_]), 'MIXED', wQR=1, k=2)
    cls('K-TIE-Rrep', _raw(3, 1), 4, led([a_, b_], [c_, M], [M, y_, M]), 'TIE', wQR='NV', xb1=1, k=1)
    cls('K-MIXED-a-lt-k', _raw(3, 1), 5, led([a_, b_], [c_, z_, M], [z_, M, y_]), 'MIXED', wQR=2, k=2)
    cls('K-MIXED-wQR-lt-k', _raw(2, 2), 4, led([a_, b_], [c_, M], [M, y_]), 'MIXED', wQR=1, k=2)
    t = _raw(4, 0)
    cls('K-TEEDIFF-0', t, 4, led([a_, b_], [c_, z_], []), 'CLEAN', ref=t, teediff=0)
    f = _fake(t)
    cls('K-TEEDIFF-fake', f, 4, led([a_, b_], [c_, z_], []), 'LOSS+REPLAY', ref=t, teediff=1, dupa=1, k=1)
    check('K-fake-noop-short', _fake(_raw(1, 0)) == _raw(1, 0), True)
    # the first marker only: a second marker text after gcn is not a marker
    cls('K-first-mark', _raw(3, 0) + MARK + '\n' + _line(200) + '\n', 3, led([a_, b_], [c_], [y_]), 'CLEAN', a=1)
    if rows != SELFTEST_ROWS:
        print(f'FAIL row count {rows} != pinned {SELFTEST_ROWS}')
        bad += 1
    if bad:
        print(f'coarse self-test: {bad} of {rows} rows FAILED')
        return 1
    print(f'coarse self-test: {rows} rows ok')
    return 0


# ------------------------------------------------------------------------------------------------- arm reading
def read_plan(cdir):
    p = {}
    try:
        for ln in open(os.path.join(cdir, 'plan.txt')):
            if '=' in ln:
                k, v = ln.rstrip('\n').split('=', 1)
                p[k] = v
    except OSError:
        return None
    return p


def read_rows(cdir):
    # rows.txt: <id> <x> <node rc> <label>:<tee rc>:<tr rc>:<awk rc>:<cmp rc> ...
    out = []
    try:
        lines = open(os.path.join(cdir, 'rows.txt')).read().split('\n')
    except OSError:
        return None
    for ln in lines:
        f = ln.split()
        if not f:
            continue
        row = {'id': f[0], 'x': f[1], 'nrc': f[2], 'labels': {}}
        for t in f[3:]:
            p = t.split(':')
            if len(p) == 5:
                row['labels'][p[0]] = p[1:]
        out.append(row)
    return out


def run_cell(cdir, label):
    rows = read_rows(cdir)
    if rows is None:
        return None
    res = []
    for row in rows:
        i = row['id']
        try:
            ref = open(os.path.join(cdir, 'run.' + i), 'rb').read().decode('latin-1')
        except OSError:
            ref = None
        lp = os.path.join(cdir, 'led.' + i)
        led = None
        try:
            if os.path.getsize(lp):
                led = json.load(open(lp))
        except (OSError, ValueError):
            led = None
        cnt = read_count(os.path.join(cdir, 'cnt.' + i))
        node = classify(ref, cnt, led) if ref is not None else {'cls': 'BAD'}
        st = row['labels'].get(label)
        try:
            text = open(os.path.join(cdir, f'raw.{label}.{i}'), 'rb').read().decode('latin-1')
        except OSError:
            text = None
        if text is None or st is None:
            r = {'cls': 'BAD', 'why': 'no tee copy'}
        else:
            r = classify(text, cnt, led, ref)
            if st[:3] != ['0', '0', '0']:
                r['cls'], r['why'] = 'BAD', 'reader exit ' + ':'.join(st[:3])
            elif st[3] not in ('0', '1') or (ref is not None and int(st[3]) != r['teediff']):
                r['cls'], r['why'] = 'BAD', 'cmp ' + st[3]
        if row['nrc'] != '0':
            r['cls'], r['why'] = 'BAD', 'node rc ' + row['nrc']
        r['node'] = node
        r['id'], r['x'], r['nrc'] = i, row['x'], row['nrc']
        res.append(r)
    return res


def cell_summary(res):
    c = collections.Counter(r['cls'] for r in res)
    fl = collections.Counter()
    for r in res:
        for f in ('ovPQ', 'rOnly', 'a', 'dupa', 'teediff', 'xb1'):
            if isinstance(r.get(f), int) and r.get(f) >= 1:
                fl[f + '>=1'] += 1
        if isinstance(r.get('wQR'), int) and r['wQR'] >= 1:
            fl['wQR>=1'] += 1
        if r.get('cQR', 0) >= 2:
            fl['|C(Q,R)|>=2'] += 1
        if r.get('cPQ', 0) >= 2:
            fl['|C(P,Q)|>=2'] += 1
        if r.get('wQR') == 'NV':
            fl['DISTINCT-NV'] += 1
        if r['node'].get('cls') != r['cls']:
            fl['node-cls!=tee-cls'] += 1
    return c, fl


def arm_cmd(adir):
    for cell in sorted(os.listdir(adir)):
        cdir = os.path.join(adir, cell)
        if not os.path.isdir(cdir):
            continue
        plan = read_plan(cdir) or {}
        for label in (plan.get('labels') or '').split(','):
            if not label:
                continue
            res = run_cell(cdir, label)
            if res is None:
                print(f'{cell} [{label}]: no rows.txt')
                continue
            c, fl = cell_summary(res)
            print(f'{cell} [{label}]: N={len(res)} {dict(sorted(c.items()))} flags {dict(sorted(fl.items()))}')
            odd = [r for r in res if r['cls'] not in ('CLEAN',)]
            for r in odd[:5]:
                print('    e.g. ' + json.dumps({k: v for k, v in r.items() if k != 'node'}, sort_keys=True))
    return 0


# ------------------------------------------------------------------------------------------------- intake read
CONTROL_WANT = {
    # cell: (predicate on a valid run, text); a valid run = not BAD (INTAKE 4.2)
    'H1': (lambda r: r['cls'] in ('H1', 'H1+AC') and r['k'] == 1 and r['ovPQ'] >= 1, 'H1 / H1+AC, k 1, ovPQ >= 1'),
    'H2': (lambda r: r['cls'] == 'H2' and r['k'] == 1 and r['wQR'] == 1 and r['a'] >= 1, 'H2, k 1, wQR 1, a >= 1'),
    # AC / H0 also check the injected record itself (Q-FH2C-INJKEY (a), INTAKE A4): natural data must not pass them
    'AC': (lambda r: r['cls'] == 'CLEAN' and isinstance(r['rOnly'], int) and r['rOnly'] >= 1
           and r['rTail'] == 'MarkSweepCompact', 'CLEAN, rOnly >= 1, R tail MarkSweepCompact'),
    'H0': (lambda r: r['cls'] == 'CLEAN' and r['ovPQ'] == 0 and r['wQR'] == 0
           and r['pTail'] == 'MarkSweepCompact' and r['pTailInQ'] == 0,
           'CLEAN, ovPQ 0, wQR 0, P tail MarkSweepCompact not in Q'),
}


def rcfile(out, name):
    try:
        return open(os.path.join(out, name + '.rc')).readline().strip()
    except OSError:
        return 'missing'


def lastline(out, name):
    try:
        ls = open(os.path.join(out, name + '.log'), 'rb').read().decode('latin-1').rstrip('\n').split('\n')
        return ls[-1]
    except OSError:
        return 'missing'


def kv(path):
    d = {}
    try:
        for ln in open(path):
            if '=' in ln:
                k, v = ln.rstrip('\n').split('=', 1)
                d[k] = v
    except OSError:
        pass
    return d


def intake_cmd(out, dry):
    tag = 'DRY RUN (not a capture verdict): ' if dry else ''
    say = lambda s: print(tag + s)
    tees = kv(os.path.join(out, 'tees.txt'))
    want_n = {k: v for k, v in PLAN.items()}
    readable = {}
    reasons = collections.defaultdict(list)
    # 4.1 self-test
    st_rc, st_last = rcfile(out, 'selftest'), lastline(out, 'selftest')
    st_ok = st_rc == '0' and st_last == f'coarse self-test: {SELFTEST_ROWS} rows ok'
    say(f'self-test: {"PASS" if st_ok else "FAIL"} (exit {st_rc}, last line [{st_last}])')
    labels = ('U', 'G')
    for L in labels:
        if not st_ok:
            reasons[L].append('self-test')
        tid = tees.get(f'TEE_{L}_ID', 'missing')
        need = {'U': 'uutils coreutils', 'G': 'GNU coreutils'}[L]
        if tees.get(f'TEE_{L}', 'ABSENT') == 'ABSENT':
            reasons[L].append(f'tee {L} ABSENT')
        elif need not in tid:
            if dry:
                say(f'tee {L}: identity [{tid}] lacks [{need}] (ignored: --dry)')
            else:
                reasons[L].append(f'tee {L} identity [{tid}] lacks [{need}]')
    # 4.2 controls
    ctl_rc = rcfile(out, 'controls')
    cdir0 = os.path.join(out, 'controls')
    if ctl_rc != '0':
        for L in labels:
            reasons[L].append(f'controls arm exit [{ctl_rc}]')
    for cell, (pred, text) in CONTROL_WANT.items():
        cdir = os.path.join(cdir0, cell)
        plan = read_plan(cdir) or {}
        n = int(plan.get('n', '-1'))
        for L in labels:
            res = run_cell(cdir, L) or []
            valid = [r for r in res if r['cls'] != 'BAD']
            hit = [r for r in valid if pred(r)]
            need_n = n if dry else want_n['ctl_n']
            ok = (n == need_n and len(res) == n and len(valid) >= n - 2 and len(valid) >= 1 and len(hit) == len(valid)
                  and (plan.get('mode'), plan.get('driver'), plan.get('pin'), plan.get('labels')) == (cell, 'driver-f64.js', '1', 'U,G'))
            say(f'control {cell} [{L}]: {"PASS" if ok else "FAIL"} planned {n} rows {len(res)} valid {len(valid)} '
                f'matching {len(hit)} (want every valid run: {text}; valid >= planned - 2; planned {need_n})')
            if not ok:
                reasons[L].append(f'control {cell}')
    # tee-fake control (tee-agnostic: label F)
    cdir = os.path.join(cdir0, 'teefake')
    plan = read_plan(cdir) or {}
    n = int(plan.get('n', '-1'))
    res = run_cell(cdir, 'F') or []
    elig = [r for r in res if r['cls'] != 'BAD' and r['node'].get('cls') == 'CLEAN' and r['node'].get('g', 0) >= 2
            and r['node'].get('ovPQ') == 0 and r['node'].get('wQR') == 0]
    hit = [r for r in elig if r.get('teediff') == 1 and r['cls'] == 'LOSS+REPLAY' and r.get('dupa') == 1
           and r.get('k') == 1]
    need_n = n if dry else want_n['ctl_n']
    ok = (n == need_n and len(res) == n and len(elig) >= n - 2 and len(elig) >= 1 and len(hit) == len(elig)
          and (plan.get('mode'), plan.get('driver'), plan.get('pin'), plan.get('labels')) == ('led', 'driver-f64.js', '1', 'U,F'))
    say(f'control TEEFAKE [F]: {"PASS" if ok else "FAIL"} planned {n} rows {len(res)} eligible {len(elig)} matching '
        f'{len(hit)} (want every eligible run: TEE-DIFF 1, LOSS+REPLAY, k 1, dupa 1)')
    if not ok:
        for L in labels:
            reasons[L].append('control TEEFAKE')
    # 4.3 natural arms
    nat = {}
    for arm in ('f64', 'lit', 'sweep'):
        a_rc = rcfile(out, arm)
        cdir = os.path.join(out, arm, arm)
        plan = read_plan(cdir) or {}
        if arm == 'sweep':
            xs = plan.get('xmax'), plan.get('xstep'), plan.get('rpx')
            try:
                planned = (int(xs[0]) // int(xs[1]) + 1) * int(xs[2])
            except (TypeError, ValueError, ZeroDivisionError):
                planned = -1
            plan_ok = dry or (int(plan.get('xmax', -1)) == want_n['xmax'] and int(plan.get('xstep', -1)) == want_n['xstep']
                              and int(plan.get('rpx', -1)) == want_n['rpx'])
            floor = 0
        else:
            planned = int(plan.get('n', '-1'))
            plan_ok = dry or planned == want_n['nat_n']
            floor = 1 if dry else want_n['nat_floor']
        plan_ok = plan_ok and (plan.get('mode'), plan.get('driver'), plan.get('pin'), plan.get('labels')) == {'f64': ('led', 'driver-f64.js', '1', 'U,G'), 'lit': ('led', 'driver-lit.js', '0', 'U,G'), 'sweep': ('led', 'driver-f64x.js', '1', 'U,G')}[arm]
        for L in labels:
            res = run_cell(cdir, L) or []
            bv = sum(1 for r in res if r['cls'] in ('BAD', 'VOID'))
            valid = len(res) - bv
            ok = (a_rc == '0' and plan_ok and planned > 0 and len(res) == planned and bv * 100 <= planned
                  and valid >= floor)
            say(f'arm {arm} [{L}]: {"COMPLETE" if ok else "INCOMPLETE"} exit {a_rc} planned {planned} rows {len(res)} '
                f'BAD+VOID {bv} (<= 1%) valid {valid} (floor {floor}) plan-pinned {plan_ok}')
            if not ok:
                reasons[L].append(f'arm {arm}')
            nat[(arm, L)] = res
    for L in labels:
        readable[L] = not reasons[L]
        say(f'LEG [{L}]: ' + ('READABLE' if readable[L] else 'NO-VERDICT: ' + '; '.join(reasons[L])))
    # 5 readings (printed for every label; a NO-VERDICT label's readings are not evidence)
    for L in labels:
        pre = '' if readable[L] else '(NO-VERDICT label: not evidence) '
        tot = collections.Counter()
        teed, xb1, wq1 = [], 0, 0
        nodeside = collections.Counter()
        # Q-FH2C-NODESIDE (a), INTAKE A4: every natural run is read on its tee copy (when not BAD / VOID) AND on
        # run.out (when node rc 0, tee status ignored). A run counts once per category; its side is 'tee' (tee copy
        # only), 'node' (run.out only: tee copy BAD / VOID or of another class) or 'both'.
        cat = {n: {} for n in ('reopen', 'h1k2', 'tie', 'h2', 'loss', 'mixed')}

        def put(arm, r, side):
            c = r['cls']
            if c in ('H1', 'H1+AC'):
                n = 'reopen' if r['k'] == 1 else 'h1k2'
            else:
                n = {'TIE': 'tie', 'H2': 'h2', 'LOSS': 'loss', 'LOSS+REPLAY': 'loss', 'MIXED': 'mixed'}.get(c)
            if n is None:
                return
            e = cat[n].get((arm, r['id']))
            if e is None:
                cat[n][(arm, r['id'])] = [arm, r['id'], r.get('g'), r.get('a'), r.get('count')] + (
                    [c, r.get('dupa')] if n == 'loss' else []) + [side]
            elif e[-1] != side:
                e[-1] = 'both'

        for arm in ('f64', 'lit', 'sweep'):
            res = nat[(arm, L)]
            c, fl = cell_summary(res)
            say(f'{pre}[{L}] {arm}: {dict(sorted(c.items()))} flags {dict(sorted(fl.items()))}')
            tot.update(c)
            for r in res:
                nd = r['node']
                if r.get('nrc') == '0' and nd.get('cls') not in (None, 'BAD'):
                    nodeside[nd['cls']] += 1
                    if nd['cls'] != 'VOID':
                        put(arm, dict(nd, id=r['id']), 'node')
                if r['cls'] in ('BAD', 'VOID'):
                    continue
                xb1 += r.get('xb1', 0)
                wq1 += int(isinstance(r.get('wQR'), int) and r['wQR'] >= 1)
                if r.get('teediff') == 1:
                    teed.append((arm, r['id'], r['cls'], nd.get('cls')))
                put(arm, r, 'tee')
        reopen, h1k2, tie, h2, loss, mixed = ([tuple(e) for e in cat[n].values()]
                                              for n in ('reopen', 'h1k2', 'tie', 'h2', 'loss', 'mixed'))
        nonly = lambda xs: sum(1 for e in xs if e[-1] == 'node')
        say(f'{pre}[{L}] natural total (tee copy): {dict(sorted(tot.items()))}; node-side (run.out, node rc 0, any '
            f'tee status) classes {dict(sorted(nodeside.items()))}')
        say(f'{pre}[{L}] F-H1 (Q-FH2-H1 (a)): ' + (
            f'REOPEN{" (node-side)" if nonly(reopen) == len(reopen) else ""}: {len(reopen)} run(s) count = g + 1 with '
            f'ovPQ >= 1 ({nonly(reopen)} on run.out only): {reopen[:10]}' if reopen else
            'no reopen trigger (no count = g + 1 run with ovPQ >= 1 on the tee copy or on run.out)')
            + (f'; ALSO {len(h1k2)} H1 run(s) with k >= 2 (outside the ruled trigger): {h1k2[:10]}' if h1k2 else ''))
        say(f'{pre}[{L}] S1 window: H2 {len(h2)} (run.out only {nonly(h2)}) {h2[:10]}; TIE (DISTINCT NV, '
            f'unclassified) {len(tie)} (run.out only {nonly(tie)}) {tie[:10]}; MIXED {len(mixed)} (run.out only '
            f'{nonly(mixed)}) {mixed[:10]}; natural wQR >= 1 (tee copy) {wq1}; |C(Q,R)| = 1 cross-boundary (tee copy) '
            f'{xb1}')
        say(f'{pre}[{L}] H3d: LOSS / LOSS+REPLAY {len(loss)} (run.out only {nonly(loss)}) {loss[:10]}; TEE-DIFF '
            f'(tee copy != run.out) {len(teed)} {teed[:10]}')
        sightings = len(set().union(*(cat[n].keys() for n in cat)))
        if sightings == 0:
            say(f'{pre}[{L}] READING: NOT-SIGHTED (no natural run with k >= 1 on the tee copy or on run.out)')
        else:
            parts = []
            if reopen or h1k2:
                parts.append('H1-PRESENT')
            if h2:
                parts.append('H2-PRESENT')
            if tie:
                parts.append('TIE-PRESENT')
            if loss:
                parts.append('LOSS-PRESENT' + (' (TEE-SIDE)' if any(t[2] in ('LOSS', 'LOSS+REPLAY') and t[3] == 'CLEAN' for t in teed) else ''))
            if mixed:
                parts.append('MIXED-PRESENT')
            say(f'{pre}[{L}] READING: ' + ' + '.join(parts))
    if True:  # sweep teeth (INTAKE 5.6), read on label U
        res = nat[('sweep', 'U')]
        bx = collections.defaultdict(collections.Counter)
        for r in res:
            if 'g' in r and r['cls'] not in ('BAD', 'VOID'):
                bx[r['x']][r['g']] += 1
        modal = {x: c.most_common(1)[0][0] for x, c in bx.items()}
        moved = len(set(modal.values())) >= 2
        say(('' if readable['U'] else '(NO-VERDICT label: not evidence) ') + f'sweep [U]: modal g per X {dict(sorted(modal.items(), key=lambda t: int(t[0])))}; '
            + ('SWEEP-MOVED (the fence phase moved across X)' if moved else 'SWEEP-FLAT (the brink-crossing claim is '
               'NO-VERDICT; its runs still count as natural runs)'))
    allr = all(readable.values())
    say('INTAKE READ: ' + ('READABLE (both tee labels)' if allr else 'NO-VERDICT for ' +
        ', '.join(L for L in labels if not readable[L])))
    return 0 if allr else 1


def main(argv):
    if len(argv) >= 2 and argv[1] == 'self-test':
        return selftest()
    if len(argv) == 3 and argv[1] == 'arm':
        return arm_cmd(argv[2])
    if len(argv) >= 3 and argv[1] == 'intake':
        dry = '--dry' in argv[2:]
        rest = [a for a in argv[2:] if a != '--dry']
        if len(rest) == 1:
            return intake_cmd(rest[0], dry)
    print('usage: coarse.py self-test | arm <arm dir> | intake [--dry] <out dir>')
    return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv))
