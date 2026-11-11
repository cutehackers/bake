---
name: bake
description: General workflow for a change in a repository that has no workflow skill of its own (or whose bake adapter names none). Use when the user runs /bake or asks bake to take a task from intake to a pull request. Not for read-only questions.
---

# /bake: intake to pull request

You run one change from intake to a pull request. Project rules (CLAUDE.md, AGENTS.md) take precedence
over bake's defaults here. A project workflow skill is handled by section 0, not by those rules. Announce every stage with one Bash call, `bake stage <id>`, before
you start it, also when you go back to an earlier stage to fix something: the workflow pane and the stage
record read that command. Stage ids: intake, triage,
research, interview, spec, spec-review, slice, plan, implement, accept, verify, review, handoff.

In an unattended run (the prompt says "bake unattended task"), run one command per Bash call, read
files with Read, Grep and Glob rather than cat or find, and do not create branches: you are already on
the task's feature branch. When a tool call is refused there, stop: bake has handed the task to a
person.

## 0. Delegate

Run `bake doctor` first; when its last line starts with `→`, call the skill it names with the `Skill`
tool, passing the request text as `args` (empty when there is none), and stop this document: run no
`bake stage`, `bake task` or bake agent. If the `Skill` call returns an error, report the error to the
person and stop: do not fall back to this document. Skip this section in an unattended run (the prompt
says "bake unattended task"). With no `→` line, go on to section 1 and reuse this `bake doctor` output there.

## Gates

