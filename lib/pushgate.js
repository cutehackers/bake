"use strict";
// Push gate (D19 (2)): scan every commit in the push range for secret patterns (core) and
// sensitive paths (adapter git.sensitive_paths). Pure: takes `git log -p` text.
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
exports.parseDiff = parseDiff;
exports.globToRegex = globToRegex;
exports.matchesAny = matchesAny;
exports.scan = scan;
exports.formatFindings = formatFindings;
var mask_ts_1 = require("./mask.ts");
// Test and fixture files are skipped for "code" patterns only, like the team gate.
var TEST_PATH = /(^|\/)(test|tests|__tests__|spec|specs|fixtures?|testdata)\/|(_test|\.test|\.spec)\.[A-Za-z0-9]+$/;
// Parses `git log -p --format=` (or `git diff`) output into added lines per file.
function parseDiff(text) {
    var files = new Map();
    var current = null;
    for (var _i = 0, _a = text.split('\n'); _i < _a.length; _i++) {
        var line = _a[_i];
        if (line.startsWith('+++ ')) {
            var p = line.slice(4).trim();
            // A deleted file keeps the path from its `diff --git` line.
            current = p === '/dev/null' ? null : p.replace(/^b\//, '');
            if (current && !files.has(current))
                files.set(current, []);
            continue;
        }
        if (line.startsWith('diff --git ')) {
            var m = / b\/(.+)$/.exec(line);
            current = m ? m[1] : null;
            if (current && !files.has(current))
                files.set(current, []);
            continue;
        }
        if (current && line.startsWith('+') && !line.startsWith('+++'))
            files.get(current).push(line.slice(1));
    }
    return __spreadArray([], files.entries(), true).map(function (_a) {
        var path = _a[0], added = _a[1];
        return ({ path: path, added: added });
    });
}
// Glob: "**" any path, "*" any run without "/", "?" one char. A pattern without "/" matches the basename too.
function globToRegex(glob) {
    var re = '';
    for (var i = 0; i < glob.length; i++) {
        var c = glob[i];
        if (c === '*' && glob[i + 1] === '*') {
            re += '.*';
            i++;
            if (glob[i + 1] === '/')
                i++;
        }
        else if (c === '*')
            re += '[^/]*';
        else if (c === '?')
            re += '[^/]';
        else
            re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
    return new RegExp(glob.includes('/') ? "^".concat(re, "$") : "(^|/)".concat(re, "$"));
}
function matchesAny(path, globs) {
    return globs.some(function (g) { return globToRegex(g).test(path); });
}
function scan(files, sensitivePaths) {
    var out = [];
    var seen = new Set();
    var push = function (f) {
        var k = "".concat(f.category, "|").concat(f.path, "|").concat(f.name);
        if (!seen.has(k)) {
            seen.add(k);
            out.push(f);
        }
    };
    for (var _i = 0, files_1 = files; _i < files_1.length; _i++) {
        var f = files_1[_i];
        for (var _a = 0, sensitivePaths_1 = sensitivePaths; _a < sensitivePaths_1.length; _a++) {
            var g = sensitivePaths_1[_a];
            if (globToRegex(g).test(f.path))
                push({ category: 'sensitive-path', path: f.path, name: g });
        }
        var text = f.added.join('\n');
        for (var _b = 0, SECRET_PATTERNS_1 = mask_ts_1.SECRET_PATTERNS; _b < SECRET_PATTERNS_1.length; _b++) {
            var p = SECRET_PATTERNS_1[_b];
            if (p.where === 'code' && TEST_PATH.test(f.path))
                continue;
            if (p.re.test(text))
                push({ category: 'secret', path: f.path, name: p.name });
        }
    }
    return out;
}
// Never prints matched text: only the file and the pattern name.
function formatFindings(findings) {
    return findings.map(function (f) { return "".concat(f.category, ": ").concat(f.path, " (").concat(f.name, ")"); }).join('\n');
}
