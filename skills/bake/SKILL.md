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
person and stop: do not fall back to this document. When the `→` line names a skill file, Read that
file (its path is relative to the repository root) and follow it as the skill instead: do not call `Skill`,
because a Claude Code built-in can take the same name. Read `$ARGUMENTS` in it as the request text and
find files it mentions in its own folder. Then stop this document the same way. If the file cannot be
read, report why to the person and stop. Skip this section in an unattended run (the prompt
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
option, say so in one line, and continue. Otherwise ask. When it prints `lint:` lines (a bundle of decisions, over 400
characters, a code without its meaning), rewrite the question and check it again before you ask (D130). When it
prints `audit: 1 in 5`, ask even though the gate kind is automatic (D133). Pass the question with `--text "<question>"`;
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

Each question carries exactly one decision. Split several decisions into separate questions, up to four in one
AskUserQuestion call. Never ask to approve several decisions "all as recommended" (D130). Leave out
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
   `bake adapter infer`, show the draft (verify command, base branch, sensitive paths, allowed tools,
   and `layout` when infer found where the repository already keeps its specs and tasks),
   and ask the adapter gate as three questions in one AskUserQuestion call. The headers and the first
   word of each option are exact: bake reads them (D111).
   - header `Verify command`: "Does `<detected command>` run this repository's tests?" Options: `Yes
     (Recommended)`, or `No` and the person types the command. With no detected command, ask for it.
   - header `Spec location`, when the draft has a `layout`: `Adopt the layout (Recommended)`, specs and
     tasks where the repository already keeps them, shown as the `layout` paths; or `User`, specs in
     `$BAKE_HOME/<project>/specs/`, never committed.
   - header `Spec location`, without a `layout` in the draft: `User (Recommended)`, specs in
     `$BAKE_HOME/<project>/specs/`, never committed; or `Project`, specs in `docs/specs/` of the repository,
     so they go into the pull request with the change (in a team repository, agree on it with the team first).
   - header `Unattended runs`: `Turn on` (launchd runs queued tasks), or `Not now`.
   bake runs `bake adapter approve` with the answers itself and tells you in the tool result ("bake
   recorded the answer: ..."). Report what it says. Only when the result says bake could not record the
   answer, or the person named another specs folder, run `bake adapter approve` yourself: `--verify` when
   the detected command is right, or `--verify-command "<cmd>"`; no `--specs` flag when the person adopted
   the drafted `layout`, otherwise `--specs user` or `--specs project` (`--specs-dir <path>` for another
   folder); `--unattended` when they turned it on. The person never edits the adapter JSON.
4. If the current branch is the base branch, create a feature branch now:
   `git switch -c bake/<short-slug>`. Never commit on the base branch.

## 2. Triage

`bake stage triage`, then pick one route and announce it with `bake route <route>`:

- **direct**: existing pattern, one area, no new contract or boundary.
- **spike-first**: several valid designs, or the design depends on how code or a library behaves, and trying
  it answers that (D131, D136). This is the default for a change that is not direct.
- **design-first**: a new boundary or a cross-module or public contract that the person must agree on before
  any code, or the person asks for a spec.
- **research-first**: an external technology or dependency choice.

A design gap found at triage promotes direct to spike-first (design-first when it is a new boundary or
contract); an external choice promotes to research-first. A gap that shows up later, in plan or implement,
goes to design-first (or research-first), not to spike-first: `bake spike drop` would delete the
implementation too (D137). Run `bake route design-first` (or `research-first`), then continue that route from
its first stage with `bake stage <id>`. Ask with
a triage gate only when the case is genuinely unclear. Report `route: <route> — <one-line reason>`.

## 3. Routes

### direct

1. Plan gate only when the change touches a public contract, a module boundary, security, or
   dependencies: `bake stage plan`, then a gate with Files, Symbols, Connects to, Rejected.
2. `bake stage implement`: run the TDD loop yourself (section 4). You already hold the context a fresh
   subagent would have to gather again (D59).
3. Continue with section 5. This route has no task files: do not run `bake task files`.

### spike-first

Try the design before writing about it (D131), then keep only the answer, as a short spec (D136).

1. `bake stage research`. Run `bake spike start` and keep the sha it prints (D138). When it stops on a
   dirty tree, do not commit or delete the person's files: tell them which paths it named, run
   `bake route design-first`, and go on with that route. Write at most three questions the spike must answer.
2. For each question write the smallest code that runs and answers it, on the feature branch; no tests,
   nothing polished, no commit. Note the command you ran and what it printed. There is no time limit:
   after each question say one line, `시험 <n>/<N>: <질문> → 답: <결과>. 계속` (D137).
   Switch to design-first without asking when any of these holds: the answer needs a change to a public
   contract, a module boundary, security, or an existing dependency; the smallest spike code spans more than
   one module; the same question gave no answer after trying twice. Then delete the spike code with
   `bake spike drop <sha>`, say in one line which criterion hit and what the spike found, run
   `bake route design-first`, and continue from design-first step 1 with what it found written in the brief as
   `[확인]` items, each with the command it ran and what it printed. When the answer needs a new external
   library or technology, do the same but run `bake route research-first`. What only the person can choose
   (look, feel, wording) is not a reason to switch: it becomes an `O` block in step 4.
3. Delete the spike first: `bake spike drop <sha>` (the sha from step 1; it stops when a commit was made
   during the spike). In project mode the spec folder is untracked too, so making it before would delete
   it. Then `bake stage spec`: run
   `bake spec new <slug> --task <task-id>` and `bake spec skeleton <spec-id>` (unattended: the folder as in
   design-first step 2), and write the short spec in that file yourself, same form as any spec, other sections left
   empty: in Problem one `X` block per answer (source: the command and its result, never the code, D32); in
   Design one `M` block (fields from, rel, to, at, by) per concept the change adds or rewires, its title one
   sentence like "주문은 환불 요청을 가진다", `at` where it will live; in Decisions one `D` block per thing the
   spike settled, `by: 시험 (X<n>)` with that `X` in `basis`; in Acceptance criteria `A` blocks covering them.
   `bake spec index <spec-id>`, `bake spec check <spec-id>`, fix until it passes.
4. List what the spike did not settle: what only the person can choose (scope, behavior they want,
   wording, look) and what the try could not show.
   - None left: `bake stage plan` and always ask the plan gate: Files, Symbols, Connects to, Rejected, and
     "Tried:" with each `X` answer, plus the spec path. Then `bake stage implement` and the TDD loop
     (section 4).
   - Some left: write them as `O` blocks in the same spec and run design-first step 3 (the spec gate); no
     interview, no specifier, no slice. Then the plan gate and implement as above.

### design-first

1. Only when purpose, limits or success criteria are not settled by the request: `bake stage interview`
   and ask once, before the spec, in one AskUserQuestion call with at most three questions. Do not ask
   what the code, an existing spec, or the project documents answer: write that answer into the brief
   marked `[가정]`. Every other design choice waits for the spec gate, where the specifier writes it as an
   `O` block. Write the answers into the brief in the person's words, and also the items left unanswered or
   answered "모르겠다" or "정해 달라"; the specifier turns those into `O` blocks. Do not ask again before
   the spec gate. Interview answers always come from the person; there is no `bake gates check` for this
   gate.
2. `bake stage spec`: run `bake spec new <slug> --task <task-id>` once per change; when research-first already made the
   folder, reuse it. It makes the spec's folder, with its research and tasks folders when the layout has
   them, and prints its `id`, `spec` path, `research`, `tasks` and `brief` paths. In an unattended run
   `bake spec new` and `bake spec mark` are not available (`show`, `check`, `impact`, `index` and
   `evidence` are): use the folder `<specs>/<YYYY-MM-DD>-<slug>/` (`specs` from `bake paths`) and skip
   every `bake spec mark`.
   Before the brief, run `bake gates history` (D132): the person's past answers that differed from the
   recommendation. Read them and write a `지난 답` section in the brief: the directions the person chose more
   than once (a wider scope, follow an earlier implementation, a richer screen), in their words, with the
   dates. Write "없음" when it prints none.
   Before any dispatch, Write the brief at the `brief` path (always under `$BAKE_HOME`, even when the spec
   folder is in the repository; unattended: `<spec_status>/<spec-id>/brief.md` from `bake paths`): the task
   id, the targets, the rules you read as references, the person's answers in their words, and your
   assumptions. Company documents as link and summary, secrets masked. You are the only writer of the brief.
   Then run `bake spec skeleton <spec-id>`: it writes the HTML spec (`spec.html`, the path `bake spec new`
   printed) with its stylesheet and a `<!-- bake: pending -->` line in every section, and leaves a spec
   file that is already there (`spec.html`, or `spec.md` from before) as it is. Then look at the spec file:
   - A `<!-- bake: pending -->` line left: dispatch `bake-specifier` with the brief path, the spec path, the
     `research` path `bake spec new` printed (leave it out when it printed none), and "keep the finished
     sections; continue from the first pending section".
   - No `<!-- bake: pending -->` line: do not dispatch; run the check below.
   - A spec but no brief (a spec from before briefs): ask the person again for the targets and answers,
     Write the brief, then dispatch as above.
   When the spec has no `<!-- bake: pending -->` line left, run `bake spec index <spec-id>`, then
   `bake spec check <spec-id>`. When check exits 1, do not open the spec gate: dispatch `bake-specifier`
   again with the brief path, the spec path and the check output, then run index and check again. Warning
   lines (block or file size) do not block: keep them for the gate summary. An existing section-format spec
   prints `format: sections` and passes.
3. `bake stage spec-review`: give the person the spec file path and tell them to open it in a browser
   (an HTML spec shows its summary, glossary, blocks and figures there; never paste its HTML into the chat).
   Then the spec gate with the summary, the check warning lines, the lines `bake spec intent <spec-id> check`
   prints, what could be wrong, and each open decision. Rewrite the blocks the answers change (`by` with the person's answer, `status:
   decided`), then run `bake spec index <spec-id>` and `bake spec check <spec-id>` again and fix what it
   lists before you continue. Ask the approval itself with the header `Spec gate` and the options
   `Approve (Recommended)` and `Revise`: when the person approves, bake marks the spec approved itself and
   says so in the tool result (D111). Run `bake spec mark <id> approved` only when that result says bake
   could not record it.
4. `bake stage slice`: dispatch `bake-tasker` with the spec path, the output of `bake spec text <spec-id>`
   for an HTML spec (read it once; the tasker reads that, not the tags), and the `tasks` and `task_file` values
   from the `bake spec new` JSON (`task_file` is the task file name pattern); it returns a breakdown and writes nothing. Slice gate: approve, merge, or split. Write the approved breakdown to `breakdown.md` beside the
   brief (D63; you are its only writer). Then send it back to the same tasker with SendMessage so it writes
   the task files in the spec's tasks folder. When that tasker cannot be continued (another session, a
   stopped agent), dispatch a new `bake-tasker` with the spec path and the `breakdown.md` path, and tell it
   to write the task files from that approved breakdown without breaking the spec down again. Once the
   task files are written, run `bake task files <task-id>` once: it records how many there are. In an
   unattended run add `--spec <spec-id>` to every `bake task files` call. Then run
   `bake spec check <spec-id>` again: it now checks the task files too. When it exits 1, send its output to
   the tasker (or a new `bake-tasker` with the spec path and the task file paths) to fix the task files, and
   do not start implement until it passes.
5. Plan gate as in direct, when it applies.
6. `bake stage implement`: work in waves. A wave is every task whose blockers are done (D59, D62).
   - A wave with one task: implement it yourself with the TDD loop (section 4), inside the task's `files`.
     Read its part of the spec with `bake spec show <spec-id> <units>` (the task's `units`).
   - A wave with two or more tasks that write disjoint files: dispatch one `bake-implementer` per task in
     one message, at most three at once. Each dispatch gives the task file path, the task's goal in one
     line (a task file without `goal`, from before D51: leave the line out), the command
     `bake spec show <spec-id> <units>` with the task's `units`, the write scope (the task's `files`), its
     `checks`, and the stop condition. Do not paste spec text into the dispatch. For a task of an existing
     section-format spec without `units`, put the IDs from its `acceptance` field in the command. You review
     and integrate; you do not implement those tasks yourself.
7. Continue with section 5.

### research-first

`bake stage research`: dispatch one research agent per explicit question in one message (Explore for
repository evidence, general-purpose for external sources), at most three at once (D62). With more
questions, put closely related ones in one agent or dispatch the rest after the first three return.
Make the spec folder first (design-first step 2) and write each answer to `<research>/<topic>.md` (the
`research` path `bake spec new` printed), its facts as `X` blocks in the format the `bake-specifier` prompt
gives, so the spec's blocks can cite them in `basis`; then
continue with design-first and decide the technology at the spec gate. A research answer about a company document holds its source link and a
summary, not its text. Pass this rule to each research agent.

## 4. TDD loop

Failing test, observed failure, pass, refactor. Run the focused test each iteration.
When an existing test looks wrong against the spec or the request, do not change the test to make it pass: stop and report the test and why (D125).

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
3. When the spec has `M` blocks, first set the `at` of each `M` block to where the change put it, then run
   `bake spec index` and `bake spec check` again; a later `at` change would lose this commit's records.
   Commit on the feature branch: `git add <paths>` by name, then `git commit -m "<type>(<scope>): <summary>"`
   in the style of `git log --oneline -10`. `git status --short` must print nothing. Run `bake verify`
   again after the commit so the record matches HEAD. When it prints `review: no bake-reviewer Ready record`,
   step 4 is due for this commit: do not hand off before it (D126).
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
5. `bake stage handoff`: when this change has a spec with the `<!-- bake: index -->` line, first run
   `bake spec evidence <spec-id>`: it writes every acceptance criterion's `evidence` line from the
   reviewer's lines that bake recorded for HEAD. When it exits 1 (no record, or a criterion the reviewer
   did not write), report its message. `bake spec evidence <spec-id> <A-id> "<text>"` only corrects one
   line by hand. When the spec file is in the repository, commit only that file. Do not run the review or
   the verification again: `bake handoff` uses the previous commit's review and verify records when the
   new commit changes only `evidence` lines.
   Then run `bake handoff --title "<PR title>" --body "<PR body>"` (the body inline, in
   quotes; do not write a body file). When this change has a spec folder and the spec lives in
   `$BAKE_HOME` (user mode, no adapter `specs_dir` or `layout`), the body carries a spec summary so reviewers see
   the design without the spec file, in this order: the problem in one or two sentences; the Intent in
   one or two sentences when the spec has an Intent section (older specs do not); the decisions
   with their reasons, marking which the person decided and which are `[가정]`; each acceptance
   criterion with its evidence from the reviewer's 수용 근거 (`수동` criteria go under what is left for
   the person); one line for verification and one for review. Name the spec by its id only, never a
   `$BAKE_HOME` or home absolute path. Company documents appear only as a link and a summary in your
   own words (D44), and code only as references `path:line-range@sha` (D32). In project mode
   (`specs_dir` or `layout`) the spec file is in the pull request: give its path in the repository and keep the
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
the spec file is `<specs>/<spec-id>/spec.html` (`specs` from `bake paths`; `spec.md` for a spec from before
HTML), or the adapter's `layout.spec` path with `<spec-id>` in place of `{id}` and `.html` in place of
`.md`, and the brief is
`<spec_status>/<spec-id>/brief.md`. Read the brief and the spec file and continue from design-first step 2:
sections without `<!-- bake: pending -->` stay as they are. When `breakdown.md` is beside the brief and the
spec's tasks folder is empty, the slice gate is already answered: continue at design-first step 4 by
dispatching a new `bake-tasker` with that breakdown. When a session ended with no handover note and
the person asks to continue the work, find the task with `bake task list` and bind it the same way.

## 6. Report

The pull request URL, commits, spec path, commands with results, reviewer findings in prose, and what
is left for the person. When the change has a spec folder, one line saying whether the pull request
body includes the spec summary (D48).
