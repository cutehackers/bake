---
name: bake-retro
description: Review the open bake corrections for this project and promote them into rules, checks, or prompts, with the person approving each change. Use when the user runs /bake-retro or asks for a bake retrospective.
---

# /bake-retro: turn corrections into rules

Every change here is approved by the person, one proposal at a time (D10). Personal-layer changes go
into the bake repo. A rule that belongs to the project goes to the project as a draft pull request
(D3, D33). Nothing is promoted without citing correction ids.

## 1. Prepare

Run `bake paths` for the folders. If the person named corrections ("look at the enum one"), find their
ids in the `corrections` folder and pass each as `--nominate <id>`. Then run `bake retro prepare [--nominate <id>]...`. It prints a JSON packet: the open
corrections, nominated ids, the ladder, the allowed paths, and corrections whose basis rule changed
(`review_again`).

## 2. Observe

Dispatch the `observer` agent with the whole packet in the prompt. It has no file tools; everything it
needs is in the packet. If it does not start, stop and report the error: never hand its job to another
agent, because any agent with file tools could read the holdout cases (D24). Save its reply (a JSON array) with Write to `observer.json` in the `retro` folder from `bake paths`.

## 3. Validate

Run `bake retro validate --file <that path>`. It applies the rules in code: D9 (two or more corrections,
a blocker, or a nominated one), only open ids, project-layer targets inside `project_layer.proposal_paths`,
personal-layer targets inside the bake repo and naming no project. Show the rejected ones in one line
each with the reason.

## 4. Approve one by one

For each accepted proposal, most mechanical rung first, ask with AskUserQuestion: the summary, the
correction ids, the layer and target, the change. Options: `Approve (Recommended)`, `Skip`, `Dismiss
the corrections`.

- **Approve, personal layer**: edit `target_path` under `bake_root` from `bake paths`
  exactly as proposed. Add a regression case: `bake case new <correction-id> --prompt "<a realistic
  request that would trigger the old mistake>"`, and a holdout case with a differently worded request:
  `bake case new <correction-id> --holdout --prompt "<...>"`. Then `bake retro apply --proposal <id>`.
  It checks the change stays inside the target, runs the core check, commits, and marks the corrections
  promoted.
- **Approve, project layer**: `bake retro propose-start --proposal <id>` prints a worktree path in the
  project. Edit only the target files there. Then `bake retro propose-finish --proposal <id> --title
  "<commit subject in the project's style>"`. It commits, pushes the branch, and opens a draft pull
  request. Ready for review and merge stay with the person.
- **Dismiss**: `bake retro dismiss <correction-id>` for each cited id.

For each entry in `review_again`, tell the person the team changed the rule the promotion relied on and
ask whether to keep, change, or remove the promoted rule.

## 5. Gate proposals

Run `bake gates propose` once and show what it prints. If it prints `gates: nothing to propose`, report
that one line and go on. Otherwise, for each proposal line (`auto-approve <kind>: ...` or
`revert <kind>: ...`), ask with AskUserQuestion: the kind, the action, and the evidence. Options:
`Accept`, `Not now`.

- **Accept**: `bake gates accept <kind>` for an auto-approve proposal, `bake gates revert <kind>` for a
  revert proposal. Report what it prints.
- **Not now**: change nothing.

## 6. Report

What was promoted where (commit or PR link), what was skipped or dismissed, which gate proposals were
accepted or left, and what stays open.
