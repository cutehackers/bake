"use strict";
// Event -> stage rules (SPEC D15, D18). The only place that turns tool events into stage ids.
// Pure: the hooks and the mod both import it.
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
exports.ENTRY_MERGE_MS = void 0;
exports.autoTaskStage = autoTaskStage;
exports.isSubagentCall = isSubagentCall;
exports.fieldValue = fieldValue;
exports.ruleMatches = ruleMatches;
exports.findRule = findRule;
exports.handoffItem = handoffItem;
exports.postInput = postInput;
exports.taskBinding = taskBinding;
exports.detect = detect;
var headless_ts_1 = require("./headless.ts");
// A typed slash command and a model-invoked Skill call for the same entry within this window count once.
exports.ENTRY_MERGE_MS = 60000;
// Calls made inside a subagent carry an agent id; they never move the main session's stage
// (spike S3: otherwise `verify.sh` inside an implementer reads as verify).
// D57: a project skill run gets its task on the first stage from spec on (spec, spec-review, slice, plan,
// implement and after). Questions (interview) and read-only research do not make one.
var BEFORE_WORK = new Set([null, 'intake', 'triage', 'research', 'interview']);
function autoTaskStage(stage) {
    return !BEFORE_WORK.has(stage);
}
function isSubagentCall(ev) {
    return ev.kind === 'tool' && typeof ev.agentId === 'string' && ev.agentId.length > 0;
}
function fieldValue(ev, field) {
    if (ev.kind === 'prompt')
        return ev.text;
    if (ev.kind === 'subagent_stop')
        return ev.agentType;
    if (!field)
        return '';
    var cur = ev.input;
    for (var _i = 0, _a = field.split('.'); _i < _a.length; _i++) {
        var part = _a[_i];
        if (cur && typeof cur === 'object' && part in cur) {
            cur = cur[part];
        }
        else {
            return '';
        }
    }
    if (typeof cur === 'string')
        return cur;
    if (cur === undefined || cur === null)
        return '';
    return JSON.stringify(cur);
}
function phaseOf(ev) {
    if (ev.kind === 'prompt')
        return 'prompt';
    if (ev.kind === 'subagent_stop')
        return 'subagent_stop';
    return ev.phase;
}
var regexCache = new Map();
function compile(source, flags) {
    var _a;
    if (flags === void 0) { flags = ''; }
    var key = flags + '\u0000' + source;
    if (!regexCache.has(key)) {
        try {
            regexCache.set(key, new RegExp(source, flags));
        }
        catch (_b) {
            regexCache.set(key, null);
        }
    }
    return (_a = regexCache.get(key)) !== null && _a !== void 0 ? _a : null;
}
// Returns the regex match (or an empty match when the rule has no `match`), or null.
function ruleMatches(rule, ev, state) {
    var _a;
    if (rule.on !== phaseOf(ev))
        return null;
    if (rule.when && !rule.when.includes((_a = state.stage) !== null && _a !== void 0 ? _a : 'none'))
        return null;
    if (rule.tool !== undefined) {
        if (ev.kind !== 'tool')
            return null;
        var re = compile("^(?:".concat(rule.tool, ")$"));
        if (!re || !re.test(ev.tool))
            return null;
    }
    if (rule.match !== undefined) {
        var re = compile(rule.match, rule.flags);
        if (!re)
            return null;
        re.lastIndex = 0;
        return re.exec(fieldValue(ev, rule.field));
    }
    return [];
}
function findRule(adapter, ev, state) {
    for (var _i = 0, _a = adapter.stage_map; _i < _a.length; _i++) {
        var rule = _a[_i];
        var m = ruleMatches(rule, ev, state);
        if (m)
            return { rule: rule, m: m };
    }
    return null;
}
// "$1" in a rule's route or blocked takes the first capture group of its match.
function fill(template, m) {
    if (!template)
        return undefined;
    return template.replace(/\$(\d)/g, function (_, d) { var _a; return (_a = m[Number(d)]) !== null && _a !== void 0 ? _a : ''; });
}
// D52: a move to an earlier stage in graph order is a rework, counted per move; reaching the stage it came
// back from again ends it. After a route change the move back is the new route's, not a rework.
function moveBack(graph, state, from, to) {
    var _a;
    var _b, _c, _d, _e, _f;
    var at = function (id) { return graph.nodes.findIndex(function (n) { return n.id === id; }); };
    var rounds = (_b = state.rounds) !== null && _b !== void 0 ? _b : {};
    var cur = (_c = state.rework) !== null && _c !== void 0 ? _c : null;
    var a = from ? at(from) : -1;
    var b = at(to);
    if (from && a >= 0 && b >= 0 && b < a) {
        if ((_d = graph.cycles) === null || _d === void 0 ? void 0 : _d.some(function (e) { return e.from === from && e.to === to; }))
            return { rework: cur, rounds: rounds, uncertain: false };
        if ((cur === null || cur === void 0 ? void 0 : cur.kind) === 'route' && cur.from === from)
            return { rework: cur, rounds: rounds, uncertain: false };
        var key = "".concat(from, ">").concat(to);
        var round = ((_e = rounds[key]) !== null && _e !== void 0 ? _e : 0) + 1;
        var edge = (_f = graph.rework) === null || _f === void 0 ? void 0 : _f.find(function (e) { return e.from === from && e.to === to; });
        var rework = __assign({ kind: 'rework', from: from, round: round }, ((edge === null || edge === void 0 ? void 0 : edge.max) ? { max: edge.max } : {}));
        return { rework: rework, rounds: __assign(__assign({}, rounds), (_a = {}, _a[key] = round, _a)), uncertain: Boolean(graph.rework && !edge) };
    }
    return { rework: cur && b >= at(cur.from) ? null : cur, rounds: rounds, uncertain: false };
}
function sameState(a, b) {
    var _a, _b, _c, _d, _e, _f;
    return (a.stage === b.stage &&
        a.route === b.route &&
        a.waiting === b.waiting &&
        a.uncertain === b.uncertain &&
        a.actor === b.actor &&
        ((_a = a.blocked) !== null && _a !== void 0 ? _a : null) === ((_b = b.blocked) !== null && _b !== void 0 ? _b : null) &&
        JSON.stringify((_c = a.rework) !== null && _c !== void 0 ? _c : null) === JSON.stringify((_d = b.rework) !== null && _d !== void 0 ? _d : null) &&
        JSON.stringify((_e = a.rounds) !== null && _e !== void 0 ? _e : {}) === JSON.stringify((_f = b.rounds) !== null && _f !== void 0 ? _f : {}) &&
        a.done.length === b.done.length &&
        a.done.every(function (d, i) { return d === b.done[i]; }));
}
// A pull request opened when `gh pr create` or `bake handoff` printed its URL. The result is read after the
// call, so a failed push or a URL from another command (gh pr view) is not an opening.
var PR_COMMAND = /(?:^|[\s;&|(])(?:gh\s+pr\s+create|(?:\S*\/)?bake(?:\.ts)?\s+handoff)(?:\s|$)/;
var PR_URL = /https?:\/\/[^\s"'\\]+\/pull\/\d+/;
// `bake handoff` prints `handoff stopped: <reason>` when a check stops it (D52).
var HANDOFF_COMMAND = /(?:^|[\s;&|(])(?:\S*\/)?bake(?:\.ts)?\s+handoff(?:\s|$)/;
var HANDOFF_STOPPED = /handoff stopped: ([^\n\r"\\]+)/;
// D98: outside an unattended run, `bake handoff` prints the item it did not write as one JSON line.
var HANDOFF_ITEM = /^handoff item: (\{.*\})$/m;
var HANDOFF_KINDS = ['failed', 'push-gate', 'verify-weak'];
// The item a stopped interactive handoff printed, read from the command's own stdout. Null when absent or malformed.
function handoffItem(response) {
    var r = response;
    var text = typeof response === 'string' ? response : typeof (r === null || r === void 0 ? void 0 : r.stdout) === 'string' ? r.stdout : '';
    var m = HANDOFF_ITEM.exec(text);
    if (!m)
        return null;
    try {
        var v = JSON.parse(m[1]);
        if (typeof v.kind !== 'string' || !HANDOFF_KINDS.includes(v.kind) || typeof v.title !== 'string' || !v.title || typeof v.body !== 'string')
            return null;
        return { kind: v.kind, title: v.title, body: v.body, branch: typeof v.branch === 'string' && v.branch ? v.branch : null };
    }
    catch (_a) {
        return null;
    }
}
// `bake task new|bind|unbind` prints `task: <id>` or `task: none` as its first line (D45). Only a command part
// that is itself `bake task ...` counts, so quoted text inside another command never binds. The result is read,
// so a failed bind (no task line) does not bind. `bake task end` prints `task: <id> ended <reason>`, not a binding.
var TASK_COMMAND = /^(?:\w+=\S*\s+)*(?:node\s+)?(?:\S*\/)?bake(?:\.ts)?\s+task\s+(?:new|bind|unbind)(?:\s|$)/;
// A line start is a real newline, an escaped one (a JSON-encoded result) or the start of a JSON string.
var TASK_LINE = /(?:^|\n|\\n|")task: ([A-Za-z0-9][A-Za-z0-9._-]*)(?=\r|\n|\\r|\\n|"|$)/g;
function responseText(response) {
    return typeof response === 'string' ? response : JSON.stringify(response !== null && response !== void 0 ? response : '');
}
function postInput(input, response) {
    var _a, _b, _c, _d;
    var command = typeof input.command === 'string' ? input.command : '';
    var out = input;
    if (PR_COMMAND.test(command)) {
        var url = (_a = PR_URL.exec(responseText(response))) === null || _a === void 0 ? void 0 : _a[0];
        if (url)
            out = __assign(__assign({}, out), { _pr_opened: url });
    }
    if (HANDOFF_COMMAND.test(command)) {
        var why = (_c = (_b = HANDOFF_STOPPED.exec(responseText(response))) === null || _b === void 0 ? void 0 : _b[1]) === null || _c === void 0 ? void 0 : _c.trim();
        if (why)
            out = __assign(__assign({}, out), { _handoff_stopped: why });
        var item = handoffItem(response);
        if (item)
            out = __assign(__assign({}, out), { _handoff_item: item });
    }
    if (command && (0, headless_ts_1.commandParts)(command).some(function (p) { return TASK_COMMAND.test(p); })) {
        // The first task line: the bake task command prints it first, and later output of a chained command
        // (`bake task new t && cat notes.md`) must not override it.
        var id = (_d = new RegExp(TASK_LINE.source).exec(responseText(response))) === null || _d === void 0 ? void 0 : _d[1];
        if (id)
            out = __assign(__assign({}, out), { _task: id });
    }
    return out;
}
// What a post-call Bash event does to the session's task pointer (D45): an id binds, null unbinds,
// undefined leaves it. Calls inside a subagent leave it, like the stage (isSubagentCall).
function taskBinding(ev) {
    if (ev.kind !== 'tool' || ev.phase !== 'post' || ev.tool !== 'Bash' || isSubagentCall(ev))
        return undefined;
    var task = ev.input._task;
    if (typeof task !== 'string' || !task)
        return undefined;
    return task === 'none' ? null : task;
}
// Applies one event. Returns the same state object when nothing changed. A Bash command chained with
// &&, ; or | is applied part by part, in order: `... && bake stage triage && bake route direct` announces both.
function detect(adapter, state, ev, now) {
    if (isSubagentCall(ev))
        return { state: state, changed: false, rule: null };
    var command = ev.kind === 'tool' && ev.tool === 'Bash' ? fieldValue(ev, 'command') : '';
    var parts = command ? (0, headless_ts_1.commandParts)(command) : [];
    if (parts.length > 1 && ev.kind === 'tool') {
        var cur = { state: state, changed: false, rule: null };
        for (var _i = 0, parts_1 = parts; _i < parts_1.length; _i++) {
            var part = parts_1[_i];
            var r = detectOne(adapter, cur.state, __assign(__assign({}, ev), { input: __assign(__assign({}, ev.input), { command: part }) }), now);
            if (r.rule)
                cur = { state: r.state, changed: cur.changed || r.changed, rule: r.rule };
        }
        return cur;
    }
    return detectOne(adapter, state, ev, now);
}
function detectOne(adapter, state, ev, now) {
    var _a, _b, _c;
    var found = findRule(adapter, ev, state);
    if (!found)
        return { state: state, changed: false, rule: null };
    var rule = found.rule, m = found.m;
    var next = __assign(__assign({}, state), { done: __spreadArray([], state.done, true) });
    if (rule.reset) {
        var recent = state.entered_at !== null && now - state.entered_at < exports.ENTRY_MERGE_MS;
        if (recent && state.stage === ((_a = rule.stage) !== null && _a !== void 0 ? _a : 'intake')) {
            return { state: state, changed: false, rule: rule };
        }
        next = __assign(__assign({}, next), { stage: null, route: null, done: [], waiting: false, uncertain: false, actor: null, entered_at: now, rework: null, rounds: {}, blocked: null });
    }
    if (rule.stage && rule.stage !== next.stage) {
        var moved = moveBack(adapter.graph, next, next.stage, rule.stage);
        if (next.stage && !next.done.includes(next.stage))
            next.done.push(next.stage);
        for (var _i = 0, _d = (_b = rule.passes) !== null && _b !== void 0 ? _b : []; _i < _d.length; _i++) {
            var ps = _d[_i];
            if (ps !== rule.stage && !next.done.includes(ps))
                next.done.push(ps);
        }
        next.stage = rule.stage;
        next.waiting = false;
        next.uncertain = moved.uncertain;
        next.actor = (_c = rule.actor) !== null && _c !== void 0 ? _c : null;
        next.rework = moved.rework;
        next.rounds = moved.rounds;
        next.blocked = null;
    }
    else if (rule.actor !== undefined) {
        next.actor = rule.actor;
    }
    var route = fill(rule.route, m);
    var force = Array.isArray(rule.force_route) ? next.route !== null && rule.force_route.includes(next.route) : rule.force_route === true;
    if (route && route !== next.route && (force || next.route === null)) {
        // A route changed while a stage runs: the move back that follows is the new route's (D52).
        if (next.route !== null && next.stage)
            next.rework = { kind: 'route', from: next.stage, round: 0, route: next.route };
        next.route = route;
    }
    if (rule.wait === 'start')
        next.waiting = true;
    if (rule.wait === 'end') {
        next.waiting = false;
        next.blocked = null;
    }
    // A new wait replaces the stop it waited on: a retried handoff that opens the PR is no longer stopped (D52).
    var blocked = fill(rule.blocked, m);
    if (blocked)
        next.blocked = blocked;
    else if (rule.wait === 'start')
        next.blocked = null;
    if (rule.uncertain)
        next.uncertain = true;
    if (sameState(state, next) && !rule.reset)
        return { state: state, changed: false, rule: rule };
    next.updated_at = now;
    return { state: next, changed: true, rule: rule };
}