Gates are the only points where you ask the person. Ask with AskUserQuestion: one question per
decision, the recommended option first with "(Recommended)" in its label. Write each question so the
person can answer it from the question window alone (D56): in the question itself, say what it decides
in one sentence, the background (what is compared with what, what does not exist yet), and
what the answer changes in the next steps. A name from the conversation or the spec (a code like
`결정1` or `조건A`) gets its meaning in parentheses on first use in the question. Put the background in
the question, not in the conversation text before it. Each option's description says what you will do
if it is picked and what is lost. In an unattended run
AskUserQuestion does not exist: run `bake ask --question "<question>" --option "<label> (Recommended)"
--option "<label>"` instead and end your turn. The answer comes back as the next message ("Answer to your
question ..."); record it and continue from the gate. Before each gate run
`bake gates check <kind> --text "<question>"` (kind: triage, spec-review, slice, plan; add
`--boundary` for a spec gate that sets a new boundary or public contract). If it prints `auto`, take the recommended
option, say so in one line, and continue. Otherwise ask. Pass the question with `--text "<question>"`;
for a spec gate, bake keeps asking whenever the question sets a boundary or public contract. Write every answer into the spec or task file
before you continue.

### Gate question format

This applies to every AskUserQuestion approval gate: spec approval, open-question recommendations,
location choices, and implementation start. Each question follows this order.

1. One decision sentence first, ending in the question.
2. Two to three lines of background: what exists now and why the decision is needed.
3. A numbered list of what changes for the user, one outcome per line.
4. Risks stated as consequences ("session records may not be saved"), not causes.
5. Options, each saying what will be done if picked and what is lost.

Each question carries exactly one decision. Split several decisions into separate questions. Leave out
internal labels (contract, risk, or group codes) and command or flag names unless the decision needs
them, and explain each on first use. Write one fact per line and do not chain facts with parentheses
and commas. Point to spec sections by location ("spec §4") instead of copying them in.

A gate question is unanswered when the person's next message does not pick an option, approve, or
reject, or when the person says the question was confusing or hard. Then do not repeat the question or
reword it only slightly. First say in one line what in the person's message showed the difficulty.
Then rewrite the question from scratch in the format above. If the original question mixed several
decisions, split them and ask one at a time. Do not move past the gate until you get an explicit answer.

## Sources

Company documents (Jira, Confluence and the like): never copy their text into a spec, a research file,
a task file, or anything under `$BAKE_HOME`. Write the source link (URL or issue key) and a summary in
your own words, with secrets masked. Code goes in as references (`path:line-range@sha`) only.

## 1. Intake

1. `bake stage intake`, then `bake task new "<one-line title>"` and keep the id it prints
   (`task: <task-id>`). An unattended run already has its task (the id after "bake unattended task" in
   the prompt): skip this and every other `bake task` command, but run `bake task files` where this
   document says so.
2. Read CLAUDE.md, AGENTS.md and README at the repository root, and only the sections that apply.
3. Read the `bake doctor` output from section 0 (run it now in an unattended run). If it says `no adapter: /bake` or the adapter status is `inferred`: run
   `bake adapter infer`, show the draft (verify command, base branch, sensitive paths, allowed tools),
   and ask the adapter gate as three questions in one AskUserQuestion call:
   - Verify command: "Does `<detected command>` run this repository's tests?" Options: it is right
     (Recommended), or the person types the command. With no detected command, ask for it.
   - Spec location: user (Recommended), specs in `$BAKE_HOME/<project>/specs/`, never committed; or
     project, specs in `docs/specs/` of the repository, so they go into the pull request with the change
     (in a team repository, agree on it with the team first).
   - Unattended runs: turn them on (launchd runs queued tasks), or not now.
   Then run `bake adapter approve` once with the answers: `--verify` when the detected command is right,
   or `--verify-command "<cmd>"`; `--specs user` or `--specs project` (`--specs-dir <path>` when the
   person named another folder); `--unattended` when they turned it on. Report what it prints. The
   person never edits the adapter JSON.
4. If the current branch is the base branch, create a feature branch now:
   `git switch -c bake/<short-slug>`. Never commit on the base branch.

## 2. Triage

`bake stage triage`, then pick one route and announce it with `bake route <route>`:

- **direct**: existing pattern, one area, no new contract or boundary.
- **design-first**: a new boundary, a cross-module contract, or several valid designs.
- **research-first**: an external technology or dependency choice.

A design gap promotes direct to design-first; an external choice promotes to research-first. The same
holds when the gap shows up later, in plan or implement: run `bake route design-first` (or
`research-first`), then continue that route from its first stage with `bake stage <id>`. Ask with
a triage gate only when the case is genuinely unclear. Report `route: <route> — <one-line reason>`.

## 3. Routes

### direct

1. Plan gate only when the change touches a public contract, a module boundary, security, or
   dependencies: `bake stage plan`, then a gate with Files, Symbols, Connects to, Rejected.
2. `bake stage implement`: run the TDD loop yourself (section 4). You already hold the context a fresh
   subagent would have to gather again (D59).
3. Continue with section 5. This route has no task files: do not run `bake task files`.

### design-first

1. If purpose, limits or success are unresolved: `bake stage interview`. Do not ask what the code,
   an existing spec, or the project documents answer: write that answer into the brief and the spec
   marked `[가정]`. Ask only what the person alone can answer (purpose, limits, success criteria), in
   one gate. AskUserQuestion takes at most 4 questions per call: with more, ask them over several calls.
   Interview answers always come from the person; there is no `bake gates check` for this gate.
2. `bake stage spec`: run `bake spec new <slug> --task <task-id>` once per change; when research-first already made the
   folder, reuse it. It makes the spec folder with its `research/` and `tasks/` folders and prints its `id`,
   `spec` path, `research`, `tasks` and `brief` paths. In an unattended run `bake spec` is not available: use
   the folder `<specs>/<YYYY-MM-DD>-<slug>/` (`specs` from `bake paths`) and skip every `bake spec mark`.
   Before any dispatch, Write the brief at the `brief` path (always under `$BAKE_HOME`, even when the spec
   folder is in the repository; unattended: `<spec_status>/<spec-id>/brief.md` from `bake paths`): the task
   id, the targets, the rules you read as references, the person's answers in their words, and your
   assumptions. Company documents as link and summary, secrets masked. You are the only writer of the brief.
   Then look at the spec path:
   - No `spec.md`: dispatch `bake-specifier` with the brief path and the spec path.
   - `spec.md` with a `<!-- bake: pending -->` line left: resume dispatch, with the brief path, the spec
     path, and "keep the finished sections; continue from the first pending section".
   - `spec.md` with no `<!-- bake: pending -->` line: do not dispatch; go to step 3.
   - `spec.md` but no brief (a spec from before briefs): ask the person again for the targets and answers,
     Write the brief, then resume dispatch.
3. `bake stage spec-review`: spec gate with the summary, what could be wrong, and each open decision.
   Rewrite the passages the answers change. When the person approves, run `bake spec mark <id> approved`.
4. `bake stage slice`: dispatch `bake-tasker` with the spec path; it returns a breakdown and writes
   nothing. Slice gate: approve, merge, or split. Write the approved breakdown to `breakdown.md` beside the
   brief (D63; you are its only writer). Then send it back to the same tasker with SendMessage so it writes
   the task files in the spec folder's `tasks/`. When that tasker cannot be continued (another session, a
   stopped agent), dispatch a new `bake-tasker` with the spec path and the `breakdown.md` path, and tell it
   to write the task files from that approved breakdown without breaking the spec down again. Once the
   task files are written, run `bake task files <task-id>` once: it records how many there are. In an
   unattended run add `--spec <spec-id>` to every `bake task files` call.
