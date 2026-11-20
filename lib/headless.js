"use strict";
// Headless permission rules (D31). Pure: does a tool call fit an allowed-tools list?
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
exports.DEFAULT_PROTECTED = exports.HEADLESS_BAKE = exports.DEFAULT_ALLOWED_TOOLS = exports.META_TOOLS = exports.READ_ONLY_BASH = void 0;
exports.effectiveAllowed = effectiveAllowed;
exports.commandParts = commandParts;
exports.headlessBakeAllowed = headlessBakeAllowed;
exports.protectedBranches = protectedBranches;
exports.writesByRedirect = writesByRedirect;
exports.shellWords = shellWords;
exports.privilegedBake = privilegedBake;
exports.checkPart = checkPart;
exports.explain = explain;
exports.isAllowed = isAllowed;
exports.allowedToolsArg = allowedToolsArg;
// Read-only commands every unattended run may use, on top of the adapter's list (D31). None of them
// writes files, changes git state, or reaches the network.
exports.READ_ONLY_BASH = [
    'git status', 'git diff', 'git log', 'git show', 'git ls-files', 'git ls-tree', 'git rev-parse',
    'git branch --show-current', 'git merge-base', 'git blame', 'git grep', 'git cat-file',
    'cat', 'head', 'tail', 'wc', 'sort', 'uniq', 'cut', 'tr', 'ls', 'pwd', 'echo', 'printf', 'grep', 'rg',
    'diff', 'basename', 'dirname', 'realpath', 'which', 'date', 'stat', 'true', 'cd',
].map(function (c) { return "Bash(".concat(c, ":*)"); });
// Tools that only load or plan, never act. AskUserQuestion is deferred in -p sessions, so the model
// loads it through ToolSearch first; the guard still stops at AskUserQuestion itself.
exports.META_TOOLS = ['ToolSearch', 'TodoWrite'];
exports.DEFAULT_ALLOWED_TOOLS = [
    'Read',
    'Grep',
    'Glob',
    'Edit',
    'Write',
    'MultiEdit',
    'Agent',
    'Skill',
    'TodoWrite',
    'SendMessage',
    'SubagentHandback',
    'Bash(git add:*)',
    'Bash(git commit:*)',
    // Only the subcommands headlessBakeAllowed accepts pass checkPart.
    'Bash(bake:*)',
];
// What an unattended run of this adapter may use: the read-only set plus the adapter's list.
function effectiveAllowed(adapterList) {
    return __spreadArray([], new Set(__spreadArray(__spreadArray(__spreadArray([], exports.META_TOOLS, true), exports.READ_ONLY_BASH, true), (adapterList !== null && adapterList !== void 0 ? adapterList : exports.DEFAULT_ALLOWED_TOOLS), true)), true);
}
function parse(rule) {
    var _a;
    var m = /^([A-Za-z0-9_*.-]+)(?:\((.*)\))?$/.exec(rule.trim());
    if (!m)
        return { tool: rule.trim(), prefix: null };
    var prefix = (_a = m[2]) !== null && _a !== void 0 ? _a : null;
    if (prefix !== null)
        prefix = prefix.replace(/:\*$/, '').replace(/\*$/, '');
    return { tool: m[1], prefix: prefix };
}
// Splits a shell command into the simple commands it runs, so each must be allowed on its own.
// Splits on && || ; | & and newlines outside quotes; skips heredoc bodies; command substitutions
// ($(...) and backticks, outside single quotes) are split out as commands of their own.
function commandParts(command) {
    var parts = [];
    var cur = '';
    var i = 0;
    var n = command.length;
    var quote = null;
    var heredocs = [];
    var push = function () {
        var t = cur.trim();
        if (t)
            parts.push(t);
        cur = '';
    };
    while (i < n) {
        var c = command[i];
        if (quote === "'") {
            cur += c;
            if (c === "'")
                quote = null;
            i++;
            continue;
        }
        if (c === '\\' && i + 1 < n) {
            cur += c + command[i + 1];
            i += 2;
            continue;
        }
        if (quote === '"') {
            if (c === '"')
                quote = null;
            else if (c === '$' && command[i + 1] === '(') {
                var end = matchParen(command, i + 1);
                parts.push.apply(parts, commandParts(command.slice(i + 2, end)));
                cur += '$(...)';
                i = end + 1;
                continue;
            }
            else if (c === '`') {
                var end = command.indexOf('`', i + 1);
                var stop_1 = end < 0 ? n : end;
                parts.push.apply(parts, commandParts(command.slice(i + 1, stop_1)));
                cur += '`...`';
                i = stop_1 + 1;
                continue;
            }
            cur += c;
            i++;
            continue;
        }
        if (c === "'" || c === '"') {
            quote = c;
            cur += c;
            i++;
            continue;
        }
        if (c === '$' && command[i + 1] === '(') {
            var end = matchParen(command, i + 1);
            parts.push.apply(parts, commandParts(command.slice(i + 2, end)));
            cur += '$(...)';
            i = end + 1;
            continue;
        }
        if (c === '`') {
            var end = command.indexOf('`', i + 1);
            var stop_2 = end < 0 ? n : end;
            parts.push.apply(parts, commandParts(command.slice(i + 1, stop_2)));
            cur += '`...`';
            i = stop_2 + 1;
            continue;
        }
        if (c === '<' && command[i + 1] === '<' && command[i + 2] !== '<') {
            var m = /^<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/.exec(command.slice(i));
            if (m) {
                heredocs.push((m[1] ? 'Q' : 'U') + m[2]);
                cur += m[0];
                i += m[0].length;
                continue;
            }
        }
        if (c === '\n') {
            push();
            i++;
            // Skip heredoc bodies that start after this newline.
            while (heredocs.length) {
                var tag = heredocs.shift();
                var delim = tag.slice(1);
                var lines = command.slice(i).split('\n');
                var consumed = 0;
                var found = false;
                var body = [];
                for (var _i = 0, lines_1 = lines; _i < lines_1.length; _i++) {
                    var line = lines_1[_i];
                    consumed += line.length + 1;
                    if (line.replace(/^\t+/, '') === delim) {
                        found = true;
                        break;
                    }
                    body.push(line);
                }
                // An unquoted heredoc body still expands $(...), backticks and ${...}: those run, so they are commands.
                if (tag[0] === 'U' && /\$\(|`|\$\{/.test(body.join('\n')))
                    parts.push('<heredoc with expansion>');
                i += found ? consumed : n - i;
            }
            continue;
        }
        if (c === ';' || c === '|' || c === '&') {
            // Redirections like 2>&1 and &> are not separators.
            var prev = command[i - 1];
            if (c === '&' && (prev === '>' || prev === '<' || command[i + 1] === '>')) {
                cur += c;
                i++;
                continue;
            }
            push();
            i += command[i + 1] === c ? 2 : 1;
            continue;
        }
        cur += c;
        i++;
    }
    push();
    return parts;
}
function matchParen(s, open) {
    var depth = 0;
    for (var i = open; i < s.length; i++) {
        if (s[i] === '(')
            depth++;
        else if (s[i] === ')') {
            depth--;
            if (depth === 0)
                return i;
        }
    }
    return s.length;
}
function toolMatches(ruleTool, tool) {
    if (ruleTool === tool)
        return true;
    if (ruleTool.endsWith('*'))
        return tool.startsWith(ruleTool.slice(0, -1));
    return false;
}
// bake subcommands an unattended run may call. Approvals, answers, promotions and installs are the
// person's (D10): an unattended run must not approve its own changes or answer its own gates.
exports.HEADLESS_BAKE = ['stage', 'route', 'ask', 'verify', 'handoff', 'doctor', 'paths', 'push-gate', 'help'];
// Commands with a second word an unattended run may call: `gates check`, `task files` (D76), which
// only appends a line to the task's record, and the `spec` subcommands that read a spec or write only its
// index and evidence lines. Other `task` subcommands stay the person's (D38), and `spec new`, `mark` and
// `list` stay blocked as before.
var HEADLESS_BAKE_SUB = { gates: ['check'], task: ['files'], spec: ['show', 'check', 'impact', 'index', 'evidence'] };
// Whether an unattended run may call `bake <sub> <next> ...`. Used by headless.guard and bin/bake.
function headlessBakeAllowed(sub, next) {
    var _a;
    if (exports.HEADLESS_BAKE.includes(sub))
        return true;
    return next !== undefined && ((_a = HEADLESS_BAKE_SUB[sub]) !== null && _a !== void 0 ? _a : []).includes(next);
}
var READ_GIT = new Set(['status', 'diff', 'log', 'show', 'ls-files', 'ls-tree', 'rev-parse', 'branch', 'merge-base', 'blame', 'grep', 'cat-file']);
// Options that make a reading git command write a file or run another program.
var UNSAFE_GIT_OPTS = /(?:^|\s)(?:--output(?:=|\s|$)|--ext-diff\b|--textconv\b|-O\S*|--open-files-in-pager\b|--exec\b|--upload-pack\b|--receive-pack\b)/;
// Branches no automatic commit or push may touch unless the adapter names others (D19 (1)).
exports.DEFAULT_PROTECTED = ['main', 'master', 'develop', 'production', 'release/*'];
function protectedBranches(git) {
    var _a;
    return __spreadArray([], new Set(__spreadArray(__spreadArray([], ((_a = git === null || git === void 0 ? void 0 : git.protected) !== null && _a !== void 0 ? _a : exports.DEFAULT_PROTECTED), true), ((git === null || git === void 0 ? void 0 : git.base) ? [git.base] : []), true)), true);
}
var NO_WORKTREE = { protected: [], inside: function () { return true; } };
function words(part) {
    var _a;
    return ((_a = part.match(/'[^']*'|"[^"]*"|\S+/g)) !== null && _a !== void 0 ? _a : []).map(function (w) { return w.replace(/^['"]|['"]$/g, ''); });
}
function globMatch(pattern, value) {
    return new RegExp('^' + pattern.split('*').map(function (x) { return x.replace(/[.+?^${}()|[\]\\]/g, '\\$&'); }).join('.*') + '$').test(value);
}
// Redirections that write: anything but `2>&1`-style stream merges and `> /dev/null`; and any
// process substitution. Quoted text is ignored.
function writesByRedirect(part) {
    var bare = part.replace(/'[^']*'|"[^"]*"/g, "''");
    if (/[<>]\(/.test(bare))
        return true;
    var re = /(\d*)(>>?|&>>?)\s*(\S*)/g;
    for (var _i = 0, _a = bare.matchAll(re); _i < _a.length; _i++) {
        var m = _a[_i];
        var target = m[3];
        if (m[2] === '>' && /^&\d+$/.test(target))
            continue;
        if (target === '/dev/null')
            continue;
        return true;
    }
    return false;
}
// Splits one simple command into words the way a POSIX shell would for quoting (no expansion):
// single quotes are literal, double quotes keep backslash-escaped ", \\, $ and `, and a bare backslash
// escapes the next character. Returns null when the command uses expansion or is unbalanced.
function shellWords(cmd) {
    var out = [];
    var cur = '';
    var has = false;
    var i = 0;
    while (i < cmd.length) {
        var c = cmd[i];
        if (c === "'") {
            var end = cmd.indexOf("'", i + 1);
            if (end < 0)
                return null;
            cur += cmd.slice(i + 1, end);
            has = true;
            i = end + 1;
        }
        else if (c === '"') {
            i++;
            has = true;
            for (;;) {
                if (i >= cmd.length)
                    return null;
                var d = cmd[i];
                if (d === '"') {
                    i++;
                    break;
                }
                if (d === '\\' && i + 1 < cmd.length && '"\\$`\n'.includes(cmd[i + 1])) {
                    if (cmd[i + 1] !== '\n')
                        cur += cmd[i + 1];
                    i += 2;
                    continue;
                }
                if (d === '$' || d === '`')
                    return null;
                cur += d;
                i++;
            }
        }
        else if (c === '\\') {
            if (i + 1 < cmd.length && cmd[i + 1] !== '\n')
                cur += cmd[i + 1];
            has = true;
            i += 2;
        }
        else if (/\s/.test(c)) {
            if (has)
                out.push(cur);
            cur = '';
            has = false;
            i++;
        }
        else {
            if ('$`;|&<>(){}*?[]#~'.includes(c))
                return null;
            cur += c;
            has = true;
            i++;
        }
    }
    if (has)
        out.push(cur);
    return out;
}
// A bake command the guard runs itself, outside the sandbox (D41): exactly `bake ask ...`,
// `bake handoff ...`, or `bake spec evidence <spec>` (it reads the review record the sandbox hides, D8),
// alone, with plain quoting.
function privilegedBake(command) {
    var words = shellWords(command.trim());
    if (!words || words[0] !== 'bake')
        return null;
    if (words[1] === 'spec' && words[2] === 'evidence' && words.length === 4)
        return { sub: 'spec-evidence', args: [words[3]] };
    if (words[1] !== 'ask' && words[1] !== 'handoff')
        return null;
    return { sub: words[1], args: words.slice(2) };
}
// Checks one simple command beyond its prefix rule: environment prefixes, redirections, git global
// options and unsafe options, branch changes, the shape of a push, and which bake subcommands run.
function checkPart(part, ctx) {
    var _a, _b, _c, _d, _e, _f;
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(part))
        return { ok: false, reason: 'environment assignment before a command' };
    if (writesByRedirect(part))
        return { ok: false, reason: 'output redirection or process substitution' };
    var w = words(part);
    if (w[0] === 'rg' && w.some(function (x) { return /^--pre(-glob)?(=|$)/.test(x); }))
        return { ok: false, reason: 'rg --pre runs a program' };
    if (w[0] === 'sort' && w.slice(1).some(function (x) { return /^-[A-Za-z]*o|^--output|^--compress-program/.test(x); }))
        return { ok: false, reason: 'sort that writes a file or runs a program' };
    // uniq [options] [input [output]]: a second operand is a file it writes.
    if (w[0] === 'uniq' && w.slice(1).filter(function (x) { return !x.startsWith('-'); }).length > 1)
        return { ok: false, reason: 'uniq with an output file' };
    if (w[0] === 'cd' && ctx.worktree) {
        var target = (_a = w[1]) !== null && _a !== void 0 ? _a : '';
        if (!target || !ctx.inside(target))
            return { ok: false, reason: 'cd outside the task worktree' };
    }
    if (/(^|\s|\/)\.\.(\/|\s|$)/.test(part) && /^(bash|sh|python3?|node|ruby|perl)\b/.test((_b = w[0]) !== null && _b !== void 0 ? _b : ''))
        return { ok: false, reason: '.. in a script path' };
    if (w[0] === 'bake' || /\/bake(\.ts)?$/.test((_c = w[0]) !== null && _c !== void 0 ? _c : '')) {
        var sub_1 = (_d = w[1]) !== null && _d !== void 0 ? _d : 'help';
        if (!headlessBakeAllowed(sub_1, w[2]))
            return { ok: false, reason: "bake ".concat(sub_1, " is for the person, not an unattended run (D10)") };
        if (w.some(function (x) { return /^--(command|base|project|remote)(=|$)/.test(x); }))
            return { ok: false, reason: "bake ".concat(sub_1, " with an override flag") };
        return { ok: true };
    }
    if (w[0] !== 'git')
        return { ok: true };
    var i = 1;
    var hasC = false;
    while (i < w.length && w[i].startsWith('-')) {
        var o = w[i];
        if (o === '-C') {
            hasC = true;
            i += 2;
            continue;
        }
        if (o === '--no-pager' || o === '--no-optional-locks') {
            i++;
            continue;
        }
        return { ok: false, reason: "git global option ".concat(o) };
    }
    var sub = (_e = w[i]) !== null && _e !== void 0 ? _e : '';
    if (hasC && !READ_GIT.has(sub))
        return { ok: false, reason: 'git -C is only for reading' };
    if (UNSAFE_GIT_OPTS.test(part))
        return { ok: false, reason: 'unsafe git option' };
    if (sub === 'branch' && w.slice(i + 1).some(function (x) { return /^-[dDmMcCf]$|^--(delete|move|copy|force)/.test(x); }))
        return { ok: false, reason: 'git branch that changes branches' };
    if (sub === 'push') {
        var args = w.slice(i + 1);
        if (args.some(function (x) { return /^(-f|--force.*|--mirror|--delete|-d|--all|--tags|--prune)$/.test(x); }))
            return { ok: false, reason: 'forced, mirror, delete or bulk push' };
        // Read the raw words: quotes, $, backslashes or a leading ':' could rename or delete the target.
        var raw = (_f = part.match(/\S+/g)) !== null && _f !== void 0 ? _f : [];
        if (raw.slice(1).some(function (x) { return /[$`'"\\]/.test(x); }))
            return { ok: false, reason: 'push arguments with quoting or expansion' };
        var refs = args.filter(function (x) { return !x.startsWith('-'); }).slice(1);
        if (!refs.length)
            return { ok: false, reason: 'push without an explicit branch' };
        if (refs.some(function (r) { return r.startsWith(':'); }))
            return { ok: false, reason: 'push that deletes a branch' };
        var _loop_1 = function (r) {
            if (r.startsWith('+'))
                return { value: { ok: false, reason: 'forced refspec' } };
            var dst = (r.includes(':') ? r.split(':')[1] : r).replace(/^refs\/heads\//, '');
            if (!dst || dst === 'HEAD' || ctx.protected.some(function (pat) { return globMatch(pat, dst); }))
                return { value: { ok: false, reason: "push to ".concat(dst || 'an empty ref') } };
        };
        for (var _i = 0, refs_1 = refs; _i < refs_1.length; _i++) {
            var r = refs_1[_i];
            var state_1 = _loop_1(r);
            if (typeof state_1 === "object")
                return state_1.value;
        }
    }
    return { ok: true };
}
// `git -C <dir> diff ...` fits a `git diff` rule; checkPart then limits -C to reading.
function fitsPrefix(part, prefix) {
    if (part === prefix || part.startsWith(prefix + ' ') || (prefix.endsWith('/') && part.startsWith(prefix)))
        return true;
    if (!prefix.startsWith('git '))
        return false;
    var stripped = part.replace(/^git\s+(?:-C\s+(?:"[^"]*"|'[^']*'|\S+)\s+|--no-pager\s+|--no-optional-locks\s+)+/, 'git ');
    return stripped !== part && (stripped === prefix || stripped.startsWith(prefix + ' '));
}
function explain(allowed, tool, input, ctx) {
    if (ctx === void 0) { ctx = NO_WORKTREE; }
    var rules = allowed.map(parse).filter(function (r) { return toolMatches(r.tool, tool); });
    if (!rules.length)
        return { ok: false, reason: "".concat(tool, " is not in headless.allowed_tools") };
    if (tool !== 'Bash')
        return rules.some(function (r) { return r.prefix === null; }) ? { ok: true } : { ok: false, reason: "".concat(tool, " is only allowed with a prefix") };
    var command = typeof input.command === 'string' ? input.command : '';
    var parts = commandParts(command);
    if (!parts.length)
        return { ok: false, reason: 'empty command' };
    var _loop_2 = function (part) {
        // A bare `<tool> --version` (a name on PATH, no path) only reports a version; the sandbox contains it (D41).
        var versionOnly = /^[A-Za-z0-9._+-]+ (--version|-V|version)$/.test(part);
        if (!versionOnly && !rules.some(function (r) { return r.prefix === null || fitsPrefix(part, r.prefix); }))
            return { value: { ok: false, reason: "".concat(part.slice(0, 100), " is not allowed") } };
        var v = checkPart(part, ctx);
        if (!v.ok)
            return { value: v };
    };
    for (var _i = 0, parts_1 = parts; _i < parts_1.length; _i++) {
        var part = parts_1[_i];
        var state_2 = _loop_2(part);
        if (typeof state_2 === "object")
            return state_2.value;
    }
    return { ok: true };
}
function isAllowed(allowed, tool, input, ctx) {
    if (ctx === void 0) { ctx = NO_WORKTREE; }
    return explain(allowed, tool, input, ctx).ok;
}
// Tools for `claude --allowedTools`, the same list the guard enforces.
function allowedToolsArg(allowed) {
    return allowed.join(',');
}
