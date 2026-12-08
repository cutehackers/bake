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
    <td width="50%" valign="top"><img src="docs/images/pane-waiting.svg" alt="Desktop pane on the person's turn: the card says to answer 2 open decisions in the spec, with the first decision, the recommended option and a button that opens the HTML spec at that decision"></td>
    <td width="50%" valign="top"><img src="docs/images/pane-working.svg" alt="Desktop pane while the implementer writes code: a blue card, and under it the inbox item that waits on you as a button"></td>
  </tr>
  <tr>
    <td valign="top"><b>Your turn.</b> The first line says the one thing to do. Here the spec has 2 open decisions: the card shows the first one and the recommended option, and the button opens the spec at that decision.</td>
    <td valign="top"><b>Working.</b> The card says who is doing what. Anything waiting on you in the inbox shows under it, and you can answer it right there.</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/images/pane-stopped.svg" alt="Desktop pane after handoff stopped: the card gives the reason, and one line points at the inbox item"></td>
    <td valign="top"><img src="docs/images/pane-done.svg" alt="Desktop pane after the pull request opened: the card says to review and merge it, and the context line says PR opened"></td>
  </tr>
  <tr>
    <td valign="top"><b>Stopped.</b> The card says what stopped and why. The details wait in the inbox, one press away.</td>
    <td valign="top"><b>Pull request opened.</b> All checks passed, and the last step is yours: review and merge.</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/images/pane-terminal.svg" alt="Terminal pane, the same screen drawn as text"></td>
    <td valign="top"><img src="docs/images/pane-floor.svg" alt="Factory floor, every task and the inbox"></td>
  </tr>
  <tr>
    <td valign="top"><b>Terminal.</b> The same pane, drawn as text in the Claude Code terminal, in the same order.</td>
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

3. Each spec is one folder, `specs/<YYYY-MM-DD>-<slug>/`, holding `spec.html` (one HTML page you open in a browser; specs from before stay `spec.md`), `research/` and `tasks/`. `bake spec list` shows each spec
   with its status (draft, approved, implemented, abandoned). The status is always kept in `~/.bake`, even in project scope.

4. `bake doctor` shows how the project is connected, and `bake paths` prints the folders in use.

The adapter lives outside the plugin, so it survives updates. Without one, corrections and the pane still work. Other fields are in
[SPEC §4.9](docs/SPEC.md) (Korean); after editing the file by hand, run `bake adapter validate`.
Advanced: if a project already has its own workflow skill, register it with `bake adapter approve --skill <name>` (also to rename it).
The command writes only the entry rules, a verify rule and the default graph. Write the skill's other stages into the adapter's
`stage_map` and `graph` by hand so the pane follows them. bake does not work out another skill's flow on its own.

## Scenarios

New to bake? Start with scenario 1. In each request, state the task, when it is done, what still has to be decided, and what is out of scope.

### 1. Hand over one small feature

```text
/bake Add CSV export. Done when: an export button on the list screen, UTF-8 with BOM, unit tests
```

- bake reads the request and the repository's rules and picks a route. A change that follows an existing pattern goes **direct**.
- It writes tests first, implements, runs the verify command and a review, then opens a pull request.
- **You**: the first time in a repository, answer the three setup questions. At the end, review and merge the pull request.

### 2. Build a feature that needs design

```text
/bake Add a favorite mark to cells. Store the state on the server; how to handle offline is still open. Done when: long press toggles it, it survives a reload, tests pass
```

- A new boundary or contract sends it **design first**. bake writes a spec and asks the open decisions as questions.
- When the design is open but trying it would tell, bake goes **try first**: it runs the smallest throwaway code, deletes it,
  and keeps what it learned as a short spec: the same format as any spec, with a minimap of the change (concepts, relations,
  where they live in code). It asks a spec question only for the decisions that remain; otherwise one plan question.
  It starts only from a clean working tree and never commits or deletes your own uncommitted files (`bake spike`).
  After each question it shows one line, such as `시험 1/3: <question> → 답: <result>. 계속`. When the answer would
  change a public contract, a module boundary, security or an existing dependency, when the try spans more than one
  module, or when two tries give no answer, it deletes the try and switches to design first without asking.
- **You**: read the spec and answer. Approve the task breakdown. bake then implements it task by task.

### 3. Choose a technology first

