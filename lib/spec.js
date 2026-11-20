"use strict";
// D44 spec folders: one /bake spec is specs/<spec-id>/, <spec-id> = YYYY-MM-DD-<slug>. Its status is the
// last readable line of status.jsonl, which only `bake spec mark` appends.
Object.defineProperty(exports, "__esModule", { value: true });
exports.SPEC_STATUSES = void 0;
exports.isSpecStatus = isSpecStatus;
exports.specSlug = specSlug;
exports.isSpecId = isSpecId;
exports.specStatus = specStatus;
exports.SPEC_STATUSES = ['draft', 'approved', 'implemented', 'abandoned'];
function isSpecStatus(s) {
    return exports.SPEC_STATUSES.includes(s);
}
function specSlug(text) {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48)
        .replace(/-+$/, '');
}
function isSpecId(id) {
    return /^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*$/.test(id);
}
// No status file or no readable line: draft. Broken lines are skipped, as in task events (§8).
function specStatus(text) {
    var cur = 'draft';
    for (var _i = 0, _a = text.split('\n'); _i < _a.length; _i++) {
        var line = _a[_i];
        if (!line.trim())
            continue;
        try {
            var s = JSON.parse(line).status;
            if (s && isSpecStatus(s))
                cur = s;
        }
        catch (_b) {
            // skipped
        }
    }
    return cur;
}
