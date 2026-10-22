#!/bin/sh
# Fake claude for runner tests. Logs its args; behaves by FAKE_MODE.
printf '%s\n' "$*" >> "${FAKE_LOG:-/dev/null}"
case "${FAKE_MODE:-ok}" in
  ok) sleep "${FAKE_SLEEP:-0}"; echo '{"type":"result","subtype":"success","is_error":false,"num_turns":3,"session_id":"x","total_cost_usd":0.01,"usage":{"input_tokens":100,"output_tokens":20}}'; exit 0 ;;
  fail) exit 3 ;;
  ask)
    ev="$BAKE_HOME/$BAKE_PROJECT/tasks/$BAKE_TASK_ID/events.jsonl"
    printf '{"type":"asked","at":%s000,"item_id":"gate-q1"}\n' "$(date +%s)" >> "$ev"
    mkdir -p "$BAKE_HOME/$BAKE_PROJECT/inbox"
    printf '{"id":"gate-q1","project":"%s","task_id":"%s","kind":"gate","blocking":true,"title":"Pick?","body":"","created_at":"2026-01-01T00:00:00Z","created_by":"fake","questions":[{"question":"Pick?","options":["A (Recommended)","B"]}]}\n' "$BAKE_PROJECT" "$BAKE_TASK_ID" > "$BAKE_HOME/$BAKE_PROJECT/inbox/gate-q1.json"
    exit 0 ;;
  hang) sleep 30 ;;
esac
