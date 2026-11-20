"use strict";
// Shared types for bake. Pure: no node built-ins, so the mod can import it.
Object.defineProperty(exports, "__esModule", { value: true });
exports.GATE_FLOOR = exports.STAGE_IDS = void 0;
exports.isStageId = isStageId;
exports.emptyState = emptyState;
exports.STAGE_IDS = [
    'intake',
    'triage',
    'research',
    'interview',
    'spec',
    'spec-review',
    'slice',
    'plan',
    'implement',
    'accept',
    'verify',
    'review',
    'handoff',
];
function isStageId(value) {
    return typeof value === 'string' && exports.STAGE_IDS.includes(value);
}
// Gates that may never become automatic (D29).
exports.GATE_FLOOR = ['pr-merge', 'push-gate', 'spec-review:boundary', 'project-proposal'];
function emptyState(sessionId, project, now) {
    return {
        v: 1,
        session_id: sessionId,
        project: project,
        stage: null,
        route: null,
        done: [],
        waiting: false,
        uncertain: false,
        actor: null,
        entered_at: null,
        updated_at: now,
        rework: null,
        rounds: {},
        blocked: null,
    };
}
