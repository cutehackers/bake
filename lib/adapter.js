"use strict";
// Adapter selection, the project key (D30), schema checks, and the built-in /bake adapter (§4.7).
// Pure.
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
exports.BAKE_STAGE_MAP = exports.BAKE_AGENT_RULES = exports.ASK_RULES = exports.BAKE_GRAPH = void 0;
exports.remoteMatches = remoteMatches;
exports.normalizeRemote = normalizeRemote;
exports.repoNameFromRemote = repoNameFromRemote;
exports.selectAdapter = selectAdapter;
exports.projectKey = projectKey;
exports.sanitizeKey = sanitizeKey;
exports.validateAdapter = validateAdapter;
exports.artifactMatches = artifactMatches;
exports.builtinAdapter = builtinAdapter;
exports.effectiveAdapter = effectiveAdapter;
var types_ts_1 = require("./types.ts");
var speclayout_ts_1 = require("./speclayout.ts");
// Glob-like pattern for match.remote: "*" matches any run of characters.
function remoteMatches(pattern, remote) {
    var re = new RegExp('^' + pattern.split('*').map(escapeRegex).join('.*') + '$', 'i');
    return re.test(normalizeRemote(remote)) || re.test(remote);
}
function escapeRegex(s) {
    return s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}
// git@github.com:org/repo.git and https://github.com/org/repo -> github.com/org/repo
function normalizeRemote(remote) {
    var r = remote.trim();
    r = r.replace(/^[a-z+]+:\/\//i, '');
    r = r.replace(/^[^@/]+@/, '');
    r = r.replace(/^([^/:]+):(?!\d)/, '$1/');
    r = r.replace(/\.git$/, '');
    r = r.replace(/\/+$/, '');
    return r;
}
function repoNameFromRemote(remote) {
    var parts = normalizeRemote(remote).split('/');
    return parts[parts.length - 1] || '';
}
// D92: a remote pattern first, then `match.path` against the main worktree (a repository without origin).
function selectAdapter(adapters, ctx) {
    var _a, _b;
    var remote = ctx.remote;
    if (remote) {
        for (var _i = 0, adapters_1 = adapters; _i < adapters_1.length; _i++) {
            var a = adapters_1[_i];
            if (((_a = a.match) === null || _a === void 0 ? void 0 : _a.remote) && remoteMatches(a.match.remote, remote))
                return a;
        }
    }
    var main = trimSlash(ctx.mainWorktree);
    return (_b = adapters.find(function (a) { var _a; return ((_a = a.match) === null || _a === void 0 ? void 0 : _a.path) && trimSlash(a.match.path) === main; })) !== null && _b !== void 0 ? _b : null;
}
function trimSlash(p) {
    return p.length > 1 ? p.replace(/\/+$/, '') : p;
}
// D30: adapter project, else origin repo name, else the main worktree folder name.
function projectKey(adapter, ctx) {
    if (adapter)
        return adapter.project;
    if (ctx.remote) {
        var name_1 = repoNameFromRemote(ctx.remote);
        if (name_1)
            return sanitizeKey(name_1);
    }
    var segs = ctx.mainWorktree.replace(/\/+$/, '').split('/');
    return sanitizeKey(segs[segs.length - 1] || 'unknown');
}
function sanitizeKey(name) {
    return name.replace(/[^A-Za-z0-9._-]/g, '-').replace(/^-+|-+$/g, '') || 'unknown';
}
function validateAdapter(value) {
    var errs = [];
    var a = value;
    if (!a || typeof a !== 'object')
        return [{ path: '', message: 'adapter must be an object' }];
    if (typeof a.project !== 'string' || !/^[A-Za-z0-9._-]+$/.test(a.project)) {
        errs.push({ path: 'project', message: 'project must be a non-empty key of [A-Za-z0-9._-]' });
    }
    if (a.status !== 'approved' && a.status !== 'inferred') {
        errs.push({ path: 'status', message: 'status must be "approved" or "inferred"' });
    }
    if (a.match !== undefined) {
        var m = a.match;
        if (!m || typeof m !== 'object' || Array.isArray(m) || (m.remote === undefined && m.path === undefined)) {
            errs.push({ path: 'match', message: 'match must have remote or path' });
        }
        else {
            if (m.remote !== undefined && typeof m.remote !== 'string')
                errs.push({ path: 'match.remote', message: 'match.remote must be a string' });
            if (m.path !== undefined && (typeof m.path !== 'string' || !m.path.startsWith('/')))
                errs.push({ path: 'match.path', message: 'match.path must be an absolute path' });
        }
    }
    // D93: a specs_dir with no fixed folder would make the whole repository the edit scope of unattended runs.
    if (a.specs_dir !== undefined) {
        if (typeof a.specs_dir !== 'string')
            errs.push({ path: 'specs_dir', message: 'must be a non-empty string' });
        else if (!(0, speclayout_ts_1.hasFixedFolder)(a.specs_dir.replace(/^\/+/, '')))
            errs.push({ path: 'specs_dir', message: 'must start with a fixed folder' });
    }
    if (a.skill !== undefined && typeof a.skill !== 'string') {
        errs.push({ path: 'skill', message: 'skill must be a string' });
    }
    if (!Array.isArray(a.stage_map)) {
        errs.push({ path: 'stage_map', message: 'stage_map must be an array' });
    }
    else {
        a.stage_map.forEach(function (r, i) { return errs.push.apply(errs, validateRule(r, "stage_map[".concat(i, "]"))); });
    }
    // Without a skill, /bake's built-in graph is used, so the graph may be empty.
    var needsGraph = typeof a.skill === 'string';
    if (!a.graph || !Array.isArray(a.graph.nodes) || (needsGraph && a.graph.nodes.length === 0)) {
        errs.push({ path: 'graph.nodes', message: needsGraph ? 'graph.nodes must be a non-empty array when skill is set' : 'graph.nodes must be an array' });
    }
    else {
        a.graph.nodes.forEach(function (n, i) {
            if (!(0, types_ts_1.isStageId)(n.id))
                errs.push({ path: "graph.nodes[".concat(i, "].id"), message: "unknown stage id \"".concat(n.id, "\"") });
            if (typeof n.label !== 'string')
                errs.push({ path: "graph.nodes[".concat(i, "].label"), message: 'label must be a string' });
        });
        if (!Array.isArray(a.graph.routes))
            errs.push({ path: 'graph.routes', message: 'graph.routes must be an array' });
        if (a.graph.cycles !== undefined) {
            if (!Array.isArray(a.graph.cycles))
                errs.push({ path: 'graph.cycles', message: 'graph.cycles must be an array' });
            else
                a.graph.cycles.forEach(function (e, i) {
                    if (!(0, types_ts_1.isStageId)(e === null || e === void 0 ? void 0 : e.from) || !(0, types_ts_1.isStageId)(e === null || e === void 0 ? void 0 : e.to))
                        errs.push({ path: "graph.cycles[".concat(i, "]"), message: 'from and to must be stage ids' });
                });
        }
        if (a.graph.rework !== undefined) {
            if (!Array.isArray(a.graph.rework))
                errs.push({ path: 'graph.rework', message: 'graph.rework must be an array' });
            else
                a.graph.rework.forEach(function (e, i) {
                    if (!(0, types_ts_1.isStageId)(e === null || e === void 0 ? void 0 : e.from) || !(0, types_ts_1.isStageId)(e === null || e === void 0 ? void 0 : e.to))
                        errs.push({ path: "graph.rework[".concat(i, "]"), message: 'from and to must be stage ids' });
                    if ((e === null || e === void 0 ? void 0 : e.max) !== undefined && !(Number.isInteger(e.max) && e.max > 0))
                        errs.push({ path: "graph.rework[".concat(i, "].max"), message: 'max must be a positive integer' });
                });
        }
    }
    if (a.verify !== undefined) {
        if (typeof a.verify.command !== 'string')
            errs.push({ path: 'verify.command', message: 'must be a string' });
        if (typeof a.verify.approved !== 'boolean')
            errs.push({ path: 'verify.approved', message: 'must be a boolean' });
        if (a.verify.test_count !== undefined && !isRegex(a.verify.test_count)) {
            errs.push({ path: 'verify.test_count', message: 'must be a valid regex' });
        }
    }
    if (a.git !== undefined) {
        if (!Array.isArray(a.git.allowed_remotes))
            errs.push({ path: 'git.allowed_remotes', message: 'must be an array' });
        if (!Array.isArray(a.git.sensitive_paths))
            errs.push({ path: 'git.sensitive_paths', message: 'must be an array' });
    }
    if (a.worktree !== undefined) {
        if (typeof a.worktree.create !== 'string')
            errs.push({ path: 'worktree.create', message: 'must be a string' });
        if (typeof a.worktree.dispose !== 'string')
            errs.push({ path: 'worktree.dispose', message: 'must be a string' });
        if (a.worktree.branch !== undefined && !/\{(slug|task)\}/.test(a.worktree.branch))
            errs.push({ path: 'worktree.branch', message: 'must contain {slug} or {task}' });
    }
    if (a.headless !== undefined && !Array.isArray(a.headless.allowed_tools)) {
        errs.push({ path: 'headless.allowed_tools', message: 'must be an array' });
    }
    else if (a.headless) {
        // Edit and Write are scoped by bake (worktree and specs, D41); a prefixed rule would escape that.
        a.headless.allowed_tools.forEach(function (t, i) {
            if (/^(Edit|Write|MultiEdit|NotebookEdit)\(/.test(t))
                errs.push({ path: "headless.allowed_tools[".concat(i, "]"), message: 'Edit and Write take no path here; bake scopes them to the worktree' });
        });
    }
    if (a.limits !== undefined) {
        for (var _i = 0, _a = ['concurrent', 'task_minutes', 'daily_tasks', 'daily_tokens']; _i < _a.length; _i++) {
            var k = _a[_i];
            var v = a.limits[k];
            if (v !== undefined && (!Number.isInteger(v) || v < 1)) {
                errs.push({ path: "limits.".concat(k), message: 'must be a positive integer' });
            }
        }
    }
    if (a.project_layer !== undefined && !Array.isArray(a.project_layer.proposal_paths)) {
        errs.push({ path: 'project_layer.proposal_paths', message: 'must be an array' });
    }
    // D68: an invalid pattern is not an error here (it would drop the whole adapter); it matches nothing.
    if (a.artifacts !== undefined) {
        if (!a.artifacts || typeof a.artifacts !== 'object' || Array.isArray(a.artifacts)) {
            errs.push({ path: 'artifacts', message: 'must be an object' });
        }
        else {
            for (var _b = 0, _c = ['spec', 'tasks']; _b < _c.length; _b++) {
                var k = _c[_b];
                if (a.artifacts[k] !== undefined && typeof a.artifacts[k] !== 'string')
                    errs.push({ path: "artifacts.".concat(k), message: 'must be a string' });
            }
        }
    }
    // spec 2026-11-12 F7: a bad template drops the adapter, like any other error. Old fields beside it are not errors.
    if (a.layout !== undefined)
        errs.push.apply(errs, (0, speclayout_ts_1.validateLayout)(a.layout));
    return errs;
}
// D68: does a repo-relative path match an `artifacts` pattern? A missing or invalid pattern matches nothing.
function artifactMatches(pattern, relPath) {
    if (typeof pattern !== 'string')
        return false;
    try {
        return new RegExp(pattern).test(relPath);
    }
    catch (_a) {
        return false;
    }
}
function isRegex(s) {
    if (typeof s !== 'string')
        return false;
    try {
        new RegExp(s);
        return true;
    }
    catch (_a) {
        return false;
    }
}
function validateRule(r, path) {
    var errs = [];
    if (!['prompt', 'pre', 'post', 'subagent_stop'].includes(r === null || r === void 0 ? void 0 : r.on)) {
        errs.push({ path: "".concat(path, ".on"), message: 'on must be prompt | pre | post | subagent_stop' });
    }
    if (r.stage !== undefined && !(0, types_ts_1.isStageId)(r.stage))
        errs.push({ path: "".concat(path, ".stage"), message: "unknown stage id \"".concat(r.stage, "\"") });
    if (r.match !== undefined && !isRegex(r.match))
        errs.push({ path: "".concat(path, ".match"), message: 'invalid regex' });
    if (r.tool !== undefined && !isRegex(r.tool))
        errs.push({ path: "".concat(path, ".tool"), message: 'invalid regex' });
    if (r.force_route !== undefined && typeof r.force_route !== 'boolean' && !(Array.isArray(r.force_route) && r.force_route.every(function (x) { return typeof x === 'string'; }))) {
        errs.push({ path: "".concat(path, ".force_route"), message: 'force_route must be true, false or a list of route ids' });
    }
    if (r.when !== undefined) {
        for (var _i = 0, _a = r.when; _i < _a.length; _i++) {
            var w = _a[_i];
            if (w !== 'none' && !(0, types_ts_1.isStageId)(w))
                errs.push({ path: "".concat(path, ".when"), message: "unknown stage id \"".concat(w, "\"") });
        }
    }
    return errs;
}
// The built-in graph and stage map used by /bake (no adapter, or an adapter without `skill`).
exports.BAKE_GRAPH = {
    routes: [
        { id: 'direct', label: 'Direct' },
        { id: 'design-first', label: 'Design-first' },
        { id: 'research-first', label: 'Research-first' },
    ],
    branch_after: 'triage',
    nodes: [
        { id: 'intake', label: 'Intake' },
        { id: 'triage', label: 'Triage' },
        { id: 'research', label: 'Research', routes: ['research-first'] },
        { id: 'interview', label: 'Interview', routes: ['design-first', 'research-first'] },
        { id: 'spec', label: 'Spec', routes: ['design-first', 'research-first'] },
        { id: 'spec-review', label: 'Spec review', routes: ['design-first', 'research-first'] },
        { id: 'slice', label: 'Task breakdown', routes: ['design-first', 'research-first'] },
        { id: 'plan', label: 'Plan' },
        { id: 'implement', label: 'Implementation' },
        { id: 'accept', label: 'Acceptance' },
        { id: 'verify', label: 'Verification' },
        { id: 'review', label: 'Code review' },
        { id: 'handoff', label: 'Handoff' },
    ],
    // D52: the moves back /bake expects. Review rework stops after three rounds (§8).
    rework: [
        { from: 'spec-review', to: 'spec' },
        { from: 'slice', to: 'spec' },
        { from: 'accept', to: 'implement' },
        { from: 'verify', to: 'implement' },
        { from: 'review', to: 'implement', max: 3 },
        { from: 'handoff', to: 'implement' },
        // A stopped handoff is fixed by verifying or reviewing the commit again.
        { from: 'handoff', to: 'verify' },
        { from: 'handoff', to: 'review' },
    ],
};
var AGENT = function (name) { return "^(?:[\\w-]+:)?".concat(name, "$"); };
// A bake command at the start of the command line (optionally `node <path>/bake.ts`), so text inside a
// quoted argument such as a question never matches.
var BAKE_CMD = '^\\s*(?:node\\s+\\S*/)?(?:\\S*/)?bake(?:\\.ts)?\\s+';
// Waits that are the same for every skill: unattended questions (D26), and the merge once a pull request
// opened (stage.ts postInput sets _pr_opened).
exports.ASK_RULES = [
    { on: 'pre', tool: 'Bash', field: 'command', match: "".concat(BAKE_CMD, "ask(?:\\s|$)"), wait: 'start' },
    { on: 'prompt', match: '^Answer to your question', wait: 'end' },
    { on: 'post', tool: 'Bash', field: '_pr_opened', match: '.', stage: 'handoff', wait: 'start' },
    { on: 'post', tool: 'Bash', field: '_handoff_stopped', match: '^(.+)$', stage: 'handoff', wait: 'start', blocked: '$1' },
];
// bake's own agents (D69: also appended to a skill adapter's map).
exports.BAKE_AGENT_RULES = [
    { on: 'pre', tool: 'Agent', field: 'subagent_type', match: AGENT('bake-specifier'), stage: 'spec', actor: 'bake-specifier' },
    { on: 'pre', tool: 'Agent', field: 'subagent_type', match: AGENT('bake-tasker'), stage: 'slice', actor: 'bake-tasker' },
    { on: 'pre', tool: 'Agent', field: 'subagent_type', match: AGENT('bake-implementer'), stage: 'implement', actor: 'bake-implementer' },
    { on: 'pre', tool: 'Agent', field: 'subagent_type', match: AGENT('bake-reviewer'), stage: 'review', actor: 'bake-reviewer' },
];
// The /bake skill announces each stage with `bake stage <id>`, so the map is exact.
exports.BAKE_STAGE_MAP = __spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray([
    { on: 'prompt', match: '^/(?:bake:)?bake(?:\\s|$)', stage: 'intake', reset: true },
    { on: 'pre', tool: 'Skill', field: 'skill', match: '^(?:bake:)?bake$', stage: 'intake', reset: true }
], types_ts_1.STAGE_IDS.map(function (id) { return ({
    on: 'pre',
    tool: 'Bash',
    field: 'command',
    match: "".concat(BAKE_CMD, "stage ").concat(id.replace('-', '\\-'), "(?:\\s|$)"),
    stage: id,
}); }), true), [
    { on: 'pre', tool: 'Bash', field: 'command', match: "".concat(BAKE_CMD, "route (direct|design-first|research-first)(?:\\s|$)"), route: '$1', force_route: true }
], false), exports.BAKE_AGENT_RULES, true), [
    // Actions that prove a stage even when its announcement was skipped.
    { on: 'pre', tool: 'Edit|Write|MultiEdit|NotebookEdit', when: ['intake', 'triage', 'plan'], stage: 'implement', passes: ['triage'] },
    // D52: changing files after implementation is fixing what a later stage found. Spec folders and $BAKE_HOME
    // (task files, notes) are not the change.
    { on: 'pre', tool: 'Edit|Write|MultiEdit|NotebookEdit', when: ['accept', 'verify', 'review', 'handoff'], field: 'file_path', match: '^(?!.*(?:/specs/|/\\.bake/))', stage: 'implement' },
    { on: 'pre', tool: 'Bash', field: 'command', match: "".concat(BAKE_CMD, "verify(?:\\s|$)"), stage: 'verify' },
    { on: 'pre', tool: 'Bash', field: 'command', match: "".concat(BAKE_CMD, "handoff(?:\\s|$)"), stage: 'handoff' }
], false), exports.ASK_RULES, true), [
    { on: 'pre', tool: 'AskUserQuestion', wait: 'start' },
    { on: 'post', tool: 'AskUserQuestion', wait: 'end' },
], false);
function builtinAdapter(project) {
    return {
        project: project,
        status: 'approved',
        stage_map: exports.BAKE_STAGE_MAP,
        graph: exports.BAKE_GRAPH,
    };
}
// The adapter used for stage detection: the selected adapter when it names a skill,
// otherwise the built-in /bake adapter merged with whatever F1 fields the selected adapter carries.
function effectiveAdapter(selected, project) {
    var _a, _b;
    // D69: a skill adapter also reads bake's own agents, after its own rules. `bake stage` and the /bake
    // reset rules are not appended.
    if (selected === null || selected === void 0 ? void 0 : selected.skill)
        return __assign(__assign({}, selected), { stage_map: __spreadArray(__spreadArray(__spreadArray([], exports.ASK_RULES, true), selected.stage_map, true), exports.BAKE_AGENT_RULES, true) });
    var base = builtinAdapter(project);
    if (!selected)
        return base;
    return __assign(__assign({}, selected), { stage_map: __spreadArray(__spreadArray([], selected.stage_map, true), exports.BAKE_STAGE_MAP, true), graph: ((_b = (_a = selected.graph) === null || _a === void 0 ? void 0 : _a.nodes) === null || _b === void 0 ? void 0 : _b.length) ? selected.graph : exports.BAKE_GRAPH });
}
