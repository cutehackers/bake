---
name: bake-note
description: Record one correction the user just made to an agent, skill, or rule, so bake can promote it later. Use when the user runs /bake-note, or says to note, record, or remember a correction for bake.
---

# /bake-note: record one correction

A correction is the person telling an agent it did something wrong and what it should have done. One
call records one correction as one file. Nothing else is written.

## Fill the draft

Build this JSON from the conversation. Ask only for what you cannot tell.

```json
{
  "target": "the agent, skill, lens, or file the correction is about (e.g. implementer, bake-reviewer, the naming rule)",
  "stage": "conversation, or the stage id where it happened (intake ... handoff)",
  "basis": "the project rule it relies on, with path and commit, e.g. docs/STANDARDS.md §Naming at abc1234 (omit if none)",
  "severity": "blocker | major | minor",
  "refs": ["path/to/file:10-20@<sha>"],
  "produced": "what the agent did, in prose",
  "corrected_to": "what it should have done, in prose",
  "reason": "the person's own words, verbatim",
  "slug": "two or three words for the file name"
}
```

Rules:
- Never paste code. Point at it: `refs` holds `path:line-range@sha` (get the sha with `git rev-parse --short HEAD`
  and the lines with Grep), a commit sha, or a URL. bake replaces any code block it finds with a pointer
  to the refs.
- `reason` is what the person said, not your summary.
- `stage` is `conversation` when the correction came outside a workflow run.
- For `basis`, use `git log -1 --format=%h -- <path>` for the commit.

## Confirm, then write

1. Preview: `bake note --dry-run --json - <<'EOF'` with the JSON, then `EOF`. Show the person the
   printed record, including any line about masked secrets or replaced code.
2. Ask with AskUserQuestion: "Record this correction?" with options `Record (Recommended)`, `Edit`,
   `Cancel`. On Edit, change what they say and preview again.
3. On Record: `bake note --json - <<'EOF'` with the same JSON. Report the id and the file path it prints.
4. If it fails because $BAKE_HOME is not writable, say so and that nothing was recorded.
