"use strict";
// 블록 형식 spec(D1–D7, D10, spec 2026-11-12-spec-format-units)을 읽고, 쓰인 관계를 검사하고, 색인을 만들고,
// 조각(closure)과 영향 범위(dependents)를 관계로 계산한다. 파일 경로가 아니라 문서 본문과 파싱한 값을 받는 순수 함수다.
// node 내장 모듈을 쓰지 않는다(해시와 UTF-8 길이도 여기서 직접 센다).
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
exports.RELATION_FIELDS = exports.REQUIRED = exports.FIELD_ORDER = exports.FILE_BYTES = exports.BLOCK_BYTES = exports.INDEX_END = exports.INDEX_START = void 0;
exports.utf8Length = utf8Length;
exports.fnv1a = fnv1a;
exports.blockHash = blockHash;
exports.parseRef = parseRef;
exports.findRefs = findRefs;
exports.resolveRef = resolveRef;
exports.parseSpec = parseSpec;
exports.parseTask = parseTask;
exports.renderIndex = renderIndex;
exports.replaceIndex = replaceIndex;
exports.formatIssue = formatIssue;
exports.checkSpec = checkSpec;
exports.closure = closure;
exports.renderFragment = renderFragment;
exports.dependents = dependents;
exports.renderImpact = renderImpact;
exports.setEvidence = setEvidence;
exports.INDEX_START = '<!-- bake: index -->';
exports.INDEX_END = '<!-- bake: index end -->';
exports.BLOCK_BYTES = 2000;
exports.FILE_BYTES = 40000;
exports.FIELD_ORDER = {
    D: ['by', 'status', 'area', 'basis', 'depends', 'replaces'],
    I: ['by', 'area', 'basis', 'replaces'],
    A: ['covers', 'check', 'evidence'],
    F: ['basis'],
    R: ['basis'],
    X: ['source', 'basis'],
    O: ['decides'],
};
exports.REQUIRED = {
    D: ['by', 'status'], I: ['by'], A: ['covers', 'check'], F: ['basis'], R: ['basis'], X: ['source'], O: ['decides'],
};
exports.RELATION_FIELDS = ['basis', 'depends', 'covers', 'replaces', 'decides'];
var FOLLOW = ['basis', 'depends'];
var STATUSES = ['proposed', 'decided'];
/** 종류마다 놓이는 `## <n>.` 절 번호. X는 research 파일이나 §1. */
var SECTION_OF = { I: 4, D: 5, F: 6, R: 7, A: 8, O: 9 };
// --- 바이트와 해시 ---
function codePoints(s, each) {
    for (var _i = 0, s_1 = s; _i < s_1.length; _i++) {
        var ch = s_1[_i];
        each(ch.codePointAt(0));
    }
}
/** UTF-8 바이트 수. */
function utf8Length(s) {
    var n = 0;
    codePoints(s, function (cp) { n += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4; });
    return n;
}
/** UTF-8 바이트 위의 FNV-1a 32비트, 16진 8자. */
function fnv1a(s) {
    var h = 0x811c9dc5;
    var byte = function (b) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; };
    codePoints(s, function (cp) {
        if (cp >= 0xd800 && cp <= 0xdfff)
            cp = 0xfffd;
        if (cp < 0x80)
            byte(cp);
        else if (cp < 0x800) {
            byte(0xc0 | (cp >> 6));
            byte(0x80 | (cp & 63));
        }
        else if (cp < 0x10000) {
            byte(0xe0 | (cp >> 12));
            byte(0x80 | ((cp >> 6) & 63));
            byte(0x80 | (cp & 63));
        }
        else {
            byte(0xf0 | (cp >> 18));
            byte(0x80 | ((cp >> 12) & 63));
            byte(0x80 | ((cp >> 6) & 63));
            byte(0x80 | (cp & 63));
        }
    });
    return h.toString(16).padStart(8, '0');
}
/** 블록 본문 해시(앞 8자). `evidence` 줄은 뺀다(D5, D8). */
function blockHash(b) {
    var skip = new Set(b.fields.filter(function (f) { return f.name === 'evidence'; }).map(function (f) { return f.line; }));
    var lines = b.text.split('\n').filter(function (_, i) { return !skip.has(b.line + i); });
    return fnv1a(lines.join('\n'));
}
// --- 참조 ---
var REF_BODY = '(?:([A-Za-z0-9][A-Za-z0-9._-]*):)?([DIAFRXO]\\d+)';
var REF_ANCHORED = new RegExp("^".concat(REF_BODY, "$"));
var refScanner = function () { return new RegExp("(?<![\\w.:/-])".concat(REF_BODY, "(?!\\w)"), 'g'); };
/** `<ID>` 또는 `<spec-id>:<ID>`. `A-1` 꼴과 그 밖의 것은 null. */
function parseRef(s) {
    var _a;
    var m = REF_ANCHORED.exec(s.trim());
    return m ? { spec: (_a = m[1]) !== null && _a !== void 0 ? _a : null, id: m[2] } : null;
}
/** 문장 속 참조 낱말(접두어와 숫자). */
function findRefs(line) {
    var out = [];
    for (var _i = 0, _a = line.matchAll(refScanner()); _i < _a.length; _i++) {
        var m = _a[_i];
        out.push({ ref: m[0], index: m.index });
    }
    return out;
}
var keyOf = function (b) { return "".concat(b.spec, ":").concat(b.id); };
/** 참조를 블록으로 푼다. 맨 ID는 `from` spec 안에서, spec id는 정확히 같은 것만(줄인 이름은 풀리지 않는다). */
function resolveRef(specs, from, ref) {
    var _a, _b;
    var r = parseRef(ref);
    if (!r)
        return null;
    var specId = (_a = r.spec) !== null && _a !== void 0 ? _a : from;
    if (specId === null)
        return null;
    var s = specs.find(function (x) { return x.id === specId; });
    return (_b = s === null || s === void 0 ? void 0 : s.blocks.find(function (b) { return b.id === r.id; })) !== null && _b !== void 0 ? _b : null;
}
function fieldValues(b, names) {
    var out = [];
    for (var _i = 0, _a = b.fields; _i < _a.length; _i++) {
        var f = _a[_i];
        if (!names.includes(f.name))
            continue;
        for (var _b = 0, _c = f.value.split(','); _b < _c.length; _b++) {
            var t = _c[_b];
            if (t.trim())
                out.push({ field: f, token: t.trim() });
        }
    }
    return out;
}
function targets(specs, b, names) {
    var out = [];
    for (var _i = 0, _a = fieldValues(b, names); _i < _a.length; _i++) {
        var token = _a[_i].token;
        var t = resolveRef(specs, b.spec, token);
        if (t)
            out.push(t);
    }
    return out;
}
var isGlobal = function (b) { var _a, _b; return ((_b = (_a = b.fields.find(function (f) { return f.name === 'area'; })) === null || _a === void 0 ? void 0 : _a.value) !== null && _b !== void 0 ? _b : '').split(',').some(function (a) { return a.trim() === 'global'; }); };
function scan(text) {
    var lines = text.split('\n').map(function (l) { return (l.endsWith('\r') ? l.slice(0, -1) : l); });
    var fence = [];
    var inFence = false;
    for (var _i = 0, lines_1 = lines; _i < lines_1.length; _i++) {
        var l = lines_1[_i];
        var opener_1 = /^\s*(```|~~~)/.test(l);
        fence.push(inFence || opener_1);
        if (opener_1)
            inFence = !inFence;
    }
    return { lines: lines, fence: fence };
}
var BLOCK_HEAD = /^###\s+([DIAFRXO])(\d+)\.\s*(.*)$/;
var TABLE_ROW = /^\|\s*([DIAFRXO]\d+)\s*\|([^|]*)/;
var FIELD_LINE = /^- ([a-z][a-z_-]*):[ \t]?(.*)$/;
var isBoundary = function (l) { return /^#{1,3}(\s|$)/.test(l); };
function parseFile(spec, file, format, research) {
    var _a = scan(file.text), lines = _a.lines, fence = _a.fence;
    var blocks = [];
    var section = null;
    for (var i = 0; i < lines.length; i++) {
        if (fence[i])
            continue;
        var l = lines[i];
        var sec = /^##\s+(\d+)\./.exec(l);
        if (/^##\s/.test(l))
            section = sec ? Number(sec[1]) : null;
        var head = BLOCK_HEAD.exec(l);
        if (head) {
            var j = i + 1;
            while (j < lines.length && !(isBoundary(lines[j]) && !fence[j]))
                j++;
            var end = j - 1;
            while (end > i && lines[end].trim() === '')
                end--;
            var fields = [];
            if (format === 'blocks' || research) {
                for (var k = i + 1; k <= end; k++) {
                    var f = FIELD_LINE.exec(lines[k]);
                    if (!f)
                        break;
                    fields.push({ name: f[1], value: f[2].trim(), line: k + 1 });
                }
            }
            blocks.push({
                spec: spec,
                id: head[1] + head[2], kind: head[1], title: head[3].trim(), file: file.path,
                line: i + 1, end: end + 1,
                fields: fields,
                text: lines.slice(i, end + 1).join('\n'), section: research ? null : section,
            });
            continue;
        }
        var row = format === 'sections' ? TABLE_ROW.exec(l) : null;
        if (row) {
            blocks.push({
                spec: spec,
                id: row[1], kind: row[1][0], title: row[2].trim(), file: file.path,
                line: i + 1, end: i + 1, fields: [], text: l,
                section: section,
            });
        }
    }
    return blocks;
}
function sectionText(lines, re) {
    var i = lines.findIndex(function (l) { return re.test(l); });
    if (i < 0)
        return null;
    var j = i + 1;
    while (j < lines.length && !/^#{1,2}\s/.test(lines[j]))
        j++;
    while (j > i + 1 && lines[j - 1].trim() === '')
        j--;
    return lines.slice(i, j).join('\n');
}
function findIndex(s) {
    var start = s.lines.findIndex(function (l, i) { return !s.fence[i] && l.trim() === exports.INDEX_START; });
    if (start < 0)
        return null;
    var end = s.lines.findIndex(function (l, i) { return i > start && !s.fence[i] && l.trim() === exports.INDEX_END; });
    return end < 0 ? null : { start: start + 1, end: end + 1 };
}
/**
 * spec 파일과 그 research 파일을 블록으로 읽는다. 색인 표시 줄이 있으면 블록 형식, 없으면 절 형식(D10)이다.
 * 절 형식은 `### <ID>.` 제목과 `| <ID> |` 표 행을 필드 없는 블록으로 읽는다(참조만 풀리고 관계는 없다).
 */
function parseSpec(id, spec, research) {
    if (research === void 0) { research = []; }
    var s = scan(spec.text);
    var index = findIndex(s);
    var format = index ? 'blocks' : 'sections';
    var blocks = parseFile(id, spec, format, false);
    for (var _i = 0, research_1 = research; _i < research_1.length; _i++) {
        var r = research_1[_i];
        blocks.push.apply(blocks, parseFile(id, r, 'blocks', true));
    }
    return {
        id: id,
        format: format,
        file: spec.path, files: __spreadArray([spec], research, true),
        blocks: blocks,
        intent: sectionText(s.lines, /^##\s+(?:\d+\.\s*)?Intent\b/i),
        nonGoals: sectionText(s.lines, /^##\s+(?:\d+\.\s*)?Non-goals\b/i),
        index: index,
    };
}
function taskPath(text, line) {
    var t = text.trim();
    if (/^수동:/.test(t))
        return { path: '', text: t, line: line, manual: true };
    var tick = /`([^`]+)`/.exec(t);
    var p = tick ? tick[1].trim() : t.split(/\s+/)[0];
    return { path: p, text: t, line: line, manual: false };
}
/** task 파일(D8 항목, 옛 `acceptance` 항목 포함)을 읽는다. 없는 항목은 null이나 빈 목록이다. */
function parseTask(path, text) {
    var _a, _b, _c, _d;
    var lines = scan(text).lines;
    var sections = new Map();
    var cur = null;
    for (var i = 0; i < lines.length; i++) {
        var h = /^##\s+(.+?)\s*$/.exec(lines[i]);
        if (h) {
            cur = [];
            sections.set(h[1].trim().toLowerCase(), cur);
            continue;
        }
        if (/^#\s/.test(lines[i])) {
            cur = null;
            continue;
        }
        if (cur && lines[i].trim())
            cur.push({ text: lines[i].trim().replace(/^-\s+/, ''), line: i + 1 });
    }
    var one = function (name) {
        var items = sections.get(name);
        return items && items.length ? items.map(function (x) { return x.text; }).join(' ') : null;
    };
    var unitItems = sections.get('units');
    var units = unitItems
        ? unitItems.flatMap(function (it) { return it.text.replace(/\([^)]*\)/g, ' ').split(/[,\s]+/).filter(function (t) { return t && t !== '없음'; })
            .map(function (ref) { return ({ ref: ref, line: it.line }); }); })
        : null;
    return {
        path: path,
        id: one('id'),
        title: one('title'),
        goal: one('goal'),
        units: units,
        files: ((_a = sections.get('files')) !== null && _a !== void 0 ? _a : []).map(function (it) { return taskPath(it.text, it.line); }),
        checks: ((_b = sections.get('checks')) !== null && _b !== void 0 ? _b : []).map(function (it) { return taskPath(it.text, it.line); }),
        blockers: one('blockers'),
        acceptance: (_c = sections.get('acceptance')) !== null && _c !== void 0 ? _c : null,
        doneWhen: (_d = sections.get('done-when')) !== null && _d !== void 0 ? _d : [],
    };
}
// --- 색인 ---
var cell = function (s) { return s.replace(/\|/g, '\\|'); };
var baseName = function (p) { var _a; return (_a = p.split('/').pop()) !== null && _a !== void 0 ? _a : p; };
function coveringIn(specs, within, keys) {
    var out = [];
    for (var _i = 0, within_1 = within; _i < within_1.length; _i++) {
        var s = within_1[_i];
        for (var _a = 0, _b = s.blocks; _a < _b.length; _a++) {
            var b = _b[_a];
            if (b.kind !== 'A')
                continue;
            if (targets(specs, b, ['covers']).some(function (t) { return keys.has(keyOf(t)); }))
                out.push(b);
        }
    }
    return out;
}
function unitKeys(specs, specId, t) {
    var _a;
    var out = new Set();
    for (var _i = 0, _b = (_a = t.units) !== null && _a !== void 0 ? _a : []; _i < _b.length; _i++) {
        var u = _b[_i];
        var b = resolveRef(specs, specId, u.ref);
        if (b)
            out.add(keyOf(b));
    }
    return out;
}
/**
 * 색인(표시 줄 포함)을 만든다. 이 spec의 블록마다 ID, 제목, status, 관계, 덮는 조건, area, 해시를 쓴다.
 * `tasks`를 넘기면(배치에 task 틀이 있을 때) task 파일 칸을 더한다.
 */
function renderIndex(spec, tasks) {
    var set = [spec];
    var head = __spreadArray(['ID', 'title', 'status', 'relations', 'covered by', 'area', 'hash'], (tasks ? ['tasks'] : []), true);
    var out = [exports.INDEX_START, "| ".concat(head.join(' | '), " |"), "|".concat(head.map(function () { return '---'; }).join('|'), "|")];
    var taskKeys = (tasks !== null && tasks !== void 0 ? tasks : []).map(function (t) { return ({ name: baseName(t.path), keys: unitKeys(set, spec.id, t) }); });
    var _loop_1 = function (b) {
        var get = function (n) { var _a, _b; return (_b = (_a = b.fields.find(function (f) { return f.name === n; })) === null || _a === void 0 ? void 0 : _a.value) !== null && _b !== void 0 ? _b : ''; };
        var rel = exports.RELATION_FIELDS.filter(function (n) { return get(n); }).map(function (n) { return "".concat(n, " ").concat(get(n)); }).join('; ');
        var cov = coveringIn(set, set, new Set([keyOf(b)])).map(function (a) { return a.id; }).join(', ');
        var row = [b.id, b.title, get('status'), rel, cov, get('area'), blockHash(b)];
        if (tasks)
            row.push(taskKeys.filter(function (t) { return t.keys.has(keyOf(b)); }).map(function (t) { return t.name; }).join(', '));
        out.push("| ".concat(row.map(cell).join(' | '), " |"));
    };
    for (var _i = 0, _a = spec.blocks; _i < _a.length; _i++) {
        var b = _a[_i];
        _loop_1(b);
    }
    out.push(exports.INDEX_END);
    return out.join('\n');
}
/** 표시 줄 사이(표시 줄 포함)만 `index`로 바꾼다. 표시 줄이 없으면 null. 표시 줄 밖의 바이트는 그대로다. */
function replaceIndex(text, index) {
    var s = scan(text);
    var at = findIndex(s);
    if (!at)
        return null;
    var offsets = [0];
    for (var i = 0; i < text.length; i++)
        if (text[i] === '\n')
            offsets.push(i + 1);
    var from = offsets[at.start - 1];
    var endLine = s.lines[at.end - 1];
    var to = offsets[at.end - 1] + endLine.length;
    return text.slice(0, from) + index + text.slice(to);
}
function storedHashes(lines) {
    var _a;
    var out = new Map();
    var idCol = -1;
    var hashCol = -1;
    for (var _i = 0, lines_2 = lines; _i < lines_2.length; _i++) {
        var l = lines_2[_i];
        if (!l.trim().startsWith('|'))
            continue;
        var cells = l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(function (c) { return c.trim(); });
        if (idCol < 0) {
            idCol = cells.indexOf('ID');
            hashCol = cells.indexOf('hash');
            continue;
        }
        if (cells.every(function (c) { return /^-+$/.test(c); }))
            continue;
        if (idCol >= 0 && hashCol >= 0 && cells[idCol])
            out.set(cells[idCol], (_a = cells[hashCol]) !== null && _a !== void 0 ? _a : '');
    }
    return out;
}
// --- 관계 그래프 ---
/** 이 블록에 basis·depends로 기대는 블록(직접). */
function reverseEdges(specs) {
    var rev = new Map();
    for (var _i = 0, specs_1 = specs; _i < specs_1.length; _i++) {
        var s = specs_1[_i];
        for (var _a = 0, _b = s.blocks; _a < _b.length; _a++) {
            var b = _b[_a];
            for (var _c = 0, _d = targets(specs, b, FOLLOW); _c < _d.length; _c++) {
                var t = _d[_c];
                var k = keyOf(t);
                if (!rev.has(k))
                    rev.set(k, []);
                if (!rev.get(k).includes(b))
                    rev.get(k).push(b);
            }
        }
    }
    return rev;
}
/** start에 전이적으로 기대는 블록(start 제외, 방문 표시로 순환을 끊는다). */
function relying(rev, start) {
    var _a;
    var seen = new Set(start.map(keyOf));
    var out = [];
    var queue = __spreadArray([], start, true);
    while (queue.length) {
        var b = queue.shift();
        for (var _i = 0, _b = (_a = rev.get(keyOf(b))) !== null && _a !== void 0 ? _a : []; _i < _b.length; _i++) {
            var d = _b[_i];
            if (seen.has(keyOf(d)))
                continue;
            seen.add(keyOf(d));
            out.push(d);
            queue.push(d);
        }
    }
    return out;
}
var displayId = function (b, home) { return (b.spec === home ? b.id : "".concat(b.spec, ":").concat(b.id)); };
// --- 검사 ---
function splitTop(s) {
    var out = [];
    var depth = 0;
    var cur = '';
    for (var _i = 0, s_2 = s; _i < s_2.length; _i++) {
        var ch = s_2[_i];
        if (ch === '(')
            depth++;
        if (ch === ')')
            depth = Math.max(0, depth - 1);
        if (ch === ',' && depth === 0) {
            out.push(cur);
            cur = '';
        }
        else
            cur += ch;
    }
    out.push(cur);
    return out.map(function (x) { return x.trim(); }).filter(Boolean);
}
var validBy = function (v) { return splitTop(v).every(function (p) { return /^사람 \(.+\)$/.test(p) || /^가정( \(.+\))?$/.test(p); }); };
function formatIssue(i) {
    return "".concat(i.file, ":").concat(i.line, ": ").concat(i.id, ": ").concat(i.reason);
}
/**
 * spec 하나를 D4의 (1)–(8)로 검사한다. 절 형식이면 `format: sections`와 exit 0이다.
 * `others`는 참조와 대체를 풀 다른 spec, `tasks`는 이 spec의 task 파일이다.
 */
function checkSpec(spec, opts) {
    var _a, _b, _c, _d, _e;
    if (opts === void 0) { opts = {}; }
    if (spec.format === 'sections')
        return { format: 'sections', errors: [], warnings: [], lines: ['format: sections'], exitCode: 0 };
    var all = __spreadArray([spec], ((_a = opts.others) !== null && _a !== void 0 ? _a : []).filter(function (s) { return s.id !== spec.id; }), true);
    var errors = [];
    var warnings = [];
    var err = function (file, line, id, reason) { return errors.push({ file: file, line: line, id: id, reason: reason }); };
    var replaced = new Set();
    for (var _i = 0, all_1 = all; _i < all_1.length; _i++) {
        var s = all_1[_i];
        for (var _f = 0, _g = s.blocks; _f < _g.length; _f++) {
            var b = _g[_f];
            for (var _h = 0, _j = targets(all, b, ['replaces']); _h < _j.length; _h++) {
                var t = _j[_h];
                replaced.add(keyOf(t));
            }
        }
    }
    var coveredBy = function (b) { return coveringIn(all, all, new Set([keyOf(b)])); };
    var seen = new Set();
    var _loop_2 = function (b) {
        var self_1 = keyOf(b);
        // (6) 중복 ID, 자리, 필드
        if (seen.has(b.id))
            err(b.file, b.line, b.id, '중복 ID');
        seen.add(b.id);
        // X: a research file, or §1 Problem when the layout has no research template (D1, D7).
        if (b.kind === 'X' ? b.file === spec.file && b.section !== 1 : b.file !== spec.file || b.section !== SECTION_OF[b.kind]) {
            err(b.file, b.line, b.id, b.kind === 'X' ? '자리와 맞지 않는 종류: X는 research 파일이나 §1에 둔다' : "\uC790\uB9AC\uC640 \uB9DE\uC9C0 \uC54A\uB294 \uC885\uB958: ".concat(b.kind, "\uB294 \u00A7").concat(SECTION_OF[b.kind], "\uC5D0 \uB454\uB2E4"));
        }
        var order = exports.FIELD_ORDER[b.kind];
        var names = new Set();
        var last = -1;
        for (var _8 = 0, _9 = b.fields; _8 < _9.length; _8++) {
            var f = _9[_8];
            var at = order.indexOf(f.name);
            if (at < 0) {
                err(b.file, f.line, b.id, "\uBAA8\uB974\uB294 \uD544\uB4DC: ".concat(f.name));
                continue;
            }
            if (names.has(f.name)) {
                err(b.file, f.line, b.id, "\uD544\uB4DC\uAC00 \uB450 \uBC88 \uC788\uB2E4: ".concat(f.name));
                continue;
            }
            names.add(f.name);
            if (at < last)
                err(b.file, f.line, b.id, "\uD544\uB4DC \uC21C\uC11C\uAC00 \uC5B4\uAE0B\uB09C\uB2E4: ".concat(f.name));
            last = Math.max(last, at);
            if (f.name === 'status' && f.value && !STATUSES.includes(f.value))
                err(b.file, f.line, b.id, "\uBAA8\uB974\uB294 \uAC12: status: ".concat(f.value));
            if (f.name === 'by' && f.value && !validBy(f.value))
                err(b.file, f.line, b.id, "\uBAA8\uB974\uB294 \uAC12: by: ".concat(f.value));
        }
        var _loop_3 = function (r) {
            var f = b.fields.find(function (x) { return x.name === r; });
            if (!f || !f.value)
                err(b.file, (_b = f === null || f === void 0 ? void 0 : f.line) !== null && _b !== void 0 ? _b : b.line, b.id, "\uD544\uC218 \uD544\uB4DC\uAC00 \uC5C6\uB2E4: ".concat(r));
        };
        for (var _10 = 0, _11 = exports.REQUIRED[b.kind]; _10 < _11.length; _10++) {
            var r = _11[_10];
            _loop_3(r);
        }
        // (2)(3) 관계 필드
        var rel = new Set();
        for (var _12 = 0, _13 = fieldValues(b, exports.RELATION_FIELDS); _12 < _13.length; _12++) {
            var _14 = _13[_12], field = _14.field, token = _14.token;
            if (!parseRef(token)) {
                err(b.file, field.line, b.id, "\uBAA8\uB974\uB294 \uAC12: ".concat(field.name, ": ").concat(token));
                continue;
            }
            var t = resolveRef(all, b.spec, token);
            if (!t) {
                err(b.file, field.line, b.id, "\uD480\uB9AC\uC9C0 \uC54A\uB294 \uCC38\uC870: ".concat(token));
                continue;
            }
            rel.add(keyOf(t));
            if (FOLLOW.includes(field.name) || field.name === 'covers') {
                if (replaced.has(keyOf(t)))
                    err(b.file, field.line, b.id, "\uB300\uCCB4\uB41C \uBE14\uB85D\uC744 \uAC00\uB9AC\uD0A8\uB2E4: ".concat(token));
            }
        }
        // (1)(2) 관계 필드 줄 밖의 참조. A 블록의 `evidence` 줄은 관계가 아니라 근거 글이라 세지 않는다. 해시도 그 줄을
        // 빼므로(D5), 근거 줄만 바꾼 변경은 check 결과를 바꿀 수 없다(D8).
        var relLines = new Set(b.fields.filter(function (f) { return exports.RELATION_FIELDS.includes(f.name) || (b.kind === 'A' && f.name === 'evidence'); }).map(function (f) { return f.line; }));
        var byLine = (_c = b.fields.find(function (f) { return f.name === 'by'; })) === null || _c === void 0 ? void 0 : _c.line;
        var lines = b.text.split('\n');
        for (var i = 0; i < lines.length; i++) {
            var ln = b.line + i;
            if (relLines.has(ln))
                continue;
            for (var _15 = 0, _16 = findRefs(lines[i]); _15 < _16.length; _15++) {
                var ref = _16[_15].ref;
                var t = resolveRef(all, b.spec, ref);
                if (!t) {
                    err(b.file, ln, b.id, "\uD480\uB9AC\uC9C0 \uC54A\uB294 \uCC38\uC870: ".concat(ref));
                    continue;
                }
                var k = keyOf(t);
                if (k === self_1 || rel.has(k))
                    continue;
                if (ln === byLine && t.kind === 'O' && targets(all, t, ['decides']).some(function (x) { return keyOf(x) === self_1; }))
                    continue;
                err(b.file, ln, b.id, ln === byLine && t.kind === 'O'
                    ? "by\uC758 \uC9C8\uBB38 ".concat(ref, "\uC758 decides\uC5D0 \uC774 \uBE14\uB85D\uC774 \uC5C6\uB2E4")
                    : "\uAD00\uACC4 \uD544\uB4DC\uC5D0 \uC5C6\uB294 \uCC38\uC870: ".concat(ref));
            }
        }
        // (4)(5)
        if ((b.kind === 'D' || b.kind === 'I') && !replaced.has(self_1) && coveredBy(b).length === 0)
            err(b.file, b.line, b.id, '덮는 수용 조건이 없다');
        if (b.kind === 'F') {
            var basis = b.fields.find(function (f) { return f.name === 'basis'; });
            if ((basis === null || basis === void 0 ? void 0 : basis.value) && !targets(all, b, ['basis']).some(function (t) { return t.kind === 'D'; }))
                err(b.file, basis.line, b.id, '기대는 결정이 없다');
            if (coveredBy(b).length === 0)
                err(b.file, b.line, b.id, '덮는 수용 조건이 없다');
        }
    };
    for (var _k = 0, _l = spec.blocks; _k < _l.length; _k++) {
        var b = _l[_k];
        _loop_2(b);
    }
    // (2) 블록 밖 산문의 참조(색인 안은 뺀다)
    for (var _m = 0, _o = spec.files; _m < _o.length; _m++) {
        var file = _o[_m];
        var lines = scan(file.text).lines;
        var inBlock = new Set();
        for (var _p = 0, _q = spec.blocks; _p < _q.length; _p++) {
            var b = _q[_p];
            if (b.file === file.path)
                for (var l = b.line; l <= b.end; l++)
                    inBlock.add(l);
        }
        for (var i = 0; i < lines.length; i++) {
            var ln = i + 1;
            if (inBlock.has(ln))
                continue;
            if (file.path === spec.file && spec.index && ln >= spec.index.start && ln <= spec.index.end)
                continue;
            for (var _r = 0, _s = findRefs(lines[i]); _r < _s.length; _r++) {
                var ref = _s[_r].ref;
                if (!resolveRef(all, spec.id, ref))
                    err(file.path, ln, ref, '풀리지 않는 참조');
            }
        }
    }
    // (7) 색인
    if (spec.index) {
        var lines = scan(spec.files[0].text).lines;
        var stored = lines.slice(spec.index.start - 1, spec.index.end);
        var fresh_1 = renderIndex(spec, opts.tasks).split('\n');
        var same = stored.length === fresh_1.length && stored.every(function (l, i) { return l.trimEnd() === fresh_1[i]; });
        if (!same) {
            var hashes_1 = storedHashes(stored);
            var changed = spec.blocks.filter(function (b) { return hashes_1.get(b.id) !== blockHash(b); });
            if (changed.length === 0)
                err(spec.file, spec.index.start, 'index', '색인 오래됨: bake spec index를 다시 돌린다');
            var rev = reverseEdges(all);
            for (var _t = 0, changed_1 = changed; _t < changed_1.length; _t++) {
                var c = changed_1[_t];
                err(c.file, c.line, c.id, '색인 오래됨: 본문이 바뀌었다');
                for (var _u = 0, _v = relying(rev, [c]); _u < _v.length; _u++) {
                    var d = _v[_u];
                    err(d.file, d.line, d.id, "\uB2E4\uC2DC \uD655\uC778: ".concat(displayId(c, d.spec), "\uC5D0 \uAE30\uB304\uB2E4"));
                }
            }
        }
    }
    // (8) task 파일
    if (opts.tasks && opts.tasks.length) {
        var exists = (_d = opts.exists) !== null && _d !== void 0 ? _d : (function () { return false; });
        var inTask = new Set();
        for (var _w = 0, _x = opts.tasks; _w < _x.length; _w++) {
            var t = _x[_w];
            for (var _y = 0, _z = (_e = t.units) !== null && _e !== void 0 ? _e : []; _y < _z.length; _y++) {
                var u = _z[_y];
                var b = resolveRef(all, spec.id, u.ref);
                if (!b)
                    err(t.path, u.line, u.ref, '풀리지 않는 unit');
                else
                    inTask.add(keyOf(b));
            }
            var files = new Set(t.files.map(function (f) { return f.path; }));
            for (var _0 = 0, _1 = t.checks; _0 < _1.length; _0++) {
                var c = _1[_0];
                if (c.manual || exists(c.path) || files.has(c.path))
                    continue;
                err(t.path, c.line, c.path, 'checks 경로가 저장소와 files에 없다');
            }
        }
        for (var _2 = 0, _3 = spec.blocks; _2 < _3.length; _2++) {
            var b = _3[_2];
            if (b.kind === 'A' && !inTask.has(keyOf(b)))
                err(b.file, b.line, b.id, '어느 task의 units에도 없다');
        }
    }
    // 크기 경고
    for (var _4 = 0, _5 = spec.blocks; _4 < _5.length; _4++) {
        var b = _5[_4];
        var n = utf8Length(b.text);
        if (n > exports.BLOCK_BYTES)
            warnings.push({ file: b.file, line: b.line, id: b.id, reason: "".concat(n, " bytes > ").concat(exports.BLOCK_BYTES) });
    }
    // A file is measured without its generated index (D4, 2026-11-12): the warning is about what a person writes.
    for (var _6 = 0, _7 = spec.files; _6 < _7.length; _6++) {
        var f = _7[_6];
        var a = f.text.indexOf(exports.INDEX_START);
        var z = a < 0 ? -1 : f.text.indexOf(exports.INDEX_END, a);
        var counted = z < 0 ? f.text : f.text.slice(0, a) + f.text.slice(z + exports.INDEX_END.length);
        var n = utf8Length(counted);
        if (n > exports.FILE_BYTES)
            warnings.push({ file: f.path, line: 1, id: 'file', reason: "".concat(n, " bytes").concat(z < 0 ? '' : ' outside the index', " > ").concat(exports.FILE_BYTES) });
    }
    var byPlace = function (a, b) { return (a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1); };
    errors.sort(byPlace);
    warnings.sort(byPlace);
    return {
        format: 'blocks',
        errors: errors,
        warnings: warnings,
        lines: __spreadArray(__spreadArray([], errors, true), warnings, true).map(formatIssue),
        exitCode: errors.length ? 1 : 0,
    };
}
// --- 조각과 영향 ---
/**
 * `bake spec show`의 조각(D6). 시작 집합은 요청한 블록과 `specId`의 `area: global` 블록이고,
 * basis·depends의 전이 폐포를 다른 spec까지 따라간다. 블록마다 한 번만 낸다.
 */
function closure(specs, specId, refs) {
    var _a, _b, _c;
    var home = specs.find(function (s) { return s.id === specId; });
    var shown = new Set();
    var notFound = [];
    var requested = [];
    for (var _i = 0, refs_1 = refs; _i < refs_1.length; _i++) {
        var r = refs_1[_i];
        var b = home ? resolveRef(specs, specId, r) : null;
        if (!b) {
            notFound.push(r);
            continue;
        }
        if (shown.has(keyOf(b)))
            continue;
        shown.add(keyOf(b));
        requested.push(b);
    }
    var global = ((_a = home === null || home === void 0 ? void 0 : home.blocks) !== null && _a !== void 0 ? _a : []).filter(function (b) { return isGlobal(b) && !shown.has(keyOf(b)); });
    for (var _d = 0, global_1 = global; _d < global_1.length; _d++) {
        var b = global_1[_d];
        shown.add(keyOf(b));
    }
    var start = __spreadArray(__spreadArray([], requested, true), global, true);
    var closed = [];
    var queue = __spreadArray([], start, true);
    while (queue.length) {
        var b = queue.shift();
        for (var _e = 0, _f = targets(specs, b, FOLLOW); _e < _f.length; _e++) {
            var t = _f[_e];
            if (shown.has(keyOf(t)))
                continue;
            shown.add(keyOf(t));
            closed.push(t);
            queue.push(t);
        }
    }
    var covering = coveringIn(specs, specs, new Set(start.map(keyOf))).filter(function (a) { return !shown.has(keyOf(a)); });
    for (var _g = 0, covering_1 = covering; _g < covering_1.length; _g++) {
        var a = covering_1[_g];
        shown.add(keyOf(a));
    }
    return {
        spec: specId,
        notFound: notFound,
        intent: (_b = home === null || home === void 0 ? void 0 : home.intent) !== null && _b !== void 0 ? _b : null, nonGoals: (_c = home === null || home === void 0 ? void 0 : home.nonGoals) !== null && _c !== void 0 ? _c : null,
        global: global,
        closure: closed,
        requested: requested,
        covering: covering,
    };
}
/** 조각을 D6의 순서로 낸다: Intent, Non-goals, 전역 블록, 폐포, 요청한 블록, 덮는 수용 조건. 가리키는 쪽(아래 방향)은 impact만 낸다. */
function renderFragment(f) {
    var out = f.notFound.map(function (r) { return "".concat(r, ": not found"); });
    var part = function (title, blocks) {
        if (!blocks.length)
            return;
        out.push('', "## ".concat(title));
        for (var _i = 0, blocks_1 = blocks; _i < blocks_1.length; _i++) {
            var b = blocks_1[_i];
            out.push('', "<!-- ".concat(b.spec, " ").concat(b.file, ":").concat(b.line, "-").concat(b.end, " -->"), b.text);
        }
    };
    if (f.intent)
        out.push('', f.intent);
    if (f.nonGoals)
        out.push('', f.nonGoals);
    part('area: global', f.global);
    part('basis, depends', f.closure);
    part('requested', f.requested);
    part('covered by', f.covering);
    while (out.length && out[0] === '')
        out.shift();
    return out.join('\n') + '\n';
}
/**
 * `bake spec impact`(D6). 참조에 basis·depends로 전이적으로 기대는 블록, 그것(과 참조)을 덮는 수용 조건,
 * 그 조건을 `units`에 가진 task 파일을 spec별로 낸다. `tasks`는 spec id → task 파일.
 */
function dependents(specs, specId, refs, tasks) {
    var _a;
    if (tasks === void 0) { tasks = {}; }
    var notFound = [];
    var start = [];
    for (var _i = 0, refs_2 = refs; _i < refs_2.length; _i++) {
        var r = refs_2[_i];
        var b = resolveRef(specs, specId, r);
        if (!b)
            notFound.push(r);
        else if (!start.includes(b))
            start.push(b);
    }
    var deps = relying(reverseEdges(specs), start);
    var keys = new Set(__spreadArray(__spreadArray([], start, true), deps, true).map(keyOf));
    var out = [];
    var _loop_4 = function (s) {
        var blocks = deps.filter(function (b) { return b.spec === s.id; });
        var covering = coveringIn(specs, [s], keys);
        var coverKeys = new Set(covering.map(keyOf));
        var files = ((_a = tasks[s.id]) !== null && _a !== void 0 ? _a : []).filter(function (t) { return __spreadArray([], unitKeys(specs, s.id, t), true).some(function (k) { return coverKeys.has(k); }); }).map(function (t) { return t.path; });
        if (blocks.length || covering.length || files.length)
            out.push({ spec: s.id, blocks: blocks, covering: covering, tasks: files });
    };
    for (var _b = 0, specs_2 = specs; _b < specs_2.length; _b++) {
        var s = specs_2[_b];
        _loop_4(s);
    }
    return { notFound: notFound, specs: out };
}
function renderImpact(imp) {
    var out = imp.notFound.map(function (r) { return "".concat(r, ": not found"); });
    for (var _i = 0, _a = imp.specs; _i < _a.length; _i++) {
        var s = _a[_i];
        out.push('', "## ".concat(s.spec));
        for (var _b = 0, _c = s.blocks; _b < _c.length; _b++) {
            var b = _c[_b];
            out.push("- ".concat(b.id, ". ").concat(b.title, " (").concat(b.file, ":").concat(b.line, ")"));
        }
        for (var _d = 0, _e = s.covering; _d < _e.length; _d++) {
            var b = _e[_d];
            out.push("- covered by ".concat(b.id, ". ").concat(b.title, " (").concat(b.file, ":").concat(b.line, ")"));
        }
        for (var _f = 0, _g = s.tasks; _f < _g.length; _f++) {
            var t = _g[_f];
            out.push("- task ".concat(t));
        }
    }
    while (out.length && out[0] === '')
        out.shift();
    return out.join('\n') + '\n';
}
// --- evidence ---
/** 수용 조건 `aId`의 `- evidence:` 줄만 바꾼다. 조건이나 그 줄이 없으면 null. 다른 바이트는 그대로다. */
function setEvidence(text, aId, value) {
    var s = scan(text);
    var head = s.lines.findIndex(function (l, i) { return !s.fence[i] && BLOCK_HEAD.test(l) && BLOCK_HEAD.exec(l)[1] + BLOCK_HEAD.exec(l)[2] === aId; });
    if (head < 0 || aId[0] !== 'A')
        return null;
    var at = -1;
    for (var k = head + 1; k < s.lines.length; k++) {
        var f = FIELD_LINE.exec(s.lines[k]);
        if (!f)
            break;
        if (f[1] === 'evidence') {
            at = k;
            break;
        }
    }
    if (at < 0)
        return null;
    var offsets = [0];
    for (var i = 0; i < text.length; i++)
        if (text[i] === '\n')
            offsets.push(i + 1);
    var from = offsets[at];
    var to = from + s.lines[at].length;
    // One inert line (review 2026-11-12): line breaks become spaces and HTML comment markers are escaped, so the
    // value can neither add lines to the block nor hide the rest of the spec when it is rendered.
    var v = value.replace(/\s*[\r\n]+\s*/g, ' ').trim().replace(/<!--/g, '&lt;!--').replace(/-->/g, '--&gt;');
    return text.slice(0, from) + (v ? "- evidence: ".concat(v) : '- evidence:') + text.slice(to);
}