```text
/bake Generate receipt PDFs. Compare candidate libraries by license, size and CJK font support first
```

- This goes **research-first**. The research is saved next to the spec, and the spec questions settle the choice.
- **You**: read the comparison and pick one. The rest is the same as scenario 2.

### 4. Queue work and do something else

```bash
bake add "Button text" --prompt "Change the login button text to 'Get started'. Do not touch other screens. Update the test's expected text too"
```

- In a repository with unattended runs on, bake takes each task to a pull request in its own worktree. Queue as many as you like.
- When it needs you, a macOS notification arrives. Review with `bake inbox --long` and answer with `bake answer <item>`, and the stopped task continues.
- When a task hits something an unattended run cannot do, continue it interactively with `bake open <task>`. `/bake-floor` shows every task.
- **You**: answer notifications and merge pull requests.

### 5. You just corrected the agent

```text
/bake-note
```

- Run it right where you made the correction. One correction at a time, with a one-line reason.
- When five corrections pile up, bake reminds you to run a retrospective. Approve the `/bake-retro` proposals one by one and they apply
  from the next task. To make sure one is looked at, name it: `/bake-retro Make sure to look at this week's enum naming one`.

### 6. Continue a /bake task in another session

```text
bake task: <task-id>
Run `bake task bind <task-id>` first, then announce each stage with `bake stage <id>`.
```

- Ask the old session to hand the work over. It writes a brief like this, with the task id on the first line.
- Paste it into a new session. After `bake task bind`, the new session writes to the same task record from its last stage.
- The old session's pane shows `Continued in session <id>`. `/bake-floor` in any session shows every task and which session holds it.
- **You**: paste the brief, then answer the gates in the new session.

## Architecture

![bake architecture: you, bake inside a Claude Code session, unattended runs, the ~/.bake data, and the project repository](docs/bake-architecture.svg)

In an interactive session, `/bake` does the work, and bake's hooks read every tool call to draw the stage in
the pane. For unattended runs, launchd picks up tasks queued with `bake add` and runs each one with `claude -p` in its own worktree, inside a
sandbox. Every record stays in `~/.bake`. Only branches, pull requests and draft PRs for rules you approved reach the project repository.

## Workflow

![bake workflow: one task from start to merge, when it needs you, and learning from corrections](docs/bake-flow.svg)

1. **One task.** `/bake` moves through the stages while bake shows and records them in the pane. Triage picks a route. **Direct** is a
   change that follows an existing pattern in one area, so it skips DESIGN. **Try first** tries the open design in throwaway code and
   keeps the answer as a short spec, asking about it only if decisions remain. **Design first** is a change that adds a new boundary or contract.
   **Research first** is a change that needs an outside technology chosen first.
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

- Interactive session: the question appears in the chat, and the pane's first line turns into `⏸ Your turn:` and what to do. It goes back once you answer.
- Unattended run: questions and blocked work become inbox items with a macOS notification. An opened PR also sends one. Review them with
  `bake inbox --long` and answer with `bake answer <item>`, and the stopped run continues. Work the run is not allowed to do continues
  interactively with `bake open <task>`.

**The pane**: the first line under the title says the one thing now: who is doing what (`● Implementer is writing code, tests first`)
or what you do (`⏸ Your turn: Answer 2 open decisions in the spec`). Yellow is only for your turn. When the spec is an HTML spec with open
decisions, the card shows the first one with the recommended option and a button that opens the spec at that decision. One line under the card
gives the task, `step 5 of 12` and the route. Inbox items waiting on you come next, and you answer them in place. Below come five phases
(Understand, Design, Build, Check, Deliver), with only the current phase opened up. `✓` is done, `●` is now, `⏸` is waiting on you, `○` is not
yet or skipped, and stages where you step in carry `you` ahead of time. When bake is not sure of the stage, it adds `?`.

On Desktop the pane is a picture with the same words. The card's colour says whose turn it is: amber for yours, blue while an agent
works, grey before the task starts. A matching mark sits in front of the first line. The stages use a green check for done, a blue
ring for now, an amber pause sign for waiting on you, and a grey ring for not yet. Colour marks only these shapes; the text keeps the
theme's own colour, so it stays readable in light and dark themes. The inbox item is a plain button with its title. Long lines wrap
instead of being cut, and Korean text wraps inside the card as well.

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
