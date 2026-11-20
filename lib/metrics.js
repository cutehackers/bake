"use strict";
// Metrics (F3, §4.8 signals): shipped PRs, my time, task time, stage correction rate, escaped defects,
// gate rejects, rework, first verify pass, '?' rate. Pure: callers pass the parsed records.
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
exports.computeMetrics = computeMetrics;
exports.regressed = regressed;
var ESCAPED = new Set(['ci', 'revert', 'regression-fix', 'monitor']);
var STAGE_AGENT = {
    spec: 'specifier',
    slice: 'tasker',
    implement: 'implementer',
    review: 'reviewer',
};
function computeMetrics(i) {
    var _a, _b, _c, _d;
    var runs = i.runs.filter(function (r) { return r.at >= i.since; });
    var corrections = i.corrections.filter(function (c) { return Date.parse(c.created_at) >= i.since; });
    var gates = i.gates.filter(function (g) { return g.at >= i.since; });
    var runsByAgent = {};
    for (var _i = 0, runs_1 = runs; _i < runs_1.length; _i++) {
        var r = runs_1[_i];
        var name_1 = r.agent_type.replace(/^[\w-]+:/, '');
        runsByAgent[name_1] = ((_a = runsByAgent[name_1]) !== null && _a !== void 0 ? _a : 0) + 1;
    }
    var correctionsByStage = {};
    for (var _e = 0, corrections_1 = corrections; _e < corrections_1.length; _e++) {
        var c = corrections_1[_e];
        correctionsByStage[c.stage] = ((_b = correctionsByStage[c.stage]) !== null && _b !== void 0 ? _b : 0) + 1;
    }
    var stageCorrectionRate = {};
    var _loop_1 = function (stage, n) {
        var agent = STAGE_AGENT[stage];
        var denom = agent ? Object.entries(runsByAgent).filter(function (_a) {
            var k = _a[0];
            return k.endsWith(agent);
        }).reduce(function (a, _a) {
            var v = _a[1];
            return a + v;
        }, 0) : 0;
        stageCorrectionRate[stage] = denom ? n / denom : n;
    };
    for (var _f = 0, _g = Object.entries(correctionsByStage); _f < _g.length; _f++) {
        var _h = _g[_f], stage = _h[0], n = _h[1];
        _loop_1(stage, n);
    }
    var taskMs = 0;
    var shipped = 0;
    var tokens = 0;
    var firstVerifyTotal = 0;
    var firstVerifyPass = 0;
    for (var _j = 0, _k = i.tasks; _j < _k.length; _j++) {
        var t = _k[_j];
        var open_1 = null;
        var sawVerify = false;
        for (var _l = 0, _m = t.events; _l < _m.length; _l++) {
            var e = _m[_l];
            if (e.at < i.since)
                continue;
            if (e.type === 'started')
                open_1 = e.at;
            if (e.type === 'exited') {
                if (open_1 !== null)
                    taskMs += e.at - open_1;
                open_1 = null;
                tokens += (_c = e.tokens) !== null && _c !== void 0 ? _c : 0;
            }
            if (e.type === 'pr')
                shipped += 1;
            if (e.type === 'verify' && !sawVerify) {
                sawVerify = true;
                firstVerifyTotal += 1;
                if (e.code === 0 && e.tests > 0)
                    firstVerifyPass += 1;
            }
        }
    }
    var merged = i.tasks.filter(function (t) { return t.merged; }).length;
    var escaped = corrections.filter(function (c) { return ESCAPED.has(c.source); }).length;
    var answered = gates.filter(function (g) { return g.recommended && g.answer; });
    var rejects = answered.filter(function (g) { return g.answer !== g.recommended; }).length;
    var reviewsPerSession = new Map();
    for (var _o = 0, runs_2 = runs; _o < runs_2.length; _o++) {
        var r = runs_2[_o];
        if (/reviewer$/.test(r.agent_type))
            reviewsPerSession.set(r.session_id, ((_d = reviewsPerSession.get(r.session_id)) !== null && _d !== void 0 ? _d : 0) + 1);
    }
    var rework = __spreadArray([], reviewsPerSession.values(), true).filter(function (n) { return n > 1; }).length;
    var log = i.stageLog.filter(function (s) { return s.at >= i.since; });
    var myMs = gates.reduce(function (a, g) { return a + g.waited_ms; }, 0) + i.answerLatencyMs.reduce(function (a, b) { return a + b; }, 0);
    return {
        since: new Date(i.since).toISOString(),
        shippedPrs: shipped,
        mergedTasks: merged,
        myTimeMinutes: Math.round(myMs / 60000),
        taskTimeMinutes: Math.round(taskMs / 60000),
        runsByAgent: runsByAgent,
        correctionsByStage: correctionsByStage,
        stageCorrectionRate: stageCorrectionRate,
        escapedDefects: escaped,
        escapedPerMergedTask: merged ? escaped / merged : escaped,
        gateRejectRate: answered.length ? rejects / answered.length : 0,
        rework: rework,
        firstVerifyPassRate: firstVerifyTotal ? firstVerifyPass / firstVerifyTotal : null,
        uncertainRate: log.length ? log.filter(function (s) { return s.uncertain; }).length / log.length : 0,
        tokens: tokens,
    };
}
// A candidate is worse when any watched metric moved the wrong way by more than the margin.
function regressed(before, after, margin) {
    if (margin === void 0) { margin = 0.1; }
    var out = [];
    if (after.escapedPerMergedTask > before.escapedPerMergedTask + margin)
        out.push('escaped defects per merged task rose');
    if (after.gateRejectRate > before.gateRejectRate + margin)
        out.push('gate reject rate rose');
    if (before.firstVerifyPassRate !== null && after.firstVerifyPassRate !== null && after.firstVerifyPassRate < before.firstVerifyPassRate - margin) {
        out.push('first verify pass rate fell');
    }
    if (after.uncertainRate > before.uncertainRate + margin)
        out.push("stage '?' rate rose");
    return out;
}
