"use strict";
// Retro rules: which corrections the observer may propose on (D9, A8), and checks on each
// proposal before it is shown for approval (D3, D10, D33, A7). Pure.
Object.defineProperty(exports, "__esModule", { value: true });
exports.PERSONAL_PATHS = exports.RUNG_ORDER = void 0;
exports.d9Allows = d9Allows;
exports.eligibleCorrections = eligibleCorrections;
exports.validateProposals = validateProposals;
var pushgate_ts_1 = require("./pushgate.ts");
exports.RUNG_ORDER = ['check', 'rule', 'decision', 'prompt'];
// Where a personal-layer proposal may write inside the bake repo.
exports.PERSONAL_PATHS = ['skills/**', 'agents/**', 'hooks/**', 'lib/**', 'mod/**', 'evals/**'];
// D9: a proposal is allowed when it cites 2+ corrections, any blocker, or a correction the person nominated.
function d9Allows(ids, ctx) {
    var cited = ctx.corrections.filter(function (c) { return ids.includes(c.id); });
    if (cited.some(function (c) { return ctx.nominated.has(c.id); }))
        return true;
    if (cited.some(function (c) { return c.severity === 'blocker'; }))
        return true;
    return cited.length >= 2;
}
function eligibleCorrections(ctx) {
    return ctx.corrections.filter(function (c) { return c.status === 'open'; });
}
function validateProposals(proposals, ctx) {
    var accepted = [];
    var rejected = [];
    var open = new Set(eligibleCorrections(ctx).map(function (c) { return c.id; }));
    for (var _i = 0, proposals_1 = proposals; _i < proposals_1.length; _i++) {
        var p = proposals_1[_i];
        var reason = rejectReason(p, ctx, open);
        if (reason)
            rejected.push({ id: p.id, reason: reason });
        else
            accepted.push(p);
    }
    accepted.sort(function (a, b) { return exports.RUNG_ORDER.indexOf(a.rung) - exports.RUNG_ORDER.indexOf(b.rung); });
    return { accepted: accepted, rejected: rejected };
}
function rejectReason(p, ctx, open) {
    if (!Array.isArray(p.correction_ids) || p.correction_ids.length === 0)
        return 'cites no correction id';
    var unknown = p.correction_ids.filter(function (id) { return !open.has(id); });
    if (unknown.length)
        return "cites corrections that are not open: ".concat(unknown.join(', '));
    if (!d9Allows(p.correction_ids, ctx))
        return 'one non-blocker correction that was not nominated (D9)';
    if (!exports.RUNG_ORDER.includes(p.rung))
        return "unknown rung \"".concat(p.rung, "\"");
    if (p.layer === 'project') {
        if (!ctx.projectProposalPaths.length)
            return 'adapter has no project_layer.proposal_paths';
        if (!(0, pushgate_ts_1.matchesAny)(p.target_path, ctx.projectProposalPaths))
            return "target ".concat(p.target_path, " is outside project_layer.proposal_paths");
        return null;
    }
    if (p.layer === 'personal') {
        if (!(0, pushgate_ts_1.matchesAny)(p.target_path, exports.PERSONAL_PATHS))
            return "target ".concat(p.target_path, " is not a bake personal-layer path");
        var text_1 = "".concat(p.target_path, "\n").concat(p.change);
        var hit = ctx.forbiddenNames.find(function (n) { return n && text_1.toLowerCase().includes(n.toLowerCase()); });
        if (hit)
            return "personal-layer change names \"".concat(hit, "\"; project rules go to the project (D3, A7)");
        return null;
    }
    return "unknown layer \"".concat(p.layer, "\"");
}
