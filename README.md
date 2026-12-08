# Bake

English · [한국어](README-ko.md)

Bake is a Claude Code plugin that takes a coding task from your request to a pull request, and shows you at every
moment who is working and whether something is waiting on you.

- **You ask once.** Type `/bake <what you want done>`. bake picks how to approach it, writes tests first, implements,
  verifies, reviews, and opens a pull request.
- **You only step in where it matters.** When a decision is yours (a design choice, a task breakdown, the final merge),
  bake asks you a short question. Everything else it does on its own.
- **You can see where it is.** A pane next to the chat says, in one line, what is happening now or what you need to do.
- **It learns from your corrections.** When you correct the agent, record it with `/bake-note`. A retrospective turns
  those corrections into rules for the next tasks.

bake never edits your team's skills or settings, and it writes its own data only to `~/.bake`.

## What it looks like

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/pane-waiting.svg" alt="Desktop pane on the person's turn: the card says to answer 2 open decisions in the spec, with the first decision, the recommended option and a button that opens the HTML spec at that decision"></td>
    <td width="50%" valign="top"><img src="docs/images/pane-working.svg" alt="Desktop pane while the implementer writes code: a blue card, and under it the inbox item that waits on you as a button"></td>
  </tr>
  <tr>
    <td valign="top"><b>Your turn.</b> The first line says the one thing to do. Here the spec has 2 open decisions: the card shows the first one with the recommended option, and the button opens the spec at that decision.</td>
    <td valign="top"><b>Working.</b> The card says who is doing what. Anything waiting on you shows under it, and you can answer it right there.</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/images/pane-stopped.svg" alt="Desktop pane after handoff stopped: the card gives the reason, and one line points at the inbox item"></td>
    <td valign="top"><img src="docs/images/pane-done.svg" alt="Desktop pane after the pull request opened: the card says to review and merge it, and the context line says PR opened"></td>
  </tr>
  <tr>
    <td valign="top"><b>Stopped.</b> The card says what stopped and why. The details wait in the inbox, one press away.</td>
    <td valign="top"><b>Pull request opened.</b> All checks passed, and the last step is yours: review and merge.</td>
  </tr>
</table>

The pane opens by itself in a Claude Code session, in the Desktop app and in the terminal. Reopen it with `/bake-pane`.

## Before you start

| You need          | Check with          |
| ----------------- | ------------------- |
| macOS             |                     |
| Claude Code       | `claude --version`  |
| Node 24 or later  | `node --version`    |
| A git repository to work in, ideally with a test command | `git status` |

bake's hooks and commands run on your Node, so `node --version` must print v24 or later in the shell Claude Code starts from.

## Install

One command, in any terminal:

```bash
claude plugin install bake --marketplace cutehackers/bake
```

This adds the bake marketplace and turns bake on for every project. To turn it on for one repository only, run the same
command inside that repository with `--scope local` at the end. Restart open Claude Code sessions (or run `/reload-plugins`) so they pick it up.

## Quick start

1. **Open Claude Code in your repository** and give bake a small task:

   ```text
   /bake Add a CSV export button to the orders list. Done when: it downloads UTF-8 with BOM and has a unit test
   ```

   Say what to do, when it is done, and anything that is out of scope. That is all bake needs.

2. **Answer the three setup questions.** The first `/bake` in a repository asks them once:

   | Question        | What to answer                                                                                     |
   | --------------- | -------------------------------------------------------------------------------------------------- |
   | Verify command  | Confirm the test command bake found, or type the one you use (`npm test`, `./gradlew test`, ...)   |
   | Spec location   | **user** keeps specs in `~/.bake`, out of the repository. **project** puts them in `docs/specs/` so they go into the pull request. If the repository already keeps specs and tasks somewhere, bake offers **adopt the layout** to use that place. In a team repository, agree on this with the team first |
   | Unattended runs | Turn them on if you want to queue tasks and let bake work while you are away. You can do this later |

3. **Watch the pane.** It says who is working. When the first line turns into `⏸ Your turn:`, bake is waiting for you,
   and the question is in the chat.

4. **Review and merge the pull request.** bake opens it after the tests and its own review pass. It never merges.

That is the whole loop. The sections below explain what happens in between and how to do more.

### Optional: the terminal command

Run `/bake-setup` once in a Claude Code session. It creates the `bake` command (`~/.local/bin/bake`) so you can
queue tasks, read the inbox and check your setup from any terminal. If it says `~/.local/bin` is not on your PATH, add
this line to your shell profile (`~/.zshrc`):

