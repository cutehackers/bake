"use strict";
// bake workflow pane (D16, D18, D21, D27).
//
// Own-session view: no timer. On this session's events (session.start, prompt.submit, tool.call,
// turn.complete) it runs lib/stage.ts and redraws only when what it draws changed (D16, D18).
// A session bound to a task (D45) draws that task's record instead: it reads this session's
// state/<session-id>.json once at start for task_id, follows `bake task` results after that (and, for a
// project skill run, reads that file again until the task the hook made is named there, D57), and on its own
// events compares the record's mtime and reads it only when it changed. It never lists tasks/.
// Factory floor view: while it is open, every 10 s it compares the mtimes of queue/, tasks/, inbox/,
// state/, answers/ and each task's folder and events.jsonl across projects and redraws only when one
// changed (D27). Each task is drawn as a progress summary with its project's graph (adapter, else the built-in
// one) and its spec title; spec.md is stat'd on each round and read only when its mtime moved, but its mtime is
// not part of the redraw check (spec 2026-11-11-multi-spec-progress §4.4).
// Desktop and VS Code draw an Svg; the terminal draws Box/Text lines (F1).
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
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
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
exports.register = register;
var stage_ts_1 = require("../lib/stage.ts");
var adapter_ts_1 = require("../lib/adapter.ts");
var render_ts_1 = require("../lib/render.ts");
var status_ts_1 = require("../lib/status.ts");
var taskrecord_ts_1 = require("../lib/taskrecord.ts");
var types_ts_1 = require("../lib/types.ts");
var speclayout_ts_1 = require("../lib/speclayout.ts");
var PANE = 'bake';
var FLOOR_MS = 10000;
var adapter = null;
// Every valid adapter read at start, so the floor draws each project with its own graph (§4.4).
var adapters = [];
// The floor's spec titles by spec.md path: the mtime when read and the title then.
var floorTitles = new Map();
var skillName = 'bake';
var state = (0, types_ts_1.emptyState)('unknown', 'unknown', 0);
var view = 'session';
var placed = false;
var floor = { tasks: [], items: [] };
var floorSig = '';
// $.clock.every gives a Timer ({ cancel }).
var stopFloor = null;
var home = '';
// HOME, for `~` in copy notices (D54). Read always, not only when BAKE_HOME is unset.
var userHome = '';
// The main worktree, where an adapter's specs_dir is (D53).
var mainDir = '';
var sessionId = 'unknown';
// An unattended session (BAKE_TASK_ID) stays bound through a new /bake, as in the hook.
var unattended = false;
// D45: the task this session points at, the record's mtime when it was last read, and what was read.
var taskId = null;
var taskMtime = -2;
var task = null;
var taskArchived = false;
var seed = false;
// D57: a project skill run with no task yet. The hook makes the task and names it in this session's state file,
// so on its own events the pane stats that one file and reads it only when its mtime moved.
var awaitTask = false;
var ownStateMtime = -2;
// D52: this session moved on after its task ended (a fix after the PR), so the pane draws this session.
var ownAfterEnd = false;
// D54: the spec.md last read, its mtime then, and the title taken from it (null: none found or not read).
var specPath = '';
var specMtime = -2;
var specText = null;
// D73: the pick list, read only when the person calls /bake-pane (null before that), and when it was read.
var pickList = null;
var pickReadAt = 0;
// D73: the task picked from that list, drawn view only: its record's mtime when last read, what was read, and
// whether its folder is gone. Picking writes nothing and never changes taskId.
var picked = null;
// What was last drawn, so a read record that draws the same does not redraw.
var drawnSig = '';
// Render log for checking a real surface from outside: on when $BAKE_HOME/.debug-render exists.
var renderLog = null;
function sh($, argv) {
    return __awaiter(this, void 0, void 0, function () {
        var r, _a;
        return __generator(this, function (_b) {
            switch (_b.label) {
                case 0:
                    _b.trys.push([0, 2, , 3]);
                    return [4 /*yield*/, $.process.run(argv)];
                case 1:
                    r = _b.sent();
                    return [2 /*return*/, r.exitCode === 0 ? String(r.stdout).trim() : null];
                case 2:
                    _a = _b.sent();
                    return [2 /*return*/, null];
                case 3: return [2 /*return*/];
            }
        });
    });
}
function readJson($, path) {
    return __awaiter(this, void 0, void 0, function () {
        var _a, _b, _c;
        return __generator(this, function (_d) {
            switch (_d.label) {
                case 0:
                    _d.trys.push([0, 2, , 3]);
                    _b = (_a = JSON).parse;
                    return [4 /*yield*/, $.fs.read(path)];
                case 1: return [2 /*return*/, _b.apply(_a, [_d.sent()])];
                case 2:
                    _c = _d.sent();
                    return [2 /*return*/, null];
                case 3: return [2 /*return*/];
            }
        });
    });
}
function listNames($, dir, kind) {
    return __awaiter(this, void 0, void 0, function () {
        var entries, _a;
        return __generator(this, function (_b) {
            switch (_b.label) {
                case 0:
                    _b.trys.push([0, 2, , 3]);
                    return [4 /*yield*/, $.fs.list(dir)];
                case 1:
                    entries = _b.sent();
                    return [2 /*return*/, entries.filter(function (x) { return x.kind === kind; }).map(function (x) { return x.name; }).sort()];
                case 2:
                    _a = _b.sent();
                    return [2 /*return*/, []];
                case 3: return [2 /*return*/];
            }
        });
    });
}
function mtime($, path) {
    return __awaiter(this, void 0, void 0, function () {
        var _a;
        return __generator(this, function (_b) {
            switch (_b.label) {
                case 0:
                    _b.trys.push([0, 2, , 3]);
                    return [4 /*yield*/, $.fs.stat(path)];
                case 1: return [2 /*return*/, (_b.sent()).mtimeMs];
                case 2:
                    _a = _b.sent();
                    return [2 /*return*/, 0];
                case 3: return [2 /*return*/];
            }
        });
    });
}
function safe(p, fallback) {
    return __awaiter(this, void 0, void 0, function () {
        var _a;
        return __generator(this, function (_b) {
            switch (_b.label) {
                case 0:
                    _b.trys.push([0, 2, , 3]);
                    return [4 /*yield*/, p()];
                case 1: return [2 /*return*/, _b.sent()];
                case 2:
                    _a = _b.sent();
                    return [2 /*return*/, fallback];
                case 3: return [2 /*return*/];
            }
        });
    });
}
// $.env.get takes a literal name at the call site, so callers pass the read in.
function envText(read) {
    return __awaiter(this, void 0, void 0, function () {
        var v;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0: return [4 /*yield*/, safe(read, undefined)];
                case 1:
                    v = _a.sent();
                    return [2 /*return*/, typeof v === 'string' ? v.trim() : ''];
            }
        });
    });
}
function loadProject($) {
    return __awaiter(this, void 0, void 0, function () {
        var remote, common, cwd, _a, main, envHome, override, dir, _i, _b, name_1, a, ctx, selected, key, _c, _d, _e, _f;
        var _g;
        var _h;
        return __generator(this, function (_j) {
            switch (_j.label) {
                case 0: return [4 /*yield*/, sh($, ['git', 'remote', 'get-url', 'origin'])];
                case 1:
                    remote = _j.sent();
                    return [4 /*yield*/, sh($, ['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'])];
                case 2:
                    common = _j.sent();
                    _a = String;
                    return [4 /*yield*/, safe(function () { return $.session.cwd(); }, '')];
                case 3:
                    cwd = _a.apply(void 0, [_j.sent()]);
                    main = common ? common.replace(/\/[^/]+\/?$/, '') : cwd;
                    mainDir = main;
                    return [4 /*yield*/, envText(function () { return $.env.get('BAKE_HOME'); })];
                case 4:
                    envHome = _j.sent();
                    return [4 /*yield*/, envText(function () { return $.env.get('HOME'); })];
                case 5:
                    userHome = _j.sent();
                    home = envHome || userHome + '/.bake';
                    return [4 /*yield*/, envText(function () { return $.env.get('BAKE_ADAPTERS_DIR'); })];
                case 6:
                    override = _j.sent();
                    dir = override ? (override.startsWith('/') ? override : cwd + '/' + override) : home + '/adapters';
                    adapters = [];
                    _i = 0;
                    return [4 /*yield*/, listNames($, dir, 'file')];
                case 7:
                    _b = _j.sent();
                    _j.label = 8;
                case 8:
                    if (!(_i < _b.length)) return [3 /*break*/, 11];
                    name_1 = _b[_i];
                    if (!name_1.endsWith('.json'))
                        return [3 /*break*/, 10];
                    return [4 /*yield*/, readJson($, dir + '/' + name_1)];
                case 9:
                    a = _j.sent();
                    if (a && (0, adapter_ts_1.validateAdapter)(a).length === 0)
                        adapters.push(a);
                    _j.label = 10;
                case 10:
                    _i++;
                    return [3 /*break*/, 8];
                case 11:
                    ctx = { remote: remote, mainWorktree: main };
                    selected = (0, adapter_ts_1.selectAdapter)(adapters, ctx);
                    key = (0, adapter_ts_1.projectKey)(selected, ctx);
                    adapter = (0, adapter_ts_1.effectiveAdapter)(selected, key);
                    skillName = (_h = adapter.skill) !== null && _h !== void 0 ? _h : 'bake';
                    _c = String;
                    return [4 /*yield*/, safe(function () { return $.session.id(); }, 'unknown')];
                case 12:
                    sessionId = _c.apply(void 0, [_j.sent()]);
                    state = (0, types_ts_1.emptyState)(sessionId, key, Date.now());
                    _d = Boolean;
                    return [4 /*yield*/, envText(function () { return $.env.get('BAKE_TASK_ID'); })];
                case 13:
                    unattended = _d.apply(void 0, [_j.sent()]);
                    return [4 /*yield*/, safe(function () { return $.fs.exists(home + '/.debug-render'); }, false)];
                case 14:
                    renderLog = (_j.sent()) ? [] : null;
                    _e = logRender;
                    _f = [$];
                    _g = { event: 'start', project: key, skill: skillName };
                    return [4 /*yield*/, safe(function () { return $.session.surfaces(); }, [])];
                case 15: return [4 /*yield*/, _e.apply(void 0, _f.concat([(_g.surfaces = _j.sent(), _g)]))];
                case 16:
                    _j.sent();
                    return [2 /*return*/];
            }
        });
    });
}
function logRender($, entry) {
    return __awaiter(this, void 0, void 0, function () {
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    if (!renderLog)
                        return [2 /*return*/];
                    renderLog.push(JSON.stringify(__assign({ at: Date.now() }, entry)));
                    return [4 /*yield*/, safe(function () { return $.fs.write(home + '/render.log', renderLog.slice(-200).join('\n') + '\n'); }, undefined)];
                case 1:
                    _a.sent();
                    return [2 /*return*/];
            }
        });
    });
}
function taskRecord(id) {
    return home + '/' + state.project + '/tasks/' + id + '/events.jsonl';
}
function point(id) {
    seed = false;
    taskId = id;
    taskMtime = -2;
    task = null;
    taskArchived = false;
    ownAfterEnd = false;
}
// At start: this session's state file, task_id and pending_task only (D18, D57). Nothing else under the project is read.
function loadPointer($) {
    return __awaiter(this, void 0, void 0, function () {
        var st;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0: return [4 /*yield*/, readJson($, home + '/' + state.project + '/state/' + sessionId + '.json')];
                case 1:
                    st = _a.sent();
                    point(typeof (st === null || st === void 0 ? void 0 : st.task_id) === 'string' && st.task_id ? st.task_id : null);
                    // A resumed project skill run that has no task yet keeps waiting for it (D57). A session with no state file
                    // may be a fork: its first hook event writes the parent's task (D96).
                    awaitTask = !taskId && (!st || (typeof st.pending_task === 'string' && st.pending_task !== ''));
                    return [2 /*return*/];
            }
        });
    });
}
// D57: while waiting, the own state file names the task the hook made. The hook and this pane see the same event
// in either order, so a file without pending_task does not end the wait; a task or a `bake task` result does.
function awaitAutoTask($) {
    return __awaiter(this, void 0, void 0, function () {
        var path, m, st;
        var _this = this;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    if (!awaitTask || taskId || unattended)
                        return [2 /*return*/];
                    path = home + '/' + state.project + '/state/' + sessionId + '.json';
                    return [4 /*yield*/, safe(function () { return __awaiter(_this, void 0, void 0, function () { var _a; return __generator(this, function (_b) {
                            switch (_b.label) {
                                case 0:
                                    _a = Number;
                                    return [4 /*yield*/, $.fs.stat(path)];
                                case 1: return [2 /*return*/, _a.apply(void 0, [(_b.sent()).mtimeMs]) || 0];
                            }
                        }); }); }, -1)];
                case 1:
                    m = _a.sent();
                    if (m < 0 || m === ownStateMtime)
                        return [2 /*return*/];
                    return [4 /*yield*/, readJson($, path)];
                case 2:
                    st = _a.sent();
                    if (!st)
                        return [2 /*return*/];
                    ownStateMtime = m;
                    if (typeof st.task_id === 'string' && st.task_id) {
                        // A task just made keeps this session's stage (no seed). A fork starts from the record's last stage (D96).
                        point(st.task_id);
                        seed = typeof st.forked_from === 'string';
                        awaitTask = false;
                    }
                    return [2 /*return*/];
            }
        });
    });
}
// On an own event: re-read the record only when its mtime moved. A missing task folder means it was
// archived: keep what was read, say archived, and let go of the pointer. A read error skips this round.
function refreshTask($) {
    return __awaiter(this, void 0, void 0, function () {
        var path, m, folder, text, _a, _b;
        var _this = this;
        return __generator(this, function (_c) {
            switch (_c.label) {
                case 0:
                    if (!taskId)
                        return [2 /*return*/];
                    path = taskRecord(taskId);
                    return [4 /*yield*/, safe(function () { return __awaiter(_this, void 0, void 0, function () { var _a; return __generator(this, function (_b) {
                            switch (_b.label) {
                                case 0:
                                    _a = Number;
                                    return [4 /*yield*/, $.fs.stat(path)];
                                case 1: return [2 /*return*/, _a.apply(void 0, [(_b.sent()).mtimeMs]) || 0];
                            }
                        }); }); }, -1)];
                case 1:
                    m = _c.sent();
                    if (m === taskMtime)
                        return [2 /*return*/];
                    if (!(m < 0)) return [3 /*break*/, 3];
                    return [4 /*yield*/, safe(function () { return $.fs.exists(home + '/' + state.project + '/tasks/' + taskId); }, true)];
                case 2:
                    folder = _c.sent();
                    if (folder)
                        return [2 /*return*/];
                    taskArchived = true;
                    taskId = null;
                    return [2 /*return*/];
                case 3:
                    _c.trys.push([3, 5, , 6]);
                    _a = String;
                    return [4 /*yield*/, $.fs.read(path)];
                case 4:
                    text = _a.apply(void 0, [_c.sent()]);
                    task = (0, taskrecord_ts_1.foldRecord)(taskId, (0, status_ts_1.parseEvents)(text).events);
                    taskMtime = m;
                    if (seed && task.state)
                        state = (0, taskrecord_ts_1.seedState)(task, sessionId, state.project, Date.now());
                    seed = false;
                    return [3 /*break*/, 6];
                case 5:
                    _b = _c.sent();
                    return [3 /*break*/, 6];
                case 6: return [2 /*return*/];
            }
        });
    });
}
// Where one spec's files are: the adapter layout from the main worktree, or $BAKE_HOME/<project>/specs (spec
// 2026-11-12 D9; one function for every reader).
function locate(a) {
    return function (specId) { return (0, speclayout_ts_1.specLocation)(a, specId, { repo: mainDir || null, homeSpecs: home + '/' + state.project + '/specs' }); };
}
// D53: the bound task's resources. An archived task's folder is gone, so it has none.
function resources() {
    if (picked) {
        if (!picked.view || picked.archived || !adapter)
            return [];
        return (0, render_ts_1.paneResources)(picked.view, { taskDir: home + '/' + state.project + '/tasks/' + picked.id, locate: locate(adapter), specStatus: home + '/' + state.project + '/specs' });
    }
    if (!task || !taskId || taskArchived || !adapter)
        return [];
    var own = home + '/' + state.project + '/specs';
    return (0, render_ts_1.paneResources)(task, { taskDir: home + '/' + state.project + '/tasks/' + task.id, locate: locate(adapter), specStatus: own });
}
// D54: the bound task's spec title. spec.md is read only when its path or mtime moved; a missing file
// leaves no title, a read error keeps the last one and reads again on the next event.
function refreshSpec($) {
    return __awaiter(this, void 0, void 0, function () {
        var path, m, _a, _b, _c;
        var _this = this;
        var _d;
        return __generator(this, function (_e) {
            switch (_e.label) {
                case 0:
                    if (!task || !taskId || taskArchived || !task.specId || !adapter)
                        return [2 /*return*/];
                    path = (_d = locate(adapter)(task.specId)) === null || _d === void 0 ? void 0 : _d.spec;
                    if (!path)
                        return [2 /*return*/];
                    if (path !== specPath) {
                        // Another task (or the first look): the last title is not this spec's.
                        specPath = path;
                        specMtime = -2;
                        specText = null;
                    }
                    return [4 /*yield*/, safe(function () { return __awaiter(_this, void 0, void 0, function () { var _a; return __generator(this, function (_b) {
                            switch (_b.label) {
                                case 0:
                                    _a = Number;
                                    return [4 /*yield*/, $.fs.stat(path)];
                                case 1: return [2 /*return*/, _a.apply(void 0, [(_b.sent()).mtimeMs]) || 0];
                            }
                        }); }); }, -1)];
                case 1:
                    m = _e.sent();
                    if (m === specMtime)
                        return [2 /*return*/];
                    if (m < 0) {
                        specMtime = -1;
                        specText = null;
                        return [2 /*return*/];
                    }
                    _e.label = 2;
                case 2:
                    _e.trys.push([2, 4, , 5]);
                    _a = render_ts_1.specTitle;
                    _b = String;
                    return [4 /*yield*/, $.fs.read(path)];
                case 3:
                    specText = _a.apply(void 0, [_b.apply(void 0, [_e.sent()])]);
                    specMtime = m;
                    return [3 /*break*/, 5];
                case 4:
                    _c = _e.sent();
                    return [3 /*break*/, 5];
                case 5: return [2 /*return*/];
            }
        });
    });
}
// What the pane draws: the task record while bound (or just archived), this session's own state otherwise.
// After the task ended, a stage this session moved to since is drawn instead of the frozen record (D52).
function drawn() {
    var _a, _b;
    if (picked)
        return drawnPicked(picked);
    if (!task || (!taskId && !taskArchived))
        return { state: state };
    var ctx = {
        id: task.id,
        title: task.title,
        holder: task.holder,
        mine: task.holder === null || task.holder === sessionId,
        ended: (_b = (_a = task.ended) === null || _a === void 0 ? void 0 : _a.reason) !== null && _b !== void 0 ? _b : null,
        archived: taskArchived,
        spec: task.specId ? (specText !== null && specText !== void 0 ? specText : task.specId) : null,
    };
    if (task.ended && ownAfterEnd)
        return { state: state, ctx: ctx };
    return { state: task.state ? __assign(__assign({}, task.state), { project: state.project }) : state, ctx: ctx };
}
// D73: a picked task is drawn from its own record: never mine, held by whoever holds it.
function drawnPicked(p) {
    var _a, _b, _c, _d, _e;
    var v = p.view;
    var ctx = {
        id: p.id,
        title: (_a = v === null || v === void 0 ? void 0 : v.title) !== null && _a !== void 0 ? _a : null,
        holder: (_b = v === null || v === void 0 ? void 0 : v.holder) !== null && _b !== void 0 ? _b : null,
        mine: false,
        ended: (_d = (_c = v === null || v === void 0 ? void 0 : v.ended) === null || _c === void 0 ? void 0 : _c.reason) !== null && _d !== void 0 ? _d : null,
        archived: p.archived,
        spec: (v === null || v === void 0 ? void 0 : v.specId) ? ((_e = p.spec) !== null && _e !== void 0 ? _e : v.specId) : null,
        picked: true,
    };
    var st = (v === null || v === void 0 ? void 0 : v.state) ? __assign(__assign({}, v.state), { project: state.project }) : (0, types_ts_1.emptyState)(sessionId, state.project, 0);
    return { state: st, ctx: ctx };
}
function redraw($) {
    return __awaiter(this, void 0, void 0, function () {
        var d, sig, res;
        var _a, _b, _c, _d, _e;
        return __generator(this, function (_f) {
            switch (_f.label) {
                case 0:
                    d = drawn();
                    sig = JSON.stringify([d.state.stage, d.state.route, d.state.done, d.state.waiting, d.state.uncertain, d.state.actor, d.state.project, (_a = d.state.rework) !== null && _a !== void 0 ? _a : null, (_b = d.state.rounds) !== null && _b !== void 0 ? _b : {}, (_c = d.state.blocked) !== null && _c !== void 0 ? _c : null, (_d = d.ctx) !== null && _d !== void 0 ? _d : null, resources()]);
                    if (sig === drawnSig)
                        return [2 /*return*/];
                    drawnSig = sig;
                    if (!(!placed && d.state.stage)) return [3 /*break*/, 3];
                    return [4 /*yield*/, $.ui.open({ id: PANE, title: 'bake' })];
                case 1:
                    res = _f.sent();
                    placed = Boolean(res && res.isPlaced);
                    return [4 /*yield*/, logRender($, { event: 'open', placed: placed, reason: (_e = res === null || res === void 0 ? void 0 : res.reason) !== null && _e !== void 0 ? _e : null })];
                case 2:
                    _f.sent();
                    _f.label = 3;
                case 3:
                    $.ui.invalidate('ui.render');
                    return [2 /*return*/];
            }
        });
    });
}
function apply($, ev) {
    return __awaiter(this, void 0, void 0, function () {
        var r, bind;
        var _a, _b;
        return __generator(this, function (_c) {
            switch (_c.label) {
                case 0:
                    if (!!adapter) return [3 /*break*/, 2];
                    return [4 /*yield*/, loadProject($)];
                case 1:
                    _c.sent();
                    _c.label = 2;
                case 2:
                    if (!adapter)
                        return [2 /*return*/];
                    if (ev) {
                        r = (0, stage_ts_1.detect)(adapter, state, ev, Date.now());
                        if (r.changed)
                            state = r.state;
                        if (r.changed && (task === null || task === void 0 ? void 0 : task.ended))
                            ownAfterEnd = true;
                        // Same order as the hook (D45 §3.6): a new /bake entry lets go, then a `bake task` result binds or unbinds.
                        if (((_a = r.rule) === null || _a === void 0 ? void 0 : _a.reset) && !unattended && (taskId || taskArchived))
                            point(null);
                        else if (r.changed && taskArchived)
                            point(null);
                        if (((_b = r.rule) === null || _b === void 0 ? void 0 : _b.reset) && !unattended && adapter.skill) {
                            awaitTask = true;
                            ownStateMtime = -2;
                        }
                        bind = unattended ? undefined : (0, stage_ts_1.taskBinding)(ev);
                        // D73: binding the picked task makes it this session's own; one task is not drawn in two views.
                        if (bind !== undefined && picked && bind === picked.id)
                            picked = null;
                        if (bind !== undefined) {
                            point(bind);
                            awaitTask = false;
                            // Like the hook, a receiving session continues from the record's last stage once it is read.
                            seed = bind !== null;
                        }
                    }
                    return [4 /*yield*/, awaitAutoTask($)];
                case 3:
                    _c.sent();
                    return [4 /*yield*/, refreshTask($)];
                case 4:
                    _c.sent();
                    return [4 /*yield*/, refreshSpec($)];
                case 5:
                    _c.sent();
                    return [4 /*yield*/, refreshPicked($)];
                case 6:
                    _c.sent();
                    return [4 /*yield*/, redraw($)];
                case 7:
                    _c.sent();
                    return [2 /*return*/];
            }
        });
    });
}
// The spec title of a task in this project, read from this session's specs root; null when unknown.
function readSpecTitle($, specId) {
    return __awaiter(this, void 0, void 0, function () {
        var _this = this;
        return __generator(this, function (_a) {
            if (!specId || !adapter)
                return [2 /*return*/, null];
            return [2 /*return*/, safe(function () { return __awaiter(_this, void 0, void 0, function () { var _a, _b; var _c, _d; return __generator(this, function (_e) {
                    switch (_e.label) {
                        case 0:
                            _a = render_ts_1.specTitle;
                            _b = String;
                            return [4 /*yield*/, $.fs.read((_d = (_c = locate(adapter)(specId)) === null || _c === void 0 ? void 0 : _c.spec) !== null && _d !== void 0 ? _d : '')];
                        case 1: return [2 /*return*/, _a.apply(void 0, [_b.apply(void 0, [_e.sent()])])];
                    }
                }); }); }, null)];
        });
    });
}
// D73: on /bake-pane only, list this project's tasks/ once and summarize every other open task. A record that
// cannot be read is left out; a missing tasks/ gives an empty list.
function loadPickList($) {
    return __awaiter(this, void 0, void 0, function () {
        var root, list, _i, _a, id, text, _b, _c, v, _d, _e, _f, _g;
        var _h;
        return __generator(this, function (_j) {
            switch (_j.label) {
                case 0:
                    if (!adapter)
                        return [2 /*return*/];
                    root = home + '/' + state.project + '/tasks';
                    list = [];
                    _i = 0;
                    return [4 /*yield*/, listNames($, root, 'dir')];
                case 1:
                    _a = _j.sent();
                    _j.label = 2;
                case 2:
                    if (!(_i < _a.length)) return [3 /*break*/, 9];
                    id = _a[_i];
                    if (id === taskId)
                        return [3 /*break*/, 8];
                    text = void 0;
                    _j.label = 3;
                case 3:
                    _j.trys.push([3, 5, , 6]);
                    _b = String;
                    return [4 /*yield*/, $.fs.read(root + '/' + id + '/events.jsonl')];
                case 4:
                    text = _b.apply(void 0, [_j.sent()]);
                    return [3 /*break*/, 6];
                case 5:
                    _c = _j.sent();
                    return [3 /*break*/, 8];
                case 6:
                    v = (0, taskrecord_ts_1.foldRecord)(id, (0, status_ts_1.parseEvents)(text).events);
                    if (!(0, taskrecord_ts_1.isOpen)(v))
                        return [3 /*break*/, 8];
                    _e = (_d = list).push;
                    _f = render_ts_1.progressSummary;
                    _g = [adapter.graph, v];
                    _h = { project: state.project, skill: skillName };
                    return [4 /*yield*/, readSpecTitle($, v.specId)];
                case 7:
                    _e.apply(_d, [_f.apply(void 0, _g.concat([(_h.specTitle = _j.sent(), _h.fallbackTitle = null, _h)]))]);
                    _j.label = 8;
                case 8:
                    _i++;
                    return [3 /*break*/, 2];
                case 9:
                    pickList = (0, render_ts_1.sortSummaries)(list);
                    pickReadAt = Date.now();
                    return [2 /*return*/];
            }
        });
    });
}
// D73: the picked record is read when picked, then on this session's own events only when its mtime moved
// (D16, no timer). A missing folder means archived: keep what was read and stop reading.
function refreshPicked($) {
    return __awaiter(this, void 0, void 0, function () {
        var path, m, folder, v, _a, _b, _c, _d, _e, _f;
        var _this = this;
        return __generator(this, function (_g) {
            switch (_g.label) {
                case 0:
                    if (!picked || picked.archived)
                        return [2 /*return*/];
                    path = home + '/' + state.project + '/tasks/' + picked.id + '/events.jsonl';
                    return [4 /*yield*/, safe(function () { return __awaiter(_this, void 0, void 0, function () { var _a; return __generator(this, function (_b) {
                            switch (_b.label) {
                                case 0:
                                    _a = Number;
                                    return [4 /*yield*/, $.fs.stat(path)];
                                case 1: return [2 /*return*/, _a.apply(void 0, [(_b.sent()).mtimeMs]) || 0];
                            }
                        }); }); }, -1)];
                case 1:
                    m = _g.sent();
                    if (m === picked.mtime)
                        return [2 /*return*/];
                    if (!(m < 0)) return [3 /*break*/, 3];
                    return [4 /*yield*/, safe(function () { return $.fs.exists(home + '/' + state.project + '/tasks/' + picked.id); }, true)];
                case 2:
                    folder = _g.sent();
                    if (!folder)
                        picked.archived = true;
                    return [2 /*return*/];
                case 3:
                    _g.trys.push([3, 6, , 7]);
                    _a = taskrecord_ts_1.foldRecord;
                    _b = [picked.id];
                    _c = status_ts_1.parseEvents;
                    _d = String;
                    return [4 /*yield*/, $.fs.read(path)];
                case 4:
                    v = _a.apply(void 0, _b.concat([_c.apply(void 0, [_d.apply(void 0, [_g.sent()])]).events]));
                    picked.view = v;
                    picked.mtime = m;
                    _e = picked;
                    return [4 /*yield*/, readSpecTitle($, v.specId)];
                case 5:
                    _e.spec = _g.sent();
                    return [3 /*break*/, 7];
                case 6:
                    _f = _g.sent();
                    return [3 /*break*/, 7];
                case 7: return [2 /*return*/];
            }
        });
    });
}
function pick($, id) {
    return __awaiter(this, void 0, void 0, function () {
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    picked = { id: id, mtime: -2, view: null, archived: false, spec: null };
                    return [4 /*yield*/, refreshPicked($)];
                case 1:
                    _a.sent();
                    return [4 /*yield*/, redraw($)];
                case 2:
                    _a.sent();
                    return [2 /*return*/];
            }
        });
    });
}
function unpick($) {
    return __awaiter(this, void 0, void 0, function () {
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    picked = null;
                    return [4 /*yield*/, redraw($)];
                case 1:
                    _a.sent();
                    return [2 /*return*/];
            }
        });
    });
}
function clock(ms) {
    var d = new Date(ms);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
// D73: below the own view after /bake-pane: the pick list as buttons, my turn first. Each button is the
// summary's first line, with its second line dim beneath.
function pickTree($, el, terminal) {
    if (pickList === null)
        return [];
    var head = el.Text({ children: [pickList.length ? "Other open tasks \u00B7 read ".concat(clock(pickReadAt)) : 'No other open tasks'], bold: true });
    var rows = pickList.map(function (s, i) {
        var _a = (0, render_ts_1.summaryLines)(s, { project: false }), first = _a[0], second = _a[1];
        var onPress = function () { return pick($, s.id); };
        var button = terminal ? el.Button({ key: "pick-".concat(i), onPress: onPress, children: [first.text] }) : el.Button({ key: "pick-".concat(i), plain: true, label: first.text, onPress: onPress });
        return el.Box({ key: "pick-row-".concat(i), flexDirection: 'column', children: [button, el.Text({ dimColor: true, children: ['  ' + second.text], wrap: 'truncate-end' })] });
    });
    return [el.Box({ key: 'pick-list', flexDirection: 'column', marginTop: terminal ? 0 : 'md', children: __spreadArray([head], rows, true) })];
}
function backButton($, el, terminal) {
    var onPress = function () { return unpick($); };
    return terminal ? el.Button({ key: 'pick-back', onPress: onPress, children: ['← This session'] }) : el.Button({ key: 'pick-back', plain: true, label: '← This session', onPress: onPress });
}
function toolInput(e) {
    var out = {};
    for (var _i = 0, _a = Object.entries(e); _i < _a.length; _i++) {
        var _b = _a[_i], k = _b[0], v = _b[1];
        if (k === 'tool' || k === 'tool_use_id' || k === 'agentId')
            continue;
        out[k] = v;
    }
    return out;
}
// A spec title for the floor: stat spec.md, read it only when its path is new or its mtime moved. A missing
// or unreadable file gives null (the spec id is drawn) and is looked at again next round.
function floorSpecTitle($, path) {
    return __awaiter(this, void 0, void 0, function () {
        var m, known, title, _a, _b, _c;
        var _this = this;
        return __generator(this, function (_d) {
            switch (_d.label) {
                case 0: return [4 /*yield*/, safe(function () { return __awaiter(_this, void 0, void 0, function () { var _a; return __generator(this, function (_b) {
                        switch (_b.label) {
                            case 0:
                                _a = Number;
                                return [4 /*yield*/, $.fs.stat(path)];
                            case 1: return [2 /*return*/, _a.apply(void 0, [(_b.sent()).mtimeMs]) || 0];
                        }
                    }); }); }, -1)];
                case 1:
                    m = _d.sent();
                    if (m < 0) {
                        floorTitles.delete(path);
                        return [2 /*return*/, null];
                    }
                    known = floorTitles.get(path);
                    if (known && known.mtime === m)
                        return [2 /*return*/, known.title];
                    _d.label = 2;
                case 2:
                    _d.trys.push([2, 4, , 5]);
                    _a = render_ts_1.specTitle;
                    _b = String;
                    return [4 /*yield*/, $.fs.read(path)];
                case 3:
                    title = _a.apply(void 0, [_b.apply(void 0, [_d.sent()])]);
                    floorTitles.set(path, { mtime: m, title: title });
                    return [2 /*return*/, title];
                case 4:
                    _c = _d.sent();
                    return [2 /*return*/, null];
                case 5: return [2 /*return*/];
            }
        });
    });
}
function loadFloor($) {
    return __awaiter(this, void 0, void 0, function () {
        var tasks, items, sig, _loop_1, _i, _a, project;
        var _this = this;
        var _b, _c, _d, _e, _f, _g, _h;
        return __generator(this, function (_j) {
            switch (_j.label) {
                case 0:
                    tasks = [];
                    items = [];
                    sig = [];
                    _loop_1 = function (project) {
                        var root, own, skill, repoDir, specFileOf, _k, _l, d, _m, _o, answered, _p, ids, _q, _r, _s, d, _loop_2, _t, ids_1, id, _u, _v, name_2, id, it;
                        return __generator(this, function (_w) {
                            switch (_w.label) {
                                case 0:
                                    root = home + '/' + project;
                                    own = (0, adapter_ts_1.effectiveAdapter)((_b = adapters.find(function (a) { return a.project === project; })) !== null && _b !== void 0 ? _b : null, project);
                                    skill = (_c = own.skill) !== null && _c !== void 0 ? _c : 'bake';
                                    specFileOf = function (specId) { return __awaiter(_this, void 0, void 0, function () {
                                        var base, direct, repo;
                                        var _a, _b, _c;
                                        return __generator(this, function (_d) {
                                            switch (_d.label) {
                                                case 0:
                                                    base = { repo: null, homeSpecs: root + '/specs' };
                                                    direct = (0, speclayout_ts_1.specLocation)(own, specId, base);
                                                    if (direct)
                                                        return [2 /*return*/, direct.spec];
                                                    if (!(repoDir === undefined)) return [3 /*break*/, 2];
                                                    return [4 /*yield*/, readJson($, root + '/project.json')];
                                                case 1:
                                                    repo = (_a = (_d.sent())) === null || _a === void 0 ? void 0 : _a.repo;
                                                    repoDir = typeof repo === 'string' && repo ? repo.replace(/\/+$/, '') : null;
                                                    _d.label = 2;
                                                case 2: return [2 /*return*/, repoDir ? (_c = (_b = (0, speclayout_ts_1.specLocation)(own, specId, __assign(__assign({}, base), { repo: repoDir }))) === null || _b === void 0 ? void 0 : _b.spec) !== null && _c !== void 0 ? _c : null : null];
                                            }
                                        });
                                    }); };
                                    _k = 0, _l = ['queue', 'tasks', 'inbox', 'state', 'answers'];
                                    _w.label = 1;
                                case 1:
                                    if (!(_k < _l.length)) return [3 /*break*/, 4];
                                    d = _l[_k];
                                    _o = (_m = sig).push;
                                    return [4 /*yield*/, mtime($, root + '/' + d)];
                                case 2:
                                    _o.apply(_m, [_w.sent()]);
                                    _w.label = 3;
                                case 3:
                                    _k++;
                                    return [3 /*break*/, 1];
                                case 4:
                                    _p = Set.bind;
                                    return [4 /*yield*/, listNames($, root + '/answers', 'file')];
                                case 5:
                                    answered = new (_p.apply(Set, [void 0, (_w.sent()).map(function (n) { return n.replace(/\.json$/, ''); })]))();
                                    _q = Set.bind;
                                    return [4 /*yield*/, listNames($, root + '/queue', 'file')];
                                case 6:
                                    ids = new (_q.apply(Set, [void 0, (_w.sent()).map(function (n) { return n.replace(/\.json$/, ''); })]))();
                                    _r = 0;
                                    return [4 /*yield*/, listNames($, root + '/tasks', 'dir')];
                                case 7:
                                    _s = _w.sent();
                                    _w.label = 8;
                                case 8:
                                    if (!(_r < _s.length)) return [3 /*break*/, 10];
                                    d = _s[_r];
                                    ids.add(d);
                                    _w.label = 9;
                                case 9:
                                    _r++;
                                    return [3 /*break*/, 8];
                                case 10:
                                    _loop_2 = function (id) {
                                        var dir, _x, _y, _z, req, st, text, events, view_1, row, stage, waiting, drawnView, session, _0, events_1, ev, ss, _1, status_1, specFile, _2, title, _3, summary;
                                        return __generator(this, function (_4) {
                                            switch (_4.label) {
                                                case 0:
                                                    dir = root + '/tasks/' + id;
                                                    // An appended line moves the file's mtime, not the folder's (D45).
                                                    _y = (_x = sig).push;
                                                    return [4 /*yield*/, mtime($, dir)];
                                                case 1:
                                                    _z = [_4.sent()];
                                                    return [4 /*yield*/, mtime($, dir + '/events.jsonl')];
                                                case 2:
                                                    // An appended line moves the file's mtime, not the folder's (D45).
                                                    _y.apply(_x, _z.concat([_4.sent()]));
                                                    return [4 /*yield*/, readJson($, root + '/queue/' + id + '.json')];
                                                case 3:
                                                    req = _4.sent();
                                                    return [4 /*yield*/, readJson($, dir + '/status.json')];
                                                case 4:
                                                    st = _4.sent();
                                                    return [4 /*yield*/, safe(function () { return __awaiter(_this, void 0, void 0, function () { var _a; return __generator(this, function (_b) {
                                                            switch (_b.label) {
                                                                case 0:
                                                                    _a = String;
                                                                    return [4 /*yield*/, $.fs.read(dir + '/events.jsonl')];
                                                                case 1: return [2 /*return*/, _a.apply(void 0, [_b.sent()])];
                                                            }
                                                        }); }); }, '')];
                                                case 5:
                                                    text = _4.sent();
                                                    events = (0, status_ts_1.parseEvents)(text).events;
                                                    view_1 = (0, taskrecord_ts_1.foldRecord)(id, events);
                                                    row = (0, taskrecord_ts_1.taskListRow)(id, view_1, st, req);
                                                    if (!row.listed)
                                                        return [2 /*return*/, "continue"];
                                                    stage = (_e = (_d = view_1.state) === null || _d === void 0 ? void 0 : _d.stage) !== null && _e !== void 0 ? _e : null;
                                                    waiting = (_g = (_f = view_1.state) === null || _f === void 0 ? void 0 : _f.waiting) !== null && _g !== void 0 ? _g : false;
                                                    drawnView = view_1;
                                                    if (!!view_1.state) return [3 /*break*/, 9];
                                                    session = null;
                                                    for (_0 = 0, events_1 = events; _0 < events_1.length; _0++) {
                                                        ev = events_1[_0];
                                                        if (ev.type === 'started' && typeof ev.session_id === 'string')
                                                            session = ev.session_id;
                                                    }
                                                    if (!session) return [3 /*break*/, 7];
                                                    return [4 /*yield*/, readJson($, root + '/state/' + session + '.json')];
                                                case 6:
                                                    _1 = _4.sent();
                                                    return [3 /*break*/, 8];
                                                case 7:
                                                    _1 = null;
                                                    _4.label = 8;
                                                case 8:
                                                    ss = _1;
                                                    stage = (_h = ss === null || ss === void 0 ? void 0 : ss.stage) !== null && _h !== void 0 ? _h : null;
                                                    waiting = (ss === null || ss === void 0 ? void 0 : ss.waiting) === true;
                                                    if (session && typeof (ss === null || ss === void 0 ? void 0 : ss.stage) === 'string') {
                                                        drawnView = __assign(__assign({}, view_1), { state: __assign(__assign({}, (0, types_ts_1.emptyState)(session, project, 0)), { stage: ss.stage, route: typeof ss.route === 'string' ? ss.route : null, done: Array.isArray(ss.done) ? ss.done : [], waiting: waiting, uncertain: ss.uncertain === true, blocked: typeof ss.blocked === 'string' && ss.blocked ? ss.blocked : null }) });
                                                    }
                                                    _4.label = 9;
                                                case 9:
                                                    status_1 = row.status;
                                                    if (!view_1.specId) return [3 /*break*/, 11];
                                                    return [4 /*yield*/, specFileOf(view_1.specId)];
                                                case 10:
                                                    _2 = _4.sent();
                                                    return [3 /*break*/, 12];
                                                case 11:
                                                    _2 = null;
                                                    _4.label = 12;
                                                case 12:
                                                    specFile = _2;
                                                    if (!specFile) return [3 /*break*/, 14];
                                                    return [4 /*yield*/, floorSpecTitle($, specFile)];
                                                case 13:
                                                    _3 = _4.sent();
                                                    return [3 /*break*/, 15];
                                                case 14:
                                                    _3 = null;
                                                    _4.label = 15;
                                                case 15:
                                                    title = _3;
                                                    summary = (0, render_ts_1.progressSummary)(own.graph, drawnView, { project: project, skill: skill, specTitle: title, fallbackTitle: typeof (req === null || req === void 0 ? void 0 : req.title) === 'string' ? req.title : null });
                                                    tasks.push({ id: id, project: project, title: row.title, status: status_1, stage: stage, holder: view_1.holder ? view_1.holder.slice(0, 8) : null, mode: view_1.mode, waiting: waiting, summary: summary });
                                                    return [2 /*return*/];
                                            }
                                        });
                                    };
                                    _t = 0, ids_1 = ids;
                                    _w.label = 11;
                                case 11:
                                    if (!(_t < ids_1.length)) return [3 /*break*/, 14];
                                    id = ids_1[_t];
                                    return [5 /*yield**/, _loop_2(id)];
                                case 12:
                                    _w.sent();
                                    _w.label = 13;
                                case 13:
                                    _t++;
                                    return [3 /*break*/, 11];
                                case 14:
                                    _u = 0;
                                    return [4 /*yield*/, listNames($, root + '/inbox', 'file')];
                                case 15:
                                    _v = _w.sent();
                                    _w.label = 16;
                                case 16:
                                    if (!(_u < _v.length)) return [3 /*break*/, 19];
                                    name_2 = _v[_u];
                                    id = name_2.replace(/\.json$/, '');
                                    if (answered.has(id))
                                        return [3 /*break*/, 18];
                                    return [4 /*yield*/, readJson($, root + '/inbox/' + name_2)];
                                case 17:
                                    it = _w.sent();
                                    if (it)
                                        items.push({ id: id, project: project, kind: it.kind, blocking: Boolean(it.blocking), title: it.title });
                                    _w.label = 18;
                                case 18:
                                    _u++;
                                    return [3 /*break*/, 16];
                                case 19: return [2 /*return*/];
                            }
                        });
                    };
                    _i = 0;
                    return [4 /*yield*/, listNames($, home, 'dir')];
                case 1:
                    _a = _j.sent();
                    _j.label = 2;
                case 2:
                    if (!(_i < _a.length)) return [3 /*break*/, 5];
                    project = _a[_i];
                    return [5 /*yield**/, _loop_1(project)];
                case 3:
                    _j.sent();
                    _j.label = 4;
                case 4:
                    _i++;
                    return [3 /*break*/, 2];
                case 5: return [2 /*return*/, { model: { tasks: tasks, items: items }, sig: sig.join(',') + '|' + tasks.length + '|' + items.length }];
            }
        });
    });
}
function refreshFloor($) {
    return __awaiter(this, void 0, void 0, function () {
        var r;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0: return [4 /*yield*/, loadFloor($)];
                case 1:
                    r = _a.sent();
                    if (r.sig === floorSig)
                        return [2 /*return*/];
                    floorSig = r.sig;
                    floor = r.model;
                    $.ui.invalidate('ui.render');
                    return [2 /*return*/];
            }
        });
    });
}
function startFloor($) {
    if (stopFloor)
        return;
    stopFloor = $.clock.every(FLOOR_MS, function () {
        void refreshFloor($);
    });
}
function endFloor() {
    if (stopFloor)
        stopFloor.cancel();
    stopFloor = null;
}
function textLines(Text, lines) {
    return lines.map(function (l) {
        return Text(__assign(__assign(__assign(__assign({ children: [l.text] }, (l.color ? { color: l.color } : {})), (l.bold ? { bold: true } : {})), (l.dim ? { dimColor: true } : {})), { wrap: 'truncate-end' }));
    });
}
function linesTree(Box, Text, lines) {
    return Box({ flexDirection: 'column', children: textLines(Text, lines) });
}
// D54: copy the resource's text and toast what happened. A thrown copy counts as failed; a thrown toast is
// ignored. The clipboard gets the absolute path; only the notice shortens HOME to `~`.
function copyResource($, r, surface) {
    return __awaiter(this, void 0, void 0, function () {
        var result, _a;
        return __generator(this, function (_b) {
            switch (_b.label) {
                case 0:
                    _b.trys.push([0, 2, , 3]);
                    return [4 /*yield*/, $.ui.copy({ text: r.target, surface: surface })];
                case 1:
                    result = _b.sent();
                    return [3 /*break*/, 3];
                case 2:
                    _a = _b.sent();
                    result = { isCopied: false, reason: 'error' };
                    return [3 /*break*/, 3];
                case 3:
                    try {
                        $.ui.toast((0, render_ts_1.copyNotice)(r, result, userHome));
                    }
                    catch (_c) {
                        // the copy result stands
                    }
                    return [2 /*return*/];
            }
        });
    });
}
// D53: a web page is a Link everywhere. A local path is a file:// Link in the terminal; remote surfaces open
// only https, so there it is a Button that copies the path. A branch is copied everywhere.
// D54: the terminal keeps its list; remote surfaces draw each resource as a round chip (badge, name, dim
// meta, and on hover a copy icon and, for a PR, an open link), wrapped in a spaced row.
function resourceTree($, el, terminal, list) {
    if (!list.length)
        return [];
    var copy = function (r) { return function (press) { return copyResource($, r, press.surface); }; };
    if (terminal) {
        var items = list.map(function (r, i) {
            var key = "resource-".concat(i);
            if (r.kind === 'url')
                return el.Link({ key: key, href: r.target, label: r.label });
            if (r.kind === 'path')
                return el.Link({ key: key, href: 'file://' + r.target, label: r.label });
            return el.Button({ key: key, onPress: copy(r), children: [r.label] });
        });
        return __spreadArray([el.Text({ children: ['Files'], bold: true })], items, true);
    }
    var chips = list.map(function (r, i) {
        var c = (0, render_ts_1.resourceChip)(r);
        var name = r.kind === 'url'
            ? el.Link({ key: "resource-".concat(i), href: r.target, label: c.title })
            : el.Button({ key: "resource-".concat(i), plain: true, label: c.title, onPress: copy(r) });
        var actions = [el.Button({ key: "copy-".concat(i), plain: true, label: '⧉', onPress: copy(r) })];
        if (r.kind === 'url')
            actions.push(el.Link({ key: "open-".concat(i), href: r.target, label: '↗' }));
        return el.Box({
            key: "chip-".concat(i),
            flexDirection: 'row',
            alignItems: 'center',
            gap: 'sm',
            paddingX: 1,
            paddingY: 0,
            borderStyle: 'round',
            // A dim border vanished on a dark Desktop theme; gray stays visible at rest (A61).
            borderColor: 'gray',
            hover: { borderColor: c.tone },
            children: [
                // A coloured Text, not a bordered Box: a Desktop draws a bordered badge taller than the line (A61).
                el.Text({ color: c.tone, weight: 'semibold', children: [c.badge] }),
                name,
                el.Text({ dimColor: true, children: ['· ' + c.meta] }),
                el.Box({ display: 'none', hover: { display: 'flex' }, flexDirection: 'row', gap: 'xs', children: actions }),
            ],
        });
    });
    return [
        el.Box({
            flexDirection: 'column',
            marginTop: 'md',
            children: [
                el.Text({ children: ['Files'], bold: true }),
                // A list, one chip per line as wide as the pane (A61).
                el.Box({ key: 'files-list', flexDirection: 'column', alignItems: 'stretch', gap: 'xs', marginTop: 'xs', children: chips }),
            ],
        }),
    ];
}
function firstLine(err) {
    return String(err instanceof Error ? err.message : err).split('\n')[0];
}
// A pane failure never blocks the prompt, the tool call or the close: pass the event on, or keep the result
// next already gave (mods events: "Handle a hook that fails").
var passOn = function (_$, e, next) { return __awaiter(void 0, void 0, void 0, function () { return __generator(this, function (_a) {
    return [2 /*return*/, next(e)];
}); }); };
function register(on) {
    var _this = this;
    on('session.start', function ($, e, next) { return __awaiter(_this, void 0, void 0, function () {
        var _this = this;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0: return [4 /*yield*/, $.command.register({ name: 'bake-pane', description: 'Show the bake workflow pane for this session', immediate: true })];
                case 1:
                    _a.sent();
                    return [4 /*yield*/, $.command.register({ name: 'bake-floor', description: 'Show every bake task and the inbox (factory floor)', immediate: true })];
                case 2:
                    _a.sent();
                    return [4 /*yield*/, safe(function () { return __awaiter(_this, void 0, void 0, function () {
                            return __generator(this, function (_a) {
                                switch (_a.label) {
                                    case 0: return [4 /*yield*/, loadProject($)];
                                    case 1:
                                        _a.sent();
                                        return [4 /*yield*/, loadPointer($)];
                                    case 2:
                                        _a.sent();
                                        return [4 /*yield*/, apply($, null)];
                                    case 3:
                                        _a.sent();
                                        return [2 /*return*/];
                                }
                            });
                        }); }, undefined)];
                case 3:
                    _a.sent();
                    return [2 /*return*/, next(e)];
            }
        });
    }); });
    // D54: each command answers one line, so the transcript says what happened (opened, waiting, failed).
    on('command.run', { command: 'bake-pane' }, function ($) { return __awaiter(_this, void 0, void 0, function () {
        var res, err_1;
        var _a;
        return __generator(this, function (_b) {
            switch (_b.label) {
                case 0:
                    _b.trys.push([0, 5, , 6]);
                    view = 'session';
                    endFloor();
                    picked = null;
                    return [4 /*yield*/, safe(function () { return refreshTask($); }, undefined)];
                case 1:
                    _b.sent();
                    return [4 /*yield*/, safe(function () { return refreshSpec($); }, undefined)
                        // D73: the only place the session view lists tasks/.
                    ];
                case 2:
                    _b.sent();
                    // D73: the only place the session view lists tasks/.
                    return [4 /*yield*/, safe(function () { return loadPickList($); }, undefined)];
                case 3:
                    // D73: the only place the session view lists tasks/.
                    _b.sent();
                    if (pickList === null) {
                        pickList = [];
                        pickReadAt = Date.now();
                    }
                    return [4 /*yield*/, $.ui.open({ id: PANE, title: 'bake' })];
                case 4:
                    res = _b.sent();
                    placed = Boolean(res && res.isPlaced);
                    $.ui.invalidate('ui.render');
                    return [2 /*return*/, { text: placed ? 'bake pane opened' : "bake pane is waiting for room (".concat((_a = res === null || res === void 0 ? void 0 : res.reason) !== null && _a !== void 0 ? _a : 'unknown', ")") }];
                case 5:
                    err_1 = _b.sent();
                    return [2 /*return*/, { text: "bake pane could not open: ".concat(firstLine(err_1)) }];
                case 6: return [2 /*return*/];
            }
        });
    }); });
    on('command.run', { command: 'bake-floor' }, function ($) { return __awaiter(_this, void 0, void 0, function () {
        var res, err_2;
        var _a;
        return __generator(this, function (_b) {
            switch (_b.label) {
                case 0:
                    _b.trys.push([0, 3, , 4]);
                    view = 'floor';
                    floorSig = '';
                    return [4 /*yield*/, refreshFloor($)];
                case 1:
                    _b.sent();
                    startFloor($);
                    return [4 /*yield*/, $.ui.open({ id: PANE, title: 'bake floor' })];
                case 2:
                    res = _b.sent();
                    placed = Boolean(res && res.isPlaced);
                    $.ui.invalidate('ui.render');
                    if (!placed)
                        return [2 /*return*/, { text: "bake floor is waiting for room (".concat((_a = res === null || res === void 0 ? void 0 : res.reason) !== null && _a !== void 0 ? _a : 'unknown', ")") }];
                    return [2 /*return*/, { text: "bake floor opened: ".concat(floor.tasks.length, " tasks, ").concat(floor.items.length, " inbox items") }];
                case 3:
                    err_2 = _b.sent();
                    return [2 /*return*/, { text: "bake floor could not open: ".concat(firstLine(err_2)) }];
                case 4: return [2 /*return*/];
            }
        });
    }); });
    on('prompt.submit', function ($, e, next) { return __awaiter(_this, void 0, void 0, function () {
        var _a;
        return __generator(this, function (_b) {
            switch (_b.label) {
                case 0: return [4 /*yield*/, apply($, ((_a = e.origin) === null || _a === void 0 ? void 0 : _a.kind) === 'composer' && typeof e.text === 'string' ? { kind: 'prompt', text: e.text } : null)];
                case 1:
                    _b.sent();
                    return [2 /*return*/, next(e)];
            }
        });
    }); }).catch(passOn);
    on('tool.call', function ($, e, next) { return __awaiter(_this, void 0, void 0, function () {
        var input, result;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    if (e.agentId)
                        return [2 /*return*/, next(e)];
                    input = toolInput(e);
                    return [4 /*yield*/, apply($, { kind: 'tool', phase: 'pre', tool: String(e.tool), input: input })];
                case 1:
                    _a.sent();
                    if (e.tool !== 'AskUserQuestion' && e.tool !== 'Bash')
                        return [2 /*return*/, next(e)
                            // Spike S2: next(e) returns when the person has answered. For Bash the result can show that a pull
                            // request opened (stage.ts postInput).
                        ];
                    return [4 /*yield*/, next(e)];
                case 2:
                    result = _a.sent();
                    return [4 /*yield*/, apply($, { kind: 'tool', phase: 'post', tool: String(e.tool), input: e.tool === 'Bash' ? (0, stage_ts_1.postInput)(input, result) : input })];
                case 3:
                    _a.sent();
                    return [2 /*return*/, result];
            }
        });
    }); }).catch(passOn);
    on('turn.complete', function ($, e, next) { return __awaiter(_this, void 0, void 0, function () {
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    if (!(view === 'floor')) return [3 /*break*/, 2];
                    return [4 /*yield*/, refreshFloor($)];
                case 1:
                    _a.sent();
                    return [3 /*break*/, 4];
                case 2:
                    if (!!e.agentId) return [3 /*break*/, 4];
                    return [4 /*yield*/, safe(function () { return apply($, null); }, undefined)];
                case 3:
                    _a.sent();
                    _a.label = 4;
                case 4: return [2 /*return*/, next(e)];
            }
        });
    }); });
    on('ui.close', function ($, e, next) { return __awaiter(_this, void 0, void 0, function () {
        return __generator(this, function (_a) {
            if (e.id === PANE) {
                placed = false;
                endFloor();
                view = 'session';
                picked = null;
            }
            return [2 /*return*/, next(e)];
        });
    }); }).catch(passOn);
    on('ui.render', { component: 'Pane' }, function ($, e, next) { return __awaiter(_this, void 0, void 0, function () {
        var el, Box, Text, Svg, graphical, width, drawSvg, d, model, cols, files, lines, top, below, alt, svg;
        var _a, _b, _c, _d, _e, _f;
        return __generator(this, function (_g) {
            switch (_g.label) {
                case 0:
                    if (e.requestId !== PANE)
                        return [2 /*return*/, next(e)];
                    el = $.ui.resolve(e);
                    Box = el.Box, Text = el.Text, Svg = el.Svg;
                    graphical = e.surface === 'desktop' || e.surface === 'vscode';
                    width = Math.max(260, Math.min(520, ((_b = (_a = e.props) === null || _a === void 0 ? void 0 : _a.bodyColumns) !== null && _b !== void 0 ? _b : 40) * 8));
                    drawSvg = graphical && Boolean(Svg);
                    if (!(view === 'floor')) return [3 /*break*/, 2];
                    return [4 /*yield*/, logRender($, { surface: e.surface, view: view, kind: drawSvg ? 'svg' : 'lines', tasks: floor.tasks.length, items: floor.items.length })];
                case 1:
                    _g.sent();
                    if (drawSvg)
                        return [2 /*return*/, Svg({ source: (0, render_ts_1.renderFloorSvg)(floor, width), alt: (0, render_ts_1.renderFloorLines)(floor).map(function (l) { return l.text; }).join('\n') })];
                    return [2 /*return*/, linesTree(Box, Text, (0, render_ts_1.renderFloorLines)(floor))];
                case 2:
                    if (!adapter)
                        return [2 /*return*/, Text({ children: ['bake: no project yet'] })];
                    d = drawn();
                    model = (0, render_ts_1.paneModel)(adapter.graph, d.state, skillName, d.ctx);
                    return [4 /*yield*/, logRender($, { surface: e.surface, view: view, kind: drawSvg ? 'svg' : 'lines', project: d.state.project, stage: d.state.stage, waiting: d.state.waiting, route: d.state.route, task: (_d = (_c = d.ctx) === null || _c === void 0 ? void 0 : _c.id) !== null && _d !== void 0 ? _d : null })];
                case 3:
                    _g.sent();
                    cols = Math.max(24, (_f = (_e = e.props) === null || _e === void 0 ? void 0 : _e.bodyColumns) !== null && _f !== void 0 ? _f : 48);
                    files = resources();
                    lines = (0, render_ts_1.renderLines)(model, cols);
                    top = picked ? [backButton($, el, !drawSvg)] : [];
                    below = picked ? [] : pickTree($, el, !drawSvg);
                    if (drawSvg) {
                        alt = lines.map(function (l) { return l.text; }).join('\n') + (files.length ? "\nFiles: ".concat(files.map(function (f) { return f.label; }).join(', ')) : '');
                        svg = Svg({ source: (0, render_ts_1.renderSvg)(model, width), alt: alt });
                        if (!files.length && !top.length && !below.length)
                            return [2 /*return*/, svg];
                        return [2 /*return*/, Box({ flexDirection: 'column', children: __spreadArray(__spreadArray(__spreadArray(__spreadArray([], top, true), [svg], false), resourceTree($, el, false, files), true), below, true) })];
                    }
                    return [2 /*return*/, Box({ flexDirection: 'column', children: __spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray([], top, true), textLines(Text, lines), true), (files.length ? [Text({ children: [''] })] : []), true), resourceTree($, el, true, files), true), (below.length ? __spreadArray([Text({ children: [''] })], below, true) : []), true) })];
            }
        });
    }); });
}
