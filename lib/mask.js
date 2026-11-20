"use strict";
// Secret patterns (D19, taken from the team push gate's pattern list) and code removal (D32). Pure.
Object.defineProperty(exports, "__esModule", { value: true });
exports.CODE_OMITTED = exports.SECRET_PATTERNS = void 0;
exports.maskSecrets = maskSecrets;
exports.findSecrets = findSecrets;
exports.stripCode = stripCode;
exports.sanitize = sanitize;
var Q = "[\"']";
var NQ = "[^\"'\\s]";
exports.SECRET_PATTERNS = [
    { name: 'private key', where: 'all', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
    { name: 'AWS access key', where: 'all', re: /AKIA[0-9A-Z]{16}/ },
    { name: 'GitHub token', where: 'all', re: /(?:ghp|gho|ghs|ghu)_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{20,}/ },
    { name: 'Slack token', where: 'all', re: /xox[abprs]-[A-Za-z0-9-]{10,}/ },
    { name: 'Google API key', where: 'all', re: /AIza[0-9A-Za-z_-]{35}/ },
    { name: 'API secret key', where: 'all', re: /sk-[A-Za-z0-9_-]{20,}/ },
    {
        name: 'quoted credential',
        where: 'code',
        re: new RegExp("(?:api[_-]?key|secret|passw(?:or)?d|access[_-]?token|client[_-]?secret)".concat(Q, "?\\s*[:=]\\s*").concat(Q).concat(NQ, "{8,}").concat(Q), 'i'),
    },
];
function maskSecrets(text) {
    var hits = [];
    var out = text;
    var _loop_1 = function (p) {
        var g = new RegExp(p.re.source, p.re.flags.includes('g') ? p.re.flags : p.re.flags + 'g');
        out = out.replace(g, function () {
            hits.push(p.name);
            return "[REDACTED:".concat(p.name, "]");
        });
    };
    for (var _i = 0, SECRET_PATTERNS_1 = exports.SECRET_PATTERNS; _i < SECRET_PATTERNS_1.length; _i++) {
        var p = SECRET_PATTERNS_1[_i];
        _loop_1(p);
    }
    return { text: out, hits: hits };
}
function findSecrets(text) {
    return exports.SECRET_PATTERNS.filter(function (p) { return p.re.test(text); }).map(function (p) { return p.name; });
}
exports.CODE_OMITTED = '[code omitted: see refs]';
// Removes fenced code blocks and indented code blocks; inline `identifiers` stay.
function stripCode(text) {
    var blocks = 0;
    var out = text.replace(/(^|\n)[ \t]*(```|~~~)[^\n]*\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|$)/g, function (_m, lead) {
        blocks += 1;
        return "".concat(lead).concat(exports.CODE_OMITTED);
    });
    // An unterminated fence: drop everything after it.
    out = out.replace(/(^|\n)[ \t]*(```|~~~)[^\n]*(\n[\s\S]*)?$/, function (_m, lead) {
        blocks += 1;
        return "".concat(lead).concat(exports.CODE_OMITTED);
    });
    // Long inline code spans look like pasted code, not identifiers.
    out = out.replace(/`([^`\n]{120,})`/g, function () {
        blocks += 1;
        return exports.CODE_OMITTED;
    });
    return { text: out, blocks: blocks };
}
// Both steps, for any free text that goes into $BAKE_HOME.
function sanitize(text) {
    var code = stripCode(text);
    var masked = maskSecrets(code.text);
    return { text: masked.text, secrets: masked.hits, codeBlocks: code.blocks };
}
