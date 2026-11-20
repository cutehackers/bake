"use strict";
// Correction candidates (D55): the lines hook candidate.record writes and retro triages. Pure.
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PROMPT_SIGNALS = exports.SUMMARY_MAX = exports.TEXT_MAX = void 0;
exports.promptSignal = promptSignal;
exports.skipPrompt = skipPrompt;
exports.shortText = shortText;
exports.describeCandidate = describeCandidate;
exports.gateCandidates = gateCandidates;
exports.reworkCandidates = reworkCandidates;
exports.reviewCandidate = reviewCandidate;
exports.openCandidates = openCandidates;
exports.improvementChain = improvementChain;
var mask_ts_1 = require("./mask.ts");
exports.TEXT_MAX = 200;
exports.SUMMARY_MAX = 120;
// Words that mark the person correcting or turning the agent. The first match names the signal.
// "아니" and "no" count only at the start: "에러가 아니라 경고야" is not a correction.
exports.PROMPT_SIGNALS = [
    { name: '그게 아니', re: /그게\s*아니/ },
    { name: '아니', re: /^\s*아니/ },
    { name: '말고', re: /말고/ },
    { name: '하지 마', re: /하지\s*마/ },
    { name: '잘못', re: /잘못/ },
    { name: '틀렸', re: /틀[렸린]/ },
    { name: '다시 해', re: /다시\s*해/ },
    { name: '되돌려', re: /되돌려/ },
    { name: '멈춰', re: /멈춰/ },
    { name: '그만', re: /그만(?!큼)/ },
    { name: 'no', re: /^\s*no\b/i },
    { name: "don't", re: /\bdon['’]?t\b/i },
    { name: 'do not', re: /\bdo\s+not\b/i },
    { name: 'stop', re: /\bstop\b/i },
    { name: 'wrong', re: /\bwrong\b/i },
    { name: 'instead', re: /\binstead\b/i },
    { name: 'revert', re: /\brevert\b/i },
    { name: 'undo', re: /\bundo\b/i },
    { name: 'not what i', re: /\bnot\s+what\s+i\b/i },
];
function promptSignal(text) {
    var _a, _b;
    return (_b = (_a = exports.PROMPT_SIGNALS.find(function (p) { return p.re.test(text); })) === null || _a === void 0 ? void 0 : _a.name) !== null && _b !== void 0 ? _b : null;
}
// Prompts that are not the person's own words: bake commands, answers bake passes back, headless runs (결정5, 결정6).
function skipPrompt(text, headless) {
    if (headless)
        return true;
    var t = text.trimStart();
    return t.startsWith('/bake') || t.startsWith('Answer to your question');
}
function escapeRe(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
// sanitize -> HOME as ~ -> one space -> at most `max` characters (결정9).
function shortText(text, home, max) {
    if (max === void 0) { max = exports.TEXT_MAX; }
    var out = (0, mask_ts_1.sanitize)(text).text;
    var h = home ? home.replace(/\/+$/, '') : '';
    if (h)
        out = out.replace(new RegExp("".concat(escapeRe(h), "(?=/|$|[^\\w.-])"), 'g'), '~');
    out = out.replace(/\s+/g, ' ').trim();
    var chars = __spreadArray([], out, true);
    return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : out;
}
var RECOMMENDED_MARK = /\s*\((?:recommended|추천)\)\s*/gi;
// One sentence a person reads to know what went wrong, masked and shortened like `text`.
function describeCandidate(f, home) {
    if (home === void 0) { home = null; }
    var s;
    if (f.source === 'gate') {
        var rec = f.recommended.replace(RECOMMENDED_MARK, ' ').trim();
        s = "".concat(f.stage ? "".concat(f.stage, " ") : '', "gate\uC5D0\uC11C \uCD94\uCC9C \"").concat(rec, "\" \uB300\uC2E0 \"").concat(f.answer, "\"\uC744 \uACE8\uB790\uB2E4");
    }
    else if (f.source === 'rework') {
        s = "".concat(f.from, "\uC5D0\uC11C ").concat(f.to, "\uB85C \uB418\uB3CC\uC544\uAC14\uB2E4(").concat(f.round, "\uD68C\uC9F8)");
    }
    else if (f.source === 'review') {
        s = "reviewer\uAC00 \uACB0\uACFC\uB97C \uBC1B\uC544\uB4E4\uC774\uC9C0 \uC54A\uC558\uB2E4(".concat(f.verdict).concat(f.evidence ? ", \uC218\uC6A9 \uADFC\uAC70 ".concat(f.evidence) : '', ")");
    }
    else if (f.source === 'interrupt') {
        s = "\uC0AC\uB78C\uC774 ".concat(f.stage ? "".concat(f.stage, "\uC5D0\uC11C ") : '').concat(f.tool, " \uC2E4\uD589\uC744 \uBA48\uCDC4\uB2E4");
    }
    else {
        s = "\uC0AC\uB78C\uC774 ".concat(f.stage ? "".concat(f.stage, "\uC5D0\uC11C ") : '', "\uBC29\uD5A5\uC744 \uBC14\uAFE8\uB2E4(\"").concat(f.signal, "\")");
    }
    return shortText(s, home, exports.SUMMARY_MAX);
}
// 결정8: questions with a recommendation whose answer differs from it, typed answers included.
function gateCandidates(records, toolUseId) {
    var out = [];
    records.forEach(function (r, i) {
        if (r.recommended === null || r.answer === null || r.answer === r.recommended)
            return;
        out.push({
            source: 'gate',
            key: "gate:".concat(toolUseId, ":").concat(i + 1),
            summary: describeCandidate({ source: 'gate', stage: r.stage, recommended: r.recommended, answer: r.answer }),
            text: shortText("Q: ".concat(r.question, " / recommended: ").concat(r.recommended, " / answer: ").concat(r.answer), null),
            refs: [],
            session_id: r.session_id,
            stage: r.stage,
        });
    });
    return out;
}
// 결정4: one candidate per round in `rounds` not written yet (`seen` holds the keys already in the log).
function reworkCandidates(state, sessionId, taskId, seen) {
    var _a;
    var out = [];
    for (var _i = 0, _b = Object.entries((_a = state.rounds) !== null && _a !== void 0 ? _a : {}); _i < _b.length; _i++) {
        var _c = _b[_i], move = _c[0], count = _c[1];
        var _d = move.split('>'), from = _d[0], to = _d[1];
        if (!from || !to)
            continue;
        for (var n = 1; n <= count; n++) {
            var key = "rework:".concat(sessionId, ":").concat(taskId !== null && taskId !== void 0 ? taskId : '-', ":").concat(move, ":").concat(n);
            if (seen.has(key))
                continue;
            var cur = state.rework;
            var max = (cur === null || cur === void 0 ? void 0 : cur.kind) === 'rework' && cur.from === from && cur.round === n ? cur.max : undefined;
            out.push({
                source: 'rework',
                key: key,
                summary: describeCandidate({ source: 'rework', from: from, to: to, round: n }),
                text: shortText("rework ".concat(from, " -> ").concat(to, ", round ").concat(n).concat(max ? " of ".concat(max) : ''), null),
                refs: [],
                session_id: sessionId,
                task_id: taskId,
                stage: state.stage,
                uncertain: state.uncertain,
            });
        }
    }
    return out;
}
// 결정7: any verdict that is not ready is the reviewer not accepting the result.
function reviewCandidate(verdict, agentId) {
    var _a, _b;
    if (verdict.ready || !agentId)
        return null;
    var evidence = (_b = (_a = verdict.lines.find(function (l) { return l.startsWith('수용 근거: '); })) === null || _a === void 0 ? void 0 : _a.slice('수용 근거: '.length)) !== null && _b !== void 0 ? _b : null;
    return {
        source: 'review',
        key: "review:".concat(agentId),
        summary: describeCandidate({ source: 'review', verdict: verdict.verdict, evidence: evidence }),
        text: shortText(verdict.lines.join('; '), null),
        run_id: agentId,
        refs: [],
    };
}
// Candidates without a triage line, first line per key only, newest first.
function openCandidates(c, t) {
    var closed = new Set(t.map(function (l) { return l.candidate_id; }));
    var keys = new Set();
    var out = [];
    c.forEach(function (x, i) {
        if (keys.has(x.key))
            return;
        keys.add(x.key);
        if (!closed.has(x.id))
            out.push({ c: x, i: i });
    });
    return out.sort(function (a, b) { return b.c.at.localeCompare(a.c.at) || b.i - a.i; }).map(function (x) { return x.c; });
}
// 결정17: problem -> correction -> promotion for the latest noted candidates. Reads corrections only.
function improvementChain(c, t, corrections, limit) {
    if (limit === void 0) { limit = 10; }
    var byId = new Map(c.map(function (x) { return [x.id, x]; }));
    var corr = new Map(corrections.map(function (x) { return [x.id, x]; }));
    var seen = new Set();
    var out = [];
    var noted = t
        .map(function (l, i) { return ({ l: l, i: i }); })
        .filter(function (x) { return x.l.outcome === 'noted' && x.l.correction_id; })
        .sort(function (a, b) { return b.l.at.localeCompare(a.l.at) || b.i - a.i; });
    for (var _i = 0, noted_1 = noted; _i < noted_1.length; _i++) {
        var l = noted_1[_i].l;
        if (out.length >= limit)
            break;
        var cand = byId.get(l.candidate_id);
        if (!cand || seen.has(l.candidate_id))
            continue;
        seen.add(l.candidate_id);
        var k = corr.get(l.correction_id);
        out.push(__assign({ candidate_id: l.candidate_id, summary: cand.summary, noted_at: l.at, correction_id: l.correction_id, correction_status: k ? k.status : 'missing' }, ((k === null || k === void 0 ? void 0 : k.promoted_to) ? { promoted_to: k.promoted_to } : {})));
    }
    return out;
}
