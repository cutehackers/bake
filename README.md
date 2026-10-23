# Bake

English · [한국어](README-ko.md)

A software factory. Bake is a Claude Code plugin that does three things for your work:

1. **Shows where you are.** A pane draws which stage of the workflow the task is in, which route it took, and what is waiting on you.
2. **Runs without you.** Queue a task and bake takes it to a pull request on its own, collecting only the decisions that need you in an inbox.
3. **Turns corrections into rules.** Record each time you correct an agent, and a retrospective turns those corrections into lint rules, standards or prompts for the next run.

bake never edits your team's skills or settings, and it writes its data only to `~/.bake`. The design and decisions are in
[docs/SPEC.md](docs/SPEC.md) (Korean).

## What it looks like

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/pane-waiting.svg" alt="Desktop pane, design-first route, paused at Spec review with a YOUR TURN card"></td>
    <td width="50%" valign="top"><img src="docs/images/pane-working.svg" alt="Desktop pane, direct route, working on Implementation"></td>
  </tr>
  <tr>
    <td valign="top"><b>Your turn.</b> A gate waits on you. The card says what to do, and the stage you are at shows a pause sign.</td>
    <td valign="top"><b>Working.</b> The card says what bake is doing now. The route skips stages it does not need.</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/images/pane-terminal.svg" alt="Terminal pane, the same workflow drawn as text"></td>
    <td valign="top"><img src="docs/images/pane-floor.svg" alt="Factory floor, every task and the inbox"></td>
  </tr>
  <tr>
    <td valign="top"><b>Terminal.</b> The same pane, drawn as text in the Claude Code terminal.</td>
    <td valign="top"><b>Factory floor</b> (<code>/bake-floor</code>). Every unattended task and the inbox items waiting on you.</td>
  </tr>
</table>

The pane opens by itself in a Claude Code session. Reopen it with `/bake-pane`. The images are drawn by the pane's own renderer
([docs/images/render-pane.ts](docs/images/render-pane.ts)).

## Install

bake needs macOS and Node 24 or later.

1. Install the plugin. This turns bake on in every project. To use it in one project only, run it in that repository with `--scope local`.

   ```bash
   claude plugin install bake --marketplace cutehackers/bake
   ```

2. In a Claude Code session inside your repository, run `/bake-setup` once. It creates the terminal command `bake`
   (`~/.local/bin/bake`) and prepares unattended runs (launchd) for that repository.
