---
name: bake-retro
description: Review the open bake corrections for this project and promote them into rules, checks, or prompts, with the person approving each change. Use when the user runs /bake-retro or asks for a bake retrospective.
---

# /bake-retro: turn corrections into rules

Every change here is approved by the person, one proposal at a time (D10). Personal-layer changes go
into the bake repo. A rule that belongs to the project goes to the project as a draft pull request
(D3, D33). Nothing is promoted without citing correction ids.

## 1. Candidates

Hooks record correction candidates while bake works: a gate answer that differs from the
recommendation, a rework, a reviewer that did not accept, an interrupt, a failed `bake verify`, a `git revert`,
and (only when the adapter turns `candidates.prompt_signals` on) a prompt that changes direction.
Only the ones the person picks here become corrections.

1. Run `bake retro candidates`. It prints `{ open, shown, recent }` and writes nothing.
2. If `recent` is not empty, show it first under the heading "지난 개선", one line each:
   `<summary> → <correction_id> (<correction_status>) → <promoted_to, or "아직 승격되지 않음">`.
   This tells the person what earlier problems became and whether they are fixed yet.
3. If `open` is 0, say so in one line and go to Prepare. If `open` is larger than the number shown,
   say how many stay for the next retro.
4. Show the `shown` candidates as a numbered list, one line each, `summary` first: number, `summary`,
   `source`, `stage`, time, then `text`. Keep this list: steps 6 and 7 use only its ids. Do not run
   `bake retro candidates` again in this retro: candidates written since step 1 were not shown (D118).
   A `rework` summary ends with the person's last prompt (`직전 요청`). When that prompt asks for something
   new rather than pointing at a mistake, say it looks like a new request, not a rework.
5. Ask in plain text which numbers to turn into corrections. Do not use AskUserQuestion here: it allows
   only four options.
6. For each picked candidate, fill the `/bake-note` draft JSON from it: `stage` (`conversation` if
   none), `session_id`, `run_id`, `refs`, and `produced` from the candidate text. `reason` is the
   person's own words: for a `prompt` candidate use its text as is, for other sources ask the person.
   Preview with `bake note --dry-run --json -` and get the person's confirmation as `/bake-note` does,
   then write with `bake note --json -` (D35). With the correction id it prints, run
   `bake retro triage <candidate-id> --noted <correction-id>`. If triage fails, report it: the
   correction stays and the candidate stays open.
7. If any shown candidate was not picked, ask once with AskUserQuestion: `Drop the rest (Recommended)`,
   `Keep them open`. On Drop, `bake retro triage <candidate-id>... --drop` with the ids from the step 4
   list that were not picked, and no other id.

Keep the correction ids written here for Prepare and the report.

## 2. Prepare

Run `bake paths` for the folders. If the person named corrections ("look at the enum one"), find their
ids in the `corrections` folder and pass each as `--nominate <id>`. Also pass `--nominate <id>` for each
correction id written in Candidates, so a single picked candidate can still be promoted (D9). Then run `bake retro prepare [--nominate <id>]...`. It prints a JSON packet: the open
corrections, nominated ids, the ladder, the allowed paths, and corrections whose basis rule changed
(`review_again`).

## 3. Observe

Dispatch the `observer` agent with the whole packet in the prompt. It has no file tools; everything it
needs is in the packet. If it does not start, stop and report the error: never hand its job to another
agent, because any agent with file tools could read the holdout cases (D24). Save its reply (a JSON array) with Write to `observer.json` in the `retro` folder from `bake paths`.

## 4. Validate

Run `bake retro validate --file <that path>`. It applies the rules in code: D9 (two or more corrections,
a blocker, or a nominated one), only open ids, project-layer targets inside `project_layer.proposal_paths`,
personal-layer targets inside the bake repo and naming no project. Show the rejected ones in one line
each with the reason.

## 5. Approve one by one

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

## 6. Gate proposals

Run `bake gates propose` once and show what it prints. If it prints `gates: nothing to propose`, report
that one line and go on. Otherwise, for each proposal line (`auto-approve <kind>: ...` or
`revert <kind>: ...`), ask with AskUserQuestion: the kind, the action, and the evidence. Options:
`Accept`, `Not now`.

- **Accept**: `bake gates accept <kind>` for an auto-approve proposal, `bake gates revert <kind>` for a
  revert proposal. Report what it prints.
- **Not now**: change nothing.

## 7. Inbox proposals

Run `bake inbox --proposals --long --project <project>` once. It lists the open improvement proposals
(improvement, promotion, gate-reduction, rollback, project-proposal, mixed-flow) with their bodies. If it
prints `inbox: empty`, report that one line and go on. bake never closes these by itself (D100); the
person decides each one here.

For each item, run `bake inbox plan <item-id> --project <project>`. It prints the same plan the factory
floor draws (D108): `actions` (each with `label`, `args` for `bake`, or a `link`, and `recommended`) and
`reason`, the evidence from the item's body. Ask with AskUserQuestion, one item per question: the
recommended action first with "(Recommended)" and the plan's `reason` as the description; then the other
actions; then `Not now` (change nothing, the item stays open). Do not invent evidence the plan does not
have. On a choice, run `bake <args>` exactly as the plan gives them, or show the `link`. An action with
`args: null` changes nothing. The commands answer their item themselves; report what each prints.

## 8. Report

Candidates in one line: how many were noted, dropped, and kept open. Then one "문제 → 교정 → 개선"
line for each correction written in Candidates:
`<candidate summary> → <correction_id> → <what changed: the promoted target with commit or PR link, or "아직 승격되지 않음">`.

What was promoted where (commit or PR link), what was skipped or dismissed, which gate proposals were
accepted or left, which inbox proposals were decided, and what stays open.