```bash
export PATH="$HOME/.local/bin:$PATH"
```

Then `bake doctor` shows what bake sees: the plugin, your Node, the project and its settings.

## How bake handles a task

bake reads your request and picks one of four routes. You do not choose it; the pane shows which one it took and why.

| Route             | When                                                          | What you do                                       |
| ----------------- | ------------------------------------------------------------- | ------------------------------------------------- |
| **Direct**        | The change follows a pattern the code already has             | Merge the pull request                            |
| **Try first**     | The design is open, but trying it in code would tell          | Answer the questions the try could not settle, then merge |
| **Design first**  | The change adds a new boundary or a public contract           | Read the spec and answer its questions, approve the task breakdown, merge |
| **Research first**| A library or outside technology has to be chosen first        | Pick from the comparison, then as design first    |

**Try first** is the default when the design is open. bake writes the smallest throwaway code that answers each
question, runs it, and then deletes it. What it learned stays as a short spec with a minimap of the change (which
concepts it adds and where they live in the code).

- After each question it shows one line, such as `시험 1/3: <question> → 답: <result>. 계속`.
- It starts only from a clean working tree. It never commits or deletes your own uncommitted files; if the tree is
  not clean, it tells you which files and uses design first instead.
- It switches to design first without asking when the answer would change a public contract, a module boundary,
  security or an existing dependency, when the try spans more than one module, or when two tries give no answer.
  A new library to choose sends it to research first.

Every route then goes the same way: tests first, implementation, the verify command, a review by a separate reviewer
agent (up to three rounds of fixes), and a pull request.

## When bake needs you

- **In a session:** the question appears in the chat, and the pane's first line says `⏸ Your turn:` and what to do.
  Questions are short and decide one thing each, with a recommended option.
- **Away from the session:** questions from unattended runs go to the inbox with a macOS notification. Open the pane,
  run `/bake-floor`, or use `bake inbox --long` and `bake answer <item>` in a terminal. The stopped task continues once you answer.

What you do at each stage:

| Stage                     | Who works                       | What you do                                                                          |
| ------------------------- | ------------------------------- | ------------------------------------------------------------------------------------ |
| intake, triage            | agent                           | Nothing. The pane shows the chosen route                                             |
| interview                 | agent                           | **Answer the questions**, only when purpose, limits or success are still open        |
| research                  | agent                           | Nothing                                                                              |
| spec → spec review        | specifier agent (on try first, the session itself writes the short spec) | **Read the spec and answer.** Decisions on a new boundary or contract always come to you. On try first, only the decisions the try left open |
| slice                     | tasker agent                    | **Approve, merge or split the task breakdown**                                       |
| plan                      | agent                           | **Check the files and connection points**, when the change touches a contract, a boundary, security or dependencies (always on try first) |
| implement, verify         | implementer, the verify command | Nothing. A failed verification is fixed and run again                                |
| review                    | reviewer agent                  | Nothing, unless three rounds fail; then it becomes an inbox item                     |
| handoff                   | agent                           | **Review and merge the pull request**                                                |

## More things you can do

### Queue tasks and do something else

Turn on unattended runs (the third setup question, or `bake agent install` in the repository), then:

```bash
bake add "Login button text" --prompt "Change the login button text to 'Get started'. Do not touch other screens"
```

bake takes each queued task to a pull request in its own worktree, inside a sandbox, up to two at a time. It pushes
only after verification and a secret scan pass. A notification arrives when it needs you. `/bake-floor` (or `bake tasks`)
shows every task. When a task needs something an unattended run may not do, continue it with `bake open <task>`.

### Teach bake from your corrections

Right after you correct the agent, run:

```text
/bake-note
```

One correction at a time, with a one-line reason. After five, bake reminds you to run `/bake-retro`, which proposes
rules, checks or prompt changes for you to approve one by one. Rules that belong to the project go to that repository as a draft pull request.

### Continue a task in another session

Ask the old session to hand the task over. It writes a short brief whose first line is `bake task: <task-id>`. Paste it
into a new session, and bake continues the same task from its last stage. The old session's pane then ends its context line
with `held by another session`, and when the task waits on you it says `⏸ Your turn: Answer in the session that holds this task`.

## Commands at a glance

