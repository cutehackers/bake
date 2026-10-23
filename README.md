# bake

English · [한국어](README-ko.md)

A private software factory. bake is a Claude Code plugin that does three things for your work:

1. **Shows where you are.** A pane draws which stage of the workflow the task is in, which route it took, and what is waiting on you.
2. **Runs without you.** Queue a task and bake takes it to a pull request on its own, collecting only the decisions that need you in an inbox.
3. **Turns corrections into rules.** Record each time you correct an agent, and a retrospective turns those corrections into lint rules, standards or prompts for the next run.

bake never edits your team's skills or settings, and it writes its data only to `~/.bake`. The design and decisions are in
[docs/SPEC.md](docs/SPEC.md), and how bake connects to a team workflow skill (ship) is in [docs/bake-ship-map.html](docs/bake-ship-map.html)
(both in Korean).

## Install

```bash
claude plugin install bake --marketplace cutehackers/bake
```

This turns bake on in every project. To use it in one project only, run the install in that repository with `--scope local`.
bake needs macOS and Node 24 or later.

After installing, run `/bake-setup` once in a Claude Code session. It creates the terminal command `bake` (`~/.local/bin/bake`) and
prepares unattended runs (launchd) for that project. To run tasks unattended in another project, run `bake agent install` in that repository.

| To | Run |
|---|---|
| Update | `claude plugin update bake@bake` |
| Turn it off for now | `claude plugin disable bake@bake` |
| Remove it | `bake remove` |
| Remove it with its data | `bake remove --purge` |

`bake remove` deletes the launchd agents, the terminal command and the plugin. Your corrections and task history in `~/.bake` are deleted only with `--purge`.

## Architecture

![bake architecture: you, bake inside a Claude Code session, unattended runs, the ~/.bake data, and the project repository](docs/bake-architecture.svg)

In an interactive session, the project's workflow skill or `/bake` does the work, and bake's hooks read every tool call to draw the stage in
the pane. For unattended runs, launchd picks up tasks queued with `bake add` and runs each one with `claude -p` in its own worktree, inside a
sandbox. Every record stays in `~/.bake`. Only branches, pull requests and draft PRs for rules you approved reach the project repository.

## Workflow

![bake workflow: one task from start to merge, when it needs you, and learning from corrections](docs/bake-flow.svg)

1. **One task.** If the project has its own workflow skill (for example ship), that skill moves through the stages while bake shows and
   records them in the pane. Otherwise `/bake` runs the same stages. Triage picks a route. **Direct** is a change that follows an existing
   pattern in one area, so it skips DESIGN. **Design-first** is a change that adds a new boundary or contract. **Research-first** is a change
   that needs an outside technology chosen first.
2. **When it needs you.** A gate asks you right in an interactive session. In an unattended run it arrives in the inbox with a notification,
   and the stopped run continues once you answer.
3. **Learning from corrections.** Record a correction with `/bake-note`, and `/bake-retro` turns it into a rule for the next tasks.

### Skills, step by step

![bake skills step by step: /bake, ship, /bake-note, /bake-retro, /bake-setup and bake remove](docs/bake-skills.svg)

### What you do at each stage

| Stage | Who works | What you do |
|---|---|---|
| intake, triage | agent | Nothing. The pane shows the chosen route |
| interview | agent | **[You] Answer the questions.** Asked only when purpose, limits or success are still open |
| research | research agent | Nothing |
| spec → spec-review | specifier | **[You] Read the spec and answer.** Questions that set a new boundary or public contract always come to you |
| slice | tasker | **[You] Approve, merge or split the task breakdown** |
| plan | agent | **[You] Check the files and connection points.** Asked only when the change touches a public contract, a module boundary, security or dependencies |
| implement, accept, verify | implementer, the verify command | Nothing. If verification fails, the agent fixes it and runs it again |
| review | reviewer | Record it with `/bake-note` when you overrule a finding or add a missing one. After three failed rounds it becomes an **[You]** inbox item |
| handoff | agent | **[You] Review and merge the pull request** |

**How bake tells you it needs you**

- Interactive session: the question appears in the chat, and the pane's card turns into `⏸ YOUR TURN` with what to do. It goes back once you answer.
- Unattended run: questions and blocked work become inbox items with a macOS notification. An opened PR also sends one. Review them with
  `bake inbox --long` and answer with `bake answer <item>`, and the stopped run continues. Work the run is not allowed to do continues
  interactively with `bake open <task>`.

