"use strict";
// Gate records and gate reduction (D29). Pure.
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
exports.AUTO_MIN_RATE = exports.AUTO_MIN_SAMPLES = exports.NEVER_AUTO = exports.BOUNDARY = void 0;
exports.isFloorSpecGate = isFloorSpecGate;
exports.gateKind = gateKind;
exports.gateRecords = gateRecords;
exports.gateStats = gateStats;
exports.gateProposals = gateProposals;
// A spec gate that sets a new boundary or public contract is a floor gate (D29).
exports.BOUNDARY = /boundary|contract|public api|interface|경계|계약|공개|인터페이스/i;
function isFloorSpecGate(text) {
    return exports.BOUNDARY.test(text);
}
function gateKind(stage) {
    if (stage === 'spec-review' || stage === 'slice' || stage === 'plan' || stage === 'interview' || stage === 'triage')
        return stage;
    return 'other';
}
// Builds one record per question from the AskUserQuestion PostToolUse input (spike S2: `answers` maps question -> label).
function gateRecords(input, base) {
    var qs = Array.isArray(input.questions) ? input.questions : [];
    return qs.map(function (q) {
        var _a, _b, _c, _d, _e;
        var options = ((_a = q.options) !== null && _a !== void 0 ? _a : []).map(function (o) { var _a; return String((_a = o.label) !== null && _a !== void 0 ? _a : ''); });
        var recommended = (_b = options.find(function (o) { return /\(recommended\)|\(추천\)/i.test(o); })) !== null && _b !== void 0 ? _b : null;
        var kind = gateKind(base.stage);
        var question = String((_c = q.question) !== null && _c !== void 0 ? _c : '');
        return __assign(__assign({}, base), { kind: kind, floor: kind === 'spec-review' && exports.BOUNDARY.test(question + ' ' + options.join(' ')), question: question, options: options, recommended: recommended, answer: (_e = (_d = input.answers) === null || _d === void 0 ? void 0 : _d[question]) !== null && _e !== void 0 ? _e : null });
    });
}
function gateStats(records) {
    var _a;
    var by = new Map();
    for (var _i = 0, records_1 = records; _i < records_1.length; _i++) {
        var r = records_1[_i];
        var s = (_a = by.get(r.kind)) !== null && _a !== void 0 ? _a : { kind: r.kind, total: 0, recommendedPicked: 0, rate: 0, floor: 0 };
        s.total += 1;
        if (r.floor)
            s.floor += 1;
        if (r.recommended && r.answer === r.recommended)
            s.recommendedPicked += 1;
        by.set(r.kind, s);
    }
    for (var _b = 0, _c = by.values(); _b < _c.length; _b++) {
        var s = _c[_b];
        s.rate = s.total ? s.recommendedPicked / s.total : 0;
    }
    return __spreadArray([], by.values(), true).sort(function (a, b) { return a.kind.localeCompare(b.kind); });
}
// Gate kinds that never become automatic, whatever the answers show (D29, D47).
// Interview answers are the person's goal and constraints; a recommendation cannot stand in for them.
exports.NEVER_AUTO = ['interview'];
exports.AUTO_MIN_SAMPLES = 10;
exports.AUTO_MIN_RATE = 0.9;
// D29: propose auto-approval for gate kinds where the recommendation is almost always picked;
// never for floor gates or NEVER_AUTO kinds (a spec gate that sets a new boundary or public contract counts as floor).
// Propose reverting an auto-approved kind when escaped defects rose after it was enabled.
function gateProposals(stats, autoApproved, escaped) {
    var out = [];
    for (var _i = 0, stats_1 = stats; _i < stats_1.length; _i++) {
        var s = stats_1[_i];
        if (s.kind === 'other')
            continue;
        if (autoApproved.includes(s.kind))
            continue;
        if (exports.NEVER_AUTO.includes(s.kind))
            continue;
        if (s.floor > 0 && s.kind === 'spec-review')
            continue;
        if (s.total >= exports.AUTO_MIN_SAMPLES && s.rate >= exports.AUTO_MIN_RATE) {
            out.push({ action: 'auto-approve', kind: s.kind, evidence: "".concat(s.recommendedPicked, "/").concat(s.total, " answers picked the recommended option") });
        }
    }
    if (escaped.after > escaped.before) {
        for (var _a = 0, autoApproved_1 = autoApproved; _a < autoApproved_1.length; _a++) {
            var k = autoApproved_1[_a];
            out.push({ action: 'revert', kind: k, evidence: "escaped defects per merged task rose from ".concat(escaped.before.toFixed(2), " to ").concat(escaped.after.toFixed(2)) });
        }
    }
    return out;
}
