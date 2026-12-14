// test/fd-kind.mjs -- what is fd <n>? The POSIX sh text the fake nodes and PATH shims use instead of one `[ -p /dev/fd/<n> ]`.
// Holds no tests; its rows are in test/import-audit-namekill.test.mjs (FD rows).
// macOS: while another process on the host stats the SAME /dev/fd number, stat(2) of /dev/fd/<n> (also /dev/stdin, /dev/stdout)
// can fail with EBADF on an open fd, or return both processes' file types OR'd together (a FIFO, 01, beside a regular file, 10,
// reads 11, which is neither). So a single `[ -p ]` can read a FIFO as "not a pipe" (LEDGER #250; probes of 2026-12-14, macOS 27.2.1 arm64).
// In every reading of those probes (APFS, /dev/null, pipe, socket) the own type bits were in the answer; given that, some answers
// cannot be wrong: `-p` (01), `-c` (02), `-d` (04) and `-f` (10) are one bit each and are taken at once. `-S` (14 = 10 | 04 too) and
// `-b` (06 = 02 | 04 too) need 50 readings. Anything else is read again, at most 1000 times (the longest run of EBADF in those
// probes: 57; the sh loop needed at most 7 readings).
//   fdKindSh(fd, o) -> lines that set fk_k: pipe | file | chr | dir | other (a socket or a block device) | closed | unread.
//     `unread` = 1000 readings, no answer: a caller must log it by that name, never treat it as "not a pipe".
//     (`3>&<fd>` and not `<&0`: bash takes a copy of an fd onto itself as a no-op, also when it is closed.)
//   o.ind: indent; o.path: the path to read, replaced only by the must-fail controls.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

export function fdKindSh(fd, o = {}) {
    if (fd !== 0 && fd !== 1) throw new TypeError(`fdKindSh: fd ${fd}, want 0 or 1`);
    const { ind = '', path = `/dev/fd/${fd}` } = o;
    return ['fk_k=; fk_i=0; fk_s=0', 'while [ -z "$fk_k" ] && [ "$fk_i" -lt 1000 ]; do', '  fk_i=$((fk_i + 1))',
        `  if [ -p ${path} ]; then fk_k=pipe`, `  elif [ -f ${path} ]; then fk_k=file`, `  elif [ -c ${path} ]; then fk_k=chr`,
        `  elif [ -d ${path} ]; then fk_k=dir`,
        `  elif [ -S ${path} ] || [ -b ${path} ]; then fk_s=$((fk_s + 1)); [ "$fk_s" -lt 50 ] || fk_k=other; fi`, 'done',
        `[ -n "$fk_k" ] || ( : 3>&${fd} ) 2>/dev/null || fk_k=closed`,
        '[ -n "$fk_k" ] || fk_k=unread'].map((l) => ind + l);
}

// The stdin gate of the import-audit PATH `cat` shims (namekill, b7stall, cli: they act only on a drain cat, whose stdin is a FIFO).
//   fd0GateSh(ind, ledgerVar, o) -> fdKindSh(0) plus one line: a shim that got no answer appends `<pid> unread` to "$<ledgerVar>.fd0",
//     then runs as a plain cat. The caller acts when fk_k is `pipe`. o.fd0: the path to read (controls only).
//   fd0Check(ledger) throws `FD0-UNREAD: ...` when such a line is there, so a row fails by that name, not by a missing ledger line.
export function fd0GateSh(ind, ledgerVar, o = {}) {
    return [...fdKindSh(0, { ind, path: o.fd0 }),
        `${ind}[ "$fk_k" != unread ] || printf '%s unread\\n' "$$" >> "$${ledgerVar}.fd0"`];
}
export function fd0Check(ledger) {
    const f = `${ledger}.fd0`;
    const bad = existsSync(f) ? readFileSync(f, 'latin1').split('\n').filter((l) => l !== '') : [];
    assert.deepEqual(bad, [], `FD0-UNREAD: ${bad.length} cat shim(s) could not tell whether their stdin is a FIFO [${bad.join(' | ')}]`);
}