5. Plan gate as in direct, when it applies.
6. `bake stage implement`: work in waves. A wave is every task whose blockers are done (D59, D62).
   - A wave with one task: implement it yourself with the TDD loop (section 4), inside the task's `files`.
   - A wave with two or more tasks that write disjoint files: dispatch one `bake-implementer` per task in
     one message, at most three at once. Put the task's goal in one line in each implementer dispatch (a
     task file without `goal`, from before D51: leave the line out). You review and integrate; you do not
     implement those tasks yourself.
7. Continue with section 5.

### research-first

`bake stage research`: dispatch one research agent per explicit question in one message (Explore for
repository evidence, general-purpose for external sources), at most three at once (D62). With more
questions, put closely related ones in one agent or dispatch the rest after the first three return.
Make the spec folder first (design-first step 2) and write each answer to its `research/<topic>.md`, then
continue with design-first and decide the technology at the spec gate. A research answer about a company document holds its source link and a
summary, not its text. Pass this rule to each research agent.

## 4. TDD loop

Failing test, observed failure, pass, refactor. Run the focused test each iteration.

## 5. Accept, verify, review, hand off

1. `bake stage accept`: read `git diff` for every result and accept or reject it explicitly. After a
   wave of implementers, first run `git status --porcelain` and check that every changed or new path is in
   the `files` of every task finished so far (earlier waves are not committed yet) or of this wave, or in
   the spec folder (D58). Reject a result that wrote outside them. When such a file was
   truly needed, accept it and say why in the report. Do not edit the task files. For each accepted
   result of a task file, run `bake task files <task-id> --done <n>-<slug>.md` (the task file's name);
   do not run it for a rejected result. For a rejected result run
   `bake stage implement` and fix it (or dispatch the implementer again), then accept again.
2. `bake stage verify`: run `bake verify` once, here. It runs the adapter's verify command, counts the
   tests that ran, and records the result for this commit. When it fails, run `bake stage implement`, fix,
   then `bake stage verify` and rerun until it passes.
3. Commit on the feature branch: `git add <paths>` by name, then `git commit -m "<type>(<scope>): <summary>"`
   in the style of `git log --oneline -10`. `git status --short` must print nothing. Run `bake verify`
   again after the commit so the record matches HEAD.
4. `bake stage review`: dispatch `bake-reviewer` on the committed HEAD with the base branch and the
   spec path. Its report ends with three lines, `판정:`, `민감 변경:` and `수용 근거:`; bake records them
   for HEAD. `수용 근거: k/n` with k below n, or a line without numbers, is not ready even with
   `판정: Ready to merge` (D49). Criteria the reviewer marks `수동` go to the person's remaining work.
   Fix the `막음` findings only (D60); `참고` findings go into the report, unfixed. To fix:
   `bake stage implement`, fix, `bake stage verify` and `bake verify`, commit, then `bake stage review`
   and send the fix commit to the same reviewer with SendMessage, at most three rounds. When that reviewer
   cannot be continued (another session, a stopped agent), dispatch a new `bake-reviewer` on the new HEAD
   with the base branch, the spec path, and the previous findings (D63). After three, stop:
   bake makes it a blocking inbox item. Ask the person how to continue in a gate question (fix by hand,
   drop the change, or another round after they resolve the item) and report.
5. `bake stage handoff`: run `bake handoff --title "<PR title>" --body "<PR body>"` (the body inline, in
   quotes; do not write a body file). When this change has a spec folder and the spec lives in
   `$BAKE_HOME` (user mode, no adapter `specs_dir`), the body carries a spec summary so reviewers see
   the design without the spec file, in this order: the problem in one or two sentences; the Intent in
   one or two sentences when the spec has an Intent section (older specs do not); the decisions
   with their reasons, marking which the person decided and which are `[가정]`; each acceptance
   criterion with its evidence from the reviewer's 수용 근거 (`수동` criteria go under what is left for
   the person); one line for verification and one for review. Name the spec by its id only, never a
   `$BAKE_HOME` or home absolute path. Company documents appear only as a link and a summary in your
   own words (D44), and code only as references `path:line-range@sha` (D32). In project mode
   (`specs_dir`) the spec file is in the pull request: give its path in the repository and keep the
   summary short (D48). `bake handoff` checks the
   branch, the verification (D25), the review record, the push gate and the remote, then pushes and
   opens the pull request. When it stops, report its message: the inbox has the reason. Never merge.
   After the pull request opens, run `bake spec mark <id> implemented --branch <branch> --pr <url>` when
   this change has a spec folder. If the person drops the spec, mark it `abandoned`. Then end the task:
   `bake task end <task-id> pr --branch <branch> --pr <url>`. If the person drops the work, run
   `bake task end <task-id> abandoned`.

