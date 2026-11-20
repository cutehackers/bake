"use strict";
// Which open inbox items bake closes by itself (D99, D101) and which items a person's command answers (D100).
// Pure: no node built-ins. The caller reads the items, asks gh for PR states, and writes the answers.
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
exports.PROPOSAL_KINDS = exports.STATUS_KINDS = void 0;
exports.isStatusKind = isStatusKind;
exports.isProposalKind = isProposalKind;
exports.itemBranch = itemBranch;
exports.prRef = prRef;
exports.itemCause = itemCause;
exports.supersededBy = supersededBy;
exports.refsToCheck = refsToCheck;
exports.branchesToCheck = branchesToCheck;
exports.closeDecisions = closeDecisions;
exports.itemsDecidedBy = itemsDecidedBy;
exports.STATUS_KINDS = ['pr-ready', 'push-gate', 'failed', 'verify-weak'];
exports.PROPOSAL_KINDS = ['improvement', 'promotion', 'gate-reduction', 'rollback', 'project-proposal', 'mixed-flow'];
function isStatusKind(kind) {
    return exports.STATUS_KINDS.includes(kind);
}
function isProposalKind(kind) {
    return exports.PROPOSAL_KINDS.includes(kind);
}
// Branch names in the titles bake wrote before items carried `branch` (D101). Titles that name no branch
// (a review record for a sha, a dirty tree) give null and the item stays.
var TITLE_BRANCH = [
    /push gate found \d+ finding\(s\) on (\S+)$/,
    /^not pushing (\S+?):/,
    /^gh pr create failed for (\S+)$/,
    /^push of (\S+) failed$/,
    /still requires changes on (\S+) after \d+ rounds$/,
    /^(\S+) is waiting for a person after/,
];
function itemBranch(it) {
    if (typeof it.branch === 'string' && it.branch)
        return it.branch;
    for (var _i = 0, TITLE_BRANCH_1 = TITLE_BRANCH; _i < TITLE_BRANCH_1.length; _i++) {
        var re = TITLE_BRANCH_1[_i];
        var m = re.exec(it.title);
        if (m)
            return m[1];
    }
    return null;
}
// D104 (1): the sha a title names when it names no branch (a review record for a commit).
var TITLE_SHA = /^no bake-reviewer Ready record for ([0-9a-f]{7,40})$/;
// What gh is asked about for this item: its branch, else a pr-ready item's PR address, else `sha:<sha>`
// for a title that names only a commit.
function prRef(it) {
    var _a;
    var branch = itemBranch(it);
    if (branch)
        return branch;
    var url = (_a = it.details) === null || _a === void 0 ? void 0 : _a.url;
    if (it.kind === 'pr-ready' && typeof url === 'string' && url)
        return url;
    var sha = TITLE_SHA.exec(it.title);
    return sha ? "sha:".concat(sha[1]) : null;
}
// D103: what failed. A failed item's title without its branch, shas and numbers; for the other status kinds
// the kind, since each run judges the whole branch again. An item's own `cause` wins.
function itemCause(it) {
    if (typeof it.cause === 'string' && it.cause)
        return it.cause;
    if (it.kind !== 'failed')
        return it.kind;
    var t = it.title;
    var branch = itemBranch(it);
    if (branch)
        t = t.split(branch).join('{branch}');
    return t.replace(/\b[0-9a-f]{7,40}\b/g, '{sha}').replace(/\d+/g, '#').trim();
}
var sameKey = function (a, b) {
    var ba = itemBranch(a);
    return Boolean(ba) && a.kind === b.kind && ba === itemBranch(b) && itemCause(a) === itemCause(b);
};
// D103: the open items a just-written status item replaces: same kind, branch and cause, and older.
function supersededBy(open, fresh) {
    if (!isStatusKind(fresh.kind) || !itemBranch(fresh))
        return [];
    return open.filter(function (it) { return it.id !== fresh.id && sameKey(it, fresh) && !newer(it, fresh); }).map(function (it) { return it.id; }).sort();
}
// The refs to ask gh about: one per ref of an open status item.
function refsToCheck(items) {
    var refs = new Set();
    for (var _i = 0, items_1 = items; _i < items_1.length; _i++) {
        var it = items_1[_i];
        if (!isStatusKind(it.kind))
            continue;
        var ref = prRef(it);
        if (ref)
            refs.add(ref);
    }
    return __spreadArray([], refs, true).sort();
}
var newer = function (a, b) { return a.created_at > b.created_at || (a.created_at === b.created_at && a.id > b.id); };
// D104 (2): the branches to look for on the remote and in the main checkout: those of open status items
// whose ref gh answered `none` (no pull request).
function branchesToCheck(items, prStates) {
    var out = new Set();
    for (var _i = 0, items_2 = items; _i < items_2.length; _i++) {
        var it = items_2[_i];
        if (!isStatusKind(it.kind))
            continue;
        var branch = itemBranch(it);
        if (branch && prStates[branch] === 'none')
            out.add(branch);
    }
    return __spreadArray([], out, true).sort();
}
// D99, D103, D104: open status items to close. (2) An item with a newer item of the same kind, branch and
// cause is superseded. (1) Every other item whose PR was merged or closed is closed for that; one with no PR
// whose branch is gone everywhere (`gone`) is branch-gone. An item whose branch stays unknown is handed-off
// once a newer pr-ready item exists in `all` (every item of the project, answered or not). Items that are not
// status items are never in the result. `items` are the open items only.
function closeDecisions(items, prStates, opts) {
    var _a, _b;
    if (opts === void 0) { opts = {}; }
    var status = items.filter(function (it) { return isStatusKind(it.kind); });
    var out = [];
    var handedOff = ((_a = opts.all) !== null && _a !== void 0 ? _a : items).filter(function (it) { return it.kind === 'pr-ready'; });
    var _loop_1 = function (it) {
        var branch = itemBranch(it);
        if (branch && status.some(function (o) { return o !== it && sameKey(o, it) && newer(o, it); })) {
            out.push({ id: it.id, reason: 'superseded' });
            return "continue";
        }
        var ref = prRef(it);
        var st = ref ? prStates[ref] : undefined;
        if (st === 'merged')
            out.push({ id: it.id, reason: 'pr-merged' });
        else if (st === 'closed')
            out.push({ id: it.id, reason: 'pr-closed' });
        else if (st === 'none' && branch && ((_b = opts.gone) === null || _b === void 0 ? void 0 : _b.has(branch)))
            out.push({ id: it.id, reason: 'branch-gone' });
        else if (!ref && handedOff.some(function (p) { return p !== it && newer(p, it); }))
            out.push({ id: it.id, reason: 'handed-off' });
    };
    for (var _i = 0, status_1 = status; _i < status_1.length; _i++) {
        var it = status_1[_i];
        _loop_1(it);
    }
    return out.sort(function (a, b) { return a.id.localeCompare(b.id); });
}
var esc = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
function itemsDecidedBy(items, c) {
    return items
        .filter(function (it) {
        var _a, _b;
        var body = (_a = it.body) !== null && _a !== void 0 ? _a : '';
        if (c.cmd === 'gates')
            return it.kind === 'gate-reduction' && new RegExp("bake gates ".concat(c.action, " ").concat(esc(c.kind), "(?:\\s|$)")).test(body);
        if (c.action === 'rollback')
            return it.kind === 'rollback' && (it.id === "rollback-".concat(c.id) || new RegExp("bake improve rollback ".concat(esc(c.id), "(?:\\s|$)")).test(body));
        if (it.kind !== 'improvement')
            return false;
        if (((_b = it.details) === null || _b === void 0 ? void 0 : _b.candidate) === c.id)
            return true;
        if (new RegExp("^evaluation of ".concat(esc(c.id), " stopped")).test(it.title))
            return true;
        return new RegExp("bake improve (?:accept|reject) ".concat(esc(c.id), "(?:\\s|$)")).test(body);
    })
        .map(function (it) { return it.id; });
}
