"use strict";
// bake-reviewer verdict lines (D19 (3)), its per-criterion evidence lines, and the evidence-only commit
// check (spec 2026-11-12 D8). Pure.
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseVerdict = parseVerdict;
exports.isReviewerAgent = isReviewerAgent;
exports.blankEvidence = blankEvidence;
exports.parseRawDiff = parseRawDiff;
exports.evidenceOnlyCommit = evidenceOnlyCommit;
var specblocks_ts_1 = require("./specblocks.ts");
var LINE = /^[\s`>*_-]*(판정|민감 변경|수용 근거)\s*:\s*(.+?)[\s`*_]*$/;
// A report line that starts with an acceptance criterion ID (`A3`, or `A-3` in a section-format spec),
// with optional list or bold marks and a `:`, `.`, `)`, dash or space after it.
var EVIDENCE = /^[\s>*_`-]*(A-?\d+)(?![\w-])[*_`]*\s*(?:[:.)—–]|-(?=\s))?\s*(\S.*?)[\s`*_]*$/;
function parseVerdict(message) {
    if (!message)
        return null;
    var verdict = null;
    var sensitive = null;
    var evidence = null;
    var lines = [];
    var evidenceById = {};
    // Evidence lines count only under the `## 수용 근거` heading, up to the next heading or verdict line, so a
    // finding that starts with a criterion ID cannot replace them (review 2026-11-12).
    var inEvidence = false;
    for (var _i = 0, _a = message.split('\n'); _i < _a.length; _i++) {
        var raw = _a[_i];
        if (/^\s*#{1,6}\s/.test(raw))
            inEvidence = /^\s*#{1,6}\s*수용 근거\s*$/.test(raw);
        else if (LINE.test(raw))
            inEvidence = false;
        var e = inEvidence ? EVIDENCE.exec(raw) : null;
        if (e)
            evidenceById[e[1]] = e[2];
        var m = LINE.exec(raw);
        if (!m)
            continue;
        lines.push("".concat(m[1], ": ").concat(m[2]));
        if (m[1] === '판정')
            verdict = m[2];
        else if (m[1] === '민감 변경')
            sensitive = m[2];
        else
            evidence = m[2];
    }
    if (verdict === null)
        return null;
    // Only the exact value counts: a copied template line ("Ready to merge | Changes required") is not ready.
    // 수용 근거 (D49): no line or 해당 없음 keeps today's result (direct path, A13). k/n counts only when k == n.
    // Anything else (k < n, k > n, no numbers) is not ready.
    var counts = evidence === null ? null : /^(\d+)\s*\/\s*(\d+)$/.exec(evidence.trim());
    var evidenced = evidence === null || evidence.trim() === '해당 없음' || (counts !== null && Number(counts[1]) === Number(counts[2]));
    return { verdict: verdict, ready: evidenced && /^ready to merge[.!]?$/i.test(verdict.trim()), sensitive: sensitive, lines: lines, evidence: evidenceById };
}
function isReviewerAgent(agentType) {
    // Only bake's own reviewer: a project agent with the same bare name does not count (D19 (3)).
    return agentType === 'bake:bake-reviewer';
}
// ---------- evidence-only commits (spec 2026-11-12 D8) ----------
/**
 * The text with the value of every `- evidence:` field line of an acceptance block emptied (the line stays as
 * `- evidence:`); all other bytes kept. Two versions equal under this are the same spec except for evidence values:
 * adding, removing or moving an evidence line changes the result (review 2026-11-12).
 */
function blankEvidence(text) {
    var spec = (0, specblocks_ts_1.parseSpec)('x', { path: 'x', text: text });
    var blank = new Set();
    for (var _i = 0, _a = spec.blocks; _i < _a.length; _i++) {
        var b = _a[_i];
        if (b.kind === 'A')
            for (var _b = 0, _c = b.fields; _b < _c.length; _b++) {
                var f = _c[_b];
                if (f.name === 'evidence')
                    blank.add(f.line);
            }
    }
    return text.split('\n').map(function (l, i) { return (blank.has(i + 1) ? l.replace(/^(- evidence:).*?(\r?)$/, '$1$2') : l); }).join('\n');
}
/** Records of `git diff --raw -z --no-renames --no-abbrev`. */
function parseRawDiff(raw) {
    var parts = raw.split('\0');
    var out = [];
    for (var i = 0; i + 1 < parts.length; i += 2) {
        var m = /^:(\d{6}) (\d{6}) ([0-9a-f]+) ([0-9a-f]+) ([A-Z])\d*$/.exec(parts[i]);
        if (!m)
            return [];
        out.push({ srcMode: m[1], dstMode: m[2], srcSha: m[3], dstSha: m[4], status: m[5], path: parts[i + 1] });
    }
    return out;
}
/**
 * D8: true only when the commit changes at least one file, every change is a modification of a regular file
 * the layout finds as a spec file (no add, delete, rename, mode or type change), and each file is byte-equal to
 * its parent version once the acceptance blocks' evidence lines are removed from both.
 */
function evidenceOnlyCommit(files, isSpecFile) {
    if (!files.length)
        return false;
    return files.every(function (f) {
        return f.status === 'M' &&
            f.srcMode === '100644' &&
            f.dstMode === '100644' &&
            isSpecFile(f.path) &&
            f.before !== null &&
            f.after !== null &&
            blankEvidence(f.before) === blankEvidence(f.after);
    });
}
