"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.forkParent = forkParent;
// D96: the session a forked session came from. A fork gets a new session id, but its transcript starts with the
// parent's lines, which keep the parent's `sessionId`. Pure: the caller reads the transcript head.
function forkParent(head, own) {
    for (var _i = 0, _a = head.split('\n'); _i < _a.length; _i++) {
        var line = _a[_i];
        var m = /"sessionId":"([^"\\]+)"/.exec(line);
        if (m)
            return m[1] !== own ? m[1] : null;
    }
    return null;
}
