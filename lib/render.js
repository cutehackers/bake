"use strict";
// Drawing the workflow graph and the factory floor (D16, D21, D27). Pure: returns an SVG string
// for Desktop and a list of styled lines for the terminal, from the same model.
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
exports.onRoute = onRoute;
exports.nodeStatus = nodeStatus;
exports.specTitle = specTitle;
exports.paneModel = paneModel;
exports.progressSummary = progressSummary;
exports.sortSummaries = sortSummaries;
exports.summaryLines = summaryLines;
exports.paneResources = paneResources;
exports.shortPath = shortPath;
exports.copyNotice = copyNotice;
exports.resourceChip = resourceChip;
exports.renderLines = renderLines;
exports.renderSvg = renderSvg;
exports.renderFloorLines = renderFloorLines;
exports.renderFloorSvg = renderFloorSvg;
var types_ts_1 = require("./types.ts");
function onRoute(node, route) {
    if (!node.routes || route === null)
        return true;
    return node.routes.includes(route);
}
function nodeStatus(graph, state, node) {
    var cur = graph.nodes.findIndex(function (n) { return n.id === state.stage; });
    var idx = graph.nodes.indexOf(node);
    // What runs now or ran wins over the route: a stage the session is in is drawn even off the route.
    if (node.id === state.stage)
        return state.waiting ? 'waiting' : 'current';
    // Going back to an earlier stage (rework) makes the later stages work to do again.
    var later = cur >= 0 && idx > cur;
    if (state.done.includes(node.id) && !later)
        return 'done';
    if (state.route !== null && !onRoute(node, state.route))
        return 'off-route';
    if (cur >= 0 && idx < cur)
        return 'skipped';
    return 'pending';
}
var PHASE_LABEL = { understand: 'UNDERSTAND', design: 'DESIGN', build: 'BUILD', check: 'CHECK', deliver: 'DELIVER' };
// `you`: what the person does when the stage waits on them. `maybe`: the stage asks only when it has to
// (interview when purpose or limits are open, plan when the change touches a contract, a boundary,
// security or dependencies).
var STAGE_INFO = {
    intake: { phase: 'understand', doing: 'Reading the request and the project rules' },
    triage: { phase: 'understand', doing: 'Choosing a route for this change' },
    research: { phase: 'design', doing: 'Researching the open questions' },
    interview: { phase: 'design', doing: 'Settling purpose, limits and success', you: 'Answer the questions in the chat.', maybe: true },
    spec: { phase: 'design', doing: 'Writing the spec' },
    'spec-review': { phase: 'design', doing: 'Going through the spec and its open decisions', you: 'Read the spec, then answer the question in the chat.' },
    slice: { phase: 'design', doing: 'Splitting the work into tasks', you: 'Approve, merge or split the tasks in the chat.' },
    plan: { phase: 'build', doing: 'Planning the files and connection points', you: 'Check the files and connection points, then answer in the chat.', maybe: true },
    implement: { phase: 'build', doing: 'Writing code, tests first' },
    accept: { phase: 'build', doing: 'Checking each result against the request' },
    verify: { phase: 'check', doing: "Running the project's checks" },
    review: { phase: 'check', doing: 'Reviewing the change' },
    handoff: { phase: 'deliver', doing: 'Opening the pull request', you: 'Review and merge the pull request.' },
};
var ASK_IN_CHAT = 'Answer the question in the chat.';
var SEE_INBOX = 'See the inbox (/bake-floor).';
// D54: the spec title is the first `# ` line of spec.md, before the first `## ` line and outside code fences.
function specTitle(text) {
    var fenced = false;
    for (var _i = 0, _a = text.split('\n'); _i < _a.length; _i++) {
        var line = _a[_i];
        if (line.startsWith('```')) {
            fenced = !fenced;
            continue;
        }
        if (fenced)
            continue;
        if (line.startsWith('## '))
            return null;
        if (line.startsWith('# '))
            return line.slice(2).trim().replace(/\s+/g, ' ') || null;
    }
    return null;
}
var OTHER_SESSION = 'Answer in the other session.';
function taskLine(ctx) {
    var _a;
    var name = "Task: ".concat((_a = ctx.title) !== null && _a !== void 0 ? _a : ctx.id);
    if (ctx.archived)
        return "".concat(name, " \u00B7 archived");
    if (ctx.ended === 'pr')
        return "".concat(name, " \u00B7 ended (PR opened)");
    if (ctx.ended === 'abandoned')
        return "".concat(name, " \u00B7 abandoned");
    return name;
}
function phaseOf(id) {
    var _a, _b;
    return (_b = (_a = STAGE_INFO[id]) === null || _a === void 0 ? void 0 : _a.phase) !== null && _b !== void 0 ? _b : 'build';
}
function phaseStatus(steps) {
    if (steps.some(function (st) { return st.status === 'current' || st.status === 'waiting'; }))
        return 'current';
    if (steps.every(function (st) { return st.status === 'skipped'; }))
        return 'skipped';
    if (steps.every(function (st) { return st.status === 'done' || st.status === 'skipped'; }))
        return 'done';
    return 'pending';
}
function joinOr(xs) {
    return xs.length <= 1 ? xs.join('') : "".concat(xs.slice(0, -1).join(', '), " or ").concat(xs[xs.length - 1]);
}
function paneModel(graph, state, skill, ctx) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o;
    var routeLabel = (_b = (_a = graph.routes.find(function (r) { return r.id === state.route; })) === null || _a === void 0 ? void 0 : _a.label) !== null && _b !== void 0 ? _b : state.route;
    var statusOf = function (n) { return nodeStatus(graph, state, n); };
    // Before a route is chosen only the shared stages are drawn; a stage that ran or runs now always is.
    var drawn = graph.nodes.filter(function (n) {
        var st = statusOf(n);
        if (st === 'off-route')
            return false;
        return state.route !== null || !n.routes || st === 'current' || st === 'waiting' || st === 'done';
    });
    var offRoute = [];
    if (state.route !== null) {
        var _loop_1 = function (pid) {
            var own = graph.nodes.filter(function (n) { return phaseOf(n.id) === pid; });
            var off = own.filter(function (n) { return !drawn.includes(n); });
            if (!off.length)
                return "continue";
            if (off.length === own.length)
                offRoute.push(PHASE_LABEL[pid][0] + PHASE_LABEL[pid].slice(1).toLowerCase());
            else
                offRoute.push.apply(offRoute, off.map(function (n) { return n.label; }));
        };
        // A phase the route skips entirely is named once ("Design"), otherwise the skipped stages are listed.
        for (var _i = 0, _p = Object.keys(PHASE_LABEL); _i < _p.length; _i++) {
            var pid = _p[_i];
            _loop_1(pid);
        }
    }
    var steps = drawn.map(function (n) {
        var _a, _b;
        var status = statusOf(n);
        var label = n.label + (n.id === state.stage && state.uncertain ? ' ?' : '') + (n.id === graph.branch_after && routeLabel ? " \u2192 ".concat(routeLabel) : '');
        // "you" is a warning ahead of time, so a finished step no longer carries it.
        var you = Boolean((_a = STAGE_INFO[n.id]) === null || _a === void 0 ? void 0 : _a.you) && status !== 'done' && status !== 'skipped';
        // D52: a stage that sent work back before runs again as its next round (a second review).
        var back = Object.entries((_b = state.rounds) !== null && _b !== void 0 ? _b : {}).reduce(function (sum, _a) {
            var k = _a[0], v = _a[1];
            return (k.startsWith(n.id + '>') ? sum + v : sum);
        }, 0);
        var round = back > 0 && (status === 'current' || status === 'waiting') ? "round ".concat(back + 1) : '';
        return { id: n.id, label: label, status: status, you: you, note: status === 'skipped' ? 'skipped' : round };
    });
    // Phases are runs of neighbouring stages in graph order, so an unusual graph still reads top to bottom.
    var phases = [];
    for (var _q = 0, steps_1 = steps; _q < steps_1.length; _q++) {
        var st = steps_1[_q];
        var pid = phaseOf(st.id);
        var last = phases[phases.length - 1];
        if (last && last.id === pid)
            last.steps.push(st);
        else
            phases.push({ id: pid, label: PHASE_LABEL[pid], status: 'pending', open: false, steps: [st], summary: '', you: false });
    }
    for (var _r = 0, phases_1 = phases; _r < phases_1.length; _r++) {
        var p = phases_1[_r];
        p.status = phaseStatus(p.steps);
        p.open = p.status === 'current' || (state.stage === null && p === phases[0]);
        p.summary = p.steps.map(function (st) { return st.label; }).join(', ');
        p.you = !p.open && p.steps.some(function (st) { return st.you && st.status === 'pending'; });
    }
    var cur = steps.find(function (st) { return st.id === state.stage; });
    var index = cur ? steps.indexOf(cur) + 1 : 0;
    var triagePassed = state.done.includes('triage') || (state.stage !== null && state.stage !== 'intake' && state.stage !== 'triage');
    var where = index ? " \u00B7 step ".concat(index) : '';
    var progress = state.stage === null ? '' : routeLabel ? "".concat(routeLabel).concat(index ? " \u00B7 step ".concat(index, " of ").concat(steps.length) : '') : "".concat(triagePassed ? 'Route not announced' : 'Route not chosen yet').concat(where);
    var info = state.stage ? STAGE_INFO[state.stage] : undefined;
    var label = (_d = (_c = cur === null || cur === void 0 ? void 0 : cur.label.replace(/ → .*$/, '')) !== null && _c !== void 0 ? _c : state.stage) !== null && _d !== void 0 ? _d : '';
    // Before a route is chosen the next stage is not known yet; the choices under triage say what can come.
    var after = cur && state.route !== null ? steps.slice(steps.indexOf(cur) + 1).find(function (st) { return st.status === 'pending'; }) : undefined;
    var asks = (after === null || after === void 0 ? void 0 : after.you) ? (((_e = STAGE_INFO[after.id]) === null || _e === void 0 ? void 0 : _e.maybe) ? ' · you may be asked' : ' · you will be asked') : '';
    var next = after ? "Next: ".concat(after.label).concat(asks) : null;
    // D52: why this stage runs again.
    var rw = (_f = state.rework) !== null && _f !== void 0 ? _f : null;
    var fromLabel = rw ? ((_h = (_g = graph.nodes.find(function (n) { return n.id === rw.from; })) === null || _g === void 0 ? void 0 : _g.label) !== null && _h !== void 0 ? _h : rw.from) : '';
    var again = !rw
        ? ''
        : rw.kind === 'route'
            ? " \u00B7 route changed from ".concat((_l = (_k = (_j = graph.routes.find(function (r) { return r.id === rw.route; })) === null || _j === void 0 ? void 0 : _j.label) !== null && _k !== void 0 ? _k : rw.route) !== null && _l !== void 0 ? _l : 'another route')
            : " \u00B7 rework after ".concat(fromLabel, ", round ").concat(rw.round).concat(rw.max ? " of ".concat(rw.max) : '');
    var card;
    if (state.stage === null)
        card = { kind: 'idle', heading: 'Not started', body: "Run /".concat(skill, " <task> to start."), next: null };
    else if (state.waiting && state.blocked)
        card = { kind: 'you', heading: "YOUR TURN \u00B7 ".concat(label, " stopped"), body: ctx ? "".concat(state.blocked, ". ").concat(SEE_INBOX) : "".concat(state.blocked, "."), next: null };
    else if (state.waiting)
        card = { kind: 'you', heading: "YOUR TURN \u00B7 ".concat(label), body: ctx && !ctx.mine ? OTHER_SESSION : ((_m = info === null || info === void 0 ? void 0 : info.you) !== null && _m !== void 0 ? _m : ASK_IN_CHAT), next: next };
    else {
        var doing = state.stage === 'triage' && routeLabel ? "Route chosen: ".concat(routeLabel) : ((_o = info === null || info === void 0 ? void 0 : info.doing) !== null && _o !== void 0 ? _o : 'Working');
        card = { kind: 'now', heading: "Now \u00B7 ".concat(label), body: "".concat(doing).concat(state.actor ? " (".concat(state.actor, ")") : '').concat(again), next: next };
    }
    var choices = state.route === null && !triagePassed && graph.routes.length ? "Next: ".concat(joinOr(graph.routes.map(function (r) { return r.label; }))) : null;
    var task = ctx ? taskLine(ctx) : null;
    var elsewhere = (ctx === null || ctx === void 0 ? void 0 : ctx.picked)
        ? (ctx.holder ? "Held by session ".concat(ctx.holder.slice(0, 8), " \u00B7 view only") : 'No session holds it · view only')
        : ctx && !ctx.mine && ctx.holder ? "Continued in session ".concat(ctx.holder.slice(0, 8), " \u00B7 /bake-floor") : null;
    var spec = (ctx === null || ctx === void 0 ? void 0 : ctx.spec) ? "Spec: ".concat(ctx.spec) : null;
    return { title: "bake \u00B7 ".concat(state.project, " \u00B7 ").concat(skill), stage: state.stage === null ? null : label, progress: progress, card: card, phases: phases, choices: choices, offRoute: offRoute, task: task, elsewhere: elsewhere, spec: spec };
}
function progressSummary(graph, view, opts) {
    var _a, _b;
    var state = (_a = view.state) !== null && _a !== void 0 ? _a : (0, types_ts_1.emptyState)((_b = view.holder) !== null && _b !== void 0 ? _b : '', opts.project, 0);
    var m = paneModel(graph, state, opts.skill);
    var turn = state.stage !== null && state.waiting ? (state.blocked ? 'stopped' : 'waiting') : null;
    var tf = view.taskFiles;
    return {
        id: view.id,
        project: opts.project,
        title: opts.specTitle || view.specId || view.title || opts.fallbackTitle || view.id,
        stage: m.stage,
        progress: m.progress,
        turn: turn,
        files: tf ? { done: Math.min(tf.done.length, tf.total), total: tf.total } : null,
        holder: view.holder,
        mode: view.mode,
        updatedAt: view.updatedAt,
    };
}
var TURN_RANK = { stopped: 0, waiting: 1 };
// Stopped, then waiting, then the rest; the most recent first inside each group. Returns a new array.
function sortSummaries(list) {
    var rank = function (s) { return (s.turn ? TURN_RANK[s.turn] : 2); };
    return __spreadArray([], list, true).sort(function (a, b) { return rank(a) - rank(b) || b.updatedAt - a.updatedAt; });
}
// Two lines: what stage and whose turn (bold), then where on the route and which task (dim). `project`
// adds the project name to the id (the floor spans projects; the pick list does not).
function summaryLines(s, opts) {
    var _a;
    var stage = (_a = s.stage) !== null && _a !== void 0 ? _a : 'Not started';
    var head = s.turn === 'stopped'
        ? { text: "\u23F8 YOUR TURN \u00B7 ".concat(stage, " stopped \u00B7 ").concat(s.title), bold: true, color: 'yellow' }
        : s.turn === 'waiting'
            ? { text: "\u23F8 YOUR TURN \u00B7 ".concat(stage, " \u00B7 ").concat(s.title), bold: true, color: 'yellow' }
            : { text: s.stage === null ? "\u25CB Not started \u00B7 ".concat(s.title) : "\u25CF ".concat(s.stage, " \u00B7 ").concat(s.title), bold: true };
    var parts = [
        s.progress,
        s.files ? "tasks ".concat(s.files.done, " of ").concat(s.files.total) : '',
        opts.project ? "".concat(s.project, "/").concat(s.id) : s.id,
        s.holder ? "session ".concat(s.holder.slice(0, 8)) : '',
    ].filter(Boolean);
    return [head, { text: parts.join(' · '), dim: true }];
}
function paneResources(task, roots) {
    var out = [{ label: 'Task record', kind: 'path', target: roots.taskDir }];
    if (task.specId) {
        var at = roots.locate(task.specId);
        if (at)
            out.push({ label: 'Spec', kind: 'path', target: at.spec });
        out.push({ label: 'Brief', kind: 'path', target: "".concat(roots.specStatus, "/").concat(task.specId, "/brief.md") });
        if (at === null || at === void 0 ? void 0 : at.tasks)
            out.push({ label: 'Tasks', kind: 'path', target: at.tasks });
    }
    if (task.branch)
        out.push({ label: "Branch ".concat(task.branch), kind: 'copy', target: task.branch });
    if (task.pr)
        out.push({ label: 'Pull request', kind: 'url', target: task.pr });
    return out;
}
// D54: HOME at the start of a path becomes `~`, so a notice does not show the person's home path.
function shortPath(path, home) {
    if (!home)
        return path;
    if (path === home)
        return '~';
    return path.startsWith(home + '/') ? '~' + path.slice(home.length) : path;
}
// D54: the one-line notice after a resource button copies (or fails to copy) its text.
function copyNotice(r, result, home) {
    if (!result.isCopied)
        return "Could not copy (".concat(result.reason || 'error', "). ").concat(r.label, ": ").concat(shortPath(r.target, home));
    if (r.kind === 'copy')
        return "Copied ".concat(r.label);
    if (r.kind === 'url')
        return "Copied ".concat(r.label, " link: ").concat(r.target);
    return "Copied ".concat(r.label, " path: ").concat(shortPath(r.target, home));
}
// D54: what a remote pane chip shows for a resource. Nothing is read; the meta comes from the target.
function resourceChip(r) {
    var _a;
    if (r.kind === 'copy')
        return { badge: 'GIT', tone: 'green', title: 'Branch', meta: r.target };
    if (r.kind === 'url') {
        var num = (_a = /\/(\d+)\/?$/.exec(r.target)) === null || _a === void 0 ? void 0 : _a[1];
        return { badge: 'PR', tone: 'blue', title: r.label, meta: num ? "#".concat(num) : 'link' };
    }
    if (r.label === 'Spec' || r.label === 'Brief')
        return { badge: 'MD', tone: 'magenta', title: r.label, meta: r.label === 'Spec' ? 'spec.md' : 'brief.md' };
    if (r.label === 'Tasks' || r.label === 'Task record')
        return { badge: 'DIR', tone: 'yellow', title: r.label, meta: 'folder' };
    return { badge: 'FILE', tone: 'cyan', title: r.label, meta: r.target.replace(/\/+$/, '').split('/').pop() || r.target };
}
function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
var MARK = { done: '✓', current: '●', waiting: '⏸', skipped: '–', pending: '○', 'off-route': ' ' };
var TERM_COLOR = { done: 'green', current: 'blue', waiting: 'yellow' };
function wrap(text, chars) {
    var out = [];
    var cur = '';
    for (var _i = 0, _a = text.split(' '); _i < _a.length; _i++) {
        var w = _a[_i];
        if (cur && __spreadArray([], (cur + ' ' + w), true).length > chars) {
            out.push(cur);
            cur = w;
        }
        else
            cur = cur ? cur + ' ' + w : w;
    }
    if (cur)
        out.push(cur);
    return out;
}
function clip(text, chars) {
    var cs = __spreadArray([], text, true);
    return cs.length <= chars ? text : cs.slice(0, Math.max(1, chars - 1)).join('') + '…';
}
// One logical line, wrapped to the pane width; continuation lines keep the first line's indent.
function push(lines, cols, line) {
    var indent = /^ */.exec(line.text)[0];
    var parts = wrap(line.text.slice(indent.length), Math.max(12, cols - indent.length));
    for (var _i = 0, parts_1 = parts; _i < parts_1.length; _i++) {
        var part = parts_1[_i];
        lines.push(__assign(__assign({}, line), { text: indent + part }));
    }
}
// Left part, then the right column ("you", "skipped") after at least two spaces, or on its own line.
function row(left, right, cols) {
    if (!right)
        return [left];
    var width = Math.max(30, __spreadArray([], left, true).length + 2);
    if (width + right.length <= cols)
        return [left.padEnd(width) + right];
    return [clip(left, cols - right.length - 2).padEnd(cols - right.length) + right];
}
function renderLines(m, cols) {
    if (cols === void 0) { cols = 48; }
    var lines = [];
    push(lines, cols, { text: m.title, bold: true });
    // D54: the spec line is never wrapped; a long title is cut to the pane width.
    if (m.spec)
        lines.push({ text: clip(m.spec, cols) });
    if (m.task)
        push(lines, cols, { text: m.task });
    if (m.elsewhere)
        push(lines, cols, { text: m.elsewhere, color: 'yellow' });
    if (m.progress)
        push(lines, cols, { text: m.progress, dim: true });
    lines.push({ text: '' });
    var mark = m.card.kind === 'you' ? '⏸' : m.card.kind === 'now' ? '●' : '○';
    var color = m.card.kind === 'you' ? 'yellow' : m.card.kind === 'now' ? 'blue' : undefined;
    push(lines, cols, { text: "".concat(mark, " ").concat(m.card.heading), color: color, bold: true });
    push(lines, cols, { text: "  ".concat(m.card.body) });
    if (m.card.next)
        push(lines, cols, { text: "  ".concat(m.card.next), dim: true });
    lines.push({ text: '' });
    for (var _i = 0, _a = m.phases; _i < _a.length; _i++) {
        var p = _a[_i];
        var active = p.status === 'current';
        for (var _b = 0, _c = row("  ".concat(MARK[p.status], " ").concat(p.label), p.you ? 'you' : '', cols); _b < _c.length; _b++) {
            var t = _c[_b];
            lines.push({ text: t, color: TERM_COLOR[p.status], bold: active, dim: !active && p.status !== 'done' });
        }
        if (!p.open) {
            push(lines, cols, { text: "      ".concat(p.summary), dim: true });
            continue;
        }
        for (var _d = 0, _e = p.steps; _d < _e.length; _d++) {
            var st = _e[_d];
            var on = st.status === 'current' || st.status === 'waiting';
            for (var _f = 0, _g = row("    ".concat(MARK[st.status], " ").concat(st.label), st.note || (st.you ? 'you' : ''), cols); _f < _g.length; _f++) {
                var t = _g[_f];
                lines.push({ text: t, color: TERM_COLOR[st.status], bold: on, dim: st.status === 'skipped' || st.status === 'pending' });
            }
            if (st.id === 'triage' && m.choices)
                push(lines, cols, { text: "      ".concat(m.choices), dim: true });
        }
    }
    if (m.offRoute.length)
        push(lines, cols, { text: "  Not on this route: ".concat(m.offRoute.join(', ')), dim: true });
    return lines;
}
// Desktop: a vertical stepper. Every text uses currentColor, so it keeps the theme's contrast in light and
// dark; secondary text is the same colour at lower opacity. Colour marks only the shapes, and each state
// also has its own shape (check, ring, pause sign, dashed circle) and word.
var C = { done: '#2f9e6b', current: '#3b82f6', waiting: '#c27803', muted: '#8a919c', line: 'rgba(138,145,156,0.45)' };
var SOFT = 'fill="currentColor" fill-opacity="0.66"';
var CHAR = 0.56; // average glyph width as a share of the font size, for wrapping and shortening
function fit(text, width, size) {
    return clip(text, Math.floor(width / (size * CHAR)));
}
function marker(status, cx, cy) {
    var r = 7;
    switch (status) {
        case 'done':
            return "<circle cx=\"".concat(cx, "\" cy=\"").concat(cy, "\" r=\"").concat(r, "\" fill=\"").concat(C.done, "\"/><path d=\"M").concat(cx - 3.2, " ").concat(cy + 0.2, " l2.2 2.3 l4.2 -4.6\" fill=\"none\" stroke=\"#fff\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>");
        case 'current':
            return "<circle cx=\"".concat(cx, "\" cy=\"").concat(cy, "\" r=\"").concat(r, "\" fill=\"none\" stroke=\"").concat(C.current, "\" stroke-width=\"2\"/><circle cx=\"").concat(cx, "\" cy=\"").concat(cy, "\" r=\"3.2\" fill=\"").concat(C.current, "\"/>");
        case 'waiting':
            return "<circle cx=\"".concat(cx, "\" cy=\"").concat(cy, "\" r=\"").concat(r + 1, "\" fill=\"").concat(C.waiting, "\"/><rect x=\"").concat(cx - 3, "\" y=\"").concat(cy - 3.5, "\" width=\"2.2\" height=\"7\" rx=\"0.6\" fill=\"#fff\"/><rect x=\"").concat(cx + 0.8, "\" y=\"").concat(cy - 3.5, "\" width=\"2.2\" height=\"7\" rx=\"0.6\" fill=\"#fff\"/>");
        case 'skipped':
            return "<circle cx=\"".concat(cx, "\" cy=\"").concat(cy, "\" r=\"").concat(r - 1, "\" fill=\"none\" stroke=\"").concat(C.muted, "\" stroke-dasharray=\"2 2\"/><line x1=\"").concat(cx - 3, "\" y1=\"").concat(cy, "\" x2=\"").concat(cx + 3, "\" y2=\"").concat(cy, "\" stroke=\"").concat(C.muted, "\" stroke-width=\"1.4\"/>");
        default:
            return "<circle cx=\"".concat(cx, "\" cy=\"").concat(cy, "\" r=\"").concat(r - 1, "\" fill=\"none\" stroke=\"").concat(C.muted, "\" stroke-width=\"1.4\"/>");
    }
}
function renderSvg(m, width) {
    if (width === void 0) { width = 360; }
    var x = 14;
    var inner = width - x * 2;
    var parts = [];
    var text = function (tx, ty, size, body, extra) {
        if (extra === void 0) { extra = ''; }
        return "<text x=\"".concat(tx, "\" y=\"").concat(ty, "\" font-size=\"").concat(size, "\" ").concat(extra.includes('fill-opacity') ? '' : 'fill="currentColor" ').concat(extra, ">").concat(esc(body), "</text>");
    };
    var y = 20;
    parts.push(text(x, y, 13, fit(m.title, inner, 13), 'font-weight="600"'));
    y += 17;
    if (m.spec) {
        parts.push(text(x, y, 12, fit(m.spec, inner, 12)));
        y += 16;
    }
    if (m.task) {
        parts.push(text(x, y, 12, fit(m.task, inner, 12)));
        y += 16;
    }
    if (m.elsewhere) {
        parts.push(text(x, y, 11.5, fit(m.elsewhere, inner, 11.5), "fill=\"".concat(C.waiting, "\" font-weight=\"600\"")));
        y += 15;
    }
    if (m.progress) {
        parts.push(text(x, y, 11.5, fit(m.progress, inner, 11.5), SOFT));
        y += 14;
    }
    else
        y -= 4;
    // The card: what is happening now, or what the person must do.
    var accent = m.card.kind === 'you' ? C.waiting : m.card.kind === 'now' ? C.current : C.muted;
    var textW = inner - 24;
    var heading = wrap((m.card.kind === 'you' ? '⏸ ' : '') + m.card.heading, Math.floor(textW / (12.5 * CHAR)));
    var body = wrap(m.card.body, Math.floor(textW / (11.5 * CHAR)));
    var nextLines = m.card.next ? wrap(m.card.next, Math.floor(textW / (11 * CHAR))) : [];
    var cardH = 14 + heading.length * 16 + body.length * 15 + (nextLines.length ? 6 + nextLines.length * 14 : 0) + 6;
    var tint = m.card.kind === 'you' ? 'rgba(194,120,3,0.14)' : m.card.kind === 'now' ? 'rgba(59,130,246,0.10)' : 'rgba(138,145,156,0.10)';
    parts.push("<rect x=\"".concat(x, "\" y=\"").concat(y, "\" width=\"").concat(inner, "\" height=\"").concat(cardH, "\" rx=\"8\" fill=\"").concat(tint, "\" stroke=\"").concat(accent, "\" stroke-opacity=\"0.6\"/>"));
    parts.push("<rect x=\"".concat(x, "\" y=\"").concat(y, "\" width=\"").concat(m.card.kind === 'you' ? 6 : 4, "\" height=\"").concat(cardH, "\" rx=\"2\" fill=\"").concat(accent, "\"/>"));
    var cy = y + 19;
    for (var _i = 0, heading_1 = heading; _i < heading_1.length; _i++) {
        var l = heading_1[_i];
        parts.push(text(x + 16, cy, 12.5, l, 'font-weight="700"'));
        cy += 16;
    }
    for (var _a = 0, body_1 = body; _a < body_1.length; _a++) {
        var l = body_1[_a];
        parts.push(text(x + 16, cy + 1, 11.5, l));
        cy += 15;
    }
    cy += 5;
    for (var _b = 0, nextLines_1 = nextLines; _b < nextLines_1.length; _b++) {
        var l = nextLines_1[_b];
        parts.push(text(x + 16, cy + 1, 11, l, SOFT));
        cy += 14;
    }
    y += cardH + 18;
    // The stepper: one row per phase, the current phase opened into its steps, one line through every marker.
    var mx = x + 10;
    var pill = 34;
    var tops = [];
    var rows = [];
    var youPill = function (py, on) {
        var c = on ? C.waiting : C.muted;
        return "<rect x=\"".concat(width - x - pill, "\" y=\"").concat(py - 8, "\" width=\"").concat(pill, "\" height=\"16\" rx=\"8\" fill=\"").concat(on ? 'rgba(194,120,3,0.16)' : 'none', "\" stroke=\"").concat(c, "\" stroke-width=\"1\"/>").concat(text(width - x - pill / 2, py + 3.5, 10, 'you', "text-anchor=\"middle\"".concat(on ? ' font-weight="700"' : '')));
    };
    for (var _c = 0, _d = m.phases; _c < _d.length; _c++) {
        var p = _d[_c];
        var py = y + 8;
        tops.push(py);
        var head = p.status === 'current' ? 'font-weight="700" letter-spacing="0.8"' : "font-weight=\"700\" letter-spacing=\"0.8\" ".concat(SOFT);
        rows.push("<g data-phase=\"".concat(esc(p.id), "\">").concat(marker(p.status, mx, py)).concat(text(mx + 16, py + 4, 11, p.label, head)));
        if (p.you)
            rows.push(youPill(py, false));
        rows.push('</g>');
        y += 24;
        if (!p.open) {
            for (var _e = 0, _f = wrap(p.summary, Math.floor((width - mx - 16 - x) / (11.5 * CHAR))); _e < _f.length; _e++) {
                var l = _f[_e];
                rows.push(text(mx + 16, y, 11.5, l, SOFT));
                y += 15;
            }
            y += 8;
            continue;
        }
        for (var _g = 0, _h = p.steps; _g < _h.length; _g++) {
            var st = _h[_g];
            var sy = y + 6;
            var on = st.status === 'current' || st.status === 'waiting';
            var right = st.note ? st.note.length * 11 * CHAR + 8 : st.you ? pill + 8 : 0;
            var lx = mx + 38;
            var label = fit(st.label, width - x - lx - right, 12.5);
            rows.push("<g data-step=\"".concat(esc(st.id), "\">").concat(marker(st.status, mx + 22, sy)));
            rows.push(text(lx, sy + 4, 12.5, label, on ? 'font-weight="700"' : st.status === 'skipped' || st.status === 'pending' ? SOFT : ''));
            if (st.note)
                rows.push(text(width - x, sy + 4, 11, st.note, "text-anchor=\"end\" ".concat(SOFT)));
            else if (st.you)
                rows.push(youPill(sy, st.status === 'waiting'));
            rows.push('</g>');
            y += 24;
            if (st.id === 'triage' && m.choices) {
                for (var _j = 0, _k = wrap(m.choices, Math.floor((width - lx - x) / (11 * CHAR))); _j < _k.length; _j++) {
                    var l = _k[_j];
                    rows.push(text(lx, y, 11, l, SOFT));
                    y += 15;
                }
                y += 1;
            }
        }
        y += 6;
    }
    if (tops.length > 1)
        parts.push("<line x1=\"".concat(mx, "\" y1=\"").concat(tops[0], "\" x2=\"").concat(mx, "\" y2=\"").concat(tops[tops.length - 1], "\" stroke=\"").concat(C.line, "\" stroke-width=\"1.5\"/>"));
    parts.push.apply(parts, rows);
    if (m.offRoute.length) {
        for (var _l = 0, _m = wrap("Not on this route: ".concat(m.offRoute.join(', ')), Math.floor(inner / (11 * CHAR))); _l < _m.length; _l++) {
            var l = _m[_l];
            parts.push(text(x, y + 4, 11, l, SOFT));
            y += 15;
        }
    }
    var h = y + 10;
    return "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"".concat(width, "\" height=\"").concat(h, "\" viewBox=\"0 0 ").concat(width, " ").concat(h, "\" font-family=\"-apple-system, system-ui, sans-serif\">").concat(parts.join(''), "</svg>");
}
function renderFloorLines(f) {
    var lines = [{ text: 'factory floor', bold: true }];
    if (!f.tasks.length)
        lines.push({ text: '  no tasks', dim: true });
    var _loop_2 = function (s) {
        var t = f.tasks.find(function (x) { return x.summary === s; });
        var _d = summaryLines(s, { project: true }), head = _d[0], sub = _d[1];
        lines.push(__assign(__assign({}, head), { text: '  ' + head.text }));
        lines.push(__assign(__assign({}, sub), { text: "    ".concat(sub.text, " \u00B7 ").concat(t.status).concat(t.mode === 'unattended' ? ' · unattended' : '') }));
    };
    // Two lines each, stopped and waiting first across every project, then the status.
    for (var _i = 0, _a = sortSummaries(f.tasks.map(function (t) { return t.summary; })); _i < _a.length; _i++) {
        var s = _a[_i];
        _loop_2(s);
    }
    var blocking = f.items.filter(function (i) { return i.blocking; });
    var other = f.items.filter(function (i) { return !i.blocking; });
    lines.push({ text: "inbox: ".concat(blocking.length, " blocking, ").concat(other.length, " other"), bold: true });
    for (var _b = 0, blocking_1 = blocking; _b < blocking_1.length; _b++) {
        var i = blocking_1[_b];
        lines.push({ text: "  ! ".concat(i.project, "/").concat(i.id, "  ").concat(i.kind, ": ").concat(i.title), color: 'yellow', bold: true });
    }
    for (var _c = 0, other_1 = other; _c < other_1.length; _c++) {
        var i = other_1[_c];
        lines.push({ text: "  \u00B7 ".concat(i.project, "/").concat(i.id, "  ").concat(i.kind, ": ").concat(i.title) });
    }
    return lines;
}
function renderFloorSvg(f, width) {
    if (width === void 0) { width = 420; }
    var lines = renderFloorLines(f);
    var colorOf = function (c) {
        return c === 'blue' ? '#3b6fe0' : c === 'yellow' ? '#d98a1c' : c === 'green' ? '#2f9e6b' : 'currentColor';
    };
    var rows = lines.map(function (l, i) {
        return "<text x=\"12\" y=\"".concat(22 + i * 18, "\" font-size=\"12\" fill=\"").concat(l.dim ? '#8a919c' : colorOf(l.color), "\"").concat(l.bold ? ' font-weight="600"' : '', ">").concat(esc(l.text), "</text>");
    });
    var h = 30 + lines.length * 18;
    return "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"".concat(width, "\" height=\"").concat(h, "\" viewBox=\"0 0 ").concat(width, " ").concat(h, "\" font-family=\"-apple-system, system-ui, sans-serif\">").concat(rows.join(''), "</svg>");
}
