---
name: bake-setup
description: Finish setting up bake on this machine after installing the plugin, or remove it. Use when the user runs /bake-setup, asks to set up bake, enable bake from the terminal, or uninstall or remove bake.
---

# /bake-setup: set up or remove bake

## Set up (default)

Run `bake setup`. It makes the terminal command `~/.local/bin/bake` and, when this session is in a git
repository on macOS, the launchd agent that runs this project's queued tasks. Report each line it prints.
If it says `~/.local/bin` is not on PATH, tell the person the line to add to their shell profile:
`export PATH="$HOME/.local/bin:$PATH"`. Do not edit their profile yourself.

When this session is in a git repository, continue with the adapter gate of `/bake` (its intake step 3):
run `bake doctor`, and if it says `no adapter: /bake` or the adapter is `inferred`, run
`bake adapter infer`, ask the three questions, and run `bake adapter approve` with the answers. When the
draft has a `layout` (where the repository already keeps its specs and tasks, found from its files), show
its paths and offer to adopt it as the spec location; adopting it means `bake adapter approve` without a
`--specs` flag, so it writes that `layout`.

If the `bake doctor` output has an `enabled` line that starts with `NO`, tell the person the command on the
`fix` line (`claude plugin enable bake@bake --scope local`) and that open sessions need `/reload-plugins`. A `worktrees`
line means new worktrees will not copy `.claude/settings.local.json`: tell them to add it to `.worktreeinclude`. Do
not edit their settings files or the team repository yourself.

To run another project's tasks unattended, the person runs `bake agent install` in that project.

## Remove

Only when the person asked to remove or uninstall bake. Run `bake remove --purge --dry-run` first: it
deletes nothing and lists the person's own files in `~/.bake` (adapters, docs, corrections, specs,
holdout) with counts. Show that list and ask whether to keep the data. Then run `bake remove`, or `bake remove --purge` to delete the data too.
It removes every launchd agent, the terminal command, and the launcher, then uninstalls the plugin. Tell
the person to restart open Claude Code sessions.