### After the pull request

When CI fails on the pull request or a reviewer asks for changes and the person asks you to fix it in this
session: `bake stage implement`, fix, `bake stage verify` and `bake verify`, commit, `bake stage review`
with the same reviewer (or a new `bake-reviewer` on the new HEAD), then `bake stage handoff` and
`bake handoff` again. A branch with an open pull request is pushed to that pull request; no new one opens.
The task stays ended; do not run `bake task end` again.

## Hand over to another session

When the person moves the work to another session, write a handover note whose first line is
`bake task: <task-id>`, followed by "Run `bake task bind <task-id>` first, then announce each stage with
`bake stage <id>`." and what is done and what is next. After the handover, do not continue the work in
this session. `/bake-floor` shows the task's stage and which session holds it.

The receiving session runs `bake task bind <task-id>`. When it prints a second line `spec: <spec-id>`,
the spec folder is `<specs>/<spec-id>/` (`specs` from `bake paths`) and the brief is
`<spec_status>/<spec-id>/brief.md`. Read the brief and `spec.md` and continue from design-first step 2:
sections without `<!-- bake: pending -->` stay as they are. When `breakdown.md` is beside the brief and the
spec folder's `tasks/` is empty, the slice gate is already answered: continue at design-first step 4 by
dispatching a new `bake-tasker` with that breakdown. When a session ended with no handover note and
the person asks to continue the work, find the task with `bake task list` and bind it the same way.

## 6. Report

The pull request URL, commits, spec path, commands with results, reviewer findings in prose, and what
is left for the person. When the change has a spec folder, one line saying whether the pull request
body includes the spec summary (D48).