**The pane**: the card at the top says what is happening now (`● Now`) or that it is your turn (`⏸ YOUR TURN` and what to do). Below it come
the route with `step 5 of 12` and five phases (Understand, Design, Build, Check, Deliver), with only the current phase opened up. `✓` is done,
`●` is now, `⏸` is waiting on you, `○` is not yet, `–` is skipped, and stages where you step in carry `you` ahead of time. When bake is not
sure of the stage, it adds `?`.

**At any stage**

- When you correct the agent, run `/bake-note` right away. One correction at a time, with a one-line reason.
- When five corrections pile up, bake reminds you to run a retrospective. Approve the `/bake-retro` proposals one by one and they apply from the next task.

## Examples

Start with `/ship` in a project that has its own workflow skill (for example ship), and with `/bake` otherwise. In the request, state when it is done, what still has to be decided, and what is out of scope.

| Situation | Prompt |
|---|---|
| A feature that needs design (ship) | `/ship Add a favorite mark to cells. Store the state on the server; how to handle offline is still open. Done when: long press toggles it, it survives a reload, widget tests pass` |
| Hand off a small fix (ship) | `bake add "Button text" --prompt "Change the login button text to 'Get started'. Do not touch other screens. Update the widget test's expected text too"` |
| A repository you use bake in for the first time (/bake) | `/bake Add CSV export. Done when: an export button on the list screen, UTF-8 with BOM, unit tests` (you approve an adapter draft once) |
| Work that needs a technology choice (/bake) | `/bake Generate receipt PDFs. Compare candidate libraries by license, size and CJK font support first` |
| Hand off several tasks (/bake) | Queue several with `bake add "Timeout setting" --prompt "..."`, and when a notification comes, `bake inbox --long` and `bake answer <item>` |
| Right after you correct the agent | `/bake-note` |
| When corrections pile up | `/bake-retro Make sure to look at this week's enum naming one` |

In unattended runs, ship takes only small tasks that finish on the direct route. When a question comes up, the task moves to an interactive
session that you continue with `bake open <task>`. `/bake` sends its gates to the inbox even when unattended, and continues once you answer.

## Features

| Feature | How | What it does |
|---|---|---|
| Workflow pane | Automatic (reopen with `/bake-pane`) | Shows the current stage, the chosen route and any gate waiting on you. Follows the project's own workflow (for example ship) |
| Default workflow | `/bake` | In a repository without a workflow skill, takes a request through spec, task breakdown, implementation, verification, review and a PR |
| Correction record | `/bake-note` | Records what you just corrected as one entry. Secrets are masked, and code is kept only as references |
| Retrospective and promotion | `/bake-retro` | Proposes improvements from the collected corrections for you to approve one by one. bake's own layer changes right away; project rules go to that repository as a draft PR |
| Unattended runs | `bake add "<title>" --prompt "<task>"` | Runs each task in its own worktree inside a sandbox. Pushes and opens a PR only after verification and the secret scan pass. Runs up to two at a time |
| Inbox | `bake inbox --long`, `bake answer <item>` | Collects gates to answer, blocked tasks, PRs waiting to merge and promotion proposals. Answering continues the stopped run. Blocked work sends a macOS notification |
| Factory floor | `/bake-floor`, `bake tasks` | Shows every project's tasks and inbox on one screen |
| Hand off to interactive | `bake open <task>` | Continues a task that hit something an unattended run cannot do (a tool outside its allow-list, a question for you) in an interactive session |
| Proof of improvement | `bake eval`, `bake metrics`, `bake improve` | Checks each promoted change with regression cases, and uses metrics to find improvements to bake itself and gates to remove |
| Operating signals | `bake collect`, `bake monitor` | Turns CI failures, reverts and regressions after release into corrections or tasks |

`bin/bake help` lists every command. `bin/bake doctor` shows what bake sees on this machine.

## Fit it to a project

Values that differ by project (workflow stages, the verify command, the base branch, tools allowed in unattended runs) live in one file,
`~/.bake/adapters/<project>.json`. It is not part of the plugin, so it survives updates. When there is no adapter, `/bake` looks at the
repository, drafts one, and asks you to approve it. Corrections and the pane work even before that.

## Development

```bash
npm install
```

```bash
npm run check
```

`check` runs the type check, the node tests, the mod tests (`claude plugin test`) and the core check (no project names in core).
To try a changed bake right away, open Claude Code with `bin/bake dev`, which loads this checkout instead of the installed copy.
To release, bump `version` in `.claude-plugin/plugin.json` and push; users get it with `claude plugin update`.

Working rules are in [CLAUDE.md](CLAUDE.md), the acceptance record in [docs/acceptance.md](docs/acceptance.md), and past records in
[docs/history/](docs/history/) (all in Korean).