3. Start your first task: `/bake <what you want done>`. The first run in a repository asks you to approve its settings
   (see [Project Configuration](#project-configuration)).

| To                      | Run                               |
| ----------------------- | --------------------------------- |
| Update                  | `claude plugin update bake@bake`  |
| Turn it off for now     | `claude plugin disable bake@bake` |
| Remove it               | `bake remove`                     |
| Remove it with its data | `bake remove --purge`             |

`bake remove` deletes the launchd agents, the terminal command and the plugin. Your corrections and task history in `~/.bake` are deleted only with `--purge`. Before deleting, `--purge` lists your own files there (adapters, specs, corrections and the like) with their counts.

### Project Configuration

bake drives each repository through one adapter file, `~/.bake/adapters/<project>.json`. It holds the verify command, the base branch,
the paths the push gate blocks, the tools allowed in unattended runs, and where specs go. Nothing is written into the repository.

1. The first `/bake` in a repository (or `/bake-setup` run inside it) drafts the adapter and asks three questions:

   | Question         | Answers                                                                                               |
   | ---------------- | ----------------------------------------------------------------------------------------------------- |
   | Verify command   | the detected command is right, or type the command that runs the tests                                |
   | Spec location    | **user** (default): `~/.bake/<project>/specs/`, never committed. **project**: `docs/specs/` in the repository, so specs go into the pull request with the change. In a team repository, agree on this with the team first |
   | Unattended runs  | turn them on (launchd runs queued tasks for this repository), or not now                             |

   bake writes the answers into the adapter and, when you turn unattended runs on, installs the launchd agent. You do not edit JSON.
   Unattended runs push and open a pull request only with an approved verify command. Without one they stop at the commit and ask in the inbox.

2. The same from the terminal:

   ```bash
   cd ~/work/my-app
   bake adapter infer        # writes the draft to ~/.bake/adapters/my-app.json
   bake adapter show         # review the draft
   bake adapter approve --verify --specs user --unattended
   ```

   | Flag                       | Meaning                                                    |
   | -------------------------- | ---------------------------------------------------------- |
   | `--verify`                 | the detected verify command really runs the tests          |
   | `--verify-command "<cmd>"` | use this verify command instead, and approve it            |
   | `--specs user\|project`    | spec location; project uses `docs/specs`                   |
   | `--specs-dir <path>`       | project scope with another folder, relative to the repository root |
   | `--unattended`             | also run `bake agent install`                              |

   Run `bake adapter approve` again with other answers to change them.

3. Each spec is one folder, `specs/<YYYY-MM-DD>-<slug>/`, holding `spec.md`, `research/` and `tasks/`. `bake spec list` shows each spec
   with its status (draft, approved, implemented, abandoned). The status is always kept in `~/.bake`, even in project scope.

4. `bake doctor` shows how the project is connected, and `bake paths` prints the folders in use.

The adapter lives outside the plugin, so it survives updates. Without one, corrections and the pane still work. Other fields are in
[SPEC §4.9](docs/SPEC.md) (Korean); after editing the file by hand, run `bake adapter validate`.
Advanced: if a project already has its own workflow skill, write the adapter's `skill`, `stage_map` and `graph` by hand so the pane follows
that skill's stages. bake does not work out another skill's flow on its own.

## Architecture

![bake architecture: you, bake inside a Claude Code session, unattended runs, the ~/.bake data, and the project repository](docs/bake-architecture.svg)

In an interactive session, `/bake` does the work, and bake's hooks read every tool call to draw the stage in
the pane. For unattended runs, launchd picks up tasks queued with `bake add` and runs each one with `claude -p` in its own worktree, inside a
sandbox. Every record stays in `~/.bake`. Only branches, pull requests and draft PRs for rules you approved reach the project repository.

## Workflow

![bake workflow: one task from start to merge, when it needs you, and learning from corrections](docs/bake-flow.svg)

1. **One task.** `/bake` moves through the stages while bake shows and records them in the pane. Triage picks a route. **Direct** is a
   change that follows an existing pattern in one area, so it skips DESIGN. **Design-first** is a change that adds a new boundary or contract.
   **Research-first** is a change that needs an outside technology chosen first.
2. **When it needs you.** A gate asks you right in an interactive session. In an unattended run it arrives in the inbox with a notification,
   and the stopped run continues once you answer.
3. **Learning from corrections.** Record a correction with `/bake-note`, and `/bake-retro` turns it into a rule for the next tasks.

### Skills, step by step

![bake skills step by step: /bake, /bake-note, /bake-retro, /bake-setup and bake remove](docs/bake-skills.svg)

### What you do at each stage

| Stage                     | Who works                       | What you do                                                                                                                                        |
| ------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| intake, triage            | agent                           | Nothing. The pane shows the chosen route                                                                                                           |
| interview                 | agent                           | **[You] Answer the questions.** Asked only when purpose, limits or success are still open                                                          |
| research                  | research agent                  | Nothing                                                                                                                                            |
| spec → spec-review        | specifier                       | **[You] Read the spec and answer.** Questions that set a new boundary or public contract always come to you                                        |
| slice                     | tasker                          | **[You] Approve, merge or split the task breakdown**                                                                                               |
| plan                      | agent                           | **[You] Check the files and connection points.** Asked only when the change touches a public contract, a module boundary, security or dependencies |
| implement, accept, verify | implementer, the verify command | Nothing. If verification fails, the agent fixes it and runs it again                                                                               |
| review                    | reviewer                        | Record it with `/bake-note` when you overrule a finding or add a missing one. After three failed rounds it becomes an **[You]** inbox item         |
| handoff                   | agent                           | **[You] Review and merge the pull request**                                                                                                        |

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

Put the task after `/bake`. In the request, state when it is done, what still has to be decided, and what is out of scope.

| Situation                                       | Prompt                                                                                                                                                                       |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A repository you use bake in for the first time | `/bake Add CSV export. Done when: an export button on the list screen, UTF-8 with BOM, unit tests` (you approve an adapter draft once)                                       |
| A feature that needs design                     | `/bake Add a favorite mark to cells. Store the state on the server; how to handle offline is still open. Done when: long press toggles it, it survives a reload, tests pass` |
| Work that needs a technology choice             | `/bake Generate receipt PDFs. Compare candidate libraries by license, size and CJK font support first`                                                                       |
| Hand off a small fix                            | `bake add "Button text" --prompt "Change the login button text to 'Get started'. Do not touch other screens. Update the test's expected text too"`                           |
| Hand off several tasks                          | Queue several with `bake add`, and when a notification comes, `bake inbox --long` and `bake answer <item>`                                                                   |
| Right after you correct the agent               | `/bake-note`                                                                                                                                                                 |
| When corrections pile up                        | `/bake-retro Make sure to look at this week's enum naming one`                                                                                                               |

Gates come to the inbox in unattended runs too, and the same run continues once you answer. When a task needs something an unattended run
cannot do, it moves to an interactive session that you continue with `bake open <task>`.

## Features

| Feature                     | How                                         | What it does                                                                                                                                                               |
| --------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workflow pane               | Automatic (reopen with `/bake-pane`)        | Shows what is happening now, the route and the step count, and any gate waiting on you                                                                                     |
| Workflow                    | `/bake`                                     | Takes a request through spec, task breakdown, implementation, verification, review and a PR                                                                                |
| Correction record           | `/bake-note`                                | Records what you just corrected as one entry. Secrets are masked, and code is kept only as references                                                                      |
| Retrospective and promotion | `/bake-retro`                               | Proposes improvements from the collected corrections for you to approve one by one. bake's own layer changes right away; project rules go to that repository as a draft PR |
| Unattended runs             | `bake add "<title>" --prompt "<task>"`      | Runs each task in its own worktree inside a sandbox. Pushes and opens a PR only after verification and the secret scan pass. Runs up to two at a time                      |
| Inbox                       | `bake inbox --long`, `bake answer <item>`   | Collects gates to answer, blocked tasks, PRs waiting to merge and promotion proposals. Answering continues the stopped run. Blocked work sends a macOS notification        |
| Factory floor               | `/bake-floor`, `bake tasks`                 | Shows every project's tasks and inbox on one screen                                                                                                                        |
| Hand off to interactive     | `bake open <task>`                          | Continues a task that hit something an unattended run cannot do (a tool outside its allow-list, a question for you) in an interactive session                              |
| Proof of improvement        | `bake eval`, `bake metrics`, `bake improve` | Checks each promoted change with regression cases, and uses metrics to find improvements to bake itself and gates to remove                                                |
| Operating signals           | `bake collect`, `bake monitor`              | Turns CI failures, reverts and regressions after release into corrections or tasks                                                                                         |

`bin/bake help` lists every command. `bin/bake doctor` shows what bake sees on this machine.

## Development

```bash
npm install
```

```bash
npm run check
```

`check` runs the type check, the node tests, the mod tests (`claude plugin test`) and the core check (no project names in core).
To try a changed bake right away, open Claude Code with `bin/bake dev`, which loads this checkout instead of the installed copy.
Versioning rules, git tags, and the release and post-release checks are in [docs/PUBLISH.md](docs/PUBLISH.md) (Korean).

Working rules are in [CLAUDE.md](CLAUDE.md), the acceptance record in [docs/acceptance.md](docs/acceptance.md), and past records in
[docs/history/](docs/history/) (all in Korean).