| What                         | Where                                     |
| ---------------------------- | ----------------------------------------- |
| Start a task                 | `/bake <request>`                         |
| Reopen the pane              | `/bake-pane`                              |
| See every task and the inbox | `/bake-floor`, `bake tasks`               |
| Record a correction          | `/bake-note`                              |
| Turn corrections into rules  | `/bake-retro`                             |
| Set up the terminal command  | `/bake-setup`                             |
| Queue a task                 | `bake add "<title>" --prompt "<task>"`    |
| Read and answer the inbox    | `bake inbox --long`, `bake answer <item>` |
| Continue a stuck task        | `bake open <task>`                        |
| Check the setup              | `bake doctor`                             |
| Every command                | `bake help`                               |

## Project settings

bake keeps one settings file per repository, `~/.bake/adapters/<project>.json`, outside the repository. It holds the
verify command, the base branch, the paths a push must not touch, the tools allowed in unattended runs, and where specs go.
The three setup questions write it for you; you do not edit JSON. To set it up or change an answer from a terminal:

```bash
cd ~/work/my-app
bake adapter infer        # draft the settings from the repository
bake adapter show         # review the draft
bake adapter approve --verify --specs user --unattended
```

| Flag                       | Meaning                                                    |
| -------------------------- | ---------------------------------------------------------- |
| `--verify`                 | the verify command bake found really runs the tests        |
| `--verify-command "<cmd>"` | use this verify command instead                            |
| `--specs user\|project`    | where specs go; project uses `docs/specs`                  |
| `--specs-dir <path>`       | project location in another folder, relative to the repository root |
| `--unattended`             | also turn on unattended runs (`bake agent install`)        |

Run `bake adapter approve` again with other flags to change an answer.

Unattended runs push and open a pull request only with an approved verify command; without one they stop at the commit
and ask you in the inbox. Each spec is one folder, `specs/<YYYY-MM-DD>-<slug>/`, with `spec.html` (open it in a browser),
`research/` and `tasks/`. `bake spec list` shows each spec and its status.

If the repository already has its own workflow skill, register it with `bake adapter approve --skill <name>`, then map its
stages in the adapter's `stage_map` and `graph` so the pane can follow it. The other fields are in
[SPEC §4.9](docs/SPEC.md) (Korean); after editing the file by hand, run `bake adapter validate`.

## Update and remove

| To                       | Run                               |
| ------------------------ | --------------------------------- |
| Update                   | `claude plugin update bake@bake`, then restart Claude Code |
| Turn it off for now      | `claude plugin disable bake@bake` |
| Remove it                | `bake remove`                     |
| Remove it with its data  | `bake remove --purge`             |

`bake remove` deletes the launchd agents, the terminal command and the plugin. Your corrections and task history in
`~/.bake` stay unless you add `--purge`. To see which of your files `--purge` would delete without deleting anything, run
`bake remove --purge --dry-run` first. Without the terminal
command, run `/bake-setup` and ask it to remove bake.

## Troubleshooting

| You see                                       | Do this                                                                 |
| --------------------------------------------- | ----------------------------------------------------------------------- |
| `/bake` is not a known command                | Restart Claude Code or run `/reload-plugins`. `claude plugin list` should show `bake@bake` enabled |
| `bake: command not found` in a terminal       | Run `/bake-setup`, then add `~/.local/bin` to PATH as shown above       |
| The pane does not show                        | Run `/bake-pane`                                                        |
| `bake doctor` says `enabled NO`               | Run the command on its `fix` line, then `/reload-plugins`               |
| An unattended task stopped                    | `bake inbox --long` says why; answer it or continue with `bake open <task>` |

## How it is built

![bake architecture: you, bake inside a Claude Code session, unattended runs, the ~/.bake data, and the project repository](docs/bake-architecture.svg)

In a session, the `/bake` skill does the work, and bake's hooks read each tool call to draw the stage in the pane.
Unattended runs are started by launchd: each queued task runs with `claude -p` in its own worktree, inside a sandbox.
Every record stays in `~/.bake`. Only branches, pull requests, and draft pull requests for rules you approved reach the repository.

![bake workflow: one task from start to merge, when it needs you, and learning from corrections](docs/bake-flow.svg)

The design and every decision behind it are in [docs/SPEC.md](docs/SPEC.md) (Korean).

## Development

```bash
npm install
npm run check
```

`check` runs the type check, the node tests, the mod tests (`claude plugin test`) and the core and architecture checks.
To try a changed bake right away, open Claude Code with `bin/bake dev`, which loads this checkout instead of the installed copy.
Versioning and releases are in [docs/PUBLISH.md](docs/PUBLISH.md), working rules in [CLAUDE.md](CLAUDE.md), and the
acceptance record in [docs/acceptance.md](docs/acceptance.md) (all in Korean).
