"use strict";
// Mixed-flow detection (SPEC D69, D70). Decides when a session mixes the project skill's flow with
// bake's: (a) implement twice with no slice, (b) implement after a spec edit past slice with no slice
// between. Pure: no node built-ins. The hook keeps `flow` in the session state file and writes the inbox item.
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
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
exports.emptyFlow = emptyFlow;
exports.afterSlice = afterSlice;
exports.stepFlow = stepFlow;
var types_ts_1 = require("./types.ts");
function emptyFlow() {
    return { slice: 0, implement: 0, spec_edited: false, warned: [] };
}
var SLICE_INDEX = types_ts_1.STAGE_IDS.indexOf('slice');
// D70: at slice or later the spec has passed spec-review.
function afterSlice(stage) {
    return stage !== null && types_ts_1.STAGE_IDS.indexOf(stage) >= SLICE_INDEX;
}
// One event. When (a) and (b) both apply on the same call, (a) is given now and (b) stays pending
// (spec_edited is kept), so the next implement call gives it.
function stepFlow(flow, input) {
    var next = __assign(__assign({}, flow), { warned: __spreadArray([], flow.warned, true) });
    if (input.subagent)
        return { flow: next, warning: null };
    if (input.spec_edited && afterSlice(input.stage))
        next.spec_edited = true;
    if (input.moved === 'slice') {
        next.slice += 1;
        next.spec_edited = false;
        return { flow: next, warning: null };
    }
    if (input.moved !== 'implement')
        return { flow: next, warning: null };
    next.implement += 1;
    var warning = null;
    if (input.has_task && next.slice === 0 && next.implement === 2 && !next.warned.includes('a'))
        warning = 'a';
    else if (next.spec_edited && !next.warned.includes('b'))
        warning = 'b';
    if (warning)
        next.warned.push(warning);
    return { flow: next, warning: warning };
}
