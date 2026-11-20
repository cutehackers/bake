"use strict";
// GitHub names from a remote URL (D102). Pure: no node built-ins.
Object.defineProperty(exports, "__esModule", { value: true });
exports.NOT_VISIBLE = void 0;
exports.repoSlug = repoSlug;
// `owner/name` from an https or ssh remote, an ssh host alias included (git@me.github.com:o/n.git). Null when
// the URL is not one of those.
function repoSlug(remote) {
    if (!remote)
        return null;
    var m = /^(?:https?:\/\/[^/]+\/|ssh:\/\/[^/]+\/|[^@\s]+@[^:\s]+:)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(remote.trim());
    return m ? "".concat(m[1], "/").concat(m[2]) : null;
}
// gh's answer when the account it runs as cannot see the repository.
exports.NOT_VISIBLE = /Could not resolve to a Repository/i;
