"use strict";
// Spec placement from adapter `layout` (spec 2026-11-12 D9, F7). Pure.
// Templates are slash-separated paths with placeholders {id}, {n}, {slug}, {topic}; each fills part of one
// segment. Without `layout` the placement is the folder layout under specs_dir or $BAKE_HOME/<project>/specs/.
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
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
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
exports.PLACEHOLDERS = void 0;
exports.templateRegex = templateRegex;
exports.matchLayout = matchLayout;
exports.expandLayout = expandLayout;
exports.effectiveLayout = effectiveLayout;
exports.artifactPatterns = artifactPatterns;
exports.hasFixedFolder = hasFixedFolder;
exports.validateLayout = validateLayout;
exports.ignoredLocationFields = ignoredLocationFields;
exports.migrateLocation = migrateLocation;
exports.specLocation = specLocation;
exports.layoutRoots = layoutRoots;
exports.isFolderLayout = isFolderLayout;
exports.PLACEHOLDERS = ['id', 'n', 'slug', 'topic'];
// The only file and folder names core knows: the default folder layout (I1).
var SPEC_FILE = 'spec.md';
var TASKS_DIR = 'tasks/';
var RESEARCH_DIR = 'research/';
var FOLDER_SPEC = "{id}/".concat(SPEC_FILE);
var FOLDER_TASKS = "".concat(TASKS_DIR, "{n}-{slug}.md");
var FOLDER_RESEARCH = "".concat(RESEARCH_DIR, "{topic}.md");
var PLACEHOLDER = /\{([A-Za-z]+)\}/g;
var LAST_ONLY = ['n', 'slug', 'topic'];
var REQUIRED = { spec: ['id'], tasks: ['id', 'n'], research: ['id', 'topic'] };
function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
// Splits a template into literal and placeholder parts.
function parts(template) {
    var out = [];
    var last = 0;
    for (var _i = 0, _a = template.matchAll(PLACEHOLDER); _i < _a.length; _i++) {
        var m = _a[_i];
        out.push({ lit: template.slice(last, m.index), ph: m[1] });
        last = m.index + m[0].length;
    }
    out.push({ lit: template.slice(last), ph: null });
    return out;
}
// `^…$`, literals escaped, each placeholder `[^/]+` (D9). Used for artifact detection.
function templateRegex(template) {
    return '^' + parts(template).map(function (p) { return escapeRegex(p.lit) + (p.ph ? '[^/]+' : ''); }).join('') + '$';
}
// The placeholder values a path fills, or null. {n} is digits; a repeated placeholder must repeat its value.
function matchLayout(template, relPath) {
    var names = [];
    var src = parts(template)
        .map(function (p) {
        if (!p.ph)
            return escapeRegex(p.lit);
        names.push(p.ph);
        return escapeRegex(p.lit) + (p.ph === 'n' ? '(\\d+)' : '([^/]+)');
    })
        .join('');
    var m = new RegExp('^' + src + '$').exec(relPath);
    if (!m)
        return null;
    var values = {};
    for (var i = 0; i < names.length; i++) {
        var v = m[i + 1];
        if (names[i] in values && values[names[i]] !== v)
            return null;
        values[names[i]] = v;
    }
    return values;
}
// Fills every placeholder, or null when a value is missing, empty, or holds a slash.
function expandLayout(template, values) {
    var ok = true;
    var out = template.replace(PLACEHOLDER, function (_, name) {
        var v = values[name];
        var s = v === undefined ? '' : String(v);
        if (!s || s.includes('/'))
            ok = false;
        return s;
    });
    return ok ? out : null;
}
function folderDefaults(spec) {
    if (!spec.endsWith(FOLDER_SPEC) || (spec.length > FOLDER_SPEC.length && !spec.endsWith('/' + FOLDER_SPEC)))
        return {};
    var dir = spec.slice(0, spec.length - SPEC_FILE.length);
    return { tasks: dir + FOLDER_TASKS, research: dir + FOLDER_RESEARCH };
}
// D9: `layout` when present (old fields ignored), else the folder layout under specs_dir, else under
// `homeSpecs` ($BAKE_HOME/<project>/specs, absolute).
function effectiveLayout(adapter, homeSpecs) {
    var _a, _b;
    var l = adapter.layout;
    if (l) {
        var d = folderDefaults(l.spec);
        var tasks = (_a = l.tasks) !== null && _a !== void 0 ? _a : d.tasks;
        var research = (_b = l.research) !== null && _b !== void 0 ? _b : d.research;
        return __assign(__assign(__assign({ source: 'layout', spec: l.spec }, (tasks ? { tasks: tasks } : {})), (research ? { research: research } : {})), (l.named ? { named: l.named } : {}));
    }
    var base = adapter.specs_dir ? adapter.specs_dir.replace(/\/+$/, '') : homeSpecs.replace(/\/+$/, '');
    var spec = "".concat(base, "/").concat(FOLDER_SPEC);
    return __assign({ source: adapter.specs_dir ? 'specs_dir' : 'home', spec: spec }, folderDefaults(spec));
}
// Regexes stage.detect matches written paths against (main:D68). They recognize what a project skill writes, so a
// `layout` makes them only for an adapter with a project skill; /bake knows its spec from the task record. Without
// `layout`: `artifacts` as written.
function artifactPatterns(adapter) {
    var _a;
    var l = adapter.layout;
    if (!l)
        return adapter.artifacts ? __assign({}, adapter.artifacts) : {};
    if (!adapter.skill || adapter.skill === 'bake')
        return {};
    var tasks = (_a = l.tasks) !== null && _a !== void 0 ? _a : folderDefaults(l.spec).tasks;
    return __assign({ spec: templateRegex(l.spec) }, (tasks ? { tasks: templateRegex(tasks) } : {}));
}
function checkPath(value, at) {
    if (typeof value !== 'string' || !value)
        return { path: at, message: 'must be a non-empty string' };
    if (value.startsWith('/') || value.startsWith('~') || /^[A-Za-z]:/.test(value))
        return { path: at, message: 'must be relative to the repo root, not an absolute path' };
    if (value.split('/').includes('..'))
        return { path: at, message: 'must not contain a ".." segment' };
    return null;
}
function checkTemplate(value, at, required) {
    var base = checkPath(value, at);
    if (base)
        return base;
    var t = value;
    var segs = t.split('/');
    for (var _i = 0, _a = segs.entries(); _i < _a.length; _i++) {
        var _b = _a[_i], i = _b[0], seg = _b[1];
        for (var _c = 0, _d = seg.matchAll(PLACEHOLDER); _c < _d.length; _c++) {
            var m = _d[_c];
            var name_1 = m[1];
            if (!exports.PLACEHOLDERS.includes(name_1))
                return { path: at, message: "unknown placeholder {".concat(name_1, "}; use {id}, {n}, {slug}, {topic}") };
            if (i < segs.length - 1 && LAST_ONLY.includes(name_1))
                return { path: at, message: "{".concat(name_1, "} must be in the last segment") };
        }
    }
    // The first segment is a fixed folder: otherwise the folders an unattended run may edit (layoutRoots) would be the
    // whole repository (review 2026-11-12). `.` and empty segments name no folder (D93).
    if (!hasFixedFolder(t))
        return { path: at, message: segs[0].includes('{') ? 'must start with a fixed folder, not a placeholder' : 'must start with a fixed folder' };
    var missing = required.filter(function (r) { return !t.includes("{".concat(r, "}")); });
    if (missing.length)
        return { path: at, message: "must contain ".concat(missing.map(function (m) { return "{".concat(m, "}"); }).join(' and ')) };
    return null;
}
// D93: after `.` and empty segments, the first segment is a name without a placeholder. `absolute` drops the same
// segments, so this is the folder layoutRoots starts from.
function hasFixedFolder(p) {
    var first = p.split('/').find(function (x) { return x !== '.' && x !== ''; });
    return first !== undefined && !first.includes('{');
}
// F7: one error per bad field, with its path and reason.
function validateLayout(value, at) {
    if (at === void 0) { at = 'layout'; }
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return [{ path: at, message: 'must be an object' }];
    var l = value;
    var errs = [];
    for (var _i = 0, _a = ['spec', 'tasks', 'research']; _i < _a.length; _i++) {
        var k = _a[_i];
        if (k !== 'spec' && l[k] === undefined)
            continue;
        var e = checkTemplate(l[k], "".concat(at, ".").concat(k), REQUIRED[k]);
        if (e)
            errs.push(e);
    }
    if (l.named !== undefined) {
        if (!l.named || typeof l.named !== 'object' || Array.isArray(l.named))
            errs.push({ path: "".concat(at, ".named"), message: 'must be an object of alias to path' });
        else
            for (var _b = 0, _c = Object.entries(l.named); _b < _c.length; _b++) {
                var _d = _c[_b], k = _d[0], v = _d[1];
                var e = checkPath(v, "".concat(at, ".named.").concat(k));
                if (e)
                    errs.push(e);
            }
    }
    return errs;
}
// F10: the old location fields `layout` makes bake ignore, in a fixed order. `bake adapter validate` and
// `bake doctor` print them as a warning.
function ignoredLocationFields(a) {
    var _a, _b;
    if (!(a === null || a === void 0 ? void 0 : a.layout))
        return [];
    return __spreadArray(__spreadArray(__spreadArray([], (a.specs_dir !== undefined ? ['specs_dir'] : []), true), (((_a = a.artifacts) === null || _a === void 0 ? void 0 : _a.spec) !== undefined ? ['artifacts.spec'] : []), true), (((_b = a.artifacts) === null || _b === void 0 ? void 0 : _b.tasks) !== undefined ? ['artifacts.tasks'] : []), true);
}
/**
 * spec 2026-11-12 D13: the lossless move of an adapter's spec location from `specs_dir` to `layout.spec`, or null
 * when there is nothing to move or the move would lose something: an existing `layout` (it already wins, D9),
 * `artifacts` regexes (a layout would silence them), a project skill (its files are not under specs_dir), or a
 * `specs_dir` that is absolute or leaves the repository.
 */
