"use strict";
// Task status (SPEC §8.1). The table's row order is the rule: the first matching row decides.
// Pure: `bake tick` gathers the inputs and acts on the returned action.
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
exports.IDLE_KEEP = exports.IDLE_FINISHED = exports.IDLE_MS = exports.LAUNCH_TIMEOUT_MS = void 0;
exports.idleItemId = idleItemId;
exports.computeStatus = computeStatus;
exports.parseEvents = parseEvents;
exports.LAUNCH_TIMEOUT_MS = 2 * 60000;
// D106: an open interactive task this long without a line is asked about.
exports.IDLE_MS = 3 * 24 * 60 * 60000;
exports.IDLE_FINISHED = 'Finished';
exports.IDLE_KEEP = 'Keep open';
function idleItemId(taskId, lastAt) {
    return "idle-".concat(taskId, "-").concat(new Date(lastAt).toISOString().slice(0, 10));
}
function lastIndex(list, pred) {
    for (var i = list.length - 1; i >= 0; i--)
        if (pred(list[i]))
            return i;
    return -1;
}
function computeStatus(input) {
    var _a, _b, _c, _d;
    var now = input.now;
    var lr = lastIndex(input.events, function (e) { return e.type === 'retry'; });
    var events = lr >= 0 ? input.events.slice(lr + 1) : input.events;
    if (input.pr === 'merged')
        return { status: 'merged', action: { kind: 'archive' } };
    // D45: an interactive task belongs to a person's session. tick never launches, resumes or fails it;
    // it only archives it after the merge above or `ended abandoned`. Read before `retry` slicing.
    if (input.events.some(function (e) { return e.type === 'created' && e.mode === 'interactive'; })) {
        if (input.events.some(function (e) { return e.type === 'ended' && e.reason === 'abandoned'; }))
            return { status: 'manual', action: { kind: 'archive' } };
        // D57: no one ends an auto task by hand, so a closed (unmerged) PR closes it too.
        if (input.pr === 'closed' && input.events.some(function (e) { return e.type === 'created' && e.auto === true; }))
            return { status: 'manual', action: { kind: 'archive' } };
        // D106 (1): ended for a PR that has no address and that gh does not know: no merge to wait for.
        var ended = input.events.findLast(function (e) { return e.type === 'ended'; });
        if ((ended === null || ended === void 0 ? void 0 : ended.type) === 'ended') {
            var hasPr = Boolean(ended.pr) || input.events.some(function (e) { return e.type === 'pr'; });
            if (ended.reason === 'pr' && !hasPr && input.pr === 'none')
                return { status: 'manual', action: { kind: 'archive' } };
            return { status: 'manual', action: { kind: 'none' } };
        }
        // D106 (2): three days without a line: ask the person once per quiet spell.
        var last = Math.max.apply(Math, __spreadArray([0], input.events.map(function (e) { return (typeof e.at === 'number' ? e.at : 0); }), false));
        if (input.taskId && last > 0 && input.now - last > exports.IDLE_MS) {
            var itemId = idleItemId(input.taskId, last);
            if (input.answers.has(itemId))
                return { status: 'manual', action: ((_a = input.answerChoices) === null || _a === void 0 ? void 0 : _a[itemId]) === exports.IDLE_FINISHED ? { kind: 'archive' } : { kind: 'none' } };
            return { status: 'manual', action: { kind: 'ensure-idle-item', item_id: itemId } };
        }
        return { status: 'manual', action: { kind: 'none' } };
    }
    var sf = input.statusFile;
    if ((sf === null || sf === void 0 ? void 0 : sf.status) === 'launching') {
        var launchedAt_1 = (_b = sf.launched_at) !== null && _b !== void 0 ? _b : 0;
        var startedAfter = events.some(function (e) { return e.type === 'started' && e.at >= launchedAt_1; });
        if (!startedAfter) {
            var attempts = (_c = sf.launch_attempts) !== null && _c !== void 0 ? _c : 1;
            if (now - launchedAt_1 < exports.LAUNCH_TIMEOUT_MS)
                return { status: 'launching', action: { kind: 'wait' } };
            if (attempts < 2)
                return { status: 'launching', action: { kind: 'relaunch', attempts: attempts + 1, reason: (_d = sf.reason) !== null && _d !== void 0 ? _d : 'new', answer_id: sf.answer_id } };
            return { status: 'failed', action: { kind: 'fail-launch', reason: 'runner did not start twice (no started event within 2 minutes)' } };
        }
    }
    // A failed launch stays failed: the queue request alone must not relaunch it (§8).
    if ((sf === null || sf === void 0 ? void 0 : sf.status) === 'failed' && sf.launch_failed) {
        var startedAfter = events.some(function (e) { var _a; return e.type === 'started' && e.at >= ((_a = sf.launched_at) !== null && _a !== void 0 ? _a : 0); });
        if (!startedAfter)
            return { status: 'failed', action: { kind: 'none' } };
    }
    if (events.some(function (e) { return e.type === 'opened'; }))
        return { status: 'manual', action: { kind: 'none' } };
    var ls = lastIndex(events, function (e) { return e.type === 'started'; });
    var after = ls >= 0 ? events.slice(ls + 1) : [];
    var interactive = after.find(function (e) { return e.type === 'needs_interactive'; });
    if (interactive && interactive.type === 'needs_interactive') {
        return { status: 'interactive', action: { kind: 'ensure-interactive-item', item_id: interactive.item_id } };
    }
    var asked = __spreadArray([], after, true).reverse().find(function (e) { return e.type === 'asked'; });
    if (asked && asked.type === 'asked') {
        var used = new Set(events.flatMap(function (e) { return (e.type === 'started' && e.answer_id ? [e.answer_id] : []); }));
        if (input.answers.has(asked.item_id) && !used.has(asked.item_id)) {
            return { status: 'resumable', action: { kind: 'resume', answer_id: asked.item_id } };
        }
        return { status: 'waiting', action: { kind: 'wait' } };
    }
    if (ls >= 0) {
        var exited = after.find(function (e) { return e.type === 'exited'; });
        if (!exited) {
            if (input.lockHeld) {
                var started = events[ls];
                var minutes = (now - started.at) / 60000;
                if (minutes > input.taskMinutes)
                    return { status: 'running', action: { kind: 'over-time', minutes: Math.floor(minutes) } };
                return { status: 'running', action: { kind: 'none' } };
            }
            var s = events[ls];
            if (s.type === 'started' && s.reason === 'dead') {
                return { status: 'failed', action: { kind: 'fail', reason: 'task died twice (no exited event, lock free)' } };
            }
            return { status: 'dead', action: { kind: 'resume-dead' } };
        }
        if (exited.type === 'exited' && exited.code === 0) {
            if (input.pr === 'open')
                return { status: 'done', action: { kind: 'await-merge' } };
            return { status: 'failed', action: { kind: 'fail', reason: 'exited 0 without an open pull request' } };
        }
        if (exited.type === 'exited') {
            return { status: 'failed', action: { kind: 'fail', reason: "exited with code ".concat(exited.code) } };
        }
    }
    if (input.queued)
        return { status: 'pending', action: { kind: 'launch' } };
    return { status: 'failed', action: { kind: 'fail', reason: 'no queue request and no events' } };
}
// Parses an events.jsonl text. Lines that do not parse are skipped; a broken last line is reported (§8).
function parseEvents(text) {
    var lines = text.split('\n');
    if (lines[lines.length - 1] === '')
        lines.pop();
    var events = [];
    var brokenLast = false;
    lines.forEach(function (line, i) {
        try {
            var v = JSON.parse(line);
            if (v && typeof v === 'object' && typeof v.type === 'string')
                events.push(v);
            else if (i === lines.length - 1)
                brokenLast = true;
        }
        catch (_a) {
            if (i === lines.length - 1)
                brokenLast = true;
        }
    });
    return { events: events, brokenLast: brokenLast };
}
