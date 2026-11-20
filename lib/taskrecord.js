"use strict";
// Task record (D45): folds tasks/<task-id>/events.jsonl into what the hooks, the mod and the factory floor use.
// Pure: no node built-ins, so the mod can import it. Lines missing their fields are ignored.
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
exports.STALE_MS = void 0;
exports.foldRecord = foldRecord;
exports.taskListRow = taskListRow;
exports.isOpen = isOpen;
exports.needsCleanup = needsCleanup;
exports.seedState = seedState;
var types_ts_1 = require("./types.ts");
var isText = function (v) { return typeof v === 'string' && v.length > 0; };
function reworkOf(v) {
    var r = v;
    if (!r || typeof r !== 'object' || (r.kind !== 'rework' && r.kind !== 'route') || !(0, types_ts_1.isStageId)(r.from) || typeof r.round !== 'number')
        return null;
    return __assign(__assign({ kind: r.kind, from: r.from, round: r.round }, (typeof r.max === 'number' ? { max: r.max } : {})), (isText(r.route) ? { route: r.route } : {}));
}
function roundsOf(v) {
    var out = {};
    if (v && typeof v === 'object')
        for (var _i = 0, _a = Object.entries(v); _i < _a.length; _i++) {
            var _b = _a[_i], k = _b[0], n = _b[1];
            if (typeof n === 'number')
                out[k] = n;
        }
    return out;
}
function foldRecord(id, events) {
    var _a, _b;
    var view = { id: id, title: null, mode: 'unattended', state: null, holder: null, specId: null, specPath: null, tasksDir: null, branch: null, pr: null, ended: null, taskFiles: null, updatedAt: 0 };
    var project = '';
    for (var _i = 0, events_1 = events; _i < events_1.length; _i++) {
        var e = events_1[_i];
        if (!e || typeof e !== 'object')
            continue;
        if (typeof e.at === 'number' && e.at > view.updatedAt)
            view.updatedAt = e.at;
        switch (e.type) {
            case 'created':
                if (e.mode === 'interactive')
                    view.mode = 'interactive';
                if (typeof e.title === 'string')
                    view.title = e.title;
                if (typeof e.project === 'string')
                    project = e.project;
                break;
            case 'bound':
                if (isText(e.session_id))
                    view.holder = e.session_id;
                break;
            case 'unbound':
                if (isText(e.session_id) && e.session_id === view.holder)
                    view.holder = null;
                break;
            case 'stage':
                if (!isText(e.session_id) || !(e.stage === null || (0, types_ts_1.isStageId)(e.stage)))
                    break;
                view.state = {
                    v: 1,
                    session_id: e.session_id,
                    project: project,
                    stage: e.stage,
                    route: typeof e.route === 'string' ? e.route : null,
                    done: Array.isArray(e.done) ? e.done.filter(types_ts_1.isStageId) : [],
                    waiting: e.waiting === true,
                    uncertain: e.uncertain === true,
                    actor: typeof e.actor === 'string' ? e.actor : null,
                    entered_at: null,
                    updated_at: typeof e.at === 'number' ? e.at : 0,
                    rework: reworkOf(e.rework),
                    rounds: roundsOf(e.rounds),
                    blocked: isText(e.blocked) ? e.blocked : null,
                };
                break;
            case 'pushed':
                if (isText(e.branch))
                    view.branch = e.branch;
                break;
            case 'pr':
                if (isText(e.url))
                    view.pr = e.url;
                break;
            case 'spec':
                if (isText(e.spec_id))
                    view.specId = e.spec_id;
                break;
            case 'artifact':
                if (!isText(e.path))
                    break;
                if (e.kind === 'spec')
                    view.specPath = e.path;
                else if (e.kind === 'tasks')
                    view.tasksDir = e.path;
                break;
            case 'task-files': {
                if (typeof e.total !== 'number')
                    break;
                var done = (_b = (_a = view.taskFiles) === null || _a === void 0 ? void 0 : _a.done) !== null && _b !== void 0 ? _b : [];
                if (isText(e.done) && !done.includes(e.done))
                    done.push(e.done);
                view.taskFiles = { total: e.total, done: done };
                break;
            }
            case 'ended':
                if (e.reason === 'pr' || e.reason === 'abandoned')
                    view.ended = isText(e.pr) ? { reason: e.reason, pr: e.pr } : { reason: e.reason };
                if (isText(e.branch))
                    view.branch = e.branch;
                if (isText(e.pr))
                    view.pr = e.pr;
                break;
        }
    }
    if (view.state && !view.state.project)
        view.state.project = project;
    return view;
}
// Open: no `ended` line. The open check does not look at time (결정10); only the cleanup flag does
// (`needsCleanup`, D71). Archiving removes the folder instead.
// D105: one task row for the factory floor and `bake tasks`. `listed` is false for what is not a task (no
// request and no `created` line), an ended task, and a merged one.
function taskListRow(id, v, statusFile, req) {
    var _a, _b;
    var status = (_a = statusFile === null || statusFile === void 0 ? void 0 : statusFile.status) !== null && _a !== void 0 ? _a : (v.mode === 'interactive' ? 'manual' : 'pending');
    var title = typeof (req === null || req === void 0 ? void 0 : req.title) === 'string' && req.title ? req.title : ((_b = v.title) !== null && _b !== void 0 ? _b : id);
    var isTask = Boolean(req) || v.updatedAt > 0;
    return { status: status, title: title, listed: isTask && isOpen(v) && status !== 'merged' };
}
function isOpen(v) {
    return v.ended === null;
}
// D71: 12 hours without a new line.
exports.STALE_MS = 12 * 60 * 60000;
// D71: a left-behind task. Open, never pushed and no pull request, and its last line is older than
// `staleMs`. The stage is not looked at.
function needsCleanup(v, now, staleMs) {
    if (staleMs === void 0) { staleMs = exports.STALE_MS; }
    return isOpen(v) && v.branch === null && v.pr === null && now - v.updatedAt > staleMs;
}
// The receiving session's state when it binds: the record's last stage, not waiting and not stopped (the
// question or the stop was in the session that handed over).
function seedState(v, sessionId, project, now) {
    var _a;
    if (!v.state)
        return (0, types_ts_1.emptyState)(sessionId, project, now);
    return __assign(__assign({}, v.state), { done: __spreadArray([], v.state.done, true), rounds: __assign({}, ((_a = v.state.rounds) !== null && _a !== void 0 ? _a : {})), session_id: sessionId, project: project, waiting: false, blocked: null, entered_at: null, updated_at: now });
}