function migrateLocation(a) {
    if (typeof a.specs_dir !== 'string' || a.layout !== undefined || a.artifacts !== undefined)
        return null;
    // A project skill writes its own files elsewhere (main:D65): its layout is the person's or infer's to state.
    if (a.skill && a.skill !== 'bake')
        return null;
    // Only spellings of the same folder are normalized; a backslash is a file name character on macOS, not a separator.
    var dir = a.specs_dir.replace(/^(\.\/)+/, '').replace(/\/+$/, '');
    if (!dir || dir.includes('\\') || dir.startsWith('/') || /^[A-Za-z]:/.test(dir) || dir.split('/').includes('..'))
        return null;
    var spec = "".concat(dir, "/{id}/spec.md");
    if (validateLayout({ spec: spec }).length)
        return null;
    var _gone = a.specs_dir, rest = __rest(a, ["specs_dir"]);
    return { next: __assign(__assign({}, rest), { layout: { spec: spec } }), changes: ["specs_dir: ".concat(a.specs_dir, " -> layout.spec: ").concat(spec)] };
}
function absolute(t, base) {
    var clean = t.split('/').filter(function (x, i) { return x !== '.' && (x !== '' || i === 0); }).join('/');
    if (clean.startsWith('/'))
        return clean;
    return base.repo ? "".concat(base.repo.replace(/\/+$/, ''), "/").concat(clean) : null;
}
// The folder of a template's last segment, with {id} filled: the task or research folder of one spec.
function folderOf(t, id) {
    var dir = t.split('/').slice(0, -1).join('/');
    return dir.split('{id}').join(id);
}
function specLocation(adapter, specId, base) {
    var l = effectiveLayout(adapter, base.homeSpecs);
    var spec = absolute(l.spec.split('{id}').join(specId), base);
    if (!spec)
        return null;
    var tasks = l.tasks ? absolute(folderOf(l.tasks, specId), base) : null;
    var research = l.research ? absolute(folderOf(l.research, specId), base) : null;
    return { spec: spec, tasks: tasks, research: research };
}
// The fixed folders above every template (the part before the first segment with a placeholder): where spec,
// task and research files may be written. Repeated or nested folders are listed once.
function layoutRoots(adapter, base) {
    var l = effectiveLayout(adapter, base.homeSpecs);
    var found = [];
    for (var _i = 0, _a = [l.spec, l.tasks, l.research]; _i < _a.length; _i++) {
        var t = _a[_i];
        if (!t)
            continue;
        var segs = t.split('/');
        var k = segs.findIndex(function (x) { return x.includes('{'); });
        var root = absolute(segs.slice(0, k < 0 ? segs.length - 1 : k).join('/'), base);
        if (root)
            found.push(root);
    }
    // Widest first, so a folder inside another is dropped whatever the template order.
    var out = [];
    var _loop_1 = function (root) {
        if (!out.some(function (o) { return root === o || root.startsWith(o + '/'); }))
            out.push(root);
    };
    for (var _b = 0, _c = found.sort(function (a, b) { return a.length - b.length; }); _b < _c.length; _b++) {
        var root = _c[_b];
        _loop_1(root);
    }
    return out;
}
// The folder layout bake makes: `<root>/{id}/spec.md` (spec folders with tasks/ and research/ inside).
function isFolderLayout(l) {
    return /(^|\/)\{id\}\/spec\.md$/.test(l.spec);
}
