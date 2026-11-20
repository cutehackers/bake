"use strict";
// Correction record format (SPEC §7). Pure: build, validate, serialize, parse.
Object.defineProperty(exports, "__esModule", { value: true });
exports.REF_RE = exports.STATUSES = exports.SOURCES = exports.SEVERITIES = void 0;
exports.slugify = slugify;
exports.correctionId = correctionId;
exports.buildCorrection = buildCorrection;
exports.serializeCorrection = serializeCorrection;
exports.parseCorrection = parseCorrection;
var types_ts_1 = require("./types.ts");
var mask_ts_1 = require("./mask.ts");
exports.SEVERITIES = ['blocker', 'major', 'minor'];
exports.SOURCES = ['human', 'ci', 'revert', 'regression-fix', 'monitor'];
exports.STATUSES = ['open', 'promoted', 'dismissed'];
// A reference to code: path, optional line range, optional sha. Never the code itself (D32).
exports.REF_RE = /^[^\s:@]+(?::\d+(?:-\d+)?)?(?:@[0-9a-f]{7,40})?$|^[0-9a-f]{7,40}$|^https?:\/\/\S+$/;
function slugify(text) {
    var s = text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40)
        .replace(/-+$/, '');
    return s || 'correction';
}
function correctionId(createdAt, slugSource) {
    var d = createdAt.toISOString().slice(0, 10);
    return "".concat(d, "-").concat(slugify(slugSource));
}
var FREE_TEXT = ['target', 'basis', 'produced', 'corrected_to', 'reason'];
function buildCorrection(input, now) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j;
    var errors = [];
    var secrets = [];
    var codeBlocks = 0;
    var clean = {};
    for (var _i = 0, FREE_TEXT_1 = FREE_TEXT; _i < FREE_TEXT_1.length; _i++) {
        var k = FREE_TEXT_1[_i];
        var v = input[k];
        if (v === undefined)
            continue;
        var s = (0, mask_ts_1.sanitize)(String(v));
        secrets.push.apply(secrets, s.secrets);
        codeBlocks += s.codeBlocks;
        clean[k] = s.text.trim();
    }
    for (var _k = 0, _l = ['target', 'produced', 'corrected_to', 'reason']; _k < _l.length; _k++) {
        var k = _l[_k];
        if (!clean[k])
            errors.push("".concat(k, " is required"));
    }
    if (!exports.SEVERITIES.includes(input.severity))
        errors.push("severity must be one of ".concat(exports.SEVERITIES.join(', ')));
    var source = (_a = input.source) !== null && _a !== void 0 ? _a : 'human';
    if (!exports.SOURCES.includes(source))
        errors.push("source must be one of ".concat(exports.SOURCES.join(', ')));
    var stage = (_b = input.stage) !== null && _b !== void 0 ? _b : 'conversation';
    if (stage !== 'conversation' && !(0, types_ts_1.isStageId)(stage))
        errors.push("stage must be \"conversation\" or a stage id");
    var refs = ((_c = input.refs) !== null && _c !== void 0 ? _c : []).map(function (r) { return r.trim(); }).filter(Boolean);
    for (var _m = 0, refs_1 = refs; _m < refs_1.length; _m++) {
        var r = refs_1[_m];
        if (!exports.REF_RE.test(r))
            errors.push("ref \"".concat(r, "\" must look like path:line-range@sha, a sha, or a URL"));
    }
    var correction = {
        id: correctionId(now, (_e = (_d = input.slug) !== null && _d !== void 0 ? _d : clean.target) !== null && _e !== void 0 ? _e : 'correction'),
        created_at: now.toISOString(),
        project: input.project,
        session_id: input.session_id,
        run_id: input.run_id,
        stage: stage,
        target: (_f = clean.target) !== null && _f !== void 0 ? _f : '',
        basis: clean.basis,
        source: source,
        severity: input.severity,
        status: 'open',
        refs: refs,
        produced: (_g = clean.produced) !== null && _g !== void 0 ? _g : '',
        corrected_to: (_h = clean.corrected_to) !== null && _h !== void 0 ? _h : '',
        reason: (_j = clean.reason) !== null && _j !== void 0 ? _j : '',
    };
    return { correction: correction, secrets: secrets, codeBlocks: codeBlocks, errors: errors };
}
// Plain YAML scalar when safe, JSON-quoted otherwise.
function yamlScalar(v) {
    var unsafe = v === '' ||
        /\n|: | #|^\s|\s$/.test(v) ||
        /^[-?:,\[\]{}#&*!|>'"%@`]/.test(v) ||
        /^(?:true|false|yes|no|null|~|-?\d+(?:\.\d+)?)$/i.test(v);
    return unsafe ? JSON.stringify(v) : v;
}
var HEADER_KEYS = [
    'id',
    'created_at',
    'project',
    'session_id',
    'run_id',
    'stage',
    'target',
    'basis',
    'source',
    'severity',
    'status',
    'promoted_to',
];
function serializeCorrection(c) {
    var lines = ['---'];
    for (var _i = 0, HEADER_KEYS_1 = HEADER_KEYS; _i < HEADER_KEYS_1.length; _i++) {
        var k = HEADER_KEYS_1[_i];
        var v = c[k];
        if (v === undefined || v === '')
            continue;
        lines.push("".concat(k, ": ").concat(yamlScalar(String(v))));
    }
    if (c.refs.length) {
        lines.push('refs:');
        for (var _a = 0, _b = c.refs; _a < _b.length; _a++) {
            var r = _b[_a];
            lines.push("  - ".concat(yamlScalar(r)));
        }
    }
    else {
        lines.push('refs: []');
    }
    lines.push('---');
    lines.push("produced: ".concat(oneBlock(c.produced)));
    lines.push("corrected_to: ".concat(oneBlock(c.corrected_to)));
    lines.push("reason: ".concat(oneBlock(c.reason)));
    return lines.join('\n') + '\n';
}
// Body fields keep their text; continuation lines are indented two spaces.
function oneBlock(text) {
    return text.replace(/\n/g, '\n  ');
}
function parseScalar(raw) {
    var t = raw.trim();
    if (t.startsWith('"')) {
        try {
            return JSON.parse(t);
        }
        catch (_a) {
            return t;
        }
    }
    return t;
}
function parseCorrection(text) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k;
    var m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
    if (!m)
        return null;
    var head = {};
    var refs = [];
    var inRefs = false;
    for (var _i = 0, _l = m[1].split('\n'); _i < _l.length; _i++) {
        var line = _l[_i];
        if (inRefs && /^\s+-\s/.test(line)) {
            refs.push(parseScalar(line.replace(/^\s+-\s/, '')));
            continue;
        }
        inRefs = false;
        var kv = /^([a-z_]+):\s?(.*)$/.exec(line);
        if (!kv)
            continue;
        if (kv[1] === 'refs') {
            inRefs = kv[2].trim() !== '[]';
            continue;
        }
        head[kv[1]] = parseScalar(kv[2]);
    }
    var body = {};
    var key = null;
    for (var _m = 0, _o = m[2].split('\n'); _m < _o.length; _m++) {
        var line = _o[_m];
        var kv = /^(produced|corrected_to|reason):\s?(.*)$/.exec(line);
        if (kv) {
            key = kv[1];
            body[key] = kv[2];
        }
        else if (key && line.startsWith('  ')) {
            body[key] += '\n' + line.slice(2);
        }
    }
    if (!head.id)
        return null;
    return {
        id: head.id,
        created_at: (_a = head.created_at) !== null && _a !== void 0 ? _a : '',
        project: (_b = head.project) !== null && _b !== void 0 ? _b : '',
        session_id: head.session_id,
        run_id: head.run_id,
        stage: ((_c = head.stage) !== null && _c !== void 0 ? _c : 'conversation'),
        target: (_d = head.target) !== null && _d !== void 0 ? _d : '',
        basis: head.basis,
        source: ((_e = head.source) !== null && _e !== void 0 ? _e : 'human'),
        severity: ((_f = head.severity) !== null && _f !== void 0 ? _f : 'minor'),
        status: ((_g = head.status) !== null && _g !== void 0 ? _g : 'open'),
        promoted_to: head.promoted_to,
        refs: refs,
        produced: ((_h = body.produced) !== null && _h !== void 0 ? _h : '').trimEnd(),
        corrected_to: ((_j = body.corrected_to) !== null && _j !== void 0 ? _j : '').trimEnd(),
        reason: ((_k = body.reason) !== null && _k !== void 0 ? _k : '').trimEnd(),
    };
}
